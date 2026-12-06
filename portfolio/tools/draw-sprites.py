#!/usr/bin/env python3
"""Original sprites for the ids the FREE Steampunk City Kit does not contain, drawn to match the kit.

Not run on its own: tools/pack-atlas.py imports `build(kit, K)` and packs the result with the kit pieces.

How the buildings are made (so they read as the same game as the kit buildings beside them):
  * Walls are built from REAL kit storeys. Each kit wall face is unsheared into "face space" (kitlib.rectify), whole
    storeys (ground floor, middle floor, top floor + roof) are restacked, recoloured within the kit palette and
    sheared back onto the same 2x2 footprint. Pixel density, outline colour, brick courses, quoins, window style and
    the light direction (SW face lit, SE face shaded) are therefore the kit's own.
  * New parts (clock stage + spire, mooring mast, glass dome, signboards, open doors, tram, market stall, signpost)
    are drawn pixel by pixel with colours sampled from the kit (kitlib palette lists), 1 px dark-violet outline,
    SW faces lit and SE faces one step darker, like the kit.
  * Every building sits on the kit footprint: ground point = centre of the 2x2 diamond (CONTRACTS §2).
"""
import importlib.util, os
from PIL import Image, ImageDraw

_spec = importlib.util.spec_from_file_location('kitlib', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'kitlib.py'))
K = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(K)

OY = 320                      # headroom added above the kit's 240x480 building cell (landmarks are taller)
CW, CH = 240, 480 + OY
GL = (56, 448 + OY)           # left (SW) face origin: left corner column, its base row
GR = (120, 479 + OY)          # right (SE) face origin: front corner column, its base row
ANCHOR = (120, 448 + OY)      # centre of the 2x2 footprint diamond



# ------------------------------------------------------------------------------------------------ kit sources

class Src:
    """A kit building, smoke removed, placed in the tall canvas, with both faces unsheared."""
    def __init__(self, kit, piece):
        img, ch = K.clean_smoke(kit.frames(piece))
        self.piece = piece
        self.h = kit.cat[piece]['h']
        self.img = Image.new('RGBA', (CW, CH)); self.img.alpha_composite(img, (0, OY))
        self.chimneys = [(x, y + OY) for x, y in ch]
        self.L = K.rectify(self.img, 'L', *GL, W=64, H=CH)
        self.R = K.rectify(self.img, 'R', *GR, W=64, H=CH)


def base_y(x):
    """Wall base row for a face column of the 2x2 footprint (None off the faces)."""
    if 56 <= x < 120:
        return GL[1] + (x - 56) // 2
    if 120 <= x < 184:
        return GR[1] - (x - 120) // 2
    return None


def recoloured(img, mapping):
    img = img.copy()
    if mapping:
        K.recolour(img, mapping)
    return img


# ------------------------------------------------------------------------------------------------ composer

class Building:
    def __init__(self):
        self.img = Image.new('RGBA', (CW, CH))
        self.L = Image.new('RGBA', (64, CH - K.VMIN)); self.R = Image.new('RGBA', (64, CH - K.VMIN))
        self.v = K.VMIN
        self.chimneys = []
        self.parts = []
        self.door = None

    def band(self, srcL, a, b, srcR=None, ra=None, rb=None, wall=None, wallR=None):
        """Stack one storey: rows a..b of srcL's SW face and ra..rb of srcR's SE face, at the current height."""
        srcR = srcR or srcL; ra = a if ra is None else ra; rb = b if rb is None else rb
        v0 = self.v
        K.fset_band(self.L, recoloured(K.fband(srcL.L, a, b), wall), v0)
        K.fset_band(self.R, recoloured(K.fband(srcR.R, ra, rb), wallR if wallR is not None else wall), v0)
        self.v = v0 + (b - a)
        for s in (srcL.piece, srcR.piece):
            if s not in self.parts:
                self.parts.append(s)
        return self

    def top(self, src, vf, wall=None, roof=None, keep_chimneys=True, clip=None):
        """Everything of `src` at or above face height vf (top storey walls + roof), lifted to the current height."""
        shift = self.v - vf
        part = Image.new('RGBA', (CW, CH))
        sp = src.img.load(); pp = part.load()
        for x in range(CW):
            b = base_y(x)
            if b is None:  # off the faces (eaves, side stacks): keep only what is above the cut line
                b = base_y(56) if x < 56 else base_y(183)
                edge = True
            else:
                edge = False
            for y in range(CH):
                c = sp[x, y]
                if not c[3]:
                    continue
                v = b - y
                if v < vf:
                    continue
                if clip and clip(x, y):
                    continue
                is_wall = (not edge) and v < src.h - 2
                m = wall if is_wall else roof
                if m and c[:3] in m:
                    c = K.rgba(m[c[:3]], c[3])
                ny = y - shift
                if 0 <= ny < CH:
                    pp[x, ny] = c
        self.img.alpha_composite(part)
        if keep_chimneys:
            self.chimneys += [(x, y - shift) for x, y in src.chimneys if (base_y(min(max(x, 56), 183)) - y) >= vf]
        if src.piece not in self.parts:
            self.parts.append(src.piece)
        self.top_v = self.v + (src.h - vf)
        return self

    def flatten(self):
        """Shear the stacked storeys into the cell, then re-read both faces from the finished image for painting."""
        K.shear(self.L, self.img, 'L', *GL)
        K.shear(self.R, self.img, 'R', *GR)
        self.refresh()
        return self

    def refresh(self):
        self.L = K.rectify(self.img, 'L', *GL, W=64, H=CH)
        self.R = K.rectify(self.img, 'R', *GR, W=64, H=CH)

    def commit(self):
        K.shear(self.L, self.img, 'L', *GL)
        K.shear(self.R, self.img, 'R', *GR)

    def set_door(self, side, u0, u1, v0, v1):
        self.door = (side, u0, u1, v0, v1)

    def door_rect(self):
        side, u0, u1, v0, v1 = self.door
        o = GL if side == 'L' else GR
        return K.face_rect_to_cell(side, o[0], o[1], u0, u1, v0, v1)


