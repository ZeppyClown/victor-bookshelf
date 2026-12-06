/* Town.atlas — loads the packed sprite atlas + manifest and draws sprites by id (BUILD_SPEC §6.3, CONTRACTS §3, §5).
   draw() puts the sprite's anchor on (sx, sy), in backing pixels, snapped to whole pixels. */
(function () {
  'use strict';
  const Town = window.Town = window.Town || {};

  function loadImage(src) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => { console.error('[atlas] could not load image ' + src); resolve(null); };
      img.src = src;
    });
  }

  async function load(manifest = window.ATLAS_MANIFEST, baseUrl = 'assets/atlas/') {
    if (!manifest) {
      try { manifest = await (await fetch(baseUrl + 'manifest.json')).json(); }
      catch (e) { console.error('[atlas] no manifest (window.ATLAS_MANIFEST missing and manifest.json not fetchable)', e); }
    }
    manifest = manifest || { sprites: {} };
    manifest.sprites = manifest.sprites || {};
    const src = manifest.atlas || '';
    const image = src ? await loadImage(/^([a-z][a-z0-9+.-]*:|\/)/i.test(src) ? src : baseUrl + src) : null;
    return makeAtlas(image, manifest);
  }

  function makeAtlas(image, manifest) {
    const sprites = manifest.sprites, warned = new Set();
    const get = id => sprites[id] || null;
    const frameAt = (sprite, tMs) =>
      sprite && sprite.frames > 1 && sprite.frameMs > 0 ? Math.floor(tMs / sprite.frameMs) % sprite.frames : 0;

    function placeholder(ctx, id, sx, sy, scale) {
      if (!warned.has(id)) { warned.add(id); console.error('[atlas] unknown sprite id: ' + id); }
      const w = Math.round(48 * scale), h = Math.round(48 * scale);
      const x = Math.round(sx - w / 2), y = Math.round(sy - h);
      ctx.save();
      ctx.fillStyle = 'rgba(255,0,255,0.75)'; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#000'; ctx.lineWidth = Math.max(1, scale); ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      ctx.fillStyle = '#000'; ctx.font = Math.max(8, Math.round(9 * scale)) + 'px monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(id).slice(0, 14), x + w / 2, y + h / 2, w - 2);
      ctx.restore();
    }

    function draw(ctx, id, sx, sy, scale = 1, frame = 0) {
      const s = sprites[id];
      if (!s || !image) { placeholder(ctx, id, sx, sy, scale); return false; }
      const f = s.frames > 1 ? frame % s.frames : 0;
      const ax = s.anchorX != null ? s.anchorX : s.w / 2, ay = s.anchorY != null ? s.anchorY : s.h;
      const dx = Math.round(sx - ax * scale), dy = Math.round(sy - ay * scale);
      ctx.drawImage(image, s.x + f * s.w, s.y, s.w, s.h, dx, dy, Math.round(s.w * scale), Math.round(s.h * scale));
      return true;
    }

    return { image, manifest, get, has: id => !!sprites[id], frameAt, draw };
  }

  Town.atlas = { load };
}());
