/* scenery.js - Parallax backdrops and weather for the ten worlds.
   Every layer is painted once into its own canvas and then only copied, so it stays cheap on phones. */
(function (global) {
  'use strict';

  var TILE = 1500;

  function rngOf(seed) {
    return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  }

  function canvas(w, h, scale) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    var g = c.getContext('2d');
    g.scale(scale, scale);
    g.lineJoin = 'round';
    return { c: c, g: g };
  }

  function poly(g, pts) {
    g.beginPath();
    pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); });
    g.closePath();
    g.fill();
  }

  function stroke(g, pts, color, width) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); });
    g.stroke();
  }

  // Skyline shapes: s(g, x, base, size, random, fill, edge). Drawn around x, standing on base.
  var SHAPES = {
    city: function (g, x, b, s, r, fill, edge) {
      var w = s * (0.32 + r() * 0.3), h = s * (0.6 + r() * 1.1);
      g.fillStyle = fill;
      g.fillRect(x - w / 2, b - h, w, h);
      if (r() < 0.5) g.fillRect(x - w * 0.28, b - h - s * 0.12, w * 0.56, s * 0.13);
      else stroke(g, [[x, b - h], [x, b - h - s * 0.32]], fill, 3);
      stroke(g, [[x - w / 2, b], [x - w / 2, b - h], [x + w / 2, b - h]], edge, 1.6);
      g.fillStyle = edge;
      for (var y = b - h + 14; y < b - 10; y += 15) {
        for (var c = x - w / 2 + 8; c < x + w / 2 - 8; c += 12) if (r() < 0.34) g.fillRect(c, y, 5, 6);
      }
    },
    harbor: function (g, x, b, s, r, fill, edge) {
      var h = s * (0.7 + r() * 0.6), w = s * 0.5, i;
      if (r() < 0.55) {
        // Container crane
        stroke(g, [[x - w * 0.4, b], [x - w * 0.22, b - h], [x + w * 0.22, b - h], [x + w * 0.4, b]], fill, 9);
        stroke(g, [[x - w * 0.35, b - h * 0.45], [x + w * 0.35, b - h * 0.45]], fill, 7);
        stroke(g, [[x - w * 0.9, b - h], [x + w * 1.6, b - h]], fill, 10);
        stroke(g, [[x, b - h * 1.32], [x + w * 1.5, b - h]], fill, 3);
        stroke(g, [[x, b - h * 1.32], [x - w * 0.85, b - h]], fill, 3);
        stroke(g, [[x, b - h], [x, b - h * 1.32]], fill, 7);
        stroke(g, [[x - w * 0.9, b - h - 5], [x + w * 1.6, b - h - 5]], edge, 1.6);
        stroke(g, [[x + w, b - h], [x + w, b - h * 0.6]], edge, 1.2);
        g.fillStyle = edge;
        g.beginPath(); g.arc(x, b - h * 1.32, 4, 0, 7); g.fill();
      } else {
        for (i = 0; i < 5; i++) {
          var cx = x - s * 0.5 + (i % 3) * s * 0.34 + (i > 2 ? s * 0.16 : 0), cy = b - (i > 2 ? 2 : 1) * s * 0.17;
          g.fillStyle = fill; g.fillRect(cx, cy, s * 0.32, s * 0.17);
          g.strokeStyle = edge; g.lineWidth = 1.2; g.strokeRect(cx + 1, cy + 1, s * 0.32 - 2, s * 0.17 - 2);
        }
      }
    },
    mesa: function (g, x, b, s, r, fill, edge) {
      var w = s * (0.7 + r() * 0.9), h = s * (0.45 + r() * 0.75), t = w * (0.28 + r() * 0.12);
      g.fillStyle = fill;
      poly(g, [[x - w * 0.62, b], [x - t - 8, b - h * 0.45], [x - t, b - h], [x + t, b - h * 0.97], [x + t + 9, b - h * 0.42], [x + w * 0.62, b]]);
      stroke(g, [[x - t, b - h], [x + t, b - h * 0.97]], edge, 2);
      g.globalAlpha *= 0.45;
      stroke(g, [[x - t - 3, b - h * 0.78], [x + t + 3, b - h * 0.75]], edge, 1.4);
      stroke(g, [[x - t - 6, b - h * 0.58], [x + t + 6, b - h * 0.55]], edge, 1.2);
      g.globalAlpha /= 0.45;
    },
    peaks: function (g, x, b, s, r, fill, edge) {
      var w = s * (0.75 + r() * 0.6), h = s * (0.7 + r() * 0.9), k = (r() - 0.5) * w * 0.3, top = b - h;
      g.fillStyle = fill;
      poly(g, [[x - w * 0.65, b], [x + k, top], [x + w * 0.65, b]]);
      g.fillStyle = edge;
      g.globalAlpha *= 0.7;
      poly(g, [[x + k, top], [x + k - w * 0.16, top + h * 0.26], [x + k - w * 0.06, top + h * 0.21], [x + k + w * 0.02, top + h * 0.32], [x + k + w * 0.09, top + h * 0.2], [x + k + w * 0.15, top + h * 0.25]]);
      g.globalAlpha /= 0.7;
    },
    palms: function (g, x, b, s, r, fill, edge) {
      var h = s * (0.6 + r() * 0.75), bend = (r() - 0.5) * s * 0.3, tx = x + bend, ty = b - h, n = 7;
      g.strokeStyle = fill; g.lineWidth = Math.max(4, s * 0.05);
      g.beginPath(); g.moveTo(x, b); g.quadraticCurveTo(x, b - h * 0.6, tx, ty); g.stroke();
      for (var i = 0; i < n; i++) {
        var a = -Math.PI * (0.02 + 0.96 * i / (n - 1)), l = s * (0.3 + r() * 0.1), ex = tx + Math.cos(a) * l, ey = ty + Math.sin(a) * l * 0.4 + l * 0.34;
        var mx = tx + Math.cos(a) * l * 0.6, my = ty + Math.sin(a) * l * 0.75;
        g.fillStyle = fill;
        g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(mx, my - s * 0.07, ex, ey); g.quadraticCurveTo(mx, my + s * 0.05, tx, ty + 4); g.fill();
        g.strokeStyle = edge; g.lineWidth = 1.1;
        g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(mx, my - s * 0.07, ex, ey); g.stroke();
      }
    },
    volcano: function (g, x, b, s, r, fill, edge) {
      if (r() < 0.45) {
        var w = s * (0.9 + r() * 0.6), h = s * (0.7 + r() * 0.5), t = w * 0.13;
        g.fillStyle = fill;
        g.beginPath(); g.moveTo(x - w * 0.8, b); g.quadraticCurveTo(x - w * 0.25, b - h * 0.45, x - t, b - h); g.lineTo(x + t, b - h);
        g.quadraticCurveTo(x + w * 0.25, b - h * 0.45, x + w * 0.8, b); g.fill();
        stroke(g, [[x - t, b - h], [x + t, b - h]], edge, 4);
        stroke(g, [[x - t * 0.2, b - h], [x - t * 0.6, b - h * 0.72], [x - t * 0.1, b - h * 0.5], [x - t * 0.7, b - h * 0.3]], edge, 2.4);
        stroke(g, [[x + t * 0.5, b - h], [x + t * 1.1, b - h * 0.66], [x + t * 1.6, b - h * 0.5]], edge, 1.8);
      } else {
        for (var i = 0; i < 3; i++) {
          var cx = x + (i - 1) * s * 0.17, ch = s * (0.45 + r() * 0.5);
          g.fillStyle = fill;
          poly(g, [[cx - s * 0.065, b], [cx - s * 0.045, b - ch], [cx + s * 0.045, b - ch], [cx + s * 0.065, b]]);
          stroke(g, [[cx - s * 0.05, b - ch], [cx + s * 0.05, b - ch]], edge, 3);
          stroke(g, [[cx - s * 0.05, b - ch * 0.75], [cx + s * 0.05, b - ch * 0.75]], edge, 1.2);
        }
      }
    },
    towers: function (g, x, b, s, r, fill, edge) {
      var w = s * (0.2 + r() * 0.16), h = s * (1.1 + r() * 1.1), c = w * 0.35;
      g.fillStyle = fill;
      poly(g, [[x - w / 2, b], [x - w / 2, b - h + c], [x - w / 2 + c, b - h], [x + w / 2, b - h - (r() < 0.5 ? c : 0)], [x + w / 2, b]]);
      stroke(g, [[x, b - h - s * 0.2], [x, b - h]], fill, 3);
      stroke(g, [[x + w * 0.26, b - 8], [x + w * 0.26, b - h * 0.93]], edge, 2);
      g.fillStyle = edge;
      for (var y = b - h * 0.88; y < b - 12; y += 19) if (r() < 0.6) g.fillRect(x - w * 0.36, y, w * 0.44, 3);
      if (r() < 0.4) { g.fillStyle = fill; g.fillRect(x, b - h * 0.55, s * 0.6, s * 0.06); stroke(g, [[x, b - h * 0.55], [x + s * 0.6, b - h * 0.55]], edge, 1.2); }
    },
    crystals: function (g, x, b, s, r, fill, edge) {
      for (var i = 0; i < 4; i++) {
        var a = (i - 1.5) * 0.3 + (r() - 0.5) * 0.15, l = s * (0.35 + r() * 0.65), w = s * (0.07 + r() * 0.05);
        g.save();
        g.translate(x + (i - 1.5) * s * 0.12, b + 6); g.rotate(a);
        g.fillStyle = fill;
        poly(g, [[-w, 0], [-w, -l * 0.82], [0, -l], [w, -l * 0.78], [w, 0]]);
        g.fillStyle = edge; g.globalAlpha *= 0.28;
        poly(g, [[0, 0], [0, -l], [w, -l * 0.78], [w, 0]]);
        g.globalAlpha /= 0.28;
        stroke(g, [[-w, 0], [-w, -l * 0.82], [0, -l], [w, -l * 0.78]], edge, 1.4);
        g.restore();
      }
    },
    domes: function (g, x, b, s, r, fill, edge) {
      var R = s * (0.28 + r() * 0.24);
      if (r() < 0.65) {
        g.fillStyle = fill;
        g.beginPath(); g.arc(x, b, R, Math.PI, 0); g.fill();
        g.strokeStyle = edge; g.lineWidth = 1.4;
        g.beginPath(); g.arc(x, b, R, Math.PI, 0); g.stroke();
        g.globalAlpha *= 0.5;
        g.beginPath(); g.ellipse(x, b, R * 0.5, R, 0, Math.PI, 0); g.stroke();
        stroke(g, [[x - R * 0.86, b - R * 0.5], [x + R * 0.86, b - R * 0.5]], edge, 1.2);
        g.globalAlpha /= 0.5;
        stroke(g, [[x, b - R], [x, b - R - s * 0.22]], edge, 1.6);
      } else {
        stroke(g, [[x - s * 0.1, b], [x, b - s * 0.5], [x + s * 0.1, b]], fill, 6);
        g.save(); g.translate(x, b - s * 0.55); g.rotate(-0.6);
        g.fillStyle = fill; g.beginPath(); g.ellipse(0, 0, s * 0.25, s * 0.09, 0, 0, Math.PI); g.fill();
        g.strokeStyle = edge; g.lineWidth = 1.6; g.beginPath(); g.ellipse(0, 0, s * 0.25, s * 0.09, 0, 0, Math.PI); g.closePath(); g.stroke();
        stroke(g, [[0, 0], [0, -s * 0.16]], edge, 1.6); g.restore();
      }
    },
    spikes: function (g, x, b, s, r, fill, edge) {
      for (var i = 0; i < 3; i++) {
        var cx = x + (i - 1) * s * 0.24, h = s * (0.5 + r() * 1.1), k = (r() - 0.5) * s * 0.4, w = s * 0.11;
        g.fillStyle = fill;
        g.beginPath(); g.moveTo(cx - w, b); g.quadraticCurveTo(cx - w * 0.4, b - h * 0.6, cx + k, b - h); g.quadraticCurveTo(cx + w * 0.8, b - h * 0.5, cx + w, b); g.fill();
        g.strokeStyle = edge; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(cx - w, b); g.quadraticCurveTo(cx - w * 0.4, b - h * 0.6, cx + k, b - h); g.stroke();
      }
    }
  };
  // Things that stand on the track itself where the skyline shape would look silly in small
  var PROPS = { city: 'lamp', harbor: 'lamp', mesa: 'cactus', towers: 'lamp', volcano: 'vent', domes: 'lamp', peaks: 'crystals' };
  SHAPES.lamp = function (g, x, b, s, r, fill, edge) {
    stroke(g, [[x, b], [x, b - s * 0.9], [x + s * 0.24, b - s]], fill, 5);
    g.fillStyle = edge; g.fillRect(x + s * 0.14, b - s - 1, s * 0.24, 5);
    g.globalAlpha *= 0.13;
    poly(g, [[x + s * 0.14, b - s + 4], [x + s * 0.38, b - s + 4], [x + s * 0.7, b], [x - s * 0.18, b]]);
    g.globalAlpha /= 0.13;
  };
  SHAPES.cactus = function (g, x, b, s, r, fill, edge) {
    g.lineCap = 'round';
    [[fill, s * 0.15], [edge, 1.4]].forEach(function (p) {
      stroke(g, [[x, b], [x, b - s * 0.75]], p[0], p[1]);
      stroke(g, [[x, b - s * 0.3], [x - s * 0.2, b - s * 0.34], [x - s * 0.2, b - s * 0.56]], p[0], p[1] * 0.8);
      stroke(g, [[x, b - s * 0.42], [x + s * 0.2, b - s * 0.46], [x + s * 0.2, b - s * 0.66]], p[0], p[1] * 0.8);
    });
  };
  SHAPES.vent = function (g, x, b, s, r, fill, edge) {
    g.fillStyle = fill;
    poly(g, [[x - s * 0.24, b], [x - s * 0.09, b - s * 0.4], [x + s * 0.09, b - s * 0.4], [x + s * 0.24, b]]);
    stroke(g, [[x - s * 0.09, b - s * 0.4], [x + s * 0.09, b - s * 0.4]], edge, 4);
    stroke(g, [[x, b - s * 0.4], [x - s * 0.05, b - s * 0.18], [x + s * 0.03, b]], edge, 1.8);
  };

  function paintSky(g, t, w, h, r) {
    var sky = g.createLinearGradient(0, 0, 0, h * 0.8), i;
    sky.addColorStop(0, t.sky[0]); sky.addColorStop(0.55, t.sky[1]); sky.addColorStop(1, t.sky[2]);
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#dff3ff';
    for (i = 0; i < 130; i++) {
      var sy = r() * h * 0.6;
      g.globalAlpha = (0.25 + r() * 0.65) * (1 - sy / (h * 0.66));
      g.beginPath(); g.arc(r() * w, sy, 0.4 + r() * 1.2, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    var R = Math.min(w, h) * 0.2, x = w * 0.7, y = h * 0.4;
    if (t.body === 'sun') {
      glow(g, x, y, R * 2.4, t.alt, 0.5);
      var sun = g.createLinearGradient(0, y - R, 0, y + R);
      sun.addColorStop(0, '#fff0a8'); sun.addColorStop(0.5, t.alt); sun.addColorStop(1, t.color);
      g.save();
      g.beginPath(); // stripes cut out of the lower half
      g.rect(0, 0, w, y);
      for (i = 0; i < 8; i++) g.rect(0, y + R * i / 7, w, R / 7 * (1 - i * 0.1) * 0.8);
      g.clip();
      g.fillStyle = sun;
      g.beginPath(); g.arc(x, y, R, 0, 7); g.fill();
      g.restore();
    } else if (t.body === 'moon') {
      R *= 0.6; y = h * 0.28;
      glow(g, x, y, R * 3, t.color, 0.4);
      g.fillStyle = Bikes.mix(t.color, '#ffffff', 0.75);
      g.beginPath(); g.arc(x, y, R, 0, 7); g.fill();
      g.fillStyle = Bikes.hexA(t.sky[1], 0.25);
      [[-0.3, -0.2, 0.22], [0.25, 0.3, 0.3], [0.35, -0.35, 0.13], [-0.35, 0.42, 0.12]].forEach(function (c) { g.beginPath(); g.arc(x + c[0] * R, y + c[1] * R, c[2] * R, 0, 7); g.fill(); });
    } else if (t.body === 'aurora') {
      for (i = 0; i < 3; i++) {
        var a = g.createLinearGradient(0, h * (0.08 + i * 0.07), 0, h * (0.42 + i * 0.06)), col = ['#6dffd0', '#8fb6ff', '#d59bff'][i];
        a.addColorStop(0, Bikes.hexA(col, 0)); a.addColorStop(0.7, Bikes.hexA(col, 0.32)); a.addColorStop(1, Bikes.hexA(col, 0));
        g.fillStyle = a;
        g.beginPath(); g.moveTo(0, h * (0.1 + i * 0.07));
        for (var ax = 0; ax <= w; ax += 20) g.lineTo(ax, h * (0.12 + i * 0.07) + Math.sin(ax * 0.006 + i * 2) * h * 0.05);
        for (ax = w; ax >= 0; ax -= 20) g.lineTo(ax, h * (0.4 + i * 0.05) + Math.sin(ax * 0.007 + i * 2 + 1) * h * 0.06);
        g.fill();
      }
    } else if (t.body === 'planet') {
      R *= 1.35; y = h * 0.33;
      glow(g, x, y, R * 1.7, t.color, 0.3);
      var pl = g.createLinearGradient(x - R, y - R, x + R, y + R);
      pl.addColorStop(0, '#c7fff5'); pl.addColorStop(0.4, '#3f8fa8'); pl.addColorStop(1, '#0a1230');
      g.fillStyle = pl;
      g.beginPath(); g.arc(x, y, R, 0, 7); g.fill();
      g.strokeStyle = Bikes.hexA(t.alt, 0.75); g.lineWidth = R * 0.09;
      g.beginPath(); g.ellipse(x, y, R * 1.65, R * 0.36, -0.32, -0.42, Math.PI + 0.42); g.stroke();
    } else if (t.body === 'eclipse') {
      glow(g, x, y, R * 2.6, t.color, 0.75);
      glow(g, x, y, R * 1.35, '#ffffff', 0.8);
      g.fillStyle = '#050004';
      g.beginPath(); g.arc(x, y, R, 0, 7); g.fill();
    } else if (t.body === 'storm') {
      for (i = 0; i < 26; i++) glow(g, r() * w, h * (0.02 + r() * 0.24), h * (0.12 + r() * 0.14), i % 3 ? '#0a0f1f' : '#5d6f9c', 0.45);
    }
    // Haze on the horizon
    var haze = g.createLinearGradient(0, h * 0.45, 0, h * 0.85);
    haze.addColorStop(0, Bikes.hexA(t.sky[2], 0)); haze.addColorStop(1, Bikes.hexA(t.sky[2], 0.55));
    g.fillStyle = haze;
    g.fillRect(0, h * 0.45, w, h);
  }

  function glow(g, x, y, R, color, a) {
    var c = g.createRadialGradient(x, y, 0, x, y, R);
    c.addColorStop(0, Bikes.hexA(color, a)); c.addColorStop(1, Bikes.hexA(color, 0));
    g.fillStyle = c;
    g.fillRect(x - R, y - R, R * 2, R * 2);
  }

  // A strip that repeats every TILE px. Shapes near an edge are drawn on both sides.
  function paintStrip(g, shape, r, H, count, size, fill, edge, edgeAlpha) {
    for (var i = 0; i < count; i++) {
      var x = (i + 0.15 + r() * 0.7) * TILE / count, s = size * (0.75 + r() * 0.5), seed = 1 + Math.floor(r() * 1e6);
      [x - TILE, x, x + TILE].forEach(function (px) {
        if (px < -size * 2 || px > TILE + size * 2) return;
        SHAPES[shape](g, px, H, s, rngOf(seed), fill, Bikes.hexA(edge, edgeAlpha));
      });
    }
  }

  function Scenery() {
    this.key = '';
    this.weather = [];
    this.calm = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  Scenery.prototype.prepare = function (theme, w, h, dpr) {
    var key = theme.name + w + 'x' + h;
    if (this.key === key) return;
    this.key = key;
    this.theme = theme;
    this.w = w; this.h = h;
    var seed = 7, i, res = Math.min(dpr, 1.5);
    for (i = 0; i < theme.name.length; i++) seed = seed * 31 + theme.name.charCodeAt(i);
    var r = rngOf(seed % 2147483646 + 1);

    var sky = canvas(w, h, res);
    paintSky(sky.g, theme, w, h, r);
    this.sky = sky.c;

    var size = Math.min(230, Math.max(110, h * 0.27));
    this.farH = size * 2.5; this.midH = size * 2.2;
    var far = canvas(TILE, this.farH, 1), mid = canvas(TILE, this.midH, Math.min(res, 1.25));
    paintStrip(far.g, theme.shape, r, this.farH, 13, size * 0.85, theme.far, theme.color, 0.28);
    paintStrip(mid.g, theme.shape, r, this.midH, 8, size * 1.05, theme.mid, theme.color, 0.6);
    this.far = far.c; this.mid = mid.c;

    // Small props for the track side
    var kind = PROPS[theme.shape] || theme.shape, fill = Bikes.mix(theme.mid, theme.land[0], 0.25);
    this.props = [70, 92, 116].map(function (s, n) {
      var p = canvas(s * 2, s * 1.9, 2);
      SHAPES[kind](p.g, s, s * 1.9, s, rngOf(seed % 9973 + n * 77 + 1), fill, theme.color);
      return { c: p.c, w: s * 2, h: s * 1.9 };
    });

    this.weather = [];
    var n = { rain: 90, snow: 70, dust: 26, embers: 40, fireflies: 26, motes: 30 }[theme.weather] || 0;
    if (this.calm) n = Math.floor(n / 3);
    for (i = 0; i < n; i++) this.weather.push({ x: Math.random() * w, y: Math.random() * h, z: 0.4 + Math.random() * 0.6, p: Math.random() * 6.28 });
  };

  Scenery.prototype.drawBack = function (ctx, camX, camY) {
    var w = this.w, h = this.h, base = h * 0.74 - camY * 0.06;
    ctx.drawImage(this.sky, 0, 0, w, h);
    this._strip(ctx, this.far, this.farH, camX * 0.08, base - camY * 0.02, Bikes.mix(this.theme.far, this.theme.sky[2], 0.12));
    this._strip(ctx, this.mid, this.midH, camX * 0.22, base + h * 0.09 - camY * 0.08, this.theme.mid);
  };

  Scenery.prototype._strip = function (ctx, img, H, off, base, below) {
    var x = -(((off % TILE) + TILE) % TILE);
    ctx.fillStyle = below;
    ctx.fillRect(0, base - 1, this.w, Math.max(0, this.h - base + 1));
    for (; x < this.w; x += TILE) ctx.drawImage(img, x, base - H, TILE, H);
  };

  // Weather moves with the wind and against the ride direction
  Scenery.prototype.drawWeather = function (ctx, dt, vx, time) {
    var t = this.theme, kind = t.weather, w = this.w, h = this.h, k = dt / 16.7, i, p;
    if (!kind) return;
    if (this.calm) { vx = 0; k *= 0.4; }
    ctx.save();
    ctx.fillStyle = kind === 'snow' ? '#ffffff' : kind === 'dust' ? t.land[0] : kind === 'embers' ? '#ff9a3d' : kind === 'motes' ? t.color : '#e6ff8a';
    ctx.strokeStyle = 'rgba(180,205,255,0.4)';
    ctx.lineWidth = 1.2;
    if (kind === 'rain') ctx.beginPath();
    for (i = 0; i < this.weather.length; i++) {
      p = this.weather[i];
      var sx = -vx * p.z * 0.7, sy = 0;
      if (kind === 'rain') { sy = 15 * p.z; sx -= 2; }
      else if (kind === 'snow') { sy = 1.5 * p.z; sx += Math.sin(time * 0.001 + p.p) * 0.6; }
      else if (kind === 'dust') { sx -= 3 * p.z; sy = Math.sin(time * 0.002 + p.p) * 0.3; }
      else if (kind === 'embers') { sy = -1.3 * p.z; sx += Math.sin(time * 0.002 + p.p) * 0.7; }
      else { sx += Math.sin(time * 0.0009 + p.p) * 0.5; sy = Math.cos(time * 0.0012 + p.p) * 0.4; }
      p.x = (p.x + sx * k + w) % w; if (p.x < 0) p.x += w;
      p.y = (p.y + sy * k + h) % h;
      if (kind === 'rain') { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + sx, p.y + sy * 1.4); continue; }
      ctx.globalAlpha = kind === 'fireflies' || kind === 'motes' ? 0.25 + 0.55 * Math.abs(Math.sin(time * 0.002 + p.p)) : kind === 'dust' ? 0.22 : 0.75 * p.z;
      ctx.beginPath(); ctx.arc(p.x, p.y, (kind === 'dust' ? 3.4 : 2.1) * p.z, 0, 7); ctx.fill();
    }
    if (kind === 'rain') ctx.stroke();
    ctx.restore();
  };

  global.Scenery = Scenery;
})(window);
