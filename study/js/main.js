/* Wiring (agent SC): Study.api.subscribe -> desk render + Study.outpost.setState. */
(function () {
  'use strict';
  const Study = window.Study = window.Study || {};
  const root = document.getElementById('desk');
  if (!root || !Study.desk) return;

  const api = Study.api || null;
  let latest = null;
  let outpost = null;

  function push(s) {
    latest = s;
    if (outpost) { try { outpost.setState(s); } catch (e) { console.warn('outpost.setState failed', e); } }
  }

  const desk = Study.desk.mount(root, api, { onState: push });

  // The outpost (agent SD) is optional: the desk works without it.
  const o = Study.outpost;
  if (o && typeof o.mount === 'function' && window.STUDY_OUTPOST && Study.atlas) {
    try {
      o.mount(desk.canvas, () => latest);
      outpost = o;
      if (typeof ResizeObserver === 'function' && typeof o.resize === 'function') {
        new ResizeObserver(() => { try { o.resize(); } catch (e) { /* ignore */ } }).observe(desk.frame);
      }
    } catch (e) {
      console.warn('The outpost could not start; the desk carries on without it.', e);
      outpost = null;
    }
  }
  desk.showWindowEmpty(!outpost);

  if (!api) return;
  api.subscribe(s => desk.render(s));   // desk.render -> onState -> outpost
  Study.app = { desk, get state() { return latest; } };
}());
