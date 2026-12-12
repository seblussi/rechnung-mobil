// Fehler 12.12.2026: schneller Wechsel weg vom Konto -- die verspaetete Konto-Seite darf die neue Seite nicht ueberschreiben;
// Ladekreis hinter der Zahl ohne Springen
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 390, height: 844 });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click(); });
  // Konto-Anfrage kuenstlich verzoegern
  await p.evaluate(()=>{ window.__kaOrig = kontoAnfrage; kontoAnfrage = (...a)=> new Promise((res, rej)=> setTimeout(()=> window.__kaOrig(...a).then(res, rej), 1500));
    window.__kspOrig = kontoServerPruefen; kontoServerPruefen = ()=> new Promise((res)=> setTimeout(()=> res(true), 1500)); });
  await p.evaluate(()=>{ ansichtKonto(); setTimeout(()=> ansichtStart(), 200); });
  await p.waitForTimeout(4000);
  const r = await p.evaluate(()=> ({ titel: document.getElementById('titel') ? document.getElementById('titel').textContent : '', konto: !!document.querySelector('#app .kt-gut'), frisch: document.getElementById('app').classList.contains('kt-frisch') }));
  pr('Schneller Wechsel: Startseite bleibt, keine Konto-Seite darüber', !r.konto && !r.frisch, r);
  // Ladekreis: Zahl bleibt an ihrem Platz
  const z = await p.evaluate(async ()=>{ kontoAnfrage = window.__kaOrig; kontoServerPruefen = window.__kspOrig;
    const app = document.getElementById('app'); setzeTitel('Konto', ()=> ansichtStart());
    app.innerHTML = '<div class="kt-k kt-gut"><div class="kt-t">Guthaben für Briefversand</div><div class="kt-gross">59,70 €</div><small>x</small></div>';
    const g = app.querySelector('.kt-gross'), t = app.querySelector('.kt-t'); const vor = [g.getBoundingClientRect().top, g.getBoundingClientRect().left, t.getBoundingClientRect().height];
    app.classList.add('kt-frisch'); await new Promise(r=> setTimeout(r, 100));
    const nach = [g.getBoundingClientRect().top, g.getBoundingClientRect().left, t.getBoundingClientRect().height];
    const kreis = getComputedStyle(g, '::after').content;
    return { vor, nach, kreis }; });
  if(require('fs').existsSync('/home/claude/bilder')) await p.screenshot({ path: '/home/claude/bilder/konto_ladekreis.png', clip: { x: 0, y: 0, width: 390, height: 260 } });
  pr('Ladekreis hinter der Zahl, nichts springt', z.kreis !== 'none' && JSON.stringify(z.vor) === JSON.stringify(z.nach), z);
  await p.context().close();
};
