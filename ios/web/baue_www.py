#!/usr/bin/env python3
"""Baut den Web-Inhalt der iOS-App: ios/www = PWA aus diesem Repo (Standard: Repo-Wurzel = Ordner über ios/) + nativ.js.

Aufruf:  python3 web/baue_www.py [Quelle] [Ziel]
Danach:  npx cap sync ios   (kopiert www nach ios/App/App/public)

Änderungen gegenüber der PWA (nur in der Kopie, die PWA selbst bleibt unverändert):
 1. capacitor.js (aus @capacitor/core) vor i18n.js laden; index.html: viewport-fit=cover (Safe-Area über env()), Service Worker in der App aus.
 2. app.js: `var NAT` ganz oben; nativ.js vor „// ---- Bedienung ----“; 8 kleine Haken (Mitteilungen, Teilen-Links).
    Alle Haken prüfen NAT → im Browser verhält sich der Code genau wie vorher (lässt sich auch 1:1 in app/ übernehmen).
 3. i18n.js: Texte aus tr_ios.tsv (EN/ES).
 4. Nicht nötige Dateien weg (ANLEITUNG.txt, ZIP).
Bricht ab, wenn ein Ankerpunkt fehlt oder doppelt ist."""
import sys, os, re, json, shutil
HIER = os.path.dirname(os.path.abspath(__file__)); IOS = os.path.dirname(HIER)
QUELLE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(IOS)).rstrip('/')
ZIEL = (sys.argv[2] if len(sys.argv) > 2 else os.path.join(IOS, 'www')).rstrip('/')

def fehler(m): sys.exit('FEHLER baue_www: ' + m)
if not os.path.isfile(QUELLE + '/app.js'): fehler('Quelle ohne app.js: ' + QUELLE)
if os.path.exists(ZIEL): shutil.rmtree(ZIEL)
_ign = shutil.ignore_patterns('ANLEITUNG*.txt', '*.zip', '.DS_Store', '.git', '.github', '.nojekyll', 'README.md', 'einrichten.html', 'CNAME')
def _ignore(d, namen):
    weg = set(_ign(d, namen))
    if os.path.abspath(d) == QUELLE: weg |= {n for n in namen if n in ('ios', 'node_modules')}   # Repo-Wurzel: iOS-Projekt selbst nicht mitkopieren
    return weg
if os.path.abspath(ZIEL).startswith(QUELLE + '/') and not os.path.abspath(ZIEL).startswith(QUELLE + '/ios/'): fehler('Ziel liegt in der Quelle: ' + ZIEL)
shutil.copytree(QUELLE, ZIEL, ignore=_ignore)
core = os.path.join(IOS, 'node_modules/@capacitor/core/dist/capacitor.js')
if not os.path.isfile(core): fehler('npm install fehlt (node_modules/@capacitor/core)')
shutil.copyfile(core, ZIEL + '/capacitor.js')

s = open(ZIEL + '/app.js', encoding='utf-8').read()
h = open(ZIEL + '/index.html', encoding='utf-8').read()
ij = open(ZIEL + '/i18n.js', encoding='utf-8').read()
if 'var NAT=' in s: fehler('nativ schon eingebaut')

def rep(alt, neu, n=1):
    global s
    k = s.count(alt)
    if k != n: fehler(f'{k}x statt {n}x gefunden: {alt[:90]}')
    s = s.replace(alt, neu)

# --- app.js ---
if not s.startswith("'use strict';{"): fehler('Anfang von app.js unerwartet')
s = "'use strict';{\nvar NAT=!!(window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform());\n" + s[len("'use strict';{"):]
rep("const pushOk=()=>'serviceWorker'in navigator", "const pushOk=()=>NAT||'serviceWorker'in navigator")
rep("const istApp=()=>matchMedia('(display-mode: standalone)').matches", "const istApp=()=>NAT||matchMedia('(display-mode: standalone)').matches")
rep("async function pushSync(sub){const p=pushSt();", "async function pushSync(sub){if(NAT)return natPushSync();const p=pushSt();")
rep("async function mitAn(b){", "async function mitAn(b){if(NAT)return natPushAn(b);")
rep("async function mitAus(){", "async function mitAus(){if(NAT)return natPushAus();")
rep("location.origin+location.pathname", "webBasis()", 3)   # Einladungs-/Teilen-Links → öffentliche Web-Adresse
i = s.rfind("\n// ---- Bedienung ----\n")
if i < 0: fehler('Anker // ---- Bedienung ---- fehlt')
s = s[:i] + "\n" + open(HIER + '/nativ.js', encoding='utf-8').read() + s[i:]

# --- index.html ---
alt = '<meta name="viewport" content="width=device-width,initial-scale=1">'
if h.count(alt) != 1: fehler('viewport-Tag nicht gefunden')
h = h.replace(alt, '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">')
if h.count('<script src="i18n.js">') != 1: fehler('i18n.js-Tag nicht gefunden')
h = h.replace('<script src="i18n.js">', '<script src="capacitor.js"></script><script src="i18n.js">')
alt = "<script>if('serviceWorker'in navigator){"
if h.count(alt) != 1: fehler('Service-Worker-Anmeldung nicht gefunden')
h = h.replace(alt, "<script>if('serviceWorker'in navigator&&!(window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform())){")
CSS = """
/* iOS-App (build/ios) */
.nat-blatt h2{margin:0 0 8px}.nat-blatt p{margin:0;line-height:1.45}
.nat-check{width:100%;border-collapse:collapse;margin-top:6px;font-size:14px}.nat-check td{padding:7px 4px;border-bottom:1px solid rgba(127,127,127,.25)}.nat-check td:last-child{text-align:right}
.nat-rand{position:fixed;left:0;top:50%;z-index:2147483646;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:rgba(11,27,51,.86);color:#F7D98B;box-shadow:0 4px 18px rgba(0,0,0,.35);pointer-events:none;opacity:0;transition:opacity .15s}
html.nat{-webkit-touch-callout:none}html.nat body{overscroll-behavior:none}
"""
i = h.index('</style>'); h = h[:i] + CSS + h[i:]

# --- i18n.js: Texte EN/ES ---
m = re.search(r'const I18=(\{.*?\});\n', ij)
if not m: fehler('I18 nicht gefunden')
I = json.loads(m.group(1)); n = 0
for l in open(HIER + '/tr_ios.tsv', encoding='utf-8'):
    if not l.strip() or l.startswith('#'): continue
    c = [x.strip() for x in l.rstrip('\n').split('‖')]
    if len(c) != 3: fehler('Spalten: ' + l[:60])
    I['en'][c[0]] = c[1]; I['es'][c[0]] = c[2]; n += 1
ij = ij[:m.start(1)] + json.dumps(I, ensure_ascii=False, separators=(',', ':')) + ij[m.end(1):]

open(ZIEL + '/app.js', 'w', encoding='utf-8').write(s)
open(ZIEL + '/index.html', 'w', encoding='utf-8').write(h)
open(ZIEL + '/i18n.js', 'w', encoding='utf-8').write(ij)
print(f'ok www: {ZIEL}  (app.js {len(s)} Zeichen, Texte {n})')
