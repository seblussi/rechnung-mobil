# Guthabenkonto (Weiterleitung Version 7)

Briefe der Nutzer laufen über **dein** LetterXpress-Konto. Bezahlt wird mit Guthaben, das die Nutzer
aufladen: über **PayPal direkt** und/oder über **Stripe** (Karte, SEPA-Lastschrift, Apple Pay, Google Pay).
Eingerichtet sein muss mindestens eins von beiden. Die Nutzer bleiben anonym.

## Was gespeichert wird

Gespeichert wird nur in deinem Azure-Speicherkonto (Frankfurt), Tabelle `buchungen`. Je Konto gibt es nur
Buchungen: Art, Betrag, Zeit, Seitenzahl und Auftragsnummer.

- Das Konto ist der SHA-256-Hash eines Zufallsschlüssels aus der App.
- Es gibt keine Namen, keine E-Mail-Adressen, keine IP-Adressen und keine Briefinhalte.
- Jede Nacht wird eine Sicherung im Container `sicherung` abgelegt. Sie wird 90 Tage aufbewahrt.
- Stripe-Sitzungs- und PayPal-Auftragsnummern stehen nur als Prüfsumme in der Tabelle (Doppelbuchungen werden
  trotzdem erkannt). Der Dateiname an LetterXpress enthält nur die Rechnungsnummer, nie einen Patientennamen.

## Sicherheitswarnungen

Das Skript fragt einmal nach einer E-Mail-Adresse (App-Einstellung `ALARM_EMAIL`) und richtet kostenlose
Azure-Warnungen ein: Einstellungen geändert oder ausgelesen, Funktion geändert, Hochladen mit Basis-Zugangsdaten
wieder erlaubt, Schlüssel des Speicherkontos abgerufen, neue Zugriffsrechte im Abonnement. Hochladen mit
Basis-Zugangsdaten ist nur während des Skripts erlaubt. Beim Ausführen des Skripts kommen diese Mails ebenfalls.

## Einrichten

