'use strict';
(() => {
const LWC = window.LightweightCharts;

/* =====================================================================
   Utilities
   ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const linkUrl = u => (typeof u === 'string' && /^https?:\/\/[^\s"<>]+$/i.test(u.trim())) ? u.trim() : '';
const imgUrl = u => (typeof u === 'string' && /^https:\/\/[^\s"<>]+$/i.test(u)) ? u : '';
const LS = {
  get(k, d) { try { const v = localStorage.getItem('tm.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tm.' + k, JSON.stringify(v)); } catch {} }
};
class ApiErr extends Error { constructor(m, status) { super(m); this.status = status; } }
const isTyping = t => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
const cssVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

const IC = {
  star: '<svg class="i" viewBox="0 0 24 24"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>',
  search: '<svg class="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  sun: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>',
  moon: '<svg class="i" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
  auto: '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
  x: '<svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  plus: '<svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  bell: '<svg class="i" viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/></svg>',
  trash: '<svg class="i" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/></svg>',
  eye: '<svg class="i" viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>',
  eyeOff: '<svg class="i" viewBox="0 0 24 24"><path d="M3 3l18 18M10.5 6c.5-.1 1-.1 1.5-.1 6 0 9.5 6.1 9.5 6.1a17 17 0 0 1-3 3.6M6.6 6.9C4 8.6 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.5 4.6-1.3M9.9 9.9a2.8 2.8 0 0 0 4.2 4.2"/></svg>',
  swap: '<svg class="i" viewBox="0 0 24 24"><path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3"/></svg>',
  ext: '<svg class="i" viewBox="0 0 24 24" style="width:12px;height:12px"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  grid: '<svg class="i" viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/></svg>',
  wallet: '<svg class="i" viewBox="0 0 24 24"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3M4 7.5V17a2 2 0 0 0 2 2h14V8H6.5A2.5 2.5 0 0 1 4 7.5z"/><circle cx="16" cy="13.5" r="1.2"/></svg>',
  tool: '<svg class="i" viewBox="0 0 24 24"><path d="M14.5 6.5a4 4 0 0 0 5 5l-8.5 8.5a2.1 2.1 0 0 1-3-3z"/></svg>',
  cube: '<svg class="i" viewBox="0 0 24 24"><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12 4 7.5"/></svg>',
  list: '<svg class="i" viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>'
};

/* =====================================================================
   Currencies & formatting
   ===================================================================== */
const CURS = [['usd', 'US Dollar'], ['eur', 'Euro'], ['gbp', 'British Pound'], ['jpy', 'Japanese Yen'], ['aud', 'Australian Dollar'], ['cad', 'Canadian Dollar'], ['chf', 'Swiss Franc'], ['inr', 'Indian Rupee'], ['cny', 'Chinese Yuan'], ['krw', 'South Korean Won'], ['brl', 'Brazilian Real'], ['try', 'Turkish Lira'], ['sgd', 'Singapore Dollar'], ['hkd', 'Hong Kong Dollar'], ['nzd', 'New Zealand Dollar'], ['zar', 'South African Rand'], ['mxn', 'Mexican Peso'], ['sek', 'Swedish Krona'], ['nok', 'Norwegian Krone'], ['pln', 'Polish Złoty'], ['aed', 'UAE Dirham'], ['btc', 'Bitcoin'], ['eth', 'Ether']];
const CUR_NAME = Object.fromEntries(CURS);
const CRYPTO_CUR = new Set(['btc', 'eth']);
function guessCur() {
  const l = (navigator.language || '').toLowerCase(); const cc = l.split('-')[1] || '';
  const m = { gb: 'gbp', uk: 'gbp', de: 'eur', fr: 'eur', es: 'eur', it: 'eur', nl: 'eur', ie: 'eur', at: 'eur', be: 'eur', fi: 'eur', pt: 'eur', gr: 'eur', jp: 'jpy', au: 'aud', ca: 'cad', ch: 'chf', in: 'inr', kr: 'krw', br: 'brl', tr: 'try', sg: 'sgd', hk: 'hkd', nz: 'nzd', za: 'zar', mx: 'mxn', se: 'sek', no: 'nok', pl: 'pln', ae: 'aed' };
  return m[cc] || 'usd';
}
const nfCache = new Map();
function nf(o) { const k = JSON.stringify(o); let f = nfCache.get(k); if (!f) { f = new Intl.NumberFormat(undefined, o); nfCache.set(k, f); } return f; }
const curDigits = cur => CRYPTO_CUR.has(cur) ? 2 : nf({ style: 'currency', currency: cur.toUpperCase() }).resolvedOptions().maximumFractionDigits;

function money(v, cur = S.cur, { compact = false, sign = false } = {}) {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v);
  if (CRYPTO_CUR.has(cur)) {
    let o;
    if (compact && a >= 1e5) o = { notation: 'compact', maximumFractionDigits: 2 };
    else if (a >= 1000) o = { maximumFractionDigits: 2 };
    else if (a >= 1) o = { minimumFractionDigits: 2, maximumFractionDigits: 4 };
    else if (a === 0) o = { maximumFractionDigits: 0 };
    else o = { maximumSignificantDigits: 4 };
    return nf({ ...o, signDisplay: sign ? 'exceptZero' : 'auto' }).format(v).replace('-', '−') + ' ' + cur.toUpperCase();
  }
  const C = cur.toUpperCase(); let o;
  if (compact && a >= 1e5) o = { notation: 'compact', maximumFractionDigits: 2 };
  else if (a >= 1 || a === 0) { const d = curDigits(cur); o = { minimumFractionDigits: d, maximumFractionDigits: d }; }
  else if (a >= 0.01) o = { minimumFractionDigits: 4, maximumFractionDigits: 4 };
  else o = { minimumSignificantDigits: 2, maximumSignificantDigits: 4 };
  return nf({ style: 'currency', currency: C, ...o, signDisplay: sign ? 'exceptZero' : 'auto' }).format(v).replace('-', '−');
}
function pct(v, dp = 2) {
  if (v == null || !isFinite(v)) return '—';
  const r = +v.toFixed(dp);
  return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(dp) + '%';
}
const tone = (v, dp = 2) => { if (v == null || !isFinite(v)) return 'faint'; const r = +v.toFixed(dp); return r > 0 ? 'up' : r < 0 ? 'down' : ''; };
const pctHtml = (v, dp = 2) => `<span class="${tone(v, dp)}">${pct(v, dp)}</span>`;
const pillHtml = v => `<span class="pill ${tone(v)}">${pct(v)}</span>`;
const compact = v => v == null || !isFinite(v) ? '—' : nf({ notation: 'compact', maximumFractionDigits: 2 }).format(v);
function qty(v, max = 8) {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v);
  return nf({ maximumFractionDigits: a >= 1e6 ? 0 : a >= 1000 ? 2 : a >= 1 ? 4 : max }).format(v);
}
const intf = v => v == null || !isFinite(v) ? '—' : nf({ maximumFractionDigits: 0 }).format(v);
function ago(ms) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return s + 's ago'; const m = Math.round(s / 60); if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60); if (h < 48) return h + ' hr ago'; return Math.round(h / 24) + ' days ago';
}
const dFmt = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const dtFmt = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const tFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const fmtDate = ms => ms ? dFmt.format(new Date(ms)) : '—';
function untilText(ms) {
  const s = Math.max(0, ms / 1000); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  if (d >= 1) return `${d} day${d === 1 ? '' : 's'} ${h} hr`; if (h >= 1) return `${h} hr ${m} min`; return `${m} min`;
}
function downsample(a, n) {
  if (!Array.isArray(a) || a.length <= n) return Array.isArray(a) ? a.slice() : [];
  const out = []; const step = (a.length - 1) / (n - 1);
  for (let i = 0; i < n; i++) out.push(a[Math.round(i * step)]);
  return out;
}
function decimalsOf(str) { const s = String(str); if (!s.includes('.')) return 0; return s.replace(/0+$/, '').split('.')[1]?.length || 0; }
const fixed = (v, d) => v == null || !isFinite(v) ? '—' : nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(v);

function spark(arr, w = 128, h = 38) {
  if (!arr || arr.length < 2) return '<span class="faint">—</span>';
  let mn = Infinity, mx = -Infinity; for (const v of arr) { if (v < mn) mn = v; if (v > mx) mx = v; }
  const rng = mx - mn || 1, step = w / (arr.length - 1);
  let d = ''; arr.forEach((v, i) => { d += (i ? 'L' : 'M') + (i * step).toFixed(1) + ' ' + (h - 3 - (v - mn) / rng * (h - 6)).toFixed(1); });
  const up = arr[arr.length - 1] >= arr[0];
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" style="fill:none;stroke:var(${up ? '--up' : '--down'});stroke-width:1.4;stroke-linejoin:round;stroke-linecap:round"/></svg>`;
}

/* =====================================================================
   State
   ===================================================================== */
const S = {
  cur: LS.get('cur', null) || guessCur(),
  theme: LS.get('theme', 'system'),
  markets: [], byId: new Map(), extra: new Map(), marketsCur: null, marketsAt: 0,
  global: null, fng: null, trending: null, rates: LS.get('c.rates', null)?.d || null, bnPx: null,
  live: new Map(), liveOf: new Map(), idOfSym: new Map(),
  watch: new Set(LS.get('watch', [])),
  tbl: { sort: 'rank', dir: 1, filter: 'all', cat: '', q: '', limit: 100 },
  catLists: new Map(),
  pf: LS.get('portfolio', { cur: null, tx: [] }),
  alerts: LS.get('alerts', []),
  alertLog: LS.get('alertLog', []),
  privacy: LS.get('privacy', false),
  btc: { fees: null, height: null },
  coinCtx: null, view: null, rateLimited: false
};
if (!CUR_NAME[S.cur]) S.cur = 'usd';
if (!S.pf || !Array.isArray(S.pf.tx)) S.pf = { cur: null, tx: [] };
const savePf = () => LS.set('portfolio', S.pf);
const saveAlerts = () => { LS.set('alerts', S.alerts); LS.set('alertLog', S.alertLog.slice(0, 50)); };
const saveWatch = () => LS.set('watch', [...S.watch]);

const coinById = id => S.byId.get(id) || S.extra.get(id) || null;
function fx(cur) {
  if (!S.rates) return cur === 'usd' ? 1 : null;
  const r = S.rates[cur], u = S.rates.usd; return r && u ? r.value / u.value : null;
}
function inCur(v, from, to = S.cur) {
  if (v == null || !isFinite(v)) return null; if (from === to) return v;
  const a = fx(from), b = fx(to); return a && b ? v / a * b : null;
}
function liveOf(id) { const s = S.liveOf.get(id); return s ? S.live.get(s) || null : null; }
function priceOf(id, cur = S.cur) {
  const l = liveOf(id); const f = fx(cur);
  if (l && f) return l.p * f;
  const c = coinById(id); if (!c || c.price == null) return null;
  return inCur(c.price, c.cur, cur);
}
function chgOf(id, cur = S.cur) {
  const c = coinById(id); const l = liveOf(id);
  if (l && cur === 'usd' && l.o) return (l.p / l.o - 1) * 100;
  if (l && c && c.c24 != null && c.price && c.cur === cur) {
    const ref = c.price / (1 + c.c24 / 100); const p = priceOf(id, cur);
    return p != null ? (p / ref - 1) * 100 : c.c24;
  }
  if (l && l.o) return (l.p / l.o - 1) * 100;
  return c ? c.c24 : null;
}

const slim = (c, cur) => ({
  id: c.id, sym: String(c.symbol || '').toUpperCase(), name: c.name, img: c.image, cur,
  price: c.current_price, mcap: c.market_cap, rank: c.market_cap_rank, fdv: c.fully_diluted_valuation, vol: c.total_volume,
  hi: c.high_24h, lo: c.low_24h, c1h: c.price_change_percentage_1h_in_currency, c24: c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h,
  c7d: c.price_change_percentage_7d_in_currency, c30d: c.price_change_percentage_30d_in_currency,
  circ: c.circulating_supply, total: c.total_supply, max: c.max_supply, ath: c.ath, athChg: c.ath_change_percentage,
  spark: downsample(c.sparkline_in_7d?.price, 60).filter(v => v != null).map(v => +(+v).toPrecision(6))
});

/* =====================================================================
   Data sources
   ===================================================================== */
const CG = 'https://api.coingecko.com/api/v3';
const BN = 'https://data-api.binance.vision/api/v3';
const memo = new Map(), inflight = new Map();
let cgQueue = Promise.resolve(), cgLast = 0; const CG_GAP = 1300;
function cg(path, ttl = 60000) {
  const hit = memo.get(path);
  if (hit && Date.now() - hit.t < ttl) return Promise.resolve(hit.d);
  if (inflight.has(path)) return inflight.get(path);
  const run = async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const wait = cgLast + CG_GAP - Date.now(); if (wait > 0) await sleep(wait);
      cgLast = Date.now();
      let r;
      try { r = await fetch(CG + path); } catch { await sleep(2500); continue; }
      if (r.status === 429) { setRateLimited(true); await sleep(20000 * (attempt + 1)); continue; }
      if (r.status === 404) throw new ApiErr('Not found', 404);
      if (!r.ok) { if (r.status >= 500) { await sleep(3000); continue; } throw new ApiErr(`CoinGecko returned an error (${r.status}).`, r.status); }
      setRateLimited(false);
      const d = await r.json(); memo.set(path, { t: Date.now(), d }); return d;
    }
    if (hit) return hit.d;
    throw new ApiErr('Couldn’t reach CoinGecko. Data will retry automatically.');
  };
  const task = cgQueue.then(run); cgQueue = task.catch(() => {});
  const p = task.finally(() => inflight.delete(path)); inflight.set(path, p); return p;
}
async function getJSON(url) {
  let r; try { r = await fetch(url); } catch { throw new ApiErr(`Couldn’t reach ${new URL(url).hostname}.`); }
  if (!r.ok) { let m = ''; try { m = (await r.json()).msg || ''; } catch {} throw new ApiErr(m || `${new URL(url).hostname} returned ${r.status}.`, r.status); }
  return r.json();
}
const bn = path => getJSON(BN + path);
function setRateLimited(v) { if (S.rateLimited !== v) { S.rateLimited = v; renderLiveBadge(); } }

async function loadMarkets(force) {
  const cur = S.cur;
  const d = await cg(`/coins/markets?vs_currency=${cur}&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h,7d,30d`, force ? 0 : 55000);
  if (cur !== S.cur || !Array.isArray(d)) return;
  setMarkets(d.map(c => slim(c, cur)), cur, Date.now());
  LS.set('c.mk.' + cur, { t: S.marketsAt, d: S.markets });
}
function setMarkets(list, cur, t) {
  S.markets = list; S.marketsCur = cur; S.marketsAt = t; S.byId = new Map(list.map(c => [c.id, c]));
  matchLive(); renderStrip(); checkAlerts(); S.view?.onData?.('markets');
}
async function loadCategory(cat) {
  const cur = S.cur; const key = cat + ':' + cur;
  const d = await cg(`/coins/markets?vs_currency=${cur}&category=${encodeURIComponent(cat)}&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h,7d,30d`, 90000);
  const list = d.map(c => slim(c, cur)); S.catLists.set(key, list);
  for (const c of list) if (!S.byId.has(c.id)) S.extra.set(c.id, c);
  matchLive(); return list;
}
async function loadRates() {
  const d = await cg('/exchange_rates', 290000); S.rates = d.rates; LS.set('c.rates', { t: Date.now(), d: d.rates });
  matchLive(); renderStrip(); S.view?.onData?.('rates');
}
async function loadGlobal() { const d = await cg('/global', 170000); S.global = d.data; LS.set('c.global', { t: Date.now(), d: d.data }); renderStrip(); S.view?.onData?.('global'); }
async function loadTrending() { const d = await cg('/search/trending', 590000); S.trending = (d.coins || []).map(x => x.item); LS.set('c.trending', { t: Date.now(), d: S.trending }); S.view?.onData?.('trending'); }
async function loadFng() { const d = await getJSON('https://api.alternative.me/fng/?limit=31'); S.fng = d.data; LS.set('c.fng', { t: Date.now(), d: d.data }); renderStrip(); S.view?.onData?.('fng'); }
async function loadBtcLite() {
  const [fees, height] = await Promise.all([getJSON('https://mempool.space/api/v1/fees/recommended'), getJSON('https://mempool.space/api/blocks/tip/height')]);
  S.btc.fees = fees; S.btc.height = height; renderStrip(); S.view?.onData?.('btc');
}
let bnPxPromise = null;
function refreshBnPx() {
  bnPxPromise = bn('/ticker/price').then(d => {
    const m = new Map(); for (const t of d) if (t.symbol.endsWith('USDT')) m.set(t.symbol, +t.price);
    S.bnPx = m; LS.set('c.bnpx', { t: Date.now(), d: Object.fromEntries(m) }); matchLive(); S.view?.onData?.('bnpx');
  }).catch(() => {});
  return bnPxPromise;
}
async function refreshExtras() {
  const ids = new Set();
  for (const t of S.pf.tx) ids.add(t.coin.id);
  for (const a of S.alerts) ids.add(a.coin.id);
  for (const id of S.watch) ids.add(id);
  const need = [...ids].filter(id => !S.byId.has(id));
  if (!need.length) return;
  const cur = S.cur;
  const d = await cg(`/simple/price?ids=${need.slice(0, 100).map(encodeURIComponent).join(',')}&vs_currencies=${cur}&include_24hr_change=true&include_market_cap=true`, 55000);
  for (const id of need) {
    const r = d[id]; if (!r || r[cur] == null) continue;
    const prev = S.extra.get(id) || {};
    const meta = S.pf.tx.find(t => t.coin.id === id)?.coin || S.alerts.find(a => a.coin.id === id)?.coin || {};
    S.extra.set(id, { ...prev, id, sym: prev.sym || meta.sym || '', name: prev.name || meta.name || id, img: prev.img || meta.img || '', cur, price: r[cur], c24: r[cur + '_24h_change'], mcap: r[cur + '_market_cap'] });
  }
  matchLive(); checkAlerts(); S.view?.onData?.('extras');
}

/* =====================================================================
   Live prices (Binance): WebSocket with REST fallback
   ===================================================================== */
