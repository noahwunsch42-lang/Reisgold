import WidgetKit
import SwiftUI

// Rutavia – Countdown-Widget (Homescreen klein/mittel + Sperrbildschirm).
// Daten: Die App (web/nativ.js → RutaviaNative.setWidgetData) legt in der App Group „group.com.rutavia.app“
// unter dem Schlüssel „widget“ ein kleines JSON ab: Sprache + die nächsten/laufenden Reisen (Titel, Orte mit Tagen, Start/Ende).
// Keine Tickets, keine Dokumente, keine Personen. Das Widget rechnet Countdown und Reisetag selbst aus,
// deshalb stimmt es auch dann, wenn die App tagelang nicht geöffnet wurde (Timeline: jeden Tag um Mitternacht).
// Tippen öffnet die App: rutavia://planen

// MARK: - Daten

struct RVOrt: Codable {
    let n: String          // Name
    let v: String?         // von (yyyy-MM-dd)
    let b: String?         // bis
}

struct RVReise: Codable {
    let t: String          // Titel, z. B. „Kenia“
    let a: String          // Start yyyy-MM-dd
    let e: String          // Ende yyyy-MM-dd
    let o: [RVOrt]?        // Orte (für „Tag 4 von 17 · Masai Mara“)
}

struct RVDaten: Codable {
    let l: String?         // Sprache de/en/es
    let r: [RVReise]
}

enum RVSpeicher {
    static let gruppe = "group.com.rutavia.app"
    static let schluessel = "widget"

    static func laden() -> RVDaten? {
        guard let s = UserDefaults(suiteName: gruppe)?.string(forKey: schluessel),
              let d = s.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(RVDaten.self, from: d)
    }
}

enum RVDatum {
    static let kal = Calendar.current

    static func tag(_ s: String) -> Date? {
        let p = s.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return kal.date(from: DateComponents(year: p[0], month: p[1], day: p[2]))
    }

    static func text(_ d: Date) -> String {
        let c = kal.dateComponents([.year, .month, .day], from: d)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    /// Ganze Kalendertage von a nach b (wie diff() in der App)
    static func tage(_ a: Date, _ b: Date) -> Int {
        kal.dateComponents([.day], from: kal.startOfDay(for: a), to: kal.startOfDay(for: b)).day ?? 0
    }
}

// MARK: - Zustand für einen Tag

enum RVZustand {
    case leer
    case bald(titel: String, tage: Int, start: Date, ende: Date)
    case unterwegs(titel: String, tag: Int, von: Int, ort: String)
}

func rvZustand(_ daten: RVDaten?, am heute: Date) -> RVZustand {
    guard let daten = daten else { return .leer }
    let h = RVDatum.kal.startOfDay(for: heute)
    let hs = RVDatum.text(h)
    var naechste: (RVReise, Date, Date)?
    for r in daten.r {
        guard let a = RVDatum.tag(r.a), let e = RVDatum.tag(r.e), e >= a else { continue }
        if a <= h && h <= e {
            let tag = RVDatum.tage(a, h) + 1, von = RVDatum.tage(a, e) + 1
            let orte = r.o ?? []
            let ort = orte.first(where: { ($0.v ?? "") <= hs && hs <= ($0.b ?? "") })
                ?? orte.last(where: { ($0.v ?? "9999") <= hs })
                ?? orte.first
            return .unterwegs(titel: r.t, tag: tag, von: von, ort: ort?.n ?? r.t)
        }
        if a > h, a < (naechste?.1 ?? .distantFuture) { naechste = (r, a, e) }
    }
    if let n = naechste { return .bald(titel: n.0.t, tage: RVDatum.tage(h, n.1), start: n.1, ende: n.2) }
    return .leer
}

// MARK: - Texte (DE/EN/ES, Sprache aus der App, sonst iPhone-Sprache)

struct RVText {
    let l: String
    init(_ sprache: String?) {
        let s = sprache ?? Locale.preferredLanguages.first ?? "de"
        l = s.hasPrefix("en") ? "en" : s.hasPrefix("es") ? "es" : "de"
    }
    private func w(_ de: String, _ en: String, _ es: String) -> String { l == "en" ? en : l == "es" ? es : de }

