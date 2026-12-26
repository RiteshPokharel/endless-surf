// Everything you see except the rider: sky, mist, pillars, track and lights.

const color = (name) => ({ value: new THREE.Color(COLORS[name]) });

// Values shared by all the shaders
const shared = {
  uTime: { value: 0 },
  uFront: { value: -1e6 },
  uReveal: { value: 600 },
  uPlayer: { value: new THREE.Vector3() },
  uMistY: { value: -100 },
  uRipple: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 9)) },
  uTop: color('top'),
  uMid: color('mid'),
  uHorizon: color('horizon'),
  uMist: color('mist'),
  uLine: color('line'),
  uHot: color('hot'),
  uDanger: color('danger'),
};

const COMMON = /* glsl */ `
  uniform float uTime, uMistY;
  uniform vec3 uTop, uMid, uHorizon, uMist, uLine, uHot, uDanger;

  // Used for the sky and for fog, so faraway things melt into the sky exactly
  vec3 skyColor(vec3 d) {
    float up = max(d.y, 0.0);
    vec3 c = mix(uTop, uMid, exp(-up * 3.4));
    c = mix(c, uHorizon, exp(-up * 9.0) * 0.55);
    vec3 low = mix(uMid, uHorizon, 0.55);
    return d.y < 0.0 ? mix(uMist, low, exp(d.y * 9.0)) : c;
  }
  float fogAmount(float dist) { return 1.0 - exp(-pow(dist * 0.0016, 1.6)); }

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float sum = 0.0, amp = 0.5;
    for (int i = 0; i < 4; i++) { sum += noise(p) * amp; p = p * 2.03 + 17.0; amp *= 0.5; }
    return sum;
  }
`;

// Tiles fly up into place far ahead, and drop away behind
const TILES = /* glsl */ `
  attribute vec3 aCenter;
  attribute vec2 aTile;
  uniform float uFront, uReveal;
  vec3 moveTile(vec3 p) {
    float fall = clamp((uFront - aTile.y) / 30.0 + aTile.x * 0.35, 0.0, 2.5);
    float form = smoothstep(uReveal - 120.0, uReveal, aTile.y + aTile.x * 60.0);
    p = mix(p, aCenter, clamp(form + fall * 0.35, 0.0, 1.0));
    p.y -= fall * fall * 30.0 + form * form * (25.0 + aTile.x * 60.0);
    return p;
  }
`;

