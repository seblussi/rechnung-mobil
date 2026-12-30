// Wunsch 27.12.2026: gelbe Hinweise stehen bei der Ziffer in den Rechnungspositionen (voller Text), nicht mehr ausserhalb
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); LS.set('live_dienst', null); window.gkvStartGeoHolen = async ()=> null; ansichtGkv(); });
  await p.waitForTimeout(900);
  const r = await p.evaluate(async ()=>{ const w = (ms)=> new Promise((ok)=> setTimeout(ok, ms));
    const d = document.getElementById('gkvDatum'); d.value = '2026-12-07'; d.onchange(); const z = document.getElementById('gkvZeit'); z.value = '23:00'; z.onchange(); await w(100);
    const zeile = (k)=> document.querySelector('#gkvListe [data-k="' + k + '"]'), text = (k)=> zeile(k).textContent;
    if(!zeile('nfp').classList.contains('an')){ zeile('nfp').querySelector('.gkv-pos-haupt').click(); await w(100); }
    const vor = { box: zeile('01226').querySelectorAll('.gkv-warn').length, kurz: /Nur zusammen mit 01212/.test(text('01226')), klammer: /\(Frailty, Demenz, Entwicklungsverzögerung\)/.test(text('01226')) };
    zeile('01226').querySelector('.gkv-pos-haupt').click(); await w(200);
    return { vor, box: [...zeile('01226').querySelectorAll('.gkv-warn')].map((x)=> x.textContent), kurz: /Nur zusammen mit 01212/.test(text('01226')), klammer: /\(Frailty, Demenz, Entwicklungsverzögerung\)/.test(text('01226')), titel: zeile('01226').querySelector('.gkv-txt').textContent, aussen: [...document.querySelectorAll('.gkv-warn')].filter((x)=> !x.closest('#gkvListe, #gkvWerteHinweis')).map((x)=> x.id + '|' + (x.parentElement.id || x.parentElement.className) + '|' + x.textContent.slice(0, 120)), alle: document.querySelectorAll('.gkv-warn').length, inListe: document.querySelectorAll('#gkvListe .gkv-warn').length }; });
  pr('01226 gewählt: voller Hinweis bei der Ziffer statt der Kurzfassung', r.vor.box === 0 && r.vor.kurz && r.box.length === 1 && /Frailty oder Demenz.*Parkinson G20\.1\/G20\.2/.test(r.box[0]) && !r.kurz, r);
  pr('Klammer im Titel nur, solange der gelbe Hinweis fehlt', r.vor.klammer && !r.klammer && /^Zuschlag zu 01212$/.test(r.titel.trim()), { vor: r.vor, titel: r.titel });
  pr('außerhalb der Rechnungspositionen steht kein gelber Hinweis', !r.aussen.length && r.inListe > 0, r);
  if(process.env.ZIEL){ await p.click('#gkvPosKnopf'); await p.waitForTimeout(400); await p.evaluate(()=> document.querySelector('#gkvListe [data-k="01226"]').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200); await p.screenshot({ path: process.env.ZIEL + '/hinweis.png' }); }
  const alle = await p.evaluate(()=>{ const P = (...g)=> g.map((gop)=> ({ gop, euro: 1 })); return [P('01223'), P('01226'), P('01418', '01413'), P('01205', '01210'), P('01212', '01224', '01226'), P('01205', '33012'), P('03000'), P('01450')].map((x)=> gkvHinweise(x)).map((l, i)=> l.length > 0 && l.every((h)=> h.text && h.gops.length)); });
  pr('jeder Hinweis ist einer Ziffer zugeordnet', alle.every(Boolean), alle);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
