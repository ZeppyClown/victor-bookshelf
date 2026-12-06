(function () {
  'use strict';
  var Town = window.Town = window.Town || {}, state, enabled = true, last = null;
  var particles, emitters, lamps, beam, movers, elapsed, puff, wedge;
  // If over budget cut smoke count first, then airship shadow, then tram.
  function route(points, loop) {
    var lengths = [], total = 0, i, a, b, n = points.length;
    for (i = 0; i < (loop ? n : n - 1); i++) {
      a = points[i]; b = points[(i + 1) % n];
      total += Math.hypot(b[0] - a[0], b[1] - a[1]); lengths.push(total);
    }
    return { points: points, lengths: lengths, total: total, loop: loop };
  }
  function place(obj, path, distance) {
    var i = 0, start, length, a, b, t;
    if (!path.total) return;
    distance = Math.max(0, Math.min(path.total, distance));
    while (i < path.lengths.length - 1 && distance > path.lengths[i]) i++;
    start = i ? path.lengths[i - 1] : 0; length = path.lengths[i] - start;
    a = path.points[i]; b = path.points[(i + 1) % path.points.length]; t = length ? (distance - start) / length : 0;
    obj.gx = a[0] + (b[0] - a[0]) * t; obj.gy = a[1] + (b[1] - a[1]) * t;
  }
  function init(s) {
    state = s; enabled = true; last = null; elapsed = 0; emitters = []; lamps = []; movers = []; beam = null;
    var scene = s.scene, data = scene.data || {}, atlas = s.atlas, sprites = atlas.manifest.sprites, d, c, obj, p;
    scene.vehicles = []; scene.walkers = [];
    particles = Array.from({length: s.lite ? 30 : 60}, function () { return {life: 0, x: 0, y: 0, h: 0, age: 0}; });
    (scene.drawables || []).forEach(function (item) {
      var sprite = sprites[item.pieceId] || {}, gx = item.gridX + (item.footprintW || 1) / 2, gy = item.gridY + (item.footprintH || 1) / 2;
      if (item.pieceId === 'prop_lamp') for (const light of sprite.lights || []) {
        lamps.push({gx, gy, dx: light.x - sprite.anchorX, h: sprite.anchorY - light.y});
      }
      if (!beam && /lighthouse|sky.?dock/i.test(item.pieceId)) beam = {gx: gx, gy: gy, h: (sprite.anchorY || 0) * 0.85};
      if (item.kind === 'building' && emitters.length < 3 && sprite.chimneys && sprite.chimneys.length) {
        c = sprite.chimneys[0]; emitters.push({gx: gx, gy: gy, dx: c.x - sprite.anchorX, h: sprite.anchorY - c.y});
      }
    });
    if (data.tramLine && data.tramLine.path && data.tramLine.path.length > 1) {
      d = data.tramLine; p = route(d.path, false); obj = {id: 'tram', pieceId: d.pieceIds.ne, gx: d.path[0][0], gy: d.path[0][1], heightPx: 0, frame: 0, shadow: false};
      scene.vehicles.push(obj); movers.push({type: 'tram', obj: obj, path: p, data: d});
    }
    if (data.airship && data.airship.loop && data.airship.loop.length > 1) {
      d = data.airship; p = route(d.loop, true); obj = {id: 'airship', pieceId: d.pieceId, gx: d.loop[0][0], gy: d.loop[0][1], heightPx: d.altitudePx || 0, frame: 0, shadow: true};
      scene.vehicles.push(obj); movers.push({type: 'airship', obj: obj, path: p, data: d});
    }
    (data.walkers || []).forEach(function (w) {
      if (!w.waypoints || w.waypoints.length < 2) return;
      var o = {id: w.id, pieceId: w.pieceIdPrefix + 's', gx: w.waypoints[0][0], gy: w.waypoints[0][1], heightPx: 0, frame: 0};
      scene.walkers.push(o); movers.push({type: 'walker', obj: o, path: route(w.waypoints, true), data: w});
    });
    puff = document.createElement('canvas'); puff.width = puff.height = 20; c = puff.getContext('2d'); c.fillStyle = 'rgba(205,195,176,.35)'; c.beginPath(); c.arc(10, 10, 7, 0, Math.PI * 2); c.fill();
    wedge = document.createElement('canvas'); wedge.width = 100; wedge.height = 100; c = wedge.getContext('2d'); c.fillStyle = 'rgba(255,223,143,.15)'; c.beginPath(); c.moveTo(50, 50); c.lineTo(99, 35); c.lineTo(99, 65); c.closePath(); c.fill();
  }
  function tick(now) {
    if (!state || !enabled || state.reducedMotion) { last = null; return false; }
    if (last === null) { last = now; return false; }
    var dt = Math.max(0, Math.min(500, now - last)); last = now; if (!dt) return false; elapsed += dt;
    var changed = beam && Math.floor(elapsed / 600) !== Math.floor((elapsed - dt) / 600)
      && visible(beam.gx, beam.gy, beam.h, 50), i, m, o, d, t, index;
    for (i = 0; i < movers.length; i++) {
      m = movers[i]; o = m.obj; d = m.data;
      if (!m.path.total) continue;
      const previous = {...o};
      if (m.type === 'tram') {
        t = m.path.total / (d.speed || 2) * 1000; var cycle = 2 * t + 4000, phase = elapsed % cycle, dist;
        if (phase < 2000) dist = 0; else if (phase < 2000 + t) dist = (phase - 2000) / t * m.path.total; else if (phase < 4000 + t) dist = m.path.total; else dist = (1 - (phase - 4000 - t) / t) * m.path.total;
        place(o, m.path, dist); o.pieceId = phase < 2000 + t ? d.pieceIds.ne : d.pieceIds.sw;
      } else if (m.type === 'airship') {
        place(o, m.path, elapsed / 1000 * (d.speed || 0.3) % m.path.total); o.heightPx = (d.altitudePx || 0) + Math.sin(elapsed / 1400) * 4;
        if (state.atlas.frameAt) o.frame = state.atlas.frameAt(state.atlas.get(o.pieceId), elapsed);
      } else {
        // A short dwell at every waypoint, followed by a constant-speed segment.
        var remaining = elapsed / 1000, speed = d.speed || 1, j, seg, duration, total = m.path.total / speed + m.path.lengths.length * 0.6;
        remaining %= total; index = 0;
        for (j = 0; j < m.path.lengths.length; j++) { seg = m.path.lengths[j] - (j ? m.path.lengths[j - 1] : 0); duration = 0.6 + seg / speed; if (remaining < duration) { index = j; break; } remaining -= duration; }
        var base = index ? m.path.lengths[index - 1] : 0; place(o, m.path, base + Math.max(0, remaining - 0.6) * speed);
        // Grid +x projects SE and +y SW; derive screen-space compass direction.
        var a = m.path.points[index], b = m.path.points[(index + 1) % m.path.points.length], dx = (b[0] - a[0]) - (b[1] - a[1]), dy = (b[0] - a[0] + b[1] - a[1]) / 2;
        var dirs = ['e','se','s','sw','w','nw','n','ne']; o.pieceId = d.pieceIdPrefix + dirs[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8];
        var sprite = state.atlas.get(o.pieceId); o.frame = remaining < 0.6 ? 0 : (Math.floor(elapsed / 120) % ((sprite && sprite.frames) || 1));
      }
      if (o.gx !== previous.gx || o.gy !== previous.gy || o.heightPx !== previous.heightPx ||
          o.pieceId !== previous.pieceId || o.frame !== previous.frame) {
        changed = changed || moverVisible(o) || moverVisible(previous);
      }
    }
    for (const particle of particles) {
      if (particle.life <= 0) continue;
      changed = changed || smokeVisible(particle);
      particle.age += dt;
      particle.life -= dt;
      changed = changed || (particle.life > 0 && smokeVisible(particle));
    }
    for (const emitter of emitters) {
      const particle = particles.find(p => p.life <= 0);
      if (!particle) break;
      const {gx: x, gy: y, h, dx} = emitter;
      Object.assign(particle, {x, y, h, dx, age: 0, life: 2400});
      changed = changed || smokeVisible(particle);
    }
    return !!changed;
  }
  function visible(gx, gy, height, radius, dx = 0) {
    const camera = state.camera;
    if (!camera) return true;
    const world = Town.iso.gridToWorld(gx, gy);
    const p = camera.worldToScreen(world.x + dx, world.y - height);
    const margin = radius * camera.zoom;
    return p.x + margin >= 0 && p.x - margin <= camera.viewW &&
      p.y + margin >= 0 && p.y - margin <= camera.viewH;
  }
  function smokeVisible(p) {
    return visible(p.x, p.y, p.h + p.age * .012, 12, p.dx);
  }
  function moverVisible(o) {
    const sprite = state.atlas.get(o.pieceId);
    const radius = sprite ? Math.max(sprite.w, sprite.h) : 48;
    return visible(o.gx, o.gy, o.heightPx, radius) ||
      (o.shadow && !state.lite && visible(o.gx, o.gy, 0, 52));
  }
  function draw(ctx, view) {
    if (!state) return;
    var i, p, at, scale = view.scale;
    for (i = 0; i < particles.length; i++) { p = particles[i]; if (p.life <= 0 || !smokeVisible(p)) continue; at = view.project(p.x, p.y, p.h + p.age * 0.012); ctx.globalAlpha = Math.max(0, p.life / 2400); ctx.drawImage(puff, at.x + p.dx * scale - 10 * scale, at.y - 10 * scale, 20 * scale, 20 * scale); }
    ctx.globalAlpha = 1;
    if (beam && visible(beam.gx, beam.gy, beam.h, 50)) { at = view.project(beam.gx, beam.gy, beam.h); ctx.save(); ctx.translate(at.x, at.y); ctx.rotate(Math.floor(elapsed / 600) % 8 * Math.PI / 4); ctx.drawImage(wedge, -50 * scale, -50 * scale, 100 * scale, 100 * scale); ctx.restore(); }
  }
  function drawLighting(ctx, view) {
    if (!state.dusk) return;
    for (const lamp of lamps) {
      if (!visible(lamp.gx, lamp.gy, lamp.h, 22, lamp.dx)) continue;
      const at = view.project(lamp.gx, lamp.gy, lamp.h);
      state.atlas.draw(ctx, 'fx_glow', at.x + lamp.dx * view.scale, at.y, view.scale, 0);
    }
  }
  Town.fx = {init: init, tick: tick, draw: draw, drawLighting, setDusk: function (on) { if (state) { state.dusk = !!on; state.dirty = true; } }, setEnabled: function (on) { enabled = !!on; last = null; }};
}());
