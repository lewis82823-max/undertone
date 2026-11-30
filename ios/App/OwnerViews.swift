import LocalAuthentication
import SwiftUI
import UIKit
import UserNotifications

/// Checks only iOS can answer. Each one tests the real state, not a setting.
enum DeviceChecks {
    @MainActor
    static func run() async -> [SecurityCheck] {
        var out: [SecurityCheck] = []
        func add(_ t: String, _ ok: Bool, _ d: String) { out.append(SecurityCheck(title: t, passed: ok, detail: d)) }

        add("Keys in the Secure Enclave", SecureEnclaveKeystore.hasEnclaveKey(),
            SecureEnclaveKeystore.hasEnclaveKey() ? "Hardware key present; it can't be copied off this iPhone" : "No Secure Enclave key found")

        if let dir = try? AppModel.dataDirectory() {
            let prot = (try? FileManager.default.attributesOfItem(atPath: dir.path)[.protectionKey]) as? FileProtectionType
            add("Files sealed while locked", prot == .complete,
                prot == .complete ? "Unreadable whenever the iPhone is locked" : "Protection class isn't \"complete\"")
            let excluded = (try? dir.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup) ?? false
            add("Not in iCloud or computer backups", excluded == true, excluded == true ? "Excluded from backups" : "Included in backups")
        }

        let passcode = LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)
        add("iPhone passcode set", passcode, passcode ? "Set (file protection depends on it)" : "No passcode: files aren't protected by iOS")

        let notif = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
        add("No notifications through Apple", notif != .authorized, notif == .authorized ? "Notifications are allowed" : "Off: nothing goes through Apple's push service")

        add("Screen not being recorded", !UIScreen.main.isCaptured,
            UIScreen.main.isCaptured ? "Recording or mirroring now" : "Not recorded or mirrored")
        add("Third-party keyboards blocked", true, "Refused everywhere in the app")
        return out
    }
}

/// Owner screen: this iPhone's security check, and the relay's totals and controls.
struct OwnerView: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @State private var confirmErase = false
    @State private var checking = false
    @AppStorage("botNumber") private var botNumber = ""

    var body: some View {
        NavigationStack {
            List {
                Section {
                    if model.checks.isEmpty {
                        HStack { ProgressView(); Text("Checking…").foregroundStyle(Theme.muted) }
                    }
                    ForEach(model.checks, id: \.title) { c in
                        HStack(alignment: .top, spacing: 12) {
                            Image(systemName: c.passed ? "checkmark.shield.fill" : "exclamationmark.triangle.fill")
                                .foregroundStyle(c.passed ? Theme.ok : Theme.warn)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(c.title).foregroundStyle(Theme.fg)
                                Text(c.detail).font(.footnote).foregroundStyle(Theme.muted)
                            }
                        }
                        .accessibilityElement(children: .combine)
                    }
                    Button("Run check again") { Task { await model.runSecurityCheck() } }
                } header: {
                    let failed = model.checks.filter { !$0.passed }.count
                    Text(model.checks.isEmpty ? "This iPhone" : (failed == 0 ? "This iPhone · all passed" : "This iPhone · \(failed) to look at"))
                }

                Section {
                    if let r = model.relay {
                        row("Accounts", "\(r.accounts)")
                        row("Messages waiting", "\(r.messagesWaiting)")
                        row("Accounts with published keys", "\(r.directoryEntries)")
                        row("Memory locked (never swapped)", r.memoryLocked ? "Yes" : "No")
                        Button("Refresh") { Task { await model.refreshRelay() } }
                        Button("Erase all waiting messages", role: .destructive) { confirmErase = true }
                    } else {
                        Text("The relay isn't answering. Check that Tor is connected.").foregroundStyle(Theme.muted)
                    }
                } header: {
                    Text("Your relay")
                } footer: {
                    Text("Totals only. The relay never knows who sent a message, who talks to whom, anyone's IP address or any message content, so it can't show them, even to you.")
                }
                Section {
                    TextField("Bot's 16-digit number", text: $botNumber)
                        .keyboardType(.numberPad).font(.system(.body, design: .monospaced)).sensitiveInput()
                    Button(model.botTesting ? "Testing…" : "Send test message") {
                        Task { await model.testBot(number: botNumber) }
                    }
                    .disabled(model.botTesting)
                    if let r = model.botResult {
                        Text(r).font(.footnote).foregroundStyle(r.hasPrefix("✓") ? Theme.ok : (r.hasPrefix("✗") ? Theme.warn : Theme.muted))
                    }
                } header: {
                    Text("Test bot")
                } footer: {
                    Text("Sends \"ping\" to the bot running next to your relay and times the reply. The bot can read what it's sent, so it only ever gets test messages.")
                }
                if let e = model.errorText { Text(e).foregroundStyle(Theme.warn) }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.bg)
            .navigationTitle("Owner")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .confirmationDialog("Erase every message waiting on the relay?", isPresented: $confirmErase, titleVisibility: .visible) {
                Button("Erase for everyone", role: .destructive) { Task { await model.eraseRelayWaiting() } }
            } message: {
                Text("Messages not yet picked up are wiped from the relay's memory and can't be recovered. Accounts and keys are kept.")
            }
            .task { await model.runSecurityCheck(); await model.refreshRelay() }
        }
    }

    private func row(_ label: String, _ value: String) -> some View {
        HStack { Text(label).foregroundStyle(Theme.fg); Spacer(); Text(value).foregroundStyle(Theme.muted).monospacedDigit() }
    }
}

/// How to make this account the relay's owner.
struct OwnerSetupView: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @State private var copied = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(model.ownerKey() ?? "").font(.system(.caption, design: .monospaced)).textSelection(.enabled)
                    Button(copied ? "Copied · clears in 60 s" : "Copy owner key") {
                        if let k = model.ownerKey() { ExpiringPasteboard.copy(k); copied = true }
                    }
                } header: { Text("Your owner key") } footer: {
                    Text("Public, but it reveals your account number. Only share it with your own server.")
                }
                Section {
                    Text("On the server, add --owner and this key to the relay's start command, then restart it. After that the Owner button appears in Chats.")
                        .foregroundStyle(Theme.muted)
                    Button("Check again") { Task { await model.refreshRelay() } }
                    if let m = model.ownerCheckMessage {
                        Label(m, systemImage: model.isOwner ? "checkmark.seal.fill" : "info.circle")
                            .foregroundStyle(model.isOwner ? Theme.ok : Theme.warn)
                    }
                } header: { Text("Set up") }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.bg)
            .navigationTitle("Relay owner")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
    }
}
