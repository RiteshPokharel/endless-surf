// Everything you see except the rider and the scenery: sky, mist, clouds, sea,
// the track itself, boosters and gates.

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

const surfaceMaterial = material({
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
      float fresnel = pow(clamp(1.0 - dot(N, V), 0.0, 1.0), 3.0);
      vec3 R = reflect(-V, N);
      vec3 body = mix(uGlass, uLit, shade * shade);
      body += skyColor(R) * (0.015 + 0.3 * fresnel);
      if (uMirror > 0.01) body += skyLights(vec3(R.x, abs(R.y), R.z)) * uMirror * (0.16 + 0.75 * fresnel);
      body += uHot * uFlash * 0.12 * shade;
      if (uCaustics > 0.01) body += uLine * ripples(vec2(s, x) * 0.2) * uCaustics * 0.5 * (0.4 + shade);

      // Neon lines with pulses running down them
      float lane = (x / w * 0.5 + 0.5) * 8.0;
      float across = gridLine(s / 5.0, 0.011) * uAcross;
      float lengthwise = gridLine(lane, 0.014) * uLengthwise;
      float pulse = pow(0.5 + 0.5 * sin(s * 0.055 - uTime * 4.0), 10.0);
      float near = distance(vWorld, uPlayer);
      float grid = lengthwise * 0.28 + across * (0.3 + pulse * 1.0 + uBeat * 0.5 * exp(-near * 0.018));
      vec3 glow = uLine * grid;

      // Light pooling under the rider
      glow += mix(uLine, uAccent * 0.6, uMirror) * 0.3 * exp(-near * near * 0.12) + uLine * grid * 2.6 * exp(-near * near * 0.007);

      // Boosted: streaks shoot ahead of you along the ramp
      float streak = pow(0.5 + 0.5 * sin(s * 0.07 - uTime * 11.0 + hash(vec2(floor(lane * 2.0), 3.0)) * 6.28), 14.0);
      float slim = smoothstep(0.5, 0.42, abs(fract(lane * 2.0) - 0.5)) * smoothstep(0.3, 0.42, abs(fract(lane * 2.0) - 0.5));
      glow += uBoost * uRush * streak * slim * 1.1 * exp(-near * 0.012);

      // Rings of light where the rider lands or carves
      for (int i = 0; i < 4; i++) {
        float age = uRipple[i].w;
        if (age > 1.4) continue;
        float d = distance(vWorld, uRipple[i].xyz) - age * 40.0;
        glow += mix(uLine, uHot, 0.4) * exp(-d * d * 0.3) * (1.0 - age / 1.4) * (0.3 + grid * 3.0);
      }

      // Edges: solid has a rail, dashed in the danger color means you can slide off
      float edge = w - abs(x);
      float open = step(0.5, x < 0.0 ? vOpen.x : vOpen.y);
      float dash = step(0.4, fract(s / 4.0 - uTime * 0.8));
      body = mix(body, uDanger * 0.55, open * 0.75 * exp(-edge * 0.75));
      glow += mix(uLine * (1.35 + 0.3 * uBeat) * smoothstep(0.3, 0.2, edge),
                  uDanger * 2.2 * dash * smoothstep(0.5, 0.38, edge), open);

      float fog = fogAmount(dist);
      vec3 c = mix(body, skyColor(-V), fog) + glow * (1.0 - fog * 0.8);
      gl_FragColor = vec4(throughClouds(c, vWorld.y), 1.0);
    }
  `,
});

const railMaterial = material({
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
    uniform vec3 uPlayer;
    varying vec3 vWorld;
    void main() {
      float dist = distance(cameraPosition, vWorld);
      vec3 V = (cameraPosition - vWorld) / dist;
      vec3 tint = mix(uLine, uBoost, uRush * 0.75 * exp(-distance(vWorld, uPlayer) * 0.008));
      gl_FragColor = vec4(mix(tint * (1.7 + 0.4 * uBeat), skyColor(-V) + tint * 0.4, fogAmount(dist)), 1.0);
    }
  `,
});

