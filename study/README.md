# Clinkerwick — Mayor's desk (study companion)

You are the mayor of Clinkerwick, a walled steampunk town under a slow zombie and copper-robot siege. Between
sessions and on breaks the desk window shows **the mayor's map** (a hand-inked paper map of districts, walls, gates
and tower slots); during a Pomodoro it shows **the defence view**, the same town in isometric pixel art, with the
camera slowly touring the gates. You don't play it; you glance at it. Spec: `docs/SPEC-v0.2.md` (v0.1:
`docs/SPEC.md`), contracts `docs/CONTRACTS-v0.2.md`. Not part of the portfolio, but it borrows the portfolio's
Mekai kit atlas (`../portfolio/assets/atlas/`) for the buildings, streets and props.

## Siege and workshop

- Start a focus session to spawn waves of zombies and copper robots. Waves follow the town lanes and can damage a gate and a nearby wall. Health is saved in the same world as the timer.
- Drag the defence view with a mouse or touch, or focus it and use the arrow keys. **Find attackers** jumps to the active gate. **Resume tour** returns to the automatic camera.
- From the defence view, select **Mayor’s office** to enter through the clock tower and open the paper survey. Keyboard activation and reduced-motion settings open the office immediately.
- Choose a damaged wall or gate in **Workshop** to restore it for 5 scrap. Crew members can be upgraded five times, starting at 10 scrap. Upgrades increase crew level and reduce wave damage. Earn scrap by completing focus minutes or ticking off a task for the first time.

## Run it locally
**Local mode (no server):** open `index.html` in a browser (`file://`). The state machine runs in the page and is
saved in `localStorage` (`study.world`). No network requests.

**Server mode (Cloudflare Worker + Durable Object, local):**
```sh
cd worker && npx wrangler dev --port 8787                 # real time
cd worker && npx wrangler dev --port 8787 --var DEV_TIME_SCALE:0.016666666666666666   # a minute lasts a second
cd worker && npx wrangler dev --port 8787 --var OUTPOST_PASSWORD:something            # try the lock locally
python3 -m http.server 8090 --bind 127.0.0.1              # from the REPO ROOT (the page loads ../portfolio/)
open http://127.0.0.1:8090/study/index.html
```
The page talks to `http://127.0.0.1:8787` (override: `localStorage['study.api']`). If the server is down the page
goes local after one probe and retries quietly every 60 s. It switches back only while nothing is running locally,
and copies your open tasks over if the server world is fresh (and you may write to it).
Without `OUTPOST_PASSWORD`, `wrangler dev` on localhost is open (no lock), so local development needs no password.

## Hosted
- Page: `https://zeppyclown.github.io/victor-bookshelf/study/` (all asset and script URLs are relative, so it
  works under that sub-path). Served from GitHub Pages, the page uses the Worker at
  `https://outpost-study.zeppyclown.workers.dev`; anywhere else it uses the local default or the override above.
- **Watching vs unlocked.** Anyone can watch the outpost (`GET /api/state` is public). Every change (timer, tasks)
  needs the desk password: the header shows **Unlock desk**; the password is asked once, checked by the server and
  kept in this browser's `localStorage` (`study.key`) until **Lock**. While locked the controls are disabled with a
  gentle note ("Watching the outpost…").
- **Server rules** (`worker/src/index.js`): mutating routes need `Authorization: Bearer <password>`, compared in
  constant time with the Worker secret `OUTPOST_PASSWORD`. If the secret is missing, changes get **503** in
  production (read-only for everyone) but are allowed under `wrangler dev` (localhost, or `DEV_TIME_SCALE` set).
  Failed passwords are rate-limited per IP: 10 a minute, then 429 for the rest of that minute. CORS allows only
  `https://zeppyclown.github.io`, `http://127.0.0.1:*` and `http://localhost:*`. `/api/debug/raw` exists only with
  `DEV_TIME_SCALE`.

