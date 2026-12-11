// Wunsch 11.12.2026: Hilfe der Rechnungsverwaltung – neue Texte; letzter Schritt zeigt eine normale Rechnung mit
// gesetztem Haken und der Leiste mit den Optionen; danach ist der Haken wieder weg.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); try{ betaOverlay.schliessen(); }catch(_){} ansichtRechnungenGesamt(false); });
  await p.waitForSelector('#gesamtListe .wisch-huelle[data-key] .chk', { timeout: 30000 });
  await p.waitForTimeout(800);
  await p.evaluate(()=>{ LS.set('seitenhilfe', true); seitenhilfeZeigen('verwaltung'); });
  await p.waitForSelector('#tourBlase', { timeout: 10000 });
  let texte = [];
  for(let i = 0; i < 10; i++){
    const t = await p.evaluate(()=> ({ titel: document.querySelector('#tourBlase .tour-titel').textContent, text: document.querySelector('#tourBlase .tour-text').textContent, zahl: document.querySelector('#tourBlase .tour-zahl').textContent, letzter: document.querySelector('#tourBlase .tour-weiter').textContent === 'Fertig' }));
    texte.push(t);
    if(t.titel === 'Offene Rechnungen' && B){ await p.waitForTimeout(900); await p.screenshot({ path: B + '/hilfe_offene.png' }); }
    if(t.letzter) break;
    await p.click('#tourBlase .tour-weiter'); await p.waitForTimeout(500);
  }
  await p.waitForTimeout(900);
  const off = texte.find(t=> t.titel === 'Offene Rechnungen') || {}, alle = texte[texte.length - 1];
  pr('Offene Rechnungen: neuer Text', /Listet als noch nicht bezahlt markierte Rechnungen auf\. Mit wenigen Klicks Erinnerung schicken\./.test(off.text || ''), off);
  const z = await p.evaluate(()=>{ const r = tourVerwZeile(); return { haken: !!(r && r.querySelector('.chk').checked), leiste: !!document.querySelector('.gesamt-aktionen') && getComputedStyle(document.querySelector('.gesamt-aktionen')).display !== 'none', unter: r ? r.classList.contains('unter') : null, lokal: r ? !!r.dataset.lokal : null }; });
  pr('Letzter Schritt: normale Rechnung, Haken gesetzt, Leiste sichtbar, neuer Text', alle.titel === 'Alle Rechnungen' && /Markierte Fälle öffnet ein Optionsmenü\. Nach links wischen löscht\./.test(alle.text) && z.haken && z.leiste && z.lokal === false, { alle, z });
  if(B) await p.screenshot({ path: B + '/hilfe_alle.png' });
  await p.click('#tourBlase .tour-weiter'); await p.waitForTimeout(500);
  const n = await p.evaluate(()=> ({ tour: !!document.getElementById('tourBlase'), haken: document.querySelectorAll('#gesamtListe .chk:checked').length }));
  pr('Nach „Fertig“: Haken wieder weg', !n.tour && n.haken === 0, n);
  // Wunsch 11.12.2026: Ergebnisfenster nach mehreren Rechnungen -> „Alle als Brief senden“
  await p.evaluate(()=>{
    const ziel = betaZiel(), pdf = new Blob(['%PDF'], { type: 'application/pdf' });
    window.__alle = null; window.betaBriefeVersenden = async (liste)=>{ window.__alle = liste.map(e=> e.renu); return { gesendet: liste.slice(), fehler: [] }; };
    const erg = ['Wimmerforth, Hugo', 'Gänsewein, Liesel', 'Plumpsack, Erna'].map((n, i)=> ({ anzeige: n, name: (141 + i) + '-XX261211', renu: 'XX261211-' + (141 + i), ziel, typ: 'ORIG', summe: 100 + i, zeile: 142 + i, neu: true, pdfBlob: pdf }));
    betaOverlay.zeigen('Rechnungen'); betaErgebnisseZeigen(erg, ziel);
  });
  await p.waitForSelector('[data-erg="alle"]', { timeout: 10000 });
  if(B) await p.screenshot({ path: B + '/alle_briefe.png' });
  await p.click('[data-erg="alle"]'); await p.waitForTimeout(600);
  const ab = await p.evaluate(()=> ({ alle: window.__alle, knopf: document.querySelector('[data-erg="alle"]').textContent, einzeln: [...document.querySelectorAll('[data-erg="lxp"]')].map(b=> b.textContent) }));
  pr('„Alle 3 als Brief senden“: alle drei übergeben, jede Zeile als verschickt markiert', (ab.alle || []).length === 3 && /3 Briefe verschickt/.test(ab.knopf) && ab.einzeln.every(t=> /verschickt/.test(t)), ab);
  try{ await p.evaluate(()=> betaOverlay.schliessen()); }catch(_){}
  pr('keine Seitenfehler', !p.fehler.length, p.fehler);
};