// The >>> on the ground
const padMaterial = material({
  transparent: true,
  depthWrite: false,
  vertexShader: TILES + /* glsl */ `
    varying vec2 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = uv;
      vec4 world = modelMatrix * vec4(moveTile(position), 1.0);
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: COMMON + /* glsl */ `
    varying vec2 vUv;
    varying vec3 vWorld;
    void main() {
      float side = abs(vUv.x - 0.5) * 2.0;
      float v = vUv.y * 3.0 + side * 0.62; // the middle points ahead
      float fw = fwidth(v) + 0.02;
      float f = fract(v);
      float arrow = smoothstep(0.36, 0.36 + fw, f) * smoothstep(0.86, 0.86 - fw, f) * step(0.45, v) * step(v, 3.45) * smoothstep(0.94, 0.88, side);
      float run = pow(0.5 + 0.5 * cos((floor(v) - uTime * 7.0) * 2.0944), 2.0); // lights run forward through them
      vec3 c = mix(uGlass * 0.6, uBoost * (1.15 + 1.7 * run), arrow);
      float border = smoothstep(0.94, 0.97, side);
      c = mix(c, uBoost * 1.5, border);
      float ends = smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.97, vUv.y);
      float dist = distance(cameraPosition, vWorld);
      gl_FragColor = vec4(c, max(arrow, max(border, 0.62)) * ends * (1.0 - fogAmount(dist)));
    }
  `,
});

// Arches: plain ones inside a tunnel, and a set of three over every booster.
// They light up around you, and pulse with the beat.
const archMaterial = material({
  vertexShader: /* glsl */ `
    attribute vec2 aArch; // how far along the track, and 1 for a booster
    uniform float uReveal, uFront;
    varying vec2 vArch;
    varying vec3 vWorld;
    void main() {
      vec3 p = position * (1.0 - smoothstep(uReveal - 160.0, uReveal - 40.0, aArch.x)) * step(uFront, aArch.x);
      vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
      vArch = aArch;
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: COMMON + /* glsl */ `
    uniform float uPlayerDist;
    varying vec2 vArch;
    varying vec3 vWorld;
    void main() {
      float dist = distance(cameraPosition, vWorld);
      vec3 V = (cameraPosition - vWorld) / dist;
      float ahead = vArch.x - uPlayerDist;
      float wave = pow(0.5 + 0.5 * sin(vArch.x * 0.05 - uTime * 3.2), 8.0);
      float light = 0.35 + 1.5 * exp(-abs(ahead - 24.0) * 0.045) * (0.7 + 0.5 * uBeat) + wave * 0.9;
      float run = 1.25 + 1.6 * pow(0.5 + 0.5 * sin(vArch.x * 0.42 - uTime * 14.0), 3.0);
      vec3 c = vArch.y > 0.5 ? uBoost * run : uLine * light;
      gl_FragColor = vec4(mix(c, skyColor(-V) + c * 0.3, fogAmount(dist)), 1.0);
    }
  `,
});
const archShape = (tube) => new THREE.TorusGeometry(1, tube, 6, 40, Math.PI);

