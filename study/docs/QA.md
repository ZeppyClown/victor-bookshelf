# QA — Clinkerwick desk and defence preview (v0.2)

- **55/55 browser checks passed** in local file mode and against a local Worker. Coverage included desktop and touch-phone view changes, keyboard notes, the focus and break timer, server unlock and lock, pixel scaling, camera drift, reduced motion, and clean console and network logs.
- **9/9 local rules groups passed**, including task rewards, Singapore midnight rollover, reconnect, and desk access.
- **Art review:** reviewed the town in desktop and phone framing, and inspected the walls, gates, five tower families, zombies, and robots at enlarged pixel scale. Lengthened the lower-tier Gatling barrels. Repacked the horde's 504×4530 texture into 1024×1167 while keeping frame strips and death aliases intact.
- **Final atlas checks:** the 52 siege IDs and 96 horde IDs match their browser manifests. All frame rectangles are in bounds and nonempty. A separate Chromium check drew all six unit types from the rebuilt atlas without console errors.
- The defence view uses demonstration health values. The deterministic battle, damage, and repair simulation belongs to the next increment.

# QA — city block, close camera, public-hosting lock (2026-12-06)

Chromium via Playwright 1.64. Server mode on spare ports: `tests/qa-city.cjs` starts `wrangler dev` on **:8797**
(`DEV_TIME_SCALE` = a minute per second, `OUTPOST_PASSWORD` set, state in `/tmp/st-city-qa`) and uses the page server
on **:8098**. Nothing on :8787 / :8090 was touched. Screenshots: `/tmp/st-CITY-*.png` (looked at, see below).

## Unit, API and map tests
| Test | Result |
|---|---|
| `node tests/server-local.mjs` (9 groups): the 5 earlier groups + base URL (GitHub Pages → workers.dev, local default, override) + password lock (watching, wrong password stores nothing, Bearer only on changes, 401 re-locks, Lock) + dev `open` / production `off` + Worker helpers (timing-safe compare, CORS allow-list incl. look-alike origins, dev detection) | PASS |
| `node tests/server-api.mjs` (wrangler dev on :8797): alarms, validation, award once, long break, restart persistence, debug route 404 without dev scale | PASS |
| … password set: `GET /api/state` public (`auth: required`); every mutating route 401 without / with a wrong password / without the `Bearer` scheme, 200 with it; nothing changes on 401; `/api/unlock` → `{ok:true}` / `{ok:false}` | PASS |
| … CORS: preflight from `https://zeppyclown.github.io` and `http://localhost:5173` echo the origin and allow `Authorization`; `https://evil.example` and `https://zeppyclown.github.io.evil.example` get no ACAO | PASS |
| … rate limit: 10 failed attempts, the 11th → 429 with `Retry-After`; the right password is also 429 for the rest of the minute; reads still 200 | PASS |
| … production host (`--local-upstream outpost-study.zeppyclown.workers.dev`) with no secret: changes 503, `auth: off`, debug route 404 | PASS |
| `node tests/map.mjs`: 129 sprite ids all in the atlas; 6 enemy paths never enter a building or the palisade, stop 4–12 px outside it, start off-screen; crew/seats/crates/fire/patrols inside; camera rects nested | PASS |

## Browser QA — `node tests/qa-city.cjs` (24/24 PASS)
| Check | Result | Numbers |
|---|---|---|
| 1440×900: first visit is server mode, **watching** (Unlock desk shown) | PASS | |
| Watching: Start focus, task input, Pin it disabled; note "Watching the outpost. Unlock the desk…" | PASS | |
| Close camera | PASS | canvas 1036×600 (watching) / 1036×642, **3×**, view 345×200–214 world px; palisade + fire in view |
| Wrong password → still watching, "That password didn't work" (no failed request logged) | PASS | |
| Right password → unlocked, stored once, Lock shown | PASS | |
| Add 2 tasks, start a 60-min focus (60 s) | PASS | |
| An enemy walks into view on the streets (twice) | PASS | visible 1 |
| Tick a task → crate drops, +5 scrap | PASS | scrap 5, tasksDone 1 |
| 15-min focus → break: no enemies, crew on the log seats | PASS | enemies 0 |
| Lock → watching again, password gone, ticks/skip disabled | PASS | |
| Console errors / warnings; requests only to :8098 (page) and :8797 (API) | PASS | 0 / 0, 0 external |
| 390×844 @3 (phone): watching on a new device; palisade fully in view | PASS | canvas 1050×770, **5** device px = 1.67 CSS px per pixel, view 210×154 |
| 390×844: unlock, enemy in view during focus, console clean, page + API requests only | PASS | |
| 1440×900 @2 | PASS | 2072×1200, scale 6 (3 CSS px) |
| 1180×760 @1 (mid-size window) | PASS | 776×460, scale 2, view 388×230 |

