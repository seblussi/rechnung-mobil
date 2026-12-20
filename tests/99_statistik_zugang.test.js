// Wunsch 18.12.2026: Statistik nur mit Statistik-Schlüssel; Menüpunkt erst, wenn der Schlüssel auf dem Gerät liegt.
// Eingabe versteckt: in den Einstellungen 5× auf die App-Version tippen.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await p.addInitScript(()=>{ try{ localStorage.setItem('konto_vorschau', 'true'); localStorage.setItem('seitenhilfe', 'false'); }catch(_){} });
  await oeffnen(p, basis); await appLaeuft(p);
  const vor = await p.evaluate(()=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); return { nav: !!document.querySelector('[data-k="statistik"], [data-nav="statistik"]') || /Statistik/.test((document.querySelector('nav, .design-nav, #globalNav') || {}).textContent || ''), an: betreiberAn() }; });
  pr('Ohne Schlüssel: kein Menüpunkt Statistik', !vor.an && !vor.nav, vor);
  await p.evaluate(()=>{ ansichtEinstellungen(); }); await p.waitForTimeout(600);
  const kat = await p.evaluate(()=>{ const v = document.querySelector('.app-version'); const s = v && v.closest('.e2-seite'); return s ? s.dataset.kat : null; });
  await p.evaluate(()=>{ const v = document.querySelector('.app-version'); einstGeheZu(v); });
  await p.waitForTimeout(400);
  await p.evaluate(()=>{ const v = document.querySelector('.app-version'); for(let i = 0; i < 5; i++) v.click(); });
  await p.waitForTimeout(400);
  const dlg = await p.evaluate(()=> !!document.getElementById('bsSchluessel'));
  pr('5× auf die App-Version: Eingabe des Statistik-Schlüssels (Seite ' + kat + ')', dlg, kat);
  await p.evaluate(()=>{ window.fetch = async (u, o)=> /konto\/codes-neu/.test(String(u)) ? new Response(JSON.stringify({ ok: true, codes: ['l26-abcd-efgh', 'l26-ijkm-npqr'], gruppe: 'launch' }), { status: 200 }) : /konto\/skriptlog/.test(String(u)) ? new Response(JSON.stringify({ ok: true, log: { zeit: '2026-12-20T10:00:00Z', rc: 0, stand: '6c2975d92a01', text: 'Lauf vom 20.12.2026 11:00\nFertig.' } }), { status: 200 }) : /konto\/codes/.test(String(u)) ? new Response(JSON.stringify({ ok: true, gruppen: [{ k: 'alpha', name: 'Alpha', codes: [{ code: 'abc-123', ps: '0123abcd', notiz: 'Kollege A', erst: '2026-12-01T10:00:00Z', zuletzt: '2026-12-18T10:00:00Z', app: 'alpha' }] }, { k: 'launch', name: 'Launch', codes: [{ code: 'l26-1a2b-3c4d', ps: '89abcdef', notiz: '', erst: '' }] }] }), { status: 200 }) : /konto\/code-notiz/.test(String(u)) ? (window._codeNotiz = JSON.parse(o.body), new Response(JSON.stringify({ ok: true }), { status: 200 })) : /konto\/statistik/.test(String(u)) ? new Response(JSON.stringify({ konten: 0, guthabenSumme: 0, monate: [], kontenDetail: [], alarme: [], stand: new Date().toISOString() }), { status: 200 }) : new Response('{}', { status: 200 });
    document.getElementById('bsSchluessel').value = 'stat-x'; [...document.querySelectorAll('.beta-overlay.aktiv button')].find((b)=> b.textContent === 'Anzeigen').click(); });
  await p.waitForTimeout(800);
  const nach = await p.evaluate(()=> ({ an: betreiberAn(), titel: document.getElementById('titel').textContent, nav: /Statistik/.test(document.body.innerText.split('\n').slice(-12).join(' ')) }));
  pr('Nach gültigem Schlüssel: Statistik offen, Menüpunkt da', nach.an && /Statistik/.test(nach.titel), nach);
  // 19.12.2026: „Neu laden“ als Symbol in der Reiterleiste, „Schlüssel vergessen“ nur im Reiter Sicherheit
  await p.waitForTimeout(600); if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/statistik_reiter.png' });
  const k = await p.evaluate(()=>{ const nl = document.getElementById('bsNeuLaden'), vg = document.getElementById('bsVergessen');
    return { nlInLeiste: !!(nl && nl.closest('.bs-reiter')), vgSich: !!(vg && vg.closest('.bs-seite') && vg.closest('.bs-seite') === (document.querySelector('.bs-seite[data-k="sich"]') || vg.closest('.bs-seite'))), vgAnzahl: document.querySelectorAll('#bsVergessen').length, knr: !!document.querySelector('.bs-knr') }; });
  pr('Statistik: Neu-laden-Symbol in der Reiterleiste, „Schlüssel vergessen“ nur einmal in einem Reiter', k.nlInLeiste && k.vgSich && k.vgAnzahl === 1 && !k.knr, k);
  // 20.12.2026: Reiter Codes mit Textfeld dahinter
  await p.evaluate(()=> document.querySelector('.bs-reiter [data-r="codes"]').click()); await p.waitForTimeout(500);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/statistik_codes.png' });
  const cz = await p.evaluate(()=> ({ zeilen: document.querySelectorAll('.bs-code-zeile').length, felder: document.querySelectorAll('.bs-code-zeile input[data-code-notiz]').length, t: document.querySelector('.bs-seite[data-reiter="codes"]').textContent }));
  await p.evaluate(()=>{ const f = document.querySelector('[data-code-notiz="89abcdef"]'); f.value = 'Dr. B'; f.dispatchEvent(new Event('change')); }); await p.waitForTimeout(300);
  const gespeichert = await p.evaluate(()=> window._codeNotiz);
  pr('Reiter Codes: Alpha und Launch mit Textfeld je Code, Notiz wird gespeichert', cz.zeilen === 2 && cz.felder === 2 && /Alpha · 1 Code/.test(cz.t) && /Launch · 1 Code/.test(cz.t) && gespeichert && gespeichert.ps === '89abcdef' && gespeichert.text === 'Dr. B' && gespeichert.schluessel, { cz, gespeichert });
  await p.evaluate(()=>{ document.getElementById('bsCnAnzahl').value = '2'; document.getElementById('bsCnLos').click(); }); await p.waitForTimeout(500);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /^Erzeugen$/.test(x.textContent.trim())); if(b) b.click(); }); await p.waitForTimeout(800);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/statistik_codes_neu.png' });
  pr('Codes erzeugen: neue Codes werden angezeigt', await p.evaluate(()=> /l26-abcd-efgh/.test((document.getElementById('bsCnErgebnis') || {}).textContent || '')));
  await p.evaluate(()=> document.querySelector('.bs-reiter [data-r="wart"]').click()); await p.waitForTimeout(400);
  await p.evaluate(()=>{ const d = document.querySelector('.bs-skriptlog details'); if(d) d.open = true; }); await p.waitForTimeout(200);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/statistik_skriptlog.png' });
  const fehlerSl = []; p.on('pageerror', (e)=> fehlerSl.push(e.message));
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(()=> null), p.evaluate(()=> document.getElementById('bsSlExport').click())]);
  pr('Wartung: Log exportieren lädt eine Textdatei', !!dl && /^Skriptlauf_.*\.txt$/.test(dl.suggestedFilename()), { datei: dl && dl.suggestedFilename(), fehlerSl });
  pr('Wartung: Letzter Skriptlauf mit Status und Code-Stand', await p.evaluate(()=>{ const b = document.querySelector('.bs-skriptlog'); return !!b && /durchgelaufen/.test(b.textContent) && /6c2975d92a01/.test(b.textContent) && /Fertig\./.test(b.textContent); }));
  await p.context().close();
};
