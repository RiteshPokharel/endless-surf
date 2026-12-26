// Things to look at beside the track. Every world has its own set, at the
// bottom of this file. The shapes are all made here, there are no model files.

const rand = (a, b) => a + (b - a) * Math.random();

// ---- Making shapes ----

// Joins shapes into one. Every corner remembers which part it came from.
function fuse(parts) {
  const list = parts.map(([shape, part = 0]) => [shape.index ? shape.toNonIndexed() : shape, part]);
  const total = list.reduce((sum, [shape]) => sum + shape.attributes.position.count, 0);
  const data = { position: new Float32Array(total * 3), normal: new Float32Array(total * 3), uv: new Float32Array(total * 2), aPart: new Float32Array(total) };
  let at = 0;
  for (const [shape, part] of list) {
    const { position, normal, uv } = shape.attributes;
    data.position.set(position.array, at * 3);
    data.normal.set(normal.array, at * 3);
    if (uv) data.uv.set(uv.array, at * 2);
    data.aPart.fill(part, at, at + position.count);
    at += position.count;
  }
  const out = new THREE.BufferGeometry();
  for (const name in data) out.setAttribute(name, new THREE.BufferAttribute(data[name], data[name].length / total));
  return keep(out);
}

const set = (shape, size, turn, place) => shape.scale(...size).rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...place);
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// A skin over rings of points. rings[r][k] = [x, y, z], every ring the same length
function skin(rings) {
  const around = rings[0].length;
  const index = [];
  for (let r = 1; r < rings.length; r++) {
    for (let k = 0; k < around; k++) {
      const a = (r - 1) * around + k;
      const b = (r - 1) * around + ((k + 1) % around);
      index.push(a, b, a + around, b, b + around, a + around);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rings.flat(2)), 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

const buildingShape = fuse([[box(1, 1, 1, 0, -0.5, 0)]]);
const steppedShape = fuse([
  [box(0.42, 0.07, 0.42, 0, -0.035, 0)], [box(0.72, 0.13, 0.72, 0, -0.135, 0)], [box(1, 0.8, 1, 0, -0.6, 0)],
  [box(0.03, 0.09, 0.03, 0, 0.045, 0), 1],
]);
const carShape = fuse([[box(1, 1, 1)]]);

const swimmer = (rows, around, extras) => fuse([
  [skin(rows.map(([z, w, h, y]) => Array.from({ length: around }, (_, k) => {
    const a = (k / around) * TAU;
    return [Math.cos(a) * w, y + Math.sin(a) * h, z];
  })))],
  ...extras,
]);
const oval = (size, turn, place) => set(new THREE.SphereGeometry(1, 14, 8), size, turn, place);
// A fin: an oval that gets smaller from the root (t = 0) to the tip (t = 1)
const fin = (at) => skin(Array.from({ length: 11 }, (_, r) => {
  const { x, y, z, long, thick } = at(r / 10);
  return Array.from({ length: 10 }, (_, k) => [x, y + Math.sin((k / 10) * TAU) * thick, z + Math.cos((k / 10) * TAU) * long]);
}));
const whaleShape = swimmer([
  [-1.02, 0.01, 0.01, -0.03], [-1, 0.06, 0.035, -0.03], [-0.92, 0.11, 0.075, -0.02], [-0.78, 0.15, 0.12, -0.01], [-0.58, 0.18, 0.165, 0], [-0.34, 0.198, 0.185, 0],
  [-0.08, 0.19, 0.175, 0.005], [0.18, 0.152, 0.14, 0.012], [0.44, 0.1, 0.1, 0.02], [0.68, 0.052, 0.066, 0.026], [0.88, 0.026, 0.045, 0.03], [1.02, 0.01, 0.02, 0.03],
], 26, [
  ...[-1, 1].flatMap((side) => [
    [fin((t) => ({ x: side * (0.12 + 0.46 * t), y: -0.08 - 0.17 * t * t, z: -0.4 + 0.34 * t ** 1.4, long: 0.088 * Math.sqrt(1 - t) + 0.006, thick: 0.02 * (1 - t) + 0.002 })), 1],
    [fin((t) => ({ x: side * 0.33 * t, y: 0.03 + 0.03 * t, z: 0.98 + 0.17 * t ** 1.5, long: 0.095 * (1 - t) ** 0.7 + 0.004, thick: 0.016 * (1 - t) + 0.002 }))],
  ]),
  [oval([0.012, 0.05, 0.08], [-0.6, 0, 0], [0, 0.155, 0.3])],
]);
const rayShape = fuse([
  ...[-1, 1].map((side) => [fin((t) => ({ x: side * t, y: 0, z: 0.34 * t ** 1.5, long: 0.5 * (1 - t) ** 0.8 + 0.01, thick: 0.1 * (1 - t) ** 1.6 + 0.004 }))]),
  [set(new THREE.ConeGeometry(0.025, 1.1, 5), [1, 1, 1], [Math.PI / 2, 0, 0], [0, 0, 0.95])],
]);
const fishShape = fuse([
  [set(new THREE.OctahedronGeometry(1), [0.09, 0.2, 0.5], [0, 0, 0], [0, 0, 0])],
  [set(new THREE.OctahedronGeometry(1), [0.02, 0.2, 0.16], [0, 0, 0], [0, 0, 0.6])],
]);
const strand = (width, length, x, z) => new THREE.PlaneGeometry(width, length, 1, 9).rotateY(Math.atan2(x, z)).translate(x, -length / 2, z);
const jellyShape = fuse([
  [new THREE.SphereGeometry(1, 26, 10, 0, TAU, 0, Math.PI * 0.56).scale(1, 0.85, 1)],
  ...Array.from({ length: 9 }, (_, k) => [strand(0.055, 3, Math.cos((k / 9) * TAU) * 0.8, Math.sin((k / 9) * TAU) * 0.8), 1]),
  ...Array.from({ length: 4 }, (_, k) => [strand(0.26, 1.9, Math.cos((k / 4) * TAU) * 0.2, Math.sin((k / 4) * TAU) * 0.2), 1]),
]);

const rockRings = (rows, around, rough) => {
  const a1 = rand(0, 9);
  const a2 = rand(0, 9);
  return rows.map(([r, y]) => Array.from({ length: around }, (_, k) => {
    const a = (k / around) * TAU;
    const wide = r * (1 + 0.16 * Math.sin(a * 2 + a1) + 0.1 * Math.sin(a * 5 + a2) + rand(-rough, rough));
    return [Math.cos(a) * wide, y + rand(-rough, rough) * 0.35 * Math.min(1, r * 4), Math.sin(a) * wide];
  }));
};
const islandShapes = [0, 1, 2].map(() => fuse([
  [skin(rockRings([[0, 0.05], [0.5, 0.06], [0.9, 0.01], [1, -0.08], [0.88, -0.3], [0.62, -0.6], [0.42, -0.95], [0.2, -1.3], [0, -1.6]], 15, 0.09))],
  ...Array.from({ length: 5 }, () => { // broken pillars with lanterns on them
    const a = rand(0, TAU);
    const r = rand(0.25, 0.7);
    const tall = rand(0.18, 0.62);
    return [[box(0.07, tall, 0.07, Math.cos(a) * r, tall / 2, Math.sin(a) * r)], [new THREE.OctahedronGeometry(0.055).translate(Math.cos(a) * r, tall + 0.1, Math.sin(a) * r), 2]];
  }).flat(),
]));
const rockShape = fuse([[new THREE.IcosahedronGeometry(1, 1)]]);
const twisterShape = fuse([[new THREE.LatheGeometry(Array.from({ length: 40 }, (_, k) => {
  const h = k / 39;
  return new THREE.Vector2(0.28 + 0.26 * smooth(h / 0.4) + 0.02 * Math.sin(h * 17) + 0.1 * h + 0.3 * h ** 10, h);
}), 64)]]);

const mountainShapes = [0, 1, 2].map(() => {
  const s = [rand(0, 9), rand(0, 9), rand(0, 9)];
  return fuse([[skin(Array.from({ length: 21 }, (_, r) => Array.from({ length: 76 }, (_, k) => {
    const out = (r / 20) ** 1.15;
    const a = (k / 76) * TAU;
    const ridge = 0.5 * Math.abs(Math.sin(a * 1.5 + s[0])) + 0.3 * Math.abs(Math.sin(a * 3.5 + s[1] + out * 2)) + 0.2 * Math.abs(Math.sin(a * 8 + s[2] - out * 5));
    const wide = out * (0.8 + 0.3 * ridge);
    return [Math.cos(a) * wide, (1 - out) ** 1.2 * (0.66 + 0.34 * ridge) + rand(-0.011, 0.011) * (1 - out), Math.sin(a) * wide];
  })))]]);
});
const lanternShape = fuse([[new THREE.LatheGeometry([[0, -0.8], [0.42, -0.8], [0.6, -0.2], [0.62, 0.3], [0.45, 0.72], [0, 0.82]].map(([r, y]) => new THREE.Vector2(r, y)), 10)]]);
const spikeShape = fuse([[new THREE.ConeGeometry(1, 1, 6, 1).translate(0, 0.5, 0)]]);

const balloonShape = fuse([
  [new THREE.LatheGeometry([[0.16, -1.2], [0.24, -1.1], [0.52, -0.78], [0.84, -0.32], [1, 0.12], [0.93, 0.5], [0.66, 0.84], [0.3, 1.01], [0, 1.05]].map(([r, y]) => new THREE.Vector2(r, y)), 28)],
  [box(0.24, 0.2, 0.24, 0, -1.68, 0), 1],
  ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => [box(0.012, 0.42, 0.012, x * 0.11, -1.38, z * 0.11), 1]),
]);
const wing = (side) => {
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, -0.16, 0, 0, 0.16, side * 0.55, 0, 0.02, side * 0.55, 0, 0.02, 0, 0, 0.16, side * 1.15, 0, 0.3]), 3));
  shape.computeVertexNormals();
  return shape;
};
const birdShape = fuse([[set(new THREE.OctahedronGeometry(1), [0.07, 0.07, 0.42], [0, 0, 0], [0, 0, 0])], [wing(-1), 1], [wing(1), 1]]);
const puffShape = fuse([[new THREE.PlaneGeometry(2, 2)]]);

