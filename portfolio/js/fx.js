(function () {
  'use strict';
  var Town = window.Town = window.Town || {}, state, enabled = true, last = null;
  var particles, emitters, lamps, beam, movers, elapsed, puff, wedge;
  const DIRECTIONS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
  function route(points, loop) {
    var lengths = [], total = 0, i, a, b, n = points.length;
    for (i = 0; i < (loop ? n : n - 1); i++) {
      a = points[i]; b = points[(i + 1) % n];
      total += Math.hypot(b[0] - a[0], b[1] - a[1]); lengths.push(total);
    }
    return { points, lengths, total };
  }
  function place(obj, path, distance) {
    var i = 0, start, length, a, b, t;
    if (!path.total) {
      [obj.gx, obj.gy] = path.points[0];
      return 'se';
    }
    distance = Math.max(0, Math.min(path.total, distance));
    while (i < path.lengths.length - 1 && distance >= path.lengths[i]) i++;
    start = i ? path.lengths[i - 1] : 0; length = path.lengths[i] - start;
    a = path.points[i]; b = path.points[(i + 1) % path.points.length]; t = length ? (distance - start) / length : 0;
    obj.gx = a[0] + (b[0] - a[0]) * t; obj.gy = a[1] + (b[1] - a[1]) * t;
    const x = b[0] - a[0], y = b[1] - a[1];
    return DIRECTIONS[(Math.round(Math.atan2((x + y) / 2, x - y) / (Math.PI / 4)) + 8) % 8];
  }

  function move(mover, time) {
    const {obj, path, data, type, dwell = 0} = mover;
    const speed = data.speed || (type === 'airship' ? .3 : 1);
    const seconds = time / 1000 + (data.phase || 0);
    const cycle = path.total / speed + path.lengths.length * dwell;
    let remaining = cycle ? seconds % cycle : 0;
    let start = 0;
    for (const end of path.lengths) {
      const leg = (end - start) / speed;
      if (remaining < dwell + leg) break;
      remaining -= dwell + leg;
      start = end;
    }
    const direction = place(obj, path, start + Math.max(0, remaining - dwell) * speed);
    obj.moving = path.total > 0 && remaining >= dwell;
    if (type === 'airship') {
      obj.pieceId = data.pieceIds?.[direction] || data.pieceId;
      obj.shadowPieceId = data.shadowPieces?.[direction === 'sw' || direction === 'ne' ? 'y' : 'x'];
      obj.heightPx = (data.altitudePx || 0) + Math.sin(time / 1400) * 4;
    } else {
      // Street routes name tiles; their centre is half a tile in from each edge.
      obj.gx += .5;
      obj.gy += .5;
      obj.pieceId = type === 'tram' ? data.pieceIds[direction === 'nw' ? 'sw' : 'ne'] : data.pieceIdPrefix + direction;
    }
    obj.frame = obj.moving && state.atlas.frameAt ? state.atlas.frameAt(state.atlas.get(obj.pieceId), Math.floor(time / 120) * 120 + (data.phase || 0) * 1000) : 0;
  }
  function init(s) {
    state = s; enabled = true; last = null; elapsed = 0; emitters = []; lamps = []; movers = []; beam = null;
    var scene = s.scene, data = scene.data || {}, atlas = s.atlas, sprites = atlas.manifest.sprites, d, c, obj;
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
    if (data.tramLine?.path?.length > 1) {
      d = data.tramLine;
      obj = {id: 'tram', heightPx: 0};
      scene.vehicles.push(obj);
      const returnStops = d.path.slice(1, -1).reverse();
      movers.push({type: 'tram', obj, path: route(d.path.concat(returnStops), true), data: d, dwell: 1.1});
    }
    if (data.airship?.loop?.length > 1) {
      d = data.airship;
      obj = {id: 'airship', shadow: true};
      scene.vehicles.push(obj);
      movers.push({type: 'airship', obj, path: route(d.loop, true), data: d});
    }
    for (const walker of data.walkers || []) {
      if (!walker.waypoints || walker.waypoints.length < 2) continue;
      const obj = {id: walker.id, heightPx: 0};
      scene.walkers.push(obj);
      movers.push({type: 'walker', obj, path: route(walker.waypoints, true), data: walker, dwell: .6});
    }
    for (const mover of movers) move(mover, 0);
    puff = document.createElement('canvas'); puff.width = puff.height = 20; c = puff.getContext('2d'); c.fillStyle = 'rgba(205,195,176,.35)'; c.beginPath(); c.arc(10, 10, 7, 0, Math.PI * 2); c.fill();
    wedge = document.createElement('canvas'); wedge.width = 100; wedge.height = 100; c = wedge.getContext('2d'); c.fillStyle = 'rgba(255,223,143,.15)'; c.beginPath(); c.moveTo(50, 50); c.lineTo(99, 35); c.lineTo(99, 65); c.closePath(); c.fill();
  }
  function tick(now) {
    if (!state || !enabled || state.reducedMotion) { last = null; return false; }
    if (last === null) { last = now; return false; }
    var dt = Math.max(0, Math.min(500, now - last)); last = now; if (!dt) return false; elapsed += dt;
    var changed = beam && Math.floor(elapsed / 600) !== Math.floor((elapsed - dt) / 600)
      && visible(beam.gx, beam.gy, beam.h, 50);
    for (const mover of movers) {
      const o = mover.obj, previous = {...o};
      move(mover, elapsed);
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
    const tram = state.scene.vehicles.find(vehicle => vehicle.id === 'tram');
    const chimneyPuff = Math.floor(elapsed / 120) !== Math.floor((elapsed - dt) / 120);
    const tramPuff = tram?.moving && Math.floor(elapsed / 240) !== Math.floor((elapsed - dt) / 240);
    const sources = chimneyPuff ? emitters : [];
    const exhaust = tramPuff ? [{gx: tram.gx, gy: tram.gy, h: 48, dx: -12, life: 850}, ...sources] : sources;
    for (const emitter of exhaust) {
      const particle = particles.find(p => p.life <= 0);
      if (!particle) break;
      const {gx: x, gy: y, h, dx} = emitter;
      const lifetime = emitter.life || 2400;
      Object.assign(particle, {x, y, h, dx, age: 0, life: lifetime, lifetime});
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
    if (visible(o.gx, o.gy, o.heightPx, radius)) return true;
    if (!o.shadow || state.lite) return false;
    const shadow = state.atlas.get(o.shadowPieceId || 'veh_airship_shadow');
    return !!shadow && visible(o.gx, o.gy, 0, shadow.w / 2);
  }
  function draw(ctx, view) {
    if (!state) return;
    var i, p, at, scale = view.scale;
    for (i = 0; i < particles.length; i++) { p = particles[i]; if (p.life <= 0 || !smokeVisible(p)) continue; at = view.project(p.x, p.y, p.h + p.age * 0.012); ctx.globalAlpha = Math.max(0, p.life / p.lifetime); ctx.drawImage(puff, at.x + p.dx * scale - 10 * scale, at.y - 10 * scale, 20 * scale, 20 * scale); }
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
