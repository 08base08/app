// Zahlzeit-Fassung 11
// Führt zwei Datenbestände zusammen, ohne Netz, Uhr und Seite.
//
// Je Eintrag gilt die neuere Änderung. Das Ergebnis ist jedem Ausgangsbestand überlegen:
// Nochmaliges Zusammenführen ändert darum nichts mehr, und die Reihenfolge ist egal.

import {
  ANFANG, AUS_AUSZUG, KATEGORIEN, LISTEN, OHNE_ZUORDNUNG, formatBetrag, formatDatum, formatMonat,
  gleicherRhythmus, kategorienVon, leereDaten, reihenKennung, vergleichsname, zeitNach,
} from './rechnen.js';

const ordne = (a, b) => (a < b ? -1 : Number(a > b));

// Derselbe Inhalt ergibt denselben Text, egal in welcher Reihenfolge die Felder stehen.
function alsText(wert) {
  return JSON.stringify(wert, (_, w) => (
    w && typeof w === 'object' && !Array.isArray(w)
      ? Object.fromEntries(Object.entries(w).sort(([a], [b]) => ordne(a, b))) : w
  ));
}

// Der Teil des Bestands, der für alle Geräte gilt: ohne Farbwahl und Datum der Sicherung.
export function gemeinsam(daten) {
  const sortiert = (liste) => [...liste].sort((a, b) => ordne(a.id, b.id));
  return {
    ...leereDaten(ANFANG),
    ersetztAm: daten.ersetztAm,
    ...Object.fromEntries(LISTEN.map((art) => [art, sortiert(daten[art])])),
  };
}

export function gleicherBestand(a, b) {
  return alsText(gemeinsam(a)) === alsText(gemeinsam(b));
}

// Grösser als null: «x» gilt. Eine von selbst entstandene Folgerechnung, die niemand angefasst
// hat, steht hinter jeder anderen. Danach zählt die Zeit, bei gleicher Zeit die Löschung.
function vergleiche(x, y) {
  return ordne(Number(!x.unberuehrt), Number(!y.unberuehrt))
    || ordne(x.geaendert, y.geaendert)
    || ordne(x.geloescht, y.geloescht)
    || ordne(alsText(x), alsText(y));
}

// Mit welchem Auszug eine Buchung kam, ist kein Unterschied.
const inhalt = (satz) => alsText({ ...satz, geaendert: null, unberuehrt: null, auszug: null });
const geloescht = ({ id, geaendert }) => ({ id, geaendert, geloescht: true });
const nachId = (liste) => new Map(liste.map((s) => [s.id, s]));

// «seit»: Der andere Bestand ersetzt diesen, nur spätere Änderungen zählen noch. Sind «bekannte»
// Kennungen angegeben, zählen auch Einträge, die nie gemeinsam gespeichert waren.
function neueSeite(daten, seit, bekannte = null) {
  const zaehlt = (s) => seit === null || s.geaendert > seit || (bekannte !== null && !bekannte.has(s.id));
  return {
    ...Object.fromEntries(LISTEN.map((art) => [art, nachId(daten[art].filter(zaehlt))])),
    alleBuchungen: nachId(daten.buchungen),
    verwiesen: new Set(daten.rechnungen.map((r) => r.folgeId).filter(Boolean)),
  };
}

function neuere(links, rechts) {
  const ergebnis = new Map(links);
  for (const [id, satz] of rechts) {
    const anderer = links.get(id);
    if (!anderer || vergleiche(satz, anderer) > 0) ergebnis.set(id, satz);
  }
  return ergebnis;
}

// ---------- Rechnungen ----------

