// Zahlzeit-Fassung 12
// Rechnet die Punkte unter «Fertig, wenn» im Browser nach, mit erfundenen Daten.
// Gespeichert wird nur in einer eigenen Testdatenbank, die danach gelöscht wird.

import {
  EingabeFehler, aktive, auswertung, bezahleRechnung, budgetStand, faelligkeit, folgeZustand,
  formatBetrag, formatMonat, hinzufuegen, leereDaten, leseBetrag, loescheBuchung, loescheKategorie, loescheRechnung,
  merkeMail, monatVon, monatsStand, nimmZahlungZurueck, plusMonate, plusTage, pruefeDaten, speichereBuchung,
  speichereBudget, speichereKategorie, speichereRechnung, setzeVorlaufzeit, uebernehmeVormonat, vorlaufzeit,
  buchungenAlsTabelle, istSicherungFaellig, letzteSicherung, merkeSicherung, setzeSparziel, sparziel, vorschau,
} from './rechnen.js';
import { deuteFund, leseQrText, terminTag, warnungenZu } from './qrrechnung.js';
import {
  DURCHGAENGE, TresorFehler, entschluessle, leseSicherung, neuerTresor, oeffne, schreibeSicherung,
  verschluessle,
} from './tresor.js';
import { KonfliktFehler, ZugangFehler, neueWarteschlange, neuerSpeicher } from './speicher.js';
import {
  ersetzeDurchSicherung, haltAbgleichAn, holeErsetzten, rechnungsKarte, richtePruefungEin, sichere,
  sicherungsMeldung, zeigeDialog,
} from './app.js';
import { fuehreZusammen, gleicherBestand } from './zusammenfuehren.js';
import {
  NEU, WEGLASSEN, findeWiederkehrende, leseAuszug, letzterAuszug, neueWahl, nimmAuszugZurueck,
  uebernehmeAuszug,
} from './auszug.js';
import {
  bestaetige, erwarteteZahlungen, findeRegelmaessige, nichtZugeordnete, ordneUm, ordneZu, pruefeUmordnen,
  statistik, uebernehmeVorschlaege, vergleiche, verlauf,
} from './assistent.js';
import {
  gitSha,gleicheAb, leseZugang, neuesGithub, oeffneOnline, waehleStand,
} from './abgleich.js';
import {
  KiFehler, ZU_LANGE, frageClaude, frageKi, leseZuordnung, stelleFrageZusammen, stelleZuordnungZusammen, ungefaehreKosten,
} from './ki.js';
import {
  ANMELDEFRIST_MS, KANAL, anmeldeAdresse, ladeAnhang, leseClientId, leseRueckkehr, mailKennung, neuerState,
  sucheMails,
} from './gmail.js';

const ZEIT = '2026-12-30T08:00:00.000Z';
const HEUTE = '2026-12-30';
const PASSWORT = 'erfundenes Passwort 1';
const SCHLUESSEL = 'erfundenerZugang1';

let naechsteId = 0;
const werk = { zeit: ZEIT, neueId: () => `test-${naechsteId += 1}` };

let anzahl = 0;
let anzahlOk = 0;

function zeile(punkt, ok, soll, ist) {
  anzahl += 1;
  if (ok) anzahlOk += 1;
  const tr = document.createElement('tr');
  for (const text of [punkt, ok ? 'ok' : 'Fehler', soll, ist]) {
    const td = document.createElement('td');
    td.textContent = text;
    tr.append(td);
  }
  tr.children[1].className = ok ? 'ok' : 'fehler';
  document.getElementById('ergebnisse').append(tr);
}

function gleich(punkt, ist, soll) {
  const [istText, sollText] = [ist, soll].map((w) => (typeof w === 'string' ? w : JSON.stringify(w)));
  zeile(punkt, istText === sollText, sollText, istText);
}

// Erwartet, dass «arbeit» mit einem Fehler der genannten Art abbricht.
async function abgelehnt(punkt, arbeit, art) {
  try {
    await arbeit();
    zeile(punkt, false, 'abgelehnt', 'angenommen');
  } catch (fehler) {
    zeile(punkt, fehler instanceof art, 'abgelehnt', `abgelehnt: ${fehler.message}`);
  }
}

// ---------- Erfundene Daten ----------

function buchung(daten, art, kategorie, betrag, datum = '2026-12-10') {
  return speichereBuchung(daten, { art, haendler: `Test ${kategorie}`, betrag, datum, kategorie, notiz: '' }, null, werk);
}

function rechnung(daten, betrag, faellig, wiederholung = 'keine', empfaenger = 'Muster AG') {
  return speichereRechnung(daten, {
    empfaenger, betrag, faellig, kategorie: 'Sonstiges', notiz: '', wiederholung,
  }, null, werk);
}

function betraege(daten, monat = '2026-12', heute = HEUTE) {
  const s = monatsStand(daten, monat, heute);
  return [s.einnahmen, s.ausgaben, s.offen, s.ueberschuss].map(formatBetrag).join(' | ');
}

const offeneDaten = (daten) => aktive(daten.rechnungen)
  .filter((r) => !r.bezahltAm).map((r) => r.faellig).sort();

// ---------- Prüfungen ----------

function pruefeUeberschuss() {
  const daten = leereDaten(ZEIT);
  buchung(daten, 'einnahme', 'Einkommen', '6500');
  buchung(daten, 'ausgabe', 'Wohnen', '2300');
  rechnung(daten, '1000', '2026-12-31');
  const kleine = rechnung(daten, '200', '2026-12-31');
  gleich('Überschuss: Einnahmen, Ausgaben, offen, Überschuss', betraege(daten),
    'CHF 6’500.00 | CHF 2’300.00 | CHF 1’200.00 | CHF 3’000.00');
  bezahleRechnung(daten, kleine.id, HEUTE, werk);
  gleich('Nach dem Bezahlen von 200 bleibt der Überschuss', betraege(daten),
    'CHF 6’500.00 | CHF 2’500.00 | CHF 1’000.00 | CHF 3’000.00');
  buchung(daten, 'ausgabe', 'Umbuchungen', '1000');
  buchung(daten, 'einnahme', 'Umbuchungen', '1000');
  gleich('Umbuchungen von 1’000 ändern nichts', betraege(daten),
    'CHF 6’500.00 | CHF 2’500.00 | CHF 1’000.00 | CHF 3’000.00');
}

async function pruefeKategorien() {
  const daten = leereDaten(ZEIT);
  for (let i = 0; i < 5; i += 1) buchung(daten, 'ausgabe', 'Wohnen', '1500');
  const vorher = JSON.stringify(daten.buchungen);
  const anderes = structuredClone(daten);
  speichereKategorie(daten, 'Miete', 'Wohnen', werk);
  const zeilen = (d) => auswertung(d, '2026-12', 'kategorie').gruppen.map((z) => [z.name, z.betrag]);
  gleich('Wohnen in Miete umbenannt, Buchungen unverändert',
    [zeilen(daten), JSON.stringify(daten.buchungen) === vorher], [[['Miete', 750000]], true]);
  gleich('Neuer Name gilt nach dem Abgleich auf dem anderen Gerät',
    [[daten, anderes], [anderes, daten]].map(([a, b]) => zeilen(fuehreZusammen(a, b).daten)),
    [[['Miete', 750000]], [['Miete', 750000]]]);

  const hobby = speichereKategorie(daten, 'Hobby', null, werk);
  await abgelehnt('Gleicher Name in Kleinbuchstaben', () => speichereKategorie(daten, 'hobby', null, werk), EingabeFehler);
  const geraetB = structuredClone(daten);
  buchung(geraetB, 'ausgabe', hobby, '15');
  buchung(daten, 'ausgabe', hobby, '30');
  buchung(daten, 'ausgabe', hobby, '20');
  speichereBudget(daten, { monat: '2026-12', kategorie: hobby, betrag: '100' }, null, werk);
  loescheKategorie(daten, hobby, 'Freizeit', werk);
  gleich('Hobby gelöscht: Freizeit 50.00, kein Budget',
    [zeilen(daten), aktive(daten.budgets).length], [[['Miete', 750000], ['Freizeit', 5000]], 0]);
  gleich('Buchung auf gelöschte Kategorie zählt nach dem Abgleich in Sonstiges',
    [[daten, geraetB], [geraetB, daten]].map(([a, b]) => zeilen(pruefeDaten(fuehreZusammen(a, b).daten)).at(-1)),
    [['Sonstiges', 1500], ['Sonstiges', 1500]]);
}

async function pruefeBudget() {
  const daten = leereDaten(ZEIT);
  const vorgabe = [
    ['Lebensmittel', '800', '620'], ['Shopping', '400', '450'],
    ['Freizeit', '500', '320'], ['Mobilität', '700', '550'],
  ];
  for (const [kategorie, grenze, verbraucht] of vorgabe) {
    speichereBudget(daten, { monat: '2026-12', kategorie, betrag: grenze }, null, werk);
    buchung(daten, 'ausgabe', kategorie, verbraucht);
  }
  buchung(daten, 'ausgabe', 'Wohnen', '999');
  const { zeilen, verbleibend } = budgetStand(daten, '2026-12');
  const finde = (kategorie) => zeilen.find((z) => z.kategorie === kategorie);
  gleich('Budget: verfügbar je Kategorie',
    vorgabe.map(([k]) => `${k} ${formatBetrag(finde(k).verfuegbar)}`).join(', '),
    'Lebensmittel CHF 180.00, Shopping CHF −50.00, Freizeit CHF 180.00, Mobilität CHF 150.00');
  gleich('Budget: verbleibend insgesamt', formatBetrag(verbleibend), 'CHF 460.00');
  gleich('Budget: überschritten',
    zeilen.filter((z) => z.ueberschritten).map((z) => z.kategorie), ['Shopping']);
  await abgelehnt('Neues Budget ersetzt kein vorhandenes', () => speichereBudget(
    daten, { monat: '2026-12', kategorie: 'Shopping', betrag: '500' }, null, werk,
  ), EingabeFehler);
  const shoppingGrenzen = () => budgetStand(daten, '2026-12').zeilen
    .filter((z) => z.kategorie === 'Shopping').map((z) => formatBetrag(z.grenze));
  gleich('Vorhandenes Budget bleibt danach unverändert', shoppingGrenzen(), ['CHF 400.00']);
  speichereBudget(daten, { betrag: '450' }, finde('Shopping').id, werk);
  gleich('Budget ändern setzt die neue Grenze', shoppingGrenzen(), ['CHF 450.00']);
  speichereBudget(daten, { monat: '2027-01', kategorie: 'Freizeit', betrag: '100' }, null, werk);
  gleich('Budget des Vormonats: ergänzt nur fehlende', uebernehmeVormonat(daten, '2027-01', werk), 3);
  gleich('Budget des Vormonats: vorhandenes bleibt',
    formatBetrag(budgetStand(daten, '2027-01').zeilen.find((z) => z.kategorie === 'Freizeit').grenze),
    'CHF 100.00');
}

function pruefeAuswertung() {
  const daten = leereDaten(ZEIT);
  for (const [kategorie, betrag] of [
    ['Wohnen', '1800'], ['Lebensmittel', '750'], ['Mobilität', '700'], ['Versicherungen', '600'],
    ['Shopping', '450'], ['Freizeit', '400'], ['Sonstiges', '300'],
  ]) buchung(daten, 'ausgabe', kategorie, betrag);
  const { gesamt, gruppen } = auswertung(daten, '2026-12', 'kategorie');
  gleich('Auswertung: Summe', formatBetrag(gesamt), 'CHF 5’000.00');
  gleich('Auswertung: Anteile', gruppen.map((g) => `${g.name} ${g.anteil}`).join(', '),
    'Wohnen 36 %, Lebensmittel 15 %, Mobilität 14 %, Versicherungen 12 %, Shopping 9 %, Freizeit 8 %, Sonstiges 6 %');
}

function pruefeFaelligkeit() {
  for (const [datum, soll] of [
    ['2026-12-29', 'überfällig'], ['2026-12-30', 'nächste sieben Tage'],
    ['2027-01-06', 'nächste sieben Tage'], ['2027-01-07', 'weder noch'],
  ]) {
    const daten = leereDaten(ZEIT);
    rechnung(daten, '10', datum);
    const stand = monatsStand(daten, '2026-12', HEUTE);
    // Zählt eine Rechnung in beiden Gruppen, stehen beide im Ergebnis.
    const gruppen = [];
    if (stand.anzahlUeberfaellig) gruppen.push('überfällig');
    if (stand.anzahlBaldFaellig) gruppen.push('nächste sieben Tage');
    gleich(`Heute 30.12.2026, fällig ${datum}`, gruppen.join(' und ') || 'weder noch', soll);
  }
  const daten = leereDaten(ZEIT);
  rechnung(daten, '10', HEUTE);
  gleich('Nach Mitternacht: fällig am 30.12. ist am 31.12. überfällig, nicht mehr bald fällig',
    [HEUTE, '2026-12-31'].map((tag) => monatsStand(daten, '2026-12', tag))
      .map((s) => [s.anzahlUeberfaellig, s.anzahlBaldFaellig]), [[0, 1], [1, 0]]);
  const folgen = (start, wiederholung, bis) => Array.from({ length: bis },
    (_, i) => faelligkeit(start, wiederholung, i + 1));
  gleich('Monatlich ab 31.01.2027', folgen('2027-01-31', 'monatlich', 2), ['2027-02-28', '2027-03-31']);
  gleich('Vierteljährlich ab 30.11.2026', folgen('2026-11-30', 'vierteljaehrlich', 2),
    ['2027-02-28', '2027-05-30']);
  gleich('Jährlich ab 29.02.2028', folgen('2028-02-29', 'jaehrlich', 1), ['2029-02-28']);
}

async function pruefeBetraege() {
  gleich('1’234.50 in Rappen', leseBetrag('1’234.50'), 123450);
  gleich('1\'234.50 in Rappen', leseBetrag('1\'234.50'), 123450);
  gleich('1234.5 in Rappen', leseBetrag('1234.5'), 123450);
  gleich('0.1 plus 0.2 in Rappen', leseBetrag('0.1') + leseBetrag('0.2'), 30);
  gleich('Anzeige von 123450 Rappen', formatBetrag(123450), 'CHF 1’234.50');
  for (const text of ['', 'abc', '-5', '−5', '1.234', '12,50', '1’23', '0']) {
    await abgelehnt(`Eingabe «${text}»`, () => leseBetrag(text), EingabeFehler);
  }
}

async function pruefeWiederholung() {
  const daten = leereDaten(ZEIT);
  const erste = rechnung(daten, '100', '2027-01-31', 'monatlich');
  bezahleRechnung(daten, erste.id, '2027-01-31', werk);
  gleich('Bezahlen ergibt genau eine nächste Rechnung', offeneDaten(daten), ['2027-02-28']);
  nimmZahlungZurueck(daten, erste.id, werk);
  gleich('Zurücknehmen entfernt Folgerechnung', offeneDaten(daten), ['2027-01-31']);
  gleich('Zurücknehmen entfernt Ausgabe', aktive(daten.buchungen).length, 0);
  bezahleRechnung(daten, erste.id, '2027-01-31', werk);
  gleich('Erneutes Bezahlen ergibt keine doppelte', offeneDaten(daten), ['2027-02-28']);
  await abgelehnt('Zweimal bezahlen', () => bezahleRechnung(daten, erste.id, HEUTE, werk), EingabeFehler);

  const zweite = aktive(daten.rechnungen).find((r) => !r.bezahltAm);
  bezahleRechnung(daten, zweite.id, '2027-02-28', werk);
  gleich('Der 31. bleibt der Anker', offeneDaten(daten), ['2027-03-31']);
  await abgelehnt('Zurücknehmen bei bezahlter Folgerechnung',
    () => nimmZahlungZurueck(daten, erste.id, werk), EingabeFehler);

  const dritte = aktive(daten.rechnungen).find((r) => !r.bezahltAm);
  speichereRechnung(daten, { ...dritte, betrag: '120' }, dritte.id, werk);
  gleich('Bearbeitete Folgerechnung wird erkannt', folgeZustand(daten, zweite.id), 'bearbeitet');
  await abgelehnt('Bearbeitete Folgerechnung nicht ohne Rückfrage entfernen',
    () => nimmZahlungZurueck(daten, zweite.id, werk), EingabeFehler);

  speichereRechnung(daten, { ...erste, betrag: '105' }, erste.id, werk);
  gleich('Bezahlte Rechnung ändern ändert ihre Ausgabe',
    formatBetrag(daten.buchungen.find((b) => b.id === erste.buchungId).betrag), 'CHF 105.00');
  const { buchungId } = erste;
  loescheRechnung(daten, erste.id, werk);
  gleich('Gelöscht: nur ID, Zeitpunkt und Kennzeichen bleiben',
    [daten.rechnungen.find((r) => r.id === erste.id), daten.buchungen.find((b) => b.id === buchungId)]
      .map((satz) => Object.keys(satz).sort().join()),
    ['geaendert,geloescht,id', 'geaendert,geloescht,id']);
}

// Januar und Februar bezahlt, Februar gelöscht, Januar zurückgenommen.
function pruefeLoeschenInReihe() {
  const daten = leereDaten(ZEIT);
  const januar = rechnung(daten, '100', '2027-01-31', 'monatlich');
  bezahleRechnung(daten, januar.id, '2027-01-31', werk);
  const februarId = januar.folgeId;
  bezahleRechnung(daten, februarId, '2027-02-28', werk);
  loescheRechnung(daten, februarId, werk);
  gleich('Löschen in der Reihe: März bleibt offen', offeneDaten(daten), ['2027-03-31']);
  gleich('Löschen in der Reihe: Datenbestand bleibt gültig', pruefeDaten(daten) === daten, true);
  nimmZahlungZurueck(daten, januar.id, werk);
  gleich('Danach Januar zurücknehmen: nur Januar ist offen', offeneDaten(daten), ['2027-01-31']);
  const maerz = monatsStand(daten, '2027-03', HEUTE);
  gleich('Danach zählt der März nur einmal', formatBetrag(maerz.offen + maerz.vorschau), 'CHF 100.00');
  const februar = monatsStand(daten, '2027-02', HEUTE);
  gleich('Danach zählt der gelöschte Februar nicht mehr',
    formatBetrag(februar.offen + februar.vorschau), 'CHF 0.00');
  gleich('Danach bleibt der Datenbestand gültig', pruefeDaten(daten) === daten, true);
  bezahleRechnung(daten, januar.id, '2027-01-31', werk);
  gleich('Januar erneut bezahlt: März statt Februar entsteht', offeneDaten(daten), ['2027-03-31']);

  // Zwei bezahlte Rechnungen gelöscht, in beiden Reihenfolgen.
  for (const [punkt, reihenfolge] of [['Februar, dann März', [1, 2]], ['März, dann Februar', [2, 1]]]) {
    const reihe = leereDaten(ZEIT);
    const ids = [rechnung(reihe, '100', '2027-01-31', 'monatlich').id];
    for (const tag of ['2027-01-31', '2027-02-28', '2027-03-31']) {
      ids.push(bezahleRechnung(reihe, ids.at(-1), tag, werk).folgeId);
    }
    for (const stelle of reihenfolge) loescheRechnung(reihe, ids[stelle], werk);
    nimmZahlungZurueck(reihe, ids[0], werk);
    gleich(`Gelöscht ${punkt}: Vorschau erst ab April`,
      ['2027-02', '2027-03', '2027-04'].flatMap((m) => vorschau(reihe, m, HEUTE).map((v) => v.faellig)),
      ['2027-04-30']);
    bezahleRechnung(reihe, ids[0], '2027-01-31', werk);
    gleich(`Gelöscht ${punkt}: erneut bezahlt entsteht April`, offeneDaten(reihe), ['2027-04-30']);
    gleich(`Gelöscht ${punkt}: Datenbestand gültig`, pruefeDaten(reihe) === reihe, true);
  }
}

// Januar und Februar bezahlt, der offene März gelöscht: Die Reihe ist zu Ende.
function pruefeBeendeteReihe() {
  const daten = leereDaten(ZEIT);
  const januar = rechnung(daten, '100', '2027-01-31', 'monatlich');
  bezahleRechnung(daten, januar.id, '2027-01-31', werk);
  const februar = daten.rechnungen.find((r) => r.id === januar.folgeId);
  bezahleRechnung(daten, februar.id, '2027-02-28', werk);
  loescheRechnung(daten, februar.folgeId, werk);
  const vorschauTage = () => ['2027-02', '2027-03', '2027-04']
    .flatMap((monat) => vorschau(daten, monat, HEUTE).map((v) => v.faellig));

  nimmZahlungZurueck(daten, februar.id, werk);
  gleich('Beendete Reihe, Februar zurückgenommen: nur Februar ist offen', offeneDaten(daten), ['2027-02-28']);
  gleich('Beendete Reihe, Februar zurückgenommen: keine Vorschau', vorschauTage(), []);
  gleich('Beendete Reihe, Februar zurückgenommen: Datenbestand gültig', pruefeDaten(daten) === daten, true);
  bezahleRechnung(daten, februar.id, '2027-02-28', werk);
  gleich('Beendete Reihe, Februar erneut bezahlt: keine Folgerechnung', offeneDaten(daten), []);
  gleich('Beendete Reihe, Februar erneut bezahlt: Datenbestand gültig', pruefeDaten(daten) === daten, true);

  nimmZahlungZurueck(daten, februar.id, werk);
  nimmZahlungZurueck(daten, januar.id, werk);
  gleich('Beendete Reihe, auch Januar zurückgenommen: beide je einmal offen',
    offeneDaten(daten), ['2027-01-31', '2027-02-28']);
  gleich('Beendete Reihe, auch Januar zurückgenommen: keine Vorschau', vorschauTage(), []);
  bezahleRechnung(daten, januar.id, '2027-01-31', werk);
  gleich('Beendete Reihe, Januar erneut bezahlt: Februar nicht doppelt', offeneDaten(daten), ['2027-02-28']);
  gleich('Beendete Reihe, am Schluss: Datenbestand gültig', pruefeDaten(daten) === daten, true);
}

function pruefeKalenderende() {
  const daten = leereDaten(ZEIT);
  const letzte = rechnung(daten, '100', '2199-12-31', 'monatlich');
  bezahleRechnung(daten, letzte.id, '2199-12-31', werk);
  gleich('Ende des Kalenders 2199: keine Folgerechnung', offeneDaten(daten), []);
  gleich('Ende des Kalenders 2199: Datenbestand bleibt gültig', pruefeDaten(daten) === daten, true);
}

async function pruefeDatenbestand() {
  const daten = leereDaten(ZEIT);
  const bezahlt = rechnung(daten, '200', '2026-12-31', 'monatlich');
  bezahleRechnung(daten, bezahlt.id, HEUTE, werk);
  speichereBudget(daten, { monat: '2026-12', kategorie: 'Freizeit', betrag: '100' }, null, werk);
  gleich('Stimmiger Datenbestand wird angenommen', pruefeDaten(daten) === daten, true);
  for (const [punkt, stoere] of [
    ['Bezahlte Rechnung ohne Ausgabe', (d) => { d.buchungen = []; }],
    ['Ausgabe mit anderem Betrag als ihre Rechnung', (d) => { d.buchungen[0].betrag = 1; }],
    ['Ausgabe ohne ihre Rechnung', (d) => { d.rechnungen = []; }],
    ['Offene Rechnung mit Ausgabe', (d) => { d.rechnungen[0].bezahltAm = null; }],
    ['Folgerechnung fehlt', (d) => { d.rechnungen.pop(); }],
    ['Fälligkeit passt nicht zur Reihe', (d) => { d.rechnungen[1].faellig = '2027-01-15'; }],
    ['Zwei Budgets für dieselbe Kategorie', (d) => { d.budgets.push({ ...d.budgets[0], id: 'x' }); }],
    ['Doppelte ID', (d) => { d.budgets.push({ ...d.budgets[0], monat: '2027-01' }); }],
  ]) {
    const kopie = structuredClone(daten);
    stoere(kopie);
    await abgelehnt(`Datenbestand: ${punkt}`, () => pruefeDaten(kopie), EingabeFehler);
  }

  // Je eine offene Rechnung und freie Buchung, damit nur der geänderte Wert stört.
  const einfach = leereDaten(ZEIT);
  rechnung(einfach, '200', '2026-12-31');
  buchung(einfach, 'ausgabe', 'Freizeit', '20');
  speichereBudget(einfach, { monat: '2026-12', kategorie: 'Freizeit', betrag: '0' }, null, werk);
  gleich('Datenbestand: Budget 0 ist erlaubt', pruefeDaten(einfach) === einfach, true);
  for (const [punkt, liste, feld, wert] of [
    ['Rechnung mit Betrag 0', 'rechnungen', 'betrag', 0],
    ['Rechnung ohne Empfänger', 'rechnungen', 'empfaenger', ''],
    ['Empfänger nur aus Leerzeichen', 'rechnungen', 'empfaenger', '   '],
    ['Ungültige Zahl gelöschter Rechnungen', 'rechnungen', 'uebersprungen', -1],
    ['Buchung mit Betrag 0', 'buchungen', 'betrag', 0],
    ['Buchung ohne Händler', 'buchungen', 'haendler', ''],
    ['Händler nur aus Leerzeichen', 'buchungen', 'haendler', '   '],
  ]) {
    const kopie = structuredClone(einfach);
    kopie[liste][0][feld] = wert;
    await abgelehnt(`Datenbestand: ${punkt}`, () => pruefeDaten(kopie), EingabeFehler);
  }

  const riesig = leereDaten(ZEIT);
  const vorlage = buchung(riesig, 'ausgabe', 'Wohnen', '999999999.99');
  riesig.buchungen = Array.from({ length: 90073 }, (_, i) => ({ ...vorlage, id: `riesig-${i}` }));
  await abgelehnt('Datenbestand: Summe zu gross für genaue Rappen', () => pruefeDaten(riesig), EingabeFehler);
}

async function pruefeSicherungsablauf() {
  for (const [punkt, gesperrt, soll] of [
    ['Sicherung: Datum erst nach dem Download', false, ['erstellt', 'heruntergeladen', 'Datum gemerkt']],
    ['Sicherung: unterdessen gesperrt, kein Datum', true, ['erstellt']],
  ]) {
    const ablauf = [];
    await sichere({
      erstelle: async () => { ablauf.push('erstellt'); },
      istGesperrt: () => gesperrt,
      lade: () => { ablauf.push('heruntergeladen'); },
      merkeDatum: async () => { ablauf.push('Datum gemerkt'); },
    });
    gleich(punkt, ablauf, soll);
  }

  // Der Speicher versagt beim Lesen oder beim Schreiben, oder ein anderes Fenster war schneller.
  const voll = () => { throw new DOMException('Kein Platz', 'QuotaExceededError'); };
  const versuche = async (pruefeStand, merkeDatum) => {
    const dateien = [];
    const ergebnis = await sichere({
      pruefeStand, merkeDatum,
      erstelle: async () => 'Sicherung', istGesperrt: () => false, lade: (text) => dateien.push(text),
    }).catch((fehler) => ({ geladen: false, problem: fehler }));
    return { ...ergebnis, dateien };
  };
  for (const [punkt, ergebnis] of [
    ['Schreiben scheitert', await versuche(() => {}, voll)],
    ['Lesen scheitert', await versuche(voll, () => {})],
  ]) {
    gleich(`Sicherung, ${punkt}: Datei entsteht trotzdem`, ergebnis.dateien, ['Sicherung']);
    gleich(`Sicherung, ${punkt}: Meldung nennt das Problem`,
      sicherungsMeldung(ergebnis.problem).includes('kann im Moment nichts speichern'), true);
  }
  const neuer = await versuche(() => { throw new KonfliktFehler(false); }, () => {});
  gleich('Sicherung bei neuerem Stand im anderen Fenster: keine Datei', neuer.dateien, []);
  gleich('Sicherung bei neuerem Stand im anderen Fenster: als Konflikt gemeldet',
    neuer.problem instanceof KonfliktFehler, true);
}

