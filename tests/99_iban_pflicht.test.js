// Wunsch 22.12.2026: niemals eine Rechnung ohne gültige IBAN; ohne IBAN geht nur Dokumentieren. Hinweise im Assistenten unter den Knöpfen.
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }), Z = process.env.ZIEL; await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1500);
  await p.evaluate(()=>{ LS.set('seitenhilfe', false); document.querySelectorAll('.beta-overlay.aktiv').forEach((o)=> o.classList.remove('aktiv')); const x = document.getElementById('alphaPflicht'); if(x) x.remove(); });
  const setze = (iban, eigen)=> p.evaluate(([iban, eigen])=>{ const c = iniCacheLaden(); iniCacheSpeichern(Object.assign({}, c.werte, { ARZTIBAN: iban, AERZTE_IBAN: eigen || '', AERZTE_KONTOINHABER: eigen === undefined ? '' : 'Zweit' })); }, [iban, eigen]);
  const zu = async (t)=>{ await p.click('.beta-overlay.aktiv button:text-is("' + t + '")'); await p.waitForTimeout(400); };
  const gut = 'DE89 3704 0044 0532 0130 00';
  // Hinweis und Sperren
  const f = await (async ()=>{ const o = {}; for(const [n, i] of [['gut', gut], ['leer', ''], ['falsch', 'DE00 1234']]){ await setze(i); o[n] = await p.evaluate(()=>{ const x = [ibanFehlt(), ibanFehlt(true)]; ansichtMaske('pt'); x.push(!!document.querySelector('.iban-hinweis')); return x; }); } await setze('', gut); o.nurZweit = await p.evaluate(()=> [ibanFehlt(), ibanFehlt(true)]); await setze(gut, ''); o.zweitLeer = await p.evaluate(()=> ibanFehlt(true)); return o; })();
  pr('Erfassung ohne Dauerhinweis, auch wenn die IBAN fehlt (Wunsch 22.12.2026)', !f.gut[0] && !f.gut[2] && f.leer[0] && !f.leer[2] && f.falsch[0] && !f.falsch[2], f);
  const nd = await p.evaluate(()=>{ const alt = ibanFehlt; ibanFehlt = ()=> true; LS.set('nur_doku', false); const a = !!ibanHinweisHtml(); LS.set('nur_doku', true); const b = !!ibanHinweisHtml(); LS.set('nur_doku', false); ibanFehlt = alt; return [a, b]; });
  pr('Liste: Hinweis nur, wenn nicht „nur dokumentieren“ gewählt ist', nd[0] && !nd[1], nd);
  const or = await p.evaluate(()=>{ ansichtMaske('pt'); const i = document.getElementById('txtName'); i.classList.add('pflichtfeld-fehlt'); const w = document.createElement('div'); w.className = 'gkv-warn'; i.after(w); return [getComputedStyle(i).borderTopColor, getComputedStyle(w).borderTopColor]; });
  pr('Fehlendes Pflichtfeld im selben Orange wie die Hinweisbox', or[0] === or[1], or);
  pr('Rechnung an Vertretungsärzte prüft deren Konto', f.nurZweit[0] && !f.nurZweit[1] && f.zweitLeer, f);
  await setze('');
  if(Z){ await p.evaluate(()=>{ ansichtMaske('pt'); window.scrollTo(0, 0); }); await p.waitForTimeout(400); await p.screenshot({ path: Z + '/maske.png' }); }
  await p.evaluate(()=>{ window.__r = null; const fall = { werte: { txtName: 'Test, Fall' }, art: 'pt', zeitstempel: 'x' }; betaFaelleHochladen([fall]).then((x)=>{ window.__r = x; }); }); await p.waitForTimeout(400);
  const t1 = await p.evaluate(()=> (document.querySelector('.beta-overlay.aktiv') || {}).textContent || ''); if(Z) await p.screenshot({ path: Z + '/dialog.png' }); await zu('Später');
  pr('Hochladen ohne IBAN: Hinweis statt Rechnung', /erst verfügbar, wenn eine IBAN hinterlegt ist/.test(t1) && await p.evaluate(()=> Array.isArray(window.__r) && !window.__r.length), t1.slice(0, 200));
  await p.evaluate(()=>{ aerzteRechnungErstellen('Dr. X', '2026-4', []); }); await p.waitForTimeout(400);
  const t2 = await p.evaluate(()=> (document.querySelector('.beta-overlay.aktiv') || {}).textContent || ''); await zu('IBAN eintragen');
  pr('Quartalsrechnung ohne IBAN: gesperrt; „IBAN eintragen“ öffnet das Feld', /IBAN/.test(t2) && await p.evaluate(()=> einstSeite === 'bank' && document.activeElement && document.activeElement.id === 'ini_ARZTIBAN'), t2.slice(0, 100));
  const hart = await p.evaluate(async ()=>{ const v = async (g)=>{ try{ await g(); return 'KEIN FEHLER'; }catch(e){ return e.message; } }; return [await v(()=> rechnungDocxErzeugen(null, [], { art: 'pt', arzt: { iban: '' } }, 'blob')), await v(()=> aerzteDocxErzeugen(null, { arzt: { iban: 'DE12' } })), await v(()=> rechnungDocxErzeugen(null, [], {}, 'blob'))]; });
  pr('Letzte Stufe: das Erzeugen der Datei bricht ohne gültige IBAN ab', hart.every((x)=> /keine gültige IBAN/.test(x)), hart);
  // Assistent
  await p.evaluate(()=>{ LS.set('einr_aus_einst', true); einrEntwurfWeg(); ansichtEinrichtung('daten'); }); await p.waitForTimeout(500);
  await p.evaluate(()=>{ ['ARZTIBAN', 'ARZTBANKNAME', 'ARZTBIC', 'ARZTEMAIL'].forEach((k)=>{ const i = document.querySelector('[data-ini="' + k + '"]'); i.value = ''; }); document.querySelector('.einr-knoepfe .btn-primaer').click(); }); await p.waitForTimeout(400);
  const a = await p.evaluate(()=>{ const e = document.getElementById('einrDatenInfo'), k = document.querySelector('.einr-knoepfe').getBoundingClientRect(); return { t: e.textContent, unter: e.getBoundingClientRect().top - k.bottom, gelb: /gkv-warn/.test(e.className), marken: document.querySelectorAll('.einr-leer, .einr-markiert').length, sicht: e.getBoundingClientRect().bottom <= innerHeight - 90, da: !!document.querySelector('[data-ini="ARZTIBAN"]') }; });
  if(Z) await p.screenshot({ path: Z + '/einr.png' });
  pr('Assistent: IBAN und Bank Pflicht, gelbe Box unter den Knöpfen, alle Felder markiert', a.da && /E-Mail, IBAN, Bank/.test(a.t) && a.gelb && a.unter >= 8 && a.marken === 3 && a.sicht, a);
  if(await p.$('#einrNurDoku')){
    await p.click('#einrNurDoku'); await p.waitForTimeout(400); const t3 = await p.evaluate(()=> document.querySelector('.beta-overlay.aktiv').textContent); if(Z) await p.screenshot({ path: Z + '/nurdoku.png' }); await zu('Ohne Rechnungen weiter'); await p.waitForTimeout(2500);
    const n = await p.evaluate(()=> ({ weiter: !document.querySelector('[data-ini="ARZTIBAN"]'), nur: LS.get('nur_doku', false), fehlt: ibanFehlt() }));
    pr('Überspringen: nur dokumentieren, mit klarem Hinweis; Rechnungen bleiben gesperrt', /IBAN hinterlegt/.test(t3) && n.weiter && n.nur && n.fehlt, n); }
  pr('keine Skriptfehler', p.fehler.length === 0, p.fehler.slice(0, 3)); await p.context().close();
};
