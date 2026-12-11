// Wunsch 11.12.2026: Lese-Kopie des Fahrtenbuchs. OneDrive bleibt Hauptquelle; unveränderte Datei -> Kopie statt
// Excel-Lesen, geänderte Datei -> neu lesen, ohne Verbindung -> aus der Kopie lesen.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  const r = await p.evaluate(async ()=>{
    LS.set('seitenhilfe', false); try{ betaOverlay.schliessen(); }catch(_){}
    window.__fbKopieTest = true; LS.set('xl_geschrieben', 0);
    let lesen = 0; const f0 = window.fetch; window.fetch = function(u, o){ if(/usedRange/.test(String(u && u.url || u))) lesen++; return f0.apply(this, arguments); };
    const o = {};
    fbStempelMerk = { st: null, am: 0 };
    const b1 = await fbBuchLaden(null, null); o.erst = lesen; o.n1 = b1.dienste.reduce((a, d)=> a + d.faelle.length, 0); await new Promise(r=> setTimeout(r, 400));
    o.kopie = !!(await ZwSpeicher.holen('fb_blatt_' + b1.blatt)); o.info = !!(await ZwSpeicher.holen('fb_info'));
    fbStempelMerk = { st: null, am: 0 };
    const b2 = await fbBuchLaden(null, null); o.zweit = lesen - o.erst; o.n2 = b2.dienste.reduce((a, d)=> a + d.faelle.length, 0);
    // Datei in OneDrive geaendert (anderer Stempel) -> neu lesen
    const k = await ZwSpeicher.holen('fb_blatt_' + b1.blatt); k.stempel = 'alt'; await ZwSpeicher.setzen('fb_blatt_' + b1.blatt, k);
    const ki = await ZwSpeicher.holen('fb_info'); ki.stempel = 'alt'; await ZwSpeicher.setzen('fb_info', ki);
    fbStempelMerk = { st: null, am: 0 }; const vor = lesen;
    await fbBuchLaden(null, null); o.geaendert = lesen - vor;
    // ohne Verbindung/Anmeldung: aus der Kopie
    const tok = window.msGraphTokenHolen; window.msGraphTokenHolen = async ()=> null; const vor2 = lesen;
    try{ const b3 = await fbBuchLaden(null, null); o.offline = b3.dienste.reduce((a, d)=> a + d.faelle.length, 0); o.offStand = fbOfflineStand > 0; o.offLesen = lesen - vor2; }
    catch(e){ o.offFehler = e.message; }
    // kurz nach eigenem Schreiben: immer frisch
    window.msGraphTokenHolen = tok; LS.set('xl_geschrieben', Date.now()); fbStempelMerk = { st: null, am: 0 }; const vor3 = lesen;
    await fbBuchLaden(null, null); o.nachSchreiben = lesen - vor3;
    window.fetch = f0; return o;
  });
  pr('Erstes Lesen aus OneDrive, Kopie angelegt', r.erst >= 1 && r.kopie && r.info && r.n1 > 0, r);
  pr('Unveränderte Datei: Kopie, kein Excel-Lesen, gleicher Inhalt', r.zweit === 0 && r.n2 === r.n1, r);
  pr('Geänderte Datei: neu gelesen', r.geaendert >= 1, r);
  pr('Ohne Verbindung: aus der Kopie, gleicher Inhalt', !r.offFehler && r.offline === r.n1 && r.offStand && r.offLesen === 0, r);
  pr('Kurz nach eigenem Schreiben: frisch gelesen', r.nachSchreiben >= 1, r);
  // PDF-Kopie: einmal holen, dann ohne Verbindung aus dem Geraet
  const pk = await p.evaluate(async ()=>{
    let n = 0; window.graphItemLaden = async ()=>{ n++; return new TextEncoder().encode('%PDF-1.4 test').buffer; };
    const b1 = await pdfKopieHolen('X1'); const tok = window.msGraphTokenHolen; window.msGraphTokenHolen = async ()=> null;
    const b2 = await pdfKopieHolen('X1'); let fehl = ''; try{ await pdfKopieHolen('X2'); }catch(e){ fehl = e.message; }
    window.msGraphTokenHolen = tok; return { n, gleich: (await b1.text()) === (await b2.text()), fehl };
  });
  pr('PDF-Kopie: einmal geladen, danach ohne Verbindung aus dem Gerät; fehlende mit klarer Meldung', pk.n === 1 && pk.gleich && /noch nicht auf dem Gerät/.test(pk.fehl), pk);
  // doppelte laufende Nummer -> einmal melden
  const dn = await p.evaluate(async ()=>{
    LS.set('renu_doppelt_gemeldet', ''); const je = new Map([[46, ['MS261210-046']], [47, ['MS261211-047', 'AB261211-047']]]);
    const d1 = renuDoppelteMelden(je).length; await new Promise(r=> setTimeout(r, 900));
    const t = (document.querySelector('.beta-overlay.aktiv') || {}).innerText || ''; try{ betaOverlay.schliessen(); }catch(_){}
    renuDoppelteMelden(je); await new Promise(r=> setTimeout(r, 900)); const zweit = !!document.querySelector('.beta-overlay.aktiv');
    return { d1, t: t.slice(0, 160), zweit };
  });
  pr('Doppelte Rechnungsnummer: Meldung einmal, mit Nummern', dn.d1 === 1 && /047/.test(dn.t) && /AB261211-047/.test(dn.t) && !dn.zweit, dn);
  // Originale bearbeiteter Fotos nach 6 Monaten weg, juengere bleiben
  const og = await p.evaluate(()=>{
    const alt = new Date(Date.now() - 200 * 864e5).toISOString(), neu = new Date().toISOString();
    LS.set('doku_DTEST', { id: 'DTEST', fotos: [{ name: 'a.jpg', am: alt, oben: true, bearbeitet: alt, original: 'a_original.jpg', originalOben: false }, { name: 'b.jpg', am: neu, oben: true, bearbeitet: neu, original: 'b_original.jpg' }] });
    const dm = window.DEMO_MODUS; window.DEMO_MODUS = false; let n = -1; try{ n = dokuOriginaleAufraeumen(); }finally{ window.DEMO_MODUS = dm; }
    const d = LS.get('doku_DTEST', null); return { n, a: d.fotos[0].original || '', b: d.fotos[1].original || '' };
  });
  pr('Originale: nach 6 Monaten gelöscht, jüngere bleiben', og.n === 1 && !og.a && og.b === 'b_original.jpg', og);
  // Fahrtenbuch-Ansicht ohne Verbindung: aus der Kopie, mit Hinweis
  await p.evaluate(async ()=>{ fbBuchCache = null; fbBuchJe.clear(); window.msGraphTokenHolen = async ()=> null; ansichtFahrtenbuch(); });
  await p.waitForSelector('.fb-offline', { timeout: 15000 }).catch(()=>{});
  const fo = await p.evaluate(()=> ({ hinweis: (document.querySelector('.fb-offline') || {}).textContent || '', dienste: document.querySelectorAll('#fbxInhalt .fbx-tag, #fbxInhalt [data-dienst], #fbxInhalt .fbx-dienst').length, fehler: (document.querySelector('#fbxInhalt .gkv-warn') || {}).textContent || '' }));
  pr('Fahrtenbuch ohne Verbindung: Inhalt aus der Kopie, Hinweis mit Stand', /Ohne Verbindung/.test(fo.hinweis) && !fo.fehler, fo);
  if(process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/fb_offline.png' });
  await p.evaluate(()=>{ ansichtEinstellungen && ansichtEinstellungen(); });
  await p.waitForTimeout(800);
  const st = await p.evaluate(()=>{ document.querySelectorAll('.app-toast, .toast, [class*="toast"]').forEach(t=> t.remove()); const c = document.getElementById('chkFreigabe2J'); if(c){ const a = c.closest('.abschnitt'); const k = a.querySelector('.trennlinie'); if(k) k.click(); a.scrollIntoView({ block: 'start' }); } return { da: !!c, an: c && c.checked }; });
  pr('Einstellung „älter als 2 Jahre freigeben“ da, standardmäßig an', st.da && st.an, st);
  if(process.env.BILDER){ await p.waitForTimeout(400); await p.screenshot({ path: process.env.BILDER + '/speicher_einstellung.png' }); }
  pr('keine Seitenfehler', !p.fehler.length, p.fehler);
};
