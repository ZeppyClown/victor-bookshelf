# Assets (SA)

Everything in `assets/` is **generated** by the scripts in `tools/` from the asset packs extracted under
`/tmp/lv-assets/` (never copied into the repo — only the packed atlas and the specific cut-outs the site uses):

| Script | Output |
|---|---|
| `tools/pack-world.py` | `assets/atlas/world.png` (1024×416, 548 sprite ids: the 280 outpost ids + 268 city ids), `world.json`, `world.js` (`window.STUDY_ATLAS_WORLD`) |
| `tools/pack-ui.py` | `assets/ui/*.png` (+ `@2x`), `assets/ui/ui.json` and `ui.js` (`window.STUDY_UI`, same object, works from `file://`) |
| `tools/pack-portraits.py` | `assets/portraits/gunner.png`, `mechanic.png`, `scout.png` (64×64, made from the atlas: run after `pack-world.py`) |
| `tools/build-outpost.mjs` (node) | `data/outpost.json` + `data/outpost.js`: the city-block map (no pack files needed) |

Run each with `/tmp/lv-kit/venv/bin/python -I tools/<script>.py` (Pillow only). Visual checks:
`tests/A-atlas.html` (every sprite at 3×, anchor = pink pixel, muzzle point = cyan pixel; `?only=bot_`, `?still`),
`tests/A-atlas.html?view=mock` (mock outpost corner), `tests/A-ui.html` (9-slice, frame window, crew cards).

## Scale decisions
- **World = 16 px, scale 1 everywhere.** Post-Apocalypse art is native 16 px. The CraftPix zombies sit in 32×32
  frames but the figures themselves are ~16–18 px tall, so they are used at **×1** (frames trimmed to the union
  bounding box, no resampling). No sprite is resampled; draw the atlas at whole-number zoom only.
- CraftPix outlines (near-black) are remapped to the Post-Apocalypse outline purple `#2c1d35` so the two packs sit
  together. Bot jackets are recoloured per bot (gunner green = original, mechanic copper, scout blue).
- **Cozy Desk UI** is painted art drawn at 2×: each piece ships as `name@2x.png` (source pixels) and `name.png`
  (Lanczos half size). Hollow Creek bits are pixel art: `hc_*.png` at 1×, scale by whole numbers, `pixelated`.
