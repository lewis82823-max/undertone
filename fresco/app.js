{
// ---------- small helpers ----------
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const canvas = (w, h) => Object.assign(document.createElement('canvas'), {width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h))});
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
// Bundled art goes through fetch, so the canvas stays readable even in a sandboxed frame.
const loadOwn = async src => loadImg(/^(data|blob):/.test(src) ? src : await fetch(src).then(r => { if (!r.ok) throw new Error(src); return r.blob(); }).then(b => URL.createObjectURL(b)));
const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('encode')), type, q));
const copy = o => JSON.parse(JSON.stringify(o));
let noteTimer;
const say = (t, ms = 3500) => { $('note').textContent = t; clearTimeout(noteTimer); if (ms) noteTimer = setTimeout(() => $('note').textContent = '', ms); };

// ---------- state ----------
// CUTOUTS and RECIPES come from cutouts.js. A page is one photo with its own art.
const art = new Map(CUTOUTS.map(c => [c.id, {...c}]));
const pages = [];
let cur = 0, sel = null, serial = 1, act = null, group = 'All';
const page = () => pages[cur];
const LOOKS = {
  Vivid:   {con: .35, sat: 1.3,  r: 4,   b: 4,   lift: 0},
  Fresco:  {con: .1,  sat: .82, r: 14,  b: -14, lift: 16},
  Dusk:    {con: .25, sat: .9,  r: -4,  b: 16,  lift: -22},
  Antique: {con: .2,  sat: .5,  r: 20,  b: -26, lift: 8},
  None:    {con: 0,   sat: 1,   r: 0,   b: 0,   lift: 0},
};
const newLook = () => ({name: 'Vivid', strength: 70, paint: 15, match: 65, shadow: true, paper: false});

async function cutImage(id) {
  const c = art.get(id);
  if (!c) return null;
  if (!c.img) {
    c.loading ??= loadOwn(c.src).then(img => {
      c.w = img.naturalWidth; c.h = img.naturalHeight;
      const k = 96 / Math.max(c.w, c.h), m = canvas(c.w * k, c.h * k), x = m.getContext('2d', {willReadFrequently: true});
      x.drawImage(img, 0, 0, m.width, m.height);
      c.mask = {w: m.width, h: m.height, d: x.getImageData(0, 0, m.width, m.height).data};
      c.img = img;
    }).catch(() => { c.loading = null; });
    await c.loading;
  }
  return c.img ? c : null;
}

// ---------- finding faces, so art stays off people ----------
let finder = null;
const finderReady = fetch('vendor/facefinder.bin').then(r => r.ok ? r.arrayBuffer() : null).then(b => { if (b && window.pico) finder = pico.unpack_cascade(new Int8Array(b)); }).catch(() => {});
function findFaces(photo) {
  if (!finder) return [];
  const k = Math.min(1, 640 / Math.max(photo.width, photo.height)), c = canvas(photo.width * k, photo.height * k), x = c.getContext('2d', {willReadFrequently: true}), W = c.width, H = c.height;
  x.drawImage(photo, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H).data, g = new Uint8Array(W * H);
  for (let i = 0; i < g.length; i++) g[i] = .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2];
  const hits = pico.cluster_detections(pico.run_cascade({pixels: g, nrows: H, ncols: W, ldim: W}, finder, {shiftfactor: .07, minsize: 20, maxsize: 600, scalefactor: 1.07}), .2);
  return hits.filter(h => h[3] > 8).map(([r, q, s]) => ({x: q / W, y: r / H, w: s / W, h: s * 1.15 / H}));
}

// ---------- reading the photo: where is it empty, where is the sky ----------
const G = 48;
function analyse(photo) {
  const c = canvas(G, G), x = c.getContext('2d', {willReadFrequently: true});
  x.imageSmoothingQuality = 'high';
  x.drawImage(photo, 0, 0, G, G);
  const d = x.getImageData(0, 0, G, G).data, L = new Float32Array(G * G), busy = new Float32Array(G * G);
  for (let i = 0; i < G * G; i++) L[i] = .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2];
  for (let y = 0; y < G; y++) for (let X = 0; X < G; X++) {
    const i = y * G + X, [r, g, b] = [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]];
    const e = Math.abs(L[i] - L[y * G + Math.min(G - 1, X + 1)]) + Math.abs(L[i] - L[Math.min(G - 1, y + 1) * G + X]);
    const skin = r > 95 && g > 45 && b > 30 && r - g > 18 && r > b + 25 && r - g < 90;
    busy[i] = Math.min(1, e / 60) + (skin ? .25 : 0);
  }
  // Follow each column down from the top until the smooth, bright or blue area ends.
  const depth = [];
  for (let X = 0; X < G; X++) {
    let y = 0;
    for (; y < G; y++) {
      const i = (y * G + X) * 4, sky = d[i + 2] >= d[i] - 6 && (d[i + 2] > 95 || L[i / 4] > 150);
      if (!sky || (y && Math.abs(L[i / 4] - L[i / 4 - G]) > 26)) break;
    }
    depth.push(y / G);
  }
  depth.sort((a, b) => a - b);
  // A face counts most; the body below it counts too.
  const faces = findFaces(photo);
  const fill = (x0, y0, x1, y1, v) => { for (let y = Math.max(0, Math.floor(y0 * G)); y < Math.min(G, y1 * G); y++) for (let X = Math.max(0, Math.floor(x0 * G)); X < Math.min(G, x1 * G); X++) busy[y * G + X] = Math.max(busy[y * G + X], v); };
  for (const f of faces) { fill(f.x - f.w * 1.3, f.y, f.x + f.w * 1.3, f.y + f.h * 5.5, 1.6); fill(f.x - f.w * .7, f.y - f.h * .8, f.x + f.w * .7, f.y + f.h * .7, 6); }
  // Which side is the light on? Compare the brightness of the left and right halves.
  let lft = 0, rgt = 0;
  for (let y = 0; y < G; y++) for (let X = 0; X < G; X++) if (X < G / 2) lft += L[y * G + X]; else rgt += L[y * G + X];
  const light = clamp((rgt - lft) / (rgt + lft) * 6, -1, 1);
  const sum = new Float32Array((G + 1) ** 2);
  for (let y = 0; y < G; y++) for (let X = 0; X < G; X++)
    sum[(y + 1) * (G + 1) + X + 1] = busy[y * G + X] + sum[y * (G + 1) + X + 1] + sum[(y + 1) * (G + 1) + X] - sum[y * (G + 1) + X];
  return {sum, faces, sky: depth[G >> 1], light, rgb: d};
}
function busyIn(a, x0, y0, x1, y1) {
  const q = v => clamp(Math.round(v * G), 0, G), W = G + 1;
  [x0, y0, x1, y1] = [q(x0), q(y0), q(x1), q(y1)];
  const n = Math.max(1, (x1 - x0) * (y1 - y0));
  return (a.sum[y1 * W + x1] - a.sum[y0 * W + x1] - a.sum[y1 * W + x0] + a.sum[y0 * W + x0]) / n;
}