// Gruppen von Kennungen, die zur selben Reihe gehören.
function reihen(seiten) {
  const eltern = new Map();
  const wurzel = (id) => {
    let stelle = id;
    while ((eltern.get(stelle) ?? stelle) !== stelle) stelle = eltern.get(stelle);
    return stelle;
  };
  const verbinde = (a, b) => eltern.set(wurzel(a), wurzel(b));
  const ids = new Set();
  for (const { rechnungen } of seiten) {
    for (const r of rechnungen.values()) {
      ids.add(r.id);
      verbinde(r.id, reihenKennung(r.id));
      if (r.folgeId) verbinde(r.id, r.folgeId);
    }
  }
  const gruppen = new Map();
  for (const id of ids) {
    const w = wurzel(id);
    if (!gruppen.has(w)) gruppen.set(w, []);
    gruppen.get(w).push(id);
  }
  return [...gruppen.values()].map((gruppe) => gruppe.sort(ordne));
}

// Ob eine Folgerechnung zu ihrer Rechnung gehört: Beide zählen ab demselben Anfang. Weicht er ab,
// weil die Folge eine neue Fälligkeit bekam, stehen beide auf mindestens einem Gerät so da.
function folgePasst(r, folge, seiten) {
  return gleicherRhythmus(r, folge) || seiten.some(({ rechnungen }) => {
    const [x, y] = [rechnungen.get(r.id), rechnungen.get(folge.id)];
    return x && y && !x.geloescht && !y.geloescht && x.folgeId === folge.id
      && gleicherRhythmus(x, r) && gleicherRhythmus(y, folge);
  });
}

// Ob die einzeln gewählten Rechnungen einer Reihe zusammen einen Sinn ergeben.
function reiheStimmt(ids, rechnungen, seiten) {
  const vorhandene = ids.map((id) => rechnungen.get(id)).filter((r) => !r.geloescht);
  const folgen = vorhandene.map((r) => r.folgeId).filter((id) => id !== null);
  if (new Set(folgen).size !== folgen.length) return false;
  return vorhandene.every((r) => {
    const beiSeiten = seiten.map((s) => s.rechnungen.get(r.id));
    if (r.folgeId !== null) {
      const folge = rechnungen.get(r.folgeId);
      if (!folge) return false;
      if (!folge.geloescht && !folgePasst(r, folge, seiten)) return false;
      // Ein Gerät hat die Zahlung zurückgenommen und damit die Folge entfernt, hier gilt aber
      // die Zahlung. Ohne Folge wäre die Reihe unbemerkt zu Ende.
      if (folge.geloescht && beiSeiten.some((s) => s && !s.geloescht && s.bezahltAm === null)) return false;
    }
    // Die Rechnung davor zeigt nicht mehr auf diese, obwohl sie es überall getan hat.
    const verwaist = !folgen.includes(r.id)
      && seiten.every((s, i) => !beiSeiten[i] || beiSeiten[i].geloescht || s.verwiesen.has(r.id));
    if (verwaist) return false;
    // Dieselbe Fälligkeit doppelt, oder als Rechnung und nochmals in der Vorschau.
    return r.wiederholung === 'keine' || !vorhandene.some((x) => (
      x !== r && x.start === r.start && x.wiederholung === r.wiederholung
      && (x.nummer === r.nummer || (r.bezahltAm === null && x.nummer > r.nummer))
    ));
  });
}

// Die Seite mit der neusten Änderung an dieser Reihe.
function neusteSeite(ids, seiten) {
  const [a, b] = seiten.map((s) => {
    const saetze = ids.map((id) => s.rechnungen.get(id)).filter(Boolean);
    return [saetze.map((r) => r.geaendert).sort().at(-1) ?? '', alsText(saetze)];
  });
  return (ordne(a[0], b[0]) || ordne(a[1], b[1])) >= 0 ? seiten[0] : seiten[1];
}

// Übernimmt eine Reihe ganz von «quelle». Wo die andere Seite sonst gewänne, wird der Zeitpunkt
// nachgezogen, damit der nächste Abgleich dasselbe ergibt.
function nimmReihe(ids, quelle, andere, rechnungen) {
  for (const id of ids) {
    const satz = quelle.rechnungen.get(id);
    const anderer = andere.rechnungen.get(id);
    if (!satz) {
      rechnungen.set(id, geloescht(anderer));
    } else if (!anderer || vergleiche(satz, anderer) >= 0) {
      rechnungen.set(id, satz);
    } else {
      const neu = { ...satz, geaendert: zeitNach(anderer.geaendert, satz.geaendert) };
      if (!neu.geloescht) neu.unberuehrt = false;
      rechnungen.set(id, neu);
    }
  }
}

