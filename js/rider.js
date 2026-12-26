// The rider on their board, plus the light trail and sparks.

// Each pose says where the joints are. x = right, y = up, -z = forward.
// The rider stands sideways, like on a snowboard.
const POSES = {
  ride: {
    hip: [-0.1, 0.8, 0.05], chest: [0.08, 1.26, -0.02], head: [0.16, 1.62, -0.12],
    elbowF: [0.4, 1.12, -0.38], handF: [0.66, 1.08, -0.7], elbowB: [-0.18, 1.12, 0.36], handB: [-0.46, 1.14, 0.68],
    kneeF: [0.32, 0.52, -0.42], footF: [0.02, 0.12, -0.52], kneeB: [0.32, 0.5, 0.42], footB: [0.02, 0.12, 0.55],
  },
  tuck: {
    hip: [-0.2, 0.6, 0.12], chest: [0.14, 0.93, -0.14], head: [0.3, 1.2, -0.34],
    elbowF: [0.42, 0.78, -0.48], handF: [0.44, 0.66, -0.84], elbowB: [-0.02, 0.98, 0.36], handB: [-0.24, 1.08, 0.74],
    kneeF: [0.4, 0.48, -0.44], footF: [0.02, 0.12, -0.55], kneeB: [0.38, 0.42, 0.42], footB: [0.02, 0.12, 0.58],
  },
  air: {
    hip: [-0.14, 0.74, 0.04], chest: [0.02, 1.2, 0], head: [0.1, 1.56, -0.08],
    elbowF: [0.42, 1.36, -0.26], handF: [0.84, 1.6, -0.4], elbowB: [-0.36, 1.34, 0.22], handB: [-0.8, 1.56, 0.32],
    kneeF: [0.38, 0.6, -0.4], footF: [0.02, 0.12, -0.46], kneeB: [0.38, 0.6, 0.42], footB: [0.02, 0.12, 0.5],
  },
  grab: { // tucked up small, one hand on the board, while spinning
    hip: [-0.2, 0.56, 0.06], chest: [0.12, 0.86, -0.02], head: [0.28, 1.14, -0.12],
    elbowF: [0.44, 0.6, -0.3], handF: [0.36, 0.18, -0.16], elbowB: [-0.06, 1.14, 0.4], handB: [-0.2, 1.42, 0.7],
    kneeF: [0.42, 0.54, -0.38], footF: [0.02, 0.12, -0.46], kneeB: [0.42, 0.52, 0.4], footB: [0.02, 0.12, 0.5],
  },
  drift: {
    hip: [-0.26, 0.52, 0.1], chest: [-0.1, 0.92, -0.04], head: [0.02, 1.24, -0.16],
    elbowF: [0.24, 1.08, -0.42], handF: [0.4, 1.32, -0.74], elbowB: [-0.42, 0.62, 0.34], handB: [-0.66, 0.24, 0.5],
    kneeF: [0.34, 0.46, -0.48], footF: [0.02, 0.12, -0.62], kneeB: [0.3, 0.4, 0.46], footB: [0.02, 0.12, 0.62],
  },
};
const BONES = [
  ['hip', 'chest', 0.17], ['chest', 'head', 0.07],
  ['chest', 'elbowF', 0.075], ['elbowF', 'handF', 0.06], ['chest', 'elbowB', 0.075], ['elbowB', 'handB', 0.06],
  ['hip', 'kneeF', 0.11], ['kneeF', 'footF', 0.085], ['hip', 'kneeB', 0.11], ['kneeB', 'footB', 0.085],
];

const riderMaterial = new THREE.ShaderMaterial({
  uniforms: { ...shared, uGlow: { value: 1 } },
  vertexShader: /* glsl */ `
    varying vec3 vN, vV;
    void main() {
      vec4 view = modelViewMatrix * vec4(position, 1.0);
      vN = normalMatrix * normal;
      vV = -view.xyz;
      gl_Position = projectionMatrix * view;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uLine, uHot, uGlass;
    uniform float uGlow;
    varying vec3 vN, vV;
    void main() {
      float rim = clamp(1.0 - dot(normalize(vN), normalize(vV)), 0.0, 1.0);
      vec3 c = uGlass * 0.4 + uLine * pow(rim, 2.0) * 1.5 * uGlow + uHot * pow(rim, 4.5) * 2.2 * uGlow;
      gl_FragColor = vec4(c, 1.0);
    }
  `,
});

