// Zahlzeit-Fassung 11
// Läuft im Anmeldefenster nach der Rückkehr von Google: reicht die Antwort an die App weiter.
// Gespeichert oder gesendet wird hier nichts.

const text = window.location.hash.slice(1);
// Der Zugang soll weder in der Adresszeile noch im Verlauf stehen bleiben.
window.history.replaceState(null, '', window.location.pathname);

const zeige = (lage) => { document.getElementById('lage').textContent = lage; };

const kanal = new BroadcastChannel('zahlzeit-gmail');
const uhr = setTimeout(() => {
  kanal.close();
  zeige('Zahlzeit wartet nicht mehr auf diese Anmeldung. Du kannst dieses Fenster schliessen und dort '
    + 'nochmals «Aus Gmail» wählen.');
}, 3000);
kanal.addEventListener('message', ({ data }) => {
  if (data?.art !== 'erhalten') return;
  clearTimeout(uhr);
  kanal.close();
  // Bleibt stehen, falls der Browser das Schliessen nicht erlaubt.
  zeige('Zahlzeit hat die Antwort erhalten. Du kannst dieses Fenster schliessen.');
  window.close();
});
if (text) kanal.postMessage({ art: 'rueckkehr', text });
