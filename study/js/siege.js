/* Study.siege — the isometric defence view (CONTRACTS-v0.2 §5; ported from portfolio renderer/town).
   Renders window.STUDY_TOWN: ground + autotiled streets (baked once), depth-sorted buildings/props, wall segments and
   gates (hp fraction -> intact | damaged | breached sprite), defences on their slots, health bars, golden-hour tint.
   Camera: always a whole-number scale (1x, or 2x on big windows), never smoothed; it frames part of the town and
   slowly tours the gates (pausing on each), static under reduced motion; lookAt(id) pins it (the simulation will
   point it at the district under attack). Redraws only when something changed (state, size, camera pixel,
   an animation frame). Increment 1: ambient idle only. A units[] layer joins the depth sort so the
   later simulation can add moving enemies (setUnits) without touching this file's structure.
   API: Study.siege = { mount(canvas, getState), setState(state), show(on), setUnits(list), onLayer(name, fn),
                        resize(), lookAt(id), tour(), stats, debug }.
   State (all optional): { siege: { hp: { <wall|gate id>: 0..1 }, defences: [{ slot, type, level, hp, maxHp }] } }
   overrides the town's `demo`. */
(function () {
  'use strict';
  const Study = window.Study = window.Study || {};
  const HW = 32, HH = 16;
  const BIT = { N: 1, E: 2, S: 4, W: 8 };
  const BG = '#2a251f';
  const TOWER_TYPES = ['gunner', 'gatling', 'cannon', 'tesla', 'searchlight'];
  // Camera (README "Defence view framing"): 2x only where the 2x view still shows a gate, its towers and a block of
  // houses (>= 550x380 world px, i.e. a window of 1100x760 CSS px); 1x everywhere else (phones: a crop round a gate).
  const CAM = { zoom2W: 1100, zoom2H: 760, speed: 8, pauseMs: 14000, minMoveMs: 4000, lift: 36, inward: 2, lane: 10 };
  // Opaque top of each tower above its ground point (px, measured from siege.png). Only used where the image can't be
  // read (file:// pages); over http(s) Study.isoatlas.top() measures the live art.
  const TOWER_TOP = { gunner: [54, 77, 87], gatling: [38, 47, 60], cannon: [48, 57, 64], tesla: [69, 85, 99], searchlight: [69, 85, 96] };

  const arr = a => (Array.isArray(a) ? a : []);
  const isNum = n => typeof n === 'number' && isFinite(n);
  const key = (x, y) => x + ',' + y;
  const byKey = (a, b) => (a.depth - b.depth) || (a.height - b.height) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const reducedMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ---------- scene ----------
  function expandPath(path) {
    const out = [];
    for (const p of arr(path)) {
      if (!Array.isArray(p) || !isNum(p[0]) || !isNum(p[1])) continue;
      const x = Math.round(p[0]), y = Math.round(p[1]);
      if (!out.length) { out.push([x, y]); continue; }
      let [cx, cy] = out[out.length - 1];
      while (cx !== x) { cx += cx < x ? 1 : -1; out.push([cx, cy]); }
      while (cy !== y) { cy += cy < y ? 1 : -1; out.push([cx, cy]); }
    }
    return out;
  }

  function buildScene(town, atlas) {
    const meta = town.meta || {}, kit = atlas.kit || {}, autotile = kit.autotile || {};
    const gridW = isNum(meta.gridW) ? meta.gridW : 36, gridH = isNum(meta.gridH) ? meta.gridH : 36;
    const sc = { town, gridW, gridH, streets: [], outer: [], drawables: [], slots: [], walls: [], gates: [], lights: [], ring: null, stops: [] };

    // wall ring bbox (tiles)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const wallTiles = new Map(); // tile -> { axis, owner }
    const addWallTile = (x, y, axis, owner, idx = 0) => {
      wallTiles.set(key(x, y), { axis, owner, x, y, idx });
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    };
    for (const w of arr(town.walls)) {
      const axis = w.axis === 'y' ? 'y' : 'x', n = Math.max(1, w.length | 0);
      sc.walls.push(w);
      for (let i = 0; i < n; i++) addWallTile(w.gridX + (axis === 'x' ? i : 0), w.gridY + (axis === 'y' ? i : 0), axis, w, i);
    }
    for (const g of arr(town.gates)) {
      sc.gates.push(g);
      addWallTile(g.gridX, g.gridY, g.axis === 'y' ? 'y' : 'x', g);
    }
    sc.ring = wallTiles.size ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: gridW - 1, y1: gridH - 1 };

    // streets (+ the lanes that lead to the gates) -> autotile
    const sets = { pavement: new Map(), rail: new Map() };
    for (const s of arr(town.streets)) {
      const set = sets[s.type === 'rail' ? 'rail' : 'pavement'];
      for (const t of expandPath(s.path)) set.set(key(t[0], t[1]), t);
    }
    const onBoard = (x, y) => x >= 0 && y >= 0 && x < gridW && y < gridH;
    if (town.drawLanes !== false) for (const l of arr(town.lanes)) {
      const tiles = expandPath(l.path);
      for (const t of tiles) if (!wallTiles.has(key(t[0], t[1]))) sets.pavement.set(key(t[0], t[1]), t);
      // the lane keeps going past the edge of the board (the camera can look beyond it), so it doesn't stop dead
      if (tiles.length > 1) {
        const [ax, ay] = tiles[0], [bx, by] = tiles[1];
        if (ax === 0 || ay === 0 || ax === gridW - 1 || ay === gridH - 1) {
          for (let k = 1; k <= CAM.lane; k++) { const t = [ax + (ax - bx) * k, ay + (ay - by) * k]; if (!onBoard(t[0], t[1])) sets.pavement.set(key(t[0], t[1]), t); }
        }
      }
    }
    for (const name of Object.keys(sets)) {
      const set = sets[name], table = autotile[name];
      set.forEach(t => {
        const [x, y] = t;
        const mask = (set.has(key(x, y - 1)) ? BIT.N : 0) | (set.has(key(x + 1, y)) ? BIT.E : 0) | (set.has(key(x, y + 1)) ? BIT.S : 0) | (set.has(key(x - 1, y)) ? BIT.W : 0);
        const id = table && table[mask];
        if (id) (onBoard(x, y) ? sc.streets : sc.outer).push({ x, y, id, set: name });
      });
    }
    sc.streets.sort((a, b) => (a.x + a.y) - (b.x + b.y) || a.x - b.x);

    // static drawables
    const fp = (item, def) => {
      const s = atlas.sprite(item.pieceId);
      return { w: isNum(item.footprintW) ? item.footprintW : s && s.footprintW || def, h: isNum(item.footprintH) ? item.footprintH : s && s.footprintH || def };
    };
    const add = (d) => {
      d.depth = d.gx + d.w - 1 + d.gy + d.h - 1;
      const s = atlas.sprite(d.pieceId);
      d.height = d.height != null ? d.height : (s ? s.ay : 0);
      d.id = String(d.id);
      sc.drawables.push(d);
      return d;
    };
    const seen = new Set();
    const addBuilding = (b, kind) => {
      if (!b || seen.has(b.id)) return; seen.add(b.id);
      const f = fp(b, 2);
      add({ id: b.id, kind, pieceId: b.pieceId, gx: b.gridX, gy: b.gridY, w: f.w, h: f.h, ref: b });
    };
    if (town.core) addBuilding(Object.assign({ id: town.core.id || 'core' }, town.core), 'building');
    arr(town.buildings).forEach(b => addBuilding(b, 'building'));
    arr(town.props).forEach((p, i) => {
      const f = fp(p, 1);
      add({ id: 'prop-' + i, kind: 'prop', pieceId: p.pieceId, gx: p.gridX, gy: p.gridY, w: f.w, h: f.h, ref: p });
    });

    // wall tiles / gates (state resolved at draw time); corners = a tile with wall neighbours on both axes
    const hasWall = (x, y) => wallTiles.has(key(x, y));
    wallTiles.forEach(t => {
      const horiz = hasWall(t.x - 1, t.y) || hasWall(t.x + 1, t.y), vert = hasWall(t.x, t.y - 1) || hasWall(t.x, t.y + 1);
      const isGate = arr(town.gates).includes(t.owner);
      const corner = !isGate && horiz && vert, n = Math.max(1, t.owner.length | 0);
      // overrun smoke when breached: the gate, and one column per wall segment (two on runs of 6+), not every tile
      const smoke = isGate || (n < 6 ? t.idx === Math.floor(n / 2) : t.idx === Math.floor(n / 4) || t.idx === Math.floor(3 * n / 4));
      add({ id: (isGate ? 'gt:' : 'wl:') + t.owner.id + ':' + t.x + ',' + t.y, kind: isGate ? 'gate' : 'wall', corner, smoke, axis: t.axis, owner: t.owner,
        gx: t.x, gy: t.y, w: 1, h: 1, pieceId: null });
    });

    // camera stops: one per gate, a little inside the wall and lifted so the gate, its towers and the lane all show
    const R = sc.ring, mid = { x: (R.x0 + R.x1 + 1) / 2, y: (R.y0 + R.y1 + 1) / 2 };
    for (const g of arr(town.gates)) {
      const gx = g.gridX + 0.5, gy = g.gridY + 0.5;
      const dx = g.axis === 'y' ? Math.sign(mid.x - gx) : 0, dy = g.axis === 'y' ? 0 : Math.sign(mid.y - gy);   // inward, in tiles
      sc.stops.push({ id: g.id, district: g.district, x: (gx - gy) * HW, y: (gx + gy) * HH - CAM.lift, in: { x: (dx - dy) * HW, y: (dx + dy) * HH } });
    }
    const mw = { x: (mid.x - mid.y) * HW, y: (mid.x + mid.y) * HH };
    sc.stops.sort((a, b) => Math.atan2(a.y - mw.y, a.x - mw.x) - Math.atan2(b.y - mw.y, b.x - mw.x));   // clockwise on screen
    if (!sc.stops.length) sc.stops.push({ id: 'centre', district: null, x: mw.x, y: mw.y - CAM.lift });

    // slots
    arr(town.slots).forEach(s => sc.slots.push(s));
    // lamp-ish lights (from manifest `lights`)
    sc.drawables.forEach(d => { const s = d.pieceId && atlas.sprite(d.pieceId); if (s && s.lights) d.lights = s.lights; });
    return sc;
  }

  // ---------- the view ----------
  function create() {
    const Iso = Study.iso, atlas = Study.isoatlas;
    let canvas = null, ctx = null, getState = () => ({}), town = null, scene = null, ready = false, loadingAtlas = false;
    let visible = false, raf = 0, dirty = true, sizeDirty = true, units = [], override = null, ro = null;
    let lastAtlasCheck = 0, lastDraw = 0, ground = null, glow = null, lawn = null, anims = [], lastOrder = [], atlasKey = '', rm = reducedMotion();
    // tour camera: clock only runs while the view is shown; `pin` = a lookAt() target that holds until tour()
    const tour = { i: -1, mode: 'hold', clock: 0, last: 0, until: 0, from: null, to: null, start: 0, dur: 0, pin: null, pos: null, clampBox: null };
    const cam = new Iso.Camera();
    let officeShot = null, zoomFactor = 1, modelTown = null;
    const aims = new Map();
    let manual = false, drag = null, waveUnits = [], lastWaveTick = -Infinity, clockOffset = 0;
    const hooks = { effects: [], overlay: [] };
    const stats = { scale: 1, dpr: 1, zoom: 1, redraws: 0, drawn: 0, culled: 0, bars: 0, ready: false, sources: [], missing: [], camera: null };

    // ----- data from state -----
    const demo = () => (override && override.siege) || (town && town.demo) || {};
    const hpFrac = id => { const h = (demo().hp || (town && town.demo && town.demo.hp) || {})[id]; return isNum(h) ? Math.max(0, Math.min(1, h)) : 1; };
    const defences = () => {
      const list = (override && override.siege && override.siege.defences) || (town && town.demo && town.demo.defences) || [];
      const bySlot = new Map(); arr(list).forEach(d => bySlot.set(d.slot, d));
      return bySlot;
    };

    // ----- sizing + framing -----
    function measure() {
      const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      const cssW = Math.max(1, r.width || canvas.clientWidth || 300), cssH = Math.max(1, r.height || canvas.clientHeight || 150);
      cam.setViewport(cssW, cssH, dpr);
      if (canvas.width !== cam.W || canvas.height !== cam.H) { canvas.width = cam.W; canvas.height = cam.H; }
      ctx.imageSmoothingEnabled = false;
      // whole-number backing scale: 1 CSS px per world px, or 2 where the 2x view still shows about a district
      const zoom = cssW >= CAM.zoom2W && cssH >= CAM.zoom2H ? 2 : 1;
      cam.scale = Math.round(zoom * dpr) * zoomFactor;
      stats.scale = cam.scale; stats.dpr = dpr; stats.zoom = cam.zoom; stats.cssW = cssW; stats.cssH = cssH;
    }

    // World-px box of the walled town: the ring diamond (+ margin) united with the sprites standing inside it.
    // The camera centre is clamped so the view stays inside it (the lawn pattern covers anything past the board).
    function frameBox() {
      const R = scene.ring, pad = isNum(town.framePad) ? town.framePad : 3;
      const a = Math.max(0, R.x0 - pad), b = Math.max(0, R.y0 - pad), c = Math.min(scene.gridW, R.x1 + 1 + pad), d = Math.min(scene.gridH, R.y1 + 1 + pad);
      const W = (gx, gy) => ({ x: (gx - gy) * HW, y: (gx + gy) * HH });
      const top = W(a, b), right = W(c, b), bottom = W(c, d), left = W(a, d);
      const box = { minX: left.x, maxX: right.x, minY: top.y, maxY: bottom.y };
      for (const dr of scene.drawables) {
        if (dr.gx < R.x0 - 1 || dr.gy < R.y0 - 1 || dr.gx > R.x1 + 1 || dr.gy > R.y1 + 1) continue;
        const sid = spriteId(dr, true), s = sid && atlas.sprite(sid), g = W(dr.gx + dr.w / 2, dr.gy + dr.h / 2);
        const sw = s ? s.w : 64, ax = s ? s.ax : 32, ay = s ? s.ay : 70;
        box.minX = Math.min(box.minX, g.x - ax); box.maxX = Math.max(box.maxX, g.x - ax + sw);
        box.minY = Math.min(box.minY, g.y - ay - 14); // headroom for a health bar
      }
      return box;
    }

    // ----- sprite choice -----
    function wallSprite(d, frac) {
      const st = frac > 0.5 ? 'intact' : frac > 0 ? 'damaged' : 'breached';
      if (d.kind === 'gate') return 'gt_' + d.axis + '_' + (frac > 0.5 ? 'closed' : st);
      return d.corner && atlas.has('wl_corner') ? 'wl_corner' : 'wl_' + d.axis + '_' + st;
    }
    function spriteId(d, noFrac) {
      if (d.kind === 'wall' || d.kind === 'gate') return wallSprite(d, noFrac ? 1 : hpFrac(d.owner.id));
      if (officeShot?.open && d.id === town.core.id) {
        return atlas.sprite(d.pieceId)?.states?.open || d.pieceId;
      }
      return d.pieceId;
    }

    // ----- ground bake (world scale 1) -----
    function bakeGround() {
      const gw = scene.gridW, gh = scene.gridH, R = scene.ring, hasRing = !!(arr(town.walls).length || arr(town.gates).length);
      const inId = (town.meta && town.meta.ground) || 'ground_cobble', outId = (town.meta && town.meta.groundOutside) || 'ground_lawn';
      const items = [];
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const inside = !hasRing || (x >= R.x0 && x <= R.x1 && y >= R.y0 && y <= R.y1);
        items.push({ id: inside ? inId : outId, x, y });
      }
      for (const s of scene.streets) items.push({ id: s.id, x: s.x, y: s.y });
      let minX = -gh * HW, maxX = gw * HW, minY = 0, maxY = (gw + gh) * HH + 16;
      for (const it of items) {
        const s = atlas.sprite(it.id); if (!s) continue;
        const wx = (it.x - it.y) * HW, wy = (it.x + it.y + 1) * HH;
        minX = Math.min(minX, wx - s.ax); maxX = Math.max(maxX, wx - s.ax + s.w);
        minY = Math.min(minY, wy - s.ay); maxY = Math.max(maxY, wy - s.ay + s.h);
      }
      minX = Math.floor(minX); minY = Math.floor(minY);
      const c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = Math.ceil(maxX - minX); c.height = Math.ceil(maxY - minY);
      g.imageSmoothingEnabled = false; g.translate(-minX, -minY);
      const pt = (x, y, lift = 0) => ({ x: (x - y) * HW, y: (x + y) * HH + lift });
      const poly = pts => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.fill(); };
      g.fillStyle = '#4a5a34'; poly([pt(0, 0), pt(gw, 0), pt(gw, gh), pt(0, gh)]); // under-colour so a missing tile id still reads as ground
      for (const it of items) atlas.draw(g, it.id, (it.x - it.y) * HW, (it.x + it.y + 1) * HH, 1, 0);
      ground = { canvas: c, minX, minY, scaled: null, scaledFor: 0 };
    }

    // Lawn beyond the board: one 64x32 repeat cell (a whole tile + four quarter tiles) as a pattern, aligned to the grid.
    function lawnPattern() {
      if (lawn) return lawn;
      const id = (town.meta && town.meta.groundOutside) || 'ground_lawn';
      if (!atlas.has(id)) return null;
      const c = document.createElement('canvas'); c.width = 64; c.height = 32;
      const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
      for (const [x, y] of [[32, 16], [0, 0], [64, 0], [0, 32], [64, 32]]) atlas.draw(g, id, x, y, 1, 0);
      return (lawn = ctx.createPattern(c, 'repeat'));
    }

    function drawGround() {
      if (!ground) bakeGround();
      const s = cam.scale, W = cam.W, H = cam.H, ox = cam.ox, oy = cam.oy;
      const pat = lawnPattern();
      if (pat && pat.setTransform && window.DOMMatrix) {
        pat.setTransform(new DOMMatrix([s, 0, 0, s, ox - 32 * s, oy]));   // cell origin = world (-32, 0)
        ctx.fillStyle = pat; ctx.fillRect(0, 0, W, H);
      }
      // the board, cropped to the viewport in whole source pixels (s is a whole number: exact nearest-neighbour)
      const c = ground.canvas, mx = ground.minX, my = ground.minY;
      const sx0 = Math.max(0, Math.floor(-ox / s - mx)), sy0 = Math.max(0, Math.floor(-oy / s - my));
      const sx1 = Math.min(c.width, Math.ceil((W - ox) / s - mx)), sy1 = Math.min(c.height, Math.ceil((H - oy) / s - my));
      if (sx1 > sx0 && sy1 > sy0) {
        const dx = Math.round((mx + sx0) * s + ox), dy = Math.round((my + sy0) * s + oy);
        ctx.drawImage(c, sx0, sy0, sx1 - sx0, sy1 - sy0, dx, dy, (sx1 - sx0) * s, (sy1 - sy0) * s);
      }
      // lane run-outs past the edge of the board
      for (const t of scene.outer) {
        const p = cam.project(t.x + 0.5, t.y + 0.5);
        if (p.x < -40 * s || p.x > W + 40 * s || p.y < -24 * s || p.y > H + 24 * s) continue;
        atlas.draw(ctx, t.id, p.x, p.y, s, 0);
      }
    }

    function drawSlotMarkers(taken) {
      const s = cam.scale;
      ctx.save();
      ctx.lineWidth = Math.max(1, Math.round(s)); ctx.strokeStyle = 'rgba(255,226,160,0.55)'; ctx.fillStyle = 'rgba(255,226,160,0.10)';
      if (ctx.setLineDash) ctx.setLineDash([Math.max(2, Math.round(4 * s)), Math.max(2, Math.round(3 * s))]);
      for (const sl of scene.slots) {
        if (taken.has(sl.id)) continue;
        const k = 0.12, p = [cam.project(sl.gridX + k, sl.gridY + k), cam.project(sl.gridX + 1 - k, sl.gridY + k), cam.project(sl.gridX + 1 - k, sl.gridY + 1 - k), cam.project(sl.gridX + k, sl.gridY + 1 - k)];
        ctx.beginPath(); p.forEach((q, i) => (i ? ctx.lineTo(q.x + 0.5, q.y + 0.5) : ctx.moveTo(q.x + 0.5, q.y + 0.5))); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }

    // ----- health bars -----
    // Study.hpbar.draw(ctx, xCentre, yTop, w, frac, { scale, hideFull, mini }). Full-health things get no bar.
    // Scaled with the art (scale = the camera's whole-number scale): the compact 6 px bar at 1x, the 10 px Hollow Creek
    // bar at 2x and up.
    function bar(ctx2, cx, bottomY, frac) {
      const f = Math.max(0, Math.min(1, frac));
      if (f >= 1) return false;
      const tier = f > 0.5 ? '#7ab040' : f >= 0.25 ? '#e0bc4a' : '#d8443a';
      const k = cam.scale, mini = cam.zoom < 2, w = (mini ? 22 : 30) * k, h = (mini ? 6 : 10) * k, y = Math.round(bottomY - h), hb = Study.hpbar;
      if (hb && typeof hb.draw === 'function') {
        try { hb.draw(ctx2, Math.round(cx), y, w, f, { scale: k, hideFull: true, mini }); return true; }
        catch (e) { if (!bar.warned) { bar.warned = 1; console.warn('[siege] Study.hpbar.draw failed, using the fallback bar', e); } }
      }
      const x = Math.round(cx - w / 2);
      ctx2.save();
      ctx2.fillStyle = '#16121a'; ctx2.fillRect(x, y, w, h);
      ctx2.fillStyle = '#24232b'; ctx2.fillRect(x + 2 * k, y + 2 * k, w - 4 * k, h - 4 * k);
      ctx2.fillStyle = tier; ctx2.fillRect(x + 2 * k, y + 2 * k, Math.round((w - 4 * k) * f), h - 4 * k);
      ctx2.restore();
      return true;
    }
    // opaque top (sprite px above the ground point) of a tower / wall / gate sprite
    function artTop(sid, fallback) {
      const t = atlas.top(sid);
      if (isNum(t)) return t;
      const m = /^tw_(\w+)_l(\d)_/.exec(sid);
      if (m && TOWER_TOP[m[1]]) return TOWER_TOP[m[1]][Math.max(1, Math.min(3, +m[2])) - 1];
      return fallback;
    }

    function glowSprite() {
      if (glow) return glow;
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'), grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, 'rgba(255,214,130,0.55)'); grd.addColorStop(0.35, 'rgba(255,190,100,0.22)'); grd.addColorStop(1, 'rgba(255,170,80,0)');
      g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
      return (glow = c);
    }

    function drawTowerEffect(it, scale) {
      const {type, angle, mark, firing, shot} = it.tower;
      if (!mark || !firing || rm) return;
      const sprite = atlas.sprite(it.sid);
      const [mx, my] = sprite?.muzzle || [0, -24];
      const x = it.p.x + (it.flip ? -mx : mx) * scale, y = it.p.y + my * scale;
      const progress = Math.min(1, shot * 2);
      const px = mark.x - x, py = mark.y - y;

      if (type === 'searchlight') {
        // A short pool of light at the lamp. The native cone is drawn down-right.
        ctx.save();
        ctx.translate(Math.round(x), Math.round(y));
        ctx.rotate(angle - Math.atan2(72, 96));
        ctx.globalAlpha = Math.sin(Math.PI * progress) * .8;
        const coneScale = Math.floor(Math.min(scale * .34, Math.hypot(px, py) / 120) * 16) / 16;
        if (coneScale > 0) atlas.draw(ctx, 'fx_beam', 0, 0, coneScale, 0);
        ctx.restore();
        return;
      }

      if (type === 'tesla') {
        // The firing sprite lights up the coil. A quick zap bursts on the target.
        if (progress < .7) {
          ctx.save();
          ctx.globalAlpha = Math.sin(Math.PI * progress / .7);
          atlas.draw(ctx, 'fx_arc', mark.x, mark.y, scale * .65, Math.floor(progress * 5));
          ctx.restore();
        }
        return;
      }

      const cannon = type === 'cannon';
      if (progress < .72) {
        const t = progress / .72;
        const lift = cannon ? Math.sin(Math.PI * t) * 9 * scale : 0;
        atlas.draw(ctx, cannon ? 'pj_shell' : 'pj_tracer',
          x + px * t, y + py * t - lift, scale, Math.floor(t * 2));
      } else {
        const t = (progress - .72) / .28;
        atlas.draw(ctx, cannon ? 'fx_blast' : 'fx_spark', mark.x, mark.y,
          scale * .6, Math.floor(t * (cannon ? 5 : 3)));
      }
    }

    // ----- render -----
    function render() {
      const s = cam.scale, W = cam.W, H = cam.H, now = rm ? 0 : Date.now();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = false; ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
      stats.redraws++;
      if (!ready || !scene) return;
      drawGround();
      const taken = defences(); drawSlotMarkers(taken);

      const list = [], bars = [], lamps = [], margin = 80 * s;
      anims = [];
      const push = (it) => {
        const r = atlas.rect(it.sid, it.p.x, it.p.y, s);
        if (r.x - margin >= W || r.y - margin >= H || r.x + r.w + margin <= 0 || r.y + r.h + margin <= 0) { stats.culled++; return; }
        it.r = r; list.push(it);
        const sp = atlas.sprite(it.sid);
        if (sp && sp.frames > 1 && sp.frameMs > 0 && !rm) anims.push({ id: it.sid, frame: it.f });
      };
      stats.culled = 0;
      for (const d of scene.drawables) {
        const sid = spriteId(d); if (!sid) continue;
        const p = cam.project(d.gx + d.w / 2, d.gy + d.h / 2);
        push({ depth: d.depth, height: d.height, id: d.id, sid, p, f: atlas.frameAt(sid, now), d });
      }
      // defences on their slots
      const slotById = new Map(scene.slots.map(sl => [sl.id, sl]));
      taken.forEach((df, slotId) => {
        const sl = slotById.get(slotId); if (!sl) return;
        const type = TOWER_TYPES.includes(df.type) ? df.type : 'gunner', lvl = Math.max(1, Math.min(3, df.level | 0 || 1));
        const p = cam.project(sl.gridX + .5, sl.gridY + .5);
        const power = override?.siege?.powers || {};
        const range = Math.min(14, 8 + (power.reach || 0) * .8);
        let target = null, nearest = range;
        for (const unit of waveUnits) {
          const distance = Math.hypot(unit.gx - sl.gridX - .5, unit.gy - sl.gridY - .5);
          if (!unit.death && distance < nearest) { target = unit; nearest = distance; }
        }
        const period = Math.max(410, 980 - (power.rapid || 0) * 95);
        const shot = ((now + sl.gridX * 31 + sl.gridY * 57) % period) / period;
        const firing = !!target && shot < .5;
        const sid = 'tw_' + type + '_l' + lvl + (firing ? '_fire' : '_idle');
        const frac = df.maxHp > 0 ? Math.max(0, Math.min(1, df.hp / df.maxHp)) : 1;
        const mark = target && cam.project(target.gx, target.gy, 14);
        const facing = mark ? Math.atan2(mark.y - p.y, mark.x - p.x) : aims.get(slotId) || 0;
        let angle = aims.get(slotId) ?? 0;
        const turn = Math.atan2(Math.sin(facing-angle), Math.cos(facing-angle));
        angle += (rm ? 1 : .29) * turn;
        aims.set(slotId, angle);
        push({depth:sl.gridX+sl.gridY,height:100,id:'tw:'+slotId,sid,p,
          f: firing && !rm ? Math.floor(shot * period / (atlas.sprite(sid)?.frameMs || 100)) : atlas.frameAt(sid,now),
          flip:Math.cos(angle)<0,tower:{frac,sl,type,angle,mark,firing,shot}});
      });
      // Residents keep walking when the town is viewed outside a focus session.
      const residents = !town.bounds ? [] : Array.from({length:Math.min(5, 2 + Math.floor((town.bounds[1]-21)/2))}, (_,i) => {
        const [a,b] = town.bounds, length = b-a-2, step = (now/1700 + i * 2.25) % (length*2);
        const east = step < length, gx = a+1.5 + (east ? step : length*2-step), gy = i%2 ? a+1.5 : b-.5;
        return {id:'resident-'+i,gx,gy,pieceId:'auto_newsboy_'+(east?'se':'nw'),frame:Math.floor(now/100)};
      });
      // units layer (later: enemies). depth = current tile, like the portfolio walkers
      for (const u of units.concat(waveUnits, residents)) {
        const p = cam.project(u.gx, u.gy, u.heightPx || 0);
        const frames = atlas.sprite(u.pieceId)?.frames || 1;
        const frame = rm ? 0 : u.death ? Math.min(u.frame, frames - 1) : (u.frame || 0) % frames;
        push({ depth: Math.floor(u.gx) + Math.floor(u.gy), height: 0, id: 'u:' + u.id, sid: u.pieceId, p, f: frame, flip: !!u.flip, unit: u });
      }
      list.sort(byKey);
      lastOrder = list.map(it => it.id);

      // breached walls/gates smoke (drawn in the sort, just in front of the broken piece)
      for (const it of list) {
        atlas.draw(ctx, it.sid, it.p.x, it.p.y, s, it.f, it.flip);
        const d = it.d;
        if (d && (d.kind === 'wall' || d.kind === 'gate') && it.sid.indexOf('breached') > 0 && atlas.has('fx_overrun_smoke') && d.smoke && !d.corner) {
          const fid = 'fx_overrun_smoke', sp = atlas.sprite(fid);
          atlas.draw(ctx, fid, it.p.x, it.p.y, s, atlas.frameAt(fid, now));
          if (sp && sp.frames > 1 && !rm) anims.push({ id: fid, frame: atlas.frameAt(fid, now) });
        }
        if (d && d.lights && it.r) for (const l of d.lights) lamps.push({ x: it.r.x + l.x * s, y: it.r.y + l.y * s });
        if (it.tower) drawTowerEffect(it, s);
        if (it.tower) bars.push({ x: it.p.x, y: it.p.y - (artTop(it.sid, 80) + 3) * s, frac: it.tower.frac });
        if (it.unit && it.unit.maxHp > 0 && it.unit.hp < it.unit.maxHp) {
          const sp = atlas.sprite(it.sid);
          bars.push({ x: it.p.x, y: it.p.y - (sp ? sp.ay : 40) * s - 2 * s, frac: it.unit.hp / it.unit.maxHp });
        }
      }
      stats.drawn = list.length;
      runHooks('effects');

      // golden-hour grade, like the portfolio town
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#ffe2b8'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(255,170,80,0.06)'; ctx.fillRect(0, 0, W, H);

      // lamp glow
      if (lamps.length) {
        const g = glowSprite(), gs = Math.round(34 * Math.max(0.6, s));
        ctx.globalCompositeOperation = 'lighter';
        for (const l of lamps) ctx.drawImage(g, Math.round(l.x - gs / 2), Math.round(l.y - gs / 2), gs, gs);
        ctx.globalCompositeOperation = 'source-over';
      }

      stats.bars = 0;
      for (const b of bars) if (b.y > -20 * s && b.y < H + 20 * s && b.x > -40 * s && b.x < W + 40 * s && bar(ctx, b.x, b.y, b.frac)) stats.bars++;
      ctx.imageSmoothingEnabled = false;
      runHooks('overlay');
    }

    const hookView = () => ({ project: (gx, gy, h) => cam.project(gx, gy, h), scale: cam.scale, dpr: cam.dpr, camera: cam, atlas, now: Date.now(), width: cam.W, height: cam.H });
    function runHooks(name) {
      for (const fn of hooks[name]) {
        ctx.save();
        try { fn(ctx, hookView()); } catch (e) { console.error('[siege] ' + name + ' hook failed', e); }
        ctx.restore(); ctx.imageSmoothingEnabled = false;
      }
    }

    // ----- lifecycle -----
    function prepare() {
      town = modelTown = (override?.totals && window.StudyRules?.townFor(override)) || window.STUDY_TOWN || null;
      if (!town) { stats.error = 'window.STUDY_TOWN missing'; return false; }
      scene = buildScene(town, atlas); ground = null; lawn = null; tour.clampBox = null; tour.pos = null; tour.i = -1;
      sizeDirty = true; dirty = true; ready = true;
      stats.ready = true; stats.sources = atlas.sources(); stats.scene = { streets: scene.streets.length, drawables: scene.drawables.length, ring: scene.ring };
      return true;
    }
    function ensureAtlas() {
      const key2 = ['ATLAS_MANIFEST', 'STUDY_ATLAS_SIEGE', 'STUDY_ATLAS_HORDE'].map(n => (window[n] ? 1 : 0)).join('');
      if (loadingAtlas || key2 === atlasKey) return;
      loadingAtlas = true; atlasKey = key2;
      atlas.load().then(() => { loadingAtlas = false; prepare(); kick(); }, e => { loadingAtlas = false; console.error('[siege] atlas load failed', e); });
    }
    function applySize() {
      if (!canvas) return;
      measure();
      if (scene) { if (!tour.clampBox) tour.clampBox = frameBox(); placeCamera(); }
      stats.scale = cam.scale; stats.zoom = cam.zoom; stats.box = tour.clampBox;
      sizeDirty = false; dirty = true;
    }

    // ----- camera tour -----
    // Holds on a gate for CAM.pauseMs, then eases to the next gate at about CAM.speed CSS px/s (smoothstep, so it
    // starts and stops gently). The clock only runs while the view is shown. Reduced motion: no tour, no easing.
    function clampPos(p) {
      const b = tour.clampBox; if (!b) return p;
      const vw = cam.W / cam.scale, vh = cam.H / cam.scale;
      const cl = (v, lo, hi) => (hi - lo <= 0 ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
      return { x: cl(p.x, b.minX + vw / 2, b.maxX - vw / 2), y: cl(p.y, b.minY + vh / 2, b.maxY - vh / 2) };
    }
    function firstStop() {
      // start where it hurts most: the weakest gate (ties: the first one round the ring)
      let best = 0, low = 2;
      scene.stops.forEach((st, i) => { const f = hpFrac(st.id); if (f < low - 1e-9) { low = f; best = i; } });
      return best;
    }
    function stepTour(now) {
      if (!scene) return;
      if (manual) return;
      if (town.bounds) {
        const mid = (town.bounds[0] + town.bounds[1] + 1) / 2;
        tour.pos = clampPos(findTarget(tour.pin) || {x:0,y:mid * 2 * HH - 68});
        return;
      }
      const dt = tour.last ? Math.min(250, Math.max(0, now - tour.last)) : 0;
      tour.last = now; tour.clock += dt;
      if (tour.i < 0) { tour.i = firstStop(); tour.pos = clampPos(stopPoint(scene.stops[tour.i])); tour.mode = 'hold'; tour.until = tour.clock + CAM.pauseMs; }
      const target = () => clampPos((tour.pin && findTarget(tour.pin)) || stopPoint(scene.stops[tour.i]));
      if (rm) { tour.pos = target(); tour.mode = 'hold'; tour.until = tour.clock + CAM.pauseMs; return; }
      if (tour.mode === 'hold') {
        if (tour.pin) { tour.pos = target(); return; }
        if (tour.clock < tour.until || scene.stops.length < 2) { tour.pos = target(); return; }
        tour.i = (tour.i + 1) % scene.stops.length;
        moveTo(target());
      }
      if (tour.mode === 'move') {
        const u = Math.min(1, (tour.clock - tour.start) / tour.dur), e = u * u * (3 - 2 * u);
        tour.pos = { x: tour.from.x + (tour.to.x - tour.from.x) * e, y: tour.from.y + (tour.to.y - tour.from.y) * e };
        if (u >= 1) { tour.mode = 'hold'; tour.until = tour.clock + CAM.pauseMs; }
      }
    }
    // A gate stop moved inward so the gate sits about a fifth of the view in from the edge: 2 tiles on a phone,
    // ~6 on a 1x desktop window (so the view is mostly town, not lawn).
    function stopPoint(st) {
      if (!st || !st.in) return st;
      const vw = cam.W / cam.scale, vh = cam.H / cam.scale, n = Math.max(CAM.inward, Math.min(8, Math.min(vw, 2 * vh) * 0.2 / 35.8));
      return { x: st.x + st.in.x * n, y: st.y + st.in.y * n };
    }
    function moveTo(to) {
      const from = tour.pos || to, d = Math.hypot(to.x - from.x, to.y - from.y) * cam.zoom;   // CSS px
      tour.from = from; tour.to = to; tour.start = tour.clock; tour.mode = 'move';
      tour.dur = Math.max(CAM.minMoveMs, d / CAM.speed * 1000 * 1.5);                     // smoothstep peaks at 1.5x the mean
    }
    function placeCamera() {
      if (!scene) return false;
      const p = clampPos(tour.pos || stopPoint(scene.stops[Math.max(0, tour.i)])), ox = cam.ox, oy = cam.oy, sc = cam.scale;
      cam.place(sc, p.x, p.y, true);
      stats.camera = { zoom: cam.zoom, scale: cam.scale, x: Math.round(p.x), y: Math.round(p.y), stop: tour.pin || (scene.stops[tour.i] || {}).id, pinned: !!tour.pin, mode: rm ? 'static' : tour.mode };
      return cam.ox !== ox || cam.oy !== oy;
    }
    function findTarget(id) {
      if (!scene || !id) return null;
      const st = scene.stops.find(t => t.id === id || t.district === id);
      if (st) return stopPoint(st);
      const sl = scene.slots.find(t => t.id === id), w = arr(town.walls).find(t => t.id === id);
      const o = sl ? { x: sl.gridX + 0.5, y: sl.gridY + 0.5 } : w ? { x: w.gridX + (w.axis === 'x' ? w.length / 2 : 0.5), y: w.gridY + (w.axis === 'y' ? w.length / 2 : 0.5) } : null;
      return o && { x: (o.x - o.y) * HW, y: (o.x + o.y) * HH - CAM.lift };
    }
    function cancelOffice() {
      officeShot = null;
      if (canvas) canvas.style.removeProperty('transform');
      dirty = true;
      kick();
    }

    function enterOffice(done, reverse = false) {
      if (rm || !visible || !ready || !scene) return false;
      if (reverse && sizeDirty) applySize();
      const core = scene.drawables.find(d => d.id === town.core?.id);
      const sprite = core && atlas.sprite(core.pieceId);
      if (!sprite?.door || !Number.isFinite(cam.cx)) return false;
      const centre = Iso.gridToWorld(core.gx + core.w / 2, core.gy + core.h / 2);
      const door = sprite.door;
      officeShot = {
        fromX: cam.cx, fromY: cam.cy,
        x: centre.x + door.x + door.w / 2 - sprite.ax,
        y: centre.y + door.y + door.h / 2 - sprite.ay,
        start: performance.now(), done, reverse, open: false
      };
      if (reverse) {
        stepOffice(officeShot.start);
        render();
      }
      kick();
      return true;
    }

    function stepOffice(now) {
      const shot = officeShot;
      if (rm || now - shot.start >= 850) {
        cancelOffice();
        shot.done();
        return;
      }
      const smooth = t => { const p = Math.max(0, Math.min(1, t)); return p * p * (3 - 2 * p); };
      const progress = (now - shot.start) / 850;
      const t = shot.reverse ? 1 - progress : progress;
      const approach = smooth(t / .72);
      const zoom = smooth((t - .24) / .76);
      cam.place(cam.scale, shot.fromX + (shot.x - shot.fromX) * approach, shot.fromY + (shot.y - shot.fromY) * approach, true);
      shot.open = t > .52;
      canvas.style.transform = `scale(${1 + zoom * 3})`;
      dirty = true;
    }

    function tick() {
      raf = 0; if (!visible) return;
      // late art: pick up siege.js / horde.js when they appear after mount
      const now = Date.now();
      if (now - lastAtlasCheck > 1000) { lastAtlasCheck = now; ensureAtlas(); }
      if (sizeDirty) applySize();
      if (officeShot) stepOffice(performance.now());
      else if (ready && scene) { stepTour(performance.now()); if (placeCamera()) dirty = true; }
      if (!visible) return;
      if (override?.session?.phase === 'focus' && now - lastWaveTick >= (rm ? 400 : 65)) {
        lastWaveTick = now;
        const next = window.StudyRules?.waveUnits(override, now + clockOffset) || [];
        if (next.length || waveUnits.length) dirty = true;
        waveUnits = next;
      }
      if (!rm && town?.bounds && now - lastDraw >= 85) dirty = true;
      if (!dirty && anims.length && now - lastDraw >= 100) for (const a of anims) if (atlas.frameAt(a.id, now) !== a.frame) { dirty = true; break; }
      if (dirty) { dirty = false; lastDraw = now; try { render(); } catch (e) { console.error('[siege] render failed', e); } }
      raf = requestAnimationFrame(tick);
    }
    function kick() { if (visible && !raf) raf = requestAnimationFrame(tick); }
    function onResize() { sizeDirty = true; kick(); }

    function pan(dx, dy) {
      if (officeShot || !ready || !tour.pos) return;
      manual = true;
      tour.pin = null;
      tour.mode = 'hold';
      tour.pos = clampPos({x: tour.pos.x + dx / cam.zoom, y: tour.pos.y + dy / cam.zoom});
      dirty = true;
      kick();
    }

    return {
      mount(c, gs) {
        canvas = c; ctx = c.getContext('2d', { alpha: false }); getState = typeof gs === 'function' ? gs : () => ({});
        canvas.tabIndex = 0;
        canvas.addEventListener('pointerdown', event => {
          if (!event.isPrimary || event.button !== 0) return;
          drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
          canvas.setPointerCapture(event.pointerId);
        });
        canvas.addEventListener('pointermove', event => {
          if (!drag || drag.id !== event.pointerId) return;
          pan(drag.x - event.clientX, drag.y - event.clientY);
          drag.x = event.clientX;
          drag.y = event.clientY;
        });
        canvas.addEventListener('lostpointercapture', () => { drag = null; });
        canvas.addEventListener('keydown', event => {
          const d = {ArrowLeft: [-36, 0], ArrowRight: [36, 0], ArrowUp: [0, -36], ArrowDown: [0, 36]}[event.key];
          if (d) { event.preventDefault(); pan(...d); }
        });
        if (ro) ro.disconnect();
        if (window.ResizeObserver) { ro = new ResizeObserver(onResize); ro.observe(c); }
        window.addEventListener('resize', onResize);
        if (window.matchMedia) { const mq = matchMedia('(prefers-reduced-motion: reduce)'); const f = () => { rm = mq.matches; dirty = true; kick(); }; mq.addEventListener ? mq.addEventListener('change', f) : mq.addListener && mq.addListener(f); }
        try { override = getState() || null; } catch (e) { override = null; }
        ensureAtlas(); sizeDirty = true; dirty = true; kick();
      },
      setState(state) {
        override = state || null;
        if (ready && state?.totals && window.StudyRules?.townFor(state) !== modelTown) prepare();
        if (Number.isFinite(state?.now)) clockOffset = state.now - Date.now();
        if (state?.session?.phase !== 'focus') waveUnits = [];
        lastWaveTick = -Infinity;
        dirty = true; ensureAtlas(); kick();
      },
      show(on) {
        visible = !!on;
        tour.last = 0;   // the tour clock pauses while hidden
        if (visible) { sizeDirty = true; dirty = true; ensureAtlas(); kick(); }
        else if (raf) { cancelAnimationFrame(raf); raf = 0; }
      },
      resize: onResize,
      zoomBy(step) {
        zoomFactor = Math.round(Math.max(.4, Math.min(2.8, zoomFactor + step)) * 100) / 100;
        if (tour.pos) manual = true;
        onResize();
      },
      enterOffice, cancelOffice,
      // Point the camera at a gate, district, slot or wall id and hold there (the simulation: the district under
      // attack). Returns false for an unknown id. tour() goes back to touring the gates.
      lookAt(id, instant = false) {
        const t = findTarget(id); if (!t) return false;
        manual = false;
        tour.pin = id; if (!instant && !rm && tour.pos) moveTo(clampPos(t)); else { tour.pos = clampPos(t); tour.mode = 'hold'; }
        kick(); return true;
      },
      tour() {
        if (!tour.pin && !manual) return;
        if (manual) tour.i = -1;
        manual = false; tour.pin = null; tour.mode = 'hold'; tour.until = tour.clock + CAM.pauseMs; kick();
      },
      findAttack() {
        const target = waveUnits[0]?.target;
        return !!target && this.lookAt(target, true);
      },
      setUnits(list) { units = arr(list); dirty = true; kick(); },
      onLayer(name, fn) {
        if (!hooks[name]) { console.error('[siege] unknown layer ' + name); return () => {}; }
        hooks[name].push(fn); dirty = true;
        return () => { const i = hooks[name].indexOf(fn); if (i >= 0) hooks[name].splice(i, 1); dirty = true; };
      },
      reload() { atlasKey = ''; ensureAtlas(); },       // call after siege.js / horde.js arrive late
      stats,
      debug: {
        get scene() { return scene; }, camera: cam,
        order: () => lastOrder.slice(),
        redraw() { dirty = true; kick(); }
      }
    };
  }

  const view = create();
  Study.siege = view;
}());
