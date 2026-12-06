// Generates data/outpost.json + data/outpost.js: the outpost as a CITY BLOCK.
// Run: node tools/build-outpost.mjs        (deterministic: same output every run)
//
// Vocabulary and recipes follow the CraftPix kit's sample map (Tiled/безымянный.tmx): asphalt streets with zebra
// crossings, slab sidewalks with a curb row, mint apartment blocks (roof 9-slice + facade 9-slice, arched and square
// windows, doors, AC units, a fire ladder, an awning), a park with trees, benches, fences and bins.
// The crew's barricade (Post-Apocalypse reinforced palisade + gate) closes the courtyard between two apartment
// blocks; the campfire and log seats are inside. Enemies walk the streets, take the zebra crossings and stop at the
// palisade.
//
// Map format (read by js/outpost.js):
//   ground  [{id,x,y}]            flat tiles + flat overlays, drawn in order into a cached layer (anchor 0,0)
//   props   [{id,x,y,sort?,g?}]   y-sorted: composed props anchored at the feet; building tiles carry `g` (group) and
//                                 `sort` (the building's base line) and are baked into one image per group
//   walls   [{id,x,y}]            palisade pieces (anchor 8,15 at the tile's bottom centre)
//   fire, posts, seats, patrol, crates, spawns (waypoint paths in px), solids (building footprints, for tests)
//   view    {focus, core}         camera: largest whole-number zoom that shows `focus` (palisade + last stretch of
//                                 every street); small screens fall back to `core` (the palisade)
//   fill                           tile drawn outside the map (asphalt)
import {writeFile} from 'node:fs/promises';
const url = p => new URL('../data/' + p, import.meta.url);
const T = 16, W = 46, H = 28;
const hash = (c, r, s = 0) => { let x = Math.imul(c + 101, 0x9e3779b1) ^ Math.imul(r + 57, 0x85ebca6b) ^ Math.imul(s + 7, 0x27d4eb2f); x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12; return x >>> 0; };
const pick = (list, c, r, s) => list[hash(c, r, s) % list.length];
const cx = c => c * T + 8, bot = r => r * T + 15;

// ---------------------------------------------------------------- layout (tile rows / cols)
const ROW = {
  northBldg: [0, 3],       // apartment fronts across the north street (their roofs are off the map)
  northWalkFar: [4, 5],
  northRoad: [6, 8],
  northWalk: [9, 9],
  block: [10, 15],         // the block: apartment house | courtyard + palisade | apartment house
  southWalk: [16, 16],
  southRoad: [17, 19],
  southWalkFar: [20, 21],
  park: [22, 27]
};
const RING = {c0: 17, c1: 27, r0: 10, r1: 15};           // palisade, outer tiles (11 x 6)
const GATE = 22;                                         // gate column in the south wall
const COURT = {c0: 16, c1: 28};                          // courtyard columns between the two houses
const XWALK_N = 19.5, XWALK_S = 22;                      // zebra crossing centres (in tiles)
const inRows = (r, [a, b]) => r >= a && r <= b;

const ground = [], props = [], solids = [];
const put = (id, c, r) => ground.push({id, x: Math.round(c * T), y: Math.round(r * T)});

