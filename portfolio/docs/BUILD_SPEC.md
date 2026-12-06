# Victor — Steampunk Town Portfolio

## Build specification for a swarm of coding agents

**Version:** 1.0 — 6 December 2026
**Status:** Ready to execute. Open decisions are listed in §19; everything else in this document is decided.
**One-line brief:** A top-down 2.5D isometric steampunk town, rendered in plain Canvas 2D, where every building is one of Victor's films. The visitor pans and zooms around the town, hovers a building to see the film's name, and clicks its door to open that film. Static files only, hosted on GitHub Pages next to the existing shelf site.

---

## 1. Product definition

### 1.1 What it is

- A single-page website. The whole experience is one canvas showing a small steampunk town from a fixed isometric angle (2:1 dimetric, camera looking down at roughly 30°).
- The town is a portfolio. Each film in Victor's filmography gets exactly one building. The building's visual identity should hint at the film (a cinema with a clock tower for the flagship film, a factory, a railway station, an airship dock, a market hall, a bank, a laboratory, a pub, etc.).
- Navigation is spatial, not a list: drag to pan, scroll/pinch to zoom, hover for the film title, click the door to open the film.
- A directory (list of films) and a minimap let visitors jump straight to a building without wandering.
- It works on desktop, tablet and phone. It degrades gracefully: with JavaScript or canvas unavailable, the page shows a plain list of the same films.

### 1.2 What it is NOT

- Not a 3D engine. No Three.js, no WebGL, no physics engine, no game engine (no Godot runtime, no Phaser). Plain HTML5 Canvas 2D and vanilla JavaScript.
- Not a game. There is no player character to control, no collision, no quests, no scoring. The "world" is a diorama you look at and click, not a place you walk through. (A single ambient automaton may wander for flavour — see §10 — but it is decoration, not a player.)
- Not a build-step project. No npm install, no bundler, no framework, no server. Open `index.html` and it runs. This is a hard constraint: the finished site must work by dropping static files on GitHub Pages.
- Not a redesign of the existing shelf. The existing site at `https://zeppyclown.github.io/leon-vasari-shelf/` stays as it is. This town is a new front door that links out to the same film pages.

### 1.3 Success criteria (whole project)

1. A first-time visitor understands within 5 seconds that this is a town and that buildings open films.
2. Every film on the existing shelf has exactly one building, and every building opens the correct film.
3. 60 fps on a mid-range phone from 2021 while panning; first paint under 1.5 s on a 4G connection; total initial download under 3 MB.
4. Works with keyboard only, works by touch, and shows a usable plain film list with JavaScript disabled.

---

## 2. Reference material (read before writing code)

Agents must read these before starting their workstream. They are the prior art this spec is built on; do not re-derive their lessons from scratch.

| Reference | URL | What to take from it |
|---|---|---|
| Steampunk City Kit (Mekai Games) | https://mekai-games.itch.io/steampunk-city-kit | The art source. §4 inventories it in full. |
| IsoCity (Victor Ribeiro) | https://github.com/victorqribeiro/isocity | The lightest possible isometric renderer: vanilla JS + Canvas 2D, zero dependencies, dual-canvas (background map canvas + foreground hover canvas), tile data in a 2D array, texture atlas in a single PNG, city state in the URL hash. MIT. Copy its architecture, not its Kenney textures. |
| Bruno Simon, folio-2019 | https://github.com/brunosimon/folio-2019 | The canonical explorable portfolio. Take: world-as-portfolio structure, one data file driving all content, Blender-to-web asset pipeline discipline. Do NOT take: its car, its physics engine, its 3D stack. |
| Web City (Carey Estes) | https://www.careyestes.com/projects/web-city | The Canvas 2D portfolio-city pattern: canvas renderer culled to the viewport, camera snapped to whole pixels, labels/search/zoom kept in the DOM (not drawn on canvas), static files, no framework, no build step. |
| Walkable City (The Bailey Perspective) | https://thebaileyperspective.com/open-source/walkable-city/ | The "each project is a building, every door opens the real site" product pattern, plus wayfinding (compass bar, place-name banner, directory that walks you to a door) and baked lighting. Its stack is Three.js; this project is Canvas 2D, but the wayfinding ideas transfer directly. |
| Isometric 2.5D in Canvas (BSWEN) | http://docs.bswen.com/blog/2026-02-21-isometric-25d-canvas-games/ | The projection maths and viewport-culling pattern for dimetric tiles with height. No WebGL or engines required. |

---

## 3. Tech stack and hard constraints

| Decision | Choice | Rationale |
|---|---|---|
| Rendering | HTML5 Canvas 2D, one `<canvas>` for the town + one overlay canvas for hover/selection highlights (IsoCity dual-canvas pattern) | Cheapest renderer that can do this. No WebGL context to lose, no GPU requirement, works everywhere. |
| Language | Vanilla JavaScript (ES2020), no framework, no transpiler | Zero build step (§1.2). Any agent can read every file. |
| Styling | One CSS file, custom properties for the palette | UI chrome (tooltip, directory, intro) is DOM, not canvas — see §9. |
| Data | `data/town.json` (town layout) + `assets/atlas/manifest.json` (sprite atlas) | Content is data, not code. Adding a film = one JSON entry. |
| Images | Sprites packed into 1–2 atlases (PNG, max 2048×2048 each). No per-sprite HTTP requests at runtime. | Keeps initial download small and draw calls cheap. |
| Fonts | One display font (steampunk, e.g. a condensed slab/engraved face) + one readable body font, self-hosted WOFF2 | No Google Fonts dependency at runtime; keeps the page self-contained. |
| Hosting | GitHub Pages, static files | Same hosting as the existing shelf. No server, no backend, no database. |
| No-JS fallback | `<noscript>` + server-rendered-equivalent static list in `index.html` | §1.3 criterion 4. |
| Browser support | Evergreen Chrome, Safari, Firefox, Edge (last 2 versions); iOS Safari 16+, Android Chrome | No polyfills for dead browsers. |

### 3.1 Hard "do not" list (applies to every agent)