// ---------- arranging ----------
// Layer: x, y = centre as a fraction of the photo; s = long side over sqrt(area); r = degrees.
const unit = (w, h) => Math.sqrt(w * h);
function extent(p, c, s) {
  const u = unit(p.w, p.h) * s / Math.max(c.w, c.h);
  return [c.w * u / p.w, c.h * u / p.h];
}
// Things on the ground shrink towards the horizon: feet lower in the picture means nearer and bigger.
function standing(p, c, s, near) {
  const sky = p.info.sky;
  if (sky < .12 || sky > .8) return null;
  const far = Math.min(.9, sky + .22), feet = far + (.97 - far) * near, k = .42 + .58 * (feet - sky) / (.97 - sky);
  let [w, h] = extent(p, c, s * k);
  const fit = Math.min(1, .9 / w, .85 / h);
  w *= fit; h *= fit;
  return {s: s * k * fit, w, h, y: feet - h / 2};
}
function place(p, c, s, taken) {
  const a = p.info, stands = c.zone === 'ground' && !c.crop;
  let [w, h] = extent(p, c, s);
  const fit = Math.min(1, .95 / w, .8 / h); s *= fit; w *= fit; h *= fit;
  let best = null;
  const hasSky = a.sky > .12;
  const score = (x, y, w, h) => {
    let cost = busyIn(a, x - w / 2, y - h / 2, x + w / 2, y + h / 2) * 1.6;
    for (const t of taken) {
      const ox = Math.max(0, Math.min(x + w / 2, t.x + t.w / 2) - Math.max(x - w / 2, t.x - t.w / 2));
      const oy = Math.max(0, Math.min(y + h / 2, t.y + t.h / 2) - Math.max(y - h / 2, t.y - t.h / 2));
      cost += 2.5 * ox * oy / Math.min(w * h, t.w * t.h);
    }
    return cost + Math.random() * .12;
  };
  const trial = (s, w, h, x, y) => { const cost = score(x, y, w, h); if (!best || cost < best.cost) best = {cost, x, y, w, h, s}; };
  for (let i = 0; i <= 12; i++) for (let j = 0; j <= 14; j++) {
    const x = w / 2 + (1 - w) * i / 12;
    let y = h / 2 + (1 - h) * j / 14, cost = 0;
    if (stands) { const o = standing(p, c, s, j / 14); if (o) { trial(o.s, o.w, o.h, o.w / 2 + (1 - o.w) * i / 12, o.y); continue; } }
    if (c.zone === 'ground') { y = 1 - h / 2 - (j / 14) * .22 + (c.crop ? .02 : 0); if (c.crop) y = 1 - h / 2 + .01; }
    if (c.zone === 'sky') cost += hasSky ? Math.max(0, y + h / 2 - a.sky - .06) * 2.2 : y * .5;
    if (c.zone === 'horizon') { y = (hasSky && a.sky < .85 ? a.sky + .035 : .5) - h / 2; if (j) break; }
    if (c.zone === 'float') cost += Math.abs(y - .45) * .4;
    cost += score(x, y, w, h) * (c.zone === 'horizon' ? .5 : 1);
    if (!best || cost < best.cost) best = {cost, x, y, w, h, s};
  }
  return best;
}
// How much of the worst-hit face this spot would hide, from 0 to 1.
const hides = (p, b) => Math.max(0, ...p.info.faces.map(f => {
  const w = f.w * .8, h = f.h, ox = Math.min(b.x + b.w * .45, f.x + w / 2) - Math.max(b.x - b.w * .45, f.x - w / 2), oy = Math.min(b.y + b.h / 2, f.y + h / 2) - Math.max(b.y - b.h / 2, f.y - h / 2);
  return Math.max(0, ox) * Math.max(0, oy) / (w * h);
}));
const layer = (c, o) => ({key: serial++, id: c.id, x: .5, y: .5, s: .4, r: 0, flip: false, ...o});
async function arrange(p, recipe) {
  const taken = [], out = [], used = new Set();
  for (const step of recipe) {
    if (step.pair) {
      const [a, b] = [await cutImage(step.pair[0]), await cutImage(step.pair[1])];
      if (!a || !b) continue;
      // The two hands enter from opposite edges and stop just short of touching.
      const wide = [.54, .44], tip = step.tip, hs = [a, b].map((c, i) => c.h * (wide[i] * p.w / c.w) / p.h);
      let best;
      for (let j = 0; j <= 16; j++) {
        const y = .14 + j * .03, top = Math.min(y - hs[0] * tip[0], y - hs[1] * tip[1]), bot = Math.max(y + hs[0] * (1 - tip[0]), y + hs[1] * (1 - tip[1]));
        const cost = busyIn(p.info, 0, top, 1, bot) + Math.max(0, bot - Math.max(p.info.sky, .3)) * .5 + Math.max(0, -top) * 2 + Math.random() * .03;
        if (!best || cost < best.cost) best = {cost, y};
      }
      const spot = i => ({x: i ? 1 - wide[i] / 2 : wide[i] / 2, y: best.y + hs[i] * (.5 - tip[i]), w: wide[i], h: hs[i]});
      if (hides(p, spot(0)) > .12 || hides(p, spot(1)) > .12) continue;
      [a, b].forEach((c, i) => {
        const w = wide[i], h = hs[i], x = i ? 1 - w / 2 : w / 2, y = best.y + h * (.5 - tip[i]);
        out.push(layer(c, {x, y, s: Math.max(w * p.w, h * p.h) / unit(p.w, p.h)}));
        taken.push({x, y, w, h});
      });
      continue;
    }
    // A step names one piece, or a group to draw from without repeats.
    const pool = step.any && [...art.values()].filter(c => c.kind === step.any && !used.has(c.id));
    const id = step.id || pool?.[Math.floor(Math.random() * pool.length)]?.id;
    const c = await cutImage(id);
    if (!c) continue;
    used.add(id);
    for (let n = 0; n < (step.n || 1); n++) {
      const size = (step.s || c.size) * (step.k || 1) * (.9 + Math.random() * .2);
      let b = place(p, c, size, taken);
      // Never sit on someone's face: try smaller, and leave the piece out if there is no room.
      for (const k of [.7, .48]) if (hides(p, b) > .12) b = place(p, c, size * k, taken);
      if (hides(p, b) > .12) continue;
      taken.push(b);
      const turn = c.turn ? (Math.random() * 2 - 1) * c.turn : 0;
      // Pieces that look one way face into the picture.
      const flip = c.faces ? (c.faces === 'left') === (b.x < .5) : false;
      out.push(layer(c, {x: b.x, y: b.y, s: b.s, r: Math.round(turn), flip}));
    }
  }
  if (!out.length && !recipe.fallback) return arrange(p, Object.assign([{id: 'sun', s: .2}, {any: 'god', s: .3}], {fallback: true}));
  // Nearer pieces go in front of farther ones.
  const depth = l => { const c = art.get(l.id); return c.zone === 'ground' ? l.y + extent(p, c, l.s)[1] / 2 + (c.crop ? 1 : 0) : c.zone === 'horizon' ? -1 : -2; };
  return out.sort((a, b) => depth(a) - depth(b));
}
async function shuffle(p) {
  const n = RECIPES.length;
  p.recipe = p.recipe == null ? pages.indexOf(p) % n : (p.recipe + 1) % n;
  p.layers = await arrange(p, [...RECIPES[p.recipe], ...EXTRAS.slice(0, [0, 2, 5][p.amount ?? 1])]);
}

