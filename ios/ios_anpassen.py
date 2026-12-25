#!/usr/bin/env python3
"""Passt das von `npx cap add ios` erzeugte Xcode-Projekt für Rutavia an. Darf mehrfach laufen (idempotent).
Aufruf: python3 ios_anpassen.py      (läuft auch auf Linux; im GitHub-Workflow nach `cap sync` noch einmal zur Sicherheit)

Was passiert:
 - Info.plist: Erlaubnistexte (Fotos lesen, Fotos sichern, Kamera, Mikrofon), Export-Compliance (nur HTTPS → keine Verschlüsselungs-Meldung),
   URL-Schema rutavia:// , nur Hochformat, arm64, Sprachen de/en/es.
 - de/en/es.lproj/InfoPlist.strings: Erlaubnistexte übersetzt (DE/EN/ES, ehrlich formuliert).
 - PrivacyInfo.xcprivacy: Privacy Manifest der App (keine Werbung/Tracking; erhobene Daten; Required-Reason-APIs der App selbst: keine).
 - App.entitlements: Push (aps-environment). Wird bei automatischer Signierung mit dem App-Store-Profil auf „production“ gesetzt.
 - AppDelegate.swift: APNs-Token an Capacitor weiterreichen (Pflicht für @capacitor/push-notifications).
 - project.pbxproj: neue Dateien eintragen, nur iPhone (TARGETED_DEVICE_FAMILY=1), CODE_SIGN_ENTITLEMENTS, Regionen de/es.
"""
import os, re, sys, plistlib
HIER = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HIER, 'ios/App/App'); PBX = os.path.join(HIER, 'ios/App/App.xcodeproj/project.pbxproj')
if not os.path.isfile(PBX): sys.exit('FEHLER: ios/ fehlt – erst `npx cap add ios`')

TEXTE = {  # Schlüssel → {Sprache: Text}
 'NSPhotoLibraryUsageDescription': {
  'en': 'Rutavia looks at where and when your photos and videos were taken to create your trips automatically. Imported photos stay on your iPhone and are only uploaded if you use cloud backup (account) or share something.',
  'de': 'Rutavia schaut, wo und wann deine Fotos und Videos aufgenommen wurden, und legt so deine Reisen automatisch an. Importierte Fotos bleiben auf deinem iPhone und werden nur hochgeladen, wenn du die Cloud-Sicherung (Konto) nutzt oder etwas teilst.',
  'es': 'Rutavia mira dónde y cuándo se hicieron tus fotos y vídeos para crear tus viajes automáticamente. Las fotos importadas se quedan en tu iPhone y solo se suben si usas la copia en la nube (cuenta) o compartes algo.'},
 'NSPhotoLibraryAddUsageDescription': {
  'en': 'So you can save your trip videos and images from Rutavia to your Photos.',
  'de': 'Damit du deine Reise-Videos und Bilder aus Rutavia in deinen Fotos sichern kannst.',
  'es': 'Para que puedas guardar en Fotos tus vídeos e imágenes de viaje de Rutavia.'},
 'NSCameraUsageDescription': {
  'en': 'So you can take a photo for your trips and travel moments right in the app.',
  'de': 'Damit du für deine Reisen und Reise-Momente direkt in der App ein Foto aufnehmen kannst.',
  'es': 'Para que puedas hacer una foto para tus viajes y momentos directamente en la app.'},
 'NSMicrophoneUsageDescription': {
  'en': 'So that sound is recorded when you film a video for your trip.',
  'de': 'Damit beim Filmen eines Videos für deine Reise auch der Ton aufgenommen wird.',
  'es': 'Para que se grabe el sonido cuando grabas un vídeo para tu viaje.'},
}

