#!/usr/bin/env node
// Packt den Funktionscode aus azure/funktion/ fuer den GitHub-Ablauf "Weiterleitung einspielen" (weiterleitung.yml):
// legt ihn samt stand.js in den angegebenen Ordner und gibt den Code-Stand aus (gleiche Rechnung wie werkzeuge/azure_skript.js).
//   node werkzeuge/azure_paket.js            nur den Code-Stand ausgeben
//   node werkzeuge/azure_paket.js <Ordner>   zusaetzlich Dateien ablegen
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const QUELLE = path.resolve(__dirname, '..', 'azure', 'funktion');
const dateien = (dir, vor)=> fs.readdirSync(dir, { withFileTypes: true }).sort((a, b)=> a.name.localeCompare(b.name)).flatMap((e)=> e.isDirectory() ? dateien(path.join(dir, e.name), vor + e.name + '/') : [vor + e.name]);
const h = crypto.createHash('sha256'), liste = dateien(QUELLE, '');
for(const d of liste) h.update(d + '\0' + fs.readFileSync(path.join(QUELLE, d), 'utf8') + '\0');
const stand = h.digest('hex').slice(0, 12), ziel = process.argv[2];
if(ziel){
  for(const d of liste){ fs.mkdirSync(path.dirname(path.join(ziel, d)), { recursive: true }); fs.copyFileSync(path.join(QUELLE, d), path.join(ziel, d)); }
  fs.writeFileSync(path.join(ziel, 'src', 'stand.js'), "// erzeugt von werkzeuge/azure_paket.js\nmodule.exports = { code: '" + stand + "' };\n");
}
console.log(stand);
