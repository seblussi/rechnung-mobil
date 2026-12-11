// Wunsch 11.12.2026: Konto-Seite lädt schneller und zeigt beim Laden ein Grundgerüst (wie Banking-Apps);
// beim zweiten Öffnen sofort der letzte Stand, der frische ersetzt ihn.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{
    LS.set('seitenhilfe', false); try{ betaOverlay.schliessen(); }catch(_){}
    LS.set('konto_server', true); LS.set('konto_stand_kopie', null);
    window.kontoAn = ()=> true; window.kontoServerAn = ()=> true; window.kontoServerPruefen = async ()=> true;
    window.__anfragen = 0; window.__guthaben = 2350;
    window.kontoAnfrage = (a)=> new Promise((ok)=>{ if(a === 'stand') window.__anfragen++; setTimeout(()=> ok({ guthaben: window.__guthaben, freibriefe: 0, preise: { brief: 150, seite: 10, inklusiveSeiten: 1 },
      buchungen: [{ art: 'aufladung', betrag: 2500, zeit: new Date(Date.now() - 864e5).toISOString() }, { art: 'brief', betrag: -150, status: 'ok', seiten: 1, zeit: new Date().toISOString(), auftrag: 'A1' }], zahlarten: ['stripe'], auto: { an: false } }), 1500); });
    ansichtKonto();
  });
  await p.waitForTimeout(400);
  const a = await p.evaluate(()=> ({ skel: document.querySelectorAll('.kt-skel').length, karten: document.querySelectorAll('.kt-skel-karte').length }));
  pr('Ohne letzten Stand: Grundgerüst mit Platzhaltern während des Ladens', a.skel >= 8 && a.karten === 3, a);
  if(B) await p.screenshot({ path: B + '/konto_geruest.png' });
  await p.waitForFunction(()=> !document.querySelector('.kt-skel') && /23,50/.test((document.querySelector('.kt-gut .kt-gross') || {}).textContent || ''), null, { timeout: 10000 }).catch(()=>{});
  const b = await p.evaluate(()=> ({ text: (document.querySelector('.kt-gut .kt-gross') || {}).textContent, kopie: !!(LS.get('konto_stand_kopie', null) || {}).buchungen, anfragen: window.__anfragen }));
  pr('Danach echter Stand, als letzter Stand gemerkt', /23,50/.test(b.text || '') && b.kopie && b.anfragen <= 2, b);   // eine weitere holt die Leiste einmalig, solange kein Guthaben bekannt ist
  // zweites Öffnen: sofort letzter Stand, dann frisch
  await p.evaluate(()=>{ window.__guthaben = 2200; ansichtStart(); });
  await p.waitForTimeout(300);
  await p.evaluate(()=> ansichtKonto());
  await p.waitForTimeout(250);
  const c = await p.evaluate(()=> ({ skel: document.querySelectorAll('.kt-skel').length, text: (document.querySelector('.kt-gut .kt-gross') || {}).textContent, frisch: document.getElementById('app').classList.contains('kt-frisch') }));
  pr('Zweites Öffnen: sofort letzter Stand (kein Grundgerüst), Aktualisierung läuft', c.skel === 0 && /23,50/.test(c.text || '') && c.frisch, c);
  if(B) await p.screenshot({ path: B + '/konto_letzter_stand.png' });
  await p.waitForFunction(()=> /22,00/.test((document.querySelector('.kt-gut .kt-gross') || {}).textContent || ''), null, { timeout: 10000 }).catch(()=>{});
  const d = await p.evaluate(()=> ({ text: (document.querySelector('.kt-gut .kt-gross') || {}).textContent, frisch: document.getElementById('app').classList.contains('kt-frisch') }));
  pr('… und dann der frische Stand', /22,00/.test(d.text || '') && !d.frisch, d);
  pr('keine Seitenfehler', !p.fehler.length, p.fehler);
};
