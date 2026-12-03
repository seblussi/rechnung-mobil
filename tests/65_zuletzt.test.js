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
  const sp = ()=> p.evaluate(()=>{ const sps = [...document.querySelectorAll('.fbl-spalte')];
    return { n: sps.length, keys: sps.map(s=> s.dataset.fbluhr), gleich: sps.every(s=> getComputedStyle(s).opacity === '1' && getComputedStyle(s).pointerEvents !== 'none'),
      jeUebersicht: sps.every(s=> s.querySelector('.ds-ring') && s.querySelector('.ds-dz, .ds-karte, .ds-dienst, [class^="ds-"]')), ids: document.querySelectorAll('#dsRing').length,
      uhrPfeile: document.querySelectorAll('.fbl-spalte .ds-pfeil').length, aussen: document.querySelectorAll('.fbl-spalten > .fbl-pfeil').length,
      linksAus: !!(document.querySelector('.fbl-pfeil.links') || {}).disabled, rechtsAus: !!(document.querySelector('.fbl-pfeil.rechts') || {}).disabled,
      leisteAn: [...document.querySelectorAll('.fbl-tag.an')].map(t=> t.dataset.fbl), uhren: document.querySelectorAll('.ds-ring').length,
      gesamt: dsDienstListe().length }; });
  await p.evaluate(()=>{ dsDienstWahl = null; ansichtLetzteDienste(); }); await p.waitForTimeout(700);
  const h = await sp();
  pr('Zuletzt hochkant: nur eine Uhr', h.n === 0 && h.uhren === 1, h);
  await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(800);
  const gedreht = await p.evaluate(()=> ({ zuletzt: !!document.querySelector('#app .ds-live.fb-letzte'), spalten: document.querySelectorAll('.fbl-spalte').length, tab: (document.querySelector('[data-fbtab].an, [data-fbtab].aktiv') || {}).dataset }));
  pr('Drehen ins Querformat bleibt im Reiter „Zuletzt“ (springt nicht zu „Dienste“)', gedreht.zuletzt && gedreht.spalten > 1, gedreht);
  await p.evaluate(()=>{ dsDienstWahl = null; ansichtLetzteDienste(); }); await p.waitForTimeout(800);
  const g = await sp();
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/zuletzt_pc_spalten.png' });
  pr('Zuletzt am PC quer: drei gleichwertige Spalten je mit Uhr und Übersicht, keine Pfeile je Uhr, Pfeile ganz links/rechts', g.n === 3 && g.gleich && g.jeUebersicht && g.ids === 1 && g.uhrPfeile === 0 && g.aussen === 2 && g.rechtsAus && !g.linksAus, g);
  await p.waitForFunction(()=> [...document.querySelectorAll('.fbl-spalte .fbl-karte')].every(k=> k.querySelector('.sk-kopf')), null, { timeout: 8000 }).catch(()=>{});
  const kt = await p.evaluate(()=> ({ karten: document.querySelectorAll('.fbl-spalte .fbl-karte').length, gezeichnet: [...document.querySelectorAll('.fbl-spalte .fbl-karte')].filter(k=> k.querySelector('.sk-kopf')).length, einzel: !!document.getElementById('skKarte'),
    titel: [...document.querySelectorAll('.fbl-spalte .fbl-karte .sk-titel small')].map(x=> x.textContent) }));
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/zuletzt_pc_spalten.png' });
  pr('Jede Spalte hat ihre eigene Karte mit den Fällen ihres Dienstes', kt.karten === 3 && kt.gezeichnet === 3 && !kt.einzel && new Set(kt.titel).size === 3, kt);
  pr('Leiste markiert alle sichtbaren Tage', g.leisteAn.length === 3 && g.keys.every(k=> g.leisteAn.includes(k)), g);
  await p.evaluate(()=> document.querySelector('.fbl-pfeil.links').click()); await p.waitForTimeout(800);
  const g2 = await sp();
  const erwartet = Math.min(3, g.gesamt - 3);
  pr('Pfeil links spult um eine ganze Seite zurück', g2.n === 3 && g2.keys.filter(k=> !g.keys.includes(k)).length === erwartet && !g2.rechtsAus && g2.leisteAn.length === 3, { g, g2 });
  await p.evaluate(()=> document.querySelector('.fbl-pfeil.rechts').click()); await p.waitForTimeout(800);
  const g3 = await sp();
  pr('Pfeil rechts spult wieder vor', JSON.stringify(g3.keys) === JSON.stringify(g.keys), g3);
  // Wunsch 03.12.2026: angeklicktes Datum steht in der Mitte der drei Uhren (nicht rechts)
  await p.evaluate((k)=> document.querySelector('.fbl-leiste [data-fbl="' + CSS.escape(k) + '"]').click(), g3.keys[0]); await p.waitForTimeout(800);
  const g4 = await sp();
  pr('Datum in der Leiste angeklickt: dieser Dienst steht in der Mitte', g4.n === 3 && g4.keys[1] === g3.keys[0], { vorher: g3.keys, nachher: g4.keys });
  await p.evaluate(()=>{ dsDienstWahl = null; ansichtLetzteDienste(); }); await p.waitForTimeout(800);
  // Uhr in einer linken Spalte antippen: oeffnet genau diesen Dienst zum Aendern
  const wahl = await p.evaluate(async ()=>{ const sp0 = document.querySelector('.fbl-spalte'); const key = sp0.dataset.fbluhr; let gesehen = null; const alt = window.fbLetzteBearbeiten;
    window.fbLetzteBearbeiten = ()=>{ gesehen = dsDienstWahl; }; sp0.querySelector('[data-live]').click(); window.fbLetzteBearbeiten = alt; return { key, gesehen }; });
  pr('Uhr in der linken Spalte bearbeitet deren Dienst', wahl.gesehen === wahl.key, wahl);
  await p.setViewportSize({ width: 915, height: 412 }); await p.waitForTimeout(500); await p.evaluate(()=>{ dsDienstWahl = null; ansichtLetzteDienste(); }); await p.waitForTimeout(700);
  const q = await sp();
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/zuletzt_handy_quer.png' });
  pr('Zuletzt am Handy quer: zwei Spalten (so viele wie Platz ist)', q.n === 2, q);
  await p.setViewportSize({ width: 412, height: 915 });
  await p.context().close();
};
