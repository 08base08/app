// Zahlzeit-Fassung 12
// Deutet den Text eines Schweizer QR-Codes und eines PDF und baut die Kalenderdatei.
// Greift nicht auf die Seite, das Netz oder die Uhr zu: Tag und Uhrzeit werden übergeben.
// Alles Gelesene ist fremder Text. Er wird gekürzt und nur als Text weitergegeben.

import {
  EingabeFehler, KONTOANGABE_HOECHSTENS, aktive, formatBetrag, formatDatum, istDatum, plusTage,
} from './rechnen.js';

// Mehr Zeichen hat kein Schweizer QR-Code.
const QR_HOECHSTENS = 2000;
const NAME_HOECHSTENS = 200;
const MITTEILUNG_HOECHSTENS = 500;
// So heisst der Termin im Kalender. Mehr steht dort nie.
const TERMINTITEL = 'Rechnung fällig';
const TERMINZEIT = '09:00';

const saubererText = (text, hoechstens) => (text ?? '').normalize('NFC')
  .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, hoechstens).trim();
const kontoangabe = (text) => (text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, KONTOANGABE_HOECHSTENS);

// ---------- Prüfziffern ----------

const UEBERTRAG = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5];

// Verfahren für IBAN und Referenzen mit «RF». Buchstaben zählen als zwei Ziffern.
function rest97(text) {
  return [...text.slice(4), ...text.slice(0, 4)].reduce((rest, zeichen) => {
    const wert = parseInt(zeichen, 36);
    return (rest * (wert > 9 ? 100 : 10) + wert) % 97;
  }, 0);
}

export function ibanStimmt(iban) {
  return /^(?:CH|LI)\d{7}[A-Z0-9]{12}$/.test(iban) && rest97(iban) === 1;
}

export function referenzStimmt(referenz) {
  if (/^RF\d\d[A-Z0-9]{1,21}$/.test(referenz)) return rest97(referenz) === 1;
  if (!/^\d{27}$/.test(referenz)) return false;
  const uebertrag = [...referenz.slice(0, -1)].reduce((stand, ziffer) => UEBERTRAG[(stand + Number(ziffer)) % 10], 0);
  return (10 - uebertrag) % 10 === Number(referenz.at(-1));
}

// In Gruppen wie auf dem Einzahlungsschein.
export function formatKontoangabe(wert) {
  return /^\d{27}$/.test(wert)
    ? `${wert.slice(0, 2)} ${wert.slice(2).match(/.{5}/g).join(' ')}` : wert.match(/.{1,4}/g).join(' ');
}

// ---------- QR-Code ----------

