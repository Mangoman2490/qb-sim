import * as THREE from 'three';
import { buildWorld, makePlayer, animatePlayer, makeBall, yardToZ, HALF_W } from './world.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FORMATION, QB_DEPTH, OL_X, PLAYS, coachCall, routeWaypoints, fourthDownCall } from './plays.js';
import { initAudio, sfx, soundEnabled, setSound, setPaused } from './audio.js';
import { loadPlayerModels, makePlayer3D, SKIN_TONES } from './players3d.js';
import { loadPaddedModel, makePaddedPlayer, paddedReady } from './padded3d.js';
import { loadProModels, makeProPlayer, proReady, CATCH_T } from './pro3d.js';
import { ANALYST, rb2Share } from './league/data.js';

// dev: ?noibm works around headless Chrome stalling on ImageBitmap texture decodes (tests only)
if (/[?&]noibm/.test(location.search)) window.createImageBitmap = undefined;
// rigged players; fall back to the simple block players if the model can't load
let use3D = true;
try { await loadPlayerModels(); } catch (e) { console.warn('player models failed, using simple players', e); use3D = false; }
// padded player model (auto-rigged onto the same skeleton); 'classic' setting keeps the old mannequin
// 'pro' (default): rigged pro models with their own clips; 'padded': the older auto-rigged models; 'classic': the mannequin
const playerStyle = new URLSearchParams(location.search).get('model') || localStorage.getItem('qbsim_model') || 'pro';
const PRO_USE = ['qb', 'line', 'skill', 'mid']; // body types that use a pro model (all four); 'Players: Old' in the pause menu switches back to the padded models
if (use3D && (playerStyle === 'padded' || playerStyle === 'pro')) { try { await loadPaddedModel(); } catch (e) { console.warn('padded model failed, using classic players', e); } }
if (use3D && playerStyle === 'pro') { try { await loadProModels(PRO_USE); } catch (e) { console.warn('pro models failed, using padded players', e); } }
document.getElementById('loading')?.remove();

// each player's skin tone is picked once at random, then remembered
const skinStore = JSON.parse(localStorage.getItem('qbsim_skin') || '{}');
function skinFor(key) {
  if (skinStore[key] === undefined) { skinStore[key] = (Math.random() * SKIN_TONES.length) | 0; localStorage.setItem('qbsim_skin', JSON.stringify(skinStore)); }
  return SKIN_TONES[skinStore[key]];
}

// ---------------- config ----------------
const DIFF = {
  rookie: { name: 'Rookie',  react: 0.68, defSpeed: 0.88, sack: 5.2, cushion: 6.5, runAdj: 1.0, ballReact: 0.35, blitz: 0.14, blitzAdj: 0.35 },
  pro:    { name: 'Pro',     react: 0.55, defSpeed: 0.92, sack: 4.4, cushion: 5.5, runAdj: 0, ballReact: 0.25, blitz: 0.2, blitzAdj: 0 },
  allpro: { name: 'All-Pro', react: 0.42, defSpeed: 0.96, sack: 3.7, cushion: 4.6, runAdj: -0.7, ballReact: 0.15, blitz: 0.26, blitzAdj: -0.15 },
  legend: { name: 'Legend',  react: 0.3,  defSpeed: 1.0,  sack: 3.1, cushion: 3.8, runAdj: -1.4, ballReact: 0.08, blitz: 0.32, blitzAdj: -0.3 },
};
// QB ratings on a 1–10 scale (career upgrades will raise these)
const QB = { arm: 3, accuracy: 3, release: 3, vision: 3, mobility: 3, knowledge: 4, stamina: 3 };
// Stamina: the arm wears down as the game goes on (slower release, wobblier throws). High Stamina holds it off.
const staminaResist = () => (QB.stamina - 1) / 9 * 0.9;                       // 0.1 at Stamina 2 ... 0.9 at 10
const fatigue = () => GM && GM.Q ? Math.min(1, ((GM.q - 1) + (1 - GM.clock / GM.Q)) / 4) * (1 - staminaResist()) : 0;
const G = 10.7; // gravity, yd/s²
const OFF = { key: 'CAR', jersey: 0x0f7c8c, pants: 0xeeeeee, helmet: 0xf4f4f4, stripe: 0x0f7c8c };
const DEF = { key: 'OPP', jersey: 0x8b1e2d, pants: 0xf0e6d0, helmet: 0xc9a227, stripe: 0x8b1e2d };
const SPEED = { WR: 7.3, TE: 6.5, RB: 7.0 };

let difficulty = localStorage.getItem('qbsim_diff') || 'pro';
if (!DIFF[difficulty]) difficulty = 'pro';

// ---------------- renderer ----------------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
// graphics quality: High = real shadows + sharper image; Low = faster on older phones
let gfx = localStorage.getItem('qbsim_gfx') || 'high';
renderer.setPixelRatio(Math.min(window.devicePixelRatio, gfx === 'high' ? 1.5 : 1.0));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.88;
renderer.shadowMap.enabled = gfx === 'high';
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setSize(window.innerWidth, window.innerHeight, false);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(90, window.innerWidth / window.innerHeight, 0.05, 400);
camera.rotation.order = 'YXZ';
scene.add(camera);
const { losLine, fdLine, sun, setHome, setWeather, update: worldUpdate, hype: crowdHype } = buildWorld(scene, renderer);
// weather for the current game: 'clear' | 'rain' | 'snow' (rain = slick ball, snow = slow footing and a wobbly throw)
let WX = 'clear';
const WXF = { clear: { acc: 1, hands: 0, speed: 1, fum: 1, opp: 0 }, rain: { acc: 1.15, hands: 0.07, speed: 0.98, fum: 1.8, opp: -0.03 }, snow: { acc: 1.22, hands: 0.04, speed: 0.94, fum: 1.4, opp: -0.035 } };
const wxf = () => WXF[WX] || WXF.clear;
{ // soft reflections for helmets and fabric
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
}
Object.assign(window, { renderer, scene });

const baseHFov = () => 72 + QB.vision * 2.2; // Vision widens the view
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  const hf = THREE.MathUtils.degToRad(baseHFov());
  let vf = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hf / 2) / camera.aspect));
  // tall phone screens: cap the up-down view so the field fills the screen instead of a thin band under lots of sky
  // (receivers wide outside the view get edge buttons). Vision widens it.
  camera.fov = Math.max(50, Math.min(vf, 86 + QB.vision * 2));
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
window.addEventListener('resize', resize); resize();

// ---------------- entities ----------------
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
function spawn(team, num, big = false, build = big ? 'line' : 'skill') {
  const p = use3D && playerStyle === 'pro' && PRO_USE.includes(build) && proReady(build)
    ? makeProPlayer({ jersey: hex(team.jersey), pants: hex(team.pants), helmet: hex(team.helmet), stripe: hex(team.stripe), num, build, skin: skinFor(team.key + num) })
    : use3D && paddedReady()
    ? makePaddedPlayer({ jersey: hex(team.jersey), pants: hex(team.pants), helmet: hex(team.helmet), stripe: hex(team.stripe), num, build, skin: skinFor(team.key + num) })
    : use3D
    ? makePlayer3D({ jersey: hex(team.jersey), pants: hex(team.pants), helmet: hex(team.helmet), stripe: hex(team.stripe), num, build, skin: skinFor(team.key + num) })
    : makePlayer({ jersey: hex(team.jersey), pants: team.pants, helmet: team.helmet, num, big });
  scene.add(p.root);
  return p;
}
const recv = {};
const nums = { X: 11, H: 83, Y: 87, Z: 18, RB: 26 };
for (const k of Object.keys(FORMATION)) {
  recv[k] = { label: k, kind: FORMATION[k].kind, p: spawn(OFF, nums[k], false, FORMATION[k].kind === 'WR' ? 'skill' : 'mid'), x: 0, z: 0, vx: 0, vz: 0, hist: [] };
}
const ol = OL_X.map((x, i) => ({ p: spawn(OFF, [74, 66, 55, 62, 71][i], true), x: 0, z: 0, vx: 0, vz: 0, bx: x }));
const dl = [-3.3, -1.1, 1.1, 3.3].map((x, i) => ({ p: spawn(DEF, [91, 97, 93, 99][i], true), x: 0, z: 0, vx: 0, vz: 0, bx: x }));
const defs = [
  { role: 'man', cover: 'X', num: 24, ax: 0.8, depth: 1 },
  { role: 'man', cover: 'Z', num: 21, ax: -0.8, depth: 1 },
  { role: 'man', cover: 'H', num: 31, ax: 0.5, depth: 0.7 },
  { role: 'man', cover: 'Y', num: 52, ax: -0.5, depth: 0.45, slow: 0.9 },
  { role: 'man', cover: 'RB', num: 54, ax: 0, depth: 0.4, slow: 0.9 },
  { role: 'safety', side: -1, num: 32 },
  { role: 'safety', side: 1, num: 38 },
].map((d) => ({ ...d, p: spawn(DEF, d.num, false, d.num >= 50 ? 'mid' : 'skill'), x: 0, z: 0, vx: 0, vz: 0 }));

// ---------------- defensive play calls ----------------
// Every call lines up the same before the snap, so you have to read it after the snap. Blitzers
// sometimes creep up early (a tell), sometimes disguise it, and Sim Pressure shows blitz then drops.
// idx: 0 CB on X, 1 CB on Z, 2 nickel on H, 3 LB on Y, 4 LB on RB, 5 S left, 6 S right
// zone entries are [x, depth, deep?]; 'deep' entries play over the top of anything in their area.
const DEF_CALLS = {
  c2man:  { name: 'Cover 2 Man', man: [0, 1, 2, 3, 4] },
  c1:     { name: 'Cover 1', man: [0, 1, 2, 3, 4], zone: { 5: [0, 17, true], 6: [0, 8] } },
  c3:     { name: 'Cover 3', zone: { 0: [-15, 15, true], 1: [15, 15, true], 5: [0, 18, true], 2: [-15, 6], 6: [15, 6], 3: [4, 8], 4: [-4, 8] } },
  c2:     { name: 'Cover 2', zone: { 0: [-19, 5], 1: [19, 5], 5: [-10, 17, true], 6: [10, 17, true], 2: [-6, 8], 3: [6, 8], 4: [0, 10] } },
  c4:     { name: 'Cover 4', zone: { 0: [-16, 14, true], 1: [16, 14, true], 5: [-6, 16, true], 6: [6, 16, true], 2: [-14, 5], 3: [6, 7], 4: [-4, 7] } },
  mike:   { name: 'Mike Blitz', blitz: true, man: [0, 1, 2, 3], blitzers: [4] },
  nickel: { name: 'Nickel Blitz', blitz: true, man: [0, 1, 3, 4], blitzers: [2], zone: { 5: [0, 17, true], 6: [0, 9] } },
  agap:   { name: 'Double A-Gap Blitz', blitz: true, man: [0, 1, 2], blitzers: [3, 4] },
  ssb:    { name: 'Safety Blitz', blitz: true, man: [0, 1, 2, 3, 4], blitzers: [6], zone: { 5: [0, 17, true] } },
  zero:   { name: 'Cover 0 Blitz', blitz: true, man: [0, 1, 2], blitzers: [3, 4, 6], zone: { 5: [0, 9] } },
  fire:   { name: 'Fire Zone', blitz: true, blitzers: [2], zone: { 0: [-15, 15, true], 1: [15, 15, true], 5: [0, 18, true], 6: [14, 6], 3: [3, 8], 4: [-7, 7] } },
  sim:    { name: 'Sim Pressure', fake: [3, 4], man: [0, 1, 2], zone: { 3: [4, 7], 4: [-4, 7] } },
};
const GAP_X = { 2: -6.5, 3: 1.1, 4: -1.1, 6: 3.3 };
function wpick(w) { let t = 0; for (const v of Object.values(w)) t += v; let r = Math.random() * t; for (const [k, v] of Object.entries(w)) if ((r -= v) < 0) return k; return Object.keys(w)[0]; }
function pickDefense() {
  const D = DIFF[difficulty];
  let bp = D.blitz;
  if (S.down === 3 && S.toGo >= 7) bp *= 1.4;
  if (S.down === 1) bp *= 0.8;
  if (S.ballOn >= 88) bp *= 1.2;
  const r = Math.random(); let key;
  if (r < bp) key = wpick({ mike: 30, nickel: 25, agap: 15, ssb: 15, zero: difficulty === 'rookie' ? 0 : 8, fire: 15 });
  else if (r < bp + 0.07) key = 'sim';
  else {
    const w = { c2man: 14, c1: 16, c3: 18, c2: 13, c4: 8 };
    if (S.down === 3 && S.toGo >= 7) { w.c4 *= 2; w.c2 *= 1.3; }
    if (S.ballOn >= 85) { w.c1 *= 1.5; w.c2man *= 1.5; w.c4 *= 0.5; }
    key = wpick(w);
  }
  const c = DEF_CALLS[key];
  return { key, ...c, creep: c.blitz ? Math.random() < 0.55 : !!c.fake, press: !!c.man && Math.random() < 0.3 };
}

// the QB's own body: you never see it in first person, only in replays
const qbBody = { p: spawn(OFF, 7, false, 'qb'), x: 0, z: 0, vx: 0, vz: 0 };
qbBody.p.root.visible = false;
window.__qbModel = qbBody.p.pro ? 'pro' : 'old'; // dev: which model the QB uses
const REPLAY_ENTS = [...Object.values(recv), ...ol, ...dl, ...defs, qbBody];
for (const e of REPLAY_ENTS) e.p.root.rotation.order = 'YXZ'; // so a body can tip over after it turns

// ---------------- tackles: the tackler dives, the ball carrier goes down ----------------
// dirX/dirZ: the way the body falls. opts.toward: turn to face that way first (a diving tackler).
function startFall(e, dirX, dirZ, opts = {}) {
  if (!e || e.fall) return;
  const l = Math.hypot(dirX, dirZ) || 1; dirX /= l; dirZ /= l;
  const face = e.face ?? Math.atan2(dirX, dirZ);
  const along = dirX * Math.sin(face) + dirZ * Math.cos(face);
  e.fall = {
    t0: S.now, delay: opts.delay || 0, dur: opts.dur || 0.55, max: opts.max || 1.45,
    face: opts.toward ? Math.atan2(dirX, dirZ) : face,
    sign: opts.toward ? 1 : (along >= -0.2 ? 1 : -1), // hit from behind: forward; head-on: backward
    sx: dirX * (opts.slide ?? 2.2), sz: dirZ * (opts.slide ?? 2.2), dive: !!opts.toward,
  };
}
const nearestOf = (list, e, skip = null) => {
  let best = null, bd = 1e9;
  for (const d of list) { if (d === e || d === skip) continue; const dd = Math.hypot(d.x - e.x, d.z - e.z); if (dd < bd) { bd = dd; best = d; } }
  return [best, bd];
};
// the closest defender wraps up the carrier; a second one nearby piles on
function tackleFx(c, tacklers = [...defs, ...dl]) {
  const [d, dd] = nearestOf(tacklers, c);
  if (!d || dd > 3) { startFall(c, c.vx || 0, c.vz || -1, { delay: 0.05 }); return; }
  const dx = c.x - d.x, dz = c.z - d.z;
  startFall(d, dx, dz, { toward: true, dur: 0.42, slide: 3.2, max: 1.5 });
  startFall(c, dx + (c.vx || 0) * 0.15, dz + (c.vz || 0) * 0.15, { delay: 0.07, slide: 2.4 });
  const [d2, dd2] = nearestOf(tacklers, c, d);
  if (d2 && dd2 < 2.6) startFall(d2, c.x - d2.x, c.z - d2.z, { toward: true, delay: 0.18, dur: 0.45, slide: 2.6 });
}

const ball = makeBall();
camera.add(ball);
const HAND_POS = new THREE.Vector3(0.05, -0.37, -0.72); // ball held at the chest

// ---------------- first-person QB hands (gloves + forearms, attached to the camera) ----------------
const fp = (() => {
  const g = new THREE.Group(); camera.add(g);
  const glove = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.55 });
  const skin = new THREE.MeshStandardMaterial({ color: new THREE.Color(skinFor('QB_me')), roughness: 0.6 });
  const band = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.7 });
  const gloveGeo = new THREE.SphereGeometry(0.052, 14, 10);
  const armGeo = new THREE.CylinderGeometry(0.05, 0.066, 1, 12); // unit length, scaled per frame
  const bandGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12);
  const mk = () => {
    const hand = new THREE.Mesh(gloveGeo, glove); hand.scale.set(1.05, 0.8, 1.35);
    const arm = new THREE.Mesh(armGeo, skin); const wb = new THREE.Mesh(bandGeo, band);
    g.add(hand, arm, wb);
    return { hand, arm, wb, pos: new THREE.Vector3(), elbow: new THREE.Vector3() };
  };
  return { g, skin, band, R: mk(), L: mk() };
})();
const _fpUp = new THREE.Vector3(0, 1, 0), _fpD = new THREE.Vector3();
function placeArm(A) {
  A.hand.position.copy(A.pos);
  _fpD.subVectors(A.elbow, A.pos); const len = _fpD.length(); _fpD.normalize();
  A.arm.position.copy(A.pos).addScaledVector(_fpD, len / 2 + 0.03); A.arm.scale.set(1, len, 1);
  A.arm.quaternion.setFromUnitVectors(_fpUp, _fpD);
  A.wb.position.copy(A.pos).addScaledVector(_fpD, 0.07); A.wb.quaternion.copy(A.arm.quaternion);
}
const FPV = (x, y, z) => new THREE.Vector3(x, y, z);
const FP = {
  holdBall: FPV(0.05, -0.37, -0.72), holdR: FPV(0.13, -0.39, -0.68), holdL: FPV(-0.04, -0.4, -0.75),
  windBall: FPV(0.5, -0.22, -0.55), windR: FPV(0.33, -0.12, -0.44), windL: FPV(-0.1, -0.42, -0.7),
  followR: FPV(0.02, -0.5, -0.78), handR: FPV(0.3, -0.42, -0.8), handL: FPV(0.18, -0.44, -0.82),
  down: FPV(0, -1.1, -0.5), elbowR: FPV(0.36, -0.72, -0.4), elbowL: FPV(-0.3, -0.72, -0.44),
};
const _fpT = new THREE.Vector3();
fp.R.pos.copy(FP.holdR); fp.L.pos.copy(FP.holdL); fp.R.elbow.copy(FP.elbowR); fp.L.elbow.copy(FP.elbowL); placeArm(fp.R); placeArm(fp.L);
function updateArms(dt) {
  const k = Math.min(1, dt * 14);
  let r = FP.holdR, l = FP.holdL, b = FP.holdBall, hide = false;
  const T = S.throwQ, f = S.ballFlight;
  if (S.phase === 'driveover' || S.phase === 'intret' || (S.result && S.result.type === 'sack' && S.resultTimer < 1.6)) hide = true;
  else if (T) { // wind up: ball goes back by the ear while the release timer runs
    const p = Math.min(1, (S.t - T.t0) / Math.max(0.05, T.at - T.t0));
    b = _fpT.lerpVectors(FP.holdBall, FP.windBall, p).clone(); r = FP.windR; l = FP.windL;
  } else if (f || S.carrier || S.handedOff) {
    const since = f ? S.t - f.t0 : 0.6;
    if (S.handedOff && !f) { r = FP.handR; l = FP.handL; if (S.t - (S.handoffAt || 0) > 0.45) hide = true; }
    else if (since < 0.3) { r = FP.followR; l = FP.windL; }
    else hide = true;
  }
  fp.R.elbow.copy(FP.elbowR); fp.L.elbow.copy(FP.elbowL);
  if (hide) { r = _fpT.copy(FP.holdR).add(FP.down); l = FP.holdL.clone().add(FP.down); }
  fp.R.pos.lerp(r, k); fp.L.pos.lerp(l, k);
  placeArm(fp.R); placeArm(fp.L);
  if (ball.parent === camera) ball.position.lerp(b, Math.min(1, dt * 18));
  // like the real QB view: no hands, and the ball only shows once it's thrown (it enters from the right)
  fp.g.visible = false;
  ball.visible = ball.parent !== camera;
}

// ---------------- game state ----------------
const S = {
  phase: 'presnap', ballOn: 25, down: 1, toGo: 10, playIdx: 0, audibled: false,
  playClock: 20, t: 0, qb: { x: 0, z: 0 }, yaw: 0, pitch: -0.2, lastDrag: -10,
  sackTime: 0, rusher: null, throwQ: null, ballFlight: null, carrier: null, handedOff: false,
  result: null, resultTimer: 0, shake: 0, now: 0,
  drive: null, session: { drives: 0, points: 0 },
};
const losZ = () => yardToZ(S.ballOn);
function newDriveStats() { return { plays: 0, att: 0, comp: 0, passYds: 0, rushYds: 0, td: 0, ptd: 0, int: 0, sacks: 0 }; }
S.drive = newDriveStats();

