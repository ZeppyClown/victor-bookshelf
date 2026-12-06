#!/usr/bin/env python3
"""Pack the town atlas from the Mekai Steampunk City Kit (FREE v1.1) plus original sprites drawn to match it.

    python3 -B tools/pack-atlas.py [--kit /path/to/kit.zip-or-folder]

Writes assets/atlas/town-1.png (<= 2048x2048), assets/atlas/manifest.json, assets/atlas/manifest.js and
docs/ASSETS.md (the id -> source table). Needs Pillow. The kit itself is never copied into the repo: only the trimmed
frames below end up inside town-1.png (licence: CREDITS.md, LICENSE-ASSETS.txt).

Conventions (CONTRACTS §2/§3):
  * anchorX/anchorY = the sprite pixel drawn on the ground point (footprint centre). Derived from the kit's own data:
    building cells 240x480 -> (120, 448); prop cells 176x160 -> (88, 144); flyer cells 384x384 -> (192, 368);
    floor cells 64x64 -> (32, 48); Newsboy 64x64 -> its pivot (32, 53). Then shifted by the trim.
  * Animation frames sit side by side (frame f at x + f*w). Animated sprites get a 1 px transparent margin inside
    each frame so neighbouring frames never bleed when scaled.
  * Building smoke is NOT baked in (the kit animates only chimney smoke on buildings): every building is one clean
    frame and lists its `chimneys` emitter points for the town's own smoke (Agent F). The kit smoke animation itself
    is shipped as `fx_smoke`.
"""
import argparse, hashlib, importlib.util, json, os, sys
from PIL import Image, ImageChops, ImageDraw, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ATLAS_W = 2048
ATLAS_MAX_H = 2048
KIT_ZIP_SHA256 = '589187765073b6a1ff209b25fb3820ea50059d1abffe39db3298220250b9bfd6'


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, file))
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m


DS = load('draw_sprites', 'draw-sprites.py')
K = DS.K

# ------------------------------------------------------------------------------------------------ kit mapping

BUILDINGS = {   # id -> (kit piece, door on the SW face in face space (u0, u1, v0, v1), hinge side)
    'bld_bakery': ('stb_bakery2', (44, 57, 1, 44), 'R'),
    'bld_tenement': ('stb_house3', (8, 26, 1, 44), 'L'),
    'bld_pub': ('stb_pub2', (44, 58, 1, 44), 'R'),
    'bld_factory': ('stb_works2', (10, 52, 0, 53), 'L'),
}
COACH = ('stb_coachhouse2_door_sw_closed', 'stb_coachhouse2_door_sw_open', (12, 48, 0, 50))

PROPS = {       # id -> (kit piece, extra tags)
    'prop_lamp': ('st_gas_lamp', ['street', 'lamp']),
    'prop_tree': ('st_tree', []),
    'prop_bench': ('st_bench_x', []),
    'prop_hedge': ('hedge_0101', []),
    'prop_hedge_0101': ('hedge_0101', []),
    'prop_hedge_1010': ('hedge_1010', []),
    'prop_gwall_0101': ('gwall_0101', []),
    'prop_gwall_1010': ('gwall_1010', []),
    'prop_postbox': ('st_postbox', []),
    'prop_crates': ('st_crates', ['street']),
    'prop_barrels': ('st_barrels', ['street']),
    'prop_bush': ('pk_bush', []),
    'prop_flowerbed': ('pk_flowerbed', []),
    'prop_signal_stop': ('rw_signal_x_stop', []),
    'prop_signal_go': ('rw_signal_x_go', []),
    'prop_windsock': ('dk_windsock', []),
    'veh_carriage_se': ('veh_carriage_se', []),
    'veh_carriage_sw': ('veh_carriage_sw', []),
}
GROUNDS = {'ground_platform': 'rw_platform_edge_sw', 'ground_cobble': 'st_cobble', 'ground_cobble_b': 'st_cobble_b', 'ground_flag': 'st_flag',
           'ground_flag_b': 'st_flag_b', 'ground_lawn': 'st_lawn'}
N, E, S, W = 1, 2, 4, 8
KERB = {N: 'pave_1000_0000', E: 'pave_0100_0000', S: 'pave_0010_0000', W: 'pave_0001_0000'}   # kerb on that side
OPP = {N: S, S: N, E: W, W: E}
RAIL_AXIS = {N: 'rail_1010', S: 'rail_1010', E: 'rail_0101', W: 'rail_0101'}


