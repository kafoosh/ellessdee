import { VERT, WORLD, SHOW } from './shaders.js';
import { EFFECTS, WORLDS } from './worlds.js';

const $ = id => document.getElementById(id);
const canvas = $('view'), video = $('cam');
const COME_UP = 25;      // seconds from nearly normal to full strength
const DRIFT_EVERY = 35;  // seconds in a world before drifting on
const GRID_W = 24, GRID_H = 48;

/* ---------- graphics ---------- */
const gl = canvas.getContext('webgl2', { alpha:false, antialias:false, powerPreference:'high-performance' });
if (!gl) {
  $('message').textContent = 'This browser can\'t draw the effect (it needs WebGL 2). Try an up-to-date Safari or Chrome.';
  $('enter').hidden = true;
  throw new Error('WebGL2 unavailable');
}

function program(frag) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'a');
  gl.linkProgram(p);
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const { name } = gl.getActiveUniform(p, i);
    u[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}
function texture() {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  return t;
}
const world = program(WORLD), show = program(SHOW);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

const srcTex = texture(), pushTex = texture();
const push = new Float32Array(GRID_W * GRID_H * 2);
// Half-float buffers stop long trails leaving stuck 8-bit ghosts.
const deep = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
let frames = [0, 1].map(() => ({ tex: texture(), fb: gl.createFramebuffer() }));
let W = 0, H = 0, quality = 1, twin = false;

function resize() {
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  if (!cw || !ch) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
  let w = cw, h = ch;
  if (twin) { if (cw > ch) w /= 2; else h /= 2; }
  const k = Math.min(dpr, Math.sqrt(1e6 / (w * h))) * quality;
  W = Math.max(2, Math.round(w * k)); H = Math.max(2, Math.round(h * k));
  for (const f of frames) {
    gl.bindTexture(gl.TEXTURE_2D, f.tex);
    if (deep) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.tex, 0);
  }
}
new ResizeObserver(resize).observe(canvas);
resize();
canvas.addEventListener('webglcontextlost', e => e.preventDefault());
canvas.addEventListener('webglcontextrestored', () => location.reload());

