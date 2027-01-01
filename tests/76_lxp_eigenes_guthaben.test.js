// Wunsch 04.12.2026: Alpha ohne Guthabenkonto zeigt das eigene LetterXpress-Guthaben (Rechnungsverwaltung,
// Sende-Dialog, Verbindungen prüfen); Abfrage über die Weiterleitung mit den eigenen Zugangsdaten
const { geraet, oeffnen } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); await p.waitForTimeout(800); await p.evaluate(()=>{ demoDienstAn = 'aus'; });
  const anfragen = [];
  await p.exposeFunction('_merk', (u, b)=> anfragen.push({ u, b }));
  await p.evaluate(()=>{
    try{ betaOverlay.schliessen(); }catch(_){} LS.set('seitenhilfe', false); LS.set('konto_vorschau', false); LS.set('lxp_guthaben', null);
    const ini = iniCacheLaden() || { werte: {} }; ini.werte = Object.assign({}, ini.werte, { BRIEF_BENUTZER: 'kollege', BRIEF_APIKEY: 'key123', BRIEF_ZUGANGSCODE: 'a07-test' });
    LS.set(INI_CACHE_SCHLUESSEL, ini);
    const echt = window.fetch;
    window.fetch = async (url, opt)=>{ const u = String(url);
      if(/\/v3\/balance$/.test(u)){ window._merk(u, opt && opt.body); return new Response(JSON.stringify({ guthaben: window._g == null ? 23.45 : window._g, waehrung: 'EUR' }), { status: 200 }); }
      return echt(url, opt); };
  });
  pr('ohne Konto mit eigenem LetterXpress-Zugang: Chip „LetterXpress“ statt Guthabenkonto', await p.evaluate(()=> lxpGuthabenChipAn() && /LetterXpress/.test(kontoChipHtml())));
  await p.evaluate(()=>{ ansichtRechnungenGesamt(); }); await p.waitForTimeout(1200);
  const chip = await p.evaluate(()=> (document.getElementById('kontoChip') || {}).textContent || '');
  pr('Rechnungsverwaltung zeigt das eigene LetterXpress-Guthaben', /LetterXpress/.test(chip) && /23,45/.test(chip), chip);
  const a = anfragen[0] && JSON.parse(anfragen[0].b || '{}');
  pr('Abfrage über die Weiterleitung mit eigenen Zugangsdaten und Freischaltcode', a && a.auth && a.auth.username === 'kollege' && a.auth.apikey === 'key123' && a._zugang === 'a07-test', a);
  if(B) await p.screenshot({ path: B + '/lxp_eigenes_guthaben.png', clip: { x: 0, y: 0, width: 412, height: 260 } });
  await p.evaluate(()=>{ window._g = 7.5; }); await p.click('#kontoChip'); await p.waitForTimeout(500);
  const chip2 = await p.evaluate(()=> document.getElementById('kontoChip').textContent);
  pr('Tippen aktualisiert das Guthaben', /7,50/.test(chip2), chip2);
  const n = anfragen.length; await p.evaluate(()=> lxpEigenesGuthaben(false)); 
  pr('innerhalb von 10 Minuten aus dem Zwischenspeicher (keine neue Abfrage)', anfragen.length === n, anfragen.length);
  pr('mit Guthabenkonto: kein LetterXpress-Chip', await p.evaluate(()=>{ LS.set('konto_vorschau', true); LS.set('konto_server', true); const r = !/LetterXpress/.test(kontoChipHtml()); LS.set('konto_vorschau', false); return r; }));
  pr('keine Seitenfehler', !p.fehler.length && !p.csp.length, { f: p.fehler, csp: p.csp });
};
