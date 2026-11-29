// Nutzungsstatistik (Wunsch 29.11.2026): nur mit Einwilligung (Haekchen leer voreingestellt), Meldung ohne Kennung,
// hoechstens woechentlich; Frage beim Start mit gleichwertigen Antworten; abschaltbar.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1200);
  await p.evaluate(()=>{ const n = [...document.querySelectorAll('button')].find(b=> /Nein, danke/.test(b.textContent)); if(n) n.click(); LS.set('nutzung_erlaubt', null); ansichtEinstellungen(); });
  await p.waitForTimeout(800);
  const e0 = await p.evaluate(()=>{ const c = document.getElementById('chkNutzung'); return { da: !!c, an: c && c.checked }; });
  pr('Einstellungen: Schalter „Anonyme Nutzungsstatistik senden“, leer voreingestellt', e0.da && e0.an === false, e0);
  // Frage beim Start
  await p.evaluate(()=>{ try{ localStorage.setItem('beta_zustimmung', ALPHA_BED_VERSION); LS.set('alpha_zustimmung', { version: ALPHA_BED_VERSION, am: new Date().toISOString() }); }catch(_){} window.DEMO_MODUS = false; window.__nutzungFrage = true; LS.set('einrichtung_gesehen', true); ansichtStart(); aktuelleAnsichtIstHauptbildschirm = true;
    window.__gesendet = []; window.__fetchAlt = window.fetch; window.fetch = async (u, o)=>{ if(/\/konto\/nutzung$/.test(String(u))){ window.__gesendet.push(JSON.parse(o.body)); return new Response('{"ok":true}', { status: 200 }); } return window.__fetchAlt(u, o); };
    lxpBasisUrl = ()=> 'https://beispiel.azurewebsites.net/api'; nutzungStart(); });
  await p.waitForTimeout(4600);
  const f = await p.evaluate(()=>{ const o = document.querySelector('.beta-overlay.aktiv'); const k = o ? [...o.querySelectorAll('button')].filter(b=> /Nein, danke|Ja, senden/.test(b.textContent)) : [];
    return { text: o ? o.textContent.slice(0, 80) : '', knoepfe: k.map(b=> b.textContent), primaer: k.some(b=> b.classList.contains('primaer') || b.classList.contains('btn-primaer')) }; });
  pr('Beim Start einmal gefragt, „Nein, danke“ und „Ja, senden“ gleichwertig', /Nutzungsstatistik/.test(f.text) && f.knoepfe.length === 2 && !f.primaer, f);
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + '/nutzung_frage.png' });
  await p.evaluate(()=> [...document.querySelectorAll('.beta-overlay.aktiv button')].find(b=> b.textContent === 'Ja, senden').click());
  await p.waitForTimeout(2200);
  const m = await p.evaluate(async ()=>{ nutzungBriefGezaehlt(); nutzungBriefGezaehlt(); LS.set('nutzung_gesendet', 0); const ok = await nutzungMelden(); const nochmal = await nutzungMelden();
    return { erlaubt: LS.get('nutzung_erlaubt', null), ok, nochmal, body: window.__gesendet[window.__gesendet.length - 1] }; });
  const n = m.body && m.body.nutzung;
  pr('Zustimmung: Meldung mit Version, Gerät, Briefen – ohne Konto-Schlüssel oder Namen; höchstens einmal pro Woche', m.erlaubt === true && m.ok === true && m.nochmal === false && n && n.version && n.geraet && n.briefe === 2 && !('token' in m.body) && !/token|_konto|Umsicht|Wimmerforth/i.test(JSON.stringify(n)), m);
  const aus = await p.evaluate(async ()=>{ nutzungSetzen(false); nutzungBriefGezaehlt(); LS.set('nutzung_gesendet', 0); const vorher = window.__gesendet.length; const ok = await nutzungMelden();
    return { ok, neu: window.__gesendet.length - vorher, briefe: LS.get('nutzung_briefe', null), seit: LS.get('nutzung_seit', null) }; });
  pr('Abgeschaltet: nichts gesendet, Zähler gelöscht', aus.ok === false && aus.neu === 0 && !aus.briefe && !aus.seit, aus);
  // Brief-Statistik (Wunsch 29.11.2026): Art, Falltag, Dienst an diesem Tag -- ohne Patientendaten
  const st = await p.evaluate(()=>{ LS.set(APP_DIENSTE_KEY, [{ id: 'x1', datum: '2026-11-27', von: '20:00', bis: '08:00', art: 'Fahrdienst' }]);
    const e = { art: 'LS', datum: '27.11.2026', nachname: 'Wimmerforth', vorname: 'Uwe', renu: 'R-1' };
    nutzungSetzen(false); const ohne = briefStatDaten(e); nutzungSetzen(true); const mit = briefStatDaten(e); nutzungSetzen(false); return { ohne, mit }; });
  pr('Brief-Statistik: Art, Falltag und Dienst (Beginn, Dauer), ohne Namen – Alpha immer', st.ohne && st.ohne.app === 'alpha' && st.mit && st.mit.art === 'ls' && st.mit.falltag === '2026-11-27' && st.mit.dienstVon === '2026-11-27T20:00' && st.mit.dienstStd === 12 && !/Wimmerforth|Uwe|R-1/.test(JSON.stringify(st.mit)), st);
  // Hinweis in den Bedingungen (Wunsch 29.11.2026)
  const bed = await p.evaluate(()=>{ const d = document.createElement('div'); d.id = 'bedBild'; d.style.cssText = 'position:fixed;inset:0;overflow:auto;background:#fff;z-index:99999;padding:16px;font-size:14px';
    d.innerHTML = alphaBedingungenHtml(); document.body.appendChild(d); const li = [...d.querySelectorAll('li')].find(x=> /Statistik:/.test(x.textContent)); if(li){ li.style.background = '#fff3c4'; li.scrollIntoView({ block: 'center' }); }
    return { statistik: li ? li.textContent : '', dauer: d.textContent.includes('Die Rechnung selbst wird nicht gespeichert'), alt: /Es wird nichts gespeichert|Daten zum Löschen gibt es nicht/.test(d.textContent) }; });
  pr('Bedingungen: Hinweis auf die Statistik (ohne Patientendaten), kein „nichts gespeichert“ mehr', /Keine Patientendaten/.test(bed.statistik) && /Tag des Falls/.test(bed.statistik) && bed.dauer && !bed.alt, bed);
  if(process.env.ZIEL){ await p.waitForTimeout(200); await p.screenshot({ path: process.env.ZIEL + '/bedingungen_statistik.png' }); }
  await p.evaluate(()=> document.getElementById('bedBild').remove());
  pr('keine Skriptfehler', !p.fehler.length, p.fehler);
  await p.context().close();
};
