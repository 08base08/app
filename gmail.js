// Zahlzeit-Fassung 12
// Sucht in Gmail nach Mails mit PDF im Anhang. Nur lesend, Mailtexte werden nicht angefordert.
// Der Netzzugriff «netz» wird übergeben, die Prüfseite stellt Google damit nach.
// Fehlermeldungen enthalten nie den Zugang oder den Text eines fremden Fehlers.

import { EingabeFehler } from './rechnen.js';

const ANMELDUNG = 'https://accounts.google.com/o/oauth2/v2/auth';
const LESERECHT = 'https://www.googleapis.com/auth/gmail.readonly';
const NACHRICHTEN = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';
const SUCHE = 'has:attachment filename:pdf newer_than:90d (rechnung OR faktura OR invoice OR mahnung OR prämie)';
const MAILS_HOECHSTENS = 30;
const GLEICHZEITIG = 4;
const TEXT_HOECHSTENS = 200;
const MEGABYTE_HOECHSTENS = 20;
// So tief dürfen die Teile einer Mail verschachtelt sein.
const EBENEN = 8;

export const ANMELDEFRIST_MS = 5 * 60 * 1000;
export const KANAL = 'zahlzeit-gmail';

const MELDUNGEN = {
  fenster: 'Der Browser hat das Anmeldefenster gesperrt. Bitte Fenster (Pop-ups) für diese Seite erlauben und nochmals versuchen.',
  abgelehnt: 'Die Anmeldung wurde bei Google abgelehnt oder abgebrochen.',
  anmeldung: 'Diese Anmeldung gehört nicht zu dieser Suche oder ist fehlgeschlagen. Bitte nochmals «Aus Gmail» wählen.',
  frist: 'Die Anmeldung kam nicht innert fünf Minuten zurück. Bitte nochmals «Aus Gmail» wählen.',
  umfang: 'Google hat das Recht zum Lesen der Mails nicht erteilt. Bitte nochmals anmelden und es erlauben.',
  abgelaufen: 'Die Anmeldung bei Google ist abgelaufen. Bitte nochmals «Aus Gmail» wählen.',
  berechtigung: 'Google verweigert den Zugriff. Vielleicht ist die Gmail API im Google-Projekt nicht eingeschaltet, oder das Recht zum Lesen fehlt.',
  weg: 'Gmail findet diese Mail oder ihren Anhang nicht mehr.',
  zuViele: 'Zu viele Anfragen an Gmail. Bitte später nochmals versuchen.',
  ueberlastet: 'Gmail ist gerade überlastet oder gestört. Bitte später nochmals versuchen.',
  offline: 'Keine Verbindung zu Gmail. Bitte später nochmals versuchen.',
  antwort: 'Gmail hat nicht wie erwartet geantwortet. Vielleicht braucht Zahlzeit eine Anpassung.',
  keine: 'Keine Mails mit einer Rechnung als PDF aus den letzten 90 Tagen gefunden.',
  gross: `Dieser Anhang ist grösser als ${MEGABYTE_HOECHSTENS} MB.`,
};

export class GmailFehler extends Error {
  constructor(art) {
    super(MELDUNGEN[art]);
    this.art = art;
  }
}

// ---------- Anmeldung ----------

export function leseClientId(text) {
  const clientId = text.trim();
  if (!/^[\w-]{5,200}\.apps\.googleusercontent\.com$/.test(clientId)) {
    throw new EingabeFehler('Bitte die Client-ID vollständig einfügen. Sie endet auf «.apps.googleusercontent.com».');
  }
  return clientId;
}

const alsHex = (bytes) => [...bytes].map((zahl) => zahl.toString(16).padStart(2, '0')).join('');

// Verbindet die Rückkehr von Google mit genau dieser Anmeldung.
export function neuerState() {
  return alsHex(crypto.getRandomValues(new Uint8Array(32)));
}

export function anmeldeAdresse(clientId, rueckkehr, state) {
  return `${ANMELDUNG}?${new URLSearchParams({
    client_id: clientId, redirect_uri: rueckkehr, response_type: 'token', scope: LESERECHT, state,
    include_granted_scopes: 'false', prompt: 'select_account',
  })}`;
}

// Liest, was Google in der Adresse nach «#» mitgibt. Ergibt den Zugang und seine Dauer in Sekunden.
export function leseRueckkehr(text, state) {
  const angaben = new URLSearchParams(text);
  if (!state || angaben.get('state') !== state) throw new GmailFehler('anmeldung');
  if (angaben.has('error')) {
    throw new GmailFehler(angaben.get('error') === 'access_denied' ? 'abgelehnt' : 'anmeldung');
  }
  if (!(angaben.get('scope') ?? '').split(' ').includes(LESERECHT)) throw new GmailFehler('umfang');
  const zugang = angaben.get('access_token') ?? '';
  const dauer = Number(angaben.get('expires_in'));
  if (!/^[\w.~+/=-]{1,4096}$/.test(zugang) || !(dauer > 0)) throw new GmailFehler('anmeldung');
  return { zugang, dauer };
}

// ---------- Lesen ----------

