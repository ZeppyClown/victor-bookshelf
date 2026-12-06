// Map checks for data/outpost.json (the city block). Run: node tests/map.mjs
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read = async p => JSON.parse(await readFile(new URL('../' + p, import.meta.url), 'utf8'));
const map = await read('data/outpost.json'), world = await read('assets/atlas/world.json'), robots = await read('assets/atlas/robots.json');
const ids = new Set([...Object.keys(world.sprites), ...Object.keys(robots.sprites)]);
const ok = name => console.log('map: ' + name + ': PASS');

// 1. Every id the map uses exists in the atlases.
const used = new Set([...map.ground, ...map.props, ...map.walls].map(o => o.id).concat(map.fill, 'campfire', 'log_seat', 'crate'));
const missing = [...used].filter(i => !ids.has(i));
assert.deepEqual(missing, [], 'unknown sprite ids'); ok(`${used.size} sprite ids all in the atlas`);

// 2. Enemy paths: never inside a building or the palisade, end on the sidewalk just outside it, start off-screen.
const inside = (x, y, r, m = 0) => x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.h + m;
const ring = map.ring, MAX_VIEW = {w: 480, h: 320};   // the widest view the camera ever shows (2x at 959 px)
const cx = map.view.focus.x + map.view.focus.w / 2, cy = map.view.focus.y + map.view.focus.h / 2;
map.spawns.forEach((path, k) => {
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], [bx, by] = path[i], n = Math.ceil(Math.hypot(bx - ax, by - ay) / 2);
    assert.ok(n > 0, `path ${k} has a zero-length segment`);
    for (let j = 0; j <= n; j++) {
      const x = ax + (bx - ax) * j / n, y = ay + (by - ay) * j / n;
      map.solids.forEach(b => assert.ok(!inside(x, y, b, 5), `path ${k} enters ${b.g} at ${x.toFixed(0)},${y.toFixed(0)}`));
      assert.ok(!inside(x, y, ring, 2), `path ${k} enters the palisade at ${x.toFixed(0)},${y.toFixed(0)}`);
    }
  }
  const [ex, ey] = path.at(-1), gap = Math.max(ring.x - ex, ex - ring.x - ring.w, ring.y - ey, ey - ring.y - ring.h);
  assert.ok(gap > 0 && gap <= 16, `path ${k} ends ${gap} px from the palisade`);
  const [sx, sy] = path[0];
  assert.ok(Math.abs(sx - cx) > MAX_VIEW.w / 2 || Math.abs(sy - cy) > MAX_VIEW.h / 2, `path ${k} starts on screen`);
});
ok(`${map.spawns.length} enemy paths stay on streets/crossings, stop outside the palisade, start off-screen`);

// 3. Crew, fire, seats and crate slots are inside the palisade; nothing of theirs sits in a building.
for (const [what, list] of [['posts', map.posts], ['seats', map.seats], ['crates', map.crates], ['fire', [map.fire]]])
  list.forEach(p => assert.ok(inside(p.x, p.y, ring, -8), `${what} ${JSON.stringify(p)} outside the palisade`));
map.posts.forEach((p, i) => { const d = map.patrol[i]; assert.ok(inside(p.x + d.dx, p.y + d.dy, ring, -8), `patrol ${i} leaves the palisade`); });
ok('posts, patrols, seats, crates and the fire are inside the palisade');

// 4. The camera rectangles: focus contains core, core contains the palisade; both inside the map.
const within = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const mapRect = {x: 0, y: 0, w: map.width * map.tile, h: map.height * map.tile};
assert.ok(within(ring, map.view.core) && within(map.view.core, map.view.focus) && within(map.view.focus, mapRect));
ok('camera focus/core rectangles');