// ---------- colour and brushwork ----------
function brush(src) {
  // Kuwahara filter: each pixel takes the calmest neighbouring patch, like a loaded brush.
  const k = Math.min(1, 1000 / Math.max(src.width, src.height)), c = canvas(src.width * k, src.height * k), x = c.getContext('2d', {willReadFrequently: true});
  x.drawImage(src, 0, 0, c.width, c.height);
  const W = c.width, H = c.height, im = x.getImageData(0, 0, W, H), d = im.data, o = new Uint8ClampedArray(d.length), S = W + 1, R = 3;
  const t = [0, 1, 2, 3, 4].map(() => new Float64Array(S * (H + 1)));
  for (let y = 0; y < H; y++) { const row = [0, 0, 0, 0, 0];
    for (let X = 0; X < W; X++) { const i = (y * W + X) * 4, l = .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2];
      row[0] += d[i]; row[1] += d[i + 1]; row[2] += d[i + 2]; row[3] += l; row[4] += l * l;
      for (let q = 0; q < 5; q++) t[q][(y + 1) * S + X + 1] = row[q] + t[q][y * S + X + 1]; } }
  for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) {
    let low = 1e9; const i = (y * W + X) * 4;
    for (let q = 0; q < 4; q++) {
      const x0 = Math.max(0, q & 1 ? X : X - R), x1 = Math.min(W, (q & 1 ? X + R : X) + 1), y0 = Math.max(0, q & 2 ? y : y - R), y1 = Math.min(H, (q & 2 ? y + R : y) + 1);
      const n = (x1 - x0) * (y1 - y0), A = y1 * S + x1, B = y0 * S + x1, C = y1 * S + x0, D = y0 * S + x0, f = v => (v[A] - v[B] - v[C] + v[D]) / n;
      const m = f(t[3]), v = f(t[4]) - m * m;
      if (v < low) { low = v; o[i] = f(t[0]); o[i + 1] = f(t[1]); o[i + 2] = f(t[2]); o[i + 3] = 255; }
    }
  }
  im.data.set(o); x.putImageData(im, 0, 0);
  return c;
}
function luts(look) {
  const f = look.strength / 100, L = LOOKS[look.name] || LOOKS.None;
  return {sat: 1 + (L.sat - 1) * f, lut: [L.r, 0, L.b].map(t => Uint8ClampedArray.from({length: 256}, (_, v) => {
    const n = v / 255, s = n * n * (3 - 2 * n);
    return (n + (s - n) * L.con * 2 * f) * 255 + (t + L.lift * (1 - n * .6)) * f;
  }))};
}
// Average colour, brightness spread and level of the photo around one spot.
function around(p, l, c) {
  const [w, h] = extent(p, c, l.s), d = p.info.rgb, x0 = clamp(Math.floor((l.x - w * .6) * G), 0, G - 2), x1 = clamp(Math.ceil((l.x + w * .6) * G), x0 + 1, G), y0 = clamp(Math.floor((l.y - h * .6) * G), 0, G - 2), y1 = clamp(Math.ceil((l.y + h * .6) * G), y0 + 1, G);
  let r = 0, g = 0, b = 0, q = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let X = x0; X < x1; X++) { const i = (y * G + X) * 4, v = .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2]; r += d[i]; g += d[i + 1]; b += d[i + 2]; q += v * v; n++; }
  r /= n; g /= n; b /= n; const m = .3 * r + .59 * g + .11 * b;
  return {r, g, b, m, dev: Math.sqrt(Math.max(0, q / n - m * m))};
}
function ownStats(c) {
  if (!c.stats) {
    const d = c.mask.d; let m = 0, q = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { const v = .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2]; m += v; q += v * v; n++; }
    m /= n || 1; c.stats = {m, dev: Math.sqrt(Math.max(1, q / (n || 1) - m * m))};
  }
  return c.stats;
}
// A copy of the piece relit for where it stands: the photo's colour cast, brightness and
// contrast, light from the photo's bright side, a little haze with distance, then the same look.
const tints = new Map();
function relit(p, l, c) {
  const look = p.look, k = (look.match ?? 65) / 100;
  if (act?.kind && l.key === sel && tints.has(l.key)) return tints.get(l.key).img;
  const a = around(p, l, c), sig = [l.id, l.flip, Math.round(a.r / 6), Math.round(a.g / 6), Math.round(a.b / 6), Math.round(a.dev / 6), k, look.name, look.strength].join();
  const had = tints.get(l.key);
  if (had?.sig === sig) return had.img;
  const f = Math.min(1, 900 / Math.max(c.w, c.h)), o = canvas(c.w * f, c.h * f), x = o.getContext('2d', {willReadFrequently: true}), W = o.width, H = o.height;
  x.imageSmoothingQuality = 'high'; x.drawImage(c.img, 0, 0, W, H);
  const im = x.getImageData(0, 0, W, H), d = im.data, me = ownStats(c), {lut, sat} = luts(look);
  const level = clamp((a.m - me.m) * .32 * k, -34, 34), con = 1 + clamp((a.dev + 26) / me.dev - 1, -.35, .15) * k * .6;
  const cast = [a.r, a.g, a.b].map(v => clamp((v - a.m) * .3 * k, -26, 26)), haze = c.zone === 'horizon' ? .3 * k : c.zone === 'sky' || c.zone === 'float' ? .13 * k : c.zone === 'ground' && !c.crop ? .1 * k * clamp(1 - l.y, 0, 1) : 0;
  const side = p.info.light * (l.flip ? -1 : 1) * 24 * k, fade = [a.r, a.g, a.b];
  for (let y = 0, i = 0; y < H; y++) for (let X = 0; X < W; X++, i += 4) {
    if (!d[i + 3]) continue;
    const lit = level + side * (X / W - .5) * 2, v = [0, 0, 0];
    for (let q = 0; q < 3; q++) { let t = me.m + (d[i + q] - me.m) * con + lit + cast[q]; t += (fade[q] - t) * haze; v[q] = lut[q][clamp(Math.round(t), 0, 255)]; }
    const g = .3 * v[0] + .59 * v[1] + .11 * v[2];
    for (let q = 0; q < 3; q++) d[i + q] = g + (v[q] - g) * sat;
  }
  x.putImageData(im, 0, 0);
  tints.set(l.key, {sig, img: o}); if (tints.size > 60) tints.delete(tints.keys().next().value);
  return o;
}
function grade(p, side) {
  const k = Math.min(1, side / Math.max(p.w, p.h)), c = canvas(p.w * k, p.h * k), x = c.getContext('2d', {willReadFrequently: true}), {look} = p;
  x.imageSmoothingQuality = 'high';
  x.drawImage(p.photo, 0, 0, c.width, c.height);
  if (look.paint > 0) { p.brushed ??= brush(p.photo); x.globalAlpha = look.paint / 100; x.drawImage(p.brushed, 0, 0, c.width, c.height); x.globalAlpha = 1; }
  if (look.strength && look.name !== 'None') {
    const im = x.getImageData(0, 0, c.width, c.height), d = im.data, {lut, sat} = luts(look);
    for (let i = 0; i < d.length; i += 4) {
      const r = lut[0][d[i]], g = lut[1][d[i + 1]], b = lut[2][d[i + 2]], l = .3 * r + .59 * g + .11 * b;
      d[i] = l + (r - l) * sat; d[i + 1] = l + (g - l) * sat; d[i + 2] = l + (b - l) * sat;
    }
    x.putImageData(im, 0, 0);
  }
  return c;
}

