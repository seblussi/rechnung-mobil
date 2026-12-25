// Fingerabdruck / Face ID auf der Sperrseite: startet durch Antippen des Symbols (Wunsch 23.12.2026)
const { geraet, tresorEinrichten, entsperren, PASSWORT, SEITE } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { echt: true, passkey: true });
  await p.addInitScript(()=>{ window.__pkAufrufe = 0; const c = navigator.credentials, g = c.get.bind(c); c.get = (o)=>{ if(o && o.publicKey){ window.__pkAufrufe++; const h = document.querySelector('#tresorSeite .ts-hero'); window.__anim = h ? h.getAnimations({ subtree: true }).filter((a)=> a.playState !== 'finished').length : -1; window.__zeit = h ? Math.max(0, ...h.getAnimations({ subtree: true }).map((a)=> a.currentTime || 0)) : 0; } return g(o); }; });
  const laeuft = ()=> p.waitForFunction(()=> typeof Tresor !== 'undefined' && Tresor.offen() && typeof ansichtStart === 'function' && !document.getElementById('tsPw'), null, { timeout: 60000 });
  await p.goto(basis + SEITE); await tresorEinrichten(p); await laeuft();
  const ein = await p.evaluate(async (pw)=>{ const r = await Tresor.passkeyEinrichten(pw, 'Test'); return { r, n: (await Tresor.passkeys()).length }; }, PASSWORT);
  pr('Ausgangslage: Fingerabdruck eingerichtet', ein.n === 1, ein);

  // Wunsch 23.12.2026: startet nicht von selbst (dunkelte den Bildschirm ab), sondern durch Antippen des Symbols
  await p.setViewportSize({ width: 360, height: 712 });
  await p.reload(); await p.waitForSelector('#tsPasskey', { timeout: 30000 }); await p.waitForTimeout(4000);
  const z0 = await p.evaluate(()=>{ const b = document.getElementById('tsPasskey').getBoundingClientRect(), k = document.querySelector('.ts-finger-kreis').getBoundingClientRect(), f = document.getElementById('tsPw').getBoundingClientRect(); return { n: window.__pkAufrufe, offen: Tresor.offen(), kreis: Math.round(k.width), hoch: Math.round(b.height), mitte: Math.abs(b.left + b.width / 2 - innerWidth / 2) < 2, unter: b.top >= f.bottom, hoehe: Math.round((k.top + k.height / 2) / innerHeight * 100), pw: innerHeight, name: document.getElementById('tsPasskey').getAttribute('aria-label') }; });
  pr('Fingerabdruck startet nicht von selbst; Symbol groß, mittig und auf Höhe des Sensors unter dem Display', z0.n === 0 && !z0.offen && z0.kreis >= 72 && z0.hoch <= 147 && z0.mitte && z0.unter && z0.hoehe >= 76 && z0.hoehe <= 78 && /Fingerabdruck/.test(z0.name), z0);
  if(process.env.ZIEL){ await p.screenshot({ path: process.env.ZIEL + '/finger_hell.png' }); await p.evaluate(()=> document.documentElement.classList.add('frueh-dunkel')); await p.waitForTimeout(300); await p.screenshot({ path: process.env.ZIEL + '/finger_dunkel.png' }); }
  const zg = await p.evaluate(()=>{ const k = document.querySelector('.ts-finger-kreis').getBoundingClientRect(), t = document.querySelector('.ts-finger').lastElementChild.getBoundingClientRect(); return { mitte: +((k.top + k.height / 2) / innerHeight * 100).toFixed(2), abstand: Math.round(t.top - k.bottom), sichtbar: t.bottom <= innerHeight, fest: (()=>{ const s = document.getElementById('tresorSeite'); s.scrollTop = 200; const r = s.scrollTop === 0; s.scrollTop = 0; return r; })() }; });
  pr('Mitte bei 76,8 % (Galaxy S23), Schrift eine Zeile tiefer und noch im Bild', Math.abs(zg.mitte - 76.8) < .5 && zg.abstand >= 24 && zg.sichtbar && zg.fest, zg);
  // 25.12.2026: gedrückt halten und schieben; Loslassen entsperrt nicht, die Höhe bleibt nach dem Neuladen
  const ort = ()=> p.evaluate(()=>{ const k = document.querySelector('.ts-finger-kreis').getBoundingClientRect(); return { x: k.left + k.width / 2, y: k.top + k.height / 2, h: innerHeight }; }), o0 = await ort();
  await p.mouse.move(o0.x, o0.y); await p.mouse.down(); await p.waitForTimeout(800); await p.mouse.move(o0.x, o0.h * .86, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(300); const o1 = await ort(), offenO = await p.evaluate(()=> [Tresor.offen(), window.__pkAufrufe]);
  await p.reload(); await p.waitForSelector('#tsPasskey', { timeout: 30000 }); await p.waitForTimeout(1500); const o2 = await ort();
  pr('Symbol gedrückt halten und schieben: neue Höhe bleibt, entsperrt dabei nicht', Math.abs(o1.y / o1.h - .86) < .015 && Math.abs(o2.y - o1.y) < 3 && !offenO[0] && !offenO[1], { o0, o1, o2, offenO });
  await p.waitForTimeout(700); await p.evaluate(()=> document.getElementById('tsPasskey').click());
  let ok = await laeuft().then(()=> true, ()=> false);
  pr('Antippen entsperrt die App', ok && (await p.evaluate(()=> window.__pkAufrufe)) === 1);
  // Schalter „Beim Öffnen sofort nach dem Finger fragen“ (Wunsch 24.12.2026)
  await p.evaluate(()=> localStorage.setItem('finger_sofort', '1')); await p.reload(); ok = await laeuft().then(()=> true, ()=> false);
  pr('Schalter an: Fenster geht beim Öffnen von selbst auf', ok && (await p.evaluate(()=> window.__pkAufrufe)) === 1); await p.evaluate(()=> localStorage.removeItem('finger_sofort'));
  // Abbruch am Sensor
  await p.sensor.cdp.send('WebAuthn.setUserVerified', { authenticatorId: p.sensor.id, isUserVerified: false });
  await p.reload(); await p.waitForSelector('#tsPasskey', { timeout: 30000 }); await p.waitForTimeout(800); await p.evaluate(()=> document.getElementById('tsPasskey').click()); await p.waitForTimeout(3000);
  const z = await p.evaluate(()=> ({ n: window.__pkAufrufe, offen: Tresor.offen(), fehler: document.getElementById('tsFehler').textContent, knopf: !document.getElementById('tsPasskey').disabled }));
  pr('Abbruch: kein zweiter Versuch von selbst, keine Fehlermeldung, Symbol bleibt bedienbar', z.n === 1 && !z.offen && !z.fehler && z.knopf, z);
  await entsperren(p); ok = await laeuft().then(()=> true, ()=> false);
  pr('Nach Abbruch: Passwort entsperrt wie gewohnt', ok);
  // Wunsch 11.12.2026: „Microsoft-Anmeldung erneuern“ sichtbar -> Fingerabdruck startet NICHT von selbst
  await p.sensor.cdp.send('WebAuthn.setUserVerified', { authenticatorId: p.sensor.id, isUserVerified: true });
  await p.evaluate(()=>{ localStorage.setItem('ms_erneuerung', JSON.stringify({ am: Date.now() - 23.5 * 3600000, art: 'eigen', fehl: Date.now() - 3600000 })); window.__pkAufrufe = 0; });
  await p.reload(); await p.waitForSelector('#tsPasskey', { timeout: 30000 }); await p.waitForTimeout(3000);
  const m = await p.evaluate(()=> ({ n: window.__pkAufrufe, box: !!document.getElementById('tsMsVorher'), offen: Tresor.offen(), knopf: !document.getElementById('tsPasskey').disabled }));
  pr('Hinweis „Microsoft-Anmeldung erneuern“: Fingerabdruck startet nicht von selbst, Knopf bleibt', m.box && m.n === 0 && !m.offen && m.knopf, m);
  if(process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/sperre_ms_hinweis.png' });
  await p.click('#tsPasskey'); await p.waitForTimeout(1500);
  const kn = await p.evaluate(()=> window.__pkAufrufe);
  pr('… Antippen des Knopfs startet den Fingerabdruck', kn === 1, kn);
  await entsperren(p); await laeuft().catch(()=>{});
  await p.evaluate(()=> localStorage.removeItem('ms_erneuerung'));
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3));
  await p.context().close();
};
