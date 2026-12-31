// 31.12.2026: kein Datenfeld darf wie ein Benutzername oder Passwort aussehen (Name bei GKV wurde als Passwortfeld erkannt)
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1500);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); });
  const seiten = [['Start', 'ansichtStart()'], ['LS', "ansichtMaske('ls')"], ['PT', "ansichtMaske('pt')"], ['GKV', "document.querySelector('button.gkv') ? document.querySelector('button.gkv').click() : 0"], ['Rechnungen', 'ansichtRechnungenGesamt()'], ['Fahrtenbuch', 'ansichtFahrtenbuch()'], ['Einstellungen', 'ansichtEinstellungen()'], ['Dienst', 'liveDienstDialog()']];
  const schlecht = {}, zahl = {};
  for(const [n, f] of seiten){ await p.evaluate((f)=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); if(/button.gkv/.test(f)) ansichtStart(); try{ (0, eval)(f); }catch(e){ window.__e = String(e); } }, f); await p.waitForTimeout(1300);
    const r = await p.evaluate(()=>{ const ok = /^(name|email|street-address|one-time-code|dienstdoc-daten|username|current-password|new-password)$/, l = [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=date]):not([type=time]):not([type=file]):not([type=range]):not([type=color]), textarea')]; return { n: l.length, pw: l.filter((x)=> x.type === 'password').map((x)=> x.id), x: l.filter((x)=> x.type !== 'password' && !ok.test(x.getAttribute('autocomplete') || '')).map((x)=> x.id || x.outerHTML.slice(0, 90)), gkv: (document.getElementById('gkvName') || { getAttribute(){ return null; } }).getAttribute('autocomplete') }; });
    zahl[n] = r.n; if(r.pw.length || r.x.length) schlecht[n] = r; if(n === 'GKV') pr('GKV: Name ist ein Datenfeld', r.gkv === 'dienstdoc-daten', r); }
  pr('Auf allen Seiten: kein Passwortfeld, jedes Datenfeld gekennzeichnet', !Object.keys(schlecht).length && zahl.LS > 5 && zahl.PT > 5, { schlecht, zahl });
  pr('keine Skriptfehler', !p.fehler.length, p.fehler); await p.context().close();
};