// ---- Painting them ----

const WHALE_SPEED = 9;

// A material for many copies of one shape. `move` can push the corners around,
// `paint` picks the color. data = three numbers that differ for every copy.
// Far away they grow into place, and `rise` ones come up out of the mist.
const thing = ({ move = '', paint, misty = 1, haze = 1, flat = false, glow = false, rise = false, ...options }) => material({
  side: THREE.DoubleSide,
  ...(glow ? { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } : {}),
  ...options,
  vertexShader: /* glsl */ `
    attribute float aPart;
    uniform float uTime, uBeat, uReach;
    varying vec3 vWorld, vNormal2, vLocal, vFace, vSize, vData;
    varying vec2 vUv2;
    varying float vPart;
    void main() {
      vec3 p = position, n = normal, data = instanceColor, shift = vec3(0.0);
      float hidden = smoothstep(uReach - 190.0, uReach, distance((modelMatrix * instanceMatrix[3]).xz, cameraPosition.xz));
      vLocal = position; vFace = normal; vPart = aPart; vData = data; vUv2 = uv;
      vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      ${move}
      vec4 world = modelMatrix * instanceMatrix * vec4(p${rise ? '' : ' * (1.0 - hidden)'}, 1.0);
      world.xyz += shift;
      ${rise ? 'world.y -= hidden * hidden * 330.0;' : ''}
      vWorld = world.xyz;
      vNormal2 = normalize(mat3(instanceMatrix) * (n / (vSize * vSize)));
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `,
  fragmentShader: COMMON + /* glsl */ `
    varying vec3 vWorld, vNormal2, vLocal, vFace, vSize, vData;
    varying vec2 vUv2;
    varying float vPart;
    void main() {
      vec3 toCam = cameraPosition - vWorld;
      float dist = length(toCam);
      vec3 V = toCam / dist;
      vec3 N = ${flat ? 'normalize(cross(dFdx(vWorld), dFdy(vWorld)))' : 'normalize(vNormal2)'};
      if (dot(N, V) < 0.0) N = -N;
      float shade = 0.5 + 0.5 * dot(N, normalize(vec3(0.55, 0.5, -0.5)));
      float rim = clamp(1.0 - dot(N, V), 0.0, 1.0);
      vec3 c = vec3(0.0);
      float alpha = 1.0;
      ${paint}
      c = mix(c, uMist * 1.15, (1.0 - smoothstep(uMistY - 4.0, uMistY + 52.0, vWorld.y)) * ${misty.toFixed(2)});
      ${glow || misty === 0 ? '' : 'c = throughClouds(c, vWorld.y);'}
      float fog = fogAmount(dist * ${haze.toFixed(2)});
      gl_FragColor = ${glow ? 'vec4(c * (1.0 - fog), 1.0)' : 'vec4(mix(c, skyColor(-V), fog), alpha)'};
    }
  `,
});

// Going round in a circle. data = [where in the circle, radius, speed]
const CIRCLING = /* glsl */ `
  float t = uTime * data.z + data.x * 6.2832;
  vec3 ahead = normalize(vec3(-sin(t), 0.0, 0.75 * cos(t))) * sign(data.z);
  shift = vec3(cos(t), (fract(data.x * 13.0) - 0.5) * 0.6 + 0.1 * sin(t * 2.0 + data.x * 40.0), 0.75 * sin(t)) * data.y;
`;

