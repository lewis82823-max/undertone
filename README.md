# Undertone

A music player for your own Spotify account that you can restyle as much as you like. It's a single HTML file with no build step and no server code. Everything runs in your browser.

**Live app:** https://lewis82823-max.github.io/undertone/

Spotify redirect URI for the live app: `https://lewis82823-max.github.io/undertone/`

Also in this repo: **Tidemark**, a live crypto market tracker, at https://lewis82823-max.github.io/undertone/tidemark/ (source in `tidemark/`). It has live prices, candlestick charts with indicators, order books, a heatmap, a portfolio tracker, price alerts, calculators, a DCA backtester and Bitcoin network stats. Data comes from the free public APIs of CoinGecko, Binance, alternative.me and mempool.space. It needs no keys and no server, and everything you enter stays in your browser.

Also in this repo: **Falcons Watch**, which tells you when Team Falcons play Counter-Strike 2, at https://lewis82823-max.github.io/undertone/falcons/ (source in `falcons/`). It shows a countdown to the next match, a LIVE banner with stream links, the upcoming schedule in your time zone and recent results. To get told about every match, subscribe to its calendar feed (`falcons/falcons.ics`, a reminder 15 minutes before each match) or turn on browser alerts while the page is open. The schedule comes from Liquipedia: the `Update Falcons schedule` workflow (`.github/workflows/falcons-data.yml`, script in `scripts/update-falcons.mjs`) refreshes `falcons/data/matches.json` and the calendar every 30 minutes and redeploys the site. The page also checks Liquipedia directly when that data is stale.

Also in this repo: **Hatch**, idea agents that build you new TikTok account concepts, at https://lewis82823-max.github.io/undertone/hatch/ (source in `hatch/`). Pick a category, vibe or "faceless only" and five idea agents each return a full concept: a generated profile picture (download as PNG), username ideas, a bio, content pillars, the first 9 videos to post, a posting cadence and why the niche works. Save the ones you like. It runs entirely in your browser with no keys and no server.

Also in this repo: **The Dark Side**, a free green-and-black OSINT toolkit, at https://lewis82823-max.github.io/undertone/darkside/ (source in `darkside/`). It has four parts:

- **Directory**: 455 tools in 34 categories, each with a one-line description, as a zoomable tree or a list. Search covers names, descriptions and links, and you can star favourites.
- **Investigate**: paste a username, email, domain, IP, phone number, URL, image link, crypto wallet, file hash or name. It detects the type and builds ready-made searches across dozens of services, with pivots (email → username and domain, URL → domain) and shareable links like `#investigate=example.com`.
- **Viral**: trending boards for Google, X, TikTok, YouTube, Reddit, Spotify, Twitch, GitHub and more; a box to follow any hashtag or topic across every platform; and a viral-post checker. Paste an X, TikTok, Instagram, YouTube or Reddit link to see when it was really posted (decoded from the post ID), archive it, reverse-search its thumbnail or frames, find who's sharing it and search fact-checkers.
- **Toolkit**: tools that run in the browser and upload nothing: a Google dork builder, a decoder (Base64, hex, URL, JWT, ROT13 and more, plus a "magic" mode and MD5/SHA hashes), an IOC extractor that also reads defanged indicators, a photo EXIF and GPS reader, and a timestamp and X/Discord/TikTok/Instagram ID-to-date decoder.
- **Case notes**: collect targets and notes while you work, then download them as Markdown. They're saved only in your browser.

- **Profiles & cookies**: on the first visit a cookie banner lets people choose *Essential only* or *Memory* (remember favourites, folders and case notes on this device), and they can change it any time under **Cookie settings** in the footer. There are no ads, analytics or tracking. Anyone can create a **profile** with a name and password: its data is encrypted on the device (AES-256, with a key derived from the password using PBKDF2), with an optional "Keep me signed in for 30 days", plus export/import, change password and delete. Profiles never leave the device and there is no password reset. The code is in `darkside/boot.js` (storage, cookies, encryption) and `darkside/account.js` (the menus and dialogs).

