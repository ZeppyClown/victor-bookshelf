/* The outpost window (layout by SD, renderer reworked by SG).
   Study.outpost = { mount(canvas, getState), setState(state), resize() }
   Everything on screen is a pure function of (state, server time): enemy k of a focus span spawns at
   phaseStartedAt + k*20 s with type and spawn point from (seed, k), so reloads and other devices show the same scene.
   Time is server time: Date.now() + (state.now - Date.now() at the moment the state arrived), like the desk. */
(function () {
  'use strict';
  const Study = window.Study = window.Study || {}, map = window.STUDY_OUTPOST;
  const ENEMY_EVERY = 20000;          // one enemy per 20 s of focus (matches the server's `cleared`)
  const WALK_MAX = 20000;             // nobody takes longer than this to reach the palisade (the slow ones hurry a bit)
  const ATTACK_MS = 1000;             // a short swipe at the palisade before the last shot lands
  const SHOT_GAP = 1200, BULLET_MS = 160, HOLD_MS = 2600;   // three shots; corpse held, then removed
  const CRATE_KEEP = 2 * 3600e3, CRATE_FALL = 450;
  const SPEED = { zombie_small: 16, zombie_big: 11, zombie_axe: 14, zombie_cp: 13, robot_scuttler: 22, robot_walker: 15, robot_brute: 10 };
  const CREW = { gunner: { name: 'Pip', color: '#5b7d3a' }, mechanic: { name: 'Milo', color: '#a35f37' }, scout: { name: 'Scout', color: '#3c6c99' } };
  const POST_DIR = ['left', 'right', 'down'];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let canvas, ctx, getState, state, offset = 0, ready = false, last = -Infinity, dirty = true, lastSize = '';
  let groundCache = null, groundKey = '', stats = { enemies: 0, at: 0, phase: 'idle' }, groups = null;

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const direction = (dx, dy) => Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
  function random(seed, k) { let x = (Number(seed) || Array.from(String(seed || '')).reduce((a, c) => Math.imul(a, 31) + c.charCodeAt(0), 0)) ^ Math.imul(k + 1, 0x9e3779b1); x ^= x >>> 16; x = Math.imul(x, 0x7feb352d); x ^= x >>> 15; x = Math.imul(x, 0x846ca68b); return (x ^ x >>> 16) >>> 0; }
  const cellHash = (c, r) => { let x = Math.imul(c + 101, 0x9e3779b1) ^ Math.imul(r + 57, 0x85ebca6b); x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12; return x >>> 0; };
  const pathLength = path => path.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);
  function point(path, progress) {
    const lens = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1])), total = lens.reduce((a, b) => a + b, 0);
    let d = clamp(progress, 0, 1) * total;
    for (let i = 0; i < lens.length; i++) {
      if (d <= lens[i] || i === lens.length - 1) { const a = path[i], b = path[i + 1], t = clamp(d / lens[i], 0, 1); return { x: mix(a[0], b[0], t), y: mix(a[1], b[1], t), dir: direction(b[0] - a[0], b[1] - a[1]), dx: b[0] - a[0] }; }
      d -= lens[i];
    }
  }

  /* ---------- sprites ---------- */
  const A = () => Study.atlas;
  const sprite = id => (A().sprite ? A().sprite(id) : null);
  const loopFrame = (id, t) => A().frameAt(id, Math.max(0, t));
  function onceFrame(id, t) { const s = sprite(id); if (!s) return 0; const n = s.frames || 1; return clamp(Math.floor(Math.max(0, t) / (s.frameMs || 120)), 0, n - 1); }
  function onceMs(id) { const s = sprite(id); return s ? (s.frames || 1) * (s.frameMs || 120) : 0; }
  const pick = (...ids) => ids.find(id => A().has(id)) || ids[ids.length - 1];

  /* ---------- enemies ---------- */
  function enemyKinds() {
    const zombies = ['zombie_small', 'zombie_big', 'zombie_axe'];
    for (let j = 1; j <= 4; j++) if (A().has('zombie_cp' + j + '_walk_down')) zombies.push('zombie_cp' + j);
    const robots = ['robot_scuttler', 'robot_walker', 'robot_brute'].filter(r => A().has(r + '_walk_down'));
    return { zombies, robots: robots.length ? robots : zombies };
  }
  // Timeline of enemy k, in ms since its spawn. `cutAt` = focus ended (break began): everyone still standing falls.
  function enemyPlan(seed, k, cutAt) {
    const r = random(seed, k), path = map.spawns[r % map.spawns.length], kinds = enemyKinds();
    const pool = (r >>> 8) % 10 < 7 ? kinds.zombies : kinds.robots, type = pool[(r >>> 12) % pool.length];
    const speed = SPEED[type] || SPEED[type.replace(/\d+$/, '')] || 14;
    const walkMs = Math.min(WALK_MAX, pathLength(path) / speed * 1000);
    const deathAt = Math.min(walkMs + ATTACK_MS, cutAt == null ? Infinity : cutAt);
    const end = path[path.length - 1], before = path[path.length - 2];
    return { k, r, path, type, walkMs, deathAt, end, faceX: end[0] - before[0] };
  }
  function enemyAt(e, age) {
    const deathId = pick(e.type + '_death_' + (e.faceX < 0 ? 'left' : 'right'), e.type + '_death_down');
    if (age >= e.deathAt + onceMs(deathId) + HOLD_MS) return null;
    const p = point(e.path, Math.min(age, e.deathAt) / e.walkMs);
    if (age >= e.deathAt) return { x: p.x, y: p.y, id: deathId, frame: onceFrame(deathId, age - e.deathAt), dead: true };
    if (age >= e.walkMs) { const id = pick(e.type + '_attack_' + p.dir, e.type + '_walk_' + p.dir); return { x: p.x, y: p.y, id, frame: loopFrame(id, age - e.walkMs) }; }
    const id = e.type + '_walk_' + p.dir; return { x: p.x, y: p.y, id, frame: loopFrame(id, age) };
  }

  /* ---------- crew ---------- */
  function lastEvent(s, types) { const ev = s.events || []; for (let i = ev.length - 1; i >= 0; i--) if (types.includes(ev[i].type)) return ev[i]; return null; }
  function walkTo(from, to, t, speed) {
    const d = Math.hypot(to.x - from.x, to.y - from.y), ms = d / speed * 1000;
    if (t >= ms || d < 0.5) return { x: to.x, y: to.y, moving: false, dir: direction(to.x - from.x, to.y - from.y) };
    const u = t / ms; return { x: mix(from.x, to.x, u), y: mix(from.y, to.y, u), moving: true, dir: direction(to.x - from.x, to.y - from.y), t };
  }
  function crewAt(phase, session, s, now) {
    const seats = map.seats || [], patrol = map.patrol || [];
    return map.posts.map((post, i) => {
      const bot = { id: post.id, x: post.x, y: post.y, action: 'idle', dir: post.dir || POST_DIR[i] || 'down', t: now, i };
      const seat = seats[i];
      if (phase === 'break' && seat) {
        const w = walkTo(post, seat, now - session.phaseStartedAt, 20);
        Object.assign(bot, { x: w.x, y: w.y, dir: w.moving ? w.dir : seat.dir, action: w.moving ? 'walk' : 'sit', seat: !w.moving });
      } else if (phase === 'idle') {
        const back = lastEvent(s, ['break_end', 'abandon', 'focus_start']);
        const since = back ? now - back.t : Infinity;
        const w = back && back.type === 'break_end' && seat ? walkTo(seat, post, since, 20) : null;
        if (w && w.moving) Object.assign(bot, { x: w.x, y: w.y, dir: w.dir, action: 'walk' });
        else {
          const pt = patrol[i] || { dx: 0, dy: 0 }, cyc = 16000, u = ((now + i * 5300) % cyc + cyc) % cyc;
          let f = 0, moving = false, toward = 1;
          if (u < 5000) f = 0; else if (u < 8000) { f = (u - 5000) / 3000; moving = true; } else if (u < 13000) { f = 1; toward = -1; } else { f = 1 - (u - 13000) / 3000; moving = true; toward = -1; }
          bot.x = post.x + pt.dx * f; bot.y = post.y + pt.dy * f;
          if (pt.dx || pt.dy) { bot.dir = direction(pt.dx * toward, pt.dy * toward); bot.action = moving ? 'walk' : 'idle'; }
        }
      }
      return bot;
    });
  }

  /* ---------- camera ----------
     Whole-number zoom only (device pixels per world pixel), never blurred. The largest zoom that shows map.view.focus
     (the palisade, the campfire and the last stretch of every street); if that is under 2 CSS px per world px (phones,
     small windows) the zoom that fits map.view.core (the palisade) instead. The view is centred on the palisade and
     cropped to the map, so the block fills the window instead of a letterboxed whole map. */
  function camera() {
    const T = map.tile, mw = map.width * T, mh = map.height * T, cw = canvas.width, ch = canvas.height;
    const dpr = window.devicePixelRatio || 1, v = map.view || {}, focus = v.focus || { x: 0, y: 0, w: mw, h: mh };
    const fit = r => Math.floor(Math.min(cw / r.w, ch / r.h));
    let scale = fit(focus);
    if (v.core && scale < 2 * dpr) scale = Math.max(scale, fit(v.core));
    scale = Math.max(1, scale);
    const vw = cw / scale, vh = ch / scale;
    const place = (centre, size, total) => size >= total ? (total - size) / 2 : clamp(centre - size / 2, 0, total - size);
    const x = place(focus.x + focus.w / 2, vw, mw), y = place(focus.y + focus.h / 2, vh, mh);
    return { scale, ox: Math.round(-x * scale), oy: Math.round(-y * scale), x, y, w: vw, h: vh };
  }

  // Building tiles that share a group (`g`) are baked once into one image and y-sorted as a single object.
  function bakeGroups() {
    groups = [];
    const byG = new Map();
    map.props.forEach(o => { if (o.g) { if (!byG.has(o.g)) byG.set(o.g, []); byG.get(o.g).push(o); } });
    byG.forEach((tiles, g) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      tiles.forEach(o => { const s = sprite(o.id) || { w: 16, h: 16, ax: 0, ay: 0 }; x0 = Math.min(x0, o.x - s.ax); y0 = Math.min(y0, o.y - s.ay); x1 = Math.max(x1, o.x - s.ax + s.w); y1 = Math.max(y1, o.y - s.ay + s.h); });
      const c = document.createElement('canvas'); c.width = x1 - x0; c.height = y1 - y0;
      const g2 = c.getContext('2d'); g2.imageSmoothingEnabled = false;
      tiles.forEach(o => A().draw(g2, o.id, o.x - x0, o.y - y0, 0));
      groups.push({ g, canvas: c, x: x0, y: y0, w: c.width, h: c.height, sort: tiles[0].sort != null ? tiles[0].sort : y1 - 1 });
    });
  }

  /* ---------- drawing ---------- */
  function drawGround(scale, ox, oy) {
    const key = canvas.width + 'x' + canvas.height + ':' + scale + ':' + ox + ':' + oy;
    if (groundCache && groundKey === key) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(groundCache, 0, 0); return; }
    groundCache = groundCache || document.createElement('canvas');
    groundCache.width = canvas.width; groundCache.height = canvas.height; groundKey = key;
    const g = groundCache.getContext('2d'), T = map.tile;
    g.imageSmoothingEnabled = false; g.fillStyle = '#41445a'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.setTransform(scale, 0, 0, scale, ox, oy);
    // Beyond the map edges (only on very wide windows): the map's fill tile, so the window is filled edge to edge.
    const c0 = Math.floor(-ox / scale / T) - 1, r0 = Math.floor(-oy / scale / T) - 1;
    const c1 = Math.ceil((canvas.width - ox) / scale / T) + 1, r1 = Math.ceil((canvas.height - oy) / scale / T) + 1;
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
      if (c >= 0 && r >= 0 && c < map.width && r < map.height) continue;
      A().draw(g, map.fill || 'ground_grass_' + (1 + cellHash(c, r) % 4), c * T, r * T, 0);
    }
    map.ground.forEach(o => A().draw(g, o.id, o.x, o.y, 0));
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(groundCache, 0, 0);
  }

  function render(now) {
    const s = state || (getState && getState()) || {}, session = s.session || {}, phase = session.phase || 'idle';
    const cam = camera(), scale = cam.scale, ox = cam.ox, oy = cam.oy;
    if (!groups) bakeGroups();
    ctx.imageSmoothingEnabled = false;
    drawGround(scale, ox, oy);
    ctx.setTransform(scale, 0, 0, scale, ox, oy); ctx.imageSmoothingEnabled = false;

    const objects = [];
    stats = { enemies: 0, visible: 0, at: now, phase, scale, view: { x: cam.x, y: cam.y, w: cam.w, h: cam.h } };
    const add = (id, x, y, frame, sort) => objects.push({ id, x, y, frame: frame || 0, sort: sort == null ? y : sort });
    const vx0 = cam.x - 48, vy0 = cam.y - 16, vx1 = cam.x + cam.w + 48, vy1 = cam.y + cam.h + 64;   // cull (generous)
    const seen = (x, y) => x >= vx0 && x <= vx1 && y >= vy0 && y <= vy1;
    map.props.forEach(o => { if (!o.g && seen(o.x, o.y)) add(o.id, o.x, o.y, 0, o.sort); });
    map.walls.forEach(o => add(o.id, o.x, o.y, 0));
    groups.forEach(b => { if (b.x < cam.x + cam.w && b.x + b.w > cam.x && b.y < cam.y + cam.h && b.y + b.h > cam.y) objects.push({ group: b, sort: b.sort }); });
    add('campfire', map.fire.x, map.fire.y, loopFrame('campfire', now));

    const bots = crewAt(phase, session, s, now);
    const byId = {}; bots.forEach(b => { byId[b.id] = b; });

    // Enemies: during focus, and the ones still standing when focus ended fall at the start of the break.
    let span = null;
    if (phase === 'focus') span = { start: Number(session.phaseStartedAt), cut: null };
    else if (phase === 'break' && session.startedAt) span = { start: Number(session.startedAt), cut: Number(session.phaseStartedAt) };
    if (span && Number.isFinite(span.start) && now >= span.start) {
      const until = span.cut != null ? Math.min(now, span.cut - 1) : now, lastK = Math.floor((until - span.start) / ENEMY_EVERY);
      for (let k = Math.max(0, lastK - 1); k <= lastK; k++) {
        const born = span.start + k * ENEMY_EVERY, age = now - born;
        if (age < 0) continue;
        const e = enemyPlan(session.seed, k, span.cut != null ? span.cut - born : null), st = enemyAt(e, age);
        if (!st) continue;
        add(st.id, st.x, st.y, st.frame); stats.enemies++;
        if (st.x > cam.x && st.x < cam.x + cam.w && st.y > cam.y && st.y - 8 < cam.y + cam.h) stats.visible++;
        // The nearest bot (to where the enemy stops) takes three calm shots; the last one lands as it falls.
        const bot = bots.reduce((a, b) => Math.hypot(b.x - e.end[0], b.y - e.end[1]) < Math.hypot(a.x - e.end[0], a.y - e.end[1]) ? b : a);
        if (phase !== 'focus' || bot.action !== 'idle') continue;
        const aimFrom = e.deathAt - 2 * SHOT_GAP - BULLET_MS - 700;
        if (age < aimFrom || age > e.deathAt + 400) continue;
        const live = point(e.path, Math.min(age, e.deathAt) / e.walkMs), tx = live.x, ty = live.y - 7;
        bot.dir = direction(tx - bot.x, ty - (bot.y - 6));
        for (let n = 0; n < 3; n++) {
          const land = e.deathAt - (2 - n) * SHOT_GAP, fire = land - BULLET_MS, since = age - fire;
          if (since < 0 || since > 400) continue;
          const shootId = 'bot_' + bot.id + '_shoot_' + bot.dir, ss = sprite(shootId);
          if (since < onceMs(shootId) && ss) { bot.action = 'shoot'; bot.frame = onceFrame(shootId, since); }
          const m = ss && ss.muzzle ? ss.muzzle : [0, -6], mx = bot.x + m[0], my = bot.y + m[1];
          if (since < onceMs('muzzle_' + bot.dir)) add(pick('muzzle_' + bot.dir, 'muzzle'), mx, my, onceFrame('muzzle_' + bot.dir, since), 1e4);
          if (since < BULLET_MS) { const u = since / BULLET_MS, vertical = bot.dir === 'up' || bot.dir === 'down'; add(vertical ? pick('bullet_v', 'bullet') : 'bullet', mix(mx, tx, u), mix(my, ty, u), 0, 1e4); }
          else if (since - BULLET_MS < onceMs('hit_spark')) add('hit_spark', tx, ty, onceFrame('hit_spark', since - BULLET_MS), 1e4);
        }
      }
    }

    bots.forEach(b => {
      if (b.seat) add('log_seat', b.x, b.y + 2, 0, b.y - 0.5);
      let id = 'bot_' + b.id + '_' + b.action + '_' + b.dir;
      if (!A().has(id)) id = 'bot_' + b.id + '_idle_' + b.dir;
      add(id, b.x, b.y, b.frame != null ? b.frame : loopFrame(id, now + b.i * 137));
    });

    // Task done: a crate drops near the fire (last three in the past two hours).
    const crates = (s.events || []).filter(e => e.type === 'crate' && e.t <= now && now - e.t < CRATE_KEEP).slice(-3);
    const slots = map.crates || [{ x: 298, y: 134 }, { x: 311, y: 139 }, { x: 299, y: 146 }];
    const pops = [];
    crates.forEach((e, i) => {
      const slot = slots[i % slots.length], age = now - e.t, still = reduced.matches;
      const fall = still ? 1 : clamp(age / CRATE_FALL, 0, 1), dy = (1 - fall * fall) * -46;
      add('crate', slot.x, slot.y + dy, 0, slot.y);
      if (!still && age < 1600) pops.push({ x: slot.x, y: slot.y - 12 - age / 100, a: age < CRATE_FALL ? 0 : 1 - (age - CRATE_FALL) / (1600 - CRATE_FALL) });
    });

    objects.sort((a, b) => a.sort - b.sort).forEach(o => { if (o.group) ctx.drawImage(o.group.canvas, o.group.x, o.group.y); else A().draw(ctx, o.id, o.x, o.y, o.frame); });
    pops.forEach(p => { if (p.a <= 0) return; ctx.globalAlpha = clamp(p.a, 0, 1); A().draw(ctx, 'scrap', p.x, p.y, 0); ctx.globalAlpha = 1; });

    drawTags(bots, s, scale, ox, oy);
  }

  // A small coloured name tag under each bot (jacket colour), so the three read apart at a glance.
  function drawTags(bots, s, scale, ox, oy) {
    const dpr = window.devicePixelRatio || 1, fs = Math.max(Math.round(9 * dpr), Math.round(scale * 4.5));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = '600 ' + fs + 'px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    bots.forEach(b => {
      const c = (s.crew || []).find(x => x.id === b.id), meta = CREW[b.id] || { name: b.id, color: '#555' };
      const name = (c && c.name) || meta.name;
      const tw = Math.ceil(ctx.measureText(name).width), padX = Math.round(fs * 0.45), th = Math.round(fs * 1.35);
      const x = Math.round(ox + b.x * scale - tw / 2 - padX), y = Math.round(oy + (b.y + 3) * scale);
      ctx.globalAlpha = 0.9; ctx.fillStyle = meta.color;
      roundRect(x, y, tw + padX * 2, th, Math.round(th / 2)); ctx.fill();
      ctx.lineWidth = Math.max(1, Math.round(dpr)); ctx.strokeStyle = 'rgba(32,24,20,0.55)'; ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = '#fbf4e4'; ctx.fillText(name, x + padX + tw / 2, y + th / 2 + 0.5);
    });
  }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  function resize() {
    if (!canvas) return;
    const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; dirty = true; groundKey = ''; ctx.imageSmoothingEnabled = false; }
  }
  function tick(t) {
    if (!canvas) return;
    const size = canvas.clientWidth + 'x' + canvas.clientHeight + ':' + devicePixelRatio;
    if (size !== lastSize) { lastSize = size; resize(); }
    const interval = reduced.matches ? 3000 : 1000 / 30;
    if (ready && (dirty || t - last >= interval)) { render(Date.now() + offset); last = t; dirty = false; }
    requestAnimationFrame(tick);
  }
  function take(s) { if (s && Number.isFinite(s.now)) offset = s.now - Date.now(); }
  Study.outpost = {
    mount(c, reader) { canvas = c; ctx = c.getContext('2d'); getState = reader; state = reader && reader(); take(state); resize(); Study.atlas.load().then(() => { ready = true; dirty = true; }); requestAnimationFrame(tick); },
    setState(s) { state = s; take(s); dirty = true; },
    resize,
    plan: (seed, k) => enemyPlan(seed, k, null),   // for tests: the timeline of enemy k
    get offset() { return offset; },
    get stats() { return stats; },  // for tests: what the last frame drew (+ zoom and the visible world rect)
    camera: () => (canvas ? camera() : null)
  };
}());
