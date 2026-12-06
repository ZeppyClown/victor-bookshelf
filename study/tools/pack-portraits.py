#!/usr/bin/env python3
"""Crew portraits (assets/portraits/gunner.png, mechanic.png, scout.png), made from the crew's own sprites.

Run:  /tmp/lv-kit/venv/bin/python -I tools/pack-portraits.py      (after tools/pack-world.py)

Source: the packed world atlas (assets/atlas/world.png + world.json), i.e. the bots' Post-Apocalypse bodies with
their recoloured jackets. Each portrait is a head-and-shoulders crop of the bot's campfire pose (bot_<id>_sit_right: no rifle in front of the
jacket, so the jacket colour reads), scaled up
by a whole number (x4, nearest neighbour: no new detail, no blur), on a card in the bot's jacket colour with a
pixel frame. 64 x 64, shown at 1x with image-rendering: pixelated (the crew strip's 64 x 64 slot).
No third-party portrait art is used (the old "scifi portrait pack" had no licence and is gone).
"""
import json, os, argparse
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('--atlas', default=os.path.join(HERE, '..', 'assets', 'atlas'))
ap.add_argument('--out', default=os.path.join(HERE, '..', 'assets', 'portraits'))
a = ap.parse_args()

SIZE, SCALE, ROWS = 64, 4, 15          # 64 x 64 card; x4; the top 15 rows of the sprite = head and shoulders
OUTLINE = (44, 29, 53)                 # the Post-Apocalypse outline purple
CREW = {'gunner': '#5b7d3a', 'mechanic': '#a35f37', 'scout': '#3c6c99'}   # jacket colours (js/outpost.js CREW)

atlas = Image.open(os.path.join(a.atlas, 'world.png')).convert('RGBA')
sprites = json.load(open(os.path.join(a.atlas, 'world.json')))['sprites']


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def mix(c, d, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(c, d))


os.makedirs(a.out, exist_ok=True)
for bot, colour in CREW.items():
    s = sprites[f'bot_{bot}_sit_right']
    body = atlas.crop((s['x'], s['y'], s['x'] + s['w'], s['y'] + s['h']))
    top = body.getchannel('A').getbbox()[1]
    bust = body.crop((0, top, body.width, top + 10))                  # head + upper jacket (legs stay out)
    bb = bust.getchannel('A').getbbox()
    bust = body.crop((bb[0], top, bb[2], top + ROWS))
    bust = bust.resize((bust.width * SCALE, bust.height * SCALE), Image.NEAREST)

    jacket = rgb(colour)
    light, dark = mix(jacket, (251, 244, 228), 0.62), mix(jacket, (20, 14, 24), 0.45)
    card = Image.new('RGBA', (SIZE, SIZE), light + (255,))
    d = ImageDraw.Draw(card)
    # soft pixel "sunburst": two lighter bands behind the head, then the frame
    for k, y in enumerate(range(6, SIZE - 6, 8)):
        if k % 2:
            d.rectangle([3, y, SIZE - 4, y + 3], fill=mix(light, (251, 244, 228), 0.35) + (255,))
    d.rectangle([0, SIZE - 14, SIZE - 1, SIZE - 1], fill=mix(jacket, light, 0.35) + (255,))   # the ground band
    card.alpha_composite(bust, ((SIZE - bust.width) // 2, 6))     # head near the top, shoulders run under the frame
    d = ImageDraw.Draw(card)
    d.rectangle([0, 0, SIZE - 1, SIZE - 1], outline=OUTLINE + (255,), width=2)
    d.rectangle([2, 2, SIZE - 3, SIZE - 3], outline=jacket + (255,), width=2)
    d.line([4, 4, SIZE - 5, 4], fill=mix(jacket, (251, 244, 228), 0.4) + (255,))   # top highlight
    for x, y in [(0, 0), (SIZE - 1, 0), (0, SIZE - 1), (SIZE - 1, SIZE - 1)]:
        card.putpixel((x, y), (0, 0, 0, 0))                                            # rounded corners
    card.save(os.path.join(a.out, bot + '.png'), optimize=True)
    print(bot, card.size, f'from bot_{bot}_sit_right (x{SCALE})')