- Do not add a build step, a package manager, a framework, a 3D library, a physics engine, or a game engine.
- Do not add a backend, analytics, cookies, or any network request other than the site's own files (fonts and sprites are local).
- Do not fetch the kit's full ZIP into the public repo, and do not redistribute the kit's files as a pack (see §4.5 licence).
- Do not invent film titles, links, or poster art. Film data comes from the existing shelf site only (§6.1); unknown values are `null` with a `TODO` flag, never guessed.
- Do not hard-code a building's film, position, or sprite inside JavaScript. All of that lives in `data/town.json`.

---

## 4. Asset inventory — the Steampunk City Kit

Source: https://mekai-games.itch.io/steampunk-city-kit (Mekai Games, v1.1, updated 29 Nov 2026). Read the page before touching the files.

### 4.1 Grid and format (the facts every agent needs)

- **Projection:** 2:1 isometric (dimetric). **Tile size 64×32 px.** Buildings sit on **2×2 tiles**.
- **Character scale:** pieces are sized for a 64 px-tall character. Automatons come in two sizes: **1x** for 64×32 maps (64×64 cells) and **2x** for 128×64 maps (128×128 cells; the Boiler Golem is 192×192). Use **1x** everywhere in this project.
- **File formats supplied:** Godot 4 TileSet (collision polygons, custom data: piece, tags, footprint; terrains; animated tiles; tested in Godot 4.5), Tiled tilesets (collision objects, properties, wang sets, animations), **a JSON file per piece set (atlas position, frames, timing, collision, tags)**, and **every piece as single PNG frames**. The PNG + JSON form is what this project uses — the Godot and Tiled files are reference only and are NOT shipped.
- **Sample maps:** 10 (town, park, station, sewer, lab, bank, plus 5 new in v1.1). Use them as layout reference, not as the town itself.
- **Playable demo:** a Godot 4 project. Use it only to see pieces in motion; do not ship Godot code.

### 4.2 What is in the kit (v1.1, 645 pieces)

| Group | Contents | Use in this project |
|---|---|---|
| Buildings | 42 buildings on 2×2 tiles: town houses, corner turrets, chapel, police station, post office, bakery, market hall, tenement, burnt-out ruin, lighthouse, factory, clock tower, and more. **Five are enterable, with doors in 4 states.** Chimneys smoke, cogs turn, the lighthouse lamp turns. | The film buildings. Each film gets one. The 5 enterable buildings are the natural picks for the 5 most important films — their doors animate open on hover/click. |
| Parks and gardens | Hedges and garden walls as auto-tiles (corners and ends draw themselves). Gates that open and close. Trees, flower beds, a bandstand, an orrery, a glasshouse. | Town dressing: the central square, park corners, the path to the station. |
| Sewers | A whole under-street level: sewer channel auto-tile, tunnel walls with arches and grates, sluice gates, grate bridges, outflows, ladders to manholes. | **Out of scope for v1.** Do not lay out a sewer level. |
| Railway station and sky dock | Platforms, canopies, buffer stops, semaphore signals (stop/go), water crane, ticket booth; deck plates, gangways, a winch, a windsock, beacons, mooring mast. | The station building (one film) and the sky dock (decorative landmark + airship anchor). |
| Docks, airships, steam vehicles | Canal auto-tile with stone quay, footbridges, cranes. Cargo airship, ironclad, scout, ornithopter in 4 directions, balloon. Steam tram, locomotive + tender + coach, lorry, carriage, penny-farthing, paddle steamer. | The airship is the town's moving signature (§10). The tram runs a fixed loop (§10). Canal is a decorative edge if the layout wants water. |
| Interiors | 6 rooms (pub, workshop, parlour, airship cabin, laboratory, bank) with 70 furniture pieces. Walls stand on tile edges, rooms read as cut-away boxes. | **Stretch goal only (v2).** Do not build interiors in v1. A clicked building opens the film page; it does not open an interior. |
| Pieces with states | Tile-swap state changes: valves vent/burst, tanks and kegs blow up, turrets raise the alarm, safes open, gates/sluices open, signals turn. | Hover/click states for doors (closed → open) and semaphore signals. Nothing explodes in a portfolio. |
| Auto-tiles (7 sets) | Pavements with kerbs (47 tiles), canals (47), tram rails, copper pipes, hedges, garden walls, sewer channels (15 each). Supplied as Godot terrains and Tiled wang sets. | Pavements and tram rails are the street system. The renderer must implement wang-style auto-tiling for pavements (§7.4): paint a line of pavement and corners/ends resolve themselves. |
| Automatons (20) | Clockwork characters in 8 directions at tile scale: heroes, citizens, workers, a kettle dog, a clockwork owl, enemies, the Boiler Golem. All 20 in the Automatons/Ultimate editions; **the free download has only the Newsboy**. | The Newsboy is the v1 ambient walker (§10). The other 19 are v2, after the full kit is bought. |
| Effects | 27 effects in the paid editions (smoke, steam, sparks, etc.). | v1 uses canvas-drawn smoke/steam particles instead (§10) until the kit is bought. |

### 4.3 Editions and what to buy when

| Edition | Price | Pieces | What it unlocks for this project |
|---|---|---|---|
| Free | free | 64 pieces (10%) + Newsboy automaton; straight auto-tile pieces only | **Start here.** Enough for a small town: a handful of buildings, streets, lamps, the Newsboy. Build v1 on this. |
| Kit | €14.99 | All 645 pieces, all 7 auto-tile sets, 27 effects, playable demo, 10 sample maps | Buy when the town needs more than ~6 distinct buildings. This is the expected purchase. |
| Kit + Automatons | €24.99 | Kit + all 20 automatons (1x and 2x) | Buy if the town wants more than the Newsboy walking around. |
| Ultimate | €34.99 | Everything + Blender scene + Aseprite file of every piece and automaton + 3 liveries per automaton | Only if the owner wants to edit the art itself. Not needed to build the site. |

Updates are free. Start on the free edition; the code must not depend on paid-only pieces (Agent A catalogues exactly which pieces the free edition contains, and the town layout uses only those until the owner upgrades).

### 4.4 Free fallback art (if the kit is not bought at all)

- **Free Pixel Top-down Steampunk City Tileset (16×16)** by reodesuxz — https://reodesuxz.itch.io/free-pixel-top-down-steampunk-city-tileset-16x16 — 179 sprites, free for personal and commercial use, no attribution required. Top-down (not isometric), so it is a different look: use only if the Mekai kit is unavailable. Do not mix the two kits in one town.

