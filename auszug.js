// Zahlzeit-Fassung 5
// Liest einen Kontoauszug der ZKB (CSV) und wertet ihn aus.
// Reine Funktionen wie in «rechnen.js»: Text, Daten, Zeitpunkt und neue IDs werden übergeben.
// Fehlermeldungen nennen nur die Zeile und die Art des Fehlers, nie den Inhalt.
//
// Ein «Posten» ist eine Zahlung aus dem Auszug: eine feste Buchung oder die Unterzeile einer
// Sammelbuchung. Seine Kennung entsteht aus der ZKB-Referenz und ist darum auf jedem Gerät gleich.

import {
  AUSGABEKATEGORIEN, AUS_AUSZUG, EingabeFehler, LISTEN, UMBUCHUNG, aktive, bezahleRechnung,
  entfernen, faelligkeit, finde, hinzufuegen, istDatum, kennzeichne, monatVon, neusterZeitpunkt,
  nimmZahlungZurueck, plusMonate, plusTage, zeitNach,
} from './rechnen.js';

const SPALTEN = [
  'Datum', 'Buchungstext', 'Whg', 'Betrag Detail', 'ZKB-Referenz', 'Referenznummer',
  'Belastung CHF', 'Gutschrift CHF', 'Valuta', 'Saldo CHF', 'Zahlungszweck', 'Details',
];

const BARGELDBEZUG = 'Bargeldbezug';

// Buchungsart am Anfang des Buchungstexts. Der Rest ist der Händler, ausser er steht hier fest.
const ARTEN = [
  ['bargeld', /^Bezug .*Card/i, BARGELDBEZUG],
  ['bargeld', /^Einzahlung (?:[A-Z]{3} )?Noten/i, 'Bargeldeinzahlung'],
  ['einkauf', /^(?:Online-)?Einkauf [^,]*Nr\.[^,]*,\s*/i],
  ['twint', /^(?:Belastung|Gutschrift) TWINT:\s*/i],
  ['salaer', /^Gutschrift Salär:\s*/i],
  ['uebertrag', /^(?:Belastung|Gutschrift) Kontoübertrag:\s*/i],
  ['andere', /^(?:Belastung|Gutschrift)[^:]{0,40}:\s*/i],
];

const BEKANNTE_HAENDLER = [
  ['Lebensmittel', /^(?:migros(?! bank)|coop|denner|aldi|lidl|volg|spar)\b/i],
  ['Mobilität', /^(?:sbb|zvv|vbz|bls|postauto|mobility)\b/i],
  ['Telefon & Internet', /^(?:swisscom|sunrise|salt|wingo|yallo)\b/i],
  ['Versicherungen', /^(?:css|helsana|swica|sanitas|concordia|axa|die mobiliar)\b/i],
  ['Shopping', /^(?:digitec|galaxus|ikea|manor|zalando|h&m)\b/i],
  ['Essen gehen', /^(?:mcdonald|starbucks|burger king)/i],
  ['Gesundheit', /^(?:amavita|sun ?store|apotheke)\b/i],
  ['Steuern', /^(?:kantonales )?steueramt\b/i],
];

