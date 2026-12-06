/* Town.renderer — draws the scene graph (BUILD_SPEC §7.2, §7.3, §8; CONTRACTS §2, §5).
   Town canvas: background, ground + streets (baked once to an offscreen canvas, one blit), flyer shadows,
   depth-sorted buildings/props/walkers/trams, flyers (airship), 'effects' hooks, golden-hour/dusk grade,
   'lighting' hooks. Overlay canvas: hover ring, door glow, selection ring. */
(function () {
  'use strict';
  const Town = window.Town = window.Town || {};
  const HW = 32, HH = 16, PH = 48; // half tile (world px); placeholder box size

  // Depth key (CONTRACTS §2): depth, then height, then id.
  const byKey = (a, b) => (a.depth - b.depth) || (a.height - b.height) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const poly = (g, pts) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); };
  const isFlying = v => v.shadow || v.heightPx > 0;

  function create({ canvas, overlay, atlas, state }) {
    const ctx = canvas.getContext('2d', { alpha: false }), octx = overlay ? overlay.getContext('2d') : null;
    const stats = window.__townDebug = { fps: 0, drawCalls: 0, visibleTiles: 0, redraws: 0 };
    const hooks = { effects: [], lighting: [] };
    let W = 1, H = 1, dpr = 1, scale = 1, ox = 0, oy = 0; // backing size; world -> backing = w * scale + o
    let ground = null, sortedFor = null, sorted = [], byBuilding = new Map(), probe = null, readable = true;

    const alphaCache = new WeakMap();
    const visibleAnimations = new Map();

    // Count every drawImage on the town canvas (hooks included) for __townDebug.drawCalls.
    const rawDraw = ctx.drawImage.bind(ctx);
    ctx.drawImage = function () { stats.drawCalls++; return rawDraw.apply(null, arguments); };

    // Backing-pixel projection; the origin (ox, oy) is whole pixels so zoom 1 stays crisp.
    const project = (gx, gy, heightPx = 0) =>
      ({ x: Math.round((gx - gy) * HW * scale + ox), y: Math.round(((gx + gy) * HH - heightPx) * scale + oy) });
    const view = { project, scale, dpr, camera: null, state, atlas, width: W, height: H };

    function setTransform(camera) {
      dpr = state.dpr || 1; scale = camera.zoom * dpr;
      ox = Math.round(W / 2 - camera.x * scale); oy = Math.round(H / 2 - camera.y * scale);
      Object.assign(view, { scale, dpr, camera, width: W, height: H });
    }

    function resize() {
      dpr = state.dpr || 1;
      const r = canvas.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(r.width || innerWidth)), cssH = Math.max(1, Math.round(r.height || innerHeight));
      W = Math.round(cssW * dpr); H = Math.round(cssH * dpr);
      for (const c of [canvas, overlay]) if (c && (c.width !== W || c.height !== H)) { c.width = W; c.height = H; }
      ctx.imageSmoothingEnabled = false; if (octx) octx.imageSmoothingEnabled = false;
      if (state.camera) state.camera.setViewport(cssW, cssH, dpr);
    }

    // Static drawables, sorted once per scene.
    function sortStatics(scene) {
      if (sortedFor === scene.drawables && sorted.length === scene.drawables.length) return;
      sortedFor = scene.drawables; byBuilding = new Map();
      sorted = scene.drawables.map(d => {
        if (d.buildingId) byBuilding.set(d.buildingId, d);
        const depth = d.depth != null ? d.depth : d.gridX + (d.footprintW || 1) - 1 + d.gridY + (d.footprintH || 1) - 1;
        return { d, depth, height: d.height || 0, id: String(d.id) };
      }).sort(byKey);
    }

    function spriteIdOf(d) {
      const s = atlas.get(d.pieceId), open = d.state === 'open' && s && s.states && s.states.open;
      return open && atlas.has(open) ? open : d.pieceId;
    }
    const groundPoint = d => project(d.gridX + (d.footprintW || 1) / 2, d.gridY + (d.footprintH || 1) / 2);
    // Sprite rectangle (backing px) when the anchor sits on backing point p; placeholder box for unknown ids.
    function spriteRect(id, p) {
      const s = atlas.image && atlas.get(id);
      if (!s) { const w = Math.round(PH * scale); return { x: Math.round(p.x - w / 2), y: p.y - w, w, h: w, s: null }; }
      return { x: Math.round(p.x - s.anchorX * scale), y: Math.round(p.y - s.anchorY * scale), w: Math.round(s.w * scale), h: Math.round(s.h * scale), s };
    }

    // ---- ground + streets, baked once at world scale ----
    function buildGround(scene) {
      const gw = scene.gridW || 40, gh = scene.gridH || 40, gid = scene.meta && atlas.has(scene.meta.ground) ? scene.meta.ground : null;
      const key = [gw, gh, gid, scene.streets.length, !!atlas.image].join();
      if (ground && ground.key === key && ground.scene === scene) return;
      const items = [];
      if (gid) for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) items.push({ id: gid, x, y });
      for (const s of scene.streets) items.push({ id: s.pieceId, x: s.gridX, y: s.gridY });
      // Bounds: board diamond + 16 px plinth, grown to fit every baked sprite.
      let minX = -gh * HW, maxX = gw * HW, minY = 0, maxY = (gw + gh) * HH + 16;
      for (const it of items) {
        const s = atlas.get(it.id); if (!s) continue;
        it.wx = (it.x - it.y) * HW; it.wy = (it.x + it.y + 1) * HH; // tile centre
        minX = Math.min(minX, it.wx - s.anchorX); maxX = Math.max(maxX, it.wx - s.anchorX + s.w);
        minY = Math.min(minY, it.wy - s.anchorY); maxY = Math.max(maxY, it.wy - s.anchorY + s.h);
      }
      minX = Math.floor(minX); minY = Math.floor(minY);
      const c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = Math.ceil(maxX - minX); c.height = Math.ceil(maxY - minY);
      g.imageSmoothingEnabled = false; g.translate(-minX, -minY);
      const pt = (x, y, lift = 0) => ({ x: (x - y) * HW, y: (x + y) * HH + lift });
      g.fillStyle = '#3a2f24'; poly(g, [pt(0, gh), pt(gw, gh), pt(gw, gh, 16), pt(0, gh, 16)]); g.fill(); // plinth faces
      g.fillStyle = '#2c241c'; poly(g, [pt(gw, gh), pt(gw, 0), pt(gw, 0, 16), pt(gw, gh, 16)]); g.fill();
      if (!gid) {
        // No ground sprite: brass-toned cobble, per-tile tone variation plus fixed-seed speckle.
        let seed = 1871; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
          const v = Math.floor(rnd() * 10);
          g.fillStyle = `rgb(${104 + v},${88 + v},${66 + v})`; poly(g, [pt(x, y), pt(x + 1, y), pt(x + 1, y + 1), pt(x, y + 1)]); g.fill();
          for (let i = 0; i < 6; i++) {
            const p = pt(x + 0.2 + rnd() * 0.6, y + 0.2 + rnd() * 0.6);
            g.fillStyle = rnd() < 0.5 ? 'rgba(30,22,14,0.16)' : 'rgba(242,230,201,0.08)'; g.fillRect(Math.floor(p.x), Math.floor(p.y), 2, 1);
          }
        }
      }
      for (const it of items) atlas.draw(g, it.id, (it.x - it.y) * HW, (it.x + it.y + 1) * HH, 1, 0);
      ground = { canvas: c, minX, minY, key, scene };
    }

    function drawGround(scene) {
      buildGround(scene);
      const c = ground.canvas, mx = ground.minX, my = ground.minY;
      // Crop the source to the viewport in whole source pixels, so each blit maps pixel edges consistently.
      const sx0 = Math.max(0, Math.floor(-ox / scale - mx)), sy0 = Math.max(0, Math.floor(-oy / scale - my));
      const sx1 = Math.min(c.width, Math.ceil((W - ox) / scale - mx)), sy1 = Math.min(c.height, Math.ceil((H - oy) / scale - my));
      if (sx1 <= sx0 || sy1 <= sy0) return;
      const dx = Math.round((mx + sx0) * scale + ox), dy = Math.round((my + sy0) * scale + oy);
      ctx.drawImage(c, sx0, sy0, sx1 - sx0, sy1 - sy0, dx, dy, Math.round((mx + sx1) * scale + ox) - dx, Math.round((my + sy1) * scale + oy) - dy);
    }

    function countVisibleTiles(scene) {
      let n = 0;
      for (let y = 0; y < scene.gridH; y++) for (let x = 0; x < scene.gridW; x++) {
        const px = (x - y) * HW * scale + ox, py = (x + y + 1) * HH * scale + oy;
        if (px > -HW * scale && px < W + HW * scale && py > -HH * scale && py < H + HH * scale) n++;
      }
      return n;
    }

    // ---- main redraw ----
    function render(scene, camera) {
      setTransform(camera);
      stats.drawCalls = 0; stats.redraws++;
      ctx.imageSmoothingEnabled = false; ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      ctx.fillStyle = '#2a251f'; ctx.fillRect(0, 0, W, H);
      if (!scene) return;
      drawGround(scene); sortStatics(scene);
      visibleAnimations.clear();
      // Visible statics (culled by sprite rect); every drawable gets rect in CSS px.
      const list = [];
      for (const e of sorted) {
        const d = e.d, sid = spriteIdOf(d), p = groundPoint(d), r = spriteRect(sid, p);
        d.rect = { x: r.x / dpr, y: r.y / dpr, w: r.w / dpr, h: r.h / dpr };
        if (r.x >= W || r.y >= H || r.x + r.w <= 0 || r.y + r.h <= 0) continue;
        const f = r.s && r.s.frames > 1 ? atlas.frameAt(r.s, state.now || 0) : 0;
        if (r.s && r.s.frames > 1) visibleAnimations.set(r.s, f);
        list.push({ depth: e.depth, height: e.height, id: e.id, sid, p, f });
      }
      // Walkers and ground vehicles sort by their current tile (CONTRACTS §2).
      const vehicles = scene.vehicles || [], flyers = vehicles.filter(isFlying);
      for (const m of (scene.walkers || []).concat(vehicles.filter(v => !isFlying(v))))
        list.push({ depth: Math.floor(m.gx) + Math.floor(m.gy), height: 0, id: String(m.id), sid: m.pieceId, p: project(m.gx, m.gy, m.heightPx || 0), f: m.frame || 0 });
      list.sort(byKey);
      // Flyer shadows lie on the ground under the buildings; off in lite mode (BUILD_SPEC §13).
      if (!state.lite) for (const v of flyers) if (v.shadow) {
        const shadowId = v.shadowPieceId || 'veh_airship_shadow';
        if (atlas.has(shadowId)) drawSprite(shadowId, project(v.gx, v.gy), 0);
      }
      for (const it of list) drawSprite(it.sid, it.p, it.f);
      for (const v of flyers) drawSprite(v.pieceId, project(v.gx, v.gy, v.heightPx || 0), v.frame || 0);
      stats.visibleTiles = countVisibleTiles(scene);
      runHooks('effects');
      // Golden-hour grade, one fill per redraw; dusk swaps the colour (BUILD_SPEC §8, §10).
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = state.dusk ? '#6f6c9c' : '#ffe2b8'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = state.dusk ? 'rgba(20,16,40,0.18)' : 'rgba(255,170,80,0.06)'; ctx.fillRect(0, 0, W, H);
      runHooks('lighting');
    }

    function drawSprite(id, p, f) { if (!atlas.draw(ctx, id, p.x, p.y, scale, f)) stats.drawCalls++; } // placeholders count too

    function runHooks(name) {
      for (const fn of hooks[name]) {
        ctx.save();
        try { fn(ctx, view); } catch (e) { console.error('[renderer] ' + name + ' hook failed', e); }
        ctx.restore(); ctx.imageSmoothingEnabled = false;
      }
    }

    // ---- overlay: selection ring, hover ring + door glow ----
    function ring(d, grow) {
      const x0 = d.gridX - grow, y0 = d.gridY - grow, x1 = d.gridX + (d.footprintW || 1) + grow, y1 = d.gridY + (d.footprintH || 1) + grow;
      poly(octx, [project(x0, y0), project(x1, y0), project(x1, y1), project(x0, y1)]);
    }
    function erase(list) {
      octx.globalCompositeOperation = 'destination-out';
      for (const d of list) atlas.draw(octx, spriteIdOf(d), groundPoint(d).x, groundPoint(d).y, scale, 0);
      octx.globalCompositeOperation = 'source-over';
    }

    function renderOverlay(scene, camera) {
      if (!octx) return;
      setTransform(camera);
      octx.clearRect(0, 0, W, H);
      if (!scene) return;
      sortStatics(scene);
      const sel = byBuilding.get(state.selected), hov = byBuilding.get(state.hover), ringed = [sel, hov].filter(Boolean);
      octx.lineWidth = Math.max(1, Math.round(2 * dpr));
      if (sel) { octx.strokeStyle = '#2f6f6a'; ring(sel, 0.18); octx.stroke(); octx.strokeStyle = '#f2e6c9'; ring(sel, 0.05); octx.stroke(); }
      if (hov) { octx.fillStyle = 'rgba(242,230,201,0.18)'; ring(hov, 0.08); octx.fill(); octx.strokeStyle = '#d9b26a'; octx.stroke(); }
      // Rings lie on the ground: cut out the ringed buildings, add the door glow, then cut out nearer sprites.
      erase(ringed);
      const s = hov && atlas.get(spriteIdOf(hov));
      if (s && s.door) {
        const r = spriteRect(spriteIdOf(hov), groundPoint(hov)), k = scale;
        octx.save(); octx.globalCompositeOperation = 'lighter';
        octx.shadowColor = 'rgba(255,190,90,0.9)'; octx.shadowBlur = 10 * k; octx.fillStyle = 'rgba(255,196,110,0.35)';
        octx.fillRect(r.x + s.door.x * k, r.y + s.door.y * k, s.door.w * k, s.door.h * k);
        octx.restore();
      }
      const nearer = new Set(), m = 20 * camera.zoom; // ring margin, CSS px
      for (const d of ringed) {
        const a = d.rect; if (!a) continue;
        for (let j = sorted.findIndex(e => e.d === d) + 1; j < sorted.length; j++) {
          const b = sorted[j].d.rect;
          if (b && b.x < a.x + a.w + m && b.x + b.w > a.x - m && b.y < a.y + a.h + m && b.y + b.h > a.y) nearer.add(sorted[j].d);
        }
      }
      erase(nearer);
    }

    // ---- hit testing ----
    // Alpha of one atlas pixel; null when the canvas is tainted (file://) and the shape test must be used.
    function opaqueAt(s, f, px, py) {
      if (!readable) return null;
      try {
        let frames = alphaCache.get(s);
        if (!frames) { frames = []; alphaCache.set(s, frames); }
        if (!frames[f]) {
          if (!probe) probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
          probe.canvas.width = s.w; probe.canvas.height = s.h;
          probe.drawImage(atlas.image, s.x + f * s.w, s.y, s.w, s.h, 0, 0, s.w, s.h);
          frames[f] = probe.getImageData(0, 0, s.w, s.h).data;
        }
        return frames[f][(Math.floor(py) * s.w + Math.floor(px)) * 4 + 3] > 24;
      } catch (e) { readable = false; return null; }
    }

    function hitsSprite(d, bx, by) {
      const r = spriteRect(spriteIdOf(d), groundPoint(d)), s = r.s;
      if (bx < r.x || by < r.y || bx >= r.x + r.w || by >= r.y + r.h) return false;
      if (!s) return true;
      const px = (bx - r.x) * s.w / r.w, py = (by - r.y) * s.h / r.h, door = s.door;
      if (door && px >= door.x && px < door.x + door.w && py >= door.y && py < door.y + door.h) return true;
      const o = opaqueAt(s, atlas.frameAt(s, state.now || 0), px, py);
      if (o !== null) return o;
      // Shape fallback: the footprint diamond extruded up to the sprite's top edge.
      const fw = d.footprintW || 1, fh = d.footprintH || 1;
      const L = project(d.gridX, d.gridY + fh), B = project(d.gridX + fw, d.gridY + fh), R = project(d.gridX + fw, d.gridY);
      if (bx < L.x || bx > R.x) return false;
      const [a, b] = bx <= B.x ? [L, B] : [B, R];
      return by <= a.y + (b.y - a.y) * (bx - a.x) / Math.max(1, b.x - a.x);
    }

    const onTile = (d, tx, ty) => (tx >= d.gridX && ty >= d.gridY && tx < d.gridX + (d.footprintW || 1) && ty < d.gridY + (d.footprintH || 1)) ||
      !!(d.door && d.door.gridX === tx && d.door.gridY === ty);

    // Film buildings first, then the rest; each pass: sprite test in reverse draw order, then footprint/door tile.
    function hitTest(scene, camera, sxCss, syCss) {
      if (!scene) return null;
      setTransform(camera); sortStatics(scene);
      const bx = sxCss * dpr, by = syCss * dpr, g = camera.screenToGrid(sxCss, syCss), tx = Math.floor(g.x), ty = Math.floor(g.y);
      const film = d => d.kind === 'building' && !!d.filmId;
      for (const pass of [film, d => !film(d)]) {
        for (let i = sorted.length - 1; i >= 0; i--) { const d = sorted[i].d; if (pass(d) && hitsSprite(d, bx, by)) return d; }
        for (let i = sorted.length - 1; i >= 0; i--) { const d = sorted[i].d; if (pass(d) && d.kind === 'building' && onTile(d, tx, ty)) return d; }
      }
      return null;
    }

    function onLayer(name, fn) {
      if (!hooks[name]) { console.error('[renderer] unknown layer ' + name); return () => {}; }
      hooks[name].push(fn);
      return () => hooks[name].splice(hooks[name].indexOf(fn) >>> 0, 1);
    }

    function animationChanged(now) {
      for (const [sprite, frame] of visibleAnimations) if (atlas.frameAt(sprite, now) !== frame) return true;
      return false;
    }

    return { resize, render, renderOverlay, hitTest, onLayer, stats, animationChanged };
  }

  Town.renderer = { create };
}());
