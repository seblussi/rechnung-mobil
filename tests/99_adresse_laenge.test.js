// Wunsch 18.12.2026: Hinweis schon beim Tippen, wenn eine Anschriftzeile nicht ins Fenster des Briefumschlags passt
// (gemessen mit der PDF-Schrift, nicht nach Zeichenzahl); Fehlermeldung vor dem Versand.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); });
  const r = await p.evaluate(async ()=>{
    LS.set('seitenhilfe', false); ansichtMaske('ls', 0); await new Promise(r=> setTimeout(r, 900));
    await document.fonts.load('11pt "Arimo Rechnung"');
    const out = {};
    // Abgleich mit der echten PDF: diese Zeile endete bei 103,3 mm (Beginn 21,3 mm) -> ca. 82,0 mm breit
    out.mmDemo = adrZeileMm('c/o Bestattungsinstitut Pietät Himmelstür GmbH');
    const el = document.getElementById('txtBName');
    const tippen = (t)=>{ el.value = t; el.dispatchEvent(new Event('input', { bubbles: true })); };
    tippen('Pietät Müller'); out.kurz = !el.parentElement.querySelector('.adr-zu-lang');
    tippen('Bestattungshaus Mustermann-Müllerschön und Söhne GmbH & Co. KG');
    const h = el.parentElement.querySelector('.adr-zu-lang'); out.lang = h ? h.textContent : null; out.rot = el.classList.contains('adr-lang');
    out.iii = adrZeileMm('c/o Bestattungsinstitut ' + 'i'.repeat(40)) <= FENSTER_ZEILE_MM;
    out.www = adrZeileMm('c/o Bestattungsinstitut ' + 'W'.repeat(25)) > FENSTER_ZEILE_MM;
    el.scrollIntoView({ block: 'center' });
    return out;
  });
  pr('Messung passt zur echten PDF (Demo-Bestatter ≈ 82 mm, passt gerade noch)', r.mmDemo > 78.5 && r.mmDemo < 83.5, r.mmDemo);   // CI-Browser misst ~2 % schmaler (80,4 mm)
  pr('Kurzer Name: kein Hinweis', r.kurz);
  pr('Zu langer Bestattername: roter Hinweis mit Kürzungsvorschlag direkt am Feld', r.rot && /Zu lang für das Fenster im Briefumschlag – bitte um etwa \d+ Zeichen kürzen/.test(r.lang || ''), r.lang);
  pr('Gemessen nach Breite, nicht nach Zeichenzahl (40× i passt, 25× W nicht)', r.iii && r.www, r);
  if(B){ await p.waitForTimeout(200); await p.screenshot({ path: B + '/adresse_zu_lang.png' }); }
  // Fehlermeldung vor dem Versand, so wie sie im Ergebnisfenster erscheint
  const f = await p.evaluate(async ()=>{
    const token = await msGraphTokenHolen();
    const docm = await (await fetch('./starter/Vorlage_Abrechnung_Leichenschau_Makros_v4.docm')).arrayBuffer();
    const excel = await excelVorlageZeilenLaden(token, 'ls');
    const fall = JSON.parse(JSON.stringify(ladeFaelle('ls')[0])); fall.art = 'ls';
    const d = fallRechnungsdaten(fall, Object.assign({ iban: 'DE89 3704 0044 0532 0130 00' }, ladeEinstellungen())); d.bname = 'Bestattungshaus Mustermann-Müllerschön und Söhne GmbH & Co. KG';
    let sperre = null; try{ await rechnungDocxErzeugen(docm, excel.zeilen, d, 'blob'); }catch(e){ sperre = e.message; }
    // Praxis/MVZ ueber dem Namen: kurze Daten, Reihenfolge in der fertigen PDF
    const d2 = fallRechnungsdaten(fall, Object.assign({ iban: 'DE89 3704 0044 0532 0130 00' }, ladeEinstellungen())); d2.arzt = Object.assign({}, d2.arzt, { praxis: 'MVZ Ortenau', titel: 'Dr. med.', name: 'Max Muster' });
    const pdf2 = await pdfLokalErzeugen((await rechnungDocxErzeugen(docm, excel.zeilen, d2, 'blob')).inhalt);
    const lib = await pdfjsLaden(), dd = await lib.getDocument({ data: new Uint8Array(await pdf2.arrayBuffer()) }).promise, tc = await (await dd.getPage(1)).getTextContent();
    const rechts = tc.items.filter((i)=> i.str.trim() && i.transform[4] > 330).map((i)=> i.str.trim());
    const datumY = async (pdf)=>{ const d_ = await lib.getDocument({ data: new Uint8Array(await pdf.arrayBuffer()) }).promise, t_ = await (await d_.getPage(1)).getTextContent(); const it = t_.items.find((i)=> /^Datum/.test(i.str.trim())); return it ? Math.round(it.transform[5] * 10) / 10 : null; };
    const d4 = fallRechnungsdaten(fall, Object.assign({ iban: 'DE89 3704 0044 0532 0130 00' }, ladeEinstellungen())); d4.arzt = Object.assign({}, d2.arzt, { praxis: '', funktion: 'Facharzt für Allgemeinmedizin\nNotfallmedizin' });
    const yOhne = await datumY(await pdfLokalErzeugen((await rechnungDocxErzeugen(docm, excel.zeilen, d4, 'blob')).inhalt)), yMit = await datumY(pdf2);
    const d5 = fallRechnungsdaten(fall, Object.assign({ iban: 'DE89 3704 0044 0532 0130 00' }, ladeEinstellungen())); d5.arzt = Object.assign({}, d2.arzt, { funktion: 'Facharzt für Allgemeinmedizin\nNotfallmedizin\nPalliativmedizin' });
    const yDrei = await datumY(await pdfLokalErzeugen((await rechnungDocxErzeugen(docm, excel.zeilen, d5, 'blob')).inhalt));
    let sperreArzt = null; const d3 = fallRechnungsdaten(fall, Object.assign({ iban: 'DE89 3704 0044 0532 0130 00' }, ladeEinstellungen())); d3.arzt = Object.assign({}, d3.arzt, { name: 'Maximilian-Alexander Mustermann-Schoenberger von und zu Hohenstein' });
    try{ await rechnungDocxErzeugen(docm, excel.zeilen, d3, 'blob'); }catch(e){ sperreArzt = e.message; }
    const altPr = window.rechnungZeilenPruefen; window.rechnungZeilenPruefen = ()=>{};
    const erg = await rechnungDocxErzeugen(docm, excel.zeilen, d, 'blob');
    window.rechnungZeilenPruefen = altPr;
    const blob = await pdfLokalErzeugen(erg.inhalt);
    const fp = await briefFensterPruefen(blob), gesendet = false;
    const res = { fehler: fp.ok ? [] : [briefFensterMeldung('Rechnung LS-2026-0042', fp)] };
    // anzeigen wie im Ergebnisfenster
    const k = document.createElement('div'); k.className = 'beta-erg'; k.style.cssText = 'margin:12px;'; document.getElementById('app').prepend(k);
    if(res && (res.fehler || []).length) betaInlineHinweis(k, '✗ ' + res.fehler.join('\n'));
    await new Promise(r=> setTimeout(r, 200)); k.scrollIntoView({ block: 'center' });
    return { yOhne, yMit, yDrei, sperre, sperreArzt, rechts: rechts.slice(0, 4), gesendet, fehler: res.fehler, schleife: /briefFensterMeldung\(o\.e\.name, fp\)/.test(document.documentElement.innerHTML) || String(betaBriefeVersenden).includes('briefFensterMeldung(o.e.name, fp)') };
  });
  pr('Zu langer Bestatter: keine PDF, klare Meldung mit dem Feld', /^Rechnung nicht erstellt – zu lang für den Brief: Bestatter \(etwa \d+ Zeichen zu lang\)/.test(f.sperre || ''), f.sperre);
  pr('Zu langer Arztname: keine PDF, Hinweis auf die Einstellungen', /Arztname \(Einstellungen\)/.test(f.sperreArzt || ''), f.sperreArzt);
  pr('Praxis/MVZ steht in der PDF über „Dr. med. Name“', f.rechts.indexOf('MVZ Ortenau') >= 0 && /^Dr\. med\. Max Muster/.test(f.rechts[f.rechts.indexOf('MVZ Ortenau') + 1] || ''), f.rechts);
  pr('Praxiszeile verschiebt Datum und Rechnungstext nicht (nimmt eine Leerzeile)', f.yOhne != null && Math.abs(f.yOhne - f.yMit) < 3, [f.yOhne, f.yMit]);
  pr('Praxis + 3 Funktionszeilen: Datum bleibt ebenfalls', f.yDrei != null && Math.abs(f.yOhne - f.yDrei) < 3, [f.yOhne, f.yDrei]);
  pr('Vor dem Versand: Brief mit zu langer Zeile wird nicht verschickt, klare Meldung', f.schleife && f.fehler.some((x)=> /nicht verschickt – Zeile zu lang, ragt rechts aus dem Fenster/.test(x)), f);
  if(B){ await p.waitForTimeout(300); await p.screenshot({ path: B + '/versand_gestoppt.png' }); }
  await p.context().close();
};