const PAINT = {
  // Rows of windows, some lit cold and some warm, and neon down the corners of a few towers
  building: thing({
    haze: 0.92, rise: true,
    paint: /* glsl */ `
      vec3 m = vLocal * vSize;
      bool roof = abs(vFace.y) > 0.5;
      vec2 cell = vec2((abs(vFace.x) > 0.5 ? m.z : m.x) / 2.1, m.y / 3.0);
      vec2 id = floor(cell), f = fract(cell);
      vec2 fw = fwidth(cell);
      float seed = vData.x * 91.0;
      float lit = step(0.56, hash(id + seed)) * (0.35 + 0.65 * hash(id * 1.7 + seed));
      vec3 lamp = mix(uLine, uAccent, step(0.7 - vData.y * 0.4, hash(id * 2.3 + seed)));
      vec2 inside = smoothstep(vec2(0.16, 0.26) - fw, vec2(0.16, 0.26) + fw, f) * smoothstep(vec2(0.84, 0.8) + fw, vec2(0.84, 0.8) - fw, f);
      float window = mix(0.16, lit * inside.x * inside.y, 1.0 - smoothstep(0.2, 0.75, max(fw.x, fw.y)));
      c = mix(uGlass, uLit, shade * shade) * 1.1 + uHot * uFlash * 0.2 * shade;
      if (vPart > 0.5) c = uAccent * (0.6 + 1.2 * uBeat);
      else if (roof) c += uLine * 0.05;
      else {
        c += lamp * window * 0.95;
        float corner = min(vUv2.x, 1.0 - vUv2.x) * min(vSize.x, vSize.z);
        c += uLine * step(0.62, vData.z) * smoothstep(0.7, 0.35, corner) * 1.5 * exp(m.y * 0.012);
        c += uLine * smoothstep(1.1, 0.5, -m.y) * 0.9;
        c += uLine * step(0.35, vData.z) * exp(-abs(fract(m.y * 0.007 + uTime * 0.1 + vData.x) - 0.5) * 70.0) * 0.5;
      }
    `,
  }),

  // Lines of flying traffic. data = [where in the lane, how long the lane is, speed]
  car: thing({
    move: /* glsl */ `
      float f = fract(data.x + uTime * data.z / data.y);
      p *= smoothstep(0.0, 0.06, f) * smoothstep(1.0, 0.94, f);
      p.z -= (f - 0.5) * data.y / vSize.z;
    `,
    paint: 'c = (vData.z > 0.0 ? uAccent : mix(uLine, uHot, 0.6)) * 1.9;',
  }),

  // data = [differs, when it set off, how far it swims before it slows to a stop]
  whale: thing({
    haze: 0.6,
    move: /* glsl */ `
      float t = uTime * 1.0 + data.x * 6.28;
      float bend = smoothstep(-0.7, 1.0, p.z);
      p.y += sin(t - p.z * 2.0) * (0.012 + 0.12 * bend * bend) + aPart * sin(t * 0.8) * abs(p.x) * 0.16;
      float swum = data.z * (1.0 - exp((data.y - uTime) * ${WHALE_SPEED.toFixed(1)} / data.z)); // only ever forward
      shift = -instanceMatrix[2].xyz / vSize.z * swum + vec3(0.0, sin(uTime * 0.3 + data.x * 9.0) * 3.0, 0.0);
    `,
    paint: /* glsl */ `
      c = mix(uGlass * 0.9, uLit * 0.9, shade * shade);
      float under = smoothstep(-0.05, -0.75, N.y);
      c = mix(c, uLit * 2.0 + uLine * 0.12, under);
      c *= 1.0 - under * (1.0 - vPart) * 0.5 * smoothstep(0.32, 0.5, abs(fract(vLocal.x * 30.0) - 0.5)) * smoothstep(0.1, -0.2, vLocal.z);
      c *= 1.0 - 0.6 * (1.0 - vPart) * step(vLocal.z, -0.5) * smoothstep(0.014, 0.004, abs(vLocal.y + 0.045 + (vLocal.z + 1.0) * 0.1));
      c += uLine * ripples(vWorld.xz * 0.12) * max(N.y, 0.0) * 0.55;
      vec2 q = vec2(vLocal.z * 26.0, vLocal.y * 34.0);
      float h = hash(floor(q) + 3.0);
      c += uAccent * step(0.86, h) * smoothstep(0.3, 0.05, length(fract(q) - 0.5)) * (0.7 + 0.6 * sin(uTime * 1.5 + h * 60.0)) * 1.7;
      c += mix(uLine, uHot, 0.3) * pow(rim, 3.0) * 0.8;
    `,
  }),

  jelly: thing({
    glow: true,
    move: /* glsl */ `
      float t = uTime * 1.7 + data.x * 6.28;
      float hang = max(-p.y, 0.0) * aPart;
      p.xz *= 1.0 + 0.15 * sin(t) * (1.0 - clamp(p.y, 0.0, 1.0)) * (1.0 - 0.7 * smoothstep(0.0, 2.0, hang));
      p.y *= 1.0 - 0.08 * sin(t);
      p.xz += vec2(sin(t * 0.7 - hang * 2.2 + p.z * 4.0), cos(t * 0.6 - hang * 2.0 + p.x * 4.0)) * 0.14 * hang;
      shift.y = -sin(t) * 0.2 * vSize.y + sin(t * 0.2) * 1.6; // every squeeze pushes it up a little
    `,
    paint: /* glsl */ `
      vec3 tint = mix(uAccent, uLine, step(0.7, vData.y));
      float hang = max(-vLocal.y, 0.0);
      if (vPart > 0.5) c = tint * 0.42 * (1.0 - hang / 3.1);
      else {
        float rib = pow(0.5 + 0.5 * cos(atan(vLocal.x, vLocal.z) * 12.0), 6.0);
        c = tint * (0.1 + 0.95 * pow(rim, 1.7) + rib * 0.2 * (1.0 - vLocal.y)) + uHot * pow(rim, 7.0) * 0.5;
      }
      c *= 0.8 + 0.45 * uBeat;
    `,
  }),

  fish: thing({
    move: /* glsl */ `
      ${CIRCLING}
      p.x += sin(uTime * 10.0 + data.x * 60.0 + p.z * 4.0) * 0.1 * (p.z + 0.5);
      p = normalize(cross(ahead, vec3(0.0, 1.0, 0.0))) * p.x + vec3(0.0, p.y, 0.0) - ahead * p.z;
    `,
    paint: 'c = mix(uLit, uLine, 0.35) * (0.35 + shade) + uHot * pow(rim, 2.5) * 0.5;',
  }),

  // Dark rock with something bright glowing deep inside
  rock: thing({
    flat: true,
    move: 'shift.y = sin(uTime * 0.4 + data.x * 6.28) * 2.5;',
    paint: /* glsl */ `
      c = mix(uGlass * 1.6, uLit * 1.25, shade) + uHot * uFlash * 0.4 * shade;
      if (vPart > 1.5) c = uAccent * (1.4 + 0.9 * uBeat);
      else {
        c = mix(c, uLine * 0.2 + uLit * 0.4, step(vPart, 0.5) * smoothstep(0.55, 0.8, N.y) * 0.7);
        vec2 q = vLocal.xy * 5.0 + vLocal.z * 3.0;
        float vein = pow(1.0 - abs(noise(q) - 0.5) * 2.0, 16.0) * smoothstep(-0.05, -0.7, vLocal.y);
        c += uAccent * vein * (0.6 + 0.7 * uBeat);
        c += uLine * pow(rim, 3.0) * 0.45;
      }
    `,
  }),
  debris: thing({ flat: true, move: CIRCLING.replaceAll('0.75 *', '1.0 *'), paint: 'c = mix(uGlass * 1.6, uLit * 1.3, shade) + uLine * pow(rim, 3.0) * 0.5 + uAccent * uFlash * 0.5;' }),

  twister: thing({
    transparent: true, depthWrite: false, side: THREE.FrontSide, haze: 0.6, misty: 0.6, rise: true,
    move: 'p.xz += vec2(sin(uTime * 0.8 + p.y * 4.0), cos(uTime * 0.65 + p.y * 3.4)) * 0.03;',
    paint: /* glsl */ `
      float h = vLocal.y;
      float a = vData.y * atan(vLocal.x, vLocal.z) + h * 5.0 + uTime * (1.5 + vData.x * 0.5); // it turns the way you do, a bit faster
      float n = fbm(vec2(cos(a), sin(a)) * 2.2 + vec2(h * 9.0, uTime * 0.2 + vData.x * 9.0));
      float streak = noise(vec2(h * 46.0 + sin(a) * 1.6, cos(a) * 2.2 + vData.x * 5.0));
      float band = n * 0.6 + streak * 0.4;
      c = mix(uGlass * 0.7, uMid * 1.1, smoothstep(0.2, 0.55, band));
      c += uHorizon * pow(smoothstep(0.42, 0.75, band), 2.0) * 1.3;
      c += uAccent * (pow(smoothstep(0.55, 0.9, streak), 2.0) * 0.8 + uFlash * n * 1.8 + pow(smoothstep(0.5, 0.75, n), 2.0) * 0.25 * uBeat);
      alpha = mix(smoothstep(0.3, 0.62, band), smoothstep(0.02, 0.3, band), vData.x) * smoothstep(0.0, 0.06, h) * smoothstep(1.0, 0.78, h) * smoothstep(0.02, 0.35 + n * 0.7, 1.0 - rim); // ragged, soft outline
    `,
  }),

  mountain: thing({
    flat: true, haze: 0.62, rise: true,
    paint: /* glsl */ `
      float ragged = noise(vWorld.xz * 0.045) * 0.6 + noise(vWorld.xz * 0.21 + vWorld.y * 0.13) * 0.4 - 0.5;
      float snow = smoothstep(0.36, 0.52, N.y + ragged * 0.6) * smoothstep(0.1, 0.4, vLocal.y);
      vec3 cold = mix(uLit * 1.1, vec3(0.16, 0.26, 0.33), shade * shade) + uAurora1 * 0.16 * pow(max(N.y, 0.0), 2.0) + uAurora2 * 0.1 * shade;
      c = mix(mix(uGlass, uLit, shade) * 0.8, cold, snow) + uHot * uFlash * 0.2 * shade;
    `,
  }),
  ice: thing({
    flat: true,
    paint: /* glsl */ `
      vec3 R = reflect(-V, N);
      c = mix(uLit * 2.0, uLine * 0.32, shade) + skyColor(R) * 0.12 + skyLights(vec3(R.x, abs(R.y), R.z)) * 0.55;
      c += uAccent * (0.12 + 0.22 * uBeat) * pow(1.0 - vLocal.y, 2.0) + uLine * pow(rim, 3.0) * 0.4;
    `,
  }),

  // Paper lanterns floating up through the night
  lantern: thing({
    misty: 0,
    move: /* glsl */ `
      float up = fract(data.x + uTime * 0.012 * (0.5 + data.y));
      p *= smoothstep(0.0, 0.08, up) * smoothstep(1.0, 0.92, up);
      shift = vec3(sin(uTime * 0.3 + data.y * 30.0) * 2.5, (up - 0.5) * 110.0, cos(uTime * 0.26 + data.x * 30.0) * 2.5);
    `,
    paint: /* glsl */ `
      float flame = 0.85 + 0.15 * sin(uTime * 5.0 + vData.x * 90.0) * sin(uTime * 3.1 + vData.y * 70.0);
      c = mix(vec3(1.0, 0.24, 0.05), vec3(1.0, 0.62, 0.22), smoothstep(0.7, -0.7, vLocal.y)) * (0.55 + 1.3 * smoothstep(0.8, -0.9, vLocal.y)) * flame;
      c *= 0.75 + 0.25 * (1.0 - rim) + 0.25 * uBeat;
    `,
  }),

  balloon: thing({
    haze: 0.8,
    move: 'shift = vec3(sin(uTime * 0.2 + data.x * 9.0) * 3.0, sin(uTime * 0.35 + data.x * 6.28) * 3.5, 0.0);',
    paint: /* glsl */ `
      float stripe = step(0.5, fract(atan(vLocal.x, vLocal.z) / 6.2832 * 7.0));
      vec3 one = vData.y < 0.25 ? uAccent : vData.y < 0.5 ? uGlass * 1.6 : vData.y < 0.75 ? uTop : uLit;
      vec3 two = vData.z < 0.6 ? uHot * 0.85 : uHorizon * 0.8;
      vec3 cloth = mix(one, two, stripe);
      if (abs(vLocal.y - 0.12) < 0.09) cloth = mix(two, one, stripe);
      float sun = 0.5 + 0.5 * dot(N, normalize(vec3(0.1, 0.35, -0.9)));
      c = cloth * (0.3 + 0.75 * sun) + uHorizon * pow(rim, 2.5) * 0.3;
      c += uAccent * exp(-length(vLocal - vec3(0.0, -1.0, 0.0)) * 2.6) * (0.35 + 0.5 * uBeat);
      if (vPart > 0.5) c = uGlass * (0.4 + 0.6 * shade);
    `,
  }),
  // Manta rays, for company under water. data = [differs, differs, how much they've grown in]
  ray: thing({
    move: /* glsl */ `
      float a = abs(p.x);
      p.y += sin(uTime * (1.9 + data.x * 0.5) + data.y * 6.28 - a * 1.3) * pow(a, 1.6) * 0.5;
      p *= data.z;
      shift = vec3(sin(uTime * 0.37 + data.x * 6.28), sin(uTime * 0.6 + data.y * 9.0) * 0.8, cos(uTime * 0.31 + data.y * 6.28)) * 0.7;
    `,
    paint: /* glsl */ `
      c = mix(uGlass * 1.2, uLit * 1.5, shade) + uLine * pow(rim, 2.0) * 0.55;
      c = mix(c, uLit * 2.2 + uLine * 0.1, smoothstep(0.0, -0.6, N.y));
      c += uAccent * smoothstep(0.72, 0.98, abs(vLocal.x)) * 0.9;
    `,
  }),
  bird: thing({
    move: /* glsl */ `
      p.y += abs(p.x) * sin(uTime * (7.0 + data.x * 2.0) + data.y * 6.28 - abs(p.x)) * 0.62 * aPart;
      p *= data.z;
      shift = vec3(sin(uTime * 0.47 + data.x * 6.28), sin(uTime * 0.9 + data.y * 9.0) * 0.8, cos(uTime * 0.41 + data.y * 6.28)) * 0.5;
    `,
    paint: 'c = mix(uGlass, uHot, 0.25 + 0.6 * shade);',
  }),

  // Soft clouds that always face you
  puff: thing({
    transparent: true, depthWrite: false, misty: 0, haze: 0.8,
    move: 'p = vec3(0.0);',
    paint: /* glsl */ `
      vec2 q = vUv2 * 2.0 - 1.0;
      float n = fbm(q * 1.7 + vData.x * 40.0 + uTime * 0.03);
      float soft = smoothstep(1.0, 0.15, length(q) + (n - 0.5) * 1.1);
      c = mix(mix(uMist, uMid, 0.25), mix(uHorizon, uHot, 0.35 * uSun), smoothstep(-0.7, 0.7, q.y + (n - 0.5) * 1.3)) + uHot * uFlash * 0.4;
      alpha = soft * vData.y * smoothstep(10.0, 60.0, dist) * smoothstep(uMistY + 2.0, uMistY + 26.0, vWorld.y + q.y * vSize.y);
    `,
  }),
};
PAINT.puff.vertexShader = PAINT.puff.vertexShader.replace('gl_Position = projectionMatrix * viewMatrix * world;', /* glsl */ `
  vec4 view = viewMatrix * world;
  view.xy += position.xy * vSize.xy * (1.0 - hidden);
  gl_Position = projectionMatrix * view;`);

