# Outpost — study companion

A study desk where your focus time powers a small outpost: a barricaded courtyard in a city block. While you work,
three bots hold the barricade against zombies and copper robots that come down the streets and across the zebra
crossings. You don't play it; you glance at it. Spec: `docs/SPEC.md`. Not part of the portfolio.

## Run it locally
**Local mode (no server):** open `index.html` in a browser (`file://`). The state machine runs in the page and is
saved in `localStorage` (`study.world`). No network requests.

**Server mode (Cloudflare Worker + Durable Object, local):**
```sh
cd worker && npx wrangler dev --port 8787                 # real time
cd worker && npx wrangler dev --port 8787 --var DEV_TIME_SCALE:0.016666666666666666   # a minute lasts a second
cd worker && npx wrangler dev --port 8787 --var OUTPOST_PASSWORD:something            # try the lock locally
python3 -m http.server 8090 --bind 127.0.0.1              # from study/, in another terminal
open http://127.0.0.1:8090/index.html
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

## Tests
```sh
node tests/server-local.mjs        # rules + browser client (fake clock, award once, SGT midnight, reconnect,
                                   #   password lock, base URL) + Worker helpers (timing-safe compare, CORS list)
node tests/server-api.mjs          # starts wrangler dev on :8797 itself: alarms, API, persistence, auth (401),
                                   #   CORS headers, rate limit (429), production without a secret (503)
node tests/map.mjs                 # the city map: sprite ids exist, paths avoid buildings, crew inside the palisade
node tests/qa-city.cjs             # Playwright, server mode on :8797 (own wrangler) + page on :8098; locked vs
                                   #   unlocked, enemies on the streets, crate, break, 1440x900 and 390x844 (/tmp/st-CITY-*.png)
node tests/qa-local.cjs            # Playwright, file:// (screenshots to /tmp/st-SG-*.png)
node tests/qa-server.cjs           # Playwright; needs wrangler dev (scaled, no password) on :8787 and the page on :8090
node tests/qa-reconnect.cjs        # Playwright; needs the page on :8090 and nothing on :8787
```
The test pages `tests/A-*.html`, `C-desk.html` (fake server with `?skew=`), and `D-outpost.html` open from `file://`. Results: `docs/QA.md`.

## Folders
| Path | What |
|---|---|
| `index.html`, `css/`, `js/desk.js`, `js/main.js` | The desk: timer, planner, shift report, crew, unlock/lock (Cozy Desk UI art) |
| `js/outpost.js`, `js/atlas.js` | The outpost window renderer (canvas, whole-number zoom, close camera on the block) and the sprite atlas loader |
| `js/api.js` | `StudyRules` (the one state machine, shared with the Worker) and the `Study.api` client (password, access state) |
| `worker/` | Cloudflare Worker `outpost-study` + Durable Object `World` (alarms advance phases with no tab open) |
| `data/` | The city-block map (`outpost.json` + `outpost.js` global), generated by `tools/build-outpost.mjs` |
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
