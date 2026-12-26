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

// How a piece can end. run = how far past the gap a clean jump touches down,
// land = how steeply the next piece starts, to match how riders come down.
const EXITS = {
  jump: { gap: [28, 50], run: 24, land: -0.32, under: 0.8 },
  step: { gap: [13, 17], run: 9, land: -0.2, under: 0.25 },
  glide: { gap: [185, 225], run: 38, land: -0.36, under: 1.5 },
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
    type, world, energy, gate, length: rand(200, 270), slope: rand(-0.16, -0.11), pull: 38,
    hills: 0, hillLength: 100, sway: 0, sways: 0, weave: rand(3, 6), weaves: rand(0.7, 1.4), offset: 0,
    open: false, ribs: false, pad: false, exit: rng() < 0.45 ? 'join' : 'jump',
  };

  switch (type) {
    case 'start':
      d.length = 170; d.weave = 0; d.exit = 'join'; turn = 0;
      break;
    case 'arrive': // a wide welcome after flying into a new world
      d.length = 280; shape = { w: 17, k: 0.024 }; d.weave = 7; turn *= 0.4;
      break;
    case 'pipe':
      shape = { w: rand(9.5, 13), k: rand(0.026, 0.04) }; d.pad = energy > 0.3 && rng() < 0.5;
      break;
    case 'bowl':
      d.length = rand(260, 340); shape = { w: rand(15, 18), k: rand(0.026, 0.032) }; d.weave = 10; d.weaves = rand(1, 1.7);
      break;
    case 'hills':
      d.length = rand(300, 380); d.hills = rand(0.12, 0.19); d.hillLength = rand(90, 120); d.weave = 3; turn *= 0.6;
      shape = { w: 13, k: 0.022 };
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
    case 'tunnel':
      d.length = rand(330, 420); shape = { w: 10.5, k: 0.042 }; d.ribs = true; d.sway = side * 0.14; d.sways = 1.5; d.weave = 4;
      break;
    case 'drop': // a huge fall, then the speed carries you out
      d.length = rand(330, 380); d.slope = -0.74; d.pull = 120; d.weave = 0; turn *= 0.2; d.exit = 'jump';
      shape = { w: 13, k: 0.028 };
      break;
    case 'glide': // a run-up to a very long flight
      d.length = 230; d.slope = -0.24; d.pull = 70; d.weave = 0; turn *= 0.4; shape = { w: 13, k: 0.03 };
      break;
  }

  if (type === 'step') d.exit = 'step';
  else if (type === 'glide') d.exit = 'glide';
  else if (next === 'step') d.exit = 'jump';
  d.kick = { join: d.slope, jump: rand(0.1, 0.19), step: 0.1, glide: 0.3 }[d.exit];

  if (Math.abs(yaw + turn) > 0.8) turn = -Math.sign(yaw) * Math.abs(turn);
  d.turn = turn;
  const middle = { ...PIPE, ...shape };
  d.keys = keys || (type === 'step' ? [[0, middle]] : [[rand(0.12, 0.2), PIPE], [0.34, middle], [0.76, middle], [0.92, PIPE]]);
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
  constructor(design, startPos, startYaw, startDist, landing) {
    const n = Math.round(design.length / STEP);
    const length = n * STEP;
    const { type, world, energy, exit, gate, ribs } = design;
    Object.assign(this, {
      n, length, type, world, energy, exit, ribs, leadsToGate: gate, start: startDist,
      near: 0, C: [], T: [], R: [], U: [], prof: new Float32Array((n + 1) * SLOTS),
      line: new Float32Array(n + 1), // a nice path to follow, used by the autopilot
      pad: null, arc: null, gate: null, joined: false,
    });

    const inStart = Math.min(30, length * 0.18);
    const inLength = Math.min(55, length * 0.3);
    const pull = Math.min(design.pull, length * 0.4);
    const p = startPos.clone();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const s = i * STEP;
      const yaw = startYaw + design.turn * smooth((t - 0.15) / 0.75)
        + design.sway * Math.sin(TAU * design.sways * clamp((t - 0.2) / 0.7, 0, 1)) * smooth((t - 0.2) / 0.12) * smooth((0.94 - t) / 0.12);
      let pitch = lerp(landing, design.slope, smooth((s - inStart) / inLength));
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

      const sh = shapeAt(design.keys, t);
      const openLeft = design.open ? smooth((sh.m - 0.15) / 0.2) : 0;
      const openRight = design.open ? smooth((-sh.m - 0.15) / 0.2) : 0;
      this.prof.set([sh.w, sh.k, sh.m, sh.r, sh.c, Math.max(sh.o, openLeft), Math.max(sh.o, openRight)], i * SLOTS);
      const weave = design.weave * Math.sin(TAU * design.weaves * clamp((t - 0.2) / 0.66, 0, 1));
      this.line[i] = clamp(sh.m * 5.5 + design.offset * (sh.r / 0.45) + sh.c * 0.4 + weave, 2 - sh.w, sh.w - 2);
      this.endYaw = yaw;
      this.endPitch = pitch;
    }
    if (design.pad) {
      const i = Math.round(n * 0.55);
      this.pad = { i, s: i * STEP, x: this.line[i], used: false };
    }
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
    this.dist = 0; // where the last piece ends
    this.last = null;
    this.plan = [];
    this.world = -1;
    this.onAdd = onAdd || (() => {});
    this.onRemove = onRemove || (() => {});
  }

  // Every world is a little journey: calm, building up, a big moment, then a
  // long flight through the gate into the next one
  planWorld() {
    const count = ++this.world;
    const world = worldAt(count);
    const types = [];
    const pick = (list, amount, low, high) => {
      let bag = [];
      for (let i = 0; i < amount; i++) {
        if (!bag.length) bag = [...list].sort(() => this.rng() - 0.5);
        if (types.length && bag.length > 1 && bag[bag.length - 1] === types[types.length - 1].name) bag.unshift(bag.pop());
        types.push({ name: bag.pop(), energy: lerp(low, high, amount > 1 ? i / (amount - 1) : 1) });
      }
    };
    types.push({ name: count ? 'arrive' : 'start', energy: 0.05 });
    pick(world.calm, 3, 0.08, 0.25);
    pick(world.build, 4, 0.42, 0.78);
    world.peak.forEach((name) => types.push({ name, energy: 1 }));
    for (const { name, energy } of types) {
      const row = name === 'steps' ? 4 + Math.floor(this.rng() * 3) : 1;
      for (let i = 0; i < row; i++) this.plan.push({ type: name === 'steps' ? 'step' : name, world: count, energy });
    }
    this.plan.push({ type: 'glide', world: count, energy: 0.6, gate: true });
  }

  extend() {
    const { last, rng } = this;
    if (!this.plan.length) this.planWorld();
    const step = this.plan.shift();
    const diff = difficulty(this.dist);
    const pos = new THREE.Vector3();
    let yaw = 0;
    let start = 0;
    let landing = -0.15;
    let arc = null;
    let gate = null;

    if (last) {
      yaw = last.endYaw;
      const end = last.C[last.n];
      if (last.exit === 'join') {
        pos.copy(end);
        start = this.dist;
        landing = last.endPitch;
      } else {
        // Draw the jump first, as a curve that leaves this piece's lip and meets
        // the next piece at its own angle. Then put the next piece under it.
        const { gap: [short, long], run, land, under } = EXITS[last.exit];
        let gap = lerp(short, long, rng());
        if (last.exit === 'jump') gap *= worldAt(last.world).ride.gap * lerp(1, 1.3, diff);
        const reach = gap + run;
        const launch = Math.tan(last.endPitch);
        const bend = (launch - Math.tan(land)) / reach;
        const at = (d) => new THREE.Vector3(
          end.x + Math.sin(yaw) * d, end.y + d * launch - 0.5 * bend * d * d, end.z - Math.cos(yaw) * d);
        pos.copy(at(gap));
        pos.y = at(reach).y - run * Math.tan(land) - under;
        start = this.dist + gap;
        landing = land;
        arc = { launch, bend, y: end.y, big: last.exit === 'glide' };
        if (last.leadsToGate) {
          const middle = at(gap * 0.5);
          gate = { pos: middle, dir: at(gap * 0.52).sub(middle).normalize(), radius: 27, world: step.world, last: null, passed: false };
        }
      }
    }

    const next = this.plan[0] && this.plan[0].type;
    const piece = new Piece(designPiece(step, next, rng, diff, yaw), pos, yaw, start, landing);
    piece.arc = arc;
    piece.gate = gate;
    piece.joined = Boolean(last && last.exit === 'join');
    this.last = piece;
    this.dist = piece.start + piece.length;
    this.pieces.push(piece);
    this.onAdd(piece);
  }

  // Keep the track built up to `ahead`, and forget what fell away before `behind`
  update(behind, ahead) {
    while (this.dist < ahead) this.extend();
    while (this.pieces.length > 1 && this.pieces[0].start + this.pieces[0].length < behind) {
      this.onRemove(this.pieces.shift());
    }
  }

  clear() {
    this.pieces.forEach(this.onRemove);
    this.pieces = [];
  }
}
