# Undertone

A music player for your own Spotify account that you can restyle as much as you like. It's a single HTML file with no build step and no server code. Everything runs in your browser.

**Live app:** https://lewis82823-max.github.io/undertone/

Spotify redirect URI for the live app: `https://lewis82823-max.github.io/undertone/`

Also in this repo: **Tidemark**, a live crypto market tracker, at https://lewis82823-max.github.io/undertone/tidemark/ (source in `tidemark/`). It has live prices, candlestick charts with indicators, order books, a heatmap, a portfolio tracker, price alerts, calculators, a DCA backtester and Bitcoin network stats. Data comes from the free public APIs of CoinGecko, Binance, alternative.me and mempool.space. It needs no keys and no server, and everything you enter stays in your browser.

Also in this repo: **Falcons Watch**, which tells you when Team Falcons play Counter-Strike 2, at https://lewis82823-max.github.io/undertone/falcons/ (source in `falcons/`). It shows a countdown to the next match, a LIVE banner with stream links, the upcoming schedule in your time zone and recent results. To get told about every match, subscribe to its calendar feed (`falcons/falcons.ics`, a reminder 15 minutes before each match) or turn on browser alerts while the page is open. The schedule comes from Liquipedia: the `Update Falcons schedule` workflow (`.github/workflows/falcons-data.yml`, script in `scripts/update-falcons.mjs`) refreshes `falcons/data/matches.json` and the calendar every 30 minutes and redeploys the site. The page also checks Liquipedia directly when that data is stale.

Also in this repo: **Hatch**, idea agents that build you new TikTok account concepts, at https://lewis82823-max.github.io/undertone/hatch/ (source in `hatch/`). Pick a category, vibe or "faceless only" and five idea agents each return a full concept: a generated profile picture (download as PNG), username ideas, a bio, content pillars, the first 9 videos to post, a posting cadence and why the niche works. Save the ones you like. It runs entirely in your browser with no keys and no server.

Also in this repo: **Fresco**, a photo collage maker, at https://lewis82823-max.github.io/undertone/fresco/ (source in `fresco/`). Add your photos and it finds the empty parts of each one, keeps off faces, drops in Greek gods, heroes, philosophers and temples, relights them to match the photo, and grades the colours. Shuffle for a new arrangement, drag, pinch, flip and layer pieces, cut out your own, then save. Photos never leave the browser. Art sources are listed in the app's Credits tab.

Also in this repo: **The Dark Side**, a free OSINT workstation, at https://lewis82823-max.github.io/undertone/darkside/ (source in `darkside/`). It has a field-manual design (IBM Plex, ruled lines, one signal colour), a left navigation rail, and a command palette (Ctrl K / ⌘K) that jumps to any section, tool, action or directory entry.

- **Home**: an operations dashboard with a single investigate box, quick starts, your current case, recent investigations and stats.
- **Directory**: 455 tools in 34 categories with descriptions, as a zoomable tree or a list, plus visitors' own **My Tools** and suggestions to the owner.
- **Investigate**: paste any indicator to get **live intelligence** on the page, from free keyless public sources, plus grouped ready-made searches and pivots. Domains get DNS, RDAP registration, hosting, SPF/DMARC, subdomains from certificate logs and Wayback history. IPs get location, network owner, open ports and CVEs (Shodan InternetDB), RDAP and reverse DNS. Usernames get the GitHub profile; emails get the provider type and MX; wallets get BTC/ETH balances; names get Wikipedia and GDELT news; phone numbers get an offline libphonenumber analysis. Visitors can pause live lookups at any time.
- **Viral**: trending boards, a trend tracker and a viral-post checker that decodes the real post time from X/TikTok/Instagram IDs.
- **Toolkit** (27 tools, files never leave the device):
  - Search: dork builder, bulk investigate (up to 1,000 indicators, live resolve, CSV export), email & username guesser, name variants (transliteration systems, nicknames, formats), link inspector (homograph/punycode, decoy `@`, brand-in-subdomain, hidden redirects, tracking removal), lookalike domains (typosquatting variants checked live).
  - Images & media: photo EXIF & GPS, error level analysis, video frame extractor, document metadata (PDF, Word, Excel, PowerPoint, OpenDocument), QR code decoder (quishing check), photo cleaner (strip metadata).
  - Place & time: coordinates, sun & shadow chronolocation, nearby places (OpenStreetMap Overpass), time & ID decoder.
  - Files & messages: file hasher (MD5/SHA-1/SHA-256, disguised-file detection, malware database links), text compare (word/line diff), email header analyser, IOC extractor, decode & hash, leaked password check.
  - Identifiers: phone number analyser, vehicle VIN decoder (check digit offline plus NHTSA live), IBAN checker (mod-97, country length, bank code).
