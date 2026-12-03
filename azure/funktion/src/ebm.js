// EBM-Werte fuer die App (umgezogen aus der alten Weiterleitung Version 2, 03.12.2026).
// Die App darf die Seiten der KVen nicht direkt lesen (CORS). Diese Funktion holt
//   1. den Orientierungswert (Cent je Punkt) aus der aktuellen EBM-Uebersicht der KV Bayerns
//      (bundesweit gleicher Wert) samt Kontrollwert 01418 (778 Punkte -> Euro),
//   2. die regionalen Wegepauschalen 40190/40192/40220-40230 aus der neuesten Liste
//      "Regionale GOP" der KV Baden-Wuerttemberg
// und gibt nur diese Zahlen zurueck. Kein Zugangscode noetig: keine Patientendaten, nichts wird
// gespeichert. Ergebnis 12 h im Speicher (bei Fehlern 1 h). Ob die Werte uebernommen werden,
// entscheidet die App (Plausibilitaetspruefung und Rueckfrage).
// Aufruf: POST <Funktions-App>/api/ebm/werte
'use strict';

const KVB_PDF = 'https://www.kvb.de/fileadmin/kvb/Mitglieder/Abrechnung/KVB-EBM-Uebersicht-GOP.pdf';
const KVBW_SEITE = 'https://www.kvbawue.de/praxis/abrechnung-honorar/ebm-regionale-gebuehrenziffern/regionale-gop';
const KVBW_BASIS = 'https://www.kvbawue.de';
const WEGE = ['40190', '40192', '40220', '40222', '40224', '40226', '40228', '40230'];
const CACHE_MS = 12 * 3600 * 1000, CACHE_FEHLER_MS = 3600 * 1000;
const KOPF = { 'User-Agent': 'Mozilla/5.0 (Rechnungs-App; Werte-Pruefung)' };

