import * as THREE from 'three';
import { logoCanvas, loadLogoImage } from './logos.js';
import { stadiumFor } from './stadiums.js';

// Field: x is lateral (-26.67..26.67), z runs from own end line (+60) to opponent end line (-60).
// Own goal line z=+50, opponent goal line z=-50. Units are yards.
export const HALF_W = 160 / 6; // 26.67
export const goalZ = { own: 50, opp: -50 };
export const yardToZ = (yardFromOwnGoal) => 50 - yardFromOwnGoal;

const matCache = new Map();
export function mat(color) {
  if (!matCache.has(color)) matCache.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
  return matCache.get(color);
}

function fieldTexture(renderer, team, logo) {
  const PX = 19.2; // pixels per yard
  const W = Math.round(53.333 * PX), H = Math.round(120 * PX);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const zToPx = (yardsFromTopEnd) => yardsFromTopEnd * PX; // 0 = far (opponent) end line
  // clean mowing pattern: alternating 5-yard stripes, very light grain
  for (let y = 0; y < 120; y += 5) {
    g.fillStyle = (Math.floor(y / 5) % 2) ? '#3d8a3a' : '#45923f';
    g.fillRect(0, zToPx(y), W, 5 * PX + 1);
  }
  const img = g.getImageData(0, 0, W, H), px = img.data;
  for (let i = 0; i < px.length; i += 4) { const n = (Math.random() - 0.5) * 10; px[i] += n * 0.5; px[i + 1] += n; px[i + 2] += n * 0.4; }
  g.putImageData(img, 0, 0);
  // end zones: team color with a thin accent border and the nickname
  const name = String(team.name || '').toUpperCase();
  for (const [y0, flip] of [[0, true], [110, false]]) {
    g.fillStyle = team.c1; g.fillRect(0, zToPx(y0), W, 10 * PX);
    g.strokeStyle = team.c2; g.lineWidth = PX * 0.45; g.strokeRect(PX * 1.1, zToPx(y0) + PX * 1.1, W - PX * 2.2, 10 * PX - PX * 2.2);
    g.save(); g.translate(W / 2, zToPx(y0 + 5)); if (flip) g.rotate(Math.PI);
    g.font = `italic 900 ${Math.round(PX * 5)}px "Arial Black", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = PX * 0.5; g.strokeStyle = team.c2; g.strokeText(name, 0, 0);
    g.fillStyle = '#ffffff'; g.fillText(name, 0, 0); g.restore();
  }
  g.strokeStyle = '#fff'; g.fillStyle = '#fff';
  g.lineWidth = PX * 0.35; g.strokeRect(PX * 0.18, PX * 0.18, W - PX * 0.36, H - PX * 0.36);
  for (let y = 10; y <= 110; y += 5) {
    g.lineWidth = y === 10 || y === 110 ? PX * 0.3 : PX * 0.17;
    g.beginPath(); g.moveTo(0, zToPx(y)); g.lineTo(W, zToPx(y)); g.stroke();
  }
  const hashX = [HALF_W - 3.08, HALF_W + 3.08].map((x) => x * PX);
  g.lineWidth = PX * 0.12;
  for (let y = 11; y < 110; y++) {
    if (y % 5 === 0) continue;
    const py = zToPx(y);
    for (const hx of hashX) { g.beginPath(); g.moveTo(hx - PX * 0.33, py); g.lineTo(hx + PX * 0.33, py); g.stroke(); }
    g.beginPath(); g.moveTo(PX * 0.4, py); g.lineTo(PX * 1.1, py); g.stroke();
    g.beginPath(); g.moveTo(W - PX * 0.4, py); g.lineTo(W - PX * 1.1, py); g.stroke();
  }
  g.font = `bold ${Math.round(PX * 2)}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let y = 20; y <= 100; y += 10) {
    const label = String(y <= 60 ? y - 10 : 110 - y);
    for (const side of [-1, 1]) {
      g.save(); g.translate(side < 0 ? 12 * PX : W - 12 * PX, zToPx(y)); g.rotate(side < 0 ? Math.PI / 2 : -Math.PI / 2);
      g.fillText(label, 0, 0); g.restore();
    }
  }
  // home team logo at midfield
  if (logo) {
    const sz = 15 * PX;
    g.save(); g.globalAlpha = 0.96; g.drawImage(logo, W / 2 - sz / 2, zToPx(60) - sz / 2, sz, sz); g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

// ---------- stadium bowl ----------
const SKINS = ['#f1c9a5', '#e0ac85', '#c68863', '#a26a46', '#7a4b2f', '#553321'];
function canvasTex(c, repeatU = 1) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.repeat.set(repeatU, 1); return t;
}
// seats in team colors, most of them full of fans wearing team colors
function crowdCanvas(team) {
  // fans as simple colored dots on team-colored seating, with stair aisles between sections
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); const f = (v) => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
  g.fillStyle = shade(team.c1, 0.42); g.fillRect(0, 0, 1024, 512);
  const dots = [team.c1, team.c1, team.c1, shade(team.c1, 1.25), team.c2, '#f2f2f2', '#d9dde3'];
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rows = 16, rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rh + rh / 2, off = (r % 2) * 8;
    for (let x = 10 + off; x < 1024; x += 16) {
      if ((x % 341) < 24 || rnd() < 0.08) continue;
      g.fillStyle = dots[(rnd() * dots.length) | 0];
      g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
    }
  }
  for (let k = 0; k < 3; k++) { g.fillStyle = '#8f96a0'; g.fillRect(k * 341, 0, 20, 512); }
  return c;
}
// padded wall around the field: team color with the logo and city repeating
function wallCanvas(team, logo) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = team.c1; g.fillRect(0, 0, 1024, 64);
  g.fillStyle = team.c2; g.fillRect(0, 0, 1024, 5); g.fillRect(0, 59, 1024, 5);
  g.font = 'italic 900 30px "Arial Black", Arial, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
  const label = `${String(team.city || '').toUpperCase()} ${String(team.name || '').toUpperCase()}`;
  for (let k = 0; k < 2; k++) {
    const x0 = k * 512;
    if (logo) g.drawImage(logo, x0 + 20, 8, 48, 48);
    g.fillStyle = '#ffffff'; g.fillText(label, x0 + 80, 33, 410);
  }
  return c;
}
// LED ribbon board between the decks
function ribbonCanvas(team) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 48;
  const g = c.getContext('2d');
  g.fillStyle = '#0b0d12'; g.fillRect(0, 0, 1024, 48);
  g.font = '900 26px "Arial Black", Arial, sans-serif'; g.textBaseline = 'middle';
  for (let k = 0; k < 4; k++) {
    const x0 = k * 256;
    g.fillStyle = team.c1; g.fillRect(x0 + 6, 10, 26, 28);
    g.fillStyle = team.c2; g.fillRect(x0 + 34, 10, 8, 28);
    g.fillStyle = '#f5f7fa'; g.fillText(k % 2 ? 'QB SNAP' : String(team.abbr || '').toUpperCase(), x0 + 54, 25);
  }
  return c;
}
// Perimeter of the bowl: a rounded rectangle around the field, with outward normals.
const HX = HALF_W + 9, HZ = 60 + 9, RAD = 16, WALL = 2.4;
const PERIM = (() => {
  const pts = [], sx = HX - RAD, sz = HZ - RAD, N = 24;
  const corner = (cx, cz, a0) => { for (let i = 0; i <= N; i++) { const a = a0 + (i / N) * Math.PI / 2; pts.push([cx + Math.cos(a) * RAD, cz + Math.sin(a) * RAD, Math.cos(a), Math.sin(a)]); } };
  corner(sx, sz, 0); corner(-sx, sz, Math.PI / 2); corner(-sx, -sz, Math.PI); corner(sx, -sz, Math.PI * 1.5);
  pts.push(pts[0]);
  return pts;
})();
// A strip all the way around the bowl. f(nx, nz) -> [innerOffset, innerY, outerOffset, outerY].
function strip(f, tileLen) {
  const pos = [], uv = [], idx = [];
  let u = 0;
  PERIM.forEach(([x, z, nx, nz], i) => {
    if (i > 0) u += Math.hypot(x - PERIM[i - 1][0], z - PERIM[i - 1][1]);
    const [io, iy, oo, oy] = f(nx, nz);
    pos.push(x + nx * io, iy, z + nz * io, x + nx * oo, oy, z + nz * oo);
    uv.push(u / tileLen, 0, u / tileLen, 1);
    if (i > 0) { const b = (i - 1) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}

function crowdMaterial(tex) { return new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }); }

function boardCanvas(team, logo) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 288;
  const g = c.getContext('2d');
  g.fillStyle = '#07090d'; g.fillRect(0, 0, 1024, 288);
  g.fillStyle = team.c1; g.fillRect(0, 0, 1024, 18); g.fillRect(0, 270, 1024, 18);
  if (logo) g.drawImage(logo, 40, 34, 220, 220);
  g.fillStyle = '#ffffff'; g.font = 'italic 900 92px "Arial Black", Arial, sans-serif'; g.textBaseline = 'middle';
  g.fillText(String(team.name || '').toUpperCase(), 290, 120, 700);
  g.fillStyle = team.c2 === '#101820' || team.c2 === '#000000' ? '#9aa3b5' : team.c2; g.font = '900 46px "Arial Black", Arial, sans-serif';
  g.fillText(String(team.city || '').toUpperCase(), 294, 205, 700);
  return c;
}
function roofCanvas(color, clear) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, 512, 512);
  if (clear) { g.clearRect(0, 0, 512, 512); g.fillStyle = 'rgba(240,246,252,0.25)'; g.fillRect(0, 0, 512, 512); }
  g.strokeStyle = clear ? 'rgba(60,70,85,0.7)' : 'rgba(0,0,0,0.25)'; g.lineWidth = 6;
  for (let i = 0; i <= 512; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
  if (!clear) { g.fillStyle = 'rgba(255,250,235,0.9)'; for (let i = 32; i < 512; i += 128) for (let j = 32; j < 512; j += 128) { g.beginPath(); g.arc(i, j, 7, 0, Math.PI * 2); g.fill(); } }
  return c;
}
function glassCanvas(team) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#1c2532'; g.fillRect(0, 0, 256, 512);
  for (let y = 6; y < 512; y += 22) for (let x = 6; x < 256; x += 18) { g.fillStyle = Math.random() < 0.35 ? '#e9d9a6' : '#2e3d52'; g.fillRect(x, y, 12, 14); }
  g.fillStyle = team.c1; g.fillRect(0, 0, 256, 10);
  return c;
}
function backdropCanvas(kind) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 320;
  const g = c.getContext('2d');
  const R = (a, b) => a + Math.random() * (b - a);
  if (kind === 'mountains') {
    for (const [col, base, amp, snow] of [['#8fa7c2', 150, 140, true], ['#6f86a3', 210, 90, false]]) {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, 320); let x = 0, y = base;
      while (x < 2048) { g.lineTo(x, y); x += R(40, 120); y = base - R(0, amp); }
      g.lineTo(2048, 320); g.closePath(); g.fill();
      if (snow) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(0, 0, 2048, base - amp * 0.55); g.globalCompositeOperation = 'source-over'; }
    }
  } else if (kind === 'skyline' || kind === 'river') {
    const base = kind === 'river' ? 260 : 300;
    for (let x = 0; x < 2048;) {
      const w = R(30, 90), h = R(40, kind === 'river' ? 150 : 210);
      g.fillStyle = `hsl(215, 18%, ${R(38, 52)}%)`; g.fillRect(x, base - h, w, h);
      g.fillStyle = 'rgba(255,240,190,0.55)';
      for (let yy = base - h + 8; yy < base - 6; yy += 12) for (let xx = x + 5; xx < x + w - 5; xx += 10) if (Math.random() < 0.3) g.fillRect(xx, yy, 4, 5);
      x += w + R(0, 18);
    }
    if (kind === 'river') { g.fillStyle = '#5d86a8'; g.fillRect(0, 262, 2048, 58); }
  } else if (kind === 'lake') {
    g.fillStyle = '#5f8fb4'; g.fillRect(0, 230, 2048, 90);
    g.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < 160; i++) g.fillRect(R(0, 2048), R(236, 318), R(10, 40), 2);
  } else if (kind === 'palms') {
    for (let i = 0; i < 26; i++) {
      const x = R(0, 2048), h = R(140, 250), lean = R(-30, 30);
      g.strokeStyle = '#4b5b4a'; g.lineWidth = 7; g.beginPath(); g.moveTo(x, 320); g.quadraticCurveTo(x + lean * 0.3, 320 - h / 2, x + lean, 320 - h); g.stroke();
      g.strokeStyle = '#3f6b45'; g.lineWidth = 6;
      for (let k = 0; k < 7; k++) { const a = -Math.PI + (k / 6) * Math.PI; g.beginPath(); g.moveTo(x + lean, 320 - h); g.quadraticCurveTo(x + lean + Math.cos(a) * 40, 320 - h - 20 + Math.sin(a) * 10, x + lean + Math.cos(a) * 70, 320 - h + 25); g.stroke(); }
    }
  }
  return c;
}

