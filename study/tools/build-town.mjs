#!/usr/bin/env node
/* build-town.mjs — generates the defended steampunk town (CONTRACTS-v0.2 §3).
   Writes data/town.json, data/town.js (window.STUDY_TOWN) and docs/TOWN.md.
   Reads (read-only): ../portfolio/assets/atlas/manifest.json + town-1.png (kit ids and sprite silhouettes),
   data/names.json (district names; placeholders until it exists).
   Usage: node tools/build-town.mjs            (fails loudly with exit code 1 on any validation error)
   Layout rule of thumb: in 2:1 iso a tall sprite hides everything "up the diagonal" behind it, so buildings are
   placed greedily, and a lot is rejected if the real alpha silhouette of its sprite would cover a tower slot,
   a gate or (mostly) a wall tile (see occlusion below). */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ATLAS_DIR = path.resolve(ROOT, '../portfolio/assets/atlas');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ATLAS_DIR, 'manifest.json'), 'utf8'));
const SPR = MANIFEST.sprites;
const GRID = 36, SEED = 1;
const W0 = 4, W1 = 31;                       // wall ring tile coordinates (inclusive)
const errors = [], warnings = [];
const fail = m => errors.push(m);
const warn = m => warnings.push(m);

/* ---------- small helpers ---------- */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rand = rng(SEED);
const K = (x, y) => x + ',' + y;
const inb = (x, y) => x >= 0 && y >= 0 && x < GRID && y < GRID;
function pieceCheck(id, what) { if (!SPR[id]) fail(`unknown piece id "${id}" (${what})`); }
function expand(path_) {                      // axis-aligned polyline -> every tile
  const out = [];
  for (let i = 0; i < path_.length; i++) {
    const [x, y] = path_[i];
    if (i === 0) { out.push([x, y]); continue; }
    const [px, py] = path_[i - 1];
    if (x !== px && y !== py) { fail(`path not axis aligned: ${JSON.stringify(path_)}`); return out; }
    const dx = Math.sign(x - px), dy = Math.sign(y - py);
    for (let cx = px + dx, cy = py + dy; ; cx += dx, cy += dy) { out.push([cx, cy]); if (cx === x && cy === y) break; }
  }
  return out;
}

/* ---------- atlas silhouettes (pure-node PNG decode, alpha only) ---------- */
function decodeAlpha(file) {
  const b = fs.readFileSync(file);
  let p = 8, w = 0, h = 0; const idat = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p), type = b.toString('ascii', p + 4, p + 8);
    if (type === 'IHDR') { w = b.readUInt32BE(p + 8); h = b.readUInt32BE(p + 12); if (b[p + 16] !== 8 || b[p + 17] !== 6 || b[p + 20] !== 0) throw new Error('atlas PNG must be 8-bit RGBA non-interlaced'); }
    if (type === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), bpp = 4, stride = w * bpp;
  const px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[src + i], a = i >= bpp ? px[dst + i - bpp] : 0, up = y ? px[dst - stride + i] : 0, c = (i >= bpp && y) ? px[dst - stride + i - bpp] : 0;
      let v;
      if (f === 0) v = x; else if (f === 1) v = x + a; else if (f === 2) v = x + up; else if (f === 3) v = x + ((a + up) >> 1);
      else { const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c); }
      px[dst + i] = v & 255;
    }
  }
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) alpha[i] = px[i * 4 + 3];
  return { w, h, alpha };
}
const ATLAS = decodeAlpha(path.join(ATLAS_DIR, 'town-1.png'));

/* world px of a footprint's ground point and the screen-space occlusion test */
const fp = (id, d) => ({ w: SPR[id]?.footprintW || d, h: SPR[id]?.footprintH || d });
function ground(item, size) { return { wx: (item.gridX - item.gridY) * 32, wy: (item.gridX + item.gridY + size - 1) * 16 + (size - 1) * 0 + 0 }; }
function groundOf(item) {                      // centre of footprint: tile centre average
  const f = fp(item.pieceId, 1);
  return { wx: (item.gridX - item.gridY) * 32, wy: (item.gridX + item.gridY + (f.w + f.h) / 2 - 1) * 16, depth: item.gridX + f.w - 1 + item.gridY + f.h - 1 };
}
function sampleBox(box) { const pts = []; for (let y = box.y0; y < box.y1; y += 2) for (let x = box.x0; x < box.x1; x += 2) pts.push([x, y]); return pts; }
const BOX = { slot: { x0: -18, x1: 18, y0: -52, y1: 6 }, gate: { x0: -30, x1: 30, y0: -70, y1: 10 }, wall: { x0: -28, x1: 28, y0: -40, y1: 8 }, lane: { x0: -12, x1: 12, y0: -36, y1: 4 } };
/* a target: {kind, id, gx, gy, depth, pts:[[wx,wy]...], hit:Uint8Array} ; occluder covers samples where its alpha > 40 */
function mkTarget(kind, id, gx, gy) {
  const wx = (gx - gy) * 32, wy = (gx + gy) * 16, b = BOX[kind];
  const pts = sampleBox({ x0: wx + b.x0, x1: wx + b.x1, y0: wy + b.y0, y1: wy + b.y1 });
  return { kind, id, gx, gy, depth: gx + gy, pts, hit: new Uint8Array(pts.length) };
}
function coverOf(t, occ) {                      // -> Uint8Array of samples covered by occ (only if occ is drawn later than t)
  const out = new Uint8Array(t.pts.length);
  if (occ.depth <= t.depth) return out;
  const s = SPR[occ.pieceId];
  for (let i = 0; i < t.pts.length; i++) {
    const ax = Math.round(t.pts[i][0] - occ.wx + s.anchorX), ay = Math.round(t.pts[i][1] - occ.wy + s.anchorY);
    if (ax < 0 || ay < 0 || ax >= s.w || ay >= s.h) continue;
    if (ATLAS.alpha[(s.y + ay) * ATLAS.w + s.x + ax] > 40) out[i] = 1;
  }
  return out;
}
const frac = (t, extra) => { let n = 0; for (let i = 0; i < t.pts.length; i++) if (t.hit[i] || (extra && extra[i])) n++; return n / t.pts.length; };
function occluder(item) { const g = groundOf(item); return { pieceId: item.pieceId, wx: g.wx, wy: g.wy, depth: g.depth, id: item.id || item.pieceId }; }
const LIMIT = { slot: 0.06, gate: 0.06, wall: 0.45, lane: 1 };   // hard per-target limits when placing a building / tall prop

