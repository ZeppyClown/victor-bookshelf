"""Shared helpers for the atlas tools: read the Mekai Steampunk City Kit, clean and measure its pieces,
and convert building walls between cell space and "face space" so new buildings can be built from real kit storeys.

Geometry (all kit buildings, 240x480 cells): the 2x2 footprint diamond has its left corner at (56, 448), bottom
corner at (120, 480), right corner at (184, 448); its centre (120, 448) is the ground point (CONTRACTS §2).
Props: 176x160 cells, ground point (88, 144). Flyers: 384x384 cells, ground point (192, 368). Floors: 64x64 cells,
diamond in the bottom half, centre (32, 48). These come from the kit's Tiled tile offsets and collision polygons.

Face space: a wall face is unsheared into a flat elevation. Column u (0..W-1) of the left face is cell column x0+u
whose wall base sits at y0 + u//2; v counts pixels up from that base. Right face columns follow the mirrored slope.
Copying rectangles in face space and shearing them back keeps every brick course and window on the kit's own grid.
"""
import json, os
from collections import deque
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile
from PIL import Image, ImageChops, ImageDraw

KIT_DEFAULT = os.environ.get('LV_KIT', str(Path(__file__).resolve().parents[2] / 'SteampunkCityKit_FREE_v1.1.zip'))

# Palette sampled from the kit buildings (the free kit uses ~37 colours on buildings).
OUT = (24, 17, 33, 255)          # outline
OUT2 = (22, 18, 31, 255)
BRICK = [(180, 100, 60), (160, 74, 54), (148, 72, 58), (108, 52, 40), (106, 46, 36), (94, 44, 44), (76, 46, 38)]
STONE = [(210, 203, 191), (176, 164, 142), (164, 156, 146), (138, 111, 98), (126, 116, 104), (112, 90, 68)]
SLATE = [(72, 80, 106), (70, 80, 99), (47, 51, 72), (42, 48, 64)]
GLASS = [(62, 96, 120), (38, 54, 74), (48, 80, 128), (31, 48, 80)]
BRASS = [(232, 196, 106), (179, 131, 57), (172, 142, 96), (107, 74, 38)]
GREEN = [(47, 106, 82), (30, 68, 56)]
LIT = [(255, 229, 138), (232, 196, 106), (255, 138, 60)]
CREAM = (217, 191, 143)


def rgba(c, a=255):
    return tuple(c[:3]) + (a,)


class Kit:
    def __init__(self, root=KIT_DEFAULT):
        self.root = Path(root)
        self.archive_prefix = None
        if self.root.is_file():
            suffix = 'SteampunkCityKit/steampunk_city_kit.json'
            with ZipFile(self.root) as archive:
                catalogs = [name for name in archive.namelist() if name.endswith(suffix)]
            if len(catalogs) != 1:
                raise ValueError(f'Expected one Steampunk City Kit catalogue in {self.root}')
            self.archive_prefix = catalogs[0][:-len(suffix)]
        self.cat = json.loads(self.read('SteampunkCityKit/steampunk_city_kit.json'))
        self._sheets = {}
        self.news = json.loads(self.read('SteampunkAutomatons/Newsboy/sheets/newsboy.json'))

    def read(self, relative):
        if self.archive_prefix is None:
            return (self.root / relative).read_bytes()
        with ZipFile(self.root) as archive:
            return archive.read(self.archive_prefix + relative)

    def image(self, relative):
        with Image.open(BytesIO(self.read(relative))) as image:
            return image.convert('RGBA')

    def sheet(self, name):
        if name not in self._sheets:
            self._sheets[name] = self.image('SteampunkCityKit/tiles/' + name)
        return self._sheets[name]

    def frames(self, piece):
        """All frames of a piece as full cells (cell-sized RGBA images)."""
        p = self.cat[piece]
        im = self.sheet(p['atlas'])
        cw, ch = p['cell'], p['cell_h']
        cols = im.width // cw
        out = []
        for f in range(p['frames']):
            i = p['row'] * cols + p['col'] + f
            c, r = i % cols, i // cols
            out.append(im.crop((c * cw, r * ch, c * cw + cw, r * ch + ch)))
        return out

    def frame(self, piece, f=0):
        return self.frames(piece)[f]

    def newsboy(self, anim='walk', shadow=True):
        a = self.news['animations'][anim]
        name = a['sheet'].replace('.png', '_shadow.png') if shadow else a['sheet']
        sheet = self.image('SteampunkAutomatons/Newsboy/sheets/' + name)
        cw, ch = self.news['cell']
        res = {}
        for r, d in enumerate(a['rows']):
            res[d.lower()] = [sheet.crop((f * cw, r * ch, f * cw + cw, r * ch + ch)) for f in range(a['frames'])]
        return res, a['frame_ms'][0], tuple(self.news['pivot'])


