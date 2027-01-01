// LetterXpress-API-Key mit App-Passwort (Wunsch 01.01.2027): nicht mehr lesbar in der einstellungen.ini, sondern verschlüsselt in der Abgleichsdatei.
//  A: Gerät mit App-Passwort, Key steht noch lesbar in der ini      B: zweites Gerät mit demselben Passwort
//  E: Gerät ohne App-Passwort am selben OneDrive                    N: Nutzer ganz ohne App-Passwort (alles wie bisher)
const { geraet, oeffnen, PASSWORT } = require('./hilfe');
const { nachbau } = require('./graph_nachbau');
const { altAnlegen } = require('./altspeicher');
const INI = 'ROOT/KVBW Onedrive/einstellungen.ini', K1 = 'KEY-ALT-1111', K2 = 'KEY-NEU-2222', K3 = 'KEY-DRITT-3333';
const iniText = (key)=> ['TITEL_DR=1', 'ARZTNAME=Erika Müller', 'ARZTFUNKTION=Ärztin~NL~Notdienst', 'ARZTADRESSE1=Weg 1', 'ARZTADRESSE2=77652 Offenburg', 'DUNKELMODUS=0', 'BRIEF_AKTIVIERT=1', 'BRIEF_BENUTZER=kollegin', 'BRIEF_APIKEY=' + key, 'SYNC_IMPORTIERT_ZEITSTEMPEL=abc=def', 'BRIEF_ZUGANGSCODE=abc'].join('\r\n') + '\r\n';
const iniBuf = (key)=> Buffer.from(iniText(key), 'latin1');
const laeuft = (p)=> p.waitForFunction(()=> typeof ansichtStart === 'function' && typeof msGraphStatus !== 'undefined' && msGraphStatus === 'angemeldet', null, { timeout: 40000 });
const sync = (p)=> p.evaluate(async ()=>{ await Speicher.warten(); await faelleAbgleichen(true); await Speicher.warten(); return syncPause; });
const key = (p)=> p.evaluate(()=> ((iniCacheLaden() || {}).werte || {}).BRIEF_APIKEY);
const ohneTresor = async (browser, basis, od)=>{
  const p = await geraet(browser, basis, { echt: true }); await od.verbinden(p, basis, false);
  await altAnlegen(p, basis, { faelle_ls: '[]', einrichtung_gesehen: 'true', alpha_zustimmung: JSON.stringify({ version: 'x' }), app_sperre_abgelehnt: 'true' });
  await p.evaluate(()=> localStorage.removeItem('app_sperre'));
  await p.goto(basis + 'Rechnungserfassung_Mobil.html'); await p.waitForFunction(()=> typeof ansichtStart === 'function', null, { timeout: 40000 });
  await p.evaluate(()=>{ msGraphStatus = 'angemeldet'; window.msGraphTokenHolen = async ()=> 'AT Files.ReadWrite'; });
  return p;
};
const sendeKey = (p)=> p.evaluate(async ()=>{   // was geht beim Briefversand wirklich an die Weiterleitung?
  const alt = window.fetch; let b = null; window.fetch = async (u, o)=>{ if(/printjobs/.test(String(u))){ b = JSON.parse(o.body); return new Response('{}', { status: 500 }); } return alt(u, o); };
  let f = ''; try{ await lxpBriefSenden(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), 'brief.pdf', true); }catch(e){ f = e.message; } finally{ window.fetch = alt; }
  return { key: b && b.auth && b.auth.apikey, f }; });

