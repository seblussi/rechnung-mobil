// Platzhalter wasserdicht (Wunsch 11.12.2026): eingesetzte Werte werden nie erneut ersetzt, Kuerzel nur als ganzes Wort
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  const r = await p.evaluate(async ()=>{
    const t = (s, ph, o)=> rdTextErsetzen(s, ph, o);
    const einzel = {
      nachname: t('VNAME, RENU', [['VNAME', 'RENUMAN, DATE'], ['RENU', '2026-0815'], ['DATE', '11.12.2026']]),
      wortteil: t('DATEN zum DATE', [['DATE', '11.12.2026']]),
      laengerZuerst: t('BANAME ANAME', [['ANAME', 'Dr. A'], ['BANAME', 'Sparkasse']]),
      absatz: t('Privatrechnung für Privatrechnung-Kunden', [['Privatrechnung', '1. Erinnerung']], { ganzerAbsatz: true })
    };
    // ganze LS-Rechnung mit boesartigen Namen
    const ART = 'ls';
    const token = await msGraphTokenHolen();
    const docm = await graphDateiLaden(token, MSGRAPH_PFAD_WORDVORLAGE[ART]);
    const excel = await excelVorlageZeilenLaden(token, ART);
    const f = JSON.parse(JSON.stringify(ladeFaelle(ART)[0])); f.art = ART;
    const daten = fallRechnungsdaten(f, ladeEinstellungen());
    daten.vname = 'RENU DATE BETRAG ANAME'; daten.bname = 'Bestattungen VNAME GEDA'; daten.badresse1 = 'BAIBAN-Str. 1';
    const erg = await rechnungDocxErzeugen(docm, excel.zeilen, daten, 'blob');
    const zip = await JSZip.loadAsync(await erg.inhalt.arrayBuffer());
    const xml = await zip.file('word/document.xml').async('string');
    const txt = (xml.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map((y)=> y.replace(/<[^>]+>/g, '')).join('|');
    return { einzel, name: txt.indexOf('RENU DATE BETRAG ANAME') >= 0, bestatter: txt.indexOf('Bestattungen VNAME GEDA') >= 0, strasse: txt.indexOf('BAIBAN-Str. 1') >= 0, renu: txt.indexOf('Rechnungsnummer: ' + daten.renu) >= 0, hinweis: txt.indexOf('§ 286 Abs. 3 BGB') >= 0 };
  });
  pr('Eingesetzter Name „RENUMAN, DATE“ bleibt unverändert', r.einzel.nachname === 'RENUMAN, DATE, 2026-0815', r.einzel);
  pr('„DATEN“ bleibt, nur das ganze Wort „DATE“ wird ersetzt', r.einzel.wortteil === 'DATEN zum 11.12.2026', r.einzel);
  pr('BANAME vor ANAME', r.einzel.laengerZuerst === 'Sparkasse Dr. A', r.einzel);
  pr('Erinnerungs-Überschrift nur, wenn der ganze Absatz „Privatrechnung“ ist', r.einzel.absatz === 'Privatrechnung für Privatrechnung-Kunden', r.einzel);
  pr('LS-Rechnung: Namen aus lauter Kürzeln bleiben wörtlich stehen, Rechnungsnummer und 30-Tage-Hinweis korrekt', r.name && r.bestatter && r.strasse && r.renu && r.hinweis, r);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3));
  await p.context().close();
};
