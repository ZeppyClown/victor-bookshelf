# Regenerates the no-JS film list in index.html from data/town.json (between FILMS:START/END markers).
# Usage, from portfolio/:  python3 -I tests/E-noscript-list.py "$PWD"
import json, html, re, sys
root = sys.argv[1]
d = json.load(open(root + '/data/town.json'))
blds = {b['id']: b for b in d.get('buildings', [])}
def k(f): return (not blds.get(f.get('buildingId'), {}).get('landmark', False), f.get('title', '').casefold())
items = []
for f in sorted(d.get('films', []), key=k):
    t = html.escape(f.get('title') or f['id'])
    year = ' (%s)' % f['year'] if f.get('year') else ''
    kind = 'Book' if f.get('kind') == 'book' else 'Film'
    place = blds.get(f.get('buildingId'), {}).get('label')
    extra = ' <span class="kind">%s%s</span>' % (kind, ' · ' + html.escape(place) if place else '')
    link = '<a href="%s" rel="noopener">%s</a>' % (html.escape(f['url'], quote=True), t) if f.get('url') else t + ' (link to come)'
    items.append('    <li id="%s">%s%s%s</li>' % (html.escape(f['id']), link, year, extra))
block = '<!-- FILMS:START -->\n  <ul class="film-list">\n' + '\n'.join(items) + '\n  </ul>\n  <!-- FILMS:END -->'
p = root + '/index.html'
s = open(p).read()
s2 = re.sub(r'<!-- FILMS:START -->.*?<!-- FILMS:END -->', lambda m: block, s, flags=re.S)
open(p, 'w').write(s2)
print(len(items), 'films;', 'changed' if s2 != s else 'unchanged')
