// How the rider moves: sliding, steering, drifting, flying, spinning and landing.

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
    this.piece = track.pieces[0];
    Object.assign(this, { far: 0, energy: 0, flow: 0, steer: 0, want: 0, braked: false });
    this.placeAt(4, 0, 30);
    this.grounded = true;
  }

  // Put the rider on the current piece, at sample i
  placeAt(i, height, speed) {
    const { piece } = this;
    piece.near = Math.min(i, piece.n - 1);
    this.pos.copy(piece.C[i]).addScaledVector(piece.U[i], piece.heightAt(i, 0) + height);
    this.prev.copy(this.pos);
    this.vel.copy(piece.T[i]).multiplyScalar(speed);
    Object.assign(this, {
      grounded: false, airTime: 0, drift: 0, drifting: false, boost: 0, dead: false, leftBy: 'gap', speed,
      rail: 0, lift: 0, turbo: 0, arc: null, climb: 0, spin: 0, spinRate: 0, flip: 0, flipping: false, flips: 0,
    });
    piece.locate(this.pos, this.loc);
    piece.surface(this.loc);
    this.D = piece.start + this.loc.s;
  }

  // After a fall: back on the track, a little further along
  rescue() {
    const { piece, loc: g } = this;
    this.flow = 0;
    this.placeAt(clamp((g.where < 0 ? 0 : g.i) + 6, 4, Math.max(4, piece.n - 10)), 2, 38);
    this.tell('rescue');
  }

  addFlow(amount) { this.flow = clamp(this.flow + amount, 0, 5); }

  step(dt, input, track, front) {
    this.prev.copy(this.pos);
    const v = this.vel;
    this.want = this.dead ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.steer += (this.want - this.steer) * damp(9, dt);
    this.speed = v.length();

    if (this.grounded) this.slide(dt, input);
    else this.fly(dt, input);
    this.braked = Boolean(input.brake);

    if (this.boost > 0) {
      const kick = Math.min(this.boost, 45 * dt);
      this.boost -= kick;
      v.addScaledVector(_dir.copy(v).normalize(), kick);
    }
    if (v.length() > TUNE.topSpeed) v.setLength(TUNE.topSpeed);

    this.pos.addScaledVector(v, dt);
    this.settle(track, front);
    if (!this.dead) this.touch();

    this.speed = v.length();
    this.energy += (this.piece.energy - this.energy) * damp(0.7, dt);
    this.flow = Math.max(0, this.flow - dt * (0.06 + this.flow * 0.04));
    this.rail = Math.max(0, this.rail - dt * 5);
    this.turbo = Math.max(0, this.turbo - dt);
    this.lift *= 1 - damp(12, dt);
    if (this.grounded) this.airTime = 0;
    else this.airTime += dt;
  }

  // Speed breathes with the music: slower when it's calm, faster in big moments
  cruise() {
    const speed = cruiseSpeed(this.D) * lerp(0.9, 1.15, this.energy) + this.flow * TUNE.flowSpeed + this.rush() * TUNE.boosterSpeed;
    return Math.min(speed, TUNE.topSpeed - 4);
  }

  // How boosted you are, 0 to 1. Eases out over the last bit.
  rush() { return smooth(this.turbo / 0.9); }

  // Follow a tight bend like the spiral, so you only have to lean a little
  follow(dt) {
    const { piece, loc: g, vel: v } = this;
    if (piece.guide && g.where === 0) v.applyAxisAngle(WORLD_UP, -piece.guide * piece.curve[g.i] * v.dot(g.T) * dt);
  }

  slide(dt, input) {
    const { vel: v, loc: g, speed, want } = this;
    const cruise = this.cruise();

    // Any leftover spin settles quickly
    this.spin *= 1 - damp(9, dt);
    this.flip *= 1 - damp(9, dt);

    // Hold S while turning to drift. Letting go pays it back as a boost.
    this.drifting = Boolean(input.brake) && want !== 0 && speed > 18;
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
    const sideways = v.dot(g.R);
    const angle = Math.atan2(sideways, Math.max(v.dot(g.T), 0.01));
    const grip = Math.min(1, 46 / Math.max(speed, 1));
    let rate = this.steer * grip * (this.drifting ? TUNE.driftTurn : TUNE.turn);
    const limit = this.drifting ? 1.0 : 0.78;
    if (rate * angle > 0) rate *= Math.max(0, 1 - (angle / limit) ** 2);
    const slant = Math.min(1, Math.abs(this.piece.prof[g.i * SLOTS + 2]) / 0.6);
    rate -= angle * (want ? 0.35 : lerp(1.5, 0.7, slant)); // straightens out when you let go
    v.applyAxisAngle(g.n, -rate * dt);
    this.follow(dt);

    // Reaching the top of a turn up a wall plays a note
    const outward = sideways * Math.sign(g.x);
    if (Math.abs(g.x) > g.w * 0.28) {
      if (this.climb > 2.5 && outward < 0.8) {
        this.tell('carve', clamp(Math.abs(g.x) / g.w, 0, 1));
        this.climb = 0;
      } else this.climb = Math.max(this.climb, outward);
    } else this.climb = 0;

    let push = 0;
    if (input.go && !input.brake && speed < cruise) push += 3 + 24 * (1 - (speed / cruise) ** 2);
    if (speed > cruise) push -= (speed - cruise) * 0.36 + (speed - cruise) ** 2 * 0.01;
    if (!input.go && !input.brake) push -= speed * 0.1;
    if (input.brake) push -= this.drifting ? 6 : (speed > 12 ? 34 : 0);
    v.addScaledVector(_dir.copy(v).normalize(), push * dt);

    if (v.dot(g.T) < 10) v.addScaledVector(g.T, 26 * dt); // never get stuck
    v.y -= TUNE.gravity * dt;
  }

  fly(dt, input) {
    const { vel: v, loc: g, speed } = this;
    this.drifting = false;
    this.drift = 0;
    this.climb = 0;
    this.trick(dt, input);
    if (this.dead) {
      v.y -= TUNE.gravity * dt;
      return;
    }

    // You can't steer yourself wide of the ramp in the air, so holding A or D
    // for a spin is always safe. Sliding off an open edge still drops you.
    const slid = this.leftBy === 'edge';
    const guided = !slid && (g.where < 0 || Boolean(this.arc) || g.openL || g.openR);
    const wide = guided && this.want * g.x > 0 && Math.abs(g.x) > g.w * 0.5;
    const want = wide ? 0 : this.want;
    if (wide) this.steer *= 1 - damp(14, dt);

    _flat.copy(g.T).setY(0).normalize();
    const sideways = v.dot(g.R);
    const angle = Math.atan2(sideways, Math.max(v.dot(_flat), 0.01));
    let rate = this.steer * Math.min(1, 46 / Math.max(speed, 1)) * TUNE.airTurn;
    const limit = guided ? 0.2 : 0.5;
    if (rate * angle > 0) rate *= Math.max(0, 1 - (angle / limit) ** 2);
    rate -= angle * (want ? 0.3 : 0.9);
    v.applyAxisAngle(WORLD_UP, -rate * dt);
    this.follow(dt);

    // A gentle nudge back over the track
    const help = TUNE.airHelp * (want ? 0.4 : 1);
    const pull = clamp(-clamp(g.x, -g.w, g.w) * 1.2 - sideways * 0.7, -16, 16);
    v.addScaledVector(g.R, pull * help * dt);
    const outward = sideways * Math.sign(g.x);
    if (outward > 0 && Math.abs(g.x) > g.w * 0.6) v.addScaledVector(g.R, -Math.sign(g.x) * outward * damp(7, dt));

    const over = Math.abs(g.x) - (g.w - 2.5);
    if (guided && over > 0) v.addScaledVector(g.R, (-Math.sign(g.x) * over * 4 - sideways) * damp(8, dt));

    // Speeding up along the way we're already flying keeps the jump's shape
    const target = this.arc && this.arc.big ? Math.max(this.cruise(), 52) : input.go ? this.cruise() : 0;
    if (speed < target) v.multiplyScalar(1 + (8 * dt) / speed);

    // Between ramps, gravity grows with speed so a jump keeps its shape. Going
    // fast still carries you further, just not over the whole next ramp.
    let gravity = TUNE.gravity * worldAt(this.piece.world).float;
    if (this.arc) {
      const flat = v.dot(_flat) ** 2;
      gravity = this.arc.bend * Math.min(flat, lerp(cruiseSpeed(this.D) ** 2, flat, this.piece.type === 'step' ? 1 : this.arc.big ? 0.92 : 0.65));
    }
    if (g.where === 0 && v.y < 0 && g.gap > 7) gravity += Math.min(18, (g.gap - 7) * 1.6);
    v.y -= gravity * dt;
  }

  // Hold A or D in the air to spin, tap S to flip. Let go and it finishes the
  // turn by itself, so there's no way to land one badly.
  trick(dt, input) {
    if (this.want && this.airTime > 0.18) {
      this.spinRate += (-this.want * 6.6 - this.spinRate) * damp(8, dt);
    } else {
      const turns = this.spin / TAU;
      const goal = TAU * (this.spinRate > 0 ? Math.ceil(turns - 0.2) : Math.floor(turns + 0.2));
      this.spinRate += ((goal - this.spin) * 5 - this.spinRate) * damp(12, dt);
    }
    this.spin += this.spinRate * dt;

    if (input.brake && !this.braked && !this.flipping && this.airTime > 0.1) { this.flipping = true; this.flip = 0; }
    if (this.flipping) {
      this.flip += (dt * TAU) / 0.8;
      if (this.flip >= TAU) { this.flip = 0; this.flipping = false; this.flips++; }
    }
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
    const alongside = g.where === 0 || (piece.joined && g.where < 0 && g.s > -0.8);
    let touching = false;
    if (alongside && !gone && !this.dead) {
      // Rails stop you sliding off closed edges
      let scraping = false;
      for (const side of [1, -1]) {
        const over = side * g.x - (g.w - 0.55);
        if ((side > 0 ? g.openR : g.openL) || over <= 0 || over > (this.grounded ? 3 : 9) || g.gap < -3.2 || g.gap > 40) continue;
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
      Object.assign(this, { spin: 0, spinRate: 0, flip: 0, flipping: false, flips: 0 });
      if (g.where < 0 && piece.arc) {
        this.arc = piece.arc;
        v.y = lerp(v.y, this.arc.launch * Math.hypot(v.x, v.z), 0.7);
      }
      this.tell('launch', this.arc ? this.arc.kind : 'hop');
    }
    this.grounded = touching;

    // Already in the air when the ramp ended? You still get a proper jump
    if (!touching && !this.dead && !this.arc && g.where < 0 && piece.arc && p.y > piece.arc.y - 1) {
      this.arc = piece.arc;
      v.y = Math.max(v.y, this.arc.launch * Math.hypot(v.x, v.z));
    }

    // On a big jump the next ramp starts far above the one you left
    const low = g.where < 0 && piece.arc ? Math.min(g.C.y, piece.arc.y) : g.C.y;
    if (!this.dead && !touching && p.y < low - 26) {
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
      if (degrees < 8) { quality = 'perfect'; this.boost += 4; this.addFlow(0.5); }
      else if (degrees < 16) { quality = 'smooth'; this.boost += 2; this.addFlow(0.2); }
    }

    const turns = Math.floor((Math.abs(this.spin) + 1.3) / TAU) + this.flips + (this.flip > 4.4 ? 1 : 0);
    this.spin -= Math.round(this.spin / TAU) * TAU; // only what's left of the last turn
    if (this.flip > Math.PI) this.flip -= TAU;
    Object.assign(this, { spinRate: 0, flipping: false, flips: 0 });
    if (turns > 0) {
      this.boost += TUNE.trickBoost * Math.min(turns, 3);
      this.addFlow(0.25 * Math.min(turns, 3));
    }
    this.tell('land', { quality, degrees, air, turns, type: this.piece.type });
  }

  // Things you pass through or over
  touch() {
    const { piece, pos, loc: g } = this;
    const { gate, pads } = piece;
    if (gate && !gate.passed) {
      const side = along(pos, gate.pos, gate.dir);
      if (gate.last !== null && gate.last < 0 && side >= 0) {
        gate.passed = true;
        this.tell('gate', gate);
      }
      gate.last = side;
    }
    for (const pad of pads) {
      if (pad.used || Math.abs(g.s - pad.s) > 8 || Math.abs(g.x - pad.x) > 3.8 || g.gap > 2) continue;
      pad.used = true;
      this.turbo = TUNE.boosterTime;
      this.boost += TUNE.boosterKick;
      this.tell('booster');
    }
  }
}

