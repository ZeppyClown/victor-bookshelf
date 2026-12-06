/* Mayor's map (agent M): Study.mayor = { mount(el, getState), setState(state), show(on) }.
   A hand-inked paper map of window.STUDY_TOWN (CONTRACTS-v0.2 §3, §5), drawn as one SVG so it stays crisp at
   any size. Everything wobbly is seeded from ids, so the same town always gets the same drawing.
   Health comes from state.siege (or state.town) .{hp, defences} when present, else from STUDY_TOWN.demo. */
(function () {
  'use strict';
  const Study = window.Study = window.Study || {};
  const S = 24;                                   // svg units per grid tile
  const INK = '#2b211d', INK_SOFT = '#5a4a40', RED = '#a8322e', PAPER = '#ece1cb', PAPER_HI = '#f6efe0';
  const reduced = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const TYPES = {
    gunner:      { label: 'Gunner post',    color: '#86a275' },
    gatling:     { label: 'Gatling turret', color: '#e07a43' },
    cannon:      { label: 'Steam cannon',   color: '#a98563' },
    tesla:       { label: 'Tesla coil',     color: '#3f9aa1' },
    searchlight: { label: 'Searchlight',    color: '#e8c25a' }
  };
  const FONT_TITLE = "Copperplate, 'Copperplate Gothic Light', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif";
  const FONT_HAND = "Noteworthy, 'Bradley Hand', 'Segoe Print', 'Chalkboard SE', 'Comic Sans MS', cursive";

  /* ------------------------------------------------------------------ small helpers */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const u = v => Math.round(v * S * 10) / 10;     // tiles -> svg units, 0.1 precision
  const clamp01 = v => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1));
  const pct = f => Math.round(clamp01(f) * 100) + '%';
  function hash(str) { let h = 2166136261 >>> 0; str = String(str); for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) {
    let a = (typeof seed === 'number' ? seed : hash(seed)) >>> 0 || 1;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const hpColor = f => (f > 0.5 ? '#6f8f5f' : f > 0.25 ? '#d29a2c' : RED);

  /* A hand-drawn line: resample the polyline and push each point sideways by smooth seeded noise. */
  function wobble(pts, seed, opt) {
    opt = opt || {};
    const amp = opt.amp == null ? 0.06 : opt.amp, step = opt.step || 0.5, closed = !!opt.closed;
    const r = rng(seed), f1 = 0.9 + r() * 0.7, f2 = 2.3 + r() * 1.4, p1 = r() * 6.283, p2 = r() * 6.283;
    const noise = s => amp * (Math.sin(s * f1 + p1) * 0.65 + Math.sin(s * f2 + p2) * 0.35);
    const out = [], n = pts.length, segs = closed ? n : n - 1;
    let s = 0;
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1e-6;
      const nx = -dy / len, ny = dx / len, k = Math.max(1, Math.ceil(len / step));
      for (let j = 0; j < k; j++) { const t = j / k, o = noise(s + len * t); out.push([a[0] + dx * t + nx * o, a[1] + dy * t + ny * o]); }
      s += len;
    }
    if (!closed && n) {
      const a = pts[n - 2] || pts[n - 1], b = pts[n - 1], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      const o = noise(s); out.push([b[0] - dy / len * o, b[1] + dx / len * o]);
    }
    return out;
  }
  /* Smooth through midpoints with quadratic curves (corners round off a little, like a pen would). */
  function pathD(pts, closed) {
    const P = p => u(p[0]) + ' ' + u(p[1]), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = pts.length;
    if (n < 2) return '';
    if (n === 2) return `M${P(pts[0])}L${P(pts[1])}`;
    if (closed) {
      let d = `M${P(mid(pts[n - 1], pts[0]))}`;
      for (let i = 0; i < n; i++) d += `Q${P(pts[i])} ${P(mid(pts[i], pts[(i + 1) % n]))}`;
      return d + 'Z';
    }
    let d = `M${P(pts[0])}L${P(mid(pts[0], pts[1]))}`;
    for (let i = 1; i < n - 1; i++) d += `Q${P(pts[i])} ${P(mid(pts[i], pts[i + 1]))}`;
    return d + `L${P(pts[n - 1])}`;
  }
  const wpath = (pts, seed, opt) => pathD(wobble(pts, seed, opt), opt && opt.closed);
  const rectPts = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  /* An inked stroke drawn twice (a firm pass and a faint second pass), like a dip pen going over a line. */
  function inked(pts, seed, w, opt) {
    opt = opt || {};
    const col = opt.color || INK, cls = opt.cls ? ` class="${opt.cls}"` : '', closed = !!opt.closed, amp = opt.amp == null ? 0.06 : opt.amp;
    const fill = opt.fill || 'none';
    let s = `<path${cls} d="${wpath(pts, seed, { amp, closed, step: opt.step })}" fill="${fill}" stroke="${col}" stroke-width="${u(w)}" stroke-linecap="round" stroke-linejoin="round"${opt.dash ? ` stroke-dasharray="${opt.dash}"` : ''}/>`;
    if (opt.ghost !== false) s += `<path d="${wpath(pts, seed + ':g', { amp: amp * 1.6, closed, step: opt.step })}" fill="none" stroke="${col}" stroke-width="${u(w * 0.45)}" stroke-linecap="round" opacity=".45"${opt.dash ? ` stroke-dasharray="${opt.dash}"` : ''}/>`;
    return s;
  }

  /* ------------------------------------------------------------------ the town, read once */
  function sprites() { const m = window.ATLAS_MANIFEST; return (m && m.sprites) || {}; }
  function foot(item, fb) {
    const sp = sprites()[item.pieceId] || {};
    return { w: item.footprintW || sp.footprintW || fb, h: item.footprintH || sp.footprintH || fb };
  }
  const PLACEHOLDER = /^(district|placeholder|d-|ward \d|zone)/i;

  function model(town) {
    const meta = town.meta || {}, W = meta.gridW || 36, H = meta.gridH || 36;
    const names = window.STUDY_NAMES || {};
    const core = town.core || { gridX: Math.floor(W / 2) - 1, gridY: Math.floor(H / 2) - 1 };
    const cf = foot(core, 2), cx = core.gridX + cf.w / 2, cy = core.gridY + cf.h / 2;
    const districts = (town.districts || []).map((d, i) => {
      const nm = (!d.name || PLACEHOLDER.test(d.name)) && names.districts && names.districts[i] ? names.districts[i] : (d.name || names.districts && names.districts[i] || `District ${i + 1}`);
      const cells = new Set();
      (d.rects || []).forEach(([x, y, w, h]) => { for (let a = x; a < x + w; a++) for (let b = y; b < y + h; b++) cells.add(a + ',' + b); });
      return Object.assign({}, d, { name: nm, cells, color: d.color || '#b08d57' });
    });
    const byId = {}; districts.forEach(d => { byId[d.id] = d; });
    const outward = (axis, gx, gy) => axis === 'x' ? [0, (gy + 0.5) < cy ? -1 : 1] : [(gx + 0.5) < cx ? -1 : 1, 0];
    const walls = (town.walls || []).map(w => {
      const len = w.length || 1, along = w.axis === 'x' ? [1, 0] : [0, 1];
      const a = w.axis === 'x' ? [w.gridX, w.gridY + 0.5] : [w.gridX + 0.5, w.gridY];
      const b = [a[0] + along[0] * len, a[1] + along[1] * len];
      return Object.assign({}, w, { a, b, along, n: outward(w.axis, w.gridX + (w.axis === 'x' ? len / 2 : 0), w.gridY + (w.axis === 'y' ? len / 2 : 0)), len });
    });
    const gates = (town.gates || []).map(g => {
      const along = g.axis === 'x' ? [1, 0] : [0, 1];
      return Object.assign({}, g, { c: [g.gridX + 0.5, g.gridY + 0.5], along, n: outward(g.axis, g.gridX, g.gridY) });
    });
    return {
      town, W, H, core, cf, cx, cy, districts, byId, walls, gates,
      name: names.town || meta.name || 'The Town',
      names,
      lanes: town.lanes || [], streets: town.streets || [], buildings: town.buildings || [], props: town.props || [], slots: town.slots || []
    };
  }

  function live(m, st) {
    const t = (st && (st.siege || st.town)) || {}, demo = m.town.demo || {};
    const hp = Object.assign({}, demo.hp || {}, t.hp || {});
    const defs = {};
    (t.defences || demo.defences || []).forEach(d => { if (d && d.slot) defs[d.slot] = d; });
    return { hp: id => clamp01(hp[id] == null ? 1 : Number(hp[id])), defs };
  }
  const defFrac = d => clamp01(d.maxHp ? d.hp / d.maxHp : (d.hp == null ? 1 : d.hp));

  /* ------------------------------------------------------------------ glyphs (all take tile coords) */
  const towerName = (m, type) => (m.names.towers && m.names.towers[type] && m.names.towers[type].name) || (TYPES[type] || {}).label || type;
  const towerBlurb = (m, type) => (m.names.towers && m.names.towers[type] && m.names.towers[type].blurb) || '';

  function inkBar(x, y, w, h, frac, seed) {
    const f = clamp01(frac), fw = Math.max(0, w * f);
    let s = `<g class="hp" data-frac="${f.toFixed(3)}" data-box="${u(x)} ${u(y)} ${u(w)} ${u(h)}">`;
    s += `<path d="${wpath(rectPts(x, y, w, h), seed + 'bk', { amp: 0.02, closed: true, step: 0.4 })}" fill="${PAPER_HI}"/>`;
    if (fw > 0.02) {
      s += `<path d="${wpath(rectPts(x + 0.04, y + 0.04, Math.max(0.05, fw - 0.08), h - 0.08), seed + 'f', { amp: 0.015, closed: true, step: 0.4 })}" fill="${hpColor(f)}" opacity=".9"/>`;
      // hatching over the fill so it reads as ink, not a progress bar
      let hatch = '';
      for (let t = x + 0.1; t < x + fw - 0.05; t += 0.17) hatch += `M${u(t)} ${u(y + h - 0.05)}L${u(Math.min(t + 0.14, x + fw))} ${u(y + 0.05)}`;
      s += `<path d="${hatch}" stroke="${INK}" stroke-width=".7" opacity=".35"/>`;
    }
    s += inked(rectPts(x, y, w, h), seed + 'o', 0.055, { closed: true, amp: 0.025, step: 0.4, ghost: false });
    return s + '</g>';
  }

  function stickerIcon(type) {   // drawn in a ±0.5 tile box around 0,0
    const k = v => u(v);
    switch (type) {
      case 'gatling': return `<g fill="none" stroke="${INK}" stroke-width="${k(0.07)}" stroke-linecap="round"><circle cx="${k(-0.12)}" cy="0" r="${k(0.2)}" fill="${INK}" fill-opacity=".15"/><path d="M${k(-0.05)} ${k(-0.12)}H${k(0.38)}M${k(-0.02)} 0H${k(0.42)}M${k(-0.05)} ${k(0.12)}H${k(0.38)}M${k(-0.3)} ${k(0.18)}L${k(-0.38)} ${k(0.34)}"/></g>`;
      case 'cannon': return `<g stroke="${INK}" stroke-width="${k(0.07)}" stroke-linecap="round" stroke-linejoin="round"><path d="M${k(-0.34)} ${k(0.06)}L${k(0.24)} ${k(-0.2)}L${k(0.32)} ${k(-0.04)}L${k(-0.24)} ${k(0.22)}Z" fill="${INK}" fill-opacity=".25"/><circle cx="${k(-0.12)}" cy="${k(0.26)}" r="${k(0.14)}" fill="${PAPER_HI}"/><path d="M${k(0.3)} ${k(-0.3)}q${k(0.08)} ${k(-0.1)} 0 ${k(-0.18)}" fill="none"/></g>`;
      case 'tesla': return `<g fill="none" stroke="${INK}" stroke-width="${k(0.065)}" stroke-linecap="round" stroke-linejoin="round"><path d="M${k(-0.16)} ${k(0.36)}H${k(0.16)}M${k(-0.1)} ${k(0.36)}V${k(-0.12)}M${k(0.1)} ${k(0.36)}V${k(-0.12)}M${k(-0.14)} ${k(0.22)}H${k(0.14)}M${k(-0.14)} ${k(0.08)}H${k(0.14)}M${k(-0.14)} ${k(-0.06)}H${k(0.14)}"/><circle cx="0" cy="${k(-0.24)}" r="${k(0.13)}" fill="${PAPER_HI}"/><path d="M${k(0.2)} ${k(-0.42)}l${k(0.12)} ${k(0.1)}l${k(-0.07)} ${k(0.04)}l${k(0.12)} ${k(0.12)}" stroke="#1d5f66"/></g>`;
      case 'searchlight': return `<g stroke="${INK}" stroke-width="${k(0.065)}" stroke-linecap="round" stroke-linejoin="round"><path d="M${k(0.02)} ${k(-0.1)}L${k(0.44)} ${k(-0.36)}L${k(0.44)} ${k(0.16)}Z" fill="${PAPER_HI}" fill-opacity=".9" stroke-dasharray="${k(0.06)} ${k(0.05)}"/><rect x="${k(-0.3)}" y="${k(-0.24)}" width="${k(0.34)}" height="${k(0.28)}" rx="${k(0.06)}" fill="${INK}" fill-opacity=".2"/><path d="M${k(-0.13)} ${k(0.04)}V${k(0.34)}M${k(-0.3)} ${k(0.34)}H${k(0.04)}" fill="none"/></g>`;
      default: return `<g fill="none" stroke="${INK}" stroke-width="${k(0.065)}" stroke-linecap="round"><circle cx="0" cy="${k(-0.2)}" r="${k(0.11)}" fill="${INK}" fill-opacity=".2"/><path d="M${k(-0.3)} ${k(0.06)}H${k(0.3)}M${k(-0.22)} ${k(0.06)}V${k(0.38)}M${k(0.22)} ${k(0.06)}V${k(0.38)}M${k(-0.22)} ${k(0.24)}L${k(0.22)} ${k(0.38)}M${k(0.22)} ${k(0.24)}L${k(-0.22)} ${k(0.38)}M${k(-0.04)} ${k(-0.08)}L${k(0.34)} ${k(-0.3)}"/></g>`;
    }
  }

  function sticker(cx, cy, type, level, seed) {
    const r = rng(seed), rot = (r() * 16 - 8).toFixed(1), c = (TYPES[type] || {}).color || '#c8b48a';
    const sz = 0.66;
    let s = `<g transform="translate(${u(cx)} ${u(cy)}) rotate(${rot})">`;
    s += `<rect x="${u(-sz + 0.08)}" y="${u(-sz + 0.14)}" width="${u(sz * 2)}" height="${u(sz * 2)}" rx="${u(0.26)}" fill="${INK}" opacity=".28"/>`;  // shadow
    s += `<rect x="${u(-sz)}" y="${u(-sz)}" width="${u(sz * 2)}" height="${u(sz * 2)}" rx="${u(0.26)}" fill="#fffaf0" stroke="${INK}" stroke-width="${u(0.06)}"/>`;
    s += `<rect x="${u(-sz + 0.1)}" y="${u(-sz + 0.1)}" width="${u(sz * 2 - 0.2)}" height="${u(sz * 2 - 0.2)}" rx="${u(0.18)}" fill="${c}"/>`;
    s += `<path d="M${u(-sz + 0.16)} ${u(-sz + 0.3)}q${u(0.1)} ${u(-0.14)} ${u(0.34)} ${u(-0.14)}" stroke="#fff" stroke-width="${u(0.07)}" fill="none" opacity=".7" stroke-linecap="round"/>`;
    s += `<g transform="translate(0 ${u(-0.04)})">${stickerIcon(type)}</g>`;
    s += '</g>';
    // level pips: little inked stars under the sticker
    for (let i = 0; i < 3; i++) {
      const px = cx + (i - 1) * 0.36, py = cy + sz + 0.32, on = i < level;
      s += `<path d="${starD(px, py, 0.16, 0.07)}" fill="${on ? '#e1b64a' : 'none'}" stroke="${on ? INK : INK_SOFT}" stroke-width="${u(on ? 0.045 : 0.035)}" stroke-linejoin="round" opacity="${on ? 1 : 0.45}"/>`;
    }
    return s;
  }
  function starD(cx, cy, R, r) {
    let d = '';
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r : R; d += (i ? 'L' : 'M') + u(cx + Math.cos(a) * q) + ' ' + u(cy + Math.sin(a) * q); }
    return d + 'Z';
  }

  function pin(cx, cy, seed) {
    const r = rng(seed), lean = 0.18 + r() * 0.1;
    let s = '';
    s += `<path d="M${u(cx)} ${u(cy)}L${u(cx + lean + 0.2)} ${u(cy - 0.12)}" stroke="${INK}" stroke-width="${u(0.07)}" opacity=".25" stroke-linecap="round"/>`;  // needle shadow
    s += `<circle cx="${u(cx)}" cy="${u(cy)}" r="${u(0.07)}" fill="${INK}"/>`;
    s += `<path d="M${u(cx)} ${u(cy)}L${u(cx - 0.02)} ${u(cy - 0.42)}" stroke="#8f8578" stroke-width="${u(0.06)}" stroke-linecap="round"/>`;
    const hx = cx - 0.03, hy = cy - 0.56;
    s += `<ellipse cx="${u(hx + 0.07)}" cy="${u(hy + 0.1)}" rx="${u(0.3)}" ry="${u(0.24)}" fill="${INK}" opacity=".22"/>`;
    s += `<circle cx="${u(hx)}" cy="${u(hy)}" r="${u(0.27)}" fill="#2f7c83" stroke="${INK}" stroke-width="${u(0.055)}"/>`;
    s += `<circle cx="${u(hx - 0.09)}" cy="${u(hy - 0.09)}" r="${u(0.08)}" fill="#bfe3e0" opacity=".9"/>`;
    return s;
  }

  function skull(cx, cy, sc) {
    const k = v => u(v * sc);
    return `<g transform="translate(${u(cx)} ${u(cy)})" stroke="${RED}" stroke-width="${u(0.05)}" fill="${PAPER_HI}" stroke-linejoin="round">
      <path d="M${k(-0.32)} ${k(0.05)}C${k(-0.36)} ${k(-0.42)} ${k(0.36)} ${k(-0.42)} ${k(0.32)} ${k(0.05)}L${k(0.2)} ${k(0.14)}V${k(0.3)}H${k(-0.2)}V${k(0.14)}Z"/>
      <circle cx="${k(-0.13)}" cy="${k(-0.04)}" r="${k(0.08)}" fill="${RED}"/><circle cx="${k(0.13)}" cy="${k(-0.04)}" r="${k(0.08)}" fill="${RED}"/>
      <path d="M${k(-0.08)} ${k(0.3)}V${k(0.2)}M${k(0.08)} ${k(0.3)}V${k(0.2)}" fill="none"/></g>`;
  }

  function compass(cx, cy, R) {
    let s = `<g class="compass" transform="translate(${u(cx)} ${u(cy)})" aria-hidden="true">`;
    s += `<circle r="${u(R * 0.78)}" fill="none" stroke="${INK}" stroke-width="${u(0.05)}"/><circle r="${u(R * 0.7)}" fill="none" stroke="${INK}" stroke-width="${u(0.025)}"/>`;
    for (let i = 0; i < 32; i++) { const a = i * Math.PI / 16, r1 = R * 0.7, r2 = R * (i % 4 ? 0.74 : 0.78); s += `<path d="M${u(Math.cos(a) * r1)} ${u(Math.sin(a) * r1)}L${u(Math.cos(a) * r2)} ${u(Math.sin(a) * r2)}" stroke="${INK}" stroke-width="${u(0.025)}"/>`; }
    const pt = (a, len, w) => {
      const ca = Math.cos(a), sa = Math.sin(a), px = -sa, py = ca;
      const tip = [ca * len, sa * len], l = [px * w, py * w], rr = [-px * w, -py * w];
      return `<path d="M0 0L${u(l[0])} ${u(l[1])}L${u(tip[0])} ${u(tip[1])}Z" fill="${INK}"/><path d="M0 0L${u(rr[0])} ${u(rr[1])}L${u(tip[0])} ${u(tip[1])}Z" fill="${PAPER_HI}" stroke="${INK}" stroke-width="${u(0.035)}" stroke-linejoin="round"/>`;
    };
    for (let i = 0; i < 4; i++) s += pt(-Math.PI / 4 + i * Math.PI / 2, R * 0.55, R * 0.09);
    for (let i = 0; i < 4; i++) s += pt(-Math.PI / 2 + i * Math.PI / 2, R * 0.95, R * 0.14);
    s += `<circle r="${u(0.09)}" fill="${PAPER_HI}" stroke="${INK}" stroke-width="${u(0.035)}"/>`;
    s += `<text y="${u(-R * 1.03)}" text-anchor="middle" class="m-title" font-size="${u(0.8)}" fill="${RED}">N</text>`;
    return s + '</g>';
  }

  /* ------------------------------------------------------------------ the whole map */
  function build(m, lv, uid) {
    const { W, H } = m, PAD = 1.25, TITLE = 3.4;
    const vx = -PAD, vy = -PAD - TITLE, vw = W + PAD * 2, vh = H + PAD * 2 + TITLE;
    const info = {};
    const L = {};   // layers
    const add = (k, s) => { L[k] = (L[k] || '') + s; };

    /* defs: paper grain, tea stains, watercolour wash, hatching */
    const defs = `<defs>
      <filter id="${uid}-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".42" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 .32  0 0 0 0 .24  0 0 0 0 .16  0 0 0 -.8 .46"/><feComposite in2="SourceAlpha" operator="in"/></filter>
      <filter id="${uid}-stain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".004 .006" numOctaves="3" seed="3"/><feColorMatrix values="0 0 0 0 .62  0 0 0 0 .45  0 0 0 0 .25  0 0 0 2 -1.1"/><feComposite in2="SourceAlpha" operator="in"/></filter>
      <filter id="${uid}-wash" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="11" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="9" xChannelSelector="R" yChannelSelector="G" result="d"/><feTurbulence type="fractalNoise" baseFrequency=".22" numOctaves="2" seed="5" result="g"/><feColorMatrix in="g" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .9 .45" result="ga"/><feComposite in="d" in2="ga" operator="in"/></filter>
      <pattern id="${uid}-hatch" width="${u(0.22)}" height="${u(0.22)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V${u(0.22)}" stroke="${INK}" stroke-width="1" opacity=".55"/></pattern>
      <pattern id="${uid}-overrun" width="${u(0.45)}" height="${u(0.45)}" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><path d="M0 0V${u(0.45)}" stroke="${RED}" stroke-width="1.6" opacity=".6"/></pattern>
      <clipPath id="${uid}-sheet"><path d="${wpath(rectPts(vx + 0.4, vy + 0.4, vw - 0.8, vh - 0.8), 'sheet-c', { amp: 0.05, closed: true, step: 0.55 })}"/></clipPath>
      <clipPath id="${uid}-grid"><rect x="0" y="0" width="${u(W)}" height="${u(H)}"/></clipPath>
    </defs>`;

    /* paper sheet with a wavy inked edge (Cozy Desk panel style) */
    const sheet = rectPts(vx + 0.25, vy + 0.25, vw - 0.5, vh - 0.5);
    const sheetD = wpath(sheet, 'sheet', { amp: 0.09, closed: true, step: 0.55 });
    add('paper', `<path d="${wpath(rectPts(vx + 0.45, vy + 0.55, vw - 0.5, vh - 0.5), 'sheet', { amp: 0.09, closed: true, step: 0.55 })}" fill="${INK}" opacity=".35"/>`);
    add('paper', `<path d="${sheetD}" fill="${PAPER}"/>`);
    add('paper', `<path d="${sheetD}" fill="#000" filter="url(#${uid}-stain)"/>`);
    add('paper', `<path d="${sheetD}" fill="#000" filter="url(#${uid}-grain)"/>`);
    add('paper', `<path d="${sheetD}" fill="none" stroke="${INK}" stroke-width="${u(0.17)}" stroke-linejoin="round"/>`);
    add('paper', `<path d="${wpath(rectPts(vx + 0.42, vy + 0.42, vw - 0.84, vh - 0.84), 'sheet-hi', { amp: 0.08, closed: true, step: 0.55 })}" fill="none" stroke="#fff8ea" stroke-width="${u(0.08)}" opacity=".7"/>`);

    /* neatline: double rule around the surveyed square, grid letters and numbers */
    add('frame', inked(rectPts(-0.12, -0.12, W + 0.24, H + 0.24), 'neat-o', 0.09, { closed: true, amp: 0.03, ghost: false }));
    add('frame', inked(rectPts(0, 0, W, H), 'neat-i', 0.035, { closed: true, amp: 0.025, ghost: false }));
    const cell = 6, cols = Math.ceil(W / cell), rows = Math.ceil(H / cell);
    for (let i = 0; i < cols; i++) {
      const x = i * cell + Math.min(cell, W - i * cell) / 2;
      add('frame', `<text x="${u(x)}" y="${u(-0.4)}" class="m-grid" text-anchor="middle" font-size="${u(0.5)}">${String.fromCharCode(65 + i)}</text>`);
      if (i) add('frame', `<path d="M${u(i * cell)} ${u(-0.12)}V${u(-0.5)}M${u(i * cell)} ${u(H + 0.12)}V${u(H + 0.5)}" stroke="${INK}" stroke-width="${u(0.035)}"/>`);
    }
    for (let j = 0; j < rows; j++) {
      const y = j * cell + Math.min(cell, H - j * cell) / 2;
      add('frame', `<text x="${u(-0.55)}" y="${u(y + 0.18)}" class="m-grid" text-anchor="middle" font-size="${u(0.5)}">${j + 1}</text>`);
      if (j) add('frame', `<path d="M${u(-0.12)} ${u(j * cell)}H${u(-0.5)}M${u(W + 0.12)} ${u(j * cell)}H${u(W + 0.5)}" stroke="${INK}" stroke-width="${u(0.035)}"/>`);
    }

    /* occupancy, so doodles keep off the important things */
    const busy = new Set(), mark = (x, y, r) => { for (let a = Math.floor(x - r); a <= Math.ceil(x + r); a++) for (let b = Math.floor(y - r); b <= Math.ceil(y + r); b++) busy.add(a + ',' + b); };
    m.districts.forEach(d => d.cells.forEach(k => busy.add(k)));
    m.walls.forEach(w => { for (let t = 0; t <= w.len; t += 0.5) mark(w.a[0] + w.along[0] * t, w.a[1] + w.along[1] * t, 2); });
    m.gates.forEach(g => mark(g.c[0], g.c[1], 2.4));
    m.lanes.forEach(l => (l.path || []).forEach((p, i, arr) => { const q = arr[i + 1] || p; for (let t = 0; t <= 1; t += 0.25) mark(p[0] + 0.5 + (q[0] - p[0]) * t, p[1] + 0.5 + (q[1] - p[1]) * t, 1); }));
    m.streets.forEach(st => (st.path || []).forEach(p => mark(p[0] + 0.5, p[1] + 0.5, 0.6)));

    /* compass rose in the quietest corner */
    const cornerR = 2.3;
    const corners = [[cornerR + 0.6, cornerR + 0.9], [W - cornerR - 0.6, cornerR + 0.9], [cornerR + 0.6, H - cornerR - 0.6], [W - cornerR - 0.6, H - cornerR - 0.6]];
    let best = corners[0], bestScore = -1;
    corners.forEach(c => {
      let score = Infinity;
      m.lanes.forEach(l => (l.path || []).forEach(p => { score = Math.min(score, Math.hypot(p[0] + 0.5 - c[0], p[1] + 0.5 - c[1])); }));
      m.walls.forEach(w => { score = Math.min(score, Math.hypot(w.a[0] - c[0], w.a[1] - c[1]) + 1, Math.hypot(w.b[0] - c[0], w.b[1] - c[1]) + 1); });
      if (score > bestScore) { bestScore = score; best = c; }
    });
    mark(best[0], best[1], cornerR + 0.6);

    /* the wilds outside the wall: tufts of grass and little map trees */
    const wr = rng('wilds:' + m.name);
    for (let i = 0; i < W * H / 9; i++) {
      const x = 0.6 + wr() * (W - 1.2), y = 0.6 + wr() * (H - 1.2), k = Math.floor(x) + ',' + Math.floor(y);
      if (busy.has(k)) continue;
      busy.add(k);
      if (wr() < 0.38) {
        add('wilds', tree(x, y, 0.26 + wr() * 0.14, 'tr' + i));
      } else {
        const sx = 0.11 + wr() * 0.05;
        add('wilds', `<path d="M${u(x - sx)} ${u(y)}l${u(-0.06)} ${u(-0.18)}M${u(x)} ${u(y)}l0 ${u(-0.25)}M${u(x + sx)} ${u(y)}l${u(0.06)} ${u(-0.18)}" stroke="${INK_SOFT}" stroke-width="${u(0.045)}" stroke-linecap="round" opacity=".75"/>`);
      }
    }

    /* district washes (watercolour), overrun hatching, dotted borders */
    const overrun = {};
    m.walls.concat(m.gates).forEach(x => { if (x.district && lv.hp(x.id) <= 0) overrun[x.district] = true; });
    let wash = '';
    m.districts.forEach(d => { (d.rects || []).forEach(([x, y, w, h], i) => { wash += `<path d="${wpath(rectPts(x + 0.12, y + 0.12, w - 0.24, h - 0.24), d.id + 'w' + i, { amp: 0.1, closed: true, step: 0.7 })}" fill="${esc(d.color)}" stroke="${esc(shade(d.color, -0.25))}" stroke-width="${u(0.14)}" stroke-linejoin="round"/>`; }); });
    add('wash', `<g opacity=".42" filter="url(#${uid}-wash)">${wash}</g>`);
    m.districts.forEach(d => {
      if (!overrun[d.id]) return;
      (d.rects || []).forEach(([x, y, w, h], i) => add('wash', `<path d="${wpath(rectPts(x + 0.15, y + 0.15, w - 0.3, h - 0.3), d.id + 'o' + i, { amp: 0.12, closed: true })}" fill="url(#${uid}-overrun)"/>`));
    });
    const owner = {}; m.districts.forEach(d => d.cells.forEach(k => { owner[k] = d.id; }));
    const own = (x, y) => owner[x + ',' + y] || null;
    const borders = [];
    for (let y = 0; y <= m.H; y++) { let run = null; for (let x = 0; x <= m.W; x++) { const a = own(x, y - 1), b = own(x, y), edge = x < m.W && a && b && a !== b; if (edge && !run) run = [x, y]; if (!edge && run) { borders.push([run, [x, y]]); run = null; } } }
    for (let x = 0; x <= m.W; x++) { let run = null; for (let y = 0; y <= m.H; y++) { const a = own(x - 1, y), b = own(x, y), edge = y < m.H && a && b && a !== b; if (edge && !run) run = [x, y]; if (!edge && run) { borders.push([run, [x, y]]); run = null; } } }
    borders.forEach((seg, i) => add('borders', inked(seg, 'bd' + i, 0.05, { color: INK_SOFT, dash: `${u(0.3)} ${u(0.14)} ${u(0.05)} ${u(0.14)}`, ghost: false, amp: 0.05 })));

    /* a light cobble stipple over the districts, so the town reads as built-up ground */
    const sp = rng('stipple:' + m.name);
    let dots = '';
    m.districts.forEach(d => d.cells.forEach(k => {
      const [x, y] = k.split(',').map(Number);
      for (let i = 0; i < 2; i++) if (sp() < 0.55) dots += `M${u(x + sp())} ${u(y + sp())}h.1`;
    }));
    add('borders', `<path d="${dots}" stroke="${INK_SOFT}" stroke-width="${u(0.07)}" stroke-linecap="round" opacity=".35"/>`);

    /* streets: one paved shape (so squares and crossings merge), inked round its edge; rails: line with ties */
    const roads = roadOutline(m);
    if (roads.length) {
      const d = roads.map((loop, i) => wpath(loop, 'rd' + i, { amp: 0.035, closed: true, step: 0.45 })).join('');
      add('road', `<path d="${d}" fill="#f4ead6" fill-rule="nonzero" stroke="${INK}" stroke-width="${u(0.075)}" stroke-linejoin="round"/>`);
      add('road', `<path d="${roads.map((loop, i) => wpath(loop, 'rg' + i, { amp: 0.07, closed: true, step: 0.6 })).join('')}" fill="none" stroke="${INK}" stroke-width="${u(0.03)}" opacity=".4"/>`);
    }
    m.streets.forEach((st, i) => {
      if (st.type !== 'rail') return;
      const pts = (st.path || []).map(p => [p[0] + 0.5, p[1] + 0.5]);
      if (pts.length < 2) return;
      const d = wpath(pts, 'rl' + i, { amp: 0.05, step: 0.6 });
      add('rails', `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${u(0.42)}" stroke-dasharray="${u(0.07)} ${u(0.24)}"/><path d="${d}" fill="none" stroke="${INK}" stroke-width="${u(0.07)}"/>`);
    });

    /* buildings: hatched blocks */
    m.buildings.forEach((b, i) => {
      const f = foot(b, 2), r = rectPts(b.gridX + 0.14, b.gridY + 0.14, f.w - 0.28, f.h - 0.28), seed = 'b' + (b.id || i);
      add('blocks', `<path d="${wpath(r, seed, { amp: 0.04, closed: true, step: 0.4 })}" fill="#d9c7a4"/><path d="${wpath(r, seed, { amp: 0.04, closed: true, step: 0.4 })}" fill="url(#${uid}-hatch)"/>`);
      add('blocks', inked(r, seed, 0.07, { closed: true, amp: 0.04, step: 0.4 }));
    });
    m.props.forEach((p, i) => {
      if (!/tree|bush|hedge|flower/.test(p.pieceId || '')) return;
      add('blocks', tree(p.gridX + 0.5, p.gridY + 0.4, /tree/.test(p.pieceId) ? 0.32 : 0.22, 'pr' + i));
    });

    /* the clock tower */
    {
      const { cx, cy } = m, R = Math.max(m.cf.w, m.cf.h) / 2 + 0.9;
      add('core', `<path d="${wpath(circlePts(cx, cy, R + 0.25, 28), 'plaza', { amp: 0.04, closed: true, step: 0.4 })}" fill="${PAPER_HI}"/>`);
      add('core', inked(circlePts(cx, cy, R + 0.25, 28), 'plaza', 0.07, { closed: true, amp: 0.04, step: 0.4 }));
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; add('core', `<path d="M${u(cx + Math.cos(a) * (R - 0.25))} ${u(cy + Math.sin(a) * (R - 0.25))}L${u(cx + Math.cos(a) * (R + 0.1))} ${u(cy + Math.sin(a) * (R + 0.1))}" stroke="${INK}" stroke-width="${u(0.05)}" opacity=".55"/>`); }
      const fr = 0.95;
      let g = `<g class="mk mk-core" tabindex="0" role="button" data-id="core" aria-label="${esc('Clock tower, the heart of ' + m.name)}">`;
      g += `<circle class="mk-ring" cx="${u(cx)}" cy="${u(cy)}" r="${u(fr + 0.35)}"/>`;
      g += `<circle cx="${u(cx + 0.08)}" cy="${u(cy + 0.14)}" r="${u(fr)}" fill="${INK}" opacity=".25"/>`;
      g += `<circle cx="${u(cx)}" cy="${u(cy)}" r="${u(fr)}" fill="#f9f3e3" stroke="${INK}" stroke-width="${u(0.1)}"/>`;
      g += `<circle cx="${u(cx)}" cy="${u(cy)}" r="${u(fr - 0.16)}" fill="none" stroke="#b08d57" stroke-width="${u(0.05)}"/>`;
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r1 = fr - (i % 3 ? 0.2 : 0.3); g += `<path d="M${u(cx + Math.cos(a) * r1)} ${u(cy + Math.sin(a) * r1)}L${u(cx + Math.cos(a) * (fr - 0.12))} ${u(cy + Math.sin(a) * (fr - 0.12))}" stroke="${INK}" stroke-width="${u(i % 3 ? 0.04 : 0.08)}" stroke-linecap="round"/>`; }
      g += `<g class="m-hands" data-cx="${u(cx)}" data-cy="${u(cy)}"><path class="m-hour" d="M${u(cx)} ${u(cy)}L${u(cx)} ${u(cy - 0.45)}" stroke="${INK}" stroke-width="${u(0.1)}" stroke-linecap="round"/><path class="m-min" d="M${u(cx)} ${u(cy)}L${u(cx)} ${u(cy - 0.66)}" stroke="${INK}" stroke-width="${u(0.06)}" stroke-linecap="round"/></g>`;
      g += `<circle cx="${u(cx)}" cy="${u(cy)}" r="${u(0.08)}" fill="${RED}"/>`;
      g += `<title>Clock tower</title></g>`;
      add('core', g);
      add('labels', `<text x="${u(cx)}" y="${u(cy + R + 0.95)}" class="m-hand" text-anchor="middle" font-size="${u(0.56)}">Clock Tower</text>`);
      info.core = { title: 'Clock Tower', kind: 'Town hall · the heart of ' + m.name, text: 'Everything you build is here to keep the clock ticking.' };
    }

    /* walls: hachured earthworks outside, a hollow stone line with crenels, cracks and breaches */
    m.walls.forEach(w => {
      const f = lv.hp(w.id), [nx, ny] = w.n, [ax, ay] = w.along, seed = 'w' + w.id, hr = rng(seed + 'h');
      for (let t = 0.15; t < w.len - 0.1; t += 0.24) {
        const x = w.a[0] + ax * t, y = w.a[1] + ay * t, l = 0.35 + hr() * 0.4;
        add('hachure', `<path d="M${u(x + nx * 0.42)} ${u(y + ny * 0.42)}l${u(nx * l + ax * 0.05)} ${u(ny * l + ay * 0.05)}" stroke="${INK_SOFT}" stroke-width="${u(0.045)}" opacity=".8" stroke-linecap="round"/>`);
      }
      const pieces = f <= 0 ? [[0, w.len * 0.36], [w.len * 0.64, w.len]] : [[0, w.len]];
      pieces.forEach(([t0, t1], pi) => {
        const pts = [[w.a[0] + ax * t0, w.a[1] + ay * t0], [w.a[0] + ax * t1, w.a[1] + ay * t1]];
        const d = wpath(pts, seed + pi, { amp: 0.035, step: 0.5 });
        add('walls', `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${u(0.52)}" stroke-linecap="square"/><path d="${d}" fill="none" stroke="${f > 0.5 ? '#d6c3a0' : f > 0 ? '#d4ae86' : '#d4ae86'}" stroke-width="${u(0.28)}" stroke-linecap="square"/>`);
        for (let t = t0 + 0.28; t < t1 - 0.15; t += 0.62) {
          const x = w.a[0] + ax * t, y = w.a[1] + ay * t;
          add('walls', `<rect x="${u(x - 0.11 + nx * 0.34)}" y="${u(y - 0.11 + ny * 0.34)}" width="${u(0.22)}" height="${u(0.22)}" fill="${INK}"/>`);
        }
      });
      if (f > 0 && f <= 0.5) {   // cracks
        const cr = rng(seed + 'c');
        for (let i = 0; i < Math.max(1, Math.round(w.len / 3)); i++) {
          const t = 0.6 + cr() * (w.len - 1.2), x = w.a[0] + ax * t, y = w.a[1] + ay * t;
          add('walls', `<path d="M${u(x - nx * 0.26)} ${u(y - ny * 0.26)}l${u(ax * 0.12 + nx * 0.17)} ${u(ay * 0.12 + ny * 0.17)}l${u(-ax * 0.14 + nx * 0.17)} ${u(-ay * 0.14 + ny * 0.17)}l${u(ax * 0.1 + nx * 0.17)} ${u(ay * 0.1 + ny * 0.17)}" stroke="${RED}" stroke-width="${u(0.06)}" fill="none" stroke-linejoin="round"/>`);
        }
      }
      if (f <= 0) {
        const mx = w.a[0] + ax * w.len / 2, my = w.a[1] + ay * w.len / 2, rb = rng(seed + 'r');
        for (let i = 0; i < 9; i++) add('walls', `<circle cx="${u(mx + (rb() - 0.5) * w.len * 0.26 * (ax || 0.3) + (rb() - 0.5) * 0.5 * (nx || 0.2))}" cy="${u(my + (rb() - 0.5) * w.len * 0.26 * (ay || 0.3) + (rb() - 0.5) * 0.5 * (ny || 0.2))}" r="${u(0.06 + rb() * 0.06)}" fill="${INK}"/>`);
        add('walls', `<path d="M${u(mx - 0.38)} ${u(my - 0.38)}L${u(mx + 0.38)} ${u(my + 0.38)}M${u(mx + 0.38)} ${u(my - 0.38)}L${u(mx - 0.38)} ${u(my + 0.38)}" stroke="${RED}" stroke-width="${u(0.12)}" stroke-linecap="round"/>`);
      }
      // hover target over the whole segment
      const hx = Math.min(w.a[0], w.b[0]) - 0.35, hy = Math.min(w.a[1], w.b[1]) - 0.35;
      add('hit', `<rect class="mk-hit" data-id="${esc(w.id)}" x="${u(hx)}" y="${u(hy)}" width="${u(Math.abs(w.b[0] - w.a[0]) + 0.7)}" height="${u(Math.abs(w.b[1] - w.a[1]) + 0.7)}"><title>${esc(wallName(m, w) + ' · ' + pct(f))}</title></rect>`);
      info[w.id] = { title: wallName(m, w), kind: 'Wall · ' + w.len + (w.len === 1 ? ' tile' : ' tiles'), frac: f, max: w.maxHp, text: f <= 0 ? 'Breached! The district behind it is overrun until it is repaired.' : f <= 0.5 ? 'Cracked and leaning. Worth a repair soon.' : '' };
    });

    /* gates: two little bastions and the doors between them */
    m.gates.forEach(g => {
      const f = lv.hp(g.id), [ax, ay] = g.along, [nx, ny] = g.n, [cx, cy] = g.c, seed = 'g' + g.id;
      const name = gateName(m, g);
      let s = `<g class="mk mk-gate" tabindex="0" role="button" data-id="${esc(g.id)}" aria-label="${esc(name + ', ' + pct(f) + ' health')}">`;
      s += `<circle class="mk-ring" cx="${u(cx)}" cy="${u(cy)}" r="${u(1.25)}"/>`;
      s += `<circle cx="${u(cx)}" cy="${u(cy)}" r="${u(1.1)}" fill="transparent"/>`;
      [-1, 1].forEach(sd => {
        const bx = cx + ax * 0.78 * sd, by = cy + ay * 0.78 * sd;
        s += `<path d="${wpath(rectPts(bx - 0.36, by - 0.36, 0.72, 0.72), seed + sd, { amp: 0.03, closed: true, step: 0.3 })}" fill="#d6c3a0" stroke="${INK}" stroke-width="${u(0.1)}" stroke-linejoin="round"/>`;
        s += `<rect x="${u(bx - 0.12)}" y="${u(by - 0.12)}" width="${u(0.24)}" height="${u(0.24)}" fill="${INK}"/>`;
      });
      const leaf = (o, tilt) => {   // one door leaf from the hinge at offset o along the wall
        const hx = cx + ax * o, hy = cy + ay * o, dir = -Math.sign(o), a = tilt;
        const ex = hx + (ax * dir * Math.cos(a) + nx * Math.sin(a)) * 0.4, ey = hy + (ay * dir * Math.cos(a) + ny * Math.sin(a)) * 0.4;
        return `<path d="M${u(hx)} ${u(hy)}L${u(ex)} ${u(ey)}" stroke="${f > 0.5 ? '#8a5a2b' : '#a0522d'}" stroke-width="${u(0.2)}" stroke-linecap="round"/><path d="M${u(hx)} ${u(hy)}L${u(ex)} ${u(ey)}" stroke="${INK}" stroke-width="${u(0.045)}" stroke-linecap="round" opacity=".7"/>`;
      };
      if (f > 0.5) s += leaf(-0.42, 0) + leaf(0.42, 0);
      else if (f > 0) s += leaf(-0.42, 0.15) + leaf(0.42, -0.55);
      else s += leaf(-0.42, 1.1) + `<path d="M${u(cx - 0.35)} ${u(cy - 0.35)}L${u(cx + 0.35)} ${u(cy + 0.35)}M${u(cx + 0.35)} ${u(cy - 0.35)}L${u(cx - 0.35)} ${u(cy + 0.35)}" stroke="${RED}" stroke-width="${u(0.12)}" stroke-linecap="round"/>`;
      s += `<title>${esc(name)}</title></g>`;
      add('gates', s);
      const dist = m.byId[g.district];
      const walls = m.walls.filter(w => w.district === g.district).map(w => `${wallName(m, w)}: ${pct(lv.hp(w.id))}`);
      info[g.id] = { title: name, kind: 'Gate' + (dist ? ' · ' + dist.name : ''), frac: f, max: g.maxHp, text: f <= 0 ? 'Broken open. The horde walks straight in.' : f <= 0.5 ? 'Splintered. Reinforce it between sessions.' : '', list: walls };
    });

    /* enemy lanes: dashed red arrows from the map edge to the gates, a skull where they come from */
    m.lanes.forEach((l, i) => {
      const pts = (l.path || []).map(p => [p[0] + 0.5, p[1] + 0.5]);
      if (pts.length < 2) return;
      const s0 = pts[0];   // push the first point onto the neatline
      if (s0[0] <= 1) s0[0] = 0.15; else if (s0[0] >= m.W - 1) s0[0] = m.W - 0.15;
      if (s0[1] <= 1) s0[1] = 0.15; else if (s0[1] >= m.H - 1) s0[1] = m.H - 0.15;
      const e = pts[pts.length - 1], pe = pts[pts.length - 2], dx = e[0] - pe[0], dy = e[1] - pe[1], dl = Math.hypot(dx, dy) || 1;
      const tip = [e[0] - dx / dl * 0.05, e[1] - dy / dl * 0.05];
      const body = pts.slice(0, -1).concat([[tip[0] - dx / dl * 0.3, tip[1] - dy / dl * 0.3]]);
      add('lanes', inked(body, 'ln' + (l.id || i), 0.1, { color: RED, dash: `${u(0.34)} ${u(0.22)}`, ghost: false, amp: 0.1, step: 0.7 }));
      const ux = dx / dl, uy = dy / dl, px = -uy, py = ux;
      add('lanes', `<path d="M${u(tip[0] - ux * 0.55 + px * 0.34)} ${u(tip[1] - uy * 0.55 + py * 0.34)}L${u(tip[0])} ${u(tip[1])}L${u(tip[0] - ux * 0.55 - px * 0.34)} ${u(tip[1] - uy * 0.55 - py * 0.34)}" fill="none" stroke="${RED}" stroke-width="${u(0.12)}" stroke-linecap="round" stroke-linejoin="round"/>`);
      const a = pts[0], b = pts[1], sl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      add('lanes', skull(a[0] + (b[0] - a[0]) / sl * 0.9, a[1] + (b[1] - a[1]) / sl * 0.9, 1.25));
    });

    /* district names, hand-lettered with a paper halo */
    const solid = {}, put = (x, y, v) => { const k = Math.floor(x) + ',' + Math.floor(y); solid[k] = Math.max(solid[k] || 0, v); };
    m.slots.forEach(sl => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 2; b++) put(sl.gridX + a, sl.gridY + b, a || b > 1 ? 4 : 10); });
    m.buildings.forEach(b => { const f = foot(b, 2); for (let a = 0; a < f.w; a++) for (let c = 0; c < f.h; c++) put(b.gridX + a, b.gridY + c, 3); });
    m.streets.forEach(st => (st.path || []).forEach((p, i, arr) => { const q = arr[i + 1] || p; const n = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])); for (let t = 0; t <= n; t++) put(p[0] + (q[0] - p[0]) * t / (n || 1), p[1] + (q[1] - p[1]) * t / (n || 1), 1); }));
    { const R = Math.max(m.cf.w, m.cf.h) / 2 + 1.6; for (let a = Math.floor(m.cx - R); a <= m.cx + R; a++) for (let b = Math.floor(m.cy - R); b <= m.cy + R + 1; b++) put(a, b, 12); }
    m.districts.forEach((d, i) => {
      const big = (d.rects || []).slice().sort((p, q) => q[2] * q[3] - p[2] * p[3])[0];
      if (!big) return;
      const [x, y, w, h] = big, r = rng('lbl' + d.id), fs = 0.7, cw = fs * 0.98;
      const words = String(d.name).toUpperCase().split(/\s+/);
      const lines = words.join(' ').length * cw > w - 0.8 && words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [words.join(' ')];
      const longest = Math.max.apply(null, lines.map(s => s.length)), fit = Math.min(1, (w - 0.6) / (longest * cw));
      // try a few spots inside the district and keep the one that covers the fewest markers, blocks and roads
      const lw = longest * cw * fit, lh = lines.length * fs * fit * 1.15;
      let cx = x + w / 2, cy = y + h / 2 - (lines.length - 1) * fs * 0.55, bestCost = Infinity;
      for (let oy = -h / 2 + lh / 2 + 0.6; oy <= h / 2 - lh / 2 - 0.3; oy += 0.5) {
        for (const ox of [0, -w / 6, w / 6]) {
          const qx = x + w / 2 + ox, qy = y + h / 2 + oy;
          let cost = Math.abs(oy) * 0.15 + Math.abs(ox) * 0.1;
          for (let a = Math.floor(qx - lw / 2); a <= Math.floor(qx + lw / 2); a++) for (let b = Math.floor(qy - lh * 0.8); b <= Math.floor(qy + lh * 0.2); b++) cost += solid[a + ',' + b] || 0;
          if (cost < bestCost) { bestCost = cost; cx = qx; cy = qy - (lines.length - 1) * fs * fit * 0.55; }
        }
      }
      const rot = (r() * 5 - 2.5).toFixed(1);
      const t = lines.map((s, j) => `<tspan x="${u(cx)}" dy="${j ? u(fs * fit * 1.15) : 0}">${esc(s)}</tspan>`).join('');
      add('labels', `<text x="${u(cx)}" y="${u(cy)}" class="m-title m-district" font-size="${u(fs * fit)}" text-anchor="middle" transform="rotate(${rot} ${u(cx)} ${u(cy)})" fill="${shade(d.color, -0.5)}">${t}</text>`);
      if (overrun[d.id]) add('labels', `<text x="${u(cx)}" y="${u(cy + fs * 1.5 + (lines.length - 1) * fs)}" class="m-title m-stamp" font-size="${u(0.62)}" text-anchor="middle" transform="rotate(-8 ${u(cx)} ${u(cy)})">OVERRUN</text>`);
    });

    /* tower slots: pins when empty, stickers when built */
    m.slots.forEach(sl => {
      const d = lv.defs[sl.id], cx = sl.gridX + 0.5, cy = sl.gridY + 0.5, dist = m.byId[sl.district];
      if (d && d.type) {
        const f = defFrac(d), lvl = Math.max(1, Math.min(3, d.level || 1)), nm = towerName(m, d.type);
        let s = `<g class="mk mk-tower" tabindex="0" role="button" data-id="${esc(sl.id)}" aria-label="${esc(`${nm}, ${(TYPES[d.type] || {}).label || d.type} level ${lvl}, ${pct(f)} health`)}">`;
        s += `<circle class="mk-ring" cx="${u(cx)}" cy="${u(cy + 0.15)}" r="${u(1.15)}"/>`;
        s += sticker(cx, cy, d.type, lvl, 'tw' + sl.id) + `<title>${esc(nm)}</title></g>`;
        add('pins', s);
        if (f < 1) add('bars', inkBar(cx - 0.7, cy + 1.08, 1.4, 0.26, f, 'tb' + sl.id));
        info[sl.id] = { title: nm, kind: `${(TYPES[d.type] || {}).label || d.type} · level ${lvl}` + (dist ? ' · ' + dist.name : ''), frac: f, max: d.maxHp > 1 ? d.maxHp : null, text: towerBlurb(m, d.type) };
      } else {
        let s = `<g class="mk mk-slot" tabindex="0" role="button" data-id="${esc(sl.id)}" aria-label="${esc('Empty tower slot' + (dist ? ' in ' + dist.name : ''))}">`;
        s += `<circle class="mk-ring" cx="${u(cx)}" cy="${u(cy - 0.35)}" r="${u(0.62)}"/><circle cx="${u(cx)}" cy="${u(cy - 0.3)}" r="${u(0.62)}" fill="transparent"/>`;
        s += pin(cx, cy, 'pn' + sl.id) + '<title>Empty tower slot</title></g>';
        add('pins', s);
        const allowed = (sl.allowed || Object.keys(TYPES)).map(t => (TYPES[t] || {}).label || t);
        info[sl.id] = { title: 'Empty tower slot', kind: dist ? dist.name : 'Tower slot', text: 'Build here between sessions (coming soon).', list: ['Fits: ' + allowed.join(', ')] };
      }
    });

    /* title cartouche, subtitle, scale bar */
    const ty = -TITLE - PAD + 0.6;
    add('title', `<text x="${u(W / 2)}" y="${u(ty + 1.75)}" class="m-title m-town" text-anchor="middle" font-size="${u(1.55)}">${esc(m.name.toUpperCase())}</text>`);
    add('title', inked([[W / 2 - 7.5, ty + 2.25], [W / 2 - 1.2, ty + 2.4], [W / 2, ty + 2.15], [W / 2 + 1.2, ty + 2.4], [W / 2 + 7.5, ty + 2.25]], 'flourish', 0.06, { amp: 0.04, step: 0.5 }));
    add('title', `<text x="${u(W / 2)}" y="${u(ty + 3.05)}" class="m-hand" text-anchor="middle" font-size="${u(0.55)}">the Mayor's own survey of walls, gates &amp; towers</text>`);
    const sbx = W - 7.2, sby = ty + 2.2;
    for (let i = 0; i < 4; i++) add('title', `<rect x="${u(sbx + i * 1.4)}" y="${u(sby)}" width="${u(1.4)}" height="${u(0.24)}" fill="${i % 2 ? PAPER_HI : INK}" stroke="${INK}" stroke-width="${u(0.04)}"/>`);
    add('title', `<text x="${u(sbx)}" y="${u(sby - 0.22)}" class="m-grid" font-size="${u(0.42)}" text-anchor="middle">0</text><text x="${u(sbx + 5.6)}" y="${u(sby - 0.22)}" class="m-grid" font-size="${u(0.42)}" text-anchor="middle">40 yd</text>`);
    add('title', `<text x="${u(0.4)}" y="${u(ty + 2.45)}" class="m-hand" font-size="${u(0.48)}">sheet I · scale 1 : 400</text>`);

    add('compass', compass(best[0], best[1], cornerR));

    /* a coffee ring on the margin, because a mayor's map lives on a desk */
    {
      const cr = rng('cup:' + m.name), cxr = W * (0.12 + cr() * 0.1), cyr = H + PAD - 0.2, R = 2.1;
      add('stain', `<g opacity=".22" fill="none" stroke="#7a4a22" clip-path="url(#${uid}-sheet)">`
        + `<path d="${wpath(circlePts(cxr, cyr, R, 40), 'cup1', { closed: true, amp: 0.05, step: 0.3 })}" stroke-width="${u(0.16)}"/>`
        + `<path d="${wpath(circlePts(cxr + 0.08, cyr - 0.05, R - 0.18, 40).slice(4, 31), 'cup2', { amp: 0.04, step: 0.3 })}" stroke-width="${u(0.06)}"/></g>`);
    }

    /* the mayor's red-pencil note on the weakest wall or gate */
    {
      let worst = null;
      m.walls.forEach(w => { const f = lv.hp(w.id); if (!worst || f < worst.f) worst = { f, x: w.a[0] + w.along[0] * w.len / 2, y: w.a[1] + w.along[1] * w.len / 2, n: w.n }; });
      m.gates.forEach(g => { const f = lv.hp(g.id); if (!worst || f < worst.f) worst = { f, x: g.c[0], y: g.c[1], n: g.n }; });
      if (worst && worst.f <= 0.5) {
        // in the margin outside the wall, a little to one side
        const inX = worst.n[0] !== 0;
        let tx = worst.x + worst.n[0] * 2.6 + (inX ? 0 : 3.2), ty = worst.y + worst.n[1] * 2.4 + (inX ? 2.8 : 0);
        tx = Math.max(1.8, Math.min(W - 1.8, tx)); ty = Math.max(1, Math.min(H - 0.6, ty));
        const label = worst.f <= 0 ? 'breached!' : 'mend this!';
        add('note', `<text x="${u(tx)}" y="${u(ty)}" class="m-hand m-pencil" font-size="${u(0.62)}" text-anchor="middle" transform="rotate(-6 ${u(tx)} ${u(ty)})">${label}</text>`);
        const a = [tx - 0.2 * Math.sign(tx - worst.x), ty - 0.55 * Math.sign(ty - worst.y || 1)], b = [worst.x + (tx - worst.x) * 0.25, worst.y + (ty - worst.y) * 0.25];
        const mid = [(a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.25, (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.25];
        add('note', `<path d="M${u(a[0])} ${u(a[1])}Q${u(mid[0])} ${u(mid[1])} ${u(b[0])} ${u(b[1])}" fill="none" stroke="${RED}" stroke-width="${u(0.06)}" stroke-linecap="round"/>`);
        const ang = Math.atan2(b[1] - mid[1], b[0] - mid[0]);
        add('note', `<path d="M${u(b[0] - Math.cos(ang - 0.5) * 0.4)} ${u(b[1] - Math.sin(ang - 0.5) * 0.4)}L${u(b[0])} ${u(b[1])}L${u(b[0] - Math.cos(ang + 0.5) * 0.4)} ${u(b[1] - Math.sin(ang + 0.5) * 0.4)}" fill="none" stroke="${RED}" stroke-width="${u(0.06)}" stroke-linecap="round" stroke-linejoin="round"/>`);
      }
    }

    const svg = `<svg class="mayor-map" xmlns="http://www.w3.org/2000/svg" viewBox="${u(vx)} ${u(vy)} ${u(vw)} ${u(vh)}" role="group" aria-labelledby="${uid}-t" font-family="${esc(FONT_HAND)}">
      <title id="${uid}-t">Map of ${esc(m.name)}</title>${defs}
      <g aria-hidden="true">${L.paper || ''}${L.stain || ''}${L.frame || ''}<g clip-path="url(#${uid}-grid)">${L.wilds || ''}${L.wash || ''}${L.borders || ''}${L.road || ''}${L.rails || ''}${L.blocks || ''}${L.hachure || ''}${L.lanes || ''}</g>${L.walls || ''}<g class="hits">${L.hit || ''}</g></g>
      ${L.core || ''}${L.gates || ''}<g aria-hidden="true">${L.labels || ''}${L.bars || ''}${L.compass || ''}${L.title || ''}${L.note || ''}</g>${L.pins || ''}
    </svg>`;
    return { svg, info, aspect: vw / vh };
  }

  /* a map tree: a scalloped crown with a short trunk and a shaded side */
  function tree(x, y, r, seed) {
    const rr = rng(seed), n = 7, pts = [];
    let d = '';
    for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2 + rr() * 0.3, a1 = (i + 1) / n * Math.PI * 2, am = (a0 + a1) / 2, rb = r * (1.28 + rr() * 0.12);
      pts.push([x + Math.cos(a0) * r, y + Math.sin(a0) * r * 0.92]);
      d += (i ? '' : `M${u(x + Math.cos(a0) * r)} ${u(y + Math.sin(a0) * r * 0.92)}`) + `Q${u(x + Math.cos(am) * rb)} ${u(y + Math.sin(am) * rb * 0.92)} ${u(x + Math.cos(a1) * r)} ${u(y + Math.sin(a1) * r * 0.92)}`; }
    return `<path d="M${u(x)} ${u(y + r * 0.6)}v${u(r * 0.9)}" stroke="${INK_SOFT}" stroke-width="${u(0.05)}" stroke-linecap="round"/>`
      + `<path d="${d}Z" fill="#a7b585" fill-opacity=".75" stroke="${INK_SOFT}" stroke-width="${u(0.045)}" stroke-linejoin="round"/>`
      + `<path d="M${u(x + r * 0.15)} ${u(y + r * 0.75)}Q${u(x + r * 0.95)} ${u(y + r * 0.6)} ${u(x + r * 0.95)} ${u(y - r * 0.1)}" stroke="${INK_SOFT}" stroke-width="${u(0.035)}" fill="none" opacity=".6"/>`;
  }
  /* Union of all pavement cells on a 5x sub-grid (roads 0.6 tile wide, joined to their neighbours, full 2x2 blocks
     paved solid), traced into closed loops: outer edges clockwise, holes (city blocks) the other way. */
  function expand(path) {
    const out = [];
    (path || []).forEach(p => {
      const x = Math.round(p[0]), y = Math.round(p[1]);
      if (!out.length) { out.push([x, y]); return; }
      let [cx, cy] = out[out.length - 1];
      while (cx !== x) { cx += cx < x ? 1 : -1; out.push([cx, cy]); }
      while (cy !== y) { cy += cy < y ? 1 : -1; out.push([cx, cy]); }
    });
    return out;
  }
  function roadOutline(m) {
    const K = 5, GW = m.W * K, GH = m.H * K, cells = new Set(), grid = new Uint8Array(GW * GH);
    m.streets.forEach(st => { if (st.type !== 'rail') expand(st.path).forEach(([x, y]) => cells.add(x + ',' + y)); });
    if (!cells.size) return [];
    const has = (x, y) => cells.has(x + ',' + y);
    const fill = (x0, y0, x1, y1) => { for (let j = Math.max(0, y0); j < Math.min(GH, y1); j++) for (let i = Math.max(0, x0); i < Math.min(GW, x1); i++) grid[j * GW + i] = 1; };
    cells.forEach(k => {
      const [x, y] = k.split(',').map(Number), X = x * K, Y = y * K;
      fill(X + 1, Y + 1, X + 4, Y + 4);
      if (has(x + 1, y)) fill(X + 4, Y + 1, X + 6, Y + 4);
      if (has(x, y + 1)) fill(X + 1, Y + 4, X + 4, Y + 6);
      if (has(x + 1, y) && has(x, y + 1) && has(x + 1, y + 1)) fill(X + 4, Y + 4, X + 6, Y + 6);
    });
    const on = (i, j) => i >= 0 && j >= 0 && i < GW && j < GH && grid[j * GW + i] === 1;
    const out = new Map(), vk = (x, y) => x * 10000 + y;
    const edge = (x0, y0, x1, y1) => { const k = vk(x0, y0); if (!out.has(k)) out.set(k, []); out.get(k).push([x1, y1]); };
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      if (!on(i, j)) continue;
      if (!on(i, j - 1)) edge(i, j, i + 1, j);
      if (!on(i + 1, j)) edge(i + 1, j, i + 1, j + 1);
      if (!on(i, j + 1)) edge(i + 1, j + 1, i, j + 1);
      if (!on(i - 1, j)) edge(i, j + 1, i, j);
    }
    const loops = [];
    out.forEach((list, k0) => {
      while (list.length) {
        const sx = Math.floor(k0 / 10000), sy = k0 % 10000, pts = [[sx, sy]];
        let [x, y] = list.pop();
        let guard = 0;
        while ((x !== sx || y !== sy) && guard++ < 100000) {
          pts.push([x, y]);
          const nx = out.get(vk(x, y));
          if (!nx || !nx.length) break;
          [x, y] = nx.pop();
        }
        // drop collinear points
        const simple = pts.filter((p, i) => {
          const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length];
          return (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) !== 0;
        });
        if (simple.length >= 3) loops.push(simple.map(p => [p[0] / K, p[1] / K]));
      }
    });
    return loops;
  }

  function circlePts(cx, cy, r, n) { const o = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return o; }
  function shade(hex, k) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return INK;
    const n = parseInt(m[1], 16), ch = [n >> 16, (n >> 8) & 255, n & 255].map(c => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k));
    return '#' + ch.map(c => c.toString(16).padStart(2, '0')).join('');
  }
  function gateName(m, g) { if (g.name) return g.name; const d = m.byId[g.district]; return d ? d.name.replace(/\s+(Ward|Lane|Market|Common|Green|Square|Quarter|District)$/i, '') + ' Gate' : 'Gate'; }
  function wallName(m, w) { if (w.name) return w.name; const d = m.byId[w.district]; const side = w.axis === 'x' ? (w.n[1] < 0 ? 'north' : 'south') : (w.n[0] < 0 ? 'west' : 'east'); return (d ? d.name + ', ' : '') + side + ' wall'; }

  /* ------------------------------------------------------------------ health bar HTML (H's ink bar when present) */
  function barHTML(frac) {
    const hp = Study.hpbar;
    if (hp && typeof hp.html === 'function') { try { const h = hp.html(frac, { style: 'ink' }); if (h) return h; } catch (e) { /* fall back */ } }
    const f = clamp01(frac);
    return `<span class="m-bar" role="img" aria-label="${pct(f)} health"><span style="width:${(f * 100).toFixed(1)}%;background:${hpColor(f)}"></span></span>`;
  }
  /* If H's ink bar is an <svg>, swap it in for our own bars on the map too (nested svg stays crisp). */
  function adoptBars(svg) {
    const hp = Study.hpbar;
    if (!hp || typeof hp.html !== 'function') return;
    svg.querySelectorAll('g.hp').forEach(g => {
      let h; try { h = hp.html(Number(g.dataset.frac), { style: 'ink' }); } catch (e) { return; }
      const tpl = document.createElement('template'); tpl.innerHTML = String(h || '').trim();
      const el = tpl.content.firstElementChild;
      if (!el || el.localName !== 'svg') return;
      const [x, y, w, hh] = g.dataset.box.split(' ');
      const nested = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      Array.from(el.attributes).forEach(a => { if (!/^(width|height|x|y|style|class)$/.test(a.name)) nested.setAttribute(a.name, a.value); });
      nested.setAttribute('x', x); nested.setAttribute('y', y); nested.setAttribute('width', w); nested.setAttribute('height', hh);
      nested.setAttribute('preserveAspectRatio', 'none');
      nested.innerHTML = el.innerHTML;
      g.replaceChildren(nested);
    });
  }

  /* ------------------------------------------------------------------ side cards */
  function legendIcon(inner, box) { return `<svg class="m-ico" viewBox="${box || `${u(-0.85)} ${u(-0.85)} ${u(1.7)} ${u(1.7)}`}" aria-hidden="true" focusable="false">${inner}</svg>`; }
  function legendHTML(m) {
    const rows = [
      [legendIcon(sticker(0, -0.12, 'gatling', 2, 'lg1'), `${u(-1)} ${u(-1)} ${u(2)} ${u(2)}`), 'Tower sticker', 'stars = level'],
      [legendIcon(pin(0, 0.45, 'lg2')), 'Empty slot', 'build here'],
      [legendIcon(`<path d="M${u(-0.8)} 0H${u(0.8)}" stroke="${INK}" stroke-width="${u(0.52)}"/><path d="M${u(-0.8)} 0H${u(0.8)}" stroke="#d6c3a0" stroke-width="${u(0.28)}"/><rect x="${u(-0.4)}" y="${u(-0.45)}" width="${u(0.22)}" height="${u(0.22)}" fill="${INK}"/><rect x="${u(0.25)}" y="${u(-0.45)}" width="${u(0.22)}" height="${u(0.22)}" fill="${INK}"/>`), 'Town wall', ''],
      [legendIcon(`<path d="M${u(-0.8)} ${u(0.3)}H${u(0.5)}" stroke="${RED}" stroke-width="${u(0.1)}" stroke-dasharray="${u(0.3)} ${u(0.2)}"/><path d="M${u(0.2)} ${u(0.05)}L${u(0.7)} ${u(0.3)}L${u(0.2)} ${u(0.55)}" fill="none" stroke="${RED}" stroke-width="${u(0.12)}" stroke-linecap="round" stroke-linejoin="round"/>` + skull(-0.45, -0.35, 0.9)), 'Horde road', 'toward a gate'],
      [legendIcon(inkBar(-0.8, -0.18, 1.6, 0.36, 0.62, 'lg5')), 'Health', 'only when damaged'],
      [legendIcon(`<path d="M${u(-0.75)} ${u(-0.6)}H${u(0.75)}V${u(0.6)}H${u(-0.75)}Z" fill="url(#lg-ovr)"/><defs><pattern id="lg-ovr" width="${u(0.45)}" height="${u(0.45)}" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><path d="M0 0V${u(0.45)}" stroke="${RED}" stroke-width="1.6" opacity=".7"/></pattern></defs>`), 'Overrun', 'wall breached']
    ];
    return `<summary class="m-card-title">Legend</summary><ul class="m-legend">${rows.map(r => `<li>${r[0]}<span><b>${r[1]}</b>${r[2] ? `<small>${r[2]}</small>` : ''}</span></li>`).join('')}</ul>`;
  }
  function forecastHTML(m, lv) {
    const en = (m.names.enemies && m.names.enemies.hz_small && m.names.enemies.hz_small.name) || 'small zombie';
    const items = m.walls.map(w => ({ n: wallName(m, w), f: lv.hp(w.id) })).concat(m.gates.map(g => ({ n: gateName(m, g), f: lv.hp(g.id) })));
    const weakest = items.sort((a, b) => a.f - b.f)[0];
    const built = m.slots.filter(s => lv.defs[s.id]).length;
    const breaches = items.filter(i => i.f <= 0).length;
    return `<h3 class="m-card-title">Tonight's forecast</h3>
      <p class="m-fc-main">Fog off the moor. A handful of <b>${esc(en)}s</b> expected at the gates.</p>
      <p class="m-threat"><span>Threat</span><span class="m-dots" role="img" aria-label="Threat 1 of 5">${'<i class="on"></i>' + '<i></i>'.repeat(4)}</span><span>low</span></p>
      <ul class="m-ledger">
        <li><span>Towers</span><b>${built} of ${m.slots.length} slots</b></li>
        ${weakest ? `<li><span>Weakest</span><b>${esc(weakest.n)} · ${pct(weakest.f)}</b></li>` : ''}
        <li><span>Breaches</span><b>${breaches ? breaches : 'none'}</b></li>
      </ul>
      <p class="m-sample">Waves arrive while you focus.</p>`;
  }

  /* ------------------------------------------------------------------ the component */
  let host = null, getState = null, cur = null, uidN = 0, sig = '', shown = true, clockTimer = 0, pinned = null;

  function mount(el, gs) {
    host = el; getState = typeof gs === 'function' ? gs : () => null;
    host.classList.add('mayor');
    host.innerHTML = `<div class="mayor-sheet" data-ref="sheet"></div>
      <aside class="mayor-side" aria-label="Mayor's notes">
        <h2 class="office-title">Mayor’s office</h2>
        <section class="m-card m-forecast" data-ref="forecast"></section>
        <details class="m-card m-legend-card" data-ref="legend"></details>
      </aside>
      <div class="mayor-note" data-ref="note" role="tooltip" id="mayor-note-${++uidN}" hidden></div>`;
    host.addEventListener('pointerover', onOver);
    host.addEventListener('pointerout', onOut);
    host.addEventListener('focusin', onFocus);
    host.addEventListener('focusout', onBlur);
    host.addEventListener('click', onClick);
    host.addEventListener('keydown', onKey);
    const lg = ref('legend');
    if (lg) lg.open = !(window.matchMedia && matchMedia('(max-width: 699.98px)').matches);
    render(true);
    tickClock();
    return api;
  }

  const ref = k => host && host.querySelector(`[data-ref="${k}"]`);

  let mapZoom = 1;
  function sizeMap() {
    const svg = ref('sheet')?.querySelector('svg');
    if (!svg || !cur) return;
    const [x,y,w,h] = cur.box;
    const width = w / mapZoom, height = h / mapZoom;
    svg.setAttribute('viewBox', [x+(w-width)/2,y+(h-height)/2,width,height].join(' '));
  }

  function render(force) {
    if (!host) return;
    const st = getState ? getState() : null;
    const town = (st?.totals && window.StudyRules?.townFor(st)) || window.STUDY_TOWN;
    const o = st && (st.siege || st.town), t = o ? JSON.stringify([o.hp, o.defences]) : '';
    const key = (town ? (town.bounds || ['full']).join(':') : '-') + '|' + (window.STUDY_NAMES ? 'N' : '-') + '|' + (Study.hpbar ? 'H' : '-') + '|' + t;
    if (!force && key === sig) return;
    sig = key;
    const sheet = ref('sheet');
    if (!town) {
      cur = null;
      sheet.innerHTML = '<p class="mayor-empty">The town survey hasn\'t arrived yet.<br>Your timer and planner work without it.</p>';
      ref('forecast').innerHTML = ''; ref('legend').innerHTML = '';
      return;
    }
    const m = model(town), lv = live(m, st), uid = 'mm' + uidN;
    const out = build(m, lv, uid);
    cur = { m, lv, info: out.info };
    sheet.style.setProperty('--map-aspect', out.aspect.toFixed(4));
    sheet.innerHTML = out.svg;
    const svg = sheet.querySelector('svg');
    const box = svg.getAttribute('viewBox').split(/\s+/).map(Number);
    if (town.bounds) {
      const [lo,hi] = town.bounds;
      cur.box = [u(lo-2),u(lo-2),u(hi-lo+5),u(hi-lo+5)];
    } else cur.box = box;
    sheet.style.setProperty('--map-aspect', (cur.box[2] / cur.box[3]).toFixed(4));
    sizeMap();
    adoptBars(svg);
    svg.querySelectorAll('.mk').forEach(g => g.setAttribute('aria-describedby', ref('note').id));
    ref('forecast').innerHTML = forecastHTML(m, lv);
    ref('legend').innerHTML = legendHTML(m);
    adoptBars(ref('legend'));
    tickClock(true);
    if (pinned) { const el = svg.querySelector(`.mk[data-id="${CSS.escape(pinned)}"]`); if (el) showNote(el); else hideNote(true); }
  }

  /* clock hands show the real time; they move once a minute while the map is visible */
  function tickClock(once) {
    if (!host) return;
    const g = host.querySelector('.m-hands');
    if (g) {
      const d = new Date(), cx = Number(g.dataset.cx), cy = Number(g.dataset.cy);
      const hm = (d.getHours() % 12 + d.getMinutes() / 60) * 30, mm = d.getMinutes() * 6;
      g.querySelector('.m-hour').setAttribute('transform', `rotate(${hm.toFixed(1)} ${cx} ${cy})`);
      g.querySelector('.m-min').setAttribute('transform', `rotate(${mm} ${cx} ${cy})`);
    }
    if (once) return;
    clearTimeout(clockTimer);
    clockTimer = setTimeout(tickClock, 60000 - (Date.now() % 60000) + 50);
  }

  /* note card */
  function targetOf(e) {
    const t = e.target && e.target.closest ? e.target.closest('.mk, .mk-hit') : null;
    return t && host.contains(t) ? t : null;
  }
  function onOver(e) { const t = targetOf(e); if (t && !pinned) showNote(t); }
  function onOut(e) { const t = targetOf(e); if (t && !pinned && !(e.relatedTarget && t.contains(e.relatedTarget))) hideNote(); }
  function onFocus(e) { const t = targetOf(e); if (t) { pinned = null; showNote(t); } }
  function onBlur(e) { const t = targetOf(e); if (t && !(e.relatedTarget && host.contains(e.relatedTarget) && e.relatedTarget.closest('.mk'))) { pinned = null; hideNote(); } }
  function onClick(e) {
    const t = targetOf(e);
    if (!t) { if (pinned) { pinned = null; hideNote(); } return; }
    pinned = pinned === t.dataset.id ? null : t.dataset.id;
    if (pinned) showNote(t); else hideNote();
  }
  function onKey(e) {
    if (e.key === 'Escape') { pinned = null; hideNote(); return; }
    const t = targetOf(e);
    if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pinned = pinned === t.dataset.id ? null : t.dataset.id; if (pinned) showNote(t); else hideNote(); }
  }

  function showNote(t) {
    const note = ref('note'), i = cur && cur.info[t.dataset.id];
    if (!note || !i) return;
    let h = `<p class="m-note-kind">${esc(i.kind || '')}</p><p class="m-note-title">${esc(i.title)}</p>`;
    if (i.frac != null) h += `<div class="m-note-hp">${barHTML(i.frac)}<span>${i.max ? `${Math.round(i.frac * i.max)} / ${i.max} hp` : pct(i.frac) + ' health'}</span></div>`;
    if (i.text) h += `<p class="m-note-text">${esc(i.text)}</p>`;
    if (i.list && i.list.length) h += `<ul class="m-note-list">${i.list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
    const wasHidden = note.hidden;
    note.innerHTML = h;
    note.hidden = false;
    host.querySelectorAll('.mk.is-on, .mk-hit.is-on').forEach(x => x.classList.remove('is-on'));
    t.classList.add('is-on');
    // place it beside the marker, inside the window
    const hr = host.getBoundingClientRect(), tr = t.getBoundingClientRect(), nr = note.getBoundingClientRect();
    let x = tr.right - hr.left + 10, y = tr.top - hr.top + tr.height / 2 - nr.height / 2;
    if (x + nr.width > hr.width - 6) x = tr.left - hr.left - nr.width - 10;
    if (x < 6) { x = Math.min(Math.max(6, tr.left - hr.left + tr.width / 2 - nr.width / 2), hr.width - nr.width - 6); y = tr.bottom - hr.top + 8; if (y + nr.height > hr.height - 6) y = tr.top - hr.top - nr.height - 8; }
    y = Math.max(6, Math.min(y, hr.height - nr.height - 6));
    note.style.left = Math.round(x) + 'px'; note.style.top = Math.round(y) + 'px';
    if (wasHidden && !reduced.matches && note.animate) note.animate([{ transform: 'translateY(4px) rotate(-1.5deg) scale(.97)' }, { transform: 'rotate(-0.6deg)' }], { duration: 160, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  function hideNote() {
    const note = ref('note'); if (note) note.hidden = true;
    if (host) host.querySelectorAll('.is-on').forEach(x => x.classList.remove('is-on'));
  }

  const api = {
    mount,
    setState() { render(false); },
    zoomBy(step) { mapZoom = Math.max(.65, Math.min(3, mapZoom + step)); sizeMap(); },
    show(on) {
      if (!host) return;
      on = on !== false;
      const was = shown; shown = on;
      host.hidden = !on;
      if (on) { render(false); tickClock(); } else { clearTimeout(clockTimer); pinned = null; hideNote(); }
      const sheet = ref('sheet');
      if (on && !was && sheet && !reduced.matches && sheet.animate) sheet.animate([{ transform: 'translateY(10px) rotate(-.8deg)' }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
    },
    /* test hooks (read-only) */
    get info() { return cur ? cur.info : null; },
    refresh() { render(true); }
  };
  Study.mayor = api;
}());
