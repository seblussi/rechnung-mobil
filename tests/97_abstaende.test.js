// Startseite: Abstand Dienst-Knopf -> Karte wie zwischen den Kacheln LS/PT/GKV (Wunsch 11.12.2026)
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click(); ansichtStart(); });
  await p.waitForTimeout(800);
  const m = await p.evaluate(()=>{
    const r = (e)=> e && e.getBoundingClientRect();
    const k = [...document.querySelectorAll('#app .kachelreihe > .karte')].map(r).filter(x=> x && x.width > 60 && x.height > 30).sort((a, b)=> a.left - b.left);
    const d = document.getElementById('dsDienstStart') || document.getElementById('dsDienstEnde');
    const reihe = d && (d.closest('.ds-dienst-reihe') || d), oben = reihe && reihe.previousElementSibling;
    const karte = reihe && reihe.nextElementSibling;
    return { kacheln: k.slice(0, 3).map(x=> [Math.round(x.left), Math.round(x.right), Math.round(x.top), Math.round(x.bottom)]), oben: oben && Math.round(r(oben).bottom), dienst: reihe && [Math.round(r(reihe).top), Math.round(r(reihe).bottom)], karte: karte && Math.round(r(karte).top), klassen: document.body.className };
  });
  const gapK = m.kacheln.length > 1 ? m.kacheln[1][0] - m.kacheln[0][1] : null, gapDK = m.karte - m.dienst[1];
  pr('Abstand Dienst-Knopf → darunter (Karte bzw. Live-Ansicht) (' + gapDK + ') = Abstand zwischen den Kacheln (' + gapK + ')', gapK != null && Math.abs(gapDK - gapK) <= 1, m);
  pr('Abstand Kacheln → Dienst-Knopf (' + (m.dienst[0] - m.oben) + ') ebenfalls wie zwischen den Kacheln', Math.abs(m.dienst[0] - m.oben - gapK) <= 1, m);
  await p.context().close();
};
