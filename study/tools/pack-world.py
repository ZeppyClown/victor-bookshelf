#!/usr/bin/env python3
"""Pack the outpost world atlas (assets/atlas/world.png/.json/.js) from the local asset packs.

Run:  /tmp/lv-kit/venv/bin/python -I tools/pack-world.py [--packs /tmp/lv-assets] [--out assets/atlas]

Sources (read-only, never copied into the repo):
  PostApocalypse_AssetPack_v1.1.2   (TheLazyStone)  16 px world, zombies, character + guns, tiles, props
  craftpix-net-free-urban-zombie-survival-pixel-art-minigame-kit (CraftPix) zombies cp1..cp4, 32 px frames,
      character art is ~16 px tall inside the frame, so it is used at scale 1 (no resampling at all).
Original pixel art drawn here (in the Post-Apocalypse palette): campfire, hit_spark, scrap.

Manifest format: docs/CONTRACTS.md §2. Every sprite keeps its id forever (add, never rename).
Extra optional keys: "muzzle": [dx, dy] on bot shoot sprites = muzzle-flash centre relative to the anchor.
"""
import json, os, re, sys, argparse
from PIL import Image, ImageDraw

ap = argparse.ArgumentParser()
ap.add_argument('--packs', default='/tmp/lv-assets')
ap.add_argument('--out', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'atlas'))
ap.add_argument('--sources', help='optional: write id -> source json here (for docs)')
args = ap.parse_args()
PA = os.path.join(args.packs, 'PostApocalypse_AssetPack_v1.1.2') + '/'
CP = os.path.join(args.packs, 'craftpix-net-free-urban-zombie-survival-pixel-art-minigame-kit') + '/'

SPR = {}          # id -> dict(frames=[Image], ms, ax, ay, src, extra)
ORDER = []


def load(path):
    return Image.open(path).convert('RGBA')


def strip(path, n=None, fw=None):
    """Cut a horizontal strip into n equal frames (n parsed from '-SheetN' when omitted)."""
    im = load(path)
    if fw:
        n = im.width // fw
    if n is None:
        m = re.search(r'Sheet(\d+)', os.path.basename(path))
        n = int(m.group(1)) if m else 1
    w = im.width // n
    return [im.crop((i * w, 0, i * w + w, im.height)) for i in range(n)]


def find(prefix, *alts):
    """Case-insensitive lookup of PA file prefix + one of the alternative suffix stems."""
    d, stem = os.path.split(prefix)
    files = os.listdir(d)
    for a in alts:
        want = (stem + a).lower()
        for f in files:
            if f.lower().startswith(want) and f.lower().endswith('.png'):
                return os.path.join(d, f)
    raise FileNotFoundError(prefix + str(alts))


def bottom(img):
    """Lowest opaque row."""
    bb = img.getchannel('A').getbbox()
    return bb[3] - 1 if bb else img.height - 1


def feet_x(img, rows=2):
    """Centre x of opaque pixels in the lowest `rows` rows."""
    a = img.getchannel('A'); b = bottom(img); xs = []
    for y in range(max(0, b - rows + 1), b + 1):
        xs += [x for x in range(img.width) if a.getpixel((x, y)) > 0]
    return (min(xs) + max(xs) + 1) // 2 if xs else img.width // 2


