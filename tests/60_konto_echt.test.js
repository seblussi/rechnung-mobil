// Guthabenkonto echt (Weiterleitung 7): die App spricht mit dem echten Server-Kern (azure/funktion/src/kern.js),
// der hier im Testlauf laeuft -- Speicher, LetterXpress und Stripe nachgebildet. Aufladen, Zahlung bestaetigt,
// Brief abgebucht, Guthaben reicht nicht, Storno, Beleg, Einrichtungsschritt.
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
    PAYPAL_AB_CENT: '0', KONTO_SPEICHER: 'mock', PREIS_BRIEF_CENT: '150', BONUS_BRIEFE: '0', PREIS_SEITE_CENT: '10', AUFLADE_BETRAEGE: '1000,2000,5000', FIRMA_NAME: 'Muster Briefdienst UG (haftungsbeschränkt)', FIRMA_ANSCHRIFT: 'Musterweg 1, 12345 Musterstadt', PAYPAL_CLIENT_ID: 'pp-id', PAYPAL_GEHEIM: 'pp-geheim', STATISTIK_SCHLUESSEL: 'stat-1' };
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
    if(/openstreetmap\.|project-osrm/.test(String(url))) return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });   // Adresssuche laeuft seit 01.01.2027 auch ueber den Server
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

  // Konto oeffnen: Server meldet Konto -> echte Ansicht
  await p.evaluate(()=> designNavAktion('konto'));
  await p.waitForFunction(()=> /0,00/.test((document.querySelector('.kt-gross') || {}).textContent || ''), null, { timeout: 8000 }).catch(()=>{});
  let k = await p.evaluate(()=> ({ gross: (document.querySelector('.kt-gross') || {}).textContent, text: app.textContent, briefe: kontoBriefe(), schl: LS.get('konto_schluessel', '') }));
  pr('Konto: echtes Guthaben 0,00 €, Testmodus-Hinweis, Preis je Brief', /0,00/.test(k.gross) && /Testmodus/.test(k.text) && /1,50 €/.test(k.text) && k.briefe, { gross: k.gross, briefe: k.briefe, t: k.text.slice(0, 200) });
  pr('anonymer Kontoschlüssel angelegt, Server kennt nur den Hash', /^[A-Za-z0-9_-]{43}$/.test(k.schl) && ![...tab.keys()].some((x)=> x.includes(k.schl)), k.schl.length);
  if(B) await p.screenshot({ path: B + '/kecht_1.png' });

  // Aufladen
  await p.evaluate(()=> document.getElementById('ktAufladen').click()); await p.waitForTimeout(300);
  await p.evaluate(()=> document.querySelector('[data-b="2000"]').click());
  k = await p.evaluate(()=> ({ arten: [...document.querySelectorAll('[data-art]')].map(b=> b.dataset.art), knopf: document.getElementById('ktZahlen').textContent }));
  pr('Aufladen: jede Zahlart einzeln (Karte, SEPA, PayPal), Karte vorgewählt', k.arten.join() === 'karte,sepa,paypal' && /20,00 € mit Karte bezahlen/.test(k.knopf), k);
  await p.evaluate(()=>{ window.ApplePaySession = function(){}; });
  await p.evaluate(async ()=> ansichtKontoAufladen(await kontoAnfrage('stand'))); await p.waitForTimeout(200);
  await p.evaluate(()=> document.querySelector('[data-b="2000"]').click());
  k = await p.evaluate(()=> ({ arten: [...document.querySelectorAll('[data-art]')].map(b=> b.dataset.art) }));
  pr('Apple-Gerät: Apple Pay als eigene Zeile oben', k.arten.join() === 'applepay,karte,sepa,paypal', k);
  if(B) await p.screenshot({ path: B + '/kecht_zarten_apple.png' });
  await p.evaluate(()=>{ delete window.ApplePaySession; });
  await p.evaluate(()=> document.querySelector('[data-art="karte"]').click());
  if(B) await p.screenshot({ path: B + '/kecht_2.png' });
  await p.evaluate(()=> document.getElementById('ktZahlen').click());
  for(let i = 0; i < 30 && !stripeAufgerufen; i++) await p.waitForTimeout(100);
  const offen = await p.evaluate(()=> LS.get('konto_zahlung_offen', null));
  pr('Aufladen öffnet die Stripe-Seite (20 €, nur Karte, Rücksprung zur App)', /checkout\.stripe\.com/.test(stripeAufgerufen) && stripeSitzung && stripeSitzung.get('payment_method_types[0]') === 'card' && stripeSitzung.get('line_items[0][price_data][unit_amount]') === '2000' && /#konto-bezahlt$/.test(stripeSitzung.get('success_url')) && offen && offen.betrag === 2000, { stripeAufgerufen, offen });

  // Stripe bestaetigt (Webhook), Rueckkehr in die App
  const kid = stripeSitzung.get('metadata[konto]');
  const roh = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_42', amount_total: 2000, payment_status: 'paid', livemode: false, metadata: { konto: kid } } } });
  const t = Math.floor(Date.now() / 1000);
  await kern.stripeWebhook({ method: 'POST', headers: new Map([['stripe-signature', 't=' + t + ',v1=' + crypto.createHmac('sha256', 'whsec_t').update(t + '.' + roh).digest('hex')]]), text: async ()=> roh }, { log: ()=>{} });
  await p.evaluate(()=>{ history.replaceState(null, '', location.pathname + location.search + '#konto-bezahlt'); kontoStartPruefen(); });
  await p.waitForFunction(()=> /20,00/.test((document.querySelector('.kt-gross') || {}).textContent || ''), null, { timeout: 8000 }).catch(()=>{});
  k = await p.evaluate(()=> ({ gross: (document.querySelector('.kt-gross') || {}).textContent, text: app.textContent, hash: location.hash, offen: LS.get('konto_zahlung_offen', null) }));
  pr('nach der Zahlung: 20,00 € Guthaben, Aufladung + Beleg, Adresse wieder ohne #', /20,00/.test(k.gross) && /Aufladung/.test(k.text) && /Beleg Aufladung/.test(k.text) && !k.hash && !k.offen, { gross: k.gross, hash: k.hash });
  if(B) await p.screenshot({ path: B + '/kecht_3.png' });

  // Brief ueber das Guthaben (2 Seiten = 1,60 €)
  const brief = await p.evaluate(async ()=>{
    await libSkriptLaden('lib/pdf-lib.min.js', ()=> !!window.PDFLib);
    const d = await PDFLib.PDFDocument.create(); d.addPage([595, 842]); d.addPage([595, 842]);
    const blob = new Blob([await d.save()], { type: 'application/pdf' });
    try{ const j = await lxpBriefSenden(blob, 'Rechnung LS-Test', false); return { ok: true, j }; }catch(e){ return { ok: false, e: e.message }; }
  });
  const an = lxpAnfragen[0] && JSON.parse(lxpAnfragen[0].opt.body);
  pr('Brief: über das Betreiberkonto, 1,60 € abgebucht', brief.ok && brief.j.konto.preis === 160 && brief.j.konto.guthaben === 1840 && an && an.auth.username === 'betreiber' && an.auth.mode === 'live', brief);
  // Wunsch 29.11.2026: Abbuchung sichtbar, Kosten im Sende-Dialog, Guthaben in der Rechnungsverwaltung
  // Wunsch 06.12.2026: keine Abbuchungs-Animation mehr (Kosten stehen im Sende-Dialog)
  await p.waitForTimeout(700);
  const still = await p.evaluate(()=> ({ anim: !!document.querySelector('.konto-abbuchung'),
    auto: kontoBuchungText({ art: 'aufladung', auto: true, betrag: 2500 }), normal: kontoBuchungText({ art: 'aufladung', betrag: 2500 }) }));
  pr('Nach dem Brief: keine Abbuchungs-Einblendung', !still.anim, still);
  pr('Bewegungen: automatische Aufladung heißt „Automatische Aufladung“', still.auto === 'Automatische Aufladung' && still.normal === 'Aufladung', still);
  const kost = await p.evaluate(()=> kontoKostenText([2]));
  pr('Sende-Dialog nennt Kosten und Guthaben', /Kosten: 1,60 €/.test(kost) && /Guthaben: 18,40 €/.test(kost), kost);
  await p.evaluate(()=>{ ansichtRechnungenGesamt(); }); await p.waitForTimeout(800);
  const chip = await p.evaluate(()=> (document.getElementById('kontoChip') || {}).textContent || '');
  if(B) await p.screenshot({ path: B + '/kecht_chip.png', clip: { x: 0, y: 0, width: 412, height: 260 } });
  pr('Rechnungsverwaltung zeigt das Guthaben', /Guthaben/.test(chip) && /18,40/.test(chip), chip);
  // Storno
  const sto = await p.evaluate(async (id)=>{ try{ const j = await lxpAuftrag('DELETE', String(id), 'live'); return { ok: true, j }; }catch(e){ return { ok: false, e: e.message }; } }, brief.j && brief.j.data.id);
  pr('Storno: 1,60 € wieder gutgeschrieben', sto.ok && sto.j.konto.gutschrift === 160 && sto.j.konto.guthaben === 2000, sto);
  await p.evaluate(()=> ansichtKontoEcht()); await p.waitForTimeout(600);
  k = await p.evaluate(()=> app.textContent);
  pr('Bewegungen zeigen Brief mit Dateiname und Storno', /Brief · Rechnung LS-Test · 2 S\./.test(k) && /Storno · Rechnung LS-Test/.test(k), k.slice(0, 400));
  if(B) await p.screenshot({ path: B + '/kecht_4.png', fullPage: true });

  // Beleg als PDF
  await p.evaluate(()=> document.querySelector('[data-beleg]').click());
  await p.waitForFunction(()=> { const e = document.getElementById('betaPdfAnsicht'); return e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; }, null, { timeout: 8000 }).catch(()=>{});
  const beleg = await p.evaluate(()=>{ const e = document.getElementById('betaPdfAnsicht'); return !!(e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0) && e.textContent; });
  pr('Beleg der Aufladung öffnet als PDF', !!beleg && /Beleg A-/.test(beleg), String(beleg).slice(0, 120));
  if(B){ await p.waitForTimeout(1200); await p.screenshot({ path: B + '/kecht_5.png' }); }
  await p.evaluate(()=>{ const e = document.getElementById('betaPdfAnsicht'); const z = e && e.querySelector('button'); if(z) z.click(); });

  // Wunsch 16.12.2026: Belege ab dem zweiten Kalenderjahr mit Jahr-Auswahl
  { const kidJ = [...tab.values()].find((e)=> e.art === 'aufladung' && /^[0-9a-f]{64}$/.test(e.partitionKey)).partitionKey, vj = new Date().getFullYear() - 1;
    const ohne = await p.evaluate(async ()=>{ await ansichtKontoEcht(); await new Promise((r)=> setTimeout(r, 400)); return !!document.getElementById('ktBelegJahr'); });
    await speicher.anlegen({ partitionKey: kidJ, rowKey: 'a-vorjahr', art: 'aufladung', betrag: 1000, zeit: vj + '-11-03T10:00:00.000Z', seiten: 0, ref: '', status: 'ok', test: false });
    await p.evaluate(()=> ansichtKontoEcht()); await p.waitForTimeout(700);
    const j1 = await p.evaluate(()=>{ const w = document.getElementById('ktBelegJahr'); return w && { opt: [...w.options].map((o)=> o.value), wert: w.value, belege: document.querySelectorAll('[data-beleg]').length, text: w.closest('.kt-k').textContent }; });
    await p.evaluate((vj)=>{ const w = document.getElementById('ktBelegJahr'); w.value = String(vj); w.dispatchEvent(new Event('change')); }, vj); await p.waitForTimeout(700);
    const j2 = await p.evaluate(()=>{ const w = document.getElementById('ktBelegJahr'); return w && { wert: w.value, belege: document.querySelectorAll('[data-beleg]').length, text: w.closest('.kt-k').textContent }; });
    pr('Belege: Jahr-Auswahl von Anfang an; Vorjahr zeigt nur dessen Beleg und Jahresübersicht', ohne && j1 && j1.opt.length === 3 && j1.opt[2] === 'eigen' && j1.wert === String(vj + 1) && j1.belege >= 1 && !/3\.11\.20/.test(j1.text)
      && j2 && j2.wert === String(vj) && j2.belege === 1 && /3\.11\.20/.test(j2.text) && new RegExp('Jahresübersicht ' + vj).test(j2.text), { ohne, j1, j2 });
    if(B){ await p.evaluate(()=>{ const w = document.getElementById('ktBelegJahr'); if(w) w.closest('.kt-k').scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(300); await p.screenshot({ path: B + '/kecht_belegjahr.png' }); }
    // Quartal: Q4 des Vorjahres zeigt den Beleg vom 03.11., Q1 keinen; nochmal tippen = ganzes Jahr
    await p.evaluate(()=> document.querySelector('[data-belegq="4"]').click()); await p.waitForTimeout(700);
    const q4 = await p.evaluate(()=>{ const k = document.getElementById('ktBelegJahr').closest('.kt-k'); return { belege: document.querySelectorAll('[data-beleg]').length, an: document.querySelector('[data-belegq="4"]').classList.contains('an'), text: k.textContent }; });
    await p.evaluate(()=> document.querySelector('[data-belegq="1"]').click()); await p.waitForTimeout(700);
    const q1 = await p.evaluate(()=>{ const k = document.getElementById('ktBelegJahr').closest('.kt-k'); return { belege: document.querySelectorAll('[data-beleg]').length, text: k.textContent }; });
    await p.evaluate(()=> document.querySelector('[data-belegq="1"]').click()); await p.waitForTimeout(700);
    const ganz = await p.evaluate(()=> ({ belege: document.querySelectorAll('[data-beleg]').length, an: document.querySelectorAll('[data-belegq].an').length }));
    pr('Belege: Q1–Q4 wie im Fahrtenbuch (Q4 Vorjahr: 1 Beleg, Q1: keiner, erneut tippen = ganzes Jahr)', q4.belege === 1 && q4.an && q1.belege === 0 && new RegExp('In Q1 ' + vj + ' keine Aufladung').test(q1.text) && ganz.belege === 1 && ganz.an === 0, { q4, q1, ganz });
    if(B){ await p.evaluate(()=> document.querySelector('[data-belegq="4"]').click()); await p.waitForTimeout(700); await p.evaluate(()=>{ const w = document.getElementById('ktBelegJahr'); w.closest('.kt-k').scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(300); await p.screenshot({ path: B + '/kecht_beleg_quartal.png' }); }
    // Wunsch 17.12.2026: „Zeitraum …“ im Auswahlmenue (von/bis), Quartale und Jahresuebersicht dann ausgeblendet
    await p.evaluate(()=>{ const w = document.getElementById('ktBelegJahr'); w.value = 'eigen'; w.dispatchEvent(new Event('change')); }); await p.waitForTimeout(600);
    const setz = async (von, bis)=>{ await p.evaluate(([von, bis])=>{ const v = document.getElementById('ktBelegVon'), b = document.getElementById('ktBelegBis'); v.value = von; b.value = bis; b.dispatchEvent(new Event('change')); }, [von, bis]); await p.waitForTimeout(600);
      return p.evaluate(()=>{ const k = document.getElementById('ktBelegJahr').closest('.kt-k'); return { wert: document.getElementById('ktBelegJahr').value, belege: document.querySelectorAll('[data-beleg]').length, q: document.querySelectorAll('[data-belegq]').length, jahr: !!document.getElementById('ktJahr'), text: k.textContent }; }); };
    const zr1 = await setz(vj + '-11-01', vj + '-11-30'), zr2 = await setz(vj + '-12-01', vj + '-12-31');
    pr('Belege: „Zeitraum …“ mit von/bis filtert, ohne Quartale und Jahresübersicht', zr1.wert === 'eigen' && zr1.belege === 1 && zr1.q === 0 && !zr1.jahr && zr2.belege === 0 && /In diesem Zeitraum keine Aufladung/.test(zr2.text), { zr1, zr2 });
    if(B){ await setz(vj + '-10-01', vj + '-12-31'); await p.evaluate(()=> document.getElementById('ktBelegJahr').closest('.kt-k').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: B + '/kecht_beleg_zeitraum.png' }); }
    tab.delete(kidJ + '|a-vorjahr'); await p.evaluate(()=> ansichtKontoEcht()); await p.waitForTimeout(500); }

  // anderes (leeres) Konto: Guthaben reicht nicht -> klare Meldung, nichts verschickt
  const vorher = lxpAnfragen.length;
  const leer = await p.evaluate(async ()=>{
    const alt = LS.get('konto_schluessel', ''); LS.set('konto_schluessel', 'Z'.repeat(43));
    const d = await PDFLib.PDFDocument.create(); d.addPage([595, 842]);
    let r; try{ await lxpBriefSenden(new Blob([await d.save()], { type: 'application/pdf' }), 'Leer', false); r = { ok: true }; }catch(e){ r = { ok: false, e: e.message, fehlt: !!e.guthabenFehlt }; }
    LS.set('konto_schluessel', alt); return r;
  });
  pr('Guthaben reicht nicht: Hinweis „aufladen“, nichts verschickt', !leer.ok && leer.fehlt && /aufladen/.test(leer.e) && lxpAnfragen.length === vorher, leer);

  // PayPal direkt: Bestellung, Rueckkehr mit ?konto=paypal&token=..., Abschluss -> +10 €
  const gVor = await p.evaluate(async ()=> (await kontoAnfrage('stand')).guthaben);
  await p.evaluate(()=> ansichtKontoEcht()); await p.waitForTimeout(500);
  await p.evaluate(()=> document.getElementById('ktAufladen').click()); await p.waitForTimeout(300);
  await p.evaluate(()=>{ document.querySelector('[data-b="1000"]').click(); document.querySelector('[data-art="paypal"]').click(); });
  if(B) await p.screenshot({ path: B + '/kecht_7.png' });
  await p.evaluate(()=> document.getElementById('ktZahlen').click());
  for(let i = 0; i < 30 && !paypalAufgerufen; i++) await p.waitForTimeout(100);
  const ppId = (/token=([A-Z0-9]+)/.exec(paypalAufgerufen) || [])[1];
  const bestellung = ppId && pp.get(ppId);
  pr('PayPal: Weiterleitung zu PayPal mit 10,00 €, Rücksprung ?konto=paypal', !!bestellung && bestellung.purchase_units[0].amount.value === '10.00' && /\?konto=paypal$/.test(bestellung.ctx.return_url), { paypalAufgerufen, ctx: bestellung && bestellung.ctx });
  if(bestellung) bestellung.status = 'APPROVED';   // Nutzer hat bei PayPal bestaetigt
  await p.evaluate((id)=>{ history.replaceState(null, '', location.pathname + '?konto=paypal&token=' + id + '&PayerID=TEST'); kontoStartPruefen(); }, ppId);
  await p.waitForFunction((soll)=> ((document.querySelector('.kt-gross') || {}).textContent || '').includes(soll), (gVor / 100 + 10).toFixed(2).replace('.', ','), { timeout: 8000 }).catch(()=>{});
  k = await p.evaluate(()=> ({ gross: (document.querySelector('.kt-gross') || {}).textContent, such: location.search }));
  pr('PayPal: nach der Rückkehr abgeschlossen und gutgeschrieben, Adresse wieder sauber', bestellung && bestellung.status === 'COMPLETED' && k.gross.includes((gVor / 100 + 10).toFixed(2).replace('.', ',')) && !k.such, { k, gVor, st: bestellung && bestellung.status });
  if(B) await p.screenshot({ path: B + '/kecht_8.png' });

  // Statistik fuer den Betreiber (nur Alpha)
  // Beispieldaten fuer Installationen und Brief-Statistik (Wunsch 29.11.2026)
  const heuteIso = new Date().toISOString();
  tab.set('installation|1a2b3c4d', { partitionKey: 'installation', rowKey: '1a2b3c4d', betrag: 9, zeit: heuteIso, inhalt: JSON.stringify({ erst: '2026-10-02T18:00:00.000Z', zuletzt: heuteIso, app: 'alpha', version: 'v530' }) });
  [['ls', '2026-11-27', '2026-11-27T20:00', 12, 'Fahrdienst'], ['ls', '2026-11-28', '2026-11-27T20:00', 12, 'Fahrdienst'], ['pt', '2026-11-28', '2026-11-27T20:00', 12, 'Fahrdienst'],
   ['pt', '2026-11-22', '2026-11-22T08:00', 10, 'Sitzdienst'], ['ls', '2026-11-25', '', 0, '']].forEach((x, i)=>{
    const rk = heuteIso.slice(0, 10) + '-1a2b3c4d-00000' + i;
    tab.set('briefstat|' + rk, { partitionKey: 'briefstat', rowKey: rk, betrag: 1, seiten: 2, zeit: heuteIso, test: false, inhalt: JSON.stringify({ app: 'alpha', art: x[0], falltag: x[1], dienstVon: x[2], dienstStd: x[3], dienstArt: x[4], quelle: 'durchleitung', stunde: 9 + i }) });
  });
  if(await p.evaluate(()=> !kontoFest())){
    await p.evaluate(()=>{ ansichtBetreiberStatistik(); });
    await p.waitForTimeout(300);
    await p.evaluate(()=>{ document.getElementById('bsSchluessel').value = 'stat-1'; [...document.querySelectorAll('button')].find(b=> b.textContent === 'Anzeigen').click(); });
    await p.waitForFunction(()=> /Je Konto/.test(app.textContent), null, { timeout: 25000 }).catch(()=>{});
    k = await p.evaluate(()=> ({ t: app.textContent, zeilen: document.querySelectorAll('.bs-tab tbody tr').length, gemerkt: !!LS.get('betreiber_statistik_schluessel', '') }));
    pr('Betreiber-Statistik: erster Kontakt / zuletzt aktiv je Konto, durchgereichte Briefe, freiwillige Nutzung', /Erster Kontakt/.test(k.t) && /Zuletzt aktiv/.test(k.t) && /Durchgereichte Briefe/.test(k.t) && /Nutzung \(freiwillig, ohne Kennung\)/.test(k.t), k.t.slice(0, 200));
    pr('Betreiber-Statistik: Installationen je Freischaltcode und Briefe je Art/Dienst/Wochentag', /Installationen \(je Freischaltcode\)/.test(k.t) && /Briefe \(12 Monate/.test(k.t), k.t.slice(0, 200));
    if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/statistik.png', fullPage: true });
    pr('Betreiber-Statistik: Server-Stand mit Node/OpenSSL und Verbindung zu LetterXpress', /Server und Verschlüsselung/.test(k.t) && /OpenSSL/.test(k.t) && /Verbindung zu LetterXpress/.test(k.t), k.t.slice(-300));
    await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(500); await p.evaluate(()=> ansichtBetreiberStatistik()); await p.waitForFunction(()=> document.querySelector('.bs-raster'), null, { timeout: 8000 }).catch(()=>{}); await p.waitForTimeout(300);
    const sp = await p.evaluate(()=>{ const r = document.querySelector('.bs-raster'); return r ? getComputedStyle(r).gridTemplateColumns.split(' ').length : 0; });
    pr('Betreiber-Statistik im Querformat breiter, Karten in zwei Spalten', sp >= 2, sp);
    // Reiter „Schalter“ (Wunsch 19.12.2026): Test-Schalter an einem Ort, nur in der Alpha
    const sch = await p.evaluate(async ()=>{ document.querySelector('.bs-reiter [data-r="schalter"]').click(); const c = document.getElementById('bsGeoAzure'), vorher = geoAzureAn(); c.click(); const nach = geoAzureAn(); c.click();
      return { da: !!c && !!document.getElementById('bsKontoVorschau'), vorher, nach, zurueck: geoAzureAn(), sichtbar: !document.querySelector('[data-reiter="schalter"]').hidden }; });
    pr('Statistik › Schalter: Azure Maps und Konto-Seite schaltbar, wirkt sofort', sch.da && sch.sichtbar && sch.vorher === false && sch.nach === true && sch.zurueck === false, sch);
    // Globale Schalter (Wunsch 19.12.2026): am Server, gelten für alle Apps
    await p.evaluate(()=>{ const s = document.getElementById('bsGeoAzureG'); s.value = 'an'; s.dispatchEvent(new Event('change')); });
    await p.waitForFunction(()=> document.getElementById('bsGeoAzure') && document.getElementById('bsGeoAzure').disabled, null, { timeout: 8000 }).catch(()=>{});
    const gl = await p.evaluate(async ()=>{ const c = document.getElementById('bsGeoAzure'); const r = { an: geoAzureAn(), gesperrt: c.disabled, haken: c.checked, lokal: !!(ladeEinstellungen() || {}).geoAzure, text: document.querySelector('[data-reiter="schalter"]').textContent };
      LS.set('global_schalter', {}); const d0 = window.istDemo; window.istDemo = ()=> false; await globSchalterHolen(true); window.istDemo = d0; r.geholt = globSchalter().geoAzure; return r; });
    pr('Statistik › Schalter global: „An für alle“ liegt am Server, App holt es, Geräte-Schalter gesperrt, eigene Einstellung bleibt', gl.an === true && gl.gesperrt && gl.haken && gl.lokal === false && gl.geholt === true && /Global an für alle/.test(gl.text) && /für alle Alpha-Tester/.test(gl.text), Object.assign({}, gl, { text: /Global an für alle/.test(gl.text) }));
    if(process.env.ZIEL){ await p.evaluate(()=> window.scrollTo(0, 0)); await p.waitForTimeout(200); await p.screenshot({ path: process.env.ZIEL + '/statistik_schalter_global.png', fullPage: true }); }
    await p.evaluate(()=>{ const s = document.getElementById('bsGeoAzureG'); s.value = 'selbst'; s.dispatchEvent(new Event('change')); });
    await p.waitForFunction(()=> document.getElementById('bsGeoAzure') && !document.getElementById('bsGeoAzure').disabled, null, { timeout: 8000 }).catch(()=>{});
    const gz = await p.evaluate(()=> ({ an: geoAzureAn(), g: JSON.stringify(globSchalter()) }));
    pr('Statistik › Schalter global: „Jeder selbst“ gibt den Geräte-Schalter wieder frei', gz.an === false && gz.g === '{}', gz);
    if(process.env.ZIEL){ await p.evaluate(()=> window.scrollTo(0, 0)); await p.waitForTimeout(200); await p.screenshot({ path: process.env.ZIEL + '/statistik_schalter.png' }); }
    if(process.env.ZIEL){ await p.waitForTimeout(4000); await p.evaluate(()=> ansichtBetreiberStatistik()); await p.waitForFunction(()=> document.querySelector('.bs-raster'), null, { timeout: 8000 }).catch(()=>{}); await p.waitForTimeout(150); await p.screenshot({ path: process.env.ZIEL + '/statistik_quer.png' }); }
    await p.setViewportSize({ width: 412, height: 915 }); await p.waitForTimeout(2000);   // Umbruch hoch/quer zeichnet die Ansicht neu
    // Wunsch 19.12.2026: „Umschalten auf Basis funktioniert nicht“ -- Konto in der Konsole auf Basis stellen, App muss Basis zeigen
    await p.evaluate(()=> ansichtBetreiberStatistik()); await p.waitForFunction(()=> document.querySelector('.bs-stufe'), null, { timeout: 10000 }).catch(()=>{});
    await p.evaluate(()=>{ const f = document.querySelector('[data-reiter="konten"] .bs-stufe, .bs-stufe'); f.value = 'basis'; f.dispatchEvent(new Event('change')); });
    await p.waitForTimeout(2500);
    const sb = await p.evaluate(async ()=>{ const s = await kontoAnfrage('stand'); kontoBonusMerken(s); const r = { serverStufe: s.pro && s.pro.stufe, vorgabe: s.pro && s.pro.vorgabe, app: proStufe(), anzahl: document.querySelectorAll('.bs-stufe').length };
      await ansichtKonto(); await new Promise(x=> setTimeout(x, 2500)); r.karte = (document.querySelector('.kt-pro') || app).textContent.slice(0, 120); return r; });
    pr('Konsole: Konto auf Basis stellen wirkt in der App', sb.serverStufe === 'basis' && sb.app === 'basis' && !/Pro ist aktiv/.test(sb.karte), sb);
    await p.evaluate(async ()=>{ await ansichtBetreiberStatistik(); });
    await p.waitForFunction(()=> document.querySelector('.bs-stufe'), null, { timeout: 8000 }).catch(()=>{});
    pr('Betreiber-Statistik: Überblick, Monate, Konten pseudonym, Zugriffe je IP', /Konten/.test(k.t) && /Je Monat/.test(k.t) && /Je Konto \(pseudonym\)/.test(k.t) && /Zugriffe der letzten 24 Stunden/.test(k.t) && /127\.0\.0\.1|unbekannt/.test(k.t) && k.zeilen >= 3 && k.gemerkt, { z: k.zeilen, t: k.t.slice(0, 300) });
    if(B) await p.screenshot({ path: B + '/kecht_9.png', fullPage: true });
  }

  // Einrichtung: Schritt Briefversand ohne LetterXpress-Konto
  await p.evaluate(()=> ansichtEinrichtung('brief')); await p.waitForTimeout(300);
  k = await p.evaluate(()=> ({ t: app.textContent, felder: !!document.getElementById('einrLxpNutzer') }));
  const fest = await p.evaluate(()=> kontoFest());
  pr('Einrichtung: Briefversand über Guthaben, keine LetterXpress-Zugangsfelder', /Guthaben/.test(k.t) && /Briefdienst des App-Anbieters/.test(k.t) && !k.felder, k.t.slice(0, 200));
  if(B) await p.screenshot({ path: B + '/kecht_6.png' });
  if(fest){
    pr('Launch: kein eigenes LetterXpress-Konto möglich (kein Umschalter, Einstellungen ohne Zugangsfelder, eigene Daten ignoriert)', await p.evaluate(()=>{
      const ini = iniCacheLaden(); ini.werte.BRIEF_BENUTZER = 'x'; ini.werte.BRIEF_APIKEY = 'y';
      const r = !document.getElementById('einrBriefEigen') && kontoBriefe() && !kontoEigenerLxp();
      delete ini.werte.BRIEF_BENUTZER; delete ini.werte.BRIEF_APIKEY; return r; }));
  } else {
    pr('Alpha mit Konto-Vorschau: eigene Zugangsdaten werden nicht genutzt, Briefe über das Guthaben', await p.evaluate(()=>{
      const alt = iniCacheLaden, ini = alt() || { werte: {} };
      iniCacheLaden = ()=> Object.assign({}, ini, { werte: Object.assign({}, ini.werte, { BRIEF_BENUTZER: 'x', BRIEF_APIKEY: 'y' }) });
      const an = kontoBriefe() && !kontoEigenerLxp();
      LS.set('konto_vorschau', false); const aus = !kontoBriefe() && kontoEigenerLxp(); LS.set('konto_vorschau', true);
      iniCacheLaden = alt; return an && aus; }));
    await p.evaluate(()=> document.getElementById('einrBriefEigen').click()); await p.waitForTimeout(300);
    pr('„Eigenes LetterXpress-Konto nutzen“ zeigt die Zugangsfelder', await p.evaluate(()=> !!document.getElementById('einrLxpNutzer')));
  }
  // Wunsch 02.12.2026: ein Konto fuer alle Geraete (Schluessel in der einstellungen.ini)
  const kg = await p.evaluate(async ()=>{
    const ini = iniCacheLaden() || { werte: {} }, altIni = JSON.stringify(ini), altLok = LS.get('konto_schluessel', '');
    const geschrieben = []; const altSchreiben = iniAenderungenSchreiben, altLaden = iniHerunterladen; let frisch = null;
    window.__dbg = { status: typeof msGraphStatus !== 'undefined' ? msGraphStatus : 'undef' }; const altTok = msGraphTokenHolen; msGraphTokenHolen = async ()=> 'tok';
    iniHerunterladen = async ()=> ({ werte: frisch ? Object.assign({}, frisch) : Object.assign({}, (iniCacheLaden() || { werte: {} }).werte) });
    iniAenderungenSchreiben = async (a)=>{ geschrieben.push(a); const c = iniCacheLaden() || { werte: {} }; Object.assign(c.werte, a); LS.set(INI_CACHE_SCHLUESSEL, c); return { geschrieben: 1 }; };
    try{
      const A = 'A'.repeat(43), B = 'B'.repeat(43);
      // 1) Geraet ohne Schluessel, OneDrive hat einen -> uebernehmen
      LS.set('konto_schluessel', ''); ini.werte.KONTO_SCHLUESSEL = A; LS.set(INI_CACHE_SCHLUESSEL, ini);
      const r1 = kontoSchluessel(false);
      // 2) zwei Schluessel, dieses Geraet leer -> OneDrive-Schluessel gilt, alter wird aufgehoben
      LS.set('konto_schluessel', B); const w2 = await kontoGeraeteAbgleich({ guthaben: 0, buchungen: [] });
      const r2 = LS.get('konto_schluessel', ''), alt = (LS.get('konto_schluessel_alt', []) || []).includes(B);
      // 3) OneDrive ohne Schluessel -> eigener wird eingetragen
      delete ini.werte.KONTO_SCHLUESSEL; LS.set(INI_CACHE_SCHLUESSEL, ini); geschrieben.length = 0;
      const demo = window.DEMO_MODUS; window.DEMO_MODUS = false; try{ await kontoGeraeteAbgleich({ guthaben: 500, buchungen: [1] }); } finally { window.DEMO_MODUS = demo; }
      const eingetragen = geschrieben.length === 1 && geschrieben[0].KONTO_SCHLUESSEL === A;
      // 4) Fix 02.12.2026: alter Zwischenstand ohne Schluessel, in OneDrive steht inzwischen der des anderen Geraets ->
      //    frisch lesen und uebernehmen statt den eigenen hineinzuschreiben
      const C = 'C'.repeat(43); delete ini.werte.KONTO_SCHLUESSEL; LS.set(INI_CACHE_SCHLUESSEL, ini); geschrieben.length = 0; LS.set('konto_schluessel', B);
      frisch = Object.assign({}, ini.werte, { KONTO_SCHLUESSEL: C });
      const demo2 = window.DEMO_MODUS; window.DEMO_MODUS = false; let w4; try{ w4 = await kontoGeraeteAbgleich({ guthaben: 0, buchungen: [] }); } finally { window.DEMO_MODUS = demo2; frisch = null; }
      const frischOk = w4 === true && LS.get('konto_schluessel', '') === C && !geschrieben.length;
      return { r1: r1 === A, w2, r2: r2 === A, alt, eingetragen, frischOk };
    } finally { iniAenderungenSchreiben = altSchreiben; iniHerunterladen = altLaden; msGraphTokenHolen = altTok; LS.set(INI_CACHE_SCHLUESSEL, JSON.parse(altIni)); LS.set('konto_schluessel', altLok); LS.set('konto_schluessel_alt', []); }
  });
  pr('Konto für alle Geräte: Schlüssel aus OneDrive übernommen, eigener in OneDrive eingetragen, abgelöster aufgehoben', kg.r1 && kg.w2 === true && kg.r2 && kg.alt && kg.eingetragen, kg);
  pr('Konto für alle Geräte: liest die einstellungen.ini frisch aus OneDrive (kein Überschreiben durch alten Zwischenstand)', kg.frischOk, kg);
  // Wunsch 03.12.2026: Ruecklastschrift -> Guthaben im Minus, Hinweis, Bewegung benannt
  { const kid = [...tab.values()].find((e)=> e.art === 'aufladung' && /^[0-9a-f]{64}$/.test(e.partitionKey)).partitionKey;
    const gut = [...tab.values()].filter((e)=> e.partitionKey === kid).reduce((x, e)=> x + (+e.betrag || 0), 0);
    await speicher.anlegen({ partitionKey: kid, rowKey: 'r-test', art: 'rueckbuchung', betrag: -(gut + 450), zeit: new Date().toISOString(), seiten: 0, ref: '', status: 'ok', test: false });
    await p.evaluate(()=> designNavAktion('konto')); await p.waitForTimeout(1500);
    const rb = await p.evaluate(()=> ({ hinweis: !!document.querySelector('.kt-minus-hinweis'), text: document.getElementById('app').textContent }));
    pr('Rücklastschrift: Guthaben −4,50 €, Hinweis „im Minus“, Bewegung „Rückbuchung“', rb.hinweis && /−4,50|-4,50/.test(rb.text) && /Rückbuchung \(Rücklastschrift\/Reklamation\)/.test(rb.text), rb.text.slice(0, 300));
    if(B) await p.screenshot({ path: B + '/kecht_rueckbuchung.png' });
    await p.evaluate(()=> document.getElementById('ktAufladen').click()); await p.waitForTimeout(400);
    const se = await p.evaluate(()=> document.getElementById('app').textContent);
    pr('Aufladen: Hinweis SEPA in der Regel 2–3 Arbeitstage (ohne Empfehlung einer nicht angebotenen Zahlart)', /SEPA-Lastschrift\s*Gutschrift in der Regel nach 2–3 Arbeitstagen/.test(se) && !/Echtzeitüberweisung|Sofortzahlung/.test(se), se.slice(0, 300));
    if(B) await p.screenshot({ path: B + '/kecht_sepa.png' });
    await speicher.loeschen(kid, 'r-test');
  }
  // Wunsch 03.12.2026: PayPal erst ab 25 €, SEPA hoechstens 25 € in 8 Wochen, vorgemerkte SEPA-Betraege sichtbar
  { env.PAYPAL_AB_CENT = '2500';
    await p.evaluate(()=> designNavAktion('konto')); await p.waitForTimeout(1200);
    await p.evaluate(()=> document.getElementById('ktAufladen').click()); await p.waitForTimeout(500);
    const z = async (b)=>{ await p.evaluate((b)=> document.querySelector('[data-b="' + b + '"]').click(), b); await p.waitForTimeout(150);
      return p.evaluate(()=> ({ arten: [...document.querySelectorAll('[data-art]:not([disabled])')].map(x=> x.dataset.art), aus: [...document.querySelectorAll('[data-art][disabled]')].map(x=> x.dataset.art), text: document.getElementById('app').textContent, knopf: document.getElementById('ktZahlen').textContent })); };
    const z20 = await z(2000);
    if(B) await p.screenshot({ path: B + '/kecht_limit_20.png' });
    const z50 = await z(5000);
    if(B) await p.screenshot({ path: B + '/kecht_limit_50.png' });
    pr('20 €: PayPal ausgegraut („Erst ab 25 €“), SEPA möglich', z20.aus.join() === 'paypal' && /PayPal\s*Erst ab 25\s€/.test(z20.text) && z20.arten.includes('sepa') && /Gutschrift in der Regel nach 2–3 Arbeitstagen/.test(z20.text), z20);
    pr('50 €: PayPal wieder da, SEPA ausgegraut mit Hinweis aufs Limit (25 € in 8 Wochen), Karte geht', z50.arten.includes('paypal') && z50.arten.includes('karte') && z50.aus.join() === 'sepa' && /Für diesen Betrag nicht möglich: höchstens 25\s€ per SEPA innerhalb von 8 Wochen/.test(z50.text), z50.text.slice(0, 400));
    const kid = [...tab.values()].find((e)=> e.art === 'aufladung' && /^[0-9a-f]{64}$/.test(e.partitionKey)).partitionKey;
    await speicher.anlegen({ partitionKey: kid, rowKey: 'v-test', art: 'sepa-vorgemerkt', betrag: 0, gesperrt: 1500, freiAb: new Date(Date.now() + 40 * 864e5).toISOString(), zeit: new Date().toISOString(), seiten: 0, ref: '', status: 'ok', test: false });
    await p.evaluate(()=> designNavAktion('konto')); await p.waitForTimeout(1500);
    const vg = await p.evaluate(()=> document.getElementById('app').textContent);
    pr('Vorgemerkter SEPA-Betrag: in der Guthabenkarte und als Bewegung mit Datum', /\+ 15,00 € vorgemerkt \(SEPA/.test(vg) && /SEPA-Aufladung 15,00 € vorgemerkt · verfügbar ab/.test(vg), vg.slice(0, 500));
    if(B) await p.screenshot({ path: B + '/kecht_vorgemerkt.png' });
    await speicher.loeschen(kid, 'v-test'); env.PAYPAL_AB_CENT = '0';
  }
  // Wunsch 03.12.2026: SEPA ueber dem IBAN-Limit wird erstattet -> Hinweis im Konto, Bewegung erklaert
  { const kid = [...tab.values()].find((e)=> e.art === 'aufladung' && /^[0-9a-f]{64}$/.test(e.partitionKey)).partitionKey;
    await speicher.anlegen({ partitionKey: kid, rowKey: 'z-test', art: 'zahlung-erstattet', grund: 'sepa-limit', betrag: 0, gesperrt: 2000, zeit: new Date().toISOString(), seiten: 0, ref: '', status: 'ok', test: false });
    await p.evaluate(()=> designNavAktion('konto')); await p.waitForTimeout(1500);
    const t = await p.evaluate(()=> document.getElementById('app').textContent);
    pr('SEPA über dem IBAN-Limit: Hinweis „erstattet … Karte, Apple Pay, Google Pay oder PayPal“ und erklärte Bewegung', /Deine SEPA-Zahlung über 20,00 € wurde erstattet/.test(t) && /Zahlung 20,00 € erstattet – SEPA-Limit dieser IBAN erreicht/.test(t), t.slice(0, 400));
    if(B) await p.screenshot({ path: B + '/kecht_sepa_erstattet.png' });
    await speicher.loeschen(kid, 'z-test');
  }
  // Wunsch 03.12.2026: automatisch aufladen einrichten, Rueckkehr, Anzeige; Ausschalten
  { await p.evaluate(()=> designNavAktion('konto')); await p.waitForTimeout(1500);
    await p.evaluate(()=> document.getElementById('ktAuto').click()); await p.waitForTimeout(400);
    const ansicht = await p.evaluate(()=> ({ t: app.textContent, chips: [...document.querySelectorAll('[data-b]')].map(b=> b.dataset.b) }));
    pr('Automatisch aufladen: Erklärung, nur Beträge ab 25 €, Knopf „Karte hinterlegen“', /So funktioniert es/.test(ansicht.t) && ansicht.chips.every(c=> +c >= 2500) && /Karte hinterlegen und einschalten/.test(ansicht.t), ansicht);
    if(B) await p.screenshot({ path: B + '/kecht_auto_einrichten.png' });
    stripeAufgerufen = '';
    await p.evaluate(()=> document.getElementById('kaEin').click());
    for(let i = 0; i < 30 && !stripeAufgerufen; i++) await p.waitForTimeout(100);
    pr('Einrichten öffnet die Stripe-Seite (Modus setup)', !!stripeAufgerufen && stripeSitzung && stripeSitzung.get('mode') === 'setup', stripeSitzung && stripeSitzung.get('mode'));
    const kidA = stripeSitzung.get('metadata[konto]');
    const roh = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_setup_t', mode: 'setup', setup_intent: 'si_t', customer: 'cus_t', metadata: { konto: kidA, auto: stripeSitzung.get('metadata[auto]') } } } });
    const t = Math.floor(Date.now() / 1000);
    await kern.stripeWebhook({ method: 'POST', headers: new Map([['stripe-signature', 't=' + t + ',v1=' + crypto.createHmac('sha256', 'whsec_t').update(t + '.' + roh).digest('hex')]]), text: async ()=> roh }, { log: ()=>{} });
    await p.evaluate(()=>{ history.replaceState(null, '', location.pathname + location.search + '#konto-auto'); kontoStartPruefen(); });
    await p.waitForFunction(()=> /Automatisch: an/.test(app.textContent), null, { timeout: 8000 }).catch(()=>{});
    const k = await p.evaluate(()=> app.textContent);
    pr('Nach der Rückkehr: „Automatisch: an“ mit Betrag und Karte', /Automatisch: an/.test(k) && /mit Visa •••• 4242/.test(k), k.slice(0, 300));
    if(B) await p.screenshot({ path: B + '/kecht_auto_an.png' });
    await p.evaluate(()=> document.getElementById('ktAuto').click()); await p.waitForTimeout(400);
    if(B) await p.screenshot({ path: B + '/kecht_auto_verwalten.png' });
    await p.evaluate(()=> document.getElementById('kaAus').click()); await p.waitForTimeout(1500);
    pr('Ausschalten', !/Automatisch: an/.test(await p.evaluate(()=> app.textContent)) && !(await speicher.partition('auto')).some((e)=> e.an));
  }
  // Wunsch 03.12.2026: Betreiber sperrt ein Konto in der Statistik; das Konto zeigt die Sperre, kein Aufladen mehr
  { const kid = [...tab.values()].find((e)=> e.art === 'aufladung' && /^[0-9a-f]{64}$/.test(e.partitionKey)).partitionKey;
    await p.evaluate(()=>{ LS.set('betreiber_statistik_schluessel', 'stat-1'); ansichtBetreiberStatistik(); });
    await p.waitForFunction(()=> !!document.querySelector('[data-sperre]'), null, { timeout: 8000 }).catch(()=>{});
    await p.evaluate((k)=> document.querySelector('[data-sperre="' + k + '"]').click(), kid.slice(0, 12)); await p.waitForTimeout(300);
    const dialog = await p.evaluate(()=> document.querySelector('.beta-overlay.aktiv') ? document.querySelector('.beta-overlay.aktiv').textContent : '');
    await p.evaluate(()=> [...document.querySelectorAll('.beta-overlay.aktiv button')].find(b=> b.textContent === 'Sperren').click());
    await p.waitForFunction(()=> /gesperrt/.test((document.querySelector('.bs-tab') || {}).textContent || ''), null, { timeout: 8000 }).catch(()=>{});
    const st = await p.evaluate((k)=> { const b = document.querySelector('[data-sperre="' + k + '"]'); return { knopf: b && b.textContent, zelle: b && b.parentElement.textContent }; }, kid.slice(0, 12));
    pr('Statistik: „sperren“ fragt nach, danach „gesperrt“ und „entsperren“', /Karte, IBAN/.test(dialog) && st.knopf === 'entsperren' && /gesperrt/.test(st.zelle), { dialog: dialog.slice(0, 80), st });
    await p.evaluate((k)=>{ const f = document.querySelector('[data-notiz="' + k + '"]'); f.value = 'Testnotiz: Rücklastschrift'; f.dispatchEvent(new Event('change')); }, kid.slice(0, 12));
    await p.waitForTimeout(800);
    pr('Statistik: Notiz je Konto wird gespeichert', (await speicher.partition('notiz')).some((e)=> e.rowKey === kid && e.text === 'Testnotiz: Rücklastschrift'));
    const fin = await p.evaluate(()=> app.textContent);
    pr('Statistik: Umsatz, verbraucht, noch offen, LetterXpress-Kosten, Gewinn; Suche nach Kundennummer', /Umsatz und Gewinn/.test(fin) && /verbraucht/.test(fin) && /noch offen/.test(fin) && /Kosten bei LetterXpress/.test(fin) && /Gewinn brutto/.test(fin), fin.slice(0, 200));
    pr('Statistik: Gewinn netto (ohne 19 % USt)', /Gewinn netto \(ohne 19 % USt\)/.test(fin), fin.slice(0, 400));
    await p.evaluate(()=>{ const su = document.getElementById('bsSuche'); su.value = 'zzzz0000'; su.dispatchEvent(new Event('input')); });
    pr('Suche blendet nicht passende Konten aus', await p.evaluate(()=> [...document.querySelectorAll('.bs-tab tbody tr')].some(tr=> tr.querySelector('[data-sperre]') && tr.style.display === 'none')));
    await p.evaluate(()=>{ const su = document.getElementById('bsSuche'); su.value = ''; su.dispatchEvent(new Event('input')); });
    if(B) await p.screenshot({ path: B + '/kecht_sperre_statistik.png' });
    await p.evaluate(()=> designNavAktion('konto')); await p.waitForTimeout(1500);
    const kg = await p.evaluate(()=> ({ t: document.getElementById('app').textContent, auf: !!document.getElementById('ktAufladen') }));
    pr('Gesperrtes Konto: Infobox nennt die Kundennummer (gleich der Kennung in der Statistik), Knopf „Support kontaktieren“', await p.evaluate((k)=>{ const b = document.querySelector('.kt-gesperrt'); return !!b && b.textContent.includes(k.replace(/(.{4})(?=.)/g, '$1-')) && !!b.querySelector('.kt-support'); }, kid.slice(0, 12)));
    pr('Gesperrtes Konto: Hinweis, kein Aufladen-Knopf', /Konto gesperrt/.test(kg.t) && /Sicherheitsprüfung/.test(kg.t) && !kg.auf, kg.t.slice(0, 200));
    if(B) await p.screenshot({ path: B + '/konto_gesperrt.png' });
    if(B) await p.screenshot({ path: B + '/kecht_sperre_konto.png' });
    await p.evaluate(()=> ansichtBetreiberStatistik()); await p.waitForFunction(()=> !!document.querySelector('[data-sperre]'), null, { timeout: 8000 }).catch(()=>{});
    await p.evaluate((k)=> document.querySelector('[data-sperre="' + k + '"]').click(), kid.slice(0, 12)); await p.waitForTimeout(300);
    await p.evaluate(()=> [...document.querySelectorAll('.beta-overlay.aktiv button')].find(b=> b.textContent === 'Entsperren').click());
    await p.waitForTimeout(1500);
    pr('Entsperren in der Statistik', !(await speicher.partition('sperre')).some((e)=> e.rowKey === kid));
    // Wunsch 06.12.2026: im Testmodus Guthaben eines Kontos setzen
    await p.evaluate(()=> ansichtBetreiberStatistik()); await p.waitForFunction(()=> !!document.querySelector('[data-guthaben]'), null, { timeout: 8000 }).catch(()=>{});
    const hatKnopf = await p.evaluate((k)=> !!document.querySelector('[data-guthaben="' + k + '"]'), kid.slice(0, 12));
    await p.evaluate(()=>{ window.betaEingabe = async ()=> '-3,50'; });
    await p.evaluate((k)=> document.querySelector('[data-guthaben="' + k + '"]').click(), kid.slice(0, 12)); await p.waitForTimeout(1500);
    const summe = (await speicher.partition(kid)).reduce((x, e)=> x + (e.art === 'kontakt' ? 0 : (+e.betrag || 0)), 0);
    await p.waitForFunction((k)=> { const b = document.querySelector('[data-guthaben="' + k + '"]'); return b && /3,50/.test(b.parentElement.textContent); }, kid.slice(0, 12), { timeout: 10000 }).catch(()=>{});
    const zelle = await p.evaluate((k)=> { const b = document.querySelector('[data-guthaben="' + k + '"]'); return b && b.parentElement.textContent; }, kid.slice(0, 12));
    pr('Statistik (Testmodus): Guthaben „ändern“ setzt das Guthaben, hier −3,50 €', hatKnopf && summe === -350 && /−?-?3,50/.test(zelle), { hatKnopf, summe, zelle });
    if(B){ await p.evaluate((k)=>{ const b = document.querySelector('[data-guthaben="' + k + '"]'); b.scrollIntoView({ block: 'center', inline: 'center' }); }, kid.slice(0, 12)); await p.waitForTimeout(200); await p.screenshot({ path: B + '/kecht_guthaben_aendern.png' }); }
  }
  // Wunsch 16.12.2026: Rabattaktionen in der App (Karte „Aktionen“, Aktionscode, Werbecode, Extramonate an den Abo-Preisen)
  {
    const tag = (d)=> new Date(Date.now() + d * 864e5).toISOString().slice(0, 10), von = tag(-1), bis = tag(30);
    Object.assign(env, { AKTION_AUFLADEN: '1000:1:' + von + ':' + bis, AKTION_BRIEFPREIS: '99:' + von + ':' + bis, AKTION_CODES: 'TEST27:2:' + bis, WERBEN_BRIEFE: '1', AKTION_PRO: '0:1:2:' + von + ':' + bis });
    await p.evaluate(()=> ansichtKontoEcht()); await p.waitForFunction(()=> !!document.querySelector('.kt-aktionen'), null, { timeout: 8000 }).catch(()=>{});
    const k1 = await p.evaluate(()=>{ const a = document.querySelector('.kt-aktionen:not(.kt-aktionscode)'), c = document.querySelector('.kt-aktionscode'); return { a: (a ? a.textContent : '') + (c && c.querySelector('#ktAktionscode') ? ' Aktionscode einlösen' : ''), preis: app.textContent }; });
    pr('Aktionen: Karte mit Aktionspreis, Aufladeaktion, Pro-Extramonaten, Aktionscode und Werbecode; Preiszeile „Aktionspreis“', /Aktionspreis: 0,99 € statt 1,50 € je Brief/.test(k1.a) && /Ab 10,00 € aufladen: 1 Freibrief geschenkt/.test(k1.a)
      && /Quartalsabo \+1 Monat · Jahresabo \+2 Monate/.test(k1.a) && /Aktionscode einlösen/.test(k1.a) && /DD-[0-9A-F]{6}/.test(k1.a) && /0,99 €\/Brief Aktionspreis statt 1,50 €/.test(k1.preis), k1.a);
    await p.fill('#ktAktionscode', 'test27'); await p.click('#ktAktionscodeLos'); await p.waitForTimeout(1500);
    const k2 = await p.evaluate(()=> app.textContent);
    pr('Aktionscode einlösen: Bewegung „Aktionscode TEST27: 2 Freibriefe“', /Aktionscode TEST27: 2 Freibriefe/.test(k2), k2.slice(0, 300));
    if(B){ await p.evaluate(()=>{ const a = document.querySelector('.kt-aktionen'); if(a) a.scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(300); await p.screenshot({ path: B + '/kecht_aktionen.png' }); }
    await p.evaluate(()=> ansichtKontoPro()); await p.waitForTimeout(500);
    const k3 = await p.evaluate(()=> ({ em: [...document.querySelectorAll('[data-abo] em.kt-aktion-preis')].map((e)=> e.closest('[data-abo]').dataset.abo + ':' + e.textContent), an: !!document.querySelector('.kt-preise-an') }));
    pr('Pro-Seite: „+1 Monat geschenkt“ (Quartal), „+2 Monate geschenkt“ (Jahr), Monat ohne', !k3.an || (k3.em.length === 2 && k3.em.includes('quartal:+1 Monat geschenkt') && k3.em.includes('jahr:+2 Monate geschenkt')), k3);
    if(B && k3.an){ await p.evaluate(()=>{ const a = document.querySelector('.kt-preise'); if(a) a.scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(300); await p.screenshot({ path: B + '/kecht_aktion_pro.png' }); }
    ['AKTION_AUFLADEN', 'AKTION_BRIEFPREIS', 'AKTION_CODES', 'WERBEN_BRIEFE', 'AKTION_PRO'].forEach((x)=> delete env[x]);
  }
  // Wunsch 16.12.2026: ein Geraet je Konto -- anderes Geraet sieht den Hinweis und kann jederzeit uebernehmen
  {
    const alt = await p.evaluate(()=> geraetKennung());
    const anders = async (g)=>{ await p.evaluate((g)=>{ LS.set('geraet_id', g); return 1; }, g); await p.evaluate(()=> ansichtKontoEcht()); await p.waitForTimeout(900); };
    await anders('f'.repeat(16));
    const g1 = await p.evaluate(()=>{ const k = document.querySelector('.kt-geraet'); return { da: !!k, text: k ? k.textContent : '', oben: !!k && k === document.querySelector('.kt-k') }; });
    if(B && g1.da){ await p.evaluate(()=> window.scrollTo(0, 0)); await p.waitForTimeout(200); await p.screenshot({ path: B + '/kecht_anderes_geraet.png' }); }
    await p.click('#ktGeraetUebernehmen').catch(()=>{}); await p.waitForTimeout(1200);
    const g2 = await p.evaluate(()=> !document.querySelector('.kt-geraet'));
    await anders(alt); const g3 = await p.evaluate(()=> !!document.querySelector('.kt-geraet'));
    await p.click('#ktGeraetUebernehmen').catch(()=>{}); await p.waitForTimeout(1200);
    const g4 = await p.evaluate(()=> !document.querySelector('.kt-geraet'));
    pr('Ein Gerät je Konto: anderes Gerät sieht oben „Auf einem anderen Gerät aktiv“ und übernimmt mit einem Tipp; das erste kann zurückholen', g1.da && g1.oben && /Auf dieses Gerät übernehmen/.test(g1.text) && g2 && g3 && g4, { g1, g2, g3, g4 });
  }  // Wunsch 16.12.2026: Testmodus-Hinweis mit × bis zum naechsten Start ausblenden; Abo-Zahlarten einzeln wie beim Aufladen
  {
    await p.evaluate(()=> ansichtKontoEcht()); await p.waitForTimeout(800);
    const vor = await p.evaluate(()=> !!document.querySelector('.kt-testmodus [data-hzu]'));
    if(vor){ if(B){ await p.evaluate(()=>{ const t = document.querySelector('.kt-testmodus'); t.scrollIntoView({ block: 'center' }); }); await p.screenshot({ path: B + '/kecht_testmodus_x.png' }); }
      await p.click('.kt-testmodus [data-hzu]'); await p.waitForTimeout(200); }
    const weg = await p.evaluate(()=> !document.querySelector('.kt-testmodus'));
    await p.evaluate(()=> ansichtKontoEcht()); await p.waitForTimeout(800);
    const bleibt = await p.evaluate(()=> !document.querySelector('.kt-testmodus'));
    pr('Testmodus-Hinweis: × blendet ihn aus, auch nach erneutem Öffnen von „Konto“ (bis zum Neustart)', vor && weg && bleibt, { vor, weg, bleibt });
    await p.evaluate(()=> ansichtKontoPro()); await p.waitForTimeout(500);
    const za = await p.evaluate(()=> [...document.querySelectorAll('[data-aboz]')].map((e)=> e.dataset.aboz + ':' + e.textContent.trim().slice(0, 40)));
    pr('Abo: Zahlarten einzeln (Karte, SEPA, PayPal …) wie beim Aufladen', za.length === 0 || (za.some((x)=> /^karte:Kredit- oder Debitkarte/.test(x)) && za.length >= 2), za);
    if(B && za.length){ await p.evaluate(()=>{ const t = document.querySelector('.kt-abo-zahlart'); t.scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(200); await p.screenshot({ path: B + '/kecht_abo_zahlarten.png' }); }
  }

  pr('keine Seitenfehler', !p.fehler.length && !p.csp.length, { f: p.fehler, csp: p.csp });
  await p.context().close();
};
