// Formation, routes and the starter playbook.
// Units are yards. Route points are [outside, downfield], relative to the receiver's start:
// "outside" means toward that receiver's sideline, negative means toward the middle.

export const FORMATION = {
  // x: lateral (+ = QB's right), d: yards behind the line of scrimmage
  X:  { x: -19,  d: 0.6, kind: 'WR' },
  H:  { x: -11,  d: 1.4, kind: 'WR' },
  Y:  { x: 5.4,  d: 0.7, kind: 'TE' },
  Z:  { x: 19,   d: 1.4, kind: 'WR' },
  RB: { x: 1.7,  d: 5.2, kind: 'RB' },
};
export const QB_DEPTH = 5;            // shotgun depth behind the line
export const OL_X = [-4.4, -2.2, 0, 2.2, 4.4];
export const RECEIVERS = ['RB', 'X', 'H', 'Y', 'Z']; // left-to-right button order fallback

export const ROUTES = {
  go:       [[0, 45]],
  seam:     [[0, 45]],
  slant:    [[0, 2], [-9, 9], [-22, 16]],
  hitch:    [[0, 6], [0.3, 5]],
  curl:     [[0, 12], [-1, 10]],
  out:      [[0, 10], [10, 10]],
  corner:   [[0, 11], [9, 24]],
  post:     [[0, 12], [-10, 32]],
  dig:      [[0, 12], [-20, 12]],
  drag:     [[0, 2], [-32, 4]],
  shallow:  [[0, 4], [-32, 6]],
  flat:     [[3, 1], [12, 2]],
  stick:    [[0, 6], [-0.5, 6]],
  cross:    [[0, 6], [-12, 14], [-32, 18]],
  wheel:    [[5, 0], [9, 4], [9, 45]],
  check:    [[4, 0], [7, 3]],
  runBlock: [[0, 3]],
  fade:     [[1, 5], [3.5, 40]],
  snag:     [[0, 5], [-2.5, 6]],
  sail:     [[0, 11], [9, 17]],
  dagger:   [[0, 15], [-20, 16]],
  levelsIn: [[0, 6], [-16, 6]],
  bubble:   [[3, -1], [9, 0]],
  screen:   [[3, -1.5], [8, -1.5], [9, 8]],
  quickOut: [[0, 5], [8, 5]],
  comeback:   [[0, 15], [3, 12]],
  deepOut:    [[0, 15], [11, 15]],
  speedOut:   [[0, 6], [9, 7]],
  postCorner: [[0, 10], [-4, 16], [7, 26]],
  skinny:     [[0, 8], [-4, 32]],
  whip:       [[0, 5], [-4, 5], [5, 6]],
  hook:       [[0, 9], [-0.5, 8]],
  deepCross:  [[0, 10], [-30, 22]],
  swing:      [[4, -1], [12, 1], [14, 4]],
  angle:      [[5, 1], [2, 6], [-6, 9]],
  arrow:      [[3, 1], [9, 4]],
  block:    null,   // stays home and pass-blocks
  run:      'run',  // RB on run plays: goes to the mesh point for the handoff
  fake:     'fake', // play-action: RB fakes the handoff, then blocks
  flea:     'flea', // flea flicker: RB takes the handoff, then pitches it back to the QB
};

