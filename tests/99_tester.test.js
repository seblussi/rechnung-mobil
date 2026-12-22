// 22.12.2026: Betatester -- Bitte mit Ja/Nein ohne Vorauswahl, Abwahl in den Einstellungen, nie Patientendaten; Umfrage in der Konsole
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 390, height: 844 }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1500);
  const Z = process.env.ZIEL, bild = async (n)=>{ if(Z){ await p.waitForTimeout(400); await p.screenshot({ path: Z + '/' + n + '.png', fullPage: /^e_/.test(n) }); } };
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); const x = document.getElementById('alphaPflicht'); if(x) x.remove(); const l = document.getElementById('demoLeiste'); if(l) l.remove(); document.body.classList.remove('demo-an');
    localStorage.setItem('beta_zustimmung', ALPHA_BED_VERSION); LS.set('alpha_zustimmung', { version: ALPHA_BED_VERSION, am: new Date().toISOString() }); testerNicht = ()=> false; lxpBasisUrl = ()=> 'https://beispiel.azurewebsites.net/api'; window.__weg = [];
    window.__antwort = { ok: true, an: true }; const alt = window.fetch; window.fetch = async (u, o)=>{ if(/\/konto\/tester$/.test(String(u))){ window.__weg.push(JSON.parse(o.body)); return new Response(JSON.stringify(window.__antwort), { status: window.__status || 200 }); } return alt(u, o); }; });
  // Assistent
  await p.evaluate(()=>{ LS.set('tester', null); ansichtEinrichtung('fertig'); }); await bild('e_assistent');
  const a = await p.evaluate(()=>({ h: document.querySelector('.einr h2').textContent, ja: !!document.getElementById('einrTesterJa'), nein: !!document.getElementById('einrTesterNein'), haken: document.querySelectorAll('.einr input[type=checkbox]').length, fertig: LS.get('einrichtung_schritt', null) }));
  pr('Assistent: Bitte steht vor „Fertig“, Ja und Nein, nichts vorausgewählt', a.h === 'Hilfst du mit?' && a.ja && a.nein && a.haken === 0 && a.fertig === 'tester', a);
  const leer = await p.evaluate(()=>{ document.getElementById('testerMail').value = 'unsinn'; document.getElementById('testerName').value = 'Dr. Test'; document.getElementById('einrTesterJa').click(); return { t: testerStand(), i: document.getElementById('testerInfo').textContent }; });
  pr('Ja nur mit gültiger E-Mail', leer.t === null && /E-Mail/.test(leer.i), leer);
  const nein = await p.evaluate(()=>{ document.getElementById('einrTesterNein').click(); return { t: testerStand(), h: document.querySelector('.einr h2').textContent, n: window.__weg.length }; });
  pr('Nein: weiter ohne Nachteil, nichts gesendet', nein.t.an === false && /Fertig/.test(nein.h) && nein.n === 0, nein);
  await p.evaluate(()=>{ LS.set('tester', null); ansichtEinrichtung('fertig'); document.getElementById('testerName').value = 'Dr. Test'; document.getElementById('testerMail').value = 'test@example.org'; document.getElementById('einrTesterJa').click(); }); await p.waitForTimeout(500);
  const ja = await p.evaluate(()=>({ t: testerStand(), b: window.__weg[0], faelle: ladeFaelle('ls').concat(ladeFaelle('pt')).map(f=> String((f.werte || {}).txtName || '')).concat(gkvFaelleLaden().map(f=> f.name)).filter(Boolean) }));
  const roh = JSON.stringify(ja.b || {});
  pr('Ja: Name, E-Mail und Zahlen gehen an den Server', ja.t.an && !ja.t.offen && ja.b && ja.b.tester.name === 'Dr. Test' && ja.b.tester.mail === 'test@example.org' && ja.b.tester.neu === true && ja.b.tester.daten.gkv > 0, ja.b);
  pr('Keine Patientennamen in der Meldung', ja.faelle.length > 3 && !ja.faelle.some((n)=> roh.includes(n) || roh.includes(n.split(/[ ,]+/)[0])), ja.faelle.slice(0, 3));
  const z = await p.evaluate(async ()=>{ const n0 = window.__weg.length; await testerMelden(); const n1 = window.__weg.length; setzeTitel('Hugo Wimmerforth'); setzeTitel('Fahrtenbuch'); return { gleich: n0 === n1, z: LS.get('tester_zaehler', null) }; });
  pr('Höchstens einmal am Tag; gezählt werden nur feste Bereiche', z.gleich && z.z.Fahrtenbuch >= 1 && !JSON.stringify(z.z).includes('Wimmerforth'), z);
  // Einstellungen
  await p.evaluate(()=>{ LS.set('einrichtung_schritt', null); document.body.classList.remove('einr-pflicht'); ansichtEinstellungen('recht'); }); await p.waitForTimeout(700); await bild('e_einstellungen');
  const e = await p.evaluate(async ()=>{ const c = document.getElementById('chkTester'), da = !!c && c.checked && c.offsetHeight >= 0; window.__status = 500; c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r=> setTimeout(r, 300)); const offen = testerStand(); window.__status = 200; const ok = await testerMelden(); return { da, offen, ok, letzt: window.__weg[window.__weg.length - 1].tester, danach: testerStand(), z: LS.get('tester_zaehler', null), haken: document.getElementById('chkTester').checked }; });
  pr('Einstellungen: abwählbar, Widerruf wird bis zur Bestätigung wiederholt', e.da && e.offen.an === false && e.offen.offen === true && !e.offen.name && e.ok && e.letzt.an === false && !e.letzt.name && !e.danach.offen && !e.z && !e.haken, e);
  // Bestandsnutzer: beim ersten Oeffnen des Tages fragen, bis Ja oder „Nicht mehr fragen“ (Wunsch 22.12.2026)
  const frage = async (vor)=>{ await p.evaluate((v)=>{ if('tester' in v) LS.set('tester', v.tester); if('gefragt' in v) LS.set('tester_gefragt', v.gefragt); window.__testerFrage = true; window.DEMO_MODUS = false; LS.set('einrichtung_gesehen', true); ansichtStart(); document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); nutzungStart(); }, vor); await p.waitForTimeout(4700);
    return p.evaluate(()=> !!document.querySelector('.beta-overlay.aktiv #testerMail')); };
  const klick = (t)=> p.evaluate(async (t)=>{ [...document.querySelectorAll('.beta-overlay.aktiv .beta-overlay-knoepfe button')].find(b=> b.textContent === t).click(); await new Promise(r=> setTimeout(r, 300)); return { zu: !document.querySelector('.beta-overlay.aktiv #testerMail'), t: testerStand() }; }, t);
  pr('Noch keine Antwort: Frage kommt', await frage({ tester: null, gefragt: null })); await bild('frage');
  const g = await p.evaluate(()=>{ const k = (t)=> [...document.querySelectorAll('.beta-overlay.aktiv .beta-overlay-knoepfe button')].find(b=> b.textContent === t), a = k('Nicht mehr fragen'), b = k('Heute nicht'); a.scrollIntoView({ block: 'end' }); const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return { h: ra.height, hb: rb.height, unter: ra.top >= rb.bottom, fs: parseFloat(getComputedStyle(a).fontSize), bg: getComputedStyle(a).backgroundColor }; }); await bild('frage_unten');
  pr('„Nicht mehr fragen“: klein und unauffällig unter den Knöpfen, aber antippbar', g.unter && g.h >= 28 && g.h < g.hb && g.fs < 14 && /, 0\)$/.test(g.bg), g);
  await p.evaluate(()=>{ document.getElementById('testerMail').value = ''; }); let f = await klick('Ja, ich helfe mit'); pr('Ja ohne E-Mail: Frage bleibt offen', !f.zu);
  f = await klick('Heute nicht'); pr('„Heute nicht“: kein Betatester, nur für heute erledigt', f.zu && f.t.an === false && !f.t.nie, f);
  pr('Am selben Tag keine zweite Frage', !(await frage({})));
  pr('Am nächsten Tag wieder', await frage({ gefragt: '2020-01-01' }));
  f = await klick('Nicht mehr fragen'); pr('„Nicht mehr fragen“: auch an den nächsten Tagen Ruhe', f.zu && f.t.nie === true && !(await frage({ gefragt: '2020-01-01' })), f);
  pr('Wer mithilft, wird nicht gefragt', !(await frage({ tester: { an: true, name: 'A', mail: 'a@b.de', am: new Date().toISOString(), gesendet: Date.now() }, gefragt: '2020-01-01' })));
  await p.evaluate(()=> testerSetzen(false)); pr('Zustimmung zurückgezogen: keine täglichen Fragen', !(await frage({ gefragt: '2020-01-01' })));
  // Konsole
  const k = await p.evaluate(()=>{ const h = document.createElement('div'); h.id = 'probe'; const kopf = ['Zeitstempel', 'App-Namen', 'Eigener App-Name', 'Firmennamen (UG)', 'Icon DienstDoc', 'Anmerkung', 'Name'];
    h.innerHTML = bsTesterHtml({ tester: [{ ps: 'abcdef12', name: 'Dr. Beispiel', mail: 'b@example.org', am: '2026-12-22T10:00:00Z', zuletzt: '2026-12-22T12:00:00Z', konto: '0123456789ab', daten: { app: 'launch', version: 'v674', geraet: 'android', nativ: true, start: 'karte', ls: 4, pt: 3, gkv: 21, briefe: 2, dienste: 5, fehler: 1, bereiche: { Startseite: 40, Fahrtenbuch: 12 } } }, { ps: 'abcdef13', name: '<img src=x>', mail: 'x@example.org', am: '', zuletzt: '', daten: {} }] }) +
      bsUmfrageHtml({ stand: 'x', kopf, zeilen: [['2026-12-22T10:00:00Z', 'DienstDoc', '', 'Kittel & Code', 'D2', 'Super Idee', 'Anna'], ['2026-12-21T10:00:00Z', 'DienstDoc, NotarztDoc', 'FahrDoc', 'DocWork Solutions', 'D2', '', 'Ben'], ['2026-12-20T10:00:00Z', 'DienstDoc', '', 'Kittel & Code', 'D1', '', '<b>Cem</b>']] });
    h.querySelectorAll('[data-breite]').forEach((i)=>{ i.style.width = i.dataset.breite + '%'; }); document.getElementById('app').innerHTML = ''; document.getElementById('app').appendChild(h); h.querySelector('details').open = true;
    const b = [...h.querySelectorAll('.bs-balken')].slice(0, 2).map(x=> x.querySelector('.bs-b-name').textContent + x.querySelector('b').textContent); return { b, img: h.querySelectorAll('img').length, fremd: h.querySelectorAll('.bs-balken p b').length, mail: h.querySelector('a[href^="mailto:b@example.org"]') !== null, breit: document.documentElement.scrollWidth <= innerWidth }; });
  pr('Konsole: Tester mit E-Mail, Umfrage als Balken ausgezählt, Eingaben unschädlich', k.b.join() === 'DienstDoc3,NotarztDoc1' && k.img === 0 && k.fremd === 0 && k.mail && k.breit, k); await bild('e_konsole');
  pr('keine Fehler', p.fehler.length === 0, p.fehler); await p.context().close();
};
