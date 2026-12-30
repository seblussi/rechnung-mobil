// Wunsch 06.12.2026: Willkommensbonus -- ab der ersten Aufladung von 15 € einmal 3 Freibriefe. Echter Server-Kern
// (azure/funktion/src/kern.js) im Testlauf, Speicher/LetterXpress/Stripe nachgebildet (Aufbau wie 58_konto_echt).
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

  // Konto: grosse Ankuendigung, solange der Bonus zu haben ist
  await p.evaluate(()=> designNavAktion('konto'));
  await p.waitForSelector('.kt-bonus', { timeout: 8000 }).catch(()=>{});
  let k = await p.evaluate(()=> ({ banner: (document.querySelector('.kt-bonus') || {}).textContent || '', oben: app.firstElementChild && app.firstElementChild.classList.contains('kt-bonus') }));
  pr('Konto: Banner „3 Briefe geschenkt“ ganz oben, mit „Jetzt ab 15 € aufladen“', /3 Briefe geschenkt/.test(k.banner) && /Jetzt ab 15 € aufladen/.test(k.banner) && k.oben, k);
  if(B) await p.screenshot({ path: B + '/bonus_1_banner.png' });
  // Klick auf den Banner: Aufladen mit vorgewähltem Betrag ab 15 €
  await p.evaluate(()=> document.getElementById('ktBonusLos').click()); await p.waitForTimeout(300);
  k = await p.evaluate(()=> ({ an: (document.querySelector('.kt-chip.an') || {}).dataset ? document.querySelector('.kt-chip.an').dataset.b : '', mini: (document.querySelector('.kt-bonus-mini') || {}).textContent || '', gruen: !!document.querySelector('.kt-bonus-mini.an') }));
  pr('Aufladen vom Banner: 20 € vorgewählt (erster Betrag ab 15 €), Hinweis „bekommst du 3 Briefe geschenkt“', k.an === '2000' && k.gruen && /3 Briefe geschenkt/.test(k.mini), k);
  if(B) await p.screenshot({ path: B + '/bonus_2_aufladen.png' });
  await p.evaluate(()=> document.querySelector('[data-b="1000"]').click());
  k = await p.evaluate(()=> ({ mini: (document.querySelector('.kt-bonus-mini') || {}).textContent || '', gruen: !!document.querySelector('.kt-bonus-mini.an') }));
  pr('10 € gewählt: Hinweis „Ab 15 € bekommst du 3 Briefe geschenkt“', !k.gruen && /Ab 15\s€ bekommst du 3 Briefe geschenkt/.test(k.mini), k);
  // Sende-Dialog lockt ebenfalls
  const lockt = await p.evaluate(async ()=> kontoKostenText([1]));
  pr('Sende-Dialog: Tipp „ab 15 € … 3 Briefe geschenkt“', /Tipp: Lade einmalig ab 15 € auf und bekomme 3 Briefe geschenkt/.test(lockt), lockt);

  // 20 € kommen an (Webhook) -> Bonus
  const kid = crypto.createHash('sha256').update('konto|' + await p.evaluate(()=> LS.get('konto_schluessel', ''))).digest('hex');
  const roh = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_b', amount_total: 2000, payment_status: 'paid', livemode: false, metadata: { konto: kid } } } });
  const t = Math.floor(Date.now() / 1000);
  await kern.stripeWebhook({ method: 'POST', headers: new Map([['stripe-signature', 't=' + t + ',v1=' + crypto.createHmac('sha256', 'whsec_t').update(t + '.' + roh).digest('hex')]]), text: async ()=> roh }, { log: ()=>{} });
  await p.evaluate(()=>{ LS.set('konto_gesehen', null); ansichtKontoEcht(); });
  await p.waitForFunction(()=> /20,00/.test((document.querySelector('.kt-gross') || {}).textContent || ''), null, { timeout: 8000 }).catch(()=>{});
  await p.waitForTimeout(1200);
  k = await p.evaluate(()=> ({ banner: !!document.querySelector('.kt-bonus'), frei: (document.querySelector('.kt-frei') || {}).textContent || '', text: app.textContent, hinweis: (document.querySelector('.beta-overlay.aktiv') || {}).textContent || '' }));
  pr('nach 20 €: Banner weg, „+ 3 Freibriefe“ beim Guthaben, Bewegung „Willkommensbonus: 3 Freibriefe“ mit „+3 Briefe“', !k.banner && /\+ 3 Freibriefe/.test(k.frei) && /einlösbar bis \d/.test(k.text) && /Willkommensbonus: 3 Freibriefe/.test(k.text) && /\+3 Briefe/.test(k.text), { banner: k.banner, frei: k.frei });
  if(B) await p.screenshot({ path: B + '/bonus_3_freibriefe.png' });
  await p.evaluate(()=>{ try{ betaOverlay.schliessen(); }catch(_){} });
  const kost = await p.evaluate(async ()=> kontoKostenText([1]));
  pr('Sende-Dialog: „Kosten: 0,00 € (Freibrief, danach noch 2)“, kein Tipp mehr', /Kosten: 0,00 € \(Freibrief, danach noch 2\)/.test(kost) && !/Tipp/.test(kost), kost);

  // Brief: Freibrief, Guthaben bleibt
  const brief = await p.evaluate(async ()=>{
    await libSkriptLaden('lib/pdf-lib.min.js', ()=> !!window.PDFLib);
    const d = await PDFLib.PDFDocument.create(); d.addPage([595, 842]);
    const blob = new Blob([await d.save()], { type: 'application/pdf' });
    try{ const j = await lxpBriefSenden(blob, 'Rechnung LS-Bonus', false); return { ok: true, j }; }catch(e){ return { ok: false, e: e.message }; }
  });
  const st = await p.evaluate(async ()=> kontoAnfrage('stand'));
  pr('Freibrief verschickt: 0,00 € abgebucht, noch 2 Freibriefe, Bewegung „Freibrief“', brief.ok && st.guthaben === 2000 && st.freibriefe === 2 && st.buchungen.some((b)=> b.art === 'brief' && b.frei), { brief, g: st.guthaben, f: st.freibriefe });
  await p.evaluate(()=> ansichtKontoEcht()); await p.waitForTimeout(800);
  if(B) await p.screenshot({ path: B + '/bonus_4_freibrief.png' });

  pr('keine Seitenfehler', !p.fehler.length && !p.csp.length, { f: p.fehler, csp: p.csp });
  await p.context().close();
};
