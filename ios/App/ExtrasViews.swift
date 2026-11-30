import CoreImage.CIFilterBuiltins
import SwiftUI
import VisionKit

// MARK: - Saved Messages

/// Notes to yourself. Stored only in the encrypted database; never sent.
struct NotesView: View {
    @EnvironmentObject private var model: AppModel
    @State private var draft = ""

    var body: some View {
        VStack(spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 8) {
                        Label("Only on this iPhone, encrypted. Never sent anywhere.", systemImage: "lock.fill")
                            .font(.caption).foregroundStyle(Theme.muted)
                            .padding(10).background(Theme.panel).clipShape(RoundedRectangle(cornerRadius: 12))
                        ForEach(model.notes, id: \.id) { n in
                            VStack(alignment: .trailing, spacing: 4) {
                                Text(n.text).foregroundStyle(Theme.fg).frame(maxWidth: .infinity, alignment: .leading)
                                Text(Date(timeIntervalSince1970: TimeInterval(n.at)).formatted(date: .abbreviated, time: .shortened))
                                    .font(.caption2).foregroundStyle(Theme.muted)
                            }
                            .padding(12)
                            .background(Theme.mine)
                            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .contextMenu {
                                Button { ExpiringPasteboard.copy(n.text); Haptics.success() } label: { Label("Copy", systemImage: "doc.on.doc") }
                                Button(role: .destructive) { model.deleteNote(n) } label: { Label("Delete", systemImage: "trash") }
                            }
                            .id(n.id)
                            .transition(.move(edge: .bottom).combined(with: .opacity))
                        }
                    }
                    .padding(16)
                }
                .onChange(of: model.notes.count) { _, _ in
                    if let last = model.notes.last { withAnimation { proxy.scrollTo(last.id, anchor: .bottom) } }
                }
            }
            .privacySensitive()
            HStack(alignment: .bottom, spacing: 8) {
                ComposerTextView(text: $draft, placeholder: "Note")
                    .frame(minHeight: 44)
                    .background(Theme.panel)
                    .overlay(RoundedRectangle(cornerRadius: 22).stroke(Theme.line))
                    .clipShape(RoundedRectangle(cornerRadius: 22))
                Button {
                    if model.addNote(draft) { draft = "" }
                } label: {
                    Image(systemName: "plus").font(.headline).frame(width: 44, height: 44)
                        .background(Theme.accent).foregroundStyle(Theme.onAccent).clipShape(Circle())
                }
                .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .accessibilityLabel("Save note")
            }
            .padding(12)
        }
        .background(Theme.bg)
        .navigationTitle("Saved Messages")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { model.reloadNotes() }
    }
}

// MARK: - Forward

/// Choose a chat to forward a message to. It's sent as a new message: the
/// recipient isn't told where it came from.
struct ForwardSheet: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss
    let text: String
    let from: String

    var body: some View {
        NavigationStack {
            List(model.contacts.filter { $0.accountNumber != from && !$0.blocked }, id: \.accountNumber) { c in
                Button {
                    if model.send(text, to: c) {
                        Haptics.success()
                        dismiss()
                    }
                } label: {
                    HStack(spacing: 12) {
                        Avatar(name: c.name, size: 36)
                        Text(c.name).foregroundStyle(Theme.fg)
                    }
                }
                .listRowBackground(Theme.panel)
            }
            .scrollContentBackground(.hidden)
            .background(Theme.bg)
            .navigationTitle("Forward to")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .overlay {
                if let e = model.errorText, !e.isEmpty { Text(e).foregroundStyle(Theme.warn).padding() }
            }
        }
    }
}

// MARK: - Message info

struct MessageInfoSheet: View {
    @Environment(\.dismiss) private var dismiss
    let message: MessageItem