    var naechste: String { w("NÄCHSTE REISE", "NEXT TRIP", "PRÓXIMO VIAJE") }
    var unterwegs: String { w("UNTERWEGS", "ON THE ROAD", "DE VIAJE") }
    var wohin: String { w("Wohin geht’s?", "Where to?", "¿Adónde vamos?") }
    var plane: String { w("Plane deine nächste Reise", "Plan your next trip", "Planea tu próximo viaje") }
    var titel: String { w("Countdown", "Countdown", "Cuenta atrás") }
    var info: String { w("Tage bis zu deiner nächsten Reise – und unterwegs dein Reisetag.",
                         "Days until your next trip – and your travel day while you’re away.",
                         "Días hasta tu próximo viaje y, durante el viaje, el día en que estás.") }
    func tage(_ n: Int) -> String { n == 1 ? w("Tag", "day", "día") : w("Tage", "days", "días") }
    func bisZur(_ n: Int) -> String {
        n == 1 ? w("Tag bis zur Reise", "day to go", "día para el viaje") : w("Tage bis zur Reise", "days to go", "días para el viaje")
    }
    func morgen() -> String { w("morgen", "tomorrow", "mañana") }
    func tagVon(_ a: Int, _ b: Int) -> String { w("Tag \(a) von \(b)", "Day \(a) of \(b)", "Día \(a) de \(b)") }
    func kurzTag(_ a: Int, _ b: Int) -> String { w("Tag \(a)/\(b)", "Day \(a)/\(b)", "Día \(a)/\(b)") }
    func zeitraum(_ a: Date, _ b: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: l == "en" ? "en_GB" : l == "es" ? "es_ES" : "de_DE")
        f.setLocalizedDateFormatFromTemplate("dMMM")
        return "\(f.string(from: a)) – \(f.string(from: b))"
    }
}

// MARK: - Timeline (ein Eintrag je Mitternacht, 14 Tage im Voraus)

struct RVEintrag: TimelineEntry {
    let date: Date
    let zustand: RVZustand
    let text: RVText
}

struct RVProvider: TimelineProvider {
    func placeholder(in context: Context) -> RVEintrag {
        let h = Date()
        return RVEintrag(date: h, zustand: .bald(titel: "Kenia", tage: 222, start: h, ende: h), text: RVText(nil))
    }

    func getSnapshot(in context: Context, completion: @escaping (RVEintrag) -> Void) {
        let d = RVSpeicher.laden(), h = Date()
        var z = rvZustand(d, am: h)
        if context.isPreview, case .leer = z {   // Widget-Galerie: Beispiel statt leer
            z = .bald(titel: "Kenia", tage: 222, start: h, ende: h)
        }
        completion(RVEintrag(date: h, zustand: z, text: RVText(d?.l)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<RVEintrag>) -> Void) {
        let d = RVSpeicher.laden(), t = RVText(d?.l), h = Date()
        var eintraege = [RVEintrag(date: h, zustand: rvZustand(d, am: h), text: t)]
        let null = RVDatum.kal.startOfDay(for: h)
        for i in 1...14 {
            if let m = RVDatum.kal.date(byAdding: .day, value: i, to: null) {
                eintraege.append(RVEintrag(date: m, zustand: rvZustand(d, am: m), text: t))
            }
        }
        completion(Timeline(entries: eintraege, policy: .atEnd))
    }
}

// MARK: - Stil (Rutavia Navy-Premium, wie Planen G1)

enum RV {
    static let navyOben = Color(red: 0.118, green: 0.196, blue: 0.333)    // #1E3255
    static let navyUnten = Color(red: 0.039, green: 0.075, blue: 0.145)   // #0A1325
    static let gold = Color(red: 0.851, green: 0.682, blue: 0.306)        // #D9AE4E
    static let goldHell = Color(red: 0.953, green: 0.835, blue: 0.549)    // #F3D58C
    static let creme = Color(red: 0.965, green: 0.937, blue: 0.886)       // #F6EFE2
    static let grau = Color(red: 0.62, green: 0.67, blue: 0.75)
    static let goldVerlauf = LinearGradient(colors: [goldHell, gold], startPoint: .top, endPoint: .bottom)

