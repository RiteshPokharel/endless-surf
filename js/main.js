// Ties it all together: keys, camera, screen effects, menus and the main loop.

const $ = (id) => document.getElementById(id);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Fingers or keys? Starts with a guess, then follows whatever you last used.
let input = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
function useInput(kind) {
  input = kind;
  document.body.dataset.input = kind;
}
useInput(input);
const phone = input === 'touch'; // gets lighter graphics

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

const composer = new THREE.EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: phone ? 2 : 4 }));
composer.addPass(new THREE.RenderPass(scene, camera));
const bloom = new THREE.UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.55, 0.9);
composer.addPass(bloom);
const finish = new THREE.ShaderPass({
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uRush: { value: 0 }, uGlow: { value: 0 }, uFade: { value: 0 },
    uExposure: { value: 1.25 }, uWater: { value: 0 }, uVeil: { value: 0 },
    uTint: { value: new THREE.Color() }, uCloud: { value: new THREE.Color() },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uRush, uGlow, uFade, uExposure, uWater, uVeil;
    uniform vec3 uTint, uCloud;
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
      c = mix(c, uCloud, uVeil); // inside a cloud
      c *= 1.0 - r * 0.6;
      c += uTint * uGlow * (0.02 + r * 0.25);
      c = 1.0 - exp(-c * uExposure);
      c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.22), 0.0); // richer colors
      c = mix(c, 1.0 - exp(-uTint * uExposure * 0.8), uFade);
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 60.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
      gl_FragColor = vec4(c, 1.0);
    }
  `,
});
composer.addPass(finish);

let quality = Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2);
function resize() {
  const w = $('view').clientWidth || 1;
  const h = $('view').clientHeight || 1;
  renderer.setPixelRatio(quality);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(quality);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe($('view')); // also catches a phone being turned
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
let wasAbove = false;
let settling = 0;   // the light changes faster just after going through the clouds
const drift = { lines: new THREE.Vector3(), motes: new THREE.Vector3() };
const keys = { go: false, left: false, right: false, brake: false };
const metres = (d) => Math.floor(d).toLocaleString('en-US');

function setState(next) {
  state = next;
  document.body.dataset.state = next;
}

function say(headline, detail, prompt, touchPrompt) {
  $('headline').innerHTML = headline;
  $('detail').textContent = detail;
  $('prompt').querySelector('.on-keys').textContent = prompt;
  $('prompt').querySelector('.on-touch').textContent = touchPrompt;
}

function saveBest() {
  if (state === 'menu' || !run || run.player.far <= best) return;
  best = Math.floor(run.player.far);
  store.set('longest', best);
}

// Tips, once per run, until you've seen each one three times
const TIPS = {
  steer: 'Lean up the walls with A and D',
  drift: 'Hold S while turning to drift, then let go',
  boost: 'Ride over the >>> to go faster',
};
const TOUCH_TIPS = {
  steer: 'Hold the left or right side to lean up the walls',
  drift: 'While turning, hold your other thumb too, then let go',
};
const tipsSeen = new Set();
let tipFor = 0;
function tip(name) {
  const times = Number(store.get(`tip-${name}`, 0));
  if (state !== 'play' || lesson > 0 || tipsSeen.has(name) || times >= 3) return;
  tipsSeen.add(name);
  store.set(`tip-${name}`, times + 1);
  $('hint').textContent = (input === 'touch' && TOUCH_TIPS[name]) || TIPS[name];
  $('hint').classList.add('show');
  tipFor = 4.5;
}

// The first jump ever slows right down to show you how to flip. This browser
// remembers that, so you only get it once.
let taught = Boolean(store.get('taught-flip', ''));
let lesson = 0; // seconds it still waits for you
function teachFlip() {
  if (state !== 'play' || taught) return;
  taught = true;
  store.set('taught-flip', 'yes');
  lesson = 4;
  $('hint').classList.remove('show');
  $('lesson').classList.add('show');
}
function endLesson(done = false) {
  if (lesson <= 0) return;
  lesson = 0;
  $('lesson').classList.toggle('done', done);
  setTimeout(() => $('lesson').classList.remove('show'), done ? 600 : 0);
}

// Arriving somewhere new: its name, its song, and its colors fade in
function enterWorld(count, now = false) {
  here = count;
  const place = worldAt(count);
  document.body.dataset.tone = place.light ? 'light' : 'dark';
  const { style } = document.documentElement;
  for (const name of ['line', 'hot']) style.setProperty(`--${name}`, place.colors[name]);
  style.setProperty('--night', place.light ? place.colors.glass : place.colors.top);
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
  launch(kind) {
    if (kind !== 'hop' && kind !== 'step') teachFlip();
    if (kind !== 'launch' && kind !== 'glide') return;
    const { player } = run;
    glow = Math.max(glow, 0.45);
    rider.sparks.burst(50, player.pos, player.vel, 0.5, 11, WORLD_UP, rider.tint, 0.8);
    if (state === 'play') sound.launch();
  },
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
    shake = Math.max(shake, clamp(degrees / 60 + air * 0.12, 0.05, 0.55));
    if (air > 1.6) rider.sparks.burst(60, player.pos, player.vel, 0.6, 13, player.loc.n, tint(1.8), 0.8);
    if (quality === 'perfect') glow = Math.max(glow, 0.5);
    if (state !== 'play') return;
    sound.land(landing);
    if (turns) { sound.trick(turns); glow = 0.8; }
  },
  booster() {
    const { player } = run;
    glow = Math.max(glow, 0.8);
    shake = Math.max(shake, 0.3);
    rider.sparks.burst(30, player.pos, player.vel, 0.55, 9, player.loc.n, shared.uBoost.value.clone().multiplyScalar(1.8), 0.6);
    if (state === 'play') sound.booster();
  },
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
    const why = reason === 'edge' ? 'You slid off an open edge. Dashed edges have no rail.' : 'You missed the next ramp.';
    const record = run.player.far > best;
    saveBest();
    say(`${metres(run.player.far)}<br>metres`, record ? `New best! ${why}` : `Your best is ${metres(best)} m. ${why}`, 'Press W to go again', 'Tap to go again');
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
  endLesson();
  if (playing) setState('play');
  enterWorld(first, true);
  snapCamera();
  fade = 1; // open up softly
  world.above = wasAbove = false;
}

// Full screen. Leaving it with Esc pauses the game too.

let leaving = false;
function fullScreen() {
  leaving = Boolean(document.fullscreenElement);
  const asked = leaving ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
  if (asked) asked.catch(() => {}); // some browsers say no, that's fine
}
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && !leaving) pause();
  leaving = false;
});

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
  say('Paused', `${metres(run.player.far)} m so far. Your longest is ${metres(best)} m.`, 'Press W to keep going, R to start over', 'Tap to keep going');
  sound.pause();
  dropFingers();
  setState('paused');
}

function showSound() {
  $('sound-label').textContent = `M: sound ${sound.on ? 'on' : 'off'}`;
  $('mute').textContent = `Sound ${sound.on ? 'on' : 'off'}`;
}

// Start, go again, or pick up where you paused
function carryOn() {
  sound.start();
  if (state === 'menu' || (state === 'over' && deadFor > 0.35)) newRun(true);
  else if (state === 'paused') setState('play');
}

window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const name = KEYS[e.code];
  if (name) { useInput('keys'); e.preventDefault(); pressKey(name, true); }
  if (e.repeat) return;
  if (name === 'brake') endLesson(true);
  if (e.code === 'KeyF') return fullScreen();
  if (e.code === 'KeyM') { sound.toggle(); showSound(); }
  if (e.code === 'Escape' || e.code === 'KeyP') return pause();
  if (e.code === 'KeyR' && state !== 'menu') { sound.start(); return newRun(true); }
  const pick = /^Digit([1-5])$/.exec(e.code);
  if (pick) { sound.start(); return newRun(true, Number(pick[1]) - 1); }
  if (name === 'go') carryOn();
});
window.addEventListener('keyup', (e) => { if (KEYS[e.code]) pressKey(KEYS[e.code], false); });
window.addEventListener('blur', () => {
  Object.keys(keys).forEach((name) => pressKey(name, false));
  pause();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('pagehide', saveBest);

// Touch. You always go. The first finger down steers toward its side, a second
// one drifts, and a quick tap (or that second finger) in the air flips.

const fingers = new Map(); // in the order they came down
const TAP = 230;           // milliseconds
let flipAsked = false;
const thumbs = { go: true, left: false, right: false, brake: false };

function dropFingers() {
  fingers.clear();
  flipAsked = false;
}

function askFlip() {
  if (run.player.grounded || run.player.dead) return;
  flipAsked = true;
  endLesson(true);
}

function readThumbs() {
  const { player } = run;
  const [lead] = fingers.values();
  thumbs.left = Boolean(lead && lead.left);
  thumbs.right = Boolean(lead && !lead.left);
  if (player.grounded || player.dead) {
    flipAsked = false;
    thumbs.brake = fingers.size > 1;
  } else {
    // A flip needs a fresh press a moment into the jump, so a tap waits for that
    thumbs.brake = flipAsked && !player.flipping && player.airTime > 0.1;
    if (player.flipping) flipAsked = false;
  }
  return thumbs;
}

window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') useInput('touch'); }, true);
$('view').addEventListener('touchstart', (e) => { if (state === 'play') e.preventDefault(); }, { passive: false });
$('view').addEventListener('pointerdown', (e) => {
  if (state !== 'play' || e.pointerType === 'mouse') return;
  const second = fingers.size > 0;
  fingers.set(e.pointerId, { left: e.clientX < window.innerWidth / 2, at: e.timeStamp, air: !run.player.grounded, used: second || lesson > 0 });
  if (second || lesson > 0) askFlip();
});
function liftFinger(e) {
  const finger = fingers.get(e.pointerId);
  if (!finger) return;
  fingers.delete(e.pointerId);
  if (e.type === 'pointerup' && finger.air && !finger.used && e.timeStamp - finger.at < TAP) askFlip();
}
window.addEventListener('pointerup', liftFinger);
window.addEventListener('pointercancel', liftFinger);

// Android can fill the screen and turn itself sideways. iPhones can't, there
// it takes adding the game to the home screen.
const installed = window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone;
const canTurn = phone && document.fullscreenEnabled && Boolean(screen.orientation && screen.orientation.lock);
async function fillScreen() {
  if (!canTurn || installed || document.fullscreenElement) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    if (!('upright' in document.body.dataset)) await screen.orientation.lock('landscape');
  } catch { /* some browsers say no, that's fine */ }
}

// These wait for a full tap, because browsers only allow sound after one
$('panel').addEventListener('click', (e) => {
  if (input !== 'touch' || e.target.closest('button')) return;
  fillScreen();
  carryOn();
});
$('pause').addEventListener('click', pause);
$('restart').addEventListener('click', () => { sound.start(); newRun(true); });
$('mute').addEventListener('click', () => { sound.toggle(); showSound(); });
$('full').addEventListener('click', fullScreen);
$('full').hidden = !document.fullscreenEnabled || Boolean(installed);
WORLDS.forEach((place, i) => {
  const button = document.createElement('button');
  button.textContent = place.name;
  button.addEventListener('click', () => { fillScreen(); sound.start(); newRun(true, i); });
  $('picks').append(button);
});

const upright = window.matchMedia('(orientation: portrait) and (max-width: 600px)');
upright.addEventListener('change', () => {
  if (upright.matches && input === 'touch' && !('upright' in document.body.dataset)) pause();
});
$('turn').addEventListener('click', fillScreen);
$('upright').addEventListener('click', (e) => {
  e.stopPropagation();
  document.body.dataset.upright = '';
});

// Camera

const view = {
  pos: new THREE.Vector3(), forward: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0),
  goal: new THREE.Vector3(), look: new THREE.Vector3(), air: 0, roll: 0, wide: 0, orbit: 0, rush: 0, peek: 0,
};

function snapCamera() {
  view.pos.copy(run.player.pos);
  view.forward.copy(run.player.loc.T);
  view.up.copy(WORLD_UP);
  view.wide = view.orbit = view.air = view.roll = view.peek = 0;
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
    const wide = big || (piece.type === 'crest' ? 0.45 : 0); // and above the clouds
    view.wide += (wide - view.wide) * damp(big ? 0.9 : 1.2, dt);
    let swing = state === 'menu' ? Math.sin(run.time * 0.16) * 0.55 : big * 0.3;
    const circling = piece.landmark === 'twister' ? Math.sign(piece.curve[piece.n >> 1]) : 0; // look at the storm you're riding around
    swing -= circling * 0.6;
    view.peek += (circling * 6 - view.peek) * damp(1.1, dt);
    view.orbit += (swing - view.orbit) * damp(big ? 0.7 : 1.8, dt);
  }
  // Lean into turns, and a little with the slope under you
  const bank = player.grounded ? player.loc.n.dot(player.loc.R) * 0.12 : 0;
  view.roll += (player.steer * (player.drifting ? 0.16 : 0.09) + bank - view.roll) * damp(4.5, dt);

  if (!player.dead) {
    view.goal.copy(view.forward).applyAxisAngle(WORLD_UP, calm ? 0 : view.orbit);
    camera.position.copy(view.pos)
      .addScaledVector(view.goal, -(lerp(6.2, 7.6, fast) + view.air * 1.4 + view.wide * 4.5))
      .addScaledVector(view.up, lerp(2.5, 2.8, fast) + view.air * 1.4 + view.wide * 1.4);
    const wobble = calm ? 0 : shake * shake * 0.6;
    camera.position.x += (Math.random() - 0.5) * wobble;
    camera.position.y += (Math.random() - 0.5) * wobble;
    view.look.copy(view.pos).addScaledVector(view.forward, 15).addScaledVector(player.loc.R, view.peek).addScaledVector(view.up, 0.9 - view.air * 0.6);
  } else {
    view.look.lerp(view.pos, damp(2.5, dt)); // watch the rider fall
  }
  camera.up.copy(view.up).applyAxisAngle(view.forward, view.roll);
  camera.lookAt(view.look);
  view.rush += (player.rush() - view.rush) * damp(player.rush() > view.rush ? 7 : 2.2, dt);
  camera.fov = lerp(66, calm ? 74 : 86, fast) + (calm ? 0 : glow * 3 + view.rush * 11);
  // Held upright the view is very narrow, so open it up
  if (camera.aspect < 1) camera.fov = Math.min(100, camera.fov * lerp(1.35, 1, camera.aspect));
  camera.updateProjectionMatrix();
}

// Main loop. Movement runs in fixed small steps so it feels the same on every screen.

const TICK = 1 / 120;
let leftover = 0;
let lastTime = performance.now();
let slowFrames = 0;
let verySlowFrames = 0;
let frames = 0;
let finishWarmUp = null;

function frame(now) {
  requestAnimationFrame(frame);
  const real = clamp((now - lastTime) / 1000, 0, 0.05);
  // Drop the resolution a little on computers that can't keep up
  if (now - lastTime > 21 && now - lastTime < 200) slowFrames++;
  if (now - lastTime > 37 && now - lastTime < 200) verySlowFrames++;
  lastTime = now;
  if (++frames === 90) {
    // iPhones saving battery are held at 30 frames a second, and a blurrier
    // picture won't change that. So phones only go below 1 when really slow.
    const least = phone && verySlowFrames <= 45 ? 1 : 0.75;
    if (slowFrames > 45 && quality > least) { quality = Math.max(least, quality - 0.25); resize(); }
    frames = slowFrames = verySlowFrames = 0;
  }

  if (state === 'paused') { composer.render(); return; }

  const { player } = run;
  // Time slows down a little at the top of a big jump, so you hang there
  const floating = !calm && !player.grounded && !player.dead && player.arc && player.arc.big;
  const slow = lesson > 0 ? 0.16 : floating ? lerp(1, 0.74, 1 - clamp(Math.abs(player.vel.y) / 20, 0, 1)) : 1;
  pace += (slow - pace) * damp(lesson > 0 ? 8 : 4, real);
  if (lesson > 0 && ((lesson -= real) <= 0 || player.dead)) { lesson = 1e-9; endLesson(); }
  const dt = real * pace;
  leftover += dt;
  while (leftover >= TICK) {
    run.step(TICK, state !== 'play' ? autopilot(player) : input === 'touch' ? readThumbs() : keys);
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
  if (world.above !== wasAbove) { // through the clouds, or the top of the sea
    wasAbove = world.above;
    settling = 1.2;
    if (state === 'play') sound.burst(shared.uSea.value > 0.5);
  }
  settling = Math.max(0, settling - dt);
  blendLook(here, damp(settling ? 5 : 1.5, dt), world.above);
  for (const kind of ['lines', 'motes']) drift[kind].lerp(_v.fromArray(place.drift[kind]), damp(1, dt));
  shared.uBeat.value = sound.beat(now / 1000);

  // Soft lightning, never more than one glow every few seconds
  shared.uFlash.value *= 1 - damp(3.2, dt);
  if (place.look.storm && (storm -= dt) < 0) {
    storm = 5 + Math.random() * 5;
    if (!calm) {
      shared.uFlash.value = 0.6 + Math.random() * 0.4;
      world.bolt.strike(player, camera);
    }
    if (state === 'play') sound.thunder();
  }

  rider.update(dt, player, view.pos);
  moveCamera(dt);
  world.update(dt, camera, run, drift, place);
  sound.update(state === 'play', player, player.dead ? 1 : 0, world.above);
  sound.prepare();

  if (state === 'play') {
    if (run.time > 1.5) tip('steer');
    if (player.piece.pads.length && player.grounded && tipFor <= 0) tip('boost');
    if (player.energy > 0.35 && player.grounded && tipFor <= 0) tip('drift');
    if (tipFor > 0 && (tipFor -= dt) <= 0) $('hint').classList.remove('show');
  }

  const { uniforms } = finish;
  uniforms.uTime.value = shared.uTime.value;
  uniforms.uRush.value = calm ? 0 : clamp((player.speed - 48) / 50, 0, 1) + glow * 0.3 + view.rush * 0.8;
  uniforms.uGlow.value = glow;
  uniforms.uFade.value = fade;
  uniforms.uExposure.value = shared.uExposure.value;
  uniforms.uWater.value = calm ? 0 : shared.uWater.value;
  uniforms.uTint.value.copy(shared.uHorizon.value).lerp(shared.uBoost.value, player.rush() * 0.6);
  uniforms.uVeil.value = world.veil;
  uniforms.uCloud.value.copy(shared.uMist.value).lerp(shared.uHorizon.value, 0.4);
  bloom.strength = shared.uBloom.value;
  composer.render();
  if (finishWarmUp) { finishWarmUp(); finishWarmUp = null; }
}

showSound();
newRun(false);
finishWarmUp = world.warmUp(camera);
requestAnimationFrame(frame);
