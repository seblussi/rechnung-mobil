// Azure-Anbindung der Weiterleitung (Version 7). Die Logik steht in ../kern.js.
'use strict';
const { app } = require('@azure/functions');
const https = require('https');
const { erstelleKern } = require('../kern');

// LetterXpress-Guthaben des Betreiberkontos (nur fuer die Statistik): GET mit JSON-Inhalt
function lxpGuthaben(inhalt) {
  return new Promise((ok, fehler) => {
    const body = JSON.stringify(inhalt);
    const req = https.request('https://api.letterxpress.de/v3/balance', {
      method: 'GET', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'Content-Length': Buffer.byteLength(body) }, timeout: 15000
    }, (res) => {
      let t = ''; res.setEncoding('utf8'); res.on('data', (d) => { t += d; });
      res.on('end', () => { try { const j = JSON.parse(t); ok(j && j.data ? j.data : j); } catch (e) { fehler(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('Zeitueberschreitung')));
    req.on('error', fehler);
    req.end(body);
  });
}

const kern = erstelleKern({
  env: process.env,
  speicher: () => process.env.KONTO_SPEICHER ? require('../speicher').tabelle(process.env.KONTO_SPEICHER, 'buchungen') : null,
  probeSpeicher: () => process.env.KONTO_SPEICHER ? require('../speicher').tabelle(process.env.KONTO_SPEICHER, 'buchungenprobe') : null,   // nur fuer die Notfalluebung
  zugriffe: () => process.env.KONTO_SPEICHER ? require('../speicher').tabelle(process.env.KONTO_SPEICHER, 'zugriffe') : null,
  ablage: process.env.KONTO_SPEICHER ? require('../speicher').ablage(process.env.KONTO_SPEICHER) : null,   // eigene Karte und AED-Bestand
  lxpGuthaben
});

app.http('lxp', { methods: ['POST', 'OPTIONS'], authLevel: 'anonymous', route: 'v3/{*pfad}', handler: kern.lxp });
app.http('konto', { methods: ['POST', 'OPTIONS'], authLevel: 'anonymous', route: 'konto/{aktion}', handler: kern.konto });
app.http('karte', { methods: ['GET', 'POST', 'OPTIONS'], authLevel: 'anonymous', route: 'karte/{*pfad}', handler: kern.karte });   // Karten und AED, 01.01.2027: ohne Code, ohne Protokoll
app.http('umfrage', { methods: ['POST'], authLevel: 'anonymous', route: 'umfrage', handler: kern.umfrage });   // Google Apps Script der Umfrage, eigener Schluessel
app.http('zurueck', { methods: ['GET'], authLevel: 'anonymous', route: 'zurueck', handler: kern.zurueckSeite });
app.http('stripe', { methods: ['POST'], authLevel: 'anonymous', route: 'stripe/webhook', handler: kern.stripeWebhook });
app.http('paypal', { methods: ['POST'], authLevel: 'anonymous', route: 'paypal/webhook', handler: kern.paypalWebhook });

// EBM-Werte (Orientierungswert, Wegepauschalen KVBW) -- ohne Zugangscode, keine personenbezogenen Daten
const ebm = require('../ebm').erstelleEbm({ herkunftListe: () => String(process.env.ERLAUBTE_HERKUNFT || 'https://seblussi.github.io').split(',').map((s) => s.trim()).filter(Boolean).concat(['https://localhost', 'capacitor://localhost']) });
app.http('ebm', { methods: ['POST', 'OPTIONS'], authLevel: 'anonymous', route: 'ebm/werte', handler: ebm.handler });

// alle 10 Minuten: neue Deutschlandkarte abholen (hoechstens 6 Teile je Lauf) und AED-Bestand erneuern (hoechstens zwei Felder) (01.01.2027)
app.timer('kartenbestand', { schedule: '0 */10 * * * *', handler: async (_t, context) => {
  try { await kern.kartePflegen((t) => context.log(t)); } catch (e) { context.log('Karte: Fehler'); }
  try { await kern.aedPflegen((t) => context.log(t)); } catch (e) { context.log('AED-Bestand: Fehler'); }
} });

// taeglich 03:30 UTC: Zugriffsprotokoll aelter als 14 Tage loeschen, Einzeldaten inaktiver Pseudonyme (24 Monate) in Monatssummen, Sicherung der Buchungen
app.timer('sicherung', {
  schedule: '0 30 3 * * *',
  handler: async (_t, context) => {
    if (!process.env.KONTO_SPEICHER) return;
    try { await kern.zugriffeAufraeumen(); } catch (e) { context.log('Zugriffe: Aufraeumen fehlgeschlagen'); }
    try { await kern.statistikAufraeumen((t) => context.log(t)); } catch (e) { context.log('Statistik: Aufraeumen fehlgeschlagen'); }
    try { await kern.abosGesperrterStoppen((t) => context.log(t)); } catch (e) { context.log('Abo: Stoppen gesperrter Konten fehlgeschlagen'); }
    try { await kern.sperrfristErinnern((t) => context.log(t)); } catch (e) { context.log('Sperrfrist: Erinnerung fehlgeschlagen'); }
    try { await kern.kontrolleErinnern((t) => context.log(t)); } catch (e) { context.log('Sicherheitskontrolle: Erinnerung fehlgeschlagen'); }
    try { await kern.karteWaechter((t) => context.log(t)); } catch (e) { context.log('Karte: Pruefung fehlgeschlagen'); }
    try { await kern.kartenKostenWarnen((t) => context.log(t)); } catch (e) { context.log('Karten: Kostenwarnung fehlgeschlagen'); }
    try { await kern.naechtlicheKopie((t) => context.log(t)); } catch (e) { context.log('Naechtliche Kopie fehlgeschlagen'); }
    try { await kern.aboPaypalVerlaengern((t) => context.log(t)); } catch (e) { context.log('PayPal-Abo: Verlaengerung fehlgeschlagen'); }
    try {
      const sp = require('../speicher');
      const alle = await sp.tabelle(process.env.KONTO_SPEICHER, 'buchungen').alle();
      await sp.sichern(process.env.KONTO_SPEICHER, alle.map(({ etag, timestamp, ...e }) => e), Date.now());
    } catch (e) { context.log('Sicherung fehlgeschlagen'); }
  }
});
