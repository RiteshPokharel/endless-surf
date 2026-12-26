// Everything you see except the rider: sky, mist, track, scenery and gates.
// All of it reads the same colors and effects, so blending from one world to
// the next is just sliding those numbers over (see blendLook).

const COLOR_NAMES = Object.keys(WORLDS[0].colors);
const LOOK_NAMES = Object.keys(WORLDS[0].look);
const uniformName = (name) => 'u' + name[0].toUpperCase() + name.slice(1);
const PALETTES = WORLDS.map((w) => Object.fromEntries(COLOR_NAMES.map((n) => [n, new THREE.Color(w.colors[n])])));

const shared = {
  uTime: { value: 0 },
  uBeat: { value: 0 },   // jumps to 1 on every beat of the music, then fades
  uFlash: { value: 0 },  // lightning
  uFront: { value: -1e6 },
  uReveal: { value: 600 },
  uPlayer: { value: new THREE.Vector3() },
  uPlayerDist: { value: 0 },
  uMistY: { value: -100 },
  uRipple: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 9)) },
  uDanger: { value: new THREE.Color(DANGER) },
};
COLOR_NAMES.forEach((n) => { shared[uniformName(n)] = { value: PALETTES[0][n].clone() }; });
LOOK_NAMES.forEach((n) => { shared[uniformName(n)] = { value: WORLDS[0].look[n] }; });

// Slide everything toward a world's look. amount = 1 switches instantly.
function blendLook(count, amount) {
  const k = count % WORLDS.length;
  COLOR_NAMES.forEach((n) => shared[uniformName(n)].value.lerp(PALETTES[k][n], amount));
  LOOK_NAMES.forEach((n) => {
    const u = shared[uniformName(n)];
    u.value = lerp(u.value, WORLDS[k].look[n], amount);
  });
}