export function buildWorld(scene, renderer, home = { id: 'CAR', city: 'Carolina', name: 'Panthers', abbr: 'CAR', c1: '#0085CA', c2: '#101820' }) {
  const sc = document.createElement('canvas'); sc.width = 2; sc.height = 256;
  const sg = sc.getContext('2d'); const grad = sg.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#3f7fc4'); grad.addColorStop(0.55, '#8cc0ea'); grad.addColorStop(1, '#dcefff');
  sg.fillStyle = grad; sg.fillRect(0, 0, 2, 256);
  const skyTex = new THREE.CanvasTexture(sc); skyTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = skyTex;
  scene.fog = new THREE.Fog(0xcfe4f5, 110, 260);
  const greySky = (top, mid, bot) => { const c = document.createElement('canvas'); c.width = 2; c.height = 256; const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, top); g.addColorStop(0.55, mid); g.addColorStop(1, bot); x.fillStyle = g; x.fillRect(0, 0, 2, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const rainSky = greySky('#39424b', '#5d6872', '#7d8790'), snowSky = greySky('#7b858f', '#a7b0b8', '#c3cad1');
  const WXB = { w: 44, h: 18, d: 44 };
  let wx = 'clear', precip = null, lookIndoor = false, base = null;

  const hemi = new THREE.HemisphereLight(0xdfefff, 0x3a5a2a, 0.7); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d8, 2.6);
  sun.position.set(-30, 60, 20); scene.add(sun); scene.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 30, bottom: -30, near: 1, far: 160 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;

  // sideline apron (darker turf out to the wall) and the field
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat(0x2e6a2b));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; scene.add(ground);
  const field = new THREE.Mesh(new THREE.PlaneGeometry(53.333, 120),
    new THREE.MeshStandardMaterial({ map: fieldTexture(renderer, home, null), roughness: 0.95 }));
  field.rotation.x = -Math.PI / 2; field.receiveShadow = true; scene.add(field);

  for (const gz of [-60, 60]) {
    const y = mat(0xf2d230);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3.3), y); post.position.set(0, 1.65, gz);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 6.17), y);
    bar.rotation.z = Math.PI / 2; bar.position.set(0, 3.3, gz);
    const up1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 10), y); up1.position.set(-3.08, 8.3, gz);
    const up2 = up1.clone(); up2.position.x = 3.08;
    scene.add(post, bar, up1, up2);
  }

  const losLine = new THREE.Mesh(new THREE.PlaneGeometry(53.3, 0.22),
    new THREE.MeshBasicMaterial({ color: 0x3d8bff, transparent: true, opacity: 0.85, depthWrite: false }));
  losLine.rotation.x = -Math.PI / 2; losLine.position.y = 0.015; scene.add(losLine);
  const fdLine = new THREE.Mesh(new THREE.PlaneGeometry(53.3, 0.22),
    new THREE.MeshBasicMaterial({ color: 0xffd23d, transparent: true, opacity: 0.9, depthWrite: false }));
  fdLine.rotation.x = -Math.PI / 2; fdLine.position.y = 0.016; scene.add(fdLine);

  // ---- the home team's stadium (rebuilt whenever the home team changes) ----
  let stadium = null, owned = [];
  const own = (x) => { owned.push(x); return x; };
  function buildStadium(team, logo) {
    if (stadium) { scene.remove(stadium); for (const o of owned) o.dispose?.(); owned = []; }
    stadium = new THREE.Group(); scene.add(stadium);
    const st = stadiumFor(team.id);
    const sd = { L: 1, R: 1, F: 1, N: 1, ...(st.sides || {}) };
    const [d1, d2] = st.decks || [1, 1];
    const L1 = 20 * d1, R1 = 11 * d1, L2 = 22 * d2, R2 = 16 * d2, RIB = 2.2;
    const sc = (nx, nz) => nx * nx * (nx < 0 ? sd.L : sd.R) + nz * nz * (nz < 0 ? sd.F : sd.N);
    const up = (nx, nz) => { const v = sc(nx, nz); return v < 0.7 ? Math.max(0, (v - 0.25) / 0.45) * v : v; }; // small ends lose the upper deck
    const lowTop = (nx, nz) => WALL + R1 * Math.min(1.2, sc(nx, nz));
    const lowOut = (nx, nz) => L1 * Math.min(1.2, sc(nx, nz));
    const ribH = (nx, nz) => RIB * Math.min(1, up(nx, nz));
    const outer = (nx, nz) => lowOut(nx, nz) + L2 * up(nx, nz);
    const topY = (nx, nz) => lowTop(nx, nz) + ribH(nx, nz) + R2 * up(nx, nz);
    const add = (geo, m) => { own(geo); const o = new THREE.Mesh(geo, m); stadium.add(o); return o; };
    const crowdTex = own(canvasTex(crowdCanvas(team))); crowdTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const crowd = own(crowdMaterial(crowdTex));
    const wallM = own(new THREE.MeshLambertMaterial({ map: own(canvasTex(wallCanvas(team, logo))), side: THREE.DoubleSide }));
    const ribM = own(new THREE.MeshBasicMaterial({ map: own(canvasTex(ribbonCanvas(team))), side: THREE.DoubleSide }));
    const trim = own(new THREE.MeshLambertMaterial({ color: 0xe7e9ee, side: THREE.DoubleSide }));
    const dark = own(new THREE.MeshLambertMaterial({ color: 0x2a2f38, side: THREE.DoubleSide }));
    add(strip(() => [0, 0, 0, WALL], 34), wallM);
    add(strip((nx, nz) => [0.6, WALL, lowOut(nx, nz), lowTop(nx, nz)], 30), crowd);
    add(strip((nx, nz) => [lowOut(nx, nz), lowTop(nx, nz), lowOut(nx, nz), lowTop(nx, nz) + ribH(nx, nz)], 60), ribM);
    add(strip((nx, nz) => [lowOut(nx, nz), lowTop(nx, nz) + ribH(nx, nz), outer(nx, nz), topY(nx, nz)], 30), crowd);
    // back wall + rim on top of the stands
    add(strip((nx, nz) => [outer(nx, nz), topY(nx, nz), outer(nx, nz), topY(nx, nz) + 3], 30), dark);
    add(strip((nx, nz) => [outer(nx, nz) - 0.5, topY(nx, nz) + 3, outer(nx, nz) + 2.5, topY(nx, nz) + 3.4], 30), trim);
    const maxTop = Math.max(...PERIM.map(([, , nx, nz]) => topY(nx, nz)));
    const maxOut = Math.max(...PERIM.map(([, , nx, nz]) => outer(nx, nz)));

    // roofs
    if (st.roof === 'ring' || st.roof === 'wings') {
      add(strip((nx, nz) => {
        const w = st.roof === 'wings' ? nx * nx : 1;
        const o = outer(nx, nz) + 2, i = o - (o - lowOut(nx, nz) * 0.35) * w;
        return [i, topY(nx, nz) + 7 + 1.5 * w, o, topY(nx, nz) + 5];
      }, 30), trim);
    }
    if (st.roof === 'dome' || st.roof === 'oculus' || st.roof === 'canopy') {
      const clear = st.roof === 'canopy';
      const rc = document.createElement('canvas'); rc.width = rc.height = 256; const rg = rc.getContext('2d');
      const base = st.roofColor || '#d8dce2';
      if (clear) { rg.fillStyle = 'rgba(235,242,250,0.35)'; rg.fillRect(0, 0, 256, 256); }
      else { const gr = rg.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, base); gr.addColorStop(1, '#8d949e'); rg.fillStyle = gr; rg.fillRect(0, 0, 256, 256); }
      rg.fillStyle = clear ? 'rgba(70,80,95,0.9)' : '#3b414b'; rg.fillRect(0, 0, 10, 256); rg.fillRect(0, 0, 256, 6); // rib + ring beam
      if (!clear) { rg.fillStyle = '#fff6dc'; rg.fillRect(120, 118, 18, 8); } // a light per panel
      const rt = own(new THREE.CanvasTexture(rc)); rt.colorSpace = THREE.SRGBColorSpace; rt.wrapS = rt.wrapT = THREE.RepeatWrapping;
      rt.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const rm = own(new THREE.MeshLambertMaterial({ map: rt, side: THREE.DoubleSide, transparent: clear, depthWrite: !clear }));
      // rings from the top of the stands toward the middle, scaled copies of the bowl outline
      const tEnd = st.roof === 'oculus' ? 0.72 : 1, RINGS = 14, minS = 0.04, H = 22;
      const pos = [], uv = [], idx = []; const W = PERIM.length;
      for (let j = 0; j <= RINGS; j++) {
        const t = (j / RINGS) * tEnd, sc2 = 1 - t * (1 - minS), y = maxTop + 4 + H * (1 - (1 - t) * (1 - t));
        let u = 0;
        PERIM.forEach(([x, z, nx, nz], i) => {
          if (i > 0) u += Math.hypot(x - PERIM[i - 1][0], z - PERIM[i - 1][1]);
          const o = outer(nx, nz) + 2;
          pos.push((x + nx * o) * sc2, y, (z + nz * o) * sc2); uv.push(u / 14, j * 0.9);
          if (j > 0 && i > 0) { const a0 = (j - 1) * W + i - 1, b0 = j * W + i - 1; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
        });
      }
      const lid = new THREE.BufferGeometry();
      lid.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lid.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      lid.setIndex(idx); lid.computeVertexNormals(); add(lid, rm);
      // team-colored band where the roof meets the stands
      const band = own(new THREE.MeshLambertMaterial({ color: team.c1, side: THREE.DoubleSide }));
      add(strip((nx, nz) => [outer(nx, nz) + 2, maxTop + 4, outer(nx, nz) + 2, maxTop + 0.5], 30), band);
    }
    // suite tower along one sideline
    if (st.tower) {
      const sx = st.tower === 'L' ? -1 : 1;
      const gm = own(new THREE.MeshLambertMaterial({ map: own(new THREE.CanvasTexture(glassCanvas(team))) }));
      gm.map.colorSpace = THREE.SRGBColorSpace; gm.map.wrapS = gm.map.wrapT = THREE.RepeatWrapping; gm.map.repeat.set(6, 2);
      const t = add(new THREE.BoxGeometry(12, maxTop + 22, 84), gm);
      const off = outer(sx, 0) + HX + 6;
      t.position.set(sx * off, (maxTop + 22) / 2, 0);
      const cap = add(new THREE.BoxGeometry(18, 1.2, 90), trim); cap.position.set(sx * (off - 3), maxTop + 22.6, 0);
    }
    // columns along the top of the sideline stands
    if (st.columns) {
      const cm = own(new THREE.MeshLambertMaterial({ color: 0xd9d4c8 })); const cg = own(new THREE.CylinderGeometry(0.9, 1.0, 12, 10));
      for (const sx of [-1, 1]) for (let z = -42; z <= 42; z += 6) {
        const c = new THREE.Mesh(cg, cm); c.position.set(sx * (HX + outer(sx, 0) + 1.5), topY(sx, 0) + 9, z); stadium.add(c);
      }
    }
    // video boards
    const bt = own(canvasTex(boardCanvas(team, logo))); bt.wrapS = THREE.ClampToEdgeWrapping; bt.repeat.set(1, 1);
    const bm = own(new THREE.MeshBasicMaterial({ map: bt, side: THREE.DoubleSide }));
    const endBoard = (zs) => {
      const o = outer(0, zs), y = Math.max(topY(0, zs), 8) + 7;
      const b = add(new THREE.PlaneGeometry(52, 14.6), bm); b.position.set(0, y, zs * (HZ + o * 0.8)); if (zs > 0) b.rotation.y = Math.PI;
      const fr = add(new THREE.BoxGeometry(54, 16.5, 1), dark); fr.position.set(0, y, zs * (HZ + o * 0.8 + 0.8));
    };
    if (st.board === 'far' || st.board === 'ends') endBoard(-1);
    if (st.board === 'ends') endBoard(1);
    if (st.board === 'center') {
      const y = maxTop + 14;
      const box = add(new THREE.BoxGeometry(20, 6.6, 12), dark); box.position.set(0, y, 0);
      for (const [x, z, ry, w] of [[0, 6.06, 0, 19.4], [0, -6.06, Math.PI, 19.4], [10.06, 0, Math.PI / 2, 11.4], [-10.06, 0, -Math.PI / 2, 11.4]]) {
        const sc2 = add(new THREE.PlaneGeometry(w, 6), bm); sc2.position.set(x, y, z); sc2.rotation.y = ry;
      }
      const cable = own(new THREE.CylinderGeometry(0.08, 0.08, 14)); 
      for (const [x, z] of [[-8, -5], [8, -5], [-8, 5], [8, 5]]) { const c2 = new THREE.Mesh(cable, dark); c2.position.set(x, y + 10, z); stadium.add(c2); }
    }
    // scenery past the far end
    if (st.backdrop) {
      const tex = own(new THREE.CanvasTexture(backdropCanvas(st.backdrop))); tex.colorSpace = THREE.SRGBColorSpace;
      const m = own(new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, depthWrite: false }));
      const bd = add(new THREE.PlaneGeometry(620, 97), m); bd.position.set(0, 38, -(HZ + maxOut + 150)); bd.renderOrder = -1;
    }
    // indoor stadiums get flat, even light; open ones keep the sun and sky
    const indoor = st.roof === 'dome';
    scene.background = indoor ? new THREE.Color(0x1d2026) : skyTex;
    scene.fog.color.set(indoor ? 0x2a2e35 : 0xcfe4f5);
    hemi.intensity = indoor ? 1.05 : 0.7;
    sun.intensity = indoor ? 1.7 : 2.6;
    lookIndoor = indoor; base = { bg: scene.background, fog: scene.fog.color.getHex(), hemi: hemi.intensity, sun: sun.intensity };
    applyWeatherLook();
  }

  // dress the stadium for the home team (logo may be your custom PNG or the drawn crest)
  const swap = (m, tex) => { const old = m.map; m.map = tex; m.needsUpdate = true; old?.dispose(); };
  let version = 0;
  function setHome(team, logo = null) {
    const v = ++version;
    if (!logo) {
      logo = logoCanvas(team, 512);
      // if you dropped in assets/logos/<ID>.png, redraw with it once it loads
      loadLogoImage(team).then((img) => { if (img instanceof HTMLImageElement && v === version) { setHome(team, img); } });
    }
    swap(field.material, fieldTexture(renderer, team, logo));
    buildStadium(team, logo);
    return v;
  }
  setHome(home);
  // ---------- weather: grey sky, closer fog, dimmer sun, and falling rain or snow around the camera ----------
  function setWeather(kind = 'clear') {
    wx = kind;
    if (precip) { scene.remove(precip); precip.geometry.dispose(); precip.material.dispose(); precip = null; }
    if (kind === 'rain' || kind === 'snow') {
      const rain = kind === 'rain', N = rain ? 2400 : 2000;
      const seeds = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) { seeds[i * 3] = (Math.random() - 0.5) * WXB.w; seeds[i * 3 + 1] = Math.random() * WXB.h; seeds[i * 3 + 2] = (Math.random() - 0.5) * WXB.d; }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * (rain ? 6 : 3)), 3));
      if (rain) precip = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc4d2de, transparent: true, opacity: 0.5, depthWrite: false }));
      else {
        const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d');
        const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
        const tex = new THREE.CanvasTexture(c);
        precip = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.12, map: tex, transparent: true, depthWrite: false, color: 0xffffff }));
      }
      precip.frustumCulled = false; precip.userData = { rain, seeds, N, t: 0 };
      scene.add(precip);
    }
    applyWeatherLook();
  }
  function applyWeatherLook() {
    scene.fog.near = 110; scene.fog.far = 260;
    if (base) { scene.background = base.bg; scene.fog.color.setHex(base.fog); hemi.intensity = base.hemi; sun.intensity = base.sun; }
    if (wx === 'clear' || lookIndoor) return;
    const snow = wx === 'snow';
    scene.background = snow ? snowSky : rainSky;
    scene.fog.color.set(snow ? 0xc3cad1 : 0x7d8790);
    scene.fog.near = snow ? 40 : 45; scene.fog.far = snow ? 190 : 190;
    hemi.intensity = snow ? 0.8 : 0.55;
    sun.intensity = snow ? 1.15 : 0.85;
  }
  const camP = new THREE.Vector3();
  const wrap = (v, w) => ((v + w / 2) % w + w) % w - w / 2;
  const update = (dt, cam) => {
    if (!precip || !cam) return;
    const U = precip.userData; U.t += dt; cam.getWorldPosition(camP);
    const a = precip.geometry.attributes.position.array, sd = U.seeds;
    const fall = U.rain ? 21 : 1.5;
    for (let i = 0; i < U.N; i++) {
      let y = sd[i * 3 + 1] - fall * dt; if (y < 0) y += WXB.h; sd[i * 3 + 1] = y;
      let x = camP.x + wrap(sd[i * 3] - camP.x, WXB.w), z = camP.z + wrap(sd[i * 3 + 2] - camP.z, WXB.d);
      if (U.rain) { const k = i * 6; a[k] = x; a[k + 1] = y; a[k + 2] = z; a[k + 3] = x + 0.06; a[k + 4] = y + 0.6; a[k + 5] = z + 0.03; }
      else { x += Math.sin(U.t * 0.9 + i) * 0.45; z += Math.cos(U.t * 0.7 + i * 1.3) * 0.3; const k = i * 3; a[k] = x; a[k + 1] = y; a[k + 2] = z; }
    }
    precip.geometry.attributes.position.needsUpdate = true;
  };
  const hype = () => {};
  return { losLine, fdLine, sun, setHome, setWeather, update, hype, homeVersion: () => version };
}

