// Zahlzeit-Fassung 5
// Anzeige, Eingaben und Sperren von Zahlzeit.
// Eingaben des Benutzers gelangen nur als Text auf die Seite, siehe «el».

import {
  ANFANG, AUSGABEKATEGORIEN, EingabeFehler, KATEGORIEN, UMBUCHUNG, WIEDERHOLUNGEN,
  aktive, auswertung, betragFuerEingabe, bezahleRechnung, bezahlteRechnungen, budgetStand,
  buchungenImMonat, finde, folgeZustand, formatBetrag, formatDatum, formatMonat, hebeAn,
  istUeberfaellig, leereDaten, loescheBuchung, loescheBudget, loescheRechnung, monatVon,
  monatsStand, nimmZahlungZurueck, plusMonate, pruefeDaten, speichereBuchung, speichereBudget,
  speichereRechnung, sucheBuchungen, uebernehmeVormonat, ueberfaellige, verpflichtungen,
  zeitNach,
} from './rechnen.js';
import {
  PASSWORT_MINDESTLAENGE, TresorFehler, entschluessle, leseSicherung, neuerTresor, oeffne,
  passwortLangGenug, schreibeSicherung, verschluessle,
} from './tresor.js';
import { KonfliktFehler, ZugangFehler, neueWarteschlange, neuerSpeicher } from './speicher.js';
import { gemeinsam, gleicherBestand } from './zusammenfuehren.js';
import {
  NEU, WEGLASSEN, findeWiederkehrende, leseAuszug, letzterAuszug, loescheZuordnung, neueWahl,
  nimmAuszugZurueck, ohneEndnummern, schluesselVon, uebernehmeAuszug,
} from './auszug.js';
import {
  ZIELKATEGORIEN, findeRegelmaessige, nichtZugeordnete, ordneUm, pruefeUmordnen, vergleiche, verlauf,
} from './assistent.js';
import {
  AbgleichFehler, gleicheAb, leseZugang, neuesGithub, oeffneOnline, waehleStand,
} from './abgleich.js';

const SPERRE_NACH_MS = 5 * 60 * 1000;
const ABGLEICH_NACH_MS = 3000;
// Antwortet GitHub so lange nicht, darf ein neuer Abgleich den alten ablösen.
const ABGLEICH_HAENGT_MS = 60 * 1000;
const AM_COMPUTER = window.location.hostname === '127.0.0.1';
const BEREICHE = {
  uebersicht: ['Übersicht', zeichneUebersicht],
  rechnungen: ['Rechnungen', zeichneRechnungen],
  buchungen: ['Buchungen', zeichneBuchungen],
  budget: ['Budget', zeichneBudget],
  mehr: ['Mehr', zeichneMehr],
};

// Speicher und Netz ersetzt nur die Prüfseite, siehe «richtePruefungEin».
let speicher = neuerSpeicher('zahlzeit');
let netz = (adresse, optionen) => fetch(adresse, optionen);
let gestartet = false;
const warteschlange = neueWarteschlange();
const zustand = {};
let letzteEingabe = 0;
let meldungsUhr = 0;
let abgleichUhr = 0;

function leereZustand() {
  Object.assign(zustand, {
    tresor: null, daten: null, iv: null,
    zugang: null, zugangIv: null, basis: null, einrichtung: null,
    abbruch: null, seit: 0, um: null, abgleichFehler: null, hinweise: [],
    bereich: 'uebersicht', monat: monatVon(heute()), tag: null,
    filter: 'offen', ansicht: 'liste', zeitraum: 'monat', gruppe: 'kategorie', suche: '',
    // Kontoauszug in der Vorschau und was beim letzten Übernehmen herauskam.
    einlesen: null, ergebnis: null,
  });
}

// ---------- Bausteine ----------

const hole = (id) => document.getElementById(id);

function heute() {
  const jetzt = new Date();
  const zwei = (zahl) => String(zahl).padStart(2, '0');
  return `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}`;
}

// Baut ein Element. Texte werden als Textknoten angehängt, nie als HTML gelesen.
function el(name, eigenschaften = {}, ...kinder) {
  const knoten = document.createElement(name);
  for (const [schluessel, wert] of Object.entries(eigenschaften)) {
    if (schluessel === 'klasse') knoten.className = wert;
    else if (schluessel === 'beiKlick') knoten.addEventListener('click', wert);
    else if (schluessel in knoten) knoten[schluessel] = wert;
    else knoten.setAttribute(schluessel, wert);
  }
  knoten.append(...kinder.filter((kind) => kind !== null && kind !== undefined));
  return knoten;
}

function knopf(text, beiKlick, klasse = '') {
  return el('button', { type: 'button', klasse, beiKlick }, text);
}

// Ohne autocomplete und spellcheck: der Browser soll sich Eingaben weder merken noch senden.
function eingabe(eigenschaften) {
  return el('input', { type: 'text', autocomplete: 'off', spellcheck: false, maxLength: 200, ...eigenschaften });
}

function betragEingabe(rappen) {
  return eingabe({
    inputMode: 'decimal', placeholder: '0.00',
    value: rappen === undefined ? '' : betragFuerEingabe(rappen),
  });
}

function notizEingabe(text) {
  return el('textarea', { autocomplete: 'off', spellcheck: false, maxLength: 1000, value: text });
}

function auswahl(paare, gewaehlt) {
  const feld = el('select', { autocomplete: 'off' },
    ...paare.map(([wert, text]) => el('option', { value: wert }, text)));
  feld.value = gewaehlt;
  return feld;
}

const alsPaare = (texte) => texte.map((text) => [text, text]);

function beschriftet(text, feld, hinweis) {
  return el('label', {}, text, feld, hinweis ? el('span', { klasse: 'leise' }, hinweis) : null);
}

// Schaltflächen, von denen genau eine gedrückt ist.
function umschalter(beschriftung, paare, gewaehlt, beiWahl) {
  return el('div', { klasse: 'knoepfe wahl', role: 'group', 'aria-label': beschriftung },
    ...paare.map(([wert, text]) => el('button', {
      type: 'button', 'aria-pressed': String(wert === gewaehlt), beiKlick: () => beiWahl(wert),
    }, text)));
}

function balken(verbraucht, grenze, zuviel = false) {
  const fuellung = el('div');
  const anteil = grenze > 0 ? Math.min(100, (verbraucht * 100) / grenze) : Number(verbraucht > 0) * 100;
  fuellung.style.width = `${anteil}%`;
  return el('div', { klasse: zuviel ? 'balken zuviel' : 'balken', 'aria-hidden': 'true' }, fuellung);
}

function leer(text) {
  return el('p', { klasse: 'leise' }, text);
}

// «fuelle» ergibt den Inhalt. Er entsteht erst beim Aufklappen, sonst wird ein Jahr zu träge.
function aufklappbar(kopf, fuelle, klasse = 'karte') {
  const bereich = el('details', { klasse }, el('summary', {}, ...kopf));
  bereich.addEventListener('toggle', () => {
    if (bereich.open && bereich.children.length === 1) bereich.append(...fuelle());
  });
  return bereich;
}

function melde(text) {
  clearTimeout(meldungsUhr);
  // Unterdessen gesperrt: keine Angaben mehr anzeigen.
  if (text && !zustand.tresor) return;
  hole('meldung').textContent = text;
  if (text) meldungsUhr = setTimeout(() => melde(''), 8000);
}

function fehlertext(fehler) {
  if ([EingabeFehler, TresorFehler, AbgleichFehler, ZugangFehler].some((art) => fehler instanceof art)) {
    return fehler.message;
  }
  if (fehler instanceof KonfliktFehler) {
    return fehler.fehlt
      ? 'Die gespeicherten Daten sind aus dem Browser verschwunden, Änderungen lassen sich nicht '
        + 'speichern. Bitte jetzt unter «Mehr» eine Sicherung herunterladen, danach die Seite neu '
        + 'laden und die Sicherung einlesen.'
      : 'Nicht gespeichert: In einem anderen Fenster oder auf einem anderen Gerät wurde etwas '
        + 'geändert. Der neue Stand ist geladen. Bitte ansehen und die Änderung nochmals machen.';
  }
  return 'Das hat nicht geklappt. Es wurde nichts gespeichert.';
}

// Ein anderes Fenster hat gespeichert. Fehlen die Daten ganz, ist es kein neuerer Stand.
function istNeuererStand(fehler) {
  return fehler instanceof KonfliktFehler && !fehler.fehlt;
}

async function versuche(arbeit) {
  try {
    await arbeit();
  } catch (fehler) {
    melde(fehlertext(fehler));
  }
}

// ---------- Dialoge ----------

function schliesseDialog() {
  const dialog = hole('dialog');
  if (dialog.open) dialog.close();
  dialog.replaceChildren();
  zustand.einlesen = null;
}

// «beiOk» speichert und wirft bei einem Problem einen Fehler, der im Dialog erscheint.
// «neu»: Bei einem Konflikt mit einem anderen Fenster bleiben die Eingaben stehen.
// «beiKonflikt» passt sie an den neuen Stand an. «fest»: Esc schliesst den Dialog nicht,
// und die Schaltflächen bleiben beim Scrollen sichtbar.
// Solange «beiOk» läuft, lässt sich der Dialog nicht schliessen: Ein Abbrechen käme zu spät.
// Auch von der Prüfseite benutzt.
export function zeigeDialog({
  titel, inhalt, ok = 'Speichern', gefahr = false, loeschen = null, neu = false, fest = false,
  beiKonflikt = () => {}, beiOk,
}) {
  const dialog = hole('dialog');
  let ladung = warteschlange.ladung();
  const fehlerfeld = el('p', { klasse: 'fehler', role: 'alert' });
  const okKnopf = el('button', { type: 'submit', klasse: gefahr ? 'gefahr' : 'haupt' }, ok);
  const knoepfe = el('div', { klasse: 'knoepfe' },
    okKnopf,
    knopf('Abbrechen', schliesseDialog),
    loeschen ? knopf('Löschen', () => {
      if (ladung === warteschlange.ladung()) {
        loeschen();
      } else {
        schliesseDialog();
        melde(fehlertext(new KonfliktFehler(false)));
      }
    }, 'gefahr') : null);
  const formular = el('form', { noValidate: true, autocomplete: 'off' },
    el('h2', { id: 'dialog-titel' }, titel),
    ...inhalt,
    ...(fest ? [el('div', { klasse: 'stapel fuss' }, fehlerfeld, knoepfe)] : [fehlerfeld, knoepfe]));
  dialog.classList.toggle('mit-fuss', fest);
  const haltOffen = (ereignis) => {
    if (ereignis.type === 'cancel' || ereignis.key === 'Escape') ereignis.preventDefault();
  };
  dialog.oncancel = fest ? haltOffen : null;
  dialog.onkeydown = fest ? haltOffen : null;
  const setzeLaufend = (laeuft) => {
    for (const k of formular.querySelectorAll('button')) k.disabled = laeuft;
    const aendereHorcher = laeuft ? 'addEventListener' : 'removeEventListener';
    dialog[aendereHorcher]('cancel', haltOffen);
    // Manche Browser schliessen bei wiederholtem Esc auch ohne «cancel».
    document[aendereHorcher]('keydown', haltOffen, true);
  };
  formular.addEventListener('submit', async (ereignis) => {
    ereignis.preventDefault();
    if (okKnopf.disabled) return;
    setzeLaufend(true);
    fehlerfeld.textContent = '';
    try {
      // Seit dem Öffnen wurde ein anderer Stand geladen: Die Eingaben beruhen auf dem alten.
      if (ladung !== warteschlange.ladung()) throw new KonfliktFehler(false);
      await beiOk();
      // «beiOk» kann bereits den nächsten Dialog geöffnet haben.
      if (formular.isConnected) schliesseDialog();
    } catch (fehler) {
      // Der Konflikt wird jetzt gemeldet, danach darf nochmals gespeichert werden.
      ladung = warteschlange.ladung();
      if (istNeuererStand(fehler) && !neu) {
        if (formular.isConnected) schliesseDialog();
        melde(fehlertext(fehler));
      } else {
        if (istNeuererStand(fehler)) beiKonflikt();
        fehlerfeld.textContent = fehlertext(fehler);
      }
    } finally {
      setzeLaufend(false);
    }
  });
  dialog.replaceChildren(formular);
  if (!dialog.open) dialog.showModal();
}

function frage(titel, text, ok, beiOk) {
  zeigeDialog({ titel, inhalt: [el('p', {}, text)], ok, gefahr: true, beiOk });
}

// ---------- Speichern ----------

// «arbeit» ändert eine Kopie der Daten. Erst wenn sie gespeichert ist, gilt sie auch hier.
// «weitere» ergibt zusätzliche Angaben für «speicher.schreibe», siehe «haltAbgleichAn».
function aendere(arbeit, weitere) {
  return warteschlange.reihe(() => fuehreAus(arbeit, weitere));
}

