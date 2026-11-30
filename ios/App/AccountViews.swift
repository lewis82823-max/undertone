import SwiftUI

/// Step 1: create the account (offline). The passphrase is typed once; the eye
/// button shows it so you can check it instead of typing it twice.
struct CreateAccountView: View {
    @EnvironmentObject private var model: AppModel
    @State private var passphrase = ""
    @State private var reveal = false
    @FocusState private var focused: Bool

    private var strength: Int { PassphraseStrength.score(passphrase) }
    private var valid: Bool { passphrase.count >= 12 }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                VStack(alignment: .leading, spacing: 14) {
                    Image(systemName: "lock.shield.fill")
                        .font(.system(size: 52, weight: .semibold))
                        .foregroundStyle(Theme.accent)
                        .symbolEffect(.bounce, value: valid)
                    Text("Create your account").font(.largeTitle.bold()).foregroundStyle(Theme.fg)
                    Text("Made on this iPhone, offline. No phone number, no email, no name.")
                        .foregroundStyle(Theme.muted)
                }
                .padding(.top, 24)

                VStack(alignment: .leading, spacing: 10) {
                    Text("Choose a passphrase").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.fg)
                    HStack(spacing: 8) {
                        Group {
                            if reveal {
                                TextField("4 or more random words", text: $passphrase)
                            } else {
                                SecureField("4 or more random words", text: $passphrase)
                            }
                        }
                        .sensitiveInput()
                        .focused($focused)
                        .submitLabel(.go)
                        .onSubmit(create)
                        Button {
                            reveal.toggle()
                            Haptics.soft()
                        } label: {
                            Image(systemName: reveal ? "eye.slash" : "eye")
                                .foregroundStyle(Theme.muted)
                                .contentTransition(.symbolEffect(.replace))
                        }
                        .accessibilityLabel(reveal ? "Hide passphrase" : "Show passphrase")
                    }
                    .fieldStyle()
                    StrengthBar(score: strength)
                    Text(PassphraseStrength.hint(passphrase))
                        .font(.footnote)
                        .foregroundStyle(valid ? Theme.muted : Theme.warn)
                        .animation(.easeInOut, value: passphrase.count)
                }

                VStack(alignment: .leading, spacing: 12) {
                    Label("Your chats are locked with this passphrase **and** this iPhone's Secure Enclave. Both are needed to open them.",
                          systemImage: "cpu")
                    if BiometricVault.available {
                        Label("After this, \(BiometricVault.name) unlocks the app. You won't need to type it again unless \(BiometricVault.name) fails.",
                              systemImage: "faceid")
                    }
                }
                .font(.footnote)
                .foregroundStyle(Theme.muted)

                Text("There is no reset. If you forget the passphrase and \(BiometricVault.available ? BiometricVault.name + " stops working" : "lose it"), this account can't be recovered.")
                    .font(.footnote)
                    .foregroundStyle(Color(hex: 0xF5D98A))
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(hex: 0x1E1A0C))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color(hex: 0x5C4A12)))
                    .clipShape(RoundedRectangle(cornerRadius: 12))

                if let e = model.errorText, !e.isEmpty { Text(e).font(.footnote).foregroundStyle(Theme.warn) }

                Button(action: create) {
                    if model.busy { ProgressView().tint(Theme.onAccent) } else { Text("Create account") }
                }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(!valid || model.busy)
                .animation(.easeInOut, value: valid)
            }
            .padding(24)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Theme.bg)
        .onAppear { focused = true }
    }

    private func create() {
        guard valid, !model.busy else { return }
        let secret = SecureBytes(passphrase)
        passphrase = ""
        reveal = false
        Task { await model.createAccount(passphrase: secret) }
    }
}

/// A rough passphrase strength guide (length and variety; long word lists win).
enum PassphraseStrength {
    static func score(_ p: String) -> Int {
        guard !p.isEmpty else { return 0 }
        var classes = 0
        if p.rangeOfCharacter(from: .lowercaseLetters) != nil { classes += 1 }
        if p.rangeOfCharacter(from: .uppercaseLetters) != nil { classes += 1 }
        if p.rangeOfCharacter(from: .decimalDigits) != nil { classes += 1 }
        if p.rangeOfCharacter(from: CharacterSet.alphanumerics.inverted) != nil { classes += 1 }
        let words = p.split(whereSeparator: { $0 == " " || $0 == "-" }).count
        switch p.count {
        case ..<12: return 1
        case ..<16: return classes >= 3 || words >= 3 ? 3 : 2
        case ..<24: return words >= 4 || classes >= 3 ? 4 : 3
        default: return 4
        }
    }

