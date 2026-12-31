# Rutavia als iPhone-App – deine Schritte (ohne Mac)

Du brauchst nur einen Browser (Handy oder PC) und dein iPhone. Den Mac stellt GitHub (kostenlos bei öffentlichem Repo).

**Wichtig:** Schlüssel, IDs und `.p8`-Dateien schickst du **nie** im Chat. Du trägst sie nur selbst bei GitHub bzw. Supabase ein.
Bewahre die zwei `.p8`-Dateien zusätzlich in einem Passwort-Manager auf. Apple lässt sie dich **nur einmal** herunterladen.

Dauer für dich: etwa 1 Stunde (wenn das Apple-Konto aktiv ist).

---

## Schritt 0: Entscheidungen (erledigt)
- **App-ID:** `com.rutavia.app` (später nicht mehr änderbar).
- **Repo:** das bestehende öffentliche Repo **Reisgold**, Ordner `ios/`. Öffentlich heißt: Mac-Bauzeit kostenlos. Im Code stehen keine Geheimnisse.
- **Nur iPhone** (kein eigenes iPad-Layout), **kein „Mit Apple anmelden“**, **Altersfreigabe 16+**.

## Schritt 1: Apple Developer (developer.apple.com › Account)
1. **Team-ID** notieren: *Membership details* › *Team ID* (10 Zeichen).
2. **App-ID anlegen:** *Certificates, Identifiers & Profiles* › *Identifiers* › **+** › *App IDs* › *App*
   - Description: `Rutavia` · Bundle ID: *Explicit* `com.rutavia.app`
   - Bei *Capabilities* **Push Notifications** anhaken › *Continue* › *Register*.
   - **Für das Countdown-Widget (einmalig):** *Identifiers* › **+** › **App Groups** › Description `Rutavia`, Identifier `group.com.rutavia.app` › *Register*.
     Dann *Identifiers* › `com.rutavia.app` › **App Groups** anhaken › *Configure* › `group.com.rutavia.app` wählen › *Save*.
     Die zweite ID `com.rutavia.app.widget` legt der Build beim ersten TestFlight-Lauf selbst an (mit App Groups eingeschaltet).
     Danach dort ebenfalls *App Groups* › *Configure* › `group.com.rutavia.app` wählen › *Save* (Apple lässt diese Zuordnung nur von Hand zu).
     Erst dann den TestFlight-Lauf noch einmal starten.
3. **Push-Schlüssel (für Mitteilungen):** *Keys* › **+** › Name `Rutavia Push` › **Apple Push Notifications service (APNs)** anhaken
   › *Configure*: Environment **Sandbox & Production** › *Continue* › *Register* › **Download** (Datei `AuthKey_XXXXXXXXXX.p8`).
   **Key ID** notieren.

## Schritt 2: App Store Connect (appstoreconnect.apple.com)
4. **App anlegen:** *Apps* › **+** › *Neue App*: Plattform iOS · Name `Rutavia` (wenn vergeben: sag Bescheid) · Primärsprache Deutsch
   · Bundle-ID `com.rutavia.app` · SKU `rutavia-ios` · Zugriff: Vollständig.
5. **API-Schlüssel für GitHub:** *Benutzer und Zugriff* › *Integrationen* › *App Store Connect API* › *Team-Schlüssel*
   (beim ersten Mal „Zugriff anfordern“) › **+** › Name `GitHub Build` · Zugriff **Admin** › *Generieren*.
   - **Issuer ID** (steht oben) und **Key ID** notieren, dann *API-Schlüssel laden* (zweite `.p8`-Datei).
   - Warum Admin: Nur damit darf der Build bei jedem Lauf selbst ein Verteilungs-Zertifikat erstellen und danach wieder löschen.

## Schritt 3: GitHub
6. Im Repo **Reisgold**: *Settings* › *Secrets and variables* › *Actions* › *New repository secret*. Diese 4 anlegen:

