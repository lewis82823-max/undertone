import Foundation
import SwiftUI
import UIKit

/// Owns the Rust engine and drives its lifecycle.
///
/// * background → `engine.onBackground()` (wipes the cached passphrase key; no
///   network while backgrounded)
/// * device locks → `engine.lock()` immediately
/// * idle in the foreground for `idleLock`, or backgrounded longer than
///   `backgroundLock` → `engine.lock()`
@MainActor
final class AppModel: ObservableObject {
    enum Phase: Equatable { case starting, noSecureEnclave, create, intro, unlock, ready }
    enum TorState: Equatable { case notConfigured, connecting(Float), connected, failed }

    @Published private(set) var phase: Phase = .starting
    @Published private(set) var accountNumber = ""
    @Published private(set) var contacts: [ContactInfo] = []
    @Published private(set) var messages: [String: [MessageItem]] = [:]
    @Published private(set) var unread: [String: Int] = [:]
    @Published private(set) var tor: TorState = .notConfigured
    @Published private(set) var trafficMode: TrafficMode = .normal
    /// The relay recognised this account as its owner (`--owner`).
    @Published private(set) var isOwner = false
    @Published private(set) var relay: RelayStatus?
    /// Result of the last owner check, in words (for the setup screen).
    @Published private(set) var ownerCheckMessage: String?
    @Published private(set) var checks: [SecurityCheck] = []
    @Published private(set) var botResult: String?
    /// A short confirmation to show in Settings (e.g. after shredding).
    @Published var notice: String?

    // Settings, saved on this phone (choices only, never content).
    @Published private(set) var autoLockMinutes = 5
    @Published private(set) var defaultDisappear: UInt32?
    @Published private(set) var acceptNewContacts = true
    @Published private(set) var faceIDEnabled = true
    @Published private(set) var deliveryReceipts = true
    @Published private(set) var readReceipts = false
    @Published private(set) var displayName: String = ""
    private static let kFaceID = "faceIDUnlock"
    private static let kDelivery = "deliveryReceipts"
    private static let kRead = "readReceipts"
    private static let kAutoLock = "autoLockMinutes"
    private static let kDefaultDisappear = "defaultDisappearSecs"
    private static let kAcceptNew = "acceptNewContacts"
    @Published private(set) var botTesting = false
    @Published var busy = false
    @Published var errorText: String?

    /// Lock after this long without interaction in the foreground (a setting).
    var idleLock: TimeInterval { TimeInterval(autoLockMinutes * 60) }
    /// Lock if the app was in the background longer than this.
    let backgroundLock: TimeInterval = 60

    private var engine: Engine?
    private var lastActivity = Date()
    private var backgroundedAt: Date?
    private var idleTimer: Timer?
    private var observers: [NSObjectProtocol] = []
    private var openConversation: String?

    // MARK: Start-up

