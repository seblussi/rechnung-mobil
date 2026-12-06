// Wunsch 04.12.2026: Fälle, die die App als eingetragen kennt, die im Fahrtenbuch aber fehlen (z. B. von Excel am PC
// überschrieben) -> Hinweis im Fahrtenbuch mit „Erneut eintragen“; Löschen eines solchen Falls ohne Sackgasse
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); LS.set('seitenhilfe', false); });
  const r0 = await p.evaluate(async ()=>{
    fbBuchCache = null; const buch = await fbBuchLaden();
    const d = buch.dienste.filter(x=> !x.lokal && x.zeileStart && x.faelle.length && x.tag <= new Date()).sort((a, b)=> b.tag - a.tag)[0];
    const iso = d.tag.getFullYear() + '-' + zz2(d.tag.getMonth() + 1) + '-' + zz2(d.tag.getDate());
    const vorher = fbFehlendeFaelle(buch).map(o=> o.name);
    const z = fbBlockZeitraum(d), zeit = zz2((z.von.getHours() + 1) % 24) + ':15';
    const a = gkvFaelleLaden();
    a.push({ id: 'Tfehlt1', name: 'Fehlt, Fritz', status: 'eingetragen', zeile: 9999, blatt: buch.blatt, datum: iso, zeit, positionen: [{ gop: '01418', anz: 1 }], euro: 99.12 });
    a.push({ id: 'Tfehlt2', name: 'Weg, Wilma', status: 'eingetragen', zeile: 9998, blatt: buch.blatt, datum: iso, zeit, positionen: [{ gop: '01418', anz: 1 }], euro: 99.12 });
    gkvFaelleSpeichern(a);
    return { vorher, nachher: fbFehlendeFaelle(buch).map(o=> o.name), tag: fbTagText(d.tag), iso };
  });
  pr('ohne Abweichung keine Meldung (Demo-Fahrtenbuch stimmt)', r0.vorher.length === 0, r0.vorher);
  pr('eingetragene, aber fehlende Fälle werden erkannt', r0.nachher.join() === 'Fehlt, Fritz,Weg, Wilma' || r0.nachher.join() === 'Weg, Wilma,Fehlt, Fritz', r0);
  // Loeschen ohne Sackgasse
  const del = await p.evaluate(async ()=>{ const fr = []; const af = betaOverlay.frage, am = betaOverlay.meldung, ae = betaOverlay.ergebnis;
    betaOverlay.frage = async (t)=>{ fr.push(String(t)); return true; }; betaOverlay.meldung = async (t)=>{ fr.push('M ' + t); };
    betaOverlay.ergebnis = async (t, h)=>{ fr.push(t + ' ' + h); return 'ja'; };
    try{ const ok = await Promise.race([gkvFallUeberallLoeschen('Tfehlt2'), new Promise(r=> setTimeout(()=> r('zeit'), 20000))]); return { ok, fr, weg: !gkvFaelleLaden().some(x=> x.id === 'Tfehlt2') }; }
    finally { betaOverlay.frage = af; betaOverlay.meldung = am; betaOverlay.ergebnis = ae; } });
  pr('Löschen eines fehlenden Falls: „Nur in der App löschen?“ statt Fehlermeldung', del.ok && del.weg && del.fr.some(t=> /steht nicht \(mehr\) im Fahrtenbuch/.test(t)), del);
  // Hinweis in der Fahrtenbuch-Ansicht
  await p.evaluate(()=>{ fbBuchCache = null; ansichtFahrtenbuch(); });
  await p.waitForSelector('#fbxFehltLos', { timeout: 15000 }).catch(()=>{});
  const box = await p.evaluate(()=> (document.getElementById('fbxFehlt') || {}).textContent || '');
  pr('Fahrtenbuch zeigt „1 Fall fehlt im Fahrtenbuch“ mit Namen', /1 Fall fehlt im Fahrtenbuch/.test(box) && /Fehlt, Fritz/.test(box), box);
  if(B) await p.screenshot({ path: B + '/fb_fehlende.png', clip: { x: 0, y: 0, width: 412, height: 420 } });
  await p.click('#fbxFehltLos', { timeout: 5000 }).catch(()=>{});
  await p.waitForFunction(()=> !document.querySelector('.beta-overlay.aktiv') && document.getElementById('fbxInhalt') && !/wird gelesen/.test(document.getElementById('fbxInhalt').textContent), null, { timeout: 30000 }).catch(()=>{});
  await p.waitForTimeout(1500);
  const r1 = await p.evaluate(async ()=>{ fbBuchCache = null; const buch = await fbBuchLaden();
    const da = buch.dienste.some(d=> d.faelle.some(f=> f.name === 'Fehlt, Fritz' && !f.offen && f.zeile));
    const x = gkvFaelleLaden().find(y=> y.id === 'Tfehlt1');
    return { da, fehlt: fbFehlendeFaelle(buch).map(o=> o.name), zeile: x && x.zeile, box: (document.getElementById('fbxFehlt') || {}).textContent || '' }; });
  pr('„Erneut eintragen“: Fall steht wieder im Fahrtenbuch, Zeile in der App nachgeführt, keine Meldung mehr', r1.da && !r1.fehlt.length && r1.zeile && r1.zeile !== 9999, r1);
  // Nicht mehr fragen
  const r2 = await p.evaluate(async ()=>{ const a = gkvFaelleLaden(); a.push({ id: 'Tfehlt3', name: 'Absicht, Anna', status: 'eingetragen', zeile: 9997, datum: a.find(y=> y.id === 'Tfehlt1').datum, zeit: '12:00', positionen: [] }); gkvFaelleSpeichern(a);
    fbBuchCache = null; const buch = await fbBuchLaden(); const vor = fbFehlendeFaelle(buch).length;
    LS.set('fb_fehlend_ignoriert', ['g:Tfehlt3']); return { vor, nach: fbFehlendeFaelle(buch).length }; });
  pr('„Nicht mehr fragen“ merkt sich die Fälle', r2.vor === 1 && r2.nach === 0, r2);
  // LS/PT ohne gemerkten Betrag: Betrag aus der Rechnungsübersicht (Wunsch 05.12.2026)
  const r3 = await p.evaluate(async ()=>{ const ue = await uebersichtLaden(await msGraphTokenHolen(), betaZiel().uebersicht);
    const tt = (x)=> String(x == null ? '' : x).trim();
    const z = ue.zeilen.find((z)=> z.nr >= 2 && tt(z.v[0]).toUpperCase() === 'L' && typeof z.v[15] === 'number' && z.v[15] > 0);
    const d = xlDatumText(z.v[1]).split('.').reverse().join('-');
    const o = { art: 'ls', datum: d, namen: [tt(z.v[6]) + ' ' + tt(z.v[5]), tt(z.v[5]) + ', ' + tt(z.v[6])] };
    return { soll: z.v[15], ist: fbBetragAusUebersicht(ue, o), falsch: fbBetragAusUebersicht(ue, Object.assign({}, o, { art: 'pt' })), anderer: fbBetragAusUebersicht(ue, Object.assign({}, o, { namen: ['Niemand, Nora'] })) }; });
  pr('LS/PT ohne gemerkten Betrag: Betrag aus der Rechnungsübersicht (Art, Datum, Name müssen passen)', r3.ist === r3.soll && r3.ist > 0 && r3.falsch === 0 && r3.anderer === 0, r3);
  // Wunsch 06.12.2026: LS/PT aus der Rechnungsübersicht (z. B. am PC erstellt), die im Fahrtenbuch fehlen
  const r4 = await p.evaluate(async ()=>{
    LS.set('fb_fehlend_ignoriert', []); gkvFaelleSpeichern(gkvFaelleLaden().filter((x)=> !/^Tfehlt/.test(x.id)));
    fbBuchCache = null; const buch = await fbBuchLaden(); const ue = await uebersichtLaden(await msGraphTokenHolen(), betaZiel().uebersicht);
    const basis = fbFehlendeFaelle(buch, ue).map((o)=> o.name);
    const d = buch.dienste.filter(x=> !x.lokal && x.zeileStart && x.faelle.length && x.tag <= new Date()).sort((a, b)=> b.tag - a.tag)[0];
    const z = fbBlockZeitraum(d), dat = zz2(d.tag.getDate()) + '.' + zz2(d.tag.getMonth() + 1) + '.' + d.tag.getFullYear(), zeit = zz2((z.von.getHours() + 1) % 24) + ':20';
    const zeile = (nr, name, vor, betrag, u)=> { const v = new Array(21).fill(''); v[0] = 'L'; v[1] = dat; v[2] = zeit; v[5] = name; v[6] = vor; v[15] = betrag; v[16] = 'T-' + nr; v[20] = u || ''; return { nr, v }; };
    const ue2 = Object.assign({}, ue, { zeilen: ue.zeilen.concat([zeile(9001, 'Pc', 'Paul', 120.5), zeile(9002, 'Ohne', 'Olaf', 80, 'OHNEFB'), zeile(9003, 'Storno', 'Sven', -80)]) });
    const neu = fbFehlendeFaelle(buch, ue2).filter((o)=> !basis.includes(o.name));
    const e = await fbFehlendeNachtragen(neu, null, ue2);
    fbBuchCache = null; const buch2 = await fbBuchLaden();
    const da = buch2.dienste.some((dd)=> dd.faelle.some((f)=> /Pc/.test(f.name) && !f.offen && f.zeile));
    return { basis, neu: neu.map((o)=> o.name + '|' + o.quelle + '|' + o.euro + '|' + o.zeit), e, da, danach: fbFehlendeFaelle(buch2, ue2).filter((o)=> !basis.includes(o.name)).map((o)=> o.name) };
  });
  pr('Rechnungsübersicht: fehlende LS/PT werden gemeldet (ohne „nicht zugeordnet“ und Storno)', !r4.basis.length && r4.neu.length === 1 && /^Pc, Paul\|ue\|120\.5\|\d\d:20$/.test(r4.neu[0]), r4);
  pr('Rechnungsübersicht: „Erneut eintragen“ trägt den Fall mit Betrag ein, danach keine Meldung mehr', r4.e.n === 1 && r4.da && !r4.danach.length, r4);
  // Ansicht: Hinweis nennt die Rechnungsübersicht
  await p.evaluate(async ()=>{ const ue = await uebersichtLaden(await msGraphTokenHolen(), betaZiel().uebersicht); const buch = await fbBuchLaden();
    const d = buch.dienste.filter(x=> !x.lokal && x.zeileStart && x.faelle.length && x.tag <= new Date()).sort((a, b)=> b.tag - a.tag)[0];
    const v = new Array(21).fill(''); v[0] = 'P'; v[1] = zz2(d.tag.getDate()) + '.' + zz2(d.tag.getMonth() + 1) + '.' + d.tag.getFullYear(); v[2] = '21:05'; v[5] = 'Ambulant'; v[6] = 'Anton'; v[15] = 64.3; v[16] = 'T-9100';
    fbUeZw = { zielKey: betaZielKey(betaZiel()), ue: Object.assign({}, ue, { zeilen: ue.zeilen.concat([{ nr: 9100, v }]) }), zeit: Date.now() };
    fbBuchCache = null; ansichtFahrtenbuch(); });
  await p.waitForSelector('#fbxFehltLos', { timeout: 15000 }).catch(()=>{});
  const box2 = await p.evaluate(()=> (document.getElementById('fbxFehlt') || {}).textContent || '');
  pr('Fahrtenbuch-Hinweis: „… obwohl die Rechnung in der Rechnungsübersicht steht“, Knopf „Eintragen“', /1 Fall fehlt im Fahrtenbuch/.test(box2) && /in der Rechnungsübersicht steht/.test(box2) && /Eintragen/.test(box2) && /Ambulant, Anton/.test(box2), box2);
  if(B) await p.screenshot({ path: B + '/fb_fehlende_uebersicht.png', clip: { x: 0, y: 0, width: 412, height: 420 } });
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
