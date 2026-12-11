// Wunsch 11.12.2026: Dokumentation „übersichtlich“ (Standard, wie Launch: Fotos + Notizen) oder „detailliert“ (Vitalwerte, EKG, Scores, Verlauf)
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); try{ betaOverlay.schliessen(); }catch(_){} const e = ladeEinstellungen(); delete e.dokuStil; speichereEinstellungen(e); dokuOeffnen({ id: 'DSTIL1', name: 'Muster, Max' }); });
  await p.waitForSelector('.doku-overlay', { timeout: 10000 });
  const a = await p.evaluate(()=> ({ titel: [...document.querySelectorAll('.doku-overlay h3')].map(h=> h.textContent), notizen: !!document.querySelector('.doku-overlay textarea[data-t="notizen"]') }));
  pr('Standard übersichtlich: Fotos und Notizen, keine Vitalwerte/EKG/Scores', a.titel.join() === 'Fotos,Notizen' && a.notizen, a);
  if(B) await p.screenshot({ path: B + '/doku_uebersichtlich.png' });
  await p.fill('.doku-overlay textarea[data-t="notizen"]', 'Angehörige vor Ort, Notfallschein fotografiert.');
  await p.evaluate(()=>{ document.querySelector('.doku-overlay .nfp-zu').click(); });
  await p.waitForTimeout(500);
  const g = await p.evaluate(()=> (dokuLaden('DSTIL1') || {}).notizen || '');
  pr('Notizen werden gespeichert', /Notfallschein/.test(g), g);
  await p.evaluate(()=>{ document.querySelectorAll('.doku-overlay').forEach(o=> o.remove()); document.body.classList.remove('nfp-offen'); const e = ladeEinstellungen(); e.dokuStil = 'detailliert'; speichereEinstellungen(e); dokuOeffnen({ id: 'DSTIL1', name: 'Muster, Max' }); });
  await p.waitForSelector('.doku-overlay #dokuScores', { timeout: 10000 });
  const b = await p.evaluate(()=> ({ titel: [...document.querySelectorAll('.doku-overlay h3')].map(h=> h.textContent) }));
  pr('Detailliert: Vitalwerte, EKG, Scores, Verlauf; vorhandene Notizen bleiben sichtbar', ['Notizen', 'Vitalwerte', 'EKG', 'Scores', 'Verlauf'].every(t=> b.titel.includes(t)), b);
  if(B) await p.screenshot({ path: B + '/doku_detailliert.png' });
  await p.evaluate(()=>{ document.querySelectorAll('.doku-overlay').forEach(o=> o.remove()); document.body.classList.remove('nfp-offen'); ansichtEinstellungen(); });
  await p.waitForTimeout(700);
  const st = await p.evaluate(()=>{ const r = document.querySelector('input[name="dokuStil"][value="detailliert"]'); if(!r) return null; const a = r.closest('.abschnitt'); const k = a && a.querySelector('.trennlinie'); if(k) k.click(); r.closest('.pos-stil-wahl').scrollIntoView({ block: 'center' }); return { an: r.checked }; });
  pr('Einstellung „Dokumentation“ mit beiden Optionen', !!st && st.an, st);
  if(B){ await p.waitForTimeout(400); await p.screenshot({ path: B + '/doku_einstellung.png' }); }
  pr('keine Seitenfehler', !p.fehler.length, p.fehler);
};
