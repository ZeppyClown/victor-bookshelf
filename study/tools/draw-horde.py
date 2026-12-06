#!/usr/bin/env python3
"""Draw the v0.2 horde atlas (isometric zombies and copper robots) for the study game.

Original art, generated from code: every unit is a small model of parts (balls, rounded boxes, limbs) in its
own body space. Each frame is posed, turned to one of the four iso facings, splatted into a z-buffer, lit from
the top-left, quantised to Mekai-kit colour ramps and outlined 1 px, the way the kit's sprites are. Faces,
buttons, rivets and glows are surface decals placed in body space, so they turn with the body.

  /tmp/lv-kit/venv/bin/python -I tools/draw-horde.py               # writes assets/atlas/horde.{png,json,js}
  /tmp/lv-kit/venv/bin/python -I tools/draw-horde.py --sheet x.png # + labelled 4x contact sheet
  /tmp/lv-kit/venv/bin/python -I tools/draw-horde.py --only hz_small
See docs/HORDE.md.
"""
import json
import math
import os
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets', 'atlas')

# ---------------------------------------------------------------- palette (Mekai kit, see docs/HORDE.md)
def hx(s):
    s = s.lstrip('#')
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))

OUTLINE = hx('181121')          # the kit's outline
SHADOW = (24, 17, 33, 96)       # the kit's ground shadow (Newsboy shadow sheet)
RAMPS = {                       # dark, base, light, highlight
    'copper': ['6c3428', 'b4643c', 'ec9e64', 'f6c08a'],
    'brass':  ['6b4a26', 'b38339', 'e8c46a', 'ffe58a'],
    'steel':  ['2a3040', '465063', '6c7a90', 'aab8bc'],
    'brass_dk': ['4c2e26', '6b4a26', 'b38339', 'e8c46a'],
    'pale':   ['525a74', '8e98ad', 'c9d0db', 'dfe6e6'],
    'soot':   ['16121f', '2a3040', '3b3c55', '525a74'],
    'skin':   ['3c4d4a', '62796f', '8ea585', 'b9cc9c'],   # zombie sage (between kit greens and slate)
    'skin2':  ['3a4752', '5d6f73', '869d93', 'b0c4a8'],   # greyer variant for the big one
    'cream':  ['6e5a50', 'a8957a', 'd9bf8f', 'f0dcae'],
    'plum':   ['2e1d33', '4f3352', '76507a', '9a7398'],
    'navy':   ['1a2340', '1f3050', '305080', '5a84b0'],
    'slate':  ['2a3040', '3b3c55', '525a74', '666b84'],
    'brown':  ['3a241e', '4c2e26', '7e5034', 'b07a46'],
    'leather': ['4c2e26', '6b4a26', '8f6236', 'b07a46'],
    'wood':   ['4c2e26', '7e5034', 'b07a46', 'd9bf8f'],
    'olive':  ['2b3a2c', '3f5442', '5b6e55', '7c8a6a'],
}
RAMPS = {k: [hx(c) for c in v] for k, v in RAMPS.items()}
C = {k: hx(v) for k, v in {
    'eye': 'fbeac0', 'pupil': '181121', 'mouth': '3d1a26', 'tooth': 'dfe6e6', 'socket': '2c3436',
    'cyan': '43f0ff', 'cyan_hi': 'e6ffff', 'cyan_dim': '1e4a55', 'amber': 'ffa040', 'amber_hi': 'fff4d6',
    'amber_mid': 'ffd27a', 'amber_dim': '8a3a2c', 'spark': 'ffe58a', 'spark_hi': 'fff4d6', 'spark_o': 'f6a94e',
    'steam': 'dfe6e6', 'steam_mid': 'c9d0db', 'steam_rim': '8e98ad', 'dust': 'd9bf8f', 'dust_rim': '8a6f62',
    'stitch': '181121', 'patch': '7e5034', 'rivet': 'ffe58a', 'black': '181121', 'white': 'ffffff',
}.items()}

# ---------------------------------------------------------------- projection
K = 1 / math.sqrt(2)
EL = math.radians(30)
VIEW = (K * math.cos(EL), K * math.cos(EL), math.sin(EL))      # towards the camera, world (a, b, z)
def _norm(v):
    l = math.sqrt(sum(c * c for c in v)) or 1
    return tuple(c / l for c in v)
# light from the screen's top-left, a little towards the camera
LIGHT = _norm(tuple(0.62 * l + 0.78 * u + 0.30 * t for l, u, t in zip((-K, K, 0), (0, 0, 1), (K, K, 0))))
DIRS = {'ne': (0, -1), 'nw': (-1, 0), 'se': (1, 0), 'sw': (0, 1)}   # forward vector on the ground grid


def sgnpow(v, p):
    return math.copysign(abs(v) ** p, v)


# ---------------------------------------------------------------- primitives (body space: r right, f forward, z up)
_cache = {}


def ball_points(rr, rf, rz, e=2.0, top_only=False):
    key = ('b', round(rr, 2), round(rf, 2), round(rz, 2), e, top_only)
    if key in _cache:
        return _cache[key]
    pts = []
    m = max(rr, rf, rz)
    nt = max(8, int(math.pi * m / 0.33))
    npp = max(12, int(2 * math.pi * m / 0.33))
    eps = 2.0 / e
    for i in range(nt + 1):
        th = math.pi * i / nt
        if top_only and th > math.pi / 2 + 0.01:
            break
        ct, st = math.cos(th), math.sin(th)
        for j in range(npp):
            ph = 2 * math.pi * j / npp
            cp, sp = math.cos(ph), math.sin(ph)
            x = rr * sgnpow(st, eps) * sgnpow(cp, eps)
            y = rf * sgnpow(st, eps) * sgnpow(sp, eps)
            z = rz * sgnpow(ct, eps)
            nx = sgnpow(st, 2 - eps) * sgnpow(cp, 2 - eps) / rr
            ny = sgnpow(st, 2 - eps) * sgnpow(sp, 2 - eps) / rf
            nz = sgnpow(ct, 2 - eps) / rz
            pts.append(((x, y, z), _norm((nx, ny, nz)), (x / rr, y / rf, z / rz)))
    _cache[key] = pts
    return pts


def _basis(d):
    d = _norm(d)
    a = (0, 0, 1) if abs(d[2]) < 0.9 else (1, 0, 0)
    u = _norm((d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]))
    v = (d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0])
    return d, u, v


class Prim:
    """A part: a list of (point, normal, local-uvw) in body space, a material (name or fn(uvw) -> name)."""

    def __init__(self, pts, mat, bias=0, line=True, name='', glow=None, flat=False):
        self.pts, self.mat, self.bias, self.line, self.name, self.glow, self.flat = pts, mat, bias, line, name, glow, flat


def ball(c, rr, rf=None, rz=None, mat='skin', e=2.0, rot=None, top_only=False, **kw):
    rf = rr if rf is None else rf
    rz = rr if rz is None else rz
    pts = []
    for p, n, uvw in ball_points(rr, rf, rz, e, top_only):
        if rot:
            p, n = rot(p), rot(n)
        pts.append(((p[0] + c[0], p[1] + c[1], p[2] + c[2]), n, uvw))
    return Prim(pts, mat, **kw)


def limb(p0, p1, r0, r1=None, mat='skin', caps=True, **kw):
    r1 = r0 if r1 is None else r1
    d = tuple(b - a for a, b in zip(p0, p1))
    L = math.sqrt(sum(c * c for c in d)) or 0.01
    dd, u, v = _basis(d)
    pts = []
    nt = max(2, int(L / 0.3))
    for i in range(nt + 1):
        t = i / nt
        r = r0 + (r1 - r0) * t
        na = max(8, int(2 * math.pi * r / 0.3))
        for j in range(na):
            a = 2 * math.pi * j / na
            n = tuple(math.cos(a) * u[k] + math.sin(a) * v[k] for k in range(3))
            p = tuple(p0[k] + d[k] * t + n[k] * r for k in range(3))
            pts.append((p, n, (t, math.cos(a), math.sin(a))))
    if caps:
        for c, r, t in ((p0, r0, 0.0), (p1, r1, 1.0)):
            for p, n, _ in ball_points(r, r, r):
                pts.append(((p[0] + c[0], p[1] + c[1], p[2] + c[2]), n, (t, 0, 0)))
    return Prim(pts, mat, **kw)


def disc(c, rr, rf, h, mat, **kw):
    """Flat cylinder (hat brim, base plate) centred at c, axis up."""
    pts = []
    m = max(rr, rf)
    na = max(12, int(2 * math.pi * m / 0.3))
    for j in range(na):
        a = 2 * math.pi * j / na
        ca, sa = math.cos(a), math.sin(a)
        n = _norm((ca / rr, sa / rf, 0))
        for k in range(int(h / 0.3) + 1):
            z = -h / 2 + h * k / max(1, int(h / 0.3))
            pts.append(((c[0] + rr * ca, c[1] + rf * sa, c[2] + z), n, (ca, sa, 0)))
    nr = max(2, int(m / 0.3))
    for i in range(nr + 1):
        s = i / nr
        for j in range(max(6, int(na * s))):
            a = 2 * math.pi * j / max(6, int(na * s))
            for zz, nz in ((h / 2, 1), (-h / 2, -1)):
                pts.append(((c[0] + rr * s * math.cos(a), c[1] + rf * s * math.sin(a), c[2] + zz), (0, 0, nz), (s, 0, nz)))
    return Prim(pts, mat, **kw)


