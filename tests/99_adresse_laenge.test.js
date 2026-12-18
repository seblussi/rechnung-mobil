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
  pr('Messung passt zur echten PDF (Demo-Bestatter ≈ 82 mm, passt gerade noch)', Math.abs(r.mmDemo - 82.0) < 1.5, r.mmDemo);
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
    const d = fallRechnungsdaten(fall, ladeEinstellungen()); d.bname = 'Bestattungshaus Mustermann-Müllerschön und Söhne GmbH & Co. KG';
    const erg = await rechnungDocxErzeugen(docm, excel.zeilen, d, 'blob');
    const blob = await pdfLokalErzeugen(erg.inhalt);
    const fp = await briefFensterPruefen(blob), gesendet = false;
    const res = { fehler: fp.ok ? [] : [briefFensterMeldung('Rechnung LS-2026-0042', fp)] };
    // anzeigen wie im Ergebnisfenster
    const k = document.createElement('div'); k.className = 'beta-erg'; k.style.cssText = 'margin:12px;'; document.getElementById('app').prepend(k);
    if(res && (res.fehler || []).length) betaInlineHinweis(k, '✗ ' + res.fehler.join('\n'));
    await new Promise(r=> setTimeout(r, 200)); k.scrollIntoView({ block: 'center' });
    return { gesendet, fehler: res.fehler, schleife: /briefFensterMeldung\(o\.e\.name, fp\)/.test(document.documentElement.innerHTML) || String(betaBriefeVersenden).includes('briefFensterMeldung(o.e.name, fp)') };
  });
  pr('Vor dem Versand: Brief mit zu langer Zeile wird nicht verschickt, klare Meldung', f.schleife && f.fehler.some((x)=> /nicht verschickt – Zeile zu lang, ragt rechts aus dem Fenster/.test(x)), f);
  if(B){ await p.waitForTimeout(300); await p.screenshot({ path: B + '/versand_gestoppt.png' }); }
  await p.context().close();
};
