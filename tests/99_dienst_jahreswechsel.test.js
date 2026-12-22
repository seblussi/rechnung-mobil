// Wunsch 22.12.2026: einen Dienst rund um Silvester in das Fahrtenbuch des anderen Jahres verschieben
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await oeffnen(p, basis); await appLaeuft(p); await p.waitForTimeout(1200);
  const lauf = (von, nach, wahl)=> p.evaluate(async ([von, nach, wahl])=>{
    const demo = window.DEMO_MODUS; window.DEMO_MODUS = false; const tok0 = msGraphTokenHolen; msGraphTokenHolen = async ()=> 'demo'; const meld = []; const m0 = betaOverlay.meldung; betaOverlay.meldung = async (t)=>{ meld.push(t); };
    const lies = async (j)=>{ const kx = await fbKontext(null); if(!kx.info.blaetter.includes(j)) return null; const f = await fbLesen(null, kx, j); f.info = kx.info; return f; };
    const bild = (f)=> f.daten.bloecke.map((b)=> { const z = fbBlockZeitraum(b), r = f.werte.slice(b.zeileStart - 1, b.zeileEnde); return { t: +z.von, tag: b.datumText, zeit: String(b.zeitRoh), arzt: b.arzt, z1: b.zeileStart, z2: b.zeileEnde,
      namen: r.map((x)=> String(x[3] || '') + '|' + String(x[4] || '')).join(';'), ziff: r.map((x)=> x.slice(5, 32).map((y)=> y == null ? '' : y).join(',')).join(';'), uhr: r.map((x)=> [x[44], x[45], x[46]].map((y)=> y == null ? '' : y).join('/')).join(';'), eur: r.map((x)=> Number(x[32]) || 0) }; });
    const fuss = async (f)=>{ const L = f.daten.bloecke[f.daten.bloecke.length - 1].zeileEnde, r = await gx(f.token, 'GET', f.blattUrl + "/range(address='A" + (L + 1) + ':AQ' + (L + 12) + "')?$select=formulas,values"); return { L, f: r.formulas.flat().filter((x)=> typeof x === 'string' && x[0] === '='), ref: r.values.flat().some((x)=> /#REF|#BEZUG/.test(String(x))) }; };
    const A0 = await lies(von), Z0 = await lies(nach), a0 = bild(A0), z0 = Z0 ? bild(Z0) : [];
    const b = wahl === 'letzter' ? a0[a0.length - 1] : a0.find((x)=> new Date(x.t).getMonth() === 0) || a0[0], t = new Date(b.t), z = fbZeitParsen(b.zeit), za = fbDienstartZerlegen(A0.daten.bloecke.find((x)=> x.zeileStart === b.z1).dienstart);
    // ein GKV-Fall dieses Diensts in der App
    const i = b.namen.split(';').findIndex((x)=> /^[^|]+\|$/.test(x) && !/pseudo/i.test(x)), gname = i >= 0 ? b.namen.split(';')[i].split('|')[0] : '';
    const alle = gkvFaelleLaden().filter((x)=> x.id !== 'test-jw'); if(gname) alle.push({ id: 'test-jw', name: gname, datum: liveIso(t), zeit: '', status: 'eingetragen', blatt: von, zeile: b.z1 + i, euro: 1, positionen: [] }); gkvFaelleSpeichern(alle);
    const alt = { datum: liveIso(t), von: appStdZuUhr(z.s), bis: appStdZuUhr(z.e), art: za.art, schicht: za.schicht, arzt: b.arzt, letzter: true };
    const ziel = wahl === 'letzter' ? nach + '-01-01' : nach + '-12-31';
    const ok = await fbLetzteSpeichern(alt, Object.assign({}, alt, { datum: ziel }));
    const A1 = await lies(von), Z1 = await lies(nach), a1 = bild(A1), z1 = bild(Z1), neu = z1.find((x)=> x.tag === ziel.split('-').reverse().join('.') && x.zeit === fbZeitText(z));
    const g = gkvFaelleLaden().find((x)=> x.id === 'test-jw'); const kern = (l)=> JSON.stringify(l.map((x)=> [x.tag, x.zeit, x.arzt, x.namen, x.ziff, x.uhr, x.eur]));
    // gleicher Dienst noch einmal: abgelehnt, nichts geaendert
    const aus = { ok, meld, n: [a0.length, a1.length, z0.length, z1.length], ohne: kern(a0.filter((x)=> x !== b)) === kern(a1), rest: kern(z0) === kern(z1.filter((x)=> x !== neu)), da: !!neu, inhalt: !!neu && neu.namen === b.namen && neu.ziff === b.ziff && neu.uhr === b.uhr && neu.arzt === b.arzt,
      eur: neu && neu.eur, eur0: b.eur, sortiert: z1.every((x, i)=> !i || x.t >= z1[i - 1].t), g: g && { blatt: g.blatt, passt: !!neu && g.zeile === neu.z1 + i }, gname, zeilen: b.z2 - b.z1 + 1, fA: await fuss(A1), fZ: await fuss(Z1), blaetter: Z1.info.blaetter };
    msGraphTokenHolen = tok0; betaOverlay.meldung = m0; window.DEMO_MODUS = demo; return aus; }, [von, nach, wahl]);
  const jahre = await p.evaluate(async ()=> (await fbKontext(null)).info.blaetter); const J = jahre[jahre.length - 1], V = jahre[jahre.length - 2], N = String(+J + 1);
  const bereich = (x)=> x.f.every((f)=> [...f.matchAll(/[A-Z]+\$?5:\$?[A-Z]+\$?(\d+)/g)].every((m)=> +m[1] === x.L)) && !x.ref;
  const pruefe = (was, r)=>{
    pr(was + ': verschoben, im alten Jahr weg, im neuen da', r.ok === true && !r.meld.length && r.n[1] === r.n[0] - 1 && r.n[3] === r.n[2] + 1 && r.da, { ok: r.ok, meld: r.meld, n: r.n });
    pr(was + ': alle Zeilen mit Namen, Ziffern, Uhrzeiten und Arzt übernommen', r.inhalt, r.zeilen);
    pr(was + ': übrige Dienste beider Jahre unverändert und in Reihenfolge', r.ohne && r.rest && r.sortiert, [r.ohne, r.rest, r.sortiert]);
    pr(was + ': Summen unter den Diensten reichen genau bis zur letzten Zeile', bereich(r.fA) && bereich(r.fZ), { a: r.fA, z: r.fZ });
    if(r.gname) pr(was + ': GKV-Fall in der App zeigt auf das neue Blatt und die richtige Zeile', r.g && r.g.blatt !== undefined && r.g.passt, r.g);
  };
  if(V){ pruefe(V + ' → ' + J, await lauf(V, J, 'letzter')); pruefe(J + ' → ' + V, await lauf(J, V, 'januar')); }
  const r3 = await lauf(J, N, 'letzter'); pruefe(J + ' → ' + N + ' (Blatt fehlte noch)', r3); pr('Neues Jahresblatt angelegt', r3.blaetter.includes(N), r3.blaetter);
  pr('keine Skriptfehler', !p.fehler.length, p.fehler.slice(0, 3)); await p.context().close();
};