// ---------- players ----------
const numberTexCache = new Map();
function numberTex(num, fg, bg) {
  const key = `${num}|${fg}|${bg}`;
  if (numberTexCache.has(key)) return numberTexCache.get(key);
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 128, 128);
  g.fillStyle = fg; g.font = 'bold 84px Arial Black, Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(num), 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshLambertMaterial({ map: t });
  numberTexCache.set(key, m); return m;
}

const geo = {
  thigh: new THREE.CylinderGeometry(0.095, 0.075, 0.5, 8).translate(0, -0.25, 0),
  shin: new THREE.CylinderGeometry(0.068, 0.055, 0.42, 8).translate(0, -0.69, 0),
  shoe: new THREE.BoxGeometry(0.12, 0.07, 0.24).translate(0, -0.93, 0.04),
  neck: new THREE.CylinderGeometry(0.07, 0.08, 0.14, 8),
  torso: new THREE.BoxGeometry(0.46, 0.58, 0.28),
  pads: new THREE.BoxGeometry(0.68, 0.15, 0.36),
  arm: new THREE.CylinderGeometry(0.075, 0.06, 0.62, 8).translate(0, -0.31, 0),
  helmet: new THREE.SphereGeometry(0.165, 14, 10),
  mask: new THREE.TorusGeometry(0.11, 0.018, 4, 10, Math.PI),
  shadow: new THREE.CircleGeometry(0.55, 16),
  num: new THREE.PlaneGeometry(0.3, 0.3),
};
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });

