// Fehler 22.12.2026: „Basis testen“ in der Konsole, danach „30 Tage kostenlos testen“ -> Gerät zeigte weiter Basis
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await p.addInitScript(()=>{ try{ localStorage.setItem('konto_vorschau', 'true'); localStorage.setItem('seitenhilfe', 'false'); }catch(_){} });
  await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1200);
  const start = await p.evaluate(async ()=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv'));
    window.kontoServerAn = kontoServerAn = ()=> true;
    let pro = { stufe: 'basis', vorgabe: '', testGenutzt: false, testBis: '', abo: null }; window.__auf = [];
    kontoAnfrage = async (a)=>{ window.__auf.push(a); if(a === 'pro-test') pro = { stufe: 'test', vorgabe: '', testGenutzt: true, testBis: new Date(Date.now() + 30 * 864e5).toISOString(), abo: null }; return { ok: true, pro, guthaben: 0, buchungen: [], preise: { brief: 150, seite: 10, inklusiveSeiten: 1, normal: 150 }, betraege: [1000], zahlarten: ['stripe'] }; };
    proMerken(pro); LS.set('basis_test', true);
    const o = { vor: proStufe() }; const box = document.createElement('div'); box.innerHTML = kontoProKarteHtml({}); o.karteVor = box.textContent;
    o.ok = await proTestStartenAusInfo(); o.nach = proStufe(); o.bt = LS.get('basis_test', false); box.innerHTML = kontoProKarteHtml({}); o.karte = box.textContent; o.frage = proNoetig('Fahrtenbuch'); o.dialog = !!document.querySelector('.beta-overlay.aktiv'); o.plakette = proPlaketteHtml(); return o; });
  pr('Basis-Test: Karte sagt es und bietet „Basis-Test beenden“', start.vor === 'basis' && /Basis-Test beenden/.test(start.karteVor), start);
  pr('30-Tage-Test gestartet: Basis-Test endet, Konto zeigt Test, Pro-Funktion ohne Nachfrage', start.ok && start.nach === 'test' && !start.bt && /TEST/.test(start.karte) && !/BASIS/.test(start.karte) && start.frage === true && !start.dialog && /PRO/.test(start.plakette), start);
  await p.evaluate(()=>{ LS.set('basis_test', true); ansichtKontoPro(); }); await p.waitForTimeout(500);
  if(process.env.ZIEL){ await p.evaluate(()=> window.scrollTo(0, 0)); await p.screenshot({ path: process.env.ZIEL + '/bt1.png' }); }
  await p.click('[data-basistest-aus]'); await p.waitForTimeout(500);
  const e = await p.evaluate(()=> ({ st: proStufe(), weg: !document.querySelector('[data-basistest-aus]'), knopf: document.getElementById('ktAbo').textContent }));
  pr('Schon laufender Test: „Basis-Test beenden“ auf der Pro-Seite zeigt ihn sofort', e.st === 'test' && e.weg && /Pro-Test läuft bis/.test(e.knopf), e);
  if(process.env.ZIEL){ await p.evaluate(()=>{ LS.set('basis_test', true); ansichtKonto(); }); await p.waitForTimeout(1200); await p.screenshot({ path: process.env.ZIEL + '/bt2.png' }); await p.click('#ktProKarte [data-basistest-aus]'); await p.waitForTimeout(1200); await p.screenshot({ path: process.env.ZIEL + '/bt3.png' }); }
  pr('keine Skriptfehler', p.fehler.length === 0, p.fehler.slice(0, 3)); await p.context().close();
};
