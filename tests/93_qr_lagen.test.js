// Bilder: Lage des GiroCodes und 30-Tage-Hinweis (Wunsch 11.12.2026)
const fs = require('fs');
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  for(const LAGE of ['rechts', 'mitte', 'fusslinks', 'fussmitte', 'fuss']){
    const r = await p.evaluate(async (LAGE)=>{
      const ART = 'ls';
      for(const s of ['lib/pdf-lib.min.js', 'lokal/docxpdf.js']) await libSkriptLaden(s, ()=> false);
      const e = ladeEinstellungen(); e.rechnungQrLage = LAGE; speichereEinstellungen(e);
      const token = await msGraphTokenHolen();
      const docm = await graphDateiLaden(token, MSGRAPH_PFAD_WORDVORLAGE[ART]);
      const excel = await excelVorlageZeilenLaden(token, ART);
      const f = JSON.parse(JSON.stringify(ladeFaelle(ART)[0])); f.art = ART;
      const daten = fallRechnungsdaten(f, Object.assign({}, ladeEinstellungen(), { name: 'Dr. Test', bank: 'Testbank', bic: 'COBADEFFXXX', iban: 'DE89370400440532013000', kontoinhaber: 'Dr. Test' }));
      const erg = await rechnungDocxErzeugen(docm, excel.zeilen, daten, 'blob');
      const buf = await erg.inhalt.arrayBuffer();
      const zz = await JSZip.loadAsync(buf), x = await zz.file('word/document.xml').async('string');
      const pdf = await DocxPdf.umwandeln(buf);
      const pdfjs = await pdfjsLaden();
      const doc = await pdfjs.getDocument({ data: pdf, standardFontDataUrl: new URL('lib/pdfjs/standard_fonts/', location.href).href }).promise;
      const pg = await doc.getPage(1), vp = pg.getViewport({ scale: 1.6 });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      return { hinweis: x.indexOf('§ 286 Abs. 3 BGB') >= 0, png: c.toDataURL('image/png').split(',')[1] };
    }, LAGE);
    if(process.env.BILDER) fs.writeFileSync(process.env.BILDER + '/qr_' + LAGE + '.png', Buffer.from(r.png, 'base64'));
    pr(LAGE + ': LS-Rechnung mit 30-Tage-Hinweis und Paragraph', r.hinweis);
  }
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3));
  await p.context().close();
};
