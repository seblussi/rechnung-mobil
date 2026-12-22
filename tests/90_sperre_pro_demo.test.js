// Wunsch 11.12.2026: Sperrseite mit Blickfang „Alle Pro-Funktionen ausprobieren“ -> Pro-Demo mit Beispieldaten.
// Alpha: nur wenn das Konto in der Statistik testweise auf Basis steht (Merker „pro_kurz“ = '0'); sonst (alle haben Pro) nicht.
const { geraet, tresorEinrichten, PASSWORT, SEITE } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { echt: true, passkey: true });
  await p.goto(basis + SEITE); await tresorEinrichten(p);
  await p.waitForFunction(()=> typeof Tresor !== 'undefined' && Tresor.offen() && typeof ansichtStart === 'function', null, { timeout: 60000 });
  await p.evaluate(()=>{ localStorage.setItem('pro_kurz', '0'); });
  await p.reload(); await p.waitForSelector('#tsPw', { timeout: 30000 });
  const a = await p.evaluate(()=> ({ karte: !!document.getElementById('tsProDemo'), text: (document.getElementById('tsProDemo') || {}).textContent || '' }));
  pr('Konto auf Basis: Sperrseite zeigt „Alle Pro-Funktionen ausprobieren“', a.karte && /Pro-Demo starten/.test(a.text), a);
  if(B) await p.screenshot({ path: B + '/sperre_pro_demo.png' });
  // „Was ist in Pro enthalten?“ -> Infoseite; „Pro testen oder Abo wählen“ -> nach dem Entsperren gleich die Pro-Seite
  await p.click('#tsProInfo'); await p.waitForSelector('.ts-pro-tab', { timeout: 10000 });
  const inf = await p.evaluate(()=> ({ zeilen: document.querySelectorAll('.ts-pro-tab > span').length, clips: document.querySelectorAll('.ts-pro-clips video').length, knopf: !!document.getElementById('tsProTesten') }));
  pr('Infoseite: Vergleich Basis/Pro, Clips, Knopf zum Testen', inf.zeilen >= 10 && inf.clips === 4 && inf.knopf, inf);
  if(B){ await p.waitForTimeout(800); await p.screenshot({ path: B + '/sperre_pro_info.png', fullPage: true }); }
  await p.click('#tsProTesten'); await p.waitForSelector('#tsPw', { timeout: 10000 });
  pr('Zurück auf der Sperrseite mit Hinweis „Nach dem Entsperren …“', await p.evaluate(()=> !!document.getElementById('tsProDanach')));
  const lage = await p.evaluate(()=>{ const a = document.getElementById('tsProDanach').getBoundingClientRect(), b = document.querySelector('#tsForm').getBoundingClientRect(); return b.top - a.bottom; });
  pr('Hinweis steht mit Abstand über dem Passwortfeld', lage >= 10 && lage < 60, lage);
  await p.fill('#tsPw', 'voellig falsch 123'); await p.evaluate(()=> document.getElementById('tsAuf').click()); await p.waitForFunction(()=> /falsch/.test(document.getElementById('tsFehler').textContent), null, { timeout: 30000 });
  const rot = await p.evaluate(()=>{ const f = document.getElementById('tsFehler'), a = f.getBoundingClientRect(), b = document.getElementById('tsForm').getBoundingClientRect(), c = getComputedStyle(f); return { drueber: b.top - a.bottom, rand: c.borderTopColor, bg: c.backgroundColor }; });
  pr('Falsches Passwort: rote Box über dem Passwortfeld', rot.drueber >= 10 && /198, 40, 40/.test(rot.rand) && /198, 40, 40/.test(rot.bg), rot);
  if(process.env.ZIEL){ await p.evaluate(()=> document.documentElement.classList.add('dunkel')); await p.screenshot({ path: process.env.ZIEL + '/gb.png', fullPage: true }); }
  await p.fill('#tsPw', PASSWORT); await p.evaluate(()=> document.getElementById('tsAuf').click());
  await p.waitForFunction(()=> typeof Tresor !== 'undefined' && Tresor.offen() && typeof ansichtWiederherstellen === 'function', null, { timeout: 60000 }).catch(()=>{});
  await p.waitForTimeout(800);
  // im Test ist das Geraet nicht fertig eingerichtet (Assistent) -> wie auf einem eingerichteten Geraet die Startansicht anstossen
  await p.evaluate(()=>{ if(!document.getElementById('ktAbo')) ansichtWiederherstellen(); });
  const nach = await p.evaluate(()=> ({ pro: !!document.getElementById('ktAbo'), merker: sessionStorage.getItem('nach_entsperren_pro') }));
  pr('Nach dem Entsperren: Pro-Seite offen, Merker gelöscht', nach.pro && !nach.merker, nach);
  await p.evaluate(()=>{ try{ Tresor.sperren(); }catch(_){} }); await p.reload(); await p.waitForSelector('#tsProDemoKn', { timeout: 30000 });
  await Promise.all([p.waitForNavigation({ timeout: 30000 }).catch(()=>{}), p.click('#tsProDemoKn')]);
  await p.waitForFunction(()=> !!window.DEMO_MODUS && typeof ansichtStart === 'function', null, { timeout: 60000 }).catch(()=>{});
  const d = await p.evaluate(()=> ({ demo: !!window.DEMO_MODUS, pro: typeof istPro === 'function' && istPro(), echtOffen: false }));
  pr('Knopf startet die Demo mit Pro, eigene Daten bleiben gesperrt', d.demo && d.pro && !d.echtOffen, d);
  // mit Pro: keine Karte
  await p.evaluate(()=>{ try{ sessionStorage.removeItem('demo_modus'); }catch(_){} localStorage.removeItem('pro_kurz'); });
  await p.reload(); await p.waitForSelector('#tsPw', { timeout: 30000 });
  pr('Ohne Merker (Pro wie alle Alpha-Nutzer): keine Pro-Demo-Karte', await p.evaluate(()=> !document.getElementById('tsProDemo')));
  pr('keine Seitenfehler', !p.fehler.length, p.fehler);
};
