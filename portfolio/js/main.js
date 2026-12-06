/* main.js — bootstrap and render loop (BUILD_SPEC §7.6, CONTRACTS §5 main.js).
   Creates the shared `state`, loads atlas + scene, wires optional modules (each guarded, so the page runs
   with any subset present), then redraws only when something changed. */
(function () {
  'use strict';
  const Town = window.Town = window.Town || {};
  const TICK_MS = 120;
  const TRAFFIC_TICK_MS = 40;
  const $ = sel => document.querySelector(sel);

  const computeDpr = lite => Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2);

  // Without Town.town the page still runs: an empty board of the data's size.
  const emptyScene = (data = {}, meta = data.meta || {}) => ({ meta, gridW: meta.gridW || 40, gridH: meta.gridH || 40, data,
    films: new Map(), buildings: new Map(), streets: [], drawables: [], walkers: [], vehicles: [], errors: ['Town.town missing'] });

  async function boot() {
    const canvas = $('#town-canvas, #town, canvas[data-town]');
    if (!canvas || !Town.iso || !Town.atlas || !Town.renderer) { console.error('[main] missing town canvas or engine modules'); return; }
    const overlay = $('#town-overlay, #overlay, canvas[data-overlay]'); // optional: renderer skips the overlay without it
    if (overlay) overlay.style.pointerEvents = 'none';

    const mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    const lite = window.innerWidth < 600;
    const state = Town.state = {
      camera: null, scene: null, atlas: null, renderer: null, minimap: null,
      hover: null, selected: null, dusk: false,
      reducedMotion: !!(mq && mq.matches), lite, dpr: computeDpr(lite),
      dirty: true, overlayDirty: true, now: performance.now()
    };

    state.atlas = await Town.atlas.load();
    state.scene = Town.town ? await Town.town.load(state.atlas) : emptyScene(window.TOWN_DATA);
    const scene = state.scene;
    const camera = state.camera = new Town.iso.Camera({ bounds: Town.iso.boardBounds(scene.gridW || 40, scene.gridH || 40) });
    camera.reducedMotion = state.reducedMotion;
    const renderer = state.renderer = Town.renderer.create({ canvas, overlay, atlas: state.atlas, state });
    renderer.resize();
    const b = camera.bounds;
    camera.flyTo((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, 1, { instant: true });

    if (mq && mq.addEventListener) mq.addEventListener('change', e => { state.reducedMotion = camera.reducedMotion = e.matches; });

    // Fly to a building (Town.input's version if present, else a centred eased flight).
    function flyToBuilding(buildingId) {
      if (Town.input && Town.input.flyToBuilding) return Town.input.flyToBuilding(state, buildingId);
      const d = scene.drawables.find(x => x.buildingId === buildingId);
      if (!d) return;
      const w = Town.iso.gridToWorld(d.gridX + (d.footprintW || 1) / 2, d.gridY + (d.footprintH || 1) / 2);
      camera.flyTo(w.x, w.y - 48, Math.max(camera.target.zoom, 1.25));
    }
    Town.flyToBuilding = flyToBuilding;

    const guard = (name, fn) => { try { fn(); } catch (e) { console.error('[main] ' + name + ' failed', e); } };
    if (Town.fx) guard('fx.init', () => {
      Town.fx.init(state);
      if (Town.fx.draw) renderer.onLayer('effects', Town.fx.draw);
      if (Town.fx.drawLighting) renderer.onLayer('lighting', Town.fx.drawLighting);
    });
    if (Town.audio && Town.audio.init) guard('audio.init', () => Town.audio.init(state));
    if (Town.ui) guard('ui.init', () => Town.ui.init(state, {
      flyTo: flyToBuilding,
      open: id => Town.ui.openFilm && Town.ui.openFilm(id)
    }));
    let minimap = null;
    const mmHost = $('#minimap, [data-minimap]');
    if (Town.minimap && mmHost) guard('minimap.create', () => {
      minimap = state.minimap = Town.minimap.create(state, mmHost, id => {
        flyToBuilding(id); if (Town.ui && Town.ui.select) Town.ui.select(id); state.dirty = true;
      });
    });
    if (Town.input) guard('input.attach', () => Town.input.attach(state, {
      canvas, ui: Town.ui, renderer,
      onChange() { state.overlayDirty = true; }
    }));

    // Debounced resize; camera state survives (BUILD_SPEC §13).
    let resizeTimer = 0;
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        state.lite = window.innerWidth < 600; state.dpr = computeDpr(state.lite);
        renderer.resize(); state.dirty = state.overlayDirty = true;
        if (minimap) guard('minimap.draw', minimap.draw);
      }, 150);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    // rAF loop: redraw only when dirty (camera moved, animation tick, state change).
    let last = performance.now(), lastTick = last, lastTraffic = last, fpsT = last, frames = 0, lastSel = state.selected;
    function frame(t) {
      requestAnimationFrame(frame); // first, so an exception below cannot stop the loop
      const dt = Math.min(100, t - last); last = t; state.now = t;
      const moved = camera.update(dt);
      if (moved) state.dirty = true;
      if (t - lastTick >= TICK_MS) {
        lastTick = t - ((t - lastTick) % TICK_MS);
        if (!state.reducedMotion && renderer.animationChanged(t)) state.dirty = true;
      }
      if (Town.fx && Town.fx.tick && t - lastTraffic >= TRAFFIC_TICK_MS) {
        lastTraffic = t - ((t - lastTraffic) % TRAFFIC_TICK_MS);
        guard('fx.tick', () => { if (Town.fx.tick(lastTraffic)) state.dirty = true; });
      }
      if (state.dirty) {
        state.dirty = false; state.overlayDirty = true;
        renderer.render(state.scene, camera);
      }
      if (state.overlayDirty) { state.overlayDirty = false; renderer.renderOverlay(state.scene, camera); }
      if (minimap && (moved || lastSel !== state.selected)) { lastSel = state.selected; guard('minimap.draw', minimap.draw); }
      frames++;
      if (t - fpsT >= 500) { renderer.stats.fps = Math.round(frames * 1000 / (t - fpsT)); frames = 0; fpsT = t; }
    }
    requestAnimationFrame(frame);
    if (minimap) guard('minimap.draw', minimap.draw);
  }

  const start = () => boot().catch(e => console.error('[main] boot failed', e));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}());
