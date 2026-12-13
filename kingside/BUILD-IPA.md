# Turning Kingside into a real iOS `.ipa`

Kingside already works as an installable iOS web app (open it in Safari → **Share** → **Add to Home Screen**). That covers most needs and requires no Mac, no Xcode and no Apple account.

If you want a genuine App Store / TestFlight build (a signed `.ipa`), you have to wrap this same code with **Capacitor** and build it in **Xcode on a Mac**. There is no way to produce a *signed* `.ipa` on Linux or in the cloud — Apple only allows code-signing on macOS with your own Apple Developer account ($99/year). This repo is already set up for that step.

## What's already here
- `capacitor.config.json` — Capacitor project config (app id `com.kingside.chess`, web dir `.`).
- All the web assets (`index.html`, `app.js`, etc.) that become the app's UI.

## Steps (on a Mac with Xcode installed)

```bash
# 1. From the kingside/ folder, set up a Node project and Capacitor
npm init -y
npm install @capacitor/core @capacitor/cli @capacitor/ios

# 2. Add the iOS platform (reads capacitor.config.json)
npx cap add ios

# 3. Copy the web assets into the iOS app
npx cap copy ios

# 4. Open it in Xcode
npx cap open ios
```

In Xcode:
1. Select the **App** target → **Signing & Capabilities**.
2. Choose your **Team** (your Apple Developer account) and let Xcode manage signing.
3. Pick a real device or **Any iOS Device (arm64)**.
4. **Product → Archive**, then in the Organizer choose **Distribute App** →
   - **TestFlight / App Store** to upload, or
   - **Ad Hoc** / **Development** to export a standalone `.ipa`.

That Archive/Export step is what produces the `.ipa`.

## App icons & splash
The icons in `icons/` are a starting set. For a polished build, run:

```bash
npm install @capacitor/assets --save-dev
# put a 1024x1024 icon.png and splash in ./assets, then:
npx capacitor-assets generate --ios
```

## Notes
- **Stripe:** in-app *digital* subscriptions on iOS normally have to use Apple's In-App Purchase, not Stripe, per App Store rules. Stripe is fine for the **web/PWA** version and for physical goods/services. If you ship to the App Store, plan to add StoreKit/IAP for the Pro unlock; the web build keeps using Stripe.
- Everything runs on-device, so the app needs no backend to function offline.
