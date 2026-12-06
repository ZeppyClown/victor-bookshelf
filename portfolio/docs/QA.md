# Victor Town integration QA

The town passes the local interaction checks below. The owner requested publication with the outstanding checks documented below. The readable JavaScript exceeds the 60 KB cap, all destinations resolve to the shelf homepage, and the Android hardware check is outstanding.

## Functional and visual checks

Playwright drove Chrome over local HTTP at 1440×900 DPR 1, 800×1000 DPR 1 with touch, and 390×844 DPR 2 with touch. Chrome also loaded the direct file at 1440×900.

| Check | Result |
|---|---|
| Film-to-building mapping and new-tab opening | 18/18 on each of four runs (72 opens). Every building calls its configured URL with `_blank` and `noopener`. All 18 URLs resolve to the shared shelf homepage. Individual destinations remain unavailable. |
| Desktop hover, title, year, and door state | 18/18 over HTTP and direct file. Each tested tooltip stayed inside the viewport. |
| Controls and search | Passed mouse drag and wheel, touch drag and pinch, reset and zoom controls, minimap picking and toggle, dusk toggle, keyboard pan and search. Directory has 18 keyboard-reachable building controls and 18 new-tab links. |
| Deep link | `#film-valley` selected the clock tower on all four runs. A keyboard search and Enter selected it and placed the sprite centre at the midpoint of the visible area beside the desktop directory. |
| No JavaScript | 18 visible links in the static list. Each points to the working shelf homepage. |
| Reduced motion | 0 redraws in the idle 450 ms sampling window at each viewport. Controls and door opening remained usable. |
| Door visibility | 0 overlapping opaque pixels from foreground buildings and props on the 18 static door rectangles at zoom 1. Door centre hit tests returned the correct building on all four runs. |
| Pixel art and chrome | Canvas interpolation off on desktop and the emulated DPR 2 phone. Reviewed the desktop, tablet, and phone dusk layouts. The minimap clips viewport shading to the board. |
| Resize and orientation event | Passed all four runs. The camera viewport resized and the scene stayed usable. |
| Console and assets | 0 warnings, errors, failed requests, or external load requests in the four runs. Scene validator passed 25/25. The input and effects fixtures also completed without JavaScript errors. |

## Performance

Cold-cache Chrome loaded the site with 75 ms latency and a 200,000 B/s download cap. The phone profile used 4× CPU throttling and browser touch emulation on the same laptop.

| Metric | Desktop | Emulated phone | Result |
|---|---:|---:|---|
| Initial decoded response bytes across the document and 16 resources | 421,624 | 421,624 | Pass against 3 MB |
| First contentful paint | 460 ms | 492 ms | Pass against 1.5 s in this run |
| Pan FPS sampled every 0.5 s over 10 s | 60 | 60 | Pass in these profiles |
| Initial default-zoom image draws | 121 | 50 | Pass against 300 |
| Dusk default-zoom image draws | 143 | 59 | Pass against 300. The tablet measured 103. |
| Idle redraws with effects offscreen, over 800 ms | 0 | 0 | Pass |
| Atlas | 2044×1015 | 2044×1015 | Pass. One PNG. |

**Readable JavaScript fails the budget.** The application modules total 79,457 bytes. Including the generated scene and atlas scripts brings the external script total to 131,690 bytes. The code ships without minification. The measurements above do not cover a physical Android device.

## Content and release status

- Matched all 18 titles and years against the deployed shelf and its book data endpoint. The 12 films marked hidden on the shelf are included in the town. The project keeps the source links as supplied. [Film and building inventory](FILMS.md)
- Mekai Games is credited. The assets folder contains one packed atlas, its manifests, and two local fonts with licences. The kit ZIP and loose kit files are absent. [Asset credits](../CREDITS.md)
- The GitHub Pages path is `/leon-vasari-shelf/portfolio/`. The release check still requires the JavaScript budget, real-device verification, and confirmation of the individual entry destinations. The owner decisions are the flagship, the hidden films and books, and the town name.

## Traffic update

Chrome simulation covered a complete airship circuit and both tram directions. All four airship facings and all four propeller frames appeared. The tram followed the centre of the 32-tile track and paused at the station and both termini. All nine pedestrians animated across three coat colours. Reduced motion held traffic still. The town validator passed 25/25.

The updated atlas is 2048×1623. A throttled Chrome run measured 58–60 fps on desktop and 60 fps with phone emulation during panning, with 130 and 58 initial image draws respectively. The updated first load was approximately 498 KB. This run used browser emulation for the phone.