/* ---------- layout constants ---------- */
const DIST = {
  'd-nw': { rect: [5, 5, 13, 9], color: '#b08d57', theme: 'homes' },
  'd-ne': { rect: [18, 5, 13, 9], color: '#c97b5a', theme: 'market' },
  'd-w':  { rect: [5, 14, 10, 8], color: '#8a8f98', theme: 'works' },
  'd-e':  { rect: [21, 14, 10, 8], color: '#5f8fa3', theme: 'sky' },
  'd-sw': { rect: [5, 22, 13, 9], color: '#8f6b8f', theme: 'pubs' },
  'd-se': { rect: [18, 22, 13, 9], color: '#7a9a6b', theme: 'station' }
};
const D_ORDER = Object.keys(DIST);
// names.json order → districts (picked so the name fits the district's trade: works, homes, market, sky/common, station/green, pubs/square)
const NAME_ORDER = ['d-w', 'd-nw', 'd-ne', 'd-e', 'd-se', 'd-sw'];
const PLACEHOLDER = { 'd-nw': 'North-west Ward', 'd-ne': 'North-east Ward', 'd-w': 'West Ward', 'd-e': 'East Ward', 'd-sw': 'South-west Ward', 'd-se': 'South-east Ward' };
let names = null;
try { names = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/names.json'), 'utf8')); } catch { /* placeholders */ }
const usingNames = !!(names && Array.isArray(names.districts) && names.districts.length >= 6);
const townName = (names && names.town) || 'Outpost Town';
const distName = id => usingNames ? names.districts[NAME_ORDER.indexOf(id)] : PLACEHOLDER[id];
const inRect = (r, x, y) => x >= r[0] && y >= r[1] && x < r[0] + r[2] && y < r[1] + r[3];
function districtAt(x, y) { for (const id of D_ORDER) if (inRect(DIST[id].rect, x, y)) return id; return null; }

/* gates, walls */
const GATES = [
  { id: 'gate-nw', district: 'd-nw', axis: 'x', gridX: 11, gridY: W0, out: [11, W0 - 1], in: [11, W0 + 1] },
  { id: 'gate-ne', district: 'd-ne', axis: 'x', gridX: 24, gridY: W0, out: [24, W0 - 1], in: [24, W0 + 1] },
  { id: 'gate-w', district: 'd-w', axis: 'y', gridX: W0, gridY: 17, out: [W0 - 1, 17], in: [W0 + 1, 17] },
  { id: 'gate-e', district: 'd-e', axis: 'y', gridX: W1, gridY: 18, out: [W1 + 1, 18], in: [W1 - 1, 18] },
  { id: 'gate-sw', district: 'd-sw', axis: 'x', gridX: 11, gridY: W1, out: [11, W1 + 1], in: [11, W1 - 1] },
  { id: 'gate-se', district: 'd-se', axis: 'x', gridX: 24, gridY: W1, out: [24, W1 + 1], in: [24, W1 - 1] }
];
const gateAt = new Map(GATES.map(g => [K(g.gridX, g.gridY), g]));
const wallTiles = new Set();
for (let x = W0; x <= W1; x++) { wallTiles.add(K(x, W0)); wallTiles.add(K(x, W1)); }
for (let y = W0 + 1; y < W1; y++) { wallTiles.add(K(W0, y)); wallTiles.add(K(W1, y)); }
function buildWalls() {
  const segs = [];
  const sides = [
    { code: 'n', axis: 'x', tiles: Array.from({ length: W1 - W0 + 1 }, (_, i) => [W0 + i, W0]), inner: ([x, y]) => [Math.min(Math.max(x, W0 + 1), W1 - 1), y + 1] },
    { code: 'e', axis: 'y', tiles: Array.from({ length: W1 - W0 - 1 }, (_, i) => [W1, W0 + 1 + i]), inner: ([x, y]) => [x - 1, y] },
    { code: 's', axis: 'x', tiles: Array.from({ length: W1 - W0 + 1 }, (_, i) => [W0 + i, W1]), inner: ([x, y]) => [Math.min(Math.max(x, W0 + 1), W1 - 1), y - 1] },
    { code: 'w', axis: 'y', tiles: Array.from({ length: W1 - W0 - 1 }, (_, i) => [W0, W0 + 1 + i]), inner: ([x, y]) => [x + 1, y] }
  ];
  for (const s of sides) {
    const runs = []; let cur = null;
    for (const t of s.tiles) {
      if (gateAt.has(K(t[0], t[1]))) { cur = null; continue; }
      const d = districtAt(...s.inner(t));
      if (!cur || cur.district !== d) { cur = { district: d, tiles: [] }; runs.push(cur); }
      cur.tiles.push(t);
    }
    let n = 0;
    // one segment per run (gate to gate / corner, split only where the district changes): 16 segments, 16 bars at most
    for (const r of runs) {
      const t0 = r.tiles[0];
      segs.push({ id: `wall-${s.code}${++n}`, district: r.district, axis: s.axis, gridX: t0[0], gridY: t0[1], length: r.tiles.length, maxHp: 50 * r.tiles.length });
    }
  }
  return segs;
}
const WALLS = buildWalls();

/* slots: 2–4 per district, just inside the wall, covering the gate */
const SLOT_ALL = ['gunner', 'gatling', 'cannon', 'tesla', 'searchlight'];
const SLOT_POS = {
  'd-nw': [[9, 5], [13, 5], [7, 5], [15, 5]], 'd-ne': [[22, 5], [26, 5], [20, 5], [28, 5]],
  'd-sw': [[9, 30], [13, 30], [7, 30], [15, 30]], 'd-se': [[22, 30], [26, 30], [20, 30], [28, 30]],
  'd-w': [[5, 15], [5, 19], [5, 21]], 'd-e': [[30, 16], [30, 20], [30, 14]]
};
const SLOTS = [];
for (const d of D_ORDER) SLOT_POS[d].forEach(([x, y], i) => SLOTS.push({ id: 's-' + d.slice(2) + (i + 1), district: d, gridX: x, gridY: y, allowed: SLOT_ALL.slice() }));

/* lanes: outside the wall only, map edge → gate */
const LANES = [
  { id: 'lane-nw', district: 'd-nw', path: [[0, 2], [11, 2], [11, 3]], target: 'gate-nw' },
  { id: 'lane-ne', district: 'd-ne', path: [[35, 2], [24, 2], [24, 3]], target: 'gate-ne' },
  { id: 'lane-w', district: 'd-w', path: [[0, 10], [2, 10], [2, 17], [3, 17]], target: 'gate-w' },
  { id: 'lane-e', district: 'd-e', path: [[35, 25], [33, 25], [33, 18], [32, 18]], target: 'gate-e' },
  { id: 'lane-sw', district: 'd-sw', path: [[0, 33], [11, 33], [11, 32]], target: 'gate-sw' },
  { id: 'lane-se', district: 'd-se', path: [[35, 33], [24, 33], [24, 32]], target: 'gate-se' }
];

/* streets (pavement). Ring road, avenues, boulevard, gate streets, plaza round the core */
const STREETS = [];
const P = p => STREETS.push({ type: 'pavement', path: p });
P([[6, 6], [29, 6]]); P([[6, 29], [29, 29]]); P([[6, 6], [6, 29]]); P([[29, 6], [29, 29]]);
P([[6, 14], [29, 14]]); P([[6, 21], [29, 21]]); P([[6, 11], [29, 11]]); P([[6, 24], [29, 24]]);
P([[17, 6], [17, 14]]); P([[18, 6], [18, 14]]); P([[17, 21], [17, 29]]); P([[18, 21], [18, 29]]);
for (let y = 15; y <= 20; y++) P([[15, y], [20, y]]);                         // plaza round the clock tower (core sits on it)
for (const g of GATES) P([g.in, g.axis === 'x' ? [g.in[0], g.gridY === W0 ? 14 : 21] : [g.gridX === W0 ? 14 : 21, g.in[1]]]);
P([[6, 17], [14, 17]]); P([[21, 18], [29, 18]]);                               // W / E gate streets reach the ring and plaza
const CORE = { id: 'hall', gridX: 17, gridY: 17, pieceId: 'bld_clocktower' };

/* ---------- pavement set ---------- */
const pave = new Set();
function addStreets() { for (const s of STREETS) for (const [x, y] of expand(s.path)) pave.add(K(x, y)); }
addStreets();
const corefoot = new Set(); for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) corefoot.add(K(CORE.gridX + dx, CORE.gridY + dy));