def tile(kit, piece):
    return kit.frame(piece).crop((0, 32, 64, 64))


def quadrant(x, y):
    if y < 16:
        return W if x < 32 else N
    return S if x < 32 else E


def compose_tile(parts):
    """parts: {side: Image 64x32}; each output pixel comes from the image for the quadrant (side) it lies in."""
    out = Image.new('RGBA', (64, 32)); po = out.load()
    srcs = {k: v.load() for k, v in parts.items()}
    for y in range(32):
        for x in range(64):
            po[x, y] = srcs[quadrant(x, y)][x, y]
    return out


def pavement_tiles(kit):
    """All 16 N/E/S/W masks. The free kit has the plain flagstone tile and the four one-kerb pieces; the other
    masks are assembled per quadrant: a side with a neighbour takes flagstones, a side without one takes the kerb
    from the matching kit kerb piece (so two-kerb, corner and end pieces are made of real kit pixels)."""
    res = {}
    for m in range(16):
        if m == 15:
            res[m] = (tile(kit, 'st_flag'), ['st_flag'])
            continue
        parts, used = {}, []
        for side in (N, E, S, W):
            piece = KERB[OPP[side]] if m & side else KERB[side]   # opposite-kerb piece = plain flags on this side
            parts[side] = tile(kit, piece)
            if piece not in used:
                used.append(piece)
        if m in (7, 11, 13, 14):            # exactly one kerb: the kit piece itself
            only = [s for s in (N, E, S, W) if not m & s][0]
            res[m] = (tile(kit, KERB[only]), [KERB[only]])
        else:
            res[m] = (compose_tile(parts), used)
    return res


def rail_tiles(kit):
    """Straight kit rails for runs and ends; corners/tees/crossing assembled per quadrant from the two straights
    on kit cobbles."""
    straights = {}
    for axis, slope in ((N, -1), (E, 1)):
        piece = RAIL_AXIS[axis]
        original = tile(kit, piece)
        track = original.copy()
        draw = ImageDraw.Draw(track)
        for x in (24, 40):
            y = 16 + slope * (x - 32) // 2
            draw.line((x - 11, y + slope * 5, x + 11, y - slope * 5),
                      fill=(62, 43, 35, 255), width=3)
        for y in range(track.height):
            for x in range(track.width):
                if original.getpixel((x, y)) == (142, 152, 173, 255):
                    track.putpixel((x, y), (203, 213, 224, 255))
        straights[piece] = track
    res = {}
    for m in range(16):
        if m in (5, 1, 4):
            res[m] = (straights[RAIL_AXIS[N]], [RAIL_AXIS[N]])
        elif m in (10, 2, 8, 0):
            res[m] = (straights[RAIL_AXIS[E]], [RAIL_AXIS[E]])
        else:
            parts, used = {}, []
            for side in (N, E, S, W):
                piece = RAIL_AXIS[side] if m & side else 'st_cobble'
                parts[side] = straights[piece] if piece in straights else tile(kit, piece)
                if piece not in used:
                    used.append(piece)
            res[m] = (compose_tile(parts), used)
    return res


def kit_buildings(kit):
    out = {}
    for bid, (piece, door, hinge) in BUILDINGS.items():
        img, ch = K.clean_smoke(kit.frames(piece))
        rect = K.face_rect_to_cell('L', 56, 448, *door)
        opened = img.copy()
        face = K.rectify(opened, 'L', 56, 448)
        DS.open_door(face, *door, hinge=hinge)
        K.shear(face, opened, 'L', 56, 448)
        tags = list(kit.cat[piece]['tags']) + ['building', 'enterable']
        meta = dict(anchor=(120, 448), tags=tags, footprintW=2, footprintH=2, door=rect,
                    chimneys=[{'x': x, 'y': y} for x, y in ch], states={'open': bid + '__open'})
        out[bid] = dict(frames=[img], source='kit', kitPiece=piece, **meta)
        out[bid + '__open'] = dict(frames=[opened], source='kit', kitPiece=piece,
                                   note='kit piece with the door painted open (the free kit has door states only on the coach house)',
                                   **meta)
    closed, opened, door = COACH
    a, ch = K.clean_smoke(kit.frames(closed))
    b, _ = K.clean_smoke(kit.frames(opened))
    rect = K.face_rect_to_cell('L', 56, 448, *door)
    for bid, img, piece in (('bld_coachhouse', a, closed), ('bld_coachhouse__open', b, opened)):
        out[bid] = dict(frames=[img], anchor=(120, 448), tags=list(kit.cat[piece]['tags']) + ['building', 'enterable'],
                        footprintW=2, footprintH=2, door=rect, chimneys=[{'x': x, 'y': y} for x, y in ch],
                        states={'open': 'bld_coachhouse__open'}, source='kit', kitPiece=piece)
    return out


