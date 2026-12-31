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
 - Countdown-Widget: Ziel „RutaviaWidget“ (WidgetKit-Extension, com.rutavia.app.widget) mit Info.plist, Entitlements, Privacy Manifest,
   eingebettet in die App („Embed Foundation Extensions“). Quelltext: ios/App/RutaviaWidget/RutaviaWidget.swift (liegt im Repo).
   Datenübergabe über die App Group group.com.rutavia.app (App + Widget), UserDefaults-Grund 1C8F.1 in beiden Privacy Manifests.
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
GRUPPE = 'group.com.rutavia.app'
UD_GRUND = {'NSPrivacyAccessedAPIType': 'NSPrivacyAccessedAPICategoryUserDefaults', 'NSPrivacyAccessedAPITypeReasons': ['1C8F.1']}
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
 # Required-Reason-APIs des eigenen Codes: nur UserDefaults der App Group (RutaviaNative.setWidgetData → Countdown-Widget), Grund 1C8F.1.
 # Keine Datei-Zeitstempel, keine Systemlaufzeit, kein freier Speicherplatz. Capacitor und die Plugins bringen eigene PrivacyInfo-Dateien mit.
 'NSPrivacyAccessedAPITypes': [UD_GRUND],
}
plistlib.dump(priv, open(os.path.join(APP, 'PrivacyInfo.xcprivacy'), 'wb'), sort_keys=False)

# ---------- Entitlements ----------
plistlib.dump({'aps-environment': 'development', 'com.apple.security.application-groups': [GRUPPE]}, open(os.path.join(APP, 'App.entitlements'), 'wb'))

# ---------- Countdown-Widget: Dateien des Ziels RutaviaWidget ----------
WID = os.path.join(HIER, 'ios/App/RutaviaWidget')
if not os.path.isfile(os.path.join(WID, 'RutaviaWidget.swift')): sys.exit('FEHLER: ios/App/RutaviaWidget/RutaviaWidget.swift fehlt')
plistlib.dump({
 'CFBundleDevelopmentRegion': 'en',
 'CFBundleDisplayName': 'Rutavia',
 'CFBundleExecutable': '$(EXECUTABLE_NAME)',
 'CFBundleIdentifier': '$(PRODUCT_BUNDLE_IDENTIFIER)',
 'CFBundleInfoDictionaryVersion': '6.0',
 'CFBundleName': '$(PRODUCT_NAME)',
 'CFBundlePackageType': '$(PRODUCT_BUNDLE_PACKAGE_TYPE)',
 'CFBundleShortVersionString': '$(MARKETING_VERSION)',
 'CFBundleVersion': '$(CURRENT_PROJECT_VERSION)',
 'NSExtension': {'NSExtensionPointIdentifier': 'com.apple.widgetkit-extension'},
}, open(os.path.join(WID, 'Info.plist'), 'wb'), sort_keys=False)
plistlib.dump({'com.apple.security.application-groups': [GRUPPE]}, open(os.path.join(WID, 'RutaviaWidget.entitlements'), 'wb'))
# Widget erhebt keine Daten und sendet nichts; liest nur die App-Group-UserDefaults (1C8F.1)
plistlib.dump({'NSPrivacyTracking': False, 'NSPrivacyTrackingDomains': [], 'NSPrivacyCollectedDataTypes': [], 'NSPrivacyAccessedAPITypes': [UD_GRUND]},
              open(os.path.join(WID, 'PrivacyInfo.xcprivacy'), 'wb'), sort_keys=False)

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
# ---------- Countdown-Widget: Ziel RutaviaWidget im pbxproj (feste IDs → idempotent) ----------
W = {k: 'A1B2C3D4E5F60000000000%02X' % (0x10 + i) for i, k in enumerate(
     'swift_ref swift_bf plist_ref ent_ref priv_ref priv_bf appex_ref appex_bf grp ziel src fw res dbg rel liste proxy dep embed'.split())}
