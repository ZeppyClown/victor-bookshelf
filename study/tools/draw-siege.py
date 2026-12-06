#!/usr/bin/env python3
"""Draw the siege atlas (towers, walls, gates, projectiles, effects) for Outpost v0.2.

Original isometric pixel art, drawn in code to sit beside the Mekai Steampunk City Kit
(64x32 tile, 1 px dark outline, light from the top-left, brass/copper/brick/soot palette).

    /tmp/lv-kit/venv/bin/python -I tools/draw-siege.py [--stub] [--sheet /tmp/sheet.png]

Writes assets/atlas/siege.png, siege.json, siege.js (window.STUDY_ATLAS_SIEGE).
"""
import json, math, os, random, sys
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'assets', 'atlas')
WORLD = os.path.join(ROOT, 'assets', 'atlas', 'world.png')
WORLD_JSON = os.path.join(ROOT, 'assets', 'atlas', 'world.json')

# ---------------------------------------------------------------- palette (sampled from the kit atlas)
def hx(s, a=255):
    s = s.lstrip('#')
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), a)

P = {
    'ol': hx('#181121'), 'ol2': hx('#2e2028'),
    # stone (kit pale sandstone)
    'st0': hx('#fbeac0'), 'st1': hx('#d9bf8f'), 'st2': hx('#d0b890'), 'st3': hx('#b0a48e'),
    'st4': hx('#a99a88'), 'st5': hx('#7e7468'), 'st6': hx('#4f4650'),
    # brick
    'br1': hx('#a04a36'), 'br2': hx('#9c3438'), 'br3': hx('#94483a'), 'br4': hx('#6c3428'),
    'br5': hx('#5e2c2c'), 'br6': hx('#4e3436'),
    # wood
    'wd1': hx('#ac8e60'), 'wd2': hx('#947c64'), 'wd3': hx('#7e5034'), 'wd4': hx('#6b4a26'),
    'wd5': hx('#4c2e26'), 'wd6': hx('#3e2b23'),
    # brass
    'bs0': hx('#fff4d6'), 'bs1': hx('#e8c46a'), 'bs2': hx('#b38339'), 'bs3': hx('#795830'),
    'bs4': hx('#6b4a26'), 'bs5': hx('#4c3524'),
    # copper
    'cu0': hx('#ec9e64'), 'cu1': hx('#b4643c'), 'cu2': hx('#94483a'), 'cu3': hx('#7e5034'),
    'cu4': hx('#4c2e26'),
    # iron / slate / soot
    'ir0': hx('#cbd5e0'), 'ir1': hx('#8e98ad'), 'ir2': hx('#525a74'), 'ir3': hx('#48506a'),
    'ir4': hx('#2f3348'), 'ir5': hx('#2a3040'), 'ir6': hx('#1f2234'),
    'sl1': hx('#465063'), 'sl2': hx('#26364a'),
    # glow
    'gl0': hx('#fff4d6'), 'gl1': hx('#ffe58a'), 'gl2': hx('#ffa040'), 'gl3': hx('#ff8a3c'),
    # tesla blue (glass + arcs)
    'tz0': hx('#ffffff'), 'tz1': hx('#cbe9ff'), 'tz2': hx('#7fc4ff'), 'tz3': hx('#486599'),
    'tz4': hx('#305080'),
    # green trim (kit pub green), red trim
    'gn1': hx('#2f6a52'), 'gn2': hx('#1e4438'),
    'sm0': hx('#dfe6e6'), 'sm1': hx('#d2cbbf'), 'sm2': hx('#a49c92'), 'sm3': hx('#75696b'),
    'sm4': hx('#4f4650'),
    'shadow': (24, 17, 33, 70),
}

TW = 64; TH = 32

# ---------------------------------------------------------------- sprite registry
SPRITES = []          # list of (id, frames[list of Image], meta dict)


def add(sid, frames, ax, ay, frame_ms=0, **extra):
    w, h = frames[0].size
    for f in frames:
        assert f.size == (w, h), sid
    SPRITES.append((sid, frames, dict(ax=ax, ay=ay, frameMs=frame_ms, **extra)))


# ---------------------------------------------------------------- sizes / anchors (stable contract)
TOWER = dict(w=80, h=128, ax=40, ay=112)
WALL = dict(w=64, h=80, ax=32, ay=64)
GATE = dict(w=64, h=96, ax=32, ay=80)
TOWER_TYPES = ['gunner', 'gatling', 'cannon', 'tesla', 'searchlight']
TOWER_FRAMES = {   # idle frames/ms, fire frames/ms
    'gunner': ((6, 170), (3, 90)),
    'gatling': ((2, 600), (4, 60)),
    'cannon': ((2, 700), (6, 90)),
    'tesla': ((4, 160), (4, 70)),
    'searchlight': ((2, 900), (2, 220)),
}
FX = {  # id: (w, h, ax, ay, frames, ms)
    'pj_shell': (10, 10, 5, 5, 2, 80),
    'pj_tracer': (11, 11, 5, 5, 2, 50),
    'fx_arc': (40, 40, 20, 20, 4, 60),
    'fx_arc_bolt': (64, 24, 0, 12, 4, 60),
    'fx_steam': (32, 40, 16, 36, 6, 110),
    'fx_blast': (56, 56, 28, 44, 6, 70),
    'fx_beam': (144, 112, 8, 8, 1, 0),
    'fx_overrun_smoke': (56, 96, 28, 92, 6, 170),
    'fx_spark': (16, 16, 8, 8, 4, 50),
}


def blank(w, h):
    return Image.new('RGBA', (w, h), (0, 0, 0, 0))


# ---------------------------------------------------------------- stub
def stub_frame(w, h, ax, ay, label_col):
    im = blank(w, h)
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, w - 1, h - 1], outline=label_col)
    d.line([ax - 3, ay, ax + 3, ay], fill=(255, 60, 160, 255))
    d.line([ax, ay - 3, ax, ay + 3], fill=(255, 60, 160, 255))
    return im


def build_stub():
    cols = {'tw': P['bs1'], 'wl': P['st2'], 'gt': P['wd2'], 'pj': P['gl2'], 'fx': P['tz2']}
    for t in TOWER_TYPES:
        for lv in (1, 2, 3):
            for act, (n, ms) in zip(('idle', 'fire'), TOWER_FRAMES[t]):
                fr = [stub_frame(TOWER['w'], TOWER['h'], TOWER['ax'], TOWER['ay'], cols['tw']) for _ in range(n)]
                add('tw_%s_l%d_%s' % (t, lv, act), fr, TOWER['ax'], TOWER['ay'], ms, muzzle=[0, -48])
    for ax_ in 'xy':
        for s in ('intact', 'damaged', 'breached'):
            add('wl_%s_%s' % (ax_, s), [stub_frame(WALL['w'], WALL['h'], WALL['ax'], WALL['ay'], cols['wl'])], WALL['ax'], WALL['ay'])
        for s in ('closed', 'damaged', 'breached'):
            add('gt_%s_%s' % (ax_, s), [stub_frame(GATE['w'], GATE['h'], GATE['ax'], GATE['ay'], cols['gt'])], GATE['ax'], GATE['ay'])
    add('wl_corner', [stub_frame(WALL['w'], WALL['h'], WALL['ax'], WALL['ay'], cols['wl'])], WALL['ax'], WALL['ay'])
    for sid, (w, h, ax, ay, n, ms) in FX.items():
        add(sid, [stub_frame(w, h, ax, ay, cols[sid[:2]]) for _ in range(n)], ax, ay, ms)


# ---------------------------------------------------------------- packing + output
def pack(stub=False):
    pad = 1
    maxw = 1024
    rows = []
    x = y = rowh = 0
    place = []
    # sort by height for tidy shelves (keeps ids stable; only positions move)
    order = sorted(SPRITES, key=lambda s: (-s[1][0].size[1], s[0]))
    for sid, frames, meta in order:
        w, h = frames[0].size
        sw = w * len(frames)
        if x + sw > maxw:
            x = 0; y += rowh + pad; rowh = 0
        place.append((sid, frames, meta, x, y))
        x += sw + pad
        rowh = max(rowh, h)
    H = y + rowh
    sheet = blank(maxw, H)
    sprites = {}
    for sid, frames, meta, x, y in place:
        w, h = frames[0].size
        for i, f in enumerate(frames):
            sheet.alpha_composite(f, (x + i * w, y))
        m = dict(x=x, y=y, w=w, h=h, ax=meta['ax'], ay=meta['ay'], anchorX=meta['ax'], anchorY=meta['ay'],
                 frames=len(frames), frameMs=meta['frameMs'])
        for k, v in meta.items():
            if k not in ('ax', 'ay', 'frameMs'):
                m[k] = v
        sprites[sid] = m
    sprites = {k: sprites[k] for k in sorted(sprites)}
    man = {'image': 'siege.png', 'tileW': TW, 'tileH': TH}
    if stub:
        man['stub'] = True
    man['sprites'] = sprites
    return sheet, man


def write(sheet, man, out=OUT):
    os.makedirs(out, exist_ok=True)
    sheet.save(os.path.join(out, 'siege.png'), optimize=True)
    js = json.dumps(man, indent=1)
    with open(os.path.join(out, 'siege.json'), 'w') as f:
        f.write(js + '\n')
    with open(os.path.join(out, 'siege.js'), 'w') as f:
        f.write('window.STUDY_ATLAS_SIEGE = ' + js + ';\n')
    print('siege atlas', sheet.size, len(man['sprites']), 'ids')


# ================================================================= drawing kit
# Iso space: u along grid x, v along grid y, both in 1/16 tile (1 unit = 2 px across, 1 px down);
# z in screen px. A pixel belongs to a surface when its centre maps inside it (the same rule that gives
# the kit's 64x32 diamond), so faces line up with the kit's pavement tiles exactly.

def mix(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(4))


class Layer:
    def __init__(self, w, h, ax, ay):
        self.w, self.h, self.ax, self.ay = w, h, ax, ay
        self.im = blank(w, h)
        self.pix = self.im.load()

    def new(self):
        return Layer(self.w, self.h, self.ax, self.ay)

    def set(self, x, y, c):
        if c is None or not (0 <= x < self.w and 0 <= y < self.h):
            return
        if c[3] >= 255:
            self.pix[x, y] = c
        elif c[3] > 0:
            o = self.pix[x, y]
            if o[3] == 0:
                self.pix[x, y] = c
            else:
                t = c[3] / 255.0
                self.pix[x, y] = (int(o[0] + (c[0] - o[0]) * t), int(o[1] + (c[1] - o[1]) * t),
                                  int(o[2] + (c[2] - o[2]) * t), max(o[3], c[3]))

    def get(self, x, y):
        if 0 <= x < self.w and 0 <= y < self.h:
            return self.pix[x, y]
        return (0, 0, 0, 0)

    def S(self, u, v, z=0):
        return (self.ax + (u - v) * 2, self.ay + (u + v) - z)

    # plane v = v0 (faces +v: the lit, left-hand face); shader fn(u, z)
    def face_v(self, v0, u0, u1, z0, z1, fn):
        xa = self.ax + (u0 - v0) * 2; xb = self.ax + (u1 - v0) * 2
        for X in range(int(math.floor(xa)) - 1, int(math.ceil(xb)) + 1):
            u = (X + 0.5 - self.ax) / 2 + v0
            if not (u0 <= u < u1):
                continue
            g = self.ay + u + v0
            for Y in range(int(math.floor(g - z1)) - 1, int(math.ceil(g - z0)) + 1):
                z = g - (Y + 0.5)
                if z0 <= z < z1:
                    self.set(X, Y, fn(u, z))

    # plane u = u0 (faces +u: the shaded, right-hand face); shader fn(v, z)
    def face_u(self, u0, v0, v1, z0, z1, fn):
        xa = self.ax + (u0 - v1) * 2; xb = self.ax + (u0 - v0) * 2
        for X in range(int(math.floor(xa)) - 1, int(math.ceil(xb)) + 1):
            v = u0 - (X + 0.5 - self.ax) / 2
            if not (v0 <= v < v1):
                continue
            g = self.ay + u0 + v
            for Y in range(int(math.floor(g - z1)) - 1, int(math.ceil(g - z0)) + 1):
                z = g - (Y + 0.5)
                if z0 <= z < z1:
                    self.set(X, Y, fn(v, z))

    # horizontal face at height z; shader fn(u, v)
    def top(self, z, u0, u1, v0, v1, fn):
        xs = [self.S(u, v, z)[0] for u in (u0, u1) for v in (v0, v1)]
        ys = [self.S(u, v, z)[1] for u in (u0, u1) for v in (v0, v1)]
        for X in range(int(min(xs)) - 1, int(max(xs)) + 2):
            a = (X + 0.5 - self.ax) / 2
            for Y in range(int(min(ys)) - 1, int(max(ys)) + 2):
                b = Y + 0.5 - self.ay + z
                u = (a + b) / 2; v = (b - a) / 2
                if u0 <= u < u1 and v0 <= v < v1:
                    self.set(X, Y, fn(u, v))

    def box(self, u0, u1, v0, v1, z0, z1, fl, fr, ft):
        if fl: self.face_v(v1, u0, u1, z0, z1, fl)
        if fr: self.face_u(u1, v0, v1, z0, z1, fr)
        if ft: self.top(z1, u0, u1, v0, v1, ft)

    # vertical cylinder; body fn(xn, z) with xn in [-1, 1] (left..right), top fn(xn, yn)
    def cyl(self, uc, vc, r, z0, z1, fb, ft=None):
        sx, sy = self.S(uc, vc, 0)
        for X in range(int(math.floor(sx - r)) - 1, int(math.ceil(sx + r)) + 1):
            dx = X + 0.5 - sx
            if abs(dx) > r:
                continue
            xn = dx / r
            e = (r / 2.0) * math.sqrt(max(0.0, 1 - xn * xn))
            for Y in range(int(math.floor(sy - z1 - e)) - 1, int(math.ceil(sy - z0 + e)) + 1):
                cy = Y + 0.5
                z = sy + e - cy
                if z0 <= z < z1 and fb:
                    self.set(X, Y, fb(xn, z))
                if ft is not None:
                    yn = (cy - (sy - z1)) / (r / 2.0)
                    if xn * xn + yn * yn <= 1.0:
                        self.set(X, Y, ft(xn, yn))

    def ellipse_top(self, uc, vc, z, r, fn):
        self.cyl(uc, vc, r, z, z, None, fn)

    def paste(self, other):
        self.im.alpha_composite(other.im)
        self.pix = self.im.load()

    def poly(self, pts, col):
        ImageDraw.Draw(self.im).polygon([tuple(p) for p in pts], fill=col)
        self.pix = self.im.load()

    def line(self, pts, col, width=1):
        ImageDraw.Draw(self.im).line([tuple(p) for p in pts], fill=col, width=width)
        self.pix = self.im.load()


