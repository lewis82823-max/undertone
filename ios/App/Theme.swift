import SwiftUI

/// Colours and shapes from design/undertone-screens.html.
enum Theme {
    static let bg = Color(hex: 0x0B0D10)
    static let panel = Color(hex: 0x12161B)
    static let panel2 = Color(hex: 0x1A2028)
    static let line = Color(hex: 0x262E38)
    static let fg = Color(hex: 0xE8EDF2)
    static let muted = Color(hex: 0x95A1AE)
    static let accent = Color(hex: 0xFFD60A)
    static let onAccent = Color(hex: 0x0B0D10)
    static let ok = Color(hex: 0x3DDC84)
    static let warn = Color(hex: 0xFFB020)
    static let mine = Color(hex: 0x24364A)
    static let avatar = Color(hex: 0x2A3442)
}

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB,
                  red: Double((hex >> 16) & 0xFF) / 255,
                  green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255,
                  opacity: 1)
    }
}

struct PrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(Theme.accent.opacity(configuration.isPressed ? 0.8 : 1))
            .foregroundStyle(Theme.onAccent)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

struct SecondaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(Theme.panel2.opacity(configuration.isPressed ? 0.7 : 1))
            .foregroundStyle(Theme.fg)
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.line))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

struct Avatar: View {
    let name: String
    var size: CGFloat = 48
    var body: some View {
        Text(String(name.prefix(1)).uppercased())
            .font(.system(size: size * 0.38, weight: .bold))
            .foregroundStyle(Theme.accent)
            .frame(width: size, height: size)
            .background(Theme.avatar)
            .clipShape(Circle())
            .accessibilityHidden(true)
    }
}