async function pruefeWarteschlange() {
  const schlange = neueWarteschlange();
  const ablauf = [];
  await Promise.all(['erste', 'zweite', 'dritte'].map((name) => schlange.reihe(async () => {
    ablauf.push(`${name} beginnt`);
    await Promise.resolve();
    ablauf.push(`${name} fertig`);
  })));
  gleich('Eigene Änderungen ohne Konflikt laufen nacheinander', ablauf, [
    'erste beginnt', 'erste fertig', 'zweite beginnt', 'zweite fertig', 'dritte beginnt', 'dritte fertig',
  ]);

  // Die erste stösst auf einen Konflikt und lädt den neuen Stand, die zweite wartet schon.
  let angewendet = 0;
  const erste = schlange.reihe(async () => {
    schlange.neuGeladen();
    throw new KonfliktFehler(false);
  });
  const zweite = schlange.reihe(async () => { angewendet += 1; });
  await Promise.all([
    abgelehnt('Änderung mit Konflikt', () => erste, KonfliktFehler),
    abgelehnt('Wartende Änderung auf altem Stand', () => zweite, KonfliktFehler),
  ]);
  gleich('Wartende Änderung wurde nicht angewendet', angewendet, 0);
  await schlange.reihe(async () => { angewendet += 1; });
  gleich('Neue Änderung nach dem Konflikt geht wieder', angewendet, 1);
}

function pruefeVorschau() {
  const daten = leereDaten(ZEIT);
  const november = rechnung(daten, '100', '2026-11-30', 'monatlich');
  const vorher = JSON.stringify(daten);
  const tage = (monat) => vorschau(daten, monat, HEUTE).map((v) => v.faellig);
  gleich('Vorschau im künftigen Monat', tage('2027-02'), ['2027-02-28']);
  gleich('Vorschau im laufenden Monat bei offener Novemberrechnung', tage('2026-12'), ['2026-12-30']);
  gleich('Überschuss zählt offene Rechnung und Vorschau je einmal', betraege(daten),
    'CHF 0.00 | CHF 0.00 | CHF 100.00 | CHF −200.00');
  const stand = monatsStand(daten, '2026-12', HEUTE);
  gleich('Vorschau zählt nicht als überfällig oder bald fällig',
    [stand.anzahlUeberfaellig, stand.anzahlBaldFaellig], [1, 0]);
  gleich('Vorschau wird nicht gespeichert', JSON.stringify(daten) === vorher, true);
  bezahleRechnung(daten, november.id, HEUTE, werk);
  gleich('Nach dem Bezahlen: Dezember als echte Rechnung, keine Vorschau', betraege(daten),
    'CHF 0.00 | CHF 100.00 | CHF 100.00 | CHF −200.00');
  gleich('Nach dem Bezahlen: Januar weiterhin einmal', tage('2027-01'), ['2027-01-30']);
}

function mitGeaendertemByte(paket, feld) {
  const bytes = paket[feld].slice();
  bytes[0] ^= 1;
  return { ...paket, [feld]: bytes };
}

async function pruefeTresor() {
  const daten = leereDaten(ZEIT);
  rechnung(daten, '200', '2026-12-31');
  buchung(daten, 'ausgabe', 'Essen gehen', '45.50');
  const tresor = await neuerTresor(PASSWORT);
  const paket = await verschluessle(tresor, daten);
  const geoeffnet = await oeffne(PASSWORT, paket);
  gleich('Ver- und Entschlüsseln ergibt dieselben Daten', geoeffnet.daten, daten);
  gleich('Durchgänge', paket.durchgaenge, 600000);
  gleich('Verfahren', `${tresor.schluessel.algorithm.name} ${tresor.schluessel.algorithm.length}`, 'AES-GCM 256');
  gleich('Schlüssel lässt sich nicht auslesen', tresor.schluessel.extractable, false);
  gleich('Unverschlüsselt sind nur die erlaubten Angaben', Object.keys(paket).sort().join(),
    'durchgaenge,inhalt,iv,salt,version');
  await abgelehnt('Passwort mit 11 Zeichen', () => neuerTresor('12345678901'), TresorFehler);

  const zweites = await verschluessle(tresor, daten);
  gleich('Zweimal Speichern ergibt verschiedene IV', String(paket.iv) !== String(zweites.iv), true);

  const speicher = neuerSpeicher('zahlzeit-pruefung');
  await speicher.loesche();
  try {
    await speicher.schreibe(paket, null);
    await abgelehnt('Falsches Passwort',
      async () => oeffne('falsches Passwort 1', await speicher.lies()), TresorFehler);
    for (const feld of ['inhalt', 'iv', 'salt']) {
      await abgelehnt(`Verändertes Byte in ${feld}`,
        async () => oeffne(PASSWORT, mitGeaendertemByte(await speicher.lies(), feld)), TresorFehler);
    }
    await abgelehnt('Veränderte Durchgänge',
      () => oeffne(PASSWORT, { ...paket, durchgaenge: DURCHGAENGE + 1 }), TresorFehler);
    gleich('Danach sind die gespeicherten Daten unverändert',
      await entschluessle(tresor, await speicher.lies()), daten);

    // Zwei Fenster haben denselben Stand gelesen, beide speichern.
    await speicher.schreibe(zweites, paket.iv);
    const drittes = await verschluessle(tresor, leereDaten(ZEIT));
    await abgelehnt('Zweites Fenster mit altem Stand',
      () => speicher.schreibe(drittes, paket.iv), KonfliktFehler);
    const andererTresor = await neuerTresor('zweites Passwort 1');
    const fremdes = await verschluessle(andererTresor, leereDaten(ZEIT));
    await abgelehnt('Zweites Passwort über vorhandene Daten',
      () => speicher.schreibe(fremdes, null), KonfliktFehler);
    await abgelehnt('Neuerer Stand wird schon beim Lesen erkannt',
      () => speicher.pruefeStand(paket.iv), KonfliktFehler);
    await speicher.pruefeStand(zweites.iv);
    gleich('Aktueller Stand gilt beim Lesen nicht als Konflikt, Daten bleiben lesbar',
      await entschluessle(tresor, await speicher.lies()), daten);
    gleich('Der Stand des ersten Fensters bleibt',
      String((await speicher.lies()).iv), String(zweites.iv));
  } finally {
    await speicher.loesche();
  }

  const sicherung = await schreibeSicherung(tresor, daten);
  gleich('Sicherung enthält «Muster AG» nicht lesbar', sicherung.includes('Muster'), false);
  gleich('Sicherung lässt sich wieder einlesen',
    pruefeDaten(await leseSicherung(sicherung, PASSWORT)), daten);
  await abgelehnt('Sicherung mit falschem Passwort',
    () => leseSicherung(sicherung, 'falsches Passwort 1'), TresorFehler);
  await abgelehnt('Fremde Datei als Sicherung', () => leseSicherung('{"a":1}', PASSWORT), TresorFehler);
  await abgelehnt('Ungültiger Datenbestand', () => pruefeDaten({ version: 1 }), EingabeFehler);
}

// Die gespeicherten Daten lassen sich nicht mehr öffnen, eine Sicherung ist vorhanden.
async function pruefeWiederherstellung() {
  const daten = leereDaten(ZEIT);
  rechnung(daten, '200', '2026-12-31');
  const tresor = await neuerTresor(PASSWORT);
  const sicherung = await schreibeSicherung(tresor, daten);
  const paket = await verschluessle(tresor, daten);
  const speicher = neuerSpeicher('zahlzeit-pruefung');
  for (const [punkt, beschaedigt] of [
    ['ein Byte beschädigt', mitGeaendertemByte(paket, 'inhalt')],
    ['IV fehlt', { ...paket, iv: undefined }],
  ]) {
    await speicher.loesche();
    try {
      await speicher.schreibe(beschaedigt, null);
      const iv = beschaedigt.iv ?? '';
      await abgelehnt(`Wiederherstellen, ${punkt}: Entsperren scheitert`,
        async () => oeffne(PASSWORT, await speicher.lies()), TresorFehler);
      await abgelehnt(`Wiederherstellen, ${punkt}: falsches Passwort der Sicherung`,
        () => ersetzeDurchSicherung(speicher, sicherung, 'falsches Passwort 1', iv), TresorFehler);
      await abgelehnt(`Wiederherstellen, ${punkt}: anderes Fenster war schneller`,
        () => ersetzeDurchSicherung(speicher, sicherung, PASSWORT, new Uint8Array(12)), KonfliktFehler);
      gleich(`Wiederherstellen, ${punkt}: bis dahin nichts ersetzt`,
        String((await speicher.lies()).inhalt) === String(beschaedigt.inhalt), true);
      await ersetzeDurchSicherung(speicher, sicherung, PASSWORT, iv);
      gleich(`Wiederherstellen, ${punkt}: danach mit dem Passwort der Sicherung lesbar`,
        (await oeffne(PASSWORT, await speicher.lies())).daten, daten);
    } finally {
      await speicher.loesche();
    }
  }
}

async function pruefeDialog() {
  const dialog = document.getElementById('dialog');
  const oeffneUndSpeichere = () => {
    let beende;
    const speichern = new Promise((erfuellt, gescheitert) => { beende = { erfuellt, gescheitert }; });
    zeigeDialog({ titel: 'Probe', inhalt: [], loeschen: () => {}, beiOk: () => speichern });
    dialog.querySelector('form').requestSubmit();
    return beende;
  };
  const abbrechen = () => [...dialog.querySelectorAll('button')].find((k) => k.textContent === 'Abbrechen');
  const warte = () => new Promise((erfuellt) => { setTimeout(erfuellt, 0); });
  // Ergibt true, wenn die Seite das Schliessen verhindert.
  const verhindert = (ziel, ereignis) => !ziel.dispatchEvent(ereignis);
  const esc = () => new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

  try {
    const erstes = oeffneUndSpeichere();
    gleich('Während des Speicherns sind alle Schaltflächen gesperrt',
      [...dialog.querySelectorAll('button')].map((k) => k.disabled), [true, true, true]);
    abbrechen().click();
    gleich('Während des Speicherns schliesst Abbrechen nicht', dialog.open, true);
    gleich('Während des Speicherns schliesst Esc nicht',
      [verhindert(document.body, esc()), verhindert(dialog, new Event('cancel', { cancelable: true }))],
      [true, true]);
    erstes.erfuellt();
    await warte();
    gleich('Nach dem Speichern ist der Dialog zu', dialog.open, false);
    gleich('Danach wirkt Esc wieder', verhindert(document.body, esc()), false);

    const zweites = oeffneUndSpeichere();
    zweites.gescheitert(new EingabeFehler('Probe'));
    await warte();
    gleich('Nach einem Fehler bleibt der Dialog offen', dialog.open, true);
    abbrechen().click();
    gleich('Nach einem Fehler geht Abbrechen wieder', dialog.open, false);
  } finally {
    if (dialog.open) dialog.close();
  }
}

function pruefeAnzeige() {
  const name = '<img src=x onerror=alert(1)>';
  const karte = rechnungsKarte(rechnung(leereDaten(ZEIT), '10', HEUTE, 'keine', name), HEUTE);
  document.getElementById('anzeige').append(karte);
  gleich('Empfänger erscheint als Text', karte.querySelector('.name').textContent, name);
  gleich('Daraus entsteht kein Bild', karte.querySelectorAll('img').length, 0);
}

// ---------- Mängel aus Etappe 1 ----------

async function pruefeMaengel() {
  const daten = leereDaten(ZEIT);
  const januar = rechnung(daten, '100', '2027-01-31', 'monatlich');
  const februarId = bezahleRechnung(daten, januar.id, '2027-01-31', werk).folgeId;
  const maerzId = bezahleRechnung(daten, februarId, '2027-02-28', werk).folgeId;
  bezahleRechnung(daten, maerzId, '2027-03-31', werk);
  loescheRechnung(daten, maerzId, werk);
  nimmZahlungZurueck(daten, februarId, werk);
  nimmZahlungZurueck(daten, januar.id, werk);
  gleich('Gelöschter März: nicht in der Vorschau',
    ['2027-02', '2027-03', '2027-04'].flatMap((m) => vorschau(daten, m, HEUTE).map((v) => v.faellig)),
    ['2027-02-28', '2027-04-30']);
  const wiederFebruar = bezahleRechnung(daten, januar.id, '2027-01-31', werk).folgeId;
  bezahleRechnung(daten, wiederFebruar, '2027-02-28', werk);
  gleich('Gelöschter März: nach Januar und Februar folgt der 30.04.2027', offeneDaten(daten), ['2027-04-30']);
  gleich('Gelöschter März: Datenbestand gültig', pruefeDaten(daten) === daten, true);

  // So sah ein Bestand in Etappe 1 aus: Der Februar ist gelöscht, nur die Anzahl ist gemerkt.
  const alt = leereDaten(ZEIT);
  const alte = rechnung(alt, '100', '2027-01-31', 'monatlich');
  alt.version = 1;
  delete alt.ersetztAm;
  delete alte.geloeschteNummern;
  alte.uebersprungen = 1;
  const tresor = await neuerTresor(PASSWORT);
  const geoeffnet = pruefeDaten(await leseSicherung(await schreibeSicherung(tresor, alt), PASSWORT));
  gleich('Bestand der Version 1 öffnet sich', [geoeffnet.version, offeneDaten(geoeffnet)], [5,['2027-01-31']]);
  bezahleRechnung(geoeffnet, alte.id, '2027-01-31', werk);
  gleich('Bestand der Version 1: der gelöschte Februar kommt nicht zurück',
    offeneDaten(geoeffnet), ['2027-03-31']);

  const neue = leereDaten(ZEIT);
  buchung(neue, 'ausgabe', 'Freizeit', '20');
  const andererTresor = await neuerTresor('zweites Passwort 1');
  const sicherung = await schreibeSicherung(andererTresor, neue);
  const speicher = neuerSpeicher('zahlzeit-pruefung');
  await speicher.loesche();
  try {
    const paket = await verschluessle(tresor, daten);
    const geheim = await verschluessle(tresor, { schluessel: SCHLUESSEL });
    await speicher.schreibe(paket, null, { zugang: geheim, ki: geheim });
    const ersetzt = await ersetzeDurchSicherung(speicher, sicherung, 'zweites Passwort 1', paket.iv);
    gleich('Ersetzen auf dem Sperrbildschirm entfernt den Zugangsschlüssel', await speicher.lies('zugang'), null);
    gleich('Es entfernt auch den Schlüssel für die KI', await speicher.lies('ki'), null);
    await abgelehnt('Ersetzten Bestand mit falschem Passwort zurückholen',
      () => holeErsetzten(speicher, 'falsches Passwort 1', ersetzt.iv), TresorFehler);
    const zurueck = await holeErsetzten(speicher, PASSWORT, ersetzt.iv);
    gleich('Ersetzter Bestand lässt sich zurückholen',
      (await oeffne(PASSWORT, await speicher.lies())).daten, daten);
    await holeErsetzten(speicher, 'zweites Passwort 1', zurueck.iv);
    gleich('Der andere Bestand bleibt dabei aufbewahrt',
      (await oeffne('zweites Passwort 1', await speicher.lies())).daten, neue);
  } finally {
    await speicher.loesche();
  }
}

// ---------- Zusammenführen ----------

// Für Änderungen zu einer bestimmten Uhrzeit.
const um = (uhrzeit) => ({ ...werk, zeit: `${HEUTE}T${uhrzeit}:00.000Z` });

const ausgaben = (daten) => formatBetrag(monatsStand(daten, '2026-12', HEUTE).ausgaben);

function zweiGeraete(vorbereiten = () => {}) {
  const basis = leereDaten(ZEIT);
  const eintrag = vorbereiten(basis);
  return { basis, eintrag, a: structuredClone(basis), b: structuredClone(basis) };
}

// Führt in beiden Richtungen und nochmals zusammen, alles muss denselben Bestand ergeben.
function vereine(punkt, a, b, basis) {
  const ergebnis = fuehreZusammen(a, b, basis);
  gleich(`${punkt}: A mit B ergibt dasselbe wie B mit A`,
    gleicherBestand(ergebnis.daten, fuehreZusammen(b, a, basis).daten), true);
  gleich(`${punkt}: nochmals ändert nichts`, [a, b, ergebnis.daten]
    .every((s) => gleicherBestand(fuehreZusammen(ergebnis.daten, s).daten, ergebnis.daten)), true);
  gleich(`${punkt}: Datenbestand gültig`, pruefeDaten(ergebnis.daten) === ergebnis.daten, true);
  return ergebnis;
}

function pruefeZusammenfuehren() {
  const monatliche = (daten) => rechnung(daten, '100', '2027-01-31', 'monatlich');

  for (const [punkt, tagB] of [['am selben Tag', '2026-12-30'], ['an verschiedenen Tagen', '2026-12-31']]) {
    const { a, b, basis, eintrag } = zweiGeraete(monatliche);
    bezahleRechnung(a, eintrag.id, '2026-12-30', um('10:00'));
    bezahleRechnung(b, eintrag.id, tagB, um('10:05'));
    const { daten } = vereine(`Beide bezahlen ${punkt}`, a, b, basis);
    gleich(`Beide bezahlen ${punkt}: genau eine Ausgabe`,
      aktive(daten.buchungen).map((s) => `${formatBetrag(s.betrag)} ${s.datum}`), [`CHF 100.00 ${tagB}`]);
    gleich(`Beide bezahlen ${punkt}: genau eine Folgerechnung`, offeneDaten(daten), ['2027-02-28']);
  }

  for (const [punkt, zeitA, zeitB, soll] of [
    ['A löscht um 10:00, B ändert um 10:05', '10:00', '10:05', ['CHF 60.00']],
    ['A löscht um 10:05, B ändert um 10:00', '10:05', '10:00', []],
    ['Löschen und Ändern zur selben Zeit', '10:00', '10:00', []],
  ]) {
    const { a, b, basis, eintrag } = zweiGeraete((d) => buchung(d, 'ausgabe', 'Freizeit', '50'));
    loescheBuchung(a, eintrag.id, um(zeitA));
    speichereBuchung(b, { ...eintrag, betrag: '60' }, eintrag.id, um(zeitB));
    const { daten, konflikte } = vereine(punkt, a, b, basis);
    gleich(punkt, aktive(daten.buchungen).map((s) => formatBetrag(s.betrag)), soll);
    gleich(`${punkt}: die Buchung wird genannt`, konflikte,
      ['Buchung Test Freizeit vom 10.12.2026, CHF 60.00']);
  }

  {
    const { a, b, basis } = zweiGeraete();
    const lebensmittel = { monat: '2027-01', kategorie: 'Lebensmittel' };
    speichereBudget(a, { ...lebensmittel, betrag: '800' }, null, um('10:00'));
    speichereBudget(b, { ...lebensmittel, betrag: '700' }, null, um('10:05'));
    const { daten } = vereine('Zwei Budgets', a, b, basis);
    gleich('Zwei Budgets für dieselbe Kategorie: das neuere gilt',
      aktive(daten.budgets).map((s) => formatBetrag(s.betrag)), ['CHF 700.00']);
  }

  {
    const { a, b, basis, eintrag } = zweiGeraete(monatliche);
    const februarId = bezahleRechnung(a, eintrag.id, HEUTE, um('10:00')).folgeId;
    bezahleRechnung(a, februarId, HEUTE, um('10:01'));
    bezahleRechnung(b, eintrag.id, HEUTE, um('10:05'));
    const { daten } = vereine('A bezahlt Januar und Februar, B später nur Januar', a, b, basis);
    gleich('A bezahlt Januar und Februar, B später nur Januar: beide Zahlungen bleiben',
      [aktive(daten.buchungen).length, offeneDaten(daten)], [2, ['2027-03-31']]);
  }

  for (const [punkt, zeitA, zeitB, soll] of [
    ['A nimmt Januar zurück, B bezahlt danach Februar', '10:00', '10:05', [2, ['2027-03-31']]],
    ['B bezahlt Februar, A nimmt danach Januar zurück', '10:05', '10:00', [0, ['2027-01-31']]],
  ]) {
    let februarId;
    const { a, b, basis, eintrag } = zweiGeraete((d) => {
      const januar = monatliche(d);
      februarId = bezahleRechnung(d, januar.id, HEUTE, werk).folgeId;
      return januar;
    });
    nimmZahlungZurueck(a, eintrag.id, um(zeitA));
    bezahleRechnung(b, februarId, HEUTE, um(zeitB));
    const { daten, konflikte } = vereine(punkt, a, b, basis);
    gleich(`${punkt}: die Reihe gilt vom Gerät mit der neusten Änderung`,
      [aktive(daten.buchungen).length, offeneDaten(daten)], soll);
    gleich(`${punkt}: wird gemeldet`, konflikte.some((text) => text.includes('Muster AG')), true);
  }

  {
    // Beide erzeugen dieselbe Kennung für den 28.02., aber mit verschiedenem Ausgangstag.
    const punkt = 'A bezahlt Januar und Februar, B verschiebt den Januar auf den 30.';
    const { a, b, basis, eintrag } = zweiGeraete(monatliche);
    const februarId = bezahleRechnung(a, eintrag.id, HEUTE, um('10:00')).folgeId;
    bezahleRechnung(a, februarId, HEUTE, um('10:01'));
    speichereRechnung(b, { ...eintrag, betrag: '100', faellig: '2027-01-30' }, eintrag.id, um('10:05'));
    bezahleRechnung(b, eintrag.id, HEUTE, um('10:06'));
    const { daten, konflikte } = vereine(punkt, a, b, basis);
    gleich(`${punkt}: die ganze Reihe gilt von B`,
      [aktive(daten.buchungen).length, offeneDaten(daten)], [1, ['2027-02-28']]);
    gleich(`${punkt}: wird gemeldet`, konflikte.some((text) => text.includes('ganze Reihe')), true);
    bezahleRechnung(daten, februarId, HEUTE, um('11:00'));
    gleich(`${punkt}: danach folgt der 30.03.`, offeneDaten(daten), ['2027-03-30']);
  }

  {
    // Eine verschobene Folgerechnung hat zu Recht einen anderen Ausgangstag.
    const punkt = 'A ändert den Betrag im Januar, B verschiebt den Februar';
    let februarId;
    const { a, b, basis, eintrag } = zweiGeraete((d) => {
      const januar = monatliche(d);
      februarId = bezahleRechnung(d, januar.id, HEUTE, werk).folgeId;
      return januar;
    });
    speichereRechnung(a, { ...eintrag, betrag: '110' }, eintrag.id, um('10:00'));
    speichereRechnung(b, {
      ...b.rechnungen.find((r) => r.id === februarId), betrag: '100', faellig: '2027-02-15',
    }, februarId, um('10:05'));
    const { daten, konflikte } = vereine(punkt, a, b, basis);
    gleich(`${punkt}: beides bleibt, kein Widerspruch`,
      [ausgaben(daten), offeneDaten(daten), konflikte], ['CHF 110.00', ['2027-02-15'], []]);
  }

  {
    // Online gilt seit 11:00 eine Sicherung für alle, dieses Gerät erfasste um 10:00 etwas.
    const online = { ...leereDaten(ZEIT), ersetztAm: um('11:00').zeit };
    buchung(online, 'ausgabe', 'Freizeit', '50');
    const lokal = leereDaten(ZEIT);
    speichereBuchung(lokal, {
      art: 'ausgabe', haendler: 'Test', betrag: '80', datum: HEUTE, kategorie: 'Freizeit', notiz: '',
    }, null, um('10:00'));
    const verbinde = (basis) => waehleStand(lokal, online, basis, 'erstmals', um('12:00').zeit).daten;
    const erstmals = verbinde(null);
    gleich('Unabhängiges Gerät verbinden: Auch ältere eigene Einträge bleiben', ausgaben(erstmals), 'CHF 130.00');
    gleich('Unabhängiges Gerät verbinden: Sie bleiben auch beim nächsten Abgleich',
      ausgaben(fuehreZusammen(erstmals, online).daten), 'CHF 130.00');
    gleich('Früher verbundenes Gerät: Ersetzte gemeinsame Einträge kommen nicht zurück',
      ausgaben(verbinde(structuredClone(lokal))), 'CHF 50.00');
    gleich('Früher verbundenes Gerät: Nie gemeinsame Einträge bleiben',
      ausgaben(verbinde(leereDaten(ZEIT))), 'CHF 130.00');
  }

  {
    // Die Uhr von B geht nach. Die Änderung folgt trotzdem auf jene, die B schon kennt.
    const { basis, eintrag, b } = zweiGeraete((d) => speichereBuchung(d, {
      art: 'ausgabe', haendler: 'Test', betrag: '50', datum: HEUTE, kategorie: 'Freizeit', notiz: '',
    }, null, um('12:00')));
    speichereBuchung(b, { ...eintrag, betrag: '60' }, eintrag.id, um('09:00'));
    gleich('Änderung mit nachgehender Uhr gilt', ausgaben(fuehreZusammen(basis, b).daten), 'CHF 60.00');
  }
}

// ---------- Abgleich ----------

// Verhält sich wie GitHub: Ein veralteter «sha» wird abgelehnt, der Inhalt kommt nur mit «raw».
function neuesTestGithub() {
  const github = {
    datei: null, privat: true, offline: false, schluessel: SCHLUESSEL, anfragen: 0, gesendet: [],
    adressen: new Set(), vorDerAntwort: null, vorDemSchreiben: null,
  };
  const antworte = (status, inhalt = '') => new Response(inhalt, { status });
  github.netz = async (adresse, { method, headers, body }) => {
    if (github.offline) throw new TypeError('Kein Netz');
    github.anfragen += 1;
    github.adressen.add(adresse);
    await github.vorDerAntwort?.();
    if (headers.Authorization !== `Bearer ${github.schluessel}`) return antworte(401);
    if (!adresse.endsWith('/contents/zahlzeit.json')) {
      return github.privat === null ? antworte(500) : antworte(200, JSON.stringify({ private: github.privat }));
    }
    if (method === 'GET') {
      if (github.datei === null) return antworte(404);
      return antworte(200, headers.Accept.includes('raw') ? github.datei : '{"content":""}');
    }
    github.gesendet.push(body);
    await github.vorDemSchreiben?.();
    const { content, sha } = JSON.parse(body);
    const jetziger = github.datei === null
      ? undefined : await gitSha(new TextEncoder().encode(github.datei));
    if (sha !== jetziger) return antworte(409);
    github.datei = atob(content);
    return antworte(200, '{}');
  };
  return github;
}

