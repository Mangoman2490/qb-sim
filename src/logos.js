// Team logos: a simple badge with the team's initials in its colors.
// To use your own artwork instead, drop a square PNG at assets/logos/<TEAM ID>.png (e.g. assets/logos/DAL.png).
const cache = new Map();
const missing = new Set();
const byId = new Map();

function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rgb(hex) { const n = parseInt(String(hex).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function lum(hex) { const [r, g, b] = rgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
function contrast(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }

// Team badge: a circle in the main color, a ring in the second color, and the team's initials.
export function logoCanvas(t, size = 256) {
  const key = [t.id, t.abbr, t.c1, t.c2, size].join('|');
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); g.scale(size / 256, size / 256);
  const c1 = t.c1 || '#333333';
  let c2 = t.c2 || '#ffffff';
  if (contrast(c1, c2) < 1.4) c2 = lum(c1) > 0.4 ? '#111418' : '#ffffff';
  const ink = lum(c1) > 0.6 ? (contrast(c2, c1) > 2 ? c2 : '#111418') : '#ffffff';
  g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.fillStyle = c2; g.fill();          // outer ring
  g.beginPath(); g.arc(128, 128, 98, 0, Math.PI * 2); g.fillStyle = c1; g.fill();           // body
  const label = String(t.abbr || t.id || '?').toUpperCase().slice(0, 4);
  const fs = label.length <= 2 ? 112 : label.length === 3 ? 82 : 64;
  g.font = `900 ${fs}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.strokeText(label, 128, 134);
  g.fillStyle = ink; g.fillText(label, 128, 134);
  cache.set(key, c);
  return c;
}

const urlCache = new Map();
export function logoDataURL(t, size = 128) {
  const key = [t.id, t.name, t.abbr, t.c1, t.c2, size].join('|');
  if (!urlCache.has(key)) urlCache.set(key, logoCanvas(t, size).toDataURL('image/png'));
  return urlCache.get(key);
}
export const customLogoPath = (id, base = '') => `${base}assets/logos/${id}.png`;

// <img> HTML for menus: tries your custom PNG first, falls back to the drawn crest.
if (typeof window !== 'undefined') {
  window.__qbLogoFail = (img, id) => { missing.add(id); img.onerror = null; const t = byId.get(id); if (t) img.src = logoDataURL(t); };
}
export function logoImgHTML(t, cls = '') {
  byId.set(t.id, t);
  const src = missing.has(t.id) ? logoDataURL(t) : customLogoPath(t.id);
  return `<img class="logo ${cls}" alt="${t.abbr || ''}" src="${src}" onerror="__qbLogoFail(this,'${t.id}')">`;
}

// For 3D textures: resolves to your custom image if it exists, otherwise the drawn crest.
export function loadLogoImage(t, base = '') {
  if (missing.has(t.id)) return Promise.resolve(logoCanvas(t, 512));
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => { missing.add(t.id); res(logoCanvas(t, 512)); };
    img.src = customLogoPath(t.id, base);
  });
}
