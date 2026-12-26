// The numbers that decide how the game feels.
// Change one, refresh the page, and play to see what it does.
const TUNE = {
  baseSpeed: 42,         // cruising speed at the start (metres per second)
  speedGrowth: 12,       // how much faster that gets over a long run
  growthDistance: 15000, // metres until it has fully sped up
  flowSpeed: 2,          // extra speed for each level of flow (0 to 5)
  topSpeed: 92,          // hard limit

  turn: 0.95,            // steering strength on the ground
  driftTurn: 1.75,       // steering strength while drifting
  airTurn: 0.5,          // steering strength in the air
  airHelp: 1.0,          // how much the game nudges you back over the track (0 = none)
  gravity: 24,

  driftBoost: 14,
  padBoost: 10,
  trickBoost: 3,         // for each spin or flip you land

  fallEndsRun: false,    // true = falling is game over, false = you're set back on the track
};

// Small helpers used everywhere
const TAU = Math.PI * 2;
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