# ---------- Info.plist ----------
p = os.path.join(APP, 'Info.plist'); info = plistlib.load(open(p, 'rb'))
for k, t in TEXTE.items(): info[k] = t['en']
info['ITSAppUsesNonExemptEncryption'] = False          # nur HTTPS/Standard-Verschlüsselung von iOS
info['CFBundleLocalizations'] = ['de', 'en', 'es']
info['CFBundleDevelopmentRegion'] = 'en'
info['CFBundleDisplayName'] = 'Rutavia'
info['UIRequiredDeviceCapabilities'] = ['arm64']
info['UISupportedInterfaceOrientations'] = ['UIInterfaceOrientationPortrait']
info.pop('UISupportedInterfaceOrientations~ipad', None)
info['UIStatusBarStyle'] = 'UIStatusBarStyleLightContent'
info['CFBundleURLTypes'] = [{'CFBundleURLName': 'com.rutavia.app', 'CFBundleURLSchemes': ['rutavia']}]
info['PHPhotoLibraryPreventAutomaticLimitedAccessAlert'] = True   # kein automatischer iOS-Hinweis; die App bietet „Weitere Fotos freigeben“ selbst an
plistlib.dump(info, open(p, 'wb'), sort_keys=False)

# ---------- InfoPlist.strings ----------
for l in ('de', 'en', 'es'):
    d = os.path.join(APP, l + '.lproj'); os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, 'InfoPlist.strings'), 'w', encoding='utf-8') as f:
        f.write('/* Rutavia – Erlaubnistexte (' + l + '), erzeugt von ios_anpassen.py */\n')
        f.write('"CFBundleDisplayName" = "Rutavia";\n')
        for k, t in TEXTE.items(): f.write('"%s" = "%s";\n' % (k, t[l].replace('"', '\\"')))

# ---------- PrivacyInfo.xcprivacy ----------
def typ(t, zwecke, verknuepft=True):
    return {'NSPrivacyCollectedDataType': t, 'NSPrivacyCollectedDataTypeLinked': verknuepft,
            'NSPrivacyCollectedDataTypeTracking': False, 'NSPrivacyCollectedDataTypePurposes': zwecke}
F = 'NSPrivacyCollectedDataTypePurposeAppFunctionality'
priv = {
 'NSPrivacyTracking': False,
 'NSPrivacyTrackingDomains': [],
 # Nur mit Konto (freiwillig): E-Mail, Name, Nutzer-ID, Fotos/Videos (Sicherung, Storys, Feed, Zeitkapsel), Orte der Reisen, Freunde-Inhalte.
 # Anonyme Zählung (abschaltbar): Produkt-Interaktion, nicht mit Person verknüpft.
 'NSPrivacyCollectedDataTypes': [
   typ('NSPrivacyCollectedDataTypeEmailAddress', [F]),
   typ('NSPrivacyCollectedDataTypeName', [F]),
   typ('NSPrivacyCollectedDataTypeUserID', [F]),
   typ('NSPrivacyCollectedDataTypePhotosorVideos', [F]),
   typ('NSPrivacyCollectedDataTypePreciseLocation', [F]),
   typ('NSPrivacyCollectedDataTypeOtherUserContent', [F]),
   typ('NSPrivacyCollectedDataTypeProductInteraction', ['NSPrivacyCollectedDataTypePurposeAnalytics'], False),
 ],
 # Required-Reason-APIs: Der eigene Code (App + RutaviaNative) nutzt keine (keine Datei-Zeitstempel, kein UserDefaults,
 # keine Systemlaufzeit, kein freier Speicherplatz). Capacitor und die Plugins bringen eigene PrivacyInfo-Dateien mit.
 'NSPrivacyAccessedAPITypes': [],
}
plistlib.dump(priv, open(os.path.join(APP, 'PrivacyInfo.xcprivacy'), 'wb'), sort_keys=False)

# ---------- Entitlements ----------
plistlib.dump({'aps-environment': 'development'}, open(os.path.join(APP, 'App.entitlements'), 'wb'))

