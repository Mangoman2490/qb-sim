// "Pro" football players: four rigged models (assets/models/football-player-pro-<build>.glb) that come with
// their own 18-bone skeleton and clips: Ready, Idle, Run, Run_Ball, Throw, Catch, Tackle, Tackled, Celebrate.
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
const RUN_MPS = 3.4;         // Run / Run_Ball cover about 3.4 m/s at timeScale 1
const RELEASE_T = 0.53;      // the ball leaves the hand this far into the Throw clip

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
  const LOCO = ['Idle', 'Ready', 'Run', 'Run_Ball'].filter((n) => act[n]);
  const SHOT = ['Throw', 'Tackle', 'Tackled', 'Celebrate', 'Catch'].filter((n) => act[n]);
  for (const n of SHOT) act[n].paused = true;           // posed by time, not played
  for (const n of LOCO) act[n].time = Math.random() * act[n].getClip().duration;
  const w = Object.fromEntries(LOCO.map((n) => [n, n === 'Idle' ? 1 : 0]));
  if (act.Idle) act.Idle.setEffectiveWeight(1);
  const player = { root, recolor, is3D: true, pro: true, carrying: false, ownFalls: true };

  // arms raised forward (blocking), applied on top of the Ready clip
  const UAL = bone('upperArmL'), FAL = bone('foreArmL'), HAL = bone('handL'), UAR = bone('upperArmR'), FAR = bone('foreArmR'), HAR = bone('handR');
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), qa = new THREE.Quaternion(), qw = new THREE.Quaternion(), qp = new THREE.Quaternion(), qr = new THREE.Quaternion(), q0 = new THREE.Quaternion();
  const aim = (b, tail, dir, k) => { // dir in the player's frame: x left, y up, z forward
    root.updateMatrixWorld(true);
    b.getWorldPosition(v1); tail.getWorldPosition(v2); const cur = v2.sub(v1).normalize();
    root.getWorldQuaternion(qr); const want = dir.clone().normalize().applyQuaternion(qr);
    qa.setFromUnitVectors(cur, want); b.getWorldQuaternion(qw); b.parent.getWorldQuaternion(qp);
    q0.copy(b.quaternion); b.quaternion.copy(qp.invert().multiply(qa.multiply(qw))); b.quaternion.copy(q0.slerp(b.quaternion, k));
  };
  let armsUp = 0;
  const ARM_UA = [new THREE.Vector3(0.25, -0.05, 1), new THREE.Vector3(-0.25, -0.05, 1)];
  const ARM_FA = [new THREE.Vector3(-0.1, 0.15, 1), new THREE.Vector3(0.1, 0.15, 1)];
  const blockArms = () => {
    if (armsUp < 0.02 || !UAL || !UAR) return;
    aim(UAL, FAL, ARM_UA[0], armsUp); aim(FAL, HAL, ARM_FA[0], armsUp);
    aim(UAR, FAR, ARM_UA[1], armsUp); aim(FAR, HAR, ARM_FA[1], armsUp);
  };

  player.animate = (dt, speed, stance = 0, push = false) => {
    const run = player.carrying && act.Run_Ball ? 'Run_Ball' : 'Run';
    const t = Object.fromEntries(LOCO.map((n) => [n, 0]));
    if (push) t.Ready = 1;                                                    // blocking: Ready + arms forward (no block clip yet)
    else if (stance > 0.05 && speed < 0.5) { const k = Math.min(1, stance * 1.4); t.Ready = k; t.Idle = 1 - k; }
    else if (speed < 0.6) t.Idle = 1;
    else t[run] = 1;
    const rate = Math.min(1, dt * 9);
    for (const n of LOCO) { w[n] += ((t[n] || 0) - w[n]) * rate; act[n].setEffectiveWeight(w[n]); }
    for (const n of SHOT) act[n].setEffectiveWeight(0);
    const ts = Math.max(0.5, Math.min(1.8, speed / (RUN_MPS * S)));      // feet match the ground (speed is in yards/s, the model is scaled by S)
    if (act.Run) act.Run.timeScale = ts; if (act.Run_Ball) act.Run_Ball.timeScale = ts;
    mixer.update(dt);
    armsUp += ((push ? 1 : 0) - armsUp) * rate;
    blockArms();
  };
  // pose one clip at a given time on top of whatever animate() just did (weight k)
  const posed = (name, time, k = 1) => {
    const a = act[name]; if (!a) return;
    for (const n of LOCO) act[n].setEffectiveWeight(w[n] * (1 - k));
    for (const n of SHOT) act[n].setEffectiveWeight(n === name ? k : 0);
    a.time = Math.max(0, Math.min(a.getClip().duration - 1e-3, time));
    mixer.update(0);
  };
  // falls: 'dive' (a defender's dive tackle) or 'hit' (the player who gets tackled); t = seconds since the fall began
  player.fallPose = (kind, t) => { armsUp = 0; posed(kind === 'dive' ? 'Tackle' : 'Tackled', t); };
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
