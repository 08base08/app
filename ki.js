// Zahlzeit-Fassung 8
// Fragen an die KI von Anthropic. Hinaus gehen nur Summen, nie einzelne Einträge.
// Der Netzzugriff «netz» wird übergeben, die Prüfseite stellt Anthropic damit nach.
// Fehlermeldungen enthalten nie den Schlüssel oder den Text eines fremden Fehlers.

import {
  EingabeFehler, auswertung, betragFuerEingabe, budgetStand, formatMonat, kategorienVon, monatVon,
  monatsStand, plusMonate,
} from './rechnen.js';
import { findeRegelmaessige } from './assistent.js';

const ADRESSE = 'https://api.anthropic.com/v1/messages';
const MODELL = 'claude-opus-5-6';
// USD je Million Token, passend zum Modell. Nur für die ungefähre Anzeige.
const PREIS = { eingabe: 4, ausgabe: 20 };
const MONATE = 12;

export const FRAGE_HOECHSTENS = 500;
export const KI_FRIST_MS = 120 * 1000;
// Grund beim Abbrechen, wenn die Frist abgelaufen ist.
export const ZU_LANGE = 'zu lange';

const ANWEISUNG = 'Du beantwortest Fragen zu den privaten Finanzen einer Person in der Schweiz. '
  + 'Antworte kurz, auf Deutsch und in Schweizer Schreibweise, also mit ss statt Eszett. '
  + 'Rechne nur mit den gelieferten Zahlen. Reichen sie für die Antwort nicht, dann sage das. '
  + 'Gib keine Anlageberatung. Schreibe reinen Text ohne Markdown.';

const MELDUNGEN = {
  aus: 'Die Fragen an die KI sind ausgeschaltet.',
  offline: 'Keine Verbindung zu Anthropic. Bitte später nochmals versuchen.',
  schluessel: 'Anthropic nimmt den Schlüssel nicht an. Er ist falsch oder gelöscht. Bitte ausschalten und mit einem neuen einrichten.',
  guthaben: 'Das Guthaben im Anthropic-Konto reicht nicht. Bitte in der Anthropic Console aufladen.',
  anfrage: 'Anthropic hat die Anfrage nicht angenommen. Vielleicht braucht Zahlzeit eine Anpassung.',
  berechtigung: 'Der Schlüssel darf diese KI nicht benutzen. Bitte die Berechtigung in der Anthropic Console prüfen.',
  modell: 'Anthropic findet die KI nicht, die Zahlzeit benutzt. Vielleicht braucht Zahlzeit eine Anpassung.',
  zuViele: 'Zu viele Anfragen, oder das Ausgabenlimit ist erreicht. Bitte später nochmals versuchen.',
  ueberlastet: 'Anthropic ist gerade überlastet oder gestört. Bitte später nochmals versuchen.',
  abgelehnt: 'Die KI beantwortet diese Frage nicht. Bitte anders fragen.',
  zuLang: 'Die KI wurde nicht fertig, bevor die erlaubte Länge erreicht war. Bitte einfacher fragen.',
  antwort: 'Die Antwort von Anthropic war nicht lesbar.',
  abgebrochen: 'Abgebrochen. Anthropic kann die Frage trotzdem verrechnen.',
  frist: 'Keine Antwort innert 120 Sekunden, darum abgebrochen. Anthropic kann die Frage trotzdem verrechnen.',
};

export class KiFehler extends Error {
  constructor(art) {
    super(MELDUNGEN[art]);
    this.art = art;
  }
}

export function leseKiSchluessel(text) {
  const schluessel = text.trim();
  if (!/^sk-ant-[\w-]{10,300}$/.test(schluessel)) {
    throw new EingabeFehler('Bitte den Schlüssel von Anthropic vollständig einfügen. Er beginnt mit «sk-ant-».');
  }
  return schluessel;
}

// ---------- Zusammenstellen ----------

function monatsZeilen(daten, monat) {
  const { einnahmen, ausgaben } = monatsStand(daten, monat, `${monat}-01`);
  if (!einnahmen && !ausgaben) return [`${formatMonat(monat)}: keine Einnahmen oder Ausgaben`];
  return [
    `${formatMonat(monat)}: Einnahmen ${betragFuerEingabe(einnahmen)}, Ausgaben ${betragFuerEingabe(ausgaben)}`,
    ...auswertung(daten, monat, 'kategorie').gruppen.map((g) => `- ${g.name}: ${betragFuerEingabe(g.betrag)}`),
  ];
}

