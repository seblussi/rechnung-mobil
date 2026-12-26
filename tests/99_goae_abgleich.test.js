// 26.12.2026: Abgleich mit der GOÄ – neben Nr. 51 nur halbe Zuschläge E bis H, E nicht neben 100/101, Hinweis zu § 8 Abs. 3
const { geraet, oeffnen, appLaeuft } = require('./hilfe');
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await oeffnen(p, basis); await appLaeuft(p);
  const o = await p.evaluate(()=>{ const alle = betaKatalogFlach('pt'), F = alle.find((x)=> x.ziffer === 'F'), E51 = { ziffer: 'EIGX51', eigene: true, anzeigeZiffer: '51', faktor: 2.3, betrag: 33.52, punkte: 250 };
    const d1 = betaDetailsVervollstaendigen('pt', new Set(['F', 'EIGX51']), {}, alle.concat(E51)), d2 = betaDetailsVervollstaendigen('pt', new Set(['F', '50']), {}, alle), ls = betaKatalogFlach('ls'), z = (n)=> ls.find((x)=> x.ziffer === n);
    return { halb: betaEffektivBetrag('pt', F, d1), voll: betaEffektivBetrag('pt', F, d2), e: betaGoaeKonflikte(z('E'), [z('101')]).length, f: betaGoaeKonflikte(z('F'), [z('101')]).length }; });
  pr('Neben Nr. 51 halber, neben Nr. 50 voller Zuschlag', o.halb === 7.58 && o.voll === 15.15, o);
  pr('Zuschlag E neben der Leichenschau gesperrt, F nicht', o.e === 1 && o.f === 0, o);
};