def add(i, frames, ms=0, ax=None, ay=None, src='', **extra):
    assert i not in SPR, i
    w, h = frames[0].size
    assert all(f.size == (w, h) for f in frames), i
    SPR[i] = dict(frames=frames, ms=ms if len(frames) > 1 else 0,
                  ax=w // 2 if ax is None else ax, ay=h - 1 if ay is None else ay, src=src, extra=extra)
    ORDER.append(i)


def alias(i, target):
    SPR[i] = dict(alias=target); ORDER.append(i)


def flip(frames):
    return [f.transpose(Image.FLIP_LEFT_RIGHT) for f in frames]


def add_lr(base, frames, ms, src, ax=None, ay=None, **extra):
    """frames face right; adds base_right and mirrored base_left."""
    w = frames[0].width
    ax = feet_x(frames[0]) if ax is None else ax
    ay = bottom(frames[0]) if ay is None else ay
    add(base + '_right', frames, ms, ax, ay, src, **extra)
    ex = dict(extra)
    if 'muzzle' in ex:
        ex['muzzle'] = [-ex['muzzle'][0], ex['muzzle'][1]]
    add(base + '_left', flip(frames), ms, w - 1 - ax, ay, src + ' (mirrored)', **ex)


def unify(frames):
    """Pad frames of different sizes (bottom-left aligned) to one size."""
    W = max(f.width for f in frames); H = max(f.height for f in frames)
    out = []
    for f in frames:
        c = Image.new('RGBA', (W, H)); c.paste(f, (0, H - f.height)); out.append(c)
    return out


def recolor(img, mapping):
    px = img.load(); img = img.copy(); q = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if a and (r, g, b) in mapping:
                q[x, y] = mapping[(r, g, b)] + (a,)
    return img


def px_art(rows, pal):
    h = len(rows); w = max(len(r) for r in rows)
    im = Image.new('RGBA', (w, h)); p = im.load()
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch in pal:
                p[x, y] = pal[ch]
    return im



# ---------------------------------------------------------------- zombies (Post-Apocalypse) ----------
ZDIR = {'down': 'Down', 'up': 'Up', 'right': 'Side', 'left': 'Side-left'}
ZACT = {'idle': (['Idle'], 160), 'walk': (['Walk', 'walk'], 130), 'attack': (['First-Attack'], 110),
        'death': (['First-Death'], 110)}
for z, folder in [('small', 'Zombie_Small'), ('big', 'Zombie_Big'), ('axe', 'Zombie_Axe')]:
    pre = PA + f'Enemies/{folder}/{folder}_'
    for act, (stems, ms) in ZACT.items():
        for d, D in ZDIR.items():
            dd = D
            if act == 'death' and d in ('down', 'up'):
                dd = 'Side' if d == 'down' else 'Side-left'    # pack has side deaths only
            path = find(pre + dd + '_', *stems)
            fr = strip(path)
            # anchor = feet of frame 0 (standing pose) so death/attack line up with walk
            add(f'zombie_{z}_{act}_{d}', fr, ms, feet_x(fr[0]), bottom(fr[0]),
                os.path.relpath(path, PA) + ('' if dd == D else ' (side death reused)'))

# ---------------------------------------------------------------- zombies (CraftPix, scale 1) ---------
# CraftPix outlines are near-black; remap to the Post-Apocalypse outline purple so both packs sit together
CP_PAL = {(5, 4, 3): (44, 29, 53), (6, 6, 8): (44, 29, 53), (255, 255, 255): (235, 230, 227)}
for k in range(1, 5):
    base = CP + f'Enimies/Enimies_{k}/'
    acts = {'idle': ('Idle.png', 170), 'walk': ('Walk.png', 140), 'attack': ('Attack.png', 120), 'death': ('Dead.png', 220)}
    sets = {a: strip(base + f, fw=32) for a, (f, _) in acts.items()}
    # union bbox over every frame so all actions share one anchor
    bb = None
    for fr in sets.values():
        for f in fr:
            b = f.getchannel('A').getbbox()
            if b:
                bb = b if bb is None else (min(bb[0], b[0]), min(bb[1], b[1]), max(bb[2], b[2]), max(bb[3], b[3]))
    idle0 = sets['idle'][0]
    ax = feet_x(idle0) - bb[0]; ay = bottom(idle0) - bb[1]
    for a, (f, ms) in acts.items():
        fr = [recolor(x.crop(bb), CP_PAL) for x in sets[a]]
        add_lr(f'zombie_cp{k}_{a}', fr, ms, f'craftpix Enimies/Enimies_{k}/{f} (x1, outline recoloured)', ax, ay)
        alias(f'zombie_cp{k}_{a}_down', f'zombie_cp{k}_{a}_right')
        alias(f'zombie_cp{k}_{a}_up', f'zombie_cp{k}_{a}_left')

# ---------------------------------------------------------------- bots (character + gun layers) -------
# Offsets of the gun layer relative to the no-hands body frame's top-left, measured by exact template
# matching against the pack's own "Little Guide_Player.gif" (drawn at 5x). Left = mirror of right
# (the pack's side-left sheets are per-frame mirrors of the side sheets, verified).
CH = PA + 'Character/'
GUN = {  # dir: (body token, idle off, shoot off, fire off, gun in front?)
    'right': ('side', (1, 6), (-2, 7), (13, 6), True),
    'down': ('down', (3, 8), (4, 8), (2, 23), True),
    'up': ('up', (8, -6), (8, -8), (7, -14), False),
}
FIRE = {'right': 'Fire_side', 'down': 'Fire_Down', 'up': 'Fire_Up'}
SHIRT = (67, 115, 91)
BOTS = {
    'gunner': {},                                                    # pack original: green jacket
    'mechanic': {SHIRT: (196, 112, 64), (64, 67, 81): (92, 57, 61)},  # copper overalls, brown trousers
    'scout': {SHIRT: (88, 96, 139), (112, 79, 72): (163, 121, 125)},  # blue jacket, light-brown hair
}


def compose(body, gun, off, front):
    """body/gun frame lists (same length or gun cycles); returns frames + body origin in canvas."""
    n = max(len(body), len(gun))
    bw, bh = body[0].size; gw, gh = gun[0].size
    x0 = min(0, off[0]); y0 = min(0, off[1])
    x1 = max(bw, off[0] + gw); y1 = max(bh, off[1] + gh)
    out = []
    for i in range(n):
        c = Image.new('RGBA', (x1 - x0, y1 - y0))
        b = body[i % len(body)]; g = gun[i % len(gun)]
        layers = [(b, (-x0, -y0)), (g, (off[0] - x0, off[1] - y0))]
        if not front:
            layers.reverse()
        for im, p in layers:
            c.alpha_composite(im, p)
        out.append(c)
    return out, (-x0, -y0)


def bot_frames():
    res = {}
    for d, (tok, o_idle, o_shoot, o_fire, front) in GUN.items():
        body_idle = strip(CH + f'Main/Idle/Character_{tok}_idle_no-hands-Sheet6.png')
        body_run = strip(CH + f'Main/Run/Character_{tok}_run_no-hands-Sheet6.png')
        g_idle = strip(CH + f'Guns/Gun/Gun_{tok}_idle-and-run-Sheet6.png')
        g_shoot = strip(CH + f'Guns/Gun/Gun_{tok}_shoot-Sheet3.png')
        fire = strip(CH + f'Guns/Fire/{FIRE[d]}-Sheet3.png')
        bb = body_idle[0].getchannel('A').getbbox()
        fa = (bb[0] + bb[2]) // 2; fb = bottom(body_idle[0])   # body centre: stable between idle/walk/shoot
        idle, org = compose(body_idle, g_idle, o_idle, front)
        res[(d, 'idle')] = (idle, org[0] + fa, org[1] + fb, None)
        # run body is 17 px tall (1 px taller); bottom-align it with idle => gun 1 px lower in its frame
        rfa = fa; rfb = bottom(body_run[0])   # run sheets have the same frame width as idle
        walk, org = compose(body_run, g_idle, (o_idle[0], o_idle[1] + body_run[0].height - body_idle[0].height), front)
        res[(d, 'walk')] = (walk, org[0] + rfa, org[1] + rfb, None)
        shoot, org = compose(body_idle[:1] * 3, g_shoot, o_shoot, front)
        ax, ay = org[0] + fa, org[1] + fb
        mz = [o_fire[0] + fire[0].width // 2 - fa, o_fire[1] + fire[0].height // 2 - fb]
        res[(d, 'shoot')] = (shoot, ax, ay, mz)
    return res


BF = bot_frames()
MS = {'idle': 170, 'walk': 110, 'shoot': 90}
for bot, cmap in BOTS.items():
    for (d, act), (frames, ax, ay, mz) in BF.items():
        fr = [recolor(f, cmap) for f in frames] if cmap else frames
        src = f'PA Character/Main ({act}) + Guns/Gun' + (' recoloured' if cmap else '')
        ex = {'muzzle': mz} if mz else {}
        if d == 'right':
            add_lr(f'bot_{bot}_{act}', fr, MS[act], src, ax, ay, **ex)
        else:
            add(f'bot_{bot}_{act}_{d}', fr, MS[act], ax, ay, src, **ex)
    # sit (campfire rest): derived from side idle *with hands*, legs tucked: drop the lowest 3 rows and
    # lower the torso by 3 px so the bot sits on a log (place `log_seat` under it), slow breathing (2 frames)
    # torso (all rows above the 2 leg rows) lowered by 2 px, plus a short thigh+shoe drawn forward (original pixels)
    idle = strip(CH + 'Main/Idle/Character_side_idle-Sheet6.png')
    legs = px_art(["..kkkkk", "kpppppsk", ".kkkkkkk"], {'k': (44, 29, 53, 255), 'p': cmap.get((64, 67, 81), (64, 67, 81)) + (255,),
                                                  's': (69, 44, 52, 255)})
    sit = []
    for f in (idle[0], idle[3]):
        f = recolor(f, cmap) if cmap else f
        b = bottom(f); torso = f.crop((0, 0, f.width, b - 1))
        c = Image.new('RGBA', (f.width + 3, f.height))
        c.alpha_composite(legs, (6, f.height - 3)); c.alpha_composite(torso, (0, f.height - torso.height - 1)); sit.append(c)
    add_lr(f'bot_{bot}_sit', sit, 700, 'PA Character_side_idle (derived sit pose)', 6, 15)

# ---------------------------------------------------------------- effects -----------------------------
OUT = (44, 29, 53, 255)
FIRE_C = [(173, 52, 56, 255), (217, 95, 49, 255), (240, 207, 48, 255), (235, 230, 227, 255)]


bullet = load(CH + 'Guns/Bullets/Gun-bullet_Bullet.png')       # 2x1
add('bullet', [bullet], 0, 1, 0, 'PA Guns/Bullets/Gun-bullet_Bullet.png')
add('bullet_v', [bullet.transpose(Image.ROTATE_90)], 0, 0, 1, 'PA Gun-bullet_Bullet.png (rotated)')
for d, f in [('right', 'Fire_side'), ('left', 'Fire_side-left'), ('up', 'Fire_Up'), ('down', 'Fire_Down')]:
    fr = strip(CH + f'Guns/Fire/{f}-Sheet3.png')
    add(f'muzzle_{d}', fr, 50, fr[0].width // 2, fr[0].height // 2, f'PA Guns/Fire/{f}-Sheet3.png')
alias('muzzle', 'muzzle_right')

# hit_spark: original 8x8, 4 frames (a soft yellow-white pop, no blood: calm tone)
SP = {'w': FIRE_C[3], 'y': FIRE_C[2], 'o': FIRE_C[1], 'r': FIRE_C[0]}
spark = [
    ["........", "........", "........", "...yy...", "...yw...", "........", "........", "........"],
    ["........", "...y....", ".y.w..y.", "..wwy...", "..ywwy..", ".o..w...", "......o.", "........"],
    ["..o.....", ".....y..", "y.......", "...o.o..", "..o..o..", ".......y", ".y..o...", "....o..."],
    ["........", ".....r..", "r.......", "........", "........", ".......o", "........", "..r....."],
]
add('hit_spark', [px_art(r, SP) for r in spark], 60, 4, 4, 'original (PA fire palette)')
add('hit_blood', strip(PA + 'Enemies/Shot/shot_1-Sheet3.png'), 70, 3, 3, 'PA Enemies/Shot/shot_1-Sheet3.png')

# crate (task-done supply drop) + alternatives
add('crate', [load(PA + 'Objects/Cardboard_2.png')], src='PA Objects/Cardboard_2.png')
add('crate_ammo', [load(PA + 'Objects/Pickable/Ammo-crate_Green.png')], src='PA Objects/Pickable/Ammo-crate_Green.png')
add('crate_pallet', [load(PA + 'Objects/Pallet_2.png')], src='PA Objects/Pallet_2.png')

# scrap: original 8x8 copper cog + bolt
SCR = {'k': OUT, 'c': (196, 112, 64, 255), 'h': (232, 164, 100, 255), 'd': (122, 66, 48, 255), 'g': (163, 164, 166, 255), 'G': (124, 124, 135, 255)}
add('scrap', [px_art(["..k.k...", ".kckck..", "kchhcck.", ".kcdck..", "kccdcck.", ".kckckkk", "..k.kgGk", "......kk"], SCR)],
    0, 4, 7, 'original (copper cog)')

# campfire: original 16x16, 6 frames (stones + crossed logs + flame), Post-Apocalypse palette
ST = {'k': OUT, 's': (124, 124, 135, 255), 'S': (163, 164, 166, 255), 'd': (71, 64, 89, 255),
      'w': (112, 79, 72, 255), 'W': (163, 121, 125, 255), 'b': (69, 44, 52, 255)}
base = ["................",
        "................",
        "................",
        "................",
        "................",
        "................",
        "................",
        "................",
        "................",
        "...kkk....kkk...",
        "..kWwwk..kwwWk..",
        "..kbwwwkkwwwbk..",
        ".kkkbbwwwwbbkkk.",
        "kSsk.kkbbkk.kSsk",
        "ksdkkSsk.kSskksd",
        ".kk.ksdk.ksdk.kk"]
base_im = px_art(base, ST)
FL = {'r': FIRE_C[0], 'o': FIRE_C[1], 'y': FIRE_C[2], 'w': FIRE_C[3]}
flames = [
    ["......r.........", ".....ro..r......", ".....oy.ro......", "....royyor......", "....oyywyo......", "...royywyor.....", "...oyywwyyo.....", "....oyyyyo......"],
    [".........r......", "......r.ro......", "......oroy......", ".....royyor.....", ".....oywyyo.....", "....royywyor....", "....oyywwyyo....", ".....oyyyyo....."],
    ["........r.......", ".......ro.......", "......roy.r.....", "......oyyro.....", ".....royywo.....", "....royywwyr....", "....oyywwyyo....", ".....oyyyyo....."],
    [".......r........", "......ro........", "......oyr.......", ".....royyo.r....", ".....oywyyro....", "....royywyyo....", "....oyyywwyo....", ".....oyyyyo....."],
    ["......r..r......", "......o.ro......", ".....royoy......", ".....oyyyor.....", "....royywyo.....", "....oyywwyor....", "....oyywwyyo....", ".....oyyyyo....."],
    [".........r......", "........ro......", ".....r.roy......", ".....oroyyr.....", "....royywyo.....", "....oyywwyyr....", "....oyywwyyo....", ".....oyyyyo....."],
]
camp = []
for fl in flames:
    c = Image.new('RGBA', (16, 16)); c.alpha_composite(base_im)
    c.alpha_composite(px_art([r for r in fl], FL), (0, 4)); camp.append(c)
add('campfire', camp, 120, 8, 15, 'original (PA palette)')
emb = Image.new('RGBA', (16, 16)); emb.alpha_composite(base_im)
emb.alpha_composite(px_art(["......rr..", ".....roor.", "....rr.rr."], FL), (2, 10))
add('campfire_embers', [emb], 0, 8, 15, 'original (PA palette)')

# ---------------------------------------------------------------- ground tiles (16x16, anchor 0,0) ----
def tile(ts, c, r):
    return load(PA + f'Tiles/Background_{ts}_TileSet.png').crop((c * 16, r * 16, c * 16 + 16, r * 16 + 16))


def add_tile(i, im, src):
    add(i, [im], 0, 0, 0, src)


g = tile('Green', 5, 0)
for k, t in enumerate([g, g.transpose(Image.FLIP_LEFT_RIGHT), g.transpose(Image.FLIP_TOP_BOTTOM), g.transpose(Image.ROTATE_180)]):
    add_tile(f'ground_grass_{k + 1}', t, 'PA Tiles/Background_Green_TileSet (5,0)' + ('' if k == 0 else ' flipped'))
for ts, name in [('Dark-Green', 'ground_grass_dark'), ('Bleak-Yellow', 'ground_dry')]:
    g2 = tile(ts, 5, 0)
    add_tile(name + '_1', g2, f'PA Tiles/Background_{ts}_TileSet (5,0)')
    add_tile(name + '_2', g2.transpose(Image.FLIP_LEFT_RIGHT), f'PA Tiles/Background_{ts}_TileSet (5,0) flipped')
d = tile('Green', 15, 1)
add_tile('ground_dirt_1', d, 'PA Tiles/Background_Green_TileSet (15,1)')
add_tile('ground_dirt_2', d.transpose(Image.FLIP_LEFT_RIGHT), 'PA Tiles/Background_Green_TileSet (15,1) flipped')
for nm, (c, r) in {'light': (5, 1), 'flowers': (3, 1), 'tuft_1': (3, 2), 'tuft_2': (4, 2), 'pebbles': (3, 0)}.items():
    add_tile(f'ground_grass_{nm}', tile('Green', c, r), f'PA Tiles/Background_Green_TileSet ({c},{r})')
NINE = ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br']
for nm, (c0, r0) in {'dirt': (14, 0), 'cobble': (0, 0)}.items():
    for k, part in enumerate(NINE):
        c, r = c0 + k % 3, r0 + k // 3
        add_tile(f'ground_{nm}_{part}', tile('Green', c, r), f'PA Tiles/Background_Green_TileSet ({c},{r})')

# ---------------------------------------------------------------- walls (16x16 cells, anchor 8,15) ----
def cell(im, x, y=None, w=16, h=16):
    c = Image.new('RGBA', (w, h)); c.paste(im, (x, h - im.height if y is None else y)); return c


for pre, kind, folder in [('wall', 'Wooden-wall', 'Wooden'), ('wallr', 'Reinforced_wooden-wall', 'Reinforced')]:
    P = PA + f'Objects/Buildable/{folder}/{kind}_'
    parts = {  # id suffix: (file, x offset in 16 px cell)
        'h': ('Horizontal', 0), 'v': ('Vertical', 4), 'corner_tl': ('Left-side_Right&Down-connect', 4),
        'corner_tr': ('Right-side_Left&Down-connect', 0), 'corner_bl': ('Left-side_Right&Up-connect', 4),
        'corner_br': ('Right-side_Left&Up-connect', 0), 't_down': ('Middle_Right&Left&Down-connect', 0),
        'v_gate': ('Vertical_For-gate', 4)}
    for s, (f, x) in parts.items():
        add(f'{pre}_{s}', [cell(load(P + f + '.png'), x)], 0, 8, 15, f'PA Objects/Buildable/{folder}/{kind}_{f}.png')
    g = 'gate' if pre == 'wall' else 'gater'
    add(f'{g}_h', [cell(load(P + 'Gate_Horizontal.png'), 0)], 0, 8, 15, f'PA {folder} Gate_Horizontal')
    add(f'{g}_v', [cell(load(P + 'Gate_Vertical.png'), 6, None, 16, 24)], 0, 8, 23, f'PA {folder} Gate_Vertical')
    an = folder + ('/Animations/' if folder == 'Wooden' else '/Animation/')
    anim = 'Wooden-wall' if folder == 'Wooden' else 'Reinforced-wooden-wall'
    op = strip(PA + f'Objects/Buildable/{an}{anim}_Gates-openingH_closingV-Sheet7.png')
    add(f'{g}_h_opening', op, 90, 8, 24, f'PA {folder} Gates-openingH (play reversed to close)')

# ---------------------------------------------------------------- nature / props / ruins --------------
N = PA + 'Objects/Nature/'
NF = N + 'Flowers_Mashrooms_Other-nature-stuff/'
props = {
    'tree_spruce': N + 'Green/Tree_1_Spruce_Green.png', 'tree_spruce_sparse': N + 'Green/Tree_2_Spruce-Sparse_Green.png',
    'tree_pine': N + 'Green/Tree_6_Pine_Big_Green.png', 'tree_oak': N + 'Green/Tree_3_Normal_Green.png',
    'tree_oak_small': N + 'Green/Tree_10_Small-oak_Green.png', 'tree_oak_wide': N + 'Green/Tree_9_Small-oak_Green.png',
    'tree_birch': N + 'Green/Tree_8_Birch_Green.png', 'tree_birch_wide': N + 'Green/Tree_7_Birch_Green.png',
    'tree_big': N + 'Green/Tree_5_Big_Green.png', 'tree_dry': NF + 'Tree_4_Dry_Green.png',
    'log_seat': NF + 'Tree-trunk_1_Green.png', 'log_grass': N + 'Green/Tree-trunk_2_grass_Green.png',
    'bush_1': N + 'Green/Bush_1_Green.png', 'bush_2': N + 'Green/Bush_2_Green.png',
    'grass_1': N + 'Green/Grass_3_Green.png', 'grass_2': N + 'Green/Grass_4_Green.png', 'grass_3': N + 'Green/Grass_5_Green.png',
    'grass_small': N + 'Green/Grass_2_Green.png',
    'flower_1': NF + 'Flowers_1_yellow.png', 'flower_2': NF + 'Flowers_2_purple.png', 'flower_3': NF + 'Flowers_3_red.png',
    'flower_4': NF + 'Flowers_1_blue.png', 'flower_single': NF + 'Flower_2_yellow.png',
    'mushroom': NF + 'Mushrooms_2_Red.png', 'stump': NF + 'Stump_2_Mushrooms.png', 'stump_plain': NF + 'Stump_1.png',
    'stick': NF + 'Stick_leaves.png',
    'rock_1': NF + 'Rocks/Rock_7.png', 'rock_2': NF + 'Rocks/Rock_6.png', 'rock_3': NF + 'Rocks/Rock_1.png',
    'rock_grass': N + 'Green/Rocks/Rock-grass.png',
    'barrel_1': PA + 'Objects/Barrel_blue_1.png', 'barrel_2': PA + 'Objects/Barrel_red_1.png',
    'barrel_rust': PA + 'Objects/Barrel_rust_red_1.png', 'barrel_lying': PA + 'Objects/Barrel_rust_blue_2.png',
    'tire': PA + 'Objects/Tire_2_Grass_Green.png', 'tires': PA + 'Objects/2-Tires_Grass_Green.png',
    'pallet': PA + 'Objects/Pallet_1.png', 'cardboard': PA + 'Objects/Cardboard_1.png',
    'trash_bag': PA + 'Objects/Trash-bag_1.png', 'iron_beam': PA + 'Objects/Iron-beam.png',
    'metal_plates': PA + 'Objects/Metal-Plates.png', 'traffic_cone': PA + 'Objects/Traffic-cone.png',
    'ruin_bricks': PA + 'Objects/Buildings/Brick-wall_1_Lying.png', 'ruin_bricks_small': PA + 'Objects/Buildings/Brick-wall_2_Lying.png',
    'ruin_debris': PA + 'Objects/Gray-brick_Debris.png', 'ruin_brick': PA + 'Objects/Gray-brick.png',
    'container_h': PA + 'Objects/Container/Container_4_Gray_Horizontal_Overgrown_Green.png',
    'container_v': PA + 'Objects/Container/Container_2_Gray_Vertical_Overgrown_Green.png',
    'container_red_h': PA + 'Objects/Container/Container_8_Red_Horizontal_Overgrown_Green.png',
}
for i, p in props.items():
    im = load(p)
    bb = im.getchannel('A').getbbox(); im = im.crop(bb)
    add(i, [im], 0, im.width // 2, im.height - 1, os.path.relpath(p, PA).join(['PA ', '']))
# ruined brick walls: 16x16 tiles from Tiles/Brick-Wall_TileSet (broken tops), anchor bottom-centre
for i, (c, r) in {'ruin_wall': (1, 0), 'ruin_corner': (3, 0), 'ruin_wall_2': (2, 0), 'ruin_wall_moss': (4, 0),
                  'ruin_wall_full': (0, 0), 'ruin_wall_low': (3, 2)}.items():
    im = load(PA + 'Tiles/Brick-Wall_TileSet.png').crop((c * 16, r * 16, c * 16 + 16, r * 16 + 16))
    add(i, [im], 0, 8, 15, f'PA Tiles/Brick-Wall_TileSet ({c},{r})')

# ---------------------------------------------------------------- city (CraftPix City_Tileset, scale 1) ----
# 16 px tiles, 22 columns, 374 tiles (City_Tileset/PSD/Tile.png, Tiled tileset Tiled/Tile.tsx). Outlines are the same
# near-black as the CraftPix zombies: remapped to the Post-Apocalypse outline purple so streets, crew and zombies
# sit together. Nothing else is recoloured.
#   city_<n>          tile n (0-based Tiled index = gid - 1), 16x16, anchor 0,0 (draw at tile top-left)
#   city_<n>_f<k>     tile n with Tiled flip flags k (4 = flip H, 2 = flip V, 1 = diagonal; applied D, then H, then V)
#                     packed for every flipped tile the kit's sample map uses, plus CITY_FLIPS below
#   city_<prop>       composed multi-tile props for y-sorting, anchor = feet (bottom centre of the opaque area)
CITY = CP + 'City_Tileset/PSD/Tile.png'
CITY_TMX = next((os.path.join(CP, 'Tiled', f) for f in sorted(os.listdir(CP + 'Tiled')) if f.endswith('.tmx')), None)
CITY_PAL = {(5, 4, 3): (44, 29, 53), (6, 6, 8): (44, 29, 53), (1, 1, 0): (44, 29, 53)}
CITY_FLIPS = {(139, 4), (202, 4), (180, 4), (114, 4), (117, 4), (48, 4), (51, 4), (70, 4), (95, 4), (359, 3), (360, 3),
              (366, 2), (343, 4), (345, 4), (359, 1), (360, 1)}
city_im = recolor(load(CITY), CITY_PAL)


def city_tile(n, f=0):
    t = city_im.crop((n % 22 * 16, n // 22 * 16, n % 22 * 16 + 16, n // 22 * 16 + 16))
    if f & 1:
        t = t.transpose(Image.TRANSPOSE)
    if f & 4:
        t = t.transpose(Image.FLIP_LEFT_RIGHT)
    if f & 2:
        t = t.transpose(Image.FLIP_TOP_BOTTOM)
    return t


for n in range(374):
    t = city_tile(n)
    if t.getchannel('A').getbbox():
        add_tile(f'city_{n}', t, f'CraftPix City_Tileset tile {n} (outline recoloured)')
flips = set(CITY_FLIPS)
if CITY_TMX:
    for data in re.findall(r'<data encoding="csv">([^<]+)</data>', open(CITY_TMX, encoding='utf8').read()):
        for v in (int(x) for x in data.replace('\n', '').split(',') if x.strip()):
            if v >> 29:
                flips.add(((v & 0x1fffffff) - 1, v >> 29))
for n, f in sorted(flips):
    add_tile(f'city_{n}_f{f}', city_tile(n, f), f'CraftPix City_Tileset tile {n}, Tiled flip {f} (outline recoloured)')

CITY_PROPS = {  # id: (col, row, w, h) in tiles on the city tileset
    'city_tree_big': (18, 4, 2, 3), 'city_tree': (16, 5, 2, 2), 'city_tree_small': (15, 5, 1, 2),
    'city_bench': (15, 8, 2, 2), 'city_dumpster': (12, 10, 3, 2), 'city_fence': (15, 10, 3, 2),
    'city_fence_2': (18, 10, 3, 2), 'city_hydrant': (12, 12, 1, 1), 'city_tire': (13, 12, 1, 1),
    'city_flame': (17, 12, 1, 1), 'city_box': (11, 12, 1, 1), 'city_box_open': (11, 11, 1, 1),
    'city_bag': (17, 9, 1, 1), 'city_bag_2': (18, 9, 1, 1), 'city_barrier': (15, 12, 2, 1),
    'city_sawhorse': (14, 12, 1, 1), 'city_rock': (10, 12, 1, 1), 'city_bin': (11, 9, 1, 1)}
for i, (c, r, w, h) in CITY_PROPS.items():
    im = city_im.crop((c * 16, r * 16, (c + w) * 16, (r + h) * 16))
    bb = im.getchannel('A').getbbox(); im = im.crop(bb)
    src = f'CraftPix City_Tileset tiles {r * 22 + c}..{(r + h - 1) * 22 + c + w - 1} (outline recoloured)'
    add(i, [im], 0, im.width // 2, im.height - 1, src)
    if i.startswith(('city_tree', 'city_bench')):
        add(i + '_flip', [im.transpose(Image.FLIP_LEFT_RIGHT)], 0, im.width - 1 - im.width // 2, im.height - 1, src + ' mirrored')


# ---------------------------------------------------------------- pack + write -----------------------
def pack(width):
    real = [i for i in ORDER if 'alias' not in SPR[i]]
    items = sorted(real, key=lambda i: (-SPR[i]['frames'][0].height, i))
    x = y = rowh = 0; pos = {}
    for i in items:
        s = SPR[i]; w = s['frames'][0].width * len(s['frames']); h = s['frames'][0].height
        if x + w > width:
            x = 0; y += rowh + 1; rowh = 0
        pos[i] = (x, y); x += w + 1; rowh = max(rowh, h)
    return pos, y + rowh


pos, H = pack(1024)
W = 1024
assert H <= 2048, H
sheet = Image.new('RGBA', (W, H))
man = {'image': 'world.png', 'tile': 16, 'sprites': {}}
for i in ORDER:
    s = SPR[i]
    if 'alias' in s:
        continue
    x, y = pos[i]
    for k, f in enumerate(s['frames']):
        sheet.paste(f, (x + k * f.width, y))
    e = {'x': x, 'y': y, 'w': s['frames'][0].width, 'h': s['frames'][0].height, 'frames': len(s['frames']),
         'frameMs': s['ms'], 'ax': s['ax'], 'ay': s['ay']}
    e.update(s['extra'])
    man['sprites'][i] = e
for i in ORDER:
    if 'alias' in SPR[i]:
        man['sprites'][i] = dict(man['sprites'][SPR[i]['alias']])
os.makedirs(args.out, exist_ok=True)
sheet.save(os.path.join(args.out, 'world.png'), optimize=True)
body = json.dumps(man, separators=(',', ':'))
body = body.replace('},"', '},\n"')
open(os.path.join(args.out, 'world.json'), 'w').write(body + '\n')
open(os.path.join(args.out, 'world.js'), 'w').write('window.STUDY_ATLAS_WORLD = ' + body + ';\n')
if args.sources:
    json.dump({i: (SPR[i].get('src') or 'alias of ' + SPR[i]['alias']) for i in ORDER}, open(args.sources, 'w'), indent=1)
print(f'{len(man["sprites"])} sprites, atlas {W}x{H}')
