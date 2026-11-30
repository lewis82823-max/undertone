import SwiftUI

/// Screen 2: chats.
struct ChatsView: View {
    @EnvironmentObject private var model: AppModel
    @State private var search = ""
    @State private var hits: [SearchHit] = []
    @State private var adding = false
    @State private var showOwner = false
    @State private var showOwnerSetup = false
    @State private var torInfo: String?
    @State private var showSettings = false
    @State private var pendingDelete: ContactInfo?

    private var shown: [ContactInfo] {
        guard !search.isEmpty else { return model.contacts.filter { !$0.archived } }
        return model.contacts.filter {
            $0.name.localizedCaseInsensitiveContains(search) || ($0.sharedName ?? "").localizedCaseInsensitiveContains(search)
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            List {
                if !search.isEmpty && !shown.isEmpty {
                    Section("Chats") { rows }
                } else if search.isEmpty {
                    rows
                }
                if !hits.isEmpty {
                    Section("Messages") {
                        ForEach(hits, id: \.message.id) { h in
                            if let c = model.contacts.first(where: { $0.accountNumber == h.accountNumber }) {
                                NavigationLink(value: c) {
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(h.contactName).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.fg)
                                        Text(h.message.text).font(.subheadline).foregroundStyle(Theme.muted).lineLimit(2)
                                    }
                                }
                                .listRowBackground(Theme.bg)
                            }
                        }
                    }
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .searchable(text: $search, prompt: "Search chats and messages")
            .onChange(of: search) { _, q in
                withAnimation(.easeInOut(duration: 0.2)) { hits = model.search(q) }
            }
            .animation(.spring(response: 0.4, dampingFraction: 0.85), value: model.contacts.map(\.accountNumber))
            .overlay {
                if model.contacts.isEmpty {
                    ContentUnavailableView {
                        Label("No chats yet", systemImage: "bubble.left.and.bubble.right")
                            .symbolEffect(.pulse)
                    } description: {
                        Text("Tap New chat and enter someone's account number. Your own number is in Settings.")
                    }
                }
            }
            VStack(spacing: 12) {
                Label("No names or previews leave this phone. Notifications are off.", systemImage: "lock")
                    .font(.footnote).foregroundStyle(Theme.muted)
                Button {
                    adding = true
                    Haptics.tap()
                } label: { Label("New chat", systemImage: "square.and.pencil") }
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
        .confirmationDialog("Delete this chat?", isPresented: Binding(get: { pendingDelete != nil }, set: { if !$0 { pendingDelete = nil } }), titleVisibility: .visible) {
            Button("Delete chat and messages", role: .destructive) {
                if let c = pendingDelete { withAnimation { model.deleteChat(c) } }
                pendingDelete = nil
            }
        } message: {
            Text("Every message and the encryption session are deleted from this iPhone.")
        }
        .sheet(isPresented: $showOwner) { OwnerView().environmentObject(model) }
        .sheet(isPresented: $showSettings) { SettingsView().environmentObject(model) }
        .sheet(isPresented: $showOwnerSetup) { OwnerSetupView().environmentObject(model) }
    }

    @ViewBuilder private var rows: some View {
        if search.isEmpty {
            NavigationLink { NotesView() } label: {
                HStack(spacing: 12) {
                    Image(systemName: "bookmark.fill")
                        .font(.system(size: 20, weight: .semibold))
                        .foregroundStyle(Theme.onAccent)
                        .frame(width: 48, height: 48)
                        .background(Theme.accent)
                        .clipShape(Circle())
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Saved Messages").font(.headline).foregroundStyle(Theme.fg)
                        Text("Notes to yourself, never sent").font(.subheadline).foregroundStyle(Theme.muted)
                    }
                }
                .padding(.vertical, 6)
            }
            .listRowBackground(Theme.bg)
            .listRowSeparatorTint(Theme.line)
        }
        ForEach(shown, id: \.accountNumber) { c in
            NavigationLink(value: c) { ChatRow(contact: c) }
                .listRowBackground(Theme.bg)
                .listRowSeparatorTint(Theme.line)
                .swipeActions(edge: .leading, allowsFullSwipe: true) {
                    Button {
                        model.pin(c, !c.pinned)
                        Haptics.soft()
                    } label: { Label(c.pinned ? "Unpin" : "Pin", systemImage: c.pinned ? "pin.slash" : "pin") }
                        .tint(Theme.accent)
                    if c.unread > 0 {
                        Button { model.markRead(c) } label: { Label("Read", systemImage: "checkmark.message") }
                            .tint(Theme.ok)
                    }
                }
                .swipeActions(edge: .trailing) {
                    Button(role: .destructive) { pendingDelete = c } label: { Label("Delete", systemImage: "trash") }
                    Button { model.archive(c, true) } label: { Label("Archive", systemImage: "archivebox") }
                        .tint(Theme.muted)
                }
        }
        let archived = model.contacts.filter(\.archived).count
        if search.isEmpty && archived > 0 {
            NavigationLink { ArchivedView() } label: {
                Label("Archived (\(archived))", systemImage: "archivebox").foregroundStyle(Theme.muted)
            }
            .listRowBackground(Theme.bg)
        }
    }
}

struct ChatRow: View {
    let contact: ContactInfo

