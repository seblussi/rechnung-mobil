// =====================================================================
// Start der Privatversion mit Datentresor (Sicherheitsbericht P1)
// =====================================================================
// Bisher lagen die Daten verschluesselt im Browser, der Schluessel aber direkt daneben (Datenbank
// "rechnung-daten"); die App-Sperre war nur ein Sichtschutz. Jetzt oeffnet erst das Passwort, der
// Fingerabdruck / Face ID oder der Wiederherstellungsschluessel den Schluessel (lokal/tresor.js, wie in der
// Launch-Version). Die eigentliche App (Skript "hauptskript") laeuft erst danach.
//
// Zustaende beim Start:
//  - Tresor vorhanden            -> Sperrseite, nach dem Entsperren App im Tresor-Modus
//  - kein Tresor, alte Daten da  -> bisheriger Speicher (bis zum Umzug); Umzug ueber Einstellungen
//                                   (UMZUG_PFLICHT = false) bzw. beim Start (UMZUG_PFLICHT = true)
//  - weder noch (neues Geraet)   -> Passwort festlegen, dann App im Tresor-Modus
//
// Umzug (einmalig): Passwort festlegen -> alle Eintraege in den Tresor kopieren -> sperren, mit dem neuen
// Passwort wieder oeffnen und JEDEN Eintrag vergleichen -> Fotos in einem Schritt neu verschluesseln ->
// Wiederherstellungsschluessel zeigen (letzter Block wird abgefragt) -> alte Datenbank samt Schluessel loeschen.
// Fortschritt steht (ohne Inhalte) im localStorage 'privat_umzug'; ein abgebrochener Umzug wird beim
// naechsten Start sauber zurueckgerollt ('laeuft') bzw. abgeschlossen ('kopiert').
(function(global){
  'use strict';
  const UMZUG_PFLICHT = false;            // Stufe 1: freiwillig (Einstellungen). Stufe 2: true = beim naechsten Start
  const ALT_DB = 'rechnung-daten', UMZUG_KEY = 'privat_umzug';
  const FEHL_KEY = 'tresor_privat_fehlversuche';
  const APP_NAME = 'DienstDoc';
  let cfg = null, gestartet = false;

  // Höhe des Fingersymbols, gemessen zwischen den Leisten des Handys: Vorgabe vom Galaxy S23 des Betreibers (76,8 %, 25.12.2026); gedrückt halten und schieben passt sie an jeden Sensor an, gemerkt je Gerät (Wunsch 25.12.2026)
  function fingerHoehe(k){
    const wurzel = document.documentElement, setzen = (v)=> wurzel.style.setProperty('--fh', String(v)); let zeit = 0, schiebt = false, y0 = 0, wert = 0, oben = 0, unten = 0;
    try{ const v = +localStorage.getItem('finger_hoehe'); if(v >= 50 && v <= 94) setzen(v); }catch(_){}
    const text = k.lastChild, alt = text.textContent, ende = ()=>{ clearTimeout(zeit); if(!schiebt) return; schiebt = false; k.classList.remove('schiebt'); text.textContent = alt; k._geschoben = Date.now(); if(wert) try{ localStorage.setItem('finger_hoehe', wert.toFixed(1)); }catch(_){} };
    k.addEventListener('pointerdown', (e)=>{ y0 = e.clientY; wert = 0; zeit = setTimeout(()=>{ schiebt = true; const m = document.createElement('div'); m.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)'; document.body.append(m); const c = getComputedStyle(m); oben = parseFloat(c.paddingTop) || 0; unten = parseFloat(c.paddingBottom) || 0; m.remove(); k.classList.add('schiebt'); text.textContent = 'Auf den Sensor schieben, dann loslassen'; try{ k.setPointerCapture(e.pointerId); }catch(_){} try{ navigator.vibrate && navigator.vibrate(30); }catch(_){} }, 600); });
    k.addEventListener('pointermove', (e)=>{ if(!schiebt){ if(Math.abs(e.clientY - y0) > 12) clearTimeout(zeit); return; } wert = Math.min(94, Math.max(50, (e.clientY - oben) / (innerHeight - oben - unten) * 100)); setzen(wert); });
    k.addEventListener('pointerup', ende); k.addEventListener('pointercancel', ende); k.addEventListener('contextmenu', (e)=> e.preventDefault());
    k.addEventListener('click', (e)=>{ if(Date.now() - (k._geschoben || 0) < 600){ e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c=> ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function huelle(){
    let el = document.getElementById('tresorSeite');
    if(!el){ el = document.createElement('div'); el.id = 'tresorSeite'; document.body.appendChild(el); }
    el.hidden = false; return el;
  }
  function weg(){ const el = document.getElementById('tresorSeite'); if(el) el.remove(); }
  // Wunsch 22.12.2026: Anmeldeseite wie in der Launch (Kopf mit Logo, Stempel-Animation und Titelsatz); der Name bleibt, damit
  // man beide Apps auf demselben Handy auseinanderhaelt
  const CLAIM = 'Die Rechnungen sind fertig, bevor der Dienst endet.';
  // App-Symbol als Zeichnung, damit der Haken als Stempel aufs Blatt kommen kann (Wunsch 22.12.2026)
  const SVG_BLATT = '<svg class="ts-blatt" viewBox="0 0 200 200" aria-hidden="true"><rect width="200" height="200" fill="#1f4e79"/><g class="ts-bl"><rect x="50" y="32" width="100" height="132" rx="15" fill="#fff"/>' +
    '<path d="M70 56h60M70 74h40" stroke="#a7afc0" stroke-width="8" stroke-linecap="round"/><path d="M68.500 92h43" stroke="#1b2433" stroke-width="7" stroke-linecap="round"/><path d="M94 109a13 13 0 1 0 0 18M70 115h17M70 121.500h15" fill="none" stroke="#1b2433" stroke-width="6" stroke-linecap="round"/></g>' +
    '<g class="ts-st"><circle cx="128" cy="132" r="28" fill="#1f8a4c"/><path d="M114 133l10 9.500 18-20" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></g></svg>';
  // Startanimation (Wunsch 25./26.12.2026): Papier wird beschrieben -> Stempel -> Umschlag -> Siegel -> fliegt weg, dann kehrt das Symbol zurueck.
  // Die Websites (werkzeuge/website.js) und die Umfrage nutzen genau diesen Code; NotarztDoc uebergibt dort eine eigene „art“ (EKG statt Stift).
  // Alles wird aus der Zeit t (Sekunden) berechnet. Nullpunkt = Mitte des App-Symbols, 1 Einheit = 1 Pixel auf der Sperrseite.
  // Laeuft einmal je Start und haelt nichts auf; danach und bei „weniger Bewegung“ steht gleich das Schlussbild.
  let briefGespielt = false;
  // Was auf dem Papier steht und wie es entsteht. data-s: Anfang und Ende des Strichs in Sekunden; der Stift folgt der Spitze.
  function briefArt(){
    const g = '#a7afc0', d = '#1b2433', s = (a, b, farbe, w, weg)=> '<path data-s="' + a + ' ' + b + '" d="' + weg + '" fill="none" stroke="' + farbe + '" stroke-width="' + w + '" stroke-linecap="round"/>';
    return { farbe: '#1f4e79', sx: 28, dauer: 1.35, siegel: '<circle r="28" fill="#1f8a4c"/><path d="M-14 1l10 9.500 18-20" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>',
      blatt: '<rect x="-50" y="-68" width="100" height="132" rx="15" fill="#fff"/>' + s(.45, .72, g, 8, 'M-30-44h60') + s(.8, .98, g, 8, 'M-30-26h40') + s(1.05, 1.24, d, 7, 'M-31.500-8h43') + s(1.32, 1.54, d, 6, 'M-6 9a13 13 0 1 0 0 18') + s(1.59, 1.66, d, 6, 'M-30 15h17') + s(1.71, 1.78, d, 6, 'M-30 21.500h15') +
        '<g data-stift><g transform="rotate(32)"><path d="M0 0L-6-17H6z" fill="#f3d9b1"/><path d="M0 0L-2.200-6.200H2.200z" fill="#1b2433"/><path d="M-6-17H6V-62H-6z" fill="#e8912b"/><path d="M-6-62H6V-68a4 4 0 0 0-4-4H-2a4 4 0 0 0-4 4z" fill="#c3d0de"/></g></g>',
      schreiben: (blatt, p, mix)=>{
        const stift = blatt.querySelector('[data-stift]'), l = [...blatt.querySelectorAll('[data-s]')].map((x)=>{ const [a, b] = x.dataset.s.split(' ').map(Number), n = x.getTotalLength(); x.setAttribute('stroke-dasharray', n + ' ' + (n + 20)); return { x, a, b, n, von: x.getPointAtLength(0), bis: x.getPointAtLength(n) }; });
        return (t)=>{
          let ort = l[0].von;
          l.forEach((s, i)=>{ const q = p(t, s.a, s.b), v = l[i - 1]; s.x.setAttribute('visibility', q > 0 ? 'inherit' : 'hidden'); s.x.setAttribute('stroke-dashoffset', (s.n * (1 - q)).toFixed(2));
            if(q > 0) ort = s.x.getPointAtLength(s.n * q); else if(v && t > v.b){ const w = p(t, v.b, s.a); ort = { x: mix(v.bis.x, s.von.x, w), y: mix(v.bis.y, s.von.y, w) - 5 * Math.sin(Math.PI * w) }; } });
          const o = p(t, .2, .4) * (1 - p(t, 1.78, 1.9)); stift.setAttribute('visibility', o > 0 ? 'inherit' : 'hidden'); stift.setAttribute('opacity', o.toFixed(2)); stift.setAttribute('transform', 'translate(' + ort.x.toFixed(2) + ' ' + ort.y.toFixed(2) + ')');
        };
      } };
  }
  function briefAnimation(held, art){
    art = art || briefArt();
    const NS = 'http://www.w3.org/2000/svg', el = (tag, a, in_)=>{ const e = document.createElementNS(NS, tag); for(const k in a) e.setAttribute(k, a[k]); if(in_) in_.append(e); return e; };
    const svg = el('svg', { 'class': 'ts-brief', 'aria-hidden': 'true' }); held.prepend(svg);
    svg.innerHTML = '<defs><clipPath id="tsBriefFeld"><rect x="-100" y="-100" width="200" height="200" rx="50"/></clipPath><linearGradient id="tsBriefGlanz" x1="0" y1="0" x2="1" y2=".45"><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset=".7" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>';
    const striche = [[-22, 60], [0, 92], [20, 44]].map(([y, l])=> [y, l, el('path', { stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round' }, svg)]);
    const kachel = el('g', {}, svg), hinten = el('g', {}, svg), blatt = el('g', {}, svg), vorn = el('g', {}, svg), lasche = el('path', { 'stroke-linejoin': 'round', 'stroke-width': 1.5 }), siegel = el('g', {}, svg), glanz = el('g', { 'clip-path': 'url(#tsBriefFeld)' }, svg);
    kachel.innerHTML = '<rect x="-108" y="-108" width="216" height="216" rx="57" fill="#fff" fill-opacity=".14"/><rect x="-100" y="-100" width="200" height="200" rx="50" fill="' + art.farbe + '"/>';
    hinten.innerHTML = '<rect x="-75" y="-50" width="150" height="100" rx="7" fill="#a9bbcf"/>';
    blatt.innerHTML = art.blatt;
    vorn.innerHTML = '<path d="M-75-43 L0 14 75-43V43a7 7 0 0 1-7 7H-68a7 7 0 0 1-7-7z" fill="#f3f7fb"/><path d="M-72 47 L-15 3M72 47 L15 3" stroke="#c3d0de" stroke-width="2.500" stroke-linecap="round" fill="none"/>';
    siegel.innerHTML = art.siegel;
    glanz.innerHTML = '<rect x="-160" y="-100" width="320" height="200" fill="url(#tsBriefGlanz)"/>';
    const gl = glanz.firstChild, marke = held.querySelector('.ts-marke'), claim = held.querySelector('.ts-claim');
    const k01 = (x)=> x < 0 ? 0 : x > 1 ? 1 : x, p = (t, a, b)=> k01((t - a) / (b - a)), mix = (a, b, x)=> a + (b - a) * x;
    const weich = (x)=> x * x * (3 - 2 * x), raus = (x)=> 1 - Math.pow(1 - x, 3), rein = (x)=> x * x * x;
    const feder = (x)=> x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);
    const setz = (g, x, y, r, sx, sy, o)=>{ g.setAttribute('transform', 'translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ') rotate(' + (r || 0).toFixed(2) + ') scale(' + sx.toFixed(4) + ' ' + (sy == null ? sx : sy).toFixed(4) + ')'); g.setAttribute('opacity', o == null ? 1 : o.toFixed(3)); };
    const zeigen = (g, ja)=> g.setAttribute('visibility', ja ? 'visible' : 'hidden');
    const stempelMass = (x)=> x < .62 ? mix(2.7, .9, rein(x / .62)) : x < .78 ? mix(.9, 1.07, (x - .62) / .16) : mix(1.07, 1, (x - .78) / .22);
    // Zeitplan und Masse: Lasche zu und Siegel, Abflug, weg, fertig; MY Buehnenmitte, G gross, K Endsymbol, U Umschlag auf Hoehe UY
    const SIEGEL = 3, AB = 3.6, WEG = 4.5, ENDE = 5.6, MY = 40, G = .576, K = .36, U = .7, UY = 62, SX = art.sx, V = art.dauer, schreibe = art.schreiben(blatt, p, mix);   // V: so lange steht das Papier im Logo und wird beschrieben
    function zeige(t){
      schreibe(t); t = t < .55 ? t : Math.max(.55, t - V);
      const text = (x, a)=>{ const q = raus(p(t, WEG + a, WEG + a + .5)); x.style.opacity = q; x.style.transform = q < 1 ? 'translateY(' + (10 * (1 - q)).toFixed(1) + 'px)' : ''; };
      text(marke, .1); text(claim, .25);
      const amEnde = t >= WEG, gx = p(t, amEnde ? WEG + .45 : 1.05, amEnde ? WEG + 1.05 : 1.45);
      gl.setAttribute('transform', 'translate(' + mix(-260, 260, gx) + ' 0)');
      if(amEnde){   // Symbol kehrt klein zurueck, Name und Satz steigen auf
        const e = p(t, WEG, WEG + .5), m = K * mix(.5, 1, feder(e)), o = k01(e * 3);
        [hinten, vorn, lasche].concat(striche.map((s)=> s[2])).forEach((g)=> zeigen(g, false)); [kachel, blatt, siegel, glanz].forEach((g)=> zeigen(g, true));
        setz(kachel, 0, 0, 0, m, m, o); setz(blatt, 0, 0, 0, m, m, o); setz(siegel, SX * m, 32 * m, 0, m, m, o); setz(glanz, 0, 0, 0, m);
        return t < ENDE;
      }
      // Logo gross, Stempel
      const ein = p(t, 0, .6), m = G * mix(.6, 1, feder(ein)), dreh = mix(-8, 0, raus(ein)), o = k01(ein * 2.5), los = weich(p(t, 1.45, 1.8)), st = p(t, .55, 1.17), druck = Math.sin(Math.PI * p(t, .9, 1.2)) * .03;
      zeigen(kachel, t < 1.8); setz(kachel, 0, MY, dreh, m * mix(1, 1.12, los), null, o * (1 - los)); setz(glanz, 0, MY, 0, m); zeigen(glanz, t < 1.45);
      // Umschlag kommt von unten, Blatt hoch und hinein, Lasche zu, Siegel drauf
      const hoch = weich(p(t, 1.55, 2)), hinein = weich(p(t, 2.1, 2.62)), zu = weich(p(t, SIEGEL - .35, SIEGEL)), laschY = mix(-1, 1, zu), s2 = p(t, SIEGEL, SIEGEL + .5), knall = Math.sin(Math.PI * p(t, SIEGEL + .3, SIEGEL + .55));
      zeigen(blatt, t < 2.95); setz(blatt, 0, mix(mix(MY, -8, hoch), UY + 4, hinein), dreh, mix(m * (1 - druck), .47, hoch), null, o);
      let ux = 0, uy = mix(210, UY, feder(p(t, 1.6, 2.1))) + 5 * Math.sin(Math.PI * p(t, 2.5, 2.75)) + 3 * knall, ur = 0, usx = U * (1 - .03 * knall), usy = usx;
      // Abflug: kurz ausholen, dann nach rechts oben davon
      const w = weich(p(t, AB, AB + .28)), f = rein(p(t, AB + .24, WEG - .08));
      ux = -26 * w + 360 * f; uy += 4 * w - 96 * f; ur = -7 * w - 9 * k01(f * 4); usx *= 1 - .05 * w + .14 * k01(f * 3); usy *= 1 + .03 * w - .08 * k01(f * 3);
      striche.forEach(([y, l, s])=>{ const z = k01(f * 9) * l; zeigen(s, f > .002); s.setAttribute('d', 'M' + (ux - 62 - z).toFixed(1) + ' ' + (uy + y + z * .3 + 10).toFixed(1) + 'L' + (ux - 62).toFixed(1) + ' ' + (uy + y + 10).toFixed(1)); s.setAttribute('opacity', (.55 * k01(f * 9)).toFixed(2)); });
      const da = t > 1.6; [hinten, vorn, lasche].forEach((g)=>{ zeigen(g, da); setz(g, ux, uy, ur, usx, usy); });
      if(zu < .5) hinten.after(lasche); else vorn.after(lasche);   // offene Lasche liegt hinter dem Blatt, geschlossene davor
      lasche.setAttribute('d', 'M-73-46Q-73-49-70-49H70Q73-49 73-46L7 ' + (-49 + 66 * laschY).toFixed(2) + 'Q0 ' + (-49 + 71 * laschY).toFixed(2) + '-7 ' + (-49 + 66 * laschY).toFixed(2) + 'Z');
      lasche.setAttribute('fill', zu < .5 ? '#c3d1e0' : '#dde7f1'); lasche.setAttribute('stroke', zu < .5 ? '#c3d1e0' : '#b9c8d8');
      // Siegel: erst Stempel im Logo, dann loest es sich, wartet oben rechts und versiegelt den Umschlag
      zeigen(siegel, t >= .55);
      if(t < 1.45) setz(siegel, SX * m, MY + 32 * m, mix(-22, 0, k01(st / .62)), m * stempelMass(st), null, k01(st * 4));
      else if(t < SIEGEL){ const q = weich(p(t, 1.5, 2)); setz(siegel, mix(SX * G, 76, q), mix(MY + 32 * G, -18, q) + Math.sin((t - 2) * 5) * 2 * q, mix(0, 10, q), G); }
      else { const q = weich(k01(s2 / .5)), sm = s2 < .5 ? mix(G, 1.05, Math.sin(q * Math.PI / 2)) : mix(1.05, .6, rein((s2 - .5) / .5)), a = ur * Math.PI / 180, d = 14 * usy; setz(siegel, mix(76, 0, q) + ux - Math.sin(a) * d, mix(-18, uy + d, q), ur + mix(10, 0, q), s2 < 1 ? sm : .6 * (usx / U)); }
      return true;
    }
    let ruhig = briefGespielt; try{ ruhig = ruhig || matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(_){}
    briefGespielt = true; if(ruhig){ zeige(ENDE + V); return; }
    let t0 = 0; zeige(0);
    const schritt = (jetzt)=>{ if(!svg.isConnected) return; if(!t0) t0 = jetzt; if(zeige((jetzt - t0) / 1000)) requestAnimationFrame(schritt); };
    requestAnimationFrame(schritt);
  }
  function kopf(art){
    if(!art) return '<div class="ts-logo"><span class="ts-logo-klein">' + SVG_BLATT + '</span></div>';
    return '<div class="ts-hero' + (art === 'sperre' ? ' ts-hero-klein' : '') + '">' +
      '<div class="ts-marke">' + APP_NAME + '</div><p class="ts-claim">' + CLAIM + '</p></div>';
  }
  // Wunsch 25.12.2026: Unterseiten mit „Zurück“ ganz unten haben den Pfeil auch oben links, er bleibt beim Scrollen stehen
  function pfeilOben(el){
    const z = el.querySelector('#tsZurueck, #tsProZurueck'); if(!z) return;
    const b = document.createElement('div'); b.className = 'ts-oben';
    b.innerHTML = '<button type="button" id="tsPfeil" title="Zurück" aria-label="Zurück"><svg class="pfeil-zurueck" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4.5M10.5 5.5L4 12l6.5 6.5"/></svg></button>';
    b.firstChild.onclick = ()=> z.click(); el.prepend(b);
  }
  function seite(html, art){ const el = huelle(); el.innerHTML = '<div class="ts-karte' + (art ? ' ts-mit-hero' : '') + '">' + kopf(art) + html + '</div>'; const h = el.querySelector('.ts-hero'); if(h) briefAnimation(h); pfeilOben(el); el.scrollTop = 0; return el; }
  const $ = (id)=> document.getElementById(id);
  function lsGet(k){ try{ return localStorage.getItem(k); }catch(_){ return null; } }
  function lsSet(k, v){ try{ if(v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); }catch(_){} }
  function passwortStaerke(pw){ if(Tresor.passwortFehlt(pw).length) return 0; const n = [...pw].length; return n >= 25 ? 4 : n >= 20 ? 3 : 2; }
  const STAERKE = ['', 'schwach', 'ausreichend', 'gut', 'sehr gut'];
  // Wunsch 24.12.2026: Passwortmanager. Das Namensfeld gehoert zum Formular (sonst speichern viele Manager nichts), ist aber unsichtbar; Chrome und
  // Edge werden nach dem Festlegen zusaetzlich direkt gefragt. Die App selbst hebt das Passwort nirgends auf.
  const NUTZER_NAME = 'Rechnungserfassung (privat)';   // Kennung im Passwort-Manager: unveraendert, sonst wird das gespeicherte Passwort nicht mehr gefunden
  const nutzerFeld = ()=> '<input type="text" name="username" class="ts-nutzer" value="' + NUTZER_NAME + '" autocomplete="username" tabindex="-1" aria-hidden="true" readonly>';
  function passwortMerken(pw){ try{ if(!Tresor.demo && global.PasswordCredential && navigator.credentials && navigator.credentials.store) navigator.credentials.store(new PasswordCredential({ id: NUTZER_NAME, name: NUTZER_NAME, password: pw })).catch(()=>{}); }catch(_){} }
  function passwortFelder(){
    return '<form id="tsNeuForm" autocomplete="on">' + nutzerFeld() + '<label class="ts-feld"><span>Passwort</span><input type="password" id="tsPw1" name="password" autocomplete="new-password"></label>' +
      '<p class="ts-klein">' + Tresor.PASSWORT_REGEL + '</p><div class="ts-staerke" id="tsStaerke"></div>' +
      '<label class="ts-feld"><span>Passwort wiederholen</span><input type="password" id="tsPw2" autocomplete="new-password"></label><button type="submit" hidden></button></form>';
  }
  function passwortFelderVerdrahten(){
    const p1 = $('tsPw1');
    $('tsNeuForm').onsubmit = (ev)=>{ ev.preventDefault(); const b = $('tsWeiter') || $('tsSetzen'); if(b && !b.disabled) b.click(); };   // Eingabetaste
    p1.oninput = ()=>{ const s = passwortStaerke(p1.value); $('tsStaerke').innerHTML = p1.value ? '<i style="width:' + (s * 25) + '%" class="s' + s + '"></i><span>' + (s ? STAERKE[s] : esc(Tresor.passwortRegelFehler(p1.value))) + '</span>' : ''; };
    // nur fokussieren, wenn noch nichts anderes den Fokus hat (sonst landet schnell Getipptes/Eingefuegtes im falschen Feld)
    setTimeout(()=>{ const a = document.activeElement; if(!a || a === document.body) p1.focus(); }, 50);
    return ()=>{ const a = $('tsPw1').value, b = $('tsPw2').value; if(Tresor.passwortRegelFehler(a)) return { fehler: Tresor.passwortRegelFehler(a) }; if(a !== b) return { fehler: 'Die beiden Passwörter sind nicht gleich.' }; return { pw: a }; };
  }

  // interner Wert im Tresor (nach dem Kopieren: Zeitpunkt der uebernommenen Schluesselinfo, fuer den Abgleich)
  function LS_setzenIntern(k, text){ try{ Tresor.kvSetzenText(k, text); }catch(_){} }

  // ---------- alte Datenbank ----------
  function altOeffnen(){
    return new Promise((ok)=>{
      let neu = false; const r = indexedDB.open(ALT_DB);
      r.onupgradeneeded = ()=>{ neu = true; };
      r.onsuccess = ()=>{ const d = r.result; if(neu || !d.objectStoreNames.contains('meta')){ d.close(); if(neu) indexedDB.deleteDatabase(ALT_DB); return ok(null); } ok(d); };
      r.onerror = ()=> ok(null); r.onblocked = ()=> ok(null);
    });
  }
  // Gibt es Daten im bisherigen Speicher (oder noch aeltere im localStorage)?
  async function altDa(){
    const d = await altOeffnen();
    if(d){ const k = await new Promise((ok)=>{ const t = d.transaction('meta').objectStore('meta').get('schluessel'); t.onsuccess = ()=> ok(t.result); t.onerror = ()=> ok(null); }); d.close(); if(k) return true; }
    try{ for(let i = 0; i < localStorage.length; i++){ if(/^(faelle_|einstellungen$|gkv_faelle$|dienste)/.test(localStorage.key(i) || '')) return true; } }catch(_){}
    return false;
  }
  async function altLoeschen(){
    try{ Speicher.altSchliessen(); }catch(_){}
    await new Promise((ok)=>{ const r = indexedDB.deleteDatabase(ALT_DB); r.onsuccess = r.onerror = ()=> ok(); r.onblocked = ()=> setTimeout(ok, 1500); });
    lsSet('app_sperre', null);   // alte App-Sperre (PIN-Pruefwert) wird nicht mehr gebraucht
  }

  // ---------- Fotos (Datenbank rechnung_doku): alter Geraeteschluessel -> Tresor ----------
  // Alles erst im Arbeitsspeicher umschluesseln und pruefen, dann in EINER Transaktion schreiben (ganz oder gar nicht).
  async function fotosUmziehen(altKey){
    const db = await new Promise((ok, nein)=>{ const r = indexedDB.open('rechnung_doku', 1); r.onupgradeneeded = ()=> r.result.createObjectStore('fotos'); r.onsuccess = ()=> ok(r.result); r.onerror = ()=> nein(r.error); });
    try{
      const [ks, vs] = await new Promise((ok, nein)=>{ const t = db.transaction('fotos'), s = t.objectStore('fotos'), a = s.getAllKeys(), b = s.getAll(); t.oncomplete = ()=> ok([a.result, b.result]); t.onerror = ()=> nein(t.error); });
      const neu = []; let fehler = 0;
      for(let i = 0; i < ks.length; i++){
        const x = vs[i]; let roh = null;
        if(x && x.v === 2) continue;   // schon umgezogen
        try{
          if(x instanceof Blob) roh = new Uint8Array(await x.arrayBuffer());
          else if(x && x.v === 1 && x.iv && x.d){ if(!altKey) throw new Error('alter Schlüssel fehlt'); roh = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: x.iv }, altKey, x.d)); }
          else continue;
          const d = await Tresor.ver(roh);
          const zurueck = await Tresor.ent(d);   // Gegenprobe
          if(zurueck.length !== roh.length || zurueck.some((b, j)=> b !== roh[j])) throw new Error('Gegenprobe');
          neu.push([ks[i], { v: 2, d, typ: (x && x.typ) || (x && x.type) || 'image/jpeg', am: (x && x.am) || Date.now(), oben: (x && x.oben) || 0 }]);
        }catch(e){ fehler++; console.warn('Umzug: Foto', ks[i], e); }
      }
      if(fehler) throw new Error(fehler + ' Foto(s) ließen sich nicht umschlüsseln');
      if(neu.length) await new Promise((ok, nein)=>{ const t = db.transaction('fotos', 'readwrite'), s = t.objectStore('fotos'); neu.forEach(([k, v])=> s.put(v, k)); t.oncomplete = ()=> ok(); t.onerror = ()=> nein(t.error); t.onabort = ()=> nein(t.error || new Error('abgebrochen')); });
      return neu.length;
    } finally { db.close(); }
  }
  async function altSchluessel(){
    const d = await altOeffnen(); if(!d) return null;
    const k = await new Promise((ok)=>{ const t = d.transaction('meta').objectStore('meta').get('schluessel'); t.onsuccess = ()=> ok(t.result || null); t.onerror = ()=> ok(null); });
    d.close(); return k;
  }

  // ---------- App starten ----------
  function appStarten(){
    if(gestartet) return; gestartet = true;
    weg();
    global.TRESOR_MODUS = true;
    Speicher.tresorModus();
    try{ Tresor.speicherDauerhaft(); }catch(_){}
    cfg.appLos();
    autoSperreEinrichten();
  }

  // ---------- Automatisch sperren ----------
  let letzteAktivitaet = Date.now(), verstecktSeit = null;
  function autoSperreEinrichten(){
    const minuten = ()=>{ try{ const e = JSON.parse(Tresor.kvText('einstellungen') || '{}') || {}; return Number(e.sperreMinuten) || 15; }catch(_){ return 15; } };
    ['pointerdown', 'keydown', 'touchstart'].forEach(n=> document.addEventListener(n, ()=>{ letzteAktivitaet = Date.now(); }, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', ()=>{
      if(document.visibilityState === 'hidden') verstecktSeit = Date.now();
      else { if(verstecktSeit && Date.now() - verstecktSeit > minuten() * 60000) sperrenJetzt(); verstecktSeit = null; }
    });
    setInterval(()=>{ if(Date.now() - letzteAktivitaet > Math.max(minuten(), 5) * 2 * 60000) sperrenJetzt(); }, 30000);
  }
  async function sperrenJetzt(){
    try{ for(let i = 0; i < 20; i++){ await Tresor.kvWarten(); await new Promise(r=> setTimeout(r, 0)); if(!Tresor.schreibtNoch()) break; } }
    catch(e){ console.warn('Sperren: Schreiben abwarten', e); }
    Tresor.sperren();
    // ein wartendes Update wird NICHT mehr beim Sperren uebernommen (Wunsch 29.11.2026: immer nur nach Bestaetigung)
    location.reload();
  }

  // ---------- Wiederherstellungsschluessel ----------
  function codeZeigen(code, nachher){
    const letzter = String(code).split('-').pop();
    seite('<h1>Wiederherstellungsschlüssel</h1>' +
      '<p>Falls du dein Passwort vergisst, kommst du nur mit diesem Schlüssel wieder an deine Daten. <b>Bitte ausdrucken oder sicher notieren</b> (nicht nur auf diesem Gerät speichern).</p>' +
      '<div class="ts-code" id="tsCode">' + esc(code) + '</div>' +
      '<div class="ts-reihe"><button type="button" class="btn-sekundaer" id="tsKopieren">Kopieren</button><button type="button" class="btn-sekundaer" id="tsDrucken">Drucken</button></div>' +
      '<label class="ts-feld" style="margin-top:12px;"><span>Zur Kontrolle: die letzten fünf Zeichen des Schlüssels</span><input type="text" id="tsLetzter" autocomplete="off" spellcheck="false" maxlength="5" style="text-transform:uppercase;"></label>' +
      '<div class="ts-fehler" id="tsFehler"></div>' +
      '<button type="button" class="btn-primaer ts-voll" id="tsFertig" disabled>Weiter</button>');
    $('tsLetzter').oninput = (e)=>{ const ok = e.target.value.trim().toUpperCase() === letzter; $('tsFertig').disabled = !ok; $('tsFehler').textContent = e.target.value.length === 5 && !ok ? 'Stimmt nicht – bitte vom notierten Schlüssel abschreiben.' : ''; };
    $('tsKopieren').onclick = async ()=>{ try{ await navigator.clipboard.writeText(code); $('tsKopieren').textContent = '✓ Kopiert'; }catch(_){} };
    $('tsDrucken').onclick = ()=>{
      const w = window.open('', '_blank'); if(!w) return;
      w.document.write('<!doctype html><meta charset="utf-8"><title>Wiederherstellungsschlüssel</title><body style="font-family:Arial,sans-serif;padding:40px"><h2>' + APP_NAME + ' – Wiederherstellungsschlüssel</h2>' +
        '<p>Erstellt am ' + new Date().toLocaleDateString('de-DE') + '. Mit diesem Schlüssel lassen sich die verschlüsselten Daten auch ohne Passwort öffnen. Sicher aufbewahren.</p>' +
        '<p style="font:bold 26px monospace;letter-spacing:2px;border:2px solid #000;padding:16px;display:inline-block">' + esc(code) + '</p></body>');
      w.document.close(); w.focus(); w.print();
    };
    $('tsFertig').onclick = ()=>{ try{ navigator.clipboard && navigator.clipboard.writeText && document.hasFocus() && $('tsKopieren').textContent.startsWith('✓') && navigator.clipboard.writeText(''); }catch(_){} (nachher || appStarten)(); };
  }

  // ---------- Neues Geraet ----------
  function neuEinrichten(){
    seite('<h1 class="ts-unsichtbar">' + APP_NAME + '</h1>' +
      '<p>Alle Daten liegen verschlüsselt auf diesem Gerät. Lege ein Passwort fest – <b>ohne Passwort oder Wiederherstellungsschlüssel kommt niemand an die Daten.</b> Danach kannst du das Entsperren mit Fingerabdruck / Face ID einrichten.</p>' +
      passwortFelder() + '<div class="ts-fehler" id="tsFehler"></div>' +
      '<button type="button" class="btn-primaer ts-voll" id="tsWeiter">Weiter</button>' +
      '<div class="ts-oder">oder</div>' +
      '<button type="button" class="btn-sekundaer ts-voll" id="tsAnderesGeraet">Ich nutze die App schon auf einem anderen Gerät</button>' +
      '<button type="button" class="ts-link" id="tsDemo">Erst ausprobieren: Demo mit Beispieldaten</button>', 'gross');
    const lesen = passwortFelderVerdrahten();
    $('tsAnderesGeraet').onclick = ()=> weiteresGeraetAnmelden();
    $('tsDemo').onclick = ()=>{ try{ sessionStorage.setItem('demo_modus', '1'); sessionStorage.setItem('demo_frei', '1'); }catch(_){} location.reload(); };
    $('tsWeiter').onclick = async ()=>{
      const r = lesen(); if(r.fehler){ $('tsFehler').textContent = r.fehler; return; }
      const b = $('tsWeiter'); b.disabled = true; b.textContent = 'Wird eingerichtet …';
      try{ const { code } = await Tresor.einrichten(r.pw); passwortMerken(r.pw); codeZeigen(code, ()=> passkeyAnbieten(r.pw)); }
      catch(e){ $('tsFehler').textContent = 'Einrichten fehlgeschlagen: ' + (e.message || e); b.disabled = false; b.textContent = 'Weiter'; }
    };
  }

  // ---------- Weiteres Geraet: mit Microsoft anmelden, Passwort des anderen Geraets eingeben ----------
  // Die Schluesselinfo (mit dem Passwort verpackter Schluessel) liegt im OneDrive neben der verschluesselten
  // Abgleichsdatei. Dieses Geraet holt sie mit einer eigenen, kurzen Anmeldung (OAuth 2.0 + PKCE, wie die App),
  // oeffnet sie mit dem Passwort und uebernimmt die Anmeldung danach verschluesselt in den Tresor.
  // (Der App-Ordner ist in der Privatversion zurueckgenommen: Anmeldung und Suche nur im Hauptverzeichnis.)
  const MS = { client: '579a39e0-b7fd-4c46-8684-af22e1bc45a2', auth: 'https://login.microsoftonline.com/consumers/oauth2/v2.0',
    zurueck: 'https://seblussi.github.io/rechnung-mobil/Rechnungserfassung_Mobil.html', scope: 'openid profile offline_access Files.ReadWrite User.Read' };
  const PKCE_KEY = 'ts_weiteres_pkce';
  const b64url = (buf)=> btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function weiteresGeraetAnmelden(){
    if(navigator.onLine === false){ const f = $('tsFehler'); if(f) f.textContent = 'Dafür ist eine Internetverbindung nötig.'; return; }
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48))), state = b64url(crypto.getRandomValues(new Uint8Array(18)));
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    // auch im localStorage: kehrt die Anmeldung in einem anderen Fenster zurueck (installierte App <-> Browser), fehlte sonst
    // der Merker und es erschien kommentarlos wieder die Startseite (22.12.2026). Einmal verwendbar, 15 Minuten gueltig.
    const merker = JSON.stringify({ verifier, state, t: Date.now() });
    try{ sessionStorage.setItem(PKCE_KEY, merker); }catch(_){} try{ localStorage.setItem(PKCE_KEY, merker); }catch(_){}
    location.assign(MS.auth + '/authorize?' + new URLSearchParams({ client_id: MS.client, response_type: 'code', redirect_uri: MS.zurueck, response_mode: 'query',
      scope: MS.scope, state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' }).toString());
  }
  // Hat Microsoft das noetige Dateirecht erteilt? (Antwortfeld "scope"; fehlt es, nicht pruefbar)
  const rechtDa = (tok, recht)=> typeof tok.scope !== 'string' || tok.scope.split(/\s+/).some((x)=> x.replace(/^.*\//, '').toLowerCase() === recht.toLowerCase());
  function weiteresGeraetRueckkehrDa(){
    try{ const q = new URLSearchParams(location.search); return q.has('code') || q.has('error'); }catch(_){ return false; }
  }
  async function weiteresGeraetRueckkehr(){
    const q = new URLSearchParams(location.search);
    let p = null;
    for(const wo of ['sessionStorage', 'localStorage']){ try{ const m = JSON.parse(global[wo].getItem(PKCE_KEY) || 'null'); if(m && (!p || m.state === q.get('state'))) p = m; }catch(_){} }
    try{ sessionStorage.removeItem(PKCE_KEY); }catch(_){} try{ localStorage.removeItem(PKCE_KEY); }catch(_){}
    history.replaceState(null, '', location.pathname);   // Code sofort aus der Adresszeile
    const fehler = (t)=>{ seite('<h1>Anmeldung</h1><div class="ts-fehler">' + esc(t) + '</div><button type="button" class="btn-primaer ts-voll" id="tsOk">Zurück</button>'); $('tsOk').onclick = ()=> neuEinrichten(); };
    if(q.has('error')) return fehler(q.get('error_description') || q.get('error'));
    if(!p || p.state !== q.get('state') || Date.now() - p.t > 15 * 60000) return fehler('Anmeldung abgelaufen. Bitte noch einmal versuchen.');
    seite('<h1>Einen Moment …</h1><p>Deine Daten im OneDrive werden gesucht.</p>');
    let tok, fern = null, datenDa = false;
    try{
      const r = await fetch(MS.auth + '/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: MS.client, scope: MS.scope, grant_type: 'authorization_code', code: q.get('code'), redirect_uri: MS.zurueck, code_verifier: p.verifier }) });
      tok = await r.json().catch(()=> ({}));
      if(!r.ok || !tok.access_token) throw new Error(tok.error_description || ('Anmeldung fehlgeschlagen (HTTP ' + r.status + ')'));
      if(!rechtDa(tok, 'Files.ReadWrite')) throw new Error('Microsoft hat den Zugriff auf dein OneDrive nicht erteilt. Bitte noch einmal versuchen und bei Microsoft zustimmen.');
      const x = await fetch('https://graph.microsoft.com/v1.0/me/drive/root:/KVBW%20Onedrive/tresor_schluessel.json:/content', { headers: { Authorization: 'Bearer ' + tok.access_token }, cache: 'no-store' });
      if(x.ok){ const j = await x.json().catch(()=> null); if(!(j && j.pruef && j.pw)) throw new Error('Die Schlüsseldatei in deinem OneDrive ist nicht lesbar. Öffne die App auf deinem anderen Gerät, lass sie einmal abgleichen und versuche es dann noch einmal.'); fern = j; }
      else if(x.status === 401 || x.status === 403) throw new Error('OneDrive lehnt den Zugriff ab (HTTP ' + x.status + '). Bitte noch einmal versuchen.');
      else if(x.status !== 404) throw new Error('OneDrive antwortet gerade nicht richtig (HTTP ' + x.status + '). Bitte in einer Minute noch einmal versuchen.');
      if(!fern){
        const da = async (pfad)=>{ const o = await fetch('https://graph.microsoft.com/v1.0/me/drive/root:/KVBW%20Onedrive' + pfad + '?$select=id', { headers: { Authorization: 'Bearer ' + tok.access_token }, cache: 'no-store' });
          if(!o.ok && o.status !== 404) throw new Error('OneDrive antwortet gerade nicht richtig (HTTP ' + o.status + '). Bitte in einer Minute noch einmal versuchen.'); return o.ok; };
        datenDa = await da('');
        // verschluesselte Faelle ohne Schluesseldatei: kein neues Passwort anlegen, sonst waeren sie hier nicht lesbar
        if(datenDa && await da('/rechnungserfassung_abgleich.rsync')) throw new Error('Deine Fälle liegen verschlüsselt im OneDrive, aber die Schlüsseldatei fehlt. Öffne die App auf deinem anderen Gerät, lass sie einmal abgleichen und versuche es dann noch einmal.');
      }
    }catch(e){ return fehler(e.message || String(e)); }
    let konto = null; try{ const t = JSON.parse(decodeURIComponent(escape(atob(String(tok.id_token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); konto = { name: t.name || '', username: t.preferred_username || t.email || '' }; }catch(_){}
    const angemeldetAls = konto && konto.username ? '<p class="ts-klein">Angemeldet als ' + esc(konto.username) + '</p>' : '';
    // Anmeldung (nur verschluesselt im Tresor) fuer die App hinterlegen
    const anmeldungMerken = async (zeit, text)=>{
      Tresor.kvSetzenText('ms_angemeldet_bleiben', 'true');
      if(tok.refresh_token) Tresor.kvSetzenText('ms_eigen_rt', JSON.stringify(tok.refresh_token));
      if(konto) Tresor.kvSetzenText('ms_eigen_konto', JSON.stringify(konto));
      if(zeit) Tresor.kvSetzenText('sync_schluessel_zeit', JSON.stringify(zeit));
      Tresor.kvSetzenText('geraet_dazu', 'true');   // Assistent: Daten kommen aus dem OneDrive, nichts neu einrichten
      Tresor.protokoll('eingerichtet', text);
      for(let i = 0; i < 20; i++){ await Tresor.kvWarten(); if(!Tresor.schreibtNoch()) break; }
      tok = null;
    };
    if(!fern && !datenDa){
      seite('<h1>Keine Daten gefunden</h1>' + angemeldetAls + '<p>In diesem OneDrive gibt es keinen Ordner der App („KVBW Onedrive“). Vielleicht nutzt du auf deinem anderen Gerät ein anderes Microsoft-Konto?</p>' +
        '<button type="button" class="btn-primaer ts-voll" id="tsNochmal">Mit anderem Konto anmelden</button><button type="button" class="ts-link" id="tsZurueck">Zurück</button><div class="ts-fehler" id="tsFehler"></div>');
      $('tsNochmal').onclick = ()=> weiteresGeraetAnmelden(); $('tsZurueck').onclick = ()=> neuEinrichten(); return;
    }
    if(!fern){   // Daten da, aber noch kein Geraet mit Passwort: hier eines festlegen (vorher Sackgasse)
      seite('<h1>Deine Daten sind da</h1>' + angemeldetAls + '<p>Dein anderes Gerät nutzt noch kein App-Passwort. Lege hier eines fest, dann geht es mit deinen Daten aus dem OneDrive weiter.</p>' +
        '<p class="ts-klein"><b>Wichtig:</b> Danach gleicht dein anderes Gerät erst wieder ab, wenn du es auch umstellst (dort Einstellungen › App-Sperre › „Jetzt umstellen“, mit demselben Passwort).</p>' +
        passwortFelder() + '<div class="ts-fehler" id="tsFehler"></div><button type="button" class="btn-primaer ts-voll" id="tsWeiter">Weiter</button><button type="button" class="ts-link" id="tsZurueck">Zurück</button>');
      const lesen = passwortFelderVerdrahten(); $('tsZurueck').onclick = ()=> neuEinrichten();
      $('tsWeiter').onclick = async ()=>{
        const r = lesen(); if(r.fehler){ $('tsFehler').textContent = r.fehler; return; }
        const b = $('tsWeiter'); b.disabled = true; b.textContent = 'Wird eingerichtet …';
        try{ const { code } = await Tresor.einrichten(r.pw); passwortMerken(r.pw); await anmeldungMerken('', 'Weiteres Gerät: neues Passwort, Daten aus dem OneDrive'); codeZeigen(code, ()=> passkeyAnbieten(r.pw)); }
        catch(e){ $('tsFehler').textContent = 'Einrichten fehlgeschlagen: ' + (e.message || e); b.disabled = false; b.textContent = 'Weiter'; }
      };
      return;
    }
    seite('<h1>Mit deinen Geräten verbinden</h1>' + angemeldetAls +
      '<p>Gib das Passwort ein, das du auf deinem anderen Gerät verwendest. Es gilt dann auch hier, ebenso dein Wiederherstellungsschlüssel.</p>' +
      '<label class="ts-feld"><span id="tsPwTitel">Passwort deines anderen Geräts</span><input type="password" id="tsPw" autocomplete="current-password"></label>' +
      '<div class="ts-fehler" id="tsFehler"></div><button type="button" class="btn-primaer ts-voll" id="tsWeiter">Verbinden</button>' +
      '<button type="button" class="ts-link" id="tsMitCode">Stattdessen mit Wiederherstellungsschlüssel</button><button type="button" class="ts-link" id="tsZurueck">Zurück</button>');
    let mitCode = false;
    $('tsMitCode').onclick = ()=>{ mitCode = true; $('tsPw').type = 'text'; $('tsPw').placeholder = 'XXXXX-XXXXX-XXXXX-XXXXX-XXXXX'; $('tsPwTitel').textContent = 'Wiederherstellungsschlüssel'; $('tsMitCode').remove(); };
    $('tsZurueck').onclick = ()=> neuEinrichten();
    setTimeout(()=> $('tsPw').focus(), 50);
    $('tsWeiter').onclick = async ()=>{
      const pw = $('tsPw').value; if(!pw){ $('tsFehler').textContent = 'Bitte eingeben.'; return; }
      const b = $('tsWeiter'); b.disabled = true; b.textContent = 'Prüfe …';
      let ok = false; try{ ok = await Tresor.einrichtenMitInfo(fern, pw, mitCode); }catch(e){ console.warn(e); }
      if(!ok){ b.disabled = false; b.textContent = 'Verbinden'; $('tsFehler').textContent = mitCode ? 'Der Schlüssel passt nicht.' : 'Das Passwort passt nicht zu deinem anderen Gerät.'; return; }
      await anmeldungMerken(fern.geaendert || new Date().toISOString(), 'Weiteres Gerät: mit dem Schlüssel aus dem OneDrive verbunden');
      passkeyAnbieten(mitCode ? null : pw);
    };
  }

  // ---------- Umzug der vorhandenen Daten ----------
  function fernInfo(){ try{ const f = JSON.parse(sessionStorage.getItem('umzug_fern_info') || 'null'); return f && f.pruef && f.pw ? f : null; }catch(_){ return null; } }
  function umzugSeite(fehler){
    const fern = fernInfo();
    if(fern){
      // anderes Geraet hat schon einen Tresor: dessen Schluessel uebernehmen (gleiches Passwort, gemeinsamer verschluesselter Abgleich)
      seite('<h1>Passwortschutz einrichten</h1>' +
        '<p>Auf einem anderen Gerät hast du den Passwortschutz schon eingerichtet. Gib das <b>Passwort von dort</b> ein – es gilt dann auch hier, ebenso dein Wiederherstellungsschlüssel.</p>' +
        '<p class="ts-klein">Alle Daten auf diesem Gerät werden neu verschlüsselt und anschließend vollständig nachgeprüft. Geht etwas schief, bleibt alles, wie es war.</p>' +
        '<label class="ts-feld"><span>Passwort deines anderen Geräts</span><input type="password" id="tsPw" autocomplete="current-password"></label>' +
        '<div class="ts-fehler" id="tsFehler">' + esc(fehler || '') + '</div>' +
        '<button type="button" class="btn-primaer ts-voll" id="tsWeiter">Umstellen</button>' +
        '<button type="button" class="ts-link" id="tsMitCode">Stattdessen mit Wiederherstellungsschlüssel</button>' +
        (UMZUG_PFLICHT ? '' : '<button type="button" class="ts-link" id="tsSpaeter">Später</button>'));
      if($('tsSpaeter')) $('tsSpaeter').onclick = ()=>{ try{ sessionStorage.removeItem('umzug_jetzt'); }catch(_){} location.reload(); };
      let mitCode = false;
      $('tsMitCode').onclick = ()=>{ mitCode = true; $('tsPw').type = 'text'; $('tsPw').placeholder = 'XXXXX-XXXXX-XXXXX-XXXXX-XXXXX'; document.querySelector('.ts-feld span').textContent = 'Wiederherstellungsschlüssel'; $('tsMitCode').remove(); };
      $('tsWeiter').onclick = async ()=>{
        const pw = $('tsPw').value; if(!pw){ $('tsFehler').textContent = 'Bitte eingeben.'; return; }
        const b = $('tsWeiter'); b.disabled = true; b.textContent = 'Prüfe …';
        let ok = false; try{ const r = await Krypto.auswickeln(fern, pw, mitCode); if(r){ r.roh.fill(0); ok = true; } }catch(_){}
        if(!ok){ b.disabled = false; b.textContent = 'Umstellen'; $('tsFehler').textContent = mitCode ? 'Der Schlüssel passt nicht.' : 'Das Passwort passt nicht zu deinem anderen Gerät.'; return; }
        umzugAusfuehren(pw, fern, mitCode);
      };
      setTimeout(()=> $('tsPw').focus(), 50);
      return;
    }
    seite('<h1>Passwortschutz einrichten</h1>' +
      '<p>Bisher lag der Schlüssel zu deinen Daten direkt neben den Daten im Browser. Ab jetzt öffnet <b>nur dein Passwort</b> (oder Fingerabdruck / Face ID) die Daten.</p>' +
      '<p class="ts-klein">Dabei werden alle Daten auf diesem Gerät neu verschlüsselt und anschließend vollständig nachgeprüft. Geht etwas schief, bleibt alles, wie es war. Rechnungen und Dateien im OneDrive bleiben unberührt.</p>' +
      passwortFelder() + '<div class="ts-fehler" id="tsFehler">' + esc(fehler || '') + '</div>' +
      '<button type="button" class="btn-primaer ts-voll" id="tsWeiter">Umstellen</button>' +
      (UMZUG_PFLICHT ? '' : '<button type="button" class="ts-link" id="tsSpaeter">Später</button>'));
    const lesen = passwortFelderVerdrahten();
    if($('tsSpaeter')) $('tsSpaeter').onclick = ()=>{ try{ sessionStorage.removeItem('umzug_jetzt'); }catch(_){} location.reload(); };
    $('tsWeiter').onclick = async ()=>{
      const r = lesen(); if(r.fehler){ $('tsFehler').textContent = r.fehler; return; }
      umzugAusfuehren(r.pw);
    };
  }
  async function umzugAusfuehren(pw, fern, mitCode){
    seite('<h1>Daten werden umgestellt …</h1><p id="tsStand">Bitte die App offen lassen.</p>');
    const stand = (t)=>{ const el = $('tsStand'); if(el) el.textContent = t; };
    let tresorAngelegt = false;
    try{
      lsSet(UMZUG_KEY, 'laeuft');
      stand('Bisherige Daten werden gelesen …');
      await cfg.altStart();
      const alt = Speicher.altAlles();
      const schluessel = Object.keys(alt);
      if(!schluessel.length) throw new Error('Im bisherigen Speicher wurden keine Daten gefunden.');
      // Minuten der bisherigen App-Sperre fuer die automatische Sperre uebernehmen
      try{ const as = JSON.parse(lsGet('app_sperre') || 'null'); const e = JSON.parse(alt.einstellungen || '{}') || {};
        if(as && Number(as.minuten) > 0 && !e.sperreMinuten){ e.sperreMinuten = Math.max(5, Number(as.minuten)); alt.einstellungen = JSON.stringify(e); } }catch(_){}
      let code = null;
      if(fern){
        stand('Schlüssel deines anderen Geräts wird übernommen …');
        if(!await Tresor.einrichtenMitInfo(fern, pw, !!mitCode)) throw new Error('Das Passwort passt nicht zu deinem anderen Gerät.');
        tresorAngelegt = true;
        LS_setzenIntern('sync_schluessel_zeit', JSON.stringify(fern.geaendert || new Date().toISOString()));
      } else {
        stand('Neuer Schlüssel wird erzeugt …');
        code = (await Tresor.einrichten(pw)).code; tresorAngelegt = true;
      }
      stand('Daten werden verschlüsselt (' + schluessel.length + ' Einträge) …');
      schluessel.forEach((k)=> Tresor.kvSetzenText(k, alt[k]));
      for(let i = 0; i < 20; i++){ await Tresor.kvWarten(); if(!Tresor.schreibtNoch()) break; }
      // Gegenprobe mit dem neuen Passwort: sperren, oeffnen, jeden Eintrag vergleichen
      stand('Nachprüfung …');
      Tresor.sperren();
      if(!await Tresor.entsperren(pw, !!mitCode)) throw new Error('Der neue Tresor ließ sich mit dem Passwort nicht öffnen.');
      const falsch = schluessel.filter((k)=> Tresor.kvText(k) !== alt[k]);
      if(falsch.length || Tresor.nichtLesbar().length) throw new Error('Nachprüfung fehlgeschlagen (' + (falsch.length || Tresor.nichtLesbar().length) + ' Einträge)');
      lsSet(UMZUG_KEY, 'kopiert');   // ab hier gilt der Tresor; ein Abbruch wird beim naechsten Start abgeschlossen
      stand('Fotos werden neu verschlüsselt …');
      const fotos = await fotosUmziehen(await altSchluessel());
      Tresor.protokoll('umzug', 'Daten aus dem bisherigen Speicher übernommen (' + schluessel.length + ' Einträge, ' + fotos + ' Fotos)');
      try{ sessionStorage.removeItem('umzug_fern_info'); }catch(_){}
      if(code) codeZeigen(code, async ()=>{ await umzugAbschliessen(); passkeyAnbieten(pw, true); });
      else { await umzugAbschliessen(); passkeyAnbieten(mitCode ? null : pw, true); }
    }catch(e){
      console.error('Umzug', e);
      if(lsGet(UMZUG_KEY) === 'kopiert'){
        // Daten sind sicher im Tresor; nur die Fotos fehlen noch -> beim naechsten Start erneut (alter Schluessel bleibt bis dahin)
        seite('<h1>Fast fertig</h1><div class="ts-fehler">' + esc(e.message || e) + '</div><p>Deine Daten sind umgestellt. Die Fotos werden beim nächsten Start noch einmal versucht.</p><button type="button" class="btn-primaer ts-voll" id="tsOk">Neu laden</button>');
        $('tsOk').onclick = ()=> location.reload(); return;
      }
      if(tresorAngelegt) try{ await Tresor.allesLoeschen(); }catch(_){}
      lsSet(UMZUG_KEY, null);
      seite('<h1>Umstellung abgebrochen</h1><div class="ts-fehler">' + esc(e.message || e) + '</div><p>Es wurde nichts verändert – deine Daten sind wie bisher da.</p><button type="button" class="btn-primaer ts-voll" id="tsOk">Zurück zur App</button>');
      $('tsOk').onclick = ()=>{ try{ sessionStorage.removeItem('umzug_jetzt'); }catch(_){} location.reload(); };
    }
  }
  // Fotos nachholen (falls noch alte da) und den bisherigen Speicher samt Schluessel loeschen
  async function umzugAbschliessen(){
    const k = await altSchluessel();
    await fotosUmziehen(k);   // wirft, falls ein Foto nicht geht -> alter Speicher bleibt, naechster Start versucht es erneut
    await altLoeschen();
    lsSet(UMZUG_KEY, null);
    try{ sessionStorage.removeItem('umzug_jetzt'); }catch(_){}
    Tresor.protokoll('umzug', 'Bisheriger Speicher samt Geräteschlüssel gelöscht');
  }

  // ---------- Fingerabdruck / Face ID anbieten ----------
  async function passkeyAnbieten(pw, nachUmzug){
    if(!pw) return appStarten();
    let geht = false; try{ geht = await Tresor.passkeyUnterstuetzt() && !(await Tresor.passkeys()).length; }catch(_){}
    if(!geht){ pw = null; return appStarten(); }
    seite('<h1>Fingerabdruck / Face ID</h1>' + (nachUmzug ? '<p>✓ Die Umstellung ist abgeschlossen.</p>' : '') + '<p>Damit entsperrst du die App auf diesem Gerät künftig ohne Passwort. Passwort und Wiederherstellungsschlüssel bleiben gültig.</p>' +
      '<div class="ts-fehler" id="tsFehler"></div><button type="button" class="btn-primaer ts-voll" id="tsPkJetzt">Jetzt einrichten</button>' +
      '<button type="button" class="ts-link" id="tsPkSpaeter">Später</button>' +
      '<p class="ts-klein" style="margin-top:18px;">Später geht es unter Einstellungen › Sicherheit.</p>');
    const weiter = ()=>{ pw = null; appStarten(); };
    $('tsPkSpaeter').onclick = weiter;
    $('tsPkJetzt').onclick = async ()=>{
      const b = $('tsPkJetzt'), f = $('tsFehler'); b.disabled = true; f.textContent = '';
      const name = /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android-Handy' : 'Dieses Gerät';
      let r; try{ r = await Tresor.passkeyEinrichten(pw, name); }catch(e){ r = { fehler: (e && e.message) || String(e) }; }
      if(r && r.ok) return weiter();
      b.disabled = false;
      const t = { abbruch: 'Abgebrochen. Du kannst es noch einmal versuchen oder „Später“ klicken.', kein_prf: 'Dieses Gerät bzw. dieser Passwort-Manager unterstützt das Entsperren per Passkey noch nicht. Bitte System und Browser aktualisieren.', vorhanden: 'Auf diesem Gerät ist bereits ein Passkey eingerichtet.' }[r && r.fehler];
      f.textContent = t || ('Einrichten fehlgeschlagen: ' + ((r && r.fehler) || 'unbekannter Fehler'));
    };
  }

  // ---------- Sperrseite ----------
  // Fehlversuche: ab dem 5. steigende Wartezeit (30 s … 15 min), 24 h ohne Fehlversuch setzt zurueck
  function fehlLesen(){ try{ const e = JSON.parse(lsGet(FEHL_KEY) || '{}') || {}; return Date.now() - (Number(e.zuletzt) || 0) > 24 * 3600000 ? {} : e; }catch(_){ return {}; } }
  function fehlSetzen(o){ lsSet(FEHL_KEY, o && o.fehl ? JSON.stringify(o) : null); }
  function warteRest(){ return Math.max(0, (Number(fehlLesen().warteBis) || 0) - Date.now()); }
  function fehlZaehlen(){ const e = fehlLesen(); e.fehl = (Number(e.fehl) || 0) + 1; e.zuletzt = Date.now(); if(e.fehl >= 5) e.warteBis = Date.now() + Math.min(15 * 60000, 30000 * Math.pow(2, e.fehl - 5)); fehlSetzen(e); return e; }
  function wartezeitText(ms){ const s = Math.ceil(ms / 1000); return s >= 60 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' min' : s + ' s'; }
  // Wunsch 23.12.2026: Der Fingerabdruck startet nicht mehr von selbst (das Fenster des Geraets dunkelte jeden Start ab),
  // sondern durch Antippen des Symbols auf der Sperrseite.
  const FINGER_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M5.200 6.200C7 4.400 9.400 3.400 12 3.400s5 1 6.800 2.800"/><path d="M3.600 11.500C5 8.200 8.200 6.300 12 6.300s7 1.900 8.400 5.200"/><path d="M6 18.500c-.8-1.700-1.100-3.200-1-4.700C5.300 10.900 8.300 9.200 12 9.200s6.700 1.700 7 4.600c.1 1-.4 2.200-1.700 2.200-2.500 0-1.700-3.800-5.300-3.800-2.500 0-4 1.500-3.800 3.700.1 2 .9 3.500 2.200 4.900"/><path d="M12 15.200c.2 3 1.900 4.700 4.800 4.900"/></g></svg>';
  // ---------- Microsoft-Anmeldung VOR dem Entsperren (Wunsch 29.11.2026) ----------
  // Muss man sich bei Microsoft neu anmelden, kam das bisher erst nach dem Entsperren -- die Anmeldung laedt die Seite
  // neu, danach war die App wieder gesperrt: zweimal hintereinander anmelden. Ist die stille Erneuerung gescheitert
  // (Microsoft verlangt eine Eingabe), bietet die Sperrseite die Anmeldung jetzt vorher an. Den Code verarbeitet die
  // App wie gewohnt nach dem Entsperren (MsEigen.rueckkehr) -- also nur einmal entsperren.
  function msStillGescheitertJetzt(){
    // gerade von der stillen Erneuerung zurueck, Microsoft wollte eine Eingabe: Fehlschlag merken, Adresse saeubern
    try{
      const q = new URLSearchParams(location.search);
      if(!q.has('error') || !q.has('state')) return false;
      const p = JSON.parse(sessionStorage.getItem('ms_eigen_pkce') || 'null');
      if(!p || !p.still || p.state !== q.get('state')) return false;
      sessionStorage.removeItem('ms_eigen_pkce'); history.replaceState(null, '', location.pathname);
      MsErneuerung.fehlMerken(); console.warn('Stille Erneuerung der Microsoft-Anmeldung', q.get('error'));
      return true;
    }catch(_){ return false; }
  }
  function msAnmeldungVorherNoetig(){
    try{
      if(sessionStorage.getItem('demo_modus')) return false;
      const q = new URLSearchParams(location.search); if(q.has('code')) return false;   // gerade angemeldet
      const o = MsErneuerung.lesen();
      // Wunsch 11.12.2026: nur anbieten, wenn die bisherige Anmeldung wirklich (bald) ablaeuft -- Microsoft-Schluessel
      // gelten 24 h ab der Anmeldung. Vorher laeuft die App angemeldet weiter; die Sperrseite meldete sonst
      // „Anmeldung erneuern“, obwohl nach dem Entsperren alles verbunden war.
      return o.art === 'eigen' && !!o.fehl && o.fehl > (o.am || 0) && Date.now() - (o.am || 0) > 23 * 3600000;
    }catch(_){ return false; }
  }
  async function msVorherAnmelden(){
    if(navigator.onLine === false){ const f = $('tsFehler'); if(f) f.textContent = 'Dafür ist eine Internetverbindung nötig.'; return; }
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48))), state = b64url(crypto.getRandomValues(new Uint8Array(18)));
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    try{ sessionStorage.setItem('ms_eigen_pkce', JSON.stringify({ verifier, state, t: Date.now() })); }catch(_){ return; }
    location.assign(MS.auth + '/authorize?' + new URLSearchParams({ client_id: MS.client, response_type: 'code', redirect_uri: MS.zurueck, response_mode: 'query',
      scope: MS.scope, state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' }).toString());
  }
  // „Was ist in Pro enthalten?“ auf der Sperrseite (Wunsch 11.12.2026). Testen/Abschliessen braucht das Konto im Tresor:
  // der Knopf merkt sich den Wunsch (sessionStorage), nach dem Entsperren oeffnet die App gleich die Pro-Seite.
  // Die Liste entspricht ansichtKontoPro() in der App -- bei Aenderungen dort hier mitziehen.
  const PRO_LISTE = [['LS/PT-Rechnungen und GKV-Dokumentation', 1], ['Briefversand über Guthaben', 1], ['Fahrtenbuch', 0], ['Live-Dienstansicht mit Uhr', 0],
    ['Karten, auch offline', 0], ['Quartalsabrechnungen an vertretene Ärzte', 0], ['Kontoauszug einlesen', 0], ['Erinnerungen an noch nicht bezahlte Rechnungen', 0],
    ['Quartalsübersicht und Dienststatistik', 0], ['Export als Excel/CSV', 0], ['Fotodokumentation je Fall (z.\u00a0B. Abrechnungsschein, Arztbrief, EKG)', 0]];
  const PRO_CLIPS_S = [['dienst', 'Live-Dienstansicht mit Uhr'], ['verwaltung', 'Erinnerungen an offene Rechnungen'], ['fahrtenbuch', 'Fahrtenbuch'], ['statistik', 'Quartalsübersicht & Abrechnung']];
  function proNachEntsperren(){ try{ return sessionStorage.getItem('nach_entsperren_pro') === '1'; }catch(_){ return false; } }
  function proInfoSeite(fehler){
    const z = (a)=> a ? '<i class="ts-pro-ok">✓</i>' : '<i class="ts-pro-no">–</i>';
    seite('<h1>Pro</h1>' +
      '<div class="ts-pro-tab"><span></span><b>Basis</b><b>Pro</b>' + PRO_LISTE.map(([t, b])=> '<span>' + t + '</span>' + z(b) + z(1)).join('') + '</div>' +
      '<p class="ts-klein">Briefe sind im Abo nicht enthalten – sie werden immer über das Guthaben bezahlt.</p>' +
      '<div class="ts-pro-clips">' + PRO_CLIPS_S.map(([d, t])=> '<figure><video muted loop playsinline autoplay preload="metadata" poster="clips/' + d + '.jpg" src="clips/' + d + '.webm"></video><figcaption>' + t + '</figcaption></figure>').join('') + '</div>' +
      '<p class="ts-pro-preis"><b>30 Tage kostenlos testen</b>, danach 5,00 € / Monat, 13,50 € / Quartal oder 50,00 € / Jahr (12 Monate zum Preis von 10 + 3 Freibriefe).</p>' +
      '<button type="button" class="btn-primaer ts-voll" id="tsProTesten">Pro testen oder Abo wählen</button>' +
      '<p class="ts-klein">Dafür zuerst entsperren – danach öffnet sich die Pro-Seite.</p>' +
      '<button type="button" class="btn-sekundaer ts-voll" id="tsProDemo2">Pro-Demo starten</button>' +
      '<button type="button" class="ts-link" id="tsProZurueck">Zurück</button>');
    document.getElementById('tsProTesten').onclick = ()=>{ try{ sessionStorage.setItem('nach_entsperren_pro', '1'); }catch(_){} sperre(fehler); };
    document.getElementById('tsProDemo2').onclick = ()=> proDemoLos();
    document.getElementById('tsProZurueck').onclick = ()=> sperre(fehler);
  }
  // Alpha: alle haben Pro -- die Karte erscheint nur, wenn das Konto in der Statistik testweise auf Basis gestellt ist (pro_kurz = '0')
  function proDemoZeigen(){ try{ return localStorage.getItem('pro_kurz') === '0'; }catch(_){ return false; } }
  function proDemoLos(){ try{ sessionStorage.setItem('demo_modus', '1'); sessionStorage.setItem('demo_frei', '1'); sessionStorage.removeItem('reload_ansicht'); window.__keinMerken = true; }catch(_){ return; } location.reload(); }
  let fingerGestartet = false;
  async function sperre(fehler){
    let pk = [], pkGeht = false;
    try{ pkGeht = await Tresor.passkeyUnterstuetzt(); if(pkGeht) pk = await Tresor.passkeys(); }catch(_){}
    const pkAngebot = pkGeht && !pk.length;
    msStillGescheitertJetzt();
    const msVorher = msAnmeldungVorherNoetig();
    let msFrisch = false; try{ msFrisch = new URLSearchParams(location.search).has('code') && !!JSON.parse(sessionStorage.getItem('ms_eigen_pkce') || 'null'); }catch(_){}
    seite('<h1 class="ts-unsichtbar">' + APP_NAME + '</h1>' + (pk.length ? '' : '<p class="ts-gesperrt-text">Die App ist gesperrt.</p>') +
      (msVorher ? '<div class="ts-ms-vorher" id="tsMsVorher"><b>Microsoft-Anmeldung erneuern</b><span>Am besten jetzt zuerst bei Microsoft anmelden – dann musst du danach nur einmal entsperren.</span><button type="button" class="btn-sekundaer ts-voll" id="tsMsAn">Bei Microsoft anmelden</button></div>' : '') +
      (msFrisch ? '<div class="ts-ms-vorher ok" id="tsMsOk">✓ Bei Microsoft angemeldet – jetzt nur noch entsperren.</div>' : '') +
      // 22.12.2026: Hinweis ueber dem Passwortfeld (klebte vorher ohne Abstand unter der Pro-Karte)
      (proNachEntsperren() ? '<div class="ts-ms-vorher ok" id="tsProDanach">Nach dem Entsperren öffnet sich die Pro-Seite zum Testen oder Abschließen.</div>' : '') +
      '<div class="ts-fehler" id="tsFehler" role="alert">' + esc(fehler || '') + '</div>' +
      '<form id="tsForm" autocomplete="on">' + nutzerFeld() +
      '<label class="ts-feld"><span>Passwort</span><input type="password" id="tsPw" name="password" autocomplete="current-password"></label>' +
      (pkAngebot ? '<label class="ts-check"><input type="checkbox" id="tsPkWunsch"> Danach Fingerabdruck / Face ID einrichten</label>' : '') +
      '<button type="submit" class="btn-primaer ts-voll" id="tsAuf">Entsperren</button></form>' +
      '<button type="button" class="ts-link" id="tsCodeWeg">Passwort vergessen? Mit Wiederherstellungsschlüssel</button>' +
      // Wunsch 11.12.2026: Blickfang -- Pro in der Demo ausprobieren (Alpha: nur bei testweise auf Basis gestelltem Konto)
      (proDemoZeigen() ? (pk.length ? '<details class="ts-pro-demo ts-pro-kurz" id="tsProDemo"><summary><span class="ts-pro-marke">PRO</span>Funktionen ausprobieren</summary>' : '<div class="ts-pro-demo" id="tsProDemo"><b><span class="ts-pro-marke">PRO</span>Alle Pro-Funktionen ausprobieren</b>') +
        '<span>Live-Dienst mit Uhr, Fahrtenbuch, Erinnerungen an offene Rechnungen und Quartalsstatistik – in der Demo mit Beispieldaten. Deine eigenen Daten bleiben dabei gesperrt.</span>' +
        '<button type="button" class="btn-sekundaer ts-voll" id="tsProDemoKn">Pro-Demo starten</button>' +
        '<button type="button" class="ts-link" id="tsProInfo">Was ist in Pro enthalten?</button>' + (pk.length ? '</details>' : '</div>') : '') +
      // Wunsch 24.12.2026: Symbol dort, wo beim Galaxy S23 der Sensor unter dem Display liegt; der Finger bleibt nach dem Antippen einfach liegen
      (pk.length ? '<button type="button" class="ts-finger" id="tsPasskey" aria-label="Mit Fingerabdruck oder Face ID entsperren"><span class="ts-finger-kreis">' + FINGER_SVG + '</span><span>Zum Entsperren antippen</span></button>' : ''), 'sperre');
    if(pk.length) document.querySelector('#tresorSeite .ts-karte').classList.add('ts-mit-finger');
    { const k = $('tsProDemoKn'); if(k) k.onclick = ()=> proDemoLos(); }
    { const k = $('tsProInfo'); if(k) k.onclick = ()=> proInfoSeite(fehler); }
    if($('tsMsAn')) $('tsMsAn').onclick = ()=>{ $('tsMsAn').disabled = true; msVorherAnmelden().finally(()=>{ const b = $('tsMsAn'); if(b) b.disabled = false; }); };
    let uhr = null;
    const warteAnzeigen = ()=>{
      const b = $('tsAuf'), f = $('tsFehler'); if(!b){ clearInterval(uhr); return; }
      const w = warteRest();
      if(w > 0){ b.disabled = true; f.textContent = 'Zu viele Fehlversuche – bitte ' + wartezeitText(w) + ' warten.'; }
      else { clearInterval(uhr); uhr = null; b.disabled = false; if(/^Zu viele/.test(f.textContent)) f.textContent = ''; }
    };
    const warteStarten = ()=>{ if(uhr) clearInterval(uhr); warteAnzeigen(); if(warteRest() > 0) uhr = setInterval(warteAnzeigen, 1000); };
    $('tsForm').onsubmit = async (ev)=>{
      ev.preventDefault();
      if(warteRest() > 0) return warteStarten();
      const b = $('tsAuf'); b.disabled = true; b.textContent = 'Prüfe …';
      const pw = $('tsPw').value, pkFeld = $('tsPkWunsch'), pkWunsch = !!(pkFeld && pkFeld.checked);
      let ok = false, technisch = null;
      try{ ok = await Tresor.entsperren(pw, false); }catch(err){ technisch = err || new Error('unbekannter Fehler'); }
      if(!ok && !technisch && Krypto.technischerFehler) technisch = Krypto.technischerFehler();
      if(!ok && technisch){
        console.error('Entsperren: technischer Fehler', technisch);
        b.disabled = false; b.textContent = 'Entsperren';
        $('tsFehler').textContent = 'Technischer Fehler beim Entsperren – das Passwort wurde nicht geprüft und der Versuch nicht gezählt. Bitte mit Internetverbindung neu laden und noch einmal versuchen. (' + String(technisch.message || technisch).slice(0, 120) + ')';
        return;
      }
      if(ok){
        if(Tresor.passwortRegelFehler(pw)){ fehlSetzen(null); return neuesPasswortSeite(pw, false, 'Dein Passwort erfüllt die Sicherheitsregeln nicht mehr. Bitte lege jetzt ein neues fest – erst dann geht es weiter.', pkWunsch); }
        return nachEntsperren(pkWunsch ? pw : null);
      }
      const e = fehlZaehlen();
      b.disabled = false; b.textContent = 'Entsperren';
      $('tsFehler').textContent = 'Passwort falsch' + (e.fehl >= 3 && e.fehl < 5 ? ' (' + e.fehl + '. Fehlversuch – ab dem 5. folgt eine Wartezeit)' : '') + '.';
      $('tsPw').select();
      if(warteRest() > 0) warteStarten();
    };
    if(warteRest() > 0) warteStarten();
    $('tsCodeWeg').onclick = ()=> mitCode();
    const pkKn = $('tsPasskey'); if(pkKn) fingerHoehe(pkKn);
    if(pkKn){
      pkKn.onclick = async ()=>{
        pkKn.disabled = true;
        const r = await Tresor.passkeyEntsperren();
        if(r === true) return nachEntsperren(null);
        pkKn.disabled = false;
        const f = $('tsFehler'); if(f) f.textContent = r === 'abbruch' ? '' : String(r);
      };
      // Wunsch 24.12.2026: auf Wunsch (Einstellungen › Sicherheit) geht das Fenster beim Öffnen von selbst auf, einmal je Start
      let sofort = false; try{ sofort = localStorage.getItem('finger_sofort') === '1'; }catch(_){}
      if(sofort && !fehler && !msVorher && !fingerGestartet && !document.hidden){ fingerGestartet = true; setTimeout(()=>{ if(pkKn.isConnected && !pkKn.disabled) pkKn.click(); }, 350); }
    } else setTimeout(()=>{ const p = $('tsPw'); if(p) p.focus(); }, 50);
  }
  function neuesPasswortSeite(altGeheim, mitCode, hinweis, pkWunsch){
    seite('<h1>Neues Passwort</h1>' + (hinweis ? '<p>' + esc(hinweis) + '</p>' : '') + passwortFelder() + '<div class="ts-fehler" id="tsFehler"></div><button type="button" class="btn-primaer ts-voll" id="tsSetzen">Speichern</button>');
    const lesen = passwortFelderVerdrahten();
    $('tsSetzen').onclick = async ()=>{
      const r = lesen(); if(r.fehler){ $('tsFehler').textContent = r.fehler; return; }
      const b = $('tsSetzen'); b.disabled = true; b.textContent = 'Wird gespeichert …';
      if(!await Tresor.passwortAendern(altGeheim, mitCode, r.pw)){ b.disabled = false; b.textContent = 'Speichern'; $('tsFehler').textContent = 'Speichern fehlgeschlagen.'; return; }
      passwortMerken(r.pw); nachEntsperren(pkWunsch ? r.pw : null);
    };
  }
  function mitCode(){
    seite('<h1>Wiederherstellungsschlüssel</h1><p>Den Schlüssel eingeben (Bindestriche und Groß-/Kleinschreibung egal).</p>' +
      '<label class="ts-feld"><span>Schlüssel</span><input type="text" id="tsCodeIn" autocomplete="off" spellcheck="false" placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"></label>' +
      '<div class="ts-fehler" id="tsFehler"></div><button type="button" class="btn-primaer ts-voll" id="tsOk">Weiter</button><button type="button" class="ts-link" id="tsZurueck">Zurück</button>' +
      '<button type="button" class="ts-link" id="tsZuruecksetzen" style="color:#c62828;">Weder Passwort noch Schlüssel? Gerät zurücksetzen …</button>');
    $('tsZurueck').onclick = ()=> sperre();
    $('tsZuruecksetzen').onclick = zuruecksetzenSeite;
    $('tsOk').onclick = async ()=>{
      const b = $('tsOk'); b.disabled = true;
      const code = $('tsCodeIn').value;
      let passt = false, technisch = null;
      try{ passt = await Tresor.entsperren(code, true); }catch(err){ technisch = err || new Error('unbekannter Fehler'); }
      if(!passt && !technisch && Krypto.technischerFehler) technisch = Krypto.technischerFehler();
      if(!passt){ b.disabled = false; $('tsFehler').textContent = technisch ? 'Technischer Fehler – der Schlüssel wurde nicht geprüft. Bitte mit Internetverbindung neu laden und noch einmal versuchen.' : 'Der Schlüssel passt nicht.'; return; }
      neuesPasswortSeite(code, true);
    };
  }
  // Letzter Ausweg: Tresor auf diesem Geraet loeschen. Rechnungen/Dateien im OneDrive bleiben; Faelle kommen ueber den Abgleich zurueck.
  function zuruecksetzenSeite(){
    seite('<h1>Gerät zurücksetzen</h1><p>Ohne Passwort und Wiederherstellungsschlüssel lassen sich die Daten auf diesem Gerät nicht mehr öffnen – auch nicht vom Entwickler.</p>' +
      '<p>Beim Zurücksetzen werden sie <b>endgültig gelöscht</b>. Rechnungen, Übersicht und Dateien in deinem OneDrive bleiben erhalten; Fälle, die schon abgeglichen waren, holt die App nach der Neueinrichtung von dort zurück.</p>' +
      '<label class="ts-feld"><span>Zur Bestätigung LÖSCHEN eintippen</span><input type="text" id="tsBest" autocomplete="off"></label>' +
      '<button type="button" class="btn-primaer ts-voll" id="tsWeg" disabled style="background:#c62828;">Alle Daten auf diesem Gerät löschen</button><button type="button" class="ts-link" id="tsZurueck">Abbrechen</button>');
    $('tsBest').oninput = (e)=>{ $('tsWeg').disabled = e.target.value.trim().toUpperCase() !== 'LÖSCHEN'; };
    $('tsZurueck').onclick = ()=> sperre();
    $('tsWeg').onclick = async ()=>{
      $('tsWeg').disabled = true;
      try{ await Tresor.allesLoeschen(); }catch(_){}
      await new Promise((ok)=>{ const r = indexedDB.deleteDatabase('rechnung_doku'); r.onsuccess = r.onerror = ()=> ok(); r.onblocked = ()=> setTimeout(ok, 1500); });
      fehlSetzen(null); location.reload();
    };
  }
  async function nachEntsperren(pkPw){
    fehlSetzen(null);
    if(lsGet(UMZUG_KEY) === 'kopiert'){
      seite('<h1>Umstellung wird abgeschlossen …</h1>');
      try{ await umzugAbschliessen(); }catch(e){ console.warn('Umzug abschließen', e); }
    }
    if(pkPw) return passkeyAnbieten(pkPw);
    appStarten();
  }

  // ---------- Passwortfelder: Auge zum Anzeigen (Wunsch 21.11.2026) ----------
  // Jedes Passwortfeld der App (Sperrseite, Einrichtung, Einstellungen) bekommt rechts ein Auge; anklicken zeigt das
  // Passwort im Klartext, nochmal anklicken verbirgt es wieder. Gilt auch fuer spaeter eingeblendete Felder.
  (function(){
    if(global.__pwAuge || typeof document === 'undefined') return; global.__pwAuge = true;
    const AUF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    const ZU = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/></svg>';
    const st = document.createElement('style');
    st.textContent = '.pw-huelle{position:relative; display:block; width:100%;} .pw-huelle:not(.schmal) > input{width:100%;} .pw-huelle > input{box-sizing:border-box; padding-right:48px !important;}' +
      '.pw-huelle.schmal{display:inline-block; width:auto; vertical-align:middle;}' +
      '.pw-auge{position:absolute; right:4px; top:50%; transform:translateY(-50%); width:40px !important; height:40px; min-height:0 !important; margin:0 !important; padding:8px !important; border:none !important; background:none !important; box-shadow:none !important; color:inherit; opacity:.6; cursor:pointer; display:flex; align-items:center; justify-content:center;}' +
      '.pw-auge:hover, .pw-auge.an{opacity:1;} .pw-auge svg{width:22px; height:22px; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round;}';
    function auge(i){
      if(!i || i.dataset.pwAuge || !i.parentNode) return; i.dataset.pwAuge = '1';
      const h = document.createElement('span'); h.className = 'pw-huelle';
      // Feld mit eigener (schmaler) Breite behaelt sie; sonst volle Breite wie bisher
      const eltern = i.parentNode.clientWidth || 0, breit = i.offsetWidth || 0;
      if(breit && eltern && breit < eltern - 4) h.classList.add('schmal');
      // Abstand des Feldes auf die Huelle uebertragen, sonst sitzt das Auge nicht mittig (auch bei nur margin-top)
      ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'].forEach((k)=>{ if(i.style[k]){ h.style[k] = i.style[k]; i.style[k] = '0'; } });
      i.parentNode.insertBefore(h, i); h.appendChild(i);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'pw-auge'; b.tabIndex = -1;
      b.setAttribute('aria-label', 'Passwort anzeigen'); b.innerHTML = AUF;
      b.addEventListener('mousedown', (e)=> e.preventDefault());   // Fokus bleibt im Feld (Tastatur am Handy bleibt offen)
      b.addEventListener('click', (e)=>{ e.preventDefault(); e.stopPropagation();
        const g = i.classList.contains('geheim'), zeigen = g ? !i.classList.contains('offen') : i.type === 'password'; if(g) i.classList.toggle('offen', zeigen); else i.type = zeigen ? 'text' : 'password';   // .geheim: verdecktes Textfeld (Einstellungen)
        b.innerHTML = zeigen ? ZU : AUF; b.classList.toggle('an', zeigen); b.setAttribute('aria-label', zeigen ? 'Passwort verbergen' : 'Passwort anzeigen'); });
      h.appendChild(b);
    }
    const alle = (w)=>{ if(w && w.querySelectorAll) w.querySelectorAll('input[type=password], input.geheim').forEach(auge); };
    const los = ()=>{
      document.head.appendChild(st); alle(document);
      new MutationObserver((ms)=> ms.forEach((m)=> m.addedNodes.forEach((n)=>{ if(n.nodeType !== 1) return; if(n.matches('input[type=password], input.geheim')) auge(n); else alle(n); })))
        .observe(document.body, { childList: true, subtree: true });
    };
    if(document.body) los(); else document.addEventListener('DOMContentLoaded', los);
  })();

  // ---------- Automatische Erneuerung der Microsoft-Anmeldung (Wunsch 20.11.2026) ----------
  // Microsoft gibt Browser-Apps nur Langzeitschluessel, die 24 h nach der Anmeldung ablaufen. Liegt die letzte
  // Anmeldung 12 h oder mehr zurueck, holt die App beim Start (vor der Sperrseite, damit nur einmal entsperrt
  // wird) ohne Zutun eine neue: kurzer Umweg ueber Microsoft mit prompt=none -- keine Eingabe, keine Kontoauswahl.
  // Geht das nicht (keine Microsoft-Sitzung im Browser), kommt Microsoft mit einem Fehler zurueck; die App laeuft
  // dann wie bisher und meldet die Anmeldung erst, wenn sie wirklich abgelaufen ist.
  // Merker unverschluesselt im localStorage 'ms_erneuerung': nur Zeitpunkte (keine Konto- oder Patientendaten).
  //   am: letzte Anmeldung mit Code (von Hand oder still), art: 'eigen' | 'msal' (Bibliothek, ohne Datentresor),
  //   versuch: letzter stiller Versuch, fehl: letzter Fehlschlag
  const MsErneuerung = (function(){
    const KEY = 'ms_erneuerung', STD = 3600000;
    const NACH = 12 * STD, SPERRE_VERSUCH = 10 * 60000, SPERRE_FEHL = 20 * STD;
    const lesen = ()=>{ try{ return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; }catch(_){ return {}; } };
    const schreiben = (o)=>{ try{ localStorage.setItem(KEY, JSON.stringify(o)); }catch(_){} };
    const aendern = (f)=>{ const o = lesen(); f(o); schreiben(o); };
    function rueckkehrInAdresse(){ try{ const q = new URLSearchParams(location.search); return q.has('code') || q.has('error') || q.has('state'); }catch(_){ return false; } }
    function demo(){ try{ return !!sessionStorage.getItem('demo_modus'); }catch(_){ return false; } }
    // Ist eine stille Erneuerung jetzt dran? (nur wenn die App angemeldet war, online, keine Schleife)
    function faellig(art){
      const o = lesen(), jetzt = Date.now();
      if(!o.am || o.art !== art || demo() || rueckkehrInAdresse() || navigator.onLine === false) return false;
      if(jetzt - o.am < NACH) return false;
      if(o.versuch && jetzt - o.versuch < SPERRE_VERSUCH) return false;
      if(o.fehl && jetzt - o.fehl < SPERRE_FEHL) return false;
      return true;
    }
    // Microsoft in 3 s erreichbar? Sonst nicht umleiten (eine fehlgeschlagene Seite liesse die App haengen).
    async function erreichbar(){
      const ab = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const t = setTimeout(()=>{ try{ ab && ab.abort(); }catch(_){} }, 3000);
      try{ const r = await fetch('https://login.microsoftonline.com/consumers/v2.0/.well-known/openid-configuration', { cache: 'no-store', signal: ab ? ab.signal : undefined }); return r.ok; }
      catch(_){ return false; }
      finally{ clearTimeout(t); }
    }
    return {
      faellig, erreichbar, lesen,
      angemeldet: (art)=> schreiben({ am: Date.now(), art }),
      unbekannt: (art)=>{ const o = lesen(); if(!o.am || o.art !== art) schreiben({ am: 1, art }); },   // angemeldet, Zeitpunkt unbekannt: beim naechsten Start erneuern
      versuchMerken: ()=> aendern((o)=>{ o.versuch = Date.now(); }),
      versuchLief: ()=>{ const v = lesen().versuch; return !!v && Date.now() - v < SPERRE_VERSUCH; },
      fehlMerken: ()=> aendern((o)=>{ o.fehl = Date.now(); delete o.versuch; }),
      vergessen: ()=>{ try{ localStorage.removeItem(KEY); }catch(_){} },
      NACH
    };
  })();
  global.MsErneuerung = MsErneuerung;
  // Vor der Sperrseite: still erneuern (eigene Anmeldung der App). true = Seite wird gerade umgeleitet.
  async function stillErneuern(){
    try{ if(sessionStorage.getItem('msal_notfall')) return false; }catch(_){}
    if(!MsErneuerung.faellig('eigen') || !await MsErneuerung.erreichbar()) return false;
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48))), state = b64url(crypto.getRandomValues(new Uint8Array(18)));
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    try{ sessionStorage.setItem('ms_eigen_pkce', JSON.stringify({ verifier, state, t: Date.now(), still: true })); }catch(_){ return false; }
    MsErneuerung.versuchMerken();
    seite('<h1>Einen Moment …</h1><p>Die Microsoft-Anmeldung wird erneuert.</p>');
    location.replace(MS.auth + '/authorize?' + new URLSearchParams({ client_id: MS.client, response_type: 'code', redirect_uri: MS.zurueck, response_mode: 'query',
      scope: MS.scope, state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'none' }).toString());
    return true;
  }

  // ---------- Start ----------
  async function start(c){
    cfg = c;
    let st;
    try{ st = await Tresor.pruefen(); }
    catch(e){ seite('<h1>Fehler</h1><p>Der Gerätespeicher ist nicht verfügbar: ' + esc(e.message || e) + '</p><p class="ts-klein">Im privaten Modus mancher Browser gibt es keinen dauerhaften Speicher.</p>'); return; }
    if(st === 'nicht_unterstuetzt'){ seite('<h1>Browser zu alt</h1><p>Dieser Browser unterstützt die nötige Verschlüsselung nicht. Bitte einen aktuellen Browser verwenden.</p>'); return; }
    const alt = await altDa();
    if(st === 'neu' && !alt && weiteresGeraetRueckkehrDa()) return weiteresGeraetRueckkehr();
    if(st === 'neu'){
      if(lsGet(UMZUG_KEY) === 'kopiert'){ lsSet(UMZUG_KEY, null); }   // Tresor fehlt trotz Vermerk: wie bisher weiter
      if(!alt) return neuEinrichten();
      let jetzt = UMZUG_PFLICHT; try{ if(sessionStorage.getItem('umzug_jetzt')) jetzt = true; }catch(_){}
      if(jetzt) return umzugSeite();
      // bisheriger Speicher, bis umgestellt wird (eigene Anmeldung: vorher still erneuern)
      if(await stillErneuern()) return;
      await cfg.altStart(); cfg.appLos(); return;
    }
    // Tresor vorhanden
    if(lsGet(UMZUG_KEY) === 'laeuft' && alt){
      // abgebrochener Umzug vor der Nachpruefung: Tresor verwerfen, bisherige Daten sind unveraendert
      try{ await Tresor.allesLoeschen(); }catch(_){}
      lsSet(UMZUG_KEY, null);
      await cfg.altStart(); cfg.appLos(); return;
    }
    if(await stillErneuern()) return;
    return sperre();
  }

  global.TresorStart = { start, sperrenJetzt, codeZeigen, passwortMerken,
    // Einstellungen (bisheriger Speicher): Umzug beim naechsten Laden beginnen
    umzugStarten: ()=>{ try{ sessionStorage.setItem('umzug_jetzt', '1'); }catch(_){} location.reload(); },
    UMZUG_PFLICHT };
})(typeof window !== 'undefined' ? window : globalThis);
