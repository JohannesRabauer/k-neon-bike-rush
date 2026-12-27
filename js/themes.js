/* themes.js - The ten worlds: colours, skyline shapes, weather and small physics twists */
(function (global) {
  'use strict';

  // sky: top, middle, horizon. land: surface, soil, deep soil. shape: skyline type drawn by scenery.js.
  var THEMES = [
    { name: 'Sunset Strip', color: '#ff4fa3', alt: '#ffc24d', sky: ['#0b0628', '#4a1259', '#ff6a5e'], land: ['#c98a5a', '#5c3340', '#1c0f24'],
      far: '#5a1d63', mid: '#2b0f3d', shape: 'city', body: 'sun', weather: null },
    { name: 'Neon Harbor', color: '#22e6ff', alt: '#ff8a3d', sky: ['#030a22', '#07304f', '#1c7f93'], land: ['#7fa0a8', '#24485a', '#071724'],
      far: '#0f4561', mid: '#07253a', shape: 'harbor', body: 'moon', weather: null },
    { name: 'Rust Canyon', color: '#ffb02e', alt: '#ff5a3c', sky: ['#1a0a1c', '#6b2329', '#ff9d4f'], land: ['#e0924f', '#7a3524', '#260e12'],
      far: '#8a3730', mid: '#4a1a20', shape: 'mesa', body: 'sun', weather: 'dust' },
    { name: 'Frost Grid', color: '#9be8ff', alt: '#c9b6ff', sky: ['#050b24', '#1b3f78', '#9fd4ee'], land: ['#e8f7ff', '#5a86ad', '#132543'],
      far: '#4a7bab', mid: '#1f4470', shape: 'peaks', body: 'aurora', weather: 'snow', grip: 0.62, note: 'Slippery ice: brake early' },
    { name: 'Laser Jungle', color: '#4dff7c', alt: '#ff5bd0', sky: ['#02120f', '#0a3b31', '#3f9d5b'], land: ['#76a34a', '#24472c', '#08170f'],
      far: '#14523c', mid: '#0a2b21', shape: 'palms', body: 'moon', weather: 'fireflies' },
    { name: 'Lava Works', color: '#ff6a2b', alt: '#ffd23f', sky: ['#0d0405', '#40100d', '#d8401b'], land: ['#8d5a4c', '#3d1a18', '#150606'],
      far: '#5e1a13', mid: '#2a0b0a', shape: 'volcano', body: null, weather: 'embers' },
    { name: 'Storm City', color: '#7aa2ff', alt: '#fff06b', sky: ['#05070f', '#1a2442', '#4d6391'], land: ['#8b98b5', '#36405c', '#0d1120'],
      far: '#2c3a60', mid: '#141c33', shape: 'towers', body: 'storm', weather: 'rain' },
    { name: 'Crystal Cave', color: '#c77dff', alt: '#5dfdcb', sky: ['#0a0418', '#2b1055', '#7a3fb0'], land: ['#a98bd6', '#41296e', '#130a28'],
      far: '#4a2585', mid: '#22104a', shape: 'crystals', body: null, weather: 'motes' },
    { name: 'Orbit Station', color: '#7dffe9', alt: '#ff7d9c', sky: ['#010208', '#070b1f', '#1a2350'], land: ['#b9c4d9', '#48536e', '#10141f'],
      far: '#25305c', mid: '#121831', shape: 'domes', body: 'planet', weather: 'motes', gravity: 0.72, note: 'Low gravity: huge jumps' },
    { name: 'Black Sun', color: '#ff2d55', alt: '#ffffff', sky: ['#000000', '#1c0410', '#7d0f2c'], land: ['#7a6470', '#2e1a24', '#0b0509'],
      far: '#3d0b1c', mid: '#19050d', shape: 'spikes', body: 'eclipse', weather: 'embers' }
  ];

  global.Themes = {
    ALL: THEMES,
    get: function (i) { return THEMES[i]; }
  };
})(window);
