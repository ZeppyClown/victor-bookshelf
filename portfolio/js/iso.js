/* Town.iso — projection maths and camera (BUILD_SPEC §7.1, §7.5; CONTRACTS §2, §5).
   Pure: no DOM, no drawing. World px: wx = (gx - gy) * 32, wy = (gx + gy) * 16. */
(function () {
  'use strict';
  const Town = window.Town = window.Town || {};
  const TW = 64, TH = 32, HW = TW / 2, HH = TH / 2;

  const gridToWorld = (gx, gy) => ({ x: (gx - gy) * HW, y: (gx + gy) * HH });
  const worldToGrid = (wx, wy) => ({ x: (wx / HW + wy / HH) / 2, y: (wy / HH - wx / HW) / 2 });
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const EASE = 0.15; // fraction of the remaining distance covered per 16 ms

  class Camera {
    constructor({ minZoom = 0.5, maxZoom = 2, bounds = { minX: -640, minY: 0, maxX: 640, maxY: 640 } } = {}) {
      this.minZoom = minZoom; this.maxZoom = maxZoom; this.bounds = bounds;
      this.viewW = 800; this.viewH = 600; this.dpr = 1;
      this.reducedMotion = false;
      this.x = (bounds.minX + bounds.maxX) / 2; this.y = (bounds.minY + bounds.maxY) / 2; this.zoom = 1;
      this.target = { x: this.x, y: this.y, zoom: 1 };
      this.flying = false;
    }
    setViewport(cssW, cssH, dpr) {
      this.viewW = cssW; this.viewH = cssH; this.dpr = dpr || 1;
      this._clampTarget();
    }
    setBounds(bounds) { this.bounds = bounds; this._clampTarget(); }
    worldToScreen(wx, wy) {
      return { x: (wx - this.x) * this.zoom + this.viewW / 2, y: (wy - this.y) * this.zoom + this.viewH / 2 };
    }
    screenToWorld(sx, sy) {
      return { x: (sx - this.viewW / 2) / this.zoom + this.x, y: (sy - this.viewH / 2) / this.zoom + this.y };
    }
    screenToGrid(sx, sy) { const w = this.screenToWorld(sx, sy); return worldToGrid(w.x, w.y); }
    panBy(dxCss, dyCss) {
      this._cancelFlight();
      const t = this.target;
      t.x -= dxCss / t.zoom; t.y -= dyCss / t.zoom;
      this._clampTarget();
    }
    // Keeps the world point under the pointer fixed (relative to the target view).
    zoomAt(factor, sxCss = this.viewW / 2, syCss = this.viewH / 2) {
      this._cancelFlight();
      const t = this.target;
      const z = this._roundZoom(clamp(t.zoom * factor, this.minZoom, this.maxZoom));
      const ox = sxCss - this.viewW / 2, oy = syCss - this.viewH / 2;
      const wx = t.x + ox / t.zoom, wy = t.y + oy / t.zoom; // world point under the pointer
      t.zoom = z; t.x = wx - ox / z; t.y = wy - oy / z;
      this._clampTarget();
    }
    flyTo(wx, wy, zoom = this.target.zoom, { instant = false } = {}) {
      const t = this.target;
      t.x = wx; t.y = wy; t.zoom = this._roundZoom(clamp(zoom, this.minZoom, this.maxZoom));
      this._clampTarget();
      this.flying = !instant;
      if (instant) this._jump();
    }
    // Overview: whole town in view (zoom limited to [minZoom, 1]), centred on the bounds.
    reset({ instant = false } = {}) {
      const b = this.bounds, pad = 0.92;
      const fit = Math.min(this.viewW * pad / Math.max(1, b.maxX - b.minX), this.viewH * pad / Math.max(1, b.maxY - b.minY));
      this.flyTo((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, Math.min(1, fit), { instant });
    }
    // Eases toward the target; returns true if the camera moved.
    update(dtMs = 16) {
      const t = this.target;
      if (this.x === t.x && this.y === t.y && this.zoom === t.zoom) { this.flying = false; return false; }
      if (this.reducedMotion) { this._jump(); return true; }
      const k = 1 - Math.pow(1 - EASE, Math.max(0, dtMs) / 16);
      this.x += (t.x - this.x) * k; this.y += (t.y - this.y) * k; this.zoom += (t.zoom - this.zoom) * k;
      // Settle exactly on the target once the remaining motion is below a backing pixel.
      if (Math.abs(t.x - this.x) * this.zoom < 0.25 && Math.abs(t.y - this.y) * this.zoom < 0.25 &&
          Math.abs(t.zoom - this.zoom) < 0.001) this._jump();
      return true;
    }
    // A pan/zoom during a flight stops it where it is, then applies on top of the current view.
    _cancelFlight() {
      if (this.flying) Object.assign(this.target, { x: this.x, y: this.y, zoom: this._roundZoom(this.zoom) });
      this.flying = false;
    }
    _jump() { const t = this.target; this.x = t.x; this.y = t.y; this.zoom = t.zoom; this.flying = false; }
    // Snap near-integer zoom (e.g. 1.1 / 1.1) so zoom 1 lands exactly on 1 and pixels stay crisp.
    _roundZoom(z) { return Math.round(z * 1000) / 1000; }
    // The view centre stays over the town's bounding box, so the town can never leave the screen.
    _clampTarget() {
      const b = this.bounds, t = this.target;
      t.x = clamp(t.x, b.minX, b.maxX); t.y = clamp(t.y, b.minY, b.maxY);
    }
  }

  // World-pixel bounding box of a gridW x gridH board.
  const boardBounds = (gridW, gridH) => ({ minX: -gridH * HW, maxX: gridW * HW, minY: 0, maxY: (gridW + gridH) * HH });

  Town.iso = { TW, TH, gridToWorld, worldToGrid, Camera, boardBounds,
    // BUILD_SPEC §18 names; aliases of the world functions (origin = camera transform).
    tileToScreen: gridToWorld, screenToTile: worldToGrid };
}());
