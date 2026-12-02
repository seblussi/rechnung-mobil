// Wunsch 02.12.2026: LS/PT ohne Abschnitt „Rechnungsstellung“ -- Rechnungsdatum unter den Rechnungspositionen,
// Betrag unten neben „Speichern“ wie bei GKV; GKV-Knopf heisst „Speichern“
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); ansichtMaske('pt'); });
  await p.waitForTimeout(1200);
  const a = await p.evaluate(()=>{ const titel = [...document.querySelectorAll('.abschnitt > .trennlinie')].map(x=> x.textContent.trim());
    const pos = [...document.querySelectorAll('.abschnitt')].find(x=> /Rechnungspositionen/.test(x.querySelector('.trennlinie').textContent));
    const leiste = document.querySelector('.maske-summe-leiste');
    return { titel, datumInPos: !!(pos && pos.querySelector('#txtDatum')), betragVersteckt: (document.getElementById('txtBetrag') || {}).type, leiste: !!leiste, knopfInLeiste: !!(leiste && leiste.querySelector('#btnSpeichern')), summe: (document.getElementById('maskeSumme') || {}).textContent }; });
  const geb = await p.evaluate(()=>{ const ids = [...document.querySelectorAll('#txtName, #txtGeda, #txtPAdresse1')].map(x=> x.id); return ids.join(','); });
  pr('Geburtsdatum direkt nach dem Namen, vor der Adresse', geb === 'txtName,txtGeda,txtPAdresse1', geb);
  // Wunsch 02.12.2026: PT „Hausbesuch“ wie GKV -- Datum und Uhrzeit nebeneinander als Kalender/Uhr
  const dz = await p.evaluate(()=>{ const wd = document.getElementById('ptDatumWahl'), wz = document.getElementById('ptZeitWahl'); if(!wd || !wz) return null;
    const neben = Math.abs(wd.getBoundingClientRect().top - wz.getBoundingClientRect().top) < 4 && wz.getBoundingClientRect().left > wd.getBoundingClientRect().right;
    const d = document.getElementById('txtDatumExcel'), z = document.getElementById('txtZeitLS');
    d.value = '05.11.2026'; z.value = '7:05'; const gespiegelt = wd.value === '2026-11-05' && wz.value === '07:05';
    wd.value = '2026-12-24'; wd.dispatchEvent(new Event('change')); wz.value = '21:30'; wz.dispatchEvent(new Event('change'));
    return { typen: wd.type + '/' + wz.type, neben, gespiegelt, zurueck: d.value + ' ' + z.value, versteckt: d.hidden && z.hidden,
      labels: [...document.querySelectorAll('.pt-dz-zeile label')].map(l=> l.textContent).join('/') }; });
  if(process.env.ZIEL){ await p.evaluate(()=> window.scrollTo(0, 0)); await p.screenshot({ path: process.env.ZIEL + '/pt_hausbesuch.png', clip: { x: 0, y: 0, width: 412, height: 420 } }); }
  pr('PT: Datum und Uhrzeit nebeneinander (Kalender/Uhr), in beide Richtungen mit den Textfeldern verbunden', !!dz && dz.typen === 'date/time' && dz.neben && dz.gespiegelt && dz.zurueck === '24.12.2026 21:30' && dz.versteckt && dz.labels === 'Datum/Uhrzeit', dz);
  pr('PT: Routenberechnung vor der Diagnose', a.titel.indexOf('Routenberechnung') >= 0 && a.titel.indexOf('Routenberechnung') < a.titel.indexOf('Diagnose (ICD-Suche)'), a.titel);
  pr('Kein Abschnitt „Rechnungsstellung“; Rechnungsdatum steht bei den Rechnungspositionen', !a.titel.includes('Rechnungsstellung') && a.datumInPos && a.betragVersteckt === 'hidden', a);
  // Betrag folgt der Auswahl
  const b = await p.evaluate(async ()=>{ document.getElementById('txtBetrag').value = '87,43'; maskeSummeZeigen(2); return document.getElementById('maskeSumme').textContent + ' / ' + document.getElementById('punkteStatus').textContent + ' / ' + document.getElementById('btnPunkte').childNodes[0].textContent.trim(); });
  await p.evaluate(()=> document.getElementById('txtDatum').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/pt_maske_summe.png' });
  pr('Betrag unten neben „Speichern“ wie bei GKV', a.leiste && a.knopfInLeiste && /87,43 €/.test(b) && /2 Positionen/.test(b) && /2 Positionen ausgewählt · 87,43 €/.test(b) && /Rechnungspositionen auswählen$/.test(b), { a, b });
  await p.evaluate(()=> ansichtGkv()); await p.waitForTimeout(1000);
  const g = await p.evaluate(()=> document.getElementById('gkvSpeichern').textContent.trim());
  pr('GKV-Knopf heißt „Speichern“', g === 'Speichern', g);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
