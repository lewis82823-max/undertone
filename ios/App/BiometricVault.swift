import Foundation
import LocalAuthentication
import Security

/// Keeps the passphrase in the Keychain behind Face ID, so it's typed once.
///
/// * The item is readable only after a successful Face ID / Touch ID check
///   (`.biometryCurrentSet`: enrolling a new face or finger makes it unreadable,
///   so someone who adds their face to your phone can't use it).
/// * `WhenPasscodeSetThisDeviceOnly`: never backed up, never synced, and
///   deleted by iOS if the device passcode is removed.
/// * The Keychain is itself protected by the Secure Enclave. Opening the
///   database still needs this phone's Secure Enclave key too.
enum BiometricVault {
    private static let service = "org.undertone.passphrase"
    private static let account = "unlock"

    /// Face ID / Touch ID is set up on this phone.
    static var available: Bool {
        LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
    }

    /// "Face ID", "Touch ID" or "Optic ID", for labels.
    static var name: String {
        let c = LAContext()
        _ = c.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        switch c.biometryType {
        case .touchID: return "Touch ID"
        case .opticID: return "Optic ID"
        default: return "Face ID"
        }
    }

    static var hasStoredPassphrase: Bool {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecUseAuthenticationUI as String: kSecUseAuthenticationUIFail,
        ]
        let status = SecItemCopyMatching(q as CFDictionary, nil)
        // Without authentication, an existing protected item reports "interaction not allowed".
        return status == errSecSuccess || status == errSecInteractionNotAllowed
    }

    /// Saves the passphrase behind biometrics (replacing any previous one).
    @discardableResult
    static func store(_ secret: Data) -> Bool {
        remove()
        guard let access = SecAccessControlCreateWithFlags(
            nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .biometryCurrentSet, nil
        ) else { return false }
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecAttrAccessControl as String: access,
            kSecValueData as String: secret,
        ]
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess
    }

    /// Asks for Face ID and returns the passphrase, or nil (cancelled, failed,
    /// or a new face was enrolled since).
    static func load(reason: String) -> SecureBytes? {
        let context = LAContext()
        context.localizedReason = reason
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecUseAuthenticationContext as String: context,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess, var data = item as? Data else { return nil }
        let bytes = SecureBytes(data: data)
        data.resetBytes(in: 0..<data.count)
        return bytes
    }

    static func remove() {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(q as CFDictionary)
    }
}
