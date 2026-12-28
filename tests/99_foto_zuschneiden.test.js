// Wunsch 27.12.2026: nach der Aufnahme gleich „Zuschneiden“; erneutes Zuschneiden beginnt am Original mit dem bisherigen Ausschnitt
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 860 });
  await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(600);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); });
  // 800 x 400: vier Farbfelder, damit Lage und Drehung pruefbar sind
  const bild = Buffer.from(await p.evaluate(()=>{ const c = document.createElement('canvas'); c.width = 800; c.height = 400; const g = c.getContext('2d'); [['#c00000', 0, 0], ['#00c000', 400, 0], ['#0000c0', 0, 200], ['#c0c000', 400, 200]].forEach(([f, x, y])=>{ g.fillStyle = f; g.fillRect(x, y, 400, 200); }); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  const datei = { name: 'k.png', mimeType: 'image/png', buffer: bild };
  await p.evaluate(()=>{ dokuOeffnen({ id: 'DZ1', name: 'Test, Anna', datum: '2026-12-27', zeit: '10:00', artText: 'Test' }); });
  await p.waitForSelector('#dokuKamera', { state: 'attached' });
  const fotos = ()=> p.evaluate(()=> (LS.get('doku_DZ1', null) || {}).fotos || []);
  const stand = (i)=> p.evaluate(async (i)=>{ const f = LS.get('doku_DZ1', null).fotos[i], bm = await createImageBitmap(await dokuDb.holen('DZ1/' + f.name)); const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const g = c.getContext('2d'); g.drawImage(bm, 0, 0);
    const farbe = (x, y)=>{ const q = g.getImageData(Math.floor(x * bm.width), Math.floor(y * bm.height), 1, 1).data; return (q[0] > 100 ? 'r' : '') + (q[1] > 100 ? 'g' : '') + (q[2] > 100 ? 'b' : ''); };
    return { w: bm.width, h: bm.height, ecken: [farbe(.03, .03), farbe(.97, .03), farbe(.03, .97), farbe(.97, .97)].join(' '), f }; }, i);
  const rahmen = ()=> p.evaluate(()=>{ const r = document.querySelector('.dg-schnitt .l').getBoundingClientRect(), b = document.querySelector('.doku-gross img').getBoundingClientRect(); const z = (x)=> Math.round(x * 100) / 100; return { x: z((r.left - b.left) / b.width), y: z((r.top - b.top) / b.height), w: z(r.width / b.width), h: z(r.height / b.height), bild: z(b.width / b.height) }; });
  // Zuschneiden geht seit 28.12.2026 über die Kanten (Ecken entzerren): 'se' = rechte Kante um dx, untere um dy
  const zieh = async (ecke, dx, dy)=>{ for(const [k, x, y] of [[ecke[1], dx, 0], [ecke[0], 0, dy]]){ const e = await p.evaluate((k)=>{ const r = document.querySelector('.dg-schnitt [data-e="' + k + '"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, k); await p.mouse.move(e.x, e.y); await p.mouse.down(); await p.mouse.move(e.x + x, e.y + y, { steps: 5 }); await p.mouse.up(); } };
  const nah = (a, b)=> ['x', 'y', 'w', 'h'].every((n)=> Math.abs(a[n] - b[n]) <= 0.02);
  const auf = async (i)=>{ await p.waitForFunction((i)=>{ const e = document.querySelector('.doku-foto[data-foto="' + i + '"]'); return e && e.dataset.url; }, i); await p.click('.doku-foto[data-foto="' + i + '"]'); await p.waitForSelector('.doku-gross img'); await p.waitForTimeout(300); };
  const zu = async ()=>{ await p.click('[data-dg="zu"]'); await p.waitForFunction(()=> !document.querySelector('.doku-gross')); await p.waitForTimeout(700); };
  // Galerie: nichts Neues
  await p.setInputFiles('#dokuGalerie', datei); await p.waitForTimeout(1200);
  pr('Aus der Galerie: keine Zuschneide-Ansicht', (await fotos()).length === 1 && await p.evaluate(()=> !document.querySelector('.doku-gross')));
  // Aufnahme
  await p.setInputFiles('#dokuKamera', datei); await p.waitForSelector('.dg-schnitt'); await p.waitForTimeout(300);
  const orig = ()=> p.evaluate(()=> !document.querySelector('[data-dg="original"]').disabled);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/foto_neu.png' });
  const k = await p.evaluate(()=>{ const s = document.querySelector('.dg-schnitt .l').getBoundingClientRect(); return { unten: [...document.querySelectorAll('.dg-neu .dg-k')].map((b)=> b.textContent.trim()), kamera: !!document.querySelector('.dg-neu input[capture]'), links: s.left, breit: [...document.querySelectorAll('.doku-gross .dg-k:not([hidden])')].every((e)=> e.getBoundingClientRect().right <= 412) }; });
  pr('Nach der Aufnahme: Rahmen sofort da, unten „Weiteres Foto“ und „Fertig“, schon gespeichert, Abstand zum Bildschirmrand', /Weiteres Foto\|Fertig$/.test(k.unten.join('|')) && k.kamera && k.links >= 24 && k.breit && (await fotos()).length === 2, k);
  const o0 = await orig(); await zieh('se', -90, -40); const o1 = await orig(); await p.click('[data-dg="rechts"]'); await p.waitForTimeout(100); await p.waitForSelector('.dg-schnitt'); await p.waitForTimeout(200); const gd = await rahmen(); await p.click('[data-dg="original"]'); await p.waitForTimeout(100); await p.waitForSelector('.dg-schnitt'); await p.waitForTimeout(200); const zr = await rahmen();
  pr('„Original“ ist gleich da: gesperrt, solange nichts geändert ist, setzt Rahmen und Drehung zurück', !o0 && o1 && gd.bild < 0.6 && gd.w < 0.95 && nah(zr, { x: 0, y: 0, w: 1, h: 1 }) && Math.abs(zr.bild - 2) < 0.03 && !(await orig()), { o0, o1, gd, zr });
  await zieh('nw', 60, 30); await zieh('se', -110, -45);
  const r1 = await rahmen(); await p.setInputFiles('.dg-neu input[capture]', datei);
  await p.waitForFunction(()=> /Foto 3 von 3/.test((document.querySelector('.dg-titel') || {}).textContent || '') && document.querySelector('.dg-schnitt')); await p.waitForTimeout(200);
  pr('„Weiteres Foto“: das erste ist zugeschnitten gespeichert, das zweite gleich offen', (await fotos()).length === 3 && !!(await stand(1)).f.stand);
  await p.click('[data-dg="fertig"]'); await p.waitForFunction(()=> !document.querySelector('.doku-gross')); await p.waitForTimeout(700); const dr = await stand(2);
  pr('„Fertig“ ohne Zuschneiden: Foto bleibt unverändert', dr.w === 800 && dr.h === 400 && !dr.f.original && !dr.f.bearbeitet, dr);
  const a = await stand(1);
  pr('Zuschnitt gespeichert, Original gesichert', Math.abs(a.w - r1.w * 800) <= 12 && Math.abs(a.h - r1.h * 400) <= 12 && !!a.f.original && nah(a.f.stand.schnitt, r1), { r1, a });
  // erneut: ganzes Original, alter Ausschnitt markiert
  await auf(1); await p.click('[data-dg="schnitt"]'); await p.waitForSelector('.dg-schnitt'); const r2 = await rahmen();
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/foto_erneut.png' });
  pr('Erneut zuschneiden: ganzes Original mit dem bisherigen Ausschnitt', nah(r2, r1) && Math.abs(r2.bild - 2) < 0.03, { r1, r2 });
  await p.click('[data-dg="abbruch"]'); await p.waitForTimeout(300); const wieder = await p.evaluate(()=>{ const i = document.querySelector('.doku-gross img'); return i.naturalWidth; }); await zu();
  pr('Abbrechen zeigt wieder das zugeschnittene Foto, nichts geändert', Math.abs(wieder - a.w) <= 1 && (await stand(1)).f.bearbeitet === a.f.bearbeitet, wieder);
  await auf(1); await p.click('[data-dg="schnitt"]'); await p.waitForSelector('.dg-schnitt'); await zieh('se', 80, 30); const r3 = await rahmen(); await p.click('[data-dg="ok"]'); await p.waitForTimeout(400); await zu(); const c = await stand(1);
  pr('Der Ausschnitt lässt sich wieder vergrößern', r3.w > r1.w + 0.1 && c.w > a.w + 60 && nah(c.f.stand.schnitt, r3), { r3, c });
  // drehen nach dem Zuschneiden: Ausschnitt dreht mit
  await auf(1); await p.click('[data-dg="rechts"]'); await p.waitForTimeout(500); await zu(); const g = await stand(1);
  const dreh = c.ecken.split(' '); pr('Drehen nimmt den Ausschnitt mit', Math.abs(g.w - c.h) <= 1 && Math.abs(g.h - c.w) <= 1 && g.ecken === [dreh[2], dreh[0], dreh[3], dreh[1]].join(' '), { c, g });
  await auf(1); await p.click('[data-dg="schnitt"]'); await p.waitForSelector('.dg-schnitt'); const r4 = await rahmen(); await p.click('[data-dg="abbruch"]');
  pr('Gedreht erneut zuschneiden: gedrehtes Original, Ausschnitt an der richtigen Stelle', Math.abs(r4.bild - 0.5) < 0.02 && nah(r4, { x: 1 - r3.y - r3.h, y: r3.x, w: r3.h, h: r3.w }), { r3, r4 });
  await p.click('[data-dg="links"]'); await p.waitForTimeout(400); await zu(); const l = await stand(1);
  pr('Links zurückgedreht: wieder wie vorher', l.w === c.w && l.h === c.h && l.ecken === c.ecken, { c, l });
  // Foto aus einer aelteren Version (Original da, Ausschnitt unbekannt) und ohne erreichbares Original
  await p.evaluate(()=>{ const d = LS.get('doku_DZ1', null); return d; });
  const alt = await p.evaluate(async ()=>{ const f = LS.get('doku_DZ1', null).fotos[1], b = await dokuDb.holen('DZ1/' + f.name), o = await dokuDb.holen('DZ1/' + f.original); const gross = ()=>{ const i = document.querySelector('.doku-gross img'); return i.naturalWidth; }; const warte = (ms)=> new Promise((ok)=> setTimeout(ok, ms)); const aus = {};
    let e = dokuBildBearbeiten(b, 'x', true, { original: async ()=> o }); await warte(300); document.querySelector('[data-dg="schnitt"]').click(); await warte(500); aus.altBreite = gross(); document.querySelector('[data-dg="abbruch"]').click(); document.querySelector('[data-dg="zu"]').click(); aus.altErg = await e;
    e = dokuBildBearbeiten(b, 'x', true, { stand: f.stand, original: async ()=> null }); await warte(300); document.querySelector('[data-dg="schnitt"]').click(); await warte(500); aus.ohneBreite = gross(); document.querySelector('[data-dg="ok"]').click(); await warte(500); document.querySelector('[data-dg="zu"]').click(); const r = await e; aus.stand = r.stand.schnitt; aus.vor = f.stand.schnitt; return aus; });
  pr('Älteres Foto: beginnt am Original', alt.altBreite === 800 && alt.altErg === null, alt);
  pr('Original nicht erreichbar: schneidet das jetzige Foto, der Ausschnitt bleibt aufs Original bezogen', alt.ohneBreite === c.w && Math.abs(alt.stand.w - alt.vor.w * 0.84) < 0.01 && Math.abs(alt.stand.x - (alt.vor.x + alt.vor.w * 0.08)) < 0.01, alt);
  // ganzer Rahmen = zurueck zum Original
  await auf(1); await p.click('[data-dg="schnitt"]'); await p.waitForSelector('.dg-schnitt'); await zieh('se', 500, 500); await zieh('nw', -500, -500); await p.click('[data-dg="ok"]'); await p.waitForTimeout(400); await zu(); const v = await stand(1);
  pr('Rahmen ganz aufgezogen: wieder das Original, Sicherung entfernt', v.w === 800 && v.h === 400 && !v.f.original && !v.f.stand, v);
  // Zurueck-Taste schliesst zuerst das Foto
  await auf(1); await p.evaluate(()=> history.back()); await p.waitForTimeout(600);
  const z = await p.evaluate(()=> ({ foto: !!document.querySelector('.doku-gross'), doku: !!document.querySelector('.doku-overlay') }));
  pr('Zurück-Taste schließt zuerst das Foto, die Dokumentation bleibt offen', !z.foto && z.doku, z);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
