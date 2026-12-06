// Playwright QA for the city block, the close camera and the password lock (server mode, spare ports).
// Run: node tests/qa-city.cjs      Screenshots: /tmp/st-CITY-*.png   Results: /tmp/st-CITY-results.json
// Starts `wrangler dev` itself on :8797 (a minute lasts a second, OUTPOST_PASSWORD set, state in /tmp/st-city-qa) and
// a static server for the page on :8098 if nothing answers there. Never touches :8787 / :8090.
const {createRequire} = require('module');
const pw = createRequire('/Users/victorchua/.npm/_npx/e41f203b7505f1fb/node_modules/x.js')('playwright');
const {spawn} = require('child_process'), fs = require('fs'), path = require('path');
const API = 'http://127.0.0.1:8797', PAGE = 'http://127.0.0.1:8098/index.html', PASSWORD = 'qa city password';
const ROOT = path.join(__dirname, '..');
const results = [];
const rec = (name, ok, detail) => { results.push({name, ok, detail}); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' — ' + detail); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const up = async url => { try { await fetch(url); return true; } catch { return false; } };
const procs = [];
async function start() {
  fs.rmSync('/tmp/st-city-qa', {recursive: true, force: true});
  procs.push(spawn('npx', ['wrangler', 'dev', '--port', '8797', '--persist-to', '/tmp/st-city-qa', '--var', 'DEV_TIME_SCALE:0.016666666666666666',
    '--var', 'OUTPOST_PASSWORD:' + PASSWORD], {cwd: path.join(ROOT, 'worker'), stdio: 'ignore', detached: true}));
  if (!await up(PAGE)) procs.push(spawn('python3', ['-m', 'http.server', '8098', '--bind', '127.0.0.1'], {cwd: ROOT, stdio: 'ignore', detached: true}));
  for (let i = 0; i < 120 && !(await up(API + '/api/state') && await up(PAGE)); i++) await wait(500);
}
function stop() { procs.forEach(p => { try { process.kill(-p.pid, 'SIGTERM'); } catch {} }); }

