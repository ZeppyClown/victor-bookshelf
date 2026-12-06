/* Study.isoatlas — loads and merges the iso sprite atlases (CONTRACTS-v0.2 §4, §5) and draws sprites by id.
   Sources: window.ATLAS_MANIFEST (portfolio kit, image `atlas`, anchors anchorX/anchorY), window.STUDY_ATLAS_SIEGE
   and window.STUDY_ATLAS_HORDE (image `image`, anchors ax/ay). Image URLs resolve relative to the manifest's own
   <script src>, so the page works from file:// and under any base path.
   draw(ctx, id, x, y, scale, frame, flip): anchor on (x, y) backing px. Whole-number scales use exact
   nearest-neighbour blits; other scales (< 1 in the defence view) draw cached, smoothed pre-scaled copies.
   Unknown ids (or atlases that have not loaded) draw a labelled placeholder block and warn once. */
(function () {
  'use strict';
  const Study = window.Study = window.Study || {};
  const SOURCES = [
    { name: 'KIT', global: 'ATLAS_MANIFEST', script: /\/manifest\.js(\?|#|$)/, fallback: '../../portfolio/assets/atlas/' },
    { name: 'SIEGE', global: 'STUDY_ATLAS_SIEGE', script: /\/atlas\/siege\.js(\?|#|$)/, fallback: '../assets/atlas/' },
    { name: 'HORDE', global: 'STUDY_ATLAS_HORDE', script: /\/atlas\/horde\.js(\?|#|$)/, fallback: '../assets/atlas/' }
  ];
  const here = (document.currentScript && document.currentScript.src) || location.href;
  const entries = {};            // id -> { s (normalised sprite), img, flip }
  const loaded = {};             // source name -> { manifest, img }
  const warned = new Set();
  const scaled = new Map();      // scale -> Map(id -> { canvas, w, h, ax, ay })
  let pending = null;

  function baseFor(src) {
    for (const el of document.scripts) if (el.src && src.script.test(el.src)) return new URL('.', el.src).href;
    return new URL(src.fallback, here).href;
  }

  function loadImage(url) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => { console.warn('[isoatlas] could not load ' + url); resolve(img); };
      img.src = url;
    });
  }

  function normalise(id, s) {
    const o = Object.assign({}, s);
    if (o.ax == null) o.ax = o.anchorX != null ? o.anchorX : (o.w || 0) / 2;
    if (o.ay == null) o.ay = o.anchorY != null ? o.anchorY : (o.h || 0);
    o.frames = Math.max(1, o.frames || 1); o.frameMs = o.frameMs || 0;
    return o;
  }

  function register(name, manifest, img) {
    loaded[name] = { manifest, img };
    const sprites = manifest.sprites || {};
    for (const id of Object.keys(sprites)) entries[id] = { s: normalise(id, sprites[id]), img, flip: false, src: name };
    // aliases / mirrored copies that carry no pixels of their own point at another id
    for (const id of Object.keys(sprites)) {
      const s = sprites[id], target = s.flipOf || s.aliasOf || s.alias;
      if (target && s.w == null) { entries[id].ref = target; entries[id].flip = !!s.flipOf; }
    }
    scaled.clear(); tops.clear();   // register() only runs after load(), once this whole file has run
  }

  // Loads every manifest that has been published so far (call again later to pick up late arrivals).
  function load() {
    const jobs = [];
    for (const src of SOURCES) {
      const m = window[src.global];
      if (!m || loaded[src.name] && loaded[src.name].manifest === m) continue;
      const url = new URL(m.image || m.atlas || '', baseFor(src)).href;
      jobs.push(loadImage(url).then(img => ({ src, m, img })));
    }
    // register in SOURCES order whatever order the images finish in, so a later atlas (siege, horde) always wins an id clash
    pending = Promise.all(jobs).then(done => { done.forEach(j => register(j.src.name, j.m, j.img)); return api; });
    return pending;
  }

  function resolve(id) {
    let e = entries[id], flip = false, guard = 0;
    while (e && e.ref && guard++ < 4) { flip = flip !== e.flip; e = entries[e.ref]; }
    if (!e || e.s.w == null) return null;
    return { e, flip };
  }

  const frameAt = (id, tMs) => {
    const r = resolve(id), s = r && r.e.s;
    return s && s.frames > 1 && s.frameMs > 0 ? Math.floor(tMs / s.frameMs) % s.frames : 0;
  };

  // ---- placeholders: a flat-shaded block on the tile so layout is readable while art is missing ----
  function placeholder(ctx, id, x, y, scale) {
    if (!warned.has(id)) { warned.add(id); console.warn('[isoatlas] no sprite for "' + id + '" (placeholder drawn)'); }
    const kind = /^(wl_|gt_)/.test(id) ? 'wall' : /^tw_/.test(id) ? 'tower' : /^(hz_|hr_)/.test(id) ? 'unit' : /^(fx_|pj_)/.test(id) ? 'fx' : 'box';
    const state = /breached/.test(id) ? 0 : /damaged/.test(id) ? 1 : 2;
    const hw = (kind === 'tower' ? 22 : kind === 'unit' ? 8 : kind === 'fx' ? 6 : 30) * scale, hh = hw / 2;
    const ht = (kind === 'tower' ? 56 : kind === 'wall' ? (state === 0 ? 8 : 30) : kind === 'unit' ? 30 : kind === 'fx' ? 6 : 48) * scale;
    const pal = kind === 'wall' ? [['#8a7b66', '#6f6150', '#554a3c'], ['#9c6f4a', '#7a5538', '#5e422c'], ['#5a4036', '#47322b', '#35261f']][2 - state]
      : kind === 'tower' ? ['#c99a4b', '#a97c37', '#80592a'] : kind === 'unit' ? ['#9bb08a', '#7d9470', '#5f7554'] : ['#ff5ad9', '#d23cb4', '#a02a8a'];
    x = Math.round(x); y = Math.round(y);
    ctx.save();
    ctx.lineWidth = Math.max(1, Math.round(scale)); ctx.strokeStyle = '#1b1510';
    const face = (pts, c) => { ctx.fillStyle = c; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill(); ctx.stroke(); };
    face([[x - hw, y], [x, y + hh], [x, y + hh - ht], [x - hw, y - ht]], pal[1]);
    face([[x + hw, y], [x, y + hh], [x, y + hh - ht], [x + hw, y - ht]], pal[2]);
    face([[x, y - hh - ht], [x + hw, y - ht], [x, y + hh - ht], [x - hw, y - ht]], pal[0]);
    ctx.restore();
    return false;
  }
  const placeholderRect = (id, x, y, scale) => {
    const w = 64 * scale; return { x: Math.round(x - w / 2), y: Math.round(y - 70 * scale), w, h: 90 * scale };
  };

  // Pre-scaled copy (all frames in one strip) for non-whole scales. Smoothed, whole-pixel anchor.
  function scaledEntry(id, e, scale) {
    let bucket = scaled.get(scale);
    if (!bucket) { if (scaled.size > 5) scaled.delete(scaled.keys().next().value); bucket = new Map(); scaled.set(scale, bucket); }
    let c = bucket.get(id);
    if (!c) {
      const s = e.s, dw = Math.max(1, Math.round(s.w * scale)), dh = Math.max(1, Math.round(s.h * scale));
      const cv = document.createElement('canvas'); cv.width = dw * s.frames; cv.height = dh;
      const g = cv.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      for (let f = 0; f < s.frames; f++) g.drawImage(e.img, s.x + f * s.w, s.y, s.w, s.h, f * dw, 0, dw, dh);
      c = { canvas: cv, w: dw, h: dh, ax: Math.round(s.ax * scale), ay: Math.round(s.ay * scale) };
      bucket.set(id, c);
    }
    return c;
  }

  // Destination rectangle (backing px) of a sprite whose anchor sits on (x, y); used for culling.
  function rect(id, x, y, scale) {
    const r = resolve(id);
    if (!r || !r.e.img.naturalWidth) return placeholderRect(id, x, y, scale);
    const s = r.e.s;
    if (scale === Math.round(scale)) {
      return { x: Math.round(x) - Math.round(s.ax * scale), y: Math.round(y) - Math.round(s.ay * scale), w: s.w * scale, h: s.h * scale };
    }
    const c = scaledEntry(id, r.e, scale);
    return { x: Math.round(x) - c.ax, y: Math.round(y) - c.ay, w: c.w, h: c.h };
  }

  function draw(ctx, id, x, y, scale = 1, frame = 0, flip = false) {
    const r = resolve(id);
    if (!r || !r.e.img.complete || !r.e.img.naturalWidth) return placeholder(ctx, id, x, y, scale);
    const e = r.e, s = e.s, f = ((Math.floor(frame) % s.frames) + s.frames) % s.frames, mirror = r.flip !== !!flip;
    x = Math.round(x); y = Math.round(y);
    let img, sx, sy, sw, sh, dw, dh, ax, ay;
    if (scale === Math.round(scale)) {
      img = e.img; sx = s.x + f * s.w; sy = s.y; sw = s.w; sh = s.h; dw = s.w * scale; dh = s.h * scale;
      ax = Math.round(s.ax * scale); ay = Math.round(s.ay * scale);
    } else {
      const c = scaledEntry(id, e, scale);
      img = c.canvas; sx = f * c.w; sy = 0; sw = c.w; sh = c.h; dw = c.w; dh = c.h; ax = c.ax; ay = c.ay;
    }
    if (!mirror) { ctx.drawImage(img, sx, sy, sw, sh, x - ax, y - ay, dw, dh); return true; }
    ctx.save(); ctx.translate(x, y); ctx.scale(-1, 1);
    ctx.drawImage(img, sx, sy, sw, sh, -ax, -ay, dw, dh);
    ctx.restore();
    return true;
  }

  // Opaque top of a sprite (frame 0), in sprite px above its anchor: lets health bars sit just over the art instead
  // of over the transparent top of a tall cell. Needs pixel access; from file:// the image is cross-origin (tainted),
  // so this returns null there and callers fall back to their own table.
  const tops = new Map(), tainted = new Set();
  function top(id) {
    if (tops.has(id)) return tops.get(id);
    const r = resolve(id);
    if (!r || !r.e.img.naturalWidth || tainted.has(r.e.img)) return null;
    const s = r.e.s;
    let val = null;
    try {
      const c = document.createElement('canvas'); c.width = s.w; c.height = s.h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(r.e.img, s.x, s.y, s.w, s.h, 0, 0, s.w, s.h);
      const d = g.getImageData(0, 0, s.w, s.h).data;
      for (let y = 0; y < s.h && val == null; y++) for (let x = 0; x < s.w; x++) if (d[(y * s.w + x) * 4 + 3] > 24) { val = s.ay - y; break; }
    } catch (e) { tainted.add(r.e.img); return null; }
    tops.set(id, val);
    return val;
  }

  const api = {
    load, draw, rect, frameAt, resolve, top,
    has: id => !!resolve(id),
    sprite: id => { const r = resolve(id); return r ? r.e.s : null; },
    ready: () => Object.keys(loaded).length > 0,
    sources: () => Object.keys(loaded),
    manifest: name => (loaded[name] || {}).manifest || null,
    get kit() { return (loaded.KIT || {}).manifest || window.ATLAS_MANIFEST || null; },
    image: name => (loaded[name] || {}).img || null
  };
  Study.isoatlas = api;
}());
