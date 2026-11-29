// Wunsch 29.11.2026: mit Abrechnungs-Seite (6 Spalten) ist der Hintergrund des aktiven Symbols kreisrund
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p); await p.evaluate(()=>{ LS.set('konto_vorschau', true); try{ designGlobalNav(); }catch(_){} ansichtStart(); }); await p.waitForTimeout(1500);
  await p.evaluate(()=>{ const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click(); });
  const r = await p.evaluate(()=>{ const n = document.querySelector('#dsGlobalNav'); const b = n && n.querySelector('.ds-nav-btn.an'); const x = b && b.getBoundingClientRect(); return { konto: n && n.classList.contains('mit-konto'), w: x && x.width, h: x && x.height }; });
  pr('Navigationsleiste mit Abrechnung: aktives Symbol kreisrund', r.konto && Math.abs(r.w - r.h) < 1, r);
  // Wunsch 29.11.2026: Form wählbar -- eckig-abgerundet wie der Plus-Knopf
  const e = await p.evaluate(()=>{ const x = ladeEinstellungen(); x.navForm = 'eckig'; speichereEinstellungen(x); designAnwenden(); ansichtEinstellungen();
    const n = document.getElementById('dsGlobalNav'), b = n.querySelector('.ds-nav-btn.an:not(.gross)') || n.querySelector('.ds-nav-btn:not(.gross)');
    const r = { leiste: getComputedStyle(n).borderTopLeftRadius, knopf: getComputedStyle(b).borderTopLeftRadius, wahl: document.querySelectorAll('input[name="navForm"]').length, an: (document.querySelector('input[name="navForm"]:checked') || {}).value };
    x.navForm = 'rund'; speichereEinstellungen(x); designAnwenden(); r.zurueck = getComputedStyle(n).borderTopLeftRadius; ansichtStart(); return r; });
  pr('Einstellung „Form der Menüleiste“: eckig-abgerundet (Leiste 22 px, Knopf 15 px), zurück auf rund', e.wahl === 2 && e.an === 'eckig' && e.leiste === '22px' && e.knopf === '15px' && e.zurueck !== '22px', e);
  if(process.env.BILD) await p.screenshot({ path: process.env.BILD, clip: { x: 0, y: 815, width: 412, height: 100 } });
};
