// 01.01.2027: Jahreswechsel -- im Januar werden Faelle aus dem Dezember erfasst: keine Warnung, kein Datum in der Zukunft
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1200);
  const am = async (tag)=>{ await p.clock.setFixedTime(new Date(tag + 'T10:00:00')); };
  await am('2027-01-01');
  const a = await p.evaluate(()=> [datumKurzeingabeErgaenzen('2712', ''), datumKurzeingabeErgaenzen('31.12', ''), datumKurzeingabeErgaenzen('0101', ''), datumKurzeingabeErgaenzen('0201', ''), datumKurzeingabeErgaenzen('27.12.2027', '')]);
  pr('1. Januar: 2712 und 31.12 meinen den Dezember davor, 0101 heute', a.join() === '27.12.2026,31.12.2026,01.01.2027,02.01.2027,27.12.2027', a);
  const g = await p.evaluate(()=> [dzFormatieren('datum', '2712'), dzFormatieren('datum', '0201')]); pr('Auch beim Verlassen des Feldes: 2712 ist der vergangene Dezember', g.join() === '27.12.2026,02.01.2027', g);
  await am('2026-12-31'); const b = await p.evaluate(()=> [datumKurzeingabeErgaenzen('2712', ''), datumKurzeingabeErgaenzen('0101', ''), datumKurzeingabeErgaenzen('15.07', '')]); pr('31. Dezember: unverändert dieses Jahr', b.join() === '27.12.2026,01.01.2026,15.07.2026', b);
  await am('2027-01-01'); await p.evaluate(()=>{ LS.set('seitenhilfe', false); LS.set('live_dienst', null); maskenEntwuerfe.ls = null; ansichtMaske('ls'); }); await p.waitForTimeout(600);
  const warn = async (w)=>{ await p.fill('#txtDatumExcel', w); await p.evaluate(()=> document.getElementById('txtDatumExcel').blur()); await p.waitForTimeout(150); return p.evaluate(()=>{ const x = document.getElementById('txtDatumExcel_warn'); return x && x.classList.contains('aktiv') ? x.innerText : ''; }); };
  const w1 = await warn('30.12.2026'), w2 = await warn('01.01.2026'), w3 = await warn('01.01.2027');
  pr('Dezember-Fall im Januar: keine Jahres-Warnung; altes Jahr vertippt: Warnung bleibt', w1 === '' && /weicht vom aktuellen Jahr/.test(w2) && w3 === '', [w1, w2, w3]);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler); await p.context().close();
};
