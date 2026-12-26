// Builds the endless track, one piece at a time.
//
// A piece is a line through space with a cross-section swept along it. The
// cross-section is a height for every sideways position x:
//   k = how curved it is (a pipe), m = how slanted it is (a surf ramp),
//   r = how much of a ridge it has, w = half its width, o = open edges.

const STEP = 2.5; // metres between samples along a piece
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const LANDING = -0.32; // how steeply every piece starts, to match how riders come down
const PIPE = { w: 11, k: 0.033, m: 0, r: 0, o: 0 };

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const difficulty = (dist) => clamp(dist / 5000, 0, 1);
const cruiseSpeed = (dist) => TUNE.baseSpeed + TUNE.speedGrowth * clamp(dist / TUNE.growthDistance, 0, 1);

// Decides what a piece looks like. This is the place to add new kinds.
function designPiece(type, rng, diff, yaw) {
  const rand = (a, b) => a + (b - a) * rng();
  let side = rng() < 0.5 ? -1 : 1;
  let turn = rand(-0.55, 0.55);
  const d = {
    type, length: rand(180, 240), slope: -0.13, landing: LANDING, kick: 0.15, gapScale: 1,
    wave: 0, waves: 0, open: false, weave: 5, weaves: 1, offset: 0, pad: rng() < 0.5, hint: '',
  };
  let shape = {};
  let keys = null;

  switch (type) {
    case 'start':
      d.length = 190; d.slope = d.landing = -0.17; d.weave = 0; d.pad = false; turn = 0;
      d.hint = 'Follow the lights';
      break;
    case 'pipe':
      d.hint = 'Ramps launch you. You can steer in the air too';
      break;
    case 'bowl':
      d.length = rand(230, 290); shape = { w: 16.5, k: 0.031 }; d.weave = 10; d.weaves = 1.5;
      d.hint = 'Hold S while turning to drift, then let go for a boost';
      break;
    case 'slant':
      if (Math.abs(yaw) > 0.3) side = Math.sign(yaw);
      d.length = rand(230, 280);
      shape = { w: 9.5, k: 0.002, m: side * 0.68 };
      turn = -side * Math.abs(turn); d.weave = 1; d.open = diff > 0.1; d.pad = false;
      d.hint = 'Steer up the slope to stay on it';
      break;
    case 'switch': {
      const a = { ...PIPE, w: 10, k: 0.003, m: side * 0.6 };
      const b = { ...a, m: -side * 0.5 };
      d.length = rand(280, 320); d.weave = 0; d.pad = false; turn *= 0.4; d.open = diff > 0.18;
      keys = [[0.2, PIPE], [0.34, a], [0.45, a], [0.62, b], [0.73, b], [0.88, PIPE]];
      break;
    }
    case 'snake':
      d.length = rand(250, 290); shape = { k: 0.044 }; d.wave = side * 0.22; d.waves = 1.5;
      turn *= 0.3; d.weave = 2;
      break;
    case 'plunge':
      d.length = rand(240, 280); d.slope = -0.42; d.kick = 0.2; d.gapScale = 1.45; d.weave = 0; turn *= 0.3;
      break;
    case 'ridge':
      shape = { w: 8.5, k: 0, r: 0.5, o: 1 }; d.offset = side * 2.6; d.weave = 0; d.pad = false; turn *= 0.3;
      break;
    case 'narrow':
      shape = { w: 4.8, k: 0.03, o: diff > 0.45 ? 1 : 0 }; d.weave = 1.5; turn *= 0.7; d.pad = true;
      break;
  }

  if (Math.abs(yaw + turn) > 0.7) turn = -Math.sign(yaw) * Math.abs(turn);
  d.turn = turn;
  d.length *= lerp(1, 1.4, diff); // you're moving faster later on
  const middle = { ...PIPE, ...shape };
  d.keys = keys || [[0.2, PIPE], [0.34, middle], [0.76, middle], [0.9, PIPE]];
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
  constructor(design, startPos, startYaw, startDist) {
    const n = Math.round(design.length / STEP);
    Object.assign(this, {
      n, length: n * STEP, start: startDist, type: design.type, hint: design.hint,
      gapScale: design.gapScale, near: 0, C: [], T: [], R: [], U: [],
      prof: new Float32Array((n + 1) * 6), orbs: [], pad: null, ring: null, arc: null,
    });

    const p = startPos.clone();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const s = i * STEP;
      const yaw = startYaw + design.turn * smooth((t - 0.25) / 0.6)
        + design.wave * Math.sin(Math.PI * 2 * design.waves * clamp((t - 0.22) / 0.66, 0, 1)) * smooth((t - 0.2) / 0.15);
      let pitch = lerp(design.landing, design.slope, smooth((s - 30) / 55));
      pitch = lerp(pitch, design.kick, smooth((s - (this.length - 38)) / 34));

      const c = Math.cos(pitch);
      const T = new THREE.Vector3(Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c);
      if (i > 0) p.addScaledVector(_v.copy(T).add(this.T[i - 1]).normalize(), STEP);
      const R = new THREE.Vector3().crossVectors(T, WORLD_UP).normalize();
      this.C.push(p.clone());
      this.T.push(T);
      this.R.push(R);
      this.U.push(new THREE.Vector3().crossVectors(R, T));

      const sh = shapeAt(design.keys, t);
      const openLeft = design.open ? smooth((sh.m - 0.15) / 0.2) : 0;
      const openRight = design.open ? smooth((-sh.m - 0.15) / 0.2) : 0;
      this.prof.set([sh.w, sh.k, sh.m, sh.r, Math.max(sh.o, openLeft), Math.max(sh.o, openRight)], i * 6);
      this.endYaw = yaw;
      this.endPitch = pitch;
    }

    // Lights to collect, laid along a good line through the piece
    for (let s = this.length * 0.26; s < this.length * 0.84; s += 11) {
      const i = Math.round(s / STEP);
      const t = i / n;
      const sh = shapeAt(design.keys, t);
      const wave = Math.sin(Math.PI * 2 * design.weaves * (t - 0.26) / 0.58);
      const x = clamp(sh.m * 5.5 + design.offset * (sh.r / 0.5) + design.weave * wave, 1.6 - sh.w, sh.w - 1.6);
      const pos = this.pointAt(i, x, new THREE.Vector3());
      pos.addScaledVector(this.normalAt(i, x, _v), 1.1);
      this.orbs.push({ pos, s: i * STEP, x, taken: false });
    }

    if (design.pad) {
      const i = Math.round(n * 0.55);
      const nearest = this.orbs.reduce((a, b) => (Math.abs(b.s - i * STEP) < Math.abs(a.s - i * STEP) ? b : a));
      this.pad = { i, s: i * STEP, x: nearest.x, used: false };
    }
  }

  heightAt(i, x) {
    const o = i * 6;
    const p = this.prof;
    const edge = Math.max(0, (Math.abs(x) - p[o] + 2.5) / 2.5);
    const lip = 1 - (x < 0 ? p[o + 4] : p[o + 5]);
    return p[o + 1] * x * x + p[o + 2] * x - p[o + 3] * (Math.sqrt(x * x + 4) - 2) + lip * edge * edge * 1.2;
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
    const a = o.i * 6;
    const b = a + 6;
    o.w = lerp(prof[a], prof[b], o.f);
    o.openL = lerp(prof[a + 4], prof[b + 4], o.f) > 0.5;
    o.openR = lerp(prof[a + 5], prof[b + 5], o.f) > 0.5;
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
    this.count = 0;
    this.dist = 0; // where the last piece ends
    this.last = null;
    this.onAdd = onAdd || (() => {});
    this.onRemove = onRemove || (() => {});
  }

  pickType() {
    const opening = ['start', 'pipe', 'bowl', 'slant', 'plunge', 'switch'];
    if (this.count < opening.length) return opening[this.count];
    const d = difficulty(this.dist);
    const pool = [
      ['pipe', 1.1 - d], ['bowl', 1.2], ['slant', 1.3], ['switch', 0.5 + d], ['snake', 0.9], ['plunge', 0.9],
      ['narrow', d > 0.2 ? 0.5 + d * 0.6 : 0], ['ridge', d > 0.35 ? 0.4 + d : 0],
    ].filter(([type]) => type !== this.last.type);
    let roll = this.rng() * pool.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [type, weight] of pool) if ((roll -= weight) <= 0) return type;
    return 'pipe';
  }

  extend() {
    const { last, rng } = this;
    const diff = difficulty(this.dist);
    const pos = new THREE.Vector3();
    let yaw = 0;
    let start = 0;
    let flight = null;

    if (last) {
      // Draw the jump first, as a curve that leaves this piece's lip and meets
      // the next piece at its own angle. Then put the next piece under it.
      yaw = last.endYaw;
      const end = last.C[last.n];
      const gap = (this.count === 1 ? 26 : lerp(30, 60, diff) * (0.85 + rng() * 0.35)) * last.gapScale;
      const reach = gap + 24;
      const launch = Math.tan(last.endPitch);
      const bend = (launch - Math.tan(LANDING)) / reach;
      const heightAt = (d) => d * launch - 0.5 * bend * d * d;
      flight = (d, out) => out.set(end.x + Math.sin(yaw) * d, end.y + heightAt(d), end.z - Math.cos(yaw) * d);
      flight.gap = gap;
      flight.arc = { launch, bend, y: end.y };
      flight(gap, pos).y = end.y + heightAt(reach) - (reach - gap) * Math.tan(LANDING) - 0.8;
      start = this.dist + gap;
    }

    const piece = new Piece(designPiece(this.pickType(), rng, diff, yaw), pos, yaw, start);
    if (flight) {
      const { gap } = flight;
      piece.arc = flight.arc;
      const at = flight(gap * 0.55, new THREE.Vector3());
      const ahead = flight(gap * 0.6, new THREE.Vector3());
      at.y += 1.2;
      ahead.y += 1.2;
      piece.ring = { pos: at, dir: ahead.sub(at).normalize(), radius: 6.5, last: null, passed: false };
      for (const part of [0.15, 0.35, 0.75, 0.95]) {
        const orb = flight(gap * part, new THREE.Vector3());
        orb.y += 1.1;
        piece.orbs.push({ pos: orb, s: gap * part - gap, x: 0, taken: false });
      }
    }

    this.count++;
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
