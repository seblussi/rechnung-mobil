#!/usr/bin/env node
// Prueft die eingebauten Fremdbibliotheken (lib/bibliotheken.json) auf bekannte Sicherheitsluecken (OSV, osv.dev)
// und auf neuere Versionen (npm). Wunsch 18.12.2026. Aufruf: node werkzeuge/bibliotheken_pruefen.js [--markdown]
// Rueckgabe: 0 = keine bekannte Luecke, 1 = mindestens eine Luecke, 2 = Pruefung nicht moeglich.
const fs = require('fs'), path = require('path');
const md = process.argv.includes('--markdown');
const liste = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'lib', 'bibliotheken.json'), 'utf8')).liste;
const vgl = (a, b)=>{ const x = String(a).split(/[.-]/).map(Number), y = String(b).split(/[.-]/).map(Number); for(let i = 0; i < 3; i++){ if((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };
async function json(url, opt){ const r = await fetch(url, opt); if(!r.ok) throw new Error(url + ' -> ' + r.status); return r.json(); }
(async ()=>{
  let luecken = 0; const zeilen = [];
  try{
    const osv = await json('https://api.osv.dev/v1/querybatch', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queries: liste.map((b)=> ({ package: { name: b.npm, ecosystem: 'npm' }, version: b.version })) }) });
    for(let i = 0; i < liste.length; i++){
      const b = liste[i], alle = ((osv.results[i] || {}).vulns || []).map((v)=> v.id), beh = b.behoben_in || {};
      const ids = alle.filter((id)=> !(beh[id] && vgl(b.version, beh[id]) >= 0)), erledigt = alle.filter((id)=> !ids.includes(id));
      let neu = '?'; try{ neu = (await json('https://registry.npmjs.org/' + encodeURIComponent(b.npm) + '/latest')).version; }catch(_){}
      const alt = neu !== '?' && vgl(neu, b.version) > 0;
      luecken += ids.length;
      zeilen.push({ b, ids, neu, alt, erledigt });
    }
  }catch(e){ console.error('Prüfung nicht möglich: ' + e.message); process.exit(2); }
  if(md){
    console.log('| Bibliothek | eingebaut | neueste (npm) | bekannte Lücken |\n|---|---|---|---|');
    for(const z of zeilen) console.log('| ' + z.b.name + ' | ' + z.b.version + ' | ' + z.neu + (z.alt ? ' ⬆' : '') + ' | ' + (z.ids.length ? z.ids.map((id)=> '[' + id + '](https://osv.dev/vulnerability/' + id + ')').join(', ') : 'keine') + (z.erledigt.length ? ' (behoben: ' + z.erledigt.join(', ') + ')' : '') + ' |');
  }else{
    for(const z of zeilen) console.log((z.ids.length ? 'LÜCKE ' : z.alt ? 'NEU   ' : 'OK    ') + z.b.name.padEnd(22) + ' ' + z.b.version.padEnd(10) + ' neueste ' + String(z.neu).padEnd(10) + (z.ids.length ? ' ' + z.ids.join(', ') : '') + (z.erledigt.length ? ' (in dieser Version behoben: ' + z.erledigt.join(', ') + ')' : ''));
  }
  console.log(luecken ? '\n' + luecken + ' bekannte Lücke(n) – bitte Bibliothek aktualisieren.' : '\nKeine bekannten Lücken.');
  process.exit(luecken ? 1 : 0);
})();