export const PLAYS = [
  { name: 'Slant Flood', type: 'pass', tags: ['short'],
    routes: { X: 'slant', Z: 'slant', H: 'flat', Y: 'seam', RB: 'check' } },
  { name: 'Mesh', type: 'pass', tags: ['short', 'mid'],
    routes: { X: 'drag', Z: 'shallow', H: 'corner', Y: 'curl', RB: 'wheel' } },
  { name: 'Four Verts', type: 'pass', tags: ['deep'],
    routes: { X: 'go', Z: 'go', H: 'seam', Y: 'seam', RB: 'check' } },
  { name: 'Smash', type: 'pass', tags: ['mid'],
    routes: { X: 'hitch', H: 'corner', Z: 'hitch', Y: 'corner', RB: 'block' } },
  { name: 'Curl-Flat', type: 'pass', tags: ['short', 'mid'],
    routes: { X: 'curl', Z: 'curl', H: 'flat', Y: 'flat', RB: 'check' } },
  { name: 'Y-Cross', type: 'pass', tags: ['mid', 'deep'],
    routes: { X: 'post', Z: 'go', H: 'flat', Y: 'cross', RB: 'check' } },
  { name: 'Drive', type: 'pass', tags: ['mid'],
    routes: { X: 'go', Z: 'dig', H: 'shallow', Y: 'curl', RB: 'check' } },
  { name: 'Stick', type: 'pass', tags: ['short'],
    routes: { X: 'go', Z: 'stick', H: 'stick', Y: 'flat', RB: 'block' } },
  { name: 'Levels', type: 'pass', tags: ['short', 'mid'],
    routes: { X: 'dig', H: 'levelsIn', Z: 'go', Y: 'flat', RB: 'check' } },
  { name: 'Dagger', type: 'pass', tags: ['mid', 'deep'],
    routes: { X: 'dagger', H: 'seam', Z: 'curl', Y: 'flat', RB: 'check' } },
  { name: 'Sail', type: 'pass', tags: ['mid'],
    routes: { X: 'post', H: 'drag', Z: 'go', Y: 'sail', RB: 'flat' } },
  { name: 'Spacing', type: 'pass', tags: ['short', 'redzone'],
    routes: { X: 'hitch', H: 'snag', Z: 'corner', Y: 'flat', RB: 'check' } },
  { name: 'Double Fade', type: 'pass', tags: ['redzone', 'deep'],
    routes: { X: 'fade', H: 'slant', Z: 'fade', Y: 'snag', RB: 'block' } },
  { name: 'Quick Outs', type: 'pass', tags: ['short', 'redzone'],
    routes: { X: 'quickOut', H: 'seam', Z: 'quickOut', Y: 'stick', RB: 'check' } },
  { name: 'Bubble Go', type: 'pass', tags: ['short'],
    routes: { X: 'go', H: 'bubble', Z: 'slant', Y: 'seam', RB: 'block' } },
  { name: 'PA Boot', type: 'pass', pa: true, tags: ['mid', 'deep'],
    routes: { X: 'post', H: 'flat', Z: 'out', Y: 'cross', RB: 'fake' } },
  // trick plays: the QB moves, and the defense reacts to it
  { name: 'Flea Flicker', type: 'pass', flea: true, gap: 0.8, tags: ['trick'],
    routes: { X: 'go', Z: 'post', H: 'seam', Y: 'block', RB: 'flea' } },
  { name: 'Naked Boot', type: 'pass', pa: true, boot: -1, tags: ['mid', 'short'],
    routes: { X: 'curl', H: 'flat', Y: 'cross', Z: 'dig', RB: 'fake' } },
  { name: 'RB Screen', type: 'pass', screen: true, tags: ['short'],
    routes: { X: 'go', H: 'go', Z: 'go', Y: 'block', RB: 'screen' } },
  { name: 'Inside Zone', type: 'run', gap: 0.8, tags: ['run', 'goalline'],
    routes: { X: 'runBlock', Z: 'runBlock', H: 'runBlock', Y: 'block', RB: 'run' } },
  { name: 'Outside Zone', type: 'run', gap: 5.5, tags: ['run'],
    routes: { X: 'runBlock', Z: 'runBlock', H: 'runBlock', Y: 'block', RB: 'run' } },
  { name: 'Power', type: 'run', gap: 2.4, tags: ['run', 'goalline'],
    routes: { X: 'runBlock', Z: 'runBlock', H: 'runBlock', Y: 'block', RB: 'run' } },
  { name: 'Counter', type: 'run', gap: -2.8, tags: ['run'],
    routes: { X: 'runBlock', Z: 'runBlock', H: 'runBlock', Y: 'block', RB: 'run' } },
  { name: 'Draw', type: 'run', gap: -1.4, tags: ['run'],
    routes: { X: 'go', Z: 'go', H: 'runBlock', Y: 'block', RB: 'run' } },
  // ---- more of the playbook (added after the originals so play numbers above stay the same) ----
  { name: 'Mills', type: 'pass', tags: ['mid', 'deep'],
    routes: { X: 'post', Z: 'dig', H: 'flat', Y: 'seam', RB: 'check' } },
  { name: 'Yankee', type: 'pass', pa: true, tags: ['deep'],
    routes: { X: 'post', Z: 'deepCross', H: 'flat', Y: 'block', RB: 'fake' } },
  { name: 'Hank', type: 'pass', tags: ['short'],
    routes: { X: 'curl', Z: 'curl', H: 'hook', Y: 'flat', RB: 'check' } },
  { name: 'Flood', type: 'pass', tags: ['mid'],
    routes: { X: 'post', H: 'drag', Z: 'go', Y: 'sail', RB: 'arrow' } },
  { name: 'Shallow Cross', type: 'pass', tags: ['short', 'mid'],
    routes: { X: 'go', H: 'shallow', Z: 'dig', Y: 'hook', RB: 'check' } },
  { name: 'Scissors', type: 'pass', tags: ['mid', 'deep'],
    routes: { X: 'post', H: 'corner', Z: 'comeback', Y: 'flat', RB: 'check' } },
  { name: 'Post-Wheel', type: 'pass', tags: ['deep'],
    routes: { X: 'post', H: 'wheel', Z: 'hitch', Y: 'block', RB: 'check' } },
  { name: 'Texas', type: 'pass', tags: ['short'],
    routes: { X: 'go', Z: 'go', H: 'hook', Y: 'seam', RB: 'angle' } },
  { name: 'Smash-Fade', type: 'pass', tags: ['redzone', 'mid'],
    routes: { X: 'fade', H: 'corner', Z: 'hitch', Y: 'snag', RB: 'check' } },
  { name: 'Slot Fade', type: 'pass', tags: ['redzone'],
    routes: { X: 'hitch', H: 'fade', Z: 'hitch', Y: 'flat', RB: 'block' } },
  { name: 'Shot Play', type: 'pass', tags: ['deep'],
    routes: { X: 'postCorner', Z: 'skinny', H: 'drag', Y: 'block', RB: 'block' } },
  { name: 'Speed Outs', type: 'pass', tags: ['short'],
    routes: { X: 'speedOut', Z: 'speedOut', H: 'whip', Y: 'flat', RB: 'check' } },
  { name: 'Comebacks', type: 'pass', tags: ['mid'],
    routes: { X: 'comeback', Z: 'comeback', H: 'seam', Y: 'hook', RB: 'swing' } },
  { name: 'Dig-Wheel', type: 'pass', tags: ['mid', 'deep'],
    routes: { X: 'dig', H: 'wheel', Z: 'go', Y: 'stick', RB: 'check' } },
  { name: 'PA Shot', type: 'pass', pa: true, tags: ['deep'],
    routes: { X: 'post', Z: 'go', H: 'deepCross', Y: 'block', RB: 'fake' } },
  { name: 'Swing', type: 'pass', tags: ['short'],
    routes: { X: 'go', Z: 'go', H: 'slant', Y: 'block', RB: 'swing' } },
  { name: 'Deep Outs', type: 'pass', tags: ['mid'],
    routes: { X: 'deepOut', Z: 'deepOut', H: 'drag', Y: 'seam', RB: 'check' } },
  { name: 'Toss', type: 'run', gap: 6.3, tags: ['run'],
    routes: { X: 'runBlock', Z: 'runBlock', H: 'runBlock', Y: 'block', RB: 'run' } },
  { name: 'Duo', type: 'run', gap: 1.6, tags: ['run', 'goalline'],
    routes: { X: 'runBlock', Z: 'runBlock', H: 'runBlock', Y: 'block', RB: 'run' } },
  { name: 'Trap', type: 'run', gap: -0.6, tags: ['run'],
    routes: { X: 'runBlock', Z: 'runBlock', H: 'runBlock', Y: 'block', RB: 'run' } },
  { name: 'Stretch Weak', type: 'run', gap: -5.5, tags: ['run'],
    routes: { X: 'runBlock', Z: 'runBlock', H: 'runBlock', Y: 'block', RB: 'run' } },
  { name: 'Iso', type: 'run', gap: 0.2, tags: ['run', 'goalline'],
    routes: { X: 'runBlock', Z: 'runBlock', H: 'runBlock', Y: 'block', RB: 'run' } },
];

