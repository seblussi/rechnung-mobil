// Mahngebuehr (Wunsch 11.12.2026): Zeile in der Tabelle, Gesamt erhoeht, nur im Verzug
const fs = require('fs');
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  const r = await p.evaluate(async ()=>{
    const ART = 'ls';
    for(const s of ['lib/pdf-lib.min.js', 'lokal/docxpdf.js']) await libSkriptLaden(s, ()=> false);
    const token = await msGraphTokenHolen();
    const docm = await graphDateiLaden(token, MSGRAPH_PFAD_WORDVORLAGE[ART]);
    const excel = await excelVorlageZeilenLaden(token, ART);
    const f = JSON.parse(JSON.stringify(ladeFaelle(ART)[0])); f.art = ART;
    const daten = fallRechnungsdaten(f, Object.assign({}, ladeEinstellungen(), { name: 'Dr. Test', bank: 'Testbank', bic: 'COBADEFFXXX', iban: 'DE89370400440532013000', kontoinhaber: 'Dr. Test' }));
    const erg = await rechnungDocxErzeugen(docm, excel.zeilen, daten, 'blob');
    const zip = await JSZip.loadAsync(await erg.inhalt.arrayBuffer());
    const xml = await zip.file('word/document.xml').async('string');
    const standard = mahngebuehrModus();
    const e = ladeEinstellungen(); e.mahngebuehr = true; e.mahngebuehrBetrag = '3,00'; speichereEinstellungen(e);
    // LS-Rechnungen tragen bewusst keinen 30-Tage-Hinweis (Wunsch 11.12.2026) -- fuer die Zaehlung hier einen anhaengen
    const ohneHinweis = xml, mitH = xml + '<w:p><w:r><w:t>Bei Nichtzahlung geraten Sie 30 Tage nach Erhalt dieser Rechnung automatisch in Verzug.</w:t></w:r></w:p>';
    const anz = { mitHinweisFrueh: mahngebuehrAnzahl(1, mitH, 20), mitHinweis: mahngebuehrAnzahl(1, mitH, 40), mitHinweis2: mahngebuehrAnzahl(2, mitH, 60), ohne1: mahngebuehrAnzahl(1, ohneHinweis, 60), ohne2: mahngebuehrAnzahl(2, ohneHinweis, 60) };
    const w = [];
    const neu = await mahngebuehrAnwenden(zip, xml, xml, 2, { abgeschickt: (()=>{ const d = new Date(Date.now() - 40 * 864e5); return zz2(d.getDate()) + '.' + zz2(d.getMonth() + 1) + '.' + d.getFullYear(); })(), renu: daten.renu }, w);
    const txt = (neu.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map((y)=> y.replace(/<[^>]+>/g, '')).join('|');
    zip.file('word/document.xml', neu);
    const buf = await zip.generateAsync({ type: 'arraybuffer' });
    const pdf = await DocxPdf.umwandeln(buf);
    const pdfjs = await pdfjsLaden();
    const doc = await pdfjs.getDocument({ data: pdf, standardFontDataUrl: new URL('lib/pdfjs/standard_fonts/', location.href).href }).promise;
    const pg = await doc.getPage(1), vp = pg.getViewport({ scale: 1.6 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    return { standard, anz, w, zeile: /Mahngebühr\|3,00/.test(txt), lsOhneFrist: !/30 Tage/.test(txt), gesamt: /194,33/.test(txt), alt: /191,33/.test(txt), png: c.toDataURL('image/png').split(',')[1] };
  });
  if(process.env.BILDER) fs.writeFileSync(process.env.BILDER + '/mahngebuehr.png', Buffer.from(r.png, 'base64'));
  pr('Anzahl: mit 30-Tage-Hinweis erst ab Tag 34, ohne Hinweis ab der 2. Erinnerung', JSON.stringify(r.anz) === JSON.stringify({ mitHinweisFrueh: 0, mitHinweis: 1, mitHinweis2: 2, ohne1: 0, ohne2: 1 }), r.anz);
  pr('LS-Rechnung ohne Frist: Gebühr erst ab der 2. Erinnerung – Zeile „Mahngebühr 3,00“, Gesamt 191,33 → 194,33', r.zeile && r.gesamt && !r.alt && r.lsOhneFrist, r);
  pr('keine Warnungen (auch QR-Code neu)', !r.w.length, r.w);
  pr('Standard ist „Jedes Mal fragen“, frühere Einstellung „an“ gilt als Immer', r.standard === 'fragen');
  // Jedes Mal fragen: Ohne Gebuehr / Hinzufuegen; Nie: keine Frage
  const fr = async (modus, knopf)=>{
    await p.evaluate(async (modus)=>{
      const e = ladeEinstellungen(); e.mahngebuehr = modus; speichereEinstellungen(e);
      const token = await msGraphTokenHolen();
      const docm = await graphDateiLaden(token, MSGRAPH_PFAD_WORDVORLAGE.ls), excel = await excelVorlageZeilenLaden(token, 'ls');
      const f = JSON.parse(JSON.stringify(ladeFaelle('ls')[0])); f.art = 'ls';
      const erg = await rechnungDocxErzeugen(docm, excel.zeilen, fallRechnungsdaten(f, ladeEinstellungen()), 'blob');
      const zip = await JSZip.loadAsync(await erg.inhalt.arrayBuffer()), xml = await zip.file('word/document.xml').async('string');
      const d = new Date(Date.now() - 40 * 864e5), ab = zz2(d.getDate()) + '.' + zz2(d.getMonth() + 1) + '.' + d.getFullYear();
      window.__mf = mahngebuehrAnwenden(zip, xml, xml, 2, { abgeschickt: ab, renu: '2026-0815' }, []).then((neu)=> ({ geaendert: neu !== xml }));
    }, modus);
    await p.waitForTimeout(400);
    const frage = await p.evaluate(()=> [...document.querySelectorAll('.beta-overlay.aktiv')].map((o)=> o.textContent).find((t)=> /Mahngebühr/.test(t)) || '');
    if(knopf){
      if(process.env.BILDER && knopf === 'Hinzufügen') await p.screenshot({ path: process.env.BILDER + '/mahn_frage.png' });
      await p.evaluate((k)=> [...document.querySelectorAll('.beta-overlay.aktiv button')].find((b)=> b.textContent.trim() === k).click(), knopf);
    }
    const e = await p.evaluate(()=> window.__mf);
    return { frage, geaendert: e.geaendert };
  };
  let x = await fr('fragen', 'Ohne Gebühr');
  pr('Jedes Mal fragen: Frage mit Rechnungsnummer und Betrag, „Ohne Gebühr“ lässt die Erinnerung unverändert', /2026-0815/.test(x.frage) && /Mahngebühr über 3,00 €/.test(x.frage) && !x.geaendert, x);
  x = await fr('fragen', 'Hinzufügen');
  pr('Jedes Mal fragen: „Hinzufügen“ fügt die Gebühr ein', x.geaendert, x);
  x = await fr('aus', null);
  pr('Nie berechnen: keine Frage, keine Gebühr', !x.frage && !x.geaendert, x);
  x = await fr('an', null);
  pr('Immer berechnen: ohne Frage eingefügt', !x.frage && x.geaendert, x);
  // Einstellung: drei Moeglichkeiten
  const ein = await p.evaluate(async ()=>{
    const e = ladeEinstellungen(); delete e.mahngebuehr; speichereEinstellungen(e);
    ansichtEinstellungen(); await new Promise((r)=> setTimeout(r, 400));
    const k = [...document.querySelectorAll('#app *')].reverse().find((x)=> x.children.length <= 2 && /^\s*Bankverbindung\s*▸?\s*$/i.test(x.textContent)); if(k) k.click(); await new Promise((r)=> setTimeout(r, 300));
    const w = document.querySelector('.mahn-wahl'); if(w) w.scrollIntoView({ block: 'center' });
    return { optionen: [...document.querySelectorAll('input[name="mahnModus"]')].map((i)=> i.value + (i.checked ? '*' : '')).join(','), betrag: !!document.getElementById('inpMahngebuehr') };
  });
  if(process.env.BILDER){ await p.waitForTimeout(300); await p.screenshot({ path: process.env.BILDER + '/mahn_einstellung.png' }); }
  pr('Einstellung: Jedes Mal fragen (gewählt) / Immer / Nie, Betrag einstellbar', ein.optionen === 'fragen*,an,aus' && ein.betrag, ein);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3));
  await p.context().close();
};
