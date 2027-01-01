// Wunsch 01.01.2027: Der Server prüft die Offline-Karte jeden Tag von außen und meldet Ausfälle per Push (echter Server-Kern, Karte nachgebaut).
const path = require('path'), crypto = require('crypto');
const { erstelleKern } = require(path.join(__dirname, '..', 'azure', 'funktion', 'src', 'kern.js'));
module.exports = async ({ pr })=>{
  const tab = new Map(), pushe = [], T0 = Date.parse('2027-01-10T03:30:00Z'); let jetzt = T0, lage = {};
  const sp = { async anlegen(e){ const k = e.partitionKey + '|' + e.rowKey; if(tab.has(k)) return false; tab.set(k, { ...e }); return true; }, async ersetzen(e){ tab.set(e.partitionKey + '|' + e.rowKey, { ...e }); },
    async partition(pk){ return [...tab.values()].filter((e)=> e.partitionKey === pk).map((e)=> ({ ...e })); }, async alle(){ return [...tab.values()].map((e)=> ({ ...e })); }, async aendern(e){ Object.assign(tab.get(e.partitionKey + '|' + e.rowKey), e); }, async loeschen(pk, rk){ tab.delete(pk + '|' + rk); } };
  const TEIL = 1000, karte = ()=> Object.assign({ format: 'pmtiles-v3', stand: '2027-01-03', groesse: 2300, teilGroesse: TEIL, teile: ['teil.000', 'teil.001', 'teil.002'] }, lage.v || {});
  const netz = async (u, o)=>{ u = String(u);
    if(u.startsWith('https://fcm.googleapis.com/')){ pushe.push(1); return new Response('', { status: 201 }); }
    if(u.includes('/karten-bw/')){ if(lage.weg) throw new Error('weg'); if(u.includes('verzeichnis.json')) return new Response(lage.html ? '<html>' : JSON.stringify(karte()), { status: lage.status || 200 });
      const m = /bytes=(\d+)-(\d+)/.exec(o.headers.Range || ''), letzter = u.endsWith('.002'), gr = letzter ? (lage.kurz ? 200 : 300) : TEIL; if(!m || lage.ohneTeile) return new Response('PMTiles', { status: 200 });
      return new Response(letzter ? 'x' : lage.muell ? '<!DOCT' : 'PMTiles', { status: 206, headers: { 'content-range': 'bytes ' + m[1] + '-' + m[2] + '/' + gr } }); }
    return new Response('{"status":200,"data":{"balance":80}}', { status: 200, headers: { 'content-type': 'application/json' } }); };
  const env = { ERLAUBTE_HERKUNFT: 'https://a.test', ZUGANGSCODES: 'abc', LXP_BENUTZER: 'b', LXP_APIKEY: 'k', STRIPE_GEHEIM: 'sk_test_x', STRIPE_WEBHOOK_GEHEIM: 'w', KONTO_SPEICHER: 'mock', PREIS_BRIEF_CENT: '150', PREIS_SEITE_CENT: '10', STATISTIK_SCHLUESSEL: 'stat' };
  const kern = erstelleKern({ env, speicher: sp, jetzt: ()=> jetzt, schlafen: async ()=>{}, fetch: netz });
  const ec = crypto.createECDH('prime256v1'); ec.generateKeys(); tab.set('push|x', { partitionKey: 'push', rowKey: 'x', ref: JSON.stringify({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: ec.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') } }) });
  const lauf = async (tage, l)=>{ jetzt = T0 + tage * 864e5; lage = l || {}; const n = pushe.length; await kern.karteWaechter(()=>{}); return { push: pushe.length - n, x: JSON.parse(tab.get('karte|bw').inhalt) }; };
  let r = await lauf(0); pr('Karte in Ordnung: kein Alarm, Stand gemerkt', !r.push && !r.x.problem && r.x.stand === '2027-01-03', r);
  r = await lauf(1, { weg: true }); pr('Kurze Störung: in der Konsole sichtbar, noch kein Push', !r.push && r.x.art === 'weg', r);
  r = await lauf(2, { weg: true }); pr('Am zweiten Tag nicht erreichbar: Push', r.push === 1, r);
  r = await lauf(3, { weg: true }); pr('Nicht jeden Tag dieselbe Meldung', !r.push, r);
  r = await lauf(9, { weg: true }); pr('Nach einer Woche noch einmal', r.push === 1, r);
  r = await lauf(10); pr('Entwarnung, sobald es wieder geht', r.push === 1 && !r.x.problem && !r.x.gemeldet, r);
  r = await lauf(11); pr('Entwarnung nur einmal', !r.push, r);
  r = await lauf(33, {}); pr('40 Tage alt ist noch in Ordnung', !r.x.art && !r.push, r);
  r = await lauf(34, {}); pr('Ab 41 Tagen: Bau ausgefallen, sofort Push', r.push === 1 && r.x.art === 'alt' && /41 Tagen/.test(r.x.problem), r);
  r = await lauf(35, { v: { stand: '2027-02-12' } }); pr('Neue Karte da: Entwarnung', r.push === 1 && !r.x.art, r);
  for(const [name, l] of [['Inhalt ist keine Karte', { muell: true }], ['Letzter Teil zu kurz', { kurz: true }], ['Größe passt nicht zu den Teilen', { v: { groesse: 900 } }], ['Fremde Pfade im Verzeichnis', { v: { teile: ['../x.000', 'teil.001', 'teil.002'] } }]]){
    r = await lauf(35, Object.assign({ v: {} }, l, { v: Object.assign({ stand: '2027-02-12' }, l.v || {}) })); pr(name + ': sofort gemeldet', r.push === 1 && r.x.art === 'kaputt', r); await lauf(35, { v: { stand: '2027-02-12' } }); }
  r = await lauf(36, { ohneTeile: true, v: { stand: '2027-02-12' } }); pr('Keine Teilabrufe möglich: erkannt', r.x.art === 'weg', r);
  r = await lauf(37, { html: true }); pr('Unlesbare Antwort bringt den Lauf nicht zum Absturz', !!r.x.problem, r);
  const st = JSON.parse((await kern.konto({ method: 'POST', headers: new Map([['origin', 'https://a.test'], ['x-forwarded-for', '1.2.3.4']]), params: { aktion: 'statistik' }, text: async ()=> JSON.stringify({ schluessel: 'stat' }) }, { log: ()=>{} })).body);
  pr('Konsole bekommt das Ergebnis', Array.isArray(st.karten) && /Offline-Karte/.test(st.karten[0].name) && !!st.karten[0].geprueft, st.karten || st);
};
