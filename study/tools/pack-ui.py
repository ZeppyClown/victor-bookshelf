#!/usr/bin/env python3
"""Cut the desk UI pieces into assets/ui/ and write assets/ui/ui.json.

Run:  /tmp/lv-kit/venv/bin/python -I tools/pack-ui.py [--packs /tmp/lv-assets] [--out assets/ui]

Cozy Desk UI (Werter, demo): hand-inked art drawn at 2x. Each used piece is written as
  <name>@2x.png  (source pixels, for devicePixelRatio >= 2)   and   <name>.png  (1x, Lanczos half-size).
  This is painted art, not pixel art, so smooth resampling is correct here.
Hollow Creek UI kit (maltyy): pixel art, copied 1:1 as hc_*.png; scale by whole numbers with
  image-rendering: pixelated.
Composed here: frame_cardboard (cardboard panel with a transparent window, for the outpost canvas) and
  card_portrait (card frame whose grey window is cleared so a portrait can sit behind it).

ui.json (+ ui.js setting window.STUDY_UI to the same object): { "<name>": { "file", "file2x"?, "w", "h", "slice"?: {"top","right","bottom","left"} (1x px, CSS
border-image order), "src" } }.  9-slice values come from the pack's SliceBorders.json ([l,b,r,t] at 2x),
halved and rounded up.
"""
import json, os, argparse, math
from PIL import Image, ImageDraw

ap = argparse.ArgumentParser()
ap.add_argument('--packs', default='/tmp/lv-assets')
ap.add_argument('--out', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'ui'))
a = ap.parse_args()
CZ = os.path.join(a.packs, 'CozyDeskUI_Demo', 'CozyDeskUI_Demo') + '/'
HC = os.path.join(a.packs, 'HollowCreek_UI_Kit_Free', 'HollowCreek_UI_Kit_Free') + '/'
SB = json.load(open(CZ + 'SliceBorders.json'))
os.makedirs(a.out, exist_ok=True)
for f in os.listdir(a.out):            # the folder is fully generated: drop stale outputs
    if f.endswith('.png'):
        os.remove(os.path.join(a.out, f))
UI = {}


def slice1x(b2):
    l, b, r, t = b2
    h = lambda v: int(math.ceil(v / 2))
    return {'top': h(t), 'right': h(r), 'bottom': h(b), 'left': h(l)}


def emit(name, im2, src, border2=None):
    """im2 = 2x image. Writes name@2x.png and name.png (half size)."""
    w, h = (im2.width + 1) // 2, (im2.height + 1) // 2
    im2.save(os.path.join(a.out, name + '@2x.png'), optimize=True)
    im2.resize((w, h), Image.LANCZOS).save(os.path.join(a.out, name + '.png'), optimize=True)
    e = {'file': name + '.png', 'file2x': name + '@2x.png', 'w': w, 'h': h, 'src': 'Cozy Desk UI demo: ' + src}
    if border2:
        e['slice'] = slice1x(border2)
    UI[name] = e


def cz(name, rel):
    im = Image.open(CZ + rel).convert('RGBA')
    emit(name, im, rel, SB.get(rel))
    return im


# panels / containers
cz('panel_paper', 'Containers/Paper/PanelPaper.png')
cz('panel_notebook', 'Containers/Notebook/PanelNotebook.png')
card = cz('panel_cardboard', 'Containers/Cardboard/PanelCardboardSmall.png')
cz('sticky_yellow', 'Containers/StickyNotes/StickyNote_yellow.png')
cz('card_frame', 'Cards/CardFrames/Card_common.png')
cz('card_back_teal', 'Cards/CardBacks/CardBack_teal.png')
cz('bubble', 'Dialogue/SpeechBubbles/Bubble_white_down.png')
cz('slot', 'Inventory/ItemSlots/Square/ItemSlotSquare_normal.png')
cz('slot_selected', 'Inventory/ItemSlots/Square/ItemSlotSquare_selected.png')
# buttons (states share one canvas size)
for col in ('orange', 'cream'):
    for st in ('', '_hover', '_pressed', '_disabled'):
        cz(f'btn_{col}{st}', f'Buttons/Rect/ButtonRect_{col}{st}.png')