### 4.5 Licence (binding — read the kit's LICENSE.txt)

- Use in commercial and non-commercial projects, no royalties. **Do not resell or redistribute the assets on their own or in another asset pack. Do not use them to train machine-learning models.** Credit is not required but appreciated.
- Consequence for this repo: **commit only the sprites the town actually uses, packed into atlases** (§5). Never commit the kit ZIP, never commit the unpacked kit directory, never publish a page that lets visitors download the raw kit files. Add a `CREDITS.md` crediting Mekai Games with a link to the kit page, and include the kit's licence notice in the repo.

---

## 5. Repository layout

```
victor-town/
  index.html               # Single page. Canvas + DOM chrome + <noscript> film list.
  css/
    style.css              # All styling. Palette as custom properties (§14).
  js/
    main.js                # Bootstrap only: load manifest + town, init engine, start loop.
    iso.js                 # Projection maths + camera (§7). No DOM, no drawing.
    atlas.js               # Atlas loading, sprite lookup by piece id, frame timing.
    renderer.js            # Draw loop: culling, depth sort, layers (§8).
    town.js                # Loads data/town.json, builds the scene graph, validates it.
    input.js               # Pointer, wheel, touch, keyboard (§9).
    ui.js                  # Tooltip, directory, minimap, intro overlay, film modal/fallback.
    fx.js                  # Ambient animation: smoke, tram, airship, lamps, automaton (§10).
    audio.js               # Optional, off by default (§11). Stub in v1 if unused.
  data/
    town.json              # THE content file. All buildings, streets, props, films (§6).
  assets/
    atlas/
      town-1.png           # Packed sprite atlas (max 2048×2048).
      town-1.json          # Atlas manifest: piece id → rect, frames, anchor, tags.
      town-2.png / .json   # Second atlas only if one is not enough.
    fonts/
      *.woff2              # Self-hosted display + body fonts.
  docs/
    BUILD_SPEC.md          # This file.
  CREDITS.md               # Mekai Games credit + kit licence notice.
  README.md                # How to run (open index.html), how to add a film (edit town.json).
```

Rules: one module, one job (see §17 for ownership). No file imports another file's internals except through the interfaces in §18. `main.js` is the only file that touches more than two other modules.

---

## 6. Data model

### 6.1 Film data — source of truth

Film titles, years, links (and poster art, if any) come **only** from the existing shelf site, `https://zeppyclown.github.io/leon-vasari-shelf/`. Agent C extracts them (the site is JavaScript-rendered, so use the live browser or the repo if reachable — do not guess from the page title, which only says "Victor — Filmography"). Every film record keeps its source URL. If a film's link or year cannot be found, the field is `null` and the record carries `"todo": "confirm link"` — never invent a URL.

### 6.2 `data/town.json` schema (normative)

```json
{
  "meta": {
    "townName": "Victor Town",
    "gridTileW": 64,
    "gridTileH": 32,
    "gridW": 40,
    "gridH": 40,
    "kitEdition": "free",
    "kitVersion": "1.1"
  },
  "films": [
    {
      "id": "film-01",
      "title": "Film Title",
      "year": 2025,
      "url": "https://zeppyclown.github.io/leon-vasari-shelf/#film-01",
      "poster": null,
      "blurb": "One line, max 140 characters, from the shelf site or the owner.",
      "buildingId": "bld-cinema"
    }
  ],
  "buildings": [
    {
      "id": "bld-cinema",
      "pieceId": "building_clock_tower",
      "label": "The Clock Tower Cinema",
      "gridX": 18,
      "gridY": 16,
      "footprintW": 2,
      "footprintH": 2,
      "door": { "gridX": 19, "gridY": 18, "states": ["closed", "open"] },
      "filmId": "film-01",
      "enterable": true,
      "landmark": true
    }
  ],
  "streets": [
    { "type": "pavement", "path": [[10, 20], [11, 20], [12, 20]] }
  ],
  "props": [
    { "pieceId": "prop_lamp", "gridX": 12, "gridY": 20 },
    { "pieceId": "prop_tree", "gridX": 8, "gridY": 14 }
  ],
  "tramLine": { "path": [[6, 24], [30, 24]], "pieceId": "vehicle_tram" },
  "airship": { "pieceId": "vehicle_airship_cargo", "path": "loop", "speed": 12 }
}
```

Field rules:

