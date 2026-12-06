# Outpost v0.2 — Mayor of the steampunk town (draft for approval)

Supersedes the v0.1 city-block outpost view. Keeps the desk (timer, planner, report, crew), the server
(Worker + Durable Object, public read / password write) and the deterministic-sim approach.

## 1. The idea
You are the **mayor** of a steampunk town under a slow, growing zombie and copper-robot siege.
- **Between sessions — Mayor view:** your desk (Cozy Desk UI). On it lies a **paper map of the town**, top-down,
  drawn in the desk's hand-inked style with pins and stickers. You see districts, walls, gates and towers with
  health bars, the threat forecast, and you spend scrap on building, upgrading and repairing.
- **During a Pomodoro — Defence view:** the window shows the **same town in isometric steampunk art** (Mekai kit,
  the engine from `portfolio/`). The horde comes down the streets; your towers and crew fight on their own; walls
  and gates take damage. You study; you glance.
- **Breaks:** back to the mayor's desk to repair and upgrade before the next session.

## 2. One town, two views
- One town layout file drives both views: districts, streets (enemy lanes), wall segments, gates, tower slots,
  landmark buildings. Built from the portfolio town's kit pieces but laid out for defence (not the film layout).
- Mayor map = a schematic render of that layout (paper, ink lines, coloured pins), not pixel art.
- Defence view = the isometric renderer drawing the same layout with kit sprites + new art.

## 3. Defences
| Type | Role | Notes |
|---|---|---|
| Gunner post | crew members shooting from a raised platform (reuses the v0.1 bots) | cheap, early |
| Gatling turret | fast, short range, good vs swarms (scuttlers, small zombies) | |
| Steam cannon | slow, splash damage, good vs groups and brutes | puffs steam |
| Tesla coil | chains between nearby enemies, strong vs copper robots | blue arcs |
| Searchlight | no damage; reveals and slows enemies in its beam, boosts nearby towers at night | needed once night waves arrive |
| Walls and gates | block lanes; have HP; gates can be reinforced | health bars on every wall segment and gate |
Each tower has levels 1–3 (visible upgrade on the sprite) and HP. Health bars show on walls, gates and towers in
both views (Hollow Creek bar art in the defence view; ink bars on the paper map).

## 4. The horde grows over days
- **Threat level** rises with **days you study** (not calendar days), so skipping days never makes it worse.
- Threat raises the number of enemies per session and the mix: day 1 small zombies; then big/axe zombies,
  scuttlers, walkers; later brutes and occasional night waves. Spawn rate is capped so it never feels frantic.
- Your defence strength comes from upgrades bought with focus scrap, so studying is what keeps you ahead.

## 5. No punishment, but stakes you can see
- Enemies that reach a wall or gate damage it (health bar drops). A wall at 0 HP **breaches**: that district shows
  as overrun on the map and in the town (smoke, enemies loitering) until you repair it. Nothing is ever deleted,
  no game over, no lost progress.
- Repairs cost scrap and happen on breaks or between sessions. Abandoning a session = the defence just stops;
  minutes done still count.

## 6. Economy
- +1 scrap per focused minute, +5 per task done (once per task), small bonus for a session with no breach.
- Spend on: build tower in an empty slot, upgrade tower (L2, L3), repair walls/gates, reinforce a gate.
- Mayor view shows costs, a threat forecast for the next session, and last session's report (enemies by type,
  damage taken, repairs needed).

## 7. Server-authoritative simulation
- The battle is a deterministic simulation of (session seed, threat level, town layout, defences at session start).
  The server computes the outcome at session end (or on abandon, up to that moment): enemies cleared, damage to
  each wall/gate/tower, scrap earned. The client replays the same simulation visually, so the picture always
  matches the result and survives reloads.
- One rules/sim file shared by the Worker and the browser (as `StudyRules` is today), with tests for balance:
  a player who studies ~1 h/day with sensible upgrades should rarely breach; neglecting repairs should.

## 8. Art
- **Reuse:** Mekai kit town (portfolio atlas, iso engine), Newsboy, v0.1 crew as tower gunners, Hollow Creek bars,
  Cozy Desk UI for the desk and paper map.
- **Draw original (isometric, matching the Mekai kit):** zombies (small, big, axe) and copper robots (scuttler,
  walker, brute) re-drawn for the isometric view in 4 diagonal directions (walk, attack, death); the 4 steampunk
  towers with levels 1–3, idle/fire animations and projectiles (cannon shell + steam, tesla arc, gatling tracers,
  searchlight beam); wall and gate pieces with intact/damaged/breached states; overrun smoke.
- Codex reviews all original art before it ships.

## 9. Increments (each one usable)
1. **Town layout + mayor map:** shared layout file, paper map on the desk with districts, walls, gates, empty
   tower slots, health bars (static numbers). Defence view shows the iso town during focus (no enemies yet).
2. **Art pass:** iso zombies, iso copper robots, 5 defences with levels, wall/gate damage states. Codex review.
3. **Simulation:** deterministic battle shared by server and client, damage and health bars, breaches, repair.
4. **Economy + upgrades:** build/upgrade/repair from the mayor's desk, costs, session report, threat forecast.
5. **Growth over days:** threat levels, new enemy types unlocking, night waves with searchlights, balance tests.

## 10. Open
- Town name and district names.
- Whether the portfolio town (film buildings) and this defended town stay separate places (proposed: separate).
