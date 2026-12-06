(function () {
  'use strict';
  const base = new URL('../assets/atlas/', document.currentScript.src).href;
  const Study = window.Study = window.Study || {}, entries = {}, images = {}, warned = new Set();
  let loading;
  function load() {
    if (loading) return loading;
    loading = Promise.all(['WORLD', 'ROBOTS'].map(name => {
      const manifest = window['STUDY_ATLAS_' + name];
      if (!manifest) return Promise.resolve();
      const img = new Image(); images[name] = img;
      Object.keys(manifest.sprites || {}).forEach(id => { entries[id] = { sprite: manifest.sprites[id], img }; });
      return new Promise(resolve => { img.onload = resolve; img.onerror = resolve; img.src = base + manifest.image; });
    }));
    return loading;
  }
  function draw(ctx, id, x, y, frame, flip) {
    const entry = entries[id];
    if (!entry) {
      if (!warned.has(id)) { console.warn('Unknown atlas sprite:', id); warned.add(id); }
      ctx.fillStyle = '#f0f'; ctx.fillRect(Math.round(x)-4, Math.round(y)-8, 8, 8); return;
    }
    const s = entry.sprite, n = Math.max(1, s.frames || 1), f = ((frame || 0) % n + n) % n;
    if (!entry.img.complete || !entry.img.naturalWidth) return;
    ctx.save(); ctx.translate(Math.round(x), Math.round(y)); if (flip) ctx.scale(-1, 1);
    ctx.drawImage(entry.img, s.x + Math.floor(f) * s.w, s.y, s.w, s.h, -(s.ax ?? s.w/2), -(s.ay ?? s.h), s.w, s.h); ctx.restore();
  }
  Study.atlas = { load, draw, has: id => !!entries[id], sprite: id => (entries[id] ? entries[id].sprite : null), frameAt: (id,t) => { const s = entries[id]?.sprite; return s ? Math.floor(t / (s.frameMs || 120)) % (s.frames || 1) : 0; } };
}());