# ---------------------------------------------------------------- smoke removal (buildings)

def _components(mask_pts):
    pts = set(mask_pts); comps = []
    while pts:
        s = pts.pop(); q = deque([s]); comp = [s]
        while q:
            x, y = q.popleft()
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    n = (x + dx, y + dy)
                    if n in pts:
                        pts.remove(n); q.append(n); comp.append(n)
        comps.append(comp)
    return comps


def is_smoke_colour(c):
    r, g, b = c[:3]
    return min(r, g, b) >= 160 and max(r, g, b) - min(r, g, b) <= 40


SMOKE = {(210, 203, 191), (164, 156, 146), (223, 230, 230), (170, 184, 188)}


def clean_smoke(frames):
    """The kit animates only chimney smoke / boiler steam on buildings. Remove it (the town draws its own smoke
    particles at the `chimneys` points) and return (clean frame-0 image, chimney points).
    Per animated pixel: if any frame shows sky there, it is sky; otherwise take a frame where it is not smoke."""
    f0 = frames[0].copy()
    changed = set()
    for fi in frames[1:]:
        d = ImageChops.difference(f0, fi)
        bb = d.getbbox()
        if not bb:
            continue
        px = d.load()
        for y in range(bb[1], bb[3]):
            for x in range(bb[0], bb[2]):
                if any(px[x, y]):
                    changed.add((x, y))
    if not changed:
        return f0, []
    pxs = [f.load() for f in frames]
    out = f0.load()
    removed = set()
    for p in changed:
        vals = [px[p] for px in pxs]
        if any(v[3] == 0 for v in vals):
            out[p] = (0, 0, 0, 0); removed.add(p); continue
        keep = [v for v in vals if v[:3] not in SMOKE and v[:3] != OUT[:3]]
        out[p] = keep[0] if keep else max(set(vals), key=vals.count)
    # smoke that never moves (fill + its outline) connected to the removed area
    grow = True
    while grow:
        grow = False
        for (x, y) in list(removed):
            for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if n in removed or not (0 <= n[0] < f0.width and 0 <= n[1] < f0.height):
                    continue
                c = out[n]
                if c[3] and c[:3] in SMOKE:
                    out[n] = (0, 0, 0, 0); removed.add(n); grow = True
    # stray outline pixels now floating in the sky (fewer than 2 opaque 4-neighbours)
    for _ in range(3):
        for (x, y) in list(removed) + list(changed):
            for n in ((x, y), (x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if not (1 <= n[0] < f0.width - 1 and 1 <= n[1] < f0.height - 1):
                    continue
                c = out[n]
                if c[3] and c[:3] == OUT[:3]:
                    k = sum(1 for m in ((n[0] + 1, n[1]), (n[0] - 1, n[1]), (n[0], n[1] + 1), (n[0], n[1] - 1)) if out[m][3])
                    if k < 2:
                        out[n] = (0, 0, 0, 0)
    # emitters: lowest animated smoke pixel of each puff (sits on the pot / vent mouth)
    smoke_pts = [p for p in changed if any(px[p][:3] in SMOKE and px[p][3] for px in pxs)]
    chimneys = []
    for comp in _components(smoke_pts):
        if len(comp) < 12:
            continue
        by = max(p[1] for p in comp)
        bx = sorted(p[0] for p in comp if p[1] == by)
        chimneys.append((bx[len(bx) // 2], by))
    chimneys.sort(key=lambda p: (p[1], p[0]))
    return f0, chimneys


# ---------------------------------------------------------------- face space

VMIN = -4  # include the outline row(s) under the wall base


def face_base(side, x0, y0, W, u):
    """Cell (x, base_y) for face column u. Left face: x0 is the left corner column, y0 its base row.
    Right face: x0 is the front corner column (first column of the right face), y0 the base row at the front corner."""
    if side == 'L':
        return x0 + u, y0 + u // 2
    return x0 + u, y0 - u // 2


def rectify(img, side, x0, y0, W=64, H=480):
    """Unshear a wall face into a W x (H - VMIN) image; row index = (H-1) - v ... stored with v=VMIN at the bottom."""
    out = Image.new('RGBA', (W, H - VMIN))
    src = img.load(); dst = out.load()
    for u in range(W):
        x, base = face_base(side, x0, y0, W, u)
        if not (0 <= x < img.width):
            continue
        for v in range(VMIN, H):
            y = base - v
            if 0 <= y < img.height:
                dst[u, H - 1 - v] = src[x, y]
    return out


def fget(face, u, v):
    H = face.height + VMIN
    return face.getpixel((u, H - 1 - v))


def fput(face, u, v, c):
    H = face.height + VMIN
    if 0 <= u < face.width and VMIN <= v < H:
        face.putpixel((u, H - 1 - v), rgba(c))


def fband(face, v0, v1):
    """Rows v0..v1-1 of a face as an image (bottom row = v0)."""
    H = face.height + VMIN
    return face.crop((0, H - v1, face.width, H - v0))


def fpaste(face, band, v0, u0=0):
    H = face.height + VMIN
    face.alpha_composite(band, (u0, H - v0 - band.height))


def fset_band(face, band, v0, u0=0):
    """Replace (not composite) rows with a band."""
    H = face.height + VMIN
    face.paste(band, (u0, H - v0 - band.height))


def shear(face, img, side, x0, y0, vmin=VMIN, vmax=None, only_opaque=True):
    """Draw a face-space image back into cell space."""
    H = face.height + VMIN
    vmax = H if vmax is None else vmax
    src = face.load(); dst = img.load()
    for u in range(face.width):
        x, base = face_base(side, x0, y0, face.width, u)
        if not (0 <= x < img.width):
            continue
        for v in range(vmin, vmax):
            y = base - v
            if not (0 <= y < img.height):
                continue
            c = src[u, H - 1 - v]
            if c[3] or not only_opaque:
                dst[x, y] = c


def face_rect_to_cell(side, x0, y0, u0, u1, v0, v1):
    """Axis-aligned cell rectangle around a face-space rectangle (u1, v1 exclusive)."""
    pts = []
    for u in (u0, u1 - 1):
        for v in (v0, v1 - 1):
            x, base = face_base(side, x0, y0, 64, u)
            pts.append((x, base - v))
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    return {'x': min(xs), 'y': min(ys), 'w': max(xs) - min(xs) + 1, 'h': max(ys) - min(ys) + 1}


# ---------------------------------------------------------------- colour

def recolour(img, mapping, mask=None):
    """Swap exact palette colours. mapping: {(r,g,b): (r,g,b)}; mask(x, y) -> bool limits where."""
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            c = px[x, y]
            if c[3] and c[:3] in mapping and (mask is None or mask(x, y)):
                px[x, y] = rgba(mapping[c[:3]], c[3])
    return img


def ramp_map(src, dst):
    """Map a light->dark ramp onto another light->dark ramp (by position)."""
    m = {}
    for i, c in enumerate(src):
        m[c] = dst[min(len(dst) - 1, round(i * (len(dst) - 1) / max(1, len(src) - 1)))]
    return m


def trim(frames):
    """Union bbox of all frames' opaque pixels."""
    bb = None
    for f in frames:
        b = f.getbbox()
        if b:
            bb = b if bb is None else (min(bb[0], b[0]), min(bb[1], b[1]), max(bb[2], b[2]), max(bb[3], b[3]))
    return bb or (0, 0, 1, 1)


# ---------------------------------------------------------------- tiny pixel font for signs (3x5)

FONT = {
    'A': '.#.#.####.##.#', 'B': '##.#.###.#.###.', 'C': '.###..#..#...##', 'D': '##.#.##.##.###.',
    'E': '####..##.#..###', 'F': '####..##.#..#..', 'G': '.###..#.##.#.##', 'H': '#.##.####.##.#',
    'I': '###.#..#..#.###', 'K': '#.##.###.#.##.#', 'L': '#..#..#..#..###', 'M': '#.#####.##.##.#',
    'N': '##.#.##.##.##.#', 'O': '.#.#.##.##.#.#.', 'P': '##.#.###.#..#..', 'R': '##.#.###.#.##.#',
    'S': '.###...#...###.', 'T': '###.#..#..#..#.', 'U': '#.##.##.##.####', 'Y': '#.##.#.#..#..#.',
    'W': '#.##.#######.#', 'V': '#.##.##.##.#.#.', ' ': '...............',
}
FONT['A'] = '.#.' + '#.#' + '###' + '#.#' + '#.#'
FONT['H'] = '#.#' + '#.#' + '###' + '#.#' + '#.#'
FONT['W'] = '#.#' + '#.#' + '###' + '###' + '#.#'
assert all(len(g) == 15 for g in FONT.values())


def text_width(s):
    return len(s) * 4 - 1


def draw_text(face, s, u, v_top, colour, shadow=None):
    """Write text in face space; v_top is the v of the top row of the glyphs."""
    for i, ch in enumerate(s.upper()):
        g = FONT.get(ch, FONT[' '])
        for r in range(5):
            for c in range(3):
                if g[r * 3 + c] == '#':
                    if shadow:
                        fput(face, u + i * 4 + c, v_top - r - 1, shadow)
                    fput(face, u + i * 4 + c, v_top - r, colour)