class Rider {
  constructor(scene) {
    this.root = new THREE.Group();   // follows the slope and direction
    this.body = new THREE.Group();   // leans, spins and flips
    this.root.add(this.body);
    this.root.scale.setScalar(1.3);
    scene.add(this.root);

    this.weights = { ride: 1, tuck: 0, air: 0, grab: 0, drift: 0 };
    this.joints = {};
    for (const name in POSES.ride) this.joints[name] = new THREE.Vector3(...POSES.ride[name]);

    this.bones = BONES.map(([a, b, radius]) => {
      const rest = this.joints[a].distanceTo(this.joints[b]);
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, rest, 5, 14), riderMaterial);
      this.body.add(mesh);
      return { a, b, rest, mesh };
    });
    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 16), riderMaterial);
    this.body.add(this.head);

    // The board, with a bright shell just behind it for a neon outline
    const deck = new THREE.CapsuleGeometry(0.33, 1.75, 8, 20).rotateX(Math.PI / 2);
    const board = new THREE.Mesh(deck, riderMaterial);
    board.scale.y = 0.13;
    board.position.y = 0.07;
    this.edgeMaterial = new THREE.MeshBasicMaterial({ side: THREE.BackSide, toneMapped: false });
    const edge = new THREE.Mesh(deck, this.edgeMaterial);
    edge.scale.set(1.16, 0.2, 1.05);
    edge.position.y = 0.07;
    this.body.add(board, edge);

    this.up = new THREE.Vector3(0, 1, 0);
    this.lean = 0;
    this.yaw = 0;
    this.squash = 0;
    this.pivot = 0;
    this.tint = new THREE.Color();
    this.trail = new Trail(scene);
    this.sparks = new Sparks(scene);
    this.basis = new THREE.Matrix4();
    this.target = new THREE.Quaternion();
    this.offset = new THREE.Vector3();
  }

  update(dt, player, pos) {
    const { vel, loc, grounded, steer, drifting, speed, flow, drift } = player;

    // Face where we're going, standing on whatever we're sliding on
    const forward = new THREE.Vector3().copy(vel).normalize();
    this.up.lerp(grounded ? loc.n : WORLD_UP, damp(grounded ? 14 : 3.5, dt)).normalize();
    const right = new THREE.Vector3().crossVectors(forward, this.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward);
    this.basis.makeBasis(right, up, forward.clone().negate());
    this.target.setFromRotationMatrix(this.basis);
    this.root.quaternion.slerp(this.target, damp(16, dt));
    this.root.position.copy(pos);

    this.lean += (-steer * (drifting ? 0.62 : 0.42) - this.lean) * damp(8, dt);
    this.yaw += ((drifting ? -steer * 0.75 : -steer * 0.16) - this.yaw) * damp(8, dt);
    this.squash *= 1 - damp(6, dt);
    this.pivot += ((grounded ? 0 : 0.7) - this.pivot) * damp(12, dt);
    this.body.rotation.set(player.flip, this.yaw + player.spin, this.lean, 'ZYX');
    // In the air, turn around the middle of the body instead of the feet
    this.offset.set(0, this.pivot, 0).applyEuler(this.body.rotation);
    this.body.position.set(0, this.pivot, 0).sub(this.offset);

    // Blend between poses
    const goal = { ride: 0, tuck: 0, air: 0, grab: 0, drift: 0 };
    if (!grounded && player.airTime > 0.12) {
      goal.grab = player.flipping ? 1 : clamp(Math.abs(player.spinRate) / 6, 0, 1);
      goal.air = 1 - goal.grab;
    } else if (drifting) goal.drift = 1;
    else { goal.tuck = clamp((speed - 48) / 26 + this.squash, 0, 1); goal.ride = 1 - goal.tuck; }
    for (const pose in goal) this.weights[pose] += (goal[pose] - this.weights[pose]) * damp(8, dt);
    for (const name in this.joints) {
      const joint = this.joints[name].set(0, 0, 0);
      for (const pose in goal) {
        const [x, y, z] = POSES[pose][name];
        const w = this.weights[pose];
        joint.x += x * w; joint.y += y * w; joint.z += z * w;
      }
      if (!name.startsWith('foot')) joint.y *= 1 - this.squash * 0.3;
    }
    for (const { a, b, rest, mesh } of this.bones) {
      const from = this.joints[a];
      const dir = new THREE.Vector3().subVectors(this.joints[b], from);
      const length = dir.length();
      mesh.position.copy(from).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(WORLD_UP, dir.divideScalar(length));
      mesh.scale.y = length / rest;
    }
    this.head.position.copy(this.joints.head);

    // Everything glows brighter as flow builds. Drifts and boosters add their own color.
    const heat = drift > 0.95 ? 1 : drift * 0.35;
    const rush = player.rush();
    this.tint.copy(shared.uLine.value).lerp(shared.uAccent.value, heat).lerp(shared.uBoost.value, rush).multiplyScalar(1.6 + flow * 0.25 + drift);
    this.edgeMaterial.color.copy(this.tint);
    riderMaterial.uniforms.uGlow.value = 0.85 + flow * 0.1;

    const tail = pos.clone().addScaledVector(forward, -1.2).addScaledVector(up, 0.12);
    this.trail.update(tail, right, 0.34 + flow * 0.08 + drift * 0.3 + rush * 0.35, this.tint, 0.5 + flow * 0.08 + rush * 0.3);

    if (drifting) this.sparks.burst(2 + Math.round(drift * 3), tail, vel, 0.55, 5 + drift * 6, up, this.tint, 0.45);
    else if (player.rail > 0.4 && grounded) {
      const side = pos.clone().addScaledVector(loc.R, Math.sign(loc.x) * 0.6);
      this.sparks.burst(1, side, vel, 0.7, 5, up, this.tint, 0.4);
    }
    if (rush > 0.5 && grounded) this.sparks.burst(1, tail, vel, 0.6, 6, up, this.tint, 0.5);
    this.sparks.update(dt, pos);
  }
}

