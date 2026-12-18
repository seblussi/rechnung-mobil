// Wunsch 18.12.2026: Praxis/MVZ-Feld in den Arztinfos; Breitenprüfung für Arztname, Adresse, E-Mail
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); LS.set('seitenhilfe', false); });
  await p.evaluate(()=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); ansichtEinstellungen(); });
  await p.waitForTimeout(800);
  await p.evaluate(()=> einstGeheZu('ini_ARZTNAME'));
  await p.waitForTimeout(900);
  const r = await p.evaluate(async ()=>{
    await document.fonts.load('11pt "Arimo Rechnung"');
    const pr = document.getElementById('ini_ARZTPRAXIS'), na = document.getElementById('ini_ARZTNAME'), ma = document.getElementById('ini_ARZTEMAIL');
    const out = { praxis: !!pr, vorName: !!(pr && na && (pr.compareDocumentPosition(na) & 4)), label: pr ? (pr.closest('label, .feld, .einstellung-zeile, div') || pr.parentElement).textContent.trim().slice(0, 80) : '' };
    const tippen = (el, t)=>{ el.value = t; el.dispatchEvent(new Event('input', { bubbles: true })); };
    tippen(pr, 'MVZ Ortenau – Medizinisches Versorgungszentrum für Allgemeinmedizin GmbH');
    out.praxisHinweis = (pr.parentElement.querySelector('.adr-zu-lang') || {}).textContent || '';
    tippen(ma, 'max.muster@'); out.mailHinweis = (ma.parentElement.querySelector('.adr-zu-lang') || {}).textContent || '';
    tippen(ma, 'max@praxis.de'); out.mailOk = !ma.parentElement.querySelector('.adr-zu-lang');
    pr.scrollIntoView({ block: 'center' });
    return out;
  });
  pr('Einstellungen: Feld „Praxis / MVZ“ über dem Namen', r.praxis && r.vorName, r);
  pr('Zu lange Praxis: Hinweis, Speichern erlaubt, PDF erst nach dem Kürzen', /Zu lang für den Briefkopf – bitte um etwa \d+ Zeichen kürzen\. Speichern geht, eine Rechnung \(PDF\) aber erst nach dem Kürzen\./.test(r.praxisHinweis), r.praxisHinweis);
  pr('E-Mail: Formatprüfung', /nicht wie eine E-Mail-Adresse/.test(r.mailHinweis) && r.mailOk, r);
  if(B){ await p.waitForTimeout(200); await p.screenshot({ path: B + '/arzt_praxis.png' }); }
  await p.context().close();
};
