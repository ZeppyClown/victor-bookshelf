# Siege art (agent T): towers, walls, gates, effects

Files: `assets/atlas/siege.png`, `siege.json`, `siege.js` (`window.STUDY_ATLAS_SIEGE`), made by
`tools/draw-siege.py`. Run it with `/tmp/lv-kit/venv/bin/python -I tools/draw-siege.py`. Optional flags:
`--stub` writes placeholder rectangles; `--out DIR` writes somewhere else, for previews. The script is
deterministic: it uses seeded randomness, so every run gives the same atlas.

## Original art
Every pixel of the walls, gates, towers, projectiles and effects is **original**. It is drawn
procedurally in `draw-siege.py` from simple shapes (iso boxes, cylinders, spheres, discs) with a palette
sampled from the Mekai kit's packed atlas (`portfolio/assets/atlas/town-1.png`). No kit pixels are copied.
The kit was only a style reference for the outline weight, the light direction, the palette and the
64×32 grid.

**Reused v0.1 sprites:** the gunner post's crew are the v0.1 bots, cut from `assets/atlas/world.png` at
draw time and scaled **×2 (nearest neighbour)**:
- `bot_gunner_idle_right` and `bot_gunner_shoot_right` on every level;
- `bot_scout_idle_right` and `bot_scout_shoot_right` as the second crew member on L3.

Those bots come from the Post-Apocalypse pack (licence and source in `docs/ASSETS.md` / `CREDITS.md`).
Nothing else is reused.

## Conventions (CONTRACTS-v0.2 §2/§4)
- Same manifest format as the portfolio: `x,y,w,h,ax,ay` (plus `anchorX/anchorY`), `frames`, `frameMs`,
  frames laid out left to right. `ax,ay` is the pixel that goes on the ground point (the centre of the
  footprint).
- Fixed cells:
  - **towers** 80×128, anchor 40,112 (the bottom of the 1×1 diamond is the bottom row of the cell);
  - **walls** 64×80, anchor 32,64;
  - **gates** 64×96, anchor 32,80.

  Surfaces are rasterised with the same "pixel centre inside the shape" rule that produces the kit's
  64×32 diamond, so bases line up exactly with `pave_*` tiles.
- **Muzzle:** every `tw_*` sprite has `"muzzle": [dx, dy]`, relative to the anchor. Spawn shells,
  tracers and arcs there, and put `fx_beam`'s apex there.
- **Facing:** guns and lamps point down-right on screen, along +grid x. Mirror a tower to face
  down-left. The art reads either way, apart from the bots' rifles.
