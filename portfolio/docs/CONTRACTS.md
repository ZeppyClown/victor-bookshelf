# Contracts for the parallel build (normative, overrides BUILD_SPEC.md where they differ)

Read `docs/BUILD_SPEC.md` first. This file pins down the exact code interfaces so seven agents can work at the
same time in the same folder (`/Users/victorchua/Documents/book/portfolio`) without waiting for each other.

## 0. Ground rules for every agent

- Work only inside `portfolio/`. Never touch the shelf site files outside it (`src.html`, `index.html`, `worker/`, `fonts.css`).
- Edit only the files you own (table in §1). If you need a change in someone else's file, write it in
  `docs/REQUESTS.md` (append a line: `- [from X to Y] request`) and work around it in your test page.
- **Do not run `git commit`, `git stash`, `git checkout`, `git reset` or anything that changes git state.** Other agents
  are editing the same checkout. The coordinator commits at the end.
- **Classic scripts, no ES modules.** The site must run when `index.html` is opened from `file://` and from GitHub Pages
  (`https://zeppyclown.github.io/leon-vasari-shelf/portfolio/`). Each file is an IIFE that attaches to one global
  namespace: `window.Town = window.Town || {}; Town.iso = {...}`. Load order in `index.html`:
  `iso.js, atlas.js, town.js, renderer.js, fx.js, audio.js, ui.js, minimap.js, input.js, main.js`.
- Because `fetch()` fails on `file://`, data files are ALSO shipped as scripts: `data/town.js` sets
  `window.TOWN_DATA = {...}` (identical to `data/town.json`) and `assets/atlas/manifest.js` sets
  `window.ATLAS_MANIFEST = {...}` (identical to `manifest.json`). Loaders use the global if present, else fetch the JSON.
  The owners of the JSON files also own and regenerate the `.js` twins (a one-line tool script is fine).
- Every agent writes its own test page `tests/<agent-letter>-*.html` to prove its part works in isolation.
- Vanilla ES2020, readable, commented where non-obvious. No libraries, no build step, no network requests other than
  the site's own files. Total JS budget for the site is 60 KB unminified — be economical.
- Motion design rule from the owner: no CSS `opacity` fade animations and no CSS `@keyframes`; use the Web Animations API
  (`el.animate`) for any DOM motion, and respect `prefers-reduced-motion`.
- Finish with a short report: files written, how you tested, what is left, any requests made to other agents.

## 1. File ownership

| Agent | Owns |
|---|---|
| A — assets | `assets/atlas/*` (`town-1.png`, `manifest.json`, `manifest.js`), `tools/*` (pack scripts), `docs/ASSETS.md`, `CREDITS.md`, `LICENSE-ASSETS.txt` |
| B — engine | `js/iso.js`, `js/atlas.js`, `js/renderer.js`, `js/main.js`, `tests/B-*.html` |
| C — data | `data/town.json`, `data/town.js`, `docs/FILMS.md` |
| D — input/nav | `js/input.js`, `js/minimap.js` (minimap moved out of ui.js to avoid a shared file) |
| E — UI | `index.html`, `css/style.css`, `js/ui.js`, `js/town.js`, `assets/fonts/*` |
| F — fx | `js/fx.js`, `js/audio.js` |
| G — integration/QA | `README.md`, `docs/QA.md`, final wiring fixes after everyone is done |

## 2. Coordinates (one definition for everyone)

- Grid: tile `(x, y)` covers the continuous square `[x, x+1) × [y, y+1)`. +x runs to screen lower-right, +y to screen lower-left.
- **World pixels** (before camera): `wx = (gx - gy) * 32`, `wy = (gx + gy) * 16` for continuous grid coords `gx, gy`.
  So the top vertex of tile (x,y) is at world `((x-y)*32, (x+y)*16)` and the tile's centre is at grid `(x+0.5, y+0.5)`.
- **Ground point** of anything with a footprint: grid `(gridX + footprintW/2, gridY + footprintH/2)` — the footprint
  centre (BUILD_SPEC Appendix A). A 1×1 prop at (12,20) has its ground point at grid (12.5, 20.5).
- **Sprite anchor**: `anchorX, anchorY` in the manifest is the sprite pixel that is drawn exactly on the ground point.
  For a building whose diamond footprint fills the sprite's bottom, that is `(w/2, h - footprintH*16)` approximately
  (the centre of the bottom diamond). Agent A computes it per sprite; the renderer trusts it blindly.
- **Camera** `{x, y, zoom}`: `x, y` is the world point shown at the centre of the canvas.
  `screen = (world - cam) * zoom * dpr + canvasBackingSize/2` (backing pixels). CSS pixels: drop the `* dpr` and use css size.
- Depth key (BUILD_SPEC §7.2): `depth = (gridX + footprintW - 1) + (gridY + footprintH - 1)`, then `height`, then `id`.
  Moving things (walkers, vehicles) use `floor(gx) + floor(gy)` of their current position.

## 3. `assets/atlas/manifest.json` (Agent A)

