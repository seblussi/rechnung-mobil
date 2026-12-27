// Wunsch 27.12.2026: nach dem Speichern bleibt der Einzelfall offen (kein leeres neues Formular), nur die Sammelerfassung geht direkt weiter
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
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
  const e = await speichern(()=> ansichtGkv(), 'Muster, Eva');
  if(process.env.ZIEL){ await p.evaluate(()=> document.getElementById('gkvMeldung').scrollIntoView({ block: 'center' })); await p.screenshot({ path: process.env.ZIEL + '/gkv_nach_speichern.png' }); }
  pr('Einzelfall: nach dem Speichern bleibt der Patient offen („Aktualisieren“, mit Meldung), kein leeres Formular', e.name === 'Muster, Eva' && e.knopf === 'Aktualisieren' && !!e.meldung && e.faelle === 1, e);
  await p.waitForTimeout(600); pr('Knopf ist gesperrt, bis sich etwas ändert (kein doppelter Fall)', await p.evaluate(()=> document.getElementById('gkvSpeichern').disabled));
  const v = await p.evaluate(async ()=>{ let ziel = ''; fallHerkunft = ()=>{ ziel = 'herkunft'; }; ansichtGkv(gkvFaelleLaden().slice(-1)[0].id); await new Promise((ok)=> setTimeout(ok, 700)); const z = document.getElementById('gkvZeit'); z.value = '11:00'; z.onchange(); const n = document.getElementById('gkvName'); n.value = 'Muster, Eva B'; n.oninput(); n.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((ok)=> setTimeout(ok, 700));
    document.getElementById('gkvSpeichern').click(); await new Promise((ok)=> setTimeout(ok, 900)); aktuellerZurueckHandler(); return ziel; });
  pr('Zurück führt auch nach dem Speichern dorthin, wo man herkam', v === 'herkunft', v);
  const s = await speichern(()=> ansichtGkv(null, { sammel: true }), '');
  pr('Sammelerfassung bleibt zum direkten Weitererfassen offen', s.sammel && s.knopf === 'Aktualisieren', s);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
