// „Alle Dienste“ (Wunsch 25.11.2026): wie die Quartalsübersicht -- Jahr aus der Liste (mit „Zeitraum …“), daneben Q1–Q4, Suche darunter
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); });
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); LS.set('fb_zeitraum', 'jahr'); LS.set('fb_ansicht', 'a'); ansichtFahrtenbuch(); }); await p.waitForTimeout(4000);
  const n = ()=> p.evaluate(()=> document.querySelectorAll('#fbxInhalt [data-fbdienst]').length);
  const a = await p.evaluate(()=>{ const s = document.getElementById('fbxJahr'), q = document.querySelectorAll('[data-fbq]'), r = s.getBoundingClientRect(), r1 = q[0].getBoundingClientRect(), zu = document.getElementById('fbxSuchZeile').hidden; document.getElementById('fbxSuchKnopf').click(); const su = document.getElementById('fbxSuche').getBoundingClientRect(), fokus = document.activeElement === document.getElementById('fbxSuche');
    return { optionen: [...s.options].map(o=> o.textContent), q: q.length, eineReihe: Math.abs(r.top - r1.top) < 6, sucheDarunter: su.top > r.bottom - 2, zu, fokus, lupeInReihe: Math.abs(document.getElementById('fbxSuchKnopf').getBoundingClientRect().top - r.top) < 6 }; });
  await p.evaluate(()=>{ document.getElementById('fbxSuchKnopf').click(); });
  const alle = await n();
  await p.evaluate(()=> document.querySelector('[data-fbq="q4"]').click()); await p.waitForTimeout(600);
  const q4 = await n(), an = await p.evaluate(()=> document.querySelector('[data-fbq="q4"]').classList.contains('an'));
  await p.evaluate(()=> document.querySelector('[data-fbq="q4"]').click()); await p.waitForTimeout(600);
  const wieder = await n();
  await p.evaluate(()=>{ const s = document.getElementById('fbxJahr'); s.value = '__eigen'; s.dispatchEvent(new Event('change')); }); await p.waitForTimeout(400);
  const eigen = await p.evaluate(()=>{ const e = document.getElementById('fbxEigen'), j = document.getElementById('fbxJahr').getBoundingClientRect(), r = e.getBoundingClientRect(), l = document.getElementById('fbxSuchKnopf').getBoundingClientRect();
    return { sichtbar: !e.hidden, qWeg: [...document.querySelectorAll('[data-fbq]')].every(b=> b.hidden), inReihe: Math.abs(r.top - j.top) < 6 && r.left >= j.right - 1 && r.right <= l.left + 1 }; });
  if(process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/dienste_zeitraum.png', clip: { x: 0, y: 0, width: 412, height: 260 } });
  await p.evaluate(()=>{ LS.set('fb_zeitraum', 'jahr'); });
  pr('Eine Reihe: Jahr-Liste (mit „Zeitraum …“), Q1–Q4 und Lupe; Suche erst nach Klick darunter', a.optionen.includes('Zeitraum …') && a.q === 4 && a.eineReihe && a.zu && a.sucheDarunter && a.fokus && a.lupeInReihe, a);
  pr('Q4 anklicken filtert, nochmal anklicken = ganzes Jahr', an && q4 <= alle && wieder === alle, { alle, q4, wieder });
  pr('„Zeitraum …“ zeigt von/bis in der Reihe zwischen Jahr und Lupe, Quartale ausgeblendet', eigen.sichtbar && eigen.qWeg && eigen.inReihe, eigen);
  // „Alle Jahre“ (Wunsch 29.11.2026): alle Jahresblaetter, ohne Q1–Q4, Suche gleich in der Reihe
  await p.evaluate(()=>{ const s = document.getElementById('fbxJahr'); s.value = '__alle'; s.dispatchEvent(new Event('change')); });
  await p.waitForFunction(()=> document.getElementById('fbxJahr') && document.getElementById('fbxJahr').value === '__alle' && document.querySelectorAll('#fbxInhalt [data-fbdienst]').length > 0, null, { timeout: 15000 }).catch(()=>{});
  const aj = await p.evaluate(()=>{ const s = document.getElementById('fbxSuche'), j = document.getElementById('fbxJahr').getBoundingClientRect();
    return { wert: document.getElementById('fbxJahr').value, optionen: [...document.getElementById('fbxJahr').options].map(o=> o.textContent), inline: !!s && s.classList.contains('fd-such-inline') && Math.abs(s.getBoundingClientRect().top - j.top) < 6,
      keineLupe: !document.getElementById('fbxSuchKnopf'), qWeg: [...document.querySelectorAll('[data-fbq]')].every(b=> b.hidden || b.offsetParent === null), dienste: document.querySelectorAll('#fbxInhalt [data-fbdienst]').length }; });
  if(process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/dienste_alle.png', clip: { x: 0, y: 0, width: 412, height: 420 } });
  pr('Dienste „Alle Jahre“: Suche in der Reihe, keine Quartale, Dienste aller Jahre', aj.wert === '__alle' && aj.optionen.includes('Alle Jahre') && aj.inline && aj.keineLupe && aj.qWeg && aj.dienste >= alle, { aj, alle });
  await p.evaluate(()=>{ const s = document.getElementById('fbxJahr'); s.value = s.options[0].value; s.dispatchEvent(new Event('change')); }); await p.waitForTimeout(1500);
  const zurueck = await p.evaluate(()=> ({ wert: document.getElementById('fbxJahr').value, lupe: !!document.getElementById('fbxSuchKnopf'), zr: LS.get('fb_zeitraum', '') }));
  pr('Zurück auf ein Jahr: Lupe wieder da, ganzes Jahr', zurueck.wert !== '__alle' && zurueck.lupe && zurueck.zr === 'jahr', zurueck);
  await p.evaluate(()=> ansichtFahrdienstAuswertung()); await p.waitForTimeout(3500);
  const qa = await p.evaluate(async ()=>{ const zeilen = ()=> document.querySelectorAll('.fahrdienst-tabelle tr').length;
    const vor = zeilen(), zu = document.getElementById('fdSuchZeile').hidden; document.getElementById('fdSuchKnopf').click();
    const f = document.getElementById('fdSuche'); f.value = 'Kleinkram'; f.dispatchEvent(new Event('input')); await new Promise(r=> setTimeout(r, 700));
    const nach = zeilen(), offen = !document.getElementById('fdSuchZeile').hidden, fokus = document.activeElement && document.activeElement.id === 'fdSuche';
    document.getElementById('fdSuchKnopf').click(); await new Promise(r=> setTimeout(r, 400));
    return { vor, nach, zu, offen, fokus, wieder: zeilen() }; });
  pr('Abrechnung: Lupe öffnet die Suche, filtert die Dienste, schließen hebt die Suche auf', qa.zu && qa.offen && qa.fokus && qa.nach < qa.vor && qa.wieder === qa.vor, qa);
  const ab = await p.evaluate(async ()=>{
    const s = document.getElementById('fdJahrWahl'); s.value = 'alle'; s.dispatchEvent(new Event('change')); await new Promise(r=> setTimeout(r, 400));
    const su = document.getElementById('fdSuche'), j = document.getElementById('fdJahrWahl').getBoundingClientRect();
    const alleJahre = { inline: !!su && su.classList.contains('fd-such-inline') && Math.abs(su.getBoundingClientRect().top - j.top) < 6, keineLupe: !document.getElementById('fdSuchKnopf') };
    const s2 = document.getElementById('fdJahrWahl'); s2.value = 'eigen'; s2.dispatchEvent(new Event('change')); await new Promise(r=> setTimeout(r, 400));
    const v = document.getElementById('fdVon'), j2 = document.getElementById('fdJahrWahl').getBoundingClientRect(), l = document.getElementById('fdSuchKnopf');
    const eigen = { inReihe: !!v && Math.abs(v.getBoundingClientRect().top - j2.top) < 6 && v.getBoundingClientRect().left >= j2.right - 1 && !!l && document.getElementById('fdBis').getBoundingClientRect().right <= l.getBoundingClientRect().left + 1 };
    return { alleJahre, eigen }; });
  if(process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/abrechnung_zeitraum.png', clip: { x: 0, y: 0, width: 412, height: 300 } });
  pr('Abrechnung: „Alle Jahre“ Suche in der Reihe; „Zeitraum …“ von/bis zwischen Jahr und Lupe', ab.alleJahre.inline && ab.alleJahre.keineLupe && ab.eigen.inReihe, ab);
  await p.context().close();
};