// Plays by itself. Used behind the start screen, and to test the track.
function autopilot(player) {
  const { loc: g, piece } = player;
  const target = piece.line[Math.min(g.where < 0 ? 0 : g.i + 7, piece.n)];
  const aim = (target - g.x) * 0.22 - player.vel.dot(g.R) * 0.1;
  return { go: true, brake: false, left: aim < -0.3, right: aim > 0.3 };
}

// One run: the track, the rider, and the track falling away behind them
class Run {
  constructor(seed, on, onAdd, onRemove, world = 0) {
    this.track = new Track(seed, onAdd, onRemove);
    this.track.world = world - 1;
    this.track.update(-1e9, 760);
    this.player = new Player(on);
    this.player.reset(this.track);
    this.front = -160;
    this.time = 0;
    this.lost = 0; // seconds since falling
  }

  step(dt, input) {
    const { player } = this;
    this.time += dt;
    player.step(dt, input, this.track, this.front);
    if (player.dead) {
      this.lost += dt;
      if (TUNE.fallEndsRun || this.lost < 0.8) return;
      player.rescue();
    }
    this.lost = 0;
    // It crumbles behind you, but it never catches you
    this.front = Math.min(Math.max(this.front + cruiseSpeed(player.D) * dt, player.D - 230), player.D - 70);
    this.track.update(this.front - 60, player.D + 760);
  }
}