let pdfjsLib = null;
async function pdfjs() {
  if (!pdfjsLib) pdfjsLib = await import(process.env.PDFJS_PFAD || 'pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsLib;
}
async function laden(url) {
  const r = await fetch(url, { headers: KOPF, redirect: 'follow', signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(url + ' -> HTTP ' + r.status);
  return r;
}
// Text eines PDFs (die ersten maxSeiten Seiten), Leerraum zusammengefasst
async function pdfText(daten, maxSeiten) {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(daten), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise;
  const n = Math.min(doc.numPages, maxSeiten || doc.numPages);
  let text = '';
  for (let s = 1; s <= n; s++) {
    const seite = await doc.getPage(s);
    const inhalt = await seite.getTextContent();
    text += inhalt.items.map((i) => i.str).join(' ') + ' \n ';
  }
  try { await (doc.destroy ? doc.destroy() : doc.cleanup()); } catch (e) { /* egal */ }
  return text.replace(/\s+/g, ' ');
}
const zahl = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));
const MONATE = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
// "gültig ab 01.10.2026" / "gültig ab 1. Oktober 2026" -> "2026-10-01"
function gueltigAb(text) {
  let m = /g(?:ü|ue)ltig\s+ab\s+(?:dem\s+)?(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})/i.exec(text || '');
  if (m) return m[3] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0');
  m = /g(?:ü|ue)ltig\s+ab\s+(?:dem\s+)?(\d{1,2})\.\s?([A-Za-zäÄ]+)\s+(\d{4})/i.exec(text || '');
  if (m) {
    const mo = MONATE.indexOf(m[2].toLowerCase().replace('maerz', 'märz'));
    if (mo >= 0) return m[3] + '-' + String(mo + 1).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0');
  }
  return null;
}
// Orientierungswert aus der EBM-Uebersicht (Text)
function owAusText(t) {
  const m = /(\d{1,2},\d{3,4})\s*(?:Cent|Ct\b)/i.exec(t);
  // Kontrolle: Zeile der GOP 01418 (778 Punkte) -> Euro-Betrag
  const k = /\b01418\b.{0,300}?\b778\b\s*(\d{1,3},\d{2})/.exec(t);
  return { ow: m ? Math.round(zahl(m[1]) * 1e4) / 1e6 : null, owText: m ? m[0] : null,
           owAb: gueltigAb(t), kontrolle01418: k ? zahl(k[1]) : null };
}
// Wegepauschalen aus der Liste "Regionale GOP" (Text)
function wegeAusText(t) {
  const wege = {};
  for (const g of WEGE) {
    const re = new RegExp('(^|[^0-9])' + g + '(?![0-9])', 'g');
    let m;
    while ((m = re.exec(t))) {
      const start = m.index + m[0].length;
      let fenster = t.slice(start, start + 500);
      // nur bis zur naechsten fuenfstelligen Ziffer (naechste Zeile der Tabelle)
      const naechste = /(^|[^0-9,.])\d{5}[A-Z]?(?![0-9])/.exec(fenster.slice(3));
      if (naechste) fenster = fenster.slice(0, naechste.index + 3);
      const b = /(\d{1,3},\d{2})\s*(?:€|EUR|Euro)/.exec(fenster) || /(?:€|EUR)\s*(\d{1,3},\d{2})/.exec(fenster) || /(\d{1,3},\d{2})(?![0-9])/.exec(fenster);
      if (b) { wege[g] = zahl(b[1]); break; }
    }
  }
  return { wege, wegeAb: gueltigAb(t) };
}
// neueste Liste auf der KVBW-Seite (hoechste fid) samt Linktext
function neuesteListe(html) {
  const links = [];
  const re = /href="([^"]*api-file-fetcher\?fid=(\d+)[^"]*)"[^>]*>([\s\S]{0,300}?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) links.push({ url: m[1].replace(/&amp;/g, '&'), fid: +m[2], text: m[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() });
  if (!links.length) {
    const re2 = /api-file-fetcher\?fid=(\d+)/g;
    while ((m = re2.exec(html))) links.push({ url: '/api-file-fetcher?fid=' + m[1], fid: +m[1], text: '' });
  }
  if (!links.length) return null;
  links.sort((a, b) => b.fid - a.fid);
  const l = links[0];
  return { url: /^https?:/.test(l.url) ? l.url : KVBW_BASIS + (l.url.startsWith('/') ? '' : '/') + l.url, text: l.text, fid: l.fid };
}

// abh: { herkunftListe(), laden?(url), pdfText?(daten, maxSeiten), jetzt?() } -- fuer Tests austauschbar
function erstelleEbm(abh) {
  const ld = abh.laden || laden, pt = abh.pdfText || pdfText, jetzt = abh.jetzt || Date.now;
  let cache = null;

  async function werteErmitteln() {
    const ergebnis = { abgerufen: new Date(jetzt()).toISOString(), fehler: [] };
    const [ow, wege] = await Promise.allSettled([
      (async () => owAusText(await pt(await (await ld(KVB_PDF)).arrayBuffer(), 8)))(),
      (async () => {
        const liste = neuesteListe(await (await ld(KVBW_SEITE)).text());
        if (!liste) throw new Error('Keine Liste "Regionale GOP" auf der KVBW-Seite gefunden');
        const w = wegeAusText(await pt(await (await ld(liste.url)).arrayBuffer()));
        w.wegeQuelle = 'KVBW ' + (liste.text || 'Regionale GOP') + ' (fid ' + liste.fid + ')';
        if (!w.wegeAb) w.wegeAb = gueltigAb(liste.text);
        return w;
      })()
    ]);
    if (ow.status === 'fulfilled') Object.assign(ergebnis, ow.value, { owQuelle: 'EBM-Übersicht KVB' });
    else ergebnis.fehler.push('Orientierungswert: ' + ((ow.reason && ow.reason.message) || ow.reason));
    if (wege.status === 'fulfilled') Object.assign(ergebnis, wege.value);
    else ergebnis.fehler.push('Wegepauschalen: ' + ((wege.reason && wege.reason.message) || wege.reason));
    return ergebnis;
  }

  function corsKopf(herkunft) {
    const h = abh.herkunftListe();
    return { 'Access-Control-Allow-Origin': h.includes(herkunft) ? herkunft : h[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin' };
  }

  async function handler(request, context) {
    const herkunft = request.headers.get('origin') || '';
    const cors = corsKopf(herkunft);
    if (request.method === 'OPTIONS') return { status: 204, headers: cors };
    if (!abh.herkunftListe().includes(herkunft)) return { status: 403, headers: cors, body: 'Nicht erlaubt' };
    const t = jetzt();
    try {
      if (!cache || t - cache.zeit > (cache.daten.fehler.length ? CACHE_FEHLER_MS : CACHE_MS)) cache = { zeit: t, daten: await werteErmitteln() };
      return { status: 200, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify(cache.daten) };
    } catch (e) {
      try { context.log('EBM-Werte: ' + e.message); } catch (_) { /* egal */ }
      return { status: 502, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify({ fehler: [e.message] }) };
    }
  }
  return { handler, werteErmitteln };
}

module.exports = { erstelleEbm, owAusText, wegeAusText, neuesteListe, gueltigAb, pdfText, KVB_PDF, KVBW_SEITE };