async function fuehreAus(arbeit, weitere = () => []) {
  const { tresor, iv } = zustand;
  if (!tresor) throw new EingabeFehler('Zahlzeit ist gesperrt.');
  const entwurf = structuredClone(zustand.daten);
  const ergebnis = arbeit(entwurf, {
    // Später als eine Sicherung, die für alle Geräte gilt. Sonst fiele die Änderung weg.
    zeit: zeitNach(entwurf.ersetztAm ?? ANFANG, new Date().toISOString()),
    neueId: () => crypto.randomUUID(),
  });
  // Nie etwas speichern, das sich beim nächsten Entsperren nicht mehr öffnen liesse.
  pruefeDaten(entwurf);
  const paket = await verschluessle(tresor, entwurf);
  try {
    await speicher.schreibe(paket, iv, ...await weitere());
  } catch (fehler) {
    if (istNeuererStand(fehler)) await ladeNeu(tresor);
    throw fehler;
  }
  uebernimm(tresor, entwurf, paket.iv);
  if (istNichtHochgeladen()) planeAbgleich();
  return ergebnis;
}

async function ladeNeu(tresor) {
  try {
    const paket = await speicher.lies();
    const daten = pruefeDaten(await entschluessle(tresor, paket));
    warteschlange.neuGeladen();
    uebernimm(tresor, daten, paket.iv);
  } catch {
    // Der neue Stand gehört zu einem anderen Passwort.
    sperre();
  }
}

function uebernimm(tresor, daten, iv) {
  // Unterdessen gesperrt: nichts mehr in die Seite holen.
  if (zustand.tresor !== tresor) return;
  Object.assign(zustand, { daten, iv });
  zeichne();
}

// ---------- Abgleich ----------

// Liest Zugang und letzten gemeinsamen Stand. Ein anderes Fenster kann sie geändert haben.
async function ladeZugang(tresor) {
  const pakete = await Promise.all(['zugang', 'basis'].map((name) => speicher.lies(name)));
  const [zugang, basis] = await Promise.all(pakete.map((p) => (p ? entschluessle(tresor, p) : null)));
  // Der gemerkte Stand kann noch von einer älteren Fassung der App stammen.
  hebeAn(basis);
  if (zustand.tresor === tresor) Object.assign(zustand, { zugang, zugangIv: pakete[0]?.iv ?? null, basis });
}

// Ergibt die Angaben für «schreibe», die den Abgleich anhalten, auch über das Sperren hinaus:
// die Einträge und den IV des gelesenen Zugangs. Ohne eingerichteten Abgleich ist nichts
// anzuhalten. Auch von der Prüfseite benutzt.
export async function haltAbgleichAn(ablage, tresor) {
  const paket = await ablage.lies('zugang');
  if (!paket) return [{}, null];
  const zugang = { ...await entschluessle(tresor, paket), pause: true };
  return [{ zugang: await verschluessle(tresor, zugang) }, paket.iv];
}

function istNichtHochgeladen() {
  const { zugang, basis, daten } = zustand;
  return Boolean(zugang) && !(basis && gleicherBestand(basis, daten));
}

function planeAbgleich(nachMs = ABGLEICH_NACH_MS) {
  clearTimeout(abgleichUhr);
  if (zustand.zugang) abgleichUhr = setTimeout(() => gleicheAbJetzt(), nachMs);
}

function zeigeLage() {
  if (zustand.tresor && zustand.bereich === 'mehr') zeichne();
}

// Ist ein Eingabefenster offen, wartet das Übernehmen, damit keine Eingabe verloren geht.
async function warteAufDialog(signal) {
  while (hole('dialog').open && !signal.aborted) {
    await new Promise((erfuellt) => { setTimeout(erfuellt, 400); });
  }
}

function neueUebernahme(tresor, signal, zugangIv, imDialog) {
  return async (arbeit, online) => {
    for (;;) {
      if (!imDialog) await warteAufDialog(signal);
      const ergebnis = await warteschlange.reihe(async () => {
        if (signal.aborted || zustand.tresor !== tresor) throw new AbgleichFehler('abgebrochen');
        if (!imDialog && hole('dialog').open) return null;
        const { daten, iv } = zustand;
        const neu = arbeit(daten);
        const basis = online ? gemeinsam(online) : null;
        const weitere = { basis: basis ? await verschluessle(tresor, basis) : null };
        if (gleicherBestand(neu.daten, daten)) {
          await speicher.schreibe(null, iv, weitere, zugangIv);
        } else {
          const entwurf = { ...neu.daten, einstellungen: daten.einstellungen };
          const paket = await verschluessle(tresor, entwurf);
          await speicher.schreibe(paket, iv, weitere, zugangIv);
          warteschlange.neuGeladen();
          uebernimm(tresor, entwurf, paket.iv);
        }
        if (zustand.tresor === tresor) {
          zustand.basis = basis;
          // Schon jetzt: Scheitert das Hochladen, ist der Konflikt danach nicht mehr erkennbar.
          meldeKonflikte(neu.konflikte);
        }
        return neu;
      });
      if (ergebnis) return ergebnis;
    }
  };
}

// Hält fest, dass «daten» jetzt auch online stehen und der Abgleich nicht mehr angehalten ist.
// Ohne «daten» gilt nur der neue Zugang, der Abgleich bleibt angehalten. Der Zugang wird nur
// geschrieben, wenn er sich ändert, und nur, wenn noch der gelesene mit «zugangIv» gespeichert ist.
function merkeAbgleich(tresor, signal, zugang, zugangIv, daten = null) {
  return warteschlange.reihe(async () => {
    if (signal.aborted || zustand.tresor !== tresor) throw new AbgleichFehler('abgebrochen');
    const neu = {};
    const weitere = {};
    if (zugang !== zustand.zugang || zugang.pause) {
      neu.zugang = { ...zugang, pause: daten === null };
      weitere.zugang = await verschluessle(tresor, neu.zugang);
      neu.zugangIv = weitere.zugang.iv;
    }
    if (daten) {
      neu.basis = daten;
      weitere.basis = await verschluessle(tresor, daten);
    }
    await speicher.schreibe(null, zustand.iv, weitere, zugangIv);
    if (zustand.tresor === tresor) Object.assign(zustand, neu);
  });
}

// «art» wie bei «waehleStand». «neuerZugang» gilt erst, wenn der Abgleich damit gelungen ist.
// Aus einem Dialog aufgerufen erscheint ein Fehler dort, sonst nur in der Statuszeile.
async function gleicheAbJetzt({ art = 'verbinden', imDialog = false, neuAnlegen = false, neuerZugang = null } = {}) {
  const { tresor } = zustand;
  if (!tresor) return;
  if (zustand.abbruch) {
    if (!imDialog && Date.now() - zustand.seit < ABGLEICH_HAENGT_MS) return;
    zustand.abbruch.abort();
  }
  const abbruch = new AbortController();
  const { signal } = abbruch;
  Object.assign(zustand, { abbruch, seit: Date.now() });
  const gilt = () => zustand.abbruch === abbruch;
  let nochmals = false;
  try {
    await warteschlange.reihe(pruefeGespeichertenStand);
    await ladeZugang(tresor);
    const { zugangIv } = zustand;
    const zugang = neuerZugang ?? zustand.zugang;
    if (!gilt() || !zugang) return;
    const github = neuesGithub(zugang, netz, signal);
    // Nach dem Einlesen einer Sicherung entscheidet zuerst der Benutzer. Ein neuer
    // Zugangsschlüssel wird trotzdem geprüft und gespeichert, sonst wäre keine Wahl möglich.
    if (zustand.zugang?.pause && art === 'verbinden') {
      if (!neuerZugang) return;
      await github.pruefePrivat();
      await github.lies();
      await merkeAbgleich(tresor, signal, zugang, zugangIv);
      if (gilt()) zustand.abgleichFehler = null;
      return;
    }
    zustand.abgleichFehler = null;
    zeigeLage();
    const { daten } = await gleicheAb({
      github, tresor, basis: zustand.basis, art, neuAnlegen, zeit: new Date().toISOString(),
      uebernimm: neueUebernahme(tresor, signal, zugangIv, imDialog),
    });
    await merkeAbgleich(tresor, signal, zugang, zugangIv, daten);
    if (!gilt()) return;
    const jetzt = new Date();
    zustand.um = [jetzt.getHours(), jetzt.getMinutes()].map((z) => String(z).padStart(2, '0')).join(':');
    nochmals = istNichtHochgeladen();
  } catch (fehler) {
    if (gilt() && istNeuererStand(fehler)) {
      await ladeNeu(tresor);
      nochmals = true;
    } else if (gilt() && fehler instanceof ZugangFehler) {
      // Es gilt, was im anderen Fenster gewählt wurde. Ist der Abgleich beendet, bleibt er es.
      await ladeZugang(tresor).catch(() => {});
      nochmals = true;
    } else if (gilt() && fehler.art !== 'abgebrochen') {
      zustand.abgleichFehler = fehler;
    }
    if (imDialog) throw fehler;
  } finally {
    if (gilt()) {
      zustand.abbruch = null;
      zeigeLage();
      if (nochmals) planeAbgleich();
    }
  }
}

function meldeKonflikte(konflikte) {
  if (!konflikte.length) return;
  zustand.hinweise = [...new Set([...zustand.hinweise, ...konflikte])];
  melde('Auf zwei Geräten verschieden geändert, es gilt die neuere Änderung. Betroffen: '
    + `${konflikte.slice(0, 3).join('; ')}${konflikte.length > 3 ? ' und weitere, siehe «Mehr»' : ''}.`);
}

function zugangsEingaben() {
  const konto = eingabe({ autocapitalize: 'none' });
  const bereich = eingabe({ autocapitalize: 'none' });
  const schluessel = el('input', { type: 'password', autocomplete: 'off' });
  return {
    felder: [
      beschriftet('Konto bei GitHub', konto),
      beschriftet('Name des privaten Bereichs', bereich),
      beschriftet('Zugangsschlüssel', schluessel, 'Bleibt verschlüsselt auf diesem Gerät.'),
    ],
    lies: () => leseZugang({
      konto: konto.value, bereich: bereich.value, schluessel: schluessel.value,
    }),
  };
}

// Beim Sperren bricht «sperre» auch diese Anfragen ab.
async function holeOnline(zugang) {
  zustand.einrichtung?.abort();
  const abbruch = new AbortController();
  zustand.einrichtung = abbruch;
  try {
    const github = neuesGithub(zugang, netz, abbruch.signal);
    await github.pruefePrivat();
    return await github.lies();
  } finally {
    if (zustand.einrichtung === abbruch) zustand.einrichtung = null;
  }
}

const ortVon = ({ konto, bereich }) => `${konto}/${bereich}`.toLowerCase();

function richteAbgleichEin() {
  const { felder, lies } = zugangsEingaben();
  zeigeDialog({
    titel: 'Abgleich einrichten',
    ok: 'Prüfen und abgleichen',
    inhalt: [
      el('p', {}, 'Deine Daten werden verschlüsselt in einen privaten Bereich bei GitHub geladen. '
        + 'Die Anleitung steht im README.'),
      ...felder,
    ],
    beiOk: async () => {
      const { tresor } = zustand;
      const zugang = lies();
      const stand = await holeOnline(zugang);
      if (!tresor || zustand.tresor !== tresor) return;
      if (stand) {
        frageVerbinden(zugang, stand.text);
        return;
      }
      await gleicheAbJetzt({ imDialog: true, neuAnlegen: true, neuerZugang: zugang });
      melde('Der Abgleich ist eingerichtet.');
    },
  });
}

