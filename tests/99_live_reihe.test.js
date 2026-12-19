// Wunsch 19.12.2026: Designs „Kacheln“/„Klar“, Live-Dienst „Dienstübersicht“, Reihenfolge per Ziehen
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  const fehler = []; p.on('pageerror', e=> fehler.push(String(e)));
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); const e = ladeEinstellungen(); e.design = 'nacht'; speichereEinstellungen(e); ansichtEinstellungen('design'); });
  await p.waitForTimeout(1200);
  const d = await p.evaluate(()=> ({ designs: [...document.querySelectorAll('input[name="design"]')].map((r)=> r.closest('label').querySelector('b').textContent), aktuell: designAktuell(), titel: [...document.querySelectorAll('#liveReiheListe b')].map((b)=> b.textContent) }));
  pr('Designs: nur „Kacheln“ und „Klar“ (in dieser Reihenfolge), alte Wahl „Nachtfahrt“ fällt auf Kacheln zurück', d.designs.join(',') === 'Kacheln,Klar' && d.aktuell === 'einhand', d);
  pr('Live-Dienst: „Dienstübersicht“ statt „Dienst“', d.titel.includes('Dienstübersicht') && !d.titel.includes('Dienst'), d.titel);
  // Standortkarte an den Anfang ziehen
  const g = await p.evaluate(()=>{ const z = document.querySelector('[data-live-k="standort"] .live-griff'), o = document.querySelector('[data-live-k="ring"]'); z.scrollIntoView({ block: 'center' });
    const a = z.getBoundingClientRect(), b = o.getBoundingClientRect(); return { x: a.x + a.width / 2, y: a.y + a.height / 2, zy: b.y + 4 }; });
  await p.mouse.move(g.x, g.y); await p.mouse.down(); await p.mouse.move(g.x, g.y - 20, { steps: 3 }); await p.mouse.move(g.x, g.zy, { steps: 10 }); await p.mouse.up();
  await p.waitForTimeout(300);
  const r = await p.evaluate(()=> ({ dom: [...document.querySelectorAll('#liveReiheListe [data-live-k]')].map((x)=> x.dataset.liveK).join(','), gespeichert: liveEinst().reihe.join(','),
    html: (()=>{ const a = window.designRingBlockHtml, b = window.designDienstHtml, ip = window.istPro; window.designRingBlockHtml = ()=> '<i>UHR</i>'; window.designDienstHtml = ()=> '<i>DIENST</i>'; window.istPro = ()=> true;
      const h = liveAnzeigeHtml({ modus: 'laufend' }); window.designRingBlockHtml = a; window.designDienstHtml = b; window.istPro = ip; return h.replace(/<div class="sk-karte"[^>]*><\/div>/, 'KARTE').replace(/<[^>]+>/g, ''); })() }));
  const liveAn = await p.evaluate(()=>{ const l = liveEinst(); return l.ring && l.dienst && l.standort; });
  pr('Ziehen: Standortkarte nach oben, gespeichert; „Beträge an der Uhr“ bleibt bei der Uhr', r.dom === 'standort,ring,ringBetrag,dienst' && r.gespeichert === 'standort,ring,dienst' && r.html === 'KARTEUHRDIENST' && liveAn, r);
  if(process.env.ZIEL){ await p.evaluate(()=> document.getElementById('liveReiheListe').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200); await p.screenshot({ path: process.env.ZIEL + '/live_reihe.png' }); }
  pr('keine Seitenfehler', fehler.length === 0, fehler);
  await p.context().close();
};