    static func hint(_ p: String) -> String {
        switch score(p) {
        case 0: return "At least 12 characters. Four or more random words is easy to remember and hard to guess."
        case 1: return "\(12 - p.count) more characters needed."
        case 2: return "OK. Longer is better: add another word."
        case 3: return "Good."
        default: return "Strong."
        }
    }
}

private struct StrengthBar: View {
    let score: Int
    var body: some View {
        HStack(spacing: 6) {
            ForEach(0..<4, id: \.self) { i in
                Capsule()
                    .fill(i < score ? color : Theme.line)
                    .frame(height: 5)
            }
        }
        .animation(.spring(response: 0.35, dampingFraction: 0.7), value: score)
        .accessibilityLabel("Passphrase strength \(score) of 4")
    }
    private var color: Color {
        switch score {
        case 1: return Theme.warn
        case 2: return Color(hex: 0xFFD60A)
        default: return Theme.ok
        }
    }
}

/// Step 2 (first launch only): swipe through what makes Undertone private.
struct IntroView: View {
    @EnvironmentObject private var model: AppModel
    @State private var page = 0
    @State private var copied = false

    private struct Page: Identifiable {
        let id: Int
        let symbol: String
        let title: String
        let text: String
    }

    private let pages: [Page] = [
        Page(id: 0, symbol: "hand.wave.fill", title: "Welcome to Undertone",
             text: "Private messaging that hides not just what you say, but who you talk to."),
        Page(id: 1, symbol: "person.crop.circle.badge.xmark", title: "No phone number",
             text: "Your account is a random number made on this iPhone. No email, no name, no address book upload."),
        Page(id: 2, symbol: "lock.rotation", title: "Post-quantum encryption",
             text: "Every message is end-to-end encrypted with keys that change constantly, built to resist future quantum computers."),
        Page(id: 3, symbol: "network.badge.shield.half.filled", title: "Hidden in the crowd",
             text: "Messages travel through Tor, mixed into constant decoy traffic. The server can't see who sent a message, and holds it only in memory until it's delivered."),
        Page(id: 4, symbol: "number.circle.fill", title: "Your account number",
             text: "Give it to people so they can add you. Then compare safety numbers to be sure it's really them."),
    ]

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Spacer()
                if page < pages.count - 1 {
                    Button("Skip") { withAnimation(.spring) { page = pages.count - 1 } }
                        .foregroundStyle(Theme.muted)
                        .padding()
                }
            }
            .frame(height: 52)

            TabView(selection: $page) {
                ForEach(pages) { p in
                    VStack(spacing: 22) {
                        Spacer()
                        Image(systemName: p.symbol)
                            .font(.system(size: 84, weight: .semibold))
                            .foregroundStyle(Theme.accent)
                            .symbolEffect(.bounce, value: page == p.id)
                            .frame(height: 110)
                        Text(p.title)
                            .font(.title.bold())
                            .foregroundStyle(Theme.fg)
                            .multilineTextAlignment(.center)
                        Text(p.text)
                            .font(.body)
                            .foregroundStyle(Theme.muted)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 28)
                        if p.id == pages.count - 1 {
                            VStack(spacing: 10) {
                                Text(model.accountNumber)
                                    .font(.system(.title2, design: .monospaced).weight(.semibold))
                                    .foregroundStyle(Theme.fg)
                                    .lineLimit(1).minimumScaleFactor(0.6)
                                    .privacySensitive()
                                Button(copied ? "Copied · clears in 60 s" : "Copy my number") {
                                    ExpiringPasteboard.copy(model.accountNumber)
                                    withAnimation { copied = true }
                                    Haptics.success()
                                }
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(Theme.accent)
                            }
                            .padding(18)
                            .background(Theme.panel)
                            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                            .padding(.top, 6)
                        }
                        Spacer()
                        Spacer()
                    }
                    .tag(p.id)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .onChange(of: page) { _, _ in Haptics.soft() }

            HStack(spacing: 8) {
                ForEach(pages) { p in
                    Capsule()
                        .fill(p.id == page ? Theme.accent : Theme.line)
                        .frame(width: p.id == page ? 22 : 8, height: 8)
                }
            }
            .animation(.spring(response: 0.35, dampingFraction: 0.75), value: page)
            .padding(.bottom, 20)

            Button {
                if page < pages.count - 1 {
                    withAnimation(.spring(response: 0.45, dampingFraction: 0.85)) { page += 1 }
                } else {
                    Haptics.success()
                    model.finishOnboarding()
                }
            } label: {
                Text(page < pages.count - 1 ? "Next" : "Get started")
                    .contentTransition(.numericText())
            }
            .buttonStyle(PrimaryButtonStyle())
            .padding(.horizontal, 24)
            .padding(.bottom, 28)
        }
        .background(Theme.bg.ignoresSafeArea())
    }
}

