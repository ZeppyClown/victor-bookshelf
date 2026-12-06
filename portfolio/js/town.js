/* town.js — loads data/town.json, validates it and builds the Scene the renderer draws.
 * Owner: Agent E. Contract: docs/CONTRACTS.md §4, §5 (Town.town).
 * Never throws on bad data: every problem is console.error'd and collected in scene.errors;
 * a missing sprite is left to the renderer, which draws a labelled placeholder box. */
(function () {
  'use strict';
  window.Town = window.Town || {};

  var BIT = { N: 1, E: 2, S: 4, W: 8 };
  var DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];

  function key(x, y) { return x + ',' + y; }
  function isNum(n) { return typeof n === 'number' && isFinite(n); }
  function arr(a) { return Array.isArray(a) ? a : []; }

  /* Expand a polyline of straight runs into every tile it covers. A diagonal step is
   * reported via `problem` and walked as an L (x first, then y) so the street still shows. */
  function expandPath(path, problem) {
    var out = [];
    path = arr(path);
    for (var i = 0; i < path.length; i++) {
      var p = path[i];
      if (!Array.isArray(p) || !isNum(p[0]) || !isNum(p[1])) { problem && problem('point ' + i + ' is not [x, y]'); continue; }
      var x = Math.round(p[0]), y = Math.round(p[1]);
      if (!out.length) { out.push([x, y]); continue; }
      var last = out[out.length - 1];
      if (last[0] !== x && last[1] !== y) problem && problem('diagonal step ' + last + ' -> ' + x + ',' + y + ' (walked as an L)');
      var cx = last[0], cy = last[1];
      while (cx !== x) { cx += cx < x ? 1 : -1; out.push([cx, cy]); }
      while (cy !== y) { cy += cy < y ? 1 : -1; out.push([cx, cy]); }
    }
    return out;
  }

  function footprint(item, sprite, fallback) {
    return {
      w: isNum(item.footprintW) ? item.footprintW : sprite && isNum(sprite.footprintW) ? sprite.footprintW : fallback,
      h: isNum(item.footprintH) ? item.footprintH : sprite && isNum(sprite.footprintH) ? sprite.footprintH : fallback
    };
  }

  /* Returns every problem as a string (also console.error'd). `manifest` may be null: piece checks are then skipped. */
  function validate(data, manifest) {
    var errors = [];
    function err(msg) { errors.push(msg); console.error('[town] ' + msg); }
    if (!data || typeof data !== 'object') { err('town data is missing or not an object'); return errors; }

    var meta = data.meta || {};
    if (!data.meta) err('meta is missing');
    var gw = isNum(meta.gridW) ? meta.gridW : 40, gh = isNum(meta.gridH) ? meta.gridH : 40;
    var sprites = manifest && manifest.sprites;
    function piece(id, where) {
      if (!sprites) return null;
      if (typeof id !== 'string' || !sprites[id]) { err(where + ': pieceId "' + id + '" is not in the atlas manifest'); return null; }
      return sprites[id];
    }
    function inGrid(x, y) { return x >= 0 && y >= 0 && x < gw && y < gh; }

    // Duplicate ids (films, buildings and walkers share one id space so deep links stay unambiguous).
    var seen = {};
    function claim(id, what) {
      if (typeof id !== 'string' || !id) { err(what + ' has no id'); return; }
      if (seen[id]) err('duplicate id "' + id + '" (' + seen[id] + ' and ' + what + ')');
      else seen[id] = what;
    }
    var films = arr(data.films), buildings = arr(data.buildings);
    var filmById = {}, bldById = {};
    films.forEach(function (f, i) { claim(f && f.id, 'films[' + i + ']'); if (f && f.id) filmById[f.id] = f; });
    buildings.forEach(function (b, i) { claim(b && b.id, 'buildings[' + i + ']'); if (b && b.id) bldById[b.id] = b; });
    arr(data.walkers).forEach(function (w, i) { claim(w && w.id, 'walkers[' + i + ']'); });

    // Films: required fields and the two-way link.
    films.forEach(function (f, i) {
      if (!f) return;
      var name = 'film "' + (f.id || i) + '"';
      if (typeof f.title !== 'string' || !f.title) err(name + ' has no title');
      if (f.url != null && !/^https?:\/\//.test(f.url)) err(name + ' url is not http(s): ' + f.url);
      if (f.url == null && !f.todo) err(name + ' has no url and no todo flag');
      if (f.kind != null && f.kind !== 'film' && f.kind !== 'book') err(name + ' kind must be "film" or "book"');
      if (!f.buildingId) err(name + ' has no buildingId');
      else if (!bldById[f.buildingId]) err(name + ' -> building "' + f.buildingId + '" does not exist');
      else if (bldById[f.buildingId].filmId !== f.id) err(name + ' -> building "' + f.buildingId + '" but that building points to "' + bldById[f.buildingId].filmId + '"');
    });

    // Street tiles by set (needed for door checks below).
    var tiles = { pavement: {}, rail: {} }, anyStreet = {};
    arr(data.streets).forEach(function (s, i) {
      var where = 'streets[' + i + ']';
      if (!s || (s.type !== 'pavement' && s.type !== 'rail')) { err(where + ' type must be "pavement" or "rail"'); return; }
      if (s.pieceId) piece(s.pieceId, where);
      expandPath(s.path, function (m) { err(where + ': ' + m); }).forEach(function (t) {
        if (!inGrid(t[0], t[1])) err(where + ': tile ' + t + ' is outside the ' + gw + 'x' + gh + ' grid');
        tiles[s.type][key(t[0], t[1])] = 1; anyStreet[key(t[0], t[1])] = 1;
      });
    });

    // Footprints: bounds and overlaps (buildings and props share one occupancy map).
    var occupied = {};
    function occupy(item, sprite, fallback, what) {
      if (!isNum(item.gridX) || !isNum(item.gridY)) { err(what + ' has no gridX/gridY'); return null; }
      var fp = footprint(item, sprite, fallback);
      for (var dx = 0; dx < fp.w; dx++) for (var dy = 0; dy < fp.h; dy++) {
        var x = item.gridX + dx, y = item.gridY + dy, k = key(x, y);
        if (!inGrid(x, y)) { err(what + ' footprint tile ' + k + ' is outside the grid'); continue; }
        if (occupied[k]) err(what + ' overlaps ' + occupied[k] + ' at ' + k);
        else occupied[k] = what;
      }
      return fp;
    }
    var fps = {};
    buildings.forEach(function (b, i) {
      if (!b) return;
      var what = 'building "' + (b.id || i) + '"';
      fps[b.id] = occupy(b, piece(b.pieceId, what), 2, what);
      if (b.filmId) {
        var f = filmById[b.filmId];
        if (!f) err(what + ' -> film "' + b.filmId + '" does not exist');
        else if (f.buildingId !== b.id) err(what + ' -> film "' + b.filmId + '" but that film points to "' + f.buildingId + '"');
        if (!b.door) err(what + ' is a film building with no door');
      }
    });
    arr(data.props).forEach(function (p, i) {
      if (p) occupy(p, piece(p.pieceId, 'props[' + i + ']'), 1, 'props[' + i + '] (' + p.pieceId + ')');
    });

    // Doors: on a street tile, not inside any footprint, and touching their own building's edge.
    buildings.forEach(function (b) {
      if (!b || !b.door) return;
      var d = b.door, what = 'building "' + b.id + '" door';
      if (!isNum(d.gridX) || !isNum(d.gridY)) { err(what + ' has no gridX/gridY'); return; }
      var k = key(d.gridX, d.gridY);
      if (occupied[k]) err(what + ' at ' + k + ' is inside ' + occupied[k]);
      if (!anyStreet[k]) err(what + ' at ' + k + ' is not on a pavement or rail tile');
      var fp = fps[b.id];
      if (fp && isNum(b.gridX)) {
        var inX = d.gridX >= b.gridX && d.gridX < b.gridX + fp.w, inY = d.gridY >= b.gridY && d.gridY < b.gridY + fp.h;
        var nextX = d.gridX === b.gridX - 1 || d.gridX === b.gridX + fp.w, nextY = d.gridY === b.gridY - 1 || d.gridY === b.gridY + fp.h;
        if (!((inX && nextY) || (inY && nextX))) err(what + ' at ' + k + ' does not touch the building\'s footprint edge');
      }
    });

    // Moving things and the ground.
    if (meta.ground) piece(meta.ground, 'meta.ground');
    var tram = data.tramLine;
    if (tram) {
      var pids = tram.pieceIds || {};
      Object.keys(pids).forEach(function (dir) { piece(pids[dir], 'tramLine.pieceIds.' + dir); });
      expandPath(tram.path, function (m) { err('tramLine: ' + m); }).forEach(function (t) {
        if (!tiles.rail[key(t[0], t[1])]) err('tramLine tile ' + t + ' is not on a rail street');
      });
    }
    if (data.airship) {
      piece(data.airship.pieceId, 'airship');
      Object.values(data.airship.pieceIds || {}).forEach(id => piece(id, 'airship heading'));
      Object.values(data.airship.shadowPieces || {}).forEach(id => piece(id, 'airship shadow'));
    }
    arr(data.walkers).forEach(function (w, i) {
      if (!w) return;
      var what = 'walker "' + (w.id || i) + '"';
      if (sprites && typeof w.pieceIdPrefix === 'string') {
        var missing = DIRS.filter(function (d) { return !sprites[w.pieceIdPrefix + d]; });
        if (missing.length) err(what + ': no sprite for ' + missing.map(function (d) { return w.pieceIdPrefix + d; }).join(', '));
      }
      var waypoints = arr(w.waypoints);
      expandPath(waypoints.concat(waypoints.slice(0, 1)), function (m) { err(what + ': ' + m); }).forEach(function (t) {
        if (!tiles.pavement[key(t[0], t[1])]) err(what + ' path tile ' + t + ' is not on pavement');
      });
    });
    return errors;
  }

  /* Pure: data + manifest -> Scene (CONTRACTS §5). Safe on partial data. */
  function buildScene(data, manifest, errors) {
    data = data && typeof data === 'object' ? data : {};
    var meta = data.meta || {};
    var sprites = (manifest && manifest.sprites) || {};
    var autotile = (manifest && manifest.autotile) || {};
    var scene = {
      meta: meta,
      gridW: isNum(meta.gridW) ? meta.gridW : 40,
      gridH: isNum(meta.gridH) ? meta.gridH : 40,
      data: data,
      films: new Map(), buildings: new Map(),
      streets: [], drawables: [], walkers: [], vehicles: [],
      errors: errors || []
    };
    arr(data.films).forEach(function (f) { if (f && f.id) scene.films.set(f.id, f); });
    arr(data.buildings).forEach(function (b) { if (b && b.id) scene.buildings.set(b.id, b); });

    // Streets: collect every tile per set, then resolve the N/E/S/W neighbour mask through manifest.autotile.
    var sets = {}, streetPieces = {};
    arr(data.streets).forEach(function (s) {
      if (!s || !s.type) return;
      var set = sets[s.type] || (sets[s.type] = new Map());
      var pieces = streetPieces[s.type] || (streetPieces[s.type] = new Map());
      expandPath(s.path).forEach(function (t) {
        var tileKey = key(t[0], t[1]);
        set.set(tileKey, t);
        if (s.pieceId) pieces.set(tileKey, s.pieceId);
      });
    });
    var warned = {};
    Object.keys(sets).forEach(function (name) {
      var set = sets[name], table = autotile[name];
      if (!table && manifest && !warned[name]) {
        warned[name] = 1;
        var m = 'manifest.autotile has no "' + name + '" table';
        scene.errors.push(m); console.error('[town] ' + m);
      }
      set.forEach(function (t) {
        var x = t[0], y = t[1];
        var mask = (set.has(key(x, y - 1)) ? BIT.N : 0) | (set.has(key(x + 1, y)) ? BIT.E : 0) |
                   (set.has(key(x, y + 1)) ? BIT.S : 0) | (set.has(key(x - 1, y)) ? BIT.W : 0);
        scene.streets.push({ gridX: x, gridY: y, set: name, mask: mask, pieceId: streetPieces[name].get(key(x, y)) || (table ? table[mask] || null : null) });
      });
    });
    scene.streets.sort(function (a, b) { return (a.gridX + a.gridY) - (b.gridX + b.gridY) || a.gridX - b.gridX; });

    // Drawables: buildings and props with the CONTRACTS §2 depth key.
    function drawable(item, id, kind, fallback) {
      var sprite = sprites[item.pieceId];
      var fp = footprint(item, sprite, fallback);
      var gx = isNum(item.gridX) ? item.gridX : 0, gy = isNum(item.gridY) ? item.gridY : 0;
      return {
        id: id, kind: kind, pieceId: item.pieceId, gridX: gx, gridY: gy,
        footprintW: fp.w, footprintH: fp.h,
        depth: (gx + fp.w - 1) + (gy + fp.h - 1),
        height: sprite && isNum(sprite.anchorY) ? sprite.anchorY : 0,   // taller sprites sort later on ties
        state: 'closed', rect: null
      };
    }
    arr(data.buildings).forEach(function (b, i) {
      if (!b) return;
      var d = drawable(b, b.id || 'building-' + i, 'building', 2);
      d.buildingId = b.id;
      if (b.filmId) d.filmId = b.filmId;
      if (b.label) d.label = b.label;
      d.landmark = !!b.landmark;
      if (b.door) d.door = b.door;
      scene.drawables.push(d);
    });
    arr(data.props).forEach(function (p, i) {
      if (p) scene.drawables.push(drawable(p, 'prop-' + i, 'prop', 1));
    });
    scene.drawables.sort(function (a, b) {
      return a.depth - b.depth || a.height - b.height || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });
    return scene;
  }

  function loadData() {
    if (window.TOWN_DATA) return Promise.resolve(window.TOWN_DATA);
    if (typeof fetch !== 'function') return Promise.resolve(null);
    return fetch('data/town.json')
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function (e) { console.error('[town] could not load data/town.json: ' + e.message); return null; });
  }

  function load(atlas) {
    var manifest = (atlas && atlas.manifest) || window.ATLAS_MANIFEST || null;
    return loadData().then(function (data) {
      var errors;
      try { errors = validate(data, manifest); }
      catch (e) { errors = ['validator crashed: ' + e.message]; console.error('[town] ' + errors[0]); }
      try { return buildScene(data, manifest, errors); }
      catch (e) {
        console.error('[town] could not build the scene: ' + e.message);
        errors.push('scene build failed: ' + e.message);
        return buildScene(null, manifest, errors);
      }
    });
  }

  Town.town = { load: load, validate: validate, buildScene: buildScene, expandPath: expandPath };
})();
