// Wunsch 05.12.2026: Hinweise auf Zahlungs-Ereignisse (SEPA eingegangen/abgelehnt, Rücklastschrift, Erstattung) einmal beim Öffnen
const { geraet, oeffnen } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const B = process.env.BILDER;
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); await p.waitForTimeout(800);
  const r = await p.evaluate(()=>{
    LS.set('konto_gesehen', null);
    const s = { buchungen: [ { id: 'a-alt', art: 'aufladung', betrag: 2000, zeit: '2026-12-01T10:00:00Z', status: 'ok' } ] };
    const erst = kontoNeuigkeiten(s);   // erstes Mal: nur merken
    s.buchungen.unshift({ id: 'u-1', art: 'sepa-unterwegs', betrag: 0, gesperrt: 1500, zeit: '2026-12-05T10:00:00Z', status: 'unterwegs', test: true });
    const unterwegs = kontoNeuigkeiten(s);   // „unterwegs“ allein: kein Hinweis (kam schon bei der Rückkehr)
    s.buchungen[0] = Object.assign({}, s.buchungen[0], { status: 'fehlgeschlagen' });
    s.buchungen.unshift({ id: 'a-neu', art: 'aufladung', betrag: 1500, zeit: '2026-12-05T11:00:00Z', status: 'ok', test: true });
    s.buchungen.unshift({ id: 'r-1', art: 'rueckbuchung', betrag: -1500, zeit: '2026-12-05T12:00:00Z', status: 'ok' });
    const neu = kontoNeuigkeiten(s);
    const nochmal = kontoNeuigkeiten(s);
    return { erst, unterwegs, neu, nochmal };
  });
  pr('beim ersten Mal nur gemerkt, kein Hinweis', r.erst.length === 0, r.erst);
  pr('„unterwegs“ allein löst keinen Hinweis aus', r.unterwegs.length === 0, r.unterwegs);
  const txt = r.neu.map((x)=> x.text).join(' | ');
  pr('abgelehnte SEPA-Lastschrift, Gutschrift und Rücklastschrift werden gemeldet', r.neu.length === 3 && /SEPA-Lastschrift über 15,00 € wurde von der Bank abgelehnt \(Test\)/.test(txt) && /Gutschrift über 15,00 € ist eingegangen/.test(txt) && /15,00 € wurden von deinem Guthaben zurückgebucht/.test(txt) && r.neu.filter((x)=> x.ernst).length === 2, r.neu);
  pr('jedes Ereignis nur einmal', r.nochmal.length === 0, r.nochmal);
  // Anzeige: ernste Hinweise als Meldung
  await p.evaluate(()=>{ LS.set('konto_gesehen', { ids: [] }); kontoNeuigkeitenZeigen({ buchungen: [ { id: 'u-2', art: 'sepa-unterwegs', gesperrt: 2500, zeit: '2026-12-05T10:00:00Z', status: 'fehlgeschlagen', test: true } ] }); });
  await p.waitForSelector('.beta-overlay.aktiv', { timeout: 5000 }).catch(()=>{});
  const m = await p.evaluate(()=> (document.querySelector('.beta-overlay.aktiv') || {}).textContent || '');
  pr('abgelehnte Lastschrift erscheint als Meldung „Guthabenkonto“', /Guthabenkonto/.test(m) && /25,00 € wurde von der Bank abgelehnt/.test(m), m.slice(0, 300));
  if(B) await p.screenshot({ path: B + '/konto_hinweis_abgelehnt.png' });
  // Wunsch 06.12.2026: „unterwegs“ orange, „fehlgeschlagen“ rot rechts in der Betragsspalte
  await p.evaluate(()=>{ try{ betaOverlay.schliessen(); }catch(_){} LS.set('konto_gesehen', null);
    const s = { guthaben: 7205, testmodus: true, zahlarten: ['stripe'], preise: { brief: 295, seite: 20, inklusiveSeiten: 1 }, auto: { an: false }, betraege: [1500, 2500, 5000],
      buchungen: [ { id: 'u-3', art: 'sepa-unterwegs', betrag: 0, gesperrt: 1500, zeit: '2026-12-06T09:00:00Z', status: 'unterwegs', test: true },
        { id: 'u-2', art: 'sepa-unterwegs', betrag: 0, gesperrt: 1500, zeit: '2026-12-06T08:00:00Z', status: 'fehlgeschlagen', test: true },
        { id: 'a-2', art: 'aufladung', betrag: 2500, zeit: '2026-12-05T20:00:00Z', status: 'ok', test: true, auto: true },
        { id: 'a-1', art: 'aufladung', betrag: 1500, zeit: '2026-12-05T08:00:00Z', status: 'ok', test: true } ] };
    window.kontoAnfrage = async ()=> JSON.parse(JSON.stringify(s)); LS.set('konto_vorschau', false); LS.set('konto_server', true);
    ansichtKontoEcht({}); });
  await p.waitForSelector('.kt-unterwegs', { timeout: 8000 }).catch(()=>{});
  const f = await p.evaluate(()=>{ const u = document.querySelector('.kt-unterwegs'), x = document.querySelector('.kt-fehl');
    return { u: u && u.textContent, uf: u && getComputedStyle(u).color, x: x && x.textContent, xf: x && getComputedStyle(x).color, zeile: x && x.closest('.kt-r').textContent }; });
  pr('Bewegungen: „unterwegs“ orange und „fehlgeschlagen“ rot in der Betragsspalte', f.u === 'unterwegs' && f.uf === 'rgb(138, 90, 0)' && f.x === 'fehlgeschlagen' && f.xf === 'rgb(160, 30, 30)' && /nichts gutgeschrieben, nichts abgebucht/.test(f.zeile), f);
  if(B){ await p.evaluate(()=>{ const k = [...document.querySelectorAll('.kt-t')].find((x)=> /Bewegungen/.test(x.textContent)); if(k){ k.scrollIntoView(); window.scrollBy(0, -120); } }); await p.waitForTimeout(200); await p.screenshot({ path: B + '/konto_unterwegs_farben.png' }); await p.evaluate(()=> document.body.classList.add('dunkel')); await p.waitForTimeout(150); await p.screenshot({ path: B + '/konto_unterwegs_dunkel.png' }); await p.evaluate(()=> document.body.classList.remove('dunkel')); }
  // Wunsch 06.12.2026: automatische Aufladung als solche benannt
  const auto = await p.evaluate(()=> [...document.querySelectorAll('.kt-r')].map((r)=> r.textContent).find((t)=> /\+25,00/.test(t)) || '');
  pr('Bewegungen: „Automatische Aufladung (Test)“', /^Automatische Aufladung \(Test\)/.test(auto), auto);
  // Wunsch 06.12.2026: nach echtem Versand Briefkasten-Animation „Brief ist unterwegs“ (statt Geld-Animation)
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); ansichtStart(); try{ betaOverlay.schliessen(); }catch(_){} briefEingeworfenZeigen(); }); await p.waitForTimeout(1500);
  const ein = await p.evaluate(()=>{ const z = document.querySelector('.brief-ein'); return z ? { t: z.textContent, sichtbar: getComputedStyle(z.querySelector('b')).opacity > 0.9, geld: !!document.querySelector('.konto-abbuchung') } : null; });
  if(B) await p.screenshot({ path: B + '/brief_unterwegs.png' });
  await p.waitForTimeout(1500);
  const weg = await p.evaluate(()=> !document.querySelector('.brief-ein'));
  pr('Briefkasten-Animation „Brief ist unterwegs“, verschwindet von selbst', ein && ein.t === 'Brief ist unterwegs' && ein.sichtbar && !ein.geld && weg, { ein, weg });
  pr('keine Seitenfehler', !p.fehler.length && !p.csp.length, { f: p.fehler, csp: p.csp });
};
