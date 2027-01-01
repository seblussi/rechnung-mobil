// Wunsch 02.12.2026: Fahrtenbuch-Eintrag mit Faellen loeschen -- fragen, ob die Faelle mitgeloescht werden.
// Blatt 2026 ausdruecklich: seit dem Jahreswechsel oeffnet das Fahrtenbuch sonst 2027
// Ja: GKV-Faelle (mit Doku) und LS/PT-Rechnungen (Zeile, Dateien, Doku) weg. Nein: Faelle bleiben, GKV als nicht zugeordnet.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); });
  const lauf = (tag, antwort)=> p.evaluate(async ({ tag, antwort })=>{
    const fragen = []; const af = betaOverlay.frage, ae = betaOverlay.ergebnis, am = betaOverlay.meldung;
    betaOverlay.frage = async ()=> true; betaOverlay.ergebnis = async (t, h)=>{ fragen.push(t + ' ' + h); return /auch löschen/.test(t) ? antwort : 'ja'; }; betaOverlay.meldung = async (t)=>{ fragen.push('M ' + t); };
    try{
      fbBuchCache = null; const buch = await fbBuchLaden('2026'); const d = buch.dienste.find(x=> fbTagText(x.tag) === tag);
      const namen = d.faelle.map(f=> f.art + ':' + f.name);
      const tok0 = await msGraphTokenHolen(), ue0 = await uebersichtLaden(tok0, betaZiel().uebersicht);
      const vorNamen = (ue0.zeilen || []).filter(z=> z.nr >= 2).map(z=> String((z.v || [])[5] || '') + ', ' + String((z.v || [])[6] || ''));
      // passende GKV-Faelle in der App (wie nach dem Eintragen): gleiche Zeile im Fahrtenbuch
      const iso = d.tag.getFullYear() + '-' + zz2(d.tag.getMonth() + 1) + '-' + zz2(d.tag.getDate());
      const a0 = gkvFaelleLaden(); d.faelle.filter(f=> f.art === 'gkv').forEach((f, i)=> a0.push({ id: 'T' + tag + i, name: f.name, status: 'eingetragen', zeile: f.zeile, blatt: buch.blatt, datum: iso, zeit: f.zeit || '20:00', positionen: [] }));
      gkvFaelleSpeichern(a0);
      await fbLoeschen(d, null, null, { blatt: '2026' });
      fbBuchCache = null; const neu = await fbBuchLaden('2026');
      const token = await msGraphTokenHolen(), ue = await uebersichtLaden(token, betaZiel().uebersicht);
      const reNamen = (ue.zeilen || []).filter(z=> z.nr >= 2).map(z=> String((z.v || [])[5] || '') + ', ' + String((z.v || [])[6] || ''));
      return { vorNamen, alle: fragen, namen, frage: fragen.find(t=> /auch löschen/.test(t)) || '', meldungen: fragen.filter(t=> /^M /.test(t)), dienstWeg: !neu.dienste.some(x=> fbTagText(x.tag) === tag), reNamen, gkv: gkvFaelleLaden().map(x=> ({ id: x.id, name: x.name, status: x.status, zeile: x.zeile || 0, dienst: x.dienst || '' })) };
    } finally { betaOverlay.frage = af; betaOverlay.ergebnis = ae; betaOverlay.meldung = am; }
  }, { tag, antwort });
  // Nein: Faelle bleiben
  const a = await lauf('Do 12.11.2026', 'nein');
  const karl = a.gkv.find(x=> x.name === 'Karl Kunterbunt' && /^T/.test(x.id || 'T') && x.status !== 'eingetragen') || a.gkv.find(x=> x.name === 'Karl Kunterbunt' && !x.zeile);
  pr('Fahrtenbuch-Dienst löschen fragt, ob die Fälle mitgelöscht werden', /Fälle auch löschen/.test(a.frage) && a.dienstWeg, a.frage.slice(0, 160));
  pr('„Nein“: GKV-Fall bleibt, nicht zugeordnet (nicht eingetragen, ohne Dienst); LS-Rechnung bleibt', karl && karl.status === 'offen' && !karl.zeile && !karl.dienst && a.reNamen.includes('Wackelzahn, Willi'), { karl, wackel: a.reNamen.includes('Wackelzahn, Willi') });
  // Wunsch 02.12.2026: LS/PT bei „Nein“ in der Rechnungsverwaltung als „nicht zugeordnet“ markiert (Vermerk OHNEFB in Spalte U)
  await p.waitForTimeout(500);
  const vm = await p.evaluate(async ()=>{ const token = await msGraphTokenHolen(), ue = await uebersichtLaden(token, betaZiel().uebersicht);
    const zs = (ue.zeilen || []).filter(z=> String((z.v || [])[5] || '') + ', ' + String((z.v || [])[6] || '') === 'Wackelzahn, Willi'), z = zs.find(z=> /OHNEFB/.test(String(z.v[20] || ''))) || zs[0];
    betaGesamtCache = null; await ansichtRechnungenGesamt(); await new Promise(r=> setTimeout(r, 1500));
    const zeile = [...document.querySelectorAll('.fall-zeile')].find(x=> /Wackelzahn/.test(x.textContent));
    return { u: z && String(z.v[20] || ''), markiert: !!(zeile && zeile.querySelector('.ohne-fb')), andere: document.querySelectorAll('.ohne-fb').length }; });
  if(process.env.ZIEL){ await p.evaluate(()=>{ const z = document.querySelector('.ohne-fb'); if(z) z.scrollIntoView({ block: 'center' }); }); await p.screenshot({ path: process.env.ZIEL + '/ohne_fb_vermerk.png' }); }
  pr('„Nein“: LS-Rechnung in der Rechnungsverwaltung als „nicht zugeordnet“ markiert', /OHNEFB/.test(vm.u) && vm.markiert, vm);
  // Ja: Faelle weg, LS/PT-Rechnungen weg
  const b = await lauf('Mi 04.11.2026', 'ja');
  const vorher = await p.evaluate(()=> 0);
  pr('„Ja“: GKV-Fälle des Dienstes gelöscht', !b.gkv.some(x=> /^TMi 04/.test(x.id || '')), b.gkv.filter(x=> /^TMi 04/.test(x.id || '')));
  const zahl = (l, n)=> l.filter(x=> x === n).length;
  pr('„Ja“: LS/PT-Rechnungen (Zeile in der Übersicht) gelöscht', zahl(b.reNamen, 'Knopf, Jim') === zahl(b.vorNamen, 'Knopf, Jim') - 1 && zahl(b.reNamen, 'Martin, Tina') === zahl(b.vorNamen, 'Martin, Tina') - 1 && b.reNamen.length === b.vorNamen.length - 2, { vor: b.vorNamen.length, nach: b.reNamen.length, knopf: [zahl(b.vorNamen, 'Knopf, Jim'), zahl(b.reNamen, 'Knopf, Jim')], martin: [zahl(b.vorNamen, 'Martin, Tina'), zahl(b.reNamen, 'Martin, Tina')], alle: b.alle.map(t=> t.slice(0, 200)) });
  // alle Dateien einer Rechnung (Erinnerungen, 2. Adresse, Fassungen) gehoeren zum Loeschen dazu
  const dt = await p.evaluate(()=>{ const alt = betaGesamtCache; const b = renuDateiname('AB261127-012');
    betaGesamtCache = { dateien: new Map([[b.toLowerCase() + '.pdf', { name: b + '.pdf' }], [(b + '_Erinnerung 1.pdf').toLowerCase(), { name: b + '_Erinnerung 1.pdf' }], [(b + '_2. Adresse.docx').toLowerCase(), { name: b + '_2. Adresse.docx' }], ['andere.pdf', { name: 'andere.pdf' }]]) };
    try{ return { basis: b, liste: lsPtAlleDateien('AB261127-012') }; } finally { betaGesamtCache = alt; } });
  pr('Löschen mit Zeile nimmt alle Dateien der Rechnung mit (Erinnerungen, 2. Adresse)', dt.liste.length === 3 && dt.liste.includes(dt.basis + '_Erinnerung 1') && dt.liste.includes(dt.basis + '_2. Adresse') && !dt.liste.includes('andere'), dt);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
