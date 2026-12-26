// 25.12.2026 (gemeldet von einem Tester): Bei einer Störung der Adresssuche stand „Adresse nicht gefunden“; Uhrzeit wieder per Drehrad
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
  const r = await p.evaluate(async ()=>{
    const antwort = (status, body)=> ({ ok: status < 400, status, json: async ()=> body }), o = {}; let anfragen = [], plan = null;
    window.geoFetch = async (u)=>{ const q = new URL(u).searchParams.get('q') || ''; anfragen.push(q); return plan(q); };
    const treffer = [{ lat: '48.47', lon: '7.95', address: { road: 'Teststraße', postcode: '77652', city: 'Offenburg' } }];
    const offen = window.geocodeOffline; window.geocodeOffline = async ()=> null; window.gkvStartAdresse = ()=> '';
    plan = ()=> antwort(502, { status: 502, message: 'Azure Maps antwortet nicht (401).' }); o.stoerung = await gkvLuftlinie('Teststraße 5, 77652 Offenburg');
    o.ort = await ortErmitteln('77652');
    plan = ()=> antwort(200, []); o.nichts = await gkvLuftlinie('Teststraße 5, 77652 Offenburg');
    anfragen = []; plan = (q)=> antwort(200, /\d+[a-z]?,/.test(q) ? [] : treffer); o.ohneNr = await gkvLuftlinie('Teststraße 5a, 77652 Offenburg'); o.fragen = anfragen.slice(-1)[0];
    plan = (q)=> antwort(200, /Teststra/.test(q) ? [] : treffer); o.nurOrt = await gkvLuftlinie('Teststraße 5, 77652 Offenburg');
    window.geocodeOffline = async ()=> ({ lat: 48.4, lon: 7.9, ort: 'Offenburg', genau: 'strasse' }); plan = ()=> antwort(503, { message: 'x' }); o.offline = await gkvLuftlinie('Teststraße 5, 77652 Offenburg');
    window.geocodeOffline = async ()=> ({ lat: 48.4, lon: 7.9, ort: 'Offenburg', genau: 'ort' }); o.offOrt = await gkvLuftlinie('Teststraße 5, 77652 Offenburg');
    let n = 0; plan = ()=> ++n === 1 ? antwort(429, {}) : antwort(200, treffer); o.zweiter = await gkvLuftlinie('Teststraße 5, 77652 Offenburg'); window.geocodeOffline = offen;
    return o; });
  pr('Störung der Adresssuche: eigener Hinweis mit Grund statt „nicht gefunden“', /gerade gestört \(Azure Maps antwortet nicht \(401\)\)/.test(r.stoerung.fehler) && !/nicht gefunden/.test(r.stoerung.fehler) && r.ort === null, r);
  pr('Wirklich kein Treffer: „Adresse nicht gefunden“ bleibt', /^Adresse nicht gefunden/.test(r.nichts.fehler), r.nichts);
  pr('Hausnummer unbekannt: rechnet ab der Straße und sagt es; Straße unbekannt: nie ab der Ortsmitte', /ab der Straße/.test(r.ohneNr.ziel.hinweis) && r.fragen === 'Teststraße, 77652 Offenburg' && /^Adresse nicht gefunden/.test(r.nurOrt.fehler) && /gestört/.test(r.offOrt.fehler), r);
  pr('Kartendienst aus: Schätzung aus der Offline-Karte; kurzer Aussetzer wird wiederholt', /Offline-Karte geschätzt/.test(r.offline.ziel.hinweis) && r.zweiter.ziel && !r.zweiter.ziel.hinweis, r);
  // Drehrad
  await p.evaluate(()=>{ window.zeitRadPassend = ()=> true; LS.set('live_dienst', null); ansichtGkv(); }); await p.waitForTimeout(900);
  await p.evaluate(()=>{ const t = document.getElementById('gkvZeitText'); t.value = '1945'; t.dispatchEvent(new Event('blur')); });
  await p.evaluate(()=> document.querySelector('.dz-feld[data-dztyp=zeit] .dz-symbol').click()); await p.waitForTimeout(400);
  const a = await p.evaluate(()=> [...document.querySelectorAll('.zr-rad')].map((x)=> x.querySelector('.an').textContent).join(':'));
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/zeitrad.png' });
  await p.evaluate(()=>{ document.getElementById('zrStd').scrollTop = 7 * 46; document.getElementById('zrMin').scrollTop = 5 * 46; }); await p.waitForTimeout(400);
  await p.click('#zrOk'); await p.waitForTimeout(300);
  const b = await p.evaluate(()=> ({ text: document.getElementById('gkvZeitText').value, nativ: document.getElementById('gkvZeit').value, info: document.getElementById('gkvZeitInfo').textContent, weg: !document.querySelector('.zr-overlay') }));
  pr('Uhr-Symbol öffnet das Drehrad mit der eingetragenen Zeit, „Übernehmen“ trägt ein', a === '19:45' && b.text === '07:05' && b.nativ === '07:05' && b.weg, { a, b });
  await p.evaluate(()=> document.querySelector('.dz-feld[data-dztyp=zeit] .dz-symbol').click()); await p.waitForTimeout(300); await p.click('.zr-overlay .nfp-zu'); await p.waitForTimeout(200);
  const c = await p.evaluate(()=> ({ text: document.getElementById('gkvZeitText').value, weg: !document.querySelector('.zr-overlay') })); pr('„Abbrechen“ lässt die Zeit unverändert', c.text === '07:05' && c.weg, c);
  await p.evaluate(()=>{ ansichtMaske('ls'); }); await p.waitForTimeout(1200);
  await p.evaluate(()=> document.querySelector('.dz-feld:has(#txtZeitLS) .dz-symbol').click()); await p.waitForTimeout(300);
  await p.evaluate(()=>{ document.getElementById('zrStd').scrollTop = 20 * 46; document.getElementById('zrMin').scrollTop = 30 * 46; }); await p.waitForTimeout(400); await p.click('#zrOk'); await p.waitForTimeout(300);
  const e = await p.evaluate(()=> document.getElementById('txtZeitLS').value); pr('Auch in der Leichenschau', e === '20:30', e);
};
