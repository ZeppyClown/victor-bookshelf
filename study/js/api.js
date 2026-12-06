/* Study.api + StudyRules (agent SB; award-once and reconnect by SG).
   StudyRules is the one state machine: the Worker's Durable Object imports this file, and the browser runs the same
   rules against localStorage in local mode. */
(function (g) {
  const date = t => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Singapore', year: 'numeric', month: '2-digit', day: '2-digit'}).format(t);
  const counters = () => ({focusMin: 0, sessions: 0, abandoned: 0, tasksDone: 0, cleared: 0, scrap: 0});
  const id = () => (g.crypto && g.crypto.randomUUID ? g.crypto.randomUUID() : Math.random().toString(36).slice(2));
  const idle = () => ({id: null, phase: 'idle', focusMin: 0, breakMin: 0, startedAt: null, phaseStartedAt: null, phaseEndsAt: null, seed: 0, longBreak: false});
  function initial(now) {
    return {session: idle(), tasks: [], totals: counters(), today: {date: date(now), ...counters()},
      crew: ['gunner', 'mechanic', 'scout'].map((cls, i) => ({id: cls, name: ['Pip', 'Milo', 'Scout'][i], cls, portrait: `assets/portraits/${cls}.png`, minutes: 0, level: 0})), events: []};
  }
  function roll(s, t) { if (s.today.date !== date(t)) s.today = {date: date(t), ...counters()}; }
  function event(s, t, type, data = {}) { s.events.push({t, type, data}); s.events = s.events.slice(-50); }
  function add(s, t, key, n) { roll(s, t); s.totals[key] += n; s.today[key] += n; }
  const WAVE_MS = 20000;
  const MAX_RANK = 5;
  const upgradeCost = c => 10 * ((c.rank || 0) + 1);
  function laneFor(town, session, wave) {
    const first = Math.max(0, town.lanes.findIndex(l => l.target === 'gate-w'));
    return town.lanes[wave === 0 ? first : (first + wave + session.seed % town.lanes.length) % town.lanes.length];
  }
  function elapsed(session, now, scale) {
    return Math.max(0, Math.min(session.phaseEndsAt, now) - session.phaseStartedAt) / scale;
  }
  function defence(s) {
    const town = g.STUDY_TOWN;
    if (!town) return;
    s.siege ||= {hp: {...town.demo.hp}};
    s.siege.scrap ??= s.totals.scrap;
    return town;
  }
  function battle(s, now, scale) {
    const town = defence(s), session = s.session;
    if (!town || session.phase !== 'focus' || !town.lanes.length) return;
    const waves = Math.floor((elapsed(session, now, scale) + WAVE_MS - 14000) / WAVE_MS);
    if (session.wavesResolved == null) session.wavesResolved = waves;
    const strength = s.crew.reduce((n, c) => n + (c.rank || 0), 0);
    while ((session.wavesResolved || 0) < waves) {
      const lane = laneFor(town, session, session.wavesResolved || 0);
      const wall = town.walls.find(w => w.district === lane.district && (s.siege.hp[w.id] ?? 1) > 0);
      const damage = 0.085 / (1 + strength * 0.13);
      for (const target of [lane.target, wall?.id]) if (target) {
        s.siege.hp[target] = Math.max(0, (s.siege.hp[target] ?? 1) - damage);
      }
      session.wavesResolved = (session.wavesResolved || 0) + 1;
    }
  }
  function waveUnits(s, now) {
    const town = g.STUDY_TOWN, session = s?.session;
    if (!town?.lanes.length || session?.phase !== 'focus') return [];
    const time = elapsed(session, now, s.timeScale || 1);
    const wave = Math.floor(time / WAVE_MS);
    const lane = laneFor(town, session, wave);
    const age = time % WAVE_MS;
    const tiles = [lane.path[0]];
    for (const [tx, ty] of lane.path.slice(1)) {
      let [x, y] = tiles[tiles.length - 1];
      while (x !== tx || y !== ty) {
        x += Math.sign(tx - x); y += Math.sign(ty - y);
        tiles.push([x, y]);
      }
    }
    const types = ['hz_small', 'hz_big', 'hz_axe', 'hr_scuttler', 'hr_walker', 'hr_brute'];
    const units = [];
    for (let i = 0; i < 3; i++) {
      const t = age - i * 1300;
      if (t < 0 || t >= 17000) continue;
      const progress = Math.min(1, .35 + .65 * t / 10500) * (tiles.length - 1);
      const segment = Math.min(tiles.length - 2, Math.floor(progress));
      const [x, y] = tiles[segment], [ex, ey] = tiles[segment + 1];
      const dx = ex - x, dy = ey - y, k = progress - segment;
      const heading = dx ? dx > 0 ? 'se' : 'nw' : dy > 0 ? 'sw' : 'ne';
      const action = t < 10500 ? 'walk' : t < 14100 ? 'attack' : 'death';
      const unit = types[(wave + i + (wave ? 2 : 0)) % types.length];
      const frame = Math.floor((action === 'death' ? t - 14100 : t) / 120);
      units.push({ id: wave + '-' + i, target: lane.target, gx: x + dx * k + 0.5 + dy * (i - 1) * 0.29,
        gy: y + dy * k + 0.5 - dx * (i - 1) * 0.29, pieceId: unit + '_' + action + '_' + heading, frame, death: action === 'death' });
    }
    return units;
  }
  function finish(s, t, complete, scale) {
    const p = s.session, ms = Math.max(0, t - p.phaseStartedAt), minutes = Math.floor(ms / (60000 * scale));
    battle(s, t, scale);
    if (s.siege) s.siege.scrap += minutes;
    add(s, t, 'focusMin', minutes); add(s, t, 'cleared', Math.floor(ms / (20000 * scale))); add(s, t, 'scrap', minutes);
    s.crew.forEach(c => { c.minutes += minutes; c.level = Math.floor(Math.sqrt(c.minutes / 30)) + (c.rank || 0); });
    add(s, t, complete ? 'sessions' : 'abandoned', 1);
    event(s, t, complete ? 'focus_end' : 'abandon', {id: p.id, minutes});
    if (complete) {
      p.longBreak = s.totals.sessions % 4 === 0; if (p.longBreak) p.breakMin = 15;
      p.phase = 'break'; p.phaseStartedAt = t; p.phaseEndsAt = t + p.breakMin * 60000 * scale;
    } else s.session = idle();
  }
  function reconcile(s, now, scale = 1) {
    while (s.session.phase !== 'idle' && s.session.phaseEndsAt <= now) {
      const t = s.session.phaseEndsAt;
      if (s.session.phase === 'focus') finish(s, t, true, scale);
      else { event(s, t, 'break_end', {id: s.session.id}); s.session = idle(); }
    }
    battle(s, now, scale);
    roll(s, now); return s;
  }
  function run(s, method, path, body, now, scale = 1) {
    reconcile(s, now, scale);
    const fail = (status, message) => { const e = new Error(message); e.status = status; throw e; };
    const title = x => { if (typeof x !== 'string' || !x.trim() || x.trim().length > 140) fail(400, 'Invalid title'); return x.trim(); };
    if (method === 'GET' && path === '/api/state') { /* read only */ }
    else if (method === 'POST' && path === '/api/session/start') {
      if (s.session.phase !== 'idle') fail(409, 'Session active');
      if (!Number.isInteger(body.focusMin) || body.focusMin < 1 || body.focusMin > 180 || !Number.isInteger(body.breakMin) || body.breakMin < 1 || body.breakMin > 60) fail(400, 'Invalid duration');
      s.session = {id: id(), phase: 'focus', focusMin: body.focusMin, breakMin: body.breakMin, startedAt: now, phaseStartedAt: now, phaseEndsAt: now + body.focusMin * 60000 * scale, seed: Math.floor(Math.random() * 2147483647), wavesResolved: 0, longBreak: false};
      event(s, now, 'focus_start', {id: s.session.id});
    } else if (method === 'POST' && path === '/api/defence/repair') {
      const town = defence(s);
      const target = [...(town?.walls || []), ...(town?.gates || [])].find(w => w.id === body.id);
      if (!target) fail(404, 'Wall or gate not found.');
      const hp = s.siege.hp[target.id] ?? 1;
      if (hp >= 1) fail(400, 'Already at full health.');
      if (s.siege.scrap < 5) fail(400, 'Repair costs 5 scrap.');
      s.siege.scrap -= 5;
      s.siege.hp[target.id] = 1;
    } else if (method === 'POST' && path === '/api/crew/upgrade') {
      if (!defence(s)) fail(503, 'Crew upgrades are unavailable.');
      const crew = s.crew.find(c => c.id === body.id);
      if (!crew) fail(404, 'Crew member not found.');
      if ((crew.rank || 0) >= MAX_RANK) fail(400, 'Maximum crew upgrade reached.');
      const cost = upgradeCost(crew);
      if (s.siege.scrap < cost) fail(400, 'Not enough scrap for this upgrade.');
      s.siege.scrap -= cost;
      crew.rank = (crew.rank || 0) + 1;
      crew.level = (crew.level || 0) + 1;
    } else if (method === 'POST' && path === '/api/session/abandon') { if (s.session.phase === 'focus') finish(s, now, false, scale); }
    else if (method === 'POST' && path === '/api/session/skip-break') { if (s.session.phase === 'break') { event(s, now, 'break_end', {id: s.session.id}); s.session = idle(); } }
    else if (method === 'POST' && path === '/api/tasks') { s.tasks.push({id: id(), title: title(body.title), done: false, createdAt: now, doneAt: null, awarded: false}); }
    else if (/^\/api\/tasks\/[^/]+$/.test(path) && (method === 'PATCH' || method === 'DELETE')) {
      const task = s.tasks.find(x => x.id === decodeURIComponent(path.slice(11)));
      if (!task) fail(404, 'Task not found');
      if (method === 'DELETE') s.tasks = s.tasks.filter(x => x !== task);
      else {
        if ('title' in body) task.title = title(body.title);
        if ('done' in body) {
          if (typeof body.done !== 'boolean') fail(400, 'Invalid done');
          if (task.done) task.awarded = true;   // tasks stored before the flag existed
          // The +5 scrap, the tasksDone count and the crate are awarded once per task: un-tick/re-tick gives nothing.
          if (body.done && !task.done && !task.awarded) {
            task.awarded = true; if (s.siege) s.siege.scrap += 5; add(s, now, 'tasksDone', 1); add(s, now, 'scrap', 5);
            event(s, now, 'task_done', {id: task.id}); event(s, now, 'crate', {id: task.id});
          }
          task.done = body.done; task.doneAt = body.done ? task.doneAt || now : null;
        }
      }
    } else fail(404, 'Not found');
    return {...s, now, timeScale: scale};
  }
  g.StudyRules = {initial, reconcile, run, date, waveUnits, upgradeCost, MAX_RANK};
  if (!g.window || !g.localStorage) return;

  /* ---------- browser client ----------
     Modes: 'server' (Worker at api.base) or 'local' (StudyRules + localStorage, key 'study.world').
     Server base: https://outpost-study.zeppyclown.workers.dev when the page is served from https://zeppyclown.github.io;
     otherwise localStorage['study.api'] or http://127.0.0.1:8787.
     Access (api.access): 'local' (everything in this browser), 'open' (server with no password: dev only),
     'unlocked' (password stored in localStorage['study.key'], sent as `Authorization: Bearer` on every change),
     'watching' (server needs a password we don't have, or has none configured: read-only; reads stay public).
     - file:// pages are always local and never touch the network.
     - Over http(s) the first request is the probe. If it fails we go local; while local we retry the server quietly
       (one GET /api/state) at most every 60 s. The browser itself logs one ERR_CONNECTION_REFUSED per failed try.
     - Switching back to the server happens only while the local world is idle (no running focus/break), so a session
       is never cut off. If the server world is fresh (no tasks, no sessions) the local open tasks are copied over;
       otherwise the server wins. Local data stays in localStorage either way and is used again if the server goes. */
  const key = 'study.world', KEY = 'study.key', RETRY_MS = 60000, isFile = g.location.protocol === 'file:';
  const PAGES = 'https://zeppyclown.github.io', PUBLIC_API = 'https://outpost-study.zeppyclown.workers.dev';
  let timer, listeners = new Set(), lastTry = -Infinity, retrying = false, auth = null;   // auth: last server answer
  const api = {base: g.location.origin === PAGES ? PUBLIC_API : g.localStorage.getItem('study.api') || 'http://127.0.0.1:8787', mode: isFile ? 'local' : 'server'};
  const password = () => g.localStorage.getItem(KEY);
  const fail = (status, message) => Object.assign(new Error(message), {status});
  function readLocal() { try { return JSON.parse(g.localStorage.getItem(key)) || initial(Date.now()); } catch { return initial(Date.now()); } }
  function local(method, path, body) {
    const s = readLocal(), result = run(s, method, path, body, Date.now());
    g.localStorage.setItem(key, JSON.stringify(s));
    clearTimeout(timer);
    if (s.session.phaseEndsAt && api.mode === 'local') timer = setTimeout(() => { local('GET', '/api/state', {}); notify(); }, Math.max(0, s.session.phaseEndsAt - Date.now()));
    return result;
  }
  async function fetchJson(method, path, body = {}, pw = password()) {
    const headers = {'Content-Type': 'application/json'};
    if (method !== 'GET' && pw) headers.Authorization = 'Bearer ' + pw;
    const response = await fetch(api.base + path, {method, headers, ...(method === 'GET' ? {} : {body: JSON.stringify(body)})});
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw fail(response.status, data.error || response.statusText);
    if (data && data.session) auth = data.auth || 'open';   // (a Worker without auth answers no `auth`: open)
    return data;
  }
  function access() {
    if (api.mode === 'local') return 'local';
    if (auth === 'open') return 'open';
    if (auth === 'off') return 'watching';
    return password() ? 'unlocked' : 'watching';
  }
  async function retryServer() {
    if (isFile || retrying || Date.now() - lastTry < RETRY_MS) return;
    retrying = true; lastTry = Date.now();
    try {
      const remote = await fetchJson('GET', '/api/state'), mine = readLocal();
      if (mine.session.phase !== 'idle') return;                         // never cut a running local session
      const fresh = !remote.tasks.length && !remote.totals.sessions && !remote.totals.abandoned && remote.session.phase === 'idle';
      const canWrite = remote.auth !== 'off' && (remote.auth !== 'required' || password());
      if (fresh && canWrite) for (const t of mine.tasks.filter(t => !t.done)) await fetchJson('POST', '/api/tasks', {title: t.title});
      api.mode = 'server'; clearTimeout(timer); notify();
    } catch { /* still down (or answered oddly): stay local, try again in a minute */ }
    finally { retrying = false; }
  }
  async function request(method, path, body = {}) {
    if (api.mode === 'server') {
      if (method !== 'GET' && access() === 'watching') throw fail(auth === 'off' ? 503 : 401, 'The desk is locked.');
      try { return await fetchJson(method, path, body); }
      catch (e) {
        if (e.status === 401 && password()) { g.localStorage.removeItem(KEY); notify(); }   // the password changed: lock
        if (e.status) throw e;
        api.mode = 'local'; lastTry = Date.now();                                            // network failure: go local
      }
    } else retryServer();
    return local(method, path, body);
  }
  async function notify() { try { const s = await api.getState(); listeners.forEach(fn => fn(s)); } catch (e) { console.error(e); } }
  Object.defineProperty(api, 'access', {get: access, enumerable: true});
  Object.assign(api, {
    // Check a password with the server (POST /api/unlock) and keep it in this browser. Throws {status} on 401/429/503.
    async unlock(pw) {
      if (api.mode !== 'server') return true;
      pw = String(pw || '');
      if (!pw) throw fail(401, 'Empty password');
      const r = await fetchJson('POST', '/api/unlock', {}, pw);
      if (!r || r.ok !== true) throw fail(401, (r && r.error) || 'Wrong password.');
      g.localStorage.setItem(KEY, pw); notify(); return true;
    },
    lock() { g.localStorage.removeItem(KEY); notify(); },
    getState: () => request('GET', '/api/state'),
    startSession: (focusMin, breakMin) => request('POST', '/api/session/start', {focusMin, breakMin}),
    repair: id => request('POST', '/api/defence/repair', {id}),
    upgradeCrew: id => request('POST', '/api/crew/upgrade', {id}),
    abandon: () => request('POST', '/api/session/abandon'),
    skipBreak: () => request('POST', '/api/session/skip-break'),
    addTask: title => request('POST', '/api/tasks', {title}),
    updateTask: (id, patch) => request('PATCH', '/api/tasks/' + encodeURIComponent(id), patch),
    deleteTask: id => request('DELETE', '/api/tasks/' + encodeURIComponent(id)),
    subscribe(fn) {
      listeners.add(fn);
      if (listeners.size === 1) { api._poll = setInterval(notify, 5000); g.addEventListener('focus', notify); g.document.addEventListener('visibilitychange', notify); }
      notify();
      return () => { listeners.delete(fn); if (!listeners.size) { clearInterval(api._poll); g.removeEventListener('focus', notify); g.document.removeEventListener('visibilitychange', notify); } };
    }
  });
  g.Study = g.Study || {}; g.Study.api = api;
})(globalThis);