/// Unlock: Face ID first (automatically), the passphrase as the fallback.
struct UnlockView: View {
    @EnvironmentObject private var model: AppModel
    @State private var passphrase = ""
    @State private var showField = false
    @State private var shake = 0
    @FocusState private var focused: Bool

    private var canUseBiometrics: Bool { model.faceIDEnabled && BiometricVault.hasStoredPassphrase }

    var body: some View {
        VStack(spacing: 22) {
            Spacer()
            Image(systemName: "lock.fill")
                .font(.system(size: 56, weight: .semibold))
                .foregroundStyle(Theme.accent)
                .symbolEffect(.pulse, isActive: model.busy)
            Text("Undertone is locked").font(.title.bold()).foregroundStyle(Theme.fg)

            if canUseBiometrics && !showField {
                Button {
                    Task { await model.unlockWithBiometrics() }
                } label: {
                    Label("Unlock with \(BiometricVault.name)", systemImage: "faceid")
                }
                .buttonStyle(PrimaryButtonStyle())
                Button("Use passphrase") { withAnimation(.spring) { showField = true; focused = true } }
                    .foregroundStyle(Theme.muted)
            } else {
                SecureField("Passphrase", text: $passphrase)
                    .sensitiveInput()
                    .fieldStyle()
                    .focused($focused)
                    .submitLabel(.go)
                    .onSubmit(unlock)
                    .modifier(Shake(animatableData: CGFloat(shake)))
                Button(action: unlock) {
                    if model.busy { ProgressView().tint(Theme.onAccent) } else { Text("Unlock") }
                }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(passphrase.isEmpty || model.busy)
                if canUseBiometrics {
                    Button("Use \(BiometricVault.name)") { withAnimation(.spring) { showField = false } }
                        .foregroundStyle(Theme.muted)
                }
            }
            if let e = model.errorText, !e.isEmpty {
                Text(e).font(.footnote).foregroundStyle(Theme.warn).multilineTextAlignment(.center)
                    .transition(.opacity)
            }
            Spacer()
            Spacer()
        }
        .padding(24)
        .background(Theme.bg)
        .task {
            if canUseBiometrics { await model.unlockWithBiometrics() } else { focused = true }
        }
        .onChange(of: model.errorText) { _, e in
            if let e, !e.isEmpty { withAnimation(.default) { shake += 1 }; Haptics.error() }
        }
    }

    private func unlock() {
        guard !passphrase.isEmpty else { return }
        let secret = SecureBytes(passphrase)
        passphrase = ""
        Task { await model.unlock(passphrase: secret) }
    }
}

/// A short horizontal shake (wrong passphrase).
struct Shake: GeometryEffect {
    var animatableData: CGFloat
    func effectValue(size: CGSize) -> ProjectionTransform {
        ProjectionTransform(CGAffineTransform(translationX: 10 * sin(animatableData * .pi * 4), y: 0))
    }
}

extension View {
    func fieldStyle() -> some View {
        self
            .padding(.horizontal, 14)
            .frame(minHeight: 50)
            .background(Theme.panel)
            .foregroundStyle(Theme.fg)
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Theme.line))
            .clipShape(RoundedRectangle(cornerRadius: 14))
    }
}
