// The numbers that decide how the game feels.
// Change one, refresh the page, and play to see what it does.
const TUNE = {
  baseSpeed: 40,         // speed you reach holding W at the start (metres per second)
  speedGrowth: 20,       // how much faster that gets over a long run
  growthDistance: 7000,  // metres until it has fully sped up
  flowSpeed: 2.4,        // extra speed for each level of flow (0 to 5)
  topSpeed: 96,          // hard limit

  turn: 1.0,             // steering strength on the ground
  driftTurn: 1.75,       // steering strength while drifting
  airTurn: 0.75,         // steering strength in the air
  airHelp: 1.0,          // how much the game nudges you back over the track (0 = none)

  gravity: 24,
  dropGravity: 8,        // extra pull in the air when you let go of W
  diveGravity: 22,       // extra pull in the air when you hold S

  driftBoost: 14,
  padBoost: 11,
  ringBoost: 4,

  crumbleSpeed: 0.74,    // how fast the track falls apart, compared to your normal speed
};

const COLORS = {
  top: '#040f30',        // sky, straight up
  mid: '#0c4596',        // sky, lower down
  horizon: '#8fe6ff',    // glow on the horizon
  mist: '#0d4c9b',       // the sea of mist below
  line: '#5fd6ff',       // neon lines
  hot: '#eafbff',        // brightest highlights
  danger: '#ff5fb0',     // open edges and warnings
};

// Small helpers used everywhere
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

// Remembers things between visits
const store = {
  get(key, fallback) {
    try { return localStorage.getItem('endless-surf.' + key) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('endless-surf.' + key, value); } catch { /* private window */ }
  },
};
