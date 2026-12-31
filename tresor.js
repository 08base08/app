// Zahlzeit-Fassung 10
// Verschlüsselung und Sicherungsformat. Nur Web Crypto des Browsers:
// PBKDF2 mit SHA-256, danach AES-GCM mit 256 Bit und neuem IV bei jedem Verschlüsseln.
//
// Ein «Paket» enthält { version, durchgaenge, salt, iv, inhalt }. Nur «inhalt» ist geheim
// und darum verschlüsselt.

export const PAKETVERSION = 1;
export const DURCHGAENGE = 600000;
export const PASSWORT_MINDESTLAENGE = 12;
// Schutz vor einer manipulierten Datei, die den Browser stundenlang rechnen liesse.
const DURCHGAENGE_HOECHSTENS = 5000000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export class TresorFehler extends Error {}

// Gleiche Umlaute ergeben auf jedem Gerät dieselben Bytes.
const alsBytes = (text) => new TextEncoder().encode(text.normalize('NFC'));

export function passwortLangGenug(passwort) {
  return [...passwort.normalize('NFC')].length >= PASSWORT_MINDESTLAENGE;
}

function zuBase64(bytes) {
  let zeichen = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    zeichen += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(zeichen);
}

function vonBase64(text) {
  return Uint8Array.from(atob(text), (zeichen) => zeichen.charCodeAt(0));
}

async function leiteSchluesselAb(passwort, salt, durchgaenge) {
  const basis = await crypto.subtle.importKey('raw', alsBytes(passwort), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: durchgaenge },
    basis,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// Die offenen Angaben gehen in die Echtheitsprüfung von AES-GCM ein.
function verfahren(paket) {
  const offen = `Zahlzeit|${paket.version}|${paket.durchgaenge}|${zuBase64(paket.salt)}`;
  return { name: 'AES-GCM', iv: paket.iv, additionalData: alsBytes(offen), tagLength: 128 };
}

function pruefePaket(paket) {
  if (Number.isInteger(paket?.version) && paket.version > PAKETVERSION) {
    throw new TresorFehler('Diese Daten stammen aus einer neueren Version von Zahlzeit.');
  }
  const gut = paket?.version === PAKETVERSION
    && Number.isInteger(paket.durchgaenge)
    && paket.durchgaenge >= DURCHGAENGE && paket.durchgaenge <= DURCHGAENGE_HOECHSTENS
    && paket.salt instanceof Uint8Array && paket.salt.length === SALT_BYTES
    && paket.iv instanceof Uint8Array && paket.iv.length === IV_BYTES
    && paket.inhalt instanceof Uint8Array;
  if (!gut) throw new TresorFehler('Die verschlüsselten Daten sind beschädigt.');
}

// Ein Tresor ist der Schlüssel samt den Angaben, mit denen er entstanden ist.
export async function neuerTresor(passwort) {
  if (!passwortLangGenug(passwort)) {
    throw new TresorFehler(`Das Passwort braucht mindestens ${PASSWORT_MINDESTLAENGE} Zeichen.`);
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  return {
    schluessel: await leiteSchluesselAb(passwort, salt, DURCHGAENGE),
    salt,
    durchgaenge: DURCHGAENGE,
  };
}

export async function verschluessle(tresor, daten) {
  const paket = {
    version: PAKETVERSION,
    durchgaenge: tresor.durchgaenge,
    salt: tresor.salt,
    iv: crypto.getRandomValues(new Uint8Array(IV_BYTES)),
  };
  const klartext = new TextEncoder().encode(JSON.stringify(daten));
  const inhalt = await crypto.subtle.encrypt(verfahren(paket), tresor.schluessel, klartext);
  return { ...paket, inhalt: new Uint8Array(inhalt) };
}

export async function entschluessle(tresor, paket) {
  pruefePaket(paket);
  let klartext;
  try {
    klartext = await crypto.subtle.decrypt(verfahren(paket), tresor.schluessel, paket.inhalt);
  } catch {
    throw new TresorFehler('Das Passwort ist falsch oder die Daten sind beschädigt.');
  }
  return JSON.parse(new TextDecoder().decode(klartext));
}

export async function oeffne(passwort, paket) {
  pruefePaket(paket);
  const tresor = {
    schluessel: await leiteSchluesselAb(passwort, paket.salt, paket.durchgaenge),
    salt: paket.salt,
    durchgaenge: paket.durchgaenge,
  };
  return { tresor, daten: await entschluessle(tresor, paket) };
}

// ---------- Sicherungsdatei ----------

export async function schreibeSicherung(tresor, daten) {
  const paket = await verschluessle(tresor, daten);
  return JSON.stringify({
    version: paket.version,
    durchgaenge: paket.durchgaenge,
    salt: zuBase64(paket.salt),
    iv: zuBase64(paket.iv),
    inhalt: zuBase64(paket.inhalt),
  });
}

export function lesePaket(text) {
  try {
    const roh = JSON.parse(text);
    return {
      version: roh.version,
      durchgaenge: roh.durchgaenge,
      salt: vonBase64(roh.salt),
      iv: vonBase64(roh.iv),
      inhalt: vonBase64(roh.inhalt),
    };
  } catch {
    throw new TresorFehler('Das ist keine Sicherungsdatei von Zahlzeit.');
  }
}

export async function leseSicherung(text, passwort) {
  return (await oeffne(passwort, lesePaket(text))).daten;
}
