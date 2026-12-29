// "Pro" football players: four rigged models (assets/models/football-player-pro-<build>.glb) that come with
// their own 18-bone skeleton and clips: Ready, Idle, Run, Run_Ball, Throw, Catch, Tackle, Tackled, Celebrate,
// plus (v2) Tackled_Forward, Backpedal, Block, Juke, Stiff_Arm, (v3) Catch_Run, Catch_Stand and
// (v4) Sprint, Sprint_Ball, Stance_3pt, Stance_2pt, Stance_Out.
// Unlike padded3d.js there is no auto-rigging; we drive the models' own clips.
// Same player interface as makePaddedPlayer: { root, animate, recolor, throwPose, handPos, celebrate, is3D },
// plus fallPose(kind, t) because these models fall with real clips instead of tipping the whole body over.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { numberMat, shadowGeo, shadowMat, SKIN_TONES } from './players3d.js';

export const PRO_BUILDS = ['qb', 'line', 'skill', 'mid'];
const TPL = {};
const SKIN_MAT = /^skin/i;
const S = 1.1;               // meters to yards (same as the other models; heights are kept as modeled)
const RUN_MPS = 3.4;         // Run / Run_Ball / Stiff_Arm cover about 3.4 m/s at timeScale 1
const SPRINT_MPS = 7.0;      // Sprint / Sprint_Ball cover 7.0 m/s at timeScale 1
const SPRINT_UP = 5.2, SPRINT_DOWN = 4.6; // m/s: switch to the sprint above 5.2, back to the jog below 4.6 (no flicker)
const RUN_RESUME = 0.3;      // Stance_Out ends on Run at 0.3 s; the 2-point stance also breaks into Run there
const RUN_LEN = 0.6, SPRINT_LEN = 0.5; // loop lengths: one full stride cycle each
const BACK_MPS = 2.4;        // Backpedal covers about 2.4 m/s at timeScale 1
const FADE = 0.12;
export const CATCH_T = 0.2;   // Catch_Run / Catch_Stand: hands come together in front of the chest at 0.2 s
const CATCH_END = 0.85;     // ...and the ball is tucked by about here, back into the run           // crossfade into one-shot clips (falls, juke)
const RELEASE_T = 0.53;
// The Run / Sprint clips lift the thigh to horizontal and past it (81° jog, 104° sprint), which reads as high knees.
// Past KNEE_FREE the forward swing is compressed by KNEE_K; the foot-plant part of the stride (under KNEE_FREE) is untouched.
const KNEE_FREE = 25 * Math.PI / 180, KNEE_K = 0.5;
const _q = new THREE.Quaternion(), _qi = new THREE.Quaternion();
// thigh: the bone; rest: its bind-pose local quaternion; k: 0..1 how much to apply (the running clips' weight)
export function calmThigh(thigh, rest, k) {
  if (k <= 0) return;
  _qi.copy(rest).invert(); _q.copy(_qi).multiply(thigh.quaternion);   // rotation away from rest, in the thigh's parent frame
  if (_q.w < 0) { _q.x = -_q.x; _q.y = -_q.y; _q.z = -_q.z; _q.w = -_q.w; }
  if (_q.x >= 0) return;                                               // swinging back: leave it (forward is about -X)
  const a = 2 * Math.acos(Math.min(1, _q.w));
  if (a <= KNEE_FREE) return;
  const na = KNEE_FREE + (a - KNEE_FREE) * KNEE_K, a2 = a + (na - a) * k;
  const sn = Math.sin(a / 2), s2 = Math.sin(a2 / 2) / sn;
  _q.set(_q.x * s2, _q.y * s2, _q.z * s2, Math.cos(a2 / 2));
  thigh.quaternion.copy(rest).multiply(_q);
}      // the ball leaves the hand this far into the Throw clip

export async function loadProModels(builds = PRO_BUILDS, dir = './assets/models/') {
  const loader = new GLTFLoader();
  const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  const got = await Promise.all(builds.map((b) => timeout(loader.loadAsync(`${dir}football-player-pro-${b}.glb`), 15000).then((g) => [b, g], (e) => { console.warn('pro model', b, e); return [b, null]; })));
  for (const [b, g] of got) {
    if (!g) continue;
    try { TPL[b] = buildTemplate(g); } catch (e) { console.warn(`pro model ${b} failed`, e); }
  }
  return Object.keys(TPL);
}
export const proReady = (build) => (build ? !!TPL[build] : Object.keys(TPL).length > 0);

