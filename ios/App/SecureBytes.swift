import Foundation

/// A byte buffer that wipes itself. Used to hand passphrases and message text
/// to Rust without leaving copies in Swift memory longer than necessary.
///
/// Limits (honest): SwiftUI's `SecureField` and `TextField` hold text in Swift
/// `String`s, which are immutable and can't be wiped. The app clears those
/// bindings right after use, and anything handed to Rust is wiped on both sides.
final class SecureBytes {
    private var storage: [UInt8]

    init(_ string: String) {
        storage = Array(string.utf8)
    }

    init(data: Data) {
        storage = Array(data)
    }

    var isEmpty: Bool { storage.isEmpty }

    /// Runs `body` with a `Data` view of the bytes that doesn't copy them. UniFFI
    /// copies the bytes into a Rust buffer, which Rust wipes after use.
    func withData<T>(_ body: (Data) throws -> T) rethrows -> T {
        try storage.withUnsafeMutableBytes { raw -> T in
            guard let base = raw.baseAddress, raw.count > 0 else { return try body(Data()) }
            return try body(Data(bytesNoCopy: base, count: raw.count, deallocator: .none))
        }
    }

    /// Overwrites the bytes with zeros (memset_s can't be optimised away).
    func wipe() {
        storage.withUnsafeMutableBytes { raw in
            if let base = raw.baseAddress, raw.count > 0 {
                _ = memset_s(base, raw.count, 0, raw.count)
            }
        }
        storage.removeAll()
    }

    deinit { wipe() }
}
