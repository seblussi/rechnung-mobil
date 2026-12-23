// Wunsch 23.12.2026: „Jetzt“ bei der Leichenschau trägt dieselbe Zeit auch als Sterbezeitpunkt ein
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 390, height: 844 }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1000);
  const w = ()=> p.evaluate(()=> ['txtDatumExcel', 'txtZeitLS', 'txtSterbedatum', 'txtTodeszeit'].map((i)=> (document.getElementById(i) || {}).value));
  const jetzt = ()=> p.evaluate(()=> document.querySelector('.dz-jetzt[data-d="txtDatumExcel"]').click());
  const maske = async (art)=>{ await p.evaluate((art)=>{ LS.set('live_dienst', null); maskenEntwuerfe.ls = null; maskenEntwuerfe.pt = null; ansichtMaske(art); }, art); await p.waitForTimeout(500); };
  await maske('ls'); await jetzt(); let r = await w();
  pr('Sterbedatum und Sterbezeit wie die Leichenschau', /^\d\d\.\d\d\.\d{4}$/.test(r[0]) && /^\d\d:\d\d$/.test(r[1]) && r[2] === r[0] && r[3] === r[1], r);
  await p.waitForTimeout(400); const warn = await p.evaluate(()=> document.getElementById('app').innerText); pr('keine Warnung „eventuell vertauscht“ bei gleicher Zeit', !/vertauscht|Zeitfenster bis Dienstende/.test(warn));
  if(process.env.ZIEL){ await p.evaluate(()=> document.getElementById('txtSterbedatum').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: process.env.ZIEL + '/sterbezeit.png' }); }
  await p.evaluate(()=>{ window.__D = Date; const D = Date; window.Date = class extends D { constructor(...a){ if(a.length) super(...a); else super(D.now() + 7 * 60000); } static now(){ return D.now(); } }; }); await jetzt(); const r2 = await w(); await p.evaluate(()=>{ window.Date = window.__D; });
  pr('nochmal „Jetzt“: die Sterbezeit zieht mit', r2[1] !== r[1] && r2[2] === r2[0] && r2[3] === r2[1], { r, r2 });
  await maske('ls'); await p.fill('#txtSterbedatum', '01.12.2026'); await p.fill('#txtTodeszeit', '03:15'); await jetzt(); r = await w();
  pr('selbst eingetragene Sterbezeit bleibt', r[2] === '01.12.2026' && r[3] === '03:15' && !!r[1], r);
  await maske('ls'); await p.fill('#txtTodeszeit', '03:15'); await jetzt(); r = await w();
  pr('auch wenn nur die Uhrzeit eingetragen war', r[3] === '03:15' && !r[2], r);
  await maske('ls'); await p.fill('#txtDatumExcel', '01.12.2026'); await p.fill('#txtZeitLS', '14:00'); await p.fill('#txtSterbedatum', '01.12.2026'); await p.fill('#txtTodeszeit', '15:00'); await p.evaluate(()=> document.getElementById('txtTodeszeit').dispatchEvent(new Event('blur'))); await p.waitForTimeout(400);
  pr('Tod nach der Leichenschau: Warnung bleibt', /vertauscht/.test(await p.evaluate(()=> document.getElementById('app').innerText)));
  await maske('pt'); await jetzt(); r = await w(); pr('Privatpatient unverändert', !!r[1] && r[2] === undefined, r);
  pr('keine Fehler', !p.fehler.length, p.fehler); await p.context().close();
};
