/* Study.iso — isometric projection + fixed camera (ported from portfolio/js/iso.js; CONTRACTS-v0.2 §2, §5).
   Pure: no DOM, no drawing. 2:1 isometric, tile 64x32. World px: wx = (gx - gy) * 32, wy = (gx + gy) * 16.
   frame(box) picks the largest scale that fits a box (whole number >= 1, otherwise a 1/64 step; kept for tests and
   tools). The defence view uses place(scale, cx, cy): a whole-number scale and a camera centre, so the pixel art is
   never drawn smoothed (see js/siege.js "camera"). */
(function () {
  'use strict';
  const Study = window.Study = window.Study || {};
  const TW = 64, TH = 32, HW = TW / 2, HH = TH / 2;

  const gridToWorld = (gx, gy) => ({ x: (gx - gy) * HW, y: (gx + gy) * HH });
  const worldToGrid = (wx, wy) => ({ x: (wx / HW + wy / HH) / 2, y: (wy / HH - wx / HW) / 2 });

  // Backing scale for a fit factor: whole numbers from 1 up (nearest-neighbour stays exact); below 1 a 1/64 step
  // (the atlas then draws pre-scaled, smoothed copies so the picture stays clean instead of dropping pixel columns).
  function snapScale(fit) {
    if (!(fit > 0)) return 1;
    return fit >= 1 ? Math.floor(fit) : Math.max(1 / 64, Math.floor(fit * 64) / 64);
  }

  class Camera {
    constructor() {
      this.cssW = 1; this.cssH = 1; this.dpr = 1; this.W = 1; this.H = 1;
      this.scale = 1;              // backing px per world px
      this.ox = 0; this.oy = 0;    // backing px of world (0, 0)
      this.box = null;             // world-px box being framed
      this.pad = 0.02;             // fraction of the view kept free on every side
    }
    setViewport(cssW, cssH, dpr) {
      this.cssW = Math.max(1, cssW); this.cssH = Math.max(1, cssH); this.dpr = dpr || 1;
      this.W = Math.max(1, Math.round(this.cssW * this.dpr)); this.H = Math.max(1, Math.round(this.cssH * this.dpr));
      this._fit();
    }
    // box = { minX, minY, maxX, maxY } in world px
    frame(box, pad) {
      this.box = box;
      if (pad != null) this.pad = pad;
      this._fit();
    }
    // Whole-number framing (the defence view): backing scale `scale` (an integer), world point (cx, cy) in the middle
    // of the viewport, offsets rounded to whole backing pixels so nearest-neighbour blits stay exact.
    place(scale, cx, cy, fractional = false) {
      this.box = null;
      this.scale = fractional ? scale : Math.max(1, Math.round(scale));
      this.cx = cx; this.cy = cy;
      this.ox = Math.round(this.W / 2 - cx * this.scale);
      this.oy = Math.round(this.H / 2 - cy * this.scale);
    }
    get zoom() { return this.scale / this.dpr; } // CSS px per world px
    _fit() {
      const b = this.box; if (!b) return;
      const bw = Math.max(1, b.maxX - b.minX), bh = Math.max(1, b.maxY - b.minY), k = 1 - 2 * this.pad;
      this.scale = snapScale(Math.min(this.W * k / bw, this.H * k / bh));
      this.ox = Math.round(this.W / 2 - (b.minX + b.maxX) / 2 * this.scale);
      this.oy = Math.round(this.H / 2 - (b.minY + b.maxY) / 2 * this.scale);
    }
    // Backing-pixel projection (whole pixels). heightPx lifts the point (world px).
    project(gx, gy, heightPx = 0) {
      return { x: Math.round((gx - gy) * HW * this.scale + this.ox), y: Math.round(((gx + gy) * HH - heightPx) * this.scale + this.oy) };
    }
    worldToScreen(wx, wy) { return { x: (wx * this.scale + this.ox) / this.dpr, y: (wy * this.scale + this.oy) / this.dpr }; } // CSS px
    screenToWorld(sx, sy) { return { x: (sx * this.dpr - this.ox) / this.scale, y: (sy * this.dpr - this.oy) / this.scale }; }
    screenToGrid(sx, sy) { const w = this.screenToWorld(sx, sy); return worldToGrid(w.x, w.y); }
  }

  // World-pixel bounding box of a gridW x gridH board.
  const boardBounds = (gridW, gridH) => ({ minX: -gridH * HW, maxX: gridW * HW, minY: 0, maxY: (gridW + gridH) * HH });

  Study.iso = { TW, TH, HW, HH, gridToWorld, worldToGrid, snapScale, Camera, boardBounds,
    tileToScreen: gridToWorld, screenToTile: worldToGrid };
}());