// Der Online-Bestand hat ein eigenes Passwort. Danach gilt es auch auf diesem Gerät.
function frageVerbinden(zugang, text) {
  const { zugangIv } = zustand;
  const passwort = el('input', { type: 'password', autocomplete: 'off' });
  const art = auswahl([
    ['erstmals', 'Beide zusammenführen'],
    ['online', 'Nur die Online-Daten behalten'],
    ['lokal', 'Nur die Daten dieses Geräts behalten, für alle Geräte'],
  ], 'erstmals');
  zeigeDialog({
    titel: 'Online gibt es schon Daten',
    ok: 'Verbinden',
    gefahr: true,
    inhalt: [
      el('p', {}, 'Danach gilt auf diesem Gerät das Passwort der Online-Daten.'),
      beschriftet('Passwort der Online-Daten', passwort),
      beschriftet('Daten dieses Geräts und Online-Daten', art),
    ],
    beiOk: async () => {
      const alter = zustand.tresor;
      const { tresor, daten: online } = await oeffneOnline(text, passwort.value);
      zustand.abbruch?.abort();
      const konflikte = await warteschlange.reihe(async () => {
        const { daten, iv, basis: letzte } = zustand;
        if (!alter || zustand.tresor !== alter) throw new EingabeFehler('Zahlzeit ist gesperrt.');
        // War dieses Gerät schon mit demselben Bereich verbunden, ist «letzte» der Stand von damals.
        const frueher = letzte && (letzte.ort ?? ortVon(zugang)) === ortVon(zugang) ? letzte : null;
        const neu = waehleStand(daten, online, frueher, art.value, new Date().toISOString());
        const entwurf = { ...neu.daten, einstellungen: daten.einstellungen };
        const [neuerZugang, basis] = [{ ...zugang, pause: false }, gemeinsam(online)];
        const paket = await verschluessle(tresor, entwurf);
        const zugangsPaket = await verschluessle(tresor, neuerZugang);
        const weitere = { zugang: zugangsPaket, basis: await verschluessle(tresor, basis) };
        try {
          await speicher.schreibe(paket, iv, weitere, zugangIv);
        } catch (fehler) {
          // Hinter dem Dialog soll stehen, was im anderen Fenster gewählt wurde.
          if (fehler instanceof ZugangFehler) {
            await ladeZugang(alter).catch(() => {});
            zeigeLage();
          }
          throw fehler;
        }
        if (zustand.tresor !== alter) return [];
        warteschlange.neuGeladen();
        Object.assign(zustand, {
          tresor, zugang: neuerZugang, zugangIv: zugangsPaket.iv, basis, abbruch: null, abgleichFehler: null,
        });
        uebernimm(tresor, entwurf, paket.iv);
        return neu.konflikte;
      });
      if (zustand.tresor !== tresor) return;
      melde('Verbunden. Ab jetzt gilt das Passwort der Online-Daten.');
      meldeKonflikte(konflikte);
      planeAbgleich(0);
    },
  });
}

async function verbindeMitOnline() {
  const { tresor, zugang } = zustand;
  const stand = await holeOnline(zugang);
  if (zustand.tresor !== tresor) return;
  if (!stand) throw new AbgleichFehler('fehlt');
  frageVerbinden(zugang, stand.text);
}

function gibSchluesselEin() {
  const schluessel = el('input', { type: 'password', autocomplete: 'off' });
  zeigeDialog({
    titel: 'Neuer Zugangsschlüssel',
    ok: 'Prüfen und speichern',
    inhalt: [beschriftet('Zugangsschlüssel', schluessel, `Für ${zustand.zugang.konto}/${zustand.zugang.bereich}`)],
    beiOk: async () => {
      await gleicheAbJetzt({
        imDialog: true, neuerZugang: leseZugang({ ...zustand.zugang, schluessel: schluessel.value }),
      });
      melde('Der neue Zugangsschlüssel ist gespeichert.');
    },
  });
}

function frageAbgleichBeenden() {
  frage('Abgleich beenden?',
    'Der Zugangsschlüssel wird von diesem Gerät entfernt. Die Daten bleiben hier und bei GitHub.',
    'Beenden',
    async () => {
      zustand.abbruch?.abort();
      const { tresor } = zustand;
      await warteschlange.reihe(async () => {
        await pruefeGespeichertenStand();
        // Der letzte gemeinsame Stand bleibt: Beim erneuten Verbinden zeigt er, was schon
        // gemeinsam war. «ort» sagt, zu welchem Bereich er gehört.
        const { iv, zugang, basis } = zustand;
        const letzte = basis && zugang ? { ...basis, ort: ortVon(zugang) } : basis;
        await speicher.schreibe(null, iv, {
          zugang: null, basis: letzte ? await verschluessle(tresor, letzte) : null,
        });
        if (zustand.tresor === tresor) zustand.basis = letzte;
      });
      if (zustand.tresor !== tresor) return;
      Object.assign(zustand, {
        zugang: null, zugangIv: null, abbruch: null, um: null, abgleichFehler: null, hinweise: [],
      });
      zeichne();
      melde('Abgleich beendet.');
    });
}

function frageStand(art) {
  const lokal = art === 'lokal';
  frage(lokal ? 'Gilt der Stand dieses Geräts für alle?' : 'Online-Stand holen?',
    lokal
      ? 'Der Online-Stand wird ersetzt. Ersetzte Einträge kommen auch von anderen Geräten nicht zurück.'
      : 'Der Online-Stand ersetzt die Daten auf diesem Gerät.',
    lokal ? 'Gilt für alle Geräte' : 'Online-Stand holen',
    async () => {
      await gleicheAbJetzt({ art, imDialog: true });
      melde('Abgeglichen.');
    });
}

function zeichneAbgleich() {
  const { zugang, abbruch, abgleichFehler, um, hinweise } = zustand;
  if (!zugang) {
    return [
      el('h2', {}, 'Abgleich'),
      leer('Freiwillig: Zahlzeit auf mehreren eigenen Geräten benutzen, verschlüsselt über GitHub.'),
      abgleichFehler ? el('p', { klasse: 'warnung' }, fehlertext(abgleichFehler)) : null,
      el('div', { klasse: 'knoepfe' }, knopf('Abgleich einrichten', richteAbgleichEin)),
    ].filter(Boolean);
  }
  const offen = istNichtHochgeladen();
  let lage = offen ? 'Noch nicht hochgeladen.' : `Abgeglichen${um ? ` um ${um}` : ''}.`;
  if (zugang.pause) {
    lage = 'Angehalten: Du hast eine Sicherung eingelesen. Gilt sie für alle Geräte?'
      + `${abgleichFehler ? ` ${fehlertext(abgleichFehler)}` : ''}`;
  } else if (abbruch) lage = 'Wird abgeglichen …';
  else if (abgleichFehler?.art === 'offline') lage = `Offline. ${abgleichFehler.message}`;
  else if (abgleichFehler) lage = fehlertext(abgleichFehler) + (offen ? ' Noch nicht hochgeladen.' : '');
  const auswege = {
    fehlt: [knopf('Daten neu hochladen', () => frage('Daten neu hochladen?',
      `Bei GitHub ist die Datei verschwunden. ${zugang.pause ? 'Die eingelesene Sicherung wird hochgeladen '
        + 'und gilt dann für alle Geräte.' : 'Der Stand dieses Geräts wird neu hochgeladen.'}`, 'Hochladen',
      () => gleicheAbJetzt({ art: zugang.pause ? 'lokal' : 'verbinden', imDialog: true, neuAnlegen: true })))],
    passwort: [knopf('Mit dem Online-Passwort verbinden', () => versuche(verbindeMitOnline))],
  };
  const waehlen = [
    knopf(zugang.pause ? 'Sicherung gilt für alle Geräte' : 'Stand dieses Geräts gilt für alle',
      () => frageStand('lokal')),
    knopf('Online-Stand holen', () => frageStand('online')),
  ];
  return [
    el('h2', {}, 'Abgleich'),
    el('p', { klasse: zugang.pause || abgleichFehler ? 'warnung' : '', role: 'status' }, lage),
    hinweise.length ? leer(`Auf zwei Geräten verschieden geändert: ${hinweise.join('; ')}.`) : null,
    el('div', { klasse: 'knoepfe' },
      ...(zugang.pause || abgleichFehler?.art === 'ungueltig' ? waehlen : []),
      ...(auswege[abgleichFehler?.art] ?? []),
      zugang.pause ? null : knopf('Jetzt abgleichen', () => gleicheAbJetzt(), 'haupt'),
      knopf('Neuen Zugangsschlüssel eingeben', gibSchluesselEin),
      knopf('Abgleich beenden', frageAbgleichBeenden)),
  ].filter(Boolean);
}

// ---------- Sperren und Entsperren ----------

function sperre() {
  clearTimeout(abgleichUhr);
  zustand.abbruch?.abort();
  zustand.einrichtung?.abort();
  leereZustand();
  schliesseDialog();
  melde('');
  hole('inhalt').replaceChildren();
  hole('monat-text').textContent = '';
  hole('app').hidden = true;
  delete document.documentElement.dataset.farbe;
  zeigeSperrbildschirm();
}

function abgelaufen() {
  return zustand.tresor !== null && Date.now() - letzteEingabe >= SPERRE_NACH_MS;
}

// Nach dem Ruhezustand darf die erste Eingabe die Frist nicht verlängern.
function merkeEingabe() {
  if (abgelaufen()) sperre();
  else letzteEingabe = Date.now();
}

// Nach Mitternacht stimmen «überfällig» und «bald fällig» sonst nicht mehr.
function pruefeZeit() {
  if (abgelaufen()) sperre();
  else if (zustand.tresor && zustand.tag !== heute()) zeichne();
}

async function zeigeSperrbildschirm(hinweis = '') {
  const ort = hole('sperre');
  ort.hidden = false;
  ort.replaceChildren(el('h1', {}, 'Zahlzeit'));
  try {
    const paket = await speicher.lies();
    const ersetzt = await speicher.lies('ersetzt');
    if (zustand.tresor) return;
    // Bei einem beschädigten Paket kann der IV fehlen. «null» hiesse, es sei nichts gespeichert.
    ort.replaceChildren(el('h1', {}, 'Zahlzeit'),
      paket ? entsperrFormular(hinweis, paket.iv ?? '') : ersterStart(hinweis));
    if (paket && ersetzt) {
      ort.append(knopf('Ersetzten Bestand zurückholen', () => {
        ort.replaceChildren(el('h1', {}, 'Ersetzten Bestand zurückholen'), rueckholFormular(paket.iv ?? ''));
      }));
    }
    ort.querySelector('input').focus();
  } catch {
    ort.append(el('p', { klasse: 'fehler' },
      'Der Speicher des Browsers ist nicht erreichbar. Bitte die Seite neu laden, '
      + 'nicht im privaten Fenster.'));
  }
}

// «zweiterKnopf» steht unter dem ersten und ist wie dieser gesperrt, solange «beiOk» läuft.
function passwortFormular(felder, knopftext, hinweis, beiOk, zweiterKnopf = null) {
  const fehlerfeld = el('p', { klasse: 'fehler', role: 'alert' }, hinweis);
  const okKnopf = el('button', { type: 'submit', klasse: 'haupt' }, knopftext);
  const formular = el('form', { noValidate: true }, ...felder, fehlerfeld, okKnopf, zweiterKnopf);
  formular.addEventListener('submit', async (ereignis) => {
    ereignis.preventDefault();
    if (okKnopf.disabled) return;
    okKnopf.disabled = true;
    if (zweiterKnopf) zweiterKnopf.disabled = true;
    okKnopf.textContent = 'Einen Moment …';
    fehlerfeld.textContent = '';
    try {
      await beiOk();
    } catch (fehler) {
      fehlerfeld.textContent = fehlertext(fehler);
    }
    okKnopf.disabled = false;
    if (zweiterKnopf) zweiterKnopf.disabled = false;
    okKnopf.textContent = knopftext;
  });
  return formular;
}

function entsperrFormular(hinweis, bisherigerIv) {
  const passwort = el('input', { type: 'password', autocomplete: 'current-password' });
  return passwortFormular([beschriftet('Passwort', passwort)], 'Entsperren', hinweis, async () => {
    const paket = await speicher.lies();
    const { tresor, daten } = await oeffne(passwort.value, paket);
    entsperre(tresor, pruefeDaten(daten), paket.iv);
  }, knopf('Sicherung einlesen', () => {
    hole('sperre').replaceChildren(el('h1', {}, 'Sicherung einlesen'), rettungsFormular(bisherigerIv));
  }));
}

// Für beschädigte Browserdaten oder ein vergessenes Passwort: ersetzt die gespeicherten Daten,
// ohne sie zu öffnen. Ab dann gilt das Passwort der Sicherung. Der ersetzte Bestand bleibt
// verschlüsselt aufbewahrt. Der Zugangsschlüssel gehörte zum alten Passwort und fällt weg.
// Auch von der Prüfseite benutzt.
export async function ersetzeDurchSicherung(ablage, text, passwort, bisherigerIv) {
  const daten = pruefeDaten(await leseSicherung(text, passwort));
  const tresor = await neuerTresor(passwort);
  const paket = await verschluessle(tresor, daten);
  const ersetzt = await ablage.lies();
  await ablage.schreibe(paket, bisherigerIv, { ersetzt, zugang: null, basis: null });
  return { tresor, daten, iv: paket.iv };
}

// Tauscht den jetzigen und den ersetzten Bestand. Auch von der Prüfseite benutzt.
export async function holeErsetzten(ablage, passwort, bisherigerIv) {
  const paket = await ablage.lies('ersetzt');
  const { tresor, daten } = await oeffne(passwort, paket);
  pruefeDaten(daten);
  const ersetzt = await ablage.lies();
  await ablage.schreibe(paket, bisherigerIv, { ersetzt, zugang: null, basis: null });
  return { tresor, daten, iv: paket.iv };
}

