// Zahlzeit-Fassung 11
// Liest einen Kontoauszug der ZKB (CSV) und wertet ihn aus.
// Reine Funktionen wie in «rechnen.js»: Text, Daten, Zeitpunkt und neue IDs werden übergeben.
// Fehlermeldungen nennen nur die Zeile und die Art des Fehlers, nie den Inhalt.
//
// Ein «Posten» ist eine Zahlung aus dem Auszug: eine feste Buchung oder die Unterzeile einer
// Sammelbuchung. Seine Kennung entsteht aus der ZKB-Referenz und ist darum auf jedem Gerät gleich.

import {
  AUSGABEKATEGORIEN, AUS_AUSZUG, EingabeFehler, LISTEN, OHNE_ZUORDNUNG, UMBUCHUNG, aktive,
  bezahleRechnung, entfernen, faelligkeit, finde, hinzufuegen, istDatum, kategorienVon, kennzeichne,
  monatVon, neusterZeitpunkt, nimmZahlungZurueck, plusMonate, plusTage, reihenKennung, zeitNach,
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
  // Vor «Lebensmittel», damit eine Tankstelle eines Grossverteilers hier landet.
  ['Tanken', /^(?:migrol|agrola|avia|shell|bp|socar|tamoil|eni|esso|(?:coop|migros) tankstelle)\b/i],
  ['Spenden', /^(?:caritas|heks|helvetas|unicef|wwf|greenpeace|pro natura|swissaid|glückskette|heilsarmee)\b/i],
  ['Lebensmittel', /^(?:migros(?! bank)|coop|denner|aldi|lidl|volg|spar)\b/i],
  ['Mobilität', /^(?:sbb|zvv|vbz|bls|postauto|mobility|publibike|flixbus)\b/i],
  ['Telefon & Internet', /^(?:swisscom|sunrise|salt|wingo|yallo|quickline)\b/i],
  ['Versicherungen', /^(?:css|helsana|swica|sanitas|concordia|axa|die mobiliar|visana|kpt|groupe mutuel|assura|sympany|baloise|allianz|helvetia)\b/i],
  ['Shopping', /^(?:digitec|galaxus|ikea|manor|zalando|h&m|interdiscount|media ?markt|fust|jumbo|hornbach|bauhaus|decathlon|ochsner|dosenbach|jelmoli|globus|brack|microspot)\b/i],
  ['Freizeit', /^(?:netflix|spotify|disney)\b/i],
  ['Essen gehen', /^(?:mcdonald|starbucks|burger king|kfc\b|subway\b)/i],
  ['Gesundheit', /^(?:amavita|sun ?store|apotheke)\b/i],
  ['Steuern', /^(?:kantonales )?steueramt\b/i],
];

// Allgemeine Wörter irgendwo im Namen. Sie gelten nur, wenn kein bekannter Händler passt.
const STICHWOERTER = [
  ['Essen gehen', 'restaurant|ristorante|pizzeria|trattoria|bistro|caf[eé]|cafeteria|bar|take[ -]?away|imbiss|kebab'],
  ['Mobilität', 'parking|parkhaus|parkplatz'],
  ['Tanken', 'tankstelle'],
  ['Spenden', 'stiftung|spende|spenden'],
  ['Lebensmittel', 'b(?:ä|ae)ckerei|metzgerei|kiosk'],
  ['Gesundheit', 'apotheke|drogerie|coiffeur|zahnarzt|arztpraxis'],
  ['Freizeit', 'hotel|kino|fitness|museum|theater'],
  ['Wohnen', 'immobilien|liegenschaften|miete'],
  ['Versicherungen', 'versicherung|versicherungen|krankenkasse'],
].map(([kategorie, woerter]) => [kategorie, ganzeWoerter(woerter)]);

// Wörter in der Notiz. Sie ergeben nur einen Vorschlag, den der Benutzer prüft.
const NOTIZWOERTER = [
  ['Wohnen', ganzeWoerter('miete|mietzins')],
  ['Spenden', ganzeWoerter('spende|spenden')],
  ['Versicherungen', ganzeWoerter('prämie|prämien')],
];

// Diese Wörter sagen nicht, wer das Geld bekommt. Allein bilden sie keine Kette.
const ALLGEMEINE_WOERTER = new Set((
  'restaurant ristorante pizzeria trattoria bistro café cafe cafeteria take away imbiss kebab gasthaus '
  + 'gasthof hotel hostel parking parkhaus parkplatz tankstelle garage apotheke drogerie coiffeur zahnarzt '
  + 'arztpraxis praxis spital klinik bäckerei baeckerei konditorei metzgerei kiosk laden shop store online '
  + 'markt supermarkt center zentrum haus kino fitness museum theater verein stiftung schule universität '
  + 'stadt gemeinde kanton kantonale kantonales steueramt verwaltung bank post zum zur beim alte alter neue '
  + 'neuer schweiz schweizer schweizerische swiss zürich zürcher basel basler bern berner luzern genf '
  + 'lausanne winterthur gallen lugano telefon versicherung versicherungen krankenkasse immobilien '
  + 'liegenschaften miete spende spenden familie herr frau firma'
).split(' '));

