(function () {
  'use strict';
  var Town = window.Town = window.Town || {};
  // Audio is intentionally unavailable in v1; no autoplay or audio context.
  Town.audio = {init: function () {}, toggle: function () { return false; }, setEnabled: function () { return false; }};
}());
