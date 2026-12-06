# Contracts for the parallel build (normative)

Read `docs/SPEC.md` first. Folder: `/Users/victorchua/Documents/book/study` (agents work here in parallel).

## 0. Ground rules
- Edit only the files you own (§1). Need something from another agent? Append to `docs/REQUESTS.md`
  (`- [from X to Y] ...`) and work around it with a fake in your own test page.
- **Never change git state** (no commit/stash/checkout/reset/add). Never touch files outside `study/`.
- **Raw asset packs are never copied into the repo.** Sources (already extracted, read-only):
  `/tmp/lv-assets/<pack>/` for PostApocalypse_AssetPack_v1.1.2, craftpix-net-free-urban-zombie-survival-pixel-art-minigame-kit,
  HollowCreek_UI_Kit_Free, CozyDeskUI_Demo, Bitcrawl_Free_Roguelike_v1, "scifi portrait pack" (no licence: no longer used); and
  `/tmp/lv-kit/SteampunkCityKit_FREE/` (Mekai, style reference for copper robots). Only packed atlases / the specific
  cut-out PNGs the site uses go into `study/assets/`. Pillow: `/tmp/lv-kit/venv/bin/python -I`.
- Front end: vanilla ES2020, **classic scripts** attaching to `window.Study`, no build step, no libraries, no external
  network requests except the API. Must also work opened from `file://` (falls back to local mode, §4).
- Motion: no CSS `@keyframes` and no CSS opacity-fade animations; DOM motion via WAAPI (`el.animate`);
  respect `prefers-reduced-motion`. Canvas: `imageSmoothingEnabled = false`, whole-number zoom only.
- Test with Playwright (Node: `const {createRequire}=require('module'); const pw=createRequire('/Users/victorchua/.npm/_npx/e41f203b7505f1fb/node_modules/x.js')('playwright')`
  or `npx -y playwright`). Save screenshots to `/tmp/st-<agent>-*.png` and LOOK at them.
- Finish with a short report: files, how tested, what's left, requests made.

## 1. Ownership
| Agent | Owns |
|---|---|
| SA assets | `assets/atlas/world.png`, `assets/atlas/world.js` (+`.json`), `assets/ui/*`, `assets/portraits/*`, `tools/pack-*.py`, `docs/ASSETS.md`, `CREDITS.md` |
| SR robots | `assets/atlas/robots.png`, `assets/atlas/robots.js` (+`.json`), `tools/draw-robots.py`, `docs/ROBOTS.md` |
| SB server | `worker/**`, `js/api.js`, `tests/server-*.mjs` |
| SC desk | `index.html`, `css/desk.css`, `js/desk.js`, `js/main.js`, `tests/C-*.html` |
| SD outpost | `js/atlas.js`, `js/outpost.js`, `data/outpost.js` (+`.json`), `tests/D-*.html` |

Script order in `index.html`: `assets/atlas/world.js, assets/atlas/robots.js, data/outpost.js, js/api.js, js/atlas.js, js/outpost.js, js/desk.js, js/main.js`.

## 2. Atlas manifests (SA, SR)
Each `*.js` sets a global (`window.STUDY_ATLAS_WORLD`, `window.STUDY_ATLAS_ROBOTS`) equal to its `.json`:
```json
{ "image": "world.png", "tile": 16,
  "sprites": {
    "zombie_small_walk_down": { "x":0,"y":0,"w":16,"h":16,"frames":6,"frameMs":120,"ax":8,"ay":15 },
    "...": "..." } }
```
- Frames are laid out horizontally starting at x. `ax, ay` = anchor pixel (feet) placed on the entity's map position.
- **Naming:** `<thing>_<action>_<dir>`; dirs `down|up|left|right` (if a pack has only one side, provide `left` and
  `right`; the renderer may flip). Actions: `idle, walk, attack, shoot, death`.
- **Enemies** (SA): `zombie_small_*`, `zombie_big_*`, `zombie_axe_*` (Post-Apocalypse), optionally `zombie_cp1_*`..`zombie_cp4_*` (CraftPix).
- **Robots** (SR): `robot_scuttler_*`, `robot_walker_*`, `robot_brute_*` — original copper/brass clockwork robots
  matching the Post-Apocalypse 16 px scale and outline weight, with walk (4 dirs), attack, death (sparks/collapse).