def outlined(layer, col=None, diag=False):
    """Copy of layer with a 1 px outline around the silhouette (4-neighbour, like the kit)."""
    col = col or P['ol']
    out = layer.new()
    src = layer.pix
    w, h = layer.w, layer.h
    o = out.pix
    nb = [(1, 0), (-1, 0), (0, 1), (0, -1)] + ([(1, 1), (-1, 1), (1, -1), (-1, -1)] if diag else [])
    for y in range(h):
        for x in range(w):
            if src[x, y][3] > 0:
                continue
            for dx, dy in nb:
                xx, yy = x + dx, y + dy
                if 0 <= xx < w and 0 <= yy < h and src[xx, yy][3] > 128:
                    o[x, y] = col
                    break
    out.im.alpha_composite(layer.im)
    out.pix = out.im.load()
    return out


def part(base, draw, outline=True, col=None):
    """Draw into a fresh layer, outline it, composite onto base."""
    L = base.new()
    draw(L)
    if outline:
        L = outlined(L, col)
    base.paste(L)
    return base


def flip(layer):
    out = layer.new()
    out.im = layer.im.transpose(Image.FLIP_LEFT_RIGHT)
    out.pix = out.im.load()
    return out


def rng(seed):
    return random.Random(seed)


def frac(x):
    return x - math.floor(x)


# ---------------------------------------------------------------- materials (lit face L, shaded face R, top T)
# `lit` swaps for mirrored (y-axis) pieces so light still comes from the top-left.
def mat(lit=True):
    m = {
        'stone': dict(L=(P['st2'], P['st1'], P['st3']), R=(P['st4'], P['st3'], P['st5']), T=(P['st1'], P['st0'], P['st3'])),
        'wood': dict(L=(P['wd2'], P['wd1'], P['wd4']), R=(P['wd3'], P['wd2'], P['wd5']), T=(P['wd1'], P['st1'], P['wd3'])),
        'brass': dict(L=(P['bs2'], P['bs1'], P['bs3']), R=(P['bs3'], P['bs2'], P['bs5']), T=(P['bs1'], P['bs0'], P['bs2'])),
        'iron': dict(L=(P['ir2'], P['ir1'], P['ir4']), R=(P['ir4'], P['ir3'], P['ir6']), T=(P['ir1'], P['ir0'], P['ir2'])),
        'brick': dict(L=(P['br2'], P['br1'], P['br5']), R=(P['br5'], P['br4'], P['br6']), T=(P['br1'], P['cu0'], P['br3'])),
        'copper': dict(L=(P['cu1'], P['cu0'], P['cu3']), R=(P['cu3'], P['cu2'], P['cu4']), T=(P['cu0'], P['bs0'], P['cu1'])),
        'slate': dict(L=(P['ir3'], P['sl1'], P['ir5']), R=(P['ir5'], P['ir4'], P['ir6']), T=(P['sl1'], P['ir2'], P['ir4'])),
    }
    if not lit:
        for k in m:
            m[k] = dict(L=m[k]['R'], R=m[k]['L'], T=m[k]['T'])
    return m


def solid(c):
    return lambda a, b: c


