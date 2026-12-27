// 27.12.2026: § 9 GOÄ „jeden zurückgelegten Kilometer“ -- nur volle Kilometer zählen (vorher aufgerundet). Feld, Betrag und Rechnung stimmen überein;
// vorher gespeicherte Rechnungen bleiben, bis die Strecke neu berechnet wird.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(800);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); LS.set('live_dienst', null); document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); });
  const maske = (w, pos)=> p.evaluate(async ([w, pos])=>{ ansichtMaske('ls', undefined, { werte: Object.assign({ txtDatumExcel: '10.12.2026', txtZeitLS: '10:00', txtDatum: '11.12.2026', txtName: 'Muster, Eva', txtKmLuftlinie: '38.3' }, w), positionen: pos ? betaSetMitDetails(pos) : null });
    await new Promise((r)=> setTimeout(r, 400)); const g = (id)=> document.getElementById(id).value; const vor = { km: g('txtKm'), fahr: g('txtKmFahrstrecke'), betrag: g('txtBetrag') };
    document.getElementById('txtZeitLS').dispatchEvent(new Event('blur')); await new Promise((r)=> setTimeout(r, 200)); return { vor, km: g('txtKm'), betrag: g('txtBetrag') }; }, [w, pos]);
  const neu = await maske({ txtKmFahrstrecke: '104.6' }, ['101', 'REISE']);
  pr('Neue Rechnung: 104,6 km gefahren, 104 km im Feld und im Betrag', neu.km === '104' && neu.betrag === (165.77 + 51.13 + 27.04).toFixed(2).replace('.', ','), neu);
  const alt = await maske({ txtKmFahrstrecke: '104.6', txtKm: '105', txtBetrag: '244,20' }, ['101', 'REISE']);
  pr('Früher gespeichert (105 km): Feld und Betrag bleiben zusammen', alt.vor.km === '105' && alt.vor.betrag === '244,20' && alt.km === '105' && alt.betrag === '244,20', alt);
  const e = await p.evaluate(()=>{ const zeile = (km)=>{ const v = new Array(30).fill(''); Object.assign(v, { 0: 'L', 1: '10.12.2026', 2: '10:00', 5: 'Muster', 6: 'Eva', 15: 244.2, 16: 'X-1', 20: 'POS:101,REISE | KM:' + km }); return uebersichtZeileAlsFall({ nr: 2, v }).werte.txtKm; };
    const weg = (()=>{ const v = new Array(30).fill(''); Object.assign(v, { 0: 'L', 1: '10.12.2026', 2: '10:00', 5: 'Muster', 6: 'Eva', 16: 'X-2', 20: 'POS:101,WT10 | KM:8,4' }); return uebersichtZeileAlsFall({ nr: 3, v }).werte.txtKm; })();
    const g = (km, f, pos)=> reiseKmGespeichert({ txtKm: km, txtKmFahrstrecke: f }, pos);
    return { alt: zeile('104,6'), neu: zeile('104'), weg, a: g('105', '104.6', ['REISE']), b: g('104', '104.6', ['REISE']), c: g('105', '104.6', ['WT10']), d: g('105', '104.6', null), e: g('105', '105', ['REISE']) }; });
  pr('Zeilen aus der Übersicht: ältere mit Kommazahl wie abgerechnet, Wegegeld unverändert', e.alt === '105' && e.neu === '104' && e.weg === '8,4', e);
  pr('Nur alte Reise-Rechnungen behalten den aufgerundeten Wert', e.a === '105' && e.b === '104.6' && e.c === '104.6' && e.d === '104.6' && e.e === '105', e);
  // Rechnungstabelle (Word/PDF): volle km × 0,26 €
  const t = await p.evaluate(async ()=>{ const token = await msGraphTokenHolen(), excel = await excelVorlageZeilenLaden(token, 'ls'), v = rdVorlageZerlegen(excel.zeilen, 'ls'), L = RECHNUNG_LAYOUT.ls; const bau = (km)=>{ const x = rdTabelleBauen(v, { art: 'ls', positionen: ['101', 'REISE'], datum: '10.12.2026', zeit: '10:00', km }), k = x.zeilen.find((z)=> z.typ === 'km'); return { km: k && k.zellen[L.sp.ziffer], betrag: k && Math.round(k.zellen[L.sp.betrag] * 100) / 100, text: k && k.zellen[L.sp.bez], summe: Math.round(x.summe * 100) / 100 }; }; return { a: bau(104), b: bau(104.6), c: bau(105) }; });
  pr('Rechnung: 104 km × 0,26 € = 27,04 €, Summe wie in der Maske', t.a.km === 104 && t.a.betrag === 27.04 && t.a.summe === 243.94 && t.b.km === 104 && t.c.betrag === 27.3 && !/angefangen/i.test(String(t.a.text)), t);
  // Hinweis in den Rechnungspositionen
  await maske({ txtKmFahrstrecke: '104.6' }, ['101', 'REISE']); await p.click('#btnPunkte'); await p.waitForTimeout(500);
  const pos = await p.evaluate(()=>{ const z = [...document.querySelectorAll('.position-zeile.weg')].find((x)=> /Reiseentschädigung/.test(x.textContent)); if(z) z.scrollIntoView({ block: 'center' }); return z ? z.textContent.replace(/\s+/g, ' ') : ''; });
  pr('Rechnungspositionen zeigen 104 km', /Wegstrecke 104 km × 0,26 €\/km \(27,04 €\)/.test(pos), pos); if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/reise_km.png' });
  pr('keine Skriptfehler', !p.fehler.length, p.fehler); await p.context().close();
};
