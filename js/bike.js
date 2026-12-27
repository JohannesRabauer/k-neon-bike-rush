/* bike.js - Motorcycle definitions, stats, upgrades and canvas drawing */
(function (global) {
  'use strict';

  var UPGRADE_COSTS = [100, 250, 500, 1000, 2000];
  var MAX_UPGRADE = 5;
  var STAT_KEYS = ['acceleration', 'topSpeed', 'braking', 'jump', 'grip'];

  var DEFS = [
    {
      id: 0,
      name: 'Crimson Flash',
      style: 'streetfighter',
      color: '#ff003c',
      glow: '#ff6680',
      metal: '#aab3c7',
      seat: '#121524',
      desc: 'Streetfighter with a compact frame and hard acceleration.',
      stats: { acceleration: 1.15, topSpeed: 1.0, braking: 0.95, jump: 1.0, grip: 0.95 }
    },
    {
      id: 1,
      name: 'Teal Storm',
      style: 'superbike',
      color: '#00ffff',
      glow: '#80ffff',
      metal: '#c3d1dd',
      seat: '#0f1520',
      desc: 'Low superbike with long fairings built for high-speed stability.',
      stats: { acceleration: 1.0, topSpeed: 1.2, braking: 1.0, jump: 0.95, grip: 1.0 }
    },
    {
      id: 2,
      name: 'Violet Phantom',
      style: 'scrambler',
      color: '#bf00ff',
      glow: '#df80ff',
      metal: '#b7afc8',
      seat: '#171322',
      desc: 'Tall scrambler with longer suspension and heavy grip.',
      stats: { acceleration: 0.95, topSpeed: 0.95, braking: 1.2, jump: 0.95, grip: 1.2 }
    },
    {
      id: 3,
      name: 'Solar Blaze',
      style: 'hyperbike',
      color: '#ffee00',
      glow: '#fff380',
      metal: '#d5ca8d',
      seat: '#19160e',
      desc: 'Futuristic hyperbike with agile geometry and huge jump energy.',
      stats: { acceleration: 1.05, topSpeed: 1.05, braking: 1.0, jump: 1.25, grip: 1.05 }
    }
  ];

  var Bikes = {
    DEFS: DEFS,
    STAT_KEYS: STAT_KEYS,
    UPGRADE_COSTS: UPGRADE_COSTS,
    MAX_UPGRADE: MAX_UPGRADE,

    get: function (i) { return DEFS[i]; },

    upgradeCost: function (currentLevel) {
      if (currentLevel >= MAX_UPGRADE) return null;
      return UPGRADE_COSTS[currentLevel];
    },

    effectiveStats: function (bikeIndex) {
      var def = DEFS[bikeIndex];
      var up = global.Save.getUpgrades(bikeIndex);
      var out = {};
      STAT_KEYS.forEach(function (k) {
        out[k] = def.stats[k] * (1 + 0.12 * (up[k] || 0));
      });
      return out;
    },

    // Draw the bike with its rider around the chassis centre, front wheel to the right.
    // Body and wheels are cached sprites (the glow is baked in once); arms, fork and rider move.
    draw: function (ctx, bikeIndex, opts) {
      opts = opts || {};
      var def = DEFS[bikeIndex], art = sprites(bikeIndex);
      var rt = opts.rearTravel === undefined ? 24 : opts.rearTravel;
      var ft = opts.frontTravel === undefined ? 24 : opts.frontTravel;
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      stamp(ctx, art.halo, 0, 14);
      if (opts.boost || opts.throttle > 0) drawFlame(ctx, def, opts.boost, opts.time || 0);

      // Swing arm and fork follow the suspension
      line(ctx, [[-4, 10], [-31, rt]], '#0c0e17', 8);
      line(ctx, [[-4, 10], [-31, rt]], def.metal, 4);
      line(ctx, [[-14, -4], [-20, (10 + rt * 2) / 3]], def.glow, 3);
      wheel(ctx, art.wheel, -31, rt, opts.rearAngle || 0);
      line(ctx, [[18, -16], [31, ft]], '#0c0e17', 8);
      line(ctx, [[18, -16], [24.5, (ft - 16) / 2]], def.color, 5);
      wheel(ctx, art.wheel, 31, ft, opts.frontAngle || 0);
      line(ctx, [[25, (ft - 14) / 2], [31, ft]], def.metal, 3.4);

      stamp(ctx, art.body, 0, 0);
      if (!opts.noRider) drawRider(ctx, def, opts.lean || 0, opts.crouch || 0, opts.stand || 0);
      ctx.restore();
    },

    // A cheap one-colour bike for the ghost.
    drawGhost: function (ctx, bikeIndex, alpha) {
      var art = sprites(bikeIndex);
      if (!art.ghost) {
        art.ghost = sprite(130, 120, 65, 70, function (g) {
          Bikes.draw(g, bikeIndex, {});
          g.globalCompositeOperation = 'source-in';
          g.fillStyle = '#d6f3ff';
          g.fillRect(-65, -70, 130, 120);
        });
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      stamp(ctx, art.ghost, 0, 0);
      ctx.restore();
    }
  };

  // ---------- Sprite cache ----------
  var RES = 3, cache = {};

  function sprite(w, h, ox, oy, paint) {
    var c = document.createElement('canvas');
    c.width = w * RES; c.height = h * RES;
    var g = c.getContext('2d');
    g.scale(RES, RES);
    g.translate(ox, oy);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    paint(g);
    return { img: c, w: w, h: h, ox: ox, oy: oy };
  }

  function stamp(ctx, s, x, y) { ctx.drawImage(s.img, x - s.ox, y - s.oy, s.w, s.h); }

  function wheel(ctx, s, x, y, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    stamp(ctx, s, 0, 0);
    ctx.restore();
  }

  function sprites(i) {
    if (cache[i]) return cache[i];
    var def = DEFS[i];
    cache[i] = {
      halo: sprite(160, 110, 80, 55, function (g) {
        g.scale(1, 0.62);
        var r = g.createRadialGradient(0, 0, 0, 0, 0, 78);
        r.addColorStop(0, hexA(def.glow, 0.34));
        r.addColorStop(1, hexA(def.glow, 0));
        g.fillStyle = r;
        g.fillRect(-80, -90, 160, 180);
      }),
      wheel: sprite(56, 56, 28, 28, function (g) { paintWheel(g, def); }),
      body: sprite(140, 100, 70, 60, function (g) { BODIES[def.style](g, def); })
    };
    return cache[i];
  }

  // ---------- Painting ----------
  function path(d) { return new Path2D(d); }

  function shape(g, d, fill, edge, width) {
    var p = path(d);
    if (fill) { g.fillStyle = fill; g.fill(p); }
    if (edge) { g.strokeStyle = edge; g.lineWidth = width || 1.2; g.stroke(p); }
  }

  function neon(g, d, color, width) {
    g.save();
    g.shadowColor = color;
    g.shadowBlur = 7 * RES;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke(path(d));
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = width * 0.4;
    g.stroke(path(d));
    g.restore();
  }

  function paintOf(g, color, y0, y1) {
    var p = g.createLinearGradient(0, y0, 0, y1);
    p.addColorStop(0, mix(color, '#ffffff', 0.55));
    p.addColorStop(0.35, color);
    p.addColorStop(1, mix(color, '#05060c', 0.6));
    return p;
  }

  function paintWheel(g, def) {
    var i, a, hub = def.style === 'hyperbike';
    // Tyre with tread blocks
    g.fillStyle = '#0b0d15';
    g.beginPath(); g.arc(0, 0, 18, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2b3042'; g.lineWidth = 1.6;
    g.setLineDash([3.2, 2.2]);
    g.beginPath(); g.arc(0, 0, 17, 0, Math.PI * 2); g.stroke();
    g.setLineDash([]);
    // Glowing rim
    g.save();
    g.shadowColor = def.glow; g.shadowBlur = 7 * RES;
    g.strokeStyle = def.color; g.lineWidth = hub ? 3.4 : 2.4;
    g.beginPath(); g.arc(0, 0, 12.6, 0, Math.PI * 2); g.stroke();
    g.restore();
    if (hub) {
      g.fillStyle = '#171a26';
      g.beginPath(); g.arc(0, 0, 9.8, 0, Math.PI * 2); g.fill();
      g.strokeStyle = def.glow; g.lineWidth = 1.6;
      for (i = 0; i < 3; i++) { a = i * Math.PI * 2 / 3; g.beginPath(); g.arc(0, 0, 6.6, a, a + 1.2); g.stroke(); }
    } else {
      var n = def.style === 'scrambler' ? 10 : 5;
      g.strokeStyle = def.metal; g.lineWidth = n > 5 ? 0.9 : 2;
      for (i = 0; i < n; i++) {
        a = i * Math.PI * 2 / n;
        g.beginPath(); g.moveTo(Math.cos(a) * 3, Math.sin(a) * 3);
        g.lineTo(Math.cos(a + 0.18) * 11, Math.sin(a + 0.18) * 11); g.stroke();
      }
      g.strokeStyle = mix(def.metal, '#05060c', 0.45); g.lineWidth = 1.4;
      g.beginPath(); g.arc(0, 0, 6.8, 0, Math.PI * 2); g.stroke();
    }
    g.fillStyle = def.metal;
    g.beginPath(); g.arc(0, 0, 3, 0, Math.PI * 2); g.fill();
  }

  function engine(g, def, fins) {
    shape(g, 'M-12 2 L8 0 L13 9 L9 18 L-9 18 L-14 10 Z', '#1b1f2d', '#3a4158', 1);
    g.strokeStyle = def.metal; g.lineWidth = 1.1;
    for (var i = 0; i < fins; i++) { g.beginPath(); g.moveTo(-6, 3.5 + i * 2.6); g.lineTo(9, 2.6 + i * 2.6); g.stroke(); }
    g.fillStyle = mix(def.metal, '#05060c', 0.35);
    g.beginPath(); g.arc(-5, 12, 4.6, 0, Math.PI * 2); g.fill();
    g.strokeStyle = def.color; g.lineWidth = 1.1; g.stroke();
  }

  function lamp(g, x, y, r) {
    g.save();
    g.shadowColor = '#fff6cf'; g.shadowBlur = 9 * RES;
    g.fillStyle = '#fffbe8';
    g.beginPath(); g.ellipse(x, y, r, r * 0.75, 0.3, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  var BODIES = {
    // Naked bike: trellis frame, sharp tank, short raised tail
    streetfighter: function (g, d) {
      shape(g, 'M-10 15 C-22 18 -30 16 -40 7 L-38 2 C-28 11 -20 12 -9 10 Z', d.metal, '#4b5368', 1);
      engine(g, d, 4);
      neon(g, 'M18 -14 L2 1 L-9 9 M18 -14 L10 3 M2 1 L4 -9 L-13 -5 L-9 9', d.color, 2.2);
      shape(g, 'M-38 -20 L-16 -12 L-7 -8 L-12 -3 L-24 -7 Z', paintOf(g, d.color, -20, -2), '#0b0d15', 0.8);
      shape(g, 'M-25 -16 C-17 -14 -12 -12 -5 -12 L-7 -7 L-17 -11 Z', d.seat);
      shape(g, 'M-7 -8 L-3 -19 C4 -24 12 -23 19 -17 L21 -10 L9 -5 Z', paintOf(g, d.color, -23, -4), '#0b0d15', 0.8);
      shape(g, 'M1 -15 L14 -17 L8 -10 Z', hexA('#05060c', 0.45));
      shape(g, 'M17 -22 L28 -19 L31 -11 L22 -9 Z', '#171a27', d.color, 1);
      lamp(g, 28, -14, 2.6);
      neon(g, 'M-38 -20 L-31 -17.5', '#ff3b3b', 2.2);
    },
    // Full fairing, long nose, screen
    superbike: function (g, d) {
      shape(g, 'M-8 16 L-36 14 L-37 9 L-10 9 Z', d.metal, '#4b5368', 1);
      shape(g, 'M-42 -19 L-17 -13 L-6 -8 L-10 -1 L-24 -7 Z', paintOf(g, d.color, -19, 0), '#0b0d15', 0.8);
      shape(g, 'M-26 -16 L-15 -12 L-5 -11 L-7 -7 L-17 -10 Z', d.seat);
      shape(g, 'M-7 -9 C-4 -20 6 -24 16 -20 L20 -11 L4 -5 Z', paintOf(g, d.color, -23, -4), '#0b0d15', 0.8);
      shape(g, 'M12 -20 C24 -22 33 -17 40 -8 C33 -4 27 -1 23 6 C17 14 6 18 -11 18 L-13 11 C-4 9 2 4 6 -6 Z', paintOf(g, d.color, -20, 20), '#0b0d15', 0.8);
      shape(g, 'M12 2 C17 1 21 0 24 -4 C21 5 14 11 4 13 C8 10 11 6 12 2 Z', hexA('#05060c', 0.65));
      shape(g, 'M13 -21 C20 -29 28 -24 33 -15 L22 -17 Z', hexA('#bff6ff', 0.45), '#e8fdff', 0.8);
      neon(g, 'M-11 15 C6 15 16 10 21 2 C25 -4 31 -6 37 -8', d.glow, 1.3);
      lamp(g, 34, -10, 2.8);
      neon(g, 'M-42 -19 L-34 -17', '#ff3b3b', 2.2);
    },
    // Tall scrambler: bench seat, high pipe, big mudguard, round lamp
    scrambler: function (g, d) {
      engine(g, d, 6);
      neon(g, 'M18 -14 L6 -6 L-10 8 M18 -14 L13 6 L8 16', d.color, 2);
      shape(g, 'M-3 3 C-16 1 -24 -1 -42 -7 L-41 -13 C-26 -7 -16 -5 -2 -3 Z', d.metal, '#4b5368', 1);
      shape(g, 'M-39 -16 C-30 -21 -14 -17 -4 -16 L-4 -10 C-16 -10 -28 -10 -38 -11 Z', d.seat, '#3a3350', 1);
      shape(g, 'M-6 -10 C-6 -20 4 -26 14 -22 C19 -20 20 -14 17 -9 C10 -5 0 -5 -6 -10 Z', paintOf(g, d.color, -25, -4), '#0b0d15', 0.8);
      shape(g, 'M-3 -13 C4 -16 11 -16 17 -14 L16 -11 C10 -12 3 -12 -3 -10 Z', hexA('#ffffff', 0.5));
      shape(g, 'M20 -3 C28 -6 40 -2 46 8 C38 2 28 1 20 3 Z', paintOf(g, d.color, -5, 9), '#0b0d15', 0.8);
      shape(g, 'M-46 -8 C-40 -14 -34 -14 -30 -12 L-33 -9 C-38 -10 -42 -8 -46 -8 Z', paintOf(g, d.color, -14, -4));
      shape(g, 'M20 -20 h7 v10 h-7 Z', '#171a27', d.metal, 1);
      lamp(g, 27, -15, 3.8);
    },
    // One sweeping shell with light bands
    hyperbike: function (g, d) {
      shape(g, 'M-46 -6 C-36 -24 -18 -14 -6 -12 C2 -24 18 -24 27 -15 C36 -10 42 -2 44 8 C34 -2 26 2 20 10 C14 18 -6 20 -14 16 C-20 6 -32 0 -46 -6 Z', '#12141f', '#2d3245', 1);
      shape(g, 'M-46 -6 C-36 -24 -18 -14 -6 -12 C2 -24 18 -24 27 -15 C36 -10 42 -2 44 8 C36 -4 26 -8 14 -6 C0 -3 -24 -2 -46 -6 Z', paintOf(g, d.color, -23, 4), '#0b0d15', 0.8);
      shape(g, 'M-24 -16 C-16 -15 -11 -13 -5 -13 L-7 -8 C-14 -8 -20 -10 -24 -16 Z', d.seat);
      neon(g, 'M-40 -4 C-20 0 2 0 14 -3 C26 -5 36 0 42 6', d.color, 1.8);
      neon(g, 'M-10 13 C0 15 10 13 16 7', d.glow, 1.6);
      g.strokeStyle = hexA(d.color, 0.5); g.lineWidth = 1;
      [-6, 0, 6].forEach(function (x) { g.beginPath(); g.moveTo(x, 4); g.lineTo(x + 4, 10); g.stroke(); });
      shape(g, 'M12 -21 C20 -27 27 -21 31 -13 L20 -16 Z', hexA('#fff8c9', 0.45), '#fffbe0', 0.8);
      lamp(g, 37, -5, 2.8);
    }
  };

  function drawFlame(ctx, def, boost, time) {
    var len = (boost ? 34 : 9) + Math.sin(time * 0.09) * (boost ? 7 : 3);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = hexA(boost ? '#59d8ff' : def.glow, boost ? 0.55 : 0.4);
    ctx.beginPath(); ctx.moveTo(-38, 3); ctx.quadraticCurveTo(-46 - len * 0.4, -4, -40 - len, 7); ctx.quadraticCurveTo(-46 - len * 0.4, 13, -38, 11); ctx.fill();
    if (boost) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.moveTo(-38, 5); ctx.lineTo(-40 - len * 0.5, 7); ctx.lineTo(-38, 9); ctx.fill();
    }
    ctx.restore();
  }

  // lean -1 (back) .. 1 (forward), crouch 0..1 with speed, stand 0..1 in the air
  function drawRider(ctx, def, lean, crouch, stand) {
    var hip = [-13 + lean * 5, -17 - stand * 6 + Math.abs(lean) * -1];
    var neck = [1 + lean * 9 + crouch * 5, -37 - stand * 4 + crouch * 5 + Math.max(0, lean) * 4];
    var head = [neck[0] + 5 + crouch * 2, neck[1] - 6 + crouch * 1.5];
    var hand = [15, -23], foot = [-5, 11];
    var knee = joint(hip, foot, 17, 17, 1), elbow = joint(neck, hand, 11, 12, 1);
    var suit = '#1c2032', dark = '#0a0c14';

    line(ctx, [hip, knee, foot], dark, 10);
    line(ctx, [hip, knee, foot], suit, 7.6);
    line(ctx, [knee, foot], hexA(def.color, 0.95), 1.6);
    line(ctx, [foot, [foot[0] + 6, foot[1] + 1.5]], '#e7ebf5', 4.4);
    // Torso with a light stripe on the back
    line(ctx, [hip, neck], dark, 15);
    line(ctx, [hip, neck], suit, 12.6);
    var bx = -(neck[1] - hip[1]), by = neck[0] - hip[0], bl = Math.sqrt(bx * bx + by * by) || 1;
    bx = -bx / bl * 3.6; by = -by / bl * 3.6;
    line(ctx, [[hip[0] + bx, hip[1] + by], [neck[0] + bx, neck[1] + by]], def.color, 2);
    line(ctx, [neck, elbow, hand], dark, 7.6);
    line(ctx, [neck, elbow, hand], mix(suit, def.color, 0.3), 5.4);
    line(ctx, [hand, [hand[0] + 2.4, hand[1] - 0.6]], '#e7ebf5', 4);
    // Helmet
    ctx.save();
    ctx.translate(head[0], head[1]);
    ctx.rotate(lean * 0.25 + crouch * 0.18);
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.arc(0, 0, 8.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = def.color;
    ctx.beginPath(); ctx.arc(0, 0, 7.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ctx.ellipse(-2, -4, 3.6, 1.8, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0a0f1c';
    ctx.beginPath(); ctx.moveTo(1, -3.4); ctx.lineTo(8, -2.6); ctx.quadraticCurveTo(8.6, 1.4, 6.4, 3.2); ctx.lineTo(1.6, 2.4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = def.glow; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(3, -2); ctx.lineTo(7.4, -1.4); ctx.stroke();
    ctx.restore();
  }

  // Middle joint of a two-part limb from a to b
  function joint(a, b, l1, l2, side) {
    var dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(l1 + l2 - 0.1, Math.sqrt(dx * dx + dy * dy) || 1);
    var along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), off = Math.sqrt(Math.max(0, l1 * l1 - along * along)) * side;
    return [a[0] + dx / d * along + dy / d * off, a[1] + dy / d * along - dx / d * off];
  }

  function line(ctx, pts, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }

  function rgb(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [0, 2, 4].map(function (i) { return parseInt(h.substring(i, i + 2), 16); });
  }
  function hexA(hex, a) { return 'rgba(' + rgb(hex).join(',') + ',' + a + ')'; }
  function mix(a, b, t) {
    var p = rgb(a), q = rgb(b);
    return '#' + p.map(function (v, i) { return ('0' + Math.round(v + (q[i] - v) * t).toString(16)).slice(-2); }).join('');
  }

  Bikes.hexA = hexA;
  Bikes.mix = mix;
  global.Bikes = Bikes;
})(window);
