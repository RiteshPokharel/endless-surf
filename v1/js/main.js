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

// Screen effects: glow, then a last pass for speed blur and color

const composer = new THREE.EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new THREE.RenderPass(scene, camera));
const bloom = new THREE.UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.55, 0.9);
composer.addPass(bloom);
const finish = new THREE.ShaderPass({
  uniforms: {
    tDiffuse: { value: null }, uRush: { value: 0 }, uDangerLevel: { value: 0 }, uFlash: { value: 0 }, uSeed: { value: 0 },
    uDanger: shared.uDanger, uHot: shared.uHot,
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uRush, uDangerLevel, uFlash, uSeed;
    uniform vec3 uDanger, uHot;
    varying vec2 vUv;
    void main() {
      vec2 out1 = vUv - 0.5;
      float r = dot(out1, out1);
      vec3 c = vec3(0.0);
      for (int i = 0; i < 6; i++) {
        float k = float(i) / 5.0 * uRush * 0.075 * r * 2.0;
        vec2 uv = vUv - out1 * k;
        c.r += texture2D(tDiffuse, uv - out1 * uRush * 0.006 * r * 2.0).r;
        c.g += texture2D(tDiffuse, uv).g;
        c.b += texture2D(tDiffuse, uv + out1 * uRush * 0.006 * r * 2.0).b;
      }
      c /= 6.0;
      c *= 1.0 - r * 0.75;
      c += uDanger * uDangerLevel * (smoothstep(0.35, 0.0, vUv.y) * 0.5 + r * 0.35);
      c += uHot * uFlash * (0.015 + r * 0.16);
      c = 1.0 - exp(-c * 1.25);
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c += (fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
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
let best = Number(store.get('best', 0));
let deadFor = 0;
let slowmo = 0;
let shake = 0;
let flash = 0;
let punch = 0;
let hintPiece = null;
let hintFor = 0;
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

function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.remove('show');
  void el.offsetWidth; // restarts the animation
  el.classList.add('show');
}

const events = {
  orb(orb, chain) {
    world.takeOrb(run.player.piece, orb);
    rider.sparks.burst(9, orb.pos, run.player.vel, 0.75, 5, WORLD_UP, rider.line.clone().multiplyScalar(1.8), 0.4);
    if (state === 'play') sound.orb(chain);
  },
  ring() {
    punch = 1;
    rider.spin += Math.PI * 2 * (run.player.steer < 0 ? 1 : -1);
    if (state === 'play') sound.whoosh(0.3);
  },
  pad() {
    punch = 1;
    flash = 0.5;
    if (state === 'play') sound.whoosh(1);
  },
  driftBoost(charge) {
    punch = charge;
    flash = charge * 0.4;
    if (state !== 'play') return;
    sound.whoosh(charge);
    if (charge > 0.95) toast('Full drift');
  },
  land(quality, degrees, air) {
    const { player } = run;
    if (air < 0.15) return;
    world.ripple(player.pos);
    rider.squash = clamp(degrees / 26, 0.35, 1);
    rider.sparks.burst(quality === 'perfect' ? 60 : 26, player.pos, player.vel, 0.7, 9, player.loc.n, rider.line.clone().multiplyScalar(2), 0.55);
    shake = Math.max(shake, clamp(degrees / 45, 0.1, 0.9));
    if (quality === 'perfect') { flash = 0.8; punch = 1; slowmo = 0.2; }
    if (state !== 'play') return;
    sound.land(quality);
    if (quality === 'perfect') toast('Perfect landing');
  },
  fall(reason) {
    if (state !== 'play') return;
    const { player } = run;
    const score = Math.floor(player.far);
    const record = score > best;
    if (record) { best = score; store.set('best', best); }
    store.set('runs', Number(store.get('runs', 0)) + 1);
    const why = {
      edge: 'You slid off an open edge. Pink edges have no rail, so steer away from them.',
      gap: 'You missed the next ramp. Keep W held to fly further.',
      crumble: 'The track fell away under you. Stay fast so it can\'t catch up.',
    }[reason];
    say(`${metres(score)}<br>metres`, record ? `New best! ${why}` : `Your best is ${metres(best)} m. ${why}`, 'Press W to go again');
    sound.fall();
    deadFor = 0;
    setState('over');
  },
};

function newRun(playing) {
  if (run) run.track.clear();
  run = new Run((Math.random() * 2 ** 32) >>> 0, events, (p) => world.addPiece(p), (p) => world.removePiece(p));
  rider.trail.clear();
  hintPiece = null;
  $('hint').classList.remove('show');
  deadFor = 0;
  leftover = 0;
  view.pos.copy(run.player.pos);
  view.forward.copy(run.player.loc.T);
  view.up.copy(WORLD_UP);
  if (playing) {
    $('hud-best').textContent = best ? `Best ${metres(best)} m` : '';
    setState('play');
  }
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
  say('Paused', 'The track will wait for you.', 'Press W to keep going');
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
  if (e.code === 'KeyR' && (state === 'play' || state === 'over')) { sound.start(); return newRun(true); }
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

// Camera

const view = {
  pos: new THREE.Vector3(), forward: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0),
  goal: new THREE.Vector3(), look: new THREE.Vector3(), air: 0, roll: 0,
};

function moveCamera(dt) {
  const { player } = run;
  const { loc: g, piece } = player;
  const fast = clamp((player.speed - 35) / 60, 0, 1);

  if (!player.dead) {
    const ahead = piece.T[Math.min(piece.n, (g.where < 0 ? 0 : g.i) + 7)];
    view.goal.copy(player.vel).normalize().multiplyScalar(0.55).addScaledVector(ahead, 0.45).normalize();
    view.forward.lerp(view.goal, damp(player.grounded ? 7 : 4.5, dt)).normalize();
    view.goal.copy(WORLD_UP);
    if (player.grounded) view.goal.lerp(g.n, 0.42);
    view.up.lerp(view.goal, damp(5, dt)).normalize();
    view.air += ((player.grounded ? 0 : 1) - view.air) * damp(3.5, dt);
  }
  view.roll += (player.steer * (player.drifting ? 0.11 : 0.055) - view.roll) * damp(6, dt);

  if (!player.dead) {
    camera.position.copy(view.pos)
      .addScaledVector(view.forward, -(lerp(6.6, 8.6, fast) + view.air * 1.6))
      .addScaledVector(view.up, lerp(3.0, 3.3, fast) + view.air * 1.5);
    const wobble = calm ? 0 : shake * shake * 0.7 + fast * fast * 0.025;
    camera.position.x += (Math.random() - 0.5) * wobble;
    camera.position.y += (Math.random() - 0.5) * wobble;
    view.look.copy(view.pos).addScaledVector(view.forward, 15).addScaledVector(view.up, 0.9 - view.air * 0.8);
  } else {
    view.look.lerp(view.pos, damp(3, dt)); // watch the rider fall
  }
  camera.up.copy(view.up).applyAxisAngle(view.forward, view.roll);
  camera.lookAt(view.look);
  camera.fov = lerp(68, calm ? 78 : 92, fast) + (calm ? 0 : punch * 6);
  camera.updateProjectionMatrix();
}

// On-screen numbers

const pips = [...document.querySelectorAll('#flow i')];
function updateHud(dt) {
  const { player } = run;
  $('distance-value').textContent = metres(player.far);
  $('speed-value').textContent = Math.round(player.speed * 3.6);
  // The number gets bolder the faster you go
  $('speed-value').style.fontWeight = Math.round(lerp(200, 900, clamp((player.speed - 30) / 60, 0, 1)));
  pips.forEach((pip, i) => pip.style.setProperty('--fill', `${clamp(player.flow - i, 0, 1) * 100}%`));

  // Tips on the first few runs, as each new thing comes up
  if (Number(store.get('runs', 0)) < 4 && player.piece !== hintPiece) {
    hintPiece = player.piece;
    if (hintPiece.start < 1100 && hintPiece.hint) {
      $('hint').textContent = hintPiece.hint;
      $('hint').classList.add('show');
      hintFor = 3.6;
    }
  }
  if (hintFor > 0 && (hintFor -= dt) <= 0) $('hint').classList.remove('show');
}

// Main loop. Movement runs in fixed small steps so it feels the same on every screen.

const TICK = 1 / 120;
let leftover = 0;
let lastTime = performance.now();
let slowFrames = 0;
let frames = 0;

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

  slowmo = Math.max(0, slowmo - real);
  const dt = real * (slowmo > 0 && !calm ? 0.45 : 1);
  leftover += dt;
  while (leftover >= TICK) {
    run.step(TICK, state === 'play' ? keys : autopilot(run.player));
    leftover -= TICK;
  }
  if (run.player.dead) {
    deadFor += dt;
    if (state === 'menu' && deadFor > 1) newRun(false);
  }

  const { player } = run;
  view.pos.lerpVectors(player.prev, player.pos, leftover / TICK).addScaledVector(player.loc.U, player.lift);
  shake = Math.max(0, shake - dt * 2.6);
  flash = Math.max(0, flash - dt * 2.5);
  punch = Math.max(0, punch - dt * 1.8);

  rider.update(dt, player, view.pos);
  moveCamera(dt);
  world.update(dt, camera, run, player.vel, player.speed);
  if (state === 'play') updateHud(dt);
  sound.update(state === 'play', player.speed, player.grounded, player.drift, player.flow);

  const fast = clamp((player.speed - 45) / 55, 0, 1);
  const { uniforms } = finish;
  uniforms.uRush.value = calm ? 0 : fast + punch * 0.5;
  uniforms.uFlash.value = flash;
  uniforms.uSeed.value = (now % 1000) / 10;
  uniforms.uDangerLevel.value = state === 'play' ? clamp(1 - (player.D - run.front) / 70, 0, 1) : 0;
  composer.render();
}

$('sound-label').textContent = `M: sound ${sound.on ? 'on' : 'off'}`;
newRun(false);
requestAnimationFrame(frame);
