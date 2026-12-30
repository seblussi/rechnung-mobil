// 30.12.2026: „Profil bearbeiten“ -- Abbrechen, Löschen, Speichern in einer Reihe und ohne Scrollen ganz sichtbar
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(800);
  await p.evaluate(async ()=>{ LS.set('seitenhilfe', false); document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); await betaProfilSpeichern('pt', { id: 'EIG', name: 'Eigenes Profil', vorauswahl: ['1', '5'], ausgeblendet: [], details: {} }); });
  for(const [w, h] of [[412, 915], [360, 640], [320, 568]]){
    await p.setViewportSize({ width: w, height: h }); await p.evaluate(()=>{ window._b = betaProfilBearbeiten('pt', 'EIG'); }); await p.waitForTimeout(400);
    const mess = ()=> p.evaluate(()=>{ const k = document.querySelector('.beta-overlay.aktiv .beta-overlay-karte'), r = k.getBoundingClientRect(), b = [...k.querySelectorAll('.beta-overlay-knoepfe button')], q = b.map((x)=> x.getBoundingClientRect());
      return { t: b.map((x)=> x.textContent).join(), reihe: new Set(q.map((x)=> Math.round(x.top))).size === 1, drin: q.every((x)=> x.bottom <= r.bottom + 1 && x.left >= r.left && x.right <= r.right), text: b.every((x)=> x.scrollWidth <= x.clientWidth + 1), oben: q.every((x, i)=>{ const e = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return e === b[i] || b[i].contains(e); }), quer: k.scrollWidth <= k.clientWidth }; });
    const a = await mess(); if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/profil_knoepfe_' + w + '.png' });
    await p.evaluate(()=>{ const k = document.querySelector('.beta-overlay.aktiv .beta-overlay-karte'); k.scrollTop = k.scrollHeight; }); await p.waitForTimeout(150); const e = await mess();
    const eig = await p.evaluate(()=>{ const x = document.querySelector('.beta-overlay.aktiv .profil-eigene').getBoundingClientRect(), k = document.querySelector('.beta-overlay.aktiv .beta-overlay-knoepfe').getBoundingClientRect(); return x.bottom <= k.top + 1; });
    pr('Profil bearbeiten ' + w + '×' + h + ': alle drei Knöpfe in einer Reihe und sofort sichtbar', a.t === 'Abbrechen,Löschen,Speichern' && [a, e].every((x)=> x.reihe && x.drin && x.text && x.oben && x.quer) && eig, { a, e, eig });
    await p.click('.beta-overlay.aktiv .beta-overlay-knoepfe button:first-child'); await p.waitForTimeout(250);
  }
  pr('keine Skriptfehler', !p.fehler.length, p.fehler); await p.context().close();
};
