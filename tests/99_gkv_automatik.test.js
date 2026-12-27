// Wunsch 27.12.2026: GKV-Entfernung von selbst wie bei LS/PT (Feld verlassen genuegt), Abstand zum unteren Boxrand
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); LS.set('live_dienst', null);
    window.__suchen = []; window.__warte = 50; window.__aus = false;
    window.gkvLuftlinie = async (adr)=>{ window.__suchen.push(adr); await new Promise((ok)=> setTimeout(ok, window.__warte)); if(window.__aus) return { fehler: 'Keine Verbindung' };
      const nah = /Nahweg/.test(adr), km = nah ? 1.5 : 7; return { km, stufe: gkvStufeFuerKm(km), start: 'Praxis', ziel: nah ? { lat: 52.51, lon: 13.4 } : { lat: 52.56, lon: 13.4 } }; };
    window.nfpImBild = ()=> false; window.gkvStartGeoHolen = async ()=> null;
    ansichtGkv(); });
  await p.waitForTimeout(900);
  const stand = ()=> p.evaluate(()=>{ const box = document.getElementById('gkvAdrBlock'), g = box.querySelector('.gkv-stufen'), an = g && g.querySelector('.an');
    return { suchen: window.__suchen.slice(), an: an ? an.dataset.stufe : '', info: document.getElementById('gkvKmInfo').textContent, unten: g ? Math.round(box.getBoundingClientRect().bottom - g.getBoundingClientRect().bottom) : -1 }; });
  const { fern, nah } = await p.evaluate(()=> ({ fern: gkvStufeFuerKm(7), nah: gkvStufeFuerKm(1.5) }));   // Stufen je nach Fassung/Region
  const l = await stand();
  await p.fill('#gkvAdresse', 'Fernweg 3'); await p.locator('#gkvAdresse').blur(); await p.waitForTimeout(300);
  const nurStr = await stand();
  await p.fill('#gkvPlzOrt', '10115 Berlin'); const tipp = await stand();
  if(process.env.ZIEL){ await p.evaluate(()=> document.getElementById('gkvAdrBlock').scrollIntoView({ block: 'center' })); await p.screenshot({ path: process.env.ZIEL + '/gkv_abstand.png' }); }
  await p.locator('#gkvPlzOrt').blur(); await p.waitForTimeout(700);
  const a = await stand();
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/gkv_automatik.png' });
  pr('Straße allein löst nichts aus', nurStr.suchen.length === 0, nurStr);
  pr('Straße + Ort, Feld verlassen: Entfernung wird ohne Enter berechnet und die Stufe gewählt', a.suchen.length === 1 && a.an === fern && /\b7(,0)? km/.test(a.info), a);
  pr('Abstand unter den km-Stufen mindestens 10 px, leer und beim Tippen gleich', l.unten >= 10 && tipp.unten === l.unten, { leer: l.unten, tippen: tipp.unten });
  await p.locator('#gkvAdresse').focus(); await p.locator('#gkvAdresse').blur(); await p.waitForTimeout(300);
  pr('unveränderte Adresse: keine zweite Abfrage', (await stand()).suchen.length === 1);
  await p.click('#gkvAdrBlock [data-stufe="30+"]'); await p.locator('#gkvAdresse').focus(); await p.locator('#gkvAdresse').blur(); await p.waitForTimeout(300);
  pr('von Hand gewählte Stufe bleibt', (await stand()).an === '30+');
  await p.fill('#gkvAdresse', 'Nahweg 1'); await p.locator('#gkvAdresse').blur(); await p.waitForTimeout(500);
  const n = await stand(); pr('geänderte Adresse: wird neu berechnet', n.suchen.length === 2 && n.an === nah, n);
  // waehrend der Berechnung von Hand gewaehlt
  await p.evaluate(()=>{ window.__warte = 700; }); await p.fill('#gkvAdresse', 'Fernweg 9'); await p.locator('#gkvAdresse').blur(); await p.waitForTimeout(150);
  await p.click('#gkvAdrBlock [data-stufe="50+"]'); await p.waitForTimeout(1000);
  pr('Handwahl während der Berechnung wird nicht überschrieben', (await stand()).an === '50+', await stand());
  // weitergetippt waehrend der Berechnung: altes Ergebnis verfaellt
  await p.fill('#gkvAdresse', 'Fernweg 10'); await p.locator('#gkvAdresse').blur(); await p.waitForTimeout(150); await p.fill('#gkvAdresse', 'Nahweg 2'); await p.waitForTimeout(900);
  const alt = await stand(); await p.locator('#gkvAdresse').blur(); await p.waitForTimeout(1100); const neu = await stand();
  pr('Weitergetippt: altes Ergebnis verfällt, das neue zählt', !/km/.test(alt.info) && neu.an === nah && /1,5 km/.test(neu.info), { alt, neu });
  await p.evaluate(()=>{ window.__aus = true; window.__warte = 20; }); await p.fill('#gkvAdresse', 'Fernweg 11'); await p.locator('#gkvAdresse').blur(); await p.waitForTimeout(300); const f1 = await stand();
  await p.evaluate(()=>{ window.__aus = false; }); await p.locator('#gkvAdresse').focus(); await p.locator('#gkvAdresse').blur(); await p.waitForTimeout(500); const f2 = await stand();
  pr('nach einer Störung klappt der nächste Versuch', /Keine Verbindung/.test(f1.info) && f2.an === fern, { f1, f2 });
  // Wunsch 27.12.2026: 40190/40192 zeigen, wie oft sie berechnet werden
  const mal = {}; for(const [k, uhr] of [['10+', '12:00'], ['20+', '12:00'], ['30+', '23:00'], ['50+', '23:00']]) mal[k] = await p.evaluate(async ([k, uhr])=>{ document.getElementById('gkvDatum').value = '2026-12-07'; document.getElementById('gkvDatum').onchange(); document.getElementById('gkvZeit').value = uhr; document.getElementById('gkvZeit').onchange();
    const b = document.querySelector('#gkvAdrBlock [data-stufe="' + k + '"]'); if(!b.classList.contains('an')) b.click(); await new Promise((ok)=> setTimeout(ok, 100));
    const z = document.querySelector('#gkvListe [data-k="weg"]'); return z.querySelector('.gkv-gop').textContent + ' ' + ((z.querySelector('.gkv-anz b') || {}).textContent || '') + ' ' + z.querySelectorAll('.gkv-anz button').length; }, [k, uhr]);
  pr('40190/40192 mit Anzahl 1× bis 4× in den Rechnungspositionen, ohne Plus/Minus', mal['10+'] === '40190 1× 0' && mal['20+'] === '40190 2× 0' && mal['30+'] === '40192 3× 0' && mal['50+'] === '40192 4× 0', mal);
  if(process.env.ZIEL){ await p.click('#gkvPosKnopf'); await p.waitForTimeout(400); await p.evaluate(()=> document.querySelector('#gkvListe [data-k="weg"]').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200); await p.screenshot({ path: process.env.ZIEL + '/gkv_anzahl.png' }); }
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
