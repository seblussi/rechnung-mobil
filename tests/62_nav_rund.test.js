// Wunsch 29.11.2026: mit Abrechnungs-Seite (6 Spalten) ist der Hintergrund des aktiven Symbols kreisrund
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p); await p.evaluate(()=>{ LS.set('konto_vorschau', true); try{ designGlobalNav(); }catch(_){} ansichtStart(); }); await p.waitForTimeout(1500);
  await p.evaluate(()=>{ const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click(); });
  const r = await p.evaluate(()=>{ const n = document.querySelector('#dsGlobalNav'); const b = n && n.querySelector('.ds-nav-btn.an'); const x = b && b.getBoundingClientRect(); return { konto: n && n.classList.contains('mit-konto'), w: x && x.width, h: x && x.height }; });
  pr('Navigationsleiste mit Abrechnung: aktives Symbol kreisrund', r.konto && Math.abs(r.w - r.h) < 1, r);
  if(process.env.BILD) await p.screenshot({ path: process.env.BILD, clip: { x: 0, y: 815, width: 412, height: 100 } });
};
