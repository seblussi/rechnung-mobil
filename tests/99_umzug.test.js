// Wunsch 20.12.2026: Umzugsdatei für die neue App (Launch) -- verschlüsselt, ohne Microsoft-Anmeldung und Freischaltcode
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 900 });
  await oeffnen(p, basis); await appLaeuft(p);
  const r = await p.evaluate(async ()=>{
    document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv'));
    LS.set('app_zugangscode', 'a01-geheim'); LS.set('ms_eigen_rt', 'geheimes-token'); LS.set('betreiber_statistik_schluessel', 'sgeheim'); LS.set('konto_schluessel', 'K'.repeat(43)); await Speicher.warten();
    const liste = await umzugDateiliste('demo'), mitte = [], x = await umzugPaket('Tannenzapfen Fahrrad Kompott', liste, 'demo', '', (a)=> mitte.push(a));
    const b = new Uint8Array(await x.blob.arrayBuffer()), t = new TextDecoder().decode(b.subarray(0, 65536)), M = 'RECHNUNGSAPP-SICHERUNG v1\n', ende = t.indexOf('\n', M.length), kopf = JSON.parse(t.slice(M.length, ende));
    const falsch = await Krypto.auswickeln(kopf.schluessel, 'falsch', false), h = await Krypto.auswickeln(kopf.schluessel, 'Tannenzapfen Fahrrad Kompott', false);
    const s = await Krypto.jsonEnt(h.key, b.subarray(new TextEncoder().encode(t.slice(0, ende + 1)).length));
    window._umzug = Krypto.b64(b);
    const ab = await umzugPaket('Tannenzapfen Fahrrad Kompott', liste, 'demo', '2026');
    return { magie: t.startsWith(M), quelle: kopf.quelle, falsch: falsch === null, kv: Object.keys(s.kv), faelle: s.faelle, n: s.dateien.length, pfade: s.dateien.map((d)=> d.meta.pfad), klar: /geheimes-token|a01-geheim|sgeheim/.test(JSON.stringify(s)), mitte: mitte[mitte.length - 1], leer: s.dateien.filter((d)=> !d.daten).length, abN: ab.dateien, sf: s.quelle, ls: JSON.parse(s.kv.faelle_ls).length };
  });
  pr('Umzugsdatei: Format der neuen App, als Alpha gekennzeichnet, nur mit Passwort lesbar', r.magie && r.quelle === 'alpha' && r.sf === 'alpha' && r.falsch, r);
  pr('Fälle, Konto-Schlüssel und Dateien sind drin', r.kv.includes('faelle_ls') && r.kv.includes('gkv_faelle') && r.kv.includes('konto_schluessel') && r.ls === r.faelle.ls && r.n > 50 && !r.leer && r.mitte === 1, { n: r.n, f: r.faelle });
  pr('Microsoft-Anmeldung, Freischaltcode und Statistik-Schlüssel bleiben draußen', !r.klar && !r.kv.some((k)=> /^ms_|zugangscode|betreiber/.test(k)), r.kv);
  pr('Übersicht, Fahrtenbuch, Arztdaten dabei; Word-Vorlagen und Abgleichdateien nicht', ['Übersicht gestellter Rechnungen.xlsx', 'Fahrdienst Dokumentation.xlsx', 'einstellungen.ini'].every((n)=> r.pfade.includes('KVBW Onedrive/' + n)) && !r.pfade.some((x)=> /Vorlage_.*\.doc|rechnungserfassung_|Sicherungen\//.test(x)), r.pfade.filter((x)=> !/fertige/.test(x)));
  pr('„nur ab 2026“ lässt ältere Rechnungsdateien weg', r.abN < r.n && r.abN > 2, { alle: r.n, ab: r.abN });
  if(process.env.UMZUG_DATEI) require('fs').writeFileSync(process.env.UMZUG_DATEI, Buffer.from(await p.evaluate(()=> window._umzug), 'base64'));
  await p.evaluate(()=> ansichtEinstellungen('export')); await p.waitForTimeout(500);
  pr('Einstellungen › Export: Knopf „Umzugsdatei erstellen“', await p.locator('#btnUmzugExport').isVisible().catch(()=> false));
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/umzug1.png' });
  p.evaluate(()=> umzugExport()).catch(()=>{}); await p.waitForTimeout(1500);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/umzug2.png' });
  pr('Dialog nennt Dateien und Größe', /Alles wandert in eine verschlüsselte Datei/.test(await p.evaluate(()=> (document.querySelector('.beta-overlay.aktiv') || document.body).textContent)));
  await p.context().close();
};