PROJ, APPZIEL = '504EC2FC1FED79650016851F', '504EC3031FED79650016851F'
if W['ziel'] not in s:
    def wset(dbg):
        return ('\t\t\tbuildSettings = {\n'
                '\t\t\t\tAPPLICATION_EXTENSION_API_ONLY = YES;\n'
                '\t\t\t\tCODE_SIGN_ENTITLEMENTS = RutaviaWidget/RutaviaWidget.entitlements;\n'
                '\t\t\t\tCODE_SIGN_STYLE = Automatic;\n'
                '\t\t\t\tCURRENT_PROJECT_VERSION = 1;\n'
                '\t\t\t\tINFOPLIST_FILE = RutaviaWidget/Info.plist;\n'
                '\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = 16.0;\n'
                '\t\t\t\tLD_RUNPATH_SEARCH_PATHS = (\n\t\t\t\t\t"$(inherited)",\n\t\t\t\t\t"@executable_path/Frameworks",\n\t\t\t\t\t"@executable_path/../../Frameworks",\n\t\t\t\t);\n'
                '\t\t\t\tMARKETING_VERSION = 1.0;\n'
                '\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = com.rutavia.app.widget;\n'
                '\t\t\t\tPRODUCT_NAME = "$(TARGET_NAME)";\n'
                '\t\t\t\tSKIP_INSTALL = YES;\n'
                f'\t\t\t\tSWIFT_ACTIVE_COMPILATION_CONDITIONS = {"DEBUG" if dbg else chr(34) + chr(34)};\n'
                '\t\t\t\tSWIFT_VERSION = 5.0;\n'
                '\t\t\t\tTARGETED_DEVICE_FAMILY = 1;\n'
                '\t\t\t};\n')
    einmal('/* End PBXBuildFile section */',
        f'\t\t{W["swift_bf"]} /* RutaviaWidget.swift in Sources */ = {{isa = PBXBuildFile; fileRef = {W["swift_ref"]} /* RutaviaWidget.swift */; }};\n'
        f'\t\t{W["priv_bf"]} /* PrivacyInfo.xcprivacy in Resources */ = {{isa = PBXBuildFile; fileRef = {W["priv_ref"]} /* PrivacyInfo.xcprivacy */; }};\n'
        f'\t\t{W["appex_bf"]} /* RutaviaWidget.appex in Embed Foundation Extensions */ = {{isa = PBXBuildFile; fileRef = {W["appex_ref"]} /* RutaviaWidget.appex */; settings = {{ATTRIBUTES = (RemoveHeadersOnCopy, ); }}; }};\n'
        '/* End PBXBuildFile section */\n\n'
        '/* Begin PBXContainerItemProxy section */\n'
        f'\t\t{W["proxy"]} /* PBXContainerItemProxy */ = {{\n\t\t\tisa = PBXContainerItemProxy;\n\t\t\tcontainerPortal = {PROJ} /* Project object */;\n'
        f'\t\t\tproxyType = 1;\n\t\t\tremoteGlobalIDString = {W["ziel"]};\n\t\t\tremoteInfo = RutaviaWidget;\n\t\t}};\n'
        '/* End PBXContainerItemProxy section */\n\n'
        '/* Begin PBXCopyFilesBuildPhase section */\n'
        f'\t\t{W["embed"]} /* Embed Foundation Extensions */ = {{\n\t\t\tisa = PBXCopyFilesBuildPhase;\n\t\t\tbuildActionMask = 2147483647;\n\t\t\tdstPath = "";\n\t\t\tdstSubfolderSpec = 13;\n'
        f'\t\t\tfiles = (\n\t\t\t\t{W["appex_bf"]} /* RutaviaWidget.appex in Embed Foundation Extensions */,\n\t\t\t);\n'
        '\t\t\tname = "Embed Foundation Extensions";\n\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t};\n'
        '/* End PBXCopyFilesBuildPhase section */')
    einmal('/* End PBXFileReference section */',
        f'\t\t{W["swift_ref"]} /* RutaviaWidget.swift */ = {{isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = RutaviaWidget.swift; sourceTree = "<group>"; }};\n'
        f'\t\t{W["plist_ref"]} /* Info.plist */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = Info.plist; sourceTree = "<group>"; }};\n'
        f'\t\t{W["ent_ref"]} /* RutaviaWidget.entitlements */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.entitlements; path = RutaviaWidget.entitlements; sourceTree = "<group>"; }};\n'
        f'\t\t{W["priv_ref"]} /* PrivacyInfo.xcprivacy */ = {{isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = "<group>"; }};\n'
        f'\t\t{W["appex_ref"]} /* RutaviaWidget.appex */ = {{isa = PBXFileReference; explicitFileType = "wrapper.app-extension"; includeInIndex = 0; path = RutaviaWidget.appex; sourceTree = BUILT_PRODUCTS_DIR; }};\n'
        '/* End PBXFileReference section */')
    einmal('/* End PBXFrameworksBuildPhase section */',
        f'\t\t{W["fw"]} /* Frameworks */ = {{\n\t\t\tisa = PBXFrameworksBuildPhase;\n\t\t\tbuildActionMask = 2147483647;\n\t\t\tfiles = (\n\t\t\t);\n\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t}};\n'
        '/* End PBXFrameworksBuildPhase section */')
    # Gruppen: Hauptgruppe + Produkte
    einmal('\t\t\t\t504EC3061FED79650016851F /* App */,\n\t\t\t\t504EC3051FED79650016851F /* Products */,\n',
        f'\t\t\t\t504EC3061FED79650016851F /* App */,\n\t\t\t\t{W["grp"]} /* RutaviaWidget */,\n\t\t\t\t504EC3051FED79650016851F /* Products */,\n')
    einmal('\t\t\t\t504EC3041FED79650016851F /* App.app */,\n',
        f'\t\t\t\t504EC3041FED79650016851F /* App.app */,\n\t\t\t\t{W["appex_ref"]} /* RutaviaWidget.appex */,\n')
    einmal('/* End PBXGroup section */',
        f'\t\t{W["grp"]} /* RutaviaWidget */ = {{\n\t\t\tisa = PBXGroup;\n\t\t\tchildren = (\n'
        f'\t\t\t\t{W["swift_ref"]} /* RutaviaWidget.swift */,\n\t\t\t\t{W["plist_ref"]} /* Info.plist */,\n'
        f'\t\t\t\t{W["ent_ref"]} /* RutaviaWidget.entitlements */,\n\t\t\t\t{W["priv_ref"]} /* PrivacyInfo.xcprivacy */,\n'
        '\t\t\t);\n\t\t\tpath = RutaviaWidget;\n\t\t\tsourceTree = "<group>";\n\t\t};\n'
        '/* End PBXGroup section */')
    # App: Widget einbetten + Abhängigkeit
    einmal('\t\t\t\t504EC3021FED79650016851F /* Resources */,\n\t\t\t);\n\t\t\tbuildRules = (\n\t\t\t);\n\t\t\tdependencies = (\n\t\t\t);\n\t\t\tname = App;',
        f'\t\t\t\t504EC3021FED79650016851F /* Resources */,\n\t\t\t\t{W["embed"]} /* Embed Foundation Extensions */,\n\t\t\t);\n\t\t\tbuildRules = (\n\t\t\t);\n'
        f'\t\t\tdependencies = (\n\t\t\t\t{W["dep"]} /* PBXTargetDependency */,\n\t\t\t);\n\t\t\tname = App;')
    einmal('/* End PBXNativeTarget section */',
        f'\t\t{W["ziel"]} /* RutaviaWidget */ = {{\n\t\t\tisa = PBXNativeTarget;\n\t\t\tbuildConfigurationList = {W["liste"]} /* Build configuration list for PBXNativeTarget "RutaviaWidget" */;\n'
        f'\t\t\tbuildPhases = (\n\t\t\t\t{W["src"]} /* Sources */,\n\t\t\t\t{W["fw"]} /* Frameworks */,\n\t\t\t\t{W["res"]} /* Resources */,\n\t\t\t);\n'
        '\t\t\tbuildRules = (\n\t\t\t);\n\t\t\tdependencies = (\n\t\t\t);\n\t\t\tname = RutaviaWidget;\n\t\t\tproductName = RutaviaWidget;\n'
        f'\t\t\tproductReference = {W["appex_ref"]} /* RutaviaWidget.appex */;\n\t\t\tproductType = "com.apple.product-type.app-extension";\n\t\t}};\n'
        '/* End PBXNativeTarget section */')
    einmal('\t\t\t\t\t\tProvisioningStyle = Automatic;\n\t\t\t\t\t};\n',
        f'\t\t\t\t\t\tProvisioningStyle = Automatic;\n\t\t\t\t\t}};\n\t\t\t\t\t{W["ziel"]} = {{\n\t\t\t\t\t\tCreatedOnToolsVersion = 16.0;\n\t\t\t\t\t}};\n')
    einmal(f'\t\t\ttargets = (\n\t\t\t\t{APPZIEL} /* App */,\n',
        f'\t\t\ttargets = (\n\t\t\t\t{APPZIEL} /* App */,\n\t\t\t\t{W["ziel"]} /* RutaviaWidget */,\n')
    einmal('/* End PBXResourcesBuildPhase section */',
        f'\t\t{W["res"]} /* Resources */ = {{\n\t\t\tisa = PBXResourcesBuildPhase;\n\t\t\tbuildActionMask = 2147483647;\n\t\t\tfiles = (\n'
        f'\t\t\t\t{W["priv_bf"]} /* PrivacyInfo.xcprivacy in Resources */,\n\t\t\t);\n\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t}};\n'
        '/* End PBXResourcesBuildPhase section */')
    einmal('/* End PBXSourcesBuildPhase section */',
        f'\t\t{W["src"]} /* Sources */ = {{\n\t\t\tisa = PBXSourcesBuildPhase;\n\t\t\tbuildActionMask = 2147483647;\n\t\t\tfiles = (\n'
        f'\t\t\t\t{W["swift_bf"]} /* RutaviaWidget.swift in Sources */,\n\t\t\t);\n\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t}};\n'
        '/* End PBXSourcesBuildPhase section */\n\n'
        '/* Begin PBXTargetDependency section */\n'
        f'\t\t{W["dep"]} /* PBXTargetDependency */ = {{\n\t\t\tisa = PBXTargetDependency;\n\t\t\ttarget = {W["ziel"]} /* RutaviaWidget */;\n\t\t\ttargetProxy = {W["proxy"]} /* PBXContainerItemProxy */;\n\t\t}};\n'
        '/* End PBXTargetDependency section */')
    einmal('/* End XCBuildConfiguration section */',
        f'\t\t{W["dbg"]} /* Debug */ = {{\n\t\t\tisa = XCBuildConfiguration;\n' + wset(True) + '\t\t\tname = Debug;\n\t\t};\n'
        f'\t\t{W["rel"]} /* Release */ = {{\n\t\t\tisa = XCBuildConfiguration;\n' + wset(False) + '\t\t\tname = Release;\n\t\t};\n'
        '/* End XCBuildConfiguration section */')
    einmal('/* End XCConfigurationList section */',
        f'\t\t{W["liste"]} /* Build configuration list for PBXNativeTarget "RutaviaWidget" */ = {{\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = (\n'
        f'\t\t\t\t{W["dbg"]} /* Debug */,\n\t\t\t\t{W["rel"]} /* Release */,\n\t\t\t);\n\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n\t\t}};\n'
        '/* End XCConfigurationList section */')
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
print('ok ios_anpassen: Info.plist, InfoPlist.strings (de/en/es), PrivacyInfo.xcprivacy, App.entitlements (Push + App Group), AppDelegate, project.pbxproj, Widget-Ziel RutaviaWidget')
