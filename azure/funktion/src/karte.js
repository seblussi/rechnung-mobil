// Karten ueber den eigenen Server (Wunsch 01.01.2027): Kartenbilder, Offline-Karte und Defibrillatoren holt die App nicht mehr direkt bei
// OpenFreeMap, OpenStreetMap, GitHub und Overpass, sondern hier. Diese Dienste sehen nur noch den Server, nie IP-Adresse oder Geraet.
//   GET  /api/karte/ofm/...    OpenFreeMap (Stil, Kacheln, Schriften, Symbole)
//   GET  /api/karte/osm/z/x/y.png   Bildkacheln von OpenStreetMap (Ersatz)
//   GET  /api/karte/bw/...     eigene Offline-Karte (Teilabrufe): ganz Deutschland aus dem Speicher des Servers, solange sie fehlt die BaWue-Karte
// Kartenbilder: zuerst OpenFreeMap (woechentlich frisch). Faellt es aus, kommen sie von allein aus der eigenen Deutschlandkarte im Speicher (Azure
// Frankfurt), nach einem Fehler eine Minute lang ohne neuen Versuch. Die Offline-Karte kommt immer aus dem eigenen Speicher (Entscheidung 01.01.2027).
//   POST /api/karte/aed        { box: [s, w, n, e], sek }  Defibrillatoren im Ausschnitt; im Koerper, damit der Standort in keiner Adresse steht
// Ohne Zugangscode: Der AED-Knopf muss auch ohne gueltigen Code gehen. Kein Protokoll; Abrufe stehen nur kurz im Arbeitsspeicher, dauerhaft
// gespeichert wird allein der oeffentliche AED-Bestand. Schutz vor Missbrauch: nur Aufrufe der App (Origin), feste Pfade, nur Mitteleuropa, Grenze je Absender und je Tag.
'use strict';
const zlib = require('zlib'), crypto = require('crypto');
const KENNUNG = 'DienstDoc/1.0 (+https://dienstdoc.de; support@dienstdoc.de)';
const OFM = 'https://tiles.openfreemap.org/', BW = 'https://seblussi.github.io/karten-bw/bw/';
const OVERPASS = ['https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter'];
const AUSGABE = 'https://github.com/seblussi/karten-bw/releases/latest/download/';
const STUNDE = 3600e3, TAG = 24 * STUNDE, MB = 1048576;
const GRENZE_MIN = 2500, GRENZE_TAG = 10 * 1024 * MB, MEM_MAX = 96 * MB, TEIL_MAX = 9 * MB, AED_MIN = 40;
const GEBIET = { w: 3.5, e: 18, s: 44.5, n: 56.5 };   // Deutschland mit viel Rand

