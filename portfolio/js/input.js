(function () {
  'use strict';
  const Town = window.Town = window.Town || {};
  let activeUI, notify = function () {};
  function drawable(state, id) { return state.scene.drawables.find(d => d.kind === 'building' && d.buildingId === id); }
  function hashFor(state, id) {
    const d = drawable(state, id), b = state.scene.buildings.get(id), film = d && d.filmId || b && b.filmId;
    if (film) history.replaceState(null, '', '#' + film);
  }
  function select(state, id) { if (activeUI) activeUI.select(id); else state.selected = id; if (id) hashFor(state, id); state.overlayDirty = true; }
  function flyToBuilding(state, id) {
    const d = drawable(state, id); if (!d) return;
    const p = Town.iso.gridToWorld(d.gridX + (d.footprintW || 1) / 2, d.gridY + (d.footprintH || 1) / 2);
    const zoom = 1.25;
    const inset = activeUI?.directoryInset?.() || 0;
    const sprite = state.atlas?.get(d.pieceId);
    state.camera.flyTo(p.x + inset / (2 * zoom), p.y + (sprite ? sprite.h / 2 - sprite.anchorY : 0), zoom); select(state, id); state.dirty = true; notify();
  }
  function attach(state, options) {
    const canvas = options.canvas, ui = activeUI = options.ui, renderer = options.renderer, camera = state.camera;
    notify = options.onChange || function () {};
    const points = new Map(); let gesture = null, touchSelected = null;
    canvas.style.touchAction = 'none';
    function changed() { state.dirty = true; notify(); }
    function local(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX-r.left, y: e.clientY-r.top }; }
    function hit(p) { return renderer.hitTest(state.scene, camera, p.x, p.y); }
    function hover(d, p) {
      const id = d && d.buildingId || null;
      if (state.hover !== id) {
        const old = drawable(state, state.hover); if (old) old.state = 'closed';
        state.hover = id; if (d && id) d.state = 'open';
        state.dirty = state.overlayDirty = true; notify();
      }
      canvas.style.cursor = id ? 'pointer' : '';
      if (id) ui.showTooltip(d, p.x, p.y); else ui.hideTooltip();
    }
    function pair() { const a = Array.from(points.values()); const p = a[0], q = a[1]; return { x:(p.x+q.x)/2, y:(p.y+q.y)/2, dist:Math.hypot(p.x-q.x,p.y-q.y) }; }
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const p = local(e); points.set(e.pointerId, p); if (e.isTrusted) canvas.setPointerCapture(e.pointerId);
      if (points.size === 1) gesture = { start:p, last:p, time:performance.now(), moved:false, multi:false, type:e.pointerType };
      else if (points.size === 2) { gesture.multi = true; gesture.moved = true; gesture.pair = pair(); }
    });
    canvas.addEventListener('pointermove', e => {
      const p = local(e);
      if (!points.has(e.pointerId)) { if (e.pointerType === 'mouse') hover(hit(p), p); return; }
      points.set(e.pointerId, p); if (!gesture) return;
      if (points.size >= 2) {
        const next = pair(), prev = gesture.pair;
        if (prev) { camera.panBy(next.x-prev.x, next.y-prev.y); if (prev.dist > 0) camera.zoomAt(next.dist/prev.dist, next.x, next.y); changed(); }
        gesture.pair = next; gesture.moved = true; return;
      }
      if (!gesture.moved && Math.hypot(p.x-gesture.start.x,p.y-gesture.start.y) >= 8) gesture.moved = true;
      if (gesture.moved) { camera.panBy(p.x-gesture.last.x,p.y-gesture.last.y); changed(); }
      gesture.last = p;
    });
    function end(e, cancelled) {
      if (!points.has(e.pointerId)) return;
      const p = local(e); points.delete(e.pointerId);
      if (gesture && !cancelled && !gesture.moved && !gesture.multi && performance.now()-gesture.time < 300 && Math.hypot(p.x-gesture.start.x,p.y-gesture.start.y)<8) {
        const d = hit(p);
        if (d && d.filmId && d.buildingId) {
          const id = d.buildingId; select(state, id);
          // Touch uses a two-tap interaction: the first selects and shows the tooltip.
          if (gesture.type === 'touch' && touchSelected !== id) { touchSelected = id; ui.showTooltip(d,p.x,p.y); }
          else { touchSelected = null; ui.openFilm(id); }
          notify();
        } else { touchSelected = null; }
      }
      if (points.size === 1 && gesture) { gesture.last = Array.from(points.values())[0]; gesture.pair = null; }
      if (!points.size) gesture = null;
    }
    canvas.addEventListener('pointerup', e => end(e, false)); canvas.addEventListener('pointercancel', e => end(e, true));
    canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !points.size) hover(null, local(e)); });
    canvas.addEventListener('wheel', e => { e.preventDefault(); const p = local(e), delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? camera.viewH : 1); camera.zoomAt(Math.exp(-delta * 0.0015),p.x,p.y); changed(); }, { passive:false });
    function action(name) {
      const cx = camera.viewW/2, cy = camera.viewH/2, step = 80;
      if (name === 'zoom-in') camera.zoomAt(1.2,cx,cy); else if (name === 'zoom-out') camera.zoomAt(1/1.2,cx,cy);
      else if (name === 'reset') camera.reset(); else if (name === 'pan-n') camera.panBy(0,step); else if (name === 'pan-s') camera.panBy(0,-step); else if (name === 'pan-e') camera.panBy(-step,0); else if (name === 'pan-w') camera.panBy(step,0);
      else if (name === 'minimap') { if (state.minimap) state.minimap.toggle(); else if (Town.minimap.toggle) Town.minimap.toggle(); } else return;
      changed();
    }
    document.addEventListener('click', e => { const button = e.target.closest('[data-action]'); if (button) action(button.dataset.action); });
    document.addEventListener('keydown', e => {
      if (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const k = e.key.toLowerCase(), n = e.shiftKey ? 160 : 80;
      if (['arrowup','w','arrowdown','s','arrowleft','a','arrowright','d'].includes(k)) { e.preventDefault(); camera.panBy(k==='arrowleft'||k==='a'?n:k==='arrowright'||k==='d'?-n:0,k==='arrowup'||k==='w'?n:k==='arrowdown'||k==='s'?-n:0); changed(); return; }
      if (k==='+' || k==='=') action('zoom-in'); else if (k==='-' || k==='_') action('zoom-out'); else if (k==='0'||k==='home') action('reset'); else if (k==='m') action('minimap'); else if (k==='/') { e.preventDefault(); ui.focusSearch(); } else if (k==='escape') { ui.closeAll(); select(state,null); touchSelected=null; notify(); } else return;
      e.preventDefault();
    });
    function deepLink() { const id = location.hash.slice(1); if (!id.startsWith('film-')) return; const film = state.scene.films.get(id); if (film) flyToBuilding(state,film.buildingId); }
    window.addEventListener('hashchange', deepLink); deepLink();
  }
  Town.input = { attach, flyToBuilding };
}());