// Allgemeine Wörter irgendwo im Namen. Sie gelten nur, wenn kein bekannter Händler passt.
const STICHWOERTER = [
  ['Essen gehen', 'restaurant|ristorante|pizzeria|trattoria|bistro|caf[eé]|cafeteria|bar|take[ -]?away|imbiss|kebab'],
  ['Mobilität', 'parking|parkhaus|parkplatz|tankstelle'],
  ['Lebensmittel', 'b(?:ä|ae)ckerei|metzgerei|kiosk'],
  ['Gesundheit', 'apotheke|drogerie|coiffeur|zahnarzt|arztpraxis'],
  ['Freizeit', 'hotel|kino|fitness|museum|theater'],
  // Nur ganze Wörter. «\b» kennt keine Umlaute.
].map(([kategorie, woerter]) => (
  [kategorie, new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${woerter})(?![\\p{L}\\p{N}])`, 'iu')]));

// Postleitzahl, Filial- und Terminalnummern am Ende des Namens.
const ENDNUMMERN = /(?:[ ,]+(?:CH-|Nr\.? ?|#)?\d+)+$/i;

// Werte in der Auswahl des Benutzers, siehe «neueWahl».
export const NEU = 'neu';
export const WEGLASSEN = 'weglassen';

// ---------- Datei lesen ----------

function lehneAb(zeile, grund) {
  throw new EingabeFehler(`Zeile ${zeile}: ${grund} Der Auszug wurde nicht eingelesen.`);
}

// Ergibt { zeile, felder } je Eintrag. «zeile» ist jene, in der er beginnt.
function leseCsv(text) {
  const feld = /(?:"([^"]*(?:""[^"]*)*)"|([^";\r\n]*))(;|\r\n|\n|\r|$)/y;
  const saetze = [];
  let zeile = 1;
  let satz = { zeile, felder: [] };
  while (feld.lastIndex < text.length || satz.felder.length) {
    const treffer = feld.exec(text);
    if (!treffer) lehneAb(satz.zeile, 'Ein Anführungszeichen fehlt oder steht am falschen Ort.');
    const [ganzes, inAnfuehrung, ohne, ende] = treffer;
    satz.felder.push((inAnfuehrung?.replaceAll('""', '"') ?? ohne).trim());
    zeile += (ganzes.match(/\r\n|\r|\n/g) ?? []).length;
    if (ende !== ';') {
      if (satz.felder.some((wert) => wert !== '')) saetze.push(satz);
      satz = { zeile, felder: [] };
    }
  }
  return saetze;
}

function leseTag(text, zeile) {
  const datum = text.replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, '$3-$2-$1');
  if (!istDatum(datum)) lehneAb(zeile, 'Das Datum ist ungültig.');
  return datum;
}

function leseRappen(text, zeile) {
  const treffer = /^(-?)(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text);
  if (!treffer) lehneAb(zeile, 'Der Betrag ist ungültig.');
  const rappen = Number(treffer[2]) * 100 + Number((treffer[3] ?? '').padEnd(2, '0'));
  return treffer[1] ? -rappen : rappen;
}

function leseBuchungsbetrag(text, zeile) {
  const rappen = leseRappen(text, zeile);
  if (rappen <= 0) lehneAb(zeile, 'Der Betrag muss grösser als null sein.');
  return rappen;
}

// Karten- und Telefonnummern werden nirgends gespeichert. Eine IBAN sieht ähnlich aus und bleibt.
function ohneNummern(text) {
  return text
    .replace(/(?:\bNr\.?\s*)?(?:\b\d{4}[ -]?\d{0,2})?[x*]{2}[ -]?[x*][ x*-]*\d{4}\b/gi, ' ')
    .replace(/(\b[A-Z]{2}\d\d ?)?\b\d{4}([ -]?)\d{4}\2\d{4}\2\d{4}\b/g, (ganzes, iban) => (iban ? ganzes : ' '))
    .replace(/(?:\+|\b00)[1-9]\d{0,2}[ \d()/-]{7,14}\d/g, ' ')
    .replace(/\b0\d{2}[ /]?\d{3} ?\d{2} ?\d{2}\b/g, ' ');
}

// Ein Name, der nur aus Ziffern besteht, bleibt ganz.
export function ohneEndnummern(name) {
  const kurz = name.replace(ENDNUMMERN, '');
  return /\D/.test(kurz) ? kurz : name;
}

// Früher eingelesene Namen können noch Nummern am Ende haben.
export function haendlerVon(buchung) {
  return buchung.id.startsWith(AUS_AUSZUG) ? ohneEndnummern(buchung.haendler) : buchung.haendler;
}

function deuteText(roh) {
  const text = roh.normalize('NFC');
  const [typ, vorspann, fest] = ARTEN.find(([, muster]) => muster.test(text)) ?? ['andere', /^/];
  const rest = text.replace(vorspann, '');
  const saeubere = (wert) => ohneNummern(wert).replace(/\s+/g, ' ').replace(/^[ ,;:-]+|[ ,;:-]+$/g, '');
  const ohneNummer = saeubere(rest);
  const ohneLeitzahl = ohneEndnummern(ohneNummer).replace(/, ?(?:CH-)?[1-9]\d{3} /g, ', ');
  const name = fest ?? (ohneLeitzahl || saeubere(text) || 'Unbekannt');
  return {
    typ,
    name: name.slice(0, 200).trim(),
    person: typ === 'twint' && (ohneNummer.includes(',') || ohneNummern(rest) !== rest),
  };
}

// Schreibweisen gelten nur als gleich, wenn sie sich bloss in Gross- und Kleinschreibung,
// Leerzeichen oder Satzzeichen unterscheiden.
export function schluesselVon(name) {
  const klein = name.normalize('NFC').toLowerCase();
  return klein.replace(/[^\p{L}\p{N}]+/gu, '') || klein;
}

function neuerPosten({ id, buchung, datum, art, betrag, text, zweck, hinweis = '' }) {
  const deutung = deuteText(text);
  const notiz = [ohneNummern(zweck).replace(/[ \t]+/g, ' ').trim(), hinweis].filter(Boolean).join('\n');
  return {
    ...deutung, id, buchung, datum, art, betrag, hinweis,
    notiz: notiz.slice(-1000), schluessel: `${art}/${schluesselVon(deutung.name)}`,
  };
}

// Eine Sammelbuchung ergibt je Unterzeile einen Posten, wenn die Summe in CHF stimmt.
function postenVon({ teile, referenz, ...haupt }) {
  const buchung = AUS_AUSZUG + referenz;
  if (teile.length && teile.every((t) => t.betrag > 0)
    && teile.reduce((summe, t) => summe + t.betrag, 0) === haupt.betrag) {
    return teile.map((teil, i) => neuerPosten({ ...haupt, ...teil, buchung, id: `${buchung}#${i + 1}` }));
  }
  const gesammelt = teile.length > 0 || /^(?:Belastungen|Gutschriften) .*\(\d+\)$/i.test(haupt.text);
  return [neuerPosten({
    ...haupt, buchung, id: buchung, hinweis: gesammelt ? 'Sammelbuchung, nicht aufgeteilt' : '',
  })];
}

