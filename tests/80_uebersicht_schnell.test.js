// Wunsch 09.12.2026: Rechnungsübersicht zum Anzeigen schneller laden -- Datei herunterladen und im Gerät lesen (SheetJS)
// statt der langsamen Excel-Schnittstelle; Ergebnis muss genauso aussehen wie über die Schnittstelle.
const fs = require('fs'), path = require('path');
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  const datei = fs.readFileSync(path.join(__dirname, '..', 'starter', 'Uebersicht_gestellter_Rechnungen.xlsx'));
  let inhaltAbrufe = 0, apiAbrufe = 0;
  await p.route(/graph\.microsoft\.com/, async (r)=>{
    const u = r.request().url();
    if(/\/content(\?|$)/.test(u)){ inhaltAbrufe++; return r.fulfill({ status: 200, body: datei, headers: { 'content-type': 'application/octet-stream', 'access-control-allow-origin': '*' } }); }
    apiAbrufe++; return r.fulfill({ status: 503, body: '{}', headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
  });
  await oeffnen(p, basis); await appLaeuft(p);
  const e = await p.evaluate(async ()=>{
    const demo = window.DEMO_MODUS; window.DEMO_MODUS = false;   // Demo nur fuer den Start; hier echte Abrufe (nachgebildet)
    LS.set('xl_geschrieben', 0);
    const schnell = await uebersichtSchnellLaden('tok', betaZiel().uebersicht);
    // Vergleich: gleiche Datei ueber die Notfall-Nachbildung der Excel-Schnittstelle (liest ebenfalls mit SheetJS, Zelle fuer Zelle)
    LS.set('xl_geschrieben', Date.now());
    const gesperrt = await uebersichtSchnellLaden('tok', betaZiel().uebersicht);
    window.DEMO_MODUS = demo;
    let api = null; try{ api = await uebersichtLaden('tok', betaZiel().uebersicht); }catch(_){}
    const gleich = !!api && api.zeilen.length === schnell.zeilen.length && api.zeilen.every((z, i)=> z.nr === schnell.zeilen[i].nr && z.v.every((x, j)=> String(x) === String(schnell.zeilen[i].v[j] == null ? '' : schnell.zeilen[i].v[j])));
    return { blatt: schnell && schnell.blatt, n: schnell && schnell.zeilen.length, kopf: schnell && schnell.zeilen[0].v.slice(0, 6), nr1: schnell && schnell.zeilen[0].nr,
      url: schnell && /\/workbook\/worksheets\('/.test(schnell.blattUrl), gesperrt: gesperrt === null, gleich, apiN: api && api.zeilen.length, ana: schnell ? Object.keys(uebersichtAuswerten(schnell)).length : 0 };
  });
  pr('Übersicht schnell: Datei geladen und im Gerät gelesen, erstes Blatt, Kopfzeile = Zeile 1, auswertbar', e.blatt && e.n >= 1 && e.nr1 === 1 && e.url && e.ana > 0 && e.gleich, Object.assign({ inhaltAbrufe, apiAbrufe }, e));
  pr('Kurz nach eigener Excel-Änderung: wieder über die Excel-Schnittstelle (Datei wäre noch veraltet)', e.gesperrt, e);
  pr('keine Seitenfehler', !p.fehler.length && !p.csp.length, { f: p.fehler, csp: p.csp });
  await p.context().close();
};
