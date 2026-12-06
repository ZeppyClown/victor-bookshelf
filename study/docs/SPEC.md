# Outpost — study companion prototype (spec v0.1)

**One line:** a study desk where your focus time powers a small outpost. While you work, your bots defend it
against zombies and copper robots on their own. You don't play it; you glance at it. Calm, never escalating.

This is a **local prototype** in `study/` of the `victor-bookshelf` repo. Nothing is deployed or pushed.
It is not part of the portfolio yet. No D&D project content.

## 1. Screen
- **The desk** (Cozy Desk UI art: paper, cardboard, cork, tape, stamps) fills the browser window.
  - **Planner:** a corkboard of task cards (add, edit, tick done with a stamp, delete).
  - **Timer:** presets **15, 30, 45, 60 min + custom** (1–180). Break after focus: 5 min after 15/30, 10 min after
    45/60, custom picks its own (default 5). Optional long break (15 min) after every 4th completed focus session.
    Buttons: Start focus, Abandon, Skip break. Shows phase (Focus / Break / Idle) and time left.
  - **Shift report:** today's focused minutes, sessions done/abandoned, tasks done, enemies cleared, scrap earned.
  - **Crew strip:** each bot's portrait, name, class and today's work.
- **The window:** a Cozy Desk frame on the desk with a transparent window; behind it a pixel-art canvas showing the
  outpost (top-down, Post-Apocalypse art, 16 px tiles drawn at a whole-number zoom, never blurred).

## 2. Behaviour
- **Focus:** a steady, calm trickle of enemies walks in from the map edges toward the barricade; bots shoot them;
  they fall. Fixed rate: **one enemy every 20 s**, never faster, never stronger. No losses, no damage to the player.
  Mix: ~70 % zombies (Post-Apocalypse small/big/axe, CraftPix zombies), ~30 % original copper robots.
- **Break:** enemies stop; bots gather at the campfire inside the barricade and idle; walls get "repaired".
- **Idle (no session):** bots patrol slowly; no enemies.
- **Task done:** a supply crate drops into the outpost (+5 scrap). Each completed focus minute = +1 scrap.
- **Leaving mid-session:** the session lives on the server. Closing the tab changes nothing; reopening shows the
  real remaining time and the outpost catching up. **Abandon** ends focus as "incomplete": minutes done still count,
  no penalty.
- **24/7:** the server (Cloudflare Worker + one Durable Object with alarms) owns time and state, so phases change
  on schedule even with no tab open.
- **Calm rules:** no fail states, no escalation, soft visuals, no sound in v0.1, `prefers-reduced-motion` = still
  frames updated every few seconds, nothing in the window is clickable during focus.

## 3. Progress (v0.1 is minimal)
- Totals: focused minutes, sessions, tasks done, enemies cleared, scrap.
- Crew: 3 bots to start (gunner, mechanic, scout), each with a portrait and a level = floor(sqrt(minutes on duty/30)).
- Spending scrap on walls/bots is **v0.2**, not this prototype (show the scrap counter only).

## 3b. City pass (2026-12-06)
- The outpost is a **city block** (CraftPix city tileset): the crew's palisade closes the courtyard between two mint
  apartment houses; streets with zebra crossings run along both sides; enemies walk the streets and stop at the
  palisade. The window shows it **close up** (3× on a 1440×900 desktop; phones fit the palisade).
- **Public hosting:** anyone can watch (read-only); changing anything needs the desk password (Unlock desk, kept in
  the browser until Lock). Server details: `docs/CONTRACTS.md` §3a. Crew portraits are made from the bots' own sprites.

## 4. Out of scope for v0.1
User accounts (one world, one shared desk password since the city pass), sound, building with scrap, multiple areas, portfolio
integration, mobile polish beyond "usable".
