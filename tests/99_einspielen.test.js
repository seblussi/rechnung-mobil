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
    if(/\/runs\/77\/jobs/.test(url)) return { ok: true, status: 200, headers: new Map(), json: async ()=> ({ jobs: [{ id: 5, name: 'einspielen', conclusion: 'success', steps: [{ name: 'Code einspielen', conclusion: 'success' }, { name: 'Läuft der neue Stand?', conclusion: 'failure' }] }] }) };
    if(/\/jobs\/5\/logs$/.test(url)) return { ok: true, status: 200, headers: new Map(), text: async ()=> '\uFEFF2026-12-22T23:23:10.2137602Z \x1b[36;1mHOST="$(az geheimer befehl)"\x1b[0m\n2026-12-22T23:23:10.2177426Z shell: /usr/bin/bash -e {0}\n2026-12-22T23:23:10.2177426Z env:\n2026-12-22T23:23:10.2177426Z   CLIENT: ***\n2026-12-22T23:23:11.8699002Z Code-Stand 886a002de78e laeuft. 11111111-2222-3333-4444-555555555555\n2026-12-22T23:23:12.1Z ##[error]Process completed' };
    if(/\/runs\/7[78]$/.test(url)) return { ok: true, status: 200, headers: new Map(), json: async ()=> ({ id: 77, path: '.github/workflows/' + (/77$/.test(url) ? 'weiterleitung.yml' : 'tests.yml'), display_title: 'Weiterleitung 886a002de78e', status: 'completed', conclusion: 'success', created_at: '2026-12-21T10:00:00Z', updated_at: '2026-12-21T10:03:00Z' }) };
    if(/\/runs\?/.test(url)) return { ok: true, status: 200, headers: new Map(), json: async ()=> ({ workflow_runs: [{ display_title: 'Weiterleitung abc', status: 'completed', conclusion: 'success', created_at: '2026-12-21T10:00:00Z', html_url: 'https://github.com/x/actions/runs/1', id: 77, updated_at: '2026-12-21T10:03:00Z' }] }) };
    return { ok: false, status: 404, headers: new Map(), json: async ()=> ({}) }; };
  const env0 = { ERLAUBTE_HERKUNFT: 'https://a.test', ZUGANGSCODES: 'def-456', STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'w', LXP_BENUTZER: 'x', LXP_APIKEY: 'y', KONTO_SPEICHER: 'x', STATISTIK_SCHLUESSEL: 'stat', GITHUB_TOKEN: 'github_pat_test' };
  const U = '11111111-2222-3333-4444-555555555555', env = Object.assign({}, env0, { EINSPIELEN_CLIENT: U, EINSPIELEN_TENANT: U, EINSPIELEN_ABO: U, EINSPIELEN_GRUPPE: 'rg', WEBSITE_SITE_NAME: 'lxp-x', EINRICHTUNG_STAND: '3' });
  const bau = (e, sp)=>{ const k = erstelleKern({ testgeldBriefe: true, env: e, fetch: holen, schlafen: async ()=>{}, speicher: sp }); return async (aktion, d)=>{ const r = await k.konto({ method: 'POST', params: { aktion }, headers: new Map(Object.entries({ origin: 'https://a.test', 'x-client-ip': '1.1.1.1' })), text: async ()=> JSON.stringify(d) }, { log: ()=>{} }); return Object.assign({ s: r.status }, JSON.parse(r.body || '{}')); }; };
  const sp = speicher(), ruf = bau(env, sp), S = { schluessel: 'stat' };
  pr('Einspielen/Bibliothek nur mit Statistik-Schlüssel', (await ruf('einspielen', { schluessel: 'falsch', los: true, stand: 'abcdefabcdef' })).s === 403 && !rufe.length);
  const a = await ruf('einspielen', S);
  pr('Stand abfragen: Skript-Stand, letzter Lauf, nichts fehlt', a.ok && a.skriptStand === 3 && !a.fehlt.length && a.lauf.ergebnis === 'success' && !rufe.some((r)=> r.m === 'POST'), a);
  const lg = await ruf('einspielen', { ...S, log: true });
  pr('Protokoll: Schritte und Ergebniszeilen, ohne Befehle und Kennungen; startet nichts', lg.ok && /✓ Code einspielen/.test(lg.log.text) && /✗ Läuft der neue Stand/.test(lg.log.text) && /23:23:11 Code-Stand 886a002de78e laeuft\. \*\*\*/.test(lg.log.text) && /ERROR: Process completed/.test(lg.log.text) && !/geheimer|shell:|CLIENT|11111111/.test(lg.log.text) && !rufe.some((r)=> r.m === 'POST'), lg);
  // 25.12.2026: Verlauf aus Skriptlaeufen und Laeufen per Knopf
  for(let i = 1; i <= 12; i++) await sp.anlegen({ partitionKey: 'skriptlog', rowKey: '202612' + String(i).padStart(2, '0') + '120000', zeit: '2026-12-' + String(i).padStart(2, '0') + 'T12:00:00Z', rc: i === 12 ? 2 : 0, stand: 'aaaaaaaaaa' + String(i).padStart(2, '0'), text: 'Lauf ' + i });
  await sp.anlegen({ partitionKey: 'skriptlog', rowKey: 'letzter', zeit: '2026-12-12T12:00:00Z', rc: 2, stand: 'aaaaaaaaaa12', text: 'Lauf 12' });
  const vl = await ruf('skriptlog', S);
  pr('Verlauf: Knopf und Skript zusammen, neueste zuerst, höchstens 10 Skriptläufe, „letzter“ nicht doppelt, ohne Texte', vl.ok && vl.log.text === 'Lauf 12' && vl.verlauf.length === 11 && vl.verlauf[0].id === 'g77' && vl.verlauf[0].art === 'knopf' && vl.verlauf[0].gut && vl.verlauf[1].gut === false && vl.verlauf[1].rc === 2 && vl.verlauf[2].gut && !/Lauf 1/.test(JSON.stringify(vl.verlauf)), vl);
  const tS = await ruf('skriptlog', { ...S, id: vl.verlauf[3].id }), tG = await ruf('skriptlog', { ...S, id: 'g77' }), tF = await ruf('skriptlog', { ...S, id: 'g78' }), tW = await ruf('skriptlog', { ...S, id: 'sgibtsnicht' });
  pr('Text je Lauf auf Abruf; fremde Abläufe und unbekannte Läufe abgelehnt', tS.log.text === 'Lauf 10' && /Code-Stand 886a002de78e/.test(tG.log.text) && !/geheimer|11111111/.test(tG.log.text) && tF.ok === false && !tF.log && tW.ok === false, { tS, tG, tF, tW });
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
    window.fetch = async (u, o)=>{ const m = /\/konto\/(\w+)$/.exec(u); if(!m) return new Response('{}'); const d = JSON.parse(o.body); if(d.log) return new Response(JSON.stringify(window._alt ? { ok: true, code: 'x' } : { ok: true, log: { zeit: '2026-12-22T23:23:14Z', status: 'completed', ergebnis: 'success', text: 'Weiterleitung 886a002de78e · erfolgreich\n✓ Code einspielen\n23:23:11 Code-Stand 886a002de78e laeuft.' } })); window._r.push([m[1], d]);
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
  // 25.12.2026: Karte „Letzte Läufe“ -- Verlauf, Log geht beim Einspielen auf, bleibt offen, am Ende deutliches Ergebnis; Neustart des Servers ist kein Fehler
  await p.evaluate(()=>{ window._aus = false; window._gut = true; window._lauf = 0; window._v = [{ id: 'g70', art: 'knopf', zeit: '2026-12-25T07:26:00Z', stand: 'a16d11041c59', status: 'completed', gut: true }, { id: 's20261225000012', art: 'skript', zeit: '2026-12-25T00:00:12Z', stand: '0b588dfa4679', status: 'completed', gut: true, rc: 0 }, { id: 's20261224', art: 'skript', zeit: '2026-12-24T18:00:00Z', stand: '0b588dfa4679', status: 'completed', gut: false, rc: 1 }, { id: 's20261223', art: 'skript', zeit: '2026-12-23T18:00:00Z', stand: '111111111111', status: 'completed', gut: true, rc: 0 }, { id: 's20261222', art: 'skript', zeit: '2026-12-22T18:00:00Z', stand: '222222222222', status: 'completed', gut: true, rc: 0 }];
    window._s = { ok: true, code: '000000000000', fehlt: [], skriptStand: 99, lauf: null }; window._altF = window.fetch; const st = window.setTimeout; window.setTimeout = (f, ms, ...r)=> st(f, ms >= 5000 && ms <= 15000 ? 250 : ms, ...r);
    window.fetch = async (u, o)=>{ const d = o && o.body ? JSON.parse(o.body) : {}; if(window._aus) return new Response('Service Unavailable', { status: 503 });
      if(/skriptlog$/.test(u)) return new Response(JSON.stringify(d.id ? { ok: true, log: { zeit: '', text: 'Text zu ' + d.id + '\n' + 'Zeile\n'.repeat(60) } } : { ok: true, log: null, verlauf: window._v }));
      if(/einspielen$/.test(u) && d.los){ window._v = [{ id: 'g71', art: 'knopf', zeit: new Date().toISOString(), stand: AZURE_CODE_STAND, status: 'in_progress', gut: false }].concat(window._v); return new Response(JSON.stringify({ ok: true, gestartet: true })); }
      return window._altF(u, o); };
    const o = document.getElementById('probeS'); o.querySelectorAll('.bs-server').forEach((x)=> x.remove()); return Promise.all([bsSkriptlogLaden(o, 'stat'), bsServerCodeLaden(o, 'stat')]); }); await p.waitForTimeout(300);
  const karte = ()=> p.evaluate(()=> document.querySelector('#probeS .bs-skriptlog').innerText), k1 = await karte();
  pr('Letzte Läufe: Verlauf mit Art, Zeit, Ergebnis; ältere auf Tippen', /per Knopf · a16d11041c59/.test(k1) && /Skript · 0b588dfa4679 · Fehler 1/.test(k1) && !/222222222222/.test(k1) && /1 ältere zeigen/.test(k1), k1);
  if(process.env.ZIEL) await p.locator('#probeS .bs-skriptlog').screenshot({ path: process.env.ZIEL + '/laeufe.png' });
  await p.click('#probeS .bs-lauf-mehr'); await p.click('#probeS [data-lauf="s20261224"]'); await p.waitForTimeout(200);
  await p.evaluate(()=>{ window.__kop = ''; navigator.clipboard.writeText = async (t)=>{ window.__kop = t; }; window.__exp = null; dateiAnbieten = async (b, n)=>{ window.__exp = { n, g: b.size }; }; document.querySelector('[data-lkopie]').click(); document.querySelector('[data-lexport]').click(); }); await p.waitForTimeout(200);
  const x1 = await p.evaluate(()=> ({ t: document.querySelector('#probeS .bs-skriptlog pre').textContent, kop: window.__kop, exp: window.__exp }));
  pr('Älteren Lauf öffnen, kopieren, exportieren', /Text zu s20261224/.test(x1.t) && x1.kop === x1.t && x1.exp.n === 'Skriptlauf_2026-12-24.txt' && /222222222222/.test(await karte()), x1);
  await p.click('#probeS [data-lauf="s20261224"]'); await p.click('#bsEinspielen'); await p.waitForTimeout(900);
  const k2 = await karte(); pr('Einspielen: Log geht von selbst auf und läuft mit', /läuft …/.test(k2) && /Text zu g71/.test(k2), k2.slice(0, 300)); if(process.env.ZIEL) await p.locator('#probeS .bs-skriptlog').screenshot({ path: process.env.ZIEL + '/laeufe_laeuft.png' });
  await p.evaluate(()=>{ window._aus = true; }); await p.waitForTimeout(800);
  const k3 = await karte(), s3 = await p.evaluate(()=> document.querySelector('#probeS .bs-server').innerText); pr('Server startet neu: Log bleibt offen, kein Hinweis auf das Skript', /Text zu g71/.test(k3) && /Server startet neu/.test(k3) && !/Skript einmal|braucht einmal/.test(s3), { k3: k3.slice(-120), s3 });
  await p.evaluate(()=>{ window._aus = false; window._s = { ok: true, code: AZURE_CODE_STAND, fehlt: [], skriptStand: 99, lauf: null }; Object.assign(window._v[0], { status: 'completed', gut: true, ende: new Date(Date.parse(window._v[0].zeit) + 185000).toISOString() }); }); await p.waitForTimeout(1200);
  const k4 = await karte(); pr('Am Ende groß „Erfolgreich“ mit Dauer, Log bleibt offen, Karte Server-Code aktuell', /Erfolgreich eingespielt/.test(k4) && /3 min 5 s/.test(k4) && /Text zu g71/.test(k4) && /✓ aktuell/.test(await p.evaluate(()=> document.querySelector('#probeS .bs-server').innerText)), k4.slice(0, 200)); if(process.env.ZIEL) await p.locator('#probeS .bs-skriptlog').screenshot({ path: process.env.ZIEL + '/laeufe_fertig.png' });
  await p.evaluate(async ()=>{ const o = document.getElementById('probeS'); window._v.shift(); o.dispatchEvent(new CustomEvent('lauf-neu', { detail: { stand: 'cccccccccccc' } })); window._v = [{ id: 'g72', art: 'knopf', zeit: new Date().toISOString(), stand: 'cccccccccccc', status: 'completed', gut: false }].concat(window._v); }); await p.waitForTimeout(700);
  pr('Fehlschlag wird deutlich gezeigt', /Fehlgeschlagen/.test(await karte()) && /bisherige Stand/.test(await karte()));
  // Server-Code von vor dem 25.12.2026: nur der jeweils letzte Lauf, ebenfalls mit Log
  await p.evaluate(()=>{ window.fetch = async (u, o)=>{ const d = JSON.parse(o.body); return new Response(JSON.stringify(/skriptlog$/.test(u) ? { ok: true, log: { zeit: '2026-12-25T00:00:12Z', rc: 0, stand: '0b588dfa4679', text: 'Skripttext' } } : d.log ? { ok: true, log: { text: 'Knopftext' } } : { ok: true, code: AZURE_CODE_STAND, fehlt: [], skriptStand: 99, lauf: { titel: 'Weiterleitung a16d11041c59', status: 'completed', ergebnis: 'success', zeit: '2026-12-25T07:26:00Z' } })); };
    const o = document.getElementById('probeS'); o.querySelector('.bs-skriptlog').remove(); return bsSkriptlogLaden(o, 'stat'); }); await p.click('#probeS [data-lauf="knopf"]'); await p.waitForTimeout(200);
  const k5 = await karte(); pr('Älterer Server-Code: beide letzten Läufe mit Log', /per Knopf · a16d11041c59/.test(k5) && /Skript · 0b588dfa4679/.test(k5) && /Knopftext/.test(k5), k5);
  await p.evaluate(()=>{ window.fetch = window._altF; });
  await p.evaluate(()=>{ window._s = { ok: true, code: AZURE_CODE_STAND, fehlt: ['skript'], skriptStand: 1, lauf: null }; document.querySelector('#probeS .bs-server').remove(); return bsServerCodeLaden(document.getElementById('probeS'), 'stat'); }); await p.waitForTimeout(200);
  const t2 = await p.evaluate(()=> document.querySelector('#probeS .bs-server').innerText);
  pr('Aktueller Stand, Skript fehlt noch: Zeile zum Kopieren statt Knopf', /✓ aktuell/.test(t2) && /einmal laufen lassen/.test(t2) && /Zeile kopieren/.test(t2) && await p.locator('#bsEinspielen').count() === 0, t2);
  await p.evaluate(()=> document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')));   // Einführungsfrage der Demo
  await p.evaluate(()=> document.querySelector('[data-bibupd] button').click()); await p.waitForTimeout(400); if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/bibupdate.png' });
  await p.evaluate(()=> [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> x.textContent.trim() === 'Vorbereiten').click()); await p.waitForTimeout(300);
  pr('Bibliotheks-Update startet erst nach Bestätigung', await p.evaluate(()=> window._r.some(([x, d])=> x === 'bibliothek' && d.los === true && d.paket === 'maplibre-gl')));
  await p.context().close();
};
