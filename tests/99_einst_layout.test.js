// 21.12.2026: Einstellungs-Seiten ohne Leerzeile oben, Export als Listenzeilen, keine Stil-Chips mehr bei Karten
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 815 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); });
  await p.evaluate(()=> ansichtEinstellungen('karten')); await p.waitForTimeout(800);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/einst_karten.png' });
  const k = await p.evaluate(()=>{ const s = document.querySelector('.e2-seite[data-kat="karten"]'), kt = s && s.querySelector('.e2-karte'), z = kt && kt.querySelector('.einstellung-zeile'); return { chips: !!document.getElementById('vkStile'), luft: z && kt ? Math.round(z.getBoundingClientRect().top - kt.getBoundingClientRect().top) : -1 }; });
  pr('Karten: keine Stil-Chips, keine Leerzeile oben in der Karte', !k.chips && k.luft >= 0 && k.luft <= 16, k);
  await p.evaluate(()=> ansichtEinstellungen('export')); await p.waitForTimeout(800);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/einst_export.png' });
  const e = await p.evaluate(()=>{ const b = document.getElementById('btnEinstOeffneUebersicht'); const t = b.querySelector('.btn-titel'); return { h: Math.round(b.getBoundingClientRect().height), links: Math.round(t.getBoundingClientRect().left - b.getBoundingClientRect().left) }; });
  pr('Export: Zeilen linksbündig und einzeilig', e.h <= 56 && e.links <= 8, e);
  await p.context().close();
};