// Ergibt genau das, was gesendet wird. Vorschau und Versand benutzen dasselbe Ergebnis.
// Die zwölf Monate enden mit dem heutigen, «monat» ist der gewählte und gilt für die Budgets.
export function stelleFrageZusammen(daten, monat, heute, frage) {
  const text = frage.trim();
  if (!text) throw new EingabeFehler('Bitte eine Frage eingeben.');
  if (text.length > FRAGE_HOECHSTENS) {
    throw new EingabeFehler(`Die Frage darf höchstens ${FRAGE_HOECHSTENS} Zeichen haben.`);
  }
  if (/sk-ant-|github_pat_|\bgh[oprsu]_/i.test(text)) {
    throw new EingabeFehler('In der Frage steht ein Schlüssel. Bitte entfernen.');
  }
  const jetzt = monatVon(heute);
  const { name } = kategorienVon(daten);
  const budgets = budgetStand(daten, monat).zeilen
    .map((z) => `- ${name(z.kategorie)}: ${betragFuerEingabe(z.grenze)}`);
  const inhalt = [
    `Heutiger Monat: ${formatMonat(jetzt)}`,
    'Alle Beträge in CHF.',
    '',
    'Die letzten zwölf Monate, darunter die Ausgaben je Kategorie:',
    ...Array.from({ length: MONATE }, (_, i) => monatsZeilen(daten, plusMonate(jetzt, i + 1 - MONATE))).flat(),
    '',
    `Budgets im ${formatMonat(monat)}:${budgets.length ? '' : ' keine'}`,
    ...budgets,
    '',
    `Wiederkehrende Zahlungen, Summe im Jahr: ${betragFuerEingabe(findeRegelmaessige(daten, heute).jahr)}`,
    '',
    `Frage: ${text}`,
  ].join('\n');
  return {
    model: MODELL,
    max_tokens: 8000,
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system: ANWEISUNG,
    messages: [{ role: 'user', content: inhalt }],
  };
}

// Der ganze Inhalt der Anfrage in lesbarer Form, als Paare aus Titel und Text.
export function vorschauTeile({ messages, system, ...weitere }) {
  return [
    ['Frage und Zahlen', messages.map((nachricht) => nachricht.content).join('\n')],
    ['Anweisung an die KI', system],
    ['Technische Angaben', Object.entries(weitere)
      .map(([name, wert]) => `${name}: ${typeof wert === 'string' ? wert : JSON.stringify(wert)}`).join('\n')],
  ];
}

// ---------- Senden ----------

// Ungefähre Kosten in USD, null ohne brauchbare Angaben.
export function ungefaehreKosten(usage) {
  const { input_tokens: eingabe, output_tokens: ausgabe } = usage ?? {};
  if (!Number.isFinite(eingabe) || !Number.isFinite(ausgabe)) return null;
  return (eingabe * PREIS.eingabe + ausgabe * PREIS.ausgabe) / 1e6;
}

function fehlerZu(status, inhalt) {
  const arten = { 401: 'schluessel', 402: 'guthaben', 403: 'berechtigung', 404: 'modell', 429: 'zuViele' };
  if (arten[status]) return new KiFehler(arten[status]);
  if (status >= 500) return new KiFehler('ueberlastet');
  // Der fremde Text wird nur angesehen, nie angezeigt.
  if (/credit balance/i.test(String(inhalt?.error?.message))) return new KiFehler('guthaben');
  return new KiFehler(status >= 400 ? 'anfrage' : 'antwort');
}

function leseAntwort(antwort) {
  const grund = antwort?.stop_reason;
  if (grund === 'refusal') throw new KiFehler('abgelehnt');
  const bloecke = Array.isArray(antwort?.content) ? antwort.content : [];
  const text = bloecke.filter((b) => b?.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text).join('').trim();
  const abgeschnitten = grund === 'max_tokens';
  if (!text) throw new KiFehler(abgeschnitten ? 'zuLang' : 'antwort');
  return { text, abgeschnitten, kosten: ungefaehreKosten(antwort.usage) };
}

// Sendet genau einmal, auch nach einem Fehler nie von selbst nochmals.
export async function frageKi(schluessel, koerper, netz, signal) {
  const pruefeAbbruch = () => {
    if (signal?.aborted) throw new KiFehler(signal.reason === ZU_LANGE ? 'frist' : 'abgebrochen');
  };
  pruefeAbbruch();
  let antwort;
  let text;
  try {
    antwort = await netz(ADRESSE, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': schluessel,
        'anthropic-version': '2026-10-21',
        'anthropic-beta': 'server-side-fallback-2026-07-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(koerper),
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal,
    });
    text = await antwort.text();
  } catch {
    pruefeAbbruch();
    throw new KiFehler('offline');
  }
  pruefeAbbruch();
  let inhalt = null;
  try {
    inhalt = JSON.parse(text);
  } catch {
    // Unlesbar: Der Status oder «leseAntwort» ergibt die Meldung.
  }
  if (!antwort.ok) throw fehlerZu(antwort.status, inhalt);
  return leseAntwort(inhalt);
}
