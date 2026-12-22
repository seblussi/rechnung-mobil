// Wunsch 22.12.2026: angefangene Eingaben bleiben beim Verlassen der App erhalten; „Zurück“ zeigt die vorige Seite an derselben Stelle
const H = require('./hilfe'), { geraet, oeffnen } = H;
H.entsperrenEcht = require('fs').existsSync(require('path').join(__dirname, '..', 'lokal', 'start.js')) ? async (g)=>{ await g.waitForSelector('#tsPw', { timeout: 30000 }); await g.fill('#tsPw', H.PASSWORT); await g.evaluate(()=> document.getElementById('tsAuf').click()); await H.appLaeuft(g); } : null;
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 700 }); await oeffnen(p, basis); await p.waitForTimeout(1500);
  const frei = ()=> p.evaluate(()=>{ LS.set('seitenhilfe', false); document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); });
  await frei();
  const y = ()=> p.evaluate(()=> Math.round(scrollY)), zurueck = async ()=>{ await p.click('#btnZurueck'); await p.waitForTimeout(700); };
  // Einstellungen -> Unterseite -> zurück
  await p.evaluate(()=> ansichtEinstellungen()); await p.waitForTimeout(900);
  const kat = await p.evaluate(()=>{ const z = [...document.querySelectorAll('.e2-zeile')]; const b = z[z.length - 2]; b.scrollIntoView({ block: 'center' }); return b.dataset.kat; });
  await p.waitForTimeout(100); const y1 = await y(); await p.click('.e2-zeile[data-kat="' + kat + '"]'); await p.waitForTimeout(500); const yu = await y(); await zurueck(); const y2 = await y();
  pr('Unterseite öffnet oben, Pfeil zurück landet an derselben Stelle der Einstellungen', y1 > 100 && yu === 0 && Math.abs(y2 - y1) <= 3, { y1, yu, y2 });
  await p.click('.e2-zeile[data-kat="' + kat + '"]'); await p.waitForTimeout(500); await p.evaluate(()=> history.back()); await p.waitForTimeout(800); const y3 = await y();
  pr('Zurück-Taste des Handys: ebenso', Math.abs(y3 - y1) <= 3, { y1, y3 });
  // Startseite -> Rechnungen -> zurück; danach frisch geöffnet wieder oben
  await p.evaluate(()=> ansichtStart()); await p.waitForTimeout(800); await p.evaluate(()=> scrollTo(0, 300)); const s1 = await y();
  await p.evaluate(()=> [...document.querySelectorAll('#dsGlobalNav button, .ds-nav button')].find((x)=> /Rechnungen/i.test(x.getAttribute('aria-label') || x.title || x.textContent)).click()); await p.waitForTimeout(900); const r0 = await y(); await zurueck(); await p.waitForTimeout(400); const s2 = await y();
  pr('Startseite: nach Rechnungen und zurück dieselbe Stelle, vorwärts beginnt oben', s1 > 50 && r0 === 0 && Math.abs(s2 - s1) <= 3, { s1, r0, s2 });
  await p.evaluate(()=> ansichtEinstellungen()); await p.waitForTimeout(500);
  pr('Neu geöffnete Seite beginnt weiter oben', await y() === 0, await y());
  pr('keine Skriptfehler', p.fehler.length === 0, p.fehler.slice(0, 3)); await p.context().close();
  // Echtes Gerät (Demo-Daten überleben kein Neuladen)
  const launch = !!H.entsperrenEcht, g = await geraet(browser, basis, launch ? undefined : { echt: true }); await oeffnen(g, basis, launch ? undefined : { einrichten: true });
  const bereit = async ()=>{ await g.waitForFunction(()=> typeof ansichtEinrichtung === 'function' && document.querySelector('#app *'), null, { timeout: 30000 }); await g.waitForTimeout(2500);
    await g.evaluate(()=>{ LS.set('seitenhilfe', false); document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); const x = document.getElementById('alphaPflicht'); if(x) x.remove(); }); };
  const neuLaden = async ()=>{ await g.reload(); await (launch ? H.entsperrenEcht(g) : H.entsperren(g)); await bereit(); };
  if(launch){ await g.evaluate(async (pw)=>{ await Tresor.einrichten(pw); await Tresor.kvWarten(); Tresor.sperren(); }, H.PASSWORT); await neuLaden(); } else await bereit();
  await g.evaluate(()=> ansichtEinrichtung('daten')); await g.waitForTimeout(400);
  await g.fill('[data-ini="ARZTPRAXIS"]', 'MVZ Entwurf'); await g.fill('[data-ini="ARZTFUNKTION"]', 'Zeile 1\nZeile 2'); await g.uncheck('#einrInhaberGleich'); await g.fill('[data-ini="ARZTKONTOINHABER"]', 'Andere Person');
  await g.click('[data-titel="TITEL_PROF"]'); await g.waitForTimeout(1500);
  await neuLaden();
  const auto = await g.evaluate(()=> !!document.querySelector('[data-ini="ARZTPRAXIS"]')); if(!auto) await g.evaluate(()=> ansichtEinrichtung('daten'));
  const e1 = await g.evaluate(()=>{ const f = (k)=> document.querySelector('[data-ini="' + k + '"]').value; return { p: f('ARZTPRAXIS'), f: f('ARZTFUNKTION'), k: f('ARZTKONTOINHABER'), h: document.getElementById('einrInhaberGleich').checked, prof: document.querySelector('[data-titel="TITEL_PROF"]').classList.contains('an'), t: document.getElementById('einrNameTitel').textContent }; });
  pr('Assistent: nach dem Verlassen derselbe Schritt, Felder, Titel und Haken noch ausgefüllt', (auto || !launch) && e1.p === 'MVZ Entwurf' && e1.f === 'Zeile 1\nZeile 2' && e1.k === 'Andere Person' && !e1.h && e1.prof && e1.t === 'Prof.', { auto, e1 });
  const alt = await g.evaluate(()=> einrEntwurf('daten', Object.assign({}, (iniCacheLaden() || {}).werte, { ARZTPRAXIS: 'woanders geändert' })));
  pr('Entwurf gilt nicht mehr, wenn die Daten inzwischen anderswo geändert wurden', alt === null, alt);
  // Dienstprofil (Alpha: kurzer Dialog mit Name und Dienstart)
  const auf = ()=> g.evaluate((l)=>{ window.__d = l ? dienstprofilBearbeiten(null) : dwProfilDialog(null); }, launch), nm = launch ? '#dpName' : '#dwPName', art = launch ? '[data-dpdart="Sitzdienst"]' : '[data-dwart="Sitzdienst"]';
  await auf(); await g.waitForSelector(nm); await g.waitForTimeout(400); await g.fill(nm, 'Entwurfsdienst');
  if(launch){ await g.evaluate(()=>{ const f = [...document.getElementById('dpAdr').closest('.fb-dialog').querySelectorAll('.adr-zwei')].find((b)=> b.parentElement.querySelector('#dpAdr')); f.querySelectorAll('input:not(#dpAdr)').forEach((i, n)=>{ i.id = 'tAdr' + n; }); }); await g.fill('#tAdr0', 'Musterweg 3'); await g.fill('#tAdr1', '77652 Offenburg'); }
  await g.click(art); await g.waitForTimeout(1200);
  await neuLaden();
  await auf(); await g.waitForSelector(nm);
  const d = await g.evaluate(([n, s, l])=> ({ n: document.querySelector(n).value, a: l ? document.getElementById('dpAdr').value : '', s: document.querySelector(s).classList.contains('an') }), [nm, art, launch]);
  pr('Angefangenes Dienstprofil ist nach dem Verlassen noch ausgefüllt', d.n === 'Entwurfsdienst' && (!launch || /Musterweg 3/.test(d.a)) && d.s, d);
  const weg = await g.evaluate(async ()=>{ [...document.querySelectorAll('.beta-overlay button')].find((b)=> b.textContent.trim() === 'Abbrechen').click(); await window.__d; await new Promise((x)=> setTimeout(x, 100)); return LS.get('dp_entwurf', null); });
  pr('Abbrechen verwirft den Entwurf', weg === null, weg);
  // Einstellungen: nach dem Neuladen dieselbe Unterseite
  await g.evaluate(()=>{ LS.set('einrichtung_schritt', null); LS.set('einrichtung_fertig', true); document.body.classList.remove('einr-pflicht'); ansichtEinstellungen('design'); }); await g.waitForTimeout(1200); await neuLaden();
  const es = await g.evaluate(()=> einstSeite); pr('Einstellungen: nach dem Verlassen dieselbe Unterseite', es === 'design', es);
  pr('keine Skriptfehler (echtes Gerät)', g.fehler.length === 0, g.fehler.slice(0, 3));
  await g.context().close();
};
