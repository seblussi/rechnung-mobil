// Fix 28.12.2026: geloeschte Erinnerung verschwindet sofort aus der Liste, auch wenn der Ordner-Stempel gleich bleibt und OneDrive die Datei noch kurz nennt
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(500);
  const r = await p.evaluate(async ()=>{ const w = (ms)=> new Promise((ok)=> setTimeout(ok, ms)), b0 = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b0) b0.click();
    const v = []; v[0] = 'P'; v[1] = '01.12.2026'; v[5] = 'Muster'; v[6] = 'Eva'; v[15] = 50; v[16] = 'ME-001'; v[20] = ''; const b = renuDateiname('ME-001'), ue = { zeilen: [{ nr: 2, v }] }, geloescht = [];
    const ordner = [b + '.pdf', b + '_Erinnerung 1.pdf', b + '_Erinnerung 2.pdf'].map((name, i)=> ({ id: 'id' + i, name }));
    betaZiel = ()=> ({ echt: true, ordner: 'O', uebersicht: 'U', key: 'k' }); betaZielKey = ()=> 'k'; uebersichtLadenRepariert = async ()=> ue; uebersichtAuswerten = ()=> ({ nachRenu: new Map([['ME-001', ue.zeilen[0]]]), nachFp: new Map(), nachNr: new Map() });
    odStempel = async ()=> 'gleich'; msGraphTokenHolen = async ()=> 't'; betaOverlay.frage = async ()=> true;
    gx = async (t, m, url)=>{ if(m === 'DELETE'){ geloescht.push(decodeURIComponent(url)); return {}; } return /children/.test(url) && !/\.word/.test(url) ? { value: ordner } : { value: [] }; };   // nennt die geloeschten weiter
    const typen = ()=> betaEintraegeBauen(betaGesamtCache).map((e)=> e.typ).join();
    betaGesamtCache = null; try{ await ZwSpeicher.setzen('rechnungsliste', null); }catch(_){}
    await ansichtRechnungenGesamt(true); await w(400); const vor = typen(), e = betaEintraegeBauen(betaGesamtCache).find((x)=> x.typ === 'M1');
    const ok = await betaAktionLoeschen([e]); const sofort = typen(); await ansichtRechnungenGesamt('still'); await w(500); const danach = typen(); await ansichtRechnungenGesamt(true); await w(500); const neu = typen();
    ordner.push({ id: 'id9', name: b + '_Erinnerung 1.pdf' }); ordner.splice(1, 1); await ansichtRechnungenGesamt(true); await w(500); return { vor, ok, sofort, danach, neu, wieder: typen(), geloescht }; });
  pr('Gelöschte Erinnerung ist sofort weg und bleibt weg', r.vor === 'ORIG,M1,M2' && r.ok === true && r.sofort === 'ORIG,M2' && r.danach === 'ORIG,M2' && r.neu === 'ORIG,M2' && r.geloescht.some((x)=> /_Erinnerung 1\.pdf/.test(x)), r);
  pr('Eine neu erstellte mit derselben Nummer erscheint wieder', r.wieder === 'ORIG,M1,M2', r.wieder);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3)); await p.context().close();
};
