// Wunsch 10.12.2026: Zurück-Pfeil überall als dickeres SVG wie Teilen/Download; in der Fotodoku mittig im Button.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); try{ betaOverlay.schliessen(); }catch(_){} });
  const html = await p.evaluate(()=> document.documentElement.outerHTML);
  pr('Kein Text-Pfeil ← mehr im Kopf', !/>(←|&#8592;)<\/button>/.test(html));
  await p.evaluate(()=> ansichtRechnungenGesamt(false));
  await p.waitForTimeout(1500);
  const k = await p.evaluate(()=>{ const b = document.getElementById('btnZurueck'), s = b && b.querySelector('svg.pfeil-zurueck');
    return { svg: !!s, dicke: s ? getComputedStyle(s).strokeWidth : '' }; });
  pr('Kopf: Zurück-Pfeil ist SVG mit Strichstärke ≥ 2', k.svg && parseFloat(k.dicke) >= 2, k);
  if(B) await p.screenshot({ path: B + '/pfeil_kopf.png', clip: { x: 0, y: 0, width: 412, height: 120 } });
  await p.evaluate(()=>{ const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
    window.dokuLaden = ()=> ({ id: 't1', vital: {}, zustand: {}, ekg: { befunde: [] }, fotos: [{ name: 'a.png', data: px, dataUrl: px, url: px }] }); dokuOeffnen({ id: 't1', name: 'Test, Foto' }); });
  await p.waitForFunction(()=> !!document.querySelector('.doku-overlay .nfp-zu svg'), null, { timeout: 15000 }).catch(()=>{});
  await p.waitForTimeout(500);
  const f = await p.evaluate(()=>{ const b = document.querySelector('.doku-overlay .nfp-zu'), s = b && b.querySelector('svg');
    if(!s) return { da: false }; const rb = b.getBoundingClientRect(), rs = s.getBoundingClientRect();
    const dx = (rs.left + rs.width / 2) - (rb.left + rb.width / 2), dy = (rs.top + rs.height / 2) - (rb.top + rb.height / 2);
    return { da: true, dx: Math.round(dx * 10) / 10, dy: Math.round(dy * 10) / 10 }; });
  pr('Fotodoku: Pfeil auf Höhe der Buttonmitte (randloser Knopf, bewusst links am Rand)', f.da && Math.abs(f.dx) <= 5 && Math.abs(f.dy) <= 1, f);
  if(B) await p.screenshot({ path: B + '/pfeil_fotodoku.png', clip: { x: 0, y: 0, width: 412, height: 120 } });
  pr('keine Seitenfehler', !p.fehler.length, p.fehler);
};
