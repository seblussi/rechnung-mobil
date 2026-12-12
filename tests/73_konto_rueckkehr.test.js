// Wunsch 03.12.2026: Rueckkehr von PayPal/Stripe fuehrt direkt ins Konto -- die Startseite blitzt nicht mehr kurz auf
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  for(const fall of [{ name: 'Stripe', anhang: '#konto-bezahlt' }, { name: 'PayPal', anhang: '?konto=paypal&token=TEST123' }]){
    const p = await geraet(browser, basis, { demo: true });
    await p.addInitScript(()=>{
      try{ localStorage.setItem('konto_vorschau', 'true'); localStorage.setItem('seitenhilfe', 'false'); }catch(_){}
      // bei jedem gezeichneten Bild festhalten, was zu sehen ist
      window.__bilder = [];
      const merke = ()=>{ try{ const a = document.getElementById('app'), t = document.getElementById('titel');
        if(a && a.children.length) window.__bilder.push({ titel: t ? t.textContent : '', konto: !!a.querySelector('.kt-k'), start: !!document.querySelector('#app .ds-start, #app .ds-kachel, #app .ds-start-kopf'), inhalt: a.textContent.trim().slice(0, 80), kl: a.firstElementChild.className }); }catch(_){}
        if(window.__bilder.length < 400) requestAnimationFrame(merke); };
      requestAnimationFrame(merke);
    });
    await p.goto(basis + 'Rechnungserfassung_Mobil.html' + fall.anhang);
    await appLaeuft(p); await p.waitForTimeout(2500);
    const r = await p.evaluate(()=>{ const b = window.__bilder.filter(x=> (x.titel || x.konto) && !/^Demo wird vorbereitet/.test(x.inhalt || ""));   // Alpha: Ladebild der Demo zählt nicht als Startseite
      const i = b.findIndex(x=> x.konto); const folge = []; b.forEach(x=>{ const k = x.titel + "/" + x.konto; if(folge[folge.length-1] !== k) folge.push(k); }); return { folge, erstes: b[0], zweites: b.find(x=> x.konto), startGesehen: i !== 0 || b.some(x=> !x.konto && x.titel !== "Konto"), titel: document.getElementById('titel').textContent, url: location.href }; });
    pr(fall.name + ': nach der Rückkehr sofort im Konto, keine Startseite dazwischen', !!r.erstes && r.erstes.konto && !r.startGesehen && r.titel === 'Konto', r);
    pr(fall.name + ': Rücksprung-Angaben aus der Adresse entfernt', !/konto=|#konto-/.test(r.url), r.url);
    await p.context().close();
  }
  // Wunsch 03.12.2026: Konto quer in zwei Spalten, die unabhaengig scrollen; hochkant bleibt alles wie bisher
  const q = await geraet(browser, basis, { demo: true });
  await q.addInitScript(()=>{ try{ localStorage.setItem('konto_vorschau', 'true'); }catch(_){} });
  await q.setViewportSize({ width: 915, height: 412 });
  await oeffnen(q, basis); await appLaeuft(q);
  await q.evaluate(()=> designNavAktion('konto')); await q.waitForTimeout(700);
  // Wunsch 06.12.2026: Zeilen statt Spalten -- oben Guthaben | Abo, darunter Statistik, dann Bewegungen | Belege
  const k = await q.evaluate(()=>{ const box = (sel)=> document.querySelector(sel).getBoundingClientRect(), t = (re)=> [...document.querySelectorAll('.kt-ueb .kt-k')].find(e=> re.test((e.querySelector('.kt-t') || {}).textContent || ''));
    const g = box('.kt-gut'), a = box('.kt-pro'), s = t(/^Statistik/).getBoundingClientRect(), b = t(/Bewegungen/).getBoundingClientRect(), l = t(/^Belege/).getBoundingClientRect();
    const h = document.querySelector('header'), n = document.querySelector('.kt-vorschau');
    return { zahlung: a.left > g.right - 1 && Math.abs(a.top - g.top) < 2 && a.width < g.width / 2 && !document.querySelector('.kt-gut .kt-pro'), stat: s.top >= g.bottom - 1 && s.top >= a.bottom - 1, listen: l.left > b.right - 1 && Math.abs(l.top - b.top) < 2 && b.top > s.bottom - 1,
      hinweisFrei: n.getBoundingClientRect().top >= h.getBoundingClientRect().bottom - 1 }; });
  pr('Konto quer: Guthaben und Abo nebeneinander, darunter Statistik, dann Bewegungen und Belege nebeneinander', k.zahlung && k.stat && k.listen && k.hinweisFrei, k);
  await q.evaluate(()=> document.getElementById('ktAufladen').click()); await q.waitForTimeout(400);
  const a = await q.evaluate(()=>{ const b = document.getElementById('ktZahlen').getBoundingClientRect(); return { knopfSichtbar: b.bottom <= innerHeight && b.top >= 0, rechts: !!document.querySelector('.kt-sp-r #ktZahlen') }; });
  pr('Aufladen quer: Bezahlknopf rechts und ohne Scrollen sichtbar', a.knopfSichtbar && a.rechts, a);
  await q.setViewportSize({ width: 412, height: 915 }); await q.evaluate(()=> designNavAktion('konto')); await q.waitForTimeout(500);
  const h = await q.evaluate(()=>{ const g = document.querySelector('.kt-gut').getBoundingClientRect(), a = document.querySelector('.kt-pro').getBoundingClientRect();
    const reihe = [...document.querySelectorAll('.kt-ueb .kt-k')].sort((x, y)=> x.getBoundingClientRect().top - y.getBoundingClientRect().top || x.getBoundingClientRect().left - y.getBoundingClientRect().left).map(e=> (e.querySelector(':scope > .kt-t, :scope > div > .kt-t') || {}).textContent || '');
    const knr = document.querySelector('.kt-gut .kt-knr').getBoundingClientRect(), link = document.getElementById('ktProInfo').getBoundingClientRect(), verw = (document.getElementById('ktAboVerwalten') || document.getElementById('ktProInfo')).getBoundingClientRect();
    return { daneben: !document.querySelector('.kt-pro-ecke') && !!document.querySelector('.kt-z-zahlung > .kt-gut + .kt-pro') && a.left >= g.right - 1, eingebettet: !!document.querySelector('.kt-gut > .kt-pro-ecke') && a.right <= g.right && a.top - g.top < 20 && a.left > g.left + g.width / 3 && knr.top >= a.bottom - 1 && link.bottom <= a.bottom && [...document.querySelectorAll('.kt-gut > small, .kt-gut > .kt-h')].every((e)=> e.getBoundingClientRect().top >= a.bottom - 1) && document.querySelector('.kt-gut').lastElementChild.classList.contains('kt-knr') && Math.abs(verw.top - link.top) < 4 && a.width < g.width * 0.5, reihe }; });
  pr('Konto hochkant: Abo als eigene schmale Karte rechts neben dem Guthaben (Wunsch 12.12.2026), dann Statistik, Bewegungen, Belege untereinander', h.daneben && /Guthaben/.test(h.reihe[0]) && /Abo/.test(h.reihe[1]) && /Statistik/.test(h.reihe[2]) && /Bewegungen/.test(h.reihe[3]) && /Belege/.test(h.reihe[4]), h);
  // breitere Systemschrift (z. B. andere Geräte): Links bleiben trotzdem in einer Zeile
  const breit = await q.evaluate(async ()=>{ const st = document.createElement('style'); st.textContent = '.kt-pro-ecke .kt-link{letter-spacing:.9px;}'; document.head.appendChild(st);
    kontoAboPlatzieren(); await new Promise((r)=> requestAnimationFrame(r));
    const v = document.getElementById('ktAboVerwalten') || document.getElementById('ktProInfo'), i = document.getElementById('ktProInfo');
    const r = { gleich: Math.abs(v.getBoundingClientRect().top - i.getBoundingClientRect().top) < 4, groesse: getComputedStyle(i).fontSize }; st.remove(); return r; });
  // Abo-Box als eigene schmale Karte: die Links duerfen untereinander stehen (Wunsch 12.12.2026)
  await q.context().close();
};
