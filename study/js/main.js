/* Wiring (v0.2, agent M): Study.api.subscribe -> desk render -> the window.
   The desk window shows the mayor's map (Study.mayor) when the session is idle or on a break and the defence view
   (Study.siege) during focus. A small toggle peeks at the other view; the peek ends when the phase changes.
   Either view is optional: without it the window shows a short note and the desk carries on. */
(function () {
  'use strict';
  const Study = window.Study = window.Study || {};
  const root = document.getElementById('desk');
  if (!root || !Study.desk) return;

  const api = Study.api || null;
  let latest = null, phase = 'idle', peek = false, view = null;
  let siege = null, mayor = null, enteringOffice = false;

  function push(s) {
    latest = s;
    const p = (s && s.session && s.session.phase) || 'idle';
    if (p !== phase) { cancelEntrance(); phase = p; peek = false; }
    if (siege) { try { siege.setState(s); } catch (e) { console.warn('siege.setState failed', e); } }
    if (mayor) { try { mayor.setState(s); } catch (e) { console.warn('mayor.setState failed', e); } }
    apply();
    renderWorkshop();
  }

  const desk = Study.desk.mount(root, api, { onState: push });
  const frame = desk.frame, section = frame.parentElement;
  const town = (window.STUDY_NAMES && window.STUDY_NAMES.town) || (window.STUDY_TOWN && window.STUDY_TOWN.meta && window.STUDY_TOWN.meta.name) || 'the town';
  const heading = document.getElementById('window-h');
  if (heading) heading.textContent = town;
  const empty = frame.querySelector('.window-empty');

  /* the mayor's map lives in its own layer inside the window frame */
  const host = document.createElement('div');
  host.className = 'mayor-host';
  host.hidden = true;
  frame.appendChild(host);
  if (Study.mayor && typeof Study.mayor.mount === 'function') {
    try { Study.mayor.mount(host, () => latest); mayor = Study.mayor; } catch (e) { console.warn('The mayor\'s map could not start; the desk carries on without it.', e); mayor = null; }
  }

  /* the defence view draws on the desk's canvas */
  if (Study.siege && typeof Study.siege.mount === 'function' && window.STUDY_TOWN) {
    try {
      Study.siege.mount(desk.canvas, () => latest);
      siege = Study.siege;
      if (typeof ResizeObserver === 'function' && typeof siege.resize === 'function') {
        new ResizeObserver(() => { try { siege.resize(); } catch (e) { /* ignore */ } }).observe(frame);
      }
    } catch (e) {
      console.warn('The defence view could not start; the desk carries on without it.', e);
      siege = null;
    }
  }

  /* peek toggle: a paper tab on the window's top edge */
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'view-toggle';
  toggle.setAttribute('aria-pressed', 'false');
  toggle.innerHTML = '<span class="view-toggle-text"></span>';
  section.appendChild(toggle);
  function cancelEntrance() {
    if (!enteringOffice) return;
    enteringOffice = false;
    siege.cancelOffice();
    frame.classList.remove('office-entering');
  }
  function finishEntrance() {
    cancelEntrance();
    peek = !peek;
    apply();
  }
  toggle.addEventListener('click', event => {
    if (enteringOffice) { cancelEntrance(); apply(); return; }
    if (view === 'siege' && mayor && event.detail && siege?.enterOffice(finishEntrance)) {
      enteringOffice = true;
      frame.classList.add('office-entering');
      apply();
      return;
    }
    finishEntrance();
  });

  const controls = document.createElement('div');
  controls.className = 'siege-controls';
  controls.hidden = true;
  controls.innerHTML = '<span>Drag or use arrow keys</span><button type="button" class="find-attack">Find attackers</button><button type="button" class="resume-tour">Resume tour</button>';
  controls.querySelector('.resume-tour').addEventListener('click', () => siege?.tour());
  const findAttack = controls.querySelector('.find-attack');
  findAttack.addEventListener('click', () => { findAttack.title = siege?.findAttack() ? '' : 'The next wave is still approaching.'; });
  section.appendChild(controls);

  const workshop = document.createElement('section');
  workshop.className = 'defence-workshop';
  workshop.innerHTML = '<h2>Workshop</h2><p class="workshop-scrap"></p><label>Wall or gate <select></select></label> <button type="button" class="workshop-repair">Repair · 5 scrap</button><p class="workshop-note" role="status"></p>';
  root.querySelector('.crew').appendChild(workshop);
  const targets = [...(window.STUDY_TOWN?.walls || []), ...(window.STUDY_TOWN?.gates || [])];
  const select = workshop.querySelector('select'), repair = workshop.querySelector('.workshop-repair');
  const note = workshop.querySelector('.workshop-note');
  const hp = id => latest?.siege?.hp?.[id] ?? window.STUDY_TOWN?.demo?.hp?.[id] ?? 1;
  const scrap = () => latest?.siege?.scrap ?? latest?.totals?.scrap ?? 0;
  let actionPending = false;
  for (const target of targets) {
    const option = document.createElement('option');
    option.value = target.id;
    select.appendChild(option);
  }
  function renderWorkshop() {
    const locked = !api || api.access === 'watching';
    workshop.querySelector('.workshop-scrap').textContent = `${scrap()} scrap available`;
    for (const option of select.options) {
      const target = targets.find(x => x.id === option.value);
      const district = window.STUDY_TOWN.districts.find(x => x.id === target.district)?.name || '';
      option.textContent = `${district} · ${target.id} · ${Math.round(hp(target.id) * 100)}%`;
    }
    repair.disabled = locked || actionPending || !select.value || hp(select.value) >= 1 || scrap() < 5;
    for (const crew of latest?.crew || []) {
      const row = root.querySelector(`[data-crew="${crew.id}"]`);
      if (!row) continue;
      let btn = row.querySelector('.crew-upgrade');
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'crew-upgrade';
        btn.addEventListener('click', () => perform(() => api.upgradeCrew(crew.id), `${crew.name} upgraded.`));
        row.appendChild(btn);
      }
      const max = (crew.rank || 0) >= StudyRules.MAX_RANK, cost = StudyRules.upgradeCost(crew);
      btn.textContent = max ? 'Max upgrade' : `Upgrade · ${cost} scrap`;
      btn.setAttribute('aria-label', `${crew.name}: ${btn.textContent}`);
      btn.disabled = locked || actionPending || max || scrap() < cost;
    }
  }
  async function perform(action, success) {
    if (actionPending) return;
    actionPending = true;
    renderWorkshop();
    try { desk.render(await action()); note.textContent = success; }
    catch (err) { note.textContent = err.message || 'The change could not be saved.'; }
    finally { actionPending = false; renderWorkshop(); }
  }
  repair.addEventListener('click', () => perform(() => api.repair(select.value), 'Defence repaired.'));
  select.addEventListener('change', renderWorkshop);

  function apply() {
    const base = phase === 'focus' ? 'siege' : 'mayor';
    const v = peek ? (base === 'siege' ? 'mayor' : 'siege') : base;
    toggle.querySelector('.view-toggle-text').textContent = enteringOffice ? 'Entering Mayor’s office…'
      : v === 'siege' ? 'Mayor’s office' : peek ? 'Back to the defence' : 'Peek at the defence';
    toggle.dataset.to = v === 'siege' ? 'mayor' : 'siege';
    toggle.setAttribute('aria-pressed', String(peek));
    toggle.title = enteringOffice ? 'Cancel entrance' : v === 'siege' ? 'Enter the Mayor’s office' : 'Show the defence view';
    desk.canvas.setAttribute('aria-label', phase === 'focus'
      ? `${town} under siege: drag or use arrow keys to move around.`
      : `${town} from above. Drag or use arrow keys to move around.`);
    controls.hidden = enteringOffice || v !== 'siege' || !siege;
    findAttack.hidden = phase !== 'focus';
    if (v === view) return;
    view = v;
    root.dataset.view = v;
    if (v === 'mayor') {
      if (siege) siege.show(false);
      desk.canvas.hidden = true;
      if (empty) empty.hidden = !!mayor;
      if (empty && !mayor) empty.innerHTML = 'The mayor\'s map is still being drawn.<br>Your timer and planner work without it.';
      host.hidden = !mayor;
      if (heading) heading.textContent = `${town} · Mayor’s office`;
      if (mayor) mayor.show(true);
    } else {
      if (mayor) mayor.show(false);
      host.hidden = true;
      if (heading) heading.textContent = `${town} · Defence view`;
      desk.canvas.hidden = !siege;
      if (empty) { empty.hidden = !!siege; if (!siege) empty.innerHTML = 'The defence view is still being built.<br>Your timer and planner work without it.'; }
      if (siege) { siege.show(true); if (typeof siege.resize === 'function') siege.resize(); }
    }
  }
  apply();
  renderWorkshop();

  Study.app = { desk, get state() { return latest; }, get view() { return view; }, get peek() { return peek; } };
  if (!api) return;
  api.subscribe(s => desk.render(s));   // desk.render -> onState -> push
}());