function rueckholFormular(bisherigerIv) {
  const passwort = el('input', { type: 'password', autocomplete: 'off' });
  return passwortFormular([
    el('p', {}, 'Holt den Bestand zurück, den du hier zuletzt durch eine Sicherung ersetzt hast. '
      + 'Der jetzige Bestand wird dafür aufbewahrt. Ein Abgleich ist danach neu einzurichten.'),
    beschriftet('Passwort des ersetzten Bestands', passwort),
  ], 'Zurückholen', '', async () => {
    let ergebnis;
    try {
      ergebnis = await holeErsetzten(speicher, passwort.value, bisherigerIv);
    } catch (fehler) {
      if (!(fehler instanceof KonfliktFehler)) throw fehler;
      zeigeSperrbildschirm('Nichts zurückgeholt: In einem anderen Fenster wurde unterdessen etwas geändert.');
      return;
    }
    entsperre(ergebnis.tresor, ergebnis.daten, ergebnis.iv);
    melde('Zurückgeholt. Ab jetzt gilt das Passwort dieses Bestands.');
  }, knopf('Zurück', () => zeigeSperrbildschirm()));
}

function rettungsFormular(bisherigerIv) {
  const datei = el('input', { type: 'file', accept: '.json,application/json' });
  const passwort = el('input', { type: 'password', autocomplete: 'off' });
  const einverstanden = el('input', { type: 'checkbox', autocomplete: 'off' });
  return passwortFormular([
    el('p', {}, 'Für den Fall, dass sich Zahlzeit auch mit dem richtigen Passwort nicht entsperren lässt.'),
    el('p', { klasse: 'warnung' },
      'Die Sicherung ersetzt alle Daten, die in diesem Browser gespeichert sind. '
      + 'Der ersetzte Bestand bleibt verschlüsselt aufbewahrt, bis du hier wieder etwas ersetzt.'),
    beschriftet('Sicherungsdatei', datei),
    beschriftet('Passwort der Sicherung', passwort, 'Mit diesem Passwort entsperrst du Zahlzeit danach.'),
    beschriftet('Ja, die gespeicherten Daten ersetzen', einverstanden),
  ], 'Daten ersetzen', '', async () => {
    if (!datei.files.length) throw new EingabeFehler('Bitte eine Sicherungsdatei wählen.');
    if (!einverstanden.checked) {
      throw new EingabeFehler('Bitte bestätigen, dass die gespeicherten Daten ersetzt werden.');
    }
    let ergebnis;
    try {
      ergebnis = await ersetzeDurchSicherung(
        speicher, await datei.files[0].text(), passwort.value, bisherigerIv,
      );
    } catch (fehler) {
      if (!(fehler instanceof KonfliktFehler)) throw fehler;
      zeigeSperrbildschirm('Nichts ersetzt: In einem anderen Fenster wurde unterdessen etwas geändert.');
      return;
    }
    entsperre(ergebnis.tresor, ergebnis.daten, ergebnis.iv);
    melde('Sicherung eingelesen. Ab jetzt gilt das Passwort der Sicherung.');
  }, knopf('Zurück', () => zeigeSperrbildschirm()));
}

function ersterStart(hinweis) {
  const passwort = el('input', { type: 'password', autocomplete: 'new-password' });
  const nochmals = el('input', { type: 'password', autocomplete: 'new-password' });
  return passwortFormular([
    el('p', {}, 'Willkommen. Wähle ein Passwort, mit dem deine Daten verschlüsselt werden.'),
    el('p', { klasse: 'warnung' },
      'Ohne dieses Passwort sind die Daten nicht wiederherstellbar. Niemand kann es zurücksetzen.'),
    beschriftet('Passwort', passwort, `Mindestens ${PASSWORT_MINDESTLAENGE} Zeichen`),
    beschriftet('Passwort wiederholen', nochmals,
      'Eine vorhandene Sicherung kannst du danach unter «Mehr» einlesen.'),
  ], 'Neu beginnen', hinweis, async () => {
    if (!passwortLangGenug(passwort.value)) {
      throw new EingabeFehler(`Das Passwort braucht mindestens ${PASSWORT_MINDESTLAENGE} Zeichen.`);
    }
    if (passwort.value !== nochmals.value) {
      throw new EingabeFehler('Die beiden Passwörter sind verschieden.');
    }
    const tresor = await neuerTresor(passwort.value);
    const daten = leereDaten(new Date().toISOString());
    const paket = await verschluessle(tresor, daten);
    try {
      await speicher.schreibe(paket, null);
    } catch (fehler) {
      if (!(fehler instanceof KonfliktFehler)) throw fehler;
      zeigeSperrbildschirm('In einem anderen Fenster wurde schon ein Passwort gesetzt. Bitte damit entsperren.');
      return;
    }
    entsperre(tresor, daten, paket.iv);
  }, knopf('Mit vorhandenen Daten verbinden', () => {
    hole('sperre').replaceChildren(el('h1', {}, 'Mit vorhandenen Daten verbinden'), verbindungsFormular());
  }));
}

function verbindungsFormular() {
  const { felder, lies } = zugangsEingaben();
  const passwort = el('input', { type: 'password', autocomplete: 'current-password' });
  return passwortFormular([
    el('p', {}, 'Mit denselben Angaben wie auf deinem anderen Gerät.'),
    ...felder,
    beschriftet('Bestehendes Passwort von Zahlzeit', passwort),
  ], 'Verbinden', '', async () => {
    const zugang = { ...lies(), pause: false };
    const stand = await holeOnline(zugang);
    if (!stand) throw new AbgleichFehler('fehlt');
    const { tresor, daten } = await oeffneOnline(stand.text, passwort.value);
    const paket = await verschluessle(tresor, daten);
    try {
      await speicher.schreibe(paket, null, {
        zugang: await verschluessle(tresor, zugang), basis: await verschluessle(tresor, daten),
      });
    } catch (fehler) {
      if (!(fehler instanceof KonfliktFehler)) throw fehler;
      zeigeSperrbildschirm('In einem anderen Fenster wurde schon ein Passwort gesetzt. Bitte damit entsperren.');
      return;
    }
    entsperre(tresor, daten, paket.iv);
  }, knopf('Zurück', () => zeigeSperrbildschirm()));
}

async function beginneAbgleich(tresor) {
  try {
    await ladeZugang(tresor);
    zeigeLage();
    planeAbgleich(0);
  } catch (fehler) {
    if (zustand.tresor === tresor) zustand.abgleichFehler = fehler;
  }
}

function entsperre(tresor, daten, iv) {
  hole('sperre').replaceChildren();
  hole('sperre').hidden = true;
  hole('app').hidden = false;
  letzteEingabe = Date.now();
  warteschlange.neuGeladen();
  // Der Monat kann gewechselt haben, während die App gesperrt war.
  Object.assign(zustand, { tresor, daten, iv, monat: monatVon(heute()) });
  zeichne();
  // Bittet den Browser, die Daten bei Platzmangel nicht zu räumen. Eine Garantie ist das nicht.
  navigator.storage?.persist?.().catch(() => {});
  beginneAbgleich(tresor);
}

// ---------- Rahmen ----------

function zeichne() {
  if (!zustand.tresor) return;
  zustand.tag = heute();
  const { farbe } = zustand.daten.einstellungen;
  if (farbe === 'auto') delete document.documentElement.dataset.farbe;
  else document.documentElement.dataset.farbe = farbe;
  hole('monat-text').textContent = formatMonat(zustand.monat);
  hole('navigation').replaceChildren(...Object.entries(BEREICHE).map(([bereich, [text]]) => {
    const eintrag = knopf(text, () => geheZu({ bereich }));
    if (bereich === zustand.bereich) eintrag.setAttribute('aria-current', 'page');
    return eintrag;
  }));
  hole('inhalt').replaceChildren(...BEREICHE[zustand.bereich][1]());
}

function geheZu(ziel) {
  Object.assign(zustand, ziel);
  zeichne();
  window.scrollTo(0, 0);
}

function waehle(ziel) {
  Object.assign(zustand, ziel);
  zeichne();
}

function verschiebeMonat(anzahl) {
  const monat = plusMonate(zustand.monat, anzahl);
  if (monat >= '2000-01' && monat <= '2199-12') waehle({ monat });
}

// Neue Einträge beginnen im gewählten Monat.
function vorschlagsDatum() {
  return zustand.monat === monatVon(heute()) ? heute() : `${zustand.monat}-01`;
}

// ---------- Übersicht ----------

function kachel(titel, wert, zusatz, klasse = '') {
  return el('div', { klasse: `karte kachel ${klasse}` },
    el('p', { klasse: 'leise' }, titel),
    el('p', { klasse: 'wert' }, wert),
    zusatz ? el('p', { klasse: 'leise' }, zusatz) : null);
}

function zeichneUebersicht() {
  const { daten, monat } = zustand;
  const tag = heute();
  const stand = monatsStand(daten, monat, tag);
  const budget = budgetStand(daten, monat);
  const pflichten = verpflichtungen(daten, monat, tag);
  const letzte = buchungenImMonat(daten, monat).slice(0, 5);
  const fehlbetrag = stand.ueberschuss < 0;
  const hinweise = auffaelligeTexte(vergleiche(daten, monat, tag), findeRegelmaessige(daten, tag)).slice(0, 3);
  return [
    el('h1', {}, 'Übersicht'),
    el('div', { klasse: 'kacheln' },
      kachel(fehlbetrag ? 'Voraussichtlicher Fehlbetrag' : 'Voraussichtlicher Überschuss',
        formatBetrag(stand.ueberschuss), 'Einnahmen − Ausgaben − offene Rechnungen',
        fehlbetrag ? 'gross negativ' : 'gross'),
      kachel('Einnahmen', formatBetrag(stand.einnahmen)),
      kachel('Ausgaben', formatBetrag(stand.ausgaben)),
      kachel('Offene Rechnungen', formatBetrag(stand.offen),
        stand.vorschau ? `dazu Vorschau ${formatBetrag(stand.vorschau)}` : ''),
      kachel('Verbleibendes Budget',
        budget.zeilen.length ? formatBetrag(budget.verbleibend) : '–',
        budget.zeilen.length ? '' : 'Noch kein Budget gesetzt')),
    el('div', { klasse: 'knoepfe' },
      knopf(`${stand.anzahlUeberfaellig} überfällig`,
        () => geheZu({ bereich: 'rechnungen', filter: 'ueberfaellig' }),
        stand.anzahlUeberfaellig ? 'gefahr' : ''),
      knopf(`${stand.anzahlBaldFaellig} in den nächsten 7 Tagen fällig`,
        () => geheZu({ bereich: 'rechnungen', filter: 'offen', monat: monatVon(tag) }))),
    ...(hinweise.length ? [el('section', { klasse: 'karte stapel' },
      el('h2', {}, 'Das fällt auf'),
      ...hinweise.map(({ text }) => el('p', { klasse: 'notiz' }, text)),
      el('div', { klasse: 'knoepfe' },
        knopf('Zum Assistenten', () => geheZu({ bereich: 'buchungen', ansicht: 'assistent' }))))] : []),
    el('div', { klasse: 'spalten' },
      el('section', { klasse: 'stapel' },
        el('h2', {}, 'Bevorstehende Verpflichtungen'),
        pflichten.length
          ? el('ul', { klasse: 'stapel' }, ...pflichten.map((r) => rechnungsKarte(r, tag)))
          : leer('Keine offenen Rechnungen.')),
      el('section', { klasse: 'stapel' },
        el('h2', {}, 'Letzte Buchungen'),
        letzte.length ? buchungsListe(letzte) : leer('Noch keine Buchungen in diesem Monat.'))),
  ];
}

// ---------- Rechnungen ----------

// Auch von der Prüfseite benutzt.
export function rechnungsKarte(rechnung, tag, knoepfe = []) {
  const angaben = [`fällig ${formatDatum(rechnung.faellig)}`, rechnung.kategorie];
  if (rechnung.wiederholung !== 'keine') angaben.push(WIEDERHOLUNGEN[rechnung.wiederholung].toLowerCase());
  let lage = null;
  if (rechnung.vorschau) lage = el('p', { klasse: 'leise' }, 'Vorschau, noch nicht erfasst');
  else if (rechnung.bezahltAm) lage = el('p', {}, `Bezahlt am ${formatDatum(rechnung.bezahltAm)}`);
  else if (istUeberfaellig(rechnung, tag)) lage = el('p', { klasse: 'warnung' }, 'Überfällig');
  return el('li', { klasse: rechnung.vorschau ? 'karte eintrag vorschau' : 'karte eintrag' },
    el('div', { klasse: 'zeile' },
      el('span', { klasse: 'name' }, rechnung.empfaenger),
      el('span', { klasse: 'betrag' }, formatBetrag(rechnung.betrag))),
    el('p', { klasse: 'leise' }, angaben.join(' · ')),
    lage,
    rechnung.notiz ? el('p', { klasse: 'notiz' }, rechnung.notiz) : null,
    knoepfe.length ? el('div', { klasse: 'knoepfe' }, ...knoepfe) : null);
}

