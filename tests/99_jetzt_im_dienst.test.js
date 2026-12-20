// Wunsch 12.12.2026: im laufenden Dienst Datum/Uhrzeit vorausfuellen, sonst leer
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 390, height: 844 });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  const r = await p.evaluate(()=>{
    const z2 = (n)=> String(n).padStart(2, '0'), j = new Date(), iso = j.getFullYear() + '-' + z2(j.getMonth() + 1) + '-' + z2(j.getDate());
    const vonD = new Date(j.getTime() - 3600000), bisD = new Date(j.getTime() + 3600000), hm = (d)=> z2(d.getHours()) + ':' + z2(d.getMinutes());
    const ergebnis = {};
    LS.set('live_dienst', null);
    ansichtGkv(); ergebnis.gkvOhne = [document.getElementById('gkvDatum').value, document.getElementById('gkvZeit') ? document.getElementById('gkvZeit').value : '?'];
    try{ gkvEntwurf = null; }catch(_){}
    ansichtMaske('ls'); ergebnis.lsOhne = [document.getElementById('txtDatumExcel').value, document.getElementById('txtZeitLS').value];
    try{ maskenEntwuerfe.ls = null; maskenEntwuerfe.pt = null; }catch(_){}
    // kurz nach/vor Mitternacht nicht ueber den Tag hinaus (sonst schlug der Test zwischen 0 und 1 Uhr fehl)
    LS.set('live_dienst', { datum: iso, von: vonD.getDate() === j.getDate() ? hm(vonD) : '00:00', bis: bisD.getDate() === j.getDate() ? hm(bisD) : '23:59', art: 'fahrdienst' });
    ergebnis.imDienst = jetztImDienst();
    ansichtGkv(); ergebnis.gkvMit = [document.getElementById('gkvDatum').value, document.getElementById('gkvZeit') ? document.getElementById('gkvZeit').value : '?'];
    try{ gkvEntwurf = null; }catch(_){}
    ansichtMaske('pt'); ergebnis.ptMit = [document.getElementById('txtDatumExcel').value, document.getElementById('txtZeitLS').value];
    ergebnis.iso = iso; ergebnis.heute = heuteAlsText();
    LS.set('live_dienst', null);
    return ergebnis;
  });
  pr('Ohne laufenden Dienst: GKV und LS leer', !r.gkvOhne[0] && !r.lsOhne[0] && !r.lsOhne[1], r);
  pr('Im laufenden Dienst: GKV mit Datum und Uhrzeit von jetzt', r.imDienst && r.gkvMit[0] === r.iso && /^\d\d:\d\d$/.test(r.gkvMit[1]), r);
  pr('Im laufenden Dienst: PT mit Datum und Uhrzeit von jetzt', r.ptMit[0] === r.heute && /^\d\d:\d\d$/.test(r.ptMit[1]), r);
  // Knopf „Jetzt“
  await p.evaluate(()=>{ LS.set('live_dienst', null); try{ gkvEntwurf = null; }catch(_){} ansichtGkv(); });
  await p.waitForTimeout(500);
  await p.evaluate(()=>{ const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click(); document.querySelector('.dz-jetzt').click(); }); await p.waitForTimeout(300);
  const g = await p.evaluate(()=> ({ d: document.getElementById('gkvDatum').value, z: document.getElementById('gkvZeit').value, t: document.getElementById('gkvDatumText').value }));
  await p.evaluate(()=>{ const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click(); });
  if(require('fs').existsSync('/home/claude/bilder')) await p.screenshot({ path: '/home/claude/bilder/jetzt_gkv.png', clip: { x: 0, y: 0, width: 390, height: 430 } });
  await p.evaluate(()=>{ try{ maskenEntwuerfe.ls = null; }catch(_){} ansichtMaske('ls'); });
  await p.waitForTimeout(500);
  await p.evaluate(()=>{ const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click(); document.querySelector('.dz-jetzt').click(); }); await p.waitForTimeout(300);
  const l = await p.evaluate(()=> ({ d: document.getElementById('txtDatumExcel').value, z: document.getElementById('txtZeitLS').value, heute: heuteAlsText(), sterbe: !!document.querySelector('[data-d="txtSterbedatum"]') }));
  await p.evaluate(()=> document.getElementById('txtDatumExcel').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
  if(require('fs').existsSync('/home/claude/bilder')) await p.screenshot({ path: '/home/claude/bilder/jetzt_ls.png' });
  pr('„Jetzt“ bei GKV: Datum und Uhrzeit eingetragen', /^\d{4}-\d\d-\d\d$/.test(g.d) && /^\d\d:\d\d$/.test(g.z) && /^\d\d\.\d\d\.\d{4}$/.test(g.t), g);
  pr('„Jetzt“ bei LS: Datum und Uhrzeit eingetragen, kein Knopf beim Sterbezeitpunkt', l.d === l.heute && /^\d\d:\d\d$/.test(l.z) && !l.sterbe, l);
  await p.context().close();
};
