// Dienst-Dialog (Wunsch 29.11.2026): vertretener Arzt mit schmalem Rand, per Klick abwaehlbar;
// vorausgewaehlt ist der Arzt des letzten Dienstes, nach einem eigenen Dienst keiner.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1500);
  const dialog = async (letzterArzt)=>{
    await p.evaluate((a)=>{ try{ betaOverlay.schliessen(); }catch(_){} LS.set('seitenhilfe', false); LS.set('live_dienst', null);
      const T = 86400000, d = new Date(Date.now() - 2 * T); const iso = liveIso(d);
      LS.set('live_dienst_letzt', { datum: iso, von: '18:00', bis: '23:00', art: 'Fahrdienst', arzt: a, beendet: new Date(Date.now() - T).toISOString() });
      LS.set('fb_dienste_cache', { dienste: [], am: Date.now() });
      LS.set('fb_aerzte_historie', Object.assign({}, LS.get('fb_aerzte_historie', null) || {}, { am: Date.now() }));
      liveDienstDialog({ neu: true }); }, letzterArzt);
    await p.waitForSelector('.ld-kompakt'); await p.waitForTimeout(400);
  };
  const stand = ()=> p.evaluate(()=> ({ wert: document.getElementById('liveArzt').value, an: [...document.querySelectorAll('.ld-kompakt .fb-chip.arzt.an [data-larzt]')].map(b=> b.dataset.larzt),
    chips: [...document.querySelectorAll('.ld-kompakt [data-larzt]')].map(b=> b.dataset.larzt) }));
  await dialog('');
  const s0 = await stand();
  pr('Letzter Dienst eigener: kein Arzt vorausgewählt', s0.wert === '' && s0.an.length === 0, s0);
  const arzt = s0.chips[0];
  await dialog(arzt);
  const s1 = await stand();
  pr('Letzter Dienst als Vertretung: dieser Arzt vorausgewählt', !!arzt && s1.wert === arzt && JSON.stringify(s1.an) === JSON.stringify([arzt]), s1);
  const rand = await p.evaluate(()=> getComputedStyle(document.querySelector('.ld-kompakt .fb-chip.arzt.an')).borderTopWidth);
  pr('Gewählter Arzt: schmaler Rand (höchstens 1 px)', parseFloat(rand) <= 1, rand);
  if(process.env.BILD) await p.screenshot({ path: process.env.BILD });
  await p.evaluate((a)=> document.querySelector('.ld-kompakt [data-larzt="' + CSS.escape(a) + '"]').click(), arzt); await p.waitForTimeout(200);
  const s2 = await stand();
  pr('Nochmal anklicken: abgewählt (eigener Dienst)', s2.wert === '' && s2.an.length === 0, s2);
  await p.evaluate((a)=> document.querySelector('.ld-kompakt [data-larzt="' + CSS.escape(a) + '"]').click(), arzt); await p.waitForTimeout(200);
  const s3 = await stand();
  pr('Wieder anklicken: gewählt', s3.wert === arzt && s3.an.length === 1, s3);
  // Wunsch 29.11.2026: Knopf „letzter Dienst“ auf der Startseite nur bis 24 h nach Dienstende
  const knopf = (stunden)=> p.evaluate(async (h)=>{ try{ betaOverlay.schliessen(); }catch(_){} const T = 3600000;
    LS.set('live_dienst', null); LS.set('live_dienst_letzt', { datum: liveIso(new Date(Date.now() - (h + 5) * T)), von: designUhr(new Date(Date.now() - (h + 5) * T)), bis: designUhr(new Date(Date.now() - h * T)), art: 'Fahrdienst', arzt: '', beendet: new Date(Date.now() - h * T).toISOString() });
    LS.set('fb_dienste_cache', { dienste: [], am: Date.now() }); ansichtStart(); await new Promise(r=> setTimeout(r, 500)); return !!document.getElementById('dsLetzter'); }, stunden);
  const k2 = await knopf(2), k30 = await knopf(30);
  pr('Startseite: „letzter Dienst“ nur bis 24 h nach Dienstende (2 h: da, 30 h: weg)', k2 && !k30, { k2, k30 });
  await p.close();
};
