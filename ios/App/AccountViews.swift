import SwiftUI

/// Screen 1: create the account (offline) and protect it with a passphrase.
struct CreateAccountView: View {
    @EnvironmentObject private var model: AppModel
    @State private var passphrase = ""
    @State private var confirm = ""
    @State private var copied = false

    private var valid: Bool { passphrase.count >= 12 && passphrase == confirm }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                HStack(spacing: 10) {
                    Image(systemName: "lock").font(.title2.weight(.semibold)).foregroundStyle(Theme.accent)
                    Text("Undertone").font(.title3.bold()).foregroundStyle(Theme.fg)
                }
                if model.accountNumber.isEmpty {
                    passphraseStep
                } else {
                    readyStep
                }
            }
            .padding(24)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Theme.bg)
    }

    private var passphraseStep: some View {
        VStack(alignment: .leading, spacing: 20) {
            VStack(alignment: .leading, spacing: 8) {
                Text("Create your account").font(.largeTitle.bold()).foregroundStyle(Theme.fg)
                Text("Made on this phone, offline. No phone number, no email, no name.").foregroundStyle(Theme.muted)
            }
            VStack(alignment: .leading, spacing: 8) {
                Text("Passphrase").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.fg)
                SecureField("4 or more random words", text: $passphrase).sensitiveInput().fieldStyle()
                SecureField("Repeat passphrase", text: $confirm).sensitiveInput().fieldStyle()
                if !passphrase.isEmpty && passphrase.count < 12 {
                    Text("Use at least 12 characters.").font(.footnote).foregroundStyle(Theme.warn)
                } else if !confirm.isEmpty && confirm != passphrase {
                    Text("The passphrases don't match.").font(.footnote).foregroundStyle(Theme.warn)
                }
            }
            Label("Your data is locked with this passphrase and this iPhone's Secure Enclave. Both are needed to open it.",
                  systemImage: "checkmark.shield")
                .font(.footnote).foregroundStyle(Theme.muted)
            Text("There is no reset. If you forget the passphrase, this account can't be recovered.")
                .font(.footnote)
                .foregroundStyle(Color(hex: 0xF5D98A))
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(hex: 0x1E1A0C))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color(hex: 0x5C4A12)))
                .clipShape(RoundedRectangle(cornerRadius: 12))
            if let e = model.errorText { Text(e).font(.footnote).foregroundStyle(Theme.warn) }
            Button {
                let secret = SecureBytes(passphrase)
                passphrase = ""
                confirm = ""
                Task { await model.createAccount(passphrase: secret) }
            } label: {
                if model.busy { ProgressView().tint(Theme.onAccent) } else { Text("Create account") }
            }
            .buttonStyle(PrimaryButtonStyle())
            .disabled(!valid || model.busy)
        }
    }

    private var readyStep: some View {
        VStack(alignment: .leading, spacing: 20) {
            Text("Your account is ready").font(.largeTitle.bold()).foregroundStyle(Theme.fg)
            VStack(alignment: .leading, spacing: 14) {
                Text("ACCOUNT NUMBER").font(.caption.weight(.semibold)).foregroundStyle(Theme.muted)
                Text(model.accountNumber)
                    .font(.system(.title2, design: .monospaced))
                    .lineLimit(1).minimumScaleFactor(0.6)
                    .foregroundStyle(Theme.fg)
                    .privacySensitive()
                Text("People reach you with your invite code. Your account number isn't a password.")
                    .font(.footnote).foregroundStyle(Theme.muted)
                Button(copied ? "Copied · clears in 60 s" : "Copy") {
                    ExpiringPasteboard.copy(model.accountNumber)
                    copied = true
                }
                .buttonStyle(SecondaryButtonStyle())
            }
            .padding(20)
            .background(Theme.panel)
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(Theme.line))
            .clipShape(RoundedRectangle(cornerRadius: 18))
            Spacer(minLength: 24)
            Button("Continue") { model.finishOnboarding() }.buttonStyle(PrimaryButtonStyle())
            Text("Connecting to Tor… nothing is sent until it's ready.")
                .font(.caption).foregroundStyle(Theme.muted).frame(maxWidth: .infinity)
        }
    }
}

/// Unlock with the passphrase (the Secure Enclave does the rest).
struct UnlockView: View {
    @EnvironmentObject private var model: AppModel
    @State private var passphrase = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            Spacer()
            Image(systemName: "lock.fill").font(.system(size: 40)).foregroundStyle(Theme.accent)
            Text("Unlock Undertone").font(.largeTitle.bold()).foregroundStyle(Theme.fg)
            SecureField("Passphrase", text: $passphrase)
                .sensitiveInput()
                .fieldStyle()
                .submitLabel(.go)
                .onSubmit(unlock)
            if let e = model.errorText { Text(e).font(.footnote).foregroundStyle(Theme.warn) }
            Button(action: unlock) {
                if model.busy { ProgressView().tint(Theme.onAccent) } else { Text("Unlock") }
            }
            .buttonStyle(PrimaryButtonStyle())
            .disabled(passphrase.isEmpty || model.busy)
            Spacer()
        }
        .padding(24)
        .background(Theme.bg)
    }

    private func unlock() {
        guard !passphrase.isEmpty else { return }
        let secret = SecureBytes(passphrase)
        passphrase = ""
        Task { await model.unlock(passphrase: secret) }
    }
}

extension View {
    func fieldStyle() -> some View {
        self
            .padding(.horizontal, 14)
            .frame(minHeight: 48)
            .background(Theme.panel)
            .foregroundStyle(Theme.fg)
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.line))
            .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}