- **My Tools**: visitors add their own tools to the directory (they appear under ★ My Tools in the tree, list and search) and can suggest them to the site as a pre-filled GitHub issue. The owner reviews suggestions in the Owner Console and adds them in one click.
- **Points & ranks**: visitors earn XP for real investigative work (daily caps, and no repeat points for the same target), climb 11 ranks from Initiate to Legend, unlock 17 badges, keep daily streaks and can download a rank card. It's all stored with the visitor's own data; there's no leaderboard because there's no server.
- **Customise**: each visitor can choose colours (presets or their own), text size, an easy-to-read font (Atkinson Hyperlegible), high contrast, density, calm mode, start tab and which tabs to show.
- **More Toolkit tools**: a leaked-password check (k-anonymity: only 5 hash characters leave the browser), an email and username guesser, and a coordinate converter (decimal, DMS, geohash, map links → 12 map services).
- **Rules & quality**: privacy policy, terms of use and accessibility statement (`darkside/privacy.html`); self-hosted fonts (no Google Fonts requests); a Content Security Policy; social share image and install-to-home-screen manifest; every page and dialog passes an axe-core WCAG 2.2 AA audit.
- **Owner Console** (`darkside/admin.html`, owner only): post an announcement banner, switch on maintenance mode, edit the site name, title, description and footer, turn tabs and features on or off, change the accent colours, add/edit/reorder/delete directory tools, restore earlier versions, and watch deploys. Settings live in `darkside/config.json`, which every visitor's browser loads. Because the site has no server, access is protected by GitHub: unlocking needs a fine-grained GitHub token belonging to the repository owner (Contents: read and write, Issues: read and write for suggestions, Actions: read). The token is stored only on the owner's device, encrypted with the admin password, and each change is committed to `main`, which redeploys the site.

To add or change directory tools, use the Owner Console or edit `darkside/data.js`.

## What you can customise

- **Themes**: 8 presets, or "Follow system" for automatic light and dark. You can also edit every colour yourself.
- **Accent from album art**: the accent colour changes to match whatever is playing.
- **Fonts**: 6 pairings (Grotesk, Editorial, Rounded, Geometric, Terminal, Condensed).
- **Shape**: corner roundness, square/rounded/circle artwork, and compact/cosy/roomy density.
- **Layout**: sidebar on the left or right, player bar at the bottom or top, and a slim sidebar option.
- **Now Playing screen**: Cover, Vinyl (a record that spins while playing), Ambient and Minimal styles.
- **Home page**: show, hide and reorder sections.
- **Effects**: album-art glow, film grain, and an option to turn animations off.
- **Custom CSS** for anything else.
- **Share a theme**: copy it as text and paste it into someone else's Undertone.
- **Extras**: sleep timer, device switching (Spotify Connect), queue view, keyboard shortcuts.

## Run it with your Spotify account

### 1. Start it locally

```bash
cd undertone
python3 -m http.server 8888 --bind 127.0.0.1
```

Open **http://127.0.0.1:8888**. Spotify doesn't accept `localhost` as a redirect address, so use `127.0.0.1`.

### 2. Create a Spotify app (once)

1. Go to https://developer.spotify.com/dashboard and choose **Create app**.
2. Under **Redirect URIs**, add `http://127.0.0.1:8888/`. It must match exactly, including the trailing slash.
3. Tick **Web API** and **Web Playback SDK**, then save.
4. Copy the **Client ID**.
5. New apps start in Development Mode, which only lets approved accounts sign in. If sign-in is refused, open the app's **User Management** page and add your Spotify email.

### 3. Connect

In Undertone, click **Connect Spotify**, paste the Client ID and approve the sign-in.

## Hosting it online (optional)

Put `index.html` on any static HTTPS host, such as GitHub Pages, Netlify or Cloudflare Pages. Then add that address (for example `https://you.github.io/undertone/`) as another Redirect URI in your Spotify app.

## Good to know

- **Playing music needs Spotify Premium.** This applies both to playing in the browser and to controlling other devices. Free accounts can still browse their library, search and save songs.
- Your sign-in token and Client ID are kept only in your browser's local storage. Choose **Disconnect** from the account menu to clear them.
- Spotify doesn't let apps access the audio itself, so there's no real audio visualiser or equaliser. The moving bars next to the playing song are only decoration.
- Without a connected account, the app shows a sample library so you can try everything. The demo doesn't play any sound.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| Space | Play / pause |
| ← / → | Seek back / forward 10 s |
| Shift + ← / → | Previous / next track |
| / | Search |
| N | Now Playing screen |
| , | Customise |
| Esc | Close panels |

## Files

- `src/app.html` is the source.
- `build.sh` wraps the source into a complete page, `index.html`.
- `index.html` is the file you open or host.
