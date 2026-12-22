// Wunsch 20.12.2026: Server-Code per Knopf einspielen, Bibliotheks-Update vorbereiten (GitHub-Abläufe, hier nachgebildet)
const path = require('path');
const { erstelleKern } = require(path.join(__dirname, '..', 'azure', 'funktion', 'src', 'kern.js'));
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
function speicher(){
  const t = new Map(), k = (a, b)=> a + '|' + b;
  return { t, async anlegen(e){ if(t.has(k(e.partitionKey, e.rowKey))) return false; t.set(k(e.partitionKey, e.rowKey), { ...e }); return true; },
    async partition(pk){ return [...t.values()].filter((e)=> e.partitionKey === pk).map((e)=> ({ ...e })); }, async alle(){ return [...t.values()].map((e)=> ({ ...e })); },
    async aendern(e){ Object.assign(t.get(k(e.partitionKey, e.rowKey)), e); }, async loeschen(a, b){ t.delete(k(a, b)); }, async ersetzen(e){ t.set(k(e.partitionKey, e.rowKey), { ...e }); } };
}
module.exports = async ({ browser, basis, pr })=>{
  const rufe = []; let status = 204;
  const holen = async (url, o)=>{ rufe.push({ url, m: (o && o.method) || 'GET', d: o && o.body ? JSON.parse(o.body) : null, auth: o && o.headers && o.headers.Authorization });
    if(/\/dispatches$/.test(url)) return { ok: status < 300, status, headers: new Map(), json: async ()=> ({ message: 'x' }) };
    if(/\/runs\?/.test(url)) return { ok: true, status: 200, headers: new Map(), json: async ()=> ({ workflow_runs: [{ display_title: 'Weiterleitung abc', status: 'completed', conclusion: 'success', created_at: '2026-12-21T10:00:00Z', html_url: 'https://github.com/x/actions/runs/1' }] }) };
    return { ok: false, status: 404, headers: new Map(), json: async ()=> ({}) }; };
  const env0 = { ERLAUBTE_HERKUNFT: 'https://a.test', ZUGANGSCODES: 'def-456', STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'w', LXP_BENUTZER: 'x', LXP_APIKEY: 'y', KONTO_SPEICHER: 'x', STATISTIK_SCHLUESSEL: 'stat', GITHUB_TOKEN: 'github_pat_test' };
  const U = '11111111-2222-3333-4444-555555555555', env = Object.assign({}, env0, { EINSPIELEN_CLIENT: U, EINSPIELEN_TENANT: U, EINSPIELEN_ABO: U, EINSPIELEN_GRUPPE: 'rg', WEBSITE_SITE_NAME: 'lxp-x', EINRICHTUNG_STAND: '3' });
  const bau = (e, sp)=>{ const k = erstelleKern({ env: e, fetch: holen, schlafen: async ()=>{}, speicher: sp }); return async (aktion, d)=>{ const r = await k.konto({ method: 'POST', params: { aktion }, headers: new Map(Object.entries({ origin: 'https://a.test', 'x-client-ip': '1.1.1.1' })), text: async ()=> JSON.stringify(d) }, { log: ()=>{} }); return Object.assign({ s: r.status }, JSON.parse(r.body || '{}')); }; };
  const sp = speicher(), ruf = bau(env, sp), S = { schluessel: 'stat' };
  pr('Einspielen/Bibliothek nur mit Statistik-Schlüssel', (await ruf('einspielen', { schluessel: 'falsch', los: true, stand: 'abcdefabcdef' })).s === 403 && !rufe.length);
  const a = await ruf('einspielen', S);
  pr('Stand abfragen: Skript-Stand, letzter Lauf, nichts fehlt', a.ok && a.skriptStand === 3 && !a.fehlt.length && a.lauf.ergebnis === 'success' && !rufe.some((r)=> r.m === 'POST'), a);
  pr('Ohne gültigen Code-Stand startet nichts', (await ruf('einspielen', { ...S, los: true, stand: 'x' })).ok === false && !rufe.some((r)=> r.m === 'POST'));
  const b = await ruf('einspielen', { ...S, los: true, stand: 'abcdefabcdef' }), d = rufe.find((r)=> r.m === 'POST');
  pr('Start: nur der feste Ablauf im Alpha-Repo auf main, mit Code-Stand; steht im Sicherheitsprotokoll', b.gestartet && d.url === 'https://api.github.com/repos/seblussi/rechnung-mobil/actions/workflows/weiterleitung.yml/dispatches' && d.d.ref === 'main' && d.d.inputs.stand === 'abcdefabcdef' && d.d.inputs.app === 'lxp-x' && (await sp.partition('alarm')).some((x)=> /Einspielen des Server-Codes/.test(x.grund)), { b, d });
  pr('Antwort enthält weder Token noch Azure-Kennungen', !/github_pat|11111111/.test(JSON.stringify([a, b])));
  status = 403; const c = await ruf('einspielen', { ...S, los: true, stand: 'abcdefabcdef' });
  pr('Token ohne Recht: verständliche Meldung', c.ok === false && /Actions: Read and write/.test(c.message), c); status = 204;
  const oh = await bau(env0, speicher())('einspielen', { ...S, los: true, stand: 'abcdefabcdef' });
  pr('Ohne Skript-Einrichtung: Hinweis auf das Azure-Skript', oh.ok === false && /Azure-Skript/.test(oh.message), oh);
  rufe.length = 0; const f = await ruf('bibliothek', { ...S, los: true, paket: 'maplibre-gl' });
  pr('Bibliothek: beide Repos, Version „auto“', f.ok && rufe.filter((r)=> /bibliothek\.yml\/dispatches$/.test(r.url)).map((r)=> r.d.inputs.version).join() === 'auto,auto', rufe);
  rufe.length = 0; const g = await ruf('bibliothek', { ...S, los: true, paket: 'constructor' }), g2 = await ruf('bibliothek', { ...S, los: true, paket: 'left-pad' });
  pr('Unbekannte Pakete werden abgelehnt', g.ok === false && g2.ok === false && !rufe.length);
  let n = 0; for(let i = 0; i < 15; i++) if((await ruf('bibliothek', { ...S, los: true, paket: 'jszip' })).ok) n++;
  pr('Höchstens 12 Starts am Tag', n === 9, n);

  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 900 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); window._r = []; window._s = { ok: true, code: '000000000000', fehlt: [], skriptStand: 99, lauf: null };
    window.fetch = async (u, o)=>{ const m = /\/konto\/(\w+)$/.exec(u); if(!m) return new Response('{}'); const d = JSON.parse(o.body); window._r.push([m[1], d]);
      if(m[1] === 'bibliothek') return new Response(JSON.stringify(d.los ? { ok: true, ergebnis: [{ wo: 'Launch', ok: true }, { wo: 'Alpha', ok: true }], message: '' } : { ok: true, bereit: true, knopf: ['maplibre-gl'], laeufe: [{ wo: 'Alpha', titel: 'Bibliothek maplibre-gl auto', status: 'completed', ergebnis: 'success', zeit: '2026-12-21T10:00:00Z', url: 'https://github.com/x', zweige: 'https://github.com/y' }, { wo: 'Launch', titel: 'Bibliothek pdfjs-dist auto', status: 'completed', ergebnis: 'failure', zeit: '2026-12-20T10:00:00Z', url: 'https://github.com/x', zweige: '' }] }));
      if(d.los) window._s.lauf = { titel: 'x', status: 'in_progress', ergebnis: '', zeit: '2026-12-21T11:00:00Z', url: 'https://github.com/z' }; return new Response(JSON.stringify(d.los ? { ok: true, gestartet: true } : window._s)); };
    const o = document.createElement('div'); o.id = 'probeS'; o.style.cssText = 'position:fixed;inset:0;overflow:auto;background:var(--hintergrund,#fff);z-index:99;padding:16px;'; document.body.appendChild(o);
    o.innerHTML = bsWartungHtml({ zeit: new Date().toISOString(), zeilen: [], bib: [{ npm: 'maplibre-gl', name: 'MapLibre GL JS', version: '6.20.0', neu: '6.23.1', alt: true, ids: [] }, { npm: 'pdf-lib', name: 'pdf-lib', version: '1.17.1', neu: '1.17.1', alt: false, ids: [] }, { npm: 'xlsx', name: 'SheetJS xlsx', version: '0.20.3', neu: '0.20.4', alt: true, ids: [] }] });
    bsBibKnoepfe(o, 'stat'); return bsServerCodeLaden(o, 'stat'); });
  await p.waitForTimeout(400); if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/einspielen.png' });
  const t = await p.evaluate(()=> document.getElementById('probeS').innerText);
  pr('Wartung: neuer Stand mit Knopf, Bibliothek mit Knopf und Freigabe-Link', /neuer Stand verfügbar/.test(t) && await p.locator('#bsEinspielen').count() === 1 && await p.locator('[data-bibupd] button').count() === 1 && /nur von Hand/.test(t) && /Zur Freigabe bei GitHub/.test(t) && /Grund ansehen/.test(t), t.slice(0, 500));
  for(const b of [360, 412]){ await p.setViewportSize({ width: b, height: 900 }); await p.waitForTimeout(150); const z = await p.evaluate(()=>{ const k = [...document.querySelectorAll('#probeS .bs-server .bs-drei > *')], r = k.map(x=> x.getBoundingClientRect()), c = document.querySelector('#probeS .bs-server').getBoundingClientRect(); return { n: k.length, eine: r.every(x=> Math.abs(x.top - r[0].top) < 2 && x.height < 45), drin: r[r.length - 1].right <= c.right, ganz: k.every(x=> x.scrollWidth <= x.clientWidth + 1) }; });
    pr('Server-Code: drei Knöpfe in einer Zeile (' + b + ' px)', z.n === 3 && z.eine && z.drin && z.ganz, z); if(process.env.ZIEL) await p.locator('#probeS .bs-server').screenshot({ path: process.env.ZIEL + '/server_' + b + '.png' }); }
  await p.evaluate(()=> document.querySelector('#bsEinspielen').click()); await p.waitForTimeout(300);
  pr('Knopf startet mit dem Stand, den diese App erwartet', await p.evaluate(()=> window._r.some(([x, d])=> x === 'einspielen' && d.los === true && d.stand === AZURE_CODE_STAND)));
  await p.evaluate(()=>{ window._s = { ok: true, code: AZURE_CODE_STAND, fehlt: ['skript'], skriptStand: 1, lauf: null }; document.querySelector('#probeS .bs-server').remove(); return bsServerCodeLaden(document.getElementById('probeS'), 'stat'); }); await p.waitForTimeout(200);
  const t2 = await p.evaluate(()=> document.querySelector('#probeS .bs-server').innerText);
  pr('Aktueller Stand, Skript fehlt noch: Zeile zum Kopieren statt Knopf', /✓ aktuell/.test(t2) && /einmal laufen lassen/.test(t2) && /Zeile kopieren/.test(t2) && await p.locator('#bsEinspielen').count() === 0, t2);
  await p.evaluate(()=> document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')));   // Einführungsfrage der Demo
  await p.evaluate(()=> document.querySelector('[data-bibupd] button').click()); await p.waitForTimeout(400); if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/bibupdate.png' });
  await p.evaluate(()=> [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> x.textContent.trim() === 'Vorbereiten').click()); await p.waitForTimeout(300);
  pr('Bibliotheks-Update startet erst nach Bestätigung', await p.evaluate(()=> window._r.some(([x, d])=> x === 'bibliothek' && d.los === true && d.paket === 'maplibre-gl')));
  await p.context().close();
};