// Before the camera opens, the world being distorted is this poster.
let srcAspect = 1;
function upload(source, w, h) {
  gl.bindTexture(gl.TEXTURE_2D, srcTex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  srcAspect = w / h;
}
function poster() {
  const c = document.createElement('canvas'), wide = innerWidth > innerHeight;
  c.width = wide ? 1600 : 800; c.height = wide ? 800 : 1600;
  const x = c.getContext('2d'), cx = wide ? 440 : 400, cy = wide ? 400 : 560;
  const bands = ['#2a0a12', '#a81f3a', '#ff6a2b', '#ffc04d', '#7fd1b0'];
  for (let i = 22; i >= 0; i--) {
    x.fillStyle = bands[i % bands.length];
    x.beginPath(); x.ellipse(cx, cy, 230 + i * 62, 300 + i * 62, 0, 0, 7); x.fill();
  }
  x.fillStyle = '#ffe9c9'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '900 215px ui-rounded,"SF Pro Rounded","Arial Black",sans-serif';
  ['ell', 'ess', 'dee'].forEach((s, i) => x.fillText(s, cx, cy + (i - 1) * 165));
  upload(c, c.width, c.height);
}
poster();
addEventListener('resize', () => { if (!running) poster(); });

/* ---------- state ---------- */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let running = false, facing = 'environment', mirror = 1;
let index = 0, drifting = true, sinceChange = 0, entered = 0;
let level = calm ? .3 : .7;
$('level').value = level;
const now = Object.fromEntries(EFFECTS.map(e => [e, WORLDS[0][e] || 0]));
const ripples = Array.from({ length: 4 }, () => [0, 0, -1]);
let nextRipple = 0;
const slosh = { x:0, y:0, vx:0, vy:0 };

function goTo(i) {
  index = (i + WORLDS.length) % WORLDS.length;
  sinceChange = 0;
  $('name').textContent = WORLDS[index].name;
}
goTo(0);

/* ---------- frame ---------- */
let last = performance.now(), t = 0, slow = 0, lastVideoTime = -1;
function frame(ms) {
  requestAnimationFrame(frame);
  const real = (ms - last) / 1000, dt = Math.min(Math.max(real, 0), .1);
  last = ms; t += dt * (calm ? .5 : 1);
  if (!W || gl.isContextLost()) return;

  // If the phone can't keep up, draw fewer pixels.
  if (real > 0 && real < .25) slow += ((real > .026 ? 1 : 0) - slow) * .02;
  if (slow > .6 && quality > .45) { quality *= .8; slow = 0; resize(); }

  if (running) {
    entered += dt; sinceChange += dt;
    if (drifting && sinceChange > DRIFT_EVERY) goTo(index + 1);
    if (video.readyState >= 2 && video.videoWidth && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      upload(video, video.videoWidth, video.videoHeight);
    }
  }
  const rise = Math.min(entered / COME_UP, 1);
  const amt = running ? level * (.15 + .85 * rise * rise * (3 - 2 * rise)) : (calm ? .15 : .4);
  const ease = 1 - Math.exp(-dt / 2.5);
  for (const e of EFFECTS) now[e] += ((WORLDS[index][e] || 0) - now[e]) * ease;

  for (const [p, v] of [['x', 'vx'], ['y', 'vy']]) {
    slosh[v] += (-slosh[p] * 14 - slosh[v] * 3) * dt;
    slosh[p] = Math.max(-.6, Math.min(.6, slosh[p] + slosh[v] * dt));
  }
  const relax = Math.exp(-dt / 3);
  for (let i = 0; i < push.length; i++) push[i] *= relax;
  gl.bindTexture(gl.TEXTURE_2D, pushTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, GRID_W, GRID_H, 0, gl.RG, gl.FLOAT, push);
  for (const r of ripples) if (r[2] >= 0 && (r[2] += dt) > 5) r[2] = -1;

  const [from, to] = frames, u = world.u, small = Math.min(W, H);
  gl.useProgram(world.p);
  gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
  gl.viewport(0, 0, W, H);
  [[srcTex, u.src], [from.tex, u.prev], [pushTex, u.push]].forEach(([tex, loc], i) => {
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, i);
  });
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform2f(u.half_, W / small, H / small);
  gl.uniform2f(u.slosh, slosh.x, slosh.y);
  gl.uniform1f(u.srcAspect, srcAspect);
  gl.uniform1f(u.mirror, running ? mirror : 1);
  gl.uniform1f(u.t, t); gl.uniform1f(u.dt, dt); gl.uniform1f(u.amt, amt);
  gl.uniform3fv(u.rip, ripples.flat());
  // Geometry-replacing effects should be whole, not half-applied, at normal strength.
  for (const e of EFFECTS) {
    const whole = e === 'fold' || e === 'tunnel' || e === 'cells';
    gl.uniform1f(u[e], now[e] * (whole ? Math.min(1, amt * 1.6) : amt));
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.useProgram(show.p);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, to.tex);
  gl.uniform1i(show.u.img, 0);
  const cw = canvas.width, ch = canvas.height;
  if (!twin) {
    gl.uniform2f(show.u.shift, 0, 0);
    gl.viewport(0, 0, cw, ch); gl.drawArrays(gl.TRIANGLES, 0, 3);
  } else {
    // One view per eye along the long side, centred about 63mm apart
    // (a phone's CSS pixel is close to 1/160 inch).
    const wide = cw > ch, eye = Math.max(canvas.clientWidth, canvas.clientHeight) / 2;
    const s = Math.max(0, eye - 397) / 2 / eye;
    const w = wide ? cw / 2 : cw, h = wide ? ch : ch / 2;
    for (const i of [0, 1]) {
      const d = i ? s : -s;
      gl.uniform2f(show.u.shift, wide ? d : 0, wide ? 0 : d);
      gl.viewport(wide ? i * w : 0, wide ? 0 : i * h, w, h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
  frames = [to, from];
}
requestAnimationFrame(frame);

/* ---------- camera, motion, screen ---------- */
async function openCamera(want) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error(), { name: isSecureContext ? 'NoCameraApi' : 'Insecure' });
  }
  video.srcObject?.getTracks().forEach(track => track.stop());
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: want }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
  });
  video.srcObject = stream;
  await video.play();
  facing = want;
  const actual = stream.getVideoTracks()[0].getSettings().facingMode || want;
  mirror = actual === 'user' ? -1 : 1;
  lastVideoTime = -1;
}
const PROBLEMS = {
  NotAllowedError: 'The camera is blocked. Allow it for this site in your browser settings, then try again.',
  NotFoundError: 'No camera found on this device.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
  Insecure: 'The camera only works over a secure link. Open this page with https://.',
  NoCameraApi: 'This browser won\'t share the camera. Open the page in Safari or Chrome.',
};
const explain = e => PROBLEMS[e.name] || 'The camera didn\'t start. Try again.';

function onMotion(e) {
  const r = e.rotationRate;
  if (!running || !r) return;
  const k = .0022;
  const a = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180;
  // Per spec, rotationRate is alpha = x axis, beta = y axis, in degrees/second.
  const yaw = r.beta || 0, pitch = r.alpha || 0;
  slosh.vx += (yaw * Math.cos(a) + pitch * Math.sin(a)) * k;
  slosh.vy += (yaw * Math.sin(a) - pitch * Math.cos(a)) * k;
}

