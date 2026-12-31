import Foundation
import UIKit
import Photos
import PhotosUI
import CoreLocation
import AVFoundation
import WidgetKit
import Capacitor

/// Rutavia – eigenes kleines Plugin (JS-Name „RutaviaNative“).
///
/// 1. Fotomediathek (PhotoKit): Status/Erlaubnis, Liste aller Fotos+Videos mit Datum/Ort OHNE Auswahldialog,
///    Bild/Standbild in gewünschter Größe als JPEG-Datei, „Ausgewählte Fotos“ (limited library) respektieren.
/// 2. In Fotos sichern (nur Hinzufügen, eigener Erlaubnistext) für exportierte Videos/Bilder.
/// 3. Dateien aus der Web-App in Häppchen in den Cache schreiben (für Teilen/Sichern großer Videos).
/// 4. Randwisch-Zurück: Wischen vom linken Rand meldet „randZurueck“ an die Web-App (s16-Ebenen-Stapel).
/// 5. Countdown-Widget: kleines JSON (nächste Reisen, keine sensiblen Daten) in die App Group legen + Widget neu laden.
///
/// Required-Reason-API: nur UserDefaults der App Group (Grund 1C8F.1, steht in PrivacyInfo.xcprivacy). Keine Datei-Zeitstempel, kein Speicherplatz, keine Systemlaufzeit.
@objc(RutaviaNativePlugin)
public class RutaviaNativePlugin: CAPPlugin, CAPBridgedPlugin, UIGestureRecognizerDelegate {
    public let identifier = "RutaviaNativePlugin"
    public let jsName = "RutaviaNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "fotoStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fotoErlaubnis", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fotoAuswahlAendern", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fotoListe", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fotoBild", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cacheLeeren", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dateiTeil", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "inFotosSichern", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "randZurueck", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "einstellungen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setWidgetData", returnType: CAPPluginReturnPromise)
    ]

    private let bildManager = PHCachingImageManager()
    private var randGeste: UIScreenEdgePanGestureRecognizer?
    private var cacheOrdner: URL {
        let u = FileManager.default.temporaryDirectory.appendingPathComponent("rutavia", isDirectory: true)
        try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
        return u
    }

    // MARK: - Fotomediathek: Erlaubnis

    private func statusText(_ s: PHAuthorizationStatus) -> String {
        switch s {
        case .authorized: return "voll"
        case .limited: return "begrenzt"      // Nutzer hat „Ausgewählte Fotos“ gewählt
        case .denied: return "nein"
        case .restricted: return "gesperrt"   // z. B. Bildschirmzeit/Kinderschutz
        case .notDetermined: return "offen"
        @unknown default: return "nein"
        }
    }

    @objc func fotoStatus(_ call: CAPPluginCall) {
        call.resolve(["status": statusText(PHPhotoLibrary.authorizationStatus(for: .readWrite))])
    }

    @objc func fotoErlaubnis(_ call: CAPPluginCall) {
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { s in
            call.resolve(["status": self.statusText(s)])
        }
    }

    /// Bei „Ausgewählte Fotos“: Apples Auswahl öffnen, damit der Nutzer weitere Fotos freigeben kann.
    @objc func fotoAuswahlAendern(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("kein Fenster"); return }
            if PHPhotoLibrary.authorizationStatus(for: .readWrite) == .limited {
                PHPhotoLibrary.shared().presentLimitedLibraryPicker(from: vc) { ids in
                    call.resolve(["anzahl": ids.count])
                }
            } else {
                call.resolve(["status": self.statusText(PHPhotoLibrary.authorizationStatus(for: .readWrite))])
            }
        }
    }

    // MARK: - Fotomediathek: Liste (nur Metadaten, schnell, ohne Bilddaten)

    /// Optionen: von/bis (ms seit 1970), videos (Bool, Standard true), ab (Index), max (Anzahl je Seite, Standard 3000).
    /// Antwort: { gesamt, ab, liste: [{ id, t, lat?, lon?, video, dauer?, w, h, groesse }] }  – t = Aufnahmezeit in ms (UTC)
    @objc func fotoListe(_ call: CAPPluginCall) {
        let s = PHPhotoLibrary.authorizationStatus(for: .readWrite)
        guard s == .authorized || s == .limited else { call.reject("keine Erlaubnis", "ERLAUBNIS"); return }
        let mitVideos = call.getBool("videos") ?? true
        let ab = max(0, call.getInt("ab") ?? 0)
        let maxN = min(10000, max(1, call.getInt("max") ?? 3000))
        let von = call.getDouble("von"), bis = call.getDouble("bis")

        DispatchQueue.global(qos: .userInitiated).async {
            let opt = PHFetchOptions()
            opt.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: true)]
            opt.includeHiddenAssets = false
            var teile: [NSPredicate] = []
            teile.append(mitVideos
                ? NSPredicate(format: "mediaType == %d OR mediaType == %d", PHAssetMediaType.image.rawValue, PHAssetMediaType.video.rawValue)
                : NSPredicate(format: "mediaType == %d", PHAssetMediaType.image.rawValue))
            if let v = von { teile.append(NSPredicate(format: "creationDate >= %@", Date(timeIntervalSince1970: v / 1000) as NSDate)) }
            if let b = bis { teile.append(NSPredicate(format: "creationDate <= %@", Date(timeIntervalSince1970: b / 1000) as NSDate)) }
            opt.predicate = NSCompoundPredicate(andPredicateWithSubpredicates: teile)
            let r = PHAsset.fetchAssets(with: opt)
            var liste: [[String: Any]] = []
            let ende = min(r.count, ab + maxN)
            if ab < ende {
                for i in ab..<ende {
                    let a = r.object(at: i)
                    // Screenshots und Bildschirmaufnahmen sind keine Urlaubsfotos
                    if a.mediaSubtypes.contains(.photoScreenshot) { continue }
                    var o: [String: Any] = [
                        "id": a.localIdentifier,
                        "video": a.mediaType == .video,
                        "w": a.pixelWidth,
                        "h": a.pixelHeight,
                        "groesse": a.pixelWidth * a.pixelHeight
                    ]
                    if let d = a.creationDate { o["t"] = (d.timeIntervalSince1970 * 1000).rounded() }
                    if let l = a.location, CLLocationCoordinate2DIsValid(l.coordinate),
                       !(l.coordinate.latitude == 0 && l.coordinate.longitude == 0) {
                        o["lat"] = l.coordinate.latitude
                        o["lon"] = l.coordinate.longitude
                    }
                    if a.mediaType == .video { o["dauer"] = a.duration }
                    if a.isFavorite { o["fav"] = true }
                    liste.append(o)
                }
            }
            call.resolve(["gesamt": r.count, "ab": ab, "liste": liste])
        }
    }

    // MARK: - Fotomediathek: Bild/Standbild als JPEG-Datei

    /// Optionen: id, max (längste Kante in px, Standard 1600), q (JPEG-Qualität 0–1, Standard 0.82).
    /// Antwort: { pfad: "file:///…jpg", w, h }  – in der Web-App mit Capacitor.convertFileSrc(pfad) laden.
    @objc func fotoBild(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("id fehlt"); return }
        let maxPx = CGFloat(min(4096, max(64, call.getInt("max") ?? 1600)))
        let q = CGFloat(min(1, max(0.3, call.getDouble("q") ?? 0.82)))
        guard let a = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject else {
            call.reject("nicht gefunden", "WEG"); return
        }
        let ziel = cacheOrdner.appendingPathComponent(UUID().uuidString + ".jpg")
        let fertig: (UIImage?) -> Void = { img in
            guard let img = img, let data = img.jpegData(compressionQuality: q) else { call.reject("kein Bild", "BILD"); return }
            do {
                try data.write(to: ziel, options: .atomic)
                call.resolve(["pfad": ziel.absoluteString, "w": Int(img.size.width * img.scale), "h": Int(img.size.height * img.scale)])
            } catch { call.reject("schreiben", "DATEI", error) }
        }
        let w = CGFloat(a.pixelWidth), h = CGFloat(a.pixelHeight)
        let f = min(1, maxPx / max(1, max(w, h)))
        let groesse = CGSize(width: max(1, (w * f).rounded()), height: max(1, (h * f).rounded()))

        if a.mediaType == .video {
            // Standbild bei etwa 1 s (wie si15Poster in der Web-App)
            let vo = PHVideoRequestOptions()
            vo.isNetworkAccessAllowed = true   // Video liegt evtl. nur in iCloud
            vo.deliveryMode = .fastFormat
            bildManager.requestAVAsset(forVideo: a, options: vo) { av, _, _ in
                guard let av = av else { fertig(nil); return }
                let gen = AVAssetImageGenerator(asset: av)
                gen.appliesPreferredTrackTransform = true
                gen.maximumSize = groesse
                let zeit = CMTime(seconds: min(1, max(0, a.duration / 2)), preferredTimescale: 600)
                gen.generateCGImageAsynchronously(for: zeit) { cg, _, _ in
                    fertig(cg.map { UIImage(cgImage: $0) })
                }
            }
        } else {
            let io = PHImageRequestOptions()
            io.isNetworkAccessAllowed = true    // Original evtl. nur in iCloud („Speicher optimieren“)
            io.deliveryMode = .highQualityFormat
            io.resizeMode = .exact
            io.isSynchronous = false
            bildManager.requestImage(for: a, targetSize: groesse, contentMode: .aspectFit, options: io) { img, info in
                if (info?[PHImageResultIsDegradedKey] as? Bool) == true { return }
                fertig(img)
            }
        }
    }

    @objc func cacheLeeren(_ call: CAPPluginCall) {
        try? FileManager.default.removeItem(at: cacheOrdner)
        call.resolve()
    }

    // MARK: - Datei aus der Web-App schreiben (Base64 in Häppchen)

    /// Optionen: name (Dateiname), b64 (Teil, Base64), neu (Bool: Datei neu anlegen). Antwort: { pfad }
    @objc func dateiTeil(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let b64 = call.getString("b64"),
              let data = Data(base64Encoded: b64) else { call.reject("Daten fehlen"); return }
        let sauber = name.replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "..", with: "_")
        let ziel = cacheOrdner.appendingPathComponent(sauber)
        do {
            if call.getBool("neu") ?? false || !FileManager.default.fileExists(atPath: ziel.path) {
                try data.write(to: ziel, options: .atomic)
            } else {
                let h = try FileHandle(forWritingTo: ziel)
                defer { try? h.close() }
                _ = try h.seekToEnd()
                try h.write(contentsOf: data)
            }
            call.resolve(["pfad": ziel.absoluteString])
        } catch { call.reject("schreiben", "DATEI", error) }
    }

    // MARK: - In Fotos sichern (nur Hinzufügen)

    /// Optionen: pfad (file://…), video (Bool). Fragt nur „Hinzufügen“-Erlaubnis (NSPhotoLibraryAddUsageDescription).
    @objc func inFotosSichern(_ call: CAPPluginCall) {
        guard let p = call.getString("pfad"), let url = URL(string: p), url.isFileURL else { call.reject("pfad fehlt"); return }
        let video = call.getBool("video") ?? false
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { s in
            guard s == .authorized || s == .limited else { call.reject("keine Erlaubnis", "ERLAUBNIS"); return }
            PHPhotoLibrary.shared().performChanges({
                if video { PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: url) }
                else { PHAssetChangeRequest.creationRequestForAssetFromImage(atFileURL: url) }
            }) { ok, err in
                if ok { call.resolve(["ok": true]) } else { call.reject("sichern", "SICHERN", err) }
            }
        }
    }

    // MARK: - Einstellungen der App öffnen (z. B. Fotozugriff nachträglich erlauben)

    @objc func einstellungen(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let u = URL(string: UIApplication.openSettingsURLString) else { call.reject("keine URL"); return }
            UIApplication.shared.open(u) { ok in call.resolve(["ok": ok]) }
        }
    }

    // MARK: - Countdown-Widget (App Group „group.com.rutavia.app“, Schlüssel „widget“)

    /// Optionen: json (String, ≤ 16 KB). Lädt die Widgets nur neu, wenn sich der Inhalt geändert hat (spart Apples Neulade-Budget).
    @objc func setWidgetData(_ call: CAPPluginCall) {
        let json = call.getString("json") ?? ""
        guard json.utf8.count <= 16_384 else { call.reject("zu groß", "GROESSE"); return }
        guard let ud = UserDefaults(suiteName: "group.com.rutavia.app") else { call.reject("App Group fehlt", "GRUPPE"); return }
        let neu = ud.string(forKey: "widget") != json
        if neu {
            ud.set(json, forKey: "widget")
            WidgetCenter.shared.reloadAllTimelines()
        }
        call.resolve(["neu": neu])
    }

    // MARK: - Randwisch-Zurück

    /// Optionen: an (Bool). Bei Wischen vom linken Rand (> 70 pt oder schnell) kommt das Ereignis „randZurueck“.
    @objc func randZurueck(_ call: CAPPluginCall) {
        let an = call.getBool("an") ?? true
        DispatchQueue.main.async {
            guard let wv = self.bridge?.webView else { call.reject("kein WebView"); return }
            wv.allowsBackForwardNavigationGestures = false   // WebKit-Geste aus: sonst Schnappschuss-Animation + doppeltes Zurück
            if an, self.randGeste == nil {
                let g = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(self.wisch(_:)))
                g.edges = .left
                g.delegate = self
                wv.addGestureRecognizer(g)
                self.randGeste = g
            } else if !an, let g = self.randGeste {
                wv.removeGestureRecognizer(g)
                self.randGeste = nil
            }
            call.resolve(["an": self.randGeste != nil])
        }
    }

    @objc private func wisch(_ g: UIScreenEdgePanGestureRecognizer) {
        guard let v = g.view else { return }
        let dx = g.translation(in: v).x, vx = g.velocity(in: v).x
        switch g.state {
        case .changed:
            notifyListeners("randWisch", data: ["dx": dx])
        case .ended:
            let los = dx > 70 || (dx > 24 && vx > 500)
            if los { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
            notifyListeners(los ? "randZurueck" : "randWisch", data: ["dx": los ? dx : 0])
        case .cancelled, .failed:
            notifyListeners("randWisch", data: ["dx": 0])
        default: break
        }
    }

    public func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith o: UIGestureRecognizer) -> Bool { true }
}
