// Gelöschte Erinnerung (Wunsch 27.12.2026): vor dem Neuausstellen fragen, die wievielte es wird; Versandvermerk der alten Fassung weg
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  const st = await p.evaluate(()=>{ const s = (d, v, g)=>{ const r = erinnerungStufen((k)=> d.includes(k), (k)=> v.includes(k), (k)=> (g || []).includes(k)); return r.naechste + '|' + r.fehlend + '|' + r.geplant; };
    return [s([], []), s([1], [1]), s([], [1]), s([2], [1, 2]), s([], [1], [1])]; });
  pr('Stufen: erste, zweite, gelöschte 1. und noch geplanter Brief', JSON.stringify(st) === JSON.stringify(['1||', '2||', '2|1|', '3|1|', '2||1']), st);
  await p.evaluate(async ()=>{
    const token = await msGraphTokenHolen(), docm = await graphDateiLaden(token, MSGRAPH_PFAD_WORDVORLAGE.pt), excel = await excelVorlageZeilenLaden(token, 'pt');
    const e0 = ladeEinstellungen(); e0.mahngebuehr = 'aus'; speichereEinstellungen(e0);
    const f = JSON.parse(JSON.stringify(ladeFaelle('pt')[0])); f.art = 'pt'; const d = fallRechnungsdaten(f, Object.assign({}, ladeEinstellungen(), { name: 'Dr. Test', bank: 'B', bic: 'COBADEFFXXX', iban: 'DE89370400440532013000', kontoinhaber: 'Dr. Test' }));
    const buf = await (await rechnungDocxErzeugen(docm, excel.zeilen, d, 'blob')).inhalt.arrayBuffer(), basis = renuDateiname(d.renu);
    const v = []; v[20] = 'LXP:1 | LXP:M1'; v[21] = '15.12.2026'; window.__v = v; window.__renu = d.renu; window.__log = {};
    graphItemLaden = async ()=> buf.slice(0); betaDateienAlle = async ()=> new Map([[(basis + '.docx').toLowerCase(), { id: 'x' }]]);
    docxHochladenMitPdf = async (t, o, n, b)=>{ __log.name = n; __log.text = (await (await JSZip.loadAsync(await b.arrayBuffer())).file('word/document.xml').async('string')).replace(/<[^>]+>/g, ''); return { pdfBlob: null, pdfItem: { id: 'y' } }; };
    betaDokumentFertig = async (t)=>{ __log.titel = t; betaOverlay.schliessen(); return true; };
    uebersichtLadenRepariert = async ()=> ({ basis: 'b' }); uebersichtAuswerten = ()=> ({ nachRenu: new Map([[d.renu, { nr: 7, v }]]) }); xlSitzung = async ()=> 's'; xlSitzungEnde = async ()=>{}; blattSchutzAufheben = async ()=> null; blattSchutzWiederherstellen = async ()=>{}; zelle = (u, a)=> a;
    gx = async (t, m, url, k)=>{ if(m === 'PATCH') (__log.patch = __log.patch || {})[url] = k.values[0][0]; return {}; };
  });
  const lauf = async (knopf)=>{
    await p.evaluate(()=>{ window.__log = {}; window.__lauf = betaMahnungErstellen({ renu: __renu, art: 'pt', z: { v: __v } }).then((x)=> ({ x, l: __log })); });
    await p.waitForFunction(()=> [...document.querySelectorAll('.beta-overlay.aktiv button')].some((b)=> b.textContent.trim() === '1. Erinnerung'), null, { timeout: 15000 });
    const text = await p.evaluate(()=> document.querySelector('.beta-overlay.aktiv').innerText); if(process.env.ZIEL && knopf === '1. Erinnerung') await p.screenshot({ path: process.env.ZIEL + '/erinnerung_frage.png' });
    await p.evaluate((k)=> [...document.querySelectorAll('.beta-overlay.aktiv button')].find((b)=> b.textContent.trim() === k).click(), knopf);
    return Object.assign(await p.evaluate(()=> window.__lauf), { text });
  };
  let r = await lauf('1. Erinnerung');
  pr('Frage nennt Datum und Versandvermerk der gelöschten Erinnerung', /1\. Erinnerung vom 15\.12\.2026 – als verschickt vermerkt/.test(r.text), r.text);
  pr('„1. Erinnerung“: wieder die erste, Datum neu, Versandvermerk nur dieser Erinnerung weg', r.x && /_Erinnerung 1$/.test(r.l.name) && /1\. Erinnerung/.test(r.l.text) && !/Erinnerung vom 15\.12/.test(r.l.text) && r.l.patch.U7 === 'LXP:1' && !!r.l.patch.V7, r.l);
  r = await lauf('2. Erinnerung');
  pr('„2. Erinnerung“: zählt weiter, nennt die erste, Vermerk bleibt', r.x && /_Erinnerung 2$/.test(r.l.name) && /der Erinnerung vom 15\.12\.2026/.test(r.l.text) && !!r.l.patch.X7 && !r.l.patch.U7, r.l);
  r = await lauf('Abbrechen'); pr('Abbrechen erstellt nichts', r.x === false && !r.l.name, r);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3)); await p.context().close();
};
