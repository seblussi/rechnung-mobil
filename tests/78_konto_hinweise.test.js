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
  pr('keine Seitenfehler', !p.fehler.length && !p.csp.length, { f: p.fehler, csp: p.csp });
};
