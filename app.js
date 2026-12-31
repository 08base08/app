// Zahlzeit-Fassung 12
// Anzeige, Eingaben und Sperren von Zahlzeit.
// Eingaben des Benutzers gelangen nur als Text auf die Seite, siehe «el».

import {
  ANFANG, EingabeFehler, FESTE_KATEGORIEN, OHNE_ZUORDNUNG, UMBUCHUNG, VORLAUF_HOECHSTENS, WIEDERHOLUNGEN,
  erinnerungen, leseBetrag, setzeVorlaufzeit, vorlaufzeit, kategorienVon, loescheKategorie, speichereKategorie, zaehleKategorie,
  aktive, auswertung, betragFuerEingabe, bezahleRechnung, bezahlteRechnungen, budgetStand,
  buchungenImMonat, finde, folgeZustand, formatAnteil, formatBetrag, formatDatum, formatMonat, hebeAn,
  istUeberfaellig, leereDaten, loescheBuchung, loescheBudget, loescheRechnung, monatVon,
  merkeMail, monatsStand, nimmZahlungZurueck,plusMonate, pruefeDaten, speichereBuchung, speichereBudget,
  speichereRechnung, sucheBuchungen, uebernehmeVormonat, ueberfaellige, verpflichtungen,
  buchungenAlsTabelle, istSicherungFaellig, jahreMitBuchungen, letzteSicherung, merkeSicherung, setzeSparziel,
  spaetere, sparziel, zeitNach,
} from './rechnen.js';
import {
  PASSWORT_MINDESTLAENGE, TresorFehler, entschluessle, leseSicherung, neuerTresor, oeffne,
  passwortLangGenug, schreibeSicherung, verschluessle,
} from './tresor.js';
import { KonfliktFehler, ZugangFehler, neueWarteschlange, neuerSpeicher } from './speicher.js';
import { gemeinsam, gleicherBestand } from './zusammenfuehren.js';
import {
  NEU, WEGLASSEN, findeWiederkehrende, haendlerVon, istKettenregel, leseAuszug, letzterAuszug,
  loescheZuordnung, neueRegeln, neueWahl, nimmAuszugZurueck, uebernehmeAuszug,
} from './auszug.js';
import {
  baueKalenderdatei, deuteFund, doppeltText, findeDoppelte, formatKontoangabe, terminTag,
} from './qrrechnung.js';
import { liesRechnung } from './einlesen.js';
import {
  bestaetige, erwarteteZahlungen, findeRegelmaessige, merkeVorschlaege, nichtZugeordnete, ordneUm, ordneZu,
  pruefeUmordnen, regelnFuer, statistik, uebernehmeVorschlaege, vergleiche, verlauf, zielkategorien,
} from './assistent.js';
import {
  AbgleichFehler, gleicheAb, leseZugang, neuesGithub, oeffneOnline, waehleStand,
} from './abgleich.js';
import {
  FRAGE_HOECHSTENS, HAENDLER_JE_ANFRAGE, KI_FRIST_MS, KiFehler, ZU_LANGE, frageClaude, frageKi,
  leseKiSchluessel, leseZuordnung, stelleEinstufungZusammen, stelleFrageZusammen, stelleZuordnungZusammen, vielleichtPerson, vorschauTeile,
} from './ki.js';
import {
  ANMELDEFRIST_MS, GmailFehler, KANAL, anmeldeAdresse, ladeAnhang, leseClientId, leseRueckkehr,
  neuerState, sucheMails,
} from './gmail.js';

const FASSUNG = 12;
const SPERRE_NACH_MS = 5 * 60 * 1000;
const ABGLEICH_NACH_MS = 3000;
// Antwortet GitHub so lange nicht, darf ein neuer Abgleich den alten ablösen.
const ABGLEICH_HAENGT_MS = 60 * 1000;
const AM_COMPUTER = window.location.hostname === '127.0.0.1';
// Vom Home-Bildschirm gestartet: Dort kommt die Anmeldung bei Google nicht zur App zurück.
const INSTALLIERT = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
const BEREICHE = {
  uebersicht: ['Übersicht', zeichneUebersicht],
  rechnungen: ['Rechnungen', zeichneRechnungen],
  buchungen: ['Buchungen', zeichneBuchungen],
  statistik: ['Statistik', () => [el('h1', {}, 'Statistik'), ...zeichneStatistik()]],
  budget: ['Budget', zeichneBudget],
  mehr: ['Mehr', zeichneMehr],
};

const DRINGENDE_HOECHSTENS = 5;

// Speicher, Netz und Uhr ersetzt nur die Prüfseite, siehe «richtePruefungEin».
const ECHTE_UHR = () => new Date();
let uhr = ECHTE_UHR;
let speicher = neuerSpeicher('zahlzeit');
let netz = (adresse, optionen) => fetch(adresse, optionen);
// Am Computer stuft Claude Code über das Claude-Abo ein, sonst braucht es einen Schlüssel.
let ueberAbo = AM_COMPUTER;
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
    statistikMonate: '12', statistikKategorie: '',
    // Kontoauszug in der Vorschau und was beim letzten Übernehmen herauskam.
    einlesen: null, ergebnis: null,
    // Im Assistenten Gewähltes je Händler, damit es beim Neuzeichnen stehen bleibt.
    wahlen: new Map(),
    // Frage an die KI samt Antwort, nur im Speicher. Der Schlüssel wird erst beim Senden gelesen.
    kiEin: false, ki: leereKi(),
    // Die Client-ID ist beim Klick schon da, sonst sperrt der Browser das Anmeldefenster.
    gmailId: null, gmail: leeresGmail(),
  });
}

// Der Zugang von Google und die gefundenen Mails stehen nur hier, sie werden nie gespeichert.
function leeresGmail() {
  return { zugang: null, bis: 0, anmeldung: null, abbruch: null, mails: null, fehler: null };
}

function leereKi() {
  return {
    text: '', abbruch: null, antwort: null, fehler: null,
    // «ordnet» heisst: Die laufende Anfrage holt Kategorien.
    ordnet: false, ordnungsFehler: null, ergebnis: null,
  };
}

// ---------- Bausteine ----------

const hole = (id) => document.getElementById(id);

const zwei = (zahl) => String(zahl).padStart(2, '0');

function heute() {
  const jetzt = uhr();
  return `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}`;
}

