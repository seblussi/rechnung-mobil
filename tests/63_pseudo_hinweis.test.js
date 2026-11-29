// Wunsch 29.11.2026: Erinnerung „Pseudo-Fall 99999 vergessen?“ gross ueber der Dienst-Uhr statt unter der Karte,
// dazu die Anzahl am Start-Symbol der Leiste (auch auf anderen Seiten sichtbar).
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1200);
  await p.evaluate(()=>{ const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click();
    const T = 3600000; LS.set('pseudo_ignoriert', []);
    LS.set('pseudo_pruefung', { am: Date.now(), offen: [{ key: 'a', datumText: '28.11.2026', zeit: '8-16', arzt: 'Dr. Uwe Umsicht', von: Date.now() - 30 * T }, { key: 'b', datumText: '27.11.2026', zeit: '18-23', arzt: '', von: Date.now() - 54 * T }] });
    ansichtStart(); window.scrollTo(0, 0); });
  await p.waitForTimeout(1500);
  const r = await p.evaluate(()=>{ const h = document.getElementById('pseudoHinweis'), live = document.querySelector('#app .ds-live'), pk = document.querySelector('#dsGlobalNav [data-nav="start"] .nav-punkt');
    return { voll: !!h.querySelector('.pseudo-zeile') && h.querySelectorAll('.pseudo-zeile').length === 2, vorUhr: !!live && !!(h.compareDocumentPosition(live) & Node.DOCUMENT_POSITION_FOLLOWING), punkt: pk && pk.textContent, sichtbar: h.getBoundingClientRect().top < window.innerHeight }; });
  pr('Hinweis groß über der Dienst-Uhr (nicht mehr unter der Karte), im sichtbaren Bereich', r.voll && r.vorUhr && r.sichtbar, r);
  pr('Anzahl am Start-Symbol der Leiste', r.punkt === '2', r);
  const k = await p.evaluate(()=>{ const b = document.querySelector('[data-pseudo-ok]'), x = document.querySelector('[data-pseudo-weg]'), br = b.getBoundingClientRect(), t = b.querySelector('span').getBoundingClientRect(), h = b.querySelector('svg').getBoundingClientRect(), xr = x.getBoundingClientRect();
    const mitte = (r)=> r.top + r.height / 2; return { b: mitte(br), t: mitte(t), h: mitte(h), x: mitte(xr), links: t.left - br.left, rechts: br.right - h.right, xw: xr.width, xh: xr.height }; });
  pr('„In KV angelegt ✓“ sauber zentriert (Text, Haken und × auf einer Mittellinie)', Math.abs(k.b - k.t) < 1.5 && Math.abs(k.b - k.h) < 1.5 && Math.abs(k.b - k.x) < 1.5 && Math.abs(k.links - k.rechts) < 2 && Math.abs(k.xw - k.xh) < 1, k);
  if(process.env.BILD) await p.screenshot({ path: process.env.BILD });
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('#dsGlobalNav [data-nav]')].find(x=> x.dataset.nav === 'verwaltung'); b && b.click(); });
  await p.waitForTimeout(1200);
  const anders = await p.evaluate(()=> (document.querySelector('#dsGlobalNav [data-nav="start"] .nav-punkt') || {}).textContent);
  pr('Auf anderen Seiten: Zahl am Start-Symbol bleibt', anders === '2', anders);
  await p.evaluate(()=> ansichtStart()); await p.waitForTimeout(1200);
  await p.evaluate(()=> document.querySelector('[data-pseudo-weg="b"]').click()); await p.waitForTimeout(800);
  const nach = await p.evaluate(()=> ({ punkt: (document.querySelector('#dsGlobalNav [data-nav="start"] .nav-punkt') || {}).textContent, zeilen: document.querySelectorAll('#pseudoHinweis .pseudo-zeile').length }));
  pr('× bei einem Dienst: Hinweis und Zahl gehen auf 1', nach.punkt === '1' && nach.zeilen === 1, nach);
  await p.evaluate(()=>{ LS.set('pseudo_pruefung', { am: Date.now(), offen: [] }); ansichtStart(); }); await p.waitForTimeout(1200);
  const leer = await p.evaluate(()=> ({ punkt: !!document.querySelector('.nav-punkt'), text: document.getElementById('pseudoHinweis').textContent }));
  pr('Nichts offen: kein Hinweis, keine Zahl', !leer.punkt && !leer.text, leer);
  // Wunsch 29.11.2026: Fenster im Vordergrund -> Hintergrund weichgezeichnet
  const bf = await p.evaluate(async ()=>{ betaOverlay.meldung('Test'); await new Promise(r=> setTimeout(r, 300)); const o = document.querySelector('.beta-overlay.aktiv'); const v = o ? getComputedStyle(o).backdropFilter : ''; betaOverlay.schliessen(); return v; });
  pr('Fenster im Vordergrund: Hintergrund weichgezeichnet', /blur\(/.test(bf), bf);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