// Nur ganze Wörter. «\b» kennt keine Umlaute.
function ganzeWoerter(woerter) {
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${woerter})(?![\\p{L}\\p{N}])`, 'iu');
}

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

// Der Wortanfang, den die Filialen einer Kette gemeinsam haben: bis zum ersten Wort, das nicht
// allgemein ist und mindestens vier Buchstaben hat. Null heisst: im Zweifel keine Kette. Namen mit
// Komma sind oft Personen. Steht dahinter ein Stichwort, ist es eine eigene Stelle.
export function ketteVon(name) {
  if (name.includes(',')) return null;
  const woerter = name.normalize('NFC').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const stelle = woerter.findIndex((wort) => (
    !ALLGEMEINE_WOERTER.has(wort.toLowerCase()) && wort.replace(/\P{L}/gu, '').length >= 4));
  if (stelle < 0) return null;
  const rest = woerter.slice(stelle + 1).join(' ');
  if (STICHWOERTER.some(([, muster]) => muster.test(rest))) return null;
  const anfang = woerter.slice(0, stelle + 1);
  return { schluessel: anfang.join('').toLowerCase(), name: anfang.join(' ') };
}

// Eine Regel gilt für einen Namen («ausgabe/testladenbasel») oder eine Kette («kette/ausgabe/testladen»).
export const istKettenregel = (id) => id.startsWith('kette/');

// Gelernte Regeln und Ketten des Bestands. Ein «satz» ist eine Buchung oder ein Posten.
export function neueRegeln(daten) {
  const { gueltig, alle } = kategorienVon(daten);
  const stellen = new Map();
  const stelleVon = (satz) => {
    const name = satz.name ?? haendlerVon(satz);
    const kennung = `${satz.art}/${Boolean(satz.person)}/${name}`;
    if (!stellen.has(kennung)) {
      const kette = satz.person ? null : ketteVon(name);
      stellen.set(kennung, {
        name, einzeln: `${satz.art}/${schluesselVon(name)}`,
        kette: kette && `kette/${satz.art}/${kette.schluessel}`, kettenname: kette?.name,
      });
    }
    return stellen.get(kennung);
  };

  // Regeln zu gelöschten Kategorien gelten nicht mehr. Die neuste steht am Schluss.
  const zuordnungen = aktive(daten.zuordnungen)
    .filter((z) => z.kategorie === OHNE_ZUORDNUNG || gueltig(z.kategorie) !== OHNE_ZUORDNUNG)
    .map((z) => ({ ...z, kategorie: gueltig(z.kategorie) }))
    .sort((a, b) => a.geaendert.localeCompare(b.geaendert));
  const einzelne = zuordnungen.filter((z) => !istKettenregel(z.id));
  // Früher gelernte Namen können noch Nummern am Ende haben und gelten auch für den Namen ohne
  // Nummern: die neuste, ausser es gibt eine genau passende.
  const gelernte = new Map([
    ...einzelne.map((z) => [`${z.art}/${schluesselVon(ohneEndnummern(z.haendler))}`, z]),
    ...zuordnungen.map((z) => [z.id, z]),
  ]);
  const nachbarn = new Map();
  for (const z of einzelne) {
    const { kette } = stelleVon({ art: z.art, name: ohneEndnummern(z.haendler) });
    if (kette) nachbarn.set(kette, [...(nachbarn.get(kette) ?? []), z]);
  }

  const namen = new Map();
  const merke = (satz) => {
    const { kette, einzeln } = stelleVon(satz);
    if (!kette) return;
    if (!namen.has(kette)) namen.set(kette, new Set());
    namen.get(kette).add(einzeln);
  };
  aktive(daten.buchungen).forEach(merke);
  // Eine Kette gibt es erst ab dem zweiten Namen, oder wenn sie gelernt ist.
  const besteht = (kette) => kette !== null && (gelernte.has(kette) || namen.get(kette)?.size > 1);
  // Unter welcher Regel ein Satz zusammengefasst wird. Die eigene Regel geht der Kette vor.
  const gruppeVon = (satz) => {
    const { einzeln, kette } = stelleVon(satz);
    return !gelernte.has(einzeln) && besteht(kette) ? kette : einzeln;
  };

  // Ergibt { kategorie, pruefen, grund }. Ohne «pruefen» gilt der Vorschlag als sicher.
  const vorschlag = (satz, notizen = []) => {
    const { name, einzeln, kette } = stelleVon(satz);
    const regel = gelernte.get(einzeln) ?? gelernte.get(kette);
    if (regel) return { kategorie: regel.kategorie, pruefen: false, grund: 'gelernt' };
    if (satz.typ === 'salaer') return { kategorie: 'Einkommen', pruefen: false, grund: 'Salär' };
    if (satz.typ === 'uebertrag') return { kategorie: UMBUCHUNG, pruefen: true, grund: 'Kontoübertrag' };
    const gleiche = nachbarn.get(kette) ?? [];
    if (gleiche.length && gleiche.every((z) => z.kategorie === gleiche[0].kategorie)) {
      return { kategorie: gleiche[0].kategorie, pruefen: true, grund: `wie ${gleiche.at(-1).haendler}` };
    }
    if (satz.art === 'ausgabe') {
      const bekannt = !satz.person && [...BEKANNTE_HAENDLER, ...STICHWOERTER].find(([kategorie, muster]) => (
        alle.includes(kategorie) && muster.test(name)));
      if (bekannt) {
        const wort = bekannt[1].exec(name)[0].replace(/^[^\p{L}]+/u, '');
        const grund = STICHWOERTER.includes(bekannt) ? `Name enthält ${wort}` : 'bekannter Händler';
        return { kategorie: bekannt[0], pruefen: false, grund };
      }
      if (name === BARGELDBEZUG && alle.includes('Bargeld')) {
        return { kategorie: 'Bargeld', pruefen: false, grund: BARGELDBEZUG };
      }
      const treffer = notizen.map((notiz) => NOTIZWOERTER.find(([, muster]) => muster.test(notiz)));
      if (treffer[0] && treffer.every((t) => t === treffer[0]) && alle.includes(treffer[0][0])) {
        const wort = treffer[0][1].exec(notizen[0])[0].replace(/^[^\p{L}]+/u, '');
        return { kategorie: treffer[0][0], pruefen: true, grund: `Notiz enthält ${wort}` };
      }
    }
    return { kategorie: OHNE_ZUORDNUNG, pruefen: true, grund: '' };
  };
  return { gelernte, stelleVon, merke, besteht, gruppeVon, vorschlag };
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
// «getrennte» sind Ketten, die der Benutzer nach Namen getrennt zuordnen will.
export function neueWahl() {
  return {
    kategorien: new Map(), einzeln: new Map(), antworten: new Map(), wieder: new Set(), getrennte: new Set(),
  };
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

// Fasst die Posten je Name zusammen, Filialen einer Kette zu einer Gruppe, wenn sie denselben
// Vorschlag haben. «gruppeZu» ergibt { gruppe, name } je Posten. «fruehere» sind schon erfasste
// Buchungen der Gruppe in «Sonstiges», sie wechseln mit, wenn der Benutzer eine Kategorie wählt.
function gruppiere(daten, posten, wahl) {
  const regeln = neueRegeln(daten);
  posten.forEach(regeln.merke);
  const jeName = new Map();
  for (const p of posten) {
    if (!jeName.has(p.schluessel)) jeName.set(p.schluessel, { p, notizen: [] });
    jeName.get(p.schluessel).notizen.push(p.notiz);
  }
  const jeKette = new Map();
  for (const n of jeName.values()) {
    n.vorschlag = regeln.vorschlag(n.p, n.notizen);
    const gruppe = regeln.gruppeVon(n.p);
    if (istKettenregel(gruppe)) jeKette.set(gruppe, [...(jeKette.get(gruppe) ?? []), n]);
  }
  for (const [kette, namen] of jeKette) {
    if (namen.some((n) => n.vorschlag.kategorie !== namen[0].vorschlag.kategorie)) continue;
    for (const n of namen) n.kette = kette;
  }

  const gruppen = new Map();
  const zuordnung = new Map();
  for (const { p, vorschlag, kette = null } of jeName.values()) {
    const zusammen = kette !== null && !wahl.getrennte.has(kette) && !wahl.kategorien.has(p.schluessel);
    const schluessel = zusammen ? kette : p.schluessel;
    if (!gruppen.has(schluessel)) {
      gruppen.set(schluessel, {
        schluessel, kette, zusammen, name: zusammen ? regeln.stelleVon(p).kettenname : p.name, art: p.art,
        pruefen: vorschlag.pruefen, grund: vorschlag.grund,
        unsicher: vorschlag.pruefen && !wahl.kategorien.has(schluessel),
        kategorie: wahl.kategorien.get(schluessel) ?? vorschlag.kategorie,
        namen: [], fruehere: [], posten: [], betrag: 0,
      });
    }
    gruppen.get(schluessel).namen.push(p.name);
    zuordnung.set(p.schluessel, { gruppe: gruppen.get(schluessel), name: p.name });
  }
  const { gueltig } = kategorienVon(daten);
  for (const b of aktive(daten.buchungen)) {
    if (b.rechnungId || gueltig(b.kategorie) !== OHNE_ZUORDNUNG) continue;
    const { einzeln, kette } = regeln.stelleVon(b);
    const gruppe = gruppen.get(einzeln) ?? (regeln.gelernte.has(einzeln) ? null : gruppen.get(kette));
    gruppe?.fruehere.push(b);
  }
  return { gruppen, gruppeZu: (p) => zuordnung.get(p.schluessel) };
}

function ordneFruehereZu(gruppen, wahl, zeit) {
  const umgeordnet = [];
  for (const { schluessel, kategorie, posten, fruehere } of gruppen.values()) {
    if (!wahl.kategorien.has(schluessel) || !posten.length || kategorie === OHNE_ZUORDNUNG) continue;
    for (const b of fruehere) {
      umgeordnet.push({ id: b.id, vorher: b.kategorie });
      Object.assign(b, { kategorie, geaendert: zeitNach(b.geaendert, zeit) });
    }
  }
  return umgeordnet;
}

// Merkt sich, dass Zahlungen mit diesem Namen zu dieser Rechnungsreihe gehören.
const reihenbestaetigung = (posten, rechnung) => (
  `reihe/${schluesselVon(posten.name)}/${reihenKennung(rechnung.id)}`);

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
  const { gruppen, gruppeZu } = gruppiere(daten, neue, wahl);
  const bestaetigte = new Set(aktive(daten.bestaetigungen).map((b) => b.id));
  const neueReihen = new Map();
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
    const { gruppe, name } = gruppeZu(posten);
    const einzeln = wahl.einzeln.get(posten.id);
    if (einzeln === WEGLASSEN) {
      kennzeichne(daten.buchungen, posten.id, { auszug: kennung }, takt);
      gruppe.posten.push(posten);
      stand.weggelassen += 1;
      continue;
    }
    const treffer = findeTreffer(daten, posten, vonHand, vergeben);
    // Ein eindeutiger Treffer ist vorausgewählt, wenn der Benutzer diese Reihe schon bestätigt hat.
    const klar = treffer.length === 1 && treffer[0].rechnung
      && bestaetigte.has(reihenbestaetigung(posten, treffer[0].rechnung)) ? treffer[0].wert : undefined;
    const gewaehlt = wahl.antworten.get(posten.id) ?? klar;
    const ziel = treffer.find((t) => t.wert === gewaehlt);
    if (treffer.length) {
      const antwort = ziel || gewaehlt === NEU ? gewaehlt : null;
      stand.fragen.push({ posten, treffer, antwort });
      if (antwort === null) stand.offen += 1;
    }
    if (ziel?.rechnung) {
      merke(posten, bezahleRechnung(daten, ziel.rechnung.id, posten.datum, takt).buchungId);
      bezahlte.push(ziel.rechnung.id);
      const reihe = reihenbestaetigung(posten, ziel.rechnung);
      if (ziel.rechnung.wiederholung !== 'keine' && !bestaetigte.has(reihe)) neueReihen.set(reihe, posten.name);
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
        art, haendler: name, betrag, datum, kategorie, notiz, rechnungId: null, auszug: kennung,
        ...(posten.person && { person: true }), ...(wiederholt && { wiederholt }),
      }, takt, posten.id);
      gruppe.posten.push(posten);
      gruppe.betrag += betrag;
      stand.neue += 1;
      stand[kategorie === UMBUCHUNG ? 'umbuchungen' : `${art}n`] += betrag;
    }
  }

  if (neue.length) {
    const gelernt = lerne(daten, gruppen, wahl, takt);
    const umgeordnet = ordneFruehereZu(gruppen, wahl, takt.zeit);
    for (const [id, haendler] of neueReihen) {
      hinzufuegen(daten.bestaetigungen, { art: 'reihe', haendler }, takt, id);
    }
    hinzufuegen(daten.auszuege, {
      von: auszug.von, bis: auszug.bis, anzahl: neue.length, rechnungen: bezahlte, wieder, gelernt,
      umgeordnet, bestaetigt: [...neueReihen.keys()],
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
  const umgeordnet = new Set((auszug.umgeordnet ?? []).map((u) => u.id));
  const gut = eigene.length === auszug.anzahl && eigene.every(unveraendert)
    && daten.buchungen.every((b) => !umgeordnet.has(b.id) || unveraendert(b))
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
  for (const { id: buchung, vorher } of auszug.umgeordnet ?? []) {
    const satz = finde(daten.buchungen, buchung);
    Object.assign(satz, { kategorie: vorher, geaendert: zeitNach(satz.geaendert, werk.zeit) });
  }
  for (const reihe of auszug.bestaetigt ?? []) entfernen(daten.bestaetigungen, reihe, werk);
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
