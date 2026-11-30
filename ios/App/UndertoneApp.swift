import SwiftUI

@main
struct UndertoneApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var model = AppModel()
    @StateObject private var capture = CaptureWatcher()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            ZStack {
                RootView()
                    .environmentObject(model)
                // Covers the app whenever it isn't active (so the app-switcher
                // snapshot shows nothing) and while the screen is being captured.
                if scenePhase != .active || capture.isCaptured {
                    PrivacyShield()
                }
            }
            .preferredColorScheme(.dark)
            .tint(Theme.accent)
            .onAppear { model.start() }
            .onChange(of: scenePhase) { _, phase in model.scenePhaseChanged(phase) }
            // Not a SwiftUI tap gesture: on iOS 18+ one on the root swallows taps
            // on list rows (chats wouldn't open). This only watches touches.
            .background(ActivityObserver { model.touch() })
            .alert("Screenshot taken", isPresented: $capture.screenshotTaken) {
                Button("OK", role: .cancel) {}
            } message: {
                Text("Screenshots are saved to Photos, outside Undertone's protection. Delete it if it shows anything private.")
            }
        }
    }
}

struct RootView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        Group {
            switch model.phase {
            case .starting:
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity).background(Theme.bg)
            case .noSecureEnclave:
                NoEnclaveView()
            case .create:
                CreateAccountView().transition(.opacity)
            case .intro:
                IntroView().transition(.move(edge: .trailing).combined(with: .opacity))
            case .unlock:
                UnlockView()
            case .ready:
                NavigationStack { ChatsView() }
            }
        }
        .background(Theme.bg.ignoresSafeArea())
    }
}

struct NoEnclaveView: View {
    var body: some View {
        VStack(spacing: 16) {
            Image(systemName: "cpu").font(.system(size: 44)).foregroundStyle(Theme.warn)
            Text("Secure Enclave required").font(.title2.bold()).foregroundStyle(Theme.fg)
            Text("Undertone keeps its keys in the iPhone's Secure Enclave. It isn't available here (for example in the Simulator), so Undertone won't run without it.")
                .multilineTextAlignment(.center)
                .foregroundStyle(Theme.muted)
        }
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.bg)
    }
}
