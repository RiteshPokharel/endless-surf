// Builds the endless track, one piece at a time.
//
// A piece is a line through space with a cross-section swept along it. The
// cross-section is a height for every sideways position x:
//   w = half its width, k = how curved it is (a pipe), m = how slanted it is,
//   r = how much of a ridge it has, o = open edges, c = a tall wave on one side

const STEP = 2.5; // metres between samples along a piece
const SLOTS = 7;  // numbers stored per sample: w, k, m, r, c, open left, open right
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const PIPE = { w: 11, k: 0.033, m: 0, r: 0, o: 0, c: 0 };

// How a piece can end, if it doesn't just run on into the next one.
//   gap  = metres of nothing     kick = how steeply you leave (radians)
//   land = how steeply you fall  run  = how far past the gap you touch down
//   ease = the next piece stays steep for this long, then flattens out over that long
const EXITS = {
  jump: { gap: [38, 60], kick: [0.2, 0.32], land: -0.34, run: 12, ease: [30, 55] },
  step: { gap: [13, 17], kick: [0.1, 0.1], land: -0.2, run: 6, ease: [30, 55] },
  launch: { gap: [112, 150], kick: [0.53, 0.63], land: -0.46, run: 14, ease: [50, 85], big: true },
  glide: { gap: [190, 225], kick: [0.46, 0.5], land: -0.44, run: 14, ease: [55, 90], big: true },
};
const SOFT = 0.08; // ramps are a touch flatter than your flight, so you always land into them

// How busy the music gets on each kind of piece, 0 to 1
const ENERGY = {
  start: 0.05, arrive: 0.1, calm: 0.18, build: 0.52, launch: 0.75, rush: 1, tower: 0.85, steps: 0.5, whale: 0.25,
  climb: 0.85, breach: 0.9, spiral: 0.95, crest: 0.16, plunge: 0.9, drop: 1, cave: 0.45, glide: 0.6,
};
const TRICKY = ['slant', 'switch', 'ridge', 'narrow', 'steps']; // never straight after a big launch

// From 0 to 1 at a steady rate, with soft ends
const sweep = (t, soft = 0.15) => {
  t = clamp(t, 0, 1);
  const part = t < soft ? (t * t) / (2 * soft) : t > 1 - soft ? 1 - soft - (1 - t) ** 2 / (2 * soft) : t - soft / 2;
  return part / (1 - soft);
};

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const difficulty = (dist) => clamp(dist / 15000, 0, 1);
const cruiseSpeed = (dist) => TUNE.baseSpeed + TUNE.speedGrowth * clamp(dist / TUNE.growthDistance, 0, 1);

