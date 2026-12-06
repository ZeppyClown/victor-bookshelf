/* ui.js — DOM chrome: intro, tooltip, place banner, directory, selection, opening films.
 * Owner: Agent E. Contract: docs/CONTRACTS.md §5 (Town.ui). The minimap belongs to minimap.js (Agent D).
 * Motion: Web Animations API only (no CSS keyframes, no opacity fades), skipped under reduced motion. */
(function () {
  'use strict';
  window.Town = window.Town || {};

  var INTRO_KEY = 'lv-town-intro', DIR_KEY = 'lv-town-directory';
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var reduceMQ = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var wideMQ = window.matchMedia ? matchMedia('(min-width: 1024px)') : { matches: true };

  var state = null, deps = {}, rows = [], centreTimer = 0, lastCam = '', lastBanner = '';
  var el = {};

  function store(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { return null; } }
  function reduced() { return reduceMQ.matches || !!(state && state.reducedMotion); }
  function motion(node, frames, ms) {
    if (reduced() || !node.animate) return null;
    return node.animate(frames, { duration: ms, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
  function fold(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

  function buildingOf(id) { return state && state.scene && state.scene.buildings.get(id) || null; }
  function filmOf(b) { return b && b.filmId && state.scene.films.get(b.filmId) || null; }
  function yearText(f) { return f && f.year ? String(f.year) : ''; }
  function kindText(f) { return f && f.kind === 'book' ? 'Book' : 'Film'; }

  /* ---------- Intro (wired at load so the button works even before main.js finishes) ---------- */
  function closeIntro() {
    var intro = el.intro;
    if (!intro || intro.hidden) return;
    store(INTRO_KEY, '1');
    var done = function () { intro.hidden = true; document.documentElement.classList.add('intro-seen'); var c = $('#town'); c && c.focus({ preventScroll: true }); };
    var a = motion($('.intro-card', intro), [{ transform: 'none' }, { transform: 'translateY(-24px) scale(.97)' }], 180);
    a ? a.finished.then(done, done) : done();
  }
  function wireIntro() {
    el.intro = $('#intro');
    if (!el.intro) return;
    if (document.documentElement.classList.contains('intro-seen')) { el.intro.hidden = true; return; }
    var btn = $('.intro-enter', el.intro), text = $('#intro-text');
    // Touch: input.js uses two taps (first shows the film, second opens it).
    if (text && window.matchMedia && matchMedia('(hover: none) and (pointer: coarse)').matches)
      text.textContent = 'Drag to explore. Tap a building to see its film, tap again to open it.';
    btn.addEventListener('click', closeIntro);
    el.intro.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeIntro(); }
      else if (e.key === 'Tab') { e.preventDefault(); btn.focus(); }    // single control: keep focus inside the dialog
    });
    btn.focus({ preventScroll: true });
  }

  /* ---------- Tooltip ---------- */
  function showTooltip(d, sx, sy) {
    var t = el.tooltip;
    if (!t || !d) return hideTooltip();
    var b = buildingOf(d.buildingId), f = filmOf(b) || (d.filmId && state.scene.films.get(d.filmId));
    if (!f && !d.label) return hideTooltip();
    t.querySelector('.tt-kind').textContent = f ? kindText(f) : '';
    t.querySelector('.tt-kind').hidden = !f;
    t.querySelector('.tt-title').textContent = f ? f.title : d.label;
    t.querySelector('.tt-year').textContent = yearText(f);
    t.querySelector('.tt-place').textContent = f && d.label ? d.label : '';
    t.hidden = false;
    // Place below-right of the pointer, flip when it would leave the viewport, then clamp.
    var w = t.offsetWidth, h = t.offsetHeight, vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight, m = 8;
    var x = sx + 16, y = sy + 20;
    if (x + w > vw - m) x = sx - 16 - w;
    if (y + h > vh - m) y = sy - 20 - h;
    x = Math.max(m, Math.min(x, vw - w - m));
    y = Math.max(m, Math.min(y, vh - h - m));
    t.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
  }
  function hideTooltip() { if (el.tooltip) el.tooltip.hidden = true; }

  /* ---------- Place banner ---------- */
  function setBanner(text, sub) {
    var bn = el.banner;
    if (!bn) return;
    var keyText = text ? text + '|' + (sub || '') : '';
    if (keyText === lastBanner) return;
    lastBanner = keyText;
    if (!text) { bn.hidden = true; return; }
    bn.querySelector('.banner-name').textContent = text;
    bn.querySelector('.banner-sub').textContent = sub || '';
    var wasHidden = bn.hidden;
    bn.hidden = false;
    if (wasHidden) motion(bn, [{ transform: 'translate(-50%, -12px)' }, { transform: 'translate(-50%, 0)' }], 220);
  }
  function bannerFor(b) {
    var f = filmOf(b);
    setBanner(b.label || (f && f.title) || b.id, f ? f.title + (f.year ? ' (' + f.year + ')' : '') : '');
  }

  function directoryInset() {
    return wideMQ.matches && el.dir && !el.dir.hidden ? innerWidth - el.dir.getBoundingClientRect().left : 0;
  }

  /* The banner names the selected building while it is near the view; otherwise whichever building is centred. */
  function checkCentre() {
    var cam = state && state.camera, iso = Town.iso;
    if (!cam || !iso || !state.scene) return;
    var inset = directoryInset();
    var sig = inset + ',' + Math.round(cam.x) + ',' + Math.round(cam.y) + ',' + cam.zoom.toFixed(2) + ',' + state.selected;
    if (sig === lastCam) return;
    lastCam = sig;
    var best = null, bestD = Infinity, sel = null, selD = Infinity;
    state.scene.buildings.forEach(function (b) {
      var fw = b.footprintW || 2, fh = b.footprintH || 2;
      var p = iso.gridToWorld(b.gridX + fw / 2, b.gridY + fh / 2);
      var sprite = state.atlas && state.atlas.get(b.pieceId);
      if (sprite) p.y += sprite.h / 2 - sprite.anchorY;
      var dist = Math.hypot((p.x - cam.x) * cam.zoom + inset / 2, (p.y - cam.y) * cam.zoom);
      if (b.id === state.selected) { sel = b; selD = dist; }
      if (b.filmId && dist < bestD) { best = b; bestD = dist; }
    });
    var reach = Math.min(cam.viewW || innerWidth, cam.viewH || innerHeight) * 0.35;
    if (sel && selD < reach) bannerFor(sel);
    else if (best && bestD < 90) bannerFor(best);
    else setBanner(null);
  }

  /* ---------- Selection and opening ---------- */
  function select(id) {
    if (!state) return;
    var b = id ? buildingOf(id) : null;
    state.selected = b ? b.id : null;
    state.overlayDirty = true;
    rows.forEach(function (r) {
      if (r.id === state.selected) r.li.setAttribute('aria-current', 'true'); else r.li.removeAttribute('aria-current');
    });
    lastCam = '';
    if (b) {
      bannerFor(b);
      var f = filmOf(b);
      el.announce.textContent = 'Selected ' + (b.label || '') + (f ? ': ' + f.title + (f.year ? ', ' + f.year : '') : '');
    } else checkCentre();
  }

  function openFilm(id) {
    var b = buildingOf(id), f = filmOf(b);
    if (!f) return false;
    if (!f.url) { setBanner(f.title, 'No link yet'); return false; }
    window.open(f.url, '_blank', 'noopener');
    return true;
  }

  /* ---------- Directory ---------- */
  function isOverlay() { return !wideMQ.matches; }

  function toggleDirectory(force) {
    var d = el.dir;
    if (!d) return false;
    var open = typeof force === 'boolean' ? force : d.hidden;
    if (open === !d.hidden) return open;
    var btn = $('[data-action="directory"]');
    btn && btn.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('dir-open', open);
    if (wideMQ.matches) store(DIR_KEY, open ? 'open' : 'closed');
    var off = isOverlay() && innerWidth < 600 ? 'translateY(100%)' : 'translateX(105%)';
    if (open) {
      d.hidden = false;
      motion(d, [{ transform: off }, { transform: 'none' }], 240);
    } else {
      var a = motion(d, [{ transform: 'none' }, { transform: off }], 200);
      var hide = function () { if (btn && btn.getAttribute('aria-expanded') === 'false') d.hidden = true; };
      if (d.contains(document.activeElement)) (btn || $('#town')).focus({ preventScroll: true });
      a ? a.finished.then(hide, hide) : hide();
    }
    return open;
  }

  function focusSearch() {
    toggleDirectory(true);
    el.search.focus({ preventScroll: true });
    el.search.select();
  }

  function pick(id) {
    deps.flyTo && deps.flyTo(id);
    select(id);
    if (isOverlay()) toggleDirectory(false);   // reveal the town on tablets and phones
    else if (document.activeElement && el.dir.contains(document.activeElement)) { /* keep focus in the list on desktop */ }
  }

  function buildDirectory() {
    var list = el.list, scene = state.scene;
    list.textContent = '';
    rows = [];
    var entries = [];
    scene.buildings.forEach(function (b) {
      var f = filmOf(b);
      if (f) entries.push({ b: b, f: f });
    });
    entries.sort(function (p, q) {
      return (q.b.landmark ? 1 : 0) - (p.b.landmark ? 1 : 0) ||
        String(p.f.title).localeCompare(String(q.f.title), undefined, { sensitivity: 'base', numeric: true });
    });
    entries.forEach(function (e) {
      var b = e.b, f = e.f;
      var li = document.createElement('li');
      li.className = 'dir-row' + (b.landmark ? ' is-landmark' : '');
      var go = document.createElement('button');
      go.type = 'button';
      go.className = 'dir-go';
      go.innerHTML = '<span class="dir-place"></span><span class="dir-title"></span><span class="dir-meta"></span>';
      go.querySelector('.dir-place').textContent = b.label || b.id;
      go.querySelector('.dir-title').textContent = f.title;
      go.querySelector('.dir-title').title = f.title;   // full title when clamped to two lines
      go.querySelector('.dir-meta').textContent = [kindText(f), yearText(f)].filter(Boolean).join(' · ');
      go.setAttribute('aria-label', 'Go to ' + (b.label || b.id) + ': ' + f.title + (f.year ? ', ' + f.year : '') + (b.landmark ? ', landmark' : ''));
      go.addEventListener('click', function () { pick(b.id); });
      li.appendChild(go);
      var open;
      if (f.url) {
        open = document.createElement('a');
        open.href = f.url;
        open.target = '_blank';
        open.rel = 'noopener';
        open.setAttribute('aria-label', 'Open ' + f.title + ' in a new tab');
        open.addEventListener('click', function () { select(b.id); });
      } else {
        open = document.createElement('span');
        open.setAttribute('aria-label', f.title + ': no link yet');
      }
      open.className = 'dir-open' + (f.url ? '' : ' is-disabled');
      open.textContent = f.url ? 'Open' : 'Soon';
      li.appendChild(open);
      list.appendChild(li);
      rows.push({ id: b.id, li: li, go: go, text: fold([b.label, f.title, f.year, kindText(f)].join(' ')) });
    });
    filter();
  }

  function visibleRows() { return rows.filter(function (r) { return !r.li.hidden; }); }

  function filter() {
    var q = fold(el.search.value).trim(), terms = q ? q.split(/\s+/) : [];
    var n = 0;
    rows.forEach(function (r) {
      var show = terms.every(function (t) { return r.text.indexOf(t) !== -1; });
      r.li.hidden = !show;
      if (show) n++;
    });
    el.count.textContent = terms.length ? (n ? n + ' of ' + rows.length + ' match' : 'No match') : rows.length + ' places';
  }

  function wireDirectory() {
    el.search.addEventListener('input', filter);
    el.search.addEventListener('keydown', function (e) {
      var vis = visibleRows();
      if (e.key === 'Enter' && vis.length) { e.preventDefault(); pick(vis[0].id); }
      else if (e.key === 'ArrowDown' && vis.length) { e.preventDefault(); vis[0].go.focus(); }
    });
    // Arrow keys move between rows; Home/End jump. Tab still visits each row's Open link.
    el.list.addEventListener('keydown', function (e) {
      var vis = visibleRows(), i = vis.findIndex(function (r) { return r.li.contains(document.activeElement); });
      if (i < 0) return;
      var to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? vis.length - 1 : null;
      if (to === null) return;
      e.preventDefault();
      if (to < 0) el.search.focus(); else if (vis[to]) vis[to].go.focus();
    });
    // Esc inside the panel: clear the search first, then close (overlay) or return to the map.
    el.dir.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (e.target === el.search && el.search.value) { el.search.value = ''; filter(); return; }
      if (isOverlay()) toggleDirectory(false); else $('#town').focus({ preventScroll: true });
    });
    $('.dir-close', el.dir).addEventListener('click', function () { toggleDirectory(false); });
  }

  function closeAll() {
    hideTooltip();
    if (el.intro && !el.intro.hidden) closeIntro();
    if (isOverlay()) toggleDirectory(false);
    select(null);
  }

  /* ---------- Controls this module owns: dusk and directory (Agent D wires the navigation buttons) ---------- */
  function wireControls() {
    document.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('[data-action]');
      if (!btn) return;
      var act = btn.getAttribute('data-action');
      if (act === 'directory') toggleDirectory();
      else if (act === 'dusk') {
        var on = !state.dusk;
        if (Town.fx && Town.fx.setDusk) Town.fx.setDusk(on); else { state.dusk = on; state.dirty = true; }
        btn.setAttribute('aria-pressed', String(!!state.dusk));
      }
    });
    // Overlay/sheet directory: a press outside it closes it (the side panel on desktop stays).
    document.addEventListener('pointerdown', function (e) {
      if (!el.dir.hidden && isOverlay() && !el.dir.contains(e.target) && !e.target.closest('[data-action="directory"]')) toggleDirectory(false);
    });
    // Keep the minimap button's pressed state in step with minimap.js, whichever way it was toggled (button or M).
    var mm = $('#minimap'), mmBtn = $('[data-action="minimap"]');
    if (mm && mmBtn && window.MutationObserver) {
      var sync = function () { mmBtn.setAttribute('aria-pressed', String(!mm.hidden)); };
      new MutationObserver(sync).observe(mm, { attributes: true, attributeFilter: ['hidden'] });
      sync();
    }
    var skip = $('.skip');
    skip && skip.addEventListener('click', function (e) { e.preventDefault(); focusSearch(); });
  }

  function init(s, d) {
    state = s;
    deps = d || {};
    el.tooltip = $('#tooltip'); el.banner = $('#banner'); el.dir = $('#directory');
    el.search = $('#directory-search'); el.list = $('#directory-list'); el.count = $('#directory-count');
    el.announce = $('#announce');

    var name = state.scene && state.scene.meta && state.scene.meta.townName;
    if (name) {
      document.querySelectorAll('[data-town-name]').forEach(function (n) { n.textContent = name; });
      document.title = name + ' — Leon Vasari';
    }
    var loading = $('#loading');
    if (loading) loading.hidden = true;

    if (state.scene) buildDirectory();
    wireDirectory();
    wireControls();
    // Side panel open by default on desktop unless the visitor closed it this session.
    if (wideMQ.matches && store(DIR_KEY) !== 'closed') toggleDirectory(true);
    var duskBtn = $('[data-action="dusk"]');
    duskBtn && duskBtn.setAttribute('aria-pressed', String(!!state.dusk));

    if (reduceMQ.addEventListener) reduceMQ.addEventListener('change', function () { state.reducedMotion = reduceMQ.matches; });
    clearInterval(centreTimer);
    centreTimer = setInterval(checkCentre, 250);   // cheap: one pass over ~dozens of buildings, only when the camera moved
  }

  wireIntro();

  Town.ui = {
    init: init, showTooltip: showTooltip, hideTooltip: hideTooltip, setBanner: setBanner,
    directoryInset: directoryInset, select: select, openFilm: openFilm, focusSearch: focusSearch, toggleDirectory: toggleDirectory, closeAll: closeAll
  };
})();