// Rechnungsangaben nach Swico: Kennzahl und Wert wechseln sich ab, zum Beispiel 11 für das
// Rechnungsdatum und 40 für die Zahlungsfristen. Ergibt { rechnungsdatum, tage } oder null.
// Null heisst: Die Frist ohne Abzug steht nicht eindeutig da.
function leseRechnungsangaben(text) {
  if (!/^\/\/S1\//.test(text)) return null;
  const teile = text.slice(5).replace(/\\[\\/]/g, ' ').split('/');
  const werteVon = (kennzahl) => teile.filter((_, i) => i % 2 === 1 && teile[i - 1] === kennzahl);
  const [daten, fristen] = [werteVon('11'), werteVon('40')];
  if (daten.length !== 1 || fristen.length !== 1 || !/^\d{6}$/.test(daten[0])) return null;
  const rechnungsdatum = `20${daten[0].match(/../g).join('-')}`;
  const bedingungen = fristen[0].split(';').map((teil) => /^(\d{1,3}(?:\.\d+)?):(\d{1,3})$/.exec(teil.trim()));
  if (!istDatum(rechnungsdatum) || !bedingungen.every(Boolean)) return null;
  const tage = new Set(bedingungen.filter(([, abzug]) => Number(abzug) === 0).map(([, , frist]) => Number(frist)));
  return tage.size === 1 ? { rechnungsdatum, tage: [...tage][0] } : null;
}

// Ergibt { empfaenger, betrag, iban, referenz, mitteilung, frist }. «betrag» ist null, wenn er
// auf der Rechnung fehlt, «frist» ohne eindeutige Rechnungsangaben.
export function leseQrText(text) {
  const zeilen = String(text).slice(0, QR_HOECHSTENS).split(/\r\n|\n|\r/);
  if (zeilen[0].trim() !== 'SPC' || !/^02\d\d$/.test((zeilen[1] ?? '').trim()) || zeilen.length < 28) {
    throw new EingabeFehler('Das ist keine Schweizer QR-Rechnung.');
  }
  const waehrung = saubererText(zeilen[19], 3);
  if (waehrung !== 'CHF') {
    throw new EingabeFehler(`Diese Rechnung lautet auf ${waehrung || 'eine unbekannte Währung'}. `
      + 'Zahlzeit rechnet nur in CHF und rechnet nichts um.');
  }
  const betrag = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(zeilen[18].trim());
  const rappen = betrag ? Number(betrag[1]) * 100 + Number((betrag[2] ?? '').padEnd(2, '0')) : 0;
  return {
    empfaenger: saubererText(zeilen[5], NAME_HOECHSTENS),
    betrag: rappen || null,
    iban: kontoangabe(zeilen[3]),
    referenz: kontoangabe(zeilen[28]),
    mitteilung: saubererText(zeilen[29], MITTEILUNG_HOECHSTENS),
    frist: leseRechnungsangaben((zeilen[31] ?? '').trim()),
  };
}

// Warnungen zu Angaben, die nicht aufgehen. Einlesen lässt sich die Rechnung trotzdem.
export function warnungenZu({ iban, referenz }) {
  const pruefen = 'Bitte vor dem Bezahlen mit der Rechnung vergleichen.';
  return [
    ibanStimmt(iban) ? '' : `Die Prüfziffer der IBAN stimmt nicht. ${pruefen}`,
    !referenz || referenzStimmt(referenz) ? '' : `Die Prüfziffer der Referenz stimmt nicht. ${pruefen}`,
  ].filter(Boolean);
}

// ---------- Fälligkeit ----------

const MONATE = [
  'jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez',
];
const FRIST_IM_TEXT = new RegExp('(?:^|[^\\p{L}])(?:zahlbar\\s+bis|fällig\\s+am)[\\s:]*'
  + '(\\d{1,2})\\s?\\.\\s*(?:(\\d{1,2})\\s?\\.|(\\p{L}{3,9})\\.?)\\s*(\\d{4}|\\d{2})(?!\\d)', 'giu');

// Alle verschiedenen Daten, die direkt bei «zahlbar bis» oder «fällig am» stehen.
export function findeFristen(text) {
  const daten = [...text.normalize('NFC').matchAll(FRIST_IM_TEXT)].map(([, tag, zahl, wort, jahr]) => {
    const monat = zahl ?? MONATE.indexOf(wort.toLowerCase().slice(0, 3)) + 1;
    return [jahr.padStart(4, '20'), String(monat).padStart(2, '0'), tag.padStart(2, '0')].join('-');
  });
  return [...new Set(daten.filter(istDatum))];
}

// Ergibt { faellig, hinweis }. Geraten wird nie: Fehlt ein Datum oder widersprechen sich zwei,
// bleibt «faellig» leer. «mehrere»: Die Datei enthält noch andere Rechnungen, dann ist unklar,
// zu welcher ein Datum im Text gehört.
export function bestimmeFaelligkeit(frist, fristenImText, mehrere = false) {
  const ausQr = frist && plusTage(frist.rechnungsdatum, frist.tage);
  const daten = [...new Set([ausQr, ...(mehrere ? [] : fristenImText)].filter((d) => d && istDatum(d)))];
  const zusatz = mehrere ? ' Die Datei enthält mehrere Rechnungen, darum zählt nur der QR-Code.' : '';
  if (daten.length > 1) {
    return {
      faellig: '',
      hinweis: `Die Rechnung nennt verschiedene Daten: ${daten.map(formatDatum).join(' und ')}. `
        + 'Bitte die Fälligkeit selber eintragen.',
    };
  }
  if (!daten.length) {
    return { faellig: '', hinweis: `Keine Fälligkeit gefunden, bitte selber eintragen.${zusatz}` };
  }
  return {
    faellig: daten[0],
    hinweis: (ausQr
      ? `Aus dem QR-Code: Rechnungsdatum ${formatDatum(frist.rechnungsdatum)} plus ${frist.tage} Tage.`
      : 'Aus dem Text der Rechnung, bei «zahlbar bis» oder «fällig am».') + zusatz,
  };
}

// ---------- Fund ----------

// Deutet alles, was in einer Datei gefunden wurde: die Texte der QR-Codes und beim PDF den Text
// der Seiten. Ergibt mindestens eine Rechnung oder wirft einen Fehler mit verständlicher Meldung.
export function deuteFund(codes, text) {
  if (!codes.length) {
    throw new EingabeFehler('Kein QR-Code gefunden. Vielleicht ist das Bild unscharf oder der Code abgeschnitten.');
  }
  const gelesene = new Map();
  const fehler = [];
  for (const code of codes) {
    try {
      const rechnung = leseQrText(code);
      gelesene.set(JSON.stringify(rechnung), rechnung);
    } catch (problem) {
      if (!(problem instanceof EingabeFehler)) throw problem;
      // Eine Rechnung in fremder Währung sagt mehr als ein fremder Code daneben.
      if (/^SPC\s/.test(code)) fehler.unshift(problem);
      else fehler.push(problem);
    }
  }
  if (!gelesene.size) throw fehler[0];
  const fristen = findeFristen(text);
  return [...gelesene.values()].map(({ frist, ...rechnung }) => ({
    ...rechnung, ...bestimmeFaelligkeit(frist, fristen, gelesene.size > 1), warnungen: warnungenZu(rechnung),
  }));
}

// Die schon erfasste Rechnung mit denselben Angaben oder undefined. Bezahlte zählen auch.
export function findeDoppelte(daten, { iban, referenz, betrag, faellig }) {
  if (!iban) return undefined;
  return aktive(daten.rechnungen).find((r) => (
    r.iban === iban && r.betrag === betrag
    && (referenz ? r.referenz === referenz : !r.referenz && r.faellig === faellig)
  ));
}

export function doppeltText(rechnung) {
  return `Diese Rechnung ist vermutlich schon erfasst: ${rechnung.empfaenger}, ${formatBetrag(rechnung.betrag)}, `
    + `fällig ${formatDatum(rechnung.faellig)}${rechnung.bezahltAm ? `, bezahlt am ${formatDatum(rechnung.bezahltAm)}` : ''}.`;
}

// ---------- Kalender ----------

// Tag des Termins um 09:00. Ist der geplante Zeitpunkt vorbei, gilt der nächste Tag, aber nie
// einer nach der Fälligkeit. Null heisst: Es ist kein Eintrag mehr möglich.
export function terminTag(faellig, vorlauf, tag, uhrzeit) {
  const geplant = plusTage(faellig, -vorlauf);
  if (geplant > tag || (geplant === tag && uhrzeit < TERMINZEIT)) return geplant;
  const morgen = plusTage(tag, 1);
  return morgen <= faellig ? morgen : null;
}

// Ohne Zeitzone gilt die Zeit des Geräts. «zeitpunkt» ist, wann die Datei entsteht.
export function baueKalenderdatei(kennung, tag, zeitpunkt) {
  const datum = tag.replaceAll('-', '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Zahlzeit//Erinnerung//DE', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:${kennung}`, `DTSTAMP:${zeitpunkt.replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART:${datum}T090000`, `DTEND:${datum}T091500`, `SUMMARY:${TERMINTITEL}`, 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${TERMINTITEL}`, 'TRIGGER:PT0S', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}
