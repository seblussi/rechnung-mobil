// Wunsch 19.12.2026: bis 25 km Luftlinie keine Route rechnen (Azure Maps sparen) -- Karte mit Luftlinie, Wegegeld wie bisher;
// darueber wie bisher Route (Reiseentschaedigung braucht die Fahrstrecke)
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  const fehler = []; p.on('pageerror', e=> fehler.push(String(e)));
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); LS.set('live_dienst', null);
    const e = ladeEinstellungen() || {}; e.praxisadresse = 'Praxisweg 1, 77933 Lahr'; speichereEinstellungen(e);
    window.__routen = 0; window.__orte = { 'praxisweg 1, 77933 lahr': { lat: 48.3400, lon: 7.8700 }, 'nahweg 2, 77933 lahr': { lat: 48.3900, lon: 7.9000 }, 'fernweg 3, 79098 freiburg': { lat: 47.9990, lon: 7.8420 } };
    window.geocode = async (a)=> window.__orte[String(a).trim().toLowerCase().replace(/\s+/g, ' ')] || null;
    window.routeMitWeg = async (a, b)=>{ window.__routen++; return [{ km: 52.3, minuten: 40, coords: [[a.lon, a.lat], [b.lon, b.lat]] }]; };
    ansichtMaske('ls'); });
  await p.waitForTimeout(1200);
  const lauf = async (adr1, adr2)=> p.evaluate(async ([a1, a2])=>{ window.__routen = 0;
    document.getElementById('txtDatumExcel').value = '10.12.2026'; document.getElementById('txtZeitLS').value = '10:00';
    const s1 = document.getElementById('txtSterbeAdr1') ? 'txtSterbeAdr1' : 'txtPAdresse1', s2 = s1 === 'txtSterbeAdr1' ? 'txtSterbeAdr2' : 'txtPAdresse2';
    document.getElementById('txtPAdresse1').value = a1; document.getElementById('txtPAdresse2').value = a2;
    if(s1 !== 'txtPAdresse1'){ document.getElementById(s1).value = a1; document.getElementById(s2).value = a2; }
    document.getElementById('txtPAdresse2').dispatchEvent(new Event('blur'));
    await new Promise(r=> setTimeout(r, 1500));
    return { routen: window.__routen, info: document.getElementById('streckeninfo').textContent, fahr: document.getElementById('txtKmFahrstrecke').value, luft: document.getElementById('txtKmLuftlinie').value,
      km: document.getElementById('txtKm').value, label: (document.getElementById('txtKm_label') || {}).textContent, karte: !!document.querySelector('#routeKarte canvas, #routeKarte .maplibregl-map, #routeKarte div') }; }, [adr1, adr2]);
  const nah = await lauf('Nahweg 2', '77933 Lahr');
  pr('Unter 25 km Luftlinie: keine Routenabfrage, Luftlinie gesetzt, Fahrstrecke leer, Wegegeld', nah.routen === 0 && nah.fahr === '' && parseFloat(nah.luft) > 4 && parseFloat(nah.luft) < 7 && /Wegegeld greift/.test(nah.info) && /Luftlinie/.test(nah.label) && nah.karte, nah);
  if(process.env.ZIEL){ await p.evaluate(()=> window.scrollBy(0, document.getElementById('txtKm').getBoundingClientRect().top - 120)); await p.waitForTimeout(1500); await p.screenshot({ path: process.env.ZIEL + '/km_ohne_route.png' }); }
  const fern = await lauf('Fernweg 3', '79098 Freiburg');
  pr('Über 25 km Luftlinie: Route wie bisher (Fahrstrecke für die Reiseentschädigung)', fern.routen === 1 && fern.fahr === '104.6' && /Reiseentschädigung greift/.test(fern.info), fern);
  // GKV: Einsatzstelle für die Wegepauschale wählen -- Zonen nach Luftlinie, keine Route (Raster- und Vektorkarte)
  for(const vektor of [false, true]){
    const w = await p.evaluate(async (vektor)=>{ window.__routen = 0; window.__weg = 0;
      window.gkvStartGeo = ()=> ({ adr: 'Wache Lahr', lat: 48.34, lon: 7.87 });
      window.wegVomStandort = async ()=>{ window.__weg++; return null; };
      osmKarteOverlay({ pois: [], nfp: true, rahmen: true }, '', Object.assign({ waehlen: { adresse: { lat: 48.39, lon: 7.90 }, adresseText: 'Nahweg 2, 77933 Lahr' } }, vektor ? {} : { keinVektor: true }));
      await new Promise(r=> setTimeout(r, 3500));
      const ov = document.querySelector('.nfp-overlay, .vk-overlay'); const t = ov ? ov.textContent : '';
      document.querySelectorAll('.nfp-overlay, .vk-overlay').forEach(o=> o.remove());
      return { routen: window.__routen, weg: window.__weg, pauschale: /Wegepauschale/.test(t), rechnet: /Fahrstrecke wird berechnet/.test(t), offen: !!ov }; }, vektor);
    pr('GKV Einsatzstelle wählen (' + (vektor ? 'Vektorkarte' : 'Rasterkarte') + '): Wegepauschale nach Luftlinie, keine Routenabfrage', w.offen && w.routen === 0 && w.weg === 0 && w.pauschale && !w.rechnet, w);
  }
  pr('keine Seitenfehler', fehler.length === 0, fehler);
  await p.context().close();
};
