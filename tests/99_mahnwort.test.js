// Wunsch 28.12.2026: Wortwahl im Schreiben (Erinnerung/Mahnung) in den Einstellungen; gemeinsam gezählt, in der App überall dasselbe Wort (30.12.2026), Pro-Werbung immer Mahnung
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 }); await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); ansichtEinstellungen('bank'); }); await p.waitForSelector('#chkMahnWort', { state: 'attached' }); await p.waitForTimeout(500);
  const lage = ()=> p.evaluate(()=>{ const c = document.getElementById('chkMahnWort'), r = c.getBoundingClientRect(), [a, b] = [...document.querySelectorAll('.mahn-wort label')], fett = (x)=> +getComputedStyle(x).fontWeight >= 700; c.scrollIntoView({ block: 'center' }); return { an: c.checked, wort: mahnWort(), hoehe: Math.abs((a.getBoundingClientRect().top + a.getBoundingClientRect().bottom) - (b.getBoundingClientRect().top + b.getBoundingClientRect().bottom)) < 2, links: a.textContent === 'Erinnerung' && a.getBoundingClientRect().right <= r.left, rechts: b.textContent === 'Mahnung' && b.getBoundingClientRect().left >= r.right, fett: fett(a) + '|' + fett(b), text: document.getElementById('mahnWortText').textContent }; });
  const a = await lage(); if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/mahnwort_aus.png' });
  pr('Standard: Schalter links auf Erinnerung', !a.an && a.wort === 'Erinnerung' && a.links && a.rechts && a.hoehe && a.fett === 'true|false', a);
  await p.click('#chkMahnWort'); await p.waitForTimeout(300); const b = await lage(); if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/mahnwort_an.png' });
  pr('Schalter rechts: Mahnung, gespeichert, Hinweis passt', b.an && b.wort === 'Mahnung' && b.fett === 'false|true' && /1\. Mahnung/.test(b.text), b);
  const st = await p.evaluate(()=>{ const texte = ()=> document.getElementById('app').innerText; const o = { mahn: texte() }; const t = (u, n)=> betaErinnerungenText([{ z: 1, typ: 'M1', datei: 'x_Erinnerung 1' }, { z: 1, typ: 'M2', datei: 'x_Mahnung 2' }], { z: 1 }); o.liste = t(); return o; });
  pr('Einstellungen und Listen sagen überall Mahnung; vorhandene Schreiben behalten ihr Wort', !/bei Erinnerungen/i.test(st.mahn) && /Betrag je Mahnung/.test(st.mahn) && /„Mahnung senden“/.test(st.mahn) && /ab der 2\. Mahnung/.test(st.mahn) && /1\. Erinnerung/.test(st.liste) && /2\. Mahnung/.test(st.liste), st);
  await p.evaluate(()=> ansichtRechnungenGesamt()); await p.waitForTimeout(1500); const re = await p.evaluate(()=>{ const t = document.getElementById('app').innerText, k = [...document.querySelectorAll('.offen-erinnern')].map((x)=> x.textContent); return { k: k.slice(0, 2), hilfe: JSON.stringify(SEITENHILFE.verwaltung) , t: /Mahnung/.test(t) }; }); if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/mahnwort_liste.png' });
  pr('Rechnungsverwaltung: „Mahnung senden“', re.k.every((x)=> x === 'Mahnung senden') && !/Erinnerung/.test(re.hilfe), re);
  const r = await p.evaluate(async ()=>{
    const token = await msGraphTokenHolen(), aus = {}, wort = (w)=>{ const e = ladeEinstellungen(); e.mahnWort = w; e.mahngebuehr = 'an'; e.mahngebuehrBetrag = '3'; speichereEinstellungen(e); };
    const arzt = { titel: '', name: 'Dr. Test', bank: 'B', bic: 'COBADEFFXXX', iban: 'DE89370400440532013000', kontoinhaber: 'Dr. Test' }; betaUebersichtDatumSetzen = async (t, z, n, sp)=>{ aus.sp = (aus.sp || []).concat(sp); return true; };
    const text = async (b)=> ((await (await JSZip.loadAsync(await b.arrayBuffer())).file('word/document.xml').async('string')).match(RD_ABSATZ_RE) || []).map((x)=> rdAbsatzText(x).trim()).filter(Boolean);
    for(const art of ['pt', 'ls']){
      const docm = await rechnungsVorlageLaden(token), excel = await excelVorlageZeilenLaden(token, art), f = JSON.parse(JSON.stringify(ladeFaelle(art)[0])); f.art = art;
      const d = fallRechnungsdaten(f, Object.assign({}, ladeEinstellungen(), arzt)), buf = await (await rechnungDocxErzeugen(docm, excel.zeilen, d, 'blob')).inhalt.arrayBuffer(), bn = renuDateiname(d.renu);
      const datei = new Map([[(bn + '.docx').toLowerCase(), { id: 'o', name: bn + '.docx' }]]), inhalt = { o: buf }; graphItemLaden = async (t, id)=> inhalt[id].slice(0); betaDateienAlle = async ()=> datei;
      docxHochladenMitPdf = async (t, o, n, bl)=>{ inhalt[n] = await bl.arrayBuffer(); datei.set((n + '.docx').toLowerCase(), { id: n, name: n + '.docx' }); return { pdfBlob: null, pdfItem: { id: 'y' } }; };
      const titel = []; betaDokumentFertig = async (t)=>{ titel.push(t); betaOverlay.schliessen(); return true; };
      const ab = new Date(Date.now() - 60 * 864e5), e = { renu: d.renu, art, abgeschickt: zz2(ab.getDate()) + '.' + zz2(ab.getMonth() + 1) + '.' + ab.getFullYear(), z: { v: [] } };
      wort('erinnerung'); await betaMahnungErstellen(e); wort('mahnung'); await betaMahnungErstellen(e); await betaMahnungErstellen(e);
      const n = [...datei.values()].map((x)=> x.name.replace(bn, '')); aus[art] = { n, titel, t: [] }; for(const k of Object.keys(inhalt).slice(1)) aus[art].t.push(await text(new Blob([inhalt[k]])));
    }
    aus.werbung = [PRO_CLIPS, typeof PRO_START === 'undefined' ? [] : PRO_START].flat(2).filter((x)=> /Erinnerung/.test(x)); wort('erinnerung'); return aus; });
  for(const art of ['pt', 'ls']){ const x = r[art], hat = (i, re)=> x.t[i].some((t)=> re.test(t));
    pr(art.toUpperCase() + ': 1. Erinnerung, dann 2. und 3. Mahnung – gemeinsam gezählt, Überschrift und Datei passen, Meldung sagt dasselbe Wort', x.n.join() === '.docx,_Erinnerung 1.docx,_Mahnung 2.docx,_Mahnung 3.docx' && hat(0, /^1\. Erinnerung$/i) && hat(1, /^2\. Mahnung$/i) && hat(2, /^3\. Mahnung$/i) && x.titel.join() === '1. Erinnerung erstellt,2. Mahnung erstellt,3. Mahnung erstellt', { n: x.n, t: x.titel, k: x.t.map((y)=> y.filter((z)=> /Erinnerung|Mahnung/i.test(z))) });
    if(art === 'pt') pr('PT: Text nennt frühere Schreiben mit ihrem Wort, Gebühr zählt Schreiben', hat(1, /sowie der Erinnerung vom/) && hat(2, /der Erinnerung vom .* und der Mahnung vom/) && hat(1, /Mahngebühr/), x.t.map((y)=> y.filter((z)=> /Erinnerung|Mahn/i.test(z))));
    else pr('LS: Mahnung direkter, aber ohne Frist, Verzug und Gebühr', hat(0, /untergegangen/) && hat(1, /^Zu meiner Rechnung vom .* und meiner Erinnerung vom .* ist bisher keine Zahlung eingegangen\. Ich bitte Sie/) && hat(2, /meiner Mahnung vom/) && !hat(1, /untergegangen|Verzug|Mahngeb|Tagen/), x.t.map((y)=> y.filter((z)=> /Erinnerung|Mahn|Zahlung/i.test(z)))); }
  pr('Pro-Werbung sagt Mahnungen', !r.werbung.length, r.werbung);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3)); await p.context().close();
};
