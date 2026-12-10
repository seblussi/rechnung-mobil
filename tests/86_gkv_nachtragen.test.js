// Wunsch 10.12.2026: GKV-Fall „nicht eingetragen“ in der Verwaltung antippen -> Grund sehen und erneut eintragen.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); try{ betaOverlay.schliessen(); }catch(_){}
    window.__eingetragen = []; window.fahrtenbuchEintragen = async (o)=>{ window.__eingetragen.push(o.name); return { zeile: 42, blatt: 'Dez' }; };
    try{ msGraphStatus = 'angemeldet'; }catch(_){}
    const a = gkvFaelleLaden(); a.push({ id: 'gn1', name: 'Nachtrag, Nora', datum: liveIso(new Date()), zeit: '10:00', positionen: [{ gop: '01210', anz: 1 }], euro: 20.5, status: 'offen', dienst: 'D1', fehler: 'Datei war gesperrt' });
    gkvFaelleSpeichern(a); ansichtGkvVerwaltung(); });
  await p.waitForSelector('[data-gvnach="gn1"]', { timeout: 15000 }).catch(()=>{});
  const vor = await p.evaluate(()=>{ const l = document.querySelector('[data-gvnach="gn1"]'); return { da: !!l, title: l ? l.title : '', info: !!document.querySelector('[data-gvnachalle]') }; });
  pr('„nicht eingetragen“ antippbar, Grund im Hinweis, Infozeile antippbar', vor.da && /gesperrt/.test(vor.title) && vor.info, vor);
  if(B){ await p.evaluate(()=> document.querySelector('[data-gvnach="gn1"]').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: B + '/gkv_nicht_eingetragen.png' }); }
  const antwort = async (knopf)=>{ await p.waitForSelector('.beta-overlay.aktiv', { timeout: 10000 }); const t = await p.evaluate(()=> document.querySelector('.beta-overlay.aktiv').innerText);
    await p.locator('.beta-overlay.aktiv button', { hasText: knopf }).first().click(); return t; };
  await p.evaluate(()=> document.querySelector('[data-gvnach="gn1"]').click());
  if(B){ await p.waitForSelector('.beta-overlay.aktiv'); await p.waitForTimeout(300); await p.screenshot({ path: B + '/gkv_nachtragen_frage.png' }); }
  const frage1 = await antwort('Jetzt eintragen');
  await p.waitForFunction(()=> (gkvFaelleLaden().find((x)=> x.id === 'gn1') || {}).status === 'eingetragen', null, { timeout: 10000 }).catch(()=>{});
  const n = await p.evaluate(()=>{ const x = gkvFaelleLaden().find((y)=> y.id === 'gn1'); return { eingetragen: window.__eingetragen, status: x.status, zeile: x.zeile, fehler: x.fehler || '', marke: !!document.querySelector('[data-gvnach="gn1"]') }; });
  pr('Antippen: Frage nennt Grund, Fall wird eingetragen, Marke weg', /Datei war gesperrt/.test(frage1) && n.eingetragen.join() === 'Nachtrag, Nora' && n.status === 'eingetragen' && n.zeile === 42 && !n.fehler && !n.marke, Object.assign(n, { frage1 }));
  // Misserfolg: Grund wird gespeichert
  await p.evaluate(()=>{ window.fahrtenbuchEintragen = async ()=>{ throw new Error('Keine Verbindung'); };
    const a = gkvFaelleLaden(); a.push({ id: 'gn2', name: 'Fehl, Fritz', datum: liveIso(new Date()), zeit: '11:00', positionen: [{ gop: '01210', anz: 1 }], euro: 20.5, status: 'offen', dienst: 'D1' }); gkvFaelleSpeichern(a);
    ansichtGkvVerwaltung(); });
  await p.waitForSelector('[data-gvnachalle]', { timeout: 10000 });
  await p.evaluate(()=> document.querySelector('[data-gvnachalle]').click());
  const frage2 = await antwort('Jetzt eintragen'); await p.waitForTimeout(600);
  const meldung = await p.evaluate(()=>{ const o = document.querySelector('.beta-overlay.aktiv'); return o ? o.innerText : ''; });
  const f = await p.evaluate(()=> ({ fehler: (gkvFaelleLaden().find((y)=> y.id === 'gn2') || {}).fehler })); f.meldung = meldung; f.frage = frage2;
  pr('Fehlschlag: Meldung mit Grund, Grund am Fall gespeichert; ohne Grund ein Hinweis in der Frage', /Keine Verbindung/.test(f.meldung) && f.fehler === 'Keine Verbindung' && /kein Grund gespeichert/.test(f.frage), f);
  // Selbstheilung: steht der Fall schon im Fahrtenbuch, verschwindet „nicht eingetragen“ beim Lesen des Fahrtenbuchs
  const h = await p.evaluate(()=>{
    const heute = new Date(), dt = String(heute.getDate()).padStart(2, '0') + '.' + String(heute.getMonth() + 1).padStart(2, '0') + '.' + heute.getFullYear();
    const a = gkvFaelleLaden(); a.push({ id: 'gn3', name: 'Schon, Stefan', datum: liveIso(heute), zeit: '09:00', positionen: [], euro: 10, status: 'offen', dienst: 'D1', fehler: 'Zeitüberschreitung' },
      { id: 'gn4', name: 'Fehlt, Frieda', datum: liveIso(heute), zeit: '09:30', positionen: [], euro: 10, status: 'offen', dienst: 'D1' }); gkvFaelleSpeichern(a);
    const buch = { blatt: '2026', dienste: [{ zeileStart: 5, datumText: dt, zeitRoh: '07-19', faelle: [{ name: 'Schon, Stefan', zeile: 7 }, { name: 'Frieda Fehlt', zeile: 8, offen: true }] }] };
    const n = fbGkvStatusAbgleichen(buch), l = gkvFaelleLaden(), x3 = l.find(y=> y.id === 'gn3'), x4 = l.find(y=> y.id === 'gn4');
    return { n, s3: x3.status, z3: x3.zeile, f3: x3.fehler || '', s4: x4.status };
  });
  pr('Schon im Fahrtenbuch: Fall gilt als eingetragen, nur aus der App eingeblendete Zeilen zählen nicht', h.n === 1 && h.s3 === 'eingetragen' && h.z3 === 7 && !h.f3 && h.s4 === 'offen', h);
  const b2 = await p.evaluate(()=>{ fbFehlendeNachtragen; return /y\.status = 'eingetragen'; delete y\.fehler; gkvFaelleSpeichern\(a\); \}\n        n\+\+;/.test(fbFehlendeNachtragen.toString()); });
  pr('„Erneut eintragen“ im Fahrtenbuch setzt GKV-Fall auf eingetragen', b2);
  // Warteschlange: still erneut eintragen, ohne Rückfrage; frische und dienstlose Fälle bleiben
  const w = await p.evaluate(async ()=>{
    try{ betaOverlay.schliessen(); }catch(_){} window.istDemo = ()=> false; gkvAutoLetzter = 0;
    window.__eingetragen = []; window.fahrtenbuchEintragen = async (o, m, opt)=>{ window.__eingetragen.push(o.name + (opt && opt.fragen === false ? ':still' : '')); return { zeile: 50, blatt: 'Dez' }; };
    const heute = liveIso(new Date()), a = gkvFaelleLaden().filter(x=> x.status === 'eingetragen');
    a.push({ id: 'w1', name: 'Warte, Wilma', datum: heute, zeit: '08:00', positionen: [], euro: 5, status: 'offen', dienst: 'D1', fehler: 'Tresor gesperrt' },
      { id: 'w2', name: 'Frisch, Franz', datum: heute, zeit: '08:10', positionen: [], euro: 5, status: 'offen', dienst: 'D1', gespeichertAm: Date.now() },
      { id: 'w3', name: 'Ohne, Otto', datum: heute, zeit: '08:20', positionen: [], euro: 5, status: 'offen', dienst: 'D1', fehler: 'kein Dienst am 10.12. im Fahrtenbuch' });
    gkvFaelleSpeichern(a);
    const n = await gkvAutoNachtragen(), n2 = await gkvAutoNachtragen(), l = gkvFaelleLaden(), st = (id)=> (l.find(x=> x.id === id) || {}).status;
    return { n, n2, eingetragen: window.__eingetragen, w1: st('w1'), w2: st('w2'), w3: st('w3'), overlay: !!document.querySelector('.beta-overlay.aktiv') };
  });
  pr('Warteschlange: trägt still nach, lässt frische und dienstlose Fälle, höchstens alle 2 Minuten', w.n === 1 && w.n2 === 0 && w.eingetragen.join() === 'Warte, Wilma:still'
    && w.w1 === 'eingetragen' && w.w2 === 'offen' && w.w3 === 'offen' && !w.overlay, w);
  pr('keine Seitenfehler', !p.fehler.length, p.fehler);
};