cz('btn_square', 'Buttons/Square/ButtonSquare_cream.png')
cz('btn_square_pressed', 'Buttons/Square/ButtonSquare_cream_pressed.png')
cz('btn_round_teal', 'Buttons/Round/ButtonRound_teal.png')
cz('btn_round_teal_pressed', 'Buttons/Round/ButtonRound_teal_pressed.png')
cz('arrow_left', 'Arrows/Default/ArrowDefault_left.png')
cz('arrow_right', 'Arrows/Default/ArrowDefault_right.png')
# checkbox / switch / bars / header / decorations
cz('checkbox_off', 'Checkboxes/Checkbox/Checkbox_sage_off.png')
cz('checkbox_on', 'Checkboxes/Checkbox/Checkbox_sage_on.png')
cz('switch_off', 'Checkboxes/Switch/Switch_sage_off.png')
cz('switch_on', 'Checkboxes/Switch/Switch_sage_on.png')
cz('bar_track', 'Bars/ProgressBars/BarTrack.png')
cz('bar_fill', 'Bars/ProgressBars/BarFill_sage.png')
cz('ribbon', 'Headers/Ribbons/Ribbon_orange.png')
cz('tape', 'Decorations/Tape/TapeShort_cream.png')
cz('sticker_star', 'Decorations/Stickers/StickerStar_mustard.png')
cz('pin', 'Decorations/Pins/Pin_red.png')
# icons: 32px and 64px versions are the 1x / 2x pair
for ic in ('coin', 'gem', 'heart', 'home', 'settings', 'star'):
    for style, pre in (('', 'Icon'), ('_outline', 'IconOutline')):
        d = 'Icons Default' if not style else 'Icons Outline'
        i2 = Image.open(CZ + f'Icons/{d}/64px/{pre}_{ic}_64px.png').convert('RGBA')
        i1 = Image.open(CZ + f'Icons/{d}/32px/{pre}_{ic}_32px.png').convert('RGBA')
        n = f'icon_{ic}{style}'
        i2.save(os.path.join(a.out, n + '@2x.png'), optimize=True); i1.save(os.path.join(a.out, n + '.png'), optimize=True)
        UI[n] = {'file': n + '.png', 'file2x': n + '@2x.png', 'w': 32, 'h': 32,
                 'src': f'Cozy Desk UI demo: Icons/{d}/32px + 64px'}

# composed: cardboard frame with a transparent window (same 9-slice as the panel; middle is empty)
rel = 'Containers/Cardboard/PanelCardboardSmall.png'
l, b, r, t = SB[rel]
fr = card.copy()
ink = (52, 36, 35, 255)
hole = (l, t, fr.width - r, fr.height - b)
d = ImageDraw.Draw(fr)
d.rounded_rectangle((hole[0] - 8, hole[1] - 8, hole[2] + 7, hole[3] + 7), radius=10, fill=ink)   # inner ink lip
mask = Image.new('L', fr.size, 0)
ImageDraw.Draw(mask).rounded_rectangle(hole, radius=6, fill=255)
fr.paste((0, 0, 0, 0), (0, 0), mask)
# clear the rest of the middle completely so the 9-slice centre is transparent
fr.paste((0, 0, 0, 0), (l, t, fr.width - r, fr.height - b))
emit('frame_cardboard', fr, rel + ' (composed: window cut + inner ink lip)', SB[rel])

# composed: card frame with its grey window cleared (portrait sits behind)
cf = Image.open(CZ + 'Cards/CardFrames/Card_common.png').convert('RGBA')
ImageDraw.floodfill(cf, (135, 120), (0, 0, 0, 0), thresh=40)
win = None
al = cf.getchannel('A')
# window bbox = transparent pixels strictly inside the card (scan around the seed)
xs = [x for x in range(cf.width) if al.getpixel((x, 120)) == 0]
inner = [x for x in xs if 20 < x < cf.width - 20]
ys = [y for y in range(cf.height) if al.getpixel((135, y)) == 0 and 20 < y < cf.height - 20]
emit('card_portrait', cf, 'Cards/CardFrames/Card_common.png (window cleared)')
UI['card_portrait']['window'] = {'x': min(inner) // 2, 'y': min(ys) // 2,
                                 'w': (max(inner) - min(inner) + 1) // 2, 'h': (max(ys) - min(ys) + 1) // 2}

# Hollow Creek pixel bits for the in-window HUD (1:1, pixelated)
for n, rel in {'hc_tired': 'status_icons/tired.png', 'hc_armored': 'status_icons/armored.png',
               'hc_hidden': 'status_icons/hidden.png', 'hc_cold': 'status_icons/cold.png',
               'hc_marker_zombie': 'hud/map_marker_zombie.png', 'hc_marker_safe': 'hud/map_marker_safe.png',
               'hc_marker_player': 'hud/map_marker_player.png', 'hc_title_survived': 'titles/survived.png',
               'hc_title_paused': 'titles/paused.png', 'hc_panel_paper': 'panels/panel_paper_48.png'}.items():
    im = Image.open(HC + rel).convert('RGBA')
    im.save(os.path.join(a.out, n + '.png'), optimize=True)
    UI[n] = {'file': n + '.png', 'w': im.width, 'h': im.height, 'pixel': True, 'src': 'Hollow Creek UI kit: ' + rel}

json.dump(UI, open(os.path.join(a.out, 'ui.json'), 'w'), indent=1)
# same data as a classic script (works from file://, where fetch/XHR of ui.json is blocked)
open(os.path.join(a.out, 'ui.js'), 'w').write('window.STUDY_UI = ' + json.dumps(UI, indent=1) + ';\n')
print(len(UI), 'ui entries')