// ---------------------------------------------------------------- ground
const ASPHALT = ['city_356', 'city_356', 'city_356', 'city_356', 'city_356', 'city_356', 'city_357', 'city_356_f4', 'city_357_f4', 'city_334', 'city_335'];
const SLAB = ['city_266', 'city_266', 'city_266', 'city_266', 'city_265', 'city_267', 'city_244', 'city_245', 'city_266', 'city_266'];
const CURB = ['city_288', 'city_287', 'city_288', 'city_289', 'city_288'];   // slab with the dark curb edge (road below)
const GRASS = ['city_270', 'city_270', 'city_270', 'city_248', 'city_249', 'city_271', 'city_270'];
const PLAZA = ['city_354', 'city_354', 'city_353', 'city_331', 'city_332', 'city_354'];
for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
  let id = pick(ASPHALT, c, r, 1);
  if (inRows(r, ROW.northBldg)) id = 'city_266';
  else if (r === ROW.northWalkFar[0]) id = pick(SLAB, c, r, 2);
  else if (r === ROW.northWalkFar[1]) id = pick(CURB, c, r, 3);
  else if (inRows(r, ROW.northWalk)) id = pick(['city_243', 'city_244', 'city_245', 'city_244'], c, r, 4);
  else if (inRows(r, ROW.block)) id = c >= COURT.c0 && c <= COURT.c1 ? pick(GRASS, c, r, 5) : 'city_266';
  else if (inRows(r, ROW.southWalk)) id = pick(CURB, c, r, 7);
  else if (inRows(r, ROW.southWalkFar)) id = pick(SLAB, c, r, 8);
  else if (inRows(r, ROW.park)) id = pick(GRASS, c, r, 9);
  put(id, c, r);
}
// A plaza of pale paving around the campfire, and a pale footpath through the park to the south crossing.
for (let r = RING.r0 + 1; r < RING.r1; r++) for (let c = RING.c0 + 1; c < RING.c1; c++) put(pick(PLAZA, c, r, 10), c, r);
for (let r = ROW.park[0]; r <= ROW.park[1]; r++) for (let c = 21; c <= 22; c++) put(pick(PLAZA, c, r, 11), c, r);
// Curb strip between the far south sidewalk and the park lawn (leaves the footpath open).
for (let c = 0; c < W; c++) if (c < 21 || c > 22) put('city_366', c, ROW.park[0]);
// Lane dashes (skip the crossings), zebra crossings (two-tile bars stacked across the road), litter.
for (const [r, a] of [[ROW.northRoad[0] + 1, XWALK_N], [ROW.southRoad[0] + 1, XWALK_S]]) for (let c = 0; c < W; c += 2) if (Math.abs(c + 0.5 - a) > 2.5) ground.push({id: 'city_338', x: c * T, y: r * T + 1});
for (const [x, rows] of [[XWALK_N, ROW.northRoad], [XWALK_S, ROW.southRoad]]) for (let r = rows[0]; r <= rows[1]; r++) { put('city_359', x - 1, r); put('city_360', x, r); }
[[3, 7, 'city_282'], [12, 18, 'city_284'], [33, 6, 'city_283'], [40, 19, 'city_252'], [27, 9, 'city_210'], [8, 16, 'city_211'],
 [36, 16, 'city_212'], [14, 21, 'city_283'], [30, 23, 'city_282'], [43, 8, 'city_284'], [17, 20, 'city_210']].forEach(([c, r, id]) => put(id, c, r));
// Potholes / patched asphalt (the kit's darker asphalt), a few per street.
[[9, 6], [26, 8], [38, 7], [5, 17], [31, 19], [42, 18]].forEach(([c, r]) => put('city_357_f1', c, r));

