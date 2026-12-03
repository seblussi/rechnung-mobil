// Wunsch 03.12.2026: „Aktualisieren“ (LS/PT und GKV) bleibt grau und gesperrt, solange nichts geaendert ist --
// auch nach Antippen oder einem Ereignis ohne neuen Wert; nach einer echten Aenderung farbig, nach dem Zuruecksetzen wieder grau
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
  for(const art of ['ls', 'pt']){
    const idx = await p.evaluate((art)=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click();
      const arr = ladeFaelle(art); let i = arr.findIndex(f=> f.rechnungsnummer || f.hochgeladen);
      if(i < 0){ const f = JSON.parse(JSON.stringify(arr[0])); f.rechnungsnummer = 'TEST-1'; arr.push(f); speichereFaelle(art, arr); i = arr.length - 1; }
      ansichtMaske(art, i); return i; }, art);
    await p.waitForTimeout(1200);
    const k = ()=> p.evaluate(()=>{ const b = document.getElementById('btnSpeichern'); return { text: b.textContent, aus: b.disabled, farbig: b.classList.contains('geaendert') }; });
    const a0 = await k();
    await p.evaluate(()=>{ const n = document.getElementById('txtName'); n.focus(); n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); n.blur(); });
    await p.waitForTimeout(200); const a1 = await k();
    const alt = await p.evaluate(()=>{ const n = document.getElementById('txtName'), alt = n.value; n.value = alt + 'x'; n.dispatchEvent(new Event('input', { bubbles: true })); return alt; });
    await p.waitForTimeout(200); const a2 = await k();
    await p.evaluate((alt)=>{ const n = document.getElementById('txtName'); n.value = alt; n.dispatchEvent(new Event('input', { bubbles: true })); }, alt);
    await p.waitForTimeout(200); const a3 = await k();
    pr(art.toUpperCase() + ': „Aktualisieren“ grau ohne Änderung, auch nach Antippen; farbig nach Änderung; wieder grau nach Zurücksetzen',
      a0.text === 'Aktualisieren' && a0.aus && a1.aus && !a2.aus && a2.farbig && a3.aus && !a3.farbig, { idx, a0, a1, a2, a3 });
  }
  // GKV: schon gespeicherter Fall
  const g = await p.evaluate(async ()=>{ const arr = gkvFaelleLaden(); const f = arr.find(x=> x.id); if(!f) return null; ansichtGkv(f.id); await new Promise(r=> setTimeout(r, 1200));
    const b = document.getElementById('gkvSpeichern'); const a0 = { text: b.textContent.trim(), aus: b.disabled };
    const n = document.getElementById('gkvName') || [...app.querySelectorAll('input[type=text]')][0]; const alt = n.value;
    n.focus(); n.dispatchEvent(new Event('input', { bubbles: true })); n.blur(); await new Promise(r=> setTimeout(r, 100)); const a1 = b.disabled;
    n.value = alt + 'x'; n.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r=> setTimeout(r, 100)); const a2 = b.disabled;
    n.value = alt; n.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r=> setTimeout(r, 100)); const a3 = b.disabled;
    return { a0, a1, a2, a3, feld: n.id }; });
  pr('GKV: „Aktualisieren“ gesperrt ohne Änderung, frei nach Änderung, wieder gesperrt nach Zurücksetzen', !!g && g.a0.text === 'Aktualisieren' && g.a0.aus && g.a1 && !g.a2 && g.a3, g);
  await p.context().close();
};
