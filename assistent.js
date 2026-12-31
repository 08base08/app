// Zahlzeit-Fassung 5
// Rechnet für den Assistenten: Was fällt auf, was kommt immer wieder, was ist nicht zugeordnet?
// Reine Funktionen wie in «rechnen.js»: Daten, Monat, «heute» und Zeitpunkt werden übergeben.
// Das Ergebnis wird immer neu gerechnet und nie gespeichert. Nur «ordneUm» ändert Daten.

import {
  AUSGABEKATEGORIEN, EingabeFehler, KATEGORIEN, UMBUCHUNG, aktive, formatAnteil, hinzufuegen,
  monatVon, neusteZuerst, plusMonate, reihenKennung, summe, zeitNach,
} from './rechnen.js';
import {
  haendlerVon, istBargeldOderUmbuchung, letzterAuszug, naechsteFaelligkeit, ohneEndnummern, schluesselVon,
} from './auszug.js';

// Abstand zur vorherigen Zahlung in Tagen. Im folgenden Kalendermonat reicht «folgemonatAb»,
// weil sich Termine um Wochenenden und Feiertage verschieben.
const MONATLICH = { von: 25, bis: 37, folgemonatAb: 20 };
const VIERTELJAEHRLICH = { von: 80, bis: 100 };
const JE_JAHR = { monatlich: 12, vierteljaehrlich: 4, jaehrlich: 1 };
const ZAHLUNGEN_MINDESTENS = 3;
const TEURERE_HOECHSTENS = 3;

// Auffällig ist eine Kategorie erst, wenn beides erreicht ist.
const MEHR_MINDESTENS = 5000;
const MEHR_PROZENT = 20;
const VERGLEICHSMONATE_MINDESTENS = 3;
const MONATE = 12;
const HAENDLER_HOECHSTENS = 20;

const OHNE_ZUORDNUNG = 'Sonstiges';
// Wohin sich ein Händler zuordnen lässt.
export const ZIELKATEGORIEN = [...AUSGABEKATEGORIEN.filter((k) => k !== OHNE_ZUORDNUNG), UMBUCHUNG];

// Zwölf Monate bis und mit «bis», neuster zuerst.
const zwoelfMonate = (bis) => Array.from({ length: MONATE }, (_, i) => plusMonate(bis, -i));

const ersterMonat = (daten) => aktive(daten.buchungen)
  .reduce((erster, b) => (monatVon(b.datum) < erster ? monatVon(b.datum) : erster), '9999-12');

// Dieselben Ausgaben wie in der Auswertung, neuste zuerst.
function ausgabenIn(daten, monate) {
  const gesucht = new Set(monate);
  return aktive(daten.buchungen)
    .filter((b) => b.art === 'ausgabe' && b.kategorie !== UMBUCHUNG && gesucht.has(monatVon(b.datum)))
    .sort(neusteZuerst);
}

function gruppiereNach(liste, schluessel) {
  const gruppen = new Map();
  for (const satz of liste) {
    const wert = schluessel(satz);
    if (!gruppen.has(wert)) gruppen.set(wert, []);
    gruppen.get(wert).push(satz);
  }
  return gruppen;
}

// ---------- Vergleich mit dem Durchschnitt ----------