def kit_smoke(kit):
    """fx_smoke: the kit's own chimney smoke animation (stb_house3), smoke pixels only."""
    frames = kit.frames('stb_house3')
    clean, ch = K.clean_smoke(frames)
    out = []
    for f in frames:
        d = ImageChops.difference(f, clean)
        m = Image.new('RGBA', f.size)
        bb = d.getbbox(); pf = f.load(); pm = m.load(); pd = d.load()
        for y in range(bb[1], bb[3]):
            for x in range(bb[0], bb[2]):
                if any(pd[x, y]) and pf[x, y][3]:
                    pm[x, y] = pf[x, y]
        out.append(m)
    return dict(frames=out, anchor=ch[0], frameMs=kit.cat['stb_house3']['ms'], tags=['effect', 'loop'], source='kit',
                kitPiece='stb_house3', note='smoke frames lifted from the kit house; anchor = the chimney pot mouth')


def kit_sprites(kit):
    out = kit_buildings(kit)
    for gid, piece in GROUNDS.items():
        out[gid] = dict(frames=[tile(kit, piece)], anchor=(32, 16), tags=list(kit.cat[piece]['tags']) + ['ground'],
                        source='kit', kitPiece=piece, notrim=True)
    for m, (img, used) in pavement_tiles(kit).items():
        out['pave_%d' % m] = dict(frames=[img], anchor=(32, 16), tags=['pavement'], source='kit', kitPiece='+'.join(used),
                                  notrim=True, note=None if len(used) == 1 else 'assembled per quadrant from kit kerb pieces')
    for m, (img, used) in rail_tiles(kit).items():
        out['rail_%d' % m] = dict(frames=[img], anchor=(32, 16), tags=['rail'], source='kit', kitPiece='+'.join(used),
                                  notrim=True, note=None if len(used) == 1 else 'assembled per quadrant from kit straights + cobbles')
    for pid, (piece, extra) in PROPS.items():
        p = kit.cat[piece]
        frames = kit.frames(piece)
        spr = dict(frames=frames, anchor=(88, 144), frameMs=p['ms'] if p['frames'] > 1 else 0,
                   tags=list(p['tags']) + [t for t in extra if t not in p['tags']], source='kit', kitPiece=piece)
        if not pid.startswith('veh_'):
            spr.update(footprintW=1, footprintH=1)
        out[pid] = spr
    # lamp light point: centre of the lit glass in the kit lamp head (for dusk glows)
    lamp = out['prop_lamp']['frames'][0]; px = lamp.load()
    lit = [(x, y) for y in range(lamp.height) for x in range(lamp.width) if px[x, y][3] and px[x, y][0] > 230 and px[x, y][1] > 180]
    if lit:
        out['prop_lamp']['lights'] = [{'x': sum(p[0] for p in lit) // len(lit), 'y': sum(p[1] for p in lit) // len(lit)}]
    out['prop_signal_stop']['states'] = {'open': 'prop_signal_go'}
    out['prop_signal_go']['states'] = {'open': 'prop_signal_go'}
    # flyers
    p = kit.cat['air_cargo_se']
    out['veh_airship'] = dict(frames=kit.frames('air_cargo_se'), anchor=(192, 368), frameMs=p['ms'], tags=list(p['tags']) + ['vehicle'],
                              source='kit', kitPiece='air_cargo_se',
                              note='anchor = the kit ground point under the ship; the town lifts it by altitudePx')
    # The kit has front and rear views of the same scout. Mirror each for the opposite screen diagonal.
    for facing, mirrored in (('se', 'sw'), ('nw', 'ne')):
        piece = 'air_scout_' + facing
        frames = kit.frames(piece)
        bounds = K.trim(frames)
        anchor = ((bounds[0] + bounds[2]) // 2, bounds[3] + 8)
        for direction in (facing, mirrored):
            views = frames if direction == facing else [ImageOps.mirror(f) for f in frames]
            ax = anchor[0] if direction == facing else frames[0].width - 1 - anchor[0]
            out['veh_airship_' + direction] = dict(
                frames=[f.resize((f.width * 2, f.height * 2), Image.Resampling.NEAREST) for f in views],
                anchor=(ax * 2, anchor[1] * 2), frameMs=kit.cat[piece]['ms'],
                tags=['flyer', 'vehicle'], source='kit', kitPiece=piece,
                note='Scout gasbag enlarged twofold, mirrored where needed for the travel direction')
    sh = kit.frame('air_shadow_small_x'); bb = sh.getbbox()
    out['veh_airship_shadow'] = dict(frames=[sh], anchor=((bb[0] + bb[2]) // 2, (bb[1] + bb[3]) // 2), tags=['shadow'],
                                     source='kit', kitPiece='air_shadow_small_x', note='anchor = centre of the shadow ellipse')
    # The scout has a wider silhouette. Its cast shadow follows the same two isometric axes.
    shadow = sh.crop(bb).resize((156, 78), Image.Resampling.BILINEAR)
    for axis, frame in (('x', shadow), ('y', ImageOps.mirror(shadow))):
        out['veh_airship_shadow_' + axis] = dict(
            frames=[frame], anchor=(78, 39), tags=['shadow'], source='kit',
            kitPiece='air_shadow_small_x', note='Scout shadow along the grid ' + axis + ' axis')
    # newsboy walk, 8 directions, shadow baked in
    dirs, ms, pivot = kit.newsboy('walk', shadow=True)
    for d, frames in dirs.items():
        out['auto_newsboy_' + d] = dict(frames=frames, anchor=pivot, frameMs=ms, tags=['automaton', 'walk', 'npc'],
                                        source='kit', kitPiece='Newsboy walk_%s (1x, with shadow)' % d.upper())
    for coat, colours in {
        'copper': ((180, 100, 60, 255), (108, 52, 40, 255)),
        'blue': ((72, 101, 153, 255), (39, 56, 99, 255)),
    }.items():
        palette = dict(zip(((47, 106, 82, 255), (30, 68, 56, 255)), colours))
        for direction, frames in dirs.items():
            recoloured = []
            for frame in frames:
                variant = frame.copy()
                variant.putdata([palette.get(pixel, pixel) for pixel in frame.getdata()])
                recoloured.append(variant)
            out[f'auto_{coat}_{direction}'] = dict(
                frames=recoloured, anchor=pivot, frameMs=ms, tags=['automaton', 'walk', 'npc'],
                source='kit', kitPiece=f'Newsboy walk_{direction.upper()} ({coat} coat, with shadow)')
    out['fx_smoke'] = kit_smoke(kit)
    return out


# ------------------------------------------------------------------------------------------------ packing

ORDER = None  # filled from the previous manifest so existing ids keep their order


def prepare(spr, bb=None):
    """Trim (union bbox of all frames, never cutting off the anchor; state pairs share one bbox so they keep the same
    size and anchor), pad animated sprites by 1 px, and move every point into sprite pixels."""
    frames = spr['frames']
    if spr.get('notrim'):
        bb = (0, 0, frames[0].width, frames[0].height)
    elif bb is None:
        bb = trim_box(spr)
    pad = 1 if len(frames) > 1 else 0
    w, h = bb[2] - bb[0] + 2 * pad, bb[3] - bb[1] + 2 * pad
    cropped = []
    for f in frames:
        c = Image.new('RGBA', (w, h)); c.alpha_composite(f.crop(bb), (pad, pad)); cropped.append(c)
    dx, dy = pad - bb[0], pad - bb[1]
    spr['img'] = cropped; spr['w'] = w; spr['h'] = h
    spr['ax'] = spr['anchor'][0] + dx; spr['ay'] = spr['anchor'][1] + dy
    if spr.get('door'):
        d = spr['door']; spr['door'] = {'x': d['x'] + dx, 'y': d['y'] + dy, 'w': d['w'], 'h': d['h']}
    for key in ('chimneys', 'lights'):
        if spr.get(key):
            spr[key] = [{'x': p['x'] + dx, 'y': p['y'] + dy} for p in spr[key]]
    return spr


def trim_box(spr):
    bb = K.trim(spr['frames'])
    ax, ay = spr['anchor']
    return (min(bb[0], ax), min(bb[1], ay), max(bb[2], ax + 1), max(bb[3], ay + 1))


def prepare_all(sprites):
    groups = {}
    for sid, s in sprites.items():
        key = (s.get('states') or {}).get('open', sid)
        groups.setdefault(key, []).append(sid)
    for key, ids in groups.items():
        boxes = [trim_box(sprites[i]) for i in ids]
        bb = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
        for i in ids:
            prepare(sprites[i], bb)


def pack(sprites):
    """First-fit decreasing-height shelf packing into a 2048-wide atlas. Each sprite's frames form one strip."""
    items = sorted(sprites.items(), key=lambda kv: (-kv[1]['h'], -kv[1]['w'] * len(kv[1]['img']), kv[0]))
    shelves = []  # [y, height, x_used]
    GAP = 2
    for sid, s in items:
        sw = s['w'] * len(s['img'])
        if sw > ATLAS_W:
            raise SystemExit('%s is wider than the atlas' % sid)
        for sh in shelves:
            if s['h'] <= sh[1] and sh[2] + sw <= ATLAS_W:
                s['x'], s['y'] = sh[2], sh[0]; sh[2] += sw + GAP; break
        else:
            y = shelves[-1][0] + shelves[-1][1] + GAP if shelves else 0
            shelves.append([y, s['h'], sw + GAP]); s['x'], s['y'] = 0, y
    H = shelves[-1][0] + shelves[-1][1]
    if H > ATLAS_MAX_H:
        raise SystemExit('atlas too tall: %d px' % H)
    atlas = Image.new('RGBA', (ATLAS_W, H))
    for sid, s in sprites.items():
        for i, f in enumerate(s['img']):
            atlas.alpha_composite(f, (s['x'] + i * s['w'], s['y']))
    # shrink the width to the used area
    bb = atlas.getbbox()
    atlas = atlas.crop((0, 0, max(s['x'] + s['w'] * len(s['img']) for s in sprites.values()), H))
    return atlas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--kit', default=K.KIT_DEFAULT, help='Steampunk City Kit ZIP or extracted folder')
    ap.add_argument('--out', default=os.path.join(ROOT, 'assets/atlas'))
    args = ap.parse_args()
    kit = K.Kit(args.kit)

    sprites = kit_sprites(kit)
    originals = DS.build(kit, K)
    clash = set(sprites) & set(originals)
    assert not clash, clash
    sprites.update(originals)

    # every id published before must still exist
    old_path = os.path.join(ROOT, 'assets/atlas/manifest.json')
    old_ids = list(json.load(open(old_path))['sprites']) if os.path.exists(old_path) else []
    missing = [i for i in old_ids if i not in sprites]
    if missing:
        raise SystemExit('ids would disappear: %s' % missing)
    order = old_ids + sorted(i for i in sprites if i not in old_ids)

    prepare_all(sprites)
    atlas = pack(sprites)
    os.makedirs(args.out, exist_ok=True)
    atlas_path = os.path.join(args.out, 'town-1.png')
    atlas.save(atlas_path, optimize=True)
    with open(atlas_path, 'rb') as image:
        atlas_version = hashlib.sha256(image.read()).hexdigest()[:12]

    out = {}
    for sid in order:
        s = sprites[sid]
        e = {'x': s['x'], 'y': s['y'], 'w': s['w'], 'h': s['h'], 'anchorX': s['ax'], 'anchorY': s['ay'],
             'frames': len(s['img']), 'frameMs': s.get('frameMs', 0) if len(s['img']) > 1 else 0, 'tags': s['tags']}
        for key in ('footprintW', 'footprintH', 'states', 'door', 'chimneys', 'lights'):
            if s.get(key) is not None and (s.get(key) != [] or key == 'chimneys'):
                e[key] = s[key]
        e['source'] = s['source']
        if s.get('kitPiece'):
            e['kitPiece'] = s['kitPiece']
        if s.get('kitParts'):
            e['kitParts'] = s['kitParts']
        out[sid] = e
    manifest = {'atlas': 'town-1.png?v=' + atlas_version, 'tileW': 64, 'tileH': 32,
                'kit': {'name': 'Steampunk City Kit (FREE) by MEKAI GAMES', 'version': '1.1', 'zipSha256': KIT_ZIP_SHA256,
                        'url': 'https://mekai-games.itch.io/steampunk-city-kit'},
                'sprites': out,
                'autotile': {'pavement': {str(m): 'pave_%d' % m for m in range(16)},
                             'rail': {str(m): 'rail_%d' % m for m in range(16)},
                             'hedge': {str(m): ('prop_hedge_1010' if m in (1, 4, 5) else 'prop_hedge_0101') for m in range(16)},
                             'gwall': {str(m): ('prop_gwall_1010' if m in (1, 4, 5) else 'prop_gwall_0101') for m in range(16)}}}
    text = json.dumps(manifest, indent=1) + '\n'
    open(os.path.join(args.out, 'manifest.json'), 'w').write(text)
    open(os.path.join(args.out, 'manifest.js'), 'w').write('window.ATLAS_MANIFEST = ' + text.rstrip() + ';\n')
    write_docs(sprites, order, atlas.size)
    print('atlas %dx%d, %d sprites (%d kit, %d original)' % (atlas.width, atlas.height, len(out),
          sum(1 for s in sprites.values() if s['source'] == 'kit'), sum(1 for s in sprites.values() if s['source'] == 'original')))


DOC_HEAD = """# Asset inventory

Generated by `tools/pack-atlas.py` (do not edit the table by hand; edit the tools and re-run).

## Source

- **Steampunk City Kit — FREE edition v1.1** by MEKAI GAMES, https://mekai-games.itch.io/steampunk-city-kit
  (downloaded ZIP sha256 `{sha}`). 64 pieces + the Newsboy automaton. Licence: `LICENSE-ASSETS.txt`, credit: `CREDITS.md`.
- The kit ZIP and the unpacked kit are **not** in the repository. Only the trimmed frames listed below are packed
  into `assets/atlas/town-1.png` ({aw}x{ah}).
- Rebuild: `python3 -B tools/pack-atlas.py --kit ../SteampunkCityKit_FREE_v1.1.zip` (Pillow). `tools/draw-sprites.py`
  draws the originals, `tools/kitlib.py` holds the kit geometry helpers.

## Conventions

- `anchorX/anchorY` is the sprite pixel drawn on the ground point (footprint centre, CONTRACTS §2), taken from the
  kit's own data (Tiled tile offsets + collision polygons): buildings (120, 448) in their 240x480 cell, props
  (88, 144) in 176x160, flyers (192, 368) in 384x384, floors (32, 48) in 64x64, Newsboy pivot (32, 53) in 64x64;
  then moved by the trim.
- `source`: `kit` = kit pixels (possibly cropped, assembled per quadrant, or with a door painted open — see the
  note); `original` = new sprite for an id the free kit lacks. Original buildings are assembled from real kit
  storeys (`kitParts`) restacked in face space and recoloured within the kit palette, plus new hand-placed pixels
  (spire, clock, mast, dome, signs); small originals are drawn in the kit palette with its 1 px outline and
  SW-lit / SE-shaded faces.
- Frames dropped: the kit animates building smoke only (6 frames). Buildings ship as one clean frame without the
  baked smoke; `chimneys` gives the emitter points for the town's own smoke, and the kit's smoke animation is
  packed once as `fx_smoke`. The coach house's `closing`/`opening` door states, interiors,
  sewer, gameplay pieces and pickups are not packed (unused by the town).
- Building doors are all on the SW face (screen lower-left), matching `data/town.json` (doors face +y).
- `autotile.pavement`/`autotile.rail` map every N=1/E=2/S=4/W=8 mask. The free kit has only the plain tile and
  the 4 one-kerb pavements and the 2 straight rails; the other masks are assembled per quadrant from those kit
  pixels. `autotile.hedge`/`gwall` map masks to the two straight kit pieces.

## Sprites

| id | source | kit piece / parts | size | frames | note |
|---|---|---|---|---|---|
"""


def write_docs(sprites, order, size):
    rows = []
    for sid in order:
        s = sprites[sid]
        kp = s.get('kitPiece') or ', '.join(s.get('kitParts') or []) or '—'
        fr = len(s['img'])
        rows.append('| `%s` | %s | %s | %dx%d | %s | %s |' % (
            sid, s['source'], kp.replace('|', '/'), s['w'], s['h'],
            '%d @ %d ms' % (fr, s.get('frameMs', 0)) if fr > 1 else '1', (s.get('note') or '').replace('|', '/')))
    text = DOC_HEAD.format(sha=KIT_ZIP_SHA256, aw=size[0], ah=size[1]) + '\n'.join(rows) + '\n'
    open(os.path.join(ROOT, 'docs/ASSETS.md'), 'w').write(text)


if __name__ == '__main__':
    main()
