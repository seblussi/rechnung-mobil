// Wunsch 11.12.2026: Pro-Abo mit PayPal (Zahlart waehlen, Freigabe im PayPal-Tresor, Rueckkehr, Kuendigen in der App).
// Echter Server-Kern im Testlauf (Aufbau wie 81_pro).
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
  const lxpAnfragen = [], autoAbbuchungen = [], vaultAbbuchungen = []; let stripeSitzung = null, auftrag = 5000;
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
      if(/\/v3\/vault\/setup-tokens$/.test(url)) return ant({ id: 'ST1', status: 'PAYER_ACTION_REQUIRED', links: [{ rel: 'approve', href: 'https://www.sandbox.paypal.com/agreements/approve?approval_session_id=ST1' }] });
      if(/\/v3\/vault\/payment-tokens$/.test(url)) return ant({ id: 'VT1', payment_source: { paypal: { email_address: 'dr.test@example.de', payer_id: 'PAYER1' } } });
      if(/\/v3\/vault\/payment-tokens\//.test(url)) return { ok: true, status: 204, json: async ()=> null };
      if(/\/v2\/checkout\/orders$/.test(url) && JSON.parse(opt.body).payment_source.paypal.vault_id){ const b = JSON.parse(opt.body); vaultAbbuchungen.push(b);
        return ant({ id: 'PV' + vaultAbbuchungen.length + 'TESTORDER', status: 'COMPLETED', purchase_units: [Object.assign({}, b.purchase_units[0], { payments: { captures: [{ id: 'CAPV' + vaultAbbuchungen.length + 'XYZ', status: 'COMPLETED', amount: b.purchase_units[0].amount }] } })] }); }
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

  // Konto einmal oeffnen (Stand samt Zahlarten), dann Pro-Seite
  await p.evaluate(()=> designNavAktion('konto')); await p.waitForTimeout(1500);
  await p.evaluate(async ()=>{ try{ betaOverlay.schliessen(); }catch(_){} kontoBonusMerken(await kontoAnfrage('stand')); ansichtKontoPro(); }); await p.waitForTimeout(400);
  let k = await p.evaluate(()=> ({ wahl: [...document.querySelectorAll('[data-aboz]')].map((x)=> x.textContent), an: (document.querySelector('[data-aboz].an') || {}).dataset }));
  pr('Pro-Seite: Zahlarten einzeln wählbar (Karte, SEPA, PayPal), Vorgabe Karte', k.wahl.length >= 2 && /^Kredit- oder Debitkarte/.test(k.wahl[0]) && /PayPal/.test(k.wahl[k.wahl.length - 1]) && k.an && k.an.aboz === 'karte', k);
  await p.evaluate(()=> document.querySelector('[data-aboz="paypal"]').click());
  if(B){ await p.evaluate(()=> document.querySelector('.kt-abo-zahlart').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: B + '/abo_pp_1_wahl.png' }); }
  await p.evaluate(()=> document.querySelector('[data-abo="jahr"]').click()); await p.waitForTimeout(300);
  const frage = await p.evaluate(()=> (document.querySelector('.beta-overlay.aktiv') || {}).textContent || '');
  await p.evaluate(()=> [...document.querySelectorAll('.beta-overlay.aktiv button')].find((b)=> /Weiter zur Zahlung/.test(b.textContent)).click());
  await p.waitForTimeout(1500);
  pr('Jahresabo mit PayPal: Rückfrage „einmal bei PayPal erlauben“, dann PayPal-Freigabeseite', /einmal bei PayPal/.test(frage) && /agreements\/approve/.test(paypalAufgerufen), { frage, paypalAufgerufen });
  // Rueckkehr von PayPal
  await p.evaluate(()=>{ history.replaceState(null, '', location.pathname + '?konto=paypal-abo&approval_token_id=ST1'); kontoStartPruefen(); });
  await p.waitForFunction(()=> /Abo kündigen/.test((document.getElementById('ktAbo') || {}).textContent || ''), null, { timeout: 10000 }).catch(()=>{});
  k = await p.evaluate(()=> ({ stufe: proStufe(), knopf: (document.getElementById('ktAbo') || {}).textContent || '', zeile: (document.querySelector('.kt-abo-stand') || {}).textContent || '', hinweis: (document.querySelector('.kt-preise + .kt-h') || {}).textContent || '' }));
  pr('Nach der Rückkehr: 50 € über den Tresor abgebucht, Pro, „Jahresabo über PayPal · verlängert sich am …“, Knopf „Abo kündigen“', vaultAbbuchungen.length === 1 && vaultAbbuchungen[0].purchase_units[0].amount.value === '50.00' && k.stufe === 'pro' && /Jahresabo über PayPal · verlängert sich am \d/.test(k.zeile) && k.knopf === 'Abo kündigen' && /d…@example\.de/.test(k.hinweis), k);
  if(B){ await p.evaluate(()=> window.scrollTo(0, 99999)); await p.waitForTimeout(300); await p.screenshot({ path: B + '/abo_pp_2_aktiv.png' }); }
  // kuendigen
  await p.evaluate(()=> document.getElementById('ktAbo').click()); await p.waitForTimeout(300);
  const f2 = await p.evaluate(()=> (document.querySelector('.beta-overlay.aktiv') || {}).textContent || '');
  await p.evaluate(()=> [...document.querySelectorAll('.beta-overlay.aktiv button')].find((b)=> /^Kündigen$/.test(b.textContent.trim())).click());
  await p.waitForFunction(()=> /Kündigung zurücknehmen/.test((document.getElementById('ktAbo') || {}).textContent || ''), null, { timeout: 8000 }).catch(()=>{});
  k = await p.evaluate(()=> ({ stufe: proStufe(), knopf: (document.getElementById('ktAbo') || {}).textContent || '', zeile: (document.querySelector('.kt-abo-stand') || {}).textContent || '' }));
  pr('Kündigen: Rückfrage, „gekündigt, Pro bis …“, Knopf „Kündigung zurücknehmen“, Pro bleibt', /PayPal-Freigabe gelöscht/.test(f2) && /gekündigt, Pro bis \d/.test(k.zeile) && k.knopf === 'Kündigung zurücknehmen' && k.stufe === 'pro', { f2, k });
  if(B){ await p.evaluate(()=> window.scrollTo(0, 99999)); await p.waitForTimeout(300); await p.screenshot({ path: B + '/abo_pp_3_gekuendigt.png' }); }
  pr('keine Seitenfehler', !p.fehler.length && !p.csp.length, { f: p.fehler, csp: p.csp });
  await p.context().close();
};