// ---------------- setup a play ----------------
function setupPlay() {
  const L = losZ();
  S.cele = null;
  for (const e of REPLAY_ENTS) { e.jumpY = 0; e.celeArm = null; e.celeFace = undefined; e.celeSpike = undefined; e.fall = null; e.p.root.rotation.x = 0; e.blockedUntil = 0; e.shedAt = undefined; e.target = null; e.juke = null; e.stiffUntil = 0; e.mvCode = 0; e.catchAt = null; }
  S.phase = 'presnap'; S.t = 0; S.playClock = 20; S.audibled = false; S.motion = null; S.motionOffer = Math.random() < 0.4 ? (Math.random() < 0.5 ? 'X' : 'Z') : null; S.qbJog = false; S.flea = null; S.boot = 0; S.scramble = null;
  S.throwQ = null; S.ballFlight = null; S.carrier = null; S.handedOff = false; S.result = null;
  S.qb = { x: 0, z: L + QB_DEPTH };
  S.yaw = 0;
  for (const [k, r] of Object.entries(recv)) {
    const f = FORMATION[k];
    r.x = f.x; r.z = L + f.d; r.vx = r.vz = 0; r.hist = []; r.state = 'set'; r.wps = []; r.wpi = 0;
    r.p.root.visible = true;
  }
  ol.forEach((o) => { o.x = o.bx; o.z = L + 0.9; o.vx = o.vz = 0; });
  dl.forEach((d, i) => { d.x = d.bx; d.z = L - 0.9; d.vx = d.vz = 0; d.opp = [0, 1, 3, 4][i]; d.ph = Math.random() * 6; d.engagedAt = null; d.engaged = false; d.shove = 0; });
  ol.forEach((o) => { o.engaged = false; o.beat = false; });
  const c = DIFF[difficulty].cushion;
  S.dc = pickDefense(); S.alert = null; hideAlert();
  defs.forEach((d, i) => {
    d.vx = d.vz = 0; d.state = 'cover'; d.broke = false; d.engaged = false; d.stuck = false; d.creepTo = null; d.press = false;
    if (d.role === 'man') {
      const r = recv[d.cover];
      d.x = (d.cover === 'RB') ? -1.5 : r.x + d.ax;
      d.z = L - (d.cover === 'RB' ? 5 : c * d.depth + (d.cover === 'Y' ? 3 : 1));
      if (S.dc.press && i <= 1) { d.press = true; d.z = L - 1.3; }
    } else { d.x = d.side * 11; d.z = L - 13; }
    const shows = (S.dc.creep && S.dc.blitzers?.includes(i)) || S.dc.fake?.includes(i);
    if (shows) d.creepTo = { x: GAP_X[i] * 1.2, z: L - 1.7 };
  });
  for (const r of Object.values(recv)) { r.jam = 0; r.pickup = null; r.engaged = false; }
  ball.userData.carry = null;
  if (ball.parent !== camera) camera.add(ball);
  ball.position.copy(HAND_POS); ball.rotation.set(0.3, 0.4, 0);
  losLine.position.z = L;
  sun.position.set(-26, 55, L + 18); sun.target.position.set(0, 0, L - 8); // keep shadows sharp around the play
  const fd = S.ballOn + S.toGo;
  fdLine.visible = fd < 100; fdLine.position.z = yardToZ(fd);
  if (GM && GM.cfg.names && GM.cfg.names.RB2 && GM.cfg.names.RB) GM.rbOn = Math.random() < rb2Share(GM.cfg.names.RB.rating, GM.cfg.names.RB2.rating) ? 'RB2' : 'RB';
  if (!S.keepPlay) S.playIdx = coachCall(S.down, S.toGo, S.ballOn);
  S.keepPlay = false;
  drawCard(document.getElementById('cardcv'), PLAYS[S.playIdx]);
  document.getElementById('playname').textContent = PLAYS[S.playIdx].name;
  showPresnapUI(true);
  updateTop();
  if (GM && GM.q >= 4 && !GM.tiredTold && fatigue() > 0.6) { GM.tiredTold = true; showBanner('', 'Your arm is getting heavy · Stamina helps'); S.bannerHold = 2.2; }
  if (GM && !GM.cfg.home && S.down >= 3) crowdHype(0.7); // the home crowd gets loud on your 3rd downs
}

function snap() {
  if (S.phase !== 'presnap') return;
  const play = PLAYS[S.playIdx];
  const L = losZ();
  S.phase = 'live'; S.t = 0;
  for (const [k, r] of Object.entries(recv)) {
    const route = play.routes[k];
    r.route = route; r.speed = SPEED[r.kind] * (0.97 + Math.random() * 0.06) * (1 + (ovrOf(k) - 80) * 0.006) * wxf().speed; // better players are faster
    r.fake = route === 'fake';
    if (route === 'block') r.state = 'block';
    else if (route === 'run' || route === 'fake') r.state = 'mesh';
    else if (route === 'flea') r.state = 'flea';
    else { r.state = 'route'; r.wps = routeWaypoints(route, r.x, r.z); r.wpi = 0; }
  }
  for (const d of defs) {
    d.react = DIFF[difficulty].react * (0.85 + Math.random() * 0.3) + (play.pa ? 0.3 : 0);
    d.speed = SPEED.WR * DIFF[difficulty].defSpeed * (d.slow || 1) * (1 + (((GM && GM.cfg.oppDefR) || 80) - 80) * 0.004) * wxf().speed; // better defenses play faster
    d.role2 = null;
  }
  const D = DIFF[difficulty];
  S.sackTime = D.sack + (Math.random() - 0.5) * 1.5 + (play.pa ? 0.6 : 0) + (play.screen ? 0.8 : 0) + (play.flea ? 1.4 : 0);
  S.flea = play.flea ? { stage: 'out' } : null;   // flea flicker: out -> rb -> toss -> back
  S.boot = play.boot || 0;                         // bootleg: QB rolls out this way (-1 left)
  if (S.boot) S.sackTime = 99;                     // on a boot the sack comes from whoever catches you
  S.scrambleAt = Math.max(0.8, Math.min(2.5 - QB.mobility * 0.15, S.sackTime - 0.6)); // RUN button: ~2.2s at Mobility 2, 1.0s at 10 (sooner if the pocket is about to cave) holding the ball (a bit sooner if the pocket is about to cave)
  initAudio(); sfx.hut();
  S.rusher = S.boot ? (S.boot < 0 ? dl[0] : dl[3]) : dl[(Math.random() * dl.length) | 0]; // boot: the backside end comes free
  // defensive assignments for this call
  const dc = S.dc;
  defs.forEach((d, i) => {
    d.zone = null; d.blitz = null; d.stuck = false; d.pickedBy = null; d.creepTo = null;
    if (dc.blitzers?.includes(i)) d.mode = 'blitz';
    else if (dc.man?.includes(i)) d.mode = 'man';
    else if (dc.zone?.[i]) { const [x, dd, deep] = dc.zone[i]; d.mode = 'zone'; d.zone = { x, d: dd, deep: !!deep }; }
    else d.mode = 'safety';
  });
  const blitzers = defs.filter((d) => d.mode === 'blitz');
  defs.forEach((d) => { if (d.mode === 'man' && recv[d.cover].state === 'block') d.role2 = 'hook'; });
  const blockers = Object.values(recv).filter((r) => r.state === 'block');
  const qbZ = L + QB_DEPTH + 1.6;
  blitzers.forEach((d, k) => {
    const gx = GAP_X[defs.indexOf(d)];
    // most blitzes get home in 2-3 seconds; a disguised one comes a beat later
    const arrive = Math.max(1.85, 2.2 + Math.random() * 0.9 + D.blitzAdj + (dc.creep ? 0 : 0.25) - (blitzers.length - 1) * 0.12);
    d.blitz = { gx, gz: L - 0.2, go: arrive - Math.hypot(gx, qbZ - L) / 7.2 };
    if (blockers[k]) blockers[k].pickup = d; // a blocking back or TE picks up one blitzer
  });
  if (dc.press) for (const k of ['X', 'Z']) recv[k].jam = 0.35 + Math.random() * 0.25;
  if (QB.knowledge >= 8) {
    const src = blitzers[0] ? blitzers[0].blitz.gx : S.rusher.bx;
    S.alert = { side: src < 0 ? 'left' : 'right', at: 0.15 };
  }
  S.drive.plays++; S.rec = []; S.recT = 0; S.throwRec = null;
  showPresnapUI(false);
  void L;
}

// ---------------- movement helpers ----------------
function moveToward(e, tx, tz, maxSpeed, dt, arrive = 0.25) {
  const dx = tx - e.x, dz = tz - e.z; const d = Math.hypot(dx, dz);
  if (d < 1e-4) { e.vx = e.vz = 0; return 0; }
  const sp = Math.min(maxSpeed, d / arrive);
  e.vx = dx / d * sp; e.vz = dz / d * sp;
  e.x += e.vx * dt; e.z += e.vz * dt;
  return d;
}
// like moveToward, but turns at a limited rate and slows down in sharp cuts, so carriers arc instead of snapping
function steerToward(e, tx, tz, maxSpeed, dt, turn = 3.2) {
  const dx = tx - e.x, dz = tz - e.z; if (Math.hypot(dx, dz) < 1e-4) return;
  const want = Math.atan2(dx, dz); const curSp = Math.hypot(e.vx || 0, e.vz || 0);
  const cur = curSp > 0.6 ? Math.atan2(e.vx, e.vz) : want;
  const diff = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
  const h = cur + Math.max(-turn * dt, Math.min(turn * dt, diff));
  const target = maxSpeed * (0.55 + 0.45 * Math.max(0, Math.cos(diff)));
  const sp = curSp + Math.max(-14 * dt, Math.min(8 * dt, target - curSp));
  e.vx = Math.sin(h) * sp; e.vz = Math.cos(h) * sp; e.x += e.vx * dt; e.z += e.vz * dt;
}
function followRoute(r, dt) {
  let budget = r.speed * dt;
  if (r.jam && S.t < r.jam) budget *= 0.3; // jammed at the line by press coverage
  while (budget > 0 && r.wpi < r.wps.length) {
    const w = r.wps[r.wpi]; const dx = w.x - r.x, dz = w.z - r.z; const d = Math.hypot(dx, dz);
    if (d <= budget) { r.x = w.x; r.z = w.z; budget -= d; r.wpi++; r.vx = dx / dt; r.vz = dz / dt; }
    else { r.vx = dx / d * r.speed; r.vz = dz / d * r.speed; r.x += dx / d * budget; r.z += dz / d * budget; budget = 0; }
  }
  if (r.wpi >= r.wps.length) { r.state = 'settle'; r.home = { x: r.x, z: r.z }; r.wob = Math.random() * 6; }
}
// position along the remaining route after `dt` more seconds
function predictRoute(r, dt) {
  if (r.state !== 'route') return { x: r.x, z: r.z };
  let x = r.x, z = r.z, i = r.wpi, budget = r.speed * dt;
  while (budget > 0 && i < r.wps.length) {
    const w = r.wps[i]; const d = Math.hypot(w.x - x, w.z - z);
    if (d <= budget) { x = w.x; z = w.z; budget -= d; i++; }
    else { x += (w.x - x) / d * budget; z += (w.z - z) / d * budget; budget = 0; }
  }
  return { x, z };
}
function histAt(r, t) {
  const h = r.hist;
  for (let i = h.length - 1; i >= 0; i--) if (h[i].t <= t) return h[i];
  return h[0] || { x: r.x, z: r.z };
}

// ---------------- QB scramble: after ~3s holding the ball, tap RUN and take off where you're looking ----------------
const pastLos = () => !!S.scramble && S.qb.z < losZ() - 0.3;
function canScramble() {
  return S.phase === 'live' && !S.scramble && !S.throwQ && !S.ballFlight && !S.handedOff && !S.result && !S.carrier
    && S.t >= (S.scrambleAt || 3) && !(S.flea && S.flea.stage !== 'back');
}
function startScramble() {
  if (!canScramble()) return;
  const t = S.t;
  S.scramble = { t0: t, broke: new Set(), vx: 0, vz: 0 };
  S.scramble.sackWas = S.sackTime; S.sackTime = 99; S.boot = 0;
  for (const d of dl) d.scrGo = t + 0.5 + Math.random() * 0.9;                                  // linemen shed their blocks
  if (S.rusher && t >= S.scramble.sackWas - 1.0) { S.scramble.broke.add(S.rusher); S.rusher.brokeUntil = t + 0.55; S.rusher.scrGo = t + 0.4; } // you slip the guy who was about to sack you
  for (const d of defs) d.scrGo = t + (d.react || 0.5) * (d.mode === 'man' ? 1.4 : 1.0) + (d.mode === 'blitz' ? 0 : 0.4); // backs turned in coverage: they read it, then come up
  showBanner('', 'Scramble!'); S.bannerHold = 0.7; sfx.ooh?.();
}
function scrambleStep(t, L, dt) {
  const R = S.scramble, k = Math.min(1, 0.7 + (t - R.t0) * 1.5);
  const run = Math.max(0, L + QB_DEPTH - S.qb.z);
  const sp = (6.7 + QB.mobility * 0.25) * k * Math.max(0.75, 1 - Math.max(0, run - 8) * 0.01) * wxf().speed; // QBs tire, and are slower than DBs
  R.vx = -Math.sin(S.yaw) * sp; R.vz = -Math.cos(S.yaw) * sp;  // run where you're looking
  S.qb.x += R.vx * dt; S.qb.z = Math.max(-60, S.qb.z + R.vz * dt);
  const lab = 'QB';
  if (S.qb.z <= -50) return endPlay({ type: 'run', z: S.qb.z, label: lab });
  if (Math.abs(S.qb.x) > HALF_W) return endPlay({ type: 'run', z: S.qb.z, label: lab, oob: true });
  let nd = null, ndd = 99;
  for (const d of [...defs, ...dl]) {
    if (d.fall || (R.broke.has(d) && d.brokeUntil > t) || d.stuck || (d.scrGo > t && dl.includes(d))) continue; // linemen still locked in a block can't get you
    const dd = Math.hypot(d.x - S.qb.x, d.z - S.qb.z); if (dd < ndd) { ndd = dd; nd = d; }
  }
  if (nd && ndd < 1.0) {
    if (!R.broke.has(nd) && Math.random() < 0.11 + QB.mobility * 0.015) { R.broke.add(nd); nd.brokeUntil = t + 0.6; showBanner('', 'Made him miss!'); S.bannerHold = 0.8; sfx.hit(0.7); sfx.ooh?.(); S.shake = 0.25; }
    else { S.shake = 0.5; endPlay({ type: 'run', z: S.qb.z, label: lab, by: nd }); }
  }
}
function chaseQB(d, sp, dt) {
  const R = S.scramble, lead = Math.min(1.2, Math.hypot(S.qb.x - d.x, S.qb.z - d.z) / sp) * 0.5;
  moveToward(d, S.qb.x + R.vx * lead, S.qb.z + R.vz * lead, sp, dt, 0.05);
}

// ---------------- throwing ----------------
function requestThrow(label, lob) {
  if (S.phase !== 'live' || S.throwQ || S.ballFlight || S.handedOff || S.result) return;
  if (pastLos()) return; // can't throw once you've crossed the line
  if (S.flea && S.flea.stage !== 'back') return;
  const r = recv[label];
  const play = PLAYS[S.playIdx];
  if (label === 'RB' && play.type === 'run' && r.state === 'mesh') { handoff(); return; }
  void play;
  S.throwQ = { label, lob, t0: S.t, at: S.t + (0.42 - QB.release * 0.025) + fatigue() * 0.12 }; // a tired arm is slower
}

function requestThrowAway() {
  if (S.phase !== 'live' || S.throwQ || S.ballFlight || S.handedOff || S.result) return;
  if (pastLos()) return;
  if (S.flea && S.flea.stage !== 'back') return;
  S.throwQ = { label: null, away: true, lob: true, t0: S.t, at: S.t + 0.22 };
}
function launchBall() {
  if (S.throwQ.away) { // throw it out of bounds, past the sideline you're facing
    S.throwQ = null;
    ball.position.copy(FP.windBall); camera.updateMatrixWorld();
    const from = new THREE.Vector3(); ball.getWorldPosition(from);
    const side = -Math.sin(S.yaw) >= 0 ? 1 : -1;
    const to = new THREE.Vector3(side * (HALF_W + 6), 0.1, losZ() - 6);
    const T = Math.hypot(to.x - from.x, to.z - from.z) / (13 + QB.arm * 0.5);
    camera.remove(ball); scene.add(ball); ball.position.copy(from);
    S.ballFlight = { from, to, T, t0: S.t, vy: (to.y - from.y + 0.5 * G * T * T) / T, target: null, lob: true, away: true };
    S.throwRec = { t: S.recT || 0, x: to.x, z: to.z };
    S.drive.att++; sfx.throw();
    return;
  }
  const { label, lob } = S.throwQ; S.throwQ = null;
  const r = recv[label];
  ball.position.copy(FP.windBall); camera.updateMatrixWorld(); // release point: just off the right side of the screen
  const from = new THREE.Vector3(); ball.getWorldPosition(from);
  const vB = 20 + QB.arm * 1.0, vL = 12 + QB.arm * 0.5, maxD = 38 + QB.arm * 3;
  const speed = lob ? vL : vB;
  let T = 0.6, P = { x: r.x, z: r.z };
  for (let i = 0; i < 6; i++) {
    P = predictRoute(r, T);
    T = Math.max(lob ? 1.0 : 0.25, Math.hypot(P.x - from.x, P.z - from.z) / speed);
  }
  let dx = P.x - from.x, dz = P.z - from.z; let d = Math.hypot(dx, dz);
  let short = false;
  if (d > maxD) { dx *= maxD / d; dz *= maxD / d; d = maxD; short = true; T = d / speed; }
  const sigma = (0.25 + d * 0.028) * (1.5 - QB.accuracy * 0.08) * (lob ? 1.25 : 1) * (S.boot ? 1.15 : S.scramble ? 1.2 : 1) * wxf().acc * (1 + fatigue() * 0.12); // on the run; weather makes it wobble
  const gx = gauss() * sigma, gz = gauss() * sigma;
  const to = new THREE.Vector3(from.x + dx + gx, 1.4, from.z + dz + gz);
  S.throwRec = { t: S.recT || 0, x: to.x, z: to.z };
  if (short) to.y = 0.1;
  const vy = (to.y - from.y + 0.5 * G * T * T) / T;
  camera.remove(ball); scene.add(ball); ball.position.copy(from);
  S.ballFlight = { from, to, T, t0: S.t, vy, target: label, lob, short };
  r.state = 'adjust'; r.adjustTo = { x: to.x, z: to.z };
  S.drive.att++; sfx.throw();
  if (GM) gameLine(label).tg++;
}
function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

function resolveCatch() {
  const f = S.ballFlight;
  if (f.away) { sfx.ground(); return endPlay({ type: 'inc', why: 'Thrown away' }); }
  const r = recv[f.target];
  const L = { x: f.to.x, z: f.to.z };
  const dR = Math.hypot(r.x - L.x, r.z - L.z);
  let dD = 99, nearest = null;
  for (const d of defs) { const dd = Math.hypot(d.x - L.x, d.z - L.z); if (dd < dD) { dD = dd; nearest = d; } }
  const catchR = f.lob ? 1.9 : 1.4;
  if (f.short || dR > catchR) {
    if (dD < 1.0 && Math.random() < 0.25) return endPlay({ type: 'int', by: nearest });
    sfx.ground(); return endPlay({ type: 'inc', why: f.short ? 'Short of the target' : 'Off target' });
  }
  // where the catch happens: the ball's spot, or the receiver if he's further out
  const cx = Math.abs(L.x) > Math.abs(r.x) ? L.x : r.x, cz = Math.min(L.z, r.z);
  const overSide = Math.abs(cx) - HALF_W, overEnd = -60 - cz; // end line is 10 yds past the goal at z=-50
  if (overSide > 0.35 || overEnd > 0.35 || ((overSide > -0.4 || overEnd > -0.4) && Math.random() < 0.45)) { // toe-tap or not
    sfx.ground(); return endPlay({ type: 'inc', why: 'Out of bounds' });
  }
  let contest = dD < 1.5 ? (1.5 - dD) / 1.5 : 0;
  if (dD < dR) contest = Math.min(1, contest + 0.3);
  const hands = (ovrOf(f.target) - 80) * 0.004; // good receivers hang on, especially in traffic
  if (Math.random() < 0.94 - wxf().hands + hands - contest * (0.55 - hands * 2)) {
    S.drive.comp++; sfx.catch();
    S.carrier = { e: r, kind: 'yac', catchZ: r.z, broke: new Set(), label: f.target };
    r.state = 'carry'; ball.userData.carry = r;
    return;
  }
  if (dD < 0.8 && Math.random() < 0.15) return endPlay({ type: 'int', by: nearest });
  if (contest > 0.4) sfx.hit(0.7); else sfx.ground();
  endPlay({ type: 'inc', why: contest > 0.4 ? 'Broken up' : 'Dropped' });
}

function handoff() {
  const r = recv.RB; S.handedOff = true; S.handoffAt = S.t;
  const play = PLAYS[S.playIdx]; const L = losZ();
  // the run plays out for real: the line holds its blocks for a while (longer on easier levels), then defenders shed and pursue
  const hold = { rookie: 1.7, pro: 1.3, allpro: 1.05, legend: 0.85 }[difficulty] || 1.3;
  for (const d of dl) d.shedAt = S.t + hold * (0.5 + Math.random() * 1.0) - (S.dc && S.dc.blitz ? 0.3 : 0);
  r.state = 'carry';
  S.carrier = { e: r, kind: 'run', gapX: play.gap * (Math.random() < 0.5 ? 1 : -1) + (Math.random() - 0.5), catchZ: L, label: 'RB', broke: new Set() };
  camera.remove(ball); scene.add(ball); ball.userData.carry = r;
  sfx.catch();
}

