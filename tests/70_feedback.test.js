// Wunsch 02.12.2026: dauerhaft „Feedback senden“ in den Einstellungen (getrennt von der Store-Bewertung)
const { geraet, oeffnen, appLaeuft } = require("./hilfe");
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll(".beta-overlay.aktiv button")].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); });
  await p.evaluate(()=> ansichtEinstellungen()); await p.waitForTimeout(800);
  const k = await p.evaluate(()=>{ const b = document.getElementById("btnFeedback"); if(!b) return null; einstGeheZu(b); b.scrollIntoView({ block: "center" }); const t = b.closest(".e2-karte").textContent; return { text: b.textContent, keinePatienten: /keine Patientendaten/.test(t) }; });
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + "/feedback_einstellungen.png" });
  pr("Einstellungen: Abschnitt Feedback mit Knopf „Feedback senden“ und Hinweis ohne Patientendaten", k && k.text === "Feedback senden" && k.keinePatienten, k);
  await p.evaluate(()=>{ meldeNurMail = ()=> true; });   // Ersatzweg E-Mail; der normale Weg steht in 99_nachrichten
  await p.evaluate(()=>{ window.__url = ""; feedbackSenden.oeffnen = (x)=>{ window.__url = x; }; document.getElementById("btnFeedback").click(); });
  await p.waitForSelector("#meldeText"); await p.evaluate(()=> [...document.querySelectorAll(".beta-overlay.aktiv button")].find((x)=> x.textContent === "E-Mail öffnen").click()); await p.waitForTimeout(200);
  pr("Leerer Text: kein E-Mail-Aufruf, Hinweis", !(await p.evaluate(()=> window.__url)) && /kurz schreiben/.test(await p.textContent("#meldeInfo")));
  await p.click('[data-melde="Fehler"]'); await p.fill("#meldeText", "Knopf reagiert nicht");
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + "/meldestelle.png" });
  await p.evaluate(()=> [...document.querySelectorAll(".beta-overlay.aktiv button")].find((x)=> x.textContent === "E-Mail öffnen").click()); await p.waitForTimeout(400);
  const url = await p.evaluate(()=> window.__url);
  const d = decodeURIComponent(url);
  pr("Klick öffnet das Mail-Programm mit Betreff, App-Version und Gerät", /^mailto:sebastian\.fried@yahoo\.de\?/.test(url) && d.includes("DienstDoc: Fehler") && d.includes("Knopf reagiert nicht") && d.includes(await p.evaluate(()=> APP_VERSION)) && /Patientendaten/.test(d), d);
  // obere Leiste: auf Start- und Unterseiten da, waehrend der Ersteinrichtung nicht; eine Patientenseite nennt keinen Titel
  const da = await p.evaluate(()=>{ ansichtStart(); const a = document.getElementById("btnMelden").offsetParent !== null; ansichtFahrtenbuch(); const b = document.getElementById("btnMelden").offsetParent !== null; document.body.classList.add("einr-pflicht"); const c = document.getElementById("btnMelden").offsetParent === null; document.body.classList.remove("einr-pflicht"); return { a, b, c }; });
  pr("Meldestelle in der oberen Leiste, nicht in der Ersteinrichtung", da.a && da.b && da.c, da);
  await p.evaluate(()=>{ window.__url = ""; document.getElementById("btnMelden").click(); }); await p.waitForSelector("#meldeText"); await p.fill("#meldeText", "Test");
  await p.evaluate(()=> [...document.querySelectorAll(".beta-overlay.aktiv button")].find((x)=> x.textContent === "E-Mail öffnen").click()); await p.waitForTimeout(400);
  pr("Bereich steht in der Mail (Fahrtenbuch)", /Seite: Fahrtenbuch/.test(decodeURIComponent(await p.evaluate(()=> window.__url))));
  await p.evaluate(()=>{ setzeTitel("Muster, Erika"); window.__url = ""; document.getElementById("btnMelden").click(); }); await p.waitForSelector("#meldeText"); await p.fill("#meldeText", "Test");
  await p.evaluate(()=> [...document.querySelectorAll(".beta-overlay.aktiv button")].find((x)=> x.textContent === "E-Mail öffnen").click()); await p.waitForTimeout(400);
  const u2 = decodeURIComponent(await p.evaluate(()=> window.__url)); pr("Seitentitel mit Patientennamen geht nie mit", /Test/.test(u2) && !/Muster|Seite:/.test(u2), u2);
  pr("keine Skriptfehler", !p.fehler.length, p.fehler);
  await p.context().close();
};
