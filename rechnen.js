// Zahlzeit-Fassung 12
// Rechenregeln von Zahlzeit.
// Greift nicht auf die Seite oder die Uhr zu: «heute», Zeitpunkt und neue IDs werden übergeben.
// Beträge sind ganze Rappen, Kalenderdaten Texte wie 2027-01-31, Monate Texte wie 2027-01.
//
// Funktionen, die etwas ändern, bearbeiten die übergebenen Daten direkt. Die Anzeige gibt
// ihnen darum eine Kopie. «werk» enthält { zeit, neueId }.

export const DATENVERSION = 5;
// Zeitpunkt vor jeder Änderung.
export const ANFANG = '1970-01-01T00:00:00.000Z';
// Alle Listen des Datenbestands. «zuordnungen» sind gelernte Regeln je Händler oder Kette,
// «auszuege» die eingelesenen Kontoauszüge. «kategorien» enthält nur eigene, umbenannte und
// gelöschte Kategorien, «bestaetigungen» die Antworten zu Wiederkehrendem und Rechnungsreihen.
// «vorgaben» sind Einstellungen, die auf allen Geräten gelten, zurzeit nur die Vorlaufzeit.
// «vorschlaege» sind noch nicht bestätigte Kategorien der KI, die Kennung ist jene der Regel.
// «mails» merkt sich zu Mails aus Gmail nur eine unlesbare Kennung und den Zustand.
// «merker» sind das Sparziel und das Datum der letzten Sicherung, gleich auf allen Geräten.
export const LISTEN = [
  'rechnungen', 'buchungen', 'budgets', 'zuordnungen', 'auszuege', 'kategorien', 'bestaetigungen',
  'vorgaben', 'mails', 'vorschlaege', 'merker',
];
const MAILZUSTAENDE = ['uebernommen', 'ausgeblendet'];
const VORLAUF = 'vorlauf';
const SPARZIEL = 'sparziel';
const SICHERUNG = 'sicherung';
const SICHERUNG_GILT_TAGE = 30;
const VORLAUF_ZU_BEGINN = 3;
export const VORLAUF_HOECHSTENS = 14;
// So beginnt die Kennung einer Buchung aus dem Kontoauszug, danach folgt die ZKB-Referenz.
export const AUS_AUSZUG = 'zkb/';

// Mitgelieferte Kategorien. Der Name hier ist zugleich ihre Kennung und bleibt es beim Umbenennen.
export const KATEGORIEN = [
  'Wohnen', 'Lebensmittel', 'Mobilität', 'Tanken', 'Essen gehen', 'Shopping', 'Gesundheit',
  'Versicherungen', 'Freizeit', 'Telefon & Internet', 'Steuern', 'Spenden', 'Bargeld', 'Einkommen',
  'Umbuchungen', 'Sonstiges',
];
export const UMBUCHUNG = 'Umbuchungen';
export const OHNE_ZUORDNUNG = 'Sonstiges';
// Lassen sich weder umbenennen noch löschen.
export const FESTE_KATEGORIEN = ['Einkommen', UMBUCHUNG, OHNE_ZUORDNUNG];
const EIGENE = 'eigen/';
const KATEGORIENAME_HOECHSTENS = 40;
// Für Rechnungen und Budgets: ohne die Kategorien, die keine Ausgaben sind.
const istAusgabekategorie = (id) => id !== 'Einkommen' && id !== UMBUCHUNG;
export const AUSGABEKATEGORIEN = KATEGORIEN.filter(istAusgabekategorie);

export const WIEDERHOLUNGEN = {
  keine: 'Keine',
  monatlich: 'Monatlich',
  vierteljaehrlich: 'Vierteljährlich',
  jaehrlich: 'Jährlich',
};
const ABSTAND_MONATE = { monatlich: 1, vierteljaehrlich: 3, jaehrlich: 12 };

const FARBEN = ['auto', 'hell', 'dunkel'];
const HOECHSTBETRAG = 99999999999;
const MONATSNAMEN = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August',
  'September', 'Oktober', 'November', 'Dezember',
];

// Fehler mit einer Meldung, die dem Benutzer so gezeigt werden darf.
export class EingabeFehler extends Error {}

// ---------- Beträge ----------

