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
    const docm = await rechnungsVorlageLaden(token);
    const excel = await excelVorlageZeilenLaden(token, ART);
    const f = JSON.parse(JSON.stringify(ladeFaelle(ART)[0])); f.art = ART;
    const daten = fallRechnungsdaten(f, Object.assign({ iban: 'DE89 3704 0044 0532 0130 00' }, ladeEinstellungen()));
    window.rechnungZeilenPruefen = ()=>{};   // Breitensperre aus: hier geht es nur um Platzhalter-Text
    daten.vname = 'RENU DATE BETRAG ANAME'; daten.bname = 'Bestattungen VNAME GEDA'; daten.badresse1 = 'BAIBAN-Str. 1';
    const erg = await rechnungDocxErzeugen(docm, excel.zeilen, daten, 'blob');
    const zip = await JSZip.loadAsync(await erg.inhalt.arrayBuffer());
    const xml = await zip.file('word/document.xml').async('string');
    const txt = (xml.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map((y)=> y.replace(/<[^>]+>/g, '')).join('|');
    return { einzel, name: txt.indexOf('RENU DATE BETRAG ANAME') >= 0, bestatter: txt.indexOf('Bestattungen VNAME GEDA') >= 0, strasse: txt.indexOf('BAIBAN-Str. 1') >= 0, renu: txt.replace(/\|/g, '').indexOf('Rechnungsnummer: ' + daten.renu) >= 0, ohneFelder: !(xml.match(/<w:tag w:val="[^"]*"/g) || []).some((t)=> VORLAGE_FELDER[t.slice(14, -1)]), rest: (xml.match(/<w:tag w:val="[^"]*"/g) || []).join(), hinweis: txt.indexOf('auf das angegebene Konto zu überweisen.') >= 0 && txt.indexOf('Verzug') < 0 };
  });
  pr('Eingesetzter Name „RENUMAN, DATE“ bleibt unverändert', r.einzel.nachname === 'RENUMAN, DATE, 2026-0815', r.einzel);
  pr('„DATEN“ bleibt, nur das ganze Wort „DATE“ wird ersetzt', r.einzel.wortteil === 'DATEN zum 11.12.2026', r.einzel);
  pr('BANAME vor ANAME', r.einzel.laengerZuerst === 'Sparkasse Dr. A', r.einzel);
  pr('Erinnerungs-Überschrift nur, wenn der ganze Absatz „Privatrechnung“ ist', r.einzel.absatz === 'Privatrechnung für Privatrechnung-Kunden', r.einzel);
  pr('LS-Rechnung: Namen aus lauter Kürzeln bleiben wörtlich stehen, Rechnungsnummer und Zahlungssatz (LS ohne Frist) korrekt, keine Felder mehr in der fertigen Rechnung', r.name && r.bestatter && r.strasse && r.renu && r.hinweis && r.ohneFelder, r);
  // Vorlage Vertretungsaerzte (Wunsch 11.12.2026): auch hier Felder statt Kuerzel; Ueberschrift nur als ganzer Absatz
  const va = await p.evaluate(async ()=>{
    const buf = await (await fetch('./starter/Vorlage_Rechnung.docx')).arrayBuffer();
    const zv = await JSZip.loadAsync(buf); await rdVorlageFuerArt(zv, 'aerzte'); await rdVorlageAufFelder(zv); const umgestellt = await rdVorlageFelder(zv);
    const blob = await aerzteDocxErzeugen(buf, { arzt: { titel: 'Dr.', name: 'Test RENU', funktion: 'Arzt', adresse1: 'Weg 1', adresse2: '77652 Offenburg', email: 'a@b.de', bank: 'Testbank', bic: 'COBADEFFXXX', iban: 'DE89370400440532013000', kontoinhaber: 'Dr. Test' },
      firma: 'MVZ Privatrechnung', vname: 'Dr. X.QUART GELDSUMME', adr1: 'DATE-Str. 2', adr2: '77654 Offenburg', datum: '11.12.2026', renu: 'AB-001', quartalText: '4. Quartals 2026', dienste: [{ text: '01.10.2026 08:00–20:00 Bereitschaftsdienst' }], summe: 123.45 });
    const z = await JSZip.loadAsync(await blob.arrayBuffer()), x = await z.file('word/document.xml').async('string');
    const t = (x.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map((y)=> y.replace(/<[^>]+>/g, '')).join('');
    return { umgestellt: umgestellt.sort().join(','), firma: t.indexOf('MVZ Privatrechnung') >= 0, name: t.indexOf('Dr. X.QUART GELDSUMME') >= 0, str: t.indexOf('DATE-Str. 2') >= 0,
      kopf: t.indexOf('Rechnung') >= 0 && t.indexOf('Privatrechnung') === t.indexOf('MVZ Privatrechnung') + 4, quartal: t.indexOf('während des 4. Quartals 2026') >= 0, renu: t.indexOf('AB-001') >= 0, arzt: t.indexOf('Test RENU') >= 0,
      felderRest: (x.match(/<w:tag w:val="[^"]*"/g) || []).filter((g)=> VORLAGE_FELDER[g.slice(14, -1)]).length };
  });
  pr('Vorlage Vertretungsärzte hat Felder statt Kürzel (inkl. X.QUART)', /X\.QUART/.test(va.umgestellt) && /RENU/.test(va.umgestellt) && /BAIBAN/.test(va.umgestellt), va);
  pr('Vertretungsärzte-Rechnung: Werte aus lauter Kürzeln bleiben wörtlich, „Privatrechnung“ nur in der Überschrift ersetzt, keine Felder übrig', va.firma && va.name && va.str && va.kopf && va.quartal && va.renu && va.arzt && !va.felderRest, va);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3));
  await p.context().close();
};
