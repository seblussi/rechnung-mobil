// Funktionscode aus azure/funktion/ in azure/einrichten.sh eintragen (das Skript wird per Pruefsumme
// ausgefuehrt und muss deshalb alles selbst enthalten). Danach: node werkzeuge/skript_pruefsumme.js
// Aufruf: node werkzeuge/azure_skript.js [--pruefen]   (--pruefen: nur melden, ob das Skript aktuell ist)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const W = path.resolve(__dirname, '..'), QUELLE = path.join(W, 'azure', 'funktion'), KONTO = path.join(W, 'azure', 'einrichten-konto.sh'), SKRIPT = fs.existsSync(KONTO) ? KONTO : path.join(W, 'azure', 'einrichten.sh');   // Alpha-Repo: Konto-Skript
const ANFANG = '# --- Funktionscode: erzeugt aus azure/funktion/ von werkzeuge/azure_skript.js (hier nicht von Hand aendern) ---\n';
const ENDE = '# --- Ende Funktionscode ---\n';
function dateien(dir, vor){
  return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b)=> a.name.localeCompare(b.name)).flatMap((e)=>
    e.isDirectory() ? dateien(path.join(dir, e.name), vor + e.name + '/') : [vor + e.name]);
}
// Code-Stand (Wunsch 04.12.2026): Pruefsumme ueber den ganzen Funktionscode. Die Weiterleitung meldet ihn unter
// /v3/_version ("code"), die App kennt den erwarteten Wert (AZURE_CODE_STAND) -> sie sieht, ob ein Azure-Update angekommen ist.
function codeStand(){
  const h = crypto.createHash('sha256');
  for(const d of dateien(QUELLE, '')) h.update(d + '\0' + fs.readFileSync(path.join(QUELLE, d), 'utf8') + '\0');
  return h.digest('hex').slice(0, 12);
}
function block(){
  const stand = codeStand();
  let aus = 'CODE_STAND="' + stand + '"\n';
  const liste = dateien(QUELLE, '');
  const ordner = Array.from(new Set(liste.map((d)=> path.posix.dirname(d)).filter((d)=> d !== '.')));
  if(ordner.length) aus += 'mkdir -p ' + ordner.map((o)=> '"$TMP/' + o + '"').join(' ') + '\n';
  for(const d of liste){
    const inhalt = fs.readFileSync(path.join(QUELLE, d), 'utf8');
    if(/^EOF_DATEI$/m.test(inhalt)) throw new Error(d + ' enthaelt EOF_DATEI');
    aus += "cat > \"$TMP/" + d + "\" <<'EOF_DATEI'\n" + inhalt.replace(/\n?$/, '\n') + 'EOF_DATEI\n';
  }
  aus += "cat > \"$TMP/src/stand.js\" <<'EOF_DATEI'\n// erzeugt von werkzeuge/azure_skript.js\nmodule.exports = { code: '" + stand + "' };\nEOF_DATEI\n";
  return aus;
}
const alt = fs.readFileSync(SKRIPT, 'utf8');
const a = alt.indexOf(ANFANG), e = alt.indexOf(ENDE);
if(a < 0 || e < a){ console.error('Markierungen in einrichten.sh fehlen'); process.exit(1); }
const neu = alt.slice(0, a + ANFANG.length) + block() + alt.slice(e);
if(process.argv.includes('--pruefen')){
  if(neu !== alt){ console.log('  FEHLER azure/einrichten.sh ist nicht aktuell (node werkzeuge/azure_skript.js)'); process.exit(1); }
  if(!fs.readFileSync(path.join(W, 'Rechnungserfassung_Mobil.html'), 'utf8').includes("const AZURE_CODE_STAND = '" + codeStand() + "';")){ console.log('  FEHLER AZURE_CODE_STAND in der App passt nicht (node werkzeuge/azure_skript.js)'); process.exit(1); }
  console.log('  OK     azure/einrichten.sh enthaelt den aktuellen Funktionscode'); process.exit(0);
}
if(neu !== alt) fs.writeFileSync(SKRIPT, neu);
// erwarteten Code-Stand in die App eintragen
const HTML = path.join(W, 'Rechnungserfassung_Mobil.html'), stand = codeStand();
const hAlt = fs.readFileSync(HTML, 'utf8'), hNeu = hAlt.replace(/const AZURE_CODE_STAND = '[0-9a-f]*';/, "const AZURE_CODE_STAND = '" + stand + "';")
  .replace(/const AZURE_STAENDE = \{ (.*?) \};/, (g, l)=> l.includes("'" + stand + "'") ? g : 'const AZURE_STAENDE = { ' + l.split(', ').slice(-14).concat("'" + stand + "': '" + new Date().toISOString().slice(0, 19) + "Z'").join(', ') + ' };');   // 22.12.2026: neuer Stand mit Uhrzeit
if(!/const AZURE_CODE_STAND = '/.test(hAlt)){ console.error('AZURE_CODE_STAND fehlt in der App'); process.exit(1); }
if(hNeu !== hAlt) fs.writeFileSync(HTML, hNeu);
console.log('Azure-Skript: Funktionscode ' + (neu !== alt ? 'eingetragen' : 'unveraendert') + ', Code-Stand ' + stand);
