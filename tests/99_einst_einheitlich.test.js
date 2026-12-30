// Wunsch 22.12.2026: Einstellungen einheitlich -- eigene Karten, schlichte Auswahlpunkte, gleiche Ränder, zweites Konto einklappbar, Server-Stand mit Uhrzeit
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }), Z = process.env.ZIEL; await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1500);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); const x = document.getElementById('alphaPflicht'); if(x) x.remove(); if(window.Tresor) Tresor.passkeyUnterstuetzt = async ()=> true; ansichtEinstellungen('bank'); }); await p.waitForTimeout(700);
  const titel = (k)=> p.evaluate((k)=> [...document.querySelectorAll('.e2-seite[data-kat="' + k + '"] .e2-block:not([hidden]) > .e2-btitel')].map((x)=> x.textContent), k);
  const b = await titel('bank'), sp = b.map((x)=> /Leichenschau/.test(x) ? 1 : /Vertretungsärzte/.test(x) ? 2 : /Rechnungsnummer/.test(x) ? 3 : /Mahngebühr/.test(x) ? 4 : /Wortwahl/.test(x) ? '' : 0);
  pr('Bank: Hauptkonto, Konto Vertretungsärzte, Rechnungsnummer, Mahngebühr ganz unten', sp.join('') === '1234', b);
  const k1 = await p.evaluate(()=>({ an: chkAerzteGleich.checked, zu: aerzteKonto.hidden }));
  await p.click('#chkAerzteGleich'); await p.waitForTimeout(150);
  await p.fill('#ini_AERZTE_KONTOINHABER', 'Praxis Zwei'); await p.fill('#ini_AERZTE_IBAN', 'DE89370400440532013000'); await p.waitForTimeout(200);
  if(Z) await p.screenshot({ path: Z + '/konto2.png', fullPage: true });
  await p.click('#chkAerzteGleich'); await p.waitForTimeout(300); await p.click('.beta-overlay.aktiv button:text-is("Abbrechen")'); await p.waitForTimeout(200);
  const k2 = await p.evaluate(()=>({ an: chkAerzteGleich.checked, zu: aerzteKonto.hidden, w: ini_AERZTE_KONTOINHABER.value }));
  await p.click('#chkAerzteGleich'); await p.waitForTimeout(300); await p.click('.beta-overlay.aktiv button:text-is("Entfernen")'); await p.waitForTimeout(300);
  const k3 = await p.evaluate(()=>({ an: chkAerzteGleich.checked, zu: aerzteKonto.hidden, w: ini_AERZTE_KONTOINHABER.value + ini_AERZTE_IBAN.value }));
  await p.click('#chkAerzteGleich'); await p.waitForTimeout(200); const k4 = await p.evaluate(()=> ini_AERZTE_KONTOINHABER.value);
  pr('Haken „Dasselbe Konto“: klappt aus und ein, fragt vor dem Entfernen, holt Angaben zurück', k1.an && k1.zu && !k2.an && !k2.zu && k2.w === 'Praxis Zwei' && k3.an && k3.zu && !k3.w && k4 === 'Praxis Zwei', { k1, k2, k3, k4 });
  const seiten = await p.evaluate(()=> [...document.querySelectorAll('.e2-seite')].map((x)=> x.dataset.kat)), schlecht = [], schrift = new Set();
  for(const s of seiten){ await p.evaluate((s)=> ansichtEinstellungen(s), s); await p.waitForTimeout(450);
    const r = await p.evaluate(()=>{ const aus = [], f = [];
      document.querySelectorAll('.e2-seite:not([hidden]) .e2-block:not(.e2-fuss) > .e2-karte').forEach((c)=>{ if(!c.offsetHeight || c.closest('[data-kat=recht]')) return; const kr = c.getBoundingClientRect(); let o = 1e9, u = -1e9;
        const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); let n; while((n = w.nextNode())){ if(!n.textContent.trim() || !n.parentElement.offsetParent || n.parentElement.closest('option')) continue; const g = document.createRange(); g.selectNodeContents(n); const q = g.getBoundingClientRect(); if(!q.height) continue; o = Math.min(o, q.top); u = Math.max(u, q.bottom); f.push(getComputedStyle(n.parentElement).fontFamily); }
        c.querySelectorAll('input:not([type=hidden]), select, textarea, button').forEach((e)=>{ if(!e.offsetHeight || e.matches('.btn-sekundaer') && getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)') return; const q = e.getBoundingClientRect(); o = Math.min(o, q.top); u = Math.max(u, q.bottom); });
        aus.push([Math.round(o - kr.top), Math.round(kr.bottom - u), c.textContent.trim().slice(0, 30)]); });
      return { aus, f, blau: [...document.querySelectorAll('.e2-seite:not([hidden]) .pos-stil-option.an')].some((x)=> getComputedStyle(x).boxShadow !== 'none' || getComputedStyle(x).borderLeftWidth !== '0px') }; });
    r.aus.forEach((x)=>{ if(x[0] < 9 || x[0] > 22 || x[1] < 9 || x[1] > 22) schlecht.push([s].concat(x)); }); r.f.forEach((x)=> schrift.add(x)); if(r.blau) schlecht.push([s, 'blauer Rahmen']); }
  pr('Jede Karte: oben und unten 9–22 px Luft, Auswahl ohne blauen Rahmen', !schlecht.length, schlecht);
  pr('Überall dieselbe Schrift', schrift.size === 1, [...schrift]);
  const w = await titel('wachen');
  pr('Wachen/Praxen als eigene Karte' + (w.length > 1 ? ', Wegegeld und Wegegeld-Zonen auch' : ''), w[0] === 'Wachen/Praxen' && (w.length === 1 || w.join('|') === 'Wachen/Praxen|Wegegeld berechnen nach|Wegegeld-Zonen'), w);
  if(w.length > 1){ await p.evaluate(()=> ansichtEinstellungen('wachen')); await p.waitForTimeout(300); await p.click('input[name="wfArt"][value="ringe"]'); await p.waitForTimeout(200); const o = await titel('wachen'); pr('Nur km-Ringe: Karte „Wegegeld-Zonen“ ausgeblendet', o.length === 2, o); }
  pr('Export: „Excel-Dateien erstellen“', (await titel('export')).includes('Excel-Dateien erstellen'), await titel('export'));
  const st = await p.evaluate(()=> [azureStandText(AZURE_CODE_STAND), azureStandText('abc')]); pr('Server-Stand mit Datum und Uhrzeit', /^[0-9a-f]{12} \(\d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr\)$/.test(st[0]) && st[1] === 'abc', st);
  await p.evaluate(()=> ansichtDienste()); await p.waitForTimeout(400);
  const d = await p.evaluate(()=>{ const q = (s)=> { const e = document.querySelector(s); return e && e.getBoundingClientRect(); }, a = q('#dwProfilNeu'), c = q('#dwProfilBearb'), f = q('#dwFoerder'), k = q('.dw-kopf > div'), t = q('.dw-tag'), fe = q('#dwFertig'), ab = q('.abschnitt.dw'); return c ? { neben: Math.abs(a.top - c.top) < 3 && c.left > a.right, rechts: f.left > k.right - 2, luft: Math.round(t.top - f.bottom), unten: Math.round(ab.bottom - fe.bottom) } : null; });
  pr('Dienste: „Profil bearbeiten“ neben „+ Profil“, Förderpauschale rechts als Knopf, Abstände', d && d.neben && d.rechts && d.luft >= 10 && d.unten >= 12, d);
  if(Z){ await p.evaluate(()=>{ document.body.classList.add('dunkel'); ansichtEinstellungen('sicher'); }); await p.waitForTimeout(600); await p.screenshot({ path: Z + '/sicher.png', fullPage: true }); await p.evaluate(()=> ansichtEinstellungen('design')); await p.waitForTimeout(400); await p.screenshot({ path: Z + '/dunkel.png', fullPage: true }); }
  pr('keine Skriptfehler', p.fehler.length === 0, p.fehler.slice(0, 3)); await p.context().close();
};
