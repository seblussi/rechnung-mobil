// Wunsch 02.12.2026: Dienste als Tabelle am PC fortlaufend (ohne Luecken durch Karten), eine mitlaufende Karte rechts
// mit +/-, Summen GKV/LS/PT rechtsbuendig
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 1440, height: 900 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); LS.set('seitenhilfe', false); LS.set('fb_zeitraum', 'jahr'); LS.set('fb_ansicht', 'b'); ansichtFahrtenbuch(); });
  await p.waitForFunction(()=> document.querySelectorAll('.fbx-tb-block[data-tbdi]').length > 2, null, { timeout: 15000 }).catch(()=>{});
  await p.waitForFunction(()=> document.querySelector('#fbxTabKarte .mini-zoom'), null, { timeout: 10000 }).catch(()=>{});
  const stand = ()=> p.evaluate(()=>{ const box = document.getElementById('fbxTabKarte'), r = box && box.getBoundingClientRect();
    const b = [...document.querySelectorAll('.fbx-tb-block[data-tbdi]')].slice(0, 4).map(x=> x.getBoundingClientRect());
    const luecke = b.slice(1).some((x, i)=> Math.abs(x.top - b[i].bottom) > 2);
    const sum = document.querySelector('.fbx-sum > span:last-child');
    return { proBlock: document.querySelectorAll('[data-tbkarte]').length, eine: !!box, oben: r ? Math.round(r.top) : null, luecke, an: (document.querySelector('.fbx-tb-block.karte-an') || {}).dataset ? +document.querySelector('.fbx-tb-block.karte-an').dataset.tbdi : -1,
      zoom: document.querySelectorAll('#fbxTabKarte .mini-zoom [data-mz]').length, summe: sum ? getComputedStyle(sum).textAlign : '' }; });
  const a = await stand();
  pr('PC-Tabelle fortlaufend: keine Karte je Dienst, keine Lücken zwischen den Diensten', a.proBlock === 0 && a.eine && !a.luecke, a);
  pr('Karte rechts hat Zoom-Knöpfe +/-; Summen rechtsbündig', a.zoom === 2 && a.summe === 'right', a);
  await p.evaluate(()=> window.scrollTo(0, 1600)); await p.waitForTimeout(1200);
  const b = await stand();
  pr('Karte läuft beim Blättern mit (bleibt oben im Bild) und zeigt den Dienst oben', b.oben !== null && b.oben >= 60 && b.oben < 160 && b.an > a.an, { a: { oben: a.oben, an: a.an }, b: { oben: b.oben, an: b.an } });
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/fb_tabelle_pc.png' });
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