// Builds a low-poly player. Faces local +z.
export function makePlayer({ jersey, pants, helmet, num, big = false }) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const hip = new THREE.Group(); hip.position.y = 1.0; body.add(hip);
  const legL = new THREE.Group(); legL.position.x = -0.13; hip.add(legL);
  const legR = new THREE.Group(); legR.position.x = 0.13; hip.add(legR);
  for (const leg of [legL, legR]) {
    leg.add(new THREE.Mesh(geo.thigh, mat(pants)));
    leg.add(new THREE.Mesh(geo.shin, mat(jersey)));
    leg.add(new THREE.Mesh(geo.shoe, mat(0x1a1a1a)));
  }
  const upper = new THREE.Group(); hip.add(upper);
  const torso = new THREE.Mesh(geo.torso, mat(jersey)); torso.position.y = 0.32; upper.add(torso);
  const pads = new THREE.Mesh(geo.pads, mat(jersey)); pads.position.y = 0.6; upper.add(pads);
  const neck = new THREE.Mesh(geo.neck, mat(0x8d5a3b)); neck.position.y = 0.73; upper.add(neck);
  const head = new THREE.Mesh(geo.helmet, mat(helmet)); head.position.y = 0.88; upper.add(head);
  const mask = new THREE.Mesh(geo.mask, mat(0x9aa0a8));
  mask.position.set(0, 0.84, 0.11); mask.rotation.z = Math.PI; upper.add(mask);
  const armL = new THREE.Group(); armL.position.set(-0.38, 0.6, 0); upper.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.38, 0.6, 0); upper.add(armR);
  armL.add(new THREE.Mesh(geo.arm, mat(jersey))); armR.add(new THREE.Mesh(geo.arm, mat(jersey)));
  const nm = numberTex(num, '#ffffff', jersey);
  const front = new THREE.Mesh(geo.num, nm); front.position.set(0, 0.33, 0.152); upper.add(front);
  const back = new THREE.Mesh(geo.num, nm); back.position.set(0, 0.36, -0.152); back.rotation.y = Math.PI; upper.add(back);
  const sh = new THREE.Mesh(geo.shadow, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.01; root.add(sh);
  if (big) body.scale.set(1.22, 1.02, 1.18);
  return { root, body, hip, upper, legL, legR, armL, armR, phase: Math.random() * 6 };
}

