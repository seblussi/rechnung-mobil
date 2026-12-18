// Wunsch 17.12.2026: Einstellungen als Uebersicht mit Unterseiten, Suche, Schalter, zweispaltig am PC
const { geraet } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  const fehler = []; p.on('pageerror', e=> fehler.push(String(e)));
  await p.setViewportSize({ width: 412, height: 900 });
  await p.goto(basis + 'Rechnungserfassung_Mobil.html');
  await p.waitForFunction(()=> typeof ansichtStart === 'function', null, { timeout: 40000 }); await p.waitForTimeout(2500);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); document.querySelectorAll('.beta-overlay.aktiv').forEach(o=> o.classList.remove('aktiv')); ansichtEinstellungen(); });
  await p.waitForTimeout(800);
  const u = await p.evaluate(()=>({
    zeilen: [...document.querySelectorAll('.e2-zeile')].map(b=> b.dataset.kat),
    gruppen: [...document.querySelectorAll('.e2-gtitel')].map(x=> x.textContent),
    seitenSichtbar: [...document.querySelectorAll('.e2-seite')].filter(s=> !s.hidden).length,
    alteAbschnitte: document.querySelectorAll('#app .abschnitt > .trennlinie').length,
    titel: document.getElementById('titel') ? document.getElementById('titel').textContent : document.title,
    ids: ['btnDemo', 'btnFeedback', 'ini_ARZTNAME', 'chkLsAssistent', 'btnAllesPruefen', 'chkKarteVektor', 'btnDienste'].filter(id=> !document.getElementById(id))
  }));
  pr('Übersicht: Kategorien in Gruppen, keine Unterseite offen', u.zeilen.length >= 12 && u.gruppen.includes('Mein Profil') && u.gruppen.includes('Daten & Sicherheit') && u.seitenSichtbar === 0, u);
  pr('Alle bisherigen Einstellungen sind noch da (ids), keine alten Register mehr', u.ids.length === 0 && u.alteAbschnitte === 0, u);
  await p.click('.e2-zeile[data-kat="sicher"]'); await p.waitForTimeout(300);
  const s = await p.evaluate(()=>({ titel: document.getElementById('titel').textContent, sperreSichtbar: !document.querySelector('.e2-seite[data-kat="sicher"]').hidden && document.querySelector('.e2-seite[data-kat="sicher"]').offsetHeight > 100, uebersichtWeg: !document.querySelector('.e2-uebersicht').offsetParent }));
  pr('Unterseite „App-Sperre & Passwort“ öffnet mit Titel und Inhalt', s.titel === 'App-Sperre & Passwort' && s.sperreSichtbar && s.uebersichtWeg, s);
  await p.evaluate(()=> aktuellerZurueckHandler && aktuellerZurueckHandler()); await p.waitForTimeout(200);
  pr('Zurück führt zur Übersicht', await p.evaluate(()=> !!document.querySelector('.e2-uebersicht').offsetParent && document.getElementById('titel').textContent === 'Einstellungen'));
  await p.fill('#einstSuche', 'mahngeb'); await p.waitForTimeout(200);
  const t = await p.evaluate(()=> [...document.querySelectorAll('.e2-treffer-zeile')].map(b=> b.textContent));
  pr('Suche findet Einstellungen über alle Seiten', t.some(x=> /Mahngebühr/.test(x) && /Bank/.test(x)), t);
  await p.click('.e2-treffer-zeile'); await p.waitForTimeout(400);
  pr('Treffer öffnet die passende Seite', await p.evaluate(()=> einstSeite === 'bank' && !!document.getElementById('inpMahngebuehr').offsetParent));
  await p.evaluate(()=> einstZeigen('ls')); await p.waitForTimeout(200);
  const sw = await p.evaluate(()=>{ const c = document.getElementById('chkLsAssistent'); const vor = c.checked; c.click(); const nach = (ladeEinstellungen() || {}).lsAssistent; c.click(); return { schalter: c.classList.contains('e2-schalter'), vor, nach }; });
  pr('Einstellungen als Schalter, wirken sofort', sw.schalter && sw.nach === !sw.vor, sw);
  await p.evaluate(()=>{ const y = 0; ansichtEinstellungen(); }); await p.waitForTimeout(300);
  pr('Neuaufbau behält die offene Seite', await p.evaluate(()=> einstSeite === 'ls' && !document.querySelector('.e2-seite[data-kat="ls"]').hidden));
  await p.evaluate(()=>{ schliesseEinstellungen(); }); await p.waitForTimeout(300);
  await p.setViewportSize({ width: 1280, height: 860 });
  await p.evaluate(()=>{ LS.set('quer_layout', true); const e = ladeEinstellungen(); e.querLayout = true; speichereEinstellungen(e); ansichtEinstellungen(); }); await p.waitForTimeout(800);
  const b = await p.evaluate(()=>({ breit: einstBreit(), seite: einstSeite, beide: !!document.querySelector('.e2-uebersicht').offsetParent && !!document.querySelector('.e2-seite:not([hidden])') }));
  pr('PC/quer: zweispaltig, erste Seite gleich offen', !b.breit || (b.seite && b.beide), b);
  // Wunsch 17.12.2026: Statistik fuer den Betreiber in der Leiste rechts neben Konto
  await p.setViewportSize({ width: 412, height: 900 });
  await p.evaluate(()=>{ LS.set('quer_layout', false); const e = ladeEinstellungen(); e.querLayout = false; speichereEinstellungen(e); schliesseEinstellungen(); });
  const n = await p.evaluate(()=>{ LS.set('konto_vorschau', true); LS.set('betreiber_statistik_schluessel', 'stat-test'); designGlobalNav();
    const btns = [...document.querySelectorAll('#dsGlobalNav [data-nav]')].map(b=> b.dataset.nav); const mit = btns.slice();
    LS.set('betreiber_statistik_schluessel', ''); designGlobalNav(); const ohne = [...document.querySelectorAll('#dsGlobalNav [data-nav]')].map(b=> b.dataset.nav);
    LS.set('betreiber_statistik_schluessel', 'stat-test'); designGlobalNav(); return { mit, ohne }; });
  pr('Betreiber: „Statistik“ in der Leiste direkt rechts neben Konto, sonst nicht', n.mit.indexOf('statistik') === n.mit.indexOf('konto') + 1 && !n.ohne.includes('statistik'), n);
  if(process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/leiste_statistik.png' });
  pr('Keine Skriptfehler', fehler.length === 0, fehler);
  await p.context().close();
};