const COMMON = /* glsl */ `
  uniform float uTime, uMistY, uBeat, uFlash, uWater;
  uniform float uEclipse, uSun, uStars, uAurora, uShafts, uStorm, uClouds, uCaustics, uMirror, uAcross, uLengthwise;
  uniform vec3 uTop, uMid, uHorizon, uMist, uLine, uHot, uGlass, uLit, uDanger;

  // Used for the sky and for fog, so faraway things melt into the sky exactly
  vec3 skyColor(vec3 d) {
    float up = max(d.y, 0.0);
    vec3 c = mix(uTop, uMid, exp(-up * 3.4));
    c = mix(c, uHorizon, exp(-up * 9.0) * 0.55);
    vec3 low = mix(uMid, uHorizon, 0.55);
    return d.y < 0.0 ? mix(uMist, low, exp(d.y * 9.0)) : c;
  }
  float fogAmount(float dist) { return 1.0 - exp(-pow(dist * (0.0016 + uWater * 0.0012), 1.6)); }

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

  // Aurora and stars. The night track mirrors these too.
  vec3 skyLights(vec3 d) {
    vec3 c = vec3(0.0);
    float side = atan(d.x, -d.z);
    if (uAurora > 0.01 && d.y > 0.0) {
      for (int i = 0; i < 2; i++) {
        float n = float(i);
        float wave = fbm(vec2(side * (1.7 + n) + uTime * (0.025 + n * 0.012) + n * 9.0, uTime * 0.05 + n * 4.0));
        float base = 0.05 + n * 0.17 + wave * 0.4;
        float curtain = smoothstep(base - 0.03, base + 0.03, d.y) * exp(-max(d.y - base, 0.0) * (7.0 - n * 2.0));
        float rays = 0.35 + 0.65 * noise(vec2(side * 30.0 + wave * 8.0, uTime * 0.3 + n * 7.0));
        vec3 tint = mix(uLine * uLine, vec3(0.1, 0.2, 1.0), clamp((d.y - base) * 3.0, 0.0, 1.0));
        c += tint * curtain * rays * uAurora * 0.2 * (0.88 + 0.24 * uBeat);
      }
    }
    if (uStars > 0.01) {
      vec3 p = d * 190.0;
      vec3 cell = floor(p);
      float h = hash(cell.xy + cell.z * 37.0);
      float star = step(0.9965 - uStars * 0.0035, h) * smoothstep(0.42, 0.0, length(fract(p) - 0.5));
      c += uHot * star * smoothstep(0.05, 0.35, d.y) * (0.6 + 0.4 * sin(uTime * 2.0 + h * 900.0)) * min(uStars, 1.4);
    }
    return c;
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

const material = (options) => new THREE.ShaderMaterial({ uniforms: shared, ...options });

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
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
      vec3 R = reflect(-V, N);
      vec3 body = mix(uGlass, uLit, shade * shade);
      body += skyColor(R) * (0.015 + 0.3 * fresnel);
      if (uMirror > 0.01) body += skyLights(R) * uMirror * (0.16 + 0.75 * fresnel);
      body += uHot * uFlash * 0.12 * shade;

      // Sunlight wobbling through water
      if (uCaustics > 0.01) {
        vec2 p = vec2(s, x) * 0.2;
        float net = pow(1.0 - abs(noise(p + uTime * 0.45) - noise(p * 1.35 - uTime * 0.38 + 7.0)), 13.0);
        body += uLine * net * uCaustics * 0.5 * (0.4 + shade);
      }

      // Neon grid with pulses running down it
      float across = gridLine(s / 5.0, 0.011) * uAcross;
      float lengthwise = gridLine((x / w * 0.5 + 0.5) * 8.0, 0.014) * uLengthwise;
      float pulse = pow(0.5 + 0.5 * sin(s * 0.055 - uTime * 4.0), 10.0);
      float near = distance(vWorld, uPlayer);
      float grid = lengthwise * 0.28 + across * (0.3 + pulse * 1.0 + uBeat * 0.5 * exp(-near * 0.018));
      vec3 glow = uLine * grid;

      // Light pooling under the rider
      glow += uLine * (0.3 * exp(-near * near * 0.12) + grid * 2.6 * exp(-near * near * 0.007));

      // Rings of light where the rider lands or carves
      for (int i = 0; i < 4; i++) {
        float age = uRipple[i].w;
        if (age > 1.4) continue;
        float d = distance(vWorld, uRipple[i].xyz) - age * 40.0;
        glow += mix(uLine, uHot, 0.4) * exp(-d * d * 0.3) * (1.0 - age / 1.4) * (0.3 + grid * 3.0);
      }

      // Edges: solid has a rail, dashed pink means you can slide off
      float edge = w - abs(x);
      float open = step(0.5, x < 0.0 ? vOpen.x : vOpen.y);
      float dash = step(0.4, fract(s / 4.0 - uTime * 0.8));
      glow += mix(uLine * (1.35 + 0.3 * uBeat) * smoothstep(0.3, 0.2, edge),
                  uDanger * (2.0 * dash * smoothstep(0.5, 0.38, edge) + 0.25 * exp(-edge * 0.9)), open);

      float fog = fogAmount(dist);
      gl_FragColor = vec4(mix(body, skyColor(-V), fog) + glow * (1.0 - fog * 0.8), 1.0);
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
    varying vec3 vWorld;
    void main() {
      float dist = distance(cameraPosition, vWorld);
      vec3 V = (cameraPosition - vWorld) / dist;
      gl_FragColor = vec4(mix(uLine * (1.7 + 0.4 * uBeat), skyColor(-V) + uLine * 0.4, fogAmount(dist)), 1.0);
    }
  `,
});

