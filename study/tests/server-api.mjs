// Worker API tests against `wrangler dev` on port 8797 (a minute is a second). Run: node tests/server-api.mjs
// (Port 8797 and /tmp/st-kv so it never touches a dev server on :8787.)
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {rm} from 'node:fs/promises';
const PORT = 8797, dir = '/tmp/st-kv', BASE = 'http://127.0.0.1:' + PORT, PW = 'correct horse battery';
await rm(dir, {recursive: true, force: true});
let proc;
async function boot(scaled = true, {password, production} = {}) {
  const args = ['wrangler', 'dev', '--port', String(PORT), '--persist-to', dir];
  if (scaled) args.push('--var', 'DEV_TIME_SCALE:0.016666666666666666');
  if (password) args.push('--var', 'OUTPOST_PASSWORD:' + password);
  if (production) args.push('--local-upstream', 'outpost-study.zeppyclown.workers.dev');   // request.url = the real host
  proc = spawn('npx', args, {cwd: new URL('../worker/', import.meta.url), stdio: 'ignore', detached: true});
  for (let i = 0; i < 90; i++) { try { await fetch(BASE + '/api/state'); return; } catch { await wait(500); } }
  throw Error('Wrangler failed to start');
}
async function stop() { if (proc) { try { process.kill(-proc.pid, 'SIGTERM'); } catch {} proc = null; await wait(1500); } }
async function req(path, method = 'GET', body = {}, headers = {}) {
  const r = await fetch(BASE + '/api/' + path, {method, headers: {'Content-Type': 'application/json', ...headers}, ...(method === 'GET' ? {} : {body: JSON.stringify(body)})});
  return [r.status, await r.json().catch(() => null), r.headers];
}
const bearer = pw => ({Authorization: 'Bearer ' + pw});
const raw = async () => (await req('debug/raw'))[1];   // stored world, no reconcile (dev only)

