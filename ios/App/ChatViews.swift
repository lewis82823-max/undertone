import SwiftUI

/// Screen 2: chats.
struct ChatsView: View {
    @EnvironmentObject private var model: AppModel
    @State private var search = ""
    @State private var adding = false
    @State private var showOwner = false
    @State private var showOwnerSetup = false
    @State private var torInfo: String?
    @State private var showSettings = false

    private var shown: [ContactInfo] {
        search.isEmpty ? model.contacts : model.contacts.filter { $0.name.localizedCaseInsensitiveContains(search) }
    }

    var body: some View {
        VStack(spacing: 0) {
            List {
                ForEach(shown, id: \.accountNumber) { c in
                    NavigationLink(value: c) { ChatRow(contact: c, unread: model.unread[c.accountNumber] ?? 0) }
                        .listRowBackground(Theme.bg)
                        .listRowSeparatorTint(Theme.line)
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .searchable(text: $search, prompt: "Search chats")
            .overlay {
                if model.contacts.isEmpty {
                    ContentUnavailableView("No chats yet", systemImage: "person.2",
                                           description: Text("Tap New chat and enter someone's account number. Your own number is in Settings."))
                }
            }
            VStack(spacing: 12) {
                Label("No names or previews leave this phone. Notifications are off.", systemImage: "lock")
                    .font(.footnote).foregroundStyle(Theme.muted)
                Button { adding = true } label: { Label("New chat", systemImage: "plus") }
                    .buttonStyle(PrimaryButtonStyle())
            }
            .padding(.horizontal, 20).padding(.bottom, 12)
        }
        .background(Theme.bg)
        .navigationTitle("Chats")
        .navigationDestination(for: ContactInfo.self) { ConversationView(contact: $0) }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { torInfo = model.torStatusText() } label: { TorPill(state: model.tor) }
                    .buttonStyle(.plain)
                    .accessibilityHint("Shows Tor's status details")
            }
            if model.isOwner {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showOwner = true } label: { Image(systemName: "crown") }.accessibilityLabel("Owner")
                }
            }
            ToolbarItem(placement: .topBarLeading) {
                Button { model.lock() } label: { Image(systemName: "lock") }.accessibilityLabel("Lock now")
            }
            ToolbarItem(placement: .topBarLeading) {
                Button { showSettings = true } label: { Image(systemName: "gearshape") }.accessibilityLabel("Settings")
            }
            ToolbarItem(placement: .topBarLeading) {
                Menu {
                    Picker("Message speed", selection: Binding(get: { model.trafficMode },
                                                               set: { model.setTrafficMode($0) })) {
                        ForEach(TrafficMode.choices, id: \.self) { m in
                            Text("\(m.title) · \(m.detail)").tag(m)
                        }
                    }
                    Text("Same privacy in every mode: the decoy traffic just runs faster or slower.")
                    Divider()
                    Button("Relay owner…") { showOwnerSetup = true }
                } label: {
                    Image(systemName: model.trafficMode == .fast ? "hare" : (model.trafficMode == .lowData ? "tortoise" : "speedometer"))
                }
                .accessibilityLabel("Message speed: \(model.trafficMode.title)")
            }
        }
        .sheet(isPresented: $adding) { AddContactView().environmentObject(model) }
        .alert("Tor status", isPresented: Binding(get: { torInfo != nil }, set: { if !$0 { torInfo = nil } })) {
            Button("Retry now") { model.retryTor(); torInfo = nil }
            Button("Refresh") { torInfo = model.torStatusText() }
            Button("OK", role: .cancel) { torInfo = nil }
        } message: {
            Text(torInfo ?? "")
        }
        .sheet(isPresented: $showOwner) { OwnerView().environmentObject(model) }
        .sheet(isPresented: $showSettings) { SettingsView().environmentObject(model) }
        .sheet(isPresented: $showOwnerSetup) { OwnerSetupView().environmentObject(model) }
    }
}

struct ChatRow: View {
    let contact: ContactInfo
    let unread: Int