// ---------- drawing ----------
function silhouette(c, colour, key) {
  if (!c[key]) {
    const k = Math.min(1, 500 / Math.max(c.w, c.h)), m = canvas(c.w * k, c.h * k), x = m.getContext('2d');
    x.drawImage(c.img, 0, 0, m.width, m.height);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = colour; x.fillRect(0, 0, m.width, m.height);
    c[key] = m;
  }
  return c[key];
}
function paintLayer(x, W, H, l, p) {
  const c = art.get(l.id), look = p.look;
  if (!c?.img) return;
  const k = l.s * unit(W, H) / Math.max(c.w, c.h), w = c.w * k, h = c.h * k, U = unit(W, H);
  const put = (img, dx, dy) => {
    x.save(); x.translate(l.x * W + dx, l.y * H + dy); x.rotate(l.r * Math.PI / 180); x.scale(l.flip ? -1 : 1, 1);
    x.drawImage(img, -w / 2, -h / 2, w, h); x.restore();
  };
  if (look.shadow && c.zone !== 'horizon') {
    // Stacked faint copies make a soft shadow; canvas blur is missing on iPhones.
    const s = silhouette(c, '#0a1220', 'dark'), away = -(p.info.light || -.4);
    if (c.zone === 'ground' && !c.crop) {
      // Standing pieces lay their shadow on the ground, away from the light, darkest at the feet.
      const base = l.y * H + h / 2 - U * .004;
      x.globalAlpha = .05;
      for (let i = 0; i < 8; i++) {
        x.save(); x.translate(l.x * W, base + U * .0015 * (i - 4)); x.transform(1, 0, -away * (.75 + i * .035), .2 + i * .008, 0, 0); x.scale(l.flip ? -1 : 1, 1);
        x.drawImage(s, -w / 2, -h, w, h); x.restore();
      }
      x.globalAlpha = .06;
      for (let i = 1; i <= 6; i++) { x.beginPath(); x.ellipse(l.x * W, base, w * .07 * i, w * .011 * i, 0, 0, 7); x.fillStyle = '#0a1220'; x.fill(); }
    } else {
      x.globalAlpha = c.zone === 'sky' ? .018 : .035;
      for (let i = 1; i <= 7; i++) { put(s, U * .0022 * i * away, U * .003 * i); put(s, U * .0006 * i * away, U * .0036 * i); }
    }
    x.globalAlpha = 1;
  }
  if (look.paper) { const s = silhouette(c, '#fff', 'white'), e = U * .006; for (let i = 0; i < 20; i++) put(s, Math.cos(i * Math.PI / 10) * e, Math.sin(i * Math.PI / 10) * e); }
  x.imageSmoothingQuality = 'high';
  put(relit(p, l, c), 0, 0);
}
function compose(p, base) {
  const c = canvas(base.width, base.height), x = c.getContext('2d');
  x.drawImage(base, 0, 0);
  for (const l of p.layers) paintLayer(x, c.width, c.height, l, p);
  return c;
}
const view = $('view'), vx = view.getContext('2d');
let dirty = false;
const redraw = () => { if (!dirty) { dirty = true; requestAnimationFrame(paint); } };
function layout() {
  const p = page(); if (!p) return;
  const st = $('stage'), cs = getComputedStyle(st), aw = st.clientWidth - parseFloat(cs.paddingLeft) * 2, ah = st.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const k = Math.max(.01, Math.min(aw / p.w, ah / p.h)), dpr = Math.min(2, devicePixelRatio || 1);
  view.style.width = p.w * k + 'px'; view.style.height = p.h * k + 'px';
  view.width = Math.max(1, Math.round(p.w * k * dpr)); view.height = Math.max(1, Math.round(p.h * k * dpr));
  redraw();
}
const chosen = () => page()?.layers.find(l => l.key === sel);
function frame(l, W, H) {
  const c = art.get(l.id), k = l.s * unit(W, H) / Math.max(c.w, c.h), a = l.r * Math.PI / 180, w = c.w * k / 2, h = c.h * k / 2;
  const at = (x, y) => [l.x * W + x * Math.cos(a) - y * Math.sin(a), l.y * H + x * Math.sin(a) + y * Math.cos(a)];
  return [at(-w, -h), at(w, -h), at(w, h), at(-w, h)];
}
// The grip sits on the lower-right corner, pulled inside the picture when that corner is off it.
const grip = (l, W, H) => { const m = 14 * W / (view.clientWidth || W), q = frame(l, W, H)[2]; return [clamp(q[0], m, W - m), clamp(q[1], m, H - m)]; };
function paint() {
  dirty = false;
  const p = page(); if (!p) return;
  p.base ??= grade(p, 1400);
  const W = view.width, H = view.height;
  vx.imageSmoothingQuality = 'high';
  vx.drawImage(p.base, 0, 0, W, H);
  for (const l of p.layers) paintLayer(vx, W, H, l, p);
  const l = chosen();
  if (l && art.get(l.id)?.img) {
    const u = W / (view.clientWidth || W), q = frame(l, W, H);
    vx.beginPath(); q.forEach((a, i) => vx[i ? 'lineTo' : 'moveTo'](...a)); vx.closePath();
    vx.lineWidth = 4 * u; vx.strokeStyle = '#0008'; vx.stroke(); vx.lineWidth = 2 * u; vx.strokeStyle = '#fff'; vx.stroke();
    vx.beginPath(); vx.arc(...grip(l, W, H), 10 * u, 0, 7); vx.fillStyle = '#b03f1d'; vx.fill(); vx.stroke();
  }
}