function matchLive() {
  if (!S.bnPx) return;
  S.liveOf.clear(); S.idOfSym.clear();
  const add = (id, sym, usd) => {
    if (!sym || !usd || !isFinite(usd)) return;
    const s = sym.toUpperCase() + 'USDT'; const p = S.bnPx.get(s);
    if (!p || Math.abs(p / usd - 1) > 0.03) return;
    if (S.idOfSym.has(s)) return;
    S.liveOf.set(id, s); S.idOfSym.set(s, id);
  };
  if (S.coinCtx) add(S.coinCtx.id, S.coinCtx.sym, S.coinCtx.usd);
  for (const c of S.markets) add(c.id, c.sym, inCur(c.price, c.cur, 'usd'));
  for (const c of S.extra.values()) add(c.id, c.sym, inCur(c.price, c.cur, 'usd'));
  Live.sync();
}
function wantedSymbols() {
  const out = []; const seen = new Set(); const push = id => { const s = S.liveOf.get(id); if (s && !seen.has(s)) { seen.add(s); out.push(s); } };
  if (S.coinCtx) push(S.coinCtx.id);
  S.pf.tx.forEach(t => push(t.coin.id)); S.alerts.forEach(a => push(a.coin.id)); S.watch.forEach(push);
  for (const c of S.markets) { if (out.length >= 160) break; push(c.id); }
  for (const id of S.liveOf.keys()) { if (out.length >= 200) break; push(id); }
  return out;
}
const Live = {
  key: '', syms: [], ws: null, mode: 'off', pollT: 0, retry: 0, reconT: 0, dogT: 0,
  sync() { const w = wantedSymbols(); const k = w.slice().sort().join(','); if (k === this.key) return; this.key = k; this.syms = w; this.connect(); },
  connect() {
    this.closeWs(); clearTimeout(this.reconT);
    if (!this.syms.length) { this.stopPoll(); this.setMode('off'); return; }
    if (!('WebSocket' in window)) { this.startPoll(); return; }
    let ws;
    try { ws = new WebSocket('wss://data-stream.binance.vision/stream?streams=' + this.syms.map(s => s.toLowerCase() + '@miniTicker').join('/')); }
    catch { this.startPoll(); return; }
    this.ws = ws;
    this.dogT = setTimeout(() => { if (this.ws === ws && this.mode !== 'ws') this.startPoll(); }, 7000);
    ws.onmessage = ev => {
      if (this.ws !== ws) return;
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      const d = m.data || m; if (!d || !d.s || d.c == null) return;
      if (this.mode !== 'ws') { this.stopPoll(); this.setMode('ws'); this.retry = 0; }
      tick(d.s, +d.c, +d.o);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return; this.ws = null; this.startPoll();
      const delay = Math.min(120000, 5000 * 2 ** this.retry++); this.reconT = setTimeout(() => this.connect(), delay);
    };
  },
  closeWs() { clearTimeout(this.dogT); const w = this.ws; this.ws = null; if (w) { try { w.close(); } catch {} } },
  startPoll() { if (this.mode === 'poll' && this.pollT) return; this.setMode('poll'); this.stopPoll(); this.pollOnce(); this.pollT = setInterval(() => this.pollOnce(), 10000); },
  stopPoll() { clearInterval(this.pollT); this.pollT = 0; },
  async pollOnce() {
    if (document.hidden) return;
    const syms = this.syms.slice();
    for (let i = 0; i < syms.length; i += 100) {
      const chunk = syms.slice(i, i + 100);
      try {
        const d = await bn('/ticker/24hr?type=MINI&symbols=' + encodeURIComponent(JSON.stringify(chunk)));
        for (const t of d) tick(t.symbol, +t.lastPrice, +t.openPrice);
      } catch (e) { if (e.status === 400) refreshBnPx(); }
    }
  },
  setMode(m) { if (this.mode !== m) { this.mode = m; renderLiveBadge(); } }
};
const pendingSyms = new Set(); let flushT = 0;
function tick(sym, p, o) {
  if (!isFinite(p) || p <= 0) return;
  S.live.set(sym, { p, o: isFinite(o) && o > 0 ? o : null, t: Date.now() });
  pendingSyms.add(sym); if (!flushT) flushT = setTimeout(flushLive, 300);
}
function flashEl(el, up) { el.classList.remove('flash-up', 'flash-down'); void el.offsetWidth; el.classList.add(up ? 'flash-up' : 'flash-down'); }
function flushLive() {
  flushT = 0; const syms = [...pendingSyms]; pendingSyms.clear();
  const ids = syms.map(s => S.idOfSym.get(s)).filter(Boolean);
  for (const id of ids) {
    const sel = CSS.escape(id);
    for (const el of $$(`[data-lp="${sel}"]`)) {
      const cur = el.dataset.cur || S.cur; const p = priceOf(id, cur); if (p == null) continue;
      const prev = +el.dataset.v; el.dataset.v = p; el.textContent = money(p, cur);
      if (prev && p !== prev && el.dataset.flash !== 'off') flashEl(el.closest('td') || el, p > prev);
    }
    for (const el of $$(`[data-lc="${sel}"]`)) { const c = chgOf(id, el.dataset.cur || S.cur); el.innerHTML = el.dataset.pill ? pillHtml(c) : pctHtml(c); }
  }
  S.view?.onLive?.(ids, syms);
  checkAlerts();
}

/* =====================================================================
   Header: market strip, currency, theme, live badge
   ===================================================================== */
function renderStrip() {
  const g = S.global, el = $('#strip'); if (!el) return;
  const cur = S.cur;
  const item = (k, v) => `<span><span class="k">${k}</span><span class="v">${v}</span></span>`;
  const parts = [];
  if (g) {
    const mc = g.total_market_cap?.[cur], vol = g.total_volume?.[cur];
    parts.push(item('Market cap', `${money(mc, cur, { compact: true })} ${pctHtml(g.market_cap_change_percentage_24h_usd)}`));
    parts.push(item('24h volume', money(vol, cur, { compact: true })));
    parts.push(item('Dominance', `BTC ${fixed(g.market_cap_percentage?.btc, 1)}% · ETH ${fixed(g.market_cap_percentage?.eth, 1)}%`));
    parts.push(item('Coins', intf(g.active_cryptocurrencies)));
  } else parts.push('<span class="faint">Loading market data…</span>');
  if (S.fng?.[0]) parts.push(item('Fear &amp; Greed', `${esc(S.fng[0].value)}/100 <span class="muted">${esc(S.fng[0].value_classification)}</span>`));
  if (S.btc.fees) parts.push(item('BTC fee', `${S.btc.fees.halfHourFee} sat/vB`));
  if (S.btc.height) parts.push(item('Block', intf(S.btc.height)));
  el.innerHTML = parts.join('') + '<span class="livebadge" id="livebadge"></span>';
  renderLiveBadge();
}
function renderLiveBadge() {
  const el = $('#livebadge'); if (!el) return;
  let dot = '', txt = '';
  if (S.rateLimited) { dot = 'warn'; txt = 'CoinGecko busy, retrying'; }
  else if (Live.mode === 'ws') { dot = 'on'; txt = 'Live prices'; }
  else if (Live.mode === 'poll') { dot = 'on'; txt = 'Prices update every 10s'; }
  else { txt = S.marketsAt ? 'Updated ' + ago(S.marketsAt) : 'Connecting…'; }
  el.innerHTML = `<span class="dot ${dot}"></span>${txt}`;
  el.title = Live.mode === 'ws' ? 'Streaming from Binance' : Live.mode === 'poll' ? 'Polling Binance every 10 seconds' : '';
}
function renderCurSelect() {
  const s = $('#cur');
  s.innerHTML = `<optgroup label="Fiat">${CURS.filter(c => !CRYPTO_CUR.has(c[0])).map(([k, n]) => `<option value="${k}" ${k === S.cur ? 'selected' : ''}>${k.toUpperCase()} · ${esc(n)}</option>`).join('')}</optgroup><optgroup label="Crypto">${CURS.filter(c => CRYPTO_CUR.has(c[0])).map(([k, n]) => `<option value="${k}" ${k === S.cur ? 'selected' : ''}>${k.toUpperCase()} · ${esc(n)}</option>`).join('')}</optgroup>`;
  s.onchange = () => setCur(s.value);
}
function setCur(c) {
  if (!CUR_NAME[c] || c === S.cur) return;
  S.cur = c; LS.set('cur', c); $('#cur').value = c;
  const cached = LS.get('c.mk.' + c, null);
  if (cached?.d?.length) setMarkets(cached.d, c, cached.t);
  renderStrip(); route();
  loadMarkets(true).catch(e => toast(e.message));
  refreshExtras().catch(() => {});
}
function applyTheme() {
  const t = S.theme; if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  const b = $('#theme'); b.innerHTML = t === 'dark' ? IC.moon : t === 'light' ? IC.sun : IC.auto;
  const name = { system: 'Theme: match system', dark: 'Theme: dark', light: 'Theme: light' }[t]; b.title = name; b.setAttribute('aria-label', name + '. Click to change.');
  const mc = document.querySelector('meta[name="theme-color"]'); if (mc) setTimeout(() => { mc.content = cssVar('--bg') || '#0c0f15'; }, 0);
  S.view?.onTheme?.();
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (S.theme === 'system') applyTheme(); });

/* =====================================================================
   Small components
   ===================================================================== */
function toast(msg, { alert = false, ms = 3800 } = {}) {
  const t = document.createElement('div'); t.className = 'toast' + (alert ? ' alert' : ''); t.setAttribute('role', 'status');
  t.innerHTML = msg; $('#toasts').appendChild(t); setTimeout(() => t.remove(), alert ? 9000 : ms);
}
function modal({ title, body, foot = '', cls = '', onMount }) {
  const prev = document.activeElement;
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title || (cls === 'cmd' ? 'Search' : 'Dialog'))}">${title ? `<div class="modal-h"><h2>${esc(title)}</h2><button class="iconbtn" data-close aria-label="Close">${IC.x}</button></div>` : ''}<div class="modal-b">${body}</div>${foot ? `<div class="modal-f">${foot}</div>` : ''}</div>`;
  $('#layer').appendChild(bg);
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey, true); try { prev?.focus?.(); } catch {} };
  document.addEventListener('keydown', onKey, true);
  bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
  bg.addEventListener('click', e => { if (e.target.closest('[data-close]')) close(); });
  onMount?.(bg.querySelector('.modal'), close);
  return close;
}
function coinCell(c, link = true) {
  const inner = `<img src="${esc(imgUrl(c.img))}" alt="" loading="lazy" width="24" height="24"><span class="ell"><span class="n">${esc(c.name)}</span> <span class="s">${esc(c.sym)}</span></span>`;
  return link ? `<a class="coin" href="#/coin/${encodeURIComponent(c.id)}">${inner}</a>` : `<span class="coin">${inner}</span>`;
}
function starBtn(id) { const on = S.watch.has(id); return `<button class="starbtn ${on ? 'on' : ''}" data-star="${esc(id)}" aria-label="${on ? 'Remove from' : 'Add to'} watchlist" aria-pressed="${on}">${IC.star}</button>`; }
function toggleWatch(id) {
  if (S.watch.has(id)) { S.watch.delete(id); toast('Removed from watchlist'); } else { S.watch.add(id); toast('Added to watchlist'); }
  saveWatch();
  for (const b of $$(`[data-star="${CSS.escape(id)}"]`)) { const on = S.watch.has(id); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', (on ? 'Remove from' : 'Add to') + ' watchlist'); }
  matchLive(); S.view?.onData?.('watch');
}
document.addEventListener('error', e => { const t = e.target; if (t && t.tagName === 'IMG') { t.removeAttribute('src'); t.classList.add('noimg'); } }, true);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-star]'); if (!b) return;
  e.preventDefault(); e.stopPropagation(); toggleWatch(b.dataset.star);
}, true);

/* Asset picker used by portfolio, alerts and tools */
function picker(root, { onPick, filter } = {}) {
  root.innerHTML = `<div class="picker"><input type="search" class="pk-in" placeholder="Search for a coin" autocomplete="off" spellcheck="false" aria-label="Search for a coin"><div class="res" hidden></div></div>`;
  const inp = $('.pk-in', root), res = $('.res', root); let items = [], act = 0, t = 0, token = 0;
  const local = q => {
    q = q.toLowerCase();
    const all = [...S.markets, ...[...S.extra.values()].filter(c => !S.byId.has(c.id))];
    return all.filter(c => (!filter || filter(c)) && (c.name.toLowerCase().includes(q) || c.sym.toLowerCase().startsWith(q)))
      .sort((a, b) => (b.sym.toLowerCase() === q) - (a.sym.toLowerCase() === q) || (a.rank || 1e9) - (b.rank || 1e9)).slice(0, 8);
  };
  const draw = () => {
    if (!items.length) { res.innerHTML = `<div class="empty" style="padding:14px">No matching coins</div>`; res.hidden = false; return; }
    res.innerHTML = items.map((c, i) => `<button type="button" data-i="${i}" class="${i === act ? 'act' : ''}"><img src="${esc(imgUrl(c.img))}" alt="" width="20" height="20"><span class="ell" style="flex:1"><b>${esc(c.name)}</b> <span class="muted">${esc(c.sym)}</span></span>${c.rank ? `<span class="faint">#${c.rank}</span>` : ''}</button>`).join('');
    res.hidden = false;
  };
  const search = () => {
    const q = inp.value.trim(); act = 0;
    if (!q) { items = S.markets.filter(c => !filter || filter(c)).slice(0, 8); draw(); return; }
    items = local(q); draw();
    clearTimeout(t); if (q.length < 2 || filter) return;
    const my = ++token;
    t = setTimeout(async () => {
      try {
        const d = await cg('/search?query=' + encodeURIComponent(q), 600000); if (my !== token) return;
        const have = new Set(items.map(c => c.id));
        const more = (d.coins || []).filter(c => !have.has(c.id)).slice(0, 8).map(c => ({ id: c.id, sym: String(c.symbol || '').toUpperCase(), name: c.name, img: c.large || c.thumb, rank: c.market_cap_rank }));
        items = items.concat(more).slice(0, 12); draw();
      } catch {}
    }, 350);
  };
  inp.addEventListener('input', search); inp.addEventListener('focus', search);
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); act = Math.min(items.length - 1, act + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); act = Math.max(0, act - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (items[act]) choose(items[act]); }
  });
  res.addEventListener('mousedown', e => e.preventDefault());
  res.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) choose(items[+b.dataset.i]); });
  inp.addEventListener('blur', () => setTimeout(() => { res.hidden = true; }, 120));
  function choose(c) {
    const coin = { id: c.id, sym: c.sym, name: c.name, img: c.img };
    root.innerHTML = `<div class="picked"><img src="${esc(imgUrl(coin.img))}" alt="" width="20" height="20"><b>${esc(coin.name)}</b><span class="muted">${esc(coin.sym)}</span><button type="button">Change</button></div>`;
    $('button', root).onclick = () => { picker(root, { onPick, filter }); onPick(null); setTimeout(() => $('.pk-in', root)?.focus(), 0); };
    onPick(coin);
  }
  return { set: c => choose(c), focus: () => inp.focus() };
}
async function ensurePrice(coin, cur) {
  let p = priceOf(coin.id, cur); if (p != null) return p;
  try {
    const d = await cg(`/simple/price?ids=${encodeURIComponent(coin.id)}&vs_currencies=${S.cur}&include_24hr_change=true`, 30000);
    const r = d[coin.id]; if (r && r[S.cur] != null) {
      S.extra.set(coin.id, { ...(S.extra.get(coin.id) || {}), id: coin.id, sym: coin.sym, name: coin.name, img: coin.img, cur: S.cur, price: r[S.cur], c24: r[S.cur + '_24h_change'] });
      matchLive(); p = priceOf(coin.id, cur);
    }
  } catch {}
  return p;
}

/* Fear & Greed gauge */
const FG_ZONES = [[0, 24, '#e5484d'], [25, 44, '#ef8a3c'], [45, 55, '#d9b730'], [56, 75, '#86c35a'], [76, 100, '#27ad6a']];
function fgColor(v) { return (FG_ZONES.find(z => v >= z[0] && v <= z[1]) || FG_ZONES[2])[2]; }
function gauge(v) {
  const cx = 75, cy = 76, r = 62;
  const pol = a => ({ x: (cx + r * Math.cos(a * Math.PI / 180)).toFixed(2), y: (cy - r * Math.sin(a * Math.PI / 180)).toFixed(2) });
  const seg = ([lo, hi, col]) => { const a0 = 180 - lo * 1.8 - (lo ? 1 : 0), a1 = 180 - (hi + 1) * 1.8 + (hi < 100 ? 1 : 0); const p0 = pol(a0), p1 = pol(Math.max(0, a1)); return `<path d="M${p0.x} ${p0.y} A${r} ${r} 0 0 1 ${p1.x} ${p1.y}" style="fill:none;stroke:${col};stroke-width:11;stroke-linecap:butt"/>`; };
  const a = (180 - clamp(v, 0, 100) * 1.8) * Math.PI / 180; const nx = cx + (r - 18) * Math.cos(a), ny = cy - (r - 18) * Math.sin(a);
  return `<svg viewBox="0 0 150 86" aria-hidden="true">${FG_ZONES.map(seg).join('')}<line x1="${cx}" y1="${cy}" x2="${nx.toFixed(2)}" y2="${ny.toFixed(2)}" style="stroke:var(--text);stroke-width:2.5;stroke-linecap:round"/><circle cx="${cx}" cy="${cy}" r="4.5" style="fill:var(--text)"/></svg>`;
}

/* =====================================================================
   Router
   ===================================================================== */
