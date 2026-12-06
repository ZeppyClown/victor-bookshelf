# Films, buildings and the town layout (Agent C)

Generated data: `data/town.json` (+ twin `data/town.js`). Town name: **Victor Town**, board **32×32** (18 two-by-two buildings
read better here than on a sparse 40×40). Validated against `assets/atlas/manifest.json` and Agent E's
`Town.town.validate()` — 0 problems.

## Sources

- The 12 films: `FILMS` array (`F_(id,t,y,g,m,syn)`) in the shelf's `src.html`.
- *The Last Lecture*: the `LECTURE` object in `src.html` (year 2008, own link = the lecture video).
- 5 books: live shared state `GET https://leon-vasari-shelf.zeppyclown.workers.dev/state` → `books[]` (read only).
- Blurbs are the shelf synopses (trimmed at a word boundary with “…” if over 140 characters). No titles, years or URLs were invented.
- The shelf has **no per-film deep link or hash routing**, so every `url` is `https://zeppyclown.github.io/leon-vasari-shelf/`
  with `"todo": "no per-film deep link on the shelf yet"`. Entries that carry their own external link in the shelf data keep it in `link`
  (The Last Lecture: lecture video; four of the five books: Open Library / Penguin Random House / Google Play). *Man's Search for Meaning* has none.
- `poster` is `null` for everything (the shelf has covers for books, none for films; not needed by the town).

## Film → building table (18 entries, 18 buildings, 1:1)

| Map | Entry | Year (kind) | Building label | pieceId | Grid (x,y) | Door tile | Own link |
|---|---|---|---|---|---|---|---|
| A | The Silent Valley | 1958 (film) | The Silent Valley Picture House | `bld_clocktower` | (14,11) | door (14,13) | — |
| B | River of Salt | 1964 (film) | River of Salt Central Station | `bld_station` | (17,24) | door (17,26) | — |
| C | The Last Lecture | 2008 (book) | The Last Lecture Sky Dock | `bld_skydock` | (21,2) | door (21,4) | https://youtu.be/ji5_MqicxSo?is=cqsN6IfDPdvuz3Zz |
| D | The Blue Hour | 1962 (film) | The Blue Hour Tavern | `bld_pub` | (2,2) | door (2,4) | — |
| E | The Last Summer | 1966 (film) | The Last Summer Works | `bld_factory` | (9,2) | door (9,4) | — |
| F | The Green Road | 1969 (film) | The Green Road Post Office | `bld_postoffice` | (11,2) | door (11,4) | — |
| G | Noon in Ashes | 1971 (film) | Noon in Ashes Bank | `bld_bank` | (17,2) | door (17,4) | — |
| H | The Observer | 1973 (film) | The Observer Laboratory | `bld_laboratory` | (23,2) | door (23,4) | — |
| I | The Fallen Birds | 1975 (film) | The Fallen Birds Market Hall | `bld_market` | (3,8) | door (3,10) | — |
| J | Light in the Storm | 1978 (film) | Light in the Storm Lodgings | `bld_tenement` | (5,8) | door (5,10) | — |
| K | The Long Tide | 1981 (film) | The Long Tide Inn | `bld_pub` | (9,8) | door (9,10) | — |
| L | A Quiet War | 1985 (film) | A Quiet War Terrace | `bld_tenement` | (19,8) | door (19,10) | — |
| M | Red Door | 1989 (film) | Red Door Bakery | `bld_bakery` | (23,8) | door (23,10) | — |
| N | Man's Search for Meaning | 1946 (book) | Search for Meaning Reading Room | `bld_market` | (3,14) | door (3,16) | — |
| O | The Millionaire Fastlane | 2011 (book) | Fastlane Bank & Trust | `bld_bank` | (6,14) | door (6,16) | https://openlibrary.org/works/OL16981184W |
| P | Algorithms to Live By: The Computer Science of Human Decisions | 2016 (book) | Algorithms Computing Laboratory | `bld_laboratory` | (11,14) | door (11,16) | https://openlibrary.org/works/OL17357767W |
| Q | The Courage to Be Disliked | 2018 (book) | Courage to Be Disliked Letter Office | `bld_postoffice` | (19,14) | door (19,16) | https://play.google.com/store/books/details?id=hGFEDwAAQBAJ&source=gbs_api |
| R | No Experience Necessary: Why Betting on Yourself in Your Twenties Is the Best Decision You'll Ever Make | 2026 (book) | No Experience Necessary Toy Works | `bld_factory` | (21,14) | door (21,16) | https://www.penguinrandomhouse.com/books/789812/no-experience-necessary-by-ronnen-harary/ |

Landmarks (1–3): A clock tower cinema (flagship), B station, C sky dock. All 11 building pieces in the manifest are enterable, so every
building has a door that opens on hover.

## Layout summary

- 32×32. Central square (plaza) in the middle with the clock tower on its north side, benches and stalls around it, central avenue x=16
  running north–south toward the station; three east–west streets (y=4, 10, 16) feed the building rows and a fourth (y=26) serves the station;
  edge streets x=2 and x=25 close the loop.
- **Sky dock on the first street, station at the south edge**; tram rail along y=28 (x 0–31), with a stop beside the station at x=17. The kit’s platform edge lines the station stop, with signals and cargo props along the track. The airship loops overhead at altitude 150 px, and nine pedestrians in three coat colours follow staggered routes on the pavement.
- Park corners and an east park (x 27–30) with trees, hedges, benches and a stall; lamps along every street. 115 props, 182 pavement tiles, 32 rail tiles.
- Doors all face south (+y, screen lower-left); each door tile is a pavement tile directly below the building's footprint.

Legend: `A..R` building footprint (see table), `D` door tile, `#` pavement, `=` rail, `l` lamp, `T` tree, `h` hedge, `b` bench, `s` stall, `p` signpost or postbox, `+` platform, `r` rail signal, `c` cargo, `f` flowerbed, `u` bush.

```
     0         1         2         3
     01234567890123456789012345678901
  0  .T.T............................
  1  ................................
  2  T.DD.....EEFF....GG..CCHH....T..
  3  ..DD.....EEFF..#.GG..CCHH..T....
  4  ..D######D#D#####D###D#D##......
  5  ..#.l...l..pl...#...l...l#....T.
  6  T.#......T......#....T...#..T...
  7  ..#..T..........#........T..b...
  8  ..#IIJJ..KK.....#..LL..MM#...T..
  9  T.#IIJJ..KK.....#..LL..MM#.T....
 10  ..#D#D###D#########Dl##D##......
 11  ..#.l...l...##AA#####...l#....T.
 12  ..#.........b#AA####b....#.fsu..
 13  .T#.T...T...s#D##ps##..T.#.Tf...
 14  ..#NN.OO...PP.l.#.lQQRR..#.u....
 15  ..#NN.OO...PP...#..QQRR..#.hh.h.
 16  ..#D##D####D#######D#D####..T...
 17  T.#.l...l...l...#..pl...l#......
 18  ..#.............#........#..hhh.
 19  ..#.T.b.....T...#...T.T..#...T..
 20  ..#.....T.......#.......T#......
 21  .T#......b......#.hh.b...#.T....
 22  ..#..T....T..hh.#.....T..#..b.T.
 23  ..#..T...T......#........#......
 24  T.#lT.......T...#BB...Tl.#.T....
 25  ..#.............#BB......#...T..
 26  ..###############D########......
 27  .....l...l..rl+bp++bcscl.......r
 28  ================================
 29  ......hhh...............hh......
 30  .T..T...T...T...T...T...T...T.T.
 31  ................................