function neuesGeraet(github, tresor, daten = leereDaten(ZEIT)) {
  const geraet = { daten: structuredClone(daten), basis: null, konflikte: [], schluessel: SCHLUESSEL };
  geraet.gleicheAb = async (weitere = {}) => {
    const ergebnis = await gleicheAb({
      github: neuesGithub({ konto: 'test', bereich: 'daten', schluessel: geraet.schluessel }, github.netz),
      tresor, basis: geraet.basis, zeit: ZEIT,
      uebernimm: async (arbeit) => {
        const neu = arbeit(geraet.daten);
        geraet.daten = structuredClone(neu.daten);
        return neu;
      },
      ...weitere,
    });
    geraet.basis = structuredClone(ergebnis.daten);
    geraet.konflikte = ergebnis.konflikte;
  };
  return geraet;
}

const fehlerart = (arbeit) => arbeit().then(() => 'kein Fehler', (fehler) => fehler.art ?? String(fehler));

async function pruefeAbgleich() {
  const tresor = await neuerTresor(PASSWORT);
  const github = neuesTestGithub();
  const [a, b] = [neuesGeraet(github, tresor), neuesGeraet(github, tresor)];
  await a.gleicheAb({ neuAnlegen: true });
  await b.gleicheAb();
  buchung(a.daten, 'ausgabe', 'Lebensmittel', '50');
  buchung(b.daten, 'ausgabe', 'Lebensmittel', '80');
  await a.gleicheAb();
  await b.gleicheAb();
  await a.gleicheAb();
  gleich('A erfasst 50, B erfasst 80: Ausgaben auf beiden Geräten',
    [a, b].map((g) => ausgaben(g.daten)), ['CHF 130.00', 'CHF 130.00']);
  gleich('Verschiedene Einträge sind kein Konflikt', [...a.konflikte, ...b.konflikte], []);
  const bisher = github.gesendet.length;
  await a.gleicheAb();
  gleich('Ist nichts neu, wird nichts hochgeladen', github.gesendet.length, bisher);

  // B schreibt genau zwischen dem Lesen und dem Hochladen von A.
  buchung(a.daten, 'ausgabe', 'Freizeit', '1');
  buchung(b.daten, 'ausgabe', 'Freizeit', '2');
  github.vorDemSchreiben = async () => {
    github.vorDemSchreiben = null;
    await b.gleicheAb();
  };
  await a.gleicheAb();
  await b.gleicheAb();
  gleich('Schreibt B zwischen Lesen und Hochladen von A, bleiben beide Änderungen',
    [a, b].map((g) => ausgaben(g.daten)), ['CHF 133.00', 'CHF 133.00']);

  rechnung(a.daten, '10', '2027-01-31');
  Object.assign(a.daten.einstellungen, { farbe: 'dunkel', letzteSicherung: HEUTE });
  await a.gleicheAb();
  gleich('Hochgeladen ist nichts lesbar', ['Muster AG', SCHLUESSEL, PASSWORT]
    .filter((text) => github.gesendet.some((g) => g.includes(text) || atob(JSON.parse(g).content).includes(text))), []);
  gleich('Änderungsnachricht ist ein fester Text',
    [...new Set(github.gesendet.map((g) => JSON.parse(g).message))], ['Zahlzeit']);
  gleich('Der Zugangsschlüssel steht nie in der Adresse',
    [...github.adressen].some((adresse) => adresse.includes(SCHLUESSEL)), false);
  const online = await leseSicherung(github.datei, PASSWORT);
  gleich('Farbwahl und Sicherungsdatum werden nicht hochgeladen',
    [online.einstellungen.farbe, online.einstellungen.letzteSicherung], ['auto', null]);

  github.datei = await schreibeSicherung(tresor, leereDaten(ZEIT));
  github.gesendet = [];
  github.vorDemSchreiben = async () => { github.datei = await schreibeSicherung(tresor, leereDaten(ZEIT)); };
  gleich('Schreiben immer andere: Abbruch nach fünf Versuchen',
    [await fehlerart(() => a.gleicheAb()), github.gesendet.length], ['versuche', 5]);
  github.vorDemSchreiben = null;

  const gross = leereDaten(ZEIT);
  for (let i = 0; i < 5; i += 1) buchung(gross, 'ausgabe', 'Sonstiges', '1').notiz = 'x'.repeat(200000);
  github.datei = await schreibeSicherung(tresor, gross);
  const leeres = neuesGeraet(github, tresor);
  await leeres.gleicheAb();
  gleich('Datei über 1 MB ist lesbar',
    [github.datei.length > 1024 * 1024, ausgaben(leeres.daten)], [true, 'CHF 5.00']);

  gleich('Kennung von GitHub an einem bekannten Beispiel',
    await gitSha(new TextEncoder().encode('hello world\n')), '3b18e512dba79e4c8300dd08aeb37f8e728b8dad');
  await abgelehnt('Adresse statt Name des Bereichs',
    () => leseZugang({ konto: 'test', bereich: 'test/daten', schluessel: SCHLUESSEL }), EingabeFehler);
  const pat = 'github_pat_erfunden123';
  for (const [punkt, angaben] of [
    ['Zugangsschlüssel in beiden Feldern', { konto: 'test', bereich: pat, schluessel: pat }],
    ['Zugangsschlüssel nur beim Bereich', { konto: 'test', bereich: 'ghp_erfunden123', schluessel: SCHLUESSEL }],
    ['Zugangsschlüssel ohne üblichen Anfang beim Bereich', { konto: 'test', bereich: SCHLUESSEL, schluessel: SCHLUESSEL }],
    ['Zugangsschlüssel beim Konto', { konto: SCHLUESSEL, bereich: 'daten', schluessel: SCHLUESSEL }],
  ]) await abgelehnt(punkt, () => leseZugang(angaben), EingabeFehler);
  gleich('Richtige Angaben werden angenommen',
    leseZugang({ konto: 'test', bereich: 'daten', schluessel: pat }),
    { konto: 'test', bereich: 'daten', schluessel: pat });
}

async function pruefeAbgleichFehler() {
  const tresor = await neuerTresor(PASSWORT);
  const lokal = leereDaten(ZEIT);
  buchung(lokal, 'ausgabe', 'Freizeit', '50');
  const fremde = await schreibeSicherung(await neuerTresor('zweites Passwort 1'), leereDaten(ZEIT));
  const meldungen = new Set();
  for (const [punkt, stoere, soll] of [
    ['Öffentlicher Bereich', (github) => { github.privat = false; }, 'oeffentlich'],
    ['Bereich nicht prüfbar', (github) => { github.privat = null; }, 'ungeprueft'],
    ['Falscher oder abgelaufener Schlüssel', (_, geraet) => { geraet.schluessel = 'falscherZugang1'; }, 'schluessel'],
    ['Fehlende Datei', (github) => { github.datei = null; }, 'fehlt'],
    ['Online mit anderem Passwort', (github) => { github.datei = fremde; }, 'passwort'],
    ['Kein Internet', (github) => { github.offline = true; }, 'offline'],
  ]) {
    const github = neuesTestGithub();
    github.datei = await schreibeSicherung(tresor, leereDaten(ZEIT));
    const geraet = neuesGeraet(github, tresor, lokal);
    stoere(github, geraet);
    const { datei } = github;
    let fehler = null;
    try {
      await geraet.gleicheAb();
    } catch (f) {
      fehler = f;
    }
    zeile(punkt, fehler?.art === soll, soll, `${fehler?.art}: ${fehler?.message}`);
    meldungen.add(fehler?.message);
    gleich(`${punkt}: lokal und online unverändert, nichts hochgeladen`,
      [JSON.stringify(geraet.daten) === JSON.stringify(lokal), github.datei === datei, github.gesendet.length],
      [true, true, 0]);
  }
  gleich('Jeder Fehler hat eine eigene Meldung', meldungen.size, 6);
  await abgelehnt('Verbinden mit falschem Passwort',
    () => oeffneOnline(fremde, 'falsches Passwort 1'), TresorFehler);

  // Auch vor dem allerersten Hochladen.
  const github = neuesTestGithub();
  github.privat = false;
  await fehlerart(() => neuesGeraet(github, tresor, lokal).gleicheAb({ neuAnlegen: true }));
  gleich('Erstes Hochladen in einen öffentlichen Bereich: nichts gesendet',
    [github.datei, github.gesendet.length], [null, 0]);
}

async function pruefeSicherungUndAbgleich() {
  const tresor = await neuerTresor(PASSWORT);
  const github = neuesTestGithub();
  const [a, b] = [neuesGeraet(github, tresor), neuesGeraet(github, tresor)];
  buchung(a.daten, 'ausgabe', 'Freizeit', '50');
  const sicherung = await schreibeSicherung(tresor, a.daten);
  const erfasse = (geraet, betrag, uhrzeit) => speichereBuchung(geraet.daten, {
    art: 'ausgabe', haendler: 'Test', betrag, datum: HEUTE, kategorie: 'Freizeit', notiz: '',
  }, null, um(uhrzeit));
  erfasse(a, '80', '09:00');
  await a.gleicheAb({ neuAnlegen: true });
  await b.gleicheAb();
  // B ändert noch etwas, bevor A die Sicherung für alle gelten lässt.
  erfasse(b, '5', '10:00');
  a.daten = pruefeDaten(await leseSicherung(sicherung, PASSWORT));
  await a.gleicheAb({ art: 'lokal', zeit: um('11:00').zeit });
  await b.gleicheAb();
  gleich('Sicherung gilt für alle: B bringt nichts zurück',
    [a, b].map((g) => ausgaben(g.daten)), ['CHF 50.00', 'CHF 50.00']);
  erfasse(b, '20', '12:00');
  await b.gleicheAb();
  await a.gleicheAb();
  gleich('Sicherung gilt für alle: Spätere Änderungen bleiben',
    [a, b].map((g) => ausgaben(g.daten)), ['CHF 70.00', 'CHF 70.00']);
  a.daten = pruefeDaten(await leseSicherung(sicherung, PASSWORT));
  await a.gleicheAb({ art: 'online' });
  gleich('Online-Stand holen ersetzt die Sicherung', ausgaben(a.daten), 'CHF 70.00');

  const speicher = neuerSpeicher('zahlzeit-pruefung');
  await speicher.loesche();
  try {
    const paket = await verschluessle(tresor, a.daten);
    await speicher.schreibe(paket, null);
    gleich('Ohne eingerichteten Abgleich ist nichts anzuhalten',
      await haltAbgleichAn(speicher, tresor), [{}, null]);
    const zugang = { konto: 'test', bereich: 'daten', schluessel: SCHLUESSEL, pause: false };
    await speicher.schreibe(null, paket.iv, { zugang: await verschluessle(tresor, zugang) });
    gleich('Der Zugangsschlüssel ist im Speicher nicht lesbar',
      new TextDecoder().decode((await speicher.lies('zugang')).inhalt).includes(SCHLUESSEL), false);
    const angehalten = await haltAbgleichAn(speicher, tresor);
    await speicher.schreibe(null, paket.iv, ...angehalten);
    gleich('Das Anhalten wird gespeichert',
      await entschluessle(tresor, await speicher.lies('zugang')), { ...zugang, pause: true });
    await speicher.schreibe(null, paket.iv, { zugang: null });
    await abgelehnt('Anhalten bringt einen unterdessen entfernten Zugangsschlüssel nicht zurück',
      () => speicher.schreibe(null, paket.iv, ...angehalten), ZugangFehler);
    gleich('Der Zugangsschlüssel bleibt entfernt', await speicher.lies('zugang'), null);
  } finally {
    await speicher.loesche();
  }
}

// ---------- Bedienung der App ----------

const warte = (ms) => new Promise((erfuellt) => { setTimeout(erfuellt, ms); });

async function warteBis(was, bedingung) {
  for (let i = 0; i < 1000; i += 1) {
    if (await bedingung()) return;
    await warte(20);
  }
  throw new Error(`Vergeblich gewartet: ${was}`);
}

// Bedient die echte App wie ein Benutzer, mit Testdatenbank und nachgestelltem GitHub.
async function mitApp(github, { daten, zugang, basis, uhr, abo }, arbeit) {
  const speicher = neuerSpeicher('zahlzeit-pruefung');
  await speicher.loesche();
  const tresor = await neuerTresor(PASSWORT);
  await speicher.schreibe(await verschluessle(tresor, daten), null, {
    zugang: await verschluessle(tresor, zugang), basis: await verschluessle(tresor, basis),
  });
  const rahmen = document.createElement('div');
  rahmen.hidden = true;
  for (const id of ['sperre', 'app', 'monat-text', 'inhalt', 'navigation', 'meldung']) {
    const teil = document.createElement('div');
    teil.id = id;
    rahmen.append(teil);
  }
  document.body.append(rahmen);
  const dialog = document.getElementById('dialog');
  const teil = (id) => rahmen.querySelector(`#${id}`);
  const finde = (text) => [...rahmen.querySelectorAll('button'), ...dialog.querySelectorAll('button')]
    .find((k) => k.textContent === text);
  const app = {
    speicher, tresor, dialog, finde, inhalt: teil('inhalt'),
    text: () => teil('inhalt').textContent,
    absaetze: () => [...teil('inhalt').querySelectorAll('p')].map((p) => p.textContent),
    klicke: (text) => {
      if (!finde(text)) throw new Error(`Schaltfläche fehlt: ${text}`);
      finde(text).click();
    },
    // Füllt die Felder des Dialogs der Reihe nach aus und bestätigt.
    bestaetige: (...werte) => {
      const felder = dialog.querySelectorAll('input');
      werte.forEach((wert, i) => { felder[i].value = wert; });
      dialog.querySelector('form').requestSubmit();
    },
    dialogZu: () => warteBis('Dialog schliesst sich', () => !dialog.open),
    zugang: async () => {
      const paket = await speicher.lies('zugang');
      return paket && entschluessle(tresor, paket);
    },
  };
  const sperrformular = () => teil('sperre').querySelector('form');
  // Entsperrt und öffnet «Mehr».
  app.entsperre = async () => {
    await warteBis('Sperrbildschirm', sperrformular);
    sperrformular().querySelector('input').value = PASSWORT;
    sperrformular().requestSubmit();
    await warteBis('Entsperren', app.text);
    app.klicke('Mehr');
  };
  app.sperre = richtePruefungEin(speicher, github.netz, uhr, abo);
  try {
    await app.entsperre();
    await arbeit(app);
  } finally {
    app.sperre();
    await warteBis('Sperrbildschirm am Schluss', sperrformular);
    rahmen.remove();
    await speicher.loesche();
  }
}

// Fängt die Datei ab, die beim Herunterladen entstünde.
async function fangeDownload(arbeit) {
  const { createObjectURL } = URL;
  const { click } = HTMLAnchorElement.prototype;
  let datei = null;
  URL.createObjectURL = (inhalt) => { datei = inhalt; return createObjectURL.call(URL, inhalt); };
  HTMLAnchorElement.prototype.click = () => {};
  try {
    arbeit();
    await warteBis('Datei der Sicherung', () => datei);
    return await datei.text();
  } finally {
    URL.createObjectURL = createObjectURL;
    HTMLAnchorElement.prototype.click = click;
  }
}

const testZugang = (pause) => ({ konto: 'test', bereich: 'daten', schluessel: SCHLUESSEL, pause });

async function pruefeAppMitPause() {
  const github = neuesTestGithub();
  github.datei = await schreibeSicherung(await neuerTresor(PASSWORT), leereDaten(ZEIT));
  const daten = leereDaten(ZEIT);
  buchung(daten, 'ausgabe', 'Freizeit', '50');
  await mitApp(github, { daten, zugang: testZugang(true), basis: leereDaten(ZEIT) }, async (app) => {
    await warteBis('Lage des Abgleichs', () => app.text().includes('Angehalten'));
    await warte(500);
    gleich('App: Nach dem Entsperren bleibt der Abgleich angehalten, keine Anfrage', github.anfragen, 0);
    gleich('App: Hinweis zum Passwort unter «Mehr»', app.absaetze().filter((p) => p.includes('Passwort')),
      ['Eine neue Sicherung wird mit deinem jetzigen Passwort verschlüsselt. '
        + 'Ältere öffnen sich mit dem Passwort, das beim Herunterladen galt.']);

    const text = await fangeDownload(() => app.klicke('Sicherung herunterladen'));
    const sicherung = await leseSicherung(text, PASSWORT);
    gleich('App: Die heruntergeladene Sicherung enthält die Daten', ausgaben(pruefeDaten(sicherung)), 'CHF 50.00');
    gleich('App: Sie enthält den Zugangsschlüssel auch entschlüsselt nicht',
      [JSON.stringify(sicherung).includes(SCHLUESSEL), Object.keys(sicherung).sort()],
      [false, Object.keys(leereDaten(ZEIT)).sort()]);
    await warteBis('Datum der Sicherung', () => app.text().includes('Letzte Sicherung heruntergeladen'));

    // Der alte Zugangsschlüssel ist abgelaufen.
    github.schluessel = 'neuerZugang123';
    app.klicke('Neuen Zugangsschlüssel eingeben');
    app.bestaetige(github.schluessel);
    await app.dialogZu();
    gleich('App: Neuer Zugangsschlüssel während der Pause, sie bleibt bestehen',
      [await app.zugang(), github.gesendet.length], [{ ...testZugang(true), schluessel: github.schluessel }, 0]);

    github.datei = null;
    app.klicke('Sicherung gilt für alle Geräte');
    app.bestaetige();
    await warteBis('Fehler im Dialog', () => app.dialog.querySelector('.fehler')?.textContent);
    await warteBis('Abbrechen', () => !app.finde('Abbrechen').disabled);
    app.klicke('Abbrechen');
    app.klicke('Daten neu hochladen');
    app.bestaetige();
    await app.dialogZu();
    const online = github.datei && await leseSicherung(github.datei, PASSWORT);
    gleich('App: Verschwundene Datei entsteht auch während der Pause neu und gilt für alle',
      [online && ausgaben(online), Boolean(online?.ersetztAm), (await app.zugang()).pause],
      ['CHF 50.00', true, false]);

    app.klicke('Abgleich beenden');
    app.bestaetige();
    await app.dialogZu();
    gleich('App: Abgleich beenden entfernt den Zugangsschlüssel', await app.zugang(), null);
    gleich('App: Danach steht unter «Mehr», dass bei GitHub noch ein Stand liegt',
      [app.text().includes('bleibt bei GitHub, bis du ihn dort löschst'), app.text().includes('Daten liegen nur in diesem Browser')],
      [true, false]);
  });
}

async function pruefeAppMitKonflikt() {
  const { a, b, basis, eintrag } = zweiGeraete((d) => buchung(d, 'ausgabe', 'Freizeit', '50'));
  speichereBuchung(a, { ...eintrag, betrag: '60' }, eintrag.id, um('10:00'));
  buchung(a, 'ausgabe', 'Lebensmittel', '1');
  speichereBuchung(b, { ...eintrag, betrag: '70' }, eintrag.id, um('10:05'));
  const github = neuesTestGithub();
  await mitApp(github, { daten: a, zugang: testZugang(true), basis }, async (app) => {
    await warteBis('Lage des Abgleichs', () => app.text().includes('Angehalten'));
    // Die Online-Datei braucht den Tresor dieses Geräts, darum beginnt der Abgleich erst jetzt.
    github.datei = await schreibeSicherung(app.tresor, b);
    const iv = async () => (await app.speicher.lies()).iv;
    await app.speicher.schreibe(null, await iv(), { zugang: await verschluessle(app.tresor, testZugang(false)) });
    github.vorDemSchreiben = () => { throw new TypeError('Kein Netz'); };
    app.sperre();
    await app.entsperre();
    await warteBis('Abbruch beim Hochladen', () => app.text().includes('Offline.'));
    gleich('App: Konflikt wird auch gemeldet, wenn das Hochladen scheitert',
      app.absaetze().some((p) => p.startsWith('Auf zwei Geräten verschieden geändert: Buchung Test Freizeit')), true);

    // Ein anderes Fenster beendet den Abgleich, während hier hochgeladen wird.
    github.vorDemSchreiben = async () => app.speicher.schreibe(null, await iv(), { zugang: null });
    app.klicke('Jetzt abgleichen');
    await warteBis('Ende des Abgleichs', () => app.finde('Abgleich einrichten'));
    gleich('App: Im anderen Fenster beendet, der Zugangsschlüssel kommt nicht zurück',
      [github.gesendet.length, await app.zugang()], [2, null]);

    github.anfragen = 0;
    app.klicke('Abgleich einrichten');
    app.bestaetige('test', 'github_pat_erfunden123', 'github_pat_erfunden123');
    await warteBis('Ablehnung im Dialog', () => app.dialog.querySelector('.fehler').textContent);
    await warteBis('Abbrechen', () => !app.finde('Abbrechen').disabled);
    gleich('App: Mit einem Zugangsschlüssel als Bereichsname wird nichts gesendet', github.anfragen, 0);

    // Gesperrt, während die Einrichtung auf die erste Antwort wartet.
    let antworte;
    github.vorDerAntwort = () => new Promise((erfuellt) => { antworte = erfuellt; });
    app.bestaetige('test', 'daten', SCHLUESSEL);
    await warteBis('Anfrage der Einrichtung', () => antworte);
    app.sperre();
    antworte();
    await warte(300);
    gleich('App: Nach dem Sperren fragt die Einrichtung nicht weiter', github.anfragen, 1);
  });
}

// ---------- Kontoauszug ----------

const KOPF = ['Datum', 'Buchungstext', 'Whg', 'Betrag Detail', 'ZKB-Referenz', 'Referenznummer',
  'Belastung CHF', 'Gutschrift CHF', 'Valuta', 'Saldo CHF', 'Zahlungszweck', 'Details'];
const KARTE = 'Einkauf ZKB Visa Debit Card Nr. xxxx 0000, ';

const feste = (tag, text, referenz, belastung, gutschrift, saldo, zweck = '') => (
  [tag, text, '', '', referenz, '', belastung, gutschrift, tag, saldo, zweck, '']);
const unterzeile = (text, betrag) => ['', text, 'CHF', betrag, '', '', '', '', '', '', '', ''];
const alsCsv = (zeilen, kopf = KOPF) => `﻿${[kopf, ...zeilen]
  .map((felder) => felder.map((wert) => `"${wert.replaceAll('"', '""')}"`).join(';')).join('\r\n')}\r\n`;

const SAMMEL = feste('31.01.2027', 'Belastungen Mobile Banking (2)', 'L0001', '250.00', '', '5500.00');
const VERSICHERUNG = unterzeile('Muster Versicherung, 8000 Zürich', '200.00');
const LADEN = feste('29.01.2027', `${KARTE}Testladen Basel 4051`, 'L0002', '80.00', '', '5750.00');
const MIETE = feste('24.01.2027', 'Belastung Dauerauftrag: Muster Immobilien', 'L0005', '1500.00', '', '800.00');
const AELTERE = [
  LADEN,
  feste('28.01.2027', 'Gutschrift TWINT: Beispiel, Anna +41790000000', 'L0003', '', '30.00', '5830.00'),
  feste('25.01.2027', 'Gutschrift Salär: Muster AG', 'L0004', '', '5000.00', '5800.00'),
  MIETE,
];
const BEISPIEL = [
  SAMMEL, VERSICHERUNG, unterzeile('Muster Verein', '50.00'),
  ['30.01.2027', `${KARTE}Testladen Basel 4051`, '', '', '', '', '12.50', '', '', '', '', ''],
  ...AELTERE,
];
const SUMME_FALSCH = [SAMMEL, VERSICHERUNG, unterzeile('Muster Verein', '40.00'), ...AELTERE];

const januar = (daten) => betraege(daten, '2027-01', '2027-01-31');
const NUR_AUSZUG = 'CHF 5’030.00 | CHF 1’830.00 | CHF 0.00 | CHF 3’200.00';
const satz = (daten, id) => daten.buchungen.find((b) => b.id === id);

function liesEin(daten, zeilen, uhrzeit = '10:00', waehle = () => {}) {
  const wahl = neueWahl();
  waehle(wahl);
  const stand = uebernehmeAuszug(daten, leseAuszug(alsCsv(zeilen)), wahl, um(uhrzeit));
  pruefeDaten(daten);
  return stand;
}

// Beantwortet jede Frage mit dem ersten Treffer. Eine Antwort kann die nächste Frage auslösen.
function mitTreffern(daten, zeilen) {
  return (wahl) => {
    for (;;) {
      const { fragen } = uebernehmeAuszug(structuredClone(daten), leseAuszug(alsCsv(zeilen)), wahl, um('09:00'));
      const frage = fragen.find((f) => f.antwort === null);
      if (!frage) return;
      wahl.antworten.set(frage.posten.id, frage.treffer[0].wert);
    }
  };
}

function meldungVon(text) {
  try {
    leseAuszug(text);
    return 'angenommen';
  } catch (fehler) {
    return fehler instanceof EingabeFehler ? fehler.message : `Falsche Art: ${fehler}`;
  }
}