function rechnungsKnoepfe(rechnung) {
  if (rechnung.vorschau) return [];
  return [
    rechnung.bezahltAm
      ? knopf('Zahlung zurücknehmen', () => frageZuruecknehmen(rechnung))
      : knopf('Bezahlt', () => frageBezahlt(rechnung), 'haupt'),
    knopf('Bearbeiten', () => bearbeiteRechnung(rechnung)),
  ];
}

function zeichneRechnungen() {
  const { daten, monat, filter } = zustand;
  const tag = heute();
  const inhalt = {
    offen: () => verpflichtungen(daten, monat, tag),
    ueberfaellig: () => ueberfaellige(daten, tag),
    bezahlt: () => bezahlteRechnungen(daten, monat),
  };
  const erklaerung = {
    offen: `Unbezahlt im ${formatMonat(monat)}`
      + (monat === monatVon(tag) ? ', dazu ältere und in den nächsten 7 Tagen fällige' : ''),
    ueberfaellig: 'Überfällige aus allen Monaten',
    bezahlt: `Bezahlt im ${formatMonat(monat)}`,
  };
  const liste = inhalt[filter]();
  return [
    el('div', { klasse: 'zeile' },
      el('h1', {}, 'Rechnungen'),
      knopf('Rechnung erfassen', () => bearbeiteRechnung(null), 'haupt')),
    umschalter('Filter', [['offen', 'Offen'], ['ueberfaellig', 'Überfällig'], ['bezahlt', 'Bezahlt']],
      filter, (wert) => waehle({ filter: wert })),
    leer(erklaerung[filter]),
    liste.length
      ? el('ul', { klasse: 'stapel raster' },
        ...liste.map((r) => rechnungsKarte(r, tag, rechnungsKnoepfe(r))))
      : leer('Keine Rechnungen.'),
  ];
}

function bearbeiteRechnung(rechnung) {
  const bezahlt = Boolean(rechnung?.bezahltAm);
  const empfaenger = eingabe({ value: rechnung?.empfaenger ?? '' });
  const betrag = betragEingabe(rechnung?.betrag);
  const faellig = eingabe({ type: 'date', value: rechnung?.faellig ?? vorschlagsDatum(), disabled: bezahlt });
  const kategorie = auswahl(alsPaare(AUSGABEKATEGORIEN), rechnung?.kategorie ?? 'Sonstiges');
  const wiederholung = auswahl(Object.entries(WIEDERHOLUNGEN), rechnung?.wiederholung ?? 'keine');
  wiederholung.disabled = bezahlt;
  const notiz = notizEingabe(rechnung?.notiz ?? '');
  zeigeDialog({
    titel: rechnung ? 'Rechnung bearbeiten' : 'Rechnung erfassen',
    neu: !rechnung,
    inhalt: [
      bezahlt ? leer('Diese Rechnung ist bezahlt. Änderungen gelten auch für ihre Ausgabe. '
        + 'Fälligkeit und Wiederholung sind erst nach dem Zurücknehmen der Zahlung änderbar.') : null,
      beschriftet('Empfänger', empfaenger),
      beschriftet('Betrag in CHF', betrag),
      beschriftet('Fällig am', faellig,
        rechnung && !bezahlt && rechnung.wiederholung !== 'keine'
          ? 'Ein neues Datum gilt auch als Ausgangstag für die folgenden Rechnungen.' : ''),
      beschriftet('Kategorie', kategorie),
      beschriftet('Wiederholung', wiederholung),
      beschriftet('Notiz', notiz),
    ].filter(Boolean),
    loeschen: rechnung ? () => frageRechnungLoeschen(rechnung) : null,
    beiOk: async () => {
      const gespeichert = await aendere((daten, werk) => speichereRechnung(daten, {
        empfaenger: empfaenger.value, betrag: betrag.value, faellig: faellig.value,
        kategorie: kategorie.value, wiederholung: wiederholung.value, notiz: notiz.value,
      }, rechnung?.id, werk));
      melde(`Rechnung gespeichert, fällig am ${formatDatum(gespeichert.faellig)}.`);
    },
  });
}

function frageRechnungLoeschen(rechnung) {
  let text = 'Die Rechnung wird endgültig gelöscht.';
  if (rechnung.bezahltAm) text += ' Auch die zugehörige Ausgabe wird entfernt.';
  else if (rechnung.wiederholung !== 'keine') text += ' Damit endet auch ihre Wiederholung.';
  frage('Rechnung löschen?', text, 'Löschen', async () => {
    await aendere((daten, werk) => loescheRechnung(daten, rechnung.id, werk));
    melde('Rechnung gelöscht.');
  });
}

function frageBezahlt(rechnung) {
  const datum = eingabe({ type: 'date', value: heute() });
  zeigeDialog({
    titel: 'Rechnung bezahlt',
    inhalt: [
      el('p', {}, `${rechnung.empfaenger}, ${formatBetrag(rechnung.betrag)}`),
      beschriftet('Bezahlt am', datum, 'Dazu entsteht eine Ausgabe mit diesem Datum.'),
    ],
    ok: 'Bezahlt',
    beiOk: async () => {
      await aendere((daten, werk) => bezahleRechnung(daten, rechnung.id, datum.value, werk));
      melde('Rechnung als bezahlt markiert.');
    },
  });
}

function frageZuruecknehmen(rechnung) {
  const folge = folgeZustand(zustand.daten, rechnung.id);
  const texte = {
    keine: rechnung.wiederholung === 'keine' ? '' : ' Die Wiederholung bleibt beendet.',
    beendet: ' Die nächste Rechnung bleibt bestehen, die Wiederholung bleibt beendet.',
    offen: ' Die daraus entstandene nächste Rechnung wird ebenfalls entfernt.',
    bearbeitet: ' Achtung: Die daraus entstandene nächste Rechnung hast du bearbeitet. '
      + 'Sie wird samt deinen Änderungen entfernt.',
    bezahlt: '',
  };
  frage('Zahlung zurücknehmen?',
    `Die Rechnung ist danach wieder offen und ihre Ausgabe wird entfernt.${texte[folge]}`,
    'Zurücknehmen',
    async () => {
      await aendere((daten, werk) => nimmZahlungZurueck(daten, rechnung.id, werk, folge === 'bearbeitet'));
      melde('Zahlung zurückgenommen.');
    });
}

// ---------- Buchungen ----------

function buchungsListe(buchungen) {
  return el('ul', { klasse: 'karte' }, ...buchungen.map((b) => {
    const umbuchung = b.kategorie === UMBUCHUNG;
    const angaben = [formatDatum(b.datum), b.kategorie];
    if (umbuchung) angaben.push('zählt nicht mit');
    if (b.rechnungId) angaben.push('aus Rechnung');
    const einnahme = b.art === 'einnahme';
    return el('li', {}, el('button', {
      type: 'button', klasse: 'buchung', beiKlick: () => oeffneBuchung(b),
    },
    el('span', { klasse: 'zeile' },
      el('span', { klasse: 'name' }, b.haendler),
      el('span', { klasse: einnahme && !umbuchung ? 'betrag einnahme' : 'betrag' },
        `${einnahme ? '+' : '−'} ${formatBetrag(b.betrag)}`)),
    el('span', { klasse: 'leise' }, angaben.join(' · '))));
  }));
}

function oeffneBuchung(buchung) {
  if (buchung.rechnungId) bearbeiteRechnung(finde(zustand.daten.rechnungen, buchung.rechnungId));
  else bearbeiteBuchung(buchung);
}

function zeichneBuchungen() {
  const { ansicht } = zustand;
  const ansichten = { liste: zeichneBuchungsListe, auswertung: zeichneAuswertung, assistent: zeichneAssistent };
  return [
    el('div', { klasse: 'zeile' },
      el('h1', {}, 'Buchungen'),
      el('div', { klasse: 'knoepfe' },
        knopf('Buchung erfassen', () => bearbeiteBuchung(null), 'haupt'),
        knopf('Kontoauszug einlesen', waehleAuszug))),
    ...(zustand.ergebnis ? [zeichneErgebnisDesAuszugs(zustand.ergebnis)] : []),
    umschalter('Ansicht', [['liste', 'Liste'], ['auswertung', 'Auswertung'], ['assistent', 'Assistent']],
      ansicht, (wert) => waehle({ ansicht: wert })),
    ...ansichten[ansicht](),
  ];
}

function zeichneBuchungsListe() {
  const ergebnis = el('div', { klasse: 'stapel' });
  const suchfeld = eingabe({ type: 'search', value: zustand.suche });
  const zeichneErgebnis = () => {
    const gesucht = zustand.suche.trim() !== '';
    const liste = gesucht
      ? sucheBuchungen(zustand.daten, zustand.suche) : buchungenImMonat(zustand.daten, zustand.monat);
    ergebnis.replaceChildren(
      leer(gesucht ? `${liste.length} gefunden, in allen Monaten` : formatMonat(zustand.monat)),
      liste.length ? buchungsListe(liste) : leer('Keine Buchungen.'),
    );
  };
  suchfeld.addEventListener('input', () => {
    zustand.suche = suchfeld.value;
    zeichneErgebnis();
  });
  zeichneErgebnis();
  return [beschriftet('Suchen', suchfeld), ergebnis];
}

function zeichneAuswertung() {
  const { daten, monat, gruppe } = zustand;
  const imJahr = zustand.zeitraum === 'jahr';
  const jahr = monat.slice(0, 4);
  const { gesamt, gruppen } = auswertung(daten, imJahr ? jahr : monat, gruppe);
  return [
    umschalter('Zeitraum', [['monat', 'Monat'], ['jahr', 'Jahr']],
      zustand.zeitraum, (wert) => waehle({ zeitraum: wert })),
    umschalter('Gruppieren nach', [['kategorie', 'Kategorien'], ['haendler', 'Händler']],
      gruppe, (wert) => waehle({ gruppe: wert })),
    el('p', {}, `Ausgaben im ${imJahr ? `Jahr ${jahr}` : formatMonat(monat)}: ${formatBetrag(gesamt)}`),
    ...(gruppen.length ? gruppen.map((g) => aufklappbar([
      el('span', { klasse: 'name' }, g.name),
      el('div', { klasse: 'zeile' },
        el('span', { klasse: 'betrag' }, formatBetrag(g.betrag)),
        el('span', {}, g.anteil)),
      balken(g.betrag, gesamt),
    ], () => [buchungsListe(g.buchungen)]))
      : [leer(`Keine Ausgaben in diesem ${imJahr ? 'Jahr' : 'Monat'}.`)]),
  ];
}

// ---------- Assistent ----------

const BUCHUNGEN_FEHLEN = 'Hier fehlen noch Buchungen.';

const schnittText = (k, bisher) => (
  `${k.name}: ${bisher ? 'bisher ' : ''}${formatBetrag(k.betrag)}, im Schnitt ${formatBetrag(k.schnitt)}`);

// Was auffällt, als { text, fuelle }: zuerst die Kategorien, dann was teurer geworden ist.
function auffaelligeTexte(vergleich, { teurere }) {
  return [
    ...vergleich.auffaellige.map((k) => ({
      text: `${schnittText(k, vergleich.bisher)} (${formatBetrag(k.mehr)} mehr)`,
      fuelle: () => vergleichsListen(k, vergleich.monate),
    })),
    ...teurere.map((t) => ({
      text: `${t.name} ist teurer geworden: seit ${formatDatum(t.seit)} ${formatBetrag(t.neu)} statt `
        + `${formatBetrag(t.alt)}, im Jahr ${formatBetrag(t.imJahr)} mehr`,
      fuelle: () => [buchungsListe(t.buchungen)],
    })),
  ];
}

function vergleichsListen({ buchungen, fruehere }, monate) {
  const liste = (saetze) => (saetze.length ? buchungsListe(saetze) : leer('Keine Ausgaben.'));
  return [
    el('h3', {}, formatMonat(zustand.monat)), liste(buchungen),
    el('h3', {}, 'Monate im Durchschnitt'), leer(monate.map(formatMonat).join(', ')), liste(fruehere),
  ];
}

function zeichneAssistent() {
  const { daten, monat } = zustand;
  const regelmaessige = findeRegelmaessige(daten, heute());
  const abschnitt = (titel, inhalt) => el('section', { klasse: 'stapel' }, el('h2', {}, titel), ...inhalt);
  return [
    abschnitt('Das fällt auf', zeichneAuffaelliges(vergleiche(daten, monat, heute()), regelmaessige)),
    abschnitt('Kommt immer wieder', zeichneRegelmaessige(regelmaessige)),
    abschnitt('Verlauf', zeichneVerlauf(verlauf(daten, monat))),
    abschnitt('Noch nicht zugeordnet', zeichneNichtZugeordnete(nichtZugeordnete(daten, monat))),
  ];
}