/* ---------- targets that must stay visible ---------- */
const TARGETS = [];
for (const s of SLOTS) TARGETS.push(mkTarget('slot', s.id, s.gridX, s.gridY));
for (const g of GATES) TARGETS.push(mkTarget('gate', g.id, g.gridX, g.gridY));
for (const k of wallTiles) { const [x, y] = k.split(',').map(Number); if (!gateAt.has(k)) TARGETS.push(mkTarget('wall', 'wt-' + k, x, y)); }
const laneTiles = new Set();
for (const l of LANES) for (const [x, y] of expand(l.path)) laneTiles.add(K(x, y));
for (const k of laneTiles) { const [x, y] = k.split(',').map(Number); TARGETS.push(mkTarget('lane', 'lt-' + k, x, y)); }
const apply = occ => { for (const t of TARGETS) { const c = coverOf(t, occ); for (let i = 0; i < c.length; i++) if (c[i]) t.hit[i] = 1; } };
function violates(occ, limits = LIMIT) {            // would adding occ push any target past its limit?
  for (const t of TARGETS) {
    if (occ.depth <= t.depth) continue;
    const c = coverOf(t, occ); let any = false; for (let i = 0; i < c.length; i++) if (c[i]) { any = true; break; }
    if (!any) continue;
    if (frac(t, c) > limits[t.kind]) return t;
  }
  return null;
}
apply(occluder(CORE));

/* ---------- buildings ---------- */
const buildings = [];
const occupied = new Map();                         // tile -> what (buildings, slots, gates, walls, props, core)
for (const k of corefoot) occupied.set(k, 'core');
for (const k of wallTiles) occupied.set(k, 'wall');
for (const s of SLOTS) occupied.set(K(s.gridX, s.gridY), 'slot');
const freeRect = (x, y, w, h) => { for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) { const k = K(x + i, y + j); if (!inb(x + i, y + j) || occupied.has(k) || pave.has(k) || laneTiles.has(k)) return false; } return true; };
const apronClear = (x, y, w, h) => { for (let i = -1; i <= w; i++) for (let j = -1; j <= h; j++) if (occupied.get(K(x + i, y + j)) === 'building') return false; return true; };

