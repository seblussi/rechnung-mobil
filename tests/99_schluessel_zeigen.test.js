// Wunsch 22.12.2026: Statistik-Schlüssel für ein weiteres Gerät anzeigen (Reiter Sicherheit), nur mit App-Passwort
const H = require('./hilfe'), { geraet, oeffnen } = H;
module.exports = async ({ browser, basis, pr })=>{
  const launch = require('fs').existsSync(require('path').join(__dirname, '..', 'lokal', 'start.js')), p = await geraet(browser, basis, launch ? undefined : { echt: true });
  await oeffnen(p, basis, launch ? undefined : { einrichten: true });
  if(launch){ await p.evaluate(async (pw)=>{ await Tresor.einrichten(pw); await Tresor.kvWarten(); Tresor.sperren(); }, H.PASSWORT); await p.reload();
    await p.waitForSelector('#tsPw', { timeout: 30000 }); await p.fill('#tsPw', H.PASSWORT); await p.evaluate(()=> document.getElementById('tsAuf').click()); await H.appLaeuft(p); }
  await p.waitForTimeout(1500);
  await p.evaluate(()=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); LS.set('seitenhilfe', false); LS.set('konto_vorschau', true); LS.set('betreiber_statistik_schluessel', 'stat-geheim-123'); LS.set('bs_reiter', 'sich'); });
  // dieselbe nachgebaute Antwort wie im Test 99_statistik_zugang
  const mock = /window\.fetch = [^\n]*/.exec(require('fs').readFileSync(require('path').join(__dirname, '99_statistik_zugang.test.js'), 'utf8'))[0];
  await p.evaluate('(()=>{ ' + mock + ' })()');
  await p.evaluate(()=> ansichtBetreiberStatistik()); await p.waitForTimeout(1200);
  await p.evaluate(()=>{ const b = document.querySelector('.bs-reiter [data-r="sich"]'); if(b) b.click(); });
  const t = await p.evaluate(()=>{ const v = document.getElementById('bsVergessen'); return { v: v && v.textContent, k: v && v.closest('.kt-k').textContent, z: !!document.getElementById('bsSchlZeigen'), offen: document.body.innerText.includes('stat-geheim-123') }; });
  pr('Knopf heißt „Statistik-Schlüssel vergessen“, Text stellt klar: Statistik bleibt; Schlüssel nicht offen zu sehen', t.v === 'Statistik-Schlüssel vergessen' && /Statistik selbst bleibt erhalten/.test(t.k) && t.z && !t.offen, t);
  if(process.env.ZIEL){ await p.evaluate(()=> document.getElementById('bsVergessen').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: process.env.ZIEL + '/sz1.png' }); }
  const eingeben = async (pw)=>{ await p.click('#bsSchlZeigen'); await p.waitForSelector('[id^="betaEin"]'); await p.waitForTimeout(150); await p.fill('[id^="betaEin"]', pw); await p.click('.beta-overlay.aktiv button:text-is("OK")'); };
  await eingeben('falsch'); await p.waitForFunction(()=> /Passwort falsch/.test(document.body.innerText), null, { timeout: 20000 });
  pr('Falsches App-Passwort: nichts angezeigt', await p.evaluate(()=> !document.getElementById('bsSchlText')));
  await p.evaluate(()=>{ [...document.querySelectorAll('.beta-overlay.aktiv button')].pop().click(); }); await p.waitForTimeout(300);
  await eingeben(H.PASSWORT); await p.waitForSelector('#bsSchlText', { timeout: 20000 });
  pr('Richtiges App-Passwort: Schlüssel mit Kopieren', await p.evaluate(()=> document.getElementById('bsSchlText').textContent === 'stat-geheim-123' && [...document.querySelectorAll('.beta-overlay.aktiv button')].some((b)=> b.textContent === 'Kopieren')));
  if(process.env.ZIEL){ await p.waitForTimeout(300); await p.screenshot({ path: process.env.ZIEL + '/sz2.png' }); }
  await p.click('.beta-overlay.aktiv button:text-is("Schließen")'); await p.waitForTimeout(200);
  pr('Nach Schließen wieder verborgen, keine Skriptfehler', await p.evaluate(()=> !document.body.innerText.includes('stat-geheim-123')) && p.fehler.length === 0, p.fehler.slice(0, 3));
  await p.context().close();
};
