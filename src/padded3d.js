// The padded football player model (assets/models/football-player-padded.glb) is a static mesh.
// We auto-rig it at load time onto the Quaternius skeleton from players.glb:
//   1. pose that skeleton to match the model's stance (landmarks measured on the mesh),
//   2. bind every vertex to its nearest one or two bones,
// so the padded player plays the same idle / stance / jog / sprint / push clips.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { rigAssets, makeAnimator, numberMat, shadowGeo, shadowMat, BUILDS, SKIN_TONES } from './players3d.js';

// one auto-rigged template per body type; any type without its own file uses the default model
const TPL = {};
let template = null, numAnchor = null, skinAvg = null;
const SKIN_MAT = /anatomical body\.body|^skin/i;
const DROP = /eyebrow|eyelash|Number_/; // tiny face cards, and the baked-in "12" (we draw real numbers)

export async function loadPaddedModel(url = './assets/models/football-player-padded.glb', dir = './assets/models/') {
  // load every model at once; extra body types are optional and get a time limit so loading can never hang
  const load = (u) => new GLTFLoader().loadAsync(u);
  const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  const extras = ['line', 'skill', 'mid'].map((b) => timeout(load(`${dir}football-player-${b}.glb`), 10000).then((g) => [b, g], () => [b, null]));
  const main = await load(url);
  buildTemplate(main, url);
  TPL.default = { template, numAnchor, skinAvg };
  for (const [b, g] of await Promise.all(extras)) {
    if (!g) continue;
    try { buildTemplate(g, b); TPL[b] = { template, numAnchor, skinAvg }; } catch (e) { console.warn(`player model ${b} failed`, e); }
  }
  ({ template, numAnchor, skinAvg } = TPL.default);
}
function buildTemplate(gltf, url) {
  const mark = (m) => { (window.__padLog = window.__padLog || []).push(String(url).split('/').pop() + ': ' + m); };
  const { base } = rigAssets();
  const src = gltf.scene; src.updateMatrixWorld(true); mark('loaded');
  const parts = []; src.traverse((o) => { if (o.isMesh && !DROP.test(o.name)) parts.push(o); });
  const matName = (o) => [].concat(o.material).map((m) => m.name).join('/');

  // ---- landmarks on the static mesh ----
  const V = (pred) => {
    const out = [];
    for (const p of parts) if (pred(p)) {
      const a = p.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(p.matrixWorld));
    }
    return out;
  };
  const avg = (vs) => { const c = new THREE.Vector3(); for (const v of vs) c.add(v); return c.divideScalar(Math.max(1, vs.length)); };
  const minOf = (vs, k) => vs.reduce((m, v) => Math.min(m, v[k]), Infinity);
  const maxOf = (vs, k) => vs.reduce((m, v) => Math.max(m, v[k]), -Infinity);
  const socks = V((p) => /sock/i.test(p.name)), shoes = V((p) => /shoe/i.test(p.name));
  // an arm sleeve is jersey-colored but part of the body mesh, so count it as arm for measuring elbows
  const isSleeve = (p) => /Team_Primary/.test(matName(p)) && !/Jersey/.test(p.name);
  const gloves = V((p) => /Gloves/.test(matName(p))), skin = V((p) => SKIN_MAT.test(matName(p)) || isSleeve(p));
  const jersey = V((p) => /Jersey/.test(p.name)), pants = V((p) => /Pants/.test(p.name));
  // this model's size relative to the first padded model (1.83 m tall, jersey 0.37 / pants 0.27 half-width)
  const H = Math.max(...parts.map((p) => new THREE.Box3().setFromObject(p).max.y));
  const SY = H / 1.83, SX = Math.max(...jersey.map((v) => Math.abs(v.x))) / 0.37, PX = Math.max(...pants.map((v) => Math.abs(v.x))) / 0.27;
  const lm = {}; mark('metrics SY=' + SY.toFixed(2) + ' SX=' + SX.toFixed(2) + ' PX=' + PX.toFixed(2));
  for (const [side, sx] of [['L', 1], ['R', -1]]) {
    const sk = socks.filter((v) => v.x * sx > 0), sh = shoes.filter((v) => v.x * sx > 0), gl = gloves.filter((v) => v.x * sx > 0);
    lm['ankle' + side] = avg(sk.filter((v) => v.y < 0.17 * SY));
    const skTop = maxOf(sk, 'y'); const knee = avg(sk.filter((v) => v.y > skTop - 0.07 * SY)); knee.y += 0.03 * SY; lm['knee' + side] = knee;
    const zt = maxOf(sh, 'z'); lm['toe' + side] = avg(sh.filter((v) => v.z > zt - 0.07 && v.y < 0.08 * SY));
    const gz0 = minOf(gl, 'z'), gz1 = maxOf(gl, 'z');
    lm['wrist' + side] = avg(gl.filter((v) => v.z < gz0 + 0.05));
    lm['fingers' + side] = avg(gl.filter((v) => v.z > gz1 - 0.05));
    const arm = skin.filter((v) => v.x * sx > 0.2 * SX && v.y > 1.1 * SY && v.y < 1.34 * SY);
    const az = minOf(arm, 'z'); const el = avg(arm.filter((v) => v.z < az + 0.06)); el.z += 0.045; lm['elbow' + side] = el;
  }

  mark('landmarks');
  // ---- pose the skeleton to match ----
  const rig = skeletonClone(base);
  const old = []; rig.traverse((o) => { if (o.isSkinnedMesh) old.push(o); }); old.forEach((o) => o.parent.remove(o));
  rig.scale.multiplyScalar(SY); // match this model's height
  rig.updateMatrixWorld(true);
  const B = (n) => rig.getObjectByName('DEF-' + n);
  const wp = (o) => o.getWorldPosition(new THREE.Vector3());
  const qa = new THREE.Quaternion(), qw = new THREE.Quaternion(), qp = new THREE.Quaternion();
  function aim(bone, endBone, target) {
    rig.updateMatrixWorld(true);
    const p = wp(bone); const cur = wp(endBone).sub(p).normalize(); const want = target.clone().sub(p).normalize();
    qa.setFromUnitVectors(cur, want);
    bone.getWorldQuaternion(qw); bone.parent.getWorldQuaternion(qp);
    bone.quaternion.copy(qp.invert().multiply(qa.multiply(qw)));
    rig.updateMatrixWorld(true);
  }
  // match shoulder and hip width (bone offsets stay put because the clips no longer animate positions)
  function moveTo(bone, x) { const w = wp(bone); w.x = x; bone.position.copy(bone.parent.worldToLocal(w)); rig.updateMatrixWorld(true); }
  for (const [s, sx] of [['L', 1], ['R', -1]]) { moveTo(B('upper_arm' + s), sx * 0.19 * SX); moveTo(B('thigh' + s), sx * 0.09 * PX); }
  for (const s of ['L', 'R']) {
    aim(B('thigh' + s), B('shin' + s), lm['knee' + s]);
    aim(B('shin' + s), B('foot' + s), lm['ankle' + s]);
    if (B('toe' + s)) aim(B('foot' + s), B('toe' + s), lm['toe' + s]);
    aim(B('upper_arm' + s), B('forearm' + s), lm['elbow' + s]);
    aim(B('forearm' + s), B('hand' + s), lm['wrist' + s]);
  }
  rig.updateMatrixWorld(true);

  mark('posed');
  // ---- bone segments (head → tail) in the posed state ----
  const NAMES = ['hips', 'spine001', 'spine002', 'spine003', 'neck', 'head', 'shoulderL', 'shoulderR', 'upper_armL', 'upper_armR',
    'forearmL', 'forearmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'toeL', 'toeR'];
  const TAIL = { hips: 'spine001', spine001: 'spine002', spine002: 'spine003', spine003: 'neck', neck: 'head', shoulderL: 'upper_armL', shoulderR: 'upper_armR',
    upper_armL: 'forearmL', upper_armR: 'forearmR', forearmL: 'handL', forearmR: 'handR', thighL: 'shinL', thighR: 'shinR', shinL: 'footL', shinR: 'footR', footL: 'toeL', footR: 'toeR' };
  const bones = []; rig.traverse((o) => { if (o.isBone) bones.push(o); });
  const seg = {};
  for (const n of NAMES) {
    const b = B(n); if (!b) continue;
    const a = wp(b); let t;
    if (TAIL[n] && B(TAIL[n])) t = wp(B(TAIL[n]));
    else if (n === 'head') t = a.clone().add(new THREE.Vector3(0, 0.24, 0.04));
    else if (n.startsWith('hand')) t = lm['fingers' + n.slice(-1)].clone();
    else if (n.startsWith('toe')) t = a.clone().add(new THREE.Vector3(0, 0, 0.07));
    else continue;
    seg[n] = { a, t, i: bones.indexOf(b) };
  }
  const _ab = new THREE.Vector3(), _ap = new THREE.Vector3();
  const segDist = (s, v) => { _ab.subVectors(s.t, s.a); _ap.subVectors(v, s.a); const k = THREE.MathUtils.clamp(_ap.dot(_ab) / _ab.lengthSq(), 0, 1); return _ap.sub(_ab.multiplyScalar(k)).length(); };

  const TORSO = ['spine001', 'spine002', 'spine003'];
  const ARMS = ['shoulderL', 'shoulderR', 'upper_armL', 'upper_armR', 'forearmL', 'forearmR', 'handL', 'handR'];
  const LEGS = ['thighL', 'thighR', 'shinL', 'shinR'];
  function allowed(p, v) {
    const n = p.name, m = matName(p);
    if (/Helmet|Facemask|Chin_Strap|low-poly|Visor|Hair/.test(n) || /Facemask|Helmet_|Visor|Hair|eyebrow|eyelash|low-poly/.test(m)) return ['head'];
    if (/Belt/.test(n)) return ['hips', 'spine001'];
    if (/Jersey/.test(n)) {
      // only the sleeves and shoulder caps follow the arms; the chest and sides stay with the torso
      const ax = Math.abs(v.x);
      if (ax > 0.27 * SX || (ax > 0.2 * SX && v.y > 1.4 * SY)) return ['spine003', 'shoulderL', 'shoulderR', 'upper_armL', 'upper_armR'];
      return [...TORSO, 'neck'];
    }
    if (/Gloves/.test(m)) return ['handL', 'handR', 'forearmL', 'forearmR'];
    if (isSleeve(p)) return ['upper_armL', 'upper_armR', 'forearmL', 'forearmR', 'shoulderL', 'shoulderR'];
    if (/Pants/.test(n)) return ['hips', ...LEGS];
    if (/sock/i.test(n)) return [...LEGS, 'footL', 'footR'];
    if (/shoe/i.test(n)) return ['shinL', 'shinR', 'footL', 'footR', 'toeL', 'toeR'];
    if (SKIN_MAT.test(m)) {
      if (v.y > 1.5 * SY && Math.abs(v.x) < 0.13 * SX) return ['neck', 'head', 'spine003'];
      if (Math.abs(v.x) < 0.23 * SX && v.y < 1.42 * SY && v.z < 0.2 * SX) return TORSO;
      return [...ARMS, 'spine003'];
    }
    return [...TORSO, 'hips'];
  }
  const sideOk = (name, v) => !((name.endsWith('L') && v.x < -0.03) || (name.endsWith('R') && v.x > 0.03));

  // ---- build skinned parts ----
  template = new THREE.Group(); template.add(rig);
  const skel = new THREE.Skeleton(bones); skel.calculateInverses();
  const v = new THREE.Vector3();
  for (const p of parts) {
    const g = p.geometry.clone(); g.applyMatrix4(p.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const pos = g.attributes.position, N = pos.count;
    const si = new Uint16Array(N * 4), sw = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      v.fromBufferAttribute(pos, i);
      const names = allowed(p, v).filter((n) => seg[n] && sideOk(n, v));
      let b1 = null, d1 = 1e9, b2 = null, d2 = 1e9;
      for (const n of names) { const d = segDist(seg[n], v); if (d < d1) { b2 = b1; d2 = d1; b1 = n; d1 = d; } else if (d < d2) { b2 = n; d2 = d; } }
      const w1 = 1 / Math.pow(Math.max(d1, 0.01), 4), w2 = b2 ? 1 / Math.pow(Math.max(d2, 0.01), 4) : 0;
      si[i * 4] = seg[b1].i; sw[i * 4] = w1 / (w1 + w2);
      if (b2) { si[i * 4 + 1] = seg[b2].i; sw[i * 4 + 1] = w2 / (w1 + w2); }
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    const sm = new THREE.SkinnedMesh(g, p.material);
    sm.name = p.name; sm.frustumCulled = false; sm.castShadow = true;
    template.add(sm); sm.bind(skel, new THREE.Matrix4());
  }
  mark('skinned');
  // number anchors on the chest bone (bind pose), front and back of the jersey
  const chest = B('spine003'), cq = chest.getWorldQuaternion(new THREE.Quaternion()).invert();
  const anchor = (x, y, z, ry) => ({ pos: chest.worldToLocal(new THREE.Vector3(x, y, z)), quat: cq.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry)) });
  // numbers sit just off the jersey surface, measured on this model
  const ny = 1.30 * SY, band = jersey.filter((v) => Math.abs(v.x) < 0.06 && Math.abs(v.y - ny) < 0.05);
  const zf = band.length ? maxOf(band, 'z') : 0.25, zb = band.length ? minOf(band, 'z') : -0.09;
  numAnchor = { front: anchor(0, ny, zf + 0.012, 0), back: anchor(0, ny, zb - 0.012, Math.PI) };
  // average color of the skin texture, so we can tint it to any skin tone
  const skinMat = parts.map((p) => [].concat(p.material)).flat().find((m) => SKIN_MAT.test(m.name));
  skinAvg = new THREE.Color(0.45, 0.3, 0.22);
  try {
    const img = skinMat?.map?.image;
    if (img) {
      const c = document.createElement('canvas'); c.width = c.height = 16; const g2 = c.getContext('2d'); g2.drawImage(img, 0, 0, 16, 16);
      const d = g2.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, bb = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; bb += d[i + 2]; }
      const n = d.length / 4; skinAvg = new THREE.Color().setRGB(r / n / 255, gg / n / 255, bb / n / 255, THREE.SRGBColorSpace);
    }
  } catch (e) { /* keep default */ }
}
export const paddedReady = () => !!TPL.default;
export const paddedTypes = () => Object.keys(TPL);

