// Wunsch 12.12.2026: Fahrtenbuch -- Reihenfolge nach Uhrzeit, ohne Uhrzeit nach Eintrag; LS/PT-Ziffern und -Uhrzeit sofort
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  const r = await p.evaluate(()=>{
    const f = [{ name: 'A', zeit: '16:00' }, { name: 'B', zeit: '' }, { name: 'C', zeit: '15:00' }, { name: 'D', zeit: '' }, { name: 'E', zeit: '17:30' }];
    const ord = fbFaelleOrdnen(f.map(x=> Object.assign({}, x))).map(x=> x.name).join('');
    // LS-Fall auf dem Geraet, im Fahrtenbuch schon verknuepft (oeffnen gesetzt), aber ohne Ziffern/Uhrzeit
    const heute = new Date(); heute.setHours(0, 0, 0, 0); const z2 = (n)=> String(n).padStart(2, '0');
    const dt = z2(heute.getDate()) + '.' + z2(heute.getMonth() + 1) + '.' + heute.getFullYear();
    const alt = ladeFaelle('ls');
    LS.set('faelle_ls', alt.concat([{ werte: { txtName: 'Testmann, Tom', txtDatumExcel: dt, txtZeitLS: '18:45', txtBetrag: '120,00' }, positionen: ['100', '102'] }]));
    const buch = { blatt: '', dienste: [{ tag: heute, datumText: '', faelle: [{ name: 'Testmann, Tom', art: 'ls', ziffern: [], zeit: '', oeffnen: ()=>{} }] }] };
    try{ fbLokalAuffrischen(buch); }catch(e){ return { ord, fehler: e.message }; }
    LS.set('faelle_ls', alt);
    const ff = (buch.dienste.find(d=> d.faelle.some(x=> x.name === 'Testmann, Tom')) || { faelle: [] }).faelle.find(x=> x.name === 'Testmann, Tom'); if(!ff) return { ord, dbg: JSON.stringify(buch.dienste.map(d=> d.faelle.map(x=> x.name))) };
    return { ord, zeit: ff.zeit, ziffern: (ff.ziffern || []).map(z=> z.gop).join(',') };
  });
  pr('Reihenfolge: nach Uhrzeit, ohne Uhrzeit hinter dem Fall davor', r.ord === 'CDABE', r);
  pr('LS im Fahrtenbuch: Uhrzeit und GOÄ-Ziffern sofort (ohne vorheriges Öffnen)', r.zeit === '18:45' && r.ziffern === '100,102', r);
  await p.context().close();
};