// ---------- history ----------
const snap = p => JSON.stringify({layers: p.layers, look: p.look, recipe: p.recipe, amount: p.amount});
function commit() {
  const p = page(), s = snap(p);
  if (p.past[p.past.length - 1] !== s) { p.past.push(s); if (p.past.length > 60) p.past.shift(); p.next = []; }
  sync(); store();
}
function restore(p, s) { Object.assign(p, JSON.parse(s)); p.base = null; if (!chosen()) sel = null; sync(); redraw(); store(); }
$('undo').onclick = () => { const p = page(); if (p?.past.length > 1) { p.next.push(p.past.pop()); restore(p, p.past[p.past.length - 1]); } };
$('redo').onclick = () => { const p = page(); if (p?.next.length) { const s = p.next.pop(); p.past.push(s); restore(p, s); } };

// ---------- controls ----------
function sync() {
  const p = page(), l = chosen();
  $('undo').disabled = !(p?.past.length > 1); $('redo').disabled = !p?.next.length;
  $('picked').hidden = !l;
  if (l) { $('size').value = l.s * 100; $('turn').value = l.r; }
  if (p) {
    for (const b of $('looks').children) b.setAttribute('aria-pressed', b.textContent === p.look.name);
    $('strength').value = p.look.strength; $('paint').value = p.look.paint; $('match').value = p.look.match; for (const b of $('amount').children) b.setAttribute('aria-pressed', +b.dataset.n === (p.amount ?? 1)); $('shadow').checked = p.look.shadow; $('paper').checked = p.look.paper;
  }
}
function strip() {
  const box = $('photos'), add = document.createElement('button');
  add.className = 'add'; add.id = 'add'; add.textContent = 'Add photos'; add.onclick = () => $('file').click();
  box.replaceChildren(add, ...pages.map((p, i) => {
    const b = document.createElement('button'), m = document.createElement('img');
    m.src = p.thumb; m.alt = ''; b.append(m);
    b.setAttribute('aria-label', `Photo ${i + 1}`); b.setAttribute('aria-pressed', i === cur);
    b.onclick = () => { cur = i; sel = null; strip(); sync(); layout(); store(); };
    return b;
  }));
  if (pages.length > 1) {
    const b = document.createElement('button');
    b.className = 'drop'; b.textContent = 'Remove photo';
    b.onclick = () => { pages.splice(cur, 1); cur = Math.min(cur, pages.length - 1); sel = null; strip(); sync(); layout(); store(); };
    box.append(b);
  }
}
function library() {
  const own = document.createElement('button');
  own.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.5 7.5 20 18M8.5 16.5 20 6"/></svg>Cut your own';
  own.id = 'own'; own.onclick = () => $('cutfile').click();
  $('groups').replaceChildren(...['All', ...Object.keys(GROUPS)].map(n => { const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', n === group); b.onclick = () => { group = n; library(); }; return b; }));
  $('list').replaceChildren(own, ...[...art.values()].filter(c => group === 'All' || c.own || c.kind === GROUPS[group]).map(c => {
    const b = document.createElement('button'), m = document.createElement('img'), t = document.createElement('span');
    m.src = c.src; m.alt = ''; m.loading = 'lazy'; t.textContent = c.name; b.append(m, t);
    b.onclick = () => addPiece(c.id);
    return b;
  }));
}
async function addPiece(id) {
  const p = page(), c = await cutImage(id);
  if (!p) return;
  if (!c) return say('That piece did not load. Check your connection and try again.');
  const taken = p.layers.flatMap(l => { const q = art.get(l.id); if (!q?.img) return []; const [w, h] = extent(p, q, l.s); return [{x: l.x, y: l.y, w, h}]; });
  const b = place(p, c, c.size || .4, taken), l = layer(c, {x: b.x, y: b.y, s: b.s});
  p.layers.push(l); sel = l.key; commit(); redraw();
}
$('amount').onclick = e => { const p = page(), n = e.target.dataset.n; if (!p || n == null) return; p.amount = +n; p.recipe = (p.recipe ?? 0) - 1 + RECIPES.length; $('shuffle').click(); };
$('shuffle').onclick = async () => { const p = page(); if (!p) return; sel = null; say(''); await shuffle(p); if (p === page()) { commit(); redraw(); } };
$('picked').onclick = e => {
  const what = e.target.dataset.do, l = chosen(), p = page();
  if (!what || !l) return;
  const i = p.layers.indexOf(l);
  if (what === 'flip') l.flip = !l.flip;
  if (what === 'front') p.layers.push(p.layers.splice(i, 1)[0]);
  if (what === 'back') p.layers.unshift(p.layers.splice(i, 1)[0]);
  if (what === 'copy') { const n = {...l, key: serial++, x: clamp(l.x + .06, 0, 1), y: clamp(l.y + .06, 0, 1)}; p.layers.push(n); sel = n.key; }
  if (what === 'remove') { p.layers.splice(i, 1); sel = null; }
  commit(); redraw();
};
$('size').oninput = e => { const l = chosen(); if (l) { l.s = e.target.value / 100; redraw(); } };
$('turn').oninput = e => { const l = chosen(); if (l) { l.r = +e.target.value; redraw(); } };
$('size').onchange = $('turn').onchange = () => commit();
$('looks').replaceChildren(...Object.keys(LOOKS).map(n => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { const p = page(); if (p) { p.look.name = n; p.base = null; commit(); redraw(); } }; return b; }));
for (const id of ['strength', 'paint', 'match']) $(id).onchange = e => { const p = page(); if (p) { p.look[id] = +e.target.value; p.base = null; commit(); redraw(); } };
for (const id of ['shadow', 'paper']) $(id).onchange = e => { const p = page(); if (p) { p.look[id] = e.target.checked; commit(); redraw(); } };
const tabs = ['art', 'look', 'credits'];
tabs.forEach((t, i) => {
  $('tab-' + t).onclick = () => tabs.forEach(o => { $(o).hidden = o !== t; $('tab-' + o).setAttribute('aria-selected', o === t); });
  $('tab-' + t).onkeydown = e => { const d = {ArrowRight: 1, ArrowLeft: -1}[e.key]; if (d) { const n = $('tab-' + tabs[(i + d + 3) % 3]); n.focus(); n.click(); } };
});
$('credits').replaceChildren(...CUTOUTS.map(c => { const e = document.createElement('p'); e.textContent = `${c.name}: ${c.credit}`; return e; }));

// ---------- touch, mouse, keyboard ----------
const fingers = new Map();
const spot = e => { const r = view.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * view.width, (e.clientY - r.top) / r.height * view.height]; };
function hit(l, x, y) {
  const c = art.get(l.id); if (!c?.img) return false;
  const W = view.width, H = view.height, k = l.s * unit(W, H) / Math.max(c.w, c.h), a = -l.r * Math.PI / 180, dx = x - l.x * W, dy = y - l.y * H;
  let u = (dx * Math.cos(a) - dy * Math.sin(a)) / (c.w * k); const v = (dx * Math.sin(a) + dy * Math.cos(a)) / (c.h * k) + .5;
  if (l.flip) u = -u; u += .5;
  if (u < 0 || v < 0 || u >= 1 || v >= 1) return false;
  const m = c.mask, i = Math.floor(u * m.w), j = Math.floor(v * m.h);
  // A little slack around thin shapes, for fingertips.
  for (let q = -3; q <= 3; q++) for (let w = -3; w <= 3; w++) { const X = i + w, Y = j + q; if (X >= 0 && Y >= 0 && X < m.w && Y < m.h && m.d[(Y * m.w + X) * 4 + 3] > 60) return true; }
  return false;
}
const pinch = () => { const [a, b] = [...fingers.values()]; return {d: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, a: Math.atan2(b[1] - a[1], b[0] - a[0]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]}; };
view.addEventListener('pointerdown', e => {
  const p = page(); if (!p) return;
  view.setPointerCapture(e.pointerId);
  const q = spot(e); fingers.set(e.pointerId, q);
  if (fingers.size === 2 && chosen()) { act = {kind: 'pinch', from: pinch(), l0: {...chosen()}}; return; }
  if (fingers.size > 1) return;
  const l = chosen(), slack = 24 * view.width / view.clientWidth;
  if (l) { const g = grip(l, view.width, view.height); if (Math.hypot(g[0] - q[0], g[1] - q[1]) < slack) {
    act = {kind: 'grip', l0: {...l}, d: Math.hypot(q[0] - l.x * view.width, q[1] - l.y * view.height) || 1, a: Math.atan2(q[1] - l.y * view.height, q[0] - l.x * view.width)}; return; } }
  const top = [...p.layers].reverse().find(o => hit(o, ...q));
  sel = top ? top.key : null;
  act = top ? {kind: 'move', q, l0: {...top}} : null;
  sync(); redraw();
});
const norm = r => Math.round(((r + 180) % 360 + 360) % 360 - 180);
view.addEventListener('pointermove', e => {
  if (!fingers.has(e.pointerId)) return;
  const q = spot(e), l = chosen(), W = view.width, H = view.height; fingers.set(e.pointerId, q);
  if (!act || !l) return;
  const o = act.l0;
  if (act.kind === 'move') { l.x = clamp(o.x + (q[0] - act.q[0]) / W, -.3, 1.3); l.y = clamp(o.y + (q[1] - act.q[1]) / H, -.3, 1.3); }
  if (act.kind === 'grip') { l.s = clamp(o.s * Math.hypot(q[0] - o.x * W, q[1] - o.y * H) / act.d, .05, 1.8); l.r = norm(o.r + (Math.atan2(q[1] - o.y * H, q[0] - o.x * W) - act.a) * 180 / Math.PI); }
  if (act.kind === 'pinch' && fingers.size === 2) { const n = pinch(), f = act.from; l.s = clamp(o.s * n.d / f.d, .05, 1.8); l.r = norm(o.r + (n.a - f.a) * 180 / Math.PI); l.x = o.x + (n.m[0] - f.m[0]) / W; l.y = o.y + (n.m[1] - f.m[1]) / H; }
  act.moved = true; redraw();
});
const lift = e => { if (!fingers.delete(e.pointerId)) return; const moved = act?.moved; act = null; if (moved) { commit(); redraw(); } };
view.addEventListener('pointerup', lift); view.addEventListener('pointercancel', lift);
view.addEventListener('keydown', e => {
  const l = chosen(), p = page(); if (!l) return;
  const step = e.shiftKey ? .05 : .01, k = e.key;
  if (k === 'ArrowLeft') l.x -= step; else if (k === 'ArrowRight') l.x += step; else if (k === 'ArrowUp') l.y -= step; else if (k === 'ArrowDown') l.y += step;
  else if (k === '+' || k === '=') l.s = Math.min(1.8, l.s * 1.05); else if (k === '-') l.s = Math.max(.05, l.s / 1.05);
  else if (k === '[') l.r = norm(l.r - 3); else if (k === ']') l.r = norm(l.r + 3);
  else if (k === 'Delete' || k === 'Backspace') { p.layers.splice(p.layers.indexOf(l), 1); sel = null; }
  else if (k === 'Escape') sel = null; else return;
  e.preventDefault(); commit(); redraw();
});
addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $(e.shiftKey ? 'redo' : 'undo').click(); } });