    var body: some View {
        HStack(spacing: 12) {
            Avatar(name: contact.name)
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    Text(contact.name).font(.headline).foregroundStyle(Theme.fg).lineLimit(1)
                    if contact.verified {
                        Image(systemName: "checkmark.shield.fill").font(.caption).foregroundStyle(Theme.ok).accessibilityLabel("Verified")
                    }
                    if contact.pinned {
                        Image(systemName: "pin.fill").font(.caption2).foregroundStyle(Theme.muted).accessibilityLabel("Pinned")
                    }
                    Spacer(minLength: 4)
                    if let at = contact.lastAt {
                        Text(TimeLabel.short(at)).font(.caption).foregroundStyle(contact.unread > 0 ? Theme.accent : Theme.muted)
                    }
                }
                HStack(spacing: 6) {
                    preview
                    Spacer(minLength: 4)
                    if contact.unread > 0 {
                        Text("\(contact.unread)")
                            .font(.caption.bold())
                            .monospacedDigit()
                            .padding(.horizontal, 7).padding(.vertical, 2)
                            .background(Theme.accent).foregroundStyle(Theme.onAccent).clipShape(Capsule())
                            .transition(.scale.combined(with: .opacity))
                    }
                }
            }
        }
        .padding(.vertical, 6)
        .animation(.spring(response: 0.35, dampingFraction: 0.7), value: contact.unread)
    }

    @ViewBuilder private var preview: some View {
        if let text = contact.lastText {
            HStack(spacing: 4) {
                if contact.lastOutgoing { Text("You:").foregroundStyle(Theme.muted) }
                Text(text).foregroundStyle(contact.unread > 0 ? Theme.fg : Theme.muted)
            }
            .font(.subheadline)
            .lineLimit(1)
        } else if !contact.verified {
            Label("Not verified yet", systemImage: "exclamationmark.triangle").font(.subheadline).foregroundStyle(Theme.warn)
        } else {
            Text("Say hello 👋").font(.subheadline).foregroundStyle(Theme.muted)
        }
    }
}

/// Human times: "14:05", "Yesterday", "Mon", "3 Nov".
enum TimeLabel {
    static func short(_ unix: UInt64) -> String {
        let d = Date(timeIntervalSince1970: TimeInterval(unix))
        let cal = Calendar.current
        if cal.isDateInToday(d) { return d.formatted(date: .omitted, time: .shortened) }
        if cal.isDateInYesterday(d) { return "Yesterday" }
        if let days = cal.dateComponents([.day], from: d, to: Date()).day, days < 7 { return d.formatted(.dateTime.weekday(.abbreviated)) }
        return d.formatted(.dateTime.day().month(.abbreviated))
    }