// Coach play call by situation.
export function coachCall(down, toGo, ballOn, rng = Math.random) {
  let weights;
  if (toGo <= 2) weights = { run: 5, short: 3, mid: 1, deep: 0.5 };
  else if (toGo >= 9 && down >= 2) weights = { run: 0.5, short: 1, mid: 3, deep: 2.5 };
  else if (down === 1) weights = { run: 3, short: 2, mid: 2, deep: 1 };
  else weights = { run: 1.5, short: 3, mid: 2.5, deep: 1 };
  if (100 - ballOn <= 12) { weights.deep = 0.2; weights.redzone = 4; } // little room in the red zone
  if (100 - ballOn <= 3) weights.goalline = 5;
  weights.trick = 100 - ballOn > 25 ? 0.35 : 0; // the coach dials up a trick play now and then
  // the coach mixes it up: anything called in the last few plays is much less likely to come back right away
  const scored = PLAYS.map((p, i) => Math.max(...p.tags.map((t) => weights[t] || 0)) * (RECENT.includes(i) ? 0.1 : 1));
  const total = scored.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  let pickI = 0;
  for (let i = 0; i < PLAYS.length; i++) { r -= scored[i]; if (r <= 0) { pickI = i; break; } }
  RECENT.push(pickI); if (RECENT.length > 6) RECENT.shift();
  return pickI;
}
const RECENT = [];