- **Portraits** are 64×64 pixel art at 1× (the bots' own sprites ×4): show at 1× or 2× with `image-rendering: pixelated`.
- **City** tiles (CraftPix `City_Tileset`) are 16 px like the Post-Apocalypse art and used at ×1. Their near-black
  outlines `(5,4,3) (6,6,8) (1,1,0)` get the same remap to the Post-Apocalypse purple `#2c1d35` as the CraftPix
  zombies; no other colour changes. Mint houses, slab sidewalks and the dark asphalt sit well next to the PA crew.

## World atlas conventions (for SD)
- Frames horizontal from `x`; `ax, ay` = anchor pixel. Characters/props: anchor = feet (bottom centre).
  Ground tiles: 16×16, anchor `0,0` (draw at tile top-left). Effects (`bullet*`, `muzzle*`, `hit_*`): anchor = centre.
- Wall/gate pieces are normalised to 16×16 cells (vertical gate 16×24, gate animation 16×25) with anchor `8,15`:
  put the anchor at the bottom-centre of the map tile (`tx*16+8, ty*16+15`) and they join up. Corners:
  `corner_tl` = top-left of a ring (connects right+down), `tr` (left+down), `bl` (right+up), `br` (left+up);
  `t_down` = T-junction; `v_gate` = short post beside a vertical gate. `wall_*` = wooden palisade,
  `wallr_*` = reinforced. Gates: `gate_h` closed (in a horizontal wall), `gate_h_opening` 7 frames (play
  reversed to close; last frame = open), `gate_v` = closed gate in a vertical wall. Same with `gater_*`.
- Ground: `ground_grass_1..4` are the one plain grass tile of the pack plus flips (seamless noise, mix freely);
  `ground_grass_{light,flowers,tuft_1,tuft_2,pebbles}` are decorated single tiles; `ground_dirt_{tl,t,tr,l,c,r,bl,b,br}`
  and `ground_cobble_*` are 3×3 patches with grass edges (any rectangle ≥2×2: corners + edges + `c` fill).
- Enemies: `zombie_{small,big,axe}_{idle,walk,attack,death}_{down,up,left,right}`. The pack has side deaths
  only: `death_down` = right-side death, `death_up` = left-side death. `zombie_cp1..4_*` (CraftPix) have real
  `left/right`; `down/up` entries exist as **aliases** (same rect as right/left) so every id resolves.
  Death strips end on the corpse; hold the last frame, then remove.
- Bots: `bot_{gunner,mechanic,scout}_{idle,walk,shoot}_{down,up,left,right}` (all carry the pack rifle), and
  `bot_*_sit_{left,right}` (2-frame breathing; derived: torso lowered, legs drawn forward). Place a `log_seat`
  just below a sitting bot. Shoot sprites carry `"muzzle": [dx, dy]`: draw `muzzle_<dir>` (3 frames, 50 ms)
  centred at `anchor + muzzle` on the shot frame; bullets start there. `bullet` is 2×1 (horizontal), `bullet_v` 1×2.
- Effects: `hit_spark` (original, calm yellow pop — preferred), `hit_blood` (pack splat; available, not
  recommended for the calm tone), `crate` (cardboard supply box; also `crate_ammo`, `crate_pallet`),
  `campfire` (original, 6 frames 120 ms), `campfire_embers` (unlit/low, for idle), `scrap` (original copper cog, 8×8).
- Props: trees (`tree_*`, 16–39 px wide, up to 52 px tall: y-sort by anchor), `log_seat`, `log_grass`,
  bushes, grass clumps, flowers, mushroom, stumps, rocks, barrels, tyres, pallet, cardboard, trash bag, iron beam,
  metal plates, traffic cone, containers (`container_h/_v/_red_h`, 2–3 tiles), ruins (`ruin_wall*`, `ruin_corner`
  = broken brick wall tiles; `ruin_bricks*`, `ruin_debris`, `ruin_brick` = rubble on the ground).

## City tiles (CraftPix City_Tileset, for the city block)
Source: `craftpix-net-free-urban-zombie-survival-pixel-art-minigame-kit/City_Tileset/PSD/Tile.png` (360×280; Tiled
tileset `Tiled/Tile.tsx`: 16 px, 22 columns, 374 tiles; sample map `Tiled/безымянный.tmx`, 50×30). 268 ids:
- `city_<n>`: tile *n* (0-based = Tiled gid − 1), 16×16, anchor `0,0`. All 176 non-empty tiles are packed.
- `city_<n>_f<k>`: tile *n* with Tiled flip flags *k* (4 = flip H, 2 = flip V, 1 = diagonal; applied D, then H,
  then V). Packed: every flipped tile the sample map uses, plus `CITY_FLIPS` in `tools/pack-world.py` (70 in all).
- 22 composed props, anchored at the feet for y-sorting: `city_tree_big` (2×3 tiles), `city_tree` (2×2),
  `city_tree_small` (1×2), `city_bench` (+ `_flip` for trees and benches), `city_dumpster`, `city_fence`, `city_fence_2`,
  `city_hydrant`, `city_tire`, `city_box`, `city_box_open`, `city_bag`, `city_bag_2`, `city_bin`, `city_barrier`,
  `city_sawhorse`, `city_rock`, `city_flame` (a small static fire; not used).
- Tile vocabulary used by `tools/build-outpost.mjs` (as in the sample map): roof 9-slice `48 49/50 51` (top),
  `70 93/94/71/72 95` (fill), `114 115/116 117` (lip + wall top); facade `139_f4 138/137/159/160 139` (wall),
  `180 181/182 183` (plinth), `202 203/204 205` (base); windows `31/53` arched and `33/55` square (2 tall), `97` /
  `57` (1 tall); doors `141 142 / 163 164` and `144 145 / 166 167`; awning `23 24 25`; AC `208`; fire ladder
  `133 155… 199`; sidewalk slabs `243–245, 265–267`, curb row `287–289`; asphalt `356 357 334 335`; lane dash `338`;
  zebra bars `359 360` (stacked across the road); pale paving `331 332 353 354`; lawn `248 249 270 271`; curb strip `366`;
  litter `210–212 252 282–284`.

## UI pieces (for SC)
`assets/ui/ui.json` / `ui.js`: `{ name: { file, file2x?, w, h, slice?: {top,right,bottom,left}, window?, pixel?, src } }`
(sizes and slices in 1× CSS px). Use `border-image: url(file2x) <slice×2> fill / <slice>px stretch`; omit `fill`
for `frame_cardboard` (its middle is transparent on purpose).
- Panels: `panel_paper`, `panel_notebook` (lined), `panel_cardboard` (use as the **corkboard** stand-in: the demo has
  no cork panel), `sticky_yellow` (task card), `bubble`, `slot`/`slot_selected`.
- `frame_cardboard` (composed): cardboard border with a transparent window and an inner ink lip, 9-slice
  24/24/30/24 — lay it over the outpost canvas.
- `card_frame` (original, grey window), `card_portrait` (composed: window cleared; `window` = rect where the
  portrait shows, put the portrait *behind* the frame), `card_back_teal`.
- Buttons: `btn_orange`, `btn_cream` × `_hover/_pressed/_disabled` (same canvas, swap freely), `btn_square(_pressed)`,
  `btn_round_teal(_pressed)`, `arrow_left/right`. Slices are deep (28 top / 42 bottom): for buttons under ~70 px
  tall, halve the border-image width (`/ 14px 14px 21px 14px`).
- `checkbox_off/on` (the tick doubles as the "done" stamp — no stamp exists in the demo), `switch_off/on`,
  `bar_track` + `bar_fill`, `ribbon` (header; 9-slice 20/56/20/56, keep ≥ 40 px tall), `tape`, `sticker_star`, `pin`.
- Icons 32 px (+64 px as @2x): `icon_{coin,gem,heart,home,settings,star}` and `_outline` variants.
- Hollow Creek HUD bits (pixel): `hc_tired` (zZ, for breaks), `hc_armored`, `hc_hidden`, `hc_cold`,
  `hc_marker_{zombie,safe,player}`, `hc_title_survived` (end of a focus shift), `hc_title_paused` (break),
  `hc_panel_paper`. Skipped on purpose: YOU DIED, GAME OVER, WAVE (not the calm tone).

## Portraits
`tools/pack-portraits.py` makes them from the crew's own sprites in the packed atlas: a head-and-shoulders crop of
`bot_<id>_sit_right` frame 0 (the campfire pose has no rifle across the jacket, so the jacket colour reads), scaled
×4 nearest-neighbour, on a 64×64 card in the bot's jacket colour (gunner green `#5b7d3a`, mechanic copper `#a35f37`,
scout blue `#3c6c99`, the same colours as the name tags) with a purple pixel frame. So they are Post-Apocalypse art
(the crew's bodies) plus an original card. The old "scifi portrait pack" files (no licence) are deleted and no
longer used anywhere.

## Pack licences (summary; see CREDITS.md)
| Pack | Author | Terms (from the pack's licence file) |
|---|---|---|
| Post-Apocalypse Asset Pack v1.1.2 | TheLazyStone | Free for **non-commercial** use; commercial use needs a payment of at least **$2**; no redistribution (original or modified); credit optional |
| Free Urban Zombie Survival Pixel Art Minigame Kit | CraftPix.net | CraftPix free licence (https://craftpix.net/file-licenses/): use in projects incl. commercial; no redistribution/resale of the assets |
| Cozy Desk UI (demo) | Werter | Personal + commercial use, modify OK, credit not required; no resale/redistribution as assets; no AI training; no NFTs (file marked "DRAFT") |
| Hollow Creek UI Kit (free) | maltyy | Personal + commercial use, modify OK, credit not required; no resale/redistribution as assets; no NFTs; no AI training |
| Bitcrawl Free Roguelike v1 | (author not named in the pack) | Free + commercial use, modify OK, credit appreciated; no redistribution/resale on their own; no AI use/training. **Not used in v0.1** (style reference only) |
| Steampunk City Kit (FREE) | MEKAI GAMES | Commercial + non-commercial use, edit OK; no redistribution; no NFTs; no AI training. Style reference for SR's copper robots (not packed by SA) |
| scifi portrait pack | bobbobfred | **No terms** (empty licence file). **Not used any more** (portraits replaced) |

Because the Post-Apocalypse pack is non-commercial unless paid, the site is fine as a free, personal, non-commercial
page; buy the $2+ licence before any commercial or promotional use.

## Every world id → source (generated by `tools/pack-world.py --sources`)
All world sprites are scale ×1. "PA" = Post-Apocalypse pack path; "original" = drawn in `tools/pack-world.py`.

| id | size ×frames | anchor | pack | source |
|---|---|---|---|---|
| `zombie_small_idle_down` | 13×16 ×6 | 6,15 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Down_Idle-Sheet6.png |
| `zombie_small_idle_up` | 13×15 ×6 | 6,14 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Up_Idle-Sheet6.png |
| `zombie_small_idle_right` | 11×15 ×6 | 5,14 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Side_Idle-Sheet6.png |
| `zombie_small_idle_left` | 11×15 ×6 | 5,14 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Side-left_Idle-Sheet6.png |
| `zombie_small_walk_down` | 12×16 ×6 | 6,15 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Down_walk-Sheet6.png |
| `zombie_small_walk_up` | 13×16 ×6 | 5,15 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Up_Walk-Sheet6.png |
| `zombie_small_walk_right` | 13×15 ×6 | 6,14 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Side_Walk-Sheet6.png |
| `zombie_small_walk_left` | 13×15 ×6 | 7,14 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Side-left_Walk-Sheet6.png |
| `zombie_small_attack_down` | 13×16 ×4 | 7,14 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Down_First-Attack-Sheet4.png |
| `zombie_small_attack_up` | 14×15 ×4 | 6,14 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Up_First-Attack-Sheet4.png |
| `zombie_small_attack_right` | 11×14 ×4 | 5,13 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Side_First-Attack-Sheet4.png |
| `zombie_small_attack_left` | 11×14 ×4 | 6,13 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Side-left_First-Attack-Sheet4.png |
| `zombie_small_death_down` | 16×14 ×6 | 5,13 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Side_First-Death-Sheet6.png (side death reused) |
| `zombie_small_death_up` | 16×14 ×6 | 11,13 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Side-left_First-Death-Sheet6.png (side death reused) |
| `zombie_small_death_right` | 16×14 ×6 | 5,13 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Side_First-Death-Sheet6.png |
| `zombie_small_death_left` | 16×14 ×6 | 11,13 | Post-Apocalypse | Enemies/Zombie_Small/Zombie_Small_Side-left_First-Death-Sheet6.png |
| `zombie_big_idle_down` | 16×23 ×6 | 8,22 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Down_Idle-Sheet6.png |
| `zombie_big_idle_up` | 16×22 ×6 | 8,21 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Up_Idle-Sheet6.png |
| `zombie_big_idle_right` | 16×22 ×6 | 8,21 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Side_Idle-Sheet6.png |
| `zombie_big_idle_left` | 16×22 ×6 | 7,21 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Side-left_Idle-Sheet6.png |
| `zombie_big_walk_down` | 16×24 ×8 | 9,23 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Down_Walk-Sheet8.png |
| `zombie_big_walk_up` | 16×24 ×8 | 7,23 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Up_Walk-Sheet8.png |
| `zombie_big_walk_right` | 16×24 ×8 | 8,23 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Side_Walk-Sheet8.png |
| `zombie_big_walk_left` | 16×24 ×8 | 7,23 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Side-left_Walk-Sheet8.png |
| `zombie_big_attack_down` | 20×25 ×8 | 11,22 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Down_First-Attack-Sheet8.png |
| `zombie_big_attack_up` | 18×24 ×8 | 8,23 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Up_First-Attack-Sheet8.png |
| `zombie_big_attack_right` | 23×23 ×8 | 9,22 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Side_First-Attack-Sheet8.png |
| `zombie_big_attack_left` | 23×23 ×8 | 13,22 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Side-left_First-Attack-Sheet8.png |
| `zombie_big_death_down` | 29×23 ×7 | 9,22 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Side_First-Death-Sheet7.png (side death reused) |
| `zombie_big_death_up` | 29×23 ×7 | 19,22 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Side-left_First-Death-Sheet7.png (side death reused) |
| `zombie_big_death_right` | 29×23 ×7 | 9,22 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Side_First-Death-Sheet7.png |
| `zombie_big_death_left` | 29×23 ×7 | 19,22 | Post-Apocalypse | Enemies/Zombie_Big/Zombie_Big_Side-left_First-Death-Sheet7.png |
| `zombie_axe_idle_down` | 13×18 ×6 | 7,17 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Down_Idle-Sheet6.png |
| `zombie_axe_idle_up` | 12×23 ×6 | 10,21 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Up_Idle-Sheet6.png |
| `zombie_axe_idle_right` | 22×18 ×6 | 9,17 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Side_Idle-Sheet6.png |
| `zombie_axe_idle_left` | 22×18 ×6 | 13,17 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Side-left_Idle-Sheet6.png |
| `zombie_axe_walk_down` | 12×20 ×8 | 6,19 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Down_Walk-Sheet8.png |
| `zombie_axe_walk_up` | 12×23 ×8 | 10,21 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Up_Walk-Sheet8.png |
| `zombie_axe_walk_right` | 21×19 ×8 | 9,18 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Side_Walk-Sheet8.png |
| `zombie_axe_walk_left` | 21×19 ×8 | 12,18 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Side-left_Walk-Sheet8.png |
| `zombie_axe_attack_down` | 15×21 ×7 | 8,19 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Down_First-Attack-Sheet7.png |
| `zombie_axe_attack_up` | 13×25 ×7 | 11,23 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Up_First-Attack-Sheet7.png |
| `zombie_axe_attack_right` | 25×19 ×7 | 10,18 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Side_First-Attack-Sheet7.png |
| `zombie_axe_attack_left` | 25×19 ×7 | 15,18 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Side-left_First-Attack-Sheet7.png |
| `zombie_axe_death_down` | 27×18 ×6 | 8,17 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Side_First-Death-Sheet6.png (side death reused) |
| `zombie_axe_death_up` | 27×18 ×6 | 18,17 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Side-left_First-Death-Sheet6.png (side death reused) |
| `zombie_axe_death_right` | 27×18 ×6 | 8,17 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Side_First-Death-Sheet6.png |
| `zombie_axe_death_left` | 27×18 ×6 | 18,17 | Post-Apocalypse | Enemies/Zombie_Axe/Zombie_Axe_Side-left_First-Death-Sheet6.png |
| `zombie_cp1_idle_right` | 29×18 ×4 | 14,17 | CraftPix | craftpix Enimies/Enimies_1/Idle.png (x1, outline recoloured) |
| `zombie_cp1_idle_left` | 29×18 ×4 | 14,17 | CraftPix | craftpix Enimies/Enimies_1/Idle.png (x1, outline recoloured) (mirrored) |
| `zombie_cp1_idle_down` | 29×18 ×4 | 14,17 | alias | alias of zombie_cp1_idle_right |
| `zombie_cp1_idle_up` | 29×18 ×4 | 14,17 | alias | alias of zombie_cp1_idle_left |
| `zombie_cp1_walk_right` | 29×18 ×4 | 14,17 | CraftPix | craftpix Enimies/Enimies_1/Walk.png (x1, outline recoloured) |
| `zombie_cp1_walk_left` | 29×18 ×4 | 14,17 | CraftPix | craftpix Enimies/Enimies_1/Walk.png (x1, outline recoloured) (mirrored) |
| `zombie_cp1_walk_down` | 29×18 ×4 | 14,17 | alias | alias of zombie_cp1_walk_right |
| `zombie_cp1_walk_up` | 29×18 ×4 | 14,17 | alias | alias of zombie_cp1_walk_left |
| `zombie_cp1_attack_right` | 29×18 ×4 | 14,17 | CraftPix | craftpix Enimies/Enimies_1/Attack.png (x1, outline recoloured) |
| `zombie_cp1_attack_left` | 29×18 ×4 | 14,17 | CraftPix | craftpix Enimies/Enimies_1/Attack.png (x1, outline recoloured) (mirrored) |
| `zombie_cp1_attack_down` | 29×18 ×4 | 14,17 | alias | alias of zombie_cp1_attack_right |
| `zombie_cp1_attack_up` | 29×18 ×4 | 14,17 | alias | alias of zombie_cp1_attack_left |
| `zombie_cp1_death_right` | 29×18 ×2 | 14,17 | CraftPix | craftpix Enimies/Enimies_1/Dead.png (x1, outline recoloured) |
| `zombie_cp1_death_left` | 29×18 ×2 | 14,17 | CraftPix | craftpix Enimies/Enimies_1/Dead.png (x1, outline recoloured) (mirrored) |
| `zombie_cp1_death_down` | 29×18 ×2 | 14,17 | alias | alias of zombie_cp1_death_right |
| `zombie_cp1_death_up` | 29×18 ×2 | 14,17 | alias | alias of zombie_cp1_death_left |
| `zombie_cp2_idle_right` | 30×18 ×4 | 13,17 | CraftPix | craftpix Enimies/Enimies_2/Idle.png (x1, outline recoloured) |
| `zombie_cp2_idle_left` | 30×18 ×4 | 16,17 | CraftPix | craftpix Enimies/Enimies_2/Idle.png (x1, outline recoloured) (mirrored) |
| `zombie_cp2_idle_down` | 30×18 ×4 | 13,17 | alias | alias of zombie_cp2_idle_right |
| `zombie_cp2_idle_up` | 30×18 ×4 | 16,17 | alias | alias of zombie_cp2_idle_left |
| `zombie_cp2_walk_right` | 30×18 ×4 | 13,17 | CraftPix | craftpix Enimies/Enimies_2/Walk.png (x1, outline recoloured) |
| `zombie_cp2_walk_left` | 30×18 ×4 | 16,17 | CraftPix | craftpix Enimies/Enimies_2/Walk.png (x1, outline recoloured) (mirrored) |
| `zombie_cp2_walk_down` | 30×18 ×4 | 13,17 | alias | alias of zombie_cp2_walk_right |
| `zombie_cp2_walk_up` | 30×18 ×4 | 16,17 | alias | alias of zombie_cp2_walk_left |
| `zombie_cp2_attack_right` | 30×18 ×4 | 13,17 | CraftPix | craftpix Enimies/Enimies_2/Attack.png (x1, outline recoloured) |
| `zombie_cp2_attack_left` | 30×18 ×4 | 16,17 | CraftPix | craftpix Enimies/Enimies_2/Attack.png (x1, outline recoloured) (mirrored) |
| `zombie_cp2_attack_down` | 30×18 ×4 | 13,17 | alias | alias of zombie_cp2_attack_right |
| `zombie_cp2_attack_up` | 30×18 ×4 | 16,17 | alias | alias of zombie_cp2_attack_left |
| `zombie_cp2_death_right` | 30×18 ×2 | 13,17 | CraftPix | craftpix Enimies/Enimies_2/Dead.png (x1, outline recoloured) |
| `zombie_cp2_death_left` | 30×18 ×2 | 16,17 | CraftPix | craftpix Enimies/Enimies_2/Dead.png (x1, outline recoloured) (mirrored) |
| `zombie_cp2_death_down` | 30×18 ×2 | 13,17 | alias | alias of zombie_cp2_death_right |
| `zombie_cp2_death_up` | 30×18 ×2 | 16,17 | alias | alias of zombie_cp2_death_left |
| `zombie_cp3_idle_right` | 29×18 ×4 | 14,17 | CraftPix | craftpix Enimies/Enimies_3/Idle.png (x1, outline recoloured) |
| `zombie_cp3_idle_left` | 29×18 ×4 | 14,17 | CraftPix | craftpix Enimies/Enimies_3/Idle.png (x1, outline recoloured) (mirrored) |
| `zombie_cp3_idle_down` | 29×18 ×4 | 14,17 | alias | alias of zombie_cp3_idle_right |
| `zombie_cp3_idle_up` | 29×18 ×4 | 14,17 | alias | alias of zombie_cp3_idle_left |
| `zombie_cp3_walk_right` | 29×18 ×4 | 14,17 | CraftPix | craftpix Enimies/Enimies_3/Walk.png (x1, outline recoloured) |
| `zombie_cp3_walk_left` | 29×18 ×4 | 14,17 | CraftPix | craftpix Enimies/Enimies_3/Walk.png (x1, outline recoloured) (mirrored) |
| `zombie_cp3_walk_down` | 29×18 ×4 | 14,17 | alias | alias of zombie_cp3_walk_right |
| `zombie_cp3_walk_up` | 29×18 ×4 | 14,17 | alias | alias of zombie_cp3_walk_left |
| `zombie_cp3_attack_right` | 29×18 ×4 | 14,17 | CraftPix | craftpix Enimies/Enimies_3/Attack.png (x1, outline recoloured) |
| `zombie_cp3_attack_left` | 29×18 ×4 | 14,17 | CraftPix | craftpix Enimies/Enimies_3/Attack.png (x1, outline recoloured) (mirrored) |
| `zombie_cp3_attack_down` | 29×18 ×4 | 14,17 | alias | alias of zombie_cp3_attack_right |
| `zombie_cp3_attack_up` | 29×18 ×4 | 14,17 | alias | alias of zombie_cp3_attack_left |
| `zombie_cp3_death_right` | 29×18 ×2 | 14,17 | CraftPix | craftpix Enimies/Enimies_3/Dead.png (x1, outline recoloured) |
| `zombie_cp3_death_left` | 29×18 ×2 | 14,17 | CraftPix | craftpix Enimies/Enimies_3/Dead.png (x1, outline recoloured) (mirrored) |
| `zombie_cp3_death_down` | 29×18 ×2 | 14,17 | alias | alias of zombie_cp3_death_right |
| `zombie_cp3_death_up` | 29×18 ×2 | 14,17 | alias | alias of zombie_cp3_death_left |
| `zombie_cp4_idle_right` | 30×20 ×4 | 15,19 | CraftPix | craftpix Enimies/Enimies_4/Idle.png (x1, outline recoloured) |
| `zombie_cp4_idle_left` | 30×20 ×4 | 14,19 | CraftPix | craftpix Enimies/Enimies_4/Idle.png (x1, outline recoloured) (mirrored) |
| `zombie_cp4_idle_down` | 30×20 ×4 | 15,19 | alias | alias of zombie_cp4_idle_right |
| `zombie_cp4_idle_up` | 30×20 ×4 | 14,19 | alias | alias of zombie_cp4_idle_left |
| `zombie_cp4_walk_right` | 30×20 ×4 | 15,19 | CraftPix | craftpix Enimies/Enimies_4/Walk.png (x1, outline recoloured) |
| `zombie_cp4_walk_left` | 30×20 ×4 | 14,19 | CraftPix | craftpix Enimies/Enimies_4/Walk.png (x1, outline recoloured) (mirrored) |
| `zombie_cp4_walk_down` | 30×20 ×4 | 15,19 | alias | alias of zombie_cp4_walk_right |
| `zombie_cp4_walk_up` | 30×20 ×4 | 14,19 | alias | alias of zombie_cp4_walk_left |
| `zombie_cp4_attack_right` | 30×20 ×4 | 15,19 | CraftPix | craftpix Enimies/Enimies_4/Attack.png (x1, outline recoloured) |
| `zombie_cp4_attack_left` | 30×20 ×4 | 14,19 | CraftPix | craftpix Enimies/Enimies_4/Attack.png (x1, outline recoloured) (mirrored) |
| `zombie_cp4_attack_down` | 30×20 ×4 | 15,19 | alias | alias of zombie_cp4_attack_right |
| `zombie_cp4_attack_up` | 30×20 ×4 | 14,19 | alias | alias of zombie_cp4_attack_left |
| `zombie_cp4_death_right` | 30×20 ×2 | 15,19 | CraftPix | craftpix Enimies/Enimies_4/Dead.png (x1, outline recoloured) |
| `zombie_cp4_death_left` | 30×20 ×2 | 14,19 | CraftPix | craftpix Enimies/Enimies_4/Dead.png (x1, outline recoloured) (mirrored) |
| `zombie_cp4_death_down` | 30×20 ×2 | 15,19 | alias | alias of zombie_cp4_death_right |
| `zombie_cp4_death_up` | 30×20 ×2 | 14,19 | alias | alias of zombie_cp4_death_left |
| `bot_gunner_idle_right` | 17×16 ×6 | 5,15 | Post-Apocalypse | PA Character/Main (idle) + Guns/Gun |
| `bot_gunner_idle_left` | 17×16 ×6 | 11,15 | Post-Apocalypse | PA Character/Main (idle) + Guns/Gun (mirrored) |
| `bot_gunner_walk_right` | 17×17 ×6 | 5,16 | Post-Apocalypse | PA Character/Main (walk) + Guns/Gun |
| `bot_gunner_walk_left` | 17×17 ×6 | 11,16 | Post-Apocalypse | PA Character/Main (walk) + Guns/Gun (mirrored) |
| `bot_gunner_shoot_right` | 18×17 ×3 | 7,15 | Post-Apocalypse | PA Character/Main (shoot) + Guns/Gun |
| `bot_gunner_shoot_left` | 18×17 ×3 | 10,15 | Post-Apocalypse | PA Character/Main (shoot) + Guns/Gun (mirrored) |
| `bot_gunner_idle_down` | 11×24 ×6 | 5,15 | Post-Apocalypse | PA Character/Main (idle) + Guns/Gun |
| `bot_gunner_walk_down` | 11×25 ×6 | 5,16 | Post-Apocalypse | PA Character/Main (walk) + Guns/Gun |
| `bot_gunner_shoot_down` | 11×25 ×3 | 5,15 | Post-Apocalypse | PA Character/Main (shoot) + Guns/Gun |
| `bot_gunner_idle_up` | 13×22 ×6 | 5,21 | Post-Apocalypse | PA Character/Main (idle) + Guns/Gun |
| `bot_gunner_walk_up` | 13×22 ×6 | 5,21 | Post-Apocalypse | PA Character/Main (walk) + Guns/Gun |
| `bot_gunner_shoot_up` | 13×24 ×3 | 5,23 | Post-Apocalypse | PA Character/Main (shoot) + Guns/Gun |
| `bot_gunner_sit_right` | 15×16 ×2 | 6,15 | Post-Apocalypse | PA Character_side_idle (derived sit pose) |
| `bot_gunner_sit_left` | 15×16 ×2 | 8,15 | Post-Apocalypse | PA Character_side_idle (derived sit pose) (mirrored) |
| `bot_mechanic_idle_right` | 17×16 ×6 | 5,15 | Post-Apocalypse | PA Character/Main (idle) + Guns/Gun recoloured |
| `bot_mechanic_idle_left` | 17×16 ×6 | 11,15 | Post-Apocalypse | PA Character/Main (idle) + Guns/Gun recoloured (mirrored) |
| `bot_mechanic_walk_right` | 17×17 ×6 | 5,16 | Post-Apocalypse | PA Character/Main (walk) + Guns/Gun recoloured |
| `bot_mechanic_walk_left` | 17×17 ×6 | 11,16 | Post-Apocalypse | PA Character/Main (walk) + Guns/Gun recoloured (mirrored) |
| `bot_mechanic_shoot_right` | 18×17 ×3 | 7,15 | Post-Apocalypse | PA Character/Main (shoot) + Guns/Gun recoloured |
| `bot_mechanic_shoot_left` | 18×17 ×3 | 10,15 | Post-Apocalypse | PA Character/Main (shoot) + Guns/Gun recoloured (mirrored) |
| `bot_mechanic_idle_down` | 11×24 ×6 | 5,15 | Post-Apocalypse | PA Character/Main (idle) + Guns/Gun recoloured |
| `bot_mechanic_walk_down` | 11×25 ×6 | 5,16 | Post-Apocalypse | PA Character/Main (walk) + Guns/Gun recoloured |
| `bot_mechanic_shoot_down` | 11×25 ×3 | 5,15 | Post-Apocalypse | PA Character/Main (shoot) + Guns/Gun recoloured |
| `bot_mechanic_idle_up` | 13×22 ×6 | 5,21 | Post-Apocalypse | PA Character/Main (idle) + Guns/Gun recoloured |
| `bot_mechanic_walk_up` | 13×22 ×6 | 5,21 | Post-Apocalypse | PA Character/Main (walk) + Guns/Gun recoloured |
| `bot_mechanic_shoot_up` | 13×24 ×3 | 5,23 | Post-Apocalypse | PA Character/Main (shoot) + Guns/Gun recoloured |
| `bot_mechanic_sit_right` | 15×16 ×2 | 6,15 | Post-Apocalypse | PA Character_side_idle (derived sit pose) |
| `bot_mechanic_sit_left` | 15×16 ×2 | 8,15 | Post-Apocalypse | PA Character_side_idle (derived sit pose) (mirrored) |
| `bot_scout_idle_right` | 17×16 ×6 | 5,15 | Post-Apocalypse | PA Character/Main (idle) + Guns/Gun recoloured |
| `bot_scout_idle_left` | 17×16 ×6 | 11,15 | Post-Apocalypse | PA Character/Main (idle) + Guns/Gun recoloured (mirrored) |
| `bot_scout_walk_right` | 17×17 ×6 | 5,16 | Post-Apocalypse | PA Character/Main (walk) + Guns/Gun recoloured |
| `bot_scout_walk_left` | 17×17 ×6 | 11,16 | Post-Apocalypse | PA Character/Main (walk) + Guns/Gun recoloured (mirrored) |
| `bot_scout_shoot_right` | 18×17 ×3 | 7,15 | Post-Apocalypse | PA Character/Main (shoot) + Guns/Gun recoloured |
| `bot_scout_shoot_left` | 18×17 ×3 | 10,15 | Post-Apocalypse | PA Character/Main (shoot) + Guns/Gun recoloured (mirrored) |
| `bot_scout_idle_down` | 11×24 ×6 | 5,15 | Post-Apocalypse | PA Character/Main (idle) + Guns/Gun recoloured |
| `bot_scout_walk_down` | 11×25 ×6 | 5,16 | Post-Apocalypse | PA Character/Main (walk) + Guns/Gun recoloured |
| `bot_scout_shoot_down` | 11×25 ×3 | 5,15 | Post-Apocalypse | PA Character/Main (shoot) + Guns/Gun recoloured |
| `bot_scout_idle_up` | 13×22 ×6 | 5,21 | Post-Apocalypse | PA Character/Main (idle) + Guns/Gun recoloured |
| `bot_scout_walk_up` | 13×22 ×6 | 5,21 | Post-Apocalypse | PA Character/Main (walk) + Guns/Gun recoloured |
| `bot_scout_shoot_up` | 13×24 ×3 | 5,23 | Post-Apocalypse | PA Character/Main (shoot) + Guns/Gun recoloured |
| `bot_scout_sit_right` | 15×16 ×2 | 6,15 | Post-Apocalypse | PA Character_side_idle (derived sit pose) |
| `bot_scout_sit_left` | 15×16 ×2 | 8,15 | Post-Apocalypse | PA Character_side_idle (derived sit pose) (mirrored) |
| `bullet` | 2×1 | 1,0 | Post-Apocalypse | PA Guns/Bullets/Gun-bullet_Bullet.png |
| `bullet_v` | 1×2 | 0,1 | Post-Apocalypse | PA Gun-bullet_Bullet.png (rotated) |
| `muzzle_right` | 10×7 ×3 | 5,3 | Post-Apocalypse | PA Guns/Fire/Fire_side-Sheet3.png |
| `muzzle_left` | 10×7 ×3 | 5,3 | Post-Apocalypse | PA Guns/Fire/Fire_side-left-Sheet3.png |
| `muzzle_up` | 7×10 ×3 | 3,5 | Post-Apocalypse | PA Guns/Fire/Fire_Up-Sheet3.png |
| `muzzle_down` | 7×10 ×3 | 3,5 | Post-Apocalypse | PA Guns/Fire/Fire_Down-Sheet3.png |
| `muzzle` | 10×7 ×3 | 5,3 | alias | alias of muzzle_right |
| `hit_spark` | 8×8 ×4 | 4,4 | original | original (PA fire palette) |
| `hit_blood` | 7×6 ×3 | 3,3 | Post-Apocalypse | PA Enemies/Shot/shot_1-Sheet3.png |
| `crate` | 12×10 | 6,9 | Post-Apocalypse | PA Objects/Cardboard_2.png |
| `crate_ammo` | 9×7 | 4,6 | Post-Apocalypse | PA Objects/Pickable/Ammo-crate_Green.png |
| `crate_pallet` | 14×10 | 7,9 | Post-Apocalypse | PA Objects/Pallet_2.png |
| `scrap` | 8×8 | 4,7 | original | original (copper cog) |
| `campfire` | 16×16 ×6 | 8,15 | original | original (PA palette) |
| `campfire_embers` | 16×16 | 8,15 | original | original (PA palette) |
| `ground_grass_1` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (5,0) |
| `ground_grass_2` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (5,0) flipped |
| `ground_grass_3` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (5,0) flipped |
| `ground_grass_4` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (5,0) flipped |
| `ground_grass_dark_1` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Dark-Green_TileSet (5,0) |
| `ground_grass_dark_2` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Dark-Green_TileSet (5,0) flipped |
| `ground_dry_1` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Bleak-Yellow_TileSet (5,0) |
| `ground_dry_2` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Bleak-Yellow_TileSet (5,0) flipped |
| `ground_dirt_1` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (15,1) |
| `ground_dirt_2` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (15,1) flipped |
| `ground_grass_light` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (5,1) |
| `ground_grass_flowers` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (3,1) |
| `ground_grass_tuft_1` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (3,2) |
| `ground_grass_tuft_2` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (4,2) |
| `ground_grass_pebbles` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (3,0) |
| `ground_dirt_tl` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (14,0) |
| `ground_dirt_t` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (15,0) |
| `ground_dirt_tr` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (16,0) |
| `ground_dirt_l` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (14,1) |
| `ground_dirt_c` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (15,1) |
| `ground_dirt_r` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (16,1) |
| `ground_dirt_bl` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (14,2) |
| `ground_dirt_b` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (15,2) |
| `ground_dirt_br` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (16,2) |
| `ground_cobble_tl` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (0,0) |
| `ground_cobble_t` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (1,0) |
| `ground_cobble_tr` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (2,0) |
| `ground_cobble_l` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (0,1) |
| `ground_cobble_c` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (1,1) |
| `ground_cobble_r` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (2,1) |
| `ground_cobble_bl` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (0,2) |
| `ground_cobble_b` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (1,2) |
| `ground_cobble_br` | 16×16 | 0,0 | Post-Apocalypse | PA Tiles/Background_Green_TileSet (2,2) |
| `wall_h` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Wooden/Wooden-wall_Horizontal.png |
| `wall_v` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Wooden/Wooden-wall_Vertical.png |
| `wall_corner_tl` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Wooden/Wooden-wall_Left-side_Right&Down-connect.png |
| `wall_corner_tr` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Wooden/Wooden-wall_Right-side_Left&Down-connect.png |
| `wall_corner_bl` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Wooden/Wooden-wall_Left-side_Right&Up-connect.png |
| `wall_corner_br` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Wooden/Wooden-wall_Right-side_Left&Up-connect.png |
| `wall_t_down` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Wooden/Wooden-wall_Middle_Right&Left&Down-connect.png |
| `wall_v_gate` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Wooden/Wooden-wall_Vertical_For-gate.png |
| `gate_h` | 16×16 | 8,15 | Post-Apocalypse | PA Wooden Gate_Horizontal |
| `gate_v` | 16×24 | 8,23 | Post-Apocalypse | PA Wooden Gate_Vertical |
| `gate_h_opening` | 16×25 ×7 | 8,24 | Post-Apocalypse | PA Wooden Gates-openingH (play reversed to close) |
| `wallr_h` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Reinforced/Reinforced_wooden-wall_Horizontal.png |
| `wallr_v` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Reinforced/Reinforced_wooden-wall_Vertical.png |
| `wallr_corner_tl` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Reinforced/Reinforced_wooden-wall_Left-side_Right&Down-connect.png |
| `wallr_corner_tr` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Reinforced/Reinforced_wooden-wall_Right-side_Left&Down-connect.png |
| `wallr_corner_bl` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Reinforced/Reinforced_wooden-wall_Left-side_Right&Up-connect.png |
| `wallr_corner_br` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Reinforced/Reinforced_wooden-wall_Right-side_Left&Up-connect.png |
| `wallr_t_down` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Reinforced/Reinforced_wooden-wall_Middle_Right&Left&Down-connect.png |
| `wallr_v_gate` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/Buildable/Reinforced/Reinforced_wooden-wall_Vertical_For-gate.png |
| `gater_h` | 16×16 | 8,15 | Post-Apocalypse | PA Reinforced Gate_Horizontal |
| `gater_v` | 16×24 | 8,23 | Post-Apocalypse | PA Reinforced Gate_Vertical |
| `gater_h_opening` | 16×25 ×7 | 8,24 | Post-Apocalypse | PA Reinforced Gates-openingH (play reversed to close) |
| `tree_spruce` | 16×29 | 8,28 | Post-Apocalypse | PA Objects/Nature/Green/Tree_1_Spruce_Green.png |
| `tree_spruce_sparse` | 16×29 | 8,28 | Post-Apocalypse | PA Objects/Nature/Green/Tree_2_Spruce-Sparse_Green.png |
| `tree_pine` | 27×49 | 13,48 | Post-Apocalypse | PA Objects/Nature/Green/Tree_6_Pine_Big_Green.png |
| `tree_oak` | 21×30 | 10,29 | Post-Apocalypse | PA Objects/Nature/Green/Tree_3_Normal_Green.png |
| `tree_oak_small` | 24×36 | 12,35 | Post-Apocalypse | PA Objects/Nature/Green/Tree_10_Small-oak_Green.png |
| `tree_oak_wide` | 39×45 | 19,44 | Post-Apocalypse | PA Objects/Nature/Green/Tree_9_Small-oak_Green.png |
| `tree_birch` | 24×36 | 12,35 | Post-Apocalypse | PA Objects/Nature/Green/Tree_8_Birch_Green.png |
| `tree_birch_wide` | 39×45 | 19,44 | Post-Apocalypse | PA Objects/Nature/Green/Tree_7_Birch_Green.png |
| `tree_big` | 34×52 | 17,51 | Post-Apocalypse | PA Objects/Nature/Green/Tree_5_Big_Green.png |
| `tree_dry` | 23×32 | 11,31 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Tree_4_Dry_Green.png |
| `log_seat` | 30×11 | 15,10 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Tree-trunk_1_Green.png |
| `log_grass` | 32×12 | 16,11 | Post-Apocalypse | PA Objects/Nature/Green/Tree-trunk_2_grass_Green.png |
| `bush_1` | 15×13 | 7,12 | Post-Apocalypse | PA Objects/Nature/Green/Bush_1_Green.png |
| `bush_2` | 28×13 | 14,12 | Post-Apocalypse | PA Objects/Nature/Green/Bush_2_Green.png |
| `grass_1` | 16×15 | 8,14 | Post-Apocalypse | PA Objects/Nature/Green/Grass_3_Green.png |
| `grass_2` | 16×11 | 8,10 | Post-Apocalypse | PA Objects/Nature/Green/Grass_4_Green.png |
| `grass_3` | 16×14 | 8,13 | Post-Apocalypse | PA Objects/Nature/Green/Grass_5_Green.png |
| `grass_small` | 12×10 | 6,9 | Post-Apocalypse | PA Objects/Nature/Green/Grass_2_Green.png |
| `flower_1` | 14×12 | 7,11 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Flowers_1_yellow.png |
| `flower_2` | 16×14 | 8,13 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Flowers_2_purple.png |
| `flower_3` | 9×9 | 4,8 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Flowers_3_red.png |
| `flower_4` | 14×12 | 7,11 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Flowers_1_blue.png |
| `flower_single` | 8×11 | 4,10 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Flower_2_yellow.png |
| `mushroom` | 10×8 | 5,7 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Mushrooms_2_Red.png |
| `stump` | 15×12 | 7,11 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Stump_2_Mushrooms.png |
| `stump_plain` | 15×12 | 7,11 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Stump_1.png |
| `stick` | 12×12 | 6,11 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Stick_leaves.png |
| `rock_1` | 14×13 | 7,12 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Rocks/Rock_7.png |
| `rock_2` | 10×7 | 5,6 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Rocks/Rock_6.png |
| `rock_3` | 8×4 | 4,3 | Post-Apocalypse | PA Objects/Nature/Flowers_Mashrooms_Other-nature-stuff/Rocks/Rock_1.png |
| `rock_grass` | 13×9 | 6,8 | Post-Apocalypse | PA Objects/Nature/Green/Rocks/Rock-grass.png |
| `barrel_1` | 12×16 | 6,15 | Post-Apocalypse | PA Objects/Barrel_blue_1.png |
| `barrel_2` | 12×16 | 6,15 | Post-Apocalypse | PA Objects/Barrel_red_1.png |
| `barrel_rust` | 12×16 | 6,15 | Post-Apocalypse | PA Objects/Barrel_rust_red_1.png |
| `barrel_lying` | 15×10 | 7,9 | Post-Apocalypse | PA Objects/Barrel_rust_blue_2.png |
| `tire` | 15×13 | 7,12 | Post-Apocalypse | PA Objects/Tire_2_Grass_Green.png |
| `tires` | 16×16 | 8,15 | Post-Apocalypse | PA Objects/2-Tires_Grass_Green.png |
| `pallet` | 13×14 | 6,13 | Post-Apocalypse | PA Objects/Pallet_1.png |
| `cardboard` | 11×9 | 5,8 | Post-Apocalypse | PA Objects/Cardboard_1.png |
| `trash_bag` | 11×11 | 5,10 | Post-Apocalypse | PA Objects/Trash-bag_1.png |
| `iron_beam` | 15×5 | 7,4 | Post-Apocalypse | PA Objects/Iron-beam.png |
| `metal_plates` | 23×18 | 11,17 | Post-Apocalypse | PA Objects/Metal-Plates.png |
| `traffic_cone` | 9×11 | 4,10 | Post-Apocalypse | PA Objects/Traffic-cone.png |
| `ruin_bricks` | 13×12 | 6,11 | Post-Apocalypse | PA Objects/Buildings/Brick-wall_1_Lying.png |
| `ruin_bricks_small` | 11×7 | 5,6 | Post-Apocalypse | PA Objects/Buildings/Brick-wall_2_Lying.png |
| `ruin_debris` | 17×15 | 8,14 | Post-Apocalypse | PA Objects/Gray-brick_Debris.png |
| `ruin_brick` | 8×10 | 4,9 | Post-Apocalypse | PA Objects/Gray-brick.png |
| `container_h` | 41×29 | 20,28 | Post-Apocalypse | PA Objects/Container/Container_4_Gray_Horizontal_Overgrown_Green.png |
| `container_v` | 29×46 | 14,45 | Post-Apocalypse | PA Objects/Container/Container_2_Gray_Vertical_Overgrown_Green.png |
| `container_red_h` | 41×29 | 20,28 | Post-Apocalypse | PA Objects/Container/Container_8_Red_Horizontal_Overgrown_Green.png |
| `ruin_wall` | 16×16 | 8,15 | Post-Apocalypse | PA Tiles/Brick-Wall_TileSet (1,0) |
| `ruin_corner` | 16×16 | 8,15 | Post-Apocalypse | PA Tiles/Brick-Wall_TileSet (3,0) |
| `ruin_wall_2` | 16×16 | 8,15 | Post-Apocalypse | PA Tiles/Brick-Wall_TileSet (2,0) |
| `ruin_wall_moss` | 16×16 | 8,15 | Post-Apocalypse | PA Tiles/Brick-Wall_TileSet (4,0) |
| `ruin_wall_full` | 16×16 | 8,15 | Post-Apocalypse | PA Tiles/Brick-Wall_TileSet (0,0) |
| `ruin_wall_low` | 16×16 | 8,15 | Post-Apocalypse | PA Tiles/Brick-Wall_TileSet (3,2) |
| `city_23` | 16×16 | 0,0 | CraftPix | City_Tileset tile 23 (outline recoloured) |
| `city_24` | 16×16 | 0,0 | CraftPix | City_Tileset tile 24 (outline recoloured) |
| `city_25` | 16×16 | 0,0 | CraftPix | City_Tileset tile 25 (outline recoloured) |
| `city_31` | 16×16 | 0,0 | CraftPix | City_Tileset tile 31 (outline recoloured) |
| `city_33` | 16×16 | 0,0 | CraftPix | City_Tileset tile 33 (outline recoloured) |
| `city_37` | 16×16 | 0,0 | CraftPix | City_Tileset tile 37 (outline recoloured) |
| `city_38` | 16×16 | 0,0 | CraftPix | City_Tileset tile 38 (outline recoloured) |
| `city_39` | 16×16 | 0,0 | CraftPix | City_Tileset tile 39 (outline recoloured) |
| `city_48` | 16×16 | 0,0 | CraftPix | City_Tileset tile 48 (outline recoloured) |
| `city_49` | 16×16 | 0,0 | CraftPix | City_Tileset tile 49 (outline recoloured) |
| `city_50` | 16×16 | 0,0 | CraftPix | City_Tileset tile 50 (outline recoloured) |
| `city_51` | 16×16 | 0,0 | CraftPix | City_Tileset tile 51 (outline recoloured) |
| `city_52` | 16×16 | 0,0 | CraftPix | City_Tileset tile 52 (outline recoloured) |
| `city_53` | 16×16 | 0,0 | CraftPix | City_Tileset tile 53 (outline recoloured) |
| `city_55` | 16×16 | 0,0 | CraftPix | City_Tileset tile 55 (outline recoloured) |
| `city_57` | 16×16 | 0,0 | CraftPix | City_Tileset tile 57 (outline recoloured) |
| `city_59` | 16×16 | 0,0 | CraftPix | City_Tileset tile 59 (outline recoloured) |
| `city_60` | 16×16 | 0,0 | CraftPix | City_Tileset tile 60 (outline recoloured) |
| `city_61` | 16×16 | 0,0 | CraftPix | City_Tileset tile 61 (outline recoloured) |
| `city_67` | 16×16 | 0,0 | CraftPix | City_Tileset tile 67 (outline recoloured) |
| `city_68` | 16×16 | 0,0 | CraftPix | City_Tileset tile 68 (outline recoloured) |
| `city_69` | 16×16 | 0,0 | CraftPix | City_Tileset tile 69 (outline recoloured) |
| `city_70` | 16×16 | 0,0 | CraftPix | City_Tileset tile 70 (outline recoloured) |
| `city_71` | 16×16 | 0,0 | CraftPix | City_Tileset tile 71 (outline recoloured) |
| `city_72` | 16×16 | 0,0 | CraftPix | City_Tileset tile 72 (outline recoloured) |
| `city_73` | 16×16 | 0,0 | CraftPix | City_Tileset tile 73 (outline recoloured) |
| `city_81` | 16×16 | 0,0 | CraftPix | City_Tileset tile 81 (outline recoloured) |
| `city_82` | 16×16 | 0,0 | CraftPix | City_Tileset tile 82 (outline recoloured) |
| `city_83` | 16×16 | 0,0 | CraftPix | City_Tileset tile 83 (outline recoloured) |
| `city_89` | 16×16 | 0,0 | CraftPix | City_Tileset tile 89 (outline recoloured) |
| `city_90` | 16×16 | 0,0 | CraftPix | City_Tileset tile 90 (outline recoloured) |
| `city_92` | 16×16 | 0,0 | CraftPix | City_Tileset tile 92 (outline recoloured) |
| `city_93` | 16×16 | 0,0 | CraftPix | City_Tileset tile 93 (outline recoloured) |
| `city_94` | 16×16 | 0,0 | CraftPix | City_Tileset tile 94 (outline recoloured) |
| `city_95` | 16×16 | 0,0 | CraftPix | City_Tileset tile 95 (outline recoloured) |
| `city_97` | 16×16 | 0,0 | CraftPix | City_Tileset tile 97 (outline recoloured) |
| `city_99` | 16×16 | 0,0 | CraftPix | City_Tileset tile 99 (outline recoloured) |
| `city_100` | 16×16 | 0,0 | CraftPix | City_Tileset tile 100 (outline recoloured) |
| `city_101` | 16×16 | 0,0 | CraftPix | City_Tileset tile 101 (outline recoloured) |
| `city_106` | 16×16 | 0,0 | CraftPix | City_Tileset tile 106 (outline recoloured) |
| `city_107` | 16×16 | 0,0 | CraftPix | City_Tileset tile 107 (outline recoloured) |
| `city_114` | 16×16 | 0,0 | CraftPix | City_Tileset tile 114 (outline recoloured) |
| `city_115` | 16×16 | 0,0 | CraftPix | City_Tileset tile 115 (outline recoloured) |
| `city_116` | 16×16 | 0,0 | CraftPix | City_Tileset tile 116 (outline recoloured) |
| `city_117` | 16×16 | 0,0 | CraftPix | City_Tileset tile 117 (outline recoloured) |
| `city_125` | 16×16 | 0,0 | CraftPix | City_Tileset tile 125 (outline recoloured) |
| `city_126` | 16×16 | 0,0 | CraftPix | City_Tileset tile 126 (outline recoloured) |
| `city_127` | 16×16 | 0,0 | CraftPix | City_Tileset tile 127 (outline recoloured) |
| `city_128` | 16×16 | 0,0 | CraftPix | City_Tileset tile 128 (outline recoloured) |
| `city_129` | 16×16 | 0,0 | CraftPix | City_Tileset tile 129 (outline recoloured) |
| `city_133` | 16×16 | 0,0 | CraftPix | City_Tileset tile 133 (outline recoloured) |
| `city_136` | 16×16 | 0,0 | CraftPix | City_Tileset tile 136 (outline recoloured) |
| `city_137` | 16×16 | 0,0 | CraftPix | City_Tileset tile 137 (outline recoloured) |
| `city_138` | 16×16 | 0,0 | CraftPix | City_Tileset tile 138 (outline recoloured) |
| `city_139` | 16×16 | 0,0 | CraftPix | City_Tileset tile 139 (outline recoloured) |
| `city_141` | 16×16 | 0,0 | CraftPix | City_Tileset tile 141 (outline recoloured) |
| `city_142` | 16×16 | 0,0 | CraftPix | City_Tileset tile 142 (outline recoloured) |
| `city_144` | 16×16 | 0,0 | CraftPix | City_Tileset tile 144 (outline recoloured) |
| `city_145` | 16×16 | 0,0 | CraftPix | City_Tileset tile 145 (outline recoloured) |
| `city_147` | 16×16 | 0,0 | CraftPix | City_Tileset tile 147 (outline recoloured) |
| `city_148` | 16×16 | 0,0 | CraftPix | City_Tileset tile 148 (outline recoloured) |
| `city_149` | 16×16 | 0,0 | CraftPix | City_Tileset tile 149 (outline recoloured) |
| `city_150` | 16×16 | 0,0 | CraftPix | City_Tileset tile 150 (outline recoloured) |
| `city_151` | 16×16 | 0,0 | CraftPix | City_Tileset tile 151 (outline recoloured) |
| `city_155` | 16×16 | 0,0 | CraftPix | City_Tileset tile 155 (outline recoloured) |
| `city_158` | 16×16 | 0,0 | CraftPix | City_Tileset tile 158 (outline recoloured) |
| `city_159` | 16×16 | 0,0 | CraftPix | City_Tileset tile 159 (outline recoloured) |
| `city_160` | 16×16 | 0,0 | CraftPix | City_Tileset tile 160 (outline recoloured) |
| `city_161` | 16×16 | 0,0 | CraftPix | City_Tileset tile 161 (outline recoloured) |
| `city_163` | 16×16 | 0,0 | CraftPix | City_Tileset tile 163 (outline recoloured) |
| `city_164` | 16×16 | 0,0 | CraftPix | City_Tileset tile 164 (outline recoloured) |
| `city_166` | 16×16 | 0,0 | CraftPix | City_Tileset tile 166 (outline recoloured) |
| `city_167` | 16×16 | 0,0 | CraftPix | City_Tileset tile 167 (outline recoloured) |
| `city_177` | 16×16 | 0,0 | CraftPix | City_Tileset tile 177 (outline recoloured) |
| `city_180` | 16×16 | 0,0 | CraftPix | City_Tileset tile 180 (outline recoloured) |
| `city_181` | 16×16 | 0,0 | CraftPix | City_Tileset tile 181 (outline recoloured) |
| `city_182` | 16×16 | 0,0 | CraftPix | City_Tileset tile 182 (outline recoloured) |
| `city_183` | 16×16 | 0,0 | CraftPix | City_Tileset tile 183 (outline recoloured) |
| `city_186` | 16×16 | 0,0 | CraftPix | City_Tileset tile 186 (outline recoloured) |
| `city_191` | 16×16 | 0,0 | CraftPix | City_Tileset tile 191 (outline recoloured) |
| `city_192` | 16×16 | 0,0 | CraftPix | City_Tileset tile 192 (outline recoloured) |
| `city_199` | 16×16 | 0,0 | CraftPix | City_Tileset tile 199 (outline recoloured) |
| `city_202` | 16×16 | 0,0 | CraftPix | City_Tileset tile 202 (outline recoloured) |
| `city_203` | 16×16 | 0,0 | CraftPix | City_Tileset tile 203 (outline recoloured) |
| `city_204` | 16×16 | 0,0 | CraftPix | City_Tileset tile 204 (outline recoloured) |
| `city_205` | 16×16 | 0,0 | CraftPix | City_Tileset tile 205 (outline recoloured) |
| `city_208` | 16×16 | 0,0 | CraftPix | City_Tileset tile 208 (outline recoloured) |
| `city_209` | 16×16 | 0,0 | CraftPix | City_Tileset tile 209 (outline recoloured) |
| `city_210` | 16×16 | 0,0 | CraftPix | City_Tileset tile 210 (outline recoloured) |
| `city_211` | 16×16 | 0,0 | CraftPix | City_Tileset tile 211 (outline recoloured) |
| `city_212` | 16×16 | 0,0 | CraftPix | City_Tileset tile 212 (outline recoloured) |
| `city_213` | 16×16 | 0,0 | CraftPix | City_Tileset tile 213 (outline recoloured) |
| `city_214` | 16×16 | 0,0 | CraftPix | City_Tileset tile 214 (outline recoloured) |
| `city_215` | 16×16 | 0,0 | CraftPix | City_Tileset tile 215 (outline recoloured) |
| `city_216` | 16×16 | 0,0 | CraftPix | City_Tileset tile 216 (outline recoloured) |
| `city_225` | 16×16 | 0,0 | CraftPix | City_Tileset tile 225 (outline recoloured) |
| `city_226` | 16×16 | 0,0 | CraftPix | City_Tileset tile 226 (outline recoloured) |
| `city_227` | 16×16 | 0,0 | CraftPix | City_Tileset tile 227 (outline recoloured) |
| `city_228` | 16×16 | 0,0 | CraftPix | City_Tileset tile 228 (outline recoloured) |
| `city_230` | 16×16 | 0,0 | CraftPix | City_Tileset tile 230 (outline recoloured) |
| `city_231` | 16×16 | 0,0 | CraftPix | City_Tileset tile 231 (outline recoloured) |
| `city_232` | 16×16 | 0,0 | CraftPix | City_Tileset tile 232 (outline recoloured) |
| `city_233` | 16×16 | 0,0 | CraftPix | City_Tileset tile 233 (outline recoloured) |
| `city_234` | 16×16 | 0,0 | CraftPix | City_Tileset tile 234 (outline recoloured) |
| `city_235` | 16×16 | 0,0 | CraftPix | City_Tileset tile 235 (outline recoloured) |
| `city_236` | 16×16 | 0,0 | CraftPix | City_Tileset tile 236 (outline recoloured) |
| `city_237` | 16×16 | 0,0 | CraftPix | City_Tileset tile 237 (outline recoloured) |
| `city_238` | 16×16 | 0,0 | CraftPix | City_Tileset tile 238 (outline recoloured) |
| `city_239` | 16×16 | 0,0 | CraftPix | City_Tileset tile 239 (outline recoloured) |
| `city_240` | 16×16 | 0,0 | CraftPix | City_Tileset tile 240 (outline recoloured) |
| `city_243` | 16×16 | 0,0 | CraftPix | City_Tileset tile 243 (outline recoloured) |
| `city_244` | 16×16 | 0,0 | CraftPix | City_Tileset tile 244 (outline recoloured) |
| `city_245` | 16×16 | 0,0 | CraftPix | City_Tileset tile 245 (outline recoloured) |
| `city_247` | 16×16 | 0,0 | CraftPix | City_Tileset tile 247 (outline recoloured) |
| `city_248` | 16×16 | 0,0 | CraftPix | City_Tileset tile 248 (outline recoloured) |
| `city_249` | 16×16 | 0,0 | CraftPix | City_Tileset tile 249 (outline recoloured) |
| `city_250` | 16×16 | 0,0 | CraftPix | City_Tileset tile 250 (outline recoloured) |
| `city_252` | 16×16 | 0,0 | CraftPix | City_Tileset tile 252 (outline recoloured) |
| `city_253` | 16×16 | 0,0 | CraftPix | City_Tileset tile 253 (outline recoloured) |
| `city_254` | 16×16 | 0,0 | CraftPix | City_Tileset tile 254 (outline recoloured) |
| `city_255` | 16×16 | 0,0 | CraftPix | City_Tileset tile 255 (outline recoloured) |
| `city_256` | 16×16 | 0,0 | CraftPix | City_Tileset tile 256 (outline recoloured) |
| `city_257` | 16×16 | 0,0 | CraftPix | City_Tileset tile 257 (outline recoloured) |
| `city_258` | 16×16 | 0,0 | CraftPix | City_Tileset tile 258 (outline recoloured) |
| `city_259` | 16×16 | 0,0 | CraftPix | City_Tileset tile 259 (outline recoloured) |
| `city_260` | 16×16 | 0,0 | CraftPix | City_Tileset tile 260 (outline recoloured) |
| `city_261` | 16×16 | 0,0 | CraftPix | City_Tileset tile 261 (outline recoloured) |
| `city_262` | 16×16 | 0,0 | CraftPix | City_Tileset tile 262 (outline recoloured) |
| `city_265` | 16×16 | 0,0 | CraftPix | City_Tileset tile 265 (outline recoloured) |
| `city_266` | 16×16 | 0,0 | CraftPix | City_Tileset tile 266 (outline recoloured) |
| `city_267` | 16×16 | 0,0 | CraftPix | City_Tileset tile 267 (outline recoloured) |
| `city_269` | 16×16 | 0,0 | CraftPix | City_Tileset tile 269 (outline recoloured) |
| `city_270` | 16×16 | 0,0 | CraftPix | City_Tileset tile 270 (outline recoloured) |
| `city_271` | 16×16 | 0,0 | CraftPix | City_Tileset tile 271 (outline recoloured) |
| `city_272` | 16×16 | 0,0 | CraftPix | City_Tileset tile 272 (outline recoloured) |
| `city_274` | 16×16 | 0,0 | CraftPix | City_Tileset tile 274 (outline recoloured) |
| `city_275` | 16×16 | 0,0 | CraftPix | City_Tileset tile 275 (outline recoloured) |
| `city_276` | 16×16 | 0,0 | CraftPix | City_Tileset tile 276 (outline recoloured) |
| `city_277` | 16×16 | 0,0 | CraftPix | City_Tileset tile 277 (outline recoloured) |
| `city_278` | 16×16 | 0,0 | CraftPix | City_Tileset tile 278 (outline recoloured) |
| `city_279` | 16×16 | 0,0 | CraftPix | City_Tileset tile 279 (outline recoloured) |
| `city_280` | 16×16 | 0,0 | CraftPix | City_Tileset tile 280 (outline recoloured) |
| `city_281` | 16×16 | 0,0 | CraftPix | City_Tileset tile 281 (outline recoloured) |
| `city_282` | 16×16 | 0,0 | CraftPix | City_Tileset tile 282 (outline recoloured) |
| `city_283` | 16×16 | 0,0 | CraftPix | City_Tileset tile 283 (outline recoloured) |
| `city_284` | 16×16 | 0,0 | CraftPix | City_Tileset tile 284 (outline recoloured) |
| `city_287` | 16×16 | 0,0 | CraftPix | City_Tileset tile 287 (outline recoloured) |
| `city_288` | 16×16 | 0,0 | CraftPix | City_Tileset tile 288 (outline recoloured) |
| `city_289` | 16×16 | 0,0 | CraftPix | City_Tileset tile 289 (outline recoloured) |
| `city_291` | 16×16 | 0,0 | CraftPix | City_Tileset tile 291 (outline recoloured) |
| `city_292` | 16×16 | 0,0 | CraftPix | City_Tileset tile 292 (outline recoloured) |
| `city_293` | 16×16 | 0,0 | CraftPix | City_Tileset tile 293 (outline recoloured) |
| `city_294` | 16×16 | 0,0 | CraftPix | City_Tileset tile 294 (outline recoloured) |
| `city_318` | 16×16 | 0,0 | CraftPix | City_Tileset tile 318 (outline recoloured) |
| `city_319` | 16×16 | 0,0 | CraftPix | City_Tileset tile 319 (outline recoloured) |
| `city_320` | 16×16 | 0,0 | CraftPix | City_Tileset tile 320 (outline recoloured) |
| `city_322` | 16×16 | 0,0 | CraftPix | City_Tileset tile 322 (outline recoloured) |
| `city_331` | 16×16 | 0,0 | CraftPix | City_Tileset tile 331 (outline recoloured) |
| `city_332` | 16×16 | 0,0 | CraftPix | City_Tileset tile 332 (outline recoloured) |
| `city_334` | 16×16 | 0,0 | CraftPix | City_Tileset tile 334 (outline recoloured) |
| `city_335` | 16×16 | 0,0 | CraftPix | City_Tileset tile 335 (outline recoloured) |
| `city_338` | 16×16 | 0,0 | CraftPix | City_Tileset tile 338 (outline recoloured) |
| `city_340` | 16×16 | 0,0 | CraftPix | City_Tileset tile 340 (outline recoloured) |
| `city_342` | 16×16 | 0,0 | CraftPix | City_Tileset tile 342 (outline recoloured) |
| `city_343` | 16×16 | 0,0 | CraftPix | City_Tileset tile 343 (outline recoloured) |
| `city_345` | 16×16 | 0,0 | CraftPix | City_Tileset tile 345 (outline recoloured) |
| `city_353` | 16×16 | 0,0 | CraftPix | City_Tileset tile 353 (outline recoloured) |
| `city_354` | 16×16 | 0,0 | CraftPix | City_Tileset tile 354 (outline recoloured) |
| `city_356` | 16×16 | 0,0 | CraftPix | City_Tileset tile 356 (outline recoloured) |
| `city_357` | 16×16 | 0,0 | CraftPix | City_Tileset tile 357 (outline recoloured) |
| `city_359` | 16×16 | 0,0 | CraftPix | City_Tileset tile 359 (outline recoloured) |
| `city_360` | 16×16 | 0,0 | CraftPix | City_Tileset tile 360 (outline recoloured) |
| `city_362` | 16×16 | 0,0 | CraftPix | City_Tileset tile 362 (outline recoloured) |
| `city_363` | 16×16 | 0,0 | CraftPix | City_Tileset tile 363 (outline recoloured) |
| `city_364` | 16×16 | 0,0 | CraftPix | City_Tileset tile 364 (outline recoloured) |
| `city_366` | 16×16 | 0,0 | CraftPix | City_Tileset tile 366 (outline recoloured) |
| `city_48_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 48, Tiled flip 4 (outline recoloured) |
| `city_51_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 51, Tiled flip 4 (outline recoloured) |
| `city_70_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 70, Tiled flip 4 (outline recoloured) |
| `city_72_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 72, Tiled flip 4 (outline recoloured) |
| `city_90_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 90, Tiled flip 4 (outline recoloured) |
| `city_95_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 95, Tiled flip 4 (outline recoloured) |
| `city_99_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 99, Tiled flip 4 (outline recoloured) |
| `city_101_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 101, Tiled flip 4 (outline recoloured) |
| `city_106_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 106, Tiled flip 4 (outline recoloured) |
| `city_107_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 107, Tiled flip 4 (outline recoloured) |
| `city_114_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 114, Tiled flip 4 (outline recoloured) |
| `city_117_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 117, Tiled flip 4 (outline recoloured) |
| `city_125_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 125, Tiled flip 4 (outline recoloured) |
| `city_126_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 126, Tiled flip 4 (outline recoloured) |
| `city_127_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 127, Tiled flip 4 (outline recoloured) |
| `city_128_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 128, Tiled flip 4 (outline recoloured) |
| `city_129_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 129, Tiled flip 4 (outline recoloured) |
| `city_137_f2` | 16×16 | 0,0 | CraftPix | City_Tileset tile 137, Tiled flip 2 (outline recoloured) |
| `city_137_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 137, Tiled flip 4 (outline recoloured) |
| `city_138_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 138, Tiled flip 4 (outline recoloured) |
| `city_139_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 139, Tiled flip 4 (outline recoloured) |
| `city_147_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 147, Tiled flip 4 (outline recoloured) |
| `city_148_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 148, Tiled flip 4 (outline recoloured) |
| `city_149_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 149, Tiled flip 4 (outline recoloured) |
| `city_150_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 150, Tiled flip 4 (outline recoloured) |
| `city_151_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 151, Tiled flip 4 (outline recoloured) |
| `city_159_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 159, Tiled flip 4 (outline recoloured) |
| `city_160_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 160, Tiled flip 4 (outline recoloured) |
| `city_180_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 180, Tiled flip 4 (outline recoloured) |
| `city_202_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 202, Tiled flip 4 (outline recoloured) |
| `city_226_f2` | 16×16 | 0,0 | CraftPix | City_Tileset tile 226, Tiled flip 2 (outline recoloured) |
| `city_226_f3` | 16×16 | 0,0 | CraftPix | City_Tileset tile 226, Tiled flip 3 (outline recoloured) |
| `city_227_f2` | 16×16 | 0,0 | CraftPix | City_Tileset tile 227, Tiled flip 2 (outline recoloured) |
| `city_227_f3` | 16×16 | 0,0 | CraftPix | City_Tileset tile 227, Tiled flip 3 (outline recoloured) |
| `city_231_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 231, Tiled flip 4 (outline recoloured) |
| `city_247_f3` | 16×16 | 0,0 | CraftPix | City_Tileset tile 247, Tiled flip 3 (outline recoloured) |
| `city_248_f2` | 16×16 | 0,0 | CraftPix | City_Tileset tile 248, Tiled flip 2 (outline recoloured) |
| `city_249_f2` | 16×16 | 0,0 | CraftPix | City_Tileset tile 249, Tiled flip 2 (outline recoloured) |
| `city_250_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 250, Tiled flip 4 (outline recoloured) |
| `city_250_f5` | 16×16 | 0,0 | CraftPix | City_Tileset tile 250, Tiled flip 5 (outline recoloured) |
| `city_253_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 253, Tiled flip 4 (outline recoloured) |
| `city_267_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 267, Tiled flip 4 (outline recoloured) |
| `city_269_f3` | 16×16 | 0,0 | CraftPix | City_Tileset tile 269, Tiled flip 3 (outline recoloured) |
| `city_271_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 271, Tiled flip 4 (outline recoloured) |
| `city_272_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 272, Tiled flip 4 (outline recoloured) |
| `city_272_f5` | 16×16 | 0,0 | CraftPix | City_Tileset tile 272, Tiled flip 5 (outline recoloured) |
| `city_274_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 274, Tiled flip 4 (outline recoloured) |
| `city_279_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 279, Tiled flip 4 (outline recoloured) |
| `city_280_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 280, Tiled flip 4 (outline recoloured) |
| `city_293_f2` | 16×16 | 0,0 | CraftPix | City_Tileset tile 293, Tiled flip 2 (outline recoloured) |
| `city_293_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 293, Tiled flip 4 (outline recoloured) |
| `city_334_f1` | 16×16 | 0,0 | CraftPix | City_Tileset tile 334, Tiled flip 1 (outline recoloured) |
| `city_334_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 334, Tiled flip 4 (outline recoloured) |
| `city_335_f1` | 16×16 | 0,0 | CraftPix | City_Tileset tile 335, Tiled flip 1 (outline recoloured) |
| `city_335_f2` | 16×16 | 0,0 | CraftPix | City_Tileset tile 335, Tiled flip 2 (outline recoloured) |
| `city_335_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 335, Tiled flip 4 (outline recoloured) |
| `city_338_f3` | 16×16 | 0,0 | CraftPix | City_Tileset tile 338, Tiled flip 3 (outline recoloured) |
| `city_342_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 342, Tiled flip 4 (outline recoloured) |
| `city_343_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 343, Tiled flip 4 (outline recoloured) |
| `city_345_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 345, Tiled flip 4 (outline recoloured) |
| `city_356_f1` | 16×16 | 0,0 | CraftPix | City_Tileset tile 356, Tiled flip 1 (outline recoloured) |
| `city_356_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 356, Tiled flip 4 (outline recoloured) |
| `city_357_f1` | 16×16 | 0,0 | CraftPix | City_Tileset tile 357, Tiled flip 1 (outline recoloured) |
| `city_357_f2` | 16×16 | 0,0 | CraftPix | City_Tileset tile 357, Tiled flip 2 (outline recoloured) |
| `city_357_f4` | 16×16 | 0,0 | CraftPix | City_Tileset tile 357, Tiled flip 4 (outline recoloured) |
| `city_359_f1` | 16×16 | 0,0 | CraftPix | City_Tileset tile 359, Tiled flip 1 (outline recoloured) |
| `city_359_f3` | 16×16 | 0,0 | CraftPix | City_Tileset tile 359, Tiled flip 3 (outline recoloured) |
| `city_360_f1` | 16×16 | 0,0 | CraftPix | City_Tileset tile 360, Tiled flip 1 (outline recoloured) |
| `city_360_f3` | 16×16 | 0,0 | CraftPix | City_Tileset tile 360, Tiled flip 3 (outline recoloured) |
| `city_366_f2` | 16×16 | 0,0 | CraftPix | City_Tileset tile 366, Tiled flip 2 (outline recoloured) |
| `city_tree_big` | 32×48 | 16,47 | CraftPix | City_Tileset tiles 106..151 (outline recoloured) |
| `city_tree_big_flip` | 32×48 | 15,47 | CraftPix | City_Tileset tiles 106..151 (outline recoloured) mirrored |
| `city_tree` | 28×32 | 14,31 | CraftPix | City_Tileset tiles 126..149 (outline recoloured) |
| `city_tree_flip` | 28×32 | 13,31 | CraftPix | City_Tileset tiles 126..149 (outline recoloured) mirrored |
| `city_tree_small` | 16×27 | 8,26 | CraftPix | City_Tileset tiles 125..147 (outline recoloured) |
| `city_tree_small_flip` | 16×27 | 7,26 | CraftPix | City_Tileset tiles 125..147 (outline recoloured) mirrored |
| `city_bench` | 32×23 | 16,22 | CraftPix | City_Tileset tiles 191..214 (outline recoloured) |
| `city_bench_flip` | 32×23 | 15,22 | CraftPix | City_Tileset tiles 191..214 (outline recoloured) mirrored |
| `city_dumpster` | 46×28 | 23,27 | CraftPix | City_Tileset tiles 232..256 (outline recoloured) |
| `city_fence` | 44×28 | 22,27 | CraftPix | City_Tileset tiles 235..259 (outline recoloured) |
| `city_fence_2` | 44×28 | 22,27 | CraftPix | City_Tileset tiles 238..262 (outline recoloured) |
| `city_hydrant` | 10×16 | 5,15 | CraftPix | City_Tileset tiles 276..276 (outline recoloured) |
| `city_tire` | 14×14 | 7,13 | CraftPix | City_Tileset tiles 277..277 (outline recoloured) |
| `city_flame` | 12×13 | 6,12 | CraftPix | City_Tileset tiles 281..281 (outline recoloured) |
| `city_box` | 12×16 | 6,15 | CraftPix | City_Tileset tiles 275..275 (outline recoloured) |
| `city_box_open` | 16×13 | 8,12 | CraftPix | City_Tileset tiles 253..253 (outline recoloured) |
| `city_bag` | 12×12 | 6,11 | CraftPix | City_Tileset tiles 215..215 (outline recoloured) |
| `city_bag_2` | 13×13 | 6,12 | CraftPix | City_Tileset tiles 216..216 (outline recoloured) |
| `city_barrier` | 32×16 | 16,15 | CraftPix | City_Tileset tiles 279..280 (outline recoloured) |
| `city_sawhorse` | 16×14 | 8,13 | CraftPix | City_Tileset tiles 278..278 (outline recoloured) |
| `city_rock` | 12×12 | 6,11 | CraftPix | City_Tileset tiles 274..274 (outline recoloured) |
| `city_bin` | 7×9 | 3,8 | CraftPix | City_Tileset tiles 209..209 (outline recoloured) |