// Decides what a piece looks like. This is the place to add new kinds.
function designPiece({ type, world, energy, gate }, next, rng, diff, yaw) {
  const rand = (a, b) => a + (b - a) * rng();
  let side = rng() < 0.5 ? -1 : 1;
  let turn = rand(-0.6, 0.6);
  let shape = {};
  let keys = null;
  const d = {
    type, world, energy, gate, length: rand(200, 270), slope: rand(-0.16, -0.11), pull: 48, ease: null,
    hills: 0, hillLength: 100, sway: 0, sways: 0, weave: rand(3, 6), weaves: rand(0.7, 1.4), offset: 0,
    open: false, ribs: false, round: false, guide: 0, pads: [], landmark: null,
    exit: rng() < 0.38 ? 'join' : 'jump', kick: null,
  };

  switch (type) {
    case 'start':
      d.length = 170; d.weave = 0; d.exit = 'join'; turn = 0;
      break;
    case 'arrive': // a wide welcome after flying into a new world
      d.length = 300; shape = { w: 17, k: 0.024 }; d.weave = 7; turn *= 0.4;
      break;
    case 'pipe':
      shape = { w: rand(9.5, 13), k: rand(0.026, 0.04) };
      break;
    case 'whale':
      d.landmark = 'whale'; // and on to a bowl
    case 'bowl':
      d.length = rand(270, 340); shape = { w: rand(15, 18), k: rand(0.026, 0.032) }; d.weave = 10; d.weaves = rand(1, 1.7);
      break;
    case 'hills':
      d.length = rand(300, 380); d.hills = rand(0.12, 0.19); d.hillLength = rand(90, 120); d.weave = 3; turn *= 0.6;
      shape = { w: 13, k: 0.016 };
      break;
    case 'wave': // one huge wall to carve, like a breaking wave
      if (Math.abs(yaw) > 0.3) side = Math.sign(yaw);
      d.length = rand(300, 380); shape = { w: 15, k: 0.002, c: side * rand(10, 13) }; d.weave = 5; d.weaves = rand(1, 1.6);
      turn = -side * rand(0.3, 0.6);
      break;
    case 'slant':
      if (Math.abs(yaw) > 0.3) side = Math.sign(yaw);
      d.length = rand(230, 290); shape = { w: 9.5, k: 0.002, m: side * rand(0.55, 0.7) };
      turn = -side * Math.abs(turn); d.weave = 1; d.open = diff > 0.06;
      break;
    case 'switch': {
      const a = { ...PIPE, w: 10, k: 0.003, m: side * 0.6 };
      const b = { ...a, m: -side * 0.6 };
      d.length = rand(300, 360); d.weave = 0; turn *= 0.4; d.open = diff > 0.12;
      keys = [[0.2, PIPE], [0.34, a], [0.45, a], [0.62, b], [0.73, b], [0.88, PIPE]];
      break;
    }
    case 'snake':
      d.length = rand(270, 340); shape = { k: 0.044 }; d.sway = side * rand(0.18, 0.24); d.sways = rand(1.4, 2);
      turn *= 0.3; d.weave = 2;
      break;
    case 'ridge':
      shape = { w: 8.5, k: 0, r: 0.45, o: 1 }; d.offset = side * 2.4; d.weave = 0; turn *= 0.3;
      break;
    case 'narrow':
      shape = { w: 5.4, k: 0.03, o: diff > 0.3 ? 1 : 0 }; d.weave = 1.5; turn *= 0.7;
      break;
    case 'step': // one stepping stone, they come in rows
      d.length = 46; shape = { w: 9, k: 0.02 }; d.slope = -0.12; d.weave = 0; turn = rand(-0.12, 0.12);
      break;
    case 'tower': // through the middle of a building
    case 'cave':  // through the ice
      d.length = rand(330, 390); shape = { w: 10.5, k: 0.042 }; d.sway = side * 0.12; d.sways = 1; d.weave = 4;
      d.ribs = type === 'tower'; d.landmark = type; turn *= 0.3;
      break;
    case 'launch': // boosters, then a ramp that throws you into the sky
      d.length = 256; d.slope = -0.2; d.pull = 96; d.weave = 0; turn *= 0.3; shape = { w: 13, k: 0.028 };
      d.pads = [0.24, 0.42]; d.exit = 'launch';
      break;
    case 'rush': // booster after booster
      d.length = rand(440, 500); d.slope = -0.15; d.sway = side * rand(0.15, 0.2); d.sways = 2; d.weave = 3.6; d.weaves = 2.2;
      turn *= 0.3; shape = { w: 12.5, k: 0.036 }; d.pads = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85]; d.guide = 0.4; d.exit = 'jump';
      break;
    case 'climb': // up through the clouds
      d.length = 470; d.slope = 0.34; d.pull = 110; d.ease = [10, 95]; d.weave = 2.5; turn *= 0.3; shape = { w: 12.5, k: 0.03 };
      d.pads = [0.07, 0.24, 0.41, 0.58, 0.74]; d.exit = 'join'; d.kick = -0.03;
      break;
    case 'breach': // up out of the water
      d.length = 400; d.slope = 0.36; d.pull = 70; d.ease = [10, 95]; d.weave = 0; turn *= 0.2; shape = { w: 13, k: 0.03 };
      d.pads = [0.08, 0.28, 0.48, 0.68]; d.exit = 'launch'; d.kick = 0.56;
      break;
    case 'plunge': // and back in
      d.length = 360; d.slope = -0.55; d.pull = 130; d.weave = 0; turn *= 0.2; shape = { w: 14, k: 0.026 }; d.exit = 'join'; d.kick = -0.14;
      break;
    case 'spiral': // one full turn around the twister, climbing all the way
      d.length = 780; d.slope = 0.21; d.pull = 110; d.ease = [10, 80]; d.weave = 0; turn = side * TAU; d.round = true; d.guide = 0.95;
      shape = { w: 13, k: 0.02, m: -side * 0.3 }; d.pads = [0.05, 0.24, 0.43, 0.62, 0.8]; d.exit = 'join'; d.kick = -0.03;
      d.landmark = 'twister';
      break;
    case 'crest': // wide, slow and nearly flat, so you can see over the edges
      d.length = rand(320, 360); d.slope = -0.06; shape = { w: 16, k: 0.007 }; d.weave = 6; turn *= 0.6; d.exit = 'join';
      break;
    case 'drop': // a huge fall, then the speed carries you out
      d.length = rand(340, 380); d.slope = -0.74; d.pull = 125; d.weave = 0; turn *= 0.2; d.exit = 'jump';
      shape = { w: 13, k: 0.028 };
      break;
    case 'glide': // a run-up to the long flight into the next world
      d.length = 270; d.slope = -0.26; d.pull = 92; d.weave = 0; turn *= 0.4; shape = { w: 13, k: 0.03 }; d.pads = [0.3]; d.exit = 'glide';
      break;
  }

  if (type === 'step') d.exit = 'step';
  else if (next === 'step') d.exit = 'jump';
  if (d.kick === null) d.kick = d.exit === 'join' ? d.slope : rand(...EXITS[d.exit].kick);

  if (!d.round && Math.abs(yaw + turn) > 0.8) turn = -Math.sign(yaw) * Math.abs(turn);
  d.turn = turn;
  const middle = { ...PIPE, ...shape };
  d.keys = keys || (type === 'step' ? [[0, middle]] : [[rand(0.14, 0.2), PIPE], [0.34, middle], [0.76, middle], [0.92, PIPE]]);
  return d;
}

