/* The mayor's desk (v0.1 agent SC; v0.2 copy by agent I): timer card, planner corkboard, shift report, crew strip,
   status chip, and the window (js/main.js fills it with the mayor's map or the defence view).
   Classic script, attaches Study.desk. Uses Study.api (CONTRACTS §3); never talks to the network itself. */
(function () {
  'use strict';
  const Study = window.Study = window.Study || {};
  const ROOT = (document.currentScript && document.currentScript.src) ? new URL('..', document.currentScript.src).href : './';
  const reduced = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const PRESETS = [15, 30, 45, 60];
  const breakFor = m => (m >= 45 ? 10 : 5);
  const PREFS = 'study.desk.timer';
  const sgDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore', year: 'numeric', month: '2-digit', day: '2-digit' });
  const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const n = v => (Number(v) || 0).toLocaleString();
  const plural = (v, one, many) => `${n(v)} ${Number(v) === 1 ? one : (many || one + 's')}`;
  const clampInt = (v, lo, hi) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : null; };
  const motionOK = () => !reduced.matches && typeof Element.prototype.animate === 'function';
  const anim = (el, frames, opts) => (motionOK() && el ? el.animate(frames, opts) : null);
  const done = a => (a ? a.finished.catch(() => {}) : Promise.resolve());
  // the town's name (data/names.js, else data/town.js); read when the script runs, after the data scripts
  const TOWN = String((window.STUDY_NAMES && window.STUDY_NAMES.town) || (window.STUDY_TOWN && window.STUDY_TOWN.meta && window.STUDY_TOWN.meta.name) || 'Clinkerwick');
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const TITLE_IDLE = `${TOWN} — Mayor’s desk`;

  function fmt(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    const mm = String(m).padStart(2, '0'), ss = String(r).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  /* ------------------------------------------------------------------ markup */
  const TEMPLATE = `
  <header class="desk-head">
    <h1 class="brand"><span class="brand-ribbon">${esc(TOWN)}</span><span class="brand-sub">Mayor’s desk</span></h1>
    <div class="head-right">
      <p class="chip" data-ref="chip" data-mode="pending"><span class="chip-dot" aria-hidden="true"></span><span data-ref="chipText">Connecting…</span></p>
      <div class="access" data-ref="access" hidden>
        <button type="button" class="btn btn-small" data-ref="unlockBtn" aria-expanded="false" aria-controls="unlock-form">Unlock desk</button>
        <button type="button" class="btn btn-small btn-quiet" data-ref="lockBtn" hidden>Lock</button>
        <form class="unlock-form" id="unlock-form" data-ref="unlockForm" hidden novalidate>
          <label for="desk-pw" class="sr-only">Desk password</label>
          <input id="desk-pw" type="password" autocomplete="current-password" placeholder="Desk password" data-ref="pwInput" required>
          <button type="submit" class="btn btn-small btn-primary" data-ref="pwGo">Unlock</button>
          <button type="button" class="btn btn-small btn-quiet" data-ref="pwCancel">Cancel</button>
        </form>
      </div>
    </div>
    <p class="watch-note" data-ref="watchNote" role="status" hidden></p>
  </header>

  <section class="window" aria-labelledby="window-h">
    <h2 id="window-h" class="sr-only">${esc(TOWN)}</h2>
    <div class="window-frame" data-ref="frame">
      <canvas id="outpost" data-ref="canvas" role="img" aria-label="${esc(TOWN)}, seen through the window."></canvas>
      <p class="window-empty" data-ref="windowEmpty" hidden>${esc(TOWN)} is still being drawn.<br>Your timer and planner work without it.</p>
    </div>
    <span class="tape tape-tl" aria-hidden="true"></span><span class="tape tape-br" aria-hidden="true"></span>
  </section>

  <div class="side">
    <section class="card paper timer" data-ref="timerCard" aria-labelledby="timer-h">
      <h2 id="timer-h" class="card-title">Timer</h2>
      <div class="timer-face">
        <p class="phase-label" data-ref="phaseLabel"><span class="phase-name" data-ref="phaseName">Idle</span><span class="phase-sub" data-ref="phaseSub"></span></p>
        <p class="countdown" data-ref="countdown" role="timer">15:00</p>
        <div class="bar" aria-hidden="true"><span class="bar-inner"><span class="bar-fill" data-ref="barFill"></span></span></div>
      </div>
      <p class="sr-only" aria-live="polite" data-ref="announce"></p>

      <form class="timer-setup" data-ref="setup" novalidate>
        <fieldset class="presets">
          <legend class="sr-only">Focus length</legend>
          ${PRESETS.map(m => `<label class="preset"><input type="radio" name="preset" value="${m}"><span>${m}<small> min</small></span></label>`).join('')}
          <label class="preset preset-custom"><input type="radio" name="preset" value="custom"><span>Custom</span></label>
        </fieldset>
        <div class="custom" data-ref="custom" hidden>
          <label>Focus <input type="number" name="focus" min="1" max="180" step="1" inputmode="numeric" value="25" aria-describedby="custom-help"> min</label>
          <label>Break <input type="number" name="break" min="1" max="60" step="1" inputmode="numeric" value="5" aria-describedby="custom-help"> min</label>
          <p id="custom-help" class="small">Focus 1–180 min, break 1–60 min.</p>
        </div>
        <p class="hint" data-ref="hint"></p>
        <button type="submit" class="btn btn-primary btn-wide" data-ref="startBtn">Start focus</button>
      </form>

      <div class="timer-actions" data-ref="running" hidden>
        <button type="button" class="btn btn-quiet" data-ref="abandonBtn">Abandon</button>
        <div class="confirm" data-ref="confirm" role="group" aria-labelledby="confirm-text" hidden>
          <p id="confirm-text" data-ref="confirmText"></p>
          <div class="confirm-buttons">
            <button type="button" class="btn btn-primary" data-ref="keepBtn">Keep going</button>
            <button type="button" class="btn" data-ref="stopBtn">Stop here</button>
          </div>
        </div>
      </div>
      <div class="timer-actions" data-ref="breakBox" hidden>
        <button type="button" class="btn" data-ref="skipBtn">Skip break</button>
      </div>
      <p class="note" data-ref="timerNote"></p>
    </section>

    <section class="card cork planner" aria-labelledby="planner-h">
      <h2 id="planner-h" class="card-title">Planner</h2>
      <form class="task-add" data-ref="addForm">
        <label for="task-new" class="sr-only">New task</label>
        <input id="task-new" name="title" maxlength="140" autocomplete="off" placeholder="Add a task, press Enter" data-ref="addInput">
        <button type="submit" class="btn btn-small">Pin it</button>
      </form>
      <ul class="task-list" data-ref="openList" aria-label="To do"></ul>
      <p class="task-empty" data-ref="empty">The board is clear. Pin something you want to work on.</p>
      <section class="done-pile" aria-labelledby="done-h">
        <h3 id="done-h">Done today <span class="count" data-ref="doneCount"></span></h3>
        <ul class="task-list done-list" data-ref="doneList" aria-labelledby="done-h"></ul>
      </section>
      <p class="note" data-ref="taskNote"></p>
    </section>

    <section class="card paper report" aria-labelledby="report-h">
      <h2 id="report-h" class="card-title">Shift report</h2>
      <span class="sticker" data-ref="sticker" aria-hidden="true" hidden></span>
      <dl class="stats">
        <div class="stat"><dt><i class="ico ico-gem" aria-hidden="true"></i>Focused</dt><dd data-ref="rFocus">0 min</dd></div>
        <div class="stat"><dt><i class="ico ico-home" aria-hidden="true"></i>Sessions</dt><dd data-ref="rSessions">0</dd></div>
        <div class="stat"><dt><i class="ico ico-heart" aria-hidden="true"></i>Stopped early</dt><dd data-ref="rAbandoned">0</dd></div>
        <div class="stat"><dt><i class="ico ico-star" aria-hidden="true"></i>Tasks done</dt><dd data-ref="rTasks">0</dd></div>
        <div class="stat"><dt><i class="ico ico-gear" aria-hidden="true"></i><span class="sr-only">Enemies </span>Cleared</dt><dd data-ref="rCleared">0</dd></div>
        <div class="stat"><dt><i class="ico ico-coin" aria-hidden="true"></i>Scrap</dt><dd data-ref="rScrap">0</dd></div>
      </dl>
      <p class="alltime" data-ref="allTime"></p>
    </section>
  </div>

  <section class="card paper crew" aria-labelledby="crew-h">
    <h2 id="crew-h" class="card-title">Crew</h2>
    <ul class="crew-list" data-ref="crewList"></ul>
  </section>`;

  /* ------------------------------------------------------------------ desk */
  function mount(root, api, opts) {
    opts = opts || {};
    root.innerHTML = TEMPLATE;
    const $ = {};
    root.querySelectorAll('[data-ref]').forEach(el => { $[el.dataset.ref] = el; });

    let state = null, offset = 0, phaseKey = null, lastAccepted = -Infinity, busy = false, refreshAt = 0, lastShown = '';
    let lastNote = '', locked = false;
    const animating = new Set();      // task ids whose stamp is landing (keep them on the board meanwhile)
    const taskEls = new Map();
    let firstTasks = true;
    const justAdded = new Set();

    const serverNow = () => Date.now() + offset;

    /* ---------- prefs ---------- */
    let prefs = { preset: '15', focus: 25, brk: 5 };
    try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS)) || {}); } catch (e) { /* ignore */ }
    const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch (e) { /* ignore */ } };
    const setup = $.setup;
    const radio = setup.querySelector(`input[name=preset][value="${prefs.preset}"]`) || setup.querySelector('input[name=preset][value="15"]');
    radio.checked = true;
    setup.elements.focus.value = prefs.focus;
    setup.elements.break.value = prefs.brk;

    function chosen() {
      const p = setup.querySelector('input[name=preset]:checked').value;
      if (p !== 'custom') { const m = Number(p); return { focusMin: m, breakMin: breakFor(m), custom: false, ok: true }; }
      const f = clampInt(setup.elements.focus.value, 1, 180), b = clampInt(setup.elements.break.value, 1, 60);
      const fRaw = Number(setup.elements.focus.value), bRaw = Number(setup.elements.break.value);
      const okF = Number.isInteger(fRaw) && fRaw >= 1 && fRaw <= 180, okB = Number.isInteger(bRaw) && bRaw >= 1 && bRaw <= 60;
      return { focusMin: f || 25, breakMin: b || 5, custom: true, ok: okF && okB, okF, okB };
    }
    function longBreakNext() { return state && state.totals && (state.totals.sessions % 4) === 3; }
    function updateSetup(save) {
      const c = chosen();
      $.custom.hidden = !c.custom;
      setup.elements.focus.setAttribute('aria-invalid', c.custom && !c.okF ? 'true' : 'false');
      setup.elements.break.setAttribute('aria-invalid', c.custom && !c.okB ? 'true' : 'false');
      if (c.custom && !c.ok) $.hint.textContent = 'Pick whole minutes: focus 1–180, break 1–60.';
      else if (longBreakNext()) $.hint.textContent = `${c.focusMin} min of focus, then a long 15-minute break (every 4th session).`;
      else $.hint.textContent = `${c.focusMin} min of focus, then a ${c.breakMin}-minute break.`;
      $.startBtn.disabled = busy || locked || (c.custom && !c.ok);
      if (save === true) {
        prefs = { preset: setup.querySelector('input[name=preset]:checked').value, focus: setup.elements.focus.value, brk: setup.elements.break.value };
        savePrefs();
      }
      if (!state || state.session.phase === 'idle') tick(true);
    }
    setup.addEventListener('input', () => updateSetup(true));
    setup.addEventListener('change', () => updateSetup(true));

    /* ---------- accepting new state ---------- */
    function accept(s) {
      if (!s || !s.session) return;
      if (typeof s.now === 'number') {
        if (s.now < lastAccepted && lastAccepted - s.now < 60000) return;   // an older poll that arrived late
        lastAccepted = s.now;
        offset = s.now - Date.now();
      }
      const prevKey = phaseKey, prev = state;
      state = s;
      phaseKey = s.session.phase + ':' + (s.session.id || '-');
      render();
      if (prevKey !== null && prevKey !== phaseKey) phaseChanged(prev, s);
      if (opts.onState) opts.onState(s);
    }

    function call(promise, noteEl, fallback) {
      busy = true; syncButtons();
      return Promise.resolve(promise).then(s => { setNote(noteEl, ''); accept(s); return s; }, err => {
        const st = err && err.status;
        const msg = st === 409 ? 'A session is already running, so the desk has been refreshed.'
          : st === 401 ? 'The desk is locked. Unlock it to make changes.'
            : st === 429 ? 'Too many wrong passwords. Try again in a minute.'
              : st === 503 ? 'This desk is read-only right now.'
                : (fallback || 'That didn’t go through. Please try again.');
        if (st === 401 || st === 503) applyAccess();
        setNote(noteEl, msg);
        if (api && api.getState) api.getState().then(accept, () => {});
        return null;
      }).finally(() => { busy = false; syncButtons(); });
    }
    function setNote(el, text) { if (el) el.textContent = text; }
    function syncButtons() {
      [$.abandonBtn, $.stopBtn, $.keepBtn, $.skipBtn].forEach(b => { b.disabled = busy || locked; });
      updateStartBtn();
    }
    function updateStartBtn() { const c = chosen(); $.startBtn.disabled = busy || locked || (c.custom && !c.ok); }

    /* ---------- access: unlocked / watching (read-only) ----------
       Server mode with a password on the server: the desk is read-only ("watching") until it is unlocked once; the
       password then stays in this browser (Study.api keeps it) until "Lock". Local mode and a dev server without a
       password are always editable. */
    function applyAccess() {
      const a = api && api.access ? api.access : 'local';
      locked = a === 'watching';
      root.dataset.access = a;
      $.access.hidden = !(a === 'watching' || a === 'unlocked');
      $.lockBtn.hidden = a !== 'unlocked';
      const formOpen = !$.unlockForm.hidden;
      $.unlockBtn.hidden = a !== 'watching' || formOpen;
      if (a !== 'watching' && formOpen) closeUnlock(false);
      const off = state && state.auth === 'off';
      $.watchNote.hidden = !locked;
      $.watchNote.textContent = off ? `Watching ${TOWN}. This desk is read-only for now.`
        : `Watching ${TOWN}. Unlock the desk to start a focus or change tasks.`;
      $.unlockBtn.disabled = off;
      setup.querySelectorAll('input').forEach(el => { el.disabled = locked; });
      $.addInput.disabled = locked; $.addForm.querySelector('button').disabled = locked;
      $.addInput.placeholder = locked ? 'Unlock the desk to add tasks' : 'Add a task, press Enter';
      taskEls.forEach(li => li.querySelectorAll('button').forEach(b => { b.disabled = locked; }));
      syncButtons();
    }
    function openUnlock() {
      $.unlockForm.hidden = false; $.unlockBtn.hidden = true; $.unlockBtn.setAttribute('aria-expanded', 'true');
      $.pwInput.value = ''; $.pwInput.removeAttribute('aria-invalid'); $.pwInput.focus();
      anim($.unlockForm, [{ transform: 'translateY(-4px)' }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
    }
    function closeUnlock(refocus) {
      $.unlockForm.hidden = true; $.unlockBtn.setAttribute('aria-expanded', 'false');
      $.unlockBtn.hidden = !locked;
      if (refocus) focusSafe($.unlockBtn);
    }
    $.unlockBtn.addEventListener('click', openUnlock);
    $.pwCancel.addEventListener('click', () => closeUnlock(true));
    $.unlockForm.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeUnlock(true); } });
    $.unlockForm.addEventListener('submit', e => {
      e.preventDefault();
      const pw = $.pwInput.value;
      if (!pw) { $.pwInput.setAttribute('aria-invalid', 'true'); $.pwInput.focus(); return; }
      $.pwGo.disabled = true;
      Promise.resolve(api.unlock(pw)).then(() => {
        closeUnlock(false); applyAccess();
        if (api.getState) api.getState().then(accept, () => {});
        focusSafe(state && state.session.phase !== 'idle' ? ($.running.hidden ? $.skipBtn : $.abandonBtn) : $.startBtn);
      }, err => {
        const st = err && err.status;
        $.pwInput.setAttribute('aria-invalid', 'true'); $.pwInput.select();
        $.watchNote.hidden = false;
        $.watchNote.textContent = st === 401 ? 'That password didn’t work. The desk is still read-only.'
          : st === 429 ? 'Too many wrong passwords. Try again in a minute.'
            : st === 503 ? 'This desk is read-only right now (no password set on the server).'
              : 'Couldn’t reach the server. Please try again.';
        anim($.unlockForm, [{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
      }).finally(() => { $.pwGo.disabled = false; });
    });
    $.lockBtn.addEventListener('click', () => {
      api.lock(); applyAccess(); focusSafe($.unlockBtn);
      $.watchNote.textContent = `Locked. The password is gone from this browser; you can still watch ${TOWN}.`;
    });

    /* ---------- timer actions ---------- */
    setup.addEventListener('submit', e => {
      e.preventDefault();
      const c = chosen();
      if (!c.ok || busy) { updateSetup(); return; }
      lastNote = '';
      call(api.startSession(c.focusMin, c.breakMin), $.timerNote, 'Couldn’t start the timer. Please try again.')
        .then(s => { if (s && s.session.phase === 'focus') $.abandonBtn.focus(); });
    });
    $.abandonBtn.addEventListener('click', () => openConfirm());
    $.keepBtn.addEventListener('click', () => closeConfirm(true));
    $.confirm.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeConfirm(true); } });
    $.stopBtn.addEventListener('click', () => {
      const mins = focusedMinutes();
      call(api.abandon(), $.timerNote, 'Couldn’t stop the timer. Please try again.').then(s => {
        if (!s) return;
        closeConfirm(false);
        lastNote = mins > 0 ? `Stopped. ${plural(mins, 'minute')} added to today’s shift.` : 'Stopped. Come back whenever you like.';
        $.timerNote.textContent = lastNote;
        focusSafe(setup.querySelector('input[name=preset]:checked'));
      });
    });
    $.skipBtn.addEventListener('click', () => {
      call(api.skipBreak(), $.timerNote, 'Couldn’t skip the break. Please try again.')
        .then(s => { if (s) focusSafe($.startBtn); });
    });
    function focusedMinutes() {
      if (!state || state.session.phase !== 'focus') return 0;
      return Math.max(0, Math.floor((serverNow() - state.session.phaseStartedAt) / 60000));
    }
    function openConfirm() {
      const mins = focusedMinutes();
      $.confirmText.textContent = mins > 0
        ? `Stop here? The ${plural(mins, 'minute')} you’ve focused still count.`
        : 'Stop here? That’s fine. You can start again any time.';
      $.abandonBtn.hidden = true;
      $.confirm.hidden = false;
      $.keepBtn.focus();
      anim($.confirm, [{ transform: 'translateY(-4px)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
    }
    function closeConfirm(refocus) {
      $.confirm.hidden = true;
      $.abandonBtn.hidden = false;
      if (refocus) $.abandonBtn.focus();
    }
    function focusSafe(el) { if (el && !el.disabled && el.offsetParent !== null) el.focus(); }

    /* ---------- render ---------- */
    function render() {
      const s = state, phase = s.session.phase;
      root.dataset.phase = phase;
      $.setup.hidden = phase !== 'idle';
      $.running.hidden = phase !== 'focus';
      $.breakBox.hidden = phase !== 'break';
      if (phase !== 'focus' && !$.confirm.hidden) closeConfirm(false);
      if (phase !== 'idle' && lastNote) { lastNote = ''; $.timerNote.textContent = ''; }
      $.phaseName.textContent = phase === 'focus' ? 'Focus' : phase === 'break' ? (s.session.longBreak ? 'Long break' : 'Break') : 'Idle';
      $.phaseSub.textContent = phase === 'idle' ? 'ready when you are'
        : `until ${clock.format(new Date(s.session.phaseEndsAt - offset))}`;
      $.canvas.setAttribute('aria-label', phase === 'focus' ? `${TOWN} under siege: your towers and crew hold the walls while you focus.`
        : `${TOWN} from above, quiet for now.`);
      updateSetup();
      renderTasks();
      renderReport();
      renderCrew();
      renderChip();
      applyAccess();
      tick(true);
    }

    function tick(force) {
      renderChip();
      if (!state) return;
      const sess = state.session, phase = sess.phase;
      let text, frac = 0;
      if (phase === 'idle') {
        text = fmt(chosen().focusMin * 60000);
      } else {
        const now = serverNow(), left = sess.phaseEndsAt - now, span = Math.max(1, sess.phaseEndsAt - sess.phaseStartedAt);
        text = fmt(left);
        frac = Math.min(1, Math.max(0, (now - sess.phaseStartedAt) / span));
        if (left <= 0 && Date.now() >= refreshAt) {   // the phase is due to change: ask for fresh state
          refreshAt = Date.now() + 2000;
          if (api && api.getState) api.getState().then(accept, () => {});
        }
      }
      if (force || text !== lastShown) {
        lastShown = text;
        $.countdown.textContent = text;
        document.title = phase === 'idle' ? TITLE_IDLE : `${text} ${phase === 'focus' ? 'Focus' : 'Break'} · ${TOWN}`;
      }
      $.barFill.style.width = (frac * 100).toFixed(2) + '%';
    }

    function phaseChanged(prev, s) {
      const p = s.session.phase, was = prev && prev.session.phase;
      let say = '';
      if (p === 'focus') say = `Focus started: ${plural(s.session.focusMin, 'minute')}.`;
      else if (p === 'break') say = s.session.longBreak ? 'Focus complete. Long break: 15 minutes.' : `Focus complete. Break: ${plural(s.session.breakMin, 'minute')}.`;
      else if (was === 'break') say = 'Break over. Ready when you are.';
      else if (was === 'focus') say = 'Session stopped. Your minutes are saved.';
      $.announce.textContent = say;
      // soft visual cue (transform + colour only; skipped for reduced motion)
      anim($.timerCard, [
        { transform: 'translateY(0) rotate(0deg)' },
        { transform: 'translateY(-6px) rotate(-0.6deg)', offset: 0.35 },
        { transform: 'translateY(0) rotate(0deg)' }
      ], { duration: 640, easing: 'cubic-bezier(.3,.7,.3,1)' });
      const glow = p === 'focus' ? '#bfe0dc' : p === 'break' ? '#d7e6c6' : '#f6e2b0';
      anim($.phaseLabel, [
        { backgroundColor: glow, transform: 'scale(1.08)' },
        { backgroundColor: 'rgba(255,255,255,0)', transform: 'scale(1)' }
      ], { duration: 1100, easing: 'ease-out' });
      anim($.countdown, [{ transform: 'scale(0.94)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.2,.9,.3,1.3)' });
    }

    /* ---------- chip ---------- */
    function renderChip() {
      const mode = api ? api.mode : 'none';
      if ($.chip.dataset.mode === mode && state) return;
      if (!state && mode !== 'none') return;
      $.chip.dataset.mode = mode;
      $.chipText.textContent = mode === 'server' ? 'Synced to server' : mode === 'local' ? 'Local mode' : 'Offline';
      $.chip.title = mode === 'server' ? 'Your sessions and tasks are kept on the server.'
        : 'The server isn’t reachable, so everything is saved in this browser.';
    }

    /* ---------- tasks ---------- */
    const dayOf = t => (t ? sgDate.format(t) : '');

    function makeTaskEl(t) {
      const li = document.createElement('li');
      li.className = 'task';
      li.dataset.id = t.id;
      li.innerHTML = `<span class="pin-tape" aria-hidden="true"></span>
        <button type="button" class="tick"><span class="tick-box" aria-hidden="true"></span></button>
        <div class="task-body"><button type="button" class="task-title"></button></div>
        <button type="button" class="task-del"><span aria-hidden="true">×</span></button>
        <span class="stamp" aria-hidden="true">Done</span>`;
      li.querySelector('.tick').addEventListener('click', () => toggle(li.dataset.id));
      li.querySelector('.task-title').addEventListener('click', () => startEdit(li));
      li.querySelector('.task-del').addEventListener('click', () => remove(li));
      // small resting tilt so the board looks hand-pinned (stable per id)
      let hsh = 0; for (const ch of String(t.id)) hsh = (hsh * 31 + ch.charCodeAt(0)) | 0;
      li.style.setProperty('--tilt', (((hsh >>> 0) % 7) - 3) * 0.35 + 'deg');
      return li;
    }
    function updateTaskEl(li, t) {
      li.classList.toggle('is-done', !!t.done && !animating.has(t.id));
      const tick = li.querySelector('.tick'), title = li.querySelector('.task-title'), del = li.querySelector('.task-del');
      tick.setAttribute('aria-pressed', t.done ? 'true' : 'false');
      tick.setAttribute('aria-label', t.done ? `Move “${t.title}” back to the board` : `Mark “${t.title}” done`);
      del.setAttribute('aria-label', `Delete “${t.title}”`);
      tick.disabled = title.disabled = del.disabled = locked;
      if (!li.dataset.editing) { title.textContent = t.title; title.setAttribute('aria-label', `${t.title} (edit)`); }
    }
    function placeAll(list, items) {
      const active = document.activeElement;
      items.forEach((li, i) => { if (list.children[i] !== li) list.insertBefore(li, list.children[i] || null); });
      while (list.children.length > items.length) list.lastElementChild.remove();
      if (active && active !== document.activeElement && document.contains(active)) active.focus({ preventScroll: true });
    }
    function renderTasks() {
      const tasks = state.tasks || [], today = state.today && state.today.date;
      const open = [], doneToday = [];
      tasks.forEach(t => {
        if (!t.done || animating.has(t.id)) open.push(t);
        else if (!today || dayOf(t.doneAt) === today) doneToday.push(t);
      });
      open.sort((a, b) => a.createdAt - b.createdAt);
      doneToday.sort((a, b) => b.doneAt - a.doneAt);
      const seen = new Set();
      const toEl = t => {
        seen.add(t.id);
        let li = taskEls.get(t.id), fresh = false;
        if (!li) { li = makeTaskEl(t); taskEls.set(t.id, li); fresh = true; }
        updateTaskEl(li, t);
        if (fresh && !firstTasks && justAdded.has(t.id)) {
          justAdded.delete(t.id);
          requestAnimationFrame(() => anim(li, [
            { transform: 'translateY(-18px) rotate(-4deg) scale(1.04)' },
            { transform: 'translateY(2px) rotate(var(--tilt)) scale(1)', offset: 0.7 },
            { transform: 'translateY(0) rotate(var(--tilt))' }
          ], { duration: 360, easing: 'cubic-bezier(.2,.8,.3,1)' }));
        }
        return li;
      };
      // FLIP: remember where cards were before re-ordering
      const before = new Map();
      if (motionOK()) taskEls.forEach((li, id) => { if (li.isConnected) before.set(id, li.getBoundingClientRect()); });
      const openEls = open.map(toEl), doneEls = doneToday.map(toEl);
      placeAll($.openList, openEls);
      placeAll($.doneList, doneEls);
      taskEls.forEach((li, id) => { if (!seen.has(id)) { li.remove(); taskEls.delete(id); } });
      if (before.size) {
        taskEls.forEach((li, id) => {
          const a = before.get(id); if (!a || !li.isConnected) return;
          const b = li.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
          if (Math.abs(dx) + Math.abs(dy) < 2) return;
          const sx = a.width / Math.max(1, b.width);
          li.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${sx}) rotate(var(--tilt))` }, { transform: 'translate(0,0) scale(1) rotate(var(--tilt))' }],
            { duration: 420, easing: 'cubic-bezier(.25,.8,.25,1)' });
        });
      }
      $.empty.hidden = open.length > 0;
      $.doneCount.textContent = doneToday.length ? `(${doneToday.length})` : '';
      $.doneList.parentElement.classList.toggle('is-empty', doneToday.length === 0);
      firstTasks = false;
    }

    $.addForm.addEventListener('submit', e => {
      e.preventDefault();
      const title = $.addInput.value.trim();
      if (!title) { $.addInput.focus(); return; }
      const before = new Set((state ? state.tasks : []).map(t => t.id));
      $.addInput.value = '';
      call(api.addTask(title), $.taskNote, 'Couldn’t pin that task. Please try again.').then(s => {
        if (!s) { $.addInput.value = title; return; }
        s.tasks.forEach(t => { if (!before.has(t.id)) justAdded.add(t.id); });
        renderTasks();
      });
      $.addInput.focus();
    });

    function nextFocusTarget(li) {
      const sib = li.nextElementSibling || li.previousElementSibling;
      return (sib && sib.querySelector('.tick')) || $.addInput;
    }
    function toggle(id) {
      const t = state && state.tasks.find(x => x.id === id); if (!t || animating.has(id) || locked) return;
      const li = taskEls.get(id);
      if (t.done) {           // un-tick from the done pile
        call(api.updateTask(id, { done: false }), $.taskNote).then(() => { const b = li && li.querySelector('.tick'); if (b && li.isConnected) b.focus(); });
        return;
      }
      const wasFocused = li && li.contains(document.activeElement), target = li ? nextFocusTarget(li) : $.addInput;
      animating.add(id);
      const stamp = li && li.querySelector('.stamp');
      if (li) li.classList.add('stamping');
      const landed = anim(stamp, [
        { transform: 'translate(-50%,-50%) translate(12px,-34px) rotate(-32deg) scale(2.3)', offset: 0 },
        { transform: 'translate(-50%,-50%) rotate(-12deg) scale(0.92)', offset: 0.62 },
        { transform: 'translate(-50%,-50%) rotate(-12deg) scale(1.04)', offset: 0.82 },
        { transform: 'translate(-50%,-50%) rotate(-12deg) scale(1)', offset: 1 }
      ], { duration: 420, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'backwards' });
      anim(li, [{ transform: 'rotate(var(--tilt))' }, { transform: 'translateY(3px) rotate(var(--tilt)) scale(0.985)', offset: 0.7 }, { transform: 'rotate(var(--tilt))' }],
        { duration: 520, delay: 160, easing: 'ease-out' });
      const hold = done(landed).then(() => new Promise(r => setTimeout(r, motionOK() ? 380 : 0)));
      const req = Promise.resolve(api.updateTask(id, { done: true }));
      Promise.all([hold, req.catch(() => null)]).then(([, s]) => {
        animating.delete(id);
        if (li) li.classList.remove('stamping');
        if (s) accept(s); else { setNote($.taskNote, 'Couldn’t tick that off. Please try again.'); if (state) renderTasks(); }
        if (wasFocused && target && target.isConnected) target.focus({ preventScroll: true });
      });
    }
    function remove(li) {
      const id = li.dataset.id, focusNext = li.contains(document.activeElement) ? nextFocusTarget(li) : null;
      const a = anim(li, [{ transform: 'rotate(var(--tilt)) scale(1)' }, { transform: 'translateY(10px) rotate(14deg) scale(0.2)' }],
        { duration: 220, easing: 'cubic-bezier(.5,0,.9,.4)', fill: 'forwards' });
      done(a).then(() => call(api.deleteTask(id), $.taskNote, 'Couldn’t remove that task. Please try again.')).then(s => {
        if (a) a.cancel();
        if (focusNext && focusNext.isConnected) focusNext.focus({ preventScroll: true });
        else if (focusNext) $.addInput.focus();
        if (!s && state) renderTasks();
      });
    }
    function startEdit(li) {
      if (li.dataset.editing || locked) return;
      const id = li.dataset.id, t = state.tasks.find(x => x.id === id); if (!t) return;
      li.dataset.editing = '1';
      const body = li.querySelector('.task-body'), btn = body.querySelector('.task-title');
      const input = document.createElement('input');
      input.className = 'task-edit'; input.value = t.title; input.maxLength = 140;
      input.setAttribute('aria-label', 'Edit task'); input.autocomplete = 'off';
      btn.hidden = true; body.appendChild(input); input.focus(); input.select();
      let finished = false;
      const finish = save => {
        if (finished) return; finished = true;
        const v = input.value.trim();
        input.remove(); btn.hidden = false; delete li.dataset.editing;
        if (save && v && v !== t.title) { btn.textContent = v; call(api.updateTask(id, { title: v }), $.taskNote, 'Couldn’t rename that task. Please try again.'); }
        else if (state) updateTaskEl(li, state.tasks.find(x => x.id === id) || t);
      };
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); finish(true); btn.focus(); }
        else if (e.key === 'Escape') { e.preventDefault(); finish(false); btn.focus(); }
      });
      input.addEventListener('blur', () => finish(true));
    }

    /* ---------- report ---------- */
    function renderReport() {
      const d = state.today || {}, t = state.totals || {};
      $.rFocus.textContent = plural(d.focusMin, 'min', 'min');
      $.rSessions.textContent = n(d.sessions);
      $.rAbandoned.textContent = n(d.abandoned);
      $.sticker.hidden = !(d.sessions > 0 || d.tasksDone > 0);
      $.rTasks.textContent = n(d.tasksDone);
      $.rCleared.textContent = n(d.cleared);
      $.rScrap.textContent = n(d.scrap);
      $.allTime.textContent = `All time · ${n(t.focusMin)} min · ${plural(t.sessions, 'session')} · ${plural(t.tasksDone, 'task')} · ${n(t.cleared)} cleared · ${n(t.scrap)} scrap`;
    }

    /* ---------- crew ---------- */
    const crewEls = new Map();
    function renderCrew() {
      const crew = state.crew || [], today = (state.today && state.today.focusMin) || 0;
      crew.forEach((c, i) => {
        let li = crewEls.get(c.id);
        if (!li) {
          li = document.createElement('li');
          li.className = 'crew-member';
          li.dataset.crew = c.id;   // matches the coloured name tag under the bot in the window
          li.innerHTML = `<span class="portrait"><img alt="" width="64" height="64" decoding="async"><span class="portrait-initial" aria-hidden="true"></span></span>
            <span class="crew-text"><span class="crew-name"></span><span class="crew-class"></span><span class="crew-meta"><span class="crew-level"></span><span class="crew-today"></span></span></span>`;
          const img = li.querySelector('img');
          img.addEventListener('error', () => li.classList.add('no-portrait'));
          img.addEventListener('load', () => li.classList.remove('no-portrait'));
          li.classList.add('no-portrait');
          img.src = new URL(c.portrait || `assets/portraits/${c.id}.png`, ROOT).href;
          crewEls.set(c.id, li);
        }
        if ($.crewList.children[i] !== li) $.crewList.insertBefore(li, $.crewList.children[i] || null);
        li.querySelector('.portrait-initial').textContent = (c.name || c.id || '?').charAt(0).toUpperCase();
        li.querySelector('.crew-name').textContent = c.name || c.id;
        li.querySelector('.crew-class').textContent = c.cls ? c.cls.charAt(0).toUpperCase() + c.cls.slice(1) : '';
        li.querySelector('.crew-level').textContent = `Lv ${n(c.level)}`;
        li.querySelector('.crew-today').textContent = `${n(today)} min today`;
        li.setAttribute('aria-label', `${c.name}, ${c.cls}, level ${c.level}, ${today} minutes on duty today`);
      });
    }

    /* ---------- loop ---------- */
    setInterval(() => tick(false), 250);
    document.addEventListener('visibilitychange', () => tick(true));
    if (!api) { $.chip.dataset.mode = 'none'; $.chipText.textContent = 'Offline'; }

    return {
      canvas: $.canvas,
      frame: $.frame,
      render: accept,
      showWindowEmpty(on) { $.windowEmpty.hidden = on === false; $.canvas.hidden = on !== false; },
      get state() { return state; },
      serverNow
    };
  }

  Study.desk = { mount };
}());