def rot_pitch(angle, pivot=(0, 0, 0)):
    """Rotate around the body's right axis: positive tips the top forward."""
    ca, sa = math.cos(angle), math.sin(angle)
    def f(p, pv=pivot):
        r, y, z = p[0] - pv[0], p[1] - pv[1], p[2] - pv[2]
        return (r + pv[0], y * ca + z * sa + pv[1], -y * sa + z * ca + pv[2])
    return f


def rot_roll(angle, pivot=(0, 0, 0)):
    """Rotate around the forward axis: positive tips the top to the right."""
    ca, sa = math.cos(angle), math.sin(angle)
    def f(p, pv=pivot):
        r, y, z = p[0] - pv[0], p[1] - pv[1], p[2] - pv[2]
        return (r * ca + z * sa + pv[0], y + pv[1], -r * sa + z * ca + pv[2])
    return f


def rot_yaw(angle, pivot=(0, 0, 0)):
    ca, sa = math.cos(angle), math.sin(angle)
    def f(p, pv=pivot):
        r, y, z = p[0] - pv[0], p[1] - pv[1], p[2] - pv[2]
        return (r * ca - y * sa + pv[0], r * sa + y * ca + pv[1], z + pv[2])
    return f


def vec_only(fn):
    """Turn a point transform into a normal transform (drop the pivot)."""
    o = fn((0, 0, 0))
    return lambda n: tuple(a - b for a, b in zip(fn(n), o))


class Model:
    def __init__(self):
        self.prims, self.decals, self.fx = [], [], []

    def add(self, *ps):
        self.prims.extend(ps)

    def decal(self, p, col, size=1, glow=False, z_slack=1.4):
        self.decals.append((p, col, size, glow, z_slack))

    def transform(self, fn):
        """Apply a rigid transform (e.g. a fall) to everything, including decals and fx anchors."""
        nf = vec_only(fn)
        for pr in self.prims:
            pr.pts = [(fn(p), nf(n), u) for p, n, u in pr.pts]
        self.decals = [(fn(p),) + d[1:] for d in self.decals for p in [d[0]]]
        self.fx = [(fx[0], fn(fx[1])) + tuple(fx[2:]) for fx in self.fx]


# ---------------------------------------------------------------- renderer
def tone_of(lum):
    if lum < 0.12:
        return 0
    if lum < 0.58:
        return 1
    if lum < 0.90:
        return 2
    return 3


def render(model, d, W, H, ax, ay, shadow=(9, 4)):
    F = DIRS[d]
    R = (-F[1], F[0])
    zb = {}

    def proj(p):
        a = p[0] * R[0] + p[1] * F[0]
        b = p[0] * R[1] + p[1] * F[1]
        sx = (a - b) * K + ax
        sy = (a + b) * K * 0.5 - p[2] + ay
        near = (a + b) * VIEW[0] + p[2] * VIEW[2]
        return sx, sy, near, a, b

    for pid, pr in enumerate(model.prims):
        for p, n, uvw in pr.pts:
            na = n[0] * R[0] + n[1] * F[0]
            nb = n[0] * R[1] + n[1] * F[1]
            if na * VIEW[0] + nb * VIEW[1] + n[2] * VIEW[2] < -0.15:
                continue
            sx, sy, near, a, b = proj(p)
            x, y = int(math.floor(sx + 0.5)), int(math.floor(sy + 0.5))
            cur = zb.get((x, y))
            if cur is None or near > cur[0]:
                lum = na * LIGHT[0] + nb * LIGHT[1] + n[2] * LIGHT[2]
                zb[(x, y)] = (near, pid, lum, uvw)
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    px = img.load()
    # tones
    tone = {}
    for (x, y), (near, pid, lum, uvw) in zb.items():
        pr = model.prims[pid]
        t = 1 if pr.flat else tone_of(lum)
        t += pr.bias
        tone[(x, y)] = t
    # cast shadow: a nearer part directly above or left darkens one step
    for (x, y), (near, pid, lum, uvw) in zb.items():
        for q in ((x, y - 1), (x - 1, y), (x, y - 2)):
            o = zb.get(q)
            if o and o[1] != pid and o[0] > near + 1.6 and model.prims[o[1]].line:
                tone[(x, y)] -= 1
                break
    lines = set()
    for (x, y), (near, pid, lum, uvw) in zb.items():
        for q in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            o = zb.get(q)
            if o and o[1] != pid and o[0] > near + 3.2 and model.prims[o[1]].line:
                lines.add((x, y))
                break
    for (x, y), (near, pid, lum, uvw) in zb.items():
        if not (0 <= x < W and 0 <= y < H):
            continue
        pr = model.prims[pid]
        if (x, y) in lines:
            px[x, y] = OUTLINE + (255,)
            continue
        mat = pr.mat(uvw) if callable(pr.mat) else pr.mat
        if mat in C:
            px[x, y] = C[mat] + (255,)
            continue
        ramp = RAMPS[mat]
        px[x, y] = ramp[max(0, min(3, tone[(x, y)]))] + (255,)
    # decals
    for p, col, size, glow, slack in model.decals:
        sx, sy, near, a, b = proj(p)
        x, y = int(math.floor(sx + 0.5)), int(math.floor(sy + 0.5))
        cells = [(x, y)] if size == 1 else [(x + i, y + j) for i in range(size) for j in range(size)]
        for c in cells:
            o = zb.get(c)
            if o is None or near < o[0] - slack or c in lines:
                continue
            if 0 <= c[0] < W and 0 <= c[1] < H:
                px[c] = ((RAMPS[col][2] if col in RAMPS else C[col]) if isinstance(col, str) else col) + (255,)
    # outline
    filled = set(k for k in zb if 0 <= k[0] < W and 0 <= k[1] < H)
    for (x, y) in list(filled):
        for q in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if q not in filled and 0 <= q[0] < W and 0 <= q[1] < H:
                px[q] = OUTLINE + (255,)
    # ground shadow under everything
    if shadow:
        rx, ry = shadow
        for y in range(H):
            for x in range(W):
                if px[x, y][3] == 0 and ((x + 0.5 - ax) / rx) ** 2 + ((y + 0.5 - ay) / ry) ** 2 <= 1:
                    px[x, y] = SHADOW
    # effects (unoutlined): ('puff', p, radius, kind) / ('spark', p, size) / ('pix', p, col)
    for fx in model.fx:
        kind, p = fx[0], fx[1]
        sx, sy, near, a, b = proj(p)
        cx, cy = int(math.floor(sx + 0.5)), int(math.floor(sy + 0.5))
        if kind == 'puff':
            r, style = fx[2], fx[3]
            body = C['steam'] if style == 'steam' else C['dust']
            mid = C['steam_mid'] if style == 'steam' else hx('b8a37f')
            rim = C['steam_rim'] if style == 'steam' else C['dust_rim']
            for y in range(int(cy - r - 2), int(cy + r + 3)):
                for x in range(int(cx - r - 2), int(cx + r + 3)):
                    if not (0 <= x < W and 0 <= y < H):
                        continue
                    dd = math.hypot(x - cx, (y - cy) * 1.15)
                    if dd <= r - 1:
                        px[x, y] = (body if (x - cx) + (y - cy) < r * 0.3 else mid) + (255,)
                    elif dd <= r + 0.2:
                        px[x, y] = rim + (255,)
        elif kind == 'spark':
            size = fx[2]
            pts = [(0, 0, 'spark_hi')]
            if size >= 2:
                pts += [(1, 0, 'spark'), (-1, 0, 'spark'), (0, 1, 'spark'), (0, -1, 'spark')]
            if size >= 3:
                pts += [(2, -1, 'spark_o'), (-2, 1, 'spark_o'), (1, -2, 'spark_o'), (-1, 2, 'spark_o'), (2, 2, 'spark')]
            for dx, dy, col in pts:
                if 0 <= cx + dx < W and 0 <= cy + dy < H:
                    px[cx + dx, cy + dy] = C[col] + (255,)
        elif kind == 'pix':
            if 0 <= cx < W and 0 <= cy < H:
                px[cx, cy] = C[fx[2]] + (255,)
    return img