// ---------------- results ----------------
// player ratings from the roster (80 when unknown): speed, hands and tackle-breaking
// the backfield rotates: 'RB' is whichever back is in on this play (GM.rbOn = 'RB' or 'RB2')
const onField = (label) => (label === 'RB' && GM && GM.rbOn) || label;
const ovrOf = (label) => (GM && GM.cfg.names && GM.cfg.names[onField(label)] && GM.cfg.names[onField(label)].rating) || 80;
const breakP = (label, base) => Math.max(0.04, base + (label === 'Y' ? 0.1 : 0) + (ovrOf(label) - 80) * 0.004); // tight ends stiff-arm through arm tackles
// ---------------- who made the play: names and game totals for the result call ----------------
const ORD = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
function gameLine(label) { label = onField(label); const G2 = (GM.lines ||= {}); return G2[label] || (G2[label] = { tg: 0, rec: 0, yds: 0, td: 0, car: 0, ryd: 0, rtd: 0 }); }
function playerName(label, short = false) {
  const n = GM && GM.cfg.names && GM.cfg.names[onField(label)];
  if (!n) return label === 'RB' ? 'the back' : label;
  return short ? n.last : `${n.first} ${n.last}`;
}
const pickOne = (a) => a[(Math.random() * a.length) | 0];
const yd = (n) => `${n} yard${Math.abs(n) === 1 ? '' : 's'}`;
// The middle banner stays short (no names); who made the play and his day so far goes in a small card on the side.
function resultCall(res) {
  const lab = res.label, y = res.yards;
  const named = !!(GM && GM.cfg.names && GM.cfg.names[onField(lab)]);
  const card = (line) => named ? { name: playerName(lab), pos: lab, line } : null;
  if (res.type === 'catch') {
    const g = GM ? gameLine(lab) : null;
    if (g) { g.rec++; g.yds += y; if (res.td) g.td++; }
    const c = g ? card(`${g.rec} rec · ${g.tg} tgt · ${g.yds} yds${g.td ? ` · ${g.td} TD` : ''}`) : null;
    if (res.td) return ['TOUCHDOWN!', pickOne([`From ${y} yards out`, `${yd(y)} score`, `Hauled in from ${y}`]), c];
    if (y >= S.toGo) return [y >= 20 ? 'BIG PLAY' : 'FIRST DOWN', y >= 20 ? `${y}-yard catch and run` : `Moves the chains · ${yd(y)}`, c];
    return [(y >= 0 ? '+' : '') + y + ' YDS', y <= 0 ? (y < 0 ? 'Caught behind the line' : 'Stopped at the line') : `${yd(y)} catch`, c];
  }
  if (lab === 'QB') { // your own scramble
    const D = S.drive; D.qbCar = (D.qbCar || 0) + 1; D.qbRyd = (D.qbRyd || 0) + y; if (res.td) D.qbRtd = (D.qbRtd || 0) + 1;
    const T = GM ? GM.totals : {}; const car = (T.car || 0) + D.qbCar, ryd = (T.ryd || 0) + D.qbRyd, rtd = (T.rtd || 0) + (D.qbRtd || 0);
    const c = GM ? { name: 'You', pos: 'QB', line: `${car} car · ${ryd} yds${rtd ? ` · ${rtd} TD` : ''}` } : null;
    if (res.td) return ['TOUCHDOWN!', pickOne([`Takes it in himself from ${y}`, `${yd(y)} QB keeper`, 'Scrambles in!']), c];
    if (y >= S.toGo) return [y >= 20 ? 'BIG PLAY' : 'FIRST DOWN', y >= 20 ? `${y}-yard scramble` : `Scrambles for the first · ${yd(y)}`, c];
    return [(y >= 0 ? '+' : '') + y + ' YDS', y < 0 ? 'Dragged down behind the line' : y === 0 ? 'No gain on the scramble' : `${yd(y)} scramble`, c];
  }
  // runs
  const g = GM ? gameLine(lab) : null;
  if (g) { g.car++; g.ryd += y; if (res.td) g.rtd++; }
  const c = g ? card(`${g.car} car · ${g.ryd} yds${g.rtd ? ` · ${g.rtd} TD` : ''}`) : null;
  if (res.td) return ['TOUCHDOWN!', pickOne([`Punched in from ${y}`, `${yd(y)} run`, 'Breaks the plane!']), c];
  if (y >= S.toGo) return [y >= 20 ? 'BIG PLAY' : 'FIRST DOWN', y >= 20 ? `Bursts through for ${y}` : `Picks up the first · ${yd(y)}`, c];
  return [(y >= 0 ? '+' : '') + y + ' YDS', y < 0 ? 'Dropped for a loss' : y === 0 ? 'Stuffed at the line' : `${yd(y)} run`, c];
}
function endPlay(res) {
  if (S.result) return;
  if (res.type === 'int') return startIntReturn(res.by);
  S.result = res; S.phase = 'result'; S.resultTimer = 2.0;
  showPresnapUI(false);
  const L = losZ();
  let big = '', small = '', card = null;
  if (res.type === 'catch' || res.type === 'run') {
    const yds = Math.round(L - res.z);
    res.yards = Math.max(-99, Math.min(yds, 100 - S.ballOn));
    if (res.type === 'catch') S.drive.passYds += res.yards; else S.drive.rushYds += res.yards;
    if (S.ballOn + res.yards >= 100) res.td = true;
    [big, small, card] = resultCall(res);
    if (res.oob && !res.td) small += ' · out of bounds';
    if (!S.twoPt && !res.td && !res.oob && Math.random() < Math.max(0.004, 0.014 - (ovrOf(res.label) - 80) * 0.0006) * wxf().fum) { // ball carrier coughs it up
      res.fumble = true; res.lost = Math.random() < 0.5;
      big = 'FUMBLE!'; small = `Coughs it up · ${res.lost ? 'recovered by the defense' : 'you recover'}`;
    }
  } else if (res.type === 'inc') {
    big = 'INCOMPLETE'; res.yards = 0;
    const tg = S.ballFlight && S.ballFlight.target;
    small = [res.why || '', tg && !S.ballFlight.away ? `intended for ${playerName(tg)}` : ''].filter(Boolean).join(' · ');
  }
  else if (res.type === 'int') { big = 'INTERCEPTED'; small = 'Defense takes it away'; S.drive.int++; }
  else if (res.type === 'sack') {
    res.yards = Math.round(L - S.qb.z); big = 'SACKED'; small = `${res.yards} yds`; S.drive.sacks++;
    flashHit();
    if (GM) GM.sacks = (GM.sacks || 0) + 1;
    const fumP = Math.min(0.3, 0.06 + 0.035 * ((GM && GM.sacks) || 1)); // a beat-up QB gets stripped more often
    if (Math.random() < fumP) { res.fumble = true; res.lost = Math.random() < 0.55; big = 'STRIP SACK'; small = res.lost ? 'Fumble! The defense recovers' : 'Fumble! You fall on it'; }
  } else if (res.type === 'delay') { big = 'FLAG'; small = 'Delay of game · 5 yds'; res.yards = -Math.min(5, Math.floor(S.ballOn / 2)); }
  if (res.td) { S.drive.td++; if (res.type === 'catch') S.drive.ptd++; }
  if (res.td && S.carrier) { // the scorer celebrates, teammates join him, the defense pulls up
    const e = S.carrier.e; const kinds = ['spike', 'spike', 'jumps', 'spin', 'crowd']; // spikes are the most common
    S.cele = { e, t0: S.t, kind: kinds[(Math.random() * kinds.length) | 0], vx: e.vx, vz: e.vz, ball: null };
    S.resultTimer = 4.2;
  }
  if (GM) GM.running = !(res.type === 'inc' || res.oob || res.type === 'delay' || res.td);
  if (S.carrier && (res.type === 'catch' || res.type === 'run')) S.drive.fpts = Math.round(((S.drive.fpts || 0) + fantasyPts()) * 10) / 10;
  if (S.dc && res.type !== 'delay' && !res.td) small += (small ? ' · ' : '') + 'vs ' + S.dc.name;
  // tackle animation
  if ((res.type === 'catch' || res.type === 'run') && !res.oob && !res.td && S.carrier) tackleFx(S.carrier.e);
  if (res.label === 'QB' && !res.oob && !res.td && res.by) { flashHit(); startFall(res.by, S.qb.x - res.by.x, S.qb.z - res.by.z, { toward: true, dur: 0.38, slide: 2.5 }); }
  if (res.type === 'sack') { const q = { x: S.qb.x, z: S.qb.z }; const [d] = nearestOf([...dl, ...defs], q); if (d) startFall(d, q.x - d.x, q.z - d.z, { toward: true, dur: 0.38, slide: 2.5 }); }
  if (S.twoPt && res.type !== 'delay') { big = res.td ? 'TWO-POINT GOOD' : 'NO GOOD'; small = res.td ? (res.type === 'run' ? 'Pushes it across' : 'Caught in the end zone') : 'Two-point try fails'; card = null; }
  showBanner(big, small); showStatCard(card);
  // crowd energy
  const homeO = !GM || GM.cfg.home;
  const good = res.td ? 1 : (res.type === 'catch' || res.type === 'run') ? (res.yards >= 15 ? 0.8 : res.yards >= S.toGo ? 0.45 : 0) : 0;
  const bad = res.type === 'sack' ? 0.85 : res.type === 'inc' ? 0.25 : 0;
  if (good) crowdHype(homeO ? good : good * 0.3);
  if (bad) crowdHype(homeO ? bad * 0.3 : bad);
  // sounds
  const oob = res.oob;
  if (res.td) { sfx.cheer(1.4); sfx.whistle(0.4); }
  else if (res.type === 'catch' || res.type === 'run') {
    if (!oob) sfx.tackle();
    sfx.whistle(0.35);
    if (res.yards >= 15) sfx.cheer(0.9); else if (res.yards >= S.toGo) sfx.cheer(0.5);
  }
  else if (res.type === 'inc') sfx.whistle(0.3);
  else if (res.type === 'int') { sfx.groan(); sfx.whistle(0.6); }
  else if (res.type === 'sack') { sfx.hit(1); sfx.hit(0.8, 0.05); sfx.cheer(0.5); sfx.whistle(0.5); }
  else if (res.type === 'delay') sfx.whistle(0);
}

function applyResult() {
  const r = S.result;
  if (S.twoPt) {
    if (r.type === 'delay') { S.ballOn += r.yards; S.toGo -= r.yards; S.keepPlay = false; setupPlay(); return; }
    return finishTwoPt(!!r.td);
  }
  if (r.td) { S.session.points += 6; return afterTouchdown(); }
  if (r.type === 'delay') { S.ballOn += r.yards; S.toGo -= r.yards; S.keepPlay = false; return nextSnap(); }
  S.ballOn += r.yards;
  if (r.fumble && r.lost && S.ballOn > 0) return driveOver('Fumble', r.type === 'sack' ? 'Strip sack. Their defense jumps on it.' : 'Lost fumble. Their ball.', { oppStart: Math.max(1, 100 - S.ballOn) });
  if (S.ballOn <= 0) return driveOver('Safety', 'Tackled in your own end zone. Two points for them.', { safety: true });
  if (r.yards >= S.toGo) { S.down = 1; S.toGo = Math.min(10, 100 - S.ballOn); }
  else { S.down++; S.toGo -= r.yards; }
  const kick = clockKick(); if (kick) return kick();
  if (S.down > 4) return driveOver('Turnover on downs', 'Came up short on 4th down.', { oppStart: 100 - S.ballOn });
  if (S.down === 4 && !(GM && GM.clock <= 0)) {
    const call = fourthDownCall(S.toGo, S.ballOn);
    if (call.call === 'punt') {
      const land = S.ballOn + 36 + Math.round(Math.random() * 12);
      return driveOver('Punt', 'The coach sends out the punt team.', { oppStart: land >= 100 ? 20 : Math.max(4, 100 - land) });
    }
    if (call.call === 'fg') {
      if (call.made) S.session.points += 3;
      return driveOver(call.made ? 'Field goal is good' : 'Field goal missed', `${call.dist}-yard attempt.`, { oppStart: call.made ? 25 : Math.max(20, 107 - S.ballOn) });
    }
    nextSnap(); if (S.phase === 'presnap') { showBanner('GOING FOR IT', 'Coach keeps the offense on the field'); S.bannerHold = 1.6; }
    return;
  }
  nextSnap();
}
// between plays: a running clock loses huddle time; at 0:00 the quarter ends
// ---------------- timeouts: the coaches call them, using standard NFL late-half clock management ----------------
// 3-min quarters: 2 per half (2-min: 1, 5-min: 3). Late in a half, a trailing or tied offense stops the clock after
// plays that stay in bounds, a trailing defense uses its timeouts to get the ball back, and before halftime an offense
// in scoring range saves time. Early in halves nobody burns one.
function timeoutsPerHalf() { const q = GM.cfg.qLen || 3; return q <= 2 ? 1 : q >= 5 ? 3 : 2; }
function resetTimeouts() { const n = timeoutsPerHalf(); GM.to = { me: n, opp: n }; }
const lateWindow = () => Math.max(40, GM.Q * 0.42); // the "final two minutes", scaled to quarter length
function myScoreNow() { return GM.my + (S.session.points - (GM.ptsSeen || 0)); }
function coachTimeout() {
  if (!GM || !GM.running || GM.clock <= 0 || !GM.to) return null;
  const late = GM.q === 2 || GM.q >= 4; if (!late) return null;
  const W = lateWindow(), diff = myScoreNow() - GM.opp;
  if (GM.to.me > 0) {
    if (GM.q >= 4 && diff <= 0 && GM.clock <= W) return 'me';                 // trailing or tied: stop the clock
    if (GM.q === 2 && GM.clock <= W * 0.75 && S.ballOn >= 35) return 'me';     // points before the half
  }
  if (GM.to.opp > 0 && GM.q >= 4) {
    if (diff > 0 && diff <= 16 && GM.clock <= W * 1.8) return 'opp';           // they need the ball back
    if (diff === 0 && GM.clock <= W * 0.6 && Math.random() < 0.5) return 'opp';
  }
  return null;
}
function callTimeout(who) {
  GM.to[who]--; GM.running = false;
  const t = who === 'me' ? GM.cfg.me : GM.cfg.opp, n = GM.to[who];
  sfx.whistle(0.1); updateScoreboard();
  return [`TIMEOUT ${t.abbr}`, `${n ? n + ' left' : 'Last one'} this half · ${fmtClock(GM.clock)} ${qName(GM.q)}`];
}
function nextSnap() {
  let toCall = null;
  const who = coachTimeout(); if (who) toCall = callTimeout(who);
  if (GM && GM.running) {
    const twoMin = (GM.q === 2 || GM.q >= 4) && GM.clock < 120;
    GM.clock = Math.max(0, GM.clock - (twoMin ? 3 : 8));
  }
  if (GM && GM.clock <= 0) return periodExpired();
  setupPlay();
  if (toCall) { showBanner(toCall[0], toCall[1]); S.bannerHold = 1.8; }
}
// time's almost up in the half: if a field goal is makeable (and in the 4th, actually helps), send out the kicker now.
// A running clock gets stopped with a timeout first if one's left.
function clockKick() {
  if (!GM || !(GM.q === 2 || GM.q >= 4) || GM.clock <= 0) return null;
  const left = GM.clock - (GM.running ? 7 : 0); // what's left once the huddle runoff is taken
  if (left > 21) return null;
  const c = fourthDownCall(99, S.ballOn, 1, () => 0.999); if (c.call !== 'fg') return null;
  const diff = myScoreNow() - GM.opp;
  if (GM.q >= 4 && diff < -3) return null; // a field goal doesn't help: keep going for the touchdown
  if (GM.q >= 4 && GM.q <= 4 && diff > 0 && GM.clock > 15) return null; // ahead: just run the clock
  return () => {
    let note = '';
    if (GM.running && GM.to && GM.to.me > 0) { GM.to.me--; GM.running = false; note = 'Timeout to stop the clock. '; }
    else if (GM.running) GM.clock = Math.max(1, GM.clock - 6);
    const make = Math.max(0.15, Math.min(0.99, 1.02 - Math.max(0, c.dist - 30) * 0.022)), made = Math.random() < make;
    if (made) S.session.points += 3;
    GM.clock = Math.max(0, GM.clock - 5);
    driveOver(made ? 'Field goal is good' : 'Field goal missed', `${note}Out comes the kicker with ${fmtClock(GM.clock + 5)} left: ${c.dist}-yard try.`, { oppStart: made ? 25 : Math.max(20, 107 - S.ballOn) });
  };
}
function forcedKick() {
  // 10-play cap: kick if in range, otherwise punt (never go for it)
  const c = fourthDownCall(99, S.ballOn, 1, () => 0.999);
  if (c.call !== 'fg') return { call: 'punt' };
  const make = Math.max(0.15, Math.min(0.99, 1.02 - Math.max(0, c.dist - 30) * 0.022));
  return { call: 'fg', dist: c.dist, made: Math.random() < make };
}

// ---------------- after a touchdown: kick the extra point or go for two ----------------
const xpChance = () => ({ clear: 0.94, rain: 0.9, snow: 0.87 })[WX] || 0.94;
const TWO_GO = new Set([-2, -5, -9, -10, -12, 1, 5, 12]); // the standard late-game chart: score margin after the six
function analystTake(diff) {
  const late = GM && (GM.q >= 4 && GM.clock <= GM.Q * 0.6);
  if (!late) return '';
  const t = { '-2': 'You HAVE to go for two. Tie the game!', '-1': 'Kick it and tie, or go win it right here? Gutsy call either way.',
    '1': 'Up one. Two makes it a field goal lead.', '-5': 'Down five. Get two and a field goal ties it.' }[diff];
  return t ? `${ANALYST.name}: "${t}"` : '';
}
function afterTouchdown() {
  const diff = GM ? myScoreNow() - GM.opp : 0;
  // walk-off touchdown in overtime, or a game-ending score where the try can't matter: no try
  if (GM && ((GM.q >= 5 && diff > 0) || (GM.q >= 4 && GM.clock <= 0 && Math.abs(diff) >= 3)))
    return driveOver('Touchdown!', GM.q >= 5 ? 'Game over. No need for the extra point.' : 'Six points. No need to try the extra point.');
  S.phase = 'driveover'; hideAlert(); showPresnapUI(false);
  document.getElementById('driveTitle').textContent = 'Touchdown!';
  const take = analystTake(diff);
  document.getElementById('driveSub').textContent = take || 'Six points. Kick the extra point or go for two?';
  const sc = GM ? `${GM.cfg.me.abbr} ${myScoreNow()} – ${GM.opp} ${GM.cfg.opp.abbr}` : `${S.session.points} pts`;
  document.getElementById('driveStats').innerHTML = [[sc, 'Score'], [Math.round(xpChance() * 100) + '%', 'Kick makes'], ['2 yds', 'Go for 2']]
    .map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
  document.getElementById('nextDrive').textContent = 'Kick XP';
  const alt = document.getElementById('altDrive'); alt.style.display = ''; alt.textContent = 'Go for 2';
  S.patNext = kickXP;
  alt.onclick = () => { alt.style.display = 'none'; S.patNext = null; document.getElementById('driveOv').classList.remove('show'); startTwoPt(); };
  document.getElementById('driveOv').classList.add('show');
}
function kickXP() {
  const made = Math.random() < xpChance();
  if (made) S.session.points += 1; else sfx.groan();
  driveOver('Touchdown!', made ? 'Six points, plus the extra point.' : `Extra point is no good${WX !== 'clear' ? ' on the slick field' : ''}!`);
}
function startTwoPt() {
  S.twoPt = { before: { ...S.drive }, ballOn: S.ballOn };
  S.ballOn = 98; S.down = 1; S.toGo = 2; S.keepPlay = false;
  if (GM) GM.running = false;
  setupPlay(); showBanner('TWO-POINT TRY', 'Get it in from the 2'); S.bannerHold = 1.6;
}
function finishTwoPt(good) {
  S.drive = S.twoPt.before; S.twoPt = null;
  if (good) { S.session.points += 2; S.drive.tpc = (S.drive.tpc || 0) + 1; }
  driveOver('Touchdown!', good ? 'Six points, and the two-point try is good!' : 'Six points. The two-point try comes up short.');
}
// the other team after their touchdown: usually kicks, goes for two off the chart late (and now and then early)
function oppConversion() {
  const diff = GM.opp + 6 - GM.my, late = GM.q >= 4 || (GM.q === 3 && GM.clock < GM.Q * 0.3);
  if ((late && TWO_GO.has(diff)) || Math.random() < 0.04) {
    const good = Math.random() < 0.48;
    return { pts: good ? 2 : 0, note: good ? 'Two-point try good' : 'Two-point try failed' };
  }
  const made = Math.random() < xpChance();
  return { pts: made ? 1 : 0, note: made ? '' : 'Extra point missed' };
}

