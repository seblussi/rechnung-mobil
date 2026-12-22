// 22.12.2026: Startseite waehlbar (Uhr, Zeitstrahl, Karte); Ergebniskaesten behalten ihren Rahmen
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 390, height: 844 }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(2000);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); const x = document.getElementById('alphaPflicht'); if(x) x.remove(); });
  const Z = process.env.ZIEL, bild = async (n)=>{ if(Z) await p.screenshot({ path: Z + '/' + n + '.png' }); };
  pr('ohne Wahl bleibt die Uhr', await p.evaluate(()=> startLayoutAktiv() === 'uhr' && !document.querySelector('.sl')));
  await p.evaluate(()=> ansichtEinstellungen()); await p.waitForTimeout(500);
  await p.evaluate(()=>{ const w = document.createElement('div'); w.id = 'probe'; w.innerHTML = designWahlHtml(); document.getElementById('app').appendChild(w); designWahlWiring(); });
  pr('drei Startseiten zur Auswahl', await p.evaluate(()=> document.querySelectorAll('#probe input[name="startLayout"]').length === 3));
  if(Z){ await p.evaluate(()=> document.querySelector('#probe .start-wahl').scrollIntoView({ block: 'center' })); await bild('wahl'); }
  await p.evaluate(()=>{ const r = document.querySelector('#probe input[name="startLayout"][value="strahl"]'); r.checked = true; r.onchange(); ansichtStart(); }); await p.waitForTimeout(1200); await bild('strahl1');
  const strahl = await p.evaluate(()=>{ const f = standortKarteFaelle(designDienstInfo()), u = (q)=> document.querySelector(q).getBoundingClientRect(), nav = document.querySelector('.ds-nav').getBoundingClientRect();
    return { alle: document.querySelectorAll('.sl-strahl .sl-fall').length === f.length && f.length > 5, sicht: u('.sl-kacheln').bottom < nav.top && u('#dsDienstEnde').bottom < nav.top + 2, einmal: document.querySelectorAll('#kLS').length === 1, scroll: (()=>{ const a = document.querySelector('.sl-achse'); return a.scrollTop + a.clientHeight >= a.scrollHeight - 2; })(), rot: [...document.querySelectorAll('.sl .wisch-hinter')].every(x=> getComputedStyle(x).visibility === 'hidden'), breit: document.documentElement.scrollWidth <= innerWidth }; });
  Object.keys(strahl).forEach((k)=> pr('Zeitstrahl: ' + k, strahl[k], strahl));
  await p.evaluate(()=> document.getElementById('kLS').click()); await p.waitForTimeout(900);
  pr('Kachel LS öffnet die Erfassung', await p.evaluate(()=> !document.querySelector('.sl') && !document.body.classList.contains('sl-an')));
  await p.evaluate(()=>{ const e = ladeEinstellungen(); e.startLayout = 'karte'; speichereEinstellungen(e); ansichtStart(); }); await p.waitForTimeout(4000); await bild('karte1');
  const karte = await p.evaluate(()=>{ const nav = document.querySelector('.ds-nav').getBoundingClientRect(), z = [...document.querySelectorAll('#skKarte .sk-ort[data-fall]')], a = document.querySelector('#skKarte .mini-attr');
    return { karte: !!document.querySelector('#skKarte .mini-fenster'), drei: [...document.querySelectorAll('.sl-z')].filter(x=> !x.hidden).length === 3, nummern: z.length > 5 && z.every(x=> document.querySelector('.sl-fall[data-dzfall="' + x.dataset.fall + '"] .sl-nr').textContent === x.querySelector('.nr').textContent),
      quelle: !!a && a.getBoundingClientRect().height > 8 && a.getBoundingClientRect().bottom <= document.querySelector('.sl-blatt').getBoundingClientRect().top + 1, sicht: document.querySelector('.sl-mehr').getBoundingClientRect().bottom < nav.top + 6, breit: document.documentElement.scrollWidth <= innerWidth }; });
  Object.keys(karte).forEach((k)=> pr('Karte: ' + k, karte[k], karte));
  pr('Karte: Sonnensymbol mittig im Knopf', await p.evaluate(()=>{ const b = document.getElementById('btnDunkelToggle'), r = b.getBoundingClientRect(), q = b.firstElementChild.getBoundingClientRect(); return Math.abs((q.left - r.left) - (r.right - q.right)) <= 1; }));
  await p.evaluate(()=> document.querySelector('.sl-mehr').click()); pr('alle Fälle aufklappbar', await p.evaluate(()=> ![...document.querySelectorAll('.sl-z')].some(x=> x.hidden)));
  await p.setViewportSize({ width: 360, height: 640 }); await p.evaluate(()=> ansichtStart()); await p.waitForTimeout(1500); await bild('karte_klein');
  await p.evaluate(()=>{ const e = ladeEinstellungen(); e.startLayout = 'strahl'; speichereEinstellungen(e); ansichtStart(); }); await p.waitForTimeout(800); await bild('strahl_klein');
  pr('kleines Handy ohne Überbreite', await p.evaluate(()=> document.documentElement.scrollWidth <= innerWidth));
  await p.setViewportSize({ width: 390, height: 844 });
  const r = await p.evaluate(()=>{ ansichtEinstellungen(); const s = document.createElement('div'); s.className = 'e2-seite'; s.innerHTML = '<div class="kt-k"><div class="vp-ergebnis"><div class="einr-z">eins</div><div class="einr-z">zwei</div></div></div>'; document.getElementById('app').appendChild(s); try{ einstRaender(s); }catch(_){}
    const z = s.querySelectorAll('.einr-z'), c = (x)=> { const g = getComputedStyle(x); return g.paddingBottom + g.borderBottomWidth; }; return [c(z[0]), c(z[1]), z[1].className]; });
  pr('letzte Ergebniszeile mit gleichem unteren Rand', r[0] === r[1], r);
  pr('keine Fehler', p.fehler.length === 0, p.fehler); await p.context().close();
};