# ---------- AppDelegate: APNs-Token an Capacitor ----------
p = os.path.join(APP, 'AppDelegate.swift'); s = open(p, encoding='utf-8').read()
if 'capacitorDidRegisterForRemoteNotifications' not in s:
    i = s.rindex('}')
    s = s[:i] + '''
    // Push (APNs): Token/Fehler an @capacitor/push-notifications weiterreichen
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }
''' + s[i:]
    open(p, 'w', encoding='utf-8').write(s)

# ---------- project.pbxproj ----------
s = open(PBX, encoding='utf-8').read()
def einmal(alt, neu):
    global s
    if s.count(alt) != 1: sys.exit(f'FEHLER pbxproj: {s.count(alt)}x gefunden: {alt[:70]}')
    s = s.replace(alt, neu)
ID = dict(priv_ref='A1B2C3D4E5F6000000000001', priv_bf='A1B2C3D4E5F6000000000002', ent_ref='A1B2C3D4E5F6000000000003',
          str_grp='A1B2C3D4E5F6000000000004', str_bf='A1B2C3D4E5F6000000000005',
          str_de='A1B2C3D4E5F6000000000006', str_en='A1B2C3D4E5F6000000000007', str_es='A1B2C3D4E5F6000000000008')
if ID['priv_ref'] not in s:
    einmal('/* End PBXBuildFile section */',
        f'\t\t{ID["priv_bf"]} /* PrivacyInfo.xcprivacy in Resources */ = {{isa = PBXBuildFile; fileRef = {ID["priv_ref"]} /* PrivacyInfo.xcprivacy */; }};\n'
        f'\t\t{ID["str_bf"]} /* InfoPlist.strings in Resources */ = {{isa = PBXBuildFile; fileRef = {ID["str_grp"]} /* InfoPlist.strings */; }};\n'
        '/* End PBXBuildFile section */')
    einmal('/* End PBXFileReference section */',
        f'\t\t{ID["priv_ref"]} /* PrivacyInfo.xcprivacy */ = {{isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = "<group>"; }};\n'
        f'\t\t{ID["ent_ref"]} /* App.entitlements */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.entitlements; path = App.entitlements; sourceTree = "<group>"; }};\n'
        f'\t\t{ID["str_de"]} /* de */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.strings; name = de; path = de.lproj/InfoPlist.strings; sourceTree = "<group>"; }};\n'
        f'\t\t{ID["str_en"]} /* en */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.strings; name = en; path = en.lproj/InfoPlist.strings; sourceTree = "<group>"; }};\n'
        f'\t\t{ID["str_es"]} /* es */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.strings; name = es; path = es.lproj/InfoPlist.strings; sourceTree = "<group>"; }};\n'
        '/* End PBXFileReference section */')
    einmal('\t\t\t\t504EC3131FED79650016851F /* Info.plist */,\n',
        '\t\t\t\t504EC3131FED79650016851F /* Info.plist */,\n'
        f'\t\t\t\t{ID["str_grp"]} /* InfoPlist.strings */,\n\t\t\t\t{ID["priv_ref"]} /* PrivacyInfo.xcprivacy */,\n\t\t\t\t{ID["ent_ref"]} /* App.entitlements */,\n')
    einmal('\t\t\t\t2FAD9763203C412B000D30F8 /* config.xml in Resources */,\n',
        '\t\t\t\t2FAD9763203C412B000D30F8 /* config.xml in Resources */,\n'
        f'\t\t\t\t{ID["priv_bf"]} /* PrivacyInfo.xcprivacy in Resources */,\n\t\t\t\t{ID["str_bf"]} /* InfoPlist.strings in Resources */,\n')
    einmal('/* End PBXVariantGroup section */',
        f'\t\t{ID["str_grp"]} /* InfoPlist.strings */ = {{\n\t\t\tisa = PBXVariantGroup;\n\t\t\tchildren = (\n'
        f'\t\t\t\t{ID["str_de"]} /* de */,\n\t\t\t\t{ID["str_en"]} /* en */,\n\t\t\t\t{ID["str_es"]} /* es */,\n'
        '\t\t\t);\n\t\t\tname = InfoPlist.strings;\n\t\t\tsourceTree = "<group>";\n\t\t};\n/* End PBXVariantGroup section */')
    einmal('\t\t\t\ten,\n\t\t\t\tBase,\n', '\t\t\t\ten,\n\t\t\t\tBase,\n\t\t\t\tde,\n\t\t\t\tes,\n')