function driveOver(title, sub, opts = {}) {
  S.phase = 'driveover'; S.session.drives++; hideAlert();
  if (GM) return gameDriveOver(title, sub, opts);
  document.getElementById('nextDrive').textContent = 'Next drive';
  document.getElementById('driveTitle').textContent = title;
  document.getElementById('driveSub').textContent = `${sub}  Session: ${S.session.points} pts in ${S.session.drives} drive${S.session.drives > 1 ? 's' : ''}.`;
  const d = S.drive;
  document.getElementById('driveStats').innerHTML = [
    [`${d.comp}/${d.att}`, 'Comp/Att'], [d.passYds, 'Pass yds'], [d.rushYds, 'Rush yds'],
    [d.td, 'TD'], [d.int, 'INT'], [(d.fpts || 0).toFixed(1), 'Fantasy pts'],
  ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
  document.getElementById('driveOv').classList.add('show');
  showPresnapUI(false);
}

// ---------------- interception return: you chase as the QB ----------------
function startIntReturn(by) {
  S.result = { type: 'int' }; S.phase = 'intret'; S.drive.int++; hideAlert();
  S.ret = { e: by, t: 0, stun: new Map(), immune: new Map(), cd: new Map(), react: new Map(), qbStun: 0, done: false, endTimer: 0, six: false };
  S.ballFlight = null; S.throwQ = null; S.carrier = null;
  if (ball.parent === camera) { camera.remove(ball); scene.add(ball); }
  ball.userData.carry = by;
  showPresnapUI(false);
  showBanner('INTERCEPTED!', 'Chase him down! Drag to steer'); S.bannerHold = 1.8;
  sfx.groan();
}
const clampX = (x, m = 1.5) => Math.max(-HALF_W + m, Math.min(HALF_W - m, x));
function simReturn(dt) {
  const R = S.ret, e = R.e; R.t += dt; const t = R.t;
  const pursuers = [...Object.values(recv), ...ol];
  const all = [...pursuers, ...defs, ...dl];
  if (R.done) {
    for (const p of all) { if (p.fall) continue; p.vx *= 0.9; p.vz *= 0.9; p.x += p.vx * dt; p.z += p.vz * dt; }
    ball.position.set(e.x + 0.2, R.six ? 1.25 : 0.4, e.z);
    R.endTimer -= dt; if (R.endTimer <= 0) finishReturn();
    return;
  }
  const qbEnt = { x: S.qb.x, z: S.qb.z, isQB: true };
  const active = (p) => (p.isQB ? R.qbStun : (R.stun.get(p) || 0)) <= t;
  const threats = [...pursuers.filter(active), ...(active(qbEnt) ? [qbEnt] : [])];
  // returner: head for the end zone you're defending (+z), cut away from the closest chaser
  let nd = null, ndd = 99;
  for (const p of threats) { const dd = Math.hypot(p.x - e.x, p.z - e.z); if (dd < ndd) { ndd = dd; nd = p; } }
  let tx = e.x * 0.92, tz = e.z + 10;
  if (nd && ndd < 7 && nd.z > e.z - 2) tx = e.x + ((e.x - nd.x) >= 0 ? 4 : -4);
  if (R.z0 === undefined) R.z0 = e.z;
  const tire = Math.max(0.85, 1 - Math.max(0, e.z - R.z0 - 25) * 0.006);
  moveToward(e, clampX(tx), tz, Math.min(1, 0.35 + t * 1.3) * 6.8 * DIFF[difficulty].defSpeed * tire, dt, 0.05);
  // your players chase
  for (const p of pursuers) {
    if (!active(p)) { p.vx *= 0.85; p.vz *= 0.85; p.engaged = true; continue; }
    p.engaged = false;
    if (!R.react.has(p)) R.react.set(p, 0.35 + Math.random() * 0.45); // a beat to realize it's a pick
    if (t < R.react.get(p)) { p.vx *= 0.9; p.vz *= 0.9; p.x += p.vx * dt; p.z += p.vz * dt; continue; }
    const sp = ol.includes(p) ? 5.4 : p.kind === 'TE' ? 6.3 : p.kind === 'RB' ? 6.8 : 7.0;
    const lead = Math.min(1.2, Math.hypot(e.x - p.x, e.z - p.z) / sp) * 0.6;
    moveToward(p, e.x + e.vx * lead, e.z + e.vz * lead, sp * Math.min(1, 0.4 + t), dt, 0.05);
    if (Math.hypot(p.x - e.x, p.z - e.z) < 0.85 && (R.immune.get(p) || 0) <= t) {
      if (Math.random() < (ol.includes(p) ? 0.35 : 0.45)) return tackleReturner(false, false, p);
      R.immune.set(p, t + 0.8); sfx.hit(0.7); sfx.ooh(); showBanner('', 'Broken tackle!'); S.bannerHold = 0.7;
    }
  }
  // everyone else on defense blocks for him
  for (const d of [...defs, ...dl]) {
    if (d === e) continue;
    let thr = null, best = 99;
    for (const p of threats) {
      const toRet = Math.hypot(p.x - e.x, p.z - e.z); if (toRet > 18) continue;
      const sc = toRet + Math.hypot(p.x - d.x, p.z - d.z) * 0.6; if (sc < best) { best = sc; thr = p; }
    }
    if (!thr || (R.cd.get(d) || 0) > t) { d.vx *= 0.9; d.vz *= 0.9; d.engaged = (R.cd.get(d) || 0) > t; continue; }
    d.engaged = false;
    const ax = e.x - thr.x, az = e.z - thr.z, al = Math.hypot(ax, az) || 1;
    moveToward(d, thr.x + ax / al * 0.8, thr.z + az / al * 0.8, dl.includes(d) ? 4.8 : 6.2, dt, 0.08);
    if (Math.hypot(d.x - thr.x, d.z - thr.z) < 0.9 && Math.random() < dt * (thr.isQB ? 1.5 : 3)) {
      R.cd.set(d, t + 1.3);
      if (thr.isQB) { R.qbStun = t + 1.1; S.shake = 0.5; flashHit(); showBanner('', 'You got blocked!'); S.bannerHold = 0.9; sfx.hit(1); }
      else { R.stun.set(thr, t + 1.0); sfx.hit(0.6); }
    }
  }
  // you: run where you're looking
  if (R.qbStun <= t) {
    const sp = (5.6 + QB.mobility * 0.18) * Math.min(1, 0.3 + t * 1.5);
    S.qb.x = clampX(S.qb.x - Math.sin(S.yaw) * sp * dt, 0.5);
    S.qb.z = Math.max(-58, Math.min(58, S.qb.z - Math.cos(S.yaw) * sp * dt));
    if (Math.hypot(S.qb.x - e.x, S.qb.z - e.z) < 1.6 && (R.immune.get('qb') || 0) <= t) { // diving range
      if (Math.random() < 0.85) return tackleReturner(true);
      R.immune.set('qb', t + 0.8); sfx.hit(0.8); showBanner('', 'He shook you!'); S.bannerHold = 0.8;
    }
  }
  ball.position.set(e.x + 0.2, 1.25, e.z); ball.rotation.set(0, 0, 0);
  if (e.z >= 50) {
    R.done = true; R.six = true; R.endTimer = 2.4; e.vx = e.vz = 0;
    showBanner('PICK SIX', 'Returned all the way'); S.bannerHold = 0;
    if (GM && GM.cfg.home) sfx.groan(); else sfx.cheer(1.3);
    sfx.whistle(0.5);
  } else if (Math.abs(e.x) > HALF_W - 0.2 || t > 14) tackleReturner(false, true);
}
function tackleReturner(byQB, oob = false, by = null) {
  const R = S.ret; R.done = true; R.endTimer = 1.9;
  if (!oob) {
    if (byQB) startFall(R.e, R.e.x - S.qb.x, R.e.z - S.qb.z, { delay: 0.05 });
    else if (by) { startFall(by, R.e.x - by.x, R.e.z - by.z, { toward: true, dur: 0.4, slide: 3 }); startFall(R.e, R.e.x - by.x, R.e.z - by.z, { delay: 0.07 }); }
    else tackleFx(R.e, [...Object.values(recv), ...ol]);
  }
  if (!oob) sfx.tackle(); sfx.whistle(0.3);
  if (byQB) { S.shake = 0.45; sfx.cheer(0.6); }
  const opp = 50 + R.e.z;
  showBanner(byQB ? 'YOU MADE THE TACKLE' : oob ? 'OUT OF BOUNDS' : 'TACKLED', `Their ball at ${oppYardLabel(opp)}`); S.bannerHold = 0;
}
function oppYardLabel(y) {
  y = Math.round(y); const who = GM ? GM.cfg.opp.abbr : 'OPP';
  return y === 50 ? 'midfield' : y < 50 ? `the ${who} ${y}` : `your ${100 - y}`;
}
function finishReturn() {
  if (!S.ret.replayed) { S.ret.replayed = true; if (maybeReplay(finishReturn)) return; }
  const R = S.ret; hideBanner();
  if (S.twoPt) return finishTwoPt(false);
  if (R.six) return driveOver('Pick six', 'Intercepted and returned for a touchdown.', { pickSix: true });
  const opp = Math.max(1, Math.min(99, Math.round(50 + R.e.z)));
  driveOver('Intercepted', `Returned to ${oppYardLabel(opp)}.`, { oppStart: opp });
}

// ---------------- flea flicker: handoff, then the RB pitches it back ----------------
function fleaStep(t, L) {
  const F = S.flea, rb = recv.RB;
  if (F.stage === 'out' && t >= 0.35) { // handoff (for show)
    if (ball.parent === camera) { camera.remove(ball); scene.add(ball); }
    ball.userData.carry = rb; F.stage = 'rb'; sfx.catch();
  } else if (F.stage === 'rb' && t >= 1.2) { // pitch back to the QB
    ball.userData.carry = null;
    F.toss = { from: new THREE.Vector3(rb.x, 1.2, rb.z), t0: t, T: 0.45 }; F.stage = 'toss'; sfx.throw();
    rb.state = 'block';
  } else if (F.stage === 'toss') {
    const T = F.toss, k = Math.min(1, (t - T.t0) / T.T);
    ball.position.set(T.from.x + (S.qb.x + 0.2 - T.from.x) * k, 1.2 + Math.sin(k * Math.PI) * 1.6 + (1.6 - 1.2) * k, T.from.z + (S.qb.z - 0.6 - T.from.z) * k);
    if (k >= 1) { scene.remove(ball); camera.add(ball); ball.position.copy(HAND_POS); F.stage = 'back'; F.backT = t; sfx.catch(); showBanner('', 'Ball\'s back. Let it fly!'); S.bannerHold = 0.9; }
  }
}

// ---------------- ball carrier in the open field (runs and catches) ----------------
// how a carrier beats a tackle: big backs and tight ends mostly stiff-arm, everyone else mostly jukes away from the tackler
function breakMove(e, C, d, t) {
  const big = C.label === 'Y' || C.label === 'RB';
  if (Math.random() < (big ? 0.6 : 0.3)) { e.stiffUntil = t + 0.6; return; }
  const f = e.face ?? Math.PI, lx = Math.cos(f), lz = -Math.sin(f); // his left (+X of the model) in world space
  const dir = (d.x - e.x) * lx + (d.z - e.z) * lz > 0 ? -1 : 1;       // tackler on his left: cut right, and vice versa
  e.juke = { t0: t, dir, wx: lx * dir, wz: lz * dir };
}
function runContact(e, C, t, tacklers, brokeP) {
  let nd = null, ndd = 99;
  for (const d of tacklers) { if (C.broke.has(d) && d.brokeUntil > t) continue; const dd = Math.hypot(d.x - e.x, d.z - e.z); if (dd < ndd) { ndd = dd; nd = d; } }
  if (nd && ndd < 1.1) {
    if (!C.broke.has(nd) && Math.random() < brokeP) { C.broke.add(nd); nd.brokeUntil = t + 0.6; showBanner('', 'Broken tackle!'); S.bannerHold = 0.8; sfx.hit(0.8); sfx.ooh(); breakMove(e, C, nd, t); }
    else { endPlay({ type: C.kind === 'run' ? 'run' : 'catch', z: e.z, label: C.label }); return true; }
  }
  return false;
}
function openFieldRun(e, C, t, dt, tacklers, brokeP, speed) {
  let nd = null, ndd = 99;
  for (const d of tacklers) { if (C.broke.has(d) && d.brokeUntil > t) continue; const dd = Math.hypot(d.x - e.x, d.z - e.z); if (dd < ndd) { ndd = dd; nd = d; } }
  let tx = e.x, tz = e.z - 10;
  if (nd && ndd < 5 && ndd > 1.6 && nd.z < e.z + 1) tx += (e.x - nd.x) >= 0 ? 3 : -3; // cut away from the closest defender
  tx = Math.max(-HALF_W + 1, Math.min(HALF_W - 1, tx));
  const run = Math.max(0, C.catchZ - e.z); // runners tire the farther they carry it; defenders don't
  steerToward(e, tx, tz, speed * Math.max(0.72, 1 - Math.max(0, run - 5) * 0.012), dt, C.kind === 'yac' ? 3.0 : 5.0);
  if (e.juke) { const jt = t - e.juke.t0; if (jt > 0.2 && jt < 0.47) { e.x += e.juke.wx * 6 * dt; e.z += e.juke.wz * 6 * dt; } }
  e.x = Math.max(-HALF_W - 0.5, Math.min(HALF_W + 0.5, e.x));
  runContact(e, C, t, tacklers, brokeP);
}

// ---------------- per-frame simulation ----------------
function update(dt) {
  S.now += dt;
  if (S.phase === 'presnap') {
    S.playClock -= dt;
    // blitz tells: some blitzers creep toward the line while you read the defense
    for (const d of defs) {
      if (d.creepTo && S.playClock < 15) moveToward(d, d.creepTo.x, d.creepTo.z, 1.8, dt, 0.6);
      else { d.vx = d.vz = 0; }
    }
    stepMotion(dt);
    if (S.playClock <= 0) { closeAudible(); endPlay({ type: 'delay' }); }
  }
  // game clock: runs during plays, and between plays after a play that stays in bounds
  if (GM && GM.clock > 0 && !S.twoPt && (S.phase === 'live' || S.phase === 'intret' || (S.phase === 'presnap' && GM.running))) {
    GM.clock = Math.max(0, GM.clock - dt);
    if (GM.clock <= 0 && S.phase === 'presnap') { closeAudible(); periodExpired(); return; }
  }
  if (S.phase === 'intret') simReturn(dt);
  if (S.phase === 'live' || S.phase === 'result') simulate(dt);
  if (S.phase === 'result' && S.cele) stepCele(dt);
  if (S.phase === 'result') {
    S.resultTimer -= dt;
    if (S.resultTimer <= 0) { hideBanner(); if (!maybeReplay(applyResult)) applyResult(); }
  }
  if (S.bannerHold > 0) { S.bannerHold -= dt; if (S.bannerHold <= 0) hideBanner(); }
  if (S.rec && dt > 0 && (S.phase === 'live' || S.phase === 'result' || S.phase === 'intret')) { S.recT = (S.recT || 0) + dt; recordFrame(); }
  if (S.phase === 'replay') stepReplay(dt);
}

// ---------------- replays: record every frame of the play, show big plays from above ----------------
const _bp = new THREE.Vector3(), _hp = new THREE.Vector3();
function recordFrame() {
  if (S.rec.length > 60 * 16) return;
  const f = new Float32Array(REPLAY_ENTS.length * 5 + 4); f.t = S.recT; // real time of this frame
  qbBody.x = S.qb.x; qbBody.z = S.qb.z;
  REPLAY_ENTS.forEach((e, i) => { const r = e.rec || [0, 0]; f[i * 5] = e.x; f[i * 5 + 1] = e.z; f[i * 5 + 2] = e.engaged ? 1 : (e.mvCode || 0); f[i * 5 + 3] = r[0]; f[i * 5 + 4] = r[1]; });
  const n = REPLAY_ENTS.length * 5;
  if (ball.parent === camera) f[n + 3] = 0; else { ball.getWorldPosition(_bp); f[n] = _bp.x; f[n + 1] = _bp.y; f[n + 2] = _bp.z; f[n + 3] = 1; }
  S.rec.push(f);
}
function isBigPlay() {
  const r = S.result; if (!r || !S.rec || S.rec.length < 30 || devMode || S.twoPt) return false;
  if (r.type === 'int') return true;
  return !!r.td || ((r.type === 'catch' || r.type === 'run') && r.yards >= 20);
}
function replayCaption() {
  const r = S.result, play = PLAYS[S.playIdx];
  let big;
  if (r.type === 'int') big = S.ret && S.ret.six ? 'Pick six' : 'Intercepted';
  else if (r.td) big = `${r.yards}-yard touchdown`;
  else big = `${r.yards}-yard ${r.type === 'run' ? 'run' : 'gain'}`;
  return { play: play.name, big, cov: S.dc ? S.dc.name : '' };
}
// score right after the play being replayed (drive points are only added to the game score when the drive ends)
function scoreAfterPlay() {
  if (!GM) return null; const r = S.result;
  return { my: GM.my + (S.session.points - (GM.ptsSeen || 0)) + (r.td ? (S.twoPt ? 2 : 6) : 0), opp: GM.opp + (r.type === 'int' && S.ret && S.ret.six ? 7 : 0), q: GM.q, clock: GM.clock };
}
function maybeReplay(then) {
  if (!isBigPlay()) return false;
  const h = { rec: S.rec, throwRec: S.throwRec, cap: replayCaption(), score: scoreAfterPlay(), los: losZ() };
  if (GM) (GM.highlights ||= []).push(h); // kept for the postgame highlight reel
  startReplay(h, then, 'Next play');
  return true;
}
function startReplay(h, then, nextLabel) {
  S.rec = h.rec; S.throwRec = h.throwRec;
  S.replay = { i: 0, time: 0, then, prevPhase: S.phase, focus: null, done: false, los: h.los };
  S.phase = 'replay';
  const c = h.cap;
  document.getElementById('rpPlay').textContent = c.play;
  document.getElementById('rpBig').textContent = c.big;
  document.getElementById('rpCov').textContent = c.cov;
  document.getElementById('rpCovRow').style.display = c.cov ? '' : 'none';
  document.getElementById('rpNext').textContent = nextLabel;
  const sb = document.getElementById('rpScore');
  if (h.score && GM) {
    sb.innerHTML = `<span>${GM.cfg.me.abbr} <b>${h.score.my}</b></span><span class="d">–</span><span><b>${h.score.opp}</b> ${GM.cfg.opp.abbr}</span><small>${qName(Math.min(h.score.q, 5))} · ${fmtClock(h.score.clock)}</small>`;
    sb.style.display = '';
  } else sb.style.display = 'none';
  document.getElementById('replayOv').classList.add('show');
  document.body.classList.add('replaying');
  qbBody.p.root.visible = true;
  hideBanner(); hideAlert();
}
// after the final whistle: every big play of the game, in order, with the score at that moment
function playHighlights(list, i, done) {
  if (i >= list.length) { document.getElementById('rpTag').textContent = 'REPLAY'; return done(); }
  document.getElementById('rpTag').textContent = `HIGHLIGHTS ${i + 1}/${list.length}`;
  ['driveOv', 'oppOv'].forEach((id) => document.getElementById(id).classList.remove('show'));
  startReplay(list[i], () => playHighlights(list, i + 1, done), i === list.length - 1 ? 'Done' : 'Next highlight');
}
function stepReplay(dt) {
  const R = S.replay, rec = S.rec;
  // play back in real time, whatever frame rate the play was recorded at
  R.time += dt;
  while (R.i < rec.length - 1 && rec[R.i + 1].t <= R.time) R.i++;
  const k = R.i, f = rec[k], back = Math.max(0, k - 3), fp0 = rec[back];
  const span = Math.max(1 / 60, f.t - fp0.t);
  REPLAY_ENTS.forEach((e, j) => {
    e.x = f[j * 5]; e.z = f[j * 5 + 1]; e.engaged = f[j * 5 + 2] > 0.5 && f[j * 5 + 2] < 1.5; e.rpMv = f[j * 5 + 2]; e.rpTilt = f[j * 5 + 3]; e.rpFace = f[j * 5 + 4];
    e.vx = (f[j * 5] - fp0[j * 5]) / span; e.vz = (f[j * 5 + 1] - fp0[j * 5 + 1]) / span;
  });
  const n = REPLAY_ENTS.length * 5;
  const th = S.throwRec, rt = th ? R.time - th.t : 99; R.throwT = rt;
  if (ball.parent === camera) { camera.remove(ball); scene.add(ball); }
  if (f[n + 3] > 0.5) {
    ball.position.set(f[n], f[n + 1], f[n + 2]); ball.visible = true;
    if (rt >= 0 && rt < 0.14 && qbBody.p.handPos) { qbBody.p.handPos(_hp); ball.position.lerp(_hp, 1 - rt / 0.14); } // leaves from his hand
  } else if (th && rt > -0.6 && rt < 0 && qbBody.p.handPos) { qbBody.p.handPos(ball.position); ball.visible = true; } // in his hand during the wind-up
  else ball.visible = false;
  if (R.i >= rec.length - 1 && !R.done) { R.done = true; R.hold = 1.2; }
}
// ---------------- touchdown celebrations ----------------
function stepCele(dt) {
  const C = S.cele, e = C.e, ct = S.t - C.t0;
  // the scorer coasts a few steps deeper into the end zone, then celebrates
  if (ct < 0.8) { const k = Math.max(0, 1 - ct / 0.8); e.x += C.vx * k * dt; e.z = Math.max(-58.5, e.z + C.vz * k * dt); e.vx = C.vx * k; e.vz = C.vz * k; }
  else { e.vx = e.vz = 0; }
  const a = ct - 0.8; e.jumpY = 0; e.celeArm = null; e.celeFace = undefined; e.celeT = a;
  if (a > 0) {
    if (C.kind === 'jumps') { e.jumpY = a < 2.2 ? Math.max(0, Math.sin(a * 7.5)) * 0.55 : 0; e.celeArm = 'up'; }
    else if (C.kind === 'spin') { e.celeFace = Math.PI + Math.min(a, 1.1) * 9; e.jumpY = a < 1.1 ? Math.abs(Math.sin(a * 9)) * 0.18 : 0; e.celeArm = a > 0.9 ? 'pump' : 'up'; }
    else if (C.kind === 'crowd') { e.celeFace = e.x >= 0 ? Math.PI / 2 : -Math.PI / 2; e.jumpY = Math.abs(Math.sin(a * 5)) * 0.12; e.celeArm = 'up'; }
    else if (C.kind === 'spike') {
      if (a < 0.75) e.celeSpike = a - 0.45; else { e.celeSpike = undefined; e.celeArm = 'one'; }
      if (!C.ball && a >= 0.45) { // release: the ball slams into the turf and bounces
        ball.userData.carry = null; const p = new THREE.Vector3(); if (e.p.handPos) e.p.handPos(p); else p.set(e.x, 2, e.z);
        C.ball = { x: p.x, y: p.y, z: p.z, vx: (Math.random() - 0.5) * 2, vy: -9, vz: -1.5, spin: 0 };
      }
    }
  }
  if (C.ball) { // bouncing ball
    const b = C.ball; b.vy -= 22 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.spin += dt * 12;
    if (b.y < 0.12) { b.y = 0.12; b.vy = Math.abs(b.vy) * 0.55; b.vx *= 0.7; b.vz *= 0.7; }
    if (ball.parent === camera) { camera.remove(ball); scene.add(ball); }
    ball.position.set(b.x, b.y, b.z); ball.rotation.set(b.spin, b.spin * 0.6, 0); ball.visible = true;
  }
  // teammates run to him and celebrate together
  let i = 0;
  for (const r of Object.values(recv)) {
    if (r === e || r.fall) continue;
    const ang = (i++ / 4) * Math.PI * 2 + 0.6; const tx = e.x + Math.cos(ang) * 1.5, tz = e.z + 1.2 + Math.sin(ang) * 1.3;
    const d = moveToward(r, tx, tz, 7.5, dt, 0.4);
    r.jumpY = 0; r.celeArm = null; r.celeFace = undefined;
    if (d < 0.8) { r.vx = r.vz = 0; r.celeFace = Math.atan2(e.x - r.x, e.z - r.z); r.jumpY = Math.max(0, Math.sin(ct * 8 + i * 1.7)) * 0.35; r.celeArm = 'up'; r.celeT = ct + i; }
  }
  // the defense pulls up and walks away from the party
  for (const d of [...defs, ...dl]) {
    if (d.fall) continue;
    const dx = d.x - e.x, dz = d.z - e.z, dd = Math.hypot(dx, dz);
    if (dd < 4.5 && ct > 0.4) moveToward(d, e.x + dx / (dd || 1) * 5, e.z + Math.abs(dz) / (dd || 1) * 5 + 1, 2.4, dt, 0.5);
    else { d.vx *= 0.9; d.vz *= 0.9; d.x += d.vx * dt; d.z += d.vz * dt; }
  }
}
function endReplay() {
  const R = S.replay; if (!R) return;
  S.replay = null; S.phase = R.prevPhase;
  document.getElementById('replayOv').classList.remove('show');
  document.body.classList.remove('replaying');
  qbBody.p.root.visible = false;
  for (const e of REPLAY_ENTS) e.rpTilt = undefined;
  resize(); // back to the first-person lens
  R.then();
}
document.getElementById('rpNext').onclick = () => endReplay();
document.getElementById('rpAgain').onclick = () => { if (S.replay) { S.replay.i = 0; S.replay.time = 0; S.replay.done = false; } };

function simulate(dt) {
  S.t += dt;
  const t = S.t; const L = losZ(); const live = S.phase === 'live'; const hadResult = !!S.result;
  // QB drop, then jog after the play once the ball is out and heading downfield (so you can see it)
  const jogTo = S.carrier ? S.carrier.e : (S.ballFlight ? { x: S.ballFlight.to.x, z: S.ballFlight.to.z } : null);
  if (!S.qbJog && jogTo && (S.cele || (S.carrier ? L - S.carrier.e.z > 6 : t - S.ballFlight.t0 > 0.6))) S.qbJog = true; // after a TD, jog over to the celebration
  const sackedNow = S.result && S.result.type === 'sack';
  const scrRun = S.scramble && live && !S.ballFlight && !S.throwQ && !sackedNow;
  if (scrRun) scrambleStep(t, L, dt);
  else if (S.qbJog && jogTo && !sackedNow) {
    const q = { x: S.qb.x, z: S.qb.z, vx: 0, vz: 0 }, tz = jogTo.z + 10;
    if (q.z > tz) { moveToward(q, jogTo.x * 0.5, tz, 4.6, dt, 0.6); S.qb.x = q.x; S.qb.z = q.z; }
  } else if (S.scramble) { /* planted to throw, or down */ }
  else if (!sackedNow && S.boot && t > 0.45 && !S.ballFlight) {
    // bootleg: sell the fake, then roll out
    const q = { x: S.qb.x, z: S.qb.z, vx: 0, vz: 0 };
    moveToward(q, S.boot * 11, L + QB_DEPTH + 0.6, 5.2 + QB.mobility * 0.15, dt, 0.4); S.qb.x = q.x; S.qb.z = q.z;
  } else if (!sackedNow && !S.boot) S.qb.z = L + QB_DEPTH + Math.min(1, t / 0.6) * 1.6;
  else if (!sackedNow && S.boot && t <= 0.45) S.qb.z = L + QB_DEPTH + Math.min(1, t / 0.6) * 1.0;
  if (S.result && !hadResult) return; // tackled on the scramble this frame
  // flea flicker: handoff, pitch back to the QB
  if (S.flea && live) fleaStep(t, L);

  // throw release
  if (live && S.throwQ && t >= S.throwQ.at) launchBall();

  // receivers
  const f0 = S.ballFlight;
  const RC = S.carrier, runBlockers = RC && live && RC.kind === 'run';
  for (const r of Object.values(recv)) {
    if (r.fall) { r.hist.push({ t, x: r.x, z: r.z }); if (r.hist.length > 120) r.hist.shift(); continue; }
    if (runBlockers && r !== RC.e && (r.route === 'runBlock' || r.route === 'block')) {
      if (!r.target || !(r.target.blockedUntil > t - 0.05)) {
        let best = null, bd = 12;
        for (const d of defs) { if (d.blockedUntil > t) continue; const dd = Math.hypot(d.x - r.x, d.z - r.z); if (dd < bd && d.z < RC.e.z + 3) { bd = dd; best = d; } }
        r.target = best;
      }
      const d = r.target;
      if (d) {
        moveToward(r, d.x, d.z + 0.8, r.speed * 0.9, dt, 0.08);
        if (Math.hypot(d.x - r.x, d.z - r.z) < 1.1) { if (!(d.blockedUntil > t)) d.blockedUntil = t + 0.7 + Math.random() * 0.8; r.engaged = true; }
      } else { r.engaged = false; moveToward(r, r.x, r.z - 1, 2, dt); }
      r.hist.push({ t, x: r.x, z: r.z }); if (r.hist.length > 120) r.hist.shift();
      continue;
    }
    if (r.state === 'route') followRoute(r, dt);
    else if (r.state === 'block') {
      const b = r.pickup;
      if (b && b.mode === 'blitz' && live && !f0) {
        moveToward(r, b.x, b.z + 0.75, b.stuck ? 1.2 : 6.5, dt, 0.1);
        if (!b.stuck && Math.hypot(r.x - b.x, r.z - b.z) < 1.15) { b.stuck = true; b.pickedBy = r; r.engaged = true; sfx.hit(0.5); }
      } else { r.engaged = false; moveToward(r, S.qb.x + Math.sign(r.x || 1) * 1.2, S.qb.z - 1.4, 3, dt); }
    }
    else if (r.state === 'mesh') {
      if (t < (r.fake ? 0.9 : 1.3)) moveToward(r, S.qb.x + 0.7 * Math.sign(r.x || 1), L + 3.6, 5.5, dt);
      else { r.state = 'block'; }
    }
    else if (r.state === 'settle') {
      // drift inside the route's landing zone, sliding away from the closest defender
      let nd = null, ndd = 99;
      for (const d of defs) { const dd = Math.hypot(d.x - r.x, d.z - r.z); if (dd < ndd) { ndd = dd; nd = d; } }
      let tx = r.home.x + Math.sin(t * 1.3 + r.wob) * 1.2, tz = r.home.z + Math.cos(t * 0.9 + r.wob) * 0.8;
      if (nd && ndd < 4) { const ax = r.x - nd.x, az = r.z - nd.z, al = Math.hypot(ax, az) || 1; tx += ax / al * 2.5; tz += az / al * 1.5; }
      const ox = tx - r.home.x, oz = tz - r.home.z, ol2 = Math.hypot(ox, oz);
      if (ol2 > 3) { tx = r.home.x + ox / ol2 * 3; tz = r.home.z + oz / ol2 * 3; }
      tx = Math.max(-HALF_W + 1, Math.min(HALF_W - 1, tx));
      moveToward(r, tx, tz, 4, dt, 0.35);
    }
    else if (r.state === 'adjust') moveToward(r, r.adjustTo.x, r.adjustTo.z, r.speed, dt, 0.15);
    else if (r.state === 'flea') {
      if (t < 0.35) moveToward(r, S.qb.x + 0.7, L + 3.6, 5.5, dt, 0.1);       // to the mesh point
      else if (t < 1.15) moveToward(r, 1.4, L + 1.0, 5.2, dt, 0.1);          // sells the run
      else { r.vx *= 0.8; r.vz *= 0.8; }                                     // stops and pitches it back
    }
    else if (r.state === 'set') { r.vx = r.vz = 0; }
    r.hist.push({ t, x: r.x, z: r.z });
    if (r.hist.length > 120) r.hist.shift();
  }

  // ball carrier
  const C = S.carrier;
  if (C && live) {
    const e = C.e;
    if (C.kind === 'run') {
      // free tacklers: every DB/LB not locked up by a blocker, plus linemen who shed or got passed
      const tk = [...defs.filter((d) => !(d.blockedUntil > t)), ...dl.filter((d) => t > (d.shedAt ?? 1e9))];
      const brk = breakP('RB', { rookie: 0.28, pro: 0.2, allpro: 0.15, legend: 0.1 }[difficulty] ?? 0.2);
      if (e.z > L - 0.6) { moveToward(e, C.gapX, L - 1.4, 6.6, dt, 0.08); runContact(e, C, t, tk, brk); }
      else openFieldRun(e, C, t, dt, tk, brk, 7.0);
    } else {
      openFieldRun(e, C, t, dt, defs, breakP(C.label, 0.15), e.speed * 0.93); // run after the catch: TEs and stars break more tackles
    }
    if (S.result) return; // tackled this frame
    if (e.z <= -50) endPlay({ type: C.kind === 'run' ? 'run' : 'catch', z: e.z, label: C.label });
    if (Math.abs(e.x) > HALF_W) endPlay({ type: C.kind === 'run' ? 'run' : 'catch', z: e.z, label: C.label, oob: true });
  }

  // defenders
  const D = DIFF[difficulty];
  const f = S.ballFlight;
  for (const d of defs) {
    if (d.fall) continue;
    if (S.scramble && live && !f && !(d.stuck)) {
      const cover = d.mode === 'man' && !d.role2 && !pastLos(); // man defenders stay with their guy until you cross the line
      if (t >= d.scrGo && !cover) { chaseQB(d, d.speed * Math.min(1, 0.62 + (t - d.scrGo) * 0.35), dt); continue; } // turn and get going
      if (d.mode === 'blitz') { chaseQB(d, d.speed * 0.9, dt); continue; }
    }
    if (C && live) {
      // pursue the carrier (runs: converge on the tackle spot)
      if (C.kind === 'run') {
        const tr = t - (S.handoffAt || 0);
        if (d.blockedUntil > t) { d.engaged = true; d.vx *= 0.8; d.vz *= 0.8; d.x += d.vx * dt; d.z += d.vz * dt; }
        else if (tr < d.react + 0.15) { d.engaged = false; d.vx *= 0.85; d.vz *= 0.85; d.x += d.vx * dt; d.z += d.vz * dt; } // reading the play
        else if (C.broke.has(d) && d.brokeUntil > t) { d.engaged = false; d.vx *= 0.9; d.vz *= 0.9; }
        else {
          d.engaged = false;
          const e = C.e, lead = Math.min(1.2, Math.hypot(e.x - d.x, e.z - d.z) / d.speed) * 0.55;
          moveToward(d, e.x + e.vx * lead, e.z + e.vz * lead, d.speed, dt, 0.05);
        }
      } else if (!(C.broke && C.broke.has(d) && d.brokeUntil > t)) {
        const e = C.e; const lead = Math.hypot(e.x - d.x, e.z - d.z) / d.speed * 0.5;
        moveToward(d, e.x + e.vx * lead, e.z + e.vz * lead, d.speed, dt, 0.05);
      } else { d.vx *= 0.9; d.vz *= 0.9; }
      continue;
    }
    if (S.flea && live && !f && d.mode !== 'blitz' && defs.indexOf(d) >= 2 && (S.flea.stage !== 'back' || t < S.flea.backT + d.react * 0.6)) {
      const rb = recv.RB; // reading run: come downhill toward the back
      moveToward(d, d.x * 0.6 + rb.x * 0.4, Math.min(L - 2.2, Math.max(d.z, rb.z - 4)), d.speed * 0.75, dt, 0.2);
      continue;
    }
    if (d.mode === 'blitz' && live && !f && !S.handedOff) {
      const b = d.blitz;
      if (d.stuck) { d.engaged = true; const r = d.pickedBy; moveToward(d, r.x, r.z - 0.75, 1.0, dt, 0.2); continue; }
      if (t < b.go) moveToward(d, b.gx + Math.sin(t * 6 + d.num) * 0.3, b.gz, 6, dt, 0.15);
      else moveToward(d, S.qb.x, S.qb.z - 0.3, 7.2, dt, 0.05);
      if (Math.hypot(d.x - S.qb.x, d.z - S.qb.z) < 0.9) { S.throwQ = null; endPlay({ type: 'sack' }); S.shake = 0.6; return; }
      continue;
    }
    if (d.mode === 'blitz' && f) { d.vx *= 0.92; d.vz *= 0.92; d.x += d.vx * dt; d.z += d.vz * dt; continue; }
    if (f && t > f.t0 + d.react * (d.mode === 'zone' ? 0.3 : 0.5) + DIFF[difficulty].ballReact) {
      // ball is in the air: break on the landing spot (zone players are facing the QB and drive on it)
      moveToward(d, f.to.x, f.to.z, d.speed * (d.mode === 'zone' ? 1.12 : 1), dt, 0.1);
      continue;
    }
    if (S.phase !== 'live') { d.vx *= 0.9; d.vz *= 0.9; continue; }
    if (d.mode === 'zone') { zoneDrop(d, t, L, dt); continue; }
    if (d.mode === 'man' && !d.role2) {
      const r = recv[d.cover];
      const h = histAt(r, t - d.react);
      const cush = d.press ? Math.max(0, 0.8 - 2.6 * t) : Math.max(0, D.cushion * d.depth - 2.6 * t);
      const tz = Math.min(h.z, r.z) - cush;
      const inside = -Math.sign(r.x || 1) * 0.6;
      moveToward(d, h.x + inside, Math.min(tz, d.z + 0.5), d.speed, dt, 0.12);
    } else if (d.role2 === 'hook') {
      moveToward(d, d.x * 0.98, L - 6, 3, dt);
    } else if (d.mode === 'safety') {
      let deep = null;
      for (const r of Object.values(recv)) if (Math.sign(r.x) === d.side && (!deep || r.z < deep.z)) deep = r;
      const depth = deep ? Math.min(L - 12, deep.z - 4) : L - 13;
      const x = deep ? deep.x * 0.65 : d.side * 11;
      moveToward(d, x, depth, d.speed * 0.95, dt, 0.4);
    }
  }

  // once the ball is out (or caught), the big guys break off and run to the play
  const chase = !S.handedOff && ((f && t > f.t0 + 0.35) || (C && C.kind === 'yac'));
  if (chase) {
    const fx = C ? C.e.x : (f ? f.to.x : 0), fz = C ? C.e.z : (f ? f.to.z : L);
    const jog = S.phase === 'result' ? 0.35 : 1;
    for (const o of ol) {
      if (o.fall) continue;
      o.engaged = false;
      moveToward(o, fx + o.bx * 1.4, Math.max(fz + 3, o.z - 30), 4.6 * jog, dt, 0.4);
    }
    for (const d of dl) {
      if (d.fall) continue;
      d.engaged = false;
      moveToward(d, fx + d.bx * 1.1, fz + 1.5, 5.6 * jog, dt, 0.3);
    }
  } else {
  // trench battle: each DL locks up with a blocker; the pocket slowly caves.
  // The chosen rusher sheds his man (swim move) about 1s before the sack.
  const pocketPush = S.handedOff ? -Math.min(2.2, Math.max(0, t - 0.6) * 1.1) : Math.min(1.7, t * 0.42);
  for (let i = 0; i < dl.length; i++) {
    const d = dl[i], o = ol[d.opp];
    if (d.fall) continue;
    if (S.scramble && live && !f) {
      if (t >= d.scrGo) { d.engaged = false; o.engaged = false; chaseQB(d, 5.0 * DIFF[difficulty].defSpeed, dt); moveToward(o, d.x + 0.6, d.z + 1.0, 4.0, dt, 0.3); continue; }
    }
    if (S.boot && live && !f && t > 0.5) {
      const free = d === S.rusher, sp = free ? 6.6 * DIFF[difficulty].defSpeed : 4.0;
      d.engaged = false; o.engaged = false;
      if (free && t < 0.95) moveToward(d, recv.RB.x, L + 1.5, 4.5, dt, 0.1); // bites on the run fake first
      else moveToward(d, S.qb.x, S.qb.z - 0.3, sp, dt, 0.05);
      if (!free) moveToward(o, d.x + 0.7, d.z + 0.9, 3.8, dt, 0.2); else moveToward(o, o.x, o.z, 1, dt);
      if (Math.hypot(d.x - S.qb.x, d.z - S.qb.z) < 0.95) { S.throwQ = null; endPlay({ type: 'sack' }); S.shake = 0.5; return; }
      continue;
    }
    if (S.handedOff && C && live && C.kind === 'run' && t > (d.shedAt ?? 1e9)) {
      // shed the block and chase the runner
      d.engaged = false; o.engaged = false;
      const e = C.e, lead = Math.min(1, Math.hypot(e.x - d.x, e.z - d.z) / 5.8) * 0.5;
      moveToward(d, e.x + e.vx * lead, e.z + e.vz * lead, 5.8, dt, 0.05);
      continue;
    }
    if (t < 0.18) { // fire off the ball into contact
      moveToward(d, d.bx, L + 0.15, 6, dt, 0.08); moveToward(o, o.bx, L + 1.1, 6, dt, 0.08);
      d.engaged = o.engaged = t > 0.1; continue;
    }
    const ph = d.ph, sway = Math.sin(t * 2.1 + ph) * 0.35 + Math.sin(t * 5.3 + ph * 2) * 0.12;
    const surge = Math.sin(t * 3.4 + ph) * 0.28 + (d.shove > 0 ? d.shove : 0);
    d.shove = Math.max(0, (d.shove || 0) - dt * 2);
    if (live && Math.random() < dt * 1.2) d.shove = 0.5;
    const cx = (d.bx + o.bx) / 2 + sway, cz = L + 0.55 + pocketPush * (0.8 + 0.4 * Math.sin(ph)) + surge;
    const isRusher = d === S.rusher && !S.handedOff && !f && !(C && live);
    const start = S.sackTime - 1.0;
    if (isRusher && t >= start) {
      // swim move past the blocker, then go get the QB
      if (!d.engagedAt) { d.engagedAt = { x: d.x, z: d.z }; d.side = Math.random() < 0.5 ? -1 : 1; }
      const k = (t - start);
      d.engaged = false; o.engaged = false; o.beat = true;
      if (k < 0.3) moveToward(d, o.x + d.side * 0.95, o.z, 6, dt, 0.06);
      else moveToward(d, S.qb.x, S.qb.z - 0.35, 7.5, dt, 0.05);
      // beaten blocker stumbles and turns
      moveToward(o, o.x - d.side * 0.3, o.z + 0.6, 1.5, dt);
      continue;
    }
    d.engaged = o.engaged = true; o.beat = false;
    moveToward(d, cx, cz - 0.42, 5, dt, 0.1);
    moveToward(o, cx, cz + 0.42, 5, dt, 0.1);
  }
  // center helps on the nearest double team
  {
    const o = ol[2]; const helpD = dl[1].x > -dl[2].x ? dl[2] : dl[1];
    if (t < 0.18) moveToward(o, 0, L + 1.2, 5, dt, 0.08);
    else { moveToward(o, helpD.x * 0.55, helpD.z + 0.75, 4, dt, 0.12); o.engaged = !helpD.engagedAt; }
  }
  if (C && live && C.kind === 'run') {
    // after the handoff, unblocked defenders on the line chase the run
    /* linemen pursue after shedding (see trench loop) */
  }

  }

  // sack
  if (live && !S.ballFlight && !S.handedOff && t >= S.sackTime) {
    S.throwQ = null; endPlay({ type: 'sack' }); S.shake = 0.5;
  }

  // ball
  if (f && !ball.userData.carry && !(S.cele && S.cele.ball)) {
    const s = t - f.t0;
    const k = s / f.T;
    if (k < 1 || S.phase === 'result') {
      const kk = Math.min(k, 1.6);
      const x = f.from.x + (f.to.x - f.from.x) * kk, z = f.from.z + (f.to.z - f.from.z) * kk;
      const y = Math.max(0.12, f.from.y + f.vy * s - 0.5 * G * s * s);
      ball.position.set(x, y, z);
      ball.rotation.set(0, Math.atan2(f.to.x - f.from.x, f.to.z - f.from.z), 0);
      ball.rotateX(-Math.atan2(f.vy - G * s, Math.hypot(f.to.x - f.from.x, f.to.z - f.from.z) / f.T));
      ball.rotateZ(s * 25);
    } else if (live) {
      resolveCatch();
    }
  }
  if (ball.userData.carry) {
    const e = ball.userData.carry;
    if (e.p.pro && e.p.handPos) e.p.handPos(ball.position); // pro models: the ball stays in his right hand (tucked on runs, held up when he celebrates, down with him on a tackle)
    else if (e.fall) { // ball goes down with the carrier, tucked at his chest
      const F = e.fall, k = Math.min(1, Math.max(0, (S.now - F.t0 - F.delay) / F.dur)), a = F.sign * F.max * k * k;
      ball.position.set(e.x + Math.sin(F.face) * Math.sin(a) * 1.0, Math.max(0.25, 1.25 * Math.cos(a)), e.z + Math.cos(F.face) * Math.sin(a) * 1.0);
    } else if (e.celeSpike !== undefined && e.p.handPos) e.p.handPos(ball.position); // in his hand, about to spike it
    else ball.position.set(e.x + 0.2, 1.25 + (S.cele ? e.jumpY || 0 : 0), e.z);
    ball.rotation.set(0, 0, 0);
  }
}

// zone defender: sit in the area, shade toward where the QB is looking, and break on whoever enters it
function zoneDrop(d, t, L, dt) {
  const z0 = d.zone; const depth = z0.d + QB_DEPTH + 1.6;
  const lookX = S.qb.x - Math.sin(S.yaw) * depth;
  const ax = z0.x + Math.max(-3.5, Math.min(3.5, (lookX - z0.x) * 0.3));
  const az = Math.max(-58, L - z0.d);
  const open = (r) => r.state === 'route' || r.state === 'settle' || r.state === 'adjust';
  if (z0.deep) {
    let thr = null;
    for (const r of Object.values(recv)) if (open(r) && Math.abs(r.x - z0.x) < 11 && r.z < L - 5 && (!thr || r.z < thr.z)) thr = r;
    if (thr) { const h = histAt(thr, t - d.react * 0.7); moveToward(d, h.x * 0.85 + ax * 0.15, Math.max(-58, Math.min(az + 2, h.z - 2.5)), d.speed, dt, 0.15); }
    else moveToward(d, ax, az, d.speed * 0.8, dt, 0.4);
    return;
  }
  // match whoever is in (or running through) the area, carrying verticals up to ~16 yds
  let thr = null, best = 99;
  for (const r of Object.values(recv)) {
    if (!open(r)) continue;
    const dist = Math.hypot(r.x - ax, (r.z - az) * 0.8);
    if (dist < 10.5 && r.z > L - 17 && dist < best) { best = dist; thr = r; }
  }
  let tx = ax, tz = az;
  if (thr) {
    const h = histAt(thr, t - d.react * 0.8);
    tx = ax + (h.x - ax) * 0.88; tz = h.z + 0.7;
    const ox = tx - ax, oz = tz - az, ol2 = Math.hypot(ox, oz);
    if (ol2 > 9) { tx = ax + ox / ol2 * 9; tz = az + oz / ol2 * 9; }
  }
  moveToward(d, tx, tz, d.speed * (t < 0.4 ? 0.75 : 1), dt, 0.15);
}

// ---------------- render sync ----------------
const tmpV = new THREE.Vector3();
function syncMeshes(dt) {
  const all = [...Object.values(recv), ...ol, ...dl, ...defs, ...(qbBody.p.root.visible ? [qbBody] : [])];
  const presnap = S.phase === 'presnap';
  for (const e of all) {
    e.p.root.position.set(e.x, S.cele && S.phase === 'result' ? (e.jumpY || 0) : 0, e.z);
    const sp = Math.hypot(e.vx, e.vz);
    if (sp > 0.4) e.face = Math.atan2(e.vx, e.vz);
    let face = e.face;
    if (face === undefined || presnap || e.engaged) face = (dl.includes(e) || defs.includes(e)) ? 0 : Math.PI;
    e.p.root.rotation.y = face;
    if (S.cele && S.phase === 'result' && e.celeFace !== undefined) e.p.root.rotation.y = e.celeFace;
    if (e === qbBody && S.replay) { // the QB backpedals facing downfield and squares up to his target to throw
      const th = S.throwRec, rt = S.replay.throwT ?? 99;
      e.p.root.rotation.y = th && rt > -0.7 && rt < 0.45 ? Math.atan2(th.x - e.x, th.z - e.z) : e.vz < -1 ? face : Math.PI;
    }
    let tilt = 0, down = false, fallT = 0;
    if (S.phase === 'replay' && e.rpTilt !== undefined) {
      tilt = e.rpTilt; if (Math.abs(tilt) > 0.05) { e.p.root.rotation.y = e.rpFace; down = true; fallT = Math.abs(tilt) % 10 - 0.06; }
    } else if (e.fall) {
      const F = e.fall, k = Math.min(1, Math.max(0, (S.now - F.t0 - F.delay) / F.dur));
      if (k > 0) {
        down = true; e.p.root.rotation.y = F.face;
        tilt = F.sign * F.max * (k < 1 ? k * k : 1) - (k >= 1 ? 0 : 0); // speeds up like gravity, then lands
        const slide = (1 - k) * dt; e.x += F.sx * slide; e.z += F.sz * slide; e.vx = e.vz = 0;
        fallT = S.now - F.t0 - F.delay;
        if (e.p.ownFalls) tilt = F.dive ? 0.06 + fallT : -((F.sign > 0 ? 10 : 0) + 0.06 + fallT); // pro models: record the fall clip and its time for replays
      }
    }
    if (e.p.ownFalls) { // pro models fall with their own Tackle / Tackled clips instead of tipping over
      e.p.root.rotation.x = 0; e.rec = [tilt, e.p.root.rotation.y];
      if (down) { e.p.fallPose(tilt > 0 ? 'dive' : tilt <= -10 ? 'fwd' : 'hit', fallT); continue; }
      e.p.carrying = ball.userData.carry === e;
    } else { e.p.root.rotation.x = tilt; e.rec = [tilt, e.p.root.rotation.y]; }
    const lineman = ol.includes(e) || dl.includes(e);
    const stance = presnap ? (lineman ? 0.75 : 0.18) : 0; // linemen crouch; WRs, backs and DBs stand ready
    if (down) { if (e.p.is3D) e.p.animate(dt, 0, 0, !!(e.fall && e.fall.dive)); else animatePlayer(e.p, dt, 0, 0, false); continue; }
    let mv = null;
    if (e.p.pro) {
      let code = 0;
      const threePt = lineman || e === recv.Y; // linemen and the tight end get down in a 3-point stance; WRs and backs stand in a 2-point
      if (S.phase === 'replay') code = e.rpMv || 0;
      else if (presnap) code = threePt ? 4 : (recv.X === e || recv.Z === e || recv.H === e) ? 5 : 0;
      else {
        const BF = S.ballFlight;
        if (BF && !BF.away && BF.target && recv[BF.target] === e) e.catchAt = BF.t0 + BF.T; // the ball gets to him then
        const ct = e.catchAt != null ? CATCH_T + (S.t - e.catchAt) : -1;
        if (ct >= 0 && ct < 0.85) code = (sp > 2 ? 30 : 40) + ct;                    // reach for it, then tuck it away
        else if (threePt && S.t < 0.35 && S.phase === 'live') code = 50 + S.t;   // bursting out of the stance
        else if (e.juke && S.t - e.juke.t0 < 0.5) code = (e.juke.dir > 0 ? 10 : 20) + (S.t - e.juke.t0);
        else if (e.stiffUntil > S.t) code = 3;
        else if (defs.includes(e) && S.phase === 'live' && !S.carrier && !S.ballFlight && !S.scramble && e.vz < -0.4 && Math.abs(e.vx) < -e.vz * 1.5 && sp < 5.5) code = 2; // DB dropping into coverage
      }
      e.mvCode = code;
      if (code >= 50) mv = { kind: 'out', t: code % 10 };
      else if (code >= 30) mv = { kind: 'catch', run: code < 40, t: code % 10 };
      else if (code > 3.5 && code < 4.5) mv = { kind: 's3' };
      else if (code > 4.5 && code < 5.5) mv = { kind: 's2' };
      else if (code >= 10) mv = { kind: 'juke', dir: code >= 20 ? -1 : 1, t: code % 10 };
      else if (code > 2.5 && code < 3.5) mv = { kind: 'stiff' };
      else if (code > 1.5 && code < 2.5) { mv = { kind: 'back' }; e.p.root.rotation.y = Math.atan2(-e.vx, -e.vz); } // backpedal: face back the way he's moving from
    }
    if (e.p.is3D) e.p.animate(dt, sp, stance, !presnap && e.engaged, mv);
    else animatePlayer(e.p, dt, e.engaged ? Math.max(sp, 2.2) : sp, stance, !presnap && e.engaged);
    if (e === qbBody && S.replay && e.p.throwPose) e.p.throwPose(S.replay.throwT ?? 99);
    if (S.cele && S.phase === 'result') { // touchdown celebration arms
      if (e.celeSpike !== undefined && e.p.throwPose) e.p.throwPose(e.celeSpike);
      else if (e.celeArm && e.p.celebrate) e.p.celebrate(e.celeArm, e.celeT || 0, Math.min(1, (e.celeT || 0) * 4 + 0.3));
    }
  }
  // camera at the QB's eyes
  let shakeX = 0, shakeY = 0;
  if (S.shake > 0) { S.shake -= dt; shakeX = (Math.random() - 0.5) * 0.12 * S.shake; shakeY = (Math.random() - 0.5) * 0.12 * S.shake; }
  const sacked = S.result && (S.result.type === 'sack' || (S.result.label === 'QB' && S.result.by)); // sacked, or brought down on a scramble
  const floored = S.phase === 'intret' && S.ret && S.ret.qbStun > S.ret.t;
  const eyeY = sacked ? Math.max(0.6, 2.15 - (2.0 - S.resultTimer) * 2.5) : floored ? 1.1 : 2.15;
  camera.position.set(S.qb.x + shakeX, eyeY + shakeY, S.qb.z);
  // auto-look at the ball or carrier once it's out of your hands, unless you're dragging
  const focus = ball.userData.carry ? ball.userData.carry : (S.ballFlight ? { x: ball.position.x, z: ball.position.z } : null);
  if (focus && S.now - S.lastDrag > 0.7) {
    const want = Math.atan2(-(focus.x - camera.position.x), -(focus.z - camera.position.z));
    let diff = want - S.yaw; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    if (S.phase !== 'intret') S.yaw += diff * Math.min(1, dt * 4);
    else if (Math.abs(diff) < 0.6) S.yaw += diff * Math.min(1, dt * 1.1); // light aim assist; you steer
  }
  camera.rotation.set(S.pitch, S.yaw, sacked ? (2.0 - S.resultTimer) * 0.5 : 0);
  if (window.__camE) { const e = window.__camE, f = e.face ?? 0, a = f + (window.__camA ?? 1.1); camera.position.set(e.x + Math.sin(a) * 4.2, 1.7, e.z + Math.cos(a) * 4.2); camera.lookAt(e.x, 0.9, e.z); }
  if (window.__celeCam) { const e = S.cele.e; camera.position.set(e.x + 3.2, 2.0, e.z + 3.2); camera.lookAt(e.x, 1.2, e.z); }
  if (S.phase === 'replay') {
    const R = S.replay; const L = R.los ?? losZ();
    // follow the ball all the way (a portrait phone only sees ~11 yards across from up here); before the throw, follow the QB
    const tx = ball.visible ? ball.position.x : qbBody.x, tz = ball.visible ? ball.position.z : Math.min(L, qbBody.z);
    if (!R.focus) R.focus = new THREE.Vector3(tx, 0, tz);
    else { const k = Math.min(1, dt * 7); R.focus.x += (tx - R.focus.x) * k; R.focus.z += (tz - R.focus.z) * k; }
    const F = R.focus, cx = Math.max(-HALF_W, Math.min(HALF_W, F.x));
    camera.position.set(cx, 16, F.z + 15);
    camera.lookAt(cx + (F.x - cx) * 0.8, 0, F.z - 2.5);
    if (R.close) { camera.position.set(qbBody.x + 2.2, 1.9, qbBody.z + 1.2); camera.lookAt(qbBody.x, 1.5, qbBody.z); } // debug: close-up of the QB
    if (camera.fov !== 62) { camera.fov = 62; camera.updateProjectionMatrix(); }
  }
}

// ---------------- receiver buttons ----------------
const rbWrap = document.getElementById('rbtns');
const rbtn = {};
for (const k of ['RB', 'X', 'H', 'Y', 'Z']) {
  const b = document.createElement('div');
  b.className = 'rb' + (k === 'RB' ? ' wide' : ''); b.innerHTML = `<span>${k}</span><div class="ring"></div><em class="mtag">Tap to motion</em>`;
  rbWrap.appendChild(b); rbtn[k] = b;
  let downAt = 0, pid = null, chargeTimer = null;
  b.addEventListener('pointerdown', (ev) => {
    ev.preventDefault(); ev.stopPropagation();
    pid = ev.pointerId; b.setPointerCapture(pid); downAt = performance.now();
    chargeTimer = setTimeout(() => b.classList.add('charging'), 220);
  });
  const release = (ev, cancel) => {
    if (pid !== ev.pointerId) return; pid = null; clearTimeout(chargeTimer); b.classList.remove('charging');
    if (cancel) return;
    const held = performance.now() - downAt;
    if (S.phase === 'presnap') { if (canMotion(k)) startMotion(k); return; }
    requestThrow(k, held >= 220);
  };
  b.addEventListener('pointerup', (ev) => release(ev, false));
  b.addEventListener('pointercancel', (ev) => release(ev, true));
}
const gearEl = document.getElementById('gear');
// ---------------- pre-snap motion (Knowledge 6+): an outside receiver jogs in toward the QB and back ----------------
// Below Knowledge 6 it's offered on about 40% of plays (one receiver); at 6+ on every play. In man coverage his defender runs with him; in zone nobody follows. At Knowledge 8+ the QB calls out what he saw.
const MOTION_KNOWLEDGE = 6;
function canMotion(k) {
  if (S.phase !== 'presnap' || S.motion || (k !== 'X' && k !== 'Z')) return false;
  if (QB.knowledge < MOTION_KNOWLEDGE && S.motionOffer !== k) return false; // below 6: only offered on some plays
  const rt = PLAYS[S.playIdx].routes[k]; return !!rt && rt !== 'block';
}
function startMotion(k) {
  const r = recv[k]; const i = defs.findIndex((d) => d.cover === k); const d = defs[i];
  S.motion = { k, r, d, homeX: r.x, tx: Math.sign(r.x || 1) * 4.5, stage: 'in', hold: 0, man: !!(S.dc.man && S.dc.man.includes(i)), dx: d ? d.x - r.x : 0, dHome: d ? d.x : 0, told: false };
  sfx.click?.();
}
function stepMotion(dt) {
  const M = S.motion; if (!M || M.stage === 'done') return;
  const r = M.r;
  if (M.stage === 'in') { if (moveToward(r, M.tx, r.z, 7.2, dt, 0.25) < 0.25) { M.stage = 'hold'; M.hold = 0.35; } }
  else if (M.stage === 'hold') { r.vx = r.vz = 0; if ((M.hold -= dt) <= 0) M.stage = 'out'; }
  else if (M.stage === 'out') { if (moveToward(r, M.homeX, r.z, 7.2, dt, 0.25) < 0.2) { r.x = M.homeX; r.vx = r.vz = 0; M.stage = 'done'; } }
  const d = M.d; if (!d) return;
  if (M.man) moveToward(d, r.x + M.dx * (Math.abs(r.x) < 8 ? 0.4 : 1), d.z, 7.4, dt, 0.3); // trails him across the formation
  else moveToward(d, M.dHome + Math.sign(M.tx) * (M.stage === 'out' || M.stage === 'done' ? 0 : -1.2), d.z, 2.2, dt, 0.4); // zone: just a small bump
  if (!M.told && M.stage === 'hold' && QB.knowledge >= 8) {
    M.told = true;
    showBanner(M.man ? 'Man coverage' : 'Zone coverage', M.man ? 'His defender ran with him' : 'Nobody followed the motion'); S.bannerHold = 1.6;
  }
}
function updateButtons() {
  const W = window.innerWidth, H = window.innerHeight;
  const edgeCount = { left: 0, right: 0 };
  const hide = S.phase === 'driveover' || S.phase === 'intret' || S.phase === 'replay';
  const play = PLAYS[S.playIdx];
  for (const [k, b] of Object.entries(rbtn)) {
    const r = recv[k];
    if (hide || pastLos() || (S.carrier && S.carrier.e !== r && S.phase !== 'presnap') || r.state === 'carry') { b.classList.add('hidden'); continue; }
    b.classList.remove('hidden');
    b.classList.toggle('canmotion', canMotion(k));
    b.classList.toggle('dim', (S.phase === 'presnap' && !canMotion(k)) || !!S.ballFlight || !!S.throwQ || !!(S.flea && S.flea.stage !== 'back'));
    if (k === 'RB' && r.state === 'mesh' && S.phase === 'live') { b.classList.add('hidden'); continue; }
    tmpV.set(r.x, 2.75, r.z).applyMatrix4(camera.matrixWorldInverse);
    let x, y, edge = null;
    const gb = gearEl.getBoundingClientRect(); // never cover the pause button
    const top = Math.max(H * 0.17, gb.bottom + 34), bottom = H * 0.62;
    if (tmpV.z > -0.2) { edge = tmpV.x < 0 ? 'left' : 'right'; }
    else {
      tmpV.applyMatrix4(camera.projectionMatrix);
      x = (tmpV.x * 0.5 + 0.5) * W; y = (-tmpV.y * 0.5 + 0.5) * H;
      if (x < 34) edge = 'left'; else if (x > W - 34) edge = 'right';
      y = Math.max(top, Math.min(bottom, y));
    }
    if (edge) {
      x = edge === 'left' ? 40 : W - 40;
      y = top + edgeCount[edge]++ * 60;
    }
    b.classList.toggle('edge', !!edge); b.classList.toggle('left', edge === 'left'); b.classList.toggle('right', edge === 'right');
    b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
}

// ---------------- fantasy points (PPR) over the ball carrier ----------------
const ptsEl = document.getElementById('pts');
let ptsShown = null;
function fantasyPts() {
  const C = S.carrier; if (!C) return null;
  const L = losZ();
  const yds = Math.min(100 - S.ballOn, Math.round(L - C.e.z));
  let p = (C.kind === 'yac' ? 1 : 0) + yds * 0.1;
  if (S.result && S.result.td) p += 6;
  return Math.round(p * 10) / 10;
}
function updatePts() {
  const C = S.carrier;
  const show = C && (S.phase === 'live' || S.phase === 'result' || S.phase === 'frozen') && !(S.result && S.result.type === 'int');
  if (!show) { if (ptsShown !== null) { ptsEl.classList.remove('show'); ptsShown = null; } return; }
  const v = fantasyPts();
  if (v !== ptsShown) {
    ptsEl.querySelector('b').textContent = (v >= 0 ? '+' : '') + v.toFixed(1);
    ptsEl.classList.remove('tick'); void ptsEl.offsetWidth; ptsEl.classList.add('tick');
    ptsEl.classList.toggle('td', !!(S.result && S.result.td));
    ptsShown = v;
  }
  ptsEl.classList.add('show');
}

// ---------------- look-around drag ----------------
let dragId = null, lastX = 0;
canvas.addEventListener('pointerdown', (e) => { dragId = e.pointerId; lastX = e.clientX; canvas.setPointerCapture(dragId); });
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== dragId) return;
  const dx = e.clientX - lastX; lastX = e.clientX;
  S.yaw = S.phase === 'intret' ? S.yaw - dx * 0.0062 : Math.max(-1.75, Math.min(1.75, S.yaw - dx * 0.0062));
  S.lastDrag = S.now;
});
const endDrag = (e) => { if (e.pointerId === dragId) dragId = null; };
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);

