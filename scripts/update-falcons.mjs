// Fetches Team Falcons' CS2 matches from Liquipedia and writes falcons/data/matches.json and falcons/falcons.ics.
// Run by .github/workflows/falcons-data.yml. Locally: node scripts/update-falcons.mjs
// Follows Liquipedia's API terms: a descriptive User-Agent, gzip, and at most one parse request per 30 seconds.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import "../falcons/parser.js";

const P = globalThis.FalconsParser;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_JSON = join(ROOT, "falcons/data/matches.json");
const OUT_ICS = join(ROOT, "falcons/falcons.ics");
const API = "https://liquipedia.net/counterstrike/api.php";
const UA = `FalconsWatch/1.0 (https://github.com/${process.env.GITHUB_REPOSITORY || "falcons-watch"})`;
// Team page has the upcoming ticker; Liquipedia:Matches also carries live and just-finished matches with scores.
const PAGES = ["Team_Falcons", "Liquipedia:Matches"];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchPage(page) {
  const url = `${API}?action=parse&format=json&prop=text&formatversion=2&page=${encodeURIComponent(page)}`;
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Encoding": "gzip" } });
  if (!res.ok) throw new Error(`${page}: HTTP ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(`${page}: ${j.error.info || j.error.code}`);
  return typeof j.parse.text === "string" ? j.parse.text : j.parse.text["*"];
}

let old = { matches: [] };
try { old = JSON.parse(await readFile(OUT_JSON, "utf8")); } catch {}

const fresh = [];
const errors = [];
for (let i = 0; i < PAGES.length; i++) {
  if (i) await sleep(31000);
  try {
    const list = P.parse(await fetchPage(PAGES[i]));
    console.log(`${PAGES[i]}: ${list.length} Falcons matches`);
    fresh.push(list);
  } catch (e) {
    console.error(String(e));
    errors.push(String(e.message || e));
  }
}

if (!fresh.length) {
  console.error("No page could be read; leaving data unchanged.");
  process.exit(1);
}

const matches = P.merge(old.matches, fresh);
const strip = (o) => JSON.stringify(o.matches);
if (strip({ matches }) === strip(old) && old.updated && Date.now() - Date.parse(old.updated) < 6 * 36e5) {
  console.log("No changes.");
  process.exit(0);
}

await mkdir(dirname(OUT_JSON), { recursive: true });
await writeFile(OUT_JSON, JSON.stringify({ updated: new Date().toISOString(), source: "Liquipedia", errors, matches }, null, 2) + "\n");
await writeFile(OUT_ICS, P.ics(matches, { alarmMin: 15 }));
console.log(`Wrote ${matches.length} matches.`);
