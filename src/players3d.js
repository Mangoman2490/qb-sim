// Rigged football players built on the Quaternius CC0 mannequin (assets/players.glb).
// Body regions are painted per vertex (jersey, pants, skin, gloves, socks, cleats);
// helmet, facemask, shoulder pads and numbers are attached to bones.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';

let base = null, clips = {};
const R = { SKIN: 0, JERSEY: 1, PANTS: 2, GLOVE: 3, SOCK: 4, SHOE: 5 };

export const SKIN_TONES = ['#f1c9a5', '#e0ac85', '#c68863', '#a26a46', '#7a4b2f', '#553321'];

export async function loadPlayerModels(url = './assets/players.glb') {
  const gltf = await new GLTFLoader().loadAsync(url);
  base = gltf.scene;
  for (const c of gltf.animations) {
    // drop scale tracks so we can thicken bones per body type without the clips undoing it
    // and drop bone position tracks (except the hips), so each body model can set its own shoulder and hip width
    c.tracks = c.tracks.filter((t) => !t.name.endsWith('.scale') && (!t.name.endsWith('.position') || /hips|root/i.test(t.name)));
    clips[c.name] = c;
  }
  base.traverse((o) => { if (o.isSkinnedMesh) paintRegions(o); });
}

function regionForBone(name) {
  const n = name.replace('DEF-', '');
  if (n.startsWith('head') || n.startsWith('neck')) return R.SKIN;
  if (n.startsWith('spine') || n.startsWith('shoulder')) return R.JERSEY;
  if (n.startsWith('upper_arm')) return 'upperArm';
  if (n.startsWith('forearm')) return R.SKIN;
  if (n.startsWith('hand') || n.startsWith('f_') || n.startsWith('thumb')) return R.GLOVE;
  if (n.startsWith('hips') || n.startsWith('thigh')) return R.PANTS;
  if (n.startsWith('shin')) return 'shin';
  if (n.startsWith('foot') || n.startsWith('toe')) return R.SHOE;
  return R.JERSEY;
}

// One float attribute per vertex picks a palette slot, from the vertex's strongest bone.
function paintRegions(mesh) {
  const g = mesh.geometry;
  if (g.getAttribute('region')) return;
  const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), pos = g.getAttribute('position');
  const bones = mesh.skeleton.bones;
  const region = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    let best = 0, bw = -1;
    for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
    let r = regionForBone(bones[best].name);
    const x = Math.abs(pos.getX(i)), y = pos.getY(i);
    if (r === 'upperArm') r = x < 0.34 ? R.JERSEY : R.SKIN; // short sleeves
    if (r === 'shin') r = y > 0.44 ? R.PANTS : R.SOCK;      // pants end just under the knee
    region[i] = r;
  }
  g.setAttribute('region', new THREE.BufferAttribute(region, 1));
}

// roughness per region: skin, jersey (matte mesh), pants (slight sheen), gloves, socks, cleats
const ROUGH = [0.55, 0.82, 0.5, 0.45, 0.85, 0.35];
function playerMaterial(palette) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.palette = { value: palette };
    shader.uniforms.roughs = { value: ROUGH };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float region;\nvarying float vRegion;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRegion = region;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 palette[6];\nuniform float roughs[6];\nvarying float vRegion;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );',
        'vec4 diffuseColor = vec4( palette[ int( vRegion + 0.5 ) ], opacity );')
      .replace('float roughnessFactor = roughness;', 'float roughnessFactor = roughs[ int( vRegion + 0.5 ) ];');
  };
  m.customProgramCacheKey = () => 'qbsim-player';
  return m;
}

// ---- gear ----
const gearMat = new Map();
const lambert = (c, roughness = 0.8, metalness = 0) => {
  const k = `${c}|${roughness}|${metalness}`;
  if (!gearMat.has(k)) gearMat.set(k, new THREE.MeshStandardMaterial({ color: c, roughness, metalness }));
  return gearMat.get(k);
};
const helmetGeo = new THREE.SphereGeometry(0.152, 18, 14);
const barGeo = new THREE.TorusGeometry(0.14, 0.008, 4, 16, Math.PI);
const vbarGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.085, 4);
// stripe = two thin sphere wedges (front half, back half) painted just over the shell
const stripeGeos = [Math.PI / 2, Math.PI * 1.5].map((c) => new THREE.SphereGeometry(0.1535, 4, 10, c - 0.09, 0.18, 0, Math.PI * 0.52));
const padsGeo = (() => { const g = new THREE.CapsuleGeometry(0.08, 0.36, 4, 10); g.rotateZ(Math.PI / 2); return g; })();
const chestGeo = new THREE.CapsuleGeometry(0.155, 0.1, 6, 14);
const numGeo = new THREE.PlaneGeometry(0.17, 0.17);
const shadowGeo = new THREE.CircleGeometry(0.5, 18);
const shadowMat = new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.2, depthWrite: false });
const numCache = new Map();
function numberMat(num, color) {
  const key = num + color;
  if (numCache.has(key)) return numCache.get(key);
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.font = 'bold 92px Arial Black, Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.strokeText(String(num), 64, 70); g.fillStyle = color; g.fillText(String(num), 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.75 });
  numCache.set(key, m); return m;
}

export function rigAssets() { return { base, clips }; }

function findBone(root, name) { let b = null; root.traverse((o) => { if (o.isBone && o.name === name) b = o; }); return b; }

const BUILDS = { line: [1.24, 1.0, 1.2], skill: [0.98, 1.0, 0.98], mid: [1.08, 1.0, 1.06] };

