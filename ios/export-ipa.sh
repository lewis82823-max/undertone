#!/usr/bin/env bash
# Archives the app and exports a signed .ipa for sideloading.
#
#   export DEVELOPMENT_TEAM=XXXXXXXXXX
#   ./build-ios.sh        # once
#   ./export-ipa.sh       # → build/ipa/Undertone.ipa
#
# Method "development" installs on devices registered to your team (Apple Configurator,
# Xcode's Devices window, or `xcrun devicectl device install app`). A free Apple ID
# works too; the app then expires after 7 days.
set -euo pipefail
cd "$(dirname "$0")"
: "${DEVELOPMENT_TEAM:?set DEVELOPMENT_TEAM to your Apple team id}"
[[ -d Undertone.xcodeproj ]] || { echo "run ./build-ios.sh first" >&2; exit 1; }

rm -rf build
cp ExportOptions.plist build-ExportOptions.plist
/usr/libexec/PlistBuddy -c "Set :teamID $DEVELOPMENT_TEAM" build-ExportOptions.plist

xcodebuild -project Undertone.xcodeproj -scheme Undertone -configuration Release \
  -destination 'generic/platform=iOS' -archivePath build/Undertone.xcarchive \
  DEVELOPMENT_TEAM="$DEVELOPMENT_TEAM" -allowProvisioningUpdates archive

xcodebuild -exportArchive -archivePath build/Undertone.xcarchive \
  -exportOptionsPlist build-ExportOptions.plist -exportPath build/ipa -allowProvisioningUpdates
rm build-ExportOptions.plist
echo "==> build/ipa/Undertone.ipa"
