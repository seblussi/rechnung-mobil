// Wunsch 10.12.2026: geplanter Versand = Brief-Symbol mit kleiner Sanduhr; Legende in der Reihenfolge Foto, Brief, PDF, geplant;
// Briefkasten-Animation zeitgleich mit der Infobox „Brief gesendet“.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); try{ betaOverlay.schliessen(); }catch(_){}
    const orig = betaEintraegeBauen;
    window.betaEintraegeBauen = function(){ const l = orig.apply(this, arguments); const e = l.find((x)=> x.typ === 'ORIG' && !x.bezahlt); if(e){ e.geplant = { datum: '2026-12-11' }; e.versendet = false; } return l; }; });
  await p.evaluate(()=> ansichtRechnungenGesamt(false));
  await p.waitForFunction(()=> !!document.querySelector('.badge-geplant'), null, { timeout: 30000 }).catch(()=>{});
  const z = await p.evaluate(()=>{
    const g = document.querySelector('.fall-icons .badge-geplant'), leg = document.querySelector('.liste-legende');
    const reihen = leg ? [...leg.querySelectorAll('.lg-sym')].map((s)=> s.classList.contains('badge-doku') ? 'foto' : s.classList.contains('badge-pdf') ? 'pdf' : s.querySelector('circle[fill="#e08a00"]') ? 'geplant' : 'brief') : [];
    return { symbol: !!g && !!g.querySelector('svg circle[fill="#e08a00"]') && !g.querySelector('.s-haken'), termin: g && g.dataset.akt, sanduhrText: /⏳/.test(document.querySelector('.fall-icons') ? document.getElementById('app').innerHTML : ''), reihen, legText: leg ? leg.textContent : '' };
  });
  pr('Geplanter Versand: Brief-Symbol mit Sanduhr in der Ecke (kein Haken, kein ⏳), anklickbar zum Termin ändern', z.symbol && z.termin === 'termin' && !z.sanduhrText, z);
  pr('Legende: Foto, Brief, PDF, geplant', z.reihen.join(',') === 'foto,brief,pdf,geplant' && /Anklicken = bearbeiten/.test(z.legText), z.reihen);
  if(B){ await p.evaluate(()=> document.querySelector('.badge-geplant').closest('.wisch-huelle').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: B + '/geplant_zeile.png' });
    await p.evaluate(()=> document.querySelector('.liste-legende').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: B + '/geplant_legende.png' }); }
  // Animation zusammen mit der Infobox
  const a = await p.evaluate(async ()=>{
    briefEingeworfenVormerken('Brief ist unterwegs');
    await new Promise((r)=> setTimeout(r, 300));
    const vorBox = !!document.querySelector('.brief-ein');
    const fertig = betaOverlay.ergebnis('Brief gesendet', '✓ 1 an LetterXpress übergeben und in der Übersicht vermerkt.', [{ label: 'OK', akt: 'ok', primaer: true }]);
    await new Promise((r)=> setTimeout(r, 700));
    const z = document.querySelector('.brief-ein');
    const r = { vorBox, mitBox: !!z && z.classList.contains('be-ueber'), box: !!document.querySelector('.beta-overlay.aktiv'), unscharf: z ? getComputedStyle(z).backdropFilter : '' };
    window.__fertig = fertig; return r;
  });
  if(B) await p.screenshot({ path: B + '/brief_animation_box.png' });
  pr('Animation läuft zeitgleich mit der Infobox (oberhalb, ohne Unschärfe), nicht schon vorher', !a.vorBox && a.mitBox && a.box && (a.unscharf === 'none' || !a.unscharf), a);
  await p.evaluate(()=>{ try{ betaOverlay.schliessen(); }catch(_){} });
  const b = await p.evaluate(async ()=>{ briefEingeworfenVormerken('Brief ist unterwegs'); await new Promise((r)=> setTimeout(r, 1800)); const z = document.querySelector('.brief-ein'); return { allein: !!z && !z.classList.contains('be-ueber') }; });
  pr('Ohne Infobox: Animation erscheint nach kurzer Zeit allein', b.allein, b);
  pr('keine Seitenfehler', !p.fehler.length, p.fehler);
};