# Ziel-Einstellungen (beide Konfigurationen der App)
s = s.replace('TARGETED_DEVICE_FAMILY = "1,2";', 'TARGETED_DEVICE_FAMILY = 1;')
if 'CODE_SIGN_ENTITLEMENTS' not in s:
    n = s.count('INFOPLIST_FILE = App/Info.plist;')
    if n != 2: sys.exit('FEHLER pbxproj: INFOPLIST_FILE %dx' % n)
    s = s.replace('INFOPLIST_FILE = App/Info.plist;', 'CODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n\t\t\t\tINFOPLIST_FILE = App/Info.plist;')
s = s.replace('\t\t\t\tOTHER_SWIFT_FLAGS = "$(inherited) \\"-D\\" \\"COCOAPODS\\" \\"-DDEBUG\\"";\n', '\t\t\t\tOTHER_SWIFT_FLAGS = "$(inherited) \\"-DDEBUG\\"";\n')
open(PBX, 'w', encoding='utf-8').write(s)

# ---------- Geteiltes Schema „App“ (xcodebuild auf dem CI braucht es; Xcode legt es sonst nur in der Oberfläche an) ----------
SCH = os.path.join(HIER, 'ios/App/App.xcodeproj/xcshareddata/xcschemes'); os.makedirs(SCH, exist_ok=True)
REF = ('<BuildableReference BuildableIdentifier = "primary" BlueprintIdentifier = "504EC3031FED79650016851F" '
       'BuildableName = "App.app" BlueprintName = "App" ReferencedContainer = "container:App.xcodeproj"></BuildableReference>')
DBG = 'selectedDebuggerIdentifier = "Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier = "Xcode.DebuggerFoundation.Launcher.LLDB"'
open(os.path.join(SCH, 'App.xcscheme'), 'w', encoding='utf-8').write(f'''<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion = "1600" version = "1.7">
   <BuildAction parallelizeBuildables = "YES" buildImplicitDependencies = "YES">
      <BuildActionEntries>
         <BuildActionEntry buildForTesting = "YES" buildForRunning = "YES" buildForProfiling = "YES" buildForArchiving = "YES" buildForAnalyzing = "YES">
            {REF}
         </BuildActionEntry>
      </BuildActionEntries>
   </BuildAction>
   <TestAction buildConfiguration = "Debug" {DBG} shouldUseLaunchSchemeArgsEnv = "YES"></TestAction>
   <LaunchAction buildConfiguration = "Debug" {DBG} launchStyle = "0" useCustomWorkingDirectory = "NO" ignoresPersistentStateOnLaunch = "NO" debugDocumentVersioning = "YES" debugServiceExtension = "internal" allowLocationSimulation = "YES">
      <BuildableProductRunnable runnableDebuggingMode = "0">
         {REF}
      </BuildableProductRunnable>
   </LaunchAction>
   <ProfileAction buildConfiguration = "Release" shouldUseLaunchSchemeArgsEnv = "YES" savedToolIdentifier = "" useCustomWorkingDirectory = "NO" debugDocumentVersioning = "YES"></ProfileAction>
   <AnalyzeAction buildConfiguration = "Debug"></AnalyzeAction>
   <ArchiveAction buildConfiguration = "Release" revealArchiveInOrganizer = "YES"></ArchiveAction>
</Scheme>
''')

# Klammern-Gleichgewicht als einfache Prüfung
if s.count('{') != s.count('}') or s.count('(') != s.count(')'): sys.exit('FEHLER pbxproj: Klammern unausgeglichen')
print('ok ios_anpassen: Info.plist, InfoPlist.strings (de/en/es), PrivacyInfo.xcprivacy, App.entitlements, AppDelegate, project.pbxproj')
