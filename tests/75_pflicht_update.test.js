// Wunsch 03.12.2026: Pflicht-Update. Steht in sw.js PFLICHT_AB über der Nummer der laufenden Version, sperrt die App,
// sobald das Update geladen ist (nur „Jetzt aktualisieren“, kein „Später“). Normale Updates bleiben ein Hinweis.
// Wer eine Pflicht-Version überspringt, muss trotzdem aktualisieren. Eigener kleiner Server wie in 10_update.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const WURZEL = path.resolve(__dirname, '..'), SEITE = 'Rechnungserfassung_Mobil.html';
const TYP = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' };
// eine "Veröffentlichung": Seite mit neuer Versionsnummer + CSP, sw.js mit neuem Cache-Namen, Pflicht-Angaben, Prüfsummen
function version(nr, pflichtAb, grund, ohneAntwort){
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pflicht-test-')), datei = path.join(tmp, SEITE);
  fs.writeFileSync(datei, fs.readFileSync(path.join(WURZEL, SEITE), 'utf8').replace(/const APP_VERSION = 'v\d+';/, "const APP_VERSION = 'v" + nr + "';"));
  execFileSync('python3', [path.join(WURZEL, 'werkzeuge', 'csp_aktualisieren.py'), datei, 'x'], { stdio: 'pipe' });
  const seite = fs.readFileSync(datei); fs.rmSync(tmp, { recursive: true, force: true });
  const ueber = new Map([[SEITE, seite]]);
  const inhalt = (k)=>{ const p = k === './' ? 'index.html' : k.slice(2); return ueber.has(p) ? ueber.get(p) : fs.readFileSync(path.join(WURZEL, p)); };
  let sw = fs.readFileSync(path.join(WURZEL, 'sw.js'), 'utf8').replace(/const CACHE_NAME = '[^']+';/, "const CACHE_NAME = 'pflicht-test-" + nr + "';")
    .replace(/const PFLICHT_AB = \d+;/, 'const PFLICHT_AB = ' + (pflichtAb || 0) + ';').replace(/const PFLICHT_GRUND = '[^']*';/, "const PFLICHT_GRUND = '" + (grund || '') + "';");
  if(ohneAntwort) sw = sw.replace(/\n\s*if\(event\.data === 'version\?'[^\n]*/, '');   // wie der Service Worker vor dieser Umstellung
  sw = sw.replace(/'(\.\/[^']*)'\s*:\s*'[^']*'/g, (_, k)=> "'" + k + "': '" + crypto.createHash('sha256').update(inhalt(k)).digest('base64') + "'");
  ueber.set('sw.js', Buffer.from(sw));
  return ueber;
}
module.exports = async ({ browser, pr })=>{
  let ueber = version(9101);
  const server = await new Promise((ok)=>{ const s = http.createServer((q, a)=>{
    let p = decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, ''); if(p === '' || p.endsWith('/')) p += 'index.html';
    const send = (d)=>{ a.writeHead(200, { 'Content-Type': TYP[path.extname(p).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' }); a.end(d); };
    if(ueber.has(p)) return send(ueber.get(p));
    const datei = path.join(WURZEL, path.normalize(p)); if(!datei.startsWith(WURZEL + path.sep)){ a.writeHead(403); return a.end(); }
    fs.readFile(datei, (f, d)=>{ if(f){ a.writeHead(404); return a.end(); } send(d); }); });
    s.listen(0, '127.0.0.1', ()=> ok(s)); });
  const basis = 'http://localhost:' + server.address().port + '/';
  const neuerKontext = async ()=>{ const c = await browser.newContext({ viewport: { width: 400, height: 850 } }); await c.route((url)=> !String(url).startsWith(basis), (r)=> r.abort()); return c; };
  let c = await neuerKontext(), p = await c.newPage(); const fehler = [];
  const beobachten = (seite)=> seite.on('pageerror', (e)=> fehler.push(String(e.message).slice(0, 160)));
  beobachten(p);
  const stand = ()=> p.evaluate(async ()=>{ const h = document.getElementById('updateHinweis'); return {
    seite: (document.documentElement.outerHTML.match(/const APP_VERSION = '(v\d+)'/) || [])[1] || null,
    wartet: !!((await navigator.serviceWorker.getRegistration()) || {}).waiting,
    hinweis: h ? h.textContent : null, pflicht: !!(h && h.getAttribute('data-pflicht')),
    spaeter: !!(h && h.querySelector('[aria-label="Später"]')) }; });
  const laden = async ()=>{ await p.goto(basis + SEITE).catch(()=> p.reload()); await p.waitForLoadState('load'); };
  const neueVersion = async (v)=>{ ueber = v; await p.evaluate(async ()=> (await navigator.serviceWorker.getRegistration()).update()).catch(()=>{}); };
  const hinweisDa = ()=> p.waitForSelector('#updateHinweis', { timeout: 60000 });
  const uebernehmen = async ()=>{ await Promise.all([p.waitForNavigation({ timeout: 60000 }), p.evaluate(()=> document.getElementById('updateJetzt').click())]); await p.waitForLoadState('load'); await p.waitForTimeout(800); };
  try{
    await laden(); await p.waitForFunction(()=> !!navigator.serviceWorker.controller, null, { timeout: 60000 });
    // ---- 1. normales Update: Hinweis wie bisher, mit „Später“ ----
    await neueVersion(version(9102)); await hinweisDa(); await p.waitForTimeout(300); let s = await stand();
    pr('normales Update: Hinweis „Update verfügbar“ mit „Später“, keine Sperre', /Update verfügbar/.test(s.hinweis || '') && !s.pflicht && s.spaeter, s);
    await uebernehmen(); s = await stand();
    pr('normales Update übernommen', s.seite === 'v9102' && !s.wartet, s);
    // ---- 2. Pflicht-Update: Sperre ohne „Später“, mit Grund; bleibt beim Wiederöffnen ----
    await neueVersion(version(9103, 9103, 'Neuer Orientierungswert ab 1.1.2027')); await hinweisDa(); await p.waitForTimeout(300); s = await stand();
    pr('Pflicht-Update: Sperre mit Grund, ohne „Später“', s.pflicht && !s.spaeter && /Wichtiges Update/.test(s.hinweis || '') && /Orientierungswert ab 1\.1\.2027/.test(s.hinweis || '') && s.seite === 'v9102', s);
    if(process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/pflicht_update.png' });
    const deckt = await p.evaluate(()=>{ const e = document.elementFromPoint(200, 60); return !!(e && e.closest('#updateHinweis')); });
    await p.evaluate(()=> document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(300); s = await stand();
    pr('Sperre deckt die ganze App ab und bleibt beim Wiederöffnen', deckt && s.pflicht, { deckt, s });
    await uebernehmen(); s = await stand();
    pr('„Jetzt aktualisieren“: Pflicht-Version aktiv, keine Sperre mehr', s.seite === 'v9103' && !s.wartet && s.hinweis === null, s);
    // ---- 3. normale Folgeversion (PFLICHT_AB bleibt 9103): wieder nur Hinweis ----
    await neueVersion(version(9104, 9103, 'Neuer Orientierungswert ab 1.1.2027')); await hinweisDa(); await p.waitForTimeout(300); s = await stand();
    pr('Folgeversion nach übernommener Pflicht: nur Hinweis', /Update verfügbar/.test(s.hinweis || '') && !s.pflicht, s);
    await uebernehmen();
    // ---- 4. Pflicht-Version übersprungen: die nächste normale Version verlangt sie trotzdem ----
    await neueVersion(version(9105, 9105, 'EBM-Katalog 1/2027')); await hinweisDa(); await p.waitForTimeout(300);
    s = await stand(); const vorher = s.pflicht;
    await p.evaluate(()=>{ const h = document.getElementById('updateHinweis'); if(h) h.remove(); });   // Sperre "verloren" (z. B. App geschlossen)
    await neueVersion(version(9106, 9105, 'EBM-Katalog 1/2027'));
    for(let i = 0; i < 120 && !(await p.evaluate(()=> !!document.getElementById('updateHinweis'))); i++) await p.waitForTimeout(500);
    await p.waitForTimeout(500); s = await stand();
    pr('übersprungene Pflicht-Version: nächste Version sperrt ebenfalls', vorher && s.pflicht && /EBM-Katalog 1\/2027/.test(s.hinweis || ''), s);
    await uebernehmen(); s = await stand();
    pr('danach Version 9106 aktiv', s.seite === 'v9106' && s.hinweis === null, s);
    // ---- 5. Umstieg vom bisherigen Service Worker (kennt die Frage nach der Version nicht) ----
    await c.close(); c = await neuerKontext(); p = await c.newPage(); beobachten(p);
    ueber = version(9110, 0, '', true); await laden(); await p.waitForFunction(()=> !!navigator.serviceWorker.controller, null, { timeout: 60000 });
    await p.reload(); await p.waitForLoadState('load');
    await neueVersion(version(9111)); await hinweisDa(); await p.waitForTimeout(2500); s = await stand();
    pr('Umstieg ohne Pflicht: normaler Hinweis (wie heute)', /Update verfügbar/.test(s.hinweis || '') && !s.pflicht, s);
    await c.close(); c = await neuerKontext(); p = await c.newPage(); beobachten(p);
    ueber = version(9120, 0, '', true); await laden(); await p.waitForFunction(()=> !!navigator.serviceWorker.controller, null, { timeout: 60000 });
    await p.reload(); await p.waitForLoadState('load');
    await neueVersion(version(9121, 9121, 'Neue Wegepauschalen')); await hinweisDa(); await p.waitForTimeout(2500); s = await stand();
    pr('Umstieg mit Pflicht: Sperre auch von der alten Version aus', s.pflicht && /Wegepauschalen/.test(s.hinweis || ''), s);
    await uebernehmen(); s = await stand();
    pr('Umstieg: Pflicht-Version übernommen', s.seite === 'v9121' && s.hinweis === null, s);
    pr('keine Skriptfehler', fehler.length === 0, fehler.slice(0, 3));
  } finally { await c.close().catch(()=>{}); server.close(); }
};