// The ice around the track. One long shell instead of many copies.
const caveMaterial = material({
  side: THREE.DoubleSide,
  vertexShader: 'attribute float aAlong; varying vec3 vWorld; varying float vAlong; void main() { vAlong = aAlong; vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }',
  fragmentShader: COMMON + /* glsl */ `
    uniform float uPlayerDist;
    varying vec3 vWorld;
    varying float vAlong;
    void main() {
      vec3 toCam = cameraPosition - vWorld;
      float dist = length(toCam);
      vec3 V = toCam / dist;
      vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
      if (dot(N, V) < 0.0) N = -N;
      float shade = 0.5 + 0.5 * dot(N, normalize(vec3(0.3, 0.8, 0.4)));
      float rim = clamp(1.0 - dot(N, V), 0.0, 1.0);
      vec3 R = reflect(-V, N);
      vec3 c = mix(uGlass, uLit * 1.4, shade * shade) + skyLights(vec3(R.x, abs(R.y) + 0.05, R.z)) * 0.5;
      float deep = pow(noise(vWorld.xz * 0.09 + vWorld.y * 0.05), 3.0);
      float wave = pow(0.5 + 0.5 * sin(vAlong * 0.045 - uTime * 2.6), 6.0);
      float near = exp(-abs(vAlong - uPlayerDist - 20.0) * 0.022);
      c += mix(uAurora1, uAurora2, noise(vWorld.zx * 0.05)) * (deep * 0.5 + wave * 0.16 + near * 0.16 * (0.5 + uBeat));
      c += uLine * pow(rim, 3.0) * 0.18;
      gl_FragColor = vec4(mix(c, skyColor(-V), fogAmount(dist)), 1.0);
    }
  `,
});

