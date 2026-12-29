// League engine: teams, players, schedule, game sim, standings, stats, playoffs,
// MVP race, weekly news, story moments, QB progression, contracts and saves.
import { stadiumFor } from '../stadiums.js';
import { TEAMS, COLLEGES, ARCHETYPES, QB_ATTRS, ATTR_MAX, FIRST, LAST, ANALYST, STAR_POS, rb2Share } from './data.js';
import { REAL_ROSTERS } from './rosters.js';
import { DRAFT_2027, DRAFT_SCHOOLS } from './prospects.js';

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
  // real NFL starters (Madden 27 ratings); team offense/defense ratings follow from who's on the roster
  for (const t of L.teams) {
    const real = REAL_ROSTERS[t.id];
    STAR_POS.forEach((pos, i) => { const r = real?.[i]; const p = makePlayer(L, pos, t.id, r ? { age: r[3], rating: r[4] } : {}); if (r) { p.first = r[1]; p.last = r[2]; p.real = true; } });
    if (real) {
      const v = (i) => real[i][4];
      const off = (v(0) * 2 + v(1) + v(2) + v(3) + v(4)) / 6, def = (v(5) + v(6) + v(7) + v(8)) / 4;
      t.off = clamp(Math.round(off - 2 + gauss() * 2), 66, 97); t.def = clamp(Math.round(def - 2 + gauss() * 2), 66, 97);
    }
  }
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
// Team ratings move with their non-QB starters (the QB is counted separately in every game).
// t.core remembers the roster's value the last time we synced; the change goes straight onto off/def.
const CORE_OFF = ['RB', 'WR', 'WR', 'TE'], CORE_DEF = ['EDGE', 'LB', 'CB', 'S'];
function rosterCore(L, id) {
  const by = {};
  for (const p of Object.values(L.players)) if (p.team === id && !p.retired && !p.isUser && p.pos !== 'QB') (by[p.pos] ||= []).push(p.rating);
  for (const k in by) by[k].sort((a, b) => b - a);
  const sum = (slots) => { const used = {}; return slots.reduce((acc, pos) => { const i = used[pos] = (used[pos] ?? -1) + 1; return acc + (by[pos]?.[i] ?? 68); }, 0); };
  return { o: sum(CORE_OFF) / 6, d: sum(CORE_DEF) / 4 };
}
export function syncTeamRatings(L) {
  for (const t of L.teams) {
    const c = rosterCore(L, t.id);
    if (!t.core) { t.core = c; continue; }
    const dO = Math.round(c.o - t.core.o), dD = Math.round(c.d - t.core.d);
    if (dO) { t.off = clamp(t.off + dO, 60, 99); t.core.o += dO; }
    if (dD) { t.def = clamp(t.def + dD, 60, 99); t.core.d += dD; }
  }
}

