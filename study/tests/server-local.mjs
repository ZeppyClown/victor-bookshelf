// Local-mode tests for js/api.js (StudyRules + browser client), with a fake clock. Run: node tests/server-local.mjs
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source = await readFile(new URL('../js/api.js', import.meta.url), 'utf8');

// A fresh page: fake clock, localStorage, timers, and (optionally) http:// with a fake fetch.
function page({start = Date.UTC(2026, 0, 1), protocol = 'file:', origin, fetch, storage} = {}) {
  const env = {now: start, storage: storage || new Map(), timers: [], errors: []};
  const ctx = {console: {...console, error: e => env.errors.push(e)}, Intl, Math, JSON, Promise, Error, Number, Object, Array, Set, Map, URL,
    Date: class extends Date { static now() { return env.now; } },
    localStorage: {getItem: k => env.storage.get(k) ?? null, setItem: (k, v) => env.storage.set(k, v), removeItem: k => env.storage.delete(k)},
    location: {protocol, origin: origin || (protocol === 'file:' ? 'null' : 'http://127.0.0.1:8090')}, fetch, TextEncoder,
    setTimeout: (fn, ms) => { env.timers.push({fn, at: env.now + ms}); return env.timers.length; }, clearTimeout: () => {},
    setInterval: () => 1, clearInterval: () => {}, addEventListener() {}, removeEventListener() {},
    document: {addEventListener() {}, removeEventListener() {}}};
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.runInNewContext(source, ctx);
  return {env, api: ctx.Study.api, rules: ctx.StudyRules};
}
const pass = name => console.log('local mode: ' + name + ': PASS');

{ // Focus -> break, scrap, cleared, abandon (SB's original checks).
  const {env, api: a} = page();
  await a.startSession(1, 1); env.now += 60000;
  let s = await a.getState();
  assert.equal(s.session.phase, 'break'); assert.equal(s.totals.cleared, 3); assert.equal(s.totals.scrap, 1); assert.equal(s.crew[0].minutes, 1);
  await a.skipBreak(); s = await a.addTask('Read'); s = await a.updateTask(s.tasks[0].id, {done: true}); assert.equal(s.totals.scrap, 6);
  await a.startSession(2, 1); env.now += 65000; s = await a.abandon();
  assert.equal(s.totals.abandoned, 1); assert.equal(s.totals.focusMin, 2);
  pass('timer, scrap, abandon');
}

{ // Task scrap is awarded once per task: un-tick and re-tick gives nothing more (no second crate either).
  const {api: a} = page();
  let s = await a.addTask('Flashcards'); const id = s.tasks[0].id;
  s = await a.updateTask(id, {done: true}); assert.equal(s.totals.scrap, 5); assert.equal(s.totals.tasksDone, 1);
  for (let i = 0; i < 3; i++) { s = await a.updateTask(id, {done: false}); s = await a.updateTask(id, {done: true}); }
  assert.equal(s.totals.scrap, 5); assert.equal(s.totals.tasksDone, 1); assert.equal(s.today.scrap, 5);
  assert.equal(s.events.filter(e => e.type === 'crate').length, 1);
  assert.equal(s.tasks[0].done, true); assert.equal(s.tasks[0].awarded, true);
  s = await a.addTask('Second'); s = await a.updateTask(s.tasks[1].id, {done: true}); assert.equal(s.totals.scrap, 10);
  // A task stored done before the flag existed is not paid again after un-tick/re-tick.
  const {rules} = page(), w = rules.initial(0);
  w.tasks.push({id: 'old', title: 'Old', done: true, createdAt: 0, doneAt: 0});
  rules.run(w, 'PATCH', '/api/tasks/old', {done: false}, 1); rules.run(w, 'PATCH', '/api/tasks/old', {done: true}, 2);
  assert.equal(w.totals.scrap, 0);
  pass('task scrap awarded once');
}

