// Zahlzeit-Fassung 10
// Rechnet für den Assistenten: Was fällt auf, was kommt immer wieder, was ist nicht zugeordnet?
// Reine Funktionen wie in «rechnen.js»: Daten, Monat, «heute» und Zeitpunkt werden übergeben.
// Das Ergebnis wird immer neu gerechnet und nie gespeichert. Daten ändern nur «ordneZu» und
// «bestaetige», auf ausdrücklichen Wunsch des Benutzers.

import {
  EingabeFehler, OHNE_ZUORDNUNG, UMBUCHUNG, aktive, auswertung, entfernen, faelligkeit, formatAnteil,
  hinzufuegen,
  kategorienVon, monatVon, monatsStand, neusteZuerst, plusMonate, plusTage, reihenKennung, summe, zeitNach,
} from './rechnen.js';
import {
  haendlerVon, istBargeldOderUmbuchung, istKettenregel, letzterAuszug, naechsteFaelligkeit, neueRegeln,
  ohneEndnummern, schluesselVon,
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

// So viele Tage nach dem erwarteten Termin gilt eine bestätigte Zahlung noch nicht als ausgeblieben.
const AUSGEBLIEBEN_NACH = 45;
// So viele Tage vor dem Termin zählt eine Zahlung schon dazu. Was früher kommt, ist etwas anderes.
const VORLAUF = { monatlich: 10, vierteljaehrlich: 25, jaehrlich: 60 };
// Eine offene Rechnung mit gleichem Betrag und so naher Fälligkeit ist dieselbe Zahlung.
const RECHNUNG_NAHE = 14;

// Wohin sich ein Händler zuordnen lässt.
export const zielkategorien = (daten) => (
  [...kategorienVon(daten).ausgaben.filter((k) => k !== OHNE_ZUORDNUNG), UMBUCHUNG]);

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
  const kat = kategorienVon(daten);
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
  const gruppen = gruppiereNach(ausgaben, (b) => kat.gueltig(b.kategorie));
  stand.gesamt = vergleich('Alle Ausgaben', ausgaben);
  stand.kategorien = kat.alle.filter((k) => gruppen.has(k)).map((k) => vergleich(kat.name(k), gruppen.get(k)));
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

// Haben zwei Geräte dasselbe Abo mit verschiedenem Betrag bestätigt, gilt die neuste Antwort. Kommen
// zwei ähnliche Beträge im selben Monat vor, sind es verschiedene Abos.
function ohneDoppelte(abos, zahlungen) {
  const behaltene = [];
  for (const abo of [...abos].sort((a, b) => b.geaendert.localeCompare(a.geaendert) || a.id.localeCompare(b.id))) {
    const eigenes = hatMehrereImMonat(zahlungen.filter((b) => hoechstensEinDrittel(abo, b)));
    if (eigenes || !behaltene.some((x) => hoechstensEinDrittel(x, abo))) behaltene.push(abo);
  }
  return behaltene;
}

// Teilt die Zahlungen einer Stelle den bestätigten Abos zu, von der gemerkten Zahlung aus zuerst
// rückwärts, dann vorwärts. So darf sich der Betrag nach und nach ändern. Ergibt { jeAbo, rest }.
function teileZu(zahlungen, abos) {
  const jeAbo = new Map(abos.map((abo) => [abo, []]));
  const rest = new Set(zahlungen);
  const gehe = (liste, passt) => {
    const bezug = new Map(abos.map((abo) => [abo, abo]));
    for (const b of liste) {
      const [abo] = abos.filter((a) => passt(a, b) && hoechstensEinDrittel(bezug.get(a), b))
        .sort((x, y) => Math.abs(bezug.get(x).betrag - b.betrag) - Math.abs(bezug.get(y).betrag - b.betrag));
      if (!abo) continue;
      bezug.set(abo, b);
      jeAbo.get(abo).push(b);
      rest.delete(b);
    }
  };
  gehe([...zahlungen].reverse(), (abo, b) => b.datum <= abo.datum);
  for (const liste of jeAbo.values()) liste.reverse();
  gehe(zahlungen, (abo, b) => {
    if (b.datum <= abo.datum || abo.zustand === 'beendet') return false;
    const letzte = jeAbo.get(abo).at(-1)?.datum ?? abo.datum;
    return abo.zustand === 'nicht'
      || b.datum >= plusTage(faelligkeit(letzte, abo.wiederholung, 1), -VORLAUF[abo.wiederholung]);
  });
  return { jeAbo, rest: zahlungen.filter((b) => rest.has(b)) };
}

// Ein bestätigtes Abo führt sich selbst nach: Alles kommt aus der neusten Zahlung.
function bestaetigterEintrag(abo, reihe, schluessel, heute) {
  const { wiederholung } = abo;
  const { betrag, datum, kategorie } = reihe.at(-1);
  const terminAb = (tag) => {
    let nummer = 1;
    while (faelligkeit(datum, wiederholung, nummer) < tag) nummer += 1;
    return faelligkeit(datum, wiederholung, nummer);
  };
  const ab = abo.weiterAb ?? '';
  const monatsanfang = `${monatVon(heute)}-01`;
  return {
    id: abo.id, bestaetigt: true, ausgeblieben: heute > plusTage(terminAb(ab), AUSGEBLIEBEN_NACH),
    schluessel, wiederholung, betrag, datum, kategorie, rechnung: false, schwankend: false,
    name: haendlerVon(reihe.at(-1)), jahr: betrag * JE_JAHR[wiederholung],
    faellig: terminAb(ab > monatsanfang ? ab : monatsanfang), buchungen: [...reihe].reverse(),
  };
}

// Speichert die Antwort zu einem Eintrag aus «findeRegelmaessige»: «stimmt», «nicht» oder «beendet».
// «weiterAb»: Ausgebliebenes läuft weiter, erwartet wird es wieder ab diesem Tag.
export function bestaetige(daten, { id, name, betrag, datum, wiederholung }, zustand, werk, weiterAb = null) {
  hinzufuegen(daten.bestaetigungen, {
    art: 'abo', haendler: name, betrag, datum, wiederholung, zustand, weiterAb,
  }, werk, id ?? `abo/${schluesselVon(name)}/${betrag}`);
}

// Bestätigtes, das im laufenden Monat fällig und noch nicht verbucht ist. Was schon als offene
// Rechnung zählt, fehlt hier. «eintraege» kommen aus «findeRegelmaessige».
export function erwarteteZahlungen(daten, heute, eintraege) {
  const offene = aktive(daten.rechnungen).filter((r) => !r.bezahltAm);
  const alsRechnung = (e) => offene.some((r) => (
    schluesselVon(ohneEndnummern(r.empfaenger)) === e.schluessel
    || (r.betrag === e.betrag && Math.abs(tageZwischen(r.faellig, e.faellig)) <= RECHNUNG_NAHE)));
  const erwartete = eintraege.filter((e) => e.bestaetigt && !e.ausgeblieben
    && monatVon(e.faellig) === monatVon(heute) && !alsRechnung(e))
    .sort((a, b) => a.faellig.localeCompare(b.faellig) || a.name.localeCompare(b.name));
  return { eintraege: erwartete, summe: summe(erwartete) };
}

// Stand von heute, unabhängig vom gewählten Monat.
export function findeRegelmaessige(daten, heute) {
  const bisHeute = aktive(daten.buchungen).filter((b) => b.datum <= heute).sort(neusteZuerst).reverse();
  const zahlungen = bisHeute.filter((b) => b.art === 'ausgabe' && !istBargeldOderUmbuchung(b));
  const neusterMonat = bisHeute.length ? monatVon(bisHeute.at(-1).datum) : '';
  const jeHaendler = gruppiereNach(zahlungen, (b) => schluesselVon(haendlerVon(b)));
  const abos = gruppiereNach(aktive(daten.bestaetigungen).filter((b) => b.art === 'abo'),
    (b) => schluesselVon(ohneEndnummern(b.haendler)));
  const erkannte = [];
  const teurere = [];
  for (const [schluessel, alle] of jeHaendler) {
    const { jeAbo, rest: liste } = teileZu(alle, ohneDoppelte(abos.get(schluessel) ?? [], alle));
    const abgelehnte = new Set();
    for (const [abo, reihe] of jeAbo) {
      if (abo.zustand !== 'stimmt') reihe.forEach((b) => abgelehnte.add(b));
      else if (reihe.length) erkannte.push(bestaetigterEintrag(abo, reihe, schluessel, heute));
    }
    const teurer = findeTeurer(alle.filter((b) => !abgelehnte.has(b)), neusterMonat);
    if (teurer) teurere.push(teurer);
    if (!liste.length) continue;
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
  const jahr = eintraege.reduce((bisher, e) => bisher + (e.ausgeblieben ? 0 : e.jahr), 0);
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

// ---------- Statistik ----------

function fasseZusammen(auswertungen) {
  const gruppen = new Map();
  auswertungen.forEach((a, i) => a.gruppen.forEach(({ name, betrag }) => {
    const schluessel = name.toLowerCase();
    if (!gruppen.has(schluessel)) {
      gruppen.set(schluessel, { name, betrag: 0, jeMonat: auswertungen.map(() => 0) });
    }
    const gruppe = gruppen.get(schluessel);
    gruppe.betrag += betrag;
    gruppe.jeMonat[i] = betrag;
  }));
  return [...gruppen.values()].sort((a, b) => b.betrag - a.betrag || a.name.localeCompare(b.name));
}

// Zahlen für die Statistik: die letzten «anzahl» Monate bis und mit «monat», ohne die Zeit vor der
// ersten Buchung und nach heute. Umbuchungen zählen nicht. Der Durchschnitt lässt den laufenden
// Monat weg, solange es andere gibt.
export function statistik(daten, monat, anzahl, heute) {
  const jetzt = monatVon(heute);
  const erster = aktive(daten.buchungen).reduce((m, b) => (b.datum.slice(0, 7) < m ? b.datum.slice(0, 7) : m), '9999-12');
  const namen = Array.from({ length: anzahl }, (_, i) => plusMonate(monat, i + 1 - anzahl))
    .filter((m) => m >= erster && m <= jetzt);
  const kategorien = namen.map((m) => auswertung(daten, m, 'kategorie'));
  const monate = namen.map((m, i) => {
    const einnahmen = monatsStand(daten, m, heute).einnahmen;
    const ausgaben = kategorien[i].gesamt;
    return { monat: m, einnahmen, ausgaben, uebrig: einnahmen - ausgaben, laeuft: m === jetzt };
  });
  const total = (feld) => monate.reduce((s, m) => s + m[feld], 0);
  const [einnahmen, ausgaben] = [total('einnahmen'), total('ausgaben')];
  const ganze = monate.some((m) => !m.laeuft) ? monate.filter((m) => !m.laeuft) : monate;
  return {
    monate, einnahmen, ausgaben, uebrig: einnahmen - ausgaben,
    schnitt: ganze.length ? Math.round(ganze.reduce((s, m) => s + m.ausgaben, 0) / ganze.length) : 0,
    kategorien: fasseZusammen(kategorien),
    haendler: fasseZusammen(namen.map((m) => auswertung(daten, m, 'haendler'))),
  };
}

// ---------- Noch nicht zugeordnet ----------

// Ausgaben aus Rechnungen zählen beim Anteil mit. Zuordnen lassen sie sich nur in der Rechnung.
// Merkt sich Vorschläge der KI, eine Map von der Kennung einer Regel zur Kategorie.
export function merkeVorschlaege(daten, neue, werk) {
  for (const [regel, kategorie] of neue) hinzufuegen(daten.vorschlaege, { kategorie }, werk, regel);
}

// Vorschläge der KI gelten nur, wo es keinen eigenen Vorschlag gibt.
export function nichtZugeordnete(daten, monat) {
  const ausgaben = ausgabenIn(daten, zwoelfMonate(monat));
  const { gueltig } = kategorienVon(daten);
  const buchungen = ausgaben.filter((b) => gueltig(b.kategorie) === OHNE_ZUORDNUNG);
  const [gesamt, betrag] = [summe(ausgaben), summe(buchungen)];
  const regeln = neueRegeln(daten);
  const ziele = zielkategorien(daten);
  const zusatz = new Map(aktive(daten.vorschlaege).map((v) => [v.id, v.kategorie]));
  const zusaetzlich = (schluessel) => (ziele.includes(zusatz.get(schluessel))
    ? { kategorie: zusatz.get(schluessel), grund: 'von der KI, bitte prüfen' } : null);
  const zuzuordnen = (b) => b.art === 'ausgabe' && !b.rechnungId && gueltig(b.kategorie) === OHNE_ZUORDNUNG;
  // Aus allen Monaten, denn so viele wechseln beim Zuordnen.
  const alle = gruppiereNach(aktive(daten.buchungen).filter(zuzuordnen), regeln.gruppeVon);
  const haendler = [...gruppiereNach(buchungen.filter(zuzuordnen), regeln.gruppeVon)]
    .map(([schluessel, liste]) => {
      const { name, kettenname } = regeln.stelleVon(liste[0]);
      const jeName = gruppiereNach(alle.get(schluessel), (b) => regeln.stelleVon(b).einzeln);
      return {
        schluessel, name: istKettenregel(schluessel) ? kettenname : name, betrag: summe(liste), buchungen: liste,
        anzahl: alle.get(schluessel).length,
        namen: [...jeName].map(([id, saetze]) => ({ schluessel: id, name: haendlerVon(saetze[0]) })),
        vorschlag: gemeinsamerVorschlag(daten, regeln, [...jeName.values()]) ?? zusaetzlich(schluessel),
      };
    }).sort((a, b) => b.betrag - a.betrag || a.name.localeCompare(b.name));
  return {
    gesamt, betrag, anteil: formatAnteil(betrag, gesamt), buchungen,
    haendler: haendler.slice(0, HAENDLER_HOECHSTENS), vorschlaege: haendler.filter((h) => h.vorschlag),
    ohneVorschlag: haendler.filter((h) => !h.vorschlag),
  };
}

// Der Vorschlag gilt nur, wenn alle Namen dasselbe ergeben. «jeName» enthält Buchungen je Name.
function gemeinsamerVorschlag(daten, regeln, jeName) {
  const [erster, ...weitere] = jeName.map((liste) => regeln.vorschlag(liste[0], liste.map((b) => b.notiz)));
  return zielkategorien(daten).includes(erster.kategorie)
    && weitere.every((v) => v.kategorie === erster.kategorie) ? erster : null;
}

// Welche Regeln zu einer Buchung möglich sind: «kette» nur, wenn es mehrere Namen dazu gibt.
export function regelnFuer(daten, buchung) {
  const regeln = neueRegeln(daten);
  const { einzeln, name, kette, kettenname } = regeln.stelleVon(buchung);
  return {
    einzeln: { schluessel: einzeln, name },
    kette: regeln.besteht(kette) ? { schluessel: kette, name: kettenname } : null,
  };
}

// Was «ordneZu» ändert: aus allen Monaten, aber nur, was in «Sonstiges» oder in der bisherigen
// Kategorie steht. Namen einer Kette mit einer abweichenden eigenen Regel bleiben als Ausnahme.
// Eigene Regeln mit der bisherigen Kategorie ziehen mit.
function umzuordnende(daten, regel, bisher) {
  const { gueltig } = kategorienVon(daten);
  const regeln = neueRegeln(daten);
  const [stand, mitziehende, ausnahmen, namen] = [[], new Set(), new Set(), new Set()];
  const passende = aktive(daten.buchungen).filter((b) => {
    const { einzeln, kette } = regeln.stelleVon(b);
    return regel === einzeln || regel === kette;
  });
  let anzeige = regeln.gelernte.get(regel)?.haendler;
  for (const b of passende.sort(neusteZuerst)) {
    const { einzeln, kette, name, kettenname } = regeln.stelleVon(b);
    anzeige ??= regel === kette ? kettenname : name;
    const eigene = regel === kette ? regeln.gelernte.get(einzeln) : null;
    if (eigene && eigene.kategorie !== bisher) {
      ausnahmen.add(name);
      continue;
    }
    if (eigene) mitziehende.add(eigene.id);
    if (b.rechnungId || ![OHNE_ZUORDNUNG, bisher].includes(gueltig(b.kategorie))) continue;
    stand.push(b);
    namen.add(name);
  }
  return { buchungen: stand, mitziehende, ausnahmen: [...ausnahmen], namen: [...namen], anzeige };
}

// Angaben für die Rückfrage. «sperrtAuszug»: Der letzte Kontoauszug lässt sich danach nicht
// mehr als Ganzes zurücknehmen.
export function pruefeUmordnen(daten, regel, bisher = OHNE_ZUORDNUNG) {
  const { buchungen, namen, ausnahmen } = umzuordnende(daten, regel, bisher);
  const auszug = letzterAuszug(daten);
  const umgeordnet = new Set((auszug?.umgeordnet ?? []).map((u) => u.id));
  return {
    anzahl: buchungen.length, namen, ausnahmen,
    sperrtAuszug: Boolean(auszug) && !auszug.gesperrt
      && buchungen.some((b) => b.auszug === auszug.id || umgeordnet.has(b.id)),
  };
}

// Ordnet die Buchungen einer Regel zu und lernt sie wie beim Kontoauszug. «regel» ist die Kennung
// eines Namens oder einer Kette. Ergibt die Anzahl geänderter Buchungen.
export function ordneZu(daten, regel, kategorie, werk, bisher = OHNE_ZUORDNUNG, mindestens = 0) {
  if (!kategorienVon(daten).alle.includes(kategorie)) throw new EingabeFehler('Bitte eine Kategorie wählen.');
  const { buchungen, mitziehende, anzeige } = umzuordnende(daten, regel, bisher);
  if (!anzeige || buchungen.length < mindestens) throw new EingabeFehler('Von diesem Händler ist nichts mehr zuzuordnen.');
  const regeln = daten.zuordnungen.filter((z) => mitziehende.has(z.id));
  for (const satz of [...buchungen, ...regeln]) {
    Object.assign(satz, { kategorie, geaendert: zeitNach(satz.geaendert, werk.zeit) });
  }
  const art = regel.split('/').at(istKettenregel(regel) ? 1 : 0);
  hinzufuegen(daten.zuordnungen, { art, haendler: anzeige, kategorie }, werk, regel);
  if (aktive(daten.vorschlaege).some((v) => v.id === regel)) entfernen(daten.vorschlaege, regel, werk);
  return buchungen.length;
}

// Wie «ordneZu», für Ausgaben in «Sonstiges».
export function ordneUm(daten, regel, kategorie, werk) {
  if (!zielkategorien(daten).includes(kategorie)) throw new EingabeFehler('Bitte eine Kategorie wählen.');
  return ordneZu(daten, regel, kategorie, werk, OHNE_ZUORDNUNG, 1);
}

// «gewaehlte» sind die vom Benutzer bestätigten Einträge { schluessel, vorschlag }.
export function uebernehmeVorschlaege(daten, gewaehlte, werk) {
  return gewaehlte.reduce((anzahl, { schluessel, vorschlag }) => (
    anzahl + ordneUm(daten, schluessel, vorschlag.kategorie, werk)), 0);
}
