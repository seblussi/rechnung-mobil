// Wunsch 22.12.2026: Assistent -- Titel in der Reihenfolge der Einstellungen, sofort vor dem Namen; Hinweise in der gelben Box
const { geraet, oeffnen } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await oeffnen(p, basis); await p.waitForTimeout(1500);
  const r = await p.evaluate(async ()=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); LS.set('einr_aus_einst', true); ansichtEinrichtung('daten');
    const o = { titel: [...document.querySelectorAll('[data-titel]')].map((b)=> b.textContent) };
    document.querySelectorAll('[data-titel]').forEach((b)=>{ if(b.classList.contains('an') !== (b.dataset.titel === 'TITEL_DRMED')) b.click(); }); o.vor = document.getElementById('einrNameTitel').textContent;
    const m = document.querySelector('[data-ini="ARZTEMAIL"]'); m.value = ''; [...document.querySelectorAll('.einr-knoepfe [data-einr].btn-primaer')][0].click(); await new Promise((x)=> setTimeout(x, 300));
    const e = document.getElementById('einrDatenInfo'); o.t = e.textContent; o.k = e.className; o.bg = getComputedStyle(e).backgroundColor; return o; });
  pr('Titel: Dr. med. zuerst, gewählter Titel steht vor dem Namen', r.titel.join('|') === 'Dr. med.|Dr.|Priv.-Doz.|Prof.' && r.vor === 'Dr. med.', r);
  pr('Hinweis auf fehlende Angaben in der gelben Box', /^Bitte noch eintragen: .*E-Mail/.test(r.t) && /gkv-warn/.test(r.k) && r.bg !== 'rgba(0, 0, 0, 0)', r);
  pr('keine Skriptfehler', p.fehler.length === 0, p.fehler.slice(0, 3));
  await p.context().close();
};