# texture shaders -----------------------------------------------------------
def ashlar(pal, blk=6, row=5, seed=0, top=None, soot=None, cracks=None):
    base, hi, mort = pal
    r = rng(seed)
    tone = {}

    def fn(s, z):
        ri = int(z // row)
        off = (blk // 2) if ri % 2 else 0
        bi = int((s + off + 64) // blk)
        zz = z - ri * row
        ss = (s + off + 64) - bi * blk
        if zz < 1 or ss < 0.5:
            c = mort
        else:
            k = (ri, bi)
            if k not in tone:
                tone[k] = r.random()
            t = tone[k]
            c = base
            if zz >= row - 1 and t > 0.3:
                c = hi
            elif t < 0.18:
                c = mix(base, mort, 0.35)
        if top is not None and z >= top - 1:
            c = hi
        if soot and soot(s, z):
            c = mix(c, P['ol'], 0.45)
        if cracks and (int(s * 2), int(z)) in cracks:
            c = P['ol2']
        return c
    return fn


def planks(pal, width=3, seed=0, bands=(), band_pal=None, rivet_step=4, holes=None, soot=None):
    base, hi, dark = pal
    r = rng(seed)
    tone = {}

    def fn(s, z):
        pi = int((s + 64) // width)
        ps = (s + 64) - pi * width
        if pi not in tone:
            tone[pi] = r.choice([0, 0, 1, 2])
        for (b0, b1) in bands:
            if b0 <= z < b1:
                bb, bh, bd = band_pal
                c = bh if z >= b1 - 1 else (bd if z < b0 + 1 else bb)
                if rivet_step and abs(((s + 64) % rivet_step) - rivet_step / 2) < 0.5 and b0 + 1 <= z < b1 - 1:
                    c = P['bs0'] if band_pal[0] == mat()['brass']['L'][0] else bh
                return c
        if holes and holes(s, z):
            return P['ol']
        if ps < 0.5:
            c = dark
        else:
            c = (base, mix(base, hi, 0.5), mix(base, dark, 0.3))[tone[pi]]
            # wood grain flecks
            if (int(z) * 7 + pi * 13) % 11 == 0:
                c = mix(c, dark, 0.5)
        if soot and soot(s, z):
            c = mix(c, P['ol'], 0.5)
        return c
    return fn


def plate(pal, seam=8, rivets=True, seed=0, soot=None, zrow=10):
    base, hi, dark = pal

    def fn(s, z):
        ss = (s + 64) % seam
        zz = z % zrow
        if ss < 0.5:
            return dark
        if zz < 1:
            return dark
        c = base
        if zz >= zrow - 1:
            c = hi
        if rivets and (abs(ss - 1.25) < 0.5 or abs(ss - (seam - 0.75)) < 0.5) and abs(zz - zrow / 2) < 1 and int(z) % 2 == 0:
            c = P['ir0'] if pal[0] in (P['ir2'], P['ir3']) else hi
        if soot and soot(s, z):
            c = mix(c, P['ol'], 0.45)
        return c
    return fn


def hilite_top(pal):
    base, hi, dark = pal

    def fn(u, v):
        return base
    return fn


def top_edge(pal, u1, v1):
    """top shader: base with a light rim along the two front edges."""
    base, hi, dark = pal

    def fn(u, v):
        if v >= v1 - 0.5 or u >= u1 - 0.5:
            return hi
        return base
    return fn


def cyl_shader(pal, bands=(), band_pal=None, rivets=0, stripes=None):
    """body shader for cylinders: lit left, shaded right, 2 px specular strip."""
    base, hi, dark = pal

    def fn(xn, z):
        p = pal
        for (b0, b1) in bands:
            if b0 <= z < b1:
                p = band_pal
                break
        b, h, d = p
        if stripes and p is pal:
            if int(z) % stripes[0] < stripes[1]:
                b, h, d = stripes[2]
        if xn < -0.55:
            c = h if xn > -0.8 else b
        elif xn < 0.25:
            c = b
        elif xn < 0.7:
            c = mix(b, d, 0.5)
        else:
            c = d
        if rivets and p is band_pal and abs(frac((xn + 1) * rivets) - 0.5) < 0.12:
            c = P['bs0'] if p[0] == P['bs2'] else h
        return c
    return fn


def disc_shader(pal, rim=True):
    base, hi, dark = pal

    def fn(xn, yn):
        rr = xn * xn + yn * yn
        if rim and rr > 0.7:
            return dark if yn > 0 else hi
        if xn < -0.2 and yn < 0:
            return hi
        return base
    return fn


# ---------------------------------------------------------------- shaded round surfaces
# Physical space: u, v in 1/16 tile, z/2 (one tile edge ~ 32 px of height). Light from the top-left
# (kit: tops brightest, +v faces mid, +u faces dark); viewer along (1, 1, 1) physical.
RAMPS = {
    'brass': [P['bs5'], P['bs3'], P['bs2'], P['bs1'], P['bs0']],
    'copper': [P['cu4'], P['cu3'], P['cu1'], P['cu0'], P['bs0']],
    'iron': [P['ir6'], P['ir4'], P['ir2'], P['ir1'], P['ir0']],
    'dark': [P['ir6'], P['ir5'], P['ir4'], P['ir3'], P['ir1']],
    'wood': [P['wd6'], P['wd5'], P['wd3'], P['wd2'], P['wd1']],
    'stone': [P['st6'], P['st5'], P['st3'], P['st2'], P['st1']],
    'glass': [P['tz4'], P['tz3'], P['tz2'], P['tz1'], P['tz0']],
    'brick': [P['br6'], P['br5'], P['br2'], P['br1'], P['cu0']],
    'red': [P['br6'], P['br5'], P['br2'], P['br1'], P['cu0']],
    'green': [P['ol'], P['gn2'], P['gn1'], hx('#46703e'), hx('#66924a')],
    'lamp_off': [P['ir6'], P['sl2'], P['tz4'], P['tz3'], P['tz1']],
    'lamp_on': [P['gl2'], P['gl1'], P['gl0'], P['gl0'], P['tz0']],
}
_LN = (0.25, 0.55, 0.8)
_l = math.sqrt(sum(c * c for c in _LN)); LIGHT = tuple(c / _l for c in _LN)
_h = [LIGHT[i] + 1 / math.sqrt(3) for i in range(3)]; _hl = math.sqrt(sum(c * c for c in _h)); HALF = tuple(c / _hl for c in _h)


def shade_ramp(ramp, n, spec=True):
    d = n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]
    if spec and n[0] * HALF[0] + n[1] * HALF[1] + n[2] * HALF[2] > 0.985:
        return ramp[4]
    if d > 0.78:
        return ramp[3]
    if d > 0.45:
        return ramp[2]
    if d > 0.12:
        return ramp[1]
    return ramp[0]


class Surf:
    """collect surface samples, then paint far-to-near onto a layer."""
    def __init__(self, L):
        self.L = L
        self.s = []

    def pt(self, u, v, zp, n, col):
        # n is a physical normal; skip back faces
        if n is not None and n[0] + n[1] + n[2] < -0.05:
            return
        self.s.append((u + v + zp / 2.0, u, v, zp, col if not callable(col) else col(n)))

    def paint(self):
        self.s.sort(key=lambda t: t[0])
        for _, u, v, zp, c in self.s:
            x, y = self.L.S(u, v, zp)
            self.L.set(int(math.floor(x)), int(math.floor(y)), c)

    # cylinder along an axis ('u' or 'v'), centre in the other axis + z, radius R in units (z radius 2R px)
    def hcyl(self, axis, a0, a1, c, zc, R, ramp, bands=None, caps=True, cap_ramp=None, bore=None):
        da = 0.2
        steps = max(12, int(2 * math.pi * R * 3))
        a = a0
        while a <= a1:
            for i in range(steps):
                th = 2 * math.pi * i / steps
                cv, sz = math.cos(th), math.sin(th)
                rp = ramp
                if bands:
                    for (b0, b1, br) in bands:
                        if b0 <= a < b1:
                            rp = br
                n = (0.0, cv, sz) if axis == 'u' else (cv, 0.0, sz)
                if axis == 'u':
                    self.pt(a, c + R * cv, zc + 2 * R * sz, n, shade_ramp(RAMPS[rp], n))
                else:
                    self.pt(c + R * cv, a, zc + 2 * R * sz, n, shade_ramp(RAMPS[rp], n))
            a += da
        if caps:
            cr = RAMPS[cap_ramp or ramp]
            for end, sgn in ((a1, 1), (a0, -1)):
                n = (sgn, 0.0, 0.0) if axis == 'u' else (0.0, sgn, 0.0)
                rr = 0.0
                while rr <= R:
                    k = max(6, int(2 * math.pi * rr * 3))
                    for i in range(k):
                        th = 2 * math.pi * i / k
                        if bore and rr < bore:
                            col = P['ol']
                        else:
                            col = shade_ramp(cr, n, spec=False)
                            if rr > R - 0.45:
                                col = cr[1] if sgn > 0 else cr[0]
                        if axis == 'u':
                            self.pt(end, c + rr * math.cos(th), zc + 2 * rr * math.sin(th), n, col)
                        else:
                            self.pt(c + rr * math.cos(th), end, zc + 2 * rr * math.sin(th), n, col)
                    rr += 0.25

    def sphere(self, uc, vc, zc, R, ramp, zcut=None, glow=None):
        steps = max(16, int(2 * math.pi * R * 4))
        for j in range(steps // 2 + 1):
            ph = -math.pi / 2 + math.pi * j / (steps // 2)
            for i in range(steps):
                th = 2 * math.pi * i / steps
                n = (math.cos(ph) * math.cos(th), math.cos(ph) * math.sin(th), math.sin(ph))
                z = zc + 2 * R * n[2]
                if zcut is not None and z < zcut:
                    continue
                col = shade_ramp(RAMPS[ramp], n)
                if glow:
                    col = glow(n)
                self.pt(uc + R * n[0], vc + R * n[1], z, n, col)

    # vertical frustum from radius r0 at z0 to r1 at z1 (radii in units)
    def vcyl(self, uc, vc, z0, z1, r0, r1, ramp, bands=None, top=True, stripes=None):
        rmax = max(r0, r1)
        steps = max(16, int(2 * math.pi * rmax * 3))
        z = z0
        slope = (r0 - r1) / max(0.01, (z1 - z0) / 2.0)
        while z <= z1:
            t = (z - z0) / max(0.01, (z1 - z0))
            r = r0 + (r1 - r0) * t
            rp = ramp
            if bands:
                for (b0, b1, br) in bands:
                    if b0 <= z < b1:
                        rp = br
            if stripes and rp == ramp and int(z) % stripes[0] < stripes[1]:
                rp = stripes[2]
            for i in range(steps):
                th = 2 * math.pi * i / steps
                n = (math.cos(th), math.sin(th), slope)
                ln = math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2); n = (n[0] / ln, n[1] / ln, n[2] / ln)
                self.pt(uc + r * math.cos(th), vc + r * math.sin(th), z, n, shade_ramp(RAMPS[rp], n))
            z += 0.5
        if top:
            rr = 0.0
            cr = RAMPS[ramp]
            while rr <= r1:
                k = max(6, int(2 * math.pi * rr * 3))
                for i in range(k):
                    th = 2 * math.pi * i / k
                    col = cr[3] if rr < r1 - 0.5 else cr[2]
                    self.pt(uc + rr * math.cos(th), vc + rr * math.sin(th), z1, (0, 0, 1), col)
                rr += 0.25

    def rod(self, p0, p1, ramp, r=0.0):
        """thin straight rod between two (u, v, z) points: 1 px wide line, shaded by direction."""
        n = int(max(abs(p1[0] - p0[0]) * 2, abs(p1[1] - p0[1]) * 2, abs(p1[2] - p0[2])) * 2) + 2
        for i in range(n + 1):
            t = i / n
            u = p0[0] + (p1[0] - p0[0]) * t; v = p0[1] + (p1[1] - p0[1]) * t; z = p0[2] + (p1[2] - p0[2]) * t
            self.pt(u, v, z, None, RAMPS[ramp][2] if i % 2 == 0 else RAMPS[ramp][2])


def surf_part(L, fn, outline=True):
    def draw(Lx):
        S_ = Surf(Lx)
        fn(S_)
        S_.paint()
    part(L, draw, outline)


def shadow(L, uc, vc, r, alpha=70):
    L.ellipse_top(uc, vc, 0, r, solid((24, 17, 33, alpha)))


def blobs(spots):
    """soot/scorch test: spots = [(s, z, radius)] in face coords (s units, z px); dithered rim."""
    def fn(s, z):
        for (sc, zc, rad) in spots:
            d = math.hypot((s - sc) * 2, z - zc)
            if d < rad - 1.5:
                return True
            if d < rad + 0.5 and (int(s * 2) + int(z)) % 2 == 0:
                return True
        return False
    return fn


def pier(L, m, u0, u1, v0, v1, h, seed=0, cap=True, chipped=False, cracks=None, soot=None, lamp=False):
    def draw(Lp):
        Lp.box(u0, u1, v0, v1, 0, h,
               ashlar(m['stone']['L'], blk=4, row=6, seed=seed, cracks=cracks, soot=soot),
               ashlar(m['stone']['R'], blk=4, row=6, seed=seed + 1, cracks=cracks, soot=soot),
               solid(m['stone']['T'][0]))
        # plinth course at the bottom, slightly proud
        Lp.box(u0 - 0.5, u1 + 0.5, v0 - 0.5, v1 + 0.5, 0, 4, solid(m['stone']['L'][2]), solid(m['stone']['R'][2]), solid(m['stone']['T'][2]))
    part(L, draw)
    if cap:
        def draw_cap(Lc):
            e = 0.5
            if chipped:
                Lc.box(u0 - e, u1 + e, v0 - e, v1 + e, h, h + 3, solid(m['stone']['L'][1]), solid(m['stone']['R'][1]), solid(m['stone']['T'][1]))
                Lc.box(u0, u1 - 1, v0, v1 - 1, h + 3, h + 4, solid(m['brass']['L'][0]), solid(m['brass']['R'][0]), solid(m['brass']['T'][0]))
            else:
                Lc.box(u0 - e, u1 + e, v0 - e, v1 + e, h, h + 3, solid(m['stone']['L'][1]), solid(m['stone']['R'][1]), solid(m['stone']['T'][1]))
                Lc.box(u0, u1, v0, v1, h + 3, h + 5, solid(m['brass']['L'][0]), solid(m['brass']['R'][0]), solid(m['brass']['T'][0]))
                cu = (u0 + u1) / 2.0; cv = (v0 + v1) / 2.0
                Lc.cyl(cu, cv, 2, h + 5, h + 8, cyl_shader(m['brass']['L']), disc_shader(m['brass']['T'], rim=False))
                Lc.cyl(cu, cv, 1, h + 8, h + 10, cyl_shader(m['brass']['L']), solid(P['bs0']))
        part(L, draw_cap)


# ================================================================= walls
WALL_TOP = 30
BANDS = ((13, 16), (23, 26))


def rubble(L, m, seed, area, n=10, planks_n=3):
    """heap of stone/brick chunks and splintered planks on the ground; area = (u0, u1, v0, v1)."""
    r = rng(seed)
    u0, u1, v0, v1 = area
    items = []
    for _ in range(n):
        items.append(('s', r.randint(u0, u1), r.randint(v0, v1), r.choice([1, 1, 2]), r.choice([1, 2, 2, 3]),
                      r.choice(['stone', 'stone', 'brick', 'stone'])))
    for _ in range(planks_n):
        items.append(('p', r.randint(u0, u1), r.randint(v0, v1), r.choice(['u', 'v']), r.choice([3, 4, 5]), 'wood'))
    items.sort(key=lambda it: it[1] + it[2])

    def draw(Lr):
        for it in items:
            if it[0] == 's':
                _, u, v, sz, h, mt = it
                Lr.box(u, u + sz, v, v + sz, 0, h, solid(m[mt]['L'][0]), solid(m[mt]['R'][0]), solid(m[mt]['T'][0]))
            else:
                _, u, v, d, ln, mt = it
                if d == 'u':
                    Lr.box(u, u + ln, v, v + 1, 0, 2, solid(m[mt]['L'][0]), solid(m[mt]['R'][0]), solid(m[mt]['T'][0]))
                else:
                    Lr.box(u, u + 1, v, v + ln, 0, 2, solid(m[mt]['L'][0]), solid(m[mt]['R'][0]), solid(m[mt]['T'][0]))
    part(L, draw)


def wall_piece(state, lit=True):
    m = mat(lit)
    L = Layer(WALL['w'], WALL['h'], WALL['ax'], WALL['ay'])
    r = rng({'intact': 11, 'damaged': 23, 'breached': 37}[state])
    nplank = 7                       # planks fill u = -6 .. 8 (2 units each)
    tops = [WALL_TOP] * nplank
    soot = None
    holes = None
    plinth_tops = [9, 9, 9, 9]
    band_gone = set()
    if state == 'damaged':
        tops = [WALL_TOP, 27, WALL_TOP, 22, 25, WALL_TOP, 28]
        soot = blobs([(1, 20, 7), (-4, 11, 4)])
        holes = lambda s, z: (2.5 <= s < 3.5 and 18 <= z < 21) or (-1.5 <= s < -1 and 20 <= z < 22)
        band_gone = {3}
    elif state == 'breached':
        tops = [24, 15, 11, 10, 11, 14, 20]
        soot = blobs([(1, 13, 10), (6, 20, 5), (-5, 16, 4)])
        plinth_tops = [9, 6, 5, 8]
        band_gone = {1, 2, 3, 4, 5}

    def draw_plinth(Lp):
        for i in range(4):
            a = -8 + i * 4
            t = plinth_tops[i]
            Lp.box(a, a + 4, -3, 3, 0, t,
                   ashlar(m['stone']['L'], blk=6, row=5, seed=3, soot=soot, top=(t if t == 9 else None)),
                   ashlar(m['stone']['R'], blk=6, row=5, seed=4, soot=soot),
                   solid(m['stone']['T'][0] if t == 9 else m['stone']['T'][2]))
    part(L, draw_plinth)

    pier(L, m, -8, -6, -4, 4, 34, seed=5, chipped=(state != 'intact'),
         cracks=({(-21, 20), (-20, 21), (-20, 22), (-19, 23), (-19, 24)} if state != 'intact' else None),
         soot=(blobs([(-7, 22, 5)]) if state == 'breached' else None))

    def draw_planks(Lw):
        for k in range(nplank):
            a = -6 + k * 2
            t = tops[k]
            bands = tuple(bd for bd in BANDS if bd[1] <= t and k not in band_gone) if t >= 16 else ()
            if k in band_gone:
                bands = tuple(bd for bd in BANDS if bd[1] <= t and bd == BANDS[1] and t == WALL_TOP)
            fl = planks(m['wood']['L'], width=2, seed=7, bands=bands, band_pal=m['brass']['L'], rivet_step=4, holes=holes, soot=soot)
            fr = planks(m['wood']['R'], width=2, seed=8, bands=bands, band_pal=m['brass']['R'], rivet_step=0, soot=soot)
            Lw.box(a, a + 2, -2, 2, 9, t, fl, fr, solid(m['wood']['T'][0]))
            if t < WALL_TOP:
                for tp in r.sample([0.25, 0.75, 1.25, 1.75], 2):
                    hgt = r.choice([1, 2, 3])
                    Lw.face_v(2, a + tp - 0.25, a + tp + 0.25, t, t + hgt, solid(m['wood']['L'][1]))
            else:
                Lw.box(a, a + 2, -2.5, 2.5, WALL_TOP, WALL_TOP + 2, solid(m['iron']['L'][0]), solid(m['iron']['R'][0]),
                       top_edge((m['iron']['L'][0], m['iron']['L'][1], None), a + 2 + 9, 2.5))
    part(L, draw_planks)

    if state == 'breached':
        rubble(L, m, 41, (-5, 7, 3, 8), n=16, planks_n=4)
    elif state == 'damaged':
        rubble(L, m, 43, (1, 6, 3, 6), n=4, planks_n=1)
    return L


def corner_piece(lit=True):
    m = mat(lit)
    L = Layer(WALL['w'], WALL['h'], WALL['ax'], WALL['ay'])
    e = 6
    H = 40

    def draw(Lp):
        Lp.box(-e, e, -e, e, 0, H,
               ashlar(m['stone']['L'], blk=4, row=6, seed=9),
               ashlar(m['stone']['R'], blk=4, row=6, seed=10),
               solid(m['stone']['T'][2]))
        Lp.box(-e - 0.5, e + 0.5, -e - 0.5, e + 0.5, 0, 5, solid(m['stone']['L'][2]), solid(m['stone']['R'][2]), None)
        # brick band
        Lp.box(-e, e, -e, e, 18, 26, ashlar(m['brick']['L'], blk=3, row=3, seed=2), ashlar(m['brick']['R'], blk=3, row=3, seed=3), None)
        # slit windows
        Lp.face_v(e, -4, -3, 29, 36, solid(P['ol']))
        Lp.face_v(e, -4, -3, 35, 36, solid(m['stone']['L'][2]))
        Lp.face_u(e, 2, 3, 29, 36, solid(P['ol']))
        # parapet slab
        Lp.box(-e - 1, e + 1, -e - 1, e + 1, H, H + 3, solid(m['stone']['L'][1]), solid(m['stone']['R'][1]), solid(m['stone']['T'][2]))
        # inner floor (seen between merlons)
        Lp.top(H + 3, -e, e, -e, e, solid(m['stone']['R'][2]))
    part(L, draw)

    def merlons(Lm):
        sp = [(-e - 1, -e - 1), (e - 1, -e - 1), (-e - 1, e - 1), (e - 1, e - 1), (-1, e - 1), (e - 1, -1), (-e - 1, -1), (-1, -e - 1)]
        sp.sort(key=lambda t: t[0] + t[1])
        for (u, v) in sp:
            Lm.box(u, u + 2, v, v + 2, H + 3, H + 7, solid(m['stone']['L'][0]), solid(m['stone']['R'][0]), solid(m['stone']['T'][0]))
    part(L, merlons)
    return L


def build_walls():
    for st in ('intact', 'damaged', 'breached'):
        add('wl_x_' + st, [wall_piece(st, True).im], WALL['ax'], WALL['ay'])
        add('wl_y_' + st, [flip(wall_piece(st, False)).im], WALL['ax'], WALL['ay'])
    add('wl_corner', [corner_piece().im], WALL['ax'], WALL['ay'])


# ================================================================= gates
def gate_piece(state, lit=True):
    m = mat(lit)
    L = Layer(GATE['w'], GATE['h'], GATE['ax'], GATE['ay'])
    r = rng({'closed': 5, 'damaged': 6, 'breached': 7}[state])
    PH = 46                       # pier / lintel height
    def zopen(u):
        return 30 + 10 * math.sqrt(max(0.0, 1 - (u / 5.0) ** 2))
    soot = None
    if state == 'damaged':
        soot = blobs([(-1, 16, 6), (2, 30, 4)])
    elif state == 'breached':
        soot = blobs([(-2, 18, 9), (2, 34, 6), (-6, 30, 4)])
    cracks = None
    if state != 'closed':
        cracks = {(x, z) for x, z in [(4, 44), (4, 43), (5, 42), (5, 41), (6, 40), (6, 39), (7, 38)]}

    # --- piers ---------------------------------------------------------------
    for (u0, u1, sd) in ((-8, -5, 21),):
        def dp(Lp, u0=u0, u1=u1, sd=sd):
            Lp.box(u0, u1, -4, 4, 0, PH,
                   ashlar(m['stone']['L'], blk=4, row=6, seed=sd, soot=soot, cracks=cracks),
                   (lambda v, z, f=ashlar(m['stone']['R'], blk=4, row=6, seed=sd + 5, soot=soot): mix(f(v, z), P['ol'], 0.45) if (v < 3.5 and z < 31) else f(v, z)),
                   solid(m['stone']['T'][0]))
            Lp.box(u0 - 0.5, u1 + 0.5, -4.5, 4.5, 0, 5, solid(m['stone']['L'][2]), solid(m['stone']['R'][2]), solid(m['stone']['T'][2]))
        part(L, dp)

    # --- doors (plane v = 1, recessed) -------------------------------------
    dpal = m['wood']['L']; ipal = m['iron']['L']
    holes = None
    if state == 'damaged':
        hs = {(-3, 21), (-2, 21), (-3, 22), (-2, 22), (-2, 23), (-1, 23), (2, 10), (2, 11), (3, 11)}
        holes = lambda u, z: (int(math.floor(u)), int(z // 1.5)) in hs and False or (-3 <= u < -1.5 and 20 <= z < 25) or (1.5 <= u < 3 and 9 <= z < 12)

    def leaf_shade(u, z, lu0, lu1):
        # u, z are in the leaf's own frame
        if z < 0:
            return None
        if z >= zopen(u):
            return None
        for b0 in (5, 17, 29):
            if b0 <= z < b0 + 3:
                if state != 'closed' and b0 == 17 and u < -1:
                    break           # band torn off
                c = ipal[1] if z >= b0 + 2 else (ipal[2] if z < b0 + 1 else ipal[0])
                if abs(frac(u + 0.25) - 0.5) < 0.26 and int(u * 2) % 3 == 0 and b0 + 1 <= z < b0 + 2:
                    c = P['ir0']
                return c
        if abs(u - lu0) < 0.5 or abs(u - lu1) < 0.5:
            c = mix(dpal[0], P['ol'], 0.45)
        elif frac(u / 1.5) < 0.34:
            c = dpal[2]
        else:
            c = dpal[0] if int(u / 1.5) % 2 else mix(dpal[0], dpal[1], 0.4)
        # shadow under the arch
        if z > zopen(u) - 6:
            c = mix(c, P['ol'], 0.35)
        if holes and holes(u, z):
            return P['ol']
        if soot and soot(u, z):
            c = mix(c, P['ol'], 0.5)
        return c

    def draw_doors(Ld):
        # dark void behind everything inside the arch
        if state != 'breached':
            Ld.face_v(2, -5, 5, 0, 42, lambda u, z: P['ol'] if z < zopen(u) else None)
        if state in ('closed', 'damaged'):
            Ld.face_v(3, -5, 0, 0, 42, lambda u, z: leaf_shade(u, z, -5, 0))
            Ld.face_v(3, 0, 5, 0, 42, lambda u, z: leaf_shade(u, z, 0, 5))
            # brass ring handles
            for hu in (-1, 1):
                Ld.face_v(3, hu - 0.5, hu + 0.5, 14, 17, solid(m['brass']['L'][1]))
                Ld.face_v(3, hu - 0.25, hu + 0.25, 15, 16, solid(P['ol']))
        else:
            # right leaf hangs from its top hinge, sagging at the free edge
            def sag(u, z):
                d = (5 - u) * 1.4
                return leaf_shade(u, z + d - 2, 0, 5) if z + d - 2 < zopen(u) else None
            Ld.face_v(3, 0.5, 5, 0, 42, sag)
    part(L, draw_doors, outline=False)

    if state == 'breached':
        # fallen left leaf lying in front of the gate
        def fallen(Lf):
            def tf(u, v):
                if frac(u / 1.5) < 0.3:
                    return dpal[2]
                if 1 <= v - 5 < 2 or 4 <= v - 5 < 5:
                    return ipal[0]
                return dpal[0]
            Lf.box(-5, -1, 5, 10, 0, 1, solid(dpal[2]), solid(m['wood']['R'][2]), tf)
        part(L, fallen)

    # --- piers ---------------------------------------------------------------
    for (u0, u1, sd) in ((5, 8, 22),):
        def dp(Lp, u0=u0, u1=u1, sd=sd):
            Lp.box(u0, u1, -4, 4, 0, PH,
                   ashlar(m['stone']['L'], blk=4, row=6, seed=sd, soot=soot, cracks=cracks),
                   ashlar(m['stone']['R'], blk=4, row=6, seed=sd + 5, soot=soot),
                   solid(m['stone']['T'][0]))
            Lp.box(u0 - 0.5, u1 + 0.5, -4.5, 4.5, 0, 5, solid(m['stone']['L'][2]), solid(m['stone']['R'][2]), solid(m['stone']['T'][2]))
        part(L, dp)

    # --- lintel with the arch cut out -----------------------------------------
    def lintel(Ll):
        def fl(u, z):
            if z < zopen(u):
                return None
            # voussoirs: radial joints around the arch
            if z < zopen(u) + 3:
                ang = math.atan2(z - 30, u * 2)
                c = m['stone']['L'][1] if int(ang * 6) % 2 else m['stone']['L'][0]
                if z < zopen(u) + 1:
                    c = m['stone']['L'][2]
                return c
            c = ashlar(m['stone']['L'], blk=4, row=6, seed=30, soot=soot, cracks=cracks)(u, z)
            return c
        Ll.face_v(4, -5, 5, 28, PH, fl)
        Ll.top(PH, -5, 5, -4, 4, solid(m['stone']['T'][0]))
        # keystone
        Ll.face_v(4.01, -0.75, 0.75, 39, 45, lambda u, z: m['stone']['L'][1] if z >= 45 else m['stone']['L'][0])
    part(L, lintel)

    # --- parapet + merlons ---------------------------------------------------
    def parapet(Lq):
        Lq.box(-8.5, 8.5, -4.5, 4.5, PH, PH + 3, solid(m['stone']['L'][1]), solid(m['stone']['R'][1]), solid(m['stone']['R'][2]))
        # brass name band below the parapet
        Lq.face_v(4.6, -3, 3, PH - 4, PH - 1, lambda u, z: m['brass']['L'][1] if z >= PH - 2 else m['brass']['L'][0])
    part(L, parapet)

    def merl(Lm):
        broken = {2} if state == 'damaged' else ({1, 2, 3} if state == 'breached' else set())
        back = [(-8.5, -4.5, 2, 2), (6.5, -4.5, 2, 2)]
        front = [(-8.5, 2.5, 3, 2), (-4, 2.5, 3, 2), (-1.5 + 0.5, 2.5, 2, 2), (2, 2.5, 3, 2), (5.5, 2.5, 3, 2)]
        for (u, v, lu, lv) in back:
            Lm.box(u, u + lu, v, v + lv, PH + 3, PH + 7, solid(m['stone']['L'][0]), solid(m['stone']['R'][0]), solid(m['stone']['T'][0]))
        for i, (u, v, lu, lv) in enumerate(front):
            h = 1 if i in broken else 4
            Lm.box(u, u + lu, v, v + lv, PH + 3, PH + 3 + h, solid(m['stone']['L'][0]), solid(m['stone']['R'][0]), solid(m['stone']['T'][0]))
    part(L, merl)
    # brass gear emblem on the band
    def gear(Lg):
        cx, cy = L.S(0, 4.6, PH - 2)
        for dy in range(-3, 4):
            for dx in range(-3, 4):
                d = math.hypot(dx, dy)
                if d <= 3.2:
                    ang = math.atan2(dy, dx)
                    tooth = d > 2.4 and int((ang + 3.2) * 8 / math.pi) % 2 == 0
                    if d > 2.4 and not tooth:
                        continue
                    c = P['bs1'] if dx + dy < 0 else P['bs2']
                    if d < 1:
                        c = P['bs4']
                    Lg.set(int(cx + dx), int(cy + dy), c)
    part(L, gear)

    if state == 'breached':
        rubble(L, m, 51, (-4, 6, 5, 9), n=12, planks_n=3)
    elif state == 'damaged':
        rubble(L, m, 52, (-3, 4, 5, 8), n=4, planks_n=1)
    return L


def build_gates():
    for st in ('closed', 'damaged', 'breached'):
        add('gt_x_' + st, [gate_piece(st, True).im], GATE['ax'], GATE['ay'])
        add('gt_y_' + st, [flip(gate_piece(st, False)).im], GATE['ax'], GATE['ay'])


# ================================================================= towers
_WORLD = None


def world_sprite(sid, frame, scale=2):
    """cut a v0.1 crew frame from assets/atlas/world.png, scaled by a whole number."""
    global _WORLD
    if _WORLD is None:
        _WORLD = (Image.open(WORLD).convert('RGBA'), json.load(open(WORLD_JSON))['sprites'])
    im, man = _WORLD
    d = man[sid]
    f = frame % d['frames']
    c = im.crop((d['x'] + f * d['w'], d['y'], d['x'] + (f + 1) * d['w'], d['y'] + d['h']))
    c = c.resize((c.width * scale, c.height * scale), Image.NEAREST)
    return c, d['ax'] * scale, d['ay'] * scale, [m * scale for m in d.get('muzzle', [0, 0])]


def stamp(L, im, x, y):
    L.im.alpha_composite(im, (int(x), int(y)))
    L.pix = L.im.load()


def tower_layer():
    return Layer(TOWER['w'], TOWER['h'], TOWER['ax'], TOWER['ay'])


def stone_plinth(L, m, e, h, seed=1, brick=False):
    def draw(Lp):
        k = 'brick' if brick else 'stone'
        Lp.box(-e, e, -e, e, 0, h,
               ashlar(m[k]['L'], blk=(3 if brick else 5), row=(3 if brick else 5), seed=seed),
               ashlar(m[k]['R'], blk=(3 if brick else 5), row=(3 if brick else 5), seed=seed + 1),
               solid(m['stone']['T'][0]))
        if brick:
            # stone quoins on the visible corners + a stone coping
            q = lambda s_, z: (m['stone']['L'][1] if int(z // 4) % 2 else m['stone']['L'][0])
            Lp.face_v(e, e - 1.5, e, 0, h, q)
            Lp.face_u(e, e - 1.5, e, 0, h, lambda v, z: (m['stone']['R'][1] if int(z // 4) % 2 else m['stone']['R'][0]))
            Lp.face_v(e, -e, -e + 1.5, 0, h, q)
            Lp.face_u(e, -e, -e + 1.5, 0, h, lambda v, z: (m['stone']['R'][1] if int(z // 4) % 2 else m['stone']['R'][0]))
        Lp.box(-e - 0.5, e + 0.5, -e - 0.5, e + 0.5, h, h + 2, solid(m['stone']['L'][1]), solid(m['stone']['R'][1]),
               top_edge((m['stone']['T'][0], m['stone']['T'][1], None), e + 0.5, e + 0.5))
    part(L, draw)
    return h + 2


def flash(L, x, y, size, f=0):
    """muzzle flash: bright core and ragged warm rays (screen space)."""
    r = rng(int(x * 7 + y * 13 + f))
    for dy in range(-size, size + 1):
        for dx in range(-size, size + 1):
            d = math.hypot(dx * 0.8, dy)
            if d <= size * 0.45:
                L.set(int(x + dx), int(y + dy), P['gl0'])
            elif d <= size * 0.75 and r.random() < 0.85:
                L.set(int(x + dx), int(y + dy), P['gl1'])
            elif d <= size and r.random() < 0.35:
                L.set(int(x + dx), int(y + dy), P['gl2'])


def cloud(L, lumps, cols, alpha=1.0, edge=None):
    """union of discs [(x, y, r)], rim-lit from the top-left: cols = (light, mid, shade)."""
    mask = set()
    for (lx, ly, lr) in lumps:
        for dy in range(-int(lr) - 1, int(lr) + 2):
            for dx in range(-int(lr) - 1, int(lr) + 2):
                if (dx + 0.5 - (lx - int(lx))) ** 2 + (dy + 0.5 - (ly - int(ly))) ** 2 <= lr * lr:
                    mask.add((int(lx) + dx, int(ly) + dy))
    A = int(255 * max(0.0, min(1.0, alpha)))
    for (px, py) in mask:
        if (px - 2, py - 2) not in mask or (px - 1, py - 2) not in mask:
            c = cols[0]
        elif (px + 2, py + 2) not in mask or (px + 1, py + 3) not in mask:
            c = cols[2]
        else:
            c = cols[1]
        L.set(px, py, (c[0], c[1], c[2], A))
    if edge is not None:
        for (px, py) in mask:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                k = (px + dx, py + dy)
                if k not in mask:
                    L.set(k[0], k[1], (edge[0], edge[1], edge[2], int(A * 0.85)))
    return mask


def puff(L, x, y, rad, t, col=None, seed=0):
    """soft steam puff (screen space): lumpy, lit top-left, grey edge like the kit's smoke."""
    r = rng(seed)
    lumps = [(x + r.uniform(-rad, rad) * 0.6, y + r.uniform(-rad, rad) * 0.4, rad * r.uniform(0.5, 0.75)) for _ in range(3)]
    lumps.append((x, y, rad * 0.8))
    cloud(L, lumps, (P['sm0'], P['sm1'], P['sm2']), t, edge=P['sm3'])


# ---------------------------------------------------------------- gunner post
def tower_gunner(lv, act, f):
    m = mat()
    L = tower_layer()
    shadow(L, 0, 0, 26, 60)
    deck = {1: 22, 2: 30, 3: 30}[lv]
    e = 6
    z0 = 0
    if lv == 2:
        z0 = stone_plinth(L, m, 7, 6, seed=3)
    if lv == 3:
        z0 = stone_plinth(L, m, 6.5, 26, seed=4, brick=True)
        # door + window in the brick storey
        def dw(Ld):
            Ld.face_v(6.5, -2, 1, 2, 13, lambda u, z: P['ol'] if z < 11 + (0.5 if abs(u + 0.5) < 1 else 0) else None)
            Ld.face_v(6.5, -2, 1, 2, 12, lambda u, z: (P['wd4'] if abs(u + 0.5) > 0.4 else P['wd5']) if z < 11 else None)
            Ld.face_u(6.5, -2, 1, 14, 21, lambda v, z: P['ir5'] if abs(v + 0.5) > 0.4 and 15 <= z < 20 else (P['st3'] if True else None))
            Ld.face_u(6.5, -1.5, 0.5, 15, 20, lambda v, z: P['gl1'] if (int(v * 2) + int(z)) % 4 else P['gl2'])
        part(L, dw, outline=False)
    wood = m['wood']
    legpal = m['iron'] if lv >= 2 else wood

    if lv < 3:
        # legs + bracing
        def legs(Ll):
            for (u, v) in ((-e, -e), (e - 1.5, -e), (-e, e - 1.5), (e - 1.5, e - 1.5)):
                Ll.box(u, u + 1.5, v, v + 1.5, z0, deck, solid(wood['L'][0]), solid(wood['R'][0]), solid(wood['T'][0]))
                if lv == 2:
                    for bz in (z0 + 3, deck - 5):
                        Ll.box(u - 0.25, u + 1.75, v - 0.25, v + 1.75, bz, bz + 2, solid(m['brass']['L'][0]), solid(m['brass']['R'][0]), solid(m['brass']['T'][0]))
            # X braces on the two visible sides
            span = deck - z0
            def brace_v(u, z):
                t = (u + e) / (2 * e)
                za = z0 + 2 + t * (span - 4); zb = deck - 2 - t * (span - 4)
                if abs(z - za) < 1.0 or abs(z - zb) < 1.0:
                    return legpal['L'][0] if lv == 1 else m['iron']['L'][1]
                return None
            def brace_u(v, z):
                t = (v + e) / (2 * e)
                za = z0 + 2 + t * (span - 4); zb = deck - 2 - t * (span - 4)
                if abs(z - za) < 1.0 or abs(z - zb) < 1.0:
                    return legpal['R'][0] if lv == 1 else m['iron']['R'][1]
                return None
            Ll.face_v(e - 0.75, -e + 1.5, e - 1.5, z0, deck, brace_v)
            Ll.face_u(e - 0.75, -e + 1.5, e - 1.5, z0, deck, brace_u)
        part(L, legs)
        # ladder on the lit side
        def ladder(Lk):
            def lad(u, z):
                if abs(u - (-1.5)) < 0.5 or abs(u - 1.0) < 0.5:
                    return wood['L'][1]
                if int(z) % 4 == 0:
                    return wood['L'][2]
                return None
            Lk.face_v(e + 0.6, -2, 1.5, z0, deck + 3, lad)
        part(L, ladder)

    # deck
    de = e + 1 if lv >= 2 else e + 0.5
    def deck_draw(Ld):
        Ld.box(-de, de, -de, de, deck, deck + 3,
               planks(wood['L'], width=1.5, seed=2), planks(wood['R'], width=1.5, seed=3),
               lambda u, v: wood['T'][0] if int((u + 16) // 1.5) % 2 else mix(wood['T'][0], wood['L'][0], 0.5))
        if lv >= 2:
            Ld.face_v(de, -de, de, deck, deck + 1, solid(m['brass']['L'][1]))
            Ld.face_u(de, -de, de, deck, deck + 1, solid(m['brass']['R'][1]))
    part(L, deck_draw)
    dz = deck + 3
    rail = m['brass'] if lv >= 2 else wood
    rh = 6

    def rails(Lr, front):
        posts = [(-de, -de), (de - 1, -de), (-de, de - 1), (de - 1, de - 1)]
        for (u, v) in posts:
            isfront = (u > 0 or v > 0)
            if isfront != front:
                continue
            Lr.box(u, u + 1, v, v + 1, dz, dz + rh, solid(rail['L'][0]), solid(rail['R'][0]), solid(rail['T'][0]))
        if not front:
            Lr.box(-de, de, -de, -de + 1, dz + rh - 1.5, dz + rh, solid(rail['L'][0]), solid(rail['R'][0]), solid(rail['T'][0]))
            Lr.box(-de, -de + 1, -de, de, dz + rh - 1.5, dz + rh, solid(rail['L'][0]), solid(rail['R'][0]), solid(rail['T'][0]))
        else:
            for zr in (dz + rh - 1.5, dz + 3):
                hgt = 1.5 if zr > dz + 3 else 1
                Lr.box(-de, de, de - 1, de, zr, zr + hgt, solid(rail['L'][0]), solid(rail['R'][0]), solid(rail['T'][0]))
                Lr.box(de - 1, de, -de, de, zr, zr + hgt, solid(rail['L'][0]), solid(rail['R'][0]), solid(rail['T'][0]))
            if lv >= 2:
                # riveted iron kick plate along the front edges
                Lr.face_v(de, -de, de, dz, dz + 3, plate(m['iron']['L'], seam=4, zrow=3))
                Lr.face_u(de, -de, de, dz, dz + 3, plate(m['iron']['R'], seam=4, zrow=3))

    part(L, lambda Lr: rails(Lr, False))
    if lv >= 2:
        # ammo crate + pennant at the back
        def back(Lb):
            Lb.box(-de + 1, -de + 5, -de + 1, -de + 4, dz, dz + 4, solid(m['wood']['L'][1]), solid(m['wood']['R'][1]), solid(m['brass']['T'][0]))
            Lb.box(-de + 0.5, -de + 1.5, -de + 0.5, -de + 1.5, dz, dz + 26 + lv * 2, solid(m['iron']['L'][0]), solid(m['iron']['R'][0]), solid(m['brass']['T'][1]))
        part(L, back)
        px, py = L.S(-de + 1, -de + 1, dz + 26 + lv * 2)
        wave = f % 2
        def pen(Lp):
            for i in range(9):
                hgt = 4 - i * 4 // 9
                for j in range(hgt):
                    c = P['br2'] if (i + j + wave) % 5 else P['br1']
                    Lp.set(int(px + 1 + i), int(py + j + (1 if (i + wave) % 4 < 2 else 0)), c)
        part(L, pen)

    # crew: v0.1 bots scaled x2 (whole number), facing right
    crew = [('bot_gunner', (0.5, 0.5), 0)]
    if lv == 3:
        crew = [('bot_scout', (-2.5, 2.0), 2), ('bot_gunner', (2.0, -1.5), 0)]
    muzzle = None
    for (who, (cu, cv), off) in crew:
        sid = '%s_%s_right' % (who, 'shoot' if act == 'fire' else 'idle')
        im, ax, ay, mz = world_sprite(sid, f + off, 2)
        gx, gy = L.S(cu, cv, dz)
        stamp(L, im, gx - ax, gy - ay)
        if act == 'fire':
            # the gun tip = rightmost opaque pixel on the muzzle row of this frame
            row = ay + mz[1]
            xs = [x for x in range(im.width) for yy in (row - 1, row, row + 1) if 0 <= yy < im.height and im.getpixel((x, yy))[3] > 0]
            tipx = max(xs) if xs else ax + mz[0]
            mxy = (gx - ax + tipx + 1, gy + mz[1])
            if muzzle is None or who == 'bot_gunner':
                muzzle = (int(round(mxy[0] - L.ax)), int(round(mxy[1] - L.ay)))
            if (f + off // 2) % 3 == 0:
                flash(L, mxy[0] + 2, mxy[1], 3, f)
    if muzzle is None:
        im, ax, ay, mz = world_sprite('bot_gunner_shoot_right', 0, 2)
        gx, gy = L.S(crew[-1][1][0], crew[-1][1][1], dz)
        muzzle = (int(round(gx + mz[0] - L.ax)), int(round(gy + mz[1] - L.ay)))
    part(L, lambda Lr: rails(Lr, True))

    if lv == 3:
        # slate canopy on brass posts
        ch = dz + 36
        def canopy_posts(Lc):
            for (u, v) in ((-de, -de), (de - 1, -de), (-de, de - 1), (de - 1, de - 1)):
                Lc.box(u, u + 1, v, v + 1, dz + rh, ch, solid(m['brass']['L'][0]), solid(m['brass']['R'][0]), None)
        part(L, canopy_posts)
        def roof(Lr):
            ee = de + 1.5
            apex = L.S(0, 0, ch + 12)
            c_l = L.S(-ee, ee, ch); c_b = L.S(ee, ee, ch); c_r = L.S(ee, -ee, ch); c_t = L.S(-ee, -ee, ch)
            Lr.poly([c_t, c_l, apex], m['slate']['L'][1])
            Lr.poly([c_t, c_r, apex], m['slate']['R'][0])
            Lr.poly([c_l, c_b, apex], m['slate']['L'][0])
            Lr.poly([c_b, c_r, apex], m['slate']['R'][0])
            # eaves trim
            Lr.line([c_l, c_b, c_r], m['brass']['L'][0])
            Lr.line([apex, c_b], m['slate']['L'][1])
        part(L, roof)
        ax_, ay_ = L.S(0, 0, ch + 12)
        def finial(Lf):
            Lf.set(int(ax_), int(ay_) - 1, P['bs1']); Lf.set(int(ax_) - 1, int(ay_) - 1, P['bs2'])
            Lf.set(int(ax_), int(ay_) - 2, P['bs1']); Lf.set(int(ax_) - 1, int(ay_) - 2, P['bs1'])
            Lf.set(int(ax_), int(ay_) - 3, P['bs0'])
        part(L, finial)
    return L, muzzle


# ---------------------------------------------------------------- gatling turret
def tower_gatling(lv, act, f):
    m = mat()
    L = tower_layer()
    shadow(L, 0, 0, 26, 60)
    if lv < 3:
        z0 = stone_plinth(L, m, 6, 5 + lv, seed=6)
    else:
        z0 = stone_plinth(L, m, 7, 12, seed=7, brick=True)
    R = {1: 5.5, 2: 6, 3: 6.5}[lv]
    dh = {1: 13, 2: 17, 3: 18}[lv]
    z1 = z0 + dh
    drum_ramp = 'iron' if lv < 3 else 'copper'

    def drum(S):
        bands = [(z1 - 3, z1, 'brass'), (z0, z0 + 2, 'dark')]
        if lv >= 2:
            bands.append((z0 + dh // 2 - 1, z0 + dh // 2 + 1, 'brass'))
        S.vcyl(0, 0, z0, z1, R, R, drum_ramp, bands=bands)
    surf_part(L, drum)
    # rivets on the drum's lit side
    def rivets(Lr):
        for k in range(-3, 4):
            th = k * 0.4 + 0.6
            u = R * math.cos(th) * 0.98; v = R * math.sin(th) * 0.98
            if u + v < 0:
                continue
            for zz in ([z0 + 4, z1 - 5] if lv >= 2 else [z0 + 5]):
                x, y = L.S(u, v, zz)
                Lr.set(int(x), int(y), P['ir0'] if drum_ramp == 'iron' else P['bs0'])
                Lr.set(int(x), int(y) + 1, P['ir4'] if drum_ramp == 'iron' else P['cu3'])
        # indicator lamp
        x, y = L.S(R * 0.7, R * 0.7, z1 - 6)
        c = P['gl3'] if (f % 2 == 0 or act == 'fire') else P['br5']
        Lr.set(int(x), int(y), c); Lr.set(int(x) + 1, int(y), c)
    part(L, rivets, outline=False)

    # mount
    zm = z1 + 3
    surf_part(L, lambda S: S.vcyl(0, 0, z1, zm, 2.5, 2.5, 'brass'))
    zg = zm + 4                       # gun axis height
    blen = {1: 10, 2: 12, 3: 9}[lv]
    nb = 4 if lv == 1 else 6
    spin = (f * (math.pi / nb) * 1.0) if act == 'fire' else 0.0
    vs = [0.0] if lv < 3 else [-2.6, 2.6]

    def gun(S, vc):
        # breech / receiver
        S.hcyl('u', -4, 1.5, vc, zg, 2.2, 'brass', bands=[(-4, -3.2, 'iron')])
        # barrel cluster around the axis
        rr = 1.05
        for k in range(nb):
            th = 2 * math.pi * k / nb + spin
            bv = vc + rr * math.cos(th); bz = zg + 2 * rr * math.sin(th)
            S.hcyl('u', 1.5, 1.5 + blen, bv, bz, 0.42, 'iron', caps=False)
        S.hcyl('u', 1.5 + blen - 1.2, 1.5 + blen, vc, zg, 1.6, 'brass', bore=0.0)
        S.hcyl('u', 1.5 + 2, 1.5 + 3, vc, zg, 1.6, 'brass')
    for vc in vs:
        surf_part(L, lambda S, vc=vc: gun(S, vc))
    # ammo drum on the lit side and a riveted shield
    def extras(S):
        S.hcyl('v', vs[-1] + 2.2, vs[-1] + 3.4, -1.5, zg - 1, 2.3, 'brass', cap_ramp='brass')
    surf_part(L, extras)
    if lv >= 2:
        def shield(Ls):
            sv = 4 if lv == 2 else 6.5
            Ls.face_u(1.0, -sv, sv, zg - 5, zg + 4, lambda v, z: None if abs(v - vs[0]) < 2.5 and abs(z - zg) < 2.5 and lv == 2 else plate(m['iron']['R'], seam=3, zrow=9)(v, z))
            Ls.top(zg + 4, 0.5, 1.0, -sv, sv, solid(m['iron']['T'][0]))
        # shield sits behind the barrels' front half: draw, then redraw the barrels' visible part
        part(L, shield)
        for vc in vs:
            surf_part(L, lambda S, vc=vc: [S.hcyl('u', 1.6 + k * 0, 1.5 + blen, vc + 1.05 * math.cos(2 * math.pi * k / nb + spin), zg + 2.1 * math.sin(2 * math.pi * k / nb + spin), 0.42, 'iron', caps=False) for k in range(nb)] and S.hcyl('u', 1.5 + blen - 1.2, 1.5 + blen, vc, zg, 1.6, 'brass'))
    if lv == 2:
        # riveted armour hood over the breech + brass sight
        def hood(Lh):
            Lh.box(-4.5, 1.5, -2.8, 2.8, zg + 3, zg + 6, plate(m['iron']['L'], seam=3, zrow=3), plate(m['iron']['R'], seam=3, zrow=3),
                   top_edge((m['iron']['T'][2], m['iron']['T'][0], None), 1.5, 2.8))
            Lh.box(-1, 0, -0.5, 0.5, zg + 6, zg + 9, solid(m['brass']['L'][0]), solid(m['brass']['R'][0]), solid(m['brass']['T'][1]))
        part(L, hood)
    if lv == 3:
        # exhaust stack with a wisp
        surf_part(L, lambda S: S.vcyl(-4.5, -3.5, z1, z1 + 14, 1.0, 1.0, 'dark', bands=[(z1 + 12, z1 + 14, 'brass')]))
        x, y = L.S(-4.5, -3.5, z1 + 17)
        puff(L, x + (f % 2), y - (f % 2), 2.5, 0.85, seed=f)
    tip = 1.5 + blen
    mx, my = L.S(tip + 1, vs[-1], zg)
    if act == 'fire':
        for vc in vs:
            x, y = L.S(tip + 1.5, vc, zg)
            flash(L, x + 3, y + 1, 6 if f % 2 == 0 else 4, f)
        # ejected casings
        r = rng(f)
        for i in range(2):
            x, y = L.S(-1, vs[-1] + 3 + i, zg - 2 - f * 2 - i * 3)
            L.set(int(x), int(y), P['bs1'])
            L.set(int(x) + 1, int(y), P['bs2'])
    return L, (int(round(mx - L.ax)), int(round(my - L.ay)))


# ---------------------------------------------------------------- steam cannon
def tower_cannon(lv, act, f):
    m = mat()
    L = tower_layer()
    shadow(L, 0, 0, 28, 60)
    if lv == 1:
        z0 = stone_plinth(L, m, 7, 4, seed=8)
    elif lv == 2:
        z0 = stone_plinth(L, m, 7, 8, seed=9)
    else:
        z0 = stone_plinth(L, m, 7, 12, seed=10, brick=True)
    # firing sequence: 0 rest, 1 blast + full recoil, 2 recoil + smoke, 3 half back, 4 back, 5 steam drifting
    recoil = {0: 0, 1: 2.5, 2: 2.5, 3: 1.2, 4: 0.4, 5: 0}.get(f, 0) if act == 'fire' else 0
    BR = {1: 2.4, 2: 2.8, 3: 3.1}[lv]
    b0 = {1: -5, 2: -6, 3: -6}[lv] - recoil
    b1 = {1: 6, 2: 7, 3: 9}[lv] - recoil
    zc = z0 + 2 * BR + 4
    # carriage (wood + iron) under the barrel
    def carriage(Lc):
        Lc.box(-5, 3, -3.5, 3.5, z0, z0 + 5, planks(m['wood']['L'], width=2, seed=4, bands=((z0 + 1, z0 + 2),), band_pal=m['iron']['L'], rivet_step=0),
               planks(m['wood']['R'], width=2, seed=5), solid(m['wood']['T'][0]))
        # side cheeks rising to the trunnions
        for v in (-3.5, 2.5):
            Lc.box(-3, 2, v, v + 1, z0 + 5, zc, solid(m['wood']['L'][1]), solid(m['wood']['R'][0]), solid(m['wood']['T'][0]))
    part(L, carriage)
    # boiler behind the gun (copper), with dome, gauge and stack
    br = {1: 3.2, 2: 3.6, 3: 4.0}[lv]
    bu, bv = -5.5, -2.0
    bz1 = z0 + {1: 14, 2: 18, 3: 20}[lv]
    def boiler(S):
        S.vcyl(bu, bv, z0, bz1, br, br, 'copper', bands=[(z0, z0 + 2, 'dark'), (bz1 - 3, bz1 - 1, 'brass'), (z0 + 6, z0 + 7, 'brass')], top=False)
        S.sphere(bu, bv, bz1, br, 'copper', zcut=bz1)
        S.vcyl(bu, bv, bz1 + br * 2 - 1, bz1 + br * 2 + 1, 1.0, 1.0, 'brass')
    surf_part(L, boiler)
    if lv == 3:
        surf_part(L, lambda S: (S.vcyl(-1.5, -6.0, z0, z0 + 12, 2.2, 2.2, 'copper', bands=[(z0 + 9, z0 + 10, 'brass')], top=False), S.sphere(-1.5, -6.0, z0 + 12, 2.2, 'copper', zcut=z0 + 12)))
    # stack(s)
    stacks = [(bu - 1.5, bv - 1.5)] + ([(bu + 1.0, bv - 2.5)] if lv >= 2 else [])
    stz = bz1 + br * 2 + 6
    for (su, sv) in stacks:
        surf_part(L, lambda S, su=su, sv=sv: S.vcyl(su, sv, bz1 - 2, stz, 0.9, 0.9, 'dark', bands=[(stz - 2, stz, 'brass')]))
    # pressure gauge on the lit side
    gx, gy = L.S(bu + br * 0.55, bv + br * 0.8, z0 + 10)
    def gauge(Lg):
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                d = dx * dx + dy * dy
                if d <= 4:
                    Lg.set(int(gx + dx), int(gy + dy), P['bs2'] if d >= 3 else P['st0'])
        Lg.set(int(gx), int(gy), P['br2']); Lg.set(int(gx) + 1, int(gy) - 1, P['br2'])
    part(L, gauge)
    # steam pipe boiler -> breech
    surf_part(L, lambda S: S.hcyl('u', bu + br - 0.5, b0 + 1, 1.5, z0 + 7, 0.6, 'copper', caps=False))
    # the barrel
    bands = [(b0, b0 + 1.2, 'brass'), (b0 + 3, b0 + 3.8, 'brass'), (b1 - 1.6, b1 - 0.6, 'brass')]
    if lv >= 2:
        bands.append((b0 + 6, b0 + 6.8, 'brass'))
    def barrel(S):
        S.hcyl('u', b0, b1, 0, zc, BR, 'iron', bands=bands, bore=BR * 0.55)
        S.sphere(b0, 0, zc, BR * 0.85, 'iron')         # cascabel
        S.hcyl('u', b1 - 0.6, b1 + 0.4, 0, zc, BR + 0.5, 'brass' if lv == 3 else 'iron', bore=BR * 0.55)
        # trunnion cap on the lit side
        S.hcyl('v', 3.5, 4.3, -0.5 - recoil, zc - 1, 1.0, 'brass')
    surf_part(L, barrel)
    if lv >= 2:
        # riveted iron shield ring around the base
        def ring(S):
            pass
    tip = b1 + 0.4
    mx, my = L.S(tip + 1, 0, zc)
    if act == 'fire':
        if f == 1:
            flash(L, mx + 4, my + 2, 7, f)
        if f in (2, 3):
            puff(L, mx + 5 + f, my + 1 - f, 3 + f, 1.0, seed=f)
        # steam from the stack(s)
        if f >= 1:
            for i, (su, sv) in enumerate(stacks):
                x, y = L.S(su, sv, stz + 2 + f * 2)
                puff(L, x + f, y, 2 + min(f, 4) * 0.7, 1.0 if f < 5 else 0.8, seed=f + 10 * i)
        # vent puff at the breech
        if f in (1, 2):
            x, y = L.S(b0 - 1, 2.5, zc - 2)
            puff(L, x - 2, y, 3, 1.0, seed=7 + f)
    else:
        for i, (su, sv) in enumerate(stacks):
            x, y = L.S(su, sv, stz + 3)
            puff(L, x + (f % 2), y - (f % 2) * 2, 1.6 + (f % 2) * 0.6, 0.9, seed=3 + f + i)
    return L, (int(round(mx - L.ax)), int(round(my - L.ay)))


# ---------------------------------------------------------------- tesla coil
def arc_path(r, x0, y0, x1, y1, jag=3):
    pts = [(x0, y0)]
    n = max(3, int(math.hypot(x1 - x0, y1 - y0) / 4))
    for i in range(1, n):
        t = i / n
        pts.append((x0 + (x1 - x0) * t + r.uniform(-jag, jag), y0 + (y1 - y0) * t + r.uniform(-jag, jag)))
    pts.append((x1, y1))
    return pts


def draw_arc(L, pts, core=None, glow=None):
    core = core or P['tz0']; glow = glow or P['tz2']
    d = ImageDraw.Draw(L.im)
    d.line(pts, fill=glow, width=3)
    d.line(pts, fill=core, width=1)
    L.pix = L.im.load()


def tower_tesla(lv, act, f):
    m = mat()
    L = tower_layer()
    shadow(L, 0, 0, 22, 60)
    if lv == 1:
        z0 = stone_plinth(L, m, 5, 7, seed=11)
    elif lv == 2:
        z0 = stone_plinth(L, m, 5.5, 10, seed=12, brick=True)
    else:
        z0 = stone_plinth(L, m, 6.5, 12, seed=13, brick=True)
    # brass machine base
    mb = z0 + {1: 7, 2: 8, 3: 10}[lv]
    surf_part(L, lambda S: S.vcyl(0, 0, z0, mb, {1: 4.2, 2: 4.5, 3: 5.2}[lv], {1: 3.6, 2: 3.8, 3: 4.4}[lv], 'brass', bands=[(z0, z0 + 2, 'dark')]))
    top = {1: 66, 2: 82, 3: 96}[lv]
    coil_r = {1: 2.4, 2: 2.6, 3: 2.9}[lv]
    coil0 = mb + 2
    coil1 = top - {1: 22, 2: 26, 3: 28}[lv]
    def column(S):
        S.vcyl(0, 0, mb, top - 8, 1.0, 1.0, 'dark', top=False)
        # copper coil: stripes of bright/dark copper turns
        S.vcyl(0, 0, coil0, coil1, coil_r, coil_r, 'copper', stripes=(2, 1, 'brass' if False else 'dark'), top=True)
        # brass collars
        S.vcyl(0, 0, coil0 - 2, coil0, coil_r + 0.6, coil_r + 0.6, 'brass')
        S.vcyl(0, 0, coil1, coil1 + 2, coil_r + 0.6, coil_r + 0.6, 'brass')
    surf_part(L, column)
    # glass insulators stacked above the coil
    ni = {1: 3, 2: 4, 3: 5}[lv]
    zi = coil1 + 3
    for i in range(ni):
        r0 = 2.6 - i * 0.15
        surf_part(L, lambda S, zi=zi, r0=r0: S.vcyl(0, 0, zi, zi + 2.5, r0, r0 * 0.75, 'glass'))
        zi += 4
    # toroid ring for L2/L3
    if lv >= 2:
        tr = {2: 4.5, 3: 5.5}[lv]
        tz = top - 9
        def torus(S):
            steps = 80
            for i in range(steps):
                th = 2 * math.pi * i / steps
                cu, cv = tr * math.cos(th), tr * math.sin(th)
                for j in range(16):
                    ph = 2 * math.pi * j / 16
                    n = (math.cos(ph) * math.cos(th), math.cos(ph) * math.sin(th), math.sin(ph))
                    S.pt(cu + 0.9 * n[0], cv + 0.9 * n[1], tz + 1.8 * n[2], n, shade_ramp(RAMPS['brass'], n))
        surf_part(L, torus)
    # lightning rods on L3 corners
    if lv == 3:
        def rods(S):
            for (u, v) in ((-5.5, -5.5), (5.0, -5.5), (-5.5, 5.0), (5.0, 5.0)):
                S.vcyl(u, v, z0, z0 + 14, 0.5, 0.5, 'brass', top=False)
                S.sphere(u, v, z0 + 15, 0.9, 'glass')
        surf_part(L, rods)
    # glowing globe on top
    gr = {1: 3.0, 2: 3.4, 3: 3.8}[lv]
    gz = top - gr * 2
    pulse = [0, 1, 2, 1][f % 4] if act == 'idle' else 3
    def globe(S):
        def gcol(n):
            d = n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]
            inner = 1 - abs(n[0] + n[1] + n[2]) / 1.8
            lvl = pulse
            if d > 0.9:
                return P['tz0']
            if inner > 0.45 - lvl * 0.12:
                return [P['tz2'], P['tz1'], P['tz1'], P['tz0']][lvl]
            return [P['tz4'], P['tz3'], P['tz2'], P['tz2']][lvl]
        S.sphere(0, 0, gz, gr, 'glass', glow=gcol)
        S.vcyl(0, 0, gz - gr * 2 - 1, gz - gr * 2 + 2, 1.6, 1.6, 'brass')
    surf_part(L, globe)
    gx, gy = L.S(0, 0, gz)
    # halo
    def halo(Lh, rad, a):
        for dy in range(-rad, rad + 1):
            for dx in range(-rad, rad + 1):
                d = math.hypot(dx, dy)
                if gr * 2 + 1 < d <= rad and (dx + dy + f) % 2 == 0:
                    Lh.set(int(gx + dx), int(gy + dy), (P['tz2'][0], P['tz2'][1], P['tz2'][2], a))
    if act == 'idle':
        if pulse >= 1:
            halo(L, int(gr * 2 + 2 + pulse), 90 + 40 * pulse)
    else:
        halo(L, int(gr * 2 + 6), 150)
        r = rng(100 + f * 7 + lv)
        for k in range(3):
            ang = r.uniform(0, 2 * math.pi)
            ln = r.uniform(10, 16)
            x1, y1 = gx + math.cos(ang) * ln, gy + math.sin(ang) * ln * 0.8
            draw_arc(L, arc_path(r, gx, gy, x1, y1, 2.5))
        # crawl down the coil
        x0, y0 = L.S(0, coil_r, coil1); x1, y1 = L.S(0, coil_r, coil0 + (f * 5) % (coil1 - coil0))
        draw_arc(L, arc_path(r, x0, y0, x1, y1, 1.5), glow=P['tz1'])
        if lv == 3:
            for (u, v) in ((-5.5, 5.0), (5.0, 5.0), (5.0, -5.5)):
                if (f + int(u)) % 2 == 0:
                    x0, y0 = L.S(u, v, z0 + 15)
                    draw_arc(L, arc_path(r, x0, y0, gx, gy + gr * 2, 3), glow=P['tz2'])
    return L, (int(round(gx - L.ax)), int(round(gy - L.ay)))


# ---------------------------------------------------------------- searchlight
def tower_searchlight(lv, act, f):
    m = mat()
    L = tower_layer()
    shadow(L, 0, 0, 22, 60)
    if lv == 1:
        z0 = stone_plinth(L, m, 5, 6, seed=14)
    elif lv == 2:
        z0 = stone_plinth(L, m, 5.5, 8, seed=15)
    else:
        z0 = stone_plinth(L, m, 6, 20, seed=16, brick=True)
    mast_top = {1: 44, 2: 58, 3: 66}[lv]
    w0 = {1: 4.0, 2: 4.5, 3: 4.5}[lv]
    w1 = 1.6
    # iron lattice mast: 4 legs + zig-zag bracing
    def mast(Lm):
        S = Surf(Lm)
        legs = [(-1, -1), (1, -1), (-1, 1), (1, 1)]
        def at(cu, cv, z):
            t = (z - z0) / (mast_top - z0)
            w = w0 + (w1 - w0) * t
            return (cu * w, cv * w, z)
        for (cu, cv) in legs:
            S.rod(at(cu, cv, z0), at(cu, cv, mast_top), 'dark')
        # bracing on the two visible faces + back
        nseg = int((mast_top - z0) // 8)
        for i in range(nseg):
            za = z0 + i * (mast_top - z0) / nseg; zb = z0 + (i + 1) * (mast_top - z0) / nseg
            for (a, b) in (((-1, 1), (1, 1)), ((1, -1), (1, 1)), ((-1, -1), (1, -1)), ((-1, -1), (-1, 1))):
                if i % 2 == 0:
                    S.rod(at(a[0], a[1], za), at(b[0], b[1], zb), 'iron')
                else:
                    S.rod(at(b[0], b[1], za), at(a[0], a[1], zb), 'iron')
                S.rod(at(a[0], a[1], zb), at(b[0], b[1], zb), 'dark')
        S.paint()
        for (cu, cv) in legs:
            u, v, z = at(cu, cv, z0)
            Lm.box(u - 0.75, u + 0.75, v - 0.75, v + 0.75, z0, z0 + 2, solid(m['iron']['L'][0]), solid(m['iron']['R'][0]), solid(m['iron']['T'][0]))
    part(L, mast)
    # top platform
    pe = {1: 3, 2: 4, 3: 5}[lv]
    def plat(Lp):
        Lp.box(-pe, pe, -pe, pe, mast_top, mast_top + 2, solid(m['iron']['L'][0]), solid(m['iron']['R'][0]), plate(m['iron']['L'], seam=3, zrow=99) and solid(m['iron']['T'][2]))
        if lv >= 2:
            for (u, v) in ((-pe, pe - 0.5), (pe - 0.5, -pe), (pe - 0.5, pe - 0.5)):
                Lp.box(u, u + 0.5, v, v + 0.5, mast_top + 2, mast_top + 8, solid(m['brass']['L'][0]), solid(m['brass']['R'][0]), None)
    part(L, plat)
    # yoke + lamp drum pointing +u (screen down-right)
    LR = {1: 3.0, 2: 3.5, 3: 4.2}[lv]
    lz = mast_top + 2 + 2 * LR + 2
    def yoke(Ly):
        Ly.box(-0.75, 0.75, -0.75, 0.75, mast_top + 2, lz - 1, solid(m['iron']['L'][0]), solid(m['iron']['R'][0]), None)
    part(L, yoke)
    on = act == 'fire'
    l0, l1 = -3.0 - LR * 0.5, 2.5
    def lamp(S):
        S.hcyl('u', l0, l1, 0, lz, LR, 'brass', bands=[(l0, l0 + 0.8, 'dark'), (l1 - 1.0, l1, 'brass')])
        S.sphere(l0, 0, lz, LR * 0.8, 'brass')
        S.vcyl(l0 + 1.5, 0, lz + 2 * LR - 1, lz + 2 * LR + 3, 0.8, 0.8, 'dark', bands=[(lz + 2 * LR + 2, lz + 2 * LR + 3, 'brass')])
    surf_part(L, lamp)

    def lens(Ll):
        def fn(v, z):
            dz = (z - lz) / 2.0
            rr = math.hypot(v, dz)
            if rr > LR - 0.5:
                return None
            if on:
                return P['tz0'] if rr < LR * 0.4 else (P['gl0'] if rr < LR * 0.7 else P['gl1'])
            if rr > LR - 1.0:
                return P['bs3']
            if -0.6 * LR < v < -0.1 * LR and 0.1 * LR < dz < 0.6 * LR:
                return P['tz2']
            return P['tz3'] if rr < LR * 0.55 else P['tz4']
        Ll.face_u(l1 + 0.01, -LR, LR, lz - 2 * LR, lz + 2 * LR, fn)
    part(L, lens, outline=False)
    # side handle / louvre ribs on L3
    if lv == 3:
        surf_part(L, lambda S: S.hcyl('v', LR, LR + 1.2, -1, lz, 0.9, 'dark'))
        # brass band round the brick base
        def band(Lb):
            Lb.box(-6, 6, -6, 6, z0 - 8, z0 - 6, solid(m['brass']['L'][0]), solid(m['brass']['R'][0]), None)
        part(L, band, outline=False)
    lx, ly = L.S(l1, 0, lz)
    if on:
        # glare
        for (dx, dy, c) in ((3, 0, P['gl0']), (4, 1, P['gl1']), (5, 1, P['gl1']), (3, 2, P['gl1']), (2, -2, P['gl1']), (6, 2, P['gl2'])):
            L.set(int(lx + dx + (f % 2)), int(ly + dy), c)
    else:
        # small red marker lamp blinks
        x, y = L.S(-pe, pe, mast_top + 2)
        if f % 2 == 0:
            L.set(int(x), int(y) - 1, P['gl3'])
    return L, (int(round(lx - L.ax)), int(round(ly - L.ay)))


TOWER_FN = {'gunner': tower_gunner, 'gatling': tower_gatling, 'cannon': tower_cannon,
            'tesla': tower_tesla, 'searchlight': tower_searchlight}


def build_towers():
    for t in TOWER_TYPES:
        for lv in (1, 2, 3):
            for act, (n, ms) in zip(('idle', 'fire'), TOWER_FRAMES[t]):
                frames = []
                muzzle = None
                for fi in range(n):
                    L, mz = TOWER_FN[t](lv, act, fi)
                    frames.append(L.im)
                    if muzzle is None:
                        muzzle = list(mz)
                add('tw_%s_l%d_%s' % (t, lv, act), frames, TOWER['ax'], TOWER['ay'], ms, muzzle=muzzle)


# ================================================================= projectiles + effects
def fxl(sid):
    w, h, ax, ay, n, ms = FX[sid]
    return Layer(w, h, ax, ay)


def disc(L, cx, cy, r, col, ry=None):
    ry = ry if ry is not None else r
    for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
        for x in range(int(cx - r) - 1, int(cx + r) + 2):
            if ((x + 0.5 - cx) / max(r, 0.01)) ** 2 + ((y + 0.5 - cy) / max(ry, 0.01)) ** 2 <= 1:
                L.set(x, y, col)


def fx_shell(f):
    L = fxl('pj_shell')
    def d(Ls):
        disc(Ls, 5, 5, 3.2, P['ir3'])
        disc(Ls, 4.5, 4.5, 2.2, P['ir2'])
        Ls.set(4, 3, P['ir0']); Ls.set(3, 4, P['ir1'])
        Ls.set(5, 7, P['ir5']); Ls.set(6, 6, P['ir5'])
    part(L, d)
    # fuse spark
    L.set(7, 2, P['gl1'] if f == 0 else P['gl0'])
    L.set(8, 1 + f, P['gl2'])
    return L


def fx_tracer(f):
    L = fxl('pj_tracer')
    c = 5
    disc(L, c + 0.5, c + 0.5, 4 if f == 0 else 3.4, (P['gl2'][0], P['gl2'][1], P['gl2'][2], 110))
    disc(L, c + 0.5, c + 0.5, 2.4, P['gl1'])
    disc(L, c + 0.5, c + 0.5, 1.3, P['gl0'])
    return L


def fx_arc(f):
    L = fxl('fx_arc')
    r = rng(200 + f)
    cx = cy = 20
    disc(L, cx, cy, 4 + (f % 2), (P['tz2'][0], P['tz2'][1], P['tz2'][2], 120))
    for k in range(4 + f % 2):
        ang = r.uniform(0, 2 * math.pi)
        ln = r.uniform(9, 18)
        draw_arc(L, arc_path(r, cx, cy, cx + math.cos(ang) * ln, cy + math.sin(ang) * ln * 0.8, 2.2))
    disc(L, cx, cy, 2, P['tz0'])
    return L


def fx_arc_bolt(f):
    L = fxl('fx_arc_bolt')
    r = rng(300 + f)
    pts = arc_path(r, 0, 12, 63, 12, 4)
    draw_arc(L, pts)
    # a forked branch
    i = r.randint(2, len(pts) - 3)
    x0, y0 = pts[i]
    draw_arc(L, arc_path(r, x0, y0, x0 + r.uniform(8, 14), y0 + r.choice([-1, 1]) * r.uniform(5, 9), 2), glow=P['tz3'])
    return L


def fx_steam(f):
    L = fxl('fx_steam')
    t = f / 5.0
    rad = 3 + t * 7
    y = 36 - 4 - t * 17
    a = 1.0 if f < 3 else (0.8 if f == 3 else (0.55 if f == 4 else 0.3))
    puff(L, 16 + t * 2, y, rad, a, seed=f + 40)
    if f >= 2:
        puff(L, 13, y + rad + 2, rad * 0.5, a * 0.8, seed=f + 50)
    return L


def fx_blast(f):
    L = fxl('fx_blast')
    cx, cy = 28, 40
    r = rng(500 + f)
    if f == 0:
        disc(L, cx, cy - 4, 7, P['gl1'], 5); disc(L, cx, cy - 4, 4, P['gl0'], 3)
        for k in range(8):
            ang = k * math.pi / 4
            for d in range(7, 11):
                L.set(int(cx + math.cos(ang) * d), int(cy - 4 + math.sin(ang) * d * 0.7), P['gl0'])
        return L
    if f in (1, 2):
        R = 13 if f == 1 else 16
        # smoke rim then fire
        puff(L, cx, cy - R * 0.7, R, 1.0, seed=7)
        fire = {}
        for dy in range(-R, R + 1):
            for dx in range(-R, R + 1):
                d = math.hypot(dx, dy * 1.15) + r.uniform(-1.5, 1.5)
                if d < R * (0.85 if f == 1 else 0.6):
                    c = P['gl0'] if d < R * 0.35 else (P['gl1'] if d < R * 0.6 else P['gl2'])
                    L.set(int(cx + dx), int(cy - R * 0.7 + dy), c)
        # ground scorch ring
        for x in range(-R - 4, R + 5):
            yy = cy + 2 + int(abs(x) * 0.1)
            if r.random() < 0.6:
                L.set(cx + x, yy, P['ol2'])
        # debris
        for k in range(10):
            ang = r.uniform(math.pi, 2 * math.pi)
            d = r.uniform(R, R + 8)
            L.set(int(cx + math.cos(ang) * d), int(cy - R * 0.5 + math.sin(ang) * d), r.choice([P['ol'], P['st5'], P['gl2']]))
        return L
    # smoke stages
    R = {3: 16, 4: 17, 5: 15}[f]
    up = {3: 4, 4: 9, 5: 14}[f]
    a = {3: 1.0, 4: 0.85, 5: 0.5}[f]
    def dark_puff(xc, yc, rad, al, sd):
        rr = rng(sd)
        lumps = [(xc + rr.uniform(-rad, rad) * 0.55, yc + rr.uniform(-rad, rad) * 0.4, rad * rr.uniform(0.45, 0.7)) for _ in range(5)]
        lumps.append((xc, yc, rad * 0.7))
        return cloud(L, lumps, (P['sm2'], P['sm3'], P['sm4']), al, edge=P['ol2'])
    dark_puff(cx, cy - R * 0.7 - up, R * 0.9, a, 9 + f)
    if f == 3:
        for dy in range(-4, 5):
            for dx in range(-5, 6):
                if math.hypot(dx, dy) < 4 + r.uniform(-1, 1):
                    L.set(cx + dx, int(cy - 8 + dy), P['gl2'] if math.hypot(dx, dy) > 2 else P['gl1'])
    return L


def fx_beam():
    w, h, ax, ay, n, ms = FX['fx_beam']
    L = Layer(w, h, ax, ay)
    # cone from the apex (8, 8) to a ground pool centred at (104, 80), drawn in 3 alpha bands
    pc = (104, 80); prx, pry = 34, 17
    col = P['gl0']
    for y in range(h):
        for x in range(w):
            # pool
            dpool = ((x + 0.5 - pc[0]) / prx) ** 2 + ((y + 0.5 - pc[1]) / pry) ** 2
            # cone: angle around the axis apex->pool centre
            vx, vy = x + 0.5 - ax, y + 0.5 - ay
            axx, axy = pc[0] - ax, pc[1] - ay
            al = math.hypot(axx, axy)
            t = (vx * axx + vy * axy) / (al * al)
            if t < 0:
                continue
            perp = abs(vx * axy - vy * axx) / al
            half = 1.5 + t * 26
            a = 0
            if 0 <= t <= 1.0 and perp <= half:
                k = perp / half
                a = 54 if k < 0.45 else (38 if k < 0.8 else 24)
                a = int(a * (0.75 + 0.25 * (1 - t)))
            if dpool <= 1:
                pa = 70 if dpool < 0.35 else (52 if dpool < 0.75 else 34)
                a = max(a, pa)
            if a:
                # ordered dither on the outermost band keeps the edge soft but pixel-crisp
                if a <= 26 and (x + y) % 2:
                    continue
                L.set(x, y, (col[0], col[1], col[2], a))
    return L


def fx_overrun(f):
    L = fxl('fx_overrun_smoke')
    w, h, ax, ay, n, ms = FX['fx_overrun_smoke']
    period = 18
    shift = 3 * f
    # embers / fire at the base
    r = rng(f)
    for k in range(7):
        x = ax + r.randint(-9, 9); y = ay - r.randint(0, 5)
        L.set(x, y, P['gl2'] if k % 3 else P['gl1'])
        L.set(x, y - 1, P['gl3'])
    period = 12
    shift = 2 * f
    lumps = []
    for i in range(-1, 9):
        yb = ay - 4 - (i * period + shift)
        if yb < 10 or yb > ay - 2:
            continue
        hgt = (ay - yb) / (h - 10.0)
        rad = 5 + hgt * 9
        k = (i * period + shift)
        drift = math.sin(k * 0.09) * 3 + hgt * 7
        if yb - rad < 2 or yb + 3 + rad * 0.6 > h - 3:
            continue
        lumps.append((ax + drift, yb, rad))
        lumps.append((ax + drift + rad * 0.5 * (1 if i % 2 else -1), yb + 3, rad * 0.6))
    # lower column opaque, upper part lighter (thinning)
    lo = [l for l in lumps if l[1] > ay - h * 0.55]
    hi = [l for l in lumps if l[1] <= ay - h * 0.55]
    cloud(L, hi, (P['sm2'], P['sm3'], P['sm4']), 0.6, edge=P['sm4'])
    cloud(L, lo, (P['sm3'], P['sm4'], P['ol2']), 0.92, edge=P['ol'])
    for k in range(7):
        x = ax + r.randint(-8, 8); y = ay - r.randint(0, 4)
        L.set(x, y, P['gl2'] if k % 3 else P['gl1'])
        L.set(x, y - 1, P['gl3'])
    return L


def fx_spark(f):
    L = fxl('fx_spark')
    r = rng(700)
    cx = cy = 8
    for k in range(7):
        ang = r.uniform(0, 2 * math.pi)
        sp = r.uniform(0.8, 1.2)
        d = (f + 1) * 1.8 * sp
        x = cx + math.cos(ang) * d; y = cy + math.sin(ang) * d + f * f * 0.3
        c = P['tz0'] if f == 0 else (P['gl0'] if f == 1 else (P['gl1'] if f == 2 else P['gl2']))
        L.set(int(x), int(y), c)
        if f < 2:
            L.set(int(cx + math.cos(ang) * d * 0.6), int(cy + math.sin(ang) * d * 0.6), P['gl1'])
    if f == 0:
        disc(L, cx, cy, 2, P['gl0'])
    return L


def build_fx():
    gens = {'pj_shell': fx_shell, 'pj_tracer': fx_tracer, 'fx_arc': fx_arc, 'fx_arc_bolt': fx_arc_bolt,
            'fx_steam': fx_steam, 'fx_blast': fx_blast, 'fx_overrun_smoke': fx_overrun, 'fx_spark': fx_spark}
    for sid, (w, h, ax, ay, n, ms) in FX.items():
        if sid == 'fx_beam':
            add(sid, [fx_beam().im], ax, ay, ms, alpha='pre-multiplied low alpha; additive or normal blend')
            continue
        extra = {}
        if sid in ('fx_overrun_smoke',):
            extra['loop'] = True
        if sid in ('fx_steam', 'fx_blast', 'fx_spark', 'fx_arc'):
            extra['loop'] = False
        add(sid, [gens[sid](i).im for i in range(n)], ax, ay, ms, **extra)


def build_real():
    build_walls()
    build_gates()
    build_towers()
    build_fx()


if __name__ == '__main__':
    stub = '--stub' in sys.argv
    if stub:
        build_stub()
    else:
        build_real()
    out = OUT
    if '--out' in sys.argv:
        out = sys.argv[sys.argv.index('--out') + 1]
    sheet, man = pack(stub)
    write(sheet, man, out)