export function signWithTeam(L, teamId, years, pickNo = null) {
  const u = L.user, me = L.players[u.pid];
  u.teamId = teamId; me.team = teamId; u.contract = { years, signed: L.year }; u.noResign = false; u.hotSeat = null; u.wrBeef = null;
  if (u.draftYear == null) u.draftYear = L.year;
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
  // he lands in your division, replacing the worst starting QB there (fallback: your conference)
  const mt = L.teams.find((t) => t.id === L.user.teamId); if (!mt) return;
  const qbOf = (t) => starterQB(L, t.id, true)?.rating ?? 60;
  const pool = L.teams.filter((t) => t.id !== mt.id && t.conf === mt.conf && t.div === mt.div);
  const rivalTeam = (pool.length ? pool : L.teams.filter((t) => t.id !== mt.id && t.conf === mt.conf)).sort((a, b) => qbOf(a) - qbOf(b))[0]?.id;
  if (!rivalTeam) return;
  const r = makePlayer(L, 'QB', rivalTeam, { age: 22, rating: 72 + rint(0, 5), rookie: true, college: pick(COLLEGES.filter((c) => c.id !== L.user.college)).id });
  const old = starterQB(L, rivalTeam, true); if (old && old !== r) old.backup = true;
  L.user.rival = r.id;
  addNews(L, `${fullName(r)}, the other big QB of this draft class, goes to ${teamLabel(L, rivalTeam)} and takes over as their starter. Same division as ${fullName(L.players[L.user.pid])}. Twice a year, everyone will compare them.`, 'draft');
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
  L.phase = 'regular'; L.week = 0; L.playoffs = null; L.offDone = false; L.offReport = null;
  for (const t of L.teams) Object.assign(t, { w: 0, l: 0, t: 0, pf: 0, pa: 0, streak: 0 });
  for (const p of Object.values(L.players)) p.season = emptyStats();
  L._snap = {}; L.mvpLast = []; L.mvpPrev = [];
  const ids = L.teams.map((t) => t.id).sort(() => R() - 0.5);
  const rounds = roundRobin(ids).sort(() => R() - 0.5);
  L.schedule = rounds.slice(0, L.settings.seasonLen);
  // guarantee the games that matter: your rival QB's team and the team you left
  const me = L.user.teamId, must = [];
  const rvT = L.user.rival && L.players[L.user.rival]?.team; if (rvT && rvT !== me) must.push(rvT);
  const old = (L.user.formerTeams || []).filter((t) => t !== me).slice(-1)[0]; if (old && !must.includes(old)) must.push(old);
  const vs = (r, o) => r.some((g) => (g.home === me && g.away === o) || (g.away === me && g.home === o));
  for (const opp of must) {
    if (L.schedule.some((r) => vs(r, opp))) continue;
    const r = rounds.slice(L.schedule.length).find((x) => vs(x, opp)); if (!r) continue;
    const free = L.schedule.map((x, i) => i).filter((i) => i > 0 && !must.some((o) => vs(L.schedule[i], o)));
    if (free.length) L.schedule[pick(free)] = r;
  }
  for (const t of L.teams) t.fired = false;
  wishTick(L, 'preseason', 'trade');
  L.power = null; updatePower(L);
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
// GL collects this game's stat lines (box score) while a game is simmed
let GL = null;
const add = (p, k, v) => { p.season[k] += v; if (GL && v) { const o = GL[p.id] || (GL[p.id] = { t: p.team }); o[k] = (o[k] || 0) + v; } };

// ESPN PPR scoring: 1 pt per 25 pass yds, 4 per pass TD, -2 per INT, 1 per 10 rush/rec yds, 6 per rush/rec TD, 1 per catch
export const fpts = (s) => s ? Math.round(((s.pyd || 0) * 0.04 + (s.ptd || 0) * 4 - (s.int || 0) * 2 + ((s.ryd || 0) + (s.yds || 0)) * 0.1 + ((s.rtd || 0) + (s.rectd || 0)) * 6 + (s.rec || 0)) * 10) / 10 : 0;
export const FANTASY_POS = ['QB', 'RB', 'WR', 'TE'];
// every game a player has a line in this season (regular season + playoffs)
export function gameLog(L, pid) {
  const out = [];
  L.schedule.forEach((wk, i) => { for (const g of wk) if (g.box?.[pid]) out.push({ wk: i + 1, g, s: g.box[pid] }); });
  for (const g of L.playoffs?.results || []) if (g.box?.[pid]) out.push({ wk: g.round, g, s: g.box[pid] });
  return out;
}

// Fill stat lines for one team's offense and the other team's defense.
function boxScore(L, offId, defId, pts, userLine = null) {
  const qb = activeAt(L, offId, 'QB'), rb = activeAt(L, offId, 'RB'), rb2 = rb && activeAt(L, offId, 'RB', 1);
  const s2 = rb2 ? rb2Share(rb.rating, rb2.rating) : 0; // RB2's share of the backfield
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
    const car2 = !rb2 ? 0 : s2 < 0.1 ? rint(1, 3) : Math.round(car * s2); // a bell cow's backup still spells him a few snaps
    const ypc = (p) => 4.2 + (p.rating - 76) * 0.035 + gauss() * 1.0;
    let rtdLeft = Math.max(0, rtd - (line.rtd || 0)), rtd2 = 0;
    for (let i = 0; i < rtdLeft; i++) if (rb2 && R() < s2) rtd2++;
    add(rb, 'gp', 1); add(rb, 'car', car - car2); add(rb, 'ryd', Math.round((car - car2) * ypc(rb))); add(rb, 'rtd', rtdLeft - rtd2);
    if (rb2) { add(rb2, 'gp', 1); add(rb2, 'car', car2); add(rb2, 'ryd', Math.round(car2 * ypc(rb2))); add(rb2, 'rtd', rtd2); }
  }
  // spread completions/yards/TDs over receivers
  const targets = [[wr1, 0.3], [wr2, 0.21], [te, 0.17], [rb, 0.1 * (1 - s2)], [rb2, 0.1 * s2]].filter(([p, sh]) => p && sh > 0);
  let ptdLeft = line.ptd;
  for (const [p, share] of targets) {
    const w = share * (0.8 + (p.rating - 70) * 0.012) * (0.75 + R() * 0.5);
    const rec = Math.round(line.cmp * w), yds = Math.round(line.pyd * w * (p.pos === 'RB' ? 0.6 : 1.05));
    if (p !== rb && p !== rb2) add(p, 'gp', 1);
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
  GL = {};
  boxScore(L, g.home, g.away, hs, opts.userTeam === g.home ? opts.userLine : null);
  boxScore(L, g.away, g.home, as, opts.userTeam === g.away ? opts.userLine : null);
  g.box = GL; GL = null;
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
// Weather for a game, decided once and kept on the game. Domes and covered roofs never get any.
const COLD = new Set(['BUF', 'NE', 'NYK', 'NYE', 'BAL', 'CIN', 'CLE', 'PIT', 'DEN', 'KC', 'PHI', 'WAS', 'CHI', 'GB', 'TEN', 'CAR']);
const SNOWY = new Set(['BUF', 'GB', 'CHI', 'CLE', 'DEN', 'NE', 'PIT']);
const WET = { SEA: 0.3, MIA: 0.16, TB: 0.16, JAX: 0.16, CAR: 0.14, NE: 0.14, NYK: 0.13, NYE: 0.13, PHI: 0.13, WAS: 0.13, BAL: 0.13 };
export function weatherFor(L, g) {
  if (!g) return null;
  if (g.weather !== undefined) return g.weather;
  const st = stadiumFor(g.home);
  let w = 'clear';
  if (!['dome', 'oculus', 'canopy'].includes(st.roof)) {
    const n = L.schedule.length, p = L.phase === 'playoffs' ? 1 : L.week / Math.max(1, n - 1);
    const story = currentStory(L);
    let snow = COLD.has(g.home) && p >= 0.5 ? (p >= 0.72 ? 0.24 : 0.1) + (SNOWY.has(g.home) ? 0.12 : 0) : 0;
    if (story?.holiday === 'christmas' && COLD.has(g.home)) snow += 0.25;
    const rain = WET[g.home] ?? 0.09;
    const r = R();
    w = r < snow ? 'snow' : r < snow + rain ? 'rain' : 'clear';
  }
  g.weather = w;
  return w;
}
export function pregame(L) {
  const g = userGameThisWeek(L); if (!g) return null;
  const me = L.user.teamId, opp = g.home === me ? g.away : g.home;
  const story = currentStory(L);
  return {
    home: g.home === me, me: teamInfo(L, me), opp: teamInfo(L, opp),
    myDef: defRating(L, me), oppOff: offRating(L, opp), oppDefR: L.teams.find((t) => t.id === opp).def,
    qLen: L.settings.qLen, difficulty: L.settings.difficulty,
    attrs: { ...L.user.attrs }, story,
    start: story && story.start ? story.start : null,
    label: L.phase === 'playoffs' ? L.playoffs.roundName : `Week ${L.week + 1}`,
    playoff: L.phase === 'playoffs',
    names: offenseNames(L, me),
    weather: weatherFor(L, g),
  };
}

// names for the in-game receivers: X/Z = top two WRs, Y = TE, RB, H = a slot receiver (kept per team)
function offenseNames(L, id) {
  const t = L.teams.find((x) => x.id === id);
  const nm = (p) => p && { first: p.first, last: p.last, pos: p.pos, rating: p.rating };
  const wr = teamStars(L, id).filter((p) => p.pos === 'WR' && !p.inj).sort((a, b) => b.rating - a.rating);
  if (!t.slot) t.slot = { first: pick(FIRST), last: pick(LAST), pos: 'WR', rating: 72 + rint(0, 8) };
  return { X: nm(wr[0]), Z: nm(wr[1]), Y: nm(activeAt(L, id, 'TE')), RB: nm(activeAt(L, id, 'RB')), RB2: nm(activeAt(L, id, 'RB', 1)), H: t.slot };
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
  const xp = Math.round(userLine.cmp * 2 + userLine.pyd * 0.1 + userLine.ptd * 12 - userLine.int * 6 + (won ? 25 : 0) + (storyOk ? 40 : 0) + (userLine.ryd || 0) * 0.1 + (userLine.tpc || 0) * 5);
  const lv = gainXP(L, Math.max(5, xp));
  userRecap(L, g, res, won, story, storyOk);
  const pr = passerRating(userLine);
  (L.user.recent ||= []).push({ y: L.year, w: L.week, pr, won, int: userLine.int || 0, ptd: userLine.ptd || 0, pyd: userLine.pyd || 0, opp: home ? g.away : g.home, full: !(story && story.start) });
  if (L.user.recent.length > 5) L.user.recent.shift();
  L.user.lastGame = L.user.recent[L.user.recent.length - 1];
  if (L.user.starter && !(story && story.start)) wrWantsBall(L, res, story, storyOk);
  coachDecision(L);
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
  for (const p of Object.values(L.players)) if (p.inj > 0 && !hurt.includes(p)) { p.inj--; if (!p.inj) p.outWhy = null; }
  weeklyNews(L, games, hurt);
  L.halftime = null; // a half-played game can't be resumed once the week is over
  if (L.phase === 'regular') {
    playersOfWeek(L, games);
    teamNews(L, games);
    backgroundStories(L);
    syncTeamRatings(L);
    weeklyTake(L, games);
    updateMvp(L);
    updatePower(L);
    L.week++;
    if (L.week >= L.schedule.length) { startPlayoffs(L); return; }
    maybePlayoffStory(L);
    maybeComeback(L);
    maybeMatchupStory(L);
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
// "If the season ended today": seeds 1-7, the teams chasing them, and what each has clinched.
// Clinch math is conservative (a tie counts as the other team catching you).
export function playoffPicture(L, conf) {
  const ids = L.playoffs ? L.playoffs.seeds[conf] : seeds(L, conf);
  const left = L.phase === 'regular' ? Math.max(0, L.schedule.length - L.week) : 0;
  const confT = L.teams.filter((t) => t.conf === conf);
  const W = (t) => t.w + t.t * 0.5, MAX = (t) => W(t) + left;
  const status = (t) => {
    const others = confT.filter((o) => o !== t), rivals = others.filter((o) => o.div === t.div);
    if (!others.some((o) => MAX(o) >= W(t))) return 'z';                    // top seed
    if (!rivals.some((o) => MAX(o) >= W(t))) return 'y';                    // division
    if (others.filter((o) => MAX(o) >= W(t)).length < 7) return 'x';         // playoff spot
    if (others.filter((o) => W(o) > MAX(t)).length >= 7 && rivals.some((o) => W(o) > MAX(t))) return 'e';
    return '';
  };
  const seven = L.teams.find((t) => t.id === ids[6]);
  const gb = (t) => ((W(seven) - W(t)) + ((t.l + t.t * 0.5) - (seven.l + seven.t * 0.5))) / 2;
  const row = (t, i) => ({ id: t.id, seed: i + 1, divWin: i < 4, div: t.div, status: status(t), gb: i < 0 ? gb(t) : 0 });
  const seeded = ids.map((id, i) => row(L.teams.find((t) => t.id === id), i));
  const hunt = sortTeams(confT.filter((t) => !ids.includes(t.id))).map((t) => ({ id: t.id, seed: null, div: t.div, status: status(t), gb: gb(t) }));
  return { seeded, hunt, left };
}
const ROUNDS = ['Wild Card', 'Divisional', 'Conference Title', 'Super Bowl'];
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
    if (lose === L.user.teamId) L.user.lastElim = { team: win, year: L.year, round: P.roundName };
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
    else if (p.pos === 'RB') score = ((s.ryd + s.yds) / 110 + (s.rtd + s.rectd) * 0.9 + w * 0.8) * 0.74;
    else if (p.pos === 'WR' || p.pos === 'TE') score = (s.yds / 100 + s.rectd * 0.9 + w * 0.6) * 0.72;
    else score = (s.sacks * 1.0 + s.dint * 1.4 + w * 0.5) * 0.62;
    rows.push({ id: p.id, score });
  }
  rows.sort((a, b) => b.score - a.score);
  // like real odds boards: mostly QBs, but the best RB, receiver and defender always get a line (usually a long one)
  const top = rows.slice(0, 9);
  const grp = (pos) => rows.find((r) => pos.includes(L.players[r.id].pos));
  for (const r of [grp(['RB']), grp(['WR', 'TE']), grp(['EDGE', 'LB', 'CB', 'S'])]) if (r && !top.includes(r)) top.push(r);
  top.sort((a, b) => b.score - a.score);
  const left = L.phase === 'regular' ? L.schedule.length - L.week : 0;
  const T = 1.3 + 5 * (left / Math.max(1, L.settings.seasonLen));
  const ex = top.map((r) => Math.exp((r.score - top[0].score) / T)); const sum = ex.reduce((a, b) => a + b, 0) || 1;
  let out = top.map((r, i) => ({ ...r, prob: ex[i] / sum }));
  // the market always gives the best non-QBs a real (long) price, scaled by how big their season is
  out = out.map((r) => L.players[r.id].pos === 'QB' ? r : { ...r, prob: Math.max(r.prob, 0.008 + 0.03 * clamp(r.score / (top[0].score || 1), 0, 1)) });
  const tot = out.reduce((a, r) => a + r.prob, 0);
  return out.map((r) => ({ ...r, prob: r.prob / tot })).sort((a, b) => b.prob - a.prob);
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
  if (L.news.length > 320) L.news.length = 320;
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
  const t = L.teams.find((x) => x.id === L.user.teamId), nm = teamInfo(L, L.user.teamId).name, oc = teamInfo(L, opp).city;
  const rec = `${t.w}-${t.l}${t.t ? '-' + t.t : ''}`, sc = `${Math.max(res.myScore, res.oppScore)}-${Math.min(res.myScore, res.oppScore)}`;
  const st = `${l.cmp}/${l.att}, ${l.pyd} yds, ${l.ptd} TD${l.ptd === 1 ? '' : 's'}${l.int ? `, ${l.int} INT` : ''}${l.ryd >= 25 ? `, ${l.ryd} rush yds` : ''}`;
  const pr = passerRating(l), tie = res.myScore === res.oppScore;
  const opts = tie ? [`${nm} and ${oc} tie, ${sc}. ${pname(me)}: ${st}.`]
    : won && pr >= 110 ? [`${pname(me)} carves up ${oc} (${st}) as the ${nm} win ${sc} and move to ${rec}.`, `${pname(me)} shines in a ${sc} win over ${oc}: ${st}.`, `Big day for ${pname(me)}: ${st}. ${nm} beat ${oc} ${sc}.`]
    : won ? [`${pname(me)} went ${st} in a ${sc} win over ${oc}.`, `${nm} beat ${oc} ${sc} to go ${rec}. ${pname(me)}: ${st}.`, `${nm} take care of ${oc}, ${sc}. ${pname(me)} finished ${st}.`]
    : l.int >= 2 || pr < 60 ? [`A day to forget: ${pname(me)} (${st}) and the ${nm} fall to ${oc}, ${sc}.`, `${oc} beat the ${nm} ${sc}. ${pname(me)} struggled: ${st}.`]
    : [`${nm} fall to ${oc}, ${sc}, and drop to ${rec}. ${pname(me)}: ${st}.`, `${pname(me)} went ${st} in a ${sc} loss to ${oc}.`, `${oc} hold off the ${nm}, ${sc}. ${pname(me)} finished ${st}.`];
  addNews(L, pick(opts), 'user');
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
  if (c.kind === 'feed') return ((res.lines || {})[c.label]?.tg || 0) >= c.n;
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
  // hot seat: the season opener is a prove-it game
  const hs = L.user.hotSeat;
  if (hs && hs.year === L.year && L.user.starter && !used.has(0)) {
    const rk = hs.pid && L.players[hs.pid];
    put(0, { kind: 'hotseat', title: 'Prove it', text: `${coachName(L, L.user.teamId)} wouldn't commit to you past this season${rk ? `, and rookie ${fullName(rk)} is waiting` : ''}. No extension until you earn it. Start strong.`, challenge: { kind: 'win', text: 'Win the opener' },
      winText: `${pname(me)} answers the noise with a Week 1 win.`, loseText: `A rough opener, and the questions about ${pname(me)} get louder.` });
  }
  // holiday games: Thanksgiving late in the year, Christmas near the end
  if (n >= 10) {
    const hol = [[Math.round(n * 0.68) - 1, 'thanksgiving', 'Thanksgiving football', (o) => `Thanksgiving Day against the ${o}. Families everywhere are watching between turkey and pie. Give them a show.`],
                 [n - 2, 'christmas', 'Christmas Day game', (o) => `Christmas Day against the ${o}. The whole country is home and the game's on every TV. Make it a gift for your fans.`]];
    for (const [w, kind, title, txt] of hol) {
      if (w < 1 || used.has(w)) continue; const o = oppOfWeek(L, w); if (!o) continue;
      const ch = pick([{ kind: 'ptd', n: 2, text: 'Throw 2+ touchdowns' }, { kind: 'win', text: 'Win the game' }, { kind: 'pyd', n: 250, text: 'Throw for 250+ yards' }]);
      put(w, { kind, title, text: txt(teamInfo(L, o).name), challenge: ch, holiday: kind, winText: `A ${kind === 'christmas' ? 'Christmas' : 'Thanksgiving'} win for the ${teamInfo(L, L.user.teamId).name}, led by ${pname(me)}.`, loseText: `No holiday cheer for the ${teamInfo(L, L.user.teamId).name}.` });
    }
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
    put(r.w, { kind: 'rival', title: L.year - (rv.drafted?.year || L.user.draftYear || L.year) > 1 || rv.age > 23 ? 'Rival QB' : 'Rookie rivalry', text: `${fullName(rv)}, the QB from your draft class, comes to town with ${teamInfo(L, r.opp).name}. Everyone's comparing you two.`, challenge: { kind: 'pyd', n: 200, text: 'Outthrow him: 200+ yards' }, winText: `${pname(me)} wins the rookie duel against ${pname(rv)}.`, loseText: `${pname(rv)} gets the better of the rookie matchup this time.` });
  }
  const d = cand.find((c) => c.div && !used.has(c.w));
  if (d && L.stories.filter((s) => s.year === L.year).length < 3) put(d.w, { kind: 'rivalry', title: 'Rivalry game', text: `Division rival ${teamInfo(L, d.opp).city} is in town. This one's for bragging rights.`, challenge: { kind: 'win', text: 'Win the game' }, winText: `${teamInfo(L, L.user.teamId).name} take the rivalry game behind ${pname(me)}.`, loseText: `${teamInfo(L, d.opp).name} win the rivalry round. Fans won't forget it.` });
  // revenge game against a team you left
  // every game against a team you used to play for is a rivalry game
  for (const rv2 of cand.filter((c) => !used.has(c.w) && (L.user.formerTeams || []).includes(c.opp) && c.opp !== L.user.teamId)) {
    const met = (L.user.facedOld ||= {}); const first = !met[rv2.opp]; met[rv2.opp] = true;
    put(rv2.w, { kind: 'revenge', title: first ? 'Revenge game' : 'Old team', text: first ? `First time facing your old team, the ${teamInfo(L, rv2.opp).name}. They let you walk. Make them regret it.` : `The ${teamInfo(L, rv2.opp).name} again. Your old locker room, your old fans, and they still haven't forgotten you. Neither have you.`, challenge: { kind: 'pyd', n: 250, text: 'Throw for 250+ yards' }, winText: `${pname(me)} gets his revenge on the ${teamInfo(L, rv2.opp).name}.`, loseText: `The ${teamInfo(L, rv2.opp).name} get the last laugh against their former QB.` }); }
  // rematch with the team that ended last season
  const le = L.user.lastElim; const rm = le && le.year === L.year - 1 && cand.find((c) => !used.has(c.w) && c.opp === le.team);
  if (rm) put(rm.w, { kind: 'rematch', title: 'Playoff rematch', text: `The ${teamInfo(L, rm.opp).name} ended your season in last year's ${le.round}. You haven't forgotten.`, challenge: { kind: 'win', text: 'Win the rematch' }, winText: `Payback: ${teamInfo(L, L.user.teamId).name} beat the team that knocked them out.`, loseText: `The ${teamInfo(L, rm.opp).name} own you again.` });
  // one prime-time game against a top team
  const top = [...L.teams].sort((a, b) => teamOvr(b) - teamOvr(a)).slice(0, 10).map((t) => t.id);
  const pt = cand.filter((c) => !used.has(c.w) && top.includes(c.opp) && ![...used].some((u) => Math.abs(u - c.w) < 2)).sort(() => R() - 0.5)[0];
  if (pt && R() < 0.75) { const ch = pick([{ kind: 'pyd', n: 250, text: 'Throw for 250+ yards' }, { kind: 'ptd', n: 3, text: 'Throw 3+ touchdowns' }, { kind: 'noint', text: 'Throw no interceptions' }]);
    put(pt.w, { kind: 'primetime', title: 'Prime time', text: `Sunday night, national TV, against the ${teamInfo(L, pt.opp).name}. The whole league is watching.`, challenge: ch, winText: `${pname(me)} shines under the prime-time lights.`, loseText: `A rough night on national TV for ${pname(me)}.` }); }
  // the TV analyst only shows up some seasons
  const spread = cand.filter((x) => !used.has(x.w)).sort(() => R() - 0.5);
  if (R() < 0.5 && L.stories.filter((s) => s.year === L.year).length < 4) {
    const c = spread.find((x) => !used.has(x.w) && ![...used].some((u) => Math.abs(u - x.w) < 2)); if (!c) return;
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
  addNews(L, `${teamLabel(L, champ)} win Super Bowl ${L.year}!`, 'season');
  if (mp) addNews(L, `${fullName(mp)} (${mp.pos}, ${teamInfo(L, mp.team).abbr}) is the ${L.year} MVP.`, 'mvp');
  if (mp) award(L, mp, 'mvp', 'MVP');
  if (roty) award(L, roty.p, 'roty', 'Rookie of the Year');
  for (const p of Object.values(L.players)) if (p.team === champ && !p.retired) award(L, p, 'sb', 'Super Bowl champion');
  seasonAwards(L, mp);
}

// Missing the playoffs as the starter puts you on the hot seat for next season (no extension, the team drafts a QB).
// Miss again and the coach hands the job to someone else.
function hotSeatCheck(L) {
  const u = L.user; if (!u.teamId) return;
  const me = L.players[u.pid]; const coach = coachName(L, u.teamId); const nm = teamInfo(L, u.teamId).name;
  const made = L.playoffs && [...L.playoffs.seeds.AFC, ...L.playoffs.seeds.NFC].includes(u.teamId);
  const hs = u.hotSeat;
  if (hs && hs.year === L.year) {
    u.hotSeat = null;
    if (made) {
      addNews(L, `${coach} on ${me.last}: "He answered every question we had. He's our quarterback." Extension talks can begin.`, 'user');
      take(L, `I'll say it. I doubted ${me.last}. He went out and SHUT ME UP. Respect.`);
      return;
    }
    const rk = hs.pid && L.players[hs.pid]?.team === u.teamId ? L.players[hs.pid] : Object.values(L.players).filter((p) => p.team === u.teamId && p.pos === 'QB' && !p.isUser && !p.retired).sort((a, b) => b.rating - a.rating)[0];
    if (u.starter && rk) {
      u.starter = false; rk.backup = false;
      addNews(L, `${coach}: "We're going in a different direction at quarterback. ${fullName(rk)} is our starter." ${me.last} heads into the offseason as the backup.`, 'user');
      take(L, pick([`It's OVER for ${me.last} in ${teamInfo(L, u.teamId).city}. Two years, no playoffs. You can't say they didn't give him a chance.`, `They gave ${me.last} the keys twice and he drove it nowhere both times. ${rk.last}, your time is NOW.`]));
    }
    if (u.contract.years <= 1) u.noResign = true;
    return;
  }
  if (u.starter && !made) {
    u.hotSeat = { year: L.year + 1 };
    addNews(L, `${coach} on ${me.last}: "We expected more. We're going to look at every option at quarterback. Nothing is guaranteed." The ${nm} won't discuss an extension.`, 'user');
    take(L, pick([`No playoffs, no extension, and the ${nm} are shopping for quarterbacks. ${me.last} is on the HOTTEST seat in football.`, `Year ${L.year - (u.draftYear || L.year) + 2} for ${me.last} is a prove-it year. Simple as that. Make the playoffs or start packing.`]));
  }
}
// Aging, progression, retirements, contracts. Returns info for the offseason screen.
export function runOffseason(L) {
  if (L.offDone) return { expired: L.user.contract.years <= 0, report: L.offReport };
  hotSeatCheck(L);
  syncTeamRatings(L);
  const myId = L.user.teamId, myT = L.teams.find((t) => t.id === myId);
  const before = myT ? Object.values(L.players).filter((p) => p.team === myId && !p.retired && !p.isUser).map((p) => ({ id: p.id, name: fullName(p), pos: p.pos, r: p.rating })) : [];
  const tb = myT ? { off: myT.off, def: myT.def } : null;
  for (const p of Object.values(L.players)) {
    if (p.retired) continue;
    if (p.season.gp) p.career.push({ year: L.year, team: p.team, ...p.season });
    p.age++; p.rookie = false; p.backup = false; p.inj = 0;
    if (p.isUser) continue;
    const d = p.age <= 26 ? rint(0, 4) : p.age <= 30 ? rint(-1, 2) : p.age <= 33 ? rint(-4, 0) : rint(-7, -2);
    p.rating = clamp(p.rating + d, 50, Math.max(p.pot, 70));
    if (p.age >= 36 || (p.age >= 33 && R() < 0.25)) { p.lastTeam = p.team; p.retired = true; p.team = null; }
  }
  hallOfFame(L);
  // forget retired players (history keeps their names) so saves stay small
  for (const [id, p] of Object.entries(L.players)) if (p.retired && !p.isUser && id !== L.user.rival) delete L.players[id];
  runDraft(L);
  wishTick(L, 'preseason', 'rumor');
  // fill any star slots opened by retirements with rookies
  for (const t of L.teams) for (const pos of new Set(STAR_POS)) {
    const need = STAR_POS.filter((x) => x === pos).length;
    const have = Object.values(L.players).filter((p) => p.team === t.id && p.pos === pos && !p.retired && !p.isUser).length;
    for (let i = have; i < need; i++) makePlayer(L, pos, t.id, { age: 22, rating: 66 + rint(0, 10), rookie: true });
  }
  offseasonMoves(L);
  // ratings follow the roster changes, plus a little drift for coaching and the players we don't track (linemen, depth)
  syncTeamRatings(L);
  for (const t of L.teams) { t.off = clamp(Math.round(t.off + (81 - t.off) * 0.06 + gauss() * 1.2), 62, 97); t.def = clamp(Math.round(t.def + (81 - t.def) * 0.06 + gauss() * 1.2), 62, 97); }
  let report = null;
  if (myT) {
    const ids = new Set(before.map((b) => b.id));
    const stayed = before.filter((b) => L.players[b.id]?.team === myId).map((b) => { const p = L.players[b.id]; return { ...b, to: p.rating, age: p.age }; });
    const left = before.filter((b) => L.players[b.id]?.team !== myId).map((b) => { const p = L.players[b.id]; return { ...b, why: !p ? 'Retired' : p.team ? `Now with the ${teamInfo(L, p.team).name}` : 'Released' }; });
    const joined = Object.values(L.players).filter((p) => p.team === myId && !p.retired && !p.isUser && !ids.has(p.id))
      .map((p) => ({ id: p.id, name: fullName(p), pos: p.pos, r: p.rating, age: p.age, how: p.drafted?.year === L.year ? `Drafted · pick ${p.drafted.no}` : p.rookie ? 'Rookie signing' : p.lastTeamBefore ? `From the ${teamInfo(L, p.lastTeamBefore).name}` : 'Signed' }));
    report = { team: myId, year: L.year + 1, stayed, left, joined, off: [tb.off, myT.off], def: [tb.def, myT.def] };
  }
  L.user.contract.years--;
  L.year++;
  L.offDone = true; L.offReport = report;
  return { expired: L.user.contract.years <= 0, report };
}
// 3 teams that would take you (trade request or free agency)
export function offers(L, n = 3) {
  return L.teams.filter((t) => t.id !== L.user.teamId).map((t) => {
    const qb = starterQB(L, t.id, true); return { id: t.id, need: qb ? 90 - qb.rating : 30, k: R() };
  }).sort((a, b) => b.need + b.k * 10 - (a.need + a.k * 10)).slice(0, n).map((o) => o.id);
}
export function changeTeam(L, teamId, years) {
  const old = L.user.teamId;
  if (old && old !== teamId) L.user.formerTeams = [...new Set([...(L.user.formerTeams || []), old])];
  signWithTeam(L, teamId, years);
  addNews(L, `${fullName(L.players[L.user.pid])} signs a ${years}-year deal with ${teamLabel(L, teamId)}${old && old !== teamId ? `, leaving ${teamInfo(L, old).city}` : ''}.`, 'move');
}
export function resign(L, years) { L.user.contract = { years, signed: L.year }; addNews(L, `${fullName(L.players[L.user.pid])} re-signs with ${teamLabel(L, L.user.teamId)} for ${years} years.`, 'move'); }

// ---------------- the coach: bad games get you warned, then benched ----------------
export function passerRating(l) {
  if (!l || !l.att) return 0;
  const c = (v) => clamp(v, 0, 2.375);
  const a = c((l.cmp / l.att - 0.3) * 5), b = c((l.pyd / l.att - 3) * 0.25), d = c((l.ptd / l.att) * 20), e = c(2.375 - (l.int / l.att) * 25);
  return Math.round(((a + b + d + e) / 6) * 1000) / 10;
}
export function coachName(L, id) { const t = L.teams.find((x) => x.id === id); if (!t.coach) t.coach = 'Coach ' + pick(LAST); return t.coach; }
const badGame = (g) => g.pr < 58 || g.int >= 3 || (!g.won && g.pr < 72);
// Your WR1 wants the ball: low-target games build up into a public complaint, then a "feed him" game.
function wrWantsBall(L, res, story, storyOk) {
  const u = L.user; const names = offenseNames(L, u.teamId); const x = names.X; if (!x || !res.lines) return;
  const wr = Object.values(L.players).find((p) => p.team === u.teamId && p.pos === 'WR' && p.first === x.first && p.last === x.last); if (!wr || wr.rating < 80) return;
  const tg = res.lines.X?.tg || 0; const me = L.players[u.pid];
  let B = u.wrBeef && u.wrBeef.pid === wr.id && u.wrBeef.y === L.year ? u.wrBeef : null;
  if (story?.kind === 'feed' && B) {
    if (storyOk) { addNews(L, `${fullName(wr)} after a ${tg}-target day: "That's what I'm talking about. Me and ${me.last}, we're good."`, 'team'); u.wrBeef = { ...B, stage: 9 }; }
    else { addNews(L, `${fullName(wr)} skipped the media after another quiet game. Teammates say he's "fine." He is not fine.`, 'team'); }
    return;
  }
  if (tg >= 6) { if (B && B.stage < 9) B.low = Math.max(0, B.low - 1); return; }
  if (tg > 3) return;
  if (!B) B = u.wrBeef = { pid: wr.id, y: L.year, low: 0, stage: 0 };
  if (B.stage >= 9) return;
  B.low++;
  if (B.low === 2 && B.stage === 0) { B.stage = 1; addNews(L, `${fullName(wr)} was seen slamming his helmet on the bench after a ${tg}-target game.`, 'team'); }
  else if (B.low >= 3 && B.stage === 1) {
    B.stage = 2;
    addNews(L, `${fullName(wr)}: "I can't do nothing if I don't get the ball. Look at the tape. I'm open." ${coachName(L, u.teamId)} says it'll be handled in-house.`, 'team');
    take(L, pick([`${wr.last} is RIGHT! You've got a ${wr.rating}-overall weapon and ${me.last} is throwing it everywhere else? Feed the man!`, `When your best receiver is begging for the ball in public, that's on the quarterback. That's on ${me.last}.`]));
    const w = L.week + 1;
    if (w < L.schedule.length && !L.stories.some((s) => s.year === L.year && s.week === w)) L.stories.push({ year: L.year, week: w, done: false, kind: 'feed', title: `Feed ${wr.last}`,
      text: `${fullName(wr)} went public about his targets. The whole league is watching to see if you look his way.`, challenge: { kind: 'feed', label: 'X', n: 7, text: `Target ${wr.last} (X) 7+ times` },
      winText: `${pname(me)} and ${pname(wr)} are back on the same page.`, loseText: `The ${pname(me)}-${pname(wr)} situation is getting ugly.` });
  }
}
function coachDecision(L) {
  const u = L.user; if (!u.starter || L.phase !== 'regular') return;
  const last = u.recent.filter((g) => g.y === L.year && g.full).slice(-3);
  const team = L.teams.find((t) => t.id === u.teamId); const coach = coachName(L, u.teamId); const me = L.players[u.pid];
  const bads = last.filter(badGame).length; const lastBad = last.length && badGame(last[last.length - 1]);
  const patience = { rookie: 3, pro: 2, allpro: 2, legend: 2 }[L.settings.difficulty] || 2;
  if (last.length >= 2 && last.slice(-2).every((g) => g.pr >= 88)) u.warned = false; // two good games clears the warning
  if (!lastBad || team.streak >= 2) return;
  if (!u.warned && bads >= Math.min(2, patience)) {
    u.warned = true;
    addNews(L, `${coach} on ${me.last}: "He's got to take care of the football. We'll look at everything this week."`, 'user');
    return;
  }
  if (u.warned && bads >= patience) {
    const rk = u.hotSeat?.pid && L.players[u.hotSeat.pid]?.team === u.teamId ? L.players[u.hotSeat.pid] : null;
    const bk = rk || Object.values(L.players).filter((p) => p.team === u.teamId && p.pos === 'QB' && !p.isUser && !p.retired).sort((a, b) => b.rating - a.rating)[0];
    if (!bk) return;
    u.starter = false; u.warned = false; u.benchedAt = { y: L.year, w: L.week }; bk.backup = false; u.recent = []; // fresh slate when he gets back in
    addNews(L, `BENCHED: ${coach}: "We're going to start ${fullName(bk)}. ${me.last} needs to watch for a bit." `, 'user');
    take(L, pick([
      `They benched ${me.last}! BENCHED! I've been saying it for WEEKS. The kid isn't ready. Somebody get me a mirror, because I was RIGHT.`,
      `${me.last} to the bench. You know what? GOOD. Accountability! ${fullName(bk)} has been waiting for this moment.`,
      `I am not surprised. I am not shocked. I am DISAPPOINTED. ${me.last} had the keys and drove it into a ditch.`,
    ]));
  }
}
// while benched: the starter stumbles and the coach turns back to you
function maybeComeback(L) {
  const u = L.user; if (u.starter || !u.benchedAt || L.phase !== 'regular' || currentStory(L)) return;
  const since = (L.year - u.benchedAt.y) * 30 + (L.week - u.benchedAt.w);
  if (since < 2 || R() > 0.4 || !userGameThisWeek(L)) return;
  const opp = userGameThisWeek(L); const oid = opp.home === u.teamId ? opp.away : opp.home;
  const qb = activeAt(L, u.teamId, 'QB');
  L.stories.push({ year: L.year, week: L.week, done: false, kind: 'benching', title: 'Back in', text: `${qb ? fullName(qb) : 'The starter'} threw two picks in the first half against ${teamInfo(L, oid).city}. ${coachName(L, u.teamId)} looks down the sideline at you. Second half, down 10-17. Win your job back.`,
    start: { myScore: 10, oppScore: 17, drives: 3, label: '3rd Quarter' }, challenge: { kind: 'noint', text: 'Throw no interceptions' },
    winText: `${pname(L.players[u.pid])} steps back in and steadies things. The job is his again.`, loseText: `A shaky return, but ${pname(L.players[u.pid])} gets the start next week anyway.` });
  u.benchedAt = null;
}

// ---------------- hot takes: the TV analyst weighs in every week, mostly about your team ----------------
function take(L, text) { addNews(L, `${ANALYST.name}: "${text}"`, 'take'); }
function weeklyTake(L, games) {
  const u = L.user; const me = L.players[u.pid]; const team = L.teams.find((t) => t.id === u.teamId); if (!team) return;
  const nm = teamInfo(L, u.teamId).name; const g = u.lastGame && u.lastGame.y === L.year && u.lastGame.w === L.week ? u.lastGame : null;
  const opts = []; const used = (L.takeUsed ||= {}); const now = L.year * 100 + L.week;
  const add = (key, w, t) => { if (used[key] && now - used[key] < 4) return; opts.push([w, t, key]); };
  const pow = (me.awards || []).find((a) => a.k === 'pow' && a.y === L.year && a.w === L.week + 1);
  const rank = (L.mvpLast || []).indexOf(me.id);
  const rv = u.rival && L.players[u.rival];
  const mine = g && u.starter ? rexOnYou(L, g) : null; // his read on your game comes first most weeks
  if (mine && !/^meh/.test(mine.key) && R() < 0.85) { L.rexTone = { tone: REX_TONE[mine.key.split(':')[0]], y: L.year, w: L.week }; return take(L, mine.text); }
  if (mine) add(mine.key, mine.w, mine.text);
  if (!u.starter) add('bench', 3, pick([`Free ${me.last}! I don't care what anybody says, put the kid in!`, `The ${nm} are sitting ${me.last} and it's working out about as well as you'd think.`, `${me.last} holding a clipboard. Is that the plan? THAT'S the plan?`]));
  if (pow) add('pow', 6, `${pow.label}: ${fullName(me)}. Now everybody wants to jump on the bandwagon. I was driving the bandwagon!`);
  if (team.streak >= 3) add('hot', 4, pick([`${team.streak} straight for the ${nm}! I'm not saying Super Bowl. I'm not NOT saying Super Bowl.`, `Nobody wants to see the ${nm} right now. ${team.streak} in a row. They're ROLLING.`]));
  if (team.streak <= -3) add('cold', 5, pick([`${-team.streak} straight losses. The ${nm} are in FREE FALL and somebody's gonna lose their job.`, `I can't watch the ${nm} anymore. ${-team.streak} in a row. It's PAINFUL.`]));
  if (rank >= 0 && rank <= 2 && L.week >= 3) add('mvp', 4, rank === 0 ? pick([`${me.last} is the MVP favorite right now. Right now! Ask me again in December.`, `Everybody's handing ${me.last} the MVP already. Slow down. But... yeah, he's earned the conversation.`]) : pick([`${me.last} top ${rank + 1} in the MVP race? I'll believe it when they hand him the trophy.`, `${me.last} is creeping up the MVP board. No. ${rank + 1}. Don't look now.`]));
  if (rv && rv.season.gp && me.season.gp && L.week >= 3) add('rival', 2, rv.season.pyd > me.season.pyd ? `${pname(rv)} has ${rv.season.pyd} yards. ${me.last} has ${me.season.pyd}. They took ${rv.last} first for a REASON.` : `${me.last} has outthrown ${pname(rv)} so far. Draft day looks a little different now, doesn't it?`);
  const pr = L.power; if (pr && pr.prev) { const i = pr.ids.indexOf(u.teamId), j = pr.prev.indexOf(u.teamId); const wonNow = g ? g.won : null; if (j - i >= 5 && wonNow !== false) add('pjump', 3, `The ${nm} jumped ${j - i} spots in the power rankings. Up to No. ${i + 1}. Respect it.`); if (i - j >= 5 && wonNow !== true) add('pdrop', 3, `The ${nm} fell ${i - j} spots in the power rankings. That's where they belong.`); }
  // league takes now and then
  const top = L.power?.ids?.[0];
  if (top && top !== u.teamId) add('league', 1, `The ${teamInfo(L, top).name} are the best team in football right now. I don't wanna hear otherwise.`);
  if (!opts.length || R() < 0.15) return;
  let tw = opts.reduce((a, [w]) => a + w, 0), r = R() * tw;
  for (const [w, t, key] of opts) if ((r -= w) <= 0) {
    used[key] = now;
    const tone = REX_TONE[key.split(':')[0]]; if (tone) L.rexTone = { tone, y: L.year, w: L.week };
    return take(L, t);
  }
}
// ---- Rex's running opinion of you: he remembers your recent form and what he said last time ----
const REX_TONE = { great: 'pos', believer: 'pos', crow: 'pos', grudging: 'pos', mehWin: 'mid', offnight: 'mid', awful: 'neg', bench: 'neg', mehLoss: 'mid' };
const grade = (g) => clamp((g.pr - 88) / 35, -1, 1) + (g.won ? 0.12 : -0.12) - (g.int >= 3 ? 0.3 : 0);
function rexLine(L, kind, lines) { // a line he hasn't used this season
  const said = (L.rexSaid && L.rexSaid.y === L.year) ? L.rexSaid : (L.rexSaid = { y: L.year, k: {} });
  const fresh = lines.map((t, i) => [t, kind + i]).filter(([t, k]) => t && !said.k[k]);
  const [t, k] = fresh.length ? pick(fresh) : pick(lines.map((t2, i) => [t2, kind + i]).filter(([t2]) => t2));
  said.k[k] = 1; return t;
}
function rexOnYou(L, g) {
  const u = L.user, me = L.players[u.pid], last = me.last, team = L.teams.find((t) => t.id === u.teamId), nm = teamInfo(L, u.teamId).name;
  const opp = teamInfo(L, g.opp).city, rec = `${team.w}-${team.l}${team.t ? '-' + team.t : ''}`, S = me.season;
  const hist = u.recent.slice(0, -1).reverse(); // games before this one, newest first
  const W = [1, 0.7, 0.5, 0.35]; let rs = 0, ws = 0; hist.slice(0, 4).forEach((h, i) => { rs += grade(h) * W[i]; ws += W[i]; });
  const rep = ws ? rs / ws : 0, gm = grade(g);
  const run = (ok) => { let n = 0; for (const h of u.recent.slice().reverse()) { if (!ok(grade(h))) break; n++; } return n; };
  const goodRun = run((x) => x >= 0.4), badRun = run((x) => x <= -0.3);
  const lastTone = L.rexTone && L.rexTone.y === L.year && L.week - L.rexTone.w <= 2 ? L.rexTone.tone : null;
  const nextG = L.schedule[L.week + 1]?.find((x) => x.home === u.teamId || x.away === u.teamId);
  const next = nextG ? teamInfo(L, nextG.home === u.teamId ? nextG.away : nextG.home).city : 'whoever is next';
  const qbs = Object.values(L.players).filter((p) => p.pos === 'QB' && p.season.gp).sort((a, b) => b.season.pyd - a.season.pyd);
  const yr = qbs.indexOf(me) + 1, rankTxt = yr === 1 ? 'first in the league' : yr && yr <= 5 ? `top ${yr <= 3 ? 3 : 5} in the league` : null;
  const mvp = (L.mvpLast || []).indexOf(me.id);
  const late = L.week >= L.schedule.length - 4 && L.phase === 'regular' ? ` ${L.schedule.length - L.week - 1} weeks left. Every game is a playoff game now.` : '';
  const ints = `${g.int} interception${g.int === 1 ? '' : 's'}`;
  let kind;
  if (gm >= 0.45) kind = lastTone === 'neg' && R() < 0.7 ? 'crow' : goodRun >= 3 ? 'believer' : rep < -0.15 ? 'grudging' : 'great';
  else if (gm <= -0.35) kind = rep >= 0.35 ? 'offnight' : (badRun >= 2 || rep <= -0.3) ? 'bench' : 'awful';
  else kind = g.won ? 'mehWin' : 'mehLoss';
  const P = {
    great: [`${last}! ${g.pyd} yards, ${g.ptd} touchdowns against ${opp}. The ${nm} have a QUARTERBACK.`, `That's the guy they drafted. ${g.ptd} touchdowns, no hesitation, and ${opp} had no answers.`,
      `${g.pyd} yards. You know what that is? That's a statement. The ${nm} are ${rec} and nobody wants to play them.`, `I watched the ${opp} game twice. TWICE. ${last} was seeing it before it happened.`,
      `When ${last} plays like that, the ${nm} can beat anybody. Anybody. I mean that.`, `Put the tape on. Pocket like a rocking chair, ball out on time. That's grown-man quarterbacking from ${last}.`],
    believer: [`That's ${goodRun} straight big games from ${last}. I'm not "warming up" to him anymore. I'm a BELIEVER.`, `At what point do we stop calling it a hot streak? ${last} is just GOOD. ${S.ptd} touchdowns on the year.`,
      rankTxt && `${last} is ${rankTxt} in passing yards and I don't think he's peaked. That's SCARY.`, `Every week I wait for ${last} to come back to earth. Every week he says no.`,
      mvp >= 0 && mvp <= 2 && `Say it with me: ${last}. For. MVP. I've been saying it for weeks.`, `The ${nm} at ${rec} with ${last} playing like this? Book the playoff tickets.${late}`],
    grudging: [`OK. OK! That was good. One game. I need to see it again before I buy in.`, `Credit where it's due: ${last} was sharp against ${opp}. Now do it two weeks in a row.`,
      `Was that the real ${last}, or did ${opp} just forget to show up? Ask me next week.`, `I'm not taking anything back yet. But ${g.ptd} touchdowns... that'll make a man think.`],
    crow: [`Last week I said ${last} was the problem. This week? I'll eat that. Somebody pass the ketchup.`, `I've been hard on ${last}. He made me look silly against ${opp}. I'm big enough to say it.`,
      `My phone is blowing up. Yes, I saw it. Yes, ${last} proved me wrong. Happy now?`],
    offnight: [`Rough one for ${last}, but relax. The guy's been great. Even the best have days like that.`, g.int >= 2 && `${ints}? Not like him. I'm not worried. One bad day doesn't erase ${S.ptd} touchdowns.`,
      `${last} threw it to the other team more than I'd like. Still my guy. Let's see him bounce back against ${next}.`, `Everybody calm down. ${last} had an off night. Panic is for people who don't watch the games.`,
      `That wasn't the ${last} we've seen all season. I want to see how he answers it.`],
    awful: [`${last} looked lost out there. ${ints}. That can't happen against ${opp}.`, `I've seen better decisions at an all-you-can-eat buffet. ${last}, slow DOWN.`,
      `That one's on the quarterback. No rhythm, no feel. The ${nm} deserve better than that.`, `Rough tape. ${last} was holding it, forcing it, guessing. Gotta clean that up FAST, because ${next} is next.`],
    bench: [`That's ${Math.max(2, badRun)} bad weeks in a row. I'm not mad, I'm just asking: how long do the ${nm} wait?`, `At some point the coach has to make a call on ${last}. I think that point is NOW.`,
      lastTone === 'neg' && `I said it last week and I'll say it LOUDER: ${last} isn't getting it done.`, S.int >= 8 && `${S.int} interceptions on the year. I don't care how talented you are. That's a benching.`],
    mehWin: [`The ${nm} won. ${last} did enough. Enough! Is that the standard now?`, `Not pretty, but they're ${rec}. ${last} managed the game. Sometimes that's the job.`,
      `Win ugly, win pretty, it's a W. ${last} didn't lose it for them, and that counts.`, rep >= 0.35 ? `Quiet day by ${last}'s standards. Still won. That's what good teams do.${late}` : `${g.pyd} yards and a win. Nothing crazy. The ${nm} will take it.${late}`],
    mehLoss: [`Another loss. ${last} wasn't the problem, but he wasn't the answer either.`, `The ${nm} drop to ${rec}. ${last} was fine. FINE doesn't beat ${opp}.`,
      `Close one. I want to see ${last} take over in those moments, and he didn't.${late}`, `I don't put this one on ${last}. The defense? That's a whole different show.`],
  };
  return { key: kind + ':' + L.week, w: kind === 'mehWin' || kind === 'mehLoss' ? 3 : 6, text: rexLine(L, kind, P[kind]) };
}

// teammates' big days and awards, called out as your-team news
function teamNews(L, games) {
  const id = L.user.teamId; const g = games.find((x) => x.home === id || x.away === id); if (!g?.box) return;
  for (const [pid, s] of Object.entries(g.box)) {
    const p = L.players[pid]; if (!p || p.isUser || s.t !== id) continue;
    if ((s.ryd || 0) >= 100) addNews(L, `Your RB ${pname(p)} ran for ${s.ryd} yards${s.rtd ? ` and ${s.rtd} TD` : ''}.`, 'team');
    else if ((s.yds || 0) >= 100) addNews(L, `${pname(p)} (${p.pos}) caught ${s.rec} balls for ${s.yds} yards${s.rectd ? ` and ${s.rectd} TD` : ''}.`, 'team');
    else if ((s.sacks || 0) >= 2) addNews(L, `${pname(p)} wrecked the game with ${s.sacks} sacks.`, 'team');
    else if ((s.dint || 0) >= 2) addNews(L, `${pname(p)} picked off ${s.dint} passes.`, 'team');
  }
  for (const p of Object.values(L.players)) if (p.team === id && !p.isUser) { const a = (p.awards || []).find((x) => x.k === 'pow' && x.y === L.year && x.w === L.week + 1); if (a) addNews(L, `Your teammate ${fullName(p)} is the ${a.label}.`, 'team'); }
}

// ---------------- awards ----------------
const AWARD_XP = { pow: 30, probowl: 60, allpro: 120, opoy: 120, dpoy: 120, mvp: 200, roty: 80, sb: 150 };
function award(L, p, k, label, extra = {}) {
  if (!p) return;
  (p.awards ||= []).push({ y: L.year, k, label, ...extra });
  if (p.isUser && AWARD_XP[k]) { gainXP(L, AWARD_XP[k]); addNews(L, `${label}: +${AWARD_XP[k]} XP for ${pname(p)}.`, 'user'); }
}
export const awardCount = (p, k) => (p.awards || []).filter((a) => a.k === k).length;
// how good a stat line is for a player's position (used for Pro Bowl / All-Pro / Hall of Fame)
function posScore(p, s = p.season) {
  if (!s) return 0;
  switch (p.pos) {
    case 'QB': return (s.pyd || 0) * 0.04 + (s.ptd || 0) * 4 - (s.int || 0) * 2 + (s.ryd || 0) * 0.1 + (s.rtd || 0) * 6;
    case 'RB': case 'WR': case 'TE': return fpts(s);
    case 'EDGE': return (s.sacks || 0) * 5 + (s.tkl || 0) * 0.6 + (s.dint || 0) * 6;
    case 'LB': return (s.tkl || 0) + (s.sacks || 0) * 4 + (s.dint || 0) * 6;
    default: return (s.dint || 0) * 7 + (s.tkl || 0) * 0.8 + (s.sacks || 0) * 4;
  }
}
const defScore = (s) => (s.sacks || 0) * 4 + (s.dint || 0) * 5 + (s.tkl || 0) * 0.3;
const offWeek = (p, s) => p.pos === 'QB' ? fpts(s) * 0.8 : fpts(s); // QBs score the most fantasy points, so weigh them down a bit

// Players of the Week: offense and defense, one each per conference, from this week's box scores
function playersOfWeek(L, games) {
  const lines = {};
  for (const g of games) for (const [pid, s] of Object.entries(g.box || {})) lines[pid] = s;
  const conf = (p) => L.teams.find((t) => t.id === p.team)?.conf;
  const picks = [];
  for (const c of ['AFC', 'NFC']) {
    const ps = Object.entries(lines).map(([pid, s]) => ({ p: L.players[pid], s })).filter((x) => x.p && conf(x.p) === c);
    const o = ps.filter((x) => FANTASY_POS.includes(x.p.pos)).sort((a, b) => offWeek(b.p, b.s) - offWeek(a.p, a.s))[0];
    const d = ps.filter((x) => !FANTASY_POS.includes(x.p.pos)).sort((a, b) => defScore(b.s) - defScore(a.s))[0];
    if (o) { award(L, o.p, 'pow', `${c} Offensive Player of the Week`, { w: L.week + 1 }); picks.push(o); }
    if (d && defScore(d.s) >= 4) award(L, d.p, 'pow', `${c} Defensive Player of the Week`, { w: L.week + 1 });
  }
  if (picks.length) addNews(L, `Players of the Week: ${picks.map(({ p, s }) => `${pname(p)} (${p.pos}, ${teamInfo(L, p.team).abbr}, ${fpts(s)} pts)`).join(' and ')}.`, 'award');
}

// season awards: OPOY, DPOY, All-Pro (league-wide) and Pro Bowl (per conference)
const ALL_PRO = { QB: 1, RB: 1, WR: 2, TE: 1, EDGE: 2, LB: 2, CB: 2, S: 2 };
const PRO_BOWL = { QB: 2, RB: 2, WR: 3, TE: 2, EDGE: 2, LB: 2, CB: 2, S: 2 };
function seasonAwards(L, mvp) {
  const min = Math.ceil(L.settings.seasonLen / 2);
  const pool = Object.values(L.players).filter((p) => p.team && !p.retired && p.season.gp >= min);
  const rank = (arr) => arr.sort((a, b) => posScore(b) - posScore(a) || b.rating - a.rating);
  const opoy = pool.filter((p) => FANTASY_POS.includes(p.pos) && p !== mvp).sort((a, b) => offWeek(b, b.season) - offWeek(a, a.season))[0];
  const dpoy = pool.filter((p) => !FANTASY_POS.includes(p.pos)).sort((a, b) => defScore(b.season) - defScore(a.season))[0];
  award(L, opoy, 'opoy', 'Offensive Player of the Year'); award(L, dpoy, 'dpoy', 'Defensive Player of the Year');
  const allPro = [];
  for (const [pos, n] of Object.entries(ALL_PRO)) for (const p of rank(pool.filter((x) => x.pos === pos)).slice(0, n)) { award(L, p, 'allpro', 'First-team All-Pro'); allPro.push(p); }
  let pbUser = false;
  for (const c of ['AFC', 'NFC']) for (const [pos, n] of Object.entries(PRO_BOWL))
    for (const p of rank(pool.filter((x) => x.pos === pos && L.teams.find((t) => t.id === x.team)?.conf === c)).slice(0, n)) { award(L, p, 'probowl', 'Pro Bowl'); if (p.isUser) pbUser = true; }
  const card = (p) => p && { name: fullName(p), pos: p.pos, team: p.team, isUser: !!p.isUser, pid: p.id };
  (L.history.awards ||= []).unshift({ year: L.year, opoy: card(opoy), dpoy: card(dpoy), allPro: allPro.map(card) });
  if (opoy) addNews(L, `${fullName(opoy)} (${opoy.pos}, ${teamInfo(L, opoy.team).abbr}) is Offensive Player of the Year.`, 'award');
  if (dpoy) addNews(L, `${fullName(dpoy)} (${dpoy.pos}, ${teamInfo(L, dpoy.team).abbr}) is Defensive Player of the Year.`, 'award');
  if (pbUser) addNews(L, `${fullName(L.players[L.user.pid])} is headed to the Pro Bowl.`, 'user');
}

// ---------------- Hall of Fame ----------------
// A good season at each position scores about 1. Awards add on top. Years before the league started
// (veterans created mid-career) are estimated from their rating.
const POS_NORM = { QB: 260, RB: 230, WR: 220, TE: 160, EDGE: 45, LB: 120, CB: 22, S: 22 };
const HOF_AWARD = { mvp: 6, opoy: 4, dpoy: 4, allpro: 2.5, probowl: 0.8, sb: 1.2, roty: 0.8 };
export const HOF_LINE = 14;
export function hofScore(p) {
  const seasons = [...(p.career || []), ...(p.season?.gp && !p.retired ? [p.season] : [])];
  let sc = seasons.reduce((a, c) => a + Math.min(1.8, posScore(p, c) / POS_NORM[p.pos]), 0);
  const unseen = Math.max(0, p.age - 22 - (p.career || []).length);
  if (!p.isUser) sc += unseen * clamp((p.rating - 70) / 16, 0, 1.4);
  for (const a of p.awards || []) sc += HOF_AWARD[a.k] || 0;
  return Math.round(sc * 10) / 10;
}
export function careerTotals(p) {
  const t = emptyStats();
  for (const c of [...(p.career || []), ...(p.season?.gp && !p.retired ? [p.season] : [])]) for (const k of Object.keys(t)) t[k] += c[k] || 0;
  return t;
}
function hallOfFame(L) {
  const H = (L.history.hof ||= []);
  for (const p of Object.values(L.players)) {
    if (!p.retired || p.hofDone || p.isUser) continue;
    p.hofDone = true;
    const sc = hofScore(p);
    if (sc < HOF_LINE) continue;
    const t = careerTotals(p);
    const line = p.pos === 'QB' ? `${t.pyd} pass yds, ${t.ptd} TD` : p.pos === 'RB' ? `${t.ryd} rush yds, ${t.rtd + t.rectd} TD` : ['WR', 'TE'].includes(p.pos) ? `${t.rec} rec, ${t.yds} yds, ${t.rectd} TD` : [t.sacks && `${t.sacks} sacks`, `${t.dint} INT`, t.tkl && `${t.tkl} tkl`].filter(Boolean).join(', ');
    const aw = ['mvp', 'allpro', 'probowl', 'sb'].map((k) => [k, awardCount(p, k)]).filter(([, n]) => n);
    H.unshift({ year: L.year, name: fullName(p), pos: p.pos, team: p.lastTeam, line, awards: aw.map(([k, n]) => `${n}x ${{ mvp: 'MVP', allpro: 'All-Pro', probowl: 'Pro Bowl', sb: 'SB champ' }[k]}`).join(', '), score: sc });
    addNews(L, `Hall of Fame: ${fullName(p)} (${p.pos}) is a first-ballot inductee. ${line}.`, 'award');
  }
}

// ---------------- power rankings ----------------
const powerScore = (t) => { const gp = t.w + t.l + t.t; return winPct(t) * 40 * Math.min(1, gp / 4) + (gp ? (t.pf - t.pa) / gp : 0) * 0.9 + teamOvr(t) * 0.5 + clamp(t.streak, -4, 4) * 0.8; };
function updatePower(L) {
  const ids = [...L.teams].sort((a, b) => powerScore(b) - powerScore(a)).map((t) => t.id);
  L.power = { ids, prev: L.power?.ids || null, week: L.phase === 'regular' ? L.week + 1 : 0, year: L.year };
}
// one-line take for a team in the power rankings
export function powerBlurb(L, id) {
  const t = L.teams.find((x) => x.id === id); const gp = t.w + t.l + t.t; const ti = teamInfo(L, id);
  if (!gp) return `${teamOvr(t)} OVR roster. ${t.off >= t.def + 4 ? 'The offense carries this team.' : t.def >= t.off + 4 ? 'Built on defense.' : 'Balanced on both sides.'}`;
  const diff = t.pf - t.pa; const best = Math.max(...L.teams.map((x) => x.pf - x.pa)); const worst = Math.min(...L.teams.map((x) => x.pf - x.pa));
  const star = Object.values(L.players).filter((p) => p.team === id && !p.retired && FANTASY_POS.includes(p.pos)).sort((a, b) => fpts(b.season) - fpts(a.season))[0];
  const st = star && (star.pos === 'QB' ? `${pname(star)} has ${star.season.ptd} TD passes` : star.pos === 'RB' ? `${pname(star)} has ${star.season.ryd} rushing yards` : `${pname(star)} has ${star.season.yds} receiving yards`);
  if (t.l === 0 && t.w >= 3) return `Still perfect at ${t.w}-0. ${st ? st + '.' : ''}`;
  if (t.w === 0 && t.l >= 3) return `Winless at 0-${t.l}. Already looking at draft position.`;
  if (diff === best && diff > 0) return `League-best +${diff} point differential. ${st ? st + '.' : ''}`;
  if (diff === worst && diff < 0) return `Worst point differential in the league (${diff}).`;
  if (t.streak >= 3) return `Won ${t.streak} straight. ${st ? st + '.' : ''}`;
  if (t.streak <= -3) return `Lost ${-t.streak} in a row. The ${ti.name} need answers.`;
  if (diff > 30) return `${st ? st + ', and the' : 'The'} ${ti.name} are outscoring teams by ${Math.round(diff / gp)} a game.`;
  if (diff < -30) return `Giving up ${Math.round(t.pa / gp)} points a game.`;
  return st ? `${st}. ${t.w >= t.l ? 'In the mix.' : 'Needs to string some wins together.'}` : 'Hanging around.';
}

// ---------------- background storylines (news only, no pregame card) ----------------
function backgroundStories(L) {
  const len = L.schedule.length, w = L.week; const me = L.user.teamId;
  const active = (p) => p.team && !p.retired && !p.isUser && p.id !== L.user.rival;
  const all = Object.values(L.players).filter(active);
  if (w === Math.floor(len * 0.55) - 1) wishTick(L, 'deadline', 'rumor');
  if (w === Math.floor(len * 0.55)) wishTick(L, 'deadline', 'trade');
  // trade deadline, a bit past midseason
  if (w === Math.floor(len * 0.55)) {
    const sellers = L.teams.filter((t) => winPct(t) <= 0.4).sort(() => R() - 0.5), buyers = L.teams.filter((t) => winPct(t) >= 0.6).sort(() => R() - 0.5);
    let made = 0;
    for (const sl of sellers) {
      if (made >= rint(1, 3)) break;
      const star = all.filter((p) => p.team === sl.id && p.rating >= 79 && p.pos !== 'QB' && !p.inj).sort((a, b) => b.rating - a.rating)[0];
      const by = buyers.find((b) => !b.traded); if (!star || !by) continue;
      const back = all.filter((p) => p.team === by.id && p.pos === star.pos).sort((a, b) => a.rating - b.rating)[0]; if (!back) continue;
      star.team = by.id; back.team = sl.id; by.traded = true;
      const side = ['QB', 'RB', 'WR', 'TE'].includes(star.pos) ? 'off' : 'def';
      by[side] = clamp(by[side] + 1, 60, 99); sl[side] = clamp(sl[side] - 1, 60, 99);
      addNews(L, `Trade: ${teamLabel(L, sl.id)} send ${fullName(star)} (${star.pos}, ${star.rating} OVR) to ${teamLabel(L, by.id)} for ${fullName(back)}.`, by.id === me || sl.id === me ? 'user' : 'trade');
      made++;
    }
    for (const t of L.teams) delete t.traded;
    if (made) addNews(L, 'The trade deadline has passed.', 'trade');
  }
  qbBeef(L, w === Math.floor(len * 0.55));
  // a young player breaks out
  if (R() < 0.16) {
    const p = pick(all.filter((x) => x.age <= 25 && x.rating < 84 && x.season.gp));
    if (p) { const up = rint(3, 5); p.rating += up; p.pot = Math.max(p.pot, p.rating + 2);
      addNews(L, `Breakout: ${fullName(p)} (${p.pos}, ${teamInfo(L, p.team).abbr}) is turning heads. Up to ${p.rating} OVR.`, p.team === me ? 'user' : 'buzz'); }
  }
  // suspension
  if (R() < 0.06) {
    const p = pick(all.filter((x) => x.rating >= 78 && !x.inj));
    if (p) { p.inj = rint(1, 3); p.outWhy = 'suspended'; addNews(L, `${fullName(p)} (${p.pos}, ${teamInfo(L, p.team).abbr}) is suspended ${p.inj} game${p.inj > 1 ? 's' : ''} for a violation of league policy.`, 'injury'); }
  }
  // coach on the hot seat gets fired; the new coach gives a small bump
  const cold = L.teams.filter((t) => !t.fired && t.id !== me && w >= 4 && winPct(t) <= 0.2).sort(() => R() - 0.5)[0];
  if (cold && R() < 0.35) { cold.fired = true; cold.off = clamp(cold.off + rint(0, 2), 60, 99); cold.def = clamp(cold.def + rint(0, 2), 60, 99);
    addNews(L, `${teamLabel(L, cold.id)} fire their head coach after a ${cold.w}-${cold.l}${cold.t ? '-' + cold.t : ''} start.`, 'buzz'); }
  // your locker room
  const mine = L.teams.find((t) => t.id === me);
  if (mine.streak === -3) addNews(L, `Tension in the ${teamInfo(L, me).name} locker room after three straight losses.`, 'buzz');
  if (mine.streak === 4) addNews(L, `The ${teamInfo(L, me).name} are rolling: four straight wins.`, 'buzz');
  // contract extension
  if (R() < 0.1) { const p = pick(all.filter((x) => x.rating >= 85 && x.age <= 29)); if (p) addNews(L, `${fullName(p)} signs a big extension with ${teamLabel(L, p.team)}.`, 'buzz'); }
}


// ---------------- the QB's recruit list ----------------
// Earn it (a title with your current team plus seasons there, or MVPs) and you can name players you want. The GM builds
// the deal himself: the news leaks it the week before, then the trade lands at the start of the season or at the deadline.
const WISH_POS = new Set(['RB', 'WR', 'TE', 'EDGE', 'LB', 'CB', 'S']);
const deadlineWeek = (L) => Math.floor((L.schedule?.length || L.settings.seasonLen) * 0.55);
function tenureHere(L) { let n = 0; for (const s of L.history.userSeasons) { if (s.team !== L.user.teamId) break; n++; } return n; }
export function wishInfo(L) {
  const u = L.user, ten = tenureHere(L);
  const ring = L.history.userSeasons.slice(0, ten).some((s) => s.champ);
  const mvps = L.history.userSeasons.filter((s) => s.mvp).length;
  const ringSlots = ring ? (ten >= 4 ? 3 : ten >= 3 ? 2 : ten >= 2 ? 1 : 0) : 0;
  const mvpSlots = mvps >= 3 ? 2 : mvps >= 2 ? 1 : 0;
  const total = Math.min(3, Math.max(ringSlots, mvpSlots));
  const used = (u.wishUsed || {})[u.teamId] || 0;
  const list = (u.wishes || []).filter((w) => w.team === u.teamId);
  return { total, used, left: Math.max(0, total - used), ten, ring, mvps, ringSlots, mvpSlots, list, when: wishWhen(L) };
}
function wishWhen(L) {
  if (L.phase === 'regular' && L.week <= deadlineWeek(L)) return 'deadline';
  return 'preseason';
}
// what a player is worth in a trade: rating matters most, age discounts it
export function tradeValue(p) {
  const af = p.age <= 24 ? 1.2 : p.age <= 27 ? 1 : p.age <= 29 ? 0.85 : p.age <= 31 ? 0.65 : 0.45;
  return Math.pow(Math.max(0, p.rating - 70), 1.8) * af;
}
const pickLabel = (k) => `${k.season + 1} ${k.round === 1 ? '1st' : '2nd'}-round pick`;
function pickValue(L, teamId, k) {
  const rank = [...L.teams].sort((a, b) => teamOvr(b) - teamOvr(a)).findIndex((t) => t.id === teamId) + 1; // 1 = best team = latest pick
  const v1 = k.season === L.year ? 120 + 70 * (rank - 1) / 31 : 150;
  return k.round === 1 ? v1 : v1 * 0.3;
}
// who owns a pick (picks can be traded away)
function pickOwner(L, season, round, team) { const o = (L.pickTrades || []).find((x) => x.season === season && x.round === round && x.from === team); return o ? o.to : team; }
export function requestWish(L, pid) {
  const u = L.user, info = wishInfo(L), p = L.players[pid];
  if (!info.left) return { ok: false, msg: 'No suggestions left.' };
  if (!p || p.retired || !p.team || p.isUser || p.id === u.rival) return { ok: false, msg: 'That player can\'t be traded for.' };
  if (!WISH_POS.has(p.pos)) return { ok: false, msg: 'Pick a skill player or a defender.' };
  if (p.team === u.teamId) return { ok: false, msg: 'He\'s already on your team.' };
  if ((u.wishes || []).some((w) => w.pid === pid && ['pending', 'rumor'].includes(w.status))) return { ok: false, msg: 'Already on your list.' };
  const when = wishWhen(L);
  const w = { pid, name: fullName(p), pos: p.pos, team: u.teamId, from: p.team, when, status: 'pending', year: L.year, at: L.week };
  (u.wishes ||= []).push(w); (u.wishUsed ||= {})[u.teamId] = info.used + 1;
  // the leak comes a week before the move
  if (when === 'preseason' ? L.phase === 'offseason' : L.week >= deadlineWeek(L) - 1) wishRumor(L, w);
  return { ok: true, when, w };
}
function wishRumor(L, w) {
  const p = L.players[w.pid]; if (!p || !p.team || p.team === w.team) return;
  w.status = 'rumor';
  const me = L.players[L.user.pid];
  addNews(L, `Sources: the ${teamInfo(L, w.team).name} are working the phones on ${fullName(p)} (${p.pos}, ${p.rating} OVR, ${teamInfo(L, p.team).abbr}). ${me.last} has made it clear he wants him${w.when === 'deadline' ? ' before the deadline' : ''}.`, 'user');
}
function wishTick(L, when, step) {
  for (const w of (L.user.wishes || [])) {
    if (w.when !== when || !['pending', 'rumor'].includes(w.status)) continue;
    if (w.team !== L.user.teamId) { w.status = 'cancelled'; continue; } // you moved on
    if (step === 'rumor') { if (w.status === 'pending') wishRumor(L, w); }
    else executeWish(L, w);
  }
}
function refundWish(L, w) { const u = L.user; if (u.wishUsed?.[w.team]) u.wishUsed[w.team]--; }
function executeWish(L, w) {
  const u = L.user, me = w.team, p = L.players[w.pid];
  if (!p || p.retired || !p.team) { w.status = 'failed'; w.why = 'He retired'; refundWish(L, w); return; }
  if (p.team === me) { w.status = 'done'; return; }
  syncTeamRatings(L); // settle the baseline so the trade itself moves the team ratings
  const them = p.team, T = L.teams.find((t) => t.id === them);
  const theirs = Object.values(L.players).filter((x) => x.team === them && !x.retired && !x.isUser);
  const isBest = theirs.every((x) => x === p || x.rating <= p.rating);
  const rank = [...L.teams].sort((a, b) => teamOvr(b) - teamOvr(a)).findIndex((t) => t.id === them) + 1;
  const contender = L.phase === 'regular' && L.week > 0 ? winPct(T) >= 0.6 : rank <= 6;
  const sameDiv = teamInfo(L, them).div === teamInfo(L, me).div && teamInfo(L, them).conf === teamInfo(L, me).conf;
  const failP = Math.min(0.45, 0.1 + (contender && isBest ? 0.3 : contender ? 0.1 : 0) + (sameDiv ? 0.1 : 0));
  const need = tradeValue(p) * (contender ? 1.25 : 1.1);
  // the GM's package: the man he replaces (if he's not worth more than the target), then picks, then other players
  const mine = Object.values(L.players).filter((x) => x.team === me && !x.retired && !x.isUser && x.id !== u.rival && x.pos !== 'QB');
  const give = [], picks = []; let got = 0;
  const swap = mine.filter((x) => x.pos === p.pos).sort((a, b) => a.rating - b.rating)[0];
  if (swap && tradeValue(swap) <= need * 0.8) { give.push(swap); got += tradeValue(swap); }
  const owned = [[L.year, 2], [L.year + 1, 2], [L.year, 1], [L.year + 1, 1]].map(([season, round]) => ({ season, round }))
    .filter((k) => pickOwner(L, k.season, k.round, me) === me);
  // close the gap with the smallest piece that covers it; if nothing does, add the biggest pick (players last)
  const core = mine.filter((x) => !give.includes(x)).sort((a, b) => tradeValue(b) - tradeValue(a)).slice(0, 2); // he keeps your two best players if he can
  const pool = [...owned.map((k) => ({ k, v: pickValue(L, me, k) })), ...mine.filter((x) => !give.includes(x) && !core.includes(x)).map((x) => ({ x, v: tradeValue(x) }))];
  let coreIn = false;
  while (got < need && (pool.length || !coreIn)) {
    if (!pool.length) { coreIn = true; pool.push(...core.map((x) => ({ x, v: tradeValue(x) }))); continue; }
    const gap = need - got;
    const star = (a) => a.x && a.x.rating >= 85; // good players go only once the picks are gone
    const cover = pool.filter((a) => a.v >= gap && !star(a)).sort((a, b) => (a.v * (a.x ? 1.15 : 1)) - (b.v * (b.x ? 1.15 : 1)))[0];
    const a = cover || pool.filter((a) => a.k).sort((a, b) => b.v - a.v)[0] || pool.filter((a) => !star(a)).sort((a, b) => b.v - a.v)[0] || pool.sort((a, b) => a.v - b.v)[0];
    pool.splice(pool.indexOf(a), 1); got += a.v;
    if (a.k) picks.push(a.k); else give.push(a.x);
  }
  const tm = teamInfo(L, them), mt = teamInfo(L, me);
  if (got < need) { w.status = 'failed'; w.why = 'Couldn\'t afford him'; refundWish(L, w); addNews(L, `The ${mt.name} couldn't put together enough to pry ${fullName(p)} away from ${tm.city}.`, 'user'); return; }
  if (R() < failP) {
    w.status = 'failed'; w.why = contender && isBest ? `${tm.name} won't move their best player` : 'Talks fell apart'; refundWish(L, w);
    addNews(L, `Talks between the ${mt.name} and ${tm.name} over ${fullName(p)} have fallen apart. ${contender && isBest ? `${tm.city} won't move its best player.` : 'The sides couldn\'t agree on a price.'}`, 'user');
    return;
  }
  // make the trade
  p.lastTeamBefore = them; p.team = me; p.viaTrade = { year: L.year, from: them }; p.backup = false;
  for (const x of give) { x.lastTeamBefore = me; x.team = them; x.backup = false; }
  for (const k of picks) (L.pickTrades ||= []).push({ ...k, from: me, to: them });
  // keep both rosters whole: the team that lost a starter signs a replacement; extras at a spot are released
  for (const [tid, pos] of [[them, p.pos], ...give.map((x) => [me, x.pos])]) {
    const need2 = STAR_POS.filter((x) => x === pos).length;
    const have = Object.values(L.players).filter((x) => x.team === tid && x.pos === pos && !x.retired && !x.isUser).length;
    for (let i = have; i < need2; i++) makePlayer(L, pos, tid, { age: rint(25, 30), rating: 68 + rint(0, 6) });
  }
  for (const tid of [me, them]) for (const pos of new Set(STAR_POS)) {
    const need2 = STAR_POS.filter((x) => x === pos).length;
    const room = Object.values(L.players).filter((x) => x.team === tid && x.pos === pos && !x.retired && !x.isUser && x.id !== u.rival && x !== p).sort((a, b) => a.rating - b.rating);
    while (room.length + (p.team === tid && p.pos === pos ? 1 : 0) > need2 + 1) { const cut = room.shift(); cut.team = null; cut.retired = true; }
  }
  syncTeamRatings(L);
  w.status = 'done'; w.got = [...give.map((x) => `${fullName(x)} (${x.pos})`), ...picks.map(pickLabel)];
  const big = p.rating >= 88;
  const sent = w.got.length ? w.got.join(', ').replace(/, ([^,]*)$/, ' and $1') : 'future considerations';
  addNews(L, `${big ? 'BLOCKBUSTER: ' : 'Trade: '}the ${mt.city} ${mt.name} acquire ${fullName(p)} (${p.pos}, ${p.rating} OVR) from the ${tm.name} for ${sent}.`, 'user');
  const qb = L.players[u.pid];
  take(L, big ? pick([`You give ${qb.last} a weapon like ${p.last}? Lock it in. That's a playoff team. I said what I said.`, `${qb.last} asked, and ${mt.city} delivered. That's what being THE guy gets you.`])
    : pick([`Nice little move. ${p.last} makes ${qb.last}'s life easier.`, `Not flashy, but ${p.last} fills a hole. Smart.`]));
}

// ---------------- the draft: two rounds, worst teams first ----------------
// 2027 uses the real prospect board; later years get a generated class. Rookies at the positions the sim tracks join the
// roster and push out the weakest player there; linemen get drafted too but don't join (the sim doesn't track linemen).
const TRACKED = new Set(STAR_POS);
function draftClass(L) {
  if (L.year === 2027) return DRAFT_2027.map(([rank, first, last, pos, college]) => ({ rank, first, last, pos, college }));
  const POS = ['QB', 'RB', 'WR', 'WR', 'WR', 'TE', 'EDGE', 'EDGE', 'LB', 'CB', 'CB', 'S', 'OT', 'OT', 'IOL', 'IOL', 'DT', 'DT'];
  return Array.from({ length: 76 }, (_, i) => ({ rank: i + 1, first: pick(FIRST), last: pick(LAST), pos: pick(POS), college: pick(DRAFT_SCHOOLS) }));
}
function runDraft(L) {
  const board = draftClass(L);
  const order = [...L.teams].sort((a, b) => winPct(a) - winPct(b) || (a.pf - a.pa) - (b.pf - b.pa)).map((t) => t.id);
  const champ = L.history.champions[0]?.team; if (champ) { order.splice(order.indexOf(champ), 1); order.push(champ); }
  const picks = []; const taken = new Set();
  for (let round = 1; round <= 2; round++) for (let i = 0; i < order.length; i++) {
    const tid = pickOwner(L, L.year, round, order[i]); // a traded pick is used by the team that owns it now
    // best player available, nudged toward a position the team needs (its weakest tracked starter)
    const need = STAR_POS.map((pos) => ({ pos, r: Math.min(...Object.values(L.players).filter((p) => p.team === tid && p.pos === pos && !p.retired).map((p) => p.rating), 99) })).sort((a, b) => a.r - b.r)[0]?.pos;
    const avail = board.filter((p) => !taken.has(p));
    const hsQB = round === 1 && tid === L.user.teamId && L.user.hotSeat && !L.user.hotSeat.pid ? avail.slice(0, 40).find((p) => p.pos === 'QB') : null;
    const pk = hsQB || avail.slice(0, 6).find((p) => p.pos === need && R() < 0.6) || avail[0]; if (!pk) break;
    taken.add(pk);
    const no = (round - 1) * 32 + i + 1;
    const rating = clamp(Math.round(81 - pk.rank * 0.17 + gauss() * 2.5), 62, 86);
    picks.push({ no, round, team: tid, name: `${pk.first} ${pk.last}`, pos: pk.pos, college: pk.college, rating });
    if (TRACKED.has(pk.pos)) {
      const p = makePlayer(L, pk.pos, tid, { age: 21 + rint(0, 1), rating, rookie: true, college: pk.college }); p.first = pk.first; p.last = pk.last; p.pot = clamp(rating + rint(4, 14), rating, 99); p.drafted = { year: L.year, no };
      if (hsQB === pk) { p.backup = true; L.user.hotSeat.pid = p.id; addNews(L, `The ${teamInfo(L, tid).name} draft QB ${pk.first} ${pk.last} with pick ${no}. The message to ${L.players[L.user.pid].last} is loud and clear.`, 'user'); }
      // keep rosters the same size: the weakest veteran at that spot is released
      const need2 = STAR_POS.filter((x) => x === pk.pos).length;
      const room = Object.values(L.players).filter((q) => q.team === tid && q.pos === pk.pos && !q.retired && !q.isUser && q.id !== L.user.rival).sort((a, b) => a.rating - b.rating);
      while (room.length > need2 + 1) { const cut = room.shift(); if (cut === p) continue; cut.team = null; cut.retired = true; }
    }
  }
  (L.history.drafts ||= []).unshift({ year: L.year, picks });
  for (const pk of picks.slice(0, 3)) addNews(L, `${L.year} Draft, pick ${pk.no}: the ${teamInfo(L, pk.team).name} take ${pk.name} (${pk.pos}, ${pk.college}).`, 'draft');
  for (const pk of picks.filter((x) => x.team === L.user.teamId)) addNews(L, `Your ${teamInfo(L, pk.team).name} draft ${pk.name} (${pk.pos}, ${pk.college}) with pick ${pk.no}.`, 'user');
}

// ---------------- the QB you replaced isn't happy about it ----------------
function qbBeef(L, deadline) {
  const u = L.user; if (!u.starter || !u.teamId) return;
  const vet = Object.values(L.players).filter((p) => p.team === u.teamId && p.pos === 'QB' && !p.isUser && !p.retired).sort((a, b) => b.rating - a.rating)[0];
  if (!vet || vet.rating < 72 || vet.age < 27) return; // only real veterans feud or mentor
  const B = (u.beef && u.beef.pid === vet.id && u.beef.y === L.year) ? u.beef : null;
  const me = L.players[u.pid]; const coach = coachName(L, u.teamId);
  if (B && B.mentor) {
    if (!B.film && L.week - B.w >= 3 && R() < 0.5) {
      B.film = true; gainXP(L, 40);
      addNews(L, `${fullName(vet)} has been staying late to watch film with ${me.last}. "He sees the field better every week." (+40 XP)`, 'user');
    }
    return;
  }
  if (!B) {
    if (L.week >= 2 && R() < 0.3 && R() < (vet.age >= 31 ? 0.55 : 0.3)) {
      u.beef = { pid: vet.id, y: L.year, stage: 0, w: L.week, mentor: true }; gainXP(L, 30);
      addNews(L, `${fullName(vet)} on losing the job to ${me.last}: "I've been where he is. My job now is to help him be great." The vet is taking the kid under his wing. (+30 XP)`, 'user');
      take(L, pick([`You know what I respect? ${vet.last}. Grown man, lost his job, and he's COACHING the kid up. That's a pro.`, `${vet.last} mentoring ${me.last}? I love it. That's how championship locker rooms are built.`]));
      return;
    }
    if (L.week >= 2 && R() < 0.3) {
      u.beef = { pid: vet.id, y: L.year, stage: 1, w: L.week };
      addNews(L, `${fullName(vet)} isn't hiding it: "I'm a starting quarterback in this league. Everybody knows that." He's lost the job to ${me.last}.`, 'user');
    }
    return;
  }
  if (B.stage === 1 && L.week - B.w >= 2 && R() < 0.45) {
    B.stage = 2; B.w = L.week;
    addNews(L, `${fullName(vet)} has asked the ${teamInfo(L, u.teamId).name} to trade him. ${coach}: "We'll do what's best for the team."`, 'user');
    take(L, pick([`${vet.last} wants OUT. And you know what? Let him go. It's ${me.last}'s team now.`, `A disgruntled backup QB in that locker room? That's a TIME BOMB. Trade him yesterday.`]));
    return;
  }
  if (B.stage === 2 && deadline) tradeVetQB(L, vet, 'at the deadline');
}
function tradeVetQB(L, vet, when) {
  const u = L.user;
  const dest = L.teams.filter((t) => t.id !== u.teamId).map((t) => ({ t, qb: starterQB(L, t.id, true) })).filter((x) => x.qb && x.qb.rating < vet.rating && x.qb.id !== u.rival).sort((a, b) => a.qb.rating - b.qb.rating)[0];
  if (!dest) return;
  const back = dest.qb; vet.team = dest.t.id; vet.backup = false; back.lastTeamBefore = dest.t.id; back.team = u.teamId; back.backup = true;
  if (u.beef) u.beef.stage = 3;
  addNews(L, `Trade: ${fullName(vet)} gets his wish ${when}. He's off to ${teamLabel(L, dest.t.id)}, and ${fullName(back)} comes back as the backup.`, 'trade');
}
// offseason: veterans change teams in free agency, plus a few trades
function offseasonMoves(L) {
  const u = L.user;
  const pool = Object.values(L.players).filter((p) => p.team && !p.retired && !p.isUser && p.id !== u.rival && p.age >= 26 && !(p.pos === 'QB' && p.team === u.teamId && !u.starter));
  const moved = new Set(); let fa = 0, tr = 0;
  for (let n = 0; n < 40 && fa + tr < 14; n++) {
    const a = pick(pool), b = pick(pool.filter((x) => x.pos === a.pos && x.team !== a.team));
    if (!a || !b || moved.has(a) || moved.has(b)) continue;
    if (a.pos === 'QB' && (a.team === u.teamId || b.team === u.teamId)) continue; // don't reshuffle your own QB room
    const ta = a.team, tb = b.team; a.lastTeamBefore = ta; b.lastTeamBefore = tb; a.team = tb; b.team = ta; moved.add(a); moved.add(b);
    if (R() < 0.75) { fa++; addNews(L, `Free agency: ${fullName(a)} (${a.pos}, ${a.rating} OVR) signs with ${teamLabel(L, tb)}.`, tb === u.teamId || ta === u.teamId ? 'user' : 'trade'); }
    else { tr++; addNews(L, `Trade: ${teamLabel(L, ta)} send ${fullName(a)} (${a.pos}) to ${teamLabel(L, tb)} for ${fullName(b)}.`, tb === u.teamId || ta === u.teamId ? 'user' : 'trade'); }
  }
  // the unhappy backup gets moved in the offseason if it didn't happen at the deadline
  if (u.beef && u.beef.stage === 2) { const v = L.players[u.beef.pid]; if (v && v.team === u.teamId) tradeVetQB(L, v, 'this offseason'); }
}

// ---------------- matchup storylines (get a pregame card + challenge) ----------------
function maybeMatchupStory(L) {
  if (L.phase !== 'regular' || !L.user.starter || L.stories.some((s) => s.year === L.year && s.week === L.week)) return;
  if (L.stories.filter((s) => s.year === L.year).length >= 6) return;
  const g = userGameThisWeek(L); if (!g) return;
  const me = L.user.teamId, opp = g.home === me ? g.away : g.home; const ot = L.teams.find((t) => t.id === opp), mt = L.teams.find((t) => t.id === me);
  const oi = teamInfo(L, opp); const at = g.home === me ? 'comes to town' : 'hosts you';
  const p = L.players[L.user.pid]; const put = (s) => L.stories.push({ year: L.year, week: L.week, done: false, ...s });
  const lead = L.mvpLast[0] && L.players[L.mvpLast[0]];
  if (L.week >= 3 && lead && lead.pos === 'QB' && lead.team === opp && !lead.isUser && R() < 0.8) {
    return put({ kind: 'mvpduel', title: 'MVP showdown', text: `${fullName(lead)}, the MVP favorite, ${at === 'comes to town' ? 'comes to town' : 'is waiting for you'} with the ${oi.name}. ${lead.season.ptd} TD passes so far. Time to steal some of that spotlight.`,
      challenge: { kind: 'ptd', n: 2, text: 'Throw 2+ touchdowns' }, winText: `${pname(p)} wins the QB duel with ${pname(lead)}. The MVP race just got interesting.`, loseText: `${pname(lead)} shows why he's the MVP favorite.` });
  }
  if (ot.w >= 4 && ot.l === 0 && R() < 0.85) {
    return put({ kind: 'unbeaten', title: `Undefeated ${oi.name}`, text: `The ${oi.name} are ${ot.w}-0 and everyone's waiting for someone to knock them off. Be that team.`,
      challenge: { kind: 'win', text: 'Hand them their first loss' }, winText: `${teamInfo(L, me).name} hand the ${oi.name} their first loss of the season.`, loseText: `The ${oi.name} stay perfect.` });
  }
  if (mt.w >= 4 && mt.l === 0 && teamOvr(ot) >= 85 && R() < 0.6) {
    return put({ kind: 'perfect', title: 'Stay perfect', text: `You're ${mt.w}-0. The ${oi.name} are the best team you've seen yet. Everyone says this is where the streak ends.`,
      challenge: { kind: 'win', text: 'Stay undefeated' }, winText: `Still perfect: ${teamInfo(L, me).name} move to ${mt.w + 1}-0.`, loseText: `The perfect season ends against the ${oi.name}.` });
  }
  const left = L.schedule.length - L.week;
  const sameDiv = ot.conf === mt.conf && ot.div === mt.div;
  if (sameDiv && left <= 4 && Math.abs(winPct(mt) - winPct(ot)) <= 0.15 && mt.w + ot.w > 0 && R() < 0.8) {
    return put({ kind: 'division', title: 'Division on the line', text: `You and the ${oi.name} are neck and neck in the ${mt.conf} ${mt.div}. Winner takes control of the division.`,
      challenge: { kind: 'win', text: 'Win the game' }, winText: `${teamInfo(L, me).name} take control of the ${mt.conf} ${mt.div}.`, loseText: `The ${oi.name} grab the edge in the division.` });
  }
}

// ---------------- leaders ----------------
export function leaders(L, key, pos = null, n = 10) {
  return Object.values(L.players).filter((p) => p.team && !p.retired && (!pos || pos.includes(p.pos)) && p.season[key] > 0)
    .sort((a, b) => b.season[key] - a.season[key]).slice(0, n);
}

// ---------------- saves ----------------
export const SLOTS = [1, 2, 3];
export function saveLeague(L, slot) { L.slot = slot; localStorage.setItem('qbsim_career_' + slot, JSON.stringify(L)); localStorage.setItem('qbsim_last_slot', slot); }
export function loadLeague(slot) { try { const s = localStorage.getItem('qbsim_career_' + slot); const L = s ? JSON.parse(s) : null; if (L) applyRealRosters(L); return L; } catch { return null; } }
// older careers: once, give each team's players at each spot the real NFL names, ages and ratings (stats stay)
function applyRealRosters(L) {
  if (L.realRosters) return; L.realRosters = 1;
  for (const t of L.teams) {
    const real = REAL_ROSTERS[t.id]; if (!real) continue;
    for (const pos of new Set(STAR_POS)) {
      const slots = real.filter((r) => r[0] === pos);
      const mine = Object.values(L.players).filter((p) => p.team === t.id && p.pos === pos && !p.retired && !p.isUser && p.id !== L.user.rival).sort((a, b) => b.rating - a.rating);
      slots.forEach((r, i) => { const p = mine[i]; if (!p) return; p.first = r[1]; p.last = r[2]; p.age = r[3]; p.rating = r[4]; p.pot = Math.max(p.pot || 0, r[4]); p.real = true; });
    }
  }
}
export function deleteLeague(slot) { localStorage.removeItem('qbsim_career_' + slot); }
export function slotSummary(slot) {
  const L = loadLeague(slot); if (!L) return null;
  const me = L.players[L.user.pid]; const t = L.user.teamId ? teamInfo(L, L.user.teamId) : null;
  const tm = L.user.teamId && L.teams.find((x) => x.id === L.user.teamId);
  return { name: fullName(me), team: t ? `${t.city} ${t.name}` : 'Draft day', year: L.year, phase: L.phase, week: L.week + 1, record: tm ? `${tm.w}-${tm.l}${tm.t ? '-' + tm.t : ''}` : '', level: L.user.level };
}
export const lastSlot = () => parseInt(localStorage.getItem('qbsim_last_slot') || '0') || null;
