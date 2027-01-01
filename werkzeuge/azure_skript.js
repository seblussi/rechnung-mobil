// Der Server-Code und das Konto-Einrichtungsskript liegen seit 01.01.2027 nur noch im privaten Repo rechnung-app. Die Alpha übernimmt von dort
// nur, was sie zum Vergleichen braucht: erwarteter Code-Stand, Datum der Stände, Skript-Stand und Prüfsumme des Skripts.
// Aufruf nach jeder Server-Änderung (beide Repos nebeneinander):  node werkzeuge/azure_skript.js [Pfad zu rechnung-app]
// Danach wie immer csp_aktualisieren.py und sw_dateien.js.
const fs = require('fs'), path = require('path');
const W = path.resolve(__dirname, '..'), HTML = path.join(W, 'Rechnungserfassung_Mobil.html'), L = path.resolve(process.argv[2] || path.join(W, '..', 'rechnung-app'), 'Rechnungserfassung_Mobil.html');
if(!fs.existsSync(L)){ console.error('rechnung-app nicht gefunden (' + L + ')'); process.exit(1); }
const quelle = fs.readFileSync(L, 'utf8'), alt = fs.readFileSync(HTML, 'utf8'); let neu = alt;
for(const [re, ziel] of [[/const AZURE_CODE_STAND = ('[0-9a-f]{12}');/], [/const AZURE_STAENDE = (\{ .*? \});/], [/const AZURE_SKRIPT_STAND = (\d+);/], [/const EINR_AZURE_SHA256 = ('[0-9a-f]{64}');/, /const EINR_KONTO_SHA256 = ('[0-9a-f]*');/]]){
  const q = re.exec(quelle), z = (ziel || re).exec(neu); if(!q || !z){ console.error('nicht gefunden: ' + (ziel || re)); process.exit(1); }
  neu = neu.replace(z[0], z[0].replace(z[1], q[1]));
}
if(neu !== alt) fs.writeFileSync(HTML, neu);
console.log('Azure-Stände aus rechnung-app ' + (neu !== alt ? 'übernommen' : 'unverändert') + ', Code-Stand ' + /const AZURE_CODE_STAND = '([0-9a-f]+)'/.exec(neu)[1]);