const LOT_ROWS = { top: [9, 12], mid: [15, 16, 19], bot: [22, 27] };    // building top rows: door row (by+2) is a street
const doorOk = (bx, by) => pave.has(K(bx, by + 2)) || pave.has(K(bx + 1, by + 2));
function lotsFor(d) {
  const r = DIST[d].rect, out = [];
  for (let by = r[1]; by < r[1] + r[3] - 1; by++) for (let bx = r[0] + 2; bx < r[0] + r[2] - 2; bx++) {
    if (!(inRect(r, bx, by) && inRect(r, bx + 1, by + 1))) continue;
    if (!doorOk(bx, by)) continue;
    out.push([bx, by]);
  }
  return out;
}
const PLAN = {   // district → building types, tallest/most characteristic first
  'd-nw': ['bld_bakery', 'bld_pub'],
  'd-ne': ['bld_market', 'bld_bank', 'bld_bakery'],
  'd-w': ['bld_factory', 'bld_laboratory', 'bld_factory'],
  'd-e': ['bld_skydock', 'bld_coachhouse', 'bld_laboratory', 'bld_pub'],
  'd-sw': ['bld_pub', 'bld_postoffice', 'bld_pub', 'bld_bakery'],
  'd-se': ['bld_station', 'bld_market', 'bld_factory', 'bld_tenement']
};
let bn = 0; const placedBy = {};
for (const d of D_ORDER) {
  placedBy[d] = [];
  const lots = lotsFor(d);
  for (const pieceId of PLAN[d]) {
    pieceCheck(pieceId, 'PLAN ' + d);
    let best = null;
    for (const [bx, by] of lots) {
      if (!freeRect(bx, by, 2, 2) || !apronClear(bx, by, 2, 2)) continue;
      const cand = { pieceId, gridX: bx, gridY: by, id: 'tmp' };
      if (violates(occluder(cand))) continue;
      // spread: far from this district's other buildings; prefer yards away from the slot rows; tiny noise to break ties
      let score = rand() * 0.8;
      for (const o of placedBy[d]) score += Math.min(6, Math.hypot(o.gridX - bx, o.gridY - by)) * 0.7;
      if (SPR[pieceId].anchorY > 225) score += (bx + by) * 0.12;   // tall landmarks toward the front so they are not hidden behind their neighbours
      const edge = Math.min(bx - 7, 28 - bx, by - 7, 28 - by); score += Math.min(edge, 3) * 0.2;
      if (!best || score > best.score) best = { bx, by, score };
    }
    if (!best) { warn(`${d}: could not place ${pieceId}`); continue; }
    const b = { id: 'b' + (++bn), pieceId, gridX: best.bx, gridY: best.by, district: d };
    buildings.push(b); placedBy[d].push(b);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) occupied.set(K(best.bx + i, best.by + j), 'building');
    apply(occluder(b));
  }
}

/* ---------- props ---------- */
const props = [];
const apron = new Set();                            // tiles next to slots/gates stay clear so tower sprites and bars read
for (const s of SLOTS) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) apron.add(K(s.gridX + i, s.gridY + j));
for (const g of GATES) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { apron.add(K(g.in[0] + i, g.in[1] + j)); apron.add(K(g.out[0] + i, g.out[1] + j)); }
const nearBuilding = (x, y, d = 1) => { for (let i = -d; i <= d; i++) for (let j = -d; j <= d; j++) if (occupied.get(K(x + i, y + j)) === 'building' || corefoot.has(K(x + i, y + j))) return true; return false; };
const propTiles = new Set();
const interior = (x, y) => x > W0 && x < W1 && y > W0 && y < W1;
function placeProp(pieceId, x, y, opts = {}) {
  const k = K(x, y);
  if (!inb(x, y) || occupied.has(k) || pave.has(k) || laneTiles.has(k) || apron.has(k) || propTiles.has(k)) return false;
  if (opts.inside && !interior(x, y)) return false;
  const doorTiles = buildings.flatMap(b => [K(b.gridX, b.gridY + 2), K(b.gridX + 1, b.gridY + 2)]);
  if (doorTiles.includes(k)) return false;
  const p = { pieceId, gridX: x, gridY: y };
  const occ = occluder(p);
  if (violates(occ, { slot: 0.02, gate: 0.02, wall: 0.45, lane: 1 })) return false;
  props.push(p); propTiles.add(k); apply(occ); return true;
}
const streetAdj = (x, y) => pave.has(K(x + 1, y)) || pave.has(K(x - 1, y)) || pave.has(K(x, y + 1)) || pave.has(K(x, y - 1));
// lamps along the streets, every ~4 tiles, on the free tile beside the pavement
const lampTiles = [];
const lampCandidates = [];
for (let y = 5; y <= 30; y++) for (let x = 5; x <= 30; x++) if (!pave.has(K(x, y)) && streetAdj(x, y)) lampCandidates.push([x, y]);
lampCandidates.sort((a, b) => (a[0] + a[1] * 3.1) - (b[0] + b[1] * 3.1) || a[0] - b[0]);
for (const [x, y] of lampCandidates) {
  if (lampTiles.some(([lx, ly]) => Math.hypot(lx - x, ly - y) < 4.2)) continue;
  if ((x + y) % 2) continue;
  if (placeProp('prop_lamp', x, y)) lampTiles.push([x, y]);
}
// benches round the plaza and boulevards
for (const [x, y] of [[14, 16], [14, 19], [21, 16], [21, 19], [16, 14], [19, 14], [16, 21], [19, 21]]) placeProp('prop_bench', x, y);
// theme dressing
const themed = { 'd-ne': ['prop_stall', 'prop_stall', 'prop_crates', 'prop_postbox'], 'd-w': ['prop_barrels', 'prop_crates', 'prop_barrels', 'prop_crates'], 'd-se': ['prop_crates', 'prop_barrels', 'prop_signpost'], 'd-sw': ['prop_barrels', 'prop_barrels', 'prop_bench'], 'd-nw': ['prop_postbox', 'prop_flowerbed', 'prop_flowerbed', 'prop_bench'], 'd-e': ['prop_crates', 'prop_barrels', 'prop_signpost', 'prop_windsock'] };
for (const d of D_ORDER) for (const pid of themed[d]) {
  const cells = []; const r = DIST[d].rect;
  for (let y = r[1]; y < r[1] + r[3]; y++) for (let x = r[0]; x < r[0] + r[2]; x++) if (nearBuilding(x, y, 1) && streetAdj(x, y) && interior(x, y)) cells.push([x, y]);
  for (let tries = 0; tries < 40 && cells.length; tries++) { const [x, y] = cells[Math.floor(rand() * cells.length)]; if (placeProp(pid, x, y)) break; }
}
// trees and bushes in the yards: not touching streets, away from slot rows
for (const d of D_ORDER) {
  const r = DIST[d].rect; let want = 5, tries = 0;
  while (want > 0 && tries++ < 200) {
    const x = r[0] + Math.floor(rand() * r[2]), y = r[1] + Math.floor(rand() * r[3]);
    if (streetAdj(x, y) && rand() < 0.7) continue;
    if (propTiles.has(K(x + 1, y)) || propTiles.has(K(x, y + 1)) || propTiles.has(K(x - 1, y)) || propTiles.has(K(x, y - 1))) continue;
    if (placeProp(rand() < 0.75 ? 'prop_tree' : 'prop_bush', x, y, { inside: true })) want--;
  }
}
// gate signposts inside each gate (just off the approach)
for (const g of GATES) { const dx = g.axis === 'x' ? 1 : 0, dy = g.axis === 'x' ? 0 : 1; const x = g.in[0] + dx * 2, y = g.in[1] + dy * 2; if (!placeProp('prop_signpost', x, y)) { /* apron: ok to skip */ } }
// the outskirts: sparse, never on lanes, one tile off the wall, away from gate approaches
let outsk = 0;
for (let tries = 0; tries < 600 && outsk < 22; tries++) {
  const x = Math.floor(rand() * GRID), y = Math.floor(rand() * GRID);
  if (interior(x, y) || (x >= W0 && x <= W1 && y >= W0 && y <= W1)) continue;
  if (Math.min(x, y, GRID - 1 - x, GRID - 1 - y) < 0) continue;
  let near = false; for (const k of laneTiles) { const [lx, ly] = k.split(',').map(Number); if (Math.abs(lx - x) <= 1 && Math.abs(ly - y) <= 1) { near = true; break; } }
  if (near) continue;
  if (props.some(p => !interior(p.gridX, p.gridY) && Math.hypot(p.gridX - x, p.gridY - y) < 3.2)) continue;
  if (x >= W0 - 1 && x <= W1 + 1 && y >= W0 - 1 && y <= W1 + 1) continue;
  const pid = ['prop_tree', 'prop_tree', 'prop_bush', 'prop_bush', 'prop_crates', 'prop_barrels'][Math.floor(rand() * 6)];
  if (placeProp(pid, x, y)) outsk++;
}