// Animate pose. speed in yd/s; stance 0..1 (crouch); push = locked up with arms extended.
export function animatePlayer(p, dt, speed, stance = 0, push = false) {
  const run = Math.min(1, speed / 6);
  p.phase += dt * (4 + speed * 1.6);
  const s = Math.sin(p.phase) * 0.8 * run;
  p.legL.rotation.x = s; p.legR.rotation.x = -s;
  p.armL.rotation.x = -s * 0.9; p.armR.rotation.x = s * 0.9;
  const lean = 0.18 * run + stance * 0.95;
  p.upper.rotation.x = lean;
  p.hip.position.y = 1.0 - stance * 0.3 + Math.abs(Math.cos(p.phase)) * 0.04 * run;
  if (push) {
    // low, driving: arms locked out, short choppy steps
    p.upper.rotation.x = 0.55 + Math.sin(p.phase * 0.5) * 0.06;
    p.hip.position.y = 0.86;
    p.armL.rotation.x = -1.45 + Math.sin(p.phase) * 0.12; p.armR.rotation.x = -1.45 - Math.sin(p.phase) * 0.12;
    p.legL.rotation.x = -0.35 + s * 0.5; p.legR.rotation.x = 0.25 - s * 0.5;
  }
  if (stance > 0) {
    p.legL.rotation.x = -0.7 * stance; p.legR.rotation.x = -0.4 * stance;
    p.armL.rotation.x = -1.2 * stance; p.armR.rotation.x = -0.9 * stance;
  }
}

export function makeBall() {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 12), new THREE.MeshStandardMaterial({ color: 0x6b3518, roughness: 0.55 }));
  ball.scale.set(1, 1, 1.65); g.add(ball);
  const lace = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.012, 0.12), mat(0xffffff));
  lace.position.y = 0.105; g.add(lace);
  return g;
}
