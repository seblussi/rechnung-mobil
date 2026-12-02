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
  pr('PT: Routenberechnung vor der Diagnose', a.titel.indexOf('Routenberechnung') >= 0 && a.titel.indexOf('Routenberechnung') < a.titel.indexOf('Diagnose (ICD-Suche)'), a.titel);
  pr('Kein Abschnitt „Rechnungsstellung“; Rechnungsdatum steht bei den Rechnungspositionen', !a.titel.includes('Rechnungsstellung') && a.datumInPos && a.betragVersteckt === 'hidden', a);
  // Betrag folgt der Auswahl
  const b = await p.evaluate(async ()=>{ document.getElementById('txtBetrag').value = '87,43'; positionenAuswahl = new Set(['1', '5']); maskeSummeZeigen(); return document.getElementById('maskeSumme').textContent; });
  await p.evaluate(()=> document.getElementById('txtDatum').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/pt_maske_summe.png' });
  pr('Betrag unten neben „Speichern“ wie bei GKV', a.leiste && a.knopfInLeiste && /87,43 €/.test(b) && /2 Positionen/.test(b), { a, b });
  await p.evaluate(()=> ansichtGkv()); await p.waitForTimeout(1000);
  const g = await p.evaluate(()=> document.getElementById('gkvSpeichern').textContent.trim());
  pr('GKV-Knopf heißt „Speichern“', g === 'Speichern', g);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