// ---------------------------------------------------------------- apartment houses (baked per group, y-sorted at the base)
let group = 0;
function house({c0, c1, r0, r1, roof = 3, kind = 'arched', front = '', awning = false, clutter = [], cut = false}) {
  // Roof rows r0..r0+roof-1 (top edge, fill, lip); facade below: wall rows, a plinth row and a base row.
  // cut = the roof is off the map (north fronts). front = one char per inner column: w window, D door (2 cols),
  // L fire ladder, A air conditioner, . plain wall. Windows are two tiles tall when the wall has two rows.
  const g = 'house' + (++group), base = (r1 + 1) * T - 1, tiles = [];
  const at = (id, c, r, dx = 0, dy = 0) => tiles.push({id, x: c * T + dx, y: r * T + dy, sort: base, g});
  const rl = r0 + roof - 1;                                 // lip row (roof edge + top of the wall)
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const L = c === c0, R = c === c1;
    let id;
    if (!cut && r === r0) id = L ? 'city_48' : R ? 'city_51' : (hash(c, r, 20) % 2 ? 'city_49' : 'city_50');
    else if (!cut && r < rl) id = L ? 'city_70' : R ? 'city_95' : pick(['city_94', 'city_94', 'city_94', 'city_93', 'city_71', 'city_72', 'city_94'], c, r, 21);
    else if (!cut && r === rl) id = L ? 'city_114' : R ? 'city_117' : (hash(c, r, 22) % 5 ? 'city_116' : 'city_115');
    else if (r === r1 - 1) id = L ? 'city_180' : R ? 'city_183' : (hash(c, r, 23) % 4 ? 'city_181' : 'city_182');
    else if (r === r1) id = L ? 'city_202' : R ? 'city_205' : (hash(c, r, 24) % 4 ? 'city_203' : 'city_204');
    else id = L ? 'city_139_f4' : R ? 'city_139' : pick(['city_138', 'city_138', 'city_138', 'city_137', 'city_159', 'city_160', 'city_138'], c, r, 25);
    at(id, c, r);
  }
  const wallTop = cut ? r0 : rl + 1, tall = r1 - 1 - wallTop >= 2;   // first full wall row; room for tall windows?
  [...front].forEach((ch, i) => {
    const c = c0 + 1 + i;
    if (ch === 'w') {
      if (!tall) at(kind === 'arched' ? 'city_97' : 'city_57', c, wallTop);
      else if (kind === 'arched') { at('city_31', c, wallTop); at('city_53', c, wallTop + 1); }
      else { at('city_33', c, wallTop); at('city_55', c, wallTop + 1); }
    } else if (ch === 'D') {
      const big = (c + r0) % 2 === 0;
      at(big ? 'city_141' : 'city_144', c, r1 - 1); at(big ? 'city_142' : 'city_145', c + 1, r1 - 1);
      at(big ? 'city_163' : 'city_166', c, r1); at(big ? 'city_164' : 'city_167', c + 1, r1);
      if (awning && tall) { at('city_23', c - 1, r1 - 2, 8, 9); at('city_24', c, r1 - 2, 8, 9); at('city_25', c + 1, r1 - 2, 8, 9); }
    } else if (ch === 'A') at('city_208', c, tall ? wallTop + 1 : wallTop);
    else if (ch === 'L' && !cut) { at('city_133', c, rl); for (let r = rl + 1; r <= r1 - 1; r++) at(r === r1 - 1 ? 'city_199' : 'city_155', c, r); }
  });
  clutter.forEach(([id, c, r]) => at(id, c, r));
  props.push(...tiles);
  solids.push({x: c0 * T, y: r0 * T, w: (c1 - c0 + 1) * T, h: (r1 - r0 + 1) * T, g});
}
// West house (two parts) and east house (two parts) flank the courtyard; their fronts face the south street.
const [b0, b1] = ROW.block;
house({c0: 0, c1: 8, r0: b0, r1: b1, kind: 'arched', front: 'w.wDdAw', clutter: [['city_253', 2, b0 + 1], ['city_274', 6, b0]]});
house({c0: 9, c1: 15, r0: b0, r1: b1, kind: 'square', front: 'DdwLw', awning: true, clutter: [['city_231', 12, b0 + 1]]});
house({c0: 29, c1: 35, r0: b0, r1: b1, kind: 'square', front: 'wLwDd', awning: true, clutter: [['city_253_f4', 33, b0 + 1]]});
house({c0: 36, c1: 45, r0: b0, r1: b1, kind: 'arched', front: 'w.wDdw.w', clutter: [['city_274_f4', 38, b0], ['city_231_f4', 43, b0 + 1]]});
// Fronts across the north street (only their ground floor shows).
house({c0: 0, c1: 9, r0: 0, r1: 3, cut: true, kind: 'arched', front: 'w.w.Ddw.'});
house({c0: 10, c1: 16, r0: 0, r1: 3, cut: true, kind: 'square', front: 'w.DdA'});
// (gap: an alley at cols 17-18)
house({c0: 19, c1: 27, r0: 0, r1: 3, cut: true, kind: 'arched', front: 'w.wDdAw'});
house({c0: 28, c1: 36, r0: 0, r1: 3, cut: true, kind: 'square', front: 'w.Dd.ww', awning: true});
house({c0: 37, c1: 45, r0: 0, r1: 3, cut: true, kind: 'arched', front: 'w.w.Ddw'});
for (let r = 0; r <= 3; r++) for (const c of [17, 18]) put(pick(SLAB, c, r, 30), c, r);   // the alley

