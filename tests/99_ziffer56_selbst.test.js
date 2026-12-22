// Wuensche 22.12.2026: Ziffer 56 in der Launch ohne Automatik (Alpha rechnet weiter), Betatester-Bitte in Gruen, Gesamtergebnis der Umfrage
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 390, height: 844 }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(800);
  const Z = process.env.ZIEL, launch = await p.evaluate(()=> anzahl56Selbst());
  const auf = (beg, n)=> p.evaluate(([beg, n])=>{ window.betaPosKontext = Object.assign({}, window.betaPosKontext, { zeit: '13:00' }); window.__e = undefined; const p56 = { ziffer: '56', faktor: 1.8, bez: 'Verweilen - je angefangene halbe Stunde', betrag: 18.89 }; betaFaktorDialog('pt', p56, 1.8, beg, n).then((x)=>{ window.__e = x; }); }, [beg, n]);
  const ok = async ()=>{ await p.evaluate(()=> [...document.querySelectorAll('.beta-overlay.aktiv .beta-overlay-knoepfe button')].find((x)=> x.textContent === 'Übernehmen').click()); await p.waitForTimeout(300); };
  await auf('', 1); await p.waitForSelector('#fdBis'); await p.fill('#fdBis', '14:10');
  const s = await p.evaluate(()=>({ typ: document.getElementById('fdAnzahl').type, wert: document.getElementById('fdAnzahl').value, info: document.getElementById('fdZeitInfo').textContent }));
  if(launch){
    pr('56 (Launch): Anzahl bleibt leer, App nennt nur die Minuten', s.typ !== 'hidden' && s.wert === '' && s.info === '70 Minuten', s);
    if(Z) await p.screenshot({ path: Z + '/ziffer56.png' });
    await ok(); pr('56 (Launch): ohne Anzahl kein Übernehmen', await p.evaluate(()=> window.__e === undefined && /Anzahl/.test(document.querySelector('.beta-form-fehler').textContent)) && await p.inputValue('#fdBis') === '14:10');
    await p.click('.anzahl-reihe button[data-d="1"]'); await p.click('.anzahl-reihe button[data-d="1"]'); await p.click('.anzahl-reihe button[data-d="1"]'); await ok();
    let e = await p.evaluate(()=> window.__e); pr('56 (Launch): eingetragene Anzahl und Uhrzeit übernommen', e && e.anzahl === 3 && e.begruendung === 'von 13:00 bis 14:10 Uhr', e);
    await auf('von 13:00 bis 14:10 Uhr', 3); await p.waitForSelector('#fdBis'); await p.fill('#fdBis', '15:30');
    pr('56 (Launch): spätere Endzeit ändert die Anzahl nicht', await p.inputValue('#fdAnzahl') === '3');
    await p.fill('#fdBis', '13:20'); await p.fill('#fdAnzahl', '1'); await ok(); e = await p.evaluate(()=> window.__e); pr('56 (Launch): keine Sperre durch die App, der Arzt entscheidet', e && e.anzahl === 1, e);
  } else {
    pr('56 (Alpha): Anzahl weiter aus der Uhrzeit', s.typ === 'hidden' && s.wert === '2' && /2 × 56/.test(s.info), s);
    await ok(); const e = await p.evaluate(()=> window.__e); pr('56 (Alpha): übernommen', e && e.anzahl === 2, e);
  }
  // Betatester: gruen
  await p.evaluate(()=>{ const d = document.createElement('div'); d.id = 'tt'; d.className = 'einr'; d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:var(--bg);padding:20px;overflow:auto;'; d.innerHTML = '<h2>Hilfst du mit?</h2>' + testerBitteHtml() + '<button type="button" class="btn-primaer" id="einrTesterJa">Ja, ich helfe mit</button><button type="button" class="btn-sekundaer" id="einrTesterNein">Nein, lieber nicht</button>'; document.body.appendChild(d); });
  const f = await p.evaluate(()=>{ const rgb = (x)=> x.match(/[\d.]+/g).slice(0, 3).map(Number), g = ([r, g, b])=> g > r + 30 && g > b + 30; return { box: g(rgb(getComputedStyle(document.querySelector('#tt .tester-bitte')).borderTopColor)), knopf: g(rgb(getComputedStyle(document.getElementById('einrTesterJa')).backgroundColor)) }; });
  if(Z) await p.screenshot({ path: Z + '/tester_gruen.png' }); await p.evaluate(()=> document.getElementById('tt').remove());
  pr('Betatester-Bitte: Box und Knopf grün', f.box && f.knopf, f);
  // Umfrage: Gesamtergebnis ueber alle Stimmen
  const u = await p.evaluate(()=>{ const kopf = ['Zeitstempel', 'App-Namen', 'Eigener App-Name', 'Firmennamen (UG)', 'Eigener Firmenname', 'Icon DienstDoc', 'Icon NotarztDoc', 'Anmerkung', 'Name'], z = (a, b, n)=> ['2026-12-22T10:00:00Z', a, '', b, '', 'D2', '', '', n];
    const h = bsUmfrageHtml({ stand: '2026-12-22', kopf, zeilen: [z('DienstDoc, FahrDoc', 'Kittel & Code', 'Anna'), z('DienstDoc', 'Kittel & Code, DocWork Solutions', ''), z('FahrDoc', '', 'Tom'), z('DienstDoc', 'DocWork Solutions', '')] });
    const d = document.createElement('div'); d.id = 'uu'; d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:var(--bg);padding:14px;overflow:auto;'; d.innerHTML = h; document.body.appendChild(d); d.querySelectorAll('[data-breite]').forEach((i)=>{ i.style.width = i.dataset.breite + '%'; }); return [...d.querySelectorAll('.bs-spitze')].map((x)=> [...x.children].map((y)=> y.textContent).join(' | ')); });
  if(Z) await p.screenshot({ path: Z + '/umfrage_gesamt.png' });
  pr('Umfrage: Spitze je Frage über alle Rückmeldungen mit Anteil', u[0] === 'App-Namen | DienstDoc | 3 von 4 (75 %)' && u[1] === 'Firmennamen (UG) | DocWork Solutions / Kittel & Code | 2 von 3 (67 %)' && u.length === 3, u);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3)); await p.context().close();
};
