// Ties it all together: keys, camera, screen effects, menus and the main loop.

const $ = (id) => document.getElementById(id);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('view'), powerPreference: 'high-performance' });
} catch (error) {
  $('headline').textContent = 'No 3D here';
  $('detail').textContent = "This browser can't show 3D graphics. Turn on hardware acceleration in its settings, or try Chrome.";
  $('prompt').textContent = '';
  throw error;
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.3, 6000);
const world = new World(scene);
const rider = new Rider(scene);
const sound = new Sound();

// Screen effects: glow, then a last pass for speed blur, ripples and color

const composer = new THREE.EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new THREE.RenderPass(scene, camera));
const bloom = new THREE.UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.55, 0.9);
composer.addPass(bloom);
const finish = new THREE.ShaderPass({
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uRush: { value: 0 }, uGlow: { value: 0 }, uFade: { value: 0 },
    uExposure: { value: 1.25 }, uWater: { value: 0 }, uTint: { value: new THREE.Color() },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uRush, uGlow, uFade, uExposure, uWater;
    uniform vec3 uTint;
    varying vec2 vUv;
    void main() {
      vec2 at = vUv + uWater * 0.0016 * vec2(sin(vUv.y * 22.0 + uTime * 1.7), cos(vUv.x * 19.0 + uTime * 1.4));
      vec2 out1 = at - 0.5;
      float r = dot(out1, out1);
      vec3 c = vec3(0.0);
      for (int i = 0; i < 6; i++) {
        float k = float(i) / 5.0 * uRush * 0.11 * r;
        vec2 uv = at - out1 * k;
        vec2 split = out1 * uRush * 0.008 * r;
        c.r += texture2D(tDiffuse, uv - split).r;
        c.g += texture2D(tDiffuse, uv).g;
        c.b += texture2D(tDiffuse, uv + split).b;
      }
      c /= 6.0;
      c *= 1.0 - r * 0.6;
      c += uTint * uGlow * (0.02 + r * 0.25);
      c = 1.0 - exp(-c * uExposure);
      c = mix(c, 1.0 - exp(-uTint * uExposure * 0.8), uFade);
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 60.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
      gl_FragColor = vec4(c, 1.0);
    }
  `,
});
composer.addPass(finish);

let quality = Math.min(window.devicePixelRatio || 1, 2);
function resize() {
  const { innerWidth: w, innerHeight: h } = window;
  renderer.setPixelRatio(quality);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(quality);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// Game state

let state = 'menu'; // menu, play, paused, over
let run = null;
let here = 0;       // which world we're in, counting up
let best = Number(store.get('longest', 0));
let deadFor = 0;
let shake = 0;
let glow = 0;
let fade = 0;
let pace = 1;       // time slows a touch on the big flights
let storm = 5;      // seconds until the next lightning
const drift = { lines: new THREE.Vector3(), motes: new THREE.Vector3() };
const keys = { go: false, left: false, right: false, brake: false };
const metres = (d) => Math.floor(d).toLocaleString('en-US');

function setState(next) {
  state = next;
  document.body.dataset.state = next;
}

function say(headline, detail, prompt) {
  $('headline').innerHTML = headline;
  $('detail').textContent = detail;
  $('prompt').textContent = prompt;
}

function saveBest() {
  if (state === 'menu' || !run || run.player.far <= best) return;
  best = Math.floor(run.player.far);
  store.set('longest', best);
}

// Tips, once per run, until you've seen each one three times
const TIPS = {
  steer: 'Lean up the walls with A and D',
  air: 'Hold A or D in the air to spin, tap S to flip',
  drift: 'Hold S while turning to drift, then let go',
};
const tipsSeen = new Set();
let tipFor = 0;
function tip(name) {
  const times = Number(store.get(`tip-${name}`, 0));
  if (state !== 'play' || tipsSeen.has(name) || times >= 3) return;
  tipsSeen.add(name);
  store.set(`tip-${name}`, times + 1);
  $('hint').textContent = TIPS[name];
  $('hint').classList.add('show');
  tipFor = 4.5;
}

// Arriving somewhere new: its name, its song, and its colors fade in
function enterWorld(count, now = false) {
  here = count;
  const place = worldAt(count);
  document.body.dataset.tone = place.light ? 'light' : 'dark';
  sound.enter(count, now);
  if (now) blendLook(count, 1);
  if (state !== 'play') return;
  $('place').textContent = place.name;
  $('place').classList.remove('show');
  void $('place').offsetWidth; // restarts the animation
  $('place').classList.add('show');
}

const tint = (amount) => shared.uLine.value.clone().multiplyScalar(amount);
const events = {
  launch(big) { if (big || run.player.arc) tip('air'); },
  carve(height) {
    const { player } = run;
    world.ripple(player.pos);
    if (state === 'play') sound.carve(height, Math.sign(player.loc.x));
  },
  land(landing) {
    const { quality, degrees, air, turns } = landing;
    if (air < 0.25) return;
    const { player } = run;
    world.ripple(player.pos);
    rider.squash = clamp(degrees / 26, 0.3, 0.9);
    rider.sparks.burst(quality === 'perfect' ? 40 : 18, player.pos, player.vel, 0.7, 8, player.loc.n, tint(1.8), 0.55);
    shake = Math.max(shake, clamp(degrees / 60, 0.05, 0.5));
    if (quality === 'perfect') glow = Math.max(glow, 0.5);
    if (state !== 'play') return;
    sound.land(landing);
    if (turns) { sound.trick(turns); glow = 0.8; }
  },
  pad() { glow = 0.7; if (state === 'play') sound.whoosh(1); },
  driftBoost(charge) { glow = charge * 0.6; if (state === 'play') sound.whoosh(charge); },
  gate(gate) {
    glow = 1.6;
    if (state === 'play') sound.gate(gate.world);
    enterWorld(gate.world);
  },
  fall(reason) {
    if (state !== 'play') return;
    sound.fall();
    if (!TUNE.fallEndsRun) return;
    const why = reason === 'edge' ? 'You slid off an open edge. Dashed pink edges have no rail.' : 'You missed the next ramp.';
    const record = run.player.far > best;
    saveBest();
    say(`${metres(run.player.far)}<br>metres`, record ? `New best! ${why}` : `Your best is ${metres(best)} m. ${why}`, 'Press W to go again');
    deadFor = 0;
    setState('over');
  },
  rescue() {
    snapCamera();
    rider.trail.clear();
    if (state === 'play') sound.back();
  },
};

function newRun(playing, first = 0) {
  saveBest();
  if (run) run.track.clear();
  run = new Run((Math.random() * 2 ** 32) >>> 0, events, (p) => world.addPiece(p), (p) => world.removePiece(p), first);
  world.work(Infinity);
  rider.trail.clear();
  $('hint').classList.remove('show');
  $('place').classList.remove('show');
  tipFor = deadFor = leftover = 0;
  tipsSeen.clear();
  if (playing) setState('play');
  enterWorld(first, true);
  snapCamera();
}

// Keys

const KEYS = {
  KeyW: 'go', ArrowUp: 'go', KeyA: 'left', ArrowLeft: 'left',
  KeyS: 'brake', ArrowDown: 'brake', KeyD: 'right', ArrowRight: 'right',
};

function pressKey(name, down) {
  keys[name] = down;
  document.querySelector(`[data-key="${name}"]`).classList.toggle('down', down);
}

function pause() {
  if (state !== 'play') return;
  saveBest();
  say('Paused', `${metres(run.player.far)} m so far. Your longest is ${metres(best)} m.`, 'Press W to keep going, R to start over');
  sound.pause();
  setState('paused');
}

window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const name = KEYS[e.code];
  if (name) { e.preventDefault(); pressKey(name, true); }
  if (e.repeat) return;
  if (e.code === 'KeyM') $('sound-label').textContent = `M: sound ${sound.toggle() ? 'on' : 'off'}`;
  if (e.code === 'Escape' || e.code === 'KeyP') return pause();
  if (e.code === 'KeyR' && state !== 'menu') { sound.start(); return newRun(true); }
  const pick = /^Digit([1-5])$/.exec(e.code);
  if (pick) { sound.start(); return newRun(true, Number(pick[1]) - 1); }
  if (name !== 'go') return;
  sound.start();
  if (state === 'menu' || (state === 'over' && deadFor > 0.35)) newRun(true);
  else if (state === 'paused') setState('play');
});
window.addEventListener('keyup', (e) => { if (KEYS[e.code]) pressKey(KEYS[e.code], false); });
window.addEventListener('blur', () => {
  Object.keys(keys).forEach((name) => pressKey(name, false));
  pause();
});
window.addEventListener('pagehide', saveBest);

// Camera

const view = {
  pos: new THREE.Vector3(), forward: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0),
  goal: new THREE.Vector3(), look: new THREE.Vector3(), air: 0, roll: 0, wide: 0, orbit: 0,
};

function snapCamera() {
  view.pos.copy(run.player.pos);
  view.forward.copy(run.player.loc.T);
  view.up.copy(WORLD_UP);
  view.wide = view.orbit = view.air = 0;
}

function moveCamera(dt) {
  const { player } = run;
  const { loc: g, piece } = player;
  const fast = clamp((player.speed - 35) / 55, 0, 1);

  if (!player.dead) {
    const ahead = piece.T[Math.min(piece.n, (g.where < 0 ? 0 : g.i) + 8)];
    view.goal.copy(player.vel).normalize().multiplyScalar(0.5).addScaledVector(ahead, 0.5).normalize();
    view.forward.lerp(view.goal, damp(player.grounded ? 5.5 : 3, dt)).normalize();
    view.goal.copy(WORLD_UP);
    if (player.grounded) view.goal.lerp(g.n, 0.42);
    view.up.lerp(view.goal, damp(4, dt)).normalize();
    view.air += ((player.grounded ? 0 : 1) - view.air) * damp(3, dt);
    // On the big flights, drift back and out to the side to take in the view
    const big = !player.grounded && player.arc && player.arc.big ? 1 : 0;
    view.wide += (big - view.wide) * damp(big ? 0.9 : 1.8, dt);
    view.orbit += ((big ? 0.3 : 0) - view.orbit) * damp(big ? 0.7 : 1.8, dt);
  }
  view.roll += (player.steer * (player.drifting ? 0.1 : 0.05) - view.roll) * damp(5, dt);

  if (!player.dead) {
    view.goal.copy(view.forward).applyAxisAngle(WORLD_UP, calm ? 0 : view.orbit);
    camera.position.copy(view.pos)
      .addScaledVector(view.goal, -(lerp(6.8, 8.6, fast) + view.air * 1.4 + view.wide * 4.5))
      .addScaledVector(view.up, lerp(3.0, 3.3, fast) + view.air * 1.3 + view.wide * 1.2);
    const wobble = calm ? 0 : shake * shake * 0.6;
    camera.position.x += (Math.random() - 0.5) * wobble;
    camera.position.y += (Math.random() - 0.5) * wobble;
    view.look.copy(view.pos).addScaledVector(view.forward, 15).addScaledVector(view.up, 0.9 - view.air * 0.6);
  } else {
    view.look.lerp(view.pos, damp(2.5, dt)); // watch the rider fall
  }
  camera.up.copy(view.up).applyAxisAngle(view.forward, view.roll);
  camera.lookAt(view.look);
  camera.fov = lerp(66, calm ? 74 : 86, fast) + (calm ? 0 : glow * 3);
  camera.updateProjectionMatrix();
}

// Main loop. Movement runs in fixed small steps so it feels the same on every screen.

const TICK = 1 / 120;
let leftover = 0;
let lastTime = performance.now();
let slowFrames = 0;
let frames = 0;
let finishWarmUp = null;

function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(0.05, (now - lastTime) / 1000);
  // Drop the resolution a little on computers that can't keep up
  if (now - lastTime > 21 && now - lastTime < 200) slowFrames++;
  lastTime = now;
  if (++frames === 90) {
    if (slowFrames > 45 && quality > 0.75) { quality = Math.max(0.75, quality - 0.25); resize(); }
    frames = slowFrames = 0;
  }

  if (state === 'paused') { composer.render(); return; }

  const { player } = run;
  pace += ((!calm && !player.grounded && player.arc && player.arc.big ? 0.84 : 1) - pace) * damp(2, real);
  const dt = real * pace;
  leftover += dt;
  while (leftover >= TICK) {
    run.step(TICK, state === 'play' ? keys : autopilot(player));
    leftover -= TICK;
  }
  if (player.dead) deadFor += dt;
  if (player.piece.world > here) enterWorld(player.piece.world); // in case a fall skipped the gate
  world.work(2);

  view.pos.lerpVectors(player.prev, player.pos, leftover / TICK).addScaledVector(player.loc.U, player.lift);
  shake = Math.max(0, shake - dt * 2.2);
  glow = Math.max(0, glow - dt * 1.3);
  fade += ((player.dead && state !== 'over' ? smooth((run.lost - 0.25) / 0.45) : 0) - fade) * damp(player.dead ? 30 : 3, dt);

  const place = worldAt(here);
  blendLook(here, damp(1.5, dt));
  for (const kind of ['lines', 'motes']) drift[kind].lerp(_v.fromArray(place.drift[kind]), damp(1, dt));
  shared.uBeat.value = sound.beat(now / 1000);

  // Soft lightning, never more than one glow every few seconds
  shared.uFlash.value *= 1 - damp(3.2, dt);
  if (place.look.storm && (storm -= dt) < 0) {
    storm = 5 + Math.random() * 6;
    shared.uFlash.value = calm ? 0 : 0.6 + Math.random() * 0.4;
    if (state === 'play') sound.thunder();
  }

  rider.update(dt, player, view.pos);
  moveCamera(dt);
  world.update(dt, camera, run, drift);
  sound.update(state === 'play', player, player.dead ? 1 : fade);

  if (state === 'play') {
    $('distance-value').textContent = metres(player.far);
    if (run.time > 1.5) tip('steer');
    if (player.energy > 0.35 && player.grounded) tip('drift');
    if (tipFor > 0 && (tipFor -= dt) <= 0) $('hint').classList.remove('show');
  }

  const { uniforms } = finish;
  uniforms.uTime.value = shared.uTime.value;
  uniforms.uRush.value = calm ? 0 : clamp((player.speed - 48) / 50, 0, 1) + glow * 0.3;
  uniforms.uGlow.value = glow;
  uniforms.uFade.value = fade;
  uniforms.uExposure.value = shared.uExposure.value;
  uniforms.uWater.value = calm ? 0 : shared.uWater.value;
  uniforms.uTint.value.copy(shared.uHorizon.value);
  bloom.strength = shared.uBloom.value;
  composer.render();
  if (finishWarmUp) { finishWarmUp(); finishWarmUp = null; }
}

$('sound-label').textContent = `M: sound ${sound.on ? 'on' : 'off'}`;
newRun(false);
finishWarmUp = world.warmUp(camera);
requestAnimationFrame(frame);