    static func serif(_ s: CGFloat, _ g: Font.Weight = .bold) -> Font { .system(size: s, weight: g, design: .serif) }
}

struct RVHintergrund: View {
    var body: some View {
        ZStack {
            LinearGradient(colors: [RV.navyOben, RV.navyUnten], startPoint: .topLeading, endPoint: .bottomTrailing)
            // dezente Goldlichtkante oben rechts
            RadialGradient(colors: [RV.gold.opacity(0.22), .clear], center: .topTrailing, startRadius: 0, endRadius: 150)
        }
    }
}

extension View {
    /// iOS 17+: containerBackground (Pflicht für Widgets), iOS 16: eigener Rand + Hintergrund
    @ViewBuilder func rvFlaeche(_ lock: Bool = false) -> some View {
        if #available(iOS 17.0, *) {
            if lock { self.containerBackground(for: .widget) { Color.clear } }
            else { self.containerBackground(for: .widget) { RVHintergrund() } }
        } else if lock {
            self
        } else {
            self.padding(16).background(RVHintergrund())
        }
    }
}

struct RVKappe: View {
    let s: String
    var body: some View {
        Text(s).font(.system(size: 10, weight: .semibold)).tracking(1.6).foregroundColor(RV.gold).lineLimit(1)
    }
}

struct RVBalken: View {
    let anteil: Double
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.white.opacity(0.14))
                Capsule().fill(RV.goldVerlauf).frame(width: max(4, g.size.width * min(1, max(0, anteil))))
            }
        }
        .frame(height: 4)
    }
}

// MARK: - Ansichten