### Deploy (the coordinator does this)
```sh
cd worker
npx wrangler secret put OUTPOST_PASSWORD     # type the desk password; it is never in the repo
npx wrangler deploy                          # Worker "outpost-study" on workers.dev, no routes; DO + SQLite migration v1
curl https://outpost-study.zeppyclown.workers.dev/api/state    # check: public read, "auth":"required"
```
Then publish `study/` with the GitHub Pages site. Never set `DEV_TIME_SCALE` in production.

## Defence view framing (`js/siege.js`, camera)
- **Never smoothed.** The pixel art is always drawn at a whole-number backing scale with nearest-neighbour blits
  (the old fit-the-whole-town zoom of 0.16–0.48× is gone). **1×** (one CSS px per art px; backing scale =
  `round(devicePixelRatio)`) everywhere, **2×** only when the window is at least **1100×760 CSS px**, i.e. the 2× view
  still shows ≥ 550×380 world px (a gate, its towers and a block of houses). Measured: 1280×800 → window 876×542 at
  1×; 1440×900 → 1036×642 at 1×; 1680×1050, 1920×1080, 2560×1440 → 1236×(792–1182) at 2×; 390×844 → 350×257 at 1×.
- **Part of the town, touring the gates.** The camera centres on one gate at a time, moved inward so the gate sits
  about a fifth of the view from the edge (2 tiles on a phone, ~6 at 1× desktop) and lifted 36 px for the walls'
  height. It holds **14 s**, then eases (smoothstep) to the next gate clockwise round the screen at about **8 CSS px/s**
  on average (peak ≤ 12), a loop of roughly 8 minutes. It starts at the weakest gate. Its centre is clamped to the
  walled town plus a 3-tile margin; past the board the lawn continues as a pattern and the enemy lanes run on 10
  tiles, so a crop never shows the board's edge. The tour clock only runs while the view is shown; positions are
  whole backing pixels, so a drift step is a 1 px move and only then is the frame redrawn.
- **Reduced motion:** no tour, no easing: the camera holds on the first gate (and idle animations stop).
- **Phones:** 1× crop round a gate (the window is 4:3 there).
- **Later increments:** `Study.siege.lookAt(id)` (a gate, district, slot or wall id) eases to it and holds;
  `Study.siege.tour()` resumes the tour. The simulation will call `lookAt(<district under attack>)`.