export function makePlayer3D({ jersey, pants, helmet, num, skin = SKIN_TONES[2], build = 'skill', glove = '#e8e8e8', numColor = '#ffffff', stripe = null }) {
  const root = new THREE.Group();
  const body = skeletonClone(base);
  const S = 1.1; // meters to yards, and a touch taller (about 6'2")
  const [bx, by, bz] = BUILDS[build] || BUILDS.skill;
  body.scale.set(S * bx, S * by, S * bz);
  root.add(body);
  const palette = [skin, jersey, pants, glove, jersey, '#151515'].map((c) => new THREE.Color(c));
  const mat = playerMaterial(palette);
  body.traverse((o) => { if (o.isSkinnedMesh) { o.material = mat; o.frustumCulled = false; o.castShadow = true; } });
  // athletic build: thicker thighs and arms (linemen most)
  const thick = build === 'line' ? 1.22 : build === 'mid' ? 1.15 : 1.1;
  body.traverse((o) => {
    if (!o.isBone) return;
    if (/^DEF-thigh/.test(o.name)) o.scale.set(thick, 1, thick);
    else if (/^DEF-upper_arm/.test(o.name)) o.scale.set(thick, 1, thick);
  });

  // helmet + facemask
  const head = findBone(body, 'DEF-head');
  const h = new THREE.Group(); h.position.set(0, 0.118, 0.0); head.add(h);
  const shell = new THREE.Mesh(helmetGeo, lambert(helmet, 0.16, 0.12)); shell.scale.set(1.0, 1.0, 1.12); shell.position.z = -0.01; h.add(shell);
  const maskMat = lambert(0xb4bac2, 0.3, 0.75);
  // two horizontal bars wrapping the front of the face, plus a center bar
  for (const [y, s] of [[-0.055, 0.96], [-0.012, 1.0]]) {
    const bar = new THREE.Mesh(barGeo, maskMat);
    bar.rotation.set(Math.PI / 2, 0, 0); // arc runs from the right ear, across the face (+z), to the left ear
    bar.scale.set(s, s * 1.12, s); bar.position.set(0, y, 0.0); h.add(bar);
  }
  const vb = new THREE.Mesh(vbarGeo, maskMat); vb.position.set(0, -0.035, 0.157); h.add(vb);
  const stripes = [];
  if (stripe) for (const g of stripeGeos) { const m = new THREE.Mesh(g, lambert(stripe, 0.16, 0.12)); shell.add(m); stripes.push(m); }

  // shoulder pads + chest bulk under the jersey, with numbers
  const chest = findBone(body, 'DEF-spine003');
  const jm = lambert(jersey, 0.82);
  const pads = new THREE.Mesh(padsGeo, jm); pads.scale.set(1, 1, 1.9); pads.position.set(0, 0.13, -0.01); chest.add(pads);
  const bulk = new THREE.Mesh(chestGeo, jm); bulk.scale.set(1.08, 1, 0.8); bulk.position.set(0, -0.03, -0.005); chest.add(bulk);
  const nm = numberMat(num, numColor);
  const front = new THREE.Mesh(numGeo, nm); front.position.set(0, -0.01, 0.136); chest.add(front);
  const back = new THREE.Mesh(numGeo, nm); back.position.set(0, 0.0, -0.137); back.rotation.y = Math.PI; chest.add(back);

  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.01; root.add(sh);

  const animate = makeAnimator(body);
  // swap uniforms between games without rebuilding the player
  function recolor(c) {
    palette[1].set(c.jersey); palette[2].set(c.pants); palette[4].set(c.socks || c.jersey);
    shell.material = lambert(c.helmet, 0.16, 0.12);
    for (const m of stripes) m.material = lambert(c.stripe || c.jersey, 0.16, 0.12);
    pads.material = bulk.material = lambert(c.jersey, 0.82);
    front.material = back.material = numberMat(num, c.numColor || '#ffffff');
  }
  return { root, animate, recolor, is3D: true };
}

// animation: blend idle / stance / jog / sprint / push by weight
export function makeAnimator(body) {
  const mixer = new THREE.AnimationMixer(body);
  const A = {};
  for (const [k, n] of [['idle', 'Idle_Loop'], ['stance', 'Crouch_Idle_Loop'], ['jog', 'Jog_Fwd_Loop'], ['sprint', 'Sprint_Loop'], ['push', 'Push_Loop']]) {
    const a = mixer.clipAction(clips[n]); a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0); a.time = Math.random() * clips[n].duration; A[k] = a;
  }
  const w = { idle: 1, stance: 0, jog: 0, sprint: 0, push: 0 };

  function animate(dt, speed, stance = 0, push = false) {
    const t = { idle: 0, stance: 0, jog: 0, sprint: 0, push: 0 };
    if (push) t.push = 1;
    else if (stance > 0.6 && speed < 0.5) t.stance = 1;
    else if (stance > 0.05 && speed < 0.5) { t.idle = 1 - stance; t.stance = stance; } // standing ready, slight knee bend
    else if (speed < 0.6) t.idle = 1;
    else if (speed < 4.5) { t.jog = 1; }
    else { const k = Math.min(1, (speed - 4.5) / 2); t.jog = 1 - k; t.sprint = k; }
    const rate = Math.min(1, dt * 9);
    for (const k in w) { w[k] += (t[k] - w[k]) * rate; A[k].setEffectiveWeight(w[k]); }
    A.jog.timeScale = Math.max(0.6, speed / 3.6);
    A.sprint.timeScale = Math.max(0.7, speed / 7.2);
    A.push.timeScale = 1.3;
    mixer.update(dt);
  }
  return animate;
}
export { numberMat, shadowGeo, shadowMat, BUILDS };