- **Bots/crew** (SA): `bot_gunner_*`, `bot_mechanic_*`, `bot_scout_*` with `idle, shoot, walk` (+ `sit` for the
  campfire if derivable). Source: Post-Apocalypse main character (+ guns) and/or CraftPix survivors, rescaled by a
  whole-number factor only, documented in ASSETS.md.
- **Effects** (SA): `bullet`, `muzzle`, `hit_spark`, `crate`, `campfire` (animated), `scrap`.
- **Tiles/props** (SA): ground tiles, wooden/reinforced wall pieces (`wall_h`, `wall_v`, corners, `gate_h`...),
  trees, bushes, barrels, rocks, ruined building pieces — whatever SD needs for one cosy overgrown outpost map.
  Publish a **stub** world.js within your first minutes with all ids above (placeholder rects) so others can start.

## 3. Server API (SB) — Cloudflare Worker + Durable Object `World` (single instance "main")
Local dev: `cd worker && npx wrangler dev --port 8787`. Deployed as Worker `outpost-study` (workers.dev, no routes).
All times are epoch ms. **Public-hosting rules (§3a below).**
```
GET  /api/state            -> State
POST /api/session/start    {focusMin, breakMin}      -> State   (409 if a session is active)
POST /api/session/abandon                             -> State
POST /api/session/skip-break                          -> State
POST /api/tasks            {title}                    -> State
PATCH /api/tasks/:id       {title?, done?}            -> State   (first done:true only => +5 scrap, tasksDone+1, crate event)
GET  /api/debug/raw                                   -> {now, world, alarm}  dev only (DEV_TIME_SCALE set): stored world, no reconcile
DELETE /api/tasks/:id                                 -> State
State = {
  now,
  session: { id, phase: 'idle'|'focus'|'break', focusMin, breakMin, startedAt, phaseStartedAt, phaseEndsAt,
             seed, longBreak: bool } ,
  tasks: [{ id, title, done, createdAt, doneAt, awarded }],   // awarded: the +5 scrap/crate was paid (once per task)
  totals: { focusMin, sessions, abandoned, tasksDone, cleared, scrap },
  today:  { date: 'YYYY-MM-DD' (Asia/Singapore), focusMin, sessions, abandoned, tasksDone, cleared, scrap },
  crew: [{ id:'gunner'|'mechanic'|'scout', name, cls, portrait, minutes, level }],
  events: [{ t, type: 'focus_start'|'focus_end'|'abandon'|'break_end'|'task_done'|'crate', data }]  // last 50
}
```
- Phases advance via **DO alarms** (focus end -> break; break end -> idle) and are also reconciled on every request
  (catch-up from timestamps), so state is right even if an alarm was late.
- **Cleared enemies** are computed, not simulated: `cleared += floor(focusedMs / 20000)` for each focus span (one
  enemy per 20 s). Scrap: +1 per completed focus minute, +5 per task done. Crew minutes: every bot gets the focused
  minutes. Long break: every 4th completed focus session gets `breakMin = 15`.
- `js/api.js` (SB) exposes `Study.api = { base, mode: 'server'|'local', getState(), startSession(focusMin, breakMin),
  abandon(), skipBreak(), addTask(title), updateTask(id, patch), deleteTask(id), subscribe(fn) }`. `subscribe` polls
  `/api/state` every 5 s (and on focus/visibility). If the server is unreachable (or page is `file://`), it switches
  to **local mode**: the same state machine and rules run in the browser with localStorage, so the front end always
  works. Server base URL: `localStorage['study.api']` or `http://127.0.0.1:8787`.

### 3a. Auth, CORS, rate limit (city/public pass)
- Reads are public: `GET /api/state` (the State also carries `auth: 'required' | 'open' | 'off'`, not stored).
- Every mutating route needs `Authorization: Bearer <password>`, compared in constant time (SHA-256 digests) with the
  Worker secret `OUTPOST_PASSWORD`. Missing/wrong → **401** (`WWW-Authenticate: Bearer`). `POST /api/unlock` only checks
  the password and answers `{ok: true}` or `{ok: false, error}` (200, so the unlock form logs no failed request).
- No secret: **503** for changes in production (`auth: 'off'`); allowed under `wrangler dev` (`DEV_TIME_SCALE` set or
  host localhost/127.0.0.1: `auth: 'open'`).
