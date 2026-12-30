// Zahlzeit-Fassung 2
// Abgleich mit einer verschlüsselten Datei in einem privaten Bereich bei GitHub.
// Der Netzzugriff «netz» wird übergeben, die Prüfseite stellt GitHub damit nach.
// Fehlermeldungen enthalten nie den Zugangsschlüssel oder den Text eines fremden Fehlers.

import {
  ANFANG, DATENVERSION, EingabeFehler, leereDaten, pruefeDaten, zeitNach,
} from './rechnen.js';
import { entschluessle, lesePaket, oeffne, schreibeSicherung } from './tresor.js';
import { fuehreZusammen, gemeinsam, gleicherBestand, neusterZeitpunkt } from './zusammenfuehren.js';

const GITHUB = 'https://api.github.com';
const DATEI = 'zahlzeit.json';
const NACHRICHT = 'Zahlzeit';
const VERSUCHE_HOECHSTENS = 5;

const MELDUNGEN = {
  offline: 'Keine Verbindung zu GitHub. Die Änderungen sind auf diesem Gerät gespeichert und werden später abgeglichen.',
  schluessel: 'GitHub nimmt den Zugangsschlüssel nicht an. Er ist falsch oder abgelaufen. Bitte einen neuen eingeben.',
  berechtigung: 'GitHub lehnt den Zugriff ab. Der Zugangsschlüssel braucht für den privaten Bereich «Contents: Read and write». '
    + 'Vielleicht waren es auch zu viele Anfragen, dann bitte später nochmals versuchen.',
  bereich: 'GitHub findet den Bereich nicht. Bitte Konto, Name des Bereichs und Zugangsschlüssel prüfen.',
  oeffentlich: 'Der Bereich bei GitHub ist nicht privat. Es wurde nichts hochgeladen. Bitte einen privaten Bereich verwenden.',
  ungeprueft: 'Es liess sich nicht prüfen, ob der Bereich bei GitHub privat ist. Es wurde nichts hochgeladen.',
  fehlt: 'Im Bereich bei GitHub gibt es keine Daten von Zahlzeit.',
  passwort: 'Die Daten bei GitHub sind mit einem anderen Passwort verschlüsselt oder beschädigt. Es wurde nichts geändert.',
  ungueltig: 'Die beiden Stände passen nicht zusammen. Es wurde nichts geändert. Bitte wählen, welcher Stand gilt.',
  version: 'Die Daten bei GitHub stammen aus einer neueren Version von Zahlzeit. Bitte die App auf diesem Gerät aktualisieren.',
  versuche: 'Ein anderes Gerät hat gleichzeitig hochgeladen. Bitte gleich nochmals abgleichen.',
  antwort: 'GitHub hat unerwartet geantwortet. Bitte später nochmals versuchen.',
  abgebrochen: 'Der Abgleich wurde abgebrochen.',
};

export class AbgleichFehler extends Error {
  constructor(art) {
    super(MELDUNGEN[art]);
    this.art = art;
  }
}

// ---------- GitHub ----------

export function leseZugang({ konto, bereich, schluessel }) {
  const zugang = { konto: konto.trim(), bereich: bereich.trim(), schluessel: schluessel.trim() };
  if (!/^[a-z\d][a-z\d-]{0,38}$/i.test(zugang.konto)) {
    throw new EingabeFehler('Bitte den Kontonamen bei GitHub eingeben, ohne Adresse.');
  }
  if (!/^[\w.-]{1,100}$/.test(zugang.bereich) || /^\.+$/.test(zugang.bereich)) {
    throw new EingabeFehler('Bitte den Namen des privaten Bereichs eingeben, ohne Adresse.');
  }
  if (!/^\w{10,300}$/.test(zugang.schluessel)) {
    throw new EingabeFehler('Bitte den Zugangsschlüssel vollständig einfügen.');
  }
  // Konto und Bereich stehen in der Adresse. Ein Zugangsschlüssel darf nie dorthin geraten.
  if ([zugang.konto, zugang.bereich].some((text) => (
    /github_pat_|\bgh[oprsu]_|^[a-f\d]{40}$/i.test(text) || text.includes(zugang.schluessel)
  ))) {
    throw new EingabeFehler('Bei Konto oder Bereich steht ein Zugangsschlüssel. Er gehört nur ins Feld «Zugangsschlüssel».');
  }
  return zugang;
}