    var body: some View {
        HStack(spacing: 12) {
            Avatar(name: contact.name)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(contact.name).font(.headline).foregroundStyle(Theme.fg)
                    if contact.verified {
                        Image(systemName: "checkmark.shield").foregroundStyle(Theme.ok).accessibilityLabel("Verified")
                    }
                }
                if !contact.verified {
                    Label("Not verified yet", systemImage: "exclamationmark.triangle")
                        .font(.subheadline).foregroundStyle(Theme.warn)
                } else if let s = contact.disappearAfterSecs {
                    Label("Disappearing · \(DisappearOption.label(s))", systemImage: "timer")
                        .font(.subheadline).foregroundStyle(Theme.muted)
                } else if unread > 0 {
                    Text(unread == 1 ? "1 new message" : "\(unread) new messages")
                        .font(.subheadline).foregroundStyle(Theme.muted)
                }
            }
            Spacer()
            if unread > 0 {
                Text("\(unread)").font(.caption.bold()).padding(.horizontal, 7).padding(.vertical, 2)
                    .background(Theme.accent).foregroundStyle(Theme.onAccent).clipShape(Capsule())
            }
        }
        .padding(.vertical, 6)
    }
}

struct TorPill: View {
    let state: AppModel.TorState
    var body: some View {
        let (text, color): (String, Color) = {
            switch state {
            case .connected: return ("Tor connected", Theme.ok)
            case .connecting(let p): return ("Tor \(Int(p * 100))%", Theme.warn)
            case .failed: return ("Tor failed", Theme.warn)
            case .notConfigured: return ("No relay set", Theme.muted)
            }
        }()
        return HStack(spacing: 6) {
            Circle().fill(color).frame(width: 8, height: 8)
            Text(text).font(.caption.weight(.semibold)).foregroundStyle(color)
        }
        .padding(.horizontal, 10).padding(.vertical, 6)
        .background(color.opacity(0.12)).clipShape(Capsule())
        .accessibilityElement(children: .combine)
    }
}

/// Add someone by their account number (looked up in the relay's directory) or
/// by swapping invite codes (copied with a 60-second clipboard expiry).
struct AddContactView: View {
    enum Method: String, CaseIterable { case number = "Account number", invite = "Invite code" }

    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @State private var method = Method.number
    @State private var number = ""
    @State private var invite = ""
    @State private var name = ""
    @State private var copied = false

    private var digits: String { number.filter(\.isNumber) }
    private var canAdd: Bool {
        switch method {
        case .number: return digits.count == 16 && !model.busy
        case .invite: return !invite.isEmpty
        }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Add by", selection: $method) {
                        ForEach(Method.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }
                    .pickerStyle(.segmented)
                }
                switch method {
                case .number:
                    Section {
                        TextField("16-digit account number", text: $number)
                            .keyboardType(.numberPad).font(.system(.body, design: .monospaced)).sensitiveInput()
                        TextField("Their name (only on this phone)", text: $name).sensitiveInput()
                    } footer: {
                        Text("Their keys are fetched from your relay over Tor. The relay can't read your messages, but it could hand out the wrong keys, so compare safety numbers in person before trusting this chat.")
                    }
                case .invite:
                    Section {
                        Button(copied ? "Copied · clears in 60 s" : "Copy my invite code") {
                            if let code = model.inviteCode() {
                                ExpiringPasteboard.copy(code)
                                copied = true
                            }
                        }
                    } header: { Text("1 · Send yours") } footer: {
                        Text("Share it through any channel. It contains only public keys, but it reveals your account number.")
                    }
                    Section {
                        TextField("Paste their invite code", text: $invite, axis: .vertical)
                            .lineLimit(3...6).font(.system(.footnote, design: .monospaced)).sensitiveInput()
                        TextField("Their name (only on this phone)", text: $name).sensitiveInput()
                    } header: { Text("2 · Add theirs") } footer: {
                        Text("Then compare safety numbers in person to make sure no one is in the middle.")
                    }
                }
                if model.busy { HStack { ProgressView(); Text("Looking up over Tor…").foregroundStyle(Theme.muted) } }
                if let e = model.errorText { Text(e).foregroundStyle(Theme.warn) }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.bg)
            .navigationTitle("New chat")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Add") {
                        switch method {
                        case .number:
                            Task {
                                if await model.addContact(number: digits, name: name) { number = ""; dismiss() }
                            }
                        case .invite:
                            if model.addContact(invite: invite, name: name) { invite = ""; dismiss() }
                        }
                    }
                    .disabled(!canAdd)
                }
            }
        }
    }
}