// ---- Putting them beside the track ----

// Helps to place things around one piece, without ever blocking the way or the view
class Kit {
  constructor(piece, before, after) {
    this.piece = piece;
    this.path = []; // the way you'll go, a point every 10 m, in order
    this.meshes = [];
    this.taken = (piece.taken ??= []); // where the big animals swim
    this.near = [before, after].flatMap((p) => p?.taken || []);
    for (const p of [before, piece, after]) {
      if (!p) continue;
      if (p.arc) {
        const { from, yaw, launch, bend, gap } = p.arc;
        for (let d = 10; d < gap; d += 10) {
          this.path.push({ x: from.x + Math.sin(yaw) * d, y: from.y + d * launch - 0.5 * bend * d * d, z: from.z - Math.cos(yaw) * d, w: p.prof[0] });
        }
      }
      for (let i = 0; i <= p.n; i += 4) this.path.push({ x: p.C[i].x, y: p.C[i].y, z: p.C[i].z, w: p.prof[i * SLOTS] });
    }
  }

  clear(at, radius, top, bottom) {
    return !this.path.some((c) => top > c.y - 13 && bottom < c.y + 36 && Math.hypot(at.x - c.x, at.z - c.z) < radius + Math.max(15, c.w + 5));
  }

  // The birds and rays keep to a lane on both sides of the track
  offLane(at, radius, top, bottom) {
    return !this.path.some((c) => top > c.y + 6 && bottom < c.y + 24 && Math.hypot(at.x - c.x, at.z - c.z) < radius + 46);
  }

  // Would it stand between you and the track further on?
  hides(at, radius, top, bottom) {
    const { path } = this;
    for (let i = 0; i < path.length; i += 2) {
      const eye = path[i];
      for (const ahead of [5, 9, 14, 20, 26]) {
        const goal = path[i + ahead];
        if (!goal) break;
        const x = goal.x - eye.x;
        const z = goal.z - eye.z;
        const t = clamp(((at.x - eye.x) * x + (at.z - eye.z) * z) / (x * x + z * z), 0, 1);
        const y = eye.y + 3 + (goal.y - eye.y - 2) * t;
        if (y < bottom - 3 || y > top + 3) continue;
        if (Math.hypot(at.x - eye.x - x * t, at.z - eye.z - z * t) < radius + goal.w * 0.8) return true;
      }
    }
    return false;
  }

  fits({ at, radius, top, bottom }, { lane, view }) {
    return this.clear(at, radius, top, bottom) && (!lane || this.offLane(at, radius, top, bottom)) && (!view || !this.hides(at, radius, top, bottom))
      && ![...this.taken, ...this.near].some((o) => top > o.bottom && bottom < o.top && Math.hypot(at.x - o.at.x, at.z - o.at.z) < radius + o.radius);
  }

