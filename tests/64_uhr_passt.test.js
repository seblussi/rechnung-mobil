// Wunsch 29.11.2026: die Uhrzeit in der Uhr beruehrt den Ring nicht -- auch mit breiterer Handy-Schrift
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  const messen = ()=> p.evaluate(()=>{ const z = document.getElementById('dsUhr'), ring = z && z.closest('.ds-ring'); if(!z) return null;
    const rr = ring.getBoundingClientRect(), zr = z.getBoundingClientRect(), innen = rr.width * 105 / 280;   // Innenkante des Rings (r 110, Strich 10)
    const cx = rr.left + rr.width / 2, cy = rr.top + rr.height / 2;
    const ecken = [[zr.left, zr.top + zr.height * .2], [zr.right, zr.top + zr.height * .2], [zr.left, zr.bottom - zr.height * .2], [zr.right, zr.bottom - zr.height * .2]];
    const weit = Math.max(...ecken.map(([x, y])=> Math.hypot(x - cx, y - cy)));
    return { breite: Math.round(zr.width), ring: Math.round(rr.width), weit: Math.round(weit), innen: Math.round(innen), fs: getComputedStyle(z).fontSize }; });
  for(const [b, breit] of [[412, false], [360, false], [412, true]]){
    await p.setViewportSize({ width: b, height: 915 });
    if(!breit) await oeffnen(p, basis), await appLaeuft(p);
    await p.evaluate((breit)=>{ const n = [...document.querySelectorAll('button')].find(x=> /Nein, danke/.test(x.textContent)); if(n) n.click();
      let st = document.getElementById('zzBreit'); if(breit && !st){ st = document.createElement('style'); st.id = 'zzBreit'; st.textContent = 'body .ds-live .ds-ring .ds-ring-zeit{font-family:"DejaVu Serif", serif; font-weight:400; font-size:88px;}'; document.head.appendChild(st); }
      ansichtStart(); }, breit);
    await p.waitForTimeout(1500);
    const m = await messen();
    pr('Uhrzeit innerhalb des Rings (' + b + ' px' + (breit ? ', breite, vergrößerte Schrift wie bei größerer Systemschrift' : '') + ')', !!m && m.weit < m.innen - 4, m);
  }
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
