// How the rider moves: sliding, steering, drifting, flying and landing.

const _dir = new THREE.Vector3();
const _flat = new THREE.Vector3();

class Player {
  constructor(on = {}) {
    this.on = on; // things to call when something happens, like on.land()
    this.pos = new THREE.Vector3();
    this.prev = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.loc = {
      where: 0, s: 0, i: 0, f: 0, x: 0, h: 0, y: 0, gap: 0, w: 11, openL: false, openR: false,
      C: new THREE.Vector3(), T: new THREE.Vector3(), R: new THREE.Vector3(), U: new THREE.Vector3(),
      n: new THREE.Vector3(0, 1, 0),
    };
  }

  tell(name, ...args) { if (this.on[name]) this.on[name](...args); }

  reset(track) {
    const first = track.pieces[0];
    this.piece = first;
    first.near = 4;
    this.pos.copy(first.C[4]);
    this.prev.copy(this.pos);
    this.vel.copy(first.T[4]).multiplyScalar(30);
    Object.assign(this, {
      steer: 0, want: 0, grounded: true, airTime: 0, drift: 0, drifting: false, boost: 0, flow: 0,
      chain: 0, chainTime: 0, dead: false, leftBy: 'gap', D: 10, far: 10, speed: 30, rail: 0, lift: 0, arc: null,
    });
    first.locate(this.pos, this.loc);
    first.surface(this.loc);
  }

  addFlow(amount) { this.flow = clamp(this.flow + amount, 0, 5); }

  step(dt, input, track, front) {
    this.prev.copy(this.pos);
    const v = this.vel;
    this.want = this.dead ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.steer += (this.want - this.steer) * damp(10, dt);
    this.speed = v.length();

    if (this.grounded) this.slide(dt, input);
    else this.fly(dt, input);

    if (this.boost > 0) {
      const kick = Math.min(this.boost, 70 * dt);
      this.boost -= kick;
      v.addScaledVector(_dir.copy(v).normalize(), kick);
    }
    if (v.length() > TUNE.topSpeed) v.setLength(TUNE.topSpeed);

    this.pos.addScaledVector(v, dt);
    this.settle(track, front);
    if (!this.dead) this.collect();

    this.speed = v.length();
    this.flow = Math.max(0, this.flow - dt * (0.1 + this.flow * 0.05));
    this.chainTime -= dt;
    if (this.chainTime < 0) this.chain = 0;
    this.rail = Math.max(0, this.rail - dt * 5);
    this.lift *= 1 - damp(12, dt);
    if (this.grounded) this.airTime = 0;
    else this.airTime += dt;
  }

  cruise() {
    return Math.min(cruiseSpeed(this.D) + this.flow * TUNE.flowSpeed, TUNE.topSpeed - 8);
  }

  slide(dt, input) {
    const { vel: v, loc: g, speed, want } = this;
    const cruise = this.cruise();

    // Hold S while turning to drift. Letting go pays it back as a boost.
    this.drifting = input.brake && want !== 0 && speed > 18;
    if (this.drifting) {
      this.drift = Math.min(1, this.drift + dt / 0.95);
    } else if (this.drift > 0) {
      if (this.drift > 0.25) {
        this.boost += TUNE.driftBoost * this.drift;
        this.addFlow(0.5 * this.drift);
        this.tell('driftBoost', this.drift);
      }
      this.drift = 0;
    }

    // Steering turns the direction you are sliding in, so it never costs speed.
    const angle = Math.atan2(v.dot(g.R), Math.max(v.dot(g.T), 0.01));
    const grip = Math.min(1, 46 / Math.max(speed, 1));
    let rate = this.steer * grip * (this.drifting ? TUNE.driftTurn : TUNE.turn);
    const limit = this.drifting ? 1.0 : 0.78;
    if (rate * angle > 0) rate *= Math.max(0, 1 - (angle / limit) ** 2);
    const slant = Math.min(1, Math.abs(this.piece.prof[g.i * 6 + 2]) / 0.6);
    rate -= angle * (want ? 0.35 : lerp(1.7, 0.7, slant)); // straightens out when you let go
    v.applyAxisAngle(g.n, -rate * dt);

    let push = 0;
    if (input.go && !input.brake && speed < cruise) push += 3 + 26 * (1 - (speed / cruise) ** 2);
    if (speed > cruise) push -= (speed - cruise) * 0.42 + (speed - cruise) ** 2 * 0.014;
    if (!input.go && !input.brake) push -= speed * 0.1;
    if (input.brake) push -= this.drifting ? 6 : (speed > 12 ? 34 : 0);
    v.addScaledVector(_dir.copy(v).normalize(), push * dt);

    if (v.dot(g.T) < 10) v.addScaledVector(g.T, 26 * dt); // never get stuck
    v.y -= TUNE.gravity * dt;
  }

