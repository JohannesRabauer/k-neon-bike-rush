/* sound.js - All sound is synthesised with Web Audio: engine, effects and a small music loop */
(function (global) {
  'use strict';

  var ctx = null, master = null, musicBus = null, engine = null, noiseBuf = null;
  var musicTimer = 0, nextNote = 0, noteIndex = 0, song = null, playing = false;

  // Root notes (Hz) and bar pattern per world, so the music changes with the scenery
  var ROOTS = [55, 49, 51.9, 65.4, 58.3, 43.7, 46.2, 61.7, 55, 41.2];
  var CHORDS = [[0, 0, -4, -2], [0, 3, -2, 0], [0, -5, -4, -2], [0, 5, 3, -2]];
  var ARP = [0, 7, 12, 15, 19, 15, 12, 7];

  function settings() { return global.Save.getSettings(); }

  function tone(freq, to, time, type, vol, delay) {
    if (!ctx || !settings().sound) return;
    var t = ctx.currentTime + (delay || 0), o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + time);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + time + 0.02);
  }

  function noise(freq, time, vol, type, out, at) {
    if (!ctx) return;
    var t = at || ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf;
    f.type = type || 'lowpass';
    f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    s.connect(f); f.connect(g); g.connect(out || master);
    s.start(t, Math.random() * 0.4); s.stop(t + time + 0.02);
  }

  function effect(fn) {
    return function (a) { if (ctx && settings().sound) fn(a); };
  }

  // ---------- Music: bass, arpeggio, kick and hat, scheduled a little ahead ----------
  function note(freq, t, len, type, vol, cut) {
    var o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    f.type = 'lowpass'; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(cut * 0.35, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(f); f.connect(g); g.connect(musicBus);
    o.start(t); o.stop(t + len + 0.02);
  }

  function schedule() {
    if (!ctx || !song || ctx.state !== 'running') return;
    if (nextNote < ctx.currentTime) nextNote = ctx.currentTime + 0.05;
    var step = 60 / song.bpm / 4;
    while (nextNote < ctx.currentTime + 0.25) {
      var i = noteIndex % 64, beat = i % 16, semi = song.chords[Math.floor(i / 16)];
      var root = song.root * Math.pow(2, semi / 12);
      if (beat % 2 === 0) note(root, nextNote, step * 1.8, 'sawtooth', 0.16, 420);
      if (song.busy && (i + song.shift) % 3 !== 1) {
        note(root * 4 * Math.pow(2, ARP[(i + song.shift) % 8] / 12), nextNote, step * 1.4, 'square', 0.03, 2600);
      }
      if (beat % 4 === 0) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(130, nextNote); o.frequency.exponentialRampToValueAtTime(42, nextNote + 0.12);
        g.gain.setValueAtTime(0.34, nextNote); g.gain.exponentialRampToValueAtTime(0.0001, nextNote + 0.2);
        o.connect(g); g.connect(musicBus); o.start(nextNote); o.stop(nextNote + 0.22);
      }
      if (beat % 4 === 2) noise(7000, 0.05, 0.05, 'highpass', musicBus, nextNote);
      nextNote += step;
      noteIndex++;
    }
  }

  var Sound = {
    // Browsers allow sound only after a click or key press.
    unlock: function () {
      if (ctx) { if (ctx.state === 'suspended' && !document.hidden) ctx.resume(); return; }
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      try { ctx = new AC(); } catch (e) { return; }
      master = ctx.createGain();
      var comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
      master.gain.value = 0.7;
      musicBus = ctx.createGain();
      musicBus.connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

      // Engine: two detuned saws and a sub through a filter that opens with the revs
      var g = ctx.createGain(), f = ctx.createBiquadFilter();
      g.gain.value = 0;
      f.type = 'lowpass'; f.Q.value = 3;
      f.connect(g); g.connect(master);
      engine = { gain: g, filter: f, osc: ['sawtooth', 'sawtooth', 'square'].map(function (type) {
        var o = ctx.createOscillator(); o.type = type; o.connect(f); o.start(); return o;
      }), rev: 0.15 };
      this.apply();
      musicTimer = setInterval(schedule, 80);
    },

    apply: function () {
      if (!ctx) return;
      musicBus.gain.setTargetAtTime(settings().music ? (playing ? 0.42 : 0.5) : 0, ctx.currentTime, 0.1);
      if (!settings().sound) this.engineOff();
    },

    setSong: function (world, riding) {
      playing = riding;
      song = { root: ROOTS[world], chords: CHORDS[world % CHORDS.length], bpm: riding ? 112 + world * 3 : 96, busy: riding, shift: world };
      this.apply();
    },

    suspend: function () { if (ctx && ctx.state === 'running') ctx.suspend(); },
    resume: function () { if (ctx && ctx.state === 'suspended') ctx.resume(); },

    // speed 0..1, throttle -1..1; in the air the engine revs up freely
    engine: function (speed, throttle, air, boost) {
      if (!engine || !settings().sound) return;
      var gear = speed < 0.98 ? (speed * 3.2) % 1 : 0.9;
      var want = 0.14 + speed * 0.42 + gear * 0.2 * (speed > 0.1 ? 1 : 0) + (throttle > 0 ? 0.12 + (air ? 0.25 : 0) : 0) + (boost ? 0.15 : 0);
      engine.rev += (want - engine.rev) * 0.14;
      var t = ctx.currentTime, hz = 34 + engine.rev * 118;
      engine.osc[0].frequency.setTargetAtTime(hz, t, 0.02);
      engine.osc[1].frequency.setTargetAtTime(hz * 1.507, t, 0.02);
      engine.osc[2].frequency.setTargetAtTime(hz / 2, t, 0.02);
      engine.filter.frequency.setTargetAtTime(260 + engine.rev * 1100 + (throttle > 0 ? 350 : 0), t, 0.04);
      engine.gain.gain.setTargetAtTime(throttle > 0 ? 0.055 : 0.03, t, 0.05);
    },
    engineOff: function () { if (engine) engine.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.06); },

    click: effect(function () { tone(660, 880, 0.07, 'square', 0.06); }),
    jump: effect(function () { tone(220, 520, 0.16, 'triangle', 0.16); noise(900, 0.1, 0.1); }),
    land: effect(function (force) { noise(260 + force * 30, 0.16, Math.min(0.5, 0.06 + force * 0.035)); tone(92, 44, 0.14, 'sine', Math.min(0.4, 0.05 + force * 0.03)); }),
    coin: effect(function (n) { var f = 880 * Math.pow(2, Math.min(12, n) / 12); tone(f, f, 0.07, 'square', 0.05); tone(f * 1.5, f * 1.5, 0.12, 'square', 0.045, 0.05); }),
    gem: effect(function () { [0, 4, 7, 12].forEach(function (s, i) { var f = 660 * Math.pow(2, s / 12); tone(f, f, 0.22, 'triangle', 0.16, i * 0.06); }); }),
    boost: effect(function () { noise(1800, 0.45, 0.16, 'bandpass'); tone(150, 620, 0.35, 'sawtooth', 0.07); }),
    trick: effect(function (combo) { var f = 440 * Math.pow(2, Math.min(5, combo) * 2 / 12); tone(f, f, 0.1, 'square', 0.06); tone(f * 1.26, f * 1.26, 0.1, 'square', 0.06, 0.07); tone(f * 1.5, f * 1.5, 0.2, 'square', 0.07, 0.14); }),
    checkpoint: effect(function () { tone(587, 587, 0.12, 'triangle', 0.17); tone(880, 880, 0.24, 'triangle', 0.17, 0.1); }),
    crash: effect(function () { noise(1200, 0.35, 0.3); tone(330, 55, 0.45, 'square', 0.1); }),
    respawn: effect(function () { tone(180, 720, 0.25, 'triangle', 0.12); }),
    star: effect(function (n) { var f = 523 * Math.pow(2, [0, 4, 7][n] / 12); tone(f, f, 0.4, 'triangle', 0.2); tone(f * 2, f * 2, 0.3, 'sine', 0.1, 0.04); }),
    finish: effect(function () { [0, 7, 12, 16, 19].forEach(function (s, i) { var f = 392 * Math.pow(2, s / 12); tone(f, f, 0.3, 'square', 0.06, i * 0.08); }); }),
    buy: effect(function () { tone(523, 523, 0.08, 'square', 0.07); tone(784, 784, 0.16, 'square', 0.07, 0.07); }),
    deny: effect(function () { tone(160, 130, 0.18, 'square', 0.07); })
  };

  global.Sound = Sound;
})(window);
