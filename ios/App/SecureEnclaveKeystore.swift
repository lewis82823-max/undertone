import Foundation
import Security

/// The hardware keystore: a P-256 key generated inside the iPhone's Secure
/// Enclave (`kSecAttrTokenIDSecureEnclave`). The private key can't be exported or
/// used anywhere else. It is only usable while the device is unlocked, never
/// backed up, never synced (`kSecAttrAccessibleWhenUnlockedThisDeviceOnly`).
///
/// Rust wraps the database's device secret to this key's public half. Unwrapping
/// asks the Enclave for one ECDH shared secret, so the device secret itself never
/// exists in Swift.
final class SecureEnclaveKeystore: SecureEnclaveKeys {

    private func tag(_ alias: String) -> Data {
        Data("org.undertone.enclave.\(alias)".utf8)
    }

    private func query(_ alias: String, returnRef: Bool) -> [String: Any] {
        var q: [String: Any] = [
            kSecClass as String: kSecClassKey,
            kSecAttrApplicationTag as String: tag(alias),
            kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
            kSecAttrTokenID as String: kSecAttrTokenIDSecureEnclave,
        ]
        if returnRef { q[kSecReturnRef as String] = true }
        return q
    }

    private func privateKey(_ alias: String) throws -> SecKey {
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query(alias, returnRef: true) as CFDictionary, &item)
        guard status == errSecSuccess, let key = item else { throw UndertoneError.Keystore }
        return key as! SecKey // swiftlint:disable:this force_cast (kSecClassKey always returns SecKey)
    }

    private func publicKeyData(_ key: SecKey) throws -> Data {
        guard let pub = SecKeyCopyPublicKey(key),
              let data = SecKeyCopyExternalRepresentation(pub, nil) as Data?,
              data.count == 65 else { throw UndertoneError.Keystore }
        return data
    }

    func createKey(alias: String) throws -> Data {
        guard let access = SecAccessControlCreateWithFlags(
            nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, .privateKeyUsage, nil
        ) else { throw UndertoneError.Keystore }
        let attributes: [String: Any] = [
            kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
            kSecAttrKeySizeInBits as String: 256,
            kSecAttrTokenID as String: kSecAttrTokenIDSecureEnclave,
            kSecPrivateKeyAttrs as String: [
                kSecAttrIsPermanent as String: true,
                kSecAttrApplicationTag as String: tag(alias),
                kSecAttrAccessControl as String: access,
            ] as [String: Any],
        ]
        var error: Unmanaged<CFError>?
        // Fails on devices without a Secure Enclave, and in the Simulator.
        guard let key = SecKeyCreateRandomKey(attributes as CFDictionary, &error) else {
            throw UndertoneError.Keystore
        }
        return try publicKeyData(key)
    }

    func publicKey(alias: String) throws -> Data {
        try publicKeyData(privateKey(alias))
    }

    func agree(alias: String, peerPublic: Data) throws -> Data {
        let priv = try privateKey(alias)
        let attrs: [String: Any] = [
            kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
            kSecAttrKeyClass as String: kSecAttrKeyClassPublic,
            kSecAttrKeySizeInBits as String: 256,
        ]
        var error: Unmanaged<CFError>?
        guard let peer = SecKeyCreateWithData(peerPublic as CFData, attrs as CFDictionary, &error) else {
            throw UndertoneError.Keystore
        }
        // ECDH computed inside the Secure Enclave. The result goes straight back to
        // Rust, which derives the unwrapping key and wipes it.
        guard let shared = SecKeyCopyKeyExchangeResult(
            priv, .ecdhKeyExchangeStandard, peer, [:] as CFDictionary, &error
        ) as Data?, shared.count == 32 else {
            throw UndertoneError.Keystore
        }
        return shared
    }

    /// Destroys every Secure Enclave key this app created (crypto-erasure).
    static func deleteAllKeys() {
        let q: [String: Any] = [
            kSecClass as String: kSecClassKey,
            kSecAttrTokenID as String: kSecAttrTokenIDSecureEnclave,
        ]
        SecItemDelete(q as CFDictionary)
    }

    /// True if a Secure Enclave key of ours exists (for the security check).
    static func hasEnclaveKey() -> Bool {
        let q: [String: Any] = [
            kSecClass as String: kSecClassKey,
            kSecAttrTokenID as String: kSecAttrTokenIDSecureEnclave,
            kSecReturnAttributes as String: true,
            kSecMatchLimit as String: kSecMatchLimitAll,
        ]
        var items: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &items) == errSecSuccess,
              let list = items as? [[String: Any]] else { return false }
        return list.contains { item in
            guard let tag = item[kSecAttrApplicationTag as String] as? Data else { return false }
            return String(decoding: tag, as: UTF8.self).hasPrefix("org.undertone.enclave.")
        }
    }

    func deleteKey(alias: String) throws {
        let status = SecItemDelete(query(alias, returnRef: false) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw UndertoneError.Keystore }
    }
}
