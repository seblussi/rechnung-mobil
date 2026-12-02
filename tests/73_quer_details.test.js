// Fix 02.12.2026: Handy quer, Rechnungsverwaltung -- Details rechts kleben beim Scrollen oben und passen ganz ins Bild
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 1280, height: 800 });
  await oeffnen(p, basis); await appLaeuft(p); await p.setViewportSize({ width: 851, height: 393 }); await p.waitForTimeout(600);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); ansichtRechnungenGesamt(); });
  await p.waitForFunction(()=> document.querySelectorAll('.wisch-huelle .fall-zeile .inhalt').length > 10, null, { timeout: 15000 }).catch(()=>{});
  await p.evaluate(()=> document.querySelectorAll('.wisch-huelle .fall-zeile .inhalt')[2].click()); await p.waitForTimeout(800);
  const stand = ()=> p.evaluate(()=>{ const d = document.getElementById('gesamtDetail'), r = d.getBoundingClientRect(); return { oben: Math.round(r.top), unten: Math.round(r.bottom), h: innerHeight, scrollbar: d.scrollHeight > d.clientHeight ? getComputedStyle(d).overflowY : 'passt', inhalt: !!d.querySelector('.qd-knoepfe') }; });
  const a = await stand();
  await p.evaluate(()=> window.scrollTo(0, 1500)); await p.waitForTimeout(600);
  const b = await stand();
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/verwaltung_quer_details.png' });
  pr('Handy quer: Details bleiben beim Scrollen oben im Bild und passen ganz hinein (eigener Scrollbereich)', a.inhalt && b.oben >= 0 && b.oben <= 60 && b.unten <= b.h && (b.scrollbar === 'auto' || b.scrollbar === 'passt'), { a, b });
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