enum DisappearOption: CaseIterable {
    case off, fiveMinutes, hour, day, week

    var seconds: UInt32? {
        switch self {
        case .off: return nil
        case .fiveMinutes: return 300
        case .hour: return 3600
        case .day: return 86_400
        case .week: return 604_800
        }
    }

    static func from(_ s: UInt32?) -> DisappearOption {
        allCases.first { $0.seconds == s } ?? .off
    }

    static func label(_ s: UInt32?) -> String {
        switch s {
        case nil: return "Off"
        case 300?: return "5 minutes"
        case 3600?: return "1 hour"
        case 86_400?: return "1 day"
        case 604_800?: return "1 week"
        case let v?: return "\(v) s"
        }
    }
}

/// Screen 3: a conversation.
struct ConversationView: View {
    @EnvironmentObject private var model: AppModel
    let contact: ContactInfo
    @State private var draft = ""
    @State private var showSafety = false
    @State private var renaming = false
    @State private var newName = ""
    @State private var confirmDelete = false
    @Environment(\.dismiss) private var dismissChat

    private var current: ContactInfo {
        model.contacts.first { $0.accountNumber == contact.accountNumber } ?? contact
    }
    private var items: [MessageItem] { model.messages[contact.accountNumber] ?? [] }

    var body: some View {
        VStack(spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 8) {
                        Text("End-to-end encrypted, post-quantum. Sent over Tor inside constant cover traffic.")
                            .font(.caption).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                            .padding(10).background(Theme.panel).clipShape(RoundedRectangle(cornerRadius: 12))
                            .padding(.bottom, 8)
                        ForEach(items, id: \.id) { m in
                            Bubble(message: m)
                                .id(m.id)
                                .contextMenu {
                                    Button(role: .destructive) { model.delete(m, in: current) } label: { Label("Delete", systemImage: "trash") }
                                }
                        }
                    }
                    .padding(16)
                }
                .onChange(of: items.count) { _, _ in
                    if let last = items.last { withAnimation { proxy.scrollTo(last.id, anchor: .bottom) } }
                }
            }
            .privacySensitive()
            if let e = model.errorText { Text(e).font(.footnote).foregroundStyle(Theme.warn).padding(.horizontal) }
            HStack(alignment: .bottom, spacing: 8) {
                ComposerTextView(text: $draft, placeholder: "Message")
                    .frame(minHeight: 44)
                    .background(Theme.panel)
                    .overlay(RoundedRectangle(cornerRadius: 22).stroke(Theme.line))
                    .clipShape(RoundedRectangle(cornerRadius: 22))
                Button {
                    let text = draft
                    if model.send(text, to: current) { draft = "" }
                } label: {
                    Image(systemName: "arrow.right").font(.headline)
                        .frame(width: 48, height: 48).background(Theme.accent).foregroundStyle(Theme.onAccent).clipShape(Circle())
                }
                .accessibilityLabel("Send")
                .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            .padding(12)
            .background(Theme.bg)
        }
        .background(Theme.bg)
        .navigationTitle(current.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Menu {
                    ForEach(DisappearOption.allCases, id: \.self) { o in
                        Button(DisappearOption.label(o.seconds)) { model.setDisappearing(current, seconds: o.seconds) }
                    }
                } label: { Image(systemName: "timer") }
                    .accessibilityLabel("Disappearing messages: \(DisappearOption.label(current.disappearAfterSecs))")
                Button { showSafety = true } label: {
                    Image(systemName: current.verified ? "checkmark.shield.fill" : "shield")
                        .foregroundStyle(current.verified ? Theme.ok : Theme.fg)
                }
                .accessibilityLabel("Compare safety number")
                Menu {
                    Button { newName = current.name; renaming = true } label: { Label("Rename", systemImage: "pencil") }
                    Button(role: .destructive) { confirmDelete = true } label: { Label("Delete chat", systemImage: "trash") }
                } label: { Image(systemName: "ellipsis.circle") }
                    .accessibilityLabel("More")
            }
        }
        .sheet(isPresented: $showSafety) { SafetyNumberView(contact: current).environmentObject(model) }
        .alert("Rename", isPresented: $renaming) {
            TextField("Name (only on this phone)", text: $newName).sensitiveInput()
            Button("Save") { model.rename(current, to: newName); newName = "" }
            Button("Cancel", role: .cancel) { newName = "" }
        }
        .confirmationDialog("Delete this chat?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Delete chat and messages", role: .destructive) {
                let c = current
                dismissChat()
                model.deleteChat(c)
            }
        } message: {
            Text("Deletes every message and the encryption session with \(current.name). To talk again, add them again.")
        }
        .onAppear { model.open(contact) }
        .onDisappear { model.close() }
    }
}