// Die Kennung, die GitHub einer Datei mit diesem Inhalt gibt.
export async function gitSha(bytes) {
  const kopf = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const alles = new Uint8Array(kopf.length + bytes.length);
  alles.set(kopf);
  alles.set(bytes, kopf.length);
  const summe = new Uint8Array(await crypto.subtle.digest('SHA-1', alles));
  return [...summe].map((zahl) => zahl.toString(16).padStart(2, '0')).join('');
}

export function neuesGithub({ konto, bereich, schluessel }, netz, signal) {
  const adresse = `${GITHUB}/repos/${konto}/${bereich}`;
  const datei = `${adresse}/contents/${DATEI}`;

  // «lies» holt den Inhalt der Antwort. Auch dabei kann die Verbindung abbrechen.
  async function frage(ziel, format, lies, optionen = {}) {
    // Nach dem Sperren geht der Zugangsschlüssel nicht nochmals hinaus.
    if (signal?.aborted) throw new AbgleichFehler('abgebrochen');
    let antwort;
    let inhalt = null;
    try {
      antwort = await netz(ziel, {
        method: 'GET',
        ...optionen,
        headers: { Accept: format, Authorization: `Bearer ${schluessel}` },
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal,
      });
      if (antwort.ok) inhalt = await lies(antwort);
    } catch {
      throw new AbgleichFehler(signal?.aborted ? 'abgebrochen' : 'offline');
    }
    if (antwort.status === 401) throw new AbgleichFehler('schluessel');
    if (antwort.status === 403 || antwort.status === 429) throw new AbgleichFehler('berechtigung');
    return { ok: antwort.ok, status: antwort.status, inhalt };
  }

  async function pruefePrivat() {
    const { ok, status, inhalt } = await frage(
      adresse, 'application/vnd.github+json', (a) => a.json().catch(() => null),
    );
    if (status === 404) throw new AbgleichFehler('bereich');
    if (!ok || typeof inhalt?.private !== 'boolean') throw new AbgleichFehler('ungeprueft');
    if (!inhalt.private) throw new AbgleichFehler('oeffentlich');
  }

  // Mit «raw» kommen auch Dateien über 1 MB. Die Kennung fehlt dabei und wird selbst berechnet.
  async function lies() {
    const { ok, status, inhalt } = await frage(
      datei, 'application/vnd.github.raw+json', (a) => a.arrayBuffer(),
    );
    if (status === 404) return null;
    if (!ok) throw new AbgleichFehler('antwort');
    const bytes = new Uint8Array(inhalt);
    return { text: new TextDecoder().decode(bytes), sha: await gitSha(bytes) };
  }

  // Ergibt false, wenn unterdessen ein anderes Gerät geschrieben hat.
  async function schreibe(text, sha) {
    const { ok, status } = await frage(datei, 'application/vnd.github+json', () => null, {
      method: 'PUT',
      body: JSON.stringify({ message: NACHRICHT, content: btoa(text), ...(sha ? { sha } : {}) }),
    });
    if (status === 409 || status === 422) return false;
    if (status === 404) throw new AbgleichFehler('bereich');
    if (!ok) throw new AbgleichFehler('antwort');
    return true;
  }

  return { pruefePrivat, lies, schreibe };
}

// ---------- Stände ----------

function pruefeOnline(daten) {
  if (daten?.version > DATENVERSION) throw new AbgleichFehler('version');
  try {
    return pruefeDaten(daten);
  } catch {
    throw new AbgleichFehler('ungueltig');
  }
}

// Öffnet den Online-Bestand mit dem Passwort. Ergibt { tresor, daten }.
export async function oeffneOnline(text, passwort) {
  const { tresor, daten } = await oeffne(passwort, lesePaket(text));
  return { tresor, daten: pruefeOnline(daten) };
}