// ---------------- HUD ----------------
const ord = ['', '1st', '2nd', '3rd', '4th'];
function updateTop() {
  const goal = S.ballOn + S.toGo >= 100;
  document.getElementById('downdist').textContent = S.twoPt ? '2-Pt Try' : `${ord[Math.min(4, S.down)]} & ${goal ? 'Goal' : S.toGo}`;
  const b = Math.round(S.ballOn);
  document.getElementById('ballon').textContent = b === 50 ? 'MID 50' : b < 50 ? `OWN ${b}` : `OPP ${100 - b}`;
}
function updateHandBtn() {
  const play = PLAYS[S.playIdx]; const r = recv.RB;
  const on = S.phase === 'live' && play.type === 'run' && !S.handedOff && r.state === 'mesh' && !S.throwQ;
  const el = document.getElementById('handBtn');
  if (el.classList.contains('show') !== on) el.classList.toggle('show', on);
}
function updateRunBtn() {
  const on = canScramble();
  const el = document.getElementById('runBtn');
  if (el.classList.contains('show') !== on) el.classList.toggle('show', on);
}
function updateAwayBtn() {
  const on = S.phase === 'live' && !S.throwQ && !S.ballFlight && !S.handedOff && !S.result && S.t > 0.35 && !(S.flea && S.flea.stage !== 'back');
  const el = document.getElementById('awayBtn');
  if (el.classList.contains('show') !== on) el.classList.toggle('show', on);
}
function updateClock() {
  const el = document.getElementById('playclock');
  const v = S.phase === 'presnap' ? Math.max(0, Math.ceil(S.playClock)) : '–';
  if (el.textContent !== String(v)) el.textContent = v;
  el.classList.toggle('low', S.phase === 'presnap' && S.playClock < 5.5);
}
function showPresnapUI(on) {
  document.getElementById('card').style.display = on ? '' : 'none';
  document.getElementById('actions').style.display = on ? '' : 'none';
  document.getElementById('audibleBtn').disabled = S.audibled;
}
const statCard = document.getElementById('statCard');
function showStatCard(c) {
  if (!c) return statCard.classList.remove('show');
  statCard.innerHTML = `<span class="sc-pos">${c.pos}</span><div><div class="sc-name"></div><div class="sc-line"></div></div>`;
  statCard.querySelector('.sc-name').textContent = c.name; statCard.querySelector('.sc-line').textContent = c.line;
  statCard.classList.add('show');
}
function showBanner(big, small) {
  statCard.classList.remove('show');
  document.getElementById('bannerBig').textContent = big;
  document.getElementById('bannerSmall').textContent = small;
  document.getElementById('banner').classList.add('show');
}
function hideBanner() { document.getElementById('banner').classList.remove('show'); statCard.classList.remove('show'); }
const alertEl = document.getElementById('sackAlert');
function hideAlert() { alertEl.className = ''; }
function updateAlert() {
  const a = S.alert;
  const on = a && S.phase === 'live' && S.t >= a.at && !S.ballFlight && !S.throwQ && !S.handedOff;
  const cls = on ? 'show ' + a.side : '';
  if (alertEl.className !== cls) alertEl.className = cls;
}
function flashHit() { const h = document.getElementById('hit'); h.style.opacity = 1; setTimeout(() => (h.style.opacity = 0), 450); }