// ---------- photos in ----------
async function makePage(src, saved) {
  await finderReady;
  const img = await loadOwn(src), k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight)), c = canvas(img.naturalWidth * k, img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const t = canvas(120, 120), f = 120 / Math.min(c.width, c.height);
  t.getContext('2d').drawImage(c, 60 - c.width * f / 2, 60 - c.height * f / 2, c.width * f, c.height * f);
  const p = {photo: c, w: c.width, h: c.height, thumb: t.toDataURL('image/jpeg', .8), info: analyse(c), layers: [], look: newLook(), recipe: null, past: [], next: [], ...saved};
  p.look = {...newLook(), ...p.look};
  p.id ??= Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return p;
}
async function addPhotos(files) {
  const list = [...files].filter(f => f.type.startsWith('image/') || !f.type);
  if (!list.length) return;
  let bad = 0, first = null;
  for (const [i, f] of list.entries()) {
    say(`Working on photo ${i + 1} of ${list.length}`, 0);
    const url = URL.createObjectURL(f);
    try {
      const p = await makePage(url);
      if (pages.length === 1 && pages[0].sample) pages.length = 0;
      pages.push(p); await shuffle(p); p.past = [snap(p)]; first ??= p;
    } catch { bad++; }
    URL.revokeObjectURL(url);
  }
  if (first) { cur = pages.indexOf(first); sel = null; }
  strip(); sync(); layout(); store();
  say(bad ? `${bad} of ${list.length} could not be opened. Try a JPEG or PNG.` : 'Drag a piece to move it, or shuffle for new art.');
}
$('file').onchange = e => { const f = [...e.target.files]; e.target.value = ''; addPhotos(f); };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); addPhotos(e.dataTransfer.files); });
addEventListener('paste', e => { if (e.clipboardData?.files.length) addPhotos(e.clipboardData.files); });

