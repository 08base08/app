// Zahlzeit-Fassung 11
// Hält die Programmdateien für den Betrieb ohne Internet bereit, sonst nichts: Anfragen an
// andere Adressen gehen unverändert ins Netz und werden nie abgelegt.
//
// Die Fassung steht in jeder eigenen Datei, bei den fremden Bausteinen zählt die Prüfsumme.
// Passt eine nicht, war das Hochladen noch nicht fertig: Dann gilt die neue Version nicht, und
// die alte bleibt vollständig in Betrieb.

const FASSUNG = 11;
const ABLAGE = `zahlzeit-${FASSUNG}`;
const DATEIEN = [
  'index.html', 'stil.css', 'app.js', 'rechnen.js', 'tresor.js', 'speicher.js',
  'auszug.js', 'assistent.js', 'zusammenfuehren.js', 'abgleich.js', 'manifest.webmanifest',
  'qrrechnung.js', 'einlesen.js', 'ki.js', 'gmail.js', 'gmail.html', 'gmailzurueck.js',
];
// Fremde Bausteine zum Einlesen von Rechnungen mit ihrer Prüfsumme (SHA-256).
const BAUSTEINE = {
  'fremd/jsQR.js': 'bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859',
  'fremd/pdf.min.mjs': '522ad2c83bc8a0010e7f0cc60d0892b77c8d2bf2c9702dc12288311d94270f42',
  'fremd/pdf.worker.min.mjs': 'b4c8353ded0d88d2e2009574a29eb4e0c3ff7e942ecdf51ef5f71566a9667f31',
};
const NOETIGE = [...DATEIEN, ...Object.keys(BAUSTEINE)];
// Darf fehlen, die App läuft auch ohne.
const FREIWILLIG = ['symbol.png'];

const adresse = (name) => new URL(name, self.registration.scope).href;

async function gehoertDazu(ziel, antwort) {
  const baustein = Object.keys(BAUSTEINE).find((name) => adresse(name) === ziel);
  if (!baustein) return new RegExp(`Zahlzeit-Fassung ${FASSUNG}\\b`).test(await antwort.text());
  const summe = new Uint8Array(await crypto.subtle.digest('SHA-256', await antwort.arrayBuffer()));
  return [...summe].map((zahl) => zahl.toString(16).padStart(2, '0')).join('') === BAUSTEINE[baustein];
}

// Holt eine Programmdatei und lehnt sie ab, wenn sie zu einer anderen Fassung gehört.
async function holeGeprueft(ziel) {
  const antwort = await fetch(ziel, { cache: 'reload' });
  if (!antwort.ok || !await gehoertDazu(ziel, antwort.clone())) {
    throw new Error('Diese Datei gehört nicht zur Fassung der App.');
  }
  return antwort;
}

async function installiere() {
  const geholte = await Promise.all(NOETIGE.map(async (name) => (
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
  if (anfrage.method === 'GET' && [...NOETIGE, ...FREIWILLIG].some((name) => adresse(name) === ziel)) {
    ereignis.respondWith(antworte(anfrage, ziel));
  }
});
