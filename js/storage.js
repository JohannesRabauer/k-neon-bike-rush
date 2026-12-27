/* storage.js - LocalStorage persistence for Neon Bike Rush */
(function (global) {
  'use strict';

  var KEY = 'neonBikeRush.save.v1';
  var GHOST_KEY = 'neonBikeRush.ghosts.v1';
  var STATS = ['acceleration', 'topSpeed', 'braking', 'jump', 'grip'];

  var DEFAULT_UPGRADES = function () {
    return { acceleration: 0, topSpeed: 0, braking: 0, jump: 0, grip: 0 };
  };

  function defaultData() {
    return {
      selectedBike: 0,
      coins: 0,
      totalCoinsEarned: 0,
      // levelsCompleted maps levelId -> { stars: 1..3, bestTime: seconds, goals: bit mask, v: course version }
      levelsCompleted: {},
      bikes: [
        { upgrades: DEFAULT_UPGRADES() },
        { upgrades: DEFAULT_UPGRADES() },
        { upgrades: DEFAULT_UPGRADES() },
        { upgrades: DEFAULT_UPGRADES() }
      ],
      settings: { sound: true, music: true, particles: true }
    };
  }

  var Save = {
    data: null,

    load: function () {
      try {
        var raw = global.localStorage.getItem(KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          this.data = this._merge(defaultData(), parsed && typeof parsed === 'object' ? parsed : null);
        } else {
          this.data = defaultData();
        }
      } catch (e) {
        this.data = defaultData();
      }
      this._clean(this.data);
      return this.data;
    },

    _merge: function (base, over) {
      if (over == null) return base;
      Object.keys(over).forEach(function (k) {
        if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) &&
            typeof over[k] === 'object' && !Array.isArray(over[k])) {
          Save._merge(base[k], over[k]);
        } else if (over[k] !== undefined) {
          base[k] = over[k];
        }
      });
      return base;
    },

    // Repair whatever an old or damaged save may hold.
    _clean: function (d) {
      var whole = function (v, max) { return typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0; };
      d.coins = whole(d.coins, 1e9);
      d.totalCoinsEarned = whole(d.totalCoinsEarned, 1e9);
      var bikes = Array.isArray(d.bikes) ? d.bikes : [];
      d.bikes = [0, 1, 2, 3].map(function (i) {
        var up = bikes[i] && bikes[i].upgrades || {}, out = {};
        STATS.forEach(function (s) { out[s] = whole(up[s], 5); });
        return { upgrades: out };
      });
      d.selectedBike = whole(d.selectedBike, 3);
      var done = d.levelsCompleted, clean = {};
      if (done && typeof done === 'object') {
        for (var id = 1; id <= 100; id++) {
          var r = done[id];
          if (!r || typeof r !== 'object') continue;
          var stars = Math.max(1, whole(r.stars, 3));
          clean[id] = {
            stars: stars,
            bestTime: typeof r.bestTime === 'number' && isFinite(r.bestTime) ? r.bestTime : 999,
            // Stars from before the goals existed count as the first goals
            goals: typeof r.goals === 'number' ? r.goals & 7 : [0, 1, 3, 7][stars],
            v: whole(r.v, 1000)
          };
        }
      }
      d.levelsCompleted = clean;
      if (!d.settings || typeof d.settings !== 'object') d.settings = {};
      ['sound', 'music'].forEach(function (k) { d.settings[k] = d.settings[k] !== false; });
      return d;
    },

    save: function () {
      try {
        global.localStorage.setItem(KEY, JSON.stringify(this.data));
      } catch (e) { /* storage may be unavailable */ }
    },

    reset: function () {
      this.data = defaultData();
      this.save();
    },

    // ---- Convenience accessors ----
    getCoins: function () { return this.data.coins; },

    addCoins: function (n) {
      this.data.coins += n;
      this.data.totalCoinsEarned += n;
      this.save();
    },

    spendCoins: function (n) {
      if (this.data.coins >= n) {
        this.data.coins -= n;
        this.save();
        return true;
      }
      return false;
    },

    getSelectedBike: function () { return this.data.selectedBike; },
    setSelectedBike: function (i) { this.data.selectedBike = i; this.save(); },

    getUpgrades: function (bikeIndex) { return this.data.bikes[bikeIndex].upgrades; },

    setUpgrade: function (bikeIndex, stat, level) {
      this.data.bikes[bikeIndex].upgrades[stat] = level;
      this.save();
    },

    isLevelUnlocked: function (levelId) {
      if (levelId <= 1) return true;
      return !!this.data.levelsCompleted[levelId - 1] || !!this.data.levelsCompleted[levelId];
    },

    isLevelCompleted: function (levelId) {
      return !!this.data.levelsCompleted[levelId];
    },

    getLevelResult: function (levelId) {
      return this.data.levelsCompleted[levelId] || null;
    },

    // Goals add up over several runs; every goal is one star.
    completeLevel: function (levelId, run) {
      var old = this.data.levelsCompleted[levelId], version = global.Levels.COURSE_VERSION;
      var goals = (old ? old.goals : 0) | run.goals;
      var sameCourse = !!old && old.v === version;
      var best = !sameCourse || run.time < old.bestTime;
      this.data.levelsCompleted[levelId] = {
        stars: Math.max(old ? old.stars : 0, global.Levels.countGoals(goals)),
        bestTime: best ? run.time : old.bestTime,
        goals: goals,
        v: version
      };
      // Full reward the first time, a small one on replay, plus what was collected on the way
      var reward = old ? Math.floor(run.reward * 0.25) : run.reward;
      this.addCoins(reward + run.coins);
      return { firstTime: !old, reward: reward, goals: goals, newGoals: goals & ~(old ? old.goals : 0), best: best && sameCourse, bestTime: best ? run.time : old.bestTime };
    },

    // ---- Ghosts: the best run of each level, kept apart so the save itself stays small ----
    getGhost: function (levelId) {
      var g = this._ghosts()[levelId];
      return g && g.v === global.Levels.COURSE_VERSION && Array.isArray(g.p) && g.p.length > 6 ? g : null;
    },

    setGhost: function (levelId, ghost) {
      var all = this._ghosts();
      all[levelId] = ghost;
      try { global.localStorage.setItem(GHOST_KEY, JSON.stringify(all)); } catch (e) { delete all[levelId]; }
    },

    _ghosts: function () {
      if (!this.ghosts) {
        try { this.ghosts = JSON.parse(global.localStorage.getItem(GHOST_KEY)); } catch (e) { this.ghosts = null; }
        if (!this.ghosts || typeof this.ghosts !== 'object' || Array.isArray(this.ghosts)) this.ghosts = {};
      }
      return this.ghosts;
    },

    getSettings: function () { return this.data.settings; },
    toggleSetting: function (k) { this.data.settings[k] = !this.data.settings[k]; this.save(); return this.data.settings[k]; },

    // The first level that is not finished yet
    nextLevel: function () {
      for (var i = 1; i < 100; i++) if (!this.data.levelsCompleted[i]) return i;
      return 100;
    },

    countStars: function () {
      var d = this.data.levelsCompleted;
      return Object.keys(d).reduce(function (n, k) { return n + d[k].stars; }, 0);
    },

    countCompleted: function () {
      return Object.keys(this.data.levelsCompleted).length;
    }
  };

  global.Save = Save;
})(window);
