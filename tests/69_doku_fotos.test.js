// Wunsch 02.12.2026: Miniatur-Notfallschein hinter dem PDF-Symbol oeffnet die Fotos der Dokumentation (erstes sofort,
// unten Leiste, links/rechts Pfeile); Dokumentation auf anderen Geraeten laedt nach, statt „nichts dokumentiert“ zu zeigen
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); });
  await p.evaluate(()=> ansichtRechnungenGesamt()); await p.waitForFunction(()=> document.querySelectorAll('.wisch-huelle [data-akt="pdf"]').length > 0, null, { timeout: 15000 }).catch(()=>{});
  const renu = await p.evaluate(async ()=>{
    const z = [...document.querySelectorAll('.wisch-huelle')].find(h=> /\\|ORIG$/.test(h.dataset.key) && h.querySelector('[data-akt="pdf"]'));
    const e = betaEintraegeBauen(betaGesamtCache).find(x=> x.key === z.dataset.key);
    // drei Fotos als Dokumentation an einen lokalen Fall dieser Rechnung haengen
    const leinwand = (farbe)=> new Promise(r=>{ const c = document.createElement('canvas'); c.width = 300; c.height = 200; const g = c.getContext('2d'); g.fillStyle = farbe; g.fillRect(0, 0, 300, 200); c.toBlob(r, 'image/jpeg'); });
    const id = 'DTEST-1', fotos = [];
    for(const [i, f] of ['#c2185b', '#1565c0', '#2e7d32'].entries()){ const n = 'foto_' + (i + 1) + '.jpg'; await dokuDb.setzen(id + '/' + n, await leinwand(f), false); fotos.push({ name: n, am: new Date().toISOString() }); }
    dokuSpeichernLokal({ id, fotos });
    const arr = ladeFaelle(e.art); arr.push({ zeitstempel: 'T1', werte: { txtName: e.name, txtDokuId: id }, bezug: { renu: e.renu }, hochgeladen: { renu: e.renu, am: new Date().toISOString() } }); speichereFaelle(e.art, arr);
    return e.renu;
  });
  await p.evaluate(()=> ansichtRechnungenGesamt()); await p.waitForTimeout(1500);
  const a = await p.evaluate(()=>{ const s = document.querySelector('[data-akt="fotos"]'); const h = s && s.closest('.fall-icons'); return { da: !!s, vorn: !!(h && h.firstElementChild === s && h.lastElementChild.matches('[data-akt="pdf"]')) }; });
  if(process.env.ZIEL){ const h = await p.evaluate(()=>{ const w = document.querySelector('[data-akt="fotos"]').closest('.wisch-huelle'); w.scrollIntoView({ block: 'center' }); const r = w.getBoundingClientRect(); return { y: r.top, h: r.height }; }); await p.screenshot({ path: process.env.ZIEL + '/doku_zeile.png', clip: { x: 0, y: Math.max(0, h.y - 10), width: 412, height: h.h + 20 } }); }
  pr('Foto-Symbol ganz vorn, PDF-Symbol immer rechts, wenn Fotos dokumentiert sind', a.da && a.vorn, { a, renu });
  await p.evaluate(()=> document.querySelector('[data-akt="fotos"]').click());
  await p.waitForFunction(()=>{ const i = document.querySelector('#dokuFotoAnsicht.aktiv .df-bild img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 8000 }).catch(()=>{});
  const b = await p.evaluate(()=>{ const el = document.getElementById('dokuFotoAnsicht'); return { aktiv: el && el.classList.contains('aktiv'), bild: el.querySelector('.df-bild img').naturalWidth, leiste: el.querySelectorAll('.df-mini').length, pfeile: el.querySelectorAll('.df-pfeil').length, text: el.querySelector('.beta-pdf-unter').textContent,
    zeiger: getComputedStyle(el.querySelector('[data-a="zu"]')).cursor }; });
  pr('Antippen öffnet das erste Foto sofort (Layout wie PDF), unten Leiste mit allen Fotos, Pfeile links/rechts', b.aktiv && b.bild > 0 && b.leiste === 3 && b.pfeile === 2 && /Foto 1 von 3/.test(b.text) && b.zeiger === 'pointer', b);
  await p.waitForFunction(()=> [...document.querySelectorAll('#dokuFotoAnsicht .df-mini img')].every(i=> i.naturalWidth > 0), null, { timeout: 5000 }).catch(()=>{});
  pr('Leiste zeigt Vorschaubilder', await p.evaluate(()=> [...document.querySelectorAll('#dokuFotoAnsicht .df-mini img')].every(i=> i.naturalWidth > 0)));
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/doku_fotos.png' });
  await p.evaluate(()=> document.querySelector('#dokuFotoAnsicht .df-pfeil.rechts').click()); await p.waitForTimeout(400);
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400);
  const c = await p.evaluate(()=> document.querySelector('#dokuFotoAnsicht .beta-pdf-unter').textContent + ' | ' + document.querySelector('#dokuFotoAnsicht .df-mini.an').dataset.i);
  await p.evaluate(()=> document.querySelector('#dokuFotoAnsicht .df-mini[data-i="0"]').click()); await p.waitForTimeout(300);
  const c2 = await p.evaluate(()=> document.querySelector('#dokuFotoAnsicht .beta-pdf-unter').textContent);
  pr('Pfeil, Pfeiltaste und Leiste blättern durch die Fotos', /Foto 3 von 3/.test(c) && /\\| 2$/.test(c) && /Foto 1 von 3/.test(c2), { c, c2 });
  // Pfeile als Overlay: nach kurzer Zeit weg, ein Klick aufs Bild holt sie zurueck, noch ein Klick blendet sie aus
  await p.waitForTimeout(2900);
  const pf = await p.evaluate(async ()=>{ const el = document.getElementById('dokuFotoAnsicht'), b = el.querySelector('.df-bild'); const weg1 = el.classList.contains('pfeile-weg');
    const warte = ()=> new Promise(r=> setTimeout(r, 380));
    b.click(); await warte(); const da = !el.classList.contains('pfeile-weg'); b.click(); await warte(); const weg2 = el.classList.contains('pfeile-weg'); return { weg1, da, weg2 }; });
  pr('Pfeile als Overlay: blenden sich nach kurzer Zeit aus, ein Klick aufs Bild ein- bzw. ausblenden', pf.weg1 && pf.da && pf.weg2, pf);
  // Wunsch 02.12.2026: Querformat-Fotos hochkant -> groessere Vorschauleiste; Pfeile durchsichtiger; Doppelklick-Zoom
  const lz = await p.evaluate(()=>{ const el = document.getElementById('dokuFotoAnsicht'), m = el.querySelector('.df-mini'), pf = el.querySelector('.df-pfeil');
    const bg = getComputedStyle(pf).backgroundColor, a = /rgba\([^)]*,\s*([\d.]+)\)/.exec(bg); return { mini: Math.round(m.getBoundingClientRect().width), alpha: a ? +a[1] : 1 }; });
  pr('Querformat-Foto am Handy hochkant: Vorschauleiste deutlich größer; Pfeile durchsichtig', lz.mini >= 90 && lz.alpha <= 0.4, lz);
  const zm = await p.evaluate(async ()=>{ const el = document.getElementById('dokuFotoAnsicht'), b = el.querySelector('.df-bild'), img = b.querySelector('img'), r = img.getBoundingClientRect();
    const klick = (x, y)=> b.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));
    const x = r.left + r.width * 0.25, y = r.top + r.height * 0.25;
    klick(x, y); await new Promise(r=> setTimeout(r, 80)); klick(x, y); await new Promise(r=> setTimeout(r, 400));
    const br = b.getBoundingClientRect(), r2 = img.getBoundingClientRect();
    // die angeklickte Stelle (25 %/25 % des Fotos) liegt jetzt in der Mitte
    const sx = r2.left + r2.width * 0.25, sy = r2.top + r2.height * 0.25, mitte = Math.abs(sx - (br.left + br.width / 2)) < 4 && Math.abs(sy - (br.top + br.height / 2)) < 4;
    const s1 = window.__dfZoom.s, breit = Math.round(r2.width / r.width * 10) / 10, gz = el.classList.contains('gezoomt');
    klick(br.left + 30, br.top + 30); await new Promise(r=> setTimeout(r, 80)); klick(br.left + 30, br.top + 30); await new Promise(r=> setTimeout(r, 400)); const s2 = window.__dfZoom.s;
    klick(br.left + 50, br.top + 50); await new Promise(r=> setTimeout(r, 750)); const s3 = window.__dfZoom.s, r3 = img.getBoundingClientRect();
    return { s1, breit, mitte, gz, s2, s3, zurueck: Math.abs(r3.width - r.width) < 2 && Math.abs(r3.left - r.left) < 2 }; });
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/doku_fotos_hochkant.png' });
  pr('Doppelklick vergrößert doppelt, angeklickte Stelle in der Mitte; nochmal Doppelklick = 4-fach; ein Klick zurück zur Übersicht', zm.s1 === 2 && zm.breit === 2 && zm.mitte && zm.gz && zm.s2 === 4 && zm.s3 === 1 && zm.zurueck, zm);
  await p.evaluate(()=> document.querySelector('#dokuFotoAnsicht [data-a="zu"]').click());
  pr('Schließen blendet den Foto-Betrachter wirklich aus', await p.evaluate(()=> getComputedStyle(document.getElementById('dokuFotoAnsicht')).display === 'none'));
  // Querformat: Knopf „Fotos“ neben „PDF ansehen“ und „Bearbeiten“
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(600);
  await p.evaluate(()=> ansichtRechnungenGesamt()); await p.waitForTimeout(1200);
  const q = await p.evaluate(()=>{ const s = document.querySelector('[data-akt="fotos"]'); s.closest('.fall-zeile').querySelector('.inhalt').click(); return [...document.querySelectorAll('.quer-detail button')].map(b=> b.textContent.trim()); });
  pr('Querformat: in den Details Knöpfe Bearbeiten, PDF ansehen und Dokumentation', q.includes('Bearbeiten') && q.includes('PDF ansehen') && q.includes('Dokumentation') && !q.includes('Fotos'), q);
  // Wunsch 02.12.2026: im Querformat Vorschaubilder rechts unter den Knoepfen; Antippen oeffnet genau dieses Foto
  await p.waitForFunction(()=> [...document.querySelectorAll('#qdFotos img')].filter(i=> i.naturalWidth > 0).length === 3, null, { timeout: 6000 }).catch(()=>{});
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/doku_quer_details.png' });
  const qf = await p.evaluate(()=>{ const box = document.getElementById('qdFotos'), kn = document.querySelector('.quer-detail .qd-knoepfe'); const i0 = box && box.querySelector('.doku-mini img'), r0 = i0 && i0.getBoundingClientRect();
    return { format: r0 ? Math.round(r0.width / r0.height * 10) / 10 : 0, n: box ? box.querySelectorAll('.doku-mini img').length : 0, unter: !!(box && kn && box.getBoundingClientRect().top >= kn.getBoundingClientRect().bottom - 1) }; });
  await p.evaluate(()=> document.querySelectorAll('#qdFotos .doku-mini')[2].click()); await p.waitForTimeout(500);
  const qt = await p.evaluate(()=> (document.querySelector('#dokuFotoAnsicht.aktiv .beta-pdf-unter') || {}).textContent || '');
  await p.evaluate(()=>{ const z = document.querySelector('#dokuFotoAnsicht [data-a="zu"]'); if(z) z.click(); });
  pr('Querformat: Vorschaubilder unter den Knöpfen im Format des Fotos (3:2, nicht quadratisch); Antippen öffnet genau dieses Foto', qf.n === 3 && qf.unter && qf.format === 1.5 && qt === 'Foto 3 von 3', { qf, qt });
  // „Dokumentation“ oeffnet die Doku
  const qd = await p.evaluate(async ()=>{ const b = [...document.querySelectorAll('.quer-detail .qd-knoepfe button')].find(x=> x.textContent === 'Dokumentation'); if(b) b.click(); await new Promise(r=> setTimeout(r, 800));
    const ov = document.querySelector('.doku-overlay'); const erg = { offen: !!ov, fotos: ov ? ov.querySelectorAll('.doku-foto').length : 0 }; const z = ov && ov.querySelector('.nfp-zu'); if(z) z.click(); await new Promise(r=> setTimeout(r, 400)); return erg; });
  pr('Querformat: „Dokumentation“ öffnet die Dokumentation des Falls', qd.offen && qd.fotos === 3, qd);
  // breiter Dokumentations-Knopf: mehr als drei Vorschaubilder
  const br = await p.evaluate(async ()=>{ dokuSpeichernLokal({ id: 'DTEST-2', fotos: Array.from({ length: 12 }, (_, i)=> ({ name: 'x' + i + '.jpg' })) });
    const t = document.createElement('div'); t.style.cssText = 'position:fixed; left:12px; width:760px; top:120px; z-index:9999'; t.innerHTML = dokuKnopfHtml('DTEST-2'); document.body.appendChild(t);
    await new Promise(r=> setTimeout(r, 150)); const m = [...t.querySelectorAll('.doku-mini')]; const r = { n: m.length, mehr: m.length ? m[m.length - 1].dataset.mehr : '' }; t.remove(); return r; });
  pr('Breiter Dokumentations-Knopf zeigt mehr Vorschaubilder (bis 8, Rest als +N)', br.n > 3 && br.n <= 8 && br.mehr === '+' + (12 - br.n), br);
  // Vorschaubilder im Dokumentations-Knopf; Antippen oeffnet genau dieses Foto
  await p.setViewportSize({ width: 412, height: 915 }); await p.waitForTimeout(400);
  await p.evaluate(()=>{ document.querySelectorAll('.quer-detail').forEach(x=> x.remove()); const t = document.createElement('div'); t.id = 'testDoku'; t.style.cssText = 'position:fixed; left:12px; right:12px; top:120px; z-index:9999; background:var(--bg); padding:4px'; t.innerHTML = dokuKnopfHtml('DTEST-1'); document.body.appendChild(t); });
  await p.waitForFunction(()=> [...document.querySelectorAll('#dokuMinis img')].filter(i=> i.naturalWidth > 0).length === 3, null, { timeout: 6000 }).catch(()=>{});
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/doku_knopf_minis.png', clip: { x: 0, y: 110, width: 412, height: 90 } });
  const mi = await p.evaluate(()=> ({ n: document.querySelectorAll('#dokuMinis .doku-mini').length, bilder: [...document.querySelectorAll('#dokuMinis img')].filter(i=> i.naturalWidth > 0).length, optWeg: getComputedStyle(document.querySelector('#testDoku .doku-k-opt')).display === 'none' }));
  await p.evaluate(()=> document.querySelectorAll('#dokuMinis .doku-mini')[1].click());
  await p.waitForFunction(()=> document.querySelector('#dokuFotoAnsicht.aktiv'), null, { timeout: 5000 }).catch(()=>{});
  const mt = await p.evaluate(()=> ((document.querySelector('#dokuFotoAnsicht.aktiv .beta-pdf-unter') || {}).textContent || '') + (document.querySelector('.beta-overlay.aktiv') ? ' | Dialog offen' : ''));
  await p.evaluate(()=>{ const z = document.querySelector('#dokuFotoAnsicht [data-a="zu"]'); if(z) z.click(); document.getElementById('testDoku').remove(); });
  pr('Dokumentations-Knopf zeigt Vorschaubilder; Antippen öffnet genau dieses Foto (nicht den Dialog)', mi.n === 3 && mi.bilder === 3 && mi.optWeg && mt === 'Foto 2 von 3', { mi, mt });
  // anderes Geraet: Dokumentation nicht im Geraet -> nachladen statt „noch nichts dokumentiert“
  const d = await p.evaluate(async ()=>{ const alt = dokuAusOneDrive; let gefragt = ''; dokuAusOneDrive = async (id)=>{ gefragt = id; const d = { id, fotos: [{ name: 'a.jpg' }, { name: 'b.jpg' }] }; LS.set('doku_' + id, d); return d; };   // wie das echte: legt die Doku im Geraet ab
    try{ const h = dokuKnopfHtml('DANDERS-1'); const t = document.createElement('div'); t.innerHTML = h; document.body.appendChild(t); const vor = t.querySelector('#dokuKurz').textContent;
      await new Promise(r=> setTimeout(r, 80));
      const nach = t.querySelector('#dokuKurz').textContent; t.remove(); LS.set('doku_DANDERS-1', undefined); return { vor, nach, gefragt }; } finally { dokuAusOneDrive = alt; } });
  pr('Dokumentation auf einem anderen Gerät: lädt gleich nach (Anzahl Fotos ohne Antippen)', d.gefragt === 'DANDERS-1' && /wird geladen/.test(d.vor) && /2 Fotos/.test(d.nach), d);
  // Wunsch 02.12.2026: Foto-Symbol auch für Fälle von anderen Geräten (Vermerk DOKU: in Spalte U bzw. Verzeichnis der Dokumentationen)
  const z = await p.evaluate(()=>{
    const v = Array(21).fill(''); v[20] = 'POS:1 | KM:3 | DOKU:D20261201-abcde';
    const ausU = dokuIdFuerRenu('NIRGENDS-1', { z: { v }, name: 'Unbekannt, Uwe', datum: '01.12.2026' });
    const altIdx = LS.get('doku_index', null);
    LS.set('doku_index', { ids: { 'D20261129-xyz12': { n: dokuNameNorm('Müller, Jürgen'), d: '2026-11-30', f: 2 }, 'D20261129-leer0': { n: dokuNameNorm('Leer, Lea'), d: '2026-11-30', f: 0 } } });
    const ausIdx = dokuIdFuerRenu('NIRGENDS-2', { z: { v: Array(21).fill('') }, name: 'Muller, Jurgen', datum: '30.11.2026' });
    const ohneFotos = dokuIdFuerRenu('NIRGENDS-3', { z: { v: Array(21).fill('') }, name: 'Leer, Lea', datum: '30.11.2026' });
    LS.set('doku_index', altIdx);
    let u = ''; try{ u = fallUebersichtsWerte({ art: 'ls', werte: { txtDokuId: 'D20261201-qwert', txtName: 'Test, Tim', txtDatumExcel: '01.12.2026' }, positionen: [] }, 'X1', 10, '01.12.2026', true).spalteU; }catch(e){ u = 'Fehler: ' + e.message; }
    return { ausU, ausIdx, ohneFotos, u };
  });
  pr('Dokumentation zur Rechnung über Vermerk DOKU: in Spalte U, sonst über Name und Datum im Verzeichnis (nur mit Fotos)', z.ausU === 'D20261201-abcde' && z.ausIdx === 'D20261129-xyz12' && z.ohneFotos === '', z);
  pr('Beim Hochladen wird DOKU:<id> in Spalte U vermerkt', /\| DOKU:D20261201-qwert/.test(z.u), z.u);
  // GKV-Verwaltung: Foto-Symbol an Patienten mit Fotos
  const g = await p.evaluate(async ()=>{
    const arr = gkvFaelleLaden(), f = arr.filter(x=> x && x.name && x.name !== GKV_PSEUDO_NAME).sort((a, b)=> (designFallZeit(b) || 0) - (designFallZeit(a) || 0))[0]; if(!f) return { keinFall: true };
    const alt = f.dokuId; f.dokuId = 'DGKV-1'; gkvFaelleSpeichern(arr); LS.set('doku_DGKV-1', { id: 'DGKV-1', fotos: [{ name: 'a.jpg' }] });
    ansichtGkvVerwaltung(); await new Promise(r=> setTimeout(r, 1500));
    const el = document.querySelector('[data-gvfotos="DGKV-1"]'); let geoeffnet = '';
    const zeile = el && el.closest('.gv-fall'), betrag = zeile && zeile.querySelector('.gv-rechts'), einZeilig = !!(betrag && Math.abs(betrag.getBoundingClientRect().top - el.getBoundingClientRect().top) < 20 && betrag.getBoundingClientRect().left > el.getBoundingClientRect().right - 1);
    if(zeile) zeile.scrollIntoView({ block: 'center' }); await new Promise(r=> setTimeout(r, 200));
    window.__gvBild = !!zeile;
    const altA = dokuFotosAnzeigen; dokuFotosAnzeigen = (id)=>{ geoeffnet = id; }; if(el) el.click(); dokuFotosAnzeigen = altA;
    const ansicht = !!document.querySelector('#gesamtListe, #gvListe') && !document.querySelector('#gkvListe');
    f.dokuId = alt; gkvFaelleSpeichern(arr); LS.set('doku_DGKV-1', undefined);
    return { da: !!el, geoeffnet, ansicht, einZeilig };
  });
  pr('GKV-Verwaltung: Foto-Symbol am Patienten, Antippen öffnet die Fotos (nicht den Patienten)', g.da && g.geoeffnet === 'DGKV-1' && g.ansicht, g);
  pr('GKV-Verwaltung: Foto-Symbol vor dem Betrag, in derselben Zeile', g.einZeilig, g);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
