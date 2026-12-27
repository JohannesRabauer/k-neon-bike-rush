/* levels.js - Procedural generation of all 100 Neon Bike Rush levels */
(function (global) {
  'use strict';

  // Deterministic PRNG (mulberry32) so levels are identical every load.
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Bump this when the terrain changes: ghosts and best times of older courses are then not compared.
  var COURSE_VERSION = 2;
  var GROUND_Y = 460;
  var STEP = 12;          // horizontal spacing between terrain samples
  var TOP = GROUND_Y - 420, BOTTOM = GROUND_Y + 260;

  var NAMES = ('Astral Abyss|Quantum Horizon|Cyber Drift|Electric Grid|Vortex Loop|Prism Overdrive|Digital Highway|Nova Summit|' +
    'Volt Highway|Turbo Circuit|Cyber Circuit|Static Circuit|Electric Ridge|Chrome Ridge|Electric Horizon|Prism Highway|' +
    'Cyber Descent|Quantum Skyline|Chrome Horizon|Plasma Spire|Plasma Meltdown|Cosmic Sprint|Astral Abyss|Quantum Horizon|' +
    'Nitro Sprint|Vortex Overdrive|Electric Ridge|Photon Drift|Nitro Overdrive|Nova Highway|Nova Horizon|Neon Canyon|Cyber Drift|' +
    'Pulse Sprint|Pulse Overdrive|Cyber Gauntlet|Photon Abyss|Quantum Rush|Cyber Sprint|Laser Spire|Electric Drift|Prism Horizon|' +
    'Astral Gauntlet|Plasma Horizon|Hyper Overdrive|Nova Circuit|Volt Vector|Quantum Circuit|Turbo Highway|Astral Skyline|' +
    'Laser Drift|Quantum Sprint|Nitro Meltdown|Neon Spire|Nova Vector|Electric Skyline|Electric Spire|Digital Overdrive|' +
    'Plasma Gauntlet|Static Abyss|Pulse Horizon|Prism Skyline|Digital Rift|Prism Descent|Prism Abyss|Neon Loop|Plasma Sprint|' +
    'Laser Gauntlet|Digital Skyline|Chrome Rift|Chrome Canyon|Quantum Loop|Quantum Gauntlet|Turbo Vector|Laser Overdrive|Neon Grid|' +
    'Hyper Rush|Chrome Highway|Hyper Loop|Nova Abyss|Volt Ridge|Vortex Drift|Quantum Skyline|Plasma Ridge|Static Horizon|' +
    'Cyber Highway|Turbo Skyline|Digital Meltdown|Vortex Horizon|Photon Descent|Cyber Rush|Hyper Loop|Static Circuit|Cosmic Rush|' +
    'Pulse Overdrive|Hyper Meltdown|Photon Horizon|Plasma Canyon|Nova Gauntlet|Volt Abyss').split('|');

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(f) { return f * f * (3 - 2 * f); }

  // ---- Course builder: a cursor that appends terrain, pads and places for pickups ----

  function Course(rng, diff) {
    this.rng = rng;
    this.diff = diff;
    this.gravity = global.Themes.get(diff - 1).gravity || 1;
    this.x = -300;
    this.y = GROUND_Y;
    this.runs = [[[this.x, this.y]]];
    this.loops = [];
    this.pads = [];
    this.checkpoints = [];
    this.lasers = [];
    this.gemSlots = [];   // { x, up } above the ground or { x, y } absolute
    this.coinSlots = [];
  }

  Course.prototype.rand = function (a, b) { return a + this.rng() * (b - a); };

  // Append a stretch of width w; shape(f) is the height offset (up is negative) for f in 0..1.
  Course.prototype.add = function (w, shape) {
    var n = Math.max(2, Math.round(w / STEP)), run = this.runs[this.runs.length - 1];
    for (var i = 1; i <= n; i++) run.push([this.x + w * i / n, this.y + shape(i / n)]);
    this.x += w;
    this.y += shape(1);
  };

  Course.prototype.flat = function (w) { this.add(w, function () { return 0; }); };

  // Slope to a new height, never outside the playing field.
  Course.prototype.slope = function (dy, w) {
    dy = clamp(this.y + dy, TOP, BOTTOM) - this.y;
    this.add(w || Math.max(60, Math.abs(dy) * 1.9), function (f) { return dy * smooth(f); });
  };

  // Which way is there room for a height change?
  Course.prototype.dir = function () {
    if (this.y < TOP + 160) return 1;
    if (this.y > BOTTOM - 160) return -1;
    return this.rng() < 0.5 ? -1 : 1;
  };

  Course.prototype.gem = function (dx, up) { this.gemSlots.push({ x: this.x + dx, up: up }); };
  Course.prototype.coins = function (dx, w, n, up) {
    for (var i = 0; i < n; i++) this.coinSlots.push({ x: this.x + dx + w * i / Math.max(1, n - 1), up: up });
  };
  Course.prototype.pad = function () { this.pads.push({ x: this.x + 45, w: 70 }); this.flat(100); };

  // ---- Terrain features ----

  var FEATURES = {
    hills: function (c) {
      var n = 2 + Math.floor(c.rng() * 3);
      for (var i = 0; i < n; i++) {
        var w = c.rand(230, 360), amp = Math.min(w * 0.24, 36 + c.diff * 6 + c.rand(0, 34));
        if (i === 1) c.gem(w / 2, 125); else if (c.rng() < 0.6) c.coins(w * 0.3, w * 0.4, 4, 48);
        c.add(w, hump(amp));
      }
    },
    bumps: function (c) {
      var n = 4 + Math.floor(c.rng() * 4), w = c.rand(84, 112), amp = Math.min(w * 0.17, 8 + c.diff * 1.1 + c.rand(0, 5));
      c.coins(w, w * 3, 4, 52);
      for (var i = 0; i < n; i++) c.add(w, hump(amp));
    },
    valley: function (c) {
      var w = c.rand(320, 480), d = Math.min(w * 0.26, 50 + c.diff * 7 + c.rand(0, 40));
      c.coins(w * 0.25, w * 0.5, 5, 46);
      c.add(w, hump(-d));
    },
    plateau: function (c) {
      var d = c.dir();
      c.slope(d * (50 + c.diff * 9 + c.rand(0, 50)));
      var w = c.rand(150, 260);
      c.gem(w / 2, 125);
      c.flat(w);
    },
    // Big safe jump: a kicker with ground all the way. The place for flips.
    kicker: function (c) {
      var h = 52 + c.diff * 4 + c.rand(0, 30), w = h * 2.3;
      c.coins(w + 50, 210, 5, 118);
      c.gem(w + 130, 175);
      c.add(w, function (f) { return -h * Math.pow(f, 1.5); });
      c.add(34, function (f) { return h * 0.55 * f; });
      c.add(320, function (f) { return h * 0.45 * smooth(f); });
    },
    stairs: function (c) {
      var n = 3 + Math.floor(c.rng() * 3), d = c.dir(), h = Math.min(44, 20 + c.diff * 2 + c.rand(0, 10));
      for (var i = 0; i < n; i++) {
        c.slope(d * h, 52);
        if (i === 1) c.coins(10, 70, 3, 46);
        c.flat(c.rand(84, 130));
      }
    },
    rhythm: function (c) {
      var n = 3 + Math.floor(c.rng() * 3), w = c.rand(165, 215), amp = Math.min(w * 0.23, 26 + c.diff * 2.2 + c.rand(0, 10));
      c.gem(w * 1.5, 125);
      for (var i = 0; i < n; i++) {
        c.coinSlots.push({ x: c.x + w / 2, up: 60 });
        c.add(w, hump(amp));
      }
    },
    drop: function (c) {
      if (c.y > BOTTOM - 130) { c.slope(-150); }
      c.flat(c.rand(70, 120));
      var d = 60 + c.diff * 6 + c.rand(0, 40);
      c.coins(60, 160, 4, 90);
      c.add(40, function (f) { return d * 0.55 * f; });
      c.add(260, function (f) { return d * 0.45 * smooth(f); });
    },
    // Hole in the ground. The wide ones have a boost pad and a kicker, the others need a hop at the edge.
    gap: function (c) {
      var kick = c.diff === 1 || (c.diff >= 5 && c.rng() < 0.4), w, h;
      if (kick) {
        w = c.diff === 1 ? 105 : 190 + c.diff * 12 + c.rand(0, 40);
        h = 34 + w * 0.09;
        if (c.diff > 1) c.pad(); else c.flat(60);
        c.add(h * 2.6, function (f) { return -h * Math.pow(f, 1.35); });
      } else {
        w = 125 + c.diff * 13 + c.rand(0, 45);
        h = 0;
        c.flat(140);
      }
      for (var i = 0; i < 4; i++) {
        var g = (i + 0.5) / 4;
        c.coinSlots.push({ x: c.x + w * g, y: c.y - (kick ? 62 : 96) - 34 * Math.sin(Math.PI * g) });
      }
      c.gemSlots.push({ x: c.x + w / 2, y: c.y - (kick ? 165 : 150) });
      c.x += w;
      c.y = clamp(c.y + 12 + c.rand(0, 30), TOP, BOTTOM);
      c.runs.push([[c.x, c.y]]);
      c.slope(30 + h * 0.6, 220);
      c.flat(70);
    },
    // Laser hurdles on flat ground: hop over them.
    lasers: function (c) {
      var n = c.diff < 3 ? 1 : c.diff < 6 ? 1 + Math.floor(c.rng() * 2) : 2 + Math.floor(c.rng() * 2);
      c.flat(230);
      for (var i = 0; i < n; i++) {
        var twin = c.diff >= 5 && c.rng() < 0.4;
        c.lasers.push({ x: c.x, h: 28 + c.diff });
        if (twin) c.lasers.push({ x: c.x + 60, h: 28 + c.diff });
        c.coins(-70, 140, 3, 135);
        if (i === 0) c.gem(twin ? 30 : 0, 165);
        c.flat(i < n - 1 ? 480 / c.gravity : 200); // room to land and hop again
      }
    },
    // A magnetic loop: "up" is the half you ride first, "down" the half behind you.
    loop: function (c) {
      c.flat(60);
      c.pad();
      c.flat(70);
      var r = 112 + c.rand(0, 22), loop = { cx: c.x, cy: c.y - r, r: r, up: [], down: [] };
      for (var a = 90; a >= -110; a -= 7) loop.up.push(ring(loop, a));
      for (a = -70; a >= -270; a -= 7) loop.down.push(ring(loop, a));
      loop.down.push(ring(loop, -270));
      c.loops.push(loop);
      for (var i = 0; i < 6; i++) {
        var p = ring({ cx: loop.cx, cy: loop.cy, r: r - 48 }, 30 - i * 48);
        c.coinSlots.push({ x: p[0], y: p[1] });
      }
      c.flat(r + 130);
    },
    // Boost pad, huge kicker, long landing.
    mega: function (c) {
      c.pad();
      var h = 105 + c.diff * 3, land = 520;
      c.add(h * 2.1, function (f) { return -h * Math.pow(f, 1.6); });
      c.coins(60, 330, 7, 170);
      c.gem(190, 250);
      c.add(40, function (f) { return h * 0.5 * f; });
      c.add(land, function (f) { return h * 0.5 * smooth(f); });
    }
  };

  function hump(amp) { return function (f) { return -amp * (1 - Math.cos(2 * Math.PI * f)) / 2; }; }
  function ring(l, deg) {
    var a = deg * Math.PI / 180;
    return [l.cx + l.r * Math.cos(a), l.cy + l.r * Math.sin(a)];
  }

  // Which features a level may use. Every world adds something and has favourites.
  function featurePool(id) {
    var world = Math.floor((id - 1) / 10), pool = ['hills', 'bumps', 'plateau', 'valley'];
    if (id >= 3) pool.push('kicker');
    if (id >= 6) pool.push('drop', 'rhythm');
    if (id >= 8) pool.push('gap');
    if (id >= 11) pool.push('lasers', 'lasers');
    if (id >= 14) pool.push('stairs', 'kicker', 'gap');
    if (id >= 24) pool.push('mega', 'rhythm');
    if (id >= 34) pool.push('loop', 'gap');
    if (id >= 41) pool.push('lasers', 'gap');
    if (id >= 60) pool.push('lasers', 'gap', 'mega', 'loop');
    var favourite = [
      ['hills'], ['gap', 'stairs', 'lasers'], ['drop', 'plateau', 'valley'], ['hills', 'valley', 'mega'], ['rhythm', 'bumps'],
      ['drop', 'gap', 'kicker'], ['gap', 'plateau', 'stairs'], ['loop', 'rhythm'], ['mega', 'kicker'], ['loop', 'gap', 'mega']
    ][world];
    return pool.concat(favourite, favourite);
  }

  // Take the edge off kinks inside a run; the ends (jump lips) stay as they are.
  function relax(run) {
    var src = run.map(function (p) { return p[1]; });
    for (var i = 1; i < run.length - 1; i++) run[i][1] = src[i - 1] * 0.25 + src[i] * 0.5 + src[i + 1] * 0.25;
  }

  function heightAt(runs, x) {
    for (var r = 0; r < runs.length; r++) {
      var run = runs[r];
      if (x < run[0][0] || x > run[run.length - 1][0]) continue;
      var lo = 0, hi = run.length - 1;
      while (hi - lo > 1) { var m = (lo + hi) >> 1; if (run[m][0] <= x) lo = m; else hi = m; }
      var a = run[lo], b = run[hi];
      return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
    }
    return null;
  }

  function place(runs, slot) {
    if (slot.y !== undefined) return { x: slot.x, y: slot.y };
    var y = heightAt(runs, slot.x);
    return y === null ? null : { x: slot.x, y: y - slot.up };
  }

  // One gem per third of the course.
  function pickGems(runs, slots, from, to) {
    var gems = [];
    for (var i = 0; i < 3; i++) {
      var a = from + (to - from) * i / 3, b = from + (to - from) * (i + 1) / 3, best = null, bestD = 1e9;
      for (var s = 0; s < slots.length; s++) {
        var d = Math.abs(slots[s].x - (a + b) / 2);
        if (slots[s].x > a + 80 && slots[s].x < b - 80 && d < bestD) { best = slots[s]; bestD = d; }
      }
      var p = best && place(runs, best);
      for (var x = (a + b) / 2; !p; x += 40) p = place(runs, { x: x, up: 125 });
      gems.push(p);
    }
    return gems;
  }

  function generateLevel(id) {
    var rng = mulberry32(id * 2654435761 + 12345);
    var diff = Math.min(10, Math.max(1, Math.ceil(id / 10)));
    var world = diff - 1;
    var theme = global.Themes.get(world);
    var c = new Course(rng, diff);
    var startX = 260;

    c.flat(startX + 520);            // start runway
    var length = 5200 + id * 52;
    var pool = featurePool(id), last = '', nextCheck = c.x + 2300;
    var finale = id % 10 === 0 ? [id >= 30 ? 'mega' : 'kicker', 'loop'] : [];

    while (c.x < length || finale.length) {
      var name;
      if (c.x >= length) name = finale.shift();
      else do { name = pool[Math.floor(rng() * pool.length)]; } while (name === last);
      last = name;
      if (c.x > nextCheck) {
        c.flat(40);
        c.checkpoints.push({ x: c.x + 60 });
        c.flat(330);
        nextCheck = c.x + 2300;
      }
      FEATURES[name](c);
      c.flat(c.rand(50, 110));
    }
    if (c.y < GROUND_Y - 200 || c.y > GROUND_Y + 160) c.slope(GROUND_Y - c.y);
    c.flat(300);
    var finishX = c.x;
    c.flat(900);

    c.runs.forEach(relax);
    var at = function (p) { p.y = heightAt(c.runs, p.x); return p; };
    c.pads.forEach(function (p) {
      p.y = heightAt(c.runs, p.x);
      p.angle = Math.atan2(heightAt(c.runs, p.x + p.w / 2) - heightAt(c.runs, p.x - p.w / 2), p.w);
    });

    return {
      id: id,
      name: id + '. ' + NAMES[id - 1],
      difficulty: diff,
      world: world,
      theme: theme,
      color: theme.color,
      runs: c.runs,
      loops: c.loops,
      pads: c.pads,
      checkpoints: c.checkpoints.map(at),
      lasers: c.lasers.map(at),
      coins: c.coinSlots.map(function (s) { return place(c.runs, s); }).filter(Boolean),
      gems: pickGems(c.runs, c.gemSlots, startX + 300, finishX - 150),
      startX: startX,
      startY: heightAt(c.runs, startX),
      finishX: finishX,
      finishY: heightAt(c.runs, finishX),
      targetTime: Math.round((finishX - startX) / 445 + 3.5 + c.loops.length),
      coinsReward: 50 + diff * 18,
      groundY: GROUND_Y
    };
  }

  var cache = {};
  var Levels = {
    TOTAL: 100,
    GROUND_Y: GROUND_Y,
    COURSE_VERSION: COURSE_VERSION,
    // The three goals; each is worth one star and stays earned.
    GOAL: { FINISH: 1, TIME: 2, GEMS: 4 },
    heightAt: function (level, x) { return heightAt(level.runs, x); },
    get: function (id) {
      if (id < 1 || id > 100) return null;
      if (!cache[id]) cache[id] = generateLevel(id);
      return cache[id];
    },
    computeGoals: function (level, time, gems) {
      return Levels.GOAL.FINISH | (time <= level.targetTime ? Levels.GOAL.TIME : 0) | (gems >= 3 ? Levels.GOAL.GEMS : 0);
    },
    countGoals: function (mask) { return (mask & 1) + (mask >> 1 & 1) + (mask >> 2 & 1); }
  };

  global.Levels = Levels;
})(window);