// ---------- cut your own ----------
let cut = null;
const cv = $('cutview'), cx = cv.getContext('2d');
$('cutfile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const url = URL.createObjectURL(f);
  try {
    const img = await loadImg(url), k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight)), c = canvas(img.naturalWidth * k, img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    cut = {c, pts: [], on: false}; cv.width = c.width; cv.height = c.height;
    $('cutter').showModal();
    const s = Math.min(($('cutter').clientWidth - 32) / c.width, innerHeight * .55 / c.height); cv.style.width = c.width * s + 'px'; cv.style.height = c.height * s + 'px';
    drawCut();
  } catch { say('That picture could not be opened. Try a JPEG or PNG.'); }
  URL.revokeObjectURL(url);
};
const trace = x => { x.beginPath(); cut.pts.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](...p)); x.closePath(); };
function drawCut() {
  cx.clearRect(0, 0, cv.width, cv.height); cx.drawImage(cut.c, 0, 0);
  $('cut-ok').disabled = cut.pts.length < 8;
  if (cut.pts.length < 2) return;
  cx.save(); cx.beginPath(); cx.rect(0, 0, cv.width, cv.height); cut.pts.forEach((p, i) => cx[i ? 'lineTo' : 'moveTo'](...p)); cx.closePath(); cx.fillStyle = '#0b1a30a6'; cx.fill('evenodd'); cx.restore();
  trace(cx); cx.lineWidth = cv.width / 160; cx.strokeStyle = '#fff'; cx.stroke();
}
const cutSpot = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * cv.width, (e.clientY - r.top) / r.height * cv.height]; };
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); cut.pts = [cutSpot(e)]; cut.on = true; };
cv.onpointermove = e => { if (cut?.on) { cut.pts.push(cutSpot(e)); drawCut(); } };
cv.onpointerup = cv.onpointercancel = () => { if (cut) cut.on = false; };
$('cut-cancel').onclick = () => $('cutter').close();
function finishCut(whole) {
  const W = cut.c.width, H = cut.c.height, m = canvas(W, H), x = m.getContext('2d', {willReadFrequently: true});
  if (!whole) { trace(x); x.clip(); }
  x.drawImage(cut.c, 0, 0);
  const d = x.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) if (d[(y * W + X) * 4 + 3] > 8) { x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 - x0 < 10 || y1 - y0 < 10) return say('That shape is too small. Draw a bigger loop.');
  const o = canvas(x1 - x0 + 1, y1 - y0 + 1); o.getContext('2d').drawImage(m, -x0, -y0);
  const id = 'own-' + Date.now().toString(36);
  art.set(id, {id, name: 'My cutout', src: o.toDataURL('image/png'), zone: 'float', size: .45, own: true});
  $('cutter').close(); library(); addPiece(id);
}
$('cut-ok').onclick = () => finishCut(false); $('cut-whole').onclick = () => finishCut(true);