const surfaceMaterial = new THREE.ShaderMaterial({
  uniforms: shared,
  side: THREE.DoubleSide,
  vertexShader: TILES + /* glsl */ `
    attribute vec3 aSide;
    attribute vec2 aOpen;
    varying vec3 vWorld, vNormal2, vSide;
    varying vec2 vOpen;
    void main() {
      vec4 world = modelMatrix * vec4(moveTile(position), 1.0);
      vWorld = world.xyz;
      vNormal2 = normal;
      vSide = aSide;
      vOpen = aOpen;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: COMMON + /* glsl */ `
    uniform vec3 uPlayer;
    uniform vec4 uRipple[4];
    varying vec3 vWorld, vNormal2, vSide;
    varying vec2 vOpen;

    float gridLine(float v, float width) {
      float fw = fwidth(v);
      float d = abs(fract(v - 0.5) - 0.5);
      return (1.0 - smoothstep(width, width + fw * 1.5, d)) * (1.0 - smoothstep(0.25, 0.8, fw));
    }

    void main() {
      float s = vSide.x, x = vSide.y, w = vSide.z;
      vec3 toCam = cameraPosition - vWorld;
      float dist = length(toCam);
      vec3 V = toCam / dist;
      vec3 N = normalize(vNormal2);
      if (dot(N, V) < 0.0) N = -N;

      // Dark glass that picks up the sky
      float shade = 0.5 + 0.5 * dot(N, normalize(vec3(0.55, 0.5, -0.5)));
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
      vec3 body = mix(vec3(0.002, 0.008, 0.034), vec3(0.008, 0.055, 0.17), shade * shade);
      body += skyColor(reflect(-V, N)) * (0.015 + 0.3 * fresnel);

      // Neon grid with pulses running down it
      float across = gridLine(s / 5.0, 0.011);
      float lengthwise = gridLine((x / w * 0.5 + 0.5) * 8.0, 0.014);
      float pulse = pow(0.5 + 0.5 * sin(s * 0.055 - uTime * 4.0), 10.0);
      float grid = lengthwise * 0.28 + across * (0.3 + pulse * 1.1);
      vec3 glow = uLine * grid;

      // Light pooling under the rider
      float near = distance(vWorld, uPlayer);
      glow += uLine * (0.3 * exp(-near * near * 0.12) + grid * 3.0 * exp(-near * near * 0.007));

      // Rings of light where the rider lands
      for (int i = 0; i < 4; i++) {
        float age = uRipple[i].w;
        if (age > 1.2) continue;
        float d = distance(vWorld, uRipple[i].xyz) - age * 46.0;
        glow += uHot * exp(-d * d * 0.35) * (1.0 - age / 1.2) * (0.25 + grid * 3.0);
      }

      // Edges: solid blue has a rail, dashed pink means you can fall off
      float edge = w - abs(x);
      float open = step(0.5, x < 0.0 ? vOpen.x : vOpen.y);
      float dash = step(0.4, fract(s / 4.0 - uTime * 1.2));
      glow += mix(uLine * 1.5 * smoothstep(0.3, 0.2, edge),
                  uDanger * (2.6 * dash * smoothstep(0.55, 0.42, edge) + 0.4 * exp(-edge * 0.9)), open);

      float fog = fogAmount(dist);
      gl_FragColor = vec4(mix(body, skyColor(-V), fog) + glow * (1.0 - fog * 0.8), 1.0);
    }
  `,
});

const railMaterial = new THREE.ShaderMaterial({
  uniforms: shared,
  side: THREE.DoubleSide,
  vertexShader: TILES + /* glsl */ `
    varying vec3 vWorld;
    void main() {
      vec4 world = modelMatrix * vec4(moveTile(position), 1.0);
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: COMMON + /* glsl */ `
    varying vec3 vWorld;
    void main() {
      float dist = distance(cameraPosition, vWorld);
      vec3 V = (cameraPosition - vWorld) / dist;
      gl_FragColor = vec4(mix(uLine * 1.9, skyColor(-V) + uLine * 0.4, fogAmount(dist)), 1.0);
    }
  `,
});

const orbMaterial = new THREE.ShaderMaterial({
  uniforms: shared,
  vertexShader: /* glsl */ `
    uniform float uTime, uReveal;
    varying float vRim;
    varying float vDist;
    void main() {
      vec4 centre = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float a = uTime * 3.0 + centre.z * 0.4;
      float size = length(instanceMatrix[0].xyz);
      vec3 p = position * size;
      p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
      vec4 world = centre + vec4(p, 0.0);
      world.y += sin(uTime * 4.0 + centre.z * 0.3) * 0.15;
      vec4 view = viewMatrix * world;
      vDist = length(view.xyz);
      vRim = position.y;
      gl_Position = projectionMatrix * view;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uLine, uHot;
    varying float vRim, vDist;
    void main() {
      vec3 c = mix(uLine * 1.4, uHot * 2.2, 0.5 + 0.5 * sin(vRim * 9.0));
      gl_FragColor = vec4(c * exp(-vDist * 0.0016), 1.0);
    }
  `,
});

const padMaterial = new THREE.ShaderMaterial({
  uniforms: shared,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: TILES + /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(moveTile(position), 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform vec3 uLine, uHot;
    varying vec2 vUv;
    void main() {
      float v = vUv.y * 4.0 - abs(vUv.x - 0.5) * 1.6 - uTime * 3.0;
      float arrow = smoothstep(0.42, 0.5, fract(v)) * smoothstep(1.0, 0.92, fract(v));
      float fade = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
      gl_FragColor = vec4((mix(uLine, uHot, 0.25) * arrow * 0.85 + uLine * 0.08) * fade, 1.0);
    }
  `,
});

const pillarMaterial = new THREE.ShaderMaterial({
  uniforms: shared,
  vertexShader: /* glsl */ `
    varying vec3 vWorld, vNormal2;
    varying vec2 vUv;
    varying float vTop, vSeed;
    void main() {
      vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      vTop = (modelMatrix * instanceMatrix * vec4(0.0, 0.5, 0.0, 1.0)).y;
      vSeed = fract(instanceMatrix[3].x * 0.137);
      vNormal2 = normalize(normal / vec3(length(instanceMatrix[0]), length(instanceMatrix[1]), length(instanceMatrix[2])));
      vUv = uv;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: COMMON + /* glsl */ `
    varying vec3 vWorld, vNormal2;
    varying vec2 vUv;
    varying float vTop, vSeed;
    void main() {
      float dist = distance(cameraPosition, vWorld);
      vec3 V = (cameraPosition - vWorld) / dist;
      float shade = 0.5 + 0.5 * dot(vNormal2, normalize(vec3(0.6, 0.4, -0.6)));
      vec3 c = mix(vec3(0.003, 0.016, 0.06), vec3(0.02, 0.12, 0.32), shade);
      bool cap = vNormal2.y > 0.7;
      float u = vUv.x * 6.0;
      float d = abs(fract(u - 0.5) - 0.5);
      float line = cap ? 0.0 : 1.0 - smoothstep(0.02, 0.02 + fwidth(u) * 1.5, d);
      float depth = vTop - vWorld.y;
      float rim = cap ? 0.35 : exp(-depth * 0.5);
      float scan = exp(-abs(fract(depth * 0.008 - uTime * 0.12 + vSeed) - 0.5) * 60.0);
      c += uLine * (line * 1.5 * exp(-depth * 0.014) + rim * 1.1 + scan * 0.8);
      float mist = smoothstep(uMistY + 48.0, uMistY - 4.0, vWorld.y);
      c = mix(c, uMist * 1.25, mist);
      gl_FragColor = vec4(mix(c, skyColor(-V), fogAmount(dist * 1.15)), 1.0);
    }
  `,
});

const COLS = 24;
const orbShape = new THREE.OctahedronGeometry(0.5);
const pillarShape = new THREE.CylinderGeometry(0.82, 1, 1, 6, 1);
const ringShape = new THREE.TorusGeometry(6.5, 0.17, 10, 6);
const ringMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(COLORS.line).multiplyScalar(2.4), toneMapped: false });

function buildGeometry(attributes, index) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, [data, size]] of Object.entries(attributes)) {
    geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(data), size));
  }
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += 90; // tiles move around
  return geometry;
}

