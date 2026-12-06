# v0.2 contracts — increment 1 (town layout + mayor map + defence view) and the art pass

Read `docs/SPEC-v0.2.md` first, then this file. The v0.1 rules in `docs/CONTRACTS.md` §0 still apply
(own files only, `docs/REQUESTS.md` for requests, never change git state, never deploy, never copy raw packs,
classic scripts on `window.Study`, works from `file://` and under `https://zeppyclown.github.io/victor-bookshelf/study/`,
no `@keyframes`/opacity fades, Playwright screenshots you look at, finish with a report).
The site is live: do not touch `worker/` or `js/api.js` in this increment (the server is unchanged).

## 1. Ownership
| Agent | Owns |
|---|---|
| L layout | `data/town.json`, `data/town.js` (`window.STUDY_TOWN`), `tools/build-town.mjs`, `docs/TOWN.md` |
| M mayor | `js/mayor.js`, `css/mayor.css`, `assets/ui/map/*`, and the integration edits in `index.html`, `js/main.js`, `css/desk.css` (view switching) |
| V defence view | `js/iso.js`, `js/isoatlas.js`, `js/siege.js`, `tests/V-*.html` |
| Z horde art | `assets/atlas/horde.png/.json/.js` (`window.STUDY_ATLAS_HORDE`), `tools/draw-horde.py`, `docs/HORDE.md` |
| T siege art | `assets/atlas/siege.png/.json/.js` (`window.STUDY_ATLAS_SIEGE`), `tools/draw-siege.py`, `docs/SIEGE.md` |
| N names (Gemini) | `data/names.json`, `data/names.js` (`window.STUDY_NAMES`) |
| H health bars (Gemini) | `js/hpbar.js`, `assets/ui/hp/*`, `tests/H-hpbar.html` |
The v0.1 outpost files (`js/outpost.js`, `js/atlas.js`, `data/outpost.*`, `assets/atlas/world.*`, `robots.*`) stay
untouched; V and M may stop loading them in the page but must not delete them.

## 2. Isometric conventions (same as the portfolio town)
2:1 isometric, tile 64×32. Grid tile (x, y); world px `wx = (gx-gy)*32`, `wy = (gx+gy)*16`. Ground point of a
footprint = its centre. Sprite `ax, ay` = the pixel drawn on the ground point. Depth = far corner `x+w-1 + y+h-1`.
Kit art (buildings, pavement, rails, props, Newsboy, airship) is reused from the portfolio atlas:
`../portfolio/assets/atlas/manifest.js` (`window.ATLAS_MANIFEST`, image `town-1.png`, ids like `bld_*`, `pave_*`,
`prop_*`, `ground_*`, autotile table). The study page loads it by relative path. Do not edit `portfolio/`.

## 3. `data/town.json` (L)
```json
{
  "meta": { "name": "…", "gridW": 36, "gridH": 36, "tileW": 64, "tileH": 32, "seed": 1 },
  "core": { "id": "hall", "gridX": 17, "gridY": 17, "pieceId": "bld_clocktower" },
  "districts": [ { "id": "d-north", "name": "…", "rects": [[x, y, w, h]], "color": "#b08d57" } ],
  "streets":  [ { "type": "pavement" | "rail", "path": [[x, y], ...] } ],
  "buildings":[ { "id": "b1", "pieceId": "bld_pub", "gridX": 0, "gridY": 0, "district": "d-north" } ],
  "props":    [ { "pieceId": "prop_lamp", "gridX": 0, "gridY": 0 } ],
  "lanes":    [ { "id": "lane-n1", "district": "d-north", "path": [[x, y], ...], "target": "gate-n" } ],
  "walls":    [ { "id": "wall-n1", "district": "d-north", "axis": "x" | "y", "gridX": 0, "gridY": 0, "length": 4, "maxHp": 200 } ],
  "gates":    [ { "id": "gate-n", "district": "d-north", "axis": "x" | "y", "gridX": 0, "gridY": 0, "maxHp": 300 } ],
  "slots":    [ { "id": "s-n1", "district": "d-north", "gridX": 0, "gridY": 0, "allowed": ["gunner","gatling","cannon","tesla","searchlight"] } ],
  "demo":     { "defences": [ { "slot": "s-n1", "type": "gunner", "level": 1, "hp": 1, "maxHp": 1 } ],
                "hp": { "wall-n1": 0.8, "gate-n": 0.45 } }
}
```
- A walled town: the core (town hall / clock tower) in the middle, 4–6 districts around it, an outer wall ring of
  wall segments along the grid axes with 1 gate per district, streets inside, lanes outside the wall that run from
  the map edge to each gate (enemies only walk lanes; lanes never cross buildings), 2–4 tower slots per district
  just inside the wall covering its lanes. Uses only ids in the portfolio manifest; district names come from
  `data/names.json` when present (placeholders until then).