function pruefeAuszugLesen() {
  const zweck = 'Teil 1; Teil 2\r\nmit "Zeichen"';
  const mitZweck = [...LADEN.slice(0, 10), zweck, ''];
  gleich('Auszug: Strichpunkt, Zeilenumbruch und Anführungszeichen im Feld',
    leseAuszug(alsCsv([mitZweck])).posten[0].notiz, zweck);
  const mit = (zeile_, stelle, wert) => zeile_.map((w, i) => (i === stelle ? wert : w));
  for (const [punkt, text, zeilennummer] of [
    ['falsche Kopfzeile', alsCsv(BEISPIEL, mit(KOPF, 1, 'Text')), 1],
    ['Datum 31.02.2027 nach mehrzeiligem Feld', alsCsv([mitZweck, mit(MIETE, 0, '31.02.2027')]), 4],
    ['Betrag 12.345', alsCsv([LADEN, mit(MIETE, 6, '12.345')]), 3],
    ['doppelte Referenz', alsCsv([LADEN, LADEN]), 3],
    ['Belastung und Gutschrift zugleich', alsCsv([mit(LADEN, 7, '1.00')]), 2],
    ['feste Buchung ohne Saldo', alsCsv([mit(LADEN, 9, '')]), 2],
    ['Unterzeile ohne Buchung', alsCsv([VERSICHERUNG]), 2],
    ['fehlendes Anführungszeichen', alsCsv([LADEN]).replace(/"\r\n$/, '\r\n'), 2],
  ]) {
    const meldung = meldungVon(text);
    gleich(`Auszug abgelehnt, ${punkt}: Zeile genannt, kein Inhalt`,
      [meldung.split(':')[0], /31\.02|12\.345|Testladen|L000/.test(meldung)], [`Zeile ${zeilennummer}`, false]);
  }
  gleich('Auszug: Saldokette geht auf', leseAuszug(alsCsv(BEISPIEL)).luecken, []);
  gleich('Auszug: fehlt L0003, wird ab Zeile 6 gewarnt',
    leseAuszug(alsCsv(BEISPIEL.filter((z) => z[4] !== 'L0003'))).luecken, [6]);

  const viele = Array.from({ length: 1000 }, (_, i) => feste(
    `${String(28 - (i % 28)).padStart(2, '0')}.01.2027`, `${KARTE}Laden ${i % 200} Basel 4051`,
    `V${i}`, '1.00', '', `${i}.00`,
  ));
  const beginn = performance.now();
  const stand = liesEin(leereDaten(ZEIT), viele);
  const dauer = Math.round(performance.now() - beginn);
  zeile('Auszug mit 1’000 Zeilen lesen und auswerten', stand.neue === 1000 && dauer <= 3000,
    '1000 neue in höchstens 3000 ms', `${stand.neue} neue in ${dauer} ms`);
}

function pruefeAuszugUebernehmen() {
  const daten = leereDaten(ZEIT);
  const erster = liesEin(daten, BEISPIEL);
  gleich('Auszug in leeren Bestand: 6 neue, 1 vorläufige', [erster.neue, erster.vorlaeufige], [6, 1]);
  gleich('Auszug: Vorschau nennt Einnahmen und Ausgaben', [erster.einnahmen, erster.ausgaben], [503000, 183000]);
  gleich('Auszug: Januar 2027', januar(daten), NUR_AUSZUG);
  gleich('Auszug: Händlernamen', aktive(daten.buchungen).map((b) => b.haendler).sort(),
    ['Beispiel, Anna', 'Muster AG', 'Muster Immobilien', 'Muster Verein', 'Muster Versicherung, Zürich', 'Testladen Basel']);
  gleich('Auszug: Salär ist Einkommen, TWINT bitte prüfen', ['zkb/L0004', 'zkb/L0003'].map((id) => satz(daten, id).kategorie)
    .concat(erster.gruppen.filter((g) => !g.pruefen).map((g) => g.name)),
  ['Einkommen', 'Sonstiges', 'Muster AG', 'Muster Immobilien', 'Muster Versicherung, Zürich']);
  const nochmals = liesEin(daten, BEISPIEL, '10:05');
  gleich('Dieselbe Datei nochmals: 0 neue, 6 vorhandene, Zahlen gleich',
    [nochmals.neue, nochmals.vorhandene, januar(daten)], [0, 6, NUR_AUSZUG]);

  const spaeter = [
    [...SAMMEL.slice(0, 9), '5487.50', '', ''], ...BEISPIEL.slice(1, 3),
    feste('30.01.2027', `${KARTE}Testladen Basel 4051`, 'L0006', '12.50', '', '5737.50'), ...AELTERE,
  ];
  gleich('Vorläufige kommt als feste: genau 1 neue, Ausgaben 1’842.50',
    [liesEin(daten, spaeter, '10:10').neue, januar(daten).split(' | ')[1]], [1, 'CHF 1’842.50']);

  loescheBuchung(daten, 'zkb/L0002', um('10:15'));
  const nachLoeschen = liesEin(daten, spaeter, '10:20');
  gleich('Gelöschte Buchung kommt nicht zurück', [nachLoeschen.neue, nachLoeschen.frueher.length], [0, 1]);
  gleich('Sie lässt sich bewusst wieder aufnehmen',
    [liesEin(daten, spaeter, '10:25', (w) => w.wieder.add('zkb/L0002')).neue, satz(daten, 'zkb/L0002').betrag], [1, 8000]);

  const zwillinge = leereDaten(ZEIT);
  liesEin(zwillinge, [feste('29.01.2027', `${KARTE}Testladen`, 'L0007', '5.00', '', '95.00'),
    feste('29.01.2027', `${KARTE}Testladen`, 'L0008', '5.00', '', '100.00')]);
  gleich('Zwei gleiche Zahlungen mit L0007 und L0008: zwei Buchungen', aktive(zwillinge.buchungen).length, 2);

  const ganze = leereDaten(ZEIT);
  liesEin(ganze, SUMME_FALSCH);
  gleich('Unterzeilen ergeben 240 statt 250: eine Buchung mit Hinweis',
    [aktive(ganze.buchungen).length, satz(ganze, 'zkb/L0001').betrag, satz(ganze, 'zkb/L0001').notiz],
    [5, 25000, 'Sammelbuchung, nicht aufgeteilt']);

  const geheim = leereDaten(ZEIT);
  liesEin(geheim, [...BEISPIEL.slice(0, -1), [...MIETE.slice(0, 10), 'Karte xxxx 0000, Tel. +41790000000', '']]);
  gleich('Weder Karten- noch Telefonnummer gespeichert', /xxxx|790000000/.test(JSON.stringify(geheim)), false);

  const bezahlt = leereDaten(ZEIT);
  const miete = rechnung(bezahlt, '1500', '2027-01-25', 'monatlich', 'Muster Immobilien');
  const abgewiesen = structuredClone(bezahlt);
  gleich('Rechnung wird nie ohne Antwort bezahlt', liesEin(structuredClone(bezahlt), BEISPIEL).offen, 1);
  liesEin(bezahlt, BEISPIEL, '10:00', mitTreffern(bezahlt, BEISPIEL));
  gleich('Rechnung bestätigt: bezahlt am 24.01.2027, eine Ausgabe, Folge am 25.02.2027',
    [miete.bezahltAm, aktive(bezahlt.buchungen).filter((b) => b.betrag === 150000).length,
      januar(bezahlt).split(' | ')[1], offeneDaten(bezahlt)],
    ['2027-01-24', 1, 'CHF 1’830.00', ['2027-02-25']]);
  liesEin(abgewiesen, BEISPIEL, '10:00', (w) => w.antworten.set('zkb/L0005', NEU));
  gleich('Rechnung abgelehnt: bleibt offen, Buchung erfasst',
    [offeneDaten(abgewiesen), satz(abgewiesen, 'zkb/L0005').betrag], [['2027-01-25'], 150000]);
  nimmZahlungZurueck(bezahlt, miete.id, um('10:05'));
  gleich('Zahlung zurückgenommen: beim nächsten Einlesen wieder angeboten',
    liesEin(structuredClone(bezahlt), BEISPIEL, '10:10').fragen.length, 1);

  const vonHand = leereDaten(ZEIT);
  buchung(vonHand, 'ausgabe', 'Lebensmittel', '80', '2027-01-28');
  gleich('Von Hand erfasst und bestätigt: 5 neue, Ausgaben 1’830.00',
    [liesEin(vonHand, BEISPIEL, '10:00', mitTreffern(vonHand, BEISPIEL)).neue, januar(vonHand).split(' | ')[1]],
    [5, 'CHF 1’830.00']);

  const mieten = (monate) => {
    const neue = leereDaten(ZEIT);
    liesEin(neue, monate.map((m, i) => feste(`24.${m}`, MIETE[1], `M${i}`, '1500.00', '', `${1000 + i * 1500}.00`)));
    return findeWiederkehrende(neue, '2027-01-31', '2027-01-31').map((v) => [v.empfaenger, v.betrag, v.faellig]);
  };
  gleich('Drei Monate hintereinander: Vorschlag ab 24.02.2027', mieten(['01.2027', '12.2026', '11.2026']),
    [['Muster Immobilien', 150000, '2027-02-24']]);
  gleich('Zwei Monate allein: kein Vorschlag', mieten(['01.2027', '12.2026']), []);
}

function pruefeAuszugErkennen() {
  const kauf = (text, referenz = 'L0020') => [feste('29.01.2027', text, referenz, '9.00', '', '91.00')];
  for (const [text, name] of [
    ['Musterladen Musterdorf 4321 0770', 'Musterladen Musterdorf'],
    ['Musterkiosk 00000', 'Musterkiosk'],
    ['Musterladen, CH-4321 007', 'Musterladen'],
    ['3 Muster 7 Laden 0012', '3 Muster 7 Laden'],
    ['4321 0770', '4321 0770'],
    ['00000', '00000'],
  ]) {
    const [posten] = leseAuszug(alsCsv(kauf(KARTE + text))).posten;
    gleich(`Händlername aus «${text}»`, [posten.name, posten.id, posten.betrag], [name, 'zkb/L0020', 900]);
  }

  const vorschlag = (daten, text) => liesEin(daten, kauf(text)).gruppen.map((g) => [g.kategorie, g.pruefen])[0];
  for (const [kategorie, ...texte] of [
    ['Essen gehen', 'Restaurant Muster', 'Muster PIZZERIA', 'Café Muster', 'Cafe Muster', 'Muster Bar 0770',
      'Muster Take Away', 'Muster Take-Away'],
    ['Mobilität', 'Parking Muster', 'Parkhaus Muster'],
    ['Tanken', 'Muster Tankstelle'],
    ['Spenden', 'Stiftung Muster'],
    ['Lebensmittel', 'Bäckerei Muster', 'Baeckerei Muster', 'Kiosk Muster', 'Coop Restaurant'],
    ['Gesundheit', 'Muster Apotheke', 'Drogerie Muster', 'Coiffeur Muster'],
    ['Freizeit', 'Hotel Muster', 'Kino Muster', 'Muster Fitness'],
  ]) {
    gleich(`Sicher erkannt als ${kategorie}: ${texte.join(', ')}`,
      texte.map((text) => vorschlag(leereDaten(ZEIT), KARTE + text)), texte.map(() => [kategorie, false]));
  }
  const andere = [...['Barbara Muster', 'Bargeld Muster', 'Kinokiste', 'Musterbar', 'Barüber'].map((t) => KARTE + t),
    'Belastung TWINT: Bar, Anna'];
  gleich('Nur ganze Wörter und keine Personen: Barbara, Bargeld, Kinokiste, Musterbar, Barüber, Bar Anna',
    andere.map((text) => vorschlag(leereDaten(ZEIT), text)), andere.map(() => ['Sonstiges', true]));

  // Eigene Zuordnung, auch eine früher gelernte mit Nummern am Ende des Namens.
  const eigene = leereDaten(ZEIT);
  liesEin(eigene, kauf(`${KARTE}Pizzeria Muster`), '10:00', (w) => w.kategorien.set('ausgabe/pizzeriamuster', 'Shopping'));
  const naechste = () => liesEin(structuredClone(eigene), kauf(`${KARTE}Pizzeria Muster 0770`, 'L0021'), '10:05')
    .gruppen.map((g) => [g.kategorie, g.pruefen]);
  gleich('Eigene Zuordnung geht dem Stichwort vor', naechste(), [['Shopping', false]]);
  Object.assign(eigene.zuordnungen[0], { id: 'ausgabe/pizzeriamuster43210770', haendler: 'Pizzeria Muster 4321 0770' });
  gleich('Früher mit Nummern gelernte Zuordnung gilt weiter', naechste(), [['Shopping', false]]);

  const monate = leereDaten(ZEIT);
  liesEin(monate, ['01.2027', '12.2026', '11.2026'].map((m, i) => (
    feste(`24.${m}`, MIETE[1], `M${i}`, '1500.00', '', `${1000 + i * 1500}.00`))));
  satz(monate, 'zkb/M2').haendler = 'Muster Immobilien 0770';
  gleich('Wiederkehrendes auch mit früherem Namen samt Nummer',
    findeWiederkehrende(monate, '2027-01-31', '2027-01-31').map((v) => v.empfaenger), ['Muster Immobilien']);

  gleich('Einzahlung mit und ohne Währung ist eine Bargeldeinzahlung',
    ['Einzahlung Noten', 'Einzahlung EUR Noten'].map((text) => {
      const [{ typ, name, art }] = leseAuszug(alsCsv([feste('29.01.2027', text, 'L0022', '', '50.00', '150.00')])).posten;
      return [typ, name, art];
    }), [1, 2].map(() => ['bargeld', 'Bargeldeinzahlung', 'einnahme']));
}

function pruefeAuszugAbgleich() {
  const lerne = (w) => w.kategorien.set('ausgabe/testladenbasel', 'Lebensmittel');
  const beide = zweiGeraete();
  liesEin(beide.a, BEISPIEL, '10:00', lerne);
  liesEin(beide.b, BEISPIEL, '10:05', lerne);
  const { daten: gemeinsame, konflikte } = vereine('Auszug auf beiden Geräten', beide.a, beide.b, beide.basis);
  gleich('Auszug auf beiden Geräten: 6 Buchungen, kein Konflikt',
    [aktive(gemeinsame.buchungen).length, januar(gemeinsame), konflikte], [6, NUR_AUSZUG, []]);

  const gelernt = zweiGeraete();
  liesEin(gelernt.a, BEISPIEL, '10:00', lerne);
  const zweites = vereine('Gelernte Kategorie', gelernt.a, gelernt.b, gelernt.basis).daten;
  const neuer = [feste('02.02.2027', `${KARTE}TESTLADEN Basel 4051`, 'L0010', '7.00', '', '5493.00')];
  gleich('Gelernte Kategorie gilt auf dem zweiten Gerät ohne «bitte prüfen»',
    liesEin(zweites, neuer, '10:30').gruppen.map((g) => [g.kategorie, g.unsicher]), [['Lebensmittel', false]]);

  for (const [punkt, zeitA, zeitB] of [['zuerst', '10:00', '10:05'], ['danach', '10:05', '10:00']]) {
    const { a, b, basis } = zweiGeraete((d) => rechnung(d, '1500', '2027-01-25', 'monatlich', 'Muster Immobilien'));
    liesEin(a, BEISPIEL, zeitA, mitTreffern(a, BEISPIEL));
    liesEin(b, BEISPIEL, zeitB, (w) => w.antworten.set('zkb/L0005', NEU));
    const { daten } = vereine(`A ordnet ${punkt} die Rechnung zu, B erfasst normal`, a, b, basis);
    gleich(`A ordnet ${punkt} zu: genau eine Ausgabe, Folge offen`,
      [aktive(daten.buchungen).length, januar(daten).split(' | ')[1], offeneDaten(daten)],
      [6, 'CHF 1’830.00', ['2027-02-25']]);

    const sammel = zweiGeraete();
    liesEin(sammel.a, BEISPIEL, zeitA);
    liesEin(sammel.b, SUMME_FALSCH, zeitB);
    const verbunden = vereine(`Nur A teilt ${punkt} die Sammelbuchung auf`, sammel.a, sammel.b, sammel.basis).daten;
    gleich(`Nur A teilt ${punkt} auf: Die aufgeteilte gilt`,
      [aktive(verbunden.buchungen).length, januar(verbunden)], [6, NUR_AUSZUG]);
  }

  const doppelt = zweiGeraete((d) => [buchung(d, 'ausgabe', 'Lebensmittel', '80', '2027-01-28'),
    buchung(d, 'ausgabe', 'Freizeit', '80', '2027-01-29')]);
  for (const [i, seite] of [doppelt.a, doppelt.b].entries()) {
    liesEin(seite, BEISPIEL, '10:00', (w) => w.antworten.set('zkb/L0002', `buchung/${doppelt.eintrag[i].id}`));
  }
  const gemeldet = vereine('Verschieden zugeordnet', doppelt.a, doppelt.b, doppelt.basis).konflikte;
  gleich('Verschieden zugeordnet: wird gemeldet', gemeldet.some((k) => k.includes('derselben Zahlung')), true);

  // Bestände der Versionen 1 und 2, auch als gemerkter gemeinsamer Stand.
  const alt = leereDaten(ZEIT);
  buchung(alt, 'ausgabe', 'Freizeit', '20', '2027-01-10');
  Object.assign(alt, { version: 2 });
  for (const liste of ['zuordnungen', 'auszuege', 'kategorien', 'bestaetigungen', 'vorgaben', 'mails']) delete alt[liste];
  const eins = { ...structuredClone(alt), version: 1 };
  delete eins.ersetztAm;
  for (const bestand of [alt, eins]) {
    const [basis, a, b] = [0, 1, 2].map(() => pruefeDaten(structuredClone(bestand)));
    liesEin(a, BEISPIEL);
    const { daten } = waehleStand(b, a, basis, 'erstmals', ZEIT);
    gleich(`Bestand der Version ${bestand.version} öffnen und abgleichen`,
      [daten.version, aktive(daten.buchungen).length], [5, 7]);
  }
}

function pruefeAuszugZuruecknehmen() {
  // Was der Benutzer sieht, ohne Zeitpunkte und Löschkennzeichen.
  const sichtbar = (daten) => [
    aktive(daten.rechnungen).map((r) => [r.empfaenger, r.betrag, r.faellig, r.bezahltAm, r.wiederholung]),
    aktive(daten.buchungen).map((b) => [b.haendler, b.betrag, b.datum, b.kategorie]),
    aktive(daten.zuordnungen).map((z) => [z.haendler, z.kategorie]),
  ].map((liste) => liste.map((s) => JSON.stringify(s)).sort());
  const zwei = [feste('24.02.2027', MIETE[1], 'L0009', '1500.00', '', '4000.00'), ...BEISPIEL];
  const { a, b, basis } = zweiGeraete((d) => {
    rechnung(d, '1500', '2027-01-25', 'monatlich', 'Muster Immobilien');
    buchung(d, 'ausgabe', 'Lebensmittel', '80', '2027-01-28');
  });
  liesEin(a, zwei, '10:00', (w) => {
    mitTreffern(a, zwei)(w);
    w.kategorien.set('ausgabe/musterverein', 'Freizeit');
    w.einzeln.set('zkb/L0003', WEGLASSEN);
  });
  gleich('Zwei Zahlungen derselben Reihe zugeordnet', offeneDaten(a), ['2027-03-25']);
  const online = vereine('Auszug vor dem Zurücknehmen', a, b, basis).daten;
  const auszug = letzterAuszug(online);
  gleich('Auszug lässt sich nach dem Abgleich auf dem anderen Gerät zurücknehmen', auszug.gesperrt, false);

  const geaendert = structuredClone(online);
  loescheBuchung(geaendert, 'zkb/L0004', um('11:00'));
  gleich('Nach einer Änderung gesperrt', letzterAuszug(geaendert).gesperrt, true);

  nimmAuszugZurueck(online, auszug.id, um('11:00'));
  gleich('Zurücknehmen ergibt denselben sichtbaren Bestand', sichtbar(online), sichtbar(basis));
  const danach = vereine('Nach dem Zurücknehmen', a, online, basis).daten;
  gleich('Auch nach dem Abgleich', [sichtbar(danach), letzterAuszug(danach)], [sichtbar(basis), null]);
  gleich('Danach lässt sich der Auszug neu einlesen', liesEin(danach, BEISPIEL, '12:00').anzahl, 6);
}

async function pruefeAppMitAuszug() {
  // Ein Gerät, das bisher mit der Fassung 2 lief, samt gemerktem Stand.
  const alt = () => {
    const { zuordnungen, auszuege, kategorien, bestaetigungen, vorgaben, mails, ...rest } = leereDaten(ZEIT);
    return { ...rest, version: 2 };
  };
  const boese = '<img src=x onerror=alert(1)>';
  const zeilen = [feste('01.02.2027', `${KARTE}${boese}`, 'L0011', '1.00', '', '5499.00'), ...BEISPIEL];
  await mitApp(neuesTestGithub(), { daten: alt(), zugang: testZugang(true), basis: alt() }, async (app) => {
    const gespeichert = async () => pruefeDaten(await entschluessle(app.tresor, await app.speicher.lies()));
    const zeigeVorschau = async () => {
      app.klicke('Buchungen');
      app.klicke('Kontoauszug einlesen');
      const ablage = new DataTransfer();
      ablage.items.add(new File([alsCsv(zeilen)], 'auszug.csv'));
      app.dialog.querySelector('input').files = ablage.files;
      app.bestaetige();
      await warteBis('Vorschau', () => app.finde('Übernehmen'));
    };
    const laden = () => [...app.dialog.querySelectorAll('select')].find((f) => f.name === 'haendler ausgabe/testladenbasel');

    await zeigeVorschau();
    gleich('App: Vorschau zeigt Zahlen, der Händlername ist nur Text',
      [app.dialog.textContent.includes('7 neue Buchungen'), app.dialog.textContent.includes(boese),
        app.dialog.querySelectorAll('img').length], [true, true, 0]);

    const felder = () => [...app.dialog.querySelectorAll('select')].filter((f) => f.name.startsWith('haendler '));
    gleich('App: Händler zum Prüfen zuerst, nach Betrag absteigend', felder().map((f) => f.name.slice(9)),
      ['ausgabe/testladenbasel', 'ausgabe/musterverein', 'einnahme/beispielanna', 'ausgabe/imgsrcxonerroralert1',
        'einnahme/musterag', 'ausgabe/musterimmobilien', 'ausgabe/musterversicherungzürich']);
    const erkannte = () => [...app.dialog.querySelectorAll('details')]
      .find((d) => d.firstChild.textContent === 'Sicher erkannt: 3 Händler');
    gleich('App: Sicher erkannte sind zugeklappt', [erkannte().open, erkannte().contains(felder().at(-1))], [false, true]);
    await new Promise((fertig) => {
      erkannte().addEventListener('toggle', fertig, { once: true });
      erkannte().open = true;
    });
    felder().at(-1).value = 'Sonstiges';
    felder().at(-1).dispatchEvent(new Event('change'));
    gleich('App: Sicher erkannte lassen sich ändern und bleiben offen',
      [erkannte().open, felder().at(-1).value], [true, 'Sonstiges']);

    // So breit wie bei 375 Pixeln und so niedrig, dass gescrollt werden muss.
    Object.assign(app.dialog.style, { width: '351px', maxHeight: '400px' });
    const fuss = app.dialog.querySelector('.fuss');
    const sichtbar = (stelle) => {
      app.dialog.scrollTop = stelle;
      const rand = app.dialog.getBoundingClientRect();
      const lage = app.finde('Übernehmen').getBoundingClientRect();
      return lage.top >= rand.top && lage.bottom <= rand.bottom;
    };
    const hoehe = app.dialog.scrollHeight;
    gleich('App: «Übernehmen» ist oben, in der Mitte und unten sichtbar, der letzte Eintrag liegt darüber',
      [hoehe > app.dialog.clientHeight, sichtbar(0), sichtbar(hoehe / 2), sichtbar(hoehe),
        fuss.previousElementSibling.getBoundingClientRect().bottom <= fuss.getBoundingClientRect().top],
      [true, true, true, true, true]);
    Object.assign(app.dialog.style, { width: '', maxHeight: '' });
    app.klicke('Abbrechen');
    gleich('App: Abbrechen ändert nichts und leert die Vorschau',
      [(await gespeichert()).buchungen.length, app.dialog.textContent], [0, '']);

    await zeigeVorschau();
    laden().value = 'Lebensmittel';
    laden().dispatchEvent(new Event('change'));
    const anderes = await gespeichert();
    buchung(anderes, 'ausgabe', 'Freizeit', '5');
    await app.speicher.schreibe(await verschluessle(app.tresor, anderes), (await app.speicher.lies()).iv);
    app.bestaetige();
    await warteBis('Konflikt', () => app.dialog.querySelector('.fehler')?.textContent);
    await warteBis('Übernehmen', () => !app.finde('Übernehmen').disabled);
    gleich('App: Änderung im anderen Fenster, nichts übernommen, Kategorie bleibt gewählt',
      [(await gespeichert()).buchungen.length, laden().value], [1, 'Lebensmittel']);
    app.bestaetige();
    await app.dialogZu();
    const danach = await gespeichert();
    gleich('App: Übernehmen speichert alles auf einmal und zeigt das Ergebnis',
      [danach.buchungen.length, danach.auszuege.length, satz(danach, 'zkb/L0002').kategorie,
        app.text().includes('Kontoauszug gespeichert')], [8, 1, 'Lebensmittel', true]);

    await zeigeVorschau();
    app.sperre();
    gleich('App: Sperren während der Vorschau leert die Seite', [app.dialog.open, app.dialog.textContent, app.text()],
      [false, '', '']);
  });
}

// ---------- Assistent ----------

const JUNI = '2027-06-10';

function zahle(daten, haendler, kategorie, betrag, ...tage) {
  for (const datum of tage) {
    speichereBuchung(daten, { art: 'ausgabe', haendler, betrag, datum, kategorie, notiz: '' }, null, werk);
  }
}

// Beispiel A aus dem Auftrag: fünf Monate bis und mit «letzter».
function beispielA(letzter = '2027-05', filmMonate = 5) {
  const daten = leereDaten(ZEIT);
  for (const [haendler, kategorie, tage, jeMonat] of [
    ['Muster Immobilien', 'Wohnen', ['01'], ['1500', '1500', '1500', '1500', '1500']],
    ['Testfilm Abo', 'Freizeit', ['05'], ['9.90', '9.90', '9.90', '12.90', '12.90'].slice(0, filmMonate)],
    ['Muster Telefon', 'Telefon & Internet', ['12'], ['45.20', '47.10', '44.90', '46.00', '45.50']],
    ['Testladen Basel', 'Lebensmittel', ['08', '22'], ['100', '150', '160', '170', '240']],
    ['Beispiel Grill', 'Essen gehen', ['03', '17'], ['', '25', '', '35', '40']],
  ]) {
    jeMonat.forEach((betrag, i) => {
      if (betrag) zahle(daten, haendler, kategorie, betrag, ...tage.map((tag) => `${plusMonate(letzter, i - 4)}-${tag}`));
    });
  }
  zahle(daten, 'Beispiel Grill', 'Essen gehen', '40', `${letzter}-24`);
  zahle(daten, 'Eigenes Konto', 'Umbuchungen', '500', `${letzter}-15`);
  return daten;
}

function pruefeAssistentVergleich() {
  const daten = beispielA();
  const vorher = JSON.stringify(daten);
  gleich('Assistent: Verlauf, neuster Monat zuoberst, ohne Monate vor der ersten Buchung',
    verlauf(daten, '2027-05').map((m) => `${m.monat} ${formatBetrag(m.betrag)}`),
    ['2027-05 CHF 2’158.40', '2027-04 CHF 1’968.90', '2027-03 CHF 1’874.80', '2027-02 CHF 1’907.00', '2027-01 CHF 1’755.10']);
  const jahr = auswertung(daten, '2027', 'kategorie');
  gleich('Auswertung: Jahr 2027', [formatBetrag(jahr.gesamt), ...jahr.gruppen.map((g) => `${g.name} ${formatBetrag(g.betrag)}`)],
    ['CHF 9’664.20', 'Wohnen CHF 7’500.00', 'Lebensmittel CHF 1’640.00', 'Essen gehen CHF 240.00',
      'Telefon & Internet CHF 228.70', 'Freizeit CHF 55.50']);
  const mai = vergleiche(daten, '2027-05', JUNI);
  gleich('Assistent: Durchschnitt Februar bis April', [mai.gesamt, ...mai.kategorien].map((k) => formatBetrag(k.schnitt)),
    ['CHF 1’916.90', 'CHF 1’500.00', 'CHF 320.00', 'CHF 40.00', 'CHF 10.90', 'CHF 46.00']);
  gleich('Assistent: Das fällt auf', mai.auffaellige.map((k) => [k.name, k.betrag, k.schnitt, k.mehr, k.buchungen.length]),
    [['Lebensmittel', 48000, 32000, 16000, 2], ['Essen gehen', 12000, 4000, 8000, 3]]);
  const april = vergleiche(daten, '2027-04', JUNI);
  gleich('Assistent: Mit April gewählt nur zwei Vergleichsmonate, kein Vergleich',
    [april.monate, april.genug, april.auffaellige], [['2027-03', '2027-02'], false, []]);
  gleich('Assistent: Ein laufender Monat ist erkannt',
    ['2027-05-31', '2027-06-01'].map((tag) => vergleiche(daten, '2027-05', tag).bisher), [true, false]);
  gleich('Assistent: Ansehen ändert die Daten nicht, sie bleiben gültig',
    [JSON.stringify(daten) === vorher, JSON.stringify(pruefeDaten(daten)) === vorher], [true, true]);

  const faelltAuf = (bisher, neu) => {
    const d = leereDaten(ZEIT);
    zahle(d, 'Test', 'Wohnen', bisher, '2027-01-02', '2027-02-02', '2027-03-02', '2027-04-02');
    zahle(d, 'Test', 'Wohnen', neu, '2027-05-02');
    return vergleiche(d, '2027-05', JUNI).auffaellige.length;
  };
  gleich('Assistent: Grenze bei CHF 50', [faelltAuf('100', '150'), faelltAuf('100', '149.99')], [1, 0]);
  gleich('Assistent: Grenze bei 20 %', [faelltAuf('1000', '1200'), faelltAuf('1000', '1199.99')], [1, 0]);
}

const eintragText = (e) => `${e.name}, ${e.wiederholung}, ${formatBetrag(e.jahr)}${e.schwankend ? ', schwankend' : ''}`;
const totale = (daten, heute = JUNI) => {
  const { eintraege, jahr, monat } = findeRegelmaessige(daten, heute);
  return [eintraege.length, formatBetrag(jahr), formatBetrag(monat)];
};

function pruefeAssistentRegelmaessig() {
  const daten = beispielA();
  const stand = findeRegelmaessige(daten, JUNI);
  gleich('Assistent: Kommt immer wieder, grösster Jahresbetrag zuerst', stand.eintraege.map(eintragText),
    ['Muster Immobilien, monatlich, CHF 18’000.00', 'Muster Telefon, monatlich, CHF 546.00, schwankend',
      'Testfilm Abo, monatlich, CHF 154.80']);
  gleich('Assistent: Total im Jahr und im Monat', totale(daten), [3, 'CHF 18’700.80', 'CHF 1’558.40']);
  gleich('Assistent: Teurer geworden ist nur das Testfilm Abo',
    stand.teurere.map((t) => [t.name, t.alt, t.neu, t.seit, t.imJahr]), [['Testfilm Abo', 990, 1290, '2027-04-05', 3600]]);
  gleich('Assistent: Ohne Zahlung im April und Mai erscheint das Abo nicht mehr',
    findeRegelmaessige(beispielA('2027-05', 3), JUNI).eintraege.map((e) => e.name), ['Muster Immobilien', 'Muster Telefon']);
  rechnung(daten, '600', '2027-09-01', 'jaehrlich', 'Muster Versicherung');
  gleich('Assistent: Jährliche Rechnung zählt mit', totale(daten), [4, 'CHF 19’300.80', 'CHF 1’608.40']);
  rechnung(daten, '1500', '2027-07-01', 'monatlich', 'Muster Immobilien');
  gleich('Assistent: Rechnung und Zahlung beim selben Händler zählen einmal', totale(daten), [4, 'CHF 19’300.80', 'CHF 1’608.40']);

  const mit = (haendler, betrag, tage, kategorie = 'Freizeit') => {
    const d = leereDaten(ZEIT);
    zahle(d, haendler, kategorie, betrag, ...tage);
    return d;
  };
  const quartal = ['2026-11-10', '2027-02-10', '2027-05-10'];
  gleich('Assistent: Vierteljährlich, mindestens drei Zahlungen',
    [totale(mit('Test', '120', quartal)), totale(mit('Test', '120', quartal.slice(1)))],
    [[1, 'CHF 480.00', 'CHF 40.00'], [0, 'CHF 0.00', 'CHF 0.00']]);
  gleich('Assistent: Zwei Zahlungen im selben Monat wegen eines Wochenendes',
    totale(mit('Test', '1500', ['2027-02-01', '2027-03-01', '2027-03-31', '2027-05-03'])), [1, 'CHF 18’000.00', 'CHF 1’500.00']);

  const rhythmus = (...tage) => (
    findeRegelmaessige(mit('Test', '100', tage), tage.at(-1)).eintraege[0]?.wiederholung ?? 'nichts');
  const alle = (tage) => rhythmus('2027-01-01', plusTage('2027-01-01', tage), plusTage('2027-01-01', 2 * tage));
  gleich('Assistent: Monatlich von 25 bis 37 Tagen', [24, 25, 37].map(alle), ['nichts', 'monatlich', 'monatlich']);
  gleich('Assistent: 38 Tage über einen Monat hinweg sind zu viel', rhythmus('2026-12-25', '2027-01-25', '2027-03-04'), 'nichts');
  gleich('Assistent: Im folgenden Kalendermonat ab 20 Tagen',
    ['2027-03-03', '2027-03-04'].map((tag) => rhythmus('2027-01-12', '2027-02-12', tag)), ['nichts', 'monatlich']);
  gleich('Assistent: Vierteljährlich von 80 bis 100 Tagen', [79, 80, 100, 101].map(alle),
    ['nichts', 'vierteljaehrlich', 'vierteljaehrlich', 'nichts']);

  const sprung = (betrag) => {
    const d = mit('Test', '30', ['2027-03-05', '2027-04-05']);
    zahle(d, 'Test', 'Freizeit', betrag, '2027-05-05');
    const { eintraege, teurere } = findeRegelmaessige(d, JUNI);
    return [eintraege.length, teurere.length];
  };
  gleich('Assistent: Genau ein Drittel mehr zählt noch, ein grösserer Sprung ist nur teurer geworden',
    [sprung('40'), sprung('40.01')], [[1, 1], [0, 1]]);

  const abos = mit('Test', '5', ['2027-03-05', '2027-04-05', '2027-05-05']);
  zahle(abos, 'Test', 'Freizeit', '11', '2027-03-20', '2027-04-20', '2027-05-20');
  gleich('Assistent: Zwei Abos beim selben Händler', totale(abos), [2, 'CHF 192.00', 'CHF 16.00']);
  rechnung(abos, '5', '2027-07-05', 'monatlich', 'TEST');
  gleich('Assistent: Eine Rechnung ersetzt nur das Abo mit ihrem Betrag', totale(abos), [2, 'CHF 192.00', 'CHF 16.00']);

  const bezahlt = leereDaten(ZEIT);
  let { id } = rechnung(bezahlt, '80', '2027-03-01', 'monatlich');
  for (const tag of ['2027-03-01', '2027-04-01', '2027-05-01']) id = bezahleRechnung(bezahlt, id, tag, werk).folgeId;
  speichereRechnung(bezahlt, {
    empfaenger: 'Anderer Name', betrag: '80', faellig: '2027-06-01', kategorie: 'Wohnen', notiz: '', wiederholung: 'monatlich',
  }, id, werk);
  gleich('Assistent: Zahlungen aus derselben Rechnungsreihe zählen nicht doppelt', totale(bezahlt), [1, 'CHF 960.00', 'CHF 80.00']);

  const monatlich = ['2027-03-05', '2027-04-05', '2027-05-05'];
  gleich('Assistent: Bargeld und Umbuchungen zählen nicht',
    [totale(mit('Bargeldbezug', '100', monatlich, 'Sonstiges'))[0], totale(mit('Test', '100', monatlich, 'Umbuchungen'))[0]], [0, 0]);
  gleich('Assistent: Leerer Bestand', [totale(leereDaten(ZEIT)), verlauf(leereDaten(ZEIT), '2027-05'),
    nichtZugeordnete(leereDaten(ZEIT), '2027-05').anteil, vergleiche(leereDaten(ZEIT), '2027-05', JUNI).genug],
  [[0, 'CHF 0.00', 'CHF 0.00'], [], '0 %', false]);
}

function mitTestshop(daten, letzter = '2027-05') {
  zahle(daten, 'Testshop', 'Sonstiges', '10', `${plusMonate(letzter, -13)}-04`);
  zahle(daten, 'TESTSHOP', 'Sonstiges', '20', `${plusMonate(letzter, -2)}-09`);
  zahle(daten, 'Testshop', 'Sonstiges', '30', `${letzter}-18`);
  zahle(daten, 'Testshop', 'Gesundheit', '5', `${letzter}-19`);
  return daten;
}

async function pruefeAssistentZuordnen() {
  const jeKategorie = (d) => ['Sonstiges', 'Shopping', 'Gesundheit'].map((k) => formatBetrag(
    aktive(d.buchungen).filter((b) => b.kategorie === k).reduce((bisher, b) => bisher + b.betrag, 0)));
  const { a, b, basis } = zweiGeraete((d) => {
    mitTestshop(d);
    bezahleRechnung(d, rechnung(d, '7', '2027-05-02', 'keine', 'Testshop').id, '2027-05-02', werk);
  });
  const offen = nichtZugeordnete(a, '2027-05');
  gleich('Zuordnen: Zwölf Monate, Anteil mit und Händler ohne Ausgaben aus Rechnungen',
    [offen.betrag, offen.gesamt, offen.anteil, offen.haendler.map((h) => [h.name, h.betrag, h.buchungen.length])],
    [5700, 6200, '91.9 %', [['Testshop', 5000, 2]]]);
  const rueckfrage = pruefeUmordnen(a, 'ausgabe/testshop');
  gleich('Zuordnen: Die Rückfrage nennt alle Monate', [rueckfrage.anzahl, rueckfrage.sperrtAuszug], [3, false]);
  await abgelehnt('Zuordnen: Sonstiges ist kein Ziel',
    () => ordneUm(a, 'ausgabe/testshop', 'Sonstiges', um('09:00')), EingabeFehler);
  ordneUm(a, 'ausgabe/testshop', 'Shopping', um('09:00'));
  const { daten } = vereine('Zuordnen', a, b, basis);
  gleich('Zuordnen: Auch auf dem zweiten Gerät, anders Zugeordnetes und Rechnungen bleiben',
    jeKategorie(daten), ['CHF 7.00', 'CHF 60.00', 'CHF 5.00']);
  const neuer = [feste('01.06.2027', `${KARTE}Testshop 4321`, 'T0001', '9.00', '', '100.00')];
  const { gruppen } = liesEin(daten, neuer);
  gleich('Zuordnen: Ein neuer Auszug schlägt Shopping ohne «bitte prüfen» vor',
    gruppen.map((g) => [g.kategorie, g.pruefen, g.unsicher]), [['Shopping', false, false]]);

  const ausAuszug = leereDaten(ZEIT);
  liesEin(ausAuszug, neuer);
  gleich('Zuordnen: Hinweis, wenn Buchungen aus dem letzten Auszug dabei sind',
    [letzterAuszug(ausAuszug).gesperrt, pruefeUmordnen(ausAuszug, 'ausgabe/testshop').sperrtAuszug], [false, true]);
  ordneUm(ausAuszug, 'ausgabe/testshop','Umbuchungen', um('11:00'));
  gleich('Zuordnen: Danach lässt er sich nicht mehr als Ganzes zurücknehmen',
    [letzterAuszug(ausAuszug).gesperrt, auswertung(pruefeDaten(ausAuszug), '2027-06', 'kategorie').gesamt], [true, 0]);
}

const KETTE = 'kette/ausgabe/testladen';
const inKategorie = (daten, ...kategorien) => kategorien.map((k) => aktive(daten.buchungen)
  .filter((b) => b.kategorie === k).reduce((bisher, b) => bisher + b.betrag, 0));
const karte = (haendler, referenz, betrag) => (
  feste('08.06.2027', `${KARTE}${haendler}`, referenz, betrag, '', '100.00'));

function offeneLaeden() {
  const daten = leereDaten(ZEIT);
  for (const [haendler, ...betraegeDazu] of [
    ['Testladen Basel', '10', '20', '30'], ['Testladen Bern', '40'], ['Testladen Zürich', '50'],
    ['Restaurant Muster', '25'], ['Restaurant Beispiel', '35'],
  ]) {
    for (const betrag of betraegeDazu) zahle(daten, haendler, 'Sonstiges', betrag, '2027-05-10');
  }
  return daten;
}

function pruefeEinmalZuordnen() {
  const daten = offeneLaeden();
  const { haendler, vorschlaege } = nichtZugeordnete(daten, '2027-06');
  gleich('Einmal zuordnen: Testladen steht einmal da, die Restaurants getrennt',
    haendler.map((h) => [h.name, h.betrag, h.anzahl]),
    [['Testladen', 15000, 5], ['Restaurant Beispiel', 3500, 1], ['Restaurant Muster', 2500, 1]]);
  gleich('Einmal zuordnen: Vorschlag mit Grund nur für die Restaurants',
    vorschlaege.map((h) => [h.name, h.vorschlag.kategorie, h.vorschlag.grund]),
    [['Restaurant Beispiel', 'Essen gehen', 'Name enthält Restaurant'], ['Restaurant Muster', 'Essen gehen', 'Name enthält Restaurant']]);

  gleich('Einmal zuordnen: «alle Testladen» ändert 5 Buchungen',
    [ordneUm(daten, KETTE, 'Lebensmittel', um('09:00')), ...inKategorie(daten, 'Lebensmittel')], [5, 15000]);
  const genf = liesEin(daten, [karte('Testladen Genf', 'K0001', '12.00')]);
  gleich('Einmal zuordnen: Testladen Genf kommt ohne «bitte prüfen» dazu',
    [genf.gruppen.map((g) => [g.kategorie, g.pruefen]), ...inKategorie(daten, 'Lebensmittel')], [[['Lebensmittel', false]], 16200]);

  ordneZu(daten, 'ausgabe/testladenbern', 'Shopping', um('11:00'), 'Lebensmittel');
  gleich('Einmal zuordnen: «nur Testladen Bern» auf Shopping', inKategorie(daten, 'Shopping', 'Lebensmittel'), [4000, 12200]);
  liesEin(daten, [karte('Testladen Bern', 'K0002', '7.00'), karte('Testladen Lugano', 'K0003', '8.00')], '12:00');
  gleich('Einmal zuordnen: Die Einzelregel geht der Kette vor',
    ['zkb/K0002', 'zkb/K0003'].map((id) => satz(daten, id).kategorie), ['Shopping', 'Lebensmittel']);

  uebernehmeVorschlaege(daten, vorschlaege.filter((h) => h.name === 'Restaurant Muster'), um('13:00'));
  gleich('Alle Vorschläge übernehmen: Das abgewählte Restaurant bleibt in Sonstiges',
    inKategorie(daten, 'Essen gehen', 'Sonstiges'), [2500, 3500]);
  pruefeDaten(daten);
}

async function pruefeEinmalZuordnenRand() {
  const einzeln = offeneLaeden();
  ordneUm(einzeln, 'ausgabe/testladenbasel', 'Shopping', um('09:00'));
  const [erster] = nichtZugeordnete(einzeln, '2027-06').haendler;
  gleich('Nur Testladen Basel gelernt: Vorschlag für die übrigen',
    [erster.name, erster.anzahl, erster.vorschlag.kategorie, erster.vorschlag.grund],
    ['Testladen', 2, 'Shopping', 'wie Testladen Basel']);
  gleich('Die Rückfrage zur Kette nennt die Ausnahme', pruefeUmordnen(einzeln, KETTE).ausnahmen, ['Testladen Basel']);
  ordneUm(einzeln, KETTE, 'Lebensmittel', um('10:00'));
  gleich('Eine spätere Kettenregel ändert die Einzelregel nicht', inKategorie(einzeln, 'Shopping', 'Lebensmittel'), [6000, 9000]);

  const personen = leereDaten(ZEIT);
  const twint = (nummer) => ['Anna', 'Peter'].map((name, i) => feste(
    `0${7 + nummer}.06.2027`, `Belastung TWINT: Muster, ${name}`, `P${nummer}${i}`, `${nummer * 10 + i}.00`, '', '100.00'));
  liesEin(personen, twint(1), '10:00', (w) => w.kategorien.set('ausgabe/musteranna', 'Freizeit'));
  const zweite = liesEin(personen, twint(2), '11:00');
  gleich('TWINT an Muster, Anna und Muster, Peter: keine Kette, die Regel gilt nur für Anna',
    [zweite.gruppen.map((g) => g.kette), ...['zkb/P20', 'zkb/P21'].map((id) => satz(personen, id).kategorie)],
    [[null, null], 'Freizeit', 'Sonstiges']);

  const zurueck = offeneLaeden();
  liesEin(zurueck, [karte('Testladen Genf', 'K0004', '12.00')], '10:00', (w) => w.kategorien.set(KETTE, 'Lebensmittel'));
  gleich('In der Vorschau zugeordnet: frühere Buchungen wechseln mit', inKategorie(zurueck, 'Lebensmittel'), [16200]);
  nimmAuszugZurueck(zurueck, letzterAuszug(zurueck).id, um('11:00'));
  gleich('Zurückgenommen: Sie stehen wieder in Sonstiges, das Gelernte ist weg',
    [...inKategorie(pruefeDaten(zurueck), 'Lebensmittel', 'Sonstiges'), aktive(zurueck.zuordnungen).length], [0, 21000, 0]);

  const { a, b, basis } = zweiGeraete();
  for (const [seite, name, betrag] of [[a, 'Tierarzt', '30'], [b, 'Tierarzt', '45']]) {
    buchung(seite, 'ausgabe', speichereKategorie(seite, name, null, um('10:00')), betrag, '2027-05-10');
  }
  const { daten } = vereine('Beide Geräte legen Tierarzt an', a, b, basis);
  gleich('Beide Geräte legen Tierarzt an: eine Kategorie mit beiden Buchungen',
    [aktive(daten.kategorien).length, auswertung(daten, '2027-05', 'kategorie').gruppen.map((g) => [g.name, g.betrag])],
    [1, [['Tierarzt', 7500]]]);
  await abgelehnt('tierarzt als zweiter Name', () => speichereKategorie(daten, 'tierarzt', null, werk), EingabeFehler);
}

// Ein Bestand, wie ihn die Fassung 5 gespeichert hat.
function pruefeVersionDrei() {
  const alt = beispielA();
  rechnung(alt, '80', '2027-06-20', 'monatlich');
  speichereBudget(alt, { monat: '2027-05', kategorie: 'Lebensmittel', betrag: '400' }, null, werk);
  liesEin(alt, BEISPIEL, '10:00', (w) => w.kategorien.set('ausgabe/musterverein', 'Freizeit'));
  for (const auszug of alt.auszuege) {
    delete auszug.umgeordnet;
    delete auszug.bestaetigt;
  }
  alt.buchungen.forEach((b) => delete b.person);
  delete alt.kategorien;
  delete alt.bestaetigungen;
  delete alt.vorgaben;
  alt.version = 3;
  const vorher = new Map();
  for (const b of aktive(alt.buchungen).filter((x) => x.art === 'ausgabe' && x.kategorie !== 'Umbuchungen')) {
    const schluessel = `${monatVon(b.datum)} ${b.kategorie}`;
    vorher.set(schluessel, (vorher.get(schluessel) ?? 0) + b.betrag);
  }
  const inhalt = (d) => JSON.stringify([d.buchungen, d.rechnungen, d.budgets, d.zuordnungen, d.auszuege]);
  const inhaltVorher = inhalt(alt);
  const neu = pruefeDaten(structuredClone(alt));
  gleich('Version 3 umgerechnet: jeder Monat und jede Kategorie mit derselben Summe',
    ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05'].flatMap((monat) => auswertung(neu, monat, 'kategorie').gruppen
      .map((g) => `${monat} ${g.name} ${g.betrag}`)).sort(),
    [...vorher].map(([schluessel, betrag]) => `${schluessel} ${betrag}`).sort());
  gleich('Version 3 umgerechnet: kein Eintrag verloren oder geändert',
    [neu.version, inhalt(neu) === inhaltVorher], [5, true]);
  gleich('Version 3 umgerechnet: Der letzte Auszug lässt sich zurücknehmen', letzterAuszug(neu).gesperrt, false);
}

function pruefeBestaetigen() {
  const mieten = (...tage) => {
    const d = leereDaten(ZEIT);
    zahle(d, 'Muster Immobilien', 'Wohnen', '1500', ...tage);
    return d;
  };
  const antworte = (d, heute, zustand, uhrzeit = '09:00', weiterAb = null) => {
    bestaetige(d, findeRegelmaessige(d, heute).eintraege[0], zustand, um(uhrzeit), weiterAb);
    return pruefeDaten(d);
  };
  const stand = (d, heute = JUNI) => findeRegelmaessige(d, heute).eintraege
    .map((e) => [e.name, e.betrag, e.faellig, Boolean(e.bestaetigt)]);
  const erwartet = (d, heute = JUNI) => erwarteteZahlungen(d, heute, findeRegelmaessige(d, heute).eintraege).summe;
  const fruehling = ['2027-03-01', '2027-04-01', '2027-05-01'];

  const miete = mieten(...fruehling);
  gleich('Bestätigen: Ohne «Stimmt» wird nichts erwartet', erwartet(miete), 0);
  antworte(miete, JUNI, 'stimmt');
  gleich('Bestätigen: Juni erwartet am 01.06.2027', [stand(miete), erwartet(miete)],
    [[['Muster Immobilien', 150000, '2027-06-01', true]], 150000]);
  const bezahlt = structuredClone(miete);
  liesEin(bezahlt, [feste('01.06.2027', MIETE[1], 'N0001', '1500.00', '', '100.00')]);
  gleich('Bestätigen: Mit der Zahlung aus dem Auszug verschwindet es, nächste am 01.07.2027, keine Rechnung',
    [stand(bezahlt), erwartet(bezahlt), bezahlt.rechnungen.length],
    [[['Muster Immobilien', 150000, '2027-07-01', true]], 0, 0]);
  const teurer = structuredClone(miete);
  liesEin(teurer, [feste('01.06.2027', MIETE[1], 'N0001', '1550.00', '', '100.00')]);
  gleich('Bestätigen: Betrag steigt auf 1’550.00, gleicher Eintrag ohne neue Frage', [stand(teurer), totale(teurer)[1]],
    [[['Muster Immobilien', 155000, '2027-07-01', true]], 'CHF 18’600.00']);
  const mitRechnung = structuredClone(miete);
  rechnung(mitRechnung, '1500', '2027-06-03', 'keine', 'Muster Hauswart');
  gleich('Bestätigen: Eine offene Rechnung über denselben Betrag zählt nicht doppelt', erwartet(mitRechnung), 0);

  const jaehrlich = leereDaten(ZEIT);
  zahle(jaehrlich, 'Muster Versicherung', 'Versicherungen', '600', '2027-03-15');
  bestaetige(jaehrlich, {
    name: 'Muster Versicherung', betrag: 60000, datum: '2027-03-15', wiederholung: 'jaehrlich',
  }, 'stimmt', werk);
  gleich('Bestätigen: Von Hand auf jährlich', [totale(jaehrlich), stand(jaehrlich)[0][2]],
    [[1, 'CHF 600.00', 'CHF 50.00'], '2028-03-15']);

  const { a, b, basis } = zweiGeraete((d) => zahle(d, 'Muster Immobilien', 'Wohnen', '1500', ...fruehling));
  antworte(a, JUNI, 'nicht');
  zahle(b, 'Muster Immobilien', 'Wohnen', '1500', '2027-06-01');
  gleich('«Kommt nicht wieder»: weg', stand(a), []);
  gleich('«Kommt nicht wieder»: weg auch nach weiteren Zahlungen und auf dem anderen Gerät',
    stand(vereine('Kommt nicht wieder', a, b, basis).daten), []);

  const still = antworte(mieten('2027-01-01', '2027-02-01', '2027-03-01'), '2027-03-10', 'stimmt');
  gleich('Ausgeblieben erst ab dem 46. Tag nach dem Termin', ['2027-05-16', '2027-05-17']
    .map((tag) => findeRegelmaessige(still, tag).eintraege[0].ausgeblieben), [false, true]);
  const weiter = antworte(structuredClone(still), '2027-05-17', 'stimmt', '10:00', '2027-05-17');
  gleich('«Läuft weiter»: wieder erwartet am 01.06.2027',
    findeRegelmaessige(weiter, '2027-05-17').eintraege.map((e) => [e.ausgeblieben, e.faellig]), [[false, '2027-06-01']]);
  gleich('«Beendet»: weg', stand(antworte(still, '2027-05-17', 'beendet', '10:00'), '2027-05-17'), []);

  const abos = leereDaten(ZEIT);
  zahle(abos, 'Test', 'Freizeit', '5', '2027-03-05', '2027-04-05', '2027-05-05');
  zahle(abos, 'Test', 'Freizeit', '11', '2027-03-20', '2027-04-20', '2027-05-20');
  for (const e of findeRegelmaessige(abos, JUNI).eintraege) bestaetige(abos, e, 'stimmt', um('09:00'));
  zahle(abos, 'Test', 'Freizeit', '5', '2027-06-05');
  gleich('Zwei Abos an derselben Stelle führen sich getrennt nach', stand(abos),
    [['Test', 1100, '2027-06-20', true], ['Test', 500, '2027-07-05', true]]);

  const reihe = leereDaten(ZEIT);
  rechnung(reihe, '1500', '2027-01-25', 'monatlich', 'Muster Immobilien');
  liesEin(reihe, BEISPIEL, '10:00', mitTreffern(reihe, BEISPIEL));
  const danach = liesEin(reihe, [feste('24.02.2027', MIETE[1], 'L0009', '1500.00', '', '4000.00')], '11:00');
  gleich('Rechnungsreihe einmal bestätigt: beim nächsten Auszug vorausgewählt',
    [danach.fragen.length, danach.offen, danach.bezahlte], [1, 0, 1]);
}

function pruefeVieleRegeln() {
  const daten = leereDaten(ZEIT);
  const buchstaben = (i) => String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26));
  const namen = Array.from({ length: 500 }, (_, i) => `Testort${buchstaben(i >> 1)} ${i % 2 ? 'Nord' : 'Süd'}`);
  for (let i = 0; i < 5000; i += 1) {
    zahle(daten, namen[i % 500], 'Sonstiges', String(1 + (i % 97)), plusTage(JUNI, -(i % 360)));
  }
  for (const name of namen.slice(0, 300)) {
    hinzufuegen(daten.zuordnungen, { art: 'ausgabe', haendler: name, kategorie: 'Shopping' }, werk,
      `ausgabe/${name.replace(' ', '').toLowerCase()}`);
  }
  const zeilen = Array.from({ length: 200 }, (_, i) => karte(namen[i * 2], `V${1000 + i}`, '12.00'));
  const beginn = performance.now();
  const offen = nichtZugeordnete(daten, '2027-06');
  findeRegelmaessige(daten, JUNI);
  const vorschau200 = liesEin(daten, zeilen);
  const dauer = Math.round(performance.now() - beginn);
  gleich('300 Regeln: Sie gelten in der Vorschau', [offen.haendler.length, vorschau200.gruppen.filter((g) => !g.pruefen).length],
    [20, 150]);
  zeile('Assistent und Vorschau mit 5’000 Buchungen und 300 Regeln rechnen', dauer <= 3000, 'höchstens 3000 ms', `${dauer} ms`);
}