function shapeAt(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t > keys[i][0]) continue;
    const [t0, a] = keys[i - 1];
    const [t1, b] = keys[i];
    const f = smooth((t - t0) / (t1 - t0));
    const out = {};
    for (const key in a) out[key] = lerp(a[key], b[key], f);
    return out;
  }
  return keys[keys.length - 1][1];
}

const _v = new THREE.Vector3();
const along = (p, c, t) => (p.x - c.x) * t.x + (p.y - c.y) * t.y + (p.z - c.z) * t.z;

class Piece {
  // arriving = how steeply it starts, and how long it takes to flatten out
  constructor(design, startPos, startYaw, startDist, arriving) {
    const n = Math.round(design.length / STEP);
    const length = n * STEP;
    const { type, world, energy, exit, gate, ribs, guide, landmark } = design;
    Object.assign(this, {
      n, length, type, world, energy, exit, ribs, guide, landmark, leadsToGate: gate, start: startDist,
      near: 0, C: [], T: [], R: [], U: [], prof: new Float32Array((n + 1) * SLOTS),
      line: new Float32Array(n + 1),  // a nice path to follow, used by the autopilot
      curve: new Float32Array(n + 1), // how sharply it turns right, per metre
      arc: null, gate: null, joined: false, high: false, deck: null,
    });

    const [hold, flatten] = design.ease || arriving.ease;
    const inStart = Math.min(hold, length * 0.18);
    const inLength = Math.min(flatten, length * 0.34);
    const pull = Math.min(design.pull, length * 0.4);
    const p = startPos.clone();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const s = i * STEP;
      const yaw = startYaw + design.turn * (design.round ? sweep((t - 0.05) / 0.88) : smooth((t - 0.15) / 0.75))
        + design.sway * Math.sin(TAU * design.sways * clamp((t - 0.2) / 0.7, 0, 1)) * smooth((t - 0.2) / 0.12) * smooth((0.94 - t) / 0.12);
      let pitch = lerp(arriving.pitch, design.slope, smooth((s - inStart) / inLength));
      pitch += design.hills * Math.sin((TAU * (s - length * 0.2)) / design.hillLength) * smooth((t - 0.16) / 0.1) * smooth((0.86 - t) / 0.1);
      pitch = lerp(pitch, design.kick, smooth((s - (length - pull - 4)) / pull));

      const cos = Math.cos(pitch);
      const T = new THREE.Vector3(Math.sin(yaw) * cos, Math.sin(pitch), -Math.cos(yaw) * cos);
      if (i > 0) p.addScaledVector(_v.copy(T).add(this.T[i - 1]).normalize(), STEP);
      const R = new THREE.Vector3().crossVectors(T, WORLD_UP).normalize();
      this.C.push(p.clone());
      this.T.push(T);
      this.R.push(R);
      this.U.push(new THREE.Vector3().crossVectors(R, T));
      if (i > 0) this.curve[i - 1] = _v.subVectors(T, this.T[i - 1]).dot(this.R[i - 1]) / STEP;

      const sh = shapeAt(design.keys, t);
      const openLeft = design.open ? smooth((sh.m - 0.15) / 0.2) : 0;
      const openRight = design.open ? smooth((-sh.m - 0.15) / 0.2) : 0;
      this.prof.set([sh.w, sh.k, sh.m, sh.r, sh.c, Math.max(sh.o, openLeft), Math.max(sh.o, openRight)], i * SLOTS);
      const weave = design.weave * Math.sin(TAU * design.weaves * clamp((t - 0.2) / 0.66, 0, 1));
      this.line[i] = clamp(sh.m * 5.5 + design.offset * (sh.r / 0.45) + sh.c * 0.4 + weave, 2 - sh.w, sh.w - 2);
      this.endYaw = yaw - TAU * Math.round(yaw / TAU);
      this.endPitch = pitch;
    }
    // Boosters sit on the nicest line through the piece
    this.pads = design.pads.map((t) => {
      const i = Math.round(n * t);
      return { i, s: i * STEP, x: this.line[i], used: false };
    });
  }

  heightAt(i, x) {
    const p = this.prof;
    const o = i * SLOTS;
    const w = p[o];
    const c = p[o + 4];
    const edge = Math.max(0, (Math.abs(x) - w + 2.5) / 2.5);
    const lip = 1 - (x < 0 ? p[o + 5] : p[o + 6]);
    const face = Math.max(0, ((c < 0 ? -x : x) + 3) / (w + 3));
    return p[o + 1] * x * x + p[o + 2] * x - p[o + 3] * (Math.sqrt(x * x + 4) - 2)
      + Math.abs(c) * face ** 2.2 + lip * edge * edge * 1.2;
  }

  pointAt(i, x, out) {
    return out.copy(this.C[i]).addScaledVector(this.R[i], x).addScaledVector(this.U[i], this.heightAt(i, x));
  }

  normalAt(i, x, out) {
    const a = Math.max(0, i - 1);
    const b = Math.min(this.n, i + 1);
    const dx = (this.heightAt(i, x + 0.05) - this.heightAt(i, x - 0.05)) / 0.1;
    const ds = (this.heightAt(b, x) - this.heightAt(a, x)) / ((b - a) * STEP);
    return out.copy(this.U[i]).addScaledVector(this.R[i], -dx).addScaledVector(this.T[i], -ds).normalize();
  }

  // Where is point P compared to this piece? Fills in `out`.
  // where: -1 = before the start, 0 = alongside it, 1 = past the end
  locate(P, out) {
    const { C, T, R, U, n } = this;
    let i = clamp(this.near, 0, n - 1);
    while (i > 0 && along(P, C[i], T[i]) < 0) i--;
    while (i < n - 1 && along(P, C[i + 1], T[i + 1]) >= 0) i++;
    this.near = i;

    const a = along(P, C[i], T[i]);
    const b = along(P, C[i + 1], T[i + 1]);
    let f;
    if (a < 0) { out.where = -1; f = 0; out.s = a; }
    else if (b >= 0) { out.where = 1; f = 1; out.s = this.length + b; }
    else { out.where = 0; f = a / (a - b); out.s = (i + f) * STEP; }

    out.i = i;
    out.f = f;
    out.C.lerpVectors(C[i], C[i + 1], f);
    out.T.lerpVectors(T[i], T[i + 1], f).normalize();
    out.R.lerpVectors(R[i], R[i + 1], f).normalize();
    out.U.lerpVectors(U[i], U[i + 1], f).normalize();
    _v.subVectors(P, out.C);
    out.x = _v.dot(out.R);
    out.h = _v.dot(out.U);
  }

  // The surface under a located point: its height, tilt, width and open edges
  surface(o) {
    const { prof } = this;
    const a = o.i * SLOTS;
    const b = a + SLOTS;
    o.w = lerp(prof[a], prof[b], o.f);
    o.openL = lerp(prof[a + 5], prof[b + 5], o.f) > 0.5;
    o.openR = lerp(prof[a + 6], prof[b + 6], o.f) > 0.5;
    const x = clamp(o.x, -o.w - 0.5, o.w + 0.5);
    const y0 = this.heightAt(o.i, x);
    const y1 = this.heightAt(o.i + 1, x);
    const hi = lerp(this.heightAt(o.i, x + 0.05), this.heightAt(o.i + 1, x + 0.05), o.f);
    const lo = lerp(this.heightAt(o.i, x - 0.05), this.heightAt(o.i + 1, x - 0.05), o.f);
    o.y = lerp(y0, y1, o.f);
    o.gap = o.h - o.y;
    o.n.copy(o.U).addScaledVector(o.R, -(hi - lo) / 0.1).addScaledVector(o.T, -(y1 - y0) / STEP).normalize();
  }
}

