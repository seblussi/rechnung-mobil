// Wunsch 01.01.2027: Ist die Doku eines Falls gerade nicht erreichbar, geht sie auch aus dem Fall heraus nicht leer auf
// (eine leere wuerde die vorhandene ueberschreiben); ein Schnellfoto geht dabei nicht verloren
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{ const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 860 }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(800);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); window.istPro = ()=> true; ansichtMaske('ls'); }); await p.waitForTimeout(900);
  const setze = (id)=> p.evaluate((id)=>{ document.getElementById('txtDokuId').value = id; }, id), knopf = ()=> p.evaluate(()=> document.getElementById('btnDoku').click());
  const stand = ()=> p.evaluate(()=> ({ offen: !!document.querySelector('.doku-overlay'), lokal: !!dokuLaden('DFERN-1'), toast: /nicht erreichbar/.test(document.body.innerText) }));
  await p.evaluate(()=>{ window.__aus = dokuAusOneDrive; dokuAusOneDrive = async ()=>{ dokuAusOneDrive.fehlt = ''; return null; }; });
  await setze('DFERN-1'); await knopf(); await p.waitForTimeout(500); const a = await stand();
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/absichern_hinweis.png' });
  pr('Aus dem Fall, Doku nicht erreichbar: Hinweis, nichts Leeres angelegt', !a.offen && !a.lokal && a.toast, a);
  // Schnellfoto: Rueckfrage, erneut versuchen, dann ist die vorhandene Doku samt Notiz und neuem Foto da
  await p.evaluate(async ()=>{ const c = document.createElement('canvas'); c.width = 300; c.height = 200; c.getContext('2d').fillRect(0, 0, 300, 200); const b = await new Promise((o)=> c.toBlob(o, 'image/jpeg')); dokuSchnell = { art: 'foto', dateien: [new File([b], 'x.jpg', { type: 'image/jpeg' })] }; document.getElementById('btnDoku').click(); });
  await p.waitForTimeout(600); const f = await p.evaluate(()=> [...document.querySelectorAll('.beta-overlay.aktiv button')].filter((b)=> b.offsetWidth).map((b)=> b.textContent.trim()));
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/absichern_foto.png' });
  pr('Schnellfoto: Rückfrage statt Verlust', f.includes('Erneut versuchen') && f.includes('Foto verwerfen'), f);
  const kl = (t)=> p.evaluate((t)=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> x.textContent.trim() === t); if(b) b.click(); return !!b; }, t);
  await kl('Foto verwerfen'); await p.waitForTimeout(400); const zr = await kl('Zurück'); await p.waitForTimeout(500); pr('Verwerfen fragt nach; „Zurück“ behält das Foto', zr && await p.evaluate(()=> !!dokuSchnell && /noch nicht gespeichert/.test(document.querySelector('.beta-overlay.aktiv').innerText)));
  await p.evaluate(()=>{ dokuAusOneDrive = async (id)=>{ const d = { id, fotos: [], notizen: 'vorhanden' }; LS.set('doku_' + id, d); return d; }; [...document.querySelectorAll('.beta-overlay.aktiv button')].find((b)=> b.textContent.trim() === 'Erneut versuchen').click(); });
  await p.waitForSelector('.doku-gross [data-dg="fertig"]', { timeout: 8000 }); await p.waitForTimeout(800); await p.click('.doku-gross [data-dg="fertig"]'); await p.waitForFunction(()=> !document.querySelector('.doku-overlay'), null, { timeout: 8000 });
  const g = await p.evaluate(()=>{ const d = dokuLaden('DFERN-1') || {}; return { fotos: (d.fotos || []).length, notiz: d.notizen }; }); pr('Erneut versuchen: Foto liegt in der vorhandenen Doku, Notiz bleibt', g.fotos === 1 && g.notiz === 'vorhanden', g);
  // wirklich neu: geht auf – neue Doku ohne Verbindung und ID, zu der sicher nichts gespeichert ist (404)
  await p.evaluate(()=>{ dokuAusOneDrive = async ()=>{ dokuAusOneDrive.fehlt = ''; return null; }; }); await setze(''); await knopf(); await p.waitForTimeout(500);
  const n = await p.evaluate(()=> ({ offen: !!document.querySelector('.doku-overlay'), lokal: !!dokuLaden(document.getElementById('txtDokuId').value) })); pr('Neue Doku geht auch ohne Verbindung auf und ist gleich angelegt', n.offen && n.lokal, n);
  await p.evaluate(()=>{ document.querySelector('.doku-overlay .nfp-zu').click(); dokuAusOneDrive = window.__aus; }); await p.waitForTimeout(500);
  await setze('D20270101-zzzzz'); await knopf(); await p.waitForTimeout(900); const v = await p.evaluate(()=> ({ offen: !!document.querySelector('.doku-overlay'), fehlt: dokuAusOneDrive.fehlt })); pr('Sicher noch nichts gespeichert (404): geht normal auf', v.offen && v.fehlt === 'D20270101-zzzzz', v);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler); await p.context().close(); };
