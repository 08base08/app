// Zahlzeit-Fassung 11
// Ablage des verschlüsselten Pakets in der IndexedDB. Sieht nie Klartext.
//
// Neben dem Paket mit den Finanzdaten gibt es weitere verschlüsselte Einträge:
// «zugang» (Angaben zum Abgleich), «basis» (letzter gemeinsamer Stand der Geräte),
// «ersetzt» (der auf dem Sperrbildschirm ersetzte Bestand), «ki» (Schlüssel von Anthropic) und
// «gmail» (Client-ID von Google).

const ABLAGE = 'tresor';
const EINTRAG = 'paket';

// Der gespeicherte Stand ist nicht mehr der zuletzt gelesene.
// «fehlt» heisst: Es ist gar nichts mehr gespeichert.
export class KonfliktFehler extends Error {
  constructor(fehlt) {
    super('Der gespeicherte Stand hat sich geändert.');
    this.fehlt = fehlt;
  }
}

// Der Abgleich wurde unterdessen in einem anderen Fenster beendet, angehalten oder neu eingerichtet.
export class ZugangFehler extends Error {
  constructor() {
    super('Der Abgleich wurde in einem anderen Fenster geändert. Bitte ansehen und nochmals versuchen.');
  }
}

// Führt Änderungen nacheinander aus, damit sie sich nicht gegenseitig als Konflikt melden.
// Wurde seit dem Einreihen ein anderer Stand geladen, gilt eine wartende Änderung als
// Konflikt: Sie wurde auf dem alten Stand eingegeben.
export function neueWarteschlange() {
  let ende = Promise.resolve();
  let ladung = 0;

  function reihe(arbeit) {
    const eingereihtBei = ladung;
    const ergebnis = ende.then(() => {
      if (eingereihtBei !== ladung) throw new KonfliktFehler(false);
      return arbeit();
    });
    // Ohne Ergebnis weiterreichen, sonst bliebe nach dem Sperren ein Datensatz im Speicher.
    ende = ergebnis.then(() => {}, () => {});
    return ergebnis;
  }

  return { reihe, ladung: () => ladung, neuGeladen: () => { ladung += 1; } };
}

// Als Text verglichen, damit auch ein beschädigtes Paket ohne brauchbaren IV ersetzbar bleibt.
function gleich(a, b) {
  return String(a ?? '') === String(b ?? '');
}

export function neuerSpeicher(name) {
  function verbinde() {
    return new Promise((erfuellt, abgelehnt) => {
      const anfrage = indexedDB.open(name, 1);
      anfrage.onupgradeneeded = () => anfrage.result.createObjectStore(ABLAGE);
      anfrage.onsuccess = () => erfuellt(anfrage.result);
      anfrage.onerror = () => abgelehnt(anfrage.error);
    });
  }

  async function lies(eintrag = EINTRAG) {
    const db = await verbinde();
    try {
      return await new Promise((erfuellt, abgelehnt) => {
        const anfrage = db.transaction(ABLAGE).objectStore(ABLAGE).get(eintrag);
        anfrage.onsuccess = () => erfuellt(anfrage.result ?? null);
        anfrage.onerror = () => abgelehnt(anfrage.error);
      });
    } finally {
      db.close();
    }
  }

  // Vergleicht nur, ohne zu schreiben. Geht darum auch, wenn der Speicherplatz voll ist.
  async function pruefeStand(iv) {
    const vorhanden = await lies();
    if (!vorhanden || !gleich(vorhanden.iv, iv)) throw new KonfliktFehler(!vorhanden);
  }

  // Vergleich und Schreiben laufen in derselben Transaktion, dazwischen kommt kein
  // anderes Fenster. «bisherigerIv» ist null, wenn noch nichts gespeichert sein darf.
  // Ist «paket» null, bleibt das vorhandene. «weitere» enthält zusätzliche Einträge, null
  // löscht einen davon. Alles wird gemeinsam gespeichert oder gar nichts.
  // Mit «zugangIv» muss auch der Eintrag «zugang» noch der gelesene sein, null heisst keiner.
  async function schreibe(paket, bisherigerIv, weitere = {}, zugangIv = undefined) {
    const db = await verbinde();
    try {
      await new Promise((erfuellt, abgelehnt) => {
        let konflikt = null;
        const transaktion = db.transaction(ABLAGE, 'readwrite', { durability: 'strict' });
        const ablage = transaktion.objectStore(ABLAGE);
        // Anfragen laufen der Reihe nach: Kommt die zweite Antwort, ist die erste schon da.
        const zugang = ablage.get('zugang');
        const anfrage = ablage.get(EINTRAG);
        anfrage.onsuccess = () => {
          const vorhanden = anfrage.result;
          const passt = vorhanden
            ? bisherigerIv !== null && gleich(vorhanden.iv, bisherigerIv)
            : bisherigerIv === null;
          if (passt && zugangIv !== undefined && !gleich(zugang.result?.iv, zugangIv)) {
            konflikt = new ZugangFehler();
            transaktion.abort();
          } else if (passt) {
            if (paket) ablage.put(paket, EINTRAG);
            for (const [name, wert] of Object.entries(weitere)) {
              if (wert) ablage.put(wert, name);
              else ablage.delete(name);
            }
          } else {
            konflikt = new KonfliktFehler(!vorhanden);
            transaktion.abort();
          }
        };
        transaktion.oncomplete = () => erfuellt();
        transaktion.onabort = () => abgelehnt(konflikt ?? transaktion.error);
      });
    } finally {
      db.close();
    }
  }

  // Nur für die Prüfseite, die damit ihre Testdatenbank wegräumt.
  function loesche() {
    return new Promise((erfuellt, abgelehnt) => {
      const anfrage = indexedDB.deleteDatabase(name);
      anfrage.onsuccess = () => erfuellt();
      anfrage.onerror = () => abgelehnt(anfrage.error);
    });
  }

  return { lies, pruefeStand, schreibe, loesche };
}