struct Bubble: View {
    let message: MessageItem

    var body: some View {
        HStack {
            if message.outgoing { Spacer(minLength: 48) }
            VStack(alignment: .leading, spacing: 4) {
                Text(message.text).foregroundStyle(Theme.fg)
                Text(meta).font(.caption2).foregroundStyle(Theme.muted)
            }
            .padding(.horizontal, 14).padding(.vertical, 10)
            .background(message.outgoing ? Theme.mine : Theme.panel2)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            if !message.outgoing { Spacer(minLength: 48) }
        }
    }

    private var meta: String {
        let time = Date(timeIntervalSince1970: TimeInterval(message.at)).formatted(date: .omitted, time: .shortened)
        guard let exp = message.expiresAt else { return time }
        let left = max(0, Int(exp) - Int(Date().timeIntervalSince1970))
        return "\(time) · disappears in \(left / 60) min"
    }
}

/// Safety number comparison (in person, or on a call you trust).
struct SafetyNumberView: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss
    let contact: ContactInfo

    private var groups: [String] {
        model.safetyNumber(contact).split(whereSeparator: { $0 == " " || $0 == "\n" }).map(String.init)
    }

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 20) {
                Text("Compare these numbers with \(contact.name) in person or on a call. If they match on both phones, no one is intercepting your chat.")
                    .foregroundStyle(Theme.muted)
                LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4), spacing: 12) {
                    ForEach(Array(groups.enumerated()), id: \.offset) { _, g in
                        Text(g).font(.system(.title3, design: .monospaced)).foregroundStyle(Theme.fg)
                    }
                }
                .padding(16).background(Theme.panel).clipShape(RoundedRectangle(cornerRadius: 14))
                .accessibilityElement(children: .combine)
                .accessibilityLabel("Safety number \(groups.joined(separator: ", "))")
                Text("Don't compare them over Undertone itself: someone in the middle could fake that.")
                    .font(.footnote).foregroundStyle(Theme.muted)
                Spacer()
                if contact.verified {
                    Button("Mark as not verified") { model.setVerified(contact, false); dismiss() }.buttonStyle(SecondaryButtonStyle())
                } else {
                    Button("They match: mark verified") { model.setVerified(contact, true); dismiss() }.buttonStyle(PrimaryButtonStyle())
                }
            }
            .padding(24)
            .background(Theme.bg)
            .navigationTitle("Safety number")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
        }
        .privacySensitive()
    }
}

/// The speed setting, as shown in the Chats menu.
extension TrafficMode {
    static let choices: [TrafficMode] = [.fast, .normal, .lowData]

    var title: String {
        switch self {
        case .fast: return "Fast"
        case .normal: return "Normal"
        case .lowData: return "Low data"
        }
    }

    var detail: String {
        switch self {
        case .fast: return "3–7 s, ~29 MB/hour"
        case .normal: return "10–30 s, ~7 MB/hour"
        case .lowData: return "30–90 s, ~2 MB/hour"
        }
    }

    var storageKey: String {
        switch self {
        case .fast: return "fast"
        case .normal: return "normal"
        case .lowData: return "lowData"
        }
    }

    init(storageKey: String?) {
        switch storageKey {
        case "fast": self = .fast
        case "lowData": self = .lowData
        default: self = .normal
        }
    }
}
