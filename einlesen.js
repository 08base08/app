// Zahlzeit-Fassung 10
// Sucht QR-Codes in einem Bild oder PDF. Die Datei bleibt im Speicher dieses Geräts.
// Die fremden Bausteine aus «fremd» werden erst beim ersten Einlesen geladen.

import { EingabeFehler } from './rechnen.js';

const MEGABYTE_HOECHSTENS = 20;
const SEITEN_HOECHSTENS = 20;
const FRIST_MS = 60 * 1000;
// Längere Seite in Bildpunkten. Je nach Foto findet sich der Code nur in einer davon.
const BILDGROESSEN = [1600, 1000, 2400];
const PDF_VERGROESSERUNGEN = [2, 3];
const PDF_SEITE_HOECHSTENS = 3600;
const CODES_JE_BILD = 8;

let jsqr = null;

function ladeJsqr() {
  jsqr ??= new Promise((fertig, lehneAb) => {
    const skript = document.createElement('script');
    skript.src = 'fremd/jsQR.js';
    skript.onload = () => fertig(window.jsQR);
    skript.onerror = () => {
      jsqr = null;
      skript.remove();
      lehneAb(new EingabeFehler('Der Baustein zum Lesen von QR-Codes liess sich nicht laden.'));
    };
    document.head.append(skript);
  });
  return jsqr;
}

async function ladePdfjs() {
  try {
    const pdfjs = await import('./fremd/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('./fremd/pdf.worker.min.mjs', import.meta.url).href;
    return pdfjs;
  } catch {
    throw new EingabeFehler('Dieser Browser kann hier keine PDF lesen. Ein Bild der Rechnung geht vielleicht trotzdem.');
  }
}

async function mitFrist(arbeit) {
  let uhr = 0;
  const frist = new Promise((_, lehneAb) => {
    uhr = setTimeout(() => lehneAb(new EingabeFehler('Das Lesen dieser Datei dauert zu lange.')), FRIST_MS);
  });
  try {
    return await Promise.race([arbeit, frist]);
  } finally {
    clearTimeout(uhr);
  }
}

// Lässt der Seite Zeit zum Zeichnen und der Frist zum Ablaufen.
const pause = () => new Promise((weiter) => { setTimeout(weiter, 0); });

function neueFlaeche(breite, hoehe) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: Math.max(1, Math.round(breite)), height: Math.max(1, Math.round(hoehe)) });
  const stift = canvas.getContext('2d', { willReadFrequently: true });
  stift.fillStyle = '#ffffff';
  stift.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, stift };
}

// Der Baustein findet je Durchgang einen Code. Dieser wird abgedeckt, dann geht die Suche weiter.
async function sucheCodes({ canvas, stift }, codes) {
  const suche = await ladeJsqr();
  const { width, height } = canvas;
  for (let i = 0; i < CODES_JE_BILD; i += 1) {
    await pause();
    const code = suche(stift.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: 'dontInvert' });
    if (!code) return;
    codes.add(code.data || new TextDecoder('windows-1252').decode(new Uint8Array(code.binaryData)));
    const { topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner } = code.location;
    stift.beginPath();
    for (const { x, y } of [topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner]) stift.lineTo(x, y);
    stift.closePath();
    stift.fillStyle = '#ffffff';
    stift.fill();
  }
}

const hatRechnung = (codes) => [...codes].some((code) => /^SPC\s/.test(code));

async function durchsucheBild(datei) {
  const bild = await createImageBitmap(datei).catch(() => {
    throw new EingabeFehler('Diese Datei lässt sich nicht als Bild oder PDF lesen.');
  });
  const codes = new Set();
  const { width, height } = bild;
  const faktoren = new Set(BILDGROESSEN.map((groesse) => Math.min(1, groesse / Math.max(width, height))));
  for (const faktor of faktoren) {
    const flaeche = neueFlaeche(width * faktor, height * faktor);
    flaeche.stift.drawImage(bild, 0, 0, flaeche.canvas.width, flaeche.canvas.height);
    await sucheCodes(flaeche, codes);
    if (hatRechnung(codes)) break;
  }
  bild.close();
  return { codes: [...codes], text: '' };
}

async function durchsuchePdf(auftrag) {
  const pdf = await auftrag.promise;
  if (pdf.numPages > SEITEN_HOECHSTENS) {
    throw new EingabeFehler(`Dieses PDF hat mehr als ${SEITEN_HOECHSTENS} Seiten.`);
  }
  const seiten = [];
  const texte = [];
  for (let nummer = 1; nummer <= pdf.numPages; nummer += 1) {
    const seite = await pdf.getPage(nummer);
    seiten.push(seite);
    const { items } = await seite.getTextContent();
    texte.push(items.map((teil) => teil.str ?? '').join(' '));
  }
  const codes = new Set();
  for (const vergroesserung of PDF_VERGROESSERUNGEN) {
    for (const seite of seiten) {
      const { width, height } = seite.getViewport({ scale: 1 });
      const viewport = seite.getViewport({
        scale: Math.min(vergroesserung, PDF_SEITE_HOECHSTENS / Math.max(width, height)),
      });
      const flaeche = neueFlaeche(viewport.width, viewport.height);
      // Ohne Anmerkungen und Formularfelder (annotationMode 0).
      await seite.render({
        canvas: flaeche.canvas, canvasContext: flaeche.stift, viewport, annotationMode: 0,
      }).promise;
      await sucheCodes(flaeche, codes);
      seite.cleanup();
    }
    if (hatRechnung(codes)) break;
  }
  return { codes: [...codes], text: texte.join('\n') };
}

async function liesPdf(daten) {
  const pdfjs = await ladePdfjs();
  // Nur Daten aus dem Speicher, nie eine Adresse. Nichts nachladen, keine Formulare.
  const auftrag = pdfjs.getDocument({
    data: daten, enableXfa: false, useWorkerFetch: false, useWasm: false, verbosity: 0,
  });
  try {
    return await mitFrist(durchsuchePdf(auftrag));
  } catch (fehler) {
    if (fehler instanceof EingabeFehler) throw fehler;
    throw new EingabeFehler(fehler?.name === 'PasswordException'
      ? 'Dieses PDF ist mit einem Passwort geschützt und lässt sich nicht lesen.'
      : 'Dieses PDF ist beschädigt oder lässt sich nicht lesen.');
  } finally {
    Promise.resolve(auftrag.destroy()).catch(() => {});
  }
}

// Ergibt { codes, text }: die Texte aller gefundenen QR-Codes und den Text eines PDF.
export async function liesRechnung(datei) {
  if (datei.size > MEGABYTE_HOECHSTENS * 1024 * 1024) {
    throw new EingabeFehler(`Diese Datei ist grösser als ${MEGABYTE_HOECHSTENS} MB.`);
  }
  const daten = new Uint8Array(await datei.arrayBuffer());
  const istPdf = datei.type === 'application/pdf'
    || String.fromCharCode(...daten.subarray(0, 1024)).includes('%PDF-');
  return istPdf ? liesPdf(daten) : mitFrist(durchsucheBild(datei));
}
