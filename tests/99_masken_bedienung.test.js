// Wuensche 27.12.2026: Datumsfeld einheitlich umrandet, eigene Uhr/eigener Kalender, Ziffernblock beim Geburtsdatum, Tastatur (Weiter-Taste, Leiste
// statt Menue), kein Speichern-Hinweis ohne Aenderung, nach dem Aktualisieren zurueck, Uebergangszeit nach Dienstende, Sterbedatum aus der Zwischenablage
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await p.addInitScript(()=>{ const alt = window.matchMedia.bind(window); window.matchMedia = (q)=> /pointer: coarse/.test(q) ? { matches: true, addEventListener(){}, addListener(){}, removeEventListener(){} } : alt(q); });
  await oeffnen(p, basis); await appLaeuft(p); await p.evaluate(()=>{ demoDienstAn = 'aus'; LS.set('seitenhilfe', false); });   // ohne Beispielrechnungen des laufenden Dienstes und ohne Einfuehrung
  const Z = process.env.ZIEL, bild = (n)=> Z ? p.screenshot({ path: Z + '/' + n + '.png' }) : null, warte = (ms)=> p.waitForTimeout(ms);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); LS.set('live_dienst', null); window.gkvStartGeoHolen = async ()=> null; window.gkvLuftlinie = async ()=> ({ fehler: 'aus' }); window.dienstZuordnungKlaeren = async ()=> ''; });
  // --- Datumsfeld
  await p.evaluate(()=> ansichtGkv()); await warte(800); await p.focus('#gkvDatumText'); await warte(100);
  const f = await p.evaluate(()=>{ const i = document.getElementById('gkvDatumText'), d = i.closest('.dz-feld'), c = getComputedStyle(d); return { feld: c.outlineStyle + c.outlineWidth, innen: getComputedStyle(i).outlineStyle, strich: !!d.querySelector('.dz-strich') }; });
  pr('Datumsfeld: im Fokus ganz umrandet, kein Strich vor dem Symbol', f.feld === 'solid2px' && f.innen === 'none' && !f.strich, f);
  // --- Uhr
  await p.fill('#gkvZeitText', '23:43'); await p.click('.dz-feld[data-dztyp=zeit] .dz-symbol'); await p.waitForSelector('.dzw-blatt'); await warte(150); await bild('uhr'); if(Z){ await p.evaluate(()=> document.body.classList.add('dunkel')); await bild('uhr_dunkel'); await p.evaluate(()=> document.body.classList.remove('dunkel')); }
  const tipp = async (x, y)=>{ const b = await p.locator('.dzw-blatt').boundingBox(); await p.mouse.click(b.x + b.width * (130 + x) / 260, b.y + b.height * (130 + y) / 260); await warte(250); };
  const kopf = ()=> p.evaluate(()=> document.querySelector('.dzw-kopf').textContent);
  const u0 = await kopf(); await tipp(63, 0); const u1 = await kopf(); await tipp(0, 103); const u2 = await kopf(); await bild('uhr_minuten');
  await p.click('.dzw-kopf [data-w="h"]'); await tipp(103, 0); const u3 = await kopf(); await tipp(103, 0);
  const knoepfe = await p.evaluate(()=> [...document.querySelectorAll('.dzw-stapel button')].map((b)=> Math.round(b.getBoundingClientRect().top)));
  await p.click('.dzw [data-w="ok"]'); await warte(200); const uz = await p.evaluate(()=> [document.getElementById('gkvZeit').value, document.getElementById('gkvZeitText').value]);
  pr('Uhr: innerer Ring 15 Uhr, äußerer 3 Uhr, danach Minuten; Knöpfe untereinander; Wert landet im Feld', u0 === '23:43' && u1 === '15:43' && u2 === '15:30' && u3 === '03:30' && uz.join() === '03:15,03:15' && knoepfe[0] < knoepfe[1] && knoepfe[1] < knoepfe[2], { u0, u1, u2, u3, uz, knoepfe });
  await p.click('.dz-feld[data-dztyp=zeit] .dz-symbol'); await p.waitForSelector('.dzw'); await p.evaluate(()=> history.back()); await warte(400);
  pr('Zurück-Taste schließt nur die Uhr', await p.evaluate(()=> !document.querySelector('.dzw') && !!document.getElementById('gkvZeit') && document.getElementById('gkvZeit').value === '03:15'));
  // --- Kalender
  await p.fill('#gkvDatumText', '27.12.2026'); await p.click('.dz-feld[data-dztyp=datum] .dz-symbol'); await p.waitForSelector('.dzw-tage'); await warte(150); await bild('kalender'); if(Z){ await p.evaluate(()=> document.body.classList.add('dunkel')); await bild('kalender_dunkel'); await p.evaluate(()=> document.body.classList.remove('dunkel')); }
  const k0 = await p.evaluate(()=> ({ an: document.querySelector('.dzw-tage .an').textContent, erster: [...document.querySelector('.dzw-tage').children].findIndex((e)=> e.dataset && e.dataset.t) - 7, breit: document.querySelector('.dzw-karte').getBoundingClientRect().width }));
  await p.click('.dzw [data-w="m-"]'); await p.click('.dzw [data-t="2026-11-30"]'); await p.click('.dzw [data-w="ok"]'); await warte(200); const kd = await p.evaluate(()=> [document.getElementById('gkvDatum').value, document.getElementById('gkvDatumText').value]);
  pr('Kalender: groß, Montag zuerst, Monat blättern, Wert landet im Feld', k0.an === '27' && k0.erster === 1 && k0.breit >= 370 && kd.join() === '2026-11-30,30.11.2026', { k0, kd });
  // --- Geburtsdatum
  const g = await p.evaluate(()=> document.getElementById('gkvGeb').inputMode); await p.fill('#gkvGeb', '03121950'); await p.locator('#gkvGeb').blur(); const gw = await p.inputValue('#gkvGeb');
  await p.evaluate(()=>{ gkvEntwurf = null; ansichtMaske('ls'); }); await warte(700); const gl = await p.evaluate(()=> [document.getElementById('txtGeda').inputMode]); await p.evaluate(()=> ansichtMaske('pt')); await warte(500); gl.push(await p.evaluate(()=> document.getElementById('txtGeda').inputMode));
  await p.fill('#txtGeda', '03121950'); await p.locator('#txtGeda').blur(); const gp = await p.inputValue('#txtGeda');
  pr('Geburtsdatum: Ziffernblock in GKV, LS und PT; 03121950 wird 03.12.1950', g === 'numeric' && gl.join() === 'numeric,numeric' && gw === '03.12.1950' && gp === '03.12.1950', { g, gl, gw, gp });
  // --- Tastatur
  await p.evaluate(()=>{ try{ maskenEntwuerfe.pt = null; }catch(_){} gkvEntwurf = null; ansichtGkv(); }); await warte(800); await p.click('#gkvName'); await warte(100);
  const hint = await p.evaluate(()=> document.getElementById('gkvName').getAttribute('enterkeyhint')); await p.keyboard.type('Muster, Eva'); await p.keyboard.press('Enter'); await warte(200); const naechst = await p.evaluate(()=> document.activeElement.id);
  await p.setViewportSize({ width: 412, height: 520 }); await warte(400); await bild('tastatur');
  const t = await p.evaluate(()=>{ const l = document.querySelector('.gkv-summe-leiste'), r = l.getBoundingClientRect(), n = document.getElementById('dsGlobalNav'); return { nav: n ? getComputedStyle(n).display : 'none', unten: Math.round(window.innerHeight - r.bottom), pfeile: [...l.querySelectorAll('[data-tnav]')].filter((b)=> b.offsetParent).length, hoehe: Math.round(r.height), frei: Math.round(r.top - document.activeElement.getBoundingClientRect().bottom) }; });
  await p.click('.tast-nav [data-tnav="1"]'); await warte(150); const vor = await p.evaluate(()=> document.activeElement.id); await p.click('.tast-nav [data-tnav="-1"]'); await p.click('.tast-nav [data-tnav="-1"]'); await warte(150); const zur = await p.evaluate(()=> document.activeElement.id);
  pr('Tastatur: „Weiter“ springt ins nächste Feld', hint === 'next' && naechst === 'gkvGeb', { hint, naechst });
  pr('Tastatur offen: Menüleiste weg, Speichern-Leiste direkt darüber mit ‹ › zum Springen', t.nav === 'none' && Math.abs(t.unten) <= 1 && t.pfeile === 2 && t.hoehe < 64 && t.frei >= 8 && vor === 'gkvAdresse' && zur === 'gkvName', { t, vor, zur });
  await p.setViewportSize({ width: 412, height: 915 }); await warte(300); pr('Tastatur zu: Menüleiste wieder da', await p.evaluate(()=> getComputedStyle(document.getElementById('dsGlobalNav')).display !== 'none'));
  // --- Verlassen ohne Aenderung
  for(const art of ['ls', 'pt']){
    await p.evaluate((art)=>{ gkvEntwurf = null; const arr = ladeFaelle(art); let i = arr.findIndex((f)=> f.rechnungsnummer || f.hochgeladen); if(i < 0){ const f = JSON.parse(JSON.stringify(arr[0])); f.rechnungsnummer = 'TEST-1'; arr.push(f); speichereFaelle(art, arr); i = arr.length - 1; } window.__i = i; ansichtFahrtenbuch(); }, art); await warte(700);
    await p.evaluate((art)=>{ window.__z = 0; fallHerkunft = ()=>{ window.__z++; ansichtStart(); }; ansichtMaske(art, window.__i); }, art); await warte(900);
    // die App fuellt selbst noch etwas nach
    await p.evaluate(()=>{ document.getElementById('txtKm').value = '12,3'; document.getElementById('txtPAdresse1').value += ' '; });
    await p.click('#txtName'); await warte(100); await p.evaluate(()=> aktuellerZurueckHandler()); await warte(200);
    const ohne = await p.evaluate(()=> ({ weg: window.__z, warn: /nicht gespeichert/.test((document.getElementById('allgemeinerHinweis') || {}).textContent || '') }));
    await p.evaluate((art)=>{ window.__z = 0; fallHerkunft = ()=>{ window.__z++; ansichtStart(); }; ansichtMaske(art, window.__i); }, art); await warte(900);
    await p.click('#txtName'); await p.keyboard.type('x'); await p.evaluate(()=> aktuellerZurueckHandler()); await warte(200);
    const mit = await p.evaluate(()=> ({ weg: window.__z, warn: /nicht gespeichert/.test((document.getElementById('allgemeinerHinweis') || {}).textContent || '') }));
    pr(art.toUpperCase() + ': nichts geändert -> ohne Rückfrage zurück; geändert -> Rückfrage', ohne.weg === 1 && !ohne.warn && mit.weg === 0 && mit.warn, { ohne, mit });
  }
  // --- Aktualisieren schliesst den Fall
  await p.evaluate(()=>{ window.fahrtenbuchEintragen = async ()=> ({ zeile: 42, blatt: '' }); msGraphStatus = 'angemeldet'; ansichtGkvVerwaltung(); }); await warte(900);
  await p.evaluate(()=> window.scrollTo(0, 300)); await warte(150); const y0 = await p.evaluate(()=> Math.round(window.scrollY));
  const id = await p.evaluate(()=>{ const f = gkvFaelleLaden().slice(-60).reverse().find((x)=> !x.sammel && x.zeit && x.positionen && x.positionen.length);   /* die Demo hat mehr als 200 Faelle, aeltere werden gekappt */ scrollStandMerken(); fallHerkunft = ()=> ansichtGkvVerwaltung(); ansichtGkv(f.id); return f.id; }); await warte(900);
  await p.click('#gkvName'); await p.keyboard.type('x'); await warte(700); await p.click('#gkvSpeichern'); await warte(1800);
  const a = await p.evaluate(()=> ({ titel: document.getElementById('titel').textContent, maske: !!document.getElementById('gkvSpeichern'), y: Math.round(window.scrollY), toast: (document.getElementById('appToast') || {}).textContent }));
  pr('GKV: „Aktualisieren“ schließt den Fall und führt an dieselbe Stelle zurück', !a.maske && a.titel === 'Rechnungsverwaltung' && Math.abs(a.y - y0) <= 3 && /^Aktualisiert/.test(a.toast || ''), { id, y0, a });
  await p.evaluate(()=> ansichtStart()); await warte(500); await p.evaluate((id)=> ansichtGkv(id), id); await warte(900); await p.click('#gkvName'); await p.keyboard.type('y'); await warte(700); await p.click('#gkvSpeichern'); await warte(1200);
  pr('… von der Startseite aus zurück zur Startseite', await p.evaluate(()=> aktuelleAnsichtIstHauptbildschirm && !document.getElementById('gkvSpeichern')));
  for(const [woher, ziel] of [['Fahrtenbuch', 'fb'], ['Startseite', 'start']]){
    await p.evaluate(async (ziel)=>{ window.betaFaelleHochladen = async ()=>{}; window.ibanFehlt = ()=> false; window.betaGesamtAktiv = ()=> true; ansichtStart(); await new Promise((ok)=> setTimeout(ok, 300)); window.__z = 0; if(ziel === 'fb') fallHerkunft = ()=>{ window.__z++; ansichtFahrtenbuch(); }; ansichtMaske('pt', window.__i); }, ziel); await warte(900);
    await p.click('#txtName'); await p.keyboard.type('z'); await warte(200); await p.click('#btnSpeichern'); await warte(300); if(await p.evaluate(()=> !!document.getElementById('btnSpeichern'))) await p.click('#btnSpeichern'); await warte(900);
    const r = await p.evaluate(()=> ({ z: window.__z, maske: !!document.getElementById('btnSpeichern'), start: aktuelleAnsichtIstHauptbildschirm, hin: (document.getElementById('allgemeinerHinweis') || {}).textContent }));
    pr('PT: „Aktualisieren“ führt zurück (' + woher + ')', !r.maske && (ziel === 'fb' ? r.z === 1 : r.start), r);
  }
  // --- Uebergangszeit
  const d = await p.evaluate(()=>{ const z2 = (n)=> String(n).padStart(2, '0'), alt = Date.now, erg = {}; const setze = (h, m)=>{ const t = new Date(2026, 11, 28, h, m).getTime(); Date.now = ()=> t; };
    const f = (o)=>{ LS.set('live_dienst', o); const v = dienstZeitVorgabe(); return v ? v.getDate() + '. ' + z2(v.getHours()) + ':' + z2(v.getMinutes()) : null; }, s = { datum: '2026-12-28', von: '16:00', bis: '23:00', art: 'Fahrdienst' }, n = { datum: '2026-12-27', von: '19:00', bis: '07:00', art: 'Fahrdienst' };
    setze(22, 50); erg.im = f(s); setze(23, 2); erg.kurz = f(s); setze(23, 58); erg.fast = f(s); setze(15, 55); erg.vor = f(s); setze(7, 10); erg.nacht = f(n); setze(8, 5); erg.spaet = f(n); Date.now = alt; LS.set('live_dienst', null); return erg; });
  pr('Übergangszeit: bis 60 min nach Dienstende die letzte Dienstminute, danach leer', d.im === '28. 22:50' && d.kurz === '28. 22:59' && d.fast === '28. 22:59' && d.vor === null && d.nacht === '28. 06:59' && d.spaet === null, d);
  // --- Sterbedatum
  const st = await p.evaluate(()=>{ const b = (h, m)=> new Date(2026, 11, 28, h, m), t = (x, z, bz)=>{ const e = sterbedatumErmitteln(x, z, bz); return e && e.datum + (e.abgeleitet ? ' a' : ''); };
    return [t('Tod festgestellt um 23:40 Uhr', '23:40', b(1, 15)), t('Tod festgestellt um 00:40 Uhr', '00:40', b(1, 15)), t('Todeszeit 26.12.2026 um 22:10 Uhr', '22:10', b(9, 0)), t('verstorben 21:00 Uhr, geb. 03.12.1950', '21:00', b(22, 0)), t('Todeszeit: 27.12. 23:10 Uhr', '23:10', b(2, 0))]; });
  pr('Sterbedatum: aus dem Text, sonst aus der Uhrzeit (Vortag bei Dienst über Mitternacht), Geburtsdatum zählt nicht', st.join('|') === '27.12.2026 a|28.12.2026 a|26.12.2026|28.12.2026 a|27.12.2026', st);
  const zw = await p.evaluate(async ()=>{ try{ maskenEntwuerfe.ls = null; }catch(_){} ansichtMaske('ls'); await new Promise((ok)=> setTimeout(ok, 700)); const s = (id, v)=>{ const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }; s('txtDatumExcel', '28.12.2026'); s('txtZeitLS', '01:15');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async ()=> 'Name: Muster, Eva\nGeb.: 03.12.1950\nTod festgestellt um 23:40 Uhr', writeText: async ()=>{} } }); document.getElementById('btnZwischenablage').click(); await new Promise((ok)=> setTimeout(ok, 600)); return [document.getElementById('txtSterbedatum').value, document.getElementById('txtTodeszeit').value, document.getElementById('txtGeda').value]; });
  pr('Zwischenablage: Sterbedatum und Uhrzeit eingetragen', zw.join() === '27.12.2026,23:40,03.12.1950', zw);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
