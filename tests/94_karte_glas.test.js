// Bild: Kartenknoepfe im dunklen Design als Glas (Wunsch 11.12.2026, Variante D)
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  const r = await p.evaluate(async ()=>{
    document.body.classList.add('dunkel');
    const app = document.getElementById('app');
    app.innerHTML = '<div class="sk-karte" style="margin:12px">' + miniKarteHtml({ pois: [{ lat: 48.47, lon: 7.94, kl: 'start' }, { lat: 48.48, lon: 7.95, kl: 'tour', nr: 1 }], nfp: true, rahmen: true }, { gross: ()=>{} }) + '</div>';
    await new Promise((res)=> setTimeout(res, 2500));
    document.querySelectorAll('body > *').forEach((e)=>{ if(e !== app && !e.contains(app) && getComputedStyle(e).position === 'fixed') e.remove(); });
    // ohne Kacheln (offline) ein Kartenbild andeuten, damit die Transparenz sichtbar ist
    const f = document.querySelector('.mini-fenster'); f.style.background = 'radial-gradient(circle at 45% 55%, #3b3a1e 0 60px, #26402c 61px 110px, #1d3550 111px 170px, #23264a 171px)';
    const k = getComputedStyle(document.querySelector('.mini-pos'));
    return { bg: k.backgroundColor, rand: k.borderTopColor };
  });
  if(process.env.BILDER){ const el = await p.$('.sk-karte'); await el.screenshot({ path: process.env.BILDER + '/karte_glas.png' }); }
  pr('Kartenknöpfe dunkel: App-Design mit heller Umrandung', /rgba\(255, 255, 255, 0\.6\)/.test(r.rand) && !/rgba\(24, 28, 34/.test(r.bg), r);
  await p.context().close();
};
