// Wunsch 03.12.2026: Stichtag. War die App seit Beginn des laufenden Quartals nicht mit dem Server in Kontakt (Update-Abfrage),
// kommt 7 Tage lang ein Hinweis, danach sind NEUE Rechnungen gesperrt, bis die App einmal online war. Bestehende Rechnungen
// und Entwürfe bleiben offen, während eines laufenden Dienstes wird nie gesperrt.
const { geraet, oeffnen, appLaeuft, SEITE } = require('./hilfe');
const T = (s)=> new Date(s).getTime();
module.exports = async ({ browser, basis, pr })=>{
  // ---- Teil 1: in der App (Demo, ohne Service Worker) ----
  const p = await geraet(browser, basis, { demo: true });
  await p.clock.setFixedTime(new Date('2027-01-10T10:00:00'));
  await p.addInitScript((alt)=>{ try{ if(!sessionStorage.getItem('stichtag_gesetzt')){ localStorage.setItem('app_serverkontakt', String(alt)); sessionStorage.setItem('stichtag_gesetzt', '1'); } }catch(_){} }, T('2026-12-20T09:00:00'));
  await oeffnen(p, basis); await appLaeuft(p);
  let r = await p.evaluate(async ()=>{
    const w = (ms)=> new Promise(r=> setTimeout(r, ms));
    LS.set('seitenhilfe', false);
    const demoDienst = designDienstInfo().modus;   // die Demo legt einen Dienst an -- für die Sperre: kein Dienst
    const orig = designDienstInfo; window.designDienstInfo = ()=> ({ modus: 'leer' });
    const stufe = window.appStichtagStufe();
    ansichtStart(); await w(300);
    ansichtGkv(); await w(500);
    const gkvGesperrt = !!document.getElementById('stichtagSperre') && !document.getElementById('gkvName');
    const text = (document.getElementById('stichtagSperre') || {}).textContent || '';
    document.getElementById('stichtagZurueck').click(); await w(200);
    const zu = !document.getElementById('stichtagSperre');
    ansichtMaske('ls'); await w(500);
    const lsGesperrt = !!document.getElementById('stichtagSperre');
    document.getElementById('stichtagPruefen').click(); await w(800);
    const meldung = (document.getElementById('stichtagMeldung') || {}).textContent || '';
    document.getElementById('stichtagZurueck').click(); await w(200);
    // laufender Dienst: nie sperren
    window.designDienstInfo = ()=> ({ modus: 'laufend' });
    ansichtGkv(); await w(600);
    const imDienst = !document.getElementById('stichtagSperre') && !!document.getElementById('gkvName');
    window.designDienstInfo = orig; ansichtStart(); await w(300);
    return { stufe, gkvGesperrt, zu, lsGesperrt, meldung, imDienst, text, demoDienst };
  });
  pr('10.01.2027, letzter Kontakt 20.12.2026: Stufe „sperre“', r.stufe === 'sperre', r);
  pr('neuer GKV-Patient und neue Leichenschau: Sperre „Bitte einmal online gehen“ statt Maske', r.gkvGesperrt && r.lsGesperrt && /Bitte einmal online gehen/.test(r.text) && /01\.01\.2027/.test(r.text) && /ansehen und exportieren/.test(r.text), r);
  pr('„Zurück“ schließt die Sperre; „Jetzt prüfen“ ohne Server: Meldung, Sperre bleibt', r.zu && r.meldung.length > 0, r);
  pr('während eines laufenden Dienstes wird nie gesperrt', r.imDienst, r);
  await p.clock.setFixedTime(new Date('2027-01-03T10:00:00'));
  r = await p.evaluate(async ()=>{
    const w = (ms)=> new Promise(r=> setTimeout(r, ms));
    const stufe = window.appStichtagStufe();
    ansichtGkv(); await w(600);
    const offen = !document.getElementById('stichtagSperre') && !!document.getElementById('gkvName');
    ansichtStart(); await w(300);
    return { stufe, offen };
  });
  pr('03.01.2027 (innerhalb von 7 Tagen): nur Hinweis-Stufe, neue Rechnung geht', r.stufe === 'hinweis' && r.offen, r);
  await p.clock.setFixedTime(new Date('2026-12-28T10:00:00'));
  r = await p.evaluate(()=> window.appStichtagStufe());
  pr('Kontakt im laufenden Quartal: alles frei', r === 'ok', r);
  pr('Teil 1: keine Skriptfehler', p.fehler.length === 0, p.fehler.slice(0, 3));
  await p.context().close();

  // ---- Teil 2: mit Service Worker -- Kontakt wird über die Update-Abfrage gemerkt ----
  // eigener kleiner Server, der sich "abschalten" lässt (offline): die Update-Abfrage des Service Workers geht an
  // der Offline-Nachbildung des Browsers vorbei, darum wird hier der Server selbst unerreichbar gemacht
  const http = require('http'), fs = require('fs'), path = require('path'), W = path.resolve(__dirname, '..');
  const TYP = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.woff': 'font/woff' };
  let weg = false;
  const server = await new Promise((ok)=>{ const sv = http.createServer((a, b)=>{
    if(weg){ a.socket.destroy(); return; }
    let rel = decodeURIComponent(a.url.split('?')[0]).replace(/^\/+/, ''); if(rel === '' || rel.endsWith('/')) rel += 'index.html';
    const datei = path.join(W, path.normalize(rel)); if(!datei.startsWith(W + path.sep)){ b.writeHead(403); return b.end(); }
    fs.readFile(datei, (f, d)=>{ if(f){ b.writeHead(404); return b.end(); } b.writeHead(200, { 'Content-Type': TYP[path.extname(datei).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' }); b.end(d); }); });
    sv.listen(0, '127.0.0.1', ()=> ok(sv)); });
  const offline = async (an)=>{ weg = an; await c.setOffline(an); };
  basis = 'http://localhost:' + server.address().port + '/';
  const c = await browser.newContext({ viewport: { width: 400, height: 850 } });
  await c.route((url)=> !String(url).startsWith(basis), (x)=> x.abort());
  const q = await c.newPage(); const fehler = []; q.on('pageerror', (e)=> fehler.push(String(e.message).slice(0, 160)));
  await q.clock.setFixedTime(new Date('2027-01-03T10:00:00'));
  await q.goto(basis + SEITE); await q.waitForFunction(()=> !!navigator.serviceWorker.controller, null, { timeout: 60000 });
  await q.waitForTimeout(800);
  const erst = await q.evaluate(()=> ({ k: Number(localStorage.getItem('app_serverkontakt')), stufe: window.appStichtagStufe() }));
  pr('erster Start: Kontakt gemerkt, Stufe „ok“', erst.k > 0 && erst.stufe === 'ok', erst);
  await q.evaluate((alt)=> localStorage.setItem('app_serverkontakt', String(alt)), T('2026-12-20T09:00:00'));
  await offline(true); await q.reload(); await q.waitForLoadState('load');
  await q.waitForSelector('#updateHinweis', { timeout: 30000 }).catch(()=>{}); await q.waitForTimeout(500);
  let s = await q.evaluate(()=> ({ hinweis: (document.getElementById('updateHinweis') || {}).textContent || '', stufe: window.appStichtagStufe() }));
  pr('offline nach Quartalsbeginn: Hinweis „Neues Quartal … bis 07.01.2027 einmal online gehen“', s.stufe === 'hinweis' && /Neues Quartal/.test(s.hinweis) && /07\.01\.2027/.test(s.hinweis), s);
  if(process.env.BILDER) await q.screenshot({ path: process.env.BILDER + '/stichtag_hinweis.png' });
  await offline(false);
  await q.evaluate(()=> document.getElementById('updateJetzt').click());
  await q.waitForFunction(()=> window.appStichtagStufe() === 'ok', null, { timeout: 30000 }).catch(()=>{});
  s = await q.evaluate(()=> ({ hinweis: !!document.getElementById('updateHinweis'), stufe: window.appStichtagStufe(), k: Number(localStorage.getItem('app_serverkontakt')) }));
  pr('online „Jetzt prüfen“: Kontakt gemerkt, Hinweis weg', s.stufe === 'ok' && !s.hinweis && s.k >= T('2027-01-01T00:00:00'), s);
  // Sperre über den Server aufheben
  await q.clock.setFixedTime(new Date('2027-01-10T10:00:00'));
  await q.evaluate((alt)=> localStorage.setItem('app_serverkontakt', String(alt)), T('2026-12-20T09:00:00'));
  await offline(true);
  s = await q.evaluate(async ()=>{
    const w = (ms)=> new Promise(r=> setTimeout(r, ms));
    window.__weiter = 0; const h = document.getElementById('updateHinweis'); if(h) h.remove();
    const gesperrt = window.appStichtagSperre(()=>{ window.__weiter = 1; });
    document.getElementById('stichtagPruefen').click(); await w(1500);
    return { gesperrt, da: !!document.getElementById('stichtagSperre'), meldung: document.getElementById('stichtagMeldung').textContent };
  });
  pr('Sperre offline: „Jetzt prüfen“ meldet fehlende Verbindung, Sperre bleibt', s.gesperrt && s.da && /Internet|Server/.test(s.meldung), s);
  if(process.env.BILDER) await q.screenshot({ path: process.env.BILDER + '/stichtag_sperre.png' });
  await offline(false);
  await q.evaluate(()=> document.getElementById('stichtagPruefen').click());
  await q.waitForFunction(()=> !document.getElementById('stichtagSperre'), null, { timeout: 30000 }).catch(()=>{});
  s = await q.evaluate(()=> ({ da: !!document.getElementById('stichtagSperre'), weiter: window.__weiter, stufe: window.appStichtagStufe() }));
  pr('online „Jetzt prüfen“: Sperre weg, neue Rechnung wird geöffnet', !s.da && s.weiter === 1 && s.stufe === 'ok', s);
  pr('Teil 2: keine Skriptfehler', fehler.length === 0, fehler.slice(0, 3));
  await c.close(); server.close();
};