function kachelOk(z, x, y, zMax) {
  z = +z; x = +x; y = +y; const n = Math.pow(2, z);
  if (!(z >= 0 && z <= zMax && x >= 0 && y >= 0 && x < n && y < n)) return false;
  if (z < 7) return true;
  const lon = (a) => a / n * 360 - 180, lat = (b) => Math.atan(Math.sinh(Math.PI * (1 - 2 * b / n))) * 180 / Math.PI;
  return lon(x + 1) > GEBIET.w && lon(x) < GEBIET.e && lat(y) > GEBIET.s && lat(y + 1) < GEBIET.n;
}
// Pfad der App -> fremde Adresse, Inhaltsart, Haltbarkeit; null = nicht erlaubt
function zielFuer(pfad) {
  let m;
  if (/^ofm\/styles\/(liberty|bright|dark|positron)$/.test(pfad) || pfad === 'ofm/planet') return { url: OFM + pfad.slice(4), art: 'application/json', halt: 6 * STUNDE, was: 'stil', frist: 6000 };
  if ((m = /^ofm\/planet\/[\w-]{1,40}\/(\d{1,2})\/(\d{1,6})\/(\d{1,6})\.pbf$/.exec(pfad))) return kachelOk(m[1], m[2], m[3], 14) ? { kachel: [+m[1], +m[2], +m[3]], art: 'application/x-protobuf', halt: 7 * TAG, was: 'kachel' } : 'leer';
  if ((m = /^ofm\/natural_earth\/ne2sr\/(\d)\/(\d{1,3})\/(\d{1,3})\.png$/.exec(pfad))) return kachelOk(m[1], m[2], m[3], 6) ? { url: OFM + pfad.slice(4), art: 'image/png', halt: 30 * TAG, was: 'stil' } : 'leer';
  if (/^ofm\/fonts\/[A-Za-z ,]{1,80}\/\d{1,5}-\d{1,5}\.pbf$/.test(pfad)) return { url: OFM + pfad.slice(4).split('/').map(encodeURIComponent).join('/'), art: 'application/x-protobuf', halt: 30 * TAG, was: 'stil' };
  if ((m = /^ofm\/sprites\/[\w-]{1,30}\/[\w-]{1,30}(@2x)?\.(json|png)$/.exec(pfad))) return { url: OFM + pfad.slice(4), art: m[2] === 'png' ? 'image/png' : 'application/json', halt: 7 * TAG, was: 'stil' };
  if ((m = /^osm\/(\d{1,2})\/(\d{1,6})\/(\d{1,6})\.png$/.exec(pfad))) return kachelOk(m[1], m[2], m[3], 18) ? { url: 'https://tile.openstreetmap.org/' + pfad.slice(4), art: 'image/png', halt: 7 * TAG, was: 'osm' } : 'leer';
  if (pfad === 'bw/verzeichnis.json') return { url: BW + 'verzeichnis.json', art: 'application/json', halt: STUNDE, was: 'offline', verzeichnis: true };
  if ((m = /^bw\/de-(\d{4}-\d\d-\d\d)\/(teil\.\d{3})$/.exec(pfad))) return { blob: 'de-' + m[1] + '/' + m[2], art: 'application/octet-stream', teil: true, was: 'offline' };
  if (/^bw\/([\w-]+\/)?teil\.\d{3}$/.test(pfad)) return { url: BW + pfad.slice(3), art: 'application/octet-stream', teil: true, was: 'offline' };
  return null;
}

