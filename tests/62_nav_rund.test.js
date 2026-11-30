// Wunsch 29.11.2026: mit Abrechnungs-Seite (6 Spalten) ist der Hintergrund des aktiven Symbols kreisrund
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p); await p.evaluate(()=>{ LS.set('konto_vorschau', true); try{ designGlobalNav(); }catch(_){} ansichtStart(); }); await p.waitForTimeout(1500);
  await p.evaluate(()=>{ const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click(); });
  const r = await p.evaluate(()=>{ const n = document.querySelector('#dsGlobalNav'); const b = n && n.querySelector('.ds-nav-btn.an'); const x = b && b.getBoundingClientRect(); return { konto: n && n.classList.contains('mit-konto'), w: x && x.width, h: x && x.height }; });
  pr('Navigationsleiste mit Abrechnung: aktives Symbol kreisrund', r.konto && Math.abs(r.w - r.h) < 1, r);
  // Wunsch 29.11.2026: Form wählbar -- eckig-abgerundet wie der Plus-Knopf
  const e = await p.evaluate(()=>{ const x = ladeEinstellungen(); x.navForm = 'eckig'; speichereEinstellungen(x); designAnwenden(); ansichtEinstellungen();
    const n = document.getElementById('dsGlobalNav'), b = n.querySelector('.ds-nav-btn.an:not(.gross)') || n.querySelector('.ds-nav-btn:not(.gross)');
    const r = { leiste: getComputedStyle(n).borderTopLeftRadius, knopf: getComputedStyle(b).borderTopLeftRadius, wahl: document.querySelectorAll('input[name="navForm"]').length, an: (document.querySelector('input[name="navForm"]:checked') || {}).value };
    x.navForm = 'rund'; speichereEinstellungen(x); designAnwenden(); r.zurueck = getComputedStyle(n).borderTopLeftRadius; ansichtStart(); return r; });
  pr('Einstellung „Form der Menüleiste“: eckig-abgerundet (Leiste 22 px, Knopf 15 px), zurück auf rund', e.wahl === 2 && e.an === 'eckig' && e.leiste === '22px' && e.knopf === '15px' && e.zurueck !== '22px', e);
  // Wunsch 30.11.2026: Leiste im Querformat je Geraet (nur lokal), Standard links
  const g = await p.evaluate(()=>{ localStorage.removeItem('nav_quer_geraet'); const std = navQuerEinst(); navQuerSetzen('unten'); navQuerAnwenden();
    const r = { std, jetzt: navQuerEinst(), lokal: localStorage.getItem('nav_quer_geraet'), inEinst: 'navQuer' in (ladeEinstellungen() || {}), links: document.body.classList.contains('nav-links') };
    localStorage.removeItem('nav_quer_geraet'); navQuerAnwenden(); return r; });
  pr('Menüleiste quer: Standard links, Auswahl nur auf diesem Gerät (nicht in den synchronisierten Einstellungen)', g.std === 'links' && g.jetzt === 'unten' && g.lokal === 'unten' && !g.inEinst && !g.links, g);
  // seitlich: Plus mittig, steht beidseitig gleich ueber die Leiste
  await p.setViewportSize({ width: 915, height: 412 }); await p.evaluate(()=>{ navQuerAnwenden(); ansichtStart(); }); await p.waitForTimeout(500);
  const s = await p.evaluate(()=>{ const n = document.getElementById('dsGlobalNav').getBoundingClientRect(), g = document.querySelector('#dsGlobalNav .gross').getBoundingClientRect();
    return { links: Math.round(n.left - g.left), rechts: Math.round(g.right - n.right), breite: Math.round(g.width) }; });
  pr('Querformat links: Plus mittig, steht links und rechts gleich weit über', s.links > 0 && s.links === s.rechts && s.breite === 74, s);
  if(process.env.BILD) await p.screenshot({ path: process.env.BILD.replace(/\.png$/, '_quer.png') });
  await p.setViewportSize({ width: 412, height: 915 });
  if(process.env.BILD) await p.screenshot({ path: process.env.BILD, clip: { x: 0, y: 815, width: 412, height: 100 } });
};
