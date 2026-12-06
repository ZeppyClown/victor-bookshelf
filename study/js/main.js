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
  let siege = null, mayor = null, officeMotion = '';

  function push(s) {
    latest = s;
    const p = (s && s.session && s.session.phase) || 'idle';
    if (p !== phase) { cancelOfficeMotion(); phase = p; peek = false; }
    if (siege) { try { siege.setState(s); } catch (e) { console.warn('siege.setState failed', e); } }
    if (mayor) { try { mayor.setState(s); } catch (e) { console.warn('mayor.setState failed', e); } }
    apply();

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
  function cancelOfficeMotion() {
    if (!officeMotion) return;
    officeMotion = '';
    siege.cancelOffice();
    frame.classList.remove('office-entering');
  }
  function finishOfficeMotion() {
    cancelOfficeMotion();
    peek = !peek;
    apply();
  }
  toggle.addEventListener('click', event => {
    if (officeMotion) { cancelOfficeMotion(); apply(); return; }
    if (event.detail && siege && mayor) {
      if (view === 'mayor') {
        officeMotion = 'exit';
        frame.classList.add('office-entering');
        apply();
        if (siege.enterOffice(finishOfficeMotion, true)) return;
      } else if (siege.enterOffice(finishOfficeMotion)) {
        officeMotion = 'enter';
        frame.classList.add('office-entering');
        apply();
        return;
      }
    }
    finishOfficeMotion();
  });

  const controls = document.createElement('div');
  controls.className = 'siege-controls';
  controls.hidden = true;
  controls.innerHTML = '<span>Drag or use arrow keys</span><button type="button" class="find-attack">Find attackers</button><button type="button" class="resume-tour">Resume tour</button>';
  controls.querySelector('.resume-tour').addEventListener('click', () => siege?.tour());
  const findAttack = controls.querySelector('.find-attack');
  findAttack.addEventListener('click', () => { findAttack.title = siege?.findAttack() ? '' : 'The next wave is still approaching.'; });
  section.appendChild(controls);
  const zoom = document.createElement('div');
  zoom.className = 'town-zoom';
  for (const [label, symbol, step] of [['Zoom out','−',-.15],['Zoom in','+',.15]]) {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = symbol; button.setAttribute('aria-label', label);
    button.onclick = () => view === 'siege' ? siege?.zoomBy(step) : mayor?.zoomBy(step);
    zoom.appendChild(button);
  }
  section.appendChild(zoom);

  function apply() {
    const base = phase === 'focus' ? 'siege' : 'mayor';
    const v = officeMotion === 'exit' ? 'siege' : peek ? (base === 'siege' ? 'mayor' : 'siege') : base;
    toggle.querySelector('.view-toggle-text').textContent = officeMotion ? (officeMotion === 'exit' ? 'Leaving Mayor’s office…' : 'Entering Mayor’s office…')
      : v === 'siege' ? 'Mayor’s office' : peek ? 'Back to the defence' : 'Peek at the defence';
    toggle.dataset.to = v === 'siege' ? 'mayor' : 'siege';
    toggle.setAttribute('aria-pressed', String(peek));
    toggle.title = officeMotion ? 'Cancel transition' : v === 'siege' ? 'Enter the Mayor’s office' : 'Show the defence view';
    desk.canvas.setAttribute('aria-label', phase === 'focus'
      ? `${town} under siege: drag or use arrow keys to move around.`
      : `${town} from above. Drag or use arrow keys to move around.`);
    zoom.hidden = !!officeMotion;
    controls.hidden = officeMotion || v !== 'siege' || !siege;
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


  Study.app = { desk, get state() { return latest; }, get view() { return view; }, get peek() { return peek; } };
  if (!api) return;
  api.subscribe(s => desk.render(s));   // desk.render -> onState -> push
}());
