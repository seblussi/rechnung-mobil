#!/usr/bin/env node
// Eine eingebaute Bibliothek auf eine neue Version heben (Wunsch 20.12.2026, Knopf in der Konsole > Wartung).
//   node werkzeuge/bibliothek_update.js <npm-Name> <Version>            pruefen und Dateien ersetzen
//   node werkzeuge/bibliothek_update.js <npm-Name> auto                 neueste Version, die mindestens 7 Tage alt ist
//   node werkzeuge/bibliothek_update.js <npm-Name> <Version> --pruefen  nur pruefen, nichts aendern
// Laeuft im GitHub-Ablauf .github/workflows/bibliothek.yml. Regeln (recht/TOM.md):
//   nur Pakete mit "dateien" in lib/bibliotheken.json · nur registry.npmjs.org, Pruefsumme und npm-Signatur geprueft ·
//   Herkunftsnachweis (provenance) darf nicht wegfallen · mindestens 7 Tage alt (Ausnahme: schliesst bekannte Luecke) ·
//   neue Version ohne bekannte Luecke (OSV) · Lizenz unveraendert · Groesse +30 % = Hinweis, x3 = Abbruch
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { execFileSync } = require('child_process');
const W = path.resolve(__dirname, '..'), P = (p)=> path.join(W, p), lies = (p)=> fs.readFileSync(P(p), 'utf8');
const NAME = process.argv[2]; let VERSION = process.argv[3];   // 'auto' = neueste Version, die die Wartezeit erfuellt
const NUR = process.argv.includes('--pruefen'), TAG = 864e5, WARTE = 7;
const vgl = (a, b)=>{ const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for(let i = 0; i < 3; i++) if((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
const bericht = [], ok = (t)=> bericht.push('- ✓ ' + t), hinweis = (t)=> bericht.push('- ⚠ ' + t);
const abbruch = (t)=>{ bericht.push('- ✗ ' + t); ausgeben('abgebrochen'); process.exit(1); };
function ausgeben(stand){ const t = '## ' + NAME + ' ' + VERSION + ' – ' + stand + '\n\n' + bericht.join('\n') + '\n'; console.log(t); if(process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, t); }
const json = async (url, opt)=>{ const r = await fetch(url, opt); if(!r.ok) throw new Error(url + ' -> HTTP ' + r.status); return r.json(); };
const osv = async (v)=> ((await json('https://api.osv.dev/v1/query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ package: { name: NAME, ecosystem: 'npm' }, version: v }) })).vulns || []).map((x)=> x.id);
const lizenz = (m)=> String((m.license && m.license.type) || m.license || '').replace(/[()\s]/g, '').toUpperCase();

(async ()=>{
  const verz = JSON.parse(lies('lib/bibliotheken.json')), b = verz.liste.find((x)=> x.npm === NAME);
  if(!b || !b.dateien) abbruch('„' + NAME + '“ steht nicht in der festen Liste für Updates per Knopf.');
  const m = await json('https://registry.npmjs.org/' + NAME.replace('/', '%2f'));
  const lAlt = await osv(b.version);
  if(VERSION === 'auto'){   // bei bekannter Luecke ohne Wartezeit
    const reif = Object.keys(m.versions || {}).filter((v)=> /^\d+\.\d+\.\d+$/.test(v) && !m.versions[v].deprecated && vgl(v, b.version) > 0 && vgl(v, (m['dist-tags'] || {}).latest) <= 0 && (lAlt.length || Date.now() - Date.parse(m.time[v]) >= WARTE * TAG)).sort(vgl);
    if(!reif.length){ const l = (m['dist-tags'] || {}).latest; abbruch(vgl(l, b.version) > 0 ? 'Die neueste Version ' + l + ' ist noch keine ' + WARTE + ' Tage alt – frei ab ' + new Date(Date.parse(m.time[l]) + WARTE * TAG).toLocaleDateString('de-DE') + '.' : 'Es gibt keine neuere Version als ' + b.version + '.'); }
    VERSION = reif[reif.length - 1];
  }
  if(!/^\d+\.\d+\.\d+$/.test(VERSION || '')) abbruch('Version ungültig (nur fertige Versionen, z. B. 1.2.3).');
  if(vgl(VERSION, b.version) <= 0) abbruch('Version ' + VERSION + ' ist nicht neuer als die eingebaute ' + b.version + '.');

  // 1) Angaben der npm-Registry
  const neu = m.versions && m.versions[VERSION], alt = m.versions && m.versions[b.version];
  if(!neu) abbruch('Version ' + VERSION + ' gibt es auf npm nicht.');
  if(neu.deprecated) abbruch('Diese Version ist auf npm als veraltet markiert: ' + neu.deprecated);
  const lNeu = await osv(VERSION);
  if(lNeu.length) abbruch('Auch die neue Version hat bekannte Lücken: ' + lNeu.join(', '));
  ok('keine bekannten Lücken (OSV)' + (lAlt.length ? '; behebt ' + lAlt.join(', ') : ''));
  const tage = Math.floor((Date.now() - Date.parse(m.time[VERSION])) / TAG);
  if(tage < WARTE && !lAlt.length) abbruch('Erst ' + tage + ' Tage alt – Wartezeit ' + WARTE + ' Tage (schützt vor gekaperten Veröffentlichungen).');
  (tage < WARTE ? hinweis : ok)('veröffentlicht vor ' + tage + ' Tagen' + (tage < WARTE ? ' (Wartezeit entfällt: schließt eine Sicherheitslücke)' : ''));
  if(alt && lizenz(alt) !== lizenz(neu)) abbruch('Lizenz geändert: ' + lizenz(alt) + ' → ' + lizenz(neu));
  ok('Lizenz unverändert: ' + lizenz(neu));
  const herkunft = (x)=> !!(x && x.dist && x.dist.attestations && x.dist.attestations.provenance);
  if(herkunft(alt) && !herkunft(neu)) abbruch('Der Herkunftsnachweis (provenance) fehlt, die bisherige Version hatte einen.');
  (herkunft(neu) ? ok : hinweis)(herkunft(neu) ? 'Herkunftsnachweis vorhanden (provenance)' : 'kein Herkunftsnachweis – das Paket veröffentlicht keinen (bisher auch nicht)');
  if(neu.scripts && (neu.scripts.install || neu.scripts.preinstall || neu.scripts.postinstall)) hinweis('Paket enthält Installationsskripte – hier nie ausgeführt.');

  // 2) Paket laden, Pruefsumme und npm-Signatur pruefen (ohne Installationsskripte)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bib-')), npm = (...a)=> execFileSync('npm', a, { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const url = String(neu.dist.tarball || ''); if(!url.startsWith('https://registry.npmjs.org/')) abbruch('Paketadresse liegt nicht bei registry.npmjs.org.');
  const roh = Buffer.from(await (await fetch(url)).arrayBuffer()), sha = 'sha512-' + crypto.createHash('sha512').update(roh).digest('base64');
  if(sha !== neu.dist.integrity) abbruch('Prüfsumme des Pakets passt nicht zu npm.');
  ok('Prüfsumme des Pakets stimmt (' + sha.slice(0, 24) + '…)');
  fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'pruefung', version: '1.0.0', private: true }));
  npm('install', NAME + '@' + VERSION, '--ignore-scripts', '--no-audit', '--no-fund', '--omit=optional', '--omit=dev', '--registry=https://registry.npmjs.org/');
  try{ const s = npm('audit', 'signatures', '--registry=https://registry.npmjs.org/'); ok('npm-Signatur gültig (' + (s.match(/\d+ packages? ha(ve|s) .*signatures?/g) || ['geprüft']).join('; ') + ')'); }
  catch(e){ abbruch('npm-Signatur ungültig oder nicht prüfbar: ' + String(e.stdout || e.message).slice(0, 300)); }
  const sperre = JSON.parse(fs.readFileSync(path.join(tmp, 'package-lock.json'), 'utf8')).packages['node_modules/' + NAME];
  if(!sperre || sperre.integrity !== sha) abbruch('Installiertes und geladenes Paket unterscheiden sich.');
  const paket = path.join(tmp, 'node_modules', ...NAME.split('/'));

  // 3) Dateien vergleichen
  let gAlt = 0, gNeu = 0; const ziele = Object.entries(b.dateien);
  for(const [ziel, von] of ziele){
    if(!/^lib\/[\w./-]+$/.test(ziel) || ziel.includes('..') || von.includes('..')) abbruch('Unzulässiger Pfad: ' + ziel);
    if(!fs.existsSync(path.join(paket, von))) abbruch('Datei fehlt in der neuen Version: ' + von + ' (Aufbau des Pakets geändert).');
    gAlt += fs.statSync(P(ziel)).size; gNeu += fs.statSync(path.join(paket, von)).size;
  }
  // verweist eine neue Datei auf eine Nachbardatei, die wir nicht mitliefern?
  for(const [ziel, von] of ziele.filter(([z])=> /\.mjs$/.test(z))) for(const t of fs.readFileSync(path.join(paket, von), 'utf8').matchAll(/(?:from|import)\s*\(?\s*["'](\.\/[\w./-]+)["']/g))
    if(!b.dateien[path.posix.join(path.posix.dirname(ziel), t[1])]) abbruch('Neue Datei nötig, die bisher nicht eingebaut ist: ' + t[1] + ' (aus ' + von + ').');
  const plus = Math.round((gNeu / gAlt - 1) * 100), kb = (n)=> Math.round(n / 1024) + ' KB';
  if(gNeu > gAlt * 3) abbruch('Dateien sind mehr als dreimal so groß (' + kb(gAlt) + ' → ' + kb(gNeu) + ').');
  (Math.abs(plus) > 30 ? hinweis : ok)('Größe ' + kb(gAlt) + ' → ' + kb(gNeu) + ' (' + (plus > 0 ? '+' : '') + plus + ' %)');
  if(vgl(VERSION.split('.')[0] + '.0.0', b.version.split('.')[0] + '.0.0') > 0) hinweis('Neue Hauptversion – vor der Freigabe die Funktion von Hand ansehen.');
  if(NUR){ ausgeben('Prüfung bestanden'); return; }

  // 4) Einbauen: Dateien, Verzeichnisse, Pruefsummen, Versionssprung
  for(const [ziel, von] of ziele) fs.copyFileSync(path.join(paket, von), P(ziel));
  const altV = b.version; b.version = VERSION; fs.writeFileSync(P('lib/bibliotheken.json'), JSON.stringify(verz, null, 2) + '\n');
  const pj = JSON.parse(lies('package.json')); if(pj.dependencies && pj.dependencies[NAME]){ pj.dependencies[NAME] = VERSION; fs.writeFileSync(P('package.json'), JSON.stringify(pj, null, 2) + '\n'); }
  const titel = b.lizenzname || b.name; let liz = lies('lib/LIZENZEN.txt'); const lz = liz.split(titel + ' ' + altV).length - 1;
  if(lz) fs.writeFileSync(P('lib/LIZENZEN.txt'), liz.split(titel + ' ' + altV).join(titel + ' ' + VERSION)); else if(liz.includes(altV)) hinweis('LIZENZEN.txt: Versionsangabe bitte ansehen.');
  let ps = lies('lib/PRUEFSUMMEN.txt');
  for(const z of ziele.map(([x])=> x).concat('lib/bibliotheken.json')){ const h = crypto.createHash('sha512').update(fs.readFileSync(P(z))).digest('hex'); const re = new RegExp('^[0-9a-f]{128}(\\s+)' + z.replace(/[.]/g, '\\.') + '$', 'm'); if(!re.test(ps)) abbruch('PRUEFSUMMEN.txt: Zeile fehlt für ' + z); ps = ps.replace(re, h + '$1' + z); }
  const heute = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(P('lib/PRUEFSUMMEN.txt'), ps.replace(/\n?$/, '\n') + '# ' + heute + ' per Knopf: ' + b.name + ' ' + altV + ' -> ' + VERSION + ' von registry.npmjs.org, ' + sha + ', npm-Signatur geprueft' + (herkunft(neu) ? ', mit Herkunftsnachweis' : '') + '\n');
  let html = lies('Rechnungserfassung_Mobil.html');
  if(NAME === 'maplibre-gl') html = html.replace("const VK_VERSION = '" + altV + "'", "const VK_VERSION = '" + VERSION + "'");
  let vNeu = ''; html = html.replace(/const APP_VERSION = 'v(\d+)';/, (_, n)=> "const APP_VERSION = '" + (vNeu = 'v' + (+n + 1)) + "';"); if(!vNeu) abbruch('APP_VERSION nicht gefunden.');
  fs.writeFileSync(P('Rechnungserfassung_Mobil.html'), html);
  fs.writeFileSync(P('sw.js'), lies('sw.js').replace(/(const CACHE_NAME = '[a-z-]+?-[a-z]?)(\d+)'/, (_, a, n)=> a + (+n + 1) + "'"));
  execFileSync('python3', [P('werkzeuge/csp_aktualisieren.py'), P('Rechnungserfassung_Mobil.html'), JSON.parse(lies('package.json')).name === 'rechnung-app' ? 'app' : 'mobil'], { stdio: 'ignore' });
  execFileSync('node', [P('werkzeuge/sw_dateien.js')], { stdio: 'ignore' });
  ok(ziele.length + ' Datei(en) ersetzt, Prüfsummen und Lizenzen nachgetragen, App-Version ' + vNeu);
  if(process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'version=' + VERSION + '\nzweig=update/' + NAME + '-' + VERSION + '\ntitel=' + b.name + ' ' + VERSION + '\n');
  ausgeben('vorbereitet');
})().catch((e)=>{ bericht.push('- ✗ ' + e.message); ausgeben('Fehler'); process.exit(1); });