async function pruefeAppMitHaken() {
  const daten = leereDaten(ZEIT);
  for (const ort of ['Basel', 'Bern', 'Zürich']) zahle(daten, `Testladen ${ort}`, 'Sonstiges', '10', heuteHier());
  await mitApp(neuesTestGithub(), { daten, zugang: testZugang(true), basis: daten }, async (app) => {
    const setze = async (haendler, kategorie, fuerAlle) => {
      app.klicke('Buchungen');
      [...app.inhalt.querySelectorAll('button')].find((k) => k.textContent.includes(haendler)).click();
      const feld = [...app.dialog.querySelectorAll('select')].find((f) => [...f.options].some((o) => o.value === kategorie));
      feld.value = kategorie;
      feld.dispatchEvent(new Event('change'));
      const haken = app.dialog.querySelector('input[name="fueralle"]');
      if (haken.checked !== fuerAlle) haken.click();
      app.bestaetige();
      await app.dialogZu();
      const stand = await entschluessle(app.tresor, await app.speicher.lies());
      return [stand.buchungen.filter((b) => b.kategorie === kategorie).length, aktive(stand.zuordnungen).length];
    };
    gleich('App: Buchung ohne Haken geändert: nur diese eine, nichts gelernt',
      await setze('Testladen Bern', 'Shopping', false), [1, 0]);
    gleich('App: Buchung mit Haken geändert: alle dieser Stelle in Sonstiges, einmal gelernt',
      await setze('Testladen Basel', 'Lebensmittel', true), [2, 1]);
  });
}