// Ergibt { von, bis, posten, vorlaeufige, luecken }. «luecken» sind die Zeilen, bei denen der
// Saldo nicht zur nächstälteren Buchung passt.
export function leseAuszug(text) {
  const [kopf, ...saetze] = leseCsv(text.replace(/^\uFEFF/, ''));
  if (!kopf || kopf.zeile !== 1 || kopf.felder.join(';') !== SPALTEN.join(';')) {
    lehneAb(1, 'Die Kopfzeile passt nicht zu einem Kontoauszug der ZKB als CSV.');
  }
  const haupt = [];
  const referenzen = new Set();
  for (const { zeile, felder } of saetze) {
    if (felder.length !== SPALTEN.length) lehneAb(zeile, 'Die Anzahl der Spalten stimmt nicht.');
    const [tag, buchungstext, waehrung, detail, referenz, , belastung, gutschrift, valuta, saldo, zweck] = felder;
    if (tag === '') {
      if (belastung || gutschrift || referenz || valuta || saldo) lehneAb(zeile, 'Das Datum fehlt.');
      if (!haupt.length) lehneAb(zeile, 'Über dieser Unterzeile fehlt die Buchung.');
      haupt.at(-1).teile.push({
        text: buchungstext, zweck,
        betrag: waehrung === 'CHF' && detail ? leseRappen(detail, zeile) : null,
      });
      continue;
    }
    const datum = leseTag(tag, zeile);
    const angaben = [referenz, valuta, saldo].filter(Boolean).length;
    const fest = angaben === 3;
    if (belastung && gutschrift) lehneAb(zeile, 'Belastung und Gutschrift sind beide ausgefüllt.');
    if ((angaben > 0 && !fest) || (fest && !belastung && !gutschrift)) {
      lehneAb(zeile, 'Die Buchung ist unvollständig.');
    }
    const betrag = belastung || gutschrift ? leseBuchungsbetrag(belastung || gutschrift, zeile) : 0;
    if (fest) {
      leseTag(valuta, zeile);
      if (referenzen.has(referenz)) lehneAb(zeile, 'Diese ZKB-Referenz kommt mehrmals vor.');
      referenzen.add(referenz);
    }
    haupt.push({
      zeile, fest, datum, referenz, betrag, zweck, text: buchungstext, teile: [],
      art: belastung ? 'ausgabe' : 'einnahme', saldo: fest ? leseRappen(saldo, zeile) : null,
    });
  }
  if (!haupt.length) throw new EingabeFehler('Der Auszug enthält keine Buchungen.');
  const feste = haupt.filter((b) => b.fest);
  const tage = haupt.map((b) => b.datum).sort();
  return {
    von: tage[0],
    bis: tage.at(-1),
    posten: feste.flatMap(postenVon),
    vorlaeufige: haupt.length - feste.length,
    luecken: feste.filter((b, i) => i + 1 < feste.length
      && b.saldo + (b.art === 'ausgabe' ? b.betrag : -b.betrag) !== feste[i + 1].saldo).map((b) => b.zeile),
  };
}