{ // `today` rolls over at midnight Asia/Singapore (16:00 UTC), totals carry on.
  const {env, api: a} = page({start: Date.UTC(2026, 0, 1, 15, 58)});   // 23:58 in Singapore
  let s = await a.getState(); assert.equal(s.today.date, '2026-01-01');
  s = await a.addTask('Late'); s = await a.updateTask(s.tasks[0].id, {done: true});
  assert.equal(s.today.scrap, 5);
  await a.startSession(5, 1);                                          // focus 23:58 -> 00:03 SGT
  env.now += 5 * 60000; s = await a.getState();
  assert.equal(s.today.date, '2026-01-02');                            // the minutes land on the day the focus ended
  assert.equal(s.today.focusMin, 5); assert.equal(s.today.scrap, 5); assert.equal(s.today.tasksDone, 0); assert.equal(s.today.sessions, 1);
  assert.equal(s.totals.scrap, 10); assert.equal(s.totals.tasksDone, 1);
  env.now = Date.UTC(2026, 0, 2, 15, 59, 59); s = await a.getState(); assert.equal(s.today.date, '2026-01-02');
  env.now = Date.UTC(2026, 0, 2, 16, 0, 0); s = await a.getState(); assert.equal(s.today.date, '2026-01-03'); assert.equal(s.today.focusMin, 0);
  assert.equal(s.totals.focusMin, 5);
  pass('Asia/Singapore midnight rollover');
}

{ // file:// never touches the network.
  let calls = 0; const {api: a} = page({fetch: () => { calls++; throw new Error('no'); }});
  await a.getState(); await a.addTask('x'); assert.equal(calls, 0); assert.equal(a.mode, 'local');
  pass('file:// stays local, no requests');
}

{ // http:// with the server down: one probe, then local; quiet retry at most every 60 s; back to server when it's up.
  let up = false, calls = 0; const server = page().rules; let world = server.initial(Date.UTC(2026, 0, 1));
  const fakeFetch = async (url, init) => {
    calls++;
    if (!up) throw new TypeError('Failed to fetch');
    const path = new URL(url).pathname, body = init.body ? JSON.parse(init.body) : {};
    const data = server.run(world, init.method, path, body, Date.UTC(2026, 0, 1));
    return {ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(data))};
  };
  const {env, api: a} = page({protocol: 'http:', fetch: fakeFetch});
  assert.equal(a.mode, 'server');
  let s = await a.getState(); assert.equal(a.mode, 'local'); assert.equal(calls, 1);
  s = await a.addTask('Local task'); await a.addTask('Done locally').then(x => a.updateTask(x.tasks[1].id, {done: true}));
  for (let i = 0; i < 11; i++) { env.now += 5000; await a.getState(); }               // 55 s of 5 s polls: no retries
  assert.equal(calls, 1);
  env.now += 5000; await a.getState(); await new Promise(r => setTimeout(r, 0));     // 60 s: one quiet retry (still down)
  assert.equal(calls, 2); assert.equal(a.mode, 'local');
  await a.startSession(25, 5);                                                         // a local focus is running
  up = true; env.now += 60000; await a.getState(); await new Promise(r => setTimeout(r, 0));
  assert.equal(a.mode, 'local');                                                       // server up, but we never cut a session
  s = await a.abandon(); assert.equal(s.session.phase, 'idle');
  env.now += 60000; await a.getState(); for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0));
  assert.equal(a.mode, 'server');
  s = await a.getState();
  assert.deepEqual(s.tasks.map(t => t.title), ['Local task']);                         // fresh server: open local tasks copied
  pass('one probe, quiet 60 s retry, safe switch back to server');
}

{ // Server base URL: GitHub Pages -> the public Worker; anywhere else -> the override or the local default.
  assert.equal(page({protocol: 'https:', origin: 'https://zeppyclown.github.io'}).api.base, 'https://outpost-study.zeppyclown.workers.dev');
  assert.equal(page({protocol: 'http:'}).api.base, 'http://127.0.0.1:8787');
  assert.equal(page({protocol: 'http:', storage: new Map([['study.api', 'http://127.0.0.1:8797']])}).api.base, 'http://127.0.0.1:8797');
  pass('server base URL (GitHub Pages / local default / override)');
}