// Vergleicht den Monat mit dem Durchschnitt der Monate davor. Der Monat der allerersten Buchung
// ist meist unvollständig und zählt nicht. Verglichen wird ungerundet.
export function vergleiche(daten, monat, heute) {
  const erster = ersterMonat(daten);
  const belegte = new Set(aktive(daten.buchungen).map((b) => monatVon(b.datum)));
  const monate = zwoelfMonate(plusMonate(monat, -1)).filter((m) => belegte.has(m) && m !== erster);
  const stand = {
    monate, genug: monate.length >= VERGLEICHSMONATE_MINDESTENS, bisher: monat >= monatVon(heute),
    gesamt: null, kategorien: [], auffaellige: [],
  };
  if (!stand.genug) return stand;

  const vergleich = (name, ausgaben) => {
    const buchungen = ausgaben.filter((b) => monatVon(b.datum) === monat);
    const fruehere = ausgaben.filter((b) => monatVon(b.datum) !== monat);
    const [betrag, bisherige] = [summe(buchungen), summe(fruehere)];
    const schnitt = Math.round(bisherige / monate.length);
    // Das Mehrfache der Abweichung, damit alles ganze Rappen bleiben.
    const abweichung = betrag * monate.length - bisherige;
    return { name, betrag, schnitt, mehr: betrag - schnitt, abweichung, bisherige, buchungen, fruehere };
  };
  const ausgaben = ausgabenIn(daten, [monat, ...monate]);
  const gruppen = gruppiereNach(ausgaben, (b) => b.kategorie);
  stand.gesamt = vergleich('Alle Ausgaben', ausgaben);
  stand.kategorien = KATEGORIEN.filter((k) => gruppen.has(k)).map((k) => vergleich(k, gruppen.get(k)));
  stand.auffaellige = stand.kategorien
    .filter((k) => k.abweichung >= MEHR_MINDESTENS * monate.length
      && k.abweichung * 100 >= k.bisherige * MEHR_PROZENT)
    .sort((a, b) => b.abweichung - a.abweichung);
  return stand;
}

// ---------- Kommt immer wieder ----------

const tageZwischen = (von, bis) => (Date.parse(bis) - Date.parse(von)) / 86400000;

const IM_RHYTHMUS = {
  monatlich: (vorher, datum) => {
    const tage = tageZwischen(vorher, datum);
    return (tage >= MONATLICH.von && tage <= MONATLICH.bis)
      || (tage >= MONATLICH.folgemonatAb && monatVon(datum) === plusMonate(monatVon(vorher), 1));
  },
  vierteljaehrlich: (vorher, datum) => {
    const tage = tageZwischen(vorher, datum);
    return tage >= VIERTELJAEHRLICH.von && tage <= VIERTELJAEHRLICH.bis;
  },
};

const hoechstensEinDrittel = (vorher, b) => Math.abs(b.betrag - vorher.betrag) * 3 <= vorher.betrag;

// Die letzten Zahlungen, die ohne Lücke im Rhythmus aufeinander folgen, oder null, wenn es zu
// wenige sind oder nichts mehr kommt. «zahlungen» sind nach Datum geordnet, älteste zuerst.
function findeReihe(zahlungen, neusterMonat, passt) {
  for (const [wiederholung, imRhythmus] of Object.entries(IM_RHYTHMUS)) {
    let anfang = zahlungen.length - 1;
    while (anfang > 0 && imRhythmus(zahlungen[anfang - 1].datum, zahlungen[anfang].datum)
      && passt(zahlungen[anfang - 1], zahlungen[anfang])) anfang -= 1;
    const reihe = zahlungen.slice(anfang);
    const laeuftSeit = plusMonate(neusterMonat, -12 / JE_JAHR[wiederholung]);
    if (reihe.length >= ZAHLUNGEN_MINDESTENS && monatVon(reihe.at(-1).datum) >= laeuftSeit) {
      return { wiederholung, reihe };
    }
  }
  return null;
}

// Auch ein grosser Preissprung zählt, darum gilt der Drittel hier nicht.
function findeTeurer(zahlungen, neusterMonat) {
  const gefunden = findeReihe(zahlungen, neusterMonat, () => true);
  if (!gefunden) return null;
  const { wiederholung, reihe } = gefunden;
  const neu = reihe.at(-1).betrag;
  let erste = reihe.length - 1;
  while (erste > 0 && reihe[erste - 1].betrag === neu) erste -= 1;
  const alt = reihe[erste - 1]?.betrag;
  if (reihe.length - erste > TEURERE_HOECHSTENS || erste < 2) return null;
  if (alt >= neu || reihe[erste - 2].betrag !== alt) return null;
  return {
    name: haendlerVon(reihe.at(-1)), alt, neu, seit: reihe[erste].datum,
    imJahr: (neu - alt) * JE_JAHR[wiederholung], buchungen: [...reihe].reverse(),
  };
}

