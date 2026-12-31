# Rutavia – iOS-App

Die iPhone-App ist die PWA aus diesem Repo (Repo-Wurzel), verpackt mit **Capacitor 9** und **Swift Package Manager**
(kein CocoaPods). Die Web-App wird beim Bauen aus der Repo-Wurzel gebündelt (offline, keine Remote-URL).
Die PWA selbst bleibt unverändert: Alle nativen Teile hängen an `NAT = Capacitor.isNativePlatform()`.

## Feste Eckdaten
| | |
|---|---|
| App-ID (Bundle-ID) | `com.rutavia.app` |
| Geräte | nur iPhone (`TARGETED_DEVICE_FAMILY = 1`), nur Hochformat, ab iOS 16 |
| Anmeldung | E-Mail + Passwort (Supabase). **Kein „Mit Apple anmelden“** – nicht nötig, weil es keinen Google-/Facebook-Login gibt (Richtlinie 4.8). |
| Altersfreigabe | **16+** (passt zu „Ab 16 Jahren“ in der App) |
| Export-Compliance | `ITSAppUsesNonExemptEncryption = false` (nur HTTPS über iOS) |

## Aufbau
| Ordner/Datei | Inhalt |
|---|---|
| `package.json`, `capacitor.config.json` | Capacitor-Projekt (Plugins: App, Haptics, Push, Share, Splash, Status-Bar, eigenes Plugin) |
| `web/baue_www.py` | baut `www/` = PWA aus der Repo-Wurzel + `capacitor.js` + `web/nativ.js` + Texte `web/tr_ios.tsv`. Bricht laut ab, wenn ein Einbau-Anker in `app.js`/`index.html`/`i18n.js` fehlt. |
| `ios/` | Xcode-Projekt (von `npx cap add ios` erzeugt, von `ios_anpassen.py` angepasst) |
| `ios_anpassen.py` | idempotent: Info.plist, Erlaubnistexte DE/EN/ES, Privacy Manifest, Push- + App-Group-Entitlement, AppDelegate, Schema, pbxproj, Widget-Ziel |
| `plugins/rutavia-native/` | eigenes Swift-Plugin: Mediathek (PhotoKit) mit Ort/Datum, in Fotos sichern, Datei-Häppchen, Randwisch, Einstellungen öffnen, `setWidgetData` (Countdown-Widget) |
| `ios/App/RutaviaWidget/` | Countdown-Widget (WidgetKit, Ziel `RutaviaWidget`, `com.rutavia.app.widget`): klein, mittel, Sperrbildschirm. Daten aus der App Group `group.com.rutavia.app` (nur Titel/Orte/Daten der nächsten Reisen), Tippen → `rutavia://planen`. Info.plist/Entitlements/Privacy Manifest + pbxproj-Ziel erzeugt `ios_anpassen.py`. |
| `resources/` | Icon und Splash aus dem Logo (`mach_icons.py`, dann `npx @capacitor/assets generate --ios`) |
| `fastlane/` | Signieren + TestFlight-Upload (Wegwerf-Zertifikat je Lauf, wird danach gelöscht) |
| `test/` | `test_nativ.cjs`: Web-Schicht in Chrome, einmal als Web-Seite, einmal mit nachgebauter nativer Seite |
| `../.github/workflows/ios.yml` | Build ohne eigenen Mac (siehe unten) |

Erzeugt und **nicht** im Repo: `node_modules/`, `www/`, `ios/App/App/public/`, generierte Capacitor-Konfiguration, Build-Ordner (siehe `.gitignore`).

## Build ohne Mac (GitHub Actions, `.github/workflows/ios.yml`)
1. **pruefen** (Linux) – bei Änderungen in `ios/**` und an `app.js`/`index.html`/`i18n.js`: Web-Inhalt bauen, `cap sync`, anpassen, `test_nativ.cjs`.
2. **simulator** (macOS) – nur bei Änderungen in `ios/**` (oder am Workflow) und bei „Run workflow“: kompiliert für den Simulator, **ohne** Apple-Konto.
3. **testflight** (macOS) – nur über „Run workflow“ **und** nur, wenn die Secrets `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `APPLE_TEAM_ID` gesetzt sind. Fehlen sie, wird der Job übersprungen (Hinweis in der Zusammenfassung).

Der Pages-Auftritt (Deploy aus dem Branch `main`) ist davon unabhängig. Dieser Ordner wird dort mit ausgeliefert, enthält aber nur öffentlichen Code und keine Geheimnisse.

## Lokal (Linux reicht bis auf den Swift-Build)
```
cd ios && npm ci                       # Node ≥ 24
python3 web/baue_www.py                # Quelle: Repo-Wurzel → ios/www
npx cap sync ios && python3 ios_anpassen.py
node test/test_nativ.cjs [port]        # Standard-Port 8961
```

## App-Store-Notizen (für den Store-Eintrag)
- **Altersfreigabe 16+.** Fragebogen: nutzergenerierte Inhalte ja (nur unter Freunden, Melden/Blockieren vorhanden), keine Kommentare, kein offener Chat.
- **Kein Sign in with Apple** (nur E-Mail-Konto, kein Drittanbieter-Login).
- **Nur iPhone**: keine iPad-Screenshots nötig.
- Konto löschen in der App: Einstellungen › Konto löschen.
- App-Datenschutz-Angaben wie im Privacy Manifest (`ios/App/App/PrivacyInfo.xcprivacy`): kein Tracking; E-Mail, Name, User-ID, Fotos/Videos, genauer Ort, Nutzerinhalte (App-Funktion, verknüpft); Produkt-Interaktion (Analyse, nicht verknüpft).
- Vor der Einreichung nötig: Support-URL, Datenschutz-URL, Test-Konto für die Prüfung (nur in App Store Connect eintragen, nie ins Repo).