function erstelleKarte(deps) {
  const jetzt = deps.jetzt || (() => Date.now()), hole = () => deps.fetch || globalThis.fetch, warte = deps.schlafen || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const mem = new Map(), laeuft = new Map(), takt = new Map(), tag = { d: '', n: 0, gemeldet: false }; let memN = 0, salz = '', salzTag = '';
  function kopf(herkunft, mehr) {
    return Object.assign({ 'Access-Control-Allow-Origin': herkunft, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Range', 'Access-Control-Expose-Headers': 'Content-Range', 'Access-Control-Max-Age': '86400', Vary: 'Origin, Accept-Encoding', 'X-Content-Type-Options': 'nosniff' }, mehr || {});
  }
  // Absender nur als Pruefsumme mit taeglich neuem Zufallswert, nur im Arbeitsspeicher
  function zuViel(request, was, max) {
    const d = new Date(jetzt()).toISOString().slice(0, 10); if (d !== salzTag) { salzTag = d; salz = crypto.randomBytes(16).toString('hex'); takt.clear(); }
    const ip = String(request.headers.get('x-client-ip') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
    const k = was + crypto.createHash('sha256').update(salz + ip).digest('hex').slice(0, 16) + Math.floor(jetzt() / 60000), n = (takt.get(k) || 0) + 1;
    if (takt.size > 5000) takt.clear(); takt.set(k, n); return n > max;
  }
  function gesendet(n) { const d = new Date(jetzt()).toISOString().slice(0, 10); if (tag.d !== d) Object.assign(tag, { d, n: 0, gemeldet: false }); tag.n += n; }
  async function tagVoll(log) {
    if (tag.d !== new Date(jetzt()).toISOString().slice(0, 10) || tag.n < GRENZE_TAG) return false;
    if (!tag.gemeldet) { tag.gemeldet = true; try { if (deps.melden) await deps.melden('Kartenabrufe: Tagesgrenze von 10 GB erreicht, Karten kommen bis morgen nur noch aus dem Gerätespeicher', log); } catch (_) {} }
    return true;
  }
  function merken(k, x) {
    const alt = mem.get(k); if (alt) { memN -= alt.daten.length; mem.delete(k); }
    if (x.daten.length > 4 * MB) return; mem.set(k, x); memN += x.daten.length;
    for (const [q, v] of mem) { if (memN <= MEM_MAX) break; mem.delete(q); memN -= v.daten.length; }
  }
  async function laden(z) {
    const da = mem.get(z.url), kopie = ablage && z.was === 'stil' && 'ofm-' + crypto.createHash('sha256').update(z.url).digest('hex').slice(0, 24); if (da && jetzt() - da.t < z.halt) { mem.delete(z.url); mem.set(z.url, da); return Object.assign({}, da, { von: 'merk' }); }   // zuletzt benutzt = zuletzt verworfen
    if (laeuft.has(z.url)) return laeuft.get(z.url);
    const p = (async () => {
      try {
        const r = await hole()(z.url, { redirect: 'error', signal: AbortSignal.timeout(z.frist || 15000), headers: { 'User-Agent': KENNUNG } });
        if (r.status === 404 || r.status === 204) return { status: 404 };
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const roh = Buffer.from(await r.arrayBuffer()), gz = z.art !== 'image/png' && roh.length > 800, x = { status: 200, t: jetzt(), daten: gz ? zlib.gzipSync(roh, { level: 5 }) : roh, gz };
        merken(z.url, x); if (kopie) ablage.schreiben(kopie, Buffer.concat([Buffer.from([gz ? 1 : 0]), x.daten])).catch(() => {});   // Stil, Schriften, Symbole: Kopie fuer einen Ausfall von OpenFreeMap
        return Object.assign({ von: 'fremd' }, x);
      } catch (e) { if (z.streng) throw e; if (da) return Object.assign({}, da, { von: 'merk' }); if (kopie) { const b = await ablage.lesen(kopie).catch(() => null); if (b && b.length > 1) { const x = { status: 200, t: jetzt(), daten: b.subarray(1), gz: b[0] === 1 }; merken(z.url, x); return Object.assign({ von: 'eigen' }, x); } } throw e; }   // Dienst weg: lieber die aeltere Kopie
      finally { laeuft.delete(z.url); }
    })();
    laeuft.set(z.url, p); return p;
  }
  // ---------- Eigene Deutschlandkarte (01.01.2027) ----------
  // GitHub baut sie zweimal im Monat und gibt sie als Release in Teilen aus. Der Zeitgeber (alle 10 Minuten, hoechstens 6 Teile) holt eine neue
  // Ausgabe, vergleicht jede Pruefsumme, liest probehalber und schaltet erst dann um. Die vorige bleibt fuer laufende Downloads liegen.
  const ablage = deps.ablage; let zeiger = { t: 0, v: null }, pmt = null;
  async function karteAktiv() {
    if (!ablage) return null;
    if (jetzt() - zeiger.t > 10 * 60e3) { try { const b = await ablage.lesen('karte-stand.json'); zeiger = { t: jetzt(), v: b ? JSON.parse(b.toString('utf8')) : null }; } catch (_) { zeiger.t = jetzt() - 9 * 60e3; } }
    return zeiger.v && zeiger.v.aktiv || null;
  }
  const tage = (stand) => Math.floor((jetzt() - Date.parse(stand + 'T00:00:00Z')) / TAG);
  async function pmtilesAuf(v) {
    if (pmt && pmt.stand === v.stand) return pmt;
    const lies = async (off, len) => { const aus = []; let pos = 0; while (pos < len) { const i = Math.floor((off + pos) / v.teilGroesse), innen = off + pos - i * v.teilGroesse, n = Math.min(len - pos, v.teilGroesse - innen), b = await ablage.lesen('de-' + v.stand + '/' + v.teile[i], innen, n); if (!b || b.length !== n) throw new Error('Karte unvollständig'); aus.push(b); pos += n; } return aus.length === 1 ? aus[0] : Buffer.concat(aus); };
    const h = await lies(0, 127); if (h.subarray(0, 7).toString('latin1') !== 'PMTiles' || h[7] !== 3) throw new Error('Karte nicht lesbar');
    const u = (o) => Number(h.readBigUInt64LE(o)), gz = h[97] === 2, dirAus = (b) => {
      const d = gz ? zlib.gunzipSync(b) : b; let p = 0; const rv = () => { let x = 0, f = 1, c; do { c = d[p++]; x += (c & 127) * f; f *= 128; } while (c & 128); return x; };
      const n = rv(), id = new Array(n), lauf = new Array(n), len = new Array(n), off = new Array(n); let k = 0;
      for (let i = 0; i < n; i++) id[i] = k += rv(); for (let i = 0; i < n; i++) lauf[i] = rv(); for (let i = 0; i < n; i++) len[i] = rv(); for (let i = 0; i < n; i++) { const x = rv(); off[i] = x === 0 && i ? off[i - 1] + len[i - 1] : x - 1; } return { id, lauf, len, off }; };
    const wurzel = dirAus(await lies(u(8), u(16))), blatt = u(40), daten = u(56), blaetter = new Map();
    const finde = async (z, x, y) => {
      let acc = 0; for (let i = 0; i < z; i++) acc += Math.pow(4, i); let d = 0, a = x, b = y;
      for (let q = Math.pow(2, z) / 2; q >= 1; q /= 2) { const rx = (a & q) > 0 ? 1 : 0, ry = (b & q) > 0 ? 1 : 0; d += q * q * ((3 * rx) ^ ry); if (!ry) { if (rx) { a = q - 1 - a; b = q - 1 - b; } [a, b] = [b, a]; } }
      const id = acc + d; let dir = wurzel;
      for (let t = 0; t < 4; t++) {
        let lo = 0, hi = dir.id.length - 1, i = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (dir.id[m] <= id) { i = m; lo = m + 1; } else hi = m - 1; }
        if (i < 0) return null; if (dir.lauf[i]) return id < dir.id[i] + dir.lauf[i] ? lies(daten + dir.off[i], dir.len[i]) : null;
        const k = dir.off[i]; if (!blaetter.has(k)) { if (blaetter.size > 200) blaetter.delete(blaetter.keys().next().value); blaetter.set(k, lies(blatt + k, dir.len[i]).then(dirAus).catch((e) => { blaetter.delete(k); throw e; })); } dir = await blaetter.get(k);
      }
      return null;
    };
    const x = { stand: v.stand, finde, gz: h[98] === 2 };
    return (pmt = x);
  }
  async function eigeneKachel(z, x, y) {
    const v = await karteAktiv(); if (!v) return null; const k = await pmtilesAuf(v);
    const key = 'de|' + v.stand + '|' + z + '/' + x + '/' + y, da = mem.get(key); if (da) { mem.delete(key); mem.set(key, da); return Object.assign({}, da, { von: 'eigen' }); }
    const d = await k.finde(z, x, y); if (!d) return null; const e = { status: 200, t: jetzt(), daten: d, gz: k.gz }; merken(key, e); return Object.assign({ von: 'eigen' }, e);
  }
  let ofmPause = 0;   // bis dahin OpenFreeMap nicht mehr versuchen (sonst wartet bei einem Ausfall jede Kachel einzeln)
  async function kachelHolen(z) {
    const [a, b, c] = z.kachel; let fehler = null, url = '';
    if (jetzt() < ofmPause) { const x = await eigeneKachel(a, b, c).catch(() => null); if (x) return x; }
    try {
      const tj = JSON.parse(await textVon(await laden({ url: OFM + 'planet', art: 'application/json', halt: 6 * STUNDE, was: 'stil', frist: 6000 }))), vorlage = String((tj.tiles || [])[0] || ''); if (!vorlage.startsWith(OFM + 'planet/')) throw new Error('Vorlage');
      url = vorlage.replace('{z}', a).replace('{x}', b).replace('{y}', c);
      if (jetzt() >= ofmPause || (mem.has(url) && jetzt() - mem.get(url).t < z.halt)) return await laden(Object.assign({}, z, { url, frist: 6000, streng: true }));
    } catch (e) { fehler = e; ofmPause = jetzt() + 60000; }
    const x = await eigeneKachel(a, b, c).catch(() => null); if (x) return x;
    if (url && mem.has(url)) return Object.assign({}, mem.get(url), { von: 'merk' });   // aeltere Kopie, wenn die eigene Karte hier nichts hat (Ausland)
    throw fehler || new Error('OpenFreeMap antwortet nicht');
  }
  const textVon = async (x) => { if (x.status !== 200) throw new Error('fehlt'); return (x.gz ? zlib.gunzipSync(x.daten) : x.daten).toString('utf8'); };
  async function verzeichnis(z) {
    const v = await karteAktiv(); if (!v) return laden(z);
    return { status: 200, gz: false, von: 'eigen', daten: Buffer.from(JSON.stringify({ format: 'pmtiles-v3', schema: 'openmaptiles', stand: v.stand, groesse: v.groesse, teilGroesse: v.teilGroesse, teile: v.teile.map((t) => 'de-' + v.stand + '/' + t), box: v.box, maxzoom: 14, quelle: v.quelle })) };
  }
  async function kartePflegen(log) {
    if (!ablage) return 0; log = log || (() => {});
    const wartet = await karteStand().catch(() => null); if (wartet && wartet.tage >= 0 && wartet.tage < 13 && new Date(jetzt()).getUTCMinutes() >= 10) return 0;   // frisch genug: nur stuendlich nachsehen
    const wegwerfen = async (stand) => { for (const x of await ablage.liste('de-' + stand + '/')) await ablage.loeschen(x.name); };
    try {
      const r = await hole()(AUSGABE + 'verzeichnis.json', { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': KENNUNG } }); if (!r.ok) throw new Error('Ausgabe: HTTP ' + r.status);
      const v = await r.json(), b0 = await ablage.lesen('karte-stand.json'), st = b0 ? JSON.parse(b0.toString('utf8')) : {}, n = Array.isArray(v.teile) ? v.teile.length : 0;
      if (!/^\d{4}-\d\d-\d\d$/.test(v.stand) || !n || n > 100 || !v.teile.every((t, i) => t === 'teil.' + String(i).padStart(3, '0')) || !Array.isArray(v.summen) || v.summen.length !== n || v.teilGroesse > 100e6 || v.groesse <= (n - 1) * v.teilGroesse || v.groesse > n * v.teilGroesse) throw new Error('Verzeichnis fehlerhaft');
      if (st.aktiv && st.aktiv.stand >= v.stand) return 0;
      if (st.aktiv && v.groesse < st.aktiv.groesse * 0.85) throw new Error('neue Karte ist deutlich kleiner, nicht übernommen');
      const da = new Map((await ablage.liste('de-' + v.stand + '/')).map((x) => [x.name, x.groesse])), soll = (i) => (i < n - 1 ? v.teilGroesse : v.groesse - (n - 1) * v.teilGroesse); let geholt = 0;
      for (let i = 0; i < n && geholt < 6; i++) {
        const name = 'de-' + v.stand + '/' + v.teile[i]; if (da.get(name) === soll(i)) continue;
        const a = await hole()(AUSGABE.replace('latest/download', 'download/de-' + v.stand) + v.teile[i], { signal: AbortSignal.timeout(180000), headers: { 'User-Agent': KENNUNG } }); if (!a.ok) throw new Error(v.teile[i] + ': HTTP ' + a.status);
        const d = Buffer.from(await a.arrayBuffer()); if (d.length !== soll(i) || crypto.createHash('sha256').update(d).digest('hex') !== v.summen[i]) throw new Error(v.teile[i] + ': Prüfsumme passt nicht');
        await ablage.schreiben(name, d); da.set(name, d.length); geholt++;
      }
      if (!v.teile.every((t, i) => da.get('de-' + v.stand + '/' + t) === soll(i))) { log('Karte ' + v.stand + ': ' + [...da.keys()].length + ' von ' + n + ' Teilen'); return geholt; }
      const alt = pmt; pmt = null; const neu = await pmtilesAuf(v); let ok = 0; for (const [x, y] of [[8553, 5661], [8800, 5373], [8718, 5685], [8508, 5494]]) { const t = await neu.finde(14, x, y); if (t && (neu.gz ? zlib.gunzipSync(t) : t).includes('transportation')) ok++; } if (ok < 4) { pmt = alt; throw new Error('Lesetest nicht bestanden'); }
      const weg = st.vorher && st.vorher.stand; await ablage.schreiben('karte-stand.json', Buffer.from(JSON.stringify({ aktiv: v, vorher: st.aktiv || null }))); zeiger = { t: 0, v: null }; if (weg && weg !== v.stand) await wegwerfen(weg);
      log('Karte ' + v.stand + ' ist aktiv'); return geholt || 1;
    } catch (e) { log('Karte holen: ' + ((e && e.message) || e)); return -1; }
  }
  async function karteStand() { if (!ablage) return null; zeiger.t = 0; const v = await karteAktiv(); return v ? { stand: v.stand, groesse: v.groesse, tage: tage(v.stand) } : { stand: '', groesse: 0, tage: -1 }; }
  // ---------- Verbrauch (Konsole, 01.01.2027): nur Summen je Tag, Bereich und Quelle, nichts ueber Nutzer ----------
  const zaehler = { tag: '', w: {}, neu: false, t: 0 }, instanz = crypto.randomBytes(6).toString('hex');
  async function zaehlen(was, von, bytes, ms) {
    const d = new Date(jetzt()).toISOString().slice(0, 10); if (zaehler.tag !== d) { if (zaehler.neu) await zaehlerAblegen(); zaehler.tag = d; zaehler.w = {}; }
    const k = was + '|' + von, x = zaehler.w[k] = zaehler.w[k] || [0, 0, 0]; x[0]++; x[1] += bytes || 0; x[2] += Math.max(0, Math.round(ms || 0)); zaehler.neu = true;
    if (jetzt() - zaehler.t > 60000) await zaehlerAblegen(); else if (!zaehler.uhr && !deps.ohneUhr) { zaehler.uhr = setTimeout(() => { zaehler.uhr = null; zaehlerAblegen(); }, 5000); if (zaehler.uhr.unref) zaehler.uhr.unref(); }
  }
  async function zaehlerAblegen() { if (!zaehler.neu || !deps.zaehlerSchreiben) return; zaehler.neu = false; zaehler.t = jetzt(); try { await deps.zaehlerSchreiben(zaehler.tag, instanz, JSON.stringify(zaehler.w)); } catch (_) { zaehler.neu = true; } }
  // ---------- Eigener AED-Bestand (01.01.2027) ----------
  // Overpass begrenzt je IP-Adresse. Seit alle Nutzer ueber diesen Server gehen, waere der AED-Knopf im Ernstfall schnell gesperrt. Deshalb holt
  // ein Zeitgeber alle 10 Minuten hoechstens zwei Felder (1 x 1,5 Grad), immer die aeltesten, und legt sie im Speicher des Servers ab; jedes Feld wird
  // woechentlich erneuert. Anfragen werden daraus beantwortet, Overpass direkt nur, wo der Bestand noch fehlt. Nur oeffentliche Daten.
  const felder = []; for (let la = 47; la < 55.5; la++) for (let lo = 5.5; lo < 15.5; lo += 1.5) felder.push([la, lo]);
  felder.sort((a, b) => Math.hypot(a[0] - 48.5, (a[1] - 8.5) * 0.66) - Math.hypot(b[0] - 48.5, (b[1] - 8.5) * 0.66));   // zuerst Baden-Wuerttemberg
  const feldName = (f) => 'aed-' + f[0] + '-' + String(f[1]).replace('.', '_') + '.json', bestand = new Map(), TAGS = ['name', 'operator', 'description', 'defibrillator:location', 'defibrillator:location:de', 'opening_hours', 'access', 'indoor'];
  async function feldLesen(f) {
    const k = feldName(f), da = bestand.get(k); if (da && jetzt() - da.t < 6 * STUNDE) return da.liste;
    let liste = null; try { const b = await ablage.lesen(k); liste = b ? JSON.parse(zlib.gunzipSync(b).toString('utf8')).e : null; } catch (_) {}
    if (!liste && da) return da.liste; if (liste) bestand.set(k, { t: jetzt(), liste }); return liste;
  }
  async function ausBestand([s, w, n, e]) {
    if (!ablage || s < 47 || n > 56 || w < 5.5 || e > 16) return null;
    const hier = felder.filter(([la, lo]) => la < n && la + 1 > s && lo < e && lo + 1.5 > w), teile = await Promise.all(hier.map(feldLesen));
    return teile.some((x) => !x) ? null : [].concat(...teile).filter((x) => x.lat >= s && x.lat < n && x.lon >= w && x.lon < e);
  }
  async function aedPflegen(log) {
    if (!ablage) return 0;
    const da = new Map((await ablage.liste('aed-')).map((x) => [x.name, x.zeit])); let n = 0;
    const dran = felder.filter((f) => !(jetzt() - (da.get(feldName(f)) || 0) < 7 * TAG)).sort((a, b) => (da.get(feldName(a)) || 0) - (da.get(feldName(b)) || 0)).slice(0, 2);
    for (const f of dran) {
      const q = '[out:json][timeout:90];nwr["emergency"="defibrillator"](' + [f[0], f[1], f[0] + 1, f[1] + 1.5].join(',') + ');out center tags qt;';
      for (const url of OVERPASS) {
        try {
          const r = await hole()(url, { method: 'POST', redirect: 'error', body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(100000), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': KENNUNG } });
          if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); if (!Array.isArray(j.elements) || /error|timed out|out of memory/i.test(String(j.remark || ''))) throw new Error('unvollständig');
          const liste = j.elements.map((x) => { const p = x.center || x, t = {}; for (const k of TAGS) if (x.tags && x.tags[k]) t[k] = String(x.tags[k]).slice(0, 200); return { lat: +p.lat, lon: +p.lon, tags: t }; }).filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon));
          // ploetzlich deutlich weniger: nicht uebernehmen, sonst verschwaenden AEDs aus der Karte
          const alt = await feldLesen(f).catch(() => null); if (alt && alt.length > 20 && liste.length < alt.length * 0.7) throw new Error('nur ' + liste.length + ' statt ' + alt.length);
          await ablage.schreiben(feldName(f), zlib.gzipSync(Buffer.from(JSON.stringify({ e: liste })))); bestand.delete(feldName(f)); n++; break;
        } catch (x) { if (log) log('AED-Bestand ' + feldName(f) + ' ' + new URL(url).hostname + ': ' + ((x && x.message) || x)); }
      }
      await warte(3000);
    }
    return n;
  }
  async function aedStand() {
    if (!ablage) return null; const da = (await ablage.liste('aed-')).filter((x) => felder.some((f) => feldName(f) === x.name));
    return { da: da.length, soll: felder.length, aeltester: da.length ? Math.min(...da.map((x) => x.zeit)) : 0 };
  }
  async function aed(daten) {
    const b = daten && Array.isArray(daten.box) ? daten.box.map(Number) : [], [s, w, n, e] = b;
    if (b.length !== 4 || !b.every(Number.isFinite) || !(s < n && w < e) || n - s > 2.5 || e - w > 3.5 || s < 40 || n > 60 || w < -5 || e > 25) return { status: 400, body: { message: 'Ausschnitt ungültig.' } };
    const eigene = await ausBestand(b).catch(() => null); if (eigene) return { status: 200, text: JSON.stringify({ elements: eigene, quelle: 'bestand' }), von: 'eigen' };
    const sek = Math.min(40, Math.max(5, Math.round(+daten.sek) || 20)), q = '[out:json][timeout:' + sek + '];nwr["emergency"="defibrillator"](' + b.map((v) => v.toFixed(5)).join(',') + ');out center tags qt;';
    const merk = 'aed|' + b.map((v) => v.toFixed(5)).join(','), da = mem.get(merk); if (da && jetzt() - da.t < 6 * STUNDE) return { status: 200, text: da.daten.toString('utf8'), von: 'merk' };
    const fehler = []; let fertig = false; const ab = new AbortController();
    const frage = async (url, nach) => {
      if (nach) await warte(nach); if (fertig) throw new Error('nicht nötig');
      try {
        const r = await hole()(url, { method: 'POST', redirect: 'error', body: 'data=' + encodeURIComponent(q), signal: AbortSignal.any([ab.signal, AbortSignal.timeout((sek + 5) * 1000)]), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': KENNUNG } });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json(); if (!j || !Array.isArray(j.elements) || /error|timed out|out of memory/i.test(String(j.remark || ''))) throw new Error('unvollständig');
        return j;
      } catch (x) { if (!fertig) fehler.push(new URL(url).hostname + ': ' + (x && x.name === 'TimeoutError' ? 'Zeitüberschreitung' : (x && x.message) || x)); throw x; }
    };
    // erst der eine Server; antwortet er nach 4 Sekunden nicht oder mit Fehler, kommt der zweite dazu
    const eins = frage(OVERPASS[0]), zwei = Promise.race([warte(4000), eins.then(() => new Promise(() => {}), () => {})]).then(() => frage(OVERPASS[1]));
    try {
      const j = await Promise.any([eins, zwei]); fertig = true; ab.abort();
      const text = JSON.stringify({ elements: j.elements.slice(0, 20000) }); merken(merk, { t: jetzt(), daten: Buffer.from(text) }); return { status: 200, text };
    } catch (_) { return { status: 503, body: { message: 'AED-Dienst antwortet nicht (' + fehler.join(' · ') + ').' } }; }
  }
  async function karte(request, context) {
    const t0 = jetzt();
    const log = (t) => { try { context.log(t); } catch (_) {} }, herkunft = request.headers.get('origin') || '', liste = deps.herkunftListe();
    if (!liste.includes(herkunft)) return { status: 403, headers: { 'Cache-Control': 'no-store' }, body: 'Nicht erlaubt' };
    if (request.method === 'OPTIONS') return { status: 204, headers: kopf(herkunft) };
    let pfad = ''; try { pfad = decodeURIComponent(String((request.params && request.params.pfad) || '')); } catch (_) {}
    const nein = (status, text) => ({ status, headers: kopf(herkunft, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }), body: JSON.stringify({ status, message: text }) });
    if (request.method === 'POST') {
      if (pfad !== 'aed') return nein(404, 'Unbekannter Pfad');
      if (zuViel(request, 'a', AED_MIN)) return nein(429, 'Zu viele Abfragen, bitte kurz warten.');
      let d = null; try { d = JSON.parse((await request.text()).slice(0, 500)); } catch (_) {}
      const r = await aed(d); if (r.status !== 200) return nein(r.status, r.body.message);
      gesendet(r.text.length); await zaehlen('aed', r.von || 'fremd', r.text.length, jetzt() - t0); return { status: 200, headers: kopf(herkunft, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }), body: r.text };
    }
    const z = zielFuer(pfad); if (!z) return nein(404, 'Unbekannter Pfad');
    if (z === 'leer') return { status: 404, headers: kopf(herkunft, { 'Cache-Control': 'public, max-age=86400' }), body: '' };
    if (zuViel(request, 'k', GRENZE_MIN)) return nein(429, 'Zu viele Kartenabrufe, bitte kurz warten.');
    if (await tagVoll(log)) return nein(503, 'Kartenabrufe heute ausgeschöpft.');
    try {
      if (z.teil) {
        const m = /^bytes=(\d{1,10})-(\d{1,10})$/.exec(request.headers.get('range') || ''); if (!m || +m[2] < +m[1] || +m[2] - +m[1] + 1 > TEIL_MAX) return nein(416, 'Nur Teilabrufe bis 9 MB.');
        if (z.blob) {
          const v = await karteAktiv(), b = ablage && await ablage.lesen(z.blob, +m[1], +m[2] - +m[1] + 1).catch(() => null), i = v ? v.teile.indexOf(z.blob.split('/')[1]) : -1; if (!b) return nein(404, 'Diesen Kartenstand gibt es nicht mehr. Bitte den Download neu starten.');
          gesendet(b.length); await zaehlen('offline', 'eigen', b.length, jetzt() - t0); const ges = v && z.blob.startsWith('de-' + v.stand + '/') ? (i < v.teile.length - 1 ? v.teilGroesse : v.groesse - i * v.teilGroesse) : '*';
          return { status: 206, headers: kopf(herkunft, { 'Content-Type': z.art, 'Content-Range': 'bytes ' + m[1] + '-' + (+m[1] + b.length - 1) + '/' + ges, 'Cache-Control': 'no-store' }), body: b };
        }
        const r = await hole()(z.url, { redirect: 'error', signal: AbortSignal.timeout(40000), headers: { Range: m[0], 'User-Agent': KENNUNG } }); if (r.status !== 206) return nein(502, 'Offline-Karte nicht erreichbar.');
        const b = Buffer.from(await r.arrayBuffer()); gesendet(b.length); await zaehlen('offline', 'fremd', b.length, jetzt() - t0);
        return { status: 206, headers: kopf(herkunft, { 'Content-Type': z.art, 'Content-Range': r.headers.get('content-range') || '', 'Cache-Control': 'no-store' }), body: b };
      }
      const x = await (z.kachel ? kachelHolen(z) : z.verzeichnis ? verzeichnis(z) : laden(z)); if (x.status === 404) return { status: 404, headers: kopf(herkunft, { 'Cache-Control': 'public, max-age=3600' }), body: '' };
      const gzOk = /\bgzip\b/.test(request.headers.get('accept-encoding') || ''), daten = x.gz && !gzOk ? zlib.gunzipSync(x.daten) : x.daten; gesendet(daten.length); await zaehlen(z.was || 'sonst', x.von || 'fremd', daten.length, jetzt() - t0);
      return { status: 200, headers: kopf(herkunft, Object.assign({ 'Content-Type': z.art, 'Cache-Control': 'public, max-age=' + Math.round(Math.min(z.halt, 7 * TAG) / 1000) }, x.gz && gzOk ? { 'Content-Encoding': 'gzip' } : {})), body: daten };
    } catch (e) { return nein(503, 'Kartendienst antwortet nicht.'); }
  }
  return { karte, aedPflegen, aedStand, kartePflegen, karteStand, _zaehler: zaehler, _ablegen: zaehlerAblegen, _mem: mem, _tag: tag, _felder: felder.length };
}
module.exports = { erstelleKarte, zielFuer, kachelOk };
