// Playwright QA for v0.2 increment 1 (agent I): mayor's map <-> defence view, camera tour, peek, bars, branding.
// Run: node tests/qa-v02.cjs [local|server|all]     Screenshots: /tmp/s2-I-*.png     Results: /tmp/s2-I-results.json
// local  = file:// (local mode). A skewable Date.now (window.__skew(ms)) jumps the timer to the end of a phase.
// server = wrangler dev on :8797 (1 min = 1 s, password set, state in /tmp/s2-I-qa) + a static server on :8098 serving
//          the repo root (the page loads ../portfolio/, like GitHub Pages). Both are stopped at the end.
const {createRequire} = require('module');
const pw = createRequire('/Users/victorchua/.npm/_npx/e41f203b7505f1fb/node_modules/x.js')('playwright');
const {spawn} = require('child_process'), fs = require('fs'), path = require('path');
const STUDY = path.join(__dirname, '..'), REPO = path.join(STUDY, '..');
const FILE = 'file://' + path.join(STUDY, 'index.html');
const API = 'http://127.0.0.1:8797', PAGE = 'http://127.0.0.1:8098/study/index.html', PASSWORD = 'qa v02 password';
const which = process.argv[2] || 'all';
const results = [];
const rec = (name, ok, detail) => { results.push({name, ok: !!ok, detail}); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' — ' + detail); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const up = async url => { try { await fetch(url); return true; } catch { return false; } };

