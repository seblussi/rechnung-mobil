// Service Worker: Offline-Betrieb und Updates (Sicherheitsbericht L11).
//
// Grundsatz: Die App läuft immer aus EINEM vollständigen, zusammengehörigen Stand.
//  - Installieren: Alle Dateien der festen Liste (DATEIEN) werden frisch vom Server geladen und gegen ihre
//    SHA-256-Prüfsumme geprüft. Fehlt eine Datei oder passt eine Prüfsumme nicht (abgebrochene Verbindung, Server
//    liefert gerade noch alte Dateien), schlägt die Installation fehl: Der bisherige Stand bleibt unverändert aktiv,
//    der Browser versucht es beim nächsten Start erneut. Es gibt keine halben oder gemischten Stände mehr.
//  - Umschalten: Eine fertig geladene neue Version wartet. Die Seite zeigt „Update verfügbar“ und schaltet auf Klick
//    um (bzw. von selbst direkt nach dem Start, solange noch nichts bedient wurde).
//  - Ausliefern: Dateien der Liste kommen immer aus dem Cache dieser Version (auch online).
//  - Microsoft-Anmeldung/Graph und Kartendienste laufen nie über den Cache; nur GET-Anfragen werden behandelt.
//
// Bei JEDER Veröffentlichung: CACHE_NAME erhöhen und danach „node werkzeuge/sw_dateien.js“ ausführen (trägt die
// Prüfsummen ein; tests/statisch.js prüft das). Neue Dateien der App hier in DATEIEN aufnehmen.
const CACHE_NAME = 'rechnungserfassung-v774';
const CACHE_PRAEFIX = CACHE_NAME.replace(/\d+$/, '');   // alle Versionen dieser App: gleicher Anfang, andere Nummer
// Pflicht-Update (Wunsch 03.12.2026): Nummer (aus CACHE_NAME) der letzten Veröffentlichung, ohne die nicht weitergearbeitet
// werden darf -- z. B. neuer Orientierungswert, neue Wegepauschalen, geänderter EBM-/GOÄ-Katalog oder GOÄ-Punktwert.
// Läuft auf einem Gerät eine ältere Version, sperrt die App, sobald dieses Update geladen ist: nur „Jetzt aktualisieren“.
// 0 = keine Pflicht. Für eine solche Veröffentlichung: PFLICHT_AB = die neue Nummer aus CACHE_NAME, PFLICHT_GRUND kurz
// (wird angezeigt). Bei späteren normalen Veröffentlichungen beides stehen lassen: wer die Pflicht-Version übersprungen
// hat, muss trotzdem aktualisieren.
const PFLICHT_AB = 723;
const PFLICHT_GRUND = 'Das Wegegeld bei Nacht wird jetzt richtig berechnet (20 bis 8 Uhr).';
const VERSION_NR = Number((CACHE_NAME.match(/\d+$/) || [0])[0]);
const DATEIEN = {
// >>> DATEIEN (Prüfsummen erzeugt von werkzeuge/sw_dateien.js – nicht von Hand ändern)
  './Rechnungserfassung_Mobil.html': 'RboiDf9DY0IynbeIxsMXrqXUer/Vdo2AXIHpaGtuK+U=',
  './manifest.json': 'skI09QE6Jqh8wExuuXhN1Vz15ZwUgal71TWmUp1mqlI=',
  './': '5qS5SiWGqv7Q3X4vxXycNartxUvPx4swuJsc0mTFh+U=',
  './lib/msal/msal-browser.min.js': 'ed29shqACCY5dE5sUU1KTF91n0KHDceUrU9vvl1FfCA=',
  './lib/jszip.min.js': 'f4ObLUaIuEXBBev10vmAMHX5HqD+cr2qwXbDoE3T0sE=',
  './lib/pdfjs/pdf.min.mjs': 'UirSyDvIoAEOfwzGDQiSt3yNK/LJcC3BIogxHZQnD0I=',
  './lib/pdfjs/pdf.worker.min.mjs': 'tMg1Pe0NiNLiAJV0op604MP/fpQuzfUe9fcVZqlmfzE=',
  './lib/maplibre/maplibre-gl.mjs': 'PnZSq8yFHBETDCz4QgRmpkBvohAFt96tYMPL2CLa9fk=',
  './lib/maplibre/maplibre-gl-shared.mjs': '47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=',
  './lib/maplibre/maplibre-gl-worker.mjs': 'AxBqWm4M/31FnTb2ygw/3qFc/KzshbWtGTcKSVEt5Zg=',
  './lib/maplibre/maplibre-gl.css': 'qQeYoZUwF3kOWQ9+G9Nf8QOopCY5cstHKQt4rfhvjCA=',
  './lib/qrcode/qrcode.js': 'eeyG+ChWAFsciHkFz8z8++w4Icphx/1alS+qX3ePeRw=',
  './lib/banken.js': 'aelbdgzHW95ninFz0qckXpUyKKierKworLTb6UMXQLU=',
  './icd_katalog.js': 'FsOUaVmlU67By2PwKv8inbjI169q0piRZEjdjfvqTxU=',
  './nfp_karte_kvbw.jpg': '0BEX1W+mT93S49MA8AsXmlXEi3khZUDMMCBob2halSw=',
  './goae_katalog.js': 'PBRzBt+w0+yrlw41MiREsySChdWuAt4joNqNbOSrp74=',
  './icon-192-maskable.png': '+V9SQekfCk4zFYjCa9UscFKadjLnoCOc4rDNgCA2LH4=',
  './icon-512-maskable.png': 'MzpydXDHTa3C59Ql+Z6ttsgOC2j/pI0zPtmd8Y9TPVM=',
  './apple-touch-icon.png': 'AK/AjVLtHMaWtfMANF5svZpWdvInryUXFEEC3BffUW0=',
  './lib/fonts/arimo.woff': 'KzDFf+26sGwyNNM1gXRN2kw5l3jG6w8VSdHEa3Inzxs=',
  './lib/pdf-lib.min.js': 'D5pcrQeUHwgmWGyU4InYm5GMRuXBfPLVo8b2ZuO8aU8=',
  './lib/xlsx/xlsx.full.min.js': 'zAFRMKqFIefwiPiImOupSczcv7ON8L0Sm0S3Jzw6b0E=',
  './lokal/docxpdf.js': '4UQ77dDAw1GjB6DwMBp9uwnlX6x0PGGQOUZKrA7i7MA=',
  './lokal/krypto.js': 'F9qXJgJvXiXM6RlTyStL8g2kXseipoWbm0dwUlKZKiU=',
  './lokal/lokalgraph.js': 'm1JWexsTvx9bUnWGRvROSUvoS+C9Z7WHZFHLlu3vJTA=',
  './lokal/mappe.js': 'rELsJZ+TnFEDGPOdImlQM/P7wG92VO2AF2s/8IsEbOw=',
  './lokal/tresor_start.js': 'QX6f1+mb/g0XFd+taiohQrOuA7J4J+YuKq+3dgJn26M=',
  './lokal/sperrliste.js': '4Ml51NOEu8uk1tqq9/FM0B4a8bBO1z3hLr7FgtWHFFY=',
  './lib/argon2.umd.min.js': 'rP4RsBWFL1k6rdxREW9x3HhQ5FUeazTULB+IzzljXwM=',
  './lokal/tresor.js': 'sg4uMcJjdB1DO7t3c04z05dqt+uD8vJAZerPWiqZwWw=',
// <<< DATEIEN
};
const NIE_CACHEN = ['nominatim.openstreetmap.org', '/karten-bw/', '/api/karte/', 'routing.openstreetmap.de', 'overpass-api.de', 'overpass.kumi.systems', 'overpass.private.coffee', 'tile.openstreetmap.org', 'tiles.openfreemap.org', 'project-osrm.org', 'graph.microsoft.com', 'login.microsoftonline.com', 'login.live.com'];