/* ---------- ground: lawn everywhere, cobble aprons round buildings, lane track and wall base ---------- */
function runs(tilePred, x0, y0, x1, y1) {
  const out = [];
  for (let y = y0; y <= y1; y++) { let sx = null; for (let x = x0; x <= x1 + 1; x++) { const on = x <= x1 && tilePred(x, y); if (on && sx === null) sx = x; if (!on && sx !== null) { out.push([sx, y, x - sx, 1]); sx = null; } } }
  // merge identical vertical runs
  const merged = []; for (const r of out) { const m = merged.find(q => q[0] === r[0] && q[2] === r[2] && q[1] + q[3] === r[1]); if (m) m[3]++; else merged.push(r.slice()); }
  return merged;
}
const cobbleTile = (x, y) => interior(x, y) && !pave.has(K(x, y)) && (nearBuilding(x, y, 1) || corefoot.has(K(x, y)));
const GROUND = {
  base: 'ground_lawn',
  patches: [
    { pieceId: 'ground_cobble', rects: runs((x, y) => cobbleTile(x, y) || wallTiles.has(K(x, y)), 0, 0, GRID - 1, GRID - 1) },
    { pieceId: 'ground_cobble_b', rects: runs((x, y) => laneTiles.has(K(x, y)), 0, 0, GRID - 1, GRID - 1) }
  ]
};
for (const p of GROUND.patches) pieceCheck(p.pieceId, 'ground');

/* ---------- demo state: believable mid-game ---------- */
const TOWER_HP = { 1: 80, 2: 120, 3: 160 };
const DEMO_SPEC = {   // slot id → [type, level, hp fraction]
  's-nw1': ['gunner', 2, 1], 's-nw2': ['gatling', 1, 0.7], 's-nw3': ['tesla', 1, 1],
  's-ne1': ['cannon', 2, 0.55], 's-ne2': ['gatling', 2, 1], 's-ne4': ['searchlight', 1, 1],
  's-w1': ['gunner', 1, 1], 's-w2': ['gunner', 2, 0.4],
  's-e1': ['tesla', 2, 1], 's-e2': ['cannon', 1, 0.85], 's-e3': ['gunner', 1, 1],
  's-sw1': ['tesla', 2, 0.9], 's-sw2': ['cannon', 3, 1],
  's-se1': ['gatling', 3, 1], 's-se2': ['gunner', 2, 0.65], 's-se3': ['searchlight', 2, 1]
};
const demo = { defences: [], hp: {} };
const slotIds = new Set(SLOTS.map(s => s.id));
for (const [slot, [type, level, f]] of Object.entries(DEMO_SPEC)) {
  if (!slotIds.has(slot)) { warn(`demo: slot ${slot} does not exist (skipped)`); continue; }
  const maxHp = TOWER_HP[level];
  demo.defences.push({ slot, type, level, hp: Math.round(maxHp * f), maxHp });
}
const WALL_HP = { 'wall-n1': 0.8, 'wall-n2': 0.35, 'wall-e1': 0.6, 'wall-e2': 0.9, 'wall-s1': 0.55, 'wall-s3': 0.75, 'wall-w2': 0.25, 'wall-w1': 0.7 };
const wallIds = new Set(WALLS.map(w => w.id));
for (const [id, f] of Object.entries(WALL_HP)) if (wallIds.has(id)) demo.hp[id] = f; else warn(`demo: wall ${id} does not exist (skipped)`);
Object.assign(demo.hp, { 'gate-nw': 0.9, 'gate-ne': 1, 'gate-w': 0.4, 'gate-e': 0.95, 'gate-sw': 0.8, 'gate-se': 1 });   // gate-w is the low one
Object.entries(demo.hp).forEach(([id, f]) => { if (f < 0.2 && f > 0) warn(`demo hp ${id}`); });

/* ---------- assemble ---------- */
const towerNames = names && names.towers ? names.towers : null;
const town = {
  meta: { name: townName, gridW: GRID, gridH: GRID, tileW: 64, tileH: 32, seed: SEED, ground: 'ground_cobble', groundOutside: 'ground_lawn', wall: { x0: W0, y0: W0, x1: W1, y1: W1 }, namesFrom: usingNames ? 'data/names.json' : 'placeholders' },
  core: CORE,
  districts: D_ORDER.map(id => ({ id, name: distName(id), rects: [DIST[id].rect], color: DIST[id].color })),
  streets: STREETS,
  buildings,
  props,
  lanes: LANES,
  walls: WALLS,
  gates: GATES.map(({ id, district, axis, gridX, gridY }) => ({ id, district, axis, gridX, gridY, maxHp: 300 })),
  slots: SLOTS,
  ground: GROUND,
  demo
};