const ROUTES = [[/^#?\/?$/, 'markets'], [/^#\/coin\/([^/?#]+)$/, 'coin'], [/^#\/heatmap$/, 'heatmap'], [/^#\/portfolio$/, 'portfolio'], [/^#\/alerts$/, 'alerts'], [/^#\/tools$/, 'tools'], [/^#\/bitcoin$/, 'bitcoin']];
function route() {
  const h = location.hash || '#/'; let name = 'markets', arg = null;
  for (const [re, n] of ROUTES) { const m = h.match(re); if (m) { name = n; arg = m[1] ? decodeURIComponent(m[1]) : null; break; } }
  try { S.view?.destroy?.(); } catch (e) { console.warn(e); }
  S.view = null; S.coinCtx = null;
  for (const a of $$('#nav a')) { if (a.dataset.r === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  window.scrollTo(0, 0);
  const el = $('#view'); el.innerHTML = '';
  S.view = VIEWS[name](el, arg) || {};
}

/* =====================================================================
   View: Markets
   ===================================================================== */
const CATS = [['', 'All categories'], ['layer-1', 'Layer 1'], ['layer-2', 'Layer 2'], ['decentralized-finance-defi', 'DeFi'], ['meme-token', 'Meme'], ['artificial-intelligence', 'AI'], ['ai-agents', 'AI agents'], ['real-world-assets-rwa', 'Real-world assets'], ['gaming', 'Gaming'], ['solana-ecosystem', 'Solana ecosystem'], ['exchange-based-tokens', 'Exchange tokens'], ['liquid-staking-tokens', 'Liquid staking'], ['privacy-coins', 'Privacy'], ['stablecoins', 'Stablecoins']];
const COLS = [
  ['rank', '#', 'rk l', 1], ['name', 'Coin', 'l', 1], ['price', 'Price', '', -1], ['c1h', '1h', 'hide-sm', -1], ['c24', '24h', '', -1], ['c7d', '7d', 'hide-sm', -1], ['c30d', '30d', 'hide-sm', -1],
  ['vol', '24h volume', 'hide-sm', -1], ['mcap', 'Market cap', 'hide-sm', -1], ['circ', 'Circulating supply', 'hide-sm', -1], [null, 'Last 7 days', 'hide-sm', 0]
];
function viewMarkets(el) {
  document.title = 'Tidemark · Cryptocurrency prices, charts and market caps';
  const T = S.tbl;
  el.innerHTML = `
    <div class="page-h"><div><h1>Cryptocurrency prices today</h1><p id="mk-sub">Loading the latest market data…</p></div></div>
    <div class="grid ov">
      <section class="panel"><div class="panel-h"><h2>Fear &amp; Greed Index</h2><span class="src">alternative.me</span></div><div class="panel-b" id="ov-fg"></div></section>
      <section class="panel"><div class="panel-h"><h2>Trending searches</h2><span class="src">CoinGecko</span></div><div class="panel-b mini" id="ov-tr"></div></section>
      <section class="panel"><div class="panel-h"><h2>Top gainers</h2><span class="src">Top 250 · 24h</span></div><div class="panel-b mini" id="ov-gn"></div></section>
      <section class="panel"><div class="panel-h"><h2>Top losers</h2><span class="src">Top 250 · 24h</span></div><div class="panel-b mini" id="ov-ls"></div></section>
    </div>
    <div class="toolbar">
      <div class="chips" id="mk-filter">${[['all', 'All'], ['watch', 'Watchlist'], ['gainers', 'Gainers'], ['losers', 'Losers']].map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${T.filter === k}">${l}</button>`).join('')}</div>
      <select class="sel" id="mk-cat" aria-label="Category">${CATS.map(([k, l]) => `<option value="${k}" ${T.cat === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label class="tb-search">${IC.search}<input id="mk-q" type="search" placeholder="Filter by name or symbol" value="${esc(T.q)}" autocomplete="off" aria-label="Filter coins"></label>
    </div>
    <div class="tbl-wrap"><table class="mk"><thead><tr><th class="star"></th>${COLS.map(([k, l, c]) => `<th class="${c} ${k ? 'sortable' : ''}" ${k ? `data-sort="${k}"` : ''}>${l}${k ? '<span class="arr"></span>' : ''}</th>`).join('')}</tr></thead><tbody id="mk-body"></tbody></table><div id="mk-foot"></div></div>`;

  let catList = null, catLoading = false;
  const sub = () => {
    const g = S.global; if (!g) return;
    const mc = g.total_market_cap?.[S.cur], ch = g.market_cap_change_percentage_24h_usd;
    $('#mk-sub').innerHTML = `The total crypto market is worth <b>${money(mc, S.cur, { compact: true })}</b>, ${ch >= 0 ? 'up' : 'down'} <span class="${tone(ch)}">${pct(Math.abs(ch)).replace('+', '')}</span> in the last 24 hours. Bitcoin dominance is ${fixed(g.market_cap_percentage?.btc, 1)}%.`;
  };
  const drawFg = () => {
    const box = $('#ov-fg'); const f = S.fng;
    if (!f?.length) { box.innerHTML = '<div class="skel" style="height:120px"></div>'; return; }
    const v = +f[0].value; const h = i => f[i] ? `<div><span class="muted">${['', 'Yesterday', '', '', '', '', '', 'Last week'][i] || 'Last month'}</span><b style="color:${fgColor(+f[i].value)}">${esc(f[i].value)}</b><span class="faint">${esc(f[i].value_classification)}</span></div>` : '';
    box.innerHTML = `<div class="fg">${gauge(v)}<div><div class="fg-val">${v}</div><div class="fg-lbl" style="color:${fgColor(v)}">${esc(f[0].value_classification)}</div><div class="faint" style="font-size:12px;margin-top:4px">Next update in ${untilText((+f[0].time_until_update || 0) * 1000)}</div></div></div><div class="fg-hist">${h(1)}${h(7)}${h(30)}</div>`;
  };
  const miniRow = c => `<a href="#/coin/${encodeURIComponent(c.id)}"><img src="${esc(imgUrl(c.img))}" alt="" width="20" height="20" loading="lazy"><span class="ell"><b>${esc(c.name)}</b> <span class="sym">${esc(c.sym)}</span></span><span class="p tnum" data-lp="${esc(c.id)}" data-flash="off">${money(priceOf(c.id))}</span><span class="c" data-lc="${esc(c.id)}">${pctHtml(chgOf(c.id))}</span></a>`;
  const drawTrending = () => {
    const box = $('#ov-tr'); const t = S.trending;
    if (!t) { box.innerHTML = '<div class="skel" style="height:150px"></div>'; return; }
    box.innerHTML = t.slice(0, 6).map(it => {
      const known = coinById(it.id);
      if (known) return miniRow(known);
      const usd = typeof it.data?.price === 'number' ? it.data.price : parseFloat(String(it.data?.price || '').replace(/[^0-9.e-]/gi, ''));
      const c24 = it.data?.price_change_percentage_24h?.usd;
      return `<a href="#/coin/${encodeURIComponent(it.id)}"><img src="${esc(imgUrl(it.small || it.thumb))}" alt="" width="20" height="20" loading="lazy"><span class="ell"><b>${esc(it.name)}</b> <span class="sym">${esc(String(it.symbol).toUpperCase())}</span></span><span class="p tnum">${money(inCur(usd, 'usd'))}</span><span class="c">${pctHtml(c24)}</span></a>`;
    }).join('');
  };
  const drawMovers = () => {
    const ok = S.markets.filter(c => c.c24 != null && (inCur(c.vol, c.cur, 'usd') || 0) > 2e6);
    if (!ok.length) { $('#ov-gn').innerHTML = $('#ov-ls').innerHTML = '<div class="skel" style="height:150px"></div>'; return; }
    $('#ov-gn').innerHTML = ok.slice().sort((a, b) => b.c24 - a.c24).slice(0, 6).map(miniRow).join('');
    $('#ov-ls').innerHTML = ok.slice().sort((a, b) => a.c24 - b.c24).slice(0, 6).map(miniRow).join('');
  };
  const source = () => T.cat ? (catList || []) : S.markets;
  const sortVal = (c, k) => k === 'name' ? c.name.toLowerCase() : k === 'rank' ? (c.rank || 1e9) : k === 'price' ? inCur(c.price, c.cur) : k === 'mcap' || k === 'vol' ? inCur(c[k], c.cur) : c[k];
  const drawTable = () => {
    const body = $('#mk-body'), foot = $('#mk-foot');
    $$('th[data-sort]', el).forEach(th => { th.querySelector('.arr').textContent = th.dataset.sort === T.sort ? (T.dir > 0 ? '▲' : '▼') : ''; th.setAttribute('aria-sort', th.dataset.sort === T.sort ? (T.dir > 0 ? 'ascending' : 'descending') : 'none'); });
    if (T.cat && !catList) { body.innerHTML = Array.from({ length: 8 }, () => `<tr><td colspan="12"><div class="skel" style="height:22px"></div></td></tr>`).join(''); foot.innerHTML = ''; return; }
    if (!source().length) { body.innerHTML = Array.from({ length: 10 }, () => `<tr><td colspan="12"><div class="skel" style="height:22px"></div></td></tr>`).join(''); foot.innerHTML = ''; return; }
    let list = source().slice();
    const q = T.q.trim().toLowerCase();
    if (q) list = list.filter(c => c.name.toLowerCase().includes(q) || c.sym.toLowerCase().includes(q));
    if (T.filter === 'watch') list = list.filter(c => S.watch.has(c.id));
    if (T.filter === 'gainers') list = list.filter(c => c.c24 > 0);
    if (T.filter === 'losers') list = list.filter(c => c.c24 < 0);
    list.sort((a, b) => { const x = sortVal(a, T.sort), y = sortVal(b, T.sort); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * T.dir; });
    if (!list.length) {
      const msg = T.filter === 'watch' ? `<b>Your watchlist is empty</b>Tap the star next to any coin to follow it here.` : q ? `<b>No coins match “${esc(T.q)}” here</b><button class="btn sm" id="mk-deep" style="margin-top:10px">Search all coins</button>` : `<b>Nothing to show</b>`;
      body.innerHTML = `<tr><td colspan="12"><div class="empty">${msg}</div></td></tr>`; foot.innerHTML = '';
      $('#mk-deep')?.addEventListener('click', () => openCmd(T.q));
      return;
    }
    const shown = list.slice(0, T.limit);
    body.innerHTML = shown.map(c => {
      const p = priceOf(c.id), sup = c.circ != null ? `<div class="supply"><span>${compact(c.circ)} ${esc(c.sym)}</span>${c.max ? `<span class="bar" title="${fixed(c.circ / c.max * 100, 1)}% of max supply"><i style="width:${clamp(c.circ / c.max * 100, 0, 100).toFixed(1)}%"></i></span>` : ''}</div>` : '—';
      return `<tr data-id="${esc(c.id)}"><td class="star">${starBtn(c.id)}</td><td class="rk l">${c.rank || '—'}</td><td class="l">${coinCell(c)}</td>
        <td><span data-lp="${esc(c.id)}" data-v="${p ?? ''}">${money(p)}</span>${S.liveOf.has(c.id) ? '<span class="livetag" title="Live price from Binance"></span>' : ''}</td>
        <td class="hide-sm">${pctHtml(c.c1h)}</td><td data-lc="${esc(c.id)}">${pctHtml(chgOf(c.id))}</td><td class="hide-sm">${pctHtml(c.c7d)}</td><td class="hide-sm">${pctHtml(c.c30d)}</td>
        <td class="hide-sm">${money(inCur(c.vol, c.cur), S.cur, { compact: true })}</td><td class="hide-sm">${money(inCur(c.mcap, c.cur), S.cur, { compact: true })}</td><td class="hide-sm">${sup}</td><td class="hide-sm">${spark(c.spark, 112, 36)}</td></tr>`;
    }).join('');
    foot.innerHTML = list.length > T.limit ? `<div class="tbl-foot"><button class="btn" id="mk-more">Show all ${list.length}</button></div>` : `<div class="tbl-foot faint" style="font-size:12px">${list.length} coin${list.length === 1 ? '' : 's'} · Prices update live, other columns every 90 seconds</div>`;
    $('#mk-more')?.addEventListener('click', () => { T.limit = 1000; drawTable(); });
  };
  const loadCat = async () => {
    if (!T.cat) { catList = null; drawTable(); return; }
    catList = S.catLists.get(T.cat + ':' + S.cur) || null; drawTable();
    if (catLoading) return; catLoading = true;
    try { catList = await loadCategory(T.cat); } catch (e) { toast(esc(e.message)); } finally { catLoading = false; }
    if (S.view === api) drawTable();
  };

  el.addEventListener('click', e => {
    const f = e.target.closest('[data-f]');
    if (f) { T.filter = f.dataset.f; if (T.filter === 'gainers') { T.sort = 'c24'; T.dir = -1; } else if (T.filter === 'losers') { T.sort = 'c24'; T.dir = 1; } else if (T.sort === 'c24' && T.filter === 'all') { T.sort = 'rank'; T.dir = 1; } $$('[data-f]', el).forEach(b => b.setAttribute('aria-pressed', b === f)); drawTable(); return; }
    const th = e.target.closest('th[data-sort]');
    if (th) { const k = th.dataset.sort; const def = COLS.find(c => c[0] === k)[3]; if (T.sort === k) T.dir = -T.dir; else { T.sort = k; T.dir = def; } drawTable(); return; }
    const tr = e.target.closest('tr[data-id]');
    if (tr && !e.target.closest('a,button')) location.hash = '#/coin/' + encodeURIComponent(tr.dataset.id);
  });
  $('#mk-cat').addEventListener('change', e => { T.cat = e.target.value; loadCat(); });
  let qT = 0; $('#mk-q').addEventListener('input', e => { clearTimeout(qT); qT = setTimeout(() => { T.q = e.target.value; drawTable(); }, 120); });

  const all = () => { sub(); drawFg(); drawTrending(); drawMovers(); drawTable(); };
  all(); if (T.cat) loadCat();
  const api = {
    onData(k) {
      if (k === 'markets' || k === 'rates') { sub(); drawMovers(); drawTrending(); if (!T.cat) drawTable(); else if (k === 'markets') loadCat(); }
      else if (k === 'global') sub(); else if (k === 'fng') drawFg(); else if (k === 'trending') drawTrending();
      else if (k === 'bnpx') drawTable();
    }
  };
  return api;
}

/* =====================================================================
   View: Coin detail
   ===================================================================== */
const INDS = [
  ['vol', 'Volume', null], ['ma20', 'MA 20', '#e0a63a'], ['ma50', 'MA 50', '#4fa3ff'], ['ma200', 'MA 200', '#c06cf0'], ['ema21', 'EMA 21', '#26c6b0'],
  ['bb', 'Bollinger Bands (20, 2)', '#8a92a4'], ['rsi', 'RSI (14)', '#b48cff'], ['macd', 'MACD (12, 26, 9)', '#4fa3ff']
];
const sma = (v, n) => { const o = Array(v.length).fill(null); let s = 0; for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= n) s -= v[i - n]; if (i >= n - 1) o[i] = s / n; } return o; };
const ema = (v, n, src) => { const o = Array(v.length).fill(null); const k = 2 / (n + 1); let prev = null, start = -1;
  for (let i = 0; i < v.length; i++) { if (v[i] == null) continue; if (start < 0) start = i; if (i - start < n - 1) continue;
    if (prev == null) { let s = 0; for (let j = i - n + 1; j <= i; j++) s += v[j]; prev = s / n; } else prev = v[i] * k + prev * (1 - k); o[i] = prev; } return o; };
function bbands(v, n = 20, m = 2) { const mid = sma(v, n); const up = Array(v.length).fill(null), lo = Array(v.length).fill(null);
  for (let i = n - 1; i < v.length; i++) { let s = 0; for (let j = i - n + 1; j <= i; j++) s += (v[j] - mid[i]) ** 2; const sd = Math.sqrt(s / n); up[i] = mid[i] + m * sd; lo[i] = mid[i] - m * sd; } return { mid, up, lo }; }
function rsi(v, n = 14) { const o = Array(v.length).fill(null); if (v.length <= n) return o; let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = v[i] - v[i - 1]; if (d > 0) g += d; else l -= d; } g /= n; l /= n; o[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = n + 1; i < v.length; i++) { const d = v[i] - v[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; }
function macd(v) { const a = ema(v, 12), b = ema(v, 26); const m = v.map((_, i) => a[i] != null && b[i] != null ? a[i] - b[i] : null); const s = ema(m, 9); return { m, s, h: m.map((x, i) => x != null && s[i] != null ? x - s[i] : null) }; }

function viewCoin(el, id) {
  let alive = true; const timers = []; let chart = null, ro = null;
  const every = (fn, ms) => { const t = setInterval(() => { if (alive && !document.hidden) fn(); }, ms); timers.push(t); };
  const base = coinById(id);
  document.title = (base ? base.name : 'Coin') + ' · Tidemark';
  el.innerHTML = `<div class="crumbs"><a href="#/">Markets</a> / <span id="cr-name">${esc(base?.name || '…')}</span></div><div id="coin-root"><div class="skel" style="height:110px;margin-bottom:16px"></div><div class="skel" style="height:460px"></div></div>`;
  let d = null, pair = null, cs = null;

  (async () => {
    try {
      d = await cg(`/coins/${encodeURIComponent(id)}?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false`, 290000);
    } catch (e) {
      if (!alive) return;
      $('#coin-root').innerHTML = e.status === 404 ? `<div class="empty"><b>We couldn’t find that coin</b>It may have been delisted or the link is wrong. <a class="btn sm" href="#/" style="margin-top:10px">Back to markets</a></div>` : `<div class="empty"><b>This coin didn’t load</b>${esc(e.message)}<br><button class="btn sm" style="margin-top:10px" id="retry">Try again</button></div>`;
      $('#retry')?.addEventListener('click', () => route());
      return;
    }
    if (!alive) return;
    const md = d.market_data || {}; const sym = String(d.symbol || '').toUpperCase();
    const cur = S.cur;
    if (!S.byId.has(id)) S.extra.set(id, { id, sym, name: d.name, img: d.image?.large, cur, price: md.current_price?.[cur], c24: md.price_change_percentage_24h_in_currency?.[cur], mcap: md.market_cap?.[cur], rank: d.market_cap_rank, hi: md.high_24h?.[cur], lo: md.low_24h?.[cur] });
    S.coinCtx = { id, sym, usd: md.current_price?.usd };
    if (!S.bnPx) await Promise.race([bnPxPromise, sleep(5000)]);
    matchLive();
    pair = S.liveOf.get(id) || null;
    document.title = `${d.name} (${sym}) price · Tidemark`;
    $('#cr-name').textContent = d.name;
    render();
  })();

  function render() {
    const md = d.market_data || {}; const sym = String(d.symbol || '').toUpperCase(); const cur = S.cur;
    const c = { id, sym, name: d.name, img: d.image?.large };
    const p = priceOf(id);
    const links = [];
    const L = d.links || {};
    if (linkUrl(L.homepage?.[0])) links.push(['Website', L.homepage[0]]);
    if (linkUrl(L.whitepaper)) links.push(['Whitepaper', L.whitepaper]);
    const ex = (L.blockchain_site || []).map(linkUrl).filter(Boolean); if (ex[0]) links.push(['Explorer', ex[0]]);
    const gh = (L.repos_url?.github || []).map(linkUrl).filter(Boolean); if (gh[0]) links.push(['Source code', gh[0]]);
    if (linkUrl(L.subreddit_url) && !/reddit\.com\/?$/.test(L.subreddit_url)) links.push(['Reddit', L.subreddit_url]);
    if (L.twitter_screen_name && /^\w{1,30}$/.test(L.twitter_screen_name)) links.push(['X', 'https://x.com/' + L.twitter_screen_name]);
    const desc = (d.description?.en || '').replace(/<[^>]+>/g, '').split(/\r?\n\s*\r?\n/).map(s => s.trim()).filter(Boolean);
    const perf = [['1h', 'price_change_percentage_1h_in_currency'], ['24h', 'price_change_percentage_24h_in_currency'], ['7d', 'price_change_percentage_7d_in_currency'], ['14d', 'price_change_percentage_14d_in_currency'], ['30d', 'price_change_percentage_30d_in_currency'], ['60d', 'price_change_percentage_60d_in_currency'], ['200d', 'price_change_percentage_200d_in_currency'], ['1y', 'price_change_percentage_1y_in_currency']];
    const mc = md.market_cap?.[cur], vol = md.total_volume?.[cur];
    const maxS = md.max_supply_infinite ? '∞' : md.max_supply ? `${qty(md.max_supply)} ${esc(sym)}` : '—';
    const qsym = pair ? pair.replace(/USDT$/, '') : sym;
    $('#coin-root').innerHTML = `
      <div class="coin-head">
        <div>
          <div class="coin-title"><img src="${esc(imgUrl(d.image?.large))}" alt="" width="36" height="36"><h1>${esc(d.name)}</h1><span class="tag">${esc(sym)}</span>${d.market_cap_rank ? `<span class="tag">Rank #${d.market_cap_rank}</span>` : ''}${starBtn(id)}</div>
          <div class="coin-price"><span class="big tnum" data-lp="${esc(id)}" data-v="${p ?? ''}" data-flash="off">${money(p)}</span><span data-lc="${esc(id)}" data-pill="1">${pillHtml(chgOf(id))}</span>${pair ? `<span class="faint" style="font-size:12px">Live · Binance ${esc(qsym)}/USDT</span>` : `<span class="faint" style="font-size:12px">Updated ${ago(Date.parse(md.last_updated) || Date.now())}</span>`}</div>
          <div class="range" id="rng"></div>
        </div>
        <div class="coin-actions"><button class="btn" id="c-tx">${IC.wallet} Add to portfolio</button><button class="btn" id="c-alert">${IC.bell} Create alert</button></div>
      </div>
      <div class="coin-grid">
        <div style="min-width:0">
          <section class="panel">
            <div class="chart-bar" id="ch-bar"></div>
            <div class="chart-legend" id="ch-leg"></div>
            <div class="chart-box" id="ch"></div>
          </section>
          ${pair ? `<div class="book-grid">
            <section class="panel"><div class="panel-h"><h3>Order book</h3><span class="src">${esc(qsym)}/USDT · Binance</span></div><div class="book" id="book" style="padding:8px 0 12px"><div class="skel" style="height:300px;margin:0 16px"></div></div></section>
            <section class="panel"><div class="panel-h"><h3>Recent trades</h3><span class="src">${esc(qsym)}/USDT · Binance</span></div><div class="trades" id="trades" style="padding:8px 0 12px"><div class="skel" style="height:300px;margin:0 16px"></div></div></section>
          </div>` : ''}
          ${desc.length ? `<section class="panel" style="margin-top:14px"><div class="panel-h"><h3>About ${esc(d.name)}</h3></div><div class="panel-b about" id="about">${desc.slice(0, 2).map(x => `<p>${esc(x)}</p>`).join('')}${desc.length > 2 ? `<div id="about-more" hidden>${desc.slice(2).map(x => `<p>${esc(x)}</p>`).join('')}</div><button class="btn sm" id="about-btn">Read more</button>` : ''}</div></section>` : ''}
        </div>
        <div class="side-col">
          <section class="panel"><div class="panel-h"><h3>Market stats</h3></div><div class="panel-b">
            <div class="kv"><span class="k">Market cap</span><span class="v">${money(mc, cur, { compact: true })}</span></div>
            <div class="kv"><span class="k">Fully diluted valuation</span><span class="v">${money(md.fully_diluted_valuation?.[cur], cur, { compact: true })}</span></div>
            <div class="kv"><span class="k">24h trading volume</span><span class="v">${money(vol, cur, { compact: true })}</span></div>
            <div class="kv"><span class="k">Volume / market cap</span><span class="v">${mc && vol ? fixed(vol / mc, 4) : '—'}</span></div>
            <div class="kv"><span class="k">Circulating supply</span><span class="v">${md.circulating_supply != null ? qty(md.circulating_supply) + ' ' + esc(sym) : '—'}</span></div>
            <div class="kv"><span class="k">Total supply</span><span class="v">${md.total_supply != null ? qty(md.total_supply) + ' ' + esc(sym) : '—'}</span></div>
            <div class="kv"><span class="k">Max supply</span><span class="v">${maxS}</span></div>
            <div class="kv"><span class="k">All-time high</span><span class="v">${money(md.ath?.[cur], cur)}<br><small class="${tone(md.ath_change_percentage?.[cur])}">${pct(md.ath_change_percentage?.[cur])}</small> <small class="faint">${fmtDate(Date.parse(md.ath_date?.[cur]))}</small></span></div>
            <div class="kv"><span class="k">All-time low</span><span class="v">${money(md.atl?.[cur], cur)}<br><small class="${tone(md.atl_change_percentage?.[cur])}">${pct(md.atl_change_percentage?.[cur])}</small> <small class="faint">${fmtDate(Date.parse(md.atl_date?.[cur]))}</small></span></div>
            ${d.genesis_date ? `<div class="kv"><span class="k">Launched</span><span class="v">${fmtDate(Date.parse(d.genesis_date))}</span></div>` : ''}
          </div></section>
          <section class="panel"><div class="panel-h"><h3>Price performance</h3><span class="src">${cur.toUpperCase()}</span></div><div class="panel-b"><div class="perf">${perf.map(([l, k]) => `<div><small>${l}</small><b class="${tone(md[k]?.[cur])}">${pct(md[k]?.[cur], 1)}</b></div>`).join('')}</div></div></section>
          <section class="panel"><div class="panel-h"><h3>Convert</h3></div><div class="panel-b conv">
            <label><input id="cv-a" inputmode="decimal" value="1" aria-label="${esc(sym)} amount"><span>${esc(sym)}</span></label>
            <label><input id="cv-b" inputmode="decimal" aria-label="${esc(cur.toUpperCase())} amount"><span>${esc(cur.toUpperCase())}</span></label>
          </div></section>
          ${links.length ? `<section class="panel"><div class="panel-h"><h3>Links</h3></div><div class="panel-b links">${links.map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${l}${IC.ext}</a>`).join('')}</div></section>` : ''}
          ${(d.categories || []).filter(Boolean).length ? `<section class="panel"><div class="panel-h"><h3>Categories</h3></div><div class="panel-b" style="display:flex;flex-wrap:wrap;gap:6px">${d.categories.filter(Boolean).slice(0, 10).map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div></section>` : ''}
        </div>
      </div>`;
    drawRange();
    $('#c-tx').onclick = () => openTxModal({ coin: c });
    $('#c-alert').onclick = () => openAlertModal({ coin: c });
    $('#about-btn')?.addEventListener('click', e => { const m = $('#about-more'); m.hidden = !m.hidden; e.target.textContent = m.hidden ? 'Read more' : 'Show less'; });
    setupConverter();
    if (pair) setupBinanceChart(); else setupCgChart();
  }
  function drawRange() {
    const md = d.market_data || {}; const cur = S.cur; const lo = md.low_24h?.[cur], hi = md.high_24h?.[cur]; const p = priceOf(id);
    const box = $('#rng'); if (!box) return;
    if (lo == null || hi == null || p == null || hi <= lo) { box.innerHTML = ''; return; }
    const lo2 = Math.min(lo, p), hi2 = Math.max(hi, p);
    box.innerHTML = `<div class="track"><span class="knob" style="left:${clamp((p - lo2) / (hi2 - lo2) * 100, 0, 100).toFixed(1)}%"></span></div><div class="lbls"><span>24h low ${money(lo2, cur)}</span><span>24h high ${money(hi2, cur)}</span></div>`;
  }
  let cvLast = 'a';
  function setupConverter() {
    const a = $('#cv-a'), b = $('#cv-b');
    const num = s => { const v = parseFloat(String(s).replace(/,/g, '')); return isFinite(v) ? v : null; };
    const fromA = () => { const p = priceOf(id); const v = num(a.value); b.value = v != null && p != null ? +(v * p).toFixed(curDigits(S.cur) || 2) : ''; };
    const fromB = () => { const p = priceOf(id); const v = num(b.value); a.value = v != null && p ? +(v / p).toPrecision(8) : ''; };
    a.oninput = () => { cvLast = 'a'; fromA(); }; b.oninput = () => { cvLast = 'b'; fromB(); };
    fromA(); cs = { fromA, fromB };
  }

  /* ---- Binance candlestick chart ---- */
  let bars = [], series = {}, prec = 2, ivTimer = 0;
  const CH = { iv: LS.get('ch.iv', '1d'), type: LS.get('ch.type', 'candles'), log: LS.get('ch.log', false), ind: Object.assign({ vol: true, ma20: false, ma50: true, ma200: true, ema21: false, bb: false, rsi: true, macd: false }, LS.get('ch.ind', {})) };
  const IVS = [['15m', '15m'], ['1h', '1H'], ['4h', '4H'], ['1d', '1D'], ['1w', '1W']];
  function chartBar(extra) {
    $('#ch-bar').innerHTML = extra;
  }
  function setupBinanceChart() {
    if (!IVS.some(x => x[0] === CH.iv)) CH.iv = '1d';
    chartBar(`<div class="seg" id="ch-iv">${IVS.map(([k, l]) => `<button data-iv="${k}" aria-pressed="${CH.iv === k}">${l}</button>`).join('')}</div>
      <div class="seg" id="ch-type"><button data-t="candles" aria-pressed="${CH.type === 'candles'}">Candles</button><button data-t="line" aria-pressed="${CH.type === 'line'}">Line</button></div>
      <div class="ind-menu"><button class="btn sm" id="ch-ind" aria-expanded="false">Indicators</button><div class="ind-pop" id="ind-pop" hidden>${INDS.map(([k, l, col]) => `<label><input type="checkbox" data-ind="${k}" ${CH.ind[k] ? 'checked' : ''}>${l}${col ? `<span class="sw" style="background:${col}"></span>` : ''}</label>`).join('')}</div></div>
      <div class="seg"><button id="ch-log" aria-pressed="${CH.log}">Log scale</button></div>
      <span class="src">${esc(pair.replace(/USDT$/, ''))}/USDT · Binance</span>`);
    $('#ch-iv').onclick = e => { const b = e.target.closest('[data-iv]'); if (!b || b.dataset.iv === CH.iv) return; CH.iv = b.dataset.iv; LS.set('ch.iv', CH.iv); $$('[data-iv]').forEach(x => x.setAttribute('aria-pressed', x === b)); loadBars(true); };
    $('#ch-type').onclick = e => { const b = e.target.closest('[data-t]'); if (!b || b.dataset.t === CH.type) return; CH.type = b.dataset.t; LS.set('ch.type', CH.type); $$('[data-t]').forEach(x => x.setAttribute('aria-pressed', x === b)); build(true); };
    $('#ch-log').onclick = e => { CH.log = !CH.log; LS.set('ch.log', CH.log); e.currentTarget.setAttribute('aria-pressed', CH.log); chart?.priceScale('right').applyOptions({ mode: CH.log ? LWC.PriceScaleMode.Logarithmic : LWC.PriceScaleMode.Normal }); };
    const pop = $('#ind-pop'), ib = $('#ch-ind');
    ib.onclick = e => { e.stopPropagation(); pop.hidden = !pop.hidden; ib.setAttribute('aria-expanded', !pop.hidden); };
    pop.onchange = e => { const k = e.target.dataset.ind; if (!k) return; CH.ind[k] = e.target.checked; LS.set('ch.ind', CH.ind); build(true); };
    const closePop = e => { if (!e.target.closest('.ind-menu')) { pop.hidden = true; ib.setAttribute('aria-expanded', 'false'); } };
    document.addEventListener('click', closePop); timers.push({ off: () => document.removeEventListener('click', closePop) });
    loadBars(false);
    startBook();
  }
  async function loadBars(keepView) {
    const box = $('#ch'); if (!box) return;
    if (!chart) box.innerHTML = '<div class="skel" style="height:100%"></div>';
    try {
      const k = await bn(`/klines?symbol=${pair}&interval=${CH.iv}&limit=1000`);
      if (!alive) return;
      bars = k.map(x => ({ time: Math.floor(x[0] / 1000), open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] }));
      prec = clamp(Math.max(...k.slice(-60).map(x => Math.max(decimalsOf(x[1]), decimalsOf(x[4])))), 0, 10);
      build(false);
      clearInterval(ivTimer); ivTimer = setInterval(() => { if (alive && !document.hidden) pollBars(); }, 5000); timers.push(ivTimer);
    } catch (e) { if (alive) box.innerHTML = `<div class="empty"><b>The chart didn’t load</b>${esc(e.message)}</div>`; }
  }
  const intraday = () => ['15m', '1h', '4h'].includes(CH.iv);
  function build(keepRange) {
    const box = $('#ch'); if (!box || !bars.length) return;
    let range = null; if (chart && keepRange) { try { range = chart.timeScale().getVisibleLogicalRange(); } catch {} }
    if (chart) { chart.remove(); chart = null; }
    box.innerHTML = '';
    const col = { text: cssVar('--muted'), line: cssVar('--line'), panel: cssVar('--panel'), up: cssVar('--up'), down: cssVar('--down'), accent: cssVar('--accent') };
    const utc = !intraday();
    const tf = new Intl.DateTimeFormat(undefined, utc ? { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' } : { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
    const tick = (t, type) => { const dt = new Date(t * 1000); const o = utc ? { timeZone: 'UTC' } : {};
      if (type === 0) return String(utc ? dt.getUTCFullYear() : dt.getFullYear());
      if (type === 1) return dt.toLocaleString(undefined, { month: 'short', ...o });
      if (type === 2) return dt.toLocaleString(undefined, { day: 'numeric', ...o });
      return dt.toLocaleString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false, ...o }); };
    chart = LWC.createChart(box, {
      autoSize: true,
      layout: { background: { type: LWC.ColorType.Solid, color: col.panel }, textColor: col.text, fontFamily: 'Geist, system-ui, sans-serif', fontSize: 11, panes: { separatorColor: col.line, separatorHoverColor: col.line, enableResize: true } },
      grid: { vertLines: { color: col.line }, horzLines: { color: col.line } },
      rightPriceScale: { borderColor: col.line, mode: CH.log ? LWC.PriceScaleMode.Logarithmic : LWC.PriceScaleMode.Normal },
      timeScale: { borderColor: col.line, timeVisible: intraday(), secondsVisible: false, rightOffset: 6, tickMarkFormatter: tick },
      crosshair: { mode: LWC.CrosshairMode.Normal },
      localization: { timeFormatter: t => tf.format(new Date(t * 1000)), priceFormatter: v => fixed(v, prec) }
    });
    series = {};
    const pf = { type: 'price', precision: prec, minMove: 1 / 10 ** prec };
    if (CH.type === 'candles') series.main = chart.addSeries(LWC.CandlestickSeries, { upColor: col.up, downColor: col.down, wickUpColor: col.up, wickDownColor: col.down, borderVisible: false, priceFormat: pf });
    else series.main = chart.addSeries(LWC.AreaSeries, { lineColor: col.accent, topColor: hexA(col.accent, .28), bottomColor: hexA(col.accent, 0), lineWidth: 2, priceFormat: pf });
    if (CH.ind.vol) {
      series.vol = chart.addSeries(LWC.HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
      chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    }
    const line = (color, extra = {}) => chart.addSeries(LWC.LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: pf, ...extra });
    if (CH.ind.ma20) series.ma20 = line('#e0a63a');
    if (CH.ind.ma50) series.ma50 = line('#4fa3ff');
    if (CH.ind.ma200) series.ma200 = line('#c06cf0');
    if (CH.ind.ema21) series.ema21 = line('#26c6b0');
    if (CH.ind.bb) { series.bbU = line('#8a92a4'); series.bbM = line('#8a92a4', { lineStyle: LWC.LineStyle.Dashed }); series.bbL = line('#8a92a4'); }
    let pane = 1;
    if (CH.ind.rsi) {
      series.rsi = chart.addSeries(LWC.LineSeries, { color: '#b48cff', lineWidth: 1, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: 'price', precision: 1, minMove: 0.1 } }, pane);
      for (const lv of [70, 30]) series.rsi.createPriceLine({ price: lv, color: col.text, lineWidth: 1, lineStyle: LWC.LineStyle.Dashed, axisLabelVisible: false });
      series.rsiPane = pane++;
    }
    if (CH.ind.macd) {
      const mpf = { type: 'price', precision: Math.min(10, prec + 2), minMove: 1 / 10 ** Math.min(10, prec + 2) };
      series.macdH = chart.addSeries(LWC.HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat: mpf }, pane);
      series.macdM = chart.addSeries(LWC.LineSeries, { color: '#4fa3ff', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: mpf }, pane);
      series.macdS = chart.addSeries(LWC.LineSeries, { color: '#ef8a3c', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: mpf }, pane);
      series.macdPane = pane++;
    }
    const panes = chart.panes(); if (panes.length > 1) { panes[0].setStretchFactor(3); for (let i = 1; i < panes.length; i++) panes[i].setStretchFactor(1); }
    setAll();
    if (range) chart.timeScale().setVisibleLogicalRange(range);
    else chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, bars.length - (intraday() ? 160 : 180)), to: bars.length + 5 });
    chart.subscribeCrosshairMove(prm => legend(prm.time != null ? bars.findIndex(b => b.time === prm.time) : -1));
    legend(-1);
  }
  function hexA(hex, a) { const m = hex.replace('#', ''); if (m.length !== 6) return hex; const n = parseInt(m, 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }
  function calc() {
    const c = bars.map(b => b.close); const o = {};
    if (CH.ind.ma20) o.ma20 = sma(c, 20); if (CH.ind.ma50) o.ma50 = sma(c, 50); if (CH.ind.ma200) o.ma200 = sma(c, 200); if (CH.ind.ema21) o.ema21 = ema(c, 21);
    if (CH.ind.bb) { const b = bbands(c); o.bbU = b.up; o.bbM = b.mid; o.bbL = b.lo; }
    if (CH.ind.rsi) o.rsi = rsi(c);
    if (CH.ind.macd) { const m = macd(c); o.macdM = m.m; o.macdS = m.s; o.macdH = m.h; }
    return o;
  }
  const volPt = b => ({ time: b.time, value: b.volume, color: b.close >= b.open ? hexA(cssVar('--up'), .45) : hexA(cssVar('--down'), .45) });
  const mainPt = b => CH.type === 'candles' ? { time: b.time, open: b.open, high: b.high, low: b.low, close: b.close } : { time: b.time, value: b.close };
  function indPt(k, arr, i) { const v = arr[i]; if (v == null) return { time: bars[i].time }; if (k === 'macdH') return { time: bars[i].time, value: v, color: v >= 0 ? hexA(cssVar('--up'), .6) : hexA(cssVar('--down'), .6) }; return { time: bars[i].time, value: v }; }
  function setAll() {
    series.main.setData(bars.map(mainPt));
    series.vol?.setData(bars.map(volPt));
    const o = calc(); for (const k in o) series[k]?.setData(o[k].map((_, i) => indPt(k, o[k], i)));
  }
  function updateLast(n = 1) {
    if (!series.main || !bars.length) return;
    const from = Math.max(0, bars.length - n);
    for (let i = from; i < bars.length; i++) { series.main.update(mainPt(bars[i])); series.vol?.update(volPt(bars[i])); }
    const o = calc(); for (const k in o) for (let i = from; i < bars.length; i++) series[k]?.update(indPt(k, o[k], i));
    legend(-1);
  }
  async function pollBars() {
    try {
      const k = await bn(`/klines?symbol=${pair}&interval=${CH.iv}&limit=2`);
      if (!alive || !bars.length) return;
      let changed = 0;
      for (const x of k) {
        const b = { time: Math.floor(x[0] / 1000), open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] };
        const last = bars[bars.length - 1];
        if (b.time === last.time) { bars[bars.length - 1] = b; changed = Math.max(changed, 1); }
        else if (b.time > last.time) { bars.push(b); changed = 2; }
        else if (bars.length > 1 && b.time === bars[bars.length - 2].time) { bars[bars.length - 2] = b; changed = 2; }
      }
      if (changed) updateLast(changed === 2 ? 2 : 1);
    } catch {}
  }
  function legend(i) {
    const box = $('#ch-leg'); if (!box || !bars.length) return;
    const idx = i >= 0 ? i : bars.length - 1; const b = bars[idx]; const prev = bars[idx - 1];
    const ch = prev ? (b.close / prev.close - 1) * 100 : null;
    box.innerHTML = `<span>O <b>${fixed(b.open, prec)}</b></span><span>H <b>${fixed(b.high, prec)}</b></span><span>L <b>${fixed(b.low, prec)}</b></span><span>C <b class="${tone(b.close - b.open)}">${fixed(b.close, prec)}</b></span>${ch != null ? `<span class="${tone(ch)}">${pct(ch)}</span>` : ''}<span>Vol <b>${compact(b.volume)}</b></span>`;
  }

  /* ---- order book + trades ---- */
  function startBook() {
    let bookPrec = prec;
    const drawBook = async () => {
      try {
        const dd = await bn(`/depth?symbol=${pair}&limit=20`); if (!alive) return; const box = $('#book'); if (!box) return;
        const N = 11;
        const asks = dd.asks.slice(0, N).map(([p, q]) => [+p, +q]), bids = dd.bids.slice(0, N).map(([p, q]) => [+p, +q]);
        bookPrec = Math.max(...dd.asks.slice(0, N).concat(dd.bids.slice(0, N)).map(x => decimalsOf(x[0])), 0);
        let ca = 0; const askC = asks.map(([p, q]) => [p, q, ca += q]); let cb = 0; const bidC = bids.map(([p, q]) => [p, q, cb += q]);
        const mx = Math.max(ca, cb) || 1;
        const row = (cls, [p, q, c]) => `<div class="row ${cls}"><i style="width:${(c / mx * 100).toFixed(1)}%"></i><span class="${cls === 'ask' ? 'down' : 'up'}">${fixed(p, bookPrec)}</span><span>${qty(q, 5)}</span><span>${qty(c, 4)}</span></div>`;
        const bestA = asks[0]?.[0], bestB = bids[0]?.[0]; const mid = (bestA + bestB) / 2; const spread = bestA - bestB;
        const base = pair.replace(/USDT$/, '');
        box.innerHTML = `<div class="row hd"><span>Price (USDT)</span><span>Amount (${esc(base)})</span><span>Total</span></div>
          ${askC.slice().reverse().map(r => row('ask', r)).join('')}
          <div class="mid"><b>${fixed(mid, bookPrec + 1 > 10 ? 10 : bookPrec)}</b><span class="faint">Spread ${fixed(spread, bookPrec)} (${fixed(spread / mid * 100, 3)}%)</span></div>
          ${bidC.map(r => row('bid', r)).join('')}`;
      } catch {}
    };
    const drawTrades = async () => {
      try {
        const t = await bn(`/trades?symbol=${pair}&limit=26`); if (!alive) return; const box = $('#trades'); if (!box) return;
        const base = pair.replace(/USDT$/, '');
        const tp = Math.max(...t.map(x => decimalsOf(x.price)), 0);
        box.innerHTML = `<div class="row hd"><span style="text-align:left">Price (USDT)</span><span>Amount (${esc(base)})</span><span>Time</span></div>` +
          t.slice().reverse().map(x => `<div class="row"><span style="text-align:left" class="${x.isBuyerMaker ? 'down' : 'up'}">${fixed(+x.price, tp)}</span><span>${qty(+x.qty, 5)}</span><span>${tFmt.format(new Date(x.time))}</span></div>`).join('');
      } catch {}
    };
    drawBook(); drawTrades(); every(drawBook, 3000); every(drawTrades, 3000);
  }

  /* ---- CoinGecko line chart for coins not listed on Binance ---- */
  function setupCgChart() {
    const R = [['1', '24H'], ['7', '7D'], ['30', '1M'], ['90', '3M'], ['365', '1Y']];
    let days = LS.get('ch.days', '30'); if (!R.some(r => r[0] === days)) days = '30';
    chartBar(`<div class="seg" id="ch-r">${R.map(([k, l]) => `<button data-d="${k}" aria-pressed="${days === k}">${l}</button>`).join('')}</div><span class="src">${esc(S.cur.toUpperCase())} · CoinGecko</span>`);
    $('#ch-r').onclick = e => { const b = e.target.closest('[data-d]'); if (!b) return; days = b.dataset.d; LS.set('ch.days', days); $$('[data-d]').forEach(x => x.setAttribute('aria-pressed', x === b)); load(); };
    let pts = [];
    async function load() {
      const box = $('#ch'); box.innerHTML = '<div class="skel" style="height:100%"></div>';
      try {
        const r = await cg(`/coins/${encodeURIComponent(id)}/market_chart?vs_currency=${S.cur}&days=${days}`, 240000); if (!alive) return;
        const seen = new Set(); pts = [];
        for (const [t, v] of r.prices || []) { const s = Math.floor(t / 1000); if (seen.has(s) || v == null) continue; seen.add(s); pts.push({ time: s, value: v }); }
        pts.sort((a, b) => a.time - b.time);
        draw();
      } catch (e) { if (alive) box.innerHTML = `<div class="empty"><b>The chart didn’t load</b>${esc(e.message)}</div>`; }
    }
    function draw() {
      const box = $('#ch'); if (!box || !pts.length) return;
      if (chart) { chart.remove(); chart = null; } box.innerHTML = '';
      const col = { text: cssVar('--muted'), line: cssVar('--line'), panel: cssVar('--panel'), accent: cssVar('--accent') };
      const up = pts[pts.length - 1].value >= pts[0].value; const lc = up ? cssVar('--up') : cssVar('--down');
      chart = LWC.createChart(box, { autoSize: true, layout: { background: { type: LWC.ColorType.Solid, color: col.panel }, textColor: col.text, fontFamily: 'Geist, system-ui, sans-serif', fontSize: 11 }, grid: { vertLines: { color: col.line }, horzLines: { color: col.line } }, rightPriceScale: { borderColor: col.line }, timeScale: { borderColor: col.line, timeVisible: +days <= 30 }, localization: { priceFormatter: v => money(v, S.cur), timeFormatter: t => dtFmt.format(new Date(t * 1000)) } });
      const s = chart.addSeries(LWC.AreaSeries, { lineColor: lc, topColor: hexA(lc, .25), bottomColor: hexA(lc, 0), lineWidth: 2 });
      s.setData(pts); chart.timeScale().fitContent();
      const ch = (pts[pts.length - 1].value / pts[0].value - 1) * 100;
      $('#ch-leg').innerHTML = `<span>${R.find(r => r[0] === days)[1]} change <b class="${tone(ch)}">${pct(ch)}</b></span><span>High <b>${money(Math.max(...pts.map(p => p.value)))}</b></span><span>Low <b>${money(Math.min(...pts.map(p => p.value)))}</b></span>`;
    }
    series.redraw = draw;
    load();
  }

  return {
    destroy() { alive = false; for (const t of timers) { if (typeof t === 'object' && t.off) t.off(); else clearInterval(t); } clearInterval(ivTimer); if (chart) { chart.remove(); chart = null; } S.coinCtx = null; },
    onLive(ids) {
      if (!d || !ids.includes(id)) return;
      drawRange(); if (cs) cvLast === 'a' ? cs.fromA() : null;
      if (pair && bars.length && series.main) {
        const l = S.live.get(pair); const b = bars[bars.length - 1];
        if (l && l.p) { b.close = l.p; if (l.p > b.high) b.high = l.p; if (l.p < b.low) b.low = l.p; updateLast(1); }
      }
    },
    onTheme() { if (pair) build(true); else series.redraw?.(); },
    onData(k) { if (k === 'bnpx' && d && !pair) { matchLive(); if (S.liveOf.get(id)) { pair = S.liveOf.get(id); render(); } } }
  };
}