- **Case**: targets, a drag-and-drop **link board** (automatic and labelled manual links, PNG export), a dated **timeline** (viral-post times can be added in one click), notes, Markdown export and a **printable report**.
- **Works offline** after the first visit (a network-first service worker caches only the site's own files), with keyboard shortcuts (`?` for the list, `G` then a letter to jump between sections).
- **Points & ranks**, **Customise** (themes, text size, legible font, high contrast, density, calm mode, start page, tabs), **cookie consent** and **encrypted on-device profiles**.
- **Rules & quality**: privacy policy (including every live-data source), terms and accessibility statement (`darkside/privacy.html`); self-hosted fonts; a Content Security Policy; every page, tool and dialog passes an axe-core WCAG 2.2 AA audit.
- **Owner Console** (`darkside/admin.html`, owner only): announcements, maintenance mode, site name/SEO/footer, feature switches, accent colours, a directory editor, visitor suggestions, version history with undo, and deploy status. Access is protected by a fine-grained GitHub token belonging to the repository owner (Contents: read and write, Issues: read and write, Actions: read). The token is stored only on the owner's device, encrypted with the admin password.

To add or change directory tools, use the Owner Console or edit `darkside/data.js`.

Also in this repo: **Rankboard**, a chess player profile page you can customise, at https://lewis82823-max.github.io/undertone/rankboard/ (source in `rankboard/`). Open **Customise** to change the username, title, flag, picture, bio, followers and badges. You can also set the Bullet, Blitz, Rapid, Daily, Puzzles and Puzzle Rush ratings with their peaks and win/loss/draw records, edit the recent games and achievements, and pick light or dark mode and an accent colour. The rating graph redraws from the numbers you enter. Everything is saved in your browser, and you can export a profile as JSON and import it again.

Also in this repo: **Kali Toolkit**, a searchable reference to the best tools in Kali Linux and how to use them, at https://lewis82823-max.github.io/undertone/kali/ (source in `kali/`). It lists 51 tools across 12 categories (information gathering, web, passwords, wireless, exploitation, forensics and more), each with what it is for, tags and example commands you can copy. It has live search (press `/`), category filters, a suggested workflow, light and dark modes, and a prominent reminder to only test systems you own or are authorised to test. It runs entirely in your browser.

Also in this repo: **Gambit**, a full chess-coaching app (an installable iOS/Android web app), at https://lewis82823-max.github.io/undertone/gambit/ (source in `gambit/`). On first run it has a sign-up (an on-device profile), a five-step intro slideshow and an interactive tutorial, then opens the app. Play bots at any rating from 100 to 2850 (ten named opponents plus a custom-strength slider), with takebacks, board flip, a move list, sound and (Pro) a live evaluation bar and hints. Learn from interactive opening, tactics and endgame lessons; solve a puzzle trainer with streaks; and replay famous grandmaster games move by move with coaching notes. It has a **Gambit Pro** plan with feature gating: the owner connects **Stripe** (a Buy Button or Payment Link, pasted in Settings) and can issue unlock codes. The chess engine is built from scratch and perft-verified; everything runs on-device with no server and works offline. For a real App Store `.ipa`, wrap the same code with Capacitor and build in Xcode on a Mac — see `gambit/BUILD-IPA.md`.

Also in this repo: **Grandmaster**, a premium AI chess platform (an installable web app), at https://lewis82823-max.github.io/undertone/grandmaster/ (source in `grandmaster/`). It opens with a quick on-device onboarding (username, colour, skill), then a dashboard with your ratings, stats, daily goals and a daily puzzle. Play Stockfish at any strength (ten named opponents with distinct styles, plus a custom-Elo slider) with real chess clocks, a live evaluation bar, hints, takebacks and opening detection — or pass-and-play a friend locally. After each game the **AI coach** runs a Stockfish analysis and reports per-move accuracy, annotations (Brilliant/Best/Mistake/Blunder), your recurring weaknesses and targeted drills — all driven by real engine evaluations, never invented. Learn from an opening trainer and explorer, tactical motifs and endgame guides; solve a rated puzzle ladder (72 engine-validated puzzles) with streaks; and track a full profile with a **Glicko-2** rating per time control, a rating-history chart, achievements and game history. Everything runs on-device with no server and works offline. Online multiplayer and global leaderboards are honestly deferred — they need a backend — and the app says so rather than faking them.

Also in this repo: **Nexus Chess**, an ultra-premium chess platform (an installable, offline-capable web app), at https://lewis82823-max.github.io/undertone/nexus/ (source in `nexus/`). It wraps full play, study and training in a dark luxury obsidian-and-champagne-gold interface with six board themes and three piece styles. **Play** Stockfish across ten styled opponents (Elo 450–2850) or a custom-Elo slider, with time controls from bullet to classical, Chess960, a live evaluation bar, hints, takebacks, opening detection, PGN export and pass-and-play — every game saved for replay and review. **Learn** from a 17-opening library (lines, plans, variations, traps, quizzes and spaced-repetition flashcards you add to a personal repertoire) and a Grandmaster Knowledge Centre of twelve legends with styles, lessons and four engine-verified replayable classics. **Train** with a rated puzzle ladder, eight tactical motifs with worked examples, five playable endgames, a blindfold trainer and a seven-course academy. The **AI Coach** runs a real Stockfish analysis for per-move accuracy, annotations, weaknesses and drills, with written commentary that is clearly labelled rule-based rather than passed off as an engine or an LLM. A local **Owner panel** and **subscription tiers** are included as on-device previews, each labelled plainly: a static site has no server, so there is no secure role, no real accounts and no billing — and the app says so instead of faking them. Every opening line, famous game, motif and endgame was verified legal by the chess engine before shipping; unverifiable content was removed rather than guessed. Everything runs on-device with no account and works offline.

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
