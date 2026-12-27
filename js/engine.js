/* engine.js - Matter.js physics wrapper for the bike and terrain */
(function (global) {
  'use strict';

  var M = global.Matter;
  var TICK = 1000 / 60;      // speeds below are in px per tick
  var SUBSTEPS = 2;
  var SUB = TICK / SUBSTEPS;
  var GRAVITY = 0.0013;      // px per ms^2
  var THICK = 30;            // thickness of the terrain slabs
  var BUCKET = 120;

  // Suspension: a spring per wheel between chassis and wheel, guided by a swing arm.
  var SPRING = { rest: 27, k: 0.00118, c: 0.036, stop: 11, stopK: 0.011 };
  // The rider's head in chassis coordinates: touching the ground with it is a crash.
  var HEAD = { x: 3, y: -37, r: 8 };

  function GameEngine() {
    this.engine = null;
    this.world = null;
    this.level = null;
    this.stats = null;
    this.chassis = null;
    this.rearWheel = null;
    this.frontWheel = null;
    this.wheelBase = 62;
    this.wheelRadius = 18;
    this.events = [];
    this.crashed = false;
    this.finished = false;
    this.elapsed = 0;
    this.throttle = 0; // -1..1 visual
  }

  GameEngine.prototype.loadLevel = function (level, stats) {
    this.destroy();
    this.level = level;
    this.stats = stats;
    this.finished = false;
    this.started = false;      // the clock starts with the first input
    this.elapsed = 0;
    this.events = [];
    this.checkpoint = -1;
    this.crashes = 0;
    this.coinsTaken = level.coins.map(function () { return false; });
    this.gemsTaken = level.gems.map(function () { return false; });

    this.engine = M.Engine.create({ positionIterations: 8, velocityIterations: 6, constraintIterations: 4 });
    this.world = this.engine.world;
    this.gravity = GRAVITY * (level.theme && level.theme.gravity || 1);
    this.grip = level.theme && level.theme.grip || 1;
    this.assist = 1 - 0.06 * (level.world || 0);  // help with landing fades from world to world
    this.engine.gravity.y = 1;
    this.engine.gravity.scale = this.gravity;

    this._buildTerrain(level);
    this._buildBike();
    this._place(level.startX, level.startY);
    return this;
  };

  // ---------- Terrain ----------
  GameEngine.prototype._buildTerrain = function (level) {
    var self = this;
    this.buckets = {};
    this.loops = level.loops.map(function (l) { return { def: l, up: [], down: [], phase: -1 }; });
    var bodies = [];

    level.runs.forEach(function (run) {
      var i = 0;
      while (i < run.length - 1) {
        // Merge nearly straight neighbours into one slab: fewer bodies and fewer seams.
        var j = i + 1, a0 = slope(run[i], run[j]);
        while (j < run.length - 1 && run[j + 1][0] - run[i][0] < 260 && Math.abs(slope(run[j], run[j + 1]) - a0) < 0.004) j++;
        bodies.push(self._slab(run[i], run[j], null, 0));
        i = j;
      }
      // Front face of the ground after a gap
      bodies.push(M.Bodies.rectangle(run[0][0] + 10, run[0][1] + 175, 20, 330, { isStatic: true, label: 'terrain', friction: 0.1 }));
    });
    this.loops.forEach(function (l) {
      ['up', 'down'].forEach(function (half) {
        var pts = l.def[half];
        for (var i = 0; i < pts.length - 1; i++) {
          var b = self._slab(pts[i], pts[i + 1], l, half === 'up' ? 0 : 1);
          l[half].push(b);
          bodies.push(b);
        }
      });
      self._setPhase(l, 0);
    });
    // Left wall so the bike can't fall off the back of the start
    var first = level.runs[0][0];
    bodies.push(M.Bodies.rectangle(first[0] + 30, first[1] - 300, 40, 800, { isStatic: true, label: 'wall', friction: 0.1 }));
    M.Composite.add(this.world, bodies);
  };

  GameEngine.prototype._slab = function (a, b, loop, phase) {
    var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.sqrt(dx * dx + dy * dy), angle = Math.atan2(dy, dx);
    // Keep the segment for exact distance queries (ground contact, head, pickups)
    var seg = { x: a[0], y: a[1], dx: dx, dy: dy, len2: len * len, nx: dy / len, ny: -dx / len, loop: loop, phase: phase };
    var from = Math.floor((Math.min(a[0], b[0]) - 60) / BUCKET), to = Math.floor((Math.max(a[0], b[0]) + 60) / BUCKET);
    for (var k = from; k <= to; k++) (this.buckets[k] = this.buckets[k] || []).push(seg);
    // Top edge of the slab lies exactly on the terrain line.
    return M.Bodies.rectangle(
      (a[0] + b[0]) / 2 - Math.sin(angle) * THICK / 2, (a[1] + b[1]) / 2 + Math.cos(angle) * THICK / 2,
      len + 1, THICK, { isStatic: true, angle: angle, friction: 0.9, label: 'terrain' });
  };

  // A loop crosses its own entrance, so only the half the bike is about to ride is solid.
  GameEngine.prototype._setPhase = function (loop, phase) {
    if (loop.phase === phase) return;
    loop.phase = phase;
    loop.up.forEach(function (b) { b.collisionFilter.mask = phase === 0 ? -1 : 0; });
    loop.down.forEach(function (b) { b.collisionFilter.mask = phase === 1 ? -1 : 0; });
  };

  // Nearest solid terrain within reach of a point: { d, nx, ny } or null.
  GameEngine.prototype._nearest = function (x, y, reach) {
    var list = this.buckets[Math.floor(x / BUCKET)], best = null, bestD = reach;
    if (!list) return null;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.loop && s.loop.phase !== s.phase) continue;
      var t = ((x - s.x) * s.dx + (y - s.y) * s.dy) / s.len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      var ex = x - s.x - s.dx * t, ey = y - s.y - s.dy * t, d = Math.sqrt(ex * ex + ey * ey);
      if (ex * s.nx + ey * s.ny < 0) d = -d < -THICK ? reach : -d;
      if (d < bestD) { bestD = d; best = s; }
    }
    return best && { d: bestD, nx: best.nx, ny: best.ny };
  };

  // ---------- Bike ----------
  GameEngine.prototype._buildBike = function () {
    var filter = { group: M.Body.nextGroup(true), category: 0x0001, mask: 0xFFFFFFFF };
    var wb = this.wheelBase / 2, wr = this.wheelRadius;
    var chassis = M.Bodies.rectangle(0, 0, 54, 16, {
      density: 0.007, friction: 0.12, frictionAir: 0, collisionFilter: filter, label: 'chassis', chamfer: { radius: 6 }
    });
    // Heavier to turn than the slim box: about a real bike with a rider on it
    M.Body.setInertia(chassis, chassis.inertia * 1.5);
    var wheel = function (x) {
      return M.Bodies.polygon(x, SPRING.rest - 4, 32, wr, {
        density: 0.0012, friction: 0.9, frictionStatic: 1.2, frictionAir: 0, restitution: 0, collisionFilter: filter, label: 'wheel'
      });
    };
    this.chassis = chassis;
    this.rearWheel = wheel(-wb);
    this.frontWheel = wheel(wb);
    this.bodies = [this.chassis, this.rearWheel, this.frontWheel];
    this.mass = this.bodies.reduce(function (m, b) { return m + b.mass; }, 0);
    var arm = function (body, px) {
      return M.Constraint.create({ bodyA: chassis, pointA: { x: px, y: 10 }, bodyB: body, stiffness: 1, damping: 0 });
    };
    M.Composite.add(this.world, this.bodies.concat([arm(this.rearWheel, -3), arm(this.frontWheel, 3)]));
  };

  // Put the bike upright and at rest on the ground at x.
  GameEngine.prototype._place = function (x, groundY) {
    var wb = this.wheelBase / 2, y = groundY - this.wheelRadius - SPRING.rest + 4;
    [[this.chassis, 0, 0], [this.rearWheel, -wb, SPRING.rest - 4], [this.frontWheel, wb, SPRING.rest - 4]].forEach(function (p) {
      M.Body.setAngle(p[0], 0);
      M.Body.setPosition(p[0], { x: x + p[1], y: y + p[2] });
      M.Body.setVelocity(p[0], { x: 0, y: 0 });
      M.Body.setAngularVelocity(p[0], 0);
    });
    var self = this;
    this.loops.forEach(function (l) { self._setPhase(l, x < l.def.cx ? 0 : 1); });
    this.crashed = false;
    this.airTime = 0;
    this.airSpin = 0;
    this.airLean = false;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumpHeld = false;
    this.boost = 0;
    this.wheelie = 0;
    this.loopSpin = 0;
    this.lastGroundY = groundY;
    this.rearHit = this.frontHit = null;
    this.landing = null;
    this.vel = { x: 0, y: 0 };
    this.spin = 0;
  };

  GameEngine.prototype.respawn = function () {
    var cp = this.level.checkpoints[this.checkpoint];
    this._place(cp ? cp.x : this.level.startX, cp ? cp.y : this.level.startY);
  };

  // Same change of velocity for the whole bike.
  GameEngine.prototype._push = function (dx, dy) {
    this.bodies.forEach(function (b) {
      var v = M.Body.getVelocity(b);
      M.Body.setVelocity(b, { x: v.x + dx, y: v.y + dy });
    });
  };

  // Turn the whole bike around its centre of mass; the flight path does not change.
  GameEngine.prototype._turn = function (dw) {
    var cx = 0, cy = 0, m = this.mass;
    this.bodies.forEach(function (b) { cx += b.position.x * b.mass / m; cy += b.position.y * b.mass / m; });
    this.bodies.forEach(function (b) {
      var v = M.Body.getVelocity(b);
      M.Body.setVelocity(b, { x: v.x - dw * (b.position.y - cy), y: v.y + dw * (b.position.x - cx) });
    });
    M.Body.setAngularVelocity(this.chassis, M.Body.getAngularVelocity(this.chassis) + dw);
  };

  GameEngine.prototype.isOnGround = function () { return !!(this.rearHit || this.frontHit); };

  GameEngine.prototype.topSpeed = function () {
    // Upgrades count a little less than linear, so a maxed bike stays rideable
    return 10.8 * (1 + (this.stats.topSpeed - 1) * 0.6) * (this.boost > 0 ? 1.35 : 1);
  };

  // Apply player input for this tick.
  GameEngine.prototype.applyInput = function (input) {
    this.throttle = 0;
    if (this.crashed) return;
    if (this.finished) input = { brake: true };
    var s = this.stats, ground = this.isOnGround(), any = input.gas || input.brake || input.jump || input.leanFwd || input.leanBack;
    if (any) this.started = true;

    var v = M.Body.getVelocity(this.chassis), hit = this.rearHit || this.frontHit;
    if (hit) {
      // Drive along the ground under the wheel
      var tx = -hit.ny, ty = hit.nx, along = v.x * tx + v.y * ty, top = this.topSpeed(), dv = -along * 0.0022;
      if (input.gas) {
        this.throttle = 1;
        var acc = 0.33 * (1 + (s.acceleration - 1) * 0.8) * (0.6 + 0.4 * this.grip) * (this.boost > 0 ? 2.2 : 1);
        if (!this.rearHit) acc *= 0.35;
        if (along < top) dv += acc * Math.max(0, 1 - Math.pow(Math.max(0, along) / top, 2));
        if (along < 0) dv += 0.2;
      } else if (input.brake) {
        this.throttle = -1;
        var stop = 0.34 * s.braking * this.grip;
        if (along > 0.3) dv -= Math.min(along, stop); else if (along > -3.4) dv -= 0.12;
      }
      this._push(tx * dv, ty * dv);
      // Weight shifts: squat under power, dive under braking
      if (this.rearHit && this.frontHit && Math.abs(dv) > 0.06) this._turn(clamp(-dv, -0.3, 0.3) * 0.02);
      // Wheels roll with the ground; under power the rear one slips a little
      var roll = along / this.wheelRadius;
      this._roll(this.rearWheel, this.rearHit, roll + (this.throttle > 0 && along < 4 ? 0.12 : 0));
      this._roll(this.frontWheel, this.frontHit, roll);
    } else if (input.gas) {
      this.throttle = 1;
      M.Body.setAngularVelocity(this.rearWheel, Math.min(0.8, M.Body.getAngularVelocity(this.rearWheel) + 0.02));
    }

    // Lean ------------------------------------------------------------
    var lean = (input.leanFwd ? 1 : 0) - (input.leanBack ? 1 : 0);
    var spin = M.Body.getAngularVelocity(this.chassis);
    if (ground) {
      var rel = norm(this.chassis.angle - this.groundAngle());
      if (lean) {
        // Balance help: the closer to tipping over, the weaker the lean
        var room = lean < 0 ? 1 - clamp(-rel / 0.95, 0, 1) : 1 - clamp(rel / 0.6, 0, 1);
        this._turn(lean * 0.021 * room);
      } else if (!this.magnet && !(this.rearHit && this.frontHit)) {
        // Hands off on one wheel: help the other one down
        this._turn((clamp(-rel * 0.09, -0.07, 0.07) - spin) * (input.gas && rel < 0 ? 0.03 : 0.1));
      }
      if (rel < -0.8 && !this.frontHit) this._turn(0.012);
      if (input.gas && this.rearHit && !this.frontHit && rel < -0.15) this._turn(lean < 0 ? 0.0075 : 0.004);
    } else if (lean) {
      this.airLean = true;
      this._turn((lean * 0.125 - spin) * 0.11);
    } else {
      // Hands off: calm the spin and settle towards the ground the bike will land on
      var err = norm(this._landingAngle() - this.chassis.angle);
      var want = Math.abs(err) < 1.25 || !this.airLean ? clamp(err * 0.085, -0.075, 0.075) : spin * 0.985;
      this._turn((want - spin) * 0.1 * this.assist);
    }

    // Jump: a press just before landing or just after the edge still counts
    if (input.jump && !this.jumpHeld) this.jumpBuffer = 8;
    this.jumpHeld = !!input.jump;
    if (this.jumpBuffer > 0) {
      this.jumpBuffer--;
      if (this.coyote > 0) {
        var jv = 8.4 * (1 + (s.jump - 1) * 0.6), vy = Math.max(-16, Math.min(0, v.y) * 0.75 - jv);
        this._push(0, vy - v.y);
        this.coyote = 0;
        this.jumpBuffer = 0;
        this.events.push({ type: 'jump' });
      }
    }
  };

  GameEngine.prototype._roll = function (wheel, hit, target) {
    if (!hit) return;
    var w = M.Body.getAngularVelocity(wheel);
    M.Body.setAngularVelocity(wheel, w + (target - w) * 0.5);
  };

  GameEngine.prototype.groundAngle = function () {
    var hit = this.rearHit || this.frontHit;
    return hit ? Math.atan2(hit.nx, -hit.ny) : 0;
  };

  // Slope of the ground where the bike comes down
  GameEngine.prototype._landingAngle = function () {
    var p = this.chassis.position, v = this.vel, g = this.gravity * TICK * TICK;
    for (var t = 6; t < 90; t += 6) {
      var x = p.x + v.x * t, y = p.y + v.y * t + g * t * t / 2, h = global.Levels.heightAt(this.level, x);
      if (h !== null && y + 38 >= h) {
        var a = global.Levels.heightAt(this.level, x - 32), b = global.Levels.heightAt(this.level, x + 32);
        return a === null || b === null ? 0 : clamp(Math.atan2(b - a, 64), -0.7, 0.7);
      }
    }
    return 0;
  };

  // ---------- Simulation ----------
  GameEngine.prototype.step = function () {
    if (!this.engine) return;
    this.vel = M.Body.getVelocity(this.chassis);
    this.spin = M.Body.getAngularVelocity(this.chassis);
    this._updateLoops();
    for (var i = 0; i < SUBSTEPS; i++) {
      this._suspension(this.rearWheel);
      this._suspension(this.frontWheel);
      if (this.magnet) this._magnetPull();
      M.Engine.update(this.engine, SUB);
    }
    var p = this.chassis.position;
    if (!isFinite(p.x) || !isFinite(p.y)) { this.respawn(); return; }
    this._contacts();
    if (this.started && !this.finished) this.elapsed += TICK / 1000;
    if (this.boost > 0) this.boost--;
    if (this.crashed || this.finished) return;
    this._pickups();
    if (this._headHit()) return this._crash('head');
    if (this._laserHit()) return this._crash('laser');
    var next = global.Levels.heightAt(this.level, p.x);
    if (next === null && p.y > this.lastGroundY + 330 || next !== null && p.y > next + 260) return this._crash('fall');
    if (p.x >= this.level.finishX) {
      this._bankWheelie();
      this.finished = true;
      this.events.push({ type: 'finish' });
    }
  };

  GameEngine.prototype._crash = function (why) {
    this.crashed = true;
    this.crashes++;
    this.events.push({ type: 'crash', why: why });
  };

  // Spring and damper along the chassis' own "down" axis.
  GameEngine.prototype._suspension = function (wheel) {
    var c = this.chassis, sin = Math.sin(c.angle), cos = Math.cos(c.angle), ax = -sin, ay = cos;
    var rx = wheel.position.x - c.position.x, ry = wheel.position.y - c.position.y;
    var len = rx * ax + ry * ay, side = rx * cos + ry * sin;
    var vc = M.Body.getVelocity(c), vw = M.Body.getVelocity(wheel), w = M.Body.getAngularVelocity(c);
    var rate = ((vw.x - vc.x + w * ry) * ax + (vw.y - vc.y - w * rx) * ay) / TICK; // px per ms, + is extending
    var f = SPRING.k * (SPRING.rest - len) - SPRING.c * rate * (rate > 0 ? 1.25 : 0.8);
    if (len < SPRING.stop) f += SPRING.stopK * (SPRING.stop - len) + (rate < 0 ? -rate * 0.09 : 0);
    if (len > SPRING.rest + 4) f -= SPRING.stopK * 0.4 * (len - SPRING.rest - 4);
    M.Body.applyForce(wheel, wheel.position, { x: ax * f, y: ay * f });
    M.Body.applyForce(c, { x: c.position.x + cos * side, y: c.position.y + sin * side }, { x: -ax * f, y: -ay * f });
  };

  GameEngine.prototype._updateLoops = function () {
    var p = this.chassis.position;
    var inside = false;
    this.magnet = null;
    for (var i = 0; i < this.loops.length; i++) {
      var l = this.loops[i], d = l.def, dx = p.x - d.cx, dy = p.y - d.cy, dist = Math.sqrt(dx * dx + dy * dy);
      if (dx < -d.r - 90) this._setPhase(l, 0);
      if (dist < d.r) {
        inside = true;
        // Past the top: open the way out. It stays open until the bike is back in front of the loop.
        if (dy < 0 && dx < 0) this._setPhase(l, 1);
        if (!(l.phase === 1 && dx > 0) && dy < d.r * 0.5 && dist > d.r * 0.25 && this.isOnGround()) this.magnet = { x: dx / dist, y: dy / dist, loop: l };
      }
    }
    if (this.magnet) this.loopSpin += this.spin;
    else if (!inside) {
      if (this.loopSpin < -3.6) this.events.push({ type: 'trick', name: 'LOOP', points: 15 });
      this.loopSpin = 0;
    }
  };

  // Inside a loop the track holds the bike: no weight, just a pull towards the rail.
  GameEngine.prototype._magnetPull = function () {
    var g = this.gravity, m = this.magnet;
    this.bodies.forEach(function (b) {
      M.Body.applyForce(b, b.position, { x: m.x * g * 1.3 * b.mass, y: (m.y * 1.3 - 1) * g * b.mass });
    });
  };

  GameEngine.prototype._contacts = function () {
    var reach = this.wheelRadius + 2.2, before = this.isOnGround();
    this.rearHit = this._nearest(this.rearWheel.position.x, this.rearWheel.position.y, reach);
    this.frontHit = this._nearest(this.frontWheel.position.x, this.frontWheel.position.y, reach);
    var ground = this.isOnGround(), c = this.chassis.position;
    var belly = !ground && this._nearest(c.x, c.y, 13);
    if (ground || belly) { this.coyote = 7; this.lastGroundY = c.y + 40; } else if (this.coyote > 0) this.coyote--;
    if (this.crashed) return;

    if (!ground) {
      this.airTime += TICK / 1000;
      this.airSpin += M.Body.getAngularVelocity(this.chassis);
    } else {
      if (!before && this.airTime > 0.12) this._landed();
      if (this.landing && ++this.landing.wait >= 12) this._settle();
      this.airTime = 0;
      this.airSpin = 0;
      this.airLean = false;
    }

    // Wheelie: only the rear wheel on the ground, nose clearly up
    var rel = norm(this.chassis.angle - this.groundAngle());
    if (this.rearHit && !this.frontHit && rel < -0.22 && this.vel.x > 2 && !this.magnet) this.wheelie += TICK / 1000;
    else if (this.frontHit || !ground) this._bankWheelie();
  };

  GameEngine.prototype._bankWheelie = function () {
    if (this.wheelie > 0.6) {
      this.events.push({ type: 'trick', name: 'WHEELIE ' + this.wheelie.toFixed(1) + 's', points: Math.min(40, Math.round(this.wheelie * 8)) });
    }
    this.wheelie = 0;
  };

  GameEngine.prototype._landed = function () {
    var hit = this.rearHit || this.frontHit, v = this.vel;
    var impact = Math.max(0, -(v.x * hit.nx + v.y * hit.ny));
    this.landing = { wait: 0, air: this.airTime, spin: this.airSpin, both: false, angle: norm(this.chassis.angle - this.groundAngle()) };
    this.events.push({ type: 'land', impact: impact, air: this.airTime });
  };

  // A moment after touchdown the bike is still up: now the tricks count.
  GameEngine.prototype._settle = function () {
    var l = this.landing;
    this.landing = null;
    // A flip may end up to 70 degrees early, the landing does the rest
    var flips = Math.floor((Math.abs(l.spin) + 1.22) / (Math.PI * 2));
    if (flips > 0) {
      var name = (flips > 2 ? flips + 'x ' : flips > 1 ? 'DOUBLE ' : '') + (l.spin < 0 ? 'BACKFLIP' : 'FRONTFLIP');
      this.events.push({ type: 'trick', name: name, points: 20 * flips * flips + (l.spin > 0 ? 5 : 0) });
      this.boost = Math.max(this.boost, 45 + 20 * flips);
    } else if (l.air > 1.15) {
      this.events.push({ type: 'trick', name: 'BIG AIR ' + l.air.toFixed(1) + 's', points: 10 });
    }
    if (l.air > 0.6 && Math.abs(l.angle) < 0.16) {
      this.events.push({ type: 'trick', name: 'PERFECT LANDING', points: 5 });
      this.boost = Math.max(this.boost, 30);
    }
  };

  GameEngine.prototype._headHit = function () {
    var c = this.chassis, sin = Math.sin(c.angle), cos = Math.cos(c.angle);
    return !!this._nearest(c.position.x + cos * HEAD.x - sin * HEAD.y, c.position.y + sin * HEAD.x + cos * HEAD.y, HEAD.r);
  };

  // Laser hurdles: no part of the bike may touch the beam.
  GameEngine.prototype._laserHit = function () {
    var list = this.level.lasers || [], r = this.wheelRadius - 3;
    for (var i = 0; i < list.length; i++) {
      var l = list[i];
      if (Math.abs(l.x - this.chassis.position.x) > 90) continue;
      for (var k = 0; k < 3; k++) {
        var p = this.bodies[k].position, dx = p.x - l.x, dy = Math.max(0, l.y - l.h - p.y);
        if (p.y < l.y + 10 && dx * dx + dy * dy < (k ? r * r : 90)) return true;
      }
    }
    return false;
  };

  GameEngine.prototype._pickups = function () {
    var c = this.chassis, l = this.level, px = c.position.x + Math.sin(c.angle) * 14, py = c.position.y - Math.cos(c.angle) * 14, i;
    var near = function (o, r) { var dx = o.x - px, dy = o.y - py; return dx * dx + dy * dy < r * r; };
    for (i = 0; i < l.coins.length; i++) {
      if (!this.coinsTaken[i] && near(l.coins[i], 44)) { this.coinsTaken[i] = true; this.events.push({ type: 'coin', x: l.coins[i].x, y: l.coins[i].y }); }
    }
    for (i = 0; i < l.gems.length; i++) {
      if (!this.gemsTaken[i] && near(l.gems[i], 50)) { this.gemsTaken[i] = true; this.events.push({ type: 'gem', x: l.gems[i].x, y: l.gems[i].y, n: this.gemCount() }); }
    }
    for (i = this.checkpoint + 1; i < l.checkpoints.length; i++) {
      if (c.position.x >= l.checkpoints[i].x) { this.checkpoint = i; this.events.push({ type: 'checkpoint' }); }
    }
    if (!this.isOnGround()) return;
    for (i = 0; i < l.pads.length; i++) {
      if (Math.abs(c.position.x - l.pads[i].x) < l.pads[i].w / 2 + 12 && this.vel.x > 0) {
        if (this.boost < 40) this.events.push({ type: 'boost' });
        this.boost = 55;
        if (this.vel.x < 7) this._push(0.5, 0);
      }
    }
  };

  // ---------- Read access ----------
  GameEngine.prototype.gemCount = function () { return this.gemsTaken.filter(Boolean).length; };
  GameEngine.prototype.getSpeed = function () { return Math.sqrt(this.vel.x * this.vel.x + this.vel.y * this.vel.y); };

  GameEngine.prototype.getProgress = function () {
    var span = this.level.finishX - this.level.startX;
    return clamp((this.chassis.position.x - this.level.startX) / span, 0, 1);
  };

  GameEngine.prototype.getRenderData = function () {
    var c = this.chassis, sin = Math.sin(c.angle), cos = Math.cos(c.angle);
    var travel = function (w) { return -(w.position.x - c.position.x) * sin + (w.position.y - c.position.y) * cos; };
    var part = function (b) { return { x: b.position.x, y: b.position.y, angle: b.angle }; };
    return {
      chassis: part(c), rear: part(this.rearWheel), front: part(this.frontWheel),
      rearTravel: travel(this.rearWheel), frontTravel: travel(this.frontWheel),
      wheelBase: this.wheelBase, wheelRadius: this.wheelRadius,
      onGround: this.isOnGround(), rearGround: !!this.rearHit, throttle: this.throttle,
      vx: this.vel.x, vy: this.vel.y, speed: this.getSpeed(), boost: this.boost > 0
    };
  };

  GameEngine.prototype.destroy = function () {
    if (this.engine) {
      M.Composite.clear(this.world, false);
      M.Engine.clear(this.engine);
    }
    this.engine = null;
  };

  function slope(a, b) { return Math.atan2(b[1] - a[1], b[0] - a[0]); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function norm(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

  GameEngine.TICK = TICK;
  global.GameEngine = GameEngine;
})(window);
