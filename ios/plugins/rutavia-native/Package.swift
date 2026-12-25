// swift-tools-version: 5.9
import PackageDescription

// Eigenes kleines Plugin für Rutavia (lokales npm-Paket, wird von `cap sync` in CapApp-SPM eingetragen).
let package = Package(
    name: "RutaviaNative",
    platforms: [.iOS(.v16)],
    products: [
        .library(name: "RutaviaNative", targets: ["RutaviaNativePlugin"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "../../ios/App/CapApp-SPM/symlinks/capacitor-ios")
    ],
    targets: [
        .target(
            name: "RutaviaNativePlugin",
            dependencies: [.product(name: "Capacitor", package: "capacitor-ios")],
            path: "ios/Sources/RutaviaNativePlugin")
    ]
)