    var body: some View {
        NavigationStack {
            List {
                Section { Text(message.text).foregroundStyle(Theme.fg) }
                Section {
                    row(message.outgoing ? "Sent" : "Received",
                        Date(timeIntervalSince1970: TimeInterval(message.at)).formatted(date: .complete, time: .standard))
                    if message.outgoing {
                        row("Status", message.status >= 2 ? "Read" : (message.status == 1 ? "Delivered" : "Sent (not confirmed yet)"))
                    }
                    if message.edited { row("Edited", "Yes") }
                    if let exp = message.expiresAt {
                        row("Disappears", Date(timeIntervalSince1970: TimeInterval(exp)).formatted(date: .abbreviated, time: .shortened))
                    }
                    if let r = message.myReaction { row("Your reaction", r) }
                    if let r = message.theirReaction { row("Their reaction", r) }
                } footer: {
                    Text("Delivered means their phone received it. Read appears only if they turned read receipts on. Undertone keeps no other record.")
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.bg)
            .navigationTitle("Message info")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
        .presentationDetents([.medium, .large])
    }

    private func row(_ k: String, _ v: String) -> some View {
        HStack { Text(k).foregroundStyle(Theme.fg); Spacer(); Text(v).foregroundStyle(Theme.muted).multilineTextAlignment(.trailing) }
    }
}

// MARK: - Archived

struct ArchivedView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        List {
            ForEach(model.contacts.filter(\.archived), id: \.accountNumber) { c in
                NavigationLink(value: c) { ChatRow(contact: c) }
                    .listRowBackground(Theme.bg)
                    .swipeActions(edge: .trailing) {
                        Button { model.archive(c, false) } label: { Label("Unarchive", systemImage: "tray.and.arrow.up") }
                            .tint(Theme.accent)
                    }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Theme.bg)
        .navigationTitle("Archived")
        .overlay {
            if !model.contacts.contains(where: \.archived) {
                ContentUnavailableView("Nothing archived", systemImage: "archivebox", description: Text("Swipe left on a chat to archive it."))
            }
        }
    }
}

// MARK: - QR codes

/// Encodes an account number as "undertone:<16 digits>" so random QR codes
/// aren't mistaken for one.
enum AccountQR {
    static let prefix = "undertone:"

    static func payload(_ number: String) -> String { prefix + number.filter(\.isNumber) }

    static func number(from payload: String) -> String? {
        guard payload.hasPrefix(prefix) else { return nil }
        let digits = payload.dropFirst(prefix.count).filter(\.isNumber)
        return digits.count == 16 ? String(digits) : nil
    }

    static func image(_ text: String) -> UIImage? {
        let f = CIFilter.qrCodeGenerator()
        f.message = Data(text.utf8)
        f.correctionLevel = "M"
        guard let out = f.outputImage?.transformed(by: CGAffineTransform(scaleX: 12, y: 12)),
              let cg = CIContext().createCGImage(out, from: out.extent) else { return nil }
        return UIImage(cgImage: cg)
    }
}

/// Your account number as a QR code, for adding people in person.
struct MyQRView: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            VStack(spacing: 22) {
                Spacer()
                if let img = AccountQR.image(AccountQR.payload(model.accountNumber)) {
                    Image(uiImage: img)
                        .interpolation(.none)
                        .resizable()
                        .scaledToFit()
                        .frame(maxWidth: 260)
                        .padding(18)
                        .background(Color.white)
                        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                        .privacySensitive()
                        .accessibilityLabel("QR code of your account number")
                }
                Text(model.accountNumber).font(.system(.title3, design: .monospaced)).foregroundStyle(Theme.fg)
                Text("Let someone scan this in person to add you. It holds only your account number.")
                    .font(.footnote).foregroundStyle(Theme.muted).multilineTextAlignment(.center).padding(.horizontal, 32)
                Spacer()
                Spacer()
            }
            .frame(maxWidth: .infinity)
            .background(Theme.bg)
            .navigationTitle("My QR code")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
    }
}

/// Camera scanner for someone's Undertone QR code (VisionKit, on-device).
struct QRScannerSheet: View {
    @Environment(\.dismiss) private var dismiss
    let onNumber: (String) -> Void

    var body: some View {
        NavigationStack {
            Group {
                if DataScannerViewController.isSupported && DataScannerViewController.isAvailable {
                    QRScanner { payload in
                        if let n = AccountQR.number(from: payload) {
                            Haptics.success()
                            onNumber(n)
                            dismiss()
                        }
                    }
                    .ignoresSafeArea()
                } else {
                    ContentUnavailableView("Camera not available", systemImage: "camera.fill",
                                           description: Text("Allow camera access for Undertone in Settings, or type the number instead."))
                }
            }
            .navigationTitle("Scan QR code")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        }
    }
}

private struct QRScanner: UIViewControllerRepresentable {
    let onPayload: (String) -> Void

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let vc = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.qr])],
                                           qualityLevel: .balanced,
                                           isHighlightingEnabled: true)
        vc.delegate = context.coordinator
        try? vc.startScanning()
        return vc
    }

    func updateUIViewController(_ vc: DataScannerViewController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(onPayload: onPayload) }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let onPayload: (String) -> Void
        init(onPayload: @escaping (String) -> Void) { self.onPayload = onPayload }

        func dataScanner(_ scanner: DataScannerViewController, didAdd items: [RecognizedItem], allItems: [RecognizedItem]) {
            for item in items {
                if case .barcode(let b) = item, let s = b.payloadStringValue { onPayload(s) }
            }
        }
    }
}
