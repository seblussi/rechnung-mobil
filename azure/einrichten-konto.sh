#!/usr/bin/env bash
# =====================================================================
# LetterXpress-Weiterleitung fuer die Rechnungs-App in Azure einrichten
# =====================================================================
# Aufruf in der Azure Cloud Shell (Bash) -- die App zeigt die passende Zeile an:
#   curl -fsSL <App-Adresse>/azure/einrichten.sh | bash -s -- <Herkunft der App>
#
# Mit zweitem Argument "konto" zusaetzlich das Guthabenkonto (Briefe ueber das LetterXpress-Konto des
# Betreibers, Aufladen per Stripe; Zugangsdaten werden verdeckt abgefragt):
#   bash einrichten.sh <Herkunft der App> konto
# Legt im EIGENEN Azure-Konto an (Rechenzentrum Frankfurt, germanywestcentral):
#   - Ressourcengruppe  "rechnung-weiterleitung"
#   - Speicherkonto     (wird von Azure Functions benoetigt, enthaelt keine Briefe)
#   - Funktions-App     (Flex-Verbrauchsplan, Node, ohne Application Insights)
# und spielt die kleine Weiterleitung ein. Sie reicht Anfragen der App nur an
# https://api.letterxpress.de durch, speichert nichts, protokolliert keine
# Inhalte und enthaelt keine Zugangsdaten. Erneutes Ausfuehren aktualisiert
# die bestehende Funktions-App (nichts wird doppelt angelegt).
# =====================================================================
set -euo pipefail
# Wunsch 19.12.2026: bricht das Skript ab, steht jetzt deutlich da, wo und woran
# Alles in einer Funktion: bash liest bei "curl | bash" so erst das ganze Skript ein.
haupt() {
trap 'rc=$?; echo; echo "!!! ABBRUCH in Zeile $LINENO (Fehler $rc): $BASH_COMMAND"; echo "!!! Bitte diese Zeilen an Claude schicken."' ERR

RG="rechnung-weiterleitung"
ORT="germanywestcentral"
HERKUNFT="${1:-https://seblussi.github.io}"; case "$HERKUNFT" in https://*) ;; *) HERKUNFT="https://seblussi.github.io";; esac
# Wunsch 24.12.2026: „notfall=…“ = oeffentlicher Teil des Notfallschluessels aus der Konsole (kein Geheimnis). Damit versiegelt die
# Weiterleitung die E-Mail-Adressen fuer Sicherheitsmeldungen; den privaten Teil hat nur der Betreiber, offline.
NOTFALL_NEU=""; MAILDOM_NEU=""
for ARGU in "$@"; do case "$ARGU" in mail=*) MAILDOM_NEU="$(printf '%s' "${ARGU#mail=}" | tr -cd 'a-z0-9.-')"; case "$MAILDOM_NEU" in *.*) ;; *) MAILDOM_NEU="";; esac;; notfall=*) NOTFALL_NEU="$(printf '%s' "${ARGU#notfall=}" | tr -cd 'A-Za-z0-9_-')"; [ "${#NOTFALL_NEU}" = "43" ] || NOTFALL_NEU="";; esac; done

echo
echo "== LetterXpress-Weiterleitung einrichten (Azure, Frankfurt) =="
echo
# Wunsch 20.12.2026: jeder Lauf wird mitgeschrieben und am Ende (auch bei Abbruch) bereinigt im Speicher der
# Weiterleitung abgelegt -- in der App: Statistik > Wartung > „Letzter Skriptlauf“. Die Cloud Shell ist oft
# fluechtig, deshalb nicht nur als Datei. Bereinigt: Kontrollzeilen „endet auf“ und alles, was nach Schluessel aussieht.
# Wunsch 22.12.2026: Reisst die Verbindung zur Cloud Shell ab, laeuft das Skript auf dem Rechner weiter. Wird die Zeile danach
# noch einmal eingefuegt, zeigt sie den laufenden Durchgang, statt einen zweiten zu starten.
trap '' HUP
LAUFDATEI="$HOME/.dienstdoc_lauf"
if [ -s "$LAUFDATEI" ]; then
  read -r ALT_PID ALT_LOG < "$LAUFDATEI" || true
  if [ -n "${ALT_PID:-}" ] && [ "$ALT_PID" != "$$" ] && [ -f "${ALT_LOG:-/x}" ] && kill -0 "$ALT_PID" 2>/dev/null && tr '\0' ' ' < "/proc/$ALT_PID/cmdline" 2>/dev/null | grep -q bash; then
    echo "Der vorige Durchgang laeuft noch - hier ist sein Fortschritt (nichts wird doppelt gestartet):"; echo
    tail -n +1 --pid="$ALT_PID" -f "$ALT_LOG" || true
    echo; echo "Dieser Durchgang ist beendet. Ergebnis auch in der App: Statistik > Wartung > Letzter Skriptlauf."
    return 0
  fi
fi
LOGDATEI="$(mktemp)"
echo "$$ $LOGDATEI" > "$LAUFDATEI" 2>/dev/null || true
skriptlog_ablegen() {
  local rc="$1" cs sa txt jetzt zeile
  trap - EXIT
  sleep 1
  sa="$(az storage account list -g "$RG" --query "[?starts_with(name,'lxpw')].name | [0]" -o tsv 2>/dev/null | tr -d '\r' || true)"
  [ -n "$sa" ] || return 0
  cs="$(az storage account show-connection-string -g "$RG" -n "$sa" --query connectionString -o tsv 2>/dev/null | tr -d '\r' || true)"
  [ -n "$cs" ] || return 0
  txt="$(sed -E -e 's/\x1b\[[0-9;]*[A-Za-z]//g' -e '/endet auf/d' -e 's/[A-Za-z0-9_+\/=-]{24,}/[…]/g' "$LOGDATEI" 2>/dev/null | tail -c 30000)"
  jetzt="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
  # „letzter“ wird ersetzt, dazu eine Zeile je Lauf fuer den Verlauf in der Konsole (die letzten 10 bleiben)
  for zeile in "$(date -u '+%Y%m%d%H%M%S')" letzter; do
    az storage entity insert --connection-string "$cs" -t buchungen --if-exists replace -o none \
      -e PartitionKey=skriptlog "RowKey=$zeile" art=skriptlog betrag=0 seiten=0 ref= status=ok test=false \
         "zeit=$jetzt" "rc=$rc" "stand=${CODE_STAND:-}" "text=$txt" >/dev/null 2>&1 || return 0
  done
  echo "(Log dieses Laufs liegt in der App unter Statistik > Wartung.)" >/dev/tty || true
}
trap 'skriptlog_ablegen $?' EXIT
# 22.12.2026: das Mitschreiben ueberlebt ein geschlossenes Fenster (siehe FENSTER_EGAL)
exec > >(trap '' HUP INT PIPE; exec tee "$LOGDATEI") 2>&1
echo "Lauf vom $(date '+%d.%m.%Y %H:%M')"

if ! az account show >/dev/null 2>&1; then
  echo "Kein Azure-Abonnement gefunden."
  echo "Ein normales Microsoft-Konto reicht nicht: zuerst ein kostenloses Azure-Konto anlegen"
  echo "  https://azure.microsoft.com/de-de/pricing/purchase-options/azure-account"
  echo "(mit demselben Microsoft-Konto anmelden, Kreditkarte nur zur Pruefung)."
  echo "Danach die Cloud Shell neu laden (https://shell.azure.com) und diese Zeile erneut ausfuehren."
  exit 1
fi
echo "Abonnement: $(az account show --query name -o tsv)"
# Wunsch 19.12.2026: Ist das Guthabenkonto schon eingerichtet (KONTO_SPEICHER an der Funktion), laeuft das Skript
# automatisch im Konto-Modus -- auch ohne das zweite Argument "konto". Sonst fehlten Alarm, Azure Maps, Key Vault usw.
if [ "${2:-}" != "konto" ] && [ "${1:-}" != "konto" ] && [ "${KONTO:-}" != "1" ]; then
  KAPP="$(az functionapp list -g "$RG" --query "[0].name" -o tsv 2>/dev/null | tr -d '\r' || true)"
  if [ -n "$KAPP" ] && az functionapp config appsettings list -g "$RG" -n "$KAPP" --query "[?name=='KONTO_SPEICHER'].name" -o tsv 2>/dev/null | grep -q KONTO_SPEICHER; then
    KONTO=1; echo "Guthabenkonto gefunden - Konto-Teil wird mit eingerichtet."
  fi
fi
# Wunsch 02.12.2026: die einzige Frage gleich am Anfang -- danach laeuft alles ohne Rueckfrage durch
AENDERN=0; STAT_ERNEUERN=0
# Wunsch 19.12.2026: am Handy kommt ein Enter manchmal doppelt an und beantwortet die naechste Frage gleich mit -- vor
# spaeten Fragen liegengebliebene Eingaben verwerfen
tty_leeren() { local _m; while IFS= read -r -s -t 0.3 -n 4096 _m < /dev/tty 2>/dev/null; do :; done; return 0; }
if [ "${2:-}" = "konto" ] || [ "${1:-}" = "konto" ] || [ "${KONTO:-}" = "1" ]; then
  # ohne Antwort geht es nach 60 Sekunden mit "Nein" weiter (z. B. wenn die Verbindung schon weg ist)
  read -r -t 60 -p "Willst du etwas aendern (LetterXpress-Zugang, Zahlarten, Preise, Firmenangaben)? [j/N, nach 60 Sekunden: N]: " ein < /dev/tty || ein=""
  case "$(printf '%s' "$ein" | tr -d '\r[:space:]')" in j|J|ja|Ja|JA|y|Y) AENDERN=1; trap - HUP;; *) echo "Gut - alles bleibt, wie es ist.";; esac
fi

# Wunsch 03.12.2026: bei "j" alle Fragen gleich hier stellen -- danach laeuft das Skript ohne Rueckfrage durch
# (nur abgelehnte Zugangsdaten werden in Schritt 6 noch einmal abgefragt)
declare -A VORAB=()
if [ "$AENDERN" = "1" ]; then
  # Wunsch 13.12.2026: bei jeder Frage den aktuellen Stand zeigen, damit klar ist, ob sich etwas aendern muss
  declare -A ALTW=()
  ALT_APP="$(az functionapp list -g "$RG" --query "[0].name" -o tsv 2>/dev/null | tr -d '\r' || true)"
  if [ -n "$ALT_APP" ]; then
    while IFS=$'\t' read -r k v; do [ -n "$k" ] && ALTW[$k]="$v"; done < <(az functionapp config appsettings list -g "$RG" -n "$ALT_APP" --query "[].[name,value]" -o tsv 2>/dev/null | tr -d '\r' || true)
  fi
  vorab() { # vorab NAME "Text" verdeckt(0/1) [Standard]
    local ein="" jetzt="${ALTW[$1]:-}" hinweis
    if [ "$3" = "1" ]; then
      if [ -n "$jetzt" ]; then hinweis="[jetzt: gesetzt, endet auf ...${jetzt: -4} - Enter = bleibt]"; else hinweis="[jetzt: leer - Enter = bleibt leer]"; fi
    elif [ -n "$jetzt" ]; then
      hinweis="[jetzt: $jetzt"; case "$1" in *_CENT) [[ "$jetzt" =~ ^[0-9]+$ ]] && hinweis="$hinweis ($(printf '%d,%02d' $((jetzt / 100)) $((jetzt % 100))) EUR)";; esac; hinweis="$hinweis - Enter = bleibt]"
    elif [ -n "${4:-}" ]; then hinweis="[jetzt: Standard ${4} - Enter = bleibt]"
    else hinweis="[jetzt: leer - Enter = bleibt leer]"; fi
    if [ "$3" = "1" ]; then read -r -s -p "   $2 $hinweis: " ein < /dev/tty; echo; else read -r -p "   $2 $hinweis: " ein < /dev/tty; fi
    ein="$(printf '%s' "$ein" | tr -d '\r' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"
    [ "$3" = "1" ] && [ -n "$ein" ] && echo "   (${#ein} Zeichen erhalten)"
    VORAB[$1]="$ein"
  }
  echo "Bitte jetzt alle Angaben (Enter = bleibt, wie es ist):"
  vorab LXP_BENUTZER "LetterXpress-Benutzername" 0
  vorab LXP_APIKEY "LetterXpress-API-Key" 1
  vorab LXP_MODUS "LetterXpress-Modus fuer echte Briefe (live oder test)" 0 "live"
  echo "   Zahlarten: Stripe (Karte, SEPA, Apple/Google Pay) und/oder PayPal direkt."
  vorab STRIPE_GEHEIM "Stripe Secret Key (sk_test_... zum Ausprobieren, sk_live_... echt)" 1
  vorab PAYPAL_CLIENT_ID "PayPal Client-ID (developer.paypal.com > Apps & Credentials)" 0
  vorab PAYPAL_GEHEIM "PayPal Secret" 1
  vorab PAYPAL_MODUS "PayPal-Modus (sandbox zum Ausprobieren oder live)" 0 "sandbox"
  vorab PREIS_BRIEF_CENT "Preis je Brief inkl. 1 Seite in Cent" 0 "150"
  vorab PREIS_SEITE_CENT "Preis je weitere Seite in Cent" 0 "10"
  vorab PREIS_BRIEF_NOTARZT_CENT "NotarztDoc: Festpreis je Brief in Cent (keine Extraseiten)" 0 "499"
  vorab BONUS_BRIEFE "Freibriefe DienstDoc (einmal je Konto, ab erster Aufladung)" 0 "3"
  vorab BONUS_BRIEFE_NOTARZT "Freibriefe NotarztDoc (einmal je Konto, ab erster Aufladung)" 0 "2"
  vorab BONUS_AB_CENT "Freibriefe ab Aufladung von ... Cent" 0 "1500"
  vorab TESTER_PREIS_CENT "Testerpreis je Brief in Cent (Konten mit Testcode, nach den Freibriefen)" 0 "149"
  vorab TESTER_BRIEFE "Testerpreis fuer wie viele bezahlte Briefe je Konto (0 = aus)" 0 "25"
  # Wunsch 16.12.2026: Rabattaktionen (je Konto einmal; leer = keine Aktion, "aus" = beenden)
  # Wunsch 17.12.2026: erst eine Sammelfrage -- wer keine Aktion will, muss sich nicht durch die Einzelfragen klicken
  akt_n=0; for k in AKTION_AUFLADEN AKTION_BRIEFPREIS AKTION_CODES AKTION_PRO; do [ -n "${ALTW[$k]:-}" ] && akt_n=$((akt_n + 1)); done
  [ -n "${ALTW[WERBEN_BRIEFE]:-}" ] && [ "${ALTW[WERBEN_BRIEFE]}" != "0" ] && akt_n=$((akt_n + 1))
  read -r -p "   Rabattaktionen oder Kolleg*innen werben einrichten/aendern? [jetzt: $( [ "$akt_n" = "0" ] && echo keine aktiv || echo "$akt_n aktiv") - j/N]: " ein < /dev/tty || ein=""
  case "$(printf '%s' "$ein" | tr -d '\r[:space:]')" in
    j|J|ja|Ja|JA|y|Y)
      echo "   Rabattaktionen: Daten als JJJJ-MM-TT. Leer lassen = keine Aktion, \"aus\" = laufende Aktion beenden."
      vorab AKTION_AUFLADEN "Aufladeaktion  ab-Cent:Freibriefe:von:bis  (z. B. 2500:1:2027-01-01:2027-01-31)" 0
      vorab AKTION_BRIEFPREIS "Briefpreis-Aktion  Cent:von:bis  (z. B. 99:2027-01-01:2027-01-31)" 0
      vorab AKTION_CODES "Aktionscodes  CODE:Freibriefe:gueltig-bis; ...  (z. B. WINTER27:2:2027-02-28)" 0
      vorab AKTION_PRO "Pro-Extramonate  Monat:Quartal:Jahr:von:bis  (z. B. 0:1:2:2027-01-01:2027-01-31)" 0
      vorab WERBEN_BRIEFE "Kolleg*innen werben: Freibriefe je Seite (0 = aus)" 0 "0"
      vorab WERBEN_MAX "Kolleg*innen werben: hoechstens so viele Freibriefe je Werber" 0 "10";;
    *) echo "   Aktionen bleiben, wie sie sind."
      for k in AKTION_AUFLADEN AKTION_BRIEFPREIS AKTION_CODES AKTION_PRO WERBEN_BRIEFE WERBEN_MAX; do VORAB[$k]=""; done;;
  esac
  vorab EINKAUF_BRIEF_CENT "Dein Einkaufspreis bei LetterXpress je Brief inkl. 1 Seite in Cent (fuer die Gewinnrechnung)" 0
  vorab EINKAUF_SEITE_CENT "Dein Einkaufspreis bei LetterXpress je weitere Seite in Cent" 0
  vorab AUFLADE_BETRAEGE "Aufladebetraege in Cent, Komma-getrennt (hoechstens 25000)" 0 "1000,2000,5000"
  vorab FIRMA_NAME "Firmenname fuer die Belege" 0
  vorab FIRMA_ANSCHRIFT "Firmenanschrift fuer die Belege (eine Zeile)" 0
  vorab KLEINUNTERNEHMER "Kleinunternehmer nach Paragraf 19 UStG - keine Umsatzsteuer auf den Belegen (ja/nein)" 0 "nein"
  vorab UST_SATZ "Umsatzsteuersatz in Prozent (bei Kleinunternehmer egal)" 0 "19"
fi
# Wunsch 19.12.2026: zweite Frage -- Schluessel (GitHub-Token, OneDrive-Kontoschluessel, neuer Statistik-Schluessel).
# Alle Fragen kommen VOR dem Einspielen des Codes; Eingabe jeweils in einer eigenen Zeile (am Handy sonst abgeschnitten).
GH_VORAB=""; OD_VORAB=""; GH_GEFRAGT=0; OD_GEFRAGT=0; MAIL_VORAB=""
eingabe_geheim() { # eingabe_geheim VAR "Muster" -> bis zu 3 Versuche, leer = ueberspringen
  local _w="" _i
  for _i in 1 2 3; do
    tty_leeren
    read -r -s -p "   > " _w < /dev/tty || _w=""; echo
    _w="$(printf '%s' "$_w" | tr -d '\r[:space:]')"
    if [ -z "$_w" ]; then echo "   (leer - bleibt, wie es ist)"; break; fi
    if [ "$_w" = "aus" ] || printf '%s' "$_w" | grep -Eq "$2"; then echo "   angenommen (${#_w} Zeichen, endet auf ...${_w: -4})"; break; fi
    echo "   Das sieht nicht richtig aus (${#_w} Zeichen). Bitte nochmal einfuegen (leer = ueberspringen):"; _w=""
  done
  printf -v "$1" '%s' "$_w"
}
if [ "${2:-}" = "konto" ] || [ "${1:-}" = "konto" ] || [ "${KONTO:-}" = "1" ]; then
  GAPP="$(az functionapp list -g "$RG" --query "[0].name" -o tsv 2>/dev/null | tr -d '\r' || true)"
  NAMEN=""; [ -n "$GAPP" ] && NAMEN="$(az functionapp config appsettings list -g "$RG" -n "$GAPP" --query "[].name" -o tsv 2>/dev/null | tr -d '\r' || true)"
  hat() { printf '%s\n' "$NAMEN" | grep -qx "$1" && echo "da" || echo "fehlt"; }
  # Alarm-E-Mail (Sicherheitswarnungen): fehlt sie, gleich hier fragen statt am Ende
  MAIL_VORAB=""
  if ! printf '%s\n' "$NAMEN" | grep -qx ALARM_EMAIL; then read -r -p "E-Mail-Adresse fuer Sicherheitswarnungen [Enter = keine]: " MAIL_VORAB < /dev/tty || MAIL_VORAB=""; fi
  echo "Schluessel: GitHub-Token $(hat GITHUB_TOKEN), OneDrive-Konto $(hat ONEDRIVE_KONTEN), Statistik-Schluessel $(hat STATISTIK_SCHLUESSEL)."
  read -r -t 60 -p "Schluessel aendern (GitHub-Token, OneDrive-Kontoschluessel, neuer Statistik-Schluessel)? [j/N, nach 60 Sekunden: N]: " ein < /dev/tty || ein=""
  case "$(printf '%s' "$ein" | tr -d '\r[:space:]')" in j|J|ja|Ja|JA|y|Y)
    echo ""
    echo "1) GitHub-Token fuer die Dependabot-Warnungen in der Statistik"
    echo "   GitHub > Settings > Developer settings > Fine-grained tokens > Generate new token,"
    echo "   Repositories: rechnung-app und rechnung-mobil,"
    echo "   Rechte: Dependabot alerts = Read-only, Pull requests = Read-only, Actions = Read and write"
    echo "   (Actions: fuer die Knoepfe „Code einspielen“ und „Update vorbereiten“ in Statistik > Wartung;"
    echo "   bei einem vorhandenen Token reicht dort „Edit“ - es bleibt dann dasselbe Token)."
    echo "   Token einfuegen (unsichtbar, Enter = bleibt):"
    eingabe_geheim GH_VORAB '^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$'; GH_GEFRAGT=1
    echo ""
    echo "2) OneDrive-Abgleich in der Launch-Version (nur dein eigenes Konto)"
    echo "   Kontoschluessel aus der App: Konto > Schluessel zeigen > kopieren."
    echo "   Einfuegen (unsichtbar, Enter = bleibt, \"aus\" = keines):"
    eingabe_geheim OD_VORAB '^[A-Za-z0-9_-]{32,128}$'; OD_GEFRAGT=1
    echo ""
    read -r -p "3) Neuen Statistik-Schluessel erzeugen? Der alte gilt dann sofort nicht mehr. [j/N]: " ein < /dev/tty || ein=""
    case "$(printf '%s' "$ein" | tr -d '\r[:space:]')" in j|J|ja|Ja|JA|y|Y) STAT_ERNEUERN=1; echo "   Neuer Statistik-Schluessel wird erzeugt und am Ende angezeigt.";; esac
    echo "Danke - ab hier laeuft das Skript ohne weitere Fragen durch.";;
  esac
fi

# 22.12.2026 (FENSTER_EGAL): ab hier laeuft das Skript auch weiter, wenn das Cloud-Shell-Fenster zugeht oder das Handy die
# App wechselt (die Shell schickt dann HUP). Die Cloud Shell bleibt danach noch rund 20 Minuten bestehen, das reicht.
trap '' HUP
echo
echo "Ab hier kannst du das Fenster wechseln oder schliessen - das Skript laeuft weiter."
echo "Ergebnis danach in der App: Statistik > Wartung > Letzter Skriptlauf."
[ "$STAT_ERNEUERN" = "1" ] && echo "AUSNAHME: Der neue Statistik-Schluessel steht nur hier am Ende - dieses Fenster bitte offen lassen."
echo
echo "1/6 Dienste im Abonnement freischalten (beim ersten Mal 1-2 Minuten) ..."
for ns in Microsoft.Web Microsoft.Storage Microsoft.Insights Microsoft.KeyVault; do
  [ "$(az provider show -n "$ns" --query registrationState -o tsv 2>/dev/null | tr -d '\r')" = "Registered" ] || az provider register --namespace "$ns" --wait >/dev/null
done

echo "2/6 Ressourcengruppe $RG ..."
az group create -n "$RG" -l "$ORT" -o none
# Standort festschreiben: in dieser Ressourcengruppe darf nichts ausserhalb von Frankfurt angelegt werden
# (Azure-Richtlinie "Allowed locations"; Warnungen wie die Alarm-Mail sind "global" und davon ausgenommen).
az policy assignment create -n nur-frankfurt --display-name "Nur Rechenzentrum Frankfurt" \
  --policy e56962a6-4747-49cd-b67b-bf8b01975c4c --scope "$(az group show -n "$RG" --query id -o tsv | tr -d '\r')" \
  --params "{\"listOfAllowedLocations\":{\"value\":[\"$ORT\"]}}" -o none 2>/dev/null \
  || echo "   (Standort-Richtlinie konnte nicht gesetzt werden)"

APP="$(az functionapp list -g "$RG" --query "[0].name" -o tsv 2>/dev/null || true)"
if [ -z "$APP" ]; then
  ZUFALL="$(head -c 64 /dev/urandom | tr -dc 'a-z0-9' | head -c 8)"
  SA="lxpw${ZUFALL}"
  APP="lxp-weiterleitung-${ZUFALL}"
  echo "3/6 Speicherkonto $SA ..."
  az storage account create -n "$SA" -g "$RG" -l "$ORT" --sku Standard_LRS \
     --min-tls-version TLS1_2 --allow-blob-public-access false -o none
  echo "4/6 Funktions-App $APP (Flex-Verbrauch, Node 22) ..."
  az functionapp create -g "$RG" -n "$APP" --storage-account "$SA" \
     --flexconsumption-location "$ORT" --runtime node --runtime-version 22 \
     --disable-app-insights true -o none
else
  echo "3/6 Vorhandene Funktions-App gefunden: $APP (wird aktualisiert)"
  echo "4/6 -"
fi

echo "5/6 Code einspielen ..."
TMP="$(mktemp -d)"
mkdir -p "$TMP/src/functions"
# --- Funktionscode: erzeugt aus azure/funktion/ von werkzeuge/azure_skript.js (hier nicht von Hand aendern) ---
CODE_STAND="0baeb76fe0cf"
mkdir -p "$TMP/src" "$TMP/src/functions"
cat > "$TMP/host.json" <<'EOF_DATEI'
{
  "version": "2.0",
  "logging": { "logLevel": { "default": "Warning" } },
  "extensionBundle": { "id": "Microsoft.Azure.Functions.ExtensionBundle", "version": "[4.*, 5.0.0)" }
}
EOF_DATEI
cat > "$TMP/package.json" <<'EOF_DATEI'
{
  "name": "lxp-weiterleitung",
  "version": "7.0.0",
  "main": "src/functions/*.js",
  "dependencies": { "@azure/functions": "^4.5.0", "@azure/data-tables": "^13.3.0", "@azure/storage-blob": "^12.26.0", "pdfjs-dist": "4.10.38" }
}
EOF_DATEI
cat > "$TMP/src/ebm.js" <<'EOF_DATEI'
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
EOF_DATEI
cat > "$TMP/src/functions/lxp.js" <<'EOF_DATEI'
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
EOF_DATEI
cat > "$TMP/src/karte.js" <<'EOF_DATEI'
// Karten ueber den eigenen Server (Wunsch 01.01.2027): Kartenbilder, Offline-Karte und Defibrillatoren holt die App nicht mehr direkt bei
// OpenFreeMap, OpenStreetMap, GitHub und Overpass, sondern hier. Diese Dienste sehen nur noch den Server, nie IP-Adresse oder Geraet.
//   GET  /api/karte/ofm/...    OpenFreeMap (Stil, Kacheln, Schriften, Symbole)
//   GET  /api/karte/osm/z/x/y.png   Bildkacheln von OpenStreetMap (Ersatz)
//   GET  /api/karte/bw/...     eigene Offline-Karte (Teilabrufe): ganz Deutschland aus dem Speicher des Servers, solange sie fehlt die BaWue-Karte
// Kartenbilder: zuerst OpenFreeMap (woechentlich frisch). Faellt es aus, kommen sie von allein aus der eigenen Deutschlandkarte im Speicher (Azure
// Frankfurt), nach einem Fehler eine Minute lang ohne neuen Versuch. Die Offline-Karte kommt immer aus dem eigenen Speicher (Entscheidung 01.01.2027).
//   POST /api/karte/aed        { box: [s, w, n, e], sek }  Defibrillatoren im Ausschnitt; im Koerper, damit der Standort in keiner Adresse steht
// Ohne Zugangscode: Der AED-Knopf muss auch ohne gueltigen Code gehen. Kein Protokoll; Abrufe stehen nur kurz im Arbeitsspeicher, dauerhaft
// gespeichert wird allein der oeffentliche AED-Bestand. Schutz vor Missbrauch: nur Aufrufe der App (Origin), feste Pfade, nur Mitteleuropa, Grenze je Absender und je Tag.
'use strict';
const zlib = require('zlib'), crypto = require('crypto');
const KENNUNG = 'DienstDoc/1.0 (+https://dienstdoc.de; support@dienstdoc.de)';
const OFM = 'https://tiles.openfreemap.org/', BW = 'https://seblussi.github.io/karten-bw/bw/';
const OVERPASS = ['https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter'];
const AUSGABE = 'https://github.com/seblussi/karten-bw/releases/latest/download/';
const STUNDE = 3600e3, TAG = 24 * STUNDE, MB = 1048576;
const GRENZE_MIN = 2500, GRENZE_TAG = 10 * 1024 * MB, MEM_MAX = 96 * MB, TEIL_MAX = 9 * MB, AED_MIN = 40;
const GEBIET = { w: 3.5, e: 18, s: 44.5, n: 56.5 };   // Deutschland mit viel Rand

function kachelOk(z, x, y, zMax) {
  z = +z; x = +x; y = +y; const n = Math.pow(2, z);
  if (!(z >= 0 && z <= zMax && x >= 0 && y >= 0 && x < n && y < n)) return false;
  if (z < 7) return true;
  const lon = (a) => a / n * 360 - 180, lat = (b) => Math.atan(Math.sinh(Math.PI * (1 - 2 * b / n))) * 180 / Math.PI;
  return lon(x + 1) > GEBIET.w && lon(x) < GEBIET.e && lat(y) > GEBIET.s && lat(y + 1) < GEBIET.n;
}
// Pfad der App -> fremde Adresse, Inhaltsart, Haltbarkeit; null = nicht erlaubt
function zielFuer(pfad) {
  let m;
  if (/^ofm\/styles\/(liberty|bright|dark|positron)$/.test(pfad) || pfad === 'ofm/planet') return { url: OFM + pfad.slice(4), art: 'application/json', halt: 6 * STUNDE, was: 'stil', frist: 6000 };
  if ((m = /^ofm\/planet\/[\w-]{1,40}\/(\d{1,2})\/(\d{1,6})\/(\d{1,6})\.pbf$/.exec(pfad))) return kachelOk(m[1], m[2], m[3], 14) ? { kachel: [+m[1], +m[2], +m[3]], art: 'application/x-protobuf', halt: 7 * TAG, was: 'kachel' } : 'leer';
  if ((m = /^ofm\/natural_earth\/ne2sr\/(\d)\/(\d{1,3})\/(\d{1,3})\.png$/.exec(pfad))) return kachelOk(m[1], m[2], m[3], 6) ? { url: OFM + pfad.slice(4), art: 'image/png', halt: 30 * TAG, was: 'stil' } : 'leer';
  if (/^ofm\/fonts\/[A-Za-z ,]{1,80}\/\d{1,5}-\d{1,5}\.pbf$/.test(pfad)) return { url: OFM + pfad.slice(4).split('/').map(encodeURIComponent).join('/'), art: 'application/x-protobuf', halt: 30 * TAG, was: 'stil' };
  if ((m = /^ofm\/sprites\/[\w-]{1,30}\/[\w-]{1,30}(@2x)?\.(json|png)$/.exec(pfad))) return { url: OFM + pfad.slice(4), art: m[2] === 'png' ? 'image/png' : 'application/json', halt: 7 * TAG, was: 'stil' };
  if ((m = /^osm\/(\d{1,2})\/(\d{1,6})\/(\d{1,6})\.png$/.exec(pfad))) return kachelOk(m[1], m[2], m[3], 18) ? { url: 'https://tile.openstreetmap.org/' + pfad.slice(4), art: 'image/png', halt: 7 * TAG, was: 'osm' } : 'leer';
  if (pfad === 'bw/verzeichnis.json') return { url: BW + 'verzeichnis.json', art: 'application/json', halt: STUNDE, was: 'offline', verzeichnis: true };
  if ((m = /^bw\/de-(\d{4}-\d\d-\d\d)\/(teil\.\d{3})$/.exec(pfad))) return { blob: 'de-' + m[1] + '/' + m[2], art: 'application/octet-stream', teil: true, was: 'offline' };
  if (/^bw\/([\w-]+\/)?teil\.\d{3}$/.test(pfad)) return { url: BW + pfad.slice(3), art: 'application/octet-stream', teil: true, was: 'offline' };
  return null;
}

function erstelleKarte(deps) {
  const jetzt = deps.jetzt || (() => Date.now()), hole = () => deps.fetch || globalThis.fetch, warte = deps.schlafen || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const mem = new Map(), laeuft = new Map(), takt = new Map(), tag = { d: '', n: 0, gemeldet: false }; let memN = 0, salz = '', salzTag = '';
  function kopf(herkunft, mehr) {
    return Object.assign({ 'Access-Control-Allow-Origin': herkunft, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Range', 'Access-Control-Expose-Headers': 'Content-Range', 'Access-Control-Max-Age': '86400', Vary: 'Origin, Accept-Encoding', 'X-Content-Type-Options': 'nosniff' }, mehr || {});
  }
  // Absender nur als Pruefsumme mit taeglich neuem Zufallswert, nur im Arbeitsspeicher
  function zuViel(request, was, max) {
    const d = new Date(jetzt()).toISOString().slice(0, 10); if (d !== salzTag) { salzTag = d; salz = crypto.randomBytes(16).toString('hex'); takt.clear(); }
    const ip = String(request.headers.get('x-client-ip') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
    const k = was + crypto.createHash('sha256').update(salz + ip).digest('hex').slice(0, 16) + Math.floor(jetzt() / 60000), n = (takt.get(k) || 0) + 1;
    if (takt.size > 5000) takt.clear(); takt.set(k, n); return n > max;
  }
  function gesendet(n) { const d = new Date(jetzt()).toISOString().slice(0, 10); if (tag.d !== d) Object.assign(tag, { d, n: 0, gemeldet: false }); tag.n += n; }
  async function tagVoll(log) {
    if (tag.d !== new Date(jetzt()).toISOString().slice(0, 10) || tag.n < GRENZE_TAG) return false;
    if (!tag.gemeldet) { tag.gemeldet = true; try { if (deps.melden) await deps.melden('Kartenabrufe: Tagesgrenze von 10 GB erreicht, Karten kommen bis morgen nur noch aus dem Gerätespeicher', log); } catch (_) {} }
    return true;
  }
  function merken(k, x) {
    const alt = mem.get(k); if (alt) { memN -= alt.daten.length; mem.delete(k); }
    if (x.daten.length > 4 * MB) return; mem.set(k, x); memN += x.daten.length;
    for (const [q, v] of mem) { if (memN <= MEM_MAX) break; mem.delete(q); memN -= v.daten.length; }
  }
  async function laden(z) {
    const da = mem.get(z.url), kopie = ablage && z.was === 'stil' && 'ofm-' + crypto.createHash('sha256').update(z.url).digest('hex').slice(0, 24); if (da && jetzt() - da.t < z.halt) { mem.delete(z.url); mem.set(z.url, da); return Object.assign({}, da, { von: 'merk' }); }   // zuletzt benutzt = zuletzt verworfen
    if (laeuft.has(z.url)) return laeuft.get(z.url);
    const p = (async () => {
      try {
        const r = await hole()(z.url, { redirect: 'error', signal: AbortSignal.timeout(z.frist || 15000), headers: { 'User-Agent': KENNUNG } });
        if (r.status === 404 || r.status === 204) return { status: 404 };
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const roh = Buffer.from(await r.arrayBuffer()), gz = z.art !== 'image/png' && roh.length > 800, x = { status: 200, t: jetzt(), daten: gz ? zlib.gzipSync(roh, { level: 5 }) : roh, gz };
        merken(z.url, x); if (kopie) ablage.schreiben(kopie, Buffer.concat([Buffer.from([gz ? 1 : 0]), x.daten])).catch(() => {});   // Stil, Schriften, Symbole: Kopie fuer einen Ausfall von OpenFreeMap
        return Object.assign({ von: 'fremd' }, x);
      } catch (e) { if (z.streng) throw e; if (da) return Object.assign({}, da, { von: 'merk' }); if (kopie) { const b = await ablage.lesen(kopie).catch(() => null); if (b && b.length > 1) { const x = { status: 200, t: jetzt(), daten: b.subarray(1), gz: b[0] === 1 }; merken(z.url, x); return Object.assign({ von: 'eigen' }, x); } } throw e; }   // Dienst weg: lieber die aeltere Kopie
      finally { laeuft.delete(z.url); }
    })();
    laeuft.set(z.url, p); return p;
  }
  // ---------- Eigene Deutschlandkarte (01.01.2027) ----------
  // GitHub baut sie zweimal im Monat und gibt sie als Release in Teilen aus. Der Zeitgeber (alle 10 Minuten, hoechstens 6 Teile) holt eine neue
  // Ausgabe, vergleicht jede Pruefsumme, liest probehalber und schaltet erst dann um. Die vorige bleibt fuer laufende Downloads liegen.
  const ablage = deps.ablage; let zeiger = { t: 0, v: null }, pmt = null;
  async function karteAktiv() {
    if (!ablage) return null;
    if (jetzt() - zeiger.t > 10 * 60e3) { try { const b = await ablage.lesen('karte-stand.json'); zeiger = { t: jetzt(), v: b ? JSON.parse(b.toString('utf8')) : null }; } catch (_) { zeiger.t = jetzt() - 9 * 60e3; } }
    return zeiger.v && zeiger.v.aktiv || null;
  }
  const tage = (stand) => Math.floor((jetzt() - Date.parse(stand + 'T00:00:00Z')) / TAG);
  async function pmtilesAuf(v) {
    if (pmt && pmt.stand === v.stand) return pmt;
    const lies = async (off, len) => { const aus = []; let pos = 0; while (pos < len) { const i = Math.floor((off + pos) / v.teilGroesse), innen = off + pos - i * v.teilGroesse, n = Math.min(len - pos, v.teilGroesse - innen), b = await ablage.lesen('de-' + v.stand + '/' + v.teile[i], innen, n); if (!b || b.length !== n) throw new Error('Karte unvollständig'); aus.push(b); pos += n; } return aus.length === 1 ? aus[0] : Buffer.concat(aus); };
    const h = await lies(0, 127); if (h.subarray(0, 7).toString('latin1') !== 'PMTiles' || h[7] !== 3) throw new Error('Karte nicht lesbar');
    const u = (o) => Number(h.readBigUInt64LE(o)), gz = h[97] === 2, dirAus = (b) => {
      const d = gz ? zlib.gunzipSync(b) : b; let p = 0; const rv = () => { let x = 0, f = 1, c; do { c = d[p++]; x += (c & 127) * f; f *= 128; } while (c & 128); return x; };
      const n = rv(), id = new Array(n), lauf = new Array(n), len = new Array(n), off = new Array(n); let k = 0;
      for (let i = 0; i < n; i++) id[i] = k += rv(); for (let i = 0; i < n; i++) lauf[i] = rv(); for (let i = 0; i < n; i++) len[i] = rv(); for (let i = 0; i < n; i++) { const x = rv(); off[i] = x === 0 && i ? off[i - 1] + len[i - 1] : x - 1; } return { id, lauf, len, off }; };
    const wurzel = dirAus(await lies(u(8), u(16))), blatt = u(40), daten = u(56), blaetter = new Map();
    const finde = async (z, x, y) => {
      let acc = 0; for (let i = 0; i < z; i++) acc += Math.pow(4, i); let d = 0, a = x, b = y;
      for (let q = Math.pow(2, z) / 2; q >= 1; q /= 2) { const rx = (a & q) > 0 ? 1 : 0, ry = (b & q) > 0 ? 1 : 0; d += q * q * ((3 * rx) ^ ry); if (!ry) { if (rx) { a = q - 1 - a; b = q - 1 - b; } [a, b] = [b, a]; } }
      const id = acc + d; let dir = wurzel;
      for (let t = 0; t < 4; t++) {
        let lo = 0, hi = dir.id.length - 1, i = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (dir.id[m] <= id) { i = m; lo = m + 1; } else hi = m - 1; }
        if (i < 0) return null; if (dir.lauf[i]) return id < dir.id[i] + dir.lauf[i] ? lies(daten + dir.off[i], dir.len[i]) : null;
        const k = dir.off[i]; if (!blaetter.has(k)) { if (blaetter.size > 200) blaetter.delete(blaetter.keys().next().value); blaetter.set(k, lies(blatt + k, dir.len[i]).then(dirAus).catch((e) => { blaetter.delete(k); throw e; })); } dir = await blaetter.get(k);
      }
      return null;
    };
    const x = { stand: v.stand, finde, gz: h[98] === 2 };
    return (pmt = x);
  }
  async function eigeneKachel(z, x, y) {
    const v = await karteAktiv(); if (!v) return null; const k = await pmtilesAuf(v);
    const key = 'de|' + v.stand + '|' + z + '/' + x + '/' + y, da = mem.get(key); if (da) { mem.delete(key); mem.set(key, da); return Object.assign({}, da, { von: 'eigen' }); }
    const d = await k.finde(z, x, y); if (!d) return null; const e = { status: 200, t: jetzt(), daten: d, gz: k.gz }; merken(key, e); return Object.assign({ von: 'eigen' }, e);
  }
  let ofmPause = 0;   // bis dahin OpenFreeMap nicht mehr versuchen (sonst wartet bei einem Ausfall jede Kachel einzeln)
  async function kachelHolen(z) {
    const [a, b, c] = z.kachel; let fehler = null, url = '';
    if (jetzt() < ofmPause) { const x = await eigeneKachel(a, b, c).catch(() => null); if (x) return x; }
    try {
      const tj = JSON.parse(await textVon(await laden({ url: OFM + 'planet', art: 'application/json', halt: 6 * STUNDE, was: 'stil', frist: 6000 }))), vorlage = String((tj.tiles || [])[0] || ''); if (!vorlage.startsWith(OFM + 'planet/')) throw new Error('Vorlage');
      url = vorlage.replace('{z}', a).replace('{x}', b).replace('{y}', c);
      if (jetzt() >= ofmPause || (mem.has(url) && jetzt() - mem.get(url).t < z.halt)) return await laden(Object.assign({}, z, { url, frist: 6000, streng: true }));
    } catch (e) { fehler = e; ofmPause = jetzt() + 60000; }
    const x = await eigeneKachel(a, b, c).catch(() => null); if (x) return x;
    if (url && mem.has(url)) return Object.assign({}, mem.get(url), { von: 'merk' });   // aeltere Kopie, wenn die eigene Karte hier nichts hat (Ausland)
    throw fehler || new Error('OpenFreeMap antwortet nicht');
  }
  const textVon = async (x) => { if (x.status !== 200) throw new Error('fehlt'); return (x.gz ? zlib.gunzipSync(x.daten) : x.daten).toString('utf8'); };
  async function verzeichnis(z) {
    const v = await karteAktiv(); if (!v) return laden(z);
    return { status: 200, gz: false, von: 'eigen', daten: Buffer.from(JSON.stringify({ format: 'pmtiles-v3', schema: 'openmaptiles', stand: v.stand, groesse: v.groesse, teilGroesse: v.teilGroesse, teile: v.teile.map((t) => 'de-' + v.stand + '/' + t), box: v.box, maxzoom: 14, quelle: v.quelle })) };
  }
  async function kartePflegen(log) {
    if (!ablage) return 0; log = log || (() => {});
    const wartet = await karteStand().catch(() => null); if (wartet && wartet.tage >= 0 && wartet.tage < 13 && new Date(jetzt()).getUTCMinutes() >= 10) return 0;   // frisch genug: nur stuendlich nachsehen
    const wegwerfen = async (stand) => { for (const x of await ablage.liste('de-' + stand + '/')) await ablage.loeschen(x.name); };
    try {
      const r = await hole()(AUSGABE + 'verzeichnis.json', { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': KENNUNG } }); if (!r.ok) throw new Error('Ausgabe: HTTP ' + r.status);
      const v = await r.json(), b0 = await ablage.lesen('karte-stand.json'), st = b0 ? JSON.parse(b0.toString('utf8')) : {}, n = Array.isArray(v.teile) ? v.teile.length : 0;
      if (!/^\d{4}-\d\d-\d\d$/.test(v.stand) || !n || n > 100 || !v.teile.every((t, i) => t === 'teil.' + String(i).padStart(3, '0')) || !Array.isArray(v.summen) || v.summen.length !== n || v.teilGroesse > 100e6 || v.groesse <= (n - 1) * v.teilGroesse || v.groesse > n * v.teilGroesse) throw new Error('Verzeichnis fehlerhaft');
      if (st.aktiv && st.aktiv.stand >= v.stand) return 0;
      if (st.aktiv && v.groesse < st.aktiv.groesse * 0.85) throw new Error('neue Karte ist deutlich kleiner, nicht übernommen');
      const da = new Map((await ablage.liste('de-' + v.stand + '/')).map((x) => [x.name, x.groesse])), soll = (i) => (i < n - 1 ? v.teilGroesse : v.groesse - (n - 1) * v.teilGroesse); let geholt = 0;
      for (let i = 0; i < n && geholt < 6; i++) {
        const name = 'de-' + v.stand + '/' + v.teile[i]; if (da.get(name) === soll(i)) continue;
        const a = await hole()(AUSGABE.replace('latest/download', 'download/de-' + v.stand) + v.teile[i], { signal: AbortSignal.timeout(180000), headers: { 'User-Agent': KENNUNG } }); if (!a.ok) throw new Error(v.teile[i] + ': HTTP ' + a.status);
        const d = Buffer.from(await a.arrayBuffer()); if (d.length !== soll(i) || crypto.createHash('sha256').update(d).digest('hex') !== v.summen[i]) throw new Error(v.teile[i] + ': Prüfsumme passt nicht');
        await ablage.schreiben(name, d); da.set(name, d.length); geholt++;
      }
      if (!v.teile.every((t, i) => da.get('de-' + v.stand + '/' + t) === soll(i))) { log('Karte ' + v.stand + ': ' + [...da.keys()].length + ' von ' + n + ' Teilen'); return geholt; }
      const alt = pmt; pmt = null; const neu = await pmtilesAuf(v); let ok = 0; for (const [x, y] of [[8553, 5661], [8800, 5373], [8718, 5685], [8508, 5494]]) { const t = await neu.finde(14, x, y); if (t && (neu.gz ? zlib.gunzipSync(t) : t).includes('transportation')) ok++; } if (ok < 4) { pmt = alt; throw new Error('Lesetest nicht bestanden'); }
      const weg = st.vorher && st.vorher.stand; await ablage.schreiben('karte-stand.json', Buffer.from(JSON.stringify({ aktiv: v, vorher: st.aktiv || null }))); zeiger = { t: 0, v: null }; if (weg && weg !== v.stand) await wegwerfen(weg);
      log('Karte ' + v.stand + ' ist aktiv'); return geholt || 1;
    } catch (e) { log('Karte holen: ' + ((e && e.message) || e)); return -1; }
  }
  async function karteStand() { if (!ablage) return null; zeiger.t = 0; const v = await karteAktiv(); return v ? { stand: v.stand, groesse: v.groesse, tage: tage(v.stand) } : { stand: '', groesse: 0, tage: -1 }; }
  // ---------- Verbrauch (Konsole, 01.01.2027): nur Summen je Tag, Bereich und Quelle, nichts ueber Nutzer ----------
  const zaehler = { tag: '', w: {}, neu: false, t: 0 }, instanz = crypto.randomBytes(6).toString('hex');
  async function zaehlen(was, von, bytes, ms) {
    const d = new Date(jetzt()).toISOString().slice(0, 10); if (zaehler.tag !== d) { if (zaehler.neu) await zaehlerAblegen(); zaehler.tag = d; zaehler.w = {}; }
    const k = was + '|' + von, x = zaehler.w[k] = zaehler.w[k] || [0, 0, 0]; x[0]++; x[1] += bytes || 0; x[2] += Math.max(0, Math.round(ms || 0)); zaehler.neu = true;
    if (jetzt() - zaehler.t > 60000) await zaehlerAblegen(); else if (!zaehler.uhr && !deps.ohneUhr) { zaehler.uhr = setTimeout(() => { zaehler.uhr = null; zaehlerAblegen(); }, 5000); if (zaehler.uhr.unref) zaehler.uhr.unref(); }
  }
  async function zaehlerAblegen() { if (!zaehler.neu || !deps.zaehlerSchreiben) return; zaehler.neu = false; zaehler.t = jetzt(); try { await deps.zaehlerSchreiben(zaehler.tag, instanz, JSON.stringify(zaehler.w)); } catch (_) { zaehler.neu = true; } }
  // ---------- Eigener AED-Bestand (01.01.2027) ----------
  // Overpass begrenzt je IP-Adresse. Seit alle Nutzer ueber diesen Server gehen, waere der AED-Knopf im Ernstfall schnell gesperrt. Deshalb holt
  // ein Zeitgeber alle 10 Minuten hoechstens zwei Felder (1 x 1,5 Grad), immer die aeltesten, und legt sie im Speicher des Servers ab; jedes Feld wird
  // woechentlich erneuert. Anfragen werden daraus beantwortet, Overpass direkt nur, wo der Bestand noch fehlt. Nur oeffentliche Daten.
  const felder = []; for (let la = 47; la < 55.5; la++) for (let lo = 5.5; lo < 15.5; lo += 1.5) felder.push([la, lo]);
  felder.sort((a, b) => Math.hypot(a[0] - 48.5, (a[1] - 8.5) * 0.66) - Math.hypot(b[0] - 48.5, (b[1] - 8.5) * 0.66));   // zuerst Baden-Wuerttemberg
  const feldName = (f) => 'aed-' + f[0] + '-' + String(f[1]).replace('.', '_') + '.json', bestand = new Map(), TAGS = ['name', 'operator', 'description', 'defibrillator:location', 'defibrillator:location:de', 'opening_hours', 'access', 'indoor'];
  async function feldLesen(f) {
    const k = feldName(f), da = bestand.get(k); if (da && jetzt() - da.t < 6 * STUNDE) return da.liste;
    let liste = null; try { const b = await ablage.lesen(k); liste = b ? JSON.parse(zlib.gunzipSync(b).toString('utf8')).e : null; } catch (_) {}
    if (!liste && da) return da.liste; if (liste) bestand.set(k, { t: jetzt(), liste }); return liste;
  }
  async function ausBestand([s, w, n, e]) {
    if (!ablage || s < 47 || n > 56 || w < 5.5 || e > 16) return null;
    const hier = felder.filter(([la, lo]) => la < n && la + 1 > s && lo < e && lo + 1.5 > w), teile = await Promise.all(hier.map(feldLesen));
    return teile.some((x) => !x) ? null : [].concat(...teile).filter((x) => x.lat >= s && x.lat < n && x.lon >= w && x.lon < e);
  }
  async function aedPflegen(log) {
    if (!ablage) return 0;
    const da = new Map((await ablage.liste('aed-')).map((x) => [x.name, x.zeit])); let n = 0;
    const dran = felder.filter((f) => !(jetzt() - (da.get(feldName(f)) || 0) < 7 * TAG)).sort((a, b) => (da.get(feldName(a)) || 0) - (da.get(feldName(b)) || 0)).slice(0, 2);
    for (const f of dran) {
      const q = '[out:json][timeout:90];nwr["emergency"="defibrillator"](' + [f[0], f[1], f[0] + 1, f[1] + 1.5].join(',') + ');out center tags qt;';
      for (const url of OVERPASS) {
        try {
          const r = await hole()(url, { method: 'POST', redirect: 'error', body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(100000), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': KENNUNG } });
          if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); if (!Array.isArray(j.elements) || /error|timed out|out of memory/i.test(String(j.remark || ''))) throw new Error('unvollständig');
          const liste = j.elements.map((x) => { const p = x.center || x, t = {}; for (const k of TAGS) if (x.tags && x.tags[k]) t[k] = String(x.tags[k]).slice(0, 200); return { lat: +p.lat, lon: +p.lon, tags: t }; }).filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon));
          // ploetzlich deutlich weniger: nicht uebernehmen, sonst verschwaenden AEDs aus der Karte
          const alt = await feldLesen(f).catch(() => null); if (alt && alt.length > 20 && liste.length < alt.length * 0.7) throw new Error('nur ' + liste.length + ' statt ' + alt.length);
          await ablage.schreiben(feldName(f), zlib.gzipSync(Buffer.from(JSON.stringify({ e: liste })))); bestand.delete(feldName(f)); n++; break;
        } catch (x) { if (log) log('AED-Bestand ' + feldName(f) + ' ' + new URL(url).hostname + ': ' + ((x && x.message) || x)); }
      }
      await warte(3000);
    }
    return n;
  }
  async function aedStand() {
    if (!ablage) return null; const da = (await ablage.liste('aed-')).filter((x) => felder.some((f) => feldName(f) === x.name));
    return { da: da.length, soll: felder.length, aeltester: da.length ? Math.min(...da.map((x) => x.zeit)) : 0 };
  }
  async function aed(daten) {
    const b = daten && Array.isArray(daten.box) ? daten.box.map(Number) : [], [s, w, n, e] = b;
    if (b.length !== 4 || !b.every(Number.isFinite) || !(s < n && w < e) || n - s > 2.5 || e - w > 3.5 || s < 40 || n > 60 || w < -5 || e > 25) return { status: 400, body: { message: 'Ausschnitt ungültig.' } };
    const eigene = await ausBestand(b).catch(() => null); if (eigene) return { status: 200, text: JSON.stringify({ elements: eigene, quelle: 'bestand' }), von: 'eigen' };
    const sek = Math.min(40, Math.max(5, Math.round(+daten.sek) || 20)), q = '[out:json][timeout:' + sek + '];nwr["emergency"="defibrillator"](' + b.map((v) => v.toFixed(5)).join(',') + ');out center tags qt;';
    const merk = 'aed|' + b.map((v) => v.toFixed(5)).join(','), da = mem.get(merk); if (da && jetzt() - da.t < 6 * STUNDE) return { status: 200, text: da.daten.toString('utf8'), von: 'merk' };
    const fehler = []; let fertig = false; const ab = new AbortController();
    const frage = async (url, nach) => {
      if (nach) await warte(nach); if (fertig) throw new Error('nicht nötig');
      try {
        const r = await hole()(url, { method: 'POST', redirect: 'error', body: 'data=' + encodeURIComponent(q), signal: AbortSignal.any([ab.signal, AbortSignal.timeout((sek + 5) * 1000)]), headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': KENNUNG } });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json(); if (!j || !Array.isArray(j.elements) || /error|timed out|out of memory/i.test(String(j.remark || ''))) throw new Error('unvollständig');
        return j;
      } catch (x) { if (!fertig) fehler.push(new URL(url).hostname + ': ' + (x && x.name === 'TimeoutError' ? 'Zeitüberschreitung' : (x && x.message) || x)); throw x; }
    };
    // erst der eine Server; antwortet er nach 4 Sekunden nicht oder mit Fehler, kommt der zweite dazu
    const eins = frage(OVERPASS[0]), zwei = Promise.race([warte(4000), eins.then(() => new Promise(() => {}), () => {})]).then(() => frage(OVERPASS[1]));
    try {
      const j = await Promise.any([eins, zwei]); fertig = true; ab.abort();
      const text = JSON.stringify({ elements: j.elements.slice(0, 20000) }); merken(merk, { t: jetzt(), daten: Buffer.from(text) }); return { status: 200, text };
    } catch (_) { return { status: 503, body: { message: 'AED-Dienst antwortet nicht (' + fehler.join(' · ') + ').' } }; }
  }
  async function karte(request, context) {
    const t0 = jetzt();
    const log = (t) => { try { context.log(t); } catch (_) {} }, herkunft = request.headers.get('origin') || '', liste = deps.herkunftListe();
    if (!liste.includes(herkunft)) return { status: 403, headers: { 'Cache-Control': 'no-store' }, body: 'Nicht erlaubt' };
    if (request.method === 'OPTIONS') return { status: 204, headers: kopf(herkunft) };
    let pfad = ''; try { pfad = decodeURIComponent(String((request.params && request.params.pfad) || '')); } catch (_) {}
    const nein = (status, text) => ({ status, headers: kopf(herkunft, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }), body: JSON.stringify({ status, message: text }) });
    if (request.method === 'POST') {
      if (pfad !== 'aed') return nein(404, 'Unbekannter Pfad');
      if (zuViel(request, 'a', AED_MIN)) return nein(429, 'Zu viele Abfragen, bitte kurz warten.');
      let d = null; try { d = JSON.parse((await request.text()).slice(0, 500)); } catch (_) {}
      const r = await aed(d); if (r.status !== 200) return nein(r.status, r.body.message);
      gesendet(r.text.length); await zaehlen('aed', r.von || 'fremd', r.text.length, jetzt() - t0); return { status: 200, headers: kopf(herkunft, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }), body: r.text };
    }
    const z = zielFuer(pfad); if (!z) return nein(404, 'Unbekannter Pfad');
    if (z === 'leer') return { status: 404, headers: kopf(herkunft, { 'Cache-Control': 'public, max-age=86400' }), body: '' };
    if (zuViel(request, 'k', GRENZE_MIN)) return nein(429, 'Zu viele Kartenabrufe, bitte kurz warten.');
    if (await tagVoll(log)) return nein(503, 'Kartenabrufe heute ausgeschöpft.');
    try {
      if (z.teil) {
        const m = /^bytes=(\d{1,10})-(\d{1,10})$/.exec(request.headers.get('range') || ''); if (!m || +m[2] < +m[1] || +m[2] - +m[1] + 1 > TEIL_MAX) return nein(416, 'Nur Teilabrufe bis 9 MB.');
        if (z.blob) {
          const v = await karteAktiv(), b = ablage && await ablage.lesen(z.blob, +m[1], +m[2] - +m[1] + 1).catch(() => null), i = v ? v.teile.indexOf(z.blob.split('/')[1]) : -1; if (!b) return nein(404, 'Diesen Kartenstand gibt es nicht mehr. Bitte den Download neu starten.');
          gesendet(b.length); await zaehlen('offline', 'eigen', b.length, jetzt() - t0); const ges = v && z.blob.startsWith('de-' + v.stand + '/') ? (i < v.teile.length - 1 ? v.teilGroesse : v.groesse - i * v.teilGroesse) : '*';
          return { status: 206, headers: kopf(herkunft, { 'Content-Type': z.art, 'Content-Range': 'bytes ' + m[1] + '-' + (+m[1] + b.length - 1) + '/' + ges, 'Cache-Control': 'no-store' }), body: b };
        }
        const r = await hole()(z.url, { redirect: 'error', signal: AbortSignal.timeout(40000), headers: { Range: m[0], 'User-Agent': KENNUNG } }); if (r.status !== 206) return nein(502, 'Offline-Karte nicht erreichbar.');
        const b = Buffer.from(await r.arrayBuffer()); gesendet(b.length); await zaehlen('offline', 'fremd', b.length, jetzt() - t0);
        return { status: 206, headers: kopf(herkunft, { 'Content-Type': z.art, 'Content-Range': r.headers.get('content-range') || '', 'Cache-Control': 'no-store' }), body: b };
      }
      const x = await (z.kachel ? kachelHolen(z) : z.verzeichnis ? verzeichnis(z) : laden(z)); if (x.status === 404) return { status: 404, headers: kopf(herkunft, { 'Cache-Control': 'public, max-age=3600' }), body: '' };
      const gzOk = /\bgzip\b/.test(request.headers.get('accept-encoding') || ''), daten = x.gz && !gzOk ? zlib.gunzipSync(x.daten) : x.daten; gesendet(daten.length); await zaehlen(z.was || 'sonst', x.von || 'fremd', daten.length, jetzt() - t0);
      return { status: 200, headers: kopf(herkunft, Object.assign({ 'Content-Type': z.art, 'Cache-Control': 'public, max-age=' + Math.round(Math.min(z.halt, 7 * TAG) / 1000) }, x.gz && gzOk ? { 'Content-Encoding': 'gzip' } : {})), body: daten };
    } catch (e) { return nein(503, 'Kartendienst antwortet nicht.'); }
  }
  return { karte, aedPflegen, aedStand, kartePflegen, karteStand, _zaehler: zaehler, _ablegen: zaehlerAblegen, _mem: mem, _tag: tag, _felder: felder.length };
}
module.exports = { erstelleKarte, zielFuer, kachelOk };
EOF_DATEI
cat > "$TMP/src/kern.js" <<'EOF_DATEI'
// Kern der Weiterleitung fuer die Rechnungs-App (Azure Function), Version 7
// Ohne Azure-Abhaengigkeiten, damit er lokal getestet werden kann (tests/azure_kern.js).
//
// 1) LetterXpress-Weiterleitung (wie Version 6): LetterXpress erlaubt keine direkten Aufrufe aus dem
//    Browser (CORS). Die Anfrage der App wird an https://api.letterxpress.de durchgereicht. Nur Anfragen
//    von der App-Adresse (ERLAUBTE_HERKUNFT), nur Pfade /v3/<name>[/<nummer>], "_methode" (PUT/DELETE)
//    im Inhalt -> Anfrage mit dieser Methode. "/v3/_version" meldet die Version, "/v3/_code" prueft nur
//    den Zugangscode. Pflicht: App-Einstellung ZUGANGSCODES (Komma-getrennt, "_zugang" im Inhalt).
//    Optional ERLAUBTE_LXP_NUTZER (Komma-getrennt): nur diese LetterXpress-Benutzer.
//
// 2) Guthabenkonto (neu in Version 7, nur wenn eingerichtet): Briefe laufen ueber das LetterXpress-Konto
//    des Betreibers (LXP_BENUTZER / LXP_APIKEY in den App-Einstellungen, nie in der App). Nutzer bleiben
//    anonym: die App erzeugt einen zufaelligen Schluessel ("_konto"), gespeichert wird nur dessen
//    SHA-256-Hash. Keine Namen, keine E-Mail, keine IP-Adressen. Gespeichert werden je Konto nur
//    Buchungen (Betrag, Zeit, Seitenzahl, Auftragsnummer) in Azure Table Storage (Tabelle "buchungen").
//    Das Guthaben ist die Summe der Buchungen. Aufladen ueber Stripe Checkout (Karte, SEPA, PayPal ...);
//    gutgeschrieben wird erst, wenn Stripe die Zahlung per signiertem Webhook bestaetigt (einmalig je
//    Zahlung). Vor dem Versand wird der Preis vorgemerkt; reicht das Guthaben nicht -> 402, nichts
//    wird verschickt. Lehnt LetterXpress ab, wird die Vormerkung wieder geloescht. Storno -> Gutschrift.
'use strict';
const crypto = require('crypto');
const zlib = require('zlib');

const VERSION = 7;
// Code-Stand (vom Einrichtungsskript erzeugt, src/stand.js): zeigt der App, ob ein Azure-Update angekommen ist
let CODE_STAND = ''; try { CODE_STAND = String(require('./stand').code || ''); } catch (_) { /* Tests / Entwicklung */ }
const ZIEL = 'https://api.letterxpress.de';
const STRIPE = 'https://api.stripe.com';
const PAYPAL = { sandbox: 'https://api-m.sandbox.paypal.com', live: 'https://api-m.paypal.com' };
const METHODEN = ['POST', 'PUT', 'DELETE'];
const MAX_AUFLADEN_CENT = 25000;
const SEPA_FENSTER_MS = 56 * 864e5;        // SEPA-Ruecklastschrift ist bis 8 Wochen nach der Abbuchung moeglich          // Kleinbetragsrechnung (§ 33 UStDV): hoechstens 250 EUR je Beleg
const MAX_PDF_BASE64 = 20 * 1024 * 1024;  // ~15 MB PDF

function gleich(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
// Direkt nach einem Neustart steht statt des Geheimnisses manchmal noch der Verweis auf den Key Vault in der Einstellung. Der gilt nie als
// Schluessel (sonst 403 „falsch“ statt 503, und der Verweis selbst waere ein gueltiger Schluessel) -- 22.12.2026
function geheimListe(s) { return /@Microsoft\.KeyVault\(/i.test(String(s || '')) ? [] : liste(s); }
function liste(s) { return String(s || '').split(',').map((x) => x.trim()).filter(Boolean); }
function ganz(s, std) { const n = parseInt(s, 10); return Number.isFinite(n) && n >= 0 ? n : std; }
function sha(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
// Statistik-Schluessel (Wunsch 25.12.2026): Er entschluesselt die Nachrichten, aber nur in der Konsole. Damit der Server ihn nicht kennt, meldet sich
// die Konsole mit einer Pruefsumme an, und das Einrichtungsskript hinterlegt nur diese. Klartext wird weiter angenommen und hier umgerechnet.
function zugangswert(s) { const x = String(s || ''); return !x || /^z1\.[0-9a-f]{64}$/.test(x) ? x : 'z1.' + sha('dienstdoc-zugang|' + x); }
// Zahlungsnummern von Stripe/PayPal nur als Pruefsumme speichern (Wunsch 29.11.2026): Doppelbuchungen werden weiter
// erkannt, aber aus der Tabelle bzw. einer Sicherung allein laesst sich keine Zahlung (und damit keine Person) zuordnen.
function zahlRef(id) { return sha('zahlung|' + id).slice(0, 40); }

// Wunsch 16.12.2026 (Absicherung): die Seiten zusaetzlich mit pdf.js zaehlen -- ein praepariertes PDF kann Seiten vor
// dem Suchmuster unten verstecken. Es gilt die hoehere Zahl; laesst sich das PDF nicht lesen, wird der Brief abgelehnt.
let pdfjsKern = null;
async function pdfSeitenGeprueft(buf, env) {
  const roh = pdfSeiten(buf);
  const pp = env && env.PDF_PRUEFUNG != null ? env.PDF_PRUEFUNG : process.env.PDF_PRUEFUNG;
  if (pp === 'aus') return { seiten: Math.max(1, roh), roh, pdfjs: roh };   // nur fuer Tests mit Attrappen-PDFs
  if (!pdfjsKern) {
    try { pdfjsKern = await import(process.env.PDFJS_PFAD || 'pdfjs-dist/legacy/build/pdf.mjs'); }
    // pdf.js fehlt (Installation unvollstaendig): Suchmuster allein; der Preisvergleich mit LetterXpress sichert weiter ab
    catch (_) { return { seiten: Math.max(1, roh), roh, pdfjs: roh, ohnePdfjs: true }; }
  }
  try {
    const doc = await pdfjsKern.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, stopAtErrors: true, verbosity: 0 }).promise;
    const n = doc.numPages;
    try { await doc.destroy(); } catch (_) {}
    if (!(n > 0)) return { fehler: 'keine Seiten', roh };
    return { seiten: Math.max(1, roh, n), roh, pdfjs: n };
  } catch (e) { return { fehler: String((e && e.message) || e).slice(0, 120), roh }; }
}
// Seitenzahl eines PDF: Seitenobjekte zaehlen, auch in komprimierten Objektstroemen (pdf-lib speichert so).
function pdfSeiten(buf) {
  const s = buf.toString('latin1');
  const zaehle = (t) => (t.match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
  let n = zaehle(s);
  const re = /\/Type\s*\/ObjStm/g;
  let m;
  while ((m = re.exec(s))) {
    const st = s.indexOf('stream', m.index);
    if (st < 0) break;
    let a = st + 6;
    if (s[a] === '\r') a++;
    if (s[a] === '\n') a++;
    const e = s.indexOf('endstream', a);
    if (e < 0) break;
    try { n += zaehle(zlib.inflateSync(buf.subarray(a, e)).toString('latin1')); } catch (_) { /* nicht entpackbar */ }
    re.lastIndex = e;
  }
  return n;
}

// Stripe: Formular-Kodierung (verschachtelt) und Signaturpruefung des Webhooks
function formular(obj, vor, aus) {
  aus = aus || [];
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (v === undefined || v === null) continue;
    const key = vor ? vor + '[' + k + ']' : k;
    if (typeof v === 'object') formular(v, key, aus);
    else aus.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(v)));
  }
  return aus.join('&');
}
function stripeSignaturOk(roh, kopf, geheim, jetztSek) {
  if (!kopf || !geheim) return false;
  let t = 0; const v1 = [];
  for (const teil of String(kopf).split(',')) {
    const i = teil.indexOf('='); if (i < 0) continue;
    const k = teil.slice(0, i).trim(), v = teil.slice(i + 1).trim();
    if (k === 't') t = parseInt(v, 10); else if (k === 'v1') v1.push(v);
  }
  if (!t || !v1.length || Math.abs(jetztSek - t) > 300) return false;
  const erw = crypto.createHmac('sha256', geheim).update(t + '.' + roh, 'utf8').digest('hex');
  return v1.some((s) => gleich(s, erw));
}

function lxpAuftragsnummer(j) {
  const d = j && j.data;
  if (!d) return '';
  const id = d.id || d.printjob_id || d.jid || (d.printjob && d.printjob.id) || (Array.isArray(d) && d[0] && d[0].id);
  return id ? String(id) : '';
}
function lxpOk(status, j) { return status >= 200 && status < 300 && !(j && j.status && +j.status >= 400); }

function erstelleKern(deps) {
  const env = deps.env || process.env;
  const holeFetch = () => deps.fetch || globalThis.fetch;
  const jetzt = deps.jetzt || (() => Date.now());
  const schlafen = deps.schlafen || ((ms) => new Promise((r) => setTimeout(r, ms)));
  let speicherObj = null;
  const speicher = () => (speicherObj = speicherObj || (typeof deps.speicher === 'function' ? deps.speicher() : deps.speicher));

  const speicherAn = () => !!(env.KONTO_SPEICHER || deps.speicher);
  // 21.12.2026: native App (Capacitor) -- feste Herkunft der eingebauten Seite auf Android bzw. iOS
  const NATIV_HERKUNFT = ['https://localhost', 'capacitor://localhost'];
  const herkunftListe = () => liste(env.ERLAUBTE_HERKUNFT || 'https://seblussi.github.io').concat(NATIV_HERKUNFT);
  // Ruecksprung nach der Zahlung: in die App-Adresse oder (native App) auf die eigene Seite /api/zurueck, die die App oeffnet
  const rueckErlaubt = (z) => herkunftListe().some((h) => z === h || z.startsWith(h + '/')) || (!!env.WEBSITE_HOSTNAME && z === 'https://' + env.WEBSITE_HOSTNAME + '/api/zurueck');
  async function zurueckSeite() {
    const nonce = crypto.randomBytes(12).toString('base64');
    return { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'none'; style-src 'nonce-" + nonce + "'; script-src 'nonce-" + nonce + "'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" },
      body: '<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DienstDoc</title><style nonce="' + nonce + '">body{font:17px system-ui,sans-serif;margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:#eef1f5;color:#1f2733;text-align:center;padding:24px;box-sizing:border-box}a{background:#4a5568;color:#fff;text-decoration:none;font-weight:700;padding:16px 28px;border-radius:30px}p{margin:0;max-width:22em}@media(prefers-color-scheme:dark){body{background:#14171c;color:#e8ebf0}}</style></head>' +
        '<body><p id="t">Weiter in der App.</p><a id="z" href="de.dienstdoc.rechnung://zurueck">Zurück zu DienstDoc</a><script nonce="' + nonce + '">var s=/^[?][\\w%.&=+~-]*$/.test(location.search)?location.search:"",h=/^#konto-(abo|bezahlt|abgebrochen|auto)$/.test(location.hash)?location.hash:"",u="de.dienstdoc.rechnung://zurueck"+s+h;document.getElementById("z").href=u;if(h==="#konto-abgebrochen")document.getElementById("t").textContent="Die Zahlung wurde abgebrochen.";location.href=u;</script></body></html>' };
  }
  // Wunsch 20.12.2026: Freischaltcodes in zwei Gruppen -- ZUGANGSCODES (Alpha, die ersten 50) und ZUGANGSCODES_LAUNCH (20 fuer die Launch)
  // 20.12.2026: in ZUGANGSCODES stehen vorne die 50 Alpha-Codes (a01-a50), dahinter die Aushang-Codes fuer die Launch
  const ALPHA_ANZAHL = Math.max(0, parseInt(env.ZUGANGSCODES_ALPHA_ANZAHL || '50', 10) || 0);
  const codesAlpha = () => liste(env.ZUGANGSCODES).slice(0, ALPHA_ANZAHL);
  const codesLaunch = () => liste(env.ZUGANGSCODES).slice(ALPHA_ANZAHL).concat(liste(env.ZUGANGSCODES_LAUNCH));
  const codes = () => [...new Set(codesAlpha().concat(codesLaunch()))];
  // Wunsch 20.12.2026: neue Codes erzeugt der Betreiber in der App -- sie liegen im Speicher (Partition 'freicode'), nicht
  // in den Azure-Einstellungen (die Funktion bekommt bewusst keine Schreibrechte auf ihre eigene Konfiguration).
  let freiCache = { t: 0, l: [] };
  async function codesTabelle() {
    if (!speicherAn()) return [];
    if (jetzt() - freiCache.t < 60000) return freiCache.l;
    let l = freiCache.l;
    try { l = (await speicher().partition('freicode')).map((x) => ({ code: String(x.code || ''), gruppe: x.gruppe === 'alpha' ? 'alpha' : 'launch', charge: String(x.charge || ''), zeit: String(x.zeit || '') })).filter((x) => x.code); } catch (_) {}
    freiCache = { t: jetzt(), l };
    return l;
  }
  const CODE_ENTZOGEN_TEXT = 'Zugang abgelaufen oder entzogen. Die App läuft nur noch zum Ansehen und Exportieren. Bitte wende dich an den Support.';
  let entzogenCache = { t: 0, s: new Set() };
  async function codesEntzogen() {
    if (!speicherAn()) return new Set();
    if (jetzt() - entzogenCache.t < 60000) return entzogenCache.s;
    let st = entzogenCache.s;
    try { st = new Set((await speicher().partition('codeentzug')).map((x) => x.rowKey)); } catch (_) {}
    entzogenCache = { t: jetzt(), s: st };
    return st;
  }
  // Wunsch 20.12.2026: Chargen -- jede Erzeugung ist eine Charge mit eigenen Einstellungen (Freibriefe, gueltig bis,
  // Pro gratis fuer X Monate, App). Die Codes aus den Azure-Einstellungen bilden die Chargen 'alpha' und 'aushang'.
  const CHARGE_STANDARD = { alpha: { name: 'Alpha (Start)', gruppe: 'alpha' }, aushang: { name: 'Aushang', gruppe: 'launch' } };
  const chargeNormal = (id, x) => { x = x || {}; const d = CHARGE_STANDARD[id] || {};
    const fb = x.freibriefe === '' || x.freibriefe === null || x.freibriefe === undefined ? null : Math.max(0, Math.min(50, ganz(x.freibriefe, 0)));
    return { id, name: String(x.name || d.name || id).slice(0, 40), gruppe: (x.gruppe || d.gruppe) === 'alpha' ? 'alpha' : 'launch', freibriefe: fb,
      bis: /^\d{4}-\d{2}-\d{2}$/.test(String(x.bis || '')) ? String(x.bis) : '', proMonate: Math.max(0, Math.min(24, ganz(x.proMonate, 0))),
      app: x.app === 'alpha' || x.app === 'launch' ? x.app : 'beide', zeit: String(x.zeit || '') }; };
  let chargeCache = { t: 0, k: null };
  async function chargeKarte() {
    if (chargeCache.k && jetzt() - chargeCache.t < 60000) return chargeCache.k;
    const einst = {}; try { if (speicherAn()) (await speicher().partition('charge')).forEach((x) => { let i = {}; try { i = JSON.parse(x.inhalt || '{}') || {}; } catch (_) {} einst[x.rowKey] = Object.assign({ zeit: x.zeit }, i); }); } catch (_) {}
    const chargen = {}, psCharge = {}, codesJe = {};
    const dazu = (id, c) => { if (!chargen[id]) chargen[id] = chargeNormal(id, einst[id]); const ps = sha('code|' + c).slice(0, 8); psCharge[ps] = id; (codesJe[id] = codesJe[id] || []).push(c); };
    codesAlpha().forEach((c) => dazu('alpha', c));
    codesLaunch().forEach((c) => { if (!codesAlpha().includes(c)) dazu('aushang', c); });
    (await codesTabelle()).forEach((x) => dazu(x.charge || (x.gruppe === 'alpha' ? 'alpha' : 'aushang'), x.code));
    Object.keys(einst).forEach((id) => { if (!chargen[id]) chargen[id] = chargeNormal(id, einst[id]); });
    chargeCache = { t: jetzt(), k: { chargen, psCharge, codesJe } };
    return chargeCache.k;
  }
  async function chargeFuer(ps) { const k = await chargeKarte(); const id = k.psCharge[ps]; return id ? k.chargen[id] : null; }
  const heuteTag = () => new Date(jetzt()).toISOString().slice(0, 10);
  async function codesAlle() { return [...new Set(codes().concat((await codesTabelle()).map((x) => x.code)))]; }
  // Wunsch 13.12.2026: eigener Briefpreis fuer die NotarztDoc (Pro-Funktionen inklusive, kein Abo)
  const PRODUKTE = ['dienstdoc', 'notarztdoc'];
  const preise = (produkt) => produkt === 'notarztdoc'
    ? { brief: ganz(env.PREIS_BRIEF_NOTARZT_CENT, 499), seite: 0, inklusiveSeiten: 1 }   // Wunsch 13.12.2026: Festpreis, keine Extraseiten
    : { brief: ganz(env.PREIS_BRIEF_CENT, 150), seite: ganz(env.PREIS_SEITE_CENT, 10), inklusiveSeiten: 1 };
  // ---------- Rabattaktionen (Wunsch 13./16.12.2026) ----------
  // Jede Aktion je Konto einmal; Zeitraeume als Kalendertage (von/bis einschliesslich, deutsche Zeit grob per UTC+1).
  //   AKTION_AUFLADEN   = "2500:1:2027-01-01:2027-01-31"   ab Betrag (Cent) : Freibriefe : von : bis
  //   AKTION_BRIEFPREIS = "99:2027-01-01:2027-01-31"        Briefpreis (Cent, nur DienstDoc) : von : bis
  //   AKTION_CODES      = "WINTER26:2:2027-01-31;…"         Code : Freibriefe : gueltig bis (je Code einmal je Konto, ab der ersten Aufladung)
  //   AKTION_PRO        = "0:1:2:2027-01-01:2027-01-31"     geschenkte Monate Monat : Quartal : Jahr : von : bis
  //   WERBEN_BRIEFE / WERBEN_MAX                            Kolleg*innen werben: Freibriefe je Seite, hoechstens je Werber
  const aktTag = (t, ende) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t || '').trim()); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) - 3600e3 + (ende ? 864e5 - 1 : 0) : 0; };
  const aktRaum = (von, bis) => { const a = aktTag(von), b = aktTag(bis, true); return a && b && b > a ? { von: String(von).trim(), bis: String(bis).trim(), a, b } : null; };
  const aktLaeuft = (x) => !!(x && jetzt() >= x.a && jetzt() <= x.b);
  const aktTeile = (v) => String(v || '').split(':').map((x) => x.trim());
  function aktionAufladen() { const t = aktTeile(env.AKTION_AUFLADEN), z = aktRaum(t[2], t[3]), ab = ganz(t[0], 0), briefe = ganz(t[1], 0); return z && ab > 0 && briefe > 0 ? Object.assign({ id: 'auf-' + z.von, ab, briefe }, z) : null; }
  function aktionBriefpreis() { const t = aktTeile(env.AKTION_BRIEFPREIS), z = aktRaum(t[1], t[2]); return z && t[0] !== '' && /^\d+$/.test(t[0]) ? Object.assign({ id: 'bp-' + z.von, preis: +t[0] }, z) : null; }
  function aktionPro() { const t = aktTeile(env.AKTION_PRO), z = aktRaum(t[3], t[4]); if (!z) return null; const m = { monat: ganz(t[0], 0), quartal: ganz(t[1], 0), jahr: ganz(t[2], 0) }; return m.monat || m.quartal || m.jahr ? Object.assign({ id: 'pro-' + z.von, monate: m }, z) : null; }
  let aktionCache = { t: 0, l: [] };
  async function aktionCodesTabelle() {
    if (!speicherAn()) return [];
    if (jetzt() - aktionCache.t < 60000) return aktionCache.l;
    let l = aktionCache.l;
    try { l = (await speicher().partition('aktion')).map((x) => { let i = {}; try { i = JSON.parse(x.inhalt || '{}') || {}; } catch (_) {} return Object.assign({ code: x.rowKey, einl: ganz(x.einl, 0) }, i); }); } catch (_) {}
    aktionCache = { t: jetzt(), l };
    return l;
  }
  async function aktionCodesAlle() {
    const tab = (await aktionCodesTabelle()).map((x) => ({ code: x.code, briefe: ganz(x.briefe, 0), proMonate: ganz(x.proMonate, 0), max: ganz(x.max, 0), einl: x.einl, bis: x.bis || '', b: x.bis ? aktTag(x.bis, true) : Infinity, name: x.name || '', tabelle: true }));
    return tab.concat(aktionCodes().filter((c) => !tab.some((t) => t.code === c.code)));
  }
  function aktionCodes() {
    return String(env.AKTION_CODES || '').split(/[;,\n]/).map(aktTeile).filter((t) => /^[A-Za-z0-9-]{3,30}$/.test(t[0] || '') && ganz(t[1], 0) > 0 && aktTag(t[2]))
      .map((t) => ({ code: t[0].toUpperCase(), briefe: ganz(t[1], 0), bis: t[2], b: aktTag(t[2], true) }));
  }
  const werbenBriefe = () => ganz(env.WERBEN_BRIEFE, 0), werbenMax = () => ganz(env.WERBEN_MAX, 10);
  const plusMonate = (t, n) => { const d = new Date(t); const tag = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(tag, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.getTime(); };
  // Wunsch 03.12.2026: hoechstens 25 EUR per SEPA in 8 Wochen -- je Konto UND je IBAN (ueber alle Konten);
  // PayPal erst ab 25 EUR (Gebuehren)
  // Wunsch 03.12.2026: Alpha (bekannte Kollegen, Herkunft ALPHA_HERKUNFT) bis 50 EUR, Launch 25 EUR
  const sepaLimit = (alpha) => alpha ? ganz(env.SEPA_LIMIT_ALPHA_CENT, 5000) : ganz(env.SEPA_LIMIT_CENT, 2500);
  const istAlpha = (request) => liste(env.ALPHA_HERKUNFT || 'https://seblussi.github.io').includes(String((request && request.headers && request.headers.get('origin')) || ''));
  const paypalAb = () => ganz(env.PAYPAL_AB_CENT, 2500);
  // Wunsch 06.12.2026: Willkommensbonus -- einmal je Konto ab der ersten Aufladung von BONUS_AB_CENT (15 EUR) drei
  // Freibriefe (je Grundpreis eines Briefs; Zusatzseiten zahlt das Guthaben). Erst nach Zahlungseingang (eine
  // Aufladung wird erst gebucht, wenn das Geld da ist); nach einer Ruecklastschrift entfallen die offenen Freibriefe.
  // Wunsch 13.12.2026: NotarztDoc nur 2 Freibriefe
  const bonus = (produkt) => ({ ab: ganz(env.BONUS_AB_CENT, 1500), briefe: produkt === 'notarztdoc' ? ganz(env.BONUS_BRIEFE_NOTARZT, 2) : ganz(env.BONUS_BRIEFE, 3) });
  async function sepaSummen(kid, iban, ohne) {
    const grenze = jetzt() - SEPA_FENSTER_MS;
    let konto = 0, ib = 0;
    for (const e of await speicher().partition('sepa')) {
      if (e.rowKey === ohne || Date.parse(e.zeit) < grenze) continue;
      if (e.konto === kid) konto += +e.betrag || 0;
      if (iban && e.iban === iban) ib += +e.betrag || 0;
    }
    return { konto, iban: ib };
  }
  const betraege = () => liste(env.AUFLADE_BETRAEGE || '1000,2000,5000').map((x) => ganz(x, 0)).filter((x) => x >= 100 && x <= MAX_AUFLADEN_CENT);
  const stripeAn = () => !!(env.STRIPE_GEHEIM && env.STRIPE_WEBHOOK_GEHEIM);
  const paypalAn = () => !!(env.PAYPAL_CLIENT_ID && env.PAYPAL_GEHEIM);
  const paypalBasis = () => (env.PAYPAL_MODUS === 'live' ? PAYPAL.live : PAYPAL.sandbox);
  // Zahlarten bei Stripe, die die App einzeln anbietet (Wunsch 03.12.2026); muessen im Stripe-Dashboard aktiv sein
  const stripeArten = () => liste(env.STRIPE_ARTEN || 'card,sepa_debit').filter((a) => ['card', 'sepa_debit'].includes(a));
  const zahlarten = () => [].concat(paypalAn() ? ['paypal'] : [], stripeAn() ? ['stripe'] : []);
  // kein einziger Live-Zahlweg (für Betreiber-Testfunktionen wie „Guthaben ändern“)
  const nurTest = () => (stripeAn() || paypalAn()) && !(stripeAn() && !/^sk_test_/.test(String(env.STRIPE_GEHEIM))) && !(paypalAn() && env.PAYPAL_MODUS === 'live');
  const testmodus = () => (stripeAn() && /^sk_test_/.test(String(env.STRIPE_GEHEIM))) || (paypalAn() && env.PAYPAL_MODUS !== 'live');
  const kontoBereit = () => !!(env.LXP_BENUTZER && env.LXP_APIKEY && (stripeAn() || paypalAn()) && env.KONTO_SPEICHER);
  const firma = () => ({
    name: env.FIRMA_NAME || '', anschrift: env.FIRMA_ANSCHRIFT || '', steuernummer: env.FIRMA_STEUERNUMMER || '',
    ustSatz: ganz(env.UST_SATZ, 19), kleinunternehmer: /^(1|ja|true)$/i.test(String(env.KLEINUNTERNEHMER || ''))
  });

  // ---------- Schutz gegen Durchprobieren von Codes (nur im Arbeitsspeicher) ----------
  // je Absender (IP nur als gekuerzter Hash) jede weitere falsche Eingabe langsamer (0,5 s ... 15 s);
  // nach 10 Fehlversuchen in einer Stunde 1 Stunde Sperre; sehr viele insgesamt -> alle bremsen.
  const FEHL = new Map();
  const FEHL_FENSTER = 60 * 60 * 1000, FEHL_MAX = 10, SPERRE_MS = 60 * 60 * 1000;
  let fehlGesamt = [];
  function absender(request) {
    // X-Client-IP setzt Azure selbst; X-Forwarded-For nur als Rueckfall (erster Wert kommt vom Aufrufer).
    const ip = String(request.headers.get('x-client-ip') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim().replace(/:\d+$/, '') || 'unbekannt';
    return sha('lxp|' + ip).slice(0, 16);
  }
  function aufraeumen(t) {
    for (const [k, v] of FEHL) if (t - v.seit > FEHL_FENSTER && (!v.sperreBis || v.sperreBis < t)) FEHL.delete(k);
    fehlGesamt = fehlGesamt.filter((x) => t - x < FEHL_FENSTER);
  }
  function gesperrt(id, t) {
    const v = FEHL.get(id);
    return v && v.sperreBis && v.sperreBis > t ? Math.ceil((v.sperreBis - t) / 60000) : 0;
  }
  async function fehlversuch(id, t, log) {
    let v = FEHL.get(id);
    if (!v || t - v.seit > FEHL_FENSTER) { v = { n: 0, seit: t, sperreBis: 0 }; FEHL.set(id, v); }
    v.n++; fehlGesamt.push(t);
    if (v.n >= FEHL_MAX) { v.sperreBis = t + SPERRE_MS; log('Zugangscode: Absender nach ' + v.n + ' Fehlversuchen fuer 1 Stunde gesperrt'); }
    let warte = Math.min(500 * Math.pow(2, v.n - 1), 15000);
    if (fehlGesamt.length > 100) { warte = Math.max(warte, 10000); if (fehlGesamt.length % 50 === 1) log('Zugangscode: auffaellig viele Fehlversuche insgesamt (' + fehlGesamt.length + '/h)'); }
    await schlafen(warte);
  }

  function corsKopf(herkunft) {
    const h = herkunftListe();
    return {
      'Access-Control-Allow-Origin': h.includes(herkunft) ? herkunft : h[0],
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin'
    };
  }
  function json(status, cors, daten, extra) {
    return { status, headers: { ...cors, 'Content-Type': 'application/json', ...(extra || {}) }, body: JSON.stringify(daten) };
  }
  const logVon = (context) => (m) => { try { (context && context.log ? context.log : console.log)(m); } catch (_) {} };

  // Gemeinsamer Anfang fuer App-Anfragen: Herkunft, Inhalt lesen, Zugangscode pruefen.
  // Gibt { antwort } (fertig, z. B. Fehler) oder { cors, daten, text } zurueck.
  const AUSHANG_CODE = /^[a-z][0-9]{2}-[a-z0-9]{4}-[a-z0-9]{4}$/;
  // Wunsch 13.12.2026 (geaendert): ein Aushang-Code gehoert genau einem Konto (einer Person). Weitere eigene Geraete
  // nutzen dasselbe Konto ueber den Kontoschluessel; ein fremdes Konto mit demselben Code wird abgewiesen.
  async function codeKontoPruefen(ps, kid) {
    try {
      const z = (await speicher().partition('codekonto')).find((x) => x.rowKey === ps);
      if (z && z.ref && z.ref !== kid) return 'Dieser Freischaltcode gehört schon zu einem anderen Konto. Jede Ärztin, jeder Arzt braucht einen eigenen Code – gerne bei Kolleg*innen nachfragen. Ist es dein eigenes zweites Gerät: hier den Kontoschlüssel deines ersten Geräts eingeben (dort: Konto › „Schlüssel zeigen“).';
      if (!z) await speicher().anlegen({ partitionKey: 'codekonto', rowKey: ps, art: 'codekonto', betrag: 0, zeit: heute(), seiten: 0, ref: kid, status: 'ok', test: false });
    } catch (_) {}
    return '';
  }
  // Freibriefe (Bonus) je Aushang-Code nur einmal: Konto merkt sich seinen Code
  async function kontoCodeMerken(kid, ps) {
    try { if (!(await speicher().partition('kontocode')).some((x) => x.rowKey === kid)) { const ch = await chargeFuer(ps); if (ch && ch.proMonate > 0) await proGratisGeben(kid, ch.proMonate); }
      if (!(await speicher().partition('kontocode')).some((x) => x.rowKey === kid)) await speicher().anlegen({ partitionKey: 'kontocode', rowKey: kid, art: 'kontocode', betrag: 0, zeit: heute(), seiten: 0, ref: ps, status: 'ok', test: false }); } catch (_) {}
  }
  async function eingang(request, context, geheimFeld, geheimListe, opt) {
    const herkunft = request.headers.get('origin') || '';
    const cors = corsKopf(herkunft);
    if (request.method === 'OPTIONS') return { antwort: { status: 204, headers: cors } };
    if (!herkunftListe().includes(herkunft)) return { antwort: { status: 403, headers: cors, body: 'Nicht erlaubt' } };
    const text = await request.text();
    let daten = null;
    try { daten = JSON.parse(text); } catch (e) { daten = null; }
    const gueltig = geheimFeld === 'schluessel' ? geheimListe.map(zugangswert) : geheimListe;
    if (!gueltig.length) return { antwort: json(503, cors, { status: 503, message: geheimFeld === 'schluessel' && env.STATISTIK_SCHLUESSEL ? 'Der Server startet gerade neu. Bitte in ein paar Minuten noch einmal versuchen.' : 'Die Weiterleitung hat keinen Zugangscode – bitte das Einrichtungsskript erneut ausführen.' }) };
    const t = jetzt(), id = absender(request);
    aufraeumen(t);
    const min = gesperrt(id, t);
    if (min) return { antwort: json(429, cors, { status: 429, message: 'Zu viele Fehlversuche. Bitte in ' + min + ' Minuten erneut versuchen.', minuten: min }, { 'Retry-After': String(min * 60) }) };
    const c = String((daten && typeof daten === 'object' && daten[geheimFeld]) || '');
    // Selbsttest der App schickt absichtlich einen falschen Code mit diesem Praefix: nicht als Fehlversuch zaehlen.
    if (c.startsWith('pruefung-falsch-') && !gueltig.some((x) => gleich(x, c))) return { antwort: json(403, cors, { status: 403, message: 'Zugangscode fehlt oder ist falsch.' }) };
    const cw = geheimFeld === 'schluessel' ? zugangswert(c) : c;
    if (!c || !gueltig.some((x) => gleich(x, cw))) { await fehlversuch(id, t, logVon(context)); return { antwort: json(403, cors, { status: 403, message: 'Zugangscode fehlt oder ist falsch.' }) }; }
    FEHL.delete(id);
    delete daten[geheimFeld];
    const ps = sha('code|' + c).slice(0, 8);
    // Wunsch 20.12.2026: entzogener Code -> nur noch Lesen (die App schaltet in den Nur-Lesen-Modus); nur 'stand' bleibt erlaubt
    if (geheimFeld === '_zugang' && (await codesEntzogen()).has(ps) && !(opt && opt.entzogenOk)) return { antwort: json(403, cors, { status: 403, message: CODE_ENTZOGEN_TEXT, entzogen: true }) };
    if (geheimFeld === '_zugang' && speicherAn()) {
      const ch = await chargeFuer(ps);
      if (ch && ch.bis && heuteTag() > ch.bis && !(opt && opt.entzogenOk)) return { antwort: json(403, cors, { status: 403, message: CODE_ENTZOGEN_TEXT, entzogen: true, abgelaufen: true }) };
      const app = daten && typeof daten === 'object' ? String(daten._app || '') : '';
      if (ch && ch.app !== 'beide' && (app === 'alpha' || app === 'launch') && app !== ch.app) return { antwort: json(403, cors, { status: 403, message: 'Dieser Freischaltcode gilt nur für die ' + (ch.app === 'alpha' ? 'Alpha' : 'Launch') + '.', codeGrenze: true }) };
    }
    const kidCode = daten && typeof daten === 'object' ? kontoId(daten.token || daten._konto || daten._kontoSchluessel) : '';
    const geraet = daten && typeof daten === 'object' && /^[0-9a-f]{16}$/.test(String(daten._geraet || '')) ? String(daten._geraet) : '';
    if (daten && typeof daten === 'object') { delete daten._geraet; delete daten._kontoSchluessel; }
    // Aushang-Codes (Format a26-xxxx-xxxx): genau ein Konto je Code
    const aushang = AUSHANG_CODE.test(c);
    if (aushang && geheimFeld === '_zugang' && kidCode && speicherAn()) {
      const f = await codeKontoPruefen(ps, kidCode);
      if (f) return { antwort: json(403, cors, { status: 403, message: f, codeGrenze: true }) };
    }
    return { cors, daten, text: JSON.stringify(daten), codePseudonym: ps, aushang, geraet };
  }

  // ---------- Konto ----------
  function kontoId(token) {
    const t = String(token || '');
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(t)) return '';
    return sha('konto|' + t);
  }
  async function buchungen(kid) {
    const roh = await speicher().partition(kid), produkt = ((roh.find((e) => e.art === 'produkt') || {}).ref) || 'dienstdoc';
    let alle = roh.filter((e) => e.art !== 'kontakt' && e.art !== 'produkt');
    // 'geworben' (Werber-Verweis) bleibt in der Partition fuer die Pruefung oben, erscheint aber nicht in den Bewegungen
    // vorgemerkte SEPA-Betraege (ueber dem Limit) nach Ablauf der Ruecklastschrift-Frist freigeben -- nicht nach einer Ruecklastschrift
    const faellig = alle.filter((e) => e.art === 'sepa-vorgemerkt' && Date.parse(e.freiAb) <= jetzt()
      && !alle.some((x) => x.rowKey === 'f-' + e.rowKey.slice(2) || x.rowKey === 'x-' + e.rowKey.slice(2)));
    for (const v of faellig) {
      await speicher().anlegen({ partitionKey: kid, rowKey: 'f-' + v.rowKey.slice(2), art: 'aufladung', betrag: +v.gesperrt || 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: !!v.test, sepa: true });
    }
    if (faellig.length) alle = (await speicher().partition(kid)).filter((e) => e.art !== 'kontakt' && e.art !== 'produkt');
    let bo = bonus(produkt); try { const kc0 = (await speicher().partition('kontocode')).find((x) => x.rowKey === kid); const ch0 = kc0 && kc0.ref ? await chargeFuer(kc0.ref) : null; if (ch0 && ch0.freibriefe !== null) bo = Object.assign({}, bo, { briefe: ch0.freibriefe }); } catch (_) {}   // Freibriefe je Charge
    const hatBonus = alle.find((e) => e.rowKey === 'g-bonus'), rueck = alle.some((e) => e.art === 'rueckbuchung');
    let neu = false;
    if (!hatBonus && bo.briefe > 0 && !rueck) {
      const q = alle.filter((e) => e.art === 'aufladung' && (+e.betrag || 0) >= bo.ab).sort((a, b) => String(a.zeit).localeCompare(String(b.zeit)))[0];
      // Wunsch 06.12.2026: der Bonus gilt je Zahlungsmittel (Karte, IBAN, PayPal-Konto), nicht nur je Konto -- ein neues
      // Konto (App neu eingerichtet oder exportiert) mit derselben Karte bekommt keinen zweiten Bonus
      const zms = q ? (await speicher().partition('zm')).filter((z) => zmKonten(z).includes(kid)) : [];
      // Wunsch 13.12.2026: je Aushang-Code nur einmal die Freibriefe (auch wenn er auf zwei Geraeten laeuft)
      let codeRow = null;
      if (q) { try { const kc = (await speicher().partition('kontocode')).find((x) => x.rowKey === kid); if (kc && kc.ref) codeRow = (await speicher().partition('codegeraete')).find((x) => x.rowKey === kc.ref) || null; } catch (_) {} }
      const codeHatBonus = !!(codeRow && codeRow.bonusKonto && codeRow.bonusKonto !== kid);
      if (q && !codeHatBonus && !zms.some((z) => z.bonus && z.bonus !== kid)) {
        await speicher().anlegen({ partitionKey: kid, rowKey: 'g-bonus', art: 'bonus', betrag: 0, briefe: bo.briefe, quelle: q.rowKey, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: !!q.test }); neu = true;
        for (const z of zms) await speicher().aendern({ partitionKey: 'zm', rowKey: z.rowKey, bonus: kid });
        if (codeRow) await speicher().aendern({ partitionKey: 'codegeraete', rowKey: codeRow.rowKey, bonusKonto: kid });
      }
    }
    if (hatBonus && rueck && !alle.some((e) => e.rowKey === 'g-weg')) {
      // offene Freibriefe entfallen; schon verbrauchte werden zum Grundpreis nachberechnet -- das Minus haengt dann am
      // Zahlungsmittel und wird mit der naechsten Zahlung derselben Karte bzw. desselben PayPal-Kontos verrechnet
      const genutzt = (freibriefKontingente(alle).k.find((q) => q.art === 'bonus') || { genutzt: 0 }).genutzt;
      const zeit = new Date(jetzt()).toISOString();
      await speicher().anlegen({ partitionKey: kid, rowKey: 'g-weg', art: 'bonus-entfallen', betrag: 0, zeit, seiten: 0, ref: '', status: 'ok', test: !!hatBonus.test });
      if (genutzt) await speicher().anlegen({ partitionKey: kid, rowKey: 'g-nach', art: 'bonus-nachberechnet', betrag: -genutzt * preise(produkt).brief, briefe: genutzt, zeit, seiten: 0, ref: '', status: 'ok', test: !!hatBonus.test });
      neu = true;
    }
    // Aufladeaktion: erste passende Aufladung im Zeitraum -> Freibriefe (je Konto und Aktion einmal, ohne Ablauf)
    const aa = aktionAufladen();
    if (aa && !rueck && !alle.some((e) => e.rowKey === 'k-' + aa.id)) {
      const q = alle.filter((e) => e.art === 'aufladung' && (+e.betrag || 0) >= aa.ab && Date.parse(e.zeit) >= aa.a && Date.parse(e.zeit) <= aa.b).sort((a, b) => String(a.zeit).localeCompare(String(b.zeit)))[0];
      if (q) { await speicher().anlegen({ partitionKey: kid, rowKey: 'k-' + aa.id, art: 'aktion-frei', betrag: 0, briefe: aa.briefe, grund: 'Aufladeaktion', quelle: q.rowKey, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: !!q.test }); neu = true; }
    }
    // Kolleg*innen werben: mit der ersten Aufladung des neuen Kontos bekommen beide Seiten Freibriefe
    const gw = alle.find((e) => e.art === 'geworben'), wb = werbenBriefe();
    if (gw && wb > 0 && !rueck && !alle.some((e) => e.rowKey === 'k-werben')) {
      const q = alle.filter((e) => e.art === 'aufladung').sort((a, b) => String(a.zeit).localeCompare(String(b.zeit)))[0];
      if (q) {
        await speicher().anlegen({ partitionKey: kid, rowKey: 'k-werben', art: 'aktion-frei', betrag: 0, briefe: wb, grund: 'Empfehlung einer Kollegin/eines Kollegen', zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: !!q.test });
        const w = String(gw.ref || '');
        if (/^[0-9a-f]{64}$/.test(w) && w !== kid) {
          const schon = (await speicher().partition(w)).filter((e) => /^k-geworben-/.test(e.rowKey)).length;
          if (schon < werbenMax()) await speicher().anlegen({ partitionKey: w, rowKey: 'k-geworben-' + kid.slice(0, 16), art: 'aktion-frei', betrag: 0, briefe: wb, grund: 'Kolleg*in geworben', zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: !!q.test });
        }
        neu = true;
      }
    }
    if (neu) alle = (await speicher().partition(kid)).filter((e) => e.art !== 'kontakt' && e.art !== 'produkt');
    const erledigt = new Set(alle.filter((e) => /^[fx]-/.test(e.rowKey)).map((e) => 'v-' + e.rowKey.slice(2)));
    // SEPA „unterwegs“: nur solange weder gutgeschrieben noch erstattet; „fehlgeschlagen“ bleibt als Hinweis stehen
    const angekommen = new Set(alle.filter((e) => /^[az]-/.test(e.rowKey)).map((e) => e.rowKey.slice(2)));
    alle = alle.filter((e) => e.art !== 'sepa-unterwegs' || e.status === 'fehlgeschlagen' || !angekommen.has(e.sref));
    return alle.filter((e) => e.art !== 'geworben').map((e) => Object.assign({
      id: e.rowKey, art: e.art, betrag: +e.betrag || 0, zeit: e.zeit, seiten: +e.seiten || 0,
      ref: e.ref || '', status: e.status || 'ok', test: !!e.test
    }, e.art === 'sepa-vorgemerkt' ? { gesperrt: +e.gesperrt || 0, freiAb: e.freiAb, offen: !erledigt.has(e.rowKey) } : {},
      e.art === 'zahlung-erstattet' ? { gesperrt: +e.gesperrt || 0, grund: e.grund || '' } : {},
      e.art === 'abo-erstattung' ? { gesperrt: +e.gesperrt || 0 } : {},
      e.art === 'sepa-unterwegs' ? { gesperrt: +e.gesperrt || 0 } : {},
      e.art === 'bonus' || e.art === 'bonus-nachberechnet' || e.art === 'abo-frei' || e.art === 'aktion-frei' ? { briefe: +e.briefe || 0 } : {},
      e.art === 'aktion-frei' || e.art === 'aktion-pro' ? Object.assign({ grund: e.grund || '' }, e.wartet ? { wartet: true } : {}, e.monate ? { monate: +e.monate } : {}) : {}, e.art === 'abo-frei' ? { bis: e.bis } : {}, e.art === 'brief' && e.frei ? { frei: true } : {}, e.art === 'aufladung' && e.auto ? { auto: true } : {}))
      .sort((a, b) => String(b.zeit).localeCompare(String(a.zeit)));
  }
  const saldo = (liste_) => liste_.reduce((s, b) => s + b.betrag, 0);
  const freibriefeBis = (b) => Date.parse(b.zeit) + ganz(env.FREIBRIEF_TAGE, 365) * 864e5;
  // offene Freibriefe (Liste aus buchungen()); stornierte Briefe geben ihren Freibrief zurueck
  // Wunsch 08.12.2026: Freibriefe aus dem Bonus (1 Jahr) und aus dem Jahresabo (3 je Abo-Jahr, bis Ende des Abo-Jahres).
  // Genutzte Freibriefe verbrauchen zuerst das Kontingent, das am fruehesten verfaellt (und zum Zeitpunkt galt).
  function freibriefKontingente(liste_) {
    const weg = liste_.some((x) => x.art === 'bonus-entfallen');
    const geladen = liste_.some((x) => x.art === 'aufladung');
    const k = liste_.filter((x) => (x.art === 'bonus' && !weg) || x.art === 'abo-frei' || (x.art === 'aktion-frei' && (geladen || !x.wartet)))
      .map((x) => ({ art: x.art, von: x.art === 'aktion-frei' ? 0 : Date.parse(x.zeit), bis: x.art === 'abo-frei' ? Date.parse(x.bis) : x.art === 'aktion-frei' ? 8.64e15 : freibriefeBis(x), rest: +x.briefe || 0, genutzt: 0 }))
      .sort((a, b) => a.bis - b.bis);
    const storniert = new Set(liste_.filter((x) => x.art === 'storno').map((x) => x.ref));
    let ohne = 0;
    liste_.filter((x) => x.art === 'brief' && x.frei && x.status !== 'vorgemerkt' && !(x.ref && storniert.has(x.ref))).sort((a, b) => String(a.zeit).localeCompare(String(b.zeit))).forEach((x) => {
      const t = Date.parse(x.zeit);
      const g = k.find((q) => q.rest > 0 && t >= q.von - 6e4 && t < q.bis) || k.find((q) => q.rest > 0);
      if (g) { g.rest--; g.genutzt++; } else ohne++;
    });
    return { k, ohne };
  }
  function freibriefe(liste_, roh) {
    const { k, ohne } = freibriefKontingente(liste_);
    const n = k.filter((q) => jetzt() < q.bis).reduce((a, q) => a + q.rest, 0) - ohne;
    return roh ? n : Math.max(0, n);
  }
  function freibriefeFrist(liste_) {
    const g = freibriefKontingente(liste_).k.filter((q) => q.rest > 0 && jetzt() < q.bis)[0];
    return g ? new Date(g.bis).toISOString() : '';
  }
  // Produkt eines Kontos: beim ersten Kontakt festgelegt (DienstDoc oder NotarztDoc) und danach nicht mehr umstellbar --
  // sonst koennte die NotarztDoc den guenstigeren Briefpreis der DienstDoc behaupten
  async function kontoProdukt(kid, wunsch) {
    const zeilen = await speicher().partition(kid);
    const z = zeilen.find((e) => e.art === 'produkt');
    if (z && PRODUKTE.includes(z.ref)) return z.ref;
    const p = PRODUKTE.includes(wunsch) ? wunsch : 'dienstdoc';
    try { await speicher().anlegen({ partitionKey: kid, rowKey: 'produkt', art: 'produkt', betrag: 0, zeit: heute(), seiten: 0, ref: p, status: 'ok', test: false }); } catch (_) {}
    return p;
  }
  // Wunsch 13.12.2026: Testerpreis -- Konten mit Testcode zahlen nach den Freibriefen fuer die ersten TESTER_BRIEFE (25)
  // bezahlten Briefe nur den Portopreis (TESTER_PREIS_CENT, 1,49 EUR), danach automatisch den Normalpreis. Nur DienstDoc.
  async function istTesterKonto(kid) {
    try {
      if ((await speicher().partition('kontocode')).some((x) => x.rowKey === kid)) return true;
      return (await speicher().partition('codekonto')).some((x) => x.ref === kid);
    } catch (_) { return false; }
  }
  async function kontoPreise(kid, produkt, liste) {
    const p0 = preise(produkt), bp = aktionBriefpreis();
    // Briefpreis-Aktion (nur DienstDoc): guenstiger als normal -> Aktionspreis, mit Normalpreis und Ende zur Anzeige
    const p = bp && produkt !== 'notarztdoc' && aktLaeuft(bp) && bp.preis < p0.brief ? Object.assign({}, p0, { brief: bp.preis, normal: p0.brief, aktion: { preis: bp.preis, bis: bp.bis } }) : p0;
    const tp = ganz(env.TESTER_PREIS_CENT, 149), max = ganz(env.TESTER_BRIEFE, 25);
    if (produkt === 'notarztdoc' || !max || tp >= p.brief || !(await istTesterKonto(kid))) return p;
    const b = liste || await buchungen(kid);
    const bezahlt = b.filter((x) => x.art === 'brief' && !x.frei && !x.test && (+x.betrag || 0) < 0).length;
    if (bezahlt >= max) return Object.assign({}, p, { testerVorbei: true });
    return Object.assign({}, p, { brief: tp, normal: p.normal || p.brief, tester: { preis: tp, max, rest: max - bezahlt } }, p.aktion ? { aktion: undefined } : {});
  }
  function briefPreis(seiten, test, produkt, p0) {
    if (test) return 0;
    const p = p0 || preise(produkt);
    return p.brief + Math.max(0, seiten - p.inklusiveSeiten) * p.seite;
  }
  const briefeNurTest = () => env.LXP_MODUS === 'test';
  function lxpAuth(test) {
    return { username: env.LXP_BENUTZER, apikey: env.LXP_APIKEY, mode: test || briefeNurTest() ? 'test' : 'live' };
  }
  async function lxpWeiter(pfad, methode, daten) {
    const antwort = await holeFetch()(ZIEL + '/v3/' + pfad, {
      method: methode, headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(daten)
    });
    const txt = await antwort.text();
    let j = null; try { j = JSON.parse(txt); } catch (_) {}
    return { status: antwort.status, txt, j, typ: antwort.headers.get('content-type') || 'application/json' };
  }
  function mitKonto(r, cors, zusatz) {
    if (r.j && typeof r.j === 'object') return json(r.status, cors, { ...r.j, konto: zusatz });
    return { status: r.status, headers: { ...cors, 'Content-Type': r.typ }, body: r.txt };
  }

  // Brief ueber das Betreiberkonto (Inhalt mit "_konto" statt "auth")
  async function kontoBrief(pfad, methode, daten, cors, log, stat, geraet) {
    if (!kontoBereit()) return json(503, cors, { status: 503, message: 'Das Guthabenkonto ist an dieser Weiterleitung nicht eingerichtet.' });
    const kid = kontoId(daten._konto);
    if (!kid) return json(400, cors, { status: 400, message: 'Kontoschlüssel ungültig.' });
    if (await kontoGesperrt(kid)) return json(403, cors, { status: 403, message: 'Dieses Konto ist gesperrt.', gesperrt: true });
    const test = daten._modus === 'test';
    const produkt = await kontoProdukt(kid, daten._produkt);
    // Wunsch 16.12.2026: echte Briefe nur vom aktiven Geraet des Kontos (Testbriefe gehen immer)
    if (pfad === 'printjobs' && methode === 'POST' && !test && !(await geraetBindung(kid, geraet)).aktiv) return json(409, cors, { status: 409, message: GERAET_ANDERS, geraetAnders: true });
    if (pfad === 'printjobs' && methode === 'POST' && !test && !(await zahlartenFuer(kid)).length) return json(403, cors, { status: 403, message: ZAHLEN_ZU_TEXT, zahlenZu: true });
    // Wunsch 28.12.2026: steht der Server auf Test, wird ein echter Brief abgelehnt statt still als Testbrief angenommen (und abgebucht)
    if (pfad === 'printjobs' && methode === 'POST' && !test && briefeNurTest()) return json(409, cors, { status: 409, message: 'Der Server steht auf Test und verschickt gerade keine echten Briefe. Es wurde nichts verschickt und nichts abgebucht. Testbriefe gehen weiterhin.', nurTest: true });
    // Wunsch 30.12.2026: Zahlungen im Testmodus, Briefdienst live -> mit Spielgeld gibt es keine echten Briefe (sonst zahlt sie der Betreiber)
    if (pfad === 'printjobs' && methode === 'POST' && !test && nurTest() && !deps.testgeldBriefe) return json(409, cors, { status: 409, message: 'Zahlungen laufen an diesem Server noch im Testmodus. Über das Guthaben gehen deshalb nur Testbriefe, echte Briefe nur über einen eigenen LetterXpress-Zugang. Es wurde nichts verschickt und nichts abgebucht.', nurTest: true });
    if (pfad === 'printjobs' && methode === 'POST') {
      const l = daten.letter;
      if (!l || typeof l.base64_file !== 'string' || !l.base64_file) return json(400, cors, { status: 400, message: 'Brief fehlt.' });
      if (l.base64_file.length > MAX_PDF_BASE64) return json(413, cors, { status: 413, message: 'Brief zu groß.' });
      const pg = await pdfSeitenGeprueft(Buffer.from(l.base64_file, 'base64'), env);
      if (pg.fehler) { log('Brief abgelehnt: PDF nicht lesbar (' + pg.fehler + ')'); return json(400, cors, { status: 400, message: 'Der Brief ist kein einwandfrei lesbares PDF und wird deshalb nicht verschickt.', pdfFehler: true }); }
      const seiten = pg.seiten;
      if (pg.roh !== pg.pdfjs) log('Seitenzahl uneinheitlich: Suchmuster ' + pg.roh + ', pdf.js ' + pg.pdfjs + ' -> ' + seiten);
      // Wunsch 13.12.2026: NotarztDoc hat einen Festpreis -- laengere Briefe (z. B. ueber eine eigene Vorlage) werden abgewiesen
      const maxN = ganz(env.NOTARZT_MAX_SEITEN, 1);
      if (produkt === 'notarztdoc' && seiten > maxN) return json(400, cors, { status: 400, message: 'Die NotarztDoc verschickt nur Briefe mit ' + (maxN === 1 ? 'einer Seite' : 'höchstens ' + maxN + ' Seiten') + '. Dieser Brief hat ' + seiten + ' Seiten.', zuLang: true });
      const pk = await kontoPreise(kid, produkt);
      let preis = briefPreis(seiten, test, produkt, pk);
      const letter = {
        base64_file: l.base64_file, base64_file_checksum: l.base64_file_checksum, filename_original: 'brief.pdf',   // immer neutral (Rechnungsnummer enthaelt Initialen und Datum)
        specification: { color: '1', mode: 'simplex', shipping: 'national' }
      };
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(l.dispatch_date || ''))) letter.dispatch_date = l.dispatch_date;
      // Preis vormerken, dann Guthaben pruefen (zwei gleichzeitige Briefe koennen so nie ueberziehen)
      const rk = 'b-' + new Date(jetzt()).toISOString().replace(/[^0-9]/g, '') + '-' + crypto.randomBytes(4).toString('hex');
      let frei = false;
      if (preis > 0 && freibriefe(await buchungen(kid)) > 0) { frei = true; preis = Math.max(0, preis - pk.brief); }
      const vormerkung = Object.assign({ partitionKey: kid, rowKey: rk, art: 'brief', betrag: -preis, zeit: new Date(jetzt()).toISOString(), seiten, ref: '', status: 'vorgemerkt', test }, frei ? { frei: true } : {});
      await speicher().anlegen(vormerkung);
      let liste0 = await buchungen(kid);
      // zwei Briefe gleichzeitig um den letzten Freibrief: der zweite zahlt normal
      if (frei && freibriefe(liste0, true) < 0) { frei = false; preis = briefPreis(seiten, test, produkt, pk); await speicher().aendern({ partitionKey: kid, rowKey: rk, betrag: -preis, frei: false }); liste0 = await buchungen(kid); }
      let stand = saldo(liste0);
      // Wunsch 03.12.2026: reicht das Guthaben nicht und ist automatisches Aufladen an -> erst aufladen, dann senden
      if (preis > 0 && stand < 0 && !test && await autoAufladen(kid, log, 'brief')) stand = saldo(await buchungen(kid));
      if (preis > 0 && stand < 0) {
        await speicher().loeschen(kid, rk);
        return json(402, cors, { status: 402, message: 'Das Guthaben reicht nicht für diesen Brief.', guthaben: stand + preis, preis, seiten });
      }
      let r;
      try { r = await lxpWeiter('printjobs', 'POST', { auth: lxpAuth(test), letter }); }
      catch (e) { await speicher().loeschen(kid, rk); log('LetterXpress nicht erreichbar'); return json(502, cors, { fehler: 'LetterXpress nicht erreichbar: ' + e.message }); }
      if (!lxpOk(r.status, r.j)) { await speicher().loeschen(kid, rk); return mitKonto(r, cors, { preis: 0, guthaben: stand + preis }); }
      const ek = lxpPreisCent(r.j);
      await speicher().aendern(Object.assign({ partitionKey: kid, rowKey: rk, status: 'ok', ref: lxpAuftragsnummer(r.j) }, ek ? { einkauf: ek } : {}));
      // Wunsch 16.12.2026 (Absicherung): berechnet LetterXpress mehr Seiten als hier gezaehlt (Einkaufspreis hoeher als
      // erwartet), wird die Differenz nachgebucht und das Konto zur Pruefung gesperrt (Freigabe durch den Betreiber).
      const sollEk = einkaufGeschaetzt(seiten), ekSeite = ganz(env.EINKAUF_SEITE_CENT, 0);
      if (!test && ek && sollEk && ekSeite && ek >= sollEk + Math.ceil(ekSeite / 2)) {
        const lxpSeiten = seiten + Math.max(1, Math.round((ek - sollEk) / ekSeite));
        const nach = Math.max(0, briefPreis(lxpSeiten, test, produkt, pk) - briefPreis(seiten, test, produkt, pk));
        await speicher().anlegen({ partitionKey: kid, rowKey: 'n-' + rk.slice(2), art: 'brief-nach', betrag: -nach, zeit: new Date(jetzt()).toISOString(), seiten: lxpSeiten - seiten, ref: lxpAuftragsnummer(r.j), status: 'ok', test: false });
        await kontoSperren(kid, 'Seitenzahl ' + seiten + ', LetterXpress ' + lxpSeiten);
        log('Seitenzahl abweichend: gezaehlt ' + seiten + ', LetterXpress ' + lxpSeiten + ' -> nachgebucht ' + nach + ' Cent, Konto gesperrt');
      }
      await briefStatMerken('konto', kid.slice(0, 12), stat, seiten, test);
      // Wunsch 13.12.2026: kein Aufladen auf Vorrat -- automatisch nur, wenn ein Brief das Guthaben unter 0 € braechte (oben)
      return mitKonto(r, cors, Object.assign({ preis, seiten, guthaben: stand }, frei ? { frei: true, freibriefe: freibriefe(await buchungen(kid)) } : {}));
    }
    const m = /^printjobs\/([0-9]+)$/.exec(pfad);
    if (m && (methode === 'PUT' || methode === 'DELETE')) {
      const liste_ = await buchungen(kid);
      const b = liste_.find((x) => x.art === 'brief' && x.ref === m[1] && x.status === 'ok');
      if (!b) {
        // Wunsch 17.12.2026: Alarm. Gehoert der Auftrag einem anderen Konto (und nicht demselben Geraet, z. B. nach einem
        // Kontowechsel) -> sofort sperren; unbekannte Nummer -> Alarm, ab dem dritten Mal in 24 Stunden gesperrt.
        const fremd = (await speicher().alle()).find((x) => x.art === 'brief' && x.ref === m[1] && /^[0-9a-f]{64}$/.test(x.partitionKey) && x.partitionKey !== kid);
        if (fremd) {
          const bind = (await speicher().partition('geraetbindung')).find((e) => e.rowKey === fremd.partitionKey);
          if (!(geraet && bind && bind.ref === geraet)) await alarm(kid, 'wollte einen fremden Auftrag ' + (methode === 'DELETE' ? 'stornieren' : 'ändern'), log, true);
        } else {
          const vorher = (await speicher().partition('alarm')).filter((x) => x.ref === kid && Date.parse(x.zeit) > jetzt() - 864e5).length;
          await alarm(kid, 'fragte eine unbekannte Auftragsnummer an', log, vorher >= 2);
        }
        return json(403, cors, { status: 403, message: 'Dieser Auftrag gehört nicht zu diesem Konto.' });
      }
      const inhalt = { auth: lxpAuth(b.test) };
      if (methode === 'PUT' && daten.letter && /^\d{4}-\d{2}-\d{2}$/.test(String(daten.letter.dispatch_date || ''))) inhalt.letter = { dispatch_date: daten.letter.dispatch_date };
      let r;
      try { r = await lxpWeiter(pfad, methode, inhalt); }
      catch (e) { log('LetterXpress nicht erreichbar'); return json(502, cors, { fehler: 'LetterXpress nicht erreichbar: ' + e.message }); }
      if (methode === 'DELETE' && lxpOk(r.status, r.j)) {
        await speicher().anlegen({ partitionKey: kid, rowKey: 's-' + m[1], art: 'storno', betrag: -b.betrag, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: m[1], status: 'ok', test: b.test });
        return mitKonto(r, cors, { gutschrift: -b.betrag, guthaben: saldo(await buchungen(kid)) });
      }
      return mitKonto(r, cors, { guthaben: saldo(liste_) });
    }
    await alarm(kid, 'unerlaubte Anfrage (' + methode + ' ' + String(pfad).slice(0, 40) + ')', log, true);   // Wunsch 17.12.2026
    return json(404, cors, { status: 404, message: 'Unbekannter Pfad' });
  }

  // ---------- Nutzung (Wunsch 29.11.2026) ----------
  // a) ohne Einwilligung, weil es ohnehin ueber die Weiterleitung laeuft: erster Kontakt und letzter aktiver Tag je
  //    Konto-Pseudonym; durchgereichte Briefe (eigene LetterXpress-Zugaenge) je Monat und Zugangscode-Pseudonym.
  // b) nur mit Einwilligung in der App: woechentliche Meldung OHNE Kennung (Partition "nutzung", wird nicht geloescht).
  const heute = () => new Date(jetzt()).toISOString();
  // Wunsch 07.12.2026 (Auswertung ueber berechtigtes Interesse, nur was ohnehin ankommt): aktive Tage je Monat,
  // App-Version, Geraetetyp (aus dem User-Agent, nur grob), Basis/Test/Pro -- je Pseudonym, ohne IP-Adresse
  function geraetAus(ua) { ua = String(ua || ''); return /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Android/i.test(ua) ? 'Android' : /Windows|Macintosh|Linux|CrOS/i.test(ua) ? 'PC' : ''; }
  async function kontaktMerken(kid, alle, info) {
    try {
      const iso = heute(); info = info || {};
      if (!alle.some((x) => x.rowKey === 'k-erst')) await speicher().anlegen({ partitionKey: kid, rowKey: 'k-erst', art: 'kontakt', betrag: 0, zeit: iso, seiten: 0, ref: '', status: 'ok', test: false });
      const z = alle.find((x) => x.rowKey === 'k-zuletzt');
      // Widerspruch (per E-Mail, vom Betreiber in der Statistik eingetragen): nur noch der letzte Kontakt, keine Auswertung
      if (z && z.widerspruch) { if (String(z.zeit).slice(0, 10) !== iso.slice(0, 10)) await speicher().aendern({ partitionKey: kid, rowKey: 'k-zuletzt', zeit: iso }); return; }
      const neuerTag = !z || String(z.zeit).slice(0, 10) !== iso.slice(0, 10);
      let tage = {}; try { tage = JSON.parse((z && z.tage) || '{}') || {}; } catch (_) {}
      if (neuerTag) tage[iso.slice(0, 7)] = (+tage[iso.slice(0, 7)] || 0) + 1;
      const felder = { zeit: iso, tage: JSON.stringify(tage) };
      const v = String(info.version || '').slice(0, 12), g = geraetAus(info.ua), st = String(info.stufe || '').slice(0, 8);
      if (v) felder.version = v; if (g) felder.geraet = g; if (st) felder.stufe = st;
      if (!z) await speicher().anlegen(Object.assign({ partitionKey: kid, rowKey: 'k-zuletzt', art: 'kontakt', betrag: 0, seiten: 0, ref: '', status: 'ok', test: false }, felder));
      else if (neuerTag || (v && z.version !== v) || (g && z.geraet !== g) || (st && z.stufe !== st)) await speicher().aendern(Object.assign({ partitionKey: kid, rowKey: 'k-zuletzt' }, felder));
    } catch (_) { /* Statistik darf den Betrieb nie stoeren */ }
  }
  async function durchleitungZaehlen(codePs, daten, status, stat) {
    try {
      if (!speicherAn() || status < 200 || status >= 300) return;
      const l = (daten && daten.letter) || {};
      let seiten = 1; try { seiten = Math.max(1, pdfSeiten(Buffer.from(String(l.base64_file || ''), 'base64'))); } catch (_) {}
      const test = !!(daten && daten.auth && daten.auth.mode === 'test');
      const rk = heute().slice(0, 7) + '-' + codePs + (test ? '-t' : '');
      const alt = (await speicher().partition('durchleitung')).find((x) => x.rowKey === rk);
      if (alt) await speicher().aendern({ partitionKey: 'durchleitung', rowKey: rk, betrag: (+alt.betrag || 0) + 1, seiten: (+alt.seiten || 0) + seiten, zeit: heute() });
      else await speicher().anlegen({ partitionKey: 'durchleitung', rowKey: rk, art: 'durchleitung', betrag: 1, seiten, zeit: heute(), ref: '', status: 'ok', test });
      await briefStatMerken('durchleitung', codePs, stat, seiten, test);
    } catch (_) {}
  }
  // Statistik je Brief (Wunsch 29.11.2026): Art, Falltag (nur Datum), Dienst (Beginn, Dauer, Art), Uhrzeit des Versands.
  // Keine Patientendaten, keine Namen; Pseudonym = Kuerzel des Zugangscodes bzw. Anfang des Konto-Hashes. Wird nicht geloescht (Wunsch 29.11.2026).
  const STAT_ARTEN = ['ls', 'pt', 'gkv', 'andere'];
  function statPruefen(x) {
    if (!x || typeof x !== 'object') return null;
    const von = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(x.dienstVon || '')) ? String(x.dienstVon) : '';
    const std = +x.dienstStd;
    return {
      app: x.app === 'alpha' ? 'alpha' : x.app === 'launch' ? 'launch' : '',
      art: STAT_ARTEN.includes(x.art) ? x.art : 'andere',
      falltag: /^\d{4}-\d{2}-\d{2}$/.test(String(x.falltag || '')) ? String(x.falltag) : '',
      dienstVon: von, dienstStd: von && Number.isFinite(std) && std > 0 && std <= 48 ? Math.round(std * 4) / 4 : 0,
      dienstArt: von ? String(x.dienstArt || '').replace(/[^A-Za-zÄÖÜäöüß0-9 ().\/-]/g, '').slice(0, 30) : ''
    };
  }
  function stundeBerlin() {
    try { return +new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(new Date(jetzt())); }
    catch (_) { return new Date(jetzt()).getUTCHours(); }
  }
  async function briefStatMerken(quelle, ps, stat, seiten, test) {
    try {
      if (!speicherAn() || !stat || !/^[0-9a-f]{8,12}$/.test(String(ps || ''))) return;
      const rk = heute().slice(0, 10) + '-' + ps + '-' + crypto.randomBytes(3).toString('hex') + (test ? '-t' : '');
      await speicher().anlegen({ partitionKey: 'briefstat', rowKey: rk, art: 'briefstat', betrag: 1, seiten: seiten || 1, zeit: heute(), ref: '', status: 'ok', test: !!test,
        inhalt: JSON.stringify(Object.assign({}, stat, { quelle, stunde: stundeBerlin() })) });
    } catch (_) {}
  }
  // Installationsbestaetigung (Wunsch 29.11.2026): Die Pflicht-Pruefung des Freischaltcodes beim ersten Start (und alle
  // 3 Tage) wird je Code-Pseudonym vermerkt: erste Pruefung = Installation, letzte Pruefung, Tage mit Pruefung, App, Version.
  async function installMerken(ps, d) {
    try {
      if (!speicherAn() || !/^[0-9a-f]{8}$/.test(String(ps || ''))) return;
      const app = d && d._app === 'alpha' ? 'alpha' : d && d._app === 'launch' ? 'launch' : '';
      const version = /^v\d{1,5}$/.test(String((d && d._version) || '')) ? String(d._version) : '';
      const iso = heute(), alt = (await speicher().partition('installation')).find((x) => x.rowKey === ps);
      if (!alt) { await speicher().anlegen({ partitionKey: 'installation', rowKey: ps, art: 'installation', betrag: 1, zeit: iso, seiten: 0, ref: '', status: 'ok', test: false, inhalt: JSON.stringify({ erst: iso, zuletzt: iso, app, version }) }); return; }
      let x = {}; try { x = JSON.parse(alt.inhalt || '{}'); } catch (_) {}
      const neuerTag = String(x.zuletzt || '').slice(0, 10) !== iso.slice(0, 10);
      if (neuerTag || (version && version !== x.version)) {
        await speicher().aendern({ partitionKey: 'installation', rowKey: ps, betrag: (+alt.betrag || 0) + (neuerTag ? 1 : 0), inhalt: JSON.stringify({ erst: x.erst || alt.zeit, zuletzt: iso, app: app || x.app || '', version: version || x.version || '' }) });
      }
    } catch (_) {}
  }
  // Wunsch 01.12.2026: Server-Stand fuer die Betreiber-Statistik -- Node/OpenSSL und ob die Verbindung zu LetterXpress
  // mit Postquanten-Hybrid (X25519MLKEM768) laeuft. Node meldet bei Hybrid keine Kurve (leer), bei klassischem X25519 deren Namen.
  function tlsVersuch(host, opt) {
    return new Promise((res) => {
      let s;
      try {
        s = require('tls').connect(Object.assign({ host, port: 443, servername: host, timeout: 8000 }, opt), () => {
          const i = s.getEphemeralKeyInfo() || {}; const r = { ok: true, protokoll: s.getProtocol() || '', kurve: i.name || '' }; s.end(); res(r);
        });
      } catch (e) { res({ ok: false, fehler: e.message }); return; }
      s.on('error', (e) => res({ ok: false, fehler: e.code || e.message }));
      s.on('timeout', () => { s.destroy(); res({ ok: false, fehler: 'Zeitüberschreitung' }); });
    });
  }
  // Wunsch 19.12.2026: Dependabot-Warnungen und Update-Vorschlaege beider Repos fuer die Statistik (Reiter Wartung).
  // Braucht ein schreibgeschuetztes GitHub-Token (GITHUB_TOKEN, im Key Vault): Dependabot alerts + Pull requests lesen.
  let depCache = null;
  async function dependabotInfo(log) {
    const token = env.GITHUB_TOKEN; if (!token) return { eingerichtet: false };
    if (depCache && jetzt() - depCache.t < 3600e3) return depCache.d;
    const gh = async (pfad) => { const r = await holeFetch()('https://api.github.com' + pfad, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'dienstdoc-weiterleitung', 'X-GitHub-Api-Version': '2022-11-28' } });
      if (!r.ok) throw Object.assign(new Error('GitHub ' + r.status), { status: r.status }); return r.json(); };
    const repos = String(env.GITHUB_REPOS || 'seblussi/rechnung-app seblussi/rechnung-mobil').split(/[\s,]+/).filter((x) => /^[\w.-]+\/[\w.-]+$/.test(x));
    const d = { eingerichtet: true, stand: new Date().toISOString(), repos: [] };
    for (const repo of repos) {
      const e = { repo, warnungen: [], vorschlaege: [] };
      try {
        e.warnungen = (await gh('/repos/' + repo + '/dependabot/alerts?state=open&per_page=50')).map((a) => ({
          paket: String((((a.dependency || {}).package) || {}).name || '').slice(0, 80), schwere: String(((a.security_advisory || {}).severity) || '').slice(0, 12),
          id: String(((a.security_advisory || {}).ghsa_id) || '').slice(0, 40), titel: String(((a.security_advisory || {}).summary) || '').slice(0, 160),
          behoben: String((((a.security_vulnerability || {}).first_patched_version) || {}).identifier || '').slice(0, 30), url: String(a.html_url || '').slice(0, 200) }));
      } catch (x) { e.fehlerWarnungen = x.status === 403 || x.status === 404 ? 'kein Zugriff (Token-Recht „Dependabot alerts: Lesen“ und Dependabot-Warnungen im Repo eingeschaltet?)' : x.message; }
      try {
        e.vorschlaege = (await gh('/repos/' + repo + '/pulls?state=open&per_page=50')).filter((x) => /dependabot/i.test(((x.user || {}).login) || ''))
          .map((x) => ({ titel: String(x.title || '').replace(/^build\(deps(-dev)?\):\s*/i, '').slice(0, 160), url: String(x.html_url || '').slice(0, 200), seit: x.created_at }));
      } catch (x) { e.fehlerVorschlaege = x.status === 403 || x.status === 404 ? 'kein Zugriff (Token-Recht „Pull requests: Lesen“?)' : x.message; }
      d.repos.push(e);
    }
    if (log) log('Dependabot: ' + d.repos.map((r) => r.repo + ' ' + r.warnungen.length + '/' + r.vorschlaege.length).join(', '));
    depCache = { t: jetzt(), d }; return d;
  }
  // Wunsch 20.12.2026: SheetJS veroeffentlicht nur noch auf cdn.sheetjs.com -- neueste Version dort abfragen (12 h gemerkt)
  let sheetjsCache = { t: 0, v: '' };
  async function sheetjsNeueste() {
    if (sheetjsCache.v && jetzt() - sheetjsCache.t < 12 * 3600000) return sheetjsCache.v;
    try {
      const st = new AbortController(), t = setTimeout(() => st.abort(), 5000);
      const r = await holeFetch()('https://cdn.sheetjs.com/xlsx-latest/package/package.json', { signal: st.signal }); clearTimeout(t);
      const v = r.ok ? String(((await r.json()) || {}).version || '') : '';
      if (/^\d+\.\d+\.\d+$/.test(v)) sheetjsCache = { t: jetzt(), v };
    } catch (_) {}
    return sheetjsCache.v;
  }
  async function serverInfo() {
    const info = { node: process.version, openssl: (process.versions && process.versions.openssl) || '', sheetjs: await sheetjsNeueste() };
    try {
      const std = await tlsVersuch('api.letterxpress.de', {});
      const hyb = await tlsVersuch('api.letterxpress.de', { ecdhCurve: 'X25519MLKEM768', minVersion: 'TLSv1.3' });
      info.letterxpress = { ok: std.ok, protokoll: std.protokoll || '', schluessel: std.ok ? (std.kurve || (hyb.ok ? 'X25519MLKEM768' : 'unbekannt')) : '', hybridMoeglich: !!hyb.ok, fehler: std.ok ? '' : std.fehler };
    } catch (e) { info.letterxpress = { ok: false, fehler: e.message }; }
    return info;
  }
  const NUTZUNG_GERAETE = ['android', 'ios', 'desktop', 'andere'];
  function nutzungPruefen(d) {
    const monat = (x) => (/^\d{4}-\d{2}$/.test(String(x || '')) ? String(x) : '');
    const zahl = (x, max) => { const n = Math.floor(+x); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };
    return {
      app: d.app === 'alpha' ? 'alpha' : 'launch', version: /^v\d{1,5}$/.test(String(d.version || '')) ? String(d.version) : '',
      installiert: monat(d.installiert), geraet: NUTZUNG_GERAETE.includes(d.geraet) ? d.geraet : 'andere',
      abo: !!d.abo, aboSeit: monat(d.aboSeit), konto: !!d.konto, briefe: zahl(d.briefe, 1000000), faelle: zahl(d.faelle, 1000000)
    };
  }

  // Geteilte Wegepauschalen (Wunsch 27.12.2026): nur mit Einwilligung in der App, gespeichert ohne Kennung, Code oder Uhrzeit; nur feste Felder
  const WEGE_TAGE = 730, WEGE_HOECHSTENS = 3000;
  function wegePruefen(d) {
    const zahl = (x, max) => { const n = Math.round(+x * 100) / 100; return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0; }, nr = (x) => (/^[0-9A-Za-z+]{1,40}$/.test(String(x || '')) ? String(x).toUpperCase() : ''), std = (x, v) => { const n = Math.floor(+x); return n >= 0 && n <= 24 ? n : v; };
    return (Array.isArray(d) ? d : []).slice(0, 5).filter((x) => x && typeof x === 'object').map((x) => ({
      kv: /^[a-z]{2,8}$/.test(String(x.kv || '')) ? x.kv : '', stand: /^[A-Za-zÄÖÜäöüß0-9 .,/()-]{1,90}$/.test(String(x.stand || '')) ? String(x.stand) : '',
      nacht: Array.isArray(x.nacht) ? [std(x.nacht[0], 19), std(x.nacht[1], 7)] : [19, 7], we: !!x.we, mess: x.mess === 'strecke' ? 'strecke' : 'luft', abw: !!x.abw,
      zonen: (Array.isArray(x.zonen) ? x.zonen : []).slice(0, 20).filter((z) => z && typeof z === 'object').map((z) => ({ b: zahl(z.b, 500) || null, t: nr(z.t), n: nr(z.n), et: zahl(z.et, 1000), en: zahl(z.en, 1000), a: Math.max(1, Math.floor(zahl(z.a, 20))), km: !!z.km, v: !!z.v })).filter((z) => z.t || z.n)
    })).filter((x) => x.zonen.length);
  }
  const wegeListe = (zeilen) => zeilen.map((e) => { let x = {}; try { x = JSON.parse(e.inhalt || '{}') || {}; } catch (_) {} return Object.assign(x, { zeit: e.zeit }); }).filter((x) => Array.isArray(x.zonen)).sort((a, b) => String(b.zeit).localeCompare(String(a.zeit)));

  // ---------- /v3/... ----------
  async function lxp(request, context) {
    const log = logVon(context);
    const pfad = String((request.params && request.params.pfad) || '');
    if (request.method !== 'OPTIONS') {
      const herkunft = request.headers.get('origin') || '';
      if (herkunftListe().includes(herkunft) && !/^[a-z_]+(\/[0-9]+)?$/.test(pfad)) return { status: 404, headers: corsKopf(herkunft), body: 'Unbekannter Pfad' };
      if (herkunftListe().includes(herkunft) && pfad === '_version') {
        return json(200, corsKopf(herkunft), { weiterleitung: VERSION, code: CODE_STAND, methoden: METHODEN, zugangscode: codes().length > 0, konto: kontoBereit() });
      }
    }
    const e = await eingang(request, context, '_zugang', await codesAlle());
    if (e.antwort) return e.antwort;
    const { cors, codePseudonym } = e;
    let { daten, text } = e;
    if (pfad === '_code') { await installMerken(codePseudonym, daten); return json(200, cors, { ok: true }); }
    let methode = 'POST', stat = null;
    if (daten && typeof daten === 'object') {
      // Statistik-Angaben der App: nie an LetterXpress weitergeben
      // Dateiname immer neutral (Wunsch 30.11.2026), auch bei eigenen LetterXpress-Zugaengen
      if (daten.letter && typeof daten.letter === 'object' && 'filename_original' in daten.letter) { daten.letter.filename_original = 'brief.pdf'; text = JSON.stringify(daten); }
      if ('_stat' in daten) { stat = statPruefen(daten._stat); delete daten._stat; text = JSON.stringify(daten); }
      if (daten._methode) { methode = String(daten._methode).toUpperCase(); delete daten._methode; text = JSON.stringify(daten); }
      if (!METHODEN.includes(methode)) return json(400, cors, { status: 400, message: 'Methode nicht erlaubt' });
      if (methode !== 'POST' && !/\/[0-9]+$/.test(pfad)) return json(400, cors, { status: 400, message: 'Auftragsnummer fehlt' });
      if ('_konto' in daten) {
        try { return await kontoBrief(pfad, methode, daten, cors, log, stat, e.geraet); }
        catch (err) { log('Konto: Fehler beim Speicher'); return json(500, cors, { status: 500, message: 'Konto vorübergehend nicht erreichbar. Es wurde nichts verschickt oder abgebucht.' }); }
      }
      const erlaubt = liste(env.ERLAUBTE_LXP_NUTZER).map((s) => s.toLowerCase());
      if (erlaubt.length) {
        const nutzer = String((daten.auth && daten.auth.username) || '').trim().toLowerCase();
        if (!erlaubt.includes(nutzer)) return json(403, cors, { status: 403, message: 'Dieser LetterXpress-Benutzer ist für die Weiterleitung nicht freigegeben.' });
      }
      // Wunsch 04.12.2026: eigenes LetterXpress-Guthaben (Alpha ohne Guthabenkonto). LetterXpress will dafuer GET mit
      // Inhalt, das kann der Browser nicht -- die Weiterleitung fragt mit den Zugangsdaten DES NUTZERS, nie mit den eigenen.
      if (pfad === 'balance') {
        const a = daten.auth || {};
        if (!a.username || !a.apikey) return json(400, cors, { status: 400, message: 'LetterXpress-Zugangsdaten fehlen.' });
        if (!deps.lxpGuthaben) return json(404, cors, { status: 404, message: 'Guthabenabfrage nicht verfügbar.' });
        try {
          const g = await deps.lxpGuthaben({ auth: { username: String(a.username), apikey: String(a.apikey), mode: 'live' } });
          const wert = g && (g.balance != null ? g.balance : g.guthaben);
          if (wert == null || isNaN(Number(wert))) return json(401, cors, { status: 401, message: 'LetterXpress hat kein Guthaben gemeldet (Zugangsdaten?).' });
          return json(200, cors, { guthaben: Number(wert), waehrung: (g && g.currency) || 'EUR' });
        } catch (err) { log('LetterXpress-Guthaben nicht abrufbar'); return json(502, cors, { status: 502, message: 'LetterXpress nicht erreichbar.' }); }
      }
    }
    try {
      const antwort = await holeFetch()(ZIEL + '/v3/' + pfad, {
        method: methode, headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: text
      });
      const koerper = await antwort.text();
      if (methode === 'POST' && pfad === 'printjobs') await durchleitungZaehlen(codePseudonym, daten, antwort.status, stat);
      return { status: antwort.status, headers: { ...cors, 'Content-Type': antwort.headers.get('content-type') || 'application/json' }, body: koerper };
    } catch (err) {
      log('LetterXpress nicht erreichbar'); // bewusst ohne Inhalte
      return json(502, cors, { fehler: 'LetterXpress nicht erreichbar: ' + err.message });
    }
  }

  // ---------- /konto/<aktion> ----------
  async function konto(request, context) {
    const log = logVon(context);
    const aktion = String((request.params && request.params.aktion) || '');
    if (aktion === 'nachricht-ruf') return nachrichtRuf(request, context);
    if (aktion === 'loeschen-web') return loeschenWeb(request, context);   // Konto löschen ohne App (dienstdoc.de), mit eigenen Grenzen
    if (aktion === 'registrieren') return registrieren(request, context);   // ohne Zugang, mit eigenen Grenzen
    const statistik = aktion === 'statistik' || aktion === 'sperren' || aktion === 'notiz' || aktion === 'guthaben' || aktion === 'stufe' || aktion === 'widerspruch' || aktion === 'push' || aktion === 'schalter' || aktion === 'codes' || aktion === 'code-notiz' || aktion === 'codes-neu' || aktion === 'skriptlog' || aktion === 'code-entziehen' || aktion === 'charge-aendern' || aktion === 'aktion-neu' || aktion === 'aktion-loeschen' || aktion === 'erstatten' || aktion === 'karten-beleg' || aktion === 'kontrolle' || aktion === 'einspielen' || aktion === 'bibliothek' || aktion === 'umfrage' || aktion === 'umfrage-schluessel' || aktion === 'tester-loeschen' || aktion === 'kontakte' || aktion === 'notfall-mail' || aktion === 'nachrichten' || aktion === 'ruecksicherung' || aktion === 'ablage' || aktion === 'loeschwunsch';
    const e = await eingang(request, context, statistik ? 'schluessel' : '_zugang', statistik ? geheimListe(env.STATISTIK_SCHLUESSEL) : await codesAlle(), { entzogenOk: aktion === 'stand' || aktion === 'tester' || aktion === 'nachricht' });
    if (e.antwort) return e.antwort;
    const { cors, daten } = e;
    if (!kontoBereit()) return json(503, cors, { status: 503, message: 'Das Guthabenkonto ist an dieser Weiterleitung nicht eingerichtet.' });
    if (e.aushang && !statistik && daten && daten.token) { const k0 = kontoId(daten.token); if (k0) await kontoCodeMerken(k0, e.codePseudonym); }
    try {
      // Wunsch 20.12.2026: jede verändernde Betreiber-Aktion steht im Sicherheitsprotokoll und loest einen Push aus --
      // wer den Statistik-Schluessel stiehlt, faellt sofort auf (dann Schluessel per Skript erneuern)
      if (aktion === 'sperren') { const r = await betreiberSperren(daten || {}); if (r.ok) await betreiberMelden('Konto ' + (r.kennung || '') + (daten && daten.aufheben ? ' entsperrt' : ' gesperrt'), log); return json(200, cors, r); }
      if (aktion === 'notiz') return json(200, cors, await betreiberNotiz(daten || {}));
      if (aktion === 'umfrage') return json(200, cors, await betreiberUmfrage());
      if (aktion === 'umfrage-schluessel') return json(200, cors, await betreiberUmfrageSchluessel(log));
      if (aktion === 'tester-loeschen') return json(200, cors, await betreiberTesterLoeschen(daten || {}));
      if (aktion === 'kontakte') return json(200, cors, daten && daten.schritt === 'umziehen' ? await kontakteUmziehen(daten, log) : daten && daten.schritt === 'serverstand' ? await serverstand(log) : await betreiberKontakte());
      if (aktion === 'ablage') return json(200, cors, await ablage(daten || {}, log));
      if (aktion === 'loeschwunsch') return json(200, cors, await betreiberLoeschwunsch(daten || {}, log));
      if (aktion === 'ruecksicherung') return json(200, cors, await ruecksicherung(daten || {}, log));
      if (aktion === 'nachrichten') return json(200, cors, await betreiberNachrichten(daten || {}, log));
      if (aktion === 'notfall-mail') return json(200, cors, await betreiberNotfallMail(daten || {}, log));
      if (aktion === 'codes') return json(200, cors, await betreiberCodes());
      if (aktion === 'codes-neu') return json(200, cors, await betreiberCodesNeu(daten || {}, log));
      if (aktion === 'skriptlog') return json(200, cors, await betreiberSkriptlog(daten || {}));
      if (aktion === 'code-entziehen') return json(200, cors, await betreiberCodeEntziehen(daten || {}, log));
      if (aktion === 'charge-aendern') return json(200, cors, await betreiberChargeAendern(daten || {}, log));
      if (aktion === 'aktion-neu') return json(200, cors, await betreiberAktionNeu(daten || {}, log));
      if (aktion === 'einspielen') return json(200, cors, await betreiberEinspielen(daten || {}, log));
      if (aktion === 'bibliothek') return json(200, cors, await betreiberBibliothek(daten || {}, log));
      if (aktion === 'karten-beleg') return json(200, cors, await betreiberKartenBeleg(log));
      if (aktion === 'kontrolle') return json(200, cors, Object.assign({ zugang: 'z1' }, await betreiberKontrolle(daten || {}, log)));   // zugang: Die Konsole darf sich ab jetzt mit der Pruefsumme anmelden
      if (aktion === 'erstatten') return json(200, cors, await betreiberErstatten(daten || {}, log));
      if (aktion === 'aktion-loeschen') return json(200, cors, await betreiberAktionLoeschen(daten || {}, log));
      if (aktion === 'code-notiz') return json(200, cors, await betreiberCodeNotiz(daten || {}));
      if (aktion === 'guthaben') return json(200, cors, await betreiberGuthaben(daten || {}));
      if (aktion === 'stufe') { const r = await betreiberStufe(daten || {}); if (r.ok) await betreiberMelden('Konto ' + r.kennung + ' auf ' + ((daten && daten.stufe) || 'automatisch') + ' gestellt', log); return json(200, cors, r); }
      if (aktion === 'widerspruch') return json(200, cors, await betreiberWiderspruch(daten || {}));
      if (aktion === 'push') return json(200, cors, await betreiberPush(daten || {}, log));
      if (aktion === 'schalter') return json(200, cors, await betreiberSchalter(daten || {}, log));
      if (aktion === 'schalter-lesen') return json(200, cors, { schalter: await globaleSchalter() });   // ohne Konto: jede App holt das beim Start
      if (aktion === 'geo') {   // Wunsch 18.12.2026: ohne Kontoschluessel, ohne Protokoll; hoechstens 120 Anfragen je Minute und Geraet
        const sl = (e.geraet || e.codePseudonym || 'x') + '|' + Math.floor(jetzt() / 60000);
        const n = (geoTakt.get(sl) || 0) + 1; geoTakt.set(sl, n); if (geoTakt.size > 5000) geoTakt.clear();
        if (n > 120) return json(429, cors, { status: 429, message: 'Zu viele Adresssuchen – bitte kurz warten.' });
        if (daten && daten.dienst === 'osm') { const g = await geoOsm(daten.url); return json(g.status, cors, g.body); }   // ohne Azure Maps, ohne Zaehler, ohne Protokoll
        try {
          const beleg = daten && daten.beleg === true ? {} : null;   // nur fuer „Alles prüfen“ (22.12.2026)
          const g = await geoAnfrage(daten && daten.url, beleg);
          if (g.tx) { const kz = kontoId(daten && daten.token); geoZaehlen(kz || (e.geraet ? 'g:' + e.geraet : 'c:' + (e.codePseudonym || '?')), g.tx, daten && daten.zweck); await geoZFlush(false, log); }
          return json(g.status, cors, beleg && g.status === 200 ? { antwort: g.body, beleg, ipTage: ZUGRIFF_TAGE } : g.body);
        }
        catch (x) { log('Geo: Azure Maps ' + ((x && x.status) || 'Fehler')); return json(502, cors, { status: 502, message: 'Azure Maps antwortet nicht (' + ((x && x.status) || 'Netz') + ').' }); }
      }
      if (statistik) return json(200, cors, Object.assign(await statistikBerechnen(log), { server: await serverInfo(), alarme: await alarmeListe(), dependabot: await dependabotInfo(log).catch((x) => ({ eingerichtet: true, fehler: x.message })), schalter: await globaleSchalter() }));
      if (aktion === 'nutzung') {   // nur mit Einwilligung in der App, ohne Kennung
        const n = nutzungPruefen((daten && daten.nutzung) || {});
        await speicher().anlegen({ partitionKey: 'nutzung', rowKey: heute().slice(0, 10) + '-' + crypto.randomBytes(6).toString('hex'), art: 'nutzung', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false, inhalt: JSON.stringify(n) });
        return json(200, cors, { ok: true });
      }
      if (aktion === 'wege') {
        const l = wegePruefen(daten && daten.wege), version = /^v\d{1,5}$/.test(String((daten && daten.version) || '')) ? String(daten.version) : '';
        if (!l.length) return json(400, cors, { status: 400, message: 'Keine gültigen Angaben.' });
        if ((await speicher().partition('wege')).length + l.length <= WEGE_HOECHSTENS) for (const x of l) await speicher().anlegen({ partitionKey: 'wege', rowKey: heute().slice(0, 10) + '-' + crypto.randomBytes(6).toString('hex'), art: 'wege', betrag: 0, zeit: heute().slice(0, 10), seiten: 0, ref: '', status: 'ok', test: false, inhalt: JSON.stringify(Object.assign(x, { version })) });
        return json(200, cors, { ok: true });
      }
      if (aktion === 'tester') {   // Wunsch 22.12.2026: Name, E-Mail und genauere Nutzungsdaten -- nur mit ausdruecklicher Einwilligung
        const t = (daten && daten.tester) || {};
        if (t.an && (await codesEntzogen()).has(e.codePseudonym)) return json(403, cors, { status: 403, message: CODE_ENTZOGEN_TEXT, entzogen: true });
        return json(200, cors, await testerMerken(e.codePseudonym, t, kontoId(daten && daten.token), log));
      }
      const kid = kontoId(daten && daten.token);
      if (!kid) return json(400, cors, { status: 400, message: 'Kontoschlüssel ungültig.' });
      const alpha = istAlpha(request);
      if (aktion === 'geraet-uebernehmen') {
        if (!e.geraet) return json(400, cors, { status: 400, message: 'Gerätekennung fehlt – bitte die App aktualisieren.' });
        const neu = await geraetUebernehmen(kid, e.geraet);
        log('Konto ' + kid.slice(0, 12) + ': Gerät ' + (neu ? 'übernommen' : 'war schon aktiv'));
        return json(200, cors, { ok: true, gewechselt: neu });
      }
      if (aktion === 'meine-daten') {
        const schritt = daten && daten.schritt;
        if (schritt === 'widerspruch') { const r = await betreiberWiderspruch({ kennung: kid.slice(0, 12), an: daten.an !== false }); if (r.ok) log('Konto ' + kid.slice(0, 12) + ': Auswertung ' + (r.widerspruch ? 'widersprochen' : 'wieder erlaubt')); return json(200, cors, r); }
        if (schritt === 'loeschen') return json(200, cors, await meinKontoLoeschen(kid, e.codePseudonym, log));
        return json(200, cors, await meineDaten(kid, e.codePseudonym));
      }
      if (aktion === 'nachricht') return json(200, cors, await nachricht(kid, e.codePseudonym, (daten && daten.nachricht) || {}, log));
      if (aktion === 'kontakt') return json(200, cors, await kontakt(kid, (daten && daten.kontakt) || {}, log, !alpha));
      const offen = await zahlartenFuer(kid), selbst = offen.length < zahlarten().length;
      if (selbst && ['aufladen', 'auto-einrichten', 'abo-start'].includes(aktion) && !offen.includes(daten.zahlart === 'paypal' ? 'paypal' : 'stripe')) return json(403, cors, { status: 403, message: ZAHLEN_ZU_TEXT, zahlenZu: true });
      if (aktion === 'stand') {
        try { await proAktionBestand(kid, log); } catch (e) { log('Pro-Aktion: ' + ((e && e.message) || e)); }
        const gb = await geraetBindung(kid, e.geraet);
        const proRoh = await proStand(kid), proJetzt = gb.aktiv ? proRoh : Object.assign({}, proRoh, { stufe: 'basis', anderesGeraet: true });
        const produkt = await kontoProdukt(kid, daten && daten._produkt);
        await kontaktMerken(kid, await speicher().partition(kid), { version: daten && daten.app, ua: (request.headers && request.headers.get('user-agent')) || '', stufe: proRoh.stufe });
        const b = await buchungen(kid);
        return json(200, cors, {
          guthaben: saldo(b), buchungen: b.slice(0, 300).map(({ ref, ...x }) => ({ ...x, auftrag: ref && x.art !== 'aufladung' ? ref : '' })),
          preise: await kontoPreise(kid, produkt, b), produkt, betraege: betraege(), firma: firma(), testmodus: testmodus() && !selbst, zahlarten: offen, zahlenZu: selbst && !offen.length ? ZAHLEN_ZU_TEXT : '', stripeArten: stripeAn() ? stripeArten() : [],
          sepaLimit: sepaLimit(alpha), sepaFrei: (await sepaGesperrt(kid)) ? 0 : Math.max(0, sepaLimit(alpha) - (await sepaSummen(kid)).konto), paypalAb: paypalAb(),
          gesperrt: await kontoGesperrt(kid), erstattungAb: sperreFrist(await sperreZeile(kid)), kennung: kid.slice(0, 12), auto: autoFuerApp(await autoLesen(kid)), autoMin: autoMin(),
          freibriefe: freibriefe(b), freiBis: freibriefeFrist(b), aboFrei: (() => { const q = freibriefKontingente(b).k.filter((x) => x.art === 'abo-frei' && jetzt() < x.bis && x.rest > 0); return q.length ? { rest: q.reduce((n, x) => n + x.rest, 0), bis: new Date(q[0].bis).toISOString() } : null; })(), abo: aboPreise(), bonus: Object.assign(bonus(produkt), { erhalten: b.some((x) => x.art === 'bonus'), entfallen: b.some((x) => x.art === 'bonus-entfallen') },
            b.some((x) => x.art === 'bonus') ? { bis: new Date(freibriefeBis(b.find((x) => x.art === 'bonus'))).toISOString() } : {}),
          pro: proJetzt, aktionen: await aktionenFuerApp(kid, b, produkt),
          geraet: { aktiv: gb.aktiv, seit: gb.seit || '' }, onedrive: onedriveFrei(kid), kontakt: await kontaktStand(kid)
        });
      }
      // Rabattaktionen: Aktionscode einloesen (je Code einmal je Konto; Freibriefe zaehlen ab der ersten Aufladung)
      if (aktion === 'aktionscode') {
        if (await kontoGesperrt(kid)) return json(403, cors, { status: 403, message: 'Dieses Konto ist gesperrt.', gesperrt: true });
        const code = String(daten.code || '').trim().toUpperCase();
        const c = (await aktionCodesAlle()).find((x) => x.code === code && jetzt() <= x.b);
        if (!c) return json(404, cors, { status: 404, message: 'Diesen Aktionscode gibt es nicht (mehr).' });
        if (c.max && c.einl >= c.max) return json(410, cors, { status: 410, message: 'Dieser Aktionscode ist schon vergriffen.' });
        const roh = await speicher().partition(kid);
        if (roh.some((e) => e.rowKey === 'k-c-' + code)) return json(409, cors, { status: 409, message: 'Diesen Aktionscode hast du schon eingelöst.' });
        const geladen = roh.some((e) => e.art === 'aufladung');
        if (c.tabelle) { await speicher().aendern({ partitionKey: 'aktion', rowKey: code, einl: c.einl + 1 }); aktionCache.t = 0; }
        if (c.proMonate > 0) await proGratisGeben(kid, c.proMonate);
        await speicher().anlegen({ partitionKey: kid, rowKey: 'k-c-' + code, art: 'aktion-frei', betrag: 0, briefe: c.briefe, grund: 'Aktionscode ' + code, wartet: !geladen, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false });
        const b2 = await buchungen(kid);
        return json(200, cors, { ok: true, briefe: c.briefe, proMonate: c.proMonate || 0, wartet: !geladen, freibriefe: freibriefe(b2), pro: await proStand(kid) });
      }
      // Kolleg*innen werben: Werbecode eines anderen Kontos eintragen (nur vor der ersten Aufladung, einmal)
      if (aktion === 'werben') {
        if (!(werbenBriefe() > 0)) return json(404, cors, { status: 404, message: 'Die Empfehlungsaktion läuft gerade nicht.' });
        const code = String(daten.code || '').trim().toUpperCase();
        const w = (await speicher().partition('werbecode')).find((e) => e.rowKey === code);
        if (!w || !/^[0-9a-f]{64}$/.test(String(w.ref || ''))) return json(404, cors, { status: 404, message: 'Diesen Empfehlungscode gibt es nicht.' });
        if (w.ref === kid) return json(400, cors, { status: 400, message: 'Das ist dein eigener Empfehlungscode.' });
        const roh = await speicher().partition(kid);
        if (roh.some((e) => e.art === 'geworben')) return json(409, cors, { status: 409, message: 'Für dieses Konto ist schon ein Empfehlungscode eingetragen.' });
        if (roh.some((e) => e.art === 'aufladung')) return json(409, cors, { status: 409, message: 'Ein Empfehlungscode lässt sich nur vor der ersten Aufladung eintragen.' });
        await speicher().anlegen({ partitionKey: kid, rowKey: 'geworben', art: 'geworben', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: w.ref, status: 'ok', test: false });
        return json(200, cors, { ok: true, briefe: werbenBriefe() });
      }
      // Wunsch 07.12.2026: Pro 30 Tage testen -- einmal je Konto, ohne Zahlungsdaten, endet von selbst
      if (aktion === 'pro-test') {
        const z = await proLesen(kid);
        if (await kontoGesperrt(kid)) return json(403, cors, { status: 403, message: 'Dieses Konto ist gesperrt.' });
        if (z.testStart) return json(409, cors, Object.assign({ status: 409, message: 'Der kostenlose Test wurde für dieses Konto schon genutzt.' }, { pro: await proStand(kid) }));
        await proSchreiben(kid, Object.assign({ testStart: new Date(jetzt()).toISOString() }, basisAuf(z)));
        return json(200, cors, { ok: true, pro: await proStand(kid) });
      }
      if (aktion === 'abo-start' && daten.zahlart === 'paypal') {
        // Wunsch 11.12.2026: Abo auch mit PayPal -- wie beim automatischen Aufladen: einmal bei PayPal zustimmen (Tresor),
        // danach bucht der Server zu jeder Laufzeit selbst ab (taeglicher Lauf, aboPaypalVerlaengern)
        if (!paypalAn()) return json(400, cors, { status: 400, message: 'PayPal ist hier nicht eingerichtet.' });
        if (await kontoGesperrt(kid)) return json(403, cors, { status: 403, message: 'Dieses Konto ist gesperrt.', gesperrt: true });
        const takt = String(daten.takt || '');
        if (!ABO_TAKTE[takt]) return json(400, cors, { status: 400, message: 'Laufzeit nicht erlaubt.' });
        const zurueck = String(daten.zurueck || '').split('#')[0];
        if (!rueckErlaubt(zurueck)) return json(400, cors, { status: 400, message: 'Rücksprungadresse nicht erlaubt.' });
        const z = await proLesen(kid);
        if (aboAktiv(z)) return json(409, cors, { status: 409, message: 'Für dieses Konto läuft schon ein Abo.', pro: await proStand(kid) });
        const basis = zurueck.split('?')[0], t = ABO_TAKTE[takt];
        const st = await paypalAnfrage('/v3/vault/setup-tokens', 'POST', { payment_source: { paypal: {
          description: 'Pro-Abo (' + t.name + ', ' + (aboPreise()[takt] / 100).toFixed(2).replace('.', ',') + ' €) – verlängert sich automatisch, kündbar zum Ende der Laufzeit in der App',
          usage_type: 'MERCHANT', customer_type: 'CONSUMER', permit_multiple_payment_tokens: false, usage_pattern: 'SUBSCRIPTION_PREPAID',
          experience_context: { return_url: basis + '?konto=paypal-abo', cancel_url: basis + '#konto-abgebrochen', locale: 'de-DE', shipping_preference: 'NO_SHIPPING', brand_name: (firma().name || 'Pro-Abo').slice(0, 127) }
        } } }, 'abo-' + kid.slice(0, 16) + '-' + jetzt());
        const link = st.j && Array.isArray(st.j.links) && st.j.links.find((l) => l.rel === 'approve');
        if (!st.ok || !st.j || !st.j.id || !link) { log('PayPal: Abo-Einrichtung nicht angelegt (' + st.status + ')'); return json(502, cors, { status: 502, message: 'PayPal gerade nicht erreichbar.' }); }
        await proSchreiben(kid, { ppAboSetup: st.j.id, ppAboTakt: takt });
        return json(200, cors, { url: link.href });
      }
      if (aktion === 'paypal-abo-abschluss') {
        if (!paypalAn()) return json(400, cors, { status: 400, message: 'PayPal ist nicht eingerichtet.' });
        const z = await proLesen(kid);
        if (!z.ppAboSetup) return json(409, cors, { status: 409, message: 'Keine PayPal-Einrichtung offen.', pro: await proStand(kid) });
        if (daten.setup && String(daten.setup) !== z.ppAboSetup) return json(403, cors, { status: 403, message: 'Diese Einrichtung gehört nicht zu diesem Konto.' });
        if (aboAktiv(z)) return json(409, cors, { status: 409, message: 'Für dieses Konto läuft schon ein Abo.', pro: await proStand(kid) });
        const tk = await paypalAnfrage('/v3/vault/payment-tokens', 'POST', { payment_source: { token: { id: z.ppAboSetup, type: 'SETUP_TOKEN' } } }, 'token-' + z.ppAboSetup);
        const pp = tk.j && tk.j.payment_source && tk.j.payment_source.paypal;
        if (!tk.ok || !tk.j || !tk.j.id) { log('PayPal: Abo-Tresor-Abschluss fehlgeschlagen (' + tk.status + ')'); return json(409, cors, { status: 409, message: 'PayPal hat die Einrichtung nicht bestätigt.' }); }
        const payer = String((pp && pp.payer_id) || '');
        const pr = await zahlungPruefen(kid, 'paypal', payer);
        if (pr.erstatten) {
          await paypalAnfrage('/v3/vault/payment-tokens/' + encodeURIComponent(tk.j.id), 'DELETE');
          await proSchreiben(kid, { ppAboSetup: '' });
          return json(403, cors, { status: 403, message: 'Dieses Konto bzw. PayPal-Konto ist gesperrt.' });
        }
        const takt = ABO_TAKTE[z.ppAboTakt] ? z.ppAboTakt : 'monat';
        const mail = String((pp && pp.email_address) || '');
        // laufender 30-Tage-Test: erste Zahlung erst an dessen Ende
        const pa = await proAktionFuer(kid, takt);
        const testBis = pa ? plusMonate(Math.max(z.testStart ? Date.parse(z.testStart) + PRO_TEST_TAGE() * 864e5 : 0, jetzt()), pa.monate) : (z.testStart ? Date.parse(z.testStart) + PRO_TEST_TAGE() * 864e5 : 0);
        if (pa) await proAktionMerken(kid, pa, takt);
        await proSchreiben(kid, { ...basisAuf(z), aboSub: 'pp-' + tk.j.id, aboArt: 'paypal', aboVault: tk.j.id, aboPayer: payer, aboKonto: mail ? mail.replace(/^(.).*?(@.*)$/, '$1…$2') : '',
          aboTakt: takt, aboKuendigt: false, aboFehl: 0, ppAboSetup: '', aboStatus: testBis > jetzt() ? 'trialing' : 'neu', aboBis: testBis > jetzt() ? new Date(testBis).toISOString() : new Date(jetzt()).toISOString() });
        await aboVerlauf(kid, 'abgeschlossen', { takt, test: env.PAYPAL_MODUS !== 'live' });
        if (!(testBis > jetzt())) {
          const ok = await aboPaypalAbbuchen(kid, log);
          if (!ok) return json(402, cors, { status: 402, message: 'PayPal hat die erste Abo-Zahlung abgelehnt. Es wurde nichts abgebucht.', pro: await proStand(kid) });
        }
        return json(200, cors, { ok: true, pro: await proStand(kid) });
      }
      // PayPal-Abo selbst kuendigen bzw. Kuendigung zuruecknehmen (Stripe-Abos ueber das Kundenportal)
      if (aktion === 'abo-kuendigen' || aktion === 'abo-fortsetzen') {
        const z = await proLesen(kid);
        if (z.aboArt !== 'paypal' || !aboAktiv(z)) return json(409, cors, { status: 409, message: 'Für dieses Konto gibt es kein PayPal-Abo.' });
        const k = aktion === 'abo-kuendigen';
        await proSchreiben(kid, { aboKuendigt: k });
        await aboVerlauf(kid, k ? 'gekündigt' : 'fortgesetzt', { takt: z.aboTakt, bis: z.aboBis, test: env.PAYPAL_MODUS !== 'live' });
        return json(200, cors, { ok: true, pro: await proStand(kid) });
      }
      if (aktion === 'abo-start') {
        if (!stripeAn()) return json(400, cors, { status: 400, message: 'Das Abo ist hier nicht eingerichtet.' });
        if (await kontoGesperrt(kid)) return json(403, cors, { status: 403, message: 'Dieses Konto ist gesperrt.', gesperrt: true });
        const takt = String(daten.takt || '');
        if (!ABO_TAKTE[takt]) return json(400, cors, { status: 400, message: 'Laufzeit nicht erlaubt.' });
        const zurueck = String(daten.zurueck || '').split('#')[0];
        if (!rueckErlaubt(zurueck)) return json(400, cors, { status: 400, message: 'Rücksprungadresse nicht erlaubt.' });
        const z = await proLesen(kid);
        if (aboAktiv(z)) return json(409, cors, { status: 409, message: 'Für dieses Konto läuft schon ein Abo.', pro: await proStand(kid) });
        const t = ABO_TAKTE[takt], preis = aboPreise()[takt];
        const kunde = z.aboKunde || ((await autoLesen(kid)) || {}).kunde || '';
        // Rabattaktion: geschenkte Monate vor der ersten Abbuchung (zusaetzlich zu einem laufenden Test)
        const pa = await proAktionFuer(kid, takt);
        const testEnde = z.testStart ? Date.parse(z.testStart) + PRO_TEST_TAGE() * 864e5 : 0;
        const ersteZahlung = pa ? plusMonate(Math.max(testEnde, jetzt()), pa.monate) : testEnde;
        const sx = await stripeAnfrage('/v1/checkout/sessions', 'POST', Object.assign({
          mode: 'subscription', locale: 'de', client_reference_id: kid,
          // Wunsch 16.12.2026: gewaehlte Zahlart (Karte inkl. Apple/Google Pay oder SEPA) direkt vorgeben
          ...(['card', 'sepa_debit'].includes(String(daten.methode || '')) ? { payment_method_types: [String(daten.methode)] } : {}),
          success_url: zurueck + '#konto-abo', cancel_url: zurueck + '#konto-abgebrochen',
          line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: preis, recurring: { interval: t.interval, interval_count: t.anzahl },
            product_data: { name: 'Pro (' + t.name + ')' + (takt === 'jahr' && aboPreise().freibriefeJahr ? ' inkl. ' + aboPreise().freibriefeJahr + ' Freibriefe je Abo-Jahr' : '') } } }],
          metadata: Object.assign({ konto: kid, takt, abo: '1' }, alpha ? { alpha: '1' } : {}, pa ? { aktion: pa.id, aktionMonate: String(pa.monate) } : {}),
          // laufender 30-Tage-Test bzw. Pro-Aktion: erste Zahlung erst danach (Stripe verlangt mind. 48 h Vorlauf)
          subscription_data: Object.assign({ metadata: { konto: kid, takt } }, ersteZahlung - jetzt() > 2 * 864e5 ? { trial_end: Math.floor(ersteZahlung / 1000) } : {}),
          custom_text: { submit: { message: 'Das Abo verlängert sich automatisch und ist jederzeit zum Ende der Laufzeit kündbar (in der App unter „Abo verwalten“).' } }
        }, kunde ? { customer: kunde } : {}));
        if (!sx.ok || !sx.j || !sx.j.url) { log('Stripe: Abo-Checkout nicht angelegt (' + sx.status + ')'); return json(502, cors, { status: 502, message: 'Zahlungsseite gerade nicht erreichbar.' }); }
        return json(200, cors, { url: sx.j.url });
      }
      if (aktion === 'abo-verwalten') {
        const z = await proLesen(kid);
        if (z.aboArt === 'paypal') return json(409, cors, { status: 409, message: 'Dein Abo läuft über PayPal – kündigen direkt in der App.' });
        if (!z.aboKunde) return json(409, cors, { status: 409, message: 'Für dieses Konto gibt es kein Abo.' });
        const zurueck = String(daten.zurueck || '').split('#')[0];
        if (!rueckErlaubt(zurueck)) return json(400, cors, { status: 400, message: 'Rücksprungadresse nicht erlaubt.' });
        const ps = await stripeAnfrage('/v1/billing_portal/sessions', 'POST', Object.assign({ customer: z.aboKunde, locale: 'de', return_url: zurueck + '#konto-abo' }, env.STRIPE_PORTAL_KONFIG ? { configuration: env.STRIPE_PORTAL_KONFIG } : {}));
        if (!ps.ok || !ps.j || !ps.j.url) { log('Stripe: Kundenportal nicht angelegt (' + ps.status + ')'); return json(502, cors, { status: 502, message: 'Abo-Verwaltung gerade nicht erreichbar.' }); }
        return json(200, cors, { url: ps.j.url });
      }
      if (aktion === 'aufladen') {
        if (await kontoGesperrt(kid)) return json(403, cors, { status: 403, message: 'Dieses Konto ist gesperrt.', gesperrt: true });
        const betrag = ganz(daten.betrag, 0);
        if (!betraege().includes(betrag)) return json(400, cors, { status: 400, message: 'Betrag nicht erlaubt.' });
        const zurueck = String(daten.zurueck || '').split('#')[0];
        if (!rueckErlaubt(zurueck)) return json(400, cors, { status: 400, message: 'Rücksprungadresse nicht erlaubt.' });
        const art = daten.zahlart === 'paypal' ? 'paypal' : 'stripe';
        if (!zahlarten().includes(art)) return json(400, cors, { status: 400, message: 'Diese Zahlart ist nicht eingerichtet.' });
        if (art === 'paypal' && betrag < paypalAb()) return json(400, cors, { status: 400, message: 'PayPal gibt es erst ab ' + (paypalAb() / 100).toFixed(2).replace('.', ',') + ' €.' });
        if (art === 'paypal') {
          // PayPal direkt: Bestellung anlegen; abgebucht wird erst beim Abschluss nach der Rueckkehr (paypal-abschluss)
          const basis = zurueck.split('?')[0];
          const p = await paypalAnfrage('/v2/checkout/orders', 'POST', {
            intent: 'CAPTURE',
            purchase_units: [{ custom_id: kid, description: 'Guthaben Briefversand', amount: { currency_code: 'EUR', value: (betrag / 100).toFixed(2) } }],
            payment_source: { paypal: { experience_context: {
              return_url: basis + '?konto=paypal', cancel_url: basis + '#konto-abgebrochen',
              locale: 'de-DE', user_action: 'PAY_NOW', shipping_preference: 'NO_SHIPPING', brand_name: (firma().name || 'Briefversand').slice(0, 127)
            } } }
          }, 'neu-' + kid.slice(0, 16) + '-' + jetzt());
          const link = p.j && Array.isArray(p.j.links) && p.j.links.find((l) => l.rel === 'payer-action' || l.rel === 'approve');
          if (!p.ok || !link) { log('PayPal: Bestellung nicht angelegt (' + p.status + ')'); return json(502, cors, { status: 502, message: 'PayPal gerade nicht erreichbar.' }); }
          return json(200, cors, { url: link.href, bestellung: p.j.id });
        }
        // einzeln gewaehlte Zahlart (neue App); ohne Angabe wie bisher alle im Dashboard freigeschalteten
        const methode = daten.methode ? String(daten.methode) : '';
        if (methode && !stripeArten().includes(methode)) return json(400, cors, { status: 400, message: 'Diese Zahlart ist nicht eingerichtet.' });
        const sepaZuViel = betrag > sepaLimit(alpha) - (await sepaSummen(kid)).konto || await sepaGesperrt(kid);
        if (methode === 'sepa_debit' && sepaZuViel) return json(400, cors, { status: 400, message: 'SEPA ist für diesen Betrag nicht möglich – bitte Karte, Apple Pay, Google Pay oder PayPal nehmen.' });
        const r = await holeFetch()(STRIPE + '/v1/checkout/sessions', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + env.STRIPE_GEHEIM, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2024-06-20' },
          body: formular({
            mode: 'payment', locale: 'de', client_reference_id: kid,
            success_url: zurueck + '#konto-bezahlt', cancel_url: zurueck + '#konto-abgebrochen',
            line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: betrag, product_data: { name: 'Guthaben Briefversand' } } }],
            // ueber dem SEPA-Limit des Kontos: nur Karte (mit Apple Pay/Google Pay), sonst die im Dashboard freigeschalteten Zahlarten
            ...(methode ? { payment_method_types: [methode] } : sepaZuViel ? { payment_method_types: ['card'] } : {}),
            metadata: Object.assign({ konto: kid, betrag: betrag }, alpha ? { alpha: '1' } : {}),
            payment_intent_data: { metadata: { konto: kid } },
            // Wunsch 03.12.2026: SEPA braucht 2-3 Arbeitstage bis zur Gutschrift
            ...(methode === 'card' ? {} : { custom_text: { submit: { message: 'SEPA-Lastschrift: Gutschrift in der Regel nach 2–3 Arbeitstagen.' } } })
          })
        });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j || !j.url) { log('Stripe: Checkout nicht angelegt (' + r.status + ')'); return json(502, cors, { status: 502, message: 'Zahlungsseite gerade nicht erreichbar.' }); }
        return json(200, cors, { url: j.url });
      }
      // ---------- automatisch aufladen (Wunsch 03.12.2026): Karte bei Stripe hinterlegen, ab 25 EUR ----------
      if (aktion === 'auto-einrichten') {
        const mitPaypal = daten.zahlart === 'paypal';
        if (mitPaypal ? !paypalAn() : !stripeAn()) return json(400, cors, { status: 400, message: 'Automatisches Aufladen ist hier nicht eingerichtet.' });
        if (await kontoGesperrt(kid)) return json(403, cors, { status: 403, message: 'Dieses Konto ist gesperrt.', gesperrt: true });
        const betrag = ganz(daten.betrag, 0);
        if (!betraege().includes(betrag) || betrag < autoMin()) return json(400, cors, { status: 400, message: 'Automatisch aufladen geht ab ' + (autoMin() / 100).toFixed(2).replace('.', ',') + ' €.' });
        const zurueck = String(daten.zurueck || '').split('#')[0];
        if (!rueckErlaubt(zurueck)) return json(400, cors, { status: 400, message: 'Rücksprungadresse nicht erlaubt.' });
        const alt = await autoLesen(kid);
        if (mitPaypal) {
          // PayPal-Tresor: Einverstaendnis einholen (Setup-Token), nach der Rueckkehr -> paypal-auto-abschluss
          const basis = zurueck.split('?')[0];
          const st = await paypalAnfrage('/v3/vault/setup-tokens', 'POST', { payment_source: { paypal: {
            description: 'Automatisches Aufladen des Guthabens für den Briefversand', usage_type: 'MERCHANT', customer_type: 'CONSUMER', permit_multiple_payment_tokens: false,
            usage_pattern: 'UNSCHEDULED_POSTPAID',
            experience_context: { return_url: basis + '?konto=paypal-auto', cancel_url: basis + '#konto-abgebrochen', locale: 'de-DE', shipping_preference: 'NO_SHIPPING', brand_name: (firma().name || 'Briefversand').slice(0, 127) }
          } } }, 'tresor-' + kid.slice(0, 16) + '-' + jetzt());
          const link = st.j && Array.isArray(st.j.links) && st.j.links.find((l) => l.rel === 'approve');
          if (!st.ok || !st.j || !st.j.id || !link) { log('PayPal: Tresor-Einrichtung nicht angelegt (' + st.status + ')'); return json(502, cors, { status: 502, message: 'PayPal gerade nicht erreichbar.' }); }
          await autoSchreiben(kid, Object.assign({}, alt || {}, { betragNeu: betrag, ppSetup: st.j.id }));
          return json(200, cors, { url: link.href });
        }
        let kunde = alt && alt.kunde;
        if (!kunde) {
          const c = await stripeAnfrage('/v1/customers', 'POST', { description: 'Rechnungs-App (anonym)', metadata: { konto: kid } });
          if (!c.ok || !c.j || !c.j.id) { log('Stripe: Kunde nicht angelegt (' + c.status + ')'); return json(502, cors, { status: 502, message: 'Zahlungsdienst gerade nicht erreichbar.' }); }
          kunde = c.j.id;
        }
        const sx = await stripeAnfrage('/v1/checkout/sessions', 'POST', {
          mode: 'setup', locale: 'de', customer: kunde, payment_method_types: ['card'], client_reference_id: kid,
          success_url: zurueck + '#konto-auto', cancel_url: zurueck + '#konto-abgebrochen',
          metadata: { konto: kid, auto: String(betrag) }, setup_intent_data: { metadata: { konto: kid } },
          custom_text: { submit: { message: 'Die Karte wird nur belastet, wenn dein Guthaben für keinen Brief mehr reicht – dann mit ' + (betrag / 100).toFixed(2).replace('.', ',') + ' €. Ausschalten jederzeit in der App.' } }
        });
        if (!sx.ok || !sx.j || !sx.j.url) { log('Stripe: Einrichtung nicht angelegt (' + sx.status + ')'); return json(502, cors, { status: 502, message: 'Zahlungsdienst gerade nicht erreichbar.' }); }
        await autoSchreiben(kid, Object.assign({}, alt || {}, { kunde, betragNeu: betrag }));
        return json(200, cors, { url: sx.j.url });
      }
      if (aktion === 'auto-betrag') {
        const a = await autoLesen(kid), betrag = ganz(daten.betrag, 0);
        if (!a || !a.an) return json(409, cors, { status: 409, message: 'Automatisches Aufladen ist nicht eingeschaltet.' });
        if (!betraege().includes(betrag) || betrag < autoMin()) return json(400, cors, { status: 400, message: 'Betrag nicht erlaubt.' });
        await autoSchreiben(kid, Object.assign({}, a, { betrag }));
        return json(200, cors, { ok: true, auto: autoFuerApp(await autoLesen(kid)) });
      }
      if (aktion === 'paypal-auto-abschluss') {
        if (!paypalAn()) return json(400, cors, { status: 400, message: 'PayPal ist nicht eingerichtet.' });
        const a = (await autoLesen(kid)) || {};
        if (!a.ppSetup) return json(409, cors, { status: 409, message: 'Keine PayPal-Einrichtung offen.' });
        if (daten.setup && String(daten.setup) !== a.ppSetup) return json(403, cors, { status: 403, message: 'Diese Einrichtung gehört nicht zu diesem Konto.' });
        const t = await paypalAnfrage('/v3/vault/payment-tokens', 'POST', { payment_source: { token: { id: a.ppSetup, type: 'SETUP_TOKEN' } } }, 'token-' + a.ppSetup);
        const pp = t.j && t.j.payment_source && t.j.payment_source.paypal;
        if (!t.ok || !t.j || !t.j.id) { log('PayPal: Tresor-Abschluss fehlgeschlagen (' + t.status + ')'); return json(409, cors, { status: 409, message: 'PayPal hat die Einrichtung nicht bestätigt.' }); }
        const payer = String((pp && pp.payer_id) || '');
        const pr = await zahlungPruefen(kid, 'paypal', payer);
        if (pr.erstatten) {
          await paypalAnfrage('/v3/vault/payment-tokens/' + encodeURIComponent(t.j.id), 'DELETE');
          await autoSchreiben(kid, Object.assign({}, a, { an: false, ppSetup: '', hinweis: 'gesperrt' }));
          return json(403, cors, { status: 403, message: 'Dieses Konto bzw. PayPal-Konto ist gesperrt.' });
        }
        if (a.pm) await stripeAnfrage('/v1/payment_methods/' + encodeURIComponent(a.pm) + '/detach', 'POST', {});   // vorher hinterlegte Karte entfernen
        if (a.vault && a.vault !== t.j.id) await paypalAnfrage('/v3/vault/payment-tokens/' + encodeURIComponent(a.vault), 'DELETE');
        const mail = String((pp && pp.email_address) || '');
        const karte = 'PayPal' + (mail ? ' ' + mail.replace(/^(.).*?(@.*)$/, '$1…$2') : '');
        await autoSchreiben(kid, Object.assign({}, a, { an: true, art: 'paypal', vault: t.j.id, payer, ppSetup: '', pm: '', karte, betrag: a.betragNeu || a.betrag, betragNeu: 0, hinweis: '', laeuft: '' }));
        // Wunsch 13.12.2026: beim Einrichten nicht gleich aufladen -- erst wenn ein Brief das Guthaben unter 0 € braechte
        return json(200, cors, { ok: true, auto: autoFuerApp(await autoLesen(kid)) });
      }
      if (aktion === 'auto-aus') {
        const a = await autoLesen(kid);
        if (a && a.pm) await stripeAnfrage('/v1/payment_methods/' + encodeURIComponent(a.pm) + '/detach', 'POST', {});   // Karte bei Stripe entfernen
        if (a && a.vault) await paypalAnfrage('/v3/vault/payment-tokens/' + encodeURIComponent(a.vault), 'DELETE');   // PayPal-Freigabe entfernen
        if (a) await autoSchreiben(kid, Object.assign({}, a, { an: false, pm: '', vault: '', karte: '', hinweis: '' }));
        return json(200, cors, { ok: true, auto: autoFuerApp(await autoLesen(kid)) });
      }
      if (aktion === 'paypal-abschluss') {
        if (!paypalAn()) return json(400, cors, { status: 400, message: 'PayPal ist nicht eingerichtet.' });
        const id = String(daten.bestellung || '');
        if (!/^[A-Z0-9]{8,40}$/.test(id)) return json(400, cors, { status: 400, message: 'Bestellnummer ungültig.' });
        const rk = 'p-' + zahlRef(id);
        const schon = (await speicher().partition(kid)).find((e) => e.rowKey === rk || e.rowKey === 'p-' + id);   // auch alte Eintraege (vor 29.11.2026)
        if (schon) return json(200, cors, { ok: true, betrag: +schon.betrag, schon: true });
        const o = await paypalAnfrage('/v2/checkout/orders/' + id, 'GET');
        const pu = o.j && o.j.purchase_units && o.j.purchase_units[0];
        if (!o.ok || !pu || pu.custom_id !== kid) return json(403, cors, { status: 403, message: 'Diese Zahlung gehört nicht zu diesem Konto.' });
        // Wunsch 03.12.2026: gesperrtes Konto oder gesperrtes PayPal-Konto -> gar nicht erst abbuchen
        const payer = String((o.j.payer && o.j.payer.payer_id) || '');
        if (o.j.status !== 'COMPLETED') {
          const pr0 = await zahlungPruefen(kid, 'paypal', payer);
          if (pr0.erstatten) return json(403, cors, { status: 403, message: 'Dieses Konto bzw. Zahlungsmittel ist gesperrt. Es wurde nichts abgebucht.' });
        }
        let fertig = o.j.status === 'COMPLETED' ? o.j : null;
        if (!fertig) {
          if (o.j.status !== 'APPROVED') return json(409, cors, { status: 409, message: 'Die Zahlung wurde bei PayPal nicht bestätigt. Es wurde nichts abgebucht.' });
          const c = await paypalAnfrage('/v2/checkout/orders/' + id + '/capture', 'POST', {}, 'erfassen-' + id);
          if (!c.ok || !c.j || c.j.status !== 'COMPLETED') { log('PayPal: Abschluss fehlgeschlagen (' + c.status + ')'); return json(502, cors, { status: 502, message: 'PayPal hat die Zahlung nicht abgeschlossen. Es wurde nichts abgebucht.' }); }
          fertig = c.j;
        }
        const cap = (((fertig.purchase_units || [])[0] || {}).payments || {}).captures;
        const erfasst = Array.isArray(cap) && cap.find((x) => x.status === 'COMPLETED');
        const wert = erfasst ? erfasst.amount : pu.amount;
        const betrag = Math.round(parseFloat(wert && wert.value) * 100);
        if (!(betrag > 0) || (wert && wert.currency_code !== 'EUR')) return json(502, cors, { status: 502, message: 'PayPal-Antwort unvollständig.' });
        if (await speicher().anlegen({ partitionKey: kid, rowKey: rk, art: 'aufladung', betrag, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: env.PAYPAL_MODUS !== 'live', pp: String((erfasst && erfasst.id) || '') })) {
          await verrechnen(kid, payer ? await zmMerken('paypal', payer, kid) : null, betrag, env.PAYPAL_MODUS !== 'live');
        }
        return json(200, cors, { ok: true, betrag });
      }
      return json(404, cors, { status: 404, message: 'Unbekannte Aktion' });
    } catch (err) {
      log('Konto: Fehler beim Speicher');
      return json(500, cors, { status: 500, message: 'Konto vorübergehend nicht erreichbar.' });
    }
  }

  // ---------- PayPal (REST v2, Zugang ueber Client-ID und Secret) ----------
  let ppToken = null;
  async function paypalAnfrage(pfad, methode, inhalt, anfrageId) {
    if (!ppToken || ppToken.bis < jetzt()) {
      const t = await holeFetch()(paypalBasis() + '/v1/oauth2/token', {
        method: 'POST',
        headers: { 'Authorization': 'Basic ' + Buffer.from(env.PAYPAL_CLIENT_ID + ':' + env.PAYPAL_GEHEIM).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=client_credentials'
      });
      const tj = await t.json().catch(() => null);
      if (!t.ok || !tj || !tj.access_token) return { ok: false, status: t.status, j: tj };
      ppToken = { wert: tj.access_token, bis: jetzt() + Math.max(60, (tj.expires_in || 300) - 60) * 1000 };
    }
    const kopf = { 'Authorization': 'Bearer ' + ppToken.wert, 'Content-Type': 'application/json', 'Prefer': 'return=representation' };
    if (anfrageId) kopf['PayPal-Request-Id'] = anfrageId;   // Wiederholung -> keine doppelte Bestellung/Abbuchung
    const r = await holeFetch()(paypalBasis() + pfad, { method: methode, headers: kopf, body: inhalt === undefined ? undefined : JSON.stringify(inhalt) });
    const j = await r.json().catch(() => null);
    return { ok: r.ok, status: r.status, j };
  }

  // ---------- Umstellung von Test- auf echte Zahlungen (Wunsch 24.12.2026) ----------
  // Beim ersten Aufruf mit echten Schluesseln (Stripe und PayPal, soweit eingerichtet) verschwindet alles Testgeld: Guthaben auf 0, Testbonus,
  // Test-Abos und hinterlegte Testkarten weg. Sonst bezahlte Testguthaben echte Briefe. Vor allem anderen, einmal je Umstellung, mit Kopie
  // (testarchiv, 90 Tage). Echtes Geld aus einer frueheren Live-Zeit bleibt immer stehen.
  const echtBetrieb = () => (stripeAn() || paypalAn()) && (!stripeAn() || /^(sk|rk)_live_/.test(String(env.STRIPE_GEHEIM))) && (!paypalAn() || env.PAYPAL_MODUS === 'live');
  let betriebGeprueft = '', betriebLauf = null;
  async function betriebLesen() { return (await speicher().partition('betrieb')).find((e) => e.rowKey === 'zahlungen') || null; }
  async function betriebMerken(ref) { await speicher().loeschen('betrieb', 'zahlungen'); await speicher().anlegen({ partitionKey: 'betrieb', rowKey: 'zahlungen', art: 'betrieb', betrag: 0, zeit: heute(), seiten: 0, ref, status: 'ok', test: false }); }
  // seit: Beginn einer spaeteren Testphase. Briefe daraus hat zuerst das Testgeld bezahlt -- sonst fehlte dem Kunden danach eingezahltes Geld.
  async function testgeldLoeschen(erstmals, seit) {
    const alle = await speicher().alle(), stempel = String(jetzt()), konten = {}; let summe = 0, n = 0;
    const weg = async (e) => { await speicher().anlegen({ partitionKey: 'testarchiv', rowKey: stempel + '-' + crypto.randomBytes(6).toString('hex'), art: 'testarchiv', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: true, inhalt: JSON.stringify(e).slice(0, 30000) }); await speicher().loeschen(e.partitionKey, e.rowKey); };
    for (const e of alle) if (/^[0-9a-f]{64}$/.test(e.partitionKey)) (konten[e.partitionKey] = konten[e.partitionKey] || []).push(e);
    for (const [kid, z] of Object.entries(konten)) {
      const brief = (e) => ['brief', 'storno', 'brief-nach'].includes(e.art), geld = z.filter((e) => e.test && !brief(e)), rest = z.filter((e) => !geld.includes(e)), vorher = z.reduce((s, e) => s + (+e.betrag || 0), 0);
      // Briefe bleiben (Status, Nachweis), kosten aus der Testzeit aber nichts mehr und verbrauchen keinen Freibrief
      const echt = rest.some((e) => e.art === 'aufladung');
      if (!echt) for (const e of rest.filter((x) => brief(x) && ((+x.betrag || 0) || x.frei))) { await speicher().aendern({ partitionKey: kid, rowKey: e.rowKey, betrag: 0, frei: false, testBetrag: +e.betrag || 0 }); e.betrag = 0; }
      for (const e of geld) await weg(e);
      const stand = rest.reduce((s, e) => s + (+e.betrag || 0), 0);
      const testSumme = geld.reduce((s, e) => s + (+e.betrag || 0), 0), testBriefe = -rest.filter((e) => brief(e) && seit && String(e.zeit) >= seit).reduce((s, e) => s + (+e.betrag || 0), 0);
      const dazu = echt ? Math.max(0, Math.min(testSumme, testBriefe)) : Math.max(0, -stand);
      if (dazu && geld.length) await speicher().anlegen({ partitionKey: kid, rowKey: 'testende-' + stempel, art: 'korrektur', betrag: dazu, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false });
      if (geld.length) { n++; summe += Math.max(0, vorher); }
    }
    for (const e of alle) {
      if ((e.partitionKey === 'auto' || e.partitionKey === 'sepa') && (erstmals || e.test)) await speicher().loeschen(e.partitionKey, e.rowKey);   // Testkarten und -IBANs gibt es im echten Betrieb nicht
      if (e.partitionKey === 'pro' && e.aboSub && (erstmals || e.aboTest)) await speicher().aendern({ partitionKey: 'pro', rowKey: e.rowKey, aboSub: '', aboStatus: '', aboBis: '', aboTakt: '', aboKunde: '', aboKonto: '', aboArt: '', aboVault: '', aboPayer: '', aboKuendigt: false, aboTest: false });
    }
    return { konten: n, summe };
  }
  async function betriebPruefen(log) {
    const modus = echtBetrieb() ? 'live' : 'test'; if (!speicherAn() || betriebGeprueft === modus) return true;
    if (!betriebLauf) betriebLauf = (async () => {
      const st = await betriebLesen(), war = String((st && st.ref) || '').split('|');   // 'test' | 'live', dahinter 'war-live', wenn es schon echte Zahlungen gab
      if (war[0] === modus) return true;
      const riegel = (await speicher().partition('betrieb')).find((e) => e.rowKey === 'riegel');
      if (modus === 'test') { if (st) await betriebMerken('test|war-live'); return true; }   // ohne Eintrag gab es noch nie echte Zahlungen
      if (riegel && jetzt() - Date.parse(riegel.zeit) < 3 * 6e4) return false; if (riegel) await speicher().loeschen('betrieb', 'riegel');
      if (!await speicher().anlegen({ partitionKey: 'betrieb', rowKey: 'riegel', art: 'betrieb', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false })) return false;
      const r = await testgeldLoeschen(!war[1], war[1] && st ? String(st.zeit) : ''); await betriebMerken('live|war-live'); await speicher().loeschen('betrieb', 'riegel');
      log('Zahlungen live: Testguthaben von ' + r.konten + ' Konten auf 0 gesetzt'); try { await pushAnAlle('DienstDoc: Zahlungen sind live', 'Testguthaben von ' + r.konten + ' Konten auf 0 gesetzt (zusammen ' + (r.summe / 100).toFixed(2).replace('.', ',') + ' €).', log); } catch (_) {}
      return true;
    })().finally(() => { betriebLauf = null; });
    let ok = false; try { ok = await betriebLauf; } catch (x) { log('Umstellung der Zahlungen: ' + ((x && x.message) || x)); ok = modus === 'test'; }
    if (ok) betriebGeprueft = modus; return ok;
  }

  // ---------- /stripe/webhook ----------
  async function stripeWebhook(request, context) {
    const log = logVon(context);
    const roh = await request.text();
    if (!stripeSignaturOk(roh, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_GEHEIM, Math.floor(jetzt() / 1000))) {
      return { status: 400, body: 'Signatur ungueltig' };
    }
    let ev = null; try { ev = JSON.parse(roh); } catch (_) {}
    const s = ev && ev.data && ev.data.object;
    if (ev && s && /^charge\.(dispute\.(created|closed)|refunded)$/.test(ev.type)) return stripeRueckbuchung(ev, s, log);
    if (ev && s && ev.type === 'checkout.session.completed' && s.mode === 'setup') return autoEingerichtet(s, log);
    if (ev && s && ((ev.type === 'checkout.session.completed' && s.mode === 'subscription') || /^customer\.subscription\.(created|updated|deleted)$/.test(ev.type) || ev.type === 'invoice.paid')) return aboWebhook(ev, s, log);
    if (ev && s && /^payment_intent\.(succeeded|payment_failed)$/.test(ev.type)) {
      if (!s.metadata || s.metadata.auto !== '1') {
        // Wunsch 05.12.2026: gescheiterte SEPA-Lastschrift einer normalen Aufladung -> die Anzeige „unterwegs“ wird „fehlgeschlagen“
        // (nur wenn es eine solche gibt; abgelehnte Karten im Bezahlfenster erzeugen ebenfalls payment_failed)
        const kidF = String((s.metadata && s.metadata.konto) || '');
        if (ev.type === 'payment_intent.payment_failed' && /^[0-9a-f]{64}$/.test(kidF)) {
          try {
            const u = (await speicher().partition(kidF)).find((e) => e.rowKey === 'u-' + zahlRef(s.id));
            if (u && u.status === 'unterwegs') await speicher().aendern({ partitionKey: kidF, rowKey: u.rowKey, status: 'fehlgeschlagen', zeit: new Date(jetzt()).toISOString() });
          } catch (_) { return { status: 500, body: 'spaeter erneut' }; }
        }
        return { status: 200, body: 'ignoriert' };   // normale Aufladungen kommen ueber checkout.session
      }
      const kidA = String(s.metadata.konto || '');
      if (!/^[0-9a-f]{64}$/.test(kidA)) return { status: 200, body: 'ohne Konto' };
      try {
        const a = await autoLesen(kidA);
        if (ev.type === 'payment_intent.succeeded') { await autoGutschreiben(kidA, s.id, ganz(s.amount_received || s.amount, 0), !s.livemode, log); if (a) await autoSchreiben(kidA, Object.assign({}, a, { laeuft: '' })); }
        else if (a) await autoSchreiben(kidA, Object.assign({}, a, { an: false, laeuft: '', hinweis: (s.last_payment_error && s.last_payment_error.code) === 'authentication_required' ? 'bestaetigen' : 'abgelehnt' }));
        return { status: 200, body: 'ok' };
      } catch (_) { return { status: 500, body: 'spaeter erneut' }; }
    }
    const bezahlt = ev && s && ((ev.type === 'checkout.session.completed' && s.payment_status === 'paid') || ev.type === 'checkout.session.async_payment_succeeded');
    // Wunsch 05.12.2026: SEPA-Lastschrift erteilt, Geld aber noch nicht da -> in den Bewegungen „unterwegs“ zeigen (kein Guthaben)
    if (ev && s && ev.type === 'checkout.session.completed' && s.payment_status === 'unpaid' && s.mode !== 'setup') {
      const kidU = String((s.metadata && s.metadata.konto) || s.client_reference_id || '');
      const piU = typeof s.payment_intent === 'string' ? s.payment_intent : (s.payment_intent && s.payment_intent.id);
      if (/^[0-9a-f]{64}$/.test(kidU) && piU) {
        try {
          await speicher().anlegen({ partitionKey: kidU, rowKey: 'u-' + zahlRef(piU), art: 'sepa-unterwegs', betrag: 0, gesperrt: ganz(s.amount_total, 0),
            zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'unterwegs', test: !s.livemode, sref: zahlRef(s.id) });
        } catch (_) { return { status: 500, body: 'spaeter erneut' }; }
      }
      return { status: 200, body: 'unterwegs' };
    }
    if (!bezahlt) return { status: 200, body: 'ignoriert' };
    const kid = String((s.metadata && s.metadata.konto) || s.client_reference_id || '');
    const betrag = ganz(s.amount_total, 0);
    if (!/^[0-9a-f]{64}$/.test(kid) || !betrag || !s.id) { log('Stripe: Zahlung ohne Konto'); return { status: 200, body: 'ohne Konto' }; }
    try {
      // rowKey = Stripe-Sitzung -> jede Zahlung wird hoechstens einmal gutgeschrieben (Webhooks kommen ggf. mehrfach)
      const vorhanden = await speicher().partition(kid), ref = zahlRef(s.id);
      if (vorhanden.some((e) => e.rowKey === 'a-' + s.id || e.rowKey === 'a-' + ref || e.rowKey === 'v-' + ref || e.rowKey === 'z-' + ref)) return { status: 200, body: 'ok' };   // auch alter Eintrag (vor 29.11.2026)
      const zeit = new Date(jetzt()).toISOString(), test = !s.livemode;
      // Zahlungsmittel bestimmen: Fingerabdruck von Stripe (IBAN bzw. Karte), gespeichert nur als Pruefsumme
      const pi = typeof s.payment_intent === 'string' ? s.payment_intent : (s.payment_intent && s.payment_intent.id);
      const sepa = ev.type === 'checkout.session.async_payment_succeeded';
      let fpIban = '', fpKarte = '';
      if (pi) {
        const r = await holeFetch()(STRIPE + '/v1/payment_intents/' + encodeURIComponent(pi) + '?expand[]=payment_method', { method: 'GET', headers: { 'Authorization': 'Bearer ' + env.STRIPE_GEHEIM, 'Stripe-Version': '2024-06-20' } });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j) { log('Stripe: Zahlung nicht abrufbar (' + r.status + ')'); return { status: 500, body: 'spaeter erneut' }; }
        const pm = j.payment_method || {};
        fpIban = (pm.sepa_debit && pm.sepa_debit.fingerprint) || '';
        fpKarte = (pm.card && pm.card.fingerprint) || '';
      }
      const pr = await zahlungPruefen(kid, fpIban ? 'iban' : 'karte', fpIban || fpKarte);
      if (pr.erstatten) {
        if (pi) await stripeErstatten(pi, log);
        await speicher().anlegen({ partitionKey: kid, rowKey: 'z-' + ref, art: 'zahlung-erstattet', betrag: 0, gesperrt: betrag, zeit, seiten: 0, ref: '', status: 'ok', test });
        return { status: 200, body: 'erstattet' };
      }
      if (!sepa) {
        if (await speicher().anlegen({ partitionKey: kid, rowKey: 'a-' + ref, art: 'aufladung', betrag, zeit, seiten: 0, ref: '', status: 'ok', test })) await verrechnen(kid, pr.z, betrag, test);
        return { status: 200, body: 'ok' };
      }
      // SEPA-Lastschrift (bestaetigt nach 2-3 Arbeitstagen)
      const iban = fpIban ? zahlRef('iban|' + fpIban) : '';
      const summe = await sepaSummen(kid, iban, ref);
      const frei = Math.max(0, sepaLimit(s.metadata && s.metadata.alpha === '1') - Math.max(summe.konto, summe.iban));
      // Wunsch 03.12.2026: ueber dem Limit (IBAN schon ueber ein anderes Konto ausgeschoepft) nicht vormerken, sondern
      // sofort erstatten -- wer Guthaben braucht, nimmt dann Karte oder PayPal (vorher laesst sich die IBAN nicht erkennen)
      if (betrag > frei) {
        if (pi) await stripeErstatten(pi, log);
        await speicher().anlegen({ partitionKey: kid, rowKey: 'z-' + ref, art: 'zahlung-erstattet', grund: 'sepa-limit', betrag: 0, gesperrt: betrag, zeit, seiten: 0, ref: '', status: 'ok', test });
        return { status: 200, body: 'erstattet' };
      }
      await speicher().anlegen({ partitionKey: 'sepa', rowKey: ref, art: 'sepa', betrag, zeit, seiten: 0, ref: '', status: 'ok', test, konto: kid, iban, pi: pi ? zahlRef(pi) : '' });
      await speicher().anlegen({ partitionKey: kid, rowKey: 'a-' + ref, art: 'aufladung', betrag, zeit, seiten: 0, ref: '', status: 'ok', test, sepa: true });
      return { status: 200, body: 'ok' };
    } catch (err) {
      log('Stripe: Gutschrift fehlgeschlagen');
      return { status: 500, body: 'spaeter erneut' };   // Stripe wiederholt
    }
  }

  // ---------- Zahlungsmittel und Sperren (Wunsch 03.12.2026) ----------
  // Jedes Zahlungsmittel (IBAN, Karte, PayPal-Konto) wird nur als Pruefsumme seines Fingerabdrucks gemerkt, mit den
  // Konten, die damit bezahlt haben. sperre: 'sepa' = nach einer Ruecklastschrift kein SEPA mehr mit dieser IBAN,
  // 'voll' = vom Betreiber gesperrt. Eine Zahlung mit gesperrtem Zahlungsmittel (oder von einem gesperrten Konto) wird
  // sofort erstattet und nicht gutgeschrieben; bei 'voll' wird das neue Konto gleich mitgesperrt.
  const zmKey = (typ, fp) => zahlRef('zm|' + typ + '|' + fp);
  const zmKonten = (z) => { try { return JSON.parse((z && z.konten) || '[]'); } catch (_) { return []; } };
  async function zmMerken(typ, fp, kid) {
    if (!fp) return null;
    const rk = zmKey(typ, fp), z = (await speicher().partition('zm')).find((e) => e.rowKey === rk);
    if (!z) { await speicher().anlegen({ partitionKey: 'zm', rowKey: rk, art: 'zm', betrag: 0, typ, konten: JSON.stringify([kid]), sperre: '', zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false }); return { rowKey: rk, typ, konten: [kid], sperre: '' }; }
    const k = zmKonten(z);
    if (!k.includes(kid)) { k.push(kid); await speicher().aendern({ partitionKey: 'zm', rowKey: rk, konten: JSON.stringify(k.slice(-50)) }); }
    return { rowKey: rk, typ, konten: k, sperre: z.sperre || '' };
  }
  async function zmSperren(rk, art) { await speicher().aendern({ partitionKey: 'zm', rowKey: rk, sperre: art }); }
  // 22.12.2026 (AGB § C Abs. 3): Sperre nicht innerhalb von 14 Tagen aufgehoben -> Restguthaben und Abo-Rest zurueckzahlen.
  // Bis dahin ist Zeit, den Fall zu klaeren. Ausgezahlt wird mit einem Tipp in der Konsole, nie von allein.
  const SPERRE_FRIST_TAGE = 14;
  const sperreFrist = (e) => (e && Date.parse(e.zeit) ? new Date(Date.parse(e.zeit) + SPERRE_FRIST_TAGE * 864e5).toISOString() : '');
  async function sperreZeile(kid) { return (await speicher().partition('sperre')).find((e) => e.rowKey === kid) || null; }
  async function sperrfristErinnern(log) {
    if (!speicherAn()) return 0; let n = 0;
    for (const e of await speicher().partition('sperre')) {
      const ab = sperreFrist(e); if (!ab || e.erinnert || new Date(jetzt()).toISOString() < ab) continue;
      const guthaben = Math.max(0, saldo(await buchungen(e.rowKey))); let abo = null; try { abo = await aboRest(e.rowKey); } catch (_) {}
      await speicher().aendern({ partitionKey: 'sperre', rowKey: e.rowKey, erinnert: heute() });
      if (!guthaben && !(abo && abo.betrag > 0)) continue;
      n++; await pushAnAlle('DienstDoc: Frist nach Sperre abgelaufen', 'Konto ' + e.rowKey.slice(0, 12) + ' ist seit ' + SPERRE_FRIST_TAGE + ' Tagen gesperrt. Bitte ' + (guthaben ? eur(guthaben) + ' Guthaben' : '') + (guthaben && abo && abo.betrag > 0 ? ' und ' : '') + (abo && abo.betrag > 0 ? eur(abo.betrag) + ' Abo-Rest' : '') + ' erstatten oder entsperren.', log || (() => {}));
    }
    return n;
  }
  async function kontoGesperrt(kid) { return (await speicher().partition('sperre')).some((e) => e.rowKey === kid); }
  // Wunsch 19.12.2026: das eigene Konto des Betreibers (im Skript als OneDrive-Konto eingetragen) wird nie gesperrt --
  // weder automatisch (Alarm, Seitenzahl, Zahlungsmittel) noch von Hand; Alarme werden trotzdem gemeldet.
  const betreiberKonto = (kid) => onedriveFrei(String(kid || '').toLowerCase());
  async function kontoSperren(kid, grund) {
    if (betreiberKonto(kid)) return; await speicher().anlegen({ partitionKey: 'sperre', rowKey: kid, art: 'sperre', betrag: 0, grund: String(grund || '').slice(0, 100), zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false }); }

  // ---------- Adresssuche/Routen ueber Azure Maps (Wunsch 18.12.2026) ----------
  // Die App schickt die bisherige Nominatim-/OSRM-Adresse; hier wird sie in eine Azure-Maps-Anfrage (Datenhaltung EU,
  // eu.atlas.microsoft.com) uebersetzt und die Antwort im alten Format zurueckgegeben. Nichts davon wird protokolliert.
  const GEO_MAPS = 'https://eu.atlas.microsoft.com';
  const geoTakt = new Map();
  function geoAdresse(f) {
    const pr = (f && f.properties) || {}, a = pr.address || {}, k = (f && f.geometry && f.geometry.coordinates) || [];
    const ad = a.adminDistricts || [], land = a.countryRegion || {};
    const adr = { road: a.streetName || undefined, house_number: a.streetNumber || undefined, postcode: a.postalCode || undefined, city: a.locality || undefined, suburb: a.neighborhood || undefined,
      county: (ad[1] && ad[1].name) || undefined, state: (ad[0] && ad[0].name) || undefined, country: land.name || undefined, country_code: land.ISO ? String(land.ISO).toLowerCase() : undefined };
    Object.keys(adr).forEach((x) => adr[x] === undefined && delete adr[x]);
    return { lat: String(k[1]), lon: String(k[0]), display_name: a.formattedAddress || [a.addressLine, [a.postalCode, a.locality].filter(Boolean).join(' ')].filter(Boolean).join(', '), address: adr, importance: pr.confidence === 'High' ? 0.9 : pr.confidence === 'Medium' ? 0.6 : 0.3, type: pr.type || '' };
  }
  // Wunsch 19.12.2026: Azure-Maps-Abfragen zaehlen (je Monat und Nutzer, ohne Adressen) -- fuer Kosten und Ausreisser.
  // Gesammelt im Speicher der Funktion, spaetestens jede Minute als Zeile in der Partition 'geozaehler' abgelegt.
  const geoZ = new Map(); let geoZLetzt = 0;
  // Wunsch 19.12.2026: zusaetzlich je App-Funktion (zweck), um zu sehen, wo am meisten verbraucht wird
  const GEO_ZWECKE = ['km', 'karte', 'standort', 'gkvsuche', 'gkvluft', 'lufttool', 'rueckwaerts', 'fahrtenbuch', 'tour', 'aed', 'pruefen'];
  const geoZweckOk = (z) => (GEO_ZWECKE.includes(String(z || '')) ? String(z) : 'sonst');
  function geoZaehlen(wer, tx, zweck) {
    const k = new Date(jetzt()).toISOString().slice(0, 7) + '|' + geoZweckOk(zweck) + '|' + String(wer).slice(0, 80), a = geoZ.get(k) || { suche: 0, route: 0 };
    a.suche += +tx.suche || 0; a.route += +tx.route || 0; geoZ.set(k, a);
  }
  async function geoZFlush(immer, log) {
    if (!geoZ.size || (!immer && jetzt() - geoZLetzt < 60000)) return;
    geoZLetzt = jetzt(); const st = speicher(); if (!st) return;
    const daten = [...geoZ.entries()]; geoZ.clear();
    for (const [k, a] of daten) {
      const monat = k.slice(0, 7), r = k.slice(8), zweck = r.slice(0, r.indexOf('|')), wer = r.slice(r.indexOf('|') + 1);
      try { await st.anlegen({ partitionKey: 'geozaehler', rowKey: monat + '-' + jetzt() + '-' + crypto.randomBytes(4).toString('hex'), art: 'geo', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: wer, status: 'ok', test: false, monat, zweck, suche: a.suche, route: a.route }); }
      catch (x) { if (log) log('Geo-Zaehler: ' + ((x && x.message) || x)); }
    }
  }
  function geoAuswerten(zeilen) {
    const mon = {}, je = {}, zw = {};
    for (const z of zeilen) {
      const zk = z.monat + '|' + (z.zweck || 'sonst'), q = zw[zk] = zw[zk] || { monat: z.monat, zweck: z.zweck || 'sonst', suche: 0, route: 0, nutzer: new Set() };
      q.suche += +z.suche || 0; q.route += +z.route || 0; q.nutzer.add(z.ref);
      const m = mon[z.monat] = mon[z.monat] || { monat: z.monat, suche: 0, route: 0, nutzer: new Set() };
      m.suche += +z.suche || 0; m.route += +z.route || 0; m.nutzer.add(z.ref);
      const kto = /^[0-9a-f]{64}$/.test(z.ref), k = z.monat + '|' + z.ref;
      const n = je[k] = je[k] || { monat: z.monat, kennung: kto ? z.ref.slice(0, 12) : (String(z.ref).startsWith('g:') ? 'Gerät ' + z.ref.slice(2, 8) : 'ohne Konto'), konto: kto, suche: 0, route: 0 };
      n.suche += +z.suche || 0; n.route += +z.route || 0;
    }
    const monate = Object.values(mon).map((m) => ({ monat: m.monat, suche: m.suche, route: m.route, nutzer: m.nutzer.size })).sort((a, b) => b.monat.localeCompare(a.monat)).slice(0, 13);
    const letzte = monate.slice(0, 2).map((m) => m.monat);
    const jeZweck = Object.values(zw).filter((q) => letzte.includes(q.monat)).map((q) => ({ monat: q.monat, zweck: q.zweck, suche: q.suche, route: q.route, nutzer: q.nutzer.size })).sort((a, b) => b.monat.localeCompare(a.monat) || (b.suche + b.route) - (a.suche + a.route));
    return { monate, jeZweck, jeNutzer: Object.values(je).filter((n) => letzte.includes(n.monat)).sort((a, b) => (b.suche + b.route) - (a.suche + a.route)).slice(0, 300) };
  }
  // Wunsch 22.12.2026: Nachweis, dass wirklich Microsoft geantwortet hat -- nur technische Kopfzeilen der Antwort, keine Adressen
  function geoBelegAus(r, pfad) {
    const k = (n) => String((r.headers && r.headers.get && r.headers.get(n)) || '').replace(/[^\w .:,+-]/g, '').slice(0, 80);
    return { dienst: 'Azure Maps', host: new URL(GEO_MAPS).hostname, art: pfad.startsWith('/route/') ? 'route' : 'suche', status: r.status, region: k('x-ms-azuremaps-region'),
      nummer: k('x-ms-request-id') || k('x-correlation-id') || k('x-ms-client-request-id'), zeit: new Date(jetzt()).toISOString() };
  }
  async function geoAnfrage(urlText, beleg) {
    const schl = env.AZURE_MAPS_SCHLUESSEL;
    if (!schl) return { status: 503, body: { status: 503, message: 'Azure Maps ist an dieser Weiterleitung nicht eingerichtet (Einrichtungsskript erneut ausführen).' } };
    let u; try { u = new URL(String(urlText || '')); } catch (_) { return { status: 400, body: { status: 400, message: 'Adresse ungültig.' } }; }
    const q = u.searchParams, hol = async (pfad, opt) => {
      const r = await holeFetch()(GEO_MAPS + pfad, Object.assign({ headers: { 'subscription-key': schl, 'Content-Type': 'application/json', 'Accept-Language': 'de-DE' } }, opt || {}));
      const j = await r.json().catch(() => null);
      if (beleg) Object.assign(beleg, geoBelegAus(r, pfad));
      if (!r.ok || !j) { const e = new Error('Azure Maps ' + r.status); e.status = r.status; throw e; }
      return j;
    };
    const zahl = (x) => { const n = Number(x); return Number.isFinite(n) ? n : NaN; };
    if (u.hostname === 'nominatim.openstreetmap.org' && u.pathname === '/search') {
      // Azure Maps erlaubt neben „query“ nur top, bbox, coordinates und view; ein zusaetzliches countryRegion ergibt 400 (gemeldet 27.12.2026).
      // Das Land steht deshalb im Suchtext, und Treffer aus anderen Laendern (Elsass) fallen danach heraus.
      const anzahl = Math.min(10, Math.max(1, +q.get('limit') || 1)), cc = String(q.get('countrycodes') || '').toUpperCase().split(',').filter(Boolean);
      const p = new URLSearchParams({ 'api-version': '2025-01-01', top: String(cc.length ? Math.max(5, anzahl) : anzahl) });
      if (q.get('postalcode')) { p.set('postalCode', q.get('postalcode').slice(0, 10)); p.set('countryRegion', 'DE'); }
      else { const t = String(q.get('q') || '').slice(0, 200); p.set('query', cc.length === 1 && cc[0] === 'DE' && !/deutschland|germany/i.test(t) ? t + ', Deutschland' : t); }
      const vb = String(q.get('viewbox') || '').split(',').map(zahl);
      if (vb.length === 4 && vb.every(Number.isFinite)) {
        const [x1, y1, x2, y2] = vb;
        if (q.get('bounded') === '1') p.set('bbox', [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)].join(','));
        else p.set('coordinates', ((x1 + x2) / 2).toFixed(5) + ',' + ((y1 + y2) / 2).toFixed(5));
      }
      const j = await hol('/geocode?' + p.toString());
      return { status: 200, tx: { suche: 1 }, body: (j.features || []).filter((f) => f.geometry && Array.isArray(f.geometry.coordinates)).map(geoAdresse).filter((a) => !cc.length || !a.address.country_code || cc.includes(a.address.country_code.toUpperCase())).slice(0, anzahl) };
    }
    if (u.hostname === 'nominatim.openstreetmap.org' && u.pathname === '/reverse') {
      const lat = zahl(q.get('lat')), lon = zahl(q.get('lon'));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { status: 400, body: { error: 'lat/lon fehlt' } };
      const j = await hol('/reverseGeocode?api-version=2025-01-01&coordinates=' + lon.toFixed(6) + ',' + lat.toFixed(6));
      const f = (j.features || [])[0];
      return { status: 200, tx: { suche: 1 }, body: f ? Object.assign(geoAdresse(f), { lat: String(lat), lon: String(lon) }) : { error: 'Unable to geocode' } };
    }
    const osrm = /^\/(routed-foot\/)?(route|table)\/v1\/driving\/([-0-9.,;]+)$/.exec(u.pathname);
    if (osrm && (u.hostname === 'router.project-osrm.org' || u.hostname === 'routing.openstreetmap.de')) {
      const fuss = !!osrm[1] || u.hostname === 'routing.openstreetmap.de', pkt = osrm[3].split(';').map((t) => t.split(',').map(zahl));
      if (pkt.length < 2 || pkt.length > 25 || pkt.some((x) => x.length !== 2 || !x.every(Number.isFinite))) return { status: 400, body: { code: 'InvalidQuery' } };
      const modus = fuss ? 'pedestrian' : 'car';
      if (osrm[2] === 'table') {
        if (pkt.length > 10) return { status: 400, body: { code: 'TooBig' } };
        const mp = { type: 'MultiPoint', coordinates: pkt };
        const j = await hol('/route/matrix/sync/json?api-version=1.0&travelMode=' + modus, { method: 'POST', body: JSON.stringify({ origins: mp, destinations: mp }) });
        const m = j.matrix || [], z = (f) => m.map((reihe) => reihe.map((c) => (c && c.response && c.response.routeSummary ? f(c.response.routeSummary) : null)));
        return { status: 200, tx: { route: Math.ceil(pkt.length * pkt.length / 4) }, body: { code: 'Ok', durations: z((s) => s.travelTimeInSeconds), distances: z((s) => s.lengthInMeters) } };
      }
      const voll = q.get('overview') === 'full', alt = q.get('alternatives') === 'true';
      const p = new URLSearchParams({ 'api-version': '1.0', travelMode: modus, query: pkt.map(([lo, la]) => la.toFixed(6) + ',' + lo.toFixed(6)).join(':'), routeRepresentation: voll ? 'polyline' : 'summaryOnly' });
      if (alt && pkt.length === 2) p.set('maxAlternatives', '2');
      const j = await hol('/route/directions/json?' + p.toString());
      const routen = (j.routes || []).map((r) => {
        const o = { distance: (r.summary && r.summary.lengthInMeters) || 0, duration: (r.summary && r.summary.travelTimeInSeconds) || 0, weight: (r.summary && r.summary.travelTimeInSeconds) || 0,
          legs: (r.legs || []).map((l) => ({ distance: (l.summary && l.summary.lengthInMeters) || 0, duration: (l.summary && l.summary.travelTimeInSeconds) || 0, steps: [] })) };
        if (voll) o.geometry = { type: 'LineString', coordinates: [].concat(...(r.legs || []).map((l) => (l.points || []).map((x) => [x.longitude, x.latitude]))) };
        return o;
      });
      return { status: 200, tx: { route: 1 }, body: routen.length ? { code: 'Ok', routes: routen, waypoints: pkt.map((x) => ({ location: x })) } : { code: 'NoRoute', routes: [] } };
    }
    return { status: 400, body: { status: 400, message: 'Diese Adresse wird nicht weitergeleitet.' } };
  }

  // Wunsch 01.01.2027: Der Weg ohne Azure Maps (Alpha, Schalter „Adresssuche über Azure Maps“ aus) laeuft auch ueber diesen Server. Nominatim
  // und OSRM sehen damit nur noch den Server, nie Handy, IP-Adresse oder Zugangscode. Regeln von OpenStreetMap: hoechstens eine Anfrage je
  // Sekunde fuer ALLE Nutzer zusammen, eigene Kennung, gleiche Anfragen nicht wiederholen. Zwischenspeicher nur im Arbeitsspeicher (1 Stunde),
  // kein Protokoll. Nur bekannte Pfade und Angaben, die Adresse wird neu zusammengesetzt.
  const OSM_ERLAUBT = {
    'nominatim.openstreetmap.org': { pfad: /^\/(search|reverse)$/, felder: ['format', 'limit', 'q', 'country', 'countrycodes', 'postalcode', 'addressdetails', 'viewbox', 'bounded', 'lat', 'lon', 'zoom'] },
    'router.project-osrm.org': { pfad: /^\/(route|table)\/v1\/driving\/[-0-9.,;]{5,600}$/, felder: ['overview', 'geometries', 'alternatives', 'annotations'] },
    'routing.openstreetmap.de': { pfad: /^\/routed-foot\/route\/v1\/driving\/[-0-9.,;]{5,600}$/, felder: ['overview', 'geometries', 'alternatives'] } };
  const osmMerk = new Map(), osmReihe = {};
  async function geoOsm(urlText) {
    let u; try { u = new URL(String(urlText || '')); } catch (_) { return { status: 400, body: { status: 400, message: 'Adresse ungültig.' } }; }
    const e = u.protocol === 'https:' && !u.port && !u.username && OSM_ERLAUBT[u.hostname];
    if (!e || !e.pfad.test(u.pathname)) return { status: 400, body: { status: 400, message: 'Diese Adresse wird nicht weitergeleitet.' } };
    const p = new URLSearchParams(); for (const f of e.felder) if (u.searchParams.has(f)) p.set(f, u.searchParams.get(f).slice(0, 200));
    if (u.hostname === 'nominatim.openstreetmap.org') p.set('format', 'json');
    const ziel = 'https://' + u.hostname + u.pathname + '?' + p.toString(), m = osmMerk.get(ziel);
    if (m && jetzt() - m.t < 3600e3) return { status: 200, body: m.body };
    const r = osmReihe[u.hostname] = osmReihe[u.hostname] || { n: 0, kette: Promise.resolve(), letzte: 0 };
    if (r.n >= 15) return { status: 429, body: { status: 429, message: 'OpenStreetMap ist gerade ausgelastet, bitte kurz warten.' } };
    r.n++;
    const dran = r.kette.then(async () => { const w = r.letzte + 1100 - jetzt(); if (w > 0) await schlafen(w); r.letzte = jetzt(); }); r.kette = dran.catch(() => {});
    try {
      await dran;
      const a = await holeFetch()(ziel, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json', 'Accept-Language': 'de', 'User-Agent': 'DienstDoc/1.0 (+https://dienstdoc.de; support@dienstdoc.de)' } });
      const body = await a.json().catch(() => null);
      if (a.status === 429 || a.status >= 500) return { status: a.status === 429 ? 429 : 503, body: { status: a.status, message: 'OpenStreetMap antwortet gerade nicht (' + a.status + ').' } };
      if (!a.ok || body === null) return { status: a.ok ? 502 : 400, body: body || { status: a.status, message: 'OpenStreetMap: keine brauchbare Antwort (' + a.status + ').' } };
      for (const [k, x] of osmMerk) if (jetzt() - x.t >= 3600e3 || osmMerk.size >= 500) osmMerk.delete(k); else break;
      osmMerk.set(ziel, { t: jetzt(), body }); return { status: 200, body };
    } catch (_) { return { status: 503, body: { status: 503, message: 'OpenStreetMap ist nicht erreichbar.' } }; }
    finally { r.n--; }
  }
  // Wunsch 22.12.2026: Microsofts eigener Zaehler des Azure-Maps-Kontos (Azure Monitor, Metrik „Usage“) -- unabhaengig von
  // unserem Code. Die Funktion liest ihn mit ihrer verwalteten Identitaet (Rolle „Monitoring Reader“ nur auf dem Karten-Konto).
  const ARM = 'https://management.azure.com';
  async function identitaetToken(ziel) {
    if (!env.IDENTITY_ENDPOINT || !env.IDENTITY_HEADER) return '';
    const r = await holeFetch()(env.IDENTITY_ENDPOINT + '?api-version=2019-08-01&resource=' + encodeURIComponent(ziel), { headers: { 'X-IDENTITY-HEADER': env.IDENTITY_HEADER } });
    const j = await r.json().catch(() => null);
    return (r.ok && j && j.access_token) || '';
  }
  async function betreiberKartenBeleg(log) {
    const id = String(env.AZURE_MAPS_RESSOURCE || '');
    if (!/^\/subscriptions\/[0-9a-f-]{36}\/resourceGroups\/[\w.()-]{1,90}\/providers\/Microsoft\.Maps\/accounts\/[\w-]{1,98}$/i.test(id)) return { ok: false, fehlt: 'skript' };
    try {
      const token = await identitaetToken(ARM + '/');
      if (!token) return { ok: false, fehlt: 'skript' };
      const bis = new Date(jetzt()), von = new Date(jetzt() - 24 * 3600 * 1000), iso = (d) => d.toISOString().slice(0, 19) + 'Z';
      const p = new URLSearchParams({ 'api-version': '2023-10-01', metricnames: 'Usage', aggregation: 'Count', interval: 'PT5M', timespan: iso(von) + '/' + iso(bis), '$filter': "ApiCategory eq '*' and ApiName eq '*'", top: '50' });
      const r = await holeFetch()(ARM + id + '/providers/Microsoft.Insights/metrics?' + p.toString(), { headers: { Authorization: 'Bearer ' + token } });
      const j = await r.json().catch(() => null);
      if (r.status === 401 || r.status === 403) return { ok: false, fehlt: 'rolle' };
      if (!r.ok || !j) return { ok: false, fehler: 'Azure Monitor antwortet mit HTTP ' + r.status };
      const zeilen = []; let letzte = '';
      for (const t of ((j.value || [])[0] || {}).timeseries || []) {
        const f = {}; for (const m of t.metadatavalues || []) f[String((m.name && m.name.value) || '').toLowerCase()] = String(m.value || '');
        let n = 0; for (const d of t.data || []) if (+d.count > 0) { n += +d.count; if (String(d.timeStamp) > letzte) letzte = String(d.timeStamp); }
        if (n) zeilen.push({ bereich: (f.apicategory || '').slice(0, 40), name: (f.apiname || '').slice(0, 60), anzahl: n });
      }
      zeilen.sort((a, b) => b.anzahl - a.anzahl);
      const istRoute = (z) => /route/i.test(z.bereich + ' ' + z.name);
      return { ok: true, stunden: 24, route: zeilen.filter(istRoute).reduce((a, z) => a + z.anzahl, 0), suche: zeilen.filter((z) => !istRoute(z)).reduce((a, z) => a + z.anzahl, 0), letzte, zeilen: zeilen.slice(0, 12) };
    } catch (x) { log('Kartenbeleg: ' + ((x && x.message) || x)); return { ok: false, fehler: 'Azure Monitor nicht erreichbar' }; }
  }

  // ---------- Alarm (Wunsch 17.12.2026) ----------
  // Ein Kontoschluessel fragt etwas ab, was die App nie tut (unbekannter Pfad, fremder Auftrag): Eintrag "alarm",
  // Konto gesperrt (der Betreiber entsperrt es in der Statistik), Push-Nachricht an die Geraete des Betreibers.
  // Web Push (RFC 8291/8292) ohne Zusatzpaket; der VAPID-Schluessel entsteht beim ersten Gebrauch im Speicher.
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const b64uLesen = (x) => Buffer.from(String(x || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const PUSH_DIENSTE = /^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)\//i;
  async function vapid() {
    const alt = (await speicher().partition('vapid')).find((e) => e.rowKey === 'k');
    if (alt && alt.ref) { const jwk = JSON.parse(alt.ref); return { jwk, oeffentlich: b64u(Buffer.concat([Buffer.from([4]), b64uLesen(jwk.x), b64uLesen(jwk.y)])) }; }
    const jwk = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
    await speicher().anlegen({ partitionKey: 'vapid', rowKey: 'k', art: 'vapid', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: JSON.stringify(jwk), status: 'ok', test: false });
    return vapid();   // legen zwei gleichzeitig an, gilt der gespeicherte
  }
  function pushVerschluesseln(abo, text) {
    const ua = b64uLesen(abo.keys.p256dh), auth = b64uLesen(abo.keys.auth);
    const ecdh = crypto.createECDH('prime256v1'), asPub = ecdh.generateKeys(), geteilt = ecdh.computeSecret(ua);
    const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest(), eins = Buffer.from([1]);
    const ikm = hmac(hmac(auth, geteilt), Buffer.concat([Buffer.from('WebPush: info\0'), ua, asPub, eins]));
    const salz = crypto.randomBytes(16), prk = hmac(salz, ikm);
    const cek = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), eins])).subarray(0, 16);
    const nonce = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), eins])).subarray(0, 12);
    const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
    const inhalt = Buffer.concat([c.update(Buffer.concat([Buffer.from(String(text), 'utf8'), Buffer.from([2])])), c.final(), c.getAuthTag()]);
    const kopf = Buffer.alloc(21); salz.copy(kopf, 0); kopf.writeUInt32BE(4096, 16); kopf[20] = asPub.length;
    return Buffer.concat([kopf, asPub, inhalt]);
  }
  async function pushSenden(abo, text) {
    const v = await vapid(), aud = new URL(abo.endpoint).origin;
    const kj = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })), nj = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:' + (env.PUSH_KONTAKT || 'alarm@dienstdoc.de') }));
    const sig = crypto.sign('sha256', Buffer.from(kj + '.' + nj), { key: crypto.createPrivateKey({ key: v.jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
    return holeFetch()(abo.endpoint, { method: 'POST', body: pushVerschluesseln(abo, text), headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high',
      Authorization: 'vapid t=' + kj + '.' + nj + '.' + b64u(sig) + ', k=' + v.oeffentlich } });
  }
  async function pushAnAlle(titel, text, log) {
    let n = 0;
    for (const a of await speicher().partition('push')) {
      try {
        const r = await pushSenden(JSON.parse(a.ref), JSON.stringify({ titel, text, ziel: 'statistik' }));
        if (r && (r.status === 404 || r.status === 410)) await speicher().loeschen('push', a.rowKey); else if (r && r.status < 300) n++;
      } catch (e) { log('Push: ' + ((e && e.message) || e)); }
    }
    return n;
  }
  async function alarm(kid, grund, log, sperren) {
    const zeit = new Date(jetzt()).toISOString();
    await speicher().anlegen({ partitionKey: 'alarm', rowKey: zeit.replace(/[^0-9]/g, '') + '-' + crypto.randomBytes(3).toString('hex'), art: 'alarm', betrag: 0, zeit, seiten: 0, ref: kid, grund: String(grund).slice(0, 200), gesperrt: !!sperren, status: 'ok', test: false });
    if (sperren && !(await kontoGesperrt(kid))) await kontoSperren(kid, 'Alarm: ' + String(grund).slice(0, 80));
    log('ALARM Konto ' + kid.slice(0, 12) + ': ' + grund + (sperren ? ' (gesperrt)' : ''));
    await pushAnAlle('DienstDoc-Alarm', 'Konto ' + kid.slice(0, 12) + ': ' + grund + (sperren ? ' – Konto gesperrt.' : ''), log);
  }
  async function alarmeListe() {
    const sp = new Set((await speicher().partition('sperre')).map((e) => e.rowKey));
    return (await speicher().partition('alarm')).sort((a, b) => String(b.zeit).localeCompare(String(a.zeit))).slice(0, 50)
      .map((e) => ({ zeit: e.zeit, kennung: String(e.ref).slice(0, 12), grund: e.grund || '', gesperrt: sp.has(e.ref) }));
  }
  async function betreiberPush(d, log) {
    const v = await vapid();
    if (d.abo) {
      const a = d.abo, ep = String(a.endpoint || '');
      if (!PUSH_DIENSTE.test(ep) || !a.keys || b64uLesen(a.keys.p256dh).length !== 65 || b64uLesen(a.keys.auth).length !== 16) return { ok: false, message: 'Push-Anmeldung ungültig.' };
      await speicher().ersetzen({ partitionKey: 'push', rowKey: crypto.createHash('sha256').update(ep).digest('hex').slice(0, 32), art: 'push', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0,
        ref: JSON.stringify({ endpoint: ep, keys: { p256dh: a.keys.p256dh, auth: a.keys.auth } }), status: 'ok', test: false });
    }
    if (d.abmelden) await speicher().loeschen('push', crypto.createHash('sha256').update(String(d.abmelden)).digest('hex').slice(0, 32));
    const gesendet = d.test ? await pushAnAlle('DienstDoc-Alarm (Test)', 'So sieht ein Alarm aus. Es ist nichts passiert.', log) : undefined;
    return { ok: true, oeffentlich: v.oeffentlich, geraete: (await speicher().partition('push')).length, gesendet };
  }
  async function sepaGesperrt(kid) { return (await speicher().partition('zm')).some((z) => z.sperre && zmKonten(z).includes(kid)); }
  // vor der Gutschrift: erstatten statt gutschreiben?
  async function zahlungPruefen(kid, typ, fp) {
    const z = fp ? await zmMerken(typ, fp, kid) : null;
    if (z && z.sperre === 'voll') { await kontoSperren(kid, 'Zahlungsmittel gesperrt'); return { erstatten: true, z }; }
    if (z && z.sperre === 'sepa' && typ === 'iban') return { erstatten: true, z };
    if (await kontoGesperrt(kid)) return { erstatten: true, z };
    return { erstatten: false, z };
  }
  // offene Rueckbuchungen anderer Konten mit demselben Zahlungsmittel (Karte/PayPal) aus der neuen Zahlung ausgleichen
  async function verrechnen(kid, z, verfuegbar, test) {
    if (!z || z.typ === 'iban') return;   // SEPA koennte wieder zurueckgebucht werden
    let rest = verfuegbar;
    for (const alt of z.konten) {
      if (alt === kid || rest <= 0) continue;
      const offen = -saldo(await buchungen(alt));
      if (offen <= 0) continue;
      const x = Math.min(rest, offen), id = 'g-' + zahlRef('vr|' + kid + '|' + alt + '|' + jetzt() + '|' + crypto.randomBytes(4).toString('hex'));
      await rueckbuchen(alt, id, x, test, 'verrechnung');
      await rueckbuchen(kid, id, -x, test, 'verrechnung');
      rest -= x;
    }
  }
  async function erstattetMerken(ref) { await speicher().anlegen({ partitionKey: 'erstattet', rowKey: ref, art: 'erstattet', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false }); }
  async function schonErstattet(ref) { return (await speicher().partition('erstattet')).some((e) => e.rowKey === ref); }
  async function stripeErstatten(pi, log) {
    await erstattetMerken(zahlRef(pi));   // vorher merken: der Erstattungs-Webhook darf nichts abziehen
    const r = await holeFetch()(STRIPE + '/v1/refunds', { method: 'POST', headers: { 'Authorization': 'Bearer ' + env.STRIPE_GEHEIM, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2024-06-20' }, body: formular({ payment_intent: pi, metadata: { grund: 'gesperrt' } }) });
    if (!r.ok) log('Stripe: Erstattung fehlgeschlagen (' + r.status + ')');
    return r.ok;
  }

  // ---------- automatisch aufladen (Wunsch 03.12.2026) ----------
  // Partition 'auto', rowKey = Konto: Stripe-Kunde (anonym), hinterlegte Karte, Betrag, an/aus, Hinweis fuer die App.
  // Ausgeloest, wenn das Guthaben fuer den naechsten Brief nicht reicht: Abbuchung ohne den Nutzer (off_session).
  // Verlangt die Bank eine Bestaetigung (3-D Secure) oder lehnt ab -> aus, mit Hinweis in der App.
  const autoMin = () => ganz(env.AUTO_AB_CENT, 2500);
  async function stripeAnfrage(pfad, methode, inhalt, anfrageId) {
    const kopf = { 'Authorization': 'Bearer ' + env.STRIPE_GEHEIM, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2024-06-20' };
    if (anfrageId) kopf['Idempotency-Key'] = anfrageId;   // Wiederholung -> keine doppelte Erstattung
    const r = await holeFetch()(STRIPE + pfad, { method: methode, headers: kopf, body: methode === 'GET' ? undefined : formular(inhalt || {}) });
    const j = await r.json().catch(() => null);
    return { ok: r.ok, status: r.status, j };
  }
  async function autoLesen(kid) {
    const e = (await speicher().partition('auto')).find((x) => x.rowKey === kid);
    if (!e) return null;
    return { an: !!e.an, betrag: +e.betrag || 0, betragNeu: +e.betragNeu || 0, kunde: e.kunde || '', pm: e.pm || '', karte: e.karte || '', hinweis: e.hinweis || '', laeuft: e.laeuft || '',
      art: e.art2 || (e.vault ? 'paypal' : 'karte'), vault: e.vault || '', ppSetup: e.ppSetup || '', payer: e.payer || '' };
  }
  async function autoSchreiben(kid, a) {
    await speicher().loeschen('auto', kid);
    await speicher().anlegen({ partitionKey: 'auto', rowKey: kid, art: 'auto', betrag: +a.betrag || 0, betragNeu: +a.betragNeu || 0, an: !!a.an, kunde: a.kunde || '', pm: a.pm || '', karte: a.karte || '', hinweis: a.hinweis || '', laeuft: a.laeuft || '', zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: testmodus(),
      art2: a.art || '', vault: a.vault || '', ppSetup: a.ppSetup || '', payer: a.payer || '' });
  }
  const autoFuerApp = (a) => a ? { an: a.an, betrag: a.betrag, karte: a.karte, hinweis: a.hinweis, art: a.art || 'karte' } : { an: false, betrag: 0, karte: '', hinweis: '', art: '' };
  // Wunsch 09.12.2026: automatisch aufladen auch mit PayPal (PayPal-Konto im PayPal-Tresor hinterlegt, Abbuchung ohne Rueckfrage)
  async function paypalAutoAufladen(kid, a, log, anlass) {
    const p = await paypalAnfrage('/v2/checkout/orders', 'POST', {
      intent: 'CAPTURE',
      purchase_units: [{ custom_id: kid, description: 'Guthaben Briefversand (automatisch)', amount: { currency_code: 'EUR', value: (a.betrag / 100).toFixed(2) } }],
      payment_source: { paypal: { vault_id: a.vault, stored_credential: { payment_initiator: 'MERCHANT', usage: 'SUBSEQUENT', usage_pattern: 'UNSCHEDULED_POSTPAID' } } }
    }, 'auto-' + kid.slice(0, 16) + '-' + Math.floor(jetzt() / 60000));
    let fertig = p.ok && p.j && p.j.status === 'COMPLETED' ? p.j : null;
    if (!fertig && p.ok && p.j && p.j.id && (p.j.status === 'APPROVED' || p.j.status === 'CREATED')) {
      const c = await paypalAnfrage('/v2/checkout/orders/' + p.j.id + '/capture', 'POST', {}, 'erfassen-' + p.j.id);
      if (c.ok && c.j && c.j.status === 'COMPLETED') fertig = c.j;
    }
    const cap = fertig && ((((fertig.purchase_units || [])[0] || {}).payments || {}).captures || []).find((x) => x.status === 'COMPLETED');
    if (!cap) {
      const code = (p.j && (p.j.name || (p.j.details && p.j.details[0] && p.j.details[0].issue))) || (p.j && p.j.status) || '';
      log('PayPal: automatisches Aufladen fehlgeschlagen (' + p.status + ' ' + code + ')');
      if (p.j && p.j.status === 'PENDING') { await autoSchreiben(kid, Object.assign({}, a, { laeuft: '' })); return false; }
      await autoSchreiben(kid, Object.assign({}, a, { an: false, laeuft: '', hinweis: 'abgelehnt' }));
      return false;
    }
    const betrag = Math.round(parseFloat(cap.amount && cap.amount.value) * 100) || a.betrag;
    const test = env.PAYPAL_MODUS !== 'live';
    const pr = await zahlungPruefen(kid, 'paypal', a.payer || '');
    if (pr.erstatten) {
      await paypalAnfrage('/v2/payments/captures/' + cap.id + '/refund', 'POST', {}, 'erstatten-' + cap.id);
      await speicher().anlegen({ partitionKey: kid, rowKey: 'z-' + zahlRef(fertig.id), art: 'zahlung-erstattet', betrag: 0, gesperrt: betrag, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test });
      await autoSchreiben(kid, Object.assign({}, a, { an: false, laeuft: '', hinweis: 'gesperrt' }));
      return false;
    }
    if (await speicher().anlegen({ partitionKey: kid, rowKey: 'p-' + zahlRef(fertig.id), art: 'aufladung', betrag, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test, auto: true, pp: String(cap.id || '') })) await verrechnen(kid, pr.z, betrag, test);
    await autoSchreiben(kid, Object.assign({}, a, { laeuft: '', hinweis: '' }));
    return true;
  }
  // liefert true, wenn gutgeschrieben wurde
  async function autoAufladen(kid, log, anlass) {
    const a = await autoLesen(kid);
    if (!a || !a.an || !(a.betrag >= autoMin())) return false;
    if (a.art === 'paypal' ? !a.vault || !paypalAn() : !a.pm || !a.kunde) return false;
    if (a.laeuft && jetzt() - Date.parse(a.laeuft) < 10 * 60000) return false;   // gerade schon versucht
    if (await kontoGesperrt(kid)) return false;
    await autoSchreiben(kid, Object.assign({}, a, { laeuft: new Date(jetzt()).toISOString() }));
    if (a.art === 'paypal') return paypalAutoAufladen(kid, a, log, anlass);
    const r = await stripeAnfrage('/v1/payment_intents', 'POST', {
      amount: a.betrag, currency: 'eur', customer: a.kunde, payment_method: a.pm, off_session: 'true', confirm: 'true',
      payment_method_types: ['card'], description: 'Guthaben Briefversand (automatisch)', metadata: { konto: kid, auto: '1', anlass: anlass || '' }
    });
    const pi = r.j && (r.j.id || (r.j.error && r.j.error.payment_intent && r.j.error.payment_intent.id));
    if (r.ok && r.j && r.j.status === 'succeeded') {
      if (await autoGutschreiben(kid, r.j.id, a.betrag, !r.j.livemode, log)) { await autoSchreiben(kid, Object.assign({}, a, { laeuft: '', hinweis: '' })); return true; }
      await autoSchreiben(kid, Object.assign({}, a, { laeuft: '' }));
      return false;
    }
    if (r.ok && r.j && r.j.status === 'processing') return false;   // kommt per Webhook
    const code = r.j && r.j.error && (r.j.error.code || r.j.error.decline_code) || '';
    log('Stripe: automatisches Aufladen fehlgeschlagen (' + r.status + ' ' + code + ')');
    await autoSchreiben(kid, Object.assign({}, a, { an: false, laeuft: '', hinweis: code === 'authentication_required' ? 'bestaetigen' : 'abgelehnt' }));
    return false;
  }
  async function autoGutschreiben(kid, pi, betrag, test, log) {
    const ref = zahlRef(pi);
    // Zahlungsmittel/Sperre wie bei jeder Zahlung pruefen
    const p = await stripeAnfrage('/v1/payment_intents/' + encodeURIComponent(pi) + '?expand[]=payment_method', 'GET');
    const fp = p.j && p.j.payment_method && p.j.payment_method.card && p.j.payment_method.card.fingerprint;
    const pr = await zahlungPruefen(kid, 'karte', fp || '');
    if (pr.erstatten) {
      await stripeErstatten(pi, log);
      await speicher().anlegen({ partitionKey: kid, rowKey: 'z-' + ref, art: 'zahlung-erstattet', betrag: 0, gesperrt: betrag, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test });
      return false;
    }
    if (await speicher().anlegen({ partitionKey: kid, rowKey: 'a-' + ref, art: 'aufladung', betrag, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test, auto: true })) await verrechnen(kid, pr.z, betrag, test);
    return true;
  }

  async function autoEingerichtet(s, log) {
    const kid = String((s.metadata && s.metadata.konto) || s.client_reference_id || '');
    if (!/^[0-9a-f]{64}$/.test(kid) || !s.setup_intent) return { status: 200, body: 'ohne Konto' };
    try {
      const si = await stripeAnfrage('/v1/setup_intents/' + encodeURIComponent(typeof s.setup_intent === 'string' ? s.setup_intent : s.setup_intent.id) + '?expand[]=payment_method', 'GET');
      const pm = si.j && si.j.payment_method;
      if (!si.ok || !pm || !pm.id) { log('Stripe: Einrichtung nicht abrufbar (' + si.status + ')'); return { status: 500, body: 'spaeter erneut' }; }
      const a = (await autoLesen(kid)) || {};
      const pr = await zahlungPruefen(kid, 'karte', (pm.card && pm.card.fingerprint) || '');
      if (pr.erstatten) {   // gesperrte Karte oder gesperrtes Konto: nicht einschalten
        await stripeAnfrage('/v1/payment_methods/' + encodeURIComponent(pm.id) + '/detach', 'POST', {});
        await autoSchreiben(kid, Object.assign({}, a, { an: false, pm: '', karte: '', hinweis: 'gesperrt' }));
        return { status: 200, body: 'gesperrt' };
      }
      if (a.pm && a.pm !== pm.id) await stripeAnfrage('/v1/payment_methods/' + encodeURIComponent(a.pm) + '/detach', 'POST', {});   // alte Karte entfernen
      if (a.vault) await paypalAnfrage('/v3/vault/payment-tokens/' + encodeURIComponent(a.vault), 'DELETE');   // vorher PayPal -> Freigabe entfernen
      const betrag = ganz(s.metadata && s.metadata.auto, 0) || a.betragNeu || a.betrag;
      const karte = pm.card ? String(pm.card.brand || 'Karte').replace(/^./, (c) => c.toUpperCase()) + ' •••• ' + String(pm.card.last4 || '') : 'Karte';
      await autoSchreiben(kid, Object.assign({}, a, { an: true, art: 'karte', vault: '', payer: '', pm: pm.id, kunde: a.kunde || s.customer || '', karte, betrag, betragNeu: 0, hinweis: '', laeuft: '' }));
      // reicht das Guthaben schon jetzt nicht fuer einen Brief -> gleich aufladen
      // Wunsch 13.12.2026: beim Einrichten nicht gleich aufladen -- erst wenn ein Brief das Guthaben unter 0 € braechte
      return { status: 200, body: 'ok' };
    } catch (_) { log('Stripe: Einrichtung fehlgeschlagen'); return { status: 500, body: 'spaeter erneut' }; }
  }

  // ---------- Rueckbuchungen (Wunsch 03.12.2026) ----------
  // SEPA-Ruecklastschrift (bis 8 Wochen), Karten-Reklamation, PayPal-Konflikt/-Rueckbuchung und Erstattungen durch den
  // Betreiber ziehen das Guthaben wieder ab -- notfalls ins Minus; mit negativem Guthaben lehnt /v3 jeden Brief ab
  // (402), bis wieder aufgeladen ist. Jede Rueckbuchung wird hoechstens einmal gebucht (rowKey aus der Vorgangsnummer);
  // gewinnt der Betreiber den Streitfall, wird der Betrag wieder gutgeschrieben (nur wenn vorher abgezogen).
  async function rueckbuchen(kid, rk, betrag, test, art) {
    // Wunsch 18.12.2026: Push an den Betreiber bei jeder Rueckbuchung (nicht bei Erstattungen durch ihn selbst)
    if ((art || 'rueckbuchung') === 'rueckbuchung' && !test) pushAnAlle('DienstDoc-Hinweis', 'Rückbuchung Konto ' + kid.slice(0, 12) + ': ' + (Math.abs(+betrag || 0) / 100).toFixed(2).replace('.', ',') + ' €', () => {}).catch(() => {});
    return speicher().anlegen({ partitionKey: kid, rowKey: rk, art: art || 'rueckbuchung', betrag, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: !!test });
  }
  async function wiederGutschreiben(kid, rkAbzug, rkNeu, betrag, test) {
    const liste_ = await speicher().partition(kid);
    if (!liste_.some((e) => e.rowKey === rkAbzug)) return false;
    return rueckbuchen(kid, rkNeu, betrag, test, 'rueckbuchung-aufgehoben');
  }
  async function stripeRueckbuchung(ev, o, log) {
    const pi = typeof o.payment_intent === 'string' ? o.payment_intent : (o.payment_intent && o.payment_intent.id);
    if (!pi || !o.id) return { status: 200, body: 'ohne Zahlung' };
    let kid = '', pm = {};
    try {
      const r = await holeFetch()(STRIPE + '/v1/payment_intents/' + encodeURIComponent(pi) + '?expand[]=payment_method', { method: 'GET', headers: { 'Authorization': 'Bearer ' + env.STRIPE_GEHEIM, 'Stripe-Version': '2024-06-20' } });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) { log('Stripe: Zahlung zur Rueckbuchung nicht abrufbar (' + r.status + ')'); return { status: 500, body: 'spaeter erneut' }; }
      kid = String((j.metadata && j.metadata.konto) || '');
      pm = (j.payment_method && typeof j.payment_method === 'object') ? j.payment_method : {};
    } catch (_) { return { status: 500, body: 'spaeter erneut' }; }
    if (!/^[0-9a-f]{64}$/.test(kid)) return { status: 200, body: 'ohne Konto' };   // keine Guthaben-Zahlung
    if (ev.type === 'charge.refunded' && await schonErstattet(zahlRef(pi))) return { status: 200, body: 'selbst erstattet' };   // gesperrte Zahlung, nie gutgeschrieben
    try {
      if (ev.type === 'charge.dispute.created') {
        // Zahlungsmittel merken (Verrechnung mit der naechsten Zahlung derselben Karte); IBAN nach Ruecklastschrift: kein SEPA mehr
        const fpI = pm.sepa_debit && pm.sepa_debit.fingerprint, fpK = pm.card && pm.card.fingerprint;
        const z = await zmMerken(fpI ? 'iban' : 'karte', fpI || fpK, kid);
        if (z && z.typ === 'iban' && z.sperre !== 'voll') await zmSperren(z.rowKey, 'sepa');
      }
      if (ev.type === 'charge.dispute.created') {
        let b = ganz(o.amount, 0);
        const liste_ = await speicher().partition(kid), piRef = zahlRef(pi);
        const v = liste_.find((e) => e.art === 'sepa-vorgemerkt' && e.pi === piRef);
        if (v && b && !liste_.some((e) => e.rowKey === 'f-' + v.rowKey.slice(2) || e.rowKey === 'x-' + v.rowKey.slice(2))) {
          await speicher().anlegen({ partitionKey: kid, rowKey: 'x-' + v.rowKey.slice(2), art: 'sepa-vormerkung-aufgehoben', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: !o.livemode });
          b = Math.max(0, b - (+v.gesperrt || 0));   // der vorgemerkte Teil war nie verfuegbar
        }
        if (b) await rueckbuchen(kid, 'r-' + zahlRef(o.id), -b, !o.livemode);
      } else if (ev.type === 'charge.dispute.closed') {
        const b = ganz(o.amount, 0);
        if (b && (o.status === 'won' || o.status === 'warning_closed')) await wiederGutschreiben(kid, 'r-' + zahlRef(o.id), 'w-' + zahlRef(o.id), b, !o.livemode);
      } else {
        // Erstattung (z. B. Auszahlung bei Kuendigung): amount_refunded ist die Summe aller Erstattungen dieser Zahlung
        const gesamt = ganz(o.amount_refunded, 0), ref = zahlRef(o.id);
        const schon = (await speicher().partition(kid)).filter((e) => e.art === 'erstattung' && String(e.rowKey).startsWith('e-' + ref)).reduce((x, e) => x - (+e.betrag || 0), 0);
        if (gesamt > schon) await rueckbuchen(kid, 'e-' + ref + '-' + gesamt, -(gesamt - schon), !o.livemode, 'erstattung');
      }
      return { status: 200, body: 'ok' };
    } catch (_) { log('Stripe: Rueckbuchung fehlgeschlagen'); return { status: 500, body: 'spaeter erneut' }; }
  }

  // ---------- /paypal/webhook ----------
  // Echtheit prueft PayPal selbst (verify-webhook-signature mit der Webhook-ID aus PAYPAL_WEBHOOK_ID).
  async function paypalWebhook(request, context) {
    const log = logVon(context);
    if (!paypalAn() || !env.PAYPAL_WEBHOOK_ID) return { status: 404, body: 'nicht eingerichtet' };
    const roh = await request.text();
    let ev = null; try { ev = JSON.parse(roh); } catch (_) {}
    if (!ev || !ev.event_type || !ev.resource) return { status: 400, body: 'ungueltig' };
    const h = (n) => request.headers.get(n) || '';
    const v = await paypalAnfrage('/v1/notifications/verify-webhook-signature', 'POST', {
      auth_algo: h('paypal-auth-algo'), cert_url: h('paypal-cert-url'), transmission_id: h('paypal-transmission-id'),
      transmission_sig: h('paypal-transmission-sig'), transmission_time: h('paypal-transmission-time'), webhook_id: env.PAYPAL_WEBHOOK_ID, webhook_event: ev
    });
    if (!v.ok || !v.j || v.j.verification_status !== 'SUCCESS') { log('PayPal: Webhook-Signatur ungueltig'); return { status: 400, body: 'Signatur ungueltig' }; }
    const o = ev.resource, t = ev.event_type;
    const cent = (w) => { const n = Math.round(parseFloat(w && w.value) * 100); return Number.isFinite(n) && n > 0 && (!w.currency_code || w.currency_code === 'EUR') ? n : 0; };
    const ausLink = () => { const l = (o.links || []).find((x) => x.rel === 'up' && /\/captures\//.test(x.href)); return l ? l.href.split('/captures/')[1].split(/[/?]/)[0] : ''; };
    let capture = '', betrag = 0;
    if (t === 'PAYMENT.CAPTURE.REVERSED' || t === 'PAYMENT.CAPTURE.REFUNDED') { capture = ausLink() || (/^(REVERSED|REFUNDED|PARTIALLY_REFUNDED)$/.test(o.status) ? o.id : ''); betrag = cent(o.amount); }
    else if (/^CUSTOMER\.DISPUTE\.(CREATED|RESOLVED)$/.test(t)) { capture = ((o.disputed_transactions || [])[0] || {}).seller_transaction_id || ''; betrag = cent(o.dispute_amount); }
    else return { status: 200, body: 'ignoriert' };
    if (!/^[A-Z0-9]{8,40}$/.test(capture) || !betrag) return { status: 200, body: 'ohne Zahlung' };
    const c = await paypalAnfrage('/v2/payments/captures/' + capture, 'GET');
    if (!c.ok || !c.j) { log('PayPal: Zahlung zur Rueckbuchung nicht abrufbar (' + c.status + ')'); return { status: 500, body: 'spaeter erneut' }; }
    const kid = String(c.j.custom_id || '');
    if (/^abo:[0-9a-f]{64}$/.test(kid)) {
      // Abo-Zahlung (Wunsch 11.12.2026): Konflikt/Rueckbuchung beendet das PayPal-Abo; das Guthaben bleibt unberuehrt
      if (t === 'CUSTOMER.DISPUTE.CREATED' || t === 'PAYMENT.CAPTURE.REVERSED') {
        const ak = kid.slice(4), z = await proLesen(ak);
        if (z.aboArt === 'paypal' && z.aboStatus !== 'canceled') {
          if (z.aboVault) await paypalAnfrage('/v3/vault/payment-tokens/' + encodeURIComponent(z.aboVault), 'DELETE');
          await proSchreiben(ak, { aboStatus: 'canceled', aboVault: '', aboBis: new Date(jetzt()).toISOString() });
          await aboVerlauf(ak, 'beendet (Rückbuchung)', { takt: z.aboTakt, test: env.PAYPAL_MODUS !== 'live' });
        }
      }
      return { status: 200, body: 'ok' };
    }
    if (!/^[0-9a-f]{64}$/.test(kid)) return { status: 200, body: 'ohne Konto' };
    const test = env.PAYPAL_MODUS !== 'live', ref = zahlRef('pp|' + capture);
    try {
      if (t === 'CUSTOMER.DISPUTE.CREATED' || t === 'PAYMENT.CAPTURE.REVERSED') await rueckbuchen(kid, 'r-' + ref, -betrag, test);   // Konflikt und spaetere Rueckbuchung: nur einmal
      else if (t === 'PAYMENT.CAPTURE.REFUNDED') await rueckbuchen(kid, 'e-' + zahlRef('pp|' + o.id), -betrag, test, 'erstattung');
      else {
        const erg = String((o.dispute_outcome && o.dispute_outcome.outcome_code) || '');
        if (/SELLER_FAVOUR|CANCELED_BY_BUYER|DENIED/.test(erg)) await wiederGutschreiben(kid, 'r-' + ref, 'w-' + ref, betrag, test);
      }
      return { status: 200, body: 'ok' };
    } catch (_) { log('PayPal: Rueckbuchung fehlgeschlagen'); return { status: 500, body: 'spaeter erneut' }; }
  }

  // ---------- Pro (Wunsch 07.12.2026) ----------
  // Je Konto ein Eintrag in der Partition 'pro': Teststart, Vorgabe des Betreibers (pro/basis, z. B. zum Testen der
  // Basisversion in der Alpha) und spaeter das Abo. Stufe: Vorgabe > Abo > Test > Basis.
  const PRO_TEST_TAGE = () => ganz(env.PRO_TEST_TAGE, 30);
  // ---------- Ein Geraet je Konto (Wunsch 16.12.2026) ----------
  // Pro und Briefversand gelten nur auf dem zuletzt uebernommenen Geraet. Ein Wechsel geht jederzeit (Knopf in der App)
  // und wird fuer die Statistik notiert; ohne Geraete-Kennung (alte App-Versionen) bleibt alles wie bisher.
  async function geraetBindung(kid, geraet) {
    if (!geraet) return { aktiv: true, ohne: true };
    const b = (await speicher().partition('geraetbindung')).find((e) => e.rowKey === kid);
    if (!b) { try { await speicher().anlegen({ partitionKey: 'geraetbindung', rowKey: kid, art: 'geraet', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: geraet, status: 'ok', test: false }); } catch (_) {} return { aktiv: true, seit: new Date(jetzt()).toISOString() }; }
    return { aktiv: b.ref === geraet, seit: b.zeit };
  }
  async function geraetUebernehmen(kid, geraet) {
    const b = (await speicher().partition('geraetbindung')).find((e) => e.rowKey === kid), t = new Date(jetzt()).toISOString();
    if (b && b.ref === geraet) return false;
    if (b) await speicher().aendern({ partitionKey: 'geraetbindung', rowKey: kid, ref: geraet, zeit: t });
    else await speicher().anlegen({ partitionKey: 'geraetbindung', rowKey: kid, art: 'geraet', betrag: 0, zeit: t, seiten: 0, ref: geraet, status: 'ok', test: false });
    if (b) await speicher().anlegen({ partitionKey: 'geraetwechsel', rowKey: kid.slice(0, 16) + '-' + jetzt() + '-' + crypto.randomBytes(3).toString('hex'), art: 'geraetwechsel', betrag: 0, zeit: t, seiten: 0, ref: kid, status: 'ok', test: false });
    // Wunsch 18.12.2026: Push an den Betreiber, wenn ein Konto oefter als einmal in 30 Tagen das Geraet wechselt
    if (b) { try { const grenze = jetzt() - 30 * 864e5, n = (await speicher().partition('geraetwechsel')).filter((e) => e.ref === kid && Date.parse(e.zeit) >= grenze).length;
      if (n >= 2) await pushAnAlle('DienstDoc-Hinweis', 'Konto ' + kid.slice(0, 12) + ' wechselt zum ' + n + '. Mal in 30 Tagen das Gerät (Teilen des Kontos?).', () => {}); } catch (_) {} }
    return true;
  }
  const GERAET_ANDERS = 'Dieses Konto ist gerade auf einem anderen Gerät aktiv. Unter „Konto“ kannst du es auf dieses Gerät übernehmen.';
  // OneDrive-Abgleich in der Launch-Version nur fuer freigegebene Konten (Wunsch 16.12.2026: nur der Betreiber)
  const onedriveFrei = (kid) => liste(env.ONEDRIVE_KONTEN).map((x) => x.toLowerCase()).includes(kid);
  // ---------- Rabattaktionen: Pro-Extramonate, Werbecode, Anzeige in der App ----------
  async function proAktionFuer(kid, takt) {
    const ap = aktionPro();
    if (!aktLaeuft(ap)) return null;
    const n = ap.monate[takt] || 0;
    if (!n || (await speicher().partition(kid)).some((e) => e.rowKey === 'k-' + ap.id)) return null;
    return { id: ap.id, monate: n };
  }
  async function proAktionMerken(kid, pa, takt) {
    try { await speicher().anlegen({ partitionKey: kid, rowKey: 'k-' + pa.id, art: 'aktion-pro', betrag: 0, monate: pa.monate, grund: 'Pro-Aktion (' + ((ABO_TAKTE[takt] || {}).name || takt) + ')', zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false }); } catch (_) {}
  }
  // laufendes Abo im Aktionszeitraum: die Extramonate schieben die naechste Abbuchung nach hinten (einmal je Konto)
  async function proAktionBestand(kid, log) {
    const z = await proLesen(kid);
    if (!aboAktiv(z) || z.aboKuendigt) return;
    const pa = await proAktionFuer(kid, z.aboTakt || 'monat');
    if (!pa) return;
    const neuBis = plusMonate(Math.max(Date.parse(z.aboBis) || 0, jetzt()), pa.monate);
    if (z.aboArt === 'paypal') { await proSchreiben(kid, { aboBis: new Date(neuBis).toISOString() }); }
    else {
      const r = await stripeAnfrage('/v1/subscriptions/' + encodeURIComponent(z.aboSub), 'POST', { trial_end: Math.floor(neuBis / 1000), proration_behavior: 'none' });
      if (!r.ok) { log('Stripe: Pro-Aktion nicht verlaengert (' + r.status + ')'); return; }
      await proSchreiben(kid, { aboBis: new Date(neuBis).toISOString(), aboStatus: 'trialing' });
    }
    await proAktionMerken(kid, pa, z.aboTakt || 'monat');
    await aboVerlauf(kid, 'aktion', { takt: z.aboTakt, bis: new Date(neuBis).toISOString(), test: false });
  }
  function werbecodeVon(kid) { return 'DD-' + kid.slice(0, 6).toUpperCase(); }
  async function werbecodeMerken(kid) {
    const c = werbecodeVon(kid);
    try { if (!(await speicher().partition('werbecode')).some((e) => e.rowKey === c)) await speicher().anlegen({ partitionKey: 'werbecode', rowKey: c, art: 'werbecode', betrag: 0, zeit: heute(), seiten: 0, ref: kid, status: 'ok', test: false }); } catch (_) {}
    return c;
  }
  async function aktionenFuerApp(kid, b, produkt) {
    const roh = await speicher().partition(kid), hat = (rk) => roh.some((e) => e.rowKey === rk);
    const aa = aktionAufladen(), bp = aktionBriefpreis(), ap = aktionPro(), wb = werbenBriefe();
    const geladen = b.some((x) => x.art === 'aufladung');
    return {
      aufladen: aktLaeuft(aa) ? { ab: aa.ab, briefe: aa.briefe, bis: aa.bis, erhalten: hat('k-' + aa.id) } : null,
      briefpreis: aktLaeuft(bp) && produkt !== 'notarztdoc' ? { preis: bp.preis, normal: preise(produkt).brief, bis: bp.bis } : null,
      pro: aktLaeuft(ap) && produkt !== 'notarztdoc' ? { monate: ap.monate, bis: ap.bis, erhalten: hat('k-' + ap.id) } : null,
      codes: true,   // Wunsch 20.12.2026: Feld „Aktionscode einlösen“ immer zeigen
      werben: wb > 0 && produkt !== 'notarztdoc' ? { code: await werbecodeMerken(kid), briefe: wb, geworben: roh.filter((e) => /^k-geworben-/.test(e.rowKey)).length, max: werbenMax(),
        eingetragen: roh.some((e) => e.art === 'geworben'), moeglich: !geladen && !roh.some((e) => e.art === 'geworben') } : null
    };
  }
  async function proLesen(kid) { return (await speicher().partition('pro')).find((e) => e.rowKey === kid) || {}; }
  async function proSchreiben(kid, felder) {
    if (felder.aboSub) felder = Object.assign({ aboTest: testmodus() }, felder);
    const alt = await proLesen(kid);
    if (alt.rowKey) await speicher().aendern(Object.assign({ partitionKey: 'pro', rowKey: kid }, felder));
    else await speicher().anlegen(Object.assign({ partitionKey: 'pro', rowKey: kid, art: 'pro', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false, vorgabe: '', testStart: '' }, felder));
  }
  // 22.12.2026: startet der Nutzer Pro-Test oder Abo, gilt die Betreiber-Vorgabe „Basis“ nicht mehr (sonst bliebe er trotz Test bzw. Zahlung auf Basis)
  const basisAuf = (z) => (z && z.vorgabe === 'basis' ? { vorgabe: '' } : {});
  async function proGratisGeben(kid, monate) {
    const z = await proLesen(kid), ab = Math.max(jetzt(), Date.parse(z.gratisBis || '') || 0);
    await proSchreiben(kid, { gratisBis: new Date(plusMonate(ab, monate)).toISOString() });
  }
  async function proStand(kid) {
    const z = await proLesen(kid);
    const gratis = !!z.gratisBis && jetzt() < Date.parse(z.gratisBis);
    const testBis = z.testStart ? Date.parse(z.testStart) + PRO_TEST_TAGE() * 864e5 : 0;
    const test = !!testBis && jetzt() < testBis;
    const vorgabe = z.vorgabe === 'pro' || z.vorgabe === 'basis' ? z.vorgabe : '';
    const abo = aboAktiv(z);
    return { stufe: vorgabe || (abo || gratis ? 'pro' : test ? 'test' : 'basis'), vorgabe, gratisBis: gratis ? z.gratisBis : '', testGenutzt: !!z.testStart, testBis: testBis ? new Date(testBis).toISOString() : '', testTage: PRO_TEST_TAGE(),
      abo: z.aboSub ? { takt: z.aboTakt || '', status: z.aboStatus || '', bis: z.aboBis || '', kuendigt: !!z.aboKuendigt, aktiv: abo, art: z.aboArt === 'paypal' ? 'paypal' : 'stripe', konto: z.aboArt === 'paypal' ? z.aboKonto || '' : '' } : null };
  }
  // ---------- Pro-Abo ueber Stripe (Wunsch 08.12.2026): Monat 5 EUR, Quartal 13,50 EUR, Jahr 50 EUR (+3 Freibriefe je Abo-Jahr) ----------
  const ABO_TAKTE = { monat: { interval: 'month', anzahl: 1, name: 'monatlich' }, quartal: { interval: 'month', anzahl: 3, name: 'vierteljährlich' }, jahr: { interval: 'year', anzahl: 1, name: 'jährlich' } };
  const aboPreise = () => ({ monat: ganz(env.ABO_CENT_MONAT, 500), quartal: ganz(env.ABO_CENT_QUARTAL, 1350), jahr: ganz(env.ABO_CENT_JAHR, 5000), freibriefeJahr: ganz(env.ABO_FREIBRIEFE_JAHR, 3) });
  // aktiv: laufend (auch gekuendigt bis Laufzeitende); bei Zahlungsproblem (past_due) noch 3 Tage Kulanz nach Laufzeitende
  function aboAktiv(z) {
    if (!z || !z.aboSub) return false;
    const bis = z.aboBis ? Date.parse(z.aboBis) : 0;
    if (z.aboStatus === 'active' || z.aboStatus === 'trialing') return !bis || jetzt() < bis + 864e5;
    if (z.aboStatus === 'neu') return jetzt() < bis + 864e5;   // PayPal: erste Zahlung laeuft gerade
    if (z.aboStatus === 'past_due') return !!bis && jetzt() < bis + 3 * 864e5;
    return false;
  }
  async function aboVerlauf(kid, was, z) {
    try { await speicher().anlegen({ partitionKey: 'aboverlauf', rowKey: kid.slice(0, 24) + '-' + jetzt() + '-' + Math.floor(Math.random() * 1e6), art: 'abo', konto: kid, was, takt: z.takt || '', bis: z.bis || '', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: !!z.test }); } catch (_) {}
  }
  // ---------- PayPal-Abo (Wunsch 11.12.2026): Abbuchung ueber den PayPal-Tresor, Verlaengerung im taeglichen Lauf ----------
  function aboPlus(iso, takt) {
    const d = new Date(Date.parse(iso) || jetzt()), t = ABO_TAKTE[takt] || ABO_TAKTE.monat;
    const tag = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + (t.interval === 'year' ? 12 : t.anzahl));
    d.setUTCDate(Math.min(tag, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
    return d.toISOString();
  }
  async function aboPaypalAbbuchen(kid, log) {
    const z = await proLesen(kid);
    if (z.aboArt !== 'paypal' || !z.aboVault) return false;
    const takt = ABO_TAKTE[z.aboTakt] ? z.aboTakt : 'monat', preis = aboPreise()[takt], test = env.PAYPAL_MODUS !== 'live';
    // Beginn der neuen Laufzeit: bisheriges Ende (bzw. jetzt bei der ersten Zahlung)
    const von = z.aboStatus === 'neu' || !z.aboBis ? new Date(jetzt()).toISOString() : z.aboBis, bis = aboPlus(von, takt);
    const p = await paypalAnfrage('/v2/checkout/orders', 'POST', {
      intent: 'CAPTURE',
      purchase_units: [{ custom_id: 'abo:' + kid, description: 'Pro-Abo (' + ABO_TAKTE[takt].name + ') bis ' + bis.slice(0, 10), amount: { currency_code: 'EUR', value: (preis / 100).toFixed(2) } }],
      payment_source: { paypal: { vault_id: z.aboVault, stored_credential: { payment_initiator: 'MERCHANT', usage: 'SUBSEQUENT', usage_pattern: 'SUBSCRIPTION_PREPAID' } } }
    }, 'abo-' + kid.slice(0, 16) + '-' + von.slice(0, 10) + '-' + (+z.aboFehl || 0));   // je Laufzeit und Versuch hoechstens einmal
    let fertig = p.ok && p.j && p.j.status === 'COMPLETED' ? p.j : null;
    if (!fertig && p.ok && p.j && p.j.id && (p.j.status === 'APPROVED' || p.j.status === 'CREATED')) {
      const c = await paypalAnfrage('/v2/checkout/orders/' + p.j.id + '/capture', 'POST', {}, 'erfassen-' + p.j.id);
      if (c.ok && c.j && c.j.status === 'COMPLETED') fertig = c.j;
    }
    const cap = fertig && ((((fertig.purchase_units || [])[0] || {}).payments || {}).captures || []).find((x) => x.status === 'COMPLETED');
    if (!cap) {
      const code = (p.j && (p.j.name || (p.j.details && p.j.details[0] && p.j.details[0].issue))) || (p.j && p.j.status) || '';
      log('PayPal: Abo-Zahlung fehlgeschlagen (' + p.status + ' ' + code + ')');
      const fehl = (+z.aboFehl || 0) + 1;
      // erste Zahlung abgelehnt -> kein Abo; Verlaengerung abgelehnt -> 3 Tage Kulanz (past_due), dann Ende
      if (z.aboStatus === 'neu') { await paypalAnfrage('/v3/vault/payment-tokens/' + encodeURIComponent(z.aboVault), 'DELETE'); await proSchreiben(kid, { aboStatus: 'canceled', aboVault: '', aboFehl: fehl }); }
      else await proSchreiben(kid, { aboStatus: 'past_due', aboFehl: fehl });
      await aboVerlauf(kid, 'zahlung abgelehnt', { takt, bis: z.aboBis, test });
      return false;
    }
    const pr = await zahlungPruefen(kid, 'paypal', z.aboPayer || '');
    if (pr.erstatten) {
      await paypalAnfrage('/v2/payments/captures/' + cap.id + '/refund', 'POST', {}, 'erstatten-' + cap.id);
      await paypalAnfrage('/v3/vault/payment-tokens/' + encodeURIComponent(z.aboVault), 'DELETE');
      await proSchreiben(kid, { aboStatus: 'canceled', aboVault: '' });
      return false;
    }
    await proSchreiben(kid, { aboStatus: 'active', aboBis: bis, aboFehl: 0, aboVon: von, aboCent: preis, aboCap: String(cap.id || '') });
    await aboVerlauf(kid, 'bezahlt', { takt, bis, test });
    const n = aboPreise().freibriefeJahr;
    if (takt === 'jahr' && n > 0) await speicher().anlegen({ partitionKey: kid, rowKey: 'g-abo-' + zahlRef('pp|' + cap.id), art: 'abo-frei', betrag: 0, briefe: n, bis, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test });
    return true;
  }
  // taeglich: faellige PayPal-Abos verlaengern (ab 1 Tag vor Laufzeitende), gekuendigte bzw. nicht bezahlte beenden
  async function aboPaypalVerlaengern(log) {
    log = log || (() => {});
    if (!paypalAn() || !await betriebPruefen(log)) return { verlaengert: 0, beendet: 0 };
    let verlaengert = 0, beendet = 0;
    for (const z of await speicher().partition('pro')) {
      if (z.aboArt !== 'paypal' || !z.aboVault || !/^(active|trialing|past_due)$/.test(z.aboStatus || '')) continue;
      const kid = z.rowKey, bis = Date.parse(z.aboBis) || 0;
      if (z.aboKuendigt || (z.aboStatus === 'past_due' && jetzt() > bis + 3 * 864e5)) {
        if (jetzt() < bis + (z.aboKuendigt ? 0 : 3 * 864e5)) continue;
        await paypalAnfrage('/v3/vault/payment-tokens/' + encodeURIComponent(z.aboVault), 'DELETE');
        await proSchreiben(kid, { aboStatus: 'canceled', aboVault: '' });
        await aboVerlauf(kid, 'beendet', { takt: z.aboTakt, bis: z.aboBis, test: env.PAYPAL_MODUS !== 'live' });
        beendet++; continue;
      }
      if (bis - jetzt() > 864e5) continue;
      try { if (await aboPaypalAbbuchen(kid, log)) verlaengert++; } catch (_) { log('PayPal: Abo-Verlaengerung fehlgeschlagen'); }
    }
    return { verlaengert, beendet };
  }
  async function aboKontoVonSub(subId, meta) {
    const kid = String((meta && meta.konto) || '');
    if (/^[0-9a-f]{64}$/.test(kid)) return kid;
    const e = (await speicher().partition('pro')).find((x) => x.aboSub === subId);
    return e ? e.rowKey : '';
  }
  async function aboWebhook(ev, s, log) {
    try {
      if (ev.type === 'checkout.session.completed') {
        const kid = String((s.metadata && s.metadata.konto) || s.client_reference_id || '');
        if (!/^[0-9a-f]{64}$/.test(kid) || !s.subscription) return { status: 200, body: 'ohne Konto' };
        const takt = ABO_TAKTE[s.metadata && s.metadata.takt] ? s.metadata.takt : 'monat';
        const alt = await proLesen(kid);
        if (s.metadata && s.metadata.aktion && ganz(s.metadata.aktionMonate, 0) > 0) await proAktionMerken(kid, { id: String(s.metadata.aktion).slice(0, 40), monate: ganz(s.metadata.aktionMonate, 0) }, takt);
        await proSchreiben(kid, { ...(alt.aboSub !== String(s.subscription) ? basisAuf(alt) : {}), aboSub: String(s.subscription), aboKunde: String(s.customer || alt.aboKunde || ''), aboTakt: takt, aboStatus: alt.aboSub === String(s.subscription) && alt.aboStatus ? alt.aboStatus : 'active' });
        await aboVerlauf(kid, 'abgeschlossen', { takt, test: !s.livemode });
        return { status: 200, body: 'ok' };
      }
      if (/^customer\.subscription\./.test(ev.type)) {
        const kid = await aboKontoVonSub(s.id, s.metadata);
        if (!kid) return { status: 200, body: 'ohne Konto' };
        const takt = ABO_TAKTE[s.metadata && s.metadata.takt] ? s.metadata.takt : ((await proLesen(kid)).aboTakt || 'monat');
        const ende = s.current_period_end || (s.items && s.items.data && s.items.data[0] && s.items.data[0].current_period_end) || 0;
        const status = ev.type === 'customer.subscription.deleted' ? 'canceled' : String(s.status || '');
        const bis = ende ? new Date(ende * 1000).toISOString() : '';
        const vor = await proLesen(kid), neuesAbo = vor.aboSub !== String(s.id) && (status === 'active' || status === 'trialing');
        await proSchreiben(kid, { ...(neuesAbo ? basisAuf(vor) : {}), aboSub: String(s.id), aboKunde: String(s.customer || ''), aboTakt: takt, aboStatus: status, aboBis: bis, aboKuendigt: !!s.cancel_at_period_end });
        await aboVerlauf(kid, ev.type === 'customer.subscription.deleted' ? 'beendet' : s.cancel_at_period_end ? 'gekündigt' : status, { takt, bis, test: !s.livemode });
        return { status: 200, body: 'ok' };
      }
      if (ev.type === 'invoice.paid') {
        const subId = typeof s.subscription === 'string' ? s.subscription : (s.subscription && s.subscription.id) || (s.parent && s.parent.subscription_details && s.parent.subscription_details.subscription) || '';
        const meta = (s.subscription_details && s.subscription_details.metadata) || (s.parent && s.parent.subscription_details && s.parent.subscription_details.metadata) || {};
        if (!subId) return { status: 200, body: 'ignoriert' };
        const kid = await aboKontoVonSub(subId, meta);
        if (!kid) return { status: 200, body: 'ohne Konto' };
        const takt = ABO_TAKTE[meta.takt] ? meta.takt : ((await proLesen(kid)).aboTakt || '');
        const zeile = ((s.lines && s.lines.data) || [])[0] || {};
        const ende = (zeile.period && zeile.period.end) || s.period_end || 0;
        if (ende) {
          const z = await proLesen(kid);
          if (!z.aboBis || Date.parse(z.aboBis) < ende * 1000) await proSchreiben(kid, { aboBis: new Date(ende * 1000).toISOString(), aboStatus: z.aboStatus === 'past_due' || !z.aboStatus ? 'active' : z.aboStatus });
        }
        await aboVerlauf(kid, 'bezahlt', { takt, bis: ende ? new Date(ende * 1000).toISOString() : '', test: !s.livemode });
        const n = aboPreise().freibriefeJahr;
        if (takt === 'jahr' && n > 0 && ende && s.id) {
          await speicher().anlegen({ partitionKey: kid, rowKey: 'g-abo-' + zahlRef(s.id), art: 'abo-frei', betrag: 0, briefe: n, bis: new Date(ende * 1000).toISOString(),
            zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: !s.livemode });
        }
        return { status: 200, body: 'ok' };
      }
      return { status: 200, body: 'ignoriert' };
    } catch (_) { log('Abo: Speicher nicht erreichbar'); return { status: 500, body: 'spaeter erneut' }; }
  }
  // Wunsch 08.12.2026: Widerspruch gegen die Auswertung (berechtigtes Interesse) -- per E-Mail, der Betreiber traegt ihn ein.
  // Danach: aktive Tage, Version, Geraet und Stufe geloescht und nicht mehr erhoben.
  async function betreiberWiderspruch(d) {
    const t = await kontoZurKennung(d.kennung);
    if (t.fehler) return { ok: false, message: t.fehler };
    const an = d.an !== false;
    const z = (await speicher().partition(t.kid)).find((x) => x.rowKey === 'k-zuletzt');
    const felder = an ? { widerspruch: new Date(jetzt()).toISOString(), tage: '{}', version: '', geraet: '', stufe: '' } : { widerspruch: '' };
    if (z) await speicher().aendern(Object.assign({ partitionKey: t.kid, rowKey: 'k-zuletzt' }, felder));
    else await speicher().anlegen(Object.assign({ partitionKey: t.kid, rowKey: 'k-zuletzt', art: 'kontakt', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false }, felder));
    return { ok: true, kennung: t.kid.slice(0, 12), widerspruch: an };
  }
  async function betreiberStufe(d) {
    const t = await kontoZurKennung(d.kennung);
    if (t.fehler) return { ok: false, message: t.fehler };
    const v = d.stufe === 'pro' || d.stufe === 'basis' ? d.stufe : '';
    await proSchreiben(t.kid, { vorgabe: v });
    return { ok: true, kennung: t.kid.slice(0, 12), pro: await proStand(t.kid) };
  }

  // ---------- Restguthaben und Abo-Rest erstatten (Wunsch 20.12.2026) ----------
  // Der Betreiber loest aus; das Geld geht immer an das Zahlungsmittel zurueck, von dem es kam (neueste Zahlung zuerst).
  // Freibriefe sind kein Geld und werden nicht ausgezahlt. SEPA-Zahlungen erst nach 8 Wochen: vorher koennte die Bank
  // des Nutzers dieselbe Lastschrift noch zurueckholen (doppelte Auszahlung).
  const SEPA_FRIST = 57 * 864e5;
  const ERST_JE_TAG = () => ganz(env.ERSTATTUNG_JE_TAG, 25);
  async function restPlan(kid) {
    const guthaben = Math.max(0, saldo(await buchungen(kid))), zahlungen = [], hinweise = [];
    if (guthaben > 0) {
      const roh = await speicher().partition(kid);
      if (stripeAn()) {
        let seite = '';
        for (let i = 0; i < 5; i++) {
          const q = "metadata['konto']:'" + kid + "' AND status:'succeeded'";
          const r = await stripeAnfrage('/v1/payment_intents/search?query=' + encodeURIComponent(q) + '&limit=100&expand[]=data.latest_charge' + (seite ? '&page=' + encodeURIComponent(seite) : ''), 'GET');
          if (!r.ok || !r.j) { hinweise.push('Stripe-Zahlungen waren gerade nicht abrufbar (' + r.status + ').'); break; }
          for (const pi of r.j.data || []) {
            const c = pi.latest_charge;
            if (!c || typeof c !== 'object' || !pi.metadata || pi.metadata.konto !== kid) continue;
            const frei = ganz(c.amount, 0) - ganz(c.amount_refunded, 0), t = (+c.created || +pi.created || 0) * 1000;
            if (frei <= 0) continue;
            const sepa = !!(c.payment_method_details && c.payment_method_details.type === 'sepa_debit');
            const z = { art: 'stripe', id: c.id, zeit: t, frei, schon: ganz(c.amount_refunded, 0), test: !c.livemode, weg: sepa ? 'SEPA-Lastschrift' : 'Karte' };
            if (c.disputed) z.grund = 'Reklamation läuft';
            else if (sepa && jetzt() - t < SEPA_FRIST) z.grund = 'SEPA erst ab ' + new Date(t + SEPA_FRIST).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }) + ' (Rücklastschrift möglich)';
            zahlungen.push(z);
          }
          if (!r.j.has_more || !r.j.next_page) break;
          seite = r.j.next_page;
        }
      }
      for (const e of roh.filter((x) => x.art === 'aufladung' && /^p-/.test(x.rowKey))) {
        const z = { art: 'paypal', id: e.pp || '', zeit: Date.parse(e.zeit) || 0, frei: +e.betrag || 0, schon: 0, test: !!e.test, weg: 'PayPal' };
        z.schon = roh.filter((x) => x.art === 'erstattung' && e.pp && x.pp === e.pp).reduce((n, x) => n - (+x.betrag || 0), 0);
        z.frei -= z.schon;
        if (z.frei <= 0) continue;
        if (!e.pp) z.grund = 'ältere PayPal-Zahlung – bitte direkt bei PayPal erstatten';
        else if (!paypalAn()) z.grund = 'PayPal ist nicht eingerichtet';
        else {
          const c = await paypalAnfrage('/v2/payments/captures/' + e.pp, 'GET');
          if (c.ok && c.j && c.j.status === 'REFUNDED') continue;
        }
        zahlungen.push(z);
      }
    }
    zahlungen.sort((a, b) => b.zeit - a.zeit);
    let rest = guthaben;
    for (const z of zahlungen) { z.betrag = z.grund ? 0 : Math.min(rest, z.frei); rest -= z.betrag; }
    return { guthaben, zahlungen, rest, hinweise };
  }
  // unverbrauchter Teil des laufenden Abos, tagegenau nach dem zuletzt bezahlten Zeitraum
  async function aboRest(kid) {
    const z = await proLesen(kid);
    if (!aboAktiv(z)) return null;
    const anteil = (cent, von, bis) => (bis > von && jetzt() < bis ? Math.floor(cent * (bis - Math.max(jetzt(), von)) / (bis - von)) : 0);
    const o = { takt: z.aboTakt || '', art: z.aboArt === 'paypal' ? 'paypal' : 'stripe', bis: z.aboBis || '', betrag: 0, id: '', schon: 0 };
    if (o.art === 'paypal') {
      if (z.aboCap && z.aboVon && z.aboCent) { o.id = z.aboCap; o.cent = +z.aboCent; o.betrag = anteil(+z.aboCent, Date.parse(z.aboVon), Date.parse(z.aboBis)); }
      else if (z.aboStatus !== 'trialing') o.hinweis = 'Abo-Zahlung bitte direkt bei PayPal erstatten';
      return o;
    }
    const r = await stripeAnfrage('/v1/invoices?subscription=' + encodeURIComponent(z.aboSub) + '&limit=10&expand[]=data.payment_intent.latest_charge', 'GET');
    if (!r.ok || !r.j) { o.hinweis = 'Abo-Rechnung war gerade nicht abrufbar (' + r.status + ')'; return o; }
    const inv = (r.j.data || []).find((x) => ganz(x.amount_paid, 0) > 0);
    const c = inv && inv.payment_intent && inv.payment_intent.latest_charge;
    if (!c || typeof c !== 'object') return o;   // Probezeit: nichts bezahlt
    const per = (((inv.lines && inv.lines.data) || [])[0] || {}).period || {};
    o.id = c.id; o.cent = ganz(c.amount, 0); o.schon = ganz(c.amount_refunded, 0);
    o.betrag = Math.max(0, Math.min(o.cent - o.schon, anteil(o.cent, (per.start || 0) * 1000, (per.end || 0) * 1000)));
    return o;
  }
  // Abo verlaengert sich nicht mehr (Sperre, Code entzogen/abgelaufen): bezahlte Zeit laeuft aus oder wird erstattet
  async function aboStoppen(kid, log) {
    const z = await proLesen(kid);
    if (!aboAktiv(z) || z.aboKuendigt) return false;
    if (z.aboArt !== 'paypal') {
      const r = await stripeAnfrage('/v1/subscriptions/' + encodeURIComponent(z.aboSub), 'POST', { cancel_at_period_end: 'true' });
      if (!r.ok) { (log || (() => {}))('Stripe: Abo ließ sich nicht kündigen (' + r.status + ')'); return false; }
    }
    await proSchreiben(kid, { aboKuendigt: true });
    await aboVerlauf(kid, 'gekündigt (Sperre/Code)', { takt: z.aboTakt, bis: z.aboBis });
    return true;
  }
  // taeglich: Konten, die gesperrt sind oder deren Code entzogen bzw. abgelaufen ist, duerfen nicht weiter zahlen
  async function abosGesperrterStoppen(log) {
    if (!speicherAn()) return 0;
    const pro = (await speicher().partition('pro')).filter((z) => aboAktiv(z) && !z.aboKuendigt);
    if (!pro.length) return 0;
    const sperre = new Set((await speicher().partition('sperre')).map((x) => x.rowKey)), kc = {}, ent = await codesEntzogen();
    (await speicher().partition('kontocode')).forEach((x) => { kc[x.rowKey] = x.ref; });
    let n = 0;
    for (const z of pro) {
      const ps = kc[z.rowKey], ch = ps ? await chargeFuer(ps) : null;
      if (sperre.has(z.rowKey) || (ps && ent.has(ps)) || (ch && ch.bis && heuteTag() > ch.bis)) { if (await aboStoppen(z.rowKey, log)) n++; }
    }
    return n;
  }
  const eur = (c) => (c / 100).toFixed(2).replace('.', ',') + ' €';
  async function betreiberErstatten(d, log) {
    const t = await kontoZurKennung(d.kennung);
    if (t.fehler) return { ok: false, message: t.fehler };
    const kid = t.kid, los = d.los === true, mitAbo = d.abo === true;
    const plan = await restPlan(kid), abo = await aboRest(kid);
    const zeigen = (z) => ({ weg: z.weg, zeit: new Date(z.zeit).toISOString(), betrag: z.betrag, grund: z.grund || '', test: z.test });
    const frist = sperreFrist(await sperreZeile(kid)), fristLaeuft = !!frist && new Date(jetzt()).toISOString() < frist;
    if (los && fristLaeuft && d.vorzeitig !== true) return { ok: false, message: 'Die Klärungsfrist läuft noch bis ' + frist.slice(0, 10).split('-').reverse().join('.') + '.' };
    if (!los) return { ok: true, vorschau: true, fristBis: frist, fristLaeuft, kennung: kid.slice(0, 12), guthaben: plan.guthaben, offen: plan.rest, zahlungen: plan.zahlungen.filter((z) => z.betrag || z.grund).map(zeigen), hinweise: plan.hinweise, abo: abo ? { takt: abo.takt, art: abo.art, bis: abo.bis, betrag: abo.betrag, hinweis: abo.hinweis || '' } : null };
    const tag = heuteTag(), heute = (await speicher().partition('erstattlauf')).filter((e) => String(e.zeit).slice(0, 10) === tag).length;
    if (heute >= ERST_JE_TAG()) return { ok: false, message: 'Höchstens ' + ERST_JE_TAG() + ' Erstattungen pro Tag (Schutz bei gestohlenem Schlüssel).' };
    // Riegel gegen Doppelklick/zwei Geraete
    const alt = (await speicher().partition('erstattriegel')).find((e) => e.rowKey === kid);
    if (alt && jetzt() - Date.parse(alt.zeit) < 5 * 60000) return { ok: false, message: 'Für dieses Konto läuft gerade eine Erstattung. Bitte in ein paar Minuten erneut öffnen.' };
    if (alt) await speicher().loeschen('erstattriegel', kid);
    if (!await speicher().anlegen({ partitionKey: 'erstattriegel', rowKey: kid, art: 'riegel', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false })) return { ok: false, message: 'Für dieses Konto läuft gerade eine Erstattung.' };
    let summe = 0, aboSumme = 0; const fehler = [];
    try {
      for (const z of plan.zahlungen) {
        if (!(z.betrag > 0)) continue;
        if (z.art === 'stripe') {
          const r = await stripeAnfrage('/v1/refunds', 'POST', { charge: z.id, amount: z.betrag, metadata: { grund: 'restguthaben' } }, 'rest-' + z.id + '-' + z.schon + '-' + z.betrag);
          if (!r.ok) { fehler.push(z.weg + ' ' + eur(z.betrag) + ': ' + ((r.j && r.j.error && r.j.error.message) || r.status)); continue; }
          // gleiche Vorgangsnummer wie der Webhook (charge.refunded) -> wird nur einmal gebucht
          await rueckbuchen(kid, 'e-' + zahlRef(z.id) + '-' + (z.schon + z.betrag), -z.betrag, z.test, 'erstattung');
        } else {
          const r = await paypalAnfrage('/v2/payments/captures/' + z.id + '/refund', 'POST', { amount: { value: (z.betrag / 100).toFixed(2), currency_code: 'EUR' }, note_to_payer: 'Erstattung Restguthaben' }, 'rest-' + z.id + '-' + z.schon + '-' + z.betrag);
          if (!r.ok || !r.j || !r.j.id) { fehler.push('PayPal ' + eur(z.betrag) + ': ' + ((r.j && r.j.details && r.j.details[0] && r.j.details[0].issue) || (r.j && r.j.name) || r.status)); continue; }
          const rk = 'e-' + zahlRef('pp|' + r.j.id);
          await rueckbuchen(kid, rk, -z.betrag, z.test, 'erstattung');
          await speicher().aendern({ partitionKey: kid, rowKey: rk, pp: z.id });
        }
        summe += z.betrag;
      }
      const a = await autoLesen(kid);
      if (a && a.an) await autoSchreiben(kid, Object.assign({}, a, { an: false, hinweis: '' }));   // sonst wuerde gleich wieder aufgeladen
      if (mitAbo && abo) {
        const z = await proLesen(kid); let beendet = false;
        if (abo.art === 'paypal') { if (z.aboVault) await paypalAnfrage('/v3/vault/payment-tokens/' + encodeURIComponent(z.aboVault), 'DELETE'); beendet = true; }
        else { const r = await stripeAnfrage('/v1/subscriptions/' + encodeURIComponent(z.aboSub), 'DELETE', {}); beendet = r.ok || r.status === 404; if (!beendet) fehler.push('Abo ließ sich nicht beenden (' + r.status + ')'); }
        if (beendet) {
          await proSchreiben(kid, { aboStatus: 'canceled', aboVault: '', aboKuendigt: true, aboBis: new Date(jetzt()).toISOString() });
          if (abo.betrag > 0 && abo.id) {
            const r = abo.art === 'paypal'
              ? await paypalAnfrage('/v2/payments/captures/' + abo.id + '/refund', 'POST', { amount: { value: (abo.betrag / 100).toFixed(2), currency_code: 'EUR' }, note_to_payer: 'Pro-Abo beendet, restliche Zeit' }, 'aborest-' + abo.id)
              : await stripeAnfrage('/v1/refunds', 'POST', { charge: abo.id, amount: abo.betrag, metadata: { grund: 'abo-rest' } }, 'aborest-' + abo.id);
            if (r.ok) {
              aboSumme = abo.betrag;
              await speicher().anlegen({ partitionKey: kid, rowKey: 'ea-' + zahlRef(abo.id), art: 'abo-erstattung', betrag: 0, gesperrt: abo.betrag, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: testmodus() });
            } else fehler.push('Abo-Rest ' + eur(abo.betrag) + ': ' + r.status);
          }
          await aboVerlauf(kid, 'beendet' + (aboSumme ? ', ' + eur(aboSumme) + ' erstattet' : ''), { takt: abo.takt, bis: new Date(jetzt()).toISOString(), test: testmodus() });
        }
      }
      if (summe || aboSumme) await speicher().anlegen({ partitionKey: 'erstattlauf', rowKey: jetzt() + '-' + crypto.randomBytes(3).toString('hex'), art: 'erstattlauf', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: kid.slice(0, 12), status: 'ok', test: testmodus() });
    } finally { await speicher().loeschen('erstattriegel', kid); }
    await betreiberMelden('Erstattung an Konto ' + kid.slice(0, 12) + ': ' + eur(summe) + ' Guthaben' + (aboSumme ? ' und ' + eur(aboSumme) + ' Abo' : '') + (fehler.length ? ' – mit Fehlern' : ''), log);
    return { ok: true, kennung: kid.slice(0, 12), erstattet: summe, abo: aboSumme, offen: Math.max(0, plan.guthaben - summe), fehler };
  }

  // Betreiber sperrt ein Konto (Kennung = Anfang des Konto-Hashes aus der Statistik) und alle Zahlungsmittel, mit denen
  // es je bezahlt hat; zahlt jemand spaeter mit einem davon ueber ein neues Konto, wird erstattet und mitgesperrt.
  async function kontoZurKennung(k) {
    const kennung = String(k || '').toLowerCase();
    if (!/^[0-9a-f]{12,64}$/.test(kennung)) return { fehler: 'Kennung ungültig.' };
    // auch gesperrte Konten ohne eigene Eintraege (Alarm-Sperre, Wunsch 17.12.2026)
    const treffer = [...new Set((await speicher().alle()).map((e) => (e.partitionKey === 'sperre' ? e.rowKey : e.partitionKey)).filter((pk) => /^[0-9a-f]{64}$/.test(pk) && pk.startsWith(kennung)))];
    if (treffer.length !== 1) return { fehler: treffer.length ? 'Kennung nicht eindeutig.' : 'Konto nicht gefunden.' };
    return { kid: treffer[0] };
  }
  // Wunsch 03.12.2026: Notiz des Betreibers je Konto (nur in der Statistik sichtbar)
  // Globale Schalter (Wunsch 19.12.2026): gelten fuer alle Apps an dieser Weiterleitung; true/false = fuer alle,
  // fehlt der Wert = jeder entscheidet auf seinem Geraet. Nur bekannte Namen, nur ja/nein.
  const SCHALTER_NAMEN = ['geoAzure', 'kontoVorschau', 'registrierungZu'];
  let schalterCache = null;
  async function globaleSchalter() {
    if (schalterCache && jetzt() - schalterCache.t < 60000) return schalterCache.w;
    let w = {};
    try { const z = (await speicher().partition('schalter')).find((x) => x.rowKey === 'global'); if (z) w = JSON.parse(z.inhalt || '{}') || {}; } catch (_) { w = {}; }
    const o = {}; SCHALTER_NAMEN.forEach((n) => { if (typeof w[n] === 'boolean') o[n] = w[n]; });
    schalterCache = { t: jetzt(), w: o };
    return o;
  }
  async function betreiberSchalter(d, log) {
    const alt = await globaleSchalter(), neu = Object.assign({}, alt);
    const w = (d && d.schalter) || {};
    SCHALTER_NAMEN.forEach((n) => { if (!(n in w)) return; if (w[n] === true || w[n] === false) neu[n] = w[n]; else delete neu[n]; });
    await speicher().loeschen('schalter', 'global');
    await speicher().anlegen({ partitionKey: 'schalter', rowKey: 'global', art: 'schalter', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false, inhalt: JSON.stringify(neu) });
    schalterCache = { t: jetzt(), w: neu };
    log('Globale Schalter geaendert'); await betreiberMelden('Globale Schalter geändert', log);
    return { ok: true, schalter: neu };
  }
  // ---------- Betatester mit Einwilligung (Wunsch 22.12.2026) ----------
  // Je Freischaltcode eine Zeile: Name, E-Mail, zuletzt gemeldete Nutzungszahlen. Nie Patientendaten. Widerruf loescht die Zeile.
  const TESTER_OHNE_KONTAKT_TAGE = 180;
  const einzeilig = (x, max) => String(x == null ? '' : x).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  function testerDaten(d) {
    d = d && typeof d === 'object' ? d : {};
    const zahl = (x) => { const n = Math.floor(+x); return Number.isFinite(n) && n > 0 ? Math.min(n, 1000000) : 0; }, wort = (x) => (/^[A-Za-zÄÖÜäöüß0-9 .-]{1,30}$/.test(String(x || '')) ? String(x) : '');
    const bereiche = {}; Object.entries(d.bereiche && typeof d.bereiche === 'object' ? d.bereiche : {}).slice(0, 20).forEach(([k, v]) => { if (/^[A-Za-zÄÖÜäöüß -]{2,30}$/.test(k) && zahl(v)) bereiche[k] = zahl(v); });
    return { app: d.app === 'alpha' ? 'alpha' : 'launch', version: /^v\d{1,5}$/.test(String(d.version || '')) ? d.version : '', geraet: NUTZUNG_GERAETE.includes(d.geraet) ? d.geraet : 'andere', nativ: !!d.nativ,
      design: wort(d.design), start: wort(d.start), dunkel: !!d.dunkel, ls: zahl(d.ls), pt: zahl(d.pt), gkv: zahl(d.gkv), briefe: zahl(d.briefe), dienste: zahl(d.dienste), fehler: zahl(d.fehler), bereiche };
  }
  async function testerMerken(ps, t, kid, log) {
    if (!/^[0-9a-f]{8}$/.test(String(ps || ''))) return { ok: false, message: 'Freischaltcode fehlt.' };
    if (!t.an) { await speicher().loeschen('tester', ps); await speicher().loeschen('testerweg', ps); return { ok: true, an: false }; }
    const weg = (await speicher().partition('testerweg')).some((x) => x.rowKey === ps);
    if (weg && !t.neu) return { ok: true, an: false, beendet: true };   // vom Betreiber geloescht: erst nach neuer Einwilligung wieder
    const name = einzeilig(t.name, 80), mail = einzeilig(t.mail, 120), m2 = einzeilig(t.mail2, 120), mail2 = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(m2) && m2.toLowerCase() !== mail.toLowerCase() ? m2 : '';
    if (name.length < 2 || !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(mail)) return { ok: false, message: 'Name oder E-Mail fehlt.' };
    if (weg) await speicher().loeschen('testerweg', ps);
    const alt = (await speicher().partition('tester')).find((x) => x.rowKey === ps);
    let am = heute(); if (alt && !t.neu) { try { am = JSON.parse(alt.inhalt).am || am; } catch (_) {} }
    await speicher().ersetzen({ partitionKey: 'tester', rowKey: ps, art: 'tester', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false,
      inhalt: JSON.stringify({ name, mail, mail2, am, fassung: einzeilig(t.fassung, 30), konto: kid ? kid.slice(0, 12) : '', daten: testerDaten(t.daten) }) });
    if (!alt) try { await pushAnAlle('DienstDoc: neuer Tester', name + ' macht mit.', log); } catch (_) {}
    return { ok: true, an: true };
  }
  function testerListe(zeilen) {
    return zeilen.map((e) => { let x = {}; try { x = JSON.parse(e.inhalt || '{}') || {}; } catch (_) {} return { ps: e.rowKey, zuletzt: e.zeit, name: x.name || '', mail: x.mail || '', mail2: x.mail2 || '', am: x.am || '', fassung: x.fassung || '', konto: x.konto || '', daten: x.daten || {} }; })
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }
  // ---------- Rueckmeldungen als Nachrichten (Wunsch 24.12.2026) ----------
  // App: schreiben und Verlauf lesen; Konsole: lesen, antworten, erledigen, loeschen. Partition 'nachricht' (eine Zeile je Nachricht,
  // ref = Konto), 'nachrichtstand' (je Konto: bis wohin gelesen, erledigt). Kein Titel, kein Patientenname; nach 12 Monaten weg.
  const NACHRICHT_TAGE = 365, NACHRICHT_LANG = 1500, NACHRICHT_JE_TAG = 20, NACHRICHT_ALLE_TAG = 500, NACHRICHT_ARTEN = ['Fehler', 'Idee', 'Kritik', 'Lob'];
  const nachrichtText = (t) => String(t || '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u202a-\u202e\u2066-\u2069]/g, ' ').slice(0, NACHRICHT_LANG).trim();
  const nachrichtLesen = (e) => { let x = {}; try { x = JSON.parse(e.inhalt || '{}') || {}; } catch (_) {} return { id: e.rowKey, zeit: e.zeit, von: e.status === 'betreiber' ? 'team' : 'ich', art: x.art || '', text: x.text || '', info: x.info || '', s: x.s && typeof x.s === 'object' ? x.s : null }; };
  // Seit 25.12.2026 Ende-zu-Ende verschluesselt: Hier liegen nur Pakete { Kurzform des Schluessels: Paket }, eins je Geraet des Nutzers und eins
  // fuer die Konsole. Der private Teil der App bleibt in der App; der der Konsole liegt hier nur verschlossen: s = mit dem Statistik-Schluessel (den
  // der Server nicht kennt), n = Reserve mit dem Notfallschluessel, falls der Statistik-Schluessel verloren geht. Geoeffnet wird nur in der Konsole.
  const NACHRICHT_GERAETE = 3, nachrichtPub = (o) => /^B[A-Za-z0-9_-]{86}$/.test(String(o || '')), nachrichtKurz = (o) => String(o).slice(-16);
  function nachrichtSiegel(s) {
    const l = s && typeof s === 'object' && !Array.isArray(s) ? Object.entries(s) : [];
    if (!l.length || l.length > NACHRICHT_GERAETE + 2 || JSON.stringify(s).length > 30000) return null;
    return l.every(([k, v]) => /^[A-Za-z0-9_-]{16}$/.test(k) && /^m1(\.[A-Za-z0-9_-]{16,12000}){4}$/.test(String(v))) ? Object.fromEntries(l) : null;
  }
  async function nachrichtKonsole() { const z = (await speicher().partition('nachrichtkey')).find((e) => e.rowKey === 'aktuell'); let x = {}; try { x = JSON.parse((z && z.inhalt) || '{}') || {}; } catch (_) {} return nachrichtPub(x.o) ? x : null; }
  const NACHRICHT_ALTE_APP = 'Verschlüsselt. Bitte die App aktualisieren, dann ist die Nachricht lesbar.';
  const nachrichtFuer = (pub) => (e) => { const { info, s, ...x } = nachrichtLesen(e); return s ? Object.assign(x, pub ? { s: s[nachrichtKurz(pub)] || '', zu: true } : { text: NACHRICHT_ALTE_APP }) : x; };
  const nachrichtSort = (l) => l.sort((a, b) => String(a.rowKey).localeCompare(String(b.rowKey)));
  async function nachrichtStand(kid, neu) {
    const z = (await speicher().partition('nachrichtstand')).find((x) => x.rowKey === kid); let s = {}; try { s = JSON.parse((z && z.inhalt) || '{}') || {}; } catch (_) {}
    if (neu) { s = Object.assign(s, neu); await speicher().ersetzen({ partitionKey: 'nachrichtstand', rowKey: kid, art: 'nachrichtstand', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false, inhalt: JSON.stringify(s) }); }
    return s;
  }
  async function nachrichtAblegen(kid, ps, wer, inhalt) {
    const zeit = new Date(jetzt()).toISOString();
    await speicher().anlegen({ partitionKey: 'nachricht', rowKey: zeit.replace(/[^0-9]/g, '') + '-' + crypto.randomBytes(5).toString('hex'), art: 'nachricht', betrag: 0, zeit, seiten: 0, ref: kid, kuerzel: ps || '', status: wer, test: false, inhalt: JSON.stringify(inhalt) });
    return zeit;
  }
  // Benachrichtigung bei einer Antwort, nur auf Wunsch: Web-Fassung per Web Push (Partition 'nutzerpush'), Android-App fragt stuendlich mit
  // einem eigenen Rufzeichen nach (Partition 'nachrichtruf'), das ausser „neu: ja/nein“ nichts kann. Nie mit Inhalt.
  const RUF_JE_KONTO = 5, rufHash = (t) => sha('ruf|' + t).slice(0, 40), pushHash = (ep) => sha(ep).slice(0, 32);
  const nachrichtNeu = async (kid, l) => { const s = await nachrichtStand(kid); return l.filter((e) => e.ref === kid && e.status === 'betreiber' && String(e.zeit) > String(s.ich || '')).length; };
  async function nachrichtPush(kid, d) {
    const zeile = (p, r, x) => speicher().ersetzen(Object.assign({ partitionKey: p, rowKey: r, art: p, betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false }, x));
    const platz = async (p, wahl) => { const l = (await speicher().partition(p)).filter(wahl).sort((a, b) => String(a.zeit).localeCompare(String(b.zeit))); for (const e of l.slice(0, Math.max(0, l.length - RUF_JE_KONTO + 1))) await speicher().loeschen(p, e.rowKey); };
    if (d.weg) { if (d.weg.endpoint) { const r = pushHash(String(d.weg.endpoint)); if ((await speicher().partition('nutzerpush')).some((e) => e.rowKey === r && e.konto === kid)) await speicher().loeschen('nutzerpush', r); }
      if (d.weg.ruf) { const r = rufHash(String(d.weg.ruf)); if ((await speicher().partition('nachrichtruf')).some((e) => e.rowKey === r && e.ref === kid)) await speicher().loeschen('nachrichtruf', r); } return { ok: true }; }
    if (d.ruf === true) { const t = b64u(crypto.randomBytes(24)); await platz('nachrichtruf', (e) => e.ref === kid); await zeile('nachrichtruf', rufHash(t), { ref: kid }); return { ok: true, ruf: t }; }
    if (d.abo) {
      const a = d.abo, ep = String(a.endpoint || ''); if (ep.length > 1000 || !PUSH_DIENSTE.test(ep) || !a.keys || b64uLesen(a.keys.p256dh).length !== 65 || b64uLesen(a.keys.auth).length !== 16) return { ok: false, message: 'Benachrichtigungen gehen auf diesem Gerät nicht.' };
      await platz('nutzerpush', (e) => e.konto === kid && e.rowKey !== pushHash(ep)); await zeile('nutzerpush', pushHash(ep), { konto: kid, ref: JSON.stringify({ endpoint: ep, keys: { p256dh: a.keys.p256dh, auth: a.keys.auth } }) });
    }
    return { ok: true, oeffentlich: (await vapid()).oeffentlich };
  }
  async function nachrichtMelden(kid, log) {
    for (const a of (await speicher().partition('nutzerpush')).filter((e) => e.konto === kid)) try {
      const r = await pushSenden(JSON.parse(a.ref), JSON.stringify({ titel: 'DienstDoc', text: 'Neue Antwort auf deine Rückmeldung.', ziel: 'nachricht' }));
      if (r && (r.status === 404 || r.status === 410)) await speicher().loeschen('nutzerpush', a.rowKey);
    } catch (e) { log('Push an Nutzer: ' + ((e && e.message) || e)); }
  }
  // Abfrage der Android-App im Hintergrund: ohne Freischaltcode und Kontoschluessel, nur mit dem Rufzeichen
  async function nachrichtRuf(request, context) {
    const id = absender(request), t = jetzt(), min = gesperrt(id, t); if (min) return json(429, {}, { ok: false });
    if (request.method !== 'POST' || !speicherAn()) return json(400, {}, { ok: false });
    let d = null; try { d = JSON.parse(await request.text()); } catch (_) {} const ruf = String((d && d.ruf) || '');
    const z = /^[\w-]{32}$/.test(ruf) ? (await speicher().partition('nachrichtruf')).find((e) => e.rowKey === rufHash(ruf)) : null;
    if (!z) return json(200, {}, { ok: true, ende: true });   // abgelaufen oder geloescht: Die App hoert auf zu fragen
    const l = await speicher().partition('nachricht'); if (!l.some((e) => e.ref === z.ref)) { await speicher().loeschen('nachrichtruf', z.rowKey); return json(200, {}, { ok: true, ende: true }); }
    return json(200, {}, { ok: true, neu: (await nachrichtNeu(z.ref, l)) > 0 });
  }
  async function nachricht(kid, ps, d, log) {
    if (d.schritt === 'push') return nachrichtPush(kid, d);
    const konsole = await nachrichtKonsole(), pub = nachrichtPub(d.pub) ? String(d.pub) : '';
    if (pub) { const p = (await nachrichtStand(kid)).pubs || []; if (!p.includes(pub)) await nachrichtStand(kid, { pubs: p.concat(pub).slice(-NACHRICHT_GERAETE) }); }
    if (d.schritt === 'schluessel') return { ok: true, team: konsole ? konsole.o : '' };
    const alle = nachrichtSort(await speicher().partition('nachricht')), meine = alle.filter((e) => e.ref === kid);
    if (d.schritt === 'senden') {
      const siegel = d.siegel ? nachrichtSiegel(d.siegel) : null; if (d.siegel && !siegel) return { ok: false, message: 'Die Nachricht ist beschädigt angekommen.' };
      if (siegel && (!konsole || !siegel[nachrichtKurz(konsole.o)])) return { ok: false, grund: 'schluessel', team: konsole ? konsole.o : '', message: 'Der Schlüssel hat sich geändert. Bitte noch einmal senden.' };
      const text = siegel ? '' : nachrichtText(d.text); if (!siegel && text.length < 2) return { ok: false, message: 'Bitte kurz schreiben, worum es geht.' };
      const tag = new Date(jetzt() - 864e5).toISOString(), frisch = alle.filter((e) => e.status === 'nutzer' && String(e.zeit) > tag);
      if (frisch.filter((e) => e.ref === kid || (ps && e.kuerzel === ps)).length >= NACHRICHT_JE_TAG) return { ok: false, message: 'Heute sind schon ' + NACHRICHT_JE_TAG + ' Nachrichten angekommen. Bitte morgen weiterschreiben oder eine E-Mail schicken.' };
      if (frisch.length >= NACHRICHT_ALLE_TAG) return { ok: false, message: 'Gerade kommen zu viele Nachrichten an. Bitte schick eine E-Mail.' };
      const art = !siegel && NACHRICHT_ARTEN.includes(d.art) ? d.art : '', s = await nachrichtStand(kid), offen = meine.some((e) => e.status === 'nutzer' && String(e.zeit) > String(s.team || ''));
      const zeit = await nachrichtAblegen(kid, ps, 'nutzer', siegel ? { s: siegel } : { art, text, info: einzeilig(d.info, 120) });
      await nachrichtStand(kid, { erledigt: false, ich: zeit });
      if (!offen) try { await pushAnAlle('DienstDoc: neue Nachricht', (art || 'Rückmeldung') + ' von Konto ' + kid.slice(0, 12) + '. Lesen: Konsole, Reiter Nachrichten.', log); } catch (_) {}   // nie der Text; keine Push-Flut bei mehreren hintereinander
      return { ok: true, team: konsole ? konsole.o : '', liste: meine.map(nachrichtFuer(pub)).concat([siegel ? { zeit, von: 'ich', art: '', text: '', s: siegel[nachrichtKurz(pub)] || '', zu: true } : { zeit, von: 'ich', art, text }]).slice(-100) };
    }
    const s = await nachrichtStand(kid), neu = meine.filter((e) => e.status === 'betreiber' && String(e.zeit) > String(s.ich || '')).length;
    if (d.schritt === 'zahl') return { ok: true, neu };
    if (neu) await nachrichtStand(kid, { ich: String(meine[meine.length - 1].zeit) });
    return { ok: true, neu, team: konsole ? konsole.o : '', liste: meine.slice(-100).map(nachrichtFuer(pub)) };
  }
  async function betreiberNachrichten(d, log) {
    const konsole = await nachrichtKonsole();
    if (d.schritt === 'schluessel') {   // anlegen, oder nach neuem Statistik-Schluessel neu verschliessen (gleiches o). Ein anderes o nur mit Nachweis, sobald es eine Reserve gibt
      const o = String(d.o || ''), s = String(d.s || ''), n = String(d.n || (konsole && konsole.o === o && konsole.n) || '');
      if (!nachrichtPub(o) || !/^[A-Za-z0-9+/=]{16}\.[A-Za-z0-9+/=]{20,400}$/.test(s) || (n && !/^n1(\.[A-Za-z0-9_-]{16,400}){3}$/.test(n))) return { ok: false, message: 'Der Schlüssel ist beschädigt.' };
      const anders = !konsole || konsole.o !== o; if (konsole && anders && konsole.n && !await notfallNachweis(d.antwort)) return { ok: false, message: 'Der Nachweis mit dem Notfallschlüssel fehlt oder ist abgelaufen.' };
      await speicher().ersetzen({ partitionKey: 'nachrichtkey', rowKey: 'aktuell', art: 'nachrichtkey', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false, inhalt: JSON.stringify({ o, s, n, am: anders ? heute() : konsole.am || heute() }) });
      if (konsole && anders) await betreiberMelden('Nachrichten neu begonnen (alte sind nicht mehr lesbar)', log);
      return betreiberNachrichten({}, log);
    }
    const alle = nachrichtSort(await speicher().partition('nachricht')), kennung = String(d.kennung || '').toLowerCase();
    if (d.schritt) {
      const kids = /^[0-9a-f]{12}$/.test(kennung) ? [...new Set(alle.map((e) => e.ref).filter((r) => String(r).startsWith(kennung)))] : [];
      if (kids.length !== 1) return { ok: false, message: 'Unterhaltung nicht gefunden.' };
      const kid = kids[0], ihre = alle.filter((e) => e.ref === kid);
      if (d.schritt === 'gelesen') await nachrichtStand(kid, { team: String(ihre[ihre.length - 1].zeit) });
      else if (d.schritt === 'erledigt') await nachrichtStand(kid, { erledigt: d.an !== false, team: String(ihre[ihre.length - 1].zeit) });
      else if (d.schritt === 'loeschen') { for (const e of ihre) await speicher().loeschen('nachricht', e.rowKey); await speicher().loeschen('nachrichtstand', kid); }
      else if (d.schritt === 'antworten') {
        const siegel = d.siegel ? nachrichtSiegel(d.siegel) : null, text = siegel ? '' : nachrichtText(d.text), pubs = (await nachrichtStand(kid)).pubs || []; if (!siegel && !text) return { ok: false, message: 'Die Antwort ist leer.' };
        if (pubs.length && !siegel) return { ok: false, message: 'Bitte die Konsole neu laden: Antworten gehen nur noch verschlüsselt.' };
        if (siegel && !pubs.every((o) => siegel[nachrichtKurz(o)])) return { ok: false, message: 'Ein Gerät ist dazugekommen. Bitte noch einmal senden.' };
        const zeit = await nachrichtAblegen(kid, '', 'betreiber', siegel ? { s: siegel } : { text }); await nachrichtStand(kid, { team: zeit });
        await nachrichtMelden(kid, log); await betreiberMelden('Antwort an Konto ' + kid.slice(0, 12) + ' geschickt', log);   // wer den Schluessel stiehlt, kann nicht unbemerkt in unserem Namen schreiben
      } else return { ok: false, message: 'Unbekannter Schritt.' };
      return betreiberNachrichten({}, log);
    }
    const st = {}; (await speicher().partition('nachrichtstand')).forEach((e) => { try { st[e.rowKey] = JSON.parse(e.inhalt || '{}') || {}; } catch (_) {} });
    const name = {}, notiz = {}; testerListe(await speicher().partition('tester')).forEach((x) => { if (x.konto) name[x.konto] = x.name; }); (await speicher().partition('notiz')).forEach((e) => { notiz[e.rowKey.slice(0, 12)] = e.text || ''; });
    const eigen = konsole ? nachrichtKurz(konsole.o) : '';
    const g = new Map(); alle.forEach((e) => { if (!g.has(e.ref)) g.set(e.ref, []); g.get(e.ref).push(e); });
    const liste = [...g].map(([kid, l]) => { const s = st[kid] || {}, k = kid.slice(0, 12); return { kennung: k, name: name[k] || '', notiz: notiz[k] || '', pubs: s.pubs || [], erledigt: !!s.erledigt, neu: l.filter((e) => e.status === 'nutzer' && String(e.zeit) > String(s.team || '')).length, zuletzt: l[l.length - 1].zeit, gesehen: l.some((e) => e.status === 'betreiber') && !l.some((e) => e.status === 'betreiber' && String(e.zeit) > String(s.ich || '')), nachrichten: l.slice(-100).map(nachrichtLesen).map(({ s: x, ...m }) => { if (!x) return m; return Object.assign(m, { s: x[eigen] || '', zu: true }); }) }; })
      .sort((a, b) => (b.neu > 0) - (a.neu > 0) || a.erledigt - b.erledigt || String(b.zuletzt).localeCompare(String(a.zuletzt)));
    return { ok: true, schluessel: konsole, notfall: notfallKey(), liste };
  }
  async function betreiberTesterLoeschen(d) {
    const ps = String(d.ps || ''); if (!/^[0-9a-f]{8}$/.test(ps)) return { ok: false, message: 'Unbekannter Code.' };
    await speicher().loeschen('tester', ps);
    await speicher().ersetzen({ partitionKey: 'testerweg', rowKey: ps, art: 'testerweg', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false });
    return { ok: true, ps };
  }

  // ---------- Kontakt fuer Sicherheitsmeldungen (Wunsch 24.12.2026, Art. 33 Abs. 2 / Art. 30 Abs. 2 DSGVO) ----------
  // Name und E-Mail gehen versiegelt in den Speicher: X25519 + HKDF + AES-256-GCM mit dem oeffentlichen Notfallschluessel. Den privaten
  // Teil hat nur der Betreiber, offline -- weder die Weiterleitung noch wer sie uebernimmt kann gespeicherte Adressen lesen. Im Klartext
  // liegt die Adresse hier nur waehrend der einen Anfrage, die den Bestaetigungscode verschickt.
  const KONTAKT_MAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
  const notfallKey = () => (/^[A-Za-z0-9_-]{43}$/.test(String(env.NOTFALL_OEFFENTLICH || '')) ? String(env.NOTFALL_OEFFENTLICH) : '');
  const notfallFp = () => (notfallKey() ? sha('notfall|' + notfallKey()).slice(0, 8) : '');
  function versiegeln(text) {
    const an = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x: notfallKey() }, format: 'jwk' }), e = crypto.generateKeyPairSync('x25519');
    const ex = e.publicKey.export({ format: 'jwk' }).x, geteilt = crypto.diffieHellman({ privateKey: e.privateKey, publicKey: an });
    const key = Buffer.from(crypto.hkdfSync('sha256', geteilt, Buffer.concat([b64uLesen(ex), b64uLesen(notfallKey())]), Buffer.from('dienstdoc-notfall-v1'), 32)), iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv), ct = Buffer.concat([c.update(String(text), 'utf8'), c.final(), c.getAuthTag()]);
    return ['n1', ex, b64u(iv), b64u(ct)].join('.');
  }
  // Versand ueber Azure Communication Services (Datenstandort laut Skript); Anmeldung mit der eigenen Identitaet der Funktion, kein Schluessel
  const MAIL_RESSOURCE = 'https://communication.azure.com/', MAIL_HILFE = 'support@dienstdoc.de';   // Antworten auf alle Mails des Servers (Wunsch 27.12.2026)
  const mailBereit = () => /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)?\.communication\.azure\.com$/i.test(String(env.MAIL_ENDPUNKT || '')) && KONTAKT_MAIL.test(String(env.MAIL_ABSENDER || ''));
  async function mailSenden(m, log) {
    if (!mailBereit()) return { ok: false, grund: 'nicht eingerichtet' };
    try {
      const token = await identitaetToken(MAIL_RESSOURCE); if (!token) return { ok: false, grund: 'keine Anmeldung bei Azure' };
      if (!m.antwort) m = Object.assign({}, m, { antwort: MAIL_HILFE });   // Antworten sollen ankommen
      const adr = (l) => (l || []).map((x) => ({ address: x })), vorgang = crypto.randomUUID();
      const r = await holeFetch()(env.MAIL_ENDPUNKT + '/emails:send?api-version=2023-03-31', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'Operation-Id': vorgang },
        body: JSON.stringify(Object.assign({ senderAddress: env.MAIL_ABSENDER, content: { subject: m.betreff, plainText: m.text }, recipients: { to: adr(m.an), bcc: adr(m.bcc) }, userEngagementTrackingDisabled: true }, m.antwort ? { replyTo: adr([m.antwort]) } : {})) });
      if (r.status === 202 || r.status === 200) { const j = await r.json().catch(() => null), id = String((j && j.id) || vorgang); return { ok: true, id: /^[\w-]{8,64}$/.test(id) ? id : vorgang }; }
      const warten = ganz(r.headers && r.headers.get && r.headers.get('retry-after'), 0), j = await r.json().catch(() => null);
      log('Mail: HTTP ' + r.status); return { ok: false, status: r.status, warten, grund: r.status === 429 ? 'Mengengrenze erreicht' : r.status === 401 || r.status === 403 ? 'Azure erlaubt den Versand noch nicht (Rolle fehlt)' : einzeilig((j && j.error && j.error.message) || 'HTTP ' + r.status, 160) };
    } catch (x) { log('Mail: ' + ((x && x.message) || x)); return { ok: false, grund: 'Azure-Mail nicht erreichbar' }; }
  }
  // 25.12.2026: „angenommen“ heisst nur, dass Azure die Mail in die Warteschlange legt. Hier das Ergebnis: raus | fehler | laeuft
  async function mailErgebnis(id, log, mal = 6) {
    for (let i = 0; i < mal; i++) {
      await schlafen(i ? 3000 : 1500);
      try {
        const token = await identitaetToken(MAIL_RESSOURCE); if (!token) return { stand: 'laeuft' };
        const r = await holeFetch()(env.MAIL_ENDPUNKT + '/emails/operations/' + encodeURIComponent(id) + '?api-version=2023-03-31', { headers: { Authorization: 'Bearer ' + token } }), j = await r.json().catch(() => null), s = String((j && j.status) || '');
        if (s === 'Succeeded') return { stand: 'raus' };
        if (s === 'Failed' || s === 'Canceled') { const e = (j && j.error) || {}; log('Mail: Vorgang ' + s + ' ' + einzeilig(e.code, 60)); return { stand: 'fehler', grund: einzeilig([e.code, e.message].filter(Boolean).join(': ').replace(/[\w.+-]+@[\w.-]+/g, '…'), 220) || s }; }
      } catch (x) { log('Mail-Status: ' + ((x && x.message) || x)); }
    }
    return { stand: 'laeuft' };
  }
  const mailMaske = (m) => { const [a, b] = String(m).split('@'); return a.slice(0, 1) + '…@' + b; };
  async function kontaktZeile(p, kid) { return (await speicher().partition(p)).find((x) => x.rowKey === kid) || null; }
  // „an“ erst, wenn Notfallschluessel UND Mailversand eingerichtet sind -- vorher fragt die App niemanden
  async function kontaktStand(kid) {
    const an = !!notfallKey() && mailBereit(); if (!an) return { an: false, ok: false, am: '' };
    const z = await kontaktZeile('sicherkontakt', kid); return { an, alt: !!z && z.fp !== notfallFp(), ok: !!z && z.fp === notfallFp(), am: (z && z.zeit) || '' };
  }
  const KONTAKT_JE_TAG = 5, KONTAKT_MIN = 60, KONTAKT_VERSUCHE = 5;   // 60 Minuten (25.12.2026, vorher 15): Manche Anbieter halten Mails unbekannter Absender laenger zurueck
  // Konto löschen ohne App (Wunsch 26.12.2026): Die Adresse selbst liegt nur versiegelt da, der Server kann sie nicht lesen. Damit er das Konto zu einer
  // eingetippten Adresse trotzdem findet, merkt er sich eine Prüfsumme (scrypt mit zufälligem Zusatz, bewusst langsam). Nur Launch, nicht Alpha.
  async function mailMarke(mail) {
    const lies = async () => (await speicher().partition('pfeffer')).find((x) => x.rowKey === 'mail'); let z = await lies();
    if (!z) { await speicher().anlegen({ partitionKey: 'pfeffer', rowKey: 'mail', art: 'pfeffer', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false, inhalt: crypto.randomBytes(32).toString('hex') }); z = await lies(); }
    return new Promise((ja, nein) => crypto.scrypt(String(mail).toLowerCase(), String(z.inhalt), 24, (f, k) => (f ? nein(f) : ja(k.toString('hex')))));
  }
  async function kontakt(kid, d, log, web) {
    if (d.schritt === 'loeschen') { await speicher().loeschen('sicherkontakt', kid); await speicher().loeschen('kontaktcode', kid); return { ok: true, kontakt: await kontaktStand(kid) }; }
    if (!notfallKey() || !mailBereit()) return { ok: false, message: 'Die Bestätigung per E-Mail ist gerade nicht eingerichtet.', mailFehler: true };
    const alt = await kontaktZeile('kontaktcode', kid); let a = {}; try { a = JSON.parse((alt && alt.inhalt) || '{}') || {}; } catch (_) {}
    if (d.schritt === 'code') {
      const name = einzeilig(d.name, 80), mail = einzeilig(d.mail, 120).toLowerCase();
      if (name.length < 2) return { ok: false, message: 'Bitte deinen Namen eintragen.' };
      if (!KONTAKT_MAIL.test(mail)) return { ok: false, message: 'Bitte eine gültige E-Mail-Adresse eintragen.' };
      const n = a.tag === heuteTag() ? ganz(a.n, 0) : 0;
      if (n >= KONTAKT_JE_TAG) return { ok: false, message: 'Heute wurden schon ' + KONTAKT_JE_TAG + ' Codes verschickt. Bitte morgen noch einmal versuchen.', mailFehler: true };
      if (alt && a.am && jetzt() - a.am < 45000) return { ok: false, message: 'Der Code ist unterwegs. Einen neuen gibt es in einer Minute.' };
      // Azure erlaubt mit der mitgelieferten Absenderadresse nur 10 Mails je Stunde -- zwei bleiben fuer den Ernstfall frei
      const rk = heute().slice(0, 13), zl = await kontaktZeile('mailzaehler', rk), bisher = +(zl && zl.betrag) || 0;
      if (bisher >= ganz(env.MAIL_JE_STUNDE, 8)) return { ok: false, message: 'Gerade bestätigen viele ihre Adresse. Bitte in einer Stunde noch einmal versuchen.', mailFehler: true };
      const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0'), salz = crypto.randomBytes(12).toString('hex');
      await speicher().ersetzen({ partitionKey: 'mailzaehler', rowKey: rk, art: 'mailzaehler', betrag: bisher + 1, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false });
      await speicher().ersetzen({ partitionKey: 'kontaktcode', rowKey: kid, art: 'kontaktcode', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'offen', test: false, fp: notfallFp(),
        inhalt: JSON.stringify({ h: sha(salz + '|' + code), salz, am: jetzt(), bis: jetzt() + KONTAKT_MIN * 60000, v: 0, tag: heuteTag(), n: n + 1, s: versiegeln(JSON.stringify({ name, mail })), mh: web ? await mailMarke(mail) : '' }) });
      const r = await mailSenden({ an: [mail], betreff: 'DienstDoc: dein Bestätigungscode', text: 'Hallo ' + name + ',\n\ndein Code für DienstDoc: ' + code + '\n\nEr gilt ' + KONTAKT_MIN + ' Minuten. An diese Adresse kommen nur Meldungen zur Sicherheit und zum Datenschutz, keine Werbung.\n\nDu hast das nicht angefordert? Dann ignoriere diese Mail. DienstDoc fragt nie nach deinem Passwort.\n' }, log);
      if (!r.ok) return { ok: false, message: 'Der Code konnte nicht verschickt werden (' + r.grund + '). Bitte später noch einmal versuchen.', mailFehler: true };
      // 26.12.2026: Azure nimmt die Mail an und verwirft sie dann, wenn der Anbieter (z. B. Yahoo) vorher abgelehnt hat (Sperrliste, 24 Stunden). Nicht so tun, als wäre der Code unterwegs
      if ((await mailErgebnis(r.id, log, 3)).stand === 'fehler') return { ok: false, message: 'Der E-Mail-Anbieter dieser Adresse nimmt unsere Mails gerade nicht an. Bitte eine andere Adresse nehmen oder es morgen noch einmal versuchen.', mailFehler: true };
      return { ok: true, gesendet: mailMaske(mail), minuten: KONTAKT_MIN };
    }
    if (d.schritt === 'bestaetigen') {
      if (!alt || !a.h || jetzt() > a.bis || alt.fp !== notfallFp()) return { ok: false, message: 'Der Code ist abgelaufen. Bitte einen neuen anfordern.', neu: true };
      if (a.v >= KONTAKT_VERSUCHE) return { ok: false, message: 'Zu viele falsche Versuche. Bitte einen neuen Code anfordern.', neu: true };
      if (!gleich(sha(a.salz + '|' + String(d.code || '').replace(/\D/g, '')), a.h)) { a.v++; await speicher().aendern({ partitionKey: 'kontaktcode', rowKey: kid, inhalt: JSON.stringify(a) }); return { ok: false, message: 'Der Code stimmt nicht.' }; }
      await speicher().ersetzen({ partitionKey: 'sicherkontakt', rowKey: kid, art: 'sicherkontakt', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false, fp: notfallFp(), inhalt: a.s, mh: a.mh || '' });
      await speicher().loeschen('kontaktcode', kid);
      return { ok: true, kontakt: await kontaktStand(kid) };
    }
    // Neuer Notfallschluessel (Wunsch 25.12.2026): Die App reicht die schon bestaetigte Adresse still nach. Nur wenn fuer dieses Konto eine
    // bestaetigte Zeile unter einem frueheren Schluessel liegt -- eine neue Adresse kommt so nicht hinein, ohne dass vorher eine bestaetigt war.
    if (d.schritt === 'neu-versiegeln') {
      const z = await kontaktZeile('sicherkontakt', kid), name = einzeilig(d.name, 80), mail = einzeilig(d.mail, 120).toLowerCase();
      if (!z || z.fp === notfallFp() || name.length < 2 || !KONTAKT_MAIL.test(mail)) return { ok: false, message: 'Nicht nötig.' };
      await speicher().ersetzen({ partitionKey: 'sicherkontakt', rowKey: kid, art: 'sicherkontakt', betrag: 0, zeit: z.zeit, seiten: 0, ref: '', status: 'ok', test: false, fp: notfallFp(), inhalt: versiegeln(JSON.stringify({ name, mail })), mh: web ? await mailMarke(mail) : '' });
      return { ok: true, kontakt: await kontaktStand(kid) };
    }
    if (d.schritt === 'zustimmung') {   // AVV-Nachweis zum pseudonymen Konto (Art. 28 Abs. 9): nur Fassung und Zeitpunkt
      const fassung = einzeilig(d.fassung, 30); if (!/^[a-z]+-\d{4}-\d\d-\d\d$/.test(fassung)) return { ok: false, message: 'Fassung fehlt.' };
      await speicher().ersetzen({ partitionKey: 'avv', rowKey: kid, art: 'avv', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false, fassung }); return { ok: true };
    }
    return { ok: false, message: 'Unbekannter Schritt.' };
  }
  // ---------- Konto anlegen statt Freischaltcode (Wunsch 24.12.2026) ----------
  // Name + E-Mail + Bestätigungscode; danach bekommt die App im Hintergrund ihren eigenen Zugang (technisch ein Code, der genau zu diesem
  // Konto gehört). Entziehen, Chargen, Fristen usw. gelten damit unverändert. Kein Anmelden und kein Zurücksetzen per E-Mail.
  const REG_CHARGE = 'konten', REG_IP = new Map();
  async function zugangFuer(kid) {
    const kc = await kontaktZeile('kontocode', kid); if (!kc || !kc.ref) return null;
    const c = (await codesAlle()).find((x) => sha('code|' + x).slice(0, 8) === kc.ref); return c ? { code: c, entzogen: (await codesEntzogen()).has(kc.ref) } : null;
  }
  // Zahlungs-Probebetrieb (24.12.2026): Mit Testschlüsseln lädt die Testkarte Guthaben ohne Geld, echte Briefe kosten aber Porto. Das ist nur für
  // bekannte Tester mit Freischaltcode gedacht. Selbst angelegte Konten sehen nur Zahlarten mit echtem Geld; gibt es keine, gibt es auch keine Briefe.
  const ZAHLEN_ZU_TEXT = 'Aufladen und Briefversand schalten wir erst nach der Probephase frei. Alles andere kannst du schon nutzen.';
  const selbstAngelegt = async (kid) => { const kc = await kontaktZeile('kontocode', kid); return !!(kc && kc.ref) && (await codesTabelle()).some((x) => x.charge === REG_CHARGE && sha('code|' + x.code).slice(0, 8) === kc.ref); };
  const zahlartenFuer = async (kid) => (await selbstAngelegt(kid)) ? zahlarten().filter((a) => a === 'stripe' ? !/^(sk|rk)_test_/.test(String(env.STRIPE_GEHEIM)) : env.PAYPAL_MODUS === 'live') : zahlarten();
  async function registrieren(request, context) {
    const log = logVon(context), herkunft = request.headers.get('origin') || '', cors = corsKopf(herkunft);
    if (request.method === 'OPTIONS') return { status: 204, headers: cors };
    if (!herkunftListe().includes(herkunft)) return { status: 403, headers: cors, body: 'Nicht erlaubt' };
    const id = absender(request), t = jetzt(), min = gesperrt(id, t); if (min) return json(429, cors, { status: 429, message: 'Zu viele Fehlversuche. Bitte in ' + min + ' Minuten erneut versuchen.', minuten: min });
    let d = null; try { d = JSON.parse(await request.text()); } catch (_) {} d = d && typeof d === 'object' ? d : {};
    const kid = kontoId(d.token), k = d.kontakt && typeof d.kontakt === 'object' ? d.kontakt : {};
    if (!kid) return json(400, cors, { status: 400, message: 'Anfrage unvollständig – bitte die App aktualisieren.' });
    if (!speicherAn()) return json(503, cors, { status: 503, message: 'Gerade nicht erreichbar.' });
    if (await kontoGesperrt(kid)) return json(403, cors, { status: 403, message: 'Dieses Konto ist gesperrt.', gesperrt: true });
    try {
      if (k.schritt === 'anmelden') {   // zweites Gerät: der Kontoschlüssel des ersten genügt
        const z = await zugangFuer(kid); if (!z) { await fehlversuch(id, t, log); return json(200, cors, { ok: false, message: 'Diesen Kontoschlüssel kennen wir nicht.' }); }
        return json(200, cors, z.entzogen ? { ok: false, message: CODE_ENTZOGEN_TEXT, entzogen: true } : { ok: true, zugang: z.code });
      }
      if ((await globaleSchalter()).registrierungZu === true) return json(200, cors, { ok: false, zu: true, message: 'Neue Konten sind gerade nicht möglich.' });
      if (k.schritt === 'code') {
        const tag = heuteTag(), mehr = (s) => { const n = (REG_IP.get(s) || 0) + 1; REG_IP.set(s, n); return n; }; if (REG_IP.size > 5000) REG_IP.clear();
        // je Anschluss höchstens 4 Codes in der Stunde, damit niemand allein die Mailgrenze von Azure aufbraucht
        if (mehr(id + '|' + heute().slice(0, 13)) > 4) return json(200, cors, { ok: false, message: 'Von diesem Anschluss kamen gerade viele Anmeldungen. Bitte in einer Stunde noch einmal versuchen.', mailFehler: true });
        if (mehr(id + '|' + tag) > 12) return json(200, cors, { ok: false, message: 'Von diesem Anschluss kamen heute schon viele Anmeldungen. Bitte morgen noch einmal versuchen.', mailFehler: true });
        if ((await codesTabelle()).filter((x) => x.charge === REG_CHARGE && x.zeit.slice(0, 10) === tag).length >= ganz(env.KONTEN_JE_TAG, 60)) return json(200, cors, { ok: false, message: 'Heute wurden schon sehr viele Konten angelegt. Bitte morgen noch einmal versuchen.', mailFehler: true });
        if (!notfallKey() || !mailBereit()) return json(200, cors, { ok: false, nichtBereit: true, message: 'Konto anlegen ist gerade nicht möglich.' });
        return json(200, cors, await kontakt(kid, k, log, !istAlpha(request)));
      }
      if (k.schritt === 'bestaetigen') {
        const r = await kontakt(kid, k, log); if (!r.ok) return json(200, cors, r);
        await kontakt(kid, { schritt: 'zustimmung', fassung: k.fassung }, log);
        let z = await zugangFuer(kid);
        if (!z) {
          const zeichen = 'abcdefghjkmnpqrstuvwxyz23456789', teil = () => Array.from({ length: 4 }, () => zeichen[crypto.randomInt(zeichen.length)]).join(''), da = new Set(await codesAlle());
          let c = ''; do { c = 'k' + heute().slice(2, 4) + '-' + teil() + '-' + teil(); } while (da.has(c));
          const ps = sha('code|' + c).slice(0, 8), zeile = (p, rk, ref, mehr) => speicher().anlegen(Object.assign({ partitionKey: p, rowKey: rk, art: p, betrag: 0, zeit: heute(), seiten: 0, ref, status: 'ok', test: false }, mehr || {}));
          if (!(await speicher().partition('charge')).some((x) => x.rowKey === REG_CHARGE)) await chargeSpeichern(REG_CHARGE, { gruppe: 'launch', name: 'Selbst angelegte Konten', app: 'launch' });
          await zeile('freicode', ps, '', { code: c, gruppe: 'launch', charge: REG_CHARGE }); await zeile('codekonto', ps, kid); freiCache.t = 0; chargeCache.t = 0; await kontoCodeMerken(kid, ps);
          z = { code: c }; const n = (await codesTabelle()).filter((x) => x.charge === REG_CHARGE).length;
          try { await pushAnAlle('DienstDoc: neues Konto', 'Kundennummer ' + kid.slice(0, 12) + '. Damit sind es ' + n + ' selbst angelegte.', log); } catch (_) {}
        }
        return json(200, cors, { ok: true, zugang: z.code, kontakt: r.kontakt });
      }
      return json(400, cors, { status: 400, message: 'Unbekannter Schritt.' });
    } catch (x) { log('Registrieren: ' + ((x && x.message) || x)); return json(502, cors, { status: 502, message: 'Gerade nicht erreichbar. Bitte gleich noch einmal versuchen.' }); }
  }
  // ---------- Rechte der Nutzer (24.12.2026): Auskunft (Art. 15, 20), Widerspruch (Art. 21), Löschung (Art. 17) ----------
  async function meineDaten(kid, ps) {
    const alle = await speicher().alle(), eins = (p, rk) => alle.find((e) => e.partitionKey === p && e.rowKey === rk) || null, lies = (e) => { try { return JSON.parse((e && e.inhalt) || '{}') || {}; } catch (_) { return {}; } };
    const z = eins(kid, 'k-zuletzt') || {}, t = eins('tester', ps), inst = eins('installation', ps), k = eins('sicherkontakt', kid), v = eins('avv', kid), n = eins('notiz', kid), cn = eins('codenotiz', ps), sp = eins('sperre', kid), g = eins('geraetbindung', kid), b = await buchungen(kid), p = await proLesen(kid), auto = await autoLesen(kid);
    const eigene = (e) => { const q = String(e.rowKey).split('-')[3] || ''; return q && (kid.startsWith(q) || q === ps); };
    return { ok: true, stand: heute(), kundennummer: kid.slice(0, 12), daten: {
      'Kontakt für Sicherheitsmeldungen': k ? { hinterlegt_am: k.zeit, hinweis: 'Name und E-Mail liegen verschlüsselt; der Server kann sie nicht lesen. Deine eigene Kopie steht in der App.' + (k.mh ? ' Dazu eine Prüfsumme der E-Mail-Adresse, damit du das Konto auch ohne App löschen kannst.' : '') } : 'keiner',
      'Zustimmung zu Bedingungen und AVV': v ? { fassung: v.fassung, am: v.zeit } : 'keine Meldung',
      'Guthaben und Buchungen': { guthaben_cent: saldo(b), buchungen: b.map((x) => ({ zeit: x.zeit, art: x.art, betrag_cent: x.betrag, seiten: x.seiten || 0, status: x.status, auftrag: x.ref || '' })) },
      'Pro und Abo': { stufe: p.stufe || '', test_bis: p.testBis || '', abo: p.aboTakt || '', abo_bis: p.aboBis || '', verlauf: alle.filter((e) => e.partitionKey === 'aboverlauf' && e.konto === kid).map((e) => ({ zeit: e.zeit, was: e.was })) },
      'Automatisch aufladen': auto && auto.an ? { an: true, betrag_cent: auto.betrag, zahlungsmittel: auto.karte || '' } : { an: false },
      'Nutzung (je Konto)': { widerspruch: z.widerspruch || '', letzter_kontakt: z.zeit || '', tage_je_monat: (() => { try { return JSON.parse(z.tage || '{}'); } catch (_) { return {}; } })(), version: z.version || '', geraet: z.geraet || '' },
      'Brief-Statistik': alle.filter((e) => e.partitionKey === 'briefstat' && eigene(e)).map((e) => Object.assign({ tag: String(e.rowKey).slice(0, 10), seiten: e.seiten }, lies(e))),
      'Freischaltcode': { kuerzel: ps, installation: inst ? Object.assign({ tage: inst.betrag }, lies(inst)) : null, notiz_des_betreibers: cn ? cn.text || '' : '' },
      'Rückmeldungen': nachrichtSort(alle.filter((e) => e.partitionKey === 'nachricht' && e.ref === kid)).map((e) => { const x = nachrichtLesen(e), wer = { zeit: x.zeit, von: x.von === 'team' ? 'DienstDoc' : 'dir' }; return x.s ? Object.assign(wer, { verschluesselt: x.s }) : Object.assign(wer, { art: x.art, text: x.text, technik: x.info }); }),
      'Benachrichtigung bei Antwort': alle.filter((e) => (e.partitionKey === 'nutzerpush' && e.konto === kid) || (e.partitionKey === 'nachrichtruf' && e.ref === kid)).map((e) => ({ seit: e.zeit, art: e.partitionKey === 'nutzerpush' ? 'Push im Browser' : 'Android-App fragt nach' })),
      'Betatester': t ? lies(t) : 'keine Einwilligung', 'Gerät': g ? { gebunden_seit: g.zeit || '' } : null, 'Gerätewechsel': alle.filter((e) => e.partitionKey === 'geraetwechsel' && e.ref === kid).map((e) => e.zeit),
      'Sperre': sp ? { seit: sp.zeit, grund: sp.grund || '' } : 'keine', 'Notiz des Betreibers zum Konto': n ? n.text || '' : '', 'Kartenabfragen je Monat': alle.filter((e) => e.partitionKey === 'geozaehler' && e.ref === kid).map((e) => ({ monat: e.monat, zweck: e.zweck, suche: e.suche || 0, route: e.route || 0 })),
      'Zahlungsmittel (nur Prüfsummen, gegen Betrug)': alle.filter((e) => e.partitionKey === 'zm' && zmKonten(e).includes(kid)).length,
      'IP-Adressen': 'liegen 14 Tage getrennt von den Konten und lassen sich diesem Konto nicht zuordnen' }, empfaenger: ['Microsoft (Azure, Frankfurt; Karten: Irland)', 'LetterXpress (Briefe)', 'Stripe bzw. PayPal (Zahlungen)', 'Cloudflare (Auslieferung der Web-Fassung)'] };
  }
  // Konsole: Löschwunsch ohne App bestätigen (tun: 'ja') oder auf Wunsch der Person zurücknehmen ('nein'). Geht nur für Konten, die ihn per Code gestellt haben.
  async function betreiberLoeschwunsch(d, log) {
    const z = (await speicher().partition('loeschwunsch')).find((x) => x.status === 'pruefen' && /^[0-9a-f]{12}$/.test(String(d.kennung || '')) && x.rowKey.startsWith(d.kennung));
    if (!z) return { ok: false, message: 'Dieser Löschwunsch ist schon erledigt.' };
    if (d.tun === 'nein') { await speicher().loeschen('loeschwunsch', z.rowKey); await betreiberMelden('Löschwunsch von Konto ' + d.kennung + ' zurückgenommen', log); return { ok: true }; }
    if (d.tun !== 'ja') return { ok: false, message: 'Unbekannter Schritt.' };
    const r = await meinKontoLoeschen(z.rowKey, '', log); if (r.ok) await betreiberMelden('Löschwunsch von Konto ' + d.kennung + ' bestätigt', log); return r;
  }
  async function meinKontoLoeschen(kid, ps, log) {
    if (await kontoGesperrt(kid)) return { ok: false, message: 'Das Konto ist gesperrt. Bitte schreib uns, wir klären das und löschen danach.' };
    const g = saldo(await buchungen(kid)); await aboStoppen(kid, log);
    if (g > 0) {   // eingezahltes Geld erst zurueck (Bedingungen Nr. 9), dann loescht der taegliche Lauf
      const alt = await kontaktZeile('loeschwunsch', kid);   // Die Monatsfrist zählt ab dem ersten Wunsch
      await speicher().ersetzen({ partitionKey: 'loeschwunsch', rowKey: kid, art: 'loeschwunsch', betrag: g, zeit: (alt && alt.zeit) || heute(), seiten: 0, ref: '', status: 'offen', test: false });
      try { await pushAnAlle('DienstDoc: Löschwunsch', 'Konto ' + kid.slice(0, 12) + ': erst Guthaben erstatten, dann löscht der Server von allein.', log); } catch (_) {}
      return { ok: true, vorgemerkt: true, guthaben: g };
    }
    return { ok: true, geloescht: await kontoDatenLoeschen(kid, ps, log) };
  }
  // ---------- Konto löschen ohne App (Wunsch 26.12.2026): E-Mail -> Code -> Bestätigung in der Konsole. Nur von dienstdoc.de und der App-Adresse ----------
  // Verrät nie, ob es zu einer Adresse ein Konto gibt: gleiche Antwort, gleiche Wartezeit. Der Code geht nur an die eingetippte Adresse.
  const WEB_HERKUNFT = ['https://dienstdoc.de', 'https://www.dienstdoc.de'], LOESCH_MIN = 60, LOESCH_JE_TAG = 3, LOESCH_VERSUCHE = 5, LOESCH_PRUEF_TAGE = 7;
  async function loeschenWeb(request, context) {
    const log = logVon(context), herkunft = request.headers.get('origin') || '', web = WEB_HERKUNFT.includes(herkunft), cors = Object.assign(corsKopf(herkunft), web ? { 'Access-Control-Allow-Origin': herkunft } : {});
    if (!web && !herkunftListe().includes(herkunft)) return { status: 403, headers: cors, body: 'Nicht erlaubt' };
    if (request.method === 'OPTIONS') return { status: 204, headers: cors };
    const id = absender(request), t = jetzt(), min = gesperrt(id, t); if (min) return json(429, cors, { ok: false, message: 'Zu viele Fehlversuche. Bitte in ' + min + ' Minuten noch einmal versuchen.' });
    let d = null; try { d = JSON.parse(await request.text()); } catch (_) {} d = d && typeof d === 'object' ? d : {};
    const mail = einzeilig(d.mail, 120).toLowerCase(); if (!KONTAKT_MAIL.test(mail)) return json(200, cors, { ok: false, message: 'Bitte eine gültige E-Mail-Adresse eintragen.' });
    if (!speicherAn() || !notfallKey() || !mailBereit()) return json(200, cors, { ok: false, message: 'Das Löschen ohne App geht gerade nicht. Bitte schreib uns.' });
    try {
      const marke = await mailMarke(mail), meine = async () => (await speicher().partition('sicherkontakt')).filter((e) => e.mh && e.mh === marke).map((e) => e.rowKey);
      const alt = await kontaktZeile('loeschcode', marke); let a = {}; try { a = JSON.parse((alt && alt.inhalt) || '{}') || {}; } catch (_) {}
      if (d.schritt === 'code') {
        const s = 'l|' + id + '|' + heute().slice(0, 13), nr = (REG_IP.get(s) || 0) + 1; if (REG_IP.size > 5000) REG_IP.clear(); REG_IP.set(s, nr);
        if (nr > 4) return json(200, cors, { ok: false, message: 'Von diesem Anschluss kamen gerade viele Anfragen. Bitte in einer Stunde noch einmal versuchen.' });
        const rk = heute().slice(0, 13), zl = await kontaktZeile('mailzaehler', rk), bisher = +(zl && zl.betrag) || 0;
        if (bisher >= ganz(env.MAIL_JE_STUNDE, 8)) return json(200, cors, { ok: false, message: 'Gerade fragen viele einen Code an. Bitte in einer Stunde noch einmal versuchen.' });
        const arbeit = async () => {
          const n = a.tag === heuteTag() ? ganz(a.n, 0) : 0; if (!(await meine()).length || n >= LOESCH_JE_TAG || (a.am && jetzt() - a.am < 45000)) return;
          const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0'), salz = crypto.randomBytes(12).toString('hex');
          await speicher().ersetzen({ partitionKey: 'mailzaehler', rowKey: rk, art: 'mailzaehler', betrag: bisher + 1, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false });
          await speicher().ersetzen({ partitionKey: 'loeschcode', rowKey: marke, art: 'loeschcode', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'offen', test: false, inhalt: JSON.stringify({ h: sha(salz + '|' + code), salz, am: jetzt(), bis: jetzt() + LOESCH_MIN * 60000, v: 0, tag: heuteTag(), n: n + 1 }) });
          const r = await mailSenden({ an: [mail], betreff: 'DienstDoc: Code zum Löschen deines Kontos', text: 'Hallo,\n\nmit diesem Code löschst du dein DienstDoc-Konto: ' + code + '\n\nEr gilt ' + LOESCH_MIN + ' Minuten. Das Löschen lässt sich nicht rückgängig machen.\n\nDu hast das nicht angefordert? Dann ignoriere diese Mail. Ohne den Code passiert nichts, gib ihn niemandem weiter.\n' }, log);
          if (!r.ok) log('Konto löschen (Web): Code nicht verschickt');
        };
        await Promise.all([arbeit(), schlafen(2500)]);
        return json(200, cors, { ok: true, minuten: LOESCH_MIN });
      }
      if (d.schritt === 'bestaetigen') {
        const nein = async () => { await fehlversuch(id, t, log); return json(200, cors, { ok: false, message: 'Der Code stimmt nicht oder ist abgelaufen.' }); };
        if (!a.h || jetzt() > a.bis || a.v >= LOESCH_VERSUCHE) return nein();
        if (!gleich(sha(a.salz + '|' + String(d.code || '').replace(/\D/g, '')), a.h)) { a.v++; await speicher().aendern({ partitionKey: 'loeschcode', rowKey: marke, inhalt: JSON.stringify(a) }); return nein(); }
        await speicher().loeschen('loeschcode', marke); let da = 0, zu = 0; const bis = new Date(jetzt() + LOESCH_PRUEF_TAGE * 864e5).toISOString();
        // Wunsch 26.12.2026: Der Betreiber bestätigt in der Konsole. Tut er nichts, löscht der tägliche Lauf nach 7 Tagen von allein (Frist: ein Monat).
        for (const kid of await meine()) {
          if (await kontoGesperrt(kid)) { zu++; continue; } da++;
          if (await kontaktZeile('loeschwunsch', kid)) continue;
          await speicher().ersetzen({ partitionKey: 'loeschwunsch', rowKey: kid, art: 'loeschwunsch', betrag: saldo(await buchungen(kid)), zeit: heute(), seiten: 0, ref: 'web', status: 'pruefen', test: false });
          try { await pushAnAlle('DienstDoc: Konto löschen?', 'Kundennummer ' + kid.slice(0, 12) + ' möchte gelöscht werden. Bitte in der Konsole bestätigen.', log); } catch (_) {}
        }
        if (da) await mailSenden({ an: [mail], betreff: 'DienstDoc: dein Löschwunsch', text: 'Hallo,\n\nwir haben deinen Wunsch erhalten, dein DienstDoc-Konto zu löschen. Wir prüfen ihn kurz und löschen das Konto spätestens am ' + new Date(bis).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric' }) + '. Ist noch eingezahltes Guthaben da, zahlen wir es zuerst zurück.\n\nDoch nicht löschen? Schreib bis dahin an support@dienstdoc.de.\n\nFälle und Rechnungen liegen nur auf deinem Gerät und bleiben dort.\n' }, log);
        return json(200, cors, { ok: da > 0, vorgemerkt: da, bis, gesperrt: zu, message: da ? '' : zu ? 'Das Konto ist gesperrt. Bitte schreib uns, wir klären das und löschen danach.' : 'Zu dieser Adresse gibt es kein Konto mehr.' });
      }
      return json(400, cors, { ok: false, message: 'Unbekannter Schritt.' });
    } catch (x) { log('Konto löschen (Web): ' + ((x && x.message) || x)); return json(502, cors, { ok: false, message: 'Gerade nicht erreichbar. Bitte gleich noch einmal versuchen.' }); }
  }
  // Weg: Kontakt, Tester, Zahlungsfreigaben, Pro, Geraet, Statistik, Notizen. Bleibt: Buchungen (Steuerrecht) und der AVV-Nachweis, beide nur unter der Kennung.
  async function kontoDatenLoeschen(kid, ps, log) {
    let n = 0; const weg = async (p, r) => { await speicher().loeschen(p, r); n++; }, a = await autoLesen(kid), kc = await kontaktZeile('kontocode', kid); ps = ps || (kc && kc.ref) || '';
    const selbst = !!ps && (await codesTabelle()).some((x) => x.charge === REG_CHARGE && sha('code|' + x.code).slice(0, 8) === ps);   // selbst angelegtes Konto: auch der Zugang verschwindet
    try { if (a && a.pm) await stripeAnfrage('/v1/payment_methods/' + encodeURIComponent(a.pm) + '/detach', 'POST', {}); if (a && a.vault) await paypalAnfrage('/v3/vault/payment-tokens/' + encodeURIComponent(a.vault), 'DELETE'); } catch (_) {}
    for (const e of await speicher().alle()) {
      if (['sicherkontakt', 'kontaktcode', 'auto', 'pro', 'geraetbindung', 'notiz', 'loeschwunsch', 'kontocode', 'nachrichtstand'].includes(e.partitionKey) && e.rowKey === kid) await weg(e.partitionKey, e.rowKey);
      else if (['geraetwechsel', 'werbecode', 'nachricht', 'nachrichtruf'].includes(e.partitionKey) && e.ref === kid) await weg(e.partitionKey, e.rowKey);
      else if (e.partitionKey === 'geozaehler' && e.ref === kid) await weg(e.partitionKey, e.rowKey);
      else if (['aboverlauf', 'nutzerpush'].includes(e.partitionKey) && e.konto === kid) await weg(e.partitionKey, e.rowKey);
      else if (e.partitionKey === 'tester' && ps && e.rowKey === ps) await weg('tester', ps);
      else if (selbst && ['freicode', 'codekonto', 'codenotiz', 'installation'].includes(e.partitionKey) && e.rowKey === ps) await weg(e.partitionKey, ps);
      else if (e.partitionKey === kid && (e.art === 'kontakt' || e.art === 'produkt')) await weg(kid, e.rowKey);
      else if (e.partitionKey === 'briefstat') { const q = String(e.rowKey).split('-')[3] || ''; if (q.length >= 8 && kid.startsWith(q)) await weg('briefstat', e.rowKey); }
    }
    freiCache.t = 0; log('Konto ' + kid.slice(0, 12) + ' auf Wunsch gelöscht (' + n + ' Einträge)'); return n;
  }
  // taeglich: vorgemerkte Loeschungen, sobald das Guthaben erstattet ist
  async function loeschwuensche(log) { let n = 0; for (const e of await speicher().partition('loeschwunsch')) {
    if (e.status === 'pruefen') { if (jetzt() - Date.parse(e.zeit) >= LOESCH_PRUEF_TAGE * 864e5) { const r = await meinKontoLoeschen(e.rowKey, '', log); if (r.ok && !r.vorgemerkt) n++; } }   // niemand hat in der Konsole reagiert
    else if (saldo(await buchungen(e.rowKey)) <= 0) { await kontoDatenLoeschen(e.rowKey, '', log); n++; }
  } return n; }
  // Konsole: nur versiegelt. Wer den Statistik-Schluessel stiehlt, sieht Zahl und Kundennummer, aber keine Adresse.
  async function betreiberKontakte() {
    const avv = {}; (await speicher().partition('avv')).forEach((e) => { avv[e.rowKey] = { fassung: e.fassung, am: e.zeit }; });
    const liste = (await speicher().partition('sicherkontakt')).map((e) => ({ k: e.rowKey.slice(0, 12), am: e.zeit, ok: true, fp: e.fp || '', s: e.inhalt || '', avv: avv[e.rowKey] || null })), da = new Set(liste.map((x) => x.k));
    (await speicher().partition('kontaktcode')).forEach((e) => { const k = e.rowKey.slice(0, 12); if (da.has(k)) return; let i = {}; try { i = JSON.parse(e.inhalt || '{}') || {}; } catch (_) {} if (i.s) liste.push({ k, am: e.zeit, ok: false, fp: e.fp || '', s: i.s, avv: avv[e.rowKey] || null }); });
    return { ok: true, ablage: await ablageLesen(), schluessel: notfallKey(), fp: notfallFp(), mail: mailBereit(), absender: String(env.MAIL_ABSENDER || ''), probe: KONTAKT_MAIL.test(String(env.ALARM_EMAIL || '')), probeMail: await probeLesen(true), firma: { name: firma().name, anschrift: firma().anschrift }, stand: heute(), liste };
  }
  // Meldung an alle: Der Statistik-Schluessel allein reicht nicht (sonst koennte ein Dieb in unserem Namen Mails verschicken). Die Konsole
  // muss zuerst eine versiegelte Zufallszahl oeffnen, das geht nur mit dem privaten Notfallschluessel.
  const NOTFALL_GLEICHZEITIG = 49, NOTFALL_MAX = 1000;
  // Nachweis: Die Konsole hat die versiegelte Zufallszahl geoeffnet, besitzt also den privaten Notfallschluessel
  async function notfallNachweis(antwort) {
    const f = await kontaktZeile('notfallfrage', 'aktuell'); let q = {}; try { q = JSON.parse((f && f.inhalt) || '{}') || {}; } catch (_) {}
    return !!q.h && jetzt() <= q.bis && gleich(sha('frage|' + String(antwort || '')), q.h);
  }
  // Serverstand fuers Notfallpaket (25.12.2026): Guthaben, Abos, Zugaenge usw. gepackt und mit dem Notfallschluessel versiegelt. So ueberlebt er
  // auch den Verlust des ganzen Azure-Kontos; wer nur den Statistik-Schluessel hat, bekommt eine verschlossene Datei.
  const zeileRein = ({ etag, timestamp, ...e }) => e;
  // ---------- Serverstand zurueckspielen (25.12.2026) ----------
  // probe: true  -> Notfalluebung: schreibt alles in eine eigene Tabelle, liest es zurueck, vergleicht und loescht sie wieder; echte Daten unberuehrt
  // probe: false -> Wiederaufbau: nur auf einem leeren Server (noch keine Aufladung, kein Brief). Beides nur mit Nachweis des Notfallschluessels.
  // Ablauf: 'beginn' -> mehrere 'teil' -> 'ende' mit Zahl und Pruefsumme der Konsole.
  const RUECK_MIN = 20, RUECK_TEIL = 300, kidForm = /^[0-9a-f]{64}$/;
  const rueckSumme = (zeilen) => { const l = zeilen.map((e) => e.partitionKey + '|' + e.rowKey + '|' + (+e.betrag || 0)).sort(); return { n: l.length, h: sha(l.join('\n')), guthaben: zeilen.filter((e) => kidForm.test(e.partitionKey)).reduce((s, e) => s + (+e.betrag || 0), 0), konten: new Set(zeilen.filter((e) => kidForm.test(e.partitionKey)).map((e) => e.partitionKey)).size }; };
  async function rueckLeeren(sp) { for (const e of await sp.alle()) await sp.loeschen(e.partitionKey, e.rowKey); }
  async function ruecksicherung(d, log) {
    const probeSp = typeof deps.probeSpeicher === 'function' ? deps.probeSpeicher() : deps.probeSpeicher || null;
    if (d.schritt === 'beginn') {
      if (!notfallKey() || !await notfallNachweis(d.antwort)) return { ok: false, message: 'Der Nachweis mit dem Notfallschlüssel fehlt oder ist abgelaufen.' };
      const probe = d.probe !== false; if (probe && !probeSp) return { ok: false, message: 'Die Übungstabelle fehlt. Bitte den neuen Server-Code einspielen.' };
      if (!probe && (await speicher().alle()).some((e) => kidForm.test(e.partitionKey) && ['aufladung', 'brief'].includes(e.art))) return { ok: false, message: 'Auf diesem Server gibt es schon Buchungen. Zurückspielen geht nur auf einem leeren Server, sonst gingen sie verloren.', belegt: true };
      if (probe) await rueckLeeren(probeSp);
      const id = crypto.randomBytes(12).toString('hex');
      await speicher().ersetzen({ partitionKey: 'ruecklauf', rowKey: 'aktuell', art: 'ruecklauf', betrag: 0, zeit: heute(), seiten: 0, ref: probe ? 'probe' : 'echt', status: 'ok', test: false, inhalt: JSON.stringify({ id, bis: jetzt() + RUECK_MIN * 60000, am: jetzt() }) });
      return { ok: true, id, teil: RUECK_TEIL };
    }
    const z = (await speicher().partition('ruecklauf')).find((e) => e.rowKey === 'aktuell'); let l = {}; try { l = JSON.parse((z && z.inhalt) || '{}') || {}; } catch (_) {}
    if (!l.id || jetzt() > l.bis || !gleich(String(d.id || ''), l.id)) return { ok: false, message: 'Das Zurückspielen ist abgelaufen. Bitte neu beginnen.' };
    const probe = z.ref !== 'echt', ziel = probe ? probeSp : speicher();
    if (d.schritt === 'teil') {
      const zeilen = (Array.isArray(d.zeilen) ? d.zeilen : []).slice(0, RUECK_TEIL).filter((e) => e && typeof e === 'object' && typeof e.partitionKey === 'string' && typeof e.rowKey === 'string' && e.partitionKey && e.rowKey && e.partitionKey !== 'ruecklauf').map(zeileRein);
      for (let i = 0; i < zeilen.length; i += 20) await Promise.all(zeilen.slice(i, i + 20).map((e) => ziel.ersetzen(e)));
      return { ok: true, n: zeilen.length };
    }
    if (d.schritt === 'ende') {
      const soll = new Set((Array.isArray(d.kennzeichen) ? d.kennzeichen : []).map(String)), da = (await ziel.alle()).map(zeileRein), s = rueckSumme(probe ? da : da.filter((e) => soll.has(sha(e.partitionKey + '|' + e.rowKey).slice(0, 16))));
      const stimmt = s.n === +d.n && s.h === String(d.h || ''), dauer = Math.max(1, Math.round((jetzt() - l.am) / 1000));
      if (probe) await rueckLeeren(probeSp); else { freiCache.t = 0; betriebGeprueft = ''; }
      await speicher().loeschen('ruecklauf', 'aktuell');
      await betreiberMelden((probe ? 'Rücksicherung geübt: ' : 'Serverstand zurückgespielt: ') + s.n + ' Einträge, ' + s.konten + ' Konten' + (stimmt ? ', alles stimmt' : ', ABWEICHUNG'), log);
      return { ok: true, probe, stimmt, n: s.n, konten: s.konten, guthaben: s.guthaben, dauer };
    }
    return { ok: false, message: 'Unbekannter Schritt.' };
  }
  async function standBauen() {
    const zeilen = (await speicher().alle()).filter((e) => !['testarchiv', 'mailzaehler', 'notfallfrage', 'kontaktcode', 'vapid', 'umfragekonf', 'skriptlog', 'ghlauf', 'probemail', 'push', 'nutzerpush', 'nachrichtruf'].includes(e.partitionKey));
    const s = versiegeln(require('zlib').gzipSync(Buffer.from(JSON.stringify({ stand: heute(), zeilen: zeilen.map(zeileRein) }), 'utf8')).toString('base64'));
    return { stand: heute(), zeilen: zeilen.length, s };
  }
  async function serverstand(log) {
    if (!notfallKey()) return { ok: false, message: 'Kein Notfallschlüssel eingerichtet.' };
    const x = await standBauen(); await betreiberMelden('Serverstand fürs Notfallpaket verschlüsselt abgerufen', log); return Object.assign({ ok: true }, x);
  }
  // ---------- Naechtliche Kopie ausserhalb von Azure (Wunsch 25.12.2026) ----------
  // Derselbe versiegelte Serverstand geht jede Nacht an den Cloudflare-Worker „dienstdoc-ablage“ (Ordner ablage/). Der Server darf dort nur ablegen.
  // Er unterschreibt mit einem eigenen Schluessel (Partition 'vapid', Zeile 'ablage'); den ersten merkt sich die Ablage. Adresse in 'ablage'/'konf'.
  const ABLAGE_ADRESSE = /^https:\/\/dienstdoc-ablage\.[a-z0-9-]{1,63}\.workers\.dev$/;
  const ablageLesen = async () => { const z = (await speicher().partition('ablage')).find((e) => e.rowKey === 'konf'); try { return JSON.parse((z && z.inhalt) || '{}') || {}; } catch (_) { return {}; } };
  const ablageSchreiben = (k) => speicher().ersetzen({ partitionKey: 'ablage', rowKey: 'konf', art: 'ablage', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false, inhalt: JSON.stringify(k) });
  async function ablageSchluessel() {
    const alt = (await speicher().partition('vapid')).find((e) => e.rowKey === 'ablage'); if (alt && alt.ref) return JSON.parse(alt.ref);
    await speicher().anlegen({ partitionKey: 'vapid', rowKey: 'ablage', art: 'vapid', betrag: 0, zeit: heute(), seiten: 0, ref: JSON.stringify(crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' })), status: 'ok', test: false });
    return ablageSchluessel();
  }
  async function kopieSenden(url) {
    try {
      const x = await standBauen(), inhalt = JSON.stringify({ v: 1, stand: x.stand, zeilen: x.zeilen, s: x.s }), jwk = await ablageSchluessel(), zeit = String(jetzt()), summe = crypto.createHash('sha256').update(inhalt).digest('hex');
      const sig = crypto.sign('sha256', Buffer.from('dienstdoc-ablage|1|' + zeit + '|' + summe), { key: crypto.createPrivateKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
      const r = await holeFetch()(url + '/stand', { method: 'POST', body: inhalt, redirect: 'manual', headers: { 'Content-Type': 'application/json', 'X-Schluessel': b64u(Buffer.concat([Buffer.from([4]), b64uLesen(jwk.x), b64uLesen(jwk.y)])), 'X-Zeit': zeit, 'X-Summe': summe, 'X-Unterschrift': b64u(sig) } });
      const j = await r.json().catch(() => null); if (r.status !== 200 || !j || !j.ok) return { ok: false, grund: (j && j.message) || 'Antwort ' + r.status };
      return { ok: true, stand: x.stand, zeilen: x.zeilen, groesse: inhalt.length };
    } catch (e) { return { ok: false, grund: 'nicht erreichbar' }; }
  }
  // Zeitgeber 03:30 UTC. Fehler merken; Push, sobald seit zwei Tagen nichts mehr angekommen ist (danach taeglich)
  async function naechtlicheKopie(log) {
    const k = await ablageLesen(); if (!k.url || !notfallKey()) return false;
    const r = await kopieSenden(k.url); if (r.ok) Object.assign(k, { zuletzt: r.stand, zeilen: r.zeilen, fehler: '' }); else k.fehler = r.grund;
    await ablageSchreiben(k); log('Naechtliche Kopie: ' + (r.ok ? r.zeilen + ' Eintraege' : r.grund));
    if (!r.ok && (!k.zuletzt || jetzt() - Date.parse(k.zuletzt) > 44 * 36e5)) try { await pushAnAlle('DienstDoc: nächtliche Kopie fehlt', 'Seit zwei Tagen kam keine Kopie bei Cloudflare an (' + r.grund + ').', log); } catch (_) {}
    return r.ok;
  }
  async function ablage(d, log) {
    if (!notfallKey()) return { ok: false, message: 'Erst den Notfallschlüssel einrichten.' };
    const k = await ablageLesen();
    if (d.schritt === 'aus') { await speicher().loeschen('ablage', 'konf'); await betreiberMelden('Nächtliche Kopie ausgeschaltet', log); return { ok: true, ablage: {} }; }
    if (d.schritt === 'einrichten') { const url = String(d.url || '').trim().replace(/\/+$/, '').toLowerCase(); if (!ABLAGE_ADRESSE.test(url)) return { ok: false, message: 'Die Adresse sieht so aus: https://dienstdoc-ablage.….workers.dev' }; if (url !== k.url) { k.url = url; k.zuletzt = ''; } }
    if (!k.url) return { ok: false, message: 'Noch keine Adresse eingetragen.' };
    const r = await kopieSenden(k.url); if (!r.ok) { if (d.schritt !== 'einrichten') { k.fehler = r.grund; await ablageSchreiben(k); } return { ok: false, message: 'Die Kopie kam nicht an: ' + r.grund + (/\.$/.test(r.grund) ? '' : '.') }; }
    Object.assign(k, { zuletzt: r.stand, zeilen: r.zeilen, fehler: '' }); await ablageSchreiben(k); if (d.schritt === 'einrichten') await betreiberMelden('Nächtliche Kopie eingerichtet: ' + k.url.slice(8), log);
    return { ok: true, ablage: k };
  }
  // Wunsch 24.12.2026: Nach einem Wechsel gilt nur noch der neueste Notfallschluessel. Die Konsole oeffnet die Adressen mit dem alten,
  // versiegelt sie neu und schickt sie zurueck; der Server nimmt sie nur mit Nachweis des neuen Schluessels und nur fuer alte Zeilen.
  async function kontakteUmziehen(d, log) {
    if (!notfallKey() || !await notfallNachweis(d.antwort)) return { ok: false, message: 'Der Nachweis mit dem neuen Notfallschlüssel fehlt oder ist abgelaufen.' };
    const zeilen = (await speicher().partition('sicherkontakt')).concat(await speicher().partition('kontaktcode')); let n = 0;
    for (const x of (Array.isArray(d.liste) ? d.liste : []).slice(0, 5000)) {
      const s = String((x && x.s) || ''), z = zeilen.filter((e) => /^[0-9a-f]{12}$/.test(String(x && x.k)) && e.rowKey.startsWith(x.k));
      if (!z.length || s.length > 2000 || !/^n1\.[\w-]{43}\.[\w-]{16}\.[\w-]+$/.test(s)) continue;
      for (const e of z.filter((y) => y.fp !== notfallFp()).slice(0, 1)) {   // bestaetigte zuerst; offene Bestaetigungen behalten ihren Code
        let inhalt = s; if (e.partitionKey === 'kontaktcode') { let i = {}; try { i = JSON.parse(e.inhalt || '{}') || {}; } catch (_) {} inhalt = JSON.stringify(Object.assign(i, { s })); }
        await speicher().ersetzen({ partitionKey: e.partitionKey, rowKey: e.rowKey, art: e.partitionKey, betrag: 0, zeit: e.zeit, seiten: 0, ref: '', status: e.status || 'ok', test: false, fp: notfallFp(), inhalt }); n++;
      }
    }
    if (n) await betreiberMelden(n + ' Adressen auf den neuen Notfallschlüssel übertragen', log);
    return { ok: true, n };
  }
  // Probe-Mail mit Bestaetigung (Wunsch 25.12.2026): erst wenn der Betreiber die Ankunft bestaetigt, gilt der Versand als geprueft --
  // je Absender neu, damit nach einem Wechsel (eigene Domain) wieder geprueft wird. Gespeichert wird nur die Pruefsumme des Codes.
  async function probeLesen(kurz) {
    const e = (await speicher().partition('probemail')).find((x) => x.rowKey === 'letzte'); let i = null; try { i = JSON.parse((e && e.inhalt) || 'null'); } catch (_) {}
    if (!i || i.von !== String(env.MAIL_ABSENDER || '')) return null;
    return kurz ? { am: i.am, bestaetigt: i.ok || '' } : i;
  }
  const probeSchreiben = (i) => speicher().ersetzen({ partitionKey: 'probemail', rowKey: 'letzte', art: 'probemail', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false, inhalt: JSON.stringify(i) });
  const PROBE_ZEICHEN = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  async function betreiberNotfallMail(d, log) {
    if (d.schritt === 'probe-ok') {
      const i = await probeLesen(), code = String(d.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!i) return { ok: false, message: 'Es wartet keine Probe-Mail auf Bestätigung.' };
      if (!gleich(sha('probe|' + code), i.h)) return { ok: false, message: 'Der Code gehört nicht zur letzten Probe-Mail. Bitte die neueste Mail nehmen.' };
      if (!i.ok) { i.ok = heute(); await probeSchreiben(i); }
      return { ok: true, probeMail: { am: i.am, bestaetigt: i.ok } };
    }
    if (d.schritt === 'frage') {   // braucht keinen Mailversand: Auch der Schluessel fuer Nachrichten haengt an diesem Nachweis
      if (!notfallKey()) return { ok: false, message: 'Kein Notfallschlüssel eingerichtet.' };
      const z = b64u(crypto.randomBytes(32));
      await speicher().ersetzen({ partitionKey: 'notfallfrage', rowKey: 'aktuell', art: 'notfallfrage', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false, inhalt: JSON.stringify({ h: sha('frage|' + z), bis: jetzt() + 20 * 60000 }) });
      return { ok: true, frage: versiegeln(z) };
    }
    if (!mailBereit()) return { ok: false, message: 'Der Mailversand über Azure ist nicht eingerichtet. Bitte das Einrichtungsskript einmal laufen lassen.' };
    const betreiber = KONTAKT_MAIL.test(String(env.ALARM_EMAIL || '')) ? String(env.ALARM_EMAIL) : '';
    const betreff = einzeilig(d.betreff, 150), text = String(d.text || '').replace(/\r/g, '').slice(0, 20000);
    if (d.schritt === 'probe') {   // nur an die im Skript hinterlegte Adresse des Betreibers
      if (!betreiber) return { ok: false, message: 'Im Einrichtungsskript ist keine E-Mail-Adresse für Warnungen hinterlegt.' };
      const code = Array.from({ length: 8 }, () => PROBE_ZEICHEN[crypto.randomInt(PROBE_ZEICHEN.length)]).join('');
      let link = ''; try { const u = new URL(String(d.adresse || '')); if (herkunftListe().includes(u.origin)) link = u.origin + u.pathname + '#probe=' + code; } catch (_) {}
      const r = await mailSenden({ an: [betreiber], betreff: 'Probe: ' + (betreff || 'Notfall-Mail'), text: 'Das ist eine Probe. Es ist nichts passiert.\n\n' + text + '\n\n' + (link ? 'Ankunft bestätigen (öffnet die Konsole):\n' + link + '\n\nGeht der Link nicht, in der Konsole unter Notfall › Mailversand diesen Code eingeben: ' : 'Ankunft bestätigen: in der Konsole unter Notfall › Mailversand diesen Code eingeben: ') + code.slice(0, 4) + '-' + code.slice(4) }, log);
      if (!r.ok) return { ok: false, message: 'Nicht verschickt: ' + r.grund + '.' };
      await probeSchreiben({ h: sha('probe|' + code), am: heute(), von: String(env.MAIL_ABSENDER || ''), ok: '' });
      const e = await mailErgebnis(r.id, log);
      return e.stand === 'fehler' ? { ok: false, message: 'Azure konnte die Mail an ' + mailMaske(betreiber) + ' nicht verschicken: ' + e.grund } : { ok: true, an: mailMaske(betreiber), stand: e.stand };
    }
    if (!notfallKey()) return { ok: false, message: 'Kein Notfallschlüssel eingerichtet.' };
    if (d.schritt !== 'senden') return { ok: false, message: 'Unbekannter Schritt.' };
    if (!await notfallNachweis(d.antwort)) return { ok: false, message: 'Der Nachweis mit dem Notfallschlüssel fehlt oder ist abgelaufen.' };
    const an = [...new Set((Array.isArray(d.an) ? d.an : []).map((x) => einzeilig(x, 120).toLowerCase()).filter((x) => KONTAKT_MAIL.test(x)))].slice(0, NOTFALL_MAX);
    if (!an.length || betreff.length < 3 || text.length < 20) return { ok: false, message: 'Empfänger, Betreff oder Text fehlt.' };
    let gesendet = 0, rest = an, fehler = '', warten = 0;
    while (rest.length) {   // je Mail 49 Empfaenger in Blindkopie, damit niemand die anderen sieht
      const teil = rest.slice(0, NOTFALL_GLEICHZEITIG), r = await mailSenden({ an: [MAIL_HILFE], bcc: teil, betreff, text }, log);   // Kopie an support@, die private Adresse des Betreibers sieht niemand
      if (!r.ok) { fehler = r.grund; warten = r.warten || 0; break; }
      gesendet += teil.length; rest = rest.slice(NOTFALL_GLEICHZEITIG);
    }
    await betreiberMelden('Notfall-Mail an ' + gesendet + ' Empfänger' + (fehler ? ', ' + rest.length + ' offen' : ''), log);
    return { ok: !fehler, gesendet, rest, warten, message: fehler ? 'Verschickt an ' + gesendet + ', offen ' + rest.length + ': ' + fehler + '.' : '' };
  }

  // ---------- Umfrage aus dem Google-Sheet (Wunsch 22.12.2026) ----------
  // Das Apps Script der Umfrage schickt nach jeder Stimme die ganze Tabelle; der eigene Umfrage-Schluessel kann nur das.
  const UMFRAGE_MAX = 300;
  async function umfrageKonf() { return (await speicher().partition('umfragekonf')).find((x) => x.rowKey === 'schluessel') || null; }
  async function umfrage(request, context) {
    const log = logVon(context), id = absender(request), t = jetzt(), min = gesperrt(id, t);
    if (min) return json(429, {}, { ok: false, message: 'Zu viele Fehlversuche.' });
    if (!speicherAn()) return json(503, {}, { ok: false, message: 'Speicher fehlt.' });
    const text = await request.text(); if (text.length > 400000) return json(413, {}, { ok: false, message: 'Zu groß.' });
    let d = null; try { d = JSON.parse(text); } catch (_) {}
    const k = await umfrageKonf(), s = String((d && d.schluessel) || '');
    if (!k || !s || !gleich(sha('umfrage|' + s), String(k.text || ''))) { await fehlversuch(id, t, log); return json(403, {}, { ok: false, message: 'Umfrage-Schlüssel falsch.' }); }
    const kopf = (Array.isArray(d.kopf) ? d.kopf : []).slice(0, 15).map((x) => einzeilig(x, 60));
    if (kopf.length < 2 || !Array.isArray(d.zeilen)) return json(400, {}, { ok: false, message: 'Tabelle fehlt.' });
    const soll = new Map();
    d.zeilen.slice(-UMFRAGE_MAX).forEach((z, i) => { if (!Array.isArray(z)) return; const w = kopf.map((_, j) => einzeilig(z[j], 1000)); if (w.slice(1).some(Boolean)) soll.set(sha(w.join('|')).slice(0, 24), { w, i }); });
    const ist = await speicher().partition('umfrage'), da = new Set(ist.map((x) => x.rowKey)), neu = [];
    for (const [rk, x] of soll) if (!da.has(rk)) { await speicher().anlegen({ partitionKey: 'umfrage', rowKey: rk, art: 'umfrage', betrag: 0, zeit: heute(), seiten: x.i, ref: '', status: 'ok', test: false, inhalt: JSON.stringify(x.w) }); neu.push(x.w); }
    for (const x of ist) if (!soll.has(x.rowKey)) await speicher().loeschen('umfrage', x.rowKey);
    await speicher().aendern({ partitionKey: 'umfragekonf', rowKey: 'schluessel', kopf: JSON.stringify(kopf), stand: heute() });
    if (neu.length && k.stand) { const n = kopf.indexOf('Name'), wer = n >= 0 ? neu.map((w) => w[n]).filter(Boolean).join(', ').slice(0, 80) : '';
      try { await pushAnAlle('DienstDoc-Umfrage', (neu.length === 1 ? 'Neue Stimme' : neu.length + ' neue Stimmen') + (wer ? ' von ' + wer : '') + ' (insgesamt ' + soll.size + ').', log); } catch (_) {} }
    return json(200, {}, { ok: true, stimmen: soll.size, neu: neu.length });
  }
  async function betreiberUmfrage() {
    const k = await umfrageKonf(); let kopf = []; try { kopf = JSON.parse((k && k.kopf) || '[]'); } catch (_) {}
    const zeilen = (await speicher().partition('umfrage')).map((x) => { let w = []; try { w = JSON.parse(x.inhalt || '[]'); } catch (_) {} return w; }).sort((a, b) => String(b[0]).localeCompare(String(a[0])));
    return { ok: true, eingerichtet: !!k, stand: (k && k.stand) || '', kopf, zeilen };
  }
  async function betreiberUmfrageSchluessel(log) {
    const s = crypto.randomBytes(24).toString('base64url'), alt = await umfrageKonf();
    await speicher().ersetzen({ partitionKey: 'umfragekonf', rowKey: 'schluessel', art: 'umfragekonf', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false, text: sha('umfrage|' + s), kopf: (alt && alt.kopf) || '', stand: (alt && alt.stand) || '' });
    await betreiberMelden('Umfrage-Schlüssel ' + (alt ? 'erneuert' : 'angelegt'), log);
    return { ok: true, umfrageSchluessel: s };
  }

  // Wunsch 20.12.2026: Reiter „Codes“ in der Statistik -- alle Freischaltcodes je Gruppe, ob benutzt (Installation je
  // Code-Pseudonym), ob einem Konto zugeordnet, und eine Notiz des Betreibers (z. B. wem gegeben). Nur mit Statistik-Schluessel.
  async function betreiberCodes() {
    const inst = {}, ck = {}, nz = {}, tz = {};
    try { testerListe(await speicher().partition('tester')).forEach((x) => { tz[x.ps] = { name: x.name, mail: x.mail }; }); } catch (_) {}
    try { (await speicher().partition('installation')).forEach((x) => { let i = {}; try { i = JSON.parse(x.inhalt || '{}') || {}; } catch (_) {} inst[x.rowKey] = Object.assign({ tage: +x.betrag || 0 }, i); }); } catch (_) {}
    try { (await speicher().partition('codekonto')).forEach((x) => { ck[x.rowKey] = true; }); } catch (_) {}
    try { (await speicher().partition('codenotiz')).forEach((x) => { nz[x.rowKey] = String(x.text || ''); }); } catch (_) {}
    const zeile = (c) => { const ps = sha('code|' + c).slice(0, 8), i = inst[ps] || null;
      return { code: c, ps, tester: tz[ps] || null, notiz: nz[ps] || '', erst: i ? String(i.erst || '') : '', zuletzt: i ? String(i.zuletzt || '') : '', tage: i ? i.tage : 0, app: i ? String(i.app || '') : '', version: i ? String(i.version || '') : '', konto: !!ck[ps] }; };
    const tab = await codesTabelle(), neuSet = new Set(tab.map((x) => x.code));
    const a = [...new Set(codesAlpha().concat(tab.filter((x) => x.gruppe === 'alpha').map((x) => x.code)))];
    const l = [...new Set(codesLaunch().concat(tab.filter((x) => x.gruppe === 'launch').map((x) => x.code)))].filter((c) => !a.includes(c));
    const ent = await codesEntzogen();
    const z2 = (c) => { const z = zeile(c); return Object.assign(z, { inApp: neuSet.has(c), entzogen: ent.has(z.ps) }); };
    const kk = await chargeKarte(), aktionen = (await aktionCodesAlle()).map((c) => ({ code: c.code, name: c.name || '', briefe: c.briefe, proMonate: c.proMonate || 0, max: c.max || 0, einl: c.einl || 0, bis: c.bis || '', tabelle: !!c.tabelle }));
    const chargen = Object.values(kk.chargen).map((ch) => Object.assign({}, ch, { codes: (kk.codesJe[ch.id] || []).map(z2) }));
    return { ok: true, heute: codesHeute(tab), grenze: CODES_JE_TAG, registrierung: { offen: (await globaleSchalter()).registrierungZu !== true, bereit: !!notfallKey() && mailBereit(), heute: tab.filter((x) => x.charge === REG_CHARGE && x.zeit.slice(0, 10) === heuteTag()).length, grenze: ganz(env.KONTEN_JE_TAG, 60) }, chargen, aktionen, gruppen: [{ k: 'alpha', name: 'Alpha', codes: a.map(z2) }, { k: 'launch', name: 'Launch', codes: l.map(z2) }] };
  }
  const CODES_JE_TAG = 50;
  const codesHeute = (tab) => { const h = new Date(jetzt()).toISOString().slice(0, 10); return tab.filter((x) => x.charge !== REG_CHARGE && x.zeit.slice(0, 10) === h).length; };
  async function betreiberCodesNeu(d, log) {
    const anzahl = Math.floor(Number(d.anzahl)), gruppe = d.gruppe === 'alpha' ? 'alpha' : 'launch';
    const chargeId = 'c' + new Date(jetzt()).toISOString().replace(/[^0-9]/g, '').slice(0, 14) + crypto.randomBytes(2).toString('hex');
    if (!(anzahl >= 1 && anzahl <= CODES_JE_TAG)) return { ok: false, message: 'Bitte 1 bis ' + CODES_JE_TAG + ' Codes.' };
    freiCache.t = 0;
    const tab = await codesTabelle(), heute = codesHeute(tab);
    if (heute + anzahl > CODES_JE_TAG) return { ok: false, message: 'Höchstens ' + CODES_JE_TAG + ' neue Codes pro Tag (heute schon ' + heute + ').' };
    const vorhanden = new Set(await codesAlle()), zeichen = 'abcdefghjkmnpqrstuvwxyz23456789', neu = [];
    const teil = () => Array.from({ length: 4 }, () => zeichen[crypto.randomInt(zeichen.length)]).join('');
    const vor = (gruppe === 'alpha' ? 'a' : 'l') + new Date(jetzt()).toISOString().slice(2, 4);
    while (neu.length < anzahl) { const c = vor + '-' + teil() + '-' + teil(); if (!vorhanden.has(c)) { vorhanden.add(c); neu.push(c); } }
    const zeit = new Date(jetzt()).toISOString();
    await chargeSpeichern(chargeId, Object.assign({}, d.charge || {}, { gruppe, name: (d.charge && d.charge.name) || ((gruppe === 'alpha' ? 'Alpha ' : 'Launch ') + new Date(jetzt()).toLocaleDateString('de-DE')) }));
    for (const c of neu) await speicher().anlegen({ partitionKey: 'freicode', rowKey: sha('code|' + c).slice(0, 8), art: 'freicode', betrag: 0, code: c, gruppe, charge: chargeId, zeit, seiten: 0, ref: '', status: 'ok', test: false });
    chargeCache.t = 0;
    freiCache.t = 0;
    await betreiberMelden(anzahl + ' neue Freischaltcodes (' + (gruppe === 'alpha' ? 'Alpha' : 'Launch') + ') erzeugt', log);
    return { ok: true, codes: neu, gruppe, charge: chargeId };
  }
  async function chargeSpeichern(id, felder) {
    const n = chargeNormal(id, felder);
    await speicher().loeschen('charge', id);
    await speicher().anlegen({ partitionKey: 'charge', rowKey: id, art: 'charge', betrag: 0, zeit: n.zeit || new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false,
      inhalt: JSON.stringify({ name: n.name, gruppe: n.gruppe, freibriefe: n.freibriefe, bis: n.bis, proMonate: n.proMonate, app: n.app }) });
    chargeCache.t = 0; return n;
  }
  async function betreiberChargeAendern(d, log) {
    const id = String(d.id || ''), k = await chargeKarte();
    if (!k.chargen[id]) return { ok: false, message: 'Unbekannte Charge.' };
    const n = await chargeSpeichern(id, Object.assign({}, k.chargen[id], d.felder || {}, { gruppe: k.chargen[id].gruppe }));
    await betreiberMelden('Charge „' + n.name + '“ geändert', log);
    return { ok: true, charge: n };
  }
  async function betreiberAktionNeu(d, log) {
    const zeichen = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let code = String(d.code || '').trim().toUpperCase();
    if (!code) code = Array.from({ length: 8 }, () => zeichen[crypto.randomInt(zeichen.length)]).join('');
    if (!/^[A-Z0-9-]{3,30}$/.test(code)) return { ok: false, message: 'Code: 3–30 Zeichen, nur Buchstaben, Ziffern und Bindestrich.' };
    if ((await aktionCodesAlle()).some((c) => c.code === code)) return { ok: false, message: 'Diesen Aktionscode gibt es schon.' };
    const briefe = Math.max(0, Math.min(50, ganz(d.briefe, 0))), proMonate = Math.max(0, Math.min(24, ganz(d.proMonate, 0)));
    if (!briefe && !proMonate) return { ok: false, message: 'Bitte Freibriefe und/oder Pro-Monate angeben.' };
    const bis = /^\d{4}-\d{2}-\d{2}$/.test(String(d.bis || '')) ? String(d.bis) : '';
    await speicher().anlegen({ partitionKey: 'aktion', rowKey: code, art: 'aktion', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false, einl: 0,
      inhalt: JSON.stringify({ name: String(d.name || '').slice(0, 40), briefe, proMonate, max: Math.max(0, Math.min(100000, ganz(d.max, 0))), bis }) });
    aktionCache.t = 0;
    await betreiberMelden('Aktionscode ' + code + ' angelegt', log);
    return { ok: true, code };
  }
  async function betreiberAktionLoeschen(d, log) {
    const code = String(d.code || '').trim().toUpperCase();
    if (!(await aktionCodesTabelle()).some((c) => c.code === code)) return { ok: false, message: 'Unbekannter Aktionscode (Codes aus den Azure-Einstellungen lassen sich hier nicht löschen).' };
    await speicher().loeschen('aktion', code); aktionCache.t = 0;
    await betreiberMelden('Aktionscode ' + code + ' gelöscht', log);
    return { ok: true };
  }
  async function betreiberCodeEntziehen(d, log) {
    const ps = String(d.ps || ''), auf = !!d.aufheben;
    if (!/^[0-9a-f]{8}$/.test(ps) || !(await codesAlle()).some((c) => sha('code|' + c).slice(0, 8) === ps)) return { ok: false, message: 'Unbekannter Code.' };
    await speicher().loeschen('codeentzug', ps);
    if (!auf) await speicher().anlegen({ partitionKey: 'codeentzug', rowKey: ps, art: 'codeentzug', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false });
    entzogenCache.t = 0;
    if (!auf) await speicher().loeschen('tester', ps);   // Ende der Teilnahme: Zuordnung zum Namen loeschen
    if (!auf) try { await abosGesperrterStoppen(log); } catch (_) {}
    await betreiberMelden('Freischaltcode ' + ps + (auf ? ' wieder freigegeben' : ' entzogen'), log);
    return { ok: true, ps, entzogen: !auf };
  }
  // Wunsch 20.12.2026: das Einrichtungsskript legt sein (bereinigtes) Log hier ab -- Statistik > Wartung
  // 25.12.2026: dazu der Verlauf -- die letzten Skriptlaeufe und die Laeufe per Knopf (GitHub) in einer Liste; Text je Lauf erst auf Abruf (id)
  const LAEUFE_SKRIPT = 10, LAEUFE_KNOPF = 10;
  async function betreiberSkriptlog(d) {
    let l = []; try { l = await speicher().partition('skriptlog'); } catch (_) {}
    const e = l.find((x) => x.rowKey === 'letzter') || null, eins = (x) => ({ zeit: String(x.zeit || ''), rc: Number(x.rc) || 0, stand: String(x.stand || ''), text: String(x.text || '') });
    const id = String((d && d.id) || '');
    if (/^g\d{1,20}$/.test(id)) return env.GITHUB_TOKEN ? ghLog(REPO_ALPHA, 'weiterleitung.yml', id.slice(1)) : { ok: false, message: 'Kein GitHub-Token hinterlegt.' };
    if (id) { const x = l.find((y) => 's' + y.rowKey === id); return x ? { ok: true, log: eins(x) } : { ok: false, message: 'Dieses Protokoll gibt es nicht mehr.' }; }
    // „letzter“ steht zusaetzlich mit seiner Zeit in der Liste (neueres Skript); aeltere Skripte legen nur „letzter“ ab
    const fest = l.filter((x) => x.rowKey !== 'letzter'), alle = e && !fest.some((x) => x.zeit === e.zeit) ? fest.concat([e]) : fest;
    const skript = alle.sort((a, b) => String(b.zeit).localeCompare(String(a.zeit))).slice(0, LAEUFE_SKRIPT).map((x) => ({ id: 's' + x.rowKey, art: 'skript', zeit: String(x.zeit || ''), stand: String(x.stand || ''), status: 'completed', gut: !(Number(x.rc) || 0), rc: Number(x.rc) || 0 }));
    const g = env.GITHUB_TOKEN ? await ghLaeufe(REPO_ALPHA, 'weiterleitung.yml', LAEUFE_KNOPF) : { laeufe: [] };
    const knopf = g.laeufe.map((x) => ({ id: 'g' + x.id, art: 'knopf', zeit: x.zeit, ende: x.ende, stand: (/\b[0-9a-f]{12}\b/.exec(x.titel) || [''])[0], status: x.status, gut: x.ergebnis === 'success', url: x.url }));
    return { ok: true, log: e ? eins(e) : null, verlauf: skript.concat(knopf).sort((a, b) => Date.parse(b.zeit) - Date.parse(a.zeit)), hinweis: g.fehler || '' };
  }
  // ---------- Ablaeufe bei GitHub auf Knopfdruck (Wunsch 20.12.2026) ----------
  // Die Weiterleitung kann sich nicht selbst aendern; sie startet nur den Ablauf bei GitHub. Dort wird geprueft und
  // eingespielt, was bereits auf main liegt. Ein gestohlener Statistik-Schluessel kann also keinen fremden Code einspielen.
  // GitHub-Token braucht dafuer zusaetzlich „Actions: Read and write“ (kein Recht auf Code oder Merge).
  const REPO_ALPHA = 'seblussi/rechnung-mobil', REPO_LAUNCH = 'seblussi/rechnung-app', GH_JE_TAG = 12;
  const BIB_KNOPF = { 'maplibre-gl': 'MapLibre GL JS', 'pdfjs-dist': 'pdf.js', 'pdf-lib': 'pdf-lib', jszip: 'JSZip', 'qrcode-generator': 'QR Code Generator', 'hash-wasm': 'hash-wasm (Argon2)' };
  async function ghRuf(methode, pfad, inhalt, alsText) {
    const st = new AbortController(), t = setTimeout(() => st.abort(), 12000);
    try {
      const r = await holeFetch()('https://api.github.com' + pfad, { method: methode, signal: st.signal, body: inhalt ? JSON.stringify(inhalt) : undefined,
        headers: Object.assign({ Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'dienstdoc-weiterleitung', 'X-GitHub-Api-Version': '2022-11-28' }, inhalt ? { 'Content-Type': 'application/json' } : {}) });
      if (alsText) return { ok: r.ok, status: r.status, j: null, text: r.ok ? (await r.text()).slice(0, 2000000) : '' };   // Protokoll: GitHub leitet auf eine kurzlebige Adresse um (ohne Token)
      let j = null; try { j = await r.json(); } catch (_) {}
      return { ok: r.ok, status: r.status, j };
    } catch (e) { return { ok: false, status: 0, j: null }; }
    finally { clearTimeout(t); }
  }
  const ghFehler = (r, repo) => (r.status === 0 ? 'GitHub ist nicht erreichbar.' : r.status === 401 ? 'GitHub-Token ungültig oder abgelaufen.' :
    r.status === 403 || r.status === 404 ? 'Dem GitHub-Token fehlt das Recht „Actions: Read and write“ für ' + repo.split('/')[1] + ' (GitHub › Settings › Developer settings › Fine-grained tokens › Token › Edit).' :
      r.status === 422 ? 'GitHub nimmt den Start nicht an: ' + String((r.j && r.j.message) || '').slice(0, 160) : 'GitHub meldet Fehler ' + r.status + '.');
  async function ghLaeufe(repo, ablauf, n) {
    const r = await ghRuf('GET', '/repos/' + repo + '/actions/workflows/' + ablauf + '/runs?per_page=' + (n || 1) + '&event=workflow_dispatch');
    if (!r.ok) return { fehler: ghFehler(r, repo), laeufe: [] };
    return { laeufe: ((r.j && r.j.workflow_runs) || []).slice(0, n || 1).map((x) => ({ titel: String(x.display_title || '').slice(0, 120), status: String(x.status || ''), ergebnis: String(x.conclusion || ''), id: Number(x.id) || 0, zeit: x.created_at || '', ende: x.status === 'completed' ? x.updated_at || '' : '', url: String(x.html_url || '').slice(0, 200) })) };
  }
  // Wunsch 23.12.2026: Protokoll des letzten Einspielens fuer die Konsole (ansehen, exportieren, kopieren) -- nur Ergebniszeilen, ohne
  // Befehlstexte; Azure-Kennungen blendet schon der Ablauf aus, uebrige werden hier zusaetzlich ersetzt.
  const GH_RAUSCHEN = /^\d\d:\d\d:\d\d (hint:|git version|Temporarily overriding HOME|Adding repository directory|Removing (SSH|HTTP|includeIf|credentials)|includeif\.|\/(home\/runner|github)\/\S*git-credentials|Deleting the contents|Initialized empty Git|Switched to|branch '|From https|\s*\* \[new|[0-9a-f]{40}$|Post job cleanup|Cleaning up orphan|(Download|Getting) action|Prepare |Complete job name|Syncing repository|Working directory)/;
  function ghLogKuerzen(t) {
    // Vorspann des GitHub-Rechners (Betriebssystem, Versionen) weglassen
    const ab = String(t || '').indexOf('Prepare all required actions'); if (ab > 0) t = String(t).slice(String(t).lastIndexOf('\n', ab) + 1);
    return String(t || '').replace(/^\uFEFF/, '').split(/\r?\n/).map((z) => z.replace(/^\uFEFF?\d{4}-\d\d-\d\dT(\d\d:\d\d:\d\d)\.\d+Z /, '$1 '))
      .filter((z) => z.trim() && !/^\d\d:\d\d:\d\d (\x1b\[36;1m|##\[(group|endgroup)\]|\[command\]|shell: |env:$|with:$|  )/.test(z) && !/^\d\d:\d\d:\d\d\s*$/.test(z) && !GH_RAUSCHEN.test(z))
      .map((z) => z.replace(/\x1b\[[0-9;]*m/g, '').replace(/##\[(\w+)\]/g, (_, w) => w.toUpperCase() + ': ').replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, '***').slice(0, 400)).join('\n');
  }
  async function ghLog(repo, ablauf, id) {
    const l = await ghRuf('GET', '/repos/' + repo + '/actions/' + (id ? 'runs/' + id : 'workflows/' + ablauf + '/runs?per_page=1&event=workflow_dispatch'));
    if (!l.ok) return { ok: false, message: l.status === 404 && id ? 'Dieses Protokoll gibt es bei GitHub nicht mehr.' : ghFehler(l, repo) };
    const x = id ? l.j : ((l.j && l.j.workflow_runs) || [])[0]; if (!x) return { ok: true, log: null };
    if (id && !String(x.path || '').endsWith('/' + ablauf)) return { ok: false, message: 'Das ist kein Lauf des Server-Codes.' };
    const kopf = String(x.display_title || '') + ' · ' + (x.status === 'completed' ? (x.conclusion === 'success' ? 'erfolgreich' : 'Ergebnis: ' + x.conclusion) : 'läuft noch') + '\nGestartet: ' + String(x.created_at || '') + ' (Uhrzeiten in UTC)';
    const js = await ghRuf('GET', '/repos/' + repo + '/actions/runs/' + Number(x.id) + '/jobs?per_page=20'); if (!js.ok) return { ok: false, message: ghFehler(js, repo) };
    let text = kopf;
    for (const jb of ((js.j && js.j.jobs) || []).slice(0, 6)) {
      text += '\n\n=== ' + String(jb.name || '') + ': ' + String(jb.conclusion || jb.status || '') + ' ===\n' + ((jb.steps || []).map((y) => (y.conclusion === 'success' ? '✓ ' : y.conclusion === 'skipped' ? '– ' : y.conclusion ? '✗ ' : '… ') + String(y.name || '')).join('\n'));
      const t = await ghRuf('GET', '/repos/' + repo + '/actions/jobs/' + Number(jb.id) + '/logs', null, true);
      text += '\n\n' + (t.ok ? ghLogKuerzen(t.text) : '(Protokoll noch nicht verfügbar)');
    }
    return { ok: true, log: { zeit: x.updated_at || x.created_at || '', status: String(x.status || ''), ergebnis: String(x.conclusion || ''), text: text.slice(0, 60000) } };
  }
  // hoechstens GH_JE_TAG Starts am Tag (alle Ablaeufe zusammen)
  async function ghDarf() {
    const tag = new Date(jetzt()).toISOString().slice(0, 10);
    const heute = (await speicher().partition('ghlauf')).filter((e) => String(e.rowKey).startsWith(tag));
    if (heute.length >= GH_JE_TAG) return false;
    await speicher().anlegen({ partitionKey: 'ghlauf', rowKey: tag + '-' + crypto.randomBytes(6).toString('hex'), art: 'ghlauf', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false });
    return true;
  }
  async function betreiberEinspielen(d, log) {
    if (d.log) return env.GITHUB_TOKEN ? ghLog(REPO_ALPHA, 'weiterleitung.yml') : { ok: false, message: 'Kein GitHub-Token hinterlegt.' };
    const w = { client: env.EINSPIELEN_CLIENT, tenant: env.EINSPIELEN_TENANT, abo: env.EINSPIELEN_ABO, gruppe: env.EINSPIELEN_GRUPPE, app: env.WEBSITE_SITE_NAME };
    const fehlt = []; if (!env.GITHUB_TOKEN) fehlt.push('token'); if (!Object.values(w).every(Boolean)) fehlt.push('skript');
    if (!d.los) {
      const l = env.GITHUB_TOKEN ? await ghLaeufe(REPO_ALPHA, 'weiterleitung.yml', 1) : { laeufe: [] };
      return { ok: true, code: CODE_STAND, fehlt, skriptStand: ganz(env.EINRICHTUNG_STAND, 0), lauf: l.laeufe[0] || null, fehler: l.fehler || '' };
    }
    if (fehlt.length) return { ok: false, message: fehlt.includes('token') ? 'Kein GitHub-Token hinterlegt.' : 'Einmal das Azure-Skript ausführen – es richtet den Zugang für das Einspielen ein.' };
    const stand = String(d.stand || ''); if (!/^[0-9a-f]{12}$/.test(stand)) return { ok: false, message: 'Code-Stand fehlt.' };
    if (stand === CODE_STAND) return { ok: false, message: 'Dieser Stand läuft schon.' };
    if (!(await ghDarf())) return { ok: false, message: 'Heute wurden schon ' + GH_JE_TAG + ' Abläufe gestartet – morgen wieder.' };
    const r = await ghRuf('POST', '/repos/' + REPO_ALPHA + '/actions/workflows/weiterleitung.yml/dispatches', { ref: 'main', inputs: Object.assign({ stand }, w) });
    if (!r.ok) return { ok: false, message: ghFehler(r, REPO_ALPHA) };
    await betreiberMelden('Einspielen des Server-Codes gestartet (Code-Stand ' + stand + ')', log);
    return { ok: true, gestartet: true };
  }
  async function betreiberBibliothek(d, log) {
    const repos = [['Launch', REPO_LAUNCH], ['Alpha', REPO_ALPHA]];
    if (!env.GITHUB_TOKEN) return d.los ? { ok: false, message: 'Kein GitHub-Token hinterlegt.' } : { ok: true, bereit: false, laeufe: [], knopf: Object.keys(BIB_KNOPF) };
    if (!d.los) {
      const l = []; for (const [wo, repo] of repos) { const x = await ghLaeufe(repo, 'bibliothek.yml', 4); x.laeufe.forEach((y) => l.push(Object.assign({ wo, zweige: 'https://github.com/' + repo + '/branches/all?query=update' }, y))); if (x.fehler) l.push({ wo, fehler: x.fehler }); }
      return { ok: true, bereit: true, knopf: Object.keys(BIB_KNOPF), laeufe: l };
    }
    const paket = String(d.paket || ''); if (!Object.prototype.hasOwnProperty.call(BIB_KNOPF, paket)) return { ok: false, message: 'Dieses Paket lässt sich nicht per Knopf aktualisieren.' };
    if (!(await ghDarf())) return { ok: false, message: 'Heute wurden schon ' + GH_JE_TAG + ' Abläufe gestartet – morgen wieder.' };
    const erg = [];
    for (const [wo, repo] of repos) { const r = await ghRuf('POST', '/repos/' + repo + '/actions/workflows/bibliothek.yml/dispatches', { ref: 'main', inputs: { paket, version: 'auto' } }); erg.push({ wo, ok: r.ok, fehler: r.ok ? '' : ghFehler(r, repo) }); }
    if (erg.some((x) => x.ok)) await betreiberMelden('Bibliotheks-Update vorbereitet: ' + BIB_KNOPF[paket], log);
    return { ok: erg.some((x) => x.ok), ergebnis: erg, message: erg.filter((x) => !x.ok).map((x) => x.wo + ': ' + x.fehler).join(' ') };
  }
  // ---------- Monatliche Sicherheitskontrolle (Wunsch 20.12.2026) ----------
  // Checkliste in der Konsole (Wartung): jeder Punkt einzeln mit Datum; erst wenn alle erledigt sind, beginnt der naechste
  // Zeitraum. Abgeschlossene Runden bleiben als Nachweis gespeichert (organisatorische Massnahme, recht/TOM.md).
  const KONTROLLE_TAGE = 30, KONTROLLE_ROT = 45;
  const KONTROLLE = [
    { id: 'github-sitzungen', titel: 'GitHub: Sitzungen', text: 'Unbekannte Geräte abmelden („Revoke“).', url: 'https://github.com/settings/sessions' },
    { id: 'github-schluessel', titel: 'GitHub: Sicherheitsschlüssel', text: 'Alle drei Schlüssel eingetragen, kein fremder dabei. Vor dem Kauf der Schlüssel: Zwei-Faktor-App prüfen.', url: 'https://github.com/settings/security' },
    { id: 'microsoft', titel: 'Microsoft/Azure: Anmeldungen', text: 'Letzte Anmeldungen ansehen, Unbekanntes melden, Geräte abmelden.', url: 'https://mysignins.microsoft.com' },
    { id: 'cloudflare', titel: 'Cloudflare: Sitzungen', text: 'Mein Profil › Sitzungen: Unbekanntes beenden.', url: 'https://dash.cloudflare.com/profile' },
    { id: 'google', titel: 'Google: Geräte', text: 'Geräte mit Kontozugriff prüfen, alte abmelden.', url: 'https://myaccount.google.com/device-activity' },
    { id: 'zahlung', titel: 'Stripe und PayPal: Sitzungen', text: 'Bei Stripe unter Profil, bei PayPal unter Sicherheit angemeldete Geräte prüfen.', url: 'https://dashboard.stripe.com/settings/user' },
    { id: 'notfall', titel: 'Notfall üben', text: 'Reiter Notfall: Probe-Mail schicken, Notfallpaket neu sichern, Links der Meldestellen antippen.', url: '' },
    { id: 'ruecksicherung', titel: 'Rücksicherung üben', text: 'Notfallpaket probeweise zurückspielen. Läuft in einer eigenen Tabelle, echte Daten bleiben unberührt.', url: '' },
    { id: 'ausgelagert', titel: 'Ausgelagerter Schlüssel', text: 'Seit der letzten Kontrolle ein neues Konto angelegt? Dann dort auch den ausgelagerten Schlüssel eintragen.', url: '' }
  ];
  // Vierteljährlicher Punkt (Wunsch 27.12.2026): Wegepauschalen auf den KV-Seiten nachsehen, fällig ab 1. Februar, Mai, August und
  // November. Eigener Rhythmus: zählt nicht für die monatliche Runde, sein Datum (_kv) übersteht deren Abschluss.
  const KV_PUNKT = { id: 'kv-quellen', titel: 'Wegepauschalen der KVen', text: 'Vierteljährlich (Februar, Mai, August, November): Seiten in der Karte „Wegepauschalen je KV“ öffnen und den Stand vergleichen.', url: '' };
  const KV_START = '2026-12-27T00:00:00.000Z';   // erster vollständiger Abgleich
  function kvStand(k) {
    const j = new Date(jetzt()), termine = [];
    for (const jahr of [j.getUTCFullYear() - 1, j.getUTCFullYear(), j.getUTCFullYear() + 1]) for (const m of [1, 4, 7, 10]) termine.push(new Date(Date.UTC(jahr, m, 1)).toISOString());
    const nun = j.toISOString(), seit = termine.filter((t) => t <= nun).pop(), letzte = k.punkte._kv || KV_START, faellig = letzte < seit;
    return { faellig, letzte, seit, naechste: termine.find((t) => t > nun), zeigen: faellig || (!!k.punkte._kv && jetzt() - Date.parse(k.punkte._kv) < KONTROLLE_TAGE * 864e5) };
  }
  async function kontrolleLesen() {
    const e = (await speicher().partition('kontrolle')).find((x) => x.rowKey === 'aktuell') || null;
    let punkte = {}; try { punkte = JSON.parse((e && e.inhalt) || '{}') || {}; } catch (_) {}
    return { da: !!e, letzte: (e && e.letzte) || '', erinnert: (e && e.erinnert) || '', punkte };
  }
  async function kontrolleSchreiben(k) {
    const f = { partitionKey: 'kontrolle', rowKey: 'aktuell', letzte: k.letzte || '', erinnert: k.erinnert || '', inhalt: JSON.stringify(k.punkte || {}) };
    if (k.da) await speicher().aendern(f);
    else await speicher().anlegen(Object.assign({ art: 'kontrolle', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false }, f));
  }
  function kontrolleStand(k) {
    const tage = k.letzte ? Math.floor((jetzt() - Date.parse(k.letzte)) / 864e5) : null;
    const offen = KONTROLLE.filter((p) => !k.punkte[p.id]).length;
    return { letzte: k.letzte, tage, faellig: tage === null || tage >= KONTROLLE_TAGE, stufe: tage === null ? 'gelb' : tage >= KONTROLLE_ROT ? 'rot' : tage >= KONTROLLE_TAGE ? 'gelb' : 'ok',
      naechste: k.letzte ? new Date(Date.parse(k.letzte) + KONTROLLE_TAGE * 864e5).toISOString() : '', offen, gesamt: KONTROLLE.length, begonnen: offen < KONTROLLE.length };
  }
  async function betreiberKontrolle(d, log) {
    const k = await kontrolleLesen();
    if (d.punkt !== undefined) {
      const id = String(d.punkt || '');
      if (id !== KV_PUNKT.id && !KONTROLLE.some((p) => p.id === id)) return { ok: false, message: 'Unbekannter Punkt.' };
      if (id === KV_PUNKT.id) {
        if (d.an) { if (kvStand(k).faellig) { k.punkte._kvVor = k.punkte._kv || ''; k.punkte._kv = new Date(jetzt()).toISOString(); } }
        else if (k.punkte._kv) { if (k.punkte._kvVor) k.punkte._kv = k.punkte._kvVor; else delete k.punkte._kv; delete k.punkte._kvVor; }
      } else if (d.an) k.punkte[id] = new Date(jetzt()).toISOString(); else delete k.punkte[id];
      if (id !== KV_PUNKT.id && KONTROLLE.every((p) => k.punkte[p.id])) {
        const zeit = new Date(jetzt()).toISOString();
        await speicher().anlegen({ partitionKey: 'kontrolle', rowKey: 'v-' + zeit.replace(/[^0-9]/g, ''), art: 'kontrolle', betrag: 0, zeit, inhalt: JSON.stringify(k.punkte), seiten: 0, ref: '', status: 'ok', test: false });
        k.letzte = zeit; k.punkte = Object.fromEntries(Object.entries(k.punkte).filter(([n]) => n[0] === '_')); k.erinnert = '';
        await kontrolleSchreiben(k);
        await betreiberMelden('Monatliche Sicherheitskontrolle abgeschlossen', log);
      } else await kontrolleSchreiben(k);
    }
    const verlauf = (await speicher().partition('kontrolle')).filter((e) => /^v-/.test(e.rowKey)).map((e) => e.zeit).sort().reverse().slice(0, 24);
    return Object.assign({ ok: true, punkte: KONTROLLE.map((p) => Object.assign({}, p, { erledigt: k.punkte[p.id] || '' })), verlauf, quartal: Object.assign({}, KV_PUNKT, kvStand(k)) }, kontrolleStand(k));
  }
  // Wunsch 01.01.2027: Die Offline-Karte wird bei GitHub gebaut. Im Dezember 2026 scheiterte der Bau, niemand merkte es. Deshalb prueft der
  // Server sie taeglich von aussen: erreichbar, vollstaendig, lesbar, nicht zu alt. Push bei neuem Problem, danach woechentlich, und einmal
  // zur Entwarnung. Nicht erreichbar: erst am zweiten Tag melden (kurze Stoerung). Keine Nutzerdaten.
  const KARTEN = [{ id: 'bw', name: 'Offline-Karte Baden-Württemberg', url: 'https://seblussi.github.io/karten-bw/bw/' }], KARTE_MAX_TAGE = 40;
  async function karteAnsehen(k) {
    const hole = (pfad, bereich) => holeFetch()(k.url + pfad, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(20000), headers: bereich ? { Range: 'bytes=' + bereich } : {} });
    let v;
    try { const r = await hole('verzeichnis.json?' + jetzt()); if (r.status !== 200) return { art: 'weg', problem: 'nicht erreichbar (Antwort ' + r.status + ')' }; v = await r.json(); } catch (_) { return { art: 'weg', problem: 'nicht erreichbar' }; }
    const t = (v && Array.isArray(v.teile) && v.teile) || [], g = +(v && v.teilGroesse), n = +(v && v.groesse), stand = String((v && v.stand) || ''), rest = n - (t.length - 1) * g;
    if (!t.length || !(rest > 0 && rest <= g) || !/^\d{4}-\d\d-\d\d$/.test(stand) || !t.every((x) => /^[\w-]+(\/[\w-]+)?\.\d{3}$/.test(x))) return { art: 'kaputt', problem: 'Verzeichnis der Karte ist fehlerhaft' };
    try {
      const a = await hole(t[0], '0-6'), b = await hole(t[t.length - 1], '0-0');
      if (a.status !== 206 || b.status !== 206) return { art: 'weg', stand, problem: 'Kartenserver liefert keine Teilabrufe' };
      if (Buffer.from(await a.arrayBuffer()).toString('latin1') !== 'PMTiles') return { art: 'kaputt', stand, problem: 'Kartendatei ist nicht lesbar' };
      if (!String(b.headers.get('content-range') || '').endsWith('/' + rest)) return { art: 'kaputt', stand, problem: 'Kartendatei ist unvollständig' };
    } catch (_) { return { art: 'weg', stand, problem: 'nicht erreichbar' }; }
    const tage = Math.floor((jetzt() - Date.parse(stand + 'T00:00:00Z')) / 864e5);
    return { art: tage > KARTE_MAX_TAGE ? 'alt' : '', stand, problem: tage > KARTE_MAX_TAGE ? 'seit ' + tage + ' Tagen nicht erneuert, der monatliche Bau bei GitHub ist ausgefallen' : '' };
  }
  // Verbrauch der Karten (Konsole, 01.01.2027), analog zu Azure Maps: je Monat, Bereich und Quelle; ohne Nutzer, weil Kartenabrufe keine Kennung tragen
  function kartenAuswerten(zeilen) {
    const mon = {}, tage = {};
    for (const z of zeilen) { let w = {}; try { w = JSON.parse(z.inhalt || '{}') || {}; } catch (_) {} const tag = String(z.rowKey).slice(0, 10), m = mon[tag.slice(0, 7)] = mon[tag.slice(0, 7)] || { monat: tag.slice(0, 7), n: 0, bytes: 0, ms: 0, was: {}, von: {} }, t = tage[tag] = tage[tag] || { tag, n: 0, bytes: 0 };
      for (const [k, [n, b, ms]] of Object.entries(w)) { const [was, von] = k.split('|'), q = m.was[was] = m.was[was] || { n: 0, bytes: 0 }; q.n += n; q.bytes += b; m.von[von] = (m.von[von] || 0) + n; m.n += n; m.bytes += b; m.ms += ms || 0; t.n += n; t.bytes += b; } }
    return { monate: Object.values(mon).sort((a, b) => b.monat.localeCompare(a.monat)).slice(0, 13), tage: Object.values(tage).sort((a, b) => b.tag.localeCompare(a.tag)).slice(0, 14) };
  }
  // grob in Euro: Datenverkehr ueber 100 GB, Aufrufe ueber 250.000, Rechenzeit ueber 100.000 GB-s (2-GB-Instanz, jeder Abruf einzeln gerechnet = Obergrenze)
  const kartenKosten = (m) => Math.max(0, m.bytes / 1073741824 - 100) * 0.0816 + Math.max(0, m.n - 250000) / 1e6 * 0.37 + Math.max(0, m.ms / 1000 * 2 - 100000) * 0.000024;
  const KARTEN_WARNUNG = 10;
  async function kartenKostenWarnen(log) {   // nachts: einmal je Monat Push, wenn die Karten mehr als 10 Euro kosten duerften; alte Zaehler (ueber 400 Tage) loeschen
    if (!speicherAn()) return false; const z = await speicher().partition('kartenverbrauch'), grenze = new Date(jetzt() - 400 * 864e5).toISOString().slice(0, 10), monat = new Date(jetzt()).toISOString().slice(0, 7);
    for (const e of z) if (String(e.rowKey) < grenze) await speicher().loeschen('kartenverbrauch', e.rowKey);
    const m = kartenAuswerten(z).monate.find((x) => x.monat === monat); if (!m || kartenKosten(m) < KARTEN_WARNUNG) return false;
    if (!await speicher().anlegen({ partitionKey: 'kartenwarnung', rowKey: monat, art: 'kartenwarnung', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false })) return false;
    await pushAnAlle('DienstDoc: Kartenkosten', 'Diesen Monat geschätzt schon ' + kartenKosten(m).toFixed(2).replace('.', ',') + ' € für Karten (' + (m.bytes / 1073741824).toFixed(0) + ' GB). Einzelheiten: Konsole › Finanzen.', log || (() => {})); return true;
  }
  let aedStandHolen = async () => null, karteStandHolen = async () => null;   // werden unten gesetzt (karte.js)
  const DE_KARTE = { id: 'de', name: 'Deutschlandkarte' };
  async function deAnsehen() {
    let s; try { s = await karteStandHolen(); } catch (_) { return { art: 'weg', problem: 'Speicher nicht lesbar' }; } if (!s) return null;
    if (s.tage < 0) return { art: 'weg', stand: '', problem: 'noch nicht im Speicher des Servers' };
    return s.tage > 25 ? { art: 'alt', stand: s.stand, problem: 'seit ' + s.tage + ' Tagen nicht erneuert, der Bau bei GitHub oder das Abholen ist ausgefallen' } : { art: '', stand: s.stand, problem: '' };
  }
  const AED_KARTE = { id: 'aed', name: 'AED-Bestand Deutschland' };
  async function aedAnsehen() {
    let s; try { s = await aedStandHolen(); } catch (_) { return { art: 'weg', problem: 'Speicher nicht lesbar' }; } if (!s) return null;
    const stand = s.aeltester ? new Date(s.aeltester).toISOString().slice(0, 10) : '', tage = Math.floor((jetzt() - s.aeltester) / 864e5);
    if (s.da < s.soll) return { art: 'weg', stand, problem: 'noch nicht vollständig (' + s.da + ' von ' + s.soll + ' Feldern)' };
    return tage > 21 ? { art: 'alt', stand, problem: 'seit ' + tage + ' Tagen nicht erneuert, Overpass antwortet dem Server nicht' } : { art: '', stand, problem: '' };
  }
  const karteLesen = (e) => { try { return JSON.parse((e && e.inhalt) || '{}') || {}; } catch (_) { return {}; } };
  async function karteWaechter(log) {
    if (!speicherAn()) return false;
    const alt = await speicher().partition('karte'), zeit = new Date(jetzt()).toISOString();
    const de = await deAnsehen();
    for (const k of [DE_KARTE].concat(KARTEN, AED_KARTE)) {
      if (k.id === 'bw' && de && de.stand) { if (alt.some((e) => e.rowKey === 'bw')) await speicher().loeschen('karte', 'bw'); continue; }   // abgeloest durch die Deutschlandkarte
      const x = karteLesen(alt.find((e) => e.rowKey === k.id)), b = k.id === 'aed' ? await aedAnsehen() : k.id === 'de' ? de : await karteAnsehen(k); if (!b) continue;
      const neu = { geprueft: zeit, stand: b.stand || x.stand || '', art: b.art, problem: b.problem, seit: '', gemeldet: '', gemeldetArt: '' };
      if (b.art) {
        neu.seit = x.art ? x.seit || zeit : zeit; neu.gemeldet = x.gemeldet || ''; neu.gemeldetArt = x.gemeldetArt || '';
        const warten = b.art === 'weg' && jetzt() - Date.parse(neu.seit) < 20 * 36e5, faellig = !neu.gemeldet || neu.gemeldetArt !== b.art || jetzt() - Date.parse(neu.gemeldet) > 6.9 * 864e5;
        if (!warten && faellig) { neu.gemeldet = zeit; neu.gemeldetArt = b.art; await pushAnAlle('DienstDoc: ' + k.name, b.problem.charAt(0).toUpperCase() + b.problem.slice(1) + '. ' + (k.id === 'aed' ? 'Der AED-Knopf fragt so lange direkt bei Overpass.' : k.id === 'de' ? 'Die normale Karte läuft über OpenFreeMap weiter, betroffen sind nur der Ersatz bei einem Ausfall und die Offline-Karte.' : b.art === 'alt' ? 'Die alte Karte funktioniert weiter.' : 'Neue Downloads klappen gerade nicht.'), log); }
      } else if (x.gemeldet) await pushAnAlle('DienstDoc: ' + k.name, 'Wieder in Ordnung, Stand ' + b.stand.split('-').reverse().join('.') + '.', log);
      await speicher().ersetzen({ partitionKey: 'karte', rowKey: k.id, art: 'karte', betrag: 0, zeit, seiten: 0, ref: '', status: 'ok', test: false, inhalt: JSON.stringify(neu) });
      log('Karte ' + k.id + ': ' + (b.problem || 'in Ordnung, Stand ' + b.stand));
    }
    return true;
  }
  // taeglich: am Tag der Faelligkeit einmal an die Betreiber-Geraete melden
  async function kontrolleErinnern(log) {
    if (!speicherAn()) return false;
    const k = await kontrolleLesen(), kv = kvStand(k); let kvNeu = false;
    if (kv.faellig && k.punkte._kvErinnert !== kv.seit) {   // je Vierteljahr einmal
      k.punkte._kvErinnert = kv.seit; await kontrolleSchreiben(k); k.da = true; kvNeu = true;
      await pushAnAlle('DienstDoc: Wegepauschalen prüfen', 'Neues Vierteljahr: Stand auf den KV-Seiten vergleichen. Links: Statistik › Wartung.', log || (() => {}));
    }
    if (!k.da || !k.letzte) return kvNeu;   // Monatskontrolle erst nach der ersten Runde
    const st = kontrolleStand(k); if (!st.faellig) return kvNeu;
    const stufe = st.stufe; if (k.erinnert === stufe) return kvNeu;   // je Stufe (30 und 45 Tage) einmal
    k.erinnert = stufe; await kontrolleSchreiben(k);
    await pushAnAlle('DienstDoc: Sicherheitskontrolle fällig', 'Die letzte ist ' + st.tage + ' Tage her. Checkliste: Statistik › Wartung.', log || (() => {}));
    return true;
  }
  async function betreiberMelden(grund, log) {
    try {
      const zeit = new Date(jetzt()).toISOString();
      await speicher().anlegen({ partitionKey: 'alarm', rowKey: zeit.replace(/[^0-9]/g, '') + '-' + crypto.randomBytes(3).toString('hex'), art: 'alarm', betrag: 0, zeit, seiten: 0, ref: 'betreiber', grund: ('Betreiber: ' + grund).slice(0, 200), gesperrt: false, status: 'ok', test: false });
      log('BETREIBER ' + grund);
      await pushAnAlle('DienstDoc: Betreiber-Aktion', grund + ' – warst du das nicht, Statistik-Schlüssel per Skript erneuern.', log);
    } catch (_) {}
  }
  async function betreiberCodeNotiz(d) {
    const ps = String(d.ps || '');
    if (!/^[0-9a-f]{8}$/.test(ps) || !(await codesAlle()).some((c) => sha('code|' + c).slice(0, 8) === ps)) return { ok: false, message: 'Unbekannter Code.' };
    const text = String(d.text || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 200).trim();
    await speicher().loeschen('codenotiz', ps);
    if (text) await speicher().anlegen({ partitionKey: 'codenotiz', rowKey: ps, art: 'codenotiz', betrag: 0, text, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false });
    return { ok: true, ps, text };
  }
  async function betreiberNotiz(d) {
    const t = await kontoZurKennung(d.kennung);
    if (t.fehler) return { ok: false, message: t.fehler };
    const text = String(d.text || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, 500).trim();
    await speicher().loeschen('notiz', t.kid);
    if (text) await speicher().anlegen({ partitionKey: 'notiz', rowKey: t.kid, art: 'notiz', betrag: 0, text, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false });
    return { ok: true, kennung: t.kid.slice(0, 12), text };
  }
  // Wunsch 06.12.2026: Guthaben eines Kontos zum Testen setzen -- nur im Testmodus (Stripe-Testschlüssel), als Testbuchung
  // Im echten Betrieb bewusst gesperrt (Entscheidung 24.12.2026): sonst koennte ein gestohlener Statistik-Schluessel Guthaben schenken
  async function betreiberGuthaben(d) {
    if (!nurTest()) return { ok: false, message: 'Guthaben ändern geht nur im Testmodus (alle Zahlarten mit Testschlüsseln).' };
    const t = await kontoZurKennung(d.kennung);
    if (t.fehler) return { ok: false, message: t.fehler };
    const ziel = Math.round(Number(d.guthaben));
    if (!isFinite(ziel) || Math.abs(ziel) > 100000) return { ok: false, message: 'Bitte einen Betrag zwischen −1000 € und 1000 € angeben.' };
    const jetzt_ = saldo(await buchungen(t.kid)), diff = ziel - jetzt_;
    if (diff) await speicher().anlegen({ partitionKey: t.kid, rowKey: 'korr-' + jetzt() + '-' + Math.random().toString(36).slice(2, 8), art: 'korrektur', betrag: diff, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: true });
    return { ok: true, kennung: t.kid.slice(0, 12), guthaben: ziel, geaendert: diff };
  }
  async function betreiberSperren(d) {
    const t = await kontoZurKennung(d.kennung);
    if (t.fehler) return { ok: false, message: t.fehler };
    const kid = t.kid, aufheben = !!d.aufheben;
    if (!aufheben && betreiberKonto(kid)) return { ok: false, message: 'Das ist dein eigenes Konto (Betreiber) – es lässt sich nicht sperren.' };
    if (aufheben) await speicher().loeschen('sperre', kid); else { await kontoSperren(kid, 'Betreiber'); try { await aboStoppen(kid); } catch (_) {} }   // 21.12.2026: gesperrte Konten zahlen kein Abo weiter
    let n = 0;
    for (const z of await speicher().partition('zm')) {
      if (!zmKonten(z).includes(kid)) continue;
      if (aufheben ? z.sperre === 'voll' : z.sperre !== 'voll') { await zmSperren(z.rowKey, aufheben ? '' : 'voll'); n++; }
    }
    return { ok: true, kennung: kid.slice(0, 12), gesperrt: !aufheben, zahlungsmittel: n };
  }

  // Wunsch 03.12.2026: Kosten bei LetterXpress je Brief -- aus der Antwort (Preisfeld in EUR), sonst aus den
  // Einstellungen EINKAUF_BRIEF_CENT / EINKAUF_SEITE_CENT (Brief inkl. 1 Seite / je weitere Seite)
  function lxpPreisCent(j) {
    const d = j && (j.data || j);
    if (!d || typeof d !== 'object') return 0;
    for (const k of ['price', 'costs', 'cost', 'amount', 'preis']) {
      const v = d[k] != null && typeof d[k] === 'object' ? (d[k].total != null ? d[k].total : d[k].gross) : d[k];
      const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v;
      if (typeof n === 'number' && isFinite(n) && n > 0 && n < 100) return Math.round(n * 100);
    }
    return 0;
  }
  function einkaufGeschaetzt(seiten) {
    const b = ganz(env.EINKAUF_BRIEF_CENT, 0), sz = ganz(env.EINKAUF_SEITE_CENT, 0);
    return b ? b + Math.max(0, (+seiten || 1) - 1) * sz : 0;
  }

  // ---------- anonyme Statistik fuer den Betreiber ----------
  async function statistikBerechnen(log) {
    await geoZFlush(true, log);
    const alle = await speicher().alle();
    const monate = {}, konten = {};
    let vorgemerkt = 0;
    const nutzungRoh = [], durch = [], briefstat = [], install = [], geoZeilen = [];
    for (const e of alle) {
      if (e.partitionKey === 'nutzung') { nutzungRoh.push(e); continue; }
      if (e.partitionKey === 'durchleitung') { durch.push(e); continue; }
      if (e.partitionKey === 'briefstat') { briefstat.push(e); continue; }
      if (e.partitionKey === 'installation') { install.push(e); continue; }
      if (e.partitionKey === 'geozaehler') { geoZeilen.push(e); continue; }
      if (!/^[0-9a-f]{64}$/.test(e.partitionKey)) continue;
      const b = +e.betrag || 0, pk = e.partitionKey;
      // Pseudonym: gekuerzter Konto-Hash -- ohne den Schluessel des Nutzers keinem Menschen zuzuordnen
      const k = konten[pk] = konten[pk] || { pseudonym: pk.slice(0, 12), betreiber: betreiberKonto(pk), guthaben: 0, eingezahlt: 0, aufladungen: 0, briefe: 0, seiten: 0, briefumsatz: 0, stornos: 0, testbriefe: 0, seit: e.zeit, zuletzt: e.zeit, briefeJeMonat: {} };
      if (e.art === 'produkt') { k.produkt = e.ref || ''; continue; }
      if (e.art === 'kontakt') {
        if (e.rowKey === 'k-erst') k.ersterKontakt = e.zeit;
        else { k.zuletztAktiv = e.zeit; k.version = e.version || ''; k.geraet = e.geraet || ''; k.widerspruch = e.widerspruch || ''; try { k.aktiveTage = JSON.parse(e.tage || '{}'); } catch (_) { k.aktiveTage = {}; } }
        if (String(e.zeit) < String(k.seit)) k.seit = e.zeit; continue;
      }
      k.guthaben += b;
      if (!k.ersteAufladung && e.art === 'aufladung' && !e.test) k.ersteAufladung = e.zeit; else if (e.art === 'aufladung' && !e.test && String(e.zeit) < String(k.ersteAufladung)) k.ersteAufladung = e.zeit;
      if (String(e.zeit) < String(k.seit)) k.seit = e.zeit;
      if (String(e.zeit) > String(k.zuletzt)) k.zuletzt = e.zeit;
      if (e.status === 'vorgemerkt') vorgemerkt++;
      const mo = String(e.zeit || '').slice(0, 7) || '?';
      if (e.test) { if (e.art === 'brief') k.testbriefe++; continue; }
      const m = monate[mo] = monate[mo] || { monat: mo, aufladungen: 0, eingezahlt: 0, briefe: 0, seiten: 0, briefumsatz: 0, stornos: 0, konten: new Set() };
      m.konten.add(pk);
      if (e.art === 'aufladung') { m.aufladungen++; m.eingezahlt += b; k.aufladungen++; k.eingezahlt += b; }
      else if (e.art === 'brief') { m.briefe++; m.seiten += +e.seiten || 0; m.briefumsatz += -b; k.briefe++; k.seiten += +e.seiten || 0; k.briefumsatz += -b; k.briefeJeMonat[mo] = (k.briefeJeMonat[mo] || 0) + 1; }
      else if (e.art === 'storno') { m.stornos++; m.briefumsatz -= b; k.stornos++; k.briefumsatz -= b; k.briefeJeMonat[mo] = (k.briefeJeMonat[mo] || 0) - 1; }
      else if (e.art === 'rueckbuchung') { m.rueckbuchungen = (m.rueckbuchungen || 0) + 1; m.zurueckgebucht = (m.zurueckgebucht || 0) - b; k.rueckbuchungen = (k.rueckbuchungen || 0) + 1; k.zurueckgebucht = (k.zurueckgebucht || 0) - b; }
      else if (e.art === 'rueckbuchung-aufgehoben') { m.zurueckgebucht = (m.zurueckgebucht || 0) - b; k.zurueckgebucht = (k.zurueckgebucht || 0) - b; }
      else if (e.art === 'erstattung') { m.erstattet = (m.erstattet || 0) - b; k.erstattet = (k.erstattet || 0) - b; }
    }
    for (const e of alle) if (e.partitionKey === 'sperre' && konten[e.rowKey]) { konten[e.rowKey].gesperrt = true; konten[e.rowKey].erstattungAb = sperreFrist(e); }
    // Wunsch 07.12.2026: Pro-Stand je Konto (Vorgabe des Betreibers, Test)
    for (const e of alle) if (e.partitionKey === 'pro' && konten[e.rowKey]) {
      const k = konten[e.rowKey], bis = e.testStart ? Date.parse(e.testStart) + PRO_TEST_TAGE() * 864e5 : 0;
      k.proVorgabe = e.vorgabe || ''; k.proTestStart = e.testStart || ''; k.proStufe = k.proVorgabe || (aboAktiv(e) ? 'pro' : bis && jetzt() < bis ? 'test' : 'basis');
      k.aboTakt = e.aboSub ? e.aboTakt || '' : ''; k.aboStatus = e.aboSub ? (e.aboKuendigt && aboAktiv(e) ? 'gekündigt' : e.aboStatus || '') : ''; k.aboBis = e.aboSub ? e.aboBis || '' : '';
    }
    // Wunsch 03.12.2026: Umsatz, verbraucht, offen, Kosten bei LetterXpress, Gewinn (ohne Testbuchungen)
    const echt = alle.filter((e) => /^[0-9a-f]{64}$/.test(e.partitionKey) && !e.test && e.status !== 'vorgemerkt');
    const storniert = new Set(echt.filter((e) => e.art === 'storno').map((e) => e.partitionKey + '|' + e.ref));
    const summe = (f) => echt.filter(f).reduce((x, e) => x + (+e.betrag || 0), 0);
    const eingezahlt = summe((e) => e.art === 'aufladung');
    const zurueck = -summe((e) => e.art === 'rueckbuchung' || e.art === 'rueckbuchung-aufgehoben' || e.art === 'erstattung');
    const verbraucht = -summe((e) => e.art === 'brief' || e.art === 'storno');
    const briefeOk = echt.filter((e) => e.art === 'brief' && !storniert.has(e.partitionKey + '|' + e.ref));
    let einkauf = 0, geschaetzt = 0, unbekannt = 0;
    for (const b of briefeOk) { if (+b.einkauf > 0) einkauf += +b.einkauf; else { const g = einkaufGeschaetzt(b.seiten); if (g) { einkauf += g; geschaetzt++; } else unbekannt++; } }
    const finanzen = { eingezahlt, zurueckgebucht: zurueck, umsatz: eingezahlt - zurueck, verbraucht, offen: eingezahlt - zurueck - verbraucht,
      briefe: briefeOk.length, einkauf, einkaufGeschaetzt: geschaetzt, einkaufUnbekannt: unbekannt, gewinn: unbekannt ? null : verbraucht - einkauf };
    // Netto (Wunsch 03.12.2026): Gewinn ohne Umsatzsteuer mit UST_SATZ; Kleinunternehmer: netto = brutto (keine USt, kein Vorsteuerabzug)
    { const fi = firma(), satz = fi.kleinunternehmer ? 0 : fi.ustSatz;
      finanzen.ustSatz = satz; finanzen.kleinunternehmer = fi.kleinunternehmer;
      finanzen.gewinnNetto = finanzen.gewinn == null ? null : Math.round(finanzen.gewinn * 100 / (100 + satz));
      finanzen.ustAusVerbraucht = Math.round(verbraucht - verbraucht * 100 / (100 + satz)); }
    for (const e of alle) if (e.partitionKey === 'notiz' && konten[e.rowKey]) konten[e.rowKey].notiz = e.text || '';
    let lxpGuthaben = null;
    try {
      if (deps.lxpGuthaben) lxpGuthaben = await deps.lxpGuthaben({ auth: lxpAuth(false) });
    } catch (_) { log('Statistik: LetterXpress-Guthaben nicht abrufbar'); }
    const liste_ = Object.values(konten).sort((a, b) => String(b.zuletzt).localeCompare(String(a.zuletzt)));
    return {
      geo: geoAuswerten(geoZeilen),   // Azure-Maps-Abfragen (Wunsch 19.12.2026)
      stand: new Date(jetzt()).toISOString(),
      testmodus: nurTest(), briefeNurTest: briefeNurTest(),
      konten: liste_.length,
      guthabenSumme: liste_.reduce((x, k) => x + k.guthaben, 0),   // offenes Guthaben aller Nutzer (Verbindlichkeit)
      finanzen,
      vorgemerkt, lxpGuthaben,
      monate: Object.values(monate).sort((a, b) => b.monat.localeCompare(a.monat)).map((m) => ({ ...m, konten: m.konten.size })),
      kontenDetail: liste_, kontrolle: kontrolleStand(await kontrolleLesen()),
      karten: [DE_KARTE].concat(KARTEN, AED_KARTE).filter((k) => k.id !== 'bw' || !karteLesen(alle.find((e) => e.partitionKey === 'karte' && e.rowKey === 'de')).stand).map((k) => Object.assign({ id: k.id, name: k.name, aed: k.id === 'aed' }, karteLesen(alle.find((e) => e.partitionKey === 'karte' && e.rowKey === k.id)))),
      kartenVerbrauch: Object.assign(kartenAuswerten(alle.filter((e) => e.partitionKey === 'kartenverbrauch')), { speicher: await karteStandHolen().catch(() => null) }),
      // Wunsch 08.12.2026: Abos (aktiv je Laufzeit, gekuendigt, beendet) und Verlauf der letzten Ereignisse
      abos: (()=>{ const o = { monat: 0, quartal: 0, jahr: 0, gekuendigt: 0, beendet: 0 };
        alle.filter((e) => e.partitionKey === 'pro' && e.aboSub).forEach((e) => { if (aboAktiv(e)) { o[e.aboTakt] = (o[e.aboTakt] || 0) + 1; if (e.aboKuendigt) o.gekuendigt++; } else o.beendet++; });
        o.verlauf = alle.filter((e) => e.partitionKey === 'aboverlauf').sort((x, y) => String(y.zeit).localeCompare(String(x.zeit))).slice(0, 100)
          .map((e) => ({ zeit: e.zeit, kennung: String(e.konto || '').slice(0, 12), was: e.was, takt: e.takt || '', bis: e.bis || '', test: !!e.test }));
        return o; })(),
      // Wunsch 16.12.2026: Geraetewechsel je Konto; auffaellig = mehr als einer in 30 Tagen
      geraetwechsel: (()=>{ const w = alle.filter((e) => e.partitionKey === 'geraetwechsel'), grenze = jetzt() - 30 * 864e5, je = {};
        w.forEach((e) => { const k = String(e.ref || ''); (je[k] = je[k] || []).push(String(e.zeit || '')); });
        const konten = Object.entries(je).map(([k, z]) => { z.sort(); return { kennung: k.slice(0, 12), anzahl: z.length, anzahl30: z.filter((t) => Date.parse(t) >= grenze).length, zuletzt: z[z.length - 1] }; })
          .sort((a, b) => b.anzahl30 - a.anzahl30 || b.zuletzt.localeCompare(a.zuletzt));
        return { gesamt: w.length, letzte30: w.filter((e) => Date.parse(e.zeit) >= grenze).length, konten: konten.slice(0, 100), auffaellig: konten.filter((k) => k.anzahl30 > 1) }; })(),
      durchleitung: durchleitungAuswerten(durch),
      briefe: briefstatAuswerten(briefstat),
      installationen: install.map((e) => { let x = {}; try { x = JSON.parse(e.inhalt || '{}'); } catch (_) {} return { code: e.rowKey, erst: x.erst || e.zeit, zuletzt: x.zuletzt || e.zeit, tage: +e.betrag || 1, app: x.app || '', version: x.version || '' }; })
        .sort((a, b) => String(b.erst).localeCompare(String(a.erst))),
      nutzung: nutzungAuswerten(nutzungRoh),
      wege: wegeListe(alle.filter((e) => e.partitionKey === 'wege')),
      tester: testerListe(alle.filter((e) => e.partitionKey === 'tester')), loeschwuensche: alle.filter((e) => e.partitionKey === 'loeschwunsch').map((e) => ({ kennung: e.rowKey.slice(0, 12), zeit: e.zeit, guthaben: +e.betrag || 0, pruefen: e.status === 'pruefen', bis: new Date(Date.parse(e.zeit) + LOESCH_PRUEF_TAGE * 864e5).toISOString() })),
      // Wunsch 09.12.2026: anonyme Monatssummen aus geloeschten Einzeldaten (inaktiv seit 24 Monaten)
      archiv: alle.filter((e) => e.partitionKey === 'summe').map(({ partitionKey, etag, timestamp, art, betrag, seiten, ref, status, test, ...x }) => x).sort((a, b) => String(b.rowKey).localeCompare(String(a.rowKey))),
      zugriffe: await zugriffeAuswerten(log)
    };
  }

  // durchgereichte Briefe (eigene LetterXpress-Zugaenge) je Monat und Zugangscode-Pseudonym
  function durchleitungAuswerten(zeilen) {
    const m = {};
    for (const e of zeilen) {
      const [jahr, mon, code, t] = String(e.rowKey).split('-'); const monat = jahr + '-' + mon;
      const x = m[monat] = m[monat] || { monat, briefe: 0, seiten: 0, testbriefe: 0, codes: {} };
      if (t === 't') { x.testbriefe += +e.betrag || 0; continue; }
      x.briefe += +e.betrag || 0; x.seiten += +e.seiten || 0; x.codes[code] = (x.codes[code] || 0) + (+e.betrag || 0);
    }
    return Object.values(m).sort((a, b) => b.monat.localeCompare(a.monat));
  }
  // Briefe der letzten 12 Monate: je Art, Wochentag des Falls, Uhrzeit des Versands, je Dienst(-art) und Pseudonym
  function briefstatAuswerten(zeilen) {
    const grenze = new Date(jetzt() - 366 * 864e5).toISOString().slice(0, 10), WT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
    const leer = () => ({ ls: 0, pt: 0, gkv: 0, andere: 0 });
    const r = { briefe: 0, seiten: 0, jeArt: leer(), jeWochentag: {}, jeStunde: new Array(24).fill(0), ohneDienst: 0, dienste: 0, jeDienstart: {}, jePseudonym: {}, jeApp: {} };
    WT.forEach((w) => { r.jeWochentag[w] = leer(); });
    const dienste = {};
    for (const e of zeilen) {
      const rk = String(e.rowKey);
      if (e.test === true || /-t$/.test(rk) || rk.slice(0, 10) < grenze) continue;
      let x = {}; try { x = JSON.parse(e.inhalt || '{}'); } catch (_) {}
      const art = STAT_ARTEN.includes(x.art) ? x.art : 'andere', ps = rk.split('-')[3] || '?';
      r.briefe++; r.seiten += +e.seiten || 0; r.jeArt[art]++;
      (r.jePseudonym[ps] = r.jePseudonym[ps] || leer())[art]++;
      if (x.app) r.jeApp[x.app] = (r.jeApp[x.app] || 0) + 1;
      if (x.falltag) { const d = new Date(x.falltag + 'T12:00:00Z'); if (!isNaN(d)) r.jeWochentag[WT[(d.getUTCDay() + 6) % 7]][art]++; }
      if (Number.isInteger(x.stunde) && x.stunde >= 0 && x.stunde < 24) r.jeStunde[x.stunde]++;
      if (x.dienstVon) { const k = ps + '|' + x.dienstVon; const d = dienste[k] = dienste[k] || Object.assign({ art: x.dienstArt || 'ohne Art', std: +x.dienstStd || 0 }, leer()); d[art]++; }
      else r.ohneDienst++;
    }
    const liste = Object.values(dienste); r.dienste = liste.length;
    for (const d of liste) {
      const a = r.jeDienstart[d.art] = r.jeDienstart[d.art] || Object.assign({ dienste: 0, stunden: 0 }, leer());
      a.dienste++; a.stunden += d.std; STAT_ARTEN.forEach((k) => { a[k] += d[k]; });
    }
    return r;
  }
  // freiwillige Meldungen (ohne Kennung): letzte 7 Tage ~ aktive Installationen
  function nutzungAuswerten(zeilen) {
    const grenze7 = new Date(jetzt() - 7 * 864e5).toISOString(), grenze30 = new Date(jetzt() - 30 * 864e5).toISOString();
    const woche = zeilen.filter((e) => String(e.zeit) >= grenze7).map((e) => { try { return JSON.parse(e.inhalt || '{}'); } catch (_) { return {}; } });
    const zaehl = (f) => woche.reduce((o, n) => { const k = f(n); if (k) o[k] = (o[k] || 0) + 1; return o; }, {});
    const briefe = woche.map((n) => +n.briefe || 0).sort((a, b) => a - b);
    return {
      meldungen7: woche.length, meldungen30: zeilen.filter((e) => String(e.zeit) >= grenze30).length,
      apps: zaehl((n) => n.app), versionen: zaehl((n) => n.version), geraete: zaehl((n) => n.geraet), installiert: zaehl((n) => n.installiert),
      mitAbo: woche.filter((n) => n.abo).length, aboSeit: zaehl((n) => n.abo && n.aboSeit), mitKonto: woche.filter((n) => n.konto).length,
      briefeSumme: briefe.reduce((a, b) => a + b, 0), briefeMedian: briefe.length ? briefe[Math.floor(briefe.length / 2)] : 0,
      faelleSumme: woche.reduce((a, n) => a + (+n.faelle || 0), 0)
    };
  }

  // ---------- Zugriffsprotokoll (Sicherheit, z. B. Angriffe von einer IP) ----------
  // Je Stunde und IP-Adresse: Anzahl Anfragen, davon abgelehnt, Bereiche. Bewusst OHNE Konto-Bezug
  // (sonst waere das Pseudonym ueber die IP einer Person zuzuordnen). Aufbewahrung 14 Tage (Sicherung-Timer loescht).
  const ZUGRIFF_TAGE = 14;
  const INSTANZ = crypto.randomBytes(3).toString('hex');
  const zugr = { stunde: '', ips: new Map(), geschrieben: 0 };
  const stundeVon = (t) => new Date(t).toISOString().slice(0, 13).replace(/[^0-9]/g, '');
  let zugriffeObj;
  const zugriffeTab = () => (zugriffeObj !== undefined ? zugriffeObj : (zugriffeObj = (typeof deps.zugriffe === 'function' ? deps.zugriffe() : deps.zugriffe) || null));
  async function zugriffeSchreiben() {
    const tab = zugriffeTab(); if (!tab || !zugr.ips.size) return;
    const liste_ = [...zugr.ips.entries()];
    zugr.geschrieben = jetzt();
    await Promise.all(liste_.map(([ip, v]) => tab.ersetzen({
      partitionKey: zugr.stunde, rowKey: ip.replace(/[^0-9A-Fa-f.:]/g, '_').slice(0, 60) + '_' + INSTANZ,
      ip, anfragen: v.n, abgelehnt: v.ab, bereiche: [...v.bereiche].join(','), erste: v.erste, letzte: v.letzte
    }).catch(() => {})));
  }
  async function zugriffMerken(request, bereich, status) {
    try {
      const t = jetzt(), st = stundeVon(t);
      if (zugr.stunde && st !== zugr.stunde) { await zugriffeSchreiben(); zugr.ips.clear(); }
      zugr.stunde = st;
      const ip = String(request.headers.get('x-client-ip') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim().replace(/:\d+$/, '') || 'unbekannt';
      const v = zugr.ips.get(ip) || { n: 0, ab: 0, bereiche: new Set(), erste: new Date(t).toISOString(), letzte: '' };
      v.n++; if (status >= 400) v.ab++; v.bereiche.add(bereich); v.letzte = new Date(t).toISOString();
      zugr.ips.set(ip, v);
      if (t - zugr.geschrieben > 60000 || v.n === 1) await zugriffeSchreiben();
    } catch (_) { /* Protokoll darf nie den Dienst stoeren */ }
  }
  async function zugriffeAuswerten(log) {
    const tab = zugriffeTab(); if (!tab) return null;
    try {
      await zugriffeSchreiben();
      const zeilen = await tab.abPartition(stundeVon(jetzt() - 24 * 3600 * 1000));
      const je = {};
      for (const z of zeilen) {
        const x = je[z.ip] = je[z.ip] || { ip: z.ip, anfragen: 0, abgelehnt: 0, bereiche: new Set(), letzte: '' };
        x.anfragen += +z.anfragen || 0; x.abgelehnt += +z.abgelehnt || 0;
        String(z.bereiche || '').split(',').filter(Boolean).forEach((b) => x.bereiche.add(b));
        if (String(z.letzte) > x.letzte) x.letzte = z.letzte;
      }
      const alle = Object.values(je).sort((a, b) => b.anfragen - a.anfragen);
      return { zeitraum: '24 Stunden', ipAdressen: alle.length, anfragen: alle.reduce((x, a) => x + a.anfragen, 0), abgelehnt: alle.reduce((x, a) => x + a.abgelehnt, 0),
        top: alle.slice(0, 25).map((a) => ({ ...a, bereiche: [...a.bereiche].join(', ') })) };
    } catch (_) { log('Statistik: Zugriffe nicht lesbar'); return null; }
  }
  async function zugriffeAufraeumen() {
    const tab = zugriffeTab(); if (tab) await tab.loeschenVor(stundeVon(jetzt() - ZUGRIFF_TAGE * 24 * 3600 * 1000))   // Wunsch 11.12.2026: 14 statt 7 Tage (Puffer, um Angriffe nachzuvollziehen);
  }
  // ---------- Speicherdauer der Statistik (Wunsch 09.12.2026) ----------
  // Aktive Pseudonyme: Einzeldaten ohne Frist. 24 Monate ohne Kontakt: Einzeldaten loeschen, vorher in anonyme
  // Monatssummen (Partition 'summe') uebernehmen, die fuer immer bleiben. Buchungen bleiben (Aufbewahrungspflicht),
  // ebenso der Pro-/Abo-Stand (Vertrag) und ein eingetragener Widerspruch.
  const INAKTIV_TAGE = () => ganz(env.STATISTIK_INAKTIV_TAGE, 730);
  async function summeDazu(rk, felder) {
    const alt = (await speicher().partition('summe')).find((x) => x.rowKey === rk);
    if (!alt) { await speicher().anlegen(Object.assign({ partitionKey: 'summe', rowKey: rk, art: 'summe', betrag: 0, zeit: heute(), seiten: 0, ref: '', status: 'ok', test: false }, felder)); return; }
    const neu = { partitionKey: 'summe', rowKey: rk, zeit: heute() };
    for (const [k, v] of Object.entries(felder)) neu[k] = (+alt[k] || 0) + v;
    await speicher().aendern(neu);
  }
  async function statistikAufraeumen(log) {
    if (!speicherAn()) return { geloescht: 0 };
    const grenze = new Date(jetzt() - INAKTIV_TAGE() * 864e5).toISOString();
    const alle = await speicher().alle();
    let geloescht = 0;
    const weg = async (e) => { await speicher().loeschen(e.partitionKey, e.rowKey); geloescht++; };
    // 1) Konten: letzter Kontakt = juengster Eintrag der Partition (Kontakt oder Buchung)
    const konten = {};
    for (const e of alle) if (/^[0-9a-f]{64}$/.test(e.partitionKey)) { const k = konten[e.partitionKey] = konten[e.partitionKey] || { zuletzt: '', zeilen: [] }; k.zeilen.push(e); if (String(e.zeit) > k.zuletzt) k.zuletzt = String(e.zeit); }
    const inaktiv = new Set(Object.keys(konten).filter((kid) => konten[kid].zuletzt && konten[kid].zuletzt < grenze));
    for (const kid of inaktiv) {
      for (const e of konten[kid].zeilen) {
        if (e.art !== 'kontakt') continue;   // Buchungen bleiben
        if (e.rowKey === 'k-zuletzt') {
          let tage = {}; try { tage = JSON.parse(e.tage || '{}'); } catch (_) {}
          for (const [mo, n] of Object.entries(tage)) if (/^\d{4}-\d{2}$/.test(mo) && +n > 0) await summeDazu('aktiv-' + mo, { konten: 1, tage: +n });
          if (e.widerspruch) { if (e.version || e.geraet || (e.tage && e.tage !== '{}')) { await speicher().aendern({ partitionKey: kid, rowKey: 'k-zuletzt', tage: '{}', version: '', geraet: '', stufe: '' }); geloescht++; } continue; }
        }
        await weg(e);
      }
      const n = alle.find((x) => x.partitionKey === 'notiz' && x.rowKey === kid); if (n) await weg(n);
    }
    // Abo-Verlauf: Ereignisse inaktiver Konten in Monatssummen
    for (const e of alle) if (e.partitionKey === 'aboverlauf' && inaktiv.has(String(e.konto || ''))) {
      await summeDazu('abo-' + String(e.zeit).slice(0, 7), { [String(e.was || 'ereignis').replace(/[^a-zäöü]/gi, '')]: 1 }); await weg(e);
    }
    // Tester (Name, E-Mail): 6 Monate ohne Kontakt -> weg
    { const g = new Date(jetzt() - TESTER_OHNE_KONTAKT_TAGE * 864e5).toISOString(); for (const e of alle) if (e.partitionKey === 'tester' && String(e.zeit) < g) await weg(e); }
    { const g = new Date(jetzt() - WEGE_TAGE * 864e5).toISOString().slice(0, 10); for (const e of alle) if (e.partitionKey === 'wege' && String(e.zeit) < g) await weg(e); }
    // Kontakt fuer Sicherheitsmeldungen: weg mit dem inaktiven Konto; unbestaetigte nach 30 Tagen, Zaehler nach 2 Tagen
    { const alt = (t) => new Date(jetzt() - t * 864e5).toISOString();
      for (const e of alle) if ((e.partitionKey === 'sicherkontakt' && inaktiv.has(e.rowKey)) || (e.partitionKey === 'kontaktcode' && String(e.zeit) < alt(30)) || (['mailzaehler', 'loeschcode'].includes(e.partitionKey) && String(e.zeit) < alt(2))) await weg(e);
      // Speicherfristen (24.12.2026): Alarme 12 Monate, Gerätewechsel und SEPA-Zählung nur, solange die Prüfung sie braucht
      for (const e of alle.filter((x) => x.partitionKey === 'skriptlog' && x.rowKey !== 'letzter').sort((a, b) => String(b.zeit).localeCompare(String(a.zeit))).slice(LAEUFE_SKRIPT)) await speicher().loeschen('skriptlog', e.rowKey);
      for (const e of alle) if ((e.partitionKey === 'alarm' && String(e.zeit) < alt(365)) || (['nachricht', 'nachrichtstand', 'nachrichtruf', 'nutzerpush'].includes(e.partitionKey) && String(e.zeit) < alt(NACHRICHT_TAGE)) || (['geraetwechsel', 'sepa', 'testarchiv'].includes(e.partitionKey) && String(e.zeit) < alt(90))) await weg(e); }
    try { await loeschwuensche(log); } catch (x) { log('Löschwunsch: ' + ((x && x.message) || x)); }
    // 2) Brief-Statistik je Pseudonym: letzter Brief vor der Grenze -> in Monatssummen je Art, dann loeschen
    const ps = {};
    for (const e of alle) if (e.partitionKey === 'briefstat') { const p = String(e.rowKey).split('-')[3] || '?'; const x = ps[p] = ps[p] || { zuletzt: '', zeilen: [] }; x.zeilen.push(e); if (String(e.rowKey).slice(0, 10) > x.zuletzt) x.zuletzt = String(e.rowKey).slice(0, 10); }
    for (const [p, x] of Object.entries(ps)) {
      if (x.zuletzt >= grenze.slice(0, 10)) continue;
      // auch ein aktives Konto mit diesem Kuerzel haelt die Daten
      if (Object.keys(konten).some((kid) => kid.startsWith(p) && !inaktiv.has(kid))) continue;
      for (const e of x.zeilen) {
        if (!e.test && !/-t$/.test(String(e.rowKey))) { let i = {}; try { i = JSON.parse(e.inhalt || '{}'); } catch (_) {}
          await summeDazu('briefe-' + String(e.rowKey).slice(0, 7), { [STAT_ARTEN.includes(i.art) ? i.art : 'andere']: 1, seiten: +e.seiten || 1 }); }
        await weg(e);
      }
    }
    // 3) Installationen und durchgereichte Briefe je Zugangscode: Code seit 24 Monaten ungenutzt
    const codeZuletzt = {};
    for (const e of alle) {
      if (e.partitionKey === 'installation') { let i = {}; try { i = JSON.parse(e.inhalt || '{}'); } catch (_) {} const z = String(i.zuletzt || e.zeit); if (z > (codeZuletzt[e.rowKey] || '')) codeZuletzt[e.rowKey] = z; }
      if (e.partitionKey === 'durchleitung') { const c = String(e.rowKey).split('-')[2]; const z = String(e.zeit || ''); if (c && z > (codeZuletzt[c] || '')) codeZuletzt[c] = z; }
    }
    for (const e of alle) {
      if (e.partitionKey === 'installation' && (codeZuletzt[e.rowKey] || '') < grenze) {
        let i = {}; try { i = JSON.parse(e.inhalt || '{}'); } catch (_) {}
        await summeDazu('installationen-' + String(i.erst || e.zeit).slice(0, 7), { anzahl: 1, tage: +e.betrag || 1 }); await weg(e);
      }
      if (e.partitionKey === 'durchleitung') {
        const [j, m, c, t] = String(e.rowKey).split('-');
        if (c && c !== 'alt' && (codeZuletzt[c] || '') < grenze) {
          const rk = j + '-' + m + '-alt' + (t === 't' ? '-t' : '');
          const alt = alle.find((x) => x.partitionKey === 'durchleitung' && x.rowKey === rk) || (await speicher().partition('durchleitung')).find((x) => x.rowKey === rk);
          if (alt) await speicher().aendern({ partitionKey: 'durchleitung', rowKey: rk, betrag: (+alt.betrag || 0) + (+e.betrag || 0), seiten: (+alt.seiten || 0) + (+e.seiten || 0) });
          else await speicher().anlegen({ partitionKey: 'durchleitung', rowKey: rk, art: 'durchleitung', betrag: +e.betrag || 0, seiten: +e.seiten || 0, zeit: e.zeit, ref: '', status: 'ok', test: t === 't' });
          await weg(e);
        }
      }
    }
    if (geloescht) log('Statistik: ' + geloescht + ' Einzeldaten inaktiver Pseudonyme in Monatssummen ueberfuehrt');
    return { geloescht };
  }
  const mitProtokoll = (bereich, fn) => async (request, context) => {
    const bereit = request.method === 'OPTIONS' || bereich === 'umfrage' || await betriebPruefen(logVon(context));   // Umstellung auf echte Zahlungen zuerst
    const r = bereit ? await fn(request, context) : json(503, corsKopf(request.headers.get('origin') || ''), { status: 503, message: 'Der Server stellt gerade um. Bitte in ein paar Minuten noch einmal versuchen.' });
    if (request.method !== 'OPTIONS') await zugriffMerken(request, bereich, r && r.status || 200);
    return r;
  };

  const { karte, aedPflegen, aedStand, kartePflegen, karteStand, _ablegen } = require('./karte').erstelleKarte({ ohneUhr: !!deps.jetzt, zaehlerSchreiben: async (tag, instanz, inhalt) => { if (speicherAn()) await speicher().ersetzen({ partitionKey: 'kartenverbrauch', rowKey: tag + '-' + instanz, art: 'kartenverbrauch', betrag: 0, zeit: new Date(jetzt()).toISOString(), seiten: 0, ref: '', status: 'ok', test: false, inhalt }); },
     ablage: deps.ablage, herkunftListe, fetch: deps.kartenFetch || deps.fetch, jetzt, schlafen, melden: (t, log) => pushAnAlle('DienstDoc: Karten', t + '.', log || (() => {})) });
  aedStandHolen = aedStand; karteStandHolen = karteStand;
  return { karte, aedPflegen, kartePflegen, kartenKostenWarnen, _karten: { ablegen: _ablegen }, lxp: mitProtokoll('briefe', lxp), konto: mitProtokoll('konto', konto), stripeWebhook: mitProtokoll('stripe', stripeWebhook), paypalWebhook: mitProtokoll('paypal', paypalWebhook), umfrage: mitProtokoll('umfrage', umfrage), zugriffeAufraeumen, statistikAufraeumen, aboPaypalVerlaengern, abosGesperrterStoppen, karteWaechter, kontrolleErinnern, sperrfristErinnern, naechtlicheKopie, zurueckSeite, _intern: { pdfSeiten, stripeSignaturOk, formular, kontoId } };
}

module.exports = { erstelleKern, pdfSeiten, stripeSignaturOk, formular, VERSION };
EOF_DATEI
cat > "$TMP/src/speicher.js" <<'EOF_DATEI'
// Azure Table Storage fuer das Guthabenkonto (Tabelle "buchungen"; PartitionKey = Konto-Hash).
'use strict';
const { TableClient, odata } = require('@azure/data-tables');

function tabelle(verbindung, name) {
  let client = null, bereit = null;
  async function c() {
    if (!verbindung) throw new Error('Kein Speicher eingerichtet (KONTO_SPEICHER)');
    if (!client) client = TableClient.fromConnectionString(verbindung, name);
    if (!bereit) bereit = client.createTable().catch((e) => { if (e && e.statusCode === 409) return; bereit = null; throw e; });
    await bereit;
    return client;
  }
  async function sammeln(it) { const aus = []; for await (const e of it) aus.push(e); return aus; }
  return {
    // true = angelegt, false = gab es schon (so wird z. B. jede Zahlung nur einmal gutgeschrieben)
    async anlegen(e) {
      const t = await c();
      try { await t.createEntity(e); return true; } catch (err) { if (err && err.statusCode === 409) return false; throw err; }
    },
    async partition(pk) { const t = await c(); return sammeln(t.listEntities({ queryOptions: { filter: odata`PartitionKey eq ${pk}` } })); },
    async alle() { const t = await c(); return sammeln(t.listEntities()); },
    async aendern(e) { const t = await c(); await t.updateEntity(e, 'Merge'); },
    async ersetzen(e) { const t = await c(); await t.upsertEntity(e, 'Replace'); },
    async abPartition(pk) { const t = await c(); return sammeln(t.listEntities({ queryOptions: { filter: odata`PartitionKey ge ${pk}` } })); },
    async loeschenVor(pk) {
      const t = await c();
      for (const e of await sammeln(t.listEntities({ queryOptions: { filter: odata`PartitionKey lt ${pk}`, select: ['PartitionKey', 'RowKey'] } }))) {
        try { await t.deleteEntity(e.partitionKey, e.rowKey); } catch (err) { if (!(err && err.statusCode === 404)) throw err; }
      }
    },
    async loeschen(pk, rk) {
      const t = await c();
      try { await t.deleteEntity(pk, rk); } catch (err) { if (!(err && err.statusCode === 404)) throw err; }
    }
  };
}
module.exports = { tabelle };

// Taegliche Sicherung aller Buchungen als JSON in den Blob-Container "sicherung" (90 Tage aufbewahrt).
async function sichern(verbindung, buchungen, jetzt) {
  const { BlobServiceClient } = require('@azure/storage-blob');
  const c = BlobServiceClient.fromConnectionString(verbindung).getContainerClient('sicherung');
  await c.createIfNotExists();
  const tag = new Date(jetzt).toISOString().slice(0, 10);
  const inhalt = JSON.stringify({ stand: new Date(jetzt).toISOString(), buchungen });
  await c.getBlockBlobClient('buchungen-' + tag + '.json').upload(inhalt, Buffer.byteLength(inhalt), { blobHTTPHeaders: { blobContentType: 'application/json' } });
  const grenze = 'buchungen-' + new Date(jetzt - 90 * 864e5).toISOString().slice(0, 10);
  for await (const b of c.listBlobsFlat({ prefix: 'buchungen-' })) if (b.name < grenze) await c.deleteBlob(b.name);
}
module.exports.sichern = sichern;

// Kartendaten (Container "karten", nur oeffentliche Daten): eigene Deutschlandkarte in Teilen, AED-Bestand, Stil und Schriften
function ablage(verbindung) {
  let c = null;
  const auf = async () => { if (!c) { const { BlobServiceClient } = require('@azure/storage-blob'); const x = BlobServiceClient.fromConnectionString(verbindung).getContainerClient('karten'); await x.createIfNotExists(); c = x; } return c; };
  return {
    async lesen(name, ab, laenge) { try { return await (await auf()).getBlobClient(name).downloadToBuffer(ab || 0, laenge); } catch (e) { if (e && e.statusCode === 404) return null; throw e; } },
    async schreiben(name, daten) { await (await auf()).getBlockBlobClient(name).uploadData(daten); },
    async loeschen(name) { await (await auf()).deleteBlob(name).catch((e) => { if (!(e && e.statusCode === 404)) throw e; }); },
    async liste(vor) { const aus = []; for await (const b of (await auf()).listBlobsFlat({ prefix: vor })) aus.push({ name: b.name, zeit: +new Date(b.properties.lastModified), groesse: b.properties.contentLength }); return aus; }
  };
}
module.exports.ablage = ablage;
EOF_DATEI
cat > "$TMP/src/stand.js" <<'EOF_DATEI'
// erzeugt von werkzeuge/azure_skript.js
module.exports = { code: '0baeb76fe0cf' };
EOF_DATEI
# --- Ende Funktionscode ---
( cd "$TMP" && if command -v zip >/dev/null; then zip -qr paket.zip package.json host.json src; else python3 -c "import zipfile,os; z=zipfile.ZipFile('paket.zip','w'); [z.write(os.path.join(d,f)) for d0 in ['package.json','host.json','src'] for d,_,fs in (os.walk(d0) if os.path.isdir(d0) else [('.',[],[d0])]) for f in fs]; z.close()"; fi )
# Hochladen mit Basis-Zugangsdaten nur waehrend dieses Skripts erlauben, danach wieder sperren: neuer Code kommt
# sonst nur ueber ein Microsoft-Konto auf die Funktion (das loest die Sicherheitswarnung aus, siehe unten)
SUB="$(az account show --query id -o tsv | tr -d '\r')"
basis_upload() { for P in scm ftp; do az resource update --ids "/subscriptions/$SUB/resourceGroups/$RG/providers/Microsoft.Web/sites/$APP/basicPublishingCredentialsPolicies/$P" --set "properties.allow=$1" -o none 2>/dev/null || true; done; }
basis_upload true
az functionapp deployment source config-zip -g "$RG" -n "$APP" --src "$TMP/paket.zip" --build-remote true -o none
basis_upload false
# erlaubte App-Adressen ergaenzen, nie ersetzen (04.12.2026: sonst sperrt ein Lauf fuer die Launch die Alpha aus)
ALT_HERKUNFT="$(az functionapp config appsettings list -g "$RG" -n "$APP" --query "[?name=='ERLAUBTE_HERKUNFT'].value | [0]" -o tsv 2>/dev/null | tr -d '\r' || true)"
HERKUNFT="$(printf '%s,%s' "$HERKUNFT" "$ALT_HERKUNFT" | tr ',' '\n' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//' | grep '^https://' | awk '!x[$0]++' | paste -sd, -)"
# https://localhost und capacitor://localhost: eingebaute Seite der nativen App (Android bzw. iOS), 21.12.2026
for H in ${HERKUNFT//,/ } https://localhost capacitor://localhost; do az functionapp cors add -g "$RG" -n "$APP" --allowed-origins "$H" -o none 2>/dev/null || true; done
az functionapp config appsettings set -g "$RG" -n "$APP" --settings "ERLAUBTE_HERKUNFT=$HERKUNFT" -o none
echo "   Erlaubte App-Adressen: $HERKUNFT"
# nur verschluesselte Verbindungen (HTTPS), TLS 1.2+
az functionapp update -g "$RG" -n "$APP" --set httpsOnly=true -o none 2>/dev/null || true
az functionapp config set -g "$RG" -n "$APP" --min-tls-version 1.2 -o none 2>/dev/null || true
rm -rf "$TMP"

# Adresse der Funktions-App: bei Flex-Verbrauch steht sie nicht immer in defaultHostName
# (dann leer -> frueher "https:///api"). Mehrere Stellen abfragen, notfalls kurz warten.
HOST=""
for i in $(seq 1 12); do
  for Q in defaultHostName "properties.defaultHostName" "hostNames[0]" "enabledHostNames[0]"; do
    H="$(az functionapp show -g "$RG" -n "$APP" --query "$Q" -o tsv 2>/dev/null | tr -d '\r' || true)"
    case "$H" in *.azurewebsites.net) HOST="$H"; break;; esac
  done
  [ -z "$HOST" ] && HOST="$(az resource show -g "$RG" -n "$APP" --resource-type Microsoft.Web/sites --query properties.defaultHostName -o tsv 2>/dev/null | tr -d '\r' || true)"
  case "$HOST" in *.azurewebsites.net) break;; *) HOST=""; sleep 10;; esac
done
if [ -z "$HOST" ]; then
  echo "Die Adresse der Funktions-App liess sich nicht ermitteln. Im Azure-Portal unter"
  echo "Funktions-App '$APP' > Uebersicht steht die 'Standarddomaene' - diese mit /api am Ende eintragen."
  exit 1
fi
URL="https://${HOST}/api"

# Zugangscode ist Pflicht (Version 6): fehlt er, einen anlegen und am Ende anzeigen. Vorhandene Codes bleiben.
CODES="$(az functionapp config appsettings list -g "$RG" -n "$APP" --query "[?name=='ZUGANGSCODES'].value | [0]" -o tsv 2>/dev/null | tr -d '\r' || true)"
NEUER_CODE=""
if [ -z "$CODES" ]; then
  NEUER_CODE="w$(openssl rand -hex 2)-$(openssl rand -hex 2)-$(openssl rand -hex 2)"
  echo "   Zugangscode anlegen ..."
  az functionapp config appsettings set -g "$RG" -n "$APP" --settings "ZUGANGSCODES=$NEUER_CODE" -o none
fi
# 20.12.2026: neue Freischaltcodes erzeugt man jetzt in der App (Statistik > Codes), nicht mehr hier

# ---------------------------------------------------------------------
# Guthabenkonto (nur mit zweitem Argument "konto", z. B.: bash einrichten.sh <Herkunft> konto)
# Fragt die Zugangsdaten hier in der Cloud Shell ab (verdeckte Eingabe) und legt sie als
# App-Einstellungen ab -- sie stehen nie in der App und nie in diesem Skript.
# Enter ohne Eingabe = vorhandenen Wert behalten.
# ---------------------------------------------------------------------
# Tabellenspeicher fuer Zugriffsprotokoll (7 Tage, Sicherheit) und Guthabenkonto
if [ -z "$(az functionapp config appsettings list -g "$RG" -n "$APP" --query "[?name=='KONTO_SPEICHER'].value | [0]" -o tsv 2>/dev/null | tr -d '\r')" ]; then
  SA_NAME="$(az storage account list -g "$RG" --query "[?starts_with(name,'lxpw')].name | [0]" -o tsv | tr -d '\r')"
  [ -n "$SA_NAME" ] && az functionapp config appsettings set -g "$RG" -n "$APP" --settings "KONTO_SPEICHER=$(az storage account show-connection-string -g "$RG" -n "$SA_NAME" --query connectionString -o tsv | tr -d '\r')" -o none
fi
STAT_NEU=""
if [ "${2:-}" = "konto" ] || [ "${1:-}" = "konto" ] || [ "${KONTO:-}" = "1" ]; then
  echo "   Guthabenkonto einrichten ..."
  einst() { az functionapp config appsettings list -g "$RG" -n "$APP" --query "[?name=='$1'].value | [0]" -o tsv 2>/dev/null | tr -d '\r' || true; }
  setzen() { az functionapp config appsettings set -g "$RG" -n "$APP" --settings "$1=$2" -o none; }
  # Geheimnisse im Key Vault (Wunsch 18.12.2026): In den Einstellungen der Funktion steht dann nur ein Verweis;
  # die Funktion liest mit ihrer eigenen Identitaet, jeder Zugriff wird im Key Vault protokolliert.
  GEHEIME="LXP_APIKEY STRIPE_GEHEIM STRIPE_WEBHOOK_GEHEIM PAYPAL_GEHEIM AZURE_MAPS_SCHLUESSEL STATISTIK_SCHLUESSEL GITHUB_TOKEN"
  KV=""
  KV="$(az keyvault list -g "$RG" --query "[?starts_with(name,'dd-geheim-')].name | [0]" -o tsv 2>/dev/null | tr -d '\r' || true)"
  if [ -z "$KV" ]; then
    KV="dd-geheim-$(openssl rand -hex 4)"
    [ "$(az provider show -n Microsoft.KeyVault --query registrationState -o tsv 2>/dev/null | tr -d '\r')" = "Registered" ] || az provider register --namespace Microsoft.KeyVault --wait -o none 2>/dev/null || true
    if KVF="$(az keyvault create -g "$RG" -n "$KV" -l "$ORT" --enable-rbac-authorization false --retention-days 7 -o none 2>&1)"; then
      echo "   Key Vault $KV angelegt (Geheimnisse der Weiterleitung)."
    else KV=""; echo "   Hinweis: Key Vault konnte nicht angelegt werden – Geheimnisse bleiben in den Einstellungen der Funktion."; echo "   Grund: $(printf '%s' "$KVF" | head -3)"; fi
  fi
  if [ -n "$KV" ]; then
    MI="$(az functionapp identity assign -g "$RG" -n "$APP" --query principalId -o tsv 2>/dev/null | tr -d '\r' || true)"
    ICH="$(az ad signed-in-user show --query id -o tsv 2>/dev/null | tr -d '\r' || true)"
    [ -n "$ICH" ] && az keyvault set-policy -n "$KV" --object-id "$ICH" --secret-permissions get list set delete recover -o none 2>/dev/null || true
    if [ -n "$MI" ]; then az keyvault set-policy -n "$KV" --object-id "$MI" --secret-permissions get -o none 2>/dev/null || true
    else echo "   Hinweis: Die Funktion bekam keine eigene Identitaet – Key Vault wird nicht genutzt."; KV=""; fi
  fi
  ist_geheim() { case " $GEHEIME " in *" $1 "*) return 0;; esac; return 1; }
  einst() {
    local v; v="$(az functionapp config appsettings list -g "$RG" -n "$APP" --query "[?name=='$1'].value | [0]" -o tsv 2>/dev/null | tr -d '\r' || true)"
    case "$v" in
      "@Microsoft.KeyVault(SecretUri="*) local u="${v#@Microsoft.KeyVault(SecretUri=}"; u="${u%)}"
        az keyvault secret show --id "$u" --query value -o tsv 2>/dev/null | tr -d '\r' || true ;;
      *) printf '%s\n' "$v" ;;
    esac
  }
  setzen() {
    if [ -n "$KV" ] && ist_geheim "$1" && [ -n "$2" ]; then
      local n="${1//_/-}" id
      id="$(az keyvault secret set --vault-name "$KV" -n "$n" --value "$2" --query id -o tsv 2>/dev/null | tr -d '\r' || true)"
      if [ -n "$id" ]; then az functionapp config appsettings set -g "$RG" -n "$APP" --settings "$1=@Microsoft.KeyVault(SecretUri=${id%/*}/)" -o none
        # Azure merkt sich den alten Wert sonst bis zu 24 Stunden (der Verweis selbst aendert sich ja nicht)
        az rest --method post --url "https://management.azure.com$(az functionapp show -g "$RG" -n "$APP" --query id -o tsv 2>/dev/null | tr -d '\r')/config/configreferences/appsettings/refresh?api-version=2022-03-01" -o none 2>/dev/null || true
        return; fi
      echo "   Hinweis: $1 konnte nicht in den Key Vault – bleibt in den Einstellungen."
    fi
    az functionapp config appsettings set -g "$RG" -n "$APP" --settings "$1=$2" -o none
  }
  # bisherige Klartext-Geheimnisse einmalig in den Key Vault umziehen
  if [ -n "$KV" ]; then
    UMG=0
    for G in $GEHEIME; do
      ROH="$(az functionapp config appsettings list -g "$RG" -n "$APP" --query "[?name=='$G'].value | [0]" -o tsv 2>/dev/null | tr -d '\r' || true)"
      case "$ROH" in ""|"@Microsoft.KeyVault("*) ;; *) setzen "$G" "$ROH"; UMG=$((UMG+1)) ;; esac
    done
    [ "$UMG" -gt 0 ] && echo "   $UMG Geheimnis(se) in den Key Vault $KV umgezogen."
  fi
  # gefragt wird am Anfang; noch gar nichts eingerichtet -> die Werte jetzt abfragen
  if [ "$AENDERN" = "0" ] && [ -z "$(einst LXP_BENUTZER)" ]; then AENDERN=1; echo "   Noch nicht eingerichtet - bitte die Werte jetzt eintragen."; fi
  frage() { # frage NAME "Text" verdeckt(0/1) Standard
    local alt; alt="$(einst "$1")"; local ein=""
    if [ "$AENDERN" = "0" ]; then [ -z "$alt" ] && [ -n "${4:-}" ] && setzen "$1" "$4"; return 0; fi
    if [ -n "${VORAB[$1]+x}" ]; then ein="${VORAB[$1]}"   # schon am Anfang gefragt
    else
      local hinweis=""; [ -n "$alt" ] && hinweis=" [jetzt: $alt - Enter = behalten]"; [ -n "$alt" ] && [ "$3" = "1" ] && hinweis=" [jetzt: gesetzt - Enter = behalten]"; [ -z "$alt" ] && [ -n "${4:-}" ] && hinweis=" [Enter = ${4}]"
      if [ "$3" = "1" ]; then read -r -s -p "   $2$hinweis: " ein < /dev/tty; echo; else read -r -p "   $2$hinweis: " ein < /dev/tty; fi
      ein="$(printf '%s' "$ein" | tr -d '\r' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"
      [ "$3" = "1" ] && [ -n "$ein" ] && echo "   (${#ein} Zeichen erhalten)"
    fi
    if [ "$ein" = "aus" ] && [ "${5:-}" = "abschaltbar" ]; then [ -n "$alt" ] && loeschen "$1"; return 0; fi
    if [ -n "$ein" ]; then setzen "$1" "$ein"; elif [ -z "$alt" ] && [ -n "${4:-}" ]; then setzen "$1" "$4"; fi
  }
  loeschen() { az functionapp config appsettings delete -g "$RG" -n "$APP" --setting-names "$@" -o none; }
  # Schluessel gleich bei Stripe bzw. PayPal pruefen; bei Ablehnung erneut fragen (Enter = Zahlart weglassen)
  lxp_ok() { # wie der Verbindungstest der App: Testauftrag ohne Brief -> 401 = Zugang falsch
    local body; body="$(LXPU="$1" LXPK="$2" python3 -c 'import os,json; print(json.dumps({"auth":{"username":os.environ["LXPU"],"apikey":os.environ["LXPK"],"mode":"test"}}))')"
    local aus; aus="$(curl -s -m 30 -w '\n%{http_code}' -X POST -H 'Content-Type: application/json' -d "$body" https://api.letterxpress.de/v3/printjobs)"
    local code="${aus##*$'\n'}"
    [ "$code" != "401" ] && [ "$code" != "000" ] && ! printf '%s' "$aus" | grep -qiE 'unauthori|invalid.{0,20}(api|key|user|credential)'
  }
  stripe_ok() { [ "$(curl -s -m 30 -o /dev/null -w '%{http_code}' -u "$1:" https://api.stripe.com/v1/balance)" = "200" ]; }
  paypal_ok() {
    local basis="https://api-m.sandbox.paypal.com"; [ "$(einst PAYPAL_MODUS)" = "live" ] && basis="https://api-m.paypal.com"
    [ "$(curl -s -m 30 -o /dev/null -w '%{http_code}' -u "$1:$2" -d grant_type=client_credentials "$basis/v1/oauth2/token")" = "200" ]
  }
  frage LXP_BENUTZER "LetterXpress-Benutzername" 0
  frage LXP_APIKEY "LetterXpress-API-Key" 1
  frage LXP_MODUS "LetterXpress-Modus fuer echte Briefe (live oder test)" 0 live
  [ "$AENDERN" = "1" ] && [ "${#VORAB[@]}" = "0" ] && echo "   Zahlarten: Stripe (Karte, SEPA, Apple/Google Pay) und/oder PayPal direkt -- nicht gewuenschtes einfach mit Enter ueberspringen."
  frage STRIPE_GEHEIM "Stripe Secret Key (sk_test_... zum Ausprobieren, sk_live_... echt)" 1
  frage PAYPAL_CLIENT_ID "PayPal Client-ID (developer.paypal.com > Apps & Credentials)" 0
  frage PAYPAL_GEHEIM "PayPal Secret" 1
  frage PAYPAL_MODUS "PayPal-Modus (sandbox zum Ausprobieren oder live)" 0 sandbox
  # Wunsch 20.12.2026: Verbindungstests (LetterXpress, Stripe, PayPal) nur, wenn Zugaenge geaendert wurden -- schneller
  if [ "$AENDERN" = "1" ]; then
    while [ -n "$(einst LXP_BENUTZER)" ] && ! lxp_ok "$(einst LXP_BENUTZER)" "$(einst LXP_APIKEY)"; do
      echo "   LetterXpress lehnt Benutzername oder API-Key ab (Gross-/Kleinschreibung, Leerzeichen?)."
      read -r -p "   LetterXpress-Benutzername erneut [Enter = behalten]: " ein < /dev/tty
      ein="$(printf '%s' "$ein" | tr -d '\r' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"; [ -n "$ein" ] && setzen LXP_BENUTZER "$ein"
      read -r -s -p "   LetterXpress-API-Key erneut: " ein < /dev/tty; echo
      ein="$(printf '%s' "$ein" | tr -d '[:space:]')"; echo "   (${#ein} Zeichen erhalten)"; [ -n "$ein" ] && setzen LXP_APIKEY "$ein"
    done
    [ -n "$(einst LXP_BENUTZER)" ] && echo "   LetterXpress-Zugang geprueft: ok."
    while [ -n "$(einst STRIPE_GEHEIM)" ] && ! stripe_ok "$(einst STRIPE_GEHEIM)"; do
      echo "   Stripe lehnt den Secret Key ab (falsch oder unvollstaendig kopiert?)."
      echo "   Tipp: auf dashboard.stripe.com/apikeys den Schluessel anklicken (kopiert ihn ganz) und hier einfuegen."
      read -r -s -p "   Stripe Secret Key erneut [Enter = Stripe weglassen]: " ein < /dev/tty; echo
      ein="$(printf '%s' "$ein" | tr -d '[:space:]')"
      if [ -z "$ein" ]; then loeschen STRIPE_GEHEIM STRIPE_WEBHOOK_GEHEIM STRIPE_WEBHOOK_FUER; else echo "   (${#ein} Zeichen erhalten)"; setzen STRIPE_GEHEIM "$ein"; fi
    done
    [ -n "$(einst STRIPE_GEHEIM)" ] && echo "   Stripe-Schluessel geprueft: ok."
    while [ -n "$(einst PAYPAL_CLIENT_ID)" ] && ! paypal_ok "$(einst PAYPAL_CLIENT_ID)" "$(einst PAYPAL_GEHEIM)"; do
      echo "   PayPal lehnt Client-ID/Secret ab (falsch kopiert oder Modus sandbox/live vertauscht?)."
      read -r -p "   PayPal Client-ID erneut [Enter = PayPal weglassen]: " ein < /dev/tty
      ein="$(printf '%s' "$ein" | tr -d '[:space:]')"
      if [ -z "$ein" ]; then loeschen PAYPAL_CLIENT_ID PAYPAL_GEHEIM PAYPAL_WEBHOOK_ID PAYPAL_WEBHOOK_FUER; break; fi
      setzen PAYPAL_CLIENT_ID "$ein"
      read -r -s -p "   PayPal Secret erneut: " ein < /dev/tty; echo
      ein="$(printf '%s' "$ein" | tr -d '[:space:]')"; echo "   (${#ein} Zeichen erhalten)"; setzen PAYPAL_GEHEIM "$ein"
    done
    [ -n "$(einst PAYPAL_CLIENT_ID)" ] && echo "   PayPal-Zugang geprueft: ok."
  else echo "   Zugaenge unveraendert - Verbindungstests uebersprungen (LetterXpress, Stripe, PayPal)."; fi
  frage PREIS_BRIEF_CENT "Preis je Brief inkl. 1 Seite in Cent" 0 150
  frage PREIS_SEITE_CENT "Preis je weitere Seite in Cent" 0 10
  frage PREIS_BRIEF_NOTARZT_CENT "NotarztDoc: Festpreis je Brief in Cent (keine Extraseiten)" 0 499
  frage BONUS_BRIEFE "Freibriefe DienstDoc (einmal je Konto, ab erster Aufladung)" 0 3
  frage BONUS_BRIEFE_NOTARZT "Freibriefe NotarztDoc (einmal je Konto, ab erster Aufladung)" 0 2
  frage BONUS_AB_CENT "Freibriefe ab Aufladung von ... Cent" 0 1500
  frage TESTER_PREIS_CENT "Testerpreis je Brief in Cent (Konten mit Testcode, nach den Freibriefen)" 0 149
  frage TESTER_BRIEFE "Testerpreis fuer wie viele bezahlte Briefe je Konto (0 = aus)" 0 25
  frage AKTION_AUFLADEN "Aufladeaktion  ab-Cent:Freibriefe:von:bis" 0 "" abschaltbar
  frage AKTION_BRIEFPREIS "Briefpreis-Aktion  Cent:von:bis" 0 "" abschaltbar
  frage AKTION_CODES "Aktionscodes  CODE:Freibriefe:gueltig-bis; ..." 0 "" abschaltbar
  frage AKTION_PRO "Pro-Extramonate  Monat:Quartal:Jahr:von:bis" 0 "" abschaltbar
  frage WERBEN_BRIEFE "Kolleg*innen werben: Freibriefe je Seite (0 = aus)" 0 0
  frage WERBEN_MAX "Kolleg*innen werben: hoechstens so viele Freibriefe je Werber" 0 10
  # Wunsch 16.12.2026: OneDrive-Abgleich in der Launch-Version nur fuer freigegebene Konten (der Betreiber).
  # Gespeichert wird nur der Hash des Kontoschluessels (wie ihn die Weiterleitung selbst bildet), nie der Schluessel.
  # Wunsch 18.12.2026: das OneDrive-Konto des Betreibers wird abgefragt, solange keines eingetragen ist (Statistik: nur per Statistik-Schluessel)
  # abgefragt am Anfang (zweite Frage); gespeichert wird nur der Hash
  if [ "$OD_VORAB" = "aus" ]; then [ -n "$(einst ONEDRIVE_KONTEN)" ] && loeschen ONEDRIVE_KONTEN; echo "   OneDrive-Abgleich: kein Konto mehr freigeschaltet."
  elif [ -n "$OD_VORAB" ]; then setzen ONEDRIVE_KONTEN "$(printf 'konto|%s' "$OD_VORAB" | sha256sum | cut -c1-64)"; echo "   OneDrive-Abgleich fuer dein Konto freigeschaltet."; fi
  OD_VORAB=""
  frage EINKAUF_BRIEF_CENT "Dein Einkaufspreis bei LetterXpress je Brief inkl. 1 Seite in Cent (fuer die Gewinnrechnung)" 0
  frage EINKAUF_SEITE_CENT "Dein Einkaufspreis bei LetterXpress je weitere Seite in Cent" 0
  frage AUFLADE_BETRAEGE "Aufladebetraege in Cent, Komma-getrennt (hoechstens 25000)" 0 "1000,2000,5000"
  frage FIRMA_NAME "Firmenname fuer die Belege" 0
  frage FIRMA_ANSCHRIFT "Firmenanschrift fuer die Belege (eine Zeile)" 0
  frage KLEINUNTERNEHMER "Kleinunternehmer nach Paragraf 19 UStG - keine Umsatzsteuer auf den Belegen (ja/nein)" 0 nein
  frage UST_SATZ "Umsatzsteuersatz in Prozent (bei Kleinunternehmer egal)" 0 19
  # Stripe-Webhook (Zahlungsbestaetigung) automatisch anlegen -- neu, wenn der Schluessel von test auf live wechselt
  SK="$(einst STRIPE_GEHEIM)"; ART="$(echo "$SK" | cut -d_ -f1-2)"
  # Ereignisse: Zahlung bestaetigt (auch SEPA nach 2-3 Tagen), Ruecklastschrift/Reklamation (Streitfall) und Erstattung
  STRIPE_EREIGNISSE=(-d "enabled_events[]=checkout.session.completed" -d "enabled_events[]=checkout.session.async_payment_succeeded"
    -d "enabled_events[]=charge.dispute.created" -d "enabled_events[]=charge.dispute.closed" -d "enabled_events[]=charge.refunded"
    -d "enabled_events[]=payment_intent.succeeded" -d "enabled_events[]=payment_intent.payment_failed"
    -d "enabled_events[]=customer.subscription.created" -d "enabled_events[]=customer.subscription.updated" -d "enabled_events[]=customer.subscription.deleted" -d "enabled_events[]=invoice.paid")
  if [ -n "$SK" ] && { [ -z "$(einst STRIPE_WEBHOOK_GEHEIM)" ] || [ "$(einst STRIPE_WEBHOOK_FUER)" != "$ART" ]; }; then
    WH="$(curl -s -m 30 https://api.stripe.com/v1/webhook_endpoints -u "$SK:" \
      --data-urlencode "url=https://${HOST}/api/stripe/webhook" "${STRIPE_EREIGNISSE[@]}" \
      -d "description=Rechnungs-App Guthaben" || true)"
    WHS="$(echo "$WH" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("secret",""))' 2>/dev/null || true)"
    if [ -n "$WHS" ]; then setzen STRIPE_WEBHOOK_GEHEIM "$WHS"; setzen STRIPE_WEBHOOK_FUER "$ART"; setzen STRIPE_WEBHOOK_STAND 4; echo "   Stripe-Webhook angelegt."
    else echo "   Stripe-Webhook konnte nicht angelegt werden (Schluessel pruefen):"; echo "$WH" | head -c 300; echo; fi
  elif [ -n "$SK" ] && [ "$(einst STRIPE_WEBHOOK_STAND)" != "4" ]; then
    # bestehender Webhook (vor 03.12.2026): Rueckbuchungs-Ereignisse ergaenzen, Geheimnis bleibt gleich
    WHID="$(curl -s -m 30 "https://api.stripe.com/v1/webhook_endpoints?limit=100" -u "$SK:" | WHURL="https://${HOST}/api/stripe/webhook" python3 -c 'import sys,json,os
d=json.load(sys.stdin).get("data",[]); print(next((w["id"] for w in d if w.get("url")==os.environ["WHURL"]),""))' 2>/dev/null || true)"
    if [ -n "$WHID" ] && curl -s -m 30 -o /dev/null -w '%{http_code}' "https://api.stripe.com/v1/webhook_endpoints/$WHID" -u "$SK:" "${STRIPE_EREIGNISSE[@]}" | grep -q 200; then
      setzen STRIPE_WEBHOOK_STAND 4; echo "   Stripe-Webhook: Ruecklastschriften, Erstattungen, automatisches Aufladen und Pro-Abo ergaenzt."
    else echo "   Stripe-Webhook konnte nicht ergaenzt werden -- im Stripe-Dashboard unter Webhooks die Ereignisse charge.dispute.created, charge.dispute.closed, charge.refunded, payment_intent.succeeded, payment_intent.payment_failed, customer.subscription.created/updated/deleted und invoice.paid hinzufuegen."; fi
  fi
  # Pro-Abo (Wunsch 08.12.2026): Stripe-Kundenportal zum Kuendigen (zum Laufzeitende), Zahlungsmittel aendern, Rechnungen
  if [ -n "$SK" ] && { [ -z "$(einst STRIPE_PORTAL_KONFIG)" ] || [ "$(einst STRIPE_PORTAL_FUER)" != "$ART" ]; }; then
    PK="$(curl -s -m 30 https://api.stripe.com/v1/billing_portal/configurations -u "$SK:" \
      -d "features[subscription_cancel][enabled]=true" -d "features[subscription_cancel][mode]=at_period_end" \
      -d "features[payment_method_update][enabled]=true" -d "features[invoice_history][enabled]=true" \
      -d "business_profile[headline]=Pro-Abo verwalten" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("id",""))' 2>/dev/null || true)"
    if [ -n "$PK" ]; then setzen STRIPE_PORTAL_KONFIG "$PK"; setzen STRIPE_PORTAL_FUER "$ART"; echo "   Stripe-Kundenportal fuer das Abo eingerichtet."
    else echo "   Stripe-Kundenportal konnte nicht eingerichtet werden -- im Dashboard unter Einstellungen > Kundenportal aktivieren."; fi
  fi
  # PayPal-Webhook: Konflikte, Rueckbuchungen und Erstattungen (Webhook-ID wird zum Pruefen der Echtheit gebraucht)
  PPMODUS="$(einst PAYPAL_MODUS)"; [ -z "$PPMODUS" ] && PPMODUS=sandbox
  if [ -n "$(einst PAYPAL_CLIENT_ID)" ] && { [ -z "$(einst PAYPAL_WEBHOOK_ID)" ] || [ "$(einst PAYPAL_WEBHOOK_FUER)" != "$PPMODUS" ]; }; then
    PPB="https://api-m.sandbox.paypal.com"; [ "$PPMODUS" = "live" ] && PPB="https://api-m.paypal.com"
    PPT="$(curl -s -m 30 -u "$(einst PAYPAL_CLIENT_ID):$(einst PAYPAL_GEHEIM)" -d grant_type=client_credentials "$PPB/v1/oauth2/token" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("access_token",""))' 2>/dev/null || true)"
    PPURL="https://${HOST}/api/paypal/webhook"
    PPWH="$(curl -s -m 30 -X POST "$PPB/v1/notifications/webhooks" -H "Authorization: Bearer $PPT" -H 'Content-Type: application/json' \
      -d "{\"url\":\"$PPURL\",\"event_types\":[{\"name\":\"CUSTOMER.DISPUTE.CREATED\"},{\"name\":\"CUSTOMER.DISPUTE.RESOLVED\"},{\"name\":\"PAYMENT.CAPTURE.REVERSED\"},{\"name\":\"PAYMENT.CAPTURE.REFUNDED\"}]}" || true)"
    PPWID="$(echo "$PPWH" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("id",""))' 2>/dev/null || true)"
    if [ -z "$PPWID" ]; then   # schon vorhanden (WEBHOOK_URL_ALREADY_EXISTS): vorhandenen Webhook nehmen
      PPWID="$(curl -s -m 30 "$PPB/v1/notifications/webhooks" -H "Authorization: Bearer $PPT" | PPURL="$PPURL" python3 -c 'import sys,json,os
d=json.load(sys.stdin).get("webhooks",[]); print(next((w["id"] for w in d if w.get("url")==os.environ["PPURL"]),""))' 2>/dev/null || true)"
    fi
    if [ -n "$PPWID" ]; then setzen PAYPAL_WEBHOOK_ID "$PPWID"; setzen PAYPAL_WEBHOOK_FUER "$PPMODUS"; echo "   PayPal-Webhook angelegt (Rueckbuchungen und Erstattungen)."
    else echo "   PayPal-Webhook konnte nicht angelegt werden:"; echo "$PPWH" | head -c 300; echo; fi
  fi
  # Fehler 23.12.2026: War der Key Vault nur kurz nicht lesbar, wurde still ein neuer Statistik-Schluessel erzeugt. Neu nur noch,
  # wenn in den Einstellungen wirklich keiner steht (auch kein Verweis) oder auf ausdruecklichen Wunsch.
  STAT_ROH="$(az functionapp config appsettings list -g "$RG" -n "$APP" --query "[?name=='STATISTIK_SCHLUESSEL'].value | [0]" -o tsv 2>/dev/null)" && STAT_DA=1 || STAT_DA=0
  STAT_ROH="$(printf '%s' "$STAT_ROH" | tr -d '\r')"
  if { [ "$STAT_DA" = "1" ] && [ -z "$STAT_ROH" ]; } || [ "$STAT_ERNEUERN" = "1" ]; then
    STAT_NEU="s$(openssl rand -hex 12)"   # geht nie im Klartext nach Azure, unten wird nur die Pruefsumme gespeichert
  fi
  # Wunsch 25.12.2026: Der Schluessel oeffnet die Nachrichten, aber nur in der Konsole. Deshalb liegt am Server nur eine Pruefsumme zum
  # Anmelden. Steht noch der Klartext dort, wird er hier ersetzt, ein letztes Mal angezeigt und die alten Fassungen im Key Vault gesperrt.
  STAT_KLAR="${STAT_NEU:-$(einst STATISTIK_SCHLUESSEL)}"
  if [ -n "$STAT_KLAR" ] && [ "${STAT_KLAR#@Microsoft}" = "$STAT_KLAR" ]; then
    STAT_SUMME=""; STAT_NOCH=0
    for k in $(printf '%s' "$STAT_KLAR" | tr ',' ' '); do
      case "$k" in z1.*) w="$k";; *) w="z1.$(printf 'dienstdoc-zugang|%s' "$k" | openssl dgst -sha256 -r | cut -c1-64)"; STAT_NOCH=1; [ -n "$STAT_NEU" ] || STAT_NEU="$k";; esac
      STAT_SUMME="$STAT_SUMME${STAT_SUMME:+,}$w"
    done
    if [ "$STAT_NOCH" = "1" ] && printf '%s' "$STAT_SUMME" | grep -Eq '^z1\.[0-9a-f]{64}(,z1\.[0-9a-f]{64})*$'; then
      setzen STATISTIK_SCHLUESSEL "$STAT_SUMME"
      if [ -n "$KV" ]; then
        STAT_JETZT="$(az keyvault secret show --vault-name "$KV" -n STATISTIK-SCHLUESSEL --query id -o tsv 2>/dev/null | tr -d '\r' || true)"
        for v in $(az keyvault secret list-versions --vault-name "$KV" -n STATISTIK-SCHLUESSEL --query "[?attributes.enabled].id" -o tsv 2>/dev/null | tr -d '\r'); do
          [ -n "$STAT_JETZT" ] && [ "$v" != "$STAT_JETZT" ] && az keyvault secret set-attributes --id "$v" --enabled false -o none 2>/dev/null || true
        done
      fi
      [ "$STAT_ERNEUERN" = "1" ] && echo "   Statistik-Schluessel erneuert - in der Konsole neu eingeben."
      echo "   Statistik-Schluessel: Am Server liegt jetzt nur noch eine Pruefsumme."
    elif [ "$STAT_NOCH" = "1" ]; then
      STAT_NEU=""; echo "   FEHLER: Die Pruefsumme liess sich nicht berechnen. Am Statistik-Schluessel wurde nichts geaendert."
    fi
  fi
  # Dependabot in der Statistik (Wunsch 19.12.2026): schreibgeschuetztes GitHub-Token, liegt im Key Vault -- abgefragt am Anfang
  if [ -n "$GH_VORAB" ]; then setzen GITHUB_TOKEN "$GH_VORAB"; echo "   GitHub-Token gespeichert$( [ -n "$KV" ] && echo " (Key Vault)" || echo " (Einstellungen der Funktion)")."; fi
  GH_VORAB=""
  # Neuen Server-Code per Knopf (Wunsch 20.12.2026): GitHub meldet sich ohne gespeichertes Passwort an (OIDC). Azure nimmt
  # nur Laeufe aus dem Repo rechnung-mobil, Zweig main, an; die Rolle reicht nur fuer diese eine Funktions-App.
  EIN_SUBJEKT="repo:seblussi@331534651/rechnung-mobil@1378032982:ref:refs/heads/main"
  EIN_APP="$(az ad app list --display-name dienstdoc-einspielen --query "[0].appId" -o tsv 2>/dev/null | tr -d '\r' || true)"
  [ -n "$EIN_APP" ] || EIN_APP="$(az ad app create --display-name dienstdoc-einspielen --sign-in-audience AzureADMyOrg --query appId -o tsv 2>/dev/null | tr -d '\r' || true)"
  if [ -n "$EIN_APP" ]; then
    EIN_SP="$(az ad sp show --id "$EIN_APP" --query id -o tsv 2>/dev/null | tr -d '\r' || true)"
    [ -n "$EIN_SP" ] || EIN_SP="$(az ad sp create --id "$EIN_APP" --query id -o tsv 2>/dev/null | tr -d '\r' || true)"
    if ! az ad app federated-credential list --id "$EIN_APP" --query "[].subject" -o tsv 2>/dev/null | tr -d '\r' | grep -qxF "$EIN_SUBJEKT"; then
      az ad app federated-credential create --id "$EIN_APP" --parameters "{\"name\":\"github-main\",\"issuer\":\"https://token.actions.githubusercontent.com\",\"subject\":\"$EIN_SUBJEKT\",\"audiences\":[\"api://AzureADTokenExchange\"]}" -o none 2>/dev/null || true
    fi
    EIN_ZIEL="/subscriptions/$SUB/resourceGroups/$RG/providers/Microsoft.Web/sites/$APP"
    EIN_PLAN="$(az resource show --ids "$EIN_ZIEL" --query properties.serverFarmId -o tsv 2>/dev/null | tr -d '\r' || true)"
    EIN_OK=""
    if [ -n "$EIN_SP" ]; then
      for i in 1 2 3; do   # neue Dienstprinzipale sind bei Azure erst nach einigen Sekunden ueberall bekannt
        if [ -n "$(az role assignment list --assignee "$EIN_SP" --scope "$EIN_ZIEL" --query "[?roleDefinitionName=='Website Contributor'].id | [0]" -o tsv 2>/dev/null | tr -d '\r')" ] \
          || az role assignment create --assignee-object-id "$EIN_SP" --assignee-principal-type ServicePrincipal --role "Website Contributor" --scope "$EIN_ZIEL" -o none 2>/dev/null; then EIN_OK=1; break; fi
        sleep 10
      done
      [ -n "$EIN_PLAN" ] && { az role assignment create --assignee-object-id "$EIN_SP" --assignee-principal-type ServicePrincipal --role Reader --scope "$EIN_PLAN" -o none 2>/dev/null || true; }
    fi
    if [ -n "$EIN_OK" ] && az ad app federated-credential list --id "$EIN_APP" --query "[].subject" -o tsv 2>/dev/null | tr -d '\r' | grep -qxF "$EIN_SUBJEKT"; then
      az functionapp config appsettings set -g "$RG" -n "$APP" --settings "EINSPIELEN_CLIENT=$EIN_APP" "EINSPIELEN_TENANT=$(az account show --query tenantId -o tsv | tr -d '\r')" "EINSPIELEN_ABO=$SUB" "EINSPIELEN_GRUPPE=$RG" -o none
      echo "   Neuer Server-Code per Knopf: eingerichtet (Statistik > Wartung)."
    else echo "   Hinweis: Einspielen per Knopf konnte nicht eingerichtet werden (Rechte im Azure-Verzeichnis?) - neuer Code weiter ueber dieses Skript."; fi
  else echo "   Hinweis: Einspielen per Knopf nicht eingerichtet (Azure-Anwendung liess sich nicht anlegen) - neuer Code weiter ueber dieses Skript."; fi
  # Azure Maps fuer Adresssuche und Routen (Wunsch 18.12.2026): Datenhaltung EU, Schluessel nur hier in der Weiterleitung.
  if [ -z "$(einst AZURE_MAPS_SCHLUESSEL)" ]; then
    [ "$(az provider show -n Microsoft.Maps --query registrationState -o tsv 2>/dev/null | tr -d '\r')" = "Registered" ] || az provider register --namespace Microsoft.Maps --wait -o none 2>/dev/null || true
    # Fix 20.12.2026: Azure Maps gibt es nicht in Frankfurt; die Richtlinie „Nur Rechenzentrum Frankfurt“ der Haupt-
    # Ressourcengruppe blockierte das Anlegen. Maps kommt deshalb in eine eigene Gruppe mit der Regel „nur Westeuropa“ (EU).
    MAPS_RG="${RG}-karten"
    MAPS_NAME="$(az maps account list -g "$RG" --query '[0].name' -o tsv 2>/dev/null | tr -d '\r' || true)"
    if [ -n "$MAPS_NAME" ]; then MAPS_RG="$RG"; else
      [ "$(az group exists -n "$MAPS_RG" | tr -d '\r')" = "true" ] || az group create -n "$MAPS_RG" -l northeurope -o none
      # Fix 21.12.2026: Westeuropa nimmt laut Microsoft keine neuen Kunden mehr an (locationineligible) -> Nordeuropa
      # (Irland, ebenfalls EU, gleiche geografische Zone Europa); erlaubt sind nur diese beiden EU-Regionen
      MSCOPE="$(az group show -n "$MAPS_RG" --query id -o tsv | tr -d '\r')"
      az policy assignment delete -n nur-westeuropa --scope "$MSCOPE" -o none 2>/dev/null || true
      az policy assignment create -n nur-eu-karten --display-name "Nur EU-Rechenzentren (Azure Maps)" \
        --policy e56962a6-4747-49cd-b67b-bf8b01975c4c --scope "$MSCOPE" \
        --params '{"listOfAllowedLocations":{"value":["northeurope","westeurope"]}}' -o none 2>/dev/null || true
      MAPS_NAME="$(az maps account list -g "$MAPS_RG" --query '[0].name' -o tsv 2>/dev/null | tr -d '\r' || true)"
    fi
    if [ -z "$MAPS_NAME" ]; then
      MAPS_NAME="karten-$(openssl rand -hex 4)"
      MAPSF=""; MAPS_OK=""
      for MLOC in northeurope westeurope; do
        if MAPSF="$(az maps account create -g "$MAPS_RG" -n "$MAPS_NAME" --kind Gen2 --sku G2 -l "$MLOC" --accept-tos -o none 2>&1)"; then MAPS_OK=1; echo "   Azure Maps angelegt ($MLOC)."; break; fi
      done
      [ -n "$MAPS_OK" ] || { MAPS_NAME=""; echo "   Grund (Azure Maps): $(printf '%s' "$MAPSF" | grep -iE 'error|message|disallow|polic|quota|not (allowed|available|supported)' | head -2)"; }
    fi
    MAPS_KEY=""; [ -n "$MAPS_NAME" ] && MAPS_KEY="$(az maps account keys list -g "$MAPS_RG" -n "$MAPS_NAME" --query primaryKey -o tsv 2>/dev/null | tr -d '\r' || true)"
    if [ -n "$MAPS_KEY" ]; then setzen AZURE_MAPS_SCHLUESSEL "$MAPS_KEY"; echo "   Azure Maps eingerichtet (EU, Ressourcengruppe $MAPS_RG; Adresssuche und Routen ueber die Weiterleitung)."
    else echo "   Hinweis: Azure Maps konnte nicht angelegt werden – die Adresssuche laeuft weiter ueber OpenStreetMap."; fi
  fi
  # Wunsch 22.12.2026: Nachweis fuer „Alles pruefen“ -- die Funktion darf Microsofts Zaehler NUR dieses Karten-Kontos lesen
  # (Rolle „Monitoring Reader“, reines Leserecht; keine Schluessel, keine anderen Ressourcen).
  MAPS_ID=""
  for MRG in "${RG}-karten" "$RG"; do
    [ -n "$MAPS_ID" ] || MAPS_ID="$(az maps account list -g "$MRG" --query '[0].id' -o tsv 2>/dev/null | tr -d '\r' || true)"
  done
  FKT_ID="$(az functionapp identity show -g "$RG" -n "$APP" --query principalId -o tsv 2>/dev/null | tr -d '\r' || true)"
  if [ -n "$MAPS_ID" ] && [ -n "$FKT_ID" ]; then
    MAPS_OK=""
    for i in 1 2 3; do
      if [ -n "$(az role assignment list --assignee "$FKT_ID" --scope "$MAPS_ID" --query "[?roleDefinitionName=='Monitoring Reader'].id | [0]" -o tsv 2>/dev/null | tr -d '\r')" ] \
        || az role assignment create --assignee-object-id "$FKT_ID" --assignee-principal-type ServicePrincipal --role "Monitoring Reader" --scope "$MAPS_ID" -o none 2>/dev/null; then MAPS_OK=1; break; fi
      sleep 10
    done
    az functionapp config appsettings set -g "$RG" -n "$APP" --settings "AZURE_MAPS_RESSOURCE=$MAPS_ID" -o none 2>/dev/null || true
    if [ -n "$MAPS_OK" ]; then echo "   Nachweis Azure Maps: Microsofts Zaehler ist lesbar (Statistik › Wartung › Alles pruefen)."
    else echo "   Hinweis: Leserecht fuer Microsofts Zaehler (Azure Maps) konnte nicht vergeben werden."; fi
  fi
  # Wunsch 24.12.2026: Mailversand fuer Bestaetigungscodes und Notfall-Meldungen (Azure Communication Services). Datenstandort
  # Deutschland (sonst Europa), Absenderadresse von Azure, Oeffnungs- und Klickverfolgung aus. Direkt ueber die Azure-Schnittstelle,
  # damit keine Zusatz-Erweiterung der CLI noetig ist. Klappt etwas nicht, laeuft alles andere normal weiter.
  if [ -n "$NOTFALL_NEU" ]; then
    NOTFALL_ALT="$(einst NOTFALL_OEFFENTLICH)"
    if [ -n "$NOTFALL_ALT" ] && [ "$NOTFALL_ALT" != "$NOTFALL_NEU" ]; then echo "   Hinweis: Neuer Notfallschluessel. Jetzt in der Konsole unter Notfall die bisherigen Adressen uebertragen, danach ist der alte Schluessel ueberfluessig."; fi
    setzen NOTFALL_OEFFENTLICH "$NOTFALL_NEU"; echo "   Notfallschluessel (oeffentlicher Teil) hinterlegt."
  fi
  echo "   Mailversand fuer Sicherheitsmeldungen ..."
  [ "$(az provider show -n Microsoft.Communication --query registrationState -o tsv 2>/dev/null | tr -d '\r')" = "Registered" ] || az provider register --namespace Microsoft.Communication --wait -o none 2>/dev/null || true
  MV=2023-03-31; MBASIS="https://management.azure.com"; MRES="/subscriptions/$SUB/resourceGroups/$RG/providers/Microsoft.Communication"; MFEHL=""
  mhol() { az rest --method get --url "$MBASIS$1?api-version=$MV" --query "$2" -o tsv 2>/dev/null | tr -d '\r' || true; }
  mleg() { MFEHL="$(az rest --method put --url "$MBASIS$1?api-version=$MV" --body "$2" -o none 2>&1)" || return 1; local i s; for i in $(seq 1 30); do s="$(mhol "$1" properties.provisioningState)"; [ "$s" = "Succeeded" ] && return 0; [ "$s" = "Failed" ] && return 1; sleep 5; done; return 1; }
  MSRV="$(mhol "$MRES/emailServices" "value[?starts_with(name,'dd-mail-')].name | [0]")"; [ "$MSRV" = "None" ] && MSRV=""
  MKOM=""; MLAND=""
  if [ -n "$MSRV" ]; then MKOM="${MSRV/dd-mail-/dd-post-}"; MLAND="$(mhol "$MRES/emailServices/$MSRV" properties.dataLocation)"
  else
    MEND="$(openssl rand -hex 4)"
    for L in Germany Europe; do
      if mleg "$MRES/emailServices/dd-mail-$MEND" "{\"location\":\"global\",\"properties\":{\"dataLocation\":\"$L\"}}"; then MSRV="dd-mail-$MEND"; MKOM="dd-post-$MEND"; MLAND="$L"; break; fi
    done
  fi
  MDOM="$MRES/emailServices/$MSRV/domains/AzureManagedDomain"; MABS=""; MHOST=""
  if [ -n "$MSRV" ]; then
    MABS="$(mhol "$MDOM" properties.mailFromSenderDomain)"
    if [ -z "$MABS" ] || [ "$MABS" = "None" ]; then mleg "$MDOM" '{"location":"global","properties":{"domainManagement":"AzureManaged","userEngagementTracking":"Disabled"}}' && MABS="$(mhol "$MDOM" properties.mailFromSenderDomain)" || true; fi
    [ "$MABS" = "None" ] && MABS=""
    [ -n "$MABS" ] && az rest --method put --url "$MBASIS$MDOM/senderUsernames/donotreply?api-version=$MV" --body '{"properties":{"username":"DoNotReply","displayName":"DienstDoc"}}' -o none 2>/dev/null || true
    MHOST="$(mhol "$MRES/communicationServices/$MKOM" properties.hostName)"
    if [ -n "$MABS" ] && { [ -z "$MHOST" ] || [ "$MHOST" = "None" ]; }; then mleg "$MRES/communicationServices/$MKOM" "{\"location\":\"global\",\"properties\":{\"dataLocation\":\"$MLAND\",\"linkedDomains\":[\"$MDOM\"]}}" && MHOST="$(mhol "$MRES/communicationServices/$MKOM" properties.hostName)" || true; fi
    [ "$MHOST" = "None" ] && MHOST=""
  fi
  if [ -n "$MHOST" ] && [ -n "$MABS" ] && [ -n "$FKT_ID" ]; then
    # Die Funktion darf nur ueber genau diesen Dienst Mails verschicken; kein Schluessel, Anmeldung mit ihrer eigenen Identitaet
    MOK=""
    for i in 1 2 3; do
      for ROLLE in "Communication and Email Service Owner" "Contributor"; do
        if [ -n "$(az role assignment list --assignee "$FKT_ID" --scope "$MRES/communicationServices/$MKOM" --query "[?roleDefinitionName=='$ROLLE'].id | [0]" -o tsv 2>/dev/null | tr -d '\r')" ] \
          || az role assignment create --assignee-object-id "$FKT_ID" --assignee-principal-type ServicePrincipal --role "$ROLLE" --scope "$MRES/communicationServices/$MKOM" -o none 2>/dev/null; then MOK=1; break; fi
      done
      [ -n "$MOK" ] && break; sleep 10
    done
    # Eigene Absender-Domain (Wunsch 26.12.2026): Mails von azurecomm.net landen bei Yahoo & Co. im Spam oder werden ganz abgelehnt.
    # Aufruf mit mail=mail.<domain>. Beim ersten Lauf nennt das Skript die DNS-Eintraege, danach prueft es sie und stellt um. Bis dahin bleibt die Azure-Adresse.
    [ -n "$MAILDOM_NEU" ] && setzen MAIL_DOMAIN "$MAILDOM_NEU"
    MEIG="$(einst MAIL_DOMAIN)"; [ "$MEIG" = "None" ] && MEIG=""; MAILSTD=""; MNAME="DoNotReply"
    if [ -n "$MEIG" ]; then
      ED="$MRES/emailServices/$MSRV/domains/$MEIG"
      [ -n "$(mhol "$ED" name | grep -v '^None$')" ] || mleg "$ED" '{"location":"global","properties":{"domainManagement":"CustomerManaged","userEngagementTracking":"Disabled"}}' || true
      if [ -n "$(mhol "$ED" name | grep -v '^None$')" ]; then
        mstand() { mhol "$ED" "properties.verificationStates.$1.status"; }
        MOFFEN=""; for V in Domain SPF DKIM DKIM2; do [ "$(mstand $V)" = "Verified" ] || MOFFEN="$MOFFEN $V"; done
        if [ -n "$MOFFEN" ]; then
          echo "   Eigene Absender-Domain $MEIG: pruefe die DNS-Eintraege (bis zu 3 Minuten) ..."
          for V in $MOFFEN; do az rest --method post --url "$MBASIS$ED/initiateVerification?api-version=$MV" --body "{\"verificationType\":\"$V\"}" -o none 2>/dev/null || true; done
          for i in $(seq 1 12); do MREST=""; for V in $MOFFEN; do [ "$(mstand $V)" = "Verified" ] || MREST="$MREST $V"; done; MOFFEN="$MREST"; [ -z "$MOFFEN" ] && break; sleep 15; done
        fi
        if [ -z "$MOFFEN" ]; then
          if mleg "$MRES/communicationServices/$MKOM" "{\"location\":\"global\",\"properties\":{\"dataLocation\":\"$MLAND\",\"linkedDomains\":[\"$MDOM\",\"$ED\"]}}"; then
            az rest --method put --url "$MBASIS$ED/senderUsernames/donotreply?api-version=$MV" --body '{"properties":{"username":"DoNotReply","displayName":"DienstDoc"}}' -o none 2>/dev/null || true
            MABS="$MEIG"; MAILSTD=1; echo "   Eigene Absender-Domain $MEIG ist aktiv."
            # Wunsch 27.12.2026: Absender support@ statt DoNotReply@. Weitere Absendernamen erlaubt Azure erst nach einer Erhoehung der Sendegrenze.
            if az rest --method put --url "$MBASIS$ED/senderUsernames/support?api-version=$MV" --body '{"properties":{"username":"support","displayName":"DienstDoc Support"}}' -o none 2>/dev/null; then MNAME="support"
            else echo "   Hinweis: Azure erlaubt support@$MEIG noch nicht. Im Azure-Portal eine Supportanfrage stellen: Dienst- und Abonnementgrenzen (Kontingente),"; echo "   Typ 'Azure Communication Services Email: Sending Limits'. Danach dieses Skript noch einmal ausfuehren. Antworten gehen schon jetzt an support@dienstdoc.de."; fi
          else echo "   Hinweis: $MEIG ist geprueft, liess sich aber nicht verbinden - Skript spaeter noch einmal ausfuehren."; fi
        else
          echo "   Noch offen:$MOFFEN. Diese Eintraege gehoeren in die DNS-Verwaltung der Domain (bei Cloudflare ohne Proxy, graue Wolke):"
          for V in Domain SPF DKIM DKIM2; do echo "     $(mhol "$ED" "properties.verificationRecords.$V.type")   $(mhol "$ED" "properties.verificationRecords.$V.name")"; echo "       $(mhol "$ED" "properties.verificationRecords.$V.value")"; done
          echo "   Danach etwa 30 Minuten warten und dieses Skript noch einmal ausfuehren. Bis dahin verschickt Azure weiter von der alten Adresse."
        fi
      else echo "   Hinweis: Domain $MEIG liess sich nicht anlegen: $(printf '%s' "$MFEHL" | grep -v '^WARNING' | head -n 2 | tr '\n' ' ' | cut -c1-240)"; fi
    fi
    az functionapp config appsettings set -g "$RG" -n "$APP" --settings "MAIL_ENDPUNKT=https://$MHOST" "MAIL_ABSENDER=$MNAME@$MABS" -o none
    if [ -n "$MOK" ]; then echo "   Mailversand eingerichtet (Datenstandort $MLAND, Absender $MNAME@$MABS)."
    else echo "   Hinweis: Mailversand angelegt, aber die Funktion bekam das Senderecht nicht - Skript spaeter noch einmal ausfuehren."; fi
  else
    echo "   Hinweis: Mailversand konnte nicht eingerichtet werden - Briefe, Guthaben und Karten laufen normal weiter."
    [ -n "$MFEHL" ] && echo "   Grund: $(printf '%s' "$MFEHL" | grep -v '^WARNING' | head -n 2 | tr '\n' ' ' | cut -c1-300)"
  fi
else
  echo "   Hinweis: Konto-Teil uebersprungen (kein Guthabenkonto gefunden, Aufruf ohne \"konto\") -- GitHub-Token, Azure Maps, Key Vault und Alarm wurden NICHT eingerichtet."
fi

# ---------------------------------------------------------------------
# Sicherheitswarnungen per E-Mail (kostenlos): Azure meldet, wenn jemand Einstellungen oder Schluessel ausliest
# bzw. aendert, die Funktion aendert, das Hochladen mit Basis-Zugangsdaten wieder erlaubt oder Zugriffsrechte vergibt.
# Beim Ausfuehren dieses Skripts kommen diese Mails auch -- das ist dann erwartet.
# ---------------------------------------------------------------------
# Stand dieses Skripts: hochzaehlen, wenn neuer Server-Code Einstellungen braucht, die nur das Skript anlegt. Die App
# (AZURE_SKRIPT_STAND) sieht daran, ob der Knopf „Code einspielen“ reicht oder das Skript noch einmal laufen muss.
az functionapp config appsettings set -g "$RG" -n "$APP" --settings "EINRICHTUNG_STAND=4" -o none 2>/dev/null || true
MAIL="$(az functionapp config appsettings list -g "$RG" -n "$APP" --query "[?name=='ALARM_EMAIL'].value | [0]" -o tsv 2>/dev/null | tr -d '\r' || true)"
if [ -z "$MAIL" ]; then
  MAIL="${MAIL_VORAB:-}"   # Wunsch 19.12.2026: am Anfang gefragt
  MAIL="$(printf '%s' "$MAIL" | tr -d '[:space:]')"
  case "$MAIL" in *@*.*) az functionapp config appsettings set -g "$RG" -n "$APP" --settings "ALARM_EMAIL=$MAIL" -o none;; *) MAIL="";; esac
fi
if [ -n "$MAIL" ]; then
  echo "   Sicherheitswarnungen an $MAIL ..."
  az monitor action-group create -g "$RG" -n rechnung-alarm --short-name rechalarm --action email mail "$MAIL" -o none 2>/dev/null || true
  AG="$(az monitor action-group show -g "$RG" -n rechnung-alarm --query id -o tsv 2>/dev/null | tr -d '\r' || true)"
  warnung() { # warnung NAME BEREICH OPERATION BESCHREIBUNG
    # direkt ueber die Azure-REST-Schnittstelle (PUT = anlegen oder aktualisieren): die CLI-Parameter von
    # "az monitor activity-log alert create" haben sich mehrfach geaendert, das hier bleibt stabil (Fix 02.12.2026)
    local body fehler
    body="$(N_SCOPE="$2" N_OP="$3" N_AG="$AG" N_TEXT="$4" python3 -c 'import os,json; print(json.dumps({"location":"Global","properties":{"enabled":True,"description":os.environ["N_TEXT"],"scopes":[os.environ["N_SCOPE"]],"condition":{"allOf":[{"field":"category","equals":"Administrative"},{"field":"operationName","equals":os.environ["N_OP"]}]},"actions":{"actionGroups":[{"actionGroupId":os.environ["N_AG"]}]}}}))')"
    if fehler="$(az rest --method put --url "https://management.azure.com/subscriptions/$SUB/resourceGroups/$RG/providers/Microsoft.Insights/activityLogAlerts/$1?api-version=2020-10-01" \
        --body "$body" -o none 2>&1)"; then WARN_OK=$((WARN_OK+1))
    else echo "   (Warnung $1 konnte nicht angelegt werden: $(printf '%s' "$fehler" | grep -v '^WARNING' | head -n 2 | tr '\n' ' ' | cut -c1-200))"; fi
  }
  WARN_OK=0
  if [ -n "$AG" ]; then
    RGID="/subscriptions/$SUB/resourceGroups/$RG"
    warnung warn-einstellungen-geaendert "$RGID" Microsoft.Web/sites/config/write "Einstellungen der Weiterleitung geaendert"
    warnung warn-einstellungen-gelesen "$RGID" Microsoft.Web/sites/config/list/action "Einstellungen (Schluessel) der Weiterleitung ausgelesen"
    warnung warn-funktion-geaendert "$RGID" Microsoft.Web/sites/write "Funktions-App geaendert"
    warnung warn-hochladen-erlaubt "$RGID" Microsoft.Web/sites/basicPublishingCredentialsPolicies/write "Hochladen mit Basis-Zugangsdaten umgestellt"
    warnung warn-speicher-schluessel "$RGID" Microsoft.Storage/storageAccounts/listKeys/action "Schluessel des Speicherkontos abgerufen"
    warnung warn-speicher-geaendert "$RGID" Microsoft.Storage/storageAccounts/write "Speicherkonto geaendert (z. B. Kopie in andere Region)"
    warnung warn-standort-regel "$RGID" Microsoft.Authorization/policyAssignments/delete "Standort-Richtlinie (nur Frankfurt) entfernt"
    warnung warn-zugriffsrechte "/subscriptions/$SUB" Microsoft.Authorization/roleAssignments/write "Neue Zugriffsrechte im Abonnement vergeben"
    echo "   $WARN_OK von 8 Warnungen aktiv."
    # Kostenwarnung (01.01.2027): meldet sich per E-Mail bei 10 (80 % und 100 %) in der Waehrung des Abos, stoppt nichts
    BUDGET="$(B_AG="$AG" B_AB="$(date -u +%Y-%m-01T00:00:00Z)" python3 -c 'import os,json
n=lambda p:{"enabled":True,"operator":"GreaterThanOrEqualTo","threshold":p,"contactEmails":[],"contactGroups":[os.environ["B_AG"]]}
print(json.dumps({"properties":{"category":"Cost","amount":10,"timeGrain":"Monthly","timePeriod":{"startDate":os.environ["B_AB"]},"notifications":{"ab80":n(80),"ab100":n(100)}}}))')"
    if az rest --method get --url "https://management.azure.com$RGID/providers/Microsoft.Consumption/budgets/rechnung-kosten?api-version=2023-05-01" -o none 2>/dev/null; then echo "   Kostenwarnung ist schon eingerichtet."
    elif fehler="$(az rest --method put --url "https://management.azure.com$RGID/providers/Microsoft.Consumption/budgets/rechnung-kosten?api-version=2023-05-01" --body "$BUDGET" -o none 2>&1)"; then echo "   Kostenwarnung bei 10 im Monat eingerichtet."
    else echo "   (Kostenwarnung konnte nicht angelegt werden: $(printf '%s' "$fehler" | head -n 2 | tr '\n' ' ' | cut -c1-200))"; fi
  else
    echo "   (Warnungen konnten nicht angelegt werden - Microsoft.Insights evtl. noch nicht freigeschaltet; Skript spaeter erneut ausfuehren)"
  fi
fi

echo "6/6 Selbsttest ..."
OK=""
for i in $(seq 1 20); do
  ANTWORT="$(curl -s -m 30 -X POST -H "Origin: ${HERKUNFT%%,*}" -H 'Content-Type: application/json' -d '{}' "$URL/v3/_version" || true)"
  # erst fertig, wenn der NEUE Code laeuft (Code-Stand aus diesem Skript), nicht nur irgendeine Version 7
  if echo "$ANTWORT" | grep -q '"weiterleitung":7' && echo "$ANTWORT" | grep -q "\"code\":\"$CODE_STAND\""; then OK=1; break; fi
  if echo "$ANTWORT" | grep -q '"weiterleitung":7'; then OK=alt; fi
  sleep 10
done
if [ "$OK" = "alt" ]; then OK=""; fi

echo
echo "=================================================================="
if [ -n "$OK" ]; then
  echo " FERTIG - die Weiterleitung laeuft mit dem neuen Stand ($CODE_STAND)."
  echo " Das Update ist angekommen. In der App zeigt Einstellungen > Verbindungen pruefen dasselbe."
else
  echo " Eingerichtet, aber die Weiterleitung meldet den neuen Stand ($CODE_STAND) noch nicht."
  echo " (Manchmal braucht Azure ein paar Minuten - in der App spaeter unter"
  echo "  Einstellungen > Verbindungen pruefen nachsehen, ob \"Azure-Update angekommen\" erscheint.)"
fi
echo
# eine Zeile fuer die App: Adresse mit Zugangscode (die App trennt beides selbst)
CODE_ZEILE="${NEUER_CODE:-${CODES%%,*}}"
echo " Diese EINE Zeile in der App eintragen (Adresse mit Zugangscode):"
echo
echo "   $URL#$CODE_ZEILE"
echo
# Wunsch: den Statistik-Schluessel jedes Mal mit ausgeben (fuer die Betreiber-Statistik in der App)
# Seit 25.12.2026 nur noch, wenn er neu ist oder gerade umgestellt wurde: Danach kennt ihn der Server selbst nicht mehr
STAT_ZEIGEN="${STAT_NEU:-}"
if [ -z "$STAT_ZEIGEN" ]; then echo " Statistik-Schluessel: unveraendert, der Server kennt nur seine Pruefsumme. Verloren? Skript neu starten und bei"; echo " „Schluessel aendern“ einen neuen erzeugen."; echo
else
  echo " Statistik-Schluessel fuer die Betreiber-Konsole (nur fuer dich, gut aufheben):"
  echo "   $STAT_ZEIGEN"
  echo "   Einzugeben beim ersten Oeffnen der Konsole. Bitte jetzt sicher aufheben: Er wird nicht noch einmal angezeigt."
  echo
fi
echo " Weitere Freischaltcodes: in der Konsole unter Codes erzeugen."
echo "=================================================================="
}
haupt "$@"