// World waypoints for one receiver. startX/startZ are world coords; downfield is -z.
export function routeWaypoints(routeName, startX, startZ) {
  const pts = ROUTES[routeName];
  if (!pts || pts === 'run' || pts === 'fake' || pts === 'flea') return [];
  const out = Math.sign(startX) || 1;
  return pts.map(([o, d]) => ({ x: clampX(startX + o * out), z: startZ - d }));
}

function clampX(x) { return Math.max(-25.6, Math.min(25.6, x)); }

// 4th-down coach (2021–2025 NFL tendencies; see DESIGN.md).
export function fourthDownCall(toGo, ballOn, kickLeg = 1, rng = Math.random) {
  const yardsToGoal = 100 - ballOn;
  const fgDist = yardsToGoal + 17;
  const fgRange = fgDist <= 50 + kickLeg * 3;
  const band = toGo <= 1 ? 0 : toGo <= 3 ? 1 : toGo <= 6 ? 2 : 3;
  let col;
  if (yardsToGoal <= 5) col = 3;
  else if (fgRange) col = 2;
  else if (ballOn >= 55) col = 1; // opp 45 to FG range: no man's land
  else col = 0;
  const table = [
    [0.45, 0.85, 0.70, 0.90],
    [0.12, 0.45, 0.30, 0.55],
    [0.03, 0.20, 0.08, 0.25],
    [0.00, 0.08, 0.02, 0.10],
  ];
  if (rng() < table[band][col]) return { call: 'go' };
  if (fgRange) {
    const make = Math.max(0.15, Math.min(0.99, 1.02 - Math.max(0, fgDist - 30) * 0.022));
    return { call: 'fg', dist: fgDist, made: rng() < make };
  }
  return { call: 'punt' };
}
