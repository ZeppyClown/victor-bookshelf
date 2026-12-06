/* Pixel-art canvas and hand-inked SVG health bars.
   Study.hpbar = { draw(ctx, x, y, w, frac, opts), html(frac, opts) }
   draw opts: scale (whole number), hideFull (default true: nothing drawn at full health), mini (6*scale px tall
   compact bar for small zooms instead of the 10*scale px Hollow Creek frame), fallback (rects only). */
(function () {
  'use strict';

  var Study = window.Study = window.Study || {};

  // Resolve assets/ui/hp/ relative to where hpbar.js was loaded from (works from index.html and tests/*.html)
  var baseDir = 'assets/ui/hp/';
  if (typeof document !== 'undefined' && document.currentScript) {
    var scriptSrc = document.currentScript.getAttribute('src') || '';
    if (scriptSrc) {
      baseDir = scriptSrc.replace(/(?:^|\/)js\/hpbar\.js(?:\?.*)?$/, function (m) {
        return (m.charAt(0) === '/' ? '/' : '') + 'assets/ui/hp/';
      });
      if (baseDir === scriptSrc) {
        baseDir = 'assets/ui/hp/';
      }
    }
  }

  var ASSETS = {
    frame: 'frame.png',
    green: 'fill_green.png',
    amber: 'fill_amber.png',
    red: 'fill_red.png'
  };

  var imgs = {};
  var readyCallbacks = [];
  var uidCounter = 0;

  var PALETTE = {
    green: { hi: '#b4dc70', mid: '#7ab040', lo: '#4a7a2a', wash: '#88b84e', ink: '#385c1f' },
    amber: { hi: '#f4dc80', mid: '#e0bc4a', lo: '#b08a2a', wash: '#e4b343', ink: '#855814' },
    red:   { hi: '#f07a5a', mid: '#d8443a', lo: '#a0242a', wash: '#dc5347', ink: '#781d18' }
  };

  function allLoaded() {
    return !!(
      imgs.frame && imgs.frame.complete && imgs.frame.naturalWidth > 0 &&
      imgs.green && imgs.green.complete && imgs.green.naturalWidth > 0 &&
      imgs.amber && imgs.amber.complete && imgs.amber.naturalWidth > 0 &&
      imgs.red && imgs.red.complete && imgs.red.naturalWidth > 0
    );
  }

  function notifyReady() {
    if (!allLoaded() || !readyCallbacks.length) return;
    var cbs = readyCallbacks.splice(0, readyCallbacks.length);
    for (var i = 0; i < cbs.length; i++) {
      try { cbs[i](); } catch (_) {}
    }
  }

  if (typeof Image !== 'undefined') {
    Object.keys(ASSETS).forEach(function (key) {
      var im = new Image();
      im.onload = notifyReady;
      im.src = baseDir + ASSETS[key];
      imgs[key] = im;
    });
  }

  function clampFrac(frac) {
    if (typeof frac !== 'number' || isNaN(frac)) return 0;
    return Math.max(0, Math.min(1, frac));
  }

  function tierFor(f) {
    if (f > 0.5) return 'green';
    if (f >= 0.25) return 'amber';
    return 'red';
  }

  function escAttr(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function draw(ctx, x, y, w, frac, opts) {
    if (!ctx) return;
    opts = opts || {};
    var f = clampFrac(frac);
    var hideFull = opts.hideFull !== false;
    if (hideFull && f >= 1) return;

    var sc = Math.max(1, Math.round(opts.scale || 1));
    if (opts.mini) { drawMini(ctx, x, y, w, f, sc); return; }
    var totalW = Math.max(6 * sc, Math.round(w || (64 * sc)));
    var totalH = 10 * sc;
    var capW = 2 * sc;
    var innerW = totalW - capW * 2;
    var left = Math.round(x - totalW / 2);
    var top = Math.round(y);
    var tier = tierFor(f);
    var pal = PALETTE[tier];

    ctx.imageSmoothingEnabled = false;

    var fillW = f > 0 ? Math.round(innerW * f) : 0;
    if (f > 0 && fillW < sc && innerW >= sc) fillW = sc;

    if (!opts.fallback && allLoaded()) {
      var frameImg = imgs.frame;
      var fillImg = imgs[tier];
      // 3-slice frame so 2px left/right borders stay crisp at any width
      ctx.drawImage(frameImg, 0, 0, 2, 10, left, top, capW, totalH);
      if (innerW > 0) {
        ctx.drawImage(frameImg, 2, 0, 60, 10, left + capW, top, innerW, totalH);
      }
      ctx.drawImage(frameImg, 62, 0, 2, 10, left + totalW - capW, top, capW, totalH);

      if (fillW > 0) {
        ctx.drawImage(fillImg, 0, 0, 60, 6, left + capW, top + 2 * sc, fillW, 6 * sc);
      }
      return;
    }

    // fillRect fallback matching Hollow Creek frame + 3-band pixel fill
    ctx.fillStyle = '#16121a';
    ctx.fillRect(left, top, totalW, totalH);

    ctx.fillStyle = '#77737e';
    ctx.fillRect(left + sc, top + sc, totalW - 2 * sc, sc);

    ctx.fillStyle = '#55525d';
    ctx.fillRect(left + sc, top + 2 * sc, totalW - 2 * sc, 7 * sc);

    ctx.fillStyle = '#24232b';
    ctx.fillRect(left + capW, top + 2 * sc, innerW, 6 * sc);

    if (fillW > 0) {
      var fx = left + capW;
      var fy = top + 2 * sc;
      ctx.fillStyle = pal.hi;
      ctx.fillRect(fx, fy, fillW, sc);
      ctx.fillStyle = pal.mid;
      ctx.fillRect(fx, fy + sc, fillW, 3 * sc);
      ctx.fillStyle = pal.lo;
      ctx.fillRect(fx, fy + 4 * sc, fillW, 2 * sc);
    }
  }

  // Compact bar for small zooms: 6*sc tall (1 px dark rim, 4 px fill in three bands), plain rects so it stays crisp.
  function drawMini(ctx, x, y, w, f, sc) {
    var totalW = Math.max(8 * sc, Math.round(w || (24 * sc))), totalH = 6 * sc;
    var left = Math.round(x - totalW / 2), top = Math.round(y);
    var innerW = totalW - 2 * sc, pal = PALETTE[tierFor(f)];
    var fillW = f > 0 ? Math.max(sc, Math.round(innerW * f)) : 0;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#16121a'; ctx.fillRect(left, top, totalW, totalH);
    ctx.fillStyle = '#24232b'; ctx.fillRect(left + sc, top + sc, innerW, 4 * sc);
    if (fillW > 0) {
      ctx.fillStyle = pal.hi; ctx.fillRect(left + sc, top + sc, fillW, sc);
      ctx.fillStyle = pal.mid; ctx.fillRect(left + sc, top + 2 * sc, fillW, 2 * sc);
      ctx.fillStyle = pal.lo; ctx.fillRect(left + sc, top + 4 * sc, fillW, sc);
    }
  }

  function wobblyBoxPath(x0, y0, x1, y1) {
    var mx = (x0 + x1) * 0.5;
    var q1 = x0 + (x1 - x0) * 0.27;
    var q3 = x0 + (x1 - x0) * 0.74;
    var my = (y0 + y1) * 0.5;
    return [
      'M', (x0 + 0.3).toFixed(2), (y0 + 0.4).toFixed(2),
      'Q', q1.toFixed(2), (y0 - 0.5).toFixed(2), mx.toFixed(2), (y0 + 0.25).toFixed(2),
      'Q', q3.toFixed(2), (y0 + 0.65).toFixed(2), (x1 - 0.2).toFixed(2), (y0 + 0.15).toFixed(2),
      'Q', (x1 + 0.45).toFixed(2), my.toFixed(2), (x1 - 0.3).toFixed(2), (y1 - 0.25).toFixed(2),
      'Q', q3.toFixed(2), (y1 + 0.5).toFixed(2), mx.toFixed(2), (y1 - 0.2).toFixed(2),
      'Q', q1.toFixed(2), (y1 - 0.55).toFixed(2), (x0 + 0.2).toFixed(2), (y1 - 0.1).toFixed(2),
      'Q', (x0 - 0.45).toFixed(2), my.toFixed(2), (x0 + 0.3).toFixed(2), (y0 + 0.4).toFixed(2),
      'Z'
    ].join(' ');
  }

  function html(frac, opts) {
    opts = opts || {};
    var f = clampFrac(frac);
    var pct = Math.round(f * 100);
    var tier = tierFor(f);
    var pal = PALETTE[tier];
    var w = Math.max(24, Math.round(opts.width || 68));
    var h = Math.max(8, Math.round(opts.height || 13));
    var label = escAttr(opts.label || ('Health ' + pct + '%'));

    if (opts.style === 'ink') {
      var id = 'hp-ink-' + (++uidCounter);
      var pad = 1.6;
      var innerW = Math.max(4, w - pad * 2);
      var innerH = Math.max(4, h - pad * 2);
      var fillW = f > 0 ? Math.max(2, +(innerW * f).toFixed(2)) : 0;
      var outline = wobblyBoxPath(pad, pad, w - pad, h - pad);

      var fillMarkup = '';
      if (fillW > 0) {
        fillMarkup =
          '<g clip-path="url(#' + id + '-clip)">' +
            '<rect x="' + pad + '" y="' + pad + '" width="' + fillW + '" height="' + innerH + '" fill="' + pal.wash + '" fill-opacity="0.72"/>' +
            '<rect x="' + pad + '" y="' + pad + '" width="' + fillW + '" height="' + innerH + '" fill="url(#' + id + '-hatch)"/>' +
          '</g>';
      }

      return (
        '<svg xmlns="http://www.w3.org/2000/svg" class="hpbar hpbar-ink" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + label + '">' +
          '<defs>' +
            '<clipPath id="' + id + '-clip"><path d="' + outline + '"/></clipPath>' +
            '<pattern id="' + id + '-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">' +
              '<path d="M 0 0 L 0 5 M 2.5 0 L 2.5 5" stroke="' + pal.ink + '" stroke-width="1.05" stroke-opacity="0.78" stroke-linecap="round"/>' +
            '</pattern>' +
          '</defs>' +
          '<path d="' + outline + '" fill="#f4ebd4" stroke="none"/>' +
          fillMarkup +
          '<path d="' + outline + '" fill="none" stroke="#3a2a26" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/>' +
        '</svg>'
      );
    }

    // Pixel-style inline SVG bar
    var pw = Math.max(8, Math.round(opts.width || 64));
    var ph = Math.max(6, Math.round(opts.height || 10));
    var pInnerW = pw - 4;
    var pInnerH = ph - 4;
    var pFillW = f > 0 ? Math.max(1, Math.round(pInnerW * f)) : 0;
    var hiH = Math.max(1, Math.floor(pInnerH / 6));
    var loH = Math.max(1, Math.floor(pInnerH / 3));
    var midH = Math.max(1, pInnerH - hiH - loH);

    var pFill = '';
    if (pFillW > 0) {
      pFill =
        '<rect x="2" y="2" width="' + pFillW + '" height="' + hiH + '" fill="' + pal.hi + '"/>' +
        '<rect x="2" y="' + (2 + hiH) + '" width="' + pFillW + '" height="' + midH + '" fill="' + pal.mid + '"/>' +
        '<rect x="2" y="' + (2 + hiH + midH) + '" width="' + pFillW + '" height="' + loH + '" fill="' + pal.lo + '"/>';
    }

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" class="hpbar hpbar-pixel" width="' + pw + '" height="' + ph + '" viewBox="0 0 ' + pw + ' ' + ph + '" shape-rendering="crispEdges" role="img" aria-label="' + label + '">' +
        '<rect x="0" y="0" width="' + pw + '" height="' + ph + '" fill="#16121a"/>' +
        '<rect x="1" y="1" width="' + (pw - 2) + '" height="1" fill="#77737e"/>' +
        '<rect x="1" y="2" width="' + (pw - 2) + '" height="' + (ph - 3) + '" fill="#55525d"/>' +
        '<rect x="2" y="2" width="' + pInnerW + '" height="' + pInnerH + '" fill="#24232b"/>' +
        pFill +
      '</svg>'
    );
  }

  function whenReady(cb) {
    if (typeof cb !== 'function') return;
    if (allLoaded()) {
      cb();
    } else {
      readyCallbacks.push(cb);
    }
  }

  Study.hpbar = {
    draw: draw,
    html: html,
    whenReady: whenReady
  };
})();
