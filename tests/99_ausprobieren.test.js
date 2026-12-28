// Wunsch 28.12.2026: Alpha-Tester schalten Konto-Seite und Basis-Version selbst ein; eine Vorgabe für alle geht vor
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(600);
  const auf = (g)=> p.evaluate((g)=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); LS.set('global_schalter', g); LS.set('seitenhilfe', false); ansichtEinstellungen('konto'); }, g).then(()=> p.waitForTimeout(700));
  await p.evaluate(()=>{ LS.set('konto_vorschau', false); LS.set('basis_test', false); }); await auf({}); if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/ausprobieren.png' });
  const vor = await p.evaluate(()=> ({ k: kontoAn(), sicht: ['chkKontoVorschau', 'chkBasisTest'].every((i)=>{ const e = document.getElementById(i); return e && e.offsetParent !== null && !e.disabled && !e.checked; }), breit: document.documentElement.scrollWidth <= innerWidth }));
  pr('Beide Schalter stehen in Einstellungen › Konto & Abo, ohne Schlüssel und anfangs aus', vor.sicht && !vor.k && vor.breit, vor);
  await p.click('#chkKontoVorschau'); await p.waitForTimeout(700); const an = await p.evaluate(()=> ({ k: kontoAn(), nav: !!document.querySelector('#dsGlobalNav [data-nav="konto"]'), hier: !!document.getElementById('chkKontoVorschau') && document.getElementById('chkKontoVorschau').checked }));
  pr('Konto-Seite an: „Konto“ in der Leiste, man bleibt in den Einstellungen', an.k && an.nav && an.hier, an); await p.click('#chkKontoVorschau'); await p.waitForTimeout(500); pr('… und wieder aus', await p.evaluate(()=> !kontoAn() && !document.querySelector('#dsGlobalNav [data-nav="konto"]')));
  await p.click('#chkBasisTest'); const b1 = await p.evaluate(()=> proStufe()); await p.click('#chkBasisTest'); const b2 = await p.evaluate(()=> proStufe()); pr('Basis-Version an und wieder aus', b1 === 'basis' && b2 !== 'basis', { b1, b2 });
  await auf({ kontoVorschau: false }); const f = await p.evaluate(()=> ({ d: document.getElementById('chkKontoVorschau').disabled, t: document.getElementById('chkKontoVorschau').closest('.einstellung-zeile').textContent, b: !document.getElementById('chkBasisTest').disabled })); pr('Für alle ausgeschaltet: Schalter gesperrt, mit Grund; Basis bleibt wählbar', f.d && /für alle ausgeschaltet/.test(f.t) && f.b, f);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3)); await p.context().close();
};