function zeichneAuffaelliges(vergleich, regelmaessige) {
  if (!aktive(zustand.daten.buchungen).length) return [leer(BUCHUNGEN_FEHLEN)];
  const { genug, gesamt, bisher, monate } = vergleich;
  const auffaellige = auffaelligeTexte(vergleich, regelmaessige);
  return [
    genug ? aufklappbar([schnittText(gesamt, bisher)], () => vergleichsListen(gesamt, monate))
      : leer('Für einen Vergleich mit dem Durchschnitt sind noch zu wenig Monate vorhanden.'),
    ...auffaellige.map(({ text, fuelle }) => aufklappbar([el('span', { klasse: 'name' }, text)], fuelle)),
    ...(genug && !auffaellige.length ? [leer(`Im ${formatMonat(zustand.monat)} fällt nichts auf.`)] : []),
  ];
}

function zeichneRegelmaessige({ eintraege, jahr, monat }) {
  const erklaerung = leer('Jährliche Kosten erkennt die App nur aus Rechnungen mit jährlicher Wiederholung.');
  if (!eintraege.length) {
    const fehlt = !aktive(zustand.daten.buchungen).length;
    return [leer(fehlt ? BUCHUNGEN_FEHLEN : 'Noch nichts erkannt, das immer wieder kommt.'), erklaerung];
  }
  return [
    el('p', {}, `Total ${formatBetrag(jahr)} im Jahr, ${formatBetrag(monat)} im Monat`),
    leer('Stand von heute, unabhängig vom gewählten Monat.'),
    erklaerung,
    ...eintraege.map(zeichneRegelmaessigen),
  ];
}

function zeichneRegelmaessigen(eintrag) {
  const { name, kategorie, wiederholung, betrag, datum, faellig, jahr, schwankend, rechnung, buchungen } = eintrag;
  const angaben = [kategorie, WIEDERHOLUNGEN[wiederholung].toLowerCase()];
  if (schwankend) angaben.push('schwankend');
  if (rechnung) angaben.push(`aus Rechnung, fällig ${formatDatum(faellig)}`);
  return el('div', { klasse: 'karte stapel' },
    el('div', { klasse: 'zeile' },
      el('span', { klasse: 'name' }, name),
      el('span', { klasse: 'betrag' }, `${formatBetrag(jahr)} im Jahr`)),
    leer(angaben.join(' · ')),
    el('p', {}, `${rechnung ? 'Betrag' : 'Letzter Betrag'} ${formatBetrag(betrag)}, `
      + `${datum ? `letzte Zahlung ${formatDatum(datum)}` : 'noch keine Zahlung'}`),
    buchungen.length ? aufklappbar([anzahlText(buchungen.length, 'Zahlung', 'Zahlungen')],
      () => [buchungsListe(buchungen)], '') : null,
    rechnung ? null : el('div', { klasse: 'knoepfe' }, knopf('Als Rechnung erfassen', () => frageWiederkehrende({
      empfaenger: name, betrag, faellig, wiederholung,
      kategorie: AUSGABEKATEGORIEN.includes(kategorie) ? kategorie : 'Sonstiges',
    }))));
}

function zeichneVerlauf(monate) {
  if (!monate.length) return [leer(BUCHUNGEN_FEHLEN)];
  const hoechster = Math.max(...monate.map((m) => m.betrag));
  return [el('ul', { klasse: 'karte' }, ...monate.map(({ monat, betrag }) => el('li', {}, el('button', {
    type: 'button', klasse: 'buchung',
    beiKlick: () => geheZu({ ansicht: 'auswertung', zeitraum: 'monat', monat }),
  },
  el('span', { klasse: 'zeile' },
    el('span', { klasse: 'name' }, formatMonat(monat)),
    el('span', { klasse: 'betrag' }, formatBetrag(betrag))),
  balken(betrag, hoechster)))))];
}

function zeichneNichtZugeordnete({ gesamt, betrag, anteil, buchungen, haendler }) {
  if (!gesamt) return [leer(BUCHUNGEN_FEHLEN)];
  const text = `Sonstiges: ${formatBetrag(betrag)} von ${formatBetrag(gesamt)}, ${anteil} aller Ausgaben`;
  return [
    leer(`Zwölf Monate bis und mit ${formatMonat(zustand.monat)}`),
    buchungen.length ? aufklappbar([text], () => [buchungsListe(buchungen)]) : el('p', {}, text),
    ...(haendler.length ? haendler.map(zeichneNichtZugeordneten) : [leer('Hier ist kein Händler mehr zuzuordnen.')]),
  ];
}

function zeichneNichtZugeordneten({ schluessel, name, betrag, buchungen }) {
  const feld = auswahl([['', 'Bitte wählen'], ...alsPaare(ZIELKATEGORIEN)], '');
  return el('div', { klasse: 'karte stapel' },
    aufklappbar([
      el('span', { klasse: 'name' }, name),
      el('div', { klasse: 'zeile' },
        el('span', { klasse: 'betrag' }, formatBetrag(betrag)),
        el('span', {}, anzahlText(buchungen.length, 'Buchung', 'Buchungen'))),
    ], () => [buchungsListe(buchungen)], ''),
    beschriftet('Kategorie', feld),
    el('div', { klasse: 'knoepfe' }, knopf('Zuordnen', () => {
      if (feld.value) frageZuordnen(schluessel, name, feld.value);
      else melde('Bitte zuerst eine Kategorie wählen.');
    })));
}

function frageZuordnen(schluessel, name, kategorie) {
  const { anzahl, sperrtAuszug } = pruefeUmordnen(zustand.daten, schluessel);
  const texte = [
    `${anzahlText(anzahl, 'Ausgabe', 'Ausgaben')} von ${name} aus allen Monaten: von Sonstiges zu ${kategorie}. `
      + 'Das gilt auch für künftige Kontoauszüge.',
  ];
  if (kategorie === UMBUCHUNG) texte.push('Diese Beträge zählen danach nicht mehr als Ausgabe.');
  if (sperrtAuszug) {
    texte.push('Es sind Buchungen aus dem letzten Kontoauszug dabei. Er lässt sich danach nicht mehr als '
      + 'Ganzes zurücknehmen.');
  }
  zeigeDialog({
    titel: 'Händler zuordnen?',
    inhalt: texte.map((text) => el('p', { klasse: 'notiz' }, text)),
    ok: 'Zuordnen',
    beiOk: async () => {
      const geaendert = await aendere((daten, werk) => ordneUm(daten, schluessel, kategorie, werk));
      melde(`${anzahlText(geaendert, 'Ausgabe', 'Ausgaben')} neu zugeordnet.`);
    },
  });
}

function bearbeiteBuchung(buchung) {
  const art = auswahl([['ausgabe', 'Ausgabe'], ['einnahme', 'Einnahme']], buchung?.art ?? 'ausgabe');
  const haendler = eingabe({ value: buchung?.haendler ?? '' });
  const betrag = betragEingabe(buchung?.betrag);
  const datum = eingabe({ type: 'date', value: buchung?.datum ?? vorschlagsDatum() });
  const kategorie = auswahl(alsPaare(KATEGORIEN), buchung?.kategorie ?? 'Sonstiges');
  const notiz = notizEingabe(buchung?.notiz ?? '');
  art.addEventListener('change', () => {
    if (art.value === 'einnahme' && kategorie.value === 'Sonstiges') kategorie.value = 'Einkommen';
    else if (art.value === 'ausgabe' && kategorie.value === 'Einkommen') kategorie.value = 'Sonstiges';
  });
  zeigeDialog({
    titel: buchung ? 'Buchung bearbeiten' : 'Buchung erfassen',
    neu: !buchung,
    inhalt: [
      beschriftet('Art', art),
      beschriftet('Händler oder Person', haendler),
      beschriftet('Betrag in CHF', betrag),
      beschriftet('Datum', datum),
      beschriftet('Kategorie', kategorie, 'Umbuchungen zählen weder als Einnahme noch als Ausgabe.'),
      beschriftet('Notiz', notiz),
    ],
    loeschen: buchung ? () => frage('Buchung löschen?', 'Die Buchung wird endgültig gelöscht.', 'Löschen',
      async () => {
        await aendere((daten, werk) => loescheBuchung(daten, buchung.id, werk));
        melde('Buchung gelöscht.');
      }) : null,
    beiOk: async () => {
      const gespeichert = await aendere((daten, werk) => speichereBuchung(daten, {
        art: art.value, haendler: haendler.value, betrag: betrag.value, datum: datum.value,
        kategorie: kategorie.value, notiz: notiz.value,
      }, buchung?.id, werk));
      melde(`Buchung vom ${formatDatum(gespeichert.datum)} gespeichert.`);
    },
  });
}

// ---------- Budget ----------

function zeichneBudget() {
  const { daten, monat } = zustand;
  const { zeilen, verbleibend } = budgetStand(daten, monat);
  const frei = AUSGABEKATEGORIEN.filter((k) => !zeilen.some((z) => z.kategorie === k));
  return [
    el('div', { klasse: 'zeile' },
      el('h1', {}, 'Budget'),
      frei.length ? knopf('Budget erfassen', () => bearbeiteBudget(null, frei), 'haupt') : null),
    el('div', { klasse: 'knoepfe' }, knopf('Budget des Vormonats übernehmen', () => versuche(async () => {
      const anzahl = await aendere((entwurf, werk) => uebernehmeVormonat(entwurf, monat, werk));
      melde(anzahl
        ? `${anzahl} Budgets übernommen. Schon gesetzte blieben unverändert.`
        : 'Im Vormonat gibt es kein Budget, das hier noch fehlt.');
    }))),
    zeilen.length
      ? kachel('Verbleibendes Monatsbudget', formatBetrag(verbleibend), formatMonat(monat),
        verbleibend < 0 ? 'gross negativ' : 'gross')
      : leer(`Im ${formatMonat(monat)} ist noch kein Budget gesetzt.`),
    el('ul', { klasse: 'stapel raster' }, ...zeilen.map((z) => el('li', { klasse: 'karte eintrag' },
      el('div', { klasse: 'zeile' },
        el('span', { klasse: 'name' }, z.kategorie),
        el('span', { klasse: 'betrag' }, formatBetrag(z.grenze))),
      balken(z.verbraucht, z.grenze, z.ueberschritten),
      el('p', { klasse: 'leise' }, `Verbraucht ${formatBetrag(z.verbraucht)}`),
      z.ueberschritten
        ? el('p', { klasse: 'warnung' }, `Überschritten um ${formatBetrag(-z.verfuegbar)}`)
        : el('p', {}, `Verfügbar ${formatBetrag(z.verfuegbar)}`),
      el('div', { klasse: 'knoepfe' }, knopf('Ändern', () => bearbeiteBudget(z, [z.kategorie])))))),
  ];
}

function bearbeiteBudget(zeile, kategorien) {
  const { monat } = zustand;
  const kategorie = auswahl(alsPaare(kategorien), kategorien[0]);
  kategorie.disabled = zeile !== null;
  const betrag = betragEingabe(zeile?.grenze);
  zeigeDialog({
    titel: `Budget ${formatMonat(monat)}`,
    neu: !zeile,
    inhalt: [beschriftet('Kategorie', kategorie), beschriftet('Grenze in CHF', betrag)],
    loeschen: zeile ? () => frage('Budget löschen?',
      `Das Budget ${zeile.kategorie} im ${formatMonat(monat)} wird gelöscht. Die Buchungen bleiben.`,
      'Löschen',
      async () => {
        await aendere((daten, werk) => loescheBudget(daten, zeile.id, werk));
        melde('Budget gelöscht.');
      }) : null,
    beiOk: async () => {
      await aendere((daten, werk) => speichereBudget(daten, {
        monat, kategorie: kategorie.value, betrag: betrag.value,
      }, zeile?.id, werk));
      melde('Budget gespeichert.');
    },
  });
}

// ---------- Kontoauszug ----------

const zeitraum = ({ von, bis }) => `${formatDatum(von)} bis ${formatDatum(bis)}`;
const anzahlText = (zahl, eine, mehrere) => `${zahl} ${zahl === 1 ? eine : mehrere}`;

function waehleAuszug() {
  const datei = el('input', { type: 'file', accept: '.csv,text/csv' });
  const { tresor } = zustand;
  zeigeDialog({
    titel: 'Kontoauszug einlesen',
    inhalt: [
      el('p', {}, 'Wähle den Kontoauszug der ZKB als CSV-Datei. Danach siehst du eine Vorschau, '
        + 'gespeichert wird noch nichts.'),
      beschriftet('Datei', datei, 'Die Datei wird nur auf diesem Gerät gelesen und nicht aufbewahrt.'),
    ],
    ok: 'Vorschau anzeigen',
    beiOk: async () => {
      if (!datei.files[0]) throw new EingabeFehler('Bitte eine Datei wählen.');
      const auszug = leseAuszug(await datei.files[0].text());
      // Unterdessen gesperrt: nichts mehr in die Seite holen.
      if (zustand.tresor !== tresor) return;
      zustand.einlesen = { auszug, wahl: neueWahl(), offene: new Set(), zugestimmt: false };
      zeigeVorschau();
    },
  });
}