// one material per (source material, color) pair, shared across players
const matCache = new Map();
function tinted(src, color, key = '') {
  const k = src.uuid + '|' + color + key;
  if (!matCache.has(k)) { const m = src.clone(); m.color.set(color); matCache.set(k, m); }
  return matCache.get(k);
}
function skinMaterial(src, tone) {
  const k = src.uuid + '|skin|' + tone;
  if (!matCache.has(k)) {
    const m = src.clone(); const t = new THREE.Color(tone);
    if (m.map) {
      // mostly a brightness change (keeps the texture's natural hue), with a little of the target hue
      const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
      const k = Math.min(3, lum(t) / Math.max(0.02, lum(skinAvg)));
      const ch = (x, a) => Math.min(3, k * 0.75 + (x / Math.max(0.02, a)) * 0.25);
      m.color.setRGB(ch(t.r, skinAvg.r), ch(t.g, skinAvg.g), ch(t.b, skinAvg.b));
    }
    else m.color.copy(t);
    matCache.set(k, m);
  }
  return matCache.get(k);
}

export function makePaddedPlayer({ jersey, pants, helmet, num, skin = SKIN_TONES[2], build = 'skill', numColor = '#ffffff', stripe = null }) {
  const own = TPL[build]; const T = own || TPL.default;
  ({ template, numAnchor, skinAvg } = T);
  const root = new THREE.Group();
  const body = skeletonClone(template);
  const S = 1.1; // meters to yards, about 6'1"
  const [bx, by, bz] = own ? [1, 1, 1] : (BUILDS[build] || BUILDS.skill); // a dedicated model already has the right build
  body.scale.set(S * bx * 1.02, S * by, S * bz * 1.02);
  root.add(body);
  const meshes = []; body.traverse((o) => { if (o.isSkinnedMesh) { meshes.push(o); o.userData.srcs = [].concat(o.material); } });
  const chest = body.getObjectByName('DEF-spine003');
  const nm = numberMat(num, numColor);
  const numGeo = new THREE.PlaneGeometry(0.15, 0.15);
  const front = new THREE.Mesh(numGeo, nm); front.position.copy(numAnchor.front.pos); front.quaternion.copy(numAnchor.front.quat); chest.add(front);
  const back = new THREE.Mesh(numGeo, nm); back.position.copy(numAnchor.back.pos); back.quaternion.copy(numAnchor.back.quat); back.scale.setScalar(1.25); chest.add(back);
  const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.01; root.add(sh);

  function recolor(c) {
    const accent = c.numColor || c.stripe || '#ffffff';
    const pick = { Team_Primary: c.jersey, Team_Accent: accent, Pants: c.pants, Helmet_Shell: c.helmet, Helmet_Stripe: c.stripe || accent, Socks_Team: c.socks || c.jersey, Gloves: c.glove || '#ececec' };
    for (const m of meshes) {
      const out = m.userData.srcs.map((src) => (SKIN_MAT.test(src.name) ? skinMaterial(src, skin) : pick[src.name] ? tinted(src, pick[src.name]) : src));
      m.material = out.length === 1 ? out[0] : out;
    }
    front.material = back.material = numberMat(num, c.numColor || '#ffffff');
  }
  recolor({ jersey, pants, helmet, stripe, numColor, socks: jersey });
  const player = { root, animate: makeAnimator(body), recolor, is3D: true };
  // procedural throwing arm (right arm), applied on top of the animation clips
  const UA = body.getObjectByName('DEF-upper_armR'), FA = body.getObjectByName('DEF-forearmR'), HA = body.getObjectByName('DEF-handR');
  if (UA && FA && HA) {
    const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), qa = new THREE.Quaternion(), qw = new THREE.Quaternion(), qp = new THREE.Quaternion(), qr = new THREE.Quaternion(), q0 = new THREE.Quaternion();
    // aim a bone so its tail points along a direction given in the player's own frame (x left, y up, z forward); blend by w
    const aim = (bone, tail, dir, w) => {
      root.updateMatrixWorld(true);
      bone.getWorldPosition(v1); tail.getWorldPosition(v2); const cur = v2.sub(v1).normalize();
      root.getWorldQuaternion(qr); const want = dir.clone().normalize().applyQuaternion(qr);
      qa.setFromUnitVectors(cur, want); bone.getWorldQuaternion(qw); bone.parent.getWorldQuaternion(qp);
      q0.copy(bone.quaternion); bone.quaternion.copy(qp.invert().multiply(qa.multiply(qw))); bone.quaternion.copy(q0.slerp(bone.quaternion, w));
    };
    // key poses around the release (t = 0): cocked behind the ear, release up and forward, follow through across the body
    const K = [
      [-0.45, [-0.75, -0.35, -0.1], [-0.2, 0.2, 0.6]],     // carrying the ball at the chest
      [-0.22, [-0.8, 0.25, -0.45], [0.05, 0.9, -0.35]],    // wind up: elbow up and back, ball behind the head
      [0.0, [-0.45, 0.6, 0.55], [-0.05, 0.55, 0.85]],      // release
      [0.22, [0.25, -0.35, 0.85], [0.7, -0.55, 0.3]],      // follow through across the body
    ];
    const lerp3 = (a, b, k) => new THREE.Vector3(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
    player.throwPose = (t) => { // t = seconds relative to the release; outside [-0.6, 0.6] does nothing
      if (t < -0.6 || t > 0.6) return;
      const w = t < -0.45 ? (t + 0.6) / 0.15 : t > 0.3 ? 1 - (t - 0.3) / 0.3 : 1;
      let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++;
      const a = K[i], b = K[i + 1]; const k = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0])));
      const e = k * k * (3 - 2 * k);
      aim(UA, FA, lerp3(a[1], b[1], e), w); aim(FA, HA, lerp3(a[2], b[2], e), w);
    };
    player.handPos = (out) => { root.updateMatrixWorld(true); return HA.getWorldPosition(out); };
    // celebration arms: 'up' (both raised, waving with t), 'pump' (fist pumps), 'one' (right arm pointing up)
    const UAL = body.getObjectByName('DEF-upper_armL'), FAL = body.getObjectByName('DEF-forearmL'), HAL = body.getObjectByName('DEF-handL');
    player.celebrate = (kind, t, w = 1) => {
      if (w <= 0) return;
      const wv = Math.sin(t * 9) * 0.35;
      if (kind === 'up' || kind === 'pump') {
        const pump = kind === 'pump' ? Math.max(0, Math.sin(t * 7)) : 0;
        aim(UA, FA, new THREE.Vector3(-0.45 - wv * 0.3, 0.9 - pump * 0.5, 0.1), w); aim(FA, HA, new THREE.Vector3(-0.15 + wv, 1, 0.05 + pump * 0.6), w);
        if (UAL) { aim(UAL, FAL, new THREE.Vector3(0.45 - wv * 0.3, 0.9 - pump * 0.5, 0.1), w); aim(FAL, HAL, new THREE.Vector3(0.15 + wv, 1, 0.05 + pump * 0.6), w); }
      } else if (kind === 'one') {
        aim(UA, FA, new THREE.Vector3(-0.2, 1, 0.25), w); aim(FA, HA, new THREE.Vector3(-0.05, 1, 0.2), w);
      }
    };
  }
  return player;
}

