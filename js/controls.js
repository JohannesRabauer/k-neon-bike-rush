/* controls.js - Keyboard + touch input */
(function (global) {
  'use strict';

  var KEYS = {
    'ArrowUp': 'gas', 'KeyW': 'gas',
    'ArrowDown': 'brake', 'KeyS': 'brake',
    'ArrowLeft': 'leanBack', 'KeyA': 'leanBack', 'KeyQ': 'leanBack',
    'ArrowRight': 'leanFwd', 'KeyD': 'leanFwd', 'KeyE': 'leanFwd',
    'Space': 'jump'
  };

  function Controls() {
    this.input = { gas: false, brake: false, jump: false, leanFwd: false, leanBack: false };
    this.active = false;       // true while riding: only then the keys belong to the bike
    this.onRestart = null;
    this.onPause = null;
    this.onBlur = null;
    this.onArrow = null;       // arrow keys in the menus
    this._bindKeyboard();
    this._bindTouchButtons();
  }

  Controls.prototype._bindKeyboard = function () {
    var self = this;
    global.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (self.active && KEYS[e.code]) {
        self.input[KEYS[e.code]] = true;
        e.preventDefault();
      } else if (!self.active && e.code.indexOf('Arrow') === 0) {
        if (self.onArrow) self.onArrow(e.code === 'ArrowUp' || e.code === 'ArrowLeft' ? -1 : 1);
        e.preventDefault();
      }
      if (e.repeat) return;
      if (e.code === 'KeyR' && self.onRestart) self.onRestart();
      if ((e.code === 'Escape' || e.code === 'KeyP') && self.onPause) self.onPause(e.code);
    });
    global.addEventListener('keyup', function (e) {
      if (KEYS[e.code]) self.input[KEYS[e.code]] = false;
    });
    // Safety: drop all inputs when window loses focus
    global.addEventListener('blur', function () { self.releaseAll(); if (self.onBlur) self.onBlur(); });
  };

  // The pressed buttons are worked out again from all fingers on every touch event:
  // a thumb can slide from one button to the next and nothing gets stuck.
  Controls.prototype._bindTouchButtons = function () {
    var self = this, box = document.getElementById('touch-controls');
    var btns = Array.prototype.slice.call(box.querySelectorAll('.touch-btn'));
    var sync = function (e) {
      if (e.cancelable) e.preventDefault();
      btns.forEach(function (btn) {
        var r = btn.getBoundingClientRect(), on = false, pad = 6;
        for (var i = 0; i < e.touches.length; i++) {
          var t = e.touches[i];
          if (t.clientX > r.left - pad && t.clientX < r.right + pad && t.clientY > r.top - pad && t.clientY < r.bottom + pad) on = true;
        }
        self.input[btn.getAttribute('data-control')] = on;
        btn.classList.toggle('on', on);
      });
    };
    ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(function (type) {
      box.addEventListener(type, sync, { passive: false });
    });
    // Mouse on a touch laptop
    btns.forEach(function (btn) {
      var set = function (on) { return function () { self.input[btn.getAttribute('data-control')] = on; }; };
      btn.addEventListener('mousedown', set(true));
      btn.addEventListener('mouseup', set(false));
      btn.addEventListener('mouseleave', set(false));
    });
  };

  Controls.prototype.releaseAll = function () {
    for (var k in this.input) this.input[k] = false;
    Array.prototype.forEach.call(document.querySelectorAll('.touch-btn.on'), function (b) { b.classList.remove('on'); });
  };

  Controls.prototype.showTouch = function (show) {
    document.getElementById('touch-controls').classList.toggle('hidden', !show);
  };

  Controls.prototype.isTouchDevice = function () {
    return ('ontouchstart' in global) || navigator.maxTouchPoints > 0;
  };

  global.Controls = Controls;
})(window);
