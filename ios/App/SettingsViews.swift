import SwiftUI

/// Settings: your number, speed, privacy, security, and erasing everything.
struct SettingsView: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @State private var copied = false
    @State private var showShred = false
    @State private var shredPass = ""
    @State private var confirmWipe = false
    @State private var showOwnerSetup = false
    @State private var lastError: String?
    @State private var nameDraft = ""
    @State private var showQR = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(model.accountNumber)
                        .font(.system(.title3, design: .monospaced))
                        .foregroundStyle(Theme.fg)
                        .privacySensitive()
                    Button(copied ? "Copied · clears in 60 s" : "Copy my number") {
                        ExpiringPasteboard.copy(model.accountNumber)
                        copied = true
                    }
                    Button { showQR = true } label: { Label("Show my QR code", systemImage: "qrcode") }
                } header: { Text("Your account number") } footer: {
                    Text("Give this to people so they can add you. It isn't linked to a phone number, email or name.")
                }

                Section {
                    TextField("Your name (optional)", text: $nameDraft)
                        .sensitiveInput()
                        .submitLabel(.done)
                        .onSubmit { model.setDisplayName(nameDraft) }
                    if nameDraft.trimmingCharacters(in: .whitespaces) != model.displayName {
                        Button("Save name") { model.setDisplayName(nameDraft); Haptics.success() }
                            .transition(.opacity)
                    }
                } header: { Text("Your name") } footer: {
                    Text("Optional. Shared only with your contacts, inside the encryption. Leave empty to share nothing; they see the name they gave you.")
                }

                Section {
                    Picker("Message speed", selection: Binding(get: { model.trafficMode }, set: { model.setTrafficMode($0) })) {
                        ForEach(TrafficMode.choices, id: \.self) { m in
                            VStack(alignment: .leading) {
                                Text(m.title)
                                Text(m.detail).font(.caption).foregroundStyle(Theme.muted)
                            }
                            .tag(m)
                        }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                } header: { Text("Message speed") } footer: {
                    Text("Same privacy in every mode: the decoy traffic just runs faster or slower. Fast uses more data and battery.")
                }

                Section {
                    Toggle("Let new people message me", isOn: Binding(get: { model.acceptNewContacts }, set: { model.setAcceptNewContacts($0) }))
                    Toggle("Delivery receipts ✓✓", isOn: Binding(get: { model.deliveryReceipts }, set: { model.setReceipts(delivery: $0, read: model.readReceipts) }))
                    Toggle("Read receipts", isOn: Binding(get: { model.readReceipts }, set: { model.setReceipts(delivery: model.deliveryReceipts, read: $0) }))
                    if BiometricVault.available {
                        Toggle("Unlock with \(BiometricVault.name)", isOn: Binding(get: { model.faceIDEnabled }, set: { model.setFaceID($0) }))
                    }
                    Picker("Disappearing messages in new chats", selection: Binding(
                        get: { DisappearOption.from(model.defaultDisappear) },
                        set: { model.setDefaultDisappear($0.seconds) }
                    )) {
                        ForEach(DisappearOption.allCases, id: \.self) { Text(DisappearOption.label($0.seconds)).tag($0) }
                    }
                    Picker("Auto-lock after", selection: Binding(get: { model.autoLockMinutes }, set: { model.setAutoLock(minutes: $0) })) {
                        Text("1 minute").tag(1)
                        Text("5 minutes").tag(5)
                        Text("15 minutes").tag(15)
                        Text("1 hour").tag(60)
                    }
                } header: { Text("Privacy") } footer: {
                    Text("With \"Let new people message me\" off, only people you've added can reach you; anyone else's messages are dropped without a trace. Read receipts tell senders when you've seen their message (off by default). Turning \(BiometricVault.name) off deletes the stored passphrase; you'll type it each time. Undertone also locks whenever your iPhone locks.")
                }

                Section {
                    Button("Shred deleted data") { showShred = true }
                    Button("Relay owner…") { showOwnerSetup = true }
                    if let n = model.notice { Text(n).font(.footnote).foregroundStyle(Theme.ok) }
                    if let e = model.errorText { Text(e).font(.footnote).foregroundStyle(Theme.warn) }
                } header: { Text("Security") } footer: {
                    Text("Shredding re-encrypts what's left under a brand-new Secure Enclave key and destroys the old one, so deleted messages can't be recovered from the phone's flash memory.")
                }

                if let err = lastError {
                    Section {
                        Text(err).font(.system(.caption, design: .monospaced)).foregroundStyle(Theme.muted).textSelection(.enabled)
                        Button("Copy error report") { ExpiringPasteboard.copy(err) }
                        Button("Clear") { model.clearLastError(); lastError = nil }
                    } header: { Text("Last error") } footer: {
                        Text("Where in the code something went wrong, and why. No keys, messages or contacts. Send it to whoever builds your app.")
                    }
                }

                Section {
                    Button("Erase everything on this iPhone", role: .destructive) { confirmWipe = true }
                } footer: {
                    Text("Deletes your account, every chat and every key, and destroys the Secure Enclave key so nothing can be recovered. You get a new account number. Can't be undone.")
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.bg)
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .alert("Shred deleted data", isPresented: $showShred) {
                SecureField("Passphrase", text: $shredPass)
                Button("Shred") {
                    let b = SecureBytes(shredPass)
                    shredPass = ""
                    Task { await model.shred(passphrase: b) }
                }
                Button("Cancel", role: .cancel) { shredPass = "" }
            } message: {
                Text("Enter your passphrase. Takes a few seconds.")
            }
            .confirmationDialog("Erase everything on this iPhone?", isPresented: $confirmWipe, titleVisibility: .visible) {
                Button("Erase everything", role: .destructive) {
                    dismiss()
                    model.wipeEverything()
                }
            } message: {
                Text("Your account, chats and keys are destroyed for good. Contacts will need your new number.")
            }
            .sheet(isPresented: $showOwnerSetup) { OwnerSetupView().environmentObject(model) }
            .sheet(isPresented: $showQR) { MyQRView().environmentObject(model) }
            .onAppear { model.notice = nil; model.errorText = nil; lastError = model.lastError(); nameDraft = model.displayName }
            .animation(.easeInOut, value: nameDraft)
        }
    }
}