// ---------------------------------------------------------------- props (anchored at the feet, y-sorted)
const P = (id, x, y) => props.push({id, x, y});
// Courtyard margins between palisade and houses: hedges and small trees.
P('city_tree_small', cx(16), bot(12)); P('city_tree_small_flip', cx(28), bot(12)); P('bush_1', cx(16), bot(15) - 2); P('bush_2', cx(28), bot(15) - 2);
// Inside the palisade: survivor clutter in the corners.
P('barrel_rust', 294, 238); P('crate_ammo', 432, 213); P('tires', 296, 214);
P('grass_small', 330, 180); P('grass_2', 436, 243); P('flower_single', 389, 180); P('grass_small', 300, 252); P('stick', 438, 186);
// Street furniture on the sidewalks (kept off the walking lines).
P('city_hydrant', cx(13), bot(16) - 1); P('city_hydrant', cx(37), bot(9) + 1); P('city_dumpster', cx(6) + 8, bot(16) - 1);
P('city_bag', cx(8), bot(16)); P('city_bin', cx(33), bot(16) - 1); P('city_box', cx(43), bot(16));
P('city_tree', cx(25) + 8, bot(4) + 4); P('city_tree_flip', cx(7) + 8, bot(4) + 4); P('city_tree_small', cx(40), bot(4) + 4);
P('city_bag', cx(14), bot(4)); P('city_bin', cx(35), bot(4));
// Abandoned traffic: barrier and cones on the roads, clear of the crossings.
P('city_barrier', cx(10), bot(17)); P('traffic_cone', cx(34), bot(8) - 2); P('traffic_cone', cx(35) + 4, bot(8) - 6); P('city_sawhorse', cx(4), bot(8));
P('city_tire', cx(30), bot(19) - 3); P('city_barrier', cx(41), bot(6));
// The park south of the far sidewalk: fence, trees, benches, bins.
const pk = ROW.park[0];
for (const c of [1, 4, 7, 10, 13, 16]) P('city_fence', cx(c) + 8, bot(pk) - 2);
for (const c of [25, 28, 31, 34, 37, 40, 43]) P('city_fence_2', cx(c) + 8, bot(pk) - 2);
[[3, pk + 3, 'city_tree_big'], [9, pk + 2, 'city_tree'], [14, pk + 4, 'city_tree_big_flip'], [18, pk + 2, 'city_tree_small'], [26, pk + 3, 'city_tree_big'],
 [31, pk + 2, 'city_tree_flip'], [36, pk + 4, 'city_tree_big'], [41, pk + 2, 'city_tree'], [44, pk + 4, 'city_tree_small_flip'], [6, pk + 5, 'city_tree_small']]
  .forEach(([c, r, id]) => P(id, cx(c) + (id.includes('small') ? 0 : 8), bot(r)));
P('city_bench', cx(19) + 8, bot(pk + 2)); P('city_bench_flip', cx(24) + 8, bot(pk + 2)); P('city_bin', cx(20), bot(pk + 3) - 2); P('city_bag_2', cx(25), bot(pk + 3));