/* ---------- validation (CONTRACTS-v0.2 §3, plus extra sanity) ---------- */
function validate() {
  // ids exist
  pieceCheck(town.core.pieceId, 'core'); town.buildings.forEach(b => pieceCheck(b.pieceId, b.id)); town.props.forEach(p => pieceCheck(p.pieceId, 'prop'));
  for (const s of town.streets) if (s.type !== 'pavement' && s.type !== 'rail') fail('bad street type ' + s.type);
  if (!MANIFEST.autotile.pavement) fail('manifest has no pavement autotile');
  // unique ids
  const ids = new Map();
  for (const list of [town.districts, town.buildings, town.lanes, town.walls, town.gates, town.slots]) for (const o of list) { if (ids.has(o.id)) fail('duplicate id ' + o.id); ids.set(o.id, 1); }
  if (town.districts.length < 4 || town.districts.length > 6) fail('need 4-6 districts');
  const isGateOrWall = new Map();
  // overlaps: every tile claimed once among buildings(2x2)+core+props+slots+gates+walls+lanes; pavement may not sit under any solid
  const owner = new Map(); const claim = (x, y, what) => { const k = K(x, y); if (!inb(x, y)) { fail(`${what} out of bounds at ${k}`); return; } if (owner.has(k)) fail(`overlap at ${k}: ${what} vs ${owner.get(k)}`); else owner.set(k, what); };
  for (const dx of [0, 1]) for (const dy of [0, 1]) claim(CORE.gridX + dx, CORE.gridY + dy, 'core');
  for (const b of town.buildings) for (const dx of [0, 1]) for (const dy of [0, 1]) claim(b.gridX + dx, b.gridY + dy, b.id);
  for (const p of town.props) claim(p.gridX, p.gridY, 'prop ' + p.pieceId);
  for (const s of town.slots) claim(s.gridX, s.gridY, s.id);
  for (const g of town.gates) claim(g.gridX, g.gridY, g.id);
  // walls: every ring tile covered exactly once by a wall segment or a gate
  const wallCover = new Map();
  for (const w of town.walls) for (let i = 0; i < w.length; i++) { const x = w.gridX + (w.axis === 'x' ? i : 0), y = w.gridY + (w.axis === 'y' ? i : 0); const k = K(x, y); if (wallCover.has(k)) fail(`wall overlap ${k}`); wallCover.set(k, w.id); claim(x, y, w.id); }
  for (const k of wallTiles) if (!wallCover.has(k) && !gateAt.has(k)) fail('wall ring gap at ' + k);
  for (const k of wallCover.keys()) if (!wallTiles.has(k)) fail('wall tile off the ring ' + k);
  // pavement not under solids
  for (const k of pave) { const o = owner.get(k); if (o && !/^wall|^gate/.test(o) && o !== 'core') fail(`pavement under ${o} at ${k}`); if (o && /^(wall|gate)/.test(o)) fail(`pavement under ${o} at ${k}`); }
  for (const k of pave) { const [x, y] = k.split(',').map(Number); if (!inb(x, y)) fail('pavement out of bounds ' + k); if (!interior(x, y)) fail('pavement outside the wall at ' + k); }
  // gates: one per district, on the ring, outside tile is the end of its lane
  for (const d of town.districts) { const n = town.gates.filter(g => g.district === d.id).length; if (n !== 1) fail(`${d.id} has ${n} gates (need exactly 1)`); if (!town.lanes.some(l => l.district === d.id)) fail(`${d.id} has no lane`); }
  for (const g of town.gates) if (!wallTiles.has(K(g.gridX, g.gridY))) fail(`${g.id} not on the wall ring`);
  // lanes outside the wall only, edge → gate, connected, never on buildings
  for (const l of town.lanes) {
    const g = town.gates.find(q => q.id === l.target); if (!g) { fail(`${l.id}: no gate ${l.target}`); continue; }
    if (g.district !== l.district) fail(`${l.id} district differs from its gate`);
    const t = expand(l.path); if (!t.length) continue;
    const first = t[0], last = t[t.length - 1];
    if (!(first[0] === 0 || first[1] === 0 || first[0] === GRID - 1 || first[1] === GRID - 1)) fail(`${l.id} does not start on the map edge`);
    const spec = GATES.find(q => q.id === g.id); if (last[0] !== spec.out[0] || last[1] !== spec.out[1]) fail(`${l.id} does not end on the tile outside ${g.id}`);
    if (Math.abs(last[0] - g.gridX) + Math.abs(last[1] - g.gridY) !== 1) fail(`${l.id} last tile not adjacent to ${g.id}`);
    for (const [x, y] of t) { if (x >= W0 && x <= W1 && y >= W0 && y <= W1) fail(`${l.id} enters the walled area at ${x},${y}`); if (owner.has(K(x, y)) && !/^prop /.test(owner.get(K(x, y)))) fail(`${l.id} crosses ${owner.get(K(x, y))} at ${x},${y}`); if (owner.get(K(x, y))?.startsWith('prop ')) fail(`${l.id} blocked by a prop at ${x},${y}`); }
  }
  // lanes must not touch each other
  const seen = new Map(); for (const l of town.lanes) for (const [x, y] of expand(l.path)) { const k = K(x, y); if (seen.has(k) && seen.get(k) !== l.id) fail(`lanes ${seen.get(k)} and ${l.id} share ${k}`); seen.set(k, l.id); }
  // slots: inside the wall, 2-4 per district, gate within 5 tiles, not on pavement
  for (const d of town.districts) {
    const ss = town.slots.filter(s => s.district === d.id); if (ss.length < 2 || ss.length > 4) fail(`${d.id}: ${ss.length} slots (need 2-4)`);
    const g = town.gates.find(q => q.district === d.id);
    for (const s of ss) { const dist = Math.hypot(s.gridX - g.gridX, s.gridY - g.gridY); if (dist > 5) fail(`${s.id} is ${dist.toFixed(1)} tiles from ${g.id} (max 5)`); }
    if (!ss.some(s => Math.hypot(s.gridX - g.gridX, s.gridY - g.gridY) <= 5)) fail(`${g.id} has no slot in range`);
  }
  for (const s of town.slots) { if (districtAt(s.gridX, s.gridY) !== s.district) fail(`${s.id} is outside ${s.district}`); if (!(s.gridX === W0 + 1 || s.gridX === W1 - 1 || s.gridY === W0 + 1 || s.gridY === W1 - 1)) fail(`${s.id} is not just inside the wall`); if (pave.has(K(s.gridX, s.gridY))) fail(`${s.id} on pavement`); if (!streetAdj(s.gridX, s.gridY)) fail(`${s.id} has no street beside it for crew`); }
  // buildings: each in its district, door faces pavement, gap between buildings
  for (const b of town.buildings) {
    if (districtAt(b.gridX, b.gridY) !== b.district || districtAt(b.gridX + 1, b.gridY + 1) !== b.district) fail(`${b.id} not inside ${b.district}`);
    if (!doorOk(b.gridX, b.gridY)) fail(`${b.id} door does not face a street`);
    if (b.gridX <= W0 + 2 || b.gridY <= W0 + 2 || b.gridX + 1 >= W1 - 2 || b.gridY + 1 >= W1 - 2) fail(`${b.id} too close to the wall`);
  }
  // reachability: pavement flood fill from the core plaza reaches every district's gate approach, every door and every slot
  const q = []; const reach = new Set();
  for (const k of corefoot) { const [x, y] = k.split(',').map(Number); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = K(x + dx, y + dy); if (pave.has(n) && !reach.has(n)) { reach.add(n); q.push(n); } } }
  while (q.length) { const [x, y] = q.pop().split(',').map(Number); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = K(x + dx, y + dy); if (pave.has(n) && !reach.has(n)) { reach.add(n); q.push(n); } } }
  for (const k of pave) if (!reach.has(k)) fail(`pavement tile ${k} is cut off from the core`);
  for (const g of GATES) if (!reach.has(K(...g.in))) fail(`${g.id}: approach ${g.in} not reachable from the core`);
  for (const d of town.districts) if (![...reach].some(k => districtAt(...k.split(',').map(Number)) === d.id)) fail(`${d.id} not reachable from the core`);
  // demo
  const slotMap = new Map(town.slots.map(s => [s.id, s]));
  for (const df of town.demo.defences) { const s = slotMap.get(df.slot); if (!s) fail(`demo: unknown slot ${df.slot}`); else if (!s.allowed.includes(df.type)) fail(`demo: ${df.type} not allowed in ${df.slot}`); if (![1, 2, 3].includes(df.level)) fail('demo level'); if (!(df.hp > 0 && df.hp <= df.maxHp)) fail('demo hp ' + df.slot); }
  if (new Set(town.demo.defences.map(d => d.slot)).size !== town.demo.defences.length) fail('demo: slot used twice');
  const types = new Set(town.demo.defences.map(d => d.type)); if (types.size < 5) warn('demo uses only ' + types.size + ' tower types');
  const okIds = new Set([...town.walls.map(w => w.id), ...town.gates.map(g => g.id)]);
  for (const [id, f] of Object.entries(town.demo.hp)) { if (!okIds.has(id)) fail('demo hp for unknown id ' + id); if (!(f >= 0 && f <= 1)) fail('demo hp fraction ' + id); }
  // visibility: slots/gates fully clear, walls mostly
  const vis = { slot: [], gate: [], wall: [], lane: [] };
  for (const t of TARGETS) vis[t.kind].push(frac(t));
  for (const t of TARGETS) { const f = frac(t); if (t.kind === 'slot' && f > 0.06) fail(`slot ${t.id} is ${(f * 100).toFixed(0)}% covered by a building/prop`); if (t.kind === 'gate' && f > 0.06) fail(`${t.id} is ${(f * 100).toFixed(0)}% covered by a building/prop`); if (t.kind === 'wall' && f > 0.5) fail(`wall tile ${t.id} ${(f * 100).toFixed(0)}% hidden`); }
  const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;
  return { reach: reach.size, vis: Object.fromEntries(Object.entries(vis).map(([k, a]) => [k, { n: a.length, avgHidden: +(avg(a) * 100).toFixed(1), maxHidden: +(Math.max(0, ...a) * 100).toFixed(0), over25: a.filter(v => v > 0.25).length }])) };
}
const report = validate();

