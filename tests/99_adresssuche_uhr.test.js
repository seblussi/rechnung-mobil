// 25.12.2026 (gemeldet von einem Tester): Bei einer Störung der Adresssuche stand „Adresse nicht gefunden“; Uhrzeit mit der Uhr des Geräts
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
  // Wunsch 27.12.2026: wieder die Uhr des Geraets statt des Scroll-Rads, auch am Handy (Touch)
  const u = await p.evaluate(async ()=>{ const alt = window.matchMedia; window.matchMedia = (q)=> /coarse/.test(q) ? { matches: true, addEventListener(){}, addListener(){} } : alt.call(window, q); LS.set('live_dienst', null); ansichtGkv(); await new Promise((ok)=> setTimeout(ok, 900));
    const n = document.getElementById('gkvZeit'); let auf = 0; n.showPicker = ()=>{ auf++; }; document.querySelector('.dz-feld[data-dztyp=zeit] .dz-symbol').click(); await new Promise((ok)=> setTimeout(ok, 300)); const uhr = !!document.querySelector('.dzw-blatt'); if(uhr) document.querySelector('.dzw [data-w="ab"]').click();
    const rad = !!document.querySelector('.zr-overlay, .zr-rad'); n.value = '07:05'; n.dispatchEvent(new Event('change', { bubbles: true })); window.matchMedia = alt; return { auf, uhr, rad, typ: n.type, text: document.getElementById('gkvZeitText').value }; });
  pr('Uhr-Symbol öffnet am Touch-Gerät die runde Uhr der App, kein Scroll-Rad und nicht das Fenster von Android', u.auf === 0 && u.uhr && !u.rad && u.typ === 'time' && u.text === '07:05', u);
};
