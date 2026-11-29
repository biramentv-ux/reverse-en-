import SwiftUI
import WebKit

// The app bundles the audited static VECTOR DJ web assets. It does not use
// arbitrary file:// access, JavaScript/native bridges, or transparent
// microphone/camera permission escalation.
enum StudioPage: String, CaseIterable, Identifiable {
    case decks = "DJ"
    case remote = "Remote"
    var id: String { rawValue }
    var route: String {
        switch self {
        case .decks: return "/studio/index.html"
        case .remote: return "/studio/mobile.html"
        }
    }
}

@main struct VectorMobileApp: App {
    @State private var page: StudioPage = .decks

    var body: some Scene {
        WindowGroup {
            VStack(spacing: 0) {
                Picker("VECTOR interface", selection: $page) {
                    ForEach(StudioPage.allCases) { item in
                        Text(item.rawValue).tag(item)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                VectorStudioWebView(page: page)
                    .id(page)
                    .ignoresSafeArea(.container, edges: .bottom)
            }
            .preferredColorScheme(.dark)
        }
    }
}

struct VectorStudioWebView: UIViewRepresentable {
    let page: StudioPage

    func makeCoordinator() -> Navigator { Navigator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BundleAssetHandler(), forURLScheme: "vectorstudio")
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.allowsInlineMediaPlayback = true
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        if #available(iOS 16.4, *) { view.isInspectable = false }
        view.scrollView.contentInsetAdjustmentBehavior = .never
        if let url = URL(string: "vectorstudio://app" + page.route) {
            view.load(URLRequest(url: url))
        }
        return view
    }
    func updateUIView(_ uiView: WKWebView, context: Context) { }

    final class Navigator: NSObject, WKNavigationDelegate, WKUIDelegate {
        func webView(_ webView: WKWebView,
                     decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url,
                  url.scheme == "vectorstudio",
                  url.host == "app" else {
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }
        @available(iOS 15.0, *)
        func webView(_ webView: WKWebView,
                     requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                     initiatedBy frame: WKFrameInfo,
                     type: WKMediaCaptureType,
                     decisionHandler: @escaping (WKPermissionDecision) -> Void) {
            decisionHandler(.deny)
        }
    }
}

final class BundleAssetHandler: NSObject, WKURLSchemeHandler {
    private let allowed = [
        "html": "text/html", "css": "text/css", "js": "text/javascript",
        "json": "application/json", "webmanifest": "application/manifest+json",
        "png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg",
        "svg": "image/svg+xml", "wasm": "application/wasm",
        "txt": "text/plain", "wav": "audio/wav", "mp3": "audio/mpeg"
    ]
    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url,
              url.scheme == "vectorstudio", url.host == "app",
              let root = Bundle.main.resourceURL?.appendingPathComponent("www", isDirectory: true),
              let decoded = url.path.removingPercentEncoding,
              !decoded.contains("\0") else {
            urlSchemeTask.didFailWithError(NSError(domain: "VECTOR", code: 403))
            return
        }
        let relative = decoded.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let file = root.appendingPathComponent(relative).standardizedFileURL
        guard file.path.hasPrefix(root.standardizedFileURL.path + "/"),
              let type = allowed[file.pathExtension.lowercased()],
              let data = try? Data(contentsOf: file) else {
            urlSchemeTask.didFailWithError(NSError(domain: "VECTOR", code: 404))
            return
        }
        let response = URLResponse(url: url, mimeType: type,
            expectedContentLength: data.count, textEncodingName: "utf-8")
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }
    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) { }
}
