// Wunsch 20.12.2026: Restguthaben und Abo-Rest erstatten (Weiterleitung, ohne echtes Geld: Stripe/PayPal nachgebildet)
const path = require('path'), crypto = require('crypto');
const { erstelleKern } = require(path.join(__dirname, '..', 'azure', 'funktion', 'src', 'kern.js'));
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
function speicher(){
  const t = new Map(), k = (a, b)=> a + '|' + b;
  return { t, async anlegen(e){ if(t.has(k(e.partitionKey, e.rowKey))) return false; t.set(k(e.partitionKey, e.rowKey), { ...e }); return true; },
    async partition(pk){ return [...t.values()].filter((e)=> e.partitionKey === pk).map((e)=> ({ ...e })); }, async alle(){ return [...t.values()].map((e)=> ({ ...e })); },
    async aendern(e){ const a = t.get(k(e.partitionKey, e.rowKey)); if(!a) throw Object.assign(new Error('404'), { statusCode: 404 }); Object.assign(a, e); },
    async loeschen(a, b){ t.delete(k(a, b)); }, async ersetzen(e){ t.set(k(e.partitionKey, e.rowKey), { ...e }); } };
}
module.exports = async ({ browser, basis, pr })=>{
  let zeit = Date.parse('2026-12-21T12:00:00Z'); const TAG = 864e5;
  const sha = (x)=> crypto.createHash('sha256').update(x).digest('hex'), T = (c)=> c.repeat(43), KID = (t)=> sha('konto|' + t);
  const stripe = { pis: [], refunds: [], abos: [], rechnungen: {}, geloescht: [], idem: new Set() }, pp = { refunds: [], tresorWeg: [], caps: {} };
  const ant = (st, j)=> ({ ok: st < 300, status: st, headers: new Map(), json: async ()=> j });
  const holen = async (url, opt)=>{
    let m; const f = new URLSearchParams((opt && opt.body) || '');
    if(/payment_intents\/search\?/.test(url)){ const q = decodeURIComponent(url), kid = (/metadata\['konto'\]:'([0-9a-f]{64})'/.exec(q) || [])[1]; return ant(200, { data: stripe.pis.filter((p)=> p.metadata.konto === kid), has_more: false }); }
    if(/\/v1\/refunds$/.test(url)){
      if(stripe.idem.has(opt.headers['Idempotency-Key'])) return ant(200, { id: 're_alt' });
      stripe.idem.add(opt.headers['Idempotency-Key']);
      const c = stripe.pis.map((p)=> p.latest_charge).concat(Object.values(stripe.rechnungen).map((r)=> r.payment_intent.latest_charge)).find((x)=> x.id === f.get('charge')), b = +f.get('amount');
      if(!c || b > c.amount - c.amount_refunded) return ant(400, { error: { message: 'zu viel' } });
      c.amount_refunded += b; stripe.refunds.push({ charge: c.id, betrag: b }); return ant(200, { id: 're_' + stripe.refunds.length }); }
    if((m = /\/v1\/invoices\?subscription=([^&]+)/.exec(url))) return ant(200, { data: stripe.rechnungen[m[1]] ? [stripe.rechnungen[m[1]]] : [] });
    if((m = /\/v1\/subscriptions\/([A-Za-z0-9_]+)$/.exec(url))){ if(opt.method === 'DELETE') stripe.geloescht.push(m[1]); else stripe.abos.push({ id: m[1], ende: f.get('cancel_at_period_end') }); return ant(200, { id: m[1] }); }
    if(/oauth2\/token$/.test(url)) return ant(200, { access_token: 'x', expires_in: 3000 });
    if((m = /captures\/([A-Z0-9]+)\/refund$/.exec(url))){ const b = JSON.parse(opt.body); pp.refunds.push({ cap: m[1], betrag: b.amount.value }); return ant(201, { id: 'RF' + pp.refunds.length, status: 'COMPLETED' }); }
    if((m = /captures\/([A-Z0-9]+)$/.exec(url))) return ant(200, { id: m[1], status: 'COMPLETED' });
    if((m = /payment-tokens\/([A-Z0-9]+)$/.exec(url))){ pp.tresorWeg.push(m[1]); return ant(204, null); }
    return ant(404, {});
  };
  const sp = speicher(), env = { ERLAUBTE_HERKUNFT: 'https://a.test', ZUGANGSCODES: 'def-456,a02-aaaa-bbbb', STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'whsec_test', PAYPAL_CLIENT_ID: 'i', PAYPAL_GEHEIM: 'g', KONTO_SPEICHER: 'x', LXP_BENUTZER: 'lx', LXP_APIKEY: 'ly', STATISTIK_SCHLUESSEL: 'stat', PREIS_BRIEF_CENT: '150', BONUS_BRIEFE: '0' };
  const k = erstelleKern({ testgeldBriefe: true, env, fetch: holen, schlafen: async ()=>{}, speicher: sp, jetzt: ()=> zeit }), ctx = { log: ()=>{} };
  const ruf = async (aktion, d, kopf)=>{ const r = await k.konto({ method: 'POST', params: { aktion }, headers: new Map(Object.entries({ origin: 'https://a.test', 'x-client-ip': '1.1.1.1' })), text: async ()=> JSON.stringify(d) }, ctx); return Object.assign({ s: r.status }, JSON.parse(r.body || '{}')); };
  const erst = (t, d)=> ruf('erstatten', Object.assign({ schluessel: 'stat', kennung: KID(t).slice(0, 12) }, d || {}));
  const webhook = async (type, o)=>{ const ts = Math.floor(zeit / 1000), roh = JSON.stringify({ id: 'e' + Math.random(), type, data: { object: o } }); return k.stripeWebhook({ method: 'POST', headers: new Map(Object.entries({ 'stripe-signature': 't=' + ts + ',v1=' + crypto.createHmac('sha256', 'whsec_test').update(ts + '.' + roh).digest('hex') })), text: async ()=> roh }, ctx); };
  const buch = (t, rk, art, betrag, tage, mehr)=> sp.anlegen(Object.assign({ partitionKey: KID(t), rowKey: rk, art, betrag, zeit: new Date(zeit - tage * TAG).toISOString(), seiten: 0, ref: '', status: 'ok', test: false }, mehr || {}));
  const pi = (t, n, betrag, tage, typ)=> stripe.pis.push({ id: 'pi_' + n, metadata: { konto: KID(t) }, created: (zeit - tage * TAG) / 1000, latest_charge: { id: 'ch_' + n, amount: betrag, amount_refunded: 0, created: (zeit - tage * TAG) / 1000, livemode: true, disputed: false, payment_method_details: { type: typ || 'card' } } });
  const stand = async (t)=> (await ruf('stand', { _zugang: 'def-456', token: t })).guthaben;

  // 1) zwei Kartenzahlungen, Rest 21,50 € -> neueste zuerst
  const A = T('A'); await buch(A, 'a-1', 'aufladung', 2500, 40); await buch(A, 'a-2', 'aufladung', 1500, 5); await buch(A, 'b-1', 'brief', -1850, 3); pi(A, 1, 2500, 40); pi(A, 2, 1500, 5);
  pr('Ohne Statistik-Schlüssel keine Erstattung (403)', (await ruf('erstatten', { schluessel: 'falsch', kennung: KID(A).slice(0, 12), los: true })).s === 403 && !stripe.refunds.length);
  const v = await erst(A);
  pr('Vorschau: 21,50 € auf zwei Zahlungen verteilt, es fließt noch nichts', v.vorschau && v.guthaben === 2150 && v.zahlungen.map((z)=> z.betrag).join() === '1500,650' && !stripe.refunds.length, v);
  const e = await erst(A, { los: true });
  pr('Erstattung: neueste Zahlung ganz, ältere anteilig; Guthaben danach 0', e.ok && e.erstattet === 2150 && !e.fehler.length && JSON.stringify(stripe.refunds) === JSON.stringify([{ charge: 'ch_2', betrag: 1500 }, { charge: 'ch_1', betrag: 650 }]) && await stand(A) === 0, { e, r: stripe.refunds, st: await stand(A) });
  // Stripe meldet dieselbe Erstattung per Webhook -> darf nicht noch einmal abziehen
  stripe.pis.forEach((p)=>{}); const holen0 = stripe.pis[1];
  await webhook('charge.refunded', { id: 'ch_2', payment_intent: 'pi_2', amount: 1500, amount_refunded: 1500, livemode: true });
  pr('Webhook zur selben Erstattung zieht nichts doppelt ab', await stand(A) === 0, await stand(A));
  const e2 = await erst(A, { los: true });
  pr('Zweiter Klick: nichts mehr zu erstatten', e2.ok && e2.erstattet === 0 && stripe.refunds.length === 2, e2);
  pr('Erstattung steht im Sicherheitsprotokoll', (await sp.partition('alarm')).some((x)=> /Erstattung an Konto .*21,50 €/.test(x.grund)), (await sp.partition('alarm')).map((x)=> x.grund));
  // 2) SEPA jünger als 8 Wochen wartet, PayPal geht über die gemerkte Zahlungsnummer
  const B = T('B'); await buch(B, 'a-3', 'aufladung', 2000, 10, { sepa: true }); pi(B, 3, 2000, 10, 'sepa_debit'); await buch(B, 'p-4', 'aufladung', 1000, 20, { pp: 'CAP4' });
  const vb = await erst(B);
  pr('SEPA unter 8 Wochen: nicht dabei, mit Datum; PayPal schon', vb.guthaben === 3000 && vb.offen === 2000 && vb.zahlungen.some((z)=> /SEPA erst ab/.test(z.grund)) && vb.zahlungen.some((z)=> z.weg === 'PayPal' && z.betrag === 1000), vb);
  const eb = await erst(B, { los: true });
  pr('PayPal-Erstattung 10,00 €, Guthaben 20,00 € bleibt', eb.erstattet === 1000 && pp.refunds.length === 1 && pp.refunds[0].cap === 'CAP4' && pp.refunds[0].betrag === '10.00' && await stand(B) === 2000, { eb, p: pp.refunds });
  zeit += 50 * TAG;
  pr('Nach 8 Wochen lässt sich die SEPA-Zahlung erstatten', (await erst(B, { los: true })).erstattet === 2000 && await stand(B) === 0);
  // 3) Pro-Abo anteilig: Jahresabo 50 €, halbe Zeit um
  const C = T('C'); await buch(C, 'k-erst', 'kontakt', 0, 200);
  await sp.anlegen({ partitionKey: 'pro', rowKey: KID(C), art: 'pro', aboSub: 'sub_c', aboTakt: 'jahr', aboStatus: 'active', aboBis: new Date(zeit + 100 * TAG).toISOString(), vorgabe: '', testStart: '' });
  stripe.rechnungen.sub_c = { amount_paid: 5000, lines: { data: [{ period: { start: (zeit - 100 * TAG) / 1000, end: (zeit + 100 * TAG) / 1000 } }] }, payment_intent: { latest_charge: { id: 'ch_abo', amount: 5000, amount_refunded: 0 } } };
  const vc = await erst(C);
  pr('Abo-Rest: halbe Laufzeit = 25,00 €', vc.abo && vc.abo.betrag === 2500, vc);
  const ec = await erst(C, { los: true, abo: true }), pc = (await sp.partition('pro')).find((x)=> x.rowKey === KID(C));
  pr('Abo beendet und 25,00 € erstattet, Konto ist Basis', ec.abo === 2500 && stripe.geloescht.includes('sub_c') && pc.aboStatus === 'canceled' && stripe.refunds.some((x)=> x.charge === 'ch_abo' && x.betrag === 2500) && (await ruf('stand', { _zugang: 'def-456', token: C })).pro.stufe !== 'pro', { ec, pc });
  // 4) gesperrtes Konto bzw. entzogener Code: Abo verlängert sich nicht mehr
  const D = T('D'); await buch(D, 'k-erst', 'kontakt', 0, 20);
  await sp.anlegen({ partitionKey: 'pro', rowKey: KID(D), art: 'pro', aboSub: 'sub_d', aboTakt: 'monat', aboStatus: 'active', aboBis: new Date(zeit + 10 * TAG).toISOString(), vorgabe: '', testStart: '' });
  await ruf('sperren', { schluessel: 'stat', kennung: KID(D).slice(0, 12) });
  pr('Sperre kündigt das Abo zum Laufzeitende (keine weitere Abbuchung)', stripe.abos.some((a)=> a.id === 'sub_d' && a.ende === 'true') && (await sp.partition('pro')).find((x)=> x.rowKey === KID(D)).aboKuendigt === true, stripe.abos);
  const E = T('E'), psE = sha('code|a02-aaaa-bbbb').slice(0, 8); await buch(E, 'k-erst', 'kontakt', 0, 20);
  await sp.anlegen({ partitionKey: 'kontocode', rowKey: KID(E), ref: psE, zeit: '' });
  await sp.anlegen({ partitionKey: 'pro', rowKey: KID(E), art: 'pro', aboSub: 'sub_e', aboTakt: 'monat', aboStatus: 'active', aboBis: new Date(zeit + 10 * TAG).toISOString(), vorgabe: '', testStart: '' });
  await ruf('code-entziehen', { schluessel: 'stat', ps: psE });
  pr('Entzogener Code kündigt das Abo ebenfalls', stripe.abos.some((a)=> a.id === 'sub_e' && a.ende === 'true'), stripe.abos);

  // 5) Oberfläche: Knopf in der Konsole, Vorschau, Bestätigung
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 860 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); window._erst = [];
    window.fetch = async (u, o)=>{ const d = JSON.parse(o.body); if(!d.kennung) return new Response('{}', { status: 200 }); window._erst.push(d); return new Response(JSON.stringify(d.los ? { ok: true, erstattet: 2150, abo: 0, offen: 0, fehler: [] } : { ok: true, vorschau: true, guthaben: 2150, offen: 0, hinweise: [], zahlungen: [{ weg: 'Karte', zeit: '2026-12-16T10:00:00Z', betrag: 1500, grund: '' }, { weg: 'Karte', zeit: '2026-11-11T10:00:00Z', betrag: 650, grund: '' }, { weg: 'SEPA-Lastschrift', zeit: '2026-12-01T10:00:00Z', betrag: 0, grund: 'SEPA erst ab 27.1.2027 (Rücklastschrift möglich)' }], abo: { takt: 'jahr', art: 'stripe', bis: '2027-06-01T00:00:00Z', betrag: 2210 } }), { status: 200 }); }; });
  p.evaluate(()=> bsErstattenDialog('abcdef012345', 'stat')).catch(()=>{}); await p.waitForTimeout(700);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/erstatten.png' });
  const t1 = await p.evaluate(()=> (document.querySelector('.beta-overlay.aktiv') || document.body).textContent);
  pr('Konsole: Vorschau nennt Beträge, Wege und den Abo-Rest', /21,50/.test(t1) && /15,00/.test(t1) && /SEPA erst ab/.test(t1) && /22,10/.test(t1), t1.slice(0, 400));
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /erstatten$/.test(x.textContent.trim())); b.click(); }); await p.waitForTimeout(600);
  const g = await p.evaluate(()=> window._erst);
  pr('Konsole: erst nach Bestätigung wird erstattet, Abo nur mit Haken', g.length === 2 && !g[0].los && g[1].los === true && g[1].abo === false && g[1].kennung === 'abcdef012345', g);
  await p.context().close();
};