Exactly BUILD_SPEC §6.3, plus these optional sprite fields:

```json
{
  "atlas": "town-1.png",
  "tileW": 64, "tileH": 32,
  "sprites": {
    "bld_clocktower": { "x":0,"y":0,"w":128,"h":192,"anchorX":64,"anchorY":160,"frames":1,"frameMs":0,
      "tags":["building","enterable","landmark"],"footprintW":2,"footprintH":2,
      "states": { "open": "bld_clocktower__open" },
      "door": { "x": 40, "y": 150, "w": 20, "h": 30 },
      "chimneys": [ { "x": 30, "y": 12 } ] },
    "pave_0": { "...": "auto-tile variant, 64x32, anchor at its centre (32,16)" }
  },
  "autotile": { "pavement": { "0":"pave_0", "1":"pave_1", "...": "...", "15":"pave_15" },
                "rail":     { "...": "..." } }
}
```

- `states.open`: sprite id drawn instead of the base when a building's `state === 'open'` (door open). Same size/anchor.
- `door`: rectangle in sprite pixels of the door (for the hover glow and the door hit test).
- `chimneys`: smoke emitter points in sprite pixels (for Agent F).
- `autotile`: N/E/S/W 4-bit mask → sprite id. Bits: `N=1` (tile at y-1), `E=2` (x+1), `S=4` (y+1), `W=8` (x-1).
  Every one of the 16 masks must map to a sprite (reuse the straight piece if the free kit lacks corners).
- Sprite id naming: `bld_*` buildings, `prop_*` props, `pave_*`, `rail_*`, `ground_*`, `veh_*` vehicles
  (`veh_tram_ne`, `veh_tram_sw`, `veh_airship`), `auto_newsboy_<dir>` (dir = n, ne, e, se, s, sw, w, nw),
  `fx_*` effects (`fx_smoke`, `fx_glow`, `fx_beam`).
- Agent A publishes a **stub manifest within its first few minutes** (real ids, placeholder rects pointing at a simple
  generated atlas) so B, C and F can start; then replaces it with the real one keeping the same ids.

## 4. `data/town.json` (Agent C)

