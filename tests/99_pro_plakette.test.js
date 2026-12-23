// Wunsch 23.12.2026: PRO mit Zähler zweizeilig, verdeckt die Sprechblase (Meldestelle) nicht
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); window.__st = 'pro'; proStufe = ()=> window.__st; LS.set('pro_stand', { testBis: new Date(Date.now() + 29.5 * 864e5).toISOString() }); });
  for(const [b, h] of [[360, 740], [390, 844], [844, 390]]) for(const [st, tage] of [['test', 29.5], ['test', 0.5], ['pro', 0], ['basis', 0]]){
    await p.setViewportSize({ width: b, height: h });
    await p.evaluate(([st, t])=>{ window.__st = st; LS.set('pro_stand', { testBis: new Date(Date.now() + t * 864e5).toISOString() }); document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); ansichtStart(); proPlaketteZeigen(); }, [st, tage]); await p.waitForTimeout(350);
    const z = await p.evaluate(()=>{ const r = (e)=> e.getBoundingClientRect(), pk = document.getElementById('proPlakette'), a = r(pk), m = r(document.querySelector('#btnMelden svg')), t = r(document.getElementById('titel')), h = r(document.querySelector('header')); return { text: pk.innerText, pk: [a.left, a.right].map(Math.round), m: [m.left, m.right].map(Math.round), t: Math.round(t.left), mitte: Math.round((t.left + t.right) / 2 - (h.left + h.right) / 2), hoch: a.top >= h.top && a.bottom <= h.bottom }; });
    pr(b + ' px, ' + st + (tage ? ' ' + tage : '') + ': Plakette, Sprechblase und Titel überdecken sich nicht', z.pk[1] <= z.m[0] && z.m[1] <= z.t + 1 && z.hoch, z);
    if(st === 'test') pr(b + ' px: Zähler in der zweiten Zeile', /^PRO\s*\n\s*(30 Tage|1 Tag)$/.test(z.text), z.text);
    if(process.env.ZIEL && h > 400) await p.screenshot({ path: process.env.ZIEL + '/pk_' + b + '_' + st + (tage < 1 && tage ? '1' : '') + '.png', clip: { x: 0, y: 0, width: b, height: 110 } });
  }
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3)); await p.context().close();
};