async function lies(zugang, adresse, netz, signal) {
  let antwort;
  let text;
  try {
    antwort = await netz(adresse, {
      method: 'GET',
      headers: { Authorization: `Bearer ${zugang}` },
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal,
    });
    text = await antwort.text();
  } catch {
    throw new GmailFehler('offline');
  }
  if (!antwort.ok) {
    const arten = { 401: 'abgelaufen', 403: 'berechtigung', 404: 'weg', 429: 'zuViele' };
    throw new GmailFehler(arten[antwort.status] ?? (antwort.status >= 500 ? 'ueberlastet' : 'antwort'));
  }
  try {
    return JSON.parse(text) ?? {};
  } catch {
    throw new GmailFehler('antwort');
  }
}

// Die Angaben je Teil einer Mail. Der Inhalt («data») ist absichtlich nicht dabei.
function felderJeTeil(ebene) {
  return `filename,mimeType,body(size,attachmentId)${ebene > 1 ? `,parts(${felderJeTeil(ebene - 1)})` : ''}`;
}
const FELDER = `id,internalDate,payload(headers(name,value),${felderJeTeil(EBENEN)})`;

const kurz = (wert) => (typeof wert === 'string' ? wert.trim().slice(0, TEXT_HOECHSTENS) : '');

// Alle PDF einer Mail, auch in verschachtelten Teilen.
function findePdf(teil) {
  if (!teil || typeof teil !== 'object') return [];
  const { filename, mimeType, body, parts } = teil;
  const istPdf = String(mimeType).toLowerCase() === 'application/pdf' || /\.pdf$/i.test(kurz(filename) && filename.trim());
  const eigenes = istPdf && typeof body?.attachmentId === 'string'
    ? [{ id: body.attachmentId, name: kurz(filename), groesse: Number(body.size) || 0 }] : [];
  return [...eigenes, ...(Array.isArray(parts) ? parts : []).flatMap(findePdf)];
}

// Von den Kopfzeilen bleiben nur Absender und Betreff.
function deuteMail(id, mail) {
  const kopf = Array.isArray(mail.payload?.headers) ? mail.payload.headers : [];
  const zeile = (name) => kurz(kopf.find((k) => String(k?.name).toLowerCase() === name)?.value);
  return {
    id, absender: zeile('from'), betreff: zeile('subject'), zeit: Number(mail.internalDate) || 0,
    anhaenge: findePdf(mail.payload),
  };
}

// Unlesbar: Aus der Prüfsumme lässt sich die Mail nicht zurückrechnen.
export async function mailKennung(id) {
  return alsHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id))));
}

// Ergibt die Mails mit PDF, die neuste zuerst. Anhänge werden dabei nicht geladen.
export async function sucheMails(zugang, netz, signal) {
  const { messages = [] } = await lies(zugang, `${NACHRICHTEN}?${new URLSearchParams({
    q: SUCHE, maxResults: MAILS_HOECHSTENS, fields: 'messages/id',
  })}`, netz, signal);
  if (!Array.isArray(messages)) throw new GmailFehler('antwort');
  const offene = messages.map((m) => m?.id).filter((id) => id && typeof id === 'string').slice(0, MAILS_HOECHSTENS);
  const mails = [];
  let fehlschlag = false;
  const arbeite = async () => {
    while (offene.length && !fehlschlag) {
      const id = offene.shift();
      try {
        const mail = deuteMail(id, await lies(zugang, `${NACHRICHTEN}/${encodeURIComponent(id)}?${new URLSearchParams({
          format: 'full', fields: FELDER,
        })}`, netz, signal));
        if (mail.anhaenge.length) mails.push({ ...mail, kennung: await mailKennung(id) });
      } catch (fehler) {
        // Eine unterdessen gelöschte Mail stört die übrigen nicht.
        if (fehler.art !== 'weg') {
          fehlschlag = true;
          throw fehler;
        }
      }
    }
  };
  await Promise.all(Array.from({ length: GLEICHZEITIG }, arbeite));
  if (!mails.length) throw new GmailFehler('keine');
  return mails.sort((a, b) => b.zeit - a.zeit);
}

// Lädt genau einen Anhang.
export async function ladeAnhang(zugang, mailId, anhang, netz, signal) {
  const hoechstens = MEGABYTE_HOECHSTENS * 1024 * 1024;
  if (anhang.groesse > hoechstens) throw new GmailFehler('gross');
  const { data } = await lies(zugang,
    `${NACHRICHTEN}/${encodeURIComponent(mailId)}/attachments/${encodeURIComponent(anhang.id)}`, netz, signal);
  if (typeof data !== 'string' || !data) throw new GmailFehler('antwort');
  if (data.length > Math.ceil(hoechstens / 3) * 4) throw new GmailFehler('gross');
  let zeichen;
  try {
    // Gmail benutzt Base64 in der Schreibweise für Adressen.
    zeichen = atob(data.replaceAll('-', '+').replaceAll('_', '/'));
  } catch {
    throw new GmailFehler('antwort');
  }
  return new File([Uint8Array.from(zeichen, (z) => z.charCodeAt(0))], 'anhang.pdf', { type: 'application/pdf' });
}