BUILD_SPEC §6.2, with these pinned details:
- `films[]`: `{ id, title, year, url, poster, blurb, buildingId, source, kind, todo? }`. `kind` is `"film"` or `"book"`
  (the shelf holds Leon Vasari's films and also books he added). Ids are `film-<shelf id>`.
- `buildings[]`: as §6.2. `pieceId` must exist in the manifest. `door` is `{gridX, gridY}` = the street tile in front of the door.
- `streets[]`: `{ type: "pavement" | "rail", path: [[x,y],...] }` — consecutive points may be any distance apart
  along one axis (a straight run); the loader expands them to every tile.
- `props[]`: `{ pieceId, gridX, gridY }` (1×1 unless the manifest says otherwise).
- `tramLine`: `{ path: [[x,y],...], pieceIds: { "ne": "...", "sw": "..." } }` along a `rail` street.
- `airship`: `{ pieceId, loop: [[x,y],...], speed, altitudePx }` (grid points; speed in tiles per second).
- `walkers[]`: `{ id, pieceIdPrefix: "auto_newsboy_", waypoints: [[x,y],...], speed }` along pavement.
- `meta.ground`: sprite id of the ground tile or `null` (renderer then draws a flat brass/cobble fill).

## 5. JavaScript APIs

### `Town.iso` (Agent B, pure, no DOM)
```
TW = 64, TH = 32
gridToWorld(gx, gy) -> {x, y}
worldToGrid(wx, wy) -> {x, y}            // continuous; floor for a tile
class Camera {
  constructor({ minZoom=0.5, maxZoom=2, bounds:{minX,minY,maxX,maxY} })   // bounds in world px
  x, y, zoom                              // current (eased)
  target: {x, y, zoom}
  viewW, viewH, dpr                       // css size + device pixel ratio (cap 2, 1.5 on phones)
  setViewport(cssW, cssH, dpr)
  worldToScreen(wx, wy) -> {x, y}         // CSS pixels
  screenToWorld(sx, sy) -> {x, y}         // CSS pixels in
  screenToGrid(sx, sy) -> {x, y}
  panBy(dxCss, dyCss)                     // moves target, instant=false
  zoomAt(factor, sxCss, syCss)            // keeps the world point under the pointer fixed
  flyTo(wx, wy, zoom, { instant=false })  // eased; any panBy/zoomAt cancels a flight
  reset()                                 // overview of the whole town
  update(dtMs) -> boolean                 // eases toward target (~0.15 per 16 ms), returns true if it moved
  reducedMotion = false                   // when true, update() jumps straight to target
}
```

### `Town.atlas` (Agent B)
```
load(manifest = window.ATLAS_MANIFEST, baseUrl = 'assets/atlas/') -> Promise<Atlas>
Atlas: { image, manifest, get(id) -> sprite|null, has(id),
         frameAt(sprite, tMs) -> int,
         draw(ctx, id, sx, sy, scale, frame=0) -> boolean }   // sx,sy = backing-pixel screen pos of the ground point
// draw() places the sprite's anchor at (sx, sy); unknown id -> draws a labelled magenta placeholder box and returns false
```

### `Town.town` (Agent E)
```
load(atlas) -> Promise<Scene>   // uses window.TOWN_DATA or fetches data/town.json; validates; never throws on bad data
validate(data, manifest) -> string[]   // every problem, also console.error'd
Scene = {
  meta, gridW, gridH, data,
  films: Map<filmId, film>, buildings: Map<buildingId, building>,
  streets: [{ gridX, gridY, set, pieceId }],         // auto-tile resolved with manifest.autotile
  drawables: [{ id, kind: 'building'|'prop', pieceId, gridX, gridY, footprintW, footprintH,
                depth, height, state: 'closed'|'open', buildingId?, filmId?, label?, landmark?, door? ,
                rect: null }],                       // renderer writes rect = {x,y,w,h} CSS px each redraw
  walkers: [],   // Agent F fills/updates: { id, pieceId, gx, gy, heightPx:0, frame }
  vehicles: [],  // Agent F fills/updates: { id, pieceId, gx, gy, heightPx, frame, shadow:boolean }
  errors: string[]
}
```

### `Town.renderer` (Agent B)
```
create({ canvas, overlay, atlas, state }) -> Renderer
Renderer: {
  resize()                                  // reads canvas CSS size + state.dpr, sizes backing stores
  render(scene, camera)                     // full town redraw, layers per BUILD_SPEC §8; calls hooks
  renderOverlay(scene, camera)              // hover ring + door glow + selection on the overlay canvas only
  hitTest(scene, camera, sxCss, syCss) -> drawable|null   // buildings with filmId first, reverse draw order, sprite rect then tile fallback
  onLayer(name, fn)                         // name: 'effects' | 'lighting'; fn(ctx, view) where
                                            // view = { project(gx, gy, heightPx) -> {x,y} backing px, scale, dpr, camera, state }
  stats: { fps, drawCalls, visibleTiles }   // mirrored to window.__townDebug
}
```

### `state` object (created by `main.js`, passed by reference to everyone)
```
{ camera, scene, atlas, renderer,
  hover: buildingId|null, selected: buildingId|null,
  dusk: false, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  lite: innerWidth < 600, dpr,
  dirty: true, overlayDirty: true, now: 0 }
```
Any module that changes what the town looks like sets `state.dirty = true` (or `overlayDirty` for hover/selection only).

### `Town.fx` (Agent F)
```
init(state)                 // reads state.scene.data (tramLine, airship, walkers, building chimneys) and fills scene.vehicles / scene.walkers
tick(nowMs) -> boolean      // called by main every 120 ms; advances particles/positions/frames; returns true if anything changed
draw(ctx, view)             // registered by main via renderer.onLayer('effects', Town.fx.draw): smoke, steam, glows, beam
setDusk(on)                 // sets state.dusk, state.dirty
setEnabled(on)              // debug kill switch; off = nothing moves, nothing else changes
```
`Town.audio`: `init()`, `toggle()`, `setEnabled(false)` stub.

### `Town.ui` (Agent E)
```
init(state, { flyTo(buildingId), open(buildingId) })
showTooltip(drawable, sxCss, syCss) / hideTooltip()
setBanner(text|null)
select(buildingId|null)     // sets state.selected, overlayDirty, banner
openFilm(buildingId)        // window.open(url, '_blank', 'noopener')
focusSearch(), toggleDirectory(force?), closeAll()
```

### `Town.input` and `Town.minimap` (Agent D)
```
Town.input.attach(state, { canvas, ui: Town.ui, renderer, onChange() })
  // drag/wheel/pinch/keys per BUILD_SPEC §9.1, tap = <8px and <300ms; hover -> renderer.hitTest -> state.hover,
  // building.state='open' on hover, ui.showTooltip; tap/click on a film building -> ui.select + ui.openFilm.
  // Deep links: #film-<id> on load and on hashchange -> flyTo + select; selection updates the hash with history.replaceState.
Town.input.flyToBuilding(state, buildingId)   // used by ui directory and minimap
Town.minimap.create(state, container, onPick(buildingId)) -> { draw(), toggle(force?) }
```

### `main.js` (Agent B)
Creates `state`, loads atlas + scene, creates renderer, calls `Town.fx.init`, `Town.ui.init`, `Town.input.attach`,
`Town.minimap.create`, registers `renderer.onLayer('effects', Town.fx.draw)`, then runs the rAF loop:
camera.update → if moved `dirty`; every 120 ms `fx.tick` → `dirty`; redraw only when dirty / overlayDirty;
minimap.draw when the camera moved. Debounced (150 ms) resize. Every call into a module that may not exist yet is
guarded (`Town.fx && Town.fx.init(...)`) so the page runs with any subset of modules present.
