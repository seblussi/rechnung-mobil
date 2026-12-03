// Wunsch 02.12.2026: Querformat -- Maske LS/PT mit Rechnungspositionen rechts (wie GKV), Brief-Vorschau in der
// Rechnungsverwaltung unter der Detail-Box, Reiter LS/PT–GKV gleich breit, linke Liste oben buendig
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 1440, height: 900 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); ansichtMaske('pt'); });
  await p.waitForFunction(()=> document.querySelectorAll('#querPos .position-zeile').length > 3, null, { timeout: 8000 }).catch(()=>{});
  const a = await p.evaluate(()=>({ zeilen: document.querySelectorAll('#querPos .position-zeile').length, knopfWeg: !document.getElementById('btnPunkte').offsetParent, fertig: !!document.getElementById('btnPositionenFertig'), titel: document.getElementById('titel').textContent }));
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/pt_maske_quer.png' });
  pr('PT-Maske quer: rechts die Rechnungspositionen (Knopf links entfällt), Titel bleibt', a.zeilen > 3 && a.knopfWeg && a.fertig && /Privatrechnung/.test(a.titel), a);
  // Wunsch 03.12.2026: linke und rechte Spalte scrollen unabhaengig voneinander
  const sc = await p.evaluate(async ()=>{ const h = document.querySelector('.quer-maske-haupt'), r = document.getElementById('querPos');
    const vorher = { r: r.scrollTop, seite: (document.scrollingElement || document.documentElement).scrollTop };
    h.scrollTop = 600; await new Promise(x=> setTimeout(x, 200)); const nachLinks = { h: h.scrollTop, r: r.scrollTop };
    r.scrollTop = 400; await new Promise(x=> setTimeout(x, 200)); const nachRechts = { h: h.scrollTop, r: r.scrollTop };
    const m = document.querySelector('.quer-maske').getBoundingClientRect();
    return { vorher, nachLinks, nachRechts, passt: m.bottom <= innerHeight + 1, eigeneLeisten: h.scrollHeight > h.clientHeight && r.scrollHeight > r.clientHeight }; });
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/maske_quer_scrollen.png' });
  pr('Querformat: linke und rechte Spalte scrollen unabhängig voneinander', sc.passt && sc.eigeneLeisten && sc.nachLinks.h > 0 && sc.nachLinks.r === sc.vorher.r && sc.nachRechts.r > 0 && sc.nachRechts.h === sc.nachLinks.h, sc);
  const b = await p.evaluate(async ()=>{ const cb = [...document.querySelectorAll('#querPos .position-zeile input')].find(x=> !x.checked && !x.disabled); cb.click(); await new Promise(r=> setTimeout(r, 300));
    const beide = [...document.querySelectorAll('.beta-overlay.aktiv button')].find(x=> /behalten/.test(x.textContent)); if(beide){ beide.click(); await new Promise(r=> setTimeout(r, 300)); }
    document.getElementById('btnSpeichern').click(); await new Promise(r=> setTimeout(r, 300)); const gesperrt = /erst „Übernehmen“/.test((document.getElementById('appToast') || {}).textContent || '');
    document.getElementById('btnPositionenFertig').click(); await new Promise(r=> setTimeout(r, 1200));
    return { gesperrt, summe: document.getElementById('maskeSumme').textContent, betrag: document.getElementById('txtBetrag').value, noch: document.querySelectorAll('#querPos .position-zeile').length }; });
  pr('Auswahl rechts: Speichern erinnert ans Übernehmen; Übernehmen setzt Betrag und Positionen der Maske', b.gesperrt && /€/.test(b.summe) && b.betrag !== '' && b.noch > 3, b);
  // Rechnungsverwaltung: Brief-Vorschau unter der Detail-Box
  await p.evaluate(()=> ansichtRechnungenGesamt()); await p.waitForFunction(()=> document.querySelectorAll('.wisch-huelle [data-akt="pdf"]').length > 0, null, { timeout: 15000 }).catch(()=>{});
  await p.evaluate(()=>{ const z = [...document.querySelectorAll('.wisch-huelle')].find(h=> /\|ORIG$/.test(h.dataset.key || '') && h.querySelector('[data-akt="pdf"]')); z.querySelector('.inhalt').click(); });
  await p.waitForFunction(()=> document.querySelector('#qdBrief canvas'), null, { timeout: 15000 }).catch(()=>{});
  const v = await p.evaluate(()=>{ const box = document.querySelector('#gesamtDetail .qd-karte'), br = document.getElementById('qdBrief'), c = br && br.querySelector('canvas');
    const l = document.querySelector('#gesamtListe > :first-child');
    return { canvas: !!c, unter: !!(c && box && br.getBoundingClientRect().top >= box.getBoundingClientRect().bottom - 1), hochkant: !!(c && c.height > c.width), buendig: l && box ? Math.round(l.getBoundingClientRect().top - box.getBoundingClientRect().top) : null }; });
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/verwaltung_brief.png' });
  pr('Rechnungsverwaltung quer: erste Seite des Briefs als Vorschau unter der Detail-Box', v.canvas && v.unter && v.hochkant, v);
  pr('Linke Liste oben bündig mit der rechten Box', v.buendig !== null && Math.abs(v.buendig) <= 2, v);
  const t1 = await p.evaluate(()=> Math.round(document.querySelector('.vw-seg').getBoundingClientRect().width));
  await p.evaluate(()=> ansichtGkvVerwaltung()); await p.waitForTimeout(800);
  const t2 = await p.evaluate(()=> Math.round(document.querySelector('.vw-seg').getBoundingClientRect().width));
  pr('Reiter „LS / PT – GKV“ gleich breit', t1 === t2 && t1 > 0, { t1, t2 });
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
