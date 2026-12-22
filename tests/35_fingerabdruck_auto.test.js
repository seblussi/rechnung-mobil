// Fingerabdruck / Face ID startet auf der Sperrseite von selbst (Wunsch 21.11.2026): kein Klick nötig.
// Nach Abbruch kein zweiter automatischer Versuch (keine Schleife), keine Fehlermeldung, Passwort geht weiter.
const { geraet, tresorEinrichten, entsperren, PASSWORT, SEITE } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { echt: true, passkey: true });
  await p.addInitScript(()=>{ window.__pkAufrufe = 0; const c = navigator.credentials, g = c.get.bind(c); c.get = (o)=>{ if(o && o.publicKey){ window.__pkAufrufe++; const h = document.querySelector('#tresorSeite .ts-hero'); window.__anim = h ? h.getAnimations({ subtree: true }).filter((a)=> a.playState !== 'finished').length : -1; window.__zeit = h ? Math.max(0, ...h.getAnimations({ subtree: true }).map((a)=> a.currentTime || 0)) : 0; } return g(o); }; });
  const laeuft = ()=> p.waitForFunction(()=> typeof Tresor !== 'undefined' && Tresor.offen() && typeof ansichtStart === 'function' && !document.getElementById('tsPw'), null, { timeout: 60000 });
  await p.goto(basis + SEITE); await tresorEinrichten(p); await laeuft();
  const ein = await p.evaluate(async (pw)=>{ const r = await Tresor.passkeyEinrichten(pw, 'Test'); return { r, n: (await Tresor.passkeys()).length }; }, PASSWORT);
  pr('Ausgangslage: Fingerabdruck eingerichtet', ein.n === 1, ein);

  await p.reload();
  let ok = await laeuft().then(()=> true, ()=> false);
  pr('Neu laden: Fingerabdruck startet von selbst, App entsperrt ohne Klick', ok && (await p.evaluate(()=> window.__pkAufrufe)) === 1);

  // Wunsch 22.12.2026: erst die Logo-Animation zu Ende, dann das Fenster für den Fingerabdruck
  const an = await p.evaluate(()=> ({ offen: window.__anim, ms: Math.round(window.__zeit) }));
  pr('Fingerabdruck-Abfrage erst nach dem Ende der Logo-Animation', an.offen === 0 && an.ms >= 1000, an);
  await p.emulateMedia({ reducedMotion: 'reduce' }); await p.reload(); ok = await laeuft().then(()=> true, ()=> false); pr('ohne Animationen (reduzierte Bewegung): startet ebenfalls', ok);
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  // Wunsch 06.12.2026: Rückkehr von Stripe -- der Browser meldet keinen Fokus und schickt kein focus-Ereignis
  await p.evaluate(()=>{ sessionStorage.setItem('__ohneFokus', '1'); });
  await p.addInitScript(()=>{ if(sessionStorage.getItem('__ohneFokus') !== '1') return; document.hasFocus = ()=> false; });
  await p.reload();
  ok = await laeuft().then(()=> true, ()=> false);
  pr('ohne Fokus (Rückkehr von Stripe): Fingerabdruck startet trotzdem nach kurzer Zeit, App entsperrt ohne Klick', ok);
  await p.evaluate(()=> sessionStorage.removeItem('__ohneFokus'));
  // Abbruch am Sensor
  await p.sensor.cdp.send('WebAuthn.setUserVerified', { authenticatorId: p.sensor.id, isUserVerified: false });
  await p.reload(); await p.waitForSelector('#tsPasskey', { timeout: 30000 }); await p.waitForTimeout(4000);
  const z = await p.evaluate(()=> ({ n: window.__pkAufrufe, offen: Tresor.offen(), fehler: document.getElementById('tsFehler').textContent, knopf: !document.getElementById('tsPasskey').disabled }));
  pr('Abbruch: genau ein automatischer Versuch, keine Fehlermeldung, Knopf bleibt bedienbar', z.n === 1 && !z.offen && !z.fehler && z.knopf, z);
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
