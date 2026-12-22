// Fehler 22.12.2026: „Passwort falsch“ war auf der Sperrseite im Dunkelmodus nicht lesbar (dunkel auf dunkel)
const { geraet, PASSWORT } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  for(const dunkel of [true, false]){
    const p = await geraet(browser, basis, { echt: true }); await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(basis + 'Rechnungserfassung_Mobil.html'); await p.waitForFunction(()=> typeof Tresor !== 'undefined' && typeof Krypto !== 'undefined' && !!document.getElementById('tresorSeite'), null, { timeout: 30000 }); await p.waitForTimeout(800); if(dunkel) await p.evaluate(()=> document.documentElement.classList.add('frueh-dunkel')); else await p.evaluate(()=> document.documentElement.classList.remove('frueh-dunkel'));
    const lauf = await p.evaluate(async (pw)=>{ await Tresor.einrichten(pw); return true; }, PASSWORT); if(!lauf) throw new Error('Tresor');
    await p.addInitScript((d)=>{ new MutationObserver(()=>{ const h = document.documentElement; if(h && h.classList.contains('frueh-dunkel') !== d && document.getElementById('tresorSeite')) h.classList.toggle('frueh-dunkel', d); }).observe(document, { childList: true, subtree: true }); }, dunkel);
    await p.reload(); await p.waitForSelector('#tsPw', { timeout: 30000 }); await p.fill('#tsPw', '1234'); await p.click('#tsAuf');
    await p.waitForFunction(()=> /Passwort falsch/.test((document.getElementById('tsFehler') || {}).textContent || ''), null, { timeout: 40000 }); await p.waitForTimeout(1200);
    // Kontrast aller sichtbaren Texte (WCAG): Hintergruende bis zur Seite uebereinanderlegen
    const schwach = await p.evaluate(()=>{
      const z = (x)=>{ const m = (x.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number); return m.length < 4 ? m.concat(1) : m; }, L = (c)=>{ const f = c.slice(0, 3).map((v)=>{ v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
      const misch = (o, u)=> [0, 1, 2].map((i)=> o[i] * o[3] + u[i] * (1 - o[3])).concat(1), out = [];
      document.querySelectorAll('#tresorSeite *').forEach((e)=>{
        const text = e.tagName === 'INPUT' ? (/password|text/.test(e.type) ? e.id : '') : [...e.childNodes].filter((n)=> n.nodeType === 3).map((n)=> n.textContent.trim()).join('');
        if(!text || !e.getClientRects().length || e.closest('.ts-unsichtbar, .ts-hero') || getComputedStyle(e).visibility === 'hidden') return;
        const kette = []; for(let x = e; x; x = x.parentElement){ const s = getComputedStyle(x); if(s.backgroundImage !== 'none') return; kette.push(z(s.backgroundColor)); if(x.id === 'tresorSeite') break; }
        const g = kette.reverse().reduce((u, o)=> misch(o, u), [255, 255, 255, 1]), v = misch(z(getComputedStyle(e).color), g), a = L(v), b = L(g), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
        if(k < 4.5) out.push(text.slice(0, 40) + ' ' + k.toFixed(1)); });
      return { f: getComputedStyle(document.getElementById('tsFehler')).color, dunkel: document.documentElement.classList.contains('frueh-dunkel'), out }; });
    pr((dunkel ? 'Dunkel' : 'Hell') + ': „Passwort falsch“ und alle Texte der Sperrseite gut lesbar (Kontrast ab 4,5)', schwach.dunkel === dunkel && !schwach.out.length, schwach);
    if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/sperre_' + (dunkel ? 'dunkel' : 'hell') + '.png' });
    pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3)); await p.context().close();
  }
};
