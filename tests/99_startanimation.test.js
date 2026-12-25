// Startanimation auf der Sperrseite (Wunsch 25.12.2026): Blatt -> Umschlag -> Siegel -> fliegt weg, danach Symbol, Name und Satz
const { geraet, PASSWORT } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { echt: true }); await p.setViewportSize({ width: 360, height: 712 });
  const bereit = ()=> p.waitForFunction(()=> typeof Tresor !== 'undefined' && typeof Krypto !== 'undefined' && !!document.querySelector('#tresorSeite .ts-hero > svg.ts-brief'), null, { timeout: 30000 });
  // Zustand der Zeichnung: Name sichtbar?, Umschlag sichtbar?, wie weit rechts, Mitte des Symbols im Kopf
  const stand = ()=> p.evaluate(()=>{ const h = document.querySelector('#tresorSeite .ts-hero'), s = h.querySelector('svg.ts-brief'), g = [...s.children].filter((x)=> x.tagName === 'g'), hb = h.getBoundingClientRect(), k = g[0].getBoundingClientRect(), u = g[1].getBoundingClientRect();
    return { n: h.querySelectorAll('svg.ts-brief').length, name: +h.querySelector('.ts-marke').style.opacity, satz: +h.querySelector('.ts-claim').style.opacity, umschlag: g[1].getAttribute('visibility') === 'visible' && u.left < hb.right && u.top < hb.bottom, rechts: Math.round(u.left - hb.left), mitte: Math.round(k.left + k.width / 2 - hb.left - hb.width / 2), oben: Math.round(k.top - hb.top), gross: Math.round(k.width), abstand: Math.round(h.querySelector('.ts-marke').getBoundingClientRect().top - k.bottom), hoch: Math.round(hb.height) }; });
  const ende = ()=> p.waitForFunction(()=>{ const c = document.querySelector('#tresorSeite .ts-claim'); return c && c.style.opacity === '1'; }, null, { timeout: 20000 });
  await p.goto(basis + 'Rechnungserfassung_Mobil.html'); await bereit();
  await ende(); await p.waitForTimeout(700); const gross = await stand();
  pr('Willkommen: Schlussbild mit Symbol, Name und Satz', gross.name === 1 && gross.satz === 1 && !gross.umschlag && Math.abs(gross.mitte) <= 1 && gross.oben > 10 && gross.abstand > 5, gross);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/start_willkommen.png' });
  await p.evaluate(async (pw)=>{ await Tresor.einrichten(pw); return true; }, PASSWORT);
  await p.addInitScript(()=>{ window.__sah = { umschlag: 0, weg: 0, nameZuFrueh: 0 }; const f = ()=>{ const s = document.querySelector('#tresorSeite .ts-hero-klein > svg.ts-brief'); if(s){ const g = [...s.children].filter((x)=> x.tagName === 'g')[1], n = +document.querySelector('#tresorSeite .ts-marke').style.opacity; if(g.getAttribute('visibility') === 'visible'){ window.__sah.umschlag++; if(n > 0) window.__sah.nameZuFrueh++; const m = /translate\(([-\d.]+)/.exec(g.getAttribute('transform')); if(m && +m[1] > 100) window.__sah.weg++; } } requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await p.reload(); await bereit(); const t0 = Date.now();
  if(process.env.ZIEL) for(let i = 1; i <= 12; i++){ await p.waitForTimeout(Math.max(0, t0 + i * 400 - Date.now())); await p.screenshot({ path: process.env.ZIEL + '/start_' + String(i).padStart(2, '0') + '.png', clip: { x: 0, y: 0, width: 360, height: 270 } }); }
  await ende(); await p.waitForTimeout(700); const klein = await stand(), sah = await p.evaluate(()=> window.__sah);
  pr('Sperrseite: Umschlag erscheint, fliegt nach rechts weg, der Name kommt erst danach', sah.umschlag > 3 && sah.weg > 0 && sah.nameZuFrueh === 0, sah);
  pr('Sperrseite: Schlussbild wie das App-Symbol, mittig, Name darunter', klein.name === 1 && klein.satz === 1 && !klein.umschlag && Math.abs(klein.mitte) <= 1 && klein.gross >= 72 && klein.gross <= 80 && klein.abstand > 3 && klein.abstand < 16, klein);
  // hält nichts auf: Passwort geht schon, während der Umschlag noch da ist; Animation läuft nur einmal je Start
  await p.reload(); await p.waitForSelector('#tsPw', { timeout: 30000 }); await p.fill('#tsPw', '1234'); const frueh = await p.evaluate(()=>{ const n = +document.querySelector('#tresorSeite .ts-marke').style.opacity; document.getElementById('tsCodeWeg').click(); return n; });
  const zur = await p.evaluate(()=>{ const z = [...document.querySelectorAll('#tresorSeite button')].find((b)=> /Zurück/.test(b.textContent)); if(z) z.click(); return !!z; }); await p.waitForSelector('#tsPw', { timeout: 10000 });
  const zweit = await stand(); pr('Bedienbar während der Animation; beim Zurückkehren steht gleich das Schlussbild', frueh < 1 && zur && zweit.name === 1 && !zweit.umschlag, { frueh, zur, zweit });
  // weniger Bewegung
  await p.emulateMedia({ reducedMotion: 'reduce' }); await p.reload(); await bereit(); const ruhig = await stand();
  pr('„Weniger Bewegung“ am Gerät: sofort das Schlussbild', ruhig.name === 1 && ruhig.satz === 1 && !ruhig.umschlag, ruhig);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3)); await p.context().close();
};
