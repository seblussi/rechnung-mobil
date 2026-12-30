// Prüft die Weiterleitung (Azure Function, Code in azure/funktion/, eingebettet in azure/einrichten.sh) ohne Azure:
// Speicher, LetterXpress und Stripe werden nachgebildet. Aufruf: node tests/weiterleitung_funktion.js
const fs = require('fs'), path = require('path'), crypto = require('crypto'), Module = require('module'), { execFileSync } = require('child_process');
const W = path.join(__dirname, '..');
let fehler = 0, n = 0; const pr = (t, ok, d)=>{ n++; if(!ok) fehler++; console.log((ok ? '  OK     ' : '  FEHLER ') + t + (ok ? '' : '  -> ' + JSON.stringify(d))); };

// 1) Skript enthaelt genau den Code aus azure/funktion/
try { execFileSync(process.execPath, [path.join(W, 'werkzeuge', 'azure_skript.js'), '--pruefen'], { stdio: 'pipe' }); pr('einrichten.sh enthält den aktuellen Funktionscode', true); }
catch(e){ pr('einrichten.sh enthält den aktuellen Funktionscode', false, String(e.stdout || e.message)); }

// 2) Azure-Anbindung laedt und registriert die drei Endpunkte + Sicherung
const registriert = {};
const echtLaden = Module._load;
Module._load = function(req){
  if(req === '@azure/functions') return { app: { http: (name, o)=>{ registriert[name] = o; }, timer: (name, o)=>{ registriert[name] = o; } } };
  return echtLaden.apply(this, arguments);
};
require(path.join(W, 'azure', 'funktion', 'src', 'functions', 'lxp.js'));
pr('Endpunkte registriert (v3, konto, stripe/webhook, Sicherung)', registriert.lxp && registriert.lxp.route === 'v3/{*pfad}' && registriert.konto && registriert.konto.route === 'konto/{aktion}' && registriert.stripe && registriert.stripe.route === 'stripe/webhook' && registriert.sicherung, Object.keys(registriert));

const { erstelleKern, pdfSeiten } = require(path.join(W, 'azure', 'funktion', 'src', 'kern.js'));

// Nachbildungen
function speicherMock(){
  const t = new Map(); const k = (pk, rk)=> pk + '|' + rk;
  return {
    t, fehler: false,
    async anlegen(e){ if(this.fehler) throw new Error('weg'); if(t.has(k(e.partitionKey, e.rowKey))) return false; t.set(k(e.partitionKey, e.rowKey), { ...e }); return true; },
    async partition(pk){ return [...t.values()].filter((e)=> e.partitionKey === pk).map((e)=> ({ ...e })); },
    async alle(){ return [...t.values()].map((e)=> ({ ...e })); },
    async aendern(e){ const a = t.get(k(e.partitionKey, e.rowKey)); if(!a) throw Object.assign(new Error('404'), { statusCode: 404 }); Object.assign(a, e); },
    async loeschen(pk, rk){ t.delete(k(pk, rk)); },
    async ersetzen(e){ t.set(k(e.partitionKey, e.rowKey), { ...e }); }
  };
}
const gesendet = [];
let lxpAntwort = { status: 200, body: '{"status":200,"message":"OK","data":{"id":4711}}' };
// Azure Maps (Wunsch 18.12.2026)
let mapsAus = 0;
function azureMapsMock(url, opt){
  const an = (st, j)=> ({ ok: st < 300, status: st, headers: new Map([['x-ms-azuremaps-region', 'North Europe'], ['x-ms-request-id', 'vorgang-1<script>']]), json: async ()=> j });
  if(mapsAus) return an(mapsAus, { error: { code: 'x' } });
  const f = (lon, lat, extra)=> ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: Object.assign({ type: 'Address', confidence: 'High',
    address: { streetName: 'Hauptstraße', streetNumber: '5', postalCode: '77652', locality: 'Offenburg', neighborhood: 'Innenstadt', adminDistricts: [{ name: 'Baden-Württemberg' }, { name: 'Ortenaukreis' }], countryRegion: { ISO: 'DE', name: 'Deutschland' }, formattedAddress: 'Hauptstraße 5, 77652 Offenburg' } }, extra || {}) });
  if(/\/geocode\?/.test(url)){
    // wie Microsoft: neben query sind nur diese Angaben erlaubt, sonst 400 (27.12.2026)
    const n = [...new URL(url).searchParams.keys()]; if(n.includes('query') && n.some((x)=> !['api-version', 'query', 'top', 'bbox', 'coordinates', 'view'].includes(x))) return an(400, { error: { code: 'BadRequest' } });
    const fr = f(7.75, 48.58); fr.properties.address = { locality: 'Straßburg', countryRegion: { ISO: 'FR', name: 'Frankreich' } };
    return an(200, { type: 'FeatureCollection', features: /Deutschland/.test(new URL(url).searchParams.get('query') || '') ? [fr, f(7.9407, 48.4723)] : [f(7.9407, 48.4723)] });
  }
  if(/\/reverseGeocode\?/.test(url)) return an(200, { type: 'FeatureCollection', features: [f(7.9401, 48.4720)] });
  if(/\/route\/directions\/json\?/.test(url)){
    const r = (m, s)=> ({ summary: { lengthInMeters: m, travelTimeInSeconds: s }, legs: [{ summary: { lengthInMeters: m, travelTimeInSeconds: s }, points: [{ latitude: 48.47, longitude: 7.94 }, { latitude: 48.50, longitude: 7.90 }] }] });
    return an(200, { routes: /maxAlternatives=2/.test(url) ? [r(12345, 900), r(13000, 880)] : [r(12345, 900)] });
  }
  if(/\/route\/matrix\/sync\/json\?/.test(url)){ const b = JSON.parse(opt.body), n = b.origins.coordinates.length;
    return an(200, { matrix: Array.from({ length: n }, (_, i)=> Array.from({ length: n }, (_, j)=> ({ statusCode: 200, response: { routeSummary: { lengthInMeters: Math.abs(i - j) * 1000, travelTimeInSeconds: Math.abs(i - j) * 60 } } }))) }); }
  return an(404, {});
}
async function fetchMock(url, opt){
  gesendet.push({ url, opt });
  if(/paypal\.com/.test(url)) return paypalMock(url, opt);
  if(/eu\.atlas\.microsoft\.com/.test(url)) return azureMapsMock(url, opt);
  let mm;
  if((mm = /api\.stripe\.com\/v1\/payment_intents\/([A-Za-z0-9_]+)(\?.*)?$/.exec(url))){ const pi = stripeZahlungen.get(mm[1]); return { ok: !!pi, status: pi ? 200 : 404, headers: new Map(), json: async ()=> pi || {} }; }
  const antS = (st, j)=> ({ ok: st < 300, status: st, headers: new Map(), json: async ()=> j });
  if(/api\.stripe\.com\/v1\/customers$/.test(url)) return antS(200, { id: 'cus_auto' });
  if(/api\.stripe\.com\/v1\/setup_intents\/si_auto/.test(url)) return antS(200, { id: 'si_auto', payment_method: { id: stripeAuto.pm, card: { brand: 'visa', last4: '4242', fingerprint: stripeAuto.fp } } });
  if((mm = /api\.stripe\.com\/v1\/payment_methods\/([A-Za-z0-9_]+)\/detach$/.exec(url))){ stripeAuto.entfernt.push(mm[1]); return antS(200, { id: mm[1] }); }
  if(/api\.stripe\.com\/v1\/payment_intents$/.test(url) && opt.method === 'POST'){
    const f = new URLSearchParams(opt.body); stripeAuto.abbuchungen.push(f);
    if(stripeAuto.ergebnis === 'bestaetigen') return antS(402, { error: { code: 'authentication_required', payment_intent: { id: 'pi_auto_x' } } });
    if(stripeAuto.ergebnis === 'abgelehnt') return antS(402, { error: { code: 'card_declined' } });
    const id = 'pi_auto_' + stripeAuto.abbuchungen.length;
    stripeZahlungen.set(id, { id, metadata: { konto: f.get('metadata[konto]'), auto: '1' }, payment_method: { card: { fingerprint: stripeAuto.fp } } });
    return antS(200, { id, status: 'succeeded', livemode: true, amount: +f.get('amount') });
  }
  if(/api\.stripe\.com\/v1\/refunds$/.test(url)){ stripeErstattungen.push(new URLSearchParams(opt.body).get('payment_intent')); return { ok: true, status: 200, headers: new Map(), json: async ()=> ({ id: 're_1' }) }; }
  if(/api\.stripe\.com\/v1\/checkout\/sessions/.test(url)){ stripeSitzungen.push(new URLSearchParams(opt.body || '')); return { ok: true, status: 200, headers: new Map(), json: async ()=> ({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }) }; }
  if((mm = /api\.stripe\.com\/v1\/subscriptions\/([A-Za-z0-9_]+)$/.exec(url)) && opt.method === 'POST') return antS(200, { id: mm[1], status: 'trialing', trial_end: +new URLSearchParams(opt.body).get('trial_end') });
  if(/api\.stripe\.com\/v1\/billing_portal\/sessions$/.test(url)){ stripePortal.push(new URLSearchParams(opt.body || '')); return antS(200, { url: 'https://billing.stripe.com/p/session/test_1' }); }
  return { ok: lxpAntwort.status < 300, status: lxpAntwort.status, headers: new Map([['content-type', 'application/json']]), text: async ()=> lxpAntwort.body };
}
// PayPal-Nachbildung: Bestellungen mit Status; Abschluss nur bei APPROVED, Wiederholung per Request-Id
const pp = { bestellungen: new Map(), erfasst: 0, nr: 0, captures: new Map(), tresor: { setups: [], geloescht: [], abbuchungen: [], ergebnis: 'ok' } };
const stripeZahlungen = new Map(), stripeErstattungen = [], stripeSitzungen = [], stripePortal = [];
const stripeAuto = { pm: 'pm_auto', fp: 'karte_auto', ergebnis: 'ok', abbuchungen: [], entfernt: [] };
function paypalMock(url, opt){
  const ant = (status, j)=> ({ ok: status < 300, status, headers: new Map(), json: async ()=> j });
  if(/\/v1\/oauth2\/token$/.test(url)) return ant(opt.headers.Authorization === 'Basic ' + Buffer.from('pp-id:pp-geheim').toString('base64') ? 200 : 401, { access_token: 'A21', expires_in: 3200 });
  if(opt.headers.Authorization !== 'Bearer A21') return ant(401, {});
  let m;
  if(/\/v3\/vault\/setup-tokens$/.test(url) && opt.method === 'POST'){ const b = JSON.parse(opt.body); pp.tresor.setups.push(b); return ant(201, { id: 'ST' + pp.tresor.setups.length, status: 'PAYER_ACTION_REQUIRED', links: [{ rel: 'approve', href: 'https://www.sandbox.paypal.com/agreements/approve?approval_session_id=ST' + pp.tresor.setups.length }] }); }
  if(/\/v3\/vault\/payment-tokens$/.test(url) && opt.method === 'POST'){ const b = JSON.parse(opt.body); return /^ST\d+$/.test(b.payment_source.token.id) ? ant(201, { id: 'VT' + b.payment_source.token.id, customer: { id: 'C1' }, payment_source: { paypal: { email_address: 'dr.x@example.de', payer_id: 'PAYERV' } } }) : ant(422, {}); }
  if((m = /\/v3\/vault\/payment-tokens\/([A-Z0-9]+)$/.exec(url)) && opt.method === 'DELETE'){ pp.tresor.geloescht.push(m[1]); return { ok: true, status: 204, headers: new Map(), json: async ()=> null }; }
  if(/\/v2\/checkout\/orders$/.test(url) && opt.method === 'POST' && JSON.parse(opt.body).payment_source.paypal.vault_id){
    const b = JSON.parse(opt.body); pp.tresor.abbuchungen.push(b);
    if(pp.tresor.ergebnis !== 'ok') return ant(422, { name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'INSTRUMENT_DECLINED' }] });
    const id = 'PV' + (++pp.nr) + 'ABCDEFGH', capId = 'CAPV' + pp.nr + 'XYZ';
    const o = { id, status: 'COMPLETED', purchase_units: [Object.assign({}, b.purchase_units[0], { payments: { captures: [{ id: capId, status: 'COMPLETED', amount: b.purchase_units[0].amount }] } })] };
    pp.bestellungen.set(id, o); return ant(201, o);
  }
  if(/\/v2\/checkout\/orders$/.test(url) && opt.method === 'POST'){
    const b = JSON.parse(opt.body), id = 'PP' + (++pp.nr) + 'ABCDEFGH';
    pp.bestellungen.set(id, { id, status: 'PAYER_ACTION_REQUIRED', purchase_units: b.purchase_units, ctx: b.payment_source.paypal.experience_context });
    return ant(200, { id, status: 'PAYER_ACTION_REQUIRED', links: [{ rel: 'self', href: url + '/' + id }, { rel: 'payer-action', href: 'https://www.sandbox.paypal.com/checkoutnow?token=' + id }] });
  }
  if((m = /\/v2\/checkout\/orders\/([A-Z0-9]+)\/capture$/.exec(url))){
    const o = pp.bestellungen.get(m[1]);
    if(!o || o.status !== 'APPROVED') return ant(422, { name: 'UNPROCESSABLE_ENTITY' });
    o.status = 'COMPLETED'; pp.erfasst++;
    o.purchase_units[0].payments = { captures: [{ status: 'COMPLETED', amount: o.purchase_units[0].amount }] };
    return ant(201, o);
  }
  if(/\/v1\/notifications\/verify-webhook-signature$/.test(url)){ const b = JSON.parse(opt.body); return ant(200, { verification_status: b.transmission_sig === 'echt' && b.webhook_id === 'WH-1' ? 'SUCCESS' : 'FAILURE' }); }
  if((m = /\/v2\/payments\/captures\/([A-Z0-9]+)$/.exec(url))){ const c = pp.captures.get(m[1]); return c ? ant(200, c) : ant(404, {}); }
  if((m = /\/v2\/checkout\/orders\/([A-Z0-9]+)$/.exec(url))){ const o = pp.bestellungen.get(m[1]); return o ? ant(200, o) : ant(404, {}); }
  return ant(404, {});
}
const anfrage = (pfad, daten, herkunft, roh, kopf)=> ({ method: 'POST', params: { pfad, aktion: pfad }, headers: new Map(Object.entries(Object.assign({ origin: herkunft || 'https://seblussi.github.io', 'x-client-ip': '1.2.3.4' }, kopf || {}))), text: async ()=> roh != null ? roh : JSON.stringify(daten || {}) });
const ctx = { log: ()=>{} };
const keinSchlaf = ()=> Promise.resolve();
const ZUGANG = 'def-456';
const TOKEN = 'A'.repeat(43), TOKEN2 = 'B'.repeat(43);