- **Health bars:** none at full health (walls, gates, towers; same on the map, where the legend says "only when
  damaged"). At 1× the compact 22×6 bar (`Study.hpbar.draw(…, {mini: true})`), at 2× the 30×10 Hollow Creek bar;
  both scale with the art. Bars sit 3 px above the art's opaque top (`Study.isoatlas.top(id)`, measured from the
  image over http(s); from `file://` the image can't be read, so `siege.js` uses a table measured from `siege.png`).
- **Walls:** 16 segments, one per run between gates/corners, split only where the district changes (was 24);
  `maxHp` = 50 per tile. Overrun smoke when breached: one column per segment (two on runs of 6+) and one per gate.

## Tests
```sh
node tests/battle.mjs              # waves, damage, repairs, scrap and crew upgrades
node tests/server-local.mjs        # rules + browser client (fake clock, award once, SGT midnight, reconnect,
                                   #   password lock, base URL) + Worker helpers (timing-safe compare, CORS list)
node tests/server-api.mjs          # starts wrangler dev on :8797 itself: alarms, API, persistence, auth (401),
                                   #   CORS headers, rate limit (429), production without a secret (503)
node tests/map.mjs                 # the city map: sprite ids exist, paths avoid buildings, crew inside the palisade
node tests/qa-city.cjs             # Playwright, server mode on :8797 (own wrangler) + page on :8098; locked vs
                                   #   unlocked, enemies on the streets, crate, break, 1440x900 and 390x844 (/tmp/st-CITY-*.png)
node tests/qa-v02.cjs [local|server|all]   # v0.2: map <-> defence view, camera tour, peek, reduced motion, 2x,
                                   #   branding, unlock/lock, clean console, expected requests only. Server part starts
                                   #   wrangler dev on :8797 and serves the repo root on :8098 (/tmp/s2-I-*.png)
node tests/qa-local.cjs            # v0.1 Playwright, file:// (screenshots to /tmp/st-SG-*.png)
node tests/qa-server.cjs           # Playwright; needs wrangler dev (scaled, no password) on :8787 and the page on :8090
node tests/qa-reconnect.cjs        # Playwright; needs the page on :8090 and nothing on :8787
```
The test pages `tests/A-*.html`, `C-desk.html` (fake server with `?skew=`), `D-outpost.html`, and the v0.2 pages
`V-siege.html` (`?siege&horde&real&hpbar`), `M-mayor.html`, `H-hpbar.html` open from `file://`. `qa-city.cjs`,
`qa-server.cjs`, `qa-reconnect.cjs` and `map.mjs` test the v0.1 outpost view, which the page no longer loads. Results: `docs/QA.md`.

## Folders
| Path | What |
|---|---|
| `index.html`, `css/desk.css`, `js/desk.js`, `js/main.js` | The mayor's desk: timer, planner, shift report, crew, unlock/lock (Cozy Desk UI art); `main.js` switches the window between map and defence view and owns the peek toggle |
| `js/mayor.js`, `css/mayor.css` | The mayor's paper map (SVG), hover/focus notes, forecast, legend |
| `js/siege.js`, `js/iso.js`, `js/isoatlas.js` | The isometric defence view (camera above), projection, and the merged kit + siege + horde atlas loader |
| `js/hpbar.js`, `assets/ui/hp/` | Health bars: pixel (canvas, `mini` variant) and ink (SVG, for the map) |
| `data/town.*`, `tools/build-town.mjs` | The town layout shared by both views (generated + validated; `docs/TOWN.md`); `data/names.*` the names |
| `assets/atlas/siege.*`, `horde.*` | Original towers/walls/gates/effects and zombies/robots (`docs/SIEGE.md`, `docs/HORDE.md`) |
| `js/outpost.js`, `js/atlas.js`, `data/outpost.*` | v0.1 outpost view, kept on disk, no longer loaded |
| `js/api.js` | `StudyRules` (the one state machine, shared with the Worker) and the `Study.api` client (password, access state) |
| `worker/` | Cloudflare Worker `outpost-study` + Durable Object `World` (alarms advance phases with no tab open) |
| `assets/atlas/` | Packed sprite atlases: `world` (cut from the packs, incl. the CraftPix city tiles) and `robots` (original, `tools/draw-robots.py`) |
| `assets/ui/`, `assets/portraits/` | Cozy Desk / Hollow Creek UI cut-outs; crew portraits made from the bots' own sprites |
| `tools/` | Pack and generation scripts (they read the raw packs from `/tmp/lv-assets`, which are never in the repo) |
| `docs/` | Spec, contracts, asset/robot notes, requests log, QA report |
| `tests/` | Unit/API/map tests, Playwright QA, visual test pages |

## Licences: read before publishing
- **Raw asset packs are never committed.** Only the packed atlases and the specific cut-outs the site uses live
  here. The ZIPs and extracted kits in the repo root must stay untracked.
- **Post-Apocalypse Asset Pack** (TheLazyStone): free for non-commercial use only. This is a **personal,
  non-commercial page** (no ads, no sales, no promotion), which those terms allow. **Commercial or promotional use
  needs the paid licence (at least $2).** It supplies the crew, zombies, palisade, props, and the crew portraits
  (the bots' own sprites enlarged ×4 by `tools/pack-portraits.py`).
- The old "scifi portrait pack" portraits (no licence terms) are **removed**; nothing from that pack ships.
- CraftPix (city tileset, extra zombies), Cozy Desk UI, Hollow Creek UI, Steampunk City Kit: usable, with no
  redistribution of the assets themselves. See `CREDITS.md` and `docs/ASSETS.md`.
- The copper robots are original art (`docs/ROBOTS.md`).
