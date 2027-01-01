// Meldung 01.01.2027: AED verbrauchte 52 % der Azure-Abfragen, obwohl selten benutzt (Fusswege wurden im Hintergrund vorab berechnet)
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{ const p = await geraet(browser, basis, { demo: true }); await p.context().grantPermissions(['geolocation']); await p.context().setGeolocation({ latitude: 48.5, longitude: 9.05 }); await oeffnen(p, basis); await appLaeuft(p);
  const r = await p.evaluate(async ()=>{ const s = { lat: 48.5, lon: 9.05 }, o = {}; let wege = [], faktor = 1.2, da = true, geladen = 0;
    vkFussweg = async (a, b)=>{ wege.push(b.n); return da ? { meter: b.luft * (b.f || faktor), minuten: 1, coords: [] } : null; }; vkAedVorladen = async ()=>{ geladen++; }; vkAedSchnell = async ()=> []; vkAedGespeichert = async ()=> ({ liste: [{ n: 'A', luft: 200, lat: 48.5, lon: 9.051 }], frisch: true });
    vkAedVorab = null; await new Promise((r)=> setTimeout(r, 300)); wege = []; geladen = 0; await vkAedVorabRechnen(); o.vorab = { wege: wege.length, geladen, gemerkt: !!vkAedVorab };
    const L = (...x)=> x.map(([n, luft, f])=> ({ n, luft, f, lat: 48.5, lon: 9.05 })), mess = async (l)=>{ wege = []; const b = await vkAedFussKandidaten(s, l); return [b && b.a.n, wege.join('')]; };
    o.klar = await mess(L(['A', 200], ['B', 900], ['C', 1200])); o.umweg = await mess(L(['A', 200, 5], ['B', 400], ['C', 1200])); o.letzter = vkAedLetzter && vkAedLetzter.best.a.n; da = false; o.ohneNetz = await mess(L(['A', 200], ['B', 300])); o.weit = await vkAedFussKandidaten(s, L(['X', 3000])); return o; });
  pr('Im Hintergrund nur AED-Standorte laden, keine Routen', r.vorab.wege === 0 && r.vorab.geladen === 1 && r.vorab.gemerkt, r.vorab);
  pr('Knopf: eine Route, wenn kein anderer AED näher sein kann; bei Umweg wird der nähere gefunden', r.klar.join() === 'A,A' && r.umweg.join() === 'B,AB' && r.letzter === 'B', r);
  pr('Ohne Netz: nächster AED per Luftlinie nach einem Versuch', r.ohneNetz.join() === 'A,A' && r.weit === null, r); pr('keine Skriptfehler', !p.fehler.length, p.fehler); await p.context().close(); };