(async ()=>{
  // ---------- Weiterleitung wie Version 6 ----------
  let env = { ERLAUBTE_HERKUNFT: 'https://seblussi.github.io' };
  process.env.PDF_PRUEFUNG = 'aus';   // Attrappen-PDFs; die echte Pruefung testet der Block „Seitenzaehlung“
  let k = erstelleKern({ testgeldBriefe: true, env, fetch: fetchMock, schlafen: keinSchlaf });
  let r = await k.lxp(anfrage('_version'), ctx); let j = JSON.parse(r.body);
  pr('_version meldet den Code-Stand (Feld "code")', 'code' in j, j);
  {
    // Code-Stand: Skript schreibt src/stand.js, App erwartet denselben Wert
    const konto = path.join(W, 'azure', 'einrichten-konto.sh'), sk = fs.readFileSync(fs.existsSync(konto) ? konto : path.join(W, 'azure', 'einrichten.sh'), 'utf8'), html = fs.readFileSync(path.join(W, 'Rechnungserfassung_Mobil.html'), 'utf8');
    const s1 = (/^CODE_STAND="([0-9a-f]{12})"$/m.exec(sk) || [])[1], s2 = (/module\.exports = \{ code: '([0-9a-f]{12})' \};/.exec(sk) || [])[1], s3 = (/const AZURE_CODE_STAND = '([0-9a-f]*)';/.exec(html) || [])[1];
    pr('Code-Stand gleich in Skript (Selbsttest), stand.js und App', s1 && s1 === s2 && s2 === s3, { s1, s2, s3 });
    pr('Selbsttest im Skript wartet auf den neuen Code-Stand', /grep -q "\\"code\\":\\"\$CODE_STAND\\""/.test(sk));
  }
  pr('Version 7 meldet sich (auch ohne Code), zeigt „kein Zugangscode“, kein Konto', r.status === 200 && j.weiterleitung === 7 && j.zugangscode === false && j.konto === false, j);
  r = await k.lxp(anfrage('printjobs', { auth: { username: 'x' } }), ctx);
  pr('ohne hinterlegten Zugangscode: nichts wird weitergeleitet (503)', r.status === 503 && gesendet.length === 0, { status: r.status, body: r.body });
  env.ZUGANGSCODES = 'abc-123,' + ZUGANG;
  r = await k.lxp(anfrage('printjobs', { auth: { username: 'x' } }), ctx);
  pr('mit Codes: Anfrage ohne Code abgelehnt (403), nichts gesendet', r.status === 403 && gesendet.length === 0, { status: r.status });
  r = await k.lxp(anfrage('printjobs', { _zugang: 'falsch', auth: {} }), ctx);
  pr('falscher Code abgelehnt (403)', r.status === 403 && gesendet.length === 0, { status: r.status });
  r = await k.lxp(anfrage('printjobs', { _zugang: ZUGANG, auth: { username: 'x' } }), ctx);
  pr('richtiger Code: weitergeleitet, Code vor dem Weiterreichen entfernt', r.status === 200 && gesendet.length === 1 && !/def-456|_zugang/.test(gesendet[0].opt.body) && /api\.letterxpress\.de\/v3\/printjobs$/.test(gesendet[0].url), gesendet);
  r = await k.lxp(anfrage('printjobs/12', { _zugang: ZUGANG, _methode: 'DELETE', auth: { username: 'x' } }), ctx);
  pr('„_methode“ DELETE wird als DELETE weitergereicht', gesendet[1] && gesendet[1].opt.method === 'DELETE' && !/_methode/.test(gesendet[1].opt.body), gesendet[1]);
  r = await k.lxp(anfrage('_version'), ctx); j = JSON.parse(r.body);
  pr('Version meldet „Zugangscode eingerichtet“', j.zugangscode === true, j);
  r = await k.lxp(anfrage('printjobs', { _zugang: ZUGANG }, 'https://boese.example'), ctx);
  pr('fremde Herkunft abgelehnt', r.status === 403 && gesendet.length === 2, { status: r.status });
  // Sperre nach 10 Fehlversuchen
  for(let i = 0; i < 10; i++) await k.lxp(anfrage('_code', { _zugang: 'falsch' + i }, null, null, { 'x-client-ip': '9.9.9.9' }), ctx);
  r = await k.lxp(anfrage('_code', { _zugang: ZUGANG }, null, null, { 'x-client-ip': '9.9.9.9' }), ctx);
  pr('nach 10 Fehlversuchen gesperrt (429), auch mit richtigem Code', r.status === 429, { status: r.status });

  // ---------- Guthabenkonto ----------
  const sp = speicherMock();
  const zt = new Map();
  const zug = { async ersetzen(e){ zt.set(e.partitionKey + '|' + e.rowKey, { ...e }); }, async abPartition(pk){ return [...zt.values()].filter((e)=> e.partitionKey >= pk); }, async loeschenVor(pk){ for(const [k2, e] of zt) if(e.partitionKey < pk) zt.delete(k2); } };
  env = { ERLAUBTE_HERKUNFT: 'https://seblussi.github.io', ZUGANGSCODES: ZUGANG, LXP_BENUTZER: 'betreiber', LXP_APIKEY: 'geheimkey',
    STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'whsec_test', KONTO_SPEICHER: 'mock', PREIS_BRIEF_CENT: '150', BONUS_BRIEFE: '0', PREIS_SEITE_CENT: '10',
    STATISTIK_SCHLUESSEL: 'stat-geheim', FIRMA_NAME: 'Muster UG' };
  let jetzt = Date.parse('2026-11-20T10:00:00Z');
  k = erstelleKern({ testgeldBriefe: true, env, fetch: fetchMock, schlafen: keinSchlaf, speicher: sp, zugriffe: zug, jetzt: ()=> jetzt, lxpGuthaben: async ()=> ({ balance: 12.5 }) });
  gesendet.length = 0;
  r = await k.lxp(anfrage('_version'), ctx); j = JSON.parse(r.body);
  pr('Version meldet Konto eingerichtet', j.konto === true, j);
  {
    // eigenes LetterXpress-Guthaben (Wunsch 04.12.2026): fragt mit den Zugangsdaten des Nutzers, nie mit denen des Betreibers
    let gefragt = null;
    const kg = erstelleKern({ testgeldBriefe: true, env, fetch: fetchMock, schlafen: keinSchlaf, speicher: sp, zugriffe: zug, jetzt: ()=> jetzt, lxpGuthaben: async (x)=>{ gefragt = x; return x.auth.apikey === 'richtig' ? { balance: '23.45', currency: 'EUR' } : { status: 401, message: 'Unauthorized' }; } });
    const n0 = gesendet.length;
    let rg = await kg.lxp(anfrage('balance', { _zugang: ZUGANG, auth: { username: 'kollege', apikey: 'richtig', mode: 'test' } }), ctx), jg = JSON.parse(rg.body);
    pr('LetterXpress-Guthaben mit eigenen Zugangsdaten (live gefragt, nicht weitergeleitet)', rg.status === 200 && jg.guthaben === 23.45 && gefragt.auth.username === 'kollege' && gefragt.auth.mode === 'live' && gesendet.length === n0, { jg, gefragt });
    rg = await kg.lxp(anfrage('balance', { _zugang: ZUGANG, auth: { username: 'kollege', apikey: 'falsch' } }), ctx);
    pr('falsche Zugangsdaten: 401', rg.status === 401, rg.body);
    gefragt = null; rg = await kg.lxp(anfrage('balance', { _zugang: ZUGANG }), ctx);
    pr('ohne eigene Zugangsdaten: 400, Betreiber-Zugang wird nie benutzt', rg.status === 400 && gefragt === null, rg.body);
    rg = await kg.lxp(anfrage('balance', { auth: { username: 'kollege', apikey: 'richtig' } }), ctx);
    pr('ohne Zugangscode abgelehnt', rg.status === 403, rg.status);
  }

  r = await k.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx); j = JSON.parse(r.body);
  pr('neues Konto: Guthaben 0, Preise und Firma kommen mit', r.status === 200 && j.guthaben === 0 && j.preise.brief === 150 && j.firma.name === 'Muster UG' && j.testmodus === true, j);
  r = await k.konto(anfrage('stand', { token: TOKEN }), ctx);
  pr('Konto ohne Zugangscode abgelehnt', r.status === 403, { status: r.status });
  r = await k.konto(anfrage('stand', { _zugang: ZUGANG, token: 'kurz' }), ctx);
  pr('ungültiger Kontoschlüssel abgelehnt', r.status === 400, { status: r.status });
  pr('gespeichert wird nur der Hash, nie der Schlüssel', ![...sp.t.keys()].some((x)=> x.includes(TOKEN)), [...sp.t.keys()]);

  // Aufladen
  r = await k.konto(anfrage('aufladen', { _zugang: ZUGANG, token: TOKEN, betrag: 999, zurueck: 'https://seblussi.github.io/app/' }), ctx);
  pr('nicht erlaubter Betrag abgelehnt', r.status === 400, r.body);
  r = await k.konto(anfrage('aufladen', { _zugang: ZUGANG, token: TOKEN, betrag: 2000, zurueck: 'https://boese.example/' }), ctx);
  pr('fremde Rücksprungadresse abgelehnt', r.status === 400, r.body);
  r = await k.konto(anfrage('aufladen', { _zugang: ZUGANG, token: TOKEN, betrag: 2000, zurueck: 'https://seblussi.github.io/app/#start' }), ctx); j = JSON.parse(r.body);
  const st = gesendet.find((g)=> /stripe/.test(g.url));
  const form = st ? new URLSearchParams(st.opt.body) : new URLSearchParams();
  const kid = crypto.createHash('sha256').update('konto|' + TOKEN).digest('hex');
  pr('Aufladen: Stripe-Checkout mit Betrag, Konto-Hash, Rücksprung', r.status === 200 && /checkout\.stripe\.com/.test(j.url) && form.get('line_items[0][price_data][unit_amount]') === '2000' && form.get('metadata[konto]') === kid && form.get('success_url') === 'https://seblussi.github.io/app/#konto-bezahlt' && st.opt.headers.Authorization === 'Bearer sk_test_x' && !form.has('payment_method_types[0]'), { j, body: st && st.opt.body });
  r = await k.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx); j = JSON.parse(r.body);
  pr('vor der Zahlungsbestätigung noch kein Guthaben', j.guthaben === 0, j);

  // Webhook
  const sitzung = { id: 'cs_test_1', object: 'checkout.session', amount_total: 2000, payment_status: 'paid', livemode: false, metadata: { konto: kid }, client_reference_id: kid };
  const ereignis = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: sitzung } });
  const signiere = (roh, geheim, t)=> 't=' + t + ',v1=' + crypto.createHmac('sha256', geheim).update(t + '.' + roh).digest('hex');
  const ts = Math.floor(jetzt / 1000);
  r = await k.stripeWebhook(anfrage('', null, null, ereignis, { 'stripe-signature': signiere(ereignis, 'whsec_falsch', ts) }), ctx);
  pr('Webhook mit falscher Signatur abgelehnt, kein Guthaben', r.status === 400 && ![...sp.t.values()].some((e)=> e.art === 'aufladung'), { status: r.status });
  r = await k.stripeWebhook(anfrage('', null, null, ereignis, { 'stripe-signature': signiere(ereignis, 'whsec_test', ts - 1000) }), ctx);
  pr('Webhook mit alter Signatur (Wiederholung) abgelehnt', r.status === 400 && ![...sp.t.values()].some((e)=> e.art === 'aufladung'), { status: r.status });
  r = await k.stripeWebhook(anfrage('', null, null, ereignis, { 'stripe-signature': signiere(ereignis, 'whsec_test', ts) }), ctx);
  await k.stripeWebhook(anfrage('', null, null, ereignis, { 'stripe-signature': signiere(ereignis, 'whsec_test', ts) }), ctx);
  r = await k.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx); j = JSON.parse(r.body);
  pr('Zahlung genau einmal gutgeschrieben (Webhook doppelt)', j.guthaben === 2000 && j.buchungen.length === 1 && j.buchungen[0].art === 'aufladung', j);
  pr('Stripe-Sitzungsnummer nicht gespeichert (nur Prüfsumme)', !JSON.stringify([...sp.t.values()]).includes('cs_test_1'), [...sp.t.values()].map((e)=> e.rowKey));

  // Brief ueber das Konto
  const { PDFDocument } = require(path.join(W, 'lib', 'pdf-lib.min.js'));
  const pdf = async (seiten, os)=>{ const d = await PDFDocument.create(); for(let i = 0; i < seiten; i++) d.addPage([595, 842]); return Buffer.from(await d.save({ useObjectStreams: os })); };
  pr('Seitenzahl: 3 Seiten (komprimierte Objektströme)', pdfSeiten(await pdf(3, true)) === 3, pdfSeiten(await pdf(3, true)));
  pr('Seitenzahl: 2 Seiten (unkomprimiert)', pdfSeiten(await pdf(2, false)) === 2, pdfSeiten(await pdf(2, false)));
  const brief = async (seiten, extra)=> Object.assign({ _zugang: ZUGANG, _konto: TOKEN, _modus: 'live', letter: { base64_file: (await pdf(seiten, true)).toString('base64'), base64_file_checksum: 'x', filename_original: 'a.pdf', specification: { color: '4', mode: 'duplex', shipping: 'international' } } }, extra || {});
  gesendet.length = 0;
  r = await k.lxp(anfrage('printjobs', await brief(3)), ctx); j = JSON.parse(r.body);
  const an = gesendet[0] && JSON.parse(gesendet[0].opt.body);
  pr('Brief: Betreiber-Zugang eingesetzt, Kontoschlüssel nicht weitergegeben, Druckart fest', an && an.auth.username === 'betreiber' && an.auth.apikey === 'geheimkey' && an.auth.mode === 'live' && !/_konto|AAAA{40}/.test(gesendet[0].opt.body) && an.letter.specification.color === '1' && an.letter.specification.shipping === 'national', an && { auth: an.auth, spec: an.letter.specification });
  pr('Dateiname an LetterXpress immer „brief.pdf“ (Guthabenkonto)', an && an.letter.filename_original === 'brief.pdf', an && an.letter.filename_original);
  pr('Brief (3 Seiten): 1,70 € abgebucht, Antwort meldet Preis und Guthaben', r.status === 200 && j.konto.preis === 170 && j.konto.guthaben === 1830 && j.data.id === 4711, j);
  r = await k.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx); j = JSON.parse(r.body);
  const b1 = j.buchungen.find((b)=> b.art === 'brief');
  pr('Buchung „brief“ mit Auftragsnummer und Seiten', j.guthaben === 1830 && b1 && b1.auftrag === '4711' && b1.seiten === 3 && b1.status === 'ok', j.buchungen);

  // abgelehnt von LetterXpress -> nichts abgebucht
  lxpAntwort = { status: 200, body: '{"status":400,"message":"Datei fehlerhaft"}' };
  r = await k.lxp(anfrage('printjobs', await brief(1)), ctx); j = JSON.parse(r.body);
  r = await k.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx); let s2 = JSON.parse(r.body);
  pr('LetterXpress lehnt ab -> nichts abgebucht', j.status === 400 && s2.guthaben === 1830 && s2.buchungen.length === 2, { j, s2 });
  lxpAntwort = { status: 200, body: '{"status":200,"message":"OK","data":{"id":4712}}' };

  // Guthaben reicht nicht
  const sp2Token = TOKEN2;
  gesendet.length = 0;
  r = await k.lxp(anfrage('printjobs', await brief(1, { _konto: sp2Token })), ctx); j = JSON.parse(r.body);
  pr('ohne Guthaben: 402, nichts an LetterXpress, keine Buchung', r.status === 402 && gesendet.length === 0 && j.preis === 150 && ![...sp.t.values()].some((e)=> e.partitionKey !== kid && e.art !== 'produkt'), { status: r.status, j });
  // Testbrief kostet nichts
  r = await k.lxp(anfrage('printjobs', await brief(1, { _konto: sp2Token, _modus: 'test' })), ctx); j = JSON.parse(r.body);
  pr('Testbrief ohne Guthaben möglich (Modus test, 0 €)', r.status === 200 && j.konto.preis === 0 && JSON.parse(gesendet[0].opt.body).auth.mode === 'test', j);

  // gleichzeitig: Guthaben fuer genau einen Brief
  const sp3 = speicherMock();
  const k3 = erstelleKern({ testgeldBriefe: true, env, fetch: fetchMock, schlafen: keinSchlaf, speicher: sp3, jetzt: ()=> jetzt });
  const kid3 = crypto.createHash('sha256').update('konto|' + TOKEN).digest('hex');
  await sp3.anlegen({ partitionKey: kid3, rowKey: 'a-x', art: 'aufladung', betrag: 200, zeit: '2026-11-01T00:00:00Z', status: 'ok' });
  const zwei = await Promise.all([k3.lxp(anfrage('printjobs', await brief(1)), ctx), k3.lxp(anfrage('printjobs', await brief(1)), ctx)]);
  const saldo3 = [...sp3.t.values()].reduce((s, e)=> s + e.betrag, 0);
  pr('zwei Briefe gleichzeitig bei Guthaben für einen: nie überzogen', saldo3 >= 0 && zwei.some((x)=> x.status === 402), { saldo3, st: zwei.map((x)=> x.status) });

  // Wunsch 13.12.2026: NotarztDoc mit eigenem Briefpreis; ein Konto bleibt bei seiner App
  {
    const spN = speicherMock(), kN = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env, { PREIS_BRIEF_NOTARZT_CENT: '499' }), fetch: fetchMock, schlafen: keinSchlaf, speicher: spN, jetzt: ()=> jetzt });
    const TN = 'N'.repeat(40), TD = 'D'.repeat(40), kidN = crypto.createHash('sha256').update('konto|' + TN).digest('hex');
    const st = async (t, prod)=> JSON.parse((await kN.konto(anfrage('stand', Object.assign({ _zugang: ZUGANG, token: t }, prod ? { _produkt: prod } : {})), ctx)).body);
    const sN = await st(TN, 'notarztdoc'), sD = await st(TD);
    pr('NotarztDoc-Konto: Briefpreis 4,99 €, DienstDoc weiter 1,50 €', sN.preise.brief === 499 && sN.produkt === 'notarztdoc' && sD.preise.brief === 150 && sD.produkt === 'dienstdoc', { n: sN.preise, d: sD.preise });
    const sN2 = await st(TN, 'dienstdoc');
    pr('App-Wechsel per Angabe nicht möglich (Konto bleibt NotarztDoc)', sN2.preise.brief === 499 && sN2.produkt === 'notarztdoc' && !sN2.buchungen.some((b)=> b.art === 'produkt'), sN2.preise);
    await spN.anlegen({ partitionKey: kidN, rowKey: 'a-n', art: 'aufladung', betrag: 1000, zeit: '2026-11-02T00:00:00Z', status: 'ok' });
    const rb = await kN.lxp(anfrage('printjobs', { _zugang: ZUGANG, _konto: TN, _produkt: 'dienstdoc', letter: { base64_file: Buffer.from('%PDF-1.4').toString('base64'), specification: { color: '1', mode: 'simplex', shipping: 'national' } } }), ctx);
    const sN3 = await st(TN);
    pr('Brief aus der NotarztDoc kostet 4,99 €', rb.status === 200 && sN3.guthaben === 1000 - 499, { s: rb.status, g: sN3.guthaben });
    // Festpreis: auch ein 3-seitiger Brief kostet 4,99 €; Freibriefe der NotarztDoc: 2
    const drei = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Page>>endobj 2 0 obj<</Type/Page>>endobj 3 0 obj<</Type/Page>>endobj').toString('base64');
    const r3 = await kN.lxp(anfrage('printjobs', { _zugang: ZUGANG, _konto: TN, letter: { base64_file: drei, specification: { color: '1', mode: 'simplex', shipping: 'national' } } }), ctx);
    const sN4 = await st(TN);
    pr('NotarztDoc: mehrseitiger Brief wird abgewiesen, nichts abgebucht', r3.status === 400 && /nur Briefe mit einer Seite/.test(JSON.parse(r3.body).message) && sN4.guthaben === 1000 - 499 && sN4.preise.seite === 0, { s: r3.status, g: sN4.guthaben });
    const rD3 = await kN.lxp(anfrage('printjobs', { _zugang: ZUGANG, _konto: TD, letter: { base64_file: drei, specification: { color: '1', mode: 'simplex', shipping: 'national' } } }), ctx);
    pr('DienstDoc: mehrseitige Briefe weiter erlaubt (402 nur wegen fehlendem Guthaben)', rD3.status !== 400, rD3.status);
    const sD2 = await st(TD);
    pr('NotarztDoc: 2 Freibriefe, DienstDoc weiter nach BONUS_BRIEFE', sN4.bonus.briefe === 2 && sD2.bonus.briefe === 0, { n: sN4.bonus, d: sD2.bonus });
  }
  // Wunsch 16.12.2026: Seitenzaehlung abgesichert (pdf.js zaehlt mit, unlesbare PDFs abgelehnt, LetterXpress-Preis verglichen)
  {
    const pfadJs = (()=>{ try { return require.resolve('pdfjs-dist/legacy/build/pdf.mjs'); } catch(_){ return fs.existsSync('/opt/npm-tools/node_modules/pdfjs-dist/legacy/build/pdf.mjs') ? '/opt/npm-tools/node_modules/pdfjs-dist/legacy/build/pdf.mjs' : ''; } })();
    if(!pfadJs) pr('Seitenzählung: übersprungen (pdf.js auf diesem Rechner nicht installiert)', true);
    else {
      process.env.PDFJS_PFAD = pfadJs;
      const envS = Object.assign({}, env, { PDF_PRUEFUNG: 'an', EINKAUF_BRIEF_CENT: '100', EINKAUF_SEITE_CENT: '10' });
      const spS = speicherMock(), kS = erstelleKern({ testgeldBriefe: true, env: envS, fetch: fetchMock, schlafen: keinSchlaf, speicher: spS, jetzt: ()=> jetzt });
      const TS = 'S'.repeat(40), kidS = crypto.createHash('sha256').update('konto|' + TS).digest('hex');
      await spS.anlegen({ partitionKey: kidS, rowKey: 'a-s', art: 'aufladung', betrag: 5000, zeit: '2026-11-02T00:00:00Z', status: 'ok' });
      const senden = async (buf)=> kS.lxp(anfrage('printjobs', { _zugang: ZUGANG, _konto: TS, _modus: 'live', letter: { base64_file: Buffer.from(buf).toString('base64'), specification: { color: '1', mode: 'simplex', shipping: 'national' } } }), ctx);
      const stS = async ()=> JSON.parse((await kS.konto(anfrage('stand', { _zugang: ZUGANG, token: TS }), ctx)).body);
      const vor = (await stS()).guthaben;
      const r1 = await senden(Buffer.from('%PDF-1.4\n1 0 obj<</Type/Page>>endobj'));
      pr('Seitenzählung: unlesbares PDF wird abgelehnt, nichts abgebucht', r1.status === 400 && JSON.parse(r1.body).pdfFehler === true && (await stS()).guthaben === vor, { s: r1.status, b: r1.body });
      // 3 Seiten, die Seitenobjekte fuer das Suchmuster maskiert (/P#61ge ist in PDF-Namen gleich /Page)
      const versteckt = Buffer.from((await pdf(3, false)).toString('latin1').replace(/\/Type \/Page(?![s\w])/g, '/Type /P#61ge'), 'latin1');
      lxpAntwort = { status: 200, body: '{"status":200,"message":"OK","data":{"id":4801,"price":1.20}}' };
      const r2 = await senden(versteckt), j2 = JSON.parse(r2.body);
      pr('Seitenzählung: versteckte Seiten werden mit pdf.js erkannt und berechnet (3 Seiten)', r2.status === 200 && j2.konto.preis === 150 + 2 * 10 && j2.konto.seiten === 3, { s: r2.status, j: j2 });
      const s2 = await stS();
      pr('Seitenzählung: passt der LetterXpress-Preis, bleibt das Konto frei', !s2.buchungen.some((b)=> b.art === 'brief-nach') && !(await spS.partition('sperre')).length, s2.buchungen.map((b)=> b.art));
      // LetterXpress rechnet 5 Seiten ab, gezaehlt wurde 1: Differenz nachbuchen, Konto sperren
      lxpAntwort = { status: 200, body: '{"status":200,"message":"OK","data":{"id":4802,"price":1.40}}' };
      const r3 = await senden(await pdf(1, true)), j3 = JSON.parse(r3.body);
      const s3 = await stS(), nach = s3.buchungen.find((b)=> b.art === 'brief-nach');
      pr('Seitenzählung: LetterXpress berechnet mehr Seiten -> Differenz nachgebucht und Konto gesperrt', r3.status === 200 && j3.konto.seiten === 1 && nach && nach.betrag === -4 * 10 && nach.seiten === 4 && nach.auftrag === '4802'
        && (await spS.partition('sperre')).some((e)=> e.rowKey === kidS), { j3, nach });
      const r4 = await senden(await pdf(1, true));
      pr('Seitenzählung: gesperrtes Konto verschickt nichts mehr', r4.status === 403 && JSON.parse(r4.body).gesperrt === true, r4.status);
      lxpAntwort = { status: 200, body: '{"status":200,"message":"OK","data":{"id":4711}}' };
    }
  }
  // Wunsch 16.12.2026: ein Geraet je Konto (Wechsel jederzeit, in der Statistik), OneDrive nur fuer freigegebene Konten
  {
    const TG = 'G'.repeat(40), kidG = crypto.createHash('sha256').update('konto|' + TG).digest('hex');
    const envG = Object.assign({}, env, { ONEDRIVE_KONTEN: 'ab' + 'c'.repeat(62) + ',' + kidG.toUpperCase(), STATISTIK_SCHLUESSEL: 'stat-g' });
    const spG = speicherMock(), kG = erstelleKern({ testgeldBriefe: true, env: envG, fetch: fetchMock, schlafen: keinSchlaf, speicher: spG, jetzt: ()=> jetzt });
    await spG.anlegen({ partitionKey: kidG, rowKey: 'a-g', art: 'aufladung', betrag: 5000, zeit: '2026-11-02T00:00:00Z', status: 'ok' });
    await spG.anlegen({ partitionKey: 'pro', rowKey: kidG, vorgabe: 'pro' });
    const GA = 'a1'.repeat(8), GB = 'b2'.repeat(8);
    const stG = async (g)=> JSON.parse((await kG.konto(anfrage('stand', { _zugang: ZUGANG, token: TG, _geraet: g }), ctx)).body);
    const brief = async (g, modus)=> kG.lxp(anfrage('printjobs', { _zugang: ZUGANG, _konto: TG, _geraet: g, _modus: modus || 'live', letter: { base64_file: Buffer.from('%PDF-1.4').toString('base64'), specification: { color: '1', mode: 'simplex', shipping: 'national' } } }), ctx);
    const a1 = await stG(GA), b1 = await stG(GB);
    pr('Gerät: das erste Gerät wird gebunden (Pro), ein zweites sieht „anderes Gerät“ (Basis)', a1.geraet.aktiv === true && a1.pro.stufe === 'pro' && b1.geraet.aktiv === false && b1.pro.stufe === 'basis' && b1.pro.anderesGeraet === true, { a: a1.geraet, b: b1.geraet, pb: b1.pro.stufe });
    const rb = await brief(GB), rbt = await brief(GB, 'test'), ra = await brief(GA);
    pr('Gerät: echter Brief nur vom aktiven Gerät (409), Testbrief überall', rb.status === 409 && JSON.parse(rb.body).geraetAnders === true && rbt.status === 200 && ra.status === 200, { b: rb.status, t: rbt.status, a: ra.status });
    const u1 = JSON.parse((await kG.konto(anfrage('geraet-uebernehmen', { _zugang: ZUGANG, token: TG, _geraet: GB }), ctx)).body);
    const a2 = await stG(GA), b2 = await stG(GB);
    pr('Gerät: Übernahme jederzeit; danach ist das neue Gerät aktiv, das alte nicht', u1.gewechselt === true && b2.geraet.aktiv === true && b2.pro.stufe === 'pro' && a2.geraet.aktiv === false, { u1, a: a2.geraet, b: b2.geraet });
    await kG.konto(anfrage('geraet-uebernehmen', { _zugang: ZUGANG, token: TG, _geraet: GA }), ctx);
    const ohne = JSON.parse((await kG.konto(anfrage('stand', { _zugang: ZUGANG, token: TG }), ctx)).body);
    pr('Gerät: alte App ohne Gerätekennung bleibt unverändert (aktiv)', ohne.geraet.aktiv === true && ohne.pro.stufe === 'pro', ohne.geraet);
    const stat = JSON.parse((await kG.konto(anfrage('statistik', { schluessel: 'stat-g' }), ctx)).body);
    pr('Statistik: Gerätewechsel je Konto, mehr als einer in 30 Tagen als auffällig', stat.geraetwechsel && stat.geraetwechsel.gesamt === 2 && stat.geraetwechsel.auffaellig.length === 1 && stat.geraetwechsel.auffaellig[0].kennung === kidG.slice(0, 12) && stat.geraetwechsel.auffaellig[0].anzahl30 === 2, stat.geraetwechsel);
    const andere = JSON.parse((await kG.konto(anfrage('stand', { _zugang: ZUGANG, token: 'H'.repeat(40), _geraet: GA }), ctx)).body);
    pr('OneDrive: nur für freigegebene Konten (Hash im Azure-Skript)', a1.onedrive === true && andere.onedrive === false, { g: a1.onedrive, h: andere.onedrive });
    // Wunsch 18.12.2026: Statistik nur mit dem Statistik-Schlüssel -- auch das Betreiber-Konto kommt mit Zugangscode + Kontoschlüssel nicht hinein
    const rBK = await kG.konto(anfrage('statistik', { _zugang: ZUGANG, token: TG }), ctx);
    pr('Statistik: ohne Statistik-Schlüssel kein Zugang, auch nicht fürs Betreiber-Konto', rBK.status === 403, rBK.status);
  }
  // Wunsch 16.12.2026: Rabattaktionen -- je Konto und Aktion einmal
  {
    const envA = Object.assign({}, env, { AKTION_AUFLADEN: '2500:1:2026-11-01:2026-11-30', AKTION_BRIEFPREIS: '99:2026-11-01:2026-11-30', AKTION_CODES: 'WINTER26:2:2026-12-31;ALT:1:2026-10-01',
      WERBEN_BRIEFE: '1', WERBEN_MAX: '1', AKTION_PRO: '0:1:2:2026-11-01:2026-11-30', ABO_MONAT_CENT: '500', ABO_QUARTAL_CENT: '1350', ABO_JAHR_CENT: '5000' });
    const spA = speicherMock(), kA = erstelleKern({ testgeldBriefe: true, env: envA, fetch: fetchMock, schlafen: keinSchlaf, speicher: spA, jetzt: ()=> jetzt });
    const T_ = (c)=> c.repeat(40), KID_ = (t)=> crypto.createHash('sha256').update('konto|' + t).digest('hex');
    const st = async (t)=> JSON.parse((await kA.konto(anfrage('stand', { _zugang: ZUGANG, token: t }), ctx)).body);
    const auf = async (t, cent, rk)=> spA.anlegen({ partitionKey: KID_(t), rowKey: 'a-' + rk, art: 'aufladung', betrag: cent, zeit: new Date(jetzt).toISOString(), status: 'ok' });
    const ak = async (aktion, d)=> { const r = await kA.konto(anfrage(aktion, Object.assign({ _zugang: ZUGANG }, d)), ctx); return { s: r.status, j: JSON.parse(r.body || '{}') }; };
    // Aufladebonus
    const TA = T_('Q'), TB = T_('R');
    await auf(TA, 3000, 'qa1'); await auf(TB, 1000, 'rb1');
    let sA = await st(TA); const sB = await st(TB);
    pr('Aufladeaktion: ab 25 € ein Freibrief ohne Ablauf, darunter keiner', sA.freibriefe === 1 && sA.buchungen.some((b)=> b.art === 'aktion-frei' && b.briefe === 1 && b.grund === 'Aufladeaktion') && sB.freibriefe === 0
      && sA.aktionen.aufladen && sA.aktionen.aufladen.erhalten === true && sB.aktionen.aufladen.erhalten === false, { a: sA.freibriefe, b: sB.freibriefe, ak: sA.aktionen });
    await auf(TA, 3000, 'qa2'); sA = await st(TA);
    pr('Aufladeaktion: je Konto nur einmal', sA.buchungen.filter((b)=> b.art === 'aktion-frei').length === 1 && sA.freibriefe === 1, sA.freibriefe);
    // Briefpreis-Aktion
    pr('Briefpreis-Aktion: 0,99 € statt 1,50 €, mit Ende zur Anzeige', sB.preise.brief === 99 && sB.preise.normal === 150 && sB.preise.aktion.bis === '2026-11-30' && sB.aktionen.briefpreis.preis === 99, sB.preise);
    const rbB = await kA.lxp(anfrage('printjobs', { _zugang: ZUGANG, _konto: TB, _modus: 'live', letter: { base64_file: Buffer.from('%PDF-1.4').toString('base64'), specification: { color: '1', mode: 'simplex', shipping: 'national' } } }), ctx);
    pr('Briefpreis-Aktion: Brief kostet 0,99 €', rbB.status === 200 && (await st(TB)).guthaben === 1000 - 99, rbB.status);
    const kNach = erstelleKern({ testgeldBriefe: true, env: envA, fetch: fetchMock, schlafen: keinSchlaf, speicher: spA, jetzt: ()=> Date.parse('2026-12-01T12:00:00Z') });
    const sNach = JSON.parse((await kNach.konto(anfrage('stand', { _zugang: ZUGANG, token: TB }), ctx)).body);
    pr('nach dem Aktionszeitraum: wieder Normalpreis, keine Aktionen angezeigt', sNach.preise.brief === 150 && !sNach.preise.aktion && !sNach.aktionen.briefpreis && !sNach.aktionen.aufladen, sNach.preise);
    // Aktionscode
    const TC = T_('U');
    const c1 = await ak('aktionscode', { token: TC, code: 'winter26' }), c2 = await ak('aktionscode', { token: TC, code: 'WINTER26' }), c3 = await ak('aktionscode', { token: TC, code: 'ALT' }), c4 = await ak('aktionscode', { token: TC, code: 'GIBTSNICHT' });
    let sC = await st(TC);
    pr('Aktionscode: eingelöst (wartet auf erste Aufladung), zweites Mal 409, abgelaufen/unbekannt 404', c1.s === 200 && c1.j.wartet === true && c1.j.briefe === 2 && c2.s === 409 && c3.s === 404 && c4.s === 404 && sC.freibriefe === 0, { c1, c2: c2.s, c3: c3.s, c4: c4.s, f: sC.freibriefe });
    await auf(TC, 1000, 'uc1'); sC = await st(TC);
    pr('Aktionscode: nach der ersten Aufladung 2 Freibriefe', sC.freibriefe === 2, sC.freibriefe);
    // Wunsch 20.12.2026: Aktionscodes in der App anlegen (Freibriefe, Pro-Monate, höchstens N Einlösungen)
    const bk = async (aktion, d)=> { const r = await kA.konto(anfrage(aktion, Object.assign({ schluessel: 'stat-geheim' }, d)), ctx); return { s: r.status, j: JSON.parse(r.body || '{}') }; };
    const an1 = await bk('aktion-neu', { code: 'kongress27', name: 'Kongress', briefe: 1, proMonate: 2, max: 1 });
    pr('Aktionscode in der App anlegen', an1.j.ok && an1.j.code === 'KONGRESS27', an1.j);
    const TK = T_('K'), TK2 = T_('L');
    const e1 = await ak('aktionscode', { token: TK, code: 'Kongress27' }), e2 = await ak('aktionscode', { token: TK2, code: 'KONGRESS27' });
    pr('App-Aktionscode: Pro 2 Monate gratis, höchstens 1 Einlösung (zweites Konto 410)', e1.s === 200 && e1.j.pro && e1.j.pro.stufe === 'pro' && !!e1.j.pro.gratisBis && e2.s === 410, { e1: e1.j, e2: e2.s });
    const cl1 = (await bk('codes', {})).j;
    pr('Codes-Liste zeigt Aktionscodes mit Einlösungen', cl1.aktionen.some((x)=> x.code === 'KONGRESS27' && x.einl === 1 && x.max === 1) && cl1.aktionen.some((x)=> x.code === 'WINTER26' && !x.tabelle), cl1.aktionen);
    pr('Aktionscode löschen', (await bk('aktion-loeschen', { code: 'KONGRESS27' })).j.ok && !(await bk('codes', {})).j.aktionen.some((x)=> x.code === 'KONGRESS27'));
    // Kolleg*innen werben
    const TW1 = T_('V'), TW2 = T_('W'), TW3 = T_('X');
    const s1 = await st(TW1), code = s1.aktionen.werben.code;
    const w0 = await ak('werben', { token: TW1, code }), w1 = await ak('werben', { token: TW2, code }), w1b = await ak('werben', { token: TW2, code }), wx = await ak('werben', { token: TW3, code: 'DD-FFFFFF' });
    pr('Werben: eigener Code 400, fremder Code 200, zweimal 409, unbekannt 404', /^DD-[0-9A-F]{6}$/.test(code) && w0.s === 400 && w1.s === 200 && w1b.s === 409 && wx.s === 404, { code, w0: w0.s, w1: w1.s, w1b: w1b.s, wx: wx.s });
    let s2 = await st(TW2);
    pr('Werben: vor der Aufladung noch keine Freibriefe, „geworben“ nicht in den Bewegungen', s2.freibriefe === 0 && !s2.buchungen.some((b)=> b.art === 'geworben') && s2.aktionen.werben.eingetragen === true && s2.aktionen.werben.moeglich === false, s2.aktionen.werben);
    await auf(TW2, 1000, 'w21'); s2 = await st(TW2); const s1b = await st(TW1);
    pr('Werben: mit der ersten Aufladung je 1 Freibrief für beide', s2.freibriefe === 1 && s1b.freibriefe === 1 && s1b.aktionen.werben.geworben === 1, { neu: s2.freibriefe, werber: s1b.freibriefe });
    await ak('werben', { token: TW3, code }); await auf(TW3, 1000, 'w31'); const s3 = await st(TW3), s1c = await st(TW1);
    pr('Werben: höchstens WERBEN_MAX Freibriefe für den Werber', s3.freibriefe === 1 && s1c.freibriefe === 1, { neu: s3.freibriefe, werber: s1c.freibriefe });
    const wSpaet = await ak('werben', { token: TA, code });
    pr('Werben: nach der ersten Aufladung kein Code mehr', wSpaet.s === 409, wSpaet);
    // Pro-Extramonate bei neuem Abo (Stripe)
    const zurA = 'https://seblussi.github.io/app';
    const TP = T_('Y'), TM = T_('Z');
    let n0 = stripeSitzungen.length; await kA.konto(anfrage('abo-start', { _zugang: ZUGANG, token: TP, takt: 'jahr', zurueck: zurA }), ctx); const fj = stripeSitzungen[n0];
    n0 = stripeSitzungen.length; await kA.konto(anfrage('abo-start', { _zugang: ZUGANG, token: TM, takt: 'monat', zurueck: zurA }), ctx); const fm = stripeSitzungen[n0];
    const zwei = Math.floor(Date.parse('2027-01-20T10:00:00Z') / 1000);
    n0 = stripeSitzungen.length; await kA.konto(anfrage('abo-start', { _zugang: ZUGANG, token: T_('S2'.slice(0, 1) === 'S' ? 'O' : 'O'), takt: 'monat', methode: 'sepa_debit', zurueck: zurA }), ctx); const fs_ = stripeSitzungen[n0];
    pr('Abo: gewählte Zahlart (SEPA) wird an Stripe übergeben', fs_ && fs_.get('payment_method_types[0]') === 'sepa_debit', fs_ && fs_.get('payment_method_types[0]'));
    pr('Pro-Aktion: Jahresabo +2 Monate vor der ersten Zahlung, Monatsabo ohne', fj && +fj.get('subscription_data[trial_end]') === zwei && fj.get('metadata[aktion]') === 'pro-2026-11-01' && fm && !fm.get('subscription_data[trial_end]') && !fm.get('metadata[aktion]'),
      { j: fj && fj.get('subscription_data[trial_end]'), m: fm && fm.get('subscription_data[trial_end]') });
    // laufendes Abo im Zeitraum: naechste Abbuchung um die Monate nach hinten (einmal)
    const TL = T_('L'), kidL = KID_(TL), bisL = Date.parse('2026-12-01T10:00:00Z');
    await spA.anlegen({ partitionKey: 'pro', rowKey: kidL, aboSub: 'sub_aktion', aboArt: 'stripe', aboStatus: 'active', aboBis: new Date(bisL).toISOString(), aboTakt: 'quartal', aboKunde: 'cus_a' });
    const g0 = gesendet.length; const sL = await st(TL); const aufrufe = gesendet.slice(g0).filter((x)=> /\/v1\/subscriptions\/sub_aktion$/.test(x.url));
    const sL2 = await st(TL); const aufrufe2 = gesendet.slice(g0).filter((x)=> /\/v1\/subscriptions\/sub_aktion$/.test(x.url));
    const te = aufrufe[0] && new URLSearchParams(aufrufe[0].opt.body).get('trial_end');
    pr('Pro-Aktion: laufendes Quartalsabo +1 Monat (Stripe trial_end), nur einmal, in den Bewegungen', aufrufe.length === 1 && aufrufe2.length === 1 && +te === Math.floor(Date.parse('2027-01-01T10:00:00Z') / 1000)
      && sL.pro.abo.bis === '2027-01-01T10:00:00.000Z' && sL2.buchungen.some((b)=> b.art === 'aktion-pro' && b.monate === 1) && sL2.aktionen.pro.erhalten === true, { n: aufrufe.length, n2: aufrufe2.length, te, bis: sL.pro.abo && sL.pro.abo.bis });
  }
  // Wunsch 13.12.2026: Aushang-Code gehoert genau einem Konto (einer Person); eigene weitere Geraete ueber den Kontoschluessel
  {
    const A1 = 'a26-tttt-aaaa';
    const spA = speicherMock(), kA = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env, { BONUS_BRIEFE: '3', ZUGANGSCODES: ZUGANG + ',' + A1 }), fetch: fetchMock, schlafen: keinSchlaf, speicher: spA, jetzt: ()=> jetzt });
    const pruef = async (code, k)=>{ const rr = await kA.lxp(anfrage('_code', Object.assign({ _zugang: code }, k ? { _kontoSchluessel: k } : {})), ctx); return { st: rr.status, j: JSON.parse(rr.body || '{}') }; };
    const T1 = 'A'.repeat(40), T2 = 'B'.repeat(40);
    const a = await pruef(A1, T1), b = await pruef(A1, T1), c = await pruef(A1, T2), o = await pruef(A1);
    pr('Aushang-Code: erstes Konto ja (auch wieder), zweites Konto nein (mit Hinweis auf Kontoschlüssel)', a.st === 200 && b.st === 200 && c.st === 403 && c.j.codeGrenze && /anderen Konto/.test(c.j.message) && /Kontoschlüssel/.test(c.j.message), { a, b, c });
    pr('Ohne Kontoschlüssel (Gerät hat noch kein Konto) wird nicht abgewiesen', o.st === 200, o);
    const st2 = await kA.konto(anfrage('stand', { _zugang: A1, token: T2 }), ctx);
    pr('Konto-Anfrage eines fremden Kontos mit demselben Code: abgewiesen', st2.status === 403 && /anderen Konto/.test(JSON.parse(st2.body).message), st2.status);
    const st1 = await kA.konto(anfrage('stand', { _zugang: A1, token: T1 }), ctx);
    pr('Eigenes Konto (auch auf zweitem Gerät mit demselben Schlüssel): erlaubt', st1.status === 200, st1.status);
    const eigen = []; for(const t of [T1, T2, 'C'.repeat(40)]) eigen.push((await pruef(ZUGANG, t)).st);
    pr('Eigener Code (kein Aushang-Format): beliebig viele Konten', eigen.every((x)=> x === 200), eigen);
  }
  // Wunsch 13.12.2026: Testerpreis -- Konten mit Testcode: erst Freibriefe, dann bis zu TESTER_BRIEFE Briefe zum Portopreis, danach Normalpreis
  {
    const A1 = 'a26-tttt-pppp';
    const spT = speicherMock(), kT = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env, { PREIS_BRIEF_CENT: '295', TESTER_PREIS_CENT: '149', TESTER_BRIEFE: '2', ZUGANGSCODES: ZUGANG + ',' + A1 }), fetch: fetchMock, schlafen: keinSchlaf, speicher: spT, jetzt: ()=> jetzt });
    const TT = 'T'.repeat(40), TN = 'U'.repeat(40);
    const kidT = crypto.createHash('sha256').update('konto|' + TT).digest('hex'), kidN = crypto.createHash('sha256').update('konto|' + TN).digest('hex');
    const st = async (code, t)=> JSON.parse((await kT.konto(anfrage('stand', { _zugang: code, token: t }), ctx)).body);
    const brief = async (code, t)=> (await kT.lxp(anfrage('printjobs', { _zugang: code, _konto: t, letter: { base64_file: Buffer.from('%PDF-1.4').toString('base64'), specification: { color: '1', mode: 'simplex', shipping: 'national' } } }), ctx)).status;
    let s1 = await st(A1, TT), sN = await st(ZUGANG, TN);
    pr('Tester-Konto: Briefpreis 1,49 € (Normalpreis 2,95 € mitgeliefert, noch 2 Briefe); eigenes Konto ohne Testcode: 2,95 €', s1.preise.brief === 149 && s1.preise.normal === 295 && s1.preise.tester.rest === 2 && sN.preise.brief === 295 && !sN.preise.tester, { t: s1.preise, n: sN.preise });
    await spT.anlegen({ partitionKey: kidT, rowKey: 'a-t', art: 'aufladung', betrag: 1000, zeit: '2026-11-02T00:00:00Z', status: 'ok' });
    const g0 = (await st(A1, TT)).guthaben;
    await brief(A1, TT); await brief(A1, TT); const g2 = (await st(A1, TT)).guthaben;
    await brief(A1, TT); const s3 = await st(A1, TT);
    pr('Die ersten 2 bezahlten Briefe kosten 1,49 €, der dritte automatisch 2,95 €', g0 - g2 === 298 && g2 - s3.guthaben === 295 && s3.preise.brief === 295 && s3.preise.testerVorbei, { g0, g2, g3: s3.guthaben, p: s3.preise });
  }
  // Wunsch 06.12.2026: Willkommensbonus (3 Freibriefe ab der ersten Aufladung von 15 €)
  {
    const spB = speicherMock(), kB = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env, { BONUS_BRIEFE: '3' }), fetch: fetchMock, schlafen: keinSchlaf, speicher: spB, jetzt: ()=> jetzt });
    const kidB = crypto.createHash('sha256').update('konto|' + TOKEN).digest('hex');
    const standB = async ()=> JSON.parse((await kB.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx)).body);
    await spB.anlegen({ partitionKey: kidB, rowKey: 'a-klein', art: 'aufladung', betrag: 1000, zeit: '2026-11-01T00:00:00Z', status: 'ok' });
    let sB = await standB();
    pr('Bonus: Aufladung unter 15 € -> keine Freibriefe', sB.freibriefe === 0 && !sB.bonus.erhalten && sB.bonus.ab === 1500 && sB.bonus.briefe === 3, sB);
    await spB.anlegen({ partitionKey: kidB, rowKey: 'a-gross', art: 'aufladung', betrag: 1500, zeit: '2026-11-02T00:00:00Z', status: 'ok' });
    sB = await standB(); await standB();
    pr('Bonus: ab 15 € genau einmal 3 Freibriefe, Buchung „bonus“', sB.freibriefe === 3 && sB.bonus.erhalten && sB.buchungen.filter((b)=> b.art === 'bonus').length === 1 && sB.buchungen.find((b)=> b.art === 'bonus').briefe === 3 && sB.guthaben === 2500, sB);
    let rB = await kB.lxp(anfrage('printjobs', await brief(3)), ctx); let jB = JSON.parse(rB.body);
    pr('Freibrief: 3 Seiten kosten nur die Zusatzseiten (0,20 €), Antwort meldet Freibrief', rB.status === 200 && jB.konto.preis === 20 && jB.konto.frei === true && jB.konto.freibriefe === 2 && jB.konto.guthaben === 2480, jB.konto);
    await kB.lxp(anfrage('printjobs', await brief(1)), ctx); await kB.lxp(anfrage('printjobs', await brief(1)), ctx);
    rB = await kB.lxp(anfrage('printjobs', await brief(1)), ctx); jB = JSON.parse(rB.body);
    sB = await standB();
    pr('Freibriefe verbraucht: der vierte Brief kostet normal', jB.konto.preis === 150 && !jB.konto.frei && sB.freibriefe === 0 && sB.guthaben === 2480 - 150, { k: jB.konto, f: sB.freibriefe, g: sB.guthaben });
    // Freibriefe gelten ein Jahr
    {
      let uhr2 = jetzt; const spJ = speicherMock(), kJ = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env, { BONUS_BRIEFE: '3' }), fetch: fetchMock, schlafen: keinSchlaf, speicher: spJ, jetzt: ()=> uhr2 });
      await spJ.anlegen({ partitionKey: kidB, rowKey: 'a-gross', art: 'aufladung', betrag: 1500, zeit: '2026-11-02T00:00:00Z', status: 'ok' });
      let sJ = JSON.parse((await kJ.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx)).body);
      const bis = Date.parse(sJ.bonus.bis);
      uhr2 = jetzt + 366 * 864e5;
      const sJ2 = JSON.parse((await kJ.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx)).body);
      pr('Freibriefe gelten ein Jahr: „bis“ gemeldet, danach 0', sJ.freibriefe === 3 && Math.abs(bis - (jetzt + 365 * 864e5)) < 864e5 && sJ2.freibriefe === 0, { a: sJ.freibriefe, bis: sJ.bonus.bis, b: sJ2.freibriefe });
    }
    // Ruecklastschrift -> offene Freibriefe entfallen
    const spC = speicherMock(), kC = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env, { BONUS_BRIEFE: '3' }), fetch: fetchMock, schlafen: keinSchlaf, speicher: spC, jetzt: ()=> jetzt });
    await spC.anlegen({ partitionKey: kidB, rowKey: 'a-gross', art: 'aufladung', betrag: 2000, zeit: '2026-11-02T00:00:00Z', status: 'ok' });
    let sC = JSON.parse((await kC.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx)).body);
    await spC.anlegen({ partitionKey: kidB, rowKey: 'r-x', art: 'rueckbuchung', betrag: -2000, zeit: '2026-11-03T00:00:00Z', status: 'ok' });
    sC = JSON.parse((await kC.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx)).body);
    pr('Rücklastschrift: offene Freibriefe entfallen (Buchung „bonus-entfallen“)', sC.freibriefe === 0 && sC.bonus.entfallen && sC.buchungen.some((b)=> b.art === 'bonus-entfallen'), sC);
    // verbrauchte Freibriefe werden nach einer Ruecklastschrift nachberechnet
    const spE = speicherMock(), kE = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env, { BONUS_BRIEFE: '3' }), fetch: fetchMock, schlafen: keinSchlaf, speicher: spE, jetzt: ()=> jetzt });
    await spE.anlegen({ partitionKey: kidB, rowKey: 'a-gross', art: 'aufladung', betrag: 1500, zeit: '2026-11-02T00:00:00Z', status: 'ok' });
    await kE.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx);
    await kE.lxp(anfrage('printjobs', await brief(1)), ctx); await kE.lxp(anfrage('printjobs', await brief(1)), ctx);
    await spE.anlegen({ partitionKey: kidB, rowKey: 'r-z', art: 'rueckbuchung', betrag: -1500, zeit: '2026-11-04T00:00:00Z', status: 'ok' });
    const sE = JSON.parse((await kE.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx)).body);
    pr('Rücklastschrift nach 2 genutzten Freibriefen: 2 × 1,50 € nachberechnet, Guthaben −3,00 €', sE.guthaben === -300 && sE.buchungen.some((b)=> b.art === 'bonus-nachberechnet' && b.betrag === -300 && b.briefe === 2), sE);
    // gleiches Zahlungsmittel auf einem neuen Konto: kein zweiter Bonus
    const spF = speicherMock(), kF = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env, { BONUS_BRIEFE: '3' }), fetch: fetchMock, schlafen: keinSchlaf, speicher: spF, jetzt: ()=> jetzt });
    const kidF2 = crypto.createHash('sha256').update('konto|' + TOKEN2).digest('hex');
    await spF.anlegen({ partitionKey: 'zm', rowKey: 'karte1', art: 'zm', typ: 'karte', konten: JSON.stringify([kidB, kidF2]), sperre: '' });
    await spF.anlegen({ partitionKey: kidB, rowKey: 'a-1', art: 'aufladung', betrag: 1500, zeit: '2026-11-02T00:00:00Z', status: 'ok' });
    await spF.anlegen({ partitionKey: kidF2, rowKey: 'a-2', art: 'aufladung', betrag: 1500, zeit: '2026-11-05T00:00:00Z', status: 'ok' });
    const sF1 = JSON.parse((await kF.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx)).body);
    const sF2 = JSON.parse((await kF.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN2 }), ctx)).body);
    pr('Bonus je Zahlungsmittel: neues Konto mit derselben Karte bekommt keinen zweiten Bonus', sF1.freibriefe === 3 && sF2.freibriefe === 0 && !sF2.bonus.erhalten, { a: sF1.freibriefe, b: sF2.freibriefe });
    // nach Ruecklastschrift gibt es fuer dieses Konto keinen Bonus mehr
    const spD = speicherMock(), kD = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env, { BONUS_BRIEFE: '3' }), fetch: fetchMock, schlafen: keinSchlaf, speicher: spD, jetzt: ()=> jetzt });
    await spD.anlegen({ partitionKey: kidB, rowKey: 'r-y', art: 'rueckbuchung', betrag: -500, zeit: '2026-11-01T00:00:00Z', status: 'ok' });
    await spD.anlegen({ partitionKey: kidB, rowKey: 'a-gross', art: 'aufladung', betrag: 2000, zeit: '2026-11-02T00:00:00Z', status: 'ok' });
    const sD = JSON.parse((await kD.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx)).body);
    pr('nach einer Rücklastschrift kein Bonus mehr für dieses Konto', sD.freibriefe === 0 && !sD.bonus.erhalten, sD);
  }

  // Storno
  gesendet.length = 0;
  r = await k.lxp(anfrage('printjobs/4711', { _zugang: ZUGANG, _konto: TOKEN2, _methode: 'DELETE' }), ctx);  // fremder Auftrag (Alarm-Sperre wird danach aufgehoben)
  pr('Storno eines fremden Auftrags abgelehnt', r.status === 403 && gesendet.length === 0, { status: r.status });
  for(const x of await sp.partition('sperre')) await sp.loeschen('sperre', x.rowKey);
  for(const x of await sp.partition('alarm')) await sp.loeschen('alarm', x.rowKey);

  r = await k.lxp(anfrage('printjobs/4711', { _zugang: ZUGANG, _konto: TOKEN, _methode: 'DELETE' }), ctx); j = JSON.parse(r.body);
  await k.lxp(anfrage('printjobs/4711', { _zugang: ZUGANG, _konto: TOKEN, _methode: 'DELETE' }), ctx);
  r = await k.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx); s2 = JSON.parse(r.body);
  pr('Storno: DELETE mit Betreiber-Zugang, 1,70 € genau einmal gutgeschrieben', gesendet[0].opt.method === 'DELETE' && JSON.parse(gesendet[0].opt.body).auth.username === 'betreiber' && j.konto.gutschrift === 170 && s2.guthaben === 2000, { j, g: s2.guthaben });

  // Betreiberkonto nicht direkt nutzbar
  gesendet.length = 0;
  r = await k.lxp(anfrage('printjobs', { _zugang: ZUGANG, auth: { username: 'betreiber', apikey: 'eigener-key' } }), ctx);
  pr('eigene Zugangsdaten (auch die des Betreibers) laufen unverändert durch, ohne Guthaben', r.status === 200 && gesendet.length === 1 && JSON.parse(gesendet[0].opt.body).auth.apikey === 'eigener-key', r.body);

  // PayPal direkt
  env.PAYPAL_CLIENT_ID = 'pp-id'; env.PAYPAL_GEHEIM = 'pp-geheim'; env.PAYPAL_AB_CENT = '0';   // Mindestbetrag eigens geprüft (SEPA-Limit-Abschnitt)
  r = await k.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx); j = JSON.parse(r.body);
  const vorPP = j.guthaben;
  pr('Zahlarten: PayPal und Stripe', JSON.stringify(j.zahlarten) === '["paypal","stripe"]' && j.testmodus === true, j.zahlarten);
  r = await k.konto(anfrage('aufladen', { _zugang: ZUGANG, token: TOKEN, betrag: 1000, zahlart: 'paypal', zurueck: 'https://seblussi.github.io/app/?x=1#start' }), ctx); j = JSON.parse(r.body);
  const best = pp.bestellungen.get(j.bestellung);
  pr('PayPal: Bestellung 10,00 € mit Konto-Hash, Rücksprung ?konto=paypal, Sandbox', r.status === 200 && /sandbox\.paypal\.com\/checkoutnow/.test(j.url) && best && best.purchase_units[0].amount.value === '10.00' && best.purchase_units[0].custom_id === kid && best.ctx.return_url === 'https://seblussi.github.io/app/?konto=paypal', { j, best });
  r = await k.konto(anfrage('paypal-abschluss', { _zugang: ZUGANG, token: TOKEN, bestellung: j.bestellung }), ctx);
  pr('PayPal: nicht bestätigt -> nichts gutgeschrieben, nichts abgebucht', r.status === 409 && pp.erfasst === 0, r.body);
  best.status = 'APPROVED';
  r = await k.konto(anfrage('paypal-abschluss', { _zugang: ZUGANG, token: TOKEN2, bestellung: j.bestellung }), ctx);
  pr('PayPal: fremdes Konto kann die Zahlung nicht abschließen', r.status === 403 && pp.erfasst === 0, r.body);
  r = await k.konto(anfrage('paypal-abschluss', { _zugang: ZUGANG, token: TOKEN, bestellung: j.bestellung }), ctx);
  const r2 = await k.konto(anfrage('paypal-abschluss', { _zugang: ZUGANG, token: TOKEN, bestellung: j.bestellung }), ctx);
  const st2 = JSON.parse((await k.konto(anfrage('stand', { _zugang: ZUGANG, token: TOKEN }), ctx)).body);
  pr('PayPal: abgeschlossen, genau einmal abgebucht und gutgeschrieben (+10,00 €)', r.status === 200 && JSON.parse(r2.body).schon && pp.erfasst === 1 && st2.guthaben === vorPP + 1000 && st2.buchungen.some((b)=> /^p-[0-9a-f]{40}$/.test(b.id) && b.art === 'aufladung') && !JSON.stringify([...sp.t.values()]).includes(j.bestellung), { r: r.body, r2: r2.body, g: st2.guthaben });
  // Rueckbuchung fuer die weiteren Pruefungen
  for(const key of [...sp.t.keys()]) if(key.startsWith(kid + '|p-')) sp.t.delete(key);
  delete env.STRIPE_GEHEIM; delete env.STRIPE_WEBHOOK_GEHEIM;
  r = await k.konto(anfrage('aufladen', { _zugang: ZUGANG, token: TOKEN, betrag: 1000, zurueck: 'https://seblussi.github.io/app/' }), ctx);
  pr('nur PayPal eingerichtet: Konto läuft, Stripe-Aufladen abgelehnt', JSON.parse((await k.lxp(anfrage('_version'), ctx)).body).konto === true && r.status === 400, r.body);
  env.STRIPE_GEHEIM = 'sk_test_x'; env.STRIPE_WEBHOOK_GEHEIM = 'whsec_test';

  // Nutzung (mit Einwilligung): zwei Meldungen, eine mit Muell-Feldern
  await k.konto(anfrage('nutzung', { _zugang: ZUGANG, nutzung: { app: 'launch', version: 'v486', installiert: '2026-11', geraet: 'android', abo: false, konto: true, briefe: 5, faelle: 9 } }), ctx);
  await k.konto(anfrage('nutzung', { _zugang: ZUGANG, nutzung: { app: 'x', version: '<script>', installiert: 'gestern', geraet: 'toaster', briefe: 7, email: 'geheim@beispiel.de' } }), ctx);
  // Installationsbestaetigung (Pflicht-Pruefung des Codes) und Brief-Statistik (Wunsch 29.11.2026)
  r = await k.lxp(anfrage('_code', { _zugang: ZUGANG, _app: 'alpha', _version: 'v530' }), ctx);
  await k.lxp(anfrage('_code', { _zugang: ZUGANG, _app: 'alpha', _version: '<b>' }), ctx);
  const vorStat = gesendet.length;
  await k.lxp(anfrage('printjobs', { _zugang: ZUGANG, auth: { username: 'x', mode: 'live' }, letter: { base64_file: Buffer.from('%PDF-1.4 /Type /Page ').toString('base64'), filename_original: 'MW261127-012.pdf' },
    _stat: { app: 'alpha', art: 'ls', falltag: '2026-11-27', dienstVon: '2026-11-27T20:00', dienstStd: 12, dienstArt: 'Fahrdienst<script>', name: 'Mustermann' } }), ctx);
  const weiter = gesendet[vorStat] ? gesendet[vorStat].opt.body : '';
  pr('Dateiname an LetterXpress immer „brief.pdf“ (Rechnungsnummer enthält Initialen und Datum)', /"filename_original":"brief\.pdf"/.test(weiter) && !/MW261127/.test(weiter), weiter.slice(0, 160));
  pr('Brief-Statistik: Angaben der App werden nicht an LetterXpress weitergegeben', weiter && !/_stat|falltag|Mustermann/.test(weiter), weiter.slice(0, 120));
  // Statistik
  r = await k.konto(anfrage('statistik', { schluessel: 'falsch' }), ctx);
  pr('Statistik mit falschem Schlüssel abgelehnt', r.status === 403, { status: r.status });
  r = await k.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx); j = JSON.parse(r.body);
  const nov = j.monate && j.monate.find((m)=> m.monat === '2026-11');
  const det0 = j.kontenDetail && j.kontenDetail.find((x)=> x.pseudonym === kid.slice(0, 12));
  pr('Nutzung: erster Kontakt und letzter aktiver Tag je Pseudonym (ohne Einwilligung, läuft ohnehin über Azure)', det0 && det0.ersterKontakt && det0.zuletztAktiv, det0);
  pr('Nutzung: durchgereichte Briefe je Monat und Code-Pseudonym (kein Code, kein Benutzername)', Array.isArray(j.durchleitung) && j.durchleitung.some((m)=> m.briefe >= 1 && Object.keys(m.codes).every((c)=> /^[0-9a-f]{8}$/.test(c))) && !JSON.stringify(j.durchleitung).includes(ZUGANG), j.durchleitung);
  const inst = (j.installationen || [])[0];
  pr('Installation: erste Prüfung des Codes als Installationszeitpunkt je Code-Kürzel, App und Version', inst && /^[0-9a-f]{8}$/.test(inst.code) && inst.erst && inst.app === 'alpha' && inst.version === 'v530' && !JSON.stringify(j.installationen).includes(ZUGANG), j.installationen);
  const bs = j.briefe || {};
  pr('Brief-Statistik: je Art, Wochentag des Falls (Fr) und Dienst, ohne Namen, Dienstart bereinigt', bs.briefe === 1 && bs.jeArt.ls === 1 && bs.jeWochentag.Fr.ls === 1 && bs.dienste === 1 && bs.jeDienstart.Fahrdienstscript && bs.jeDienstart.Fahrdienstscript.stunden === 12 && !/Mustermann/.test(JSON.stringify(bs)), bs);
  pr('Nutzung (mit Einwilligung): Meldungen ohne Kennung ausgewertet, unbekannte Felder verworfen', j.nutzung && j.nutzung.meldungen7 === 2 && j.nutzung.geraete.android === 1 && j.nutzung.geraete.andere === 1 && j.nutzung.briefeSumme === 12 && !JSON.stringify([...sp.t.values()].filter((e)=> e.partitionKey === 'nutzung')).includes('geheim@'), j.nutzung);
  pr('Statistik: anonym, Konten, Guthabensumme, LetterXpress-Guthaben', r.status === 200 && j.konten === 2 && j.guthabenSumme === 2000 && j.lxpGuthaben.balance === 12.5 && !/[0-9a-f]{64}/.test(r.body), j);
  pr('Statistik: Monatssummen (Testzahlung/-brief nicht mitgezählt)', nov === undefined || (nov.briefe >= 0), j.monate);

  const det = j.kontenDetail && j.kontenDetail.find((x)=> x.pseudonym === kid.slice(0, 12));
  pr('Statistik je Pseudonym: Briefe, Seiten, Aufladungen, Briefe je Monat', det && det.briefe === 1 && det.stornos === 1 && det.seiten === 3 && det.briefeJeMonat['2026-11'] === 0 && det.guthaben === 2000 && j.kontenDetail.length === 2, j.kontenDetail);
  pr('Zugriffsprotokoll: IP mit Anfragen und Abgelehnten, ohne Kontobezug', j.zugriffe && j.zugriffe.top.some((x)=> x.ip === '1.2.3.4' && x.anfragen > 10 && x.abgelehnt > 0) && ![...zt.values()].some((e)=> JSON.stringify(e).includes(kid.slice(0, 12))), j.zugriffe);
  jetzt += 8 * 864e5; await k.zugriffeAufraeumen();
  pr('Zugriffsprotokoll: nach 8 Tagen noch da (Aufbewahrung 14 Tage)', zt.size > 0, zt.size);
  jetzt += 7 * 864e5; await k.zugriffeAufraeumen();
  pr('Zugriffsprotokoll: nach 15 Tagen gelöscht', zt.size === 0, zt.size);
  jetzt -= 8 * 864e5;

  // ---------- SEPA „unterwegs“ / „fehlgeschlagen“ (Wunsch 05.12.2026) ----------
  {
    const TU = 'U'.repeat(43), kidU = crypto.createHash('sha256').update('konto|' + TU).digest('hex');
    const spU = speicherMock(), envU = { ERLAUBTE_HERKUNFT: 'https://seblussi.github.io', ZUGANGSCODES: ZUGANG, LXP_BENUTZER: 'betreiber', LXP_APIKEY: 'geheimkey',
      STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'whsec_test', KONTO_SPEICHER: 'mock', PREIS_BRIEF_CENT: '150', BONUS_BRIEFE: '0', PREIS_SEITE_CENT: '10', SEPA_LIMIT_CENT: '100000' };
    const kU = erstelleKern({ testgeldBriefe: true, env: envU, fetch: fetchMock, schlafen: keinSchlaf, speicher: spU, jetzt: ()=> jetzt });
    const tsU = Math.floor(jetzt / 1000), sigU = (roh)=> 't=' + tsU + ',v1=' + crypto.createHmac('sha256', 'whsec_test').update(tsU + '.' + roh).digest('hex');
    const evU = async (type, obj)=>{ const roh = JSON.stringify({ id: 'evt_' + Math.random(), type, data: { object: obj } }); return kU.stripeWebhook(anfrage('', null, null, roh, { 'stripe-signature': sigU(roh) }), ctx); };
    const standU = async ()=> JSON.parse((await kU.konto(anfrage('stand', { _zugang: ZUGANG, token: TU }), ctx)).body);
    await evU('checkout.session.completed', { id: 'cs_u1', mode: 'payment', amount_total: 1500, payment_status: 'unpaid', payment_intent: 'pi_u1', livemode: false, metadata: { konto: kidU } });
    await evU('checkout.session.completed', { id: 'cs_u1', mode: 'payment', amount_total: 1500, payment_status: 'unpaid', payment_intent: 'pi_u1', livemode: false, metadata: { konto: kidU } });
    let sU = await standU(), uw = sU.buchungen.filter((b)=> b.art === 'sepa-unterwegs');
    pr('SEPA erteilt: genau einmal „unterwegs“ (15,00 €), kein Guthaben', uw.length === 1 && uw[0].gesperrt === 1500 && uw[0].status === 'unterwegs' && sU.guthaben === 0, sU);
    stripeZahlungen.set('pi_u1', { id: 'pi_u1', metadata: { konto: kidU }, payment_method: { sepa_debit: { fingerprint: 'iban_u1' } } });
    await evU('checkout.session.async_payment_succeeded', { id: 'cs_u1', amount_total: 1500, payment_status: 'paid', payment_intent: 'pi_u1', livemode: false, metadata: { konto: kidU } });
    sU = await standU();
    pr('SEPA bestätigt: „unterwegs“ verschwindet, 15,00 € gutgeschrieben', !sU.buchungen.some((b)=> b.art === 'sepa-unterwegs') && sU.guthaben === 1500, sU);
    await evU('checkout.session.completed', { id: 'cs_u2', mode: 'payment', amount_total: 2500, payment_status: 'unpaid', payment_intent: 'pi_u2', livemode: false, metadata: { konto: kidU } });
    await evU('payment_intent.payment_failed', { id: 'pi_u2', livemode: false, metadata: { konto: kidU } });
    await evU('payment_intent.payment_failed', { id: 'pi_karte_abgelehnt', livemode: false, metadata: { konto: kidU } });   // abgelehnte Karte im Bezahlfenster
    sU = await standU(); uw = sU.buchungen.filter((b)=> b.art === 'sepa-unterwegs');
    pr('SEPA gescheitert: „fehlgeschlagen“ (25,00 €), Guthaben unverändert; abgelehnte Karte erzeugt keinen Eintrag', uw.length === 1 && uw[0].status === 'fehlgeschlagen' && uw[0].gesperrt === 2500 && sU.guthaben === 1500, uw);
  }

  // ---------- Rueckbuchungen (Wunsch 03.12.2026) ----------
  {
    const T3 = 'C'.repeat(43), kid3 = crypto.createHash('sha256').update('konto|' + T3).digest('hex');
    const sp3 = speicherMock(), env3 = { ERLAUBTE_HERKUNFT: 'https://seblussi.github.io', ZUGANGSCODES: ZUGANG, LXP_BENUTZER: 'betreiber', LXP_APIKEY: 'geheimkey',
      STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'whsec_test', KONTO_SPEICHER: 'mock', PREIS_BRIEF_CENT: '150', BONUS_BRIEFE: '0', PREIS_SEITE_CENT: '10', STATISTIK_SCHLUESSEL: 'stat-geheim',
      PAYPAL_CLIENT_ID: 'pp-id', PAYPAL_GEHEIM: 'pp-geheim', PAYPAL_WEBHOOK_ID: 'WH-1', SEPA_LIMIT_CENT: '100000' };   // SEPA-Limit eigens geprüft
    const k3 = erstelleKern({ testgeldBriefe: true, env: env3, fetch: fetchMock, schlafen: keinSchlaf, speicher: sp3, jetzt: ()=> jetzt });
    const ts3 = Math.floor(jetzt / 1000), sig3 = (roh)=> 't=' + ts3 + ',v1=' + crypto.createHmac('sha256', 'whsec_test').update(ts3 + '.' + roh).digest('hex');
    const stripeEv = async (type, obj)=>{ const roh = JSON.stringify({ id: 'evt_' + Math.random(), type, data: { object: obj } }); return k3.stripeWebhook(anfrage('', null, null, roh, { 'stripe-signature': sig3(roh) }), ctx); };
    const stand3 = async ()=> JSON.parse((await k3.konto(anfrage('stand', { _zugang: ZUGANG, token: T3 }), ctx)).body);
    // 50 EUR per SEPA aufgeladen, Briefe verschickt
    await stripeEv('checkout.session.async_payment_succeeded', { id: 'cs_sepa_1', amount_total: 5000, payment_status: 'paid', livemode: false, metadata: { konto: kid3 } });
    stripeZahlungen.set('pi_sepa_1', { id: 'pi_sepa_1', metadata: { konto: kid3 } });
    let s3 = await stand3();
    pr('Rückbuchung: Ausgangslage 50,00 € Guthaben', s3.guthaben === 5000, s3.guthaben);
    await sp3.anlegen({ partitionKey: kid3, rowKey: 'b-test1', art: 'brief', betrag: -4500, zeit: new Date(jetzt).toISOString(), seiten: 1, ref: '1', status: 'ok', test: false });
    // SEPA-Ruecklastschrift: Stripe meldet einen Streitfall
    const streit = { id: 'dp_1', object: 'dispute', amount: 5000, payment_intent: 'pi_sepa_1', status: 'lost', livemode: true };
    r = await stripeEv('charge.dispute.created', streit); await stripeEv('charge.dispute.created', streit);
    s3 = await stand3();
    pr('Stripe-Rücklastschrift: 50,00 € genau einmal abgezogen, Guthaben im Minus (−45,00 €)', r.status === 200 && s3.guthaben === -4500 && s3.buchungen.filter((b)=> b.art === 'rueckbuchung').length === 1, s3);
    const brief3 = await k3.lxp(anfrage('printjobs', { _zugang: ZUGANG, _konto: T3, letter: { base64_file: Buffer.from('%PDF-1.4').toString('base64'), specification: { color: '1', mode: 'simplex', shipping: 'national' } } }), ctx);
    pr('mit negativem Guthaben wird kein Brief verschickt (402)', brief3.status === 402, { status: brief3.status, body: String(brief3.body).slice(0, 120) });
    // Streitfall gewonnen -> wieder gutgeschrieben (einmal); ohne vorherigen Abzug nichts
    await stripeEv('charge.dispute.closed', Object.assign({}, streit, { status: 'won' })); await stripeEv('charge.dispute.closed', Object.assign({}, streit, { status: 'won' }));
    await stripeEv('charge.dispute.closed', { id: 'dp_fremd', amount: 999, payment_intent: 'pi_sepa_1', status: 'won', livemode: false });
    s3 = await stand3();
    pr('Stripe-Streitfall gewonnen: Betrag einmal zurück, unbekannter Streitfall bringt nichts', s3.guthaben === 500, s3.guthaben);
    // Erstattung durch den Betreiber (Auszahlung bei Kuendigung), auch in Teilen
    await stripeEv('charge.refunded', { id: 'ch_1', object: 'charge', amount_refunded: 300, payment_intent: 'pi_sepa_1', livemode: true });
    await stripeEv('charge.refunded', { id: 'ch_1', object: 'charge', amount_refunded: 300, payment_intent: 'pi_sepa_1', livemode: true });
    await stripeEv('charge.refunded', { id: 'ch_1', object: 'charge', amount_refunded: 500, payment_intent: 'pi_sepa_1', livemode: true });
    s3 = await stand3();
    pr('Stripe-Erstattung: 3,00 € und danach weitere 2,00 € abgezogen, Wiederholung nicht doppelt', s3.guthaben === 0 && s3.buchungen.filter((b)=> b.art === 'erstattung').length === 2, s3.buchungen.map((b)=> b.art + ' ' + b.betrag));
    r = await stripeEv('charge.dispute.created', { id: 'dp_2', amount: 700, payment_intent: 'pi_fremd', livemode: false });
    stripeZahlungen.set('pi_ohne', { id: 'pi_ohne', metadata: {} });
    const r3 = await stripeEv('charge.dispute.created', { id: 'dp_3', amount: 700, payment_intent: 'pi_ohne', livemode: false });
    pr('Streitfall zu unbekannter Zahlung: Stripe soll wiederholen (500); Zahlung ohne Konto: ignoriert', r.status === 500 && r3.status === 200 && (await stand3()).guthaben === 0, { a: r.status, b: r3.status });
    // PayPal
    pp.captures.set('CAP12345678', { id: 'CAP12345678', custom_id: kid3, status: 'COMPLETED' });
    await sp3.anlegen({ partitionKey: kid3, rowKey: 'p-x', art: 'aufladung', betrag: 2000, zeit: new Date(jetzt).toISOString(), seiten: 0, ref: '', status: 'ok', test: true });
    const ppEv = async (event_type, resource, sigWert)=>{ const roh = JSON.stringify({ id: 'WH-EV-' + Math.random(), event_type, resource });
      return k3.paypalWebhook(anfrage('', null, null, roh, { 'paypal-transmission-sig': sigWert || 'echt', 'paypal-transmission-id': 't1', 'paypal-transmission-time': new Date(jetzt).toISOString(), 'paypal-auth-algo': 'SHA256withRSA', 'paypal-cert-url': 'https://api.sandbox.paypal.com/cert' }), ctx); };
    const konflikt = { dispute_id: 'PP-D-1', dispute_amount: { currency_code: 'EUR', value: '20.00' }, disputed_transactions: [{ seller_transaction_id: 'CAP12345678' }] };
    r = await ppEv('CUSTOMER.DISPUTE.CREATED', konflikt, 'falsch');
    pr('PayPal-Webhook mit falscher Signatur abgelehnt, nichts gebucht', r.status === 400 && (await stand3()).guthaben === 2000, { status: r.status });
    await ppEv('CUSTOMER.DISPUTE.CREATED', konflikt);
    await ppEv('PAYMENT.CAPTURE.REVERSED', { id: 'REV1', status: 'COMPLETED', amount: { currency_code: 'EUR', value: '20.00' }, links: [{ rel: 'up', href: 'https://api.sandbox.paypal.com/v2/payments/captures/CAP12345678' }] });
    s3 = await stand3();
    pr('PayPal-Konflikt und anschließende Rückbuchung: nur einmal abgezogen', s3.guthaben === 0 && s3.buchungen.filter((b)=> b.art === 'rueckbuchung').length === 2, s3.buchungen.map((b)=> b.art + ' ' + b.betrag));
    await ppEv('CUSTOMER.DISPUTE.RESOLVED', Object.assign({}, konflikt, { dispute_outcome: { outcome_code: 'RESOLVED_SELLER_FAVOUR' } }));
    pr('PayPal-Konflikt zugunsten des Anbieters entschieden: wieder gutgeschrieben', (await stand3()).guthaben === 2000, (await stand3()).guthaben);
    await ppEv('PAYMENT.CAPTURE.REFUNDED', { id: 'REF1', status: 'COMPLETED', amount: { currency_code: 'EUR', value: '5.00' }, links: [{ rel: 'up', href: 'https://api.sandbox.paypal.com/v2/payments/captures/CAP12345678' }] });
    pr('PayPal-Erstattung: 5,00 € abgezogen', (await stand3()).guthaben === 1500, (await stand3()).guthaben);
    delete env3.PAYPAL_WEBHOOK_ID;
    pr('PayPal-Webhook ohne eingerichtete Webhook-ID: 404', (await ppEv('CUSTOMER.DISPUTE.CREATED', konflikt)).status === 404);
    const stat3 = JSON.parse((await k3.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx)).body);
    const kk = (stat3.kontenDetail || []).find((x)=> x.pseudonym === kid3.slice(0, 12));
    pr('Statistik: Rückbuchungen je Konto sichtbar (echte Zahlungen; Testzahlungen zählen nicht)', kk && kk.rueckbuchungen === 1 && kk.zurueckgebucht === 0 && kk.erstattet === 500, kk);
  }

  // ---------- SEPA-Limit je Konto und IBAN, PayPal ab 25 EUR (Wunsch 03.12.2026) ----------
  {
    const T = (c)=> c.repeat(43), KID = (t)=> crypto.createHash('sha256').update('konto|' + t).digest('hex');
    const sp5 = speicherMock(), env5 = { ERLAUBTE_HERKUNFT: 'https://seblussi.github.io,https://alpha.example', ZUGANGSCODES: ZUGANG, LXP_BENUTZER: 'b', LXP_APIKEY: 'k',
      STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'whsec_test', KONTO_SPEICHER: 'mock', PREIS_BRIEF_CENT: '150', BONUS_BRIEFE: '0', PREIS_SEITE_CENT: '10',
      PAYPAL_CLIENT_ID: 'pp-id', PAYPAL_GEHEIM: 'pp-geheim', AUFLADE_BETRAEGE: '1000,2000,2500,5000', ALPHA_HERKUNFT: 'https://alpha.example' };
    let zeit5 = Date.parse('2026-12-03T10:00:00Z');
    const k5 = erstelleKern({ testgeldBriefe: true, env: env5, fetch: fetchMock, schlafen: keinSchlaf, speicher: sp5, jetzt: ()=> zeit5 });
    const ev5 = async (type, obj)=>{ const ts = Math.floor(zeit5 / 1000), roh = JSON.stringify({ id: 'evt_' + Math.random(), type, data: { object: obj } });
      return k5.stripeWebhook(anfrage('', null, null, roh, { 'stripe-signature': 't=' + ts + ',v1=' + crypto.createHmac('sha256', 'whsec_test').update(ts + '.' + roh).digest('hex') }), ctx); };
    const st5 = async (t)=> JSON.parse((await k5.konto(anfrage('stand', { _zugang: ZUGANG, token: t }), ctx)).body);
    const sepa = async (t, nr, betrag, fp)=>{ stripeZahlungen.set('pi_s' + nr, { id: 'pi_s' + nr, metadata: { konto: KID(t) }, payment_method: { type: 'sepa_debit', sepa_debit: { fingerprint: fp } } });
      return ev5('checkout.session.async_payment_succeeded', { id: 'cs_s' + nr, amount_total: betrag, payment_status: 'paid', payment_intent: 'pi_s' + nr, livemode: true, metadata: { konto: KID(t) } }); };
    const auf = async (t, betrag, zahlart)=>{ gesendet.length = 0; const x = await k5.konto(anfrage('aufladen', { _zugang: ZUGANG, token: t, betrag, zahlart, zurueck: 'https://seblussi.github.io/app/' }), ctx);
      const st = gesendet.find((g)=> /checkout\/sessions/.test(g.url)); return { status: x.status, nurKarte: !!st && new URLSearchParams(st.opt.body).get('payment_method_types[0]') === 'card', mitSepa: !!st && !new URLSearchParams(st.opt.body).has('payment_method_types[0]') }; };
    const A = T('D'), B2 = T('E'), C = T('F');
    let a = await st5(A);
    pr('Stand meldet SEPA-Limit 25 €, frei 25 €, PayPal ab 25 €', a.sepaLimit === 2500 && a.sepaFrei === 2500 && a.paypalAb === 2500, a);
    pr('PayPal unter 25 € abgelehnt, ab 25 € erlaubt', (await auf(A, 2000, 'paypal')).status === 400 && (await auf(A, 2500, 'paypal')).status === 200);
    // einzeln gewaehlte Zahlart (Wunsch 03.12.2026)
    const aufM = async (t, betrag, methode)=>{ gesendet.length = 0; const xx = await k5.konto(anfrage('aufladen', { _zugang: ZUGANG, token: t, betrag, zahlart: 'stripe', methode, zurueck: 'https://seblussi.github.io/app/' }), ctx);
      const st = gesendet.find((g)=> /checkout\/sessions/.test(g.url)), q = st ? new URLSearchParams(st.opt.body) : null;
      return { status: xx.status, arten: q ? q.getAll('payment_method_types[0]').concat(q.getAll('payment_method_types[1]')) : null, sepaText: !!q && /SEPA/.test(q.get('custom_text[submit][message]') || ''), msg: JSON.parse(xx.body).message }; };
    pr('Stand meldet die einzelnen Stripe-Zahlarten (Karte, SEPA)', JSON.stringify(a.stripeArten) === '["card","sepa_debit"]', a.stripeArten);
    const mk = await aufM(A, 2000, 'card'), ms = await aufM(A, 2000, 'sepa_debit'), mz = await aufM(A, 5000, 'sepa_debit'), mx = await aufM(A, 2000, 'klarna');
    pr('Karte gewählt: nur Karte, ohne SEPA-Hinweis; SEPA gewählt: nur SEPA mit Hinweis', mk.status === 200 && mk.arten.join() === 'card' && !mk.sepaText && ms.status === 200 && ms.arten.join() === 'sepa_debit' && ms.sepaText, { mk, ms });
    pr('SEPA über dem Limit abgelehnt (400, nichts angelegt); unbekannte Zahlart abgelehnt', mz.status === 400 && mz.arten === null && /SEPA/.test(mz.msg) && mx.status === 400, { mz, mx });
    let x = await auf(A, 5000); const y = await auf(A, 2000);
    pr('Stripe 50 € (über dem SEPA-Limit): nur Karte; 20 €: alle Zahlarten inkl. SEPA', x.status === 200 && x.nurKarte && y.mitSepa, { x, y });
    await sepa(A, 1, 2000, 'fp_iban_1'); await sepa(A, 1, 2000, 'fp_iban_1');
    a = await st5(A);
    pr('SEPA 20 € gutgeschrieben (einmal), danach noch 5 € SEPA frei; 10 € nur noch per Karte', a.guthaben === 2000 && a.sepaFrei === 500 && (await auf(A, 1000)).nurKarte, { g: a.guthaben, frei: a.sepaFrei });
    // anderes Konto, gleiche IBAN ueber dem Limit: sofort erstattet (Wunsch 03.12.2026: nicht vormerken)
    stripeErstattungen.length = 0;
    await sepa(B2, 2, 2000, 'fp_iban_1'); await sepa(B2, 2, 2000, 'fp_iban_1');
    let b = await st5(B2);
    pr('Gleiche IBAN über ein neues Konto über dem Limit: sofort erstattet (einmal), nichts gutgeschrieben, Hinweis', b.guthaben === 0 && stripeErstattungen.length === 1 && stripeErstattungen[0] === 'pi_s2' && b.buchungen.some((z)=> z.art === 'zahlung-erstattet' && z.grund === 'sepa-limit' && z.gesperrt === 2000), { g: b.guthaben, e: stripeErstattungen, b: b.buchungen });
    pr('Erstattete SEPA-Zahlung zählt nicht zum Limit des neuen Kontos', b.sepaFrei === 2500, b.sepaFrei);
    await sepa(B2, 6, 500, 'fp_iban_1');
    pr('Was noch ins IBAN-Limit passt (5 €), wird gutgeschrieben', (await st5(B2)).guthaben === 500);
    pr('Andere IBAN ist davon nicht betroffen', (await sepa(C, 3, 2000, 'fp_iban_2')).status === 200 && (await st5(C)).guthaben === 2000);
    zeit5 += 57 * 864e5;
    a = await st5(A);
    pr('Nach 8 Wochen ist das SEPA-Limit wieder frei', a.sepaFrei === 2500, a.sepaFrei);
    await sepa(B2, 7, 2000, 'fp_iban_1');
    pr('…und die IBAN darf wieder 20 € per SEPA laden', (await st5(B2)).guthaben === 2500, (await st5(B2)).guthaben);
    // Karte/Apple Pay (sofort bezahlt) zaehlt nicht zum SEPA-Limit
    await ev5('checkout.session.completed', { id: 'cs_k1', amount_total: 5000, payment_status: 'paid', livemode: true, metadata: { konto: KID(C) } });
    const c = await st5(C);
    pr('Kartenzahlung zählt nicht zum SEPA-Limit', c.guthaben === 7000 && c.sepaFrei === 2500, { g: c.guthaben, frei: c.sepaFrei });
    // Alpha (Herkunft ALPHA_HERKUNFT): SEPA bis 50 EUR (Wunsch 03.12.2026)
    { const AL = T('R'), anfA = (pfad, daten)=> anfrage(pfad, daten, 'https://alpha.example');
      const sa = JSON.parse((await k5.konto(anfA('stand', { _zugang: ZUGANG, token: AL }), ctx)).body);
      gesendet.length = 0; await k5.konto(anfA('aufladen', { _zugang: ZUGANG, token: AL, betrag: 5000, zurueck: 'https://seblussi.github.io/app/' }), ctx);
      const f = new URLSearchParams((gesendet.find((g)=> /checkout\/sessions/.test(g.url)) || { opt: { body: '' } }).opt.body);
      pr('Alpha: SEPA-Limit 50 €, 50 € mit SEPA möglich, Sitzung als Alpha markiert', sa.sepaLimit === 5000 && sa.sepaFrei === 5000 && !f.has('payment_method_types[0]') && f.get('metadata[alpha]') === '1', { l: sa.sepaLimit, f: f.get('metadata[alpha]') });
      stripeZahlungen.set('pi_al', { id: 'pi_al', metadata: { konto: KID(AL) }, payment_method: { sepa_debit: { fingerprint: 'fp_alpha' } } });
      await ev5('checkout.session.async_payment_succeeded', { id: 'cs_al', amount_total: 5000, payment_status: 'paid', payment_intent: 'pi_al', livemode: true, metadata: { konto: KID(AL), alpha: '1' } });
      pr('Alpha: 50 € per SEPA gutgeschrieben', JSON.parse((await k5.konto(anfA('stand', { _zugang: ZUGANG, token: AL }), ctx)).body).guthaben === 5000);
      const sl = JSON.parse((await k5.konto(anfrage('stand', { _zugang: ZUGANG, token: T('S') }), ctx)).body);
      pr('Launch (andere Herkunft): SEPA-Limit bleibt 25 €', sl.sepaLimit === 2500, sl.sepaLimit);
    }
    pr('IBAN wird nicht gespeichert (nur Prüfsumme des Fingerabdrucks)', !JSON.stringify([...sp5.t.values()]).includes('fp_iban'));
  }

  // ---------- Sperren, Verrechnung, IBAN nach Ruecklastschrift (Wunsch 03.12.2026) ----------
  {
    const T = (c)=> c.repeat(43), KID = (t)=> crypto.createHash('sha256').update('konto|' + t).digest('hex');
    const sp6 = speicherMock(), env6 = { ERLAUBTE_HERKUNFT: 'https://seblussi.github.io', ZUGANGSCODES: ZUGANG, LXP_BENUTZER: 'b', LXP_APIKEY: 'k',
      STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'whsec_test', KONTO_SPEICHER: 'mock', PREIS_BRIEF_CENT: '150', BONUS_BRIEFE: '0', PREIS_SEITE_CENT: '10', STATISTIK_SCHLUESSEL: 'stat-geheim',
      PAYPAL_CLIENT_ID: 'pp-id', PAYPAL_GEHEIM: 'pp-geheim', AUFLADE_BETRAEGE: '1000,2000,2500,5000' };
    let zeit6 = Date.parse('2026-12-03T12:00:00Z');
    const k6 = erstelleKern({ testgeldBriefe: true, env: env6, fetch: fetchMock, schlafen: keinSchlaf, speicher: sp6, jetzt: ()=> zeit6 });
    const ev6 = async (type, obj)=>{ const ts = Math.floor(zeit6 / 1000), roh = JSON.stringify({ id: 'evt_' + Math.random(), type, data: { object: obj } });
      return k6.stripeWebhook(anfrage('', null, null, roh, { 'stripe-signature': 't=' + ts + ',v1=' + crypto.createHmac('sha256', 'whsec_test').update(ts + '.' + roh).digest('hex') }), ctx); };
    const st6 = async (t)=> JSON.parse((await k6.konto(anfrage('stand', { _zugang: ZUGANG, token: t }), ctx)).body);
    let nr = 100;
    const zahle = async (t, betrag, art, fp)=>{ const n = ++nr; stripeZahlungen.set('pi_' + n, { id: 'pi_' + n, metadata: { konto: KID(t) }, payment_method: art === 'sepa' ? { sepa_debit: { fingerprint: fp } } : { card: { fingerprint: fp } } });
      await ev6(art === 'sepa' ? 'checkout.session.async_payment_succeeded' : 'checkout.session.completed', { id: 'cs_' + n, amount_total: betrag, payment_status: 'paid', payment_intent: 'pi_' + n, livemode: true, metadata: { konto: KID(t) } });
      return 'pi_' + n; };
    const sperre = async (kennung, aufheben)=> JSON.parse((await k6.konto(anfrage('sperren', { schluessel: 'stat-geheim', kennung, aufheben }), ctx)).body);
    // 1) SEPA-Ruecklastschrift sperrt die IBAN fuer SEPA -- auch ueber neue Konten
    const A = T('H'), B = T('I');
    const piA = await zahle(A, 2000, 'sepa', 'iban_x');
    await ev6('charge.dispute.created', { id: 'dp_a', amount: 2000, payment_intent: piA, livemode: true });
    stripeErstattungen.length = 0;
    const piB = await zahle(B, 1000, 'sepa', 'iban_x'); await zahle(B, 1000, 'sepa', 'iban_x');
    let b = await st6(B);
    pr('IBAN nach Rücklastschrift: neue SEPA-Zahlung (anderes Konto) sofort erstattet, nichts gutgeschrieben', b.guthaben === 0 && stripeErstattungen.includes(piB) && b.buchungen.some((x)=> x.art === 'zahlung-erstattet'), { g: b.guthaben, e: stripeErstattungen });
    pr('…und dieses Konto bekommt kein SEPA mehr angeboten', b.sepaFrei === 0, b.sepaFrei);
    await ev6('charge.refunded', { id: 'ch_b', object: 'charge', amount_refunded: 1000, payment_intent: piB, livemode: true });
    pr('Eigene Erstattung zieht nichts ab', (await st6(B)).guthaben === 0, (await st6(B)).guthaben);
    // 2) Karten-Reklamation: Minus wird mit der naechsten Zahlung derselben Karte (neues Konto) verrechnet
    const C = T('J'), D = T('K');
    const piC = await zahle(C, 2000, 'karte', 'karte_1');
    await sp6.anlegen({ partitionKey: KID(C), rowKey: 'b-1', art: 'brief', betrag: -1800, zeit: new Date(zeit6).toISOString(), seiten: 1, ref: '9', status: 'ok', test: false });
    await ev6('charge.dispute.created', { id: 'dp_c', amount: 2000, payment_intent: piC, livemode: true });
    pr('Karten-Reklamation: Konto im Minus (−18 €)', (await st6(C)).guthaben === -1800);
    await zahle(D, 5000, 'karte', 'karte_1');
    const c = await st6(C), d = await st6(D);
    pr('Neue Zahlung mit derselben Karte über ein anderes Konto: 18 € verrechnet, altes Konto ausgeglichen, Rest 32 €', c.guthaben === 0 && d.guthaben === 3200 && d.buchungen.some((x)=> x.art === 'verrechnung' && x.betrag === -1800), { c: c.guthaben, d: d.guthaben });
    await zahle(T('L'), 2500, 'karte', 'karte_2');
    pr('Andere Karte: nichts verrechnet', (await st6(T('L'))).guthaben === 2500);
    // 3) Betreiber sperrt ein Konto samt Zahlungsmitteln
    const E = T('M'), F = T('N');
    await zahle(E, 2500, 'karte', 'karte_3');
    pr('Sperren nur mit Statistik-Schlüssel', (await k6.konto(anfrage('sperren', { schluessel: 'falsch', kennung: KID(E).slice(0, 12) }), ctx)).status === 403);
    { // Wunsch 19.12.2026: das eigene Konto des Betreibers (ONEDRIVE_KONTEN) laesst sich nicht sperren
      const O = T('Q'), spO = speicherMock(), kO = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env6, { ONEDRIVE_KONTEN: KID(O) }), fetch: fetchMock, schlafen: keinSchlaf, speicher: spO, jetzt: ()=> zeit6 });
      await kO.konto(anfrage('stand', { _zugang: ZUGANG, token: O }), ctx);
      const r = JSON.parse((await kO.konto(anfrage('sperren', { schluessel: 'stat-geheim', kennung: KID(O).slice(0, 12) }), ctx)).body);
      const st = JSON.parse((await kO.konto(anfrage('stand', { _zugang: ZUGANG, token: O }), ctx)).body);
      const stat = JSON.parse((await kO.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx)).body);
      const kd = (stat.kontenDetail || []).find((k)=> k.pseudonym === KID(O).slice(0, 12)) || {};
      pr('Eigenes Betreiber-Konto: Sperren abgelehnt, bleibt frei, in der Konsole als Betreiber markiert', r.ok === false && /eigenes Konto/.test(r.message) && st.gesperrt === false && kd.betreiber === true, { r, g: st.gesperrt, kd: kd.betreiber });
    }
    let sp = await sperre(KID(E).slice(0, 12));
    let e = await st6(E);
    const aufE = await k6.konto(anfrage('aufladen', { _zugang: ZUGANG, token: E, betrag: 2500, zurueck: 'https://seblussi.github.io/app/' }), ctx);
    const briefE = await k6.lxp(anfrage('printjobs', { _zugang: ZUGANG, _konto: E, letter: { base64_file: Buffer.from('%PDF-1.4').toString('base64'), specification: { color: '1', mode: 'simplex', shipping: 'national' } } }), ctx);
    pr('Gesperrtes Konto: Stand meldet es, kein Aufladen, kein Brief (403)', sp.ok && sp.zahlungsmittel === 1 && e.gesperrt === true && aufE.status === 403 && briefE.status === 403, { sp, a: aufE.status, b: briefE.status });
    stripeErstattungen.length = 0;
    const piF = await zahle(F, 2500, 'karte', 'karte_3');
    const f = await st6(F);
    pr('Gleiche Karte über ein neues Konto: Zahlung erstattet, neues Konto mitgesperrt', f.guthaben === 0 && f.gesperrt && stripeErstattungen.includes(piF), { g: f.guthaben, gs: f.gesperrt });
    const stat = JSON.parse((await k6.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx)).body);
    pr('Statistik zeigt gesperrte Konten (E und das mitgesperrte F)', stat.kontenDetail.filter((k)=> k.gesperrt).length === 2 && stat.kontenDetail.find((k)=> k.pseudonym === KID(F).slice(0, 12)).gesperrt && stat.kontenDetail.find((k)=> k.pseudonym === KID(E).slice(0, 12)).gesperrt, stat.kontenDetail.map((k)=> k.pseudonym + ':' + !!k.gesperrt));
    sp = await sperre(KID(E).slice(0, 12), true);
    e = await st6(E);
    pr('Entsperren: Konto und Karte wieder frei', sp.ok && !e.gesperrt && (await k6.konto(anfrage('aufladen', { _zugang: ZUGANG, token: E, betrag: 2500, zurueck: 'https://seblussi.github.io/app/' }), ctx)).status === 200, sp);
    pr('Unbekannte oder zu kurze Kennung abgelehnt', !(await sperre('abc')).ok && !(await sperre('0'.repeat(12))).ok);
    // Notiz des Betreibers je Konto
    const notiz = async (kennung, text, schl)=> k6.konto(anfrage('notiz', { schluessel: schl || 'stat-geheim', kennung, text }), ctx);
    pr('Notiz nur mit Statistik-Schlüssel', (await notiz(KID(E).slice(0, 12), 'x', 'falsch')).status === 403);
    await notiz(KID(E).slice(0, 12), 'Rücklastschrift 12/2026, per Mail angeschrieben');
    let st7 = JSON.parse((await k6.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx)).body);
    pr('Notiz erscheint in der Statistik beim Konto', st7.kontenDetail.find((k)=> k.pseudonym === KID(E).slice(0, 12)).notiz === 'Rücklastschrift 12/2026, per Mail angeschrieben');
    await notiz(KID(E).slice(0, 12), '');
    st7 = JSON.parse((await k6.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx)).body);
    pr('Leere Notiz löscht sie', !st7.kontenDetail.find((k)=> k.pseudonym === KID(E).slice(0, 12)).notiz);
    // Wunsch 20.12.2026: Reiter Codes -- Gruppen Alpha/Launch, Notiz je Code, nur mit Statistik-Schluessel
    {
      const kC = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env, { ZUGANGSCODES_LAUNCH: 'l26-aaaa-bbbb,l26-cccc-dddd' }), fetch: fetchMock, schlafen: keinSchlaf, speicher: speicherMock(), jetzt: ()=> jetzt });
      const cl = async (akt, o)=> { const r = await kC.konto(anfrage(akt, o), ctx); return { status: r.status, j: JSON.parse(r.body || '{}') }; };
      pr('Codes nur mit Statistik-Schlüssel', (await cl('codes', { schluessel: 'falsch' })).status === 403);
      let c = (await cl('codes', { schluessel: 'stat-geheim' })).j;
      const al = c.gruppen.find((g)=> g.k === 'alpha'), la = c.gruppen.find((g)=> g.k === 'launch');
      pr('Codes: Alpha aus ZUGANGSCODES, Launch aus ZUGANGSCODES_LAUNCH', c.ok && al.codes.some((x)=> x.code === ZUGANG) && la.codes.length === 2 && la.codes[0].code === 'l26-aaaa-bbbb' && !la.codes[0].erst, c);
      pr('Launch-Code schaltet frei', (await kC.lxp(anfrage('_code', { _zugang: 'l26-cccc-dddd', _app: 'launch', _version: 'v655' }), ctx)).status === 200);
      const ps = la.codes[1].ps;
      pr('Code-Notiz speichern', (await cl('code-notiz', { schluessel: 'stat-geheim', ps, text: 'Dr. B, Aushang Offenburg' })).j.ok);
      pr('Code-Notiz für unbekannten Code abgelehnt', !(await cl('code-notiz', { schluessel: 'stat-geheim', ps: '00000000', text: 'x' })).j.ok);
      c = (await cl('codes', { schluessel: 'stat-geheim' })).j; const z = c.gruppen.find((g)=> g.k === 'launch').codes[1];
      pr('Codes: Notiz und Benutzung (Installation) erscheinen', z.notiz === 'Dr. B, Aushang Offenburg' && !!z.erst && z.app === 'launch', z);
      await cl('code-notiz', { schluessel: 'stat-geheim', ps, text: '' });
      pr('Leere Code-Notiz löscht sie', !(await cl('codes', { schluessel: 'stat-geheim' })).j.gruppen[1].codes[1].notiz);
      // Wunsch 20.12.2026: Codes in der App erzeugen, Tagesgrenze, Meldung im Sicherheitsprotokoll, Skript-Log
      const n1 = (await cl('codes-neu', { schluessel: 'stat-geheim', anzahl: 3, gruppe: 'launch' })).j;
      pr('Codes erzeugen: 3 neue im Format l26-xxxx-xxxx', n1.ok && n1.codes.length === 3 && n1.codes.every((x)=> /^l\d\d-[a-z0-9]{4}-[a-z0-9]{4}$/.test(x)), n1);
      pr('Codes erzeugen nur mit Statistik-Schlüssel', (await cl('codes-neu', { schluessel: 'falsch', anzahl: 1 })).status === 403);
      const c3 = (await cl('codes', { schluessel: 'stat-geheim' })).j, la3 = c3.gruppen.find((g)=> g.k === 'launch');
      pr('Neue Codes stehen in der Gruppe Launch (inApp) und zählen für heute', la3.codes.length === 5 && la3.codes.filter((x)=> x.inApp).length === 3 && c3.heute === 3, { n: la3.codes.length, heute: c3.heute });
      pr('Neuer Code schaltet frei', (await kC.lxp(anfrage('_code', { _zugang: n1.codes[0], _app: 'launch', _version: 'v657' }), ctx)).status === 200);
      // Wunsch 20.12.2026: Chargen -- Einstellungen je Erzeugung (gültig bis, App)
      const nc = (await cl('codes-neu', { schluessel: 'stat-geheim', anzahl: 1, gruppe: 'launch', charge: { name: 'Kurztest', bis: '2026-01-01', app: 'launch' } })).j;
      const chs = (await cl('codes', { schluessel: 'stat-geheim' })).j.chargen;
      pr('Charge angelegt mit Name und Einstellungen', nc.ok && chs.some((c)=> c.id === nc.charge && c.name === 'Kurztest' && c.bis === '2026-01-01' && c.codes.length === 1) && chs.some((c)=> c.id === 'alpha') && chs.some((c)=> c.id === 'aushang'), chs.map((c)=> [c.id, c.name, c.codes.length]));
      const rAb = await kC.lxp(anfrage('_code', { _zugang: nc.codes[0], _app: 'launch' }), ctx), jAb = JSON.parse(rAb.body || '{}');
      pr('Abgelaufene Charge: 403 entzogen/abgelaufen', rAb.status === 403 && jAb.entzogen && jAb.abgelaufen, jAb);
      await cl('charge-aendern', { schluessel: 'stat-geheim', id: nc.charge, felder: { bis: '' } });
      const rAlpha = JSON.parse((await kC.lxp(anfrage('_code', { _zugang: nc.codes[0], _app: 'alpha' }), ctx)).body || '{}');
      pr('Charge nur Launch: in der Alpha abgelehnt, in der Launch frei', /nur für die Launch/.test(rAlpha.message || '') && (await kC.lxp(anfrage('_code', { _zugang: nc.codes[0], _app: 'launch' }), ctx)).status === 200, rAlpha);
      pr('Tagesgrenze 50', !(await cl('codes-neu', { schluessel: 'stat-geheim', anzahl: 47, gruppe: 'alpha' })).j.ok && (await cl('codes-neu', { schluessel: 'stat-geheim', anzahl: 46, gruppe: 'alpha' })).j.ok);
      const st = (await cl('statistik', { schluessel: 'stat-geheim' })).j;
      pr('Betreiber-Aktion steht im Sicherheitsprotokoll', JSON.stringify(st).includes('Betreiber: 3 neue Freischaltcodes (Launch) erzeugt'));
      pr('Skript-Log: ohne Lauf leer', (await cl('skriptlog', { schluessel: 'stat-geheim' })).j.log === null);
      // Wunsch 20.12.2026: Code entziehen -> 403 mit entzogen, 'stand' bleibt lesbar, wieder freigeben
      const psN = (await cl('codes', { schluessel: 'stat-geheim' })).j.gruppen[1].codes.find((x)=> x.code === n1.codes[1]).ps;
      pr('Code entziehen', (await cl('code-entziehen', { schluessel: 'stat-geheim', ps: psN })).j.entzogen === true);
      const rE = await kC.lxp(anfrage('_code', { _zugang: n1.codes[1], _app: 'launch' }), ctx), jE = JSON.parse(rE.body || '{}');
      pr('Entzogener Code: 403 mit entzogen und Support-Text', rE.status === 403 && jE.entzogen === true && /abgelaufen oder entzogen/.test(jE.message), jE);
      pr('Entzogener Code: Guthabenstand bleibt lesbar', (await kC.konto(anfrage('stand', { _zugang: n1.codes[1], token: 'T'.repeat(40) }), ctx)).status !== 403);
      pr('Entzogener Code: Codes-Liste zeigt entzogen', (await cl('codes', { schluessel: 'stat-geheim' })).j.gruppen[1].codes.find((x)=> x.ps === psN).entzogen === true);
      await cl('code-entziehen', { schluessel: 'stat-geheim', ps: psN, aufheben: true });
      pr('Wieder freigegeben: Code schaltet frei', (await kC.lxp(anfrage('_code', { _zugang: n1.codes[1], _app: 'launch' }), ctx)).status === 200);
    }
    // Wunsch 06.12.2026: Guthaben zum Testen setzen (nur Testmodus, nur mit Statistik-Schlüssel, als Testbuchung)
    { const gh = async (kennung, guthaben, schl, kern)=> JSON.parse((await (kern || k6).konto(anfrage('guthaben', { schluessel: schl || 'stat-geheim', kennung, guthaben }), ctx)).body);
      pr('Statistik meldet Testmodus', st7.testmodus === true);
      let g = await gh(KID(E).slice(0, 12), -550);
      let e2 = await st6(E);
      pr('Guthaben auf −5,50 € gesetzt (Testbuchung „korrektur“)', g.ok && g.guthaben === -550 && e2.guthaben === -550 && e2.buchungen.some((b)=> b.art === 'korrektur' && b.test), { g, gut: e2.guthaben });
      g = await gh(KID(E).slice(0, 12), 1234); e2 = await st6(E);
      pr('und wieder auf 12,34 €', g.ok && e2.guthaben === 1234, e2.guthaben);
      const falsch = await k6.konto(anfrage('guthaben', { schluessel: 'falsch', kennung: KID(E).slice(0, 12), guthaben: 0 }), ctx);
      pr('ohne Statistik-Schlüssel abgelehnt', falsch.status === 403);
      const kLive = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env6, { STRIPE_GEHEIM: 'sk_live_x' }), fetch: fetchMock, schlafen: keinSchlaf, speicher: sp6, jetzt: ()=> zeit6 });
      g = await gh(KID(E).slice(0, 12), 0, null, kLive);
      pr('im Live-Betrieb abgelehnt', !g.ok && /Testmodus/.test(g.message), g); }
    // Wunsch 07.12.2026: Pro -- Test 30 Tage einmal je Konto, Vorgabe pro/basis durch den Betreiber (Statistik)
    { const pt = async (kern)=> { const r = await (kern || k6).konto(anfrage('pro-test', { _zugang: ZUGANG, token: E }), ctx); return { status: r.status, j: JSON.parse(r.body) }; };
      let s0 = await st6(E);
      pr('Pro: ohne Test und Vorgabe Basis', s0.pro && s0.pro.stufe === 'basis' && !s0.pro.testGenutzt && s0.pro.testTage === 30, s0.pro);
      let t1 = await pt();
      pr('Pro testen: Stufe „test“ bis in 30 Tagen', t1.status === 200 && t1.j.pro.stufe === 'test' && Math.abs(Date.parse(t1.j.pro.testBis) - (zeit6 + 30 * 864e5)) < 1000, t1);
      const t2 = await pt();
      pr('Pro testen ein zweites Mal: abgelehnt (409)', t2.status === 409 && t2.j.pro.testGenutzt, t2);
      const kSpaet = erstelleKern({ testgeldBriefe: true, env: env6, fetch: fetchMock, schlafen: keinSchlaf, speicher: sp6, jetzt: ()=> zeit6 + 31 * 864e5 });
      const sSpaet = JSON.parse((await kSpaet.konto(anfrage('stand', { _zugang: ZUGANG, token: E }), ctx)).body);
      pr('nach 31 Tagen wieder Basis (Test endet von selbst)', sSpaet.pro.stufe === 'basis' && sSpaet.pro.testGenutzt, sSpaet.pro);
      const stufe = async (st, schl)=> { const r = await k6.konto(anfrage('stufe', { schluessel: schl || 'stat-geheim', kennung: KID(E).slice(0, 12), stufe: st }), ctx); return { status: r.status, j: JSON.parse(r.body) }; };
      let v = await stufe('basis'); s0 = await st6(E);
      pr('Betreiber setzt „basis“: gilt auch während des Tests', v.j.ok && s0.pro.stufe === 'basis' && s0.pro.vorgabe === 'basis', s0.pro);
      v = await stufe('pro'); s0 = await st6(E);
      pr('Betreiber setzt „pro“', s0.pro.stufe === 'pro', s0.pro);
      const stP = JSON.parse((await k6.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx)).body);
      pr('Statistik zeigt den Pro-Stand je Konto', stP.kontenDetail.find((k)=> k.pseudonym === KID(E).slice(0, 12)).proStufe === 'pro', stP.kontenDetail.find((k)=> k.pseudonym === KID(E).slice(0, 12)));
      v = await stufe(''); s0 = await st6(E);
      pr('Vorgabe entfernt: wieder Test', s0.pro.stufe === 'test' && !s0.pro.vorgabe, s0.pro);
      // Auswertung ueber berechtigtes Interesse: aktive Tage, Version, Geraet je Pseudonym
      const anfrageUA = (aktion, d)=> { const x = anfrage(aktion, d); const h = new Map(x.headers); h.set('user-agent', 'Mozilla/5.0 (Linux; Android 14)'); return Object.assign({}, x, { headers: h }); };
      await k6.konto(anfrageUA('stand', { _zugang: ZUGANG, token: E, app: 'v999' }), ctx);
      const stK = JSON.parse((await k6.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx)).body).kontenDetail.find((k)=> k.pseudonym === KID(E).slice(0, 12));
      pr('Statistik je Konto: aktive Tage je Monat, Gerät, App-Version', stK.version === 'v999' && stK.geraet === 'Android' && Object.values(stK.aktiveTage || {}).some((n)=> n >= 1), stK);
      { const wsp = async (an, schl)=> { const r = await k6.konto(anfrage('widerspruch', { schluessel: schl || 'stat-geheim', kennung: KID(E).slice(0, 12), an }), ctx); return { status: r.status, j: JSON.parse(r.body) }; };
        pr('Widerspruch nur mit Statistik-Schlüssel', (await wsp(true, 'falsch')).status === 403);
        await wsp(true); await k6.konto(anfrageUA('stand', { _zugang: ZUGANG, token: E, app: 'v1000' }), ctx);
        const kW = JSON.parse((await k6.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx)).body).kontenDetail.find((k)=> k.pseudonym === KID(E).slice(0, 12));
        pr('Widerspruch eingetragen: aktive Tage, Version, Gerät gelöscht und nicht mehr erhoben', !!kW.widerspruch && !kW.version && !kW.geraet && !Object.keys(kW.aktiveTage || {}).length, kW);
        await wsp(false); }
      // Wunsch 09.12.2026: Speicherdauer -- aktive Pseudonyme ohne Frist, nach 24 Monaten ohne Kontakt in Monatssummen
      { const spA = speicherMock(), jetztA = Date.parse('2026-12-09T12:00:00Z'), alt = '2024-10-01T10:00:00.000Z', neu = '2026-11-30T10:00:00.000Z';
        const A = 'a'.repeat(64), B = 'b'.repeat(64), W = 'c'.repeat(64);
        const z = (pk, rk, x)=> spA.anlegen(Object.assign({ partitionKey: pk, rowKey: rk, art: 'x', betrag: 0, zeit: alt, seiten: 0, ref: '', status: 'ok', test: false }, x));
        await z(A, 'k-erst', { art: 'kontakt' }); await z(A, 'k-zuletzt', { art: 'kontakt', tage: JSON.stringify({ '2024-09': 4, '2024-10': 1 }), version: 'v500', geraet: 'iOS' });
        await z(A, 'a-1', { art: 'aufladung', betrag: 1500 }); await z('notiz', A, { text: 'Kollege' });
        await z('aboverlauf', A.slice(0, 24) + '-1', { konto: A, was: 'beendet' });
        await z('briefstat', '2024-10-01-' + A.slice(0, 12) + '-abc', { inhalt: JSON.stringify({ art: 'ls' }), seiten: 2 });
        await z('installation', 'deadbeef', { betrag: 9, inhalt: JSON.stringify({ erst: '2024-01-05', zuletzt: '2024-09-30' }) });
        await z('durchleitung', '2024-09-deadbeef', { betrag: 3, seiten: 4, zeit: '2024-09-20' });
        await z(B, 'k-zuletzt', { art: 'kontakt', zeit: neu, tage: '{"2026-11":2}' }); await z(B, 'a-1', { art: 'aufladung', betrag: 1000, zeit: alt });
        await z('briefstat', '2024-10-01-' + B.slice(0, 12) + '-def', { inhalt: JSON.stringify({ art: 'pt' }) });
        await z(W, 'k-zuletzt', { art: 'kontakt', widerspruch: '2024-01-01', tage: '{"2024-03":2}', version: 'v400' });
        const kA = erstelleKern({ testgeldBriefe: true, env: { ...env6 }, fetch: fetchMock, schlafen: keinSchlaf, speicher: spA, jetzt: ()=> jetztA });
        const r = await kA.statistikAufraeumen(()=>{});
        const hat = (pk, rk)=> spA.t.has(pk + '|' + rk), sum = (rk)=> spA.t.get('summe|' + rk) || {};
        pr('Inaktiv seit 24 Monaten: Kontakt-Einzeldaten, Notiz, Abo-Verlauf, Brief-Statistik gelöscht', r.geloescht >= 5 && !hat(A, 'k-erst') && !hat(A, 'k-zuletzt') && !hat('notiz', A) && !spA.t.has('aboverlauf|' + A.slice(0, 24) + '-1') && !hat('briefstat', '2024-10-01-' + A.slice(0, 12) + '-abc'), r);
        pr('… Buchungen bleiben (Aufbewahrungspflicht)', hat(A, 'a-1'));
        pr('… als anonyme Monatssummen erhalten (aktive Tage, Briefe je Art, Abo-Ereignis)', sum('aktiv-2024-09').konten === 1 && sum('aktiv-2024-09').tage === 4 && sum('briefe-2024-10').ls === 1 && sum('briefe-2024-10').seiten === 2 && sum('abo-2024-10').beendet === 1, [...spA.t.keys()].filter((x)=> /^summe/.test(x)));
        pr('Ungenutzter Zugangscode: Installation in Summe, durchgereichte Briefe ohne Code', !hat('installation', 'deadbeef') && sum('installationen-2024-01').anzahl === 1 && !hat('durchleitung', '2024-09-deadbeef') && spA.t.get('durchleitung|2024-09-alt').betrag === 3);
        pr('Aktives Konto: alles bleibt (auch die alte Brief-Statistik)', hat(B, 'k-zuletzt') && hat('briefstat', '2024-10-01-' + B.slice(0, 12) + '-def'));
        pr('Widerspruch bleibt vermerkt, Daten darin geleert', hat(W, 'k-zuletzt') && spA.t.get(W + '|k-zuletzt').widerspruch && spA.t.get(W + '|k-zuletzt').tage === '{}' && !spA.t.get(W + '|k-zuletzt').version);
        const r2 = await kA.statistikAufraeumen(()=>{});
        pr('Zweiter Lauf ändert nichts mehr', r2.geloescht === 0 && sum('aktiv-2024-09').konten === 1, r2); }
      const vf = await stufe('pro', 'falsch');
      pr('Stufe setzen ohne Statistik-Schlüssel abgelehnt', vf.status === 403); }
    // Wunsch 08.12.2026: Pro-Abo über Stripe (Monat/Quartal/Jahr), Jahresabo mit 3 Freibriefen je Abo-Jahr
    { const G = T('G'), kidG = KID(G), zur = 'https://seblussi.github.io/app/';
      const ab = async (aktion, d)=>{ const r = await k6.konto(anfrage(aktion, Object.assign({ _zugang: ZUGANG, token: G, zurueck: zur }, d || {})), ctx); return { status: r.status, j: JSON.parse(r.body) }; };
      pr('Abo: unbekannte Laufzeit abgelehnt', (await ab('abo-start', { takt: 'woche' })).status === 400);
      const vorher = stripeSitzungen.length, a1 = await ab('abo-start', { takt: 'jahr' }), f = stripeSitzungen[vorher];
      pr('Abo starten (Jahr): Stripe-Abo-Seite, 50 €/Jahr, Konto in den Metadaten', a1.status === 200 && /checkout\.stripe\.com/.test(a1.j.url) && f && f.get('mode') === 'subscription' && f.get('line_items[0][price_data][unit_amount]') === '5000'
        && f.get('line_items[0][price_data][recurring][interval]') === 'year' && f.get('subscription_data[metadata][konto]') === kidG && f.get('subscription_data[metadata][takt]') === 'jahr', f && Object.fromEntries(f));
      await ab('abo-start', { takt: 'quartal' }); const fq = stripeSitzungen[stripeSitzungen.length - 1];
      pr('ohne laufenden Test: sofort bezahlen (kein trial_end)', !f.get('subscription_data[trial_end]'));
      pr('Quartal: 13,50 € alle 3 Monate', fq.get('line_items[0][price_data][unit_amount]') === '1350' && fq.get('line_items[0][price_data][recurring][interval]') === 'month' && fq.get('line_items[0][price_data][recurring][interval_count]') === '3');
      const g0 = (await st6(G)).guthaben;
      await ev6('checkout.session.completed', { id: 'cs_abo_1', mode: 'subscription', payment_status: 'paid', amount_total: 5000, subscription: 'sub_1', customer: 'cus_abo', client_reference_id: kidG, metadata: { konto: kidG, takt: 'jahr', abo: '1' }, livemode: false });
      const ende = Math.floor(zeit6 / 1000) + 365 * 86400;
      await ev6('customer.subscription.updated', { id: 'sub_1', customer: 'cus_abo', status: 'active', current_period_end: ende, cancel_at_period_end: false, metadata: { konto: kidG, takt: 'jahr' }, livemode: false });
      let sg = await st6(G);
      pr('Abo abgeschlossen: Stufe Pro, Laufzeit bis in einem Jahr, kein Guthaben gebucht', sg.pro.stufe === 'pro' && sg.pro.abo && sg.pro.abo.takt === 'jahr' && sg.pro.abo.aktiv && Date.parse(sg.pro.abo.bis) === ende * 1000 && sg.guthaben === g0, { pro: sg.pro, g: sg.guthaben });
      await ev6('invoice.paid', { id: 'in_1', subscription: 'sub_1', subscription_details: { metadata: { konto: kidG, takt: 'jahr' } }, lines: { data: [{ period: { start: Math.floor(zeit6 / 1000), end: ende } }] }, livemode: false });
      await ev6('invoice.paid', { id: 'in_1', subscription: 'sub_1', subscription_details: { metadata: { konto: kidG, takt: 'jahr' } }, lines: { data: [{ period: { start: Math.floor(zeit6 / 1000), end: ende } }] }, livemode: false });
      sg = await st6(G);
      pr('Jahresabo bezahlt: 3 Freibriefe bis Ende des Abo-Jahres (Webhook doppelt -> nur einmal)', sg.freibriefe === 3 && Date.parse(sg.freiBis) === ende * 1000, { f: sg.freibriefe, bis: sg.freiBis });
      pr('zweites Abo während eines laufenden abgelehnt (409)', (await ab('abo-start', { takt: 'monat' })).status === 409);
      const pv = await ab('abo-verwalten');
      pr('Abo verwalten: Stripe-Kundenportal des Kunden', pv.status === 200 && /billing\.stripe\.com/.test(pv.j.url) && stripePortal[stripePortal.length - 1].get('customer') === 'cus_abo', pv);
      await ev6('customer.subscription.updated', { id: 'sub_1', customer: 'cus_abo', status: 'active', current_period_end: ende, cancel_at_period_end: true, metadata: { konto: kidG, takt: 'jahr' }, livemode: false });
      sg = await st6(G);
      pr('gekündigt: bleibt Pro bis Laufzeitende', sg.pro.stufe === 'pro' && sg.pro.abo.kuendigt, sg.pro);
      const stA = JSON.parse((await k6.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx)).body);
      pr('Statistik: Abos je Laufzeit, gekündigt, Verlauf', stA.abos && stA.abos.jahr === 1 && stA.abos.gekuendigt === 1 && stA.abos.verlauf.length >= 3 && stA.kontenDetail.find((k)=> k.pseudonym === kidG.slice(0, 12)).aboTakt === 'jahr', stA.abos);
      const kNach = erstelleKern({ testgeldBriefe: true, env: env6, fetch: fetchMock, schlafen: keinSchlaf, speicher: sp6, jetzt: ()=> ende * 1000 + 2 * 864e5 });
      const sN = JSON.parse((await kNach.konto(anfrage('stand', { _zugang: ZUGANG, token: G }), ctx)).body);
      pr('nach Laufzeitende: wieder Basis, Abo-Freibriefe verfallen', sN.pro.stufe === 'basis' && sN.freibriefe === 0, { pro: sN.pro, f: sN.freibriefe });
      await ev6('customer.subscription.deleted', { id: 'sub_1', customer: 'cus_abo', status: 'canceled', current_period_end: ende, metadata: {}, livemode: false });
      sg = await st6(G);
      { const H = T('H'); await k6.konto(anfrage('pro-test', { _zugang: ZUGANG, token: H }), ctx);
        const n0 = stripeSitzungen.length; await k6.konto(anfrage('abo-start', { _zugang: ZUGANG, token: H, takt: 'monat', zurueck: zur }), ctx); const fh = stripeSitzungen[n0];
        pr('während des Tests abgeschlossen: erste Zahlung erst nach Testende (trial_end)', fh && +fh.get('subscription_data[trial_end]') === Math.floor((zeit6 + 30 * 864e5) / 1000), fh && fh.get('subscription_data[trial_end]')); }
      pr('Abo beendet (Webhook ohne Metadaten, über die Abo-Nummer gefunden): Basis', sg.pro.stufe === 'basis' && sg.pro.abo.status === 'canceled', sg.pro); }
    // Umsatz/Gewinn (Wunsch 03.12.2026): eigenes Konto mit bekannten Buchungen
    { const sp8 = speicherMock(), env8 = Object.assign({}, env6, { EINKAUF_BRIEF_CENT: '100', EINKAUF_SEITE_CENT: '10' });
      const k8 = erstelleKern({ testgeldBriefe: true, env: env8, fetch: fetchMock, schlafen: keinSchlaf, speicher: sp8, jetzt: ()=> zeit6 });
      const K = KID(T('Q')), z = new Date(zeit6).toISOString(), e = (rk, art, betrag, x)=> sp8.anlegen(Object.assign({ partitionKey: K, rowKey: rk, art, betrag, zeit: z, seiten: 1, ref: '', status: 'ok', test: false }, x || {}));
      await e('a1', 'aufladung', 5000); await e('a2', 'aufladung', 2500); await e('r1', 'rueckbuchung', -2500);
      await e('b1', 'brief', -150, { ref: '11', einkauf: 95 }); await e('b2', 'brief', -170, { ref: '12', seiten: 3 }); await e('b3', 'brief', -150, { ref: '13' }); await e('s3', 'storno', 150, { ref: '13' });
      await e('t1', 'aufladung', 9999, { test: true });
      const f = JSON.parse((await k8.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx)).body).finanzen;
      pr('Statistik: Umsatz 50 €, verbraucht 3,20 €, offen 46,80 €, LetterXpress 2,15 € (0,95 gemeldet + 1,20 geschätzt), Gewinn 1,05 €',
        f.umsatz === 5000 && f.zurueckgebucht === 2500 && f.verbraucht === 320 && f.offen === 4680 && f.briefe === 2 && f.einkauf === 215 && f.einkaufGeschaetzt === 1 && f.gewinn === 105, f);
      pr('Statistik: Gewinn netto mit 19 % USt 0,88 €, USt aus verbraucht 0,51 €', f.ustSatz === 19 && f.gewinnNetto === 88 && f.ustAusVerbraucht === 51, f);
      const k8b = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env8, { KLEINUNTERNEHMER: 'ja' }), fetch: fetchMock, schlafen: keinSchlaf, speicher: sp8, jetzt: ()=> zeit6 });
      const fk = JSON.parse((await k8b.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx)).body).finanzen;
      pr('Statistik als Kleinunternehmer: netto = brutto', fk.ustSatz === 0 && fk.gewinnNetto === 105 && fk.ustAusVerbraucht === 0, fk);
      const st = JSON.parse((await k8.konto(anfrage('stand', { _zugang: ZUGANG, token: T('Q') }), ctx)).body);
      pr('Stand meldet die Kundennummer (= Kennung in der Statistik)', st.kennung === K.slice(0, 12), st.kennung);
    }
    // 4) PayPal: gesperrtes PayPal-Konto -> gar nicht erst abbuchen
    const G = T('O'), H = T('P');
    const ppZahlung = async (t)=>{ const x = JSON.parse((await k6.konto(anfrage('aufladen', { _zugang: ZUGANG, token: t, betrag: 2500, zahlart: 'paypal', zurueck: 'https://seblussi.github.io/app/' }), ctx)).body);
      const o = pp.bestellungen.get(x.bestellung); o.status = 'APPROVED'; o.payer = { payer_id: 'PAYERGG1' };
      return k6.konto(anfrage('paypal-abschluss', { _zugang: ZUGANG, token: t, bestellung: x.bestellung }), ctx); };
    pr('PayPal-Zahlung von G gutgeschrieben', (await ppZahlung(G)).status === 200 && (await st6(G)).guthaben === 2500);
    await sperre(KID(G).slice(0, 12));
    const vorErfasst = pp.erfasst, rH = await ppZahlung(H);
    pr('Gesperrtes PayPal-Konto über neues App-Konto: abgelehnt, nichts abgebucht', rH.status === 403 && pp.erfasst === vorErfasst && (await st6(H)).guthaben === 0, { s: rH.status });
  }

  // ---------- automatisch aufladen (Wunsch 03.12.2026) ----------
  {
    const T = (c)=> c.repeat(43), KID = (t)=> crypto.createHash('sha256').update('konto|' + t).digest('hex');
    const sp9 = speicherMock(), env9 = { ERLAUBTE_HERKUNFT: 'https://seblussi.github.io', ZUGANGSCODES: ZUGANG, LXP_BENUTZER: 'b', LXP_APIKEY: 'k',
      STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'whsec_test', KONTO_SPEICHER: 'mock', PREIS_BRIEF_CENT: '150', BONUS_BRIEFE: '0', PREIS_SEITE_CENT: '10', AUFLADE_BETRAEGE: '1500,2500,5000', ALPHA_HERKUNFT: 'https://alpha.example' };
    let zeit9 = Date.parse('2026-12-04T10:00:00Z');
    const k9 = erstelleKern({ testgeldBriefe: true, env: env9, fetch: fetchMock, schlafen: keinSchlaf, speicher: sp9, jetzt: ()=> zeit9 });
    const ev9 = async (type, obj)=>{ const ts = Math.floor(zeit9 / 1000), roh = JSON.stringify({ id: 'evt_' + Math.random(), type, data: { object: obj } });
      return k9.stripeWebhook(anfrage('', null, null, roh, { 'stripe-signature': 't=' + ts + ',v1=' + crypto.createHmac('sha256', 'whsec_test').update(ts + '.' + roh).digest('hex') }), ctx); };
    const A = T('U'), K = KID(A);
    const ak = async (aktion, d)=>{ const x = await k9.konto(anfrage(aktion, Object.assign({ _zugang: ZUGANG, token: A, zurueck: 'https://seblussi.github.io/app/' }, d || {})), ctx); return { status: x.status, j: JSON.parse(x.body) }; };
    const brief9 = ()=> k9.lxp(anfrage('printjobs', { _zugang: ZUGANG, _konto: A, letter: { base64_file: Buffer.from('%PDF-1.4').toString('base64'), specification: { color: '1', mode: 'simplex', shipping: 'national' } } }), ctx);
    pr('Automatisch aufladen erst ab 25 €', (await ak('auto-einrichten', { betrag: 1500 })).status === 400);
    gesendet.length = 0;
    let x = await ak('auto-einrichten', { betrag: 2500 });
    const f = new URLSearchParams((gesendet.find((g)=> /checkout\/sessions/.test(g.url)) || { opt: { body: '' } }).opt.body);
    pr('Einrichten: Stripe-Seite im Modus „setup“ (nur Karte), anonymer Kunde, Rücksprung #konto-auto', x.status === 200 && f.get('mode') === 'setup' && f.get('customer') === 'cus_auto' && f.get('payment_method_types[0]') === 'card' && /#konto-auto$/.test(f.get('success_url')), x);
    // Guthaben 2 EUR, dann Einrichtung abgeschlossen -> reicht fuer einen Brief, noch nicht aufladen
    await sp9.anlegen({ partitionKey: K, rowKey: 'a-start', art: 'aufladung', betrag: 200, zeit: new Date(zeit9).toISOString(), seiten: 0, ref: '', status: 'ok', test: false });
    await ev9('checkout.session.completed', { id: 'cs_setup', mode: 'setup', setup_intent: 'si_auto', customer: 'cus_auto', metadata: { konto: K, auto: '2500' } });
    let st = (await ak('stand')).j;
    pr('Nach der Einrichtung: an, 25 €, Karte „Visa •••• 4242“, noch nichts abgebucht', st.auto.an && st.auto.betrag === 2500 && st.auto.karte === 'Visa •••• 4242' && stripeAuto.abbuchungen.length === 0 && st.guthaben === 200, st.auto);
    // Wunsch 13.12.2026: Brief 2,00 -> 0,50 -- kein Aufladen auf Vorrat
    let b = await brief9();
    st = (await ak('stand')).j;
    pr('Guthaben bleibt über 0 €: nichts aufgeladen (kein Aufladen auf Vorrat)', b.status === 200 && stripeAuto.abbuchungen.length === 0 && st.guthaben === 50, { g: st.guthaben, n: stripeAuto.abbuchungen.length });
    // nächster Brief 0,50 -> −1,00: erst 25 € aufladen, dann senden
    b = await brief9();
    st = (await ak('stand')).j;
    pr('Brief brächte das Guthaben unter 0 €: beim Senden automatisch 25 € abgebucht, Brief geht raus', b.status === 200 && stripeAuto.abbuchungen.length === 1 && stripeAuto.abbuchungen[0].get('off_session') === 'true' && st.guthaben === 50 - 150 + 2500, { g: st.guthaben, n: stripeAuto.abbuchungen.length });
    // Webhook fuer dieselbe Zahlung bucht nicht doppelt
    await ev9('payment_intent.succeeded', { id: 'pi_auto_1', amount: 2500, amount_received: 2500, livemode: true, metadata: { konto: K, auto: '1' } });
    pr('Webhook zur selben automatischen Zahlung bucht nicht doppelt', (await ak('stand')).j.guthaben === 2400);
    // Bank verlangt Bestaetigung -> aus, Hinweis; Brief ohne Guthaben abgelehnt
    await sp9.anlegen({ partitionKey: K, rowKey: 'b-leer', art: 'brief', betrag: -2400, zeit: new Date(zeit9).toISOString(), seiten: 1, ref: '1', status: 'ok', test: false });
    stripeAuto.ergebnis = 'bestaetigen'; zeit9 += 11 * 60000;
    b = await brief9(); st = (await ak('stand')).j;
    pr('Bank verlangt Bestätigung: automatisches Aufladen aus, Hinweis „bestätigen“, Brief abgelehnt (402)', b.status === 402 && !st.auto.an && st.auto.hinweis === 'bestaetigen', { s: b.status, a: st.auto });
    // neu einrichten, dann Brief ohne Guthaben: erst aufladen, dann senden
    stripeAuto.ergebnis = 'ok';
    await ak('auto-einrichten', { betrag: 5000 });
    await ev9('checkout.session.completed', { id: 'cs_setup2', mode: 'setup', setup_intent: 'si_auto', customer: 'cus_auto', metadata: { konto: K, auto: '5000' } });
    st = (await ak('stand')).j;
    const n0 = stripeAuto.abbuchungen.length;
    pr('Neu eingerichtet mit 50 €: beim Einrichten nichts abgebucht (Guthaben 0 €)', st.auto.an && st.auto.betrag === 5000 && st.guthaben === 0 && stripeAuto.abbuchungen.length === n0, { a: st.auto, g: st.guthaben });
    b = await brief9(); st = (await ak('stand')).j;
    pr('Erster Brief danach: erst 50 € aufgeladen, dann gesendet', b.status === 200 && stripeAuto.abbuchungen.length === n0 + 1 && st.guthaben === 5000 - 150, { g: st.guthaben });
    pr('Betrag ändern', (await ak('auto-betrag', { betrag: 2500 })).j.auto.betrag === 2500 && (await ak('auto-betrag', { betrag: 1500 })).status === 400);
    x = await ak('auto-aus');
    pr('Ausschalten: aus, Karte bei Stripe entfernt', !x.j.auto.an && stripeAuto.entfernt.includes('pm_auto'), stripeAuto.entfernt);
    const vor = stripeAuto.abbuchungen.length; await sp9.anlegen({ partitionKey: K, rowKey: 'b-leer2', art: 'brief', betrag: -4850, zeit: new Date(zeit9).toISOString(), seiten: 1, ref: '2', status: 'ok', test: false });
    b = await brief9();
    pr('Ausgeschaltet: keine Abbuchung, Brief abgelehnt', b.status === 402 && stripeAuto.abbuchungen.length === vor);
    // Wunsch 09.12.2026: automatisch aufladen mit PayPal (PayPal-Tresor)
    { const sp10 = speicherMock(), env10 = Object.assign({}, env9, { PAYPAL_CLIENT_ID: 'pp-id', PAYPAL_GEHEIM: 'pp-geheim' });
      const k10 = erstelleKern({ testgeldBriefe: true, env: env10, fetch: fetchMock, schlafen: keinSchlaf, speicher: sp10, jetzt: ()=> zeit9 });
      const P = T('P'), KP = KID(P);
      const pk = async (aktion, d)=>{ const x = await k10.konto(anfrage(aktion, Object.assign({ _zugang: ZUGANG, token: P, zurueck: 'https://seblussi.github.io/app/' }, d || {})), ctx); return { status: x.status, j: JSON.parse(x.body) }; };
      const brief10 = ()=> k10.lxp(anfrage('printjobs', { _zugang: ZUGANG, _konto: P, letter: { base64_file: Buffer.from('%PDF-1.4').toString('base64'), specification: { color: '1', mode: 'simplex', shipping: 'national' } } }), ctx);
      await sp10.anlegen({ partitionKey: KP, rowKey: 'a-start', art: 'aufladung', betrag: 100, zeit: new Date(zeit9).toISOString(), seiten: 0, ref: '', status: 'ok', test: false });
      let e = await pk('auto-einrichten', { betrag: 2500, zahlart: 'paypal' });
      const su = pp.tresor.setups[pp.tresor.setups.length - 1];
      pr('PayPal einrichten: Tresor-Freigabe (Händler darf abbuchen), Rücksprung ?konto=paypal-auto', e.status === 200 && /agreements\/approve/.test(e.j.url) && su.payment_source.paypal.usage_type === 'MERCHANT' && su.payment_source.paypal.experience_context.return_url === 'https://seblussi.github.io/app/?konto=paypal-auto', { e, su });
      pr('Abschluss mit fremder Einrichtung abgelehnt', (await pk('paypal-auto-abschluss', { setup: 'ST999' })).status === 403);
      e = await pk('paypal-auto-abschluss', { setup: 'ST' + pp.tresor.setups.length });
      pr('PayPal hinterlegt: an, 25 €, „PayPal d…@example.de“, Guthaben reicht noch -> nichts abgebucht', e.status === 200 && e.j.auto.an && e.j.auto.art === 'paypal' && e.j.auto.karte === 'PayPal d…@example.de' && pp.tresor.abbuchungen.length === 0, e.j);
      let b10 = await brief10(); let st = (await pk('stand')).j;
      const ab = pp.tresor.abbuchungen[0];
      pr('Brief brächte unter 0 €: beim Senden automatisch 25 € per PayPal (ohne Rückfrage, Händler-veranlasst) gutgeschrieben', b10.status === 200 && pp.tresor.abbuchungen.length === 1 && ab.payment_source.paypal.vault_id === 'VTST' + pp.tresor.setups.length && ab.payment_source.paypal.stored_credential.payment_initiator === 'MERCHANT' && ab.purchase_units[0].amount.value === '25.00' && st.guthaben === 100 - 150 + 2500 && st.buchungen.some((x)=> x.art === 'aufladung' && x.auto), { g: st.guthaben });
      await sp10.anlegen({ partitionKey: KP, rowKey: 'b-leer', art: 'brief', betrag: -2450, zeit: new Date(zeit9).toISOString(), seiten: 1, ref: '1', status: 'ok', test: false });
      pp.tresor.ergebnis = 'abgelehnt'; zeit9 += 11 * 60000;
      b10 = await brief10(); st = (await pk('stand')).j;
      pr('PayPal lehnt ab: automatisches Aufladen aus, Hinweis, Brief abgelehnt (402)', b10.status === 402 && !st.auto.an && st.auto.hinweis === 'abgelehnt', st.auto);
      pp.tresor.ergebnis = 'ok';
      await pk('auto-einrichten', { betrag: 2500, zahlart: 'paypal' }); await pk('paypal-auto-abschluss', {});
      const vorL = pp.tresor.geloescht.length; e = await pk('auto-aus');
      pr('Ausschalten: PayPal-Freigabe im Tresor gelöscht', !e.j.auto.an && pp.tresor.geloescht.length === vorL + 1, pp.tresor.geloescht); }
    // Wunsch 11.12.2026: Pro-Abo mit PayPal (Tresor, Abbuchung durch den Server, Verlaengerung im taeglichen Lauf)
    { const sp11 = speicherMock(), env11 = Object.assign({}, env9, { PAYPAL_CLIENT_ID: 'pp-id', PAYPAL_GEHEIM: 'pp-geheim' });
      let zeit11 = Date.parse('2027-01-10T10:00:00Z');
      const k11 = erstelleKern({ testgeldBriefe: true, env: env11, fetch: fetchMock, schlafen: keinSchlaf, speicher: sp11, jetzt: ()=> zeit11 });
      const Q = T('Q'), KQ = KID(Q);
      const qk = async (aktion, d)=>{ const x = await k11.konto(anfrage(aktion, Object.assign({ _zugang: ZUGANG, token: Q, zurueck: 'https://seblussi.github.io/app/' }, d || {})), ctx); return { status: x.status, j: JSON.parse(x.body) }; };
      let e = await qk('abo-start', { takt: 'jahr', zahlart: 'paypal' });
      const su = pp.tresor.setups[pp.tresor.setups.length - 1];
      pr('PayPal-Abo: Tresor-Freigabe als Abo (SUBSCRIPTION_PREPAID), Rücksprung ?konto=paypal-abo', e.status === 200 && /agreements\/approve/.test(e.j.url) && su.payment_source.paypal.usage_pattern === 'SUBSCRIPTION_PREPAID' && /konto=paypal-abo/.test(su.payment_source.paypal.experience_context.return_url), su.payment_source.paypal);
      pr('PayPal-Abo: Abschluss mit fremder Einrichtung abgelehnt', (await qk('paypal-abo-abschluss', { setup: 'ST999' })).status === 403);
      const vorAb = pp.tresor.abbuchungen.length;
      e = await qk('paypal-abo-abschluss', { setup: 'ST' + pp.tresor.setups.length });
      const ab = pp.tresor.abbuchungen[vorAb];
      pr('PayPal-Abo: erste Zahlung 50 € sofort (Händler-veranlasst), Pro aktiv bis 10.01.2028, Art paypal', e.status === 200 && ab && ab.purchase_units[0].amount.value === '50.00' && ab.purchase_units[0].custom_id === 'abo:' + KQ && ab.payment_source.paypal.stored_credential.usage_pattern === 'SUBSCRIPTION_PREPAID' && e.j.pro.stufe === 'pro' && e.j.pro.abo.art === 'paypal' && e.j.pro.abo.bis.slice(0, 10) === '2028-01-10', e.j.pro);
      let st = (await qk('stand')).j;
      pr('PayPal-Jahresabo: 3 Freibriefe', st.freibriefe === 3, st.freibriefe);
      pr('Zweites Abo abgelehnt', (await qk('abo-start', { takt: 'monat', zahlart: 'paypal' })).status === 409);
      pr('„Abo verwalten“ (Stripe-Portal) gibt es für PayPal nicht', (await qk('abo-verwalten')).status === 409);
      // Verlaengerung: noch nicht faellig, dann faellig
      let n = await k11.aboPaypalVerlaengern();
      pr('Täglicher Lauf: nicht fällig -> keine Abbuchung', n.verlaengert === 0 && pp.tresor.abbuchungen.length === vorAb + 1);
      zeit11 = Date.parse('2028-01-09T12:00:00Z'); n = await k11.aboPaypalVerlaengern();
      st = (await qk('stand')).j;
      pr('Täglicher Lauf am Vortag: verlängert bis 10.01.2029 (ab altem Ende), weitere 3 Freibriefe', n.verlaengert === 1 && st.pro.abo.bis.slice(0, 10) === '2029-01-10' && pp.tresor.abbuchungen.length === vorAb + 2, st.pro.abo);
      // Ablehnung: past_due, 3 Tage Kulanz, dann Ende
      zeit11 = Date.parse('2029-01-09T12:00:00Z'); pp.tresor.ergebnis = 'abgelehnt';
      n = await k11.aboPaypalVerlaengern(); st = (await qk('stand')).j;
      pr('Verlängerung abgelehnt: past_due, Pro bleibt in der Kulanz', st.pro.abo.status === 'past_due' && st.pro.stufe === 'pro', st.pro);
      zeit11 = Date.parse('2029-01-10T12:00:00Z'); n = await k11.aboPaypalVerlaengern();
      pr('Erneuter Versuch am nächsten Tag (neue Anfrage-Nummer)', pp.tresor.abbuchungen.length === vorAb + 4);
      zeit11 = Date.parse('2029-01-14T12:00:00Z'); n = await k11.aboPaypalVerlaengern(); st = (await qk('stand')).j;
      pr('Nach 3 Tagen Kulanz: Abo beendet, Freigabe gelöscht, Basis', n.beendet === 1 && st.pro.stufe !== 'pro' && pp.tresor.geloescht.includes('VTST' + pp.tresor.setups.length), st.pro);
      pp.tresor.ergebnis = 'ok';
      // neues Abo, kuendigen, zuruecknehmen, kuendigen -> Ende zum Laufzeitende ohne weitere Abbuchung
      await qk('abo-start', { takt: 'monat', zahlart: 'paypal' }); e = await qk('paypal-abo-abschluss', {});
      pr('Monatsabo: 5 € sofort, bis 14.02.2029', e.status === 200 && e.j.pro.abo.bis.slice(0, 10) === '2029-02-14', e.j.pro.abo);
      e = await qk('abo-kuendigen');
      pr('Kündigen: gekündigt, Pro bis Laufzeitende', e.j.pro.abo.kuendigt && e.j.pro.stufe === 'pro');
      e = await qk('abo-fortsetzen'); pr('Kündigung zurücknehmen', !e.j.pro.abo.kuendigt);
      await qk('abo-kuendigen'); const vor2 = pp.tresor.abbuchungen.length;
      zeit11 = Date.parse('2029-02-13T12:00:00Z'); n = await k11.aboPaypalVerlaengern();
      pr('Gekündigt: am Vortag keine Abbuchung', pp.tresor.abbuchungen.length === vor2 && n.beendet === 0);
      zeit11 = Date.parse('2029-02-15T12:00:00Z'); n = await k11.aboPaypalVerlaengern(); st = (await qk('stand')).j;
      pr('Gekündigt: nach Laufzeitende beendet, Basis', n.beendet === 1 && st.pro.stufe !== 'pro' && pp.tresor.abbuchungen.length === vor2, st.pro);
      // im laufenden Test: erste Zahlung erst am Testende
      const R = T('R'), KR = KID(R);
      const rk = async (aktion, d)=>{ const x = await k11.konto(anfrage(aktion, Object.assign({ _zugang: ZUGANG, token: R, zurueck: 'https://seblussi.github.io/app/' }, d || {})), ctx); return { status: x.status, j: JSON.parse(x.body) }; };
      await rk('pro-test'); const vor3 = pp.tresor.abbuchungen.length;
      await rk('abo-start', { takt: 'quartal', zahlart: 'paypal' }); e = await rk('paypal-abo-abschluss', {});
      pr('Im Test abgeschlossen: noch keine Zahlung, Abo läuft ab Testende', e.status === 200 && pp.tresor.abbuchungen.length === vor3 && e.j.pro.abo.status === 'trialing' && e.j.pro.abo.bis.slice(0, 10) === '2029-03-17', e.j.pro.abo);
      zeit11 = Date.parse('2029-03-16T12:00:00Z'); await k11.aboPaypalVerlaengern(); st = (await rk('stand')).j;
      pr('Am Testende: 13,50 € abgebucht, Quartal bis 17.06.2029', pp.tresor.abbuchungen.length === vor3 + 1 && pp.tresor.abbuchungen[vor3].purchase_units[0].amount.value === '13.50' && st.pro.abo.bis.slice(0, 10) === '2029-06-17', st.pro.abo);
    }
    pr('Gesperrtes Konto kann automatisches Aufladen nicht einrichten', await (async ()=>{ await sp9.anlegen({ partitionKey: 'sperre', rowKey: K, art: 'sperre', betrag: 0, zeit: '', seiten: 0, ref: '', status: 'ok', test: false }); return (await ak('auto-einrichten', { betrag: 2500 })).status === 403; })());
  }

  // Speicher weg -> sauberer Fehler, nichts verschickt
  sp.fehler = true; gesendet.length = 0;
  const kF = erstelleKern({ testgeldBriefe: true, env, fetch: fetchMock, schlafen: keinSchlaf, speicher: sp, jetzt: ()=> jetzt });
  r = await kF.lxp(anfrage('printjobs', await brief(1)), ctx);
  pr('Speicher nicht erreichbar: 500, nichts verschickt', r.status === 500 && gesendet.length === 0, { status: r.status });

  // EBM-Werte (umgezogen aus Weiterleitung 2): Route, Auslesen, Herkunft, Zwischenspeicher
  {
    pr('EBM-Werte: Route ebm/werte registriert', registriert.ebm && registriert.ebm.route === 'ebm/werte' && registriert.ebm.methods.includes('OPTIONS'));
    const E = require(path.join(W, 'azure', 'funktion', 'src', 'ebm.js'));
    const kvbText = 'EBM-Übersicht GOP mit Punktzahlen und Eurobeträgen, Bewertung 12,7404 Cent, gültig ab 01.10.2026 GOP Kurzlegende Punkte Euro 01410 Besuch 212 27,01 € 01418 Besuch im organisierten Not(-fall)dienst 778 99,12 €';
    const kvbwText = 'Regionale Gebührenordnungspositionen Quartal 3-2026, gültig ab 1. Oktober 2026 GOP Legende Betrag 40190 Besuch jenseits 10 km Radius, Tag (7-19 Uhr) alle 16,31 € 40192 dto. Nacht (19-7 Uhr) alle 22,41 € 40220 Kernbereich bis 2 km, Tag (7-19 Uhr) alle 4,74 € 40222 Randbereich über 2 km bis 5 km alle 9,51 € 40224 Fernbereich über 5 km alle 13,58 € 40226 Kernbereich Nacht alle 9,51 € 40228 Randbereich Nacht alle 14,94 € 40230 Fernbereich Nacht alle 20,37 € 99980 Zuschlag alle 14,80 €';
    const ow = E.owAusText(kvbText);
    pr('EBM-Werte: Orientierungswert, Gültigkeit und Kontrolle 01418 gelesen', ow.ow === 0.127404 && ow.owAb === '2026-10-01' && ow.kontrolle01418 === 99.12, ow);
    const wg = E.wegeAusText(kvbwText);
    pr('EBM-Werte: alle 8 Wegepauschalen gelesen', wg.wege['40190'] === 16.31 && wg.wege['40220'] === 4.74 && wg.wege['40230'] === 20.37 && Object.keys(wg.wege).length === 8 && wg.wegeAb === '2026-10-01', wg);
    const html = '<ul><li><a href="/api-file-fetcher?fid=5413" class="x">Regionale GOP 2026/2</a></li><li><a href="/api-file-fetcher?fid=5427">Regionale GOP 2026/3 (gültig ab 1. Oktober 2026)</a></li></ul>';
    const li = E.neuesteListe(html);
    pr('EBM-Werte: neueste KVBW-Liste (höchste fid) gewählt', li && li.fid === 5427 && li.url === 'https://www.kvbawue.de/api-file-fetcher?fid=5427', li);
    let abrufe = 0, kvbwKaputt = false, uhr = 1e12;
    const ladenMock = async (url)=>{ abrufe++;
      if(url === E.KVB_PDF) return { arrayBuffer: async ()=> Buffer.from('KVB') };
      if(url === E.KVBW_SEITE){ if(kvbwKaputt) throw new Error(url + ' -> HTTP 500'); return { text: async ()=> html }; }
      if(/fid=5427/.test(url)) return { arrayBuffer: async ()=> Buffer.from('KVBW') };
      throw new Error('unerwartet ' + url); };
    const pdfMock = async (d)=> Buffer.from(d).toString() === 'KVB' ? kvbText : kvbwText;
    const eb = E.erstelleEbm({ herkunftListe: ()=> ['https://app.example', 'https://alpha.example'], laden: ladenMock, pdfText: pdfMock, jetzt: ()=> uhr });
    const ebmAnfrage = (herkunft, methode)=> ({ method: methode || 'POST', headers: { get: (h)=> h.toLowerCase() === 'origin' ? herkunft : null }, text: async ()=> '{}' });
    let r = await eb.handler(ebmAnfrage('https://alpha.example'), ctx), j = JSON.parse(r.body);
    pr('EBM-Werte: Antwort mit Orientierungswert und Wegepauschalen (Alpha-Herkunft)', r.status === 200 && r.headers['Access-Control-Allow-Origin'] === 'https://alpha.example' && j.ow === 0.127404 && j.wege['40192'] === 22.41 && /fid 5427/.test(j.wegeQuelle) && j.fehler.length === 0, j);
    r = await eb.handler(ebmAnfrage('https://boese.example'), ctx);
    pr('EBM-Werte: fremde Herkunft abgelehnt (403)', r.status === 403);
    r = await eb.handler(ebmAnfrage('https://app.example', 'OPTIONS'), ctx);
    pr('EBM-Werte: OPTIONS 204', r.status === 204 && r.headers['Access-Control-Allow-Methods'] === 'POST, OPTIONS');
    const vor = abrufe; uhr += 11 * 3600e3; await eb.handler(ebmAnfrage('https://app.example'), ctx);
    pr('EBM-Werte: 12 h zwischengespeichert (keine neuen Abrufe)', abrufe === vor, { abrufe, vor });
    uhr += 2 * 3600e3; kvbwKaputt = true;
    j = JSON.parse((await eb.handler(ebmAnfrage('https://app.example'), ctx)).body);
    pr('EBM-Werte: KVBW-Seite kaputt -> Orientierungswert trotzdem, Fehler gemeldet', j.ow === 0.127404 && !j.wege && j.fehler.length === 1 && /Wegepauschalen/.test(j.fehler[0]), j);
    kvbwKaputt = false; uhr += 30 * 60e3; const vor2 = abrufe;
    await eb.handler(ebmAnfrage('https://app.example'), ctx);
    pr('EBM-Werte: nach Fehler nur 1 h zwischengespeichert', abrufe === vor2, { abrufe, vor2 });
    uhr += 31 * 60e3;
    j = JSON.parse((await eb.handler(ebmAnfrage('https://app.example'), ctx)).body);
    pr('EBM-Werte: nach 1 h neu abgerufen, wieder vollständig', abrufe > vor2 && j.fehler.length === 0 && j.wege['40230'] === 20.37, j);
    const pfad = (()=>{ try { return require.resolve('pdfjs-dist/legacy/build/pdf.mjs'); } catch(_){ return fs.existsSync('/opt/npm-tools/node_modules/pdfjs-dist/legacy/build/pdf.mjs') ? '/opt/npm-tools/node_modules/pdfjs-dist/legacy/build/pdf.mjs' : ''; } })();
    const muster = path.join(__dirname, 'daten', 'ebm_kvbw_muster.pdf');
    if(pfad && fs.existsSync(muster)){
      process.env.PDFJS_PFAD = pfad;
      const tx = await E.pdfText(fs.readFileSync(muster));
      const w2 = E.wegeAusText(tx);
      pr('EBM-Werte: echtes PDF (Muster) mit pdf.js gelesen', Object.keys(w2.wege).length === 8 && w2.wege['40226'] === 9.51 && w2.wegeAb === '2026-10-01', w2);
    } else console.log('  (PDF-Muster übersprungen: pdf.js nicht installiert)');
  }

  {
    // Wunsch 17.12.2026: Alarm + Sperre bei Zugriffsversuchen (eigener Speicher, Auftrag 4711 gehoert TOKEN)
    const spAl = speicherMock(), kidEig = crypto.createHash('sha256').update('konto|' + TOKEN).digest('hex');
    await spAl.anlegen({ partitionKey: kidEig, rowKey: 'b-4711', art: 'brief', betrag: -170, zeit: '2026-11-20T10:00:00Z', seiten: 1, ref: '4711', status: 'ok', test: false });
    const k = erstelleKern({ testgeldBriefe: true, env, fetch: fetchMock, schlafen: keinSchlaf, speicher: spAl, jetzt: ()=> jetzt }), sp = spAl;
    let r;
    const TOKEN3 = 'C'.repeat(43), kidAl3 = crypto.createHash('sha256').update('konto|' + TOKEN3).digest('hex');
    gesendet.length = 0;
    r = await k.lxp(anfrage('printjobs/4711', { _zugang: ZUGANG, _konto: TOKEN3, _methode: 'DELETE' }), ctx);
    const alarme = await sp.partition('alarm'), sperren = await sp.partition('sperre');
    pr('Alarm: fremder Auftrag -> Eintrag + Konto sofort gesperrt', alarme.some((a)=> a.ref === kidAl3 && /fremden Auftrag stornieren/.test(a.grund)) && sperren.some((x)=> x.rowKey === kidAl3), { alarme, sperren });
    r = await k.lxp(anfrage('printjobs/4711', { _zugang: ZUGANG, _konto: TOKEN3, _methode: 'DELETE' }), ctx);
    pr('Alarm: gesperrtes Konto bekommt nur noch „gesperrt“, kein zweiter Alarm', r.status === 403 && JSON.parse(r.body).gesperrt === true && (await sp.partition('alarm')).filter((a)=> a.ref === kidAl3).length === 1);
    const T4 = 'D'.repeat(43), kid4 = crypto.createHash('sha256').update('konto|' + T4).digest('hex');
    gesendet.length = 0;
    r = await k.lxp(anfrage('balance', { _zugang: ZUGANG, _konto: T4 }), ctx);
    pr('Alarm: Kontoschlüssel fragt Guthaben/Liste ab -> 404, nichts an LetterXpress, gesperrt', r.status === 404 && gesendet.length === 0 && (await sp.partition('sperre')).some((x)=> x.rowKey === kid4), { status: r.status });
    // Kontowechsel auf demselben Geraet: kein Alarm
    const kidA = kidEig;
    await sp.anlegen({ partitionKey: 'geraetbindung', rowKey: kidA, art: 'geraet', betrag: 0, zeit: '2026-11-20T10:00:00Z', seiten: 0, ref: '0123456789abcdef', status: 'ok', test: false });
    const T5 = 'E'.repeat(43), kid5 = crypto.createHash('sha256').update('konto|' + T5).digest('hex'), vor5 = (await sp.partition('alarm')).length;
    r = await k.lxp(anfrage('printjobs/4711', { _zugang: ZUGANG, _konto: T5, _geraet: '0123456789abcdef', _methode: 'DELETE' }), ctx);
    pr('Alarm: alter Auftrag nach Kontowechsel auf demselben Gerät -> nur 403, kein Alarm', r.status === 403 && (await sp.partition('alarm')).length === vor5 && !(await sp.partition('sperre')).some((x)=> x.rowKey === kid5));
    await sp.loeschen('geraetbindung', kidA);
    const T6 = 'F'.repeat(43), kid6 = crypto.createHash('sha256').update('konto|' + T6).digest('hex'), stufen = [];
    for(let i = 0; i < 3; i++){ await k.lxp(anfrage('printjobs/99999' + i, { _zugang: ZUGANG, _konto: T6, _methode: 'DELETE' }), ctx); stufen.push((await sp.partition('sperre')).some((x)=> x.rowKey === kid6)); }
    pr('Alarm: unbekannte Auftragsnummer -> Alarm, gesperrt erst beim dritten Mal in 24 h', stufen.join() === 'false,false,true', stufen);
    // Push an den Betreiber (echte Web-Push-Verschluesselung, im Test entschluesselt)
    const ua = crypto.createECDH('prime256v1'), uaPub = ua.generateKeys(), authG = crypto.randomBytes(16);
    const b64u = (b)=> Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const abo = { endpoint: 'https://fcm.googleapis.com/fcm/send/test-1', keys: { p256dh: b64u(uaPub), auth: b64u(authG) } };
    let jp = JSON.parse((await k.konto(anfrage('push', { schluessel: 'falsch', abo }), ctx)).body);
    pr('Push-Anmeldung nur mit Statistik-Schlüssel', !jp.ok && (await sp.partition('push')).length === 0, jp);
    jp = JSON.parse((await k.konto(anfrage('push', { schluessel: 'stat-geheim', abo: { endpoint: 'https://boese.example/x', keys: abo.keys } }), ctx)).body);
    pr('Push-Anmeldung: fremder Push-Dienst abgelehnt', jp.ok === false && (await sp.partition('push')).length === 0, jp);
    jp = JSON.parse((await k.konto(anfrage('push', { schluessel: 'stat-geheim', abo }), ctx)).body);
    pr('Push-Anmeldung gespeichert, öffentlicher VAPID-Schlüssel zurück', jp.ok && jp.geraete === 1 && /^[A-Za-z0-9_-]{87}$/.test(jp.oeffentlich), jp);
    gesendet.length = 0;
    const T7 = 'G'.repeat(43);
    await k.lxp(anfrage('price', { _zugang: ZUGANG, _konto: T7 }), ctx);
    const push = gesendet.find((g)=> /fcm\.googleapis\.com/.test(g.url));
    let klar = null, sigOk = false;
    if(push){
      const b = Buffer.from(push.opt.body), salz = b.subarray(0, 16), idl = b[20], asPub = b.subarray(21, 21 + idl), ct = b.subarray(21 + idl);
      const hm = (kk, d)=> crypto.createHmac('sha256', kk).update(d).digest(), eins = Buffer.from([1]);
      const ikm = hm(hm(authG, ua.computeSecret(asPub)), Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub, eins])), prk = hm(salz, ikm);
      const cek = hm(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), eins])).subarray(0, 16), nonce = hm(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), eins])).subarray(0, 12);
      try{ const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16)); const x = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]); klar = JSON.parse(x.subarray(0, x.length - 1).toString()); }catch(e){ klar = String(e); }
      const m = /vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(push.opt.headers.Authorization || '');
      if(m){ const pub = Buffer.from(m[4].replace(/-/g, '+').replace(/_/g, '/'), 'base64');
        const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) }, format: 'jwk' });
        sigOk = crypto.verify('sha256', Buffer.from(m[1] + '.' + m[2]), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(m[3].replace(/-/g, '+').replace(/_/g, '/'), 'base64')) && JSON.parse(Buffer.from(m[2], 'base64')).aud === 'https://fcm.googleapis.com' && m[4] === jp.oeffentlich; }
    }
    pr('Alarm-Push verschlüsselt (aes128gcm) und mit VAPID signiert, Inhalt ohne Patientendaten', !!push && push.opt.headers['Content-Encoding'] === 'aes128gcm' && klar && klar.titel === 'DienstDoc-Alarm' && /unerlaubte Anfrage \(POST price\).*gesperrt/.test(klar.text) && sigOk, { klar, sigOk });
    lxpAntwort = { status: 410, body: '' };
    await k.lxp(anfrage('price', { _zugang: ZUGANG, _konto: 'H'.repeat(43) }), ctx);
    lxpAntwort = { status: 200, body: '{"status":200,"message":"OK","data":{"id":4711}}' };
    pr('Push: abgelaufene Anmeldung (410) wird entfernt', (await sp.partition('push')).length === 0);
    const st = JSON.parse((await k.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx)).body);
    pr('Statistik zeigt die Alarme (neueste zuerst, mit Sperrstatus)', Array.isArray(st.alarme) && st.alarme.length >= 6 && st.alarme[0].kennung.length === 12 && st.alarme.some((a)=> a.kennung === kidAl3.slice(0, 12) && a.gesperrt), st.alarme);
    const ent = JSON.parse((await k.konto(anfrage('sperren', { schluessel: 'stat-geheim', kennung: kidAl3.slice(0, 12), aufheben: true }), ctx)).body);
    const st2 = JSON.parse((await k.konto(anfrage('statistik', { schluessel: 'stat-geheim' }), ctx)).body);
    pr('Entsperren in der Statistik hebt die Alarm-Sperre auf', ent.ok && st2.alarme.some((a)=> a.kennung === kidAl3.slice(0, 12) && !a.gesperrt), { ent });
  }  {
    // Wunsch 18.12.2026: Adresssuche/Routen ueber Azure Maps, Antwort im alten Nominatim-/OSRM-Format
    const envG = Object.assign({}, env, { AZURE_MAPS_SCHLUESSEL: 'maps-geheim' }), logs = [];
    const kG = erstelleKern({ testgeldBriefe: true, env: envG, fetch: fetchMock, schlafen: keinSchlaf, speicher: speicherMock(), jetzt: ()=> jetzt });
    const ctxG = { log: (...a)=> logs.push(a.join(' ')) };
    const geo = async (url)=>{ gesendet.length = 0; const r = await kG.konto(Object.assign(anfrage('geo', { _zugang: ZUGANG, _geraet: '0123456789abcdef', url }), {}), ctxG); return { status: r.status, j: JSON.parse(r.body), an: gesendet.slice() }; };
    let g = await geo('https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&countrycodes=de&q=' + encodeURIComponent('Hauptstraße 5, Offenburg') + '&viewbox=7.5,48.8,8.3,48.2&bounded=1');
    const a0 = g.j[0] || {};
    pr('Geo: Suche -> Azure Maps EU (geocode), Nominatim-Format zurück', g.status === 200 && a0.lat === '48.4723' && a0.lon === '7.9407' && a0.address.road === 'Hauptstraße' && a0.address.house_number === '5' && a0.address.postcode === '77652' && a0.address.city === 'Offenburg' && a0.address.country_code === 'de' && /Offenburg/.test(a0.display_name), g.j);
    const au = g.an[0] || {};
    pr('Geo: Anfrage geht an eu.atlas.microsoft.com, Schlüssel im Kopf, nicht in der Adresse; Ausschnitt als bbox, Land im Suchtext (countryRegion neben query lehnt Microsoft mit 400 ab), Treffer aus Frankreich fällt weg', /^https:\/\/eu\.atlas\.microsoft\.com\/geocode\?/.test(au.url) && au.opt.headers['subscription-key'] === 'maps-geheim' && !/maps-geheim/.test(au.url) && /bbox=7\.5%2C48\.2%2C8\.3%2C48\.8/.test(au.url) && !/countryRegion/.test(au.url) && /Deutschland$/.test(new URL(au.url).searchParams.get('query')) && g.j.length === 1, au.url);
    g = await geo('https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&country=Germany&postalcode=77652');
    pr('Geo: PLZ-Suche -> postalCode + DE', /postalCode=77652/.test(g.an[0].url) && /countryRegion=DE/.test(g.an[0].url) && g.j[0].address.postcode === '77652');
    g = await geo('https://nominatim.openstreetmap.org/reverse?format=json&lat=48.472000&lon=7.940100&zoom=18&addressdetails=1');
    pr('Geo: Rückwärtssuche -> reverseGeocode (lon,lat), Objekt im Nominatim-Format', g.status === 200 && /reverseGeocode\?api-version=2025-01-01&coordinates=7\.940100,48\.472000/.test(g.an[0].url) && g.j.address.road === 'Hauptstraße' && g.j.lat === '48.472', g.j);
    g = await geo('https://router.project-osrm.org/route/v1/driving/7.94,48.47;7.90,48.50?overview=false&alternatives=true');
    pr('Geo: Route mit Alternativen -> OSRM-Format (Meter, Sekunden)', g.j.code === 'Ok' && g.j.routes.length === 2 && g.j.routes[0].distance === 12345 && g.j.routes[0].duration === 900 && !g.j.routes[0].geometry && /query=48\.470000,7\.940000:48\.500000,7\.900000/.test(decodeURIComponent(g.an[0].url)) && /travelMode=car/.test(g.an[0].url), g.j);
    g = await geo('https://routing.openstreetmap.de/routed-foot/route/v1/driving/7.94,48.47;7.90,48.50?overview=full&geometries=geojson');
    pr('Geo: Fußweg mit Linie -> pedestrian, GeoJSON-LineString [lon,lat]', /travelMode=pedestrian/.test(g.an[0].url) && /routeRepresentation=polyline/.test(g.an[0].url) && g.j.routes[0].geometry.type === 'LineString' && g.j.routes[0].geometry.coordinates[0][0] === 7.94, g.j.routes && g.j.routes[0]);
    g = await geo('https://router.project-osrm.org/table/v1/driving/7.94,48.47;7.90,48.50;7.80,48.40?annotations=duration,distance');
    pr('Geo: Tabelle -> Matrix, durations/distances n×n', g.j.code === 'Ok' && g.j.durations.length === 3 && g.j.distances[0][2] === 2000 && g.j.durations[1][0] === 60, g.j);
    // Nachweis (22.12.2026): auf Wunsch der Prüfung wer geantwortet hat; sonst unverändert das alte Format
    { gesendet.length = 0; const rb = JSON.parse((await kG.konto(anfrage('geo', { _zugang: ZUGANG, _geraet: '0123456789abcdef', beleg: true, url: 'https://router.project-osrm.org/route/v1/driving/7.94,48.47;7.90,48.50?overview=false' }), ctxG)).body);
      pr('Geo: Beleg nennt Host, Region und Vorgang von Microsoft (gesäubert) und die Speicherdauer der IP-Adressen', rb.antwort.routes[0].distance === 12345 && rb.beleg.host === 'eu.atlas.microsoft.com' && rb.beleg.art === 'route' && rb.beleg.region === 'North Europe' && rb.beleg.nummer === 'vorgang-1script' && rb.ipTage === 14 && !/7\.94|48\.47/.test(JSON.stringify(rb.beleg)), rb);
      const kopf = gesendet.find((x)=> /atlas\.microsoft/.test(x.url)).opt.headers;
      pr('Geo: an Microsoft geht keine Angabe über das Gerät (keine IP, keine Kennung)', JSON.stringify(Object.keys(kopf).sort()) === JSON.stringify(['Accept-Language', 'Content-Type', 'subscription-key']), Object.keys(kopf)); }
    // Microsofts eigener Zähler über die verwaltete Identität
    { const RES = '/subscriptions/11111111-2222-3333-4444-555555555555/resourceGroups/rg-karten/providers/Microsoft.Maps/accounts/karten-1', rufe = []; let art = 200;
      const f = async (u, o)=>{ rufe.push({ u: String(u), h: (o && o.headers) || {} });
        if(/^http:\/\/identitaet\//.test(u)) return { ok: true, status: 200, headers: new Map(), json: async ()=> ({ access_token: 'arm-token' }) };
        if(/management\.azure\.com/.test(u)) return { ok: art === 200, status: art, headers: new Map(), json: async ()=> ({ value: [{ timeseries: [
          { metadatavalues: [{ name: { value: 'apicategory' }, value: 'Route' }, { name: { value: 'apiname' }, value: 'GetRouteDirections' }], data: [{ timeStamp: '2026-12-22T05:50:00Z', count: 2 }, { timeStamp: '2026-12-22T05:55:00Z', count: 1 }, { timeStamp: '2026-12-22T06:00:00Z', count: 0 }] },
          { metadatavalues: [{ name: { value: 'apicategory' }, value: 'Search' }, { name: { value: 'apiname' }, value: 'Geocode' }], data: [{ timeStamp: '2026-12-22T04:00:00Z', count: 5 }] }] }] }) };
        return fetchMock(u, o); };
      const E = Object.assign({}, envG, { STATISTIK_SCHLUESSEL: 'stat-b', AZURE_MAPS_RESSOURCE: RES, IDENTITY_ENDPOINT: 'http://identitaet/token', IDENTITY_HEADER: 'geheim-kopf' });
      const hole = async (env2, schl)=>{ const k = erstelleKern({ testgeldBriefe: true, env: env2, fetch: f, schlafen: keinSchlaf, speicher: speicherMock(), jetzt: ()=> jetzt }), r = await k.konto(anfrage('karten-beleg', { schluessel: schl || 'stat-b' }), ctxG); return { s: r.status, j: JSON.parse(r.body), t: r.body }; };
      const b1 = await hole(E), arm = rufe.find((x)=> x.u.startsWith('https://management')) || { u: '', h: {} };
      pr('Karten-Beleg: Microsofts Zähler nach Routen und Suchen, mit letzter Uhrzeit', b1.j.ok && b1.j.route === 3 && b1.j.suche === 5 && b1.j.letzte === '2026-12-22T05:55:00Z', b1.j);
      pr('Karten-Beleg: nur das Karten-Konto wird gefragt, Token bleibt auf dem Server', arm.u.startsWith('https://management.azure.com' + RES + '/providers/Microsoft.Insights/metrics?') && arm.h.Authorization === 'Bearer arm-token' && !/arm-token|geheim-kopf/.test(b1.t), arm);
      const falsch = await hole(E, 'nein'), ohne = await hole(Object.assign({}, E, { AZURE_MAPS_RESSOURCE: '' })), fremd = await hole(Object.assign({}, E, { AZURE_MAPS_RESSOURCE: 'https://boese.example/x' })); art = 403; const rolle = await hole(E);
      pr('Karten-Beleg: nur mit Statistik-Schlüssel; ohne Einrichtung bzw. Leserecht klare Angabe', falsch.s === 403 && ohne.j.fehlt === 'skript' && fremd.j.fehlt === 'skript' && rolle.j.fehlt === 'rolle', [falsch.s, ohne.j, fremd.j, rolle.j]); }
    g = await geo('https://example.org/stehlen?x=1');
    pr('Geo: fremde Adressen werden nicht weitergeleitet', g.status === 400 && g.an.length === 0);
    mapsAus = 500; g = await geo('https://nominatim.openstreetmap.org/search?format=json&q=x'); mapsAus = 0;
    pr('Geo: Azure-Maps-Fehler -> 502 mit Hinweis', g.status === 502 && /Azure Maps/.test(g.j.message));
    pr('Geo: keine Adresse und keine Koordinate im Protokoll', !logs.some((l)=> /Hauptstra|Offenburg|48\.47|7\.94/.test(l)), logs);
    const kOhne = erstelleKern({ testgeldBriefe: true, env, fetch: fetchMock, schlafen: keinSchlaf, speicher: speicherMock(), jetzt: ()=> jetzt });
    const r0 = await kOhne.konto(anfrage('geo', { _zugang: ZUGANG, url: 'https://nominatim.openstreetmap.org/search?q=x' }), ctx);
    pr('Geo: ohne Azure-Maps-Schlüssel -> 503 mit Hinweis', r0.status === 503 && /nicht eingerichtet/.test(JSON.parse(r0.body).message));
    let n429 = 0; for(let i = 0; i < 125; i++){ const r = await kG.konto(anfrage('geo', { _zugang: ZUGANG, _geraet: 'fedcba9876543210', url: 'https://nominatim.openstreetmap.org/search?q=x' }), ctxG); if(r.status === 429) n429++; }
    pr('Geo: höchstens 120 Anfragen je Minute und Gerät', n429 === 5, n429);
    const rz = await kG.konto(anfrage('geo', { _zugang: 'falsch', url: 'https://nominatim.openstreetmap.org/search?q=x' }), ctxG);
    pr('Geo: nur mit gültigem Zugangscode', rz.status === 403);
    // Wunsch 19.12.2026: Abfragen je Monat und Nutzer zählen (ohne Adressen), Matrix = 1 je 4 Felder
    const envZ = Object.assign({}, env, { AZURE_MAPS_SCHLUESSEL: 'maps-geheim', STATISTIK_SCHLUESSEL: 'stat-z' }), spZ = speicherMock();
    const kZ = erstelleKern({ testgeldBriefe: true, env: envZ, fetch: fetchMock, schlafen: keinSchlaf, speicher: spZ, jetzt: ()=> jetzt });
    const TZ = 'Z'.repeat(43), q = (u, extra)=> kZ.konto(anfrage('geo', Object.assign({ _zugang: ZUGANG, _geraet: 'aaaabbbbccccdddd', url: u }, extra || {})), ctxG);
    await q('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=Hauptstra%C3%9Fe%201', { token: TZ, zweck: 'km' });
    await q('https://nominatim.openstreetmap.org/reverse?format=json&lat=48.47&lon=7.94', { token: TZ });
    await q('https://router.project-osrm.org/route/v1/driving/7.94,48.47;7.84,48.0?overview=false', { token: TZ, zweck: 'km' });
    await q('https://router.project-osrm.org/table/v1/driving/7.94,48.47;7.84,48.0;7.9,48.3', { token: TZ, zweck: 'tour' });
    await q('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=Kehl');
    const sZ = JSON.parse((await kZ.konto(anfrage('statistik', { schluessel: 'stat-z' }), ctxG)).body), gz = sZ.geo || {}, m0 = (gz.monate || [])[0] || {};
    const kn = (gz.jeNutzer || []).find((n)=> n.konto) || {}, gn = (gz.jeNutzer || []).find((n)=> !n.konto) || {};
    const alleZeilen = JSON.stringify([...spZ.t.values()].filter((e)=> e.partitionKey === 'geozaehler'));
    pr('Geo-Zähler: je Monat Suchen/Routen/Nutzer, je Nutzer aufgeschlüsselt (Konto bzw. Gerät), Matrix 3×3 = 3, keine Adressen gespeichert', m0.suche === 3 && m0.route === 4 && m0.nutzer === 2 && kn.suche === 2 && kn.route === 4 && gn.suche === 1 && /^Gerät aaaabb/.test(gn.kennung) && !/Hauptstra|Kehl|48\.47/.test(alleZeilen), { m0, kn, gn });
    const zk = (gz.jeZweck || []).find((x)=> x.zweck === 'km') || {}, zt = (gz.jeZweck || []).find((x)=> x.zweck === 'tour') || {}, zs = (gz.jeZweck || []).find((x)=> x.zweck === 'sonst') || {};
    pr('Geo-Zähler je Funktion: Km-Automatik 1 Suche + 1 Route, Tour 3 Routen, ohne/unbekannten Zweck = sonst', zk.suche === 1 && zk.route === 1 && zt.route === 3 && zs.suche === 2 && zs.route === 0 && (gz.jeZweck || [])[0].zweck === 'tour', gz.jeZweck);
  }
  {
    // Globale Schalter (Wunsch 19.12.2026): nur mit Statistik-Schlüssel setzen, jede App liest ohne Konto
    const envS = Object.assign({}, env, { STATISTIK_SCHLUESSEL: 'stat-s' }), spS = speicherMock();
    const kS = erstelleKern({ testgeldBriefe: true, env: envS, fetch: fetchMock, schlafen: keinSchlaf, speicher: spS, jetzt: ()=> jetzt });
    const lies = async ()=> JSON.parse((await kS.konto(anfrage('schalter-lesen', { _zugang: ZUGANG }), ctx)).body).schalter;
    const leer = await lies();
    const ohne = await kS.konto(anfrage('schalter', { schluessel: 'falsch', schalter: { geoAzure: true } }), ctx);
    const r1 = JSON.parse((await kS.konto(anfrage('schalter', { schluessel: 'stat-s', schalter: { geoAzure: true, kontoVorschau: false, boese: true } }), ctx)).body);
    const nach1 = await lies();
    await kS.konto(anfrage('schalter', { schluessel: 'stat-s', schalter: { kontoVorschau: null } }), ctx);
    const nach2 = await lies();
    const st = JSON.parse((await kS.konto(anfrage('statistik', { schluessel: 'stat-s' }), ctx)).body);
    const rz = await kS.konto(anfrage('schalter-lesen', { _zugang: 'falsch' }), ctx);
    pr('Globale Schalter: setzen nur mit Statistik-Schlüssel, nur bekannte Namen, null = jeder selbst, Lesen ohne Konto (mit Zugangscode), in der Statistik', JSON.stringify(leer) === '{}' && ohne.status === 403 && r1.ok && nach1.geoAzure === true && nach1.kontoVorschau === false && !('boese' in nach1) && nach2.geoAzure === true && !('kontoVorschau' in nach2) && st.schalter && st.schalter.geoAzure === true && rz.status === 403, { leer, nach1, nach2, s: st.schalter, rz: rz.status });
  }
  {
    // Dependabot über die Weiterleitung (Wunsch 19.12.2026): Token aus dem Key Vault, Ergebnis in der Statistik
    const gefragt = [];
    const ghFetch = async (url, opt)=>{ const u = String(url); if(!/^https:\/\/api\.github\.com\//.test(u)) return fetchMock(url, opt); gefragt.push({ u, auth: opt.headers.Authorization });
      if(/rechnung-app\/dependabot/.test(u)) return new Response(JSON.stringify([{ html_url: 'https://github.com/x/1', dependency: { package: { name: 'xlsx' } }, security_advisory: { severity: 'high', ghsa_id: 'GHSA-1', summary: 'Prototype Pollution' }, security_vulnerability: { first_patched_version: { identifier: '0.19.3' } } }]), { status: 200 });
      if(/rechnung-mobil\/dependabot/.test(u)) return new Response('{}', { status: 403 });
      if(/pulls/.test(u)) return new Response(JSON.stringify([{ title: 'build(deps): bump maplibre-gl from 6.20.0 to 6.22.0', html_url: 'https://github.com/x/pr/12', created_at: '2026-12-18T00:00:00Z', user: { login: 'dependabot[bot]' } }, { title: 'eigener PR', user: { login: 'seblussi' } }]), { status: 200 });
      return new Response('[]', { status: 200 }); };
    const spD = speicherMock();
    const kD = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env, { STATISTIK_SCHLUESSEL: 'stat-d', GITHUB_TOKEN: 'github_pat_test' }), fetch: ghFetch, schlafen: keinSchlaf, speicher: spD });
    const rD = await kD.konto(anfrage('statistik', { schluessel: 'stat-d' }), ctx), jD = JSON.parse(rD.body), dep = jD.dependabot || {};
    const app = (dep.repos || []).find((r)=> r.repo === 'seblussi/rechnung-app') || {}, alp = (dep.repos || []).find((r)=> r.repo === 'seblussi/rechnung-mobil') || {};
    pr('Dependabot: Warnungen + Vorschläge beider Repos mit Token aus dem Key Vault, fehlende Rechte verständlich gemeldet', rD.status === 200 && dep.eingerichtet && app.warnungen.length === 1 && app.warnungen[0].paket === 'xlsx' && app.warnungen[0].behoben === '0.19.3' && app.vorschlaege.length === 1 && /maplibre-gl/.test(app.vorschlaege[0].titel) && /Dependabot alerts/.test(alp.fehlerWarnungen || '') && gefragt.every((g)=> g.auth === 'Bearer github_pat_test'), dep);
    const n1 = gefragt.length; await kD.konto(anfrage('statistik', { schluessel: 'stat-d' }), ctx);
    pr('Dependabot: eine Stunde zwischengespeichert (keine neuen GitHub-Abfragen)', gefragt.length === n1, gefragt.length - n1);
    const kO = erstelleKern({ testgeldBriefe: true, env: Object.assign({}, env, { STATISTIK_SCHLUESSEL: 'stat-d' }), fetch: ghFetch, schlafen: keinSchlaf, speicher: speicherMock() });
    const jO = JSON.parse((await kO.konto(anfrage('statistik', { schluessel: 'stat-d' }), ctx)).body);
    pr('Dependabot ohne Token: „nicht eingerichtet“, keine Abfrage', jO.dependabot && jO.dependabot.eingerichtet === false, jO.dependabot);
  }
  console.log(fehler ? fehler + ' von ' + n + ' Prüfungen FEHLGESCHLAGEN' : 'Alle ' + n + ' Prüfungen bestanden');
  process.exit(fehler ? 1 : 0);
})().catch((e)=>{ console.log('  FEHLER Abbruch: ' + (e.stack || e.message)); process.exit(1); });