function zeigeVorschau() {
  const bereich = el('div', { klasse: 'stapel' });
  const zeichneNeu = () => {
    if (!zustand.einlesen) return;
    const dialog = hole('dialog');
    const { scrollTop } = dialog;
    const { name } = document.activeElement;
    bereich.replaceChildren(...zeichneVorschau(zeichneNeu));
    // Die Auswahl bleibt dort, wo der Benutzer war.
    if (name) [...bereich.querySelectorAll('select, input')].find((feld) => feld.name === name)?.focus();
    dialog.scrollTop = scrollTop;
  };
  zeichneNeu();
  zeigeDialog({
    titel: 'Vorschau des Kontoauszugs',
    inhalt: [bereich],
    ok: 'Übernehmen',
    neu: true,
    fest: true,
    beiKonflikt: zeichneNeu,
    beiOk: uebernimmAuszug,
  });
}

async function uebernimmAuszug() {
  const { tresor, einlesen: { auszug, wahl, zugestimmt } } = zustand;
  if (auszug.luecken.length && !zugestimmt) {
    throw new EingabeFehler('Bitte zuerst oben bestätigen, dass du trotz der Warnung weitermachen willst.');
  }
  const stand = await aendere((daten, werk) => {
    const ergebnis = uebernehmeAuszug(daten, auszug, wahl, werk);
    if (ergebnis.offen) throw new EingabeFehler('Bitte zuerst alle Fragen beantworten.');
    if (!ergebnis.anzahl) throw new EingabeFehler('In diesem Auszug gibt es nichts Neues zu übernehmen.');
    return ergebnis;
  });
  if (zustand.tresor !== tresor) return;
  const vorschlaege = findeWiederkehrende(zustand.daten, auszug.bis, heute());
  waehle({ ergebnis: { stand, vorschlaege }, ansicht: 'liste', suche: '', monat: monatVon(auszug.bis) });
}

function zahlenText(stand) {
  return [
    anzahlText(stand.neue, 'neue Buchung', 'neue Buchungen'),
    ...(stand.bezahlte ? [anzahlText(stand.bezahlte, 'Rechnung bezahlt', 'Rechnungen bezahlt')] : []),
    ...(stand.dieselben ? [`${stand.dieselben} schon von Hand erfasst`] : []),
    ...(stand.weggelassen ? [`${stand.weggelassen} weggelassen`] : []),
    `${stand.vorhandene} schon vorhanden`,
    `${stand.vorlaeufige} vorläufige nicht übernommen`,
  ].join(', ');
}

function zeichneSummen(stand) {
  return [
    el('p', {}, `Zeitraum: ${zeitraum(stand)}`),
    el('p', {}, zahlenText(stand)),
    el('p', {}, `Einnahmen ${formatBetrag(stand.einnahmen)}, Ausgaben ${formatBetrag(stand.ausgaben)}`
      + `${stand.umbuchungen ? `, dazu Umbuchungen ${formatBetrag(stand.umbuchungen)}` : ''}`),
  ];
}

// Die Vorschau übernimmt den Auszug in eine Kopie der Daten und zeigt, was dabei herauskommt.
function zeichneVorschau(zeichneNeu) {
  const { auszug, wahl } = zustand.einlesen;
  const stand = uebernehmeAuszug(structuredClone(zustand.daten), auszug, wahl, {
    zeit: new Date().toISOString(), neueId: () => crypto.randomUUID(),
  });
  const abschnitt = (titel, inhalt) => (inhalt.length ? [el('h3', {}, titel), ...inhalt] : []);
  // Bestätigte bleiben an ihrem Platz, sonst springt die Liste beim Durchsehen.
  const haendler = (pruefen) => stand.gruppen.filter((g) => g.pruefen === pruefen)
    .map((g) => zeichneHaendler(g, zeichneNeu));
  return [
    ...(auszug.luecken.length ? [zeichneWarnung(auszug.luecken)] : []),
    ...zeichneSummen(stand),
    ...abschnitt('Gehört das zusammen?', stand.fragen.map((f) => zeichneFrage(f, zeichneNeu))),
    ...abschnitt('Händler prüfen', haendler(true)),
    ...zeichneErkannte(haendler(false)),
    ...abschnitt('Früher gelöscht oder weggelassen', stand.frueher.map((posten) => (
      zeichneHaken(`wieder ${posten.id}`, `${postenText(posten)} wieder aufnehmen`,
        wahl.wieder.has(posten.id), (gewaehlt) => {
          if (gewaehlt) wahl.wieder.add(posten.id);
          else wahl.wieder.delete(posten.id);
          zeichneNeu();
        })))),
  ];
}

function zeichneErkannte(karten) {
  if (!karten.length) return [];
  const { offene } = zustand.einlesen;
  const erkannte = el('details', { open: offene.has('erkannte') },
    el('summary', {}, `Sicher erkannt: ${karten.length} Händler`),
    el('div', { klasse: 'stapel' }, ...karten));
  erkannte.addEventListener('toggle', () => {
    if (erkannte.open) offene.add('erkannte');
    else offene.delete('erkannte');
  });
  return [erkannte];
}

const postenText = (p) => `${formatDatum(p.datum)}, ${p.name}, ${formatBetrag(p.betrag)}`;

function zeichneHaken(name, text, gewaehlt, beiWahl) {
  const haken = el('input', { type: 'checkbox', name, checked: gewaehlt });
  haken.addEventListener('change', () => beiWahl(haken.checked));
  return el('label', {}, el('span', {}, haken, ` ${text}`));
}

function zeichneWarnung(luecken) {
  const zeilen = luecken.slice(0, 5).join(', ') + (luecken.length > 5 ? ' und weitere' : '');
  return el('div', { klasse: 'stapel' },
    el('p', { klasse: 'warnung', role: 'alert' }, 'Achtung: Die Saldi passen nicht zusammen. '
      + `Wahrscheinlich fehlen Buchungen, siehe nach Zeile ${zeilen}. Lade den Auszug besser nochmals herunter.`),
    zeichneHaken('trotzdem', 'Trotzdem weitermachen', zustand.einlesen.zugestimmt,
      (gewaehlt) => { zustand.einlesen.zugestimmt = gewaehlt; }));
}

function zeichneFrage({ posten, treffer, antwort }, zeichneNeu) {
  const { antworten } = zustand.einlesen.wahl;
  const feld = auswahl([
    ['', 'Bitte wählen'],
    ...treffer.map(({ wert, rechnung, buchung, aehnlich }) => [wert, `${rechnung
      ? `Bezahlt Rechnung ${rechnung.empfaenger}, fällig ${formatDatum(rechnung.faellig)}`
      : `Ist dieselbe wie ${buchung.haendler} vom ${formatDatum(buchung.datum)}`}${
      aehnlich ? ' (Name passt)' : ''}`]),
    [NEU, 'Nein, neue Buchung'],
  ], antwort ?? '');
  feld.name = `frage ${posten.id}`;
  feld.addEventListener('change', () => {
    antworten.set(posten.id, feld.value);
    zeichneNeu();
  });
  return beschriftet(postenText(posten), feld);
}

function zeichneHaendler(gruppe, zeichneNeu) {
  const { wahl, offene } = zustand.einlesen;
  const { schluessel, posten, kategorie, unsicher } = gruppe;
  const setze = (wert) => {
    wahl.kategorien.set(schluessel, wert);
    zeichneNeu();
  };
  const feld = auswahl(alsPaare(KATEGORIEN), kategorie);
  feld.name = `haendler ${schluessel}`;
  feld.addEventListener('change', () => setze(feld.value));
  const einzelne = el('details', { open: offene.has(schluessel) },
    el('summary', {}, `${anzahlText(posten.length, 'Buchung', 'Buchungen')}, `
      + `${gruppe.art === 'einnahme' ? 'Einnahmen' : 'Ausgaben'} ${formatBetrag(gruppe.betrag)}`));
  // Die einzelnen Buchungen entstehen erst beim Aufklappen, sonst wird ein Jahr zu träge.
  const fuelle = () => {
    if (einzelne.open) offene.add(schluessel);
    else offene.delete(schluessel);
    if (einzelne.open && einzelne.children.length === 1) {
      einzelne.append(...posten.map((p) => zeichnePosten(p, zeichneNeu)));
    }
  };
  fuelle();
  einzelne.addEventListener('toggle', fuelle);
  return el('div', { klasse: 'karte stapel' },
    beschriftet(gruppe.name, feld),
    unsicher ? el('div', { klasse: 'zeile' },
      el('span', { klasse: 'warnung' }, 'bitte prüfen'), knopf('Stimmt', () => setze(kategorie))) : null,
    einzelne);
}

function zeichnePosten(posten, zeichneNeu) {
  const { einzeln } = zustand.einlesen.wahl;
  const feld = auswahl([['', 'Wie der Händler'], ...alsPaare(KATEGORIEN), [WEGLASSEN, 'Weglassen']],
    einzeln.get(posten.id) ?? '');
  feld.name = `einzeln ${posten.id}`;
  feld.addEventListener('change', () => {
    if (feld.value) einzeln.set(posten.id, feld.value);
    else einzeln.delete(posten.id);
    zeichneNeu();
  });
  return beschriftet(`${formatDatum(posten.datum)}, ${formatBetrag(posten.betrag)}`, feld, posten.notiz);
}

function zeichneErgebnisDesAuszugs({ stand, vorschlaege }) {
  return el('section', { klasse: 'karte stapel' },
    el('h2', {}, 'Kontoauszug gespeichert'),
    ...zeichneSummen(stand),
    leer('Die heruntergeladene Datei brauchst du nicht mehr, bitte lösche sie. Unter «Mehr» lässt '
      + 'sich der Auszug als Ganzes zurücknehmen.'),
    ...(vorschlaege.length ? [
      el('h3', {}, 'Kommt jeden Monat vor'),
      ...vorschlaege.map((v) => el('div', { klasse: 'zeile' },
        el('span', {}, `${v.empfaenger}, ${formatBetrag(v.betrag)}`),
        knopf('Als Rechnung anlegen', () => frageWiederkehrende(v)))),
    ] : []),
    el('div', { klasse: 'knoepfe' }, knopf('Schliessen', () => waehle({ ergebnis: null }))));
}

function frageWiederkehrende({ empfaenger, betrag, faellig, kategorie, wiederholung = 'monatlich' }) {
  const rhythmus = WIEDERHOLUNGEN[wiederholung];
  zeigeDialog({
    titel: `${rhythmus}e Rechnung anlegen?`,
    inhalt: [el('p', {}, `${empfaenger}, ${formatBetrag(betrag)}, ${rhythmus.toLowerCase()} ab ${formatDatum(faellig)}.`)],
    ok: 'Anlegen',
    beiOk: async () => {
      await aendere((daten, werk) => speichereRechnung(daten, {
        empfaenger, betrag: betragFuerEingabe(betrag), faellig, kategorie, notiz: '', wiederholung,
      }, null, werk));
      const { ergebnis } = zustand;
      if (!ergebnis) return;
      // Derselbe Vorschlag kann nach dem Einlesen und im Assistenten stehen.
      const schluessel = (name) => schluesselVon(ohneEndnummern(name));
      const vorschlaege = ergebnis.vorschlaege.filter((v) => (
        v.betrag !== betrag || schluessel(v.empfaenger) !== schluessel(empfaenger)));
      waehle({ ergebnis: { ...ergebnis, vorschlaege } });
    },
  });
}

function zeichneAuszugVerwaltung() {
  const auszug = letzterAuszug(zustand.daten);
  const zuordnungen = aktive(zustand.daten.zuordnungen)
    .sort((a, b) => a.haendler.localeCompare(b.haendler));
  return [
    el('h2', {}, 'Kontoauszug'),
    leer(auszug ? `Zuletzt eingelesen: ${zeitraum(auszug)}, ${anzahlText(auszug.anzahl, 'Zahlung', 'Zahlungen')}.`
      : 'Noch kein Kontoauszug eingelesen.'),
    auszug?.gesperrt ? leer('Er lässt sich nicht mehr als Ganzes zurücknehmen, weil seither Einträge '
      + 'daraus geändert, gelöscht oder beim Abgleich angepasst wurden.') : null,
    auszug && !auszug.gesperrt ? el('div', { klasse: 'knoepfe' },
      knopf('Auszug zurücknehmen', () => frage('Auszug zurücknehmen?',
        `Alle Einträge aus dem Auszug ${zeitraum(auszug)} werden entfernt, damit bezahlte Rechnungen `
          + 'sind wieder offen. Mit Abgleich gilt das für alle Geräte.', 'Zurücknehmen', async () => {
          await aendere((daten, werk) => nimmAuszugZurueck(daten, auszug.id, werk));
          if (zustand.tresor) waehle({ ergebnis: null });
        }))) : null,
    el('details', {},
      el('summary', {}, `Gelernte Kategorien (${zuordnungen.length})`),
      leer('Löschen ändert bestehende Buchungen nicht.'),
      ...zuordnungen.map((z) => el('div', { klasse: 'zeile' },
        el('span', {}, `${z.haendler} (${z.art === 'einnahme' ? 'Einnahme' : 'Ausgabe'}): ${z.kategorie}`),
        knopf('Löschen', () => versuche(() => aendere((daten, werk) => loescheZuordnung(daten, z.id, werk))))))),
  ].filter(Boolean);
}

