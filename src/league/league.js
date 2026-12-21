// League engine: teams, players, schedule, game sim, standings, stats, playoffs,
// MVP race, weekly news, story moments, QB progression, contracts and saves.
import { TEAMS, COLLEGES, ARCHETYPES, QB_ATTRS, ATTR_MAX, FIRST, LAST, ANALYST, STAR_POS } from './data.js';

const R = Math.random;
const rint = (a, b) => a + Math.floor(R() * (b - a + 1));
const pick = (arr) => arr[Math.floor(R() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function gauss() { let u = 0, v = 0; while (!u) u = R(); while (!v) v = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function poisson(l) { const L = Math.exp(-Math.max(0, l)); let k = 0, p = 1; do { k++; p *= R(); } while (p > L); return k - 1; }
const emptyStats = () => ({ gp: 0, cmp: 0, att: 0, pyd: 0, ptd: 0, int: 0, car: 0, ryd: 0, rtd: 0, rec: 0, yds: 0, rectd: 0, sacks: 0, dint: 0, tkl: 0 });
const ord = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');

// ---------------- team edits (kept on this device, apply to every career) ----------------
export function teamEdits() { try { return JSON.parse(localStorage.getItem('qbsim_team_edits') || '{}'); } catch { return {}; } }
export function saveTeamEdit(id, edit) { const e = teamEdits(); e[id] = { ...(e[id] || {}), ...edit }; localStorage.setItem('qbsim_team_edits', JSON.stringify(e)); }
export function resetTeamEdit(id) { const e = teamEdits(); delete e[id]; localStorage.setItem('qbsim_team_edits', JSON.stringify(e)); }
export function teamInfo(L, id) {
  const ref = TEAMS.find((t) => t.id === id) || {};
  const base = L ? L.teams.find((t) => t.id === id) : ref;
  const e = teamEdits()[id] || {};
  // names always come from TEAMS, so older saves pick up renames too
  return { ...base, city: ref.city || base?.city, name: ref.name || base?.name, ...e, abbr: e.abbr || ref.abbr || id };
}
export const teamLabel = (L, id) => { const t = teamInfo(L, id); return `${t.city} ${t.name}`; };
export const pname = (p) => p ? `${p.first[0]}. ${p.last}` : '—';
export const fullName = (p) => p ? `${p.first} ${p.last}` : '—';

// ---------------- creation ----------------
function makePlayer(L, pos, team, opts = {}) {
  const id = 'p' + (L.nextPid++);
  const age = opts.age ?? rint(22, 33);
  const peakBoost = age < 26 ? -3 : age > 31 ? -2 : 0;
  const rating = clamp(Math.round(opts.rating ?? (72 + gauss() * 8 + peakBoost)), 55, 97);
  const p = { id, first: pick(FIRST), last: pick(LAST), pos, team, age, rating, pot: clamp(rating + rint(-2, 10), rating, 99), inj: 0, season: emptyStats(), career: [], rookie: !!opts.rookie, college: opts.college || null };
  L.players[id] = p; return p;
}

export function userRating(L) {
  const a = L.user.attrs; const avg = QB_ATTRS.reduce((s, x) => s + a[x.id], 0) / QB_ATTRS.length;
  return Math.round(58 + avg * 3.7);
}

export function newLeague({ qbFirst, qbLast, archetype, college, seasonLen, qLen, difficulty, draftMode }) {
  const L = {
    v: 1, year: 2027, phase: 'draft', week: 0, nextPid: 1,
    settings: { seasonLen, qLen, difficulty, draftMode },
    teams: TEAMS.map((t) => {
      // Madden-style spread: a team's offense and defense share an overall quality, so true contenders land at 88-94 OVR
      const base = 81 + gauss() * 5;
      const off = clamp(Math.round(base + gauss() * 3.5), 66, 97), def = clamp(Math.round(base + gauss() * 3.5), 66, 97);
      return { ...t, off, def, agg: Math.round(40 + R() * 50), w: 0, l: 0, t: 0, pf: 0, pa: 0, streak: 0 };
    }),
    players: {}, schedule: [], playoffs: null, news: [], mvpLast: [], stories: [],
    history: { champions: [], mvps: [], roty: [], userSeasons: [], records: {} },
    user: null,
  };
  for (const t of L.teams) for (const pos of STAR_POS) makePlayer(L, pos, t.id);
  const arch = ARCHETYPES.find((a) => a.id === archetype);
  const attrs = Object.fromEntries(QB_ATTRS.map((x) => [x.id, 2]));
  for (const [k, v] of Object.entries(arch.bonus)) attrs[k] += v;
  const u = makePlayer(L, 'QB', null, { age: 22, rating: 70, rookie: true, college });
  u.first = qbFirst; u.last = qbLast; u.isUser = true;
  L.user = { pid: u.id, archetype, college, level: 1, xp: 0, points: 0, attrs, contract: null, teamId: null, starter: false, rival: null, pick: null };
  u.rating = userRating(L);
  return L;
}

// ---------------- draft ----------------
export function draftBoard(L) {
  // worst teams pick first (by preseason overall, with a little noise)
  return [...L.teams].map((t) => ({ id: t.id, k: (t.off + t.def) / 2 + gauss() * 2 })).sort((a, b) => a.k - b.k).map((x) => x.id);
}
export function projectedPick(L) {
  const stock = COLLEGES.find((c) => c.id === L.user.college)?.stock ?? 2;
  return { 4: [1, 6], 3: [5, 14], 2: [12, 24], 1: [20, 32] }[stock];
}
// teams the player can end up on, given the draft mode
export function draftOptions(L) {
  const order = L.draftOrder || (L.draftOrder = draftBoard(L));
  const [a, b] = projectedPick(L);
  if (L.settings.draftMode === 'choose') return order.map((id, i) => ({ id, pick: i + 1 }));
  if (L.settings.draftMode === 'top3') {
    const start = rint(a, Math.max(a, b - 2)) - 1;
    return [0, 1, 2].map((k) => ({ id: order[start + k], pick: start + k + 1 }));
  }
  const p = rint(a, b) - 1; return [{ id: order[p], pick: p + 1 }];
}
export function teamOvr(t) { return Math.round((t.off + t.def) / 2); }

export function signWithTeam(L, teamId, years, pickNo = null) {
  const u = L.user, me = L.players[u.pid];
  u.teamId = teamId; me.team = teamId; u.contract = { years, signed: L.year };
  if (pickNo) u.pick = pickNo;
  const qb = starterQB(L, teamId, true);
  u.starter = depthChart(L, teamId).starter;
  if (u.starter && qb) { qb.backup = true; }
}

// Would the user start for this team? Top-12 teams keep their QB; weaker teams hand you the job
// unless their QB is clearly better than you.
export function depthChart(L, teamId) {
  const me = L.players[L.user.pid];
  const qb = starterQB(L, teamId, true);
  const rank = [...L.teams].sort((a, b) => teamOvr(b) - teamOvr(a)).findIndex((x) => x.id === teamId);
  if (!qb) return { starter: true, why: 'No QB on the roster' };
  if (rank < 12) return { starter: false, qb, why: `Contender: ${pname(qb)} (${qb.rating}) keeps the job` };
  if (rank >= 22) return { starter: true, qb, why: `Rebuilding: the job is yours over ${pname(qb)} (${qb.rating})` };
  if (qb.rating >= me.rating + 10) return { starter: false, qb, why: `${pname(qb)} (${qb.rating}) is entrenched` };
  return { starter: true, qb, why: `You beat out ${pname(qb)} (${qb.rating})` };
}

function starterQB(L, teamId, ignoreUser = false) {
  const qbs = Object.values(L.players).filter((p) => p.team === teamId && p.pos === 'QB' && !p.retired && (!ignoreUser || !p.isUser));
  return qbs.sort((a, b) => b.rating - a.rating)[0] || null;
}

// The QB drafted right ahead of you becomes your rival
export function createRival(L, pickNo) {
  if (!pickNo || pickNo <= 1) pickNo = 2;
  const order = L.draftOrder; const rivalTeam = order[pickNo - 2];
  if (!rivalTeam || rivalTeam === L.user.teamId) return;
  const r = makePlayer(L, 'QB', rivalTeam, { age: 22, rating: 72 + rint(0, 5), rookie: true, college: pick(COLLEGES.filter((c) => c.id !== L.user.college)).id });
  const old = starterQB(L, rivalTeam, true); if (old && old !== r) old.backup = true;
  L.user.rival = r.id;
  addNews(L, `${fullName(r)} goes ${ord(pickNo - 1)} overall to ${teamLabel(L, rivalTeam)}, one pick ahead of ${fullName(L.players[L.user.pid])}.`, 'draft');
}

// ---------------- schedule ----------------
function roundRobin(ids) {
  const arr = [...ids]; const n = arr.length; const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const games = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      games.push(r % 2 ? { home: a, away: b } : { home: b, away: a });
    }
    rounds.push(games);
    arr.splice(1, 0, arr.pop());
  }
  return rounds;
}
export function startSeason(L) {
  L.phase = 'regular'; L.week = 0; L.playoffs = null;
  for (const t of L.teams) Object.assign(t, { w: 0, l: 0, t: 0, pf: 0, pa: 0, streak: 0 });
  for (const p of Object.values(L.players)) p.season = emptyStats();
  L._snap = {}; L.mvpLast = []; L.mvpPrev = [];
  const ids = L.teams.map((t) => t.id).sort(() => R() - 0.5);
  L.schedule = roundRobin(ids).sort(() => R() - 0.5).slice(0, L.settings.seasonLen);
  planStories(L);
  addNews(L, `The ${L.year} season kicks off. ${teamLabel(L, favorite(L))} open as title favorites.`, 'season');
}
const favorite = (L) => [...L.teams].sort((a, b) => teamOvr(b) - teamOvr(a))[0].id;

// ---------------- game sim ----------------
const teamStars = (L, id) => Object.values(L.players).filter((p) => p.team === id && !p.retired);
function activeAt(L, id, pos, n = 0) {
  if (pos === 'QB' && n === 0 && id === L.user.teamId && L.user.starter) return L.players[L.user.pid];
  return teamStars(L, id).filter((p) => p.pos === pos && p.inj <= 0 && !p.backup && !(p.isUser && !L.user.starter)).sort((a, b) => b.rating - a.rating)[n] || null;
}
function offRating(L, id) {
  const t = L.teams.find((x) => x.id === id);
  const qb = activeAt(L, id, 'QB');
  const qbr = qb ? (qb.isUser ? userRating(L) : qb.rating) : 62;
  return t.off + (qbr - 76) * 0.35 + (activeAt(L, id, 'WR') ? 0 : -2) + (activeAt(L, id, 'RB') ? 0 : -1.5);
}
const defRating = (L, id) => L.teams.find((x) => x.id === id).def + (activeAt(L, id, 'EDGE') ? 0 : -1.5) + (activeAt(L, id, 'CB') ? 0 : -1.5);

function scorePoints(mean) {
  let pts = Math.max(0, Math.round(mean + gauss() * 9.5));
  const td = Math.floor(pts / 7), fg = Math.round((pts - td * 7) / 3);
  return td * 7 + fg * 3;
}
const add = (p, k, v) => { p.season[k] += v; };

// Fill stat lines for one team's offense and the other team's defense.
function boxScore(L, offId, defId, pts, userLine = null) {
  const qb = activeAt(L, offId, 'QB'), rb = activeAt(L, offId, 'RB');
  const wr1 = activeAt(L, offId, 'WR', 0), wr2 = activeAt(L, offId, 'WR', 1), te = activeAt(L, offId, 'TE');
  const tds = Math.floor(pts / 7);
  let ptd = 0, rtd = 0; for (let i = 0; i < tds; i++) (R() < 0.62 ? ptd++ : rtd++);
  const qr = qb ? (qb.isUser ? userRating(L) : qb.rating) : 65;
  let line;
  if (userLine && qb && qb.isUser) line = userLine;
  else {
    const att = Math.max(18, Math.round(34 + gauss() * 6));
    const cmp = Math.round(att * clamp(0.63 + (qr - 76) * 0.004 + gauss() * 0.05, 0.42, 0.82));
    const pyd = Math.max(40, Math.round(cmp * (10.6 + (qr - 76) * 0.05 + gauss() * 1.3)));
    line = { cmp, att, pyd, ptd, int: poisson(Math.max(0.2, 0.85 - (qr - 76) * 0.015)), car: rint(1, 5), ryd: rint(-2, 25), rtd: 0 };
  }
  if (qb) { add(qb, 'gp', 1); for (const k of ['cmp', 'att', 'pyd', 'ptd', 'int', 'car', 'ryd', 'rtd']) add(qb, k, line[k] || 0); }
  if (rb) {
    const car = Math.max(8, Math.round(18 + gauss() * 4));
    add(rb, 'gp', 1); add(rb, 'car', car); add(rb, 'ryd', Math.round(car * (4.2 + (rb.rating - 76) * 0.035 + gauss() * 1.0)));
    add(rb, 'rtd', Math.max(0, rtd - (line.rtd || 0)));
  }
  // spread completions/yards/TDs over receivers
  const targets = [[wr1, 0.3], [wr2, 0.21], [te, 0.17], [rb, 0.1]].filter(([p]) => p);
  let ptdLeft = line.ptd;
  for (const [p, share] of targets) {
    const w = share * (0.8 + (p.rating - 70) * 0.012) * (0.75 + R() * 0.5);
    const rec = Math.round(line.cmp * w), yds = Math.round(line.pyd * w * (p.pos === 'RB' ? 0.6 : 1.05));
    if (p !== rb) add(p, 'gp', 1);
    add(p, 'rec', rec); add(p, 'yds', yds);
  }
  while (ptdLeft-- > 0) { const r = R(); let acc = 0; for (const [p, s] of targets) { acc += s / 0.78; if (r < acc) { add(p, 'rectd', 1); break; } } }
  // defense
  const edge = activeAt(L, defId, 'EDGE'), lb = activeAt(L, defId, 'LB'), cb = activeAt(L, defId, 'CB'), s = activeAt(L, defId, 'S');
  for (const p of [edge, lb, cb, s]) if (p) add(p, 'gp', 1);
  if (edge) add(edge, 'sacks', poisson(0.55 + (edge.rating - 76) * 0.02));
  if (lb) add(lb, 'tkl', Math.max(2, Math.round(7 + gauss() * 2.5)));
  for (let i = 0; i < line.int; i++) { const r = R(); const p = r < 0.42 ? cb : r < 0.8 ? s : lb; if (p) add(p, 'dint', 1); }
  return line;
}

function injuries(L, ids) {
  const out = [];
  for (const p of Object.values(L.players)) {
    if (!ids.includes(p.team) || p.retired || p.isUser) continue;
    if (p.inj > 0) continue;
    if (R() < 0.012) { p.inj = rint(1, 8); out.push(p); }
  }
  return out;
}

// sim one game; userLine (optional) = the user's actual passing line
export function simGame(L, g, opts = {}) {
  const hm = 21 + (offRating(L, g.home) - defRating(L, g.away)) * 0.45 + 1.5;
  const am = 21 + (offRating(L, g.away) - defRating(L, g.home)) * 0.45;
  let hs = opts.hs ?? scorePoints(hm), as = opts.as ?? scorePoints(am);
  if (hs === as && opts.hs === undefined && R() < 0.85) (R() < 0.5 ? (hs += 3) : (as += 3));
  g.result = { hs, as };
  boxScore(L, g.home, g.away, hs, opts.userTeam === g.home ? opts.userLine : null);
  boxScore(L, g.away, g.home, as, opts.userTeam === g.away ? opts.userLine : null);
  if (!opts.playoff) {
    const H = L.teams.find((t) => t.id === g.home), A = L.teams.find((t) => t.id === g.away);
    H.pf += hs; H.pa += as; A.pf += as; A.pa += hs;
    if (hs > as) { H.w++; A.l++; H.streak = Math.max(1, H.streak + 1); A.streak = Math.min(-1, A.streak - 1); }
    else if (as > hs) { A.w++; H.l++; A.streak = Math.max(1, A.streak + 1); H.streak = Math.min(-1, H.streak - 1); }
    else { H.t++; A.t++; H.streak = A.streak = 0; }
  }
  return g.result;
}

// ---------------- weekly flow ----------------
export function userGameThisWeek(L) {
  const id = L.user.teamId;
  if (L.phase === 'regular') return L.schedule[L.week]?.find((g) => g.home === id || g.away === id) || null;
  if (L.phase === 'playoffs') return L.playoffs.current.find((g) => (g.home === id || g.away === id) && !g.result) || null;
  return null;
}

// Pregame info the game screen needs (team colors, opponent strength, story challenge, special start)
export function pregame(L) {
  const g = userGameThisWeek(L); if (!g) return null;
  const me = L.user.teamId, opp = g.home === me ? g.away : g.home;
  const story = currentStory(L);
  return {
    home: g.home === me, me: teamInfo(L, me), opp: teamInfo(L, opp),
    myDef: defRating(L, me), oppOff: offRating(L, opp),
    qLen: L.settings.qLen, difficulty: L.settings.difficulty,
    attrs: { ...L.user.attrs }, story,
    start: story && story.start ? story.start : null,
    label: L.phase === 'playoffs' ? L.playoffs.roundName : `Week ${L.week + 1}`,
    playoff: L.phase === 'playoffs',
  };
}

// res = { myScore, oppScore, line: {cmp, att, pyd, ptd, int, car, ryd, rtd} }
export function finishUserGame(L, res) {
  const g = userGameThisWeek(L); const me = L.user.teamId;
  const home = g.home === me;
  const userLine = { ...res.line };
  simGame(L, g, { hs: home ? res.myScore : res.oppScore, as: home ? res.oppScore : res.myScore, userTeam: me, userLine, playoff: L.phase === 'playoffs' });
  const won = res.myScore > res.oppScore;
  // XP
  const story = currentStory(L);
  let storyOk = false;
  if (story) { storyOk = checkChallenge(story.challenge, res, won); story.done = true; story.success = storyOk; if (story.kind === 'injury' || story.kind === 'benching') { L.user.starter = true; const old = starterQB(L, me, true); if (old) { old.backup = true; if (story.kind === 'injury') old.inj = rint(3, 7); } } }
  const xp = Math.round(userLine.cmp * 2 + userLine.pyd * 0.1 + userLine.ptd * 12 - userLine.int * 6 + (won ? 25 : 0) + (storyOk ? 40 : 0) + (userLine.ryd || 0) * 0.1);
  const lv = gainXP(L, Math.max(5, xp));
  userRecap(L, g, res, won, story, storyOk);
  return { xp: Math.max(5, xp), levels: lv, won, story, storyOk };
}

export function xpForLevel(n) { return 100 + 40 * (n - 1); }
function gainXP(L, xp) {
  const u = L.user; u.xp += xp; let ups = 0;
  while (u.xp >= xpForLevel(u.level)) { u.xp -= xpForLevel(u.level); u.level++; u.points++; ups++; }
  return ups;
}
export function spendPoint(L, attr) {
  const u = L.user; if (u.points <= 0 || u.attrs[attr] >= ATTR_MAX) return false;
  u.attrs[attr]++; u.points--; L.players[u.pid].rating = userRating(L); return true;
}

// sim everything left this week (including your team's game if you're not playing it), then advance
export function simRestOfWeek(L) {
  const games = L.phase === 'regular' ? L.schedule[L.week] : L.playoffs.current;
  const me = L.user.teamId;
  for (const g of games) if (!g.result) {
    const mine = g.home === me || g.away === me;
    simGame(L, g, { playoff: L.phase === 'playoffs' });
    if (mine && !L.user.starter) teamRecapBackup(L, g);
  }
  const hurt = injuries(L, L.teams.map((t) => t.id));
  for (const p of Object.values(L.players)) if (p.inj > 0 && !hurt.includes(p)) p.inj--;
  weeklyNews(L, games, hurt);
  if (L.phase === 'regular') {
    updateMvp(L);
    L.week++;
    if (L.week >= L.schedule.length) { startPlayoffs(L); return; }
    maybePlayoffStory(L);
  } else advancePlayoffs(L);
}

// ---------------- standings & playoffs ----------------
export const winPct = (t) => (t.w + t.t * 0.5) / Math.max(1, t.w + t.l + t.t);
const sortTeams = (arr) => arr.sort((a, b) => winPct(b) - winPct(a) || (b.pf - b.pa) - (a.pf - a.pa) || b.pf - a.pf);
export function standings(L) {
  const out = {};
  for (const conf of ['AFC', 'NFC']) for (const div of ['East', 'North', 'South', 'West'])
    out[`${conf} ${div}`] = sortTeams(L.teams.filter((t) => t.conf === conf && t.div === div));
  return out;
}
function seeds(L, conf) {
  const st = standings(L);
  const winners = sortTeams(['East', 'North', 'South', 'West'].map((d) => st[`${conf} ${d}`][0]));
  const rest = sortTeams(L.teams.filter((t) => t.conf === conf && !winners.includes(t))).slice(0, 3);
  return [...winners, ...rest].map((t) => t.id);
}
const ROUNDS = ['Wild Card', 'Divisional', 'Conference Title', 'Championship'];
function startPlayoffs(L) {
  L.mvpFinal = mvpScores(L)[0]?.id || null; // the award is regular season only
  L.phase = 'playoffs';
  L.playoffs = { round: 0, roundName: ROUNDS[0], seeds: { AFC: seeds(L, 'AFC'), NFC: seeds(L, 'NFC') }, alive: {}, results: [], current: [] };
  for (const c of ['AFC', 'NFC']) L.playoffs.alive[c] = [...L.playoffs.seeds[c]];
  const inIt = [...L.playoffs.seeds.AFC, ...L.playoffs.seeds.NFC].includes(L.user.teamId);
  addNews(L, inIt ? `${teamLabel(L, L.user.teamId)} are in the playoffs as the No. ${seedOf(L, L.user.teamId)} seed.` : `${teamLabel(L, L.user.teamId)} miss the playoffs.`, 'playoffs');
  buildRound(L);
}
export const seedOf = (L, id) => { for (const c of ['AFC', 'NFC']) { const i = L.playoffs.seeds[c].indexOf(id); if (i >= 0) return i + 1; } return null; };
function buildRound(L) {
  const P = L.playoffs; P.roundName = ROUNDS[P.round]; P.current = [];
  if (P.round === 3) { P.current.push({ home: P.alive.AFC[0], away: P.alive.NFC[0], neutral: true }); return; }
  for (const c of ['AFC', 'NFC']) {
    const a = [...P.alive[c]].sort((x, y) => P.seeds[c].indexOf(x) - P.seeds[c].indexOf(y));
    if (P.round === 0) { P.current.push({ home: a[1], away: a[6] }, { home: a[2], away: a[5] }, { home: a[3], away: a[4] }); }
    else for (let i = 0; i < a.length / 2; i++) P.current.push({ home: a[i], away: a[a.length - 1 - i] });
  }
}
function advancePlayoffs(L) {
  const P = L.playoffs;
  for (const g of P.current) {
    const { hs, as } = g.result; let win = hs > as ? g.home : as > hs ? g.away : (R() < 0.5 ? g.home : g.away);
    if (hs === as) g.result[win === g.home ? 'hs' : 'as'] += 3;
    const lose = win === g.home ? g.away : g.home;
    P.results.push({ round: P.roundName, ...g, winner: win });
    for (const c of ['AFC', 'NFC']) P.alive[c] = P.alive[c].filter((x) => x !== lose);
    g.winner = win;
  }
  if (P.round === 3) { const champ = P.current[0].winner; finishSeason(L, champ); return; }
  P.round++; buildRound(L);
}

// ---------------- MVP race ----------------
export function mvpScores(L) {
  const wins = Object.fromEntries(L.teams.map((t) => [t.id, t.w]));
  const rows = [];
  for (const p of Object.values(L.players)) {
    if (p.retired || !p.team || p.season.gp === 0) continue;
    const s = p.season, w = wins[p.team] || 0;
    let score;
    if (p.pos === 'QB') score = s.pyd / 260 + s.ptd * 1.0 - s.int * 1.4 + s.ryd / 120 + s.rtd + w * 1.6;
    else if (p.pos === 'RB') score = ((s.ryd + s.yds) / 110 + (s.rtd + s.rectd) * 0.9 + w * 0.8) * 0.62;
    else if (p.pos === 'WR' || p.pos === 'TE') score = (s.yds / 100 + s.rectd * 0.9 + w * 0.6) * 0.6;
    else score = (s.sacks * 0.8 + s.dint * 1.3 + w * 0.5) * 0.45;
    rows.push({ id: p.id, score });
  }
  rows.sort((a, b) => b.score - a.score);
  const top = rows.slice(0, 12);
  const left = L.phase === 'regular' ? L.schedule.length - L.week : 0;
  const T = 1.3 + 5 * (left / Math.max(1, L.settings.seasonLen));
  const ex = top.map((r) => Math.exp((r.score - top[0].score) / T)); const sum = ex.reduce((a, b) => a + b, 0) || 1;
  return top.map((r, i) => ({ ...r, prob: ex[i] / sum }));
}
export function americanOdds(p) {
  p = clamp(p, 0.004, 0.97);
  if (p >= 0.5) return '-' + Math.round((100 * p / (1 - p)) / 5) * 5;
  const v = 100 * (1 - p) / p; return '+' + (v > 1000 ? Math.round(v / 100) * 100 : Math.round(v / 25) * 25);
}
function updateMvp(L) {
  const now = mvpScores(L).slice(0, 8).map((r) => r.id);
  const prevLeader = L.mvpLast[0];
  L.mvpPrev = L.mvpLast; L.mvpLast = now;
  if (L.week >= 3 && prevLeader && now[0] !== prevLeader) addNews(L, `MVP race shake-up: ${fullName(L.players[now[0]])} (${L.players[now[0]].pos}, ${teamInfo(L, L.players[now[0]].team).abbr}) is the new favorite.`, 'mvp');
}

// ---------------- news ----------------
function addNews(L, text, kind = 'game', extra = {}) {
  L.news.unshift({ year: L.year, week: L.phase === 'playoffs' ? L.playoffs?.roundName : L.phase === 'regular' ? L.week + 1 : L.phase, text, kind, ...extra });
  if (L.news.length > 160) L.news.length = 160;
}
function weeklyNews(L, games, hurt) {
  // biggest single-game lines: compare season totals before/after this week using a snapshot
  const snap = L._snap || {};
  const delta = (p, k) => p.season[k] - ((snap[p.id] || {})[k] || 0);
  const all = Object.values(L.players).filter((p) => p.team && !p.retired);
  const qb = all.filter((p) => p.pos === 'QB').sort((a, b) => delta(b, 'pyd') - delta(a, 'pyd'))[0];
  const rb = all.filter((p) => p.pos === 'RB').sort((a, b) => delta(b, 'ryd') - delta(a, 'ryd'))[0];
  const wr = all.filter((p) => p.pos === 'WR' || p.pos === 'TE').sort((a, b) => delta(b, 'yds') - delta(a, 'yds'))[0];
  const gameOf = (tid) => games.find((g) => g.home === tid || g.away === tid);
  const res = (tid) => { const g = gameOf(tid); if (!g?.result) return ''; const mine = g.home === tid ? g.result.hs : g.result.as, theirs = g.home === tid ? g.result.as : g.result.hs; const opp = g.home === tid ? g.away : g.home; return ` in a ${Math.max(mine, theirs)}-${Math.min(mine, theirs)} ${mine > theirs ? 'win over' : mine < theirs ? 'loss to' : 'tie with'} ${teamInfo(L, opp).city}`; };
  if (qb && !qb.isUser && delta(qb, 'pyd') > 0) addNews(L, `${pname(qb)} threw for ${delta(qb, 'pyd')} yds and ${delta(qb, 'ptd')} TD${delta(qb, 'ptd') === 1 ? '' : 's'}${res(qb.team)}.`, 'stat');
  if (rb && delta(rb, 'ryd') >= 100) addNews(L, `${pname(rb)} ran for ${delta(rb, 'ryd')} yds${delta(rb, 'rtd') ? ` and ${delta(rb, 'rtd')} TD` : ''}${res(rb.team)}.`, 'stat');
  if (wr && delta(wr, 'yds') >= 100) addNews(L, `${pname(wr)} caught ${delta(wr, 'rec')} passes for ${delta(wr, 'yds')} yds${delta(wr, 'rectd') ? ` and ${delta(wr, 'rectd')} TD` : ''}.`, 'stat');
  // upset of the week
  let up = null, gap = 6;
  for (const g of games) if (g.result) {
    const w = g.result.hs > g.result.as ? g.home : g.away, l = w === g.home ? g.away : g.home;
    const d = teamOvr(L.teams.find((t) => t.id === l)) - teamOvr(L.teams.find((t) => t.id === w));
    if (d > gap) { gap = d; up = { w, l, g }; }
  }
  if (up) addNews(L, `Upset alert: ${teamLabel(L, up.w)} stun ${teamLabel(L, up.l)} ${Math.max(up.g.result.hs, up.g.result.as)}-${Math.min(up.g.result.hs, up.g.result.as)}.`, 'upset');
  for (const p of hurt.filter((p) => p.rating >= 80).slice(0, 2)) addNews(L, `Injury: ${pname(p)} (${p.pos}, ${teamInfo(L, p.team).abbr}) is out ${p.inj} week${p.inj > 1 ? 's' : ''}.`, 'injury');
  const hot = L.teams.filter((t) => t.streak >= 4 && t.streak % 3 === 1).sort((a, b) => b.streak - a.streak)[0]; // announce at 4, 7, 10...
  if (hot) addNews(L, `${teamLabel(L, hot.id)} have won ${hot.streak} straight.`, 'streak');
  L._snap = Object.fromEntries(all.map((p) => [p.id, { ...p.season }]));
}
function userRecap(L, g, res, won, story, storyOk) {
  const me = L.players[L.user.pid]; const opp = g.home === L.user.teamId ? g.away : g.home;
  const l = res.line;
  addNews(L, `${pname(me)} went ${l.cmp}/${l.att} for ${l.pyd} yds, ${l.ptd} TD${l.ptd === 1 ? '' : 's'}${l.int ? `, ${l.int} INT` : ''} in a ${Math.max(res.myScore, res.oppScore)}-${Math.min(res.myScore, res.oppScore)} ${won ? 'win over' : res.myScore === res.oppScore ? 'tie with' : 'loss to'} ${teamInfo(L, opp).city}.`, 'user');
  if (story) addNews(L, storyOk ? story.winText : story.loseText, 'story');
}
function teamRecapBackup(L, g) {
  const me = L.user.teamId; const opp = g.home === me ? g.away : g.home;
  const mine = g.home === me ? g.result.hs : g.result.as, theirs = g.home === me ? g.result.as : g.result.hs;
  addNews(L, `${teamInfo(L, me).name} ${mine > theirs ? 'beat' : 'fell to'} ${teamInfo(L, opp).city} ${Math.max(mine, theirs)}-${Math.min(mine, theirs)}. ${pname(L.players[L.user.pid])} watched from the sideline.`, 'user');
}

// ---------------- story moments (3 per season) ----------------
const CHALLENGES = [
  { kind: 'ptd', n: 2, text: 'Throw 2+ touchdowns' }, { kind: 'noint', text: 'Throw no interceptions' },
  { kind: 'pyd', n: 200, text: 'Throw for 200+ yards' }, { kind: 'win', text: 'Win the game' },
];
function checkChallenge(c, res, won) {
  if (!c) return false;
  const l = res.line;
  return c.kind === 'ptd' ? l.ptd >= c.n : c.kind === 'noint' ? l.int === 0 : c.kind === 'pyd' ? l.pyd >= c.n : c.kind === 'win' ? won : false;
}
function oppOfWeek(L, w) { const g = L.schedule[w]?.find((x) => x.home === L.user.teamId || x.away === L.user.teamId); return g ? (g.home === L.user.teamId ? g.away : g.home) : null; }
function planStories(L) {
  L.stories = L.stories.filter((s) => s.year !== L.year);
  const n = L.schedule.length; const used = new Set(); const me = L.players[L.user.pid];
  const put = (w, s) => { used.add(w); L.stories.push({ year: L.year, week: w, done: false, ...s }); };
  if (!L.user.starter) {
    const w = rint(1, Math.min(4, n - 2)); const opp = teamInfo(L, oppOfWeek(L, w));
    const kind = R() < 0.6 ? 'injury' : 'benching';
    put(w, kind === 'injury' ? {
      kind, title: 'Your moment', text: `4th quarter against ${opp.city}. The starter goes down and doesn't get up. You're in, down 7-33.`,
      start: { myScore: 7, oppScore: 33, drives: 2, label: '4th Quarter' }, challenge: { kind: 'ptd', n: 1, text: 'Throw a touchdown' },
      winText: `${fullName(me)} sparks a late rally off the bench. The job looks like his.`, loseText: `${fullName(me)} struggles in relief, but the job is his while the starter heals.`,
    } : {
      kind, title: 'Benched starter', text: `The starter threw three picks in the first half against ${opp.city}. Coach turns to you for the second half, down 3-17.`,
      start: { myScore: 3, oppScore: 17, drives: 3, label: '3rd Quarter' }, challenge: { kind: 'noint', text: 'Throw no interceptions' },
      winText: `${fullName(me)} steadies the offense after the benching. He'll start next week.`, loseText: `A rough relief outing, but ${fullName(me)} gets the start next week anyway.`,
    });
  }
  // rival rookie game, division rivalry, analyst callout
  const cand = [];
  for (let w = 1; w < n - 1; w++) if (!used.has(w)) {
    const opp = oppOfWeek(L, w); if (!opp) continue;
    const rival = L.user.rival && L.players[L.user.rival]?.team === opp;
    const div = L.teams.find((t) => t.id === opp).div === L.teams.find((t) => t.id === L.user.teamId).div && L.teams.find((t) => t.id === opp).conf === L.teams.find((t) => t.id === L.user.teamId).conf;
    cand.push({ w, opp, rival, div });
  }
  const r = cand.find((c) => c.rival);
  if (r && L.stories.filter((s) => s.year === L.year).length < 3) {
    const rv = L.players[L.user.rival];
    put(r.w, { kind: 'rival', title: 'Rookie rivalry', text: `${fullName(rv)}, the QB drafted one spot ahead of you, comes to town with ${teamInfo(L, r.opp).name}. Everyone's comparing you two.`, challenge: { kind: 'pyd', n: 200, text: 'Outthrow him: 200+ yards' }, winText: `${pname(me)} wins the rookie duel against ${pname(rv)}.`, loseText: `${pname(rv)} gets the better of the rookie matchup this time.` });
  }
  const d = cand.find((c) => c.div && !used.has(c.w));
  if (d && L.stories.filter((s) => s.year === L.year).length < 3) put(d.w, { kind: 'rivalry', title: 'Rivalry game', text: `Division rival ${teamInfo(L, d.opp).city} is in town. This one's for bragging rights.`, challenge: { kind: 'win', text: 'Win the game' }, winText: `${teamInfo(L, L.user.teamId).name} take the rivalry game behind ${pname(me)}.`, loseText: `${teamInfo(L, d.opp).name} win the rivalry round. Fans won't forget it.` });
  const spread = cand.filter((x) => !used.has(x.w)).sort(() => R() - 0.5);
  while (L.stories.filter((s) => s.year === L.year).length < 3) {
    const c = spread.find((x) => !used.has(x.w) && ![...used].some((u) => Math.abs(u - x.w) < 2)) || spread.find((x) => !used.has(x.w)); if (!c) break;
    const ch = pick(CHALLENGES);
    put(c.w, { kind: 'analyst', title: `${ANALYST.name} calls you out`, text: `On "${ANALYST.show}", ${ANALYST.name} says ${me.last} "can't read a defense to save his life." Prove him wrong against ${teamInfo(L, c.opp).city}.`, challenge: ch, winText: `${ANALYST.name} on ${me.last}: "Okay. Maybe I was a little early on that one."`, loseText: `${ANALYST.name}: "Told you. ${me.last} isn't the guy."` });
  }
}
function maybePlayoffStory(L) {
  const left = L.schedule.length - L.week;
  if (left > 2 || L.stories.some((s) => s.year === L.year && s.kind === 'playoff')) return;
  const me = L.teams.find((t) => t.id === L.user.teamId);
  const sd = seeds(L, me.conf); const cut = L.teams.find((t) => t.id === sd[6]);
  if (Math.abs(winPct(me) - winPct(cut)) < 0.15 && !L.stories.some((s) => s.year === L.year && s.week === L.week)) {
    L.stories.push({ year: L.year, week: L.week, kind: 'playoff', title: 'Playoff implications', text: 'The playoff picture runs through this game. Win and you control your own destiny.', challenge: { kind: 'win', text: 'Win the game' }, winText: `${me.name} keep their playoff hopes alive.`, loseText: `${me.name} take a big hit in the playoff race.`, done: false });
  }
}
export function currentStory(L) {
  if (L.phase !== 'regular') return null;
  return L.stories.find((s) => s.year === L.year && s.week === L.week && !s.done) || null;
}
// backups only play when a story puts them in
export function userPlaysThisWeek(L) {
  if (!userGameThisWeek(L)) return false;
  if (L.user.starter) return true;
  const s = currentStory(L); return !!(s && s.start);
}

// ---------------- season end & offseason ----------------
function finishSeason(L, champ) {
  L.phase = 'offseason';
  const mp = L.players[L.mvpFinal] || L.players[mvpScores(L)[0]?.id];
  L.history.champions.unshift({ year: L.year, team: champ, label: teamLabel(L, champ) });
  if (mp) L.history.mvps.unshift({ year: L.year, name: fullName(mp), pos: mp.pos, team: mp.team, isUser: !!mp.isUser });
  const rookies = Object.values(L.players).filter((p) => p.rookie && p.season.gp > 0);
  const roty = rookies.map((p) => ({ p, s: p.season.pyd / 25 + p.season.ptd * 4 + p.season.ryd / 10 + p.season.yds / 10 })).sort((a, b) => b.s - a.s)[0];
  if (roty) L.history.roty.unshift({ year: L.year, name: fullName(roty.p), pos: roty.p.pos, team: roty.p.team, isUser: !!roty.p.isUser });
  const me = L.players[L.user.pid];
  const myTeam = L.teams.find((t) => t.id === L.user.teamId);
  L.history.userSeasons.unshift({ year: L.year, team: L.user.teamId, w: myTeam.w, l: myTeam.l, t: myTeam.t, ...me.season, champ: champ === L.user.teamId, mvp: !!mp?.isUser });
  // single-season records
  const rec = L.history.records;
  const check = (key, label, p, v) => { if (v > 0 && (!rec[key] || v > rec[key].v)) rec[key] = { label, v, name: fullName(p), year: L.year, team: p.team, isUser: !!p.isUser }; };
  for (const p of Object.values(L.players)) {
    if (!p.team) continue; const s = p.season;
    check('pyd', 'Passing yards', p, s.pyd); check('ptd', 'Passing TDs', p, s.ptd); check('ryd', 'Rushing yards', p, s.ryd); check('yds', 'Receiving yards', p, s.yds); check('sacks', 'Sacks', p, s.sacks);
  }
  addNews(L, `${teamLabel(L, champ)} win the ${L.year} Championship!`, 'season');
  if (mp) addNews(L, `${fullName(mp)} (${mp.pos}, ${teamInfo(L, mp.team).abbr}) is the ${L.year} MVP.`, 'mvp');
}

// Aging, progression, retirements, contracts. Returns info for the offseason screen.
export function runOffseason(L) {
  for (const p of Object.values(L.players)) {
    if (p.retired) continue;
    if (p.season.gp) p.career.push({ year: L.year, team: p.team, ...p.season });
    p.age++; p.rookie = false; p.backup = false; p.inj = 0;
    if (p.isUser) continue;
    const d = p.age <= 26 ? rint(0, 4) : p.age <= 30 ? rint(-1, 2) : p.age <= 33 ? rint(-4, 0) : rint(-7, -2);
    p.rating = clamp(p.rating + d, 50, Math.max(p.pot, 70));
    if (p.age >= 36 || (p.age >= 33 && R() < 0.25)) { p.retired = true; p.team = null; }
  }
  // forget retired players (history keeps their names) so saves stay small
  for (const [id, p] of Object.entries(L.players)) if (p.retired && !p.isUser && id !== L.user.rival) delete L.players[id];
  // fill any star slots opened by retirements with rookies
  for (const t of L.teams) for (const pos of new Set(STAR_POS)) {
    const need = STAR_POS.filter((x) => x === pos).length;
    const have = Object.values(L.players).filter((p) => p.team === t.id && p.pos === pos && !p.retired && !p.isUser).length;
    for (let i = have; i < need; i++) makePlayer(L, pos, t.id, { age: 22, rating: 66 + rint(0, 10), rookie: true });
  }
  for (const t of L.teams) { const sw = gauss() * 3; t.off = clamp(Math.round(t.off + (81 - t.off) * 0.2 + sw + gauss() * 2.5), 64, 97); t.def = clamp(Math.round(t.def + (81 - t.def) * 0.2 + sw + gauss() * 2.5), 64, 97); }
  L.user.contract.years--;
  L.year++;
  return { expired: L.user.contract.years <= 0 };
}
// 3 teams that would take you (trade request or free agency)
export function offers(L, n = 3) {
  return L.teams.filter((t) => t.id !== L.user.teamId).map((t) => {
    const qb = starterQB(L, t.id, true); return { id: t.id, need: qb ? 90 - qb.rating : 30, k: R() };
  }).sort((a, b) => b.need + b.k * 10 - (a.need + a.k * 10)).slice(0, n).map((o) => o.id);
}
export function changeTeam(L, teamId, years) {
  const old = L.user.teamId;
  signWithTeam(L, teamId, years);
  addNews(L, `${fullName(L.players[L.user.pid])} signs a ${years}-year deal with ${teamLabel(L, teamId)}${old && old !== teamId ? `, leaving ${teamInfo(L, old).city}` : ''}.`, 'move');
}
export function resign(L, years) { L.user.contract = { years, signed: L.year }; addNews(L, `${fullName(L.players[L.user.pid])} re-signs with ${teamLabel(L, L.user.teamId)} for ${years} years.`, 'move'); }

// ---------------- leaders ----------------
export function leaders(L, key, pos = null, n = 10) {
  return Object.values(L.players).filter((p) => p.team && !p.retired && (!pos || pos.includes(p.pos)) && p.season[key] > 0)
    .sort((a, b) => b.season[key] - a.season[key]).slice(0, n);
}

// ---------------- saves ----------------
export const SLOTS = [1, 2, 3];
export function saveLeague(L, slot) { L.slot = slot; localStorage.setItem('qbsim_career_' + slot, JSON.stringify(L)); localStorage.setItem('qbsim_last_slot', slot); }
export function loadLeague(slot) { try { const s = localStorage.getItem('qbsim_career_' + slot); return s ? JSON.parse(s) : null; } catch { return null; } }
export function deleteLeague(slot) { localStorage.removeItem('qbsim_career_' + slot); }
export function slotSummary(slot) {
  const L = loadLeague(slot); if (!L) return null;
  const me = L.players[L.user.pid]; const t = L.user.teamId ? teamInfo(L, L.user.teamId) : null;
  const tm = L.user.teamId && L.teams.find((x) => x.id === L.user.teamId);
  return { name: fullName(me), team: t ? `${t.city} ${t.name}` : 'Draft day', year: L.year, phase: L.phase, week: L.week + 1, record: tm ? `${tm.w}-${tm.l}${tm.t ? '-' + tm.t : ''}` : '', level: L.user.level };
}
export const lastSlot = () => parseInt(localStorage.getItem('qbsim_last_slot') || '0') || null;
