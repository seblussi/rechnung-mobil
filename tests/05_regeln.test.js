// Abrechnungsregeln Wegegeld / Reiseentschädigung (GOÄ §§ 8, 9): Beträge und die Entscheidung allein nach Luftlinie.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis);
  const r = await p.evaluate(()=> ({
    tag: WEGEGELD_TAG.map((x)=> [x.bisKm, x.betrag]), nacht: WEGEGELD_NACHT.map((x)=> [x.bisKm, x.betrag]),
    grenze: [sollReiseGelten(10, 24.9), sollReiseGelten(120, 25), sollReiseGelten(10, 25.01), sollReiseGelten(0, 60)],
    reise: [reiseGesamtBetrag('60,9'), reiseGesamtBetrag('52'), reiseGesamtBetrag(''), reiseGesamtBetrag('abc')],
    luft: kmLuftlinieEinfach({ lat: 48.7758, lon: 9.1829 }, { lat: 48.4011, lon: 9.9876 }),   // Stuttgart – Ulm
    null0: kmLuftlinieEinfach({ lat: 48.5, lon: 8 }, { lat: 48.5, lon: 8 })
  }));
  pr('Wegegeld Tag: 3,58 / 6,65 / 10,23 / 15,34 € bis 2 / 5 / 10 / 25 km', JSON.stringify(r.tag) === '[[2,3.58],[5,6.65],[10,10.23],[25,15.34]]', r.tag);
  pr('Wegegeld Nacht: 7,16 / 10,23 / 15,34 / 25,56 €', JSON.stringify(r.nacht) === '[[2,7.16],[5,10.23],[10,15.34],[25,25.56]]', r.nacht);
  pr('bis 25 km Luftlinie Wegegeld – auch bei langer Fahrstrecke', r.grenze[0] === false && r.grenze[1] === false, r.grenze);
  pr('über 25 km Luftlinie Reiseentschädigung – unabhängig von der Fahrstrecke', r.grenze[2] === true && r.grenze[3] === true, r.grenze);
  pr('Reiseentschädigung: 51,13 € + 0,26 € je vollem km (§ 9 GOÄ, abgerundet)', r.reise[0].basis === 51.13 && r.reise[0].kmGerundet === 60 && r.reise[0].kmZeile === 15.6 && r.reise[0].gesamt === 66.73 && r.reise[1].kmZeile === 13.52 && r.reise[1].gesamt === 64.65, r.reise.slice(0, 2));
  pr('Reiseentschädigung ohne gültige km: nur Grundbetrag', r.reise[2].gesamt === 51.13 && r.reise[3].gesamt === 51.13);
  pr('Luftlinie Stuttgart–Ulm rund 72 km, gleicher Ort 0 km', r.luft > 70 && r.luft < 75 && r.null0 === 0, r.luft);
  // § 8 Abs. 1 GOÄ: Nacht ist 20 bis 8 Uhr (Fehler bis 26.12.2026: 19 bis 7 Uhr); die KV-Grenze 19 bis 7 Uhr gilt nur bei GKV
  const ng = await p.evaluate(()=> Object.fromEntries(['06:59', '07:00', '07:59', '08:00', '18:59', '19:00', '19:59', '20:00', '23:00', '02:00'].map((z)=> [z, [POSITIONEN_LS, POSITIONEN_PT].map((k)=> [...automatischeAuswahlRoh(k, '18.11.2026', z, '', '8', '')].find((x)=> /^W[TN]/.test(x))).join()])));
  pr('Wegegeld: Nachtsatz genau von 20:00 bis 7:59 Uhr, bei LS und PT', Object.entries(ng).every(([z, w])=> w === (z >= '20:00' || z < '08:00' ? 'WN10,WN10' : 'WT10,WT10')), ng);
  // 0 km: kein Wegegeld, keine "0" im Feld (Wunsch 17.11.2026)
  const n = await p.evaluate(async ()=>{
    ansichtMaske('pt'); await new Promise(r=> setTimeout(r, 300));
    const el = document.getElementById('txtKm'), d = document.getElementById('txtDatumExcel'), z = document.getElementById('txtZeitLS');
    if(d && !d.value) d.value = '18.11.2026'; if(z) z.value = '23:10';
    el.focus(); el.value = '3'; el.dispatchEvent(new Event('input')); el.blur();
    const mit = automatischeAuswahlRoh(POSITIONEN_PT, '18.11.2026', '23:10', document.getElementById('txtKmFahrstrecke').value, document.getElementById('txtKmLuftlinie').value, '');
    el.focus(); el.value = '0'; el.dispatchEvent(new Event('input')); el.blur();
    const ohne = automatischeAuswahlRoh(POSITIONEN_PT, '18.11.2026', '23:10', document.getElementById('txtKmFahrstrecke').value, document.getElementById('txtKmLuftlinie').value, '');
    return { mit: [...mit], ohne: [...ohne], feld: el.value, info: (document.getElementById('streckeninfo') || {}).textContent || '' };
  });
  pr('3 km nachts: Wegegeld WN5', n.mit.includes('WN5'), n.mit);
  pr('0 km eingetragen: kein Wegegeld, Feld leer, Hinweis', !n.ohne.some((z)=> /^W[TN]|REISE/.test(z)) && n.feld === '' && /kein Wegegeld/.test(n.info), n);
  await p.context().close();
};
