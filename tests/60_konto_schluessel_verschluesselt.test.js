// Kontoschlüssel des Guthabens mit App-Passwort (Wunsch 01.01.2027): nicht mehr lesbar in der einstellungen.ini, sondern verschlüsselt in der
// Abgleichsdatei. Wichtig: Es darf kein Konto verloren gehen und kein zweites entstehen, nur weil ein Gerät den Schlüssel noch nicht kennt.
//  A: Gerät mit App-Passwort und Guthaben   B: zweites Gerät   C: Gerät, auf dem der Abgleich gestört ist   E: Gerät ohne App-Passwort   N: ganz ohne
const { geraet, oeffnen, PASSWORT } = require('./hilfe');
const { nachbau } = require('./graph_nachbau');
const { altAnlegen } = require('./altspeicher');
const INI = 'ROOT/KVBW Onedrive/einstellungen.ini', RS = 'ROOT/KVBW Onedrive/rechnungserfassung_abgleich.rsync';
const KA = 'A'.repeat(43), KB = 'B'.repeat(43), KX = 'X'.repeat(43), K1 = 'KEY-LXP-1111';
const zeilen = (konto, key)=> ['ARZTNAME=Erika Müller', 'ARZTADRESSE1=Weg 1', 'ARZTADRESSE2=77652 Offenburg', 'BRIEF_BENUTZER=kollegin', 'BRIEF_APIKEY=' + key, 'KONTO_SCHLUESSEL=' + konto, 'BRIEF_ZUGANGSCODE=abc'];
const buf = (l)=> Buffer.from(l.join('\r\n') + '\r\n', 'latin1');
const laeuft = (p)=> p.waitForFunction(()=> typeof ansichtStart === 'function' && typeof msGraphStatus !== 'undefined' && msGraphStatus === 'angemeldet', null, { timeout: 40000 });
const sync = (p)=> p.evaluate(async ()=>{ await Speicher.warten(); await faelleAbgleichen(true); await Speicher.warten(); });
const lokal = (p)=> p.evaluate(()=> LS.get('konto_schluessel', ''));
const gemeinsam = (p)=> p.evaluate(()=> kontoSchluesselIni());
// nachgebaute Weiterleitung: merkt sich, welche Konten angefragt werden
const server = async (p, guthaben, log)=> p.context().route(/azurewebsites\.net\/api\/konto\//, (r)=>{
  const h = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }; if(r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
  const b = JSON.parse(r.request().postData() || '{}'); if(b.token) log.push(b.token); const g = guthaben[b.token] || 0;
  return r.fulfill({ status: 200, headers: h, contentType: 'application/json', body: JSON.stringify({ guthaben: g, buchungen: g ? [{ art: 'aufladung', betrag: g, zeit: '2026-12-01' }] : [], kennung: String(b.token).slice(0, 4) }) });
});
// Schlüssel-Teil der verschlüsselten Datei (nur mit dem Tresorschlüssel lesbar); die Bestatter-Liste schreibt unabhängig davon
const geheimTeil = (p)=> p.evaluate(async ()=> JSON.stringify((await syncDateiLesen(await msGraphTokenHolen())).daten.saetze.geheim));
const ruhig = async (...g)=>{ const a = await geheimTeil(g[0]), l = []; for(const p of [...g, ...g]){ await sync(p); l.push(await geheimTeil(p)); } return l.every((x)=> x === a); };
const stand = (p)=> p.evaluate(async ()=>{ try{ return (await kontoAnfrage('stand')).guthaben; }catch(e){ return 'Fehler: ' + e.message; } });
const abgleich = (p)=> p.evaluate(async ()=> kontoGeraeteAbgleich(await kontoAnfrage('stand')));
const zweitesGeraet = async (browser, basis, od, guthaben, log, vorher)=>{
  const p = await geraet(browser, basis, { echt: true }); await od.verbinden(p, basis, false); await server(p, guthaben, log); if(vorher) await vorher(p);
  await p.goto(basis + 'Rechnungserfassung_Mobil.html'); await p.waitForSelector('#tsAnderesGeraet', { timeout: 30000 }); await p.click('#tsAnderesGeraet');
  await p.waitForSelector('#tsPw', { timeout: 30000 }); await p.fill('#tsPw', PASSWORT); await p.click('#tsWeiter'); await p.waitForTimeout(800); if(await p.$('#tsPkSpaeter')) await p.click('#tsPkSpaeter');
  await laeuft(p); return p;
};
const ohneTresor = async (browser, basis, od, guthaben, log, kv)=>{
  const p = await geraet(browser, basis, { echt: true }); await od.verbinden(p, basis, false); await server(p, guthaben, log);
  await altAnlegen(p, basis, Object.assign({ faelle_ls: '[]', einrichtung_gesehen: 'true', alpha_zustimmung: JSON.stringify({ version: 'x' }), app_sperre_abgelehnt: 'true' }, kv || {}));
  await p.evaluate(()=> localStorage.removeItem('app_sperre'));
  await p.goto(basis + 'Rechnungserfassung_Mobil.html'); await p.waitForFunction(()=> typeof ansichtStart === 'function', null, { timeout: 40000 });
  await p.evaluate(()=>{ msGraphStatus = 'angemeldet'; window.msGraphTokenHolen = async ()=> 'AT Files.ReadWrite'; });
  return p;
};
const klick = async (p, text)=>{ await p.waitForSelector('.beta-overlay.aktiv', { timeout: 15000 }); await p.waitForTimeout(250); await p.evaluate((t)=> [...document.querySelectorAll('.beta-overlay.aktiv .beta-overlay-knoepfe button')].find((b)=> b.textContent.includes(t)).click(), text); };

