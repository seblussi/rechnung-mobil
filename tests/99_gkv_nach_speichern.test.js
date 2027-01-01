// Wunsch 28.12.2026: Speichern schließt den Fall sofort, zurück in die letzte Ansicht (vorher blieb er offen); die Sammelerfassung bleibt offen
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p); await p.evaluate(()=>{ demoDienstAn = 'aus'; LS.set('seitenhilfe', false); });   // ohne Beispielrechnungen des laufenden Dienstes und ohne Einfuehrung
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); LS.set('live_dienst', null);
    LS.set('gkv_faelle', gkvFaelleLaden().filter((x)=> !x.sammel).slice(-20));
    window.fahrtenbuchEintragen = async ()=> ({ zeile: 42, blatt: 'Dez' }); window.dienstZuordnungKlaeren = async ()=> ''; window.gkvLuftlinie = async ()=> ({ fehler: 'aus' }); msGraphStatus = 'angemeldet'; });
  const speichern = async (start, name)=>{
    await p.evaluate(start); await p.waitForTimeout(600);
    await p.evaluate((name)=>{ if(name){ const n = document.getElementById('gkvName'); n.value = name; n.oninput(); }
      const t = document.getElementById('gkvDatumText'); t.value = '07.12.2026'; const d = document.getElementById('gkvDatum'); d.value = '2026-12-07'; d.onchange(); const z = document.getElementById('gkvZeit'); z.value = '10:00'; z.onchange();
      if(!document.querySelector('#gkvListe .gkv-pos.an')) document.querySelector('#gkvListe .gkv-pos-haupt').click(); document.getElementById('gkvSpeichern').click(); }, name);
    await p.waitForTimeout(900);
    return p.evaluate(()=> ({ name: (document.getElementById('gkvName') || {}).value, knopf: (document.getElementById('gkvSpeichern') || {}).textContent, meldung: (document.getElementById('gkvMeldung') || {}).textContent, sammel: !!document.querySelector('.gkv-sammel-info'), faelle: gkvFaelleLaden().filter((x)=> x.name === 'Muster, Eva').length })); };
  // langsames OneDrive: Der Fall schliesst sich trotzdem sofort, eingetragen wird im Hintergrund
  await p.evaluate(()=>{ window.__auf = []; window.appDienstFuer = appDienstFuer = ()=> ({ datum: '2026-12-07', von: '07:00', bis: '19:00' }); window.fahrtenbuchEintragen = fahrtenbuchEintragen = async (f)=>{ window.__auf.push(f.name); await new Promise((ok)=> setTimeout(ok, 4000)); return { zeile: 42, blatt: 'Dez' }; }; ansichtFahrtenbuch(); });
  await p.waitForTimeout(600); const e = await speichern(()=>{ window.__weg = 0; fallHerkunft = ()=>{ window.__weg++; ansichtStart(); }; ansichtGkv(); }, 'Muster, Eva'); const weg = await p.evaluate(()=> ({ weg: window.__weg, status: gkvFaelleLaden().find((x)=> x.name === 'Muster, Eva').status, warte: !!document.querySelector('.beta-overlay.aktiv') }));
  pr('Einzelfall: Speichern schließt den Fall sofort und führt dorthin zurück, wo man herkam, ohne Wartefenster', weg.weg === 1 && !e.knopf && e.faelle === 1 && weg.status === 'offen' && !weg.warte, { e, weg });
  pr('… eingetragen wird danach im Hintergrund, genau einmal', await p.waitForFunction(()=> (gkvFaelleLaden().find((x)=> x.name === 'Muster, Eva') || {}).status === 'eingetragen', null, { timeout: 12000 }).then(()=> true, ()=> false) && await p.evaluate(()=> window.__auf.length === 1));
  await p.evaluate(()=>{ window.fahrtenbuchEintragen = fahrtenbuchEintragen = async ()=> ({ zeile: 42, blatt: 'Dez' }); });
  const s = await speichern(()=> ansichtGkv(null, { sammel: true }), '');
  pr('Sammelerfassung bleibt zum direkten Weitererfassen offen', s.sammel && s.knopf === 'Aktualisieren', s);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
