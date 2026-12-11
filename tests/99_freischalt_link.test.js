// Aushang (Wunsch 12.12.2026): Link/QR mit ?freischalt=CODE traegt den Freischaltcode ins Feld ein
const { geraet, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await p.goto(basis + 'Rechnungserfassung_Mobil.html?freischalt=w01-k7mp-3xra');
  await p.waitForFunction(()=> typeof ansichtStart === 'function' && typeof LS !== 'undefined', null, { timeout: 40000 }); await p.waitForTimeout(1500);
  const r = await p.evaluate(()=>{
    const gemerkt = LS.get('freischalt_vorschlag', ''), url = location.search;
    LS.set('app_zugangscode', ''); appCodeTor();
    const f = document.getElementById('actCode');
    return { gemerkt, url, feld: f && f.value };
  });
  pr('Code aus dem Link gemerkt, Adresse wieder ohne Code', r.gemerkt === 'w01-k7mp-3xra' && !/freischalt/.test(r.url), r);
  pr('Freischaltung: Feld schon ausgefüllt', r.feld === 'w01-k7mp-3xra', r);
  await p.context().close();
};