function eintragAus({ wiederholung, reihe }, schluessel, teurer, heute) {
  const { betrag, datum, kategorie } = reihe.at(-1);
  return {
    schluessel, wiederholung, betrag, datum, kategorie, rechnung: false,
    name: haendlerVon(reihe.at(-1)), jahr: betrag * JE_JAHR[wiederholung],
    faellig: naechsteFaelligkeit(datum, wiederholung, heute),
    schwankend: !teurer && reihe.slice(-ZAHLUNGEN_MINDESTENS).some((b) => b.betrag !== betrag),
    buchungen: [...reihe].reverse(),
  };
}

function hatMehrereImMonat(zahlungen) {
  return new Set(zahlungen.map((b) => monatVon(b.datum))).size < zahlungen.length;
}

// Stand von heute, unabhängig vom gewählten Monat.
export function findeRegelmaessige(daten, heute) {
  const bisHeute = aktive(daten.buchungen).filter((b) => b.datum <= heute).sort(neusteZuerst).reverse();
  const zahlungen = bisHeute.filter((b) => b.art === 'ausgabe' && !istBargeldOderUmbuchung(b));
  const neusterMonat = bisHeute.length ? monatVon(bisHeute.at(-1).datum) : '';
  const jeHaendler = gruppiereNach(zahlungen, (b) => schluesselVon(haendlerVon(b)));
  const erkannte = [];
  const teurere = [];
  for (const [schluessel, liste] of jeHaendler) {
    const teurer = findeTeurer(liste, neusterMonat);
    if (teurer) teurere.push(teurer);
    const ganze = findeReihe(liste, neusterMonat, hoechstensEinDrittel);
    let reihen = [ganze];
    if (!ganze && hatMehrereImMonat(liste)) {
      reihen = [...gruppiereNach(liste, (b) => b.betrag).values()]
        .map((gleiche) => findeReihe(gleiche, neusterMonat, hoechstensEinDrittel));
    }
    erkannte.push(...reihen.filter(Boolean).map((r) => eintragAus(r, schluessel, teurer, heute)));
  }

  const eintraege = mitRechnungen(daten, erkannte, zahlungen)
    .sort((a, b) => b.jahr - a.jahr || a.name.localeCompare(b.name));
  const jahr = eintraege.reduce((bisher, e) => bisher + e.jahr, 0);
  return {
    eintraege, jahr, monat: Math.round(jahr / 12),
    teurere: teurere.sort((a, b) => b.imJahr - a.imJahr || a.name.localeCompare(b.name)),
  };
}

// Offene Rechnungen mit Wiederholung kommen dazu. Jede ersetzt die Zahlung, die zu ihr gehört:
// zuerst jene aus derselben Rechnungsreihe, dann jene mit dem nächstliegenden Betrag.
function mitRechnungen(daten, erkannte, zahlungen) {
  const rechnungen = aktive(daten.rechnungen).filter((r) => !r.bezahltAm && r.wiederholung !== 'keine');
  const ausReihe = (r, b) => Boolean(b.rechnungId) && reihenKennung(b.rechnungId) === reihenKennung(r.id);
  // Eine früher angelegte Rechnung kann noch Nummern am Ende des Namens haben.
  const gleicherHaendler = (r, schluessel) => (
    [r.empfaenger, ohneEndnummern(r.empfaenger)].some((name) => schluesselVon(name) === schluessel));
  const paare = rechnungen.flatMap((r) => erkannte.flatMap((e) => {
    const reihe = e.buchungen.some((b) => ausReihe(r, b));
    return reihe || gleicherHaendler(r, e.schluessel)
      ? [{ r, e, rang: Number(!reihe), abstand: Math.abs(r.betrag - e.betrag) }] : [];
  })).sort((a, b) => a.rang - b.rang || a.abstand - b.abstand);
  const ersetzt = new Map();
  const vergeben = new Set();
  for (const { r, e } of paare) {
    if (ersetzt.has(r) || vergeben.has(e)) continue;
    ersetzt.set(r, e);
    vergeben.add(e);
  }
  return [
    ...erkannte.filter((e) => !vergeben.has(e)),
    ...rechnungen.map((r) => {
      const buchungen = ersetzt.get(r)?.buchungen ?? zahlungen
        .filter((b) => ausReihe(r, b) || gleicherHaendler(r, schluesselVon(haendlerVon(b)))).reverse();
      return {
        name: r.empfaenger, kategorie: r.kategorie, wiederholung: r.wiederholung, betrag: r.betrag,
        faellig: r.faellig, datum: buchungen[0]?.datum ?? null, jahr: r.betrag * JE_JAHR[r.wiederholung],
        schwankend: false, rechnung: true, buchungen,
      };
    }),
  ];
}