// ---------- Mehr ----------

function zeichneMehr() {
  const { farbe, letzteSicherung } = zustand.daten.einstellungen;
  const ohneAbgleich = 'Ohne Abgleich werden Änderungen nur in diesem Browser gespeichert. Werden die '
    + `Browserdaten gelöscht, hilft dafür nur eine Sicherung. ${zustand.basis
      ? 'Der verschlüsselte Stand vom letzten Abgleich bleibt bei GitHub, bis du ihn dort löschst. ' : ''}`;
  return [
    el('h1', {}, 'Mehr'),
    el('div', { klasse: 'spalten' },
      el('section', { klasse: 'karte stapel' },
        el('h2', {}, 'Sicherung'),
        el('p', { klasse: letzteSicherung ? '' : 'warnung' }, letzteSicherung
          ? `Letzte Sicherung heruntergeladen am ${formatDatum(letzteSicherung)}.`
          : 'Noch keine Sicherung heruntergeladen.'),
        leer(`${zustand.zugang ? '' : ohneAbgleich}Eine neue Sicherung wird mit deinem jetzigen `
          + 'Passwort verschlüsselt. Ältere öffnen sich mit dem Passwort, das beim Herunterladen galt.'),
        el('div', { klasse: 'knoepfe' },
          knopf('Sicherung herunterladen', () => versuche(ladeSicherungHerunter), 'haupt'),
          knopf('Sicherung einlesen', zeigeEinlesen))),
      el('section', { klasse: 'karte stapel' }, ...zeichneAbgleich()),
      el('section', { klasse: 'karte stapel' }, ...zeichneAuszugVerwaltung()),
      el('section', { klasse: 'karte stapel' },
        el('h2', {}, 'Darstellung'),
        umschalter('Darstellung', [['auto', 'Automatisch'], ['hell', 'Hell'], ['dunkel', 'Dunkel']],
          farbe, (wert) => versuche(() => aendere((daten, werk) => {
            Object.assign(daten.einstellungen, { farbe: wert, geaendert: werk.zeit });
          }))),
        el('h2', {}, 'Sperren'),
        leer('Zahlzeit sperrt sich nach 5 Minuten ohne Eingabe selbst.'),
        el('div', { klasse: 'knoepfe' }, knopf('Jetzt sperren', sperre)))),
  ];
}

// Reihenfolge einer Sicherung: Das Datum wird erst gemerkt, wenn der Download gestartet ist.
// Nur ein neuerer Stand aus einem anderen Fenster bricht ab. Jedes andere Problem mit dem
// Speicher kommt als «problem» zurück, die Datei entsteht trotzdem. «geladen» ist false, wenn
// unterdessen gesperrt wurde oder «lade» false ergibt, weil das Teilen abgebrochen wurde.
// Auch von der Prüfseite benutzt.
export async function sichere({ pruefeStand = () => {}, erstelle, istGesperrt, lade, merkeDatum }) {
  let problem = null;
  try {
    await pruefeStand();
  } catch (fehler) {
    if (istNeuererStand(fehler)) throw fehler;
    problem = fehler;
  }
  const text = await erstelle();
  if (istGesperrt()) return { geladen: false, problem };
  if (await lade(text) === false) return { geladen: false, problem };
  if (!problem) {
    try {
      await merkeDatum();
    } catch (fehler) {
      problem = fehler;
    }
  }
  return { geladen: true, problem };
}

// Auch von der Prüfseite benutzt.
export function sicherungsMeldung(problem) {
  if (!problem) return 'Sicherung wird heruntergeladen. Bitte prüfen, ob die Datei angekommen ist.';
  if (istNeuererStand(problem)) {
    return 'Die Sicherung wird heruntergeladen, enthält aber die neuste Änderung aus einem anderen '
      + 'Fenster nicht. Der neue Stand ist geladen. Bitte nochmals sichern.';
  }
  if (problem instanceof KonfliktFehler) return fehlertext(problem);
  return 'Die Sicherung wird heruntergeladen, aber der Browser kann im Moment nichts speichern. '
    + 'Vielleicht fehlt Speicherplatz. Bitte prüfen, ob die Datei angekommen ist, und Platz '
    + 'schaffen. Das Datum der Sicherung wurde nicht gemerkt.';
}

async function pruefeGespeichertenStand() {
  const { tresor, iv } = zustand;
  if (!tresor) throw new EingabeFehler('Zahlzeit ist gesperrt.');
  try {
    await speicher.pruefeStand(iv);
  } catch (fehler) {
    if (istNeuererStand(fehler)) await ladeNeu(tresor);
    throw fehler;
  }
}

function ladeHerunter(datei) {
  const adresse = URL.createObjectURL(datei);
  el('a', { href: adresse, download: datei.name }).click();
  setTimeout(() => URL.revokeObjectURL(adresse), 60000);
}

// Auf dem iPhone über das Teilen-Menü, sonst als Download. Ergibt false nach einem Abbruch.
async function gibWeiter(datei) {
  if (!AM_COMPUTER && navigator.canShare?.({ files: [datei] })) {
    try {
      await navigator.share({ files: [datei] });
      return true;
    } catch (fehler) {
      if (fehler.name === 'AbortError') return false;
    }
  }
  ladeHerunter(datei);
  return true;
}

async function ladeSicherungHerunter() {
  const { tresor } = zustand;
  const tag = heute();
  const setzeDatum = (daten, werk) => {
    Object.assign(daten.einstellungen, { letzteSicherung: tag, geaendert: werk.zeit });
  };
  const { geladen, problem } = await sichere({
    // In der Warteschlange, damit eigene Änderungen vorher fertig gespeichert sind.
    pruefeStand: () => warteschlange.reihe(pruefeGespeichertenStand),
    erstelle: () => {
      if (zustand.tresor !== tresor) return null;
      const kopie = structuredClone(zustand.daten);
      setzeDatum(kopie, { zeit: new Date().toISOString() });
      return schreibeSicherung(tresor, kopie);
    },
    istGesperrt: () => zustand.tresor !== tresor,
    lade: (text) => gibWeiter(
      new File([text], `Zahlzeit-Sicherung-${tag}.json`, { type: 'application/json' }),
    ),
    merkeDatum: () => aendere(setzeDatum),
  });
  if (geladen) melde(sicherungsMeldung(problem));
}

function zeigeEinlesen() {
  const datei = el('input', { type: 'file', accept: '.json,application/json' });
  const passwort = el('input', { type: 'password', autocomplete: 'off' });
  zeigeDialog({
    titel: 'Sicherung einlesen',
    ok: 'Datei prüfen',
    inhalt: [
      beschriftet('Sicherungsdatei', datei),
      beschriftet('Passwort der Sicherung', passwort,
        'Das Passwort, das beim Herunterladen der Sicherung galt.'),
    ],
    beiOk: async () => {
      if (!datei.files.length) throw new EingabeFehler('Bitte eine Sicherungsdatei wählen.');
      const { tresor } = zustand;
      const neue = pruefeDaten(await leseSicherung(await datei.files[0].text(), passwort.value));
      // Unterdessen gesperrt oder abgebrochen: nichts mehr anzeigen.
      if (zustand.tresor !== tresor || !datei.isConnected) return;
      frageErsetzen(neue);
    },
  });
}

function frageErsetzen(neue) {
  const zaehle = (daten) => `${aktive(daten.rechnungen).length} Rechnungen, `
    + `${aktive(daten.buchungen).length} Buchungen und ${aktive(daten.budgets).length} Budgets`;
  frage('Alle Daten ersetzen?',
    `Die Sicherung enthält ${zaehle(neue)}. Sie ersetzt deine jetzigen ${zaehle(zustand.daten)}. `
    + 'Das lässt sich nicht rückgängig machen. Es gilt weiterhin das Passwort, mit dem du jetzt '
    + 'entsperrt hast.',
    'Ersetzen',
    async () => {
      // Kein automatischer Abgleich, bis der Benutzer unter «Mehr» gewählt hat, was gilt.
      zustand.abbruch?.abort();
      const { tresor } = zustand;
      await aendere((daten) => { Object.assign(daten, neue); }, () => haltAbgleichAn(speicher, tresor));
      await ladeZugang(tresor);
      if (zustand.zugang) geheZu({ bereich: 'mehr' });
      melde(zustand.zugang
        ? 'Sicherung eingelesen. Bitte beim Abgleich wählen, ob sie für alle Geräte gilt.'
        : 'Sicherung eingelesen.');
    });
}

// ---------- Start ----------

// Hält die App auf dem iPhone ohne Internet bereit. Am Computer liefert «start.py» die Dateien.
async function richteOfflineEin() {
  if (AM_COMPUTER || !navigator.serviceWorker) return;
  const helfer = navigator.serviceWorker;
  let gewuenscht = false;
  helfer.addEventListener('controllerchange', () => { if (gewuenscht) window.location.reload(); });
  const biete = (neuer) => {
    // Ohne bisherige Version gibt es nichts abzulösen.
    if (!neuer || !helfer.controller) return;
    hole('neuerung').replaceChildren(el('span', {}, 'Eine neue Version von Zahlzeit ist bereit.'),
      knopf('Neu laden', () => {
        gewuenscht = true;
        neuer.postMessage('uebernehmen');
      }));
    hole('neuerung').hidden = false;
  };
  const anmeldung = await helfer.register('sw.js', { updateViaCache: 'none' });
  biete(anmeldung.waiting);
  anmeldung.addEventListener('updatefound', () => {
    const neuer = anmeldung.installing;
    neuer.addEventListener('statechange', () => { if (neuer.state === 'installed') biete(neuer); });
  });
}

// Zurück in der App oder wieder mit Internet: abgleichen, wenn nicht gesperrt.
function kehreZurueck() {
  pruefeZeit();
  if (zustand.tresor && document.visibilityState === 'visible') planeAbgleich(300);
}

function starte() {
  gestartet = true;
  leereZustand();
  richteOfflineEin().catch(() => {});
  if (!globalThis.crypto?.subtle || !globalThis.indexedDB) {
    hole('sperre').append(el('p', { klasse: 'fehler' },
      'Dieser Browser kann die Daten nicht verschlüsselt speichern. Bitte einen aktuellen Browser verwenden.'));
    return;
  }
  hole('monat-zurueck').addEventListener('click', () => verschiebeMonat(-1));
  hole('monat-vor').addEventListener('click', () => verschiebeMonat(1));
  hole('monat-text').addEventListener('click', () => waehle({ monat: monatVon(heute()) }));
  hole('sperren').addEventListener('click', sperre);
  // Esc schliesst den Dialog ohne «schliesseDialog». Auch dann bleibt kein Inhalt zurück.
  hole('dialog').addEventListener('close', () => {
    if (!hole('dialog').open) hole('dialog').replaceChildren();
  });
  for (const ereignis of ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart']) {
    document.addEventListener(ereignis, merkeEingabe, { capture: true, passive: true });
  }
  setInterval(pruefeZeit, 5000);
  document.addEventListener('visibilitychange', kehreZurueck);
  window.addEventListener('online', kehreZurueck);
  window.addEventListener('focus', pruefeZeit);
  // Der Browser kann eine verlassene Seite samt Inhalt aufbewahren.
  window.addEventListener('pagehide', () => { if (zustand.tresor) sperre(); });
  zeigeSperrbildschirm();
}

// Nur für die Prüfseite: zeigt den Sperrbildschirm mit einer Testdatenbank und einem nachgestellten
// Netz. In der laufenden App geht das nicht. Ergibt die Funktion zum Sperren.
export function richtePruefungEin(testSpeicher, testNetz) {
  if (gestartet) throw new Error('Die App läuft schon.');
  speicher = testSpeicher;
  netz = testNetz;
  leereZustand();
  zeigeSperrbildschirm();
  return sperre;
}

// Auf der Prüfseite fehlt «inhalt» beim Laden, darum startet die App dort nicht von selbst.
// In einer fremden Seite eingebettet zeigt sich die App nicht an.
if (hole('inhalt')) {
  if (window.top === window.self) starte();
  else document.body.replaceChildren('Zahlzeit lässt sich nicht in einer anderen Seite anzeigen.');
}