  // A whale covers some ground, so all of its way has to be free
  swim(item) {
    const way = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(...item.turn));
    const r = item.size[0];
    const spots = [];
    for (let d = -r; d <= item.data[2] + r; d += r * 0.7) {
      const at = item.at.clone().addScaledVector(way, d);
      spots.push({ at, radius: r * 0.6, top: at.y + r * 0.35 + 3, bottom: at.y - r * 0.4 - 3 });
    }
    return spots;
  }

  // count = how many for every 260 m of track. make(at, far) returns { size, turn, data, radius, top, bottom }
  // lane: keep out of the way of birds and rays. view: never hide the track. swims: see swim()
  scatter(count, near, far, make, { lane = false, view = false, swims = false, tries: most = 5 } = {}) {
    const { C, R, n, length } = this.piece;
    const amount = Math.max(1, Math.round((count * length) / 260));
    const ceiling = this.piece.deck && worldAt(this.piece.world).look.sea ? this.piece.deck.y - 6 : Infinity;
    const outside = this.piece.landmark === 'twister' ? -Math.sign(this.piece.curve[n >> 1]) : 0;
    const items = [];
    for (let k = 0; k < amount; k++) {
      for (let tries = 0; tries < most; tries++) {
        const i = Math.floor(((k + Math.random()) / amount) * n);
        const out = rand(near, far);
        const at = C[i].clone().addScaledVector(R[i], (outside || ((k + tries) % 2 ? 1 : -1)) * out);
        const item = { at, turn: [0, 0, 0], data: [Math.random(), Math.random(), Math.random()], ...make(at, out, C[i]) };
        item.radius ??= item.size[0];
        item.top ??= at.y + item.size[1];
        item.bottom ??= at.y - item.size[1];
        const spots = swims ? this.swim(item) : [item];
        if (spots.some((spot) => spot.top > ceiling || !this.fits(spot, { lane, view }))) continue;
        if (swims) this.taken.push(...spots);
        items.push(item);
        break;
      }
    }
    return items;
  }

  // Heaps of cloud lying on the cloud layer, so it isn't flat
  heaps() {
    const { deck } = this.piece;
    if (!deck) return;
    this.add(puffShape, PAINT.puff, this.scatter(15, 6, 330, (at, out) => {
      const r = rand(13, 26) + out * 0.12;
      at.y = deck.y + rand(-9, 2) + r * 0.1;
      return { size: [r * 1.9, r, r], data: [Math.random(), rand(0.55, 0.95), 0], radius: -15 };
    }));
  }

  add(shape, look, items, cull = true) {
    if (!items.length) return;
    const mesh = new THREE.InstancedMesh(shape, look, items.length);
    const matrix = new THREE.Matrix4();
    const facing = new THREE.Quaternion();
    const data = new Float32Array(items.length * 3);
    items.forEach((item, k) => {
      if (item.facing) facing.copy(item.facing);
      else facing.setFromEuler(new THREE.Euler(...item.turn));
      mesh.setMatrixAt(k, matrix.compose(item.at.clone().sub(this.piece.C[0]), facing, new THREE.Vector3(...item.size)));
      data.set(item.data, k * 3);
    });
    mesh.instanceColor = new THREE.InstancedBufferAttribute(data, 3);
    mesh.frustumCulled = cull;
    this.meshes.push(mesh);
  }

  // Which way the track points at sample i, on the level
  heading(i) { const t = this.piece.T[i]; return Math.atan2(-t.x, -t.z); }
}

const SCENERY = {
  // A city with its feet in the mist
  city(kit) {
    const { piece } = kit;
    const place = (count, near, far, wide, low, high, tall = 430) => kit.scatter(count, near, far, (at) => {
      const w = rand(...wide);
      at.y += rand(low, high);
      return { size: [w, tall, w * rand(0.7, 1.3)], turn: [0, rand(-0.25, 0.25), 0], radius: w * 0.72, top: at.y, bottom: at.y - tall };
    });
    if (piece.high) { // only the tallest reach through the clouds
      kit.add(steppedShape, PAINT.building, place(5, 50, 220, [16, 30], -20, 34));
      kit.add(steppedShape, PAINT.building, place(4, 240, 520, [30, 60], -10, 90));
      kit.heaps();
      return;
    }
    kit.add(buildingShape, PAINT.building, place(11, 28, 52, [11, 20], -30, 24));
    kit.add(steppedShape, PAINT.building, place(8, 62, 150, [20, 38], -10, 110));
    kit.add(buildingShape, PAINT.building, place(7, 62, 170, [16, 34], -30, 70));
    kit.add(steppedShape, PAINT.building, place(6, 190, 460, [40, 80], 20, 230, 560));

    const cars = [];
    const from = piece.C[0];
    const to = piece.C[piece.n];
    const lane = to.clone().sub(from);
    const length = Math.hypot(lane.x, lane.z);
    for (let l = 0; l < 6; l++) {
      const side = l % 2 ? 1 : -1;
      const middle = from.clone().add(to).multiplyScalar(0.5).addScaledVector(piece.R[piece.n >> 1], side * rand(26, 74));
      middle.y += rand(-30, 40);
      const speed = rand(24, 50) * (l % 3 ? 1 : -1);
      for (let k = 0; k < 15; k++) cars.push({ at: middle, size: [0.7, 0.45, rand(4, 8)], turn: [0, Math.atan2(-lane.x, -lane.z), 0], data: [Math.random(), length, speed] });
    }
    kit.add(carShape, PAINT.car, cars, false);
  },

  // Warm water full of slow, glowing animals
  reef(kit) {
    const { piece } = kit;
    if (piece.high) return;
    kit.add(whaleShape, PAINT.whale, kit.scatter(1, 62, 145, (at) => {
      const r = rand(22, 34);
      at.y += rand(-14, 42);
      return { size: [r, r, r], turn: [rand(-0.08, 0.08), kit.heading(piece.n >> 1) + rand(-0.4, 0.4), 0, 'YXZ'], data: [Math.random(), shared.uTime.value, rand(90, 130)] };
    }, { lane: true, view: true, swims: true, tries: 16 }), false);
    kit.add(jellyShape, PAINT.jelly, kit.scatter(15, 19, 130, (at) => {
      const r = 1.6 + Math.random() ** 2 * 7.5;
      at.y += rand(-26, 46);
      // Leaning and swaying, the arms reach further than the bell
      return { size: [r, r, r], turn: [rand(-0.16, 0.16), 0, rand(-0.16, 0.16)], radius: r * 1.8, top: at.y + r * 1.3 + 2, bottom: at.y - r * 3.2 - 2 };
    }, { lane: true, view: true, tries: 10 }));
    const fish = [];
    kit.scatter(2, 34, 80, (at) => { at.y += rand(-14, 24); return { size: [19, 9, 19] }; }, { lane: true, view: true, tries: 10 }).forEach(({ at }) => {
      const way = Math.random() < 0.5 ? -1 : 1;
      for (let k = 0; k < 60; k++) { const r = rand(0.7, 1.3); fish.push({ at, size: [r, r, r], turn: [0, 0, 0], data: [Math.random(), rand(7, 17), way * rand(0.5, 0.75)] }); }
    });
    kit.add(fishShape, PAINT.fish, fish, false);
  },

  // Pieces of land that forgot to fall down
  islands(kit) {
    const { piece } = kit;
    if (piece.high) kit.heaps();
    islandShapes.forEach((shape, k) => {
      kit.add(shape, PAINT.rock, kit.scatter(k ? 2.6 : 3.4, k ? 60 : 30, k ? 240 : 80, (at, out) => {
        const r = rand(6, 11) + out * rand(0.08, 0.2);
        at.y += rand(piece.high ? -8 : -40, 30 + out * 0.35);
        return { size: [r, r * rand(0.8, 1.2), r], turn: [0, rand(0, TAU), 0], radius: r * 1.1, top: at.y + r * 0.8, bottom: at.y - r * 1.8 };
      }));
    });
    kit.add(rockShape, PAINT.rock, kit.scatter(12, 17, 60, (at) => {
      const r = 0.5 + Math.random() ** 2 * 2.6;
      at.y += rand(-14, 26);
      return { size: [r, r * rand(0.7, 1.3), r], turn: [rand(0, 3), rand(0, 3), 0] };
    }));
  },

  mountains(kit) {
    const { piece } = kit;
    if (piece.high) kit.heaps();
    mountainShapes.forEach((shape) => {
      kit.add(shape, PAINT.mountain, kit.scatter(1.7, 90, 430, (at, out) => {
        const tall = rand(130, 200) + out * rand(0.1, 0.5);
        const r = tall * rand(0.85, 1.25);
        at.y -= piece.high ? 175 : 128;
        // It gets narrower higher up, so only its width near the track matters
        return { size: [r, tall, r], turn: [0, rand(0, TAU), 0], radius: r * clamp(1.15 - (piece.high ? 160 : 112) / tall, 0.2, 1), top: at.y + tall, bottom: at.y };
      }));
    });
    kit.add(lanternShape, PAINT.lantern, kit.scatter(34, 20, 170, (at, out) => {
      const r = rand(0.8, 1.5) + out * 0.006;
      at.y += rand(-10, 40);
      return { size: [r, r * 1.25, r], turn: [rand(-0.1, 0.1), rand(0, 3), rand(-0.1, 0.1)], radius: 3, top: at.y + 55, bottom: at.y - 55 };
    }), false);
  },

  balloons(kit) {
    const { piece } = kit;
    if (piece.high) kit.heaps();
    kit.add(puffShape, PAINT.puff, kit.scatter(piece.high ? 6 : 13, 18, 300, (at, out) => {
      const r = rand(12, 26) + out * 0.13;
      at.y += rand(-62, -10) + Math.random() ** 3 * 50;
      return { size: [r * 1.7, r, r], data: [Math.random(), rand(0.4, 0.85), 0], radius: 0, top: at.y + 4, bottom: at.y - 4 };
    }));
    kit.add(balloonShape, PAINT.balloon, kit.scatter(6, 28, 230, (at, out) => {
      const r = rand(6, 11) + out * 0.03;
      at.y += rand(-24, 48);
      return { size: [r, r, r], turn: [0, rand(0, TAU), 0], radius: r, top: at.y + r, bottom: at.y - r * 1.8 };
    }));
  },
};

