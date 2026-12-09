// Wunsch 08.12.2026: Basis legt ohne Rückfrage einen „Tages-Dienst“ (Kalendertag 0–24) an; in Pro lassen sich die Fälle
// eines Diensts in einen anderen/neuen Dienst verschieben. Demo-Schutz: keine Konto-Aufträge, PDFs mit DEMO-Stempel.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true });
  await oeffnen(p, basis); if(appLaeuft) await appLaeuft(p);
  await p.evaluate(()=>{ LS.set('pro_stand', { stufe: 'basis', vorgabe: 'basis' }); appDiensteSpeichern([]); try{ liveDienstLeeren(); }catch(_){} });
  // Tag ohne Dienst im Fahrtenbuch: in 20 Tagen (gleiches Jahr, sonst 20 Tage zurück)
  const tag = await p.evaluate(()=>{ const h = new Date(); let d = new Date(h.getFullYear(), h.getMonth(), h.getDate() + 20); if(d.getFullYear() !== h.getFullYear()) d = new Date(h.getFullYear(), h.getMonth(), h.getDate() - 20); return liveIso(d); });
  const eintragen = (name, iso, zeit)=> p.evaluate(async ([name, iso, zeit])=>{
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso), datum = new Date(+m[1], +m[2] - 1, +m[3]);
    const r = await Promise.race([fahrtenbuchEintragen({ kat: '', name, datum, zeit, euro: 20, positionen: [{ gop: '01100', anz: 1 }] }), new Promise((res)=> setTimeout(()=> res({ haengt: true }), 20000))]);
    const dlg = document.querySelector('.beta-overlay.aktiv'); const t = dlg ? dlg.textContent.slice(0, 80) : '';
    return { r, dlg: t };
  }, [name, iso, zeit]);
  const a = await eintragen('Tagestest, Tina', tag, '10:30');
  pr('Basis: kein „Neuer Dienst“-Fenster, Tages-Dienst 0–24 angelegt', !a.r.haengt && !/Neuer Dienst/.test(a.dlg) && a.r.neuerDienst && /0-24/.test(a.r.dienst || ''), a);
  const b = await eintragen('Tagestest, Bernd', tag, '15:00');
  pr('Zweiter Fall am selben Tag: gleicher Tages-Dienst', !b.r.haengt && !b.r.neuerDienst && /0-24/.test(b.r.dienst || ''), b);
  const morgen = await p.evaluate((iso)=>{ const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return liveIso(new Date(+m[1], +m[2] - 1, +m[3] + 1)); }, tag);
  const c = await eintragen('Tagestest, Nacht', morgen, '01:00');
  pr('01:00 am Folgetag: eigener Tages-Dienst (nicht per Toleranz in den Vortag)', !c.r.haengt && c.r.neuerDienst && c.r.dienst.indexOf(morgen.split('-').reverse().join('.')) === 0, { c, morgen });
  // Pro: beide Fälle des Tages-Diensts in einen neuen Dienst 8–16 verschieben
  await p.evaluate(()=> LS.set('pro_stand', { stufe: 'pro', vorgabe: 'pro' }));
  const blatt = tag.slice(0, 4);
  const lauf = p.evaluate(async ([blatt, tag])=>{
    fbBuchCache = null; const buch = await fbBuchLaden(blatt);
    const d = buch.dienste.find((x)=> !x.lokal && x.zeileStart && liveIso(x.tag) === tag && /^0-24$/.test(fbZeitText(fbZeitParsen(x.zeitRoh) || { s: -1, e: -1 })));
    window.__tdd = !!d;
    return d ? await fbDienstVerschiebenDialog(d, buch) : 'kein Tages-Dienst';
  }, [blatt, tag]);
  await p.waitForFunction(()=> !!document.querySelector('.beta-overlay.aktiv #fbvVon'), null, { timeout: 30000 });
  const dlg = await p.evaluate(()=> ({ faelle: document.querySelectorAll('.beta-overlay.aktiv [data-fbvf]').length, text: document.querySelector('.beta-overlay.aktiv').textContent.slice(0, 300) }));
  pr('Dialog „Fälle verschieben“: beide Fälle zur Auswahl, Ziel „Neuer Dienst“', dlg.faelle === 2 && /Neuer Dienst/.test(dlg.text), dlg);
  if(process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/verschieben.png' });
  await p.evaluate(()=>{ const w = document.querySelector('.beta-overlay.aktiv'); w.querySelector('input[value="neu"]').checked = true; w.querySelector('#fbvVon').value = '8'; w.querySelector('#fbvBis').value = '16';
    [...w.querySelectorAll('button')].find((x)=> /^Verschieben$/.test(x.textContent.trim())).click(); });
  const erg = await lauf;
  await p.evaluate(()=>{ const b = [...document.querySelectorAll('.beta-overlay.aktiv button')].find((x)=> /OK|Schließen/.test(x.textContent)); if(b) b.click(); });
  const nach = await p.evaluate(async ([blatt, tag])=>{
    fbBuchCache = null; const buch = await fbBuchLaden(blatt);
    const amTag = buch.dienste.filter((x)=> !x.lokal && x.zeileStart && liveIso(x.tag) === tag).map((x)=> ({ zeit: fbZeitText(fbZeitParsen(x.zeitRoh) || { s: -1, e: -1 }), namen: x.faelle.filter((f)=> !f.pseudo && f.zeile).map((f)=> f.name) }));
    return amTag;
  }, [blatt, tag]);
  const neu = nach.find((x)=> x.zeit === '8-16'), alt = nach.find((x)=> x.zeit === '0-24');
  pr('Nach dem Verschieben: beide Fälle im neuen Dienst 8–16, Tages-Dienst leer', erg === true && neu && neu.namen.length === 2 && (!alt || !alt.namen.length), { erg, nach });
  // ---- Demo-Schutz ----
  const q = await geraet(browser, basis, { demo: true, demoSchutz: true });
  await oeffnen(q, basis); if(appLaeuft) await appLaeuft(q);
  const s = await q.evaluate(async ()=>{
    let fehler = ''; try{ await kontoAnfrage('brief', {}); }catch(e){ fehler = e.message; }
    await libSkriptLaden('lib/pdf-lib.min.js', ()=> !!window.PDFLib);
    const doc = await PDFLib.PDFDocument.create(); doc.addPage([595, 842]);
    const roh = new Blob([await doc.save()], { type: 'application/pdf' }), neu = await demoPdfStempeln(roh);
    const n = await PDFLib.PDFDocument.load(new Uint8Array(await neu.arrayBuffer()));
    return { fehler, groesser: neu.size > roh.size + 200, seiten: n.getPageCount() };
  });
  pr('Demo: Konto-Aufträge (Brief, Aufladen) gesperrt', /Demo/.test(s.fehler), s);
  pr('Demo: PDF bekommt den Stempel „DEMO – keine gültige Rechnung“', s.groesser && s.seiten === 1, s);
  pr('keine Seitenfehler', !p.fehler.length && !q.fehler.length, p.fehler.concat(q.fehler));
};