// Simple two-color version: primary on jersey, helmet and socks; accent on numbers, stripes and trim.
export function setTeamColors(player, primary, accent) {
  player.recolor({ jersey: primary, helmet: primary, socks: primary, stripe: accent, numColor: accent, pants: '#e8e8e8' });
}

// Dev: the padded model straightened into the skeleton's T-pose, as OBJ + MTL text (for uploading to Mixamo).
export function exportTPoseOBJ() {
  const { base } = rigAssets();
  const rig = template.children[0];
  rig.traverse((b) => { if (!b.isBone) return; const r = base.getObjectByName(b.name); if (r) { b.position.copy(r.position); b.quaternion.copy(r.quaternion); b.scale.copy(r.scale); } });
  template.updateMatrixWorld(true);
  const safe = (n) => n.replace(/[^A-Za-z0-9_]+/g, '_');
  let obj = '# QB Sim padded player, T-pose\nmtllib football-player-tpose.mtl\n', mtl = '', vOff = 1;
  const mats = new Map(); const v = new THREE.Vector3();
  template.traverse((sm) => {
    if (!sm.isSkinnedMesh) return;
    const m = [].concat(sm.material)[0]; mats.set(safe(m.name), m);
    const g = sm.geometry, pos = g.attributes.position, uv = g.attributes.uv;
    obj += `o ${safe(sm.name)}\nusemtl ${safe(m.name)}\n`;
    for (let i = 0; i < pos.count; i++) { sm.getVertexPosition(i, v); v.applyMatrix4(sm.matrixWorld); obj += `v ${v.x.toFixed(5)} ${v.y.toFixed(5)} ${v.z.toFixed(5)}\n`; }
    if (uv) for (let i = 0; i < uv.count; i++) obj += `vt ${uv.getX(i).toFixed(5)} ${(uv.getY(i)).toFixed(5)}\n`;
    const idx = g.index ? g.index.array : [...Array(pos.count).keys()];
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] + vOff, b = idx[i + 1] + vOff, c = idx[i + 2] + vOff;
      obj += uv ? `f ${a}/${a} ${b}/${b} ${c}/${c}\n` : `f ${a} ${b} ${c}\n`;
    }
    vOff += pos.count;
  });
  for (const [n, m] of mats) { const c = m.color || new THREE.Color(1, 1, 1); mtl += `newmtl ${n}\nKd ${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)}\n\n`; }
  return { obj, mtl };
}