const padMaterial = material({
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
      gl_FragColor = vec4((mix(uLine, uHot, 0.25) * arrow * 0.7 + uLine * 0.08) * fade, 1.0);
    }
  `,
});

// Arches over a tunnel. They light up around you and pulse with the beat.
const ribMaterial = material({
  vertexShader: /* glsl */ `
    attribute float aDist;
    uniform float uReveal;
    varying float vDist;
    varying vec3 vWorld;
    void main() {
      vec3 p = position * (1.0 - smoothstep(uReveal - 160.0, uReveal - 40.0, aDist));
      vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
      vDist = aDist;
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: COMMON + /* glsl */ `
    uniform float uPlayerDist;
    varying float vDist;
    varying vec3 vWorld;
    void main() {
      float dist = distance(cameraPosition, vWorld);
      vec3 V = (cameraPosition - vWorld) / dist;
      float ahead = vDist - uPlayerDist;
      float wave = pow(0.5 + 0.5 * sin(vDist * 0.05 - uTime * 3.2), 8.0);
      float light = 0.35 + 1.5 * exp(-abs(ahead - 24.0) * 0.045) * (0.7 + 0.5 * uBeat) + wave * 0.9;
      gl_FragColor = vec4(mix(uLine * light, skyColor(-V) + uLine * light * 0.25, fogAmount(dist)), 1.0);
    }
  `,
});

