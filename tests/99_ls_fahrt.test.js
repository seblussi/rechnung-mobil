// Wunsch 26.12.2026: Der Assistent der Leichenschau fragt nach der Anfahrt. Im NEF entfällt das Wegegeld, auch wenn sich Uhrzeit oder Entfernung danach ändern.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }), Z = process.env.ZIEL; await p.setViewportSize({ width: 390, height: 844 }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1500);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); ansichtMaske('ls'); }); await p.waitForTimeout(800);
  const setzen = (w)=> p.evaluate((w)=>{ for(const [k, v] of Object.entries(w)){ const e = document.getElementById(k); if(!e) continue; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } }, w);
  const km = (v)=> p.evaluate((v)=>{ const e = document.getElementById('txtKm'); e.focus(); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.blur(); }, v);
  const stand = ()=> p.evaluate(()=>{ const s = document.querySelector('#lsAssi .ls-assi-summe'); return { posten: s.querySelector('span').textContent, summe: parseFloat(s.querySelector('b').textContent.replace(',', '.')), frage: !!document.querySelector('[data-lsa="fahrt"]'), an: (document.querySelector('[data-lsa="fahrt"][aria-pressed="true"]') || { dataset: {} }).dataset.w }; });
  await setzen({ txtDatum: '18.11.2026', txtDatumExcel: '18.11.2026', txtZeitLS: '23:10', txtKmLuftlinie: '', txtKmFahrstrecke: '' }); await p.waitForTimeout(500); const ohne = await stand();
  await km('8'); await p.waitForTimeout(500); const mit = await stand(); if(Z){ await p.evaluate(()=> document.querySelector('[data-lsa="fahrt"]').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200); await p.screenshot({ path: Z + '/ls_fahrt.png' }); }
  pr('Frage nach der Anfahrt erscheint, sobald Wegegeld greift; ohne Entfernung nicht', !ohne.frage && mit.frage && mit.an === 'selbst' && /Wegegeld/.test(mit.posten), { ohne, mit });
  await p.click('[data-lsa="fahrt"][data-w="nef"]'); await p.waitForTimeout(300); const nef = await stand(); pr('NEF: Wegegeld fällt weg, Summe sinkt genau darum', nef.an === 'nef' && !/Wegegeld/.test(nef.posten) && Math.abs(mit.summe - nef.summe - 15.34) < .005, { mit, nef }); if(Z) await p.screenshot({ path: Z + '/ls_fahrt_nef.png' });
  await setzen({ txtZeitLS: '12:00' }); await km('18'); await p.waitForTimeout(500); const spaeter = await stand(); pr('Andere Entfernung und Uhrzeit: bleibt ohne Wegegeld', spaeter.an === 'nef' && !/Wegegeld|Reise/.test(spaeter.posten), spaeter);
  await p.click('[data-lsa="z102"][data-w="nein"]'); await p.waitForTimeout(200);   // die Alpha-Demo wählt 102 vor
  await p.click('[data-lsa="art"][data-w="100"]'); await p.waitForTimeout(300); const art = await stand(); pr('Wechsel auf Nr. 100 behält die Antwort', art.an === 'nef' && Math.abs(art.summe - 110.51) < .005, art);
  await p.click('[data-lsa="fahrt"][data-w="selbst"]'); await p.waitForTimeout(300); const zurueck = await stand(); pr('Zurück auf eigene Anfahrt: Wegegeld zur neuen Entfernung', zurueck.an === 'selbst' && Math.abs(zurueck.summe - art.summe - 15.34) < .005, { art, zurueck });
  const txt = await p.evaluate(()=>{ const d = { faktoren: {}, begruendungen: {}, anzahl: {}, abgewaehlt: [...LS_WEG_ALLE], behalten: [] }; return LS_WEG_ALLE.length === 9 && d.abgewaehlt.every((z)=> istWegegeld(z)); }); pr('Alle Wegegeld-Ziffern und die Reiseentschädigung sind erfasst', txt);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler); await p.context().close();
};