// ---------------------------------------------------------------- palisade (reinforced) with a gate in the south wall
const walls = [];
const wall = (id, c, r) => walls.push({id, x: cx(c), y: bot(r)});
for (let c = RING.c0; c <= RING.c1; c++) {
  const L = c === RING.c0, R = c === RING.c1;
  wall(L ? 'wallr_corner_tl' : R ? 'wallr_corner_tr' : 'wallr_h', c, RING.r0);
  wall(L ? 'wallr_corner_bl' : R ? 'wallr_corner_br' : c === GATE ? 'gater_h' : 'wallr_h', c, RING.r1);
}
for (let r = RING.r0 + 1; r < RING.r1; r++) { wall('wallr_v', RING.c0, r); wall('wallr_v', RING.c1, r); }

// ---------------------------------------------------------------- crew, fire, crates
const fire = {x: cx(GATE), y: 213};
const posts = [{id: 'gunner', x: 304, y: 190, dir: 'up'}, {id: 'mechanic', x: 334, y: 236, dir: 'down'}, {id: 'scout', x: 416, y: 190, dir: 'up'}];
const seats = [{x: fire.x - 25, y: fire.y + 4, dir: 'right'}, {x: fire.x + 2, y: fire.y + 24, dir: 'left'}, {x: fire.x + 25, y: fire.y + 4, dir: 'left'}];
const patrol = [{dx: 36, dy: 0}, {dx: -34, dy: 0}, {dx: -36, dy: 0}];
const crates = [{x: 404, y: 228}, {x: 417, y: 233}, {x: 406, y: 239}];

// ---------------------------------------------------------------- enemy paths (px): streets -> crossings -> palisade
// They start just beyond the widest view the camera ever shows (480 x 320 px around the palisade), walk the lanes,
// cross at the zebra crossings and stop on the sidewalk a few px outside the palisade.
const xN = XWALK_N * T, xS = XWALK_S * T;
const NORTH_END = RING.r0 * T - 4, SOUTH_END = (RING.r1 + 1) * T + 12;   // feet y on the sidewalk outside each wall
// Lanes sit where the 3x desktop view (palisade +- ~53 px) still shows a whole walker: the lower half of the north
// street and the upper part of the south street.
const nFar = ROW.northRoad[0] * T + 30, nNear = ROW.northRoad[1] * T + 13, sNear = ROW.southRoad[0] * T + 12, sFar = ROW.southRoad[1] * T + 1;
const spawns = [
  [[96, nFar], [xN - 8, nFar], [xN - 8, NORTH_END - 6], [304, NORTH_END]],              // west, far lane north, crossing
  [[624, nNear], [452, nNear], [412, NORTH_END]],                                         // east, near lane north
  [[96, sNear], [300, sNear], [318, SOUTH_END]],                                          // west, near lane south
  [[624, sFar], [xS + 6, sFar], [xS + 6, SOUTH_END + 6], [384, SOUTH_END]],             // east, far lane south, crossing
  [[280, -20], [280, nFar - 24], [xN + 6, nFar], [xN + 6, NORTH_END - 6], [350, NORTH_END]],   // down the alley, across
  [[xS - 2, H * T + 20], [xS - 2, SOUTH_END + 8], [356, SOUTH_END]]                   // up the park footpath, across
];

const ringRect = {x: RING.c0 * T, y: RING.r0 * T, w: (RING.c1 - RING.c0 + 1) * T, h: (RING.r1 - RING.r0 + 1) * T};
const view = {
  focus: {x: ringRect.x - 72, y: ringRect.y - 48, w: ringRect.w + 144, h: ringRect.h + 96},
  core: {x: ringRect.x - 8, y: ringRect.y - 16, w: ringRect.w + 16, h: ringRect.h + 32}
};
const map = {width: W, height: H, tile: T, fill: 'city_356', view, ring: ringRect, ground, props, walls, posts, fire, seats, patrol, crates, spawns, solids};
await writeFile(url('outpost.json'), JSON.stringify(map, null, 1) + '\n');
await writeFile(url('outpost.js'), 'window.STUDY_OUTPOST = ' + JSON.stringify(map) + ';\n');
console.log('ground', ground.length, 'props', props.length, 'walls', walls.length, 'spawns', spawns.length);
