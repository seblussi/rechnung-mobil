// 31.12.2026: Demo zeigt drei offene Rechnungen (eine im Verzug mit 1. Erinnerung), mehrere Briefe zeigen „Brief 2 von 3“; Wortwahl ohne „hochladen“ (Launch)
const { geraet, oeffnen, appLaeuft } = require('./hilfe'); const fs = require('fs'), path = require('path');
module.exports = async ({ browser, basis, pr })=>{
  const alpha = !fs.existsSync(path.join(__dirname, '../lokal/start.js'));
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 1100 }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(2500);
  const bild = (n)=> process.env.ZIEL ? p.screenshot({ path: process.env.ZIEL + '/' + n + '.png' }) : null;
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); ansichtRechnungenGesamt(); }); await p.waitForSelector('.offen-dash', { timeout: 30000 }); await p.waitForTimeout(800); await bild('demo_offen');
  const a = await p.evaluate(()=>{ const d = document.querySelector('.offen-dash'), g = document.getElementById('gesamtListe'); return { n: d.querySelectorAll('.offen-zeile').length, vz: d.querySelectorAll('.offen-zeile.verzug').length, kopf: d.querySelector('summary').textContent, t: [...d.querySelectorAll('.offen-zeile .offen-inhalt')].map((x)=> x.textContent), neu: g.querySelectorAll('.badge-hochladen').length, liste: g.textContent, wort: /hochladen|hochgeladen/i.test(g.textContent), titel: [...g.querySelectorAll('[title]')].some((x)=> /hochlad/i.test(x.title)) }; });
  pr('Demo: drei offene Rechnungen, eine im Verzug mit 1. Erinnerung samt Datum', a.n === 3 && a.vz === 1 && /1 im Verzug/.test(a.kopf) && a.t.filter((x)=> /1\. (Erinnerung|Mahnung).*\d\d\.\d\d\.\d{4}/.test(x)).length === 1 && /seit 4[67] Tagen/.test(a.t[0]), a);
  pr('Demo: kein Fall ohne Rechnung, die drei aus dem Dienst stehen mit Nummer in der Übersicht', a.neu === 0 && !/Noch nicht (erstellt|hochgeladen)/.test(a.liste) && ['Gänsewein', 'Kuckuck', 'Brummer'].every((n)=> new RegExp(n + '[^]{0,60}Nr\\. [A-Z]{2}\\d{6}-\\d{3}').test(a.liste)), a);
  if(!alpha) pr('Rechnungsverwaltung sagt „erstellen“, nicht „hochladen“', !a.wort && !a.titel, a);
  else pr('App heißt DienstDoc', await p.evaluate(()=>{ ansichtStart(); return document.title === 'DienstDoc' && document.getElementById('titel').textContent !== 'Rechnungserfassung'; }));
  // mehrere Briefe: Balken und Zaehler, danach Ergebnis
  const b = await p.evaluate(async ()=>{ const log = []; window.betaFrageAlt = betaOverlay.frage; betaOverlay.frage = async ()=> true; kontoBriefe = ()=> false; briefTestmodus = ()=> false; briefFensterPruefen = async ()=> ({ ok: true }); lxpEigenesGuthaben = async ()=> null;
    lxpBriefSenden = async ()=>{ const o = document.querySelector('.beta-overlay.aktiv'); log.push([o.querySelector('.beta-overlay-text').textContent, o.querySelector('.beta-fortschritt').style.display, o.querySelector('.beta-fortschritt > div').style.width].join('|')); if(log.length === 2) await new Promise((r)=> setTimeout(r, 1200)); return { data: { id: 7 } }; };
    briefEingeworfenVormerken = ()=>{}; const c = betaGesamtCache, z = c.ue.zeilen.filter((x)=> x.v[16]).slice(-3); const token = await msGraphTokenHolen(), ziel = betaZiel(), dat = await ordnerDateien(token, ziel.ordner);
    for(const x of z) x.v[20] = '';
    const liste = z.map((x)=> ({ renu: String(x.v[16]), name: renuDateiname(String(x.v[16])), ziel, typ: 'M8' })); betaOverlay.zeigen('Briefe werden verschickt');
    let r; try{ r = await betaBriefeVersenden(liste, betaFrage, { versandDatumIso: null, testErzwingen: true }); }catch(e){ r = { fehler: [String(e)] }; } return { log, f: r.fehler, n: (r.gesendet || []).length }; });
  pr('Mehrere Briefe: „Brief 1 von 3“ bis „3 von 3“ mit Balken', b.n === 3 && b.log.length === 3 && b.log.every((x, i)=> x.startsWith('Brief ' + (i + 1) + ' von 3\n') && x.endsWith('|block|' + Math.round(i / 3 * 100) + '%')), b);
  await p.evaluate(()=>{ betaOverlay.zeigen('Briefe werden verschickt'); betaOverlay.fortschritt(1 / 3); betaOverlay.schritt('Brief 2 von 3\n147-WW261209'); }); await p.waitForTimeout(500); await bild('brief_fortschritt');
  // Kalender und Uhr oeffnen sich ueber dem Dienstfenster; Zurueck schliesst zuerst den Kalender
  await p.evaluate(()=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); betaOverlay.frage = window.betaFrageAlt; const alt = window.matchMedia; window.matchMedia = (q)=> /coarse/.test(q) ? { matches: true, addEventListener(){}, addListener(){} } : alt.call(window, q); ansichtStart(); liveDienstDialog(); }); await p.waitForTimeout(1500);
  const oben = ()=> p.evaluate(()=>{ const k = document.querySelector('.dzw-karte'); if(!k) return false; const r = k.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return k.contains(e); });
  await p.click('#liveDatum'); await p.waitForTimeout(400); const k1 = await oben(); await bild('kalender_dienst');
  await p.evaluate(()=> window.dispatchEvent(new PopStateEvent('popstate'))); await p.waitForTimeout(300); const k2 = await p.evaluate(()=> !document.querySelector('.dzw') && !!document.querySelector('.beta-overlay.aktiv #liveDatum'));
  await p.click('#liveVon'); await p.waitForTimeout(400); const k3 = await oben(); await p.click('.dzw [data-w="ab"]'); await p.waitForTimeout(200);
  await p.click('#liveDatum'); await p.waitForTimeout(400); const vor = await p.inputValue('#liveDatum'); await p.click('.dzw [data-w^="m"]'); await p.waitForTimeout(200); await p.evaluate(()=>{ [...document.querySelectorAll('.dzw-tage button:not(:disabled)')][9].click(); }); await p.click('.dzw [data-w="ok"]'); await p.waitForTimeout(600); const nach = await p.inputValue('#liveDatum');
  pr('Kalender und Uhr liegen über dem Dienstfenster, Zurück schließt nur sie, das Datum wird übernommen', k1 && k2 && k3 && nach && nach !== vor, { k1, k2, k3, vor, nach });
  pr('keine Skriptfehler', !p.fehler.length, p.fehler); await p.context().close();
};