function uhrzeit() {
  const jetzt = uhr();
  return `${zwei(jetzt.getHours())}:${zwei(jetzt.getMinutes())}`;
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

// Die Prüfseite zeichnet einzelne Teile ohne geöffneten Bestand.
const kategorienJetzt = () => kategorienVon(zustand.daten ?? { kategorien: [] });
const kategorieName = (id) => kategorienJetzt().name(id);
const alsPaare = (ids) => {
  const { name } = kategorienJetzt();
  return ids.map((id) => [id, name(id)]);
};

const NEUE_KATEGORIE = 'neue kategorie';

// Auswahl einer Kategorie. Zuunterst lässt sich eine neue anlegen, sie ist danach gleich gewählt.
function kategorieAuswahl(ids, gewaehlt, davor = [], danach = []) {
  const feld = auswahl([...davor, ...alsPaare(ids), ...danach, [NEUE_KATEGORIE, 'Neue Kategorie …']], gewaehlt);
  let vorher = gewaehlt;
  feld.addEventListener('change', (ereignis) => {
    if (feld.value !== NEUE_KATEGORIE) {
      vorher = feld.value;
      return;
    }
    ereignis.stopImmediatePropagation();
    feld.value = vorher;
    versuche(async () => {
      const id = await frageNeueKategorie();
      if (!id || !zustand.tresor) return;
      feld.lastElementChild.before(el('option', { value: id }, kategorieName(id)));
      feld.value = id;
      feld.dispatchEvent(new Event('change'));
      // Das Speichern hat die Seite neu gezeichnet, ausser das Feld steht in einem Dialog.
      if (!feld.isConnected) zeichne();
    });
  });
  return feld;
}

// Ein Dialog kann schon offen sein, darum fragt hier der Browser. Ergibt die Kennung oder null.
async function frageNeueKategorie() {
  const text = 'Name der neuen Kategorie, höchstens 40 Zeichen';
  let name = window.prompt(text, '');
  while (name !== null) {
    try {
      const gewuenscht = name;
      return await aendere((daten, werk) => speichereKategorie(daten, gewuenscht, null, werk));
    } catch (fehler) {
      if (!(fehler instanceof EingabeFehler)) throw fehler;
      name = window.prompt(`${fehler.message}\n${text}`, name);
    }
  }
  return null;
}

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
  if ([EingabeFehler, TresorFehler, AbgleichFehler, ZugangFehler, KiFehler].some((art) => fehler instanceof art)) {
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
// «abbrechen» beschriftet die zweite Schaltfläche, null lässt sie weg.
// Auch von der Prüfseite benutzt.
export function zeigeDialog({
  titel, inhalt, ok = 'Speichern', gefahr = false, loeschen = null, neu = false, fest = false,
  abbrechen = 'Abbrechen', beiKonflikt = () => {}, beiOk,
}) {
  const dialog = hole('dialog');
  let ladung = warteschlange.ladung();
  const fehlerfeld = el('p', { klasse: 'fehler', role: 'alert' });
  const okKnopf = el('button', { type: 'submit', klasse: gefahr ? 'gefahr' : 'haupt' }, ok);
  const knoepfe = el('div', { klasse: 'knoepfe' },
    okKnopf,
    abbrechen ? knopf(abbrechen, schliesseDialog) : null,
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
        // Der Schlüssel für die KI und die Client-ID bleiben auf diesem Gerät und gelten neu mit
        // dem anderen Passwort.
        const kiSchluessel = await liesKiSchluessel(alter).catch(() => null);
        const clientId = await liesClientId(alter).catch(() => null);
        const weitere = {
          zugang: zugangsPaket, basis: await verschluessle(tresor, basis),
          ki: kiSchluessel ? await verschluessle(tresor, { schluessel: kiSchluessel }) : null,
          gmail: clientId ? await verschluessle(tresor, { clientId }) : null,
        };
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

// ---------- Fragen an die KI ----------

async function liesKiSchluessel(tresor) {
  const paket = await speicher.lies('ki');
  return paket ? (await entschluessle(tresor, paket)).schluessel : null;
}

async function ladeKi(tresor) {
  const schluessel = await liesKiSchluessel(tresor).catch(() => null);
  if (zustand.tresor !== tresor) return;
  zustand.kiEin = Boolean(schluessel);
  zeigeKi();
}

// Zeichnet nur diesen Abschnitt neu, damit Aufgeklapptes darüber offen bleibt.
function zeigeKi() {
  document.querySelector('.ki')?.replaceWith(
    zustand.bereich === 'mehr' ? zeichneKiEinstellung() : zeichneKiFrage(),
  );
  document.querySelector('.zuordnen')?.replaceWith(zeichneZuordnen());
}

// Der Schlüssel ist ein eigener verschlüsselter Eintrag, nie Teil der Daten. Null löscht ihn.
async function merkeKi(schluessel) {
  const { tresor } = zustand;
  await warteschlange.reihe(async () => {
    await pruefeGespeichertenStand();
    await speicher.schreibe(null, zustand.iv, {
      ki: schluessel ? await verschluessle(tresor, { schluessel }) : null,
    });
  });
  if (zustand.tresor !== tresor) return;
  zustand.ki.abbruch?.abort();
  Object.assign(zustand, { kiEin: Boolean(schluessel), ki: leereKi() });
  zeigeKi();
}

function richteKiEin() {
  const verstanden = el('input', { type: 'checkbox', autocomplete: 'off' });
  const schluessel = el('input', { type: 'password', autocomplete: 'off' });
  zeigeDialog({
    titel: 'KI einrichten',
    ok: 'Einschalten',
    inhalt: [
      el('p', {}, 'Mit jeder Frage gehen Summen aus Zahlzeit an die Firma Anthropic in den USA: Einnahmen, '
        + 'Ausgaben je Kategorie samt deren Namen, Budgets und die Jahressumme des Wiederkehrenden.'),
      el('p', {}, 'Lässt du die KI Buchungen aus «Sonstiges» zuordnen, gehen die Namen der gewählten Händler '
        + 'und deiner Kategorien hinaus, ohne Beträge. Notizen und Kontonummern gehen nie mit.'),
      el('p', {}, 'Anthropic bewahrt sie bei diesem Modell in der Regel 30 Tage auf.'),
      el('p', {}, 'Jede Anfrage kostet und wird über dein eigenes Anthropic-Konto verrechnet. Empfehlung: in '
        + 'der Anthropic Console ein tiefes Ausgabenlimit setzen.'),
      beschriftet('Das ist mir klar', verstanden),
      beschriftet('Schlüssel von Anthropic', schluessel, 'Bleibt verschlüsselt auf diesem Gerät. Ob er '
        + 'stimmt, zeigt sich bei der ersten Frage.'),
    ],
    beiOk: async () => {
      if (!verstanden.checked) throw new EingabeFehler('Bitte zuerst «Das ist mir klar» ankreuzen.');
      await merkeKi(leseKiSchluessel(schluessel.value));
      melde('Die Fragen an die KI sind eingeschaltet.');
    },
  });
}

function frageKiAusschalten() {
  frage('Fragen an die KI ausschalten?',
    'Der Schlüssel wird auf diesem Gerät gelöscht. Bei Anthropic bleibt er gültig, bis du ihn dort löschst.',
    'Ausschalten',
    async () => {
      await merkeKi(null);
      melde('Die Fragen an die KI sind ausgeschaltet.');
    });
}

// Zeigt den ganzen Inhalt der Anfrage. Erst «Senden» schickt genau diesen ab.
function zeigeFrageVorschau() {
  const koerper = stelleFrageZusammen(zustand.daten, zustand.monat, heute(), zustand.ki.text);
  zeigeDialog({
    titel: 'Das wird gesendet',
    ok: 'Senden',
    fest: true,
    inhalt: [
      leer('An Anthropic in den USA, wörtlich und vollständig. Dazu kommt nur dein Schlüssel zur Anmeldung.'),
      ...vorschauTeile(koerper).flatMap(([titel, text]) => [
        el('h3', {}, titel), el('p', { klasse: 'notiz' }, text),
      ]),
    ],
    // Ohne zu warten: Der Dialog schliesst sich, «Abbrechen» steht danach auf der Seite.
    beiOk: () => { sendeAnKi(koerper, false, (antwort) => ({ antwort })); },
  });
}

async function frageMitSchluessel(koerper, tresor, signal) {
  // Erst jetzt gelesen: Ein anderes Fenster kann die KI ausgeschaltet haben.
  const schluessel = await liesKiSchluessel(tresor);
  if (!schluessel) throw new KiFehler('aus');
  return frageKi(schluessel, koerper, netz, signal);
}

// Eine Anfrage nach der andern. «verwerte» macht aus der Antwort den neuen Stand.
async function sendeAnKi(koerper, ordnet, verwerte) {
  if (zustand.ki.abbruch) return;
  const { tresor } = zustand;
  const abbruch = new AbortController();
  const frist = setTimeout(() => abbruch.abort(ZU_LANGE), KI_FRIST_MS);
  // Nach dem Sperren oder Ausschalten gibt es diese Frage nicht mehr.
  const setze = (stand) => {
    if (zustand.ki.abbruch !== abbruch) return;
    Object.assign(zustand.ki, { abbruch: null, ...stand });
    zeigeKi();
  };
  const fehlerfeld = ordnet ? 'ordnungsFehler' : 'fehler';
  Object.assign(zustand.ki, { abbruch, ordnet, [fehlerfeld]: null, [ordnet ? 'ergebnis' : 'antwort']: null });
  zeigeKi();
  try {
    const antwort = await (ordnet && ueberAbo
      ? frageClaude(koerper, netz, abbruch.signal) : frageMitSchluessel(koerper, tresor, abbruch.signal));
    if (zustand.ki.abbruch === abbruch) setze(await verwerte(antwort));
  } catch (fehler) {
    setze({ [fehlerfeld]: fehler });
  } finally {
    clearTimeout(frist);
  }
}

function kostenText(kosten) {
  if (kosten === null) return 'Kosten unbekannt.';
  return kosten < 0.001 ? 'Kostet weniger als 0.001 USD.' : `Kostet ungefähr ${kosten.toFixed(3)} USD.`;
}

const kiFehlerText = (fehler) => el('p', { klasse: 'fehler', role: 'alert' }, fehler instanceof KiFehler
  ? fehler.message : 'Das hat nicht geklappt. Es kam keine Antwort.');

// Wählt die Händler aus, deren Namen an die KI gehen. Gespeichert wird dabei nichts.
function frageKiZuordnung(haendler) {
  const angefragt = haendler.slice(0, HAENDLER_JE_ANFRAGE);
  const gewaehlte = new Set(angefragt.filter((h) => !vielleichtPerson(h.name)));
  zeigeDialog({
    titel: 'Diese Namen gehen an die KI',
    ok: 'Vorschläge holen',
    inhalt: [
      el('p', {}, 'An Anthropic in den USA gehen nur die gewählten Namen und die Namen deiner Kategorien, keine '
        + `Beträge, Daten oder Notizen. ${ueberAbo
          ? 'Das zählt zum Nutzungslimit deines Claude-Abos.' : 'Das kostet über dein Anthropic-Konto.'}`),
      el('p', {}, 'Nimm den Haken bei Privatpersonen weg. Namen mit Komma sind darum schon abgewählt.'),
      ...(haendler.length > angefragt.length
        ? [leer(`Die ${HAENDLER_JE_ANFRAGE} grössten von ${haendler.length}, der Rest beim nächsten Mal.`)] : []),
      ...angefragt.map((h) => zeichneHaken(`ki ${h.schluessel}`, h.name, gewaehlte.has(h),
        (gewaehlt) => gewaehlte[gewaehlt ? 'add' : 'delete'](h))),
    ],
    beiOk: () => {
      const gesendete = angefragt.filter((h) => gewaehlte.has(h));
      const koerper = (ueberAbo ? stelleEinstufungZusammen : stelleZuordnungZusammen)(zustand.daten, gesendete);
      sendeAnKi(koerper, true, async (antwort) => {
        const neue = leseZuordnung(zustand.daten, gesendete, antwort);
        if (neue.size) await aendere((daten, werk) => merkeVorschlaege(daten, neue, werk));
        return { ergebnis: { gefunden: neue.size, gefragt: gesendete.length, kosten: antwort.kosten } };
      });
    },
  });
}

// Der Teil «Noch nicht zugeordnet» im Assistenten, samt Vorschlägen der KI.
function zeichneZuordnen() {
  return el('section', { klasse: 'stapel zuordnen' }, el('h2', {}, 'Noch nicht zugeordnet'),
    ...zeichneNichtZugeordnete(nichtZugeordnete(zustand.daten, zustand.monat)));
}

function zeichneKiZuordnung(ohneVorschlag) {
  const { abbruch, ordnet, ordnungsFehler, ergebnis } = zustand.ki;
  if (!zustand.kiEin && !ueberAbo) {
    return ohneVorschlag.length ? [leer('Die KI kann für diese Händler Kategorien vorschlagen, du bestätigst nur noch. '
      + 'Am Computer geht das ohne Schlüssel über dein Claude-Abo, die Vorschläge kommen mit dem Abgleich hierher.'),
      el('div', { klasse: 'knoepfe' }, knopf('KI einrichten', richteKiEin))] : [];
  }
  if (abbruch && ordnet) {
    return [el('p', { role: 'status' }, 'Die KI sucht Kategorien …'),
      el('div', { klasse: 'knoepfe' }, knopf('KI abbrechen', () => abbruch.abort()))];
  }
  return [
    ergebnis ? el('p', { role: 'status' }, `Die KI hat für ${ergebnis.gefunden} von ${ergebnis.gefragt} Händlern einen `
      + `Vorschlag. Zugeordnet wird erst, was du bestätigst.${ueberAbo ? '' : ` ${kostenText(ergebnis.kosten)}`}`) : null,
    ordnungsFehler ? kiFehlerText(ordnungsFehler) : null,
    ohneVorschlag.length && !abbruch ? el('div', { klasse: 'knoepfe' },
      knopf('KI-Vorschläge holen', () => frageKiZuordnung(ohneVorschlag))) : null,
  ];
}

function zeichneKiFrage() {
  const { text, ordnet, antwort, fehler } = zustand.ki;
  const abbruch = ordnet ? null : zustand.ki.abbruch;
  const abschnitt = (...inhalt) => el('section', { klasse: 'stapel ki' }, el('h2', {}, 'Frage an die KI'), ...inhalt);
  if (!zustand.kiEin) {
    return abschnitt(leer('Freiwillig: eigene Fragen zu deinen Summen stellen, ausgeschaltet.'),
      el('div', { klasse: 'knoepfe' }, knopf('Einrichten', richteKiEin)));
  }
  const feld = notizEingabe(text);
  feld.maxLength = FRAGE_HOECHSTENS;
  feld.addEventListener('input', () => { zustand.ki.text = feld.value; });
  return abschnitt(
    beschriftet('Deine Frage', feld, 'Keine Namen oder Kontonummern hineinschreiben. Höchstens '
      + `${FRAGE_HOECHSTENS} Zeichen. Jede Frage steht für sich.`),
    el('div', { klasse: 'knoepfe' }, ...(abbruch
      ? [knopf('Abbrechen', () => abbruch.abort())]
      : [knopf('Vorschau', () => versuche(zeigeFrageVorschau), 'haupt'), knopf('Ausschalten', frageKiAusschalten)])),
    abbruch ? el('p', { role: 'status' }, 'Warte auf die Antwort …') : null,
    fehler ? kiFehlerText(fehler) : null,
    antwort ? el('div', { klasse: 'karte stapel', role: 'status' },
      el('p', { klasse: 'notiz' }, antwort.text),
      antwort.abgeschnitten ? el('p', { klasse: 'warnung' }, 'Die Antwort war zu lang und ist abgeschnitten.') : null,
      leer(`KI-Antwort, kann falsch sein. ${kostenText(antwort.kosten)}`)) : null,
  );
}

function zeichneKiEinstellung() {
  return el('section', { klasse: 'karte stapel ki' },
    el('h2', {}, 'Fragen an die KI'),
    leer(zustand.kiEin
      ? 'Eingeschaltet. Das Fragefeld steht unter «Buchungen», «Assistent» zuunterst.'
      : 'Ausgeschaltet. Freiwillig: eigene Fragen zu deinen Summen stellen.'),
    el('div', { klasse: 'knoepfe' }, zustand.kiEin
      ? knopf('Ausschalten', frageKiAusschalten) : knopf('Einrichten', richteKiEin)));
}

// ---------- Rechnungen aus Gmail ----------

const NUR_AM_COMPUTER = 'Rechnungen aus Gmail suchst du am Computer. Sie kommen danach über den Abgleich hierher.';
const gmailRueckkehr = () => new URL('gmail.html', document.baseURI).href;

async function liesClientId(tresor) {
  const paket = await speicher.lies('gmail');
  return paket ? (await entschluessle(tresor, paket)).clientId : null;
}

async function ladeClientId(tresor) {
  const clientId = await liesClientId(tresor).catch(() => null);
  if (zustand.tresor !== tresor || !clientId) return;
  zustand.gmailId = clientId;
  if (zustand.bereich === 'rechnungen') zeichne();
  else zeigeGmail();
}

// Zeichnet wie «zeigeKi» nur diesen Abschnitt neu.
function zeigeGmail() {
  document.querySelector('.gmail')?.replaceWith(
    zustand.bereich === 'mehr' ? zeichneGmailEinstellung() : zeichneGmail(),
  );
}

// Vergisst Zugang, Mails und eine laufende Anmeldung. Dafür braucht es keine Verbindung.
function vergissGmail() {
  zustand.gmail.anmeldung?.beende();
  zustand.gmail.abbruch?.abort();
  zustand.gmail = leeresGmail();
}

// Eigener verschlüsselter Eintrag wie der Schlüssel für die KI. Null löscht ihn.
async function merkeClientId(clientId) {
  const { tresor } = zustand;
  await warteschlange.reihe(async () => {
    await pruefeGespeichertenStand();
    await speicher.schreibe(null, zustand.iv, {
      gmail: clientId ? await verschluessle(tresor, { clientId }) : null,
    });
  });
  if (zustand.tresor !== tresor) return;
  vergissGmail();
  zustand.gmailId = clientId;
  zeigeGmail();
}

function richteGmailEin() {
  const clientId = eingabe({ maxLength: 300 });
  const adresse = gmailRueckkehr();
  const kopiere = knopf('Adresse kopieren', async () => {
    try {
      await navigator.clipboard.writeText(adresse);
      kopiere.textContent = 'Adresse kopiert';
    } catch {
      kopiere.textContent = 'Bitte von Hand markieren';
    }
  });
  zeigeDialog({
    titel: 'Gmail einrichten',
    inhalt: [
      el('p', {}, 'Zahlzeit sucht nur nach Mails mit PDF und liest sie nur. Es ändert, löscht oder versendet '
        + 'nie eine Mail.'),
      el('p', {}, 'In der Google Cloud Console ein Projekt anlegen, die Gmail API einschalten, die '
        + 'Zustimmungsseite im Testbetrieb mit deiner Adresse als Testbenutzer einrichten und eine Client-ID '
        + 'vom Typ Webanwendung erstellen. Schritt für Schritt steht es im README.'),
      el('div', { klasse: 'zeile konto' },
        el('span', { klasse: 'leise' }, `Weiterleitungsadresse, genau so eintragen: ${adresse}`), kopiere),
      beschriftet('Client-ID', clientId, 'Endet auf «.apps.googleusercontent.com». Bleibt verschlüsselt auf '
        + 'diesem Gerät.'),
    ],
    beiOk: async () => {
      await merkeClientId(leseClientId(clientId.value));
      melde('Eingerichtet. «Aus Gmail» steht jetzt unter «Rechnungen».');
    },
  });
}

function frageGmailEntfernen() {
  frage('Gmail entfernen?', 'Die Client-ID wird auf diesem Gerät gelöscht. Übernommene Rechnungen bleiben.',
    'Client-ID löschen', async () => {
      await merkeClientId(null);
      melde('Gmail ist entfernt.');
    });
}

function zeichneGmailEinstellung() {
  let lage = 'Nicht eingerichtet. Freiwillig: Rechnungen als PDF in deinen Mails suchen.';
  if (INSTALLIERT) lage = NUR_AM_COMPUTER;
  else if (zustand.gmailId) lage = 'Eingerichtet. «Aus Gmail» steht unter «Rechnungen».';
  return el('section', { klasse: 'karte stapel gmail' },
    el('h2', {}, 'Rechnungen aus Gmail'),
    leer(lage),
    INSTALLIERT ? null : el('div', { klasse: 'knoepfe' }, zustand.gmailId
      ? knopf('Entfernen', frageGmailEntfernen) : knopf('Gmail einrichten', richteGmailEin)));
}

// Das Fenster muss direkt im Klick aufgehen, davor darf nichts warten.
function sucheInGmail() {
  const { zugang, bis } = zustand.gmail;
  vergissGmail();
  if (zugang && Date.now() < bis) {
    Object.assign(zustand.gmail, { zugang, bis });
    ladeMails();
    return;
  }
  const state = neuerState();
  zustand.gmail.anmeldung = warteAufAnmeldung(state);
  const fenster = window.open(anmeldeAdresse(zustand.gmailId, gmailRueckkehr(), state), '_blank',
    'popup,width=520,height=680');
  if (fenster) fenster.opener = null;
  else scheitereAnmeldung('fenster');
  zeigeGmail();
}

function scheitereAnmeldung(art) {
  vergissGmail();
  zustand.gmail.fehler = new GmailFehler(art);
  zeigeGmail();
}

// Nimmt genau eine Antwort an. Was nicht zum «state» passt, beendet die Anmeldung.
function warteAufAnmeldung(state) {
  const kanal = new BroadcastChannel(KANAL);
  const frist = setTimeout(() => scheitereAnmeldung('frist'), ANMELDEFRIST_MS);
  const anmeldung = {
    beende: () => {
      clearTimeout(frist);
      kanal.close();
    },
  };
  kanal.addEventListener('message', ({ data }) => {
    if (data?.art !== 'rueckkehr' || zustand.gmail.anmeldung !== anmeldung) return;
    kanal.postMessage({ art: 'erhalten' });
    try {
      const { zugang, dauer } = leseRueckkehr(String(data.text), state);
      vergissGmail();
      Object.assign(zustand.gmail, { zugang, bis: Date.now() + dauer * 1000 });
      ladeMails();
    } catch (fehler) {
      scheitereAnmeldung(fehler.art ?? 'anmeldung');
    }
  });
  return anmeldung;
}

// Führt eine Abfrage mit dem Zugang aus. Ergibt null, wenn sie scheitert, abgebrochen wird oder
// der Zugang unterdessen vergessen ist.
async function mitGmail(arbeit) {
  const { gmail } = zustand;
  const abbruch = new AbortController();
  Object.assign(gmail, { abbruch, fehler: null });
  zeigeGmail();
  let ergebnis = null;
  try {
    if (!gmail.zugang || Date.now() >= gmail.bis) throw new GmailFehler('abgelaufen');
    ergebnis = await arbeit(gmail.zugang, abbruch.signal);
  } catch (fehler) {
    if (!abbruch.signal.aborted) {
      gmail.fehler = fehler instanceof GmailFehler ? fehler : new GmailFehler('antwort');
      if (gmail.fehler.art === 'abgelaufen') gmail.zugang = null;
    }
  }
  if (abbruch.signal.aborted) ergebnis = null;
  gmail.abbruch = null;
  if (zustand.gmail !== gmail) return null;
  zeigeGmail();
  return ergebnis;
}

async function ladeMails() {
  const { gmail } = zustand;
  const mails = await mitGmail((zugang, signal) => sucheMails(zugang, netz, signal));
  if (!mails) return;
  gmail.mails = mails;
  zeigeGmail();
}

async function liesAnhang(mail, anhang) {
  if (zustand.gmail.abbruch) return;
  const gelesenes = await mitGmail(async (zugang, signal) => (
    werteAus(await ladeAnhang(zugang, mail.id, anhang, netz, signal))
  ));
  if (!gelesenes) return;
  // Eine angefangene Eingabe darf nicht verloren gehen.
  if (hole('dialog').open) melde('Nicht eingelesen, weil ein anderes Fenster offen ist. Bitte nochmals wählen.');
  else zeigeGelesenes(gelesenes, mail.kennung);
}

function blendeMailAus(mail) {
  versuche(async () => {
    await aendere((daten, werk) => merkeMail(daten, mail.kennung, 'ausgeblendet', werk));
    melde('Ausgeblendet. In Gmail bleibt die Mail, wie sie ist.');
  });
}

// Absender, Betreff und Dateiname sind fremder Text und erscheinen nur als Text.
function mailKarte(mail, uebernommen, laeuft) {
  const zeit = new Date(mail.zeit);
  const datum = `${zwei(zeit.getDate())}.${zwei(zeit.getMonth() + 1)}.${zeit.getFullYear()}`;
  return el('li', { klasse: 'karte eintrag' },
    el('p', { klasse: 'name' }, mail.betreff || 'Ohne Betreff'),
    leer(`${mail.absender || 'Ohne Absender'}, ${datum}`),
    uebernommen ? el('p', {}, 'schon übernommen') : null,
    ...mail.anhaenge.map((anhang) => el('div', { klasse: 'zeile konto' },
      el('span', { klasse: 'leise' }, anhang.name || 'PDF ohne Namen'),
      Object.assign(knopf('PDF einlesen', () => liesAnhang(mail, anhang)), { disabled: laeuft }))),
    el('div', { klasse: 'knoepfe' }, knopf('Ausblenden', () => blendeMailAus(mail))));
}

function zeichneGmail() {
  if (INSTALLIERT) return el('section', { klasse: 'gmail' }, leer(NUR_AM_COMPUTER));
  const { zugang, anmeldung, abbruch, mails, fehler } = zustand.gmail;
  if (![zugang, anmeldung, abbruch, mails, fehler].some(Boolean)) {
    return el('section', { klasse: 'gmail', hidden: true });
  }
  const gemerkte = new Map(aktive(zustand.daten.mails).map((m) => [m.id, m.zustand]));
  const sichtbare = (mails ?? []).filter((m) => gemerkte.get(m.kennung) !== 'ausgeblendet');
  return el('section', { klasse: 'stapel gmail' },
    el('h2', {}, 'Mails mit PDF'),
    fehler ? el('p', { klasse: 'fehler', role: 'alert' }, fehler.message) : null,
    anmeldung ? el('p', { role: 'status' }, 'Bitte im Fenster von Google anmelden …') : null,
    abbruch ? el('p', { role: 'status' }, 'Zahlzeit liest aus Gmail …') : null,
    mails && !sichtbare.length ? leer('Alle gefundenen Mails sind ausgeblendet.') : null,
    sichtbare.length ? el('ul', { klasse: 'stapel raster' },
      ...sichtbare.map((m) => mailKarte(m, gemerkte.get(m.kennung) === 'uebernommen', Boolean(abbruch)))) : null,
    el('div', { klasse: 'knoepfe' },
      abbruch ? knopf('Suche abbrechen', () => abbruch.abort()) : null,
      anmeldung ? knopf('Anmeldung abbrechen', meldeGmailAb) : null,
      anmeldung ? null : knopf(zugang ? 'Abmelden' : 'Liste schliessen', meldeGmailAb)));
}

function meldeGmailAb() {
  vergissGmail();
  zeigeGmail();
}

// ---------- Sperren und Entsperren ----------

function sperre() {
  clearTimeout(abgleichUhr);
  zustand.ki.abbruch?.abort();
  vergissGmail();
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
  if (zustand.gmail.zugang && Date.now() >= zustand.gmail.bis) zustand.gmail.zugang = null;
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
// verschlüsselt aufbewahrt. Zugangsschlüssel, Schlüssel für die KI und Client-ID für Gmail gehörten
// zum alten Passwort und fallen weg.
// Auch von der Prüfseite benutzt.
export async function ersetzeDurchSicherung(ablage, text, passwort, bisherigerIv) {
  const daten = pruefeDaten(await leseSicherung(text, passwort));
  const tresor = await neuerTresor(passwort);
  const paket = await verschluessle(tresor, daten);
  const ersetzt = await ablage.lies();
  await ablage.schreibe(paket, bisherigerIv, { ersetzt, zugang: null, basis: null, ki: null, gmail: null });
  return { tresor, daten, iv: paket.iv };
}

// Tauscht den jetzigen und den ersetzten Bestand. Auch von der Prüfseite benutzt.
export async function holeErsetzten(ablage, passwort, bisherigerIv) {
  const paket = await ablage.lies('ersetzt');
  const { tresor, daten } = await oeffne(passwort, paket);
  pruefeDaten(daten);
  const ersetzt = await ablage.lies();
  await ablage.schreibe(paket, bisherigerIv, { ersetzt, zugang: null, basis: null, ki: null, gmail: null });
  return { tresor, daten, iv: paket.iv };
}

function rueckholFormular(bisherigerIv) {
  const passwort = el('input', { type: 'password', autocomplete: 'off' });
  return passwortFormular([
    el('p', {}, 'Holt den Bestand zurück, den du hier zuletzt durch eine Sicherung ersetzt hast. '
      + 'Der jetzige Bestand wird dafür aufbewahrt. Abgleich, Fragen an die KI und Gmail sind danach neu einzurichten.'),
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
  ladeKi(tresor);
  ladeClientId(tresor);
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

// Was überfällig oder bald fällig ist, unabhängig vom gewählten Monat.
function zeichneDringende(dringende, tag) {
  const weitere = dringende.length - DRINGENDE_HOECHSTENS;
  return el('section', { klasse: 'karte stapel' },
    el('h2', {}, 'Jetzt daran denken'),
    ...dringende.slice(0, DRINGENDE_HOECHSTENS).map((r) => el('div', {},
      el('div', { klasse: 'zeile' },
        el('span', { klasse: 'name' }, r.empfaenger),
        el('span', { klasse: 'betrag' }, formatBetrag(r.betrag))),
      istUeberfaellig(r, tag)
        ? el('p', { klasse: 'warnung' }, `Überfällig seit ${formatDatum(r.faellig)}`)
        : el('p', { klasse: 'leise' }, `fällig ${formatDatum(r.faellig)}`))),
    el('div', { klasse: 'knoepfe' },
      knopf(weitere > 0 ? `und ${weitere} weitere` : 'Zu den Rechnungen',
        () => geheZu({ bereich: 'rechnungen', filter: 'offen', monat: monatVon(tag) }))));
}


function zeichneUebersicht() {
  return [
    el('h1', {}, 'Übersicht'),
    ...zeichneMonatsUebersicht(),
  ];
}

function zeichneZuErledigen(tag) {
  const anzahl = nichtZugeordnete(zustand.daten, zustand.monat).vorschlaege.length;
  const sicherung = istSicherungFaellig(zustand.daten, tag);
  if (!anzahl && !sicherung) return null;
  const letzte = letzteSicherung(zustand.daten);
  return el('section', { klasse: 'karte stapel' },
    el('h2', {}, 'Zu erledigen'),
    ...(anzahl ? [
      el('p', {}, `${anzahlText(anzahl, 'Vorschlag wartet', 'Vorschläge warten')} auf deine Bestätigung.`),
      el('div', { klasse: 'knoepfe' }, knopf('Vorschläge prüfen', () => {
        geheZu({ bereich: 'buchungen', ansicht: 'assistent' });
        document.querySelector('.zuordnen')?.scrollIntoView();
      }, 'haupt'))] : []),
    ...(sicherung ? [
      el('p', {}, letzte ? `Die letzte Sicherung ist vom ${formatDatum(letzte)}.` : 'Es gibt noch keine Sicherung.'),
      el('div', { klasse: 'knoepfe' }, knopf('Jetzt sichern', () => versuche(ladeSicherungHerunter)))] : []));
}

function bearbeiteSparziel() {
  const betrag = betragEingabe(sparziel(zustand.daten) ?? undefined);
  zeigeDialog({
    titel: 'Sparziel pro Monat',
    inhalt: [beschriftet('Betrag in CHF', betrag,
      'So viel soll am Monatsende übrig bleiben. Leer lassen, um das Ziel zu entfernen.')],
    beiOk: async () => {
      await aendere((daten, werk) => setzeSparziel(daten, betrag.value, werk));
      melde(sparziel(zustand.daten) ? 'Sparziel gespeichert.' : 'Kein Sparziel gesetzt.');
    },
  });
}

// «uebrig» ist der Überschuss des Monats nach offenen Rechnungen und erwarteten Zahlungen.
function zeichneSparziel(uebrig, tag) {
  const ziel = sparziel(zustand.daten);
  const lage = zustand.monat.localeCompare(monatVon(tag));
  const fehlt = ziel - uebrig;
  const stand = lage < 0 ? `Übrig geblieben: ${formatBetrag(uebrig)}` : `Voraussichtlich übrig: ${formatBetrag(uebrig)}`;
  const urteil = lage < 0 ? ['Ziel erreicht.', `Ziel nicht erreicht, es fehlten ${formatBetrag(fehlt)}.`]
    : ['Du bist auf Kurs.', `Bis zum Ziel fehlen ${formatBetrag(fehlt)}. Einnahmen zählen erst, wenn sie verbucht sind.`];
  return el('section', { klasse: 'karte stapel sparziel' },
    el('div', { klasse: 'zeile' }, el('h2', {}, 'Sparziel'),
      ziel ? el('span', { klasse: 'betrag' }, formatBetrag(ziel)) : null),
    ...(ziel && lage <= 0 ? [
      balken(Math.max(uebrig, 0), ziel),
      el('p', {}, stand),
      el('p', { klasse: fehlt > 0 ? 'warnung' : '' }, urteil[fehlt > 0 ? 1 : 0])] : []),
    ziel ? null : leer('Lege fest, wie viel am Monatsende übrig bleiben soll.'),
    el('div', { klasse: 'knoepfe' }, knopf(ziel ? 'Sparziel ändern' : 'Sparziel setzen', bearbeiteSparziel)));
}

function zeichneMonatsUebersicht() {
  const { daten, monat } = zustand;
  const tag = heute();
  const dringende = erinnerungen(daten, tag);
  const obenGezeigte = dringende.slice(0, DRINGENDE_HOECHSTENS);
  const stand = monatsStand(daten, monat, tag);
  const budget = budgetStand(daten, monat);
  const pflichten = verpflichtungen(daten, monat, tag).filter((r) => !obenGezeigte.includes(r));
  const spaeter = spaetere(daten, monat, tag);
  const letzte = buchungenImMonat(daten, monat).slice(0, 5);
  const fehlbetrag = stand.ueberschuss < 0;
  const regelmaessige = findeRegelmaessige(daten, tag);
  const hinweise = auffaelligeTexte(vergleiche(daten, monat, tag), regelmaessige).slice(0, 3);
  const erwartete = erwarteteZahlungen(daten, tag, monat === monatVon(tag) ? regelmaessige.eintraege : []);
  const ueberschuss = kachel(fehlbetrag ? 'Voraussichtlicher Fehlbetrag' : 'Voraussichtlicher Überschuss',
    formatBetrag(stand.ueberschuss), 'Einnahmen − Ausgaben − offene Rechnungen',
    fehlbetrag ? 'gross negativ' : 'gross');
  if (erwartete.eintraege.length) {
    ueberschuss.append(el('p', {}, `nach erwarteten Zahlungen ${formatBetrag(stand.ueberschuss - erwartete.summe)}`));
  }
  return [
    ...(dringende.length ? [zeichneDringende(dringende, tag)] : []),
    zeichneZuErledigen(tag),
    el('div', { klasse: 'kacheln' },
      ueberschuss,
      kachel('Einnahmen', formatBetrag(stand.einnahmen)),
      kachel('Ausgaben', formatBetrag(stand.ausgaben)),
      kachel('Offene Rechnungen', formatBetrag(stand.offen),
        stand.vorschau ? `dazu Vorschau ${formatBetrag(stand.vorschau)}` : ''),
      kachel('Verbleibendes Budget',
        budget.zeilen.length ? formatBetrag(budget.verbleibend) : '–',
        budget.zeilen.length ? '' : 'Noch kein Budget gesetzt')),
    zeichneSparziel(stand.ueberschuss - erwartete.summe, tag),
    ...(hinweise.length ? [el('section', { klasse: 'karte stapel' },
      el('h2', {}, 'Das fällt auf'),
      ...hinweise.map(({ text }) => el('p', { klasse: 'notiz' }, text)),
      el('div', { klasse: 'knoepfe' },
        knopf('Zum Assistenten', () => geheZu({ bereich: 'buchungen', ansicht: 'assistent' }))))] : []),
    ...(erwartete.eintraege.length ? [el('section', { klasse: 'karte stapel' },
      el('h2', {}, 'Erwartete Zahlungen'),
      ...erwartete.eintraege.map((e) => el('div', { klasse: 'zeile' },
        el('span', { klasse: 'name' }, `${formatDatum(e.faellig)}, ${e.name}`),
        el('span', { klasse: 'betrag' }, formatBetrag(e.betrag)))),
      el('p', {}, `Total ${formatBetrag(erwartete.summe)}, noch nicht verbucht`))] : []),
    el('div', { klasse: 'spalten' },
      el('section', { klasse: 'stapel' },
        el('h2', {}, 'Bevorstehende Verpflichtungen'),
        pflichten.length
          ? el('ul', { klasse: 'stapel' }, ...pflichten.map((r) => rechnungsKarte(r, tag)))
          : leer(obenGezeigte.length ? 'Keine weiteren offenen Rechnungen.' : 'Keine offenen Rechnungen.'),
        spaeter.length ? knopf(`${anzahlText(spaeter.length, 'Rechnung', 'Rechnungen')} später fällig`,
          () => geheZu({ bereich: 'rechnungen', filter: 'offen' })) : null),
      el('section', { klasse: 'stapel' },
        el('h2', {}, 'Letzte Buchungen'),
        letzte.length ? buchungsListe(letzte) : leer('Noch keine Buchungen in diesem Monat.'))),
  ];
}

// ---------- Statistik ----------

const KATEGORIEN_HOECHSTENS = 8;
const HAENDLER_HOECHSTENS = 5;

// Runde Zahl, bis zu der die Skala reicht, in Rappen.
function skalaBis(hoechster) {
  const franken = Math.max(hoechster / 100, 10);
  const stufe = 10 ** Math.floor(Math.log10(franken));
  return [1, 2, 4, 6, 8, 10].find((f) => f * stufe >= franken) * stufe * 100;
}

const skalaText = (rappen) => String(rappen / 100).replace(/\B(?=(\d{3})+$)/g, '’');

// Säulen je Monat. «reihen» sind { name, klasse, werte }, «text» beschreibt einen Monat ganz.
// Zeigen, Antippen oder die Tastatur bringen diesen Text über die Säulen.
function saeulen(monate, reihen, text) {
  const bis = skalaBis(Math.max(...reihen.flatMap((r) => r.werte)));
  const lage = el('p', { klasse: 'notiz ablesen', role: 'status' });
  const spalten = monate.map(({ monat }, i) => {
    const spalte = el('button', { type: 'button', klasse: 'saeulenmonat', 'aria-label': text(i) },
      el('span', { klasse: 'saeulenpaar' }, ...reihen.map(({ klasse, werte }) => {
        const saeule = el('span', { klasse: `saeule ${klasse}` });
        saeule.style.height = `${(werte[i] * 100) / bis}%`;
        return saeule;
      })),
      el('span', { klasse: 'saeulenname' }, formatMonat(monat).slice(0, 3)));
    return spalte;
  });
  const zeige = (i) => {
    lage.textContent = text(i);
    spalten.forEach((s, j) => s.classList.toggle('gewaehlt', i === j));
  };
  spalten.forEach((spalte, i) => {
    for (const art of ['mouseenter', 'focus', 'click']) spalte.addEventListener(art, () => zeige(i));
  });
  zeige(monate.length - 1);
  return [
    reihen.length > 1 ? el('div', { klasse: 'legende' }, ...reihen.map(({ name, klasse }) => (
      el('span', {}, el('span', { klasse: `muster ${klasse}` }), name)))) : null,
    lage,
    el('div', { klasse: 'saeulen' },
      ...[bis, bis / 2, 0].map((wert, i) => {
        const linie = el('span', { klasse: 'skala', 'aria-hidden': 'true' }, skalaText(wert));
        linie.style.setProperty('--hoehe', String(i / 2));
        return linie;
      }),
      ...spalten),
  ].filter(Boolean);
}

// Waagrechte Balken, im Verhältnis zum grössten.
function rangliste(gruppen, gesamt) {
  const hoechster = Math.max(...gruppen.map((g) => g.betrag));
  return gruppen.map(({ name, betrag }) => el('div', {},
    el('div', { klasse: 'zeile' },
      el('span', { klasse: 'name' }, name),
      el('span', { klasse: 'betrag' }, `${formatBetrag(betrag)}, ${formatAnteil(betrag, gesamt)}`)),
    balken(betrag, hoechster)));
}

function zeichneMonatstabelle(monate) {
  const kopf = ['Monat', 'Einnahmen', 'Ausgaben', 'Übrig'].map((t) => el('th', { scope: 'col' }, t));
  return el('div', { klasse: 'tabelle' }, el('table', {},
    el('thead', {}, el('tr', {}, ...kopf)),
    el('tbody', {}, ...monate.map((m) => el('tr', {},
      el('th', { scope: 'row' }, formatMonat(m.monat)),
      ...[m.einnahmen, m.ausgaben, m.uebrig].map((b) => el('td', {}, formatBetrag(b).slice(4))))))));
}

function zeichneStatistik() {
  const { daten, monat, statistikMonate, statistikKategorie } = zustand;
  const anzahl = statistikMonate === 'jahr' ? Number(monat.slice(5)) : Number(statistikMonate);
  const wahl = umschalter('Zeitraum', [['6', '6 Monate'], ['12', '12 Monate'], ['jahr', `Jahr ${monat.slice(0, 4)}`]],
    statistikMonate, (wert) => waehle({ statistikMonate: wert }));
  const stand = statistik(daten, monat, anzahl, heute());
  const { monate, einnahmen, ausgaben, uebrig, kategorien, haendler } = stand;
  if (!monate.length) return [wahl, leer('In diesem Zeitraum gibt es noch keine Buchungen.')];
  const nachMonat = ({ monat: m, laeuft }) => `${formatMonat(m)}${laeuft ? ' (läuft noch)' : ''}`;
  const uebrige = kategorien.slice(KATEGORIEN_HOECHSTENS);
  const gezeigte = [...kategorien.slice(0, KATEGORIEN_HOECHSTENS), ...(uebrige.length
    ? [{ name: `Weitere ${uebrige.length}`, betrag: uebrige.reduce((s, k) => s + k.betrag, 0) }] : [])];
  const verlaufVon = kategorien.find((k) => k.name === statistikKategorie) ?? kategorien[0];
  const feld = auswahl(kategorien.map((k) => [k.name, k.name]), verlaufVon?.name);
  feld.addEventListener('change', () => waehle({ statistikKategorie: feld.value }));
  return [
    wahl,
    leer(`${formatMonat(monate[0].monat)} bis ${formatMonat(monate.at(-1).monat)}, ohne Umbuchungen`),
    el('div', { klasse: 'kacheln' },
      kachel('Einnahmen', formatBetrag(einnahmen)),
      kachel('Ausgaben', formatBetrag(ausgaben)),
      kachel(uebrig < 0 ? 'Zu viel ausgegeben' : 'Übrig geblieben', formatBetrag(Math.abs(uebrig)),
        einnahmen > 0 && uebrig >= 0 ? `${formatAnteil(uebrig, einnahmen)} der Einnahmen` : ''),
      kachel('Ausgaben je Monat', formatBetrag(stand.schnitt), 'im Schnitt')),
    el('section', { klasse: 'karte stapel' },
      el('h2', {}, 'Einnahmen und Ausgaben'),
      ...saeulen(monate, [
        { name: 'Einnahmen', klasse: 'ein', werte: monate.map((m) => m.einnahmen) },
        { name: 'Ausgaben', klasse: 'aus', werte: monate.map((m) => m.ausgaben) },
      ], (i) => `${nachMonat(monate[i])}: Einnahmen ${formatBetrag(monate[i].einnahmen)}, Ausgaben `
        + `${formatBetrag(monate[i].ausgaben)}, übrig ${formatBetrag(monate[i].uebrig)}`),
      aufklappbar(['Als Tabelle'], () => [zeichneMonatstabelle(monate)], '')),
    ...(kategorien.length ? [el('div', { klasse: 'spalten' },
      el('section', { klasse: 'karte stapel' },
        el('h2', {}, 'Wofür du Geld ausgibst'), ...rangliste(gezeigte, ausgaben)),
      el('div', { klasse: 'stapel' },
        el('section', { klasse: 'karte stapel' },
          el('h2', {}, 'Verlauf einer Kategorie'),
          beschriftet('Kategorie', feld),
          ...saeulen(monate, [{ name: verlaufVon.name, klasse: 'aus', werte: verlaufVon.jeMonat }],
            (i) => `${nachMonat(monate[i])}: ${formatBetrag(verlaufVon.jeMonat[i])}`)),
        el('section', { klasse: 'karte stapel' },
          el('h2', {}, 'Wo du am meisten ausgibst'),
          ...rangliste(haendler.slice(0, HAENDLER_HOECHSTENS), ausgaben))))] : []),
  ];
}

// ---------- Rechnungen ----------

// Auch von der Prüfseite benutzt.
export function rechnungsKarte(rechnung, tag, knoepfe = []) {
  const angaben = [`fällig ${formatDatum(rechnung.faellig)}`, kategorieName(rechnung.kategorie)];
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
    ...(knoepfe.length ? [...kontoangaben(rechnung), el('div', { klasse: 'knoepfe' }, ...knoepfe)] : []));
}

// IBAN und Referenz einer eingelesenen Rechnung, einzeln zum Kopieren.
function kontoangaben({ iban, referenz }) {
  return [['IBAN', iban], ['Referenz', referenz]].filter(([, wert]) => wert).map(([name, wert]) => {
    const kopiere = knopf(`${name} kopieren`, async () => {
      try {
        await navigator.clipboard.writeText(wert);
        kopiere.textContent = `${name} kopiert`;
      } catch {
        kopiere.textContent = 'Bitte von Hand markieren';
      }
      setTimeout(() => { kopiere.textContent = `${name} kopieren`; }, 3000);
    });
    return el('div', { klasse: 'zeile konto' },
      el('span', { klasse: 'leise' }, `${name} ${formatKontoangabe(wert)}`), kopiere);
  });
}

function rechnungsKnoepfe(rechnung) {
  if (rechnung.vorschau) return [];
  return [
    rechnung.bezahltAm
      ? knopf('Zahlung zurücknehmen', () => frageZuruecknehmen(rechnung))
      : knopf('Bezahlt', () => frageBezahlt(rechnung), 'haupt'),
    knopf('Bearbeiten', () => bearbeiteRechnung(rechnung)),
    ...(rechnung.bezahltAm ? [] : [knopf('In Kalender', () => versuche(() => zeigeKalender(rechnung)))]),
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
      + (monat === monatVon(tag) ? ', dazu ältere und in den nächsten '
        + `${Math.max(7, vorlaufzeit(daten))} Tagen fällige` : ''),
    ueberfaellig: 'Überfällige aus allen Monaten',
    bezahlt: `Bezahlt im ${formatMonat(monat)}`,
  };
  const liste = inhalt[filter]();
  const spaeter = filter === 'offen' ? spaetere(daten, monat, tag) : [];
  const karten = (rechnungen) => el('ul', { klasse: 'stapel raster' },
    ...rechnungen.map((r) => rechnungsKarte(r, tag, rechnungsKnoepfe(r))));
  return [
    el('div', { klasse: 'zeile' },
      el('h1', {}, 'Rechnungen'),
      el('div', { klasse: 'knoepfe rechts' },
        knopf('Rechnung erfassen', () => bearbeiteRechnung(null), 'haupt'),
        knopf('Rechnung einlesen', waehleRechnungsdatei),
        zustand.gmailId && !INSTALLIERT ? knopf('Aus Gmail', sucheInGmail) : null)),
    zeichneGmail(),
    umschalter('Filter', [['offen', 'Offen'], ['ueberfaellig', 'Überfällig'], ['bezahlt', 'Bezahlt']],
      filter, (wert) => waehle({ filter: wert })),
    leer(erklaerung[filter]),
    liste.length ? karten(liste) : leer('Keine Rechnungen.'),
    ...(spaeter.length ? [el('h2', {}, 'Später fällig'), karten(spaeter)] : []),
  ];
}

// Die Datei wird nur gelesen. Gespeichert wird erst, was der Benutzer im Formular bestätigt.
function waehleRechnungsdatei() {
  const datei = el('input', { type: 'file', accept: 'image/*,application/pdf,.pdf' });
  const { tresor } = zustand;
  zeigeDialog({
    titel: 'Rechnung einlesen',
    inhalt: [
      el('p', {}, 'Wähle ein Bild oder PDF mit dem QR-Code der Rechnung. Danach siehst du das ausgefüllte '
        + 'Formular, gespeichert wird noch nichts.'),
      beschriftet('Datei', datei, 'Die Datei wird nur auf diesem Gerät gelesen und nicht aufbewahrt. '
        + 'Das kann einen Moment dauern.'),
    ],
    ok: 'Einlesen',
    beiOk: async () => {
      if (!datei.files[0]) throw new EingabeFehler('Bitte eine Datei wählen.');
      const gelesenes = await werteAus(datei.files[0]);
      // Unterdessen gesperrt: nichts mehr in die Seite holen.
      if (zustand.tresor === tresor) zeigeGelesenes(gelesenes);
    },
  });
}

async function werteAus(datei) {
  try {
    const { codes, text } = await liesRechnung(datei);
    return { rechnungen: deuteFund(codes, text), problem: null };
  } catch (fehler) {
    return {
      rechnungen: [],
      problem: fehler instanceof EingabeFehler ? fehler.message : 'Diese Datei lässt sich nicht lesen.',
    };
  }
}

// «mail» ist die unlesbare Kennung der Mail, wenn das PDF aus Gmail kommt. Sie geht bis zum
// Speichern mit, erst dann gilt die Mail als übernommen.
function zeigeGelesenes({ rechnungen, problem }, mail = null) {
  if (problem) zeigeNichtGelesen(problem, mail);
  else if (rechnungen.length > 1) waehleGelesene(rechnungen, mail);
  else bearbeiteRechnung(null, vorlageVon(rechnungen[0]), mail);
}

function zeigeNichtGelesen(problem, mail) {
  zeigeDialog({
    titel: 'Nicht eingelesen',
    inhalt: [el('p', { role: 'alert' }, problem), leer('Es wurde nichts gespeichert.')],
    ok: 'Von Hand erfassen',
    beiOk: () => bearbeiteRechnung(null, null, mail),
  });
}

function waehleGelesene(rechnungen, mail) {
  const wahl = auswahl(rechnungen.map((r, i) => [String(i),
    `${r.empfaenger || 'Ohne Namen'}, ${r.betrag === null ? 'ohne Betrag' : formatBetrag(r.betrag)}`]), '0');
  zeigeDialog({
    titel: 'Mehrere Rechnungen gefunden',
    inhalt: [beschriftet('Rechnung', wahl, 'Für eine weitere liest du die Datei nochmals ein.')],
    ok: 'Weiter',
    beiOk: () => bearbeiteRechnung(null, vorlageVon(rechnungen[Number(wahl.value)]), mail),
  });
}

// Ergänzt eine gelesene Rechnung um die Kategorie aus den Regeln und Vorschlägen.
function vorlageVon({ mitteilung, ...gelesene }) {
  const { kategorie, grund } = neueRegeln(zustand.daten).vorschlag(
    { art: 'ausgabe', name: gelesene.empfaenger, person: false }, mitteilung ? [mitteilung] : [],
  );
  const passt = grund && kategorienJetzt().ausgaben.includes(kategorie);
  return {
    ...gelesene, notiz: mitteilung,
    kategorie: passt ? kategorie : OHNE_ZUORDNUNG, grund: passt ? `Vorschlag: ${grund}` : '',
  };
}

// «vorlage» ist eine eingelesene Rechnung, die noch nicht gespeichert ist, «mail» wie oben.
function bearbeiteRechnung(rechnung, vorlage = null, mail = null) {
  const bezahlt = Boolean(rechnung?.bezahltAm);
  const angaben = rechnung ?? vorlage;
  const empfaenger = eingabe({ value: angaben?.empfaenger ?? '' });
  const betrag = betragEingabe(angaben?.betrag ?? undefined);
  const faellig = eingabe({ type: 'date', value: angaben?.faellig ?? vorschlagsDatum(), disabled: bezahlt });
  const kategorie = kategorieAuswahl(kategorienJetzt().ausgaben,
    kategorienJetzt().gueltig(angaben?.kategorie ?? 'Sonstiges'));
  const wiederholung = auswahl(Object.entries(WIEDERHOLUNGEN), rechnung?.wiederholung ?? 'keine');
  wiederholung.disabled = bezahlt;
  const notiz = notizEingabe(angaben?.notiz ?? '');
  const doppelt = el('p', { klasse: 'warnung', role: 'status' });
  const pruefeDoppelt = () => {
    let rappen = null;
    try {
      rappen = leseBetrag(betrag.value);
    } catch {
      // Noch kein gültiger Betrag, das meldet erst das Speichern.
    }
    const erfasste = findeDoppelte(zustand.daten, { ...vorlage, betrag: rappen, faellig: faellig.value });
    doppelt.textContent = erfasste ? doppeltText(erfasste) : '';
    doppelt.hidden = !erfasste;
  };
  if (vorlage) {
    pruefeDoppelt();
    for (const feld of [betrag, faellig]) feld.addEventListener('input', pruefeDoppelt);
  }
  zeigeDialog({
    titel: rechnung ? 'Rechnung bearbeiten' : `Rechnung ${vorlage ? 'prüfen und speichern' : 'erfassen'}`,
    beiKonflikt: vorlage ? pruefeDoppelt : undefined,
    neu: !rechnung,
    inhalt: [
      bezahlt ? leer('Diese Rechnung ist bezahlt. Änderungen gelten auch für ihre Ausgabe. '
        + 'Fälligkeit und Wiederholung sind erst nach dem Zurücknehmen der Zahlung änderbar.') : null,
      ...(vorlage ? [doppelt, ...vorlage.warnungen.map((text) => el('p', { klasse: 'warnung' }, text))] : []),
      beschriftet('Empfänger', empfaenger),
      beschriftet('Betrag in CHF', betrag,
        vorlage?.betrag === null ? 'Auf der Rechnung steht kein Betrag, bitte selber eintragen.' : ''),
      beschriftet('Fällig am', faellig,
        rechnung && !bezahlt && rechnung.wiederholung !== 'keine'
          ? 'Ein neues Datum gilt auch als Ausgangstag für die folgenden Rechnungen.' : vorlage?.hinweis),
      beschriftet('Kategorie', kategorie, vorlage?.grund),
      beschriftet('Wiederholung', wiederholung),
      beschriftet('Notiz', notiz),
      ...(angaben ? kontoangaben(angaben) : []),
    ].filter(Boolean),
    loeschen: rechnung ? () => frageRechnungLoeschen(rechnung) : null,
    beiOk: async () => {
      const gespeichert = await aendere((daten, werk) => {
        const satz = speichereRechnung(daten, {
          empfaenger: empfaenger.value, betrag: betrag.value, faellig: faellig.value,
          kategorie: kategorie.value, wiederholung: wiederholung.value, notiz: notiz.value,
          iban: vorlage?.iban, referenz: vorlage?.referenz,
        }, rechnung?.id, werk);
        if (mail) merkeMail(daten, mail, 'uebernommen', werk);
        return satz;
      });
      // Eine neue Rechnung soll immer gleich zu sehen sein.
      if (!rechnung) {
        waehle({ filter: 'offen', ...(monatVon(gespeichert.faellig) < zustand.monat && { monat: monatVon(heute()) }) });
      }
      melde(`Rechnung gespeichert, fällig am ${formatDatum(gespeichert.faellig)}.`);
      if (vorlage) await zeigeKalender(gespeichert, true);
    },
  });
}

// Dieselbe Rechnung ergibt auf jedem Gerät dieselbe Kennung. Die Nummer der Rechnung selber kann
// ein Datum enthalten, darum steht sie nie in der Datei.
async function terminKennung(id) {
  const summe = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`zahlzeit-termin/${id}`));
  return [...new Uint8Array(summe)].slice(0, 16).map((zahl) => zahl.toString(16).padStart(2, '0')).join('');
}

async function zeigeKalender(rechnung, gespeichert = false) {
  const { tresor } = zustand;
  const kennung = await terminKennung(rechnung.id);
  // Unterdessen gesperrt: nichts mehr anzeigen.
  if (!tresor || zustand.tresor !== tresor) return;
  const termin = () => terminTag(rechnung.faellig, vorlaufzeit(zustand.daten), heute(), uhrzeit());
  const geplant = termin();
  const titel = gespeichert ? 'Rechnung gespeichert' : 'In Kalender';
  const zuSpaet = 'Für diese Rechnung ist kein Kalendereintrag mehr möglich: Vor der Fälligkeit am '
    + `${formatDatum(rechnung.faellig)} gibt es keinen Morgen mehr, an dem er dich erinnern könnte.`;
  if (!geplant) {
    zeigeDialog({ titel, inhalt: [el('p', {}, zuSpaet)], ok: 'Schliessen', abbrechen: null, beiOk: () => {} });
    return;
  }
  zeigeDialog({
    titel,
    inhalt: [
      el('p', {}, `Erinnerung am ${formatDatum(geplant)} um 09:00. Im Kalender steht nur «Rechnung fällig», `
        + 'weder Empfänger noch Betrag.'),
      leer('Wird die Rechnung bezahlt, geändert oder gelöscht, bleibt der Kalendereintrag stehen, bis du '
        + 'ihn selber löschst.'),
    ],
    ok: 'In Kalender',
    abbrechen: gespeichert ? 'Fertig' : 'Abbrechen',
    beiOk: async () => {
      const tag = termin();
      if (!tag) throw new EingabeFehler(zuSpaet);
      const datei = new File([baueKalenderdatei(kennung, tag, uhr().toISOString())], 'Erinnerung.ics',
        { type: 'text/calendar' });
      if (await gibWeiter(datei) === false) throw new EingabeFehler('Abgebrochen, es wurde nichts weitergegeben.');
      melde('Kalenderdatei weitergegeben. Bitte öffnen und den Eintrag im Kalender sichern.');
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
    const angaben = [formatDatum(b.datum), kategorieName(b.kategorie)];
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
    zeichneZuordnen(),
    zeichneKiFrage(),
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
  const erklaerung = leer('Jährliche Kosten erkennt die App nur aus Rechnungen mit jährlicher Wiederholung. '
    + 'Andere stellst du bei der Buchung unter «Kommt immer wieder» ein.');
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
  const angaben = [kategorieName(kategorie), WIEDERHOLUNGEN[wiederholung].toLowerCase()];
  const { bestaetigt, ausgeblieben } = eintrag;
  const antwort = (text, zustandNeu, weiterAb) => knopf(text, () => versuche(() => (
    aendere((daten, werk) => bestaetige(daten, eintrag, zustandNeu, werk, weiterAb)))));
  if (schwankend) angaben.push('schwankend');
  if (bestaetigt && !ausgeblieben) angaben.push(`bestätigt, nächste am ${formatDatum(faellig)}`);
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
    ausgeblieben ? el('p', { klasse: 'warnung' }, 'ausgeblieben, beendet?') : null,
    rechnung ? null : el('div', { klasse: 'knoepfe' }, ...(ausgeblieben
      ? [antwort('Beendet', 'beendet'), antwort('Läuft weiter', 'stimmt', heute())]
      : [bestaetigt ? null : antwort('Stimmt', 'stimmt'), antwort('Kommt nicht wieder', 'nicht')])));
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

function zeichneNichtZugeordnete({ gesamt, betrag, anteil, buchungen, haendler, vorschlaege, ohneVorschlag }) {
  if (!gesamt) return [leer(BUCHUNGEN_FEHLEN)];
  const text = `Sonstiges: ${formatBetrag(betrag)} von ${formatBetrag(gesamt)}, ${anteil} aller Ausgaben`;
  return [
    leer(`Zwölf Monate bis und mit ${formatMonat(zustand.monat)}`),
    buchungen.length ? aufklappbar([text], () => [buchungsListe(buchungen)]) : el('p', {}, text),
    ...zeichneKiZuordnung(ohneVorschlag),
    vorschlaege.length ? el('div', { klasse: 'knoepfe' },
      knopf('Alle Vorschläge übernehmen', () => frageVorschlaege(vorschlaege), 'haupt')) : null,
    ...(haendler.length ? haendler.map(zeichneNichtZugeordneten) : [leer('Hier ist kein Händler mehr zuzuordnen.')]),
  ].filter(Boolean);
}

const AUSZUG_GESPERRT = 'Es sind Buchungen aus dem letzten Kontoauszug dabei. Er lässt sich danach nicht mehr '
  + 'als Ganzes zurücknehmen.';

// Je Händler bestätigen, die Kategorie ändern oder abwählen. Ein Ja ordnet alles Gewählte zu und lernt es.
function frageVorschlaege(vorschlaege) {
  const gewaehlte = new Set(vorschlaege);
  const ziele = zielkategorien(zustand.daten);
  const felder = new Map(vorschlaege.map((v) => {
    const eigene = zustand.wahlen.get(v.schluessel)?.kategorie;
    const feld = kategorieAuswahl(ziele, ziele.includes(eigene) ? eigene : v.vorschlag.kategorie);
    feld.setAttribute('aria-label', `Kategorie für ${v.name}`);
    return [v, feld];
  }));
  const auszug = letzterAuszug(zustand.daten);
  const sperrt = auszug && !auszug.gesperrt
    && vorschlaege.some((v) => v.buchungen.some((b) => b.auszug === auszug.id));
  zeigeDialog({
    titel: 'Alle Vorschläge übernehmen?',
    inhalt: [
      el('p', {}, 'Stimmt eine Kategorie nicht, wähle eine andere oder nimm den Haken weg.'),
      el('p', {}, 'Das gilt für alle Monate und auch für künftige Kontoauszüge.'),
      ...(sperrt ? [el('p', {}, AUSZUG_GESPERRT)] : []),
      ...vorschlaege.map((v) => el('div', { klasse: 'stapel' }, zeichneHaken(`vorschlag ${v.schluessel}`,
        `${istKettenregel(v.schluessel) ? 'alle ' : ''}${v.name}: ${formatBetrag(v.betrag)}, `
          + anzahlText(v.anzahl, 'Buchung', 'Buchungen'),
        true, (gewaehlt) => gewaehlte[gewaehlt ? 'add' : 'delete'](v)), felder.get(v))),
    ],
    ok: 'Zuordnen',
    beiOk: async () => {
      if (!gewaehlte.size) throw new EingabeFehler('Bitte mindestens einen Vorschlag wählen.');
      const bestaetigte = [...gewaehlte].map((v) => (
        { schluessel: v.schluessel, vorschlag: { kategorie: felder.get(v).value } }));
      const anzahl = await aendere((daten, werk) => uebernehmeVorschlaege(daten, bestaetigte, werk));
      melde(`${anzahlText(anzahl, 'Ausgabe', 'Ausgaben')} neu zugeordnet.`);
    },
  });
}

// Auswahl, ob eine Regel für die ganze Kette oder nur für einen Namen gilt.
function umfangAuswahl(kette, namen, gewaehlt) {
  return auswahl([[kette.schluessel, `alle ${kette.name}`],
    ...namen.map((n) => [n.schluessel, `nur ${n.name}`])], gewaehlt);
}

function zeichneNichtZugeordneten({ schluessel, name, betrag, buchungen, namen, vorschlag }) {
  const wahl = zustand.wahlen.get(schluessel) ?? {};
  const merke = (neu) => zustand.wahlen.set(schluessel, Object.assign(wahl, neu));
  const ziele = zielkategorien(zustand.daten);
  const vorgabe = wahl.kategorie ?? vorschlag?.kategorie;
  const feld = kategorieAuswahl(ziele, ziele.includes(vorgabe) ? vorgabe : '', [['', 'Bitte wählen']]);
  feld.addEventListener('change', () => merke({ kategorie: feld.value }));
  const regeln = [{ schluessel, name }, ...namen];
  const umfang = istKettenregel(schluessel) ? umfangAuswahl(regeln[0], namen,
    regeln.some((r) => r.schluessel === wahl.umfang) ? wahl.umfang : schluessel) : null;
  umfang?.addEventListener('change', () => merke({ umfang: umfang.value }));
  return el('div', { klasse: 'karte stapel' },
    aufklappbar([
      el('span', { klasse: 'name' }, name),
      el('div', { klasse: 'zeile' },
        el('span', { klasse: 'betrag' }, formatBetrag(betrag)),
        el('span', {}, anzahlText(buchungen.length, 'Buchung', 'Buchungen'))),
    ], () => [buchungsListe(buchungen)], ''),
    umfang ? leer(namen.map((n) => n.name).join(', ')) : null,
    umfang ? beschriftet('Gilt für', umfang) : null,
    beschriftet('Kategorie', feld, vorschlag ? `Vorschlag: ${vorschlag.grund}` : ''),
    el('div', { klasse: 'knoepfe' }, knopf('Zuordnen', () => {
      const regel = regeln.find((r) => r.schluessel === (umfang?.value ?? schluessel));
      if (feld.value) frageZuordnen(regel.schluessel, regel.name, feld.value);
      else melde('Bitte zuerst eine Kategorie wählen.');
    })));
}

// Wer betroffen ist, wenn es mehrere Namen sind, und wer wegen einer eigenen Regel nicht.
function namenTexte({ namen, ausnahmen }) {
  return [
    ...(namen.length > 1 ? [`Betroffen: ${namen.join(', ')}`] : []),
    ...(ausnahmen.length ? [`Bleibt, weil einzeln gelernt: ${ausnahmen.join(', ')}`] : []),
  ];
}

function frageZuordnen(schluessel, name, kategorie) {
  const pruefung = pruefeUmordnen(zustand.daten, schluessel);
  const { anzahl, sperrtAuszug } = pruefung;
  const texte = [
    `${anzahlText(anzahl, 'Ausgabe', 'Ausgaben')} von ${name} aus allen Monaten: von Sonstiges zu ${kategorieName(kategorie)}. `
      + 'Das gilt auch für künftige Kontoauszüge.',
    ...namenTexte(pruefung),
  ];
  if (kategorie === UMBUCHUNG) texte.push('Diese Beträge zählen danach nicht mehr als Ausgabe.');
  if (sperrtAuszug) texte.push(AUSZUG_GESPERRT);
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

// Haken und Umfang, wenn beim Bearbeiten einer Buchung die Kategorie wechselt. «regel» ist null,
// wenn nur diese Buchung wechseln soll.
function neuerUmfang(buchung, bisher) {
  const bereich = el('div', { klasse: 'stapel' });
  const { einzeln, kette } = regelnFuer(zustand.daten, buchung);
  const stand = { bereich, regel: null };
  let gewaehlt = (kette ?? einzeln).schluessel;
  let fuerAlle = true;
  stand.zeichne = (gewechselt) => {
    stand.regel = gewechselt && fuerAlle ? gewaehlt : null;
    if (!gewechselt) return bereich.replaceChildren();
    const pruefung = pruefeUmordnen(zustand.daten, gewaehlt, bisher);
    const umfang = kette ? umfangAuswahl(kette, [einzeln], gewaehlt) : null;
    umfang?.addEventListener('change', () => {
      gewaehlt = umfang.value;
      stand.zeichne(true);
    });
    return bereich.replaceChildren(
      zeichneHaken('fueralle', 'Für alle Zahlungen an diese Stelle, auch künftige '
        + `(${anzahlText(pruefung.anzahl, 'Buchung', 'Buchungen')})`, fuerAlle, (haken) => {
        fuerAlle = haken;
        stand.zeichne(true);
      }),
      ...(fuerAlle ? [
        ...(umfang ? [beschriftet('Gilt für', umfang)] : []),
        ...namenTexte(pruefung).map(leer),
        ...(pruefung.sperrtAuszug ? [leer(AUSZUG_GESPERRT)] : []),
      ] : []),
    );
  };
  return stand;
}

function bearbeiteBuchung(buchung) {
  const art = auswahl([['ausgabe', 'Ausgabe'], ['einnahme', 'Einnahme']], buchung?.art ?? 'ausgabe');
  const haendler = eingabe({ value: buchung?.haendler ?? '' });
  const betrag = betragEingabe(buchung?.betrag);
  const datum = eingabe({ type: 'date', value: buchung?.datum ?? vorschlagsDatum() });
  const bisher = kategorienJetzt().gueltig(buchung?.kategorie ?? 'Sonstiges');
  const kategorie = kategorieAuswahl(kategorienJetzt().alle, bisher);
  const notiz = notizEingabe(buchung?.notiz ?? '');
  const abo = buchung && findeRegelmaessige(zustand.daten, heute()).eintraege
    .find((e) => e.bestaetigt && e.buchungen.some((b) => b.id === buchung.id));
  const rhythmus = auswahl([['keine', 'Nein'], ...Object.entries(WIEDERHOLUNGEN).filter(([w]) => w !== 'keine')],
    abo?.wiederholung ?? 'keine');
  const rhythmusfeld = beschriftet('Kommt immer wieder', rhythmus);
  rhythmusfeld.hidden = art.value !== 'ausgabe';
  const umfang = buchung ? neuerUmfang(buchung, bisher) : null;
  const passeAn = () => umfang?.zeichne(kategorie.value !== bisher && art.value === buchung.art);
  kategorie.addEventListener('change', passeAn);
  art.addEventListener('change', () => {
    if (art.value === 'einnahme' && kategorie.value === 'Sonstiges') kategorie.value = 'Einkommen';
    else if (art.value === 'ausgabe' && kategorie.value === 'Einkommen') kategorie.value = 'Sonstiges';
    rhythmusfeld.hidden = art.value !== 'ausgabe';
    passeAn();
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
      ...(umfang ? [umfang.bereich] : []),
      rhythmusfeld,
      beschriftet('Notiz', notiz),
    ],
    loeschen: buchung ? () => frage('Buchung löschen?', 'Die Buchung wird endgültig gelöscht.', 'Löschen',
      async () => {
        await aendere((daten, werk) => loescheBuchung(daten, buchung.id, werk));
        melde('Buchung gelöscht.');
      }) : null,
    beiOk: async () => {
      const gespeichert = await aendere((daten, werk) => {
        if (umfang?.regel) ordneZu(daten, umfang.regel, kategorie.value, werk, bisher);
        const satz = speichereBuchung(daten, {
          art: art.value, haendler: haendler.value, betrag: betrag.value, datum: datum.value,
          kategorie: kategorie.value, notiz: notiz.value,
        }, buchung?.id, werk);
        if (satz.art === 'ausgabe' && rhythmus.value !== (abo?.wiederholung ?? 'keine')) {
          const eintrag = abo ?? { name: haendlerVon(satz), betrag: satz.betrag, datum: satz.datum };
          bestaetige(daten, {
            ...eintrag, wiederholung: rhythmus.value === 'keine' ? abo.wiederholung : rhythmus.value,
          }, rhythmus.value === 'keine' ? 'nicht' : 'stimmt', werk);
        }
        return satz;
      });
      melde(`Buchung vom ${formatDatum(gespeichert.datum)} gespeichert.`);
    },
  });
}

// ---------- Budget ----------

function zeichneBudget() {
  const { daten, monat } = zustand;
  const { zeilen, verbleibend } = budgetStand(daten, monat);
  const frei = kategorienJetzt().ausgaben.filter((k) => !zeilen.some((z) => z.kategorie === k));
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
        el('span', { klasse: 'name' }, kategorieName(z.kategorie)),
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
  const kategorie = kategorieAuswahl(kategorien, kategorien[0]);
  kategorie.disabled = zeile !== null;
  const betrag = betragEingabe(zeile?.grenze);
  zeigeDialog({
    titel: `Budget ${formatMonat(monat)}`,
    neu: !zeile,
    inhalt: [beschriftet('Kategorie', kategorie), beschriftet('Grenze in CHF', betrag)],
    loeschen: zeile ? () => frage('Budget löschen?',
      `Das Budget ${kategorieName(zeile.kategorie)} im ${formatMonat(monat)} wird gelöscht. Die Buchungen bleiben.`,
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
  // Nur, was noch keine Antwort hat.
  const unbeantwortet = findeRegelmaessige(zustand.daten, heute()).eintraege
    .filter((e) => !e.bestaetigt && !e.rechnung).map((e) => e.name);
  const vorschlaege = findeWiederkehrende(zustand.daten, auszug.bis, heute())
    .filter((v) => unbeantwortet.includes(v.empfaenger));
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
  const { zusammen, kette, namen, grund, fruehere } = gruppe;
  const feld = kategorieAuswahl(kategorienJetzt().alle, kategorienJetzt().gueltig(kategorie));
  const verbinde = (gemeinsam) => {
    if (gemeinsam) {
      wahl.getrennte.delete(kette);
      wahl.kategorien.delete(schluessel);
    } else {
      wahl.getrennte.add(kette);
      wahl.kategorien.delete(kette);
    }
    zeichneNeu();
  };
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
    beschriftet(zusammen ? `alle ${gruppe.name}` : gruppe.name, feld, grund ? `Vorschlag: ${grund}` : ''),
    zusammen ? leer(namen.join(', ')) : null,
    kette ? zeichneHaken(`kette ${schluessel}`, 'Filialen zusammen zuordnen', zusammen, verbinde) : null,
    fruehere.length && (unsicher || wahl.kategorien.has(schluessel)) && kategorie !== 'Sonstiges'
      ? leer(`Dazu ${anzahlText(fruehere.length, 'frühere Buchung', 'frühere Buchungen')} aus Sonstiges.`) : null,
    unsicher ? el('div', { klasse: 'zeile' },
      el('span', { klasse: 'warnung' }, 'bitte prüfen'), knopf('Stimmt', () => setze(kategorie))) : null,
    einzelne);
}

function zeichnePosten(posten, zeichneNeu) {
  const { einzeln } = zustand.einlesen.wahl;
  const feld = kategorieAuswahl(kategorienJetzt().alle, einzeln.get(posten.id) ?? '',
    [['', 'Wie der Händler']], [[WEGLASSEN, 'Weglassen']]);
  feld.name = `einzeln ${posten.id}`;
  feld.addEventListener('change', () => {
    if (feld.value) einzeln.set(posten.id, feld.value);
    else einzeln.delete(posten.id);
    zeichneNeu();
  });
  return beschriftet(`${formatDatum(posten.datum)}, ${formatBetrag(posten.betrag)}`, feld, posten.notiz);
}

function zeichneErgebnisDesAuszugs({ stand, vorschlaege }) {
  const offene = nichtZugeordnete(zustand.daten, zustand.monat).ohneVorschlag;
  return el('section', { klasse: 'karte stapel' },
    el('h2', {}, 'Kontoauszug gespeichert'),
    ...zeichneSummen(stand),
    leer('Die heruntergeladene Datei brauchst du nicht mehr, bitte lösche sie. Unter «Mehr» lässt '
      + 'sich der Auszug als Ganzes zurücknehmen.'),
    ...(vorschlaege.length ? [
      el('h3', {}, 'Kommt jeden Monat vor'),
      ...vorschlaege.map((v) => el('p', {}, `${v.empfaenger}, ${formatBetrag(v.betrag)}`)),
      leer('Im Assistenten bestätigst du einmal, dass es immer wieder kommt.'),
    ] : []),
    el('div', { klasse: 'knoepfe' },
      offene.length && (ueberAbo || zustand.kiEin) ? knopf('KI-Vorschläge holen', () => {
        geheZu({ ansicht: 'assistent', ergebnis: null });
        frageKiZuordnung(offene);
      }, 'haupt') : null,
      vorschlaege.length ? knopf('Zum Assistenten', () => geheZu({ ansicht: 'assistent', ergebnis: null })) : null,
      knopf('Schliessen', () => waehle({ ergebnis: null }))));
}

// Ändert eine gelernte Regel. Was bisher nach ihr zugeordnet war, wechselt mit.
function bearbeiteRegel({ id, haendler, kategorie }) {
  const bisher = kategorienJetzt().gueltig(kategorie);
  const pruefung = pruefeUmordnen(zustand.daten, id, bisher);
  const feld = kategorieAuswahl(kategorienJetzt().alle, bisher);
  zeigeDialog({
    titel: `Regel ${istKettenregel(id) ? 'alle ' : ''}${haendler} ändern`,
    inhalt: [
      beschriftet('Kategorie', feld),
      el('p', {}, `${anzahlText(pruefung.anzahl, 'Buchung', 'Buchungen')} aus ${kategorieName(bisher)} und `
        + 'Sonstiges wechseln mit. Anders zugeordnete bleiben.'),
      ...namenTexte(pruefung).map(leer),
      ...(pruefung.sperrtAuszug ? [leer(AUSZUG_GESPERRT)] : []),
    ],
    beiOk: async () => {
      if (feld.value !== bisher) await aendere((daten, werk) => ordneZu(daten, id, feld.value, werk, bisher));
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
        el('span', {}, `${istKettenregel(z.id) ? 'alle ' : ''}${z.haendler} `
          + `(${z.art === 'einnahme' ? 'Einnahme' : 'Ausgabe'}): ${kategorieName(z.kategorie)}`),
        el('span', { klasse: 'knoepfe' },
          knopf('Ändern', () => bearbeiteRegel(z)),
          knopf('Löschen', () => versuche(() => aendere((daten, werk) => loescheZuordnung(daten, z.id, werk)))))))),
  ].filter(Boolean);
}

// ---------- Mehr ----------

// Ohne «id» entsteht eine neue Kategorie.
function bearbeiteKategorie(id) {
  const name = eingabe({ type: 'text', maxLength: 40, value: id ? kategorieName(id) : '' });
  zeigeDialog({
    titel: id ? 'Kategorie umbenennen' : 'Neue Kategorie',
    inhalt: [beschriftet('Name', name)],
    beiOk: async () => { await aendere((daten, werk) => speichereKategorie(daten, name.value, id, werk)); },
  });
}

function frageKategorieLoeschen(id) {
  const zahl = zaehleKategorie(zustand.daten, id);
  const ziel = kategorieAuswahl(kategorienJetzt().ausgaben.filter((k) => k !== id), 'Sonstiges');
  zeigeDialog({
    titel: `Kategorie ${kategorieName(id)} löschen?`,
    inhalt: [
      el('p', {}, `${anzahlText(zahl.buchungen, 'Buchung', 'Buchungen')}, `
        + `${anzahlText(zahl.rechnungen, 'Rechnung', 'Rechnungen')} und `
        + `${anzahlText(zahl.zuordnungen, 'gelernte Zuordnung', 'gelernte Zuordnungen')} wechseln in die `
        + `Zielkategorie. ${anzahlText(zahl.budgets, 'Budget', 'Budgets')} dieser Kategorie werden entfernt.`),
      beschriftet('Zielkategorie', ziel),
    ],
    ok: 'Löschen',
    gefahr: true,
    beiOk: async () => { await aendere((daten, werk) => loescheKategorie(daten, id, ziel.value, werk)); },
  });
}

function zeichneKategorien() {
  return el('section', { klasse: 'karte stapel' },
    el('h2', {}, 'Kategorien'),
    el('div', { klasse: 'knoepfe' }, knopf('Neue Kategorie', () => bearbeiteKategorie(null))),
    el('details', {},
      el('summary', {}, 'Umbenennen oder löschen'),
      ...kategorienJetzt().alle.filter((id) => !FESTE_KATEGORIEN.includes(id)).map((id) => el('div', { klasse: 'eintrag' },
        el('p', { klasse: 'name' }, kategorieName(id)),
        el('div', { klasse: 'knoepfe' },
          knopf('Umbenennen', () => bearbeiteKategorie(id)),
          knopf('Löschen', () => frageKategorieLoeschen(id)))))));
}

function zeichneVorlaufzeit() {
  const tage = auswahl(Array.from({ length: VORLAUF_HOECHSTENS + 1 }, (_, i) => (
    [String(i), i === 0 ? 'Am Tag der Fälligkeit' : `${anzahlText(i, 'Tag', 'Tage')} vorher`]
  )), String(vorlaufzeit(zustand.daten)));
  tage.addEventListener('change', () => versuche(() => aendere((daten, werk) => (
    setzeVorlaufzeit(daten, Number(tage.value), werk)))));
  return el('section', { klasse: 'karte stapel' },
    el('h2', {}, 'Erinnern'),
    beschriftet('Vorlaufzeit', tage, 'Ab dann steht eine offene Rechnung zuoberst in der Übersicht. Gilt auch '
      + 'für neue Kalendereinträge und auf allen Geräten.'));
}

function zeichneMehr() {
  const { farbe } = zustand.daten.einstellungen;
  const letzte = letzteSicherung(zustand.daten);
  const ohneAbgleich = 'Ohne Abgleich werden Änderungen nur in diesem Browser gespeichert. Werden die '
    + `Browserdaten gelöscht, hilft dafür nur eine Sicherung. ${zustand.basis
      ? 'Der verschlüsselte Stand vom letzten Abgleich bleibt bei GitHub, bis du ihn dort löschst. ' : ''}`;
  return [
    el('h1', {}, 'Mehr'),
    el('div', { klasse: 'spalten' },
      zeichneKategorien(),
      el('section', { klasse: 'karte stapel' },
        el('h2', {}, 'Sicherung'),
        el('p', { klasse: letzte ? '' : 'warnung' }, letzte
          ? `Letzte Sicherung heruntergeladen am ${formatDatum(letzte)}.`
          : 'Noch keine Sicherung heruntergeladen.'),
        leer(`${zustand.zugang ? '' : ohneAbgleich}Eine neue Sicherung wird mit deinem jetzigen `
          + 'Passwort verschlüsselt. Ältere öffnen sich mit dem Passwort, das beim Herunterladen galt.'),
        el('div', { klasse: 'knoepfe' },
          knopf('Sicherung herunterladen', () => versuche(ladeSicherungHerunter), 'haupt'),
          knopf('Sicherung einlesen', zeigeEinlesen))),
      el('section', { klasse: 'karte stapel' },
        el('h2', {}, 'Buchungen als Tabelle'),
        leer('Für Excel oder Numbers, zum Beispiel für die Steuern. Als Sicherung taugt die Tabelle nicht.'),
        el('div', { klasse: 'knoepfe' }, knopf('Tabelle herunterladen', frageTabelle))),
      el('section', { klasse: 'karte stapel' }, ...zeichneAbgleich()),
      el('section', { klasse: 'karte stapel' }, ...zeichneAuszugVerwaltung()),
      zeichneVorlaufzeit(),
      zeichneKiEinstellung(),
      zeichneGmailEinstellung(),
      el('section', { klasse: 'karte stapel' },
        el('h2', {}, 'Darstellung'),
        umschalter('Darstellung', [['auto', 'Automatisch'], ['hell', 'Hell'], ['dunkel', 'Dunkel']],
          farbe, (wert) => versuche(() => aendere((daten, werk) => {
            Object.assign(daten.einstellungen, { farbe: wert, geaendert: werk.zeit });
          }))),
        el('h2', {}, 'Sperren'),
        leer('Zahlzeit sperrt sich nach 5 Minuten ohne Eingabe selbst.'),
        el('div', { klasse: 'knoepfe' }, knopf('Jetzt sperren', sperre)),
        el('h2', {}, 'Version'),
        leer(`Du benutzt die Fassung ${FASSUNG}.`),
        el('div', { klasse: 'knoepfe' }, AM_COMPUTER
          ? knopf('Zahlzeit neu laden', () => window.location.reload())
          : knopf('Nach neuer Version suchen', () => versuche(sucheNeueVersion))))),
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
  const setzeDatum = (daten, werk) => merkeSicherung(daten, tag, werk);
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

function frageTabelle() {
  const jahre = jahreMitBuchungen(zustand.daten);
  if (!jahre.length) {
    melde('Es gibt noch keine Buchungen.');
    return;
  }
  const jahr = auswahl([...jahre.map((j) => [j, j]), ['', 'Alle Jahre']], jahre[0]);
  zeigeDialog({
    titel: 'Buchungen als Tabelle',
    ok: 'Herunterladen',
    inhalt: [
      beschriftet('Jahr', jahr),
      el('p', { klasse: 'warnung' }, 'Diese Datei ist nicht verschlüsselt. Wer sie öffnet, sieht alle Buchungen darin.'),
    ],
    beiOk: async () => {
      const name = `Zahlzeit-Buchungen-${jahr.value || 'alle'}.csv`;
      const text = buchungenAlsTabelle(zustand.daten, jahr.value);
      if (await gibWeiter(new File([text], name, { type: 'text/csv' }))) melde('Die Tabelle wird heruntergeladen.');
    },
  });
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

let anmeldung = null;

async function sucheNeueVersion() {
  if (!anmeldung) throw new EingabeFehler('Das geht hier nicht. Bitte Zahlzeit ganz schliessen und neu öffnen.');
  try {
    await anmeldung.update();
  } catch {
    throw new EingabeFehler('Keine Verbindung oder die neue Version ist noch nicht vollständig. Bitte später nochmals.');
  }
  melde(anmeldung.installing || anmeldung.waiting
    ? 'Eine neue Version wird geladen. Gleich erscheint oben «Neu laden».' : 'Du hast die neuste Version.');
}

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
  anmeldung = await helfer.register('sw.js', { updateViaCache: 'none' });
  biete(anmeldung.waiting);
  const beobachte = () => {
    const neuer = anmeldung.installing;
    neuer?.addEventListener('statechange', () => { if (neuer.state === 'installed') biete(neuer); });
  };
  beobachte();
  anmeldung.addEventListener('updatefound', beobachte);
}

// Zurück in der App oder wieder mit Internet: abgleichen, wenn nicht gesperrt.
function kehreZurueck() {
  pruefeZeit();
  // Das iPhone lässt die App oft tagelang offen, darum auch hier nach einer neuen Version sehen.
  if (document.visibilityState === 'visible') anmeldung?.update().catch(() => {});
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
// Netz, auf Wunsch auch mit einer festen Uhr. In der laufenden App geht das nicht. Ergibt die
// Funktion zum Sperren.
export function richtePruefungEin(testSpeicher, testNetz, testUhr = ECHTE_UHR, testAbo = false) {
  if (gestartet) throw new Error('Die App läuft schon.');
  uhr = testUhr;
  speicher = testSpeicher;
  netz = testNetz;
  ueberAbo = testAbo;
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