- `gridX`/`gridY` are tile coordinates on a `gridW × gridH` board (default 40×40; final size is Agent C's call, documented in the file).
- `footprintW`/`footprintH` are in tiles. Buildings are 2×2 unless the piece says otherwise; the renderer uses the footprint for depth sorting and hit-testing, not the sprite's pixel size.
- `pieceId` must exist in `assets/atlas/manifest.json`. `town.js` validates this at load and logs every missing id to the console; a missing id renders a labelled placeholder box, never a crash and never a silent hole.
- `door` is required on every film building (it is the click target). `door.states` lists the sprite states the kit provides (e.g. closed/open); the renderer swaps them on hover.
- `landmark: true` marks the 1–3 biggest buildings (clock tower cinema, station, sky dock). Landmarks get a name banner and appear in the directory first.
- `films[].buildingId` and `buildings[].filmId` must agree (two-way link). Validation fails loudly in the console if they disagree.
- Streets are polylines of tile coordinates. The renderer auto-tiles pavement corners and ends from the Wang set (§7.4). An optional street `pieceId` supplies a specific tile sprite for that path, such as a station platform edge.

### 6.3 Atlas manifest schema (`assets/atlas/manifest.json`)

One entry per packed sprite, produced by Agent A from the kit's JSON:

```json
{
  "atlas": "town-1.png",
  "tileW": 64,
  "tileH": 32,
  "sprites": {
    "building_clock_tower": {
      "x": 0, "y": 0, "w": 128, "h": 192,
      "anchorX": 64, "anchorY": 192,
      "frames": 1,
      "frameMs": 0,
      "tags": ["building", "enterable", "landmark"],
      "footprintW": 2, "footprintH": 2
    },
    "chimney_smoke": {
      "x": 128, "y": 0, "w": 32, "h": 32,
      "frames": 6, "frameMs": 120, "tags": ["effect", "loop"]
    }
  }
}
```

- `anchorX`/`anchorY` is the pixel in the sprite that sits on the tile's ground point (for buildings: bottom-centre of the footprint). Every sprite must define it; the renderer trusts it blindly.
- `frames`/`frameMs` describe animation strips laid out horizontally in the atlas. `frames: 1` means static.
- `tags` come from the kit's own JSON tags, preserved verbatim.

---

## 7. Isometric engine core (`iso.js` + `renderer.js`)

This is the heart of the project. Keep it small, pure, and tested. No DOM access in `iso.js`.

### 7.1 Projection (normative — use exactly this)

Tile size: `TW = 64`, `TH = 32` (2:1 dimetric, matching the kit).

```
screenX = (gridX - gridY) * (TW / 2) + originX
screenY = (gridX + gridY) * (TH / 2) - heightPx + originY
```

- `originX`/`originY` is the camera transform (pan + zoom), owned by the camera object in `iso.js`.
- `heightPx` is a vertical lift in screen pixels (for tall sprites the anchor already accounts for height; `heightPx` is only for stacked/animated lifts such as the airship bobbing).
- Inverse (screen → tile), for hit-testing:

```
tileX = (screenX / (TW / 2) + screenY / (TH / 2)) / 2
tileY = (screenY / (TH / 2) - screenX / (TW / 2)) / 2
```

(floor both results, then verify against the building footprints — see §7.3. Inverse projection alone is not a hit test: tall sprites extend above their tile, so a click on a roof must resolve to the building whose footprint contains the tile *after* accounting for sprite height. Implement hit-testing by testing candidate buildings in reverse draw order, checking whether the click point falls inside the sprite's drawn rectangle, and falling back to the tile test.)

### 7.2 Depth sorting (painter's algorithm)

- Every drawable has a sort key: `depth = gridX + gridY`, then `height` (ground = 0, taller things later), then a stable `id` tiebreak.
- Each frame, collect the visible drawables (§7.3), sort by the key, draw back-to-front. Buildings use their footprint's far corner (`gridX + footprintW - 1 + gridY + footprintH - 1`) as the depth key so a 2×2 building sorts correctly against neighbours.
- The airship and smoke particles sort by their current position each frame (they move).

### 7.3 Viewport culling

- Compute the visible tile range from the camera transform and canvas size each frame. Only drawables whose screen rectangle intersects the viewport are collected and drawn.
- Expected result on a 40×40 town at default zoom: well under 300 `drawImage` calls per frame. If the count exceeds 400 at any supported zoom, the culling is wrong — fix it, don't raise the budget.
- Sprites are drawn with `drawImage(atlas, sx, sy, sw, sh, dx, dy, dw, dh)` from the packed atlas. No per-sprite image elements at runtime.

### 7.4 Auto-tiling (pavements, rails, hedges, canals)

- The kit's 7 auto-tile sets are wang sets: each tile's variant depends on its neighbours. Implement a bitmask lookup: for each street cell, compute the 4-neighbour mask (N/E/S/W occupied by the same set), look up the variant sprite id in a table in `town.js`, and draw that variant.
- Straight pieces only in the free edition — the renderer must still implement the mask lookup, because the paid edition adds corners/ends. The table lives in data, not in code, so upgrading the kit is a data change.

### 7.5 Camera

- State: `{ x, y, zoom }`. `zoom` range 0.5–2.0, default 1.0. Zoom is centred on the pointer (or screen centre for keyboard/buttons).
- Pan: drag with pointer, arrow keys / WASD (with Shift = faster), and on-screen buttons for touch.
- Movement is eased (lerp toward target, ~0.15/frame) and clamped so the town cannot be panned completely off-screen.
- The camera snaps drawing to whole device pixels at zoom 1.0 to keep pixel art crisp (`imageSmoothingEnabled = false` always — pixel art must never blur).
- Device pixel ratio: size the canvas backing store at `cssSize × min(devicePixelRatio, 2)`; cap at 2 for performance.

### 7.6 Render loop and dirty-redraw rule

- The loop runs on `requestAnimationFrame`, but the town is **not** redrawn every frame. Redraw when: the camera moved, an animation frame advanced, or the hover/selection state changed. Otherwise skip drawing (the canvas keeps its contents).
- Sprite-frame animation advances on a 120 ms tick (matching the kit's `frameMs`), not per frame. Smoke/steam particles update on the same tick and are capped (§10).
- Expose `window.__townDebug = { fps, drawCalls, visibleTiles }` for QA (§16).

---

## 8. Rendering pipeline (layer order)

Draw in this order, back to front, every redraw:

1. **Ground:** flat base tiles (grass/cobble) for the whole board, culled to viewport. One colour/pattern per ground type; the kit's ground tiles if present, else a flat brass-toned fill with a subtle noise pattern drawn once to an offscreen canvas and blitted.
2. **Streets and auto-tiles:** pavement, tram rails, canal (if used), hedges — resolved by the §7.4 mask lookup.
3. **Buildings and props, depth-sorted** (§7.2): buildings first by footprint, then props (lamps, trees, stalls, benches) interleaved by the same depth key.
4. **Automatons:** the Newsboy (and later, more walkers) drawn at their current tile, sorted by position.
5. **Vehicles:** the tram on its rails, the airship above everything (it flies, so it draws last among world objects, with a soft shadow ellipse on the ground beneath it).
6. **Effects:** chimney smoke, steam vents, lamp glow (radial gradients, additive-ish, cheap — pre-rendered glow sprites, not per-frame gradients where avoidable).
7. **Hover/selection overlay (second canvas):** highlight ring under the hovered building, door glow, tooltip anchor. Kept on the overlay canvas so hover never forces a town redraw.

Lighting: the town is rendered at a fixed warm "late afternoon" grade. A single semi-transparent warm overlay (drawn once per redraw, not per sprite) gives the brass/golden-hour feel. A "dusk" toggle (§10) swaps the overlay colour and turns lamps on — it is a palette swap, not a relight.

---

## 9. Interaction specification

### 9.1 Controls (all must work)

| Input | Action |
|---|---|
| Drag (mouse / one finger) | Pan the town |
| Mouse wheel / pinch | Zoom, centred on pointer |
| Arrow keys / WASD | Pan (Shift = faster) |
| `+` / `-` keys | Zoom in/out |
| `0` or Home button | Reset view to the town overview |
| `/` | Focus the directory search box |
| `M` | Toggle minimap |
| `Esc` | Close tooltip/modal, clear selection |
| Hover a building | Tooltip with film title + year; door sprite swaps to "open" state; cursor becomes a pointer |
| Click / tap a building door | Open the film (see §9.2) |
| Click a directory entry or minimap marker | Camera flies to that building and selects it |

### 9.2 What "open the film" means (decide once, in `ui.js`)

Default behaviour: open the film's URL in a **new tab**. Rationale: the town is a front door, the shelf/film page is the destination, and a new tab never strands the visitor away from the town. A modal with the film's blurb + an "Open film" button is shown on hover-click only if the owner asks for it — do not build a modal in v1 unless §19 says so. (If a modal is added later, it must show the film title, year, blurb, and a link; it must close on Esc and on backdrop click; focus must return to the building.)

### 9.3 DOM chrome (not canvas)

- **Intro overlay:** town name, one-line instruction ("Drag to explore. Click a door to open a film."), an "Enter the town" button. Dismisses on click; remembered in `sessionStorage` so it shows once per session.
- **Tooltip:** a DOM element positioned near the cursor, showing film title + year. Never drawn on canvas (text on canvas is blurry and unselectable).
- **Directory:** a slide-in panel listing every film (landmarks first, then alphabetical), each row showing the building name, film title, year. Clicking a row flies the camera there. A text filter (`/`) narrows the list.
- **Minimap:** a small canvas (or SVG) top-down plot of the town with building dots; click a dot to fly there. The minimap is a schematic (rectangles, not sprites) — cheap to draw.
- **Compass/place banner:** when the camera centres on a building, show its name in a banner (Walkable City pattern). This is the wayfinding that stops visitors feeling lost.

### 9.4 Accessibility (non-negotiable)

- Every building is reachable by keyboard: Tab moves through the directory list; Enter flies to and opens the building.
- All interactive DOM has visible focus states and accessible names (building name + film title).
- `prefers-reduced-motion`: disable camera easing, airship drift, smoke, and tram movement (town renders static, fully usable).
- `prefers-contrast: more` / forced-colors: UI chrome stays legible; the canvas gets a labelled border.
- No-JS: `index.html` contains a complete static `<ul>` of films with links, visible when scripts are off. The canvas is hidden in that case.
- Touch targets: directory rows and buttons at least 44 px tall.

---

## 10. Animation and atmosphere (cheap on purpose)

Everything here is sprite-frame swaps or a handful of canvas particles. Nothing uses physics, particles systems, or per-frame gradients.

| Effect | How | Cost control |
|---|---|---|
| Chimney smoke | 4–8 pre-rendered smoke puffs per chimney, rising and fading on the 120 ms tick; max 3 smoking chimneys | Cap total smoke particles at 60; recycle, never allocate per frame |
| Steam vents | Same as smoke, smaller, at vent props | Shares the particle pool |
| Tram | Moves along `tramLine.path` at fixed speed, sprite swaps direction at ends; pauses 2 s at each terminus | One sprite, position from a lookup, no physics |
| Airship | Drifts slowly along a fixed loop above the town, gentle vertical bob (sine), soft shadow ellipse on the ground | One sprite + one ellipse; position from time, no per-frame allocation |
| Lighthouse lamp | Rotating beam = a pre-rendered translucent wedge sprite, rotated in 8 steps | 8-step rotation only; no continuous rotation |
| Cogs | Kit cog sprites swap frames on the tick | Frame swap only |
| Lamps | Glow sprites; "dusk" toggle turns them on and darkens the overlay | Palette swap, not a relight |
| Newsboy automaton | Walks a fixed loop of waypoints (streets only), 8-direction sprites from the kit, pauses at stalls | One walker in v1; waypoints in `town.json` |
| Dusk mode | Toggle button: overlay colour changes, lamp glows on, sky strip darkens | One overlay redraw; no re-render of sprites |

Frame budget: animation tick 120 ms; render only on tick or camera/input change (§7.6). If the frame rate drops below 50 fps on the reference phone, the first thing to cut is smoke particle count, then the airship shadow, then the tram — in that order. Document the cut in the code.

---

## 11. Audio (optional, off by default)

- v1 ships **without** audio. The file `js/audio.js` exists as a stub with `init()`, `toggle()`, and `setEnabled(false)` so a later agent can add it without touching other modules.
- If added later: a single low-volume ambient loop (steam hiss + distant clock chimes), WebAudio only, no library, started only after a user gesture, with a visible mute button. Never autoplay.

---

## 12. Performance budget (normative — QA enforces these)

| Metric | Budget | How it is measured |
|---|---|---|
| Initial download (HTML+CSS+JS+fonts+first atlas) | ≤ 3 MB | Network panel, cold cache, 4G throttling |
| First contentful paint | < 1.5 s | Lighthouse, Moto G Power (2021) equivalent |
| Frame rate while panning | 60 fps, no sustained drop below 50 | `window.__townDebug.fps` over a 10 s pan |
| `drawImage` calls per redraw | ≤ 300 at default zoom | `window.__townDebug.drawCalls` |
| Atlas size | ≤ 2048×2048 per atlas, ≤ 2 atlases in v1 | File inspection |
| JS total (unminified, readable) | ≤ 60 KB | It must stay readable — no minifier in the pipeline |
| Redraws | Only on camera/input/animation-tick change (§7.6) | Code review + debug counter |

If a budget is missed, the fix is to cut work (fewer particles, smaller atlas, lower DPR cap), never to add a library or a build step.

---

## 13. Responsive behaviour

- **Desktop (≥1024 px):** full town, directory as a side panel, minimap bottom-right, hover tooltips.
- **Tablet (600–1023 px):** directory becomes an overlay panel; minimap smaller; touch drag + pinch.
- **Phone (<600 px):** town fills the screen; directory is a bottom sheet; one-finger drag pans, tap selects, pinch zooms; a "lighter world" mode is automatic: smoke particles halved, airship shadow off, DPR cap 1.5.
- The canvas always fills its container and resizes on `resize`/`orientationchange` (debounced 150 ms). Camera state survives resize.

---

## 14. Visual and art direction

- **Palette (CSS custom properties, also used for canvas overlay tints):** brass `#b08d57`, copper `#b87333`, coal `#23211f`, brick `#8a4b3a`, cream `#f2e6c9`, teal accent `#2f6f6a` (sparingly, for links/active states), soot `#171512`.
- **Typography:** display face for the town name, banners and building labels (condensed, engraved feel); clean readable sans for body/UI. Both self-hosted WOFF2. Never use a system serif for the display face.
- **UI chrome:** brass-framed panels, rivet dots on corners, thin double rules. Keep it restrained — the town is the star, the chrome is a frame.
- **Ground:** warm cobble/brass-toned base, not green grass — this is a soot-and-brass city, not a village.
- **Lighting:** fixed golden-hour grade (§8). No dynamic shadows except the airship's soft ellipse.
- **Tone:** cosy-industrial, not grim. Smoke and brass, not rust and ruin. The burnt-out ruin piece from the kit is not used for a film building.

---

## 15. Deployment

- Repo: a new public repo (suggested name `victor-town`) under the same GitHub account as the shelf (`zeppyclown`), OR a folder in the existing shelf repo — Agent G decides and documents it, but the choice must keep the shelf site working untouched.
- GitHub Pages serves the site. No build command, no Actions workflow needed (static files). If Actions is used at all, it is only to run the QA checks in §16.
- Custom domain: optional, later. Do not set one up in v1.
- Cache: sprites and fonts are content-hashed filenames in v1.1+; in v1, a query-string version (`town-1.png?v=1`) is acceptable.
- The repo README documents: how to run locally (open `index.html` or `python3 -m http.server`), how to add a film (one entry in `town.json` + one building), how to upgrade the kit (replace atlas, update manifest, keep `pieceId`s stable).

---

## 16. QA checklist and acceptance criteria

Agent G runs all of these before calling the project done. Every item is pass/fail; a fail blocks release.

**Functional**
- [ ] Every film in `town.json` has a building, and every film building opens the correct URL in a new tab.
- [ ] Hovering any building shows the right film title and year; door sprite changes state.
- [ ] Pan, zoom, reset, directory search, minimap click, and keyboard navigation all work.
- [ ] Deep link: opening `index.html#film-01` flies to that building and selects it.
- [ ] With JavaScript disabled, the plain film list is visible and every link works.
- [ ] With `prefers-reduced-motion`, the town is static but fully usable.

**Visual**
- [ ] No sprite is blurred at zoom 1.0 (`imageSmoothingEnabled = false` verified).
- [ ] No building overlaps another's door; no door is hidden behind a taller neighbour at default zoom.
- [ ] Tooltip never renders off-screen; directory and minimap never cover the centred building.
- [ ] Pixel art is crisp on a DPR 2 phone and a DPR 1 desktop.

**Performance**
- [ ] Budgets in §12 all pass on a mid-range Android phone and a laptop, cold cache.
- [ ] No console errors or warnings on load, pan, zoom, click, resize, and orientation change.
- [ ] No network request fails (all assets local; no external requests at all).

**Content**
- [ ] No invented film titles, years, or URLs (spot-check every film against the shelf site).
- [ ] `CREDITS.md` credits Mekai Games and links the kit; the repo contains no kit ZIP and no unused kit files.

---

## 17. Swarm work breakdown — 7 agents

Each agent owns the files listed, honours the interfaces in §18, and is done only when its "done criteria" pass. Agents run in parallel except where "depends on" says otherwise. **No agent edits another agent's files.** Shared files (`data/town.json` schema, `assets/atlas/manifest.json` schema) are owned by the coordinator (Agent A for the manifest, Agent C for town.json) — other agents propose changes to the owner, they do not edit them directly.

### Agent A — Asset pipeline and inventory

- **Owns:** `assets/atlas/*`, `CREDITS.md` (asset section), `docs/ASSETS.md`.
- **Inputs:** the free Steampunk City Kit ZIP (download from the kit page), the kit's per-piece JSON files.
- **Work:**
  1. Download the free edition (64 pieces + Newsboy). Record the exact kit version and file hashes.
  2. Unpack and catalogue every piece: id, group, pixel size, frames, timing, tags, footprint, anchor point. Produce a human-readable inventory in `docs/ASSETS.md`.
  3. Decide the atlas packing: which sprites go in `town-1.png` (and `town-2.png` only if needed), max 2048×2048 each. Pack with a script (checked into the repo, e.g. `tools/pack-atlas.py` — the script may use Python/Pillow; the *site* stays dependency-free, the *tooling* need not be).
  4. Emit `assets/atlas/manifest.json` exactly per §6.3. Every sprite gets a correct `anchorX`/`anchorY` (buildings: bottom-centre of footprint).
  5. Write the licence handling: `CREDITS.md`, kit licence notice, and a check that no raw kit files are committed (list exactly which sprites are used).
  6. Produce placeholder sprites for anything the town needs that the free kit lacks (e.g. a simple signpost), drawn in the same pixel style, documented as placeholders.
- **Done when:** manifest validates (every entry has x/y/w/h/anchor/frames/tags), the atlas loads in a test page with zero 404s, `docs/ASSETS.md` lists every piece with its source, and the repo contains no kit ZIP or unused kit file.
- **Depends on:** nothing. Runs first and unblocks everyone.

### Agent B — Isometric engine core

- **Owns:** `js/iso.js`, `js/renderer.js`, `js/atlas.js`.
- **Inputs:** §7, §8, and Agent A's manifest (may start with a 3-sprite fake manifest if A is not done; must re-verify against the real one).
- **Work:**
  1. `iso.js`: projection + inverse (§7.1), camera object (pan/zoom/clamp/easing), DPR handling, whole-pixel snapping.
  2. `atlas.js`: load atlases, sprite lookup by `pieceId`, frame selection by time, pre-rendered glow/overlay helpers.
  3. `renderer.js`: scene-graph collection, viewport culling (§7.3), depth sort (§7.2), layer order (§8), dirty-redraw rule (§7.6), `window.__townDebug` counters.
  4. Auto-tile mask lookup for pavements/rails/hedges (§7.4), table-driven from data.
  5. Hit-testing: point → building, using reverse draw order + sprite-rect test with tile fallback (§7.1).
- **Done when:** a test page with a fake 10×10 town renders at 60 fps while panning on a mid-range phone; draw calls ≤ 300; depth sort is visibly correct (nearer buildings overlap farther ones, never the reverse); hit-testing returns the right building for clicks on roofs, walls, and doors; zero console errors.
- **Depends on:** Agent A's manifest schema (§6.3) — not its finished art.

### Agent C — Town data and film mapping

- **Owns:** `data/town.json`, `docs/FILMS.md`.
- **Inputs:** the film list from the shelf site (§6.1), Agent A's inventory (which pieces exist), the kit's 10 sample maps (layout reference).
- **Work:**
  1. Extract every film from the shelf site: id, title, year, URL, blurb (≤140 chars). Record the source URL per film. Flag unknowns as `todo`, never invent.
  2. Assign each film a building: pick kit pieces that fit (clock tower cinema for the flagship, factory/station/dock/market/bank/lab/pub for the rest). Landmarks (1–3) are the biggest pieces.
  3. Lay out the town on a 40×40 grid (or justify a different size): streets as polylines, a central square, the station at one edge, the sky dock at the opposite edge, park corners, lamps along streets, tram line path, airship loop, Newsboy waypoints.
  4. Write `data/town.json` per §6.2, with every `pieceId` present in the manifest and every film↔building link two-way consistent. Run the validator in `town.js` and fix every error it reports.
  5. Document the layout in `docs/FILMS.md`: a table of film → building → piece → grid position → link.
- **Done when:** `town.json` validates with zero errors; every film has exactly one building; every building's door tile is reachable (not blocked by another building's footprint); the layout reads as a town (streets connect, nothing floats on grass, landmarks are visible from the overview).
- **Depends on:** Agent A's inventory (which pieces exist). May start film extraction in parallel.

### Agent D — Camera, input, and navigation

- **Owns:** `js/input.js`, minimap code inside `js/ui.js` (coordinate with Agent E on the file boundary: D owns the minimap *canvas and its click handling*, E owns the directory panel).
- **Inputs:** §7.5, §9.1, §9.3.
- **Work:**
  1. Pointer input: drag-pan, wheel-zoom (centred on pointer), pinch-zoom, tap vs drag disambiguation (a tap is < 8 px movement and < 300 ms; anything else is a pan).
  2. Keyboard: arrows/WASD pan, `+`/`-` zoom, `0` reset, `/` focus search, `M` minimap, `Esc` clear.
  3. Camera fly-to: smooth eased flight to a building (used by directory/minimap/deep links), cancellable by any input.
  4. Minimap: schematic top-down plot, building dots, viewport rectangle, click-to-fly.
  5. Deep links: parse `#film-<id>` on load, fly to that building and select it; update the hash on selection (without adding history entries on every hover).
- **Done when:** every control in §9.1 works on desktop (mouse + keyboard) and phone (touch); a tap never pans and a pan never clicks; fly-to lands centred on the building at a readable zoom; the minimap viewport rectangle tracks the camera.
- **Depends on:** Agent B's camera object and hit-testing.

### Agent E — Interaction and UI chrome

- **Owns:** `js/ui.js` (except the minimap canvas, §17 Agent D), `js/town.js` (validator), `index.html` structure, `css/style.css`.
- **Inputs:** §9.2, §9.3, §9.4, §14.
- **Work:**
  1. `index.html`: canvas elements, intro overlay, tooltip element, directory panel, minimap container, banner, `<noscript>` film list, meta tags, title.
  2. `style.css`: palette custom properties (§14), brass-framed panels, responsive breakpoints (§13), focus states, reduced-motion and forced-colors rules.
  3. `ui.js`: tooltip (position, content, off-screen clamping), directory (list, filter, landmark-first ordering), place banner, intro overlay with `sessionStorage` once-per-session behaviour, selection state, film opening (new tab, §9.2).
  4. `town.js`: load + validate `town.json` (missing `pieceId`, broken film↔building links, unreachable doors, duplicate ids) with loud console errors and placeholder rendering, never a crash.
  5. Accessibility pass: keyboard reachability of every building via the directory, focus management, `aria` names, reduced-motion handling, no-JS list.
- **Done when:** the §16 functional and accessibility checklists pass for the UI items; the intro shows once per session; the tooltip never leaves the viewport; the page is fully usable from keyboard alone.
- **Depends on:** Agent B (renderer + hit-test) and Agent C (town.json).

### Agent F — Animation and atmosphere

- **Owns:** `js/fx.js`, `js/audio.js` (stub).
- **Inputs:** §10, §11, Agent A's effect sprites.
- **Work:**
  1. Particle pool for smoke/steam: fixed-size array (cap 60), recycled, updated on the 120 ms tick, drawn as pre-rendered sprites.
  2. Tram: position from `tramLine.path` by time, direction sprite swap, 2 s terminus pauses.
  3. Airship: fixed loop path, sine bob, shadow ellipse on the ground, drawn last.
  4. Lighthouse beam: 8-step rotation of a pre-rendered wedge sprite.
  5. Cogs and door states: frame swaps on the tick; door opens on hover (state swap from the kit's 4 door states).
  6. Dusk toggle: overlay palette swap + lamp glow sprites on; respects `prefers-reduced-motion` (all motion off, town static).
  7. `audio.js` stub with the §11 interface, disabled by default.
- **Done when:** all effects run within the §12 frame budget; with reduced-motion on, zero motion occurs; turning effects off (a debug flag) changes nothing else.
- **Depends on:** Agent B's render loop/tick and Agent A's sprites.

### Agent G — Build, deploy, and QA

- **Owns:** `README.md`, deployment, QA reports in `docs/QA.md`.
- **Inputs:** §12, §15, §16.
- **Work:**
  1. Decide the repo (new `victor-town` repo vs folder in the shelf repo) and document the choice; set up GitHub Pages.
  2. Wire the QA checklist (§16) into a repeatable procedure; run it on desktop Chrome/Safari/Firefox and a mid-range Android phone + iPhone.
  3. Measure the §12 budgets with cold cache and 4G throttling; file a report in `docs/QA.md` with numbers, not adjectives.
  4. Verify the licence constraints (§4.5): no kit ZIP, no unused kit files, `CREDITS.md` present.
  5. Own the release: tag v1.0 when every §16 box is ticked.
- **Done when:** the site is live on GitHub Pages, every §16 item passes, and `docs/QA.md` records the evidence.
- **Depends on:** everyone (runs last, but sets up the repo and Pages on day one so other agents can deploy previews).

---

## 18. Contracts between agents (do not break these)

| Contract | Owner | Consumers | Rule |
|---|---|---|---|
| `assets/atlas/manifest.json` schema (§6.3) | Agent A | B, C, F | Schema changes need A's sign-off; `pieceId`s are stable once published. |
| `data/town.json` schema (§6.2) | Agent C | B, D, E | Schema changes need C's sign-off; film↔building links must stay two-way consistent. |
| `iso.js` API: `tileToScreen`, `screenToTile`, `Camera` | Agent B | D, F | Pure functions; no DOM; no drawing. Signature changes need B's sign-off. |
| Renderer API: `render(scene, camera)`, `window.__townDebug` | Agent B | D, E, F, G | The renderer never reads `town.json` directly; it renders the scene graph `town.js` builds. |
| `town.js` scene graph shape | Agent E | B | Documented in code comments: `{ ground, streets, drawables[], walkers[], vehicles[], effects[] }`, each drawable carrying `{ pieceId, gridX, gridY, depth, rect, filmId? }`. |
| Event flow | All | All | Input → camera/selection state → render. No module writes another module's state; state lives in one `state` object owned by `main.js` and passed by reference. |

---

## 19. Open decisions (for the owner — everything else is decided)

1. **Film list.** Agent C extracts it from the shelf site, but the owner should confirm the final list and which film is the flagship (gets the clock-tower cinema). If the shelf has films the owner does not want in the town, say so — the town shows only what the owner confirms.
2. **Town name.** Spec uses "Victor Town" as a placeholder. The owner may rename it; it is one field in `town.json`.
3. **Free kit vs full kit.** v1 is built on the free edition (64 pieces). Buying the full kit (€14.99) is recommended before v1.1 if the town needs more than ~6 distinct buildings; the code is written so upgrading is a data change, not a rewrite.
4. **Film opening behaviour.** Default is a new tab (§9.2). If the owner prefers an in-page modal with blurb + link, say so before Agent E starts — it is a small change early and a refactor late.
5. **Audio.** Off in v1 (§11). Only add it if the owner wants it.
6. **Interiors (v2).** The kit has 6 furnished rooms. Entering a building could one day show its interior instead of opening the film page. Explicitly out of v1 scope.

---

## 20. Order of operations

```
Week 1 (parallel):  A (assets) ─┐
                    C (films, can start extraction now) ─┤
                    B (engine core, fake manifest first) ─┤
                                                          ├─► integration
Week 2 (parallel):  D (input/nav, needs B) ─┐
                    E (UI, needs B + C) ─────┤
                    F (fx, needs B + A) ─────┤
Week 2 end:         G (deploy + QA, repo ready from day one)
```

- Day one: Agent G creates the repo and GitHub Pages so every agent can deploy previews.
- Agent B must publish the `iso.js` API and the scene-graph shape by the end of week 1 — D, E, and F build against it.
- Agent A must publish the manifest schema by the end of week 1 — C's layout depends on real `pieceId`s.
- Integration is a real step, not a hope: one agent (suggest G) owns the first full assembly and the §16 checklist.

---

## 21. Definition of done (whole project)

The project is done when §16 passes in full on the live GitHub Pages URL, `docs/QA.md` records the numbers, and the owner has clicked every building's door and confirmed the right film opens. Anything in §19 still undecided at that point is recorded as a v1.1 item, not a blocker.

---

## Appendix A — Worked example: the projection maths

Tile 64×32. Town origin at grid (0,0) drawn at screen (originX, originY).

```
tileToScreen(gx, gy):
  sx = (gx - gy) * 32 + originX
  sy = (gx + gy) * 16 + originY
screenToTile(sx, sy):
  dx = sx - originX; dy = sy - originY
  gx = (dx / 32 + dy / 16) / 2
  gy = (dy / 16 - dx / 32) / 2
```

A 2×2 building at grid (18,16) has its ground anchor at the centre of its footprint: grid (19,17) → screen ((19−17)×32, (19+17)×16) = (64, 576) plus origin. Its sprite (128×192) is drawn with its bottom-centre at that point. Its depth key is 19+17 = 36 (far corner), so a building at (20,16) with depth 37 draws in front of it, and one at (18,15) with depth 34 draws behind it.

## Appendix B — Worked example: one film building end-to-end

Film "Example" (2025), URL `https://zeppyclown.github.io/leon-vasari-shelf/#example`.

1. Agent C adds a film record and a building record in `town.json` (`pieceId: "building_factory"`, grid (22,14), footprint 2×2, door at (23,16), `filmId: "film-example"`, `enterable: true`).
2. Agent A has already packed `building_factory` into `town-1.png` with anchor bottom-centre and listed it in `manifest.json`.
3. Agent B's renderer draws it in depth order; hover swaps its door sprite to the open state (kit door states) and Agent E's tooltip shows "Example (2025)".
4. Agent D's input maps the click to the door via hit-testing; Agent E opens the film URL in a new tab.
5. Agent G's QA clicks it on desktop and phone and ticks the box.

## Appendix C — Sources

- Steampunk City Kit, Mekai Games: https://mekai-games.itch.io/steampunk-city-kit
- IsoCity, Victor Ribeiro (MIT): https://github.com/victorqribeiro/isocity
- folio-2019, Bruno Simon (MIT): https://github.com/brunosimon/folio-2019
- Web City, Carey Estes: https://www.careyestes.com/projects/web-city
- Walkable City, The Bailey Perspective: https://thebaileyperspective.com/open-source/walkable-city/
- Isometric 2.5D in Canvas: http://docs.bswen.com/blog/2026-02-21-isometric-25d-canvas-games/
- Free top-down steampunk tileset (fallback art), reodesuxz: https://reodesuxz.itch.io/free-pixel-top-down-steampunk-city-tileset-16x16