// ---------- Vorschlagen ----------

function vorschlag(posten, gelernte) {
  if (gelernte) return { kategorie: gelernte.kategorie, pruefen: false };
  if (posten.typ === 'salaer') return { kategorie: 'Einkommen', pruefen: false };
  if (posten.typ === 'uebertrag') return { kategorie: UMBUCHUNG, pruefen: true };
  const bekannt = posten.art === 'ausgabe' && !posten.person
    && [...BEKANNTE_HAENDLER, ...STICHWOERTER].find(([, muster]) => muster.test(posten.name));
  return bekannt ? { kategorie: bekannt[0], pruefen: false } : { kategorie: 'Sonstiges', pruefen: true };
}

// Alle Wörter des kürzeren Namens kommen im längeren vor.
function aehnlich(a, b) {
  const [kurz, lang] = [a, b]
    .map((name) => name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((wort) => wort.length > 2))
    .sort((x, y) => x.length - y.length);
  return kurz.length > 0 && kurz.every((wort) => lang.includes(wort));
}

// Offene Rechnungen und von Hand Erfasstes, zu denen die Zahlung gehören könnte.
function findeTreffer(daten, posten, vonHand, vergeben) {
  const { datum, betrag, art, name } = posten;
  const rechnungen = art === 'ausgabe' ? aktive(daten.rechnungen).filter((r) => (
    !r.bezahltAm && r.betrag === betrag
    && datum >= plusTage(r.faellig, -14) && datum <= plusTage(r.faellig, 30)
  )) : [];
  const buchungen = vonHand.filter((b) => (
    b.betrag === betrag && b.art === art && !vergeben.has(b.id)
    && b.datum >= plusTage(datum, -3) && b.datum <= plusTage(datum, 3)
  ));
  return [
    ...rechnungen.map((rechnung) => ({
      wert: `rechnung/${rechnung.id}`, rechnung: { ...rechnung }, aehnlich: aehnlich(rechnung.empfaenger, name),
    })),
    ...buchungen.map((buchung) => ({
      wert: `buchung/${buchung.id}`, buchung, aehnlich: aehnlich(buchung.haendler, name),
    })),
  ].sort((a, b) => Number(b.aehnlich) - Number(a.aehnlich));
}

// ---------- Übernehmen ----------

// Was der Benutzer in der Vorschau wählt. «kategorien» gilt je Händler und wird gelernt,
// «einzeln» nur für einen Posten: eine Kategorie oder WEGLASSEN. «antworten» enthält NEU oder
// den «wert» eines Treffers. «wieder» sind früher gelöschte Posten, die zurückkommen sollen.
export function neueWahl() {
  return { kategorien: new Map(), einzeln: new Map(), antworten: new Map(), wieder: new Set() };
}

