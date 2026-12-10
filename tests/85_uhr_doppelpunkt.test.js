// Wunsch 10.12.2026: Doppelpunkt in der großen Uhr nicht zu tief; Bis-Strich der Dienstzeit ohne grauen Hintergrund.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); try{ betaOverlay.schliessen(); }catch(_){} });
  await p.waitForFunction(()=> !!document.querySelector('.ds-ring .ds-ring-zeit .ds-dp'), null, { timeout: 30000 }).catch(()=>{});
  const mitte = ()=> p.evaluate(()=>{
    const z = document.querySelector('.ds-ring .ds-ring-zeit'), dp = z && z.querySelector('.ds-dp');
    if(!dp) return { da: false };
    // Mitte der Ziffern (ohne Unterlängen) mit der Mitte des Doppelpunkts vergleichen
    const c = document.createElement('canvas').getContext('2d'), st = getComputedStyle(z); c.font = st.fontWeight + ' ' + st.fontSize + ' ' + st.fontFamily;
    const m0 = c.measureText('0'), mD = c.measureText(':');
    const ziffer = (m0.actualBoundingBoxAscent - m0.actualBoundingBoxDescent) / 2, dpMitte = (mD.actualBoundingBoxAscent - mD.actualBoundingBoxDescent) / 2;
    const top = parseFloat(getComputedStyle(dp).top) || 0;
    return { da: true, text: z.textContent, versatz: Math.round((ziffer - dpMitte + top) * 10) / 10, hoch: top, groesse: parseFloat(st.fontSize) };
  });
  const a = await mitte();
  pr('Große Uhr: Doppelpunkt angehoben, Text bleibt HH:MM', a.da && /^\d\d:\d\d$/.test(a.text) && a.hoch < 0, a);
  if(B){ await p.evaluate(()=> document.querySelector('.ds-ring').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: B + '/uhr_jetzt.png' }); }
  // Demo hat nur einen Dienst: die Dienstzeit-Anzeige (älterer Dienst) mit demselben Aufbau wie in designDienstHtml nachstellen
  const quelleOk = await p.evaluate(()=>{ const h = document.documentElement.outerHTML; return h.includes('class="dz-bisstrich" aria-label="bis"') && !h.includes('class="dz-strich" aria-label="bis"'); });
  pr('Quelltext: Bis-Strich hat eigene Klasse', quelleOk);
  await p.evaluate(()=>{ const z = document.querySelector('.ds-ring .ds-ring-zeit'), dp = (t)=> t.replace(':', '<span class="ds-dp">:</span>');
    z.removeAttribute('id'); z.className = 'ds-ring-zeit dienstzeit';
    z.innerHTML = '<span class="dz-von">' + dp('15:00') + '</span><span class="dz-bisstrich" aria-label="bis">–</span><span class="dz-bis">' + dp('23:00') + '</span>'; dsUhrEinpassen(); });
  const d = await p.evaluate(()=>{ const s = document.querySelector('.ds-ring-zeit.dienstzeit .dz-bisstrich');
    return { da: !!s, bg: s ? getComputedStyle(s).backgroundColor : '', alt: !!document.querySelector('.ds-ring-zeit.dienstzeit .dz-strich'), dp: document.querySelectorAll('.ds-ring-zeit.dienstzeit .ds-dp').length }; });
  pr('Dienstzeit: Bis-Strich ohne grauen Hintergrund, Doppelpunkte angehoben', d.da && !d.alt && /rgba\(0, 0, 0, 0\)|transparent/.test(d.bg) && d.dp === 2, d);
  if(B){ await p.evaluate(()=> document.querySelector('.ds-ring').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: B + '/uhr_dienstzeit.png' }); }
  pr('keine Seitenfehler', !p.fehler.length, p.fehler);
};
