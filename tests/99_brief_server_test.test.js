// Wunsch 28.12.2026: „Echt verschicken“ wird mit Grund abgelehnt, solange der Server auf Test steht (LXP_MODUS=test) – bis dahin ging still ein Testbrief raus
const path = require('path'), crypto = require('crypto');
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
const { erstelleKern } = require(path.join(__dirname, '..', 'azure', 'funktion', 'src', 'kern.js'));
module.exports = async ({ browser, basis, pr })=>{
  const tab = new Map(), herkunft = new URL(basis).origin, lxp = [];
  const speicher = { async anlegen(e){ const k = e.partitionKey + '|' + e.rowKey; if(tab.has(k)) return false; tab.set(k, { ...e }); return true; }, async partition(pk){ return [...tab.values()].filter((e)=> e.partitionKey === pk).map((e)=> ({ ...e })); }, async alle(){ return [...tab.values()].map((e)=> ({ ...e })); }, async ersetzen(e){ tab.set(e.partitionKey + '|' + e.rowKey, { ...e }); },
    async aendern(e){ Object.assign(tab.get(e.partitionKey + '|' + e.rowKey), e); }, async loeschen(p, r){ tab.delete(p + '|' + r); } };
  const env = { ERLAUBTE_HERKUNFT: herkunft, ZUGANGSCODES: 'abc', LXP_BENUTZER: 'b', LXP_APIKEY: 'k', LXP_MODUS: 'test', STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'w', KONTO_SPEICHER: 'mock', PREIS_BRIEF_CENT: '150', PREIS_SEITE_CENT: '10', BONUS_BRIEFE: '0', AUFLADE_BETRAEGE: '1000', STATISTIK_SCHLUESSEL: 'stat-1' };
  const kern = erstelleKern({ env, speicher, schlafen: ()=> Promise.resolve(), fetch: async (u, o)=>{ const b = JSON.parse((o && o.body) || '{}'); if(/printjobs/.test(String(u))) lxp.push(b.auth.mode); const j = { status: 200, data: { id: 5001, balance: 50 } }; return { ok: true, status: 200, headers: new Map([['content-type', 'application/json']]), text: async ()=> JSON.stringify(j), json: async ()=> j }; } });
  const p = await geraet(browser, basis, { demo: true });
  await p.route(/\/(konto|v3)\/[a-z_]/, async (route)=>{ const rq = route.request(); if(rq.method() !== 'POST') return route.continue(); const m = /\/(v3|konto)\/(.*)$/.exec(new URL(rq.url()).pathname);
    const r = await (m[1] === 'v3' ? kern.lxp : kern.konto)({ method: 'POST', headers: new Map(Object.entries(Object.assign({ origin: herkunft }, rq.headers()))), params: m[1] === 'v3' ? { pfad: m[2] } : { aktion: m[2] }, text: async ()=> rq.postData() || '' }, { log: ()=>{} }); await route.fulfill({ status: r.status, headers: r.headers || {}, body: r.body || '' }); });
  await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(500);
  const token = crypto.randomBytes(32).toString('hex'), kid = crypto.createHash('sha256').update(token).digest('hex');
  const stand = JSON.parse((await kern.konto({ method: 'POST', headers: new Map([['origin', herkunft], ['x-forwarded-for', '9.9.9.9']]), params: { aktion: 'stand' }, text: async ()=> JSON.stringify({ _zugang: 'abc', token }) }, { log: ()=>{} })).body);
  const voll = [...tab.values()].map((e)=> e.partitionKey).find((k)=> k.startsWith(stand.kennung)) || kid; tab.set(voll + '|a1', { partitionKey: voll, rowKey: 'a1', art: 'aufladung', betrag: 1000, zeit: new Date().toISOString(), seiten: 0, ref: '', status: 'ok', test: false });
  const senden = (test)=> p.evaluate(async ([test, token])=>{ window.__ab = window.__ab || 0; kontoBriefe = ()=> true; kontoSchluessel = ()=> token; lxpBasisUrl = ()=> location.origin; const o = window.__o || (window.__o = lxpMitZugang); lxpMitZugang = (k, w)=> Object.assign({}, o(k, w), { _zugang: 'abc' }); kontoAbbuchungZeigen = ()=>{ window.__ab++; };
    const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000052 00000 n \n0000000101 00000 n \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n164\n%%EOF';
    try{ await lxpBriefSenden(new Blob([pdf], { type: 'application/pdf' }), 'Rechnung', test, null, null); return 'gesendet'; }catch(e){ return e.message; } }, [test, token]);
  const briefe = ()=> [...tab.values()].filter((e)=> e.art === 'brief');
  const echt = await senden(false); pr('Server auf Test: echter Brief wird abgelehnt, Grund in Klartext', /^Der Server steht auf Test.*nichts verschickt und nichts abgebucht/.test(echt), echt);
  pr('Nichts an LetterXpress, nichts gebucht', !lxp.length && !briefe().length, { lxp, b: briefe().length });
  const tb = await senden(true); pr('Testbriefe gehen weiterhin', tb === 'gesendet' && lxp.join() === 'test', { tb, lxp });
  const st = JSON.parse((await kern.konto({ method: 'POST', headers: new Map([['origin', herkunft], ['x-forwarded-for', '9.9.9.8']]), params: { aktion: 'statistik' }, text: async ()=> JSON.stringify({ schluessel: 'stat-1' }) }, { log: ()=>{} })).body); pr('Die Konsole erfährt den Zustand', st.briefeNurTest === true);
  env.LXP_MODUS = 'live'; const spiel = await senden(false); pr('Briefdienst live, aber Zahlungen im Testmodus: kein echter Brief über das Guthaben (Wunsch 30.12.2026)', /Zahlungen laufen .* im Testmodus/.test(spiel) && lxp.join() === 'test' && !briefe().some((e)=> e.betrag < 0), { spiel, lxp });
  env.STRIPE_GEHEIM = 'sk_live_x'; const live = await senden(false); pr('Server ganz auf live: Brief geht echt raus und wird abgebucht', live === 'gesendet' && lxp.join() === 'test,live' && briefe().some((e)=> e.betrag === -150), { live, lxp, b: briefe() });
  pr('keine Skriptfehler', !p.fehler.filter((x)=> !/409/.test(x)).length, p.fehler.slice(0, 3)); await p.context().close();
};
