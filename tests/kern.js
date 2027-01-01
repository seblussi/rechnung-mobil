// Der Server-Code liegt seit 01.01.2027 nur noch im privaten Repo rechnung-app. Tests, die ihn brauchen, holen ihn aus dem Nachbarordner
// (../rechnung-app) oder aus KERN=<Pfad zu kern.js>. Fehlt er (z. B. im Prüflauf bei GitHub), überspringt tests/lauf.js diese Dateien.
const fs = require('fs'), path = require('path');
const K = process.env.KERN || path.join(__dirname, '..', '..', 'rechnung-app', 'azure', 'funktion', 'src', 'kern.js');
module.exports = fs.existsSync(K) ? require(K) : { fehlt: true };