function verbindeRechnungen(seiten, vorrang, hinweise) {
  const rechnungen = neuere(seiten[0].rechnungen, seiten[1].rechnungen);
  for (const ids of reihen(seiten)) {
    const wieSeite = (s) => ids.every((id) => (
      s.rechnungen.has(id) && alsText(s.rechnungen.get(id)) === alsText(rechnungen.get(id))
    ));
    const unveraendert = (vorrang ? [vorrang] : seiten).some(wieSeite);
    if (!unveraendert && !reiheStimmt(ids, rechnungen, seiten)) {
      const quelle = vorrang ?? neusteSeite(ids, seiten);
      const andere = seiten.find((s) => s !== quelle);
      const name = [quelle, andere].flatMap((s) => ids.map((id) => s.rechnungen.get(id)))
        .find((r) => r && !r.geloescht)?.empfaenger ?? '';
      nimmReihe(ids, quelle, andere, rechnungen);
      hinweise.add(`Rechnungen ${name}: widersprüchlich geändert, die ganze Reihe gilt vom Gerät `
        + 'mit der neusten Änderung');
    }
  }
  return rechnungen;
}

// ---------- Buchungen und Budgets ----------

// Die Ausgabe einer Rechnung kommt immer von derselben Seite wie die Rechnung.
function verbindeBuchungen(seiten, rechnungen) {
  const buchungen = neuere(seiten[0].buchungen, seiten[1].buchungen);
  const gehoertZuRechnung = (id) => seiten.some((s) => s.buchungen.get(id)?.rechnungId);
  for (const [id, satz] of buchungen) {
    if (gehoertZuRechnung(id)) {
      const zeiten = seiten.map((s) => s.buchungen.get(id)?.geaendert ?? '');
      buchungen.set(id, geloescht({ id: satz.id, geaendert: zeiten.sort().at(-1) }));
    }
  }
  for (const r of rechnungen.values()) {
    if (r.geloescht || r.buchungId === null) continue;
    const passende = seiten
      .filter((s) => s.rechnungen.has(r.id) && inhalt(s.rechnungen.get(r.id)) === inhalt(r))
      .map((s) => s.alleBuchungen.get(r.buchungId));
    buchungen.set(r.buchungId, passende.sort(vergleiche).at(-1));
  }
  return buchungen;
}