| Name | Was du einträgst |
|---|---|
| `ASC_KEY_ID` | Key ID aus Schritt 5 |
| `ASC_ISSUER_ID` | Issuer ID aus Schritt 5 |
| `ASC_KEY_P8` | Den **ganzen Text** der `.p8`-Datei aus Schritt 5. Mit einem Texteditor öffnen und alles kopieren, auch die Zeilen `-----BEGIN PRIVATE KEY-----` und `-----END …`. |
| `APPLE_TEAM_ID` | Team-ID aus Schritt 1 |

Schon **vor** Schritt 1–5 läuft: Bei jeder Änderung in `ios/` baut GitHub die App automatisch für den Simulator.
So sehen wir früh, ob alles kompiliert. Dafür brauchst du noch kein Apple-Konto. Ohne die 4 Secrets wird nur der TestFlight-Teil übersprungen.

## Schritt 4: Supabase (für Mitteilungen aufs iPhone, erst nach Freigabe)
7. Supabase › *Edge Functions* › *Secrets* › diese 4 anlegen:
   `APNS_KEY_P8` (ganzer Text der Push-`.p8` aus Schritt 3), `APNS_KEY_ID` (Key ID aus Schritt 3), `APNS_TEAM_ID` (Team-ID), `APNS_BUNDLE_ID` = `com.rutavia.app`.
   Danach spielt der Hauptagent den Push-Teil (SQL + Edge Function) ein (nach Abnahme durch die Testerin und deinem OK).

## Schritt 5: Ersten Test-Build starten
8. GitHub › Repo Reisgold › *Actions* › **iOS** › *Run workflow* › Version `1.0.0` › *Run*. Dauer etwa 20–40 Minuten.
   Klappt etwas nicht, schick einen Screenshot der **roten Zeile**. Keine Schlüssel mitschicken.
9. iPhone: App **TestFlight** aus dem App Store laden. In App Store Connect › *TestFlight* › *Interne Tests* › **+** › dich selbst hinzufügen.
    Du bekommst eine Mail › *In TestFlight öffnen* › installieren.

## Schritt 6: Auf dem iPhone testen (Checkliste)
- [ ] Start: Logo, keine weißen Ränder, nichts unter der Uhr oder dem Home-Balken versteckt
- [ ] *Alle Urlaubsfotos importieren* › Zugriff „Alle Fotos“ › Reisen werden gefunden (mit Ort!) › Anlegen
- [ ] Noch einmal mit „Ausgewählte Fotos“ (in den iPhone-Einstellungen › Rutavia › Fotos umstellen)
- [ ] Rendering- oder Flugrouten-Video erstellen › *Teilen* (Share-Sheet) und *Speichern* (landet in Fotos?)
- [ ] Mitteilungen einschalten › *Testen* (erst nach Schritt 4)
- [ ] Vom linken Rand nach rechts wischen schließt Blätter/Seiten
- [ ] Moment mit Kamera aufnehmen · Ticket (PDF) öffnen · Sicherung exportieren
- [ ] Countdown-Widget: Homescreen lange drücken › **+** › *Rutavia* › klein und mittel hinzufügen (zeigt „Kenia · 222 Tage bis zur Reise“, unterwegs „Tag 4 von 17“, ohne Reise „Plane deine nächste Reise“). Sperrbildschirm: lange drücken › *Anpassen* › Widget hinzufügen. Antippen öffnet Planen.
- [ ] In Safari `rutavia://check` eingeben › Screenshot vom **App-Check** an uns

## Später, für die Veröffentlichung (wir bereiten vor, du trägst ein)
- Screenshots (iPhone 6,9 Zoll), Beschreibung, Stichwörter (DE/EN/ES)
- **Support-URL** und **Datenschutz-URL** (Webseiten, brauchen deine Kontaktdaten: nur mit deinem OK online)
- **Test-Konto für Apple** (E-Mail + Passwort) für die Prüfung. Legst du selbst an und trägst es nur in App Store Connect ein.
- Fragebogen Altersfreigabe: **16+** (passend zu „Ab 16 Jahren“ in der App) und App-Datenschutz-Angaben (Vorlage in `ios/README.md`)
- Name prüfen: „Rutavia“ bei DPMA/TMview und im App Store
