// The colors and light that everything on screen shares. All of it reads the
// same numbers, so going from one world to the next, or from under the clouds
// to above them, is just sliding those numbers over (see blendLook).

const COLOR_NAMES = Object.keys(WORLDS[0].colors);
const LOOK_NAMES = Object.keys(WORLDS[0].look);
const uniformName = (name) => 'u' + name[0].toUpperCase() + name.slice(1);

// Two looks per world: [below the clouds, above them]
const LOOKS = WORLDS.map((w) => [{}, w.above].map((change) => {
  const colors = { ...w.colors, ...change.colors };
  return {
    colors: Object.fromEntries(COLOR_NAMES.map((n) => [n, new THREE.Color(colors[n])])),
    look: { ...w.look, ...change.look },
  };
}));
const paletteOf = (count) => LOOKS[count % WORLDS.length][0].colors;

const shared = {
  uTime: { value: 0 },
  uBeat: { value: 0 },   // jumps to 1 on every beat of the music, then fades
  uFlash: { value: 0 },  // lightning
  uRush: { value: 0 },   // how boosted you are
  uFront: { value: -1e6 },
  uReveal: { value: 600 },
  uPlayer: { value: new THREE.Vector3() },
  uPlayerDist: { value: 0 },
  uMistY: { value: -100 },
  uDeck: { value: 0 },   // how much of the cloud layer to show
  uDeckY: { value: 0 },  // and how high it is
  uReach: { value: 820 }, // how far away scenery starts to grow
  uRipple: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 9)) },
};
COLOR_NAMES.forEach((n) => { shared[uniformName(n)] = { value: paletteOf(0)[n].clone() }; });
LOOK_NAMES.forEach((n) => { shared[uniformName(n)] = { value: WORLDS[0].look[n] }; });

// Slide everything toward a world's look. amount = 1 switches instantly.
function blendLook(count, amount, above = false) {
  const goal = LOOKS[count % WORLDS.length][above ? 1 : 0];
  COLOR_NAMES.forEach((n) => shared[uniformName(n)].value.lerp(goal.colors[n], amount));
  LOOK_NAMES.forEach((n) => {
    const u = shared[uniformName(n)];
    u.value = lerp(u.value, goal.look[n], amount);
  });
}

const material = (options) => new THREE.ShaderMaterial({ uniforms: shared, ...options });
const keep = (geometry) => { geometry.userData.keep = true; return geometry; };

const COMMON = /* glsl */ `
  uniform float uTime, uMistY, uBeat, uFlash, uRush, uDeck, uDeckY;
  uniform float ${LOOK_NAMES.map(uniformName).join(', ')};
  uniform vec3 ${COLOR_NAMES.map(uniformName).join(', ')};
  const vec3 SUN = vec3(0.0, 0.2241, -0.9746);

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

  // Sunlight wobbling through water
  float ripples(vec2 p) { return pow(1.0 - abs(noise(p + uTime * 0.45) - noise(p * 1.35 - uTime * 0.38 + 7.0)), 13.0); }

  // Where things poke through the clouds, they fade into them
  vec3 throughClouds(vec3 c, float y) {
    float d = (y - uDeckY) / 9.0;
    return mix(c, mix(uMist, uHorizon, 0.3), uDeck * (1.0 - uSea) * 0.92 * exp(-d * d));
  }

  // Northern lights, stars, and light coming down through water. Shiny things mirror these too.
  vec3 skyLights(vec3 d) {
    vec3 c = vec3(0.0);
    float side = atan(d.x, -d.z);
    if (uShafts > 0.01) {
      float ray = noise(vec2(side * 9.0, uTime * 0.25)) * noise(vec2(side * 23.0, 5.0 - uTime * 0.18));
      c += uHorizon * ray * smoothstep(-0.15, 0.9, d.y) * uShafts * 1.5;
    }
    if (uAurora > 0.01 && d.y > 0.0) {
      for (int i = 0; i < 2; i++) {
        float n = float(i);
        float wave = fbm(vec2(side * (1.7 + n) + uTime * (0.025 + n * 0.012) + n * 9.0, uTime * 0.05 + n * 4.0));
        float base = 0.05 + n * 0.17 + wave * 0.4;
        float curtain = smoothstep(base - 0.03, base + 0.03, d.y) * exp(-max(d.y - base, 0.0) * (7.0 - n * 2.0));
        float rays = 0.35 + 0.65 * noise(vec2(side * 30.0 + wave * 8.0, uTime * 0.3 + n * 7.0));
        vec3 tint = mix(uAurora1, uAurora2, clamp((d.y - base) * 3.2, 0.0, 1.0));
        c += tint * curtain * rays * uAurora * 0.15 * (0.88 + 0.24 * uBeat);
      }
    }
    if (uStars > 0.01) {
      vec3 p = d * 190.0;
      vec3 cell = floor(p);
      float h = hash(cell.xy + cell.z * 37.0);
      float star = step(0.9965 - uStars * 0.0035, h) * smoothstep(0.42, 0.0, length(fract(p) - 0.5));
      c += uHot * star * smoothstep(0.05, 0.35, d.y) * (0.6 + 0.4 * sin(uTime * 2.0 + h * 900.0)) * min(uStars, 1.4);
      // Now and then, a shooting star
      float turn = floor(uTime / 4.0), t = fract(uTime / 4.0);
      vec2 way = normalize(vec2(hash(vec2(turn, 3.0)) - 0.5, -0.3));
      vec2 q = vec2(side, d.y) - vec2(hash(vec2(turn, 1.0)) * 2.0 - 1.0, 0.45 + hash(vec2(turn, 2.0)) * 0.3) - way * t * 2.2;
      float behind = dot(q, -way);
      float streak = smoothstep(0.0025, 0.0, length(q + way * behind)) * step(0.0, behind) * exp(-behind * 9.0);
      c += uHot * streak * 1.6 * smoothstep(0.0, 0.05, t) * smoothstep(0.34, 0.2, t) * step(1.2, uStars);
    }
    return c;
  }
`;
