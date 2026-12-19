import SwiftUI
import WebKit

@main
struct YTFlipApp: App {
    var body: some Scene {
        WindowGroup {
            YouTubeWebView()
                .background(Color.black.ignoresSafeArea())
        }
    }
}

struct YouTubeWebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.allowsPictureInPictureMediaPlayback = true
        // يجعل يوتيوب يتعامل معه كمتصفح Safari عادي على الآيفون
        config.applicationNameForUserAgent = "Version/17.0 Mobile/15E148 Safari/604.1"

        // الإضافة تستخدم chrome.runtime.onMessage (للنافذة المنبثقة)؛ نوفر نسخة فارغة حتى لا يتوقف الكود
        let shim = """
        window.chrome = window.chrome || {};
        window.chrome.runtime = window.chrome.runtime || { onMessage: { addListener: function () {} } };
        """

        if let url = Bundle.main.url(forResource: "content", withExtension: "js"),
           let js = try? String(contentsOf: url, encoding: .utf8) {
            let script = WKUserScript(
                source: shim + "\n" + js,
                injectionTime: .atDocumentEnd,
                forMainFrameOnly: true
            )
            config.userContentController.addUserScript(script)
        }

        let web = WKWebView(frame: .zero, configuration: config)
        web.uiDelegate = context.coordinator
        web.allowsBackForwardNavigationGestures = true
        web.isOpaque = false
        web.backgroundColor = .black
        web.scrollView.backgroundColor = .black
        web.load(URLRequest(url: URL(string: "https://m.youtube.com")!))
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKUIDelegate {
        // الروابط التي تحاول فتح نافذة جديدة تُفتح في نفس الصفحة
        func webView(_ webView: WKWebView,
                     createWebViewWith configuration: WKWebViewConfiguration,
                     for navigationAction: WKNavigationAction,
                     windowFeatures: WKWindowFeatures) -> WKWebView? {
            if navigationAction.targetFrame == nil {
                webView.load(navigationAction.request)
            }
            return nil
        }
    }
}
