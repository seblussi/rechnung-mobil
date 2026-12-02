// Wunsch 02.12.2026: dauerhaft „Feedback senden“ in den Einstellungen (getrennt von der Store-Bewertung)
const { geraet, oeffnen, appLaeuft } = require("./hilfe");
module.exports = async ({ browser, basis, pr })=>{
  const p = await geraet(browser, basis, { demo: true }); await p.setViewportSize({ width: 412, height: 915 });
  await oeffnen(p, basis); await appLaeuft(p);
  await p.evaluate(()=>{ const b = [...document.querySelectorAll(".beta-overlay.aktiv button")].find((x)=> /Nein, danke/.test(x.textContent)); if(b) b.click(); });
  await p.evaluate(()=> ansichtEinstellungen()); await p.waitForTimeout(800);
  const k = await p.evaluate(()=>{ const b = document.getElementById("btnFeedback"); if(!b) return null; const ab = b.closest(".abschnitt.zu"); if(ab) ab.querySelector(".trennlinie").click(); b.scrollIntoView({ block: "center" }); const t = b.closest(".abschnitt").textContent; return { text: b.textContent, keinePatienten: /keine Patientendaten/.test(t) }; });
  if(process.env.ZIEL) await p.screenshot({ path: process.env.ZIEL + "/feedback_einstellungen.png" });
  pr("Einstellungen: Abschnitt Feedback mit Knopf „Feedback senden“ und Hinweis ohne Patientendaten", k && k.text === "Feedback senden" && k.keinePatienten, k);
  const url = await p.evaluate(()=>{ let u = ""; feedbackSenden.oeffnen = (x)=>{ u = x; }; document.getElementById("btnFeedback").click(); return u; });
  const d = decodeURIComponent(url);
  pr("Klick öffnet das Mail-Programm mit Betreff, App-Version und Gerät", /^mailto:/.test(url) && d.includes("Feedback Rechnungs-App") && d.includes(await p.evaluate(()=> APP_VERSION)) && /Patientendaten/.test(d), d);
  pr("keine Skriptfehler", !p.fehler.length, p.fehler);
  await p.context().close();
};