/* =====================================================================
   View: Heatmap
   ===================================================================== */
const STABLE = new Set(['tether', 'usd-coin', 'dai', 'ethena-usde', 'first-digital-usd', 'usds', 'paypal-usd', 'true-usd', 'frax', 'usdd', 'ripple-usd', 'falcon-usd', 'usual-usd', 'global-dollar', 'gho', 'euro-coin', 'stasis-eurs', 'usd1-wlfi', 'agora-dollar', 'susds', 'resolv-usr', 'binance-peg-busd', 'blackrock-usd-institutional-digital-liquidity-fund', 'ondo-us-dollar-yield', 'usdb', 'liquity-usd', 'crvusd', 'tether-gold', 'pax-gold']);
const isStable = c => STABLE.has(c.id) || (/USD|EUR/.test(c.sym) && Math.abs(c.c7d ?? 99) < 1.5 && Math.abs(c.c24 ?? 99) < 1);
const HEAT = { '1h': [0.5, 1, 2], '24h': [1, 2.5, 5], '7d': [2, 5, 10] };
const HEAT_COL = { neg: ['#5a2a30', '#8b2b33', '#c0303b'], pos: ['#24543a', '#25804b', '#26ad5c'], flat: '#3a3f4b' };
function heatColor(v, scale) {
  if (v == null || !isFinite(v)) return HEAT_COL.flat;
  const a = Math.abs(v); const i = a >= scale[2] ? 2 : a >= scale[1] ? 1 : a >= scale[0] ? 0 : -1;
  if (i < 0) return v > 0 ? '#2e4a3c' : v < 0 ? '#4a3036' : HEAT_COL.flat;
  return (v > 0 ? HEAT_COL.pos : HEAT_COL.neg)[i];
}
function squarify(items, x, y, w, h) {
  const out = []; const total = items.reduce((s, it) => s + it.v, 0); if (!total) return out;
  const area = w * h; const list = items.map(it => ({ ...it, a: it.v / total * area }));
  const worst = (row, side) => { let s = 0, mx = 0, mn = Infinity; for (const r of row) { s += r.a; if (r.a > mx) mx = r.a; if (r.a < mn) mn = r.a; } return Math.max(side * side * mx / (s * s), (s * s) / (side * side * mn)); };
  let i = 0;
  while (i < list.length) {
    const side = Math.min(w, h); const row = [list[i++]];
    while (i < list.length && worst([...row, list[i]], side) <= worst(row, side)) row.push(list[i++]);
    const s = row.reduce((t, r) => t + r.a, 0);
    if (w >= h) { const cw = s / h; let cy = y; for (const r of row) { const rh = r.a / cw; out.push({ ...r, x, y: cy, w: cw, h: rh }); cy += rh; } x += cw; w -= cw; }
    else { const rh = s / w; let cx = x; for (const r of row) { const rw = r.a / rh; out.push({ ...r, x: cx, y, w: rw, h: rh }); cx += rw; } y += rh; h -= rh; }
  }
  return out;
}
function viewHeatmap(el) {
  document.title = 'Crypto heatmap · Tidemark';
  const H = Object.assign({ period: '24h', n: 100, stables: false }, LS.get('heat', {}));
  el.innerHTML = `<div class="page-h"><div><h1>Crypto heatmap</h1><p>Each tile is sized by market cap and coloured by price change. Click a tile to open the coin.</p></div></div>
    <div class="toolbar">
      <div class="seg" id="hm-p">${['1h', '24h', '7d'].map(k => `<button data-p="${k}" aria-pressed="${H.period === k}">${k}</button>`).join('')}</div>
      <div class="seg" id="hm-n">${[50, 100, 200].map(k => `<button data-n="${k}" aria-pressed="${H.n === k}">Top ${k}</button>`).join('')}</div>
      <label class="chip" style="display:inline-flex;align-items:center;gap:7px;cursor:pointer"><input type="checkbox" id="hm-s" ${H.stables ? 'checked' : ''} style="accent-color:var(--accent)">Include stablecoins</label>
      <div class="legend" id="hm-leg" style="margin-left:auto"></div>
    </div>
    <div class="heat" id="heat"></div>`;
  const box = $('#heat'); let tip = null, tiles = [];
  const save = () => LS.set('heat', H);
  const key = { '1h': 'c1h', '24h': 'c24', '7d': 'c7d' };
  const val = c => H.period === '24h' ? chgOf(c.id) : c[key[H.period]];
  function legend() {
    const s = HEAT[H.period];
    $('#hm-leg').innerHTML = `<span>−${s[2]}%</span>${[...HEAT_COL.neg].reverse().map(c => `<i style="background:${c}"></i>`).join('')}<i style="background:${HEAT_COL.flat}"></i>${HEAT_COL.pos.map(c => `<i style="background:${c}"></i>`).join('')}<span>+${s[2]}%</span>`;
  }
  function draw() {
    legend();
    if (!S.markets.length) { box.innerHTML = '<div class="skel" style="height:100%"></div>'; return; }
    const W = box.clientWidth, Hh = box.clientHeight;
    const list = S.markets.filter(c => (H.stables || !isStable(c)) && c.mcap > 0).slice(0, H.n);
    tiles = squarify(list.map(c => ({ c, v: c.mcap })), 0, 0, W, Hh);
    const sc = HEAT[H.period];
    box.innerHTML = tiles.map((t, i) => {
      const v = val(t.c); const m = Math.min(t.w, t.h); const fs = clamp(m / 4.2, 9, 34);
      const show = t.w > 34 && t.h > 22; const big = t.w > 90 && t.h > 64;
      return `<a class="tile" href="#/coin/${encodeURIComponent(t.c.id)}" data-i="${i}" style="left:${t.x.toFixed(1)}px;top:${t.y.toFixed(1)}px;width:${t.w.toFixed(1)}px;height:${t.h.toFixed(1)}px;background:${heatColor(v, sc)};font-size:${fs.toFixed(1)}px" aria-label="${esc(t.c.name)} ${pct(v)}">${show ? `<span class="ts">${esc(t.c.sym)}</span>${big ? `<span class="tp" data-tp>${money(priceOf(t.c.id))}</span>` : ''}${t.h > 36 ? `<span class="tc" data-tc>${pct(v)}</span>` : ''}` : ''}</a>`;
    }).join('');
  }
  function showTip(e) {
    const a = e.target.closest('.tile'); if (!a) { hideTip(); return; }
    const t = tiles[+a.dataset.i]; if (!t) return; const c = t.c;
    if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; document.body.appendChild(tip); }
    tip.innerHTML = `<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><img src="${esc(imgUrl(c.img))}" alt="" width="20" height="20" style="border-radius:50%"><b>${esc(c.name)}</b><span class="muted">${esc(c.sym)}</span></div>
      <div class="kv"><span class="k">Price</span><span class="v">${money(priceOf(c.id))}</span></div>
      <div class="kv"><span class="k">1h</span><span class="v">${pctHtml(c.c1h)}</span></div><div class="kv"><span class="k">24h</span><span class="v">${pctHtml(chgOf(c.id))}</span></div><div class="kv"><span class="k">7d</span><span class="v">${pctHtml(c.c7d)}</span></div>
      <div class="kv"><span class="k">Market cap</span><span class="v">${money(inCur(c.mcap, c.cur), S.cur, { compact: true })}</span></div><div class="kv"><span class="k">24h volume</span><span class="v">${money(inCur(c.vol, c.cur), S.cur, { compact: true })}</span></div>`;
    const x = e.clientX + 16, y = e.clientY + 16; const r = tip.getBoundingClientRect();
    tip.style.left = Math.min(x, innerWidth - r.width - 12) + 'px'; tip.style.top = Math.min(y, innerHeight - r.height - 12) + 'px';
  }
  function hideTip() { tip?.remove(); tip = null; }
  box.addEventListener('mousemove', showTip); box.addEventListener('mouseleave', hideTip);
  el.addEventListener('click', e => {
    const p = e.target.closest('[data-p]'); if (p) { H.period = p.dataset.p; save(); $$('[data-p]', el).forEach(b => b.setAttribute('aria-pressed', b === p)); draw(); }
    const n = e.target.closest('[data-n]'); if (n) { H.n = +n.dataset.n; save(); $$('[data-n]', el).forEach(b => b.setAttribute('aria-pressed', b === n)); draw(); }
  });
  $('#hm-s').onchange = e => { H.stables = e.target.checked; save(); draw(); };
  const ro = new ResizeObserver(() => draw()); ro.observe(box);
  draw();
  return {
    destroy() { ro.disconnect(); hideTip(); },
    onData(k) { if (k === 'markets' || k === 'rates') draw(); },
    onLive(ids) {
      const sc = HEAT[H.period]; const set = new Set(ids);
      for (const a of $$('.tile', box)) { const t = tiles[+a.dataset.i]; if (!t || !set.has(t.c.id)) continue;
        const v = val(t.c); if (H.period === '24h') { a.style.background = heatColor(v, sc); const tc = a.querySelector('[data-tc]'); if (tc) tc.textContent = pct(v); }
        const tp = a.querySelector('[data-tp]'); if (tp) tp.textContent = money(priceOf(t.c.id)); }
    }
  };
}