// Zahlungen aus dem Kontoauszug, die beide Geräte verschieden behandelt haben. Wo die ältere
// Änderung gilt, wird ihr Zeitpunkt nachgezogen, damit der nächste Abgleich dasselbe ergibt.
function verbindeZahlungen(seiten, rechnungen, buchungen, hinweise) {
  const besteht = (id) => buchungen.has(id) && !buchungen.get(id).geloescht;
  const name = (id) => bezeichnung('buchungen', buchungen.get(id));
  for (const [id, satz] of buchungen) {
    const beide = seiten.map((s) => s.buchungen.get(id)).filter(Boolean);
    const zugeordnet = beide.filter((s) => s.statt && besteht(s.statt)).sort(vergleiche);
    if (zugeordnet.length === 2 && zugeordnet[0].statt !== zugeordnet[1].statt) {
      hinweise.add(`${name(zugeordnet[0].statt)} und ${name(zugeordnet[1].statt)}: derselben Zahlung `
        + 'zugeordnet, bitte eine davon löschen');
    }
    // Ein Gerät hat die Zahlung zugeordnet, das andere hat sie als neue Buchung erfasst.
    if (!satz.geloescht && !satz.wiederholt && zugeordnet.length) {
      buchungen.set(id, { ...zugeordnet.at(-1), geaendert: zeitNach(satz.geaendert, satz.geaendert) });
    }
    // Die Rechnung gilt vom anderen Gerät und ist dort offen: Die Zahlung wird wieder angeboten.
    const offene = satz.statt && !besteht(satz.statt) && seiten
      .map((s) => rechnungen.get(s.alleBuchungen.get(satz.statt)?.rechnungId))
      .some((r) => r && !r.geloescht && r.bezahltAm === null);
    if (offene) {
      buchungen.set(id, {
        ...geloescht({ id, geaendert: zeitNach(satz.geaendert, satz.geaendert) }), freigegeben: true,
      });
    }
  }
  // Ein Gerät hat die Sammelbuchung aufgeteilt, das andere nicht: Die aufgeteilte gilt.
  const aufgeteilte = new Set([...buchungen.values()]
    .filter((b) => b.id.startsWith(AUS_AUSZUG) && b.id.includes('#') && !b.freigegeben)
    .map((b) => b.id.replace(/#\d+$/, '')));
  for (const id of aufgeteilte) {
    if (besteht(id)) {
      const { geaendert } = buchungen.get(id);
      buchungen.set(id, geloescht({ id, geaendert: zeitNach(geaendert, geaendert) }));
    }
  }
}

// Tragen zwei Kategorien danach denselben Namen, bleibt eine: zuerst die mitgelieferte. Die andere
// zeigt mit «statt» auf sie, so zählen ihre Einträge weiter.
function verbindeKategorien(seiten) {
  const kategorien = neuere(seiten[0].kategorien, seiten[1].kategorien);
  const eigene = [...kategorien.keys()].filter((id) => !KATEGORIEN.includes(id)).sort(ordne);
  const behaltene = new Map();
  for (const id of [...KATEGORIEN, ...eigene]) {
    const satz = kategorien.get(id);
    if (satz?.geloescht) continue;
    const name = vergleichsname(satz?.name ?? id);
    if (behaltene.has(name)) kategorien.set(id, { ...geloescht(satz ?? { id, geaendert: ANFANG }), statt: behaltene.get(name) });
    else behaltene.set(name, id);
  }
  return kategorien;
}

function verbindeBudgets(seiten, kategorien, hinweise) {
  const { gueltig, name } = kategorienVon({ kategorien: [...kategorien.values()] });
  const budgets = neuere(seiten[0].budgets, seiten[1].budgets);
  const gueltige = new Map();
  for (const budget of [...budgets.values()].filter((b) => !b.geloescht).sort(vergleiche).reverse()) {
    const kategorie = gueltig(budget.kategorie);
    const schluessel = `${budget.monat} ${kategorie}`;
    if (kategorie === OHNE_ZUORDNUNG && budget.kategorie !== OHNE_ZUORDNUNG) {
      // Die Kategorie ist gelöscht, ihr Budget fällt weg.
      budgets.set(budget.id, geloescht(budget));
    } else if (gueltige.has(schluessel)) {
      budgets.set(budget.id, geloescht(budget));
      hinweise.add(bezeichnung('budgets', gueltige.get(schluessel), name));
    } else {
      gueltige.set(schluessel, budget);
    }
  }
  return budgets;
}

// ---------- Hinweise ----------

// «name» ergibt den Namen einer Kategorie, nur Budgets brauchen ihn.
function bezeichnung(art, satz, name) {
  if (art === 'rechnungen') return `Rechnung ${satz.empfaenger}, fällig ${formatDatum(satz.faellig)}`;
  if (art === 'buchungen') {
    return `Buchung ${satz.haendler} vom ${formatDatum(satz.datum)}, ${formatBetrag(satz.betrag)}`;
  }
  if (art === 'zuordnungen') return `Kategorie für ${satz.haendler}`;
  if (art === 'kategorien') return `Kategorie ${satz.name}`;
  if (art === 'bestaetigungen') return `Kommt immer wieder bei ${satz.haendler}`;
  if (art === 'vorgaben') return 'Vorlaufzeit für Erinnerungen';
  return `Budget ${name(satz.kategorie)} ${formatMonat(satz.monat)}`;
}

// Einträge, die seit dem letzten gemeinsamen Stand auf beiden Seiten verschieden geändert sind.
// Ohne gemeinsamen Stand gilt jeder Unterschied als solcher.
function sammleKonflikte(seiten, basis, kategorien, hinweise) {
  const { name } = kategorienVon({ kategorien: [...kategorien.values()] });
  const zahlungen = new Set();
  for (const art of LISTEN.filter((l) => !['auszuege', 'mails', 'vorschlaege', 'merker'].includes(l))) {
    const frueher = nachId(basis?.[art] ?? []);
    for (const [id, a] of seiten[0][art]) {
      const b = seiten[1][art].get(id);
      if (!b || a.unberuehrt || b.unberuehrt || a.rechnungId || b.rechnungId) continue;
      if ((a.geloescht && b.geloescht) || inhalt(a) === inhalt(b)) continue;
      const alt = frueher.get(id);
      if (alt && [a, b].some((s) => inhalt(s) === inhalt(alt))) continue;
      const vorhandene = [a, b].filter((s) => !s.geloescht).sort(vergleiche).at(-1);
      (id.startsWith(AUS_AUSZUG) ? zahlungen : hinweise).add(bezeichnung(art, vorhandene, name));
    }
  }
  if (zahlungen.size > 3) hinweise.add(`${zahlungen.size} Buchungen aus dem Kontoauszug`);
  else zahlungen.forEach((text) => hinweise.add(text));
}

// ---------- Zusammenführen ----------

// Ergibt { daten, konflikte }. «daten» ist noch mit «pruefeDaten» zu prüfen. «basis» ist der
// letzte gemeinsame Stand oder null, er bestimmt nur die Hinweise in «konflikte».
// «bekannte» gibt es nur beim Verbinden, siehe «neueSeite». Es betrifft nur «a».
export function fuehreZusammen(a, b, basis = null, bekannte = null) {
  const ersetzt = ordne(a.ersetztAm ?? '', b.ersetztAm ?? '');
  const seiten = [
    neueSeite(a, ersetzt < 0 ? b.ersetztAm : null, bekannte),
    neueSeite(b, ersetzt > 0 ? a.ersetztAm : null),
  ];
  // Eine Sicherung, die für alle gilt, hat bei Widersprüchen Vorrang.
  const vorrang = ersetzt === 0 ? null : seiten[ersetzt > 0 ? 0 : 1];
  const hinweise = new Set();
  const kategorien = verbindeKategorien(seiten);
  sammleKonflikte(seiten, basis, kategorien, hinweise);
  const rechnungen = verbindeRechnungen(seiten, vorrang, hinweise);
  const buchungen = verbindeBuchungen(seiten, rechnungen);
  verbindeZahlungen(seiten, rechnungen, buchungen, hinweise);
  const budgets = verbindeBudgets(seiten, kategorien, hinweise);
  // Sie haben auf beiden Geräten dieselbe Kennung, darum genügt die neuere Änderung.
  const [zuordnungen, auszuege, bestaetigungen, vorgaben, mails, vorschlaege, merker] = [
    'zuordnungen', 'auszuege', 'bestaetigungen', 'vorgaben', 'mails', 'vorschlaege', 'merker',
  ].map((art) => neuere(seiten[0][art], seiten[1][art]));
  const daten = gemeinsam({
    ersetztAm: (ersetzt > 0 ? a : b).ersetztAm,
    rechnungen: [...rechnungen.values()],
    buchungen: [...buchungen.values()],
    budgets: [...budgets.values()],
    zuordnungen: [...zuordnungen.values()],
    auszuege: [...auszuege.values()],
    kategorien: [...kategorien.values()],
    bestaetigungen: [...bestaetigungen.values()],
    vorgaben: [...vorgaben.values()],
    mails: [...mails.values()],
    vorschlaege: [...vorschlaege.values()],
    merker: [...merker.values()],
  });
  return { daten, konflikte: [...hinweise].sort(ordne) };
}
