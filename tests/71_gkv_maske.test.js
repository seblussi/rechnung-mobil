// Wunsch 02.12.2026: GKV-Maske in Abschnitten wie LS/PT, „Wegegeld ermitteln“ entfällt, Dokumentation ganz unten mit
// Schnellzugriff Foto/Notiz
const { geraet, oeffnen, appLaeuft } = require("./hilfe");
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll(".beta-overlay.aktiv button")].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); LS.set("live_dienst", null); // ohne laufenden Dienst: neue Faelle leer
  ansichtGkv(); });
  await p.waitForTimeout(1200);
  const a = await p.evaluate(()=>{ const titel = [...document.querySelectorAll(".gkv-abschnitt > .trennlinie")].map(x=> x.textContent);
    const km = document.getElementById("gkvKmBtn"), doku = document.getElementById("gkvDokuBox"), hin = document.getElementById("gkvHinweise"), summe = document.querySelector(".gkv-summe-leiste");
    const nach = (x, y)=> !!(x && y && (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING));
    return { titel, leist: !!document.getElementById("gkvLeistTitel"), kmWeg: !!km && km.hidden && km.offsetParent === null, karte: (document.getElementById("gkvKarteBtn") || {}).hidden, symbole: document.querySelectorAll(".gkv-abschnitt .dz-feld .dz-symbol").length, datumLeer: document.getElementById("gkvDatumText").value === "" && document.getElementById("gkvZeitText").value === "",
      dokuUnten: nach(hin, doku) && nach(doku, summe), schnell: { foto: !!document.querySelector("#gkvDokuBox input[data-dokuschnell=foto][capture]"), text: !!document.querySelector("#gkvDokuBox [data-dokuschnell=text]") },
      eineZeile: (()=>{ const k = document.getElementById("btnDoku").getBoundingClientRect(), s = document.querySelector("#gkvDokuBox .doku-schnell").getBoundingClientRect(); return Math.abs(k.top - s.top) < 8 && s.left >= k.right; })() }; });
  if(process.env.ZIEL){ await p.screenshot({ path: process.env.ZIEL + "/gkv_maske_oben.png" }); await p.evaluate(()=> document.getElementById("gkvDokuBox").scrollIntoView({ block: "center" })); await p.waitForTimeout(300); await p.screenshot({ path: process.env.ZIEL + "/gkv_maske_doku.png" }); }
  pr("GKV-Maske in Abschnitten wie LS/PT (Einsatz, Patient mit Adresse, Routenberechnung, Rechnungspositionen)", a.titel.join("|") === "Einsatz|Patient|Routenberechnung|Rechnungspositionen" && a.leist, a);
  // Wunsch 02.12.2026: Ziffern hinter dem Knopf „Rechnungspositionen“ (wie LS/PT)
  const r = await p.evaluate(async ()=>{ const liste = document.getElementById("gkvListe"), sichtbar = ()=> !!liste.offsetParent;
    const vor = sichtbar(), status = document.getElementById("gkvPosStatus").textContent;
    document.getElementById("gkvPosKnopf").click(); await new Promise(r=> setTimeout(r, 300)); const offen = sichtbar();
    return { vor, offen, status }; });
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + "/gkv_positionen.png" });
  const r2 = await p.evaluate(async ()=>{ const k = [...document.querySelectorAll("#gkvListe input[type=checkbox]")].find(x=> !x.checked); if(k) k.click(); await new Promise(r=> setTimeout(r, 300));
    const summe = document.getElementById("gkvPosSumme").textContent; document.getElementById("gkvPosFertig").click(); await new Promise(r=> setTimeout(r, 300));
    return { summe, zu: !document.getElementById("gkvListe").offsetParent, status: document.getElementById("gkvPosStatus").textContent }; });
  pr("Ziffern erst nach Klick auf „Rechnungspositionen“; Übernehmen schließt, Knopf zeigt Anzahl und Betrag", !r.vor && r.offen && /ausgewählt/.test(r.status) && r2.zu && /Position.* ausgewählt · .*€/.test(r2.status), { r, r2 });
  const pa = await p.evaluate(()=>{ const box = [...document.querySelectorAll(".gkv-abschnitt")].find(x=> /^Patient$/.test(x.querySelector(".trennlinie").textContent.trim()));
    const ids = ["gkvName", "gkvGeb", "gkvAdresse", "gkvPlzOrt", "gkvWaNeu"].filter(i=> box && box.querySelector("#" + i));
    const labels = [...box.querySelectorAll(".feld > label")].map(l=> l.textContent.trim());
    const ohnePlatzhalter = ["gkvName", "gkvGeb", "gkvAdresse", "gkvPlzOrt"].every(i=> !document.getElementById(i).placeholder);
    document.getElementById("gkvWaNeu").click(); const karte = !!box.querySelector("[data-gwakarte] input[data-gwak=name]");
    return { ids, labels, ohnePlatzhalter, karte }; });
  pr("Patient: Adresse und „+ Weitere Adresse“ in der Box, Beschriftung wie LS/PT über leeren Feldern", pa.ids.length === 5 && pa.labels.join("|") === "Nachname, Vorname|Geburtsdatum (TT.MM.JJJJ)|Straße + Hausnummer|PLZ + Stadt" && pa.ohnePlatzhalter && pa.karte, pa);
  // Wunsch 02.12.2026: km-Stufe (Luftlinie) bei der Routenberechnung, die Wegepauschale 40226 bei den Rechnungspositionen
  const wg = await p.evaluate(async ()=>{ const rb = document.getElementById("gkvAdrBlock");
    const vorher = { stufen: rb.querySelectorAll(".gkv-stufen [data-stufe]").length, posInRoute: !!rb.querySelector('[data-k="weg"]'), posInListe: !!document.querySelector('#gkvListe [data-k="weg"]') };
    const b = rb.querySelector('.gkv-stufen [data-stufe]:not(.an)'); if(b) b.click(); await new Promise(r=> setTimeout(r, 300));
    return Object.assign(vorher, { gewaehlt: !!document.querySelector('#gkvListe [data-k="weg"].an'), stufeAn: !!document.querySelector('#gkvAdrBlock .gkv-stufen .an') }); });
  pr("Routenberechnung zeigt nur die km-Stufen, die Wegepauschale steht bei den Rechnungspositionen", wg.stufen >= 4 && !wg.posInRoute && wg.posInListe && wg.gewaehlt && wg.stufeAn, wg);
  pr("„Wegegeld ermitteln“ und „Auf der Karte suchen“ entfallen (kleine Karte unter den km-Stufen)", a.kmWeg && a.karte === true, a);
  pr("Datum/Uhrzeit mit Kalender- und Uhr-Symbol, bei neuem Fall leer", a.symbole === 2 && a.datumLeer, a);
  pr("Dokumentation ganz unten (nach den Leistungen, vor der Summe) mit Kamera und Notiz rechts daneben", a.dokuUnten && a.schnell.foto && a.schnell.text && a.eineZeile, a);
  // Notiz: oeffnet die Dokumentation mit dem Cursor im Notizfeld
  await p.evaluate(()=> document.querySelector("#gkvDokuBox [data-dokuschnell=text]").click()); await p.waitForTimeout(900);
  const n = await p.evaluate(()=>{ const ov = document.querySelector(".doku-overlay"), a = document.activeElement; return { offen: !!ov, fokus: !!(a && a.tagName === "TEXTAREA" && ov && ov.contains(a)), feld: a && a.dataset ? a.dataset.t : "", vital: !!(ov && /Vitalwerte/.test(ov.textContent)) }; });
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + "/doku_notiz.png" });
  pr("Notiz-Knopf: Dokumentation öffnet sich mit dem Cursor im Notizfeld", n.offen && n.fokus && (n.feld === "notizen" || n.feld === "sonstiges"), n);
  if(false) pr("Launch: Dokumentation nur Fotos und Notizen (keine Vitalwerte/EKG)", n.offen && !n.vital && n.feld === "notizen", n);
  await p.evaluate(()=>{ const z = document.querySelector(".doku-overlay .nfp-zu"); if(z) z.click(); }); await p.waitForTimeout(500);
  // Foto: Kamera-Knopf nimmt das Bild auf und oeffnet die Dokumentation mit dem Foto
  const bild = await p.evaluate(()=> new Promise(r=>{ const c = document.createElement("canvas"); c.width = 400; c.height = 300; const g = c.getContext("2d"); g.fillStyle = "#1565c0"; g.fillRect(0, 0, 400, 300); r(c.toDataURL("image/jpeg").split(",")[1]); }));
  await p.setInputFiles("#gkvDokuBox input[data-dokuschnell=foto]", { name: "kamera.jpg", mimeType: "image/jpeg", buffer: Buffer.from(bild, "base64") });
  await p.waitForFunction(()=> document.querySelectorAll(".doku-overlay .doku-foto").length > 0, null, { timeout: 8000 }).catch(()=>{});
  await p.waitForSelector(".doku-gross [data-dg=fertig]"); await p.waitForSelector(".dg-schnitt"); await p.waitForTimeout(200); await p.click(".doku-gross [data-dg=fertig]"); await p.waitForFunction(()=> !document.querySelector(".doku-gross"));   // seit 27.12.2026: gleich Zuschneiden anbieten
  const f = await p.evaluate(()=> ({ offen: !!document.querySelector(".doku-overlay"), fotos: document.querySelectorAll(".doku-overlay .doku-foto").length }));
  pr("Kamera-Knopf: Foto landet direkt in der Dokumentation", f.offen && f.fotos === 1, f);
  await p.evaluate(()=>{ const z = document.querySelector(".doku-overlay .nfp-zu"); if(z) z.click(); }); await p.waitForTimeout(500);
  // Querformat: Dokumentation links unten
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(800);
  const q = await p.evaluate(()=> ({ links: !!document.querySelector(".quer-gkv-links #gkvDokuBox"), titel: !!document.querySelector(".quer-gkv-rechts #gkvLeistTitel") }));
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + "/gkv_maske_quer.png" });
  pr("Querformat: Dokumentation links unten, „Leistungen“ rechts über der Liste", q.links && q.titel, q);
  pr("keine Skriptfehler", !p.fehler.length, p.fehler);
  await p.context().close();
};