  fly(dt, input) {
    const { vel: v, loc: g, speed } = this;
    // Between ramps you can't steer yourself wide of the next one
    const wide = g.where < 0 && this.want * g.x > 0 && Math.abs(g.x) > g.w * 0.6;
    const want = wide ? 0 : this.want;
    if (wide) this.steer *= 1 - damp(14, dt);
    this.drifting = false;
    this.drift = 0;
    if (this.dead) {
      v.y -= TUNE.gravity * dt;
      return;
    }

    _flat.copy(g.T).setY(0).normalize();
    const sideways = v.dot(g.R);
    const angle = Math.atan2(sideways, Math.max(v.dot(_flat), 0.01));
    let rate = this.steer * Math.min(1, 46 / Math.max(speed, 1)) * TUNE.airTurn;
    if (rate * angle > 0) rate *= Math.max(0, 1 - (angle / 0.7) ** 2);
    rate -= angle * (want ? 0.2 : 0.9);
    v.applyAxisAngle(WORLD_UP, -rate * dt);

    // A gentle nudge back over the track. It fades as the run gets harder.
    const help = TUNE.airHelp * lerp(1, 0.5, difficulty(this.D)) * (want ? 0.3 : 1);
    const pull = clamp(-clamp(g.x, -g.w, g.w) * 1.2 - sideways * 0.7, -16, 16);
    v.addScaledVector(g.R, pull * help * dt);

    if (input.go && speed < this.cruise()) v.addScaledVector(_flat, 6 * dt);

    // Between ramps, gravity grows with speed so a jump keeps its shape. Going
    // fast still carries you further, just not over the whole next ramp.
    let gravity = TUNE.gravity;
    if (this.arc) {
      const flat = v.dot(_flat) ** 2;
      gravity = this.arc.bend * Math.min(flat, lerp(cruiseSpeed(this.D) ** 2, flat, 0.65));
    }
    if (g.where === 0) { // only once there's track below, so S can't drop you into a gap
      if (input.brake) gravity += TUNE.diveGravity;
      else if (!input.go) gravity += TUNE.dropGravity;
    }
    if (g.where === 0 && v.y < 0 && g.gap > 7) gravity += Math.min(18, (g.gap - 7) * 1.6);
    v.y -= gravity * dt;
  }

  // Work out what is under the rider, and land, slide or fall
  settle(track, front) {
    const { vel: v, pos: p, loc: g } = this;
    const list = track.pieces;
    let index = Math.max(0, list.indexOf(this.piece));
    for (; index < list.length; index++) {
      list[index].locate(p, g);
      if (g.where !== 1) break;
    }
    const piece = list[Math.min(index, list.length - 1)];
    this.piece = piece;
    piece.surface(g);
    this.D = piece.start + g.s;
    if (!this.dead) this.far = Math.max(this.far, this.D);

    const gone = this.D < front;
    let touching = false;
    if (g.where === 0 && !gone && !this.dead) {
      // Rails stop you sliding off closed edges
      let scraping = false;
      for (const side of [1, -1]) {
        const over = side * g.x - (g.w - 0.55);
        if ((side > 0 ? g.openR : g.openL) || over <= 0 || over > 3 || g.gap < -3.2 || g.gap > 40) continue;
        p.addScaledVector(g.R, -side * over);
        const outward = side * v.dot(g.R);
        if (outward > 0) v.addScaledVector(g.R, -side * outward);
        g.x -= side * over;
        piece.surface(g);
        this.rail = 1;
        scraping = true;
      }

      const into = v.dot(g.n);
      const near = g.gap <= 0.03 || (this.grounded && g.gap < 0.6 && (into < 4.5 || scraping));
      if (near && g.gap > -3.2 && Math.abs(g.x) <= g.w + 0.3) {
        touching = true;
        const before = v.length();
        if (into < 0 || this.grounded) v.addScaledVector(g.n, -into);
        if (this.grounded) v.setLength(before);
        else this.land(before, Math.asin(clamp(-into / before, 0, 1)));
        p.addScaledVector(g.U, -g.gap);
        if (Math.abs(g.gap) > 0.3) this.lift += g.gap;
        g.gap = 0;
      }
    }

    if (this.grounded && !touching) {
      this.leftBy = gone ? 'crumble' : g.where === 0 && Math.abs(g.x) > g.w - 0.6 ? 'edge' : 'gap';
      this.arc = null;
      if (g.where < 0 && piece.arc) {
        this.arc = piece.arc;
        v.y = lerp(v.y, this.arc.launch * Math.hypot(v.x, v.z), 0.7);
      }
      this.tell('launch');
    }
    this.grounded = touching;

    // Already in the air when the ramp ended? You still get a proper jump
    if (!touching && !this.dead && !this.arc && g.where < 0 && piece.arc && p.y > piece.arc.y - 1) {
      this.arc = piece.arc;
      v.y = Math.max(v.y, this.arc.launch * Math.hypot(v.x, v.z));
    }

    if (!this.dead && !touching && p.y < g.C.y - 26) {
      this.dead = true;
      this.tell('fall', gone ? 'crumble' : this.leftBy);
    }
  }