class Track {
  constructor(seed, onAdd, onRemove) {
    this.rng = makeRng(seed);
    this.pieces = [];
    this.decks = []; // cloud layers to climb through: { y, from, to }
    this.dist = 0; // where the last piece ends
    this.last = null;
    this.plan = [];
    this.world = -1;
    this.onAdd = onAdd || (() => {});
    this.onRemove = onRemove || (() => {});
  }

  // Every world is a little journey, spelled out in its `ride` (see worlds.js)
  planWorld() {
    const count = ++this.world;
    const place = worldAt(count);
    const bags = { calm: [], build: [] };
    const types = [{ name: count ? 'arrive' : 'start', energy: ENERGY[count ? 'arrive' : 'start'] }];
    place.ride.forEach((token, k) => {
      const before = types[types.length - 1].name;
      let name = token;
      if (bags[token]) {
        // Never the same ramp twice in a row, and only easy ones after a launch
        const fits = (t) => t !== before && !(before === 'launch' && TRICKY.includes(t));
        if (!bags[token].some(fits)) bags[token].push(...[...place[token]].sort(() => this.rng() - 0.5));
        const at = bags[token].findIndex(fits);
        name = at < 0 ? 'pipe' : bags[token].splice(at, 1)[0];
      }
      types.push({ name, energy: clamp(ENERGY[token] + (token === 'build' ? 0.3 * (k / place.ride.length) : 0), 0, 1) });
    });
    for (const { name, energy } of types) {
      const row = name === 'steps' ? 4 + Math.floor(this.rng() * 3) : 1;
      for (let i = 0; i < row; i++) this.plan.push({ type: name === 'steps' ? 'step' : name, world: count, energy, gate: name === 'glide' });
    }
  }

