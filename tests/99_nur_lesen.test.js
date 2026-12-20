// Wunsch 20.12.2026: Freischaltcode abgelaufen/entzogen -> Nur-Lesen-Modus (Banner, keine neuen Fälle), Route-Knopf bei Pro
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 400, height: 850 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); });
  await p.evaluate(()=> nurLesenSetzen(true)); await p.waitForTimeout(400);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/nur_lesen_hinweis.png' });
  const r1 = await p.evaluate(()=>{ const b = document.getElementById('nurLesenBanner'); return { banner: !!b, text: b ? b.textContent : '', overlay: !!document.querySelector('.beta-overlay.aktiv') }; });
  pr('Nur-Lesen: Hinweis-Box und roter Balken mit „abgelaufen oder entzogen“ und Support', r1.banner && r1.overlay && /abgelaufen oder wurde entzogen/.test(r1.text) && /Support/.test(r1.text), r1);
  await p.evaluate(()=>{ betaOverlay.schliessen(); document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); ansichtStart(); }); await p.waitForTimeout(500);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/nur_lesen_start.png' });
  const vor = await p.evaluate(()=> app.innerHTML.length);
  await p.evaluate(()=>{ ansichtMaske('ls'); }); await p.waitForTimeout(400);
  const r2 = await p.evaluate(()=> ({ maske: !!document.getElementById('txtDatumExcel'), overlay: !!document.querySelector('.beta-overlay.aktiv') }));
  pr('Nur-Lesen: neuer LS-Fall wird nicht geöffnet, Hinweis statt Maske', !r2.maske && r2.overlay, r2);
  await p.evaluate(()=>{ betaOverlay.schliessen(); document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); ansichtGkv(); }); await p.waitForTimeout(400);
  pr('Nur-Lesen: GKV-Erfassung gesperrt', await p.evaluate(()=> !document.getElementById('gkvDatum')));
  await p.evaluate(()=>{ betaOverlay.schliessen(); document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); nurLesenSetzen(false); ansichtMaske('ls'); }); await p.waitForTimeout(500);
  pr('Wieder freigegeben: Balken weg, Maske öffnet', await p.evaluate(()=> !document.getElementById('nurLesenBanner') && !!document.getElementById('txtDatumExcel')));
  // Route-Knopf über der Karte nur bei Pro
  const rk = await p.evaluate(()=>{ const el = document.createElement('div'); document.body.appendChild(el); const s = { lat: 48.47, lon: 7.94 }, z = { lat: 48.5, lon: 7.95 };
    routeKnopfAnbieten(el, s, z, 'Ziel'); const da = !!el.querySelector('.route-knopf'); el.remove(); return { pro: istPro(), da }; });
  pr('Route-Knopf über der Karte genau bei Pro', rk.da === rk.pro, rk);
  await p.context().close();
};