(async () => {
  await start();
  const b = await pw.chromium.launch();
  async function newPage(opts = {}) {
    const c = await b.newContext({viewport: opts.viewport || {width: 1440, height: 900}, deviceScaleFactor: opts.dpr || 1, isMobile: !!opts.mobile, hasTouch: !!opts.mobile});
    await c.addInitScript(api => { if (!localStorage.getItem('study.api')) localStorage.setItem('study.api', api); }, API);
    const p = await c.newPage(); p.logs = []; p.ext = [];
    p.on('console', m => { if (['error', 'warning'].includes(m.type())) p.logs.push(m.type() + ': ' + m.text()); });
    p.on('pageerror', e => p.logs.push('pageerror: ' + e.message));
    p.on('request', r => { const u = r.url(); if (!u.startsWith('http://127.0.0.1:8098/') && !u.startsWith(API + '/')) p.ext.push(u); });
    return {c, p};
  }
  const st = p => p.evaluate(() => { const s = Study.app.state; return {mode: Study.api.mode, access: Study.api.access, phase: s.session.phase, tasks: s.tasks.length, today: s.today,
    startDisabled: document.querySelector('[data-ref=startBtn]').disabled, addDisabled: document.querySelector('#task-new').disabled,
    tickDisabled: [...document.querySelectorAll('.task .tick')].map(x => x.disabled), note: document.querySelector('[data-ref=watchNote]').hidden ? '' : document.querySelector('[data-ref=watchNote]').textContent,
    unlockShown: !document.querySelector('[data-ref=unlockBtn]').hidden, lockShown: !document.querySelector('[data-ref=lockBtn]').hidden}; });
  const outpost = p => p.evaluate(() => ({stats: Study.outpost.stats, ring: STUDY_OUTPOST.ring, fire: STUDY_OUTPOST.fire, canvas: [document.getElementById('outpost').width, document.getElementById('outpost').height], dpr: devicePixelRatio}));
  const inView = (o, r) => r.x >= o.stats.view.x - 0.01 && r.y >= o.stats.view.y - 0.01 && r.x + (r.w || 0) <= o.stats.view.x + o.stats.view.w + 0.01 && r.y + (r.h || 0) <= o.stats.view.y + o.stats.view.h + 0.01;
  const untilPhase = async (p, ph, max = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < max) { if ((await st(p)).phase === ph) return Date.now() - t0; await p.waitForTimeout(250); } return -1; };
  const shot = (p, n) => p.screenshot({path: `/tmp/st-CITY-${n}.png`});
  const canvasShot = (p, n) => p.locator('#outpost').screenshot({path: `/tmp/st-CITY-${n}.png`});
  // Wait (up to max ms) until an enemy is drawn inside the visible part of the window, i.e. on the city streets.
  async function enemyInView(p, max) {
    const t0 = Date.now();
    while (Date.now() - t0 < max) {
      const e = await p.evaluate(() => Study.outpost.stats);
      if (e.visible > 0) return e;
      await p.waitForTimeout(200);
    }
    return null;
  }

  /* ---------- desktop 1440 x 900 ---------- */
  let {c, p} = await newPage();
  await p.goto(PAGE); await p.waitForTimeout(1500);
  let s = await st(p), o = await outpost(p);
  rec('1440: server mode, watching (locked) on first visit', s.mode === 'server' && s.access === 'watching' && s.unlockShown && !s.lockShown, `mode ${s.mode}, access ${s.access}`);
  rec('1440: watching = read-only controls + gentle note', s.startDisabled && s.addDisabled && /Watching the outpost/.test(s.note), `start disabled ${s.startDisabled}, add disabled ${s.addDisabled}, note "${s.note}"`);
  rec('1440: close camera, whole-number zoom 3x', o.stats.scale === 3 && Number.isInteger(o.stats.scale), `canvas ${o.canvas.join('x')}, scale ${o.stats.scale}, view ${Math.round(o.stats.view.w)}x${Math.round(o.stats.view.h)} world px`);
  rec('1440: palisade + campfire in view', inView(o, o.ring) && inView(o, {x: o.fire.x, y: o.fire.y}), JSON.stringify({ring: o.ring, view: o.stats.view}));
  await shot(p, 'watching-1440');

  await p.click('[data-ref=unlockBtn]'); await p.fill('#desk-pw', 'not it'); await p.press('#desk-pw', 'Enter'); await p.waitForTimeout(700);
  s = await st(p);
  rec('1440: wrong password keeps the desk read-only', s.access === 'watching' && /didn’t work/.test(s.note), `access ${s.access}, note "${s.note}"`);
  await shot(p, 'unlock-wrong-1440');
  await p.fill('#desk-pw', PASSWORD); await p.press('#desk-pw', 'Enter'); await p.waitForTimeout(900);
  s = await st(p);
  rec('1440: right password unlocks (stored once)', s.access === 'unlocked' && !s.startDisabled && !s.addDisabled && s.lockShown && !s.note,
    `access ${s.access}, key stored ${await p.evaluate(() => localStorage.getItem('study.key') !== null)}`);

  for (const t of ['Read chapter 4: thermodynamics', 'Flashcards: 40 Spanish verbs']) { await p.fill('#task-new', t); await p.press('#task-new', 'Enter'); await p.waitForTimeout(400); }
  s = await st(p); rec('1440: add tasks while unlocked', s.tasks === 2, `tasks ${s.tasks}`);

  // A 60-minute focus = 60 s here: long enough to see enemies walk the streets and cross.
  await p.click('.preset:has(input[value="60"])'); await p.click('[data-ref=startBtn]'); await p.waitForTimeout(600);
  s = await st(p); rec('1440: start a focus', s.phase === 'focus', `phase ${s.phase}`);
  let e = await enemyInView(p, 25000);
  rec('1440: an enemy walks into view on the streets', !!e, e ? JSON.stringify(e) : 'none in 25 s');
  await canvasShot(p, 'focus-street-1440'); await shot(p, 'focus-1440');
  await p.waitForTimeout(3500); await canvasShot(p, 'focus-street2-1440');
  const tid = await p.locator('[data-ref=openList] li.task').first().getAttribute('data-id');
  await p.locator(`li.task[data-id="${tid}"] .tick`).click(); await p.waitForTimeout(1300);
  await canvasShot(p, 'crate-1440');
  s = await st(p); rec('1440: tick a task -> crate, +5 scrap', s.today.scrap >= 5 && s.today.tasksDone === 1, `scrap ${s.today.scrap}, tasksDone ${s.today.tasksDone}`);
  e = await enemyInView(p, 22000); await canvasShot(p, 'focus-street3-1440');
  rec('1440: enemies keep coming during focus', !!e, e ? JSON.stringify(e) : 'none');
  await p.click('[data-ref=abandonBtn]'); await p.waitForTimeout(300); await p.click('[data-ref=stopBtn]'); await p.waitForTimeout(800);
  await p.click('.preset:has(input[value="15"])'); await p.click('[data-ref=startBtn]'); await p.waitForTimeout(500);
  const t = await untilPhase(p, 'break', 30000); await p.waitForTimeout(3500);
  e = await p.evaluate(() => Study.outpost.stats);
  rec('1440: break -> no enemies, crew at the fire', t >= 0 && e.enemies === 0 && e.phase === 'break', JSON.stringify(e));
  await canvasShot(p, 'break-1440'); await shot(p, 'break-full-1440');

  await p.click('[data-ref=lockBtn]'); await p.waitForTimeout(600);
  s = await st(p);
  rec('1440: Lock -> watching again, password forgotten', s.access === 'watching' && s.startDisabled !== undefined && s.tickDisabled.every(Boolean) && await p.evaluate(() => localStorage.getItem('study.key') === null),
    `access ${s.access}, ticks disabled ${s.tickDisabled.join(',')}, skip disabled ${await p.evaluate(() => document.querySelector('[data-ref=skipBtn]').disabled)}`);
  await shot(p, 'locked-break-1440');
  rec('1440: console clean', p.logs.length === 0, p.logs.join(' | ') || '0 errors, 0 warnings');
  rec('1440: no external requests (page + API only)', p.ext.length === 0, p.ext.join(' ') || 'all requests to :8098 (page) and :8797 (API)');
  await c.close();

  /* ---------- phone 390 x 844 (dpr 3) ---------- */
  ({c, p} = await newPage({viewport: {width: 390, height: 844}, dpr: 3, mobile: true}));
  await p.goto(PAGE); await p.waitForTimeout(1500);
  await untilPhase(p, 'idle', 30000); await p.waitForTimeout(500);
  s = await st(p); o = await outpost(p);
  rec('390: watching on a new device', s.access === 'watching' && s.startDisabled, `access ${s.access}`);
  rec('390: palisade fully visible, whole-number zoom', inView(o, o.ring) && Number.isInteger(o.stats.scale),
    `canvas ${o.canvas.join('x')} (dpr ${o.dpr}), scale ${o.stats.scale} (= ${(o.stats.scale / o.dpr).toFixed(2)} CSS px per pixel), view ${Math.round(o.stats.view.w)}x${Math.round(o.stats.view.h)}`);
  await shot(p, 'watching-390');
  await p.click('[data-ref=unlockBtn]'); await p.fill('#desk-pw', PASSWORD); await p.press('#desk-pw', 'Enter'); await p.waitForTimeout(900);
  s = await st(p); rec('390: unlock', s.access === 'unlocked', `access ${s.access}`);
  await p.click('.preset:has(input[value="60"])'); await p.click('[data-ref=startBtn]');
  e = await enemyInView(p, 25000); await p.waitForTimeout(1500);
  rec('390: enemy in view on a phone', !!e, e ? JSON.stringify(e) : 'none');
  await shot(p, 'focus-390'); await canvasShot(p, 'focus-canvas-390');
  await p.screenshot({path: '/tmp/st-CITY-focus-390-full.png', fullPage: true});
  await p.click('[data-ref=abandonBtn]'); await p.waitForTimeout(300); await p.click('[data-ref=stopBtn]'); await p.waitForTimeout(600);
  rec('390: console clean, page + API requests only', p.logs.length === 0 && p.ext.length === 0, p.logs.concat(p.ext).join(' | ') || 'clean');
  await c.close();

  /* ---------- 1440 x 900 at dpr 2 (crisp, 6 device px per pixel) and a mid-size window ---------- */
  for (const [w, h, dpr] of [[1440, 900, 2], [1180, 760, 1]]) {
    ({c, p} = await newPage({viewport: {width: w, height: h}, dpr}));
    await p.goto(PAGE); await p.waitForTimeout(1500); o = await outpost(p);
    rec(`${w}x${h}@${dpr}: zoom + palisade in view`, inView(o, o.ring) && Number.isInteger(o.stats.scale) && o.stats.scale / dpr >= 2,
      `canvas ${o.canvas.join('x')}, scale ${o.stats.scale} (${o.stats.scale / dpr} CSS px), view ${Math.round(o.stats.view.w)}x${Math.round(o.stats.view.h)}`);
    await canvasShot(p, `idle-${w}-${dpr}`);
    rec(`${w}x${h}@${dpr}: console clean`, p.logs.length === 0 && p.ext.length === 0, p.logs.concat(p.ext).join(' | ') || 'clean');
    await c.close();
  }

  fs.writeFileSync('/tmp/st-CITY-results.json', JSON.stringify(results, null, 1));
  await b.close(); stop();
  const failed = results.filter(r => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); stop(); process.exit(1); });