1. Lege bei [stripe.com](https://stripe.com) ein Konto an. Zum Ausprobieren reicht der **Testmodus**: ohne
   Firma, ohne echtes Geld.
2. Im Stripe-Dashboard schaltest du unter *Einstellungen › Zahlungsmethoden* die gewünschten Zahlarten ein,
   z. B. **PayPal** und SEPA-Lastschrift.
3. Den Secret Key findest du unter *Entwickler › API-Schlüssel* (`sk_test_…`).
4. Öffne die Azure Cloud Shell und rufe das Skript mit dem Zusatz `konto` auf:

       bash einrichten.sh <Adresse der App> konto

   Die Aufrufzeile mit Prüfsumme zeigt die App. Das Skript fragt verdeckt nach diesen Angaben:
   - LetterXpress-Benutzer und API-Key
   - Stripe-Key
   - Preise
   - Aufladebeträge
   - Firmendaten für die Belege

   Den Stripe-Webhook legt das Skript selbst an.
5. **PayPal direkt** (optional): Auf [developer.paypal.com](https://developer.paypal.com) mit deinem
   PayPal-Konto anmelden, unter *Apps & Credentials* im Bereich **Sandbox** eine App anlegen und
   Client-ID und Secret kopieren. Das Skript fragt beides ab, Modus `sandbox`. Zum Bezahlen im Test nimmst
   du eines der Sandbox-Testkonten (*Testing Tools › Sandbox Accounts*, Typ „Personal“). Wenn PayPal direkt
   läuft, schaltest du PayPal bei Stripe am besten aus, damit es nicht doppelt angeboten wird.
6. Am Ende zeigt das Skript den **Statistik-Schlüssel**. Bewahre ihn gut auf.

Später echt abrechnen: Führe das Skript erneut mit `konto` aus und gib dabei den `sk_live_…`-Key ein. Der
Webhook wird dann neu angelegt. Für PayPal trägst du die Live-Zugangsdaten ein und setzt den Modus auf `live`.

## Einstellungen

Du findest sie im Azure-Portal unter *Funktions-App › Umgebungsvariablen*.

| Name | Bedeutung |
|---|---|
| `LXP_BENUTZER`, `LXP_APIKEY` | dein LetterXpress-Zugang |
| `LXP_MODUS` | `live` (echte Briefe) oder `test` (alles nur Test) |
| `STRIPE_GEHEIM`, `STRIPE_WEBHOOK_GEHEIM` | Stripe-Key und Webhook-Geheimnis |
| `PAYPAL_CLIENT_ID`, `PAYPAL_GEHEIM` | PayPal-Zugang (REST-App) |
| `PAYPAL_MODUS` | `sandbox` (Test) oder `live` |
| `EINKAUF_BRIEF_CENT`, `EINKAUF_SEITE_CENT` | dein Einkaufspreis bei LetterXpress: für die Gewinnrechnung in der Statistik und für die Seiten-Absicherung (berechnet LetterXpress mehr Seiten als gezählt, wird nachgebucht und das Konto gesperrt; ohne diese Werte bleibt der Vergleich aus) |
| `AKTION_AUFLADEN` | Aufladeaktion `ab-Cent:Freibriefe:von:bis`, z. B. `2500:1:2027-01-01:2027-01-31` – erste Aufladung ab dem Betrag im Zeitraum bringt die Freibriefe (ohne Ablauf, je Konto einmal) |
| `AKTION_BRIEFPREIS` | Briefpreis-Aktion `Cent:von:bis` (nur DienstDoc; ein niedrigerer Testerpreis hat Vorrang) |
| `AKTION_CODES` | Aktionscodes `CODE:Freibriefe:gültig-bis; …` – je Code einmal je Konto, die Freibriefe zählen ab der ersten Aufladung |
| `AKTION_PRO` | Pro-Extramonate `Monat:Quartal:Jahr:von:bis`, z. B. `0:1:2:…` – bei einer Abo-Buchung im Zeitraum bzw. für laufende Abos: so viele Monate vor der nächsten Abbuchung geschenkt (je Konto einmal) |
| `WERBEN_BRIEFE`, `WERBEN_MAX` | Kolleg*innen werben: Freibriefe für beide Seiten, sobald das neue Konto zum ersten Mal auflädt; höchstens `WERBEN_MAX` je Werber (Standard 10). 0 = aus |
| `ONEDRIVE_KONTEN` | Hash des Kontoschlüssels, für den die Launch-Version den OneDrive-Abgleich freischaltet (nur der Betreiber). Das Skript fragt den Schlüssel ab und speichert nur den Hash |
| `SEPA_LIMIT_CENT` | höchstens so viel per SEPA in 8 Wochen, je Konto und je IBAN (Standard `2500`); darüber nur Karte, Apple Pay, Google Pay |
| `SEPA_LIMIT_ALPHA_CENT`, `ALPHA_HERKUNFT` | SEPA-Limit für die Alpha (Standard `5000`) und deren Adresse (Standard `https://seblussi.github.io`) |
| `PAYPAL_AB_CENT` | PayPal erst ab diesem Betrag (Standard `2500`, wegen der Gebühren) |
| `PAYPAL_WEBHOOK_ID` | vom Skript gesetzt: PayPal-Webhook für Konflikte, Rückbuchungen und Erstattungen |
| `STRIPE_WEBHOOK_STAND` | vom Skript gesetzt (`3` = Webhook meldet auch Rücklastschriften, Erstattungen und automatisches Aufladen) |
| `AUTO_AB_CENT` | automatisches Aufladen ab diesem Betrag (Standard `2500`) |
| `PREIS_BRIEF_CENT`, `PREIS_SEITE_CENT` | Preis je Brief (inkl. 1 Seite) und je weitere Seite, in Cent |
| `PREIS_BRIEF_NOTARZT_CENT` | NotarztDoc: Festpreis je Brief, keine Extraseiten (Standard 499); ein Konto gehört ab dem ersten Kontakt fest zu einer App |
| `BONUS_BRIEFE_NOTARZT` | Freibriefe der NotarztDoc (Standard 2) |
| `AUFLADE_BETRAEGE` | wählbare Beträge in Cent, z. B. `1000,2000,5000` (höchstens 25000) |
| `FIRMA_NAME`, `FIRMA_ANSCHRIFT`, `FIRMA_STEUERNUMMER` | für die Belege; ohne Name und Anschrift gibt es keine Belege |
| `UST_SATZ`, `KLEINUNTERNEHMER` | Steuersatz bzw. `ja` für § 19 UStG |
| `KONTO_SPEICHER` | vom Skript gesetzt |
| `STATISTIK_SCHLUESSEL` | vom Skript gesetzt |

## Anonyme Statistik

Den Stand rufst du so ab (z. B. in der Cloud Shell):

    curl -s -X POST -H "Origin: <Adresse der App>" -H "Content-Type: application/json" \
         -d '{"schluessel":"<Statistik-Schlüssel>"}' https://<deine-funktion>.azurewebsites.net/api/konto/statistik

Die Antwort enthält:

- Anzahl der Konten
- offenes Guthaben aller Nutzer (das ist deine Verbindlichkeit)
- Guthaben bei LetterXpress
- je Monat: Aufladungen, Briefe, Seiten, Briefumsatz und aktive Konten

Test-Buchungen sind dabei nicht mitgezählt.

Seit 29.11.2026 zusätzlich:

- **Ohne Einwilligung** (läuft ohnehin über die Weiterleitung): je Konto-Pseudonym der erste Kontakt, der letzte
  aktive Tag und die erste Aufladung; durchgereichte Briefe mit eigenen LetterXpress-Zugängen je Monat und
  Zugangscode-Kürzel (ohne Code, ohne Benutzername).
- **Nur mit Einwilligung in der App** (Häkchen leer voreingestellt): höchstens wöchentlich eine Meldung ohne
  Kennung (App, Version, Gerätetyp, Monat der Einrichtung, Abo, Guthabenkonto ja/nein, Anzahl Briefe und Fälle).
  Wird nicht gelöscht.

## Offen, bevor echtes Geld fließt

- Lass von der Steuerberatung prüfen, wann die Umsatzsteuer anfällt: beim Aufladen oder erst beim Brief.
  Danach richten sich die Belege. Derzeit gibt es einen Beleg je Aufladung, mit enthaltener Umsatzsteuer.
- Lege die Regeln zu Erstattung und Verfall von Guthaben in den AGB fest.
- Das Azure-Abonnement ist schon auf nutzungsbasierte Bezahlung umgestellt. Später überträgst du es auf die Firma.

## Rückbuchungen und Erstattungen

Seit 03.12.2026 ziehen diese Vorgänge das Guthaben automatisch wieder ab, notfalls ins Minus:

- **SEPA-Rücklastschrift** (bis zu 8 Wochen nach der Abbuchung möglich) und **Karten-Reklamation**: Stripe meldet einen Streitfall (`charge.dispute.created`).
- **PayPal-Konflikt** (`CUSTOMER.DISPUTE.CREATED`) und **PayPal-Rückbuchung** (`PAYMENT.CAPTURE.REVERSED`), zusammen nur einmal.
- **Erstattung durch dich**, z. B. die Auszahlung des Restguthabens bei Kündigung: einfach im Stripe- bzw. PayPal-Dashboard erstatten (`charge.refunded`, `PAYMENT.CAPTURE.REFUNDED`).

Solange das Guthaben negativ ist, lehnt die Weiterleitung jeden Brief ab. Gewinnst du den Streitfall, wird der Betrag
wieder gutgeschrieben. In der Statistik zeigen `rueckbuchungen`, `zurueckgebucht` und `erstattet` je Konto, wer
auffällig oft zurückbucht.

Nach dem Update einmal `einrichten.sh` mit `konto` ausführen: Das Skript ergänzt die Ereignisse am bestehenden
Stripe-Webhook und legt den PayPal-Webhook an.

## SEPA-Limit

Eine SEPA-Lastschrift kann bis zu 8 Wochen lang zurückgegeben werden. Deshalb gilt: höchstens `SEPA_LIMIT_CENT`
(Standard 25 €) per SEPA in 8 Wochen, gezählt je Konto **und** je IBAN über alle Konten. Die IBAN erkennt die Funktion am
Fingerabdruck, den Stripe liefert, gespeichert wird nur eine Prüfsumme davon. Liegt der Betrag über dem freien Rest des
Kontos, bietet die Stripe-Seite SEPA gar nicht erst an. Ist die IBAN schon über ein anderes Konto ausgeschöpft (das
lässt sich erst nach der Zahlung erkennen), wird die Zahlung sofort erstattet; die App bittet dann um Karte, Apple Pay,
Google Pay oder PayPal. Die Stripe-Gebühr dieser Zahlung (0,35 €) erstattet Stripe nicht.

## Sperren und Verrechnen

- **Konto sperren:** In der Statistik (App, Betreiber-Ansicht) steht je Konto „sperren“. Gesperrt heißt: keine Briefe,
  kein Aufladen. Mitgesperrt wird jedes Zahlungsmittel (IBAN, Karte, PayPal-Konto), mit dem das Konto bezahlt hat.
  Zahlt jemand damit über ein neues Konto, wird die Zahlung sofort erstattet (PayPal: gar nicht erst abgebucht) und
  das neue Konto mitgesperrt. „entsperren“ hebt das wieder auf.
- **Nach einer SEPA-Rücklastschrift** ist die IBAN für SEPA dauerhaft gesperrt; neue SEPA-Zahlungen damit werden erstattet.
- **Nach einer Karten- oder PayPal-Reklamation** wird das Minus mit der nächsten Zahlung derselben Karte bzw. desselben
  PayPal-Kontos verrechnet, auch über ein neues Konto.
- Gespeichert werden von Zahlungsmitteln nur Prüfsummen der Fingerabdrücke von Stripe bzw. der PayPal-Kennung.
- AGB-Klausel nötig (rechtlich prüfen lassen), z. B.: „Offene Beträge aus Rückbuchungen werden mit neuen Zahlungen
  über dasselbe Zahlungsmittel verrechnet. Bei Missbrauch kann das Konto samt Zahlungsmitteln gesperrt werden.“

## Automatisch aufladen

Der Nutzer hinterlegt in der App (Konto › Automatisch aufladen) eine Karte über Stripe (Modus „setup“, Karte, Apple Pay,
Google Pay; ab `AUTO_AB_CENT`, Standard 25 €). Stripe legt dafür einen anonymen Kunden an (nur mit der Konto-Prüfsumme).
Reicht das Guthaben nach einem Brief nicht mehr für den nächsten – oder schon beim Senden nicht –, bucht die Funktion den
gewählten Betrag ohne Zutun des Nutzers ab und schreibt ihn gut. Verlangt die Bank eine Bestätigung (3-D Secure) oder
lehnt sie ab, schaltet sich das automatische Aufladen aus und die App zeigt einen Hinweis. Ausschalten entfernt die Karte
bei Stripe. PayPal kommt später (braucht bei PayPal die Freischaltung „Zahlungsmethoden speichern“/Vault).

## EBM-Werte (`/api/ebm/werte`)

Seit 03.12.2026 in dieser Weiterleitung (vorher in der alten Weiterleitung 2). Liest den Orientierungswert aus der
EBM-Übersicht der KV Bayerns (PDF, Kontrolle über 01418) und die Wegepauschalen 40190–40230 aus der neuesten Liste
„Regionale GOP“ der KVBW. Kein Zugangscode, keine personenbezogenen Daten, nichts wird gespeichert; Ergebnis 12 h im
Speicher (nach einem Fehler 1 h). Code: `azure/funktion/src/ebm.js`, braucht `pdfjs-dist` (wird beim Einrichten von
Azure installiert). Die App fragt erst die eigene Weiterleitung, dann diese, zuletzt die alte Weiterleitung 2.
Diese kann gelöscht werden, sobald die App überall die neue Version hat.

## Zahlarten einzeln (`STRIPE_ARTEN`)

Seit 03.12.2026 zeigt die App jede Zahlart als eigene Zeile: Apple Pay (nur auf Apple-Geräten) bzw. Google Pay (nur
Android), Kredit-/Debitkarte, SEPA-Lastschrift, PayPal. Apple Pay, Google Pay und Karte öffnen bei Stripe die
Kartenseite (dort erscheint oben der Apple-/Google-Pay-Knopf), SEPA öffnet nur die Lastschrift. Was gerade nicht geht
(SEPA über dem Limit, PayPal unter 25 €), bleibt ausgegraut mit Grund sichtbar. `STRIPE_ARTEN` (Standard
`card,sepa_debit`) legt fest, welche Stripe-Zahlarten angeboten werden; sie müssen im Stripe-Dashboard aktiv sein.
Ältere App-Versionen ohne Angabe bekommen wie bisher alle freigeschalteten Zahlarten.
