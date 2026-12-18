// „Verbindungen prüfen“ (Wunsch 04.12.2026, ersetzt „Verbindung testen“ beim Briefversand): Weiterleitung 6 mit
// Freischaltcode, falscher Code, kein Code hinterlegt; Azure-Code-Stand (Update angekommen / alter Stand); 403-Herkunft
const { geraet, oeffnen } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const bilder = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); await p.waitForTimeout(800);
  await p.evaluate(()=>{ try{ betaOverlay.schliessen(); }catch(_){} LS.set('seitenhilfe', false); ansichtEinstellungen(); });
  await p.waitForSelector('#btnAllesPruefen', { state: 'attached' });
  const lauf = async (fall)=> p.evaluate(async (fall)=>{
    const echt = window.fetch;
    window.fetch = async (url, opt)=>{
      const u = String(url);
      if(/konto\/geo$/.test(u)){ const b = JSON.parse(opt.body); return new Response(JSON.stringify(/nominatim/.test(b.url) ? [{ lat: '48.4723', lon: '7.9407' }] : { routes: [{ distance: 64000 }] }), { status: 200 }); }
      if(/_version$/.test(u)){
        if(fall === 'herkunft') return new Response('Nicht erlaubt', { status: 403 });
        return new Response(JSON.stringify({ weiterleitung: fall === 'stand' || fall === 'altstand' ? 7 : 6, zugangscode: fall !== 'ohne', code: fall === 'stand' ? AZURE_CODE_STAND : fall === 'altstand' ? 'aaaaaaaaaaaa' : undefined }), { status: 200 });
      }
      if(/printjobs$/.test(u)){
        if(fall === 'falsch') return new Response(JSON.stringify({ status: 403, message: 'Zugangscode fehlt oder ist falsch.' }), { status: 403 });
        if(fall === 'ohne') return new Response(JSON.stringify({ status: 503, message: 'Die Weiterleitung hat keinen Zugangscode – bitte das Einrichtungsskript erneut ausführen.' }), { status: 503 });
        return new Response(JSON.stringify({ status: 400, message: 'letter missing' }), { status: 400 });
      }
      if(/graph\.microsoft\.com/.test(u)) return new Response(JSON.stringify({ driveType: 'personal', owner: { user: { displayName: 'Demo' } } }), { status: 200 });
      if(/ebm\/werte$/.test(u)) return new Response(JSON.stringify({ ow: 0.127404, wege: { '40190': 16.31 }, wegeAb: '2026-10-01', fehler: [] }), { status: 200 });
      return echt(url, opt);
    };
    window.appUpdatePruefen = async ()=> true;
    if(typeof kontoEigenerLxp === 'function'){ window._kel = window._kel || kontoEigenerLxp; kontoEigenerLxp = ()=> true; }
    { const e = document.getElementById('ini_BRIEF_BENUTZER'); if(e) e.value = 'test'; }
    { const e = document.getElementById('ini_BRIEF_APIKEY'); if(e) e.value = 'key'; }
    const w = Object.assign({}, ((iniCacheLaden() || {}).werte) || {}, { BRIEF_BENUTZER: 'test', BRIEF_APIKEY: 'key', BRIEF_WEITERLEITUNG: LXP_WEITERLEITUNG_STANDARD });
    const el = document.getElementById('verbindungenErgebnis');
    await verbindungenPruefen((h)=>{ el.innerHTML = h; }, { werte: w });
    window.fetch = echt;
    return el.textContent;
  }, fall);
  const gut = await lauf('gut'), falsch = await lauf('falsch'), ohne = await lauf('ohne');
  pr('Version 6 mit richtigem Code: „Freischaltcode aktiv und richtig“', /Freischaltcode aktiv und richtig/.test(gut) && /App aktuell/.test(gut), gut.slice(0, 300));
  pr('falscher Code: klare Meldung mit ✗', /Freischaltcode fehlt oder ist falsch/.test(falsch) && /Punkt/.test(falsch), falsch.slice(0, 300));
  pr('kein Code an der Weiterleitung: Hinweis aufs Skript', /noch kein Freischaltcode hinterlegt/.test(ohne), ohne.slice(0, 300));
  const stand = await lauf('stand'), alt = await lauf('altstand'), herkunft = await lauf('herkunft');
  pr('Code-Stand passt: „Azure-Update angekommen“, alles in Ordnung', /Azure-Update angekommen/.test(stand) && /✓ Alles in Ordnung/.test(stand) && /Orientierungswert 12,7404 Ct/.test(stand), stand.slice(0, 500));
  pr('Karten (Azure Maps): Ortssuche und Route über die Weiterleitung geprüft', /Karten \(Azure Maps\)/.test(stand) && /Testadresse gefunden/.test(stand) && /Offenburg → Freiburg 64 km/.test(stand), stand.slice(stand.indexOf('Karten'), stand.indexOf('Karten') + 300));
  pr('anderer Code-Stand: Hinweis Skript ausführen bzw. App aktualisieren', /läuft mit einem anderen Stand/.test(alt) && /Aufmerksamkeit/.test(alt), alt.slice(0, 400));
  pr('403 (App-Adresse nicht erlaubt): klare Meldung', /lehnt diese App ab \(HTTP 403\)/.test(herkunft) && /ERLAUBTE_HERKUNFT/.test(herkunft), herkunft.slice(0, 300));
  await p.evaluate(()=>{ einstGeheZu('verbindungenErgebnis'); document.getElementById('verbindungenErgebnis').innerHTML = ''; });   // Einstellungen als Unterseiten (17.12.2026)
  await p.evaluate(async ()=>{ const echt = window.fetch; window.fetch = async (url, opt)=>{ const u = String(url);
      if(/konto\/geo$/.test(u)){ const b = JSON.parse(opt.body); return new Response(JSON.stringify(/nominatim/.test(b.url) ? [{ lat: '48.4723', lon: '7.9407' }] : { routes: [{ distance: 64000 }] }), { status: 200 }); }
      if(/_version$/.test(u)) return new Response(JSON.stringify({ weiterleitung: 7, zugangscode: true, code: AZURE_CODE_STAND }), { status: 200 });
      if(/printjobs$/.test(u)) return new Response('{"status":400}', { status: 400 });
      if(/graph\.microsoft\.com/.test(u)) return new Response(JSON.stringify({ driveType: 'personal', owner: { user: { displayName: 'Demo' } } }), { status: 200 });
      if(/ebm\/werte$/.test(u)) return new Response(JSON.stringify({ ow: 0.127404, wege: { '40190': 16.31, '40192': 22.41 }, wegeAb: '2026-10-01', fehler: [] }), { status: 200 });
      return echt(url, opt); };
    document.getElementById('btnAllesPruefen').click();
    for(let i = 0; i < 60 && !/Alles in Ordnung|Aufmerksamkeit/.test(document.getElementById('verbindungenErgebnis').textContent); i++) await new Promise(r=> setTimeout(r, 100));
    window.fetch = echt; });
  const knopf = await p.evaluate(()=> document.getElementById('verbindungenErgebnis').textContent);
  pr('Knopf „Alles prüfen“ in den Einstellungen zeigt das Ergebnis', /Azure-Update angekommen/.test(knopf), knopf.slice(0, 300));
  if(bilder){ await p.evaluate(()=>{ document.getElementById('btnAllesPruefen').closest('.abschnitt').scrollIntoView(); window.scrollBy(0, -110); }); await p.waitForTimeout(200); await p.screenshot({ path: bilder + '/verbindungen_pruefen.png' });
    await p.evaluate(()=> window.scrollBy(0, 760)); await p.waitForTimeout(150); await p.screenshot({ path: bilder + '/verbindungen_pruefen2.png' });
    await lauf('altstand'); await p.evaluate(()=>{ document.getElementById('btnAllesPruefen').closest('.abschnitt').scrollIntoView(); window.scrollBy(0, 280); }); await p.waitForTimeout(150); await p.screenshot({ path: bilder + '/verbindungen_altstand.png' }); }
};