try {
  await boot();
  let [status, s] = await req('state'); assert.equal(status, 200);

  // 1. A DO alarm alone advances focus -> break -> idle. Between start and the checks the only requests are
  //    GET /api/debug/raw, which reads storage without reconciling or writing, so any phase change seen there was
  //    written by alarm(). (What this proves: alarm() runs on schedule under wrangler dev/miniflare and persists the
  //    transition. It doesn't prove production alarm latency.)
  [, s] = await req('session/start', 'POST', {focusMin: 1, breakMin: 2});        // focus 1 s, break 2 s
  const started = s.session.phaseStartedAt, focusEnd = s.session.phaseEndsAt;
  let r = await raw();
  assert.equal(r.world.session.phase, 'focus'); assert.equal(r.alarm, focusEnd);
  await wait(focusEnd - r.now + 700);
  r = await raw();
  assert.equal(r.world.session.phase, 'break', 'alarm moved focus -> break');
  assert.equal(r.world.session.phaseStartedAt, focusEnd);
  assert.ok(r.world.events.some(e => e.type === 'focus_end' && e.t === focusEnd));
  assert.equal(r.world.totals.sessions, 1); assert.equal(r.world.totals.cleared, 3);
  const breakEnd = r.world.session.phaseEndsAt; assert.equal(r.alarm, breakEnd);
  await wait(breakEnd - r.now + 700);
  r = await raw();
  assert.equal(r.world.session.phase, 'idle', 'alarm moved break -> idle');
  assert.ok(r.world.events.some(e => e.type === 'break_end' && e.t === breakEnd));
  assert.equal(r.alarm, null);
  console.log(`  alarm: focus ${focusEnd - started} ms -> break -> idle with no reconciling request: PASS`);

  // 2. Validation, tasks (award once), conflicts, abandon.
  [status] = await req('session/start', 'POST', {focusMin: 0, breakMin: 1}); assert.equal(status, 400);
  [, s] = await req('tasks', 'POST', {title: 'Study'}); const id = s.tasks[0].id;
  [, s] = await req('tasks/' + id, 'PATCH', {done: true}); assert.equal(s.totals.scrap, 6);   // 1 focus minute + 5
  [, s] = await req('tasks/' + id, 'PATCH', {done: false}); assert.equal(s.totals.scrap, 6);
  [, s] = await req('tasks/' + id, 'PATCH', {done: true}); assert.equal(s.totals.scrap, 6, 're-tick pays nothing');
  assert.equal(s.totals.tasksDone, 1); assert.equal(s.events.filter(e => e.type === 'crate').length, 1);
  await req('tasks/' + id, 'DELETE');
  await req('session/start', 'POST', {focusMin: 2, breakMin: 1});
  [status] = await req('session/start', 'POST', {focusMin: 1, breakMin: 1}); assert.equal(status, 409);
  await wait(1100);
  [, s] = await req('session/abandon', 'POST'); assert.equal(s.totals.abandoned, 1); assert.equal(s.totals.focusMin, 2);

  // 3. Sessions 2..4: the 4th completed focus gets the 15-minute long break.
  for (let i = 2; i <= 4; i++) {
    await req('session/start', 'POST', {focusMin: 1, breakMin: 1}); await wait(1200);
    [, s] = await req('state'); assert.equal(s.session.phase, 'break');
    assert.equal(s.session.longBreak, i === 4); if (i === 4) assert.equal(s.session.breakMin, 15);
    await req('session/skip-break', 'POST');
  }
  assert.equal(s.totals.sessions, 4);

  // 4. Restart persistence.
  await stop(); await boot();
  [, s] = await req('state'); assert.equal(s.totals.sessions, 4); assert.equal(s.totals.scrap, 5 + 1 + 1 + 3);

  // 5. The debug route does not exist without DEV_TIME_SCALE.
  await stop(); await boot(false);
  [status] = await req('debug/raw'); assert.equal(status, 404);
  [status, s] = await req('state'); assert.equal(s.auth, 'open', 'localhost dev without a password is open');
  [status] = await req('tasks', 'POST', {title: 'dev'}); assert.equal(status, 200);
  console.log('worker API, alarms, award-once, timing and restart persistence: PASS');

  // 6. Password set: reads stay public, every change needs `Authorization: Bearer <password>`.
  await stop(); await boot(true, {password: PW});
  let h;
  [status, s] = await req('state'); assert.equal(status, 200); assert.equal(s.auth, 'required');
  const tasksBefore = s.tasks.length;
  [status, s, h] = await req('tasks', 'POST', {title: 'no auth'}); assert.equal(status, 401); assert.equal(h.get('www-authenticate'), 'Bearer');
  [status] = await req('tasks', 'POST', {title: 'wrong'}, bearer('nope')); assert.equal(status, 401);
  [status] = await req('tasks', 'POST', {title: 'wrong'}, {Authorization: PW}); assert.equal(status, 401, 'needs the Bearer scheme');
  [status] = await req('session/start', 'POST', {focusMin: 1, breakMin: 1}, bearer(PW + '!')); assert.equal(status, 401);
  [status, s] = await req('state'); assert.equal(s.tasks.length, tasksBefore, 'nothing changed'); assert.equal(s.session.phase, 'idle');
  [status, s] = await req('unlock', 'POST', {}, bearer(PW)); assert.equal(status, 200); assert.deepEqual(s, {ok: true});
  [status, s] = await req('unlock', 'POST', {}, bearer('nope')); assert.equal(status, 200); assert.equal(s.ok, false, 'unlock answers ok:false');
  [status, s] = await req('unlock', 'POST', {}, bearer(PW)); assert.deepEqual(s, {ok: true});      // (and resets the count)
  [status, s] = await req('tasks', 'POST', {title: 'with auth'}, bearer(PW)); assert.equal(status, 200); assert.equal(s.tasks.length, tasksBefore + 1);
  const tid = s.tasks.at(-1).id;
  for (const [path, method, body] of [['tasks/' + tid, 'PATCH', {done: true}], ['session/start', 'POST', {focusMin: 1, breakMin: 1}],
    ['session/abandon', 'POST', {}], ['session/skip-break', 'POST', {}], ['tasks/' + tid, 'DELETE', {}]]) {
    [status] = await req(path, method, body); assert.equal(status, 401, method + ' ' + path + ' without auth');
    [status] = await req(path, method, body, bearer(PW)); assert.equal(status, 200, method + ' ' + path + ' with auth');
  }
  console.log('auth: reads public, every mutating route needs the Bearer password (401 without / wrong): PASS');

  // 7. CORS: only GitHub Pages and local origins are allowed (and may send Authorization).
  const pre = async origin => { const r = await fetch(BASE + '/api/tasks', {method: 'OPTIONS', headers: {Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type'}}); return r; };
  r = await pre('https://zeppyclown.github.io'); assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://zeppyclown.github.io');
  assert.match(r.headers.get('access-control-allow-headers'), /Authorization/i); assert.match(r.headers.get('access-control-allow-methods'), /PATCH/);
  r = await pre('http://localhost:5173'); assert.equal(r.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  r = await pre('https://evil.example'); assert.equal(r.headers.get('access-control-allow-origin'), null);
  r = await fetch(BASE + '/api/state', {headers: {Origin: 'http://127.0.0.1:8098'}}); assert.equal(r.headers.get('access-control-allow-origin'), 'http://127.0.0.1:8098');
  r = await fetch(BASE + '/api/state', {headers: {Origin: 'https://zeppyclown.github.io.evil.example'}}); assert.equal(r.headers.get('access-control-allow-origin'), null);
  console.log('CORS: allow-list (zeppyclown.github.io, 127.0.0.1:*, localhost:*), others get no ACAO: PASS');

  // 8. Failed auth is rate-limited: 10 a minute per client, then 429 (even for the right password) until the window ends.
  for (let i = 0; i < 10; i++) {
    [status, s] = i % 2 ? await req('tasks', 'POST', {title: 'x'}, bearer('guess ' + i)) : await req('unlock', 'POST', {}, bearer('guess ' + i));
    assert.ok(i % 2 ? status === 401 : s.ok === false, 'attempt ' + (i + 1));
  }
  [status, s, h] = await req('tasks', 'POST', {title: 'x'}, bearer('guess 11')); assert.equal(status, 429); assert.ok(Number(h.get('retry-after')) > 0);
  [status] = await req('unlock', 'POST', {}, bearer(PW)); assert.equal(status, 429, 'locked out for the rest of the minute');
  [status] = await req('tasks', 'POST', {title: 'x'}, bearer(PW)); assert.equal(status, 429);
  [status] = await req('state'); assert.equal(status, 200, 'reads still work');
  console.log('rate limit: 10 failed attempts a minute, then 429 with Retry-After: PASS');

  // 9. Production host with no password: changes are refused with 503; the debug route is gone.
  await stop(); await boot(false, {production: true});
  [status, s] = await req('state'); assert.equal(status, 200); assert.equal(s.auth, 'off');
  [status] = await req('tasks', 'POST', {title: 'x'}); assert.equal(status, 503);
  [status] = await req('tasks', 'POST', {title: 'x'}, bearer(PW)); assert.equal(status, 503);
  [status] = await req('debug/raw'); assert.equal(status, 404);
  console.log('production without OUTPOST_PASSWORD: read-only (503), no debug route: PASS');
} finally { await stop(); }