// ---------- Verlauf ----------

export function verlauf(daten, monat) {
  const erster = ersterMonat(daten);
  const monate = zwoelfMonate(monat).filter((m) => m >= erster);
  const jeMonat = gruppiereNach(ausgabenIn(daten, monate), (b) => monatVon(b.datum));
  return monate.map((m) => ({ monat: m, betrag: summe(jeMonat.get(m) ?? []) }));
}

// ---------- Noch nicht zugeordnet ----------

// Ausgaben aus Rechnungen zählen beim Anteil mit. Zuordnen lassen sie sich nur in der Rechnung.
export function nichtZugeordnete(daten, monat) {
  const ausgaben = ausgabenIn(daten, zwoelfMonate(monat));
  const buchungen = ausgaben.filter((b) => b.kategorie === OHNE_ZUORDNUNG);
  const [gesamt, betrag] = [summe(ausgaben), summe(buchungen)];
  const jeHaendler = gruppiereNach(
    buchungen.filter((b) => !b.rechnungId), (b) => schluesselVon(haendlerVon(b)),
  );
  return {
    gesamt, betrag, anteil: formatAnteil(betrag, gesamt), buchungen,
    haendler: [...jeHaendler].map(([schluessel, liste]) => ({
      schluessel, name: haendlerVon(liste[0]), betrag: summe(liste), buchungen: liste,
    })).sort((a, b) => b.betrag - a.betrag || a.name.localeCompare(b.name)).slice(0, HAENDLER_HOECHSTENS),
  };
}

// Was «ordneUm» ändert: aus allen Monaten, aber nur, was in «Sonstiges» steht.
function umzuordnende(daten, schluessel) {
  return aktive(daten.buchungen).filter((b) => b.art === 'ausgabe' && b.kategorie === OHNE_ZUORDNUNG
    && !b.rechnungId && schluesselVon(haendlerVon(b)) === schluessel);
}

// Angaben für die Rückfrage. «sperrtAuszug»: Der letzte Kontoauszug lässt sich danach nicht
// mehr als Ganzes zurücknehmen.
export function pruefeUmordnen(daten, schluessel) {
  const buchungen = umzuordnende(daten, schluessel);
  const auszug = letzterAuszug(daten);
  return {
    anzahl: buchungen.length,
    sperrtAuszug: Boolean(auszug) && !auszug.gesperrt && buchungen.some((b) => b.auszug === auszug.id),
  };
}

// Ordnet alle Ausgaben des Händlers in «Sonstiges» neu zu und lernt das wie beim Kontoauszug.
export function ordneUm(daten, schluessel, kategorie, werk) {
  if (!ZIELKATEGORIEN.includes(kategorie)) throw new EingabeFehler('Bitte eine Kategorie wählen.');
  const buchungen = umzuordnende(daten, schluessel).sort(neusteZuerst);
  if (!buchungen.length) throw new EingabeFehler('Von diesem Händler ist nichts mehr zuzuordnen.');
  const haendler = haendlerVon(buchungen[0]);
  for (const b of buchungen) {
    Object.assign(b, { kategorie, geaendert: zeitNach(b.geaendert, werk.zeit) });
  }
  hinzufuegen(daten.zuordnungen, { art: 'ausgabe', haendler, kategorie }, werk, `ausgabe/${schluessel}`);
  return buchungen.length;
}
