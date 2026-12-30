// Wunsch 20.12.2026: monatliche Sicherheitskontrolle (Checkliste in Wartung, Erinnerung nach 30, rot nach 45 Tagen)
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
  let zeit = Date.parse('2026-12-21T12:00:00Z'); const TAG = 864e5, sp = speicher();
  const env = { ERLAUBTE_HERKUNFT: 'https://a.test', ZUGANGSCODES: 'def-456', STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'w', LXP_BENUTZER: 'x', LXP_APIKEY: 'y', KONTO_SPEICHER: 'x', STATISTIK_SCHLUESSEL: 'stat' };
  const k = erstelleKern({ testgeldBriefe: true, env, fetch: async ()=> ({ ok: false, status: 404, headers: new Map(), json: async ()=> ({}) }), schlafen: async ()=>{}, speicher: sp, jetzt: ()=> zeit }), ctx = { log: ()=>{} };
  const ruf = async (d)=>{ const r = await k.konto({ method: 'POST', params: { aktion: 'kontrolle' }, headers: new Map(Object.entries({ origin: 'https://a.test', 'x-client-ip': '1.1.1.1' })), text: async ()=> JSON.stringify(d) }, ctx); return Object.assign({ s: r.status }, JSON.parse(r.body || '{}')); };
  pr('Kontrolle nur mit Statistik-Schlüssel', (await ruf({ schluessel: 'falsch' })).s === 403);
  let x = await ruf({ schluessel: 'stat' });
  pr('Vor der ersten Runde: fällig (gelb), neun Punkte', x.faellig && x.stufe === 'gelb' && x.punkte.length === 9 && x.tage === null, x);
  for(const p of x.punkte.slice(0, 8)) await ruf({ schluessel: 'stat', punkt: p.id, an: true });
  x = await ruf({ schluessel: 'stat' });
  pr('Acht von neun erledigt: neuer Zeitraum beginnt noch nicht', x.offen === 1 && !x.letzte && x.punkte.filter((p)=> p.erledigt).length === 8, x);
  x = await ruf({ schluessel: 'stat', punkt: x.punkte[8].id, an: true });
  pr('Alle erledigt: Datum gemerkt, Haken geleert, Nachweis angelegt', x.stufe === 'ok' && !x.faellig && x.offen === 9 && x.verlauf.length === 1, x);
  pr('Unbekannter Punkt wird abgelehnt', (await ruf({ schluessel: 'stat', punkt: 'boese', an: true })).ok === false);
  zeit += 29 * TAG; const e29 = await k.kontrolleErinnern(); zeit += 1 * TAG;
  const e30 = await k.kontrolleErinnern(), e30b = await k.kontrolleErinnern(); x = await ruf({ schluessel: 'stat' }); const s30 = x.stufe;
  zeit += 15 * TAG; const e45 = await k.kontrolleErinnern(); x = await ruf({ schluessel: 'stat' });
  pr('Erinnerung am 30. Tag einmal, am 45. noch einmal; Farbe gelb, dann rot', e29 === false && e30 === true && e30b === false && e45 === true && s30 === 'gelb' && x.stufe === 'rot', { e29, e30, e30b, e45, s30, st: x.stufe });

  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 1000 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate((roh)=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); window._k = []; const st = JSON.parse(roh);
    window.fetch = async (u, o)=>{ if(!/\/konto\/kontrolle$/.test(u)) return new Response('{}'); const d = JSON.parse(o.body); window._k.push(d); if(d.punkt){ st.punkte.find((q)=> q.id === d.punkt).erledigt = d.an ? '2027-02-04T12:00:00Z' : ''; st.offen = st.punkte.filter((q)=> !q.erledigt).length; st.begonnen = st.offen < st.gesamt; } return new Response(JSON.stringify(st), { status: 200 }); };
    const o = document.createElement('div'); o.id = 'probeK'; o.style.cssText = 'position:fixed;inset:0;overflow:auto;background:var(--hintergrund,#fff);z-index:99999;padding:16px;'; document.body.appendChild(o); return bsKontrolleLaden(o, 'stat'); }, JSON.stringify(x));
  await p.waitForTimeout(300); await p.locator('#probeK [data-kontr]').nth(1).click(); await p.waitForTimeout(400);
  const t = await p.evaluate(()=> document.getElementById('probeK').innerText);
  pr('Wartung zeigt Checkliste, Haken geht an die Weiterleitung', /überfällig/.test(t) && /1 von 9 erledigt/.test(t) && await p.evaluate(()=> window._k.some((d)=> d.punkt === 'github-schluessel' && d.an === true)), t.slice(0, 400));
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/kontrolle.png' });
  await p.context().close();
};