`node tests/qa-local.cjs` (file://, local mode) still passes all 19 checks with the city map (enemies on screen in 89/90 samples).

## Visual review (screenshots looked at)
- `st-CITY-watching-1440.png`: the whole desk while locked: the note sits in the header row, Unlock desk next to the
  chip, greyed Start focus and planner input; portraits are the bots' own heads on jacket-colour cards.
- `st-CITY-crate-1440.png`: a copper brute crosses the north zebra crossing; the crate falls inside the palisade with
  its scrap pop. Mint apartment houses (roof, windows, fire ladder) flank the courtyard; both streets show their lanes.
- `st-CITY-shoot-gate.png` (from `tests/D-outpost.html`, seed 123, enemy 3): a CraftPix zombie at the gate takes the
  mechanic's shot (hit spark); the palisade hides nothing it shouldn't (enemies north of a wall stand behind it, south
  in front of it).
- `st-CITY-break-1440.png`: three bots on log seats around the fire; the three name tags no longer overlap.
- `st-CITY-focus-390.png`: the phone crops to the palisade with a strip of each street; a robot walks the south curb.
- Pixels stay crisp: whole-number zoom only; buildings are baked per house at 1× and drawn scaled by an integer.

## Known limits (not failures)
- At 3× the far side of each street is just out of view; paths use the lanes nearest the block so walkers are seen
  for the last ~10 s of their walk (the crossings are in view).
- A *wrong* password on a change route (not the unlock form) logs one browser "401" line; the desk never sends
  changes while locked, so this only happens if the password is changed on the server while a tab is unlocked.
- A real Worker deployment was not tested (no deploy from here). Production alarm timing and `CF-Connecting-IP`
  rate-limit keys are only exercised under wrangler dev.

---

# QA — integration pass (agent SG, 2026-12-06, v0.1 meadow map)

Chromium via Playwright 1.64. Desktop 1440×900 and phone 390×844, DPR 1.
- **Local mode:** `file:///…/study/index.html`. The page clock is faked (`page.clock`) so a 15-minute session runs in seconds.
- **Server mode:** `cd worker && npx wrangler dev --port 8787 --var DEV_TIME_SCALE:0.016666666666666666` (a minute
  lasts a second), with the page served from `python3 -m http.server 8090 --bind 127.0.0.1`. Both were stopped afterwards.

Scripts: `tests/qa-local.cjs`, `tests/qa-server.cjs`, `tests/qa-reconnect.cjs`. Screenshots: `/tmp/st-SG-*.png`.

## Unit and API tests
| Test | Result |
|---|---|
| `node tests/server-local.mjs`: timer, scrap, abandon | PASS |
| … task scrap awarded once (3× un-tick/re-tick: scrap stays 5, 1 crate; legacy done task not paid again) | PASS |
| … Asia/Singapore midnight rollover (23:58 SGT; a focus ending 00:03 lands on the new day; 16:00:00 UTC rolls) | PASS |
| … `file://` makes 0 network requests | PASS |
| … http with the server down: 1 probe, 0 retries in 55 s, 1 retry at 60 s, no switch mid-session, switch when idle, open task copied | PASS |
| `node tests/server-api.mjs`: **DO alarm alone** focus → break → idle (see note) | PASS (focus 1000 ms) |
| … validation 400, 409, award once (scrap 6 → 6 → 6, 1 crate), abandon, 4th session long break 15, restart persistence (scrap 10) | PASS |
| … `/api/debug/raw` is 404 without `DEV_TIME_SCALE` | PASS |

**What the alarm test proves.** After `POST /session/start` the only requests are `GET /api/debug/raw`. That route
reads storage and returns it without reconciling or writing (and only exists when `DEV_TIME_SCALE` is set). The stored
world went to `break` with `phaseStartedAt == focusEnd`, then to `idle` with a `break_end` event at the exact scheduled
time, and the alarm was cleared. So `alarm()` made and persisted both transitions. This runs under wrangler dev
(miniflare). It says nothing about alarm latency in production.

## Browser QA — local mode (`file://`)
| Check | Result | Numbers |
|---|---|---|
| Loads idle, chip "Local mode" | PASS | countdown 15:00 |
| Add 3 tasks | PASS | 3 cards |
| Start 15-min focus | PASS | 15:00 |
| Enemies during focus (3 min sampled every 2 s) | PASS | on screen in 69/90 samples, max 1 at once (lifetime ≤ 17 s < 20 s spawn gap: no pile-up) |
| Tick a task mid-focus: crate drops in the window | PASS | scrap 5, tasksDone 1 |
| Un-tick + re-tick the same task | PASS | scrap stays 5, tasksDone 1 |
| Reload mid-focus: same session, same remaining time | PASS | 332 s before, 329 s after (3 s of the reload) |
| Focus → break at 15:00 | PASS | sessions 1, focus 15 min, cleared 45, scrap 20 |
| No enemies in the break; bots walk to the fire and sit on logs | PASS | 0 enemies |
| Break is 5 min, then idle | PASS | 4:47 left 12 s into the break |
| Abandon mid-focus (7:05 in) | PASS | abandoned 1, focus 15 + 7 = 22 min |
| 4th completed session → long break | PASS | breakMin 15, countdown 15:00 |
| Clock skew +90 s (`tests/C-desk.html?skew=90000`) | PASS | offset 89 999 ms, enemy on screen |
| Console errors / warnings | PASS | 0 / 0 |
| Network requests | PASS | 0 non-`file://` |
| Reduced motion | PASS | 0 console issues, still frames every 3 s |
| 390×844 | PASS | no horizontal overflow; 0 console issues |

## Browser QA — server mode (wrangler dev, minute = second)
| Check | Result | Numbers |
|---|---|---|
| Loads in server mode, chip "Synced to server" | PASS | |
| Add 3 tasks | PASS | 3 |
| Start 15-min focus | PASS | 15 s at dev scale |
| Reload mid-focus | PASS | 10.40 s left before, 9.17 s after a 1.2 s reload |
| Enemy on screen in focus | PASS | 1 |
| Tick task → +5 scrap, crate | PASS | scrap 5 |
| Un-tick + re-tick | PASS | scrap stays 5 |
| Focus → break → idle with the tab open | PASS | sessions 1, focus 15, cleared 45, scrap 20 |
| No enemies in break | PASS | 0 |
| Abandon mid-focus | PASS | abandoned 1, focus 21 min |
| 4th session long break | PASS | breakMin 15 |
| Console errors / warnings | PASS | 0 / 0 |
| Requests only to 127.0.0.1 (page + API) | PASS | 0 external |
| Reduced motion, 390×844 | PASS | clean |
| **Server down** (http page, API dead) | PASS, as designed | 1 probe → local, **1** console error (`ERR_CONNECTION_REFUSED` is logged by the browser and page code can't suppress it), 0 more requests in the next 30 s |
| Server comes up later | PASS | switched back to server within the 60 s retry window (33 s after start here); the offline task was copied to the fresh server |

## Visual review (screenshots looked at)
- `st-SG-focus-shot.png`: Scout fires at a copper walker at the palisade. The muzzle flash sits on the rifle tip, from the manifest `muzzle` offset.
- `st-SG-robots-sheet.png`, `st-SG-robots-zoom.png`: scuttler, walker and brute. Walk directions follow the path,
  they attack at the palisade (they stop outside it and never cross a wall), take 3 shots with hit sparks, play
  their death once and hold the scrap heap for 2.6 s. Scale: the walker matches the small zombie and the brute
  stands about a head taller than a bot.
- `st-SG-local-break.png`, `st-SG-phases-sheet.png`: bots sit on `log_seat`s around the fire pit, and the three name tags stay readable.
- `st-SG-local-crate.png` / `st-SG-server-focus-crate.png`: the crate falls into the corner by the fire, with a small scrap cog that fades out.
- `st-SG-local-390.png`, `st-SG-server-390-full.png`: on a phone the map is cropped at 1×. The fire, all bots and the tags stay in view.
- No dark band: grass fills the whole window (the letterbox is drawn as grass too).

## Known limits (not failures)
- At dev time scale a "15-min" focus lasts 15 s of real time, so only enemy #0 appears. Visual timing stays at 20 s per enemy on purpose.
- While local, a dead server costs one console error per retry, at most once a minute.
- Shift report "Cleared" updates when a focus ends (the server computes it then), not live.
- Enemies vanish at once on Abandon (the idle state keeps no seed). At a natural focus end they fall instead.