  extend() {
    const { last, rng } = this;
    if (!this.plan.length) this.planWorld();
    const step = this.plan.shift();
    const diff = difficulty(this.dist);
    const pos = new THREE.Vector3();
    const arriving = { pitch: -0.15, ease: [30, 55] };
    let yaw = 0;
    let start = 0;
    let arc = null;
    let gate = null;

    if (last) {
      yaw = last.endYaw;
      const end = last.C[last.n];
      if (last.exit === 'join') {
        pos.copy(end);
        start = this.dist;
        arriving.pitch = last.endPitch;
      } else {
        // Draw the jump first, as a curve from this piece's lip to where you
        // should touch down. Then put the next piece right under it.
        const { gap: [short, long], run, land, ease, big = false } = EXITS[last.exit];
        let gap = lerp(short, long, rng());
        if (last.exit === 'jump') gap *= worldAt(last.world).gap * lerp(1, 1.25, diff);
        if (last.exit === 'launch') gap *= Math.sqrt(worldAt(last.world).gap);
        const reach = gap + run;
        const launch = Math.tan(last.endPitch);
        const bend = (launch - Math.tan(land)) / reach;
        const at = (d) => new THREE.Vector3(
          end.x + Math.sin(yaw) * d, end.y + d * launch - 0.5 * bend * d * d, end.z - Math.cos(yaw) * d);
        const slope = Math.tan(land) + SOFT;
        pos.copy(at(gap));
        pos.y = at(reach).y - run * slope;
        start = this.dist + gap;
        arriving.pitch = Math.atan(slope);
        arriving.ease = ease;
        arc = { launch, bend, big, kind: last.exit, from: end, yaw, gap, top: end.y + (launch * launch) / (2 * bend), y: end.y };
        if (last.leadsToGate) {
          const middle = at(gap * 0.5);
          gate = { pos: middle, dir: at(gap * 0.52).sub(middle).normalize(), radius: 27, world: step.world, last: null, passed: false };
        }
      }
    }

    const next = this.plan[0] && this.plan[0].type;
    const piece = new Piece(designPiece(step, next, rng, diff, yaw), pos, yaw, start, arriving);
    piece.arc = arc;
    piece.gate = gate;
    piece.joined = Boolean(last && last.exit === 'join');
    this.layClouds(piece);
    this.last = piece;
    this.dist = piece.start + piece.length;
    this.pieces.push(piece);
    this.onAdd(piece);
  }