function buildTemplate(gltf) {
  const scene = gltf.scene; scene.updateMatrixWorld(true);
  const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
  const meshes = []; scene.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  const H = new THREE.Box3().setFromObject(scene).max.y;
  // bind-pose vertex positions of the meshes whose name matches
  const verts = (re) => {
    const out = [], v = new THREE.Vector3();
    for (const m of meshes) if (re.test(m.name)) { const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i++) out.push(m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).clone()); }
    return out;
  };
  // which way the model faces: toes are in front of the ankles
  const shoes = verts(/shoe/i), socks = verts(/sock/i);
  const mz = (vs) => vs.reduce((s, v) => s + v.z, 0) / Math.max(1, vs.length);
  const facing = mz(shoes) >= mz(socks) ? 1 : -1; // +1: faces +z like the game expects
  // jersey numbers ride on the chest bone, just off the front of the chest pad and the back of the back pad
  const chest = scene.getObjectByName('chest');
  const jersey = verts(/Jersey/);
  const ny = 1.30 * (H / 1.83);
  const band = jersey.filter((v) => Math.abs(v.x) < 0.07 && Math.abs(v.y - ny) < 0.06);
  const zs = band.map((v) => v.z * facing);
  const zf = zs.length ? Math.max(...zs) : 0.2, zb = zs.length ? Math.min(...zs) : -0.15;
  const cq = chest.getWorldQuaternion(new THREE.Quaternion()).invert();
  const yaw = facing > 0 ? 0 : Math.PI;
  const anchor = (z, ry) => ({ pos: chest.worldToLocal(new THREE.Vector3(0, ny, z * facing)), quat: cq.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry + yaw)) });
  const numAnchor = { front: anchor(zf + 0.015, 0), back: anchor(zb - 0.015, Math.PI), depth: zf - zb };
  // average skin texture color, so it can be tinted to any skin tone
  let skinAvg = new THREE.Color(0.45, 0.3, 0.22);
  const skinMat = meshes.flatMap((m) => [].concat(m.material)).find((m) => SKIN_MAT.test(m.name));
  try {
    const img = skinMat?.map?.image;
    if (img) {
      const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, bb = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; bb += d[i + 2]; }
      const n = d.length / 4; skinAvg = new THREE.Color().setRGB(r / n / 255, gg / n / 255, bb / n / 255, THREE.SRGBColorSpace);
    } else if (skinMat?.color) skinAvg = skinMat.color.clone();
  } catch (e) { /* keep default */ }
  return { scene, clips, numAnchor, skinAvg, facing, H };
}
export const proInfo = () => Object.fromEntries(Object.entries(TPL).map(([b, t]) => [b, { height: +t.H.toFixed(2), facing: t.facing, padDepth: +t.numAnchor.depth.toFixed(3), clips: Object.keys(t.clips) }]));

const matCache = new Map();
function tinted(src, color) {
  const k = src.uuid + '|' + color;
  if (!matCache.has(k)) { const m = src.clone(); m.color.set(color); matCache.set(k, m); }
  return matCache.get(k);
}
function skinMaterial(src, tone, skinAvg) {
  const k = src.uuid + '|skin|' + tone;
  if (!matCache.has(k)) {
    const m = src.clone(); const t = new THREE.Color(tone);
    if (m.map) {
      const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
      const kk = Math.min(3, lum(t) / Math.max(0.02, lum(skinAvg)));
      const ch = (x, a) => Math.min(3, kk * 0.75 + (x / Math.max(0.02, a)) * 0.25);
      m.color.setRGB(ch(t.r, skinAvg.r), ch(t.g, skinAvg.g), ch(t.b, skinAvg.b));
    } else m.color.copy(t);
    matCache.set(k, m);
  }
  return matCache.get(k);
}

