// Foto-Symbol in der Rechnungsverwaltung oeffnet die Fotodokumentation (Wunsch 31.12.2026, vorher Bildbetrachter);
// Dokumentation auf anderen Geraeten laedt nach, statt „nichts dokumentiert“ zu zeigen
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
  // Wunsch 31.12.2026: das Symbol oeffnet die Fotodokumentation, keinen eigenen Bildbetrachter
  await p.evaluate(()=>{ document.querySelector('[data-akt="fotos"]').click(); });
  await p.waitForFunction(()=> document.querySelectorAll('.doku-overlay .doku-foto[data-url]').length === 3, null, { timeout: 8000 }).catch(()=>{});
  const b = await p.evaluate(()=>{ const ov = document.querySelector('.doku-overlay'); return { offen: !!ov, fotos: ov ? ov.querySelectorAll('.doku-foto[data-url]').length : 0, notizen: !!(ov && ov.querySelector('textarea')), name: ov ? ov.querySelector('.nfp-kopf small').textContent : '', betrachter: !!document.getElementById('dokuFotoAnsicht') }; });
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/doku_fotos.png' });
  pr('Foto-Symbol öffnet die Fotodokumentation mit allen Fotos und Notizen, keinen Bildbetrachter', b.offen && b.fotos === 3 && b.notizen && b.name.length > 2 && !b.betrachter, b);
  await p.evaluate(()=> document.querySelector('.doku-overlay .doku-foto').click()); await p.waitForTimeout(500);
  const gr = await p.evaluate(()=>{ const w = document.querySelector('.doku-gross'), t = w && w.querySelector('.dg-titel').textContent; if(w) w.querySelector('[data-dg="zu"]').click(); return t; });
  pr('Foto antippen vergrößert es wie gewohnt', gr === 'Foto 1 von 3', gr);
  await p.evaluate(()=> document.querySelector('.doku-overlay .nfp-zu').click()); await p.waitForTimeout(500);
  const zl = await p.evaluate(()=> ({ zu: !document.querySelector('.doku-overlay'), liste: !!document.querySelector('.wisch-huelle [data-akt="fotos"]') }));
  pr('Zurück führt wieder in die Rechnungsverwaltung', zl.zu && zl.liste, zl);
  // schon hochgeladen und nur angesehen: kein erneutes Speichern; geaendert: speichert, vorhandene Angaben bleiben
  const an = await p.evaluate(async ()=>{ const w = (ms)=> new Promise((o)=> setTimeout(o, ms)), d0 = dokuLaden('DTEST-1'); d0.fotos.forEach((f)=>{ f.oben = true; }); d0.name = 'Eigener, Name'; d0.artText = 'GKV-Patient'; dokuSpeichernLokal(d0); const vor = JSON.stringify(dokuLaden('DTEST-1'));
    qdDokuOeffnen('DTEST-1', { name: 'Anderer, Name', art: 'pt' }); await w(400); document.querySelector('.doku-overlay .nfp-zu').click(); await w(300); const gleich = JSON.stringify(dokuLaden('DTEST-1')) === vor, zu = !document.querySelector('.doku-overlay');
    qdDokuOeffnen('DTEST-1', { name: 'Anderer, Name', art: 'pt' }); await w(400); const t = document.querySelector('.doku-overlay textarea'); t.value = 'Notiz neu'; t.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.doku-overlay .nfp-zu').click(); await w(500);
    const d1 = dokuLaden('DTEST-1'); return { gleich, zu, notiz: d1.notizen, name: d1.name, art: d1.artText, offen: !!document.querySelector('.doku-overlay') }; });
  pr('Nur angesehen: schließt ohne Speichern; geändert: gespeichert, Name und Art der Doku bleiben', an.gleich && an.zu && an.notiz === 'Notiz neu' && an.name === 'Eigener, Name' && an.art === 'GKV-Patient' && !an.offen, an);
  const ne = await p.evaluate(async ()=>{ const alt = dokuAusOneDrive; dokuAusOneDrive = async ()=> null; try{ await qdDokuOeffnen('DWEG-1', { name: 'Weg, Willi', art: 'ls' }); return { offen: !!document.querySelector('.doku-overlay'), lokal: !!dokuLaden('DWEG-1') }; } finally { dokuAusOneDrive = alt; } });
  pr('Dokumentation nicht erreichbar: Hinweis statt leerer Doku (die würde die vorhandene überschreiben)', !ne.offen && !ne.lokal, ne);
  // Querformat: Knopf „Fotos“ neben „PDF ansehen“ und „Bearbeiten“
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(600);
  await p.evaluate(()=> ansichtRechnungenGesamt()); await p.waitForTimeout(1200);
  const q = await p.evaluate(()=>{ const s = document.querySelector('[data-akt="fotos"]'); s.closest('.fall-zeile').querySelector('.inhalt').click(); return [...document.querySelectorAll('.quer-detail button')].map(b=> b.textContent.trim()); });
  pr('Querformat: in den Details Knöpfe Bearbeiten, PDF ansehen und Dokumentation', q.includes('Bearbeiten') && q.includes('PDF ansehen') && q.includes('Dokumentation') && !q.includes('Fotos'), q);
  // Wunsch 02.12.2026: im Querformat Vorschaubilder rechts unter den Knoepfen; Antippen oeffnet die Dokumentation
  await p.waitForFunction(()=> [...document.querySelectorAll('#qdFotos img')].filter(i=> i.naturalWidth > 0).length === 3, null, { timeout: 6000 }).catch(()=>{});
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/doku_quer_details.png' });
  const qf = await p.evaluate(()=>{ const box = document.getElementById('qdFotos'), kn = document.querySelector('.quer-detail .qd-knoepfe'); const i0 = box && box.querySelector('.doku-mini img'), r0 = i0 && i0.getBoundingClientRect();
    return { format: r0 ? Math.round(r0.width / r0.height * 10) / 10 : 0, n: box ? box.querySelectorAll('.doku-mini img').length : 0, unter: !!(box && kn && box.getBoundingClientRect().top >= kn.getBoundingClientRect().bottom - 1) }; });
  await p.evaluate(()=> document.querySelectorAll('#qdFotos .doku-mini')[2].click()); await p.waitForTimeout(500);
  const qt = await p.evaluate(async ()=>{ const ov = document.querySelector('.doku-overlay'), n = ov ? ov.querySelectorAll('.doku-foto').length : 0; if(ov) ov.querySelector('.nfp-zu').click(); await new Promise((o)=> setTimeout(o, 400)); return n; });
  pr('Querformat: Vorschaubilder unter den Knöpfen im Format des Fotos (3:2, nicht quadratisch); Antippen öffnet die Dokumentation', qf.n === 3 && qf.unter && qf.format === 1.5 && qt === 3, { qf, qt });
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
  const mt = await p.evaluate(()=>{ let n = 0; document.querySelector('#testDoku #btnDoku').onclick = ()=> n++; document.querySelectorAll('#dokuMinis .doku-mini')[1].click(); document.getElementById('testDoku').remove(); return n; });
  pr('Dokumentations-Knopf zeigt Vorschaubilder; Antippen öffnet wie der Knopf die Dokumentation', mi.n === 3 && mi.bilder === 3 && mi.optWeg && mt === 1, { mi, mt });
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
    if(el) el.click(); await new Promise(r=> setTimeout(r, 500)); { const ov = document.querySelector('.doku-overlay'); if(ov){ geoeffnet = 'DGKV-1'; ov.querySelector('.nfp-zu').click(); await new Promise(r=> setTimeout(r, 400)); } }
    const ansicht = !!document.querySelector('#gesamtListe, #gvListe') && !document.querySelector('#gkvListe');
    f.dokuId = alt; gkvFaelleSpeichern(arr); LS.set('doku_DGKV-1', undefined);
    return { da: !!el, geoeffnet, ansicht, einZeilig };
  });
  pr('GKV-Verwaltung: Foto-Symbol am Patienten, Antippen öffnet die Dokumentation (nicht den Patienten)', g.da && g.geoeffnet === 'DGKV-1' && g.ansicht, g);
  pr('GKV-Verwaltung: Foto-Symbol vor dem Betrag, in derselben Zeile', g.einZeilig, g);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
