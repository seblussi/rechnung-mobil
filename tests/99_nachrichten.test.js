// Wunsch 24.12.2026: Rückmeldung als Nachricht in der App, Antworten in der Konsole (Reiter Nachrichten; geprüft im Launch-Repo). Echter Server-Kern im Testlauf.
const path = require('path'), crypto = require('crypto');
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
const { erstelleKern } = require(path.join(__dirname, '..', 'azure', 'funktion', 'src', 'kern.js'));
module.exports = async ({ browser, basis, pr })=>{
  const Z = process.env.ZIEL, tab = new Map(), herkunft = new URL(basis).origin; let zeit = Date.now(), aus = false; const push = [];
  const speicher = { async anlegen(e){ const k = e.partitionKey + '|' + e.rowKey; if(tab.has(k)) return false; tab.set(k, { ...e }); return true; }, async partition(pk){ return [...tab.values()].filter((e)=> e.partitionKey === pk).map((e)=> ({ ...e })); }, async alle(){ return [...tab.values()].map((e)=> ({ ...e })); },
    async ersetzen(e){ tab.set(e.partitionKey + '|' + e.rowKey, { ...e }); }, async loeschen(p, r){ tab.delete(p + '|' + r); }, async setzen(e){ tab.set(e.partitionKey + '|' + e.rowKey, { ...e }); } };
  const env = { ERLAUBTE_HERKUNFT: herkunft, ZUGANGSCODES: 'abc,def', LXP_BENUTZER: 'b', LXP_APIKEY: 'k', STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'w', KONTO_SPEICHER: 'mock', PREIS_BRIEF_CENT: '150', PREIS_SEITE_CENT: '10', AUFLADE_BETRAEGE: '1000', STATISTIK_SCHLUESSEL: 'stat-1' };
  const kern = erstelleKern({ testgeldBriefe: true, env, speicher, jetzt: ()=> zeit, schlafen: ()=> Promise.resolve(), fetch: async (u)=>{ if(/push|fcm\.google/.test(String(u))) push.push(u); return { ok: true, status: 200, headers: new Map(), text: async ()=> '{}', json: async ()=> ({}) }; } });
  const H = new Map([['origin', herkunft], ['x-forwarded-for', '9.9.9.9']]), ruf = async (aktion, o)=>{ const r = await kern.konto({ method: 'POST', headers: H, params: { aktion }, text: async ()=> JSON.stringify(o) }, { log: ()=>{} }); return Object.assign({ status: r.status }, JSON.parse(r.body)); };
  const leiten = (p)=> p.route(/\/konto\/|azurewebsites\.net\/api\/v3\//, async (route)=>{ if(aus) return route.abort(); const rq = route.request(), m = /\/(v3|konto)\/(.*)$/.exec(new URL(rq.url()).pathname);
    const r = await (m[1] === 'v3' ? kern.lxp : kern.konto)({ method: rq.method(), headers: new Map(Object.entries(rq.headers())), params: m[1] === 'v3' ? { pfad: m[2] } : { aktion: m[2] }, text: async ()=> rq.postData() || '' }, { log: ()=>{} }); await route.fulfill({ status: r.status, headers: Object.assign({}, r.headers), body: typeof r.body === 'string' ? r.body : JSON.stringify(r.body || '') }); });
  // ---- Server ----
  const A = crypto.randomBytes(32).toString('hex'), B = crypto.randomBytes(32).toString('hex'), n = (token, nachricht, z)=> ruf('nachricht', { _zugang: z || 'abc', token, nachricht }), k = (o)=> ruf('nachrichten', Object.assign({ schluessel: 'stat-1' }, o || {}));
  const s1 = await n(A, { schritt: 'senden', art: 'Idee', text: 'Hallo\u202e <b>x</b>', info: 'v1' }); zeit += 1000; const l1 = await k();
  pr('Server: Nachricht kommt an, Steuerzeichen raus', s1.ok && s1.liste.length === 1 && l1.liste.length === 1 && l1.liste[0].neu === 1 && l1.liste[0].nachrichten[0].text === 'Hallo  <b>x</b>' && l1.liste[0].nachrichten[0].info === 'v1', l1.liste);
  const kA = l1.liste[0].kennung; zeit += 1000; const an = await k({ schritt: 'antworten', kennung: kA, text: 'Danke' }); zeit += 1000;
  const z1 = await n(A, { schritt: 'zahl' }), les = await n(A, { schritt: 'lesen' }), z2 = await n(A, { schritt: 'zahl' });
  pr('Antwort: beim Nutzer als neu gezählt, nach dem Lesen nicht mehr; Konsole sieht „gelesen“', an.liste[0].neu === 0 && !an.liste[0].gesehen && z1.neu === 1 && les.liste[1].von === 'team' && z2.neu === 0 && (await k()).liste[0].gesehen);
  pr('Jede Antwort steht im Sicherheitsprotokoll', [...tab.values()].some((e)=> e.partitionKey === 'alarm' && /Antwort an Konto/.test(e.grund)));
  const fremd = await n(B, { schritt: 'lesen' }, 'def'); pr('Ein anderes Konto sieht nichts davon', fremd.ok && fremd.liste.length === 0);
  pr('Ohne Statistik-Schlüssel kein Zugriff auf alle Nachrichten', (await ruf('nachrichten', { schluessel: 'falsch' })).status === 403 && (await ruf('nachrichten', { _zugang: 'abc', token: A })).status === 403);
  let zu = null; for(let i = 0; i < 25 && !zu; i++){ zeit += 10; const r = await n(B, { schritt: 'senden', text: 'Test ' + i }, 'def'); if(!r.ok) zu = i; } pr('Höchstens 20 Nachrichten am Tag je Konto', zu === 20, zu);
  const md = await ruf('meine-daten', { _zugang: 'abc', token: A }); pr('„Meine Daten“ enthält den Verlauf', md.daten['Rückmeldungen'].length === 2 && md.daten['Rückmeldungen'][1].von === 'DienstDoc');
  await ruf('meine-daten', { _zugang: 'def', token: B, schritt: 'loeschen' }); pr('Konto löschen nimmt die Nachrichten mit', (await k()).liste.length === 1 && ![...tab.values()].some((e)=> e.partitionKey === 'nachrichtstand' && e.rowKey !== undefined && !e.rowKey.startsWith(kA)));
  // ---- Benachrichtigung ----
  const n0 = await n(A, { schritt: 'push', ruf: true }), rf = (ruf_)=> kern.konto({ method: 'POST', headers: new Map([['x-forwarded-for', '7.7.7.7']]), params: { aktion: 'nachricht-ruf' }, text: async ()=> JSON.stringify({ ruf: ruf_ }) }, { log: ()=>{} }).then((r)=> JSON.parse(r.body));
  const r0 = await rf(n0.ruf); zeit += 1000; await k({ schritt: 'antworten', kennung: kA, text: 'Noch etwas' }); const r1 = await rf(n0.ruf); zeit += 1000; await n(A, { schritt: 'lesen' }); const r2 = await rf(n0.ruf);
  pr('Rufzeichen der Android-App: nur „neu: ja/nein“, nie Inhalt oder Konto', n0.ruf.length === 32 && r0.neu === false && r1.neu === true && r2.neu === false && Object.keys(r1).join() === 'ok,neu', { r0, r1, r2 });
  pr('Das Rufzeichen steht nur als Prüfsumme auf dem Server; ein falsches bekommt „ende“', ![...tab.values()].some((e)=> JSON.stringify(e).includes(n0.ruf)) && (await rf('x'.repeat(32))).ende === true);
  { const ec = crypto.createECDH('prime256v1'); ec.generateKeys(); const abo = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: ec.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
    const o = await n(A, { schritt: 'push', abo }), schlecht = await n(A, { schritt: 'push', abo: Object.assign({}, abo, { endpoint: 'https://boese.example/x' }) }), vorher = push.length; zeit += 1000; await k({ schritt: 'antworten', kennung: kA, text: 'Geheim' });
    pr('Web Push bei einer Antwort, nur an echte Push-Dienste', o.ok && o.oeffentlich.length === 87 && !schlecht.ok && push.length === vorher + 1, push.slice(vorher)); await n(A, { schritt: 'push', weg: { endpoint: abo.endpoint } }); await n(A, { schritt: 'push', weg: { ruf: n0.ruf } }); await n(A, { schritt: 'lesen' });
    pr('Ausschalten löscht beides', ![...tab.values()].some((e)=> ['nutzerpush', 'nachrichtruf'].includes(e.partitionKey))); }
  // ---- App ----
  const p = await geraet(browser, basis, { demo: true }); await leiten(p); await p.setViewportSize({ width: 360, height: 712 }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1000);
  const knopf = (q, t)=> q.evaluate((t)=> [...document.querySelectorAll('.beta-overlay.aktiv button')].find((b)=> b.textContent.trim() === t).click(), t), bild = async (q, x)=>{ if(Z) await q.screenshot({ path: Z + '/nachricht_' + x + '.png' }); };
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); window.__demoKontoTest = true; meldePush.geht = ()=> true; const o = lxpMitZugang; lxpMitZugang = (k, w)=> Object.assign({}, o(k, w), { _zugang: 'abc' }); lxpBasisUrl = ()=> location.origin; ansichtStart(); });
  await p.waitForTimeout(400); await p.click('#btnMelden'); await p.waitForSelector('#meldeText'); await knopf(p, 'Senden'); await p.waitForTimeout(200);
  pr('App: leerer Text wird nicht gesendet', /kurz schreiben/.test(await p.textContent('#meldeInfo'))); await bild(p, 'neu');
  aus = true; await p.click('[data-melde="Fehler"]'); await p.fill('#meldeText', 'Der Knopf „Fertig“ reagiert erst beim zweiten Tippen.'); await knopf(p, 'Senden'); await p.waitForSelector('#meldeErsatz:not([hidden])'); await bild(p, 'fehler');
  pr('Ohne Netz: Text bleibt stehen, E-Mail als Ersatz', /Nicht gesendet/.test(await p.textContent('#meldeInfo')) && /zweiten Tippen/.test(await p.inputValue('#meldeText')) && await p.isVisible('#meldeMail'));
  aus = false; zeit += 60000; await knopf(p, 'Senden'); await p.waitForFunction(()=> /nicht eingerichtet/.test(document.getElementById('meldeInfo').textContent));
  pr('Ohne Schlüssel der Konsole geht nichts unverschlüsselt raus', ![...tab.values()].some((e)=> e.partitionKey === 'nachricht' && /zweiten Tippen/.test(e.inhalt)) && /zweiten Tippen/.test(await p.inputValue('#meldeText')));
  // Schlüsselpaar der Konsole (verpackt wird es dort, hier genügt ein Platzhalter)
  const team = await p.evaluate(()=> Krypto.siegelPaar()); await k({ schritt: 'schluessel', o: team.o, s: 'A'.repeat(16) + '.' + 'A'.repeat(40) });
  zeit += 60000; await knopf(p, 'Senden'); await p.waitForSelector('.mc.ich'); await bild(p, 'gesendet');
  const g = await p.evaluate(()=> ({ n: document.querySelectorAll('.mc').length, feld: document.getElementById('meldeText').value, info: document.getElementById('meldeInfo').textContent, breit: document.documentElement.scrollWidth <= innerWidth })); pr('Gesendet: steht im Verlauf, Feld leer', g.n === 1 && !g.feld && /Gesendet/.test(g.info) && g.breit, g);
  const roh = [...tab.values()].filter((e)=> e.partitionKey === 'nachricht').pop(); pr('Auf dem Server steht nur Geheimtext', !/Tippen|360×712|Fehler/.test(roh.inhalt), roh.inhalt.slice(0, 200));
  await knopf(p, 'Schließen');
  // Antwort aus der Konsole (die Konsole selbst prüft das Launch-Repo)
  zeit += 60000; const unt = (await k()).liste.find((x)=> x.neu), kn = unt.kennung, paket = unt.nachrichten.pop();
  const auf = await p.evaluate(async ([s, t])=> JSON.parse((await Krypto.siegelAuf(s, t)).text), [paket.s, team]); pr('Die Konsole kann sie öffnen: Text, Art, Version, Gerät, Bereich', /zweiten Tippen/.test(auf.text) && auf.art === 'Fehler' && /^v\d+ · .+ · Browser · 360×712/.test(auf.info), auf);
  const antw = await k({ schritt: 'antworten', kennung: kn, siegel: await p.evaluate(async ([t, pubs])=> Krypto.siegelFuer({ text: 'Danke! Das ist in der nächsten Version behoben.' }, [t.o].concat(pubs), t), [team, unt.pubs]) }); pr('Verschlüsselte Antwort angenommen', antw.ok, antw);
  // ---- zurück in der App ----
  await p.evaluate(()=>{ meldeGeprueft = 0; return meldeAntwortPruefen(); }); await p.waitForSelector('#btnMelden.neu'); await p.waitForTimeout(300); await bild(p, 'punkt'); await p.click('#btnMelden'); await p.waitForSelector('.mc.team'); await p.waitForTimeout(300); await bild(p, 'antwort');
  pr('App: Punkt an der Sprechblase, Antwort im Verlauf, danach ist der Punkt weg', /nächsten Version/.test(await p.textContent('.mc.team')) && !(await p.$('#btnMelden.neu')));
  await p.evaluate(()=> document.body.classList.add('dunkel')); await bild(p, 'antwort_dunkel');
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3)); await p.context().close();
};
