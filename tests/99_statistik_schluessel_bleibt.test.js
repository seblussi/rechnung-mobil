// Fehler 22.12.2026: Nach Server-Updates war der Statistik-Schlüssel weg (ein einziges 403 löschte ihn)
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.addInitScript(()=>{ try{ localStorage.setItem('konto_vorschau', 'true'); }catch(_){} }); await p.setViewportSize({ width: 390, height: 700 }); await oeffnen(p, basis); await appLaeuft(p);
  const s = await p.evaluate(async ()=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); window.__s = 403; window.fetch = async ()=> new Response(JSON.stringify({ message: 'x' }), { status: window.__s }); LS.set('betreiber_statistik_schluessel', 'stat-x'); designGlobalNav(); await ansichtBetreiberStatistik();
    return { schl: LS.get('betreiber_statistik_schluessel', ''), an: betreiberAn(), t: document.getElementById('app').textContent, kn: !!document.getElementById('bsNochmal') }; });
  pr('Server lehnt kurz ab: Schlüssel und Reiter bleiben, „Erneut versuchen“', s.schl === 'stat-x' && s.an && s.kn && /bleibt gespeichert/.test(s.t), s);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/schluessel_bleibt.png' });
  const n = await p.evaluate(async ()=>{ document.getElementById('bsNeu').click(); await new Promise(r=> setTimeout(r, 300)); document.getElementById('bsSchluessel').value = 'falsch'; [...document.querySelectorAll('.beta-overlay.aktiv button')].find((b)=> b.textContent === 'Anzeigen').click(); await new Promise(r=> setTimeout(r, 500)); return { schl: LS.get('betreiber_statistik_schluessel', ''), t: document.getElementById('app').textContent }; });
  pr('Falsch eingetippter anderer Schlüssel ersetzt den gespeicherten nicht', n.schl === 'stat-x' && /Schlüssel falsch/.test(n.t), n);
  await p.context().close();
};