const pillarMaterial = material({
  vertexShader: /* glsl */ `
    varying vec3 vWorld, vNormal2;
    varying vec2 vUv;
    varying float vDepth, vSeed;
    void main() {
      vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      vDepth = (0.5 - position.y) * length(instanceMatrix[1].xyz);
      vSeed = fract(instanceMatrix[3].x * 0.137);
      vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vNormal2 = normalize(mat3(instanceMatrix) * (normal / (size * size)));
      vUv = uv;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: COMMON + /* glsl */ `
    varying vec3 vWorld, vNormal2;
    varying vec2 vUv;
    varying float vDepth, vSeed;
    void main() {
      float dist = distance(cameraPosition, vWorld);
      vec3 V = (cameraPosition - vWorld) / dist;
      float shade = 0.5 + 0.5 * dot(vNormal2, normalize(vec3(0.6, 0.4, -0.6)));
      vec3 c = mix(uGlass, uLit * 1.4, shade) + uHot * uFlash * 0.25 * shade;
      bool cap = vDepth < 0.05;
      float u = vUv.x * 6.0;
      float d = abs(fract(u - 0.5) - 0.5);
      float line = cap ? 0.0 : 1.0 - smoothstep(0.02, 0.02 + fwidth(u) * 1.5, d);
      float rim = cap ? 0.35 : exp(-vDepth * 0.5);
      float scan = exp(-abs(fract(vDepth * 0.008 - uTime * 0.12 + vSeed) - 0.5) * 60.0);
      c += uLine * (line * 1.4 * exp(-vDepth * 0.014) + rim * 1.0 + scan * 0.7);
      float mist = 1.0 - smoothstep(uMistY - 4.0, uMistY + 48.0, vWorld.y);
      c = mix(c, uMist * 1.25, mist);
      gl_FragColor = vec4(mix(c, skyColor(-V), fogAmount(dist * 1.15)), 1.0);
    }
  `,
});

// Floating bubbles and crystals, glowing at the rim
const glassMaterial = material({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: /* glsl */ `
    uniform float uTime;
    varying vec3 vWorld, vNormal2;
    void main() {
      vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
      world.y += sin(uTime * 0.6 + instanceMatrix[3].x) * 2.0;
      vWorld = world.xyz;
      vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vNormal2 = normalize(mat3(instanceMatrix) * (normal / (size * size)));
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: COMMON + /* glsl */ `
    varying vec3 vWorld, vNormal2;
    void main() {
      float dist = distance(cameraPosition, vWorld);
      vec3 V = (cameraPosition - vWorld) / dist;
      float rim = 1.0 - abs(dot(normalize(vNormal2), V));
      vec3 c = uLine * (pow(rim, 2.5) * 0.9 + 0.05) + uHot * pow(rim, 9.0) * 0.6;
      c += skyLights(reflect(-V, normalize(vNormal2))) * uMirror * 0.6;
      gl_FragColor = vec4(c * (1.0 - fogAmount(dist)) * (0.85 + 0.3 * uBeat), 1.0);
    }
  `,
});

// Big thin rings hanging in the sky
const haloMaterial = material({
  vertexShader: /* glsl */ `
    varying vec3 vWorld;
    void main() {
      vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: COMMON + /* glsl */ `
    varying vec3 vWorld;
    void main() {
      float dist = distance(cameraPosition, vWorld);
      vec3 V = (cameraPosition - vWorld) / dist;
      gl_FragColor = vec4(mix(uLine * 0.9, skyColor(-V), fogAmount(dist * 1.3)), 1.0);
    }
  `,
});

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

const COLS = 22;
const keep = (geometry) => { geometry.userData.keep = true; return geometry; };
const pillarShape = keep(new THREE.CylinderGeometry(0.82, 1, 1, 6, 1));
const spireShape = keep(new THREE.CylinderGeometry(0.12, 1, 1, 6, 1));
const bubbleShape = keep(new THREE.IcosahedronGeometry(1, 3));
const crystalShape = keep(new THREE.OctahedronGeometry(1));
const haloShape = keep(new THREE.TorusGeometry(1, 0.012, 6, 90));

// Scenery beside each piece. Every world has its own.
const rand = (a, b) => a + (b - a) * Math.random();
const DECOR = {
  towers: { shape: pillarShape, material: pillarMaterial, count: 12, place(at, size, turn, far) {
    size.set(rand(3, 8) + far * 0.05, 330, 0).setZ(size.x);
    at.y += rand(-38, 7 + far * 0.45) - 165;
  } },
  spires: { shape: spireShape, material: pillarMaterial, count: 16, place(at, size, turn, far) {
    size.set(rand(3, 9), 300, 0).setZ(size.x);
    turn.set(rand(-0.25, 0.25), 0, rand(-0.25, 0.25));
    at.y += rand(-10, 60 + far * 0.3) - 150;
  } },
  bubbles: { shape: bubbleShape, material: glassMaterial, count: 18, place(at, size) {
    size.setScalar(0.8 + Math.random() ** 3 * 9);
    at.y += rand(-28, 42);
  } },
  crystals: { shape: crystalShape, material: glassMaterial, count: 14, place(at, size, turn) {
    const r = 1.5 + Math.random() ** 2 * 8;
    size.set(r, r * 2.8, r);
    turn.set(rand(-0.3, 0.3), rand(0, 3), rand(-0.3, 0.3));
    at.y += rand(-30, 45);
  } },
  halos: { shape: haloShape, material: haloMaterial, count: 5, place(at, size, turn) {
    size.setScalar(rand(8, 34));
    turn.set(rand(-0.6, 0.6), rand(-0.9, 0.9), 0);
    at.y += rand(-5, 50);
  } },
};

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
    this.jobs = []; // pieces still being built, a little each frame so nothing stutters

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(4500, 48, 32), material({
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
          vec3 c = skyColor(d) + skyLights(d);
          float side = atan(d.x, -d.z);

          // Storm clouds, lit from inside by lightning
          if (uStorm > 0.01) {
            vec2 p = d.xz / (abs(d.y) + 0.14);
            float cloud = fbm(p * 0.9 + uTime * vec2(0.03, 0.06));
            float high = smoothstep(-0.02, 0.2, d.y);
            c = mix(c, uMid * (0.15 + cloud * cloud * 2.6), uStorm * high * 0.85);
            c += mix(uHot, uLine, 0.75) * uFlash * high * cloud * cloud * 1.3;
          }

          // Light coming down through water
          if (uShafts > 0.01) {
            float ray = noise(vec2(side * 9.0, uTime * 0.25)) * noise(vec2(side * 23.0, 5.0 - uTime * 0.18));
            c += uHorizon * ray * smoothstep(-0.15, 0.9, d.y) * uShafts * 1.5;
          }

          // The eclipse at dusk, and the sun at dawn
          float a = acos(clamp(dot(d, normalize(vec3(0.0, 0.23, -1.0))), -1.0, 1.0));
          float beyond = max(a - 0.15, 0.0);
          float disc = smoothstep(0.1515, 0.1485, a);
          c += uHorizon * (exp(-beyond * 7.0) * 0.4 + exp(-beyond * 45.0) * 1.1) * (1.0 - disc) * uEclipse;
          c = mix(c, uTop * 1.6, disc * 0.94 * min(uEclipse, 1.0));
          c += uHot * (exp(-a * 5.0) * 0.5 + smoothstep(0.125, 0.11, a) * 0.8) * uSun;
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    }));
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;

    this.mist = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), material({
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
          vec3 c = mix(uMist * mix(0.28, 0.72, uSun), uMist * 1.1, smoothstep(0.2, 0.62, cloud));
          c += uHorizon * pow(smoothstep(0.42, 0.85, cloud), 2.0) * uClouds;
          c += mix(uHot, uLine, 0.75) * uFlash * cloud * cloud * 0.35;
          gl_FragColor = vec4(mix(c, skyColor(-V), 1.0 - exp(-dist * 0.0011)), 1.0);
        }
      `,
    }));
    this.mist.frustumCulled = false;

    // Specks rushing past (rain, in the storm) and slow dust (bubbles, underwater).
    // They live in a box around the camera and wrap around its sides.
    this.lines = this.particles(700, true, new THREE.Vector3(120, 80, 170));
    this.motes = this.particles(340, false, new THREE.Vector3(90, 60, 110));

    scene.add(this.sky, this.mist, this.lines.mesh, this.motes.mesh);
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
        uniform vec3 uHorizon;
        uniform float uFade;
        varying float vAlpha;
        void main() { gl_FragColor = vec4(uHorizon, vAlpha * uFade); }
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
    Object.values(DECOR).forEach(({ shape, material: look }) => {
      const mesh = new THREE.InstancedMesh(shape, look, 1);
      mesh.setMatrixAt(0, new THREE.Matrix4());
      add(mesh);
    });
    const tile = tileGeometry(1, { uv: 2 });
    tile.add([[0, 0, 0], [1, 0, 0], [0, 0, -1], [1, 0, -1]], 0);
    add(new THREE.Mesh(tile.finish(), padMaterial));
    const ribs = new THREE.InstancedMesh(this.ribShape([0]), ribMaterial, 1);
    ribs.setMatrixAt(0, new THREE.Matrix4());
    add(ribs);
    this.makeGate(1).children.slice().forEach(add);
    group.scale.setScalar(1e-4);
    group.position.copy(camera.position).addScaledVector(camera.getWorldDirection(new THREE.Vector3()), 5);
    this.scene.add(group);
    return () => this.scene.remove(group);
  }

  ribShape(dists) {
    const shape = new THREE.TorusGeometry(1, 0.016, 6, 40, Math.PI);
    shape.setAttribute('aDist', new THREE.InstancedBufferAttribute(new Float32Array(dists), 1));
    return shape;
  }

  makeGate(count) {
    const tint = PALETTES[count % WORLDS.length].line;
    const gate = new THREE.Group();
    gate.add(new THREE.Mesh(new THREE.TorusGeometry(27, 0.42, 12, 140), new THREE.MeshBasicMaterial({ color: tint.clone().multiplyScalar(2.2), toneMapped: false })));
    gate.add(new THREE.Mesh(new THREE.CircleGeometry(27, 72), new THREE.ShaderMaterial({
      ...veilShader, uniforms: { uTime: shared.uTime, uTint: { value: tint } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    })));
    return gate;
  }

  addPiece(piece) {
    piece.view = new THREE.Group();
    piece.view.position.copy(piece.C[0]);
    this.scene.add(piece.view);
    piece.job = this.build(piece);
    this.jobs.push(piece.job);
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
    const { view, prof, n, start } = piece;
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

    if (piece.pad) {
      const pad = tileGeometry(24, { uv: 2 });
      const { i: middle, x } = piece.pad;
      for (let i = -3; i < 3; i++) {
        for (let j = 0; j < 4; j++) {
          const corner = [[i, j], [i, j + 1], [i + 1, j], [i + 1, j + 1]];
          pad.add(corner.map(([a, b]) => point(middle + a, x + (b / 4 - 0.5) * 5, 0.12)), start + (middle + i) * STEP, (data, at, c) => {
            data.uv[at * 2] = corner[c][1] / 4;
            data.uv[at * 2 + 1] = (corner[c][0] + 3) / 6;
          });
        }
      }
      view.add(new THREE.Mesh(pad.finish(), padMaterial));
    }

    const matrix = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const size = new THREE.Vector3();
    const facing = new THREE.Quaternion();

    if (piece.ribs) {
      const rows = [];
      for (let i = Math.round(n * 0.22); i < n * 0.86; i += 4) rows.push(i);
      const ribs = new THREE.InstancedMesh(this.ribShape(rows.map((i) => start + i * STEP)), ribMaterial, rows.length);
      rows.forEach((i, k) => {
        const w = prof[i * SLOTS];
        facing.setFromRotationMatrix(matrix.makeBasis(piece.R[i], piece.U[i], _v.copy(piece.T[i]).negate()));
        at.copy(piece.C[i]).addScaledVector(piece.U[i], piece.heightAt(i, w)).sub(origin);
        ribs.setMatrixAt(k, matrix.compose(at, facing, size.set(w, w * 0.95, w)));
      });
      ribs.frustumCulled = false;
      view.add(ribs);
    }

    const decor = DECOR[worldAt(piece.world).decor];
    const count = Math.max(2, Math.round((decor.count * piece.length) / 260));
    const turn = new THREE.Euler();
    const scenery = new THREE.InstancedMesh(decor.shape, decor.material, count);
    for (let k = 0; k < count; k++) {
      const i = Math.floor(((k + Math.random()) / count) * n);
      const far = 32 + Math.random() ** 2 * 170;
      turn.set(0, 0, 0);
      at.copy(piece.C[i]).sub(origin);
      decor.place(at, size, turn, far);
      at.addScaledVector(piece.R[i], (k % 2 ? 1 : -1) * (far + Math.min(size.x, 34)));
      scenery.setMatrixAt(k, matrix.compose(at, facing.setFromEuler(turn), size));
    }
    view.add(scenery);

    if (piece.gate) {
      const gate = this.makeGate(piece.gate.world);
      gate.position.copy(piece.gate.pos).sub(origin);
      gate.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), piece.gate.dir);
      view.add(gate);
    }
  }

  removePiece(piece) {
    const job = this.jobs.indexOf(piece.job);
    if (job >= 0) this.jobs.splice(job, 1);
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

  update(dt, camera, run, drift) {
    const { player } = run;
    shared.uTime.value += dt;
    shared.uFront.value = run.front;
    shared.uPlayer.value.copy(player.pos);
    shared.uPlayerDist.value = player.D;
    shared.uReveal.value = player.far + lerp(170, 640, smooth(run.time / 1.6));
    for (const r of shared.uRipple.value) r.w += dt;

    this.sky.position.copy(camera.position);
    const mistY = player.loc.C.y - 105;
    shared.uMistY.value = Math.abs(shared.uMistY.value - mistY) > 400 ? mistY : lerp(shared.uMistY.value, mistY, damp(1.5, dt));
    this.mist.position.set(camera.position.x, shared.uMistY.value, camera.position.z);

    for (const [kind, stretch] of [['lines', 0.02 + clamp(player.speed / 100, 0, 1) * 0.02], ['motes', 0]]) {
      const { own, box, moved } = this[kind];
      for (const axis of ['x', 'y', 'z']) {
        moved[axis] = (moved[axis] + drift[kind][axis] * dt) % box[axis];
        own.uShift.value[axis] = (camera.position[axis] - moved[axis]) % box[axis];
        own.uStretch.value[axis] = (player.vel[axis] - drift[kind][axis]) * stretch;
      }
      own.uShow.value = shared[uniformName(kind)].value;
      own.uFade.value = clamp((player.speed + Math.abs(drift[kind].y) - 20) / 90, 0.08, 0.5);
    }
  }
}
