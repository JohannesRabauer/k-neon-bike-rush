/* main.js - Game controller, state machine and main loop */
(function (global) {
  'use strict';

  var TICK = GameEngine.TICK;
  var GHOST_EVERY = 6;       // physics ticks between two ghost samples
  var COMBO_TICKS = 270;     // time to add the next trick

  var STATE = { MENU: 'MENU', GARAGE: 'GARAGE', LEVELS: 'LEVELS', PLAYING: 'PLAYING', PAUSED: 'PAUSED', COMPLETE: 'COMPLETE' };
  var NONE = { gas: false, brake: false, jump: false, leanFwd: false, leanBack: false };

  // What the first levels teach: [keyboard, touch]
  var HINTS = {
    1: ['Hold <b>\u2191</b> to ride', 'Hold <b>GAS</b> to ride'],
    2: ['<b>Space</b> to jump. Grab the blue gems!', '<b>JUMP</b> to hop. Grab the blue gems!'],
    3: ['In the air, hold <b>\u2190</b> for a backflip. A flip gives you a boost!', 'In the air, hold <b>\u21BA</b> for a backflip. A flip gives you a boost!'],
    4: ['Hold <b>\u2190</b> and <b>\u2191</b> on the ground for a wheelie', 'Hold <b>\u21BA</b> and <b>GAS</b> on the ground for a wheelie'],
    5: ['Several tricks in a row make a combo: more coins!', 'Several tricks in a row make a combo: more coins!'],
    8: ['Holes ahead: keep your speed up', 'Holes ahead: keep your speed up'],
    10: ['The loop holds you like a magnet. Full gas!', 'The loop holds you like a magnet. Full gas!'],
    11: ['Hop over the red lasers and the holes', 'Hop over the red lasers and the holes']
  };

  function Game() {
    this.canvas = document.getElementById('game-canvas');
    this.state = STATE.MENU;
    this.currentLevelId = 1;
    this.level = null;
    this.acc = 0;
    this.last = performance.now();

    Save.load();
    this.renderer = new Renderer(this.canvas);
    this.controls = new Controls();
    this.ui = new UI();
    this.engine = new GameEngine();

    this._wire();
    this._demo();
    this.ui.menu();
    if (document.fonts && document.fonts.load) document.fonts.load("900 20px 'Orbitron'");
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  Game.prototype._wire = function () {
    var self = this;
    global.addEventListener('resize', function () { self.renderer.resize(); });
    ['pointerdown', 'keydown', 'touchend'].forEach(function (type) {
      global.addEventListener(type, function () {
        Sound.unlock();
        if (self.state === STATE.MENU && !self.song) self._music();
      });
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { self.pause(); Sound.suspend(); } else Sound.resume();
      self.last = performance.now();
    });

    this.controls.onRestart = function () {
      if (self.state === STATE.PLAYING || self.state === STATE.PAUSED || self.state === STATE.COMPLETE) self.startLevel(self.currentLevelId);
    };
    this.controls.onPause = function (code) {
      if (self.state === STATE.PLAYING) self.pause();
      else if (self.state === STATE.PAUSED) self.resume();
      else if (code === 'Escape') self.setState(self.state === STATE.COMPLETE ? STATE.LEVELS : STATE.MENU);
    };
    this.controls.onBlur = function () { self.pause(); };
    this.controls.onArrow = function (dir) { self.ui.moveFocus(dir); };
    var press = function (id, fn) {
      document.getElementById(id).addEventListener('click', function (e) { e.currentTarget.blur(); fn(); });
    };
    press('hud-restart', function () { self.startLevel(self.currentLevelId); });
    press('hud-pause', function () { self.pause(); });

    this.ui.onAction = function (action, value) { self._action(action, value); };
  };

  Game.prototype._action = function (action, value) {
    var ui = this.ui, n = Bikes.DEFS.length;
    if (action !== 'buyUpgrade') Sound.click();
    switch (action) {
      case 'play': this.startLevel(Save.nextLevel()); break;
      case 'startLevel': this.startLevel(+value); break;
      case 'nextLevel': this.startLevel(this.currentLevelId + 1); break;
      case 'retryLevel': this.startLevel(this.currentLevelId); break;
      case 'resume': this.resume(); break;
      case 'menu': this.setState(STATE.MENU); break;
      case 'garage': ui.garageIndex = Save.getSelectedBike(); this.setState(STATE.GARAGE); break;
      case 'levels': this.setState(STATE.LEVELS); break;
      case 'garagePrev': ui.garageIndex = (ui.garageIndex + n - 1) % n; ui.garage('[data-action=garagePrev]'); break;
      case 'garageNext': ui.garageIndex = (ui.garageIndex + 1) % n; ui.garage('[data-action=garageNext]'); break;
      case 'selectBike': Save.setSelectedBike(ui.garageIndex); ui.garage(); break;
      case 'worldPrev': ui.world = (ui.world + 9) % 10; ui.levels('[data-action=worldPrev]'); break;
      case 'worldNext': ui.world = (ui.world + 1) % 10; ui.levels('[data-action=worldNext]'); break;
      case 'buyUpgrade': this._buyUpgrade(value); break;
      case 'toggle':
        Save.toggleSetting(value);
        Sound.apply();
        if (this.state === STATE.PAUSED) ui.pause(this.level.name); else ui.menu();
        ui.root.querySelector('[data-value=' + value + ']').focus();
        break;
    }
  };

  Game.prototype._buyUpgrade = function (stat) {
    var idx = this.ui.garageIndex, lvl = Save.getUpgrades(idx)[stat], cost = Bikes.upgradeCost(lvl);
    if (cost === null || !Save.spendCoins(cost)) { Sound.deny(); return; }
    Save.setUpgrade(idx, stat, lvl + 1);
    Sound.buy();
    this.ui.garage('[data-value=' + stat + ']');
  };

  Game.prototype.setState = function (s) {
    this.state = s;
    var riding = s === STATE.PLAYING;
    this.controls.active = riding;
    this.ui.hud.hud.classList.toggle('touch', this.controls.isTouchDevice());
    this.controls.showTouch(riding && this.controls.isTouchDevice());
    this.ui.showHud(riding || s === STATE.PAUSED);
    if (!riding) { this.controls.releaseAll(); Sound.engineOff(); }
    if (riding) this.ui.hide();
    if (s === STATE.PAUSED) this.ui.pause(this.level.name);
    if (s === STATE.MENU || s === STATE.LEVELS || s === STATE.GARAGE) {
      if (!this.demo) this._demo();
      this._music();
    }
    if (s === STATE.MENU) this.ui.menu();
    if (s === STATE.GARAGE) this.ui.garage();
    if (s === STATE.LEVELS) {
      this.ui.world = Math.floor(((this.ridden || Save.nextLevel()) - 1) / 10);
      this.ui.levels();
    }
  };

  Game.prototype._music = function () { this.song = true; Sound.setSong(this.level.world, false); };

  Game.prototype.pause = function () {
    if (this.state === STATE.PLAYING && !this.engine.finished) this.setState(STATE.PAUSED);
  };
  Game.prototype.resume = function () {
    this.last = performance.now();
    this.setState(STATE.PLAYING);
  };

  Game.prototype.startLevel = function (id) {
    id = Math.max(1, Math.min(100, id));
    this.currentLevelId = this.ridden = id;
    this.demo = false;
    this._load(id);
    this.ghost = Save.getGhost(id);
    Sound.setSong(this.level.world, true);
    this.setState(STATE.PLAYING);
  };

  Game.prototype._load = function (id) {
    this.level = this.renderer.level = Levels.get(id);
    this.engine.loadLevel(this.level, Bikes.effectiveStats(Save.getSelectedBike()));
    this.renderer.clearEffects();
    this.now = this.before = this.engine.getRenderData();
    this.renderer.snapCamera(this.now);
    this.acc = 0;
    this.last = performance.now();
    this.crashTicks = 0;
    this.endTicks = 0;
    this.combo = 0;
    this.comboTicks = 0;
    this.pickup = 0;           // coins from the track
    this.bonus = 0;            // coins from tricks
    this.tricks = 0;
    this.ticks = 0;            // since the first input
    this.record = [];
    this.splits = [];
    this.ghost = null;
  };

  // Behind the menus a bike rides by itself through the next level.
  Game.prototype._demo = function () {
    this.demo = true;
    this._load(Save.nextLevel());
  };

  Game.prototype._demoInput = function () {
    var e = this.engine, x = e.chassis.position.x, v = Math.max(3, e.vel.x), jump = false;
    if (e.isOnGround() && !e.jumpHeld) {
      this.level.lasers.forEach(function (l) { if (l.x > x && l.x - x < 40 + v * 11) jump = true; });
      this.level.runs.forEach(function (r) { var d = r[r.length - 1][0] - x; if (d > 0 && d < Math.max(20, v * 3)) jump = true; });
    }
    return { gas: true, brake: false, jump: jump, leanFwd: false, leanBack: false };
  };

  // ---------- Loop ----------
  Game.prototype._loop = function (time) {
    requestAnimationFrame(this._loop);
    var dt = Math.max(0, Math.min(100, time - this.last));
    this.last = time;
    if (this.state !== STATE.PAUSED) {
      this.acc = Math.min(this.acc + dt, TICK * 6);
      while (this.acc >= TICK) { this._tick(); this.acc -= TICK; }
    } else dt = 0;
    this._render(time, dt);
    if (this.state === STATE.GARAGE) this.ui.drawPreview(time);
  };

  Game.prototype._tick = function () {
    var e = this.engine, r = this.renderer;
    this.before = this.now;
    r.tickEffects();

    if (e.crashed) {
      // The bike is gone for a moment; the clock runs on
      if (!this.demo) { e.elapsed += TICK / 1000; this._recordGhost(); }
      if (++this.crashTicks > 48) {
        this.crashTicks = 0;
        e.respawn();
        this.now = this.before = e.getRenderData();
        r.trail = [];
        r.snapCamera(this.now);
        r.burst(this.now.chassis.x, this.now.chassis.y, '#ffffff', 14, 4);
        if (!this.demo) Sound.respawn();
      }
      return;
    }

    e.applyInput(this.demo ? this._demoInput() : e.finished ? NONE : this.controls.input);
    e.step();
    this.now = e.getRenderData();
    r.spawnRide(this.now, this.level.theme);
    if (e.started && !e.finished) this._recordGhost();
    if (this.comboTicks > 0 && --this.comboTicks === 0) this.combo = 0;
    var events = e.events;
    e.events = [];
    for (var i = 0; i < events.length; i++) this._event(events[i]);

    if (this.demo) {
      if (e.finished && ++this.endTicks > 90) this._demo();
    } else {
      if (this.state === STATE.PLAYING) Sound.engine(this.now.speed / e.topSpeed(), this.now.throttle, !this.now.onGround, this.now.boost);
      if (e.finished && ++this.endTicks === 70) this._showResults();
    }
  };

  Game.prototype._recordGhost = function () {
    if (this.demo) return;
    if (this.ticks++ % GHOST_EVERY === 0) {
      var c = this.engine.chassis;
      this.record.push(Math.round(c.position.x), Math.round(c.position.y), Math.round(c.angle * 100));
    }
  };

  Game.prototype._ghostNow = function () {
    if (!this.ghost || !this.engine.started) return null;
    var p = this.ghost.p, f = Math.max(0, this.ticks - 1) / GHOST_EVERY, i = Math.floor(f) * 3, k = f % 1;
    if (i + 5 >= p.length) return null;
    if (Math.abs(p[i + 3] - p[i]) > 220) k = 0;
    var at = function (n) { return p[i + n] + (p[i + 3 + n] - p[i + n]) * k; };
    return { x: at(0), y: at(1), angle: at(2) / 100, bike: this.ghost.b & 3 };
  };

  Game.prototype._event = function (ev) {
    var r = this.renderer, e = this.engine, c = this.now.chassis, theme = this.level.theme, S = this.demo ? null : Sound;
    switch (ev.type) {
      case 'jump': if (S) S.jump(); break;
      case 'land':
        r.landing(this.now, ev.impact, theme);
        if (S && ev.impact > 1.5) S.land(ev.impact);
        break;
      case 'coin':
        this.pickup += 2;
        this.coinRun = this.ticks - (this.lastCoin || 0) < 40 ? (this.coinRun || 0) + 1 : 0;
        this.lastCoin = this.ticks;
        r.burst(ev.x, ev.y, '#ffe14f', 7, 3);
        if (S) S.coin(this.coinRun);
        break;
      case 'gem':
        r.burst(ev.x, ev.y, '#8ff6ff', 20, 5);
        if (S) { S.gem(); r.popup(c.x, c.y, 'GEM ' + ev.n + '/3', '#8ff6ff', 22); }
        break;
      case 'boost': if (S) S.boost(); break;
      case 'checkpoint':
        r.burst(c.x, c.y, '#4dff9d', 18, 5);
        if (!S) break;
        S.checkpoint();
        this.splits.push(Math.round(e.elapsed * 100) / 100);
        var best = this.ghost && this.ghost.s && this.ghost.s[this.splits.length - 1], diff = typeof best === 'number' ? e.elapsed - best : null;
        r.popup(c.x, c.y, 'CHECKPOINT' + (diff === null ? '' : diff < 0 ? ' \u2212' + (-diff).toFixed(2) : ' +' + diff.toFixed(2)), diff > 0 ? '#ffb26b' : '#4dff9d', 18);
        break;
      case 'trick':
        if (this.demo) break;
        this.combo = Math.min(5, this.combo + 1);
        this.comboTicks = COMBO_TICKS;
        this.tricks++;
        this.bonus += ev.points * this.combo;
        r.popup(c.x, c.y, ev.name + '  +' + ev.points * this.combo, this.combo > 1 ? '#ffee00' : '#ffffff', 19 + this.combo);
        S.trick(this.combo);
        break;
      case 'crash':
        var def = Bikes.get(Save.getSelectedBike());
        r.burst(c.x, c.y - 10, def.color, 26, 8, true);
        r.burst(c.x, c.y - 10, def.glow, 20, 6, true);
        r.shake = 14;
        this.combo = this.comboTicks = 0;
        if (S) { S.crash(); S.engineOff(); }
        break;
      case 'finish':
        for (var i = 0; i < 4; i++) r.burst(this.level.finishX + 45, this.level.finishY - 60 - i * 45, ['#ffee00', '#ffffff', theme.color, theme.alt][i], 16, 7, true);
        if (S) { S.finish(); S.engineOff(); this._finish(); }
        break;
    }
  };

  // Saved at the line, so nothing is lost when the page closes before the result shows.
  Game.prototype._finish = function () {
    var e = this.engine, l = this.level, time = Math.round(e.elapsed * 100) / 100, gems = e.gemCount();
    var run = Levels.computeGoals(l, time, gems);
    var res = Save.completeLevel(l.id, { goals: run, time: time, coins: this.pickup + this.bonus, reward: l.coinsReward });
    var old = Save.getGhost(l.id);
    if (!old || time < old.t) {
      Save.setGhost(l.id, { v: Levels.COURSE_VERSION, t: time, b: Save.getSelectedBike(), s: this.splits, p: this.record });
    }
    res.level = l; res.time = time; res.gems = gems; res.run = run;
    res.coins = this.pickup + this.bonus; res.pickup = this.pickup; res.tricks = this.tricks;
    this.result = res;
  };

  Game.prototype._showResults = function () {
    if (this.state !== STATE.PLAYING) return;
    this.setState(STATE.COMPLETE);
    this.ui.results(this.result);
    var n = 0;
    [1, 2, 4].forEach(function (bit, i) {
      if (this.result.newGoals & bit) setTimeout(function () { Sound.star(n++); }, 120 + i * 250);
    }, this);
  };

  // ---------- Rendering ----------
  // Between two physics ticks the picture is blended, so it is smooth on every refresh rate.
  function blend(a, b, k) {
    var mix = function (p, q) { return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, angle: p.angle + (q.angle - p.angle) * k }; };
    var out = {};
    for (var key in b) out[key] = b[key];
    out.chassis = mix(a.chassis, b.chassis);
    out.rear = mix(a.rear, b.rear);
    out.front = mix(a.front, b.front);
    out.rearTravel = a.rearTravel + (b.rearTravel - a.rearTravel) * k;
    out.frontTravel = a.frontTravel + (b.frontTravel - a.frontTravel) * k;
    return out;
  }

  Game.prototype._render = function (time, dt) {
    var r = this.renderer, l = this.level, e = this.engine, bike = Save.getSelectedBike();
    var rd = blend(this.before, this.now, this.acc / TICK);
    var theme = this.state === STATE.LEVELS ? Themes.get(this.ui.world) : l.theme;
    var ground = Levels.heightAt(l, rd.chassis.x);
    if (dt > 0) r.updateCamera(rd, ground === null ? e.lastGroundY : ground, dt);
    r.lowerBike = this.demo;

    r.beginFrame(theme);
    r.scenery.drawBack(r.ctx, r.camera.x, r.camera.y - l.groundY);
    if (this.state !== STATE.LEVELS && this.state !== STATE.GARAGE) {
      r.drawSpeedLines(this.demo ? 0 : rd.speed, rd.boost, time);
      r.beginWorld();
      r.drawLoops(l, 'down');
      r.drawTerrain(l);
      r.drawPads(l, time);
      r.drawGates(l, e, time);
      r.drawPickups(l, e, time);
      r.drawLasers(l, time);
      r.drawGhost(this._ghostNow());
      r.drawTrail(rd.boost ? '#59d8ff' : l.color);
      if (!e.crashed) r.drawBike(bike, rd, this.demo ? NONE : this.controls.input, dt, time);
      r.drawLoops(l, 'up');
      r.drawEffects();
      r.drawPopups(rd);
      r.endWorld();
    }
    r.scenery.drawWeather(r.ctx, dt, rd.vx, time);

    if (this.state === STATE.PLAYING || this.state === STATE.PAUSED) {
      this.ui.updateHud({ level: l, time: e.elapsed, progress: e.getProgress(), gems: e.gemCount(), coins: this.pickup + this.bonus, speed: rd.speed * 12, combo: this.combo, hint: this._hint() });
    }
  };

  Game.prototype._hint = function () {
    if (this.engine.started) return '';
    var l = this.level, h = HINTS[l.id], touch = this.controls.isTouchDevice() ? 1 : 0;
    var text = h ? h[touch] : l.theme.note && l.id % 10 === 1 ? l.theme.note : touch ? 'Hold <b>GAS</b> to start' : 'Hold <b>\u2191</b> to start';
    return text + '<small>Stars: reach the finish \u00B7 under ' + l.targetTime + ' s \u00B7 3 gems</small>';
  };

  // Boot
  function boot() { global.game = new Game(); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