// Die App rechnet mit dem echten Datum, darum liegen diese Daten vor dem heutigen Tag.
function heuteHier() {
  const jetzt = new Date();
  return new Date(jetzt.getTime() - jetzt.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

async function pruefeAppMitAssistent() {
  const letzter = plusMonate(monatVon(heuteHier()), -1);
  const boese = '<img src=x onerror=alert(1)>';
  const daten = mitTestshop(beispielA(letzter), letzter);
  zahle(daten, boese, 'Sonstiges', '1', `${letzter}-02`);
  const github = neuesTestGithub();
  await mitApp(github, { daten, zugang: testZugang(true), basis: daten }, async (app) => {
    const iv = async () => String((await app.speicher.lies()).iv);
    github.datei = await schreibeSicherung(app.tresor, daten);
    await app.speicher.schreibe(null, (await app.speicher.lies()).iv, { zugang: await verschluessle(app.tresor, testZugang(false)) });
    app.sperre();
    await app.entsperre();
    await warteBis('Abgleich', () => app.text().includes('Abgeglichen um'));
    const [ivVorher, anfragen] = [await iv(), github.anfragen];

    const { inhalt } = app;
    app.klicke('Übersicht');
    gleich('App: Die Übersicht zeigt das teurere Abo',
      app.absaetze().filter((p) => p.includes('teurer geworden')).length, 1);
    app.klicke('Zum Assistenten');
    gleich('App: Fünf Abschnitte von oben nach unten', [...inhalt.querySelectorAll('h2')].map((h) => h.textContent),
      ['Das fällt auf', 'Kommt immer wieder', 'Verlauf', 'Noch nicht zugeordnet', 'Frage an die KI']);
    [...inhalt.querySelectorAll('button.buchung')].find((k) => k.textContent.startsWith(formatMonat(letzter))).click();
    gleich('App: Antippen im Verlauf öffnet die Auswertung dieses Monats',
      app.absaetze().some((p) => p.startsWith(`Ausgaben im ${formatMonat(letzter)}: `)), true);
    app.klicke('Jahr');
    gleich('App: Auswertung des Jahres', app.absaetze().some((p) => p.startsWith(`Ausgaben im Jahr ${letzter.slice(0, 4)}: `)), true);
    app.klicke('Assistent');
    // Wegen der älteren Ausgabe bei Testshop zählen hier vier Monate zum Durchschnitt.
    gleich('App: Beide Zahlen stehen da, der Händlername ist nur Text',
      [app.text().includes('Lebensmittel: CHF 480.00, im Schnitt CHF 290.00'), app.text().includes(boese),
        inhalt.querySelectorAll('img').length], [true, true, 0]);
    const aufklappbare = [...inhalt.querySelectorAll('details')];
    for (const d of aufklappbare) d.open = true;
    await warteBis('Aufklappen', () => aufklappbare.every((d) => d.children.length > 1));
    gleich('App: Jeder Betrag führt zu den Buchungen', aufklappbare.every((d) => d.querySelector('button.buchung')), true);

    const rahmen = inhalt.parentElement;
    rahmen.hidden = false;
    rahmen.style.width = '375px';
    const oben = ['Liste', 'Auswertung', 'Assistent'].map((text) => app.finde(text).getBoundingClientRect().top);
    gleich('App: Bei 375 Pixeln läuft nichts hinaus, die drei Ansichten stehen nebeneinander',
      [inhalt.scrollWidth <= inhalt.clientWidth, new Set(oben).size], [true, 1]);
    rahmen.hidden = true;
    await warte(3500);
    gleich('App: Ansehen speichert nichts und löst keinen Abgleich aus',
      [await iv() === ivVorher, github.anfragen - anfragen], [true, 0]);

    const frageShopping = () => {
      const karte = [...inhalt.querySelectorAll('.karte')]
        .find((k) => k.querySelector('select') && k.textContent.startsWith('Testshop'));
      karte.querySelector('select').value = 'Shopping';
      [...karte.querySelectorAll('button')].find((k) => k.textContent === 'Zuordnen').click();
    };
    frageShopping();
    gleich('App: Die Rückfrage nennt die Anzahl', app.dialog.textContent.includes('3 Ausgaben von Testshop'), true);
    app.klicke('Abbrechen');
    gleich('App: Abbrechen ändert nichts', await iv() === ivVorher, true);
    frageShopping();
    app.bestaetige();
    await app.dialogZu();
    const gespeichert = async () => entschluessle(app.tresor, await app.speicher.lies());
    gleich('App: Zuordnen speichert alles auf einmal',
      (await gespeichert()).buchungen.filter((b) => b.kategorie === 'Shopping').length, 3);

    gleich('App: «Als Rechnung erfassen» gibt es nicht mehr', app.text().includes('Als Rechnung erfassen'), false);
    app.klicke('Stimmt');
    await warteBis('Bestätigt', () => app.text().includes('bestätigt, nächste am'));
    const { rechnungen, bestaetigungen } = await gespeichert();
    gleich('App: «Stimmt» merkt sich die Zahlung und legt keine Rechnung an',
      [bestaetigungen.map((b) => [b.haendler, b.zustand]), rechnungen.length, app.text().includes('Total CHF 18’700.80 im Jahr')],
      [[['Muster Immobilien', 'stimmt']], 0, true]);

    app.sperre();
    gleich('App: Sperren leert den Assistenten', app.text(), '');
    await app.entsperre();
    app.klicke('Übersicht');
    gleich('App: Die Übersicht zeigt, was im laufenden Monat noch erwartet wird',
      ['Erwartete Zahlungen', 'nach erwarteten Zahlungen'].map((text) => app.text().includes(text)), [true, true]);
    app.klicke('Buchungen');
    gleich('App: Danach beginnt es wieder mit der Liste', app.finde('Liste').getAttribute('aria-pressed'), 'true');
  });
}

async function pruefeAppMitVielenUndOhneBuchungen() {
  const viele = leereDaten(ZEIT);
  const kategorien = ['Sonstiges', 'Lebensmittel', 'Freizeit', 'Shopping'];
  for (let i = 0; i < 5000; i += 1) {
    zahle(viele, `Test ${i % 211}`, kategorien[i % 4], String(1 + (i % 97)), plusTage(heuteHier(), -(i % 720)));
  }
  await mitApp(neuesTestGithub(), { daten: viele, zugang: testZugang(true), basis: viele }, async (app) => {
    app.klicke('Buchungen');
    const { inhalt } = app;
    inhalt.parentElement.hidden = false;
    const beginn = performance.now();
    app.klicke('Assistent');
    const hoehe = inhalt.offsetHeight;
    const dauer = Math.round(performance.now() - beginn);
    inhalt.parentElement.hidden = true;
    zeile('App: Assistent mit 5’000 Buchungen', hoehe > 0 && dauer <= 1000, 'höchstens 1000 ms', `${dauer} ms`);
  });
  const leere = leereDaten(ZEIT);
  await mitApp(neuesTestGithub(), { daten: leere, zugang: testZugang(true), basis: leere }, async (app) => {
    app.klicke('Buchungen');
    app.klicke('Assistent');
    gleich('App: Ohne Buchungen steht in jedem Abschnitt ein Satz',
      [app.absaetze().filter((p) => p === 'Hier fehlen noch Buchungen.').length, app.text().includes('NaN')], [4, false]);
  });
}

// ---------- Rechnungen einlesen und erinnern ----------

const angaben = (...teile) => ['', '', 'S1', ...teile].join('/');

// Der Text eines erfundenen QR-Codes. «anders» ersetzt einzelne Zeilen.
function qrText(anders = {}) {
  return Object.assign(Array(32).fill(''), {
    0: 'SPC', 1: '0200', 2: '1', 3: 'CH4431999123000889012', 4: 'S', 5: 'Muster Zahnarzt AG', 6: 'Musterweg',
    7: '1', 8: '8000', 9: 'Zürich', 10: 'CH', 18: '240.50', 19: 'CHF', 27: 'QRR',
    28: '210000000003139471430009017', 30: 'EPD', 31: angaben('11', '270601', '40', '0:30'),
  }, anders).join('\n');
}

function pruefeQrRechnung() {
  const faellig = (anders, text = '') => deuteFund([qrText(anders)], text)[0].faellig || '';
  const ohne = { 31: '' };
  gleich('QR: Rechnungsdatum plus 30 Tage', faellig(), '2027-07-01');
  gleich('QR: Skonto zählt nicht, es gelten 30 Tage', faellig({ 31: angaben('11', '270601', '40', '2:10;0:30') }), '2027-07-01');
  gleich('QR: Ohne Rechnungsangaben bleibt die Fälligkeit leer', faellig(ohne), '');
  const text = 'Rechnungsdatum 01.06.2027, zahlbar bis 25.06.2027';
  gleich('PDF: Datum bei «zahlbar bis»', faellig(ohne, text), '2027-06-25');
  gleich('PDF: Zwei verschiedene Daten, Fälligkeit leer', faellig(ohne, `${text}, fällig am 28.06.2027`), '');
  gleich('Zwei Rechnungen in einer Datei: beide zur Wahl, das Datum im Text zählt nicht',
    deuteFund([qrText(), qrText({ 18: '99.00', 31: '' })], text).map((r) => [r.betrag, r.faellig]),
    [[24050, '2027-07-01'], [9900, '']]);
  gleich('QR: Betrag leer',leseQrText(qrText({ 18: '' })).betrag, null);
  gleich('QR: Andere Zeilenumbrüche', leseQrText(qrText().replaceAll('\n', '\r\n')), leseQrText(qrText()));
  gleich('QR: Adressart K', leseQrText(qrText({ 4: 'K', 6: 'Musterweg 1', 7: '8000 Zürich', 8: '', 9: '' })).empfaenger,
    'Muster Zahnarzt AG');
  const { iban, referenz } = leseQrText(qrText());
  gleich('Prüfziffern: richtig, IBAN falsch, Referenz falsch',
    [{ iban, referenz }, { iban: iban.replace('CH44', 'CH45'), referenz }, { iban, referenz: referenz.replace(/7$/, '8') }]
      .map((konto) => warnungenZu(konto).length), [0, 1, 1]);
  const meldung = (code) => {
    try {
      deuteFund([code], '');
      return 'angenommen';
    } catch (fehler) {
      return fehler.message;
    }
  };
  gleich('QR in EUR abgelehnt', meldung(qrText({ 19: 'EUR' })).startsWith('Diese Rechnung lautet auf EUR.'), true);
  gleich('QR mit Webadresse abgelehnt', meldung(new URL('zahlen', document.baseURI).href).includes('keine Schweizer QR-Rechnung'), true);
}

function pruefeErinnern() {
  const termin = (faellig, uhrzeit = '10:00') => terminTag(faellig, 3, '2027-06-10', uhrzeit);
  gleich('Termin: 3 Tage vorher, sonst der nächste Morgen, sonst keiner',
    ['2027-07-01', '2027-06-12', '2027-06-10'].map((tag) => termin(tag)), ['2027-06-28', '2027-06-11', null]);
  gleich('Termin heute: vor 09:00 noch möglich, danach morgen',
    [termin('2027-06-13', '08:00'), termin('2027-06-13')], ['2027-06-10', '2027-06-11']);
  const a = leereDaten(ZEIT);
  rechnung(a, '80', '2027-06-20');
  const b = structuredClone(a);
  const alt = structuredClone(a);
  delete alt.vorgaben;
  alt.version = 4;
  const neu = pruefeDaten(alt);
  gleich('Bestand der Version 4 öffnet sich mit Vorlaufzeit 3', [neu.version, vorlaufzeit(neu), neu.rechnungen],
    [5, 3, a.rechnungen]);
  setzeVorlaufzeit(a, 5, um('10:00'));
  gleich('Vorlaufzeit nach dem Abgleich auf beiden Geräten gleich',
    [[a, b], [b, a]].map(([x, y]) => vorlaufzeit(fuehreZusammen(x, y).daten)), [5, 5]);
}

async function beispielBild() {
  const bild = new Image();
  bild.src = 'fremd/beispiel-qr.png';
  await bild.decode();
  const flaeche = document.createElement('canvas');
  [flaeche.width, flaeche.height] = [bild.naturalWidth, bild.naturalHeight];
  flaeche.getContext('2d').drawImage(bild, 0, 0);
  return new File([await new Promise((fertig) => { flaeche.toBlob(fertig); })], 'foto.png', { type: 'image/png' });
}

// Das Beispiel-PDF liefert nur «start.py» als Skript, bei GitHub fehlt es.
async function beispielPdf() {
  const da = await new Promise((fertig) => {
    const skript = document.createElement('script');
    skript.src = 'fremd/beispiel-rechnung.js';
    skript.onload = () => fertig(true);
    skript.onerror = () => fertig(false);
    document.head.append(skript);
  });
  if (!da) return null;
  return new File([Uint8Array.from(atob(window.beispielRechnung), (z) => z.charCodeAt(0))], 'rechnung.pdf');
}

function verschluesseltesPdf() {
  let pdf = '%PDF-1.4\n';
  const stellen = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [] /Count 0 >>',
    `<< /Filter /Standard /V 1 /R 2 /P -4 /O <${'41'.repeat(32)}> /U <${'42'.repeat(32)}> >>`,
  ].map((inhalt, i) => {
    const stelle = pdf.length;
    pdf += `${i + 1} 0 obj\n${inhalt}\nendobj\n`;
    return `${String(stelle).padStart(10, '0')} 00000 n \n`;
  });
  const beginn = pdf.length;
  pdf += `xref\n0 4\n0000000000 65535 f \n${stellen.join('')}trailer\n`
    + `<< /Size 4 /Root 1 0 R /Encrypt 3 0 R /ID [<00> <00>] >>\nstartxref\n${beginn}\n%%EOF\n`;
  return new File([pdf], 'geschuetzt.pdf');
}

async function pruefeAppMitRechnungen() {
  const boese = '<img src=x onerror=alert(1)>';
  const daten = leereDaten(ZEIT);
  rechnung(daten, '10', '2027-06-09', 'keine', boese);
  rechnung(daten, '20', '2027-06-13', 'keine', 'Drei Tage AG');
  rechnung(daten, '30', '2027-06-14', 'keine', 'Vier Tage AG');
  bezahleRechnung(daten, rechnung(daten, '40', '2027-05-25', 'monatlich', 'Folge AG').id, '2027-05-25', werk);
  let tagImJuni = 10;
  const uhr = () => new Date(2027, 5, tagImJuni, 10, 0);
  await mitApp(neuesTestGithub(), { daten, zugang: testZugang(true), basis: daten, uhr }, async (app) => {
    const { dialog, inhalt } = app;
    const gespeicherte = async () => aktive((await entschluessle(app.tresor, await app.speicher.lies())).rechnungen);
    const werte = () => [...dialog.querySelectorAll('input')].map((feld) => feld.value);
    const datum = () => dialog.querySelector('input[type="date"]').value;
    const zeigt = (text) => warteBis(text, () => dialog.open && dialog.textContent.includes(text));
    const liesDatei = async (datei, titel) => {
      app.klicke('Rechnungen');
      app.klicke('Rechnung einlesen');
      const ablage = new DataTransfer();
      ablage.items.add(datei);
      dialog.querySelector('input').files = ablage.files;
      app.bestaetige();
      await zeigt(titel);
    };
    const abbrechen = async () => {
      app.klicke('Abbrechen');
      await app.dialogZu();
    };
    const pruefen = 'Rechnung prüfen und speichern';

    app.klicke('Übersicht');
    const abschnitt = [...inhalt.querySelectorAll('h2')].find((h) => h.textContent === 'Jetzt daran denken').parentElement;
    gleich('App: Erinnert an Überfälliges und an die nächsten 3 Tage, der Empfänger ist nur Text',
      [[boese, 'Drei Tage AG', 'Vier Tage AG'].map((name) => abschnitt.textContent.includes(name)),
        inhalt.querySelectorAll('img').length], [[true, true, false], 0]);

    const bild = await beispielBild();
    await liesDatei(bild, pruefen);
    gleich('App: Bild eingelesen, Formular ausgefüllt', [werte().includes('240.50'), datum()], [true, '2027-07-01']);
    gleich('App: Vor dem Speichern steht nichts in der Liste', (await gespeicherte()).length, 5);
    app.bestaetige();
    await zeigt('Rechnung gespeichert');
    const neue = (await gespeicherte()).find((r) => r.empfaenger === 'Muster Zahnarzt AG');
    gleich('App: Nach dem Speichern samt IBAN erfasst', [neue.betrag, neue.faellig, neue.iban],
      [24050, '2027-07-01', 'CH4431999123000889012']);

    const kennung = (kalender) => kalender.match(/^UID:(.*)$/m)[1];
    const erste = await fangeDownload(() => app.bestaetige());
    await app.dialogZu();
    const ausListe = async (name) => {
      const karte = [...inhalt.querySelectorAll('.karte')].find((k) => k.textContent.includes(name) && k.textContent.includes('In Kalender'));
      [...karte.querySelectorAll('button')].find((k) => k.textContent === 'In Kalender').click();
      await warteBis('Kalender', () => dialog.open);
      const kalender = await fangeDownload(() => app.bestaetige());
      await app.dialogZu();
      return kalender;
    };
    gleich('App: Kalenderdatei mit Termin und Alarm, ohne Angaben zur Rechnung',
      ['Rechnung fällig', '20270628T090000', 'BEGIN:VALARM', 'Zahnarzt', '240.50', 'CH44', neue.referenz, neue.id]
        .map((teil) => erste.includes(teil)), [true, true, true, false, false, false, false, false]);
    // Ab dem 24.06. steht die Rechnung vom 01.07. in der Liste des laufenden Monats.
    tagImJuni = 24;
    app.klicke('Rechnungen');
    gleich('App: Gleiche Rechnung, gleiche Kennung', kennung(await ausListe('Muster Zahnarzt AG')), kennung(erste));
    gleich('App: Kennung einer Folgerechnung verrät kein Datum', kennung(await ausListe('Folge AG')).includes('2027-06'), false);

    await liesDatei(bild, pruefen);
    gleich('App: Gleiche Rechnung nochmals, Warnung nennt die bestehende',
      dialog.textContent.includes('vermutlich schon erfasst: Muster Zahnarzt AG'), true);
    await abbrechen();

    const pdf = await beispielPdf();
    if (pdf) {
      await liesDatei(pdf, pruefen);
      gleich('App: PDF mit zwei Daten, Fälligkeit leer, der Hinweis nennt beide',
        [datum(), ...['01.07.2027', '25.06.2027'].map((tag) => dialog.textContent.includes(tag))], ['', true, true]);
      app.bestaetige();
      await warte(300);
      gleich('App: Ohne Datum lässt sich nicht speichern', [dialog.open, (await gespeicherte()).length], [true, 6]);
      await abbrechen();
    } else {
      zeile('App: PDF einlesen', false, 'eingelesen', 'nur am Computer mit Start.bat geprüft');
    }

    for (const [datei, meldung] of [
      [new File(['%PDF-1.7 kaputt'], 'kaputt.pdf'), 'beschädigt'],
      [verschluesseltesPdf(), 'mit einem Passwort geschützt'],
      [new File([new Uint8Array(20 * 1024 * 1024 + 1)], 'gross.pdf'), 'grösser als 20 MB'],
    ]) {
      await liesDatei(datei, 'Nicht eingelesen');
      gleich(`App: ${datei.name} wird verständlich abgelehnt`,
        [dialog.textContent.includes(meldung), Boolean(app.finde('Von Hand erfassen'))], [true, true]);
      await abbrechen();
    }
    gleich('App: Danach läuft sie weiter, nichts kam dazu', (await gespeicherte()).length, 6);

    const rahmen = inhalt.parentElement;
    rahmen.hidden = false;
    rahmen.style.width = '375px';
    gleich('App: Bei 375 Pixeln läuft nichts hinaus', ['Übersicht', 'Rechnungen', 'Mehr'].map((ansicht) => {
      app.klicke(ansicht);
      return inhalt.scrollWidth <= inhalt.clientWidth;
    }), [true, true, true]);
    rahmen.hidden = true;
  });
}

// ---------- Fragen an die KI ----------

const KI_SCHLUESSEL = 'sk-ant-erfunden-0000000000';
const KI_GEHEIM = [
  'Geheimladen', 'Muster, Anna', 'Privatnotiz', 'Geheimpraxis', 'CH4431999123000889012', SCHLUESSEL, KI_SCHLUESSEL,
];

function kiDaten() {
  const daten = leereDaten(ZEIT);
  const erfasse = (art, haendler, kategorie, betrag) => speichereBuchung(daten, {
    art, haendler, betrag, datum: '2027-06-05', kategorie, notiz: 'Privatnotiz',
  }, null, werk);
  erfasse('ausgabe', 'Geheimladen', 'Lebensmittel', '100');
  erfasse('ausgabe', 'Muster, Anna', 'Lebensmittel', '50');
  erfasse('ausgabe', 'Geheimladen', 'Umbuchungen', '999');
  speichereRechnung(daten, {
    empfaenger: 'Geheimpraxis', betrag: '240.50', faellig: '2027-06-20', kategorie: 'Sonstiges',
    notiz: 'Privatnotiz', wiederholung: 'monatlich', iban: 'CH4431999123000889012',
  }, null, werk);
  speichereBudget(daten, { monat: '2027-06', kategorie: 'Lebensmittel', betrag: '400' }, null, werk);
  return daten;
}

const alsAntwort = (inhalt, status = 200) => new Response(JSON.stringify(inhalt), { status });
const kiText = (text, grund = 'end_turn') => alsAntwort({
  stop_reason: grund, content: [{ type: 'text', text }], usage: { input_tokens: 1000, output_tokens: 500 },
});
const ohneNetz = () => { throw new TypeError('Kein Netz'); };
const bisAbbruch = ({ signal }) => new Promise((_, lehneAb) => {
  signal.addEventListener('abort', () => lehneAb(new DOMException('Abbruch', 'AbortError')));
});

async function pruefeKi() {
  const koerper = stelleFrageZusammen(kiDaten(), '2027-06', '2027-06-10', ' Wie viel? ');
  const { content } = koerper.messages[0];
  gleich('KI: Zwei Einkäufe ergeben eine Summe, Umbuchungen zählen nicht',
    ['Juni 2027: Einnahmen 0.00, Ausgaben 150.00', '- Lebensmittel: 150.00', '100.00', '999.00']
      .map((teil) => content.includes(teil)), [true, true, false, false]);
  gleich('KI: Zwölf Monate, Budget, Jahressumme und Frage stehen da',
    ['Juli 2026:', 'Juni 2026:', '- Lebensmittel: 400.00', 'Summe im Jahr: 2886.00', '240.50', 'Frage: Wie viel?']
      .map((teil) => content.includes(teil)), [true, false, true, true, false, true]);
  gleich('KI: Nur die vorgesehenen Felder', Object.keys(koerper).sort(),
    ['fallbacks', 'max_tokens', 'messages', 'model', 'output_config', 'system']);
  for (const [was, text] of [['Leere', ' '], ['Zu lange', 'x'.repeat(501)], ['Mit Schlüssel', KI_SCHLUESSEL]]) {
    await abgelehnt(`KI: ${was} Frage`, () => stelleFrageZusammen(kiDaten(), '2027-06', '2027-06-10', text), EingabeFehler);
  }
  gleich('KI: 1’000 Token Eingabe und 500 Ausgabe', ungefaehreKosten({ input_tokens: 1000, output_tokens: 500 }).toFixed(3), '0.014');

  const fehler = (typ, message) => ({ type: 'error', error: { type: typ, message: `${message} ${KI_SCHLUESSEL}` } });
  const abgelaufen = new AbortController();
  abgelaufen.abort(ZU_LANGE);
  for (const [was, antworte, art, signal] of [
    ['401', () => alsAntwort(fehler('authentication_error', 'invalid'), 401), 'schluessel'],
    ['400 ohne Guthaben', () => alsAntwort(fehler('invalid_request_error', 'Your credit balance is too low'), 400), 'guthaben'],
    ['anderes 400', () => alsAntwort(fehler('invalid_request_error', 'invalid'), 400), 'anfrage'],
    ['403', () => alsAntwort({}, 403), 'berechtigung'],
    ['404', () => alsAntwort({}, 404), 'modell'],
    ['429', () => alsAntwort({}, 429), 'zuViele'],
    ['500', () => new Response('kein JSON', { status: 500 }), 'ueberlastet'],
    ['529', () => alsAntwort({}, 529), 'ueberlastet'],
    ['kein Netz', ohneNetz, 'offline'],
    ['unlesbare Antwort', () => new Response('<html>'), 'antwort'],
    ['refusal', () => kiText('Teil', 'refusal'), 'abgelehnt'],
    ['max_tokens ohne Text', () => kiText('', 'max_tokens'), 'zuLang'],
    ['Zeitgrenze', bisAbbruch, 'frist', abgelaufen.signal],
  ]) {
    let anfragen = 0;
    const netz = async (_, optionen) => { anfragen += 1; return antworte(optionen); };
    const ergebnis = await frageKi(KI_SCHLUESSEL, koerper, netz, signal).catch((f) => f);
    gleich(`KI: Verständliche Meldung, nie ein zweiter Versuch: ${was}`,
      [ergebnis instanceof KiFehler, ergebnis.art, Boolean(ergebnis.message), String(ergebnis.message).includes(KI_SCHLUESSEL), anfragen],
      [true, art, true, false, signal ? 0 : 1]);
  }
  const lang = await frageKi(KI_SCHLUESSEL, koerper, async () => kiText('Anfang', 'max_tokens'));
  gleich('KI: Zu lange Antwort erscheint und gilt als abgeschnitten', [lang.text, lang.abgeschnitten], ['Anfang', true]);
}

async function pruefeAppMitKi() {
  const daten = kiDaten();
  const github = neuesTestGithub();
  const anfragen = [];
  let antworte = () => kiText('Alles gut.');
  const netzGithub = github.netz;
  github.netz = async (adresse, optionen) => {
    if (new URL(adresse).hostname !== 'api.anthropic.com') return netzGithub(adresse, optionen);
    anfragen.push({ adresse, ...optionen });
    return antworte(optionen);
  };
  const uhr = () => new Date(2027, 5, 10, 10, 0);
  await mitApp(github, { daten, zugang: testZugang(true), basis: daten, uhr }, async (app) => {
    const { dialog, inhalt } = app;
    const feld = () => inhalt.querySelector('.ki textarea');
    const zumAssistenten = () => {
      app.klicke('Buchungen');
      app.klicke('Assistent');
    };
    const oeffneVorschau = (text) => {
      feld().value = text;
      feld().dispatchEvent(new Event('input'));
      app.klicke('Vorschau');
    };
    const sende = async () => {
      oeffneVorschau('Wie viel gebe ich aus?');
      app.bestaetige();
      await app.dialogZu();
    };
    const hatAntwort = () => app.text().includes('KI-Antwort, kann falsch sein');

    zumAssistenten();
    gleich('App: KI ist am Anfang ausgeschaltet, ohne Fragefeld',
      [feld(), Boolean(app.finde('Einrichten')), anfragen.length], [null, true, 0]);
    app.klicke('Einrichten');
    const meldungNach = async (schluessel) => {
      app.bestaetige('on', schluessel);
      await warteBis('Meldung im Dialog', () => dialog.querySelector('.fehler')?.textContent);
      return dialog.querySelector('.fehler').textContent;
    };
    const ohneHaken = await meldungNach(KI_SCHLUESSEL);
    dialog.querySelector('input[type="checkbox"]').checked = true;
    const ohneSchluessel = await meldungNach('');
    gleich('App: Ohne Haken oder Schlüssel lässt sich die KI nicht einschalten',
      [ohneHaken.includes('Das ist mir klar'), ohneSchluessel.includes('Schlüssel'), await app.speicher.lies('ki'), feld()],
      [true, true, null, null]);
    app.bestaetige('on', KI_SCHLUESSEL);
    await app.dialogZu();
    gleich('App: Eingeschaltet, der Schlüssel liegt nur verschlüsselt da und erscheint nicht',
      [Boolean(feld()), (await entschluessle(app.tresor, await app.speicher.lies('ki'))).schluessel === KI_SCHLUESSEL,
        inhalt.innerText.includes(KI_SCHLUESSEL)], [true, true, false]);

    antworte = () => alsAntwort({
      stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 500 },
      content: [{ type: 'text', text: '<img src=x onerror=alert(1)>' }, { type: 'unbekannt', text: 'Verborgenes' },
        { type: 'text', text: ' Zweiter Teil' }],
    });
    oeffneVorschau('Wofür gebe ich am meisten aus?');
    const vorschauText = dialog.textContent;
    const passt = [...dialog.querySelectorAll('.notiz')].every((p) => p.scrollWidth <= p.clientWidth);
    await warte(300);
    gleich('App: Die Vorschau sendet nichts', anfragen.length, 0);
    app.bestaetige();
    await warteBis('Antwort der KI', hatAntwort);
    const [{ adresse, method, headers, body }] = anfragen;
    const { messages, system, ...weitere } = JSON.parse(body);
    const gesendetes = [...messages.map((n) => n.content), system, ...Object.entries(weitere).flat()
      .map((wert) => (typeof wert === 'string' ? wert : JSON.stringify(wert)))];
    gleich('App: «Senden» ergibt genau eine Anfrage, alles darin stand in der Vorschau',
      [anfragen.length, method, new URL(adresse).pathname, gesendetes.filter((teil) => !vorschauText.includes(teil)), passt],
      [1, 'POST', '/v1/messages', [], true]);
    gleich('App: Gesendet wird die Summe, nichts Vertrauliches',
      [body.includes('- Lebensmittel: 150.00'), KI_GEHEIM.filter((teil) => (body + adresse).includes(teil))], [true, []]);
    gleich('App: Der KI-Schlüssel steht nur in seiner Kopfzeile, jener für GitHub nirgends',
      [Object.keys(headers).filter((name) => headers[name].includes(KI_SCHLUESSEL)), JSON.stringify(headers).includes(SCHLUESSEL)],
      [['x-api-key'], false]);
    gleich('App: Die Antwort ist nur Text, beide Textblöcke erscheinen, der unbekannte nicht',
      [app.text().includes('<img src=x onerror=alert(1)> Zweiter Teil'), app.text().includes('Verborgenes'),
        inhalt.querySelectorAll('img').length], [true, false, 0]);
    gleich('App: Ungefähre Kosten', app.text().includes('ungefähr 0.014 USD'), true);

    const rahmen = inhalt.parentElement;
    rahmen.hidden = false;
    rahmen.style.width = '375px';
    const schmal = [inhalt.scrollWidth <= inhalt.clientWidth];
    app.klicke('Mehr');
    schmal.push(inhalt.scrollWidth <= inhalt.clientWidth);
    rahmen.hidden = true;
    gleich('App: KI bei 375 Pixeln, nichts läuft hinaus', schmal, [true, true]);
    zumAssistenten();

    for (const [was, antwort, teil] of [
      ['refusal', () => kiText('', 'refusal'), 'beantwortet diese Frage nicht'],
      ['401', () => alsAntwort({}, 401), 'nimmt den Schlüssel nicht an'],
      ['429', () => alsAntwort({}, 429), 'Zu viele Anfragen'],
      ['529', () => alsAntwort({}, 529), 'überlastet'],
      ['kein Netz', ohneNetz, 'Keine Verbindung'],
      ['Abbruch', bisAbbruch, 'Abgebrochen'],
    ]) {
      antworte = antwort;
      const vorher = anfragen.length;
      await sende();
      if (was === 'Abbruch') {
        await warteBis('Anfrage unterwegs', () => anfragen.length > vorher);
        app.klicke('Abbrechen');
      }
      await warteBis(`Meldung ${was}`, () => inhalt.querySelector('.ki .fehler'));
      const text = inhalt.querySelector('.ki .fehler').textContent;
      gleich(`App: Verständliche Meldung der KI: ${was}`,
        [text.includes(teil), text.includes(KI_SCHLUESSEL), hatAntwort(), anfragen.length - vorher], [true, false, false, 1]);
    }

    antworte = () => kiText('Alles gut.');
    await sende();
    await warteBis('Antwort der KI', hatAntwort);
    app.sperre();
    gleich('App: Sperren löscht die Antwort', app.text(), '');
    await app.entsperre();
    await warteBis('KI eingeschaltet', () => app.finde('Ausschalten'));
    zumAssistenten();
    gleich('App: Nach dem Entsperren sind Frage und Antwort weg', [hatAntwort(), feld().value], [false, '']);

    github.datei = await schreibeSicherung(app.tresor, leereDaten(ZEIT));
    app.klicke('Mehr');
    const sicherung = await leseSicherung(await fangeDownload(() => app.klicke('Sicherung herunterladen')), PASSWORT);
    await warteBis('Datum der Sicherung', () => app.text().includes('Letzte Sicherung heruntergeladen'));
    await warteBis('Lage des Abgleichs', () => app.finde('Sicherung gilt für alle Geräte'));
    app.klicke('Sicherung gilt für alle Geräte');
    app.bestaetige();
    await app.dialogZu();
    const online = await leseSicherung(github.datei, PASSWORT);
    gleich('App: Sicherung und Online-Stand enthalten den KI-Schlüssel nicht',
      [sicherung, online].map((stand) => [stand.buchungen.length, JSON.stringify(stand).includes(KI_SCHLUESSEL)]),
      [[3, false], [3, false]]);

    const vorher = anfragen.length;
    app.klicke('Ausschalten');
    app.bestaetige();
    await app.dialogZu();
    const eintrag = await app.speicher.lies('ki');
    zumAssistenten();
    gleich('App: «Ausschalten» entfernt den Schlüssel und das Fragefeld',
      [eintrag, feld(), anfragen.length - vorher], [null, null, 0]);
  });
}