{ // Password-protected server: watching until unlocked; the password is sent as a Bearer header on changes only;
  // a wrong password stores nothing; a 401 later (password changed) locks the desk again; Lock forgets it.
  const server = page().rules, world = server.initial(Date.UTC(2026, 0, 1)); let secret = 'open sesame';
  const seen = [];
  const fakeFetch = async (url, init) => {
    const path = new URL(url).pathname, auth = init.headers.Authorization || null; seen.push({method: init.method, path, auth});
    const reply = (status, data) => ({ok: status < 300, status, statusText: '', json: async () => JSON.parse(JSON.stringify(data))});
    if (path === '/api/unlock') return reply(200, auth === 'Bearer ' + secret ? {ok: true} : {ok: false, error: 'Wrong password.'});
    if (init.method !== 'GET' && auth !== 'Bearer ' + secret) return reply(401, {error: 'Wrong password.'});
    const data = server.run(world, init.method, path, init.body ? JSON.parse(init.body) : {}, Date.UTC(2026, 0, 1));
    return reply(200, {...data, auth: 'required'});
  };
  const {env, api: a} = page({protocol: 'http:', fetch: fakeFetch});
  let s = await a.getState(); assert.equal(a.mode, 'server'); assert.equal(a.access, 'watching');
  assert.equal(seen[0].auth, null, 'reads carry no password');
  await assert.rejects(a.addTask('nope'), e => e.status === 401); assert.equal(seen.length, 1, 'locked: no request is sent');
  await assert.rejects(a.unlock('guess'), e => e.status === 401); assert.equal(env.storage.get('study.key'), undefined);
  assert.equal(a.access, 'watching');
  await a.unlock('open sesame'); assert.equal(env.storage.get('study.key'), 'open sesame'); assert.equal(a.access, 'unlocked');
  s = await a.addTask('Read'); assert.equal(s.tasks.length, 1);
  assert.equal(seen.at(-1).auth, 'Bearer open sesame'); assert.equal(seen.at(-1).method, 'POST');
  secret = 'changed';
  await assert.rejects(a.addTask('again'), e => e.status === 401);
  assert.equal(env.storage.get('study.key'), undefined); assert.equal(a.access, 'watching');
  await a.unlock('changed'); assert.equal(a.access, 'unlocked'); a.lock(); assert.equal(a.access, 'watching');
  assert.equal(a.mode, 'server', 'auth errors never switch to local mode');
  pass('password: watching, unlock, wrong password, Bearer on changes only, re-lock on 401, Lock');
}

{ // Dev server without a password ('open') and production without one ('off').
  const server = page().rules, world = server.initial(Date.UTC(2026, 0, 1));
  const make = mode => async (url, init) => {
    if (init.method !== 'GET' && mode === 'off') return {ok: false, status: 503, json: async () => ({error: 'read-only'})};
    const data = server.run(world, init.method, new URL(url).pathname, init.body ? JSON.parse(init.body) : {}, Date.UTC(2026, 0, 1));
    return {ok: true, status: 200, json: async () => JSON.parse(JSON.stringify({...data, auth: mode}))};
  };
  const open = page({protocol: 'http:', fetch: make('open')}).api;
  await open.getState(); assert.equal(open.access, 'open'); assert.equal((await open.addTask('dev')).tasks.length, 1);
  const off = page({protocol: 'http:', fetch: make('off')}).api;
  await off.getState(); assert.equal(off.access, 'watching');
  await assert.rejects(off.addTask('x'), e => e.status === 503);
  pass('dev server without password is open; production without one is read-only');
}

{ // Worker helpers (worker/src/index.js): constant-time password check, CORS allow-list, dev detection.
  const w = await import('../worker/src/index.js');
  assert.equal(await w.samePassword('pw', 'pw'), true);
  assert.equal(await w.samePassword('pw ', 'pw'), false); assert.equal(await w.samePassword('', 'pw'), false);
  const cors = origin => w.corsHeaders(new Request('https://x/api/state', {headers: origin ? {Origin: origin} : {}}))['Access-Control-Allow-Origin'];
  assert.equal(cors('https://zeppyclown.github.io'), 'https://zeppyclown.github.io');
  assert.equal(cors('http://127.0.0.1:8090'), 'http://127.0.0.1:8090'); assert.equal(cors('http://localhost:5173'), 'http://localhost:5173');
  for (const bad of ['https://evil.example', 'https://zeppyclown.github.io.evil.example', 'http://localhost.evil.example', 'https://127.0.0.1', 'null', null])
    assert.equal(cors(bad), undefined, String(bad));
  assert.match(w.corsHeaders(new Request('https://x/')) ['Access-Control-Allow-Headers'], /Authorization/);
  assert.equal(w.isDev({}, 'https://outpost-study.zeppyclown.workers.dev/api/tasks'), false);
  assert.equal(w.isDev({}, 'http://127.0.0.1:8787/api/tasks'), true); assert.equal(w.isDev({DEV_TIME_SCALE: '0.1'}, 'https://a.b/'), true);
  assert.deepEqual(['GET', 'HEAD', 'OPTIONS', 'POST', 'PATCH', 'DELETE'].map(w.isMutation), [false, false, false, true, true, true]);
  pass('worker helpers: timing-safe compare, CORS allow-list, dev detection');
}
