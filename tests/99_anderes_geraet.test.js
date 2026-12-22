// Neues Gerät über „Ich nutze die App schon auf einem anderen Gerät“ (Meldung 22.12.2026: ging nach der Microsoft-Anmeldung nicht weiter)
const { geraet, oeffnen, PASSWORT } = require('./hilfe');
const { nachbau } = require('./graph_nachbau');
const INI = ['ARZTNAME=Max Muster', 'ARZTADRESSE1=Weg 1', 'ARZTADRESSE2=77652 Offenburg', 'ARZTEMAIL=m@example.org', 'ARZTIBAN=DE89370400440532013000', 'ARZTBANKNAME=Bank',
  'BRIEF_ZUGANGSCODE=a01-aaaa-bbbb', 'EINRICHTUNG_FERTIG=01.12.2026', ''].join('\r\n');
const K = 'ROOT/KVBW Onedrive/';
const text = (p)=> p.textContent('#tresorSeite');
module.exports = async ({ browser, basis, pr })=>{
  const neu = async (od, vorher)=>{
    const D = await geraet(browser, basis, { echt: true }); await od.verbinden(D, basis, false); if(vorher) await D.addInitScript(vorher);
    await D.goto(basis + 'Rechnungserfassung_Mobil.html'); await D.waitForSelector('#tsAnderesGeraet', { timeout: 30000 }); await D.click('#tsAnderesGeraet'); return D;
  };
  const inDieApp = async (D, was)=>{
    await D.waitForSelector('#einrAlphaHaken, #tsPkSpaeter', { timeout: 40000 }); if(await D.$('#tsPkSpaeter')) await D.click('#tsPkSpaeter');
    await D.waitForSelector('#einrAlphaHaken', { timeout: 40000 });
    pr(was + ': Seite „Gerät verbunden“ statt Ersteinrichtung', /Gerät verbunden/.test(await D.textContent('#app')) && !/Willkommen/.test(await D.textContent('#app')));
    await D.check('#einrAlphaHaken'); await D.click('[data-einr="anmelden"]');
    await D.waitForFunction(()=> !LS.get('einrichtung_schritt', null) && aktuelleAnsichtIstHauptbildschirm, null, { timeout: 40000 });
    const z = await D.evaluate(()=> ({ name: iniCacheLaden().werte.ARZTNAME, code: LS.get('app_code_ok', false), tor: !!document.getElementById('appCodeTor'), dazu: LS.get('geraet_dazu', false) }));
    pr(was + ': direkt auf der Startseite, Daten und Freischaltung aus dem OneDrive', z.name === 'Max Muster' && z.code === true && !z.tor && !z.dazu, z);
  };

  // 1: Daten da, anderes Gerät ohne App-Passwort (vorher Sackgasse „Kein Passwortschutz gefunden“)
  const od = nachbau(); od.setzen(K + 'einstellungen.ini', INI);
  let D = await neu(od); await D.waitForSelector('#tsPw1', { timeout: 30000 });
  pr('Ohne Schlüsseldatei: eigenes Passwort festlegen, mit Hinweis zum anderen Gerät', /Deine Daten sind da/.test(await text(D)) && /umstellst/.test(await text(D)));
  await D.fill('#tsPw1', PASSWORT); await D.fill('#tsPw2', PASSWORT); await D.click('#tsWeiter'); await D.waitForSelector('#tsCode', { timeout: 90000 });
  await D.fill('#tsLetzter', (await D.textContent('#tsCode')).trim().split('-').pop()); await D.click('#tsFertig');
  await inDieApp(D, 'Neues Passwort');
  await D.evaluate(async ()=>{ await faelleAbgleichen(true); await Speicher.warten(); });
  pr('Neues Passwort: Schlüsseldatei für weitere Geräte liegt im OneDrive', od.dateien.has(K + 'tresor_schluessel.json'));
  pr('keine Skriptfehler (1)', !D.fehler.length, D.fehler.slice(0, 3)); await D.context().close();

  // 2: drittes Gerät mit dem Passwort des zweiten; Merker im Fenster verloren (Rückkehr in einem anderen Fenster)
  D = await neu(od, ()=>{ if(/[?&]code=/.test(location.search)) sessionStorage.clear(); });
  await D.waitForSelector('#tsPw', { timeout: 30000 }); pr('Rückkehr in einem anderen Fenster: Anmeldung geht weiter', true);
  pr('Merker der Anmeldung ist verbraucht', await D.evaluate(()=> !localStorage.getItem('ts_weiteres_pkce') && !sessionStorage.getItem('ts_weiteres_pkce')));
  await D.fill('#tsPw', PASSWORT); await D.click('#tsWeiter'); await inDieApp(D, 'Passwort des anderen Geräts');
  pr('keine Skriptfehler (2)', !D.fehler.length, D.fehler.slice(0, 3)); await D.context().close();

  // 3: Merker ganz verloren -> klare Meldung statt stiller Startseite
  D = await neu(od, ()=>{ if(/[?&]code=/.test(location.search)){ sessionStorage.clear(); localStorage.removeItem('ts_weiteres_pkce'); } });
  await D.waitForSelector('#tsOk', { timeout: 30000 }); pr('Merker fehlt: verständliche Meldung', /noch einmal versuchen/.test(await text(D)) && !/code=/.test(D.url())); await D.context().close();

  // 4: verschlüsselte Fälle ohne Schlüsseldatei -> kein zweiter Schlüssel
  od.dateien.delete(K + 'tresor_schluessel.json');
  D = await neu(od); await D.waitForSelector('#tsOk', { timeout: 30000 }); pr('Schlüsseldatei fehlt, Fälle verschlüsselt: kein neues Passwort möglich', /Schlüsseldatei fehlt/.test(await text(D)) && !(await D.$('#tsPw1'))); await D.context().close();

  // 5: falsches Microsoft-Konto
  D = await neu(nachbau()); await D.waitForSelector('#tsNochmal', { timeout: 30000 }); pr('Kein App-Ordner: Hinweis auf anderes Microsoft-Konto', /anderes Microsoft-Konto/.test(await text(D))); await D.context().close();
};