// Adds one four-cornered tile. Corners: near-left, near-right, far-left, far-right.
function addTile(store2, corners, s) {
  const first = store2.position.length / 3;
  const c = new THREE.Vector3();
  corners.forEach((p) => c.addScaledVector(p, 0.25));
  const seed = Math.random();
  for (const p of corners) {
    store2.position.push(p.x, p.y, p.z);
    store2.center.push(c.x, c.y, c.z);
    store2.tile.push(seed, s);
  }
  store2.index.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
}
const newTiles = () => ({ position: [], center: [], tile: [], index: [] });

class World {
  constructor(scene) {
    this.scene = scene;
    this.nextRipple = 0;

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(4500, 48, 32), new THREE.ShaderMaterial({
      uniforms: shared,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: COMMON + /* glsl */ `
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = skyColor(d);
          float side = atan(d.x, -d.z);

          // Slow curtains of light
          float wave = fbm(vec2(side * 2.2 + uTime * 0.02, uTime * 0.04));
          float curtain = exp(-abs(d.y - 0.2 - wave * 0.42) * 7.0) * smoothstep(0.02, 0.2, d.y);
          float rays = 0.45 + 0.55 * noise(vec2(side * 26.0 + wave * 6.0, uTime * 0.25));
          c += mix(uLine, uHorizon, wave) * curtain * rays * 0.2;

          // Stars
          vec3 p = d * 190.0;
          vec3 cell = floor(p);
          float h = hash(cell.xy + cell.z * 37.0);
          float star = step(0.9955, h) * smoothstep(0.42, 0.0, length(fract(p) - 0.5));
          c += uHot * star * smoothstep(0.08, 0.4, d.y) * (0.6 + 0.4 * sin(uTime * 2.0 + h * 900.0));

          // The eclipse you are always surfing toward
          float a = acos(clamp(dot(d, normalize(vec3(0.0, 0.23, -1.0))), -1.0, 1.0));
          float out1 = max(a - 0.15, 0.0);
          float disc = smoothstep(0.1515, 0.1485, a);
          c += uHorizon * (exp(-out1 * 7.0) * 0.4 + exp(-out1 * 45.0) * 1.1) * (1.0 - disc);
          c = mix(c, uTop * 1.6, disc * 0.94);
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    }));
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;

    this.mist = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: shared,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: COMMON + /* glsl */ `
        varying vec3 vWorld;
        void main() {
          float dist = distance(cameraPosition, vWorld);
          vec3 V = (cameraPosition - vWorld) / dist;
          vec2 p = vWorld.xz * 0.0052;
          float bend = fbm(p + uTime * 0.015);
          float cloud = fbm(p * 1.7 + bend * 2.4 - uTime * 0.02);
          vec3 c = mix(uMist * 0.28, uMist * 1.1, smoothstep(0.2, 0.62, cloud));
          c += uHorizon * pow(smoothstep(0.42, 0.85, cloud), 2.0) * 0.55;
          gl_FragColor = vec4(mix(c, skyColor(-V), 1.0 - exp(-dist * 0.0011)), 1.0);
        }
      `,
    }));
    this.mist.frustumCulled = false;

    // Specks of light rushing past, to feel the speed
    this.streaks = Array.from({ length: 150 }, () => new THREE.Vector3(
      (Math.random() - 0.5) * 90, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 160));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(150 * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.streakMaterial = new THREE.LineBasicMaterial({
      color: COLORS.horizon, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.streakLines = new THREE.LineSegments(geometry, this.streakMaterial);
    this.streakLines.frustumCulled = false;

    scene.add(this.sky, this.mist, this.streakLines);
  }

  addPiece(piece) {
    const origin = piece.C[0];
    const group = new THREE.Group();
    group.position.copy(origin);
    const point = (i, x, up = 0) => {
      const p = piece.pointAt(i, x, new THREE.Vector3());
      if (up) p.addScaledVector(piece.U[i], up);
      return p.sub(origin);
    };

    // The surface
    const surface = newTiles();
    const normals = [];
    const sides = [];
    const opens = [];
    const normal = new THREE.Vector3();
    for (let i = 0; i < piece.n; i++) {
      for (let j = 0; j < COLS; j++) {
        const spots = [[i, j], [i, j + 1], [i + 1, j], [i + 1, j + 1]];
        const corners = spots.map(([a, b]) => {
          const w = piece.prof[a * 6];
          const x = lerp(-w, w, b / COLS);
          piece.normalAt(a, x, normal);
          normals.push(normal.x, normal.y, normal.z);
          sides.push(piece.start + a * STEP, x, w);
          opens.push(piece.prof[a * 6 + 4], piece.prof[a * 6 + 5]);
          return point(a, x);
        });
        addTile(surface, corners, piece.start + (i + 0.5) * STEP);
      }
    }
    group.add(new THREE.Mesh(buildGeometry({
      position: [surface.position, 3], normal: [normals, 3], aCenter: [surface.center, 3],
      aTile: [surface.tile, 2], aSide: [sides, 3], aOpen: [opens, 2],
    }, surface.index), surfaceMaterial));

    // Glowing rails on the closed edges
    const rails = newTiles();
    for (let i = 0; i < piece.n; i++) {
      for (const side of [-1, 1]) {
        const slot = side < 0 ? 4 : 5;
        if (piece.prof[i * 6 + slot] > 0.5 || piece.prof[i * 6 + 6 + slot] > 0.5) continue;
        const x0 = side * piece.prof[i * 6];
        const x1 = side * piece.prof[i * 6 + 6];
        addTile(rails, [point(i, x0), point(i, x0, 0.2), point(i + 1, x1), point(i + 1, x1, 0.2)], piece.start + (i + 0.5) * STEP);
      }
    }
    group.add(new THREE.Mesh(buildGeometry({
      position: [rails.position, 3], aCenter: [rails.center, 3], aTile: [rails.tile, 2],
    }, rails.index), railMaterial));

    // Boost arrows
    if (piece.pad) {
      const pad = newTiles();
      const uvs = [];
      const { i: middle, x } = piece.pad;
      for (let i = -3; i < 3; i++) {
        for (let j = 0; j < 4; j++) {
          const spots = [[i, j], [i, j + 1], [i + 1, j], [i + 1, j + 1]];
          addTile(pad, spots.map(([a, b]) => {
            uvs.push(b / 4, (a + 3) / 6);
            return point(middle + a, x + (b / 4 - 0.5) * 5, 0.12);
          }), piece.start + (middle + i) * STEP);
        }
      }
      group.add(new THREE.Mesh(buildGeometry({
        position: [pad.position, 3], aCenter: [pad.center, 3], aTile: [pad.tile, 2], uv: [uvs, 2],
      }, pad.index), padMaterial));
    }

    // Lights to collect
    const orbs = new THREE.InstancedMesh(orbShape, orbMaterial, piece.orbs.length);
    const matrix = new THREE.Matrix4();
    piece.orbs.forEach((orb, i) => {
      orb.index = i;
      orbs.setMatrixAt(i, matrix.makeTranslation(orb.pos.x - origin.x, orb.pos.y - origin.y, orb.pos.z - origin.z));
    });
    orbs.frustumCulled = false;
    piece.orbMesh = orbs;
    group.add(orbs);

    if (piece.ring) {
      const ring = new THREE.Mesh(ringShape, ringMaterial);
      ring.position.copy(piece.ring.pos).sub(origin);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), piece.ring.dir);
      piece.ringMesh = ring;
      group.add(ring);
    }

    // Pillars rising out of the mist on both sides
    const pillars = new THREE.InstancedMesh(pillarShape, pillarMaterial, 12);
    const at = new THREE.Vector3();
    const size = new THREE.Vector3();
    const still = new THREE.Quaternion();
    for (let k = 0; k < 12; k++) {
      const i = Math.floor(((k + Math.random()) / 12) * piece.n);
      const far = 30 + Math.random() ** 2 * 170;
      const radius = 3 + Math.random() * 5 + far * 0.05;
      at.copy(piece.C[i]).addScaledVector(piece.R[i], (k % 2 ? 1 : -1) * (far + radius)).sub(origin);
      const top = at.y - 38 + Math.random() * (45 + far * 0.45);
      const height = 330;
      size.set(radius, height, radius);
      at.y = top - height / 2;
      pillars.setMatrixAt(k, matrix.compose(at, still, size));
    }
    group.add(pillars);

    piece.view = group;
    this.scene.add(group);
  }

  removePiece(piece) {
    this.scene.remove(piece.view);
    for (const child of piece.view.children) {
      if (child.isInstancedMesh) child.dispose();
      else if (child.geometry !== ringShape) child.geometry.dispose();
    }
  }

  takeOrb(piece, orb) {
    piece.orbMesh.setMatrixAt(orb.index, new THREE.Matrix4().makeScale(0, 0, 0));
    piece.orbMesh.instanceMatrix.needsUpdate = true;
  }

  ripple(pos) {
    shared.uRipple.value[this.nextRipple].set(pos.x, pos.y, pos.z, 0);
    this.nextRipple = (this.nextRipple + 1) % 4;
  }

  update(dt, camera, run, velocity, speed) {
    shared.uTime.value += dt;
    shared.uFront.value = run.front;
    shared.uPlayer.value.copy(run.player.pos);
    shared.uReveal.value = run.player.far + lerp(170, 640, smooth(run.time / 1.6));
    for (const r of shared.uRipple.value) r.w += dt;

    this.sky.position.copy(camera.position);
    const mistY = run.player.loc.C.y - 105;
    shared.uMistY.value = Math.abs(shared.uMistY.value - mistY) > 200 ? mistY : lerp(shared.uMistY.value, mistY, damp(1.5, dt));
    this.mist.position.set(camera.position.x, shared.uMistY.value, camera.position.z);

    // Streaks live in a box around the camera and wrap around its sides
    const array = this.streakLines.geometry.attributes.position.array;
    const box = [90, 60, 160];
    const stretch = 0.012 + clamp(speed / 100, 0, 1) * 0.045;
    this.streaks.forEach((p, i) => {
      p.addScaledVector(velocity, -dt);
      ['x', 'y', 'z'].forEach((axis, k) => {
        if (p[axis] > box[k] / 2) p[axis] -= box[k] * Math.ceil((p[axis] - box[k] / 2) / box[k]);
        if (p[axis] < -box[k] / 2) p[axis] += box[k] * Math.ceil((-p[axis] - box[k] / 2) / box[k]);
      });
      array.set([p.x, p.y, p.z, p.x + velocity.x * stretch, p.y + velocity.y * stretch, p.z + velocity.z * stretch], i * 6);
    });
    this.streakLines.geometry.attributes.position.needsUpdate = true;
    this.streakLines.position.copy(camera.position);
    this.streakMaterial.opacity = clamp((speed - 25) / 75, 0.05, 0.55);
  }
}