    static func day(_ unix: UInt64) -> String {
        let d = Date(timeIntervalSince1970: TimeInterval(unix))
        let cal = Calendar.current
        if cal.isDateInToday(d) { return "Today" }
        if cal.isDateInYesterday(d) { return "Yesterday" }
        return d.formatted(date: .complete, time: .omitted)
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
    @State private var scanning = false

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
                        Button { scanning = true } label: { Label("Scan their QR code", systemImage: "qrcode.viewfinder") }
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
            .sheet(isPresented: $scanning) { QRScannerSheet { number = $0 } }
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
    @State private var replyingTo: MessageItem?
    @State private var editing: MessageItem?
    @State private var deleteTarget: MessageItem?
    @State private var forwarding: MessageItem?
    @State private var infoFor: MessageItem?
    @State private var confirmBlock = false
    @Environment(\.dismiss) private var dismissChat

    static let reactions = ["❤️", "👍", "😂", "😮", "😢", "🙏"]
    /// Show a counter when a message gets close to the size of one envelope.
    private let warnAt = 2_000
    private let limit = 2_900

    private var current: ContactInfo {
        model.contacts.first { $0.accountNumber == contact.accountNumber } ?? contact
    }
    private var items: [MessageItem] { model.messages[contact.accountNumber] ?? [] }
    private var draftBytes: Int { draft.utf8.count }

    var body: some View {
        let base = VStack(spacing: 0) {
            messageList
            bottomBar
        }
        .background(Theme.bg)
        .navigationTitle(current.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { toolbarContent }
        return withMessageDialogs(withChatDialogs(base))
            .onAppear {
                model.open(contact)
                if draft.isEmpty { draft = model.draft(for: contact) }
            }
            .onDisappear {
                if editing == nil { model.saveDraft(draft, for: current) }
                model.close()
            }
    }

    private static let bubbleTransition: AnyTransition = .asymmetric(
        insertion: .move(edge: .bottom).combined(with: .opacity),
        removal: .scale(scale: 0.8).combined(with: .opacity)
    )

    private var encryptionBanner: some View {
        Label("End-to-end encrypted, post-quantum. Sent over Tor inside constant decoy traffic.", systemImage: "lock.fill")
            .font(.caption).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
            .padding(10).background(Theme.panel).clipShape(RoundedRectangle(cornerRadius: 12))
            .padding(.bottom, 8)
    }

    private func startsNewDay(_ index: Int) -> Bool {
        let list = items
        guard index > 0 else { return true }
        return !Calendar.current.isDate(date(list[index]), inSameDayAs: date(list[index - 1]))
    }

    private func scrollToReply(_ target: String, proxy: ScrollViewProxy) {
        if let t = items.first(where: { $0.uid == target }) {
            withAnimation(.easeInOut) { proxy.scrollTo(t.id, anchor: .center) }
        }
    }

    @ViewBuilder private func row(_ index: Int, _ m: MessageItem, proxy: ScrollViewProxy) -> some View {
        if startsNewDay(index) {
            DaySeparator(at: m.at)
        }
        Bubble(message: m, onTapReply: { target in scrollToReply(target, proxy: proxy) })
            .id(m.id)
            .onTapGesture(count: 2) { toggleHeart(m) }
            .contextMenu { menu(for: m) }
            .transition(Self.bubbleTransition)
    }

    private func messageStack(proxy: ScrollViewProxy) -> some View {
        let list = items
        let ids = list.map(\.id)
        return LazyVStack(spacing: 6) {
            encryptionBanner
            ForEach(Array(list.enumerated()), id: \.element.id) { pair in
                row(pair.offset, pair.element, proxy: proxy)
            }
        }
        .padding(16)
        .animation(.spring(response: 0.35, dampingFraction: 0.82), value: ids)
    }

    private func scrollToEnd(_ proxy: ScrollViewProxy, animated: Bool) {
        guard let last = items.last else { return }
        if animated {
            withAnimation(.spring(response: 0.35)) { proxy.scrollTo(last.id, anchor: .bottom) }
        } else {
            proxy.scrollTo(last.id, anchor: .bottom)
        }
    }

    private var messageList: some View {
        ScrollViewReader { proxy in
            ScrollView {
                messageStack(proxy: proxy)
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: items.count) { _, _ in scrollToEnd(proxy, animated: true) }
            .onAppear { scrollToEnd(proxy, animated: false) }
        }
        .privacySensitive()
    }

    @ViewBuilder private var bottomBar: some View {
        if let e = model.errorText, !e.isEmpty {
            Text(e).font(.footnote).foregroundStyle(Theme.warn).padding(.horizontal).transition(.opacity)
        }
        if current.blocked {
            blockedBanner
        } else {
            composer
        }
    }

    private var blockedBanner: some View {
        Button { model.block(current, false) } label: {
            Label("You blocked \(current.name). Tap to unblock.", systemImage: "hand.raised.fill")
                .font(.subheadline).foregroundStyle(Theme.warn)
                .frame(maxWidth: .infinity).padding(16).background(Theme.panel)
        }
    }

    private var titleView: some View {
        VStack(spacing: 0) {
            Text(current.name).font(.headline).foregroundStyle(Theme.fg)
            if let shared = current.sharedName, shared != current.name {
                Text("“\(shared)”").font(.caption2).foregroundStyle(Theme.muted)
            } else if current.verified {
                Text("Verified").font(.caption2).foregroundStyle(Theme.ok)
            } else {
                Text("Not verified").font(.caption2).foregroundStyle(Theme.warn)
            }
        }
    }

    private var disappearMenu: some View {
        Menu {
            ForEach(DisappearOption.allCases, id: \.self) { o in
                Button(DisappearOption.label(o.seconds)) { model.setDisappearing(current, seconds: o.seconds) }
            }
        } label: { Image(systemName: current.disappearAfterSecs == nil ? "timer" : "timer.circle.fill") }
            .accessibilityLabel("Disappearing messages: \(DisappearOption.label(current.disappearAfterSecs))")
    }

    private var safetyButton: some View {
        Button { showSafety = true } label: {
            Image(systemName: current.verified ? "checkmark.shield.fill" : "shield")
                .foregroundStyle(current.verified ? Theme.ok : Theme.fg)
        }
        .accessibilityLabel("Compare safety number")
    }

    private var moreMenu: some View {
        Menu {
            Button { model.pin(current, !current.pinned) } label: {
                Label(current.pinned ? "Unpin" : "Pin", systemImage: current.pinned ? "pin.slash" : "pin")
            }
            Button { newName = current.name; renaming = true } label: { Label("Rename", systemImage: "pencil") }
            Button { model.archive(current, !current.archived) } label: {
                Label(current.archived ? "Unarchive" : "Archive", systemImage: current.archived ? "tray.and.arrow.up" : "archivebox")
            }
            if current.blocked {
                Button { model.block(current, false) } label: { Label("Unblock", systemImage: "hand.raised.slash") }
            } else {
                Button(role: .destructive) { confirmBlock = true } label: { Label("Block", systemImage: "hand.raised") }
            }
            Button(role: .destructive) { confirmDelete = true } label: { Label("Delete chat", systemImage: "trash") }
        } label: { Image(systemName: "ellipsis.circle") }
            .accessibilityLabel("More")
    }

    @ToolbarContentBuilder private var toolbarContent: some ToolbarContent {
        ToolbarItem(placement: .principal) { titleView }
        ToolbarItemGroup(placement: .topBarTrailing) {
            disappearMenu
            safetyButton
            moreMenu
        }
    }

    private var deleteTargetShown: Binding<Bool> {
        Binding(get: { deleteTarget != nil }, set: { if !$0 { deleteTarget = nil } })
    }
    private var forwardItem: Binding<IdentifiedMessage?> {
        Binding(get: { forwarding.map(IdentifiedMessage.init) }, set: { forwarding = $0?.message })
    }
    private var infoItem: Binding<IdentifiedMessage?> {
        Binding(get: { infoFor.map(IdentifiedMessage.init) }, set: { infoFor = $0?.message })
    }

    /// Chat-level sheets and dialogs (safety number, rename, delete, block).
    private func withChatDialogs<V: View>(_ v: V) -> some View {
        v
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
            .confirmationDialog("Block \(current.name)?", isPresented: $confirmBlock, titleVisibility: .visible) {
                Button("Block", role: .destructive) { model.block(current, true) }
            } message: {
                Text("Their messages will be dropped without being opened, and they aren't told. You can unblock them later.")
            }
    }

    @ViewBuilder private var deleteMessageButtons: some View {
        if let m = deleteTarget, m.outgoing, m.uid != nil {
            Button("Delete for everyone", role: .destructive) { model.deleteForEveryone(m, in: current); deleteTarget = nil }
        }
        if let m = deleteTarget {
            Button("Delete for me", role: .destructive) { withAnimation { model.delete(m, in: current) }; deleteTarget = nil }
        }
    }

    /// Per-message sheets and dialogs (delete, forward, info).
    private func withMessageDialogs<V: View>(_ v: V) -> some View {
        v
            .confirmationDialog("Delete message?", isPresented: deleteTargetShown, titleVisibility: .visible) {
                deleteMessageButtons
            }
            .sheet(item: forwardItem) { f in
                ForwardSheet(text: f.message.text, from: current.accountNumber).environmentObject(model)
            }
            .sheet(item: infoItem) { f in
                MessageInfoSheet(message: f.message)
            }
    }

    private func date(_ m: MessageItem) -> Date { Date(timeIntervalSince1970: TimeInterval(m.at)) }

    private func toggleHeart(_ m: MessageItem) {
        guard m.uid != nil else { return }
        model.react(m, m.myReaction == "❤️" ? nil : "❤️", in: current)
    }

    @ViewBuilder private func menu(for m: MessageItem) -> some View {
        if m.uid != nil {
            ControlGroup {
                ForEach(Self.reactions, id: \.self) { e in
                    Button(e) { model.react(m, m.myReaction == e ? nil : e, in: current) }
                }
            }
            .controlGroupStyle(.compactMenu)
            Button { withAnimation(.spring) { editing = nil; replyingTo = m } } label: { Label("Reply", systemImage: "arrowshape.turn.up.left") }
        }
        Button { ExpiringPasteboard.copy(m.text); Haptics.success() } label: { Label("Copy", systemImage: "doc.on.doc") }
        Button { forwarding = m } label: { Label("Forward", systemImage: "arrowshape.turn.up.right") }
        Button { infoFor = m } label: { Label("Info", systemImage: "info.circle") }
        if m.outgoing && m.uid != nil {
            Button {
                withAnimation(.spring) { replyingTo = nil; editing = m; draft = m.text }
            } label: { Label("Edit", systemImage: "pencil") }
        }
        Button(role: .destructive) { deleteTarget = m } label: { Label("Delete", systemImage: "trash") }
    }

    private var composer: some View {
        VStack(spacing: 6) {
            if let r = replyingTo ?? editing {
                HStack(spacing: 10) {
                    Rectangle().fill(Theme.accent).frame(width: 3).clipShape(Capsule())
                    VStack(alignment: .leading, spacing: 2) {
                        Text(editing != nil ? "Editing" : (r.outgoing ? "Replying to yourself" : "Replying to \(current.name)"))
                            .font(.caption.weight(.semibold)).foregroundStyle(Theme.accent)
                        Text(r.text).font(.caption).foregroundStyle(Theme.muted).lineLimit(1)
                    }
                    Spacer()
                    Button {
                        withAnimation(.spring) {
                            if editing != nil { draft = "" }
                            replyingTo = nil
                            editing = nil
                        }
                    } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Theme.muted) }
                        .accessibilityLabel("Cancel")
                }
                .frame(height: 36)
                .padding(.horizontal, 14)
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
            HStack(alignment: .bottom, spacing: 8) {
                ComposerTextView(text: $draft, placeholder: "Message")
                    .frame(minHeight: 44)
                    .background(Theme.panel)
                    .overlay(RoundedRectangle(cornerRadius: 22).stroke(draftBytes > limit ? Theme.warn : Theme.line))
                    .clipShape(RoundedRectangle(cornerRadius: 22))
                Button(action: submit) {
                    Image(systemName: editing != nil ? "checkmark" : "arrow.up")
                        .font(.headline)
                        .contentTransition(.symbolEffect(.replace))
                        .frame(width: 44, height: 44)
                        .background(canSend ? Theme.accent : Theme.panel2)
                        .foregroundStyle(canSend ? Theme.onAccent : Theme.muted)
                        .clipShape(Circle())
                        .scaleEffect(canSend ? 1 : 0.9)
                }
                .accessibilityLabel(editing != nil ? "Save edit" : "Send")
                .disabled(!canSend)
                .animation(.spring(response: 0.3, dampingFraction: 0.6), value: canSend)
            }
            if draftBytes > warnAt {
                Text("\(max(0, limit - draftBytes)) left")
                    .font(.caption2.monospacedDigit())
                    .foregroundStyle(draftBytes > limit ? Theme.warn : Theme.muted)
                    .frame(maxWidth: .infinity, alignment: .trailing)
                    .padding(.trailing, 60)
            }
        }
        .padding(12)
        .background(Theme.bg)
        .animation(.spring(response: 0.3, dampingFraction: 0.85), value: replyingTo?.id)
        .animation(.spring(response: 0.3, dampingFraction: 0.85), value: editing?.id)
    }

    private var canSend: Bool {
        !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && draftBytes <= limit
    }

    private func submit() {
        let text = draft
        if let m = editing {
            if model.edit(m, to: text, in: current) {
                draft = ""
                editing = nil
            }
        } else if model.send(text, to: current, replyTo: replyingTo?.uid) {
            draft = ""
            replyingTo = nil
        }
    }
}

struct Bubble: View {
    let message: MessageItem
    var onTapReply: (String) -> Void = { _ in }

