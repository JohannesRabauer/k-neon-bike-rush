/* ui.js - Menus, garage, level select, pause, results and the in-game display (HTML over the canvas) */
(function (global) {
  'use strict';

  var ICON = {
    coin: '<svg class="ic" viewBox="0 0 20 20"><circle cx="10" cy="10" r="9" fill="#ffd83d"/><circle cx="10" cy="10" r="6.3" fill="none" stroke="#b87900" stroke-width="1.3"/><path d="M10 6.6 13.4 10 10 13.4 6.6 10Z" fill="#b87900"/></svg>',
    gem: '<svg class="ic gem" viewBox="0 0 20 20"><path d="M10 1 17 7.5 10 19 3 7.5Z"/></svg>',
    star: '<svg class="ic star" viewBox="0 0 24 24"><path d="m12 1.8 3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3 1.700 9.300l7.200-.9Z"/></svg>',
    lock: '<svg class="ic lock" viewBox="0 0 24 24"><path d="M7 10V7.500a5 5 0 0 1 10 0V10" fill="none" stroke="currentColor" stroke-width="2.400"/><rect x="4.500" y="10" width="15" height="11" rx="2.500" fill="currentColor"/></svg>',
    flag: '<svg class="ic" viewBox="0 0 24 24"><path d="M5 22V3h14l-3 5 3 5H7v9Z" fill="currentColor"/></svg>',
    clock: '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="13" r="8.500" fill="none" stroke="currentColor" stroke-width="2.400"/><path d="M12 8.500V13l3 2M9.500 2h5" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/></svg>'
  };
  var LABELS = { acceleration: 'ACCELERATION', topSpeed: 'TOP SPEED', braking: 'BRAKING', jump: 'JUMP', grip: 'GRIP' };

  function UI() {
    this.root = document.getElementById('ui');
    this.onAction = null;      // function(action, data)
    this.garageIndex = Save.getSelectedBike();
    this.world = 0;
    this.hud = {};
    ['hud', 'hud-name', 'hud-goals', 'hud-time', 'hud-bar', 'hud-speed', 'hud-combo', 'hud-hint'].forEach(function (id) {
      this.hud[id.replace('hud-', '')] = document.getElementById(id);
    }, this);
    this.hud.fill = this.hud.bar.firstElementChild;
    this.shown = {};
    var self = this;
    this.root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-action]');
      if (b && self.onAction) self.onAction(b.getAttribute('data-action'), b.getAttribute('data-value'));
    });
  }

  function btn(action, label, cls, value) {
    return '<button class="btn ' + (cls || '') + '" data-action="' + action + '"' + (value !== undefined ? ' data-value="' + value + '"' : '') + '>' + label + '</button>';
  }
  function coins(n) { return '<span class="coins">' + ICON.coin + n + '</span>'; }
  function header(title, back) {
    return '<header>' + btn(back || 'menu', '\u2039 BACK', 'small blue') + '<h2>' + title + '</h2>' + coins(Save.getCoins()) + '</header>';
  }
  function toggles() {
    var s = Save.getSettings();
    return '<div class="toggles">' + ['sound', 'music'].map(function (k) {
      return '<button class="btn small ' + (s[k] ? 'green' : 'off') + '" data-action="toggle" data-value="' + k + '" aria-pressed="' + s[k] + '">' + k.toUpperCase() + (s[k] ? ' ON' : ' OFF') + '</button>';
    }).join('') + '</div>';
  }

  UI.prototype._show = function (cls, html, focus) {
    this.root.className = cls;
    this.root.innerHTML = html;
    var f = focus && this.root.querySelector(focus);
    if (f) f.focus({ preventScroll: true });
  };

  UI.prototype.hide = function () { this._show('', ''); };

  // Arrow keys walk through the buttons of the open screen
  UI.prototype.moveFocus = function (dir) {
    var all = Array.prototype.slice.call(this.root.querySelectorAll('button:not(:disabled)'));
    if (!all.length) return;
    var i = all.indexOf(document.activeElement);
    all[i < 0 ? 0 : (i + dir + all.length) % all.length].focus();
  };

  UI.prototype.menu = function () {
    var next = Save.nextLevel(), done = Save.countCompleted();
    this._show('menu',
      '<div class="top">' + coins(Save.getCoins()) + '</div>' +
      '<h1><span>NEON BIKE</span><span>RUSH</span></h1>' +
      '<div class="stack">' + btn('play', '\u25B6 PLAY <small>LEVEL ' + next + '</small>', 'green big') +
      '<div class="row">' + btn('garage', 'GARAGE', 'cyan') + btn('levels', 'LEVELS', 'purple') + '</div>' + toggles() + '</div>' +
      '<p class="note">' + done + ' / 100 LEVELS \u00B7 ' + Save.countStars() + ' / 300 STARS</p>' +
      '<p class="keys">\u2191 gas \u00B7 \u2193 brake \u00B7 \u2190 \u2192 lean \u00B7 Space jump \u00B7 R restart \u00B7 P pause</p>', '.big');
  };

  // Garage and upgrade shop in one screen
  UI.prototype.garage = function (focus) {
    var i = this.garageIndex, def = Bikes.get(i), up = Save.getUpgrades(i), stats = Bikes.effectiveStats(i);
    var selected = Save.getSelectedBike() === i, money = Save.getCoins();
    var rows = Bikes.STAT_KEYS.map(function (k) {
      var cost = Bikes.upgradeCost(up[k]), fill = Math.max(4, Math.min(100, (stats[k] - 0.7) / 1.4 * 100));
      var b = cost === null ? '<button class="btn small green" disabled>MAX</button>' :
        '<button class="btn small yellow buy" data-action="buyUpgrade" data-value="' + k + '" aria-label="Upgrade ' + LABELS[k] + ' for ' + cost + ' coins"' + (money < cost ? ' disabled' : '') + '>' + ICON.coin + cost + '</button>';
      return '<div class="stat"><div><label>' + LABELS[k] + ' <em>' + '\u25CF'.repeat(up[k]) + '<s>' + '\u25CF'.repeat(Bikes.MAX_UPGRADE - up[k]) + '</s></em></label><div class="meter"><i style="width:' + fill + '%;background:' + def.color + '"></i></div></div>' + b + '</div>';
    }).join('');
    this._show('garage', header('GARAGE') +
      '<div class="cols"><div class="bikecol"><div class="stage">' + btn('garagePrev', '\u2039', 'arrow') + '<canvas id="preview" width="560" height="340"></canvas>' + btn('garageNext', '\u203A', 'arrow') + '</div>' +
      '<h3 style="color:' + def.color + '">' + def.name + '</h3><p>' + def.desc + '</p>' +
      btn('selectBike', selected ? '\u2713 SELECTED' : 'SELECT', selected ? 'green' : 'cyan') + '</div>' +
      '<div class="stats">' + rows + '</div></div>', focus || '[data-action=selectBike]');
  };

  UI.prototype.drawPreview = function (time) {
    var c = document.getElementById('preview');
    if (!c) return;
    var g = c.getContext('2d'), bob = Math.sin(time * 0.012) * 0.7, spin = time * 0.006;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.setTransform(3.3, 0, 0, 3.3, 280, 190);
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.beginPath(); g.ellipse(0, 43, 56, 4, 0, 0, 7); g.fill();
    Bikes.draw(g, this.garageIndex, { rearTravel: 24 - bob, frontTravel: 24 + bob * 0.5, rearAngle: spin, frontAngle: spin, throttle: 1, time: time, lean: Math.sin(time * 0.0013) * 0.5 });
  };

  UI.prototype.levels = function (focus) {
    var w = this.world, theme = Themes.get(w), html = '', stars = 0;
    for (var id = w * 10 + 1; id <= w * 10 + 10; id++) {
      var open = Save.isLevelUnlocked(id), r = Save.getLevelResult(id), n = r ? r.stars : 0;
      stars += n;
      html += open ?
        '<button class="tile' + (r ? ' done' : ' next') + '" data-action="startLevel" data-value="' + id + '" aria-label="Level ' + id + ', ' + n + ' stars"><b>' + id + '</b><span>' + ICON.star.repeat(n) + '<s>' + ICON.star.repeat(3 - n) + '</s></span></button>' :
        '<button class="tile" disabled aria-label="Level ' + id + ', locked">' + ICON.lock + '</button>';
    }
    this._show('levels', header('SELECT LEVEL') +
      '<div class="world" style="--c:' + theme.color + '">' +
      '<div class="worldhead">' + btn('worldPrev', '\u2039', 'arrow') + '<div><small>WORLD ' + (w + 1) + ' OF 10 \u00B7 ' + stars + ' / 30 STARS</small><h3>' + theme.name + '</h3><p>' + (theme.note || 'Levels ' + (w * 10 + 1) + ' to ' + (w * 10 + 10)) + '</p></div>' + btn('worldNext', '\u203A', 'arrow') + '</div>' +
      '<div class="grid">' + html + '</div></div>', focus || '.tile.next, .tile.done');
  };

  UI.prototype.pause = function (name) {
    this._show('panel', '<div class="card"><h2>PAUSED</h2><p>' + name + '</p>' + btn('resume', '\u25B6 RESUME', 'green big') +
      '<div class="row">' + btn('retryLevel', 'RESTART', 'cyan') + btn('levels', 'LEVELS', 'purple') + '</div>' + toggles() + '</div>', '.big');
  };

  UI.prototype.results = function (res) {
    var G = Levels.GOAL, l = res.level;
    var goal = function (bit, icon, text, value) {
      var now = res.run & bit, had = res.goals & bit;
      return '<li class="' + (had ? 'got' : '') + (res.newGoals & bit ? ' new' : '') + '">' + ICON.star + '<span>' + icon + text + '</span><b>' + (value || '') + (now || !had ? '' : ' <small>earned before</small>') + '</b></li>';
    };
    var last = l.id >= 100;
    this._show('panel', '<div class="card result"><h2>LEVEL COMPLETE</h2><p>' + l.name + (res.best ? ' \u00B7 <em>NEW BEST TIME</em>' : '') + '</p><ul>' +
      goal(G.FINISH, ICON.flag, 'Reach the finish') +
      goal(G.TIME, ICON.clock, 'Under ' + l.targetTime + ' s', Renderer.fmtTime(res.time)) +
      goal(G.GEMS, ICON.gem, 'Collect 3 gems', res.gems + ' / 3') + '</ul>' +
      '<div class="loot">' + coins('+' + (res.reward + res.coins)) + '<small>' + res.reward + (res.firstTime ? ' first finish' : ' replay') + ' \u00B7 ' + res.pickup + ' coins \u00B7 ' + res.tricks + ' tricks</small></div>' +
      (last ? btn('retryLevel', 'RETRY', 'green big') : btn('nextLevel', 'NEXT \u203A', 'green big')) +
      '<div class="row">' + (last ? '' : btn('retryLevel', 'RETRY', 'cyan')) + btn('levels', 'LEVELS', 'purple') + btn('garage', 'GARAGE', 'yellow') + '</div></div>', '.big');
  };

  // ---------- In-game display: only touch the page when something changed ----------
  UI.prototype._set = function (key, value, apply) {
    if (this.shown[key] === value) return;
    this.shown[key] = value;
    apply(value);
  };

  UI.prototype.showHud = function (on) { this.hud.hud.classList.toggle('hidden', !on); };

  UI.prototype.updateHud = function (o) {
    var h = this.hud;
    this._set('name', o.level.name, function (v) { h.name.textContent = v; h.hud.style.setProperty('--c', o.level.color); });
    this._set('time', Renderer.fmtTime(o.time), function (v) { h.time.textContent = v; });
    this._set('late', o.time > o.level.targetTime, function (v) { h.time.classList.toggle('late', v); });
    this._set('bar', Math.round(o.progress * 200) / 2, function (v) { h.fill.style.width = v + '%'; });
    this._set('goals', o.level.id + '|' + o.gems + '|' + o.coins, function () {
      h.goals.innerHTML = '<span class="gems">' + ICON.gem.repeat(o.gems) + '<s>' + ICON.gem.repeat(3 - o.gems) + '</s></span><span>' + ICON.clock + o.level.targetTime + 's</span><span>' + ICON.coin + o.coins + '</span>';
    });
    this._set('speed', Math.round(o.speed / 5) * 5, function (v) { h.speed.firstElementChild.textContent = v; });
    this._set('combo', o.combo > 1 ? o.combo : 0, function (v) { h.combo.textContent = v ? 'COMBO x' + v : ''; });
    this._set('hint', o.hint, function (v) { h.hint.innerHTML = v; });
  };

  UI.ICON = ICON;
  global.UI = UI;
})(window);