export function leseBetrag(text, nullErlaubt = false) {
  const roh = String(text).trim();
  if (roh === '') throw new EingabeFehler('Bitte einen Betrag eingeben.');
  if (/^[-−–]/.test(roh)) throw new EingabeFehler('Bitte einen Betrag ohne Minus eingeben.');
  const treffer = /^(\d+|\d{1,3}(?:['’]\d{3})+)(?:\.(\d{1,2}))?$/.exec(roh);
  if (!treffer) {
    throw new EingabeFehler('Betrag nicht verstanden. Bitte so eingeben: 1234.50 oder 1’234.50.');
  }
  const franken = Number(treffer[1].replace(/['’]/g, ''));
  const rappen = franken * 100 + Number((treffer[2] ?? '').padEnd(2, '0'));
  if (rappen > HOECHSTBETRAG) throw new EingabeFehler('Dieser Betrag ist zu gross.');
  if (rappen === 0 && !nullErlaubt) throw new EingabeFehler('Der Betrag muss grösser als null sein.');
  return rappen;
}

function zahlText(rappen, trenner) {
  const positiv = Math.abs(rappen);
  const franken = String(Math.floor(positiv / 100)).replace(/\B(?=(\d{3})+$)/g, trenner);
  return `${franken}.${String(positiv % 100).padStart(2, '0')}`;
}

export function formatBetrag(rappen) {
  return `CHF ${rappen < 0 ? '−' : ''}${zahlText(rappen, '’')}`;
}

export function betragFuerEingabe(rappen) {
  return zahlText(rappen, '');
}

export function formatAnteil(betrag, summe) {
  if (summe === 0) return '0 %';
  return `${Math.round((betrag * 1000) / summe) / 10} %`;
}

// ---------- Kalender ----------

const zwei = (zahl) => String(zahl).padStart(2, '0');

function tageImMonat(jahr, monat) {
  return new Date(Date.UTC(jahr, monat, 0)).getUTCDate();
}

export function istDatum(text) {
  const treffer = /^(2[01]\d\d)-(\d\d)-(\d\d)$/.exec(text);
  if (!treffer) return false;
  const [jahr, monat, tag] = treffer.slice(1).map(Number);
  return monat >= 1 && monat <= 12 && tag >= 1 && tag <= tageImMonat(jahr, monat);
}

export function istMonat(text) {
  return istDatum(`${text}-01`);
}

export function plusTage(datum, tage) {
  const [jahr, monat, tag] = datum.split('-').map(Number);
  return new Date(Date.UTC(jahr, monat - 1, tag + tage)).toISOString().slice(0, 10);
}

export function plusMonate(monat, anzahl) {
  const [jahr, nummer] = monat.split('-').map(Number);
  const gesamt = jahr * 12 + nummer - 1 + anzahl;
  return `${Math.floor(gesamt / 12)}-${zwei((gesamt % 12) + 1)}`;
}

export function monatVon(datum) {
  return datum.slice(0, 7);
}

export function formatDatum(datum) {
  const [jahr, monat, tag] = datum.split('-');
  return `${tag}.${monat}.${jahr}`;
}

export function formatMonat(monat) {
  const [jahr, nummer] = monat.split('-');
  return `${MONATSNAMEN[Number(nummer) - 1]} ${jahr}`;
}

// Fälligkeit Nummer «nummer» einer Reihe. Gerechnet wird immer ab dem Startdatum,
// darum folgt auf den 28. Februar wieder der 31. März.
export function faelligkeit(start, wiederholung, nummer) {
  const monat = plusMonate(monatVon(start), ABSTAND_MONATE[wiederholung] * nummer);
  const [jahr, monatsnummer] = monat.split('-').map(Number);
  const tag = Math.min(Number(start.slice(8)), tageImMonat(jahr, monatsnummer));
  return `${monat}-${zwei(tag)}`;
}

function istZeitpunkt(text) {
  return /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(text) && !Number.isNaN(Date.parse(text));
}

// Jede Änderung ist später als die vorherige, auch wenn die Uhr dieses Geräts nachgeht.
export function zeitNach(vorher, zeit) {
  return zeit > vorher ? zeit : new Date(Date.parse(vorher) + 1).toISOString();
}

// Zeitpunkt der letzten Änderung in allen genannten Beständen.
export function neusterZeitpunkt(...bestaende) {
  return bestaende
    .flatMap((d) => [d.ersetztAm ?? ANFANG, ...LISTEN.flatMap((art) => d[art].map((s) => s.geaendert))])
    .reduce((a, b) => (a > b ? a : b), ANFANG);
}

// ---------- Datenbestand ----------

// «ersetztAm»: Seit wann eine eingelesene Sicherung für alle Geräte gilt, sonst null.
export function leereDaten(zeit) {
  return {
    version: DATENVERSION,
    ersetztAm: null,
    einstellungen: { geaendert: zeit, farbe: 'auto', letzteSicherung: null },
    rechnungen: [],
    buchungen: [],
    budgets: [],
    zuordnungen: [],
    auszuege: [],
    kategorien: [],
    bestaetigungen: [],
    vorgaben: [],
    mails: [],
    vorschlaege: [],
    merker: [],
  };
}

export function aktive(liste) {
  return liste.filter((satz) => !satz.geloescht);
}

export function finde(liste, id) {
  const satz = liste.find((s) => s.id === id && !s.geloescht);
  if (!satz) throw new EingabeFehler('Dieser Eintrag ist nicht mehr vorhanden.');
  return satz;
}

// Eine feste «id» darf einem gelöschten Eintrag gehören, er wird dann ersetzt.
export function hinzufuegen(liste, felder, werk, id = werk.neueId()) {
  const stelle = liste.findIndex((s) => s.id === id);
  const geaendert = stelle < 0 ? werk.zeit : zeitNach(liste[stelle].geaendert, werk.zeit);
  const satz = { id, geaendert, geloescht: false, ...felder };
  if (stelle < 0) liste.push(satz);
  else liste[stelle] = satz;
  return satz;
}

// Feste Kennungen: Bezahlen zwei Geräte dieselbe Rechnung, entstehen dieselben Einträge.
// Ist die gewünschte schon belegt, kommt eine Nummer dazu.
function freieKennung(liste, wunsch) {
  const belegt = (id) => liste.some((s) => (s.id === id && !s.geloescht) || s.folgeId === id);
  let id = wunsch;
  for (let nummer = 2; belegt(id); nummer += 1) id = `${wunsch}/${nummer}`;
  return id;
}

// Der vordere Teil der Kennung ist bei allen Folgerechnungen einer Rechnung gleich.
export function reihenKennung(id) {
  return id.split('/')[0];
}

// Der Inhalt verschwindet, nur das Löschkennzeichen bleibt.
export function entfernen(liste, id, werk) {
  if (liste.some((s) => s.id === id)) kennzeichne(liste, id, {}, werk);
}

// Setzt ein Löschkennzeichen, auch für einen Eintrag, den es noch nicht gibt. Bei Buchungen aus
// dem Kontoauszug sind diese Felder möglich:
// «statt»: Die Zahlung steht schon in der Buchung mit dieser Kennung.
// «freigegeben»: Beim nächsten Einlesen gilt die Zahlung wieder als neu.
// «auszug»: Kennung des Auszugs, mit dem das Kennzeichen entstand.
export function kennzeichne(liste, id, felder, werk) {
  Object.assign(hinzufuegen(liste, felder, werk, id), { geloescht: true });
}

// Mehr Monate haben die erlaubten 200 Jahre nicht.
const FAELLIGKEITEN_HOECHSTENS = 2400;

// Rechnet einen Bestand der Version 1 um. Dort stand in «uebersprungen» nur, wie viele
// Fälligkeiten nach einer Rechnung gelöscht sind, neu stehen ihre Nummern da.
// Passt etwas nicht, bleibt die alte Version stehen und «pruefeDaten» lehnt ab.
function hebeAufZwei(daten) {
  const listen = [daten.rechnungen, daten.buchungen, daten.budgets];
  if (!listen.every((liste) => Array.isArray(liste) && liste.every((s) => s && typeof s === 'object'))) return;
  for (const satz of listen.flat()) {
    if (typeof satz.geaendert === 'string' && !istZeitpunkt(satz.geaendert)) satz.geaendert = ANFANG;
  }
  for (const rechnung of daten.rechnungen) {
    if (rechnung.geloescht === true) continue;
    const anzahl = rechnung.uebersprungen ?? 0;
    if (!Number.isInteger(anzahl) || anzahl < 0 || anzahl > FAELLIGKEITEN_HOECHSTENS) return;
    rechnung.geloeschteNummern = Array.from({ length: anzahl }, (_, i) => rechnung.nummer + 1 + i);
    delete rechnung.uebersprungen;
  }
  Object.assign(daten, { version: 2, ersetztAm: null });
}

// Rechnet ältere Bestände schrittweise um. Version 2 kannte noch keinen Kontoauszug, Version 3
// weder eigene Kategorien noch Bestätigungen, Version 4 weder Vorlaufzeit noch IBAN und Referenz.
// «mails» kam zur Version 5 dazu, bevor sie in Betrieb ging, und darf darum fehlen.
// «vorschlaege» darf auch fehlen: Eine ältere Fassung verliert höchstens unbestätigte Vorschläge.
// Dasselbe gilt für «merker».
// Buchungen, Rechnungen und ihre Zeitpunkte bleiben, wie sie sind.
export function hebeAn(daten) {
  if (daten?.version === 1) hebeAufZwei(daten);
  if (daten?.version === 2) Object.assign(daten, { version: 3, zuordnungen: [], auszuege: [] });
  if (daten?.version === 3) Object.assign(daten, { version: 4, kategorien: [], bestaetigungen: [] });
  if (daten?.version === 4) Object.assign(daten, { version: 5, vorgaben: [] });
  if (daten?.version === 5) {
    daten.mails ??= [];
    daten.vorschlaege ??= [];
    daten.merker ??= [];
  }
  return daten;
}

// Prüft einen gelesenen Datenbestand, bevor er angezeigt wird oder etwas ersetzt.
// Ein Bestand einer älteren Version wird dabei umgerechnet.
export function pruefeDaten(daten) {
  hebeAn(daten);
  const text = (wert) => typeof wert === 'string';
  const betrag = (wert) => Number.isSafeInteger(wert) && wert >= 0 && wert <= HOECHSTBETRAG;
  // Wie bei der Eingabe: Name nicht leer, Betrag grösser als null. Nur ein Budget darf null sein.
  const name = (wert) => text(wert) && wert.trim() !== '';
  const zahlung = (wert) => betrag(wert) && wert > 0;
  const verweis = (wert) => wert === null || text(wert);
  const datum = (wert) => text(wert) && istDatum(wert);
  // Eine eigene Kategorie darf fehlen oder gelöscht sein, dann zählt sie als «Sonstiges».
  const kategorie = (wert) => KATEGORIEN.includes(wert) || (text(wert) && wert.startsWith(EIGENE));
  const ausgabekategorie = (wert) => kategorie(wert) && istAusgabekategorie(wert);
  const liste =(saetze, pruefung) => Array.isArray(saetze) && saetze.every((s) => (
    s && text(s.id) && text(s.geaendert) && istZeitpunkt(s.geaendert)
    && [s.statt, s.auszug].every((wert) => wert === undefined || text(wert))
    && (s.freigegeben === undefined || typeof s.freigegeben === 'boolean')
    && (s.geloescht === true || (s.geloescht === false && pruefung(s)))
  ));

  if (daten && Number.isInteger(daten.version) && daten.version > DATENVERSION) {
    throw new EingabeFehler('Diese Daten stammen aus einer neueren Version von Zahlzeit.');
  }
  const einstellungen = daten?.einstellungen;
  const gut = daten?.version === DATENVERSION
    && (daten.ersetztAm === null || (text(daten.ersetztAm) && istZeitpunkt(daten.ersetztAm)))
    && einstellungen && FARBEN.includes(einstellungen.farbe)
    && (einstellungen.letzteSicherung === null || datum(einstellungen.letzteSicherung))
    && liste(daten.rechnungen, (r) => (
      name(r.empfaenger) && zahlung(r.betrag) && datum(r.faellig) && datum(r.start)
      && ausgabekategorie(r.kategorie) && text(r.notiz)
      && Object.hasOwn(WIEDERHOLUNGEN, r.wiederholung)
      && Number.isInteger(r.nummer) && r.nummer >= 0
      && r.uebersprungen === undefined && Array.isArray(r.geloeschteNummern)
      && r.geloeschteNummern.every((n) => (
        Number.isInteger(n) && n >= 0 && n <= 2 * FAELLIGKEITEN_HOECHSTENS
      ))
      && (r.unberuehrt === undefined || typeof r.unberuehrt === 'boolean')
      && (r.bezahltAm === null || datum(r.bezahltAm))
      && verweis(r.buchungId) && verweis(r.folgeId) && typeof r.bearbeitet === 'boolean'
      && [r.iban, r.referenz].every((wert) => (
        wert === undefined || (name(wert) && wert.length <= KONTOANGABE_HOECHSTENS)
      ))
    ))
    && liste(daten.buchungen, (b) => (
      ['einnahme', 'ausgabe'].includes(b.art) && name(b.haendler) && zahlung(b.betrag)
      && datum(b.datum) && kategorie(b.kategorie) && text(b.notiz)
      && verweis(b.rechnungId) && (b.person === undefined || typeof b.person === 'boolean')
    ))
    && liste(daten.budgets, (b) => (
      text(b.monat) && istMonat(b.monat) && ausgabekategorie(b.kategorie)
      && betrag(b.betrag)
    ))
    && liste(daten.zuordnungen, (z) => (
      ['einnahme', 'ausgabe'].includes(z.art) && name(z.haendler) && kategorie(z.kategorie)
    ))
    && liste(daten.kategorien, (k) => name(k.name) && k.name.length <= KATEGORIENAME_HOECHSTENS)
    && daten.kategorien.every((k) => kategorie(k.id) && !FESTE_KATEGORIEN.includes(k.id))
    && liste(daten.bestaetigungen, (b) => name(b.haendler) && (b.art === 'reihe' || (
      b.art === 'abo' && ['stimmt', 'nicht', 'beendet'].includes(b.zustand)
      && Object.hasOwn(ABSTAND_MONATE, b.wiederholung) && zahlung(b.betrag) && datum(b.datum)
      && (b.weiterAb === null || datum(b.weiterAb))
    )))
    && liste(daten.vorgaben, (v) => v.id === VORLAUF && istVorlaufzeit(v.tage))
    && liste(daten.mails, (m) => /^[0-9a-f]{64}$/.test(m.id) && MAILZUSTAENDE.includes(m.zustand))
    && liste(daten.vorschlaege, (v) => ausgabekategorie(v.kategorie))
    && liste(daten.merker, (m) => (
      (m.id === SPARZIEL && zahlung(m.betrag)) || (m.id === SICHERUNG && datum(m.datum))
    ))
    && liste(daten.auszuege, (a) => (
      datum(a.von) && datum(a.bis) && Number.isInteger(a.anzahl) && a.anzahl >= 0
      && [a.rechnungen, a.wieder].every((ids) => Array.isArray(ids) && ids.every(text))
      && Array.isArray(a.gelernt) && a.gelernt.every((g) => (
        g && text(g.id) && (g.vorher === null || kategorie(g.vorher))
      ))
      && (a.umgeordnet === undefined || (Array.isArray(a.umgeordnet)
        && a.umgeordnet.every((u) => u && text(u.id) && kategorie(u.vorher))))
      && (a.bestaetigt === undefined || (Array.isArray(a.bestaetigt) && a.bestaetigt.every(text)))
    ));
  if (!gut) throw new EingabeFehler('Der Inhalt ist kein gültiger Datenbestand von Zahlzeit.');
  if (!verknuepfungenStimmen(daten)) {
    throw new EingabeFehler('Die Einträge passen nicht zusammen, zum Beispiel eine bezahlte Rechnung ohne Ausgabe.');
  }
  if (hoechsteSumme(daten) > Number.MAX_SAFE_INTEGER) {
    throw new EingabeFehler('Die Beträge sind zusammen zu gross, um genau zu rechnen.');
  }
  return daten;
}

const verschieden = (werte) => new Set(werte).size === werte.length;

function verknuepfungenStimmen(daten) {
  const rechnungen = new Map(daten.rechnungen.map((r) => [r.id, r]));
  const buchungen = new Map(daten.buchungen.map((b) => [b.id, b]));
  const vorhandene = aktive(daten.rechnungen);
  const budgets = aktive(daten.budgets);
  return LISTEN.every((art) => verschieden(daten[art].map((s) => s.id)))
    && verschieden(budgets.map((b) => `${b.monat} ${b.kategorie}`))
    && verschieden(vorhandene.map((r) => r.folgeId).filter((id) => id !== null))
    && vorhandene.every((r) => {
      const erwartet = r.wiederholung === 'keine'
        ? r.start : faelligkeit(r.start, r.wiederholung, r.nummer);
      if (r.faellig !== erwartet) return false;
      if (r.bezahltAm === null) return r.buchungId === null && r.folgeId === null;
      const b = buchungen.get(r.buchungId);
      // Die Folgerechnung darf gelöscht sein, ihr Löschkennzeichen bleibt aber stehen.
      return b && !b.geloescht && b.rechnungId === r.id && b.art === 'ausgabe'
        && b.betrag === r.betrag && b.datum === r.bezahltAm && b.kategorie === r.kategorie
        && b.haendler === r.empfaenger
        && (r.folgeId === null || (r.folgeId !== r.id && rechnungen.has(r.folgeId)));
    })
    && aktive(daten.buchungen).every((b) => (
      b.rechnungId === null || rechnungen.get(b.rechnungId)?.buchungId === b.id
    ));
}

// Grösser kann keine Summe der App werden. Eine offene wiederkehrende Rechnung erscheint
// in der Vorschau höchstens einmal je Monat der erlaubten 200 Jahre.
function hoechsteSumme(daten) {
  const vielfaches = (satz) => (
    satz.wiederholung && satz.wiederholung !== 'keine' && !satz.bezahltAm ? 2400 : 1
  );
  return [...daten.rechnungen, ...daten.buchungen, ...daten.budgets]
    .filter((satz) => !satz.geloescht)
    .reduce((bisher, satz) => bisher + satz.betrag * vielfaches(satz), 0);
}

// ---------- Eingaben prüfen ----------

function lesePflichttext(text, meldung) {
  const wert = text.trim();
  if (wert === '') throw new EingabeFehler(meldung);
  return wert;
}

function leseDatum(text, meldung) {
  if (!istDatum(text)) throw new EingabeFehler(meldung);
  return text;
}

function leseAuswahl(wert, erlaubt, meldung) {
  if (!erlaubt.includes(wert)) throw new EingabeFehler(meldung);
  return wert;
}

// ---------- Kategorien ----------

// Liest die Kategorien des Bestands. «gueltig(id)» ergibt die Kennung, unter der ein Eintrag zählt:
// Zusammengelegte zeigen mit «statt» auf die behaltene, gelöschte zählen als «Sonstiges».
// «alle» und «ausgaben» sind die wählbaren Kennungen in der Reihenfolge der Anzeige.
export function kategorienVon({ kategorien }) {
  const saetze = new Map(kategorien.map((k) => [k.id, k]));
  const gueltige = new Map();
  const folge = (id) => {
    let stelle = id;
    for (let schritt = 0; schritt <= saetze.size; schritt += 1) {
      const satz = saetze.get(stelle);
      if (!satz) return KATEGORIEN.includes(stelle) ? stelle : OHNE_ZUORDNUNG;
      if (!satz.geloescht) return stelle;
      if (!satz.statt) return OHNE_ZUORDNUNG;
      stelle = satz.statt;
    }
    return OHNE_ZUORDNUNG;
  };
  const gueltig = (id) => {
    if (!gueltige.has(id)) gueltige.set(id, folge(id));
    return gueltige.get(id);
  };
  const name = (id) => saetze.get(gueltig(id))?.name ?? gueltig(id);
  const eigene = aktive(kategorien).filter((k) => !KATEGORIEN.includes(k.id))
    .sort((a, b) => a.name.localeCompare(b.name)).map((k) => k.id);
  const alle = [
    ...KATEGORIEN.filter((k) => !FESTE_KATEGORIEN.includes(k)), ...eigene, ...FESTE_KATEGORIEN,
  ].filter((id) => gueltig(id) === id);
  return { gueltig, name, alle, ausgaben: alle.filter(istAusgabekategorie) };
}

// So werden Namen verglichen: ohne Gross und Klein.
export const vergleichsname = (name) => name.normalize('NFC').trim().toLowerCase();

// Ohne «id» entsteht eine neue Kategorie, sonst ändert sich nur der Name. Ergibt die Kennung.
// Sie entsteht aus dem Namen: Legen zwei Geräte dieselbe an, ist es dieselbe Kategorie.
export function speichereKategorie(daten, text, id, werk) {
  const kat = kategorienVon(daten);
  const name = lesePflichttext(text, 'Bitte einen Namen für die Kategorie eingeben.').replace(/\s+/g, ' ');
  if (name.length > KATEGORIENAME_HOECHSTENS) {
    throw new EingabeFehler(`Der Name darf höchstens ${KATEGORIENAME_HOECHSTENS} Zeichen haben.`);
  }
  if (id && (FESTE_KATEGORIEN.includes(id) || !kat.alle.includes(id))) {
    throw new EingabeFehler('Diese Kategorie lässt sich nicht umbenennen.');
  }
  const gleiche = kat.alle.find((k) => k !== id && vergleichsname(kat.name(k)) === vergleichsname(name));
  if (gleiche) throw new EingabeFehler(`Die Kategorie «${kat.name(gleiche)}» gibt es schon.`);
  if (id) return hinzufuegen(daten.kategorien, { name }, werk, id).id;
  // Eine zusammengelegte Kennung bleibt vergeben, sonst trennten sich ihre Buchungen wieder.
  const belegt = (wunsch) => daten.kategorien.some((k) => k.id === wunsch && (!k.geloescht || k.statt));
  const wunsch = EIGENE + vergleichsname(name);
  let kennung = wunsch;
  for (let nummer = 2; belegt(kennung); nummer += 1) kennung = `${wunsch}/${nummer}`;
  return hinzufuegen(daten.kategorien, { name }, werk, kennung).id;
}

function eintraegeIn(daten, id) {
  const { gueltig } = kategorienVon(daten);
  const darin = (art) => aktive(daten[art]).filter((s) => gueltig(s.kategorie) === id);
  return {
    buchungen: darin('buchungen'), rechnungen: darin('rechnungen'),
    zuordnungen: darin('zuordnungen'), budgets: darin('budgets'),
  };
}

// Angaben für die Rückfrage vor dem Löschen.
export function zaehleKategorie(daten, id) {
  return Object.fromEntries(Object.entries(eintraegeIn(daten, id)).map(([art, saetze]) => [art, saetze.length]));
}

// Buchungen, Rechnungen und gelernte Regeln wechseln zu «ziel», Budgets der Kategorie fallen weg.
export function loescheKategorie(daten, id, ziel, werk) {
  const { alle, ausgaben } = kategorienVon(daten);
  if (FESTE_KATEGORIEN.includes(id) || !alle.includes(id)) {
    throw new EingabeFehler('Diese Kategorie lässt sich nicht löschen.');
  }
  leseAuswahl(ziel, ausgaben.filter((k) => k !== id), 'Bitte eine Zielkategorie wählen.');
  const { budgets, ...uebrige } = eintraegeIn(daten, id);
  for (const satz of Object.values(uebrige).flat()) {
    Object.assign(satz, { kategorie: ziel, geaendert: zeitNach(satz.geaendert, werk.zeit) });
  }
  for (const budget of budgets) entfernen(daten.budgets, budget.id, werk);
  kennzeichne(daten.kategorien, id, {}, werk);
}

// ---------- Rechnungen ----------

// Höchstens so viele Zeichen haben die IBAN und die Referenz einer Rechnung.
export const KONTOANGABE_HOECHSTENS = 34;

// «eingabe» enthält die Texte aus dem Formular. Ohne «id» entsteht eine neue Rechnung. Nur eine
// eingelesene hat «iban» und «referenz», beim Bearbeiten bleiben sie, wie sie sind.
export function speichereRechnung(daten, eingabe, id, werk) {
  const felder = {
    empfaenger: lesePflichttext(eingabe.empfaenger, 'Bitte einen Empfänger eingeben.'),
    betrag: leseBetrag(eingabe.betrag),
    faellig: leseDatum(eingabe.faellig, 'Bitte eine gültige Fälligkeit eingeben.'),
    kategorie: leseAuswahl(eingabe.kategorie, kategorienVon(daten).ausgaben, 'Bitte eine Kategorie wählen.'),
    notiz: eingabe.notiz.trim(),
    wiederholung: leseAuswahl(
      eingabe.wiederholung, Object.keys(WIEDERHOLUNGEN), 'Bitte eine Wiederholung wählen.',
    ),
  };
  if (!id) {
    return hinzufuegen(daten.rechnungen, {
      ...felder, start: felder.faellig, nummer: 0, geloeschteNummern: [],
      bezahltAm: null, buchungId: null, folgeId: null, bearbeitet: false,
      ...(eingabe.iban && { iban: eingabe.iban }),
      ...(eingabe.referenz && { referenz: eingabe.referenz }),
    }, werk);
  }

  const rechnung = finde(daten.rechnungen, id);
  const neuerRhythmus = felder.faellig !== rechnung.faellig
    || felder.wiederholung !== rechnung.wiederholung;
  if (rechnung.bezahltAm && neuerRhythmus) {
    throw new EingabeFehler(
      'Fälligkeit und Wiederholung lassen sich erst ändern, wenn die Zahlung zurückgenommen ist.',
    );
  }
  Object.assign(rechnung, felder, {
    geaendert: zeitNach(rechnung.geaendert, werk.zeit), bearbeitet: true, unberuehrt: false,
  });
  if (neuerRhythmus) {
    Object.assign(rechnung, { start: felder.faellig, nummer: 0, geloeschteNummern: [] });
  }
  if (rechnung.bezahltAm) {
    const buchung = finde(daten.buchungen, rechnung.buchungId);
    Object.assign(buchung, {
      geaendert: zeitNach(buchung.geaendert, werk.zeit), haendler: felder.empfaenger, betrag: felder.betrag,
      kategorie: felder.kategorie, notiz: felder.notiz,
    });
  }
  return rechnung;
}

// Nummer der nächsten Rechnung einer Reihe. «geloeschteNummern» sind die Fälligkeiten der
// Reihe, die gelöscht sind und nicht wieder entstehen sollen.
function naechsteNummer(rechnung) {
  let nummer = rechnung.nummer + 1;
  while (rechnung.geloeschteNummern.includes(nummer)) nummer += 1;
  return nummer;
}

// Nummern gelten nur bei gleichem Anfang und gleicher Wiederholung.
export function gleicherRhythmus(a, b) {
  return a.start === b.start && a.wiederholung === b.wiederholung;
}

// Was die Folgerechnung über gelöschte Fälligkeiten weiss, geht an die vorherige über.
function geloeschteBeider(rechnung, folge, weitere = []) {
  const nummern = [
    ...rechnung.geloeschteNummern, ...weitere,
    ...(gleicherRhythmus(rechnung, folge) ? folge.geloeschteNummern : []),
  ];
  return [...new Set(nummern)].sort((a, b) => a - b);
}

// Zu einer bezahlten Rechnung gehört ihre Ausgabe, sie verschwindet mit.
// Die vorherige Rechnung der Reihe zeigt danach auf die nächste. Sonst bliebe diese beim
// Zurücknehmen der vorherigen Zahlung stehen und zählte neben der Vorschau doppelt.
// Sie merkt sich auch, dass die gelöschte Fälligkeit nicht mehr gilt.
export function loescheRechnung(daten, id, werk) {
  const rechnung = finde(daten.rechnungen, id);
  const vorherige = aktive(daten.rechnungen).find((r) => r.folgeId === id);
  if (vorherige) {
    const geloeschte = gleicherRhythmus(vorherige, rechnung)
      ? rechnung.nummer : naechsteNummer(vorherige);
    Object.assign(vorherige, {
      geaendert: zeitNach(vorherige.geaendert, werk.zeit), folgeId: rechnung.folgeId,
      geloeschteNummern: geloeschteBeider(vorherige, rechnung, [geloeschte]),
    });
  }
  if (rechnung.buchungId) entfernen(daten.buchungen, rechnung.buchungId, werk);
  entfernen(daten.rechnungen, id, werk);
}

export function bezahleRechnung(daten, id, datum, werk) {
  const rechnung = finde(daten.rechnungen, id);
  if (rechnung.bezahltAm) throw new EingabeFehler('Diese Rechnung ist schon bezahlt.');
  leseDatum(datum, 'Bitte ein gültiges Zahlungsdatum eingeben.');
  const buchung = hinzufuegen(daten.buchungen, {
    art: 'ausgabe', haendler: rechnung.empfaenger, betrag: rechnung.betrag, datum,
    kategorie: rechnung.kategorie, notiz: rechnung.notiz, rechnungId: id,
  }, werk, freieKennung(daten.buchungen, `${id}/ausgabe`));
  Object.assign(rechnung, {
    geaendert: zeitNach(rechnung.geaendert, werk.zeit),
    bezahltAm: datum, buchungId: buchung.id, unberuehrt: false,
  });
  if (rechnung.wiederholung !== 'keine') {
    const {
      empfaenger, betrag, kategorie, notiz, wiederholung, start, geloeschteNummern,
    } = rechnung;
    const nummer = naechsteNummer(rechnung);
    const faellig = faelligkeit(start, wiederholung, nummer);
    // Am Ende des erlaubten Kalenders (Jahr 2199) endet auch die Reihe.
    if (istDatum(faellig)) {
      const folgeId = freieKennung(daten.rechnungen, `${reihenKennung(id)}/${faellig}`);
      rechnung.folgeId = hinzufuegen(daten.rechnungen, {
        empfaenger, betrag, faellig, kategorie, notiz, wiederholung, start, nummer,
        geloeschteNummern: [...geloeschteNummern],
        bezahltAm: null, buchungId: null, folgeId: null, bearbeitet: false,
        // Erstmals entstanden und von niemandem angefasst. Zählt beim Zusammenführen.
        unberuehrt: !daten.rechnungen.some((r) => r.id === folgeId),
        // Die Referenz gilt nur für eine Rechnung, das Konto bleibt meistens gleich.
        ...(rechnung.iban && { iban: rechnung.iban }),
      }, werk, folgeId).id;
    }
  }
  return rechnung;
}

// Zustand der Folgerechnung: keine, offen, bearbeitet, bezahlt oder beendet.
// «beendet» heisst: Sie ist offen und ihre Wiederholung ist zu Ende.
export function folgeZustand(daten, id) {
  const { folgeId } = finde(daten.rechnungen, id);
  const folge = aktive(daten.rechnungen).find((r) => r.id === folgeId);
  if (!folge) return 'keine';
  if (folge.bezahltAm) return 'bezahlt';
  if (folge.wiederholung === 'keine') return 'beendet';
  return folge.bearbeitet ? 'bearbeitet' : 'offen';
}

export function nimmZahlungZurueck(daten, id, werk, bearbeiteteFolgeEntfernen = false) {
  const rechnung = finde(daten.rechnungen, id);
  if (!rechnung.bezahltAm) throw new EingabeFehler('Diese Rechnung ist nicht bezahlt.');
  const folge = folgeZustand(daten, id);
  if (folge === 'bezahlt') {
    throw new EingabeFehler(
      'Die nächste Rechnung dieser Reihe ist schon bezahlt. Bitte zuerst jene Zahlung zurücknehmen.',
    );
  }
  if (folge === 'bearbeitet' && !bearbeiteteFolgeEntfernen) {
    throw new EingabeFehler('Die nächste Rechnung dieser Reihe wurde bearbeitet.');
  }
  if (folge === 'keine' || folge === 'beendet') {
    // Die Reihe ist zu Ende und beginnt nicht wieder. Eine noch offene letzte Rechnung bleibt
    // für sich stehen, weil diese hier sie nicht mehr neu erzeugt.
    Object.assign(rechnung, {
      wiederholung: 'keine', start: rechnung.faellig, nummer: 0, geloeschteNummern: [],
    });
  } else {
    rechnung.geloeschteNummern = geloeschteBeider(
      rechnung, finde(daten.rechnungen, rechnung.folgeId),
    );
    entfernen(daten.rechnungen, rechnung.folgeId, werk);
  }
  entfernen(daten.buchungen, rechnung.buchungId, werk);
  // Kam die Zahlung aus einem Kontoauszug, wird sie beim nächsten Einlesen wieder angeboten.
  for (const { id: zahlung } of daten.buchungen.filter((b) => b.statt === rechnung.buchungId)) {
    kennzeichne(daten.buchungen, zahlung, { freigegeben: true }, werk);
  }
  Object.assign(rechnung, {
    geaendert: zeitNach(rechnung.geaendert, werk.zeit),
    bezahltAm: null, buchungId: null, folgeId: null,
  });
  return rechnung;
}

const nachFaelligkeit = (a, b) => a.faellig.localeCompare(b.faellig)
  || a.empfaenger.localeCompare(b.empfaenger);

export function istUeberfaellig(rechnung, heute) {
  return !rechnung.bezahltAm && rechnung.faellig < heute;
}

export function istBaldFaellig(rechnung, heute) {
  return !rechnung.bezahltAm && rechnung.faellig >= heute
    && rechnung.faellig <= plusTage(heute, 7);
}

function unbezahlte(daten) {
  return aktive(daten.rechnungen).filter((r) => !r.bezahltAm).sort(nachFaelligkeit);
}

export function ueberfaellige(daten, heute) {
  return unbezahlte(daten).filter((r) => istUeberfaellig(r, heute));
}

export function baldFaellige(daten, heute) {
  return unbezahlte(daten).filter((r) => istBaldFaellig(r, heute));
}

function istVorlaufzeit(tage) {
  return Number.isInteger(tage) && tage >= 0 && tage <= VORLAUF_HOECHSTENS;
}

// So viele Tage vor der Fälligkeit wird erinnert.
export function vorlaufzeit(daten) {
  return aktive(daten.vorgaben).find((v) => v.id === VORLAUF)?.tage ?? VORLAUF_ZU_BEGINN;
}

export function setzeVorlaufzeit(daten, tage, werk) {
  if (!istVorlaufzeit(tage)) throw new EingabeFehler('Bitte eine Vorlaufzeit wählen.');
  hinzufuegen(daten.vorgaben, { tage }, werk, VORLAUF);
}

const merker = (daten, id) => aktive(daten.merker).find((m) => m.id === id);

// So viel soll am Monatsende übrig bleiben, null ohne Ziel.
export const sparziel = (daten) => merker(daten, SPARZIEL)?.betrag ?? null;

// Ein leeres Feld entfernt das Ziel.
export function setzeSparziel(daten, text, werk) {
  if (text.trim() === '') entfernen(daten.merker, SPARZIEL, werk);
  else hinzufuegen(daten.merker, { betrag: leseBetrag(text) }, werk, SPARZIEL);
}

export function merkeSicherung(daten, datum, werk) {
  Object.assign(daten.einstellungen, { letzteSicherung: datum, geaendert: werk.zeit });
  hinzufuegen(daten.merker, { datum }, werk, SICHERUNG);
}

// Auch eine Sicherung vom anderen Gerät zählt. Ergibt null, wenn es noch keine gibt.
export function letzteSicherung(daten) {
  const tage = [daten.einstellungen.letzteSicherung, merker(daten, SICHERUNG)?.datum].filter(Boolean);
  return tage.sort().at(-1) ?? null;
}

export function istSicherungFaellig(daten, heute) {
  if (!aktive(daten.buchungen).length && !aktive(daten.rechnungen).length) return false;
  const letzte = letzteSicherung(daten);
  return !letzte || plusTage(letzte, SICHERUNG_GILT_TAGE) < heute;
}

// «kennung» ist die Prüfsumme der Mail-Kennung, nie Absender oder Betreff.
export function merkeMail(daten, kennung, zustand, werk) {
  hinzufuegen(daten.mails, { zustand }, werk, kennung);
}

// Was überfällig ist oder innerhalb der Vorlaufzeit fällig wird.
export function erinnerungen(daten, heute) {
  const bis = plusTage(heute, vorlaufzeit(daten));
  return unbezahlte(daten).filter((r) => r.faellig <= bis);
}

// Beim laufenden Monat kommen unbezahlte aus früheren Monaten dazu.
export function offeneRechnungen(daten, monat, heute) {
  const laufend = monat === monatVon(heute);
  return unbezahlte(daten).filter((r) => (
    monatVon(r.faellig) === monat || (laufend && monatVon(r.faellig) < monat)
  ));
}

// Bezahlte Rechnungen stehen im Monat der Zahlung, dort zählt auch ihre Ausgabe.
export function bezahlteRechnungen(daten, monat) {
  return aktive(daten.rechnungen)
    .filter((r) => r.bezahltAm && monatVon(r.bezahltAm) === monat)
    .sort((a, b) => b.bezahltAm.localeCompare(a.bezahltAm));
}

// Fälligkeiten, die erst beim Bezahlen der offenen Rechnung entstehen. Wird nie gespeichert.
// Im laufenden Monat gehören wie bei den offenen Rechnungen auch frühere Monate dazu.
export function vorschau(daten, monat, heute) {
  const laufend = monatVon(heute);
  if (monat < laufend) return [];
  const liste = [];
  for (const r of unbezahlte(daten)) {
    if (r.wiederholung === 'keine') continue;
    for (let nummer = r.nummer + 1; ; nummer += 1) {
      const faellig = faelligkeit(r.start, r.wiederholung, nummer);
      if (monatVon(faellig) > monat) break;
      if (r.geloeschteNummern.includes(nummer)) continue;
      if (monatVon(faellig) === monat || monat === laufend) {
        liste.push({
          vorschau: true, empfaenger: r.empfaenger, betrag: r.betrag, faellig,
          kategorie: r.kategorie, notiz: r.notiz, wiederholung: r.wiederholung, bezahltAm: null,
        });
      }
    }
  }
  return liste.sort(nachFaelligkeit);
}

// Liste für die Übersicht. Im laufenden Monat reicht sie mindestens sieben Tage voraus, bei einer
// längeren Vorlaufzeit bis zu deren Ende.
// Offene Rechnungen nach dem gewählten Monat, die «verpflichtungen» noch nicht zeigt.
export function spaetere(daten, monat, heute) {
  const gezeigte = verpflichtungen(daten, monat, heute);
  return unbezahlte(daten).filter((r) => monatVon(r.faellig) > monat && !gezeigte.includes(r)).sort(nachFaelligkeit);
}

export function verpflichtungen(daten, monat, heute) {
  const offene = offeneRechnungen(daten, monat, heute);
  const weitere = monat === monatVon(heute)
    ? [...new Set([...baldFaellige(daten, heute), ...erinnerungen(daten, heute)])]
      .filter((r) => !offene.includes(r)) : [];
  return [...offene, ...weitere, ...vorschau(daten, monat, heute)].sort(nachFaelligkeit);
}

// ---------- Buchungen ----------

export function speichereBuchung(daten, eingabe, id, werk) {
  const felder = {
    art: leseAuswahl(eingabe.art, ['einnahme', 'ausgabe'], 'Bitte Einnahme oder Ausgabe wählen.'),
    haendler: lesePflichttext(eingabe.haendler, 'Bitte einen Händler oder eine Person eingeben.'),
    betrag: leseBetrag(eingabe.betrag),
    datum: leseDatum(eingabe.datum, 'Bitte ein gültiges Datum eingeben.'),
    kategorie: leseAuswahl(eingabe.kategorie, kategorienVon(daten).alle, 'Bitte eine Kategorie wählen.'),
    notiz: eingabe.notiz.trim(),
  };
  if (!id) return hinzufuegen(daten.buchungen, { ...felder, rechnungId: null }, werk);
  const buchung = findeFreieBuchung(daten, id);
  return Object.assign(buchung, felder, { geaendert: zeitNach(buchung.geaendert, werk.zeit) });
}

export function loescheBuchung(daten, id, werk) {
  findeFreieBuchung(daten, id);
  entfernen(daten.buchungen, id, werk);
}

function findeFreieBuchung(daten, id) {
  const buchung = finde(daten.buchungen, id);
  if (buchung.rechnungId) {
    throw new EingabeFehler('Diese Ausgabe gehört zu einer Rechnung und wird dort geändert.');
  }
  return buchung;
}

export const neusteZuerst = (a, b) => b.datum.localeCompare(a.datum)
  || b.geaendert.localeCompare(a.geaendert);

// Statt eines Monats geht auch ein Jahr wie 2027.
export function buchungenImMonat(daten, monat) {
  return aktive(daten.buchungen).filter((b) => b.datum.startsWith(`${monat}-`)).sort(neusteZuerst);
}

export function sucheBuchungen(daten, suchtext) {
  const gesucht = suchtext.trim().toLowerCase().replaceAll('\'', '’');
  const kat = kategorienVon(daten);
  return aktive(daten.buchungen).filter((b) => [
    b.haendler.replaceAll('\'', '’'), kat.name(b.kategorie), b.notiz.replaceAll('\'', '’'),
    formatDatum(b.datum), formatBetrag(b.betrag), betragFuerEingabe(b.betrag),
  ].some((text) => text.toLowerCase().includes(gesucht))).sort(neusteZuerst);
}

export const summe = (liste) => liste.reduce((bisher, satz) => bisher + satz.betrag, 0);

function zaehlende(daten, monat, art) {
  return buchungenImMonat(daten, monat).filter((b) => b.art === art && b.kategorie !== UMBUCHUNG);
}

// Ausgaben eines Monats oder Jahrs, gruppiert nach «kategorie» oder «haendler», grösste zuerst.
export function auswertung(daten, monat, nach) {
  const ausgaben = zaehlende(daten, monat, 'ausgabe');
  const gruppen = new Map();
  const kat = kategorienVon(daten);
  for (const buchung of ausgaben) {
    const name = nach === 'kategorie' ? kat.name(buchung.kategorie) : buchung[nach];
    const schluessel = name.toLowerCase();
    if (!gruppen.has(schluessel)) gruppen.set(schluessel, { name, buchungen: [] });
    gruppen.get(schluessel).buchungen.push(buchung);
  }
  const gesamt = summe(ausgaben);
  return {
    gesamt,
    gruppen: [...gruppen.values()]
      .map((g) => ({ ...g, betrag: summe(g.buchungen) }))
      .map((g) => ({ ...g, anteil: formatAnteil(g.betrag, gesamt) }))
      .sort((a, b) => b.betrag - a.betrag || a.name.localeCompare(b.name)),
  };
}

// ---------- Budget ----------

export function budgetStand(daten, monat) {
  const ausgaben = zaehlende(daten, monat, 'ausgabe');
  const { gueltig, alle } = kategorienVon(daten);
  const zeilen = aktive(daten.budgets)
    .filter((b) => b.monat === monat)
    .map((b) => ({ ...b, kategorie: gueltig(b.kategorie) }))
    .sort((a, b) => alle.indexOf(a.kategorie) - alle.indexOf(b.kategorie))
    .map((b) => {
      const verbraucht = summe(ausgaben.filter((a) => gueltig(a.kategorie) === b.kategorie));
      const verfuegbar = b.betrag - verbraucht;
      return {
        id: b.id, kategorie: b.kategorie, grenze: b.betrag, verbraucht, verfuegbar,
        ueberschritten: verfuegbar < 0,
      };
    });
  return { zeilen, verbleibend: zeilen.reduce((bisher, z) => bisher + z.verfuegbar, 0) };
}

// Mit «id» ändert sich nur die Grenze. Ohne «id» entsteht ein neues Budget, ein schon
// vorhandenes wird dabei nie ersetzt.
export function speichereBudget(daten, eingabe, id, werk) {
  const betrag = leseBetrag(eingabe.betrag, true);
  if (id) {
    const budget = finde(daten.budgets, id);
    return Object.assign(budget, { betrag, geaendert: zeitNach(budget.geaendert, werk.zeit) });
  }
  const { monat } = eingabe;
  const kat = kategorienVon(daten);
  const kategorie = leseAuswahl(eingabe.kategorie, kat.ausgaben, 'Bitte eine Kategorie wählen.');
  const vorhanden = aktive(daten.budgets)
    .find((b) => b.monat === monat && kat.gueltig(b.kategorie) === kategorie);
  if (vorhanden) {
    throw new EingabeFehler(
      `Für ${kat.name(kategorie)} gibt es in diesem Monat schon ein Budget über ${formatBetrag(vorhanden.betrag)}. `
      + 'Bitte abbrechen und dort «Ändern» wählen.',
    );
  }
  return hinzufuegen(daten.budgets, { monat, kategorie, betrag }, werk);
}

export function loescheBudget(daten, id, werk) {
  finde(daten.budgets, id);
  entfernen(daten.budgets, id, werk);
}

// Ergänzt nur Kategorien, die im Monat noch kein Budget haben. Ergibt deren Anzahl.
export function uebernehmeVormonat(daten, monat, werk) {
  const vorhanden = new Set(budgetStand(daten, monat).zeilen.map((z) => z.kategorie));
  const neue = budgetStand(daten, plusMonate(monat, -1)).zeilen
    .filter((z) => !vorhanden.has(z.kategorie));
  for (const z of neue) {
    hinzufuegen(daten.budgets, { monat, kategorie: z.kategorie, betrag: z.grenze }, werk);
  }
  return neue.length;
}

// ---------- Tabelle ----------

export function jahreMitBuchungen(daten) {
  return [...new Set(aktive(daten.buchungen).map((b) => b.datum.slice(0, 4)))].sort().reverse();
}

// Ein Text, der wie eine Formel beginnt, bekommt ein Hochkomma, damit Excel nichts ausrechnet.
const zelle = (text) => `"${text.replace(/^(?=\s*[=+\-@])/, "'").replace(/"/g, '""')}"`;

// Buchungen als CSV für Excel, die älteste zuoberst. Ohne «jahr» sind es alle.
export function buchungenAlsTabelle(daten, jahr = '') {
  const { name } = kategorienVon(daten);
  const zeilen = aktive(daten.buchungen).filter((b) => b.datum.startsWith(jahr)).sort(neusteZuerst).reverse()
    .map((b) => [
      formatDatum(b.datum), zelle(b.haendler), zelle(name(b.kategorie)),
      ...['einnahme', 'ausgabe'].map((art) => (b.art === art ? betragFuerEingabe(b.betrag) : '')), zelle(b.notiz),
    ].join(';'));
  return `\ufeff${['Datum;Händler;Kategorie;Einnahme;Ausgabe;Notiz', ...zeilen].join('\r\n')}\r\n`;
}

// ---------- Übersicht ----------

export function monatsStand(daten, monat, heute) {
  const einnahmen = summe(zaehlende(daten, monat, 'einnahme'));
  const ausgaben = summe(zaehlende(daten, monat, 'ausgabe'));
  const offen = summe(offeneRechnungen(daten, monat, heute));
  const vorschauSumme = summe(vorschau(daten, monat, heute));
  return {
    einnahmen,
    ausgaben,
    offen,
    vorschau: vorschauSumme,
    ueberschuss: einnahmen - ausgaben - offen - vorschauSumme,
    anzahlUeberfaellig: ueberfaellige(daten, heute).length,
    anzahlBaldFaellig: baldFaellige(daten, heute).length,
  };
}