// ---------- Vorschläge der KI für «Sonstiges» ----------

function zuordnungsDaten() {
  const daten = leereDaten(ZEIT);
  for (const [haendler, betrag] of [['Zirkel Quax', '77.35'], ['Blorbo', '50'], ['Wumpel', '30'], ['Muster, Anna', '20']]) {
    speichereBuchung(daten, {
      art: 'ausgabe', haendler, betrag, datum: '2027-06-05', kategorie: 'Sonstiges', notiz: 'Privatnotiz',
    }, null, werk);
  }
  return daten;
}

const kiZuordnung = (...paare) => kiText(JSON.stringify({
  zuordnungen: paare.map(([nummer, kategorie]) => ({ nummer, kategorie })),
}));

async function pruefeAppMitKiZuordnung() {
  const daten = zuordnungsDaten();
  const haendler = [{ schluessel: 'a', name: 'Zirkel Quax' }, { schluessel: 'b', name: 'Blorbo' }];
  const lese = (text, abgeschnitten = false) => (
    [...leseZuordnung(daten, haendler, { letzterText: JSON.stringify(text), abgeschnitten })]);
  gleich('KI-Zuordnung: Nur bekannte Nummern und Kategorien zählen, nie Sonstiges oder Umbuchungen',
    lese({ zuordnungen: [[1, 'Lebensmittel'], [2, null], [3, 'Lebensmittel'], [0, 'Lebensmittel'], [2, 'Erfunden'],
      [2, 'Sonstiges'], [2, 'Umbuchungen']].map(([nummer, kategorie]) => ({ nummer, kategorie })) }), [['a', 'Lebensmittel']]);
  await abgelehnt('KI-Zuordnung: Falsche Form', () => lese({}), KiFehler);
  await abgelehnt('KI-Zuordnung: Abgeschnittene Antwort', () => lese({ zuordnungen: [] }, true), KiFehler);
  await abgelehnt('KI-Zuordnung: Ohne Händler', () => stelleZuordnungZusammen(daten, []), EingabeFehler);

  const github = neuesTestGithub();
  const anfragen = [];
  let antworte = () => kiText('', 'schema_enforcement_failed');
  const netzGithub = github.netz;
  github.netz = async (adresse, optionen) => {
    if (new URL(adresse).hostname !== 'api.anthropic.com') return netzGithub(adresse, optionen);
    anfragen.push(optionen.body);
    return antworte(optionen);
  };
  const uhr = () => new Date(2027, 5, 10, 10, 0);
  await mitApp(github, { daten, zugang: testZugang(true), basis: daten, uhr }, async (app) => {
    const { dialog, inhalt } = app;
    const stand = async () => Object.fromEntries((await entschluessle(app.tresor, await app.speicher.lies()))
      .buchungen.map((b) => [b.haendler, b.kategorie]));
    app.klicke('Buchungen');
    app.klicke('Assistent');
    app.klicke('KI einrichten');
    dialog.querySelector('input[type="checkbox"]').checked = true;
    app.bestaetige('on', KI_SCHLUESSEL);
    await app.dialogZu();
    const hole = async () => {
      app.klicke('KI-Vorschläge holen');
      const haken = [...dialog.querySelectorAll('input[type="checkbox"]')].map((h) => [h.name, h.checked]);
      app.bestaetige();
      await app.dialogZu();
      return haken;
    };
    const haken = await hole();
    gleich('App: Alle Namen stehen zur Wahl, die Person ist abgewählt', haken.map(([, an]) => an), [true, true, true, false]);
    await warteBis('Meldung', () => inhalt.querySelector('.zuordnen .fehler'));
    gleich('App: Ohne brauchbare Antwort gibt es eine Meldung und keinen Vorschlag',
      [inhalt.querySelector('.zuordnen .fehler').textContent.includes('nicht vollständig'),
        Boolean(app.finde('Alle Vorschläge übernehmen')), anfragen.length], [true, false, 1]);

    antworte = bisAbbruch;
    await hole();
    await warteBis('Anfrage unterwegs', () => anfragen.length === 2);
    app.klicke('KI abbrechen');
    await warteBis('Abbruch', () => inhalt.querySelector('.zuordnen .fehler')?.textContent.includes('Abgebrochen'));

    antworte = () => kiZuordnung([1, 'Lebensmittel'], [2, 'Lebensmittel'], [3, null]);
    await hole();
    await warteBis('Vorschläge', () => app.finde('Alle Vorschläge übernehmen'));
    gleich('App: An die KI gehen nur Namen, keine Beträge, Notizen, Daten oder Personen',
      ['Zirkel Quax', 'Blorbo', 'Wumpel', 'Muster, Anna', '77.35', '7735', 'Privatnotiz', '2027', KI_SCHLUESSEL]
        .map((teil) => anfragen[2].includes(teil)), [true, true, true, false, false, false, false, false, false]);
    gleich('App: Vorschläge allein ändern nichts', Object.values(await stand()).every((k) => k === 'Sonstiges'), true);
    const rahmen = inhalt.parentElement;
    rahmen.hidden = false;
    rahmen.style.width = '375px';
    gleich('App: KI-Vorschläge bei 375 Pixeln, nichts läuft hinaus', inhalt.scrollWidth <= inhalt.clientWidth, true);
    rahmen.hidden = true;

    app.klicke('Alle Vorschläge übernehmen');
    const felder = [...dialog.querySelectorAll('select')];
    gleich('App: Je Vorschlag steht die Kategorie zum Ändern da', felder.map((f) => f.value), ['Lebensmittel', 'Lebensmittel']);
    felder[1].value = 'Umbuchungen';
    felder[1].dispatchEvent(new Event('change'));
    app.bestaetige();
    await app.dialogZu();
    gleich('App: Bestätigtes und Korrigiertes ist gespeichert, der Rest bleibt', await stand(),
      { 'Zirkel Quax': 'Lebensmittel', Blorbo: 'Umbuchungen', Wumpel: 'Sonstiges', 'Muster, Anna': 'Sonstiges' });
    gleich('App: Danach ist kein Vorschlag mehr offen', Boolean(app.finde('Alle Vorschläge übernehmen')), false);

    antworte = () => kiZuordnung([1, 'Lebensmittel']);
    await hole();
    await warteBis('Neuer Vorschlag', () => app.finde('Alle Vorschläge übernehmen'));
    app.sperre();
    await app.entsperre();
    await warteBis('KI eingeschaltet', () => app.finde('Ausschalten'));
    app.klicke('Buchungen');
    app.klicke('Assistent');
    gleich('App: Unbestätigte Vorschläge bleiben auch nach dem Sperren', Boolean(app.finde('Alle Vorschläge übernehmen')), true);
  });
}

// ---------- Einstufen am Computer über das Claude-Abo ----------

async function pruefeAppMitAbo() {
  for (const [was, antworte, art] of [
    ['Abo-Limit', () => alsAntwort({ art: 'claudeLimit' }, 502), 'claudeLimit'],
    ['nicht angemeldet', () => alsAntwort({ art: 'claudeAnmeldung' }, 502), 'claudeAnmeldung'],
    ['älteres Startprogramm', () => new Response('Nein', { status: 405 }), 'computer'],
    ['unbekannte Art', () => alsAntwort({ art: 'toString' }, 502), 'computer'],
    ['Startprogramm beendet', ohneNetz, 'computer'],
  ]) {
    const fehler = await frageClaude({}, async () => antworte()).catch((f) => f);
    gleich(`Claude-Abo: Meldung bei: ${was}`, [fehler.art, Boolean(fehler.message)], [art, true]);
  }

  const daten = zuordnungsDaten();
  const github = neuesTestGithub();
  const anfragen = [];
  const netzGithub = github.netz;
  github.netz = async (adresse, optionen) => {
    if (adresse !== 'einstufen') return netzGithub(adresse, optionen);
    anfragen.push(optionen);
    return alsAntwort({ zuordnungen: [{ nummer: 1, kategorie: 'Lebensmittel' }, { nummer: 2, kategorie: 'Shopping' }] });
  };
  const uhr = () => new Date(2027, 5, 10, 10, 0);
  await mitApp(github, { daten, zugang: testZugang(true), basis: daten, uhr, abo: true }, async (app) => {
    const bestand = async () => pruefeDaten(await entschluessle(app.tresor, await app.speicher.lies()));
    app.klicke('Buchungen');
    app.klicke('Assistent');
    app.klicke('KI-Vorschläge holen');
    gleich('App: Mit dem Abo ohne Schlüssel, die Rückfrage nennt das Limit',
      [app.dialog.textContent.includes('Nutzungslimit deines Claude-Abos'), anfragen.length], [true, 0]);
    app.bestaetige();
    await app.dialogZu();
    await warteBis('Vorschläge', () => app.finde('Alle Vorschläge übernehmen'));
    const [{ headers, body }] = anfragen;
    gleich('App: An Claude Code gehen nur Kategorien und gewählte Namen',
      [Object.keys(headers), Object.keys(JSON.parse(body)), JSON.parse(body).haendler],
      [['content-type'], ['kategorien', 'haendler'], ['Zirkel Quax', 'Blorbo', 'Wumpel']]);
    const mitVorschlag = await bestand();
    gleich('App: Die Vorschläge sind verschlüsselt gespeichert, zugeordnet ist noch nichts',
      [mitVorschlag.vorschlaege.map((v) => v.kategorie), mitVorschlag.buchungen.every((b) => b.kategorie === 'Sonstiges')],
      [['Lebensmittel', 'Shopping'], true]);

    // Das andere Gerät kennt die Buchungen, aber noch keine Vorschläge.
    const anderes = fuehreZusammen(structuredClone(daten), mitVorschlag).daten;
    gleich('Abgleich: Das andere Gerät bekommt die Vorschläge',
      nichtZugeordnete(anderes, '2027-06').vorschlaege.map((h) => [h.name, h.vorschlag.kategorie]),
      [['Zirkel Quax', 'Lebensmittel'], ['Blorbo', 'Shopping']]);
    uebernehmeVorschlaege(anderes, nichtZugeordnete(anderes, '2027-06').vorschlaege, { ...werk, zeit: '2099-01-01T00:00:00.000Z' });
    const zurueck = fuehreZusammen(mitVorschlag, anderes, daten);
    gleich('Abgleich: Dort bestätigt, ist es auch hier zugeordnet und kein Vorschlag mehr offen',
      [pruefeDaten(zurueck.daten).buchungen.filter((b) => b.kategorie !== 'Sonstiges').length,
        aktive(zurueck.daten.vorschlaege).length, zurueck.konflikte], [2, 0, []]);

    const alt = structuredClone(mitVorschlag);
    delete alt.vorschlaege;
    gleich('Bestand der Fassung 9 ohne Vorschläge bleibt lesbar', pruefeDaten(alt).vorschlaege, []);
    await abgelehnt('Vorschlag ohne gültige Kategorie', () => (
      pruefeDaten({ ...structuredClone(mitVorschlag), vorschlaege: [{ ...mitVorschlag.vorschlaege[0], kategorie: 'x' }] })), EingabeFehler);
  });
}

// ---------- Rechnungen aus späteren Monaten ----------

async function pruefeAppMitSpaeteren() {
  const daten = leereDaten(ZEIT);
  const uhr = () => new Date(2026, 11, 31, 10, 0);
  await mitApp(neuesTestGithub(), { daten, zugang: testZugang(true), basis: daten, uhr }, async (app) => {
    const erfasse = async (name, faellig) => {
      app.klicke('Rechnung erfassen');
      app.bestaetige(name, '50', faellig);
      await app.dialogZu();
      return app.text().includes(name);
    };
    app.klicke('Rechnungen');
    gleich('App: Am 31. Dezember erfasst, Mitte Januar fällig: sofort zu sehen', await erfasse('Januar AG', '2027-01-20'), true);
    gleich('App: Sie steht unter «Später fällig»', app.text().includes('Später fällig'), true);
    app.klicke('Bezahlt');
    gleich('App: Auch aus «Bezahlt» heraus erfasst zu sehen', await erfasse('Maerz AG', '2027-03-20'), true);
    app.klicke('Übersicht');
    app.klicke('2 Rechnungen später fällig');
    gleich('App: Die Übersicht führt zu den späteren Rechnungen',
      ['Januar AG', 'Maerz AG'].map((name) => app.text().includes(name)), [true, true]);
  });
}

// ---------- Sparziel, Erinnerung an die Sicherung und Tabelle ----------

async function pruefeMerker() {
  const daten = leereDaten(ZEIT);
  gleich('Sicherung: Ohne Einträge keine Erinnerung', istSicherungFaellig(daten, HEUTE), false);
  const buche = (art, haendler, betrag, datum, notiz = '') => speichereBuchung(daten, {
    art, haendler, betrag, datum, notiz, kategorie: art === 'ausgabe' ? 'Lebensmittel' : 'Einkommen',
  }, null, werk);
  buche('ausgabe', '=1+1; "Test"', '1234.50', '2026-12-05', 'zwei\nZeilen');
  buche('einnahme', 'Muster AG', '5000', '2026-11-25');
  buche('ausgabe', 'Laden', '7', '2025-01-02');
  gleich('Sicherung: Mit Einträgen, aber ohne Sicherung wird erinnert', istSicherungFaellig(daten, HEUTE), true);
  merkeSicherung(daten, '2026-11-30', werk);
  gleich('Sicherung: Nach 30 Tagen noch nicht, nach 31 schon',
    ['2026-12-30', '2026-12-31'].map((tag) => istSicherungFaellig(daten, tag)), [false, true]);

  const kopf = '\ufeffDatum;Händler;Kategorie;Einnahme;Ausgabe;Notiz\r\n';
  const von2026 = '25.11.2026;"Muster AG";"Einkommen";5000.00;;""\r\n'
    + '05.12.2026;"\'=1+1; ""Test""";"Lebensmittel";;1234.50;"zwei\nZeilen"\r\n';
  gleich('Tabelle: Jahr 2026, Formeln entschärft', buchungenAlsTabelle(daten, '2026'), kopf + von2026);
  gleich('Tabelle: Alle Jahre, die älteste Buchung zuoberst', buchungenAlsTabelle(daten),
    `${kopf}02.01.2025;"Laden";"Lebensmittel";;7.00;""\r\n${von2026}`);

  const anderes = structuredClone(daten);
  anderes.einstellungen.letzteSicherung = null;
  const spaeter = { ...werk, zeit: '2099-01-01T00:00:00.000Z' };
  setzeSparziel(daten, '500', werk);
  setzeSparziel(anderes, '1’000.50', spaeter);
  merkeSicherung(anderes, '2026-12-20', spaeter);
  const verbunden = fuehreZusammen(daten, anderes);
  gleich('Abgleich: Das neuere Sparziel und die neuere Sicherung gelten, ohne Hinweis',
    [sparziel(verbunden.daten), letzteSicherung({ ...verbunden.daten, einstellungen: daten.einstellungen }),
      verbunden.konflikte], [100050, '2026-12-20', []]);
  setzeSparziel(verbunden.daten, ' ', spaeter);
  gleich('Sparziel: Leer entfernt es, auch beim Abgleich mit dem alten Stand',
    sparziel(fuehreZusammen(pruefeDaten(verbunden.daten), anderes).daten), null);
  await abgelehnt('Sparziel null', () => setzeSparziel(daten, '0', werk), EingabeFehler);
  const alt = structuredClone(daten);
  delete alt.merker;
  gleich('Bestand der Fassung 10 ohne Merker bleibt lesbar', pruefeDaten(alt).merker, []);
  await abgelehnt('Unbekannter Merker', () => (
    pruefeDaten({ ...structuredClone(daten), merker: [{ ...daten.merker[0], id: 'x' }] })), EingabeFehler);
}

async function pruefeAppMitMerkern() {
  const daten = zuordnungsDaten();
  hinzufuegen(daten.vorschlaege, { kategorie: 'Shopping' }, werk, nichtZugeordnete(daten, '2027-06').ohneVorschlag[0].schluessel);
  const einnahme = (datum, betrag) => speichereBuchung(daten, {
    art: 'einnahme', haendler: 'Muster AG', betrag, datum, kategorie: 'Einkommen', notiz: '',
  }, null, werk);
  einnahme('2027-06-01', '9000');
  einnahme('2027-05-01', '100');
  const uhr = () => new Date(2027, 5, 10, 10, 0);
  await mitApp(neuesTestGithub(), { daten, zugang: testZugang(true), basis: daten, uhr }, async (app) => {
    const karte = () => app.inhalt.querySelector('.sparziel').textContent;
    app.klicke('Übersicht');
    gleich('App: Die Übersicht nennt den wartenden Vorschlag und die fehlende Sicherung',
      ['1 Vorschlag wartet auf deine Bestätigung.', 'Es gibt noch keine Sicherung.'].map((t) => app.text().includes(t)), [true, true]);
    app.klicke('Sparziel setzen');
    app.bestaetige('500');
    await app.dialogZu();
    gleich('App: Mit dem Lohn auf Kurs', [karte().includes('CHF 500.00'), karte().includes('Du bist auf Kurs.')], [true, true]);
    app.klicke('Sparziel ändern');
    app.bestaetige('20000');
    await app.dialogZu();
    const { ueberschuss } = monatsStand(daten, '2027-06', '2027-06-10');
    gleich('App: Sonst steht da, wie viel fehlt',
      karte().includes(`Bis zum Ziel fehlen ${formatBetrag(2000000 - ueberschuss)}.`), true);
    const sicherung = await fangeDownload(() => app.klicke('Jetzt sichern'));
    await warteBis('Datum gemerkt', () => !app.finde('Jetzt sichern'));
    gleich('App: Nach dem Sichern ist die Erinnerung weg, das Datum steht in der Datei',
      letzteSicherung(await leseSicherung(sicherung, PASSWORT)), '2027-06-10');
    app.klicke('Vorschläge prüfen');
    gleich('App: Der Hinweis führt zum Zuordnen', Boolean(app.finde('Alle Vorschläge übernehmen')), true);
    app.klicke('Mehr');
    app.klicke('Tabelle herunterladen');
    gleich('App: Die Tabelle warnt, dass sie nicht verschlüsselt ist', app.dialog.textContent.includes('nicht verschlüsselt'), true);
    const tabelle = await fangeDownload(() => app.bestaetige());
    await app.dialogZu();
    gleich('App: Die Tabelle enthält alle Buchungen des Jahres', tabelle.trimEnd().split('\r\n').length,
      1 + aktive(daten.buchungen).filter((b) => b.datum.startsWith('2027')).length);
  });
}

// ---------- Rechnungen aus Gmail ----------

const GMAIL_ID = '000000000000-erfunden.apps.googleusercontent.com';
const GMAIL_ZUGANG = 'erfundener-Google-Zugang';
const BOESER_BETREFF = '<img src=x onerror=alert(1)>';
const GMAIL_FREMD = [GMAIL_ZUGANG, BOESER_BETREFF, 'Muster Versand', 'Musterstrom', 'beilage.pdf'];

// Was Google nach der Anmeldung an die Adresse anhängt.
function alsRueckkehr(adresse, anders = {}) {
  const angaben = new URL(adresse).searchParams;
  return String(new URLSearchParams({
    access_token: GMAIL_ZUGANG, token_type: 'Bearer', expires_in: '3599',
    scope: angaben.get('scope'), state: angaben.get('state'), ...anders,
  }));
}

const pdfTeil = (filename, mimeType, attachmentId) => ({ filename, mimeType, body: { size: 1000, attachmentId } });
const testMail = (tag, von, betreff, parts) => ({
  internalDate: String(new Date(2027, 5, tag, 12).getTime()),
  payload: {
    filename: '', mimeType: 'multipart/mixed', body: { size: 0 }, parts,
    headers: [{ name: 'From', value: von }, { name: 'Subject', value: betreff }, { name: 'To', value: 'Verborgenes' }],
  },
});
const TESTMAILS = {
  'mail/1': testMail(2, 'Muster Versand', BOESER_BETREFF, [
    { filename: '', mimeType: 'text/plain', body: { size: 5 } }, pdfTeil('beilage.pdf', 'application/pdf', 'anhang/1'),
  ]),
  mail2: testMail(1, 'Musterstrom', 'Rechnung Juni', [
    { filename: '', mimeType: 'multipart/mixed', parts: [
      { filename: '', mimeType: 'multipart/related', parts: [pdfTeil('Faktura.PDF', 'application/octet-stream', 'anhang2')] },
    ] },
  ]),
};