export function makeProPlayer({ jersey, pants, helmet, num, skin = SKIN_TONES[2], build = 'skill', numColor = '#ffffff', stripe = null }) {
  const T = TPL[build] || TPL.mid || TPL.qb || Object.values(TPL)[0];
  const root = new THREE.Group();
  const body = skeletonClone(T.scene);
  body.scale.setScalar(S);
  if (T.facing < 0) body.rotation.y = Math.PI;
  root.add(body);
  const meshes = []; body.traverse((o) => { if (o.isSkinnedMesh) { meshes.push(o); o.userData.srcs = [].concat(o.material); o.frustumCulled = false; o.castShadow = true; } });
  const bone = (n) => body.getObjectByName(n);
  const chest = bone('chest');
  const nm = numberMat(num, numColor);
  const numGeo = new THREE.PlaneGeometry(0.15, 0.15);
  const front = new THREE.Mesh(numGeo, nm); front.position.copy(T.numAnchor.front.pos); front.quaternion.copy(T.numAnchor.front.quat); chest.add(front);
  const back = new THREE.Mesh(numGeo, nm); back.position.copy(T.numAnchor.back.pos); back.quaternion.copy(T.numAnchor.back.quat); back.scale.setScalar(1.25); chest.add(back);
  // mirror the whole body (a juke to his right is the left juke mirrored); numbers flip back so they still read right
  let mirrored = false;
  const mirror = (on) => { if (on === mirrored) return; mirrored = on; body.scale.x = on ? -S : S; front.scale.x = on ? -1 : 1; back.scale.x = on ? -1.25 : 1.25; };
  const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.01; root.add(sh);

  function recolor(c) {
    const accent = c.numColor || c.stripe || '#ffffff';
    // Visor, Hair, Face_Detail, Shoes, Shoe_Sole, Belt_Dark and Facemask keep their own colors
    const pick = { Team_Primary: c.jersey, Team_Accent: accent, Pants: c.pants, Helmet_Shell: c.helmet, Helmet_Stripe: c.stripe || accent, Socks_Team: c.socks || c.jersey, Gloves: c.glove || '#ececec' };
    for (const m of meshes) {
      const out = m.userData.srcs.map((src) => (SKIN_MAT.test(src.name) ? skinMaterial(src, skin, T.skinAvg) : pick[src.name] ? tinted(src, pick[src.name]) : src));
      m.material = out.length === 1 ? out[0] : out;
    }
    front.material = back.material = numberMat(num, c.numColor || '#ffffff');
  }
  recolor({ jersey, pants, helmet, stripe, numColor, socks: jersey });

  // ---- clips ----
  const mixer = new THREE.AnimationMixer(body);
  const act = {};
  for (const [name, clip] of Object.entries(T.clips)) { const a = mixer.clipAction(clip); a.play(); a.setEffectiveWeight(0); act[name] = a; }
  const LOCO = ['Idle', 'Ready', 'Run', 'Run_Ball', 'Sprint', 'Sprint_Ball', 'Backpedal', 'Block', 'Stiff_Arm', 'Stance_3pt', 'Stance_2pt'].filter((n) => act[n]);      // looping, blended by weight
  const SHOT = ['Throw', 'Tackle', 'Tackled', 'Tackled_Forward', 'Celebrate', 'Catch', 'Juke', 'Catch_Run', 'Catch_Stand', 'Stance_Out'].filter((n) => act[n]); // posed by time
  for (const n of SHOT) act[n].paused = true;           // posed by time, not played
  for (const n of LOCO) act[n].time = Math.random() * act[n].getClip().duration;
  const w = Object.fromEntries(LOCO.map((n) => [n, n === 'Idle' ? 1 : 0]));
  if (act.Idle) act.Idle.setEffectiveWeight(1);
  const player = { root, recolor, is3D: true, pro: true, carrying: false, ownFalls: true };

  const HAR = bone('handR');
  const THIGHS = ['thighL', 'thighR'].map((n) => { const b = bone(n); return b && { b, rest: b.quaternion.clone() }; }).filter(Boolean);
  let juking = false, sprinting = false, inStance = false, phase = Math.random(); // phase: where in the stride cycle he is (0..1), shared by jog and sprint
  const STRIDE = ['Run', 'Run_Ball', 'Sprint', 'Sprint_Ball', 'Stiff_Arm'].filter((n) => act[n]);
  for (const n of STRIDE) act[n].timeScale = 0; // driven by phase, not by the mixer clock

  // mv (optional): { kind: 'back' } backpedal, { kind: 'stiff' } stiff arm, { kind: 'juke', t, dir } (dir +1 = his left),
  // { kind: 'catch', t, run } (clip time; the hands meet the ball at CATCH_T), { kind: 's3' | 's2' } 3-point / 2-point stance,
  // { kind: 'out', t } bursting out of the 3-point stance at the snap
  player.animate = (dt, speed, stance = 0, push = false, mv = null) => {
    const run = player.carrying && act.Run_Ball ? 'Run_Ball' : 'Run';
    const sprint = player.carrying ? (act.Sprint_Ball ? 'Sprint_Ball' : null) : (act.Sprint ? 'Sprint' : null);
    const t = Object.fromEntries(LOCO.map((n) => [n, 0]));
    const stanceClip = mv && mv.kind === 's3' ? 'Stance_3pt' : mv && mv.kind === 's2' ? 'Stance_2pt' : null;
    if (push) t[act.Block ? 'Block' : 'Ready'] = 1;                          // blocking
    else if (stanceClip && act[stanceClip] && speed < 0.5) t[stanceClip] = 1;
    else if (stance > 0.05 && speed < 0.5) { const k = Math.min(1, stance * 1.4); t.Ready = k; t.Idle = 1 - k; }
    else if (mv && mv.kind === 'back' && act.Backpedal && speed >= 0.3) t.Backpedal = 1;
    else if (speed < 0.6) t.Idle = 1;
    else if (mv && mv.kind === 'stiff' && player.carrying && act.Stiff_Arm) t.Stiff_Arm = 1;
    else { // jog into a full sprint as he speeds up
      const v = speed / S; sprinting = sprinting ? v > SPRINT_DOWN : v > SPRINT_UP;
      const b = sprint && sprinting ? 1 : 0;
      t[run] = 1 - b; if (sprint) t[sprint] = b;
    }
    const leaving = inStance && !stanceClip;  // the snap: break out of the stance quickly
    inStance = !!(stanceClip && t[stanceClip]);
    const rate = Math.min(1, dt / (leaving ? 0.1 : 0.15));
    for (const n of LOCO) { w[n] += ((t[n] || 0) - w[n]) * rate; act[n].setEffectiveWeight(w[n]); }
    for (const n of SHOT) act[n].setEffectiveWeight(0);
    // one stride phase drives jog, sprint and stiff arm together, so they blend without the feet tangling;
    // the stride length blends with the sprint weight, so the feet match the ground (speed is in yards/s, the model is scaled by S)
    const sw = (w.Sprint || 0) + (w.Sprint_Ball || 0);
    const stride = RUN_MPS * RUN_LEN + (SPRINT_MPS * SPRINT_LEN - RUN_MPS * RUN_LEN) * Math.min(1, sw);
    if (inStance || (mv && mv.kind === 'out')) phase = RUN_RESUME / RUN_LEN; // so the run picks up at Run 0.3 s when he goes
    else phase = (phase + dt * Math.max(speed / S, 1.7) / stride) % 1;
    for (const n of STRIDE) act[n].time = phase * act[n].getClip().duration;
    if (act.Backpedal) act.Backpedal.timeScale = Math.max(0.5, Math.min(1.8, speed / (BACK_MPS * S)));
    mixer.update(dt);
    const runW = Math.min(1, (w.Run || 0) + (w.Run_Ball || 0) + (w.Sprint || 0) + (w.Sprint_Ball || 0) + (w.Stiff_Arm || 0));
    for (const th of THIGHS) calmThigh(th.b, th.rest, runW);
    // juke: a one-shot on top of the run (0.5 s), mirrored for a cut to his right
    if (mv && mv.kind === 'juke' && act.Juke) {
      juking = true; mirror(mv.dir < 0);
      const d = act.Juke.getClip().duration;
      posed('Juke', mv.t, Math.max(0, Math.min(1, mv.t / FADE, (d - mv.t) / FADE)));
    } else if (mv && mv.kind === 'out' && act.Stance_Out) { // first step out of the stance, fading into whatever he does next
      posed('Stance_Out', mv.t, push ? Math.max(0, Math.min(1, (act.Stance_Out.getClip().duration - mv.t) / 0.12)) : 1); // blockers ease into Block; runners land on Run 0.3
    } else if (mv && mv.kind === 'catch') {
      const name = mv.run && act.Catch_Run ? 'Catch_Run' : 'Catch_Stand';
      if (act[name]) posed(name, mv.t, Math.max(0, Math.min(1, mv.t / 0.1, (CATCH_END - mv.t) / 0.15)));
    } else if (juking) { // back into the stride from the top
      juking = false; mirror(false);
      phase = 0; for (const n of STRIDE) act[n].time = 0;
      mixer.update(0);
    }
  };
  // pose one clip at a given time on top of whatever animate() just did (weight k)
  const posed = (name, time, k = 1) => {
    const a = act[name]; if (!a) return;
    for (const n of LOCO) act[n].setEffectiveWeight(w[n] * (1 - k));
    for (const n of SHOT) act[n].setEffectiveWeight(n === name ? k : 0);
    a.time = Math.max(0, Math.min(a.getClip().duration - 1e-3, time));
    mixer.update(0);
  };
  // falls: 'dive' (a defender's dive tackle), 'hit' or 'fwd' (the player who gets tackled); t = seconds since the fall began
  // 'fwd' = hit from behind, ends face down (Tackled_Forward); 'hit' = hit from the front, onto his back (Tackled)
  player.fallPose = (kind, t) => {
    if (juking) { juking = false; mirror(false); }
    const name = kind === 'dive' ? 'Tackle' : kind === 'fwd' && act.Tackled_Forward ? 'Tackled_Forward' : 'Tackled';
    posed(name, t, Math.min(1, Math.max(0, t) / FADE + 0.15));
  };
  // throw: t = seconds relative to the release (the game turns the whole body to aim)
  player.throwPose = (t) => {
    if (t < -0.6 || t > 0.6 || !act.Throw) return;
    const k = t < -0.53 ? (t + 0.6) / 0.07 : t > 0.45 ? 1 - (t - 0.45) / 0.15 : 1;
    posed('Throw', RELEASE_T + t, Math.max(0, Math.min(1, k)));
  };
  player.celebrate = (kind, t, k = 1) => { if (act.Celebrate) posed('Celebrate', t % act.Celebrate.getClip().duration, k); };
  player.handPos = (out) => { root.updateMatrixWorld(true); return HAR.getWorldPosition(out); };
  return player;
}