- 1 px outline `#181121` (the kit's) around each part. Light comes from the top-left: tops are
  brightest, faces toward +y (screen lower-left) are mid, faces toward +x (screen lower-right) are dark.

## Ids

### Towers: `tw_<type>_l<1|2|3>_<idle|fire>`
| type | idle | fire | what changes per level |
|---|---|---|---|
| `gunner` | 6 × 170 ms (crew breathing; L2/L3 pennant waves) | 3 × 90 ms (crew shooting, flash at the rifle tip) | L1 timber stilts, X-braces, ladder. L2 stone footing, iron braces, brass-banded legs, brass rails, riveted kick plate, ammo crate, pennant. L3 brick storey with door and lit window, deck on a stone cornice, brass posts, slate pyramid roof, **2 crew** |
| `gatling` | 2 × 600 ms (status lamp blinks) | 4 × 60 ms (barrel cluster **rotates**, alternating big and small flash, casings fall) | L1 riveted iron drum, 4 barrels. L2 taller drum, 2 brass bands, 6 longer barrels, armoured hood with a brass sight. L3 brick bastion, copper drum, **twin** 6-barrel guns, exhaust stack with steam |
| `cannon` | 2 × 700 ms (stack wisp) | 6 × 90 ms: rest → blast + recoil → smoke + stack steam → return → steam drifts | L1 low stone pad, iron barrel on a wood carriage, copper boiler with a gauge and one stack. L2 higher pad, fatter barrel with more brass bands, bigger boiler, 2 stacks. L3 brick bastion, long brass-muzzled barrel, second boiler |
| `tesla` | 4 × 160 ms (globe glow pulses, halo) | 4 × 70 ms (arcs from the globe, an arc crawling down the coil, L3 rods arc to the globe) | L1 coil column, 3 glass insulators, globe. L2 taller, brick plinth, 4 insulators, brass toroid. L3 tallest, 5 insulators, bigger toroid, 4 corner lightning rods with glass tips |
| `searchlight` | 2 × 900 ms (lens dark, red marker lamp blinks) | 2 × 220 ms (**lens lit**, glare flickers) | L1 iron lattice mast with a brass lamp drum. L2 taller mast, bigger lamp, platform with brass rails. L3 brick base with a brass band, tallest mast, largest lamp with a side handle |

Footprint is 1×1. The tallest towers (tesla L3, searchlight L3, gunner L3) reach about 100 px above the
ground point.

### Walls and gates (1 tile each)
- `wl_x_intact|damaged|breached` and `wl_y_*`: a sandstone plinth with brass-banded timber planks, an
  iron coping strip, and a stone pier with a brass cap at the far end of each segment. Segments join up
  when laid end to end, and each pier caps the previous segment. Damaged: torn plank tops, a missing
  band, holes, soot, a chipped and cracked pier, a little rubble. Breached: the centre is smashed down
  to the plinth, there is heavy soot, and stone, brick and plank rubble lies spilled outward.
- `wl_corner`: a stone bastion (±6 of the tile) with a brick band, arrow slits and merlons. Use it at
  corners of the ring, and to cap the open end of a run.
- `gt_x_closed|damaged|breached` and `gt_y_*`: two stone piers, a voussoir arch with a keystone, a
  parapet with merlons, and a brass band with a cog emblem. The iron-banded oak double doors have ring
  handles. Damaged: holes, a torn band, soot, cracks, a broken merlon. Breached: one leaf is down in
  front of the gate, the other hangs askew, the passage is in shadow, there is rubble, and the merlons
  are knocked down.
- The `_y_` pieces are the `_x_` design mirrored and re-lit, so the lit and shaded faces stay correct.
  They are real sprites, not `flipOf` entries.

### Projectiles and effects
| id | size | anchor | frames | notes |
|---|---|---|---|---|
| `pj_shell` | 10×10 | 5,5 | 2 × 80 | iron ball with a burning fuse spark |
| `pj_tracer` | 11×11 | 5,5 | 2 × 50 | hot round with a glow; the same from every direction, so no rotation needed |
| `fx_arc` | 40×40 | 20,20 | 4 × 60, once | tesla zap burst on a target. Draw chain links between enemies as lines in `tz` blue (`#7fc4ff` glow, 3 px; `#ffffff` core, 1 px), or use `fx_arc_bolt` |
| `fx_arc_bolt` | 64×24 | 0,12 | 4 × 60 | extra id: a horizontal jagged bolt with a fork; anchor = start |
| `fx_steam` | 32×40 | 16,36 | 6 × 110, once | puff rises, grows and fades |
| `fx_blast` | 56×56 | 28,44 | 6 × 70, once | flash → fireball → fire + smoke → dark smoke drifts up. Scorch and debris on frames 1–2. Ends faint, not empty: drop it after the last frame |
| `fx_beam` | 144×112 | 8,8 (apex) | 1 | searchlight cone and ground pool, warm white, alpha 24–70 in 3 bands with a dithered edge. Points down-right; place the apex at the tower anchor + `muzzle` |
| `fx_overrun_smoke` | 56×96 | 28,92 | 6 × 170, `loop: true` | dark smoke column with embers at the base. Seamless loop; put one or two on a breached segment |
| `fx_spark` | 16×16 | 8,8 | 4 × 50, once | hit sparks (white → yellow → orange) |

Effects use straight (non-premultiplied) alpha. Draw them with normal `source-over`, at whole-number zoom.

## Palette (sampled from the kit atlas)
outline `#181121` · sandstone `#fbeac0 #d9bf8f #d0b890 #b0a48e #a99a88 #7e7468` ·
brick `#a04a36 #9c3438 #6c3428 #5e2c2c #4e3436` · wood `#ac8e60 #947c64 #7e5034 #6b4a26 #4c2e26` ·
brass `#fff4d6 #e8c46a #b38339 #795830 #4c3524` · copper `#ec9e64 #b4643c #94483a #7e5034` ·
iron/slate `#cbd5e0 #8e98ad #525a74 #48506a #2f3348 #2a3040 #1f2234` · glow `#ffe58a #ffa040 #ff8a3c` ·
smoke `#dfe6e6 #d2cbbf #a49c92 #75696b #4f4650`. Tesla glass/arcs are the only colours not in the kit:
`#cbe9ff #7fc4ff` (plus the kit's `#486599 #305080`).

## Mock and review
The preview script (`/tmp/s2T/mock.py`, not shipped) composes kit pavement, buildings and props with these
pieces at 1× and 3×:
- `/tmp/s2-T-mock-1x.png`, `/tmp/s2-T-mock-3x.png`: idle;
- `/tmp/s2-T-mockfire-*.png`: firing frames and a breached gate;
- per-type sheets: `/tmp/s2-T-tw-<type>.png`, `/tmp/s2-T-walls-gates.png`, `/tmp/s2-T-fx*.png`.

Known compromises:
- The ×2 bots are chunkier than the kit's 1× pixels.
- Towers face one way only.
- Merlons read as rounded blocks at 1×.