// Stellt Gmail nach: Liste, einzelne Mail und Anhang. «stelle.stoerung» ersetzt jede Antwort.
function testGmail() {
  const stelle = { anfragen: [], stoerung: null, anhang: '' };
  stelle.netz = async (adresse, optionen) => {
    const url = new URL(adresse);
    stelle.anfragen.push({ url, ...optionen });
    if (stelle.stoerung) return stelle.stoerung();
    const [mail, ...anhang] = url.pathname.split('/messages')[1].split('/').slice(1).map(decodeURIComponent);
    if (!mail) return alsAntwort({ messages: Object.keys(TESTMAILS).map((id) => ({ id })) });
    return alsAntwort(anhang.length ? { data: stelle.anhang } : TESTMAILS[mail]);
  };
  return stelle;
}

async function pruefeGmail() {
  gleich('Gmail: Client-ID wird ohne Leerzeichen angenommen', leseClientId(` ${GMAIL_ID} `), GMAIL_ID);
  for (const falsch of ['', 'erfunden.example.com', `${GMAIL_ID}.example.com`]) {
    await abgelehnt(`Gmail: Client-ID «${falsch}»`, () => leseClientId(falsch), EingabeFehler);
  }

  const state = neuerState();
  const adresse = anmeldeAdresse(GMAIL_ID, 'http-erfunden/gmail.html', state);
  const { hostname, pathname, searchParams } = new URL(adresse);
  const { scope, ...uebrige } = Object.fromEntries(searchParams);
  const recht = new URL(scope);
  gleich('Gmail: Anmeldung mit genau diesen Angaben', [hostname, pathname, Object.entries(uebrige).sort()],
    ['accounts.google.com', '/o/oauth2/v2/auth', [
      ['client_id', GMAIL_ID], ['include_granted_scopes', 'false'], ['prompt', 'select_account'],
      ['redirect_uri', 'http-erfunden/gmail.html'], ['response_type', 'token'], ['state', state],
    ]]);
  gleich('Gmail: Nur das Leserecht', recht.hostname + recht.pathname, 'www.googleapis.com/auth/gmail.readonly');
  gleich('Gmail: Jede Anmeldung hat eine neue Zufallszahl aus 32 Bytes',
    [/^[0-9a-f]{64}$/.test(state), state === neuerState()], [true, false]);
  gleich('Gmail: Fünf Minuten für die Anmeldung', ANMELDEFRIST_MS, 300000);
  gleich('Gmail: Passende Antwort', leseRueckkehr(alsRueckkehr(adresse), state), { zugang: GMAIL_ZUGANG, dauer: 3599 });
  for (const [was, anders, art] of [
    ['falscher state', { state: neuerState() }, 'anmeldung'],
    ['abgelehnt', { error: 'access_denied' }, 'abgelehnt'],
    ['Leserecht fehlt', { scope: 'openid' }, 'umfang'],
    ['ohne Zugang', { access_token: '' }, 'anmeldung'],
  ]) {
    gleich(`Gmail: Antwort der Anmeldung: ${was}`,
      await fehlerart(async () => leseRueckkehr(alsRueckkehr(adresse, anders), state)), art);
  }

  const stelle = testGmail();
  const mails = await sucheMails(GMAIL_ZUGANG, stelle.netz);
  gleich('Gmail: Zwei Mails, auch das verschachtelte PDF, die neuste zuerst',
    mails.map((m) => [m.id, m.absender, m.betreff, m.anhaenge.map((a) => a.name)]),
    [['mail/1', 'Muster Versand', BOESER_BETREFF, ['beilage.pdf']], ['mail2', 'Musterstrom', 'Rechnung Juni', ['Faktura.PDF']]]);
  gleich('Gmail: Gemerkt würde nur eine unlesbare Kennung',
    [mails[0].kennung === await mailKennung('mail/1'), /^[0-9a-f]{64}$/.test(mails[0].kennung)], [true, true]);
  const [liste, einzelne] = stelle.anfragen;
  gleich('Gmail: Suche der letzten 90 Tage, höchstens 30',
    [liste.url.searchParams.get('q'), liste.url.searchParams.get('maxResults')],
    ['has:attachment filename:pdf newer_than:90d (rechnung OR faktura OR invoice OR mahnung OR prämie)', '30']);
  gleich('Gmail: Mailtexte werden nicht verlangt, Kennungen sind in der Adresse verschlüsselt geschrieben',
    [einzelne.url.searchParams.get('format'), /data|snippet|raw/i.test(einzelne.url.searchParams.get('fields').replace('internalDate', '')),
      einzelne.url.pathname.endsWith('/messages/mail%2F1')], ['full', false, true]);

  stelle.anhang = '-_-_';
  const datei = await ladeAnhang(GMAIL_ZUGANG, 'mail/1', mails[0].anhaenge[0], stelle.netz);
  gleich('Gmail: Anhang in der Schreibweise für Adressen',
    [[...new Uint8Array(await datei.arrayBuffer())], stelle.anfragen.at(-1).url.pathname.endsWith('/mail%2F1/attachments/anhang%2F1')],
    [[251, 255, 191], true]);
  const vorher = stelle.anfragen.length;
  gleich('Gmail: Zu grosser Anhang wird gar nicht erst geladen',
    [await fehlerart(() => ladeAnhang(GMAIL_ZUGANG, 'mail2', { id: 'a', groesse: 20 * 1024 * 1024 + 1 }, stelle.netz)),
      stelle.anfragen.length - vorher], ['gross', 0]);

  let gleichzeitig = 0;
  let meiste = 0;
  let geladen = 0;
  const viele = await sucheMails(GMAIL_ZUGANG, async (ziel) => {
    if (new URL(ziel).pathname.endsWith('/messages')) {
      return alsAntwort({ messages: Array.from({ length: 35 }, (_, i) => ({ id: `m${i}` })) });
    }
    geladen += 1;
    gleichzeitig += 1;
    meiste = Math.max(meiste, gleichzeitig);
    await warte(1);
    gleichzeitig -= 1;
    return alsAntwort(testMail(1, 'x'.repeat(300), 'Viele', [pdfTeil('a.pdf', 'application/pdf', 'a')]));
  });
  gleich('Gmail: Höchstens 30 Mails, vier Anfragen gleichzeitig, 200 Zeichen',
    [viele.length, geladen, meiste, viele[0].absender.length], [30, 30, 4, 200]);

  for (const [was, stoerung, art] of [
    ['401', () => alsAntwort({}, 401), 'abgelaufen'], ['403', () => alsAntwort({}, 403), 'berechtigung'],
    ['429', () => alsAntwort({}, 429), 'zuViele'], ['500', () => alsAntwort({}, 500), 'ueberlastet'],
    ['kein Netz', ohneNetz, 'offline'], ['unlesbare Antwort', () => new Response('<html>'), 'antwort'],
    ['nichts gefunden', () => alsAntwort({}), 'keine'],
  ]) {
    const fehler = await sucheMails(GMAIL_ZUGANG, async () => stoerung()).catch((f) => f);
    gleich(`Gmail: Verständliche Meldung ohne Zugang: ${was}`,
      [fehler.art, Boolean(fehler.message), String(fehler.message).includes(GMAIL_ZUGANG)], [art, true, false]);
  }

  // Auf zwei Geräten gemerkt.
  const { a, b } = zweiGeraete();
  merkeMail(a, mails[0].kennung, 'uebernommen', um('10:00'));
  merkeMail(b, mails[1].kennung, 'ausgeblendet', um('11:00'));
  gleich('Gmail: Der Abgleich bringt beide Vermerke auf beide Geräte',
    [[a, b], [b, a]].map(([x, y]) => fuehreZusammen(x, y).daten.mails.map((m) => m.zustand).sort()),
    [['ausgeblendet', 'uebernommen'], ['ausgeblendet', 'uebernommen']]);
  const { mails: ohne, ...ohneMails } = leereDaten(ZEIT);
  gleich('Gmail: Ein Bestand der Version 5 ohne Vermerke öffnet sich', pruefeDaten(ohneMails).mails, []);
}

async function pruefeAppMitGmail() {
  const github = neuesTestGithub();
  const stelle = testGmail();
  const { anfragen } = stelle;
  const netzGithub = github.netz;
  github.netz = async (adresse, optionen) => (
    new URL(adresse).hostname === 'gmail.googleapis.com' ? stelle.netz(adresse, optionen) : netzGithub(adresse, optionen)
  );
  const geoeffnet = [];
  let fenster = {};
  const { open } = window;
  window.open = (adresse) => { geoeffnet.push(adresse); return fenster; };
  const kanal = new BroadcastChannel(KANAL);
  const kehreZurueck = (anders) => kanal.postMessage({ art: 'rueckkehr', text: alsRueckkehr(geoeffnet.at(-1), anders) });
  const daten = leereDaten(ZEIT);
  const uhr = () => new Date(2027, 5, 10, 10, 0);
  try {
    await mitApp(github, { daten, zugang: testZugang(true), basis: daten, uhr }, async (app) => {
      const { dialog, inhalt } = app;
      const bestand = async () => entschluessle(app.tresor, await app.speicher.lies());
      const karten = () => [...inhalt.querySelectorAll('.gmail li')];
      const druecke = (karte, text) => [...karte.querySelectorAll('button')].find((k) => k.textContent === text).click();
      const meldung = async (was) => {
        await warteBis(`Meldung ${was}`, () => inhalt.querySelector('.gmail .fehler'));
        return inhalt.querySelector('.gmail .fehler').textContent;
      };
      const zeigtMails = (anzahl) => warteBis(`${anzahl} Mails`, () => (
        !app.finde('Suche abbrechen') && karten().length === anzahl
      ));

      app.klicke('Rechnungen');
      gleich('App: Ohne Client-ID kein Knopf und keine Verbindung',
        [app.finde('Aus Gmail'), geoeffnet.length, anfragen.length], [undefined, 0, 0]);
      app.klicke('Mehr');
      app.klicke('Gmail einrichten');
      const rueckkehr = new URL('gmail.html', document.baseURI).href;
      gleich('App: Die Weiterleitungsadresse steht zum Kopieren da', dialog.textContent.includes(rueckkehr), true);
      app.bestaetige('erfunden.example.com');
      await warteBis('Meldung im Dialog', () => dialog.querySelector('.fehler')?.textContent);
      gleich('App: Client-ID mit falschem Ende wird abgelehnt',
        [dialog.open, await app.speicher.lies('gmail')], [true, null]);
      app.bestaetige(GMAIL_ID);
      await app.dialogZu();
      gleich('App: Die Client-ID liegt verschlüsselt da',
        await entschluessle(app.tresor, await app.speicher.lies('gmail')), { clientId: GMAIL_ID });

      app.klicke('Rechnungen');
      fenster = null;
      app.klicke('Aus Gmail');
      gleich('App: Gesperrtes Fenster wird gemeldet', (await meldung('Fenster')).includes('Anmeldefenster gesperrt'), true);
      fenster = {};
      app.klicke('Aus Gmail');
      const angaben = new URL(geoeffnet.at(-1)).searchParams;
      gleich('App: Das Fenster geht im Klick auf, mit Client-ID und Weiterleitungsadresse',
        [geoeffnet.length, angaben.get('client_id'), angaben.get('redirect_uri')], [2, GMAIL_ID, rueckkehr]);
      kehreZurueck({ state: neuerState() });
      const falsch = await meldung('falscher state');
      kehreZurueck();
      await warte(200);
      gleich('App: Falscher state wird abgelehnt, danach gilt auch der richtige nicht mehr',
        [falsch.includes('gehört nicht zu dieser Suche'), karten().length, anfragen.length], [true, 0, 0]);
      app.klicke('Aus Gmail');
      kehreZurueck({ error: 'access_denied' });
      gleich('App: Abgelehnte Anmeldung', [(await meldung('abgelehnt')).includes('abgelehnt'), anfragen.length], [true, 0]);

      app.klicke('Aus Gmail');
      kehreZurueck();
      await zeigtMails(2);
      kehreZurueck();
      await warte(200);
      gleich('App: Beide Mails stehen da, kein Anhang geladen, dieselbe Antwort gilt kein zweites Mal',
        [karten().length, anfragen.length, anfragen.some((a) => a.url.pathname.includes('/attachments/'))], [2, 3, false]);
      gleich('App: Absender, Betreff und Datum sind nur Text, andere Kopfzeilen fehlen',
        [...['Muster Versand', BOESER_BETREFF, '02.06.2027', 'Verborgenes'].map((teil) => app.text().includes(teil)),
          inhalt.querySelectorAll('img').length], [true, true, true, false, 0]);

      const rahmen = inhalt.parentElement;
      rahmen.hidden = false;
      rahmen.style.width = '375px';
      const schmal = [inhalt.scrollWidth <= inhalt.clientWidth];
      app.klicke('Mehr');
      schmal.push(inhalt.scrollWidth <= inhalt.clientWidth);
      rahmen.hidden = true;
      app.klicke('Rechnungen');
      gleich('App: Gmail bei 375 Pixeln, nichts läuft hinaus', schmal, [true, true]);

      // 401 am Schluss: Danach ist der Zugang vergessen.
      for (const [was, stoerung, teil] of [
        ['403', () => alsAntwort({}, 403), 'Gmail API'], ['429', () => alsAntwort({}, 429), 'Zu viele Anfragen'],
        ['kein Netz', ohneNetz, 'Keine Verbindung'], ['nichts gefunden', () => alsAntwort({}), 'Keine Mails'],
        ['401', () => alsAntwort({}, 401), 'abgelaufen'],
      ]) {
        stelle.stoerung = stoerung;
        app.klicke('Aus Gmail');
        const text = await meldung(was);
        gleich(`App: Verständliche Meldung von Gmail: ${was}`, [text.includes(teil), text.includes(GMAIL_ZUGANG)], [true, false]);
      }
      stelle.stoerung = null;
      const fensterVorher = geoeffnet.length;
      app.klicke('Aus Gmail');
      gleich('App: Nach 401 braucht es eine neue Anmeldung', geoeffnet.length - fensterVorher, 1);
      kehreZurueck();
      await zeigtMails(2);

      druecke(karten()[1], 'Ausblenden');
      await zeigtMails(1);
      app.klicke('Aus Gmail');
      await zeigtMails(1);
      gleich('App: Ausgeblendete Mail bleibt auch bei der nächsten Suche weg',
        [app.text().includes('Musterstrom'), (await bestand()).mails.map((m) => [m.id, m.zustand])],
        [false, [[await mailKennung('mail2'), 'ausgeblendet']]]);

      github.datei = await schreibeSicherung(app.tresor, leereDaten(ZEIT));
      app.klicke('Mehr');
      const sicherung = await leseSicherung(await fangeDownload(() => app.klicke('Sicherung herunterladen')), PASSWORT);
      await warteBis('Datum der Sicherung', () => app.text().includes('Letzte Sicherung heruntergeladen'));
      await warteBis('Lage des Abgleichs', () => app.finde('Sicherung gilt für alle Geräte'));
      app.klicke('Sicherung gilt für alle Geräte');
      app.bestaetige();
      await app.dialogZu();
      const online = await leseSicherung(github.datei, PASSWORT);
      const eintraege = [await bestand(), await app.zugang(),
        await entschluessle(app.tresor, await app.speicher.lies('gmail'))];
      gleich('App: Zugang, Absender und Betreff stehen weder im Browser noch in Sicherung oder Abgleich',
        [sicherung, online, ...eintraege].map((stand) => GMAIL_FREMD.filter((teil) => JSON.stringify(stand).includes(teil))),
        [[], [], [], [], []]);
      gleich('App: Der Vermerk geht mit, die Client-ID nicht',
        [sicherung, online].map((stand) => [stand.mails.length, JSON.stringify(stand).includes(GMAIL_ID)]),
        [[1, false], [1, false]]);

      const vorSperre = [geoeffnet.length, anfragen.length];
      app.sperre();
      await app.entsperre();
      app.klicke('Rechnungen');
      await warteBis('Knopf für Gmail', () => app.finde('Aus Gmail'));
      const nachSperre = karten().length;
      app.klicke('Aus Gmail');
      gleich('App: Sperren vergisst Mails und Zugang, ohne Verbindung',
        [nachSperre, geoeffnet.length - vorSperre[0], anfragen.length - vorSperre[1]], [0, 1, 0]);
      kehreZurueck();
      await zeigtMails(1);

      const lies = async (titel) => {
        druecke(karten()[0], 'PDF einlesen');
        await warteBis(titel, () => dialog.open && dialog.textContent.includes(titel));
      };
      stelle.anhang = btoa('%PDF-1.7 kaputt');
      await lies('Nicht eingelesen');
      gleich('App: Unlesbares PDF, «Von Hand erfassen» steht bereit', Boolean(app.finde('Von Hand erfassen')), true);
      app.klicke('Abbrechen');
      await app.dialogZu();

      const pdf = await beispielPdf();
      if (pdf) {
        let zeichen = '';
        for (const byte of new Uint8Array(await pdf.arrayBuffer())) zeichen += String.fromCharCode(byte);
        stelle.anhang = btoa(zeichen).replaceAll('+', '-').replaceAll('/', '_');
        const vorher = anfragen.length;
        await lies('Rechnung prüfen und speichern');
        const stand = await bestand();
        gleich('App: Genau ein Anhang geladen, Formular ausgefüllt, noch nichts gespeichert',
          [anfragen.slice(vorher).map((a) => a.url.pathname.includes('/attachments/')),
            [...dialog.querySelectorAll('input')].some((feld) => feld.value === '240.50'),
            stand.rechnungen.length, stand.mails.length, app.text().includes('schon übernommen')],
          [[true], true, 0, 1, false]);
        dialog.querySelector('input[type="date"]').value = '2027-07-01';
        app.bestaetige();
        await warteBis('Rechnung gespeichert', () => dialog.open && dialog.textContent.includes('Rechnung gespeichert'));
        app.klicke('Fertig');
        await app.dialogZu();
        const danach = await bestand();
        const kennung = await mailKennung('mail/1');
        const zweites = fuehreZusammen(leereDaten(ZEIT), danach).daten;
        gleich('App: Nach dem Speichern «schon übernommen», auch auf dem zweiten Gerät',
          [app.text().includes('schon übernommen'),
            ...[danach, zweites].map((d) => [d.rechnungen.length, d.mails.find((m) => m.id === kennung)?.zustand])],
          [true, [1, 'uebernommen'], [1, 'uebernommen']]);
        gleich('App: Absender, Betreff und Dateiname stehen nicht im Bestand',
          GMAIL_FREMD.filter((teil) => JSON.stringify(danach).includes(teil)), []);
      } else {
        zeile('App: PDF aus Gmail einlesen', false, 'eingelesen', 'nur am Computer mit Start.bat geprüft');
      }

      gleich('App: Alle Anfragen nur lesend, der Zugang nur in seiner Kopfzeile',
        anfragen.filter((a) => a.method !== 'GET' || a.body !== undefined || a.url.href.includes(GMAIL_ZUGANG)
          || a.url.hostname !== 'gmail.googleapis.com' || a.headers.Authorization !== `Bearer ${GMAIL_ZUGANG}`).length, 0);
      const amSchluss = anfragen.length;
      app.klicke('Abmelden');
      gleich('App: «Abmelden» leert die Liste ohne Verbindung', [karten().length, anfragen.length - amSchluss], [0, 0]);
      app.klicke('Mehr');
      app.klicke('Entfernen');
      app.bestaetige();
      await app.dialogZu();
      app.klicke('Rechnungen');
      gleich('App: «Entfernen» löscht die Client-ID und den Knopf',
        [await app.speicher.lies('gmail'), Boolean(app.finde('Aus Gmail'))], [null, false]);
    });
  } finally {
    window.open = open;
    kanal.close();
  }
}

// Oktober 5000/3000, November nichts, Dezember bis zum 30. 5000/1000, dazu eine Umbuchung.
function statistikBestand() {
  const daten = leereDaten(ZEIT);
  const buche = (art, kategorie, haendler, betrag, datum) => speichereBuchung(daten, {
    art, betrag, haendler, kategorie, datum, notiz: '',
  }, null, werk);
  buche('einnahme', 'Einkommen', 'Firma Muster', '5000', '2026-10-25');
  buche('ausgabe', 'Wohnen', 'Verwaltung', '2000', '2026-10-01');
  buche('ausgabe', 'Lebensmittel', 'Laden', '1000', '2026-10-05');
  buche('einnahme', 'Einkommen', 'Firma Muster', '5000', '2026-12-25');
  buche('ausgabe', 'Lebensmittel', 'laden', '1000', '2026-12-05');
  buche('ausgabe', 'Umbuchungen', 'Sparkonto', '700', '2026-12-06');
  return daten;
}

function pruefeStatistik() {
  const daten = statistikBestand();
  const s = statistik(daten, '2026-12', 12, HEUTE);
  gleich('Statistik: Beginnt mit der ersten Buchung, leere Monate bleiben stehen',
    s.monate.map((m) => [m.monat, m.einnahmen, m.ausgaben, m.uebrig, m.laeuft]),
    [['2026-10', 500000, 300000, 200000, false], ['2026-11', 0, 0, 0, false], ['2026-12', 500000, 100000, 400000, true]]);
  gleich('Statistik: Summen ohne Umbuchung', [s.einnahmen, s.ausgaben, s.uebrig], [1000000, 400000, 600000]);
  gleich('Statistik: Durchschnitt ohne den laufenden Monat', s.schnitt, 150000);
  gleich('Statistik: Kategorien mit Verlauf', s.kategorien.map((k) => [k.name, k.betrag, k.jeMonat]),
    [['Lebensmittel', 200000, [100000, 0, 100000]], ['Wohnen', 200000, [200000, 0, 0]]]);
  gleich('Statistik: Händler ohne Rücksicht auf Grossschreibung', s.haendler.map((h) => h.betrag), [200000, 200000]);
  gleich('Statistik: Ein Monat, die Zukunft und ein leerer Bestand',
    [statistik(daten, '2026-10', 1, HEUTE).ausgaben, statistik(daten, '2027-03', 2, HEUTE).monate,
      statistik(leereDaten(ZEIT), '2026-12', 12, HEUTE).monate], [300000, [], []]);
}

async function pruefeAppMitStatistik() {
  const daten = statistikBestand();
  const boese = '<img src=x onerror=alert(1)>';
  speichereBuchung(daten, {
    art: 'ausgabe', betrag: '3000', haendler: boese, kategorie: 'Freizeit', datum: '2026-10-07', notiz: '',
  }, null, werk);
  await mitApp(neuesTestGithub(), {
    daten, zugang: testZugang(true), basis: daten, uhr: () => new Date(2026, 11, 30, 12, 0),
  }, async (app) => {
    const { inhalt } = app;
    const vorher = String((await app.speicher.lies()).iv);
    app.klicke('Statistik');
    const [grosse, kleine] = [...inhalt.querySelectorAll('.saeulen')];
    gleich('App: Statistik zeigt drei Monate mit zwei Säulen, Höhen im Verhältnis',
      [grosse.querySelectorAll('.saeulenmonat').length, [...grosse.querySelectorAll('.saeule')].map((x) => Math.round(parseFloat(x.style.height))),
        [...grosse.querySelectorAll('.skala')].map((x) => x.textContent)],
      [3, [83, 100, 0, 0, 83, 17], ['6’000', '3’000', '0']]);
    grosse.querySelector('.saeulenmonat').click();
    gleich('App: Antippen zeigt die Zahlen des Monats', inhalt.querySelector('.ablesen').textContent,
      'Oktober 2026: Einnahmen CHF 5’000.00, Ausgaben CHF 6’000.00, übrig CHF −1’000.00');
    gleich('App: Verlauf nur einer Kategorie', kleine.querySelectorAll('.saeule').length, 3);
    const feld = inhalt.querySelector('select');
    feld.value = 'Wohnen';
    feld.dispatchEvent(new Event('change'));
    gleich('App: Andere Kategorie wählen', [inhalt.querySelector('select').value,
      [...inhalt.querySelectorAll('.ablesen')][1].textContent], ['Wohnen', 'Dezember 2026 (läuft noch): CHF 0.00']);
    gleich('App: Händlername ist in der Statistik nur Text', [app.text().includes(boese), inhalt.querySelectorAll('img').length], [true, 0]);
    const rahmen = inhalt.parentElement;
    rahmen.hidden = false;
    rahmen.style.width = '375px';
    inhalt.querySelector('details').open = true;
    await warteBis('Tabelle', () => inhalt.querySelector('.tabelle'));
    gleich('App: Statistik bei 375 Pixeln, nichts läuft hinaus',
      [inhalt.scrollWidth <= inhalt.clientWidth, inhalt.querySelectorAll('.tabelle tbody tr').length], [true, 3]);
    rahmen.hidden = true;
    app.klicke('6 Monate');
    app.klicke('Jahr 2026');
    gleich('App: Statistik ansehen speichert nichts', String((await app.speicher.lies()).iv), vorher);
    app.klicke('Übersicht');
    gleich('App: Zurück zur Monatsübersicht', app.text().includes('Letzte Buchungen'), true);
  });
}

async function pruefeAlles() {
  const gesamt = document.getElementById('gesamt');
  gesamt.textContent = 'Prüfung läuft …';
  for (const pruefung of [
    pruefeUeberschuss, pruefeKategorien, pruefeBudget, pruefeAuswertung, pruefeFaelligkeit, pruefeBetraege,
    pruefeWiederholung, pruefeLoeschenInReihe, pruefeBeendeteReihe, pruefeKalenderende,
    pruefeVorschau, pruefeDatenbestand, pruefeSicherungsablauf, pruefeWarteschlange, pruefeTresor,
    pruefeWiederherstellung, pruefeMaengel, pruefeZusammenfuehren, pruefeAbgleich,
    pruefeAbgleichFehler, pruefeSicherungUndAbgleich, pruefeDialog, pruefeAnzeige,
    pruefeAppMitPause, pruefeAppMitKonflikt, pruefeAuszugLesen, pruefeAuszugUebernehmen,
    pruefeAuszugErkennen, pruefeAuszugAbgleich, pruefeAuszugZuruecknehmen, pruefeAppMitAuszug,
    pruefeAssistentVergleich, pruefeAssistentRegelmaessig, pruefeAssistentZuordnen,
    pruefeEinmalZuordnen, pruefeEinmalZuordnenRand, pruefeVersionDrei, pruefeBestaetigen, pruefeVieleRegeln,
    pruefeAppMitAssistent, pruefeAppMitHaken, pruefeAppMitVielenUndOhneBuchungen,
    pruefeQrRechnung, pruefeErinnern, pruefeAppMitRechnungen, pruefeKi, pruefeAppMitKi, pruefeAppMitKiZuordnung, pruefeAppMitAbo, pruefeAppMitSpaeteren, pruefeMerker, pruefeAppMitMerkern,
    pruefeGmail, pruefeAppMitGmail, pruefeStatistik, pruefeAppMitStatistik,
  ]) {
    try {
      await pruefung();
    } catch (fehler) {
      zeile(`Abbruch in ${pruefung.name}`, false, 'läuft durch', String(fehler));
    }
  }
  const alle = anzahlOk === anzahl;
  gesamt.className = alle ? 'ok' : 'fehler';
  gesamt.textContent = alle
    ? `Alles ok: ${anzahlOk} von ${anzahl} Punkten`
    : `${anzahl - anzahlOk} Fehler, ${anzahlOk} von ${anzahl} Punkten ok`;
}

pruefeAlles();
