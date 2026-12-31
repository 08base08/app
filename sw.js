// Zahlzeit-Fassung 5
// Hält die Programmdateien für den Betrieb ohne Internet bereit, sonst nichts: Anfragen an
// andere Adressen gehen unverändert ins Netz und werden nie abgelegt.
//
// Die Fassung steht in jeder Datei. Passt sie bei einer nicht, war das Hochladen noch nicht
// fertig: Dann gilt die neue Version nicht, und die alte bleibt vollständig in Betrieb.

const FASSUNG = 5;
const ABLAGE = `zahlzeit-${FASSUNG}`;
const DATEIEN = [
  'index.html', 'stil.css', 'app.js', 'rechnen.js', 'tresor.js', 'speicher.js',
  'auszug.js', 'assistent.js', 'zusammenfuehren.js', 'abgleich.js', 'manifest.webmanifest',
];
// Darf fehlen, die App läuft auch ohne.
const FREIWILLIG = ['symbol.png'];

const adresse = (name) => new URL(name, self.registration.scope).href;

// Holt eine Programmdatei und lehnt sie ab, wenn sie zu einer anderen Fassung gehört.
async function holeGeprueft(ziel) {
  const kennzeichen = new RegExp(`Zahlzeit-Fassung ${FASSUNG}\\b`);
  const antwort = await fetch(ziel, { cache: 'reload' });
  if (!antwort.ok || !kennzeichen.test(await antwort.clone().text())) {
    throw new Error('Diese Datei gehört nicht zur Fassung der App.');
  }
  return antwort;
}

async function installiere() {
  const geholte = await Promise.all(DATEIEN.map(async (name) => (
    [adresse(name), await holeGeprueft(adresse(name))]
  )));
  const ablage = await caches.open(ABLAGE);
  await Promise.all(geholte.map(([ziel, antwort]) => ablage.put(ziel, antwort)));
  for (const name of FREIWILLIG) {
    const antwort = await fetch(adresse(name), { cache: 'reload' }).catch(() => null);
    if (antwort?.ok) await ablage.put(adresse(name), antwort);
  }
}

async function raeumeAuf() {
  const namen = await caches.keys();
  await Promise.all(namen
    .filter((name) => name.startsWith('zahlzeit-') && name !== ABLAGE)
    .map((name) => caches.delete(name)));
  await self.clients.claim();
}

// Fehlt eine Programmdatei in der Ablage, wird sie nur in derselben Fassung ergänzt. Sonst
// startet die App nicht, bis die neue Version übernommen ist: besser als zwei gemischte.
async function antworte(anfrage, ziel) {
  const ablage = await caches.open(ABLAGE);
  const vorhandene = await ablage.match(ziel);
  if (vorhandene) return vorhandene;
  if (FREIWILLIG.some((name) => adresse(name) === ziel)) return fetch(anfrage);
  const antwort = await holeGeprueft(ziel);
  await ablage.put(ziel, antwort.clone());
  return antwort;
}

self.addEventListener('install', (ereignis) => ereignis.waitUntil(installiere()));
self.addEventListener('activate', (ereignis) => ereignis.waitUntil(raeumeAuf()));

// Erst wenn der Benutzer «Neu laden» wählt, löst die neue Version die alte ab.
self.addEventListener('message', (ereignis) => {
  if (ereignis.data === 'uebernehmen') self.skipWaiting();
});

self.addEventListener('fetch', (ereignis) => {
  const { request: anfrage } = ereignis;
  const ohneZusatz = anfrage.url.split(/[?#]/)[0];
  const ziel = ohneZusatz === self.registration.scope ? adresse('index.html') : ohneZusatz;
  if (anfrage.method === 'GET' && [...DATEIEN, ...FREIWILLIG].some((name) => adresse(name) === ziel)) {
    ereignis.respondWith(antworte(anfrage, ziel));
  }
});