(async () => {
  const b = await pw.chromium.launch();
  async function newPage(opts = {}) {
    const c = await b.newContext({viewport: opts.viewport || {width: 1440, height: 900}, deviceScaleFactor: opts.dpr || 1,
      reducedMotion: opts.reduced ? 'reduce' : 'no-preference', isMobile: !!opts.mobile, hasTouch: !!opts.mobile});
    await c.addInitScript(() => { const real = Date.now.bind(Date); let skew = 0; Date.now = () => real() + skew; window.__skew = ms => { skew += ms; }; });
    if (opts.server) await c.addInitScript(api => { if (!localStorage.getItem('study.api')) localStorage.setItem('study.api', api); }, API);
    const p = await c.newPage(); p.logs = []; p.reqs = []; p.bad = [];
    p.on('console', m => { if (['error', 'warning'].includes(m.type())) p.logs.push(m.type() + ': ' + m.text()); });
    p.on('pageerror', e => p.logs.push('pageerror: ' + e.message));
    p.on('requestfailed', r => p.bad.push('failed ' + r.url()));
    p.on('response', r => { if (r.status() >= 400) p.bad.push(r.status() + ' ' + r.url()); });
    p.on('request', r => p.reqs.push(r.url()));
    return {c, p};
  }
  const app = p => p.evaluate(() => {
    const s = Study.app.state, cv = document.getElementById('outpost'), host = document.querySelector('.mayor-host');
    return {view: Study.app.view, peek: Study.app.peek, mode: Study.api.mode, phase: s && s.session.phase, canvasShown: !cv.hidden, mapShown: !!host && !host.hidden,
      cam: Study.siege.stats.camera, scale: Study.siege.stats.scale, zoom: Study.siege.stats.zoom, bars: Study.siege.stats.bars, drawn: Study.siege.stats.drawn,
      title: document.title, brand: document.querySelector('.brand-ribbon').textContent, sub: document.querySelector('.brand-sub').textContent,
      toggle: document.querySelector('.view-toggle').textContent.trim(), canvas: [cv.width, cv.height], dpr: devicePixelRatio};
  });
  const shot = (p, n) => p.screenshot({path: `/tmp/s2-I-${n}.png`});
  const toPhase = async (p, ph, max = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < max) { if ((await app(p)).phase === ph) return true; await wait(150); } return false; };
  // sample the camera for `ms`, return the largest step speed (CSS px/s over 1 s windows) and the total distance
  async function drift(p, ms) {
    const pts = [];
    for (let t = 0; t <= ms; t += 1000) { const a = await app(p); pts.push(a.cam); if (t < ms) await wait(1000); }
    let max = 0, dist = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) * pts[i].zoom; max = Math.max(max, d); dist += d; }
    return {max: Math.round(max * 10) / 10, dist: Math.round(dist), first: pts[0], last: pts[pts.length - 1]};
  }
  function expectedReqs(p, server) {
    const ok = u => server ? (u.startsWith('http://127.0.0.1:8098/study/') || u.startsWith('http://127.0.0.1:8098/portfolio/assets/atlas/') || u.startsWith(API + '/'))
      : (u.startsWith('file://' + STUDY + '/') || u.startsWith('file://' + REPO + '/portfolio/assets/atlas/') || u.startsWith('data:'));
    return p.reqs.filter(u => !ok(u));
  }

  // ---------------------------------------------------------------- local mode (file://)
  async function local() {
    for (const [tag, opt] of [['1440', {}], ['390', {viewport: {width: 390, height: 844}, mobile: true}]]) {
      const {c, p} = await newPage(opt);
      await p.goto(FILE); await p.waitForTimeout(1500);
      let a = await app(p);
      rec(`local ${tag}: idle shows the mayor's map`, a.view === 'mayor' && a.mapShown && !a.canvasShown && a.mode === 'local', `view ${a.view}, mode ${a.mode}`);
      rec(`local ${tag}: branding`, a.brand === 'Clinkerwick' && /Mayor.s desk/.test(a.sub) && /^Clinkerwick — Mayor.s desk$/.test(a.title), `ribbon "${a.brand}", sub "${a.sub}", title "${a.title}"`);
      await shot(p, `local-${tag}-map`);
      // hover a gate, then keyboard-focus a tower sticker: the note card appears
      const gate = p.locator('.mk-gate[data-id="gate-w"]');
      await gate.scrollIntoViewIfNeeded(); await gate.hover(); await p.waitForTimeout(300);
      let note = await p.evaluate(() => { const n = document.querySelector('.mayor-note'); return n && !n.hidden ? n.textContent.replace(/\s+/g, ' ').trim() : ''; });
      rec(`local ${tag}: hover a gate shows its note`, /Gate/.test(note) && /hp/.test(note), note.slice(0, 90));
      if (tag === '1440') await shot(p, `local-${tag}-map-hover`);
      await p.mouse.move(2, 2);
      await p.evaluate(() => document.querySelector('.mk-tower').focus()); await p.waitForTimeout(300);
      note = await p.evaluate(() => { const n = document.querySelector('.mayor-note'); return n && !n.hidden ? n.textContent.replace(/\s+/g, ' ').trim() : ''; });
      rec(`local ${tag}: keyboard focus on a tower shows its note`, /level/.test(note), note.slice(0, 90));
      await p.evaluate(() => document.activeElement && document.activeElement.blur());
      // peek at the defence view while idle
      await p.click('.view-toggle'); await p.waitForTimeout(1200);
      a = await app(p);
      rec(`local ${tag}: peek -> defence view`, a.view === 'siege' && a.canvasShown && !a.mapShown && a.peek, `toggle "${a.toggle}", scale ${a.scale}, zoom ${a.zoom}`);
      await p.click('.view-toggle'); await p.waitForTimeout(400);
      a = await app(p); rec(`local ${tag}: peek back -> map`, a.view === 'mayor' && !a.peek, `toggle "${a.toggle}"`);
      // focus
      await p.click('[data-ref=startBtn]'); await p.waitForTimeout(1500);
      a = await app(p);
      rec(`local ${tag}: focus -> defence view at a whole-number scale`, a.phase === 'focus' && a.view === 'siege' && Number.isInteger(a.scale) && a.scale >= 1 && a.zoom === 1,
        `scale ${a.scale}, zoom ${a.zoom}, canvas ${a.canvas.join('x')}, stop ${a.cam.stop}, drawn ${a.drawn}, bars ${a.bars}, title "${a.title}"`);
      await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(200);
      await shot(p, `local-${tag}-focus`);
      if (tag === '1440') {
        // hold on the first gate (14 s), then drift; measure over 24 s
        const d = await drift(p, 24000);
        rec('local 1440: camera holds on a gate, then drifts gently', d.dist > 20 && d.max <= 16, `moved ${d.dist} CSS px in 24 s, fastest ${d.max} px/s, ${d.first.stop} -> ${d.last.stop} (${d.last.mode})`);
        await shot(p, 'local-1440-focus-drift');
      } else {
        const d = await drift(p, 4000);
        rec('local 390: 1x crop round a gate', d.first.stop && /^gate-/.test(d.first.stop) && d.max <= 16, `stop ${d.first.stop}, at (${d.first.x}, ${d.first.y}), fastest ${d.max} px/s`);
      }
      // peek at the map during focus, then back
      await p.click('.view-toggle'); await p.waitForTimeout(500); a = await app(p);
      rec(`local ${tag}: peek at the map during focus`, a.view === 'mayor' && a.mapShown && a.peek, `toggle "${a.toggle}"`);
      if (tag === '1440') await shot(p, 'local-1440-focus-peek');
      await p.click('.view-toggle'); await p.waitForTimeout(500); a = await app(p);
      rec(`local ${tag}: back to the defence`, a.view === 'siege' && !a.peek, `toggle "${a.toggle}"`);
      // jump to the end of focus -> break -> map
      await p.evaluate(() => window.__skew(16 * 60000)); const brk = await toPhase(p, 'break');
      await p.waitForTimeout(600); a = await app(p);
      rec(`local ${tag}: break -> mayor's map`, brk && a.view === 'mayor' && a.mapShown && !a.canvasShown, `phase ${a.phase}, view ${a.view}, title "${a.title}"`);
      await shot(p, `local-${tag}-break`);
      await p.click('[data-ref=skipBtn]'); await toPhase(p, 'idle'); a = await app(p);
      rec(`local ${tag}: skip break -> idle map`, a.phase === 'idle' && a.view === 'mayor', `phase ${a.phase}`);
      rec(`local ${tag}: console clean`, p.logs.length === 0, p.logs.join(' | ') || '0 errors, 0 warnings');
      const ext = expectedReqs(p, false);
      rec(`local ${tag}: only expected requests`, ext.length === 0 && p.bad.length === 0, (ext.concat(p.bad).join(' ') || `${p.reqs.length} requests, all page files or ../portfolio/assets/atlas/`));
      await c.close();
    }

    // reduced motion: static camera; tower/wall art checks; breach + units close-up at 2x (retina)
    {
      const {c, p} = await newPage({reduced: true});
      await p.goto(FILE); await p.waitForTimeout(1200);
      await p.click('[data-ref=startBtn]'); await p.waitForTimeout(1200);
      const d = await drift(p, 18000);
      rec('local reduced motion: camera static', d.dist === 0 && d.first.mode === 'static', `moved ${d.dist} px in 18 s, mode ${d.first.mode}, stop ${d.first.stop}`);
      const red = await p.evaluate(() => Study.siege.stats.redraws);
      await p.waitForTimeout(3000);
      const red2 = await p.evaluate(() => Study.siege.stats.redraws);
      rec('local reduced motion: no animation redraws', red2 === red, `redraws ${red} -> ${red2} in 3 s`);
      await shot(p, 'local-reduced');
      rec('local reduced motion: console clean', p.logs.length === 0, p.logs.join(' | ') || 'clean');
      await c.close();
    }
    {
      const {c, p} = await newPage({dpr: 2});
      await p.goto(FILE); await p.waitForTimeout(1200);
      await p.click('.view-toggle'); await p.waitForTimeout(1200);
      const info = await p.evaluate(() => ({
        beam: Study.isoatlas.sprite('fx_beam'), kitBeam: ATLAS_MANIFEST.sprites.fx_beam, stats: Study.siege.stats,
        horde: Study.isoatlas.has('hz_small_walk_se'), top: Study.isoatlas.top('tw_tesla_l3_idle')}));
      rec('atlas: siege fx_beam wins over the portfolio fx_beam', info.beam && info.beam.w === 144 && info.beam.h === 112 && info.kitBeam.w !== 144, `fx_beam ${info.beam.w}x${info.beam.h} (kit ${info.kitBeam.w}x${info.kitBeam.h})`);
      rec('local retina: backing scale 2 = 1 CSS px per world px', info.stats.scale === 2 && info.stats.zoom === 1, `scale ${info.stats.scale}, zoom ${info.stats.zoom}, sources ${info.stats.sources.join('+')}`);
      rec('local: tower tops from the fallback table on file:// (image is cross-origin)', info.top === null, `isoatlas.top = ${info.top}`);
      // a breach, a breached gate, and five zombies at gate-w (shadows are baked into the horde art: none added)
      await p.evaluate(() => {
        Study.siege.lookAt('gate-w');
        // the app pushes fresh state every tick (no `siege` yet), so edit the demo the view falls back to
        const T = STUDY_TOWN, g = T.gates.find(x => x.id === 'gate-w');
        window.__hp = Object.assign({}, T.demo.hp); Object.assign(T.demo.hp, {'wall-w2': 0, 'gate-w': 0});
        Study.siege.debug.redraw();
        const u = [];
        ['hz_small', 'hz_big', 'hz_axe', 'hr_scuttler', 'hr_walker', 'hr_brute'].forEach((k, i) => u.push({id: 'u' + i, pieceId: k + '_walk_se', gx: g.gridX - 1.6 - (i % 2) * 0.9, gy: g.gridY - 2.5 + i * 0.85, frame: i, hp: 3 + i, maxHp: 9}));
        Study.siege.setUnits(u);
      });
      await p.waitForTimeout(6000);
      await shot(p, 'local-retina-breach');
      await p.evaluate(() => { Study.siege.setUnits([]); Study.siege.tour(); Object.assign(STUDY_TOWN.demo.hp, window.__hp); });
      rec('local retina: console clean', p.logs.length === 0, p.logs.join(' | ') || 'clean');
      await c.close();
    }
    {
      const {c, p} = await newPage({viewport: {width: 2560, height: 1440}});
      await p.goto(FILE); await p.waitForTimeout(1200);
      await p.click('.view-toggle'); await p.waitForTimeout(1500);
      const a = await app(p);
      rec('local 2560x1440: 2x where it fits', a.scale === 2 && a.zoom === 2, `canvas ${a.canvas.join('x')}, scale ${a.scale}, zoom ${a.zoom}, bars ${a.bars}`);
      await shot(p, 'local-2560-2x');
      rec('local 2560: console clean', p.logs.length === 0, p.logs.join(' | ') || 'clean');
      await c.close();
    }
  }

  // ---------------------------------------------------------------- server mode
  const procs = [];
  async function server() {
    fs.rmSync('/tmp/s2-I-qa', {recursive: true, force: true});
    procs.push(spawn('npx', ['wrangler', 'dev', '--port', '8797', '--persist-to', '/tmp/s2-I-qa', '--var', 'DEV_TIME_SCALE:0.016666666666666666',
      '--var', 'OUTPOST_PASSWORD:' + PASSWORD], {cwd: path.join(STUDY, 'worker'), stdio: 'ignore', detached: true}));
    if (!await up(PAGE)) procs.push(spawn('python3', ['-m', 'http.server', '8098', '--bind', '127.0.0.1'], {cwd: REPO, stdio: 'ignore', detached: true}));
    for (let i = 0; i < 120 && !(await up(API + '/api/state') && await up(PAGE)); i++) await wait(500);
    for (const [tag, opt] of [['1440', {}], ['390', {viewport: {width: 390, height: 844}, mobile: true}]]) {
      const {c, p} = await newPage(Object.assign({server: true}, opt));
      await p.goto(PAGE); await p.waitForTimeout(1800);
      let a = await app(p);
      const watch = await p.evaluate(() => document.querySelector('[data-ref=watchNote]').textContent);
      rec(`server ${tag}: loads in server mode, locked, map shown`, a.mode === 'server' && a.view === 'mayor' && /Watching Clinkerwick/.test(watch), `mode ${a.mode}, note "${watch}"`);
      if (tag === '1440') await shot(p, 'server-1440-locked');
      // unlock
      await p.click('[data-ref=unlockBtn]'); await p.fill('#desk-pw', PASSWORD); await p.click('[data-ref=pwGo]'); await p.waitForTimeout(1000);
      const acc = await p.evaluate(() => Study.api.access);
      rec(`server ${tag}: unlock`, acc === 'unlocked', `access ${acc}`);
      if (tag === '1440') { await p.fill('#task-new', 'Read chapter 4'); await p.press('#task-new', 'Enter'); await p.waitForTimeout(600); }
      await p.click('[data-ref=startBtn]'); await p.waitForTimeout(1500);
      a = await app(p);
      const top = await p.evaluate(() => Study.isoatlas.top('tw_tesla_l3_idle'));
      rec(`server ${tag}: focus -> defence view`, a.phase === 'focus' && a.view === 'siege' && a.zoom === 1, `scale ${a.scale}, stop ${a.cam.stop}, bars ${a.bars}, tesla L3 top ${top} px (measured, same origin)`);
      await shot(p, `server-${tag}-focus`);
      await p.click('.view-toggle'); await p.waitForTimeout(500); a = await app(p);
      rec(`server ${tag}: peek map during focus`, a.view === 'mayor' && a.peek, a.toggle);
      await p.click('.view-toggle'); await p.waitForTimeout(300);
      const brk = await toPhase(p, 'break', 20000); await p.waitForTimeout(500); a = await app(p);
      rec(`server ${tag}: focus ends -> break -> map`, brk && a.view === 'mayor', `phase ${a.phase}, view ${a.view}`);
      const idle = await toPhase(p, 'idle', 15000); a = await app(p);
      rec(`server ${tag}: break -> idle`, idle && a.view === 'mayor', `phase ${a.phase}`);
      await p.click('[data-ref=lockBtn]'); await p.waitForTimeout(400);
      const lk = await p.evaluate(() => ({access: Study.api.access, note: document.querySelector('[data-ref=watchNote]').textContent, start: document.querySelector('[data-ref=startBtn]').disabled}));
      rec(`server ${tag}: lock`, lk.access === 'watching' && lk.start && /Clinkerwick/.test(lk.note), `access ${lk.access}, start disabled ${lk.start}, note "${lk.note}"`);
      rec(`server ${tag}: console clean`, p.logs.length === 0, p.logs.join(' | ') || '0 errors, 0 warnings');
      const ext = expectedReqs(p, true);
      const apiN = p.reqs.filter(u => u.startsWith(API)).length, kit = p.reqs.filter(u => u.includes('/portfolio/')).length;
      rec(`server ${tag}: only expected requests`, ext.length === 0 && p.bad.length === 0, ext.concat(p.bad).join(' ') || `${p.reqs.length} requests: page files, ${kit} ../portfolio atlas, ${apiN} API`);
      await c.close();
    }
  }

  try {
    if (which === 'local' || which === 'all') await local();
    if (which === 'server' || which === 'all') await server();
  } finally {
    procs.forEach(pr => { try { process.kill(-pr.pid, 'SIGTERM'); } catch {} });
    await b.close();
    fs.writeFileSync('/tmp/s2-I-results.json', JSON.stringify(results, null, 1));
    const f = results.filter(r => !r.ok).length;
    console.log(`\n${results.length - f}/${results.length} passed`);
    if (f) process.exitCode = 1;
  }
})().catch(e => { console.error(e); process.exit(1); });