async function oeffneMitTresor(tresor, text) {
  let daten;
  try {
    const paket = lesePaket(text);
    if (String(paket.salt) !== String(tresor.salt)) throw new AbgleichFehler('passwort');
    daten = await entschluessle(tresor, paket);
  } catch {
    throw new AbgleichFehler('passwort');
  }
  return pruefeOnline(daten);
}

// Führt beim Einrichten zusammen. Eine Sicherung, die für alle gilt, verdrängt nur, was dieses
// Gerät früher schon gemeinsam gespeichert hatte. Ohne «basis» ist sein Bestand unabhängig.
function verbindeErstmals(lokal, online, basis) {
  if (!basis) return fuehreZusammen({ ...lokal, ersetztAm: online.ersetztAm }, online);
  const bekannte = new Set([...basis.rechnungen, ...basis.buchungen, ...basis.budgets].map((s) => s.id));
  return fuehreZusammen(lokal, online, basis, bekannte);
}

// «art»: «verbinden» führt zusammen, ebenso «erstmals» beim Einrichten. Bei «lokal» gilt der
// Stand dieses Geräts für alle, bei «online» der Online-Stand. Ergibt { daten, konflikte }.
export function waehleStand(lokal, online, basis, art, zeit) {
  if (art === 'online') return { daten: gemeinsam(online), konflikte: [] };
  try {
    const ergebnis = art === 'lokal'
      ? {
        daten: gemeinsam({ ...lokal, ersetztAm: zeitNach(neusterZeitpunkt(lokal, online), zeit) }),
        konflikte: [],
      }
      : (art === 'erstmals' ? verbindeErstmals : fuehreZusammen)(lokal, online, basis);
    pruefeDaten(ergebnis.daten);
    return ergebnis;
  } catch {
    throw new AbgleichFehler('ungueltig');
  }
}

// ---------- Abgleich ----------

// Holt, führt zusammen, speichert auf dem Gerät und lädt hoch, wenn es etwas Neues gibt.
// «uebernimm(arbeit, online)» wendet «arbeit» auf den lokalen Stand an, speichert das Ergebnis
// und gibt es zurück. Ohne «neuAnlegen» gilt eine fehlende Datei als verschwunden.
export async function gleicheAb({
  github, tresor, basis = null, uebernimm, art = 'verbinden', zeit, neuAnlegen = false,
}) {
  const konflikte = new Set();
  let wahl = art;
  let gemeinsamer = basis;
  await github.pruefePrivat();
  for (let versuch = 0; versuch < VERSUCHE_HOECHSTENS; versuch += 1) {
    const stand = await github.lies();
    if (!stand && !neuAnlegen) throw new AbgleichFehler('fehlt');
    let online = null;
    if (stand) {
      try {
        online = await oeffneMitTresor(tresor, stand.text);
      } catch (fehler) {
        // Der Benutzer hat sich gegen den unbrauchbaren Online-Stand entschieden.
        if (fehler.art !== 'ungueltig' || wahl !== 'lokal') throw fehler;
        online = leereDaten(ANFANG);
      }
    }
    const [jetzigeWahl, bisheriger] = [wahl, gemeinsamer];
    // Auch ohne Datei hält «lokal» fest, dass der Stand für alle gilt.
    const ergebnis = await uebernimm((lokal) => (
      online || jetzigeWahl === 'lokal'
        ? waehleStand(lokal, online ?? leereDaten(ANFANG), bisheriger, jetzigeWahl, zeit)
        : { daten: gemeinsam(lokal), konflikte: [] }
    ), online);
    ergebnis.konflikte.forEach((text) => konflikte.add(text));
    const fertig = { daten: ergebnis.daten, konflikte: [...konflikte] };
    if (online && gleicherBestand(ergebnis.daten, online)) return fertig;
    const text = await schreibeSicherung(tresor, ergebnis.daten);
    await github.pruefePrivat();
    if (await github.schreibe(text, stand?.sha)) return fertig;
    if (online) gemeinsamer = online;
    wahl = 'verbinden';
  }
  throw new AbgleichFehler('versuche');
}