// ---------- saving ----------
let hostSave = null;
const inClaude = !!window.claude?.use;
if (inClaude) window.claude.use('downloads').then(d => { hostSave = d; if (!d) $('save').hidden = true; });
$('save').onclick = async () => {
  const p = page(); if (!p) return;
  $('save').disabled = true; say('Preparing your picture', 0);
  try {
    await Promise.all(p.layers.map(l => cutImage(l.id)));
    const blob = await toBlob(compose(p, grade(p, 2400)), 'image/jpeg', .93), name = `fresco-${cur + 1}.jpg`;
    if (hostSave) { await hostSave.save({filename: name, data: blob}); say('Picture saved.'); }
    else if (inClaude) say('Saving is not available in this view.');
    else {
      const file = new File([blob], name, {type: 'image/jpeg'}), touch = matchMedia('(pointer:coarse)').matches;
      if (touch && navigator.canShare?.({files: [file]})) { await navigator.share({files: [file]}); say(''); }
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); say('Picture saved.'); }
    }
  } catch (e) { say(e?.name === 'AbortError' ? '' : 'The picture was not saved. Tap Save picture to try again.'); }
  $('save').disabled = false;
};

// ---------- remembering work in this browser ----------
let db = null, storeTimer, writing = Promise.resolve();
const openDb = () => new Promise(ok => { try { const r = indexedDB.open('fresco', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
const tx = (mode, fn) => new Promise((ok, no) => { const t = db.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); });
function store() { if (db) { clearTimeout(storeTimer); storeTimer = setTimeout(() => { writing = writing.then(writeOut).catch(() => {}); }, 500); } }
async function writeOut() {
  const mine = pages.filter(p => !p.sample), here = mine.indexOf(page());
  for (const p of mine) if (!p.kept) { const b = await (await toBlob(p.photo, 'image/jpeg', .92)).arrayBuffer(); await tx('readwrite', s => s.put(b, 'photo-' + p.id)); p.kept = true; }
  await tx('readwrite', s => s.put({cur: Math.max(0, here), pages: mine.map(({id, layers, look, recipe, amount}) => copy({id, layers, look, recipe, amount})), own: [...art.values()].filter(c => c.own).map(({id, name, src, zone, size, own}) => ({id, name, src, zone, size, own}))}, 'state'));
  const keep = new Set(mine.map(p => 'photo-' + p.id)), keys = await tx('readonly', s => s.getAllKeys());
  for (const k of keys) if (k.startsWith('photo-') && !keep.has(k)) await tx('readwrite', s => s.delete(k));
}
async function recall() {
  db = await openDb(); if (!db) return;
  try {
    const s = await tx('readonly', o => o.get('state')); if (!s) return;
    for (const c of s.own || []) art.set(c.id, c);
    for (const q of s.pages) {
      const b = await tx('readonly', o => o.get('photo-' + q.id)); if (!b) continue;
      const url = URL.createObjectURL(new Blob([b], {type: 'image/jpeg'})), p = await makePage(url, {...q, kept: true});
      URL.revokeObjectURL(url);
      p.layers = p.layers.filter(l => art.has(l.id));
      for (const l of p.layers) { l.key = serial++; await cutImage(l.id); }
      p.past = [snap(p)]; pages.push(p);
    }
    cur = clamp(s.cur, 0, Math.max(0, pages.length - 1));
  } catch { /* start fresh */ }
}

// ---------- start ----------
new ResizeObserver(layout).observe($('stage'));
(async () => {
  await recall();
  library(); strip(); sync();
  if (!pages.length) {
    try {
      const p = await makePage(SAMPLE.src, {sample: true});
      if (!pages.length) { pages.push(p); p.recipe = SAMPLE.recipe - 1; await shuffle(p); p.past = [snap(p)]; say('Sample photo. Add your own to start.', 6000); }
    } catch { say('Add a photo to start.', 0); }
  }
  strip(); sync(); layout();
})();
}