struct RVKlein: View {
    let e: RVEintrag
    var body: some View {
        let t = e.text
        VStack(alignment: .leading, spacing: 0) {
            switch e.zustand {
            case .bald(let titel, let n, _, _):
                RVKappe(s: t.naechste)
                Text(titel).font(RV.serif(22)).foregroundColor(RV.creme).lineLimit(1).minimumScaleFactor(0.6).padding(.top, 4)
                Spacer(minLength: 0)
                Text("\(n)").font(RV.serif(46, .heavy)).foregroundStyle(RV.goldVerlauf).lineLimit(1).minimumScaleFactor(0.5)
                Text(t.bisZur(n)).font(.system(size: 12, weight: .medium)).foregroundColor(RV.creme.opacity(0.85)).lineLimit(1).minimumScaleFactor(0.7)
            case .unterwegs(let titel, let tag, let von, let ort):
                RVKappe(s: titel.uppercased())
                Text(ort).font(RV.serif(21)).foregroundColor(RV.creme).lineLimit(2).minimumScaleFactor(0.6).padding(.top, 4)
                Spacer(minLength: 0)
                Text(t.tagVon(tag, von)).font(.system(size: 13, weight: .semibold)).foregroundColor(RV.goldHell).lineLimit(1).minimumScaleFactor(0.7)
                RVBalken(anteil: Double(tag) / Double(max(1, von))).padding(.top, 6)
            case .leer:
                RVKappe(s: t.naechste)
                Text(t.wohin).font(RV.serif(21)).foregroundColor(RV.creme).lineLimit(2).minimumScaleFactor(0.6).padding(.top, 4)
                Spacer(minLength: 0)
                HStack(spacing: 8) {
                    ZStack {
                        Circle().fill(RV.goldVerlauf)
                        Image(systemName: "plus").font(.system(size: 14, weight: .bold)).foregroundColor(RV.navyUnten)
                    }
                    .frame(width: 28, height: 28)
                    Text(t.plane).font(.system(size: 12, weight: .medium)).foregroundColor(RV.creme.opacity(0.85)).lineLimit(2).minimumScaleFactor(0.7)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct RVMittel: View {
    let e: RVEintrag
    var body: some View {
        let t = e.text
        HStack(alignment: .center, spacing: 14) {
            VStack(alignment: .leading, spacing: 0) {
                switch e.zustand {
                case .bald(let titel, _, let a, let b):
                    RVKappe(s: t.naechste)
                    Text(titel).font(RV.serif(30)).foregroundColor(RV.creme).lineLimit(1).minimumScaleFactor(0.5).padding(.top, 6)
                    Text(t.zeitraum(a, b)).font(.system(size: 13)).foregroundColor(RV.grau).lineLimit(1).padding(.top, 2)
                case .unterwegs(let titel, let tag, let von, let ort):
                    RVKappe(s: t.unterwegs + " · " + titel.uppercased())
                    Text(ort).font(RV.serif(28)).foregroundColor(RV.creme).lineLimit(1).minimumScaleFactor(0.5).padding(.top, 6)
                    Text(t.tagVon(tag, von)).font(.system(size: 13, weight: .semibold)).foregroundColor(RV.goldHell).padding(.top, 2)
                    RVBalken(anteil: Double(tag) / Double(max(1, von))).padding(.top, 10)
                case .leer:
                    RVKappe(s: t.naechste)
                    Text(t.wohin).font(RV.serif(28)).foregroundColor(RV.creme).lineLimit(1).minimumScaleFactor(0.5).padding(.top, 6)
                    Text(t.plane).font(.system(size: 13)).foregroundColor(RV.grau).lineLimit(2).padding(.top, 2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            switch e.zustand {
            case .bald(_, let n, _, _):
                VStack(alignment: .trailing, spacing: 0) {
                    Text("\(n)").font(RV.serif(52, .heavy)).foregroundStyle(RV.goldVerlauf).lineLimit(1).minimumScaleFactor(0.5)
                    Text(t.bisZur(n)).font(.system(size: 12, weight: .medium)).foregroundColor(RV.creme.opacity(0.85)).lineLimit(1)
                }
            case .unterwegs(_, let tag, _, _):
                Text("\(tag)").font(RV.serif(52, .heavy)).foregroundStyle(RV.goldVerlauf).lineLimit(1).minimumScaleFactor(0.5)
            case .leer:
                ZStack {
                    Circle().fill(RV.goldVerlauf)
                    Image(systemName: "plus").font(.system(size: 22, weight: .bold)).foregroundColor(RV.navyUnten)
                }
                .frame(width: 52, height: 52)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// Sperrbildschirm (iOS färbt selbst ein, deshalb nur Schrift/Gewicht)
struct RVSperre: View {
    let e: RVEintrag
    var body: some View {
        let t = e.text
        VStack(alignment: .leading, spacing: 1) {
            switch e.zustand {
            case .bald(let titel, let n, _, _):
                Text(titel).font(.headline).lineLimit(1).widgetAccentable()
                Text(n == 1 ? t.morgen() : "\(n) \(t.tage(n))").font(.system(size: 15, weight: .semibold, design: .serif))
            case .unterwegs(_, let tag, let von, let ort):
                Text(t.kurzTag(tag, von)).font(.headline).lineLimit(1).widgetAccentable()
                Text(ort).font(.system(size: 15, weight: .semibold, design: .serif)).lineLimit(1)
            case .leer:
                Text("Rutavia").font(.headline).widgetAccentable()
                Text(t.plane).font(.caption).lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct RVAnsicht: View {
    @Environment(\.widgetFamily) var familie
    let e: RVEintrag
    var body: some View {
        Group {
            switch familie {
            case .systemMedium: RVMittel(e: e).rvFlaeche()
            case .accessoryRectangular: RVSperre(e: e).rvFlaeche(true)
            default: RVKlein(e: e).rvFlaeche()
            }
        }
        .widgetURL(URL(string: "rutavia://planen"))
    }
}

// MARK: - Widget

struct RutaviaCountdown: Widget {
    let kind = "RutaviaCountdown"
    var body: some WidgetConfiguration {
        let t = RVText(RVSpeicher.laden()?.l)
        return StaticConfiguration(kind: kind, provider: RVProvider()) { e in
            RVAnsicht(e: e)
        }
        .configurationDisplayName(t.titel)
        .description(t.info)
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

@main
struct RutaviaWidgetBundle: WidgetBundle {
    var body: some Widget {
        RutaviaCountdown()
    }
}
