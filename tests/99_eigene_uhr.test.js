// 31.12.2026: Datum/Uhrzeit auf dem Handy immer mit eigenem Kalender und eigener Uhr, nie zusaetzlich mit dem Fenster des Browsers
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.addInitScript(()=>{ window.__nativ = 0; HTMLInputElement.prototype.showPicker = function(){ window.__nativ++; }; });
  await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1200);
  const lauf = (grob)=> p.evaluate(async (grob)=>{ LS.set('seitenhilfe', false); const alt = window.matchMedia; window.matchMedia = (q)=> /pointer: *coarse/.test(q) ? { matches: grob } : alt.call(window, q);
    if(!document.querySelector('.beta-overlay.aktiv #liveVon')){ liveDienstDialog({ neu: true }); for(let n = 0; n < 150 && !document.querySelector('.beta-overlay.aktiv #liveVon'); n++) await new Promise((r)=> setTimeout(r, 100)); } const e = {};
    for(const id of ['liveDatum', 'liveVon', 'liveBis']){ window.__nativ = 0; const i = document.getElementById(id); i.click(); await new Promise((r)=> setTimeout(r, 200)); const w = document.querySelectorAll('.dzw'); e[id] = { eigen: w.length, nativ: window.__nativ }; if(w.length) w[0].querySelector('[data-w="ab"]').click(); await new Promise((r)=> setTimeout(r, 100)); }
    window.matchMedia = alt; return e; }, grob);
  const h = await lauf(true); pr('Handy: Datum und Uhrzeit nur mit eigenem Fenster', Object.values(h).every((x)=> x.eigen === 1 && x.nativ === 0), h);
  const m = await lauf(false); pr('PC mit Maus: Uhrzeit öffnet das Fenster des Browsers', m.liveVon.eigen === 0 && m.liveVon.nativ > 0, m);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler); await p.context().close();
};
