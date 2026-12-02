// Wunsch 02.12.2026: Rechnungsverwaltung ohne Anzahlen/Summen; LS/PT-Datum mit Wochentag
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); ansichtRechnungenGesamt(); });
  await p.waitForFunction(()=> document.querySelectorAll('.gesamt-gruppe').length > 2, null, { timeout: 15000 }).catch(()=>{});
  const g = await p.evaluate(()=>{ const x = document.querySelectorAll('.gesamt-gruppe')[1]; x.scrollIntoView({ block: 'center' }); return x.textContent; });
  await p.waitForTimeout(300); if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/verwaltung_lspt_tage.png' });
  await p.evaluate(()=> ansichtGkvVerwaltung()); await p.waitForTimeout(1500);
  const t = await p.evaluate(()=> ({ tab: document.querySelector('[data-vwtab="gkv"]').textContent, tag: (document.querySelector('.gv-tag') || {}).textContent }));
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/verwaltung_gkv_tage.png', clip: { x: 0, y: 0, width: 412, height: 500 } });
  pr('LS/PT-Datum mit Wochentag', /^(Mo|Di|Mi|Do|Fr|Sa|So) \d\d\.\d\d\.\d{4}$/.test(g.trim()), g);
  pr('GKV: Reiter ohne Anzahl, Tagesleiste ohne Fälle/Summe', !/\d/.test(t.tab) && !/Fall|Fälle|€/.test(t.tag || ''), t);
  await p.context().close(); };
