// Wunsch 28.12.2026: Erinnerung hat das aktuelle Layout (frisch aus der Vorlage), nicht das der gespeicherten Datei; Luecken in der Liste; Loeschen mit Vermerk
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  const r = await p.evaluate(async ()=>{
    for(const s of ['lib/pdf-lib.min.js', 'lokal/docxpdf.js']) await libSkriptLaden(s, ()=> false);
    const e0 = ladeEinstellungen(); e0.mahngebuehr = 'an'; e0.mahngebuehrBetrag = '3'; speichereEinstellungen(e0);
    const token = await msGraphTokenHolen(), aus = {}, excelLaden = excelVorlageZeilenLaden;
    const arztNeu = { praxis: '', titel: 'Dr. med.', name: 'Eva Muster', funktion: 'Fachärztin für Allgemeinmedizin\nNotfallmedizin\nPalliativmedizin\nÄrztlicher Bereitschaftsdienst', adresse1: 'Musterweg 1', adresse2: '77652 Offenburg', email: 'eva@example.org', bank: 'Testbank', bic: 'COBADEFFXXX', iban: 'DE89370400440532013000', kontoinhaber: 'Eva Muster' };
    const arztAlt = Object.assign({}, arztNeu, { funktion: 'Ärztin' }); arztdatenLaden = async ()=> ({ arzt: arztNeu, ini: {} });
    const pdfjs = await pdfjsLaden();
    const bild = async (blob)=>{ const buf = await blob.arrayBuffer(), pdf = await DocxPdf.umwandeln(buf), doc = await pdfjs.getDocument({ data: pdf, standardFontDataUrl: new URL('lib/pdfjs/standard_fonts/', location.href).href }).promise, pg = await doc.getPage(1), vp = pg.getViewport({ scale: 1.1 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      const tx = (await pg.getTextContent()).items.filter((i)=> i.str.trim()).map((i)=> ({ s: i.str.trim(), x: Math.round(i.transform[4]), y: Math.round(i.transform[5]) })); return { png: c.toDataURL('image/png'), tx, seiten: doc.numPages, qr: !!(await JSZip.loadAsync(buf)).file('word/media/girocode.png') }; };
    for(const art of ['pt', 'ls']){
      const docm = await graphDateiLaden(token, MSGRAPH_PFAD_WORDVORLAGE[art]), excel = await excelLaden(token, art), f = JSON.parse(JSON.stringify(ladeFaelle(art)[0])); f.art = art; f.rechnungsnummer = f.rechnungsnummer || '2026-0101-001'; f.hochgeladen = { renu: f.rechnungsnummer };
      const arr = ladeFaelle(art); arr[0] = f; speichereFaelle(art, arr);
      const alt0 = fallRechnungsdaten(f, arztAlt), e1 = ladeEinstellungen(); e1.rechnungQr = false; speichereEinstellungen(e1); const altDoc = await (await rechnungDocxErzeugen(docm, excel.zeilen, alt0, 'blob')).inhalt.arrayBuffer(); e1.rechnungQr = true; speichereEinstellungen(e1);
      const morgen = betaMorgenText(), soll = await rechnungDocxErzeugen(docm, excel.zeilen, Object.assign(fallRechnungsdaten(f, arztNeu), { rechnungsdatum: morgen }), 'blob');
      const v = []; v[15] = soll.summe; v[20] = '';
      const l = {}; vorlageLaden = async ()=> docm; excelVorlageZeilenLaden = async ()=> excel; graphItemLaden = async ()=> altDoc.slice(0);
      betaDateienAlle = async ()=> new Map([[(renuDateiname(f.rechnungsnummer) + '.docx').toLowerCase(), { id: 'x' }]]); docxHochladenMitPdf = async (t, o, n, b)=>{ l.b = b; l.n = n; return { pdfBlob: null, pdfItem: { id: 'y' } }; }; betaDokumentFertig = async (t, x, w)=>{ l.w = w; betaOverlay.schliessen(); return true; }; betaUebersichtDatumSetzen = async ()=> true;
      const ab = new Date(Date.now() - 50 * 864e5), abT = zz2(ab.getDate()) + '.' + zz2(ab.getMonth() + 1) + '.' + ab.getFullYear();
      const x = { renu: f.rechnungsnummer, art, abgeschickt: abT, z: { nr: 5, v } };
      await betaMahnungErstellen(x); aus[art] = { soll: await bild(soll.inhalt), ist: await bild(l.b), alt: await bild(new Blob([altDoc])), w: l.w, n: l.n };
      v[15] = soll.summe + 1; await betaMahnungErstellen(x); aus[art].abweichend = { w: l.w, qr: (await bild(l.b)).qr };
    }
    return aus; });
  for(const art of ['pt', 'ls']){ const a = r[art], lage = (b)=> new Map(b.tx.map((t)=> [t.s, t])), S = lage(a.soll), I = lage(a.ist);
    const anders = [...S.keys()].filter((k)=>{ const t = I.get(k), q = S.get(k); return !t || Math.abs(t.x - q.x) > 1 || Math.abs(t.y - q.y) > 1; });
    const neu = [...I.keys()].filter((k)=> !S.has(k)), fuss = [...S.values()].filter((t)=> t.y < 120);
    pr(art.toUpperCase() + ': Erinnerung sitzt an jeder Stelle wie die heutige Rechnung (Fußzeile, QR-Code, vierzeilige Funktion), nur Überschrift, Zahlungstext' + (art === 'pt' ? ' und Mahngebühr' : '') + ' anders',
      a.ist.qr && a.ist.seiten === a.soll.seiten && !a.alt.qr && fuss.length > 2 && fuss.every((t)=> !anders.includes(t.s)) && I.has('Palliativmedizin') && anders.includes('PRIVATRECHNUNG') && neu.includes('1. ERINNERUNG') && anders.length <= 8 && (art === 'ls' || neu.includes('Mahngebühr')) && !(a.w || []).length, { anders, neu, w: a.w });
    pr(art.toUpperCase() + ': weicht der Betrag von der verschickten Rechnung ab, bleibt die gespeicherte Datei, mit Hinweis', !a.abweichend.qr && /Beträge weichen/.test((a.abweichend.w || []).join(' ')), a.abweichend);
    if(process.env.ZIEL) for(const k of ['alt', 'soll', 'ist']) require('fs').writeFileSync(process.env.ZIEL + '/er_' + art + '_' + k + '.png', Buffer.from(a[k].png.split(',')[1], 'base64')); }
  // Liste: 1. geloescht, 2. noch da
  const li = await p.evaluate(()=>{ const v = []; v[0] = 'P'; v[1] = '01.12.2026'; v[5] = 'Muster'; v[6] = 'Eva'; v[16] = 'ME-001'; v[20] = 'LXP:1'; v[21] = '10.12.2026'; v[23] = '20.12.2026'; const b = renuDateiname('ME-001'); window.__v = v;
    const c = { ue: { zeilen: [{ nr: 2, v }] }, ana: {}, dateien: new Map([[b + '.pdf', {}], [b + '_Erinnerung 2.pdf', { id: 'z' }]].map(([k, x])=> [k.toLowerCase(), x])) }; return betaEintraegeBauen(c).map((e)=> e.typ); });
  pr('Liste: ist die 1. Erinnerung gelöscht, bleibt eine vorhandene 2. sichtbar', li.join() === 'ORIG,M2', li);
  const loe = async (knopf, u)=>{ await p.evaluate((u)=>{ window.__g = []; betaGesamtCache = null; uebersichtLadenRepariert = async ()=> ({ basis: 'b' }); uebersichtAuswerten = ()=> ({ nachRenu: new Map([['ME-001', { nr: 7, v: __v }]]) }); xlSitzung = async ()=> 's'; xlSitzungEnde = async ()=>{}; blattSchutzAufheben = async ()=> null; blattSchutzWiederherstellen = async ()=>{}; zelle = (u, a)=> a; wordLoeschen = async ()=>{};
      __v[20] = u; gx = async (t, m, url, k)=>{ __g.push(m + ' ' + (m === 'PATCH' ? url + '=' + k.values[0][0] : 'datei')); return {}; };
      window.__l = betaAktionLoeschen([{ typ: 'M2', renu: 'ME-001', datei: 'x_Erinnerung 2', z: { nr: 7, v: __v } }]).then((x)=> ({ x, g: __g })); }, u || 'LXP:1 | LXP:M2');
    await p.waitForFunction((k)=> [...document.querySelectorAll('.beta-overlay.aktiv button')].some((b)=> b.textContent.trim() === k), knopf, { timeout: 8000 }); const t = await p.evaluate(()=> document.querySelector('.beta-overlay.aktiv').innerText); if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/er_loeschen.png' });
    await p.evaluate((k)=> [...document.querySelectorAll('.beta-overlay.aktiv button')].find((b)=> b.textContent.trim() === k).click(), knopf); return Object.assign(await p.evaluate(()=> window.__l), { t }); };
  const a = await loe('Datei + Vermerk'), b = await loe('Nur Datei'), ent = await loe('Löschen', 'LXP:1');
  pr('Löschen fragt nach dem Vermerk; „Datei + Vermerk“ leert Datum und Versandvermerk, „Nur Datei“ nicht', /2\. Erinnerung vom 20\.12\.2026 \(als verschickt vermerkt\)/.test(a.t) && a.x && a.g.includes('PATCH X7=') && a.g.includes('PATCH U7=LXP:1') && !a.g.some((x)=> /V7/.test(x)) && b.x && !b.g.some((x)=> /PATCH/.test(x)), { a, b });
  pr('Entwurf (nie verschickt): „Löschen“ nimmt Datei und Datum mit, ohne Wahl; die Rechnung bleibt als verschickt vermerkt', ent.x && ent.g.includes('PATCH X7=') && !ent.g.some((x)=> /PATCH [UV]7/.test(x)) && !/Nur Datei/.test(ent.t) && /auch das Datum in der Übersicht gelöscht/.test(ent.t), ent);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3)); await p.context().close();
};