/* =====================================================================
   Portfolio
   ===================================================================== */
function computeHoldings(txs) {
  const sorted = txs.slice().sort((a, b) => a.date - b.date || (a.created || 0) - (b.created || 0));
  const H = new Map();
  for (const t of sorted) {
    let h = H.get(t.coin.id); if (!h) H.set(t.coin.id, h = { coin: t.coin, qty: 0, cost: 0, realized: 0, bought: 0, buyCost: 0 });
    if (t.type === 'buy') { h.qty += t.qty; h.cost += t.qty * t.price + (t.fee || 0); h.bought += t.qty; h.buyCost += t.qty * t.price + (t.fee || 0); }
    else { const avg = h.qty > 0 ? h.cost / h.qty : 0; const q = Math.min(t.qty, h.qty); h.realized += q * t.price - (t.fee || 0) - avg * q; h.cost -= avg * q; h.qty -= q; if (h.qty < 1e-12) { h.qty = 0; h.cost = 0; } }
  }
  return [...H.values()];
}
function sellCheck(txs) {
  const sorted = txs.slice().sort((a, b) => a.date - b.date || (a.created || 0) - (b.created || 0)); const q = new Map();
  for (const t of sorted) { const v = (q.get(t.coin.id) || 0) + (t.type === 'buy' ? t.qty : -t.qty); if (v < -1e-9) return { t, held: v + t.qty }; q.set(t.coin.id, v); }
  return null;
}
const PAL = ['#7090ff', '#26c6b0', '#e0a63a', '#c06cf0', '#ef6f6c', '#4fb6f0', '#9ccc65', '#f48fb1', '#8d99ae', '#ffb74d'];
function donut(parts) {
  const total = parts.reduce((s, p) => s + p.v, 0); if (!total) return '';
  const R = 70, r = 46, cx = 90, cy = 90; let a = -Math.PI / 2; const segs = [];
  for (const p of parts) {
    const frac = p.v / total; if (frac <= 0) continue;
    if (frac >= 0.9999) { segs.push(`<circle cx="${cx}" cy="${cy}" r="${(R + r) / 2}" style="fill:none;stroke:${p.col};stroke-width:${R - r}"/>`); break; }
    const a2 = a + frac * Math.PI * 2; const L = frac > 0.5 ? 1 : 0;
    const P = (rad, ang) => `${(cx + rad * Math.cos(ang)).toFixed(2)} ${(cy + rad * Math.sin(ang)).toFixed(2)}`;
    segs.push(`<path d="M${P(R, a)} A${R} ${R} 0 ${L} 1 ${P(R, a2)} L${P(r, a2)} A${r} ${r} 0 ${L} 0 ${P(r, a)}Z" style="fill:${p.col};stroke:var(--panel);stroke-width:1.5"/>`);
    a = a2;
  }
  return `<svg viewBox="0 0 180 180" aria-hidden="true">${segs.join('')}</svg>`;
}
function viewPortfolio(el) {
  document.title = 'Portfolio · Tidemark';
  let confirmDel = null;
  function draw() {
    const pf = S.pf; const cur = pf.cur || S.cur;
    if (!pf.tx.length) {
      el.innerHTML = `<div class="page-h"><div><h1>Portfolio</h1><p>Track what you own, what you paid and how it’s doing, with live prices.</p></div></div>
        <section class="panel"><div class="empty" style="padding:56px 16px">${IC.wallet.replace('class="i"', 'class="i" style="width:32px;height:32px;margin-bottom:10px;color:var(--accent)"')}<b>Add your first transaction</b><p style="margin:4px auto 16px;max-width:46ch">Record a buy or sell and Tidemark works out your holdings, average buy price and profit. Everything stays in this browser.</p>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn primary" id="pf-add">${IC.plus} Add transaction</button><button class="btn" id="pf-imp">Import backup</button></div></div></section>`;
      $('#pf-add').onclick = () => openTxModal({});
      $('#pf-imp').onclick = importPf;
      return;
    }
    const H = computeHoldings(pf.tx);
    const rows = H.map(h => { const p = priceOf(h.coin.id, cur); const val = p != null ? h.qty * p : null; const c24 = chgOf(h.coin.id, cur);
      return { ...h, p, val, c24, pnl: val != null ? val - h.cost : null, pnlPct: val != null && h.cost > 0 ? (val / h.cost - 1) * 100 : null, avg: h.qty > 0 ? h.cost / h.qty : null }; });
    const open = rows.filter(r => r.qty > 0).sort((a, b) => (b.val || 0) - (a.val || 0));
    const total = open.reduce((s, r) => s + (r.val || 0), 0);
    const cost = open.reduce((s, r) => s + r.cost, 0);
    const realized = rows.reduce((s, r) => s + r.realized, 0);
    const d24 = open.reduce((s, r) => r.val != null && r.c24 != null ? s + (r.val - r.val / (1 + r.c24 / 100)) : s, 0);
    const prev24 = total - d24; const d24p = prev24 > 0 ? d24 / prev24 * 100 : null;
    const missing = open.some(r => r.val == null);
    const parts = open.filter(r => r.val > 0).map((r, i) => ({ v: r.val, col: PAL[i % PAL.length], r }));
    const top = parts.slice(0, 7); const restV = parts.slice(7).reduce((s, p) => s + p.v, 0); if (restV > 0) top.push({ v: restV, col: '#5b6377', r: { coin: { name: 'Other', sym: '' } } });
    el.innerHTML = `<div class="page-h"><div><h1>Portfolio</h1><p>Values in ${cur.toUpperCase()} (${esc(CUR_NAME[cur] || cur)}). Saved in this browser only. Export a backup to move it.</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="pf-priv" title="Hide amounts">${S.privacy ? IC.eyeOff : IC.eye}${S.privacy ? 'Show amounts' : 'Hide amounts'}</button><button class="btn" id="pf-exp">Export</button><button class="btn" id="pf-imp">Import</button><button class="btn primary" id="pf-add">${IC.plus} Add transaction</button></div></div>
      <div class="${S.privacy ? 'privacy' : ''}">
      <div class="grid pf-sum">
        <div class="panel stat"><small>Current balance</small><b class="pv tnum">${money(total, cur)}</b><div class="sub ${tone(d24)}"><span class="pv">${money(d24, cur, { sign: true })}</span> (${pct(d24p)}) today</div></div>
        <div class="panel stat"><small>Unrealised profit / loss</small><b class="pv tnum ${tone(total - cost)}">${money(total - cost, cur, { sign: true })}</b><div class="sub ${tone(total - cost)}">${cost > 0 ? pct((total / cost - 1) * 100) : '—'} on cost</div></div>
        <div class="panel stat"><small>Realised profit / loss</small><b class="pv tnum ${tone(realized)}">${money(realized, cur, { sign: true })}</b><div class="sub muted">From sells</div></div>
        <div class="panel stat"><small>Cost basis</small><b class="pv tnum">${money(cost, cur)}</b><div class="sub muted">${open.length} asset${open.length === 1 ? '' : 's'} held</div></div>
      </div>
      ${missing ? `<div class="notice">Some prices haven’t loaded yet, so totals may be incomplete. They’ll fill in automatically.</div>` : ''}
      <div class="pf-grid">
        <div style="display:flex;flex-direction:column;gap:14px;min-width:0">
          <section class="panel"><div class="panel-h"><h3>Holdings</h3></div><div style="overflow-x:auto;padding:4px 0 6px"><table class="plain"><thead><tr><th class="l">Asset</th><th>Price</th><th>24h</th><th>Holdings</th><th>Avg. buy price</th><th>Profit / loss</th></tr></thead><tbody>
            ${open.length ? open.map(r => `<tr><td class="l">${coinCell({ id: r.coin.id, sym: r.coin.sym, name: r.coin.name, img: r.coin.img })}</td><td><span data-lp="${esc(r.coin.id)}" data-cur="${cur}" data-flash="off">${money(r.p, cur)}</span></td><td data-lc="${esc(r.coin.id)}" data-cur="${cur}">${pctHtml(r.c24)}</td><td><span class="pv">${money(r.val, cur)}</span><small class="pv">${qty(r.qty)} ${esc(r.coin.sym)}</small></td><td class="pv">${money(r.avg, cur)}</td><td><span class="pv ${tone(r.pnl)}">${money(r.pnl, cur, { sign: true })}</span><small class="${tone(r.pnlPct)}">${pct(r.pnlPct)}</small></td></tr>`).join('') : `<tr><td colspan="6"><div class="empty">You’ve sold everything. Your history is below.</div></td></tr>`}
          </tbody></table></div></section>
          <section class="panel"><div class="panel-h"><h3>Transactions</h3><span class="src">${pf.tx.length}</span></div><div style="overflow-x:auto;padding:4px 0 6px"><table class="plain"><thead><tr><th class="l">Date</th><th class="l">Type</th><th class="l">Asset</th><th>Quantity</th><th>Price</th><th>Fee</th><th>Total</th><th></th></tr></thead><tbody>
            ${pf.tx.slice().sort((a, b) => b.date - a.date).map(t => `<tr><td class="l">${dtFmt.format(new Date(t.date))}${t.note ? `<small>${esc(t.note)}</small>` : ''}</td><td class="l"><span class="pill ${t.type === 'buy' ? 'up' : 'down'}">${t.type === 'buy' ? 'Buy' : 'Sell'}</span></td><td class="l">${esc(t.coin.name)} <span class="muted">${esc(t.coin.sym)}</span></td><td class="pv">${qty(t.qty)}</td><td class="pv">${money(t.price, cur)}</td><td class="pv">${t.fee ? money(t.fee, cur) : '—'}</td><td class="pv">${money(t.type === 'buy' ? t.qty * t.price + (t.fee || 0) : t.qty * t.price - (t.fee || 0), cur)}</td><td><button class="btn sm ${confirmDel === t.id ? 'danger' : ''}" data-del="${esc(t.id)}" aria-label="Delete transaction">${confirmDel === t.id ? 'Confirm delete' : IC.trash}</button></td></tr>`).join('')}
          </tbody></table></div></section>
        </div>
        <section class="panel"><div class="panel-h"><h3>Allocation</h3></div><div class="panel-b donut">${parts.length ? donut(top) + `<div class="dleg">${top.map(p => `<div><i style="background:${p.col}"></i><span class="ell">${esc(p.r.coin.name)} <span class="muted">${esc(p.r.coin.sym)}</span></span><b>${fixed(p.v / total * 100, 1)}%</b></div>`).join('')}</div>` : '<div class="empty">No holdings</div>'}</div></section>
      </div></div>`;
    $('#pf-add').onclick = () => openTxModal({});
    $('#pf-priv').onclick = () => { S.privacy = !S.privacy; LS.set('privacy', S.privacy); draw(); };
    $('#pf-exp').onclick = exportPf; $('#pf-imp').onclick = importPf;
    el.onclick = e => {
      const b = e.target.closest('[data-del]'); if (!b) { if (confirmDel) { confirmDel = null; draw(); } return; }
      const tid = b.dataset.del;
      if (confirmDel !== tid) { confirmDel = tid; draw(); return; }
      const next = S.pf.tx.filter(t => t.id !== tid); const bad = sellCheck(next);
      if (bad) { toast(`You can’t delete that buy: a later sale of ${esc(bad.t.coin.sym)} would be more than you held.`); confirmDel = null; draw(); return; }
      S.pf.tx = next; if (!next.length) S.pf.cur = null; savePf(); confirmDel = null; toast('Transaction deleted'); matchLive(); draw();
    };
  }
  function exportPf() {
    const blob = new Blob([JSON.stringify({ app: 'tidemark', version: 1, exported: new Date().toISOString(), portfolio: S.pf }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `tidemark-portfolio-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function importPf() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      try {
        const j = JSON.parse(await f.text()); const p = j.portfolio || j;
        if (!p || !Array.isArray(p.tx) || !p.tx.every(t => t && t.coin && typeof t.coin.id === 'string' && (t.type === 'buy' || t.type === 'sell') && t.qty > 0 && t.price >= 0 && isFinite(t.date))) throw new Error('bad');
        if (p.cur && !CUR_NAME[p.cur]) throw new Error('bad');
        const doIt = () => { S.pf = { cur: p.cur || S.cur, tx: p.tx.map(t => ({ id: t.id || uid(), created: t.created || Date.now(), coin: { id: t.coin.id, sym: String(t.coin.sym || '').toUpperCase(), name: String(t.coin.name || t.coin.id), img: imgUrl(t.coin.img) }, type: t.type, qty: +t.qty, price: +t.price, fee: +t.fee || 0, date: +t.date, note: String(t.note || '').slice(0, 140) })) }; savePf(); refreshExtras().catch(() => {}); matchLive(); draw(); toast(`Imported ${S.pf.tx.length} transactions`); };
        if (S.pf.tx.length) modal({ title: 'Replace your portfolio?', body: `<p style="margin:0">Importing replaces your ${S.pf.tx.length} current transactions with the ${p.tx.length} in the file. This can’t be undone.</p>`, foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="imp-go">Replace</button>`, onMount: (m, close) => { $('#imp-go', m).onclick = () => { close(); doIt(); }; } });
        else doIt();
      } catch { toast('That file isn’t a Tidemark portfolio backup.'); }
    };
    inp.click();
  }
  draw();
  let t = 0;
  return {
    onData(k) { if (['markets', 'extras', 'rates', 'portfolio'].includes(k)) draw(); },
    onLive() { clearTimeout(t); t = setTimeout(() => { if (!$('.modal-bg') && !confirmDel) draw(); }, 1500); },
    destroy() { clearTimeout(t); el.onclick = null; }
  };
}
function toLocalInput(ms) { const d = new Date(ms); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }
function openTxModal({ coin }) {
  const cur = S.pf.cur || S.cur;
  modal({
    title: 'Add transaction',
    body: `<div class="seg" id="tx-type" style="align-self:flex-start"><button type="button" data-ty="buy" aria-pressed="true">Buy</button><button type="button" data-ty="sell" aria-pressed="false">Sell</button></div>
      <div class="fld"><span>Asset</span><div id="tx-coin"></div></div>
      <div class="row2"><label class="fld"><span>Quantity</span><input id="tx-q" inputmode="decimal" placeholder="0.00" autocomplete="off"></label>
      <label class="fld"><span>Price per coin (${cur.toUpperCase()}) <button type="button" class="link" id="tx-now" style="color:var(--accent);font-weight:500">Use current</button></span><input id="tx-p" inputmode="decimal" placeholder="0.00" autocomplete="off"></label></div>
      <div class="row2"><label class="fld"><span>Date and time</span><input id="tx-d" type="datetime-local" value="${toLocalInput(Date.now())}" max="${toLocalInput(Date.now() + 60000)}"></label>
      <label class="fld"><span>Fee (${cur.toUpperCase()}) <span class="hint">optional</span></span><input id="tx-f" inputmode="decimal" placeholder="0.00" autocomplete="off"></label></div>
      <label class="fld"><span>Note <span class="hint">optional</span></span><input id="tx-n" maxlength="140" placeholder="e.g. Bought on Kraken" autocomplete="off"></label>
      <div id="tx-sum" class="muted" style="font-size:13px"></div><div id="tx-err" class="err" hidden></div>`,
    foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="tx-save">Add transaction</button>`,
    onMount(m, close) {
      let type = 'buy', picked = null;
      const num = s => { const v = parseFloat(String(s).replace(/,/g, '').trim()); return isFinite(v) ? v : null; };
      const sum = () => { const q = num($('#tx-q', m).value), p = num($('#tx-p', m).value), f = num($('#tx-f', m).value) || 0;
        $('#tx-sum', m).textContent = q != null && p != null ? `${type === 'buy' ? 'Total spent' : 'Total received'}: ${money(type === 'buy' ? q * p + f : q * p - f, cur)}` : ''; };
      const fillPrice = async () => { if (!picked) return; const p = await ensurePrice(picked, cur); if (p != null) { $('#tx-p', m).value = +p.toPrecision(8); sum(); } else toast('Couldn’t get the current price. Enter it yourself.'); };
      const pk = picker($('#tx-coin', m), { onPick: c => { picked = c; if (c) { fillPrice(); setTimeout(() => $('#tx-q', m)?.focus(), 0); } } });
      if (coin) pk.set(coin); else setTimeout(() => pk.focus(), 0);
      $('#tx-type', m).onclick = e => { const b = e.target.closest('[data-ty]'); if (!b) return; type = b.dataset.ty; $$('[data-ty]', m).forEach(x => x.setAttribute('aria-pressed', x === b)); $('#tx-save', m).textContent = type === 'buy' ? 'Add transaction' : 'Add sale'; sum(); };
      $('#tx-now', m).onclick = e => { e.preventDefault(); fillPrice(); };
      m.addEventListener('input', sum);
      $('#tx-save', m).onclick = () => {
        const err = msg => { const e = $('#tx-err', m); e.textContent = msg; e.hidden = false; };
        const q = num($('#tx-q', m).value), p = num($('#tx-p', m).value), f = num($('#tx-f', m).value) || 0, dv = $('#tx-d', m).value;
        const date = dv ? new Date(dv).getTime() : NaN;
        if (!picked) return err('Choose an asset.');
        if (q == null || q <= 0) return err('Enter a quantity above zero.');
        if (p == null || p < 0) return err('Enter the price you paid per coin.');
        if (f < 0) return err('The fee can’t be negative.');
        if (!isFinite(date)) return err('Enter a valid date and time.');
        if (date > Date.now() + 60000) return err('The date can’t be in the future.');
        const tx = { id: uid(), created: Date.now(), coin: picked, type, qty: q, price: p, fee: f, date, note: $('#tx-n', m).value.trim().slice(0, 140) };
        const next = S.pf.tx.concat(tx); const bad = sellCheck(next);
        if (bad) return err(`You only held ${qty(Math.max(0, bad.held))} ${bad.t.coin.sym} at that time, so you can’t sell ${qty(bad.t.qty)}.`);
        if (!S.pf.cur) S.pf.cur = cur;
        S.pf.tx = next; savePf(); close();
        toast(`${type === 'buy' ? 'Buy' : 'Sale'} of ${qty(q)} ${esc(picked.sym)} added`);
        refreshExtras().catch(() => {}); matchLive();
        if (location.hash !== '#/portfolio') location.hash = '#/portfolio'; else S.view?.onData?.('portfolio');
      };
    }
  });
}

/* =====================================================================
   Alerts
   ===================================================================== */
const ALERT_TYPES = { above: 'Price rises above', below: 'Price drops below', up: '24h change reaches +', down: '24h change reaches −' };
function alertText(a) {
  if (a.type === 'above' || a.type === 'below') return `${ALERT_TYPES[a.type]} ${money(a.value, a.cur)}`;
  return `${ALERT_TYPES[a.type]}${fixed(a.value, 2).replace(/^-/, '')}%`;
}
function checkAlerts() {
  if (!S.alerts.length) return;
  let fired = false;
  for (const a of S.alerts.slice()) {
    let hit = false, now = null;
    if (a.type === 'above' || a.type === 'below') { now = priceOf(a.coin.id, a.cur); if (now == null) continue; hit = a.type === 'above' ? now >= a.value : now <= a.value; }
    else { now = chgOf(a.coin.id, a.cur); if (now == null) continue; hit = a.type === 'up' ? now >= a.value : now <= -a.value; }
    if (!hit) continue;
    fired = true;
    S.alerts = S.alerts.filter(x => x.id !== a.id);
    S.alertLog.unshift({ ...a, firedAt: Date.now(), firedValue: now });
    const val = a.type === 'above' || a.type === 'below' ? money(now, a.cur) : pct(now);
    const msg = `${a.coin.name} (${a.coin.sym}): ${alertText(a).toLowerCase()}. Now ${val}.`;
    toast(`<b>Price alert</b><br>${esc(msg)}`, { alert: true });
    beep();
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(`${a.coin.sym} alert`, { body: msg, icon: imgUrl(a.coin.img) || undefined, tag: a.id }); } catch {}
  }
  if (fired) { saveAlerts(); S.view?.onData?.('alerts'); }
}
let actx = null;
function beep() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); const t = actx.currentTime;
    [880, 1320].forEach((f, i) => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = f; o.type = 'sine'; g.gain.setValueAtTime(0.0001, t + i * 0.16); g.gain.exponentialRampToValueAtTime(0.18, t + i * 0.16 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.16 + 0.15); o.connect(g).connect(actx.destination); o.start(t + i * 0.16); o.stop(t + i * 0.16 + 0.16); });
  } catch {}
}
function openAlertModal({ coin }) {
  const cur = S.cur;
  modal({
    title: 'Create price alert',
    body: `<div class="fld"><span>Asset</span><div id="al-coin"></div></div>
      <label class="fld"><span>Alert me when</span><select id="al-t">${Object.entries(ALERT_TYPES).map(([k, l]) => `<option value="${k}">${l.replace(/ [+−]$/, '')}${k === 'up' ? ' (up)' : k === 'down' ? ' (down)' : ''}</option>`).join('')}</select></label>
      <label class="fld"><span id="al-vl">Price (${cur.toUpperCase()})</span><input id="al-v" inputmode="decimal" autocomplete="off" placeholder="0.00"></label>
      <div id="al-now" class="muted" style="font-size:13px"></div><div id="al-err" class="err" hidden></div>
      <p class="faint" style="margin:0;font-size:12.5px">Alerts are checked while Tidemark is open in a browser tab. Turn on notifications on the Alerts page to get them outside the tab.</p>`,
    foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="al-save">Create alert</button>`,
    onMount(m, close) {
      let picked = null;
      const t = () => $('#al-t', m).value;
      const refresh = async () => {
        const isP = t() === 'above' || t() === 'below';
        $('#al-vl', m).textContent = isP ? `Price (${cur.toUpperCase()})` : 'Change in the last 24 hours (%)';
        if (!picked) { $('#al-now', m).textContent = ''; return; }
        const p = await ensurePrice(picked, cur); const c = chgOf(picked.id, cur);
        $('#al-now', m).innerHTML = `${esc(picked.sym)} is ${money(p, cur)} now, ${pctHtml(c)} in 24 hours.`;
        if (isP && !$('#al-v', m).value && p != null) $('#al-v', m).value = +(p * (t() === 'above' ? 1.05 : 0.95)).toPrecision(5);
        if (!isP && !$('#al-v', m).value) $('#al-v', m).value = '5';
      };
      const pk = picker($('#al-coin', m), { onPick: c => { picked = c; $('#al-v', m).value = ''; refresh(); } });
      if (coin) pk.set(coin); else setTimeout(() => pk.focus(), 0);
      $('#al-t', m).onchange = () => { $('#al-v', m).value = ''; refresh(); };
      $('#al-save', m).onclick = () => {
        const err = msg => { const e = $('#al-err', m); e.textContent = msg; e.hidden = false; };
        const v = parseFloat($('#al-v', m).value.replace(/,/g, '').replace('%', '').trim());
        if (!picked) return err('Choose an asset.');
        if (!isFinite(v) || v <= 0) return err(t() === 'above' || t() === 'below' ? 'Enter a price above zero.' : 'Enter a percentage above zero, for example 5.');
        const p = priceOf(picked.id, cur), c = chgOf(picked.id, cur);
        if (t() === 'above' && p != null && p >= v) return err(`${picked.sym} is already above ${money(v, cur)}. Choose a higher price.`);
        if (t() === 'below' && p != null && p <= v) return err(`${picked.sym} is already below ${money(v, cur)}. Choose a lower price.`);
        if (t() === 'up' && c != null && c >= v) return err(`${picked.sym} is already up ${pct(c)} today. Choose a bigger move.`);
        if (t() === 'down' && c != null && c <= -v) return err(`${picked.sym} is already down ${pct(c)} today. Choose a bigger move.`);
        S.alerts.push({ id: uid(), coin: picked, type: t(), value: v, cur, created: Date.now() }); saveAlerts(); close();
        toast(`Alert created for ${esc(picked.sym)}`); refreshExtras().catch(() => {}); matchLive(); S.view?.onData?.('alerts');
      };
    }
  });
}
function viewAlerts(el) {
  document.title = 'Price alerts · Tidemark';
  function draw() {
    const perm = 'Notification' in window ? Notification.permission : 'unsupported';
    const nTxt = perm === 'granted' ? 'Desktop notifications are on.' : perm === 'denied' ? 'Notifications are blocked for this site. Allow them in your browser’s site settings to get alerts outside the tab.' : perm === 'unsupported' ? 'This browser doesn’t support notifications. Alerts will show inside Tidemark with a sound.' : 'Turn on notifications to get alerts even when this tab isn’t in front.';
    el.innerHTML = `<div class="page-h"><div><h1>Price alerts</h1><p>Get a notification and a sound when a coin hits your price or moves a set amount in 24 hours. Alerts are checked against live prices while Tidemark is open.</p></div><button class="btn primary" id="al-add">${IC.plus} New alert</button></div>
      <div class="notice"><span>${nTxt}</span>${perm === 'default' ? '<button class="btn sm" id="al-perm">Turn on notifications</button>' : ''}${perm === 'granted' ? '<button class="btn sm" id="al-test">Send a test</button>' : ''}</div>
      <section class="panel"><div class="panel-h"><h3>Active alerts</h3><span class="src">${S.alerts.length}</span></div><div style="padding-top:6px">
        ${S.alerts.length ? S.alerts.map(a => `<div class="alert-row"><span>${coinCell({ id: a.coin.id, sym: a.coin.sym, name: a.coin.name, img: a.coin.img })}</span><span>${esc(alertText(a))}</span><span class="hide-sm muted">Now <span data-lp="${esc(a.coin.id)}" data-cur="${a.cur}" data-flash="off" style="color:var(--text)">${money(priceOf(a.coin.id, a.cur), a.cur)}</span> · <span data-lc="${esc(a.coin.id)}" data-cur="${a.cur}">${pctHtml(chgOf(a.coin.id, a.cur))}</span></span><button class="btn sm" data-rm="${esc(a.id)}" aria-label="Delete alert">${IC.trash}</button></div>`).join('') : `<div class="empty"><b>No active alerts</b>Create one here or from any coin’s page.</div>`}
      </div></section>
      ${S.alertLog.length ? `<section class="panel" style="margin-top:14px"><div class="panel-h"><h3>Triggered</h3><button class="btn sm" id="al-clear">Clear history</button></div><div style="padding-top:6px">${S.alertLog.slice(0, 30).map(a => `<div class="alert-row"><span>${coinCell({ id: a.coin.id, sym: a.coin.sym, name: a.coin.name, img: a.coin.img })}</span><span>${esc(alertText(a))}</span><span class="hide-sm muted">${a.type === 'above' || a.type === 'below' ? money(a.firedValue, a.cur) : pct(a.firedValue)} · ${dtFmt.format(new Date(a.firedAt))}</span><span class="faint" style="font-size:12px">${ago(a.firedAt)}</span></div>`).join('')}</div></section>` : ''}`;
    $('#al-add').onclick = () => openAlertModal({});
    $('#al-perm')?.addEventListener('click', async () => { try { await Notification.requestPermission(); } catch {} draw(); });
    $('#al-test')?.addEventListener('click', () => { try { new Notification('Tidemark', { body: 'Notifications are working.' }); } catch {} beep(); });
    $('#al-clear')?.addEventListener('click', () => { S.alertLog = []; saveAlerts(); draw(); });
    el.onclick = e => { const b = e.target.closest('[data-rm]'); if (!b) return; S.alerts = S.alerts.filter(a => a.id !== b.dataset.rm); saveAlerts(); toast('Alert deleted'); draw(); };
  }
  draw();
  return { onData(k) { if (k === 'alerts' || k === 'extras') draw(); }, destroy() { el.onclick = null; } };
}

