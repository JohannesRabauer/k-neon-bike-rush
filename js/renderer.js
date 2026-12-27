/* renderer.js - Canvas rendering of the ride: camera, terrain, pickups, bike and particles.
   Glow comes from cached sprites and wide translucent strokes, never from shadowBlur per frame. */
(function (global) {
  'use strict';

  function Renderer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = { x: 0, y: 0, zoom: 1 };
    this.scenery = new Scenery();
    this.particles = [];
    this.popups = [];
    this.trail = [];
    this.shake = 0;
    this.squash = 0;
    this.lean = 0;
    this.stand = 0;
    this.calm = this.scenery.calm; // prefers-reduced-motion
    this.sprites = {};
    this.resize();
  }

  Renderer.prototype.resize = function () {
    var c = this.canvas;
    this.dpr = Math.min(global.devicePixelRatio || 1, 2);
    this.width = global.innerWidth;
    this.height = global.innerHeight;
    c.width = Math.floor(this.width * this.dpr);
    c.height = Math.floor(this.height * this.dpr);
  };

  // ---------- Camera ----------
  Renderer.prototype._baseZoom = function () { return clamp(Math.min(this.height / 590, this.width / 570), 0.5, 1.5); };

  // Looks ahead with speed, pulls back when the bike is fast or high above the ground.
  Renderer.prototype.updateCamera = function (rd, groundY, dt) {
    var cam = this.camera, base = this._baseZoom(), k = 1 - Math.pow(0.001, dt / 1000), high = Math.max(0, groundY - rd.chassis.y - 110);
    var zoom = base * (1 - clamp(rd.speed - 4, 0, 14) * 0.013) * (1 - clamp(high / 1100, 0, 0.32));
    cam.zoom += (zoom - cam.zoom) * k * 0.45;
    var lead = clamp(rd.vx, -4, 14) / 14 * this.width * 0.13 / cam.zoom;
    cam.lead += (lead - cam.lead) * k * 0.4;
    cam.x = rd.chassis.x + cam.lead;
    var y = rd.chassis.y + clamp(high * 0.35, 0, 130);
    cam.y += (y - cam.y) * Math.min(1, k * 1.15);
    // The bike must never leave the picture
    cam.y = clamp(cam.y, rd.chassis.y - 150 / cam.zoom, rd.chassis.y + 210 / cam.zoom);
    this.shake *= Math.pow(0.02, dt / 1000);
    this.squash += (0 - this.squash) * Math.min(1, dt * 0.012);
  };

  Renderer.prototype.snapCamera = function (rd) {
    this.camera = { x: rd.chassis.x, y: rd.chassis.y, zoom: this._baseZoom(), lead: 0 };
  };

  Renderer.prototype.beginFrame = function (theme) {
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.scenery.prepare(theme, this.width, this.height, this.dpr);
  };

  Renderer.prototype.beginWorld = function () {
    var ctx = this.ctx, cam = this.camera, w = this.width, h = this.height;
    var portrait = h > w, ax = w * (this.lowerBike ? 0.45 : portrait ? 0.36 : 0.37), ay = h * (this.lowerBike ? 0.84 : portrait ? 0.52 : 0.6);
    var sx = 0, sy = 0;
    if (this.shake > 0.3 && !this.calm) { sx = (Math.random() - 0.5) * this.shake; sy = (Math.random() - 0.5) * this.shake; }
    ctx.save();
    ctx.translate(ax + sx, ay + sy);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    this.view = { x0: cam.x - ax / cam.zoom - 40, x1: cam.x + (w - ax) / cam.zoom + 40, y0: cam.y - ay / cam.zoom, y1: cam.y + (h - ay) / cam.zoom + 40 };
  };

  Renderer.prototype.endWorld = function () { this.ctx.restore(); };
  Renderer.prototype.sees = function (x, margin) { return x > this.view.x0 - margin && x < this.view.x1 + margin; };

  // ---------- Terrain ----------
  Renderer.prototype.drawTerrain = function (level) {
    var ctx = this.ctx, t = level.theme, v = this.view, land = t.land, self = this;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    this._drawProps(level);
    // Holes fade into the dark
    for (var n = 1; n < level.runs.length; n++) {
      var p = level.runs[n - 1][level.runs[n - 1].length - 1], q = level.runs[n][0], hy = Math.max(p[1], q[1]);
      if (q[0] < v.x0 || p[0] > v.x1) continue;
      var dark = ctx.createLinearGradient(0, hy, 0, hy + 170);
      dark.addColorStop(0, 'rgba(0,0,0,0)');
      dark.addColorStop(1, 'rgba(0,0,0,0.92)');
      ctx.fillStyle = dark;
      ctx.fillRect(p[0], hy, q[0] - p[0], v.y1 - hy);
    }
    level.runs.forEach(function (run) {
      if (run[run.length - 1][0] < v.x0 || run[0][0] > v.x1) return;
      var a = 0, b = run.length - 1;
      while (a < b - 1 && run[a + 1][0] < v.x0) a++;
      while (b > a + 1 && run[b - 1][0] > v.x1) b--;
      var top = 1e9, i;
      for (i = a; i <= b; i++) top = Math.min(top, run[i][1]);
      var trace = function (dy) {
        ctx.beginPath();
        ctx.moveTo(run[a][0], run[a][1] + dy);
        for (i = a + 1; i <= b; i++) ctx.lineTo(run[i][0], run[i][1] + dy);
      };
      // Soil
      trace(0);
      ctx.lineTo(run[b][0], v.y1);
      ctx.lineTo(run[a][0], v.y1);
      ctx.closePath();
      var g = ctx.createLinearGradient(0, top, 0, top + 420);
      g.addColorStop(0, land[1]);
      g.addColorStop(1, land[2]);
      ctx.fillStyle = g;
      ctx.fill();
      // Faint light seams that follow the surface
      ctx.strokeStyle = Bikes.hexA(t.color, 0.17); ctx.lineWidth = 2;
      trace(46); ctx.stroke();
      ctx.strokeStyle = Bikes.hexA(t.color, 0.09);
      trace(96); ctx.stroke();
      trace(160); ctx.stroke();
      // Packed surface, then the neon edge: wide and faint to thin and bright
      trace(7); ctx.strokeStyle = Bikes.mix(land[0], land[1], 0.35); ctx.lineWidth = 13; ctx.stroke();
      trace(0); self._neonStroke(t.color, 1);
    });
  };

  Renderer.prototype._neonStroke = function (color, k) {
    var ctx = this.ctx;
    ctx.strokeStyle = Bikes.hexA(color, 0.14); ctx.lineWidth = 17 * k; ctx.stroke();
    ctx.strokeStyle = Bikes.hexA(color, 0.3); ctx.lineWidth = 8 * k; ctx.stroke();
    ctx.strokeStyle = Bikes.mix(color, '#ffffff', 0.35); ctx.lineWidth = 3 * k; ctx.stroke();
  };

  // Track-side props at fixed places (pseudo random from the position)
  Renderer.prototype._drawProps = function (level) {
    var v = this.view, props = this.scenery.props, from = Math.floor(v.x0 / 170) - 1, to = Math.ceil(v.x1 / 170);
    this.ctx.globalAlpha = 0.85;
    for (var i = from; i <= to; i++) {
      var r = Math.abs(Math.sin(i * 12.9898 + level.id * 78.233) * 43758.5453) % 1;
      if (r > 0.62) continue;
      var x = i * 170 + r * 150, y = Levels.heightAt(level, x), p = props[Math.floor(r * 97) % 3];
      if (y !== null) this.ctx.drawImage(p.c, x - p.w / 2, y - p.h + 5, p.w, p.h);
    }
    this.ctx.globalAlpha = 1;
  };

  // Back half before the bike, front half after it, so the bike rides through the loop.
  Renderer.prototype.drawLoops = function (level, half) {
    var ctx = this.ctx, self = this;
    level.loops.forEach(function (l) {
      if (!self.sees(l.cx, l.r + 40)) return;
      var pts = l[half];
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.lineCap = 'butt';
      ctx.strokeStyle = level.theme.land[2]; ctx.lineWidth = 24; ctx.stroke();
      ctx.strokeStyle = level.theme.land[1]; ctx.lineWidth = 18; ctx.stroke();
      ctx.setLineDash([5, 15]);
      ctx.strokeStyle = Bikes.hexA(level.theme.alt, 0.85); ctx.lineWidth = 10; ctx.stroke();
      ctx.setLineDash([]);
      self._neonStroke(level.theme.color, 0.9);
    });
  };

  Renderer.prototype.drawPads = function (level, time) {
    var ctx = this.ctx, self = this, phase = this.calm ? 0 : (time * 0.004) % 1;
    level.pads.forEach(function (p) {
      if (!self.sees(p.x, 80)) return;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = 'rgba(89,216,255,0.2)';
      ctx.fillRect(-p.w / 2, -26, p.w, 26);
      ctx.fillStyle = '#0d2a3a';
      ctx.fillRect(-p.w / 2 - 4, -5, p.w + 8, 9);
      for (var i = 0; i < 3; i++) {
        var x = -p.w / 2 + 6 + i * 22;
        ctx.globalAlpha = 0.4 + 0.6 * Math.max(0, 1 - Math.abs(phase * 3 - i));
        ctx.fillStyle = '#8fe8ff';
        ctx.beginPath(); ctx.moveTo(x, -22); ctx.lineTo(x + 8, -22); ctx.lineTo(x + 18, -13); ctx.lineTo(x + 8, -4); ctx.lineTo(x, -4); ctx.lineTo(x + 10, -13); ctx.fill();
      }
      ctx.restore();
    });
  };

  Renderer.prototype.drawLasers = function (level, time) {
    var ctx = this.ctx, self = this, color = '#ff2b4e';
    (level.lasers || []).forEach(function (l) {
      if (!self.sees(l.x, 40)) return;
      var flick = 0.8 + 0.2 * Math.sin(time * 0.03 + l.x);
      ctx.beginPath(); ctx.moveTo(l.x, l.y - 3); ctx.lineTo(l.x, l.y - l.h);
      ctx.lineCap = 'round';
      ctx.strokeStyle = Bikes.hexA(color, 0.2 * flick); ctx.lineWidth = 26; ctx.stroke();
      ctx.strokeStyle = Bikes.hexA(color, 0.55); ctx.lineWidth = 12; ctx.stroke();
      ctx.strokeStyle = '#ffe3e8'; ctx.lineWidth = 4; ctx.stroke();
      ctx.fillStyle = '#2a2f40'; ctx.fillRect(l.x - 13, l.y - 6, 26, 9);
      ctx.fillStyle = color; ctx.fillRect(l.x - 9, l.y - 4, 18, 3);
      // Arrow: jump here
      var bob = self.calm ? 0 : Math.sin(time * 0.008) * 4, y = l.y - l.h - 42 + bob;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.moveTo(l.x, y - 12); ctx.lineTo(l.x + 11, y); ctx.lineTo(l.x + 4, y); ctx.lineTo(l.x + 4, y + 10); ctx.lineTo(l.x - 4, y + 10); ctx.lineTo(l.x - 4, y); ctx.lineTo(l.x - 11, y); ctx.fill();
    });
  };

  // ---------- Cached glow sprites ----------
  Renderer.prototype._sprite = function (key, size, paint) {
    var s = this.sprites[key];
    if (!s) {
      s = document.createElement('canvas');
      s.width = s.height = size * 2;
      var g = s.getContext('2d');
      g.scale(2, 2); g.translate(size / 2, size / 2);
      paint(g, size / 2);
      this.sprites[key] = s;
    }
    return s;
  };

  function halo(g, r, color, a) {
    var c = g.createRadialGradient(0, 0, 0, 0, 0, r);
    c.addColorStop(0, Bikes.hexA(color, a)); c.addColorStop(1, Bikes.hexA(color, 0));
    g.fillStyle = c; g.fillRect(-r, -r, r * 2, r * 2);
  }

  function gemShape(g, r) {
    g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.72, -r * 0.25); g.lineTo(0, r); g.lineTo(-r * 0.72, -r * 0.25); g.closePath();
  }

  Renderer.prototype._stamp = function (img, x, y, w, h) { this.ctx.drawImage(img, x - w / 2, y - h / 2, w, h); };

  Renderer.prototype.drawPickups = function (level, engine, time) {
    var i, o, bob;
    var coin = this._sprite('coin', 44, function (g, R) {
      halo(g, R, '#ffd83d', 0.5);
      g.fillStyle = '#b87900'; g.beginPath(); g.arc(0, 1.2, 9, 0, 7); g.fill();
      g.fillStyle = '#ffe14f'; g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill();
      g.strokeStyle = '#fff6b8'; g.lineWidth = 1.4; g.beginPath(); g.arc(0, 0, 6.2, 0, 7); g.stroke();
      g.fillStyle = '#c98a00'; g.save(); g.rotate(Math.PI / 4); g.fillRect(-2.6, -2.6, 5.2, 5.2); g.restore();
    });
    var gem = this._sprite('gem', 100, function (g, R) {
      halo(g, R, '#5df2ff', 0.6);
      gemShape(g, 20); g.fillStyle = '#27c4e8'; g.fill();
      g.fillStyle = '#c9fbff'; g.beginPath(); g.moveTo(0, -20); g.lineTo(6, -5); g.lineTo(-6, -5); g.fill();
      g.fillStyle = '#7cecff'; g.beginPath(); g.moveTo(-6, -5); g.lineTo(6, -5); g.lineTo(0, 20); g.fill();
      gemShape(g, 20); g.strokeStyle = '#ffffff'; g.lineWidth = 1.6; g.stroke();
    });
    for (i = 0; i < level.coins.length; i++) {
      o = level.coins[i];
      if (engine.coinsTaken[i] || !this.sees(o.x, 30)) continue;
      var turn = this.calm ? 1 : Math.abs(Math.cos(time * 0.004 + o.x * 0.01)) * 0.75 + 0.25;
      this._stamp(coin, o.x, o.y, 44 * turn, 44);
    }
    for (i = 0; i < level.gems.length; i++) {
      o = level.gems[i];
      if (engine.gemsTaken[i] || !this.sees(o.x, 60)) continue;
      bob = this.calm ? 0 : Math.sin(time * 0.004 + i) * 5;
      this._stamp(gem, o.x, o.y + bob, 100, 100);
    }
  };

  // Light gates: checkpoints and the finish
  Renderer.prototype.drawGates = function (level, engine, time) {
    var ctx = this.ctx, i;
    for (i = 0; i < level.checkpoints.length; i++) {
      var c = level.checkpoints[i], done = i <= engine.checkpoint, col = done ? '#4dff9d' : '#8aa0c8';
      if (!this.sees(c.x, 60)) continue;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x, c.y - 120);
      ctx.strokeStyle = Bikes.hexA(col, 0.25); ctx.lineWidth = 12; ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.stroke();
      ctx.fillStyle = Bikes.hexA(col, 0.9);
      ctx.beginPath(); ctx.moveTo(c.x + 3, c.y - 120);
      var wave = this.calm ? 0 : Math.sin(time * 0.006) * 4;
      ctx.quadraticCurveTo(c.x + 22, c.y - 124 + wave, c.x + 46, c.y - 104); ctx.quadraticCurveTo(c.x + 22, c.y - 100 + wave, c.x + 3, c.y - 86); ctx.fill();
    }
    var x = level.finishX, y = level.finishY, W = 90;
    if (!this.sees(x, 220)) return;
    ctx.fillStyle = 'rgba(255,215,90,0.13)';
    ctx.fillRect(x, y - 190, W, 190);
    [x, x + W].forEach(function (px) {
      ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px, y - 205);
      ctx.strokeStyle = 'rgba(255,215,90,0.3)'; ctx.lineWidth = 16; ctx.stroke();
      ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 5; ctx.stroke();
    });
    var n = 12, s = (W + 24) / n;
    for (var r = 0; r < 4; r++) for (i = 0; i < n; i++) {
      ctx.fillStyle = (r + i) % 2 ? '#10131f' : '#ffffff';
      ctx.fillRect(x - 12 + i * s, y - 238 + r * s, s + 0.4, s + 0.4);
    }
    ctx.strokeStyle = '#ffd75a'; ctx.lineWidth = 2.5;
    ctx.strokeRect(x - 12, y - 238, W + 24, s * 4);
  };

  // ---------- Bike + effects ----------
  Renderer.prototype.drawBike = function (bikeIndex, rd, input, dt, time) {
    var ctx = this.ctx, k = Math.min(1, dt * 0.014);
    var lean = (input.leanFwd ? 1 : 0) - (input.leanBack ? 1 : 0) || (rd.throttle < 0 ? 0.35 : 0);
    this.lean += (lean - this.lean) * k;
    this.stand += ((rd.onGround ? 0 : 1) - this.stand) * k;
    this._shadow(rd);
    ctx.save();
    ctx.translate(rd.chassis.x, rd.chassis.y);
    ctx.rotate(rd.chassis.angle);
    if (this.squash > 0.01) { ctx.translate(0, 40); ctx.scale(1 + this.squash * 0.07, 1 - this.squash * 0.12); ctx.translate(0, -40); }
    Bikes.draw(ctx, bikeIndex, {
      rearTravel: rd.rearTravel, frontTravel: rd.frontTravel,
      rearAngle: rd.rear.angle - rd.chassis.angle, frontAngle: rd.front.angle - rd.chassis.angle,
      lean: this.lean, stand: this.stand, crouch: clamp((rd.speed - 6) / 7, 0, 1),
      throttle: rd.throttle, boost: rd.boost, time: time
    });
    ctx.restore();
  };

  Renderer.prototype._shadow = function (rd) {
    var y = Levels.heightAt(this.level, rd.chassis.x), ctx = this.ctx;
    if (y === null) return;
    var high = clamp((y - rd.chassis.y - 40) / 260, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,' + 0.42 * (1 - high * 0.75) + ')';
    ctx.beginPath(); ctx.ellipse(rd.chassis.x, y + 5, 46 - high * 20, 5, 0, 0, 7); ctx.fill();
  };

  Renderer.prototype.drawGhost = function (g) {
    if (!g || !this.sees(g.x, 80)) return;
    var ctx = this.ctx;
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle);
    Bikes.drawGhost(ctx, g.bike, 0.34);
    ctx.restore();
  };

  Renderer.prototype._add = function (p) { if (this.particles.length < 260) this.particles.push(p); };

  // Dust and sparks from the driven wheel, light trail while boosting
  Renderer.prototype.spawnRide = function (rd, theme) {
    var n = rd.rearGround && rd.throttle > 0 ? (rd.speed < 5 ? 2 : 1) : 0;
    if (rd.rearGround && rd.throttle < 0 && rd.speed > 2) n = 2;
    for (var i = 0; i < n; i++) {
      this._add({ x: rd.rear.x - 6, y: rd.rear.y + 16, vx: -rd.vx * 0.12 - Math.random() * 1.6, vy: -Math.random() * 1.7, g: -0.01, life: 1, decay: 0.032, size: 4 + Math.random() * 5, grow: 0.35, color: theme.land[0], alpha: 0.32 });
    }
    if (rd.speed > 9 && rd.rearGround && Math.random() < 0.35) {
      this._add({ x: rd.rear.x, y: rd.rear.y + 17, vx: -2 - Math.random() * 3, vy: -1 - Math.random() * 2.4, g: 0.16, life: 1, decay: 0.045, size: 1.8, grow: 0, color: theme.color, alpha: 1, add: true });
    }
    this.trail.push({ x: rd.rear.x, y: rd.rear.y, on: rd.boost || rd.speed > 11 });
    if (this.trail.length > 26) this.trail.shift();
  };

  Renderer.prototype.burst = function (x, y, color, n, power, square) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.28, v = power * (0.3 + Math.random() * 0.7);
      this._add({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - power * 0.25, g: square ? 0.14 : 0.03, life: 1, decay: 0.018 + Math.random() * 0.022, size: square ? 3 + Math.random() * 5 : 2 + Math.random() * 2.5, grow: 0, color: color, alpha: 1, add: !square, square: square });
    }
  };

  Renderer.prototype.landing = function (rd, impact, theme) {
    if (impact > 3) this.squash = clamp((impact - 2) / 11, 0, 1);
    if (impact > 7) this.shake = Math.min(13, impact * 0.75);
    for (var i = 0; i < Math.min(16, impact * 1.6); i++) {
      var side = i % 2 ? 1 : -1;
      this._add({ x: rd.chassis.x + side * 28, y: rd.rear.y + 16, vx: side * Math.random() * 3.4 + rd.vx * 0.25, vy: -Math.random() * 1.6, g: -0.01, life: 1, decay: 0.03, size: 5 + Math.random() * 6, grow: 0.45, color: theme.land[0], alpha: 0.4 });
    }
  };

  Renderer.prototype.popup = function (x, y, text, color, size) {
    this.popups.push({ x: x, y: y, text: text, color: color, size: size || 20, life: 1 });
    if (this.popups.length > 5) this.popups.shift();
  };

  // One physics tick of all effects
  Renderer.prototype.tickEffects = function () {
    var i, p;
    for (i = this.particles.length - 1; i >= 0; i--) {
      p = this.particles[i];
      p.x += p.vx; p.y += p.vy; p.vy += p.g; p.vx *= 0.985; p.size += p.grow; p.life -= p.decay;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (i = this.popups.length - 1; i >= 0; i--) {
      this.popups[i].life -= 0.0125;
      if (this.popups[i].life <= 0) this.popups.splice(i, 1);
    }
  };

  Renderer.prototype.drawTrail = function (color) {
    var ctx = this.ctx, t = this.trail;
    ctx.lineCap = 'butt';
    for (var i = 1; i < t.length; i++) {
      if (!t[i].on || Math.abs(t[i].x - t[i - 1].x) > 90) continue;
      ctx.strokeStyle = Bikes.hexA(color, 0.5 * i / t.length);
      ctx.lineWidth = 9 * i / t.length;
      ctx.beginPath(); ctx.moveTo(t[i - 1].x, t[i - 1].y + 4); ctx.lineTo(t[i].x, t[i].y + 4); ctx.stroke();
    }
  };

  Renderer.prototype.drawEffects = function () {
    var ctx = this.ctx, i, p;
    ctx.save();
    for (i = 0; i < this.particles.length; i++) {
      p = this.particles[i];
      ctx.globalAlpha = Math.max(0, p.life) * p.alpha;
      ctx.globalCompositeOperation = p.add ? 'lighter' : 'source-over';
      ctx.fillStyle = p.color;
      if (p.square) { ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); continue; }
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
    }
    ctx.restore();
  };

  // Names of tricks float above the bike; dark outline keeps them readable on every world.
  Renderer.prototype.drawPopups = function (rd) {
    var ctx = this.ctx, z = this.camera.zoom, n = this.popups.length;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (var i = 0; i < n; i++) {
      var p = this.popups[i], pop = this.calm ? 1 : 1 + Math.max(0, p.life - 0.88) * 3;
      ctx.globalAlpha = Math.min(1, p.life * 3);
      ctx.font = '900 ' + p.size * pop / z + "px 'Orbitron', monospace";
      var x = rd.chassis.x, y = rd.chassis.y - (88 + (n - 1 - i) * 30 + (1 - p.life) * 26) / Math.min(1, z);
      ctx.strokeStyle = 'rgba(5,6,16,0.85)'; ctx.lineWidth = 6 / z;
      ctx.strokeText(p.text, x, y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, x, y);
    }
    ctx.restore();
  };

  Renderer.prototype.drawSpeedLines = function (speed, boost, time) {
    if (this.calm || (speed < 11.5 && !boost)) return;
    var ctx = this.ctx, w = this.width, h = this.height, a = boost ? 0.3 : 0.16;
    ctx.strokeStyle = 'rgba(255,255,255,' + a + ')';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (var i = 0; i < 12; i++) {
      var y = ((i * 137.5) % 100) / 100 * h * 0.85, x = w - ((time * (1.4 + (i % 4) * 0.35) + i * 331) % (w + 260));
      ctx.moveTo(x, y); ctx.lineTo(x + 110 + (i % 3) * 50, y);
    }
    ctx.stroke();
  };

  Renderer.prototype.clearEffects = function () {
    this.particles = []; this.trail = []; this.popups = [];
    this.shake = this.squash = this.lean = this.stand = 0;
  };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  Renderer.fmtTime = function (t) {
    var m = Math.floor(t / 60), s = Math.floor(t % 60), c = Math.floor((t * 100) % 100);
    return (m > 0 ? m + ':' + pad2(s) : s) + '.' + pad2(c);
  };
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  global.Renderer = Renderer;
})(window);
