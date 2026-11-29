#!/usr/bin/env bash
# One command: Rust engine for iPhone → Swift bindings → XCFramework → Xcode project.
#
#   export DEVELOPMENT_TEAM=XXXXXXXXXX            # your Apple team id
#   export UNDERTONE_RELAY_ONION=<56 chars>.onion # the relay's onion address
#   ./build-ios.sh
#   open Undertone.xcodeproj
#
# Needs: macOS with Xcode 15+, rustup, xcodegen (brew install xcodegen).
set -euo pipefail
cd "$(dirname "$0")"

TARGET=aarch64-apple-ios
LIB=ffi/target/$TARGET/release/libundertone_ffi.a

need() { command -v "$1" >/dev/null 2>&1 || { echo "error: '$1' not found. $2" >&2; exit 1; }; }
need cargo      "Install Rust from https://rustup.rs"
need rustup     "Install Rust from https://rustup.rs"
need xcodebuild "Install Xcode from the App Store, then: sudo xcode-select -s /Applications/Xcode.app"
need xcodegen   "brew install xcodegen"

if [[ -z "${UNDERTONE_RELAY_ONION:-}" ]]; then
  echo "note: UNDERTONE_RELAY_ONION isn't set; the app will build but show 'No relay set'." >&2
fi

echo "==> Rust target $TARGET"
rustup target add "$TARGET" >/dev/null

echo "==> Building the Rust engine (release, LTO). The first build takes a while."
# Vendored OpenSSL (for SQLCipher) and ring cross-compile with Xcode's clang.
export IPHONEOS_DEPLOYMENT_TARGET=17.0
cargo build --manifest-path ffi/Cargo.toml --release --lib --target "$TARGET"

echo "==> Generating Swift bindings (UniFFI)"
rm -rf Generated
mkdir -p Generated/Swift Generated/include Generated/bindings
# Run from ffi/: library mode calls `cargo metadata`, which needs the crate's Cargo.toml.
(cd ffi && cargo run --release --features bindgen --bin uniffi-bindgen -- \
  generate --library "../$LIB" --language swift --out-dir ../Generated/bindings)
mv Generated/bindings/*.swift Generated/Swift/
mv Generated/bindings/*.h Generated/include/
# Xcode wants the module map named module.modulemap inside the headers folder.
cat Generated/bindings/*.modulemap > Generated/include/module.modulemap
rm -rf Generated/bindings

echo "==> Packaging Generated/UndertoneFFI.xcframework"
xcodebuild -create-xcframework \
  -library "$LIB" -headers Generated/include \
  -output Generated/UndertoneFFI.xcframework >/dev/null

echo "==> Generating Undertone.xcodeproj"
xcodegen generate --spec project.yml

cat <<EOF

Done. Next:
  open Undertone.xcodeproj
  Select your iPhone as the run destination and press Run (Cmd-R).
  For an .ipa to sideload: ./export-ipa.sh
EOF