// play card drawing
const COLORS = { X: '#d6332a', H: '#e0701f', Y: '#c99a12', Z: '#2f7de1', RB: '#7c4bd6' };
function drawCard(cv, play) {
  const g = cv.getContext('2d'); const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H); g.fillStyle = '#f7f7f5'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#e4e4e0'; g.lineWidth = 2;
  for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, H * i / 6); g.lineTo(W, H * i / 6); g.stroke(); }
  const losY = H * 0.74; const sx = (x) => W / 2 + x * (W / 50); const sy = (d) => losY - d * (H / 34);
  g.strokeStyle = '#7fb0ff'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, losY); g.lineTo(W, losY); g.stroke();
  g.fillStyle = '#222'; g.font = 'bold 20px Arial';
  for (const x of OL_X) { g.beginPath(); g.arc(sx(x), losY + 12, 8, 0, Math.PI * 2); g.lineWidth = 3; g.strokeStyle = '#222'; g.stroke(); }
  g.fillRect(sx(0) - 7, losY + 40, 14, 14);
  if (play.boot) { // QB rollout arrow
    g.strokeStyle = '#222'; g.lineWidth = 4; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(sx(0), losY + 47); g.lineTo(sx(play.boot * 10), losY + 40); g.stroke(); g.setLineDash([]);
    const ex = sx(play.boot * 10), ey = losY + 40; g.fillStyle = '#222'; g.beginPath(); g.moveTo(ex + play.boot * 10, ey); g.lineTo(ex, ey - 8); g.lineTo(ex, ey + 8); g.fill();
  }
  for (const [k, f] of Object.entries(FORMATION)) {
    const route = play.routes[k];
    const px = sx(f.x), py = losY + f.d * 9 + 6;
    g.strokeStyle = COLORS[k]; g.fillStyle = COLORS[k]; g.lineWidth = 5; g.lineJoin = 'round';
    let pts = [];
    if (route === 'run') pts = [[px, py], [sx(play.gap), losY - 4], [sx(play.gap), losY - 60]];
    else if (route === 'flea') pts = [[px, py], [sx(play.gap), losY - 6], [sx(0) + 10, losY + 30]];
    else if (route && route !== 'block') {
      pts = [[px, py], ...routeWaypoints(route, f.x, 0).map((w) => [sx(w.x), sy(Math.min(26, -w.z))])];
    } else if (route === 'block') { g.beginPath(); g.moveTo(px, py); g.lineTo(px, py - 14); g.stroke(); g.fillRect(px - 9, py - 17, 18, 5); }
    if (pts.length > 1) {
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) g.lineTo(p[0], p[1]); g.stroke();
      const [a, b] = [pts[pts.length - 2], pts[pts.length - 1]]; const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      g.beginPath(); g.moveTo(b[0] + Math.cos(ang) * 6, b[1] + Math.sin(ang) * 6);
      g.lineTo(b[0] + Math.cos(ang + 2.5) * 14, b[1] + Math.sin(ang + 2.5) * 14);
      g.lineTo(b[0] + Math.cos(ang - 2.5) * 14, b[1] + Math.sin(ang - 2.5) * 14); g.fill();
    }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, 13, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#222'; g.lineWidth = 2.5; g.stroke();
    g.fillStyle = '#222'; g.font = `bold ${k === 'RB' ? 12 : 16}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(k, px, py + 1);
  }
}

// audible (Knowledge: <4 = 1 option, must take; 4–7 = 2 options + cancel; 8+ = 3 options + cancel)
function audibleSlots() { return QB.knowledge >= 8 ? 3 : QB.knowledge >= 4 ? 2 : 1; }
function openAudible() {
  if (S.phase !== 'presnap' || S.audibled) return;
  const n = audibleSlots(); const shuffled = PLAYS.map((_, i) => i).filter((i) => i !== S.playIdx).sort(() => Math.random() - 0.5);
  let pool = shuffled.slice(0, n);
  // Knowledge 4+: one option is always the other type (a run if the call is a pass); near the goal line, a short-yardage run
  if (n >= 2) {
    const isRun = (i) => PLAYS[i].type === 'run'; const want = isRun(S.playIdx) ? (i) => !isRun(i) : isRun;
    const nearGoal = 100 - S.ballOn <= 5 || S.toGo <= 2;
    const pickAlt = shuffled.find((i) => want(i) && (!nearGoal || isRun(S.playIdx) || PLAYS[i].tags.includes('goalline'))) ?? shuffled.find(want);
    if (pickAlt !== undefined && !pool.some(want)) pool[n - 1] = pickAlt;
  }
  const wrap = document.getElementById('audibleOpts'); wrap.innerHTML = '';
  for (const i of pool) {
    const b = document.createElement('button'); b.className = 'opt';
    b.innerHTML = `<h4>${PLAYS[i].name}</h4>`;
    const cv = document.createElement('canvas'); cv.width = 520; cv.height = 300; drawCard(cv, PLAYS[i]); b.appendChild(cv);
    b.onclick = () => { S.playIdx = i; S.audibled = true; drawCard(document.getElementById('cardcv'), PLAYS[i]); document.getElementById('playname').textContent = PLAYS[i].name; closeAudible(); showPresnapUI(true); };
    wrap.appendChild(b);
  }
  document.getElementById('audibleCancel').style.display = QB.knowledge >= 4 ? '' : 'none';
  document.getElementById('audibleOv').classList.add('show');
}
function closeAudible() { document.getElementById('audibleOv').classList.remove('show'); }

document.getElementById('snapBtn').onclick = snap;
document.getElementById('awayBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); requestThrowAway(); });
document.getElementById('runBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); startScramble(); });
document.getElementById('handBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); if (S.phase === 'live' && !S.handedOff && recv.RB.state === 'mesh') handoff(); });
window.addEventListener('pointerdown', () => initAudio(), { capture: true });
const sndBtn = document.getElementById('soundBtn');
const paintSnd = () => { sndBtn.textContent = soundEnabled() ? 'Sound: On' : 'Sound: Off'; };
sndBtn.onclick = () => { setSound(!soundEnabled()); paintSnd(); }; paintSnd();
document.getElementById('audibleBtn').onclick = openAudible;
document.getElementById('audibleCancel').onclick = closeAudible;
document.getElementById('nextDrive').onclick = () => {
  document.getElementById('driveOv').classList.remove('show');
  if (S.patNext) { const f = S.patNext; S.patNext = null; document.getElementById('altDrive').style.display = 'none'; return f(); }
  if (GM) { const f = GM.next; GM.next = null; if (f) f(); return; }
  S.ballOn = 25; S.down = 1; S.toGo = 10; S.drive = newDriveStats(); setupPlay();
};
document.getElementById('oppNext').onclick = () => {
  document.getElementById('oppOv').classList.remove('show');
  if (GM) { const f = GM.next; GM.next = null; if (f) f(); }
};
// settings
const seg = document.getElementById('diffSeg');
for (const [k, v] of Object.entries(DIFF)) {
  const b = document.createElement('button'); b.textContent = v.name; b.dataset.k = k;
  b.onclick = () => { difficulty = k; localStorage.setItem('qbsim_diff', k); [...seg.children].forEach((c) => c.classList.toggle('on', c.dataset.k === k)); };
  seg.appendChild(b);
}
[...seg.children].forEach((c) => c.classList.toggle('on', c.dataset.k === difficulty));
// settings doubles as the pause menu: everything (play clock, players, ball) freezes while it's open
function pauseGame() {
  setPaused(true);
  document.getElementById('soundBtn').textContent = soundEnabled() ? 'Sound: On' : 'Sound: Off'; S.paused = true; document.getElementById('simRestBtn').style.display = GM ? '' : 'none'; document.getElementById('settingsOv').classList.add('show'); }
function resumeGame() { setPaused(false); S.paused = false; document.getElementById('settingsOv').classList.remove('show'); }
document.getElementById('gear').onclick = pauseGame;
// player models: New (pro rigged models) / Old (padded). Needs a reload because models load at startup.
const modelBtn = document.getElementById('modelBtn');
modelBtn.textContent = playerStyle === 'pro' ? 'Players: New' : playerStyle === 'padded' ? 'Players: Old' : 'Players: Classic';
modelBtn.onclick = () => { localStorage.setItem('qbsim_model', playerStyle === 'pro' ? 'padded' : 'pro'); location.reload(); };
const gfxBtn = document.getElementById('gfxBtn');
const paintGfx = () => { gfxBtn.textContent = gfx === 'high' ? 'Graphics: High' : 'Graphics: Low'; };
gfxBtn.onclick = () => {
  gfx = gfx === 'high' ? 'low' : 'high'; localStorage.setItem('qbsim_gfx', gfx);
  renderer.shadowMap.enabled = gfx === 'high';
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, gfx === 'high' ? 1.5 : 1.0)); resize();
  scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => (m.needsUpdate = true)); });
  paintGfx();
};
paintGfx();
document.getElementById('settingsClose').onclick = resumeGame;
const helmetBtn = document.getElementById('helmetBtn');
const paintHelmet = () => { const on = localStorage.getItem('qbsim_helmet') !== 'off'; document.body.classList.toggle('no-helmet', !on); helmetBtn.textContent = on ? 'Helmet view: On' : 'Helmet view: Off'; };
helmetBtn.onclick = () => { localStorage.setItem('qbsim_helmet', localStorage.getItem('qbsim_helmet') === 'off' ? 'on' : 'off'); paintHelmet(); };
paintHelmet();
// leaving the app (home button, phone call, switching tabs) also pauses
document.addEventListener('visibilitychange', () => { if (document.hidden && document.body.classList.contains('mode-game') && S.phase !== 'driveover') pauseGame(); });

// ---------------- full game wrapper (your drives + simulated opponent drives) ----------------
let GM = null;
const lum = (hex6) => { const c = new THREE.Color(hex6); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
function uniformFor(t, home) {
  const pants = lum(t.c2) > 0.45 ? t.c2 : '#e8e8e8';
  return home
    ? { jersey: t.c1, pants, helmet: t.c1, stripe: t.c2, socks: t.c1, numColor: lum(t.c1) > 0.6 ? t.c2 : '#ffffff' }
    : { jersey: '#f2f2f2', pants, helmet: t.c1, stripe: t.c2, socks: t.c1, numColor: t.c1 };
}
function dressTeams(me, opp, home) {
  const mine = uniformFor(me, home), theirs = uniformFor(opp, !home);
  for (const e of [...Object.values(recv), ...ol, qbBody]) e.p.recolor?.(mine);
  for (const e of [...dl, ...defs]) e.p.recolor?.(theirs);
  setHome(home ? me : opp);
}
function startGame(cfg, onEnd) {
  const st = cfg.start || {};
  const Q = Math.round((cfg.qLen || 3) * 60);
  GM = { cfg, onEnd, my: st.myScore || 0, opp: st.oppScore || 0, Q, q: 1, clock: Q, running: false, drive: 0, to: { me: 0, opp: 0 },
    totals: { cmp: 0, att: 0, pyd: 0, ptd: 0, int: 0, car: 0, ryd: 0, rtd: 0, tpc: 0 }, final: false, label: cfg.label || '', next: null,
    firstRecv: Math.random() < 0.5 ? 'me' : 'opp' };
  // story games drop you into the middle of a game
  if (/4th/.test(st.label || '')) GM.q = 4; else if (/3rd/.test(st.label || '')) GM.q = 3;
  if (cfg.start) GM.firstRecv = GM.q >= 3 ? 'opp' : 'me';
  resetTimeouts();
  if (cfg.attrs) for (const k of Object.keys(QB)) if (cfg.attrs[k] != null) QB[k] = cfg.attrs[k];
  if (cfg.difficulty && DIFF[cfg.difficulty]) difficulty = cfg.difficulty;
  resize();
  dressTeams(cfg.me, cfg.opp, cfg.home);
  WX = cfg.weather || 'clear'; setWeather(WX);
  S.session = { drives: 0, points: 0 }; S.twoPt = null; S.patNext = null; S.paused = false; setPaused(false);
  S.ballOn = 25; S.down = 1; S.toGo = 10; S.drive = newDriveStats();
  document.body.classList.add('mode-game'); document.body.classList.remove('mode-menu');
  ['driveOv', 'settingsOv', 'audibleOv', 'oppOv'].forEach((id) => document.getElementById(id).classList.remove('show'));
  setupPlay(); updateScoreboard();
  const ch = cfg.story?.challenge?.text;
  if (cfg.resume) { // picking a game back up from its halftime save
    const h = cfg.resume;
    Object.assign(GM, { my: h.my, opp: h.opp, q: 3, clock: Q, totals: { ...GM.totals, ...h.totals }, firstRecv: h.recv2 === 'me' ? 'opp' : 'me' });
    resetTimeouts();
    updateScoreboard();
    if (h.recv2 === 'opp') { S.phase = 'driveover'; showPresnapUI(false); return oppPossession(25, `Second half. ${cfg.opp.city} gets the ball first.`); }
    showBanner('Second half', `${cfg.me.abbr} ${GM.my} - ${GM.opp} ${cfg.opp.abbr}`); S.bannerHold = 2.6;
    return;
  }
  if (!cfg.start && GM.firstRecv === 'opp') {
    S.phase = 'driveover'; showPresnapUI(false);
    return oppPossession(25, `${cfg.opp.city} won the toss and took the opening kickoff.`);
  }
  const wxNote = WX === 'snow' ? ' · Snow game' : WX === 'rain' ? ' · Rain' : '';
  showBanner(cfg.start ? cfg.label : (cfg.label || 'Kickoff'), `${cfg.home ? 'vs' : 'at'} ${cfg.opp.city}${wxNote}${ch ? ' · Goal: ' + ch : ''}`); S.bannerHold = 2.6;
}
const qName = (q) => q <= 4 ? ['', '1st', '2nd', '3rd', '4th'][q] : q === 5 ? 'OT' : `${q - 4}OT`;
const fmtClock = (sec) => { const c = Math.ceil(sec); return `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`; };
let sbKey = '';
function updateScoreboard() {
  const el = document.getElementById('score'); if (!GM) { el.style.display = 'none'; sbKey = ''; return; }
  el.style.display = '';
  const key = `${GM.my}|${GM.opp}|${GM.q}|${Math.ceil(GM.clock)}|${GM.running}|${GM.to ? GM.to.me + '' + GM.to.opp : ''}`;
  if (key === sbKey) return; sbKey = key;
  const dots = (n) => GM.to ? `<i class="tod">${'●'.repeat(Math.max(0, n))}${'○'.repeat(Math.max(0, timeoutsPerHalf() - n))}</i>` : '';
  el.innerHTML = `<b style="color:${GM.cfg.me.c1 === '#000000' ? '#fff' : ''}">${GM.cfg.me.abbr}</b>${dots(GM.to?.me)} ${GM.my} <span>–</span> ${GM.opp} ${dots(GM.to?.opp)}<b>${GM.cfg.opp.abbr}</b><small>${GM.label ? GM.label + ' · ' : ''}${qName(GM.q)} <i class="gclock${GM.running ? ' run' : ''}">${fmtClock(GM.clock)}</i></small>`;
}
// called between your plays when the clock hits 0:00
function periodExpired() {
  if (GM.q === 1 || GM.q === 3) {
    const was = GM.q; GM.q++; GM.clock = GM.Q; GM.running = false;
    setupPlay(); updateScoreboard();
    showBanner(`END OF ${qName(was).toUpperCase()} QUARTER`, `${GM.cfg.me.abbr} ${GM.my} – ${GM.opp} ${GM.cfg.opp.abbr}`); S.bannerHold = 2.2;
    return;
  }
  driveOver('Time expires', `The clock hit 0:00 in the ${qName(GM.q)}${GM.q <= 4 ? ' quarter' : ''}.`, { clockOut: true });
}
// opponent drive outcome, from their starting yard line (their own 25 = 25)
function simOppDrive(start = 25) {
  // opponents score about like a real NFL offense (~2.3 pts/drive at Pro), more on harder levels and vs weak defenses
  const dAdj = { rookie: -0.05, pro: 0, allpro: 0.05, legend: 0.09 }[difficulty] || 0;
  const edge = (GM.cfg.oppOff - GM.cfg.myDef) * 0.009 + (start - 25) * 0.006 + dAdj + wxf().opp;
  const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const r = Math.random(); let kind, pts = 0, end;
  if (r < 0.29 + edge) { kind = 'td'; pts = 7; end = 100; }
  else if (r < 0.46 + edge * 1.3) { kind = 'fg'; pts = 3; end = rint(Math.max(start + 3, 62), Math.max(start + 4, 85)); }
  else if (r < 0.55 + edge * 0.5) { kind = 'turnover'; end = Math.min(90, rint(start, start + 35)); }
  else if (r < 0.58 + edge * 0.5) { kind = 'downs'; end = Math.min(92, rint(start + 15, start + 45)); }
  else { kind = 'punt'; end = Math.min(65, rint(start + 3, Math.max(start + 4, 55))); }
  const yds = Math.max(0, end - start);
  const plays = Math.max(3, Math.round(yds / 6.5 + rint(0, 3)));
  return { kind, pts, end, yds, plays, time: plays * rint(5, 7) + rint(0, 10) };
}
function oppPossession(start, note = '') {
  const res = simOppDrive(start);
  // late in a half, timeouts shave time off their drive: theirs if they're behind, yours if you are
  if (GM.to && (GM.q === 2 || GM.q >= 4) && GM.clock - res.time < lateWindow() * 1.3) {
    const diff = GM.my - GM.opp; const tos = [];
    if (GM.to.opp > 0 && (diff >= 0 || GM.q === 2) && res.pts) { const n = Math.min(GM.to.opp, res.kind === 'td' ? 2 : 1); GM.to.opp -= n; res.time = Math.max(20, res.time - n * 22); tos.push(`${GM.cfg.opp.abbr} used ${n} timeout${n > 1 ? 's' : ''}`); }
    if (GM.to.me > 0 && GM.q >= 4 && diff < 0) { const n = GM.to.me; GM.to.me = 0; res.time = Math.max(20, res.time - n * 25); tos.push(`your coach used ${n} timeout${n > 1 ? 's' : ''} to save time`); }
    if (tos.length) note = [note, tos.join(' · ')].filter(Boolean).join(' ');
  }
  // their drive runs the clock; it can roll into the next quarter or run out the half
  let left = res.time, cut = false;
  while (left > 0) {
    if (left < GM.clock) { GM.clock -= left; left = 0; }
    else { left -= GM.clock; GM.clock = 0; if (GM.q === 1 || GM.q === 3) { GM.q++; GM.clock = GM.Q; } else { cut = true; break; } }
  }
  if (cut && left > res.time * 0.35 && res.pts) {
    if (res.kind === 'td' && Math.random() < 0.5) { res.kind = 'fg'; res.pts = 3; } else { res.kind = 'half'; res.pts = 0; }
  }
  if (cut) { const k = Math.max(0.1, 1 - left / res.time); res.plays = Math.max(1, Math.round(res.plays * k)); res.yds = Math.round(res.yds * k); }
  res.time -= left;
  if (res.kind === 'td') { const c = oppConversion(); res.pts = 6 + c.pts; if (c.note) note = [note, c.note].filter(Boolean).join(' · '); }
  GM.opp += res.pts;
  showOppOverlay(res, note);
  const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const myStart = res.pts ? 25 : res.kind === 'punt' ? rint(8, 32) : res.kind === 'half' ? 25 : Math.max(5, Math.min(70, 100 - res.end));
  GM.next = () => boundary({ who: 'me', start: myStart });
}
function showOppOverlay(res, note) {
  const o = GM.cfg.opp, me = GM.cfg.me, ov = document.getElementById('oppOv');
  const scored = res.pts > 0;
  const big = { td: 'TOUCHDOWN', fg: 'FIELD GOAL', punt: 'DEFENSE HOLDS', turnover: 'TAKEAWAY!', downs: 'STOPPED ON 4TH', half: 'CLOCK RUNS OUT', pick6: 'PICK SIX' }[res.kind];
  const line = { td: `${o.city} ${o.name} punch it in`, fg: `${o.city} ${o.name} settle for three`, punt: `${o.city} punts it away`, turnover: 'Your defense forces a turnover', downs: 'Your defense gets the stop', half: `${o.city} can't get a score in time` }[res.kind];
  ov.style.setProperty('--tc', scored ? o.c1 : '#1f8f55');
  ov.style.setProperty('--tc2', scored ? o.c2 : '#0c3d24');
  ov.classList.toggle('scored', scored);
  document.getElementById('oppNote').textContent = note;
  document.getElementById('oppBig').textContent = big;
  document.getElementById('oppLine').textContent = line;
  const before = GM.opp - res.pts;
  const sc = document.getElementById('oppScore');
  sc.innerHTML = `<span>${me.abbr} <b>${GM.my}</b></span><span class="dash">–</span><span><b id="oppNum">${before}</b> ${o.abbr}</span>`;
  if (scored) setTimeout(() => { const n = document.getElementById('oppNum'); if (n) { n.textContent = GM.opp; n.classList.add('bump'); } }, 650);
  document.getElementById('oppRecap').textContent = `${res.plays} plays · ${res.yds} yds · ${fmtClock(res.time)}`;
  document.getElementById('oppClock').textContent = GM.clock <= 0 && (GM.q === 2 || GM.q >= 4) ? `End of ${qName(GM.q)}` : `${qName(GM.q)} · ${fmtClock(GM.clock)} left`;
  ov.classList.remove('show'); void ov.offsetWidth; ov.classList.add('show');
  updateScoreboard();
  if (scored) { if (GM.cfg.home) sfx.groan(); else sfx.cheer(1.2); }
  else if (GM.cfg.home) sfx.cheer(0.9);
}
function gameDriveOver(title, sub, o = {}) {
  const d = S.drive, T = GM.totals;
  T.cmp += d.comp; T.att += d.att; T.pyd += d.passYds; T.ptd += d.ptd; T.int += d.int; T.car += d.qbCar || 0; T.ryd += d.qbRyd || 0; T.rtd += d.qbRtd || 0; T.tpc = (T.tpc || 0) + (d.tpc || 0);
  const pts = S.session.points - (GM.ptsSeen || 0); GM.ptsSeen = S.session.points; GM.my += pts;
  if (o.pickSix) GM.opp += 7;
  if (o.safety) GM.opp += 2;
  GM.drive++;
  const next = o.pickSix ? { who: 'me', start: 25 } : o.safety ? { who: 'opp', start: 40 } : { who: 'opp', start: o.oppStart ?? 25 };
  GM.next = () => boundary(next);
  document.getElementById('driveTitle').textContent = title;
  document.getElementById('driveSub').textContent = `${sub} Score ${GM.cfg.me.abbr} ${GM.my}, ${GM.cfg.opp.abbr} ${GM.opp}. ${qName(GM.q)} quarter, ${fmtClock(GM.clock)} left.`.replace('OT quarter', 'Overtime');
  document.getElementById('driveStats').innerHTML = [
    [`${d.comp}/${d.att}`, 'Comp/Att'], [d.passYds, 'Pass yds'], [d.ptd, 'Pass TD'],
    [d.int, 'INT'], [d.rushYds, 'Rush yds'], [(d.fpts || 0).toFixed(1), 'Fantasy pts'],
  ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
  document.getElementById('nextDrive').textContent = 'Continue';
  document.getElementById('driveOv').classList.add('show');
  showPresnapUI(false); updateScoreboard();
  if (o.pickSix) sfx.groan();
}
// a card between possessions (halftime, overtime)
function interCard(title, sub, btn, fn) {
  document.getElementById('driveTitle').textContent = title;
  document.getElementById('driveSub').textContent = sub;
  const T = GM.totals;
  document.getElementById('driveStats').innerHTML = [[`${GM.my}-${GM.opp}`, 'Score'], [`${T.cmp}/${T.att}`, 'Comp/Att'], [T.pyd, 'Pass yds']]
    .map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
  document.getElementById('nextDrive').textContent = btn;
  GM.next = fn; S.phase = 'driveover'; showPresnapUI(false);
  document.getElementById('driveOv').classList.add('show');
}
function finalCard() {
  GM.final = true; const T = GM.totals;
  const won = GM.my > GM.opp;
  document.getElementById('driveTitle').textContent = won ? 'Final: You win!' : GM.my < GM.opp ? 'Final: You lose' : 'Final: Tie';
  document.getElementById('driveSub').textContent = `${GM.cfg.me.abbr} ${GM.my}, ${GM.cfg.opp.abbr} ${GM.opp}.${GM.q >= 5 ? ' (OT)' : ''}`;
  document.getElementById('driveStats').innerHTML = [
    [`${T.cmp}/${T.att}`, 'Game comp/att'], [T.pyd, 'Pass yds'], [T.ptd, 'Pass TD'], [T.int, 'INT'], [`${GM.my}-${GM.opp}`, 'Score'], [qName(Math.min(GM.q, 5)), 'Ended'],
  ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
  const hl = GM.highlights || [];
  // two ways out: watch the big plays again, or go straight to the box score
  document.getElementById('nextDrive').textContent = hl.length ? `Watch highlights (${hl.length})` : 'Box score';
  const alt = document.getElementById('altDrive'); alt.style.display = hl.length ? '' : 'none'; alt.textContent = 'Skip to box score';
  alt.onclick = () => { alt.style.display = 'none'; endGame(); };
  GM.next = hl.length ? () => { alt.style.display = 'none'; playHighlights(hl, 0, endGame); } : endGame; S.phase = 'driveover'; showPresnapUI(false); updateScoreboard();
  document.getElementById('driveOv').classList.add('show');
  if (won) sfx.cheer(1.2); else sfx.groan();
}
// after every possession: handle quarter, half and game ends, then hand the ball over
function boundary(next) {
  if (GM.final) return endGame();
  if (GM.q >= 5 && GM.my !== GM.opp) return finalCard(); // overtime: next score wins
  if (GM.clock <= 0) {
    if (GM.q === 1 || GM.q === 3) { GM.q++; GM.clock = GM.Q; }
    else if (GM.q === 2) {
      GM.q = 3; GM.clock = GM.Q; resetTimeouts();
      const recv2 = GM.firstRecv === 'me' ? 'opp' : 'me';
      GM.cfg.onHalftime?.({ my: GM.my, opp: GM.opp, totals: { ...GM.totals }, recv2 }); // the career saves here
      return interCard('Halftime', `${GM.cfg.me.abbr} ${GM.my}, ${GM.cfg.opp.abbr} ${GM.opp}. ${recv2 === 'me' ? 'You get the ball to start the second half.' : GM.cfg.opp.city + ' gets the ball to start the second half.'}`, 'Second half', () => possession(recv2, 25));
    } else if (GM.my !== GM.opp || (GM.q >= 5 && !GM.cfg.playoff)) return finalCard();
    else {
      GM.q = GM.q >= 5 ? GM.q + 1 : 5; GM.clock = GM.Q; GM.to = { me: 1, opp: 1 };
      const w = Math.random() < 0.5 ? 'me' : 'opp';
      return interCard('Overtime', `Tied ${GM.my}-${GM.opp}. Next score wins. ${w === 'me' ? 'You won the toss.' : GM.cfg.opp.city + ' won the toss.'}`, 'Overtime', () => possession(w, 25));
    }
  }
  possession(next.who, next.start);
}
function possession(who, start) {
  updateScoreboard();
  if (who === 'opp') { S.phase = 'driveover'; return oppPossession(start); }
  S.ballOn = start; S.down = 1; S.toGo = Math.min(10, 100 - start); S.drive = newDriveStats(); GM.running = false; S.twoPt = null; S.patNext = null;
  setupPlay(); updateScoreboard();
}
function simRestOfGame() {
  // finish the game without playing it (from the pause menu)
  let secs = GM.clock + Math.max(0, 4 - GM.q) * GM.Q;
  let mine = Math.random() < 0.5;
  while (secs > 0) { const r = simOppDrive(25); if (mine) GM.my += Math.random() < 0.55 ? r.pts : 0; else GM.opp += r.pts; secs -= r.time; mine = !mine; }
  GM.q = Math.max(GM.q, 4); GM.clock = 0; GM.final = true; S.paused = false; setPaused(false); endGame();
}
function endGame() {
  const g = GM; GM = null;
  document.getElementById('nextDrive').textContent = 'Next drive';
  ['driveOv', 'settingsOv', 'audibleOv', 'oppOv'].forEach((id) => document.getElementById(id).classList.remove('show'));
  document.body.classList.remove('mode-game'); document.body.classList.add('mode-menu');
  updateScoreboard(); S.phase = 'idle';
  g.onEnd?.({ myScore: g.my, oppScore: g.opp, line: { ...g.totals }, lines: g.cfg.resume ? null : (g.lines || {}) });
}
window.QBGame = { start: startGame, simRest: () => GM && simRestOfGame() };
document.getElementById('simRestBtn').onclick = () => { if (GM) simRestOfGame(); };

// ---------------- loop ----------------
const timer = new THREE.Timer(); timer.connect(document);
setupPlay();
const devMode = /[?&](test|pattest|freeze|presnap|rpthrow|rpcheck|cele)/.test(location.search);
if (devMode) { document.body.classList.add('mode-game'); document.body.classList.remove('mode-menu'); }
if (devMode && new URLSearchParams(location.search).get('camx')) { window.__camE = recv[new URLSearchParams(location.search).get('camx')] || ol[2]; window.__camA = parseFloat(new URLSearchParams(location.search).get('ca') || '1.4'); } // dev: look at one player
renderer.setAnimationLoop(() => {
  timer.update();
  if (!document.body.classList.contains('mode-game')) return; // menus showing: don't burn battery on 3D
  const dt = S.paused ? 0 : Math.min(Math.max(timer.getDelta(), 0), 0.05);
  if (S.paused) timer.getDelta();
  update(dt);
  worldUpdate(dt, camera);
  syncMeshes(dt);
  updateArms(dt);
  camera.updateMatrixWorld();
  updateButtons();
  updateClock();
  updateHandBtn();
  updateAwayBtn(); updateRunBtn();
  updateAlert();
  updatePts();
  if (GM) updateScoreboard();
  renderer.render(scene, camera);
});

// automated self-test: ?test runs plays headlessly and prints outcomes into the page
if (new URLSearchParams(location.search).has('test')) {
  const out = []; const step = (n) => { for (let i = 0; i < n; i++) { update(1 / 60); syncMeshes(1 / 60); camera.updateMatrixWorld(); } };
  const tally = {};
  const N = parseInt(new URLSearchParams(location.search).get('test')) || 60;
  const mobQ = new URLSearchParams(location.search).get('mob'); if (mobQ) QB.mobility = +mobQ;
  for (let trial = 0; trial < N; trial++) {
    S.ballOn = 30; S.down = 1; S.toGo = 10; S.phase = 'presnap'; S.result = null;
    document.getElementById('driveOv').classList.remove('show');
    S.keepPlay = true; S.playIdx = trial % PLAYS.length; setupPlay(); snap();
    const play = PLAYS[S.playIdx];
    const dkey = S.dc.key;
    step(play.type === 'run' ? 30 : Math.round(60 * (1.4 + (trial % 4) * 0.5))); // hand off right away, like a player would
    if (play.type === 'run') handoff();
    else if (new URLSearchParams(location.search).has('scr') && trial % 2 === 1) { // scramble test: wait for RUN, take off straight ahead
      let g2 = 0; while (S.phase === 'live' && !canScramble() && g2++ < 600) step(1);
      startScramble(); S.yaw = (trial % 4 < 2 ? -1 : 1) * (0.3 + (trial % 3) * 0.25);
      tally.scrStarted = (tally.scrStarted || 0) + (S.scramble ? 1 : 0);
    }
    else {
      let best = 'X', bestSep = -1;
      for (const [k, r] of Object.entries(recv)) {
        if (r.state === 'block' || r.state === 'mesh') continue;
        let sep = 99; for (const d of defs) sep = Math.min(sep, Math.hypot(d.x - r.x, d.z - r.z));
        if (sep > bestSep) { bestSep = sep; best = k; }
      }
      while (S.flea && S.flea.stage !== 'back' && S.phase === 'live') step(1); // wait for the pitch back
      requestThrow(best, trial % 4 === 0);
    }
    let guard = 0;
    while (S.phase === 'live' && guard++ < 1200) {
      if (S.scramble && !S.throwQ && !S.ballFlight) { // steer for the most open lane, like a player would
        let best = S.yaw, bs = -1e9;
        for (let y = -1.3; y <= 1.31; y += 0.1) {
          const dx = -Math.sin(y), dz = -Math.cos(y); let sc = -Math.abs(y - S.yaw) * 2;
          for (const d of [...defs, ...dl]) { const rx = d.x - S.qb.x, rz = d.z - S.qb.z, along = rx * dx + rz * dz; if (along < -1 || along > 9) continue; const off = Math.abs(rx * dz - rz * dx); sc -= Math.max(0, 3 - off) * (9 - along); }
          if (Math.abs(S.qb.x - dx * 5) > HALF_W - 2) sc -= 50;
          if (sc > bs) { bs = sc; best = y; }
        }
        S.yaw += (best - S.yaw) * 0.25;
      }
      step(1);
    }
    if (S.phase === 'presnap' && !S.result) { /* blitz sacked before release */ }
    const r = S.result ? S.result.type + (S.result.td ? '-TD' : '') : 'stuck:' + S.phase;
    tally[r] = (tally[r] || 0) + 1;
    const bk = (tally['by_' + dkey] = tally['by_' + dkey] || {}); bk[r] = (bk[r] || 0) + 1;
    out.push(`${S.result && S.result.by && S.scramble ? `[by ${dl.includes(S.result.by) ? 'DL' + dl.indexOf(S.result.by) + (S.result.by === S.rusher ? 'R' : '') : 'DB-' + S.result.by.mode} dt=${(S.t - S.scramble.t0).toFixed(2)} yaw=${S.yaw.toFixed(2)}] ` : ''}${dkey} ${play.name}: ${S.result && S.result.label === 'QB' ? 'SCR-' : ''}${r} ${S.result && S.result.yards !== undefined ? S.result.yards : ''}`);
  }
  const pre = document.createElement('pre'); pre.id = 'testout';
  pre.textContent = JSON.stringify(tally) + '\n' + out.join('\n'); document.body.appendChild(pre);
}

// ?pattest=N: touchdowns followed by kicks and two-point tries, run headlessly
if (new URLSearchParams(location.search).has('pattest')) {
  const N = parseInt(new URLSearchParams(location.search).get('pattest')) || 40, t = { kickPts: 0, kicks: 0, two: 0, twoGood: 0, errs: [], twoResults: {} };
  const step = (n) => { for (let i = 0; i < n; i++) { update(1 / 60); syncMeshes(1 / 60); camera.updateMatrixWorld(); } };
  for (let i = 0; i < N; i++) {
    S.session = { drives: 0, points: 0 }; S.drive = newDriveStats(); S.ballOn = 94; S.down = 1; S.toGo = 6; S.twoPt = null;
    S.drive.ptd = 1; S.drive.passYds = 40; S.result = { type: 'catch', td: true, yards: 6 }; S.phase = 'result';
    applyResult();
    const ov = document.getElementById('driveOv'), alt = document.getElementById('altDrive');
    if (new URLSearchParams(location.search).has('hold')) break;
    if (!ov.classList.contains('show') || alt.style.display === 'none' || document.getElementById('nextDrive').textContent !== 'Kick XP') { t.errs.push('no choice @' + i); continue; }
    if (S.session.points !== 6) t.errs.push('pts after TD ' + S.session.points);
    if (i % 2 === 0) { document.getElementById('nextDrive').click(); t.kicks++; t.kickPts += S.session.points - 6; if (S.phase !== 'driveover') t.errs.push('kick phase ' + S.phase); continue; }
    alt.click(); t.two++;
    if (!S.twoPt || S.ballOn !== 98 || S.phase !== 'presnap' || document.getElementById('downdist').textContent !== '2-Pt Try') { t.errs.push('try setup ' + S.ballOn + ' ' + S.phase); continue; }
    snap(); const play = PLAYS[S.playIdx];
    step(play.type === 'run' ? 30 : 80);
    if (play.type === 'run') handoff();
    else { let best = 'X', bs = -1; for (const [k, r] of Object.entries(recv)) { if (r.state === 'block' || r.state === 'mesh') continue; let sep = 99; for (const d of defs) sep = Math.min(sep, Math.hypot(d.x - r.x, d.z - r.z)); if (sep > bs) { bs = sep; best = k; } } requestThrow(best, false); }
    let g = 0; while (S.phase !== 'driveover' && g++ < 2400) { step(1); if (S.phase === 'presnap' && S.twoPt) { snap(); } }
    const k = S.result ? S.result.type + (S.result.td ? '-TD' : '') : S.phase; t.twoResults[k] = (t.twoResults[k] || 0) + 1;
    if (S.twoPt) t.errs.push('try not cleared ' + S.phase);
    if (S.session.points === 8) t.twoGood++; else if (S.session.points !== 6) t.errs.push('try pts ' + S.session.points);
    if (S.drive.ptd !== 1 || S.drive.passYds !== 40) t.errs.push('try stats leaked ptd=' + S.drive.ptd + ' yds=' + S.drive.passYds);
  }
  // opponent: late, down 2 after the six -> always goes for two
  const keep = GM; GM = { opp: 14, my: 22, q: 4, clock: 30, Q: 180 }; let opp2 = 0; for (let i = 0; i < 200; i++) { const c = oppConversion(); if (/Two/.test(c.note)) opp2++; } t.oppDown2GoesFor2 = opp2 + '/200';
  GM.opp = 3; GM.my = 0; GM.q = 1; GM.clock = 170; opp2 = 0; let xp = 0; for (let i = 0; i < 400; i++) { const c = oppConversion(); if (/Two/.test(c.note)) opp2++; else xp += c.pts; } t.oppEarly = `2pt ${opp2}/400, xp ${xp}/${400 - opp2}`;
  GM = keep;
  const pre = document.createElement('pre'); pre.id = 'testout'; pre.textContent = JSON.stringify(t); document.body.appendChild(pre);
}

// ?freeze=<sec>: snap, simulate that long, then hold the frame (for screenshots)
const freezeAt = parseFloat(new URLSearchParams(location.search).get('freeze'));
if (freezeAt > 0) {
  S.keepPlay = true; S.playIdx = parseInt(new URLSearchParams(location.search).get('play') || '2'); setupPlay(); snap();
  const throwTo = new URLSearchParams(location.search).get('throw');
  const fq = new URLSearchParams(location.search), force = fq.get('force'), fat = parseFloat(fq.get('fat') || '0.3'); let catchI = -1;
  for (let i = 0; i < (force ? 600 : freezeAt * 60); i++) {
    if (force && S.carrier && catchI < 0) catchI = i;
    if (force && catchI >= 0 && i === catchI + 6) { // dev: force a move on the ball carrier, then freeze `fat` seconds later
      const e = S.carrier.e; window.__camE = e; window.__camA = parseFloat(fq.get('ca') || '1.1');
      if (force === 'juke' || force === 'jukeR') { const f = e.face ?? Math.PI, lx = Math.cos(f), lz = -Math.sin(f), dir = force === 'juke' ? 1 : -1; e.juke = { t0: S.t, dir, wx: lx * dir, wz: lz * dir }; }
      if (force === 'stiff') e.stiffUntil = S.t + 9;
      if (force === 'fwd' || force === 'back') { const f = e.face ?? Math.PI, sg = force === 'fwd' ? 1 : -1; startFall(e, Math.sin(f) * sg, Math.cos(f) * sg, { slide: 1.5 }); }
    }
    if (force && catchI >= 0 && i >= catchI + 6 + Math.round(fat * 60)) break;
    if (force === 'catch' && S.ballFlight && !S.ballFlight.away && S.t >= S.ballFlight.t0 + S.ballFlight.T - 0.03) { window.__camE = recv[S.ballFlight.target]; window.__camA = parseFloat(fq.get('ca') || '0.6'); break; }
    if (force === 'bp' && i === Math.round(fat * 60)) { window.__camE = defs[+(fq.get('who') || 0)]; window.__camA = parseFloat(fq.get('ca') || '0'); break; }
    if (fq.get('give') && i === 60) { const k = fq.get('give'), r = recv[k]; if (ball.parent === camera) { camera.remove(ball); scene.add(ball); } S.throwQ = null; S.ballFlight = null; S.carrier = { e: r, kind: 'yac', catchZ: r.z, broke: new Set(), label: k }; r.state = 'carry'; ball.userData.carry = r; } // dev: hand the ball to a receiver
    if (throwTo && i === 72) requestThrow(throwTo, new URLSearchParams(location.search).get('lob') !== '0');
    const scrAt = parseFloat(new URLSearchParams(location.search).get('scrat')); if (scrAt && i === Math.round(scrAt * 60)) { S.scrambleAt = 0; startScramble(); S.yaw = 0.5; } // debug: scramble at this time
    update(1 / 60); syncMeshes(1 / 60);
  }
  if (fq.get('camx')) { window.__camE = recv[fq.get('camx')]; window.__camA = parseFloat(fq.get('ca') || '1.4'); } // dev: look at one receiver
  S.phase = 'frozen';
  updateArms(1); updateArms(1);
  if (new URLSearchParams(location.search).has('probe')) {
    // after a banner has been shown once, check that every receiver button is actually tappable
    showBanner('INCOMPLETE', 'Off target'); hideBanner();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const rows = [];
      for (const [k, b] of Object.entries(rbtn)) {
        if (b.classList.contains('hidden')) continue;
        const r = b.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        rows.push(`${k} @${cx | 0},${cy | 0} -> ${hit === b || b.contains(hit) ? 'OK' : 'BLOCKED by ' + (hit.id || hit.className || hit.tagName)}`);
      }
      // also sample a grid across the middle of the screen for invisible blockers
      const blockers = new Set();
      for (let y = 0.15; y < 0.75; y += 0.03) for (let x = 0.05; x < 1; x += 0.05) {
        const el = document.elementFromPoint(innerWidth * x, innerHeight * y);
        if (el && el.id !== 'c' && !el.closest('.rb') && getComputedStyle(el).opacity !== '1') blockers.add(el.id || el.className || el.tagName);
        if (el && el.id !== 'c' && !el.closest('.rb')) { let n = el, vis = true; while (n) { if (getComputedStyle(n).opacity === '0') vis = false; n = n.parentElement; } if (!vis) blockers.add('invisible:' + (el.id || el.className || el.tagName)); }
      }
      const pre = document.createElement('pre'); pre.id = 'probeout';
      pre.textContent = rows.join('\n') + '\nblockers: ' + [...blockers].join(', ');
      document.body.appendChild(pre);
    }));
  }
}