function verteile(daten, auszug, wahl) {
  const bisherige = new Map(daten.buchungen.map((b) => [b.id, b]));
  const bekannte = new Set(daten.buchungen
    .filter((b) => b.id.startsWith(AUS_AUSZUG) && !b.freigegeben).map((b) => b.id.replace(/#\d+$/, '')));
  const besteht = (id) => bisherige.has(id) && !bisherige.get(id).geloescht;
  const neue = [];
  const frueher = [];
  for (const posten of auszug.posten) {
    const alt = bisherige.get(posten.id);
    if (!bekannte.has(posten.buchung)) {
      neue.push(posten);
    } else if (alt?.geloescht && !alt.freigegeben && !(alt.statt && besteht(alt.statt))) {
      frueher.push(posten);
      if (wahl.wieder.has(posten.id)) neue.push(posten);
    }
  }
  const wieder = frueher.filter((p) => wahl.wieder.has(p.id)).map((p) => p.id);
  return {
    // Älteste zuerst: So findet eine Zahlung die Folgerechnung, die durch die vorherige entstand.
    neue: neue.reverse(), frueher, wieder,
    vorhandene: auszug.posten.length - neue.length - frueher.length + wieder.length,
  };
}

// Gelernte Kategorien je Händler. Früher gelernte Namen können noch Nummern am Ende haben und
// gelten auch für den Namen ohne Nummern: die neuste, ausser es gibt eine genau passende.
function findeGelernte(daten) {
  const zuordnungen = [...aktive(daten.zuordnungen)].sort((a, b) => a.geaendert.localeCompare(b.geaendert));
  return new Map([
    ...zuordnungen.map((z) => [`${z.art}/${schluesselVon(ohneEndnummern(z.haendler))}`, z]),
    ...zuordnungen.map((z) => [z.id, z]),
  ]);
}

function gruppiere(daten, posten, wahl) {
  const gelernte = findeGelernte(daten);
  const gruppen = new Map();
  for (const p of posten) {
    const { schluessel } = p;
    if (gruppen.has(schluessel)) continue;
    const { kategorie, pruefen } = vorschlag(p, gelernte.get(schluessel));
    gruppen.set(schluessel, {
      schluessel, name: p.name, art: p.art, pruefen, unsicher: pruefen && !wahl.kategorien.has(schluessel),
      kategorie: wahl.kategorien.get(schluessel) ?? kategorie, posten: [], betrag: 0,
    });
  }
  return gruppen;
}

function lerne(daten, gruppen, wahl, werk) {
  const gelernt = [];
  for (const { schluessel, art, name, kategorie, posten } of gruppen.values()) {
    const vorher = aktive(daten.zuordnungen).find((z) => z.id === schluessel)?.kategorie ?? null;
    if (!wahl.kategorien.has(schluessel) || !posten.length || vorher === kategorie) continue;
    gelernt.push({ id: schluessel, vorher });
    hinzufuegen(daten.zuordnungen, { art, haendler: name, kategorie }, werk, schluessel);
  }
  return gelernt;
}

// Trägt den Auszug in «daten» ein und beschreibt das Ergebnis. Für die Vorschau geschieht das in
// einer Kopie: So zeigt sie genau, was danach gespeichert wird. Solange «offen» grösser als null
// ist, fehlen Antworten, dann darf das Ergebnis nicht gespeichert werden.
export function uebernehmeAuszug(daten, auszug, wahl, werk) {
  const takt = { ...werk, zeit: zeitNach(neusterZeitpunkt(daten), werk.zeit) };
  const kennung = werk.neueId();
  const { neue, frueher, wieder, vorhandene } = verteile(daten, auszug, wahl);
  const gruppen = gruppiere(daten, neue, wahl);
  const vonHand = aktive(daten.buchungen).filter((b) => !b.id.startsWith(AUS_AUSZUG));
  const vergeben = new Set(daten.buchungen.map((b) => b.statt).filter(Boolean));
  const bezahlte = [];
  const stand = {
    von: auszug.von, bis: auszug.bis, vorhandene, vorlaeufige: auszug.vorlaeufige, frueher,
    neue: 0, bezahlte: 0, dieselben: 0, weggelassen: 0, offen: 0,
    einnahmen: 0, ausgaben: 0, umbuchungen: 0, fragen: [], gruppen: [], anzahl: neue.length,
  };
  const merke = (posten, statt) => {
    vergeben.add(statt);
    kennzeichne(daten.buchungen, posten.id, { statt, auszug: kennung }, takt);
  };

  for (const posten of neue) {
    const gruppe = gruppen.get(posten.schluessel);
    const einzeln = wahl.einzeln.get(posten.id);
    if (einzeln === WEGLASSEN) {
      kennzeichne(daten.buchungen, posten.id, { auszug: kennung }, takt);
      gruppe.posten.push(posten);
      stand.weggelassen += 1;
      continue;
    }
    const treffer = findeTreffer(daten, posten, vonHand, vergeben);
    const gewaehlt = wahl.antworten.get(posten.id);
    const ziel = treffer.find((t) => t.wert === gewaehlt);
    if (treffer.length) {
      const antwort = ziel || gewaehlt === NEU ? gewaehlt : null;
      stand.fragen.push({ posten, treffer, antwort });
      if (antwort === null) stand.offen += 1;
    }
    if (ziel?.rechnung) {
      merke(posten, bezahleRechnung(daten, ziel.rechnung.id, posten.datum, takt).buchungId);
      bezahlte.push(ziel.rechnung.id);
      stand.bezahlte += 1;
      stand.ausgaben += posten.betrag;
    } else if (ziel) {
      merke(posten, ziel.buchung.id);
      stand.dieselben += 1;
    } else {
      const { art, betrag, datum, notiz } = posten;
      const kategorie = einzeln ?? gruppe.kategorie;
      // «wiederholt»: Die Zahlung war schon einmal eingelesen. Beim Abgleich zählt dann nur die
      // Zeit, eine frühere Zuordnung auf dem anderen Gerät ist überholt.
      const wiederholt = daten.buchungen.some((b) => b.id === posten.id);
      hinzufuegen(daten.buchungen, {
        art, haendler: gruppe.name, betrag, datum, kategorie, notiz, rechnungId: null, auszug: kennung,
        ...(wiederholt && { wiederholt }),
      }, takt, posten.id);
      gruppe.posten.push(posten);
      gruppe.betrag += betrag;
      stand.neue += 1;
      stand[kategorie === UMBUCHUNG ? 'umbuchungen' : `${art}n`] += betrag;
    }
  }

  if (neue.length) {
    const gelernt = lerne(daten, gruppen, wahl, takt);
    hinzufuegen(daten.auszuege, {
      von: auszug.von, bis: auszug.bis, anzahl: neue.length, rechnungen: bezahlte, wieder, gelernt,
    }, takt, kennung);
  }
  // Alles trägt denselben Zeitpunkt. Weicht später einer ab, wurde der Eintrag seither geändert.
  for (const satz of LISTEN.flatMap((art) => daten[art])) {
    if (satz.geaendert > takt.zeit) satz.geaendert = takt.zeit;
  }
  stand.gruppen = [...gruppen.values()].filter((g) => g.posten.length)
    .sort((a, b) => Number(b.pruefen) - Number(a.pruefen) || b.betrag - a.betrag || a.name.localeCompare(b.name));
  return stand;
}

// ---------- Zurücknehmen ----------

// Der neuste Auszug, von dem noch Einträge da sind, oder null. «gesperrt» heisst: Seither hat
// sich etwas geändert, er lässt sich nicht mehr als Ganzes zurücknehmen.
export function letzterAuszug(daten) {
  const vorhandene = new Set(daten.buchungen.map((b) => b.auszug));
  const auszug = aktive(daten.auszuege).filter((a) => vorhandene.has(a.id))
    .sort((a, b) => b.geaendert.localeCompare(a.geaendert))[0];
  if (!auszug) return null;
  const unveraendert = (satz) => satz?.geaendert === auszug.geaendert;
  const eigene = daten.buchungen.filter((b) => b.auszug === auszug.id);
  const rechnungen = new Map(aktive(daten.rechnungen).map((r) => [r.id, r]));
  const gut = eigene.length === auszug.anzahl && eigene.every(unveraendert)
    && auszug.rechnungen.every((id) => {
      const rechnung = rechnungen.get(id);
      return unveraendert(rechnung) && rechnung.bezahltAm
        && (rechnung.folgeId === null || unveraendert(rechnungen.get(rechnung.folgeId)));
    });
  return { ...auszug, gesperrt: !gut };
}

export function nimmAuszugZurueck(daten, id, werk) {
  const auszug = letzterAuszug(daten);
  if (auszug?.id !== id || auszug.gesperrt) {
    throw new EingabeFehler('Dieser Auszug lässt sich nicht mehr als Ganzes zurücknehmen.');
  }
  const eigene = daten.buchungen.filter((b) => b.auszug === id).map((b) => b.id);
  for (const rechnung of [...auszug.rechnungen].reverse()) nimmZahlungZurueck(daten, rechnung, werk);
  for (const buchung of eigene) {
    // Was schon vor diesem Auszug gelöscht war, bleibt es.
    kennzeichne(daten.buchungen, buchung, auszug.wieder.includes(buchung) ? {} : { freigegeben: true }, werk);
  }
  for (const { id: zuordnung, vorher } of auszug.gelernt) {
    const satz = aktive(daten.zuordnungen).find((z) => z.id === zuordnung);
    if (satz?.geaendert !== auszug.geaendert) continue;
    if (vorher === null) entfernen(daten.zuordnungen, zuordnung, werk);
    else Object.assign(satz, { kategorie: vorher, geaendert: zeitNach(satz.geaendert, werk.zeit) });
  }
  entfernen(daten.auszuege, id, werk);
}

export function loescheZuordnung(daten, id, werk) {
  finde(daten.zuordnungen, id);
  entfernen(daten.zuordnungen, id, werk);
}

// ---------- Wiederkehrendes ----------

export function istBargeldOderUmbuchung(buchung) {
  return [buchung.haendler, buchung.kategorie].some((t) => [BARGELDBEZUG, UMBUCHUNG].includes(t));
}

// Der nächste Termin ab heute nach einer Zahlung am «datum».
export function naechsteFaelligkeit(datum, wiederholung, heute) {
  let nummer = 1;
  while (faelligkeit(datum, wiederholung, nummer) < heute) nummer += 1;
  return faelligkeit(datum, wiederholung, nummer);
}

// Ausgaben, die in mindestens drei Monaten hintereinander gleich vorkommen, zuletzt im letzten
// oder vorletzten Monat des Auszugs. «faellig» ist der nächste Termin ab heute.
export function findeWiederkehrende(daten, bis, heute) {
  const gruppen = new Map();
  for (const b of aktive(daten.buchungen)) {
    if (b.art !== 'ausgabe' || b.rechnungId || istBargeldOderUmbuchung(b)) continue;
    const schluessel = `${b.betrag}/${schluesselVon(haendlerVon(b))}`;
    if (!gruppen.has(schluessel)) gruppen.set(schluessel, []);
    gruppen.get(schluessel).push(b);
  }
  const reihen = aktive(daten.rechnungen).filter((r) => r.wiederholung !== 'keine');
  return [...gruppen.values()].flatMap((zahlungen) => {
    const { haendler, betrag, datum, kategorie } = zahlungen.reduce((a, b) => (b.datum > a.datum ? b : a));
    const monate = new Set(zahlungen.map((b) => monatVon(b.datum)));
    const letzter = monatVon(datum);
    if (![-1, -2].every((n) => monate.has(plusMonate(letzter, n)))) return [];
    if (letzter < plusMonate(monatVon(bis), -1)) return [];
    if (reihen.some((r) => r.betrag === betrag || aehnlich(r.empfaenger, haendler))) return [];
    return [{
      empfaenger: haendler, betrag, faellig: naechsteFaelligkeit(datum, 'monatlich', heute),
      kategorie: AUSGABEKATEGORIEN.includes(kategorie) ? kategorie : 'Sonstiges',
    }];
  }).sort((a, b) => b.betrag - a.betrag);
}
