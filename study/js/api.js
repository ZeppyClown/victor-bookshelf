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
  const SPEEDS = [1, 2, 5, 10];
  const sessionScale = (session, base) => base / (SPEEDS.includes(session.speed) ? session.speed : 1);
  const POWERS = [
    {id: 'rapid', name: 'Rapid fire', description: 'Towers fire more often.'},
    {id: 'reach', name: 'Long reach', description: 'Towers engage enemies farther out.'},
    {id: 'reinforce', name: 'Reinforce', description: 'Restore the town walls.'}
  ];
  const growth = s => Math.floor(((s?.totals?.focusMin || 0) + (s?.session?.phase === 'focus' ?
    Math.floor(elapsed(s.session, s.now || s.session.phaseStartedAt, s.timeScale || 1) / 60000) : 0)) / 60);
  const towns = new Map();
  function townFor(s) {
    const base = g.STUDY_TOWN;
    if (!base) return null;
    const tier = Math.min(10, growth(s));
    if (towns.has(tier)) return towns.get(tier);
    const lo = 14 - tier, hi = 21 + tier;
    const walls = [
      {id: 'inner-n', axis: 'x', gridX: lo, gridY: lo, length: hi-lo+1},
      {id: 'inner-s', axis: 'x', gridX: lo, gridY: hi, length: hi-lo+1},
      {id: 'inner-w', axis: 'y', gridX: lo, gridY: lo+1, length: hi-lo-1},
      {id: 'inner-e', axis: 'y', gridX: hi, gridY: lo+1, length: hi-lo-1}
    ].map(w => ({...w, district: 'centre', maxHp: w.length * 50}));
    const slots = [[16,16],[19,16],[16,19],[19,19],[17,20]].map(([gridX,gridY],i) => ({id:'starter-'+i, gridX, gridY, district:'centre'}));
    const reserved = new Set(slots.map(p => p.gridX+','+p.gridY));
    const inside = (item, size) => item.gridX>lo && item.gridY>lo && item.gridX+size-1<hi && item.gridY+size-1<hi;
    const home = {id:'starter-home',pieceId:'bld_bakery',gridX:17,gridY:15,district:'centre'};
    const reservedForBuilding = [...slots, ...[0,1].flatMap(x=>[0,1].map(y=>({gridX:home.gridX+x,gridY:home.gridY+y})))];
    const buildings = [home, ...base.buildings.filter(b => inside(b,2) && !reservedForBuilding.some(p=>p.gridX>=b.gridX && p.gridX<b.gridX+2 && p.gridY>=b.gridY && p.gridY<b.gridY+2))];
    const extras = base.slots.filter(p => inside(p,1) && !reserved.has(p.gridX+','+p.gridY) &&
      !buildings.some(b=>p.gridX>=b.gridX && p.gridX<b.gridX+2 && p.gridY>=b.gridY && p.gridY<b.gridY+2)).slice(0,tier);
    const extraIds = new Set(extras.map(p=>p.id));
    for (const p of extras) reserved.add(p.gridX+','+p.gridY);
    const props = base.props.filter(p => inside(p,1) && !reserved.has(p.gridX+','+p.gridY));
    const road = p => ({type:'pavement', path:p});
    const streets = [
      road([[lo+1,lo+1],[hi-1,lo+1]]), road([[lo+1,hi-1],[hi-1,hi-1]]),
      road([[lo+1,lo+1],[lo+1,hi-1]]), road([[hi-1,lo+1],[hi-1,hi-1]])
    ];
    const demo = {hp:{}, defences:slots.map((p,i)=>({slot:p.id,type:['gunner','gatling','cannon','tesla','searchlight'][i],level:1,hp:100,maxHp:100})).concat(base.demo.defences.filter(d=>extraIds.has(d.slot)))};
    const town = {...base, bounds:[lo,hi], walls, slots:slots.concat(extras), buildings, props, streets, demo, gates:[], lanes:[],
      districts:[{id:'centre',name:'Clocktower Square',color:'#b08d57',rects:[[lo+1,lo+1,hi-lo-1,hi-lo-1]]}]};
    towns.set(tier,town);
    return town;
  }
  function elapsed(session, now, scale) {
    return Math.max(0, Math.min(session.phaseEndsAt, now) - session.phaseStartedAt) / scale;
  }
  function defence(s) {
    if (!g.STUDY_TOWN) return;
    s.siege ||= {hp:{}};
    s.siege.powers ||= {};
    return townFor(s);
  }
  function chosenWall(town, seed, wave, offset) {
    const n = town.walls.length;
    return town.walls[(seed + wave * 11 + offset * Math.max(1, Math.floor(n / 4))) % n];
  }
  function battle(s, now, scale) {
    const session = s.session;
    defence(s);
    const town = townFor({...s, now, timeScale:scale});
    if (!town || session.phase !== 'focus') return;
    const waves = Math.floor((elapsed(session, now, scale) + WAVE_MS - 14000) / WAVE_MS);
    if (session.wavesResolved == null) session.wavesResolved = waves;
    while (session.wavesResolved < waves) {
      const wall = chosenWall(town, session.seed, session.wavesResolved++, 0);
      const powers = s.siege.powers;
      const damage = 0.017 / (1 + ((powers.rapid || 0) + (powers.reach || 0)) * .18);
      s.siege.hp[wall.id] = Math.max(0, (s.siege.hp[wall.id] ?? 1) - damage);
    }
  }
  function waveUnits(s, now) {
    const session = s?.session;
    if (session?.phase !== 'focus') return [];
    const town = townFor({...s, now});
    if (!town?.walls.length) return [];
    const time = elapsed(session, now, s.timeScale || 1);
    const wave = Math.floor(time / WAVE_MS), age = time % WAVE_MS;
    const types = ['hz_small', 'hz_big', 'hz_axe', 'hr_scuttler', 'hr_walker', 'hr_brute'];
    const units = [];
    for (let i = 0; i < 4; i++) {
      const t = age - i * 700;
      if (t < 0 || t >= 17200) continue;
      const wall = chosenWall(town, session.seed, wave, i);
      const horizontal = wall.axis === 'x';
      const nx = horizontal ? 0 : Math.sign(wall.gridX - 17.5);
      const ny = horizontal ? Math.sign(wall.gridY - 17.5) : 0;
      const along = .5 + ((session.seed + wave * 17 + i * 7) % wall.length);
      const x = wall.gridX + (horizontal ? along : .5), y = wall.gridY + (horizontal ? .5 : along);
      const distance = 1 + Math.max(0, 1 - t / 10500) * (5 + i * .6);
      const heading = nx ? nx > 0 ? 'nw' : 'se' : ny > 0 ? 'ne' : 'sw';
      const action = t < 10500 ? 'walk' : t < 14100 ? 'attack' : 'death';
      units.push({id:wave+'-'+i, target:wall.id, gx:x+nx*distance, gy:y+ny*distance,
        pieceId:types[(wave+i)%types.length]+'_'+action+'_'+heading,
        frame:Math.floor((action==='death'?t-14100:t)/120), death:action==='death'});
    }
    return units;
  }
  function roundPlan(total, focus, rest) {
    if (![total, focus, rest].every(Number.isInteger) || total < 1 || total > 1440 ||
      focus < 1 || focus > 180 || rest < 1 || rest > 60) return [];
    const rounds = [];
    while (total > 0) {
      const focusMin = Math.min(focus, total);
      const breakMin = Math.min(rest, total - focusMin);
      rounds.push({focusMin, breakMin});
      total -= focusMin + breakMin;
    }
    return rounds;
  }
  function beginRound(s, t, scale) {
    const p = s.session;
    Object.assign(p, p.rounds[p.round], {
      phase:'focus', phaseStartedAt:t, wavesResolved:0, power:null
    });
    p.phaseEndsAt = t + p.focusMin * 60000 * scale;
    event(s, t, 'focus_start', {id:p.id, round:p.round + 1});
  }
  function nextRound(s, t, scale) {
    const p = s.session;
    if (p.rounds && p.round + 1 < p.rounds.length) { p.round++; beginRound(s,t,scale); }
    else s.session = idle();
  }
  function finishBreak(s,t,scale) {
    event(s,t,'break_end',{id:s.session.id});
    nextRound(s,t,scale);
  }
  function finish(s, t, complete, scale) {
    const p = s.session, ms = Math.max(0, t - p.phaseStartedAt), minutes = Math.floor(ms / (60000 * scale));
    battle(s, t, scale);
    add(s, t, 'focusMin', minutes); add(s, t, 'cleared', Math.floor(ms / (20000 * scale))); add(s, t, 'scrap', minutes);
    s.crew.forEach(c => { c.minutes += minutes; c.level = Math.floor(Math.sqrt(c.minutes / 30)); });
    add(s, t, complete ? 'sessions' : 'abandoned', 1);
    event(s, t, complete ? 'focus_end' : 'abandon', {id: p.id, minutes});
    if (complete && p.rounds && !p.breakMin) nextRound(s,t,scale);
    else if (complete) {
      p.longBreak = !p.exact && s.totals.sessions % 4 === 0;
      if (p.longBreak) p.breakMin = 15;
      p.power = null;
      p.phase = 'break'; p.phaseStartedAt = t; p.phaseEndsAt = t + p.breakMin * 60000 * scale;
    } else s.session = idle();
  }
  function reconcile(s, now, scale = 1) {
    while (s.session.phase !== 'idle' && s.session.phaseEndsAt <= now) {
      const t = s.session.phaseEndsAt;
      const pace = sessionScale(s.session, scale);
      if (s.session.phase === 'focus') finish(s, t, true, pace);
      else finishBreak(s,t,pace);
    }
    battle(s, now, sessionScale(s.session, scale));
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
      const speed = body.speed ?? 1;
      if (!SPEEDS.includes(speed)) fail(400, 'Invalid timer speed');
      const pace = sessionScale({speed}, scale);
      const rounds = body.totalMin == null ? null : roundPlan(body.totalMin, body.focusMin, body.breakMin);
      if (rounds && !rounds.length) fail(400, 'Invalid total duration');
      s.session = {id: id(), phase: 'focus', speed, focusMin: body.focusMin, breakMin: body.breakMin, startedAt: now, phaseStartedAt: now, phaseEndsAt: now + body.focusMin * 60000 * pace, seed: Math.floor(Math.random() * 2147483647), wavesResolved: 0, exact: body.exact === true, longBreak: false};
      if (rounds) {
        Object.assign(s.session,{rounds,round:0,exact:true});
        beginRound(s,now,pace);
      } else event(s, now, 'focus_start', {id: s.session.id});
    } else if (method === 'POST' && path === '/api/session/power') {
      if (s.session.phase !== 'break' || s.session.power) fail(409, 'A power-up can be chosen once per break.');
      if (!POWERS.some(p => p.id === body.id)) fail(400, 'Unknown power-up.');
      if (!defence(s)) fail(503, 'Town data is unavailable.');
      s.session.power = body.id;
      if (body.id === 'reinforce') {
        s.siege.hp = {};
      } else s.siege.powers[body.id] = (s.siege.powers[body.id] || 0) + 1;
    } else if (method === 'POST' && path === '/api/session/abandon') { if (s.session.phase === 'focus') finish(s, now, false, sessionScale(s.session,scale)); }
    else if (method === 'POST' && path === '/api/session/skip-break') { if (s.session.phase === 'break') finishBreak(s,now,sessionScale(s.session,scale)); }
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
            task.awarded = true; add(s, now, 'tasksDone', 1); add(s, now, 'scrap', 5);
            event(s, now, 'task_done', {id: task.id}); event(s, now, 'crate', {id: task.id});
          }
          task.done = body.done; task.doneAt = body.done ? task.doneAt || now : null;
        }
      }
    } else fail(404, 'Not found');
    return {...s, now, timeScale: sessionScale(s.session, scale)};
  }
  g.StudyRules = {initial, reconcile, run, date, waveUnits, townFor, growth, POWERS, roundPlan};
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
    startSession: (focusMin, breakMin, totalMin, speed) => request('POST', '/api/session/start', {focusMin, breakMin, totalMin, speed, exact:true}),
    choosePower: id => request('POST', '/api/session/power', {id}),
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