class Trail {
  constructor(scene, count = 80) {
    this.count = count;
    this.points = [];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3).setUsage(THREE.DynamicDrawUsage));
    const uv = [];
    const index = [];
    for (let i = 0; i < count; i++) {
      uv.push(0, i / (count - 1), 1, i / (count - 1));
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    geometry.setIndex(index);
    this.uniforms = { uColor: { value: new THREE.Color() }, uAlpha: { value: 1 } };
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          float e = abs(vUv.x - 0.5) * 2.0;
          float shape = 0.08 + smoothstep(0.7, 0.95, e) * smoothstep(1.0, 0.97, e);
          gl_FragColor = vec4(uColor, shape * pow(1.0 - vUv.y, 1.6) * uAlpha);
        }
      `,
    }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  clear() { this.points = []; }

  update(pos, right, width, tint, alpha) {
    this.points.unshift({ p: pos.clone(), r: right.clone().multiplyScalar(width) });
    if (this.points.length > this.count) this.points.pop();
    this.mesh.position.copy(pos);
    const { array } = this.mesh.geometry.attributes.position;
    for (let i = 0; i < this.count; i++) {
      const { p, r } = this.points[Math.min(i, this.points.length - 1)];
      const x = p.x - pos.x;
      const y = p.y - pos.y;
      const z = p.z - pos.z;
      array.set([x - r.x, y - r.y, z - r.z, x + r.x, y + r.y, z + r.z], i * 6);
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.uniforms.uColor.value.copy(tint);
    this.uniforms.uAlpha.value = alpha;
  }
}

class Sparks {
  constructor(scene, count = 500) {
    this.list = Array.from({ length: count }, () => ({
      p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, full: 1, c: new THREE.Color(),
    }));
    this.next = 0;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
    this.mesh = new THREE.Points(geometry, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 aColor;
        varying vec4 vColor;
        void main() {
          vColor = aColor;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aColor.a > 0.0 ? clamp(130.0 * (0.4 + aColor.a) / -view.z, 1.5, 24.0) : 0.0;
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec4 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vColor.rgb, smoothstep(1.0, 0.0, d) * vColor.a);
        }
      `,
    }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  // carry = how much of the rider's own speed the sparks keep
  burst(count, pos, vel, carry, spread, up, tint, life) {
    for (let i = 0; i < count; i++) {
      const s = this.list[this.next];
      this.next = (this.next + 1) % this.list.length;
      s.p.copy(pos);
      s.v.randomDirection().multiplyScalar(spread * (0.4 + Math.random())).addScaledVector(vel, carry).addScaledVector(up, spread * 0.5);
      s.life = s.full = life * (0.6 + Math.random() * 0.8);
      s.c.copy(tint);
    }
  }

  update(dt, origin) {
    const { position, aColor } = this.mesh.geometry.attributes;
    this.mesh.position.copy(origin);
    this.list.forEach((s, i) => {
      s.life -= dt;
      if (s.life > 0) {
        s.v.y -= 14 * dt;
        s.p.addScaledVector(s.v, dt);
        position.setXYZ(i, s.p.x - origin.x, s.p.y - origin.y, s.p.z - origin.z);
      }
      aColor.setXYZW(i, s.c.r, s.c.g, s.c.b, Math.max(0, s.life / s.full));
    });
    position.needsUpdate = true;
    aColor.needsUpdate = true;
  }
}