// ?presnap=<sec>&yaw=<rad>: hold a pre-snap frame (for checking stances)
const preAt = parseFloat(new URLSearchParams(location.search).get('presnap'));
if (preAt > 0) {
  S.yaw = parseFloat(new URLSearchParams(location.search).get('yaw') || '0');
  const mo = new URLSearchParams(location.search).get('motion'); // ?motion=X&cov=c1: test pre-snap motion
  if (mo) { const cv = new URLSearchParams(location.search).get('cov'); QB.knowledge = 8; if (cv && DEF_CALLS[cv]) { S.dc = { ...DEF_CALLS[cv], key: cv }; } startMotion(mo); }
  for (let i = 0; i < preAt * 60; i++) { if (mo) update(1 / 60); syncMeshes(1 / 60); }
  updateArms(1);
  S.paused = true;
  const wq = new URLSearchParams(location.search).get('wx'); // ?wx=snow|rain: preview weather
  const hp = new URLSearchParams(location.search).get('home'); // ?home=PIT: view that team's stadium
  const applyWx = () => { if (!wq) return; WX = wq; setWeather(wq); for (let i = 0; i < 90; i++) worldUpdate(1 / 60, camera); renderer.render(scene, camera); };
  if (hp) import('./league/data.js').then(({ TEAMS }) => { const t = TEAMS.find((x) => x.id === hp); if (t) dressTeams(t, TEAMS.find((x) => x.id !== hp), true); applyWx(); setTimeout(applyWx, 1500); });
  else applyWx();
}

