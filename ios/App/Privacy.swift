import SwiftUI
import UIKit
import UIKit.UIGestureRecognizerSubclass
import UniformTypeIdentifiers

// MARK: - App switcher / screen capture shield

/// Solid cover shown whenever the app isn't active, so the snapshot iOS takes for
/// the app switcher never contains a chat. It also covers the screen while it's
/// being recorded, mirrored or AirPlayed.
struct PrivacyShield: View {
    var body: some View {
        ZStack {
            Theme.bg.ignoresSafeArea()
            VStack(spacing: 12) {
                Image(systemName: "lock.fill")
                    .font(.system(size: 40, weight: .semibold))
                    .foregroundStyle(Theme.accent)
                Text("Undertone")
                    .font(.title2.weight(.bold))
                    .foregroundStyle(Theme.fg)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Undertone is hidden")
    }
}

/// Watches screen capture (recording, mirroring) and screenshots.
@MainActor
final class CaptureWatcher: ObservableObject {
    @Published var isCaptured = UIScreen.main.isCaptured
    @Published var screenshotTaken = false
    private var observers: [NSObjectProtocol] = []

    init() {
        let nc = NotificationCenter.default
        observers.append(nc.addObserver(forName: UIScreen.capturedDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.isCaptured = UIScreen.main.isCaptured }
        })
        // iOS doesn't let apps block screenshots, so we warn instead.
        observers.append(nc.addObserver(forName: UIApplication.userDidTakeScreenshotNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.screenshotTaken = true }
        })
    }

    deinit {
        for o in observers { NotificationCenter.default.removeObserver(o) }
    }
}

// MARK: - Expiring clipboard

enum ExpiringPasteboard {
    /// Copies text that wipes itself from the clipboard after `seconds`, and is
    /// `localOnly`, so it never syncs to other devices through Universal Clipboard.
    static func copy(_ text: String, seconds: TimeInterval = 60) {
        UIPasteboard.general.setItems(
            [[UTType.utf8PlainText.identifier: text]],
            options: [
                .expirationDate: Date().addingTimeInterval(seconds),
                .localOnly: true,
            ]
        )
    }
}

// MARK: - Keyboard hardening

extension View {
    /// For any sensitive input: no autocorrect (which also keeps words out of the
    /// keyboard's learned dictionary), no capitalisation, no autofill suggestions,
    /// and redacted in system snapshots.
    func sensitiveInput() -> some View {
        self
            .autocorrectionDisabled(true)
            .textInputAutocapitalization(.never)
            .textContentType(nil)
            .privacySensitive()
    }
}

/// Message composer: a UITextView with every learning and prediction feature
/// off (SwiftUI's TextField can't turn off inline predictions).
struct ComposerTextView: UIViewRepresentable {
    @Binding var text: String
    var placeholder: String

    func makeUIView(context: Context) -> UITextView {
        let v = UITextView()
        v.backgroundColor = .clear
        v.textColor = UIColor(Theme.fg)
        v.font = .preferredFont(forTextStyle: .body)
        v.adjustsFontForContentSizeCategory = true
        v.isScrollEnabled = false
        v.textContainerInset = UIEdgeInsets(top: 12, left: 12, bottom: 12, right: 12)
        v.autocorrectionType = .no
        v.spellCheckingType = .no
        v.smartQuotesType = .no
        v.smartDashesType = .no
        v.smartInsertDeleteType = .no
        v.autocapitalizationType = .sentences
        v.textContentType = nil
        if #available(iOS 17.0, *) {
            v.inlinePredictionType = .no
        }
        v.accessibilityLabel = placeholder
        v.delegate = context.coordinator
        return v
    }

    func updateUIView(_ v: UITextView, context: Context) {
        if v.text != text { v.text = text }
    }

    func makeCoordinator() -> Coordinator { Coordinator(text: $text) }

    final class Coordinator: NSObject, UITextViewDelegate {
        var text: Binding<String>
        init(text: Binding<String>) { self.text = text }
        func textViewDidChange(_ v: UITextView) { text.wrappedValue = v.text }
    }
}

// MARK: - App delegate: no third-party keyboards

final class AppDelegate: NSObject, UIApplicationDelegate {
    /// Third-party keyboards can see everything typed. Refuse them app-wide.
    func application(_ application: UIApplication,
                     shouldAllowExtensionPointIdentifier id: UIApplication.ExtensionPointIdentifier) -> Bool {
        id != .keyboard
    }
}

// MARK: - Activity (for auto-lock)

/// Notices every touch in the window, for the idle auto-lock, without taking
/// part in gesture handling: the recognizer fails at once, never cancels or
/// delays touches, and can't block other gestures.
struct ActivityObserver: UIViewRepresentable {
    let onTouch: () -> Void

    func makeUIView(context: Context) -> ObserverView {
        let v = ObserverView()
        v.onTouch = onTouch
        v.isUserInteractionEnabled = false
        return v
    }

    func updateUIView(_ v: ObserverView, context: Context) { v.onTouch = onTouch }

    final class ObserverView: UIView {
        var onTouch: (() -> Void)?
        private weak var installedOn: UIWindow?

        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard let w = window, installedOn !== w else { return }
            installedOn = w
            w.addGestureRecognizer(TouchSpy { [weak self] in self?.onTouch?() })
        }
    }

    final class TouchSpy: UIGestureRecognizer {
        private let action: () -> Void
        init(_ action: @escaping () -> Void) {
            self.action = action
            super.init(target: nil, action: nil)
            cancelsTouchesInView = false
            delaysTouchesBegan = false
            delaysTouchesEnded = false
        }
        override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
            action()
            state = .failed
        }
        override func canPrevent(_ other: UIGestureRecognizer) -> Bool { false }
        override func canBePrevented(by other: UIGestureRecognizer) -> Bool { false }
    }
}