async function ladeGeprueft(cache, pfad, soll){
  const anfrage = new Request(pfad, { cache: 'no-store' });
  const antwort = await fetch(anfrage);
  if(!antwort || !antwort.ok) throw new Error(pfad + ': HTTP ' + (antwort ? antwort.status : 'keine Antwort'));
  const kopie = antwort.clone();
  const summe = await crypto.subtle.digest('SHA-256', await antwort.arrayBuffer());
  let b = ''; new Uint8Array(summe).forEach((x)=>{ b += String.fromCharCode(x); });
  if(btoa(b) !== soll) throw new Error(pfad + ': Prüfsumme passt nicht');
  await cache.put(new Request(pfad), kopie);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    try{
      // nacheinander in kleinen Gruppen (schont schwache Verbindungen); der erste Fehler bricht alles ab
      const liste = Object.entries(DATEIEN);
      for(let i = 0; i < liste.length; i += 4) await Promise.all(liste.slice(i, i + 4).map(([pfad, soll]) => ladeGeprueft(cache, pfad, soll)));
    }catch(e){
      await caches.delete(CACHE_NAME);   // nichts Halbes liegen lassen
      throw e;
    }
    // Allererste Installation: sofort übernehmen. Sonst wartet die neue Version, bis die Seite umschaltet.
    if(!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('message', (event) => {
  if(event.data === 'update-uebernehmen') self.skipWaiting();
  // die Seite fragt nach Versionsnummer und Pflicht-Update (Antwort über den mitgeschickten Kanal)
  if(event.data === 'version?' && event.ports && event.ports[0]) event.ports[0].postMessage({ nr: VERSION_NR, pflichtAb: PFLICHT_AB, grund: PFLICHT_GRUND });
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    // nur die eigenen, älteren Versions-Caches löschen -- NICHT die Caches der App selbst (Offline-Karte, AED, Karte)
    caches.keys().then((namen) => Promise.all(namen.filter((n) => n !== CACHE_NAME && n.startsWith(CACHE_PRAEFIX)).map((n) => caches.delete(n)))).then(() => self.clients.claim())
  );
});

const FEST = new Set(Object.keys(DATEIEN).map((pfad) => new URL(pfad, self.location.href).href));

self.addEventListener('fetch', (event) => {
  const anfrage = event.request;
  const url = anfrage.url;
  if(anfrage.method !== 'GET') return;
  if(NIE_CACHEN.some((host) => url.includes(host))) return;
  const ohne = url.split('#')[0].split('?')[0];
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const treffer = await cache.match(FEST.has(ohne) ? ohne : anfrage);
    if(treffer) return treffer;
    // nicht Teil der festen Liste (z. B. Vorlagen, Demo-Daten): aus dem Netz holen und für den Offline-Betrieb ablegen
    const antwort = await fetch(anfrage);
    if(antwort && (antwort.ok || antwort.type === 'opaque')){
      const kopie = antwort.clone();
      cache.put(anfrage, kopie).catch(() => {});
    }
    return antwort;
  })());
});

// Antwort auf eine Rückmeldung (24.12.2026, nur wer es eingeschaltet hat): kurzer Hinweis ohne Inhalt, Tippen öffnet die App
self.addEventListener('push', (event) => {
  let d = {}; try{ d = event.data ? event.data.json() : {}; }catch(_){}
  try{ if(self.navigator.setAppBadge) event.waitUntil(self.navigator.setAppBadge().catch(() => {})); }catch(_){}   // Punkt am App-Symbol; die App nimmt ihn beim Lesen weg
  event.waitUntil(self.registration.showNotification(String(d.titel || 'DienstDoc').slice(0, 80), { body: String(d.text || '').slice(0, 200), icon: 'icon-192-maskable.png', tag: 'dienstdoc-' + (d.ziel || 'hinweis'), data: { ziel: d.ziel || '' } }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const alle = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if(alle[0]){ alle[0].postMessage('antwort-pruefen'); await alle[0].focus(); return; }
    await self.clients.openWindow('Rechnungserfassung_Mobil.html');
  })());
});