const veilShader = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform vec3 uTint;
    varying vec2 vUv;
    void main() {
      float r = length(vUv) * 2.0;
      float swirl = sin(r * 26.0 - uTime * 3.0 + atan(vUv.y, vUv.x) * 3.0) * 0.5 + 0.5;
      gl_FragColor = vec4(uTint * (pow(r, 5.0) * 0.55 + swirl * r * r * 0.1 + 0.02), 1.0);
    }
  `,
};

// ---- The far background ----

const skyMaterial = material({
  side: THREE.BackSide,
  depthWrite: false,
  depthTest: false,
  vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: COMMON + /* glsl */ `
    varying vec3 vDir;

    float jagged(float at, float row) {
      float sum = 0.0, amp = 0.55;
      for (int i = 0; i < 4; i++) { sum += (1.0 - abs(noise(vec2(at, row)) * 2.0 - 1.0)) * amp; at = at * 2.1 + 5.0; amp *= 0.45; }
      return sum;
    }

    void main() {
      vec3 d = normalize(vDir);
      vec3 c = skyColor(d) + skyLights(d);
      float side = atan(d.x, -d.z);
      float soft = fwidth(d.y) * 1.2;

      // Storm clouds, lit from inside by lightning
      if (uStorm > 0.01) {
        vec2 p = d.xz / (abs(d.y) + 0.14);
        float cloud = fbm(p * 0.9 + uTime * vec2(0.03, 0.06));
        float high = smoothstep(-0.02, 0.2, d.y);
        c = mix(c, uMid * (0.15 + cloud * cloud * 2.6), uStorm * high * 0.85);
        c += mix(uHot, uLine, 0.75) * uFlash * high * cloud * cloud * 1.3;
      }

      // The eclipse at dusk, and the sun
      float a = acos(clamp(dot(d, SUN), -1.0, 1.0));
      float beyond = max(a - 0.15, 0.0);
      float disc = smoothstep(0.1515, 0.1485, a);
      c += uHorizon * (exp(-beyond * 7.0) * 0.4 + exp(-beyond * 45.0) * 1.1) * (1.0 - disc) * uEclipse;
      c = mix(c, uTop * 1.6, disc * 0.94 * min(uEclipse, 1.0));
      c += (mix(uHorizon, uHot, 0.5) * exp(-a * 5.5) * 0.5 + uHot * smoothstep(0.092, 0.084, a) * 1.8) * uSun;

      // Mountains on the horizon, two rows
      if (uPeaks > 0.01 && d.y > -0.02 && d.y < 0.35) {
        for (int i = 0; i < 2; i++) {
          float n = float(i);
          float top = 0.02 + (0.19 - n * 0.075) * pow(jagged(side * (1.5 + n) + n * 30.0, n * 9.0), 2.0);
          float snow = smoothstep(0.45, 0.95, d.y / top + noise(vec2(side * 60.0, d.y * 90.0)) * 0.3);
          vec3 rock = mix(mix(uMid, uGlass, 0.35 + n * 0.3), uLit * 0.8 + vec3(0.05, 0.085, 0.11), snow * 0.85);
          rock = mix(skyColor(d), rock, smoothstep(-0.01, 0.07, d.y));
          c = mix(c, rock, smoothstep(top + soft, top - soft, d.y) * uPeaks);
        }
      }

      // A city on the horizon, two rows
      if (uSkyline > 0.01 && d.y > -0.02 && d.y < 0.3) {
        for (int i = 0; i < 2; i++) {
          float n = float(i);
          float at = side * (40.0 - n * 13.0) + n * 50.0;
          float id = floor(at);
          float busy = noise(vec2(side * 3.0 + n * 11.0, 2.0));
          float top = 0.012 + (0.15 - n * 0.05) * pow(hash(vec2(id, n)), 2.0) * (0.25 + busy);
          vec2 cell = vec2(fract(at) * 5.0, d.y * (230.0 - n * 60.0));
          float lit = step(0.66, hash(floor(cell) + id * 7.0)) * smoothstep(0.1, 0.3, fract(cell.x)) * smoothstep(0.9, 0.7, fract(cell.x)) * step(0.35, fract(cell.y));
          vec3 wall = mix(skyColor(d), uGlass, 0.45 + n * 0.25);
          wall += mix(uLine, uAccent, step(0.6, hash(floor(cell) + 3.0))) * lit * 0.3;
          wall = mix(skyColor(d), wall, smoothstep(-0.01, 0.045, d.y));
          c = mix(c, wall, smoothstep(top + soft, top - soft, d.y) * uSkyline);
        }
      }
      gl_FragColor = vec4(c, 1.0);
    }
  `,
});

const FLOOR = 'varying vec3 vWorld; void main() { vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }';
const floorShape = keep(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2));

// The bottom of the world
const mistMaterial = material({
  vertexShader: FLOOR,
  fragmentShader: COMMON + /* glsl */ `
    varying vec3 vWorld;
    void main() {
      float dist = distance(cameraPosition, vWorld);
      vec3 V = (cameraPosition - vWorld) / dist;
      vec2 p = vWorld.xz * 0.0052;
      float bend = fbm(p + uTime * 0.015);
      float cloud = fbm(p * 1.7 + bend * 2.4 - uTime * 0.02);
      vec3 c = mix(uMist * mix(0.28, 0.72, uSun), uMist * 1.1, smoothstep(0.2, 0.62, cloud));
      c += uHorizon * pow(smoothstep(0.42, 0.85, cloud), 2.0) * uClouds;
      c += mix(uHot, uLine, 0.75) * uFlash * cloud * cloud * 0.35;
      gl_FragColor = vec4(mix(c, skyColor(-V), 1.0 - exp(-dist * 0.0011)), 1.0);
    }
  `,
});

// The clouds you climb through: three see-through sheets, close together
const cloudMaterial = material({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  vertexShader: FLOOR,
  fragmentShader: COMMON + /* glsl */ `
    varying vec3 vWorld;
    void main() {
      float dist = distance(cameraPosition, vWorld);
      vec3 V = (cameraPosition - vWorld) / dist;
      float layer = (vWorld.y - uDeckY) / 6.0; // -1, 0 or 1
      vec2 p = vWorld.xz * 0.0068 + layer * 3.7 + uTime * vec2(0.004, 0.012);
      float n = fbm(p);
      float lean = fbm(p + vec2(0.0, -0.3)); // thinner toward the light means lit
      float lit = clamp(0.5 + (n - lean) * 2.6 + layer * 0.16, 0.0, 1.0);
      vec3 c = mix(uMist * 0.8, mix(uMist, uHorizon, 0.62), lit) + uHot * uSun * lit * lit * 0.12;
      if (V.y < 0.0) c = mix(skyColor(-V), mix(uMid, uHorizon, 0.35), n); // from below
      c += mix(uHot, uLine, 0.5) * uFlash * n * n * 0.7;
      float alpha = smoothstep(0.24 + layer * 0.09, 0.52 + layer * 0.12, n);
      alpha = max(alpha, smoothstep(500.0, 1500.0, dist)) * smoothstep(0.5, 13.0, abs(cameraPosition.y - vWorld.y));
      gl_FragColor = vec4(mix(c, skyColor(-V), 1.0 - exp(-dist * 0.00085)), alpha * uDeck);
    }
  `,
});

// The top of the sea, seen from both sides
const seaMaterial = material({
  transparent: true, // it still hides what's behind it, so fish stay in the sea
  side: THREE.DoubleSide,
  vertexShader: FLOOR,
  fragmentShader: COMMON + /* glsl */ `
    varying vec3 vWorld;
    void main() {
      vec3 toCam = cameraPosition - vWorld;
      float dist = length(toCam);
      vec3 V = toCam / dist;
      vec3 c;
      float alpha = 1.0;
      if (V.y < 0.0) { // looking up at it
        c = skyColor(-V) + skyLights(-V);
        vec2 p = vWorld.xz * 0.03;
        float net = ripples(p) + ripples(p * 2.1 + 9.0) * 0.5;
        c += mix(uLine, uHot, 0.45) * net * 0.75 * exp(-dist * 0.0042);
        c = mix(c, skyColor(-V), fogAmount(dist * 0.6));
      } else {
        vec2 p = vWorld.xz * 0.045;
        float calmer = exp(-dist * 0.0022);
        vec2 tilt = vec2(noise(p + uTime * 0.5) - noise(p + 0.35 + uTime * 0.5), noise(p * 1.4 - uTime * 0.4) - noise(p * 1.4 + 0.35 - uTime * 0.4));
        tilt += 0.6 * vec2(noise(p * 4.0 + uTime) - noise(p * 4.0 + 0.3 + uTime), noise(p * 4.3 - uTime) - noise(p * 4.3 + 0.3 - uTime));
        vec3 N = normalize(vec3(tilt.x * calmer * 0.6, 1.0, tilt.y * calmer * 0.6));
        vec3 R = reflect(-V, N);
        R.y = abs(R.y);
        float fresnel = 0.08 + 0.92 * pow(clamp(1.0 - dot(N, V), 0.0, 1.0), 4.0);
        c = mix(uMist, skyColor(R), fresnel);
        float glint = max(dot(R, SUN), 0.0);
        c += uHot * uSun * (pow(glint, 260.0) * 3.0 + pow(glint, 24.0) * 0.35);
        c += uLine * ripples(p * 0.7) * 0.10 * calmer;
        c = mix(c, skyColor(-V), 1.0 - exp(-dist * 0.0009));
        alpha = mix(0.86, 1.0, clamp(fresnel * 2.0 + dist * 0.004, 0.0, 1.0));
      }
      gl_FragColor = vec4(c, alpha * uSea);
    }
  `,
});

// ---- The track, as a pile of small tiles ----

const COLS = 22;

function tileGeometry(quads, extra) {
  const size = { position: 3, aCenter: 3, aTile: 2, ...extra };
  const data = {};
  for (const name in size) data[name] = new Float32Array(quads * 4 * size[name]);
  const index = new Uint32Array(quads * 6);
  let q = 0;
  return {
    // corners: [near-left, near-right, far-left, far-right], each x, y, z
    add(corners, dist, fill) {
      const first = q * 4;
      const seed = Math.random();
      for (let axis = 0; axis < 3; axis++) {
        const middle = (corners[0][axis] + corners[1][axis] + corners[2][axis] + corners[3][axis]) / 4;
        for (let c = 0; c < 4; c++) {
          data.position[(first + c) * 3 + axis] = corners[c][axis];
          data.aCenter[(first + c) * 3 + axis] = middle;
        }
      }
      for (let c = 0; c < 4; c++) {
        data.aTile[(first + c) * 2] = seed;
        data.aTile[(first + c) * 2 + 1] = dist;
        if (fill) fill(data, first + c, c);
      }
      index.set([first, first + 1, first + 2, first + 1, first + 3, first + 2], q * 6);
      q++;
    },
    finish() {
      const geometry = new THREE.BufferGeometry();
      for (const name in size) geometry.setAttribute(name, new THREE.BufferAttribute(data[name].subarray(0, q * 4 * size[name]), size[name]));
      geometry.setIndex(new THREE.BufferAttribute(index.subarray(0, q * 6), 1));
      geometry.computeBoundingSphere();
      geometry.boundingSphere.radius += 90; // tiles move around
      return geometry;
    },
  };
}

class World {
  constructor(scene) {
    this.scene = scene;
    this.nextRipple = 0;
    this.jobs = [];     // things still being built, a little each frame so nothing stutters
    this.older = null;  // the last two pieces of track
    this.latest = null;
    this.above = false; // over the clouds?
    this.veil = 0;      // how deep inside the clouds we are

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(4500, 48, 32), skyMaterial);
    this.sky.renderOrder = -10;
    this.mist = new THREE.Mesh(floorShape, mistMaterial);
    this.clouds = [-6, 0, 6].map(() => new THREE.Mesh(floorShape, cloudMaterial));
    this.sea = new THREE.Mesh(floorShape, seaMaterial);
    this.sea.renderOrder = -6;
    for (const mesh of [this.sky, this.mist, this.sea, ...this.clouds]) {
      mesh.frustumCulled = false;
      scene.add(mesh);
    }

    // Specks rushing past (rain, in the storm) and slow dust (bubbles, underwater).
    // They live in a box around the camera and wrap around its sides.
    this.lines = this.particles(700, true, new THREE.Vector3(120, 80, 170));
    this.motes = this.particles(340, false, new THREE.Vector3(90, 60, 110));
    scene.add(this.lines.mesh, this.motes.mesh);

    this.birds = new Flock(scene, birdShape, PAINT.bird, { size: 1.15, count: 11, out: 34, up: 14 });
    this.rays = new Flock(scene, rayShape, PAINT.ray, { size: 2.6, count: 5, out: 34, up: 14 });
    this.bolt = new Bolt(scene);
  }

  particles(count, asLines, box) {
    const per = asLines ? 2 : 1;
    const position = new Float32Array(count * per * 3);
    const extra = new Float32Array(count * per * 2); // seed, which end of the line
    for (let i = 0; i < count; i++) {
      const p = [Math.random() * box.x, Math.random() * box.y, Math.random() * box.z];
      const seed = Math.random();
      for (let k = 0; k < per; k++) {
        position.set(p, (i * per + k) * 3);
        extra.set([seed, k], (i * per + k) * 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aExtra', new THREE.BufferAttribute(extra, 2));
    const own = { uShift: { value: new THREE.Vector3() }, uStretch: { value: new THREE.Vector3() }, uBox: { value: box }, uShow: { value: 0 }, uFade: { value: 1 } };
    const look = new THREE.ShaderMaterial({
      uniforms: { ...shared, ...own },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec2 aExtra;
        uniform vec3 uShift, uStretch, uBox;
        uniform float uShow;
        varying float vAlpha;
        void main() {
          vec3 p = mod(position - uShift, uBox) - uBox * 0.5;
          vAlpha = (1.0 - smoothstep(0.32, 0.5, length(p / uBox))) * step(aExtra.x, uShow);
          p += uStretch * aExtra.y;
          vec3 view = mat3(viewMatrix) * p;
          gl_PointSize = clamp((14.0 + 60.0 * fract(aExtra.x * 17.0)) * 6.0 / max(-view.z, 0.5), 1.5, 46.0);
          gl_Position = projectionMatrix * vec4(view, 1.0);
          if (vAlpha <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }
      `,
      fragmentShader: asLines ? /* glsl */ `
        uniform vec3 uHorizon, uBoost;
        uniform float uFade, uRush;
        varying float vAlpha;
        void main() { gl_FragColor = vec4(mix(uHorizon, uBoost, uRush * 0.5), vAlpha * uFade); }
      ` : /* glsl */ `
        uniform vec3 uHot, uLine;
        uniform float uWater;
        varying float vAlpha;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float soft = smoothstep(1.0, 0.0, r);
          float bubble = smoothstep(0.62, 0.82, r) * smoothstep(1.0, 0.9, r) + smoothstep(0.3, 0.0, length(gl_PointCoord - vec2(0.36, 0.34)) * 2.0) * 0.8;
          gl_FragColor = vec4(mix(uLine, uHot, 0.6), mix(soft * 0.55, bubble * 0.6, uWater) * vAlpha);
        }
      `,
    });
    const mesh = asLines ? new THREE.LineSegments(geometry, look) : new THREE.Points(geometry, look);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    return { mesh, own, box, moved: new THREE.Vector3() };
  }

  // One of everything, drawn once and tiny, so nothing hitches when it first appears
  warmUp(camera) {
    const group = new THREE.Group();
    const add = (mesh) => { mesh.frustumCulled = false; group.add(mesh); };
    const one = (shape, look, extra) => {
      const mesh = new THREE.InstancedMesh(shape, look, 1);
      mesh.setMatrixAt(0, new THREE.Matrix4());
      if (extra) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
      add(mesh);
    };
    Object.values(PAINT).forEach((look) => one(rockShape, look, true));
    const arch = archShape(0.02);
    arch.setAttribute('aArch', new THREE.InstancedBufferAttribute(new Float32Array(2), 2));
    one(arch, archMaterial);
    const tile = tileGeometry(1, { uv: 2 });
    tile.add([[0, 0, 0], [1, 0, 0], [0, 0, -1], [1, 0, -1]], 0);
    add(new THREE.Mesh(tile.finish(), padMaterial));
    add(new THREE.Mesh(tile.finish(), caveMaterial));
    add(new THREE.Mesh(rockShape, cloudMaterial));
    add(new THREE.Mesh(rockShape, seaMaterial));
    this.makeGate(1).children.slice().forEach(add);
    group.scale.setScalar(1e-4);
    group.position.copy(camera.position).addScaledVector(camera.getWorldDirection(new THREE.Vector3()), 5);
    this.scene.add(group);
    this.bolt.power = 1; // still empty, but its shader gets made
    return () => this.scene.remove(group);
  }

  makeGate(count) {
    const { line } = paletteOf(count);
    const gate = new THREE.Group();
    gate.add(new THREE.Mesh(new THREE.TorusGeometry(27, 0.42, 12, 140), new THREE.MeshBasicMaterial({ color: line.clone().multiplyScalar(2.2), toneMapped: false })));
    gate.add(new THREE.Mesh(new THREE.CircleGeometry(27, 72), new THREE.ShaderMaterial({
      ...veilShader, uniforms: { uTime: shared.uTime, uTint: { value: line } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    })));
    return gate;
  }

  // Scenery waits until we know the next piece too, so it never stands in the way
  addPiece(piece) {
    if (piece.start === 0) this.older = this.latest = null;
    piece.view = new THREE.Group();
    piece.view.position.copy(piece.C[0]);
    this.scene.add(piece.view);
    piece.jobs = [this.build(piece)];
    this.jobs.push(piece.jobs[0]);
    if (this.latest) {
      const job = this.decorate(this.latest, this.older, piece);
      this.latest.jobs.push(job);
      this.jobs.push(job);
    }
    this.older = this.latest;
    this.latest = piece;
  }

  // Carry on building for a few milliseconds
  work(budget) {
    const end = performance.now() + budget;
    while (this.jobs.length && performance.now() < end) {
      if (this.jobs[0].next().done) this.jobs.shift();
    }
  }

  // Builds one piece, stopping at every `yield` so the game can draw a frame
  * build(piece) {
    const { view, prof, n, start, pads } = piece;
    const origin = piece.C[0];
    const p = new THREE.Vector3();
    const point = (i, x, up = 0) => {
      piece.pointAt(i, x, p).addScaledVector(piece.U[i], up).sub(origin);
      return [p.x, p.y, p.z];
    };

    // Work out every corner once, then lay the tiles
    const spots = [];
    const normals = [];
    for (let i = 0; i <= n; i++) {
      const w = prof[i * SLOTS];
      for (let j = 0; j <= COLS; j++) {
        const x = lerp(-w, w, j / COLS);
        spots.push(point(i, x));
        piece.normalAt(i, x, p);
        normals.push(p.x, p.y, p.z);
      }
      if (i % 5 === 4) yield;
    }
    const surface = tileGeometry(n * COLS, { normal: 3, aSide: 3, aOpen: 2 });
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < COLS; j++) {
        const near = i * (COLS + 1) + j;
        const ids = [near, near + 1, near + COLS + 1, near + COLS + 2];
        surface.add(ids.map((id) => spots[id]), start + (i + 0.5) * STEP, (data, at, c) => {
          const row = i + (c > 1 ? 1 : 0);
          const w = prof[row * SLOTS];
          for (let k = 0; k < 3; k++) data.normal[at * 3 + k] = normals[ids[c] * 3 + k];
          data.aSide[at * 3] = start + row * STEP;
          data.aSide[at * 3 + 1] = lerp(-w, w, (j + (c % 2)) / COLS);
          data.aSide[at * 3 + 2] = w;
          data.aOpen[at * 2] = prof[row * SLOTS + 5];
          data.aOpen[at * 2 + 1] = prof[row * SLOTS + 6];
        });
      }
      if (i % 8 === 7) yield;
    }
    view.add(new THREE.Mesh(surface.finish(), surfaceMaterial));
    yield;

    const rails = tileGeometry(n * 2);
    for (let i = 0; i < n; i++) {
      for (const side of [-1, 1]) {
        const slot = side < 0 ? 5 : 6;
        if (prof[i * SLOTS + slot] > 0.5 || prof[(i + 1) * SLOTS + slot] > 0.5) continue;
        const a = side * prof[i * SLOTS];
        const b = side * prof[(i + 1) * SLOTS];
        rails.add([point(i, a), point(i, a, 0.18), point(i + 1, b), point(i + 1, b, 0.18)], start + (i + 0.5) * STEP);
      }
    }
    view.add(new THREE.Mesh(rails.finish(), railMaterial));
    yield;

    if (pads.length) {
      const strips = tileGeometry(pads.length * 24, { uv: 2 });
      for (const { i: middle, x } of pads) {
        for (let i = -3; i < 3; i++) {
          for (let j = 0; j < 4; j++) {
            const corner = [[i, j], [i, j + 1], [i + 1, j], [i + 1, j + 1]];
            strips.add(corner.map(([a, b]) => point(middle + a, x + (b / 4 - 0.5) * 5.8, 0.12)), start + (middle + i) * STEP, (data, at, c) => {
              data.uv[at * 2] = corner[c][1] / 4;
              data.uv[at * 2 + 1] = (corner[c][0] + 3) / 6;
            });
          }
        }
      }
      view.add(new THREE.Mesh(strips.finish(), padMaterial));
      this.addArches(piece, pads.flatMap(({ i, x }) => [-2, 0, 2].map((k) => ({ i: i + k, x, w: 3.7 + k * 0.12 }))), 0.03, 1);
    }

    if (piece.ribs) {
      const rows = [];
      for (let i = Math.round(n * 0.22); i < n * 0.86; i += 4) rows.push({ i, x: 0, w: prof[i * SLOTS] });
      this.addArches(piece, rows, 0.016, 0);
    }

    if (piece.gate) {
      const gate = this.makeGate(piece.gate.world);
      gate.position.copy(piece.gate.pos).sub(origin);
      gate.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), piece.gate.dir);
      view.add(gate);
    }

    if (piece.landmark) {
      yield;
      const kit = new Kit(piece);
      LANDMARKS[piece.landmark](kit);
      if (kit.meshes.length) view.add(...kit.meshes);
    }
  }

  addArches(piece, list, tube, booster) {
    const shape = archShape(tube);
    shape.setAttribute('aArch', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(({ i }) => [piece.start + i * STEP, booster])), 2));
    const arches = new THREE.InstancedMesh(shape, archMaterial, list.length);
    const matrix = new THREE.Matrix4();
    const facing = new THREE.Quaternion();
    const up = new THREE.Vector3();
    const right = new THREE.Vector3();
    const at = new THREE.Vector3();
    list.forEach(({ i, x, w }, k) => {
      if (booster) piece.pointAt(i, x, at).sub(piece.C[0]).addScaledVector(piece.normalAt(i, x, up), 0.1); // on the slope it's on
      else at.copy(piece.C[i]).addScaledVector(up.copy(piece.U[i]), piece.heightAt(i, w)).sub(piece.C[0]);
      right.crossVectors(piece.T[i], up).normalize();
      facing.setFromRotationMatrix(matrix.makeBasis(right, up, _v.copy(piece.T[i]).negate()));
      arches.setMatrixAt(k, matrix.compose(at, facing, new THREE.Vector3(w, w * 0.95, w)));
    });
    arches.frustumCulled = false;
    piece.view.add(arches);
  }

  * decorate(piece, before, after) {
    const kit = new Kit(piece, before, after);
    SCENERY[worldAt(piece.world).scenery](kit);
    yield;
    if (kit.meshes.length) piece.view.add(...kit.meshes);
  }

  removePiece(piece) {
    this.jobs = this.jobs.filter((job) => !piece.jobs.includes(job));
    this.scene.remove(piece.view);
    piece.view.traverse((child) => {
      if (child.isInstancedMesh) child.dispose();
      if (child.geometry && !child.geometry.userData.keep) child.geometry.dispose();
      if (child.material && !Object.values(child.material.uniforms || {}).includes(shared.uDanger)) child.material.dispose();
    });
  }

  ripple(pos) {
    shared.uRipple.value[this.nextRipple].set(pos.x, pos.y, pos.z, 0);
    this.nextRipple = (this.nextRipple + 1) % 4;
  }

  update(dt, camera, run, drift, place) {
    const { player } = run;
    const fresh = run !== this.run;
    this.run = run;
    shared.uTime.value += dt;
    shared.uFront.value = run.front;
    shared.uPlayer.value.copy(player.pos);
    shared.uPlayerDist.value = player.D;
    shared.uRush.value = player.rush();
    const shown = smooth(run.time / 1.6);
    shared.uReveal.value = player.far + lerp(170, 640, shown);
    shared.uReach.value = lerp(320, 820, shown);
    for (const r of shared.uRipple.value) r.w += dt;
    this.sky.position.copy(camera.position);
    const { x, y, z } = camera.position;

    // The cloud layer. Below it is the normal world, above it a second one.
    const deck = run.track.deckAt(player.D);
    shared.uDeck.value = deck ? smooth((player.D - deck.from) / 200) * (deck.to < Infinity ? smooth((deck.to - player.D) / 120) : 1) : 0;
    if (deck) shared.uDeckY.value = deck.y;
    const over = deck ? y - deck.y : -100;
    const wet = shared.uSea.value > 0.5;
    this.above = over > (this.above ? -1 : 1);
    this.veil = shared.uDeck.value * (wet ? 0.8 * Math.exp(-((over / 2.4) ** 2)) : 0.86 * Math.exp(-((over / 11) ** 2)));
    this.clouds.forEach((sheet, k) => {
      sheet.visible = shared.uDeck.value > 0.005 && !wet;
      sheet.position.set(x, shared.uDeckY.value + (k - 1) * 6, z);
      sheet.renderOrder = -5 + (over > 0 ? k : 2 - k) * 0.1; // far ones first
    });
    const seaY = deck ? deck.y : player.loc.C.y + 120;
    this.sea.visible = shared.uSea.value > 0.01;
    this.sea.position.set(x, fresh ? seaY : lerp(this.sea.position.y, seaY, damp(2.2, dt)), z);

    // The mist stays put while you climb away from it
    const low = player.loc.C.y - 105;
    const mistY = deck && !fresh ? Math.min(low, shared.uMistY.value) : low;
    shared.uMistY.value = fresh ? mistY : lerp(shared.uMistY.value, mistY, damp(1.5, dt));
    this.mist.position.set(x, shared.uMistY.value, z);

    for (const [kind, stretch] of [['lines', 0.02 + clamp(player.speed / 100, 0, 1) * 0.02], ['motes', 0]]) {
      const { own, box, moved } = this[kind];
      for (const axis of ['x', 'y', 'z']) {
        moved[axis] = (moved[axis] + drift[kind][axis] * dt) % box[axis];
        own.uShift.value[axis] = (camera.position[axis] - moved[axis]) % box[axis];
        own.uStretch.value[axis] = (player.vel[axis] - drift[kind][axis]) * stretch;
      }
      own.uShow.value = shared[uniformName(kind)].value + (kind === 'lines' ? shared.uRush.value * 0.5 : 0);
      own.uFade.value = clamp((player.speed + Math.abs(drift[kind].y) - 20) / 90, 0.08, 0.5);
    }

    // Company, but not through the gate into the next world
    const next = run.track.pieces.find((p) => p.world > player.piece.world);
    const time = !next || next.start - player.D > 520;
    const city = place.scenery === 'city';
    this.birds.update(dt, run, time && (place.scenery === 'balloons' || (city && this.above)), { over: city });
    this.rays.update(dt, run, time && place.scenery === 'reef' && !this.above, { under: true });
    this.bolt.update(dt);
  }
}
