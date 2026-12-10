// Wunsch 10.12.2026: „Letzte“ (vergangener Dienst) zeigt alle Fälle des Diensts aus dem Fahrtenbuch,
// auch die, die nicht (mehr) auf dem Gerät liegen; gleiche Fälle nicht doppelt.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  const r = await p.evaluate(async ()=>{
    LS.set('seitenhilfe', false); try{ betaOverlay.schliessen(); }catch(_){}
    // vergangenen Dienst (gestern 18–23 Uhr) mit einem lokalen GKV-Fall und drei weiteren nur im Fahrtenbuch
    const g = new Date(); g.setDate(g.getDate() - 1); g.setHours(18, 0, 0, 0); const b = new Date(g); b.setHours(23, 0, 0, 0);
    const lok = { id: 'lf1', name: 'Lokal, Lea', datum: liveIso(g), zeit: '19:00', positionen: [], euro: 30, status: 'eingetragen' };
    gkvFaelleSpeichern(gkvFaelleLaden().concat([lok]));
    const c = LS.get('fb_dienste_cache', null) || { dienste: [] };
    c.v = 2; c.am = Date.now();
    c.dienste = [{ von: g.getTime(), bis: b.getTime(), art: 'Fahrdienst', arzt: '', faelle: [
      { n: 'Lokal, Lea', a: 'gkv', e: 30, z: '19:00' }, { n: 'Buch, Bernd', a: 'gkv', e: 25.5, z: '20:15' },
      { n: 'Papier, Paul', a: 'pt', e: 80, z: '21:00' }, { n: 'Leise, Lotte', a: 'ls', e: 120, z: '22:30' } ] }].concat(c.dienste || []);
    LS.set('fb_dienste_cache', c);
    const z = dsDienstListe().find(x=> !x.aktuell && Math.abs(liveDienstFenster(x).von - g) < 60000);
    if(!z) return { fehler: 'Dienst nicht in der Liste' };
    dsDienstWahl = dsDienstSchluessel(z); ansichtLetzteDienste();
    await new Promise(r=> setTimeout(r, 800));
    const namen = [...document.querySelectorAll('.ds-dz-liste .ds-dz-name')].map(x=> x.textContent);
    const gkvBox = (document.querySelector('.z-gkv b') || {}).textContent || '';
    return { namen, gkvBox, gkvAnz: (document.querySelector('.z-gkv .z-anz') || {}).textContent };
  });
  pr('Letzte: Fälle aus dem Fahrtenbuch ergänzt, lokaler Fall nicht doppelt', !r.fehler && r.namen.join('|') === 'Lokal, Lea|Buch, Bernd|Papier, Paul|Leise, Lotte', r);
  pr('Letzte: GKV-Summe und Anzahl mit den Fahrtenbuch-Fällen', r.gkvBox === '55,50' && r.gkvAnz === '(2)', r);
  if(B){ await p.evaluate(()=> document.querySelector('.ds-dz-liste').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: B + '/letzte_alle_faelle.png' }); }
  pr('keine Seitenfehler', !p.fehler.length, p.fehler);
};
