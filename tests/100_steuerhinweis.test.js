// Steuerhinweis bei GOÄ 70/75/80/85 (Wunsch 28.12.2026): nur in der App, nichts auf der Rechnung
const fs = require('fs'); const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  const bild = (n)=> process.env.BILDER ? p.screenshot({ path: process.env.BILDER + '/steuer_' + n + '.png' }) : null;
  const nr = await p.evaluate(()=> ['70','75','80','85','1','50','95','101'].filter(z=> steuerHinweis(z)).join());
  pr('Hinweis nur bei 70, 75, 80, 85', nr === '70,75,80,85', nr);
  await p.evaluate(()=>{ window.__neu = betaEigenePositionDialog('pt'); });
  await p.fill('#eigSuche', '70'); await p.click('#eigTreffer button >> nth=0'); await p.waitForTimeout(300);
  const d = await p.evaluate(()=> ({ z: document.getElementById('eigZiffer').value, h: document.getElementById('eigSteuer').textContent }));
  pr('Dialog „Eigene Position“: Hinweis bei 70', d.z === '70' && /selbst prüfen/.test(d.h), d); await bild('dialog');
  await p.fill('#eigZiffer', '1');
  pr('Dialog: bei Ziffer 1 kein Hinweis', await p.evaluate(()=> document.getElementById('eigSteuer').textContent === ''));
  await p.fill('#eigZiffer', '70'); await p.click('#betaOverlay button:has-text("Speichern"), button:has-text("Speichern") >> visible=true');
  const id = await p.evaluate(async ()=> (await window.__neu || {}).id);
  pr('Position gespeichert', !!id, id);
  await p.evaluate((id)=>{ ansichtPositionen('pt', new Set(['50']), null, ()=>{}, 0); }, id);
  const sicht = ()=> p.evaluate((id)=>{ const z = document.querySelector('.position-zeile input[data-ziffer="' + id + '"]').closest('.position-zeile'); z.scrollIntoView({ block: 'center' });
    return { da: [...document.querySelectorAll('.pos-steuer')].length, sichtbar: getComputedStyle(z.querySelector('.pos-steuer')).display !== 'none' }; }, id);
  const a = await sicht();
  await p.click('.position-zeile:has(input[data-ziffer="' + id + '"]) .bez-text'); await p.waitForTimeout(500);
  const b = await sicht(); await bild('maske');
  pr('Auswahl: Hinweis erscheint erst, wenn die Position angehakt ist', a.da === 1 && !a.sichtbar && b.sichtbar, { a, b });
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3));
  await p.context().close();
};
