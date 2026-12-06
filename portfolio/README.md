# Victor Town

Explore Victor's film and book shelf as an isometric steampunk town. Open `index.html` directly or serve this folder with Python.

```sh
cd portfolio
python3 -m http.server 8000
```

Open `http://localhost:8000/`. Drag to pan, scroll or pinch to zoom, and open the Directory to search. Click a building to open its shelf link. On touchscreens, tap once to select it and again to open the link.

The GitHub Pages target is the [portfolio folder in the existing shelf site](https://zeppyclown.github.io/leon-vasari-shelf/portfolio/). The folder needs no build step. See [release QA](docs/QA.md) for deployment status.

## Add a film or book

Add one entry to `films` and one to `buildings` in `data/town.json`. Cross-reference their IDs and place the door on an adjacent pavement tile. Then regenerate the browser copy and the no-JavaScript directory from this folder.

```sh
python3 -c 'import json; from pathlib import Path; p = Path("data/town.json"); p.with_suffix(".js").write_text("/* generated from town.json */\nwindow.TOWN_DATA = " + json.dumps(json.loads(p.read_text()), ensure_ascii=False) + ";\n")'
python3 -I tests/E-noscript-list.py "$PWD"
```

Open `tests/E-town.html` to validate the scene. Check the door in the town after placing or moving a building.

## Update the sprite kit

With Pillow installed, run `python3 -B tools/pack-atlas.py` to read `SteampunkCityKit_FREE_v1.1.zip` from the repository root. Use `--kit` to pass another ZIP or an extracted kit folder. Keep the piece IDs in the town data stable. Check the new sprites in `tests/A-atlas.html` and verify door placement again. See [asset credits and licence](CREDITS.md).