    var body: some View {
        HStack {
            if message.outgoing { Spacer(minLength: 48) }
            VStack(alignment: message.outgoing ? .trailing : .leading, spacing: 2) {
                VStack(alignment: .leading, spacing: 6) {
                    if let preview = message.replyPreview, let target = message.replyTo {
                        Button { onTapReply(target) } label: {
                            HStack(spacing: 8) {
                                Rectangle().fill(Theme.accent).frame(width: 3).clipShape(Capsule())
                                Text(preview).font(.caption).foregroundStyle(Theme.muted).lineLimit(2)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            }
                            .padding(6)
                            .background(Color.black.opacity(0.18))
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Reply to: \(preview)")
                    }
                    Text(message.text).foregroundStyle(Theme.fg)
                    HStack(spacing: 4) {
                        if message.edited { Text("edited").italic() }
                        Text(Date(timeIntervalSince1970: TimeInterval(message.at)).formatted(date: .omitted, time: .shortened))
                        if let exp = message.expiresAt {
                            Image(systemName: "timer")
                            Text(remaining(exp))
                        }
                        if message.outgoing { Ticks(status: message.status) }
                    }
                    .font(.caption2)
                    .foregroundStyle(Theme.muted)
                    .frame(maxWidth: .infinity, alignment: .trailing)
                }
                .padding(.horizontal, 14).padding(.vertical, 9)
                .background(message.outgoing ? Theme.mine : Theme.panel2)
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                reactions
            }
            if !message.outgoing { Spacer(minLength: 48) }
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var reactions: some View {
        let shown = [message.theirReaction, message.myReaction].compactMap { $0 }
        if !shown.isEmpty {
            HStack(spacing: 2) {
                ForEach(Array(shown.enumerated()), id: \.offset) { _, e in Text(e).font(.footnote) }
            }
            .padding(.horizontal, 7).padding(.vertical, 3)
            .background(Theme.panel)
            .overlay(Capsule().stroke(Theme.line))
            .clipShape(Capsule())
            .offset(y: -6)
            .transition(.scale(scale: 0.3).combined(with: .opacity))
        }
    }

    private func remaining(_ exp: UInt64) -> String {
        let left = max(0, Int(exp) - Int(Date().timeIntervalSince1970))
        if left >= 86_400 { return "\(left / 86_400)d" }
        if left >= 3600 { return "\(left / 3600)h" }
        return "\(max(1, left / 60))m"
    }
}

/// ✓ sent · ✓✓ delivered · ✓✓ (accent) read.
struct Ticks: View {
    let status: UInt8
    var body: some View {
        ZStack(alignment: .leading) {
            Image(systemName: "checkmark")
            if status >= 1 { Image(systemName: "checkmark").offset(x: 4) }
        }
        .font(.system(size: 9, weight: .bold))
        .foregroundStyle(status >= 2 ? Theme.accent : Theme.muted)
        .frame(width: 14, alignment: .leading)
        .animation(.spring(response: 0.3, dampingFraction: 0.6), value: status)
        .accessibilityLabel(status >= 2 ? "Read" : (status == 1 ? "Delivered" : "Sent"))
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

/// Wraps a message for `.sheet(item:)`.
struct IdentifiedMessage: Identifiable {
    let message: MessageItem
    var id: Int64 { message.id }
}

/// "Today", "Yesterday" or a date, between messages from different days.
struct DaySeparator: View {
    let at: UInt64

    var body: some View {
        Text(TimeLabel.day(at))
            .font(.caption.weight(.semibold)).foregroundStyle(Theme.muted)
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(Theme.panel).clipShape(Capsule())
            .padding(.vertical, 6)
    }
}