# ------------------------------------------------------------------------------------------------ face painting

def frect(face, u0, u1, v0, v1, c):
    for u in range(u0, u1):
        for v in range(v0, v1):
            K.fput(face, u, v, c)


def signboard(face, text, uc, v0, board=(76, 46, 38), ink=K.LIT[0], trim=K.BRASS[1], pad=3, span=None):
    """Fascia board with pixel lettering, centred on face column uc; v0 = bottom row of the board.
    span=(u0, u1) makes a full-width shop fascia instead of a board sized to the text."""
    w = K.text_width(text) + 2 * pad
    u0 = uc - w // 2
    if span:
        u0, w = span[0], span[1] - span[0]
        pad = (w - K.text_width(text)) // 2
    h = 5 + 2 * 2
    frect(face, u0 - 1, u0 + w + 1, v0 - 1, v0 + h + 1, K.OUT)
    frect(face, u0, u0 + w, v0, v0 + h, trim)
    frect(face, u0 + 1, u0 + w - 1, v0 + 1, v0 + h - 1, board)
    K.draw_text(face, text, u0 + pad, v0 + h - 3, ink, shadow=K.OUT2)


def open_door(face, u0, u1, v0, v1, hinge='L'):
    """Paint an open doorway: dark hall, warm lamp light on the floor, the door leaf folded back against the jamb."""
    leaf = K.fget(face, (u0 + u1) // 2, (v0 + v1) // 2)
    leaf2 = K.fget(face, (u0 + u1) // 2 + 1, (v0 + v1) // 2 + 3)
    for u in range(u0, u1):
        for v in range(v0, v1):
            K.fput(face, u, v, K.OUT2)
    # warm light spilling across the floor and up the back wall
    for u in range(u0 + 1, u1 - 1):
        K.fput(face, u, v0, K.LIT[2]); K.fput(face, u, v0 + 1, K.LIT[1])
        if (u - u0) % 2 == 0:
            K.fput(face, u, v0 + 2, (126, 80, 52))
    lu = (u0 + u1) // 2
    for du in (-1, 0, 1):
        K.fput(face, lu + du, v1 - 5, K.LIT[0])
    K.fput(face, lu, v1 - 4, K.LIT[1]); K.fput(face, lu, v1 - 6, K.LIT[1])
    # folded leaf: 3 px strip against the hinge side
    lu0 = u0 if hinge == 'L' else u1 - 3
    for u in range(lu0, lu0 + 3):
        for v in range(v0, v1):
            K.fput(face, u, v, leaf if u != lu0 + (2 if hinge == 'L' else 0) else K.OUT)
    if leaf2 and leaf2[3]:
        K.fput(face, lu0 + 1, (v0 + v1) // 2, K.BRASS[0])


def arch_door(face, u0, u1, v0, v1, frame=K.STONE[1], frame_dark=K.STONE[4]):
    """A tall arched doorway with a stone surround and glazed fanlight (station / bank entrances)."""
    w = u1 - u0; r = w // 2; uc = u0 + r
    def inside(u, v, grow=0):
        if v < v1 - r:
            return u0 - grow <= u < u1 + grow and v0 <= v
        du = u + 0.5 - (u0 + w / 2); dv = v - (v1 - r)
        return du * du + dv * dv <= (r + grow) ** 2 and v0 <= v
    for u in range(u0 - 4, u1 + 4):
        for v in range(v0, v1 + 5):
            if inside(u, v, 3):
                K.fput(face, u, v, frame if (u + v) % 7 else frame_dark)
    for u in range(u0 - 4, u1 + 4):
        for v in range(v0, v1 + 5):
            if inside(u, v, 1) and not inside(u, v, 0):
                K.fput(face, u, v, K.OUT)
    for u in range(u0, u1):
        for v in range(v0, v1 + 2):
            if inside(u, v):
                fan = v >= v1 - r + 2
                if fan:
                    c = K.GLASS[0] if (u - uc) % 4 else K.OUT
                    if v == v1 - r + 2:
                        c = K.OUT
                else:
                    c = (126, 80, 52) if (u - u0) % 6 else (76, 46, 38)
                    if u == uc or u == uc - 1:
                        c = K.OUT
                K.fput(face, u, v, c)
    K.fput(face, uc - 3, v0 + 12, K.BRASS[0]); K.fput(face, uc + 2, v0 + 12, K.BRASS[0])
    return (u0, u1, v0, v1 - r + 2)


def clock_dial(face, uc, vc, r=10):
    """Clock face: brass ring, cream dial, hour ticks and hands. Drawn in face space so it shears into an iso ellipse."""
    for u in range(uc - r - 2, uc + r + 3):
        for v in range(vc - r - 2, vc + r + 3):
            du = u - uc; dv = v - vc; d2 = du * du + dv * dv
            if d2 <= (r + 1.5) ** 2:
                c = K.OUT
                if d2 <= (r + 0.5) ** 2: c = K.BRASS[1]
                if d2 <= (r - 1.0) ** 2: c = K.BRASS[0] if d2 > (r - 1.8) ** 2 else K.STONE[0]
                if d2 <= (r - 2.0) ** 2: c = K.STONE[0] if (du + dv) % 5 else (217, 191, 143)
                K.fput(face, u, v, c)
    for (du, dv) in [(0, r - 3), (r - 3, 0), (0, -(r - 3)), (-(r - 3), 0)]:
        K.fput(face, uc + du, vc + dv, K.OUT)
    for i in range(1, r - 3):       # minute hand up
        K.fput(face, uc, vc + i, K.OUT)
    for i in range(1, r - 5):       # hour hand to the right
        K.fput(face, uc + i, vc - i // 2, K.OUT)
    K.fput(face, uc, vc, K.BRASS[3])


def strip_face(src_face, cols, a, b):
    """Assemble a narrow face from column ranges of a kit face, rows a..b: cols = [(u0, u1), ...]."""
    w = sum(c1 - c0 for c0, c1 in cols)
    out = Image.new('RGBA', (w, b - a))
    x = 0
    for c0, c1 in cols:
        out.paste(K.fband(src_face, a, b).crop((c0, 0, c1, b - a)), (x, 0)); x += c1 - c0
    return out


def shear_small(img, face_img, side, x0, y0):
    """Shear a narrow face (any width) whose bottom row is v=0 into the cell. Left: x0,y0 = left corner base.
    Right: x0 = first column, y0 = its base row."""
    W, H = face_img.size
    src = face_img.load(); dst = img.load()
    for u in range(W):
        x = x0 + u
        base = y0 + u // 2 if side == 'L' else y0 - u // 2
        for v in range(H):
            c = src[u, H - 1 - v]
            y = base - v
            if c[3] and 0 <= x < img.width and 0 <= y < img.height:
                dst[x, y] = c


def pyramid(img, cx, yb, half, height, lit=K.SLATE[0], dark=K.SLATE[2], ridge=K.BRASS[1], courses=K.SLATE[3]):
    """Pyramid roof over a square: base diamond with front corner at (cx, yb), corners half-width `half`."""
    d = ImageDraw.Draw(img)
    left = (cx - half, yb - half // 2); right = (cx + half, yb - half // 2); front = (cx, yb)
    apex = (cx, yb - half // 2 - height)
    d.polygon([left, front, apex], fill=K.rgba(lit))
    d.polygon([front, right, apex], fill=K.rgba(dark))
    # slate courses parallel to the eaves
    px = img.load()
    for y in range(apex[1], yb + 1):
        for x in range(cx - half, cx + half + 1):
            c = px[x, y]
            if c[:3] == lit[:3] or c[:3] == dark[:3]:
                # distance up from the eave line measured vertically
                if x <= cx:
                    eave = left[1] + (x - left[0]) // 2
                else:
                    eave = right[1] + (right[0] - x) // 2
                k = eave - y
                if k % 5 == 4:
                    px[x, y] = K.rgba(courses if x <= cx else (31, 34, 52))
                elif k % 5 == 2 and (x + (k // 5) * 2) % 6 == 0:
                    px[x, y] = K.rgba(courses if x <= cx else (31, 34, 52))
    d.line([left, front, right], fill=K.OUT)
    d.line([left, apex, right], fill=K.OUT)
    d.line([front, apex], fill=K.rgba(ridge))
    return apex


# ------------------------------------------------------------------------------------------------ recolour schemes

STONE_WALL = {  # red brick -> pale limestone ashlar (bank)
    (180, 100, 60): (210, 203, 191), (160, 74, 54): (176, 164, 142), (148, 72, 58): (176, 164, 142),
    (108, 52, 40): (138, 111, 98), (106, 46, 36): (138, 111, 98), (94, 44, 44): (126, 116, 104),
    (76, 46, 38): (112, 90, 68), (116, 72, 74): (126, 116, 104), (78, 52, 54): (112, 90, 68),
    (176, 164, 142): (217, 191, 143), (126, 116, 104): (172, 142, 96),
}
YELLOW_BRICK = {  # London stock brick (market hall)
    (180, 100, 60): (217, 191, 143), (160, 74, 54): (172, 142, 96), (148, 72, 58): (172, 142, 96),
    (108, 52, 40): (112, 90, 68), (106, 46, 36): (112, 90, 68), (94, 44, 44): (107, 74, 38), (76, 46, 38): (76, 46, 38),
}
BLUE_BRICK = {  # engineering brick (laboratory, sky dock)
    (180, 100, 60): (116, 72, 74), (160, 74, 54): (116, 72, 74), (148, 72, 58): (116, 72, 74),
    (108, 52, 40): (78, 52, 54), (106, 46, 36): (78, 52, 54), (94, 44, 44): (78, 52, 54), (76, 46, 38): (42, 48, 64),
}
SLATE_TO_COPPER = {(72, 80, 106): (47, 106, 82), (70, 80, 99): (47, 106, 82), (47, 51, 72): (30, 68, 56), (42, 48, 64): (30, 68, 56)}
TILE_TO_SLATE = {(180, 100, 60): (72, 80, 106), (160, 74, 54): (72, 80, 106), (148, 72, 58): (70, 80, 99),
                 (126, 80, 52): (70, 80, 99), (108, 52, 40): (47, 51, 72), (106, 46, 36): (47, 51, 72),
                 (94, 44, 44): (42, 48, 64), (76, 46, 38): (42, 48, 64)}
SLATE_TO_TILE = {(72, 80, 106): (180, 100, 60), (70, 80, 99): (160, 74, 54), (47, 51, 72): (108, 52, 40), (42, 48, 64): (94, 44, 44)}
GREEN_TO_MAROON = {(47, 106, 82): (116, 72, 74), (30, 68, 56): (78, 52, 54)}
GREEN_TO_RED = {(47, 106, 82): (156, 52, 56), (30, 68, 56): (106, 46, 36)}
GREEN_TO_WOOD = {(47, 106, 82): (126, 80, 52), (30, 68, 56): (107, 74, 38)}


def merge(*maps):
    m = {}
    for x in maps:
        if x:
            m.update(x)
    return m


# ------------------------------------------------------------------------------------------------ buildings

def deck(img, Hd, inset=6, colour=K.SLATE[0]):
    """Repaint a flat roof deck (inside a parapet) at face height Hd and erase anything standing on it."""
    px = img.load()
    for x in range(56 + inset, 184 - inset):
        dx = abs(x - 120)
        top = ANCHOR[1] - 32 + dx // 2 - Hd + inset // 2       # back edge of the deck
        bot = ANCHOR[1] + 32 - dx // 2 - Hd - inset // 2       # front edge
        for y in range(top, bot):
            px[x, y] = K.rgba(colour if (y - top) > 1 else K.SLATE[2])


def clear_above(img, Hd, margin):
    """Erase pixels sticking up above a flat roof's back parapet (kit boiler / stacks) before new roof furniture."""
    px = img.load()
    for x in range(CW):
        dx = abs(x - 120)
        limit = ANCHOR[1] - 32 + min(dx, 64) // 2 - Hd - margin
        for y in range(0, max(0, limit)):
            px[x, y] = (0, 0, 0, 0)


def tower(img, srcs, Hd, storeys, wall_map, top_band=12):
    """A 1x1 square tower standing on the middle of the roof deck (face height Hd). Faces are assembled from kit
    storeys (quoin + bay + quoin columns), so the brickwork matches. Returns the tower top face height."""
    c = srcs['coach']
    Lband = strip_face(c.L, [(0, 9), (24, 38), (55, 64)], 58, 112)
    Rband = strip_face(c.R, [(0, 9), (26, 40), (55, 64)], 58, 112)
    Lband = recoloured(Lband, wall_map); Rband = recoloured(Rband, wall_map)
    W = Lband.width; Hs = Lband.height
    total = Hs * storeys + top_band
    Lf = Image.new('RGBA', (W, total)); Rf = Image.new('RGBA', (W, total))
    for i in range(storeys):
        Lf.alpha_composite(Lband, (0, total - Hs * (i + 1))); Rf.alpha_composite(Rband, (0, total - Hs * (i + 1)))
    # cornice band on top
    for f, lit in ((Lf, True), (Rf, False)):
        d = ImageDraw.Draw(f)
        d.rectangle((0, 0, W - 1, top_band - 1), fill=K.rgba(K.STONE[1] if lit else K.STONE[4]))
        d.line((0, top_band - 3, W - 1, top_band - 3), fill=K.rgba(K.STONE[4] if lit else K.STONE[5]))
        d.line((0, 3, W - 1, 3), fill=K.rgba(K.STONE[0] if lit else K.STONE[1]))
        d.line((0, 0, W - 1, 0), fill=K.OUT)
        d.line((0, 0, 0, total - 1), fill=K.OUT)
    yL = ANCHOR[1] - Hd               # left corner of the 1x1 footprint diamond at deck height: (cx - W, yL)
    x0 = 120 - W
    shear_small(img, Lf, 'L', x0, yL - 0 + 0)
    shear_small(img, Rf, 'R', 120, yL + (W - 1) // 2)
    d = ImageDraw.Draw(img)
    d.line([(x0, yL - total + 1), (x0, yL)], fill=K.OUT)
    d.line([(119 + W, yL - total + 1), (119 + W, yL)], fill=K.OUT)
    return Hd + total, W, Lf, Rf


def make_buildings(kit):
    srcs = {n: Src(kit, p) for n, p in {
        'bakery': 'stb_bakery2', 'coach': 'stb_coachhouse2_door_sw_closed', 'house': 'stb_house3',
        'pub': 'stb_pub2', 'works': 'stb_works2'}.items()}
    S = srcs
    out = {}

    def finish(name, b, door, hinge='L', extra_parts=(), tags=('building', 'enterable'), note=''):
        b.set_door(*door)
        closed = b.img.copy()
        b.refresh()
        side, u0, u1, v0, v1 = door
        open_door(b.L if side == 'L' else b.R, u0, u1, v0, v1, hinge)
        b.commit()
        opened = b.img
        meta = dict(footprintW=2, footprintH=2, door=b.door_rect(), chimneys=[{'x': x, 'y': y} for x, y in b.chimneys],
                    kitParts=list(b.parts) + list(extra_parts), note=note)
        out['bld_' + name] = dict(frames=[closed], anchor=ANCHOR, tags=list(tags), source='original',
                                  states={'open': 'bld_' + name + '__open'}, **meta)
        out['bld_' + name + '__open'] = dict(frames=[opened], anchor=ANCHOR, tags=list(tags), source='original',
                                            states={'open': 'bld_' + name + '__open'}, **meta)

    # ---- clock tower picture house (cinema): limestone, lit shopfront, square clock tower with a slate spire
    b = Building()
    b.band(S['pub'], K.VMIN, 58, wall=merge(STONE_WALL, GREEN_TO_MAROON))
    b.band(S['coach'], 58, 112, wall=STONE_WALL)
    b.top(S['works'], 112, wall=STONE_WALL, roof=None, keep_chimneys=False)
    b.flatten()
    signboard(b.L, 'CINEMA', 0, 46, board=(116, 72, 74), span=(3, 62))
    signboard(b.R, 'PICTURES', 32, 47, board=(78, 52, 54))
    b.commit()
    Hd = b.v + (S['works'].h - 112)
    clear_above(b.img, Hd, 12)
    deck(b.img, Hd + 8)
    Ht, W, Lf, Rf = tower(b.img, S, Hd + 8, 2, STONE_WALL)
    # clock stage: dials on both tower faces (drawn on the narrow faces in face space)
    TL = K.rectify(b.img, 'L', 120 - W, ANCHOR[1] - (Hd + 8), W=W, H=CH)
    TR = K.rectify(b.img, 'R', 120, ANCHOR[1] - (Hd + 8) + (W - 1) // 2, W=W, H=CH)
    vc = (Ht - (Hd + 8)) - 30
    clock_dial(TL, W // 2, vc, 10); clock_dial(TR, W // 2 - 1, vc, 10)
    K.shear(TL, b.img, 'L', 120 - W, ANCHOR[1] - (Hd + 8))
    K.shear(TR, b.img, 'R', 120, ANCHOR[1] - (Hd + 8) + (W - 1) // 2)
    apex = pyramid(b.img, 120, ANCHOR[1] + 16 - Ht + 1 - 0, W + 3, 62)
    d = ImageDraw.Draw(b.img)
    d.line([(apex[0], apex[1]), (apex[0], apex[1] - 12)], fill=K.rgba(K.BRASS[1]))
    d.rectangle((apex[0] - 1, apex[1] - 16, apex[0] + 1, apex[1] - 13), fill=K.rgba(K.BRASS[0]), outline=K.OUT)
    finish('clocktower', b, ('L', 44, 58, 1, 44), tags=('building', 'enterable', 'landmark'),
           note='cinema: pub ground floor (shopfront recoloured), coach-house storey, works parapet, new clock tower + spire')

    # ---- railway station: red brick, arched booking-hall entrance, copper roof, gable clock
    b = Building()
    b.band(S['house'], K.VMIN, 58, srcR=S['coach'])
    b.band(S['house'], 58, 115, srcR=S['coach'], ra=58, rb=115)
    b.top(S['coach'], 58, roof=SLATE_TO_COPPER)
    b.flatten()
    dr = arch_door(b.L, 10, 36, 1, 46)
    signboard(b.L, 'STATION', 30, 50, board=(30, 68, 56))
    b.commit()
    # gable clock: the coach house SE gable has a round window; put a dial there
    b.refresh()
    gv = b.v + 18
    clock_dial(b.R, 32, gv + 0, 7)
    b.commit()
    finish('station', b, ('L', dr[0], dr[1], dr[2], dr[3]), tags=('building', 'enterable', 'landmark'),
           note='coach-house walls + house storey, copper (recoloured slate) roof, new arched entrance and gable clock')

    # ---- sky dock: engineering-brick dock office with a lattice mooring mast, beacon and the kit windsock
    b = Building()
    b.band(S['works'], K.VMIN, 58, wall=BLUE_BRICK)
    b.top(S['works'], 112, wall=BLUE_BRICK, keep_chimneys=False)
    b.flatten()
    signboard(b.R, 'SKY DOCK', 32, 47, board=(42, 48, 64))
    b.commit()
    Hd = b.v + (S['works'].h - 112)
    clear_above(b.img, Hd, 12)
    deck(b.img, Hd + 8)
    mast(b.img, kit, Hd + 8)
    finish('skydock', b, ('L', 10, 52, 0, 53), extra_parts=('dk_windsock',), tags=('building', 'enterable', 'landmark'),
           note='works ground floor + parapet in engineering brick, new lattice mooring mast, kit windsock on top')

    # ---- bank: limestone, three storeys, slate roof
    b = Building()
    b.band(S['house'], K.VMIN, 58, srcR=S['coach'], wall=STONE_WALL)
    b.band(S['house'], 58, 115, srcR=S['coach'], ra=58, rb=115, wall=STONE_WALL)
    b.top(S['coach'], 58, wall=STONE_WALL)
    b.flatten()
    signboard(b.R, 'BANK', 32, 47, board=(30, 68, 56))
    b.commit()
    finish('bank', b, ('L', 8, 26, 1, 44), note='house + coach-house storeys recoloured to limestone, coach-house slate roof')

    # ---- laboratory: engineering brick, works doors, glass dome and a spark mast on the flat roof
    b = Building()
    b.band(S['works'], K.VMIN, 58, wall=BLUE_BRICK)
    b.band(S['coach'], 58, 112, wall=BLUE_BRICK)
    b.top(S['works'], 112, wall=BLUE_BRICK, keep_chimneys=False)
    b.flatten()
    signboard(b.R, 'LABORATORY', 32, 47, board=(42, 48, 64), ink=(170, 184, 188))
    b.commit()
    Hd = b.v + (S['works'].h - 112)
    clear_above(b.img, Hd, 12)
    deck(b.img, Hd + 8)
    dome(b.img, Hd + 8)
    finish('laboratory', b, ('L', 10, 52, 0, 53), note='works ground floor, coach-house storey, works parapet (engineering brick), new glass dome + spark mast')

    # ---- market hall: yellow stock brick, wooden shopfronts with striped awnings, red tiled roof
    b = Building()
    b.band(S['pub'], K.VMIN, 58, wall=merge(YELLOW_BRICK, GREEN_TO_WOOD))
    b.top(S['coach'], 58, wall=YELLOW_BRICK, roof=SLATE_TO_TILE)
    b.flatten()
    signboard(b.L, 'MARKET', 0, 46, board=(156, 52, 56), span=(3, 62))
    awning(b.R, 6, 58, 44)
    b.commit()
    finish('market', b, ('L', 44, 58, 1, 44), note='pub ground floor (wooden shopfronts) + coach-house top floor in stock brick, slate recoloured to red tiles, new fascia and awning')

    # ---- post office: red brick, pillar-box-red shopfront, slate roof, three storeys
    b = Building()
    b.band(S['pub'], K.VMIN, 58, wall=GREEN_TO_RED)
    b.band(S['coach'], 58, 112)
    b.top(S['house'], 115, roof=None)
    b.flatten()
    signboard(b.L, 'POST', 0, 46, board=(156, 52, 56), span=(3, 62))
    signboard(b.R, 'POST OFFICE', 32, 49, board=(156, 52, 56))
    b.commit()
    finish('postoffice', b, ('L', 44, 58, 1, 44), note='pub ground floor (red shopfront), coach-house storey, house top floor + roof')
    return out


def awning(face, u0, u1, v):
    """Striped shop awning painted on the face just above the shop windows."""
    for u in range(u0, u1):
        stripe = ((u - u0) // 4) % 2
        for k in range(5):
            c = (156, 52, 56) if stripe else K.STONE[0]
            if k == 0:
                c = (106, 46, 36) if stripe else K.STONE[3]
            K.fput(face, u, v + k, c)
        K.fput(face, u, v + 5, K.OUT)
        if (u - u0) % 4 == 1:
            K.fput(face, u, v - 1, (106, 46, 36) if stripe else K.STONE[3])
    for k in range(-1, 6):
        K.fput(face, u0 - 1, v + k, K.OUT); K.fput(face, u1, v + k, K.OUT)


def mast(img, kit, Hd):
    """Iron lattice mooring mast on the roof deck: four legs tapering to a brass platform, beacon and windsock."""
    d = ImageDraw.Draw(img)
    cx = 120; gy = ANCHOR[1] - Hd          # deck centre (ground point lifted to deck height)
    Hm = 190
    feet = [(cx - 34, gy), (cx, gy + 17), (cx + 34, gy), (cx, gy - 17)]          # W, S, E, N on the deck
    topy = gy - Hm
    tops = [(cx - 8, topy), (cx, topy + 4), (cx + 8, topy), (cx, topy - 4)]
    iron, iron_l, iron_d = K.SLATE[1], (70, 80, 99), K.SLATE[3]
    # back legs first (N), then braces, then front legs
    def leg(a, b, col):
        d.line([a, b], fill=K.OUT, width=3); d.line([a, b], fill=K.rgba(col), width=1)
    leg(feet[3], tops[3], iron_d)
    leg(feet[0], tops[0], iron_l); leg(feet[2], tops[2], iron)
    # cross bracing on the two visible faces (W-S and S-E), in panels
    n = 7
    for i in range(n):
        t0 = i / n; t1 = (i + 1) / n
        def at(p, q, t):
            return (round(p[0] + (q[0] - p[0]) * t), round(p[1] + (q[1] - p[1]) * t))
        for (fa, ta, fb, tb, col) in ((feet[0], tops[0], feet[1], tops[1], iron_l), (feet[1], tops[1], feet[2], tops[2], iron_d)):
            a0, a1 = at(fa, ta, t0), at(fa, ta, t1); b0, b1 = at(fb, tb, t0), at(fb, tb, t1)
            d.line([a0, b1], fill=K.rgba(col)); d.line([b0, a1], fill=K.rgba(col))
            d.line([a1, b1], fill=K.OUT)
    leg(feet[1], tops[1], iron_l)
    # brass platform ring with railing
    py = topy
    ring = [(cx - 18, py), (cx, py + 9), (cx + 18, py), (cx, py - 9)]
    d.polygon(ring, fill=K.rgba(K.BRASS[3]), outline=K.OUT)
    ring2 = [(cx - 18, py - 2), (cx, py + 7), (cx + 18, py - 2), (cx, py - 11)]
    d.polygon(ring2, fill=K.rgba(K.BRASS[1]), outline=K.OUT)
    for (x, y) in [(cx - 16, py - 3), (cx - 8, py + 1), (cx, py + 5), (cx + 8, py + 1), (cx + 16, py - 3)]:
        d.line([(x, y), (x, y - 6)], fill=K.OUT)
    d.line([(cx - 16, py - 9), (cx, py - 1), (cx + 16, py - 9)], fill=K.rgba(K.BRASS[0]))
    # mooring cone + arm pointing SE with the beacon
    d.polygon([(cx - 5, py - 6), (cx + 5, py - 6), (cx + 2, py - 26), (cx - 2, py - 26)], fill=K.rgba(K.BRASS[1]), outline=K.OUT)
    d.line([(cx - 3, py - 10), (cx - 1, py - 24)], fill=K.rgba(K.BRASS[0]))
    d.rectangle((cx - 2, py - 31, cx + 2, py - 27), fill=K.rgba(K.LIT[2]), outline=K.OUT)
    img.putpixel((cx, py - 30), K.rgba(K.LIT[0]))
    # kit windsock on the platform edge (its pole foot on the ring)
    ws = kit.frame('dk_windsock', 0)
    bb = ws.getbbox()
    piece = ws.crop(bb)
    fx, fy = 88 - bb[0], 144 - bb[1]                      # kit prop ground point inside the crop
    img.alpha_composite(piece, (cx + 12 - fx, py - 2 - fy))


def dome(img, Hd):
    """Glass observatory dome with brass ribs and a spark mast, on the roof deck."""
    cx = 120; gy = ANCHOR[1] - Hd
    R = 30; Rv = 15
    px = img.load()
    # drum
    d = ImageDraw.Draw(img)
    for x in range(cx - R, cx + R + 1):
        dx = x - cx
        yb = gy + round(Rv * (1 - (dx / R) ** 2) ** 0.5)
        for y in range(yb - 8, yb + 1):
            px[x, y] = K.rgba(K.BRASS[1] if x < cx else K.BRASS[3])
        px[x, yb] = K.OUT; px[x, yb - 8] = K.rgba(K.BRASS[0] if x < cx else K.BRASS[1])
    # hemisphere (glass), lit from the upper left
    top = gy - 8
    for x in range(cx - R, cx + R + 1):
        for y in range(top - R - 2, top + Rv + 1):
            dx = (x - cx) / R; dy = (y - top) / R
            # ellipsoid: front half visible
            if dx * dx + dy * dy <= 1 and y <= top + round(Rv * (1 - dx * dx) ** 0.5) - 1:
                shade = -dx * 0.6 - dy * 0.5
                c = K.GLASS[2] if shade > 0.35 else K.GLASS[0] if shade > -0.1 else K.GLASS[1] if shade > -0.5 else K.GLASS[3]
                rib = abs(round((x - cx) / 7.5) * 7.5 - (x - cx)) < 0.6 or (top - y) % 9 == 0
                px[x, y] = K.rgba(K.BRASS[1] if rib and shade > -0.2 else K.BRASS[3] if rib else c)
                if shade > 0.55 and (x + y) % 3 == 0:
                    px[x, y] = K.rgba((170, 184, 188))
    d.ellipse((cx - R, top - R, cx + R, top + R), outline=K.OUT)
    for x in range(cx - R, cx + R + 1):   # cut the lower half of the outline ellipse below the drum top
        dx = (x - cx) / R
        for y in range(top + 1, top + R + 1):
            if y > top + round(Rv * (1 - dx * dx) ** 0.5) - 1 and px[x, y][:3] == K.OUT[:3]:
                px[x, y] = (0, 0, 0, 0) if y > gy + Rv else px[x, y]
    # spark mast with brass balls
    d.line([(cx + 2, top - R), (cx + 2, top - R - 26)], fill=K.OUT, width=3)
    d.line([(cx + 2, top - R), (cx + 2, top - R - 26)], fill=K.rgba(K.BRASS[1]))
    for k, r in ((10, 3), (20, 2)):
        d.ellipse((cx + 2 - r, top - R - k - r, cx + 2 + r, top - R - k + r), fill=K.rgba(K.BRASS[0]), outline=K.OUT)
    d.ellipse((cx - 2, top - R - 34, cx + 6, top - R - 26), fill=K.rgba((223, 230, 230)), outline=K.OUT)
    px[cx + 1, top - R - 32] = K.rgba((255, 255, 255))


# ------------------------------------------------------------------------------------------------ small originals

def make_tram(lamp=None):
    """Steam tram along the grid x axis (the town's tram line runs along x). Its visible end is the +x end:
    lamp=None draws the white headlamp (heading +x), a colour draws a tail lamp (heading -x)."""
    W = 200; H = 160
    img = Image.new('RGBA', (W, H))
    gx, gy = 100, 120                    # ground point
    L = 84; Wd = 30; Hb = 34; roofH = 8  # length along x (px on the face), depth along y, body height
    # left (SW) long side: runs from rear-left to front-right, along +x: x = x0+u, base y = y0 + u//2
    x0 = gx - L // 2 - Wd // 2; y0 = gy - L // 4 + Wd // 4
    side = Image.new('RGBA', (L, Hb + roofH))
    end = Image.new('RGBA', (Wd, Hb + roofH))
    def sp(face, u, v, c):
        if 0 <= u < face.width and 0 <= v < face.height:
            face.putpixel((u, face.height - 1 - v), K.rgba(c))
    green, green_d, cream = (47, 106, 82), (30, 68, 56), (217, 191, 143)
    for f, lit in ((side, True), (end, False)):
        for u in range(f.width):
            for v in range(f.height):
                c = green if lit else green_d
                if 12 <= v <= 14: c = cream if lit else (172, 142, 96)
                if v >= Hb: c = (126, 116, 104) if lit else (112, 90, 68)
                if v < 4: c = (76, 46, 38)
                sp(f, u, v, c)
            sp(f, u, 0, K.OUT); sp(f, u, Hb, K.OUT); sp(f, u, f.height - 1, K.OUT)
    for k in range(6):  # side windows
        u0 = 6 + k * 13
        for u in range(u0, u0 + 9):
            for v in range(17, 30):
                sp(side, u, v, K.GLASS[0] if (u - u0) > 2 or v < 26 else K.GLASS[2])
            sp(side, u, 16, K.OUT); sp(side, u, 30, K.OUT)
        for v in range(16, 31):
            sp(side, u0 - 1, v, K.OUT); sp(side, u0 + 9, v, K.OUT)
    for u in range(8, 22):  # front window + lamp on the end
        for v in range(18, 30):
            sp(end, u, v, K.GLASS[1])
    lc = lamp or K.LIT[0]
    sp(end, 15, 8, lc); sp(end, 16, 8, lc); sp(end, 15, 9, lamp or K.LIT[1])
    for u in range(L):
        sp(side, u, Hb + roofH - 1, K.OUT)
    for v in range(Hb + roofH):
        sp(side, 0, v, K.OUT)
    shear_small(img, side, 'L', x0, y0)
    shear_small(img, end, 'R', x0 + L, y0 + L // 2 - 1)
    d = ImageDraw.Draw(img)
    # roof (top parallelogram) with a clerestory
    a = (x0, y0 - Hb - roofH); b = (x0 + L, y0 + L // 2 - Hb - roofH); c = (x0 + L + Wd, y0 + L // 2 - Wd // 2 - Hb - roofH)
    e = (x0 + Wd, y0 - Wd // 2 - Hb - roofH)
    d.polygon([a, b, c, e], fill=K.rgba((126, 116, 104)), outline=K.OUT)
    d.line([(a[0] + 10, a[1] - 2), (b[0] - 10, b[1] - 2 - 0)], fill=K.rgba(K.STONE[0]))
    # wheels + guard
    for u in (14, L - 18):
        cxw = x0 + u; cyw = y0 + u // 2 + 1
        d.ellipse((cxw - 5, cyw - 6, cxw + 5, cyw + 2), fill=K.rgba((42, 48, 64)), outline=K.OUT)
        d.point((cxw, cyw - 2), fill=K.rgba(K.BRASS[1]))
    # trolley pole + brass headlamp
    pole_base = ((a[0] + c[0]) // 2, (a[1] + c[1]) // 2)
    d.line([pole_base, (pole_base[0] - 26, pole_base[1] - 30)], fill=K.OUT, width=2)
    d.point((pole_base[0] - 26, pole_base[1] - 31), fill=K.rgba(K.BRASS[0]))
    return img, (gx, gy)


def make_signpost():
    img = Image.new('RGBA', (64, 112)); gx, gy = 32, 104
    d = ImageDraw.Draw(img)
    d.ellipse((gx - 6, gy - 3, gx + 6, gy + 3), fill=(23, 21, 18, 96))
    d.rectangle((gx - 2, gy - 70, gx + 1, gy), fill=K.rgba(K.SLATE[2]), outline=K.OUT)
    d.line([(gx - 1, gy - 69), (gx - 1, gy - 1)], fill=K.rgba((70, 80, 99)))
    d.rectangle((gx - 3, gy - 4, gx + 2, gy), fill=K.rgba(K.SLATE[3]), outline=K.OUT)
    d.ellipse((gx - 3, gy - 76, gx + 2, gy - 70), fill=K.rgba(K.BRASS[0]), outline=K.OUT)
    # two finger boards: one along x (pointing SE), one along y (pointing SW)
    for (dx, y, lit) in ((1, gy - 62, True), (-1, gy - 50, False)):
        L = 22
        face = Image.new('RGBA', (L, 8))
        fd = ImageDraw.Draw(face)
        fd.rectangle((0, 0, L - 1, 7), fill=K.rgba(K.BRASS[1] if lit else K.BRASS[3]), outline=K.OUT)
        fd.line((2, 3, L - 5, 3), fill=K.rgba(K.OUT2)); fd.line((2, 4, L - 7, 4), fill=K.rgba(K.OUT2))
        if dx > 0:
            shear_small(img, face, 'L', gx + 1, y)
        else:
            shear_small(img, face.transpose(Image.Transpose.FLIP_LEFT_RIGHT), 'R', gx - L - 1, y + L // 2)
    return img, (gx, gy)


def make_stall():
    """Market stall: wooden counter, produce crates, red-and-cream striped awning on two posts."""
    img = Image.new('RGBA', (80, 96)); gx, gy = 40, 84
    # counter box 0.7 tile: faces 22 wide each
    w = 22; h = 18
    Lf = Image.new('RGBA', (w, h)); Rf = Image.new('RGBA', (w, h))
    for f, lit in ((Lf, True), (Rf, False)):
        fd = ImageDraw.Draw(f)
        fd.rectangle((0, 0, w - 1, h - 1), fill=K.rgba((126, 80, 52) if lit else (107, 74, 38)), outline=K.OUT)
        for u in range(4, w, 5):
            fd.line((u, 1, u, h - 2), fill=K.rgba((107, 74, 38) if lit else (76, 46, 38)))
        fd.line((0, 2, w - 1, 2), fill=K.rgba(K.BRASS[2] if lit else K.BRASS[3]))
    yL = gy - 0
    shear_small(img, Lf, 'L', gx - w, gy - w // 2)
    shear_small(img, Rf, 'R', gx, gy - 1)
    d = ImageDraw.Draw(img)
    top = [(gx - w, gy - w // 2 - h), (gx, gy - h), (gx + w, gy - w // 2 - h), (gx, gy - w - h)]
    d.polygon(top, fill=K.rgba((172, 142, 96)), outline=K.OUT)
    # produce: apples, cabbages, loaves
    for i, (ox, oy, c) in enumerate([(-10, -4, (156, 52, 56)), (-4, -1, (156, 52, 56)), (3, -2, (47, 106, 82)),
                                    (9, -5, (47, 106, 82)), (-2, -8, CREAMY), (5, -9, CREAMY)]):
        x, y = gx + ox, gy - w // 2 - h + oy
        d.ellipse((x - 3, y - 2, x + 3, y + 2), fill=K.rgba(c), outline=K.OUT)
        d.point((x - 1, y - 1), fill=K.rgba((255, 229, 138) if c == CREAMY else (217, 191, 143)))
    # posts and awning
    for (px_, py_) in ((gx - w + 1, gy - w // 2), (gx + w - 1, gy - w // 2)):
        d.line([(px_, py_ - h), (px_, py_ - h - 30)], fill=K.OUT, width=2)
    ay = gy - w // 2 - h - 30
    aw = [(gx - w - 4, ay + 2), (gx, ay + 14), (gx + w + 4, ay + 2), (gx, ay - 10)]
    d.polygon(aw, fill=K.rgba(K.STONE[0]))
    px = img.load()
    for x in range(gx - w - 4, gx + w + 5):
        for y in range(ay - 10, ay + 15):
            if px[x, y][:3] == K.STONE[0][:3] and ((x - (y - ay) * 2) // 6) % 2 == 0:
                px[x, y] = K.rgba((156, 52, 56))
    d.polygon(aw, outline=K.OUT)
    for k in range(0, 2 * w + 8, 6):   # scalloped front edge
        x = gx - w - 4 + k; y = ay + 2 + min(k, 2 * w + 8 - k) // 2 * 0 + (k if k <= w + 4 else 2 * w + 8 - k) // 2
        d.point((x, y + 1), fill=K.OUT)
    return img, (gx, gy)


CREAMY = (232, 196, 106)


def make_fx():
    """Effects: glow (lamp halo at dusk) and beam (lighthouse-style wedge). Soft alpha, kit lamp colours."""
    glow = Image.new('RGBA', (48, 48))
    px = glow.load()
    for y in range(48):
        for x in range(48):
            r = ((x - 23.5) ** 2 + ((y - 23.5) * 1.15) ** 2) ** 0.5 / 24
            if r < 1:
                a = int(150 * (1 - r) ** 2)
                c = K.LIT[0] if r < 0.35 else K.LIT[1]
                px[x, y] = (c[0], c[1], c[2], a)
    beam = Image.new('RGBA', (160, 64))
    px = beam.load()
    for y in range(64):
        for x in range(160):
            half = 4 + x * 0.17
            dy = abs(y - 32)
            if dy < half:
                a = int(110 * (1 - x / 160) * (1 - (dy / half) ** 2))
                px[x, y] = (255, 229, 138, max(0, a))
    return glow, beam


def build(kit, kitlib):
    """Return {id: sprite} for every original id. Sprite: frames, anchor, tags, source, and optional extras."""
    out = make_buildings(kit)
    tram, a = make_tram()
    out['veh_tram_ne'] = dict(frames=[tram], anchor=a, tags=['vehicle', 'tram'], source='original',
                              note='steam tram along the grid x axis, front at +x (screen lower-right)')
    tram2, a2 = make_tram(lamp=(156, 52, 56))
    out['veh_tram_sw'] = dict(frames=[tram2], anchor=a2, tags=['vehicle', 'tram'], source='original',
                              note='same tram on the same axis heading -x (red tail lamp on the visible end)')
    sp, a = make_signpost()
    out['prop_signpost'] = dict(frames=[sp], anchor=a, tags=['street'], source='original')
    st, a = make_stall()
    out['prop_stall'] = dict(frames=[st], anchor=a, tags=['street', 'market'], source='original')
    glow, beam = make_fx()
    out['fx_glow'] = dict(frames=[glow], anchor=(24, 24), tags=['effect'], source='original')
    out['fx_beam'] = dict(frames=[beam], anchor=(0, 32), tags=['effect'], source='original')
    return out
