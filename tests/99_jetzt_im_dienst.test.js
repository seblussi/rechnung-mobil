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
    LS.set('live_dienst', { datum: iso, von: hm(vonD), bis: hm(bisD), art: 'fahrdienst' });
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
  await p.context().close();
};
