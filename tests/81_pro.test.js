// Wunsch 07.12.2026: Pro in der Alpha -- alle haben Pro, bis der Betreiber in der Statistik „Basis“ vorgibt (zum Testen der
// Basisversion); Plakette PRO/BASIS, gesperrte Funktionen mit Hinweis. Echter Server-Kern im Testlauf (Aufbau wie 60_konto_echt).
const path = require('path'), crypto = require('crypto');
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
const { erstelleKern } = require(path.join(__dirname, '..', 'azure', 'funktion', 'src', 'kern.js'));
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const herkunft = new URL(basis).origin;
  // ---- Server-Kern mit nachgebildetem Speicher ----
  const tab = new Map();
  const speicher = {
    async anlegen(e){ const k = e.partitionKey + '|' + e.rowKey; if(tab.has(k)) return false; tab.set(k, { ...e }); return true; },
    async partition(pk){ return [...tab.values()].filter((e)=> e.partitionKey === pk).map((e)=> ({ ...e })); },
    async alle(){ return [...tab.values()].map((e)=> ({ ...e })); },
    async aendern(e){ Object.assign(tab.get(e.partitionKey + '|' + e.rowKey), e); },
    async loeschen(pk, rk){ tab.delete(pk + '|' + rk); }
  };
  const lxpAnfragen = [], autoAbbuchungen = []; let stripeSitzung = null, auftrag = 5000;
  const env = { ERLAUBTE_HERKUNFT: herkunft, ZUGANGSCODES: 'abc', LXP_BENUTZER: 'betreiber', LXP_APIKEY: 'k', STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'whsec_t',
    PAYPAL_AB_CENT: '0', KONTO_SPEICHER: 'mock', PREIS_BRIEF_CENT: '150',  PREIS_SEITE_CENT: '10', AUFLADE_BETRAEGE: '1000,2000,5000', FIRMA_NAME: 'Muster Briefdienst UG (haftungsbeschränkt)', FIRMA_ANSCHRIFT: 'Musterweg 1, 12345 Musterstadt', PAYPAL_CLIENT_ID: 'pp-id', PAYPAL_GEHEIM: 'pp-geheim', STATISTIK_SCHLUESSEL: 'stat-1' };
  const zt = new Map();
  const zugriffe = { async ersetzen(e){ zt.set(e.partitionKey + '|' + e.rowKey, { ...e }); }, async abPartition(pk){ return [...zt.values()].filter((e)=> e.partitionKey >= pk); }, async loeschenVor(){} };
  const pp = new Map();
  const kern = erstelleKern({ testgeldBriefe: true, env, speicher, zugriffe, schlafen: ()=> Promise.resolve(), fetch: async (url, opt)=>{
    if(/paypal\.com/.test(url)){
      const ant = (j)=> ({ ok: true, status: 200, json: async ()=> j });
      if(/oauth2\/token$/.test(url)) return ant({ access_token: 'T', expires_in: 3000 });
      let m;
      if(/\/v2\/checkout\/orders$/.test(url)){ const b = JSON.parse(opt.body), id = 'PP' + (pp.size + 1) + 'TESTORDER'; pp.set(id, { id, status: 'PAYER_ACTION_REQUIRED', purchase_units: b.purchase_units, ctx: b.payment_source.paypal.experience_context }); return ant({ id, links: [{ rel: 'payer-action', href: 'https://www.sandbox.paypal.com/checkoutnow?token=' + id }] }); }
      if((m = /orders\/([A-Z0-9]+)\/capture$/.exec(url))){ const o = pp.get(m[1]); o.status = 'COMPLETED'; o.purchase_units[0].payments = { captures: [{ status: 'COMPLETED', amount: o.purchase_units[0].amount }] }; return ant(o); }
      if((m = /orders\/([A-Z0-9]+)$/.exec(url))) return ant(pp.get(m[1]));
    }
    // automatisch aufladen (Wunsch 03.12.2026)
    if(/stripe\.com\/v1\/customers$/.test(url)) return { ok: true, status: 200, json: async ()=> ({ id: 'cus_t' }) };
    if(/stripe\.com\/v1\/setup_intents\//.test(url)) return { ok: true, status: 200, json: async ()=> ({ id: 'si_t', payment_method: { id: 'pm_t', card: { brand: 'visa', last4: '4242', fingerprint: 'fp_t' } } }) };
    if(/stripe\.com\/v1\/payment_methods\/.*\/detach$/.test(url)) return { ok: true, status: 200, json: async ()=> ({}) };
    if(/stripe\.com\/v1\/payment_intents\/pi_auto/.test(url)) return { ok: true, status: 200, json: async ()=> ({ id: 'pi_auto_t', payment_method: { card: { fingerprint: 'fp_t' } } }) };
    if(/stripe\.com\/v1\/payment_intents$/.test(url)){ const f = new URLSearchParams(opt.body); autoAbbuchungen.push(f); return { ok: true, status: 200, json: async ()=> ({ id: 'pi_auto_t' + autoAbbuchungen.length, status: 'succeeded', livemode: false, amount: +f.get('amount') }) }; }
    if(/stripe\.com/.test(url)){ stripeSitzung = new URLSearchParams(opt.body); return { ok: true, status: 200, json: async ()=> ({ url: 'https://checkout.stripe.com/c/pay/cs_test_42' }) }; }
    lxpAnfragen.push({ url, opt });
    const id = ++auftrag;
    return { ok: true, status: 200, headers: new Map([['content-type', 'application/json']]), text: async ()=> JSON.stringify({ status: 200, message: 'OK', data: { id } }) };
  } });
  const p = await geraet(browser, basis, { demo: true });
  await p.route(/azurewebsites\.net\/api\/(v3|konto)\//, async (route)=>{
    const rq = route.request(), u = new URL(rq.url());
    const kopf = new Map(Object.entries(rq.headers()));
    const m = /\/api\/(v3|konto)\/(.*)$/.exec(u.pathname);
    const anfrage = { method: rq.method(), headers: kopf, params: m[1] === 'v3' ? { pfad: m[2] } : { aktion: m[2] }, text: async ()=> rq.postData() || '' };
    const r = await (m[1] === 'v3' ? kern.lxp : kern.konto)(anfrage, { log: ()=>{} });
    await route.fulfill({ status: r.status, headers: r.headers || {}, body: r.body || '' });
  });
  let stripeAufgerufen = '';
  let paypalAufgerufen = '';
  await p.route('https://www.sandbox.paypal.com/**', (r)=>{ paypalAufgerufen = r.request().url(); r.fulfill({ status: 204, body: '' }); });
  await p.route('https://checkout.stripe.com/**', (r)=>{ stripeAufgerufen = r.request().url(); r.fulfill({ status: 204, body: '' }); });
  await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click(); LS.set('seitenhilfe', false); LS.set('konto_vorschau', true); LS.set('app_zugangscode', 'abc');
    // ohne eigene LetterXpress-Zugangsdaten (sonst laufen Briefe darueber)
    const ini = iniCacheLaden(); if(ini && ini.werte){ delete ini.werte.BRIEF_BENUTZER; delete ini.werte.BRIEF_APIKEY; } });
  const eigen = await p.evaluate(()=> kontoEigenerLxp());
  pr('Ausgangslage: keine eigenen LetterXpress-Zugangsdaten', !eigen, eigen);

  const stufe = async (st)=>{
    const kennung = await p.evaluate(async ()=> (await kontoAnfrage('stand')).kennung);
    const r = await kern.konto({ method: 'POST', params: { aktion: 'stufe' }, headers: new Map([['origin', herkunft], ['content-type', 'application/json']]), text: async ()=> JSON.stringify({ schluessel: 'stat-1', kennung, stufe: st }) }, { log: ()=>{} });
    await p.evaluate(async ()=>{ kontoBonusMerken(await kontoAnfrage('stand')); ansichtStart(); }); await p.waitForTimeout(400);
    return r.status;
  };
  await p.evaluate(()=> designNavAktion('konto')); await p.waitForTimeout(1500);
  await p.evaluate(()=> ansichtStart()); await p.waitForTimeout(500);
  let k = await p.evaluate(()=> ({ stufe: proStufe(), plak: (document.getElementById('proPlakette') || {}).textContent || '' }));
  pr('Alpha: ohne Vorgabe Pro, Plakette „PRO“', k.stufe === 'pro' && k.plak === 'PRO', k);
  if(B) await p.screenshot({ path: B + '/pro_alpha_1.png' });
  let st = await stufe('basis');
  k = await p.evaluate(()=> ({ stufe: proStufe(), plak: (document.getElementById('proPlakette') || {}).textContent || '' }));
  pr('Betreiber gibt „Basis“ vor: Basis, Plakette „BASIS“', st === 200 && k.stufe === 'basis' && k.plak === 'BASIS', k);
  await p.evaluate(()=> designNavAktion('fahrtenbuch')); await p.waitForTimeout(400);
  k = await p.evaluate(()=> (document.querySelector('.beta-overlay.aktiv') || {}).textContent || '');
  pr('Basis: Fahrtenbuch mit Hinweis „gehört zu Pro“', /„Fahrtenbuch“ gehört zu Pro/.test(k), k);
  if(B) await p.screenshot({ path: B + '/pro_alpha_2.png' });
  await p.evaluate(()=>{ try{ betaOverlay.schliessen(); }catch(_){} });
  st = await stufe('');
  k = await p.evaluate(()=> ({ stufe: proStufe(), plak: (document.getElementById('proPlakette') || {}).textContent || '' }));
  pr('Vorgabe zurück auf „automatisch“: wieder Pro', k.stufe === 'pro' && k.plak === 'PRO', k);
  pr('keine Seitenfehler', !p.fehler.length && !p.csp.length, { f: p.fehler, csp: p.csp });
  await p.context().close();
};