/* ---------- ASCII map + docs ---------- */
function ascii() {
  const g = Array.from({ length: GRID }, () => Array(GRID).fill(' '));
  for (const k of laneTiles) { const [x, y] = k.split(',').map(Number); g[y][x] = ':'; }
  for (const k of pave) { const [x, y] = k.split(',').map(Number); g[y][x] = '='; }
  for (const k of wallTiles) { const [x, y] = k.split(',').map(Number); g[y][x] = '#'; }
  for (const gt of town.gates) g[gt.gridY][gt.gridX] = 'G';
  for (const s of town.slots) g[s.gridY][s.gridX] = 'S';
  for (const b of town.buildings) { const ch = String(D_ORDER.indexOf(b.district) + 1); for (const dx of [0, 1]) for (const dy of [0, 1]) g[b.gridY + dy][b.gridX + dx] = ch; }
  for (const k of corefoot) { const [x, y] = k.split(',').map(Number); g[y][x] = 'H'; }
  for (const p of town.props) { const [x, y] = [p.gridX, p.gridY]; g[y][x] = p.pieceId === 'prop_lamp' ? 'l' : /tree|bush/.test(p.pieceId) ? 't' : 'o'; }
  return g;
}
function docs() {
  const g = ascii(), L = [];
  L.push('# Town layout — ' + townName + ' (generated)', '', 'Generated by `tools/build-town.mjs` → `data/town.json` / `data/town.js` (`window.STUDY_TOWN`). Do not edit by hand; edit the script and re-run `node tools/build-town.mjs`.', '', `Grid ${GRID}×${GRID}, wall ring x/y ${W0}..${W1}, ${town.districts.length} districts, ${town.buildings.length} kit buildings + the clock tower core, ${town.props.length} props, ${town.walls.length} wall segments, ${town.gates.length} gates, ${town.slots.length} tower slots, ${town.lanes.length} lanes. Names: ${town.meta.namesFrom}.`, '');
  L.push('## Conventions', '', '- Tile (x, y); screen: x grows down-right, y grows down-left. North = top-right of the screen (y small), west = top-left (x small). Doors face +y (south-west on screen).', '- The N and W walls are the *back* walls in the isometric view (drawn first, easiest to hide); S and E are the *front* walls.', '- `ground`: `base` = lawn everywhere; `patches` (cobble round buildings and the wall base, flagged lane track) override it. Optional for consumers; `meta.ground` is the base piece.', '- Lanes lie entirely outside the wall ring, run edge → tile just outside the gate, and are the only places enemies walk.', '- Slots sit on the row/column just inside the wall (x or y = 5 / 30), within 5 tiles of their gate, next to the ring road (crew access).', '- The placer rejects any building/prop whose real sprite silhouette would cover a slot or gate, or hide > 45% of a wall tile (see visibility below).', '');
  L.push('## ASCII map', '', '`#` wall  `G` gate  `S` tower slot  `=` pavement  `:` enemy lane  `H` clock tower (core)  `1`–`6` buildings by district  `l` lamp  `t` tree/bush  `o` other prop', '', '```', '     ' + Array.from({ length: GRID }, (_, i) => i % 10 === 0 ? String(Math.floor(i / 10)) : ' ').join(''), '     ' + Array.from({ length: GRID }, (_, i) => i % 10).join(''));
  g.forEach((row, y) => L.push(String(y).padStart(3) + '  ' + row.join('')));
  L.push('```', '');
  L.push('## Districts', '', '| # | id | name | rect [x,y,w,h] | buildings | gate | slots |', '|---|---|---|---|---|---|---|');
  D_ORDER.forEach((d, i) => { const dd = town.districts.find(x => x.id === d); L.push(`| ${i + 1} | ${d} | ${dd.name} | ${JSON.stringify(dd.rects[0])} | ${town.buildings.filter(b => b.district === d).map(b => b.pieceId.replace('bld_', '')).join(', ')} | ${town.gates.find(x => x.district === d).id} | ${town.slots.filter(s => s.district === d).map(s => s.id).join(', ')} |`); });
  L.push('', 'Core: `hall` = `bld_clocktower` at (17,17) 2×2, on the plaza (15..20, 15..20). Streets: ring road (6/29), avenues y=11/14/21/24, boulevard x=17..18, gate streets x=11/24 (N,S), y=17 (W), y=18 (E).', '');
  L.push('## Gates', '', '| id | district | axis | tile | maxHp | outside tile | demo hp |', '|---|---|---|---|---|---|---|');
  for (const gt of town.gates) { const sp = GATES.find(x => x.id === gt.id); L.push(`| ${gt.id} | ${gt.district} | ${gt.axis} | (${gt.gridX},${gt.gridY}) | ${gt.maxHp} | (${sp.out}) | ${town.demo.hp[gt.id]} |`); }
  L.push('', '## Tower slots', '', '| id | district | tile | gate dist | demo |', '|---|---|---|---|---|');
  for (const s of town.slots) { const gt = town.gates.find(x => x.district === s.district); const df = town.demo.defences.find(x => x.slot === s.id); L.push(`| ${s.id} | ${s.district} | (${s.gridX},${s.gridY}) | ${Math.hypot(s.gridX - gt.gridX, s.gridY - gt.gridY).toFixed(1)} | ${df ? `${df.type} L${df.level} ${df.hp}/${df.maxHp}` : '(empty)'} |`); }
  L.push('', '## Lanes (outside the wall)', '', '| id | district | path | target | tiles |', '|---|---|---|---|---|');
  for (const l of town.lanes) L.push(`| ${l.id} | ${l.district} | ${JSON.stringify(l.path)} | ${l.target} | ${expand(l.path).length} |`);
  L.push('', '## Wall segments', '', '| id | district | axis | from | length | demo hp |', '|---|---|---|---|---|---|');
  for (const w of town.walls) L.push(`| ${w.id} | ${w.district} | ${w.axis} | (${w.gridX},${w.gridY}) | ${w.length} | ${town.demo.hp[w.id] ?? 1} |`);
  L.push('', '## Visibility check (pixel-accurate against the kit silhouettes)', '', 'Share of each marker box (slot 36×58 px, gate 60×80, wall tile 56×48, lane tile 24×40 around the ground point) covered by a building/prop drawn in front of it.', '', '| kind | n | avg hidden % | max hidden % | > 25% |', '|---|---|---|---|---|');
  for (const [k, v] of Object.entries(report.vis)) L.push(`| ${k} | ${v.n} | ${v.avgHidden} | ${v.maxHidden} | ${v.over25} |`);
  if (warnings.length) L.push('', '## Warnings', '', ...warnings.map(w => '- ' + w));
  return L.map(line => line.trimEnd()).join('\n') + '\n';
}