    func start() {
        guard engine == nil else { return }
        do {
            let dir = try Self.dataDirectory()
            let e = try Engine(dataDir: dir.path, keys: SecureEnclaveKeystore())
            e.setListener(listener: Listener(model: self))
            engine = e
            let saved = TrafficMode(storageKey: UserDefaults.standard.string(forKey: Self.trafficModeKey))
            e.setTrafficMode(mode: saved)
            trafficMode = saved
            applySettings(to: e)
            phase = e.hasAccount() ? .unlock : .create
        } catch {
            phase = .noSecureEnclave
        }
        let nc = NotificationCenter.default
        // The device is locking: lock at once (keys and database key leave memory).
        observers.append(nc.addObserver(forName: UIApplication.protectedDataWillBecomeUnavailableNotification,
                                        object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.lock() }
        })
        idleTimer = Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.checkIdle() }
        }
    }

    /// App data: Application Support/Undertone, excluded from backups, and file
    /// protection "complete" (unreadable while the device is locked).
    static func dataDirectory() throws -> URL {
        let fm = FileManager.default
        var dir = try fm.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("Undertone", isDirectory: true)
        try fm.createDirectory(at: dir, withIntermediateDirectories: true,
                               attributes: [.protectionKey: FileProtectionType.complete])
        try fm.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: dir.path)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try dir.setResourceValues(values)
        return dir
    }

    // MARK: Lifecycle

    func scenePhaseChanged(_ phase: ScenePhase) {
        switch phase {
        case .background:
            backgroundedAt = Date()
            engine?.onBackground()
        case .active:
            if let t = backgroundedAt, Date().timeIntervalSince(t) > backgroundLock {
                lock()
            } else {
                engine?.onForeground()
            }
            backgroundedAt = nil
            touch()
        default:
            break // .inactive: the privacy shield covers the screen; nothing else changes
        }
    }

    func touch() { lastActivity = Date() }

    private func checkIdle() {
        if self.phase == .ready && Date().timeIntervalSince(lastActivity) > idleLock {
            lock()
        }
    }

    func lock() {
        guard let e = engine, e.isUnlocked() else { return }
        e.lock()
        contacts = []
        messages = [:]
        isOwner = false
        relay = nil
        checks = []
        unread = [:]
        accountNumber = ""
        tor = .notConfigured
        phase = .unlock
    }

    // MARK: Account

    /// Creates the account; the passphrase is typed once. With Face ID on, it's
    /// kept behind Face ID so it never has to be typed again (except as a fallback).
    func createAccount(passphrase: SecureBytes) async {
        guard let e = engine, !passphrase.isEmpty else { return }
        let keep = faceIDEnabled
        await run {
            defer { passphrase.wipe() }
            return try passphrase.withData { data -> String in
                let number = try e.createAccount(passphrase: data)
                if keep { BiometricVault.store(data) }
                return number
            }
        } then: { number in
            self.accountNumber = number
            withAnimation(.spring(response: 0.5, dampingFraction: 0.85)) { self.phase = .intro }
        }
    }

    /// The introduction was swiped through (shown once, after creating the account).
    func finishOnboarding() {
        withAnimation(.easeInOut(duration: 0.35)) { phase = .ready }
        reloadContacts()
        startTor()
    }

    func unlock(passphrase: SecureBytes) async {
        guard let e = engine, !passphrase.isEmpty else { return }
        let keep = faceIDEnabled
        await run {
            defer { passphrase.wipe() }
            try passphrase.withData { data in
                try e.unlock(passphrase: data)
                if keep { BiometricVault.store(data) }
            }
        } then: { _ in
            self.afterUnlock(e)
        }
    }

    /// Unlocks with Face ID if it's on and a passphrase is stored. Quietly does
    /// nothing if cancelled; the passphrase field stays as the fallback.
    func unlockWithBiometrics() async {
        guard let e = engine, faceIDEnabled, BiometricVault.hasStoredPassphrase, !busy else { return }
        await run {
            guard let secret = BiometricVault.load(reason: "Unlock Undertone") else { throw BiometricCancelled() }
            defer { secret.wipe() }
            do {
                try secret.withData { try e.unlock(passphrase: $0) }
            } catch UndertoneError.Unlock {
                // The stored passphrase no longer works: forget it, type it once more.
                BiometricVault.remove()
                throw UndertoneError.Unlock
            }
        } then: { _ in
            self.afterUnlock(e)
        }
        if errorText == "" { errorText = nil }
    }

    private func afterUnlock(_ e: Engine) {
        accountNumber = (try? e.accountNumber()) ?? ""
        displayName = e.displayName() ?? ""
        withAnimation(.easeInOut(duration: 0.3)) { phase = .ready }
        reloadContacts()
        startTor()
    }

    /// Runs slow engine work (Argon2id takes about a second) off the main thread.
    private func run<T: Sendable>(_ work: @escaping () throws -> T, then: @escaping (T) -> Void) async {
        busy = true
        errorText = nil
        let result = await Task.detached(priority: .userInitiated) { Result { try work() } }.value
        busy = false
        switch result {
        case .success(let v): then(v)
        case .failure(let e): errorText = Self.describe(e)
        }
    }

    static func describe(_ error: Error) -> String {
        switch error as? UndertoneError {
        case .Unlock?: return "Wrong passphrase, or this isn't the iPhone this account was made on."
        case .Keystore?: return "The Secure Enclave isn't available on this device."
        case .InvalidInvite?: return "That invite code isn't valid. Copy the whole code and try again."
        case .NotConnected?: return "Not connected to Tor yet. Your message wasn't sent."
        case .TooLong?: return "That message is too long. Split it into shorter messages."
        case .Locked?: return "Undertone is locked."
        case .AlreadyExists?: return "An account already exists on this iPhone."
        case .NotFound?: return "No Undertone account with that number. Check the 16 digits."
        case .UnknownContact?: return "Unknown contact."
        default:
            if error is BiometricCancelled { return "" }
            return "Something went wrong."
        }
    }

    // MARK: Settings

    private func applySettings(to e: Engine) {
        let d = UserDefaults.standard
        autoLockMinutes = (d.object(forKey: Self.kAutoLock) as? Int) ?? 5
        let secs = (d.object(forKey: Self.kDefaultDisappear) as? Int) ?? 0
        defaultDisappear = secs > 0 ? UInt32(secs) : nil
        acceptNewContacts = (d.object(forKey: Self.kAcceptNew) as? Bool) ?? true
        faceIDEnabled = ((d.object(forKey: Self.kFaceID) as? Bool) ?? true) && BiometricVault.available
        deliveryReceipts = (d.object(forKey: Self.kDelivery) as? Bool) ?? true
        readReceipts = (d.object(forKey: Self.kRead) as? Bool) ?? false
        e.setReceipts(delivery: deliveryReceipts, read: readReceipts)
        e.setAcceptNewContacts(accept: acceptNewContacts)
        e.setDefaultDisappearing(seconds: defaultDisappear)
    }

    func setAutoLock(minutes: Int) {
        autoLockMinutes = minutes
        UserDefaults.standard.set(minutes, forKey: Self.kAutoLock)
    }

    func setDefaultDisappear(_ seconds: UInt32?) {
        defaultDisappear = seconds
        UserDefaults.standard.set(Int(seconds ?? 0), forKey: Self.kDefaultDisappear)
        engine?.setDefaultDisappearing(seconds: seconds)
    }

    func setAcceptNewContacts(_ accept: Bool) {
        acceptNewContacts = accept
        UserDefaults.standard.set(accept, forKey: Self.kAcceptNew)
        engine?.setAcceptNewContacts(accept: accept)
    }

    func setFaceID(_ on: Bool) {
        faceIDEnabled = on && BiometricVault.available
        UserDefaults.standard.set(on, forKey: Self.kFaceID)
        if !on { BiometricVault.remove() }
    }

    func setReceipts(delivery: Bool, read: Bool) {
        deliveryReceipts = delivery
        readReceipts = read
        UserDefaults.standard.set(delivery, forKey: Self.kDelivery)
        UserDefaults.standard.set(read, forKey: Self.kRead)
        engine?.setReceipts(delivery: delivery, read: read)
    }

    /// The name shared with contacts ("" = none).
    func setDisplayName(_ name: String) {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            try engine?.setDisplayName(name: trimmed.isEmpty ? nil : trimmed)
            displayName = trimmed
            notice = trimmed.isEmpty ? "You no longer share a name." : "Your name is shared with your contacts."
        } catch {
            errorText = Self.describe(error)
        }
    }

    @Published private(set) var notes: [NoteItem] = []

    func archive(_ c: ContactInfo, _ archived: Bool) {
        try? engine?.archiveChat(accountNumber: c.accountNumber, archived: archived)
        withAnimation(.spring(response: 0.4, dampingFraction: 0.85)) { reloadContacts() }
        Haptics.soft()
    }

    func block(_ c: ContactInfo, _ blocked: Bool) {
        try? engine?.blockContact(accountNumber: c.accountNumber, blocked: blocked)
        reloadContacts()
        Haptics.tap()
    }

    func reloadNotes() { notes = (try? engine?.notes()) ?? [] }

    func addNote(_ text: String) -> Bool {
        let bytes = SecureBytes(text)
        defer { bytes.wipe() }
        do {
            try bytes.withData { try engine?.addNote(text: $0) }
            withAnimation(.spring(response: 0.35, dampingFraction: 0.8)) { reloadNotes() }
            Haptics.tap()
            return true
        } catch {
            errorText = Self.describe(error)
            return false
        }
    }

    func deleteNote(_ n: NoteItem) {
        try? engine?.deleteNote(id: n.id)
        withAnimation { reloadNotes() }
    }

    func draft(for c: ContactInfo) -> String { ((try? engine?.draft(accountNumber: c.accountNumber)) ?? nil) ?? "" }

    func saveDraft(_ text: String, for c: ContactInfo) {
        try? engine?.setDraft(accountNumber: c.accountNumber, text: text)
    }

    func pin(_ c: ContactInfo, _ pinned: Bool) {
        try? engine?.pinChat(accountNumber: c.accountNumber, pinned: pinned)
        withAnimation(.spring(response: 0.4, dampingFraction: 0.85)) { reloadContacts() }
    }

    func search(_ query: String) -> [SearchHit] {
        guard query.trimmingCharacters(in: .whitespaces).count >= 2 else { return [] }
        return (try? engine?.search(query: query)) ?? []
    }

    func markRead(_ c: ContactInfo) {
        try? engine?.markRead(accountNumber: c.accountNumber)
        reloadContacts()
    }

    func rename(_ c: ContactInfo, to name: String) {
        try? engine?.renameContact(accountNumber: c.accountNumber, name: name)
        reloadContacts()
    }

    func deleteChat(_ c: ContactInfo) {
        try? engine?.deleteContact(accountNumber: c.accountNumber)
        messages[c.accountNumber] = nil
        unread[c.accountNumber] = nil
        if openConversation == c.accountNumber { openConversation = nil }
        reloadContacts()
    }

    /// Re-encrypts what's left under a brand-new Secure Enclave key and destroys
    /// the old one, so deleted messages can't be recovered from flash memory.
    func shred(passphrase: SecureBytes) async {
        guard let e = engine, !passphrase.isEmpty else { return }
        await run {
            defer { passphrase.wipe() }
            try passphrase.withData { try e.secureCompact(passphrase: $0) }
        } then: { _ in
            self.notice = "Deleted data shredded: old copies can't be decrypted any more."
        }
    }

    /// Erases this iPhone's account: locks, destroys the Secure Enclave keys
    /// (crypto-erasure: whatever remains on flash can't be decrypted), deletes
    /// all files and settings, and starts fresh.
    func wipeEverything() {
        engine?.lock()
        engine = nil
        SecureEnclaveKeystore.deleteAllKeys()
        if let dir = try? Self.dataDirectory() { try? FileManager.default.removeItem(at: dir) }
        if let id = Bundle.main.bundleIdentifier { UserDefaults.standard.removePersistentDomain(forName: id) }
        contacts = []; messages = [:]; unread = [:]; accountNumber = ""
        isOwner = false; relay = nil; checks = []; botResult = nil; notice = nil
        tor = .notConfigured
        trafficMode = .normal
        openConversation = nil
        do {
            let dir = try Self.dataDirectory()
            let e = try Engine(dataDir: dir.path, keys: SecureEnclaveKeystore())
            e.setListener(listener: Listener(model: self))
            engine = e
            applySettings(to: e)
            phase = .create
        } catch {
            phase = .noSecureEnclave
        }
    }

    // MARK: Speed

    private static let trafficModeKey = "trafficMode"

    /// Only ever called when the user picks a mode, never automatically.
    func setTrafficMode(_ mode: TrafficMode) {
        engine?.setTrafficMode(mode: mode)
        trafficMode = mode
        UserDefaults.standard.set(mode.storageKey, forKey: Self.trafficModeKey)
    }

    // MARK: Tor

    private func startTor() {
        guard let e = engine else { return }
        let onion = (Bundle.main.object(forInfoDictionaryKey: "UndertoneRelayOnion") as? String) ?? ""
        let port = UInt16((Bundle.main.object(forInfoDictionaryKey: "UndertoneRelayPort") as? String) ?? "443") ?? 443
        guard onion.hasSuffix(".onion") else { tor = .notConfigured; return }
        do {
            let fm = FileManager.default
            let base = try Self.dataDirectory()
            let state = base.appendingPathComponent("tor-state", isDirectory: true)
            let cache = base.appendingPathComponent("tor-cache", isDirectory: true)
            for d in [state, cache] {
                try fm.createDirectory(at: d, withIntermediateDirectories: true,
                                       attributes: [.protectionKey: FileProtectionType.complete])
            }
            try e.startTor(onion: onion, port: port, stateDir: state.path, cacheDir: cache.path)
            tor = .connecting(0)
        } catch {
            tor = .failed
        }
    }

    fileprivate func torStatus(ready: Bool, progress: Float) {
        let wasConnected = tor == .connected
        tor = ready ? .connected : .connecting(progress)
        if ready && !wasConnected {
            Task { await refreshRelay() }
        }
    }

    /// The engine's last recorded internal error, for reporting.
    func lastError() -> String? { engine?.lastError() }
    func clearLastError() { engine?.clearLastError() }

    /// Tor's own status line (why it's stuck, if it is).
    func torStatusText() -> String { engine?.torStatusText() ?? "Not started." }

    /// Try connecting to Tor again right now (it also retries by itself).
    func retryTor() { engine?.retryTor() }

    // MARK: Owner

    func ownerKey() -> String? { try? engine?.ownerKey() }

    /// Asks the relay (over Tor, off the main thread) whether we're its owner,
    /// and for its totals if so.
    func refreshRelay() async {
        guard let e = engine else { return }
        // .failure: no answer (Tor down) — keep what we had. .success(nil): not the owner.
        ownerCheckMessage = "Asking your relay over Tor…"
        let r: Result<RelayStatus?, Error> = await Task.detached(priority: .utility) { Result { try e.relayStatus() } }.value
        switch r {
        case .success(let answer?):
            relay = answer
            isOwner = true
            ownerCheckMessage = "Your relay answered and recognises you as its owner."
        case .success(nil):
            relay = nil
            isOwner = false
            ownerCheckMessage = "Your relay answered, but doesn't recognise this key. The key on the server (/etc/undertone.env) doesn't match the one above."
        case .failure:
            ownerCheckMessage = tor == .connected
                ? "Couldn't reach your relay. Tor is connected, so the relay itself isn't answering: check it's running on the server (systemctl is-active undertone)."
                : "Tor isn't connected yet. Wait for \"Tor connected\", then check again."
        }
    }

    /// Owner only: erases every message waiting on the relay, for everyone.
    func eraseRelayWaiting() async {
        guard let e = engine else { return }
        await run { () -> RelayStatus? in try e.relayEraseWaiting() } then: { r in
            if let r { self.relay = r }
        }
    }

    /// Sends "ping" to the test bot (adding it as a contact the first time) and
    /// waits up to 90 s for its reply. Proves the whole path end to end.
    func testBot(number: String) async {
        guard let e = engine, !botTesting else { return }
        let digits = number.filter(\.isNumber)
        guard digits.count == 16 else { botResult = "Enter the bot's 16-digit number first."; return }
        botTesting = true
        botResult = "Sending a test message over Tor…"
        let started = Date()
        let outcome: Result<Void, Error> = await Task.detached(priority: .userInitiated) { () async -> Result<Void, Error> in
            do {
                let existing = try e.contacts().first { $0.accountNumber.filter(\.isNumber) == digits }
                let account = try existing?.accountNumber ?? e.addContactByNumber(accountNumber: digits, name: "Test bot").accountNumber
                let before = try e.messages(accountNumber: account).filter { !$0.outgoing }.count
                _ = try e.sendMessage(accountNumber: account, text: Data("ping".utf8), replyTo: nil)
                for _ in 0..<90 {
                    try await Task.sleep(nanoseconds: 1_000_000_000)
                    if try e.messages(accountNumber: account).filter({ !$0.outgoing }).count > before { return .success(()) }
                }
                return .failure(BotTimeout())
            } catch {
                return .failure(error)
            }
        }.value
        botTesting = false
        reloadContacts()
        switch outcome {
        case .success:
            botResult = "✓ The bot replied in \(Int(Date().timeIntervalSince(started))) s. Encryption, Tor, your relay and the key directory all work."
        case .failure(let err) where err is BotTimeout:
            botResult = "✗ No reply within 90 s. Check the bot is running on the server (systemctl is-active undertone-bot)."
        case .failure(let err):
            botResult = "✗ " + Self.describe(err)
        }
    }

    /// The engine's checks plus the ones only iOS can answer.
    func runSecurityCheck() async {
        guard let e = engine else { return }
        var all = await Task.detached(priority: .utility) { e.securityReport() }.value
        all.append(contentsOf: await DeviceChecks.run())
        checks = all
    }

    // MARK: Contacts and messages

    func reloadContacts() {
        contacts = (try? engine?.contacts()) ?? []
    }

    func inviteCode() -> String? { try? engine?.inviteCode() }

    func addContact(invite: String, name: String) -> Bool {
        do {
            _ = try engine?.addContact(invite: invite, name: name)
            reloadContacts()
            return true
        } catch {
            errorText = Self.describe(error)
            return false
        }
    }

    /// Looks the number up in the relay's directory over Tor (a few seconds),
    /// off the main thread. The contact starts unverified.
    func addContact(number: String, name: String) async -> Bool {
        guard let e = engine else { return false }
        var added = false
        await run { () -> Bool in
            _ = try e.addContactByNumber(accountNumber: number, name: name)
            return true
        } then: { ok in
            added = ok
            self.reloadContacts()
        }
        return added
    }

    func safetyNumber(_ c: ContactInfo) -> String { (try? engine?.safetyNumber(accountNumber: c.accountNumber)) ?? "" }

    func setVerified(_ c: ContactInfo, _ v: Bool) {
        try? engine?.setVerified(accountNumber: c.accountNumber, verified: v)
        reloadContacts()
    }

    func setDisappearing(_ c: ContactInfo, seconds: UInt32?) {
        try? engine?.setDisappearing(accountNumber: c.accountNumber, seconds: seconds)
        reloadContacts()
    }

    func open(_ c: ContactInfo) {
        openConversation = c.accountNumber
        reloadMessages(c.accountNumber)
        markRead(c)
    }

    func close() { openConversation = nil }

    func reloadMessages(_ account: String) {
        messages[account] = (try? engine?.messages(accountNumber: account)) ?? []
    }

    fileprivate func received(from account: String) {
        if openConversation == account {
            withAnimation(.spring(response: 0.35, dampingFraction: 0.8)) { reloadMessages(account) }
            try? engine?.markRead(accountNumber: account)
            Haptics.soft()
        }
        withAnimation(.spring(response: 0.4, dampingFraction: 0.85)) { reloadContacts() }
    }

    /// An edit, deletion, reaction, receipt or name change in a chat.
    fileprivate func updated(_ account: String) {
        if openConversation == account {
            withAnimation(.spring(response: 0.3, dampingFraction: 0.8)) { reloadMessages(account) }
        }
        reloadContacts()
    }

    func send(_ text: String, to c: ContactInfo, replyTo: String? = nil) -> Bool {
        let bytes = SecureBytes(text)
        defer { bytes.wipe() }
        do {
            _ = try bytes.withData { try engine?.sendMessage(accountNumber: c.accountNumber, text: $0, replyTo: replyTo) }
            errorText = nil
            withAnimation(.spring(response: 0.35, dampingFraction: 0.8)) { reloadMessages(c.accountNumber) }
            reloadContacts()
            Haptics.tap()
            return true
        } catch {
            errorText = Self.describe(error)
            Haptics.error()
            return false
        }
    }

    func edit(_ m: MessageItem, to text: String, in c: ContactInfo) -> Bool {
        guard let uid = m.uid else { return false }
        let bytes = SecureBytes(text)
        defer { bytes.wipe() }
        do {
            try bytes.withData { try engine?.editMessage(accountNumber: c.accountNumber, uid: uid, text: $0) }
            errorText = nil
            withAnimation { reloadMessages(c.accountNumber) }
            Haptics.tap()
            return true
        } catch {
            errorText = Self.describe(error)
            return false
        }
    }

    func deleteForEveryone(_ m: MessageItem, in c: ContactInfo) {
        guard let uid = m.uid else { return }
        do {
            try engine?.deleteForEveryone(accountNumber: c.accountNumber, uid: uid)
            withAnimation(.easeOut(duration: 0.25)) { reloadMessages(c.accountNumber) }
            reloadContacts()
            Haptics.tap()
        } catch {
            errorText = Self.describe(error)
        }
    }

    func react(_ m: MessageItem, _ emoji: String?, in c: ContactInfo) {
        guard let uid = m.uid else { return }
        do {
            try engine?.react(accountNumber: c.accountNumber, uid: uid, emoji: emoji)
            withAnimation(.spring(response: 0.3, dampingFraction: 0.6)) { reloadMessages(c.accountNumber) }
            Haptics.soft()
        } catch {
            errorText = Self.describe(error)
        }
    }

    func delete(_ m: MessageItem, in c: ContactInfo) {
        try? engine?.deleteMessage(id: m.id)
        reloadMessages(c.accountNumber)
    }
}

/// Engine callbacks arrive on a Rust thread; hop to the main actor. `@unchecked`
/// because of the weak reference: it is only ever read to hop to the main actor.
private final class Listener: EventListener, @unchecked Sendable {
    weak var model: AppModel?
    init(model: AppModel) { self.model = model }

    func onMessage(accountNumber: String) {
        Task { @MainActor [weak model] in model?.received(from: accountNumber) }
    }

    func onUpdate(accountNumber: String) {
        Task { @MainActor [weak model] in model?.updated(accountNumber) }
    }

    func onTorStatus(ready: Bool, progress: Float) {
        Task { @MainActor [weak model] in model?.torStatus(ready: ready, progress: progress) }
    }
}

private struct BotTimeout: Error {}
private struct BiometricCancelled: Error {}

/// Small, consistent haptics.
enum Haptics {
    static func tap() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    static func soft() { UIImpactFeedbackGenerator(style: .soft).impactOccurred() }
    static func error() { UINotificationFeedbackGenerator().notificationOccurred(.error) }
    static func success() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
}
