import UIKit
import WebKit

final class QuizViewController: UIViewController {
    static let pageBackgroundColor = UIColor(red: 0.957, green: 0.965, blue: 0.973, alpha: 1.0)

    private let quizStorageKey = "embedded-quiz-238-v1"
    private let nativeStorageKey = "embedded-quiz-native-storage-v1"
    private var webView: WKWebView!
    private var probeLabel: UILabel?

    private var isUITest: Bool {
        ProcessInfo.processInfo.arguments.contains("--uitest")
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        .darkContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Self.pageBackgroundColor
        configureWebView()
        addTestProbeIfNeeded()
        loadQuiz()
    }

    private func configureWebView() {
        let arguments = ProcessInfo.processInfo.arguments
        if isUITest && arguments.contains("--reset-state") {
            UserDefaults.standard.removeObject(forKey: nativeStorageKey)
        }

        let contentController = WKUserContentController()
        contentController.add(self, name: "quizStorage")
        contentController.add(self, name: "quizState")
        contentController.addUserScript(
            WKUserScript(
                source: storageShimSource(),
                injectionTime: .atDocumentStart,
                forMainFrameOnly: true
            )
        )
        if isUITest {
            contentController.addUserScript(
                WKUserScript(
                    source: stateReportSource(),
                    injectionTime: .atDocumentEnd,
                    forMainFrameOnly: true
                )
            )
        }

        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        configuration.userContentController = contentController

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.navigationDelegate = self
        webView.accessibilityIdentifier = "quizWebView"
        webView.isOpaque = false
        webView.backgroundColor = Self.pageBackgroundColor
        webView.allowsLinkPreview = false
        webView.allowsBackForwardNavigationGestures = false
        webView.isMultipleTouchEnabled = true

        let scrollView = webView.scrollView
        scrollView.backgroundColor = Self.pageBackgroundColor
        scrollView.contentInsetAdjustmentBehavior = .never
        scrollView.alwaysBounceHorizontal = false
        scrollView.alwaysBounceVertical = true
        scrollView.showsHorizontalScrollIndicator = false
        scrollView.isDirectionalLockEnabled = true
        scrollView.delaysContentTouches = false
        scrollView.canCancelContentTouches = true
        scrollView.isMultipleTouchEnabled = true
        scrollView.panGestureRecognizer.isEnabled = true
        scrollView.pinchGestureRecognizer?.isEnabled = false

        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        self.webView = webView
    }

    private func addTestProbeIfNeeded() {
        guard isUITest else { return }
        let label = UILabel(frame: CGRect(x: 0, y: 0, width: 2, height: 2))
        label.text = "id=0;progress=;answers=0;"
        label.accessibilityIdentifier = "quizProgressProbe"
        label.accessibilityLabel = label.text
        label.font = .systemFont(ofSize: 1)
        label.textColor = .clear
        label.isUserInteractionEnabled = false
        label.isAccessibilityElement = true
        view.addSubview(label)
        probeLabel = label
    }

    private func loadQuiz() {
        guard let indexURL = Bundle.main.url(forResource: "index", withExtension: "html") else {
            showLoadFailure("应用内未找到题库页面。")
            return
        }
        webView.loadFileURL(indexURL, allowingReadAccessTo: Bundle.main.bundleURL)
    }

    private func showLoadFailure(_ message: String) {
        let alert = UIAlertController(title: "题库加载失败", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "重试", style: .default) { [weak self] _ in
            self?.loadQuiz()
        })
        present(alert, animated: true)
    }

    private func storedQuizState() -> [String: String] {
        UserDefaults.standard.dictionary(forKey: nativeStorageKey) as? [String: String] ?? [:]
    }

    /// Keeps the HTML's synchronous localStorage API while writing progress to native UserDefaults.
    private func storageShimSource() -> String {
        let saved = storedQuizState()
        let data = (try? JSONSerialization.data(withJSONObject: saved, options: [])) ?? Data("{}".utf8)
        let json = String(data: data, encoding: .utf8) ?? "{}"
        return """
        (function () {
          var data = \(json);
          function persist(key, value) {
            window.webkit.messageHandlers.quizStorage.postMessage({ key: key, value: value });
          }
          var shim = {
            getItem: function (key) {
              key = String(key);
              return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
            },
            setItem: function (key, value) {
              key = String(key);
              value = String(value);
              data[key] = value;
              persist(key, value);
            },
            removeItem: function (key) {
              key = String(key);
              delete data[key];
              persist(key, null);
            },
            clear: function () {
              Object.keys(data).forEach(function (key) {
                delete data[key];
                persist(key, null);
              });
            },
            key: function (index) {
              var keys = Object.keys(data);
              return index >= 0 && index < keys.length ? keys[index] : null;
            }
          };
          Object.defineProperty(shim, "length", {
            get: function () { return Object.keys(data).length; }
          });
          try {
            Object.defineProperty(window, "localStorage", {
              configurable: true,
              enumerable: true,
              value: shim
            });
          } catch (_) {
            try { window.localStorage = shim; } catch (_) {}
          }
        })();
        """
    }

    private func stateReportSource() -> String {
        let autoAnswerAfterReturn = ProcessInfo.processInfo.arguments.contains("--uitest-answer-after-return")
        return """
        (function () {
          var sawAnotherQuestion = false;
          var answerScheduled = false;
          function report() {
            try {
              if (typeof S === "undefined" || !S) { return; }
              var progress = document.getElementById("prog");
              window.webkit.messageHandlers.quizState.postMessage({
                id: S.curId,
                progress: progress ? progress.textContent : "",
                answers: Object.keys(S.records || {}).length
              });
              if (\(autoAnswerAfterReturn ? "true" : "false")) {
                if (S.curId !== 1) {
                  sawAnotherQuestion = true;
                } else if (sawAnotherQuestion && !answerScheduled &&
                           Object.keys(S.records || {}).length === 0) {
                  answerScheduled = true;
                  setTimeout(function () {
                    try { pick("A"); } catch (_) {}
                  }, 400);
                }
              }
            } catch (_) {}
          }
          setInterval(report, 100);
          report();
        })();
        """
    }
}

extension QuizViewController: WKScriptMessageHandler {
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard let body = message.body as? [String: Any] else { return }
        switch message.name {
        case "quizStorage":
            guard let key = body["key"] as? String, key == quizStorageKey else { return }
            var stored = storedQuizState()
            if let value = body["value"] as? String {
                stored[key] = value
            } else {
                stored.removeValue(forKey: key)
            }
            UserDefaults.standard.set(stored, forKey: nativeStorageKey)
        case "quizState":
            guard isUITest, let label = probeLabel else { return }
            let id = (body["id"] as? NSNumber)?.intValue ?? 0
            let progress = body["progress"] as? String ?? ""
            let answers = (body["answers"] as? NSNumber)?.intValue ?? 0
            let value = "id=\(id);progress=\(progress);answers=\(answers);"
            label.text = value
            label.accessibilityLabel = value
        default:
            break
        }
    }
}

extension QuizViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        handleNavigationError(error)
    }

    func webView(
        _ webView: WKWebView,
        didFailProvisionalNavigation navigation: WKNavigation!,
        withError error: Error
    ) {
        handleNavigationError(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        loadQuiz()
    }

    private func handleNavigationError(_ error: Error) {
        let nsError = error as NSError
        guard nsError.code != NSURLErrorCancelled else { return }
        showLoadFailure(nsError.localizedDescription)
    }
}
