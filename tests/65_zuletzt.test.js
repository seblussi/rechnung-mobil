// Reiter „Zuletzt“ (Wunsch 29.11.2026): schmale Datumsleiste, Pfeile links/rechts (am Ende ausgegraut), kein blaues Aufblitzen,
// Antippen der Uhr: Dienst aendern wie auf der Startseite; Dienstzeit in der Uhr mit Abstand zum Strich
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1200);
  await p.evaluate(()=>{ const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click();
    const T = 3600000, tag = (vorTagen, h)=>{ const d = new Date(); d.setHours(h, 0, 0, 0); d.setDate(d.getDate() - vorTagen); return d.getTime(); };
    LS.set('fb_dienste_cache', { am: Date.now(), dienste: [
      { von: tag(2, 18), bis: tag(2, 18) + 14 * T, art: 'Fahrdienst 1', arzt: 'Dr. Petra Pflaster' },
      { von: tag(4, 8), bis: tag(4, 8) + 10 * T, art: 'Sitzdienst', arzt: '' },
      { von: tag(6, 20), bis: tag(6, 20) + 6 * T, art: 'Fahrdienst 2', arzt: 'Dr. Uwe Umsicht' }] });
    LS.set('fb_aerzte_historie', { am: Date.now(), namen: ['Dr. Petra Pflaster', 'Dr. Uwe Umsicht'] });
    dsDienstWahl = null; ansichtLetzteDienste(); });
  await p.waitForTimeout(1500);
  const stand = ()=> p.evaluate(()=>{ const l = [...document.querySelectorAll('.fbl-tag')]; const pl = document.querySelector('.ds-pfeil.links'), pr = document.querySelector('.ds-pfeil.rechts');
    const z = (document.querySelector('.fbl-uhr.an .ds-ring-zeit') || document.querySelector('.ds-ring-zeit')), ring = z && z.closest('.ds-ring');
    return { chips: l.length, an: l.findIndex(x=> x.classList.contains('an')), links: pl ? !pl.disabled : null, rechts: pr ? !pr.disabled : null, sichtbar: !!pl && getComputedStyle(pl).display !== 'none' && !!pr && getComputedStyle(pr).display !== 'none',
      text: z && z.textContent, breite: z && z.scrollWidth, ring: ring && ring.clientWidth, hoehe: (document.querySelector('.fbl-tag') || { offsetHeight: 0 }).offsetHeight,
      tap: getComputedStyle(document.querySelector('.ds-ring-knopf')).webkitTapHighlightColor }; });
  let s = await stand();
  pr('Datumsleiste: alle Dienste, schmal, der aktuelle (neueste) gewählt', s.chips === 4 && s.an === 3 && s.hoehe <= 32, s);
  pr('Pfeile links und rechts sichtbar; beim neuesten Dienst rechts ausgegraut', s.sichtbar && s.links === true && s.rechts === false, s);
  pr('Uhr antippen: kein blaues Aufblitzen', /rgba\(0, 0, 0, 0\)|transparent/.test(s.tap), s.tap);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/zuletzt_aktuell.png' });
  await p.evaluate(()=> document.querySelectorAll('.fbl-tag')[0].click()); await p.waitForTimeout(1200);
  s = await stand();
  pr('Ältesten Dienst in der Leiste antippen: gewählt, links ausgegraut, rechts aktiv', s.an === 0 && s.links === false && s.rechts === true, s);
  pr('Dienstzeit in der Uhr mit Abstand zum Strich und innerhalb des Rings', /20:00\s*–\s*02:00/.test(s.text) && s.breite <= s.ring * 0.57, s);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/zuletzt_alt.png' });
  await p.evaluate(()=> document.querySelector('.ds-pfeil.rechts').click()); await p.waitForTimeout(1000);
  s = await stand();
  pr('Pfeil rechts: nächster Dienst, Leiste zieht mit', s.an === 1, s);
  // Uhr antippen -> Dialog wie auf der Startseite, vorbelegt
  await p.evaluate(()=> document.querySelector('.ds-live.fb-letzte [data-live]').click()); await p.waitForSelector('.ld-kompakt'); await p.waitForTimeout(400);
  const dlg = await p.evaluate(()=> ({ titel: document.querySelector('.beta-overlay.aktiv').textContent.slice(0, 40), von: document.getElementById('liveVon').value, bis: document.getElementById('liveBis').value, arzt: document.getElementById('liveArzt').value,
    knopf: [...document.querySelectorAll('.beta-overlay.aktiv button')].map(b=> b.textContent).filter(t=> /Übernehmen|starten|beenden/.test(t)) }));
  pr('Uhr antippen: „Dienst ändern“ wie auf der Startseite, mit Zeit und Arzt vorbelegt', /Dienst ändern/.test(dlg.titel) && dlg.von === '08:00' && dlg.bis === '18:00' && dlg.arzt === '' && JSON.stringify(dlg.knopf) === '["Übernehmen"]', dlg);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/zuletzt_dialog.png' });
  await p.evaluate(()=>{ document.getElementById('liveArzt').value = 'Dr. Uwe Umsicht'; document.getElementById('liveBis').value = '19:00';
    [...document.querySelectorAll('.beta-overlay.aktiv button')].find(b=> b.textContent === 'Übernehmen').click(); });
  // Speichern dauert auf langsamen Rechnern (CI) laenger: auf das Ergebnis warten statt fester Pause
  await p.waitForFunction(()=>{ const c = (LS.get('fb_dienste_cache', null) || {}).dienste || []; const x = c.find(d=> /Sitzdienst/.test(d.art)); const z = (document.querySelector('.fbl-uhr.an .ds-ring-zeit') || document.querySelector('.ds-ring-zeit'));
    return x && x.arzt === 'Dr. Uwe Umsicht' && z && /19:00/.test(z.textContent); }, null, { timeout: 15000 }).catch(()=>{});
  await p.waitForTimeout(300);
  const nach = await p.evaluate(()=>{ const c = LS.get('fb_dienste_cache', null).dienste; const x = c.find(d=> /Sitzdienst/.test(d.art)); return { arzt: x.arzt, std: (x.bis - x.von) / 3600000, wahl: dsDienstWahl, text: ((document.querySelector('.fbl-uhr.an .ds-ring-zeit') || document.querySelector('.ds-ring-zeit')) || {}).textContent, an: [...document.querySelectorAll('.fbl-tag')].findIndex(t=> t.classList.contains('an')) }; });
  pr('Übernehmen: Dienst geändert (Arzt, Ende), weiter derselbe Dienst gewählt', nach.arzt === 'Dr. Uwe Umsicht' && nach.std === 11 && /08:00\s*–\s*19:00/.test(nach.text) && nach.an === 1, nach);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  // Wunsch 02.12.2026: im Querformat mehrere Dienste nebeneinander, je Spalte Uhr + Dienstuebersicht; hochkant nur eine
  const sp = ()=> p.evaluate(()=> ({ n: document.querySelectorAll('.fbl-spalte').length, an: [...document.querySelectorAll('.fbl-spalte')].findIndex(u=> u.classList.contains('an')),
    jeUebersicht: [...document.querySelectorAll('.fbl-spalte')].every(s=> s.querySelector('.ds-ring') && s.querySelector('.ds-dz, .ds-karte, .ds-dienst, [class^="ds-"]')), ids: document.querySelectorAll('#dsRing').length,
    uhren: document.querySelectorAll('.ds-ring').length }));
  await p.evaluate(()=>{ dsDienstWahl = null; ansichtLetzteDienste(); }); await p.waitForTimeout(700);
  const h = await sp();
  pr('Zuletzt hochkant: nur eine Uhr', h.n === 0 && h.uhren === 1, h);
  await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(500); await p.evaluate(()=>{ dsDienstWahl = null; ansichtLetzteDienste(); }); await p.waitForTimeout(800);
  const g = await sp();
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/zuletzt_pc_spalten.png' });
  await p.evaluate(()=> document.querySelector('.fbl-spalte:not(.an)').click()); await p.waitForTimeout(700);
  const g2 = await sp();
  pr('Zuletzt am PC quer: drei Spalten je mit Uhr und Dienstübersicht; andere Spalte antippen wählt diesen Dienst', g.n === 3 && g.an === 2 && g.jeUebersicht && g.ids === 1 && g2.n === 3 && g2.an === 1, { g, g2 });
  await p.setViewportSize({ width: 915, height: 412 }); await p.waitForTimeout(500); await p.evaluate(()=>{ dsDienstWahl = null; ansichtLetzteDienste(); }); await p.waitForTimeout(700);
  const q = await sp();
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/zuletzt_handy_quer.png' });
  pr('Zuletzt am Handy quer: zwei Spalten (so viele wie Platz ist)', q.n === 2, q);
  await p.setViewportSize({ width: 412, height: 915 });
  await p.context().close();
};
