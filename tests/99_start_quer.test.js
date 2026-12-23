// 23.12.2026: Startseiten „Zeitstrahl“ und „Karte“ mit eigenem Aufbau im Querformat
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }), Z = process.env.ZIEL; await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1500);
  const zu = ()=> p.evaluate(()=>{ LS.set('seitenhilfe', false); document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); });
  await zu();
  const zeig = async (b, h, l, nav)=>{ await p.setViewportSize({ width: b, height: h }); await p.evaluate(([l, nav])=>{ const e = ladeEinstellungen(); e.startLayout = l; speichereEinstellungen(e); localStorage.setItem('nav_quer_geraet', nav); navQuerAnwenden(); ansichtStart(); }, [l, nav]); await p.waitForTimeout(1200); await zu(); await p.waitForTimeout(300);
    if(Z) await p.screenshot({ path: Z + '/' + [l, b, nav].join('_') + '.png' });
    return p.evaluate(()=>{ const R = (q)=>{ const e = document.querySelector(q); return e ? e.getBoundingClientRect() : null; }, W = document.querySelector('.sl-quer'), nav = document.querySelector('.ds-nav').getBoundingClientRect(), r = R('.sl-quer'), trifft = (a, b)=> a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      const kn = [...document.querySelectorAll('.ds-nav .ds-nav-btn')].map(x=> x.getBoundingClientRect());
      return { mass: [Math.round(r ? r.top : -1), Math.round(r ? r.bottom : -1), innerHeight, document.documentElement.scrollWidth, innerWidth, Math.round(scrollY)].join(), da: !!W, passt: !!r && r.bottom <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth, frei: ['.sl-kacheln', '.sl-fuss', '.sk-karte', '.slq-achse'].every((q)=> !trifft(R(q), nav)), kacheln: !!R('#kLS') && R('#kLS').height > 40 && !trifft(R('#kGKV'), R('#dsDienstEnde')), rest: !trifft(R('.sl-rest'), R('#dsDienstEnde')), leiste: kn.every((k)=> k.top >= nav.top - 30 && k.bottom <= nav.bottom + 1), faelle: document.querySelectorAll('.sl-fall').length === standortKarteFaelle(designDienstInfo()).length, kopf: !document.body.classList.contains('sl-an') }; }); };
  for(const l of ['strahl', 'karte']) for(const [b, h, n] of [[844, 390, 'links'], [844, 390, 'unten'], [667, 375, 'rechts'], [1180, 820, 'links']]){ const r = await zeig(b, h, l, n); pr(l + ' ' + b + '×' + h + ' Leiste ' + n, Object.values(r).every(Boolean), r); }
  await p.evaluate(()=>{ const e = ladeEinstellungen(); e.startLayout = 'strahl'; speichereEinstellungen(e); ansichtStart(); }); await p.waitForTimeout(700);
  { const l = await zeig(844, 390, 'strahl', 'links'); const o = await p.evaluate(()=>{ const r = document.querySelector('.sl-rest'); r.textContent = 'Beginn in 12 h 59 min'; const a = r.getBoundingClientRect(), b = document.getElementById('dsDienstEnde').getBoundingClientRect(); return { frei: a.right <= b.left + 1, breit: document.documentElement.scrollWidth <= innerWidth, rechts: b.right <= innerWidth }; }); pr('lange Restzeit bricht um statt überzulaufen', l.da && o.frei && o.breit && o.rechts, o); await zeig(1180, 820, 'strahl', 'links'); }
  pr('Tablet: Karte über der Zeitachse', await p.evaluate(()=> !!document.querySelector('.slq-karte .mini-fenster')));
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(1200); await zu();
  pr('Drehen ins Hochformat: wieder senkrechter Zeitstrahl', await p.evaluate(()=> !!document.querySelector('.sl-strahl .sl-achse') && !document.querySelector('.sl-quer') && document.body.classList.contains('sl-an')));
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(1200); await zu();
  pr('Drehen ins Querformat: waagerechte Zeitachse', await p.evaluate(()=> !!document.querySelector('.sl-quer .slq-achse') && !document.body.classList.contains('sl-an')));
  await p.evaluate(()=> document.querySelector('.slq-fall').click()); await p.waitForTimeout(900);
  pr('Fall antippen öffnet ihn', await p.evaluate(()=> !document.querySelector('.sl-quer') || !!document.querySelector('.beta-overlay.aktiv')));
  pr('keine Fehler', p.fehler.length === 0, p.fehler); await p.context().close();
};
