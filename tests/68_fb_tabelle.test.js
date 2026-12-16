// Wunsch 02.12.2026: Dienste als Tabelle am PC fortlaufend (ohne Luecken durch Karten), eine mitlaufende Karte rechts
// mit +/-, Summen GKV/LS/PT rechtsbuendig
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 1440, height: 900 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); LS.set('seitenhilfe', false); LS.set('fb_zeitraum', 'jahr'); LS.set('fb_ansicht', 'b'); ansichtFahrtenbuch(); });
  await p.waitForFunction(()=> document.querySelectorAll('.fbx-tb-block[data-tbdi]').length > 2, null, { timeout: 15000 }).catch(()=>{});
  await p.waitForFunction(()=> document.querySelector('#fbxTabKarte .mini-zoom'), null, { timeout: 10000 }).catch(()=>{});
  const stand = ()=> p.evaluate(()=>{ const box = document.getElementById('fbxTabKarte'), r = box && box.getBoundingClientRect();
    const b = [...document.querySelectorAll('.fbx-tb-block[data-tbdi]')].slice(0, 4).map(x=> x.getBoundingClientRect());
    const luecke = b.slice(1).some((x, i)=> Math.abs(x.top - b[i].bottom) > 2);
    const sum = document.querySelector('.fbx-sum > span:last-child');
    return { proBlock: document.querySelectorAll('[data-tbkarte]').length, eine: !!box, oben: r ? Math.round(r.top) : null, luecke, an: (document.querySelector('.fbx-tb-block.karte-an') || {}).dataset ? +document.querySelector('.fbx-tb-block.karte-an').dataset.tbdi : -1,
      zoom: document.querySelectorAll('#fbxTabKarte .mini-zoom [data-mz]').length, summe: sum ? getComputedStyle(sum).textAlign : '' }; });
  const a = await stand();
  pr('PC-Tabelle fortlaufend: keine Karte je Dienst, keine Lücken zwischen den Diensten', a.proBlock === 0 && a.eine && !a.luecke, a);
  pr('Karte rechts hat Zoom-Knöpfe +/-; Summen rechtsbündig', a.zoom === 2 && a.summe === 'right', a);
  await p.evaluate(()=> window.scrollTo(0, 1600)); await p.waitForTimeout(1200);
  const b = await stand();
  pr('Karte läuft beim Blättern mit (bleibt oben im Bild) und zeigt den Dienst oben', b.oben !== null && b.oben >= 60 && b.oben < 160 && b.an > a.an, { a: { oben: a.oben, an: a.an }, b: { oben: b.oben, an: b.an } });
  // Wunsch 16.12.2026: Steg verbindet den gezeigten Dienst mit der Karte
  const steg = await p.evaluate(()=>{ const s = document.querySelector('.fbx-tb-steg'), k = document.getElementById('fbxTabKarte'), bl = document.querySelector('.fbx-tb-block.karte-an');
    if(!s || s.hidden || !bl) return { s: !!s };
    const rs = s.getBoundingClientRect(), rk = k.getBoundingClientRect(), rb = bl.getBoundingClientRect(), rt = document.querySelector('.fbx-tb-tabelle').getBoundingClientRect();
    return { y: Math.round(rs.top), kt: Math.round(rk.top), kb: Math.round(rk.bottom), bt: Math.round(rb.top), bb: Math.round(rb.bottom), links: Math.round(rs.left - rt.right), rechts: Math.round(rs.right - k.parentElement.getBoundingClientRect().left), steg: k.classList.contains('steg-an') }; });
  pr('Steg vom gezeigten Dienst zur Karte: auf Höhe des Dienstes und der Karte, über der Trennlinie', steg.y >= steg.kt && steg.y <= steg.kb && steg.y >= steg.bt && steg.y <= steg.bb && steg.links <= 0 && steg.rechts > 0 && steg.steg, steg);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/fb_tabelle_pc.png' });
  // Wunsch 03.12.2026: Tabelle so breit wie Tage/Liste (die Karte waechst mit); LS/PT-Orte im Hintergrund vorladen
  const breite = await p.evaluate(()=>{ const t = document.querySelector('#fbxInhalt > .fbx-tab').getBoundingClientRect(), m = document.querySelector('.fbx-varianten').getBoundingClientRect(), k = document.getElementById('fbxTabKarte').getBoundingClientRect();
    return { tab: Math.round(t.width), leiste: Math.round(m.width), karte: Math.round(k.width) }; });
  pr('Tabelle quer so breit wie die Leiste darüber, Karte mindestens 40 % breit', Math.abs(breite.tab - breite.leiste) < 4 && breite.karte >= breite.tab * 0.4, breite);
  const vor = await p.evaluate(async ()=>{ let n = 0; const alt = window.geocodeMitOrt; window.geocodeMitOrt = async ()=>{ n++; return { lat: 48.8, lon: 9.2 }; };
    window.__fbVorladenTest = true; const box = document.getElementById('fbxTabKarte');
    const buch = { dienste: [{ tag: new Date(), faelle: [{ art: 'ls', name: 'A', adr: 'Hauptstr. 1, 70173 Stuttgart' }, { art: 'pt', name: 'B', adr: 'Bahnhofstr. 2, 70173 Stuttgart' }, { art: 'gkv', name: 'C' }] },
      { tag: new Date(), faelle: [{ art: 'pt', name: 'D', adr: 'Ring 3, 70173 Stuttgart' }] }] };
    try{ await fbTabelleOrteVorladen(buch, box); } finally { window.geocodeMitOrt = alt; window.__fbVorladenTest = false; }
    return { n, mitGeo: buch.dienste.flatMap(d=> d.faelle).filter(f=> f.geo).length, lsDaten: Object.keys(localStorage).filter(k=> /geo|adr/i.test(k)).length }; });
  const gc = await p.evaluate(async ()=>{ let n = 0; const alt = window.geocode; window.geocode = async ()=>{ n++; return { lat: 48.7, lon: 9.1 }; };
    try{ const a = await geocodeMitOrt('Teststr. 9,  70173 Stuttgart'); const b = await geocodeMitOrt('teststr. 9, 70173 stuttgart'); return { n, gleich: a.lat === b.lat, ls: Object.keys(localStorage).filter(k=> /teststr/i.test(localStorage.getItem(k) || '')).length }; } finally { window.geocode = alt; } });
  pr('Ortssuche merkt sich gefundene Orte für die Sitzung (zweites Mal ohne Netz), nichts im Gerätespeicher', gc.n === 1 && gc.gleich && gc.ls === 0, gc);
  pr('Tabelle lädt die LS/PT-Orte im Hintergrund vor (nur im Arbeitsspeicher, GKV ausgelassen)', vor.n === 3 && vor.mitGeo === 3, vor);
  // Handy quer (Fix 02.12.2026): Kopfzeile scrollt weg -- Karte klebt trotzdem oben und wechselt mit dem Dienst
  await p.setViewportSize({ width: 851, height: 393 }); await p.waitForTimeout(800);
  await p.evaluate(()=> window.scrollTo(0, 0)); await p.waitForTimeout(600); const h0 = await stand();
  await p.evaluate(()=> window.scrollTo(0, 1600)); await p.waitForTimeout(1200); const h1 = await stand();
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/fb_tabelle_handy_quer.png' });
  pr('Handy quer: Karte bleibt beim Blättern oben im Bild und zeigt den Dienst oben', h1.eine && h1.oben !== null && h1.oben >= 0 && h1.oben < 60 && h1.an > h0.an, { h0: { oben: h0.oben, an: h0.an }, h1: { oben: h1.oben, an: h1.an } });
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