// test/debug hooks
// ?rpthrow=<sec>: debug close-up of the replay QB at <sec> relative to the release (e.g. -0.2 wind-up, 0 release)
const rpAt = new URLSearchParams(location.search).get('rpthrow');
if (rpAt !== null && !(preAt > 0)) try {
  S.keepPlay = true; S.playIdx = 2; setupPlay(); snap();
  for (let i = 0; i < 600 && !S.result; i++) { if (i === 72) requestThrow('X', false); update(1 / 60); syncMeshes(1 / 60); }
  S.replay = { i: 0, time: 0, then() {}, prevPhase: S.phase, done: false, close: true }; S.phase = 'replay'; qbBody.p.root.visible = true;
  const tt = (S.throwRec ? S.throwRec.t : 0) + parseFloat(rpAt);
  for (let k = 0; k < 40; k++) { S.replay.time = Math.max(0, tt - (39 - k) / 60); S.replay.i = 0; stepReplay(0); syncMeshes(1 / 60); }
  S.paused = true;
} catch (err) { document.title = 'ERR ' + err.message + ' ' + (err.stack || '').split('\n')[1]; }
// ?rpcheck=<receiver>: throw to him, then play the replay and report how often the ball stays on screen (and ?rpshot=<sec> freezes there)
const rpCheck = new URLSearchParams(location.search).get('rpcheck');
if (rpCheck) try {
  S.keepPlay = true; S.playIdx = +(new URLSearchParams(location.search).get('rpplay') || 2); S.rec = []; S.recT = 0; setupPlay(); snap();
  for (let i = 0; i < 900 && !S.result; i++) { if (i === 72) requestThrow(rpCheck, false); update(1 / 60); syncMeshes(1 / 60); }
  for (let i = 0; i < 90; i++) { update(1 / 60); syncMeshes(1 / 60); }
  const h = { rec: S.rec, throwRec: S.throwRec, cap: replayCaption(), score: null, los: losZ() };
  startReplay(h, () => {}, 'Next');
  const shot = parseFloat(new URLSearchParams(location.search).get('rpshot') || '99');
  let vis = 0, on = 0, worst = 0; const v = new THREE.Vector3();
  for (let i = 0; i < S.rec.length + 60 && S.replay.time < shot; i++) {
    stepReplay(1 / 60); syncMeshes(1 / 60); camera.updateMatrixWorld();
    if (ball.visible) { vis++; v.copy(ball.position).project(camera); const m = Math.max(Math.abs(v.x), Math.abs(v.y)); worst = Math.max(worst, m); if (m < 0.9) on++; }
  }
  document.title = `RPCHECK ${S.result && S.result.type} ${S.result && S.result.yards}y ball on screen ${on}/${vis} worst ${worst.toFixed(2)}`;
  S.paused = true;
} catch (err) { document.title = 'ERR ' + err.message + ' ' + (err.stack || '').split('\n')[1]; }
const celeQ = new URLSearchParams(location.search).get('cele');
if (celeQ) {
  for (let tries = 0; tries < 40 && !(S.result && S.result.td); tries++) {
    S.ballOn = 95; S.down = 1; S.toGo = 5; S.keepPlay = true; S.playIdx = tries % 8; setupPlay(); snap();
    const who = ['X', 'Z', 'H', 'Y', 'RB'][tries % 5];
    for (let i = 0; i < 900 && !S.result; i++) { if (i === 50 && !S.handedOff) { if (PLAYS[S.playIdx].type === 'run') handoff(); else requestThrow(who, false); } update(1 / 60); syncMeshes(1 / 60); }
  }
  if (S.cele) { S.cele.kind = celeQ; const hold = parseFloat(new URLSearchParams(location.search).get('celeT') || '2'); for (let i = 0; i < hold * 60; i++) { update(1 / 60); syncMeshes(1 / 60); } }
  S.yaw = Math.atan2(-(S.cele ? S.cele.e.x - S.qb.x : 0), -((S.cele ? S.cele.e.z : -50) - S.qb.z)); S.pitch = -0.05;
  window.__celeCam = new URLSearchParams(location.search).has('celecam') && S.cele; // debug only: look at the scorer up close
  document.title = 'CELE ' + (S.result && S.result.type) + ' td=' + !!(S.result && S.result.td);
  syncMeshes(0); S.paused = true;
}
window.QBSIM = { gm: () => GM, setup: () => setupPlay(), S, recv, defs, snap, intRet: (i) => startIntReturn(defs[i]), requestThrow, handoff, PLAYS, setPlay: (i) => { S.playIdx = i; }, step: (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) { update(dt); syncMeshes(dt); } } };
