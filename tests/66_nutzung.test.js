// Nutzungsstatistik in der Alpha (Wunsch 11.12.2026): kein eigener Schalter und keine Frage mehr -- die Statistik
// gehoert zur Testteilnahme (Bedingungen Nr. 7); Meldung ohne Kennung, hoechstens woechentlich; im Demo nie.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1200);
  const r = await p.evaluate(async ()=>{
    const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click();
    ansichtEinstellungen(); await new Promise((res)=> setTimeout(res, 400));
    const k = [...document.querySelectorAll('#app *')].reverse().find((x)=> x.children.length <= 2 && /^\s*Datenschutz (&|&amp;) Haftung\s*▸?\s*$/i.test(x.textContent)); if(k) k.click();
    await new Promise((res)=> setTimeout(res, 300));
    const schalter = !!document.getElementById('chkNutzung');
    const demo = nutzungErlaubt();
    window.DEMO_MODUS = false; const echt = nutzungErlaubt(); window.DEMO_MODUS = true;
    const ds = alphaDatenschutzHtml();
    return { schalter, demo, echt, ds: /einmal pro Woche ohne Kennung/.test(ds) };
  });
  pr('Datenschutz & Haftung: kein Schalter „Anonyme Nutzungsstatistik“ mehr', !r.schalter, r);
  pr('Statistik in der Alpha immer an (außer im Demo)', r.echt === true && r.demo === false, r);
  pr('Datenschutzerklärung nennt die wöchentliche Meldung ohne Kennung', r.ds, r);
  await p.context().close();
};