# ---------------------------------------------------------------- helpers for poses
def lerp(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def add3(a, b):
    return tuple(x + y for x, y in zip(a, b))


def leg(m, hip, foot, lift, thigh_r, shin_r, mat, shoe, shoe_mat, knee_fwd=1.2, bias=0):
    """Hip -> knee -> foot with the knee pushed forward; shoe ball at the foot."""
    foot = (foot[0], foot[1], foot[2] + lift)
    mid = lerp(hip, foot, 0.5)
    knee = (mid[0], mid[1] + knee_fwd + lift * 0.4, mid[2] + lift * 0.3)
    m.add(limb(hip, knee, thigh_r, thigh_r * 0.9, mat=mat, bias=bias, name='thigh'),
          limb(knee, (foot[0], foot[1] - 0.3, foot[2] + 1.6), thigh_r * 0.9, shin_r, mat=mat, bias=bias, name='shin'))
    sr, sf, sz = shoe
    m.add(ball((foot[0], foot[1] + sf * 0.35, foot[2] + sz), sr, sf, sz, mat=shoe_mat, e=2.4, bias=bias, name='shoe'))
    return knee


def walk_feet(f, n, stride, lift, drag=1.0):
    """Two feet, half a cycle apart. Returns [(forward, lift)] for left and right."""
    out = []
    for k, ph0 in enumerate((0.0, math.pi)):
        ph = 2 * math.pi * f / n + ph0
        fwd = stride * math.cos(ph)
        up = max(0.0, -math.sin(ph)) * lift * (drag if k == 1 else 1.0)
        out.append((fwd, up))
    return out


# ================================================================ ZOMBIES
def xform_prim(pr, fn):
    nf = vec_only(fn)
    pr.pts = [(fn(p), nf(n), u) for p, n, u in pr.pts]
    return pr


def humanoid(S, P):
    """Build a humanoid from a spec S (sizes, materials, hooks) and a pose P (feet, hands, lean...)."""
    m = Model()
    bob = P.get('bob', 0)
    hip_z = S['hip_z'] + bob
    sway = P.get('sway', 0.0)
    feet = P.get('feet', [(0, 0), (0, 0)])
    for side, (fwd, up) in zip((-1, 1), feet):
        leg(m, (sway + side * S['hip_w'], 0.0, hip_z), (side * S['foot_w'], fwd, 0.0), up,
            S['thigh'], S['shin'], S['leg_mat'], S['shoe'], S['shoe_mat'], knee_fwd=S.get('knee_fwd', 1.0))
    if S.get('lower'):
        S['lower'](m, S, P, hip_z, sway)
    # upper body, built upright then leaned (pitch) and rolled (waddle) around the hips
    up = Model()
    chest = (sway, S.get('chest_f', 0.0), hip_z + S['torso_dz'])
    up.add(ball(chest, *S['torso'], mat=S['torso_mat'], e=S.get('torso_e', 2.4), name='torso'))
    head_c = (sway + P.get('head_r', 0.0), S['head_f'] + P.get('head_f', 0.0), hip_z + S['head_dz'] + P.get('head_dz', 0))
    tilt = P.get('head_tilt', 0.0)
    no_head = P.get('no_head', False)
    hp = rot_pitch(P.get('head_pitch', S.get('head_pitch', 0.0)), pivot=head_c)
    hrl = rot_roll(tilt, pivot=head_c)
    hr = lambda p: hrl(hp(p))
    neck0 = (sway, chest[1] + 0.4, chest[2] + S['torso'][2] * 0.75)
    if not no_head:
        up.add(limb(neck0, (head_c[0], head_c[1] - 0.8, head_c[2] - S['head'][2] * 0.6), S['neck'],
                    mat=S.get('neck_mat', S['skin']), name='neck'))
        head = xform_prim(ball(head_c, *S['head'], mat=S.get('head_mat', S['skin']), e=S.get('head_e', 2.0),
                               name='head'), hr)
        up.add(head)
        S['hat'](up, S, P, head_c, hr)
        S['face'](up, S, P, head_c, hr)
    if S.get('torso_deco'):
        S['torso_deco'](up, S, P, chest)
    lean = P.get('lean', S.get('lean', 0.0))
    roll = P.get('roll', 0.0)
    tr = rot_pitch(lean, pivot=(sway, 0, hip_z))
    rl = rot_roll(roll, pivot=(sway, 0, 0))
    full = lambda p: rl(tr(p))
    up.transform(full)
    m.prims += up.prims
    m.decals += up.decals
    m.fx += up.fx
    # arms: shoulders follow the lean, hands are posed in body space
    for side, hand in ((-1, P['hand_l']), (1, P['hand_r'])):
        sh = full((sway + side * S['shoulder_w'], chest[1] + 0.2, hip_z + S['shoulder_dz']))
        el = lerp(sh, hand, 0.5)
        el = (el[0] + side * S.get('elbow_out', 0.8), el[1] - 0.4, el[2] - S.get('elbow_drop', 0.8))
        m.add(limb(sh, el, S['upper_r'], S['upper_r'] * 0.92, mat=S['sleeve_mat'], name='upper'),
              limb(el, hand, S['fore_r'], S['fore_r'] * 0.9, mat=S.get('fore_mat', S['skin']), name='fore'),
              ball(add3(hand, (0, 0.4, 0)), *S['hand'], mat=S.get('hand_mat', S['skin']), name='hand'))
    if S.get('extra'):
        S['extra'](m, S, P, hip_z)
    return m


def face_dots(m, head_c, hr, head, spots, back=False):
    """Decals on the head's surface: (dx, dz) across/up the face, placed on the ellipsoid itself."""
    rr, rf, rz = head[:3]
    for dx, dz, col in spots:
        y = rf * math.sqrt(max(0.0, 1 - (dx / rr) ** 2 - (dz / rz) ** 2))
        m.decal(hr((head_c[0] + dx, head_c[1] + (-y if back else y), head_c[2] + dz)), col)


# ---- hz_small: the shambler. Flat cap, faded plum waistcoat, rolled sleeves, arms out, one foot dragging.
def small_torso_mat(u):
    x, y, z = u
    if y > 0.30 and abs(x) < 0.30 and z > -0.55:
        return 'cream'
    if z < -0.6:
        return 'slate'
    return 'plum'


def small_hat(m, S, P, hc, hr):
    cr = lambda p, base=rot_roll(-0.28, pivot=hc): hr(base(p))
    m.add(xform_prim(ball(add3(hc, (-0.3, -1.4, 4.0)), 6.2, 5.6, 2.7, mat='brown', e=2.2, name='cap'), cr),
          xform_prim(disc(add3(hc, (-0.2, 3.3, 3.5)), 3.8, 2.0, 0.9, 'brown', name='brim'), cr))


def small_face(m, S, P, hc, hr):
    big = P.get('gape', False)
    face_dots(m, hc, hr, S['head'], [(-2.2, 0.6, 'eye'), (-1.3, 0.6, 'eye'), (-2.2, -0.3, 'eye'),
                                     (-1.3, -0.3, 'pupil'),                                     # big goggle eye
                                     (1.5, 0.2, 'eye'), (1.5, -0.6, 'socket'),                  # droopy small eye
                                     (-0.8, -2.4, 'mouth'), (0.2, -2.4, 'mouth'), (0.2, -3.2, 'tooth'),
                                     (-0.8, -3.2, 'mouth')] + ([(-1.8, -2.4, 'mouth'), (-0.8, -4.0, 'mouth'),
                                                                 (0.2, -4.0, 'mouth')] if big else []))
    face_dots(m, hc, hr, S['head'], [(0.6, 1.2, 'stitch'), (0.6, 0.2, 'stitch'), (0.6, -0.8, 'stitch'),
                                     (-0.4, 0.2, 'stitch'), (1.6, -0.8, 'stitch')], back=True)


def small_deco(m, S, P, ch):
    m.decal((ch[0] + 1.6, ch[1] + 3.4, ch[2] + 1.8), 'rivet')
    m.decal((ch[0] + 1.6, ch[1] + 3.4, ch[2] - 0.4), 'rivet')
    for dx, dz in ((-3.2, -1.0), (-3.4, -1.8), (-2.6, -1.8)):
        m.decal((ch[0] + dx, ch[1] + 2.4, ch[2] + dz), 'patch')
    m.decal((ch[0] - 1.0, ch[1] - 3.4, ch[2] + 1.0), 'patch')


SMALL = dict(hip_z=7.6, hip_w=2.0, foot_w=2.1, thigh=1.7, shin=1.5, leg_mat='slate', shoe=(1.7, 2.3, 1.2),
             shoe_mat='brown', torso=(4.8, 3.6, 5.0), torso_e=2.6, torso_dz=5.4, torso_mat=small_torso_mat,
             head=(6.4, 5.8, 5.8), head_f=1.6, head_dz=15.8, head_pitch=-0.42, neck=1.4, skin='skin', lean=math.radians(13),
             shoulder_w=4.8, shoulder_dz=8.4, upper_r=1.6, fore_r=1.35, hand=(1.6, 1.7, 1.4), sleeve_mat='cream',
             hat=small_hat, face=small_face, torso_deco=small_deco)


def zombie_small(action, f, n):
    S = SMALL
    ph = 2 * math.pi * f / max(1, n)
    P = {}
    if action == 'walk':
        P['feet'] = walk_feet(f, n, 2.6, 2.4, drag=0.3)
        P['bob'] = -1 if f % 3 == 0 else 0
        P['sway'] = 0.6 * math.sin(ph)
        P['head_tilt'] = 0.16 * math.sin(ph + 0.8)
        reach = 0.9 * math.sin(ph)
        P['hand_l'] = (-4.4, 11.0 + reach, 13.8 + P['bob'])
        P['hand_r'] = (4.2, 10.6 - reach, 13.2 + P['bob'])
    elif action == 'idle':
        P['bob'] = -1 if f == 1 else 0
        P['head_tilt'] = 0.24 if f == 1 else 0.12
        P['feet'] = [(0.8, 0), (-0.8, 0)]
        P['hand_l'] = (-3.6, 9.0, 13.6 + P['bob'])
        P['hand_r'] = (3.4, 8.4, 12.4 + P['bob'] * 2)
    elif action == 'attack':
        P['feet'] = [(2.0, 0), (-1.8, 0)]
        P['lean'] = math.radians([4, -10, 30, 18][f])
        P['bob'] = [0, 0, -1, 0][f]
        hl = [(-3.2, 8, 16), (-3.6, 4, 25), (-2.4, 11.5, 12.5), (-3.0, 10, 14.5)][f]
        P['hand_l'] = hl
        P['hand_r'] = (-hl[0] - 0.2, hl[1] - 0.6, hl[2] - 0.8)
        P['head_tilt'] = [0, -0.1, 0.12, 0][f]
        P['gape'] = f in (1, 2)
    elif action == 'hit':
        P['feet'] = [(0.6, 0), (-0.6, 0)]
        P['hand_l'] = (-6.5, 1.0, 22.0)
        P['hand_r'] = (6.2, 0.0, 21.0)
        P['head_pitch'] = -0.75
        P['gape'] = True
    return humanoid(S, P)


def zombie_death(builder, f, n):
    """Flinch (arms up), stagger, knees buckle, topple backwards, land in a dust puff, settle into a heap."""
    seq = {6: [(-0.10, 1.00, 'hit'), (-0.30, 0.96, 'hit'), (-0.50, 0.84, 'idle'), (-0.98, 0.74, 'idle'),
               (-1.38, 0.60, 'idle'), (-1.48, 0.46, 'idle')],
           7: [(-0.10, 1.00, 'hit'), (-0.26, 0.97, 'hit'), (-0.42, 0.88, 'idle'), (-0.74, 0.80, 'idle'),
               (-1.10, 0.70, 'idle'), (-1.38, 0.58, 'idle'), (-1.48, 0.45, 'idle')]}[n]
    pitch, sq, pose = seq[f]
    m = builder(pose, 0, 2)
    if sq < 1:
        m.transform(lambda p, s=sq: (p[0], p[1], p[2] * s))
    m.transform(rot_pitch(pitch, pivot=(0, -1.5, 0)))
    if f == n - 3:
        m.fx += [('puff', (-4, -10, 2), 2.0, 'dust'), ('puff', (4, -8, 2), 1.6, 'dust')]
    elif f == n - 2:
        m.fx += [('puff', (-6, -13, 3), 2.8, 'dust'), ('puff', (5, -9, 3), 2.4, 'dust')]
    elif f == n - 1:
        m.fx += [('puff', (-7, -15, 5), 1.6, 'dust')]
    return m


def oriented_ball(c, ax3, radii, mat, e=2.0, **kw):
    """Ball with its own axes (3 unit vectors in body space)."""
    pts = []
    for p, n, uvw in ball_points(radii[0], radii[1], radii[2], e):
        q = tuple(c[k] + p[0] * ax3[0][k] + p[1] * ax3[1][k] + p[2] * ax3[2][k] for k in range(3))
        nn = _norm(tuple(n[0] * ax3[0][k] + n[1] * ax3[1][k] + n[2] * ax3[2][k] for k in range(3)))
        pts.append((q, nn, uvw))
    return Prim(pts, mat, **kw)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


# ---- hz_big: a hulking stoker. Sleeveless undershirt over a big belly, braces, tiny bowler, knuckles low.
def big_torso_mat(u):
    x, y, z = u
    if z < -0.42:
        return 'olive'
    if abs(abs(x) - 0.36) < 0.09 and z > -0.42:
        return 'brown'                          # braces
    return 'cream'


def big_hat(m, S, P, hc, hr):
    cr = lambda p, base=rot_roll(0.22, pivot=hc): hr(base(p))
    m.add(xform_prim(ball(add3(hc, (0.6, -0.4, 5.9)), 2.6, 2.5, 2.4, mat='soot', e=2.6, name='bowler'), cr),
          xform_prim(disc(add3(hc, (0.6, -0.2, 4.0)), 4.6, 4.4, 0.8, 'soot', name='bowler_brim'), cr))


def big_face(m, S, P, hc, hr):
    big = P.get('gape', False)
    face_dots(m, hc, hr, S['head'], [(-1.1, 0.4, 'eye'), (1.1, 0.4, 'eye'), (-1.1, -0.3, 'socket'),
                                     (1.1, -0.3, 'pupil'),
                                     (-1.6, -2.2, 'mouth'), (-0.6, -2.2, 'tooth'), (0.4, -2.2, 'mouth'),
                                     (1.4, -2.2, 'tooth')] + ([(-0.6, -3.0, 'mouth'), (0.4, -3.0, 'mouth')] if big else []))


def big_lower(m, S, P, hip_z, sway):
    pass


def big_deco(m, S, P, ch):
    m.add(ball((ch[0], ch[1] + 2.6, ch[2] - 2.6), 6.2, 4.8, 5.4, mat=lambda u: 'olive' if u[2] < -0.55 else 'cream',
               name='belly', line=False))
    m.decal((ch[0] + 0.3, ch[1] + 7.3, ch[2] - 2.6), 'socket')
    m.decal((ch[0] - 0.7, ch[1] + 7.2, ch[2] - 4.4), 'patch')
    rr, rf, rz = S['torso']
    for dx, dz, col in ((-2.0, 1.0, 'patch'), (-2.8, 1.0, 'patch'), (-2.0, 0.2, 'patch'), (-2.8, 0.2, 'patch'),
                        (0.6, -2.6, 'socket'), (2.6, 3.5, 'stitch'), (3.2, 2.9, 'stitch')):
        y = rf * math.sqrt(max(0.0, 1 - (dx / rr) ** 2 - (dz / rz) ** 2))
        m.decal((ch[0] + dx, ch[1] + y, ch[2] + dz), col)


BIG = dict(hip_z=10.2, hip_w=3.2, foot_w=3.4, thigh=2.7, shin=2.4, leg_mat='olive', shoe=(2.4, 3.0, 1.5),
           shoe_mat='soot', torso=(7.8, 6.8, 9.4), torso_e=2.2, torso_dz=8.6, torso_mat=big_torso_mat,
           head=(5.5, 5.2, 5.2), head_f=3.6, head_dz=20.4, head_pitch=-0.35, neck=2.6, skin='skin2',
           lean=math.radians(10), shoulder_w=7.8, shoulder_dz=15.4, upper_r=2.1, fore_r=1.9,
           hand=(2.3, 2.4, 2.1), sleeve_mat=lambda u: 'cream' if u[0] < 0.5 else 'skin2', elbow_out=1.8,
           elbow_drop=0.4,
           hat=big_hat, face=big_face, torso_deco=big_deco)


def zombie_big(action, f, n):
    S = BIG
    ph = 2 * math.pi * f / max(1, n)
    P = {}
    if action == 'walk':
        P['feet'] = walk_feet(f, n, 2.2, 2.0)
        P['bob'] = -1 if f % 3 == 0 else 0
        P['roll'] = 0.08 * math.cos(ph)           # waddle
        P['sway'] = 0.8 * math.cos(ph)
        sw = 1.6 * math.sin(ph)
        P['hand_l'] = (-9.0, 3.6 - sw, 10.0 + P['bob'])
        P['hand_r'] = (9.0, 3.6 + sw, 10.0 + P['bob'])
        P['head_tilt'] = -0.12 * math.cos(ph)
    elif action == 'idle':
        P['bob'] = -1 if f == 1 else 0
        P['feet'] = [(0.6, 0), (-0.6, 0)]
        P['hand_l'] = (-8.8, 3.8, 9.8 + P['bob'])
        P['hand_r'] = (8.8, 3.4, 9.4 + P['bob'])
        P['head_tilt'] = 0.14 if f else 0.06
    elif action == 'attack':
        P['feet'] = [(2.0, 0), (-2.0, 0)]
        P['lean'] = [math.radians(-6), math.radians(-14), math.radians(30), math.radians(14)][f]
        P['bob'] = [0, 0, -2, -1][f]
        hands = [(4.8, 2.0, 34.0), (4.2, -1.0, 38.0), (3.8, 14.0, 4.0), (6.4, 8.5, 11.0)][f]
        P['hand_l'] = (-hands[0], hands[1], hands[2])
        P['hand_r'] = hands
        P['gape'] = f in (0, 1, 2)
        if f == 2:
            P['extra_fx'] = [('puff', (-4, 15, 1), 2.4, 'dust'), ('puff', (4, 15, 1), 2.4, 'dust'), ('puff', (0, 17, 1), 2.0, 'dust')]
    elif action == 'hit':
        P['feet'] = [(0.6, 0), (-0.6, 0)]
        P['hand_l'] = (-9.0, -1.0, 24.0)
        P['hand_r'] = (9.0, -1.0, 23.0)
        P['head_pitch'] = -0.7
        P['gape'] = True
    m = humanoid(S, P)
    m.fx += P.get('extra_fx', [])
    return m


# ---- hz_axe: a fire-brigade zombie. Brass helmet slipped over one eye, navy coat, drags a fire axe.
def axe_torso_mat(u):
    x, y, z = u
    if -0.42 < z < -0.22:
        return 'cream'                          # reflective coat band
    if z > 0.72 and y > -0.2:
        return 'cream' if abs(x) < 0.2 and y > 0.5 else 'navy'
    return 'navy'


def axe_lower(m, S, P, hip_z, sway):
    def mat(u):
        return 'cream' if -0.15 < u[2] < 0.12 else 'navy'
    m.add(ball((sway, -0.3, hip_z - 0.2), 4.7, 3.9, 3.6, mat=mat, e=2.2, name='coattails'))


def axe_hat(m, S, P, hc, hr):
    cr = lambda p, base=rot_roll(-0.30, pivot=hc): hr(base(rot_pitch(0.10, pivot=hc)(p)))
    m.add(xform_prim(ball(add3(hc, (0.0, -0.8, 3.0)), 5.5, 5.3, 3.3, mat='brass_dk', e=2.2, name='helmet'), cr),
          xform_prim(limb(add3(hc, (0, 3.0, 5.4)), add3(hc, (0, -4.6, 5.4)), 0.9, 0.8, mat='brass', name='comb'), cr),
          xform_prim(disc(add3(hc, (0.0, -3.0, 1.4)), 6.0, 4.6, 0.8, 'brass_dk', name='neckguard'), cr))
    for dx, dz, col in ((0.0, 4.4, 'cream'), (0.0, 3.6, 'amber'), (-0.9, 4.0, 'cream'), (0.9, 4.0, 'cream')):
        m.decal(cr(add3(hc, (dx, 4.4, dz))), col)


def axe_face(m, S, P, hc, hr):
    big = P.get('gape', False)
    face_dots(m, hc, hr, S['head'], [(1.6, -0.6, 'eye'), (1.6, -1.4, 'pupil'), (2.4, -1.4, 'eye'),
                                     (-0.8, -2.8, 'mouth'), (0.2, -2.8, 'mouth'), (1.2, -2.8, 'mouth'),
                                     (0.2, -3.6, 'tooth')] + ([(-0.8, -3.6, 'mouth'), (1.2, -3.6, 'mouth')] if big else []))


def axe_deco(m, S, P, ch):
    rr, rf, rz = S['torso']
    for dx in (-1.5, 1.5):
        for dz in (2.6, 0.8, -2.6):
            y = rf * math.sqrt(max(0.0, 1 - (dx / rr) ** 2 - (dz / rz) ** 2))
            m.decal((ch[0] + dx, ch[1] + y, ch[2] + dz), 'rivet')


def axe_extra(m, S, P, hip_z):
    grip, end = P['axe']
    u = _norm(tuple(b - a for a, b in zip(grip, end)))
    w = _norm(cross(u, (1, 0, 0)))
    if w[2] < 0 and P.get('blade_up', True):
        w = tuple(-c for c in w)
    if P.get('blade_flip'):
        w = tuple(-c for c in w)
    top = add3(end, tuple(c * 0.6 for c in u))
    m.add(limb(add3(grip, tuple(-c * 1.6 for c in u)), top, 0.7, mat='wood', name='haft'))
    bc = add3(end, tuple(c * 1.3 for c in w))
    m.add(oriented_ball(bc, ((1, 0, 0), u, w), (0.8, 1.9, 3.0), 'pale', e=2.6, name='blade'),
          oriented_ball(add3(end, tuple(-c * 1.0 for c in w)), ((1, 0, 0), u, w), (0.8, 0.9, 1.3), 'steel', name='poll'))
    edge = add3(bc, tuple(c * 2.4 for c in w))
    m.decal(add3(edge, (0.9, 0, 0)), (0xdf, 0xe6, 0xe6))


AXE = dict(hip_z=8.8, hip_w=1.9, foot_w=2.0, thigh=1.6, shin=1.5, leg_mat='slate', shoe=(1.8, 2.6, 1.8),
           shoe_mat='soot', torso=(4.6, 3.6, 6.4), torso_e=2.6, torso_dz=6.2, torso_mat=axe_torso_mat,
           head=(5.6, 5.2, 5.2), head_f=1.4, head_dz=15.0, head_pitch=-0.35, neck=1.4, skin='skin',
           lean=math.radians(12), shoulder_w=5.0, shoulder_dz=10.2, upper_r=1.7, fore_r=1.5,
           hand=(1.6, 1.7, 1.4), sleeve_mat='navy', fore_mat='navy', elbow_out=0.6,
           hat=axe_hat, face=axe_face, torso_deco=axe_deco, lower=axe_lower, extra=axe_extra)


def zombie_axe(action, f, n):
    S = AXE
    ph = 2 * math.pi * f / max(1, n)
    P = {}
    if action == 'walk':
        P['feet'] = walk_feet(f, n, 2.4, 2.2, drag=0.45)
        P['bob'] = -1 if f % 3 == 0 else 0
        P['sway'] = 0.5 * math.sin(ph)
        sw = 1.8 * math.sin(ph)
        P['hand_l'] = (-5.4, 2.0 + sw, 8.6 + P['bob'])
        grip = (5.6, -0.4 - sw * 0.3, 8.0 + P['bob'])
        P['hand_r'] = grip
        P['axe'] = (grip, (6.8, -10.0 - sw * 0.3, 1.4 + (0.6 if f % 3 == 1 else 0)))
        P['head_tilt'] = 0.14 * math.sin(ph + 1.0)
        if f == 3:
            P['extra_fx'] = [('spark', (7.2, -12.0, 0.4), 2)]
    elif action == 'idle':
        P['bob'] = -1 if f == 1 else 0
        P['feet'] = [(0.6, 0), (-0.6, 0)]
        grip = (3.6, 4.0, 10.6 + P['bob'])
        P['hand_r'] = grip
        P['hand_l'] = (2.2, 4.2, 12.0 + P['bob'])
        P['axe'] = (grip, (4.2, 6.0, 1.4))
        P['blade_flip'] = True
        P['head_tilt'] = 0.3 if f == 1 else 0.18
    elif action == 'attack':
        P['feet'] = [(2.2, 0), (-2.0, 0)]
        P['lean'] = math.radians([-8, -16, 34, 16][f])
        P['bob'] = [0, 0, -2, -1][f]
        grip, end = [((1.6, -1.0, 22.0), (2.0, -6.5, 27.0)), ((1.2, 1.2, 25.0), (1.4, 0.5, 33.0)),
                     ((1.4, 9.0, 7.0), (1.4, 14.5, 1.3)), ((2.6, 6.0, 10.0), (3.4, 10.5, 1.6))][f]
        u = _norm(tuple(b - a for a, b in zip(grip, end)))
        P['hand_r'] = grip
        P['hand_l'] = tuple(g - c * 2.4 for g, c in zip(grip, u))
        P['axe'] = (grip, end)
        P['gape'] = f in (1, 2)
        if f == 2:
            P['extra_fx'] = [('spark', (1.4, 16.5, 0.6), 3), ('puff', (-1.5, 15, 1), 1.8, 'dust')]
    elif action == 'hit':
        P['feet'] = [(0.6, 0), (-0.6, 0)]
        P['hand_l'] = (-6.4, 0.0, 21.0)
        grip = (6.4, -1.0, 20.0)
        P['hand_r'] = grip
        P['axe'] = (grip, (7.4, -6.0, 26.0))
        P['head_pitch'] = -0.7
        P['gape'] = True
    m = humanoid(S, P)
    m.fx += P.get('extra_fx', [])
    return m


# ================================================================ COPPER ROBOTS
def surf(c, radii, dx, dz, back=False, e=2.0):
    """A point on a (super)ellipsoid's front (or back) surface, dx across and dz up from its centre."""
    rr, rf, rz = radii
    y = rf * max(0.0, 1 - abs(dx / rr) ** e - abs(dz / rz) ** e) ** (1 / e)
    return (c[0] + dx, c[1] + (-y if back else y), c[2] + dz)


def steam_column(m, base, t, n_puffs=2, size=1.0, drift=(0.6, 0.3)):
    """Puffs rising from base; t in [0,1) is the cycle phase."""
    for k in range(n_puffs):
        tt = (t + k / n_puffs) % 1.0
        r = (2.0 + 2.4 * tt) * size
        m.fx.append(('puff', (base[0] + drift[0] * 6 * tt, base[1] + drift[1] * 6 * tt, base[2] + 1.5 + 9 * tt * size),
                     r, 'steam'))


# ---- hr_scuttler: copper crab. Low shell, six steel needle legs, two eye stalks, brass pincers.
def scuttler_shell_mat(u):
    x, y, z = u
    if z < -0.30:
        return 'brass' if z > -0.62 else 'soot'
    if y > 0.62 and abs(z) < 0.32 and abs(x) < 0.55:
        return 'soot'                       # face band
    return 'copper'


def scuttler(action, f, n, dead=False):
    m = Model()
    bob, pitch = 0.0, 0.0
    lift = [0.0] * 6
    shift = [0.0] * 6
    eye_up = [0.0, 0.0]
    claw_open, claw_fwd, claw_up = 0.6, 0.0, 0.0
    splay = 0.0
    eye_col = 'cyan'
    if action == 'walk':
        a = f % 2 == 0
        grp = [0, 1, 0, 1, 0, 1]             # tripod: L-front, R-mid, L-back vs the others
        for i in range(6):
            on = (grp[i] == 0) == a
            lift[i] = 1.6 if on and f in (0, 2) else (0.6 if on else 0.0)
            shift[i] = (1.3 if on else -1.3) * (1 if f < 2 else -1)
        bob = -1 if f % 2 else 0
        eye_up = [0.4 * (f % 2), 0.4 * ((f + 1) % 2)]
        claw_fwd = 0.6 * (1 if f % 2 else -1)
    elif action == 'idle':
        eye_up = [0.6, 0.0] if f == 0 else [0.0, 0.6]
        claw_open = 0.4 + 0.4 * f
    elif action == 'attack':
        pitch = [-0.25, -0.40, 0.12, 0.0][f]
        claw_up = [3.0, 5.0, 0.5, 1.0][f]
        claw_fwd = [0.0, -1.0, 3.0, 1.0][f]
        claw_open = [1.2, 1.4, 0.0, 0.6][f]
        if f == 2:
            m.fx.append(('spark', (0, 12.5, 3.5), 3))
    elif action == 'death':
        seq = [(0.0, 0.0, 'cyan_hi'), (0.3, 0.0, 'cyan'), (0.7, -1.0, 'cyan_dim'), (1.0, -2.6, 'cyan_dim'),
               (1.0, -3.2, 'soot'), (1.0, -3.4, 'soot')]
        splay, bob, eye_col = seq[f]
        eye_up = [-1.5 * splay, -2.5 * splay]
        claw_open = 1.0
        if f in (0, 1):
            m.fx += [('spark', (3, 3, 9), 3 - f), ('spark', (-4, 1, 7), 2)]
        if f in (3, 4):
            m.fx += [('puff', (0, -1, 7), 2.0 + f - 3, 'steam')]
        if f == 5:
            m.fx += [('puff', (1, -2, 9), 1.6, 'steam')]
    shell_c = (0.0, 0.0, 6.0 + bob)
    radii = (6.6, 5.4, 3.3)
    body = Model()
    body.add(ball(shell_c, *radii, mat=scuttler_shell_mat, e=2.4, name='shell'))
    for dx in (-3.6, 0.0, 3.6):
        body.decal(surf(shell_c, radii, dx, 2.2), 'rivet')
    body.decal(surf(shell_c, radii, -1.2, 2.9, back=True), 'rivet')
    body.decal(surf(shell_c, radii, 1.2, 2.9, back=True), 'rivet')
    # eye stalks
    for k, side in enumerate((-1, 1)):
        b0 = (side * 2.0, 3.6, shell_c[2] + 2.2)
        top = (side * 2.8, 4.4, shell_c[2] + 6.0 + eye_up[k])
        body.add(limb(b0, top, 0.55, mat='steel', name='stalk'),
                 ball(top, 1.25, 1.25, 1.25, mat=eye_col if eye_col != 'soot' else 'soot', name='eye', line=False))
        if eye_col in ('cyan', 'cyan_hi'):
            body.decal(add3(top, (-0.4, 0.9, 0.5)), 'cyan_hi')
    # pincers
    for side in (-1, 1):
        sh = (side * 4.4, 3.8, shell_c[2] - 0.6)
        tip = (side * 4.0, 8.0 + claw_fwd, shell_c[2] - 1.2 + claw_up)
        body.add(limb(sh, tip, 0.8, mat='steel', name='claw_arm'))
        body.add(ball(add3(tip, (0, 0.8, 0.4 + claw_open * 0.5)), 1.4, 1.8, 0.8, mat='brass', name='claw_top'),
                 ball(add3(tip, (0, 0.8, -0.4 - claw_open * 0.5)), 1.2, 1.6, 0.7, mat='brass', name='claw_bot'))
    if pitch:
        body.transform(rot_pitch(pitch, pivot=(0, -5, 0)))
    m.prims += body.prims
    m.decals += body.decals
    # legs: 3 per side, hip on the shell rim -> raised knee -> needle foot
    for i, (side, ff) in enumerate([(-1, 2.6), (1, 2.6), (-1, 0.0), (1, 0.0), (-1, -2.6), (1, -2.6)]):
        hip = (side * 5.4, ff * 0.9, shell_c[2] - 0.8)
        foot = (side * (11.0 + splay * 1.5), ff * 1.7 + shift[i], lift[i])
        knee = (side * (8.4 + splay * 1.5), ff * 1.4 + shift[i] * 0.5, shell_c[2] + 2.4 - splay * 3.0 + lift[i] * 0.5)
        if splay >= 1.0:
            knee = (knee[0], knee[1], max(1.0, knee[2]))
        m.add(limb(hip, knee, 0.55, 0.5, mat='pale', name='thigh'),
              limb(knee, foot, 0.45, 0.3, mat='pale', name='shin'))
        m.decal(knee, 'rivet', z_slack=2.0)
    return m


# ---- hr_walker: clockwork automaton. Copper dome head with a soot visor, boiler chest, wind-up key.
def walker_head_mat(u):
    x, y, z = u
    if z < -0.30:
        return 'brass'
    if y > 0.2 and -0.30 < z < 0.25:
        return 'soot'
    return 'copper'


def walker_torso_mat(u):
    x, y, z = u
    if z > 0.62:
        return 'steel'                      # collar
    if 0.40 < z <= 0.62 or -0.62 < z < -0.40:
        return 'brass'
    if z <= -0.62:
        return 'steel'
    return 'copper'


def walker_hat(m, S, P, hc, hr):
    m.add(xform_prim(ball(add3(hc, (0, 0, S['head'][2] + 0.6)), 0.9, 0.9, 0.9, mat='brass', name='finial'), hr))


def walker_face(m, S, P, hc, hr):
    col = P.get('eye_col', 'cyan')
    for dx in (-1.6, 1.6):
        m.decal(hr(surf(hc, S['head'], dx, 0.0)), col)
        m.decal(hr(surf(hc, S['head'], dx + 0.9, 0.0)), 'cyan_hi' if col == 'cyan' else col)
    for dx in (-3.4, 0.0, 3.4):
        m.decal(hr(surf(hc, S['head'], dx, -2.4)), 'rivet')


def walker_deco(m, S, P, ch):
    R = S['torso']
    glow = P.get('furnace', 'amber')
    for dx, dz, col in ((-1.0, 0.6, glow), (0.0, 0.6, glow), (1.0, 0.6, glow), (-1.0, -0.4, glow),
                        (0.0, -0.4, 'amber_hi' if glow == 'amber' else glow), (1.0, -0.4, glow)):
        m.decal(surf(ch, R, dx, dz, e=2.8), col)
    for dx, dz in ((-2.0, 1.8), (2.0, 1.8), (-2.0, -1.4), (2.0, -1.4)):
        m.decal(surf(ch, R, dx, dz, e=2.8), 'socket')
    # wind-up key in the back, turning
    a = P.get('key', 0.0)
    back = surf(ch, R, 0, 0.8, back=True, e=2.8)
    tip = add3(back, (0, -2.0, 0))
    m.add(limb(back, tip, 0.5, mat='brass', name='key_shaft'))
    for sgn in (-1, 1):
        c = add3(tip, (sgn * 1.7 * math.cos(a), -0.4, sgn * 1.7 * math.sin(a)))
        m.add(ball(c, max(0.5, 1.2 * abs(math.cos(a))) + 0.3, 0.6, max(0.5, 1.2 * abs(math.sin(a))) + 0.3,
                   mat='brass', name='key_bow'))


WALKER = dict(hip_z=8.2, hip_w=2.0, foot_w=2.1, thigh=1.35, shin=1.25, leg_mat='steel', shoe=(1.8, 2.5, 1.3),
              shoe_mat='soot', torso=(4.6, 3.9, 5.0), torso_e=2.8, torso_dz=5.4, torso_mat=walker_torso_mat,
              head=(6.0, 5.8, 4.4), head_f=0.2, head_dz=15.6, neck=1.0, skin='steel', head_mat=walker_head_mat,
              lean=0.0, shoulder_w=5.6, shoulder_dz=8.6, upper_r=1.25, fore_r=1.15, hand=(1.5, 1.6, 1.4),
              hand_mat='brass', sleeve_mat='steel', fore_mat='steel', elbow_out=0.4, elbow_drop=0.6,
              hat=walker_hat, face=walker_face, torso_deco=walker_deco)


def walker(action, f, n):
    S = WALKER
    P = {}
    ph = 2 * math.pi * f / max(1, n)
    if action == 'walk':
        P['feet'] = walk_feet(f, n, 2.4, 2.0)
        P['bob'] = -1 if f % 3 == 0 else 0
        sw = 2.2 * math.cos(ph)
        P['hand_l'] = (-5.4, -sw, 6.4 + P['bob'])
        P['hand_r'] = (5.4, sw, 6.4 + P['bob'])
        P['key'] = ph / 2
        P['head_tilt'] = 0.06 * math.cos(ph)
    elif action == 'idle':
        P['feet'] = [(0.4, 0), (-0.4, 0)]
        P['bob'] = 0
        P['hand_l'] = (-5.6, 0.6, 6.4)
        P['hand_r'] = (5.6, 0.6, 6.4)
        P['key'] = 0.8 * f
        P['furnace'] = 'amber' if f == 0 else 'amber_mid'
    elif action == 'attack':
        P['feet'] = [(1.6, 0), (-1.6, 0)]
        P['lean'] = [0.0, -0.08, 0.14, 0.05][f]
        jab = [(5.0, 2.0, 12.0), (5.2, -2.0, 12.5), (3.0, 10.0, 12.0), (4.4, 5.0, 9.0)][f]
        P['hand_l'] = (-jab[0], jab[1], jab[2])
        P['hand_r'] = jab
        P['key'] = 0.5 * f
        if f == 2:
            P['extra_fx'] = [('spark', (0, 12.0, 12.5), 3)]
    m = humanoid(S, P)
    m.fx += P.get('extra_fx', [])
    return m


def walker_death(f, n):
    """Eyes flash, the head pops up on its mainspring, the chest slumps, the head topples off, scrap pile."""
    S = WALKER
    P = dict(feet=[(0.4, 0), (-0.4, 0)], hand_l=(-5.6, 0.6, 6.4), hand_r=(5.6, 0.6, 6.4), no_head=True)
    sq = [1.0, 1.0, 0.92, 0.80, 0.66, 0.56, 0.54][f]
    if f >= 3:
        P['hand_l'] = (-6.6, 1.5, 2.0)
        P['hand_r'] = (6.4, 2.5, 1.8)
        P['furnace'] = 'amber_dim'
    m = humanoid(S, P)
    if sq < 1:
        m.transform(lambda p, s=sq: (p[0], p[1], p[2] * s))
        m.transform(rot_pitch(-0.25 * (1 - sq), pivot=(0, -2, 0)))
    top = S['hip_z'] + S['torso_dz'] + S['torso'][2] * sq
    # head: on the spring (f1-f2), then falling off to the side and lying there
    hp = [(0, 0.2, top + 4.6, 0.0), (0, 0.6, top + 8.5, 0.15), (0.8, 1.0, top + 10.5, 0.45),
          (-3.0, 6.0, 7.0, -1.0), (-6.0, 8.5, 4.4, -1.5), (-6.4, 9.0, 4.4, -1.57), (-6.4, 9.0, 4.4, -1.57)][f]
    hc = hp[:3]
    hr = rot_roll(hp[3], pivot=hc)
    if f in (1, 2):   # mainspring coil
        for k in range(5):
            z0 = top + (hc[2] - 4 - top) * k / 5
            m.add(ball((0.9 * (1 if k % 2 else -1), 0.3, z0 + 0.5), 1.1, 1.0, 0.45, mat='pale', name='spring'))
    head = xform_prim(ball(hc, *S['head'], mat=walker_head_mat, name='head'), hr)
    m.add(head)
    m.add(xform_prim(ball(add3(hc, (0, 0, S['head'][2] + 0.6)), 0.9, 0.9, 0.9, mat='brass', name='finial'), hr))
    col = ['cyan_hi', 'cyan_hi', 'cyan', 'cyan_dim', 'soot', 'soot', 'soot'][f]
    walker_face(m, S, dict(eye_col=col), hc, hr)
    if f in (0, 1, 2):
        m.fx += [('spark', (3, 3, top + 2), 3 if f == 1 else 2), ('spark', (-4, 1, top - 3), 2)]
    if f >= 3:
        m.fx += [('puff', (-1, 0, 9 + (f - 3) * 2), 1.4 + 0.5 * min(f - 3, 2), 'steam')]
    if f == 4:
        m.fx += [('puff', (-7, 11, 2), 2.0, 'dust')]
    return m


# ---- hr_brute: steam golem. Barrel boiler, small head with an amber visor, piston arms, chimney.
def brute_torso_mat(u):
    x, y, z = u
    if 0.50 < z < 0.66 or -0.50 < z < -0.34:
        return 'brass'
    if z < -0.74:
        return 'steel'
    return 'copper'


def brute_head_mat(u):
    x, y, z = u
    if y > 0.3 and -0.3 < z < 0.25:
        return 'soot'
    return 'steel'


def brute_hat(m, S, P, hc, hr):
    pass


def brute_face(m, S, P, hc, hr):
    col = P.get('visor', 'amber')
    for dx in (-1.6, -0.7, 0.2, 1.1, 2.0):
        m.decal(hr(surf(hc, S['head'], dx, -0.1)), col if abs(dx) < 1.8 else ('amber_dim' if col != 'soot' else 'soot'))


def brute_deco(m, S, P, ch):
    R = S['torso']
    glow = P.get('furnace', 'amber')
    for dx in (-2.2, -0.8, 0.6, 2.0):
        for dz in (-1.2, -2.2, -3.2):
            m.decal(surf(ch, R, dx, dz, e=3.2), glow if dz != -1.2 else ('amber_hi' if glow == 'amber' else glow))
    for dx in (-3.0, -1.5, 0.0, 1.5, 3.0):
        m.decal(surf(ch, R, dx, -0.2, e=3.2), 'socket')        # grate frame
        m.decal(surf(ch, R, dx, -4.2, e=3.2), 'socket')
    for dx, dz in ((-5.2, 4.8), (-1.8, 5.0), (1.8, 5.0), (5.2, 4.8), (-5.6, -6.6), (0.0, -6.6), (5.6, -6.6)):
        m.decal(surf(ch, R, dx, dz, e=3.2), 'rivet')
    for side in (-1, 1):                                   # brass pauldrons
        m.add(ball((ch[0] + side * 8.0, ch[1] - 0.2, ch[2] + 8.2), 3.4, 3.4, 2.6, mat='brass', name='pauldron'))
    # chimney behind the right shoulder
    c0 = (ch[0] + 4.4, ch[1] - 4.0, ch[2] + 8.0)
    c1 = (ch[0] + 4.8, ch[1] - 4.6, ch[2] + 16.0)
    m.add(limb(c0, c1, 1.7, mat='soot', name='chimney'),
          disc(add3(c1, (0, 0, 0.4)), 2.3, 2.3, 1.0, 'brass', name='chimney_rim'))
    if P.get('steam') is not None:
        steam_column(m, add3(c1, (0, 0, 0.6)), P['steam'], n_puffs=2, size=P.get('steam_size', 1.0))


BRUTE = dict(hip_z=11.0, hip_w=3.6, foot_w=3.8, thigh=2.8, shin=2.6, leg_mat='steel', shoe=(3.0, 3.6, 1.8),
             shoe_mat='soot', torso=(8.4, 7.2, 12.0), torso_e=3.2, torso_dz=11.4, torso_mat=brute_torso_mat,
             head=(4.0, 4.0, 3.5), head_f=2.2, head_dz=25.6, neck=2.0, skin='steel', head_mat=brute_head_mat,
             lean=math.radians(6), shoulder_w=9.4, shoulder_dz=18.0, upper_r=1.6, fore_r=2.4, hand=(2.8, 2.9, 2.6),
             hand_mat='steel', sleeve_mat='steel', fore_mat='brass', elbow_out=1.6, elbow_drop=0.4,
             hat=brute_hat, face=brute_face, torso_deco=brute_deco)


def brute(action, f, n):
    S = BRUTE
    P = {}
    ph = 2 * math.pi * f / max(1, n)
    if action == 'walk':
        P['feet'] = walk_feet(f, n, 2.4, 2.4)
        P['bob'] = -2 if f % 3 == 0 else (-1 if f % 3 == 2 else 0)
        P['roll'] = 0.05 * math.cos(ph)
        P['sway'] = 0.6 * math.cos(ph)
        sw = 2.0 * math.cos(ph)
        P['hand_l'] = (-11.0, 1.5 - sw, 9.0 + P['bob'])
        P['hand_r'] = (11.0, 1.5 + sw, 9.0 + P['bob'])
        P['steam'] = f / n
    elif action == 'idle':
        P['feet'] = [(0.5, 0), (-0.5, 0)]
        P['bob'] = 0 if f == 0 else -1
        P['hand_l'] = (-11.0, 2.0, 9.0 + P['bob'])
        P['hand_r'] = (11.0, 2.0, 9.0 + P['bob'])
        P['steam'] = 0.15 + 0.4 * f
        P['steam_size'] = 0.8
        P['furnace'] = 'amber' if f == 0 else 'amber_mid'
    elif action == 'attack':
        P['feet'] = [(2.0, 0), (-2.0, 0)]
        P['lean'] = [math.radians(-6), math.radians(-12), math.radians(26), math.radians(12)][f]
        P['bob'] = [0, 0, -3, -1][f]
        hands = [(6.0, 3.0, 40.0), (5.0, 0.0, 44.0), (5.0, 15.0, 4.0), (8.0, 9.0, 10.0)][f]
        P['hand_l'] = (-hands[0], hands[1], hands[2])
        P['hand_r'] = hands
        P['steam'] = 0.3 * f
        P['steam_size'] = 1.3 if f >= 2 else 1.0
        if f == 2:
            P['extra_fx'] = [('puff', (-6, 18, 1), 2.8, 'dust'), ('puff', (6, 18, 1), 2.8, 'dust'),
                             ('puff', (0, 20, 1), 2.4, 'dust'), ('spark', (-4, 17, 3), 3), ('spark', (5, 17, 3), 2)]
    elif action == 'hit':
        P['feet'] = [(0.5, 0), (-0.5, 0)]
        P['hand_l'] = (-11.5, 0.0, 22.0)
        P['hand_r'] = (11.5, 0.0, 21.0)
    m = humanoid(S, P)
    m.fx += P.get('extra_fx', [])
    return m


def brute_death(f, n):
    """Sparks, a steam burst, the visor dims, it sags onto its boots, the head rolls off, a scrap heap."""
    S = BRUTE
    P = dict(feet=[(0.5, 0), (-0.5, 0)], hand_l=(-11.0, 2.0, 9.0), hand_r=(11.0, 2.0, 9.0))
    sq, pitch = [(1.0, 0.0), (1.0, -0.05), (0.92, -0.12), (0.78, -0.2), (0.6, -0.25), (0.46, -0.28), (0.42, -0.28)][f]
    P['visor'] = ['amber_hi', 'amber', 'amber_dim', 'amber_dim', 'soot', 'soot', 'soot'][f]
    P['furnace'] = ['amber_hi', 'amber', 'amber_mid', 'amber_dim', 'amber_dim', 'soot', 'soot'][f]
    if f >= 3:
        P['hand_l'] = (-12.0, 3.0, 2.6)
        P['hand_r'] = (12.0, 4.0, 2.6)
    if f == 1:
        P['steam'] = 0.6
        P['steam_size'] = 1.6
    if f >= 4:
        P['no_head'] = True
    m = humanoid(S, P)
    if sq < 1:
        m.transform(lambda p, s=sq: (p[0], p[1], p[2] * s))
        m.transform(rot_pitch(pitch, pivot=(0, -3, 0)))
    if f >= 4:   # the head has rolled off to the front-right
        hc = (8.5, 9.0, 3.4)
        hr = rot_roll(1.2, pivot=hc)
        m.add(xform_prim(ball(hc, *S['head'], mat=brute_head_mat, name='head'), hr))
        brute_face(m, S, dict(visor='soot'), hc, hr)
    if f in (0, 1, 2):
        m.fx += [('spark', (5, 6, 24 - f * 3), 3), ('spark', (-6, 4, 18), 2 if f != 1 else 3)]
    if f >= 3:
        m.fx += [('puff', (2, -3, 18 - (f - 3) * 2), 2.4 - 0.3 * (f - 3), 'steam'),
                 ('puff', (-3, -1, 13), 1.6, 'steam')]
    if f == 4:
        m.fx += [('puff', (-8, 6, 2), 2.6, 'dust'), ('puff', (7, 7, 2), 2.2, 'dust')]
    return m


UNITS = {}


def unit(name, W, H, ax, ay, frames, ms, shadow, death_box=None, death=None):
    def deco(fn):
        UNITS[name] = dict(fn=fn, W=W, H=H, ax=ax, ay=ay, frames=frames, ms=ms, shadow=shadow,
                           box={'death': death_box} if death_box else {}, death=death)
        return fn
    return deco


unit('hz_small', 38, 46, 18, 40, dict(walk=6, attack=4, death=6, idle=2),
     dict(walk=130, attack=120, death=120, idle=500), (9, 4.5), death_box=(52, 46, 32, 40))(zombie_small)
unit('hz_big', 52, 68, 26, 56, dict(walk=6, attack=4, death=7, idle=2),
     dict(walk=150, attack=140, death=130, idle=560), (12, 6), death_box=(72, 68, 44, 56))(zombie_big)
unit('hz_axe', 48, 60, 22, 50, dict(walk=6, attack=4, death=6, idle=2),
     dict(walk=135, attack=120, death=120, idle=520), (9, 4.5), death_box=(58, 60, 34, 50))(zombie_axe)

unit('hr_scuttler', 44, 34, 22, 24, dict(walk=4, attack=4, death=6, idle=2),
     dict(walk=80, attack=100, death=110, idle=420), (10, 5),
     death=lambda f, n: scuttler('death', f, n))(scuttler)
unit('hr_walker', 40, 50, 20, 42, dict(walk=6, attack=4, death=7, idle=2),
     dict(walk=120, attack=110, death=120, idle=480), (9, 4.5), death_box=(56, 56, 22, 44),
     death=walker_death)(walker)
unit('hr_brute', 64, 90, 32, 76, dict(walk=6, attack=4, death=7, idle=2),
     dict(walk=150, attack=140, death=130, idle=520), (14, 7), death=brute_death)(brute)

ORDER = ['hz_small', 'hz_big', 'hz_axe', 'hr_scuttler', 'hr_walker', 'hr_brute']
ACTIONS = ['walk', 'attack', 'idle', 'death']
DIRN = ['ne', 'nw', 'se', 'sw']


def check_frame(im, label, ax, ay):
    """Warn when opaque art touches the frame edge (it may be clipped)."""
    W, H = im.size
    px = im.load()
    for x in range(W):
        for y in (0, H - 1):
            if px[x, y][3] == 255:
                print('  edge', label, (x, y))
                return
    for y in range(H):
        for x in (0, W - 1):
            if px[x, y][3] == 255:
                print('  edge', label, (x, y))
                return


def build_unit(name):
    u = UNITS[name]
    strips = {}
    for act in ACTIONS:
        n = u['frames'][act]
        for d in (['se'] if act == 'death' else DIRN):
            frames = []
            for f in range(n):
                if act == 'death':
                    mdl = (u['death'] or (lambda f, n, b=u['fn']: zombie_death(b, f, n)))(f, n)
                else:
                    mdl = u['fn'](act, f, n)
                W, H, ax, ay = u['box'].get(act) or (u['W'], u['H'], u['ax'], u['ay'])
                frames.append(render(mdl, d, W, H, ax, ay, u['shadow']))
                check_frame(frames[-1], f'{name}_{act}_{d}#{f}', ax, ay)
            strips[(act, d)] = frames
    return strips


def main(argv):
    only = argv[argv.index('--only') + 1].split(',') if '--only' in argv else None
    sheet = argv[argv.index('--sheet') + 1] if '--sheet' in argv else None
    jp = os.path.join(OUT, 'horde.json')
    built = {}
    for name in ORDER:
        if name in UNITS and (only is None or name in only):
            built[name] = build_unit(name)
    strips = []
    for name, actions in built.items():
        unit = UNITS[name]
        for (action, direction), frames in actions.items():
            w, h, ax, ay = unit['box'].get(action) or (unit['W'], unit['H'], unit['ax'], unit['ay'])
            metadata = dict(w=w, h=h, ax=ax, ay=ay, anchorX=ax, anchorY=ay,
                            frames=len(frames), frameMs=unit['ms'][action], loop=action != 'death')
            entries = {f'{name}_{action}_{direction}': metadata}
            if action == 'death':
                for alias in DIRN:
                    if alias != direction:
                        entries[f'{name}_death_{alias}'] = dict(metadata, aliasOf=f'{name}_death_{direction}')
            strip = Image.new('RGBA', (w * len(frames), h))
            for i, frame in enumerate(frames):
                strip.alpha_composite(frame, (i * w, 0))
            strips.append((strip, entries))

    # Partial rebuilds preserve previous strips and keep aliases on the same pixels.
    if os.path.exists(jp):
        with open(jp) as previous:
            old = json.load(previous)
        by_rect = {}
        for key, sprite in old.get('sprites', {}).items():
            if any(key.startswith(name + '_') for name in built):
                continue
            x, y = sprite['x'], sprite['y']
            rect = (x, y, x + sprite['w'] * sprite['frames'], y + sprite['h'])
            by_rect.setdefault(rect, {})[key] = sprite
        if by_rect:
            with Image.open(os.path.join(OUT, 'horde.png')) as old_atlas:
                strips.extend((old_atlas.crop(rect).convert('RGBA'), entries) for rect, entries in by_rect.items())

    # Keep frames contiguous while placing several strips on a shelf.
    width = max(1024, max(strip.width for strip, _ in strips))
    x = y = shelf_height = 0
    placements = []
    for strip, entries in sorted(strips, key=lambda pair: -pair[0].height):
        if x + strip.width > width:
            x, y, shelf_height = 0, y + shelf_height + 1, 0
        placements.append((strip, entries, x, y))
        x += strip.width + 1
        shelf_height = max(shelf_height, strip.height)

    atlas = Image.new('RGBA', (width, y + shelf_height))
    sprites = {}
    for strip, entries, x, y in placements:
        atlas.alpha_composite(strip, (x, y))
        for key, metadata in entries.items():
            sprites[key] = dict(metadata, x=x, y=y)
    atlas.save(os.path.join(OUT, 'horde.png'), optimize=True)
    man = dict(image='horde.png', tileW=64, tileH=32,
               note='Original art, tools/draw-horde.py. ax/ay (= anchorX/anchorY) is the ground point under the feet. '
                    'All four dirs are drawn and lit separately (no flipOf). death_* are one strip, aliased.',
               sprites=dict(sorted(sprites.items())))
    s = json.dumps(man, indent=1)
    open(jp, 'w').write(s + '\n')
    open(os.path.join(OUT, 'horde.js'), 'w').write('window.STUDY_ATLAS_HORDE = ' + json.dumps(man) + ';\n')
    print('atlas', atlas.size, 'sprites', len(sprites))
    if sheet:
        make_sheet(built, sheet)


def make_sheet(built, path, z=4):
    rows = []
    for name in ORDER:
        if name not in built:
            continue
        for act in ACTIONS:
            for d in (['se'] if act == 'death' else DIRN):
                rows.append((f'{name} {act} {d}', built[name][(act, d)]))
    W = max(len(fr) * (fr[0].width + 2) for _, fr in rows) * z + 140
    H = sum(fr[0].height * z + 4 for _, fr in rows)
    sh = Image.new('RGBA', (W, H), (122, 116, 108, 255))
    dr = ImageDraw.Draw(sh)
    y = 0
    for label, fr in rows:
        dr.text((4, y + 4), label, fill=(20, 16, 30, 255))
        for i, im in enumerate(fr):
            big = im.resize((im.width * z, im.height * z), Image.NEAREST)
            x = 140 + i * (im.width + 2) * z
            dr.rectangle([x, y, x + big.width - 1, y + big.height - 1], fill=(160, 150, 134, 255))
            sh.alpha_composite(big, (x, y))
        y += fr[0].height * z + 4
    sh.save(path)


if __name__ == '__main__':
    main(sys.argv[1:])