/* =====================================================================
   Tools: converter, profit, position size, DCA backtest
   ===================================================================== */
function viewTools(el) {
  document.title = 'Crypto calculators · Tidemark';
  const top = () => S.markets.slice(0, 100);
  const opts = sel => `<optgroup label="Fiat currencies">${CURS.filter(c => !CRYPTO_CUR.has(c[0])).map(([k, n]) => `<option value="f:${k}" ${sel === 'f:' + k ? 'selected' : ''}>${k.toUpperCase()} · ${esc(n)}</option>`).join('')}</optgroup><optgroup label="Top 100 coins">${top().map(c => `<option value="c:${esc(c.id)}" ${sel === 'c:' + c.id ? 'selected' : ''}>${esc(c.sym)} · ${esc(c.name)}</option>`).join('')}</optgroup>`;
  const C = Object.assign({ amt: '1', from: 'c:bitcoin', to: 'f:' + S.cur }, LS.get('conv', {}));
  const listed = () => S.markets.filter(c => S.liveOf.has(c.id) && !isStable(c)).slice(0, 80);
  const twoYears = new Date(); twoYears.setFullYear(twoYears.getFullYear() - 2);
  const D = Object.assign({ coin: 'bitcoin', amt: '100', freq: 'week', start: twoYears.toISOString().slice(0, 10) }, LS.get('dca', {}));
  el.innerHTML = `<div class="page-h"><div><h1>Tools</h1><p>Calculators that use live prices. Nothing you enter leaves this browser.</p></div></div>
    <div class="tools-grid">
      <section class="panel"><div class="panel-h"><h2>Converter</h2><span class="src">Live rates</span></div><div class="panel-b" style="display:flex;flex-direction:column;gap:12px">
        <label class="fld"><span>Amount</span><input id="cv-amt" inputmode="decimal" value="${esc(C.amt)}" autocomplete="off"></label>
        <div style="display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:8px;align-items:end">
          <label class="fld"><span>From</span><select id="cv-from"></select></label>
          <button class="iconbtn" id="cv-swap" aria-label="Swap currencies" style="margin-bottom:2px">${IC.swap}</button>
          <label class="fld"><span>To</span><select id="cv-to"></select></label>
        </div>
        <div class="result"><div><small>Result</small><b id="cv-res">—</b></div></div>
        <div class="faint" id="cv-rate" style="font-size:12.5px"></div>
      </div></section>
      <section class="panel"><div class="panel-h"><h2>Profit calculator</h2></div><div class="panel-b" style="display:flex;flex-direction:column;gap:12px">
        <div class="form-grid">
          <label class="fld"><span>Amount invested (${S.cur.toUpperCase()})</span><input id="pc-inv" inputmode="decimal" value="1000"></label>
          <label class="fld"><span>Buy price</span><input id="pc-buy" inputmode="decimal" value="${+(priceOf('bitcoin') || 50000).toPrecision(6)}"></label>
          <label class="fld"><span>Sell price</span><input id="pc-sell" inputmode="decimal" value="${+((priceOf('bitcoin') || 50000) * 1.25).toPrecision(6)}"></label>
          <label class="fld"><span>Fee per trade (%)</span><input id="pc-fee" inputmode="decimal" value="0.1"></label>
        </div>
        <div class="result" id="pc-res"></div>
      </div></section>
      <section class="panel"><div class="panel-h"><h2>Position size</h2><span class="src">Risk-based</span></div><div class="panel-b" style="display:flex;flex-direction:column;gap:12px">
        <div class="form-grid">
          <label class="fld"><span>Account size</span><input id="ps-acc" inputmode="decimal" value="10000"></label>
          <label class="fld"><span>Risk per trade (%)</span><input id="ps-risk" inputmode="decimal" value="1"></label>
          <label class="fld"><span>Entry price</span><input id="ps-entry" inputmode="decimal" value="${+(priceOf('bitcoin') || 50000).toPrecision(6)}"></label>
          <label class="fld"><span>Stop-loss price</span><input id="ps-stop" inputmode="decimal" value="${+((priceOf('bitcoin') || 50000) * 0.95).toPrecision(6)}"></label>
          <label class="fld"><span>Take-profit price <span class="hint">optional</span></span><input id="ps-tp" inputmode="decimal" value="${+((priceOf('bitcoin') || 50000) * 1.12).toPrecision(6)}"></label>
        </div>
        <div class="result" id="ps-res"></div>
      </div></section>
      <section class="panel"><div class="panel-h"><h2>Market snapshot</h2><span class="src">Top 250</span></div><div class="panel-b" id="snap"></div></section>
      <section class="panel tool-wide"><div class="panel-h"><h2>DCA backtester</h2><span class="src">Daily closes · Binance USDT</span></div><div class="panel-b">
        <p class="muted" style="margin:0 0 12px;font-size:13px">See what buying a fixed dollar amount on a schedule would have returned, compared with investing the same total all at once on the start date. Trading fees aren’t included.</p>
        <div class="form-grid">
          <label class="fld"><span>Coin</span><select id="dca-coin"></select></label>
          <label class="fld"><span>Amount per purchase (USD)</span><input id="dca-amt" inputmode="decimal" value="${esc(D.amt)}"></label>
          <label class="fld"><span>How often</span><select id="dca-freq">${[['day', 'Every day'], ['week', 'Every week'], ['2week', 'Every 2 weeks'], ['month', 'Every month']].map(([k, l]) => `<option value="${k}" ${D.freq === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="fld"><span>Start date</span><input id="dca-start" type="date" value="${esc(D.start)}" min="2017-08-17" max="${new Date(Date.now() - 86400000).toISOString().slice(0, 10)}"></label>
          <button class="btn primary" id="dca-run" style="height:38px">Run backtest</button>
        </div>
        <div id="dca-out" style="margin-top:14px"></div>
      </div></section>
    </div>`;
  const num = id => { const v = parseFloat(String($('#' + id).value).replace(/,/g, '')); return isFinite(v) ? v : null; };
  const usdOf = k => { const [t, v] = k.split(':'); if (t === 'f') { const f = fx(v); return f ? 1 / f : null; } return priceOf(v, 'usd'); };
  const labelOf = k => { const [t, v] = k.split(':'); return t === 'f' ? v.toUpperCase() : (coinById(v)?.sym || v); };
  function userConv() { C.amt = $('#cv-amt').value; C.from = $('#cv-from').value; C.to = $('#cv-to').value; LS.set('conv', C); conv(); }
  function conv() {
    const from = $('#cv-from').value, to = $('#cv-to').value;
    const a = num('cv-amt'), f = usdOf(from), t = usdOf(to);
    if (a == null || f == null || t == null) { $('#cv-res').textContent = '—'; $('#cv-rate').textContent = ''; return; }
    const r = a * f / t; const toF = to.startsWith('f:');
    $('#cv-res').textContent = toF ? money(r, to.slice(2)) : `${qty(r)} ${labelOf(to)}`;
    const one = f / t; $('#cv-rate').textContent = `1 ${labelOf(from)} = ${toF ? money(one, to.slice(2)) : qty(one) + ' ' + labelOf(to)}`;
  }
  function fillConv() { $('#cv-from').innerHTML = opts(C.from); $('#cv-to').innerHTML = opts(C.to); conv(); }
  $('#cv-amt').oninput = userConv; $('#cv-from').onchange = userConv; $('#cv-to').onchange = userConv;
  $('#cv-swap').onclick = () => { const a = $('#cv-from').value; C.from = $('#cv-to').value; C.to = a; LS.set('conv', C); fillConv(); };
  function profit() {
    const inv = num('pc-inv'), b = num('pc-buy'), s = num('pc-sell'), f = (num('pc-fee') || 0) / 100; const out = $('#pc-res');
    if (!inv || !b || !s || inv <= 0 || b <= 0 || s <= 0 || f < 0 || f >= 1) { out.innerHTML = '<div><small>Result</small><b class="faint">Enter positive numbers</b></div>'; return; }
    const coins = inv * (1 - f) / b; const gross = coins * s; const net = gross * (1 - f); const pnl = net - inv; const be = b / ((1 - f) * (1 - f));
    out.innerHTML = `<div><small>Coins bought</small><b>${qty(coins)}</b></div><div><small>You get back</small><b>${money(net)}</b></div><div><small>Profit</small><b class="${tone(pnl)}">${money(pnl, S.cur, { sign: true })}</b></div><div><small>Return</small><b class="${tone(pnl)}">${pct(pnl / inv * 100)}</b></div><div><small>Fees paid</small><b>${money(inv * f + gross * f)}</b></div><div><small>Break-even sell price</small><b>${money(be)}</b></div>`;
  }
  function posSize() {
    const acc = num('ps-acc'), r = num('ps-risk'), e = num('ps-entry'), s = num('ps-stop'), tp = num('ps-tp'); const out = $('#ps-res');
    if (!acc || !r || !e || !s || acc <= 0 || r <= 0 || e <= 0 || s <= 0 || e === s) { out.innerHTML = '<div><small>Result</small><b class="faint">Entry and stop must differ</b></div>'; return; }
    const long = s < e; const riskAmt = acc * r / 100; const perUnit = Math.abs(e - s); const units = riskAmt / perUnit; const value = units * e;
    let rr = '—'; if (tp && tp > 0 && (long ? tp > e : tp < e)) rr = '1 : ' + fixed(Math.abs(tp - e) / perUnit, 2);
    out.innerHTML = `<div><small>Direction</small><b>${long ? 'Long' : 'Short'}</b></div><div><small>Amount at risk</small><b>${money(riskAmt)}</b></div><div><small>Position size</small><b>${qty(units)} units</b></div><div><small>Position value</small><b>${money(value)}</b></div><div><small>Leverage needed</small><b>${value > acc ? fixed(value / acc, 2) + '×' : 'None'}</b></div><div><small>Risk : reward</small><b>${rr}</b></div>`;
  }
  ['pc-inv', 'pc-buy', 'pc-sell', 'pc-fee'].forEach(i => $('#' + i).oninput = profit);
  ['ps-acc', 'ps-risk', 'ps-entry', 'ps-stop', 'ps-tp'].forEach(i => $('#' + i).oninput = posSize);
  function snapshot() {
    const m = S.markets; const box = $('#snap');
    if (!m.length) { box.innerHTML = '<div class="skel" style="height:160px"></div>'; return; }
    const ok = m.filter(c => c.c24 != null); const up = ok.filter(c => c.c24 > 0).length;
    const med = (() => { const a = ok.map(c => c.c24).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; })();
    const btc = coinById('bitcoin'); const alts = ok.filter(c => c.id !== 'bitcoin' && !isStable(c)).slice(0, 50); const beat = btc ? alts.filter(c => (c.c30d ?? -1e9) > (btc.c30d ?? 1e9)).length : null;
    const near = m.filter(c => c.athChg != null && c.athChg > -10 && !isStable(c)).length;
    box.innerHTML = `<div class="kv"><span class="k">Coins up in 24h</span><span class="v">${up} of ${ok.length} <span class="muted">(${fixed(up / ok.length * 100, 0)}%)</span></span></div>
      <div class="kv"><span class="k">Median 24h change</span><span class="v">${pctHtml(med)}</span></div>
      <div class="kv"><span class="k">Top 50 alts beating BTC over 30 days</span><span class="v">${beat == null ? '—' : beat + ' of ' + alts.length}</span></div>
      <div class="kv"><span class="k">Within 10% of all-time high</span><span class="v">${near} coins</span></div>
      <div class="kv"><span class="k">Stablecoin share of market</span><span class="v">${S.global ? fixed(['usdt', 'usdc', 'dai', 'usde', 'fdusd', 'usds'].reduce((s, k) => s + (S.global.market_cap_percentage?.[k] || 0), 0), 1) + '%' : '—'}</span></div>`;
  }
  function fillDca() {
    const L = listed(); const sel = $('#dca-coin');
    sel.innerHTML = L.length ? L.map(c => `<option value="${esc(c.id)}" ${D.coin === c.id ? 'selected' : ''}>${esc(c.sym)} · ${esc(c.name)}</option>`).join('') : '<option value="">Loading coins…</option>';
  }
  let dcaChart = null;
  $('#dca-run').onclick = async () => {
    const out = $('#dca-out'); const id = $('#dca-coin').value; const amt = num('dca-amt'); const freq = $('#dca-freq').value; const start = $('#dca-start').value;
    const pair = S.liveOf.get(id);
    if (!id || !pair) { out.innerHTML = '<div class="err">Choose a coin from the list.</div>'; return; }
    if (!amt || amt <= 0) { out.innerHTML = '<div class="err">Enter an amount above zero.</div>'; return; }
    const st = Date.parse(start + 'T00:00:00Z'); if (!isFinite(st) || st >= Date.now() - 86400000) { out.innerHTML = '<div class="err">Choose a start date before yesterday.</div>'; return; }
    Object.assign(D, { coin: id, amt: String(amt), freq, start }); LS.set('dca', D);
    out.innerHTML = '<div class="skel" style="height:120px"></div>'; $('#dca-run').disabled = true;
    try {
      let bars = [], t = st;
      for (let i = 0; i < 6 && t < Date.now(); i++) {
        const k = await bn(`/klines?symbol=${pair}&interval=1d&startTime=${t}&limit=1000`);
        if (!k.length) break; for (const x of k) bars.push({ t: x[0], c: +x[4] }); t = k[k.length - 1][0] + 86400000; if (k.length < 1000) break;
      }
      if (!bars.length) throw new Error('No price history for that period.');
      const day = 86400000; const first = bars[0].t; const listedLater = first > st + day;
      const sched = []; const d0 = new Date(Math.max(st, first));
      if (freq === 'month') { const dom = d0.getUTCDate(); for (let y = d0.getUTCFullYear(), m = d0.getUTCMonth(); ; m++) { const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); const dt = Date.UTC(y, m, Math.min(dom, dim)); if (dt > bars[bars.length - 1].t) break; sched.push(dt); } }
      else { const step = { day: 1, week: 7, '2week': 14 }[freq] * day; for (let dt = d0.getTime(); dt <= bars[bars.length - 1].t; dt += step) sched.push(dt); }
      let si = 0, coins = 0, inv = 0, buys = 0; const valS = [], invS = [];
      for (const b of bars) {
        while (si < sched.length && sched[si] <= b.t) { coins += amt / b.c; inv += amt; buys++; si++; }
        valS.push({ time: Math.floor(b.t / 1000), value: coins * b.c }); invS.push({ time: Math.floor(b.t / 1000), value: inv });
      }
      const last = bars[bars.length - 1].c; const val = coins * last; const lumpCoins = inv / bars[0].c; const lump = lumpCoins * last;
      const sym = coinById(id)?.sym || '';
      out.innerHTML = `${listedLater ? `<div class="notice">${esc(sym)} started trading on Binance on ${fmtDate(first)}, so the backtest starts then.</div>` : ''}
        <div class="result"><div><small>Total invested</small><b>${money(inv, 'usd')}</b></div><div><small>Value now</small><b>${money(val, 'usd')}</b></div><div><small>Profit</small><b class="${tone(val - inv)}">${money(val - inv, 'usd', { sign: true })}</b></div><div><small>Return</small><b class="${tone(val - inv)}">${pct((val / inv - 1) * 100)}</b></div><div><small>${esc(sym)} accumulated</small><b>${qty(coins)}</b></div><div><small>Average cost</small><b>${money(inv / coins, 'usd')}</b></div><div><small>Purchases</small><b>${buys}</b></div><div><small>Lump sum instead</small><b class="${tone(lump - inv)}">${money(lump, 'usd')} (${pct((lump / inv - 1) * 100)})</b></div></div>
        <div class="dca-chart" id="dca-ch"></div><div class="faint" style="font-size:12px;margin-top:6px"><span style="color:var(--accent)">■</span> Portfolio value &nbsp; <span style="color:var(--muted)">■</span> Amount invested</div>`;
      dcaChart?.remove(); const col = { text: cssVar('--muted'), line: cssVar('--line'), panel: cssVar('--panel'), accent: cssVar('--accent') };
      dcaChart = LWC.createChart($('#dca-ch'), { autoSize: true, layout: { background: { type: LWC.ColorType.Solid, color: col.panel }, textColor: col.text, fontFamily: 'Geist, system-ui, sans-serif', fontSize: 11 }, grid: { vertLines: { color: col.line }, horzLines: { color: col.line } }, rightPriceScale: { borderColor: col.line }, timeScale: { borderColor: col.line }, localization: { priceFormatter: v => money(v, 'usd', { compact: true }), timeFormatter: t => new Date(t * 1000).toLocaleDateString(undefined, { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' }) } });
      const a = dcaChart.addSeries(LWC.AreaSeries, { lineColor: col.accent, topColor: 'rgba(112,144,255,.25)', bottomColor: 'rgba(112,144,255,0)', lineWidth: 2 }); a.setData(valS);
      const l = dcaChart.addSeries(LWC.LineSeries, { color: col.text, lineWidth: 1, lineStyle: LWC.LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false }); l.setData(invS);
      dcaChart.timeScale().fitContent();
    } catch (e) { out.innerHTML = `<div class="err">${esc(e.message || 'The backtest failed. Try again.')}</div>`; }
    finally { $('#dca-run').disabled = false; }
  };
  fillConv(); profit(); posSize(); snapshot(); fillDca();
  return {
    onData(k) { if (k === 'markets' || k === 'rates' || k === 'bnpx') { fillConv(); snapshot(); fillDca(); } },
    onLive() { conv(); },
    destroy() { dcaChart?.remove(); }
  };
}

/* =====================================================================
   View: Bitcoin network
   ===================================================================== */
function btcSupply(height) {
  let blocks = height + 1, reward = 50, s = 0;
  while (blocks > 0 && reward > 1e-8) { const n = Math.min(blocks, 210000); s += n * reward; blocks -= n; reward /= 2; }
  return s;
}
function viewBitcoin(el) {
  document.title = 'Bitcoin network · Tidemark';
  let alive = true, hashChart = null; const B = {};
  el.innerHTML = `<div class="page-h"><div><h1>Bitcoin network</h1><p>Live on-chain stats: blocks, fees, mempool, mining difficulty and the countdown to the next halving.</p></div><span class="faint" style="font-size:12px">Data from mempool.space</span></div>
    <div class="btc-grid">
      <section class="panel"><div class="panel-h"><h3>Block height</h3></div><div class="panel-b" id="b-h"></div></section>
      <section class="panel"><div class="panel-h"><h3>Next halving</h3></div><div class="panel-b" id="b-halv"></div></section>
      <section class="panel"><div class="panel-h"><h3>Difficulty adjustment</h3></div><div class="panel-b" id="b-diff"></div></section>
      <section class="panel span2"><div class="panel-h"><h3>Transaction fees</h3><span class="src">Typical 140 vB transaction</span></div><div class="panel-b" id="b-fees"></div></section>
      <section class="panel"><div class="panel-h"><h3>Mempool</h3></div><div class="panel-b" id="b-mem"></div></section>
      <section class="panel span2"><div class="panel-h"><h3>Hashrate</h3><span class="src">Daily average · 3 months</span></div><div class="panel-b"><div id="b-hr-n" style="margin-bottom:6px"></div><div id="b-hr" style="height:240px"></div></div></section>
      <section class="panel"><div class="panel-h"><h3>Supply</h3></div><div class="panel-b" id="b-sup"></div></section>
      <section class="panel" style="grid-column:1/-1"><div class="panel-h"><h3>Latest blocks</h3></div><div class="panel-b blocks" id="b-blocks"></div></section>
    </div>`;
  for (const id of ['b-h', 'b-halv', 'b-diff', 'b-fees', 'b-mem', 'b-sup', 'b-blocks']) $('#' + id).innerHTML = '<div class="skel" style="height:90px"></div>';
  const MS = 'https://mempool.space/api';
  async function load() {
    const r = await Promise.allSettled([getJSON(MS + '/blocks/tip/height'), getJSON(MS + '/v1/difficulty-adjustment'), getJSON(MS + '/v1/fees/recommended'), getJSON(MS + '/mempool'), getJSON(MS + '/v1/blocks')]);
    if (!alive) return;
    const [h, diff, fees, mem, blocks] = r.map(x => x.status === 'fulfilled' ? x.value : null);
    if (h != null) B.h = h; if (diff) B.diff = diff; if (fees) { B.fees = fees; S.btc.fees = fees; } if (mem) B.mem = mem; if (blocks) B.blocks = blocks;
    if (h != null) S.btc.height = h; renderStrip();
    draw();
  }
  function draw() {
    const btcP = priceOf('bitcoin');
    if (B.h != null) {
      const lastT = B.blocks?.[0]?.timestamp;
      const lb = B.blocks?.[0];
      $('#b-h').innerHTML = `<div class="bigstat tnum">${intf(B.h)}</div><div class="muted" style="margin:4px 0 10px">${lastT ? 'Last block ' + ago(lastT * 1000) : ''}</div>
        <div class="kv"><span class="k">Average block time (this epoch)</span><span class="v">${B.diff?.timeAvg ? fixed(B.diff.timeAvg / 60000, 1) + ' min' : '—'}</span></div>
        <div class="kv"><span class="k">Transactions in last block</span><span class="v">${lb ? intf(lb.tx_count) : '—'}</span></div>
        <div class="kv"><span class="k">Last block mined by</span><span class="v">${lb ? esc(lb.extras?.pool?.name || 'Unknown') : '—'}</span></div>
        <div class="kv"><span class="k">Target block time</span><span class="v">10 min</span></div>`;
      const next = (Math.floor(B.h / 210000) + 1) * 210000; const left = next - B.h; const per = B.diff?.adjustedTimeAvg || 600000;
      const era = Math.floor(B.h / 210000); const rw = 50 / 2 ** era; const prog = (B.h % 210000) / 210000 * 100;
      $('#b-halv').innerHTML = `<div class="bigstat tnum">${intf(left)} <span class="muted" style="font-size:15px;font-weight:500">blocks</span></div><div class="prog"><i style="width:${prog.toFixed(2)}%"></i></div><div class="kv"><span class="k">Estimated date</span><span class="v">${fmtDate(Date.now() + left * per)}</span></div><div class="kv"><span class="k">At block</span><span class="v">${intf(next)}</span></div><div class="kv"><span class="k">Block reward</span><span class="v">${rw} → ${rw / 2} BTC</span></div>`;
      const sup = btcSupply(B.h);
      $('#b-sup').innerHTML = `<div class="bigstat tnum">${qty(sup, 2)} <span class="muted" style="font-size:15px;font-weight:500">BTC</span></div><div class="prog"><i style="width:${(sup / 21e6 * 100).toFixed(3)}%"></i></div><div class="kv"><span class="k">Mined so far</span><span class="v">${fixed(sup / 21e6 * 100, 3)}% of 21M</span></div><div class="kv"><span class="k">Left to mine</span><span class="v">${qty(21e6 - sup, 2)} BTC</span></div><div class="kv"><span class="k">New BTC per day</span><span class="v">≈ ${intf(rw * 144)} BTC</span></div>`;
    }
    if (B.diff) {
      const d = B.diff;
      $('#b-diff').innerHTML = `<div class="bigstat tnum ${tone(d.difficultyChange)}">${pct(d.difficultyChange)}</div><div class="muted" style="font-size:12.5px">Estimated change</div><div class="prog"><i style="width:${clamp(d.progressPercent, 0, 100).toFixed(1)}%"></i></div><div class="kv"><span class="k">Epoch progress</span><span class="v">${fixed(d.progressPercent, 1)}%</span></div><div class="kv"><span class="k">Blocks left</span><span class="v">${intf(d.remainingBlocks)}</span></div><div class="kv"><span class="k">Estimated date</span><span class="v">${fmtDate(d.estimatedRetargetDate)}</span></div><div class="kv"><span class="k">Previous change</span><span class="v ${tone(d.previousRetarget)}">${pct(d.previousRetarget)}</span></div>`;
    }
    if (B.fees) {
      const f = B.fees; const cost = r => btcP != null ? money(r * 140 / 1e8 * btcP) : '';
      $('#b-fees').innerHTML = `<div class="fees">${[['No priority', f.economyFee], ['Low', f.hourFee], ['Medium', f.halfHourFee], ['High', f.fastestFee]].map(([l, v]) => `<div><small>${l}</small><b>${v}</b><span>sat/vB · ${cost(v)}</span></div>`).join('')}</div><div class="faint" style="font-size:12px;margin-top:10px">Low ≈ within an hour, Medium ≈ within 30 minutes, High ≈ next block.</div>`;
    }
    if (B.mem) {
      const m = B.mem;
      $('#b-mem').innerHTML = `<div class="bigstat tnum">${intf(m.count)} <span class="muted" style="font-size:15px;font-weight:500">unconfirmed</span></div><div class="kv" style="margin-top:8px"><span class="k">Size</span><span class="v">${fixed(m.vsize / 1e6, 2)} MvB</span></div><div class="kv"><span class="k">Blocks to clear</span><span class="v">≈ ${Math.max(1, Math.ceil(m.vsize / 1e6))}</span></div><div class="kv"><span class="k">Total fees waiting</span><span class="v">${fixed(m.total_fee / 1e8, 4)} BTC</span></div>`;
    }
    if (B.blocks) {
      $('#b-blocks').innerHTML = B.blocks.slice(0, 10).map(b => `<a class="blk" href="https://mempool.space/block/${esc(b.id)}" target="_blank" rel="noopener noreferrer"><b>${intf(b.height)}</b><div><span>Mined</span><span>${ago(b.timestamp * 1000)}</span></div><div><span>Transactions</span><span>${intf(b.tx_count)}</span></div><div><span>Size</span><span>${fixed(b.size / 1e6, 2)} MB</span></div><div><span>Median fee</span><span>${b.extras?.medianFee != null ? fixed(b.extras.medianFee, 1) + ' sat/vB' : '—'}</span></div><div><span>Pool</span><span class="ell">${esc(b.extras?.pool?.name || 'Unknown')}</span></div></a>`).join('');
    }
  }
  async function loadHash() {
    try {
      const d = await getJSON(MS + '/v1/mining/hashrate/3m'); if (!alive) return;
      $('#b-hr-n').innerHTML = `<span class="bigstat tnum">${fixed(d.currentHashrate / 1e18, 1)}</span> <span class="muted">EH/s estimated now</span> <span class="faint" style="margin-left:12px">Difficulty ${fixed(d.currentDifficulty / 1e12, 2)} T</span>`;
      const pts = []; const seen = new Set(); for (const x of d.hashrates || []) { if (seen.has(x.timestamp)) continue; seen.add(x.timestamp); pts.push({ time: x.timestamp, value: x.avgHashrate / 1e18 }); } pts.sort((a, b) => a.time - b.time);
      drawHash(pts);
      B.hash = pts;
    } catch { $('#b-hr-n').innerHTML = '<span class="muted">Hashrate data is unavailable right now.</span>'; }
  }
  function drawHash(pts) {
    if (!pts?.length || !$('#b-hr')) return;
    hashChart?.remove(); const col = { text: cssVar('--muted'), line: cssVar('--line'), panel: cssVar('--panel'), accent: cssVar('--accent') };
    hashChart = LWC.createChart($('#b-hr'), { autoSize: true, layout: { background: { type: LWC.ColorType.Solid, color: col.panel }, textColor: col.text, fontFamily: 'Geist, system-ui, sans-serif', fontSize: 11 }, grid: { vertLines: { visible: false }, horzLines: { color: col.line } }, rightPriceScale: { borderColor: col.line }, timeScale: { borderColor: col.line }, handleScroll: false, handleScale: false, localization: { priceFormatter: v => fixed(v, 0) + ' EH/s', timeFormatter: t => new Date(t * 1000).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) } });
    const s = hashChart.addSeries(LWC.AreaSeries, { lineColor: col.accent, topColor: 'rgba(112,144,255,.22)', bottomColor: 'rgba(112,144,255,0)', lineWidth: 2 }); s.setData(pts); hashChart.timeScale().fitContent();
  }
  load(); loadHash();
  const t1 = setInterval(() => { if (!document.hidden) load(); }, 30000);
  return { destroy() { alive = false; clearInterval(t1); hashChart?.remove(); }, onData(k) { if (k === 'markets') draw(); }, onTheme() { drawHash(B.hash); } };
}

/* =====================================================================
   Command palette
   ===================================================================== */
const PAGES = [['Markets', '#/', 'list'], ['Heatmap', '#/heatmap', 'grid'], ['Portfolio', '#/portfolio', 'wallet'], ['Price alerts', '#/alerts', 'bell'], ['Tools and calculators', '#/tools', 'tool'], ['Bitcoin network', '#/bitcoin', 'cube']];
function openCmd(initial = '') {
  if ($('.cmd')) return;
  modal({
    cls: 'cmd', title: '',
    body: `<div class="cmd-in">${IC.search}<input id="cmd-q" placeholder="Search coins or pages" autocomplete="off" spellcheck="false" aria-label="Search"><kbd>Esc</kbd></div><div class="cmd-list" id="cmd-list" role="listbox"></div>`,
    onMount(m, close) {
      m.querySelector('.modal-b').style.cssText = 'padding:0;gap:0';
      const inp = $('#cmd-q', m), list = $('#cmd-list', m); let items = [], act = 0, token = 0, t = 0;
      const coinRow = (c, i) => `<a href="#/coin/${encodeURIComponent(c.id)}" data-i="${i}" class="${i === act ? 'act' : ''}" role="option"><img src="${esc(imgUrl(c.img))}" alt="" width="22" height="22"><span class="ell"><b>${esc(c.name)}</b> <span class="muted">${esc(c.sym)}</span></span><span class="tnum">${S.byId.has(c.id) ? money(priceOf(c.id)) : ''}</span><span class="faint">${c.rank ? '#' + c.rank : ''}</span></a>`;
      const pageRow = (p, i) => `<a href="${p[1]}" data-i="${i}" class="${i === act ? 'act' : ''}" role="option"><span class="ic">${IC[p[2]]}</span><span>${esc(p[0])}</span><span></span><span class="faint">Page</span></a>`;
      function draw(remote) {
        const q = inp.value.trim().toLowerCase(); items = []; let html = '';
        const pages = PAGES.filter(p => !q || p[0].toLowerCase().includes(q));
        let coins;
        if (!q) { const w = [...S.watch].map(coinById).filter(Boolean); coins = (w.length ? w : S.markets.slice(0, 6)).slice(0, 8); }
        else { coins = [...S.markets, ...[...S.extra.values()].filter(c => !S.byId.has(c.id))].filter(c => c.name.toLowerCase().includes(q) || c.sym.toLowerCase().startsWith(q)).sort((a, b) => (b.sym.toLowerCase() === q) - (a.sym.toLowerCase() === q) || (a.rank || 1e9) - (b.rank || 1e9)).slice(0, 8);
          if (remote) { const have = new Set(coins.map(c => c.id)); coins = coins.concat(remote.filter(c => !have.has(c.id))).slice(0, 14); } }
        if (coins.length) { html += `<div class="grp">${q ? 'Coins' : S.watch.size ? 'Watchlist' : 'Top coins'}</div>` + coins.map(c => { items.push(c); return coinRow(c, items.length - 1); }).join(''); }
        if (pages.length) { html += `<div class="grp">Pages</div>` + pages.map(p => { items.push(p); return pageRow(p, items.length - 1); }).join(''); }
        if (!items.length) html = `<div class="empty">${remote === undefined && q.length >= 2 ? 'Searching…' : `No results for “${esc(inp.value)}”`}</div>`;
        list.innerHTML = html;
      }
      const go = it => { close(); location.hash = Array.isArray(it) ? it[1] : '#/coin/' + encodeURIComponent(it.id); };
      inp.addEventListener('input', () => {
        act = 0; draw(null); clearTimeout(t); const q = inp.value.trim(); if (q.length < 2) return; const my = ++token;
        t = setTimeout(async () => { try { const d = await cg('/search?query=' + encodeURIComponent(q), 600000); if (my !== token) return;
          draw((d.coins || []).slice(0, 10).map(c => ({ id: c.id, sym: String(c.symbol || '').toUpperCase(), name: c.name, img: c.large || c.thumb, rank: c.market_cap_rank }))); } catch {} }, 300);
      });
      inp.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); act = Math.min(items.length - 1, act + 1); $$('[data-i]', list).forEach(a => a.classList.toggle('act', +a.dataset.i === act)); $(`[data-i="${act}"]`, list)?.scrollIntoView({ block: 'nearest' }); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); act = Math.max(0, act - 1); $$('[data-i]', list).forEach(a => a.classList.toggle('act', +a.dataset.i === act)); $(`[data-i="${act}"]`, list)?.scrollIntoView({ block: 'nearest' }); }
        else if (e.key === 'Enter') { e.preventDefault(); if (items[act]) go(items[act]); }
      });
      list.addEventListener('click', e => { const a = e.target.closest('[data-i]'); if (!a) return; e.preventDefault(); go(items[+a.dataset.i]); });
      inp.value = initial; inp.dispatchEvent(new Event('input')); setTimeout(() => inp.focus(), 0);
    }
  });
}

/* =====================================================================
   Boot
   ===================================================================== */
const VIEWS = { markets: viewMarkets, coin: viewCoin, heatmap: viewHeatmap, portfolio: viewPortfolio, alerts: viewAlerts, tools: viewTools, bitcoin: viewBitcoin };
function loadCaches() {
  const mk = LS.get('c.mk.' + S.cur, null); if (mk?.d?.length) { S.markets = mk.d; S.marketsCur = S.cur; S.marketsAt = mk.t; S.byId = new Map(mk.d.map(c => [c.id, c])); }
  const g = LS.get('c.global', null); if (g) S.global = g.d;
  const f = LS.get('c.fng', null); if (f) S.fng = f.d;
  const t = LS.get('c.trending', null); if (t) S.trending = t.d;
  const b = LS.get('c.bnpx', null); if (b?.d && Date.now() - b.t < 6 * 3600e3) S.bnPx = new Map(Object.entries(b.d));
  if (S.bnPx) matchLive();
}
function boot() {
  if (!LWC) { $('#view').innerHTML = '<div class="empty"><b>The charting library didn’t load</b>Check your connection and reload the page.</div>'; }
  renderCurSelect(); applyTheme(); loadCaches(); renderStrip();
  $('#theme').onclick = () => { S.theme = { system: 'dark', dark: 'light', light: 'system' }[S.theme] || 'system'; LS.set('theme', S.theme); applyTheme(); };
  $('#open-cmd').onclick = () => openCmd();
  document.addEventListener('keydown', e => {
    if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !isTyping(e.target) && !e.metaKey && !e.ctrlKey)) { e.preventDefault(); openCmd(); }
  });
  window.addEventListener('hashchange', route);
  route();
  const warn = e => console.warn(e);
  refreshBnPx();
  loadMarkets().catch(e => { warn(e); if (!S.markets.length) toast(esc(e.message)); });
  loadRates().catch(warn);
  loadGlobal().catch(warn);
  loadTrending().catch(warn);
  loadFng().catch(warn);
  loadBtcLite().catch(warn);
  setTimeout(() => refreshExtras().catch(warn), 6000);
  const vis = fn => () => { if (!document.hidden) fn().catch(warn); };
  setInterval(vis(() => loadMarkets()), 90000);
  setInterval(vis(loadRates), 300000);
  setInterval(vis(loadGlobal), 180000);
  setInterval(vis(loadTrending), 600000);
  setInterval(vis(loadFng), 1800000);
  setInterval(vis(loadBtcLite), 60000);
  setInterval(vis(refreshExtras), 90000);
  setInterval(() => { if (!document.hidden) refreshBnPx(); }, 1800000);
  setInterval(renderLiveBadge, 15000);
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 60000) { loadMarkets().catch(warn); loadBtcLite().catch(warn); Live.pollOnce(); }
  });
}
boot();
})();
