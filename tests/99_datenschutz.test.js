// Datenschutzerklaerung im Alpha-Test (Wunsch 11.12.2026): neben den Bedingungen im Zustimmungsfenster und in Einstellungen > Allgemein
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  const d = await p.evaluate(()=>{
    const box = document.createElement('div'); box.innerHTML = alphaZustimmungHtml('x');
    const s = [...box.querySelectorAll('details > summary')].map((x)=> x.textContent);
    const t = alphaDatenschutzHtml();
    return { s, inhalt: ['sebastian.fried@yahoo.de', '77933 Lahr', '14 Tagen', '24 Monate', 'Stripe', 'Name zum Freischaltcode', 'Nominatim', 'Baden-Württemberg', 'eigenen OneDrive'].filter((w)=> t.indexOf(w) < 0) };
  });
  pr('Zustimmungsfenster: Datenschutzerklärung direkt unter den Bedingungen', d.s.length === 2 && /Nutzungsbedingungen/.test(d.s[0]) && /Datenschutzerklärung/.test(d.s[1]), d.s);
  pr('Datenschutzerklärung nennt IP 14 Tage, Statistik 24 Monate, Zahlungen, Name zum Code, Kartendienste, Aufsichtsbehörde, eigenes OneDrive', !d.inhalt.length, d.inhalt);
  // Pflichtfenster zeigen (als waere die neue Fassung noch nicht bestaetigt)
  await p.evaluate(()=>{ const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click();
    const dlg = document.createElement('div'); dlg.className = 'as-dialog'; dlg.id = 'dsTest';
    dlg.innerHTML = '<div class="as-box as-breit"><div class="as-titel">Bitte bestätigen</div>' + alphaZustimmungHtml('h') + '</div>'; document.body.appendChild(dlg);
    dlg.querySelectorAll('details')[1].open = true; });
  await p.waitForTimeout(400);
  if(process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/ds_zustimmung.png' });
  await p.evaluate(()=> document.getElementById('dsTest').remove());
  const e = await p.evaluate(async ()=>{
    ansichtEinstellungen(); await new Promise((r)=> setTimeout(r, 400));
    const k = [...document.querySelectorAll('#app *')].reverse().find((x)=> x.children.length <= 2 && /^\s*Datenschutz (&|&amp;) Haftung\s*▸?\s*$/i.test(x.textContent)); if(k) k.click(); await new Promise((r)=> setTimeout(r, 300));
    const s = [...document.querySelectorAll('#app details.alpha-text > summary')].map((x)=> x.textContent);
    const t = document.querySelector('#app details.alpha-text'); if(t) t.scrollIntoView({ block: 'center' });
    return s;
  });
  if(process.env.BILDER){ await p.waitForTimeout(300); await p.screenshot({ path: process.env.BILDER + '/ds_einstellungen.png' }); }
  pr('Einstellungen > Datenschutz & Haftung: Nutzungsbedingungen und Datenschutzerklärung zum Nachlesen', e.some((x)=> /Nutzungsbedingungen/.test(x)) && e.some((x)=> /Datenschutzerklärung/.test(x)), e);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3));
  await p.context().close();
};