- `demo` is static sample state for increment 1 (no server data yet) so both views can show towers and health bars.
- `tools/build-town.mjs` generates it and validates: ids exist, no overlaps, lanes connected to their gate, every
  gate has ≥ 1 slot in range (≤ 5 tiles), every district reachable from the core.

## 4. Art ids
**Z — horde (`horde.*`)**, isometric, 4 diagonal dirs `ne|nw|se|sw` (screen up-right, up-left, down-right, down-left;
`nw`/`sw` may be mirrored copies only if the design is symmetric — say so in the manifest with `"flipOf"`):
`hz_small_*`, `hz_big_*`, `hz_axe_*` (zombies), `hr_scuttler_*`, `hr_walker_*`, `hr_brute_*` (copper robots),
actions `walk` (4–6 frames), `attack` (3–4), `death` (5–7, any dir aliased), `idle` (2). Id = `<unit>_<action>_<dir>`.
Scale: a small zombie ≈ the Newsboy's height (~40–48 px tall on the 64×32 grid); brute ≈ 1.6×.
**T — siege (`siege.*`)**, isometric:
- Towers `tw_<type>_l<1|2|3>_<idle|fire>` for `gunner|gatling|cannon|tesla|searchlight`, 1×1 tile footprint,
  levels visibly bigger/brassier; `fire` 3–6 frames (searchlight: `fire` = beam on). Gunner tower = a raised
  wooden/brass platform with a crew member (you may cut the v0.1 bot sprites from `assets/atlas/world.*` and place
  them on it, or redraw).
- Walls `wl_<x|y>_<intact|damaged|breached>` (one tile segment along grid axis x or y), corner `wl_corner`,
  gates `gt_<x|y>_<closed|damaged|breached>`.
- Projectiles/effects: `pj_shell`, `pj_tracer`, `fx_arc` (tesla, frames), `fx_steam`, `fx_blast`, `fx_beam`
  (searchlight cone), `fx_overrun_smoke`, `fx_spark`.
Both: manifest format like the portfolio manifest (`x,y,w,h,ax,ay,frames,frameMs`, horizontal frame strips),
1 px dark outline and top-left light matching the Mekai kit, palette sampled from the kit. Publish a **stub** with
all ids in your first minutes, keep ids stable. Original art only.

## 5. JS APIs
- **V** `Study.iso` (projection + camera, ported from `portfolio/js/iso.js`), `Study.isoatlas` (loads and merges
  `ATLAS_MANIFEST` + `STUDY_ATLAS_SIEGE` + `STUDY_ATLAS_HORDE`, draw with anchors/flip, placeholders), and
  `Study.siege = { mount(canvas, getState), setState(state), show(on) }` — renders the town from `STUDY_TOWN`
  (ground, streets autotiled, buildings, props, walls/gates in the state matching their hp fraction
  (>0.5 intact, >0 damaged, 0 breached), defences from `demo`, health bars over walls/gates/towers via
  `Study.hpbar`), fixed camera framing the whole walled town at a whole-number-ish zoom, crisp pixels, idle
  ambient only (no enemies in increment 1). Redraw only when needed.
- **M** `Study.mayor = { mount(el, getState), setState(state), show(on) }` — the paper map: a top-down schematic
  of `STUDY_TOWN` drawn in the Cozy Desk hand-inked style (paper texture, ink lines for streets and walls,
  district washes in their colours with names, the core, gates, slots as pins, towers as stickers with level
  marks, health bars as small ink bars, lanes as dashed arrows from the edges, a legend and the next threat
  forecast placeholder). Hover/focus a pin to see what's there. Canvas or SVG — SVG preferred (crisp, accessible).
  **View switching (M):** the desk window shows the mayor map when `session.phase` is `idle` or `break`, and the
  defence view (`Study.siege`) during `focus`; a small toggle lets you peek at the other view any time.
- **H** `Study.hpbar = { draw(ctx, x, y, w, frac, opts), html(frac, opts) }` — pixel health bar for canvas
  (cut from Hollow Creek `bars/`, colour shifts green→amber→red, crisp at whole zooms) and a DOM/SVG variant for
  the map (ink style, `opts.style = 'ink'`).
- **N** `data/names.json`: `{ "town": "…", "districts": [6 names], "towers": {type: {name, blurb ≤ 90 chars}},
  "enemies": {id: {name, blurb}} }` — steampunk, cosy-grim, no real places or people, no names from existing games.

## 6. Script order (M maintains `index.html`)
`../portfolio/assets/atlas/manifest.js, assets/atlas/siege.js, assets/atlas/horde.js, data/town.js, data/names.js,
js/api.js, js/hpbar.js, js/iso.js, js/isoatlas.js, js/siege.js, js/mayor.js, js/desk.js, js/main.js`.