// The big thing you ride through or around
const LANDMARKS = {
  // A tower with a hole in it, right where the track goes
  tower(kit) {
    const { piece } = kit;
    const i = Math.round(piece.n * 0.5);
    const turn = [0, kit.heading(i), 0];
    const middle = piece.C[i];
    const part = (x, top, w, tall, d) => {
      const at = middle.clone().addScaledVector(new THREE.Vector3(piece.R[i].x, 0, piece.R[i].z).normalize(), x);
      at.y += top;
      return { at, size: [w, tall, d], turn, data: [Math.random(), 0.5, 1] };
    };
    kit.add(buildingShape, PAINT.building, [part(-52, 190, 50, 480, 96), part(52, 170, 50, 460, 96), part(0, 150, 56, 118, 88), part(0, -17, 56, 300, 88)]);
  },

  // A whale swimming over your head
  whale(kit) {
    const { piece } = kit;
    const i = Math.round(piece.n * 0.6);
    const whale = {
      at: piece.C[i].clone().add(new THREE.Vector3(0, 38, 0)).addScaledVector(piece.R[i], 6).addScaledVector(piece.T[i], -65),
      size: [54, 54, 54], turn: [0.03, kit.heading(i) + 0.1, 0, 'YXZ'], data: [Math.random(), shared.uTime.value, 110],
    };
    // High enough to clear the track all the way
    const lowest = Math.min(...kit.swim(whale).map(({ at }) => at.y - Math.max(...kit.path.filter((c) => Math.hypot(at.x - c.x, at.z - c.z) < 50).map((c) => c.y), -1e9)));
    whale.at.y += Math.max(0, 38 - lowest);
    kit.taken.push(...kit.swim(whale));
    kit.add(whaleShape, PAINT.whale, [whale], false);
  },

  twister(kit) {
    const { piece } = kit;
    const middle = new THREE.Vector3();
    let count = 0;
    for (let i = Math.round(piece.n * 0.12); i < piece.n * 0.86; i++, count++) middle.add(piece.C[i]);
    middle.divideScalar(count);
    const low = piece.C[0].y - 120;
    const tall = piece.C[piece.n].y - low + 40;
    const way = Math.sign(piece.curve[piece.n >> 1]);
    kit.add(twisterShape, PAINT.twister, [88, 98].map((wide, k) => ({
      at: new THREE.Vector3(middle.x, low, middle.z), size: [wide, tall, wide], turn: [0, 0, 0], data: [1 - k, way, 0],
    })), false);
    kit.add(rockShape, PAINT.debris, Array.from({ length: 70 }, () => {
      const r = 0.4 + Math.random() ** 3 * 3;
      return { at: new THREE.Vector3(middle.x, low + tall * rand(0.2, 0.95), middle.z), size: [r, r * rand(0.6, 1.2), r], turn: [rand(0, 3), rand(0, 3), 0], data: [Math.random(), rand(70, 78), way * rand(0.9, 1.3)] };
    }), false);
  },

  // A shell of ice over the track, with icicles
  cave(kit) {
    const { piece } = kit;
    const { C, R, U, n, prof, start } = piece;
    const first = Math.round(n * 0.2);
    const last = Math.round(n * 0.84);
    const across = 15;
    const position = [];
    const along = [];
    const index = [];
    const icicles = [];
    let rows = 0;
    for (let i = first; i <= last; i += 2, rows++) {
      const w = prof[i * SLOTS];
      const mouth = 1 + 0.55 * (1 - smooth((i - first) / 12)) + 0.55 * (1 - smooth((last - i) / 12));
      const base = piece.heightAt(i, w);
      for (let k = 0; k <= across; k++) {
        const a = Math.PI * (k / across);
        const r = mouth * rand(0.94, 1.16);
        const x = -Math.cos(a) * (w + 5) * r;
        const y = base - 5 + Math.sin(a) * (w + 8.5) * r;
        const p = C[i].clone().addScaledVector(R[i], x).addScaledVector(U[i], y);
        position.push(p.x - C[0].x, p.y - C[0].y, p.z - C[0].z);
        along.push(start + i * STEP);
        if (rows && k) {
          const q = rows * (across + 1) + k;
          index.push(q, q - 1, q - across - 2, q, q - across - 2, q - across - 1);
        }
        if (k > 3 && k < across - 3 && Math.random() < 0.2) {
          const thick = rand(0.25, 0.8);
          icicles.push({ at: p.addScaledVector(U[i], 0.6), size: [thick, thick * rand(4, 8), thick], turn: [Math.PI, 0, 0], data: [0, 0, 0] });
        }
      }
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
    shape.setAttribute('aAlong', new THREE.BufferAttribute(new Float32Array(along), 1));
    shape.setIndex(index);
    kit.meshes.push(new THREE.Mesh(shape, caveMaterial));
    kit.add(spikeShape, PAINT.ice, icicles);
  },
};

// Birds or rays that keep you company. They fly their own line beside the track:
// you catch up with them, they stay with you for a while, then you leave them behind.
class Flock {
  constructor(scene, shape, look, { size, count, out, up }) {
    this.mesh = new THREE.InstancedMesh(shape, look, count);
    const data = new Float32Array(count * 3);
    const matrix = new THREE.Matrix4();
    for (let k = 0; k < count; k++) {
      const row = Math.ceil(k / 2);
      matrix.makeScale(size, size, size).setPosition((k % 2 ? 1 : -1) * row * size * rand(1.5, 1.8), rand(-0.6, 0.6) * size, row * size * rand(1.2, 1.7));
      this.mesh.setMatrixAt(k, matrix);
      data.set([Math.random(), Math.random(), 0], k * 3);
    }
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(data, 3);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.out = out; // metres beside the middle of the track
    this.up = up;   // and above it
    this.side = Math.random() < 0.5 ? -1 : 1;
    this.way = new THREE.Vector3(); // where they are heading
    this.goal = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.basis = new THREE.Matrix4();
    this.lean = new THREE.Quaternion();
    this.hide(4);
  }

  hide(rest) {
    this.mesh.visible = false;
    this.rest = rest; // seconds until they come by again
  }

  // Their line: like the track, but without its small wiggles
  line(track, dist, out) {
    out.set(0, 0, 0);
    for (let k = -3; k <= 3; k++) out.addScaledVector(track.middleAt(dist + k * 17, _v), (4 - Math.abs(k)) / 16);
    return out;
  }

  // under / over: stay below the surface of the sea, or above the clouds
  update(dt, run, wanted, { under = false, over = false } = {}) {
    const { player, track } = run;
    if (run !== this.run) { this.run = run; this.hide(rand(2, 4)); }
    const fresh = !this.mesh.visible;
    if (fresh) {
      this.rest -= dt;
      if (this.rest > 0 || !wanted || player.dead) return;
      this.side = -this.side;
      this.dist = player.D + 160;
      this.speed = player.speed;
      this.stay = rand(7, 11);
      this.time = this.shown = this.bank = 0;
      this.mesh.visible = true;
    }
    this.time += dt;

    // How far ahead of you they are, and how fast that should change
    const lead = this.dist - player.D;
    if (lead < 60) this.stay -= dt;
    const goal = wanted && this.stay > 0 ? 42 + Math.sin(this.time * 0.5) * 6 : -90;
    const speed = clamp(player.speed + clamp((goal - lead) * 0.4, -17, 17), 14, 130);
    this.speed += (speed - this.speed) * damp(1.4, dt);
    this.dist += this.speed * dt;
    this.shown = clamp(this.shown + (wanted ? dt : -dt) / 1.5, 0, 1);
    if (lead < -40 || lead > 420 || this.shown === 0) return this.hide(rand(9, 16));

    const { position, quaternion, instanceColor } = this.mesh;
    this.line(track, this.dist + 16, this.goal);
    const at = this.line(track, this.dist, new THREE.Vector3());
    this.goal.sub(at).normalize();
    this.right.crossVectors(this.goal, WORLD_UP).normalize();
    at.addScaledVector(this.right, this.side * this.out);
    at.y += this.up + Math.sin(this.time * 0.7) * 1.5;
    const deck = track.deckAt(this.dist);
    if (deck && (under || over)) {
      const y = under ? softMin(at.y, deck.y - 9, 16) : -softMin(-at.y, -deck.y - 11, 16);
      at.y = lerp(at.y, y, smooth((this.dist - deck.from) / 260));
    }

    // They face the way they really move, and lean into the bends
    if (fresh) this.way.copy(this.goal);
    else if (this.goal.subVectors(at, position).lengthSq() > 1e-6 && dt > 0) {
      const turn = this.goal.normalize().sub(this.way).multiplyScalar(damp(6, dt));
      this.bank += (clamp((turn.dot(this.right) / dt) * 1.3, -0.55, 0.55) - this.bank) * damp(2.5, dt);
      this.way.add(turn).normalize();
    }
    position.copy(at);
    this.right.crossVectors(this.way, WORLD_UP).normalize();
    this.basis.makeBasis(this.right, _v.crossVectors(this.right, this.way), this.goal.copy(this.way).negate());
    quaternion.setFromRotationMatrix(this.basis).premultiply(this.lean.setFromAxisAngle(this.way, this.bank));

    const size = smooth(this.shown);
    if (instanceColor.getZ(0) !== size) {
      for (let k = 0; k < instanceColor.count; k++) instanceColor.setZ(k, size);
      instanceColor.needsUpdate = true;
    }
  }
}

// One bolt of lightning, redrawn somewhere new every time
class Bolt {
  constructor(scene) {
    this.power = 0;
    this.shape = new THREE.BufferGeometry();
    this.shape.setAttribute('position', new THREE.BufferAttribute(new Float32Array(90 * 6 * 3), 3));
    this.look = new THREE.ShaderMaterial({
      uniforms: { uPower: { value: 0 }, uAccent: shared.uAccent, uHot: shared.uHot },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uPower; uniform vec3 uAccent, uHot; void main() { gl_FragColor = vec4(mix(uAccent, uHot, 0.55) * uPower * 3.0, 1.0); }',
    });
    this.mesh = new THREE.Mesh(this.shape, this.look);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  strike(player, camera) {
    const { R, T } = player.loc;
    const foot = player.pos.clone().addScaledVector(T, rand(180, 420)).addScaledVector(R, (Math.random() < 0.5 ? -1 : 1) * rand(80, 260));
    this.mesh.position.set(foot.x, 0, foot.z);
    const { array } = this.shape.attributes.position;
    array.fill(0);
    let at = 0;
    const toCam = camera.position.clone().sub(foot).setY(0).normalize();
    const across = new THREE.Vector3(toCam.z, 0, -toCam.x);
    const fork = (x, y, down, steps, width, lean) => {
      for (let k = 0; k < steps && at < 90; k++, at++) {
        const nx = x + rand(-10, 10) + lean;
        const ny = y - down / steps;
        const wide = width * (1 - (k / steps) * 0.6);
        [[x, y, -wide], [x, y, wide], [nx, ny, -wide], [x, y, wide], [nx, ny, wide], [nx, ny, -wide]].forEach(([px, py, w], c) => {
          array.set([across.x * (px + w), py, across.z * (px + w)], (at * 6 + c) * 3);
        });
        x = nx;
        y = ny;
        if (width > 0.8 && Math.random() < 0.2) fork(x, y, rand(40, 90), 7, width * 0.4, rand(-9, 9));
      }
    };
    fork(rand(-40, 40), player.pos.y + 230, 230 + player.pos.y - shared.uMistY.value, 26, 1.1, rand(-2, 2));
    this.shape.attributes.position.needsUpdate = true;
    this.power = 1;
  }

  update(dt) {
    this.power *= 1 - damp(6, dt);
    this.look.uniforms.uPower.value = this.power;
    this.mesh.visible = this.power > 0.01;
  }
}