module.exports = async ({ browser, basis, pr })=>{
  // ================= N: ganz ohne App-Passwort bleibt alles wie bisher =================
  const od0 = nachbau(); od0.setzen(INI, iniBuf(K1));
  const N = await ohneTresor(browser, basis, od0); await N.evaluate(()=> iniVonOneDriveLaden()); await sync(N);
  pr('ohne App-Passwort: Key bleibt in der ini, Datei unverändert', (await key(N)) === K1 && od0.dateien.get(INI).bytes.equals(iniBuf(K1)));
  await N.evaluate((k)=> iniAenderungenSchreiben({ BRIEF_APIKEY: k }, (iniCacheLaden() || {}).werte), K2); await sync(N);
  pr('ohne App-Passwort: neuer Key geht wie bisher in die ini, nicht in die lesbare Abgleichsdatei', od0.dateien.get(INI).bytes.equals(iniBuf(K2)) && !od0.klartext(K2).some((x)=> /app_sicherung/.test(x)) && (await key(N)) === K2, od0.klartext(K2));
  await N.context().close();

  // ================= A: Umstellung =================
  const od = nachbau(); od.setzen(INI, iniBuf(K1));
  const A = await geraet(browser, basis, { echt: true }); await od.verbinden(A, basis, true);
  // Hochladen der verschlüsselten Datei scheitert zunächst: der Key muss in der ini stehen bleiben
  let stoerung = true; await A.context().route(/rechnungserfassung_abgleich\.rsync:?\/content/, (r)=> stoerung && r.request().method() === 'PUT' ? r.fulfill({ status: 503, body: '' }) : r.fallback());
  await oeffnen(A, basis, { einrichten: true }); await laeuft(A); await sync(A);
  pr('A: solange die verschlüsselte Datei nicht oben ist, bleibt der Key in der ini', od.dateien.get(INI).bytes.equals(iniBuf(K1)) && (await key(A)) === K1);
  stoerung = false; await sync(A);
  const danach = od.dateien.get(INI).bytes.toString('latin1');
  pr('A: Key aus der ini entfernt, alle anderen Zeilen unverändert', danach === iniText('') + 'BRIEF_APIKEY_ORT=verschluesselt\r\n', danach);
  pr('A: Key nirgends im OneDrive mehr lesbar', od.klartext(K1).length === 0, od.klartext(K1));
  pr('A: App kennt den Key weiter und verschickt damit', (await key(A)) === K1 && (await sendeKey(A)).key === K1, await sendeKey(A));
  pr('A: Key liegt auch im Browserspeicher nicht lesbar', await A.evaluate((k)=> !Object.keys(localStorage).some((x)=> String(localStorage.getItem(x)).includes(k)), K1));
  pr('A: Eintrag im Sicherheitsprotokoll', await A.evaluate(async ()=> (await Tresor.protokollLesen()).some((e)=> /API-Key aus der einstellungen\.ini entfernt/.test(e.text))));
  let n0 = od.log.length; await sync(A); await sync(A);
  pr('A: danach keine weiteren Zugriffe auf die ini beim Abgleich', !od.log.slice(n0).some((x)=> /einstellungen\.ini/.test(x)), od.log.slice(n0));

  // ================= B: zweites Gerät mit demselben Passwort =================
  const B = await geraet(browser, basis, { echt: true }); await od.verbinden(B, basis, false);
  await B.goto(basis + 'Rechnungserfassung_Mobil.html'); await B.waitForSelector('#tsAnderesGeraet', { timeout: 30000 }); await B.click('#tsAnderesGeraet');
  await B.waitForSelector('#tsPw', { timeout: 30000 }); await B.fill('#tsPw', PASSWORT); await B.click('#tsWeiter');
  await B.waitForTimeout(800); if(await B.$('#tsPkSpaeter')) await B.click('#tsPkSpaeter');
  await laeuft(B); await B.evaluate(()=> iniVonOneDriveLaden()); await sync(B); await B.evaluate(()=> iniVonOneDriveLaden());
  pr('B: bekommt den Key über den verschlüsselten Abgleich', (await key(B)) === K1 && (await sendeKey(B)).key === K1, await key(B));
  pr('B: Einrichtung gilt nicht als unvollständig, solange der Key noch unterwegs ist', await B.evaluate(async ()=>{ const g = LS.get('lxp_geheim', null); LS.set('lxp_geheim', null); const f = await einrFehlt(); LS.set('lxp_geheim', g); return !f.some((x)=> /LetterXpress-Zugang/.test(x.text)); }));
  // neuer Key in den Einstellungen von B, zusammen mit einer anderen Änderung
  await B.evaluate(async ()=>{ await ansichtEinstellungen(); await new Promise((r)=> setTimeout(r, 700)); });
  pr('B: Hinweis unter dem Feld, mit Empfehlung für einen neuen Key', /Liegt verschlüsselt/.test(await B.textContent('#lxpKeyHinweis')) && /neuen Key erzeugen/.test(await B.textContent('#lxpKeyHinweis')), await B.textContent('#lxpKeyHinweis'));
  await B.evaluate((k)=>{ for(const [id, v] of [['ini_BRIEF_APIKEY', k], ['ini_ARZTEMAIL', 'praxis@beispiel.de']]){ const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } }, K2);
  await B.waitForTimeout(2500); await sync(B);
  pr('B: neuer Key gespeichert, steht nirgends lesbar (auch nicht in der Sicherungskopie)', (await key(B)) === K2 && od.klartext(K2).length === 0 && /ARZTEMAIL=praxis@beispiel\.de/.test(od.dateien.get(INI).bytes.toString('latin1')) && [...od.dateien.keys()].some((x)=> /Einstellungen-Backups/.test(x)), { k: await key(B), da: od.klartext(K2), d: [...od.dateien.keys()] });
  pr('B: Empfehlung verschwindet mit dem neuen Key', !/neuen Key erzeugen/.test(await B.textContent('#lxpKeyHinweis')));
  await A.evaluate(async ()=>{ await ansichtEinstellungen(); await new Promise((r)=> setTimeout(r, 700)); }); await sync(A);
  pr('A: übernimmt den neuen Key, auch im offenen Einstellungsfeld', (await key(A)) === K2 && await A.evaluate((k)=> document.getElementById('ini_BRIEF_APIKEY').value === k, K2), await key(A));

  // ================= alte ini zurückgespielt: der alte Key setzt sich nicht durch =================
  od.setzen(INI, iniBuf(K1)); await A.evaluate(()=> iniVonOneDriveLaden()); await sync(A);
  pr('zurückgespielte alte ini: neuer Key bleibt, alter wird wieder entfernt', (await key(A)) === K2 && od.klartext(K1).length === 0, { k: await key(A), da: od.klartext(K1) });

  // ================= ini ändert sich genau während des Entfernens =================
  od.setzen(INI, iniBuf(K1)); let einmal = true;
  await A.context().route(/einstellungen\.ini:?\/content/, (r)=>{ if(einmal && r.request().method() === 'PUT'){ einmal = false; od.setzen(INI, Buffer.from(iniText(K1).replace('Weg 1', 'Weg 99'), 'latin1')); } return r.fallback(); });
  await A.evaluate(()=> iniVonOneDriveLaden()); await sync(A);
  const mitte = od.dateien.get(INI).bytes.toString('latin1'); await A.evaluate(()=> iniVonOneDriveLaden()); await sync(A);
  const ende = od.dateien.get(INI).bytes.toString('latin1');
  pr('gleichzeitige Änderung an der ini geht nicht verloren, der Key wird danach entfernt', /Weg 99/.test(mitte) && /Weg 99/.test(ende) && !ende.includes(K1), { mitte, ende });

  // ================= E: Gerät ohne App-Passwort am selben OneDrive =================
  const E = await ohneTresor(browser, basis, od); await E.evaluate(()=> iniVonOneDriveLaden());
  const e1 = await sendeKey(E);
  pr('E (ohne App-Passwort): sagt, warum der Key fehlt und was zu tun ist', !e1.key && /App-Passwort/.test(e1.f) && /Jetzt umstellen/.test(e1.f), e1);
  await E.evaluate((k)=> iniAenderungenSchreiben({ BRIEF_APIKEY: k }, (iniCacheLaden() || {}).werte), K3);
  await A.evaluate(()=> iniVonOneDriveLaden()); await sync(A); await sync(B);
  pr('E trägt einen neuen Key ein: A und B übernehmen ihn, danach steht er nicht mehr lesbar da', (await key(A)) === K3 && (await key(B)) === K3 && od.klartext(K3).length === 0, { a: await key(A), b: await key(B), da: od.klartext(K3) });

  // ================= Key löschen =================
  await B.evaluate(()=> iniAenderungenSchreiben({ BRIEF_APIKEY: '' }, (iniCacheLaden() || {}).werte)); await sync(B); await sync(A);
  pr('Key gelöscht: gilt auf beiden Geräten', (await key(A)) === '' && (await key(B)) === '', [await key(A), await key(B)]);
  pr('keine Skriptfehler', [...A.fehler, ...B.fehler, ...E.fehler].length === 0, [...A.fehler, ...B.fehler, ...E.fehler].slice(0, 4));
  for(const x of [A, B, E]) await x.context().close();
};