  land(before, angle) {
    // Keep most of your speed, even when you come down hard
    this.vel.setLength(lerp(this.vel.length(), before, 0.75));
    const degrees = angle * 57.3;
    const air = this.airTime;
    let quality = 'ok';
    if (air > 0.35) {
      if (degrees < 8) { quality = 'perfect'; this.boost += 7; this.addFlow(0.6); }
      else if (degrees < 16) { quality = 'smooth'; this.boost += 3; this.addFlow(0.2); }
      else if (degrees > 32) { quality = 'hard'; this.vel.multiplyScalar(0.88); this.addFlow(-1.2); }
    }
    this.tell('land', quality, degrees, air);
  }

  collect() {
    const { piece, pos, loc: g } = this;
    for (const orb of piece.orbs) {
      if (orb.taken || orb.pos.distanceToSquared(pos) > 12) continue;
      orb.taken = true;
      this.chain++;
      this.chainTime = 1.4;
      this.addFlow(0.02);
      this.boost += 0.25;
      this.tell('orb', orb, this.chain);
    }
    const { ring, pad } = piece;
    if (ring && !ring.passed) {
      const side = along(pos, ring.pos, ring.dir);
      if (ring.last !== null && ring.last < 0 && side >= 0) {
        ring.passed = true;
        if (pos.distanceTo(ring.pos) < ring.radius + 1) {
          this.boost += TUNE.ringBoost;
          this.addFlow(0.15);
          this.tell('ring', ring);
        }
      }
      ring.last = side;
    }
    if (pad && !pad.used && this.grounded && Math.abs(g.s - pad.s) < 6 && Math.abs(g.x - pad.x) < 3.2) {
      pad.used = true;
      this.boost += TUNE.padBoost;
      this.tell('pad');
    }
  }
}

// Plays by itself. Used behind the start screen, and to test the track.
function autopilot(player) {
  const { loc: g, piece } = player;
  let target = piece.prof[Math.min(g.i + 6, piece.n) * 6 + 2] * 6;
  for (const orb of piece.orbs) {
    if (!orb.taken && orb.s > g.s + 4 && orb.s < g.s + 32) { target = orb.x; break; }
  }
  const aim = (target - g.x) * 0.22 - player.vel.dot(g.R) * 0.1;
  return { go: true, brake: false, left: aim < -0.3, right: aim > 0.3 };
}

// One run: the track, the rider, and the crumbling edge chasing them
class Run {
  constructor(seed, on, onAdd, onRemove) {
    this.track = new Track(seed, onAdd, onRemove);
    this.track.update(-1e9, 760);
    this.player = new Player(on);
    this.player.reset(this.track);
    this.front = -160;
    this.time = 0;
  }

  step(dt, input) {
    const { player } = this;
    this.time += dt;
    player.step(dt, input, this.track, this.front);
    if (player.dead) return;
    if (this.time > 4) this.front += cruiseSpeed(player.D) * TUNE.crumbleSpeed * dt;
    this.front = Math.max(this.front, player.D - 230);
    this.track.update(this.front - 60, player.D + 760);
  }
}
