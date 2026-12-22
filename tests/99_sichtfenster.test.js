// Wunsch 18.12.2026: Vor dem Versand prüft die App, ob die Anschrift ganz im Sichtfenster liegt (DIN 5008)
// und ob im Fenster fremder Text (z. B. die Diagnose) stünde. Mitgelieferte Vorlagen: Text unter dem Fenster.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  const r = await p.evaluate(async ()=>{
    const out = {};
    window.rechnungZeilenPruefen = ()=>{};   // Sperre vor der PDF hier aus: geprueft wird die Pruefung vor dem Versand
    const pdfAus = async (art, aendern)=>{
      const token = await msGraphTokenHolen();
      const docm = await (await fetch('./starter/' + (art === 'pt' ? 'Vorlage_Abrechnung_Privatpatienten_Makros_v4.docm' : 'Vorlage_Abrechnung_Leichenschau_Makros_v4.docm'))).arrayBuffer();
      const excel = await excelVorlageZeilenLaden(token, art);
      const f = JSON.parse(JSON.stringify(ladeFaelle(art)[0])); f.art = art;
      const d = fallRechnungsdaten(f, Object.assign({ iban: 'DE89 3704 0044 0532 0130 00' }, ladeEinstellungen())); if(aendern) aendern(d);
      const erg = await rechnungDocxErzeugen(docm, excel.zeilen, d, 'blob');
      return pdfLokalErzeugen(erg.inhalt);
    };
    out.pt = await briefFensterPruefen(await pdfAus('pt'));
    // schon gespeicherte alte Vorlage (ohne Abstand): wird beim Erzeugen automatisch korrigiert
    { const roh = await (await fetch('./starter/Vorlage_Abrechnung_Privatpatienten_Makros_v4.docm')).arrayBuffer();
      const z = await JSZip.loadAsync(roh); let x = await z.file('word/document.xml').async('string');
      x = x.replace(/<w:spacing w:before="680"\/>/g, ''); out.altOhne = !/w:before="680"/.test(x); z.file('word/document.xml', x);
      const alt = await z.generateAsync({ type: 'arraybuffer' });
      const token = await msGraphTokenHolen(), excel = await excelVorlageZeilenLaden(token, 'pt');
      const f = JSON.parse(JSON.stringify(ladeFaelle('pt')[0])); f.art = 'pt';
      const erg = await rechnungDocxErzeugen(alt, excel.zeilen, fallRechnungsdaten(f, Object.assign({ iban: 'DE89 3704 0044 0532 0130 00' }, ladeEinstellungen())), 'blob');
      out.alt = await briefFensterPruefen(await pdfLokalErzeugen(erg.inhalt)); }
    out.ls = await briefFensterPruefen(await pdfAus('ls'));
    out.schluessel = Object.keys(fallRechnungsdaten(Object.assign(JSON.parse(JSON.stringify(ladeFaelle('ls')[0])), { art: 'ls' }), ladeEinstellungen()));
    out.lang = await briefFensterPruefen(await pdfAus('ls', (d)=>{ for(const k of Object.keys(d)) if(/^bname$/i.test(k)) d[k] = 'Bestattungshaus Mustermann-Müllerschön und Söhne GmbH & Co. KG'; }));
    // Kuenstliche PDFs (pdf-lib): Diagnose im Fenster, zu viele Zeilen
    await libSkriptLaden('lib/pdf-lib.min.js', ()=> !!window.PDFLib);
    const mmPt = 72 / 25.4;
    const bau = async (zeilen)=>{ const d = await PDFLib.PDFDocument.create(), s = d.addPage([595.3, 841.9]), font = await d.embedFont(PDFLib.StandardFonts.Helvetica);
      for(const [t, xmm, ymm] of zeilen) s.drawText(t, { x: xmm * mmPt, y: 841.9 - ymm * mmPt, size: 11, font });
      return new Blob([await d.save()], { type: 'application/pdf' }); };
    out.diag = await briefFensterPruefen(await bau([['Paula Purzelbaum', 21.3, 51.4], ['Hauptstraße 90', 21.3, 56.3], ['77694 Kehl', 21.3, 61.2], ['Diagnose: Gastroenteritis', 21.6, 86]]));
    out.sieben = await briefFensterPruefen(await bau([1, 2, 3, 4, 5, 6, 7].map((i)=> ['Zeile ' + i, 21.3, 50 + i * 4.6])));
    out.hoch = await briefFensterPruefen(await bau([['Name', 21.3, 44], ['Straße 1', 21.3, 49], ['12345 Ort', 21.3, 54]]));
    out.leer = await briefFensterPruefen(await bau([['Nur Fließtext', 21.3, 120]]));
    return out;
  });
  pr('Mitgelieferte Vorlage Privatpatient: Anschrift im Fenster, Diagnose nicht mehr im Fenster', r.pt.ok && r.pt.zeilen === 3, r.pt);
  pr('Alte, schon gespeicherte Vorlage wird beim Erzeugen automatisch korrigiert (Diagnose unter dem Fenster)', r.altOhne && r.alt.ok, r.alt);
  pr('Mitgelieferte Vorlage Leichenschau: Anschrift im Fenster, Text darunter', r.ls.ok && r.ls.zeilen === 4, r.ls);
  pr('Zu langer Bestattername: Zeile ragt rechts aus dem Fenster -> nicht verschicken', !r.lang.ok && r.lang.probleme.some((x)=> /zu lang/.test(x)), { lang: r.lang, schluessel: r.schluessel });
  pr('Diagnose im Fenster wird erkannt', !r.diag.ok && r.diag.probleme.some((x)=> /nicht zur Anschrift gehört: „Diagnose/.test(x)), r.diag);
  pr('Mehr als 6 Zeilen wird erkannt', !r.sieben.ok && r.sieben.probleme.some((x)=> /7 Zeilen/.test(x)), r.sieben);
  pr('Anschrift über dem Fenster wird erkannt', !r.hoch.ok && r.hoch.probleme.some((x)=> /über dem Fenster/.test(x)), r.hoch);
  pr('Keine Anschrift im Fenster wird erkannt', !r.leer.ok && /keine Anschrift/.test(r.leer.probleme[0]), r.leer);
  await p.context().close();
};
