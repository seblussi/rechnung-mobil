// Wunsch 02.12.2026: LS/PT ohne Abschnitt „Rechnungsstellung“ -- Rechnungsdatum unter den Rechnungspositionen,
// Betrag unten neben „Speichern“ wie bei GKV; GKV-Knopf heisst „Speichern“
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); LS.set("live_dienst", null); // ohne laufenden Dienst: neue Faelle leer
  ansichtMaske('pt'); });
  await p.waitForTimeout(1200);
  const a = await p.evaluate(()=>{ const titel = [...document.querySelectorAll('.abschnitt > .trennlinie')].map(x=> x.textContent.trim());
    const pos = [...document.querySelectorAll('.abschnitt')].find(x=> /Rechnungspositionen/.test(x.querySelector('.trennlinie').textContent));
    const leiste = document.querySelector('.maske-summe-leiste');
    return { titel, datumInPos: !!(pos && pos.querySelector('#txtDatum')), betragVersteckt: (document.getElementById('txtBetrag') || {}).type, leiste: !!leiste, knopfInLeiste: !!(leiste && leiste.querySelector('#btnSpeichern')), summe: (document.getElementById('maskeSumme') || {}).textContent }; });
  const geb = await p.evaluate(()=>{ const ids = [...document.querySelectorAll('#txtName, #txtGeda, #txtPAdresse1')].map(x=> x.id); return ids.join(','); });
  pr('Geburtsdatum direkt nach dem Namen, vor der Adresse', geb === 'txtName,txtGeda,txtPAdresse1', geb);
  // Wunsch 02./03.12.2026: Datum und Uhrzeit nebeneinander, links tippen (Zahlentastatur), rechts Kalender/Uhr-Symbol
  const dz = await p.evaluate(()=>{ const d = document.getElementById('txtDatumExcel'), z = document.getElementById('txtZeitLS'); if(!d || !z) return null;
    const neben = Math.abs(d.getBoundingClientRect().top - z.getBoundingClientRect().top) < 4 && z.getBoundingClientRect().left > d.getBoundingClientRect().right;
    const leer = d.value === '' && z.value === '';
    const symbole = [...document.querySelectorAll('.pt-dz-zeile .dz-symbol')].map(b=> b.getAttribute('aria-label')).join('/');
    const tast = d.inputMode + '/' + z.inputMode;
    d.value = '24122026'; d.dispatchEvent(new Event('blur')); z.value = '930'; z.dispatchEvent(new Event('blur'));
    const formatiert = d.value + ' ' + z.value;
    const n = d.closest('.dz-feld').querySelector('.dz-native'); n.value = '2026-11-05'; n.dispatchEvent(new Event('change'));
    return { neben, leer, symbole, tast, formatiert, kalender: d.value, labels: [...document.querySelectorAll('.pt-dz-zeile label')].map(l=> l.textContent).join('/') }; });
  if(process.env.ZIEL){ await p.evaluate(()=> window.scrollTo(0, 0)); await p.screenshot({ path: process.env.ZIEL + '/pt_einsatz.png', clip: { x: 0, y: 0, width: 412, height: 420 } }); }
  pr('PT: Datum/Uhrzeit nebeneinander, leer, Zahlentastatur, Kalender/Uhr-Symbol; Ziffern werden zu TT.MM.JJJJ bzw. HH:MM', !!dz && dz.neben && dz.leer && dz.symbole === 'Kalender öffnen/Uhr öffnen' && dz.tast === 'numeric/numeric' && dz.formatiert === '24.12.2026 09:30' && dz.kalender === '05.11.2026' && dz.labels === 'Datum/Uhrzeit', dz);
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