let wake = null;
async function keepAwake() {
  try { wake = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
}

$('enter').onclick = async () => {
  const button = $('enter');
  button.disabled = true;
  button.textContent = 'Opening…';
  // iOS only grants motion while handling the tap, so ask before awaiting anything.
  const motion = window.DeviceMotionEvent?.requestPermission?.().catch(() => {});
  try {
    await motion;
    await openCamera(facing);
    addEventListener('devicemotion', onMotion);
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    keepAwake();
    running = true; entered = 0;
    goTo(0);
    $('intro').hidden = true;
    $('controls').hidden = false;
    reveal();
  } catch (e) {
    $('message').textContent = explain(e);
  }
  button.disabled = false;
  button.textContent = 'Open the camera';
};

function leave(message) {
  running = false;
  video.srcObject?.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  removeEventListener('devicemotion', onMotion);
  wake?.release().catch(() => {}); wake = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (twin) $('twin').click();
  $('controls').hidden = true;
  $('hint').classList.add('away');
  $('intro').hidden = false;
  $('message').textContent = message || 'Back to normal. Give your eyes a minute.';
  goTo(0);
  poster();
}

document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !running) return;
  keepAwake();
  try {
    if (video.srcObject?.getVideoTracks()[0]?.readyState === 'live') await video.play();
    else await openCamera(facing);
  } catch (e) { leave(explain(e)); }
});

/* ---------- controls ---------- */
let hideTimer, hintTimer, tucked = false; // tucked: hidden until a long press, not just faded
function reveal() {
  tucked = false;
  $('hint').classList.add('away');
  $('controls').classList.remove('away');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => $('controls').classList.add('away'), 4000);
}
for (const e of ['pointerdown', 'input', 'focusin']) $('controls').addEventListener(e, reveal);
addEventListener('keydown', () => { if (running) reveal(); });

$('hide').onclick = () => {
  tucked = true;
  clearTimeout(hideTimer);
  $('controls').classList.add('away');
  $('hint').textContent = 'Press and hold to bring the controls back';
  $('hint').classList.remove('away');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => $('hint').classList.add('away'), 3500);
};

function setDrift(on) { drifting = on; sinceChange = 0; $('drift').setAttribute('aria-pressed', on); }
$('prev').onclick = () => { setDrift(false); goTo(index - 1); };
$('next').onclick = () => { setDrift(false); goTo(index + 1); };
$('drift').onclick = () => setDrift(!drifting);
$('level').oninput = e => { level = +e.target.value; entered = COME_UP; };
$('twin').onclick = () => { twin = !twin; $('twin').setAttribute('aria-pressed', twin); resize(); };
$('leave').onclick = () => leave();
$('flip').onclick = async () => {
  const before = facing;
  $('flip').disabled = true;
  try { await openCamera(before === 'user' ? 'environment' : 'user'); }
  catch { try { await openCamera(before); } catch (e) { leave(explain(e)); } }
  $('flip').disabled = false;
  // Left while the camera was still switching: don't leave it on.
  if (!running) { video.srcObject?.getTracks().forEach(track => track.stop()); video.srcObject = null; }
};

/* ---------- touch: tap for ripples, drag to smear, hold for controls ---------- */
function place(e) {
  let u = e.clientX / canvas.clientWidth, v = 1 - e.clientY / canvas.clientHeight;
  if (twin) { if (canvas.clientWidth > canvas.clientHeight) u = u * 2 % 1; else v = v * 2 % 1; }
  const small = Math.min(W, H);
  return { u, v, hx: W / small, hy: H / small };
}
const fingers = new Map();
let holdTimer;
canvas.addEventListener('pointerdown', e => {
  const p = place(e);
  fingers.set(e.pointerId, { ...p, moved: 0 });
  canvas.setPointerCapture(e.pointerId);
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => {
    const f = fingers.get(e.pointerId);
    if (running && f && f.moved < .08) { f.moved = 1; reveal(); }
  }, 700);
});
canvas.addEventListener('pointermove', e => {
  const old = fingers.get(e.pointerId);
  if (!old) return;
  const p = place(e), dx = (p.u - old.u) * 2 * p.hx, dy = (p.v - old.v) * 2 * p.hy;
  const moved = old.moved + Math.hypot(dx, dy);
  fingers.set(e.pointerId, { ...p, moved });
  if (Math.hypot(dx, dy) > .8) return; // crossed from one eye to the other
  for (let j = 0; j < GRID_H; j++) for (let i = 0; i < GRID_W; i++) {
    const x = ((i + .5) / GRID_W - p.u) * 2 * p.hx, y = ((j + .5) / GRID_H - p.v) * 2 * p.hy;
    const w = Math.exp(-(x * x + y * y) * 7), k = (j * GRID_W + i) * 2;
    push[k] = Math.max(-1, Math.min(1, push[k] + dx * w));
    push[k + 1] = Math.max(-1, Math.min(1, push[k + 1] + dy * w));
  }
});
canvas.addEventListener('pointerup', e => {
  const f = fingers.get(e.pointerId);
  fingers.delete(e.pointerId);
  clearTimeout(holdTimer);
  if (!f || f.moved > .08) return;
  ripples[nextRipple++ % 4] = [(f.u * 2 - 1) * f.hx, (f.v * 2 - 1) * f.hy, 0];
  if (running && !tucked) reveal();
});
canvas.addEventListener('pointercancel', e => fingers.delete(e.pointerId));
canvas.addEventListener('contextmenu', e => e.preventDefault());