/* ---------- write ---------- */
if (errors.length) {
  console.error(`\nbuild-town: ${errors.length} validation error(s)`); [...new Set(errors)].slice(0, 60).forEach(e => console.error('  ✗ ' + e)); if (errors.length > 60) console.error(`  … ${errors.length - 60} more`);
  if (warnings.length) console.error('warnings:\n  ' + warnings.join('\n  '));
  process.exit(1);
}
fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true }); fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
const json = JSON.stringify(town);
fs.writeFileSync(path.join(ROOT, 'data/town.json'), JSON.stringify(town, null, 1) + '\n');
fs.writeFileSync(path.join(ROOT, 'data/town.js'), '/* generated by tools/build-town.mjs — do not edit */\nglobalThis.STUDY_TOWN = ' + json + ';\n');
fs.writeFileSync(path.join(ROOT, 'docs/TOWN.md'), docs());
console.log(`build-town OK — ${town.districts.length} districts, ${town.buildings.length}+1 buildings, ${town.props.length} props, ${town.walls.length} walls, ${town.gates.length} gates, ${town.slots.length} slots, ${town.lanes.length} lanes (names: ${town.meta.namesFrom})`);
console.log('pavement tiles reachable from the core: ' + report.reach);
console.log('visibility (hidden %):', JSON.stringify(report.vis));
if (warnings.length) console.log('warnings:\n  ' + warnings.join('\n  '));