module.exports = async ({ browser, basis, pr })=>{
  const guthaben = { [KA]: 2340 };
  // ================= N: ganz ohne App-Passwort wie bisher =================
  const od0 = nachbau(), logN = []; od0.setzen(INI, buf(zeilen(KA, K1)));
  const N = await ohneTresor(browser, basis, od0, guthaben, logN); await N.evaluate(()=> iniVonOneDriveLaden());
  const gN = await stand(N); await sync(N);
  pr('ohne App-Passwort: Konto kommt wie bisher aus der ini, Datei unverändert', gN === 2340 && (await lokal(N)) === KA && od0.dateien.get(INI).bytes.equals(buf(zeilen(KA, K1))), { gN });
  await N.context().close();

  // ================= A: Umstellung, beide Schlüssel zusammen =================
  const od = nachbau(), logA = [], logB = [], logC = [], logE = []; od.setzen(INI, buf(zeilen(KA, K1)));
  const A = await geraet(browser, basis, { echt: true }); await od.verbinden(A, basis, true); await server(A, guthaben, logA);
  await oeffnen(A, basis, { einrichten: true }); await laeuft(A); await A.evaluate((k)=> LS.set('konto_schluessel', k), KA); await sync(A);
  const danach = od.dateien.get(INI).bytes.toString('latin1');
  pr('A: Kontoschlüssel und LXP-Key aus der ini entfernt, Rest unverändert', danach === buf(zeilen('', '')).toString('latin1') + 'BRIEF_APIKEY_ORT=verschluesselt\r\nKONTO_SCHLUESSEL_ORT=verschluesselt\r\n', danach);
  pr('A: Kontoschlüssel nirgends im OneDrive lesbar', !od.klartext(KA).length, od.klartext(KA));
  pr('A: Konto und Guthaben unverändert', (await stand(A)) === 2340 && (await lokal(A)) === KA && (await gemeinsam(A)) === KA);
  pr('A: Eintrag im Sicherheitsprotokoll', await A.evaluate(async ()=> (await Tresor.protokollLesen()).some((e)=> /Kontoschlüssel des Guthabens aus der einstellungen\.ini entfernt|und Kontoschlüssel des Guthabens aus/.test(e.text))));

  // ================= C: Abgleich gestört -> kein zweites Konto =================
  let kaputt = true;
  const C = await zweitesGeraet(browser, basis, od, guthaben, logC, async (p)=> p.context().route(/rechnungserfassung_abgleich\.rsync/, (r)=> kaputt ? r.fulfill({ status: 503, body: '' }) : r.fallback()));
  await C.evaluate(()=> iniVonOneDriveLaden()); const c1 = await stand(C);
  pr('C (Abgleich gestört): legt kein zweites Konto an, sagt warum', /noch nicht angekommen/.test(String(c1)) && !logC.length && !(await lokal(C)), { c1, logC });
  await C.evaluate(()=> kontoSchluesselZeigen()); await C.waitForSelector('.beta-overlay.aktiv', { timeout: 10000 });
  pr('C: „Schlüssel zeigen“ erklärt es ebenfalls, statt einen neuen zu erzeugen', /noch nicht angekommen/.test(await C.textContent('.beta-overlay.aktiv')) && !(await lokal(C)));
  kaputt = false; const c2 = await stand(C);
  pr('C: sobald der Abgleich geht, ist das richtige Konto da', c2 === 2340 && (await lokal(C)) === KA && logC.every((t)=> t === KA), { c2, logC });
  await C.context().close();

  // ================= B: neues Gerät =================
  const B = await zweitesGeraet(browser, basis, od, guthaben, logB);
  const b1 = await stand(B);
  pr('B: erste Anfrage geht gleich an das gemeinsame Konto, kein neues Konto', b1 === 2340 && logB.length > 0 && logB.every((t)=> t === KA), { b1, logB });
  // nach dem Einpendeln: keine weiteren Schreibzugriffe (kein Hin und Her zwischen den Geräten)
  await sync(A); await sync(B);
  pr('Schlüssel im Abgleich bleiben stehen: kein Hin und Her zwischen den Geräten', await ruhig(A, B));

  // ================= zwei Konten: fragen, nichts verlieren =================
  await B.evaluate(()=>{ kontoSchluesselEingeben(null); }); await B.waitForSelector('#ktSchluesselEin'); await B.waitForTimeout(250); await B.fill('#ktSchluesselEin', KB); await klick(B, 'Übernehmen'); await B.waitForTimeout(1500); await sync(B);
  pr('B: von Hand eingegebener Schlüssel gilt und steht nirgends lesbar', (await lokal(B)) === KB && (await gemeinsam(B)) === KB && !od.klartext(KB).length, { l: await lokal(B), g: await gemeinsam(B), k: od.klartext(KB) });
  const frage = abgleich(A); await A.waitForSelector('.beta-overlay.aktiv', { timeout: 15000 });
  pr('A hat Guthaben: fragt, welches Konto gelten soll', /Zwei Konten gefunden/.test(await A.textContent('.beta-overlay.aktiv')) && (await lokal(A)) === KA);
  await klick(A, 'Dieses Konto'); await frage; await sync(A);
  pr('A: eigenes Konto bleibt und gilt wieder gemeinsam', (await lokal(A)) === KA && (await gemeinsam(A)) === KA);
  await abgleich(B);
  pr('B (leeres Konto): übernimmt es, der andere Schlüssel bleibt aufgehoben', (await lokal(B)) === KA && (await B.evaluate(()=> LS.get('konto_schluessel_alt', []))).includes(KB), { l: await lokal(B) });
  await sync(A); await sync(B);
  pr('danach wieder Ruhe', await ruhig(A, B));

  // ================= alte ini zurückgespielt =================
  od.setzen(INI, buf(zeilen(KB, ''))); await A.evaluate(()=> iniVonOneDriveLaden()); await sync(A);
  pr('zurückgespielte alte ini: der frühere Schlüssel setzt sich nicht durch und verschwindet wieder', (await gemeinsam(A)) === KA && (await lokal(A)) === KA && !od.klartext(KB).length, { g: await gemeinsam(A), k: od.klartext(KB) });

  // ================= E: Gerät ohne App-Passwort =================
  const E = await ohneTresor(browser, basis, od, guthaben, logE); await E.evaluate(()=> iniVonOneDriveLaden()); const e1 = await stand(E);
  pr('E (ohne App-Passwort): legt kein zweites Konto an und sagt, was zu tun ist', /App-Passwort/.test(String(e1)) && /Jetzt umstellen/.test(String(e1)) && !logE.length, { e1, logE });
  await E.evaluate((k)=> LS.set('konto_schluessel', k), KA); const vor = od.dateien.get(INI).eTag; const e2 = await stand(E); await abgleich(E);
  pr('E mit schon bekanntem Konto: geht weiter, schreibt den Schlüssel aber nicht wieder lesbar in die ini', e2 === 2340 && od.dateien.get(INI).eTag === vor && !od.klartext(KA).length, { e2, k: od.klartext(KA) });
  await E.context().close();

  // ================= zwei Geräte legen ohne Verbindung je ein Konto an =================
  const od2 = nachbau(), l1 = [], l2 = []; od2.setzen(INI, buf(zeilen('', '').filter((z)=> !/^KONTO_/.test(z))));
  const P = await geraet(browser, basis, { echt: true }); await od2.verbinden(P, basis, true); await server(P, guthaben, l1);
  await oeffnen(P, basis, { einrichten: true }); await laeuft(P); await sync(P); await stand(P); await P.waitForTimeout(1200); await sync(P);
  const pk = await lokal(P);
  pr('erstes Konto auf einem Gerät mit App-Passwort: steht nie lesbar im OneDrive, nur der Vermerk', /^[\w-]{43}$/.test(pk) && !od2.klartext(pk).length && /KONTO_SCHLUESSEL_ORT=verschluesselt/.test(od2.dateien.get(INI).bytes.toString('latin1')), od2.klartext(pk));
  const Q = await zweitesGeraet(browser, basis, od2, guthaben, l2); await Q.evaluate((k)=>{ LS.set('konto_schluessel', k); LS.set('konto_geheim', null); return kontoSchluesselInIni(k); }, KX);
  await sync(Q); await abgleich(Q); await sync(P); await abgleich(P); await sync(Q); await sync(P);
  pr('zwei leere Konten: beide Geräte einigen sich auf eines', (await lokal(P)) === (await lokal(Q)) && (await gemeinsam(P)) === (await gemeinsam(Q)) && (await lokal(P)) === (await gemeinsam(P)), [await lokal(P), await lokal(Q), await gemeinsam(P), await gemeinsam(Q)]);
  pr('und dabei bleibt es', await ruhig(P, Q));
  const alle = [...A.fehler, ...B.fehler, ...P.fehler, ...Q.fehler];
  pr('keine Skriptfehler', !alle.length, alle.slice(0, 4));
  for(const x of [A, B, P, Q]) await x.context().close();
};