- Failed auth: 10 per minute per `CF-Connecting-IP` (fixed window in DO storage key `authFails`), then **429** +
  `Retry-After` (even for the right password) until the window ends. A success clears the IP's count.
- CORS: `Access-Control-Allow-Origin` echoes only `https://zeppyclown.github.io`, `http://127.0.0.1:*`,
  `http://localhost:*`; allowed headers `Content-Type, Authorization`. `/api/debug/raw` only with `DEV_TIME_SCALE`.
- Client: `Study.api.access` = `local | open | unlocked | watching`; `Study.api.unlock(pw)` (stores
  `localStorage['study.key']`), `Study.api.lock()`. Base URL: on `https://zeppyclown.github.io` →
  `https://outpost-study.zeppyclown.workers.dev`, else `localStorage['study.api']` or `http://127.0.0.1:8787`.
  A 401 on a change forgets the stored password (back to watching). Auth errors never switch to local mode.

## 4. Outpost (SD)
`Study.outpost = { mount(canvas, getState), setState(state), resize() }`.
- **City pass:** the map is now a city block (46×28 tiles), generated by `tools/build-outpost.mjs`; format in that
  file's header (`ground`, `props` with `sort`/`g` groups baked per building, `walls`, `posts` with `dir`, `seats`,
  `patrol`, `crates`, `spawns` (6 street paths), `solids`, `ring`, `view {focus, core}`, `fill`). Camera: the largest
  whole-number zoom showing `view.focus`; under 2 CSS px per pixel, the zoom fitting `view.core`; centred on the
  palisade and cropped to the map (no letterbox). `Study.outpost.stats` adds `scale`, `view`, `visible`.
- (v0.1 original:) Map in `data/outpost.json` (+ `.js` → `window.STUDY_OUTPOST`): ~32×20 tiles of 16 px; barricade ring with a gate,
  campfire in the centre, 3 bot posts on the walls, 4 spawn points at edges with waypoint paths to the walls,
  decoration (trees, bushes, barrels, ruins). Uses only sprite ids from §2.
- **Deterministic visuals:** during focus, enemy *k* spawns at `phaseStartedAt + k*20000` with type and spawn point
  from `seed` + k (seeded PRNG); it walks its path, gets shot by the nearest bot, plays death and disappears. So the
  picture is consistent across reloads and devices and matches the server's `cleared` count.
- Break: no enemies; bots walk to the campfire and sit/idle. Idle: bots patrol slowly along the walls.
  `crate` events (task done) drop a crate near the fire.
- Render at the largest whole-number zoom that fits the window; letterbox the rest. rAF loop, but only redraw when
  something moves; ≤ 30 fps is fine; reduced motion = redraw every 3 s.
- `js/atlas.js`: `Study.atlas = { load() -> Promise, draw(ctx, id, x, y, frame, flip) , frameAt(id, tMs), has(id) }`
  merging all `window.STUDY_ATLAS_*` manifests; unknown id draws a small magenta box once-logged.

## 5. Desk (SC)
`index.html` + `css/desk.css` + `js/desk.js` + `js/main.js`. Uses `Study.api` and `Study.outpost` exactly as above.
Cozy Desk UI pieces from `assets/ui/` (SA publishes them; until then use plain CSS placeholders with the same layout).
Layout ≥1024 px: window (outpost) large on the left/top, planner corkboard right, timer card, shift report card,
crew strip along the bottom. <1024 px: stacked. Accessible: real buttons, labels, focus rings, keyboard usable,
timer text readable (`aria-live` polite on phase changes only).

## 6. Integration notes (SG)
- Time: the desk and the outpost both render at `Date.now() + (state.now - Date.now() at receipt)`.
- Award once: un-ticking and re-ticking a task never pays again (`awarded` flag), in the Worker and local mode alike.
- `Study.api` over http(s): the first request is the probe; if it fails the page goes local and retries the server
  quietly (one `GET /api/state`) at most every 60 s. It switches back only while the local world is idle; if the
  server world is fresh (no tasks, no sessions) the open local task titles are copied over, otherwise the server wins.
  `file://` is always local and makes no network requests.
- `Study.atlas.sprite(id)` returns a sprite's manifest entry (used for muzzle offsets and play-once death strips).
- `Study.outpost.plan(seed, k)`, `.offset`, `.stats` are read-only hooks for tests.