  // Climbs go up through a layer of clouds, which stays until you're back below it
  layClouds(piece) {
    const { C, n, start, type } = piece;
    if (type === 'climb' || type === 'breach' || type === 'spiral') {
      const rise = C[n].y - C[0].y;
      this.decks.push({ y: C[0].y + rise * (type === 'breach' ? 0.72 : 0.62), from: start - 340, to: Infinity });
    }
    const deck = this.decks[this.decks.length - 1];
    if (!deck || deck.to < Infinity) return;
    piece.deck = deck;
    piece.high = C[n >> 1].y > deck.y + 8;
    if (type === 'climb' || type === 'breach' || type === 'spiral') return;
    const under = C.findIndex((c) => c.y < deck.y - 45);
    if (under >= 0) deck.to = start + under * STEP + 160;
  }

  // The way you go, down the middle: the point at some distance, on a ramp or halfway through a jump
  middleAt(dist, out) {
    const piece = this.pieces.find((p) => dist < p.start + p.length) || this.last;
    const { arc } = piece;
    const s = dist - piece.start;
    const d = arc ? Math.max(0, s + arc.gap) : 0;
    const flying = arc ? arc.from.y + d * arc.launch - 0.5 * arc.bend * d * d : -Infinity;
    if (s < 0 && arc) return out.set(arc.from.x + Math.sin(arc.yaw) * d, flying, arc.from.z - Math.cos(arc.yaw) * d);
    const at = clamp(s / STEP, 0, piece.n);
    const i = Math.min(piece.n - 1, Math.floor(at));
    out.lerpVectors(piece.C[i], piece.C[i + 1], at - i);
    if (s < 90) out.y = Math.max(out.y, flying); // you touch down a little way into the ramp
    return out;
  }

  deckAt(dist) { return this.decks.find((d) => dist >= d.from && dist <= d.to) || null; }

  // Keep the track built past `ahead`, and forget what fell away before `behind`.
  // The last piece always starts beyond `ahead`, so scenery knows what comes next.
  update(behind, ahead) {
    while (!this.last || this.last.start < ahead) this.extend();
    while (this.pieces.length > 1 && this.pieces[0].start + this.pieces[0].length < behind) {
      this.onRemove(this.pieces.shift());
    }
    if (this.decks.length && this.decks[0].to < behind) this.decks.shift();
  }

  clear() {
    this.pieces.forEach(this.onRemove);
    this.pieces = [];
  }
}
