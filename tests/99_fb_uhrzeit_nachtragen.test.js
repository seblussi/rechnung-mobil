// Wunsch 28.12.2026: Uhrzeit der LS/PT-Faelle aus der Rechnungsuebersicht ins Fahrtenbuch nachtragen, Reihenfolge der Einsaetze bleibt
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(500);
  const r = await p.evaluate(async ()=>{ const b0 = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b0) b0.click();
    const u = (nr, art, d, t, n, v)=>{ const x = []; x[0] = art; x[1] = d; x[2] = t; x[5] = n; x[6] = v; return { nr, v: x }; };
    const ue = { zeilen: [u(2, 'P', '05.12.2025', '21:30', 'Alt', 'Anna'), u(3, 'L', '06.12.2025', '02:15', 'Berg', 'Bert'), u(4, 'P', '05.12.2025', '20:00', 'Doppelt', 'Dora'), u(5, 'P', '05.12.2025', '22:00', 'Doppelt', 'Dora'), u(6, 'P', '01.10.2025', '09:00', 'Alt', 'Anna')] };
    const zeile = (n, e, as)=>{ const w = []; w[3] = n; w[4] = e; w[32] = 50; w[44] = as || ''; return w; };
    const werte = []; werte[1] = []; werte[4] = zeile('Alt, Anna', 'P'); werte[5] = zeile('Muster, Eva', '', '20:10'); werte[6] = zeile('Berg, Bert', 'L'); werte[7] = zeile('Doppelt, Dora', 'P'); werte[8] = zeile('Neu, Nina', 'P', '23:00'); werte[9] = zeile('Ohne, Otto', 'LS');
    for(let i = 0; i < 10; i++) werte[i] = werte[i] || [];
    const block = { datumText: '05.12.2025', zeitRoh: '19-7', zeileStart: 5, zeileEnde: 10, dienstart: 'Fahrdienst', gesamt: 0, gkv: 0, gkvRoh: 0, ls: 0, pt: 0 }, log = [];
    fbLokaleSammeln = ()=> []; appDiensteLaden = ()=> []; liveDienstLaden = ()=> null;
    fbKontext = async ()=> ({ token: 't', info: { blaetter: ['2025'] } }); fbLesen = async ()=> ({ token: 't', blattUrl: 'B', blatt: '2025', werte, daten: { bloecke: [block] } });
    gx = async (t, m, url, k)=>{ const a = /address='([A-Z]+)(\d+):/.exec(url); if(m === 'GET') return { values: werte.slice(+a[2] - 1, 10).slice(0, +/:[A-Z]+(\d+)'/.exec(url)[1] - +a[2] + 1).map((w)=> [a[1] === 'D' ? w[3] : w[44]]) };
      log.push(url); if(a[1] === 'AS' && +a[2] > 4) k.values.forEach((x, i)=>{ if(x[0] != null) werte[+a[2] - 1 + i][44] = x[0]; }); return {}; };
    const buch = async ()=> (await fbBuchLaden('2025')).dienste[0].faelle.map((f)=> f.name.split(',')[0] + ' ' + (f.zeit || '–'));
    const vor = await buch(), b1 = await fbBuchLaden('2025'); app.innerHTML = '<div id="fbxZeiten"></div>'; LS.set('fb_zeiten_aus', false); fbOfflineStand = 0; fbZeitenBoxZeigen(b1, '2025', ue); const box = document.getElementById('fbxZeiten').textContent;
    const e = await fbZeitenNachtragen(ue, ()=>{}), nach = await buch(), b2 = await fbBuchLaden('2025'); fbZeitenBoxZeigen(b2, '2025', ue); const e2 = await fbZeitenNachtragen(ue, ()=>{});
    // steht der Name inzwischen in einer anderen Zeile, wird nichts geschrieben
    werte[4][44] = ''; const lies = gx; gx = async (t, m, url, k)=>{ const x = await lies(t, m, url, k); if(m === 'GET' && /address='D/.test(url)) x.values = x.values.map(()=> ['Fremd']); return x; }; const e3 = await fbZeitenNachtragen(ue, ()=>{});
    return { vor, nach, box, box2: document.getElementById('fbxZeiten').textContent, e, e2, e3, excel: werte.slice(4).map((w)=> w[44]), falsch: fbFalschZugeordnet({ dienste: b2.dienste }).length }; });
  pr('Uhrzeiten eingetragen: eindeutige aus der Übersicht, auch nach Mitternacht; mehrdeutige und fehlende bleiben leer', r.e.n === 2 && r.e.ohne === 2 && !r.e.fehler.length && r.nach.includes('Alt 21:30') && r.nach.includes('Berg 02:15') && r.nach.includes('Doppelt –') && r.nach.includes('Ohne –'), r);
  pr('Reihenfolge der Einsätze bleibt, wie sie war', r.vor.map((x)=> x.split(' ')[0]).join() === r.nach.map((x)=> x.split(' ')[0]).join(), { vor: r.vor, nach: r.nach });
  pr('Vorhandene Uhrzeiten unverändert, nachgetragene in der Excel gekennzeichnet', r.excel.slice(1).join('|') === '20:10|02:15 (nachgetragen)||23:00|', r.excel);
  pr('Hinweis nennt die Anzahl und verschwindet danach; ein zweiter Lauf ändert nichts', /Bei 2 LS\/PT-Fällen/.test(r.box) && !r.box2 && r.e2.n === 0, { box: r.box, box2: r.box2, e2: r.e2 });
  pr('Hat sich die Zeile inzwischen verschoben, wird nichts geschrieben', r.e3.n === 0, r.e3);
  // 28.12.2026: Knöpfe der gelben Box standen schief (verschieden hoch und breit)
  const kn = []; for(const [d, dunkel, w] of [['einhand', true, 412], ['einhand', false, 412], ['klinik', false, 412], ['nacht', true, 412], ['einhand', true, 340]]){ await p.setViewportSize({ width: w, height: 915 }); kn.push(await p.evaluate(([d, dunkel])=>{ document.body.className = document.body.className.replace(/design-\w+/g, '').trim(); document.body.classList.add('design-' + d); document.body.classList.toggle('dunkel', dunkel);
    app.innerHTML = '<div class="gkv-warn fbx-umzug"><b>Uhrzeit nachtragen:</b> Bei 18 LS/PT-Fällen fehlt hier die Uhrzeit.<div class="fbx-knoepfe"><button type="button" class="btn-primaer">Nachtragen</button><button type="button" class="btn-sekundaer">Nicht mehr fragen</button></div></div>'; const [a, b] = [...app.querySelectorAll('button')].map((e)=> e.getBoundingClientRect());
    return { d, oben: Math.abs(a.top - b.top), hoehe: Math.abs(a.height - b.height), breite: Math.abs(a.width - b.width), rund: new Set([...app.querySelectorAll('button')].map((e)=> getComputedStyle(e).borderRadius)).size, passt: b.right <= innerWidth }; }, [d, dunkel])); if(process.env.ZIEL && kn.length === 1) await p.screenshot({ path: process.env.ZIEL + '/gelbe_box.png', clip: { x: 0, y: 0, width: 412, height: 330 } }); }
  pr('Gelbe Box: beide Knöpfe auf einer Linie, gleich groß, gleiche Form, in jedem Design', kn.every((k)=> k.oben < 1 && k.hoehe < 1 && k.breite < 1 && k.rund === 1 && k.passt), kn);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3)); await p.context().close();
};
