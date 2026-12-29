// QB Snap menus (landscape): home, saves, new career, draft, season hub, news, MVP race,
// standings, leaders, my QB, history, team editor, settings, offseason.
import { TEAMS, COLLEGES, ARCHETYPES, QB_ATTRS, ATTR_MAX, CONF_NAME } from '../league/data.js';
import { stadiumFor } from '../stadiums.js';
import * as LG from '../league/league.js';
import { logoImgHTML } from '../logos.js';
const root = document.getElementById('menu');
const BUILD = '12-29 recruit list'; // shown on the home screen so you can tell your phone has the latest code
import { initAudio, sfx, soundEnabled, setSound, musicEnabled, setMusic } from '../audio.js';

// audio unlocks on the first touch; every menu button clicks
root.addEventListener('pointerdown', () => initAudio(), { capture: true });
root.addEventListener('click', (e) => {
  const b = e.target.closest('button, .click'); if (!b) return;
  sfx.click(b.classList.contains('gold') || b.classList.contains('m-card') ? 'confirm' : b.classList.contains('m-back') ? 'back' : 'tap');
}, { capture: true });

let L = null, slot = null;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
function toast(msg) { const t = el(`<div class="toast">${esc(msg)}</div>`); document.body.appendChild(t); setTimeout(() => t.remove(), 2400); }
function save() { if (L && slot) LG.saveLeague(L, slot); }

function badge(id, size = '') {
  const t = LG.teamInfo(L, id);
  return logoImgHTML({ ...t, id }, size);
}
const rateCls = (v) => v >= 85 ? 'hi' : v >= 75 ? 'mid' : 'lo';
function ratings(t) {
  const o = LG.teamOvr(t);
  return `<span class="rate"><span>OFF <b class="${rateCls(t.off)}">${t.off}</b></span><span>DEF <b class="${rateCls(t.def)}">${t.def}</b></span><span>OVR <b class="${rateCls(o)}">${o}</b></span></span>`;
}
const rec = (t) => `${t.w}-${t.l}${t.t ? '-' + t.t : ''}`;
function screen(html, cls = '') { root.innerHTML = ''; const s = el(`<div class="m-screen ${cls}">${html}</div>`); root.appendChild(s); return s; }
const on = (s, sel, fn) => s.querySelectorAll(sel).forEach((b) => b.addEventListener('click', (e) => fn(b, e)));
const header = (title, back) => `<div class="m-row" style="margin-bottom:10px"><button class="m-back" data-back="${back}">‹</button><h2 class="m-h" style="margin:0">${title}</h2></div>`;
function wireBack(s) { on(s, '[data-back]', (b) => go(b.dataset.back)); }

// ---------------- router ----------------
const SCREENS = {};
function go(name, arg) { (SCREENS[name] || SCREENS.home)(arg); }

// ---------------- home ----------------
SCREENS.home = () => {
  const last = LG.lastSlot(); const sum = last && LG.slotSummary(last);
  const s = screen(`
    <div class="stripes"></div>
    <div class="hero">
      <h1 class="m-title">QB <span>SNAP</span></h1>
      <div class="m-muted m-small" style="position:absolute;left:max(14px,env(safe-area-inset-left));bottom:max(8px,env(safe-area-inset-bottom))">build ${BUILD}</div>
      <div class="m-muted" style="font-size:16px;max-width:360px">Read the defense from the pocket. Build a career. Chase the MVP.</div>
    </div>
    <div class="menu">
      ${sum ? `<button class="m-btn gold" data-go="continue">Continue career<small>${esc(sum.name)} · ${esc(sum.team)} · ${sum.year}${sum.record ? ' · ' + sum.record : ''}</small></button>` : ''}
      <button class="m-btn ${sum ? '' : 'gold'}" data-go="newCareer">New career<small>Pick a style and a college, then get drafted</small></button>
      <button class="m-btn" data-go="slots">Load career</button>
      <button class="m-btn" data-go="quick">Quick play<small>Jump into a game</small></button>
      <div class="m-row"><button class="m-btn" style="flex:1" data-go="editor">Team editor</button><button class="m-btn" style="flex:1" data-go="settings">Settings</button></div>
    </div>`, 'home');
  on(s, '[data-go]', (b) => {
    const g = b.dataset.go;
    if (g === 'continue') { L = LG.loadLeague(last); slot = last; go(L.phase === 'draft' ? 'draft' : 'hub'); }
    else if (g === 'quick') quickPlay();
    else go(g);
  });
};

// ---------------- save slots ----------------
SCREENS.slots = (mode = 'load') => {
  const s = screen(`${header(mode === 'new' ? 'Choose a save slot' : 'Load career', mode === 'new' ? 'newCareer' : 'home')}
    <div class="m-grid m-grow" style="grid-template-columns:repeat(3,1fr)">
      ${LG.SLOTS.map((n) => { const x = LG.slotSummary(n); return `<div class="m-card" style="display:flex;flex-direction:column;gap:8px">
        <h3 class="m-h3">Slot ${n}</h3>
        ${x ? `<div style="font-size:18px;font-weight:900">${esc(x.name)}</div><div class="m-muted">${esc(x.team)}</div><div class="m-small m-muted">${x.year} · ${x.phase === 'regular' ? 'Week ' + x.week : x.phase} ${x.record ? '· ' + x.record : ''} · Lv ${x.level}</div>` : '<div class="m-muted" style="flex:1">Empty</div>'}
        <div style="margin-top:auto;display:flex;gap:6px">
          ${mode === 'new' ? `<button class="m-btn gold center" style="flex:1" data-use="${n}">${x ? 'Overwrite' : 'Use slot'}</button>`
            : x ? `<button class="m-btn gold center" style="flex:1" data-load="${n}">Load</button><button class="m-btn red center" data-del="${n}">✕</button>` : ''}
        </div></div>`; }).join('')}
    </div>`);
  wireBack(s);
  on(s, '[data-load]', (b) => { slot = +b.dataset.load; L = LG.loadLeague(slot); localStorage.setItem('qbsim_last_slot', slot); go(L.phase === 'draft' ? 'draft' : 'hub'); });
  on(s, '[data-del]', (b) => { if (confirm('Delete this career? This cannot be undone.')) { LG.deleteLeague(+b.dataset.del); go('slots'); } });
  on(s, '[data-use]', (b) => { if (b.textContent === 'Overwrite' && !confirm('Overwrite this save?')) return; slot = +b.dataset.use; createCareer(); });
};

// ---------------- new career wizard ----------------
const NC = { step: 0, first: '', last: '', archetype: 'gunslinger', college: 'OSU', seasonLen: 17, qLen: 3, difficulty: 'pro', draftMode: 'top3' };
SCREENS.newCareer = () => {
  const steps = ['Your QB', 'Play style', 'College', 'League setup'];
  const s = screen(`${header('New career', 'home')}
    <div class="m-row m-small" style="margin:-4px 0 8px 50px;gap:14px">${steps.map((t, i) => `<span style="font-weight:800;${i === NC.step ? 'color:#ffcf3d' : 'opacity:.45'}">${i + 1}. ${t}</span>`).join('')}</div>
    <div class="m-grow m-scroll" id="ncBody" style="display:flex;flex-direction:column;padding:4px"></div>
    <div class="m-row" style="justify-content:flex-end;margin-top:8px">
      ${NC.step > 0 ? '<button class="m-btn" id="ncPrev">Back</button>' : ''}
      <button class="m-btn gold" id="ncNext">${NC.step === 3 ? 'Enter the draft' : 'Next'}</button>
    </div>`);
  wireBack(s);
  const body = s.querySelector('#ncBody');
  if (NC.step === 0) {
    body.innerHTML = `<div class="m-row" style="gap:16px;max-width:620px">
      <div style="flex:1"><h3 class="m-h3">First name</h3><input class="m-input" id="f" maxlength="14" value="${esc(NC.first)}" placeholder="First"></div>
      <div style="flex:1"><h3 class="m-h3">Last name</h3><input class="m-input" id="l" maxlength="16" value="${esc(NC.last)}" placeholder="Last"></div></div>
      <p class="m-muted" style="max-width:560px">This is your quarterback for the whole career. Everyone else in the league gets a generated name. You can rename any team or player later in the Team Editor.</p>`;
  } else if (NC.step === 1) {
    body.innerHTML = `<div class="m-grid" style="grid-template-columns:repeat(3,1fr);margin:auto 0;gap:14px">${ARCHETYPES.map((a) => `
      <div class="m-card click ${NC.archetype === a.id ? 'sel' : ''}" data-arch="${a.id}">
        <div style="font-size:20px;font-weight:900;margin-bottom:4px">${a.name}</div>
        <div class="m-muted m-small" style="min-height:44px">${a.blurb}</div>
        <div style="margin-top:8px">${Object.entries(a.bonus).map(([k, v]) => `<span class="m-tag blue" style="margin-right:4px">+${v} ${QB_ATTRS.find((x) => x.id === k).name}</span>`).join('')}</div>
      </div>`).join('')}</div>`;
    on(body, '[data-arch]', (b) => { NC.archetype = b.dataset.arch; go('newCareer'); });
  } else if (NC.step === 2) {
    body.innerHTML = `<div class="m-grid" style="grid-template-columns:repeat(5,1fr)">${COLLEGES.map((c) => `
      <div class="m-card click ${NC.college === c.id ? 'sel' : ''}" data-col="${c.id}" style="padding:10px">
        <div style="font-size:15px;font-weight:900">${c.name}</div>
        <div class="m-small m-muted">${c.tier}</div>
        <div class="pips" style="margin-top:6px">${[1, 2, 3, 4].map((i) => `<i class="${i <= c.stock ? 'on' : ''}"></i>`).join('')}</div>
      </div>`).join('')}</div>
      <p class="m-muted m-small" style="margin-top:10px">Draft stock: bigger programs get you picked earlier, usually by a weaker team where you start right away. Smaller schools mean a later pick, often a good team where you start as the backup and have to earn the job.</p>`;
    on(body, '[data-col]', (b) => { NC.college = b.dataset.col; go('newCareer'); });
  } else {
    const seg = (key, opts) => `<div class="seg2">${opts.map(([v, t]) => `<button data-k="${key}" data-v="${v}" class="${String(NC[key]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    body.innerHTML = `<div class="m-grid" style="grid-template-columns:1fr 1fr;gap:14px">
      <div><h3 class="m-h3">Season length</h3>${seg('seasonLen', [[10, '10 games'], [17, '17 games']])}</div>
      <div><h3 class="m-h3">Quarter length</h3>${seg('qLen', [[2, '2 min'], [3, '3 min'], [4, '4 min'], [5, '5 min']])}</div>
      <div><h3 class="m-h3">Difficulty</h3>${seg('difficulty', [['rookie', 'Rookie'], ['pro', 'Pro'], ['allpro', 'All-Pro'], ['legend', 'Legend']])}</div>
      <div><h3 class="m-h3">Draft</h3>${seg('draftMode', [['choose', 'Choose any team'], ['top3', 'Pick from top 3'], ['random', 'Random']])}</div>
    </div>
    <p class="m-muted m-small" style="margin-top:12px">Longer quarters mean more drives per game. You can't refuse your draft pick, but you can request a trade in the offseason.</p>`;
    on(body, '[data-k]', (b) => { NC[b.dataset.k] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; go('newCareer'); });
  }
  s.querySelector('#ncPrev')?.addEventListener('click', () => { NC.step--; go('newCareer'); });
  s.querySelector('#ncNext').addEventListener('click', () => {
    if (NC.step === 0) {
      NC.first = s.querySelector('#f').value.trim(); NC.last = s.querySelector('#l').value.trim();
      if (!NC.first || !NC.last) return toast('Enter a first and last name');
    }
    if (NC.step < 3) { NC.step++; go('newCareer'); return; }
    go('slots', 'new');
  });
};
function createCareer() {
  L = LG.newLeague({ qbFirst: NC.first, qbLast: NC.last, archetype: NC.archetype, college: NC.college, seasonLen: NC.seasonLen, qLen: NC.qLen, difficulty: NC.difficulty, draftMode: NC.draftMode });
  NC.step = 0; save(); go('draft');
}

// ---------------- draft ----------------
SCREENS.draft = () => {
  const opts = LG.draftOptions(L); save();
  const order = L.draftOrder; const me = L.players[L.user.pid];
  const col = COLLEGES.find((c) => c.id === L.user.college);
  const firstPick = Math.min(...opts.map((o) => o.pick));
  const mode = L.settings.draftMode;
  const s = screen(`
    <div class="m-row" style="margin-bottom:8px"><div><h3 class="m-h3" style="margin:0">Draft day ${L.year}</h3><h2 class="m-h" style="margin:0">${esc(LG.fullName(me))} <span class="m-muted" style="font-size:15px">QB · ${col.name}</span></h2></div>
      <div style="margin-left:auto" class="m-muted m-small">Projected: picks ${LG.projectedPick(L).join('–')}</div></div>
    <div class="ticker" style="margin-bottom:10px">${order.slice(0, Math.min(firstPick - 1, 8)).map((id, i) => `<div class="pickcard pop" style="animation-delay:${i * 0.08}s"><b>PICK ${i + 1}</b>${badge(id, 'sm')}<div style="margin-top:3px">${esc(LG.teamInfo(L, id).abbr)}</div></div>`).join('')}
      ${firstPick > 9 ? `<div class="pickcard"><b>…</b><div style="padding-top:8px">${firstPick - 9} more</div></div>` : ''}</div>
    <div class="m-muted" style="margin-bottom:8px">${mode === 'choose' ? 'Choose the team you want to play for. Starter = you play week 1. Backup = you wait for your moment.' : mode === 'top3' ? 'These three teams are ready to take you. Starter = you play week 1. Backup = you wait for your moment.' : 'You\'re on the clock…'}</div>
    <div class="m-grow m-scroll"><div class="m-grid" style="grid-template-columns:repeat(${mode === 'choose' ? 4 : 3},1fr)">
      ${opts.map((o) => { const t = L.teams.find((x) => x.id === o.id); const ti = LG.teamInfo(L, o.id); return `
        <div class="m-card click" data-team="${o.id}" data-pick="${o.pick}" style="display:flex;gap:10px;align-items:center">
          ${badge(o.id, mode === 'choose' ? '' : 'lg')}
          <div style="min-width:0"><div class="m-small m-muted">Pick ${o.pick} ${roleTag(o.id)}</div><div style="font-weight:900;font-size:${mode === 'choose' ? 13 : 17}px">${esc(ti.city)} ${esc(ti.name)}</div>${ratings(t)}${mode === 'choose' ? '' : `<div class="m-small m-muted" style="margin-top:4px">${esc(LG.depthChart(L, o.id).why)}</div>`}</div>
        </div>`; }).join('')}
    </div></div>`);
  on(s, '[data-team]', (b) => go('contract', { team: b.dataset.team, pick: +b.dataset.pick, draft: true }));
  if (mode === 'random') setTimeout(() => s.querySelector('[data-team]')?.classList.add('sel'), 600);
};
function roleTag(id) {
  return LG.depthChart(L, id).starter ? '<span class="m-tag green">Starter</span>' : '<span class="m-tag">Backup</span>';
}
SCREENS.contract = ({ team, pick, draft, kind }) => {
  const ti = LG.teamInfo(L, team); const t = L.teams.find((x) => x.id === team);
  const s = screen(`
    <div class="m-grow" style="display:flex;align-items:center;justify-content:center;gap:28px">
      <div class="pop" style="text-align:center">${badge(team, 'lg')}<div style="font-size:26px;font-weight:900;margin-top:8px">${esc(ti.city)} ${esc(ti.name)}</div>
        ${draft ? `<div class="m-muted">select ${esc(LG.fullName(L.players[L.user.pid]))} with pick No. ${pick}</div>` : `<div class="m-muted">${kind === 'resign' ? 'want to keep you' : 'want you as their quarterback'}</div>`}
        <div style="margin-top:8px">${ratings(t)}</div>
        ${draft ? (() => { const d = LG.depthChart(L, team); return `<div style="margin-top:8px">${roleTag(team)} <span class="m-small m-muted">${esc(d.why)}${d.starter ? '' : '. A story moment will be your shot.'}</span></div>`; })() : ''}</div>
      <div class="m-card" style="width:300px">
        <h3 class="m-h3">Contract length</h3>
        <p class="m-small m-muted" style="margin-top:0">${draft ? 'You can\'t refuse the pick, but you choose the length.' : 'Pick a deal length.'} Money only matters if you want to be traded.</p>
        <div class="m-row"><button class="m-btn gold center" style="flex:1" data-y="2">2 years</button><button class="m-btn gold center" style="flex:1" data-y="3">3 years</button></div>
        ${draft ? '' : `<button class="m-btn center" style="width:100%;margin-top:8px" data-cancel>Back</button>`}
      </div>
    </div>`);
  on(s, '[data-cancel]', () => go('offseason'));
  on(s, '[data-y]', (b) => {
    const y = +b.dataset.y;
    if (draft) { LG.signWithTeam(L, team, y, pick); LG.createRival(L, pick); LG.startSeason(L); save(); go('hub', { welcome: true }); }
    else if (kind === 'resign') { LG.resign(L, y); finishOffseason(); }
    else { LG.changeTeam(L, team, y); finishOffseason(); }
  });
};

// ---------------- season hub ----------------
const NAV = [['week', 'This week'], ['team', 'Team'], ['schedule', 'Schedule'], ['standings', 'Standings'], ['power', 'Power rankings'], ['leaders', 'Leaders'], ['mvp', 'MVP race'], ['news', 'News'], ['qb', 'My QB'], ['history', 'History'], ['hubsettings', 'Settings']];
let hubTab = 'week';
SCREENS.hub = (arg = {}) => {
  if (arg.tab) hubTab = arg.tab;
  if (L.phase === 'offseason' && hubTab === 'week') return go('offseason');
  const me = L.players[L.user.pid]; const team = L.teams.find((t) => t.id === L.user.teamId); const ti = LG.teamInfo(L, team.id);
  const need = LG.xpForLevel(L.user.level);
  const s = screen(`
    <nav>
      <div class="navhead">${badge(team.id)}<div style="min-width:0"><div style="font-weight:900;font-size:13px;line-height:1.1">${esc(ti.name)}</div><div class="m-small m-muted">${rec(team)}</div></div></div>
      ${NAV.map(([k, t]) => `<button data-tab="${k}" class="${hubTab === k ? 'on' : ''}">${t}${k === 'qb' && L.user.points ? ` <span class="m-tag gold">${L.user.points}</span>` : ''}</button>`).join('')}
      <button data-quit style="margin-top:auto;opacity:.7;min-height:30px">Save &amp; quit</button>
    </nav>
    <main>
      <div class="topbar">
        <div><div style="font-weight:900;font-size:17px">${esc(LG.fullName(me))} <span class="m-muted" style="font-size:13px">QB · ${LG.userRating(L)} OVR</span></div>
          <div class="m-small m-muted">${L.year} · ${L.phase === 'regular' ? `Week ${L.week + 1} of ${L.schedule.length}` : L.phase === 'playoffs' ? L.playoffs.roundName : 'Offseason'} · ${L.user.starter ? 'Starter' : 'Backup'} · ${L.user.contract.years} yr${L.user.contract.years === 1 ? '' : 's'} left</div></div>
        <div style="margin-left:auto" class="xp"><div class="m-small m-muted" style="display:flex;justify-content:space-between"><span>Level ${L.user.level}</span><span>${L.user.xp}/${need} XP</span></div><div class="bar"><i style="width:${(L.user.xp / need) * 100}%"></i></div></div>
      </div>
      <div class="m-grow m-scroll" id="tab"></div>
    </main>`, 'hub');
  on(s, '[data-tab]', (b) => { hubTab = b.dataset.tab; go('hub'); });
  on(s, '[data-quit]', () => { save(); L = null; go('home'); });
  TABS[hubTab](s.querySelector('#tab'), arg);
};

const TABS = {};
TABS.week = (box, arg) => {
  const g = LG.userGameThisWeek(L);
  const plays = LG.userPlaysThisWeek(L);
  const story = LG.currentStory(L);
  const me = L.user.teamId;
  if (!g) {
    box.innerHTML = `<div class="m-card"><h2 class="m-h">${L.playoffs ? L.playoffs.roundName : ''}</h2>
      <p class="m-muted">${L.phase === 'playoffs' ? (Object.values(L.playoffs.alive).flat().includes(me) ? 'Bye week. You advance automatically.' : 'Your season is over. Watch the rest of the playoffs.') : ''}</p>
      <button class="m-btn gold" id="simWeek">${L.phase === 'playoffs' ? 'Sim ' + L.playoffs.roundName : 'Sim week'}</button></div>${weekResultsHTML()}`;
    box.querySelector('#simWeek').onclick = () => { LG.simRestOfWeek(L); save(); go('hub', { tab: 'week' }); };
    return;
  }
  const opp = g.home === me ? g.away : g.home; const ot = L.teams.find((t) => t.id === opp); const oi = LG.teamInfo(L, opp);
  const myT = L.teams.find((t) => t.id === me);
  box.innerHTML = `
    ${arg.welcome ? `<div class="m-card pop" style="margin-bottom:10px;border-color:#ffcf3d"><b>Welcome to ${esc(LG.teamLabel(L, me))}.</b> <span class="m-muted">${L.user.starter ? 'You\'re the starter from day one.' : 'You start as the backup. Be ready when your moment comes.'}${L.user.rival ? ` Your rival ${esc(LG.fullName(L.players[L.user.rival]))} landed in your division with the ${esc(LG.teamInfo(L, L.players[L.user.rival].team).name)}.` : ''}</span></div>` : ''}
    <div class="m-grid" style="grid-template-columns:1.3fr 1fr;align-items:start">
      <div class="m-card">
        <h3 class="m-h3">${L.phase === 'playoffs' ? L.playoffs.roundName : `Week ${L.week + 1}`} · ${g.home === me ? 'Home' : 'Away'}</h3>
        <div class="m-row" style="gap:14px;margin:6px 0 10px">
          <div style="text-align:center">${badge(me, 'lg')}<div class="m-small" style="margin-top:4px">${rec(myT)}</div></div>
          <div style="font-size:20px;font-weight:900;opacity:.5">${g.home === me ? 'VS' : 'AT'}</div>
          <div style="text-align:center">${badge(opp, 'lg')}<div class="m-small" style="margin-top:4px">${rec(ot)}</div></div>
          <div style="min-width:0"><div style="font-size:18px;font-weight:900">${esc(oi.city)} ${esc(oi.name)}</div>${ratings(ot)}
            <div class="m-small m-muted" style="margin-top:4px">${weatherLabel(g)}</div></div>
        </div>
        <div class="m-row">
          ${plays ? (halftimeSave() ? `<button class="m-btn gold" id="play" style="flex:1">Resume at halftime<small>Second half, ${halftimeSave().my}-${halftimeSave().opp}</small></button>` : `<button class="m-btn gold" id="play" style="flex:1">${story?.start ? 'Go in' : 'Play game'}<small>${story?.start ? story.start.label + ', ' + story.start.myScore + '-' + story.start.oppScore : `${L.settings.qLen}-min quarters`}</small></button>`) : ''}
          <button class="m-btn" id="sim" style="flex:1">${plays ? 'Sim game' : 'Sim week'}<small>${plays ? 'No XP for simmed games' : 'You\'re the backup this week'}</small></button>
        </div>
      </div>
      <div>
        ${story ? `<div class="m-card" style="border-color:#ffcf3d;margin-bottom:10px"><span class="m-tag gold">Story</span><div style="font-weight:900;font-size:16px;margin:6px 0 4px">${esc(story.title)}</div><div class="m-small" style="line-height:1.4">${esc(story.text)}</div><div class="m-small" style="margin-top:8px"><b>Challenge:</b> ${esc(story.challenge.text)} <span class="m-muted">(+40 XP)</span></div></div>` : ''}
        ${(() => { const t = L.news.find((n) => n.kind === 'take' && n.year === L.year); return t ? `<div class="m-card" style="margin-bottom:10px;border-color:#ff7a3d"><span class="m-tag hot">Hot Take Tonight</span><div class="m-small" style="margin-top:6px;line-height:1.4;font-weight:700">${esc(t.text)}</div></div>` : ''; })()}
        <div class="m-card"><h3 class="m-h3">Latest news</h3>${L.news.filter((n) => n.kind !== 'take').slice(0, 3).map(newsRow).join('')}</div>
      </div>
    </div>
    ${weekResultsHTML()}`;
  box.querySelector('#play')?.addEventListener('click', () => playUserGame());
  box.querySelector('#sim').onclick = () => { LG.simRestOfWeek(L); save(); go('hub', { tab: 'week' }); };
};
function weatherLabel(g) {
  const wx = LG.weatherFor(L, g);
  if (wx === 'snow') return '<b style="color:#cfe3ff">❄ Snow game</b> · slow footing, wobbly throws';
  if (wx === 'rain') return '<b style="color:#9cc3e6">🌧 Rain</b> · slick ball, more drops';
  return ['dome', 'oculus', 'canopy'].includes(stadiumFor(g.home).roof) ? 'Indoors' : 'Clear skies';
}
function weekResultsHTML() {
  const wk = L.phase === 'regular' ? L.schedule[L.week - 1] : L.playoffs?.results?.length ? null : L.schedule[L.schedule.length - 1];
  if (!wk) return '';
  return `<div class="m-card" style="margin-top:10px"><h3 class="m-h3">Last week's scores <span class="m-muted" style="text-transform:none;letter-spacing:0">· tap a game for the box score</span></h3><div class="m-grid" style="grid-template-columns:repeat(4,1fr);gap:6px">
    ${wk.filter((g) => g.result).map((g) => `<div class="m-small click" data-box="r:${L.schedule.indexOf(wk)}:${wk.indexOf(g)}" style="display:flex;gap:6px;align-items:center;${g.home === L.user.teamId || g.away === L.user.teamId ? 'color:#ffcf3d;font-weight:800' : ''}">${esc(LG.teamInfo(L, g.away).abbr)} ${g.result.as} <span class="m-muted">@</span> ${esc(LG.teamInfo(L, g.home).abbr)} ${g.result.hs}</div>`).join('')}
  </div></div>`;
}
const newsRow = (n) => `<div class="news"><div class="when">${typeof n.week === 'number' ? 'Wk ' + n.week : esc(n.week)}</div><div>${n.kind === 'story' ? '<span class="m-tag gold">Story</span> ' : n.kind === 'injury' ? '<span class="m-tag red">Injury</span> ' : n.kind === 'mvp' ? '<span class="m-tag blue">MVP</span> ' : n.kind === 'user' ? '<span class="m-tag green">You</span> ' : n.kind === 'take' ? '<span class="m-tag hot">Hot take</span> ' : n.kind === 'team' ? '<span class="m-tag green">Your team</span> ' : n.kind === 'award' ? '<span class="m-tag gold">Award</span> ' : n.kind === 'trade' ? '<span class="m-tag blue">Trade</span> ' : n.kind === 'buzz' ? '<span class="m-tag">Buzz</span> ' : ''}${esc(n.text)}</div></div>`;

TABS.schedule = (box) => {
  const me = L.user.teamId;
  box.innerHTML = `<div class="m-card"><table class="m-tbl"><tr><th>Wk</th><th>Opponent</th><th>Result</th><th></th></tr>
    ${L.schedule.map((wk, i) => { const g = wk.find((x) => x.home === me || x.away === me); if (!g) return ''; const opp = g.home === me ? g.away : g.home; const r = g.result;
      const mine = r ? (g.home === me ? r.hs : r.as) : null, theirs = r ? (g.home === me ? r.as : r.hs) : null;
      const st = L.stories.find((x) => x.year === L.year && x.week === i);
      return `<tr class="${i === L.week && L.phase === 'regular' ? 'me' : ''} ${r ? 'click' : ''}" data-box="${r ? `r:${i}:${wk.indexOf(g)}` : ''}"><td>${i + 1}</td><td><span class="m-row" style="gap:6px">${g.home === me ? 'vs' : '@'} ${badge(opp, 'sm')} ${esc(LG.teamLabel(L, opp))}</span></td>
        <td>${r ? `<b style="color:${mine > theirs ? '#2fbf71' : mine < theirs ? '#e2554a' : '#fff'}">${mine > theirs ? 'W' : mine < theirs ? 'L' : 'T'}</b> ${mine}-${theirs}` : '<span class="m-muted">—</span>'}</td>
        <td>${st ? `<span class="m-tag gold">${esc(st.title)}</span>` : ''}${r ? ' <span class="m-small m-muted">Box score ›</span>' : ''}</td></tr>`; }).join('')}
  </table></div>`;
};
let standView = 'divs';
function playoffPictureHTML() {
  const me = L.user.teamId;
  const CL = { z: ['z', 'Clinched No. 1 seed'], y: ['y', 'Clinched division'], x: ['x', 'Clinched playoff spot'], e: ['e', 'Eliminated'] };
  const gbTxt = (g) => g <= 0 ? '—' : (g % 1 ? g.toFixed(1) : g) + ' GB';
  const line = (r, right) => { const t = L.teams.find((x) => x.id === r.id); const out = L.playoffs && L.playoffs.alive && !Object.values(L.playoffs.alive).flat().includes(r.id) && L.phase !== 'regular';
    return `<div class="pr ${r.id === me ? 'me' : ''}" style="${out ? 'opacity:.45' : ''}"><span class="rk">${r.seed ?? ''}</span>${badge(r.id, 'sm')}<div style="flex:1;min-width:0"><b>${esc(LG.teamInfo(L, r.id).name)}</b>${r.status ? ` <span class="clin ${r.status}" title="${CL[r.status][1]}">${CL[r.status][0]}</span>` : ''}
      <div class="m-small m-muted">${right}</div></div><b class="num">${rec(t)}</b></div>`; };
  const conf = (c) => {
    const P = LG.playoffPicture(L, c);
    const ab = (id) => esc(LG.teamInfo(L, id).abbr);
    const s = P.seeded.map((r) => r.id);
    const hunt = P.hunt.filter((r) => r.status !== 'e').slice(0, 4);
    if (!hunt.some((r) => r.id === me)) { const mine = P.hunt.find((r) => r.id === me); if (mine) hunt.push(mine); }
    return `<div class="m-card" style="padding:10px"><h3 class="m-h3">${CONF_NAME[c]}</h3>
      ${P.seeded.map((r) => line(r, r.seed === 1 ? `${r.div} leader · first-round bye` : r.divWin ? `${r.div} leader` : 'Wild card')).join('')}
      ${L.phase === 'regular' ? `<div class="m-small m-muted" style="margin:10px 2px 4px;font-weight:800;letter-spacing:.08em">IN THE HUNT</div>
      ${hunt.map((r) => line(r, gbTxt(r.gb) + (r.status === 'e' ? '' : ''))).join('') || '<p class="m-small m-muted">Nobody close.</p>'}
      <div class="m-small m-muted" style="margin-top:8px">Wild Card if it ended today: <b>${ab(s[6])} @ ${ab(s[1])}</b> · <b>${ab(s[5])} @ ${ab(s[2])}</b> · <b>${ab(s[4])} @ ${ab(s[3])}</b></div>` : ''}
    </div>`;
  };
  const P0 = LG.playoffPicture(L, 'AFC');
  const head = L.phase === 'regular' ? `If the season ended today · ${P0.left} week${P0.left === 1 ? '' : 's'} left` : 'Final seeds';
  return `<div class="m-small m-muted" style="margin:0 2px 8px">${head} · <span class="clin z">z</span> No. 1 seed <span class="clin y">y</span> division <span class="clin x">x</span> playoff spot <span class="clin e">e</span> eliminated</div>
    <div class="m-grid" style="grid-template-columns:1fr 1fr;align-items:start">${conf('AFC')}${conf('NFC')}</div>`;
}
TABS.standings = (box) => {
  const st = LG.standings(L);
  const toggle = `<div class="seg2" style="margin-bottom:10px;max-width:340px"><button data-sv="divs" class="${standView === 'divs' ? 'on' : ''}">Divisions</button><button data-sv="pic" class="${standView === 'pic' ? 'on' : ''}">Playoff picture</button></div>`;
  const wire = () => box.querySelectorAll('[data-sv]').forEach((b) => b.onclick = () => { standView = b.dataset.sv; TABS.standings(box); });
  if (standView === 'pic') { box.innerHTML = toggle + playoffPictureHTML(); wire(); return; }
  const div = (key) => `<div class="m-card" style="padding:8px"><h3 class="m-h3">${CONF_NAME[key.split(' ')[0]]} ${key.split(' ')[1]}</h3><table class="m-tbl"><tr><th>Team</th><th class="num">W-L</th><th class="num">PF</th><th class="num">PA</th><th class="num">OVR</th></tr>
    ${st[key].map((t) => `<tr class="${t.id === L.user.teamId ? 'me' : ''}"><td><span class="m-row" style="gap:6px">${badge(t.id, 'sm')}${esc(LG.teamInfo(L, t.id).name)}</span></td><td class="num">${rec(t)}</td><td class="num">${t.pf}</td><td class="num">${t.pa}</td><td class="num">${LG.teamOvr(t)}</td></tr>`).join('')}</table></div>`;
  let bracket = '';
  if (L.playoffs) {
    bracket = `<div class="m-card" style="margin-bottom:10px"><h3 class="m-h3">Playoffs · ${L.phase === 'offseason' ? 'Final' : L.playoffs.roundName}</h3>
      <div class="m-grid" style="grid-template-columns:1fr 1fr">${['AFC', 'NFC'].map((c) => `<div><div class="m-small m-muted" style="margin-bottom:4px">${CONF_NAME[c]} seeds</div>${L.playoffs.seeds[c].map((id, i) => `<div class="m-small" style="display:flex;gap:6px;align-items:center;margin-bottom:3px;${L.playoffs.alive[c].includes(id) ? '' : 'opacity:.4;text-decoration:line-through'}">${i + 1}. ${badge(id, 'sm')} ${esc(LG.teamLabel(L, id))}</div>`).join('')}</div>`).join('')}</div>
      ${L.playoffs.results.length ? `<div class="m-small" style="margin-top:8px">${L.playoffs.results.map((g) => `<div>${g.round}: <b>${esc(LG.teamInfo(L, g.winner).abbr)}</b> over ${esc(LG.teamInfo(L, g.winner === g.home ? g.away : g.home).abbr)} ${Math.max(g.result.hs, g.result.as)}-${Math.min(g.result.hs, g.result.as)}</div>`).join('')}</div>` : ''}</div>`;
  }
  box.innerHTML = toggle + bracket + `<div class="m-grid" style="grid-template-columns:1fr 1fr">${Object.keys(st).map(div).join('')}</div>`;
  wire();
};
// ---------------- shared bits: stat lines, player links, pop-up pages ----------------
const lineFor = (pos, s) => pos === 'QB' ? `${s.cmp || 0}/${s.att || 0} · ${s.pyd || 0} yds · ${s.ptd || 0} TD · ${s.int || 0} INT${s.ryd ? ` · ${s.ryd} rush` : ''}${s.rtd ? ` · ${s.rtd} rush TD` : ''}`
  : pos === 'RB' ? `${s.car || 0} car · ${s.ryd || 0} yds · ${s.rtd || 0} TD${s.rec ? ` · ${s.rec} rec ${s.yds || 0} yds` : ''}${s.rectd ? ` · ${s.rectd} rec TD` : ''}`
  : ['WR', 'TE'].includes(pos) ? `${s.rec || 0} rec · ${s.yds || 0} yds · ${s.rectd || 0} TD`
  : [s.tkl && `${s.tkl} tkl`, s.sacks && `${s.sacks} sacks`, s.dint && `${s.dint} INT`].filter(Boolean).join(' · ') || '—';
const pLink = (p) => `<b class="plink" data-pid="${p.id}">${esc(LG.fullName(p))}</b>`;
const outTag = (p) => p.inj > 0 ? ` <span class="m-tag red">${p.outWhy === 'suspended' ? 'SUSP' : 'INJ'} ${p.inj}w</span>` : '';
function modal(html) {
  closeModal();
  const m = el(`<div class="m-modal"><div class="m-card pop">${html}</div></div>`);
  m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) closeModal(); });
  root.appendChild(m); return m;
}
function closeModal() { root.querySelectorAll('.m-modal').forEach((m) => m.remove()); }
const AW_NAME = { mvp: 'MVP', opoy: 'Off. Player of the Year', dpoy: 'Def. Player of the Year', allpro: 'All-Pro', probowl: 'Pro Bowl', sb: 'Super Bowl', roty: 'Rookie of the Year', pow: 'Player of the Week' };
function openPlayer(pid) {
  const p = L?.players[pid]; if (!p) return;
  const fan = LG.FANTASY_POS.includes(p.pos);
  const log = LG.gameLog(L, pid);
  const counts = Object.entries(AW_NAME).map(([k, n]) => [n, LG.awardCount(p, k)]).filter(([, c]) => c);
  const hof = LG.hofScore(p);
  const yrs = [...p.career, ...(p.season.gp ? [{ year: L.year, team: p.team, ...p.season, now: true }] : [])];
  modal(`<div class="m-row" style="gap:12px;align-items:center;margin-bottom:8px">${p.team ? badge(p.team) : ''}
      <div style="min-width:0"><div style="font-size:20px;font-weight:900">${esc(LG.fullName(p))} ${p.isUser ? '<span class="m-tag gold">YOU</span>' : ''}${outTag(p)}</div>
        <div class="m-small m-muted">${p.pos} · ${p.team ? esc(LG.teamLabel(L, p.team)) : 'Free agent'} · Age ${p.age} · <b class="${rateCls(p.rating)}">${p.rating} OVR</b>${p.rookie ? ' · Rookie' : ''}</div></div>
      <button class="m-btn" data-close style="margin-left:auto">Close</button></div>
    ${counts.length ? `<div style="margin-bottom:8px">${counts.map(([n, c]) => `<span class="m-tag ${n === 'MVP' || n === 'Super Bowl' ? 'gold' : 'blue'}" style="margin:0 4px 4px 0;display:inline-block">${c > 1 ? c + 'x ' : ''}${n}</span>`).join('')}</div>` : ''}
    <div class="m-small" style="margin-bottom:8px"><b>${L.year} season:</b> ${p.season.gp ? lineFor(p.pos, p.season) : 'No games yet'}${fan && p.season.gp ? ` · <b>${LG.fpts(p.season)}</b> fantasy pts (${(LG.fpts(p.season) / p.season.gp).toFixed(1)}/g)` : ''}</div>
    <div class="m-small" style="margin-bottom:10px"><b>Hall of Fame track:</b> ${hof} / ${LG.HOF_LINE} <span class="bar" style="display:inline-block;width:120px;vertical-align:middle;margin-left:6px"><i style="width:${Math.min(100, hof / LG.HOF_LINE * 100)}%"></i></span>${hof >= LG.HOF_LINE ? ' <span class="m-tag gold">Hall of Fame worthy</span>' : ''}</div>
    ${log.length ? `<h3 class="m-h3">Game log</h3><table class="m-tbl"><tr><th>Wk</th><th>Opp</th><th>Result</th><th>Line</th>${fan ? '<th class="num">FPTS</th>' : ''}</tr>
      ${log.map(({ wk, g, s }) => { const home = g.home === s.t; const opp = home ? g.away : g.home; const mine = home ? g.result.hs : g.result.as, th = home ? g.result.as : g.result.hs;
        return `<tr data-box="${boxKey(g)}" class="click"><td>${wk}</td><td>${home ? 'vs' : '@'} ${esc(LG.teamInfo(L, opp).abbr)}</td><td><b style="color:${mine > th ? '#2fbf71' : mine < th ? '#e2554a' : '#fff'}">${mine > th ? 'W' : mine < th ? 'L' : 'T'}</b> ${mine}-${th}</td><td class="m-small">${lineFor(p.pos, s)}</td>${fan ? `<td class="num"><b>${LG.fpts(s)}</b></td>` : ''}</tr>`; }).join('')}</table>` : ''}
    ${yrs.length ? `<h3 class="m-h3" style="margin-top:10px">Career</h3><table class="m-tbl"><tr><th>Year</th><th>Team</th><th class="num">GP</th><th>Stats</th>${fan ? '<th class="num">FPTS</th>' : ''}</tr>
      ${yrs.map((c) => `<tr class="${c.now ? 'me' : ''}"><td>${c.year}</td><td>${c.team ? esc(LG.teamInfo(L, c.team).abbr) : '—'}</td><td class="num">${c.gp}</td><td class="m-small">${lineFor(p.pos, c)}</td>${fan ? `<td class="num">${LG.fpts(c)}</td>` : ''}</tr>`).join('')}</table>` : ''}`);
}
// games are addressed as "r:<week>:<i>" (regular season) or "p:<i>" (playoff results)
const boxKey = (g) => { if (g.round) return 'p:' + L.playoffs.results.indexOf(g); for (let w = 0; w < L.schedule.length; w++) { const i = L.schedule[w].indexOf(g); if (i >= 0) return `r:${w}:${i}`; } return ''; };
const gameByKey = (k) => { const [t, a, b] = k.split(':'); return t === 'p' ? L.playoffs?.results[+a] : L.schedule[+a]?.[+b]; };
function boxSides(g) {
  const side = (tid) => {
    const rows = Object.entries(g.box || {}).filter(([, s]) => s.t === tid).map(([pid, s]) => ({ p: L.players[pid], s })).filter((x) => x.p);
    const grp = (pos) => rows.filter((x) => pos.includes(x.p.pos));
    const sec = (title, list, fan) => list.length ? `<tr><th colspan="3" style="padding-top:8px">${title}</th></tr>${list.map(({ p, s }) => `<tr class="${p.isUser ? 'me' : ''}"><td>${p.pos} ${pLink(p)}</td><td class="m-small">${lineFor(p.pos, s)}</td><td class="num">${fan ? `<b>${LG.fpts(s)}</b>` : ''}</td></tr>`).join('')}` : '';
    return `<div><div class="m-row" style="gap:8px;margin-bottom:4px">${badge(tid, 'sm')}<b>${esc(LG.teamLabel(L, tid))}</b></div><table class="m-tbl"><tr><th>Player</th><th>Line</th><th class="num">FPTS</th></tr>
      ${sec('Passing', grp(['QB']), true)}${sec('Rushing & receiving', grp(['RB', 'WR', 'TE']), true)}${sec('Defense', grp(['EDGE', 'LB', 'CB', 'S']))}</table></div>`;
  };
  return g.box ? `<div class="m-grid" style="grid-template-columns:1fr 1fr;gap:14px;align-items:start">${side(g.away)}${side(g.home)}</div>` : '<p class="m-muted">No box score for this game.</p>';
}
function openBox(k) {
  const g = gameByKey(k); if (!g?.result) return;
  modal(`<div class="m-row" style="gap:12px;align-items:center;margin-bottom:10px"><h3 class="m-h3" style="margin:0">${g.round ? esc(g.round) : 'Week ' + (+k.split(':')[1] + 1)} · Final</h3>
      <div style="font-size:20px;font-weight:900">${esc(LG.teamInfo(L, g.away).abbr)} ${g.result.as} <span class="m-muted">@</span> ${esc(LG.teamInfo(L, g.home).abbr)} ${g.result.hs}</div>
      <button class="m-btn" data-close style="margin-left:auto">Close</button></div>
    ${boxSides(g)}
    <p class="m-small m-muted" style="margin-bottom:0">FPTS = fantasy points, ESPN PPR scoring.</p>`);
}
// player names and games open their pages from anywhere in the menus
root.addEventListener('click', (e) => {
  const pl = e.target.closest('[data-pid]'); if (pl) { e.stopPropagation(); return openPlayer(pl.dataset.pid); }
  const bx = e.target.closest('[data-box]'); if (bx && bx.dataset.box) { e.stopPropagation(); return openBox(bx.dataset.box); }
});

TABS.power = (box) => {
  const P = L.power; if (!P) { box.innerHTML = '<div class="m-card m-muted">Power rankings start once the season kicks off.</div>'; return; }
  box.innerHTML = `<div class="m-card"><h3 class="m-h3">${P.week ? `Power rankings · after week ${P.week}` : 'Preseason power rankings'}</h3>
    ${P.ids.map((id, i) => { const t = L.teams.find((x) => x.id === id); const was = P.prev ? P.prev.indexOf(id) : -1; const mv = was < 0 ? 0 : was - i;
      return `<div class="pr ${id === L.user.teamId ? 'me' : ''}"><div class="rk">${i + 1}</div><div class="mv ${mv > 0 ? 'up' : mv < 0 ? 'dn' : ''}">${mv > 0 ? '▲' + mv : mv < 0 ? '▼' + -mv : '–'}</div>${badge(id, 'sm')}
        <div style="min-width:0;flex:1"><div style="font-weight:900">${esc(LG.teamLabel(L, id))} <span class="m-muted m-small">${rec(t)} · ${LG.teamOvr(t)} OVR</span></div><div class="m-small m-muted">${esc(LG.powerBlurb(L, id))}</div></div></div>`; }).join('')}</div>`;
};

// Team tab: any team's record, ratings and roster with season stats (defaults to yours)
let teamView = null;
TABS.team = (box) => {
  const id = teamView && L.teams.some((t) => t.id === teamView) ? teamView : L.user.teamId;
  const t = L.teams.find((x) => x.id === id); const ti = LG.teamInfo(L, id);
  const ORDER = ['QB', 'RB', 'WR', 'TE', 'EDGE', 'LB', 'CB', 'S'];
  const roster = Object.values(L.players).filter((p) => p.team === id && !p.retired)
    .sort((a, b) => ORDER.indexOf(a.pos) - ORDER.indexOf(b.pos) || b.rating - a.rating);
  const off = roster.filter((p) => ['QB', 'RB', 'WR', 'TE'].includes(p.pos)), def = roster.filter((p) => !off.includes(p));
  const statLine = (p) => p.season.gp ? lineFor(p.pos, p.season) : '<span class="m-muted">—</span>';
  const table = (title, list, fan) => `<div class="m-card"><h3 class="m-h3">${title}</h3><table class="m-tbl">
    <tr><th>Pos</th><th>Player</th><th class="num">Age</th><th class="num">OVR</th><th class="num">GP</th><th>Season</th>${fan ? '<th class="num">FPTS</th>' : ''}</tr>
    ${list.map((p) => `<tr class="${p.isUser ? 'me' : ''}"><td><b>${p.pos}</b></td><td>${pLink(p)}${p.isUser ? ' <span class="m-tag gold">YOU</span>' : ''}${outTag(p)}${p.rookie ? ' <span class="m-muted m-small">R</span>' : ''}${canWish(p) ? ` <button class="m-btn" data-want="${p.id}" style="display:inline-block;min-height:0;padding:2px 8px;font-size:11px;margin-left:4px">Want him</button>` : ''}</td>
      <td class="num">${p.age}</td><td class="num"><b class="${rateCls(p.rating)}">${p.rating}</b></td><td class="num">${p.season.gp}</td><td class="m-small">${statLine(p)}</td>${fan ? `<td class="num"><b>${LG.fpts(p.season)}</b></td>` : ''}</tr>`).join('')}</table></div>`;
  const opts = L.teams.map((x) => ({ id: x.id, label: LG.teamLabel(L, x.id) })).sort((a, b) => a.label.localeCompare(b.label));
  box.innerHTML = `<div class="m-card" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
      ${badge(id)}<div style="min-width:0"><div style="font-size:18px;font-weight:900">${esc(ti.city)} ${esc(ti.name)}${id === L.user.teamId ? ' <span class="m-tag gold">YOUR TEAM</span>' : ''}</div>
        <div class="m-small m-muted">${rec(t)} · ${ti.conf} ${ti.div} · PF ${t.pf} · PA ${t.pa}</div>${ratings(t)}</div>
      <select class="m-input" id="teamPick" style="margin-left:auto;width:auto;min-width:190px">
        ${opts.map((o) => `<option value="${o.id}" ${o.id === id ? 'selected' : ''}>${esc(o.label)}${o.id === L.user.teamId ? ' (you)' : ''}</option>`).join('')}</select></div>
    ${id === L.user.teamId ? wishCardHTML() : ''}${table('Offense', off, true)}${table('Defense', def)}`;
  box.querySelector('#teamPick').onchange = (e) => { teamView = e.target.value; TABS.team(box); box.scrollTop = 0; };
  wireWish(box, () => TABS.team(box));
};
// ---- recruit list: once you've earned it, name players and the GM goes and gets them ----
const WISH_OK = ['RB', 'WR', 'TE', 'EDGE', 'LB', 'CB', 'S'];
function canWish(p) {
  if (!L || p.isUser || !p.team || p.team === L.user.teamId || p.id === L.user.rival || !WISH_OK.includes(p.pos)) return false;
  const W = LG.wishInfo(L); return W.left > 0 && !W.list.some((w) => w.pid === p.id && ['pending', 'rumor'].includes(w.status));
}
function wishCardHTML() {
  const W = LG.wishInfo(L);
  const st = { pending: ['blue', 'Working on it'], rumor: ['gold', 'Rumors out'], done: ['green', 'Traded for'], failed: ['red', 'Fell through'], cancelled: ['', 'Cancelled'] };
  const when = W.when === 'deadline' ? 'before the trade deadline' : 'before next season kicks off';
  const rows = W.list.slice().reverse().map((w) => `<div class="m-row" style="gap:8px;padding:5px 0;border-top:1px solid #ffffff14">
      <b style="width:38px">${w.pos}</b><div style="flex:1;min-width:0"><b>${esc(w.name)}</b> <span class="m-small m-muted">from ${esc(LG.teamInfo(L, w.from).abbr)} · ${w.year}</span>
      ${w.got ? `<div class="m-small m-muted">Cost: ${esc(w.got.join(', ') || 'future considerations')}</div>` : w.why ? `<div class="m-small m-muted">${esc(w.why)}</div>` : ''}</div>
      <span class="m-tag ${st[w.status][0]}">${st[w.status][1]}</span></div>`).join('');
  if (!W.total) {
    const how = [];
    how.push(W.ring ? `Title here ✓ · play ${Math.max(0, 2 - W.ten)} more season${2 - W.ten === 1 ? '' : 's'} with the team` : 'Win a Super Bowl with this team, then play 2 seasons here');
    how.push(`or win 2 MVPs (you have ${W.mvps})`);
    return `<div class="m-card"><h3 class="m-h3">Recruit list <span class="m-tag">Locked</span></h3>
      <p class="m-small m-muted" style="line-height:1.45;margin:4px 0">Stars get a say in who joins them. ${how.join(', ')}. Then you can name players and the GM will try to trade for them.</p>${rows}</div>`;
  }
  return `<div class="m-card" style="border-color:#ffcf3d"><h3 class="m-h3">Recruit list <span class="m-tag gold">${W.left} of ${W.total} left</span></h3>
    <p class="m-small m-muted" style="line-height:1.45;margin:4px 0">Name a player and the GM builds the trade. The news leaks it a week early, and the deal lands ${when}. Suggestions you use are gone until you earn more (more seasons here, a title, or MVPs). If the deal falls through, you get the suggestion back.</p>
    ${W.left ? '<button class="m-btn gold" data-wishpick style="margin:6px 0">Suggest a player</button>' : ''}${rows}
    <div class="m-small m-muted" style="margin-top:6px">${W.ringSlots ? `Title + ${W.ten} seasons here: ${W.ringSlots}` : ''}${W.ringSlots && W.mvpSlots ? ' · ' : ''}${W.mvpSlots ? `${W.mvps} MVPs: ${W.mvpSlots}` : ''} (you get the higher, max 3)</div></div>`;
}
let wishPos = 'WR';
function wishPicker(after) {
  const list = Object.values(L.players).filter((p) => canWish(p) && p.pos === wishPos).sort((a, b) => b.rating - a.rating).slice(0, 25);
  const m = modal(`<h3 class="m-h">Who do you want?</h3>
    <div class="m-row" style="gap:4px;flex-wrap:wrap;margin:6px 0">${WISH_OK.map((p) => `<button class="m-btn ${p === wishPos ? 'gold' : ''}" data-wp="${p}" style="min-height:0;padding:4px 10px;flex:0">${p}</button>`).join('')}</div>
    <div style="max-height:52vh;overflow:auto">${list.map((p) => `<div class="m-row click" data-pickwish="${p.id}" style="gap:8px;padding:6px 2px;border-top:1px solid #ffffff14">
      ${badge(p.team, 'sm')}<div style="flex:1;min-width:0"><b>${esc(LG.fullName(p))}</b> <span class="m-small m-muted">${p.pos} · age ${p.age}</span></div><b class="${rateCls(p.rating)}">${p.rating}</b></div>`).join('') || '<p class="m-muted">Nobody available.</p>'}</div>
    <button class="m-btn" data-close style="margin-top:8px">Cancel</button>`);
  m.querySelectorAll('[data-wp]').forEach((b) => b.onclick = () => { wishPos = b.dataset.wp; wishPicker(after); });
  m.querySelectorAll('[data-pickwish]').forEach((b) => b.onclick = () => confirmWish(b.dataset.pickwish, after));
}
function confirmWish(pid, after) {
  const p = L.players[pid]; const when = LG.wishInfo(L).when === 'deadline' ? 'at the trade deadline' : 'before next season';
  const m = modal(`<h3 class="m-h">Go get ${esc(LG.fullName(p))}?</h3>
    <p class="m-small" style="line-height:1.45">${p.pos} · ${p.rating} OVR · age ${p.age} · ${esc(LG.teamLabel(L, p.team))}</p>
    <p class="m-small m-muted" style="line-height:1.45">The GM decides what to give up (picks and players), so you may lose someone you like. The trade happens ${when}. It usually goes through, but teams sometimes won't sell.</p>
    <div class="m-row" style="gap:8px;margin-top:8px"><button class="m-btn" data-close style="flex:1">Not yet</button><button class="m-btn gold" id="wishGo" style="flex:1">Tell the GM</button></div>`);
  m.querySelector('#wishGo').onclick = () => { const r = LG.requestWish(L, pid); closeModal(); save(); if (!r.ok) modal(`<p>${esc(r.msg)}</p><button class="m-btn" data-close>OK</button>`); after(); };
}
function wireWish(box, after) {
  box.querySelector('[data-wishpick]')?.addEventListener('click', () => wishPicker(after));
  box.querySelectorAll('[data-want]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); confirmWish(b.dataset.want, after); });
}
let leadTab = 'pass';
TABS.leaders = (box) => {
  const cats = {
    pass: { name: 'Passing', key: 'pyd', pos: ['QB'], cols: [['cmp', 'CMP'], ['att', 'ATT'], ['pyd', 'YDS'], ['ptd', 'TD'], ['int', 'INT']] },
    rush: { name: 'Rushing', key: 'ryd', pos: ['RB', 'QB'], cols: [['car', 'CAR'], ['ryd', 'YDS'], ['rtd', 'TD']] },
    rec: { name: 'Receiving', key: 'yds', pos: ['WR', 'TE', 'RB'], cols: [['rec', 'REC'], ['yds', 'YDS'], ['rectd', 'TD']] },
    def: { name: 'Defense', key: 'sacks', pos: ['EDGE', 'LB', 'CB', 'S'], cols: [['sacks', 'SACK'], ['dint', 'INT'], ['tkl', 'TKL']] },
    defint: { name: 'Interceptions', key: 'dint', pos: ['CB', 'S', 'LB', 'EDGE'], cols: [['dint', 'INT'], ['tkl', 'TKL']] },
    fan: { name: 'Fantasy (PPR)', fan: true, cols: [['gp', 'GP'], ['fpts', 'PTS'], ['avg', 'PER G']] },
  };
  const c = cats[leadTab] || cats.pass;
  const rows = c.fan ? Object.values(L.players).filter((p) => p.team && !p.retired && LG.FANTASY_POS.includes(p.pos) && p.season.gp)
      .map((p) => Object.assign(Object.create(p), { season: { ...p.season, fpts: LG.fpts(p.season), avg: (LG.fpts(p.season) / p.season.gp).toFixed(1) } }))
      .sort((a, b) => b.season.fpts - a.season.fpts).slice(0, 20)
    : LG.leaders(L, c.key, c.pos, 12);
  box.innerHTML = `<div class="tabs" style="margin-bottom:8px">${Object.entries(cats).map(([k, v]) => `<button data-lt="${k}" class="${k === leadTab ? 'on' : ''}">${v.name}</button>`).join('')}</div>
    <div class="m-card"><table class="m-tbl"><tr><th>#</th><th>Player</th><th>Team</th>${c.cols.map(([, t]) => `<th class="num">${t}</th>`).join('')}</tr>
    ${rows.map((p, i) => `<tr class="${p.isUser ? 'me' : ''}"><td>${i + 1}</td><td>${pLink(p)} <span class="m-muted m-small">${p.pos}${p.inj > 0 ? ' · out' : ''}</span></td><td>${badge(p.team, 'sm')}</td>${c.cols.map(([k]) => `<td class="num">${p.season[k]}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="8" class="m-muted">No games played yet.</td></tr>'}</table></div>`;
  on(box, '[data-lt]', (b) => { leadTab = b.dataset.lt; TABS.leaders(box); });
};
TABS.mvp = (box) => {
  const rows = LG.mvpScores(L).slice(0, 12); const prev = L.mvpPrev || [];
  const line = (p) => { const s = p.season; return p.pos === 'QB' ? `${s.pyd} yds · ${s.ptd} TD · ${s.int} INT` : p.pos === 'RB' ? `${s.ryd} rush yds · ${s.rtd + s.rectd} TD` : ['WR', 'TE'].includes(p.pos) ? `${s.rec} rec · ${s.yds} yds · ${s.rectd} TD` : `${s.sacks} sacks · ${s.dint} INT`; };
  box.innerHTML = `<div class="m-card"><h3 class="m-h3">MVP ladder · odds to win</h3>
    ${rows.length ? rows.map((r, i) => { const p = L.players[r.id]; const pi = prev.indexOf(r.id); const mv = pi < 0 ? 'NEW' : pi > i ? '▲' : pi < i ? '▼' : '–';
      return `<div class="mvp ${p.isUser ? 'me' : ''}"><div class="rk">${i + 1}</div><div class="mv ${mv === '▲' || mv === 'NEW' ? 'up' : mv === '▼' ? 'dn' : ''}">${mv === 'NEW' ? '★' : mv}</div>${badge(p.team, 'sm')}
        <div style="min-width:0"><div style="font-weight:900">${pLink(p)} <span class="m-muted m-small">${p.pos} · ${esc(LG.teamInfo(L, p.team).abbr)} · ${rec(L.teams.find((t) => t.id === p.team))}</span></div><div class="m-small m-muted">${line(p)}</div></div>
        <div class="odds">${LG.americanOdds(r.prob)}</div></div>`; }).join('') : '<div class="m-muted">The race starts after week 1.</div>'}
    <p class="m-small m-muted" style="margin-bottom:0">QBs are usually the favorites. A running back or receiver needs a historic season to break in.</p></div>`;
};
let newsFilter = 'all';
TABS.news = (box) => {
  const ti = LG.teamInfo(L, L.user.teamId); const me = L.players[L.user.pid];
  const mine = (n) => ['user', 'team', 'take', 'story'].includes(n.kind) || n.text.includes(ti.name) || n.text.includes(ti.city) || n.text.includes(me.last);
  const F = { all: ['All', () => true], mine: ['My team', mine], take: ['Hot takes', (n) => n.kind === 'take'], award: ['Awards', (n) => n.kind === 'award' || n.kind === 'mvp'] };
  const list = L.news.filter(F[newsFilter][1]);
  box.innerHTML = `<div class="tabs" style="margin-bottom:8px">${Object.entries(F).map(([k, [t]]) => `<button data-nf="${k}" class="${k === newsFilter ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div class="m-card">${list.map(newsRow).join('') || '<div class="m-muted">Nothing here yet.</div>'}</div>`;
  on(box, '[data-nf]', (b) => { newsFilter = b.dataset.nf; TABS.news(box); });
};
TABS.qb = (box) => {
  const me = L.players[L.user.pid]; const a = L.user.attrs; const arch = ARCHETYPES.find((x) => x.id === L.user.archetype);
  const s = me.season; const car = me.career.reduce((acc, c) => { for (const k of ['gp', 'cmp', 'att', 'pyd', 'ptd', 'int']) acc[k] = (acc[k] || 0) + c[k]; return acc; }, {});
  box.innerHTML = `<div class="m-grid" style="grid-template-columns:1.2fr 1fr;align-items:start">
    <div class="m-card"><div class="m-row" style="justify-content:space-between;margin-bottom:6px"><h3 class="m-h3" style="margin:0">Attributes</h3>
      ${L.user.points ? `<span class="m-tag gold">${L.user.points} point${L.user.points > 1 ? 's' : ''} to spend</span>` : '<span class="m-small m-muted">Level up to earn points</span>'}</div>
      ${QB_ATTRS.map((x) => `<div class="m-row" style="padding:6px 0;border-top:1px solid rgba(255,255,255,.06)">
        <div style="width:96px"><div style="font-weight:800">${x.name}</div><div class="m-small m-muted" style="font-size:10px;line-height:1.2">${x.desc}</div></div>
        <div class="pips" style="flex:1">${Array.from({ length: ATTR_MAX }, (_, i) => `<i class="${i < a[x.id] ? (i >= 2 && i < 2 + (arch.bonus[x.id] || 0) ? 'bonus' : 'on') : ''}"></i>`).join('')}</div>
        <div style="width:22px;text-align:right;font-weight:900">${a[x.id]}</div>
        <button class="m-btn gold center" style="padding:6px 10px" data-up="${x.id}" ${!L.user.points || a[x.id] >= ATTR_MAX ? 'disabled' : ''}>+</button></div>`).join('')}
    </div>
    <div style="display:flex;flex-direction:column;gap:10px">
      <div class="m-card click" data-pid="${me.id}" style="display:flex;align-items:center;gap:10px"><div style="flex:1"><div style="font-weight:900">Career, awards & game log</div><div class="m-small m-muted">Hall of Fame track: ${LG.hofScore(me)} / ${LG.HOF_LINE}</div></div><span style="font-size:20px;opacity:.6">›</span></div>
      <div class="m-card"><h3 class="m-h3">Profile</h3><div class="m-small" style="line-height:1.7">
        ${arch.name} · ${COLLEGES.find((c) => c.id === L.user.college).name}<br>Age ${me.age} · Overall ${LG.userRating(L)}<br>
        ${L.user.pick ? `Drafted No. ${L.user.pick}, ${L.year - me.career.length}<br>` : ''}Contract: ${L.user.contract.years} year${L.user.contract.years === 1 ? '' : 's'} left</div></div>
      <div class="m-card"><h3 class="m-h3">This season</h3><div class="m-small" style="line-height:1.7">${s.gp} games · ${s.cmp}/${s.att} (${s.att ? Math.round(s.cmp / s.att * 100) : 0}%)<br>${s.pyd} yds · ${s.ptd} TD · ${s.int} INT</div></div>
      <div class="m-card"><h3 class="m-h3">Career</h3><div class="m-small" style="line-height:1.7">${(car.gp || 0) + s.gp} games · ${(car.pyd || 0) + s.pyd} yds · ${(car.ptd || 0) + s.ptd} TD · ${(car.int || 0) + s.int} INT</div></div>
    </div></div>`;
  on(box, '[data-up]', (b) => { if (LG.spendPoint(L, b.dataset.up)) { save(); go('hub', { tab: 'qb' }); } });
};
TABS.history = (box) => {
  const H = L.history; const recs = Object.values(H.records);
  box.innerHTML = `<div class="m-grid" style="grid-template-columns:1fr 1fr;align-items:start">
    <div class="m-card"><h3 class="m-h3">Champions</h3>${H.champions.map((c) => `<div class="m-small m-row" style="gap:6px;margin-bottom:4px">${c.year} ${badge(c.team, 'sm')} ${esc(LG.teamLabel(L, c.team))}</div>`).join('') || '<div class="m-muted m-small">No seasons finished yet.</div>'}</div>
    <div class="m-card"><h3 class="m-h3">MVPs</h3>${H.mvps.map((m) => `<div class="m-small" style="margin-bottom:4px;${m.isUser ? 'color:#ffcf3d;font-weight:800' : ''}">${m.year} · ${esc(m.name)} (${m.pos}, ${esc(LG.teamInfo(L, m.team).abbr)})</div>`).join('') || '<div class="m-muted m-small">—</div>'}
      <h3 class="m-h3" style="margin-top:10px">Rookie of the Year</h3>${H.roty.map((m) => `<div class="m-small" style="margin-bottom:4px;${m.isUser ? 'color:#ffcf3d;font-weight:800' : ''}">${m.year} · ${esc(m.name)} (${m.pos})</div>`).join('') || '<div class="m-muted m-small">—</div>'}</div>
    <div class="m-card"><h3 class="m-h3">Single-season records</h3>${recs.map((r) => `<div class="m-small" style="margin-bottom:4px;${r.isUser ? 'color:#ffcf3d;font-weight:800' : ''}">${r.label}: <b>${r.v}</b> · ${esc(r.name)} (${r.year})</div>`).join('') || '<div class="m-muted m-small">—</div>'}</div>
    <div class="m-card"><h3 class="m-h3">Season awards</h3>${(H.awards || []).map((a) => `<div class="m-small" style="margin-bottom:6px"><b>${a.year}</b> · OPOY ${a.opoy ? esc(a.opoy.name) + ` (${a.opoy.pos})` : '—'} · DPOY ${a.dpoy ? esc(a.dpoy.name) + ` (${a.dpoy.pos})` : '—'}
        <div class="m-muted">All-Pro: ${a.allPro.map((x) => `<span style="${x.isUser ? 'color:#ffcf3d;font-weight:800' : ''}">${esc(x.name)} ${x.pos}</span>`).join(', ')}</div></div>`).join('') || '<div class="m-muted m-small">Handed out after the Super Bowl.</div>'}</div>
    <div class="m-card"><h3 class="m-h3">${H.drafts?.[0] ? H.drafts[0].year + ' Draft · first round' : 'Draft'}</h3>${H.drafts?.[0] ? H.drafts[0].picks.filter((p) => p.round === 1).map((p) => `<div class="m-small m-row" style="gap:6px;margin-bottom:3px;${p.team === L.user.teamId ? 'color:#ffcf3d;font-weight:800' : ''}"><b style="width:22px">${p.no}.</b>${badge(p.team, 'sm')} ${esc(p.name)} <span class="m-muted">${p.pos} · ${esc(p.college)}</span></div>`).join('') : '<div class="m-muted m-small">Held after the Super Bowl. The 2027 class is the real prospect board.</div>'}</div>
    <div class="m-card"><h3 class="m-h3">Hall of Fame</h3>${(H.hof || []).map((h) => `<div class="m-small" style="margin-bottom:6px"><b>${esc(h.name)}</b> <span class="m-muted">${h.pos}${h.team ? ', ' + esc(LG.teamInfo(L, h.team).abbr) : ''} · class of ${h.year}</span><div class="m-muted">${esc(h.line)}${h.awards ? ' · ' + esc(h.awards) : ''}</div></div>`).join('') || '<div class="m-muted m-small">No inductees yet. Great players get in when they retire.</div>'}</div>
    <div class="m-card"><h3 class="m-h3">Your seasons</h3>${H.userSeasons.map((u) => `<div class="m-small" style="margin-bottom:4px">${u.year} · ${esc(LG.teamInfo(L, u.team).abbr)} ${u.w}-${u.l} · ${u.pyd} yds, ${u.ptd} TD ${u.champ ? '<span class="m-tag gold">Champs</span>' : ''} ${u.mvp ? '<span class="m-tag blue">MVP</span>' : ''}</div>`).join('') || '<div class="m-muted m-small">—</div>'}</div>
  </div>`;
};
TABS.hubsettings = (box) => {
  const seg = (key, opts) => `<div class="seg2">${opts.map(([v, t]) => `<button data-k="${key}" data-v="${v}" class="${String(L.settings[key]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  box.innerHTML = `<div class="m-card"><div class="m-grid" style="grid-template-columns:1fr 1fr;gap:14px">
    <div><h3 class="m-h3">Quarter length</h3>${seg('qLen', [[2, '2 min'], [3, '3 min'], [4, '4 min'], [5, '5 min']])}</div>
    <div><h3 class="m-h3">Difficulty</h3>${seg('difficulty', [['rookie', 'Rookie'], ['pro', 'Pro'], ['allpro', 'All-Pro'], ['legend', 'Legend']])}</div></div>
    <p class="m-small m-muted">Season length is locked for this career (${L.settings.seasonLen} games). Graphics are in the in-game pause menu.</p>
    <div class="m-row" style="margin-top:10px"><button class="m-btn center" style="flex:1" data-snd>Sound: ${soundEnabled() ? 'On' : 'Off'}</button><button class="m-btn center" style="flex:1" data-mus>Menu music: ${musicEnabled() ? 'On' : 'Off'}</button></div>
    <button class="m-btn" style="margin-top:10px" data-edit>Open team editor</button></div>`;
  on(box, '[data-k]', (b) => { L.settings[b.dataset.k] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; save(); TABS.hubsettings(box); });
  on(box, '[data-edit]', () => go('editor', { back: 'hub' }));
  wireSound(box, () => TABS.hubsettings(box));
};

// ---------------- playing a game ----------------
const weekKey = () => `${L.year}:${L.phase}:${L.phase === 'playoffs' ? L.playoffs.round : L.week}`;
const halftimeSave = () => L.halftime && L.halftime.key === weekKey() ? L.halftime : null;
function playUserGame() {
  if (!window.QBGame) return toast('Still loading players…');
  const pg = LG.pregame(L);
  const h = halftimeSave(); if (h) { pg.resume = h; pg.start = null; }
  pg.onHalftime = (x) => { L.halftime = { ...x, key: weekKey() }; save(); };
  window.QBGame.start(pg, (res) => {
    const g = LG.userGameThisWeek(L);
    const out = LG.finishUserGame(L, res);
    LG.simRestOfWeek(L); save();
    go('postgame', { res, out, pg, g });
  });
}
SCREENS.postgame = ({ res, out, pg, g }) => {
  const l = res.line; const won = res.myScore > res.oppScore;
  const s = screen(`<div class="m-grow m-scroll" style="padding:4px"><div style="display:flex;gap:20px;align-items:stretch;justify-content:center;flex-wrap:wrap">
    <div class="m-card pop" style="width:320px;text-align:center">
      <h3 class="m-h3">${esc(pg.label)} · Final</h3>
      <div class="m-row" style="justify-content:center;gap:16px;margin:8px 0">${badge(pg.me.id, 'lg')}<div style="font-size:34px;font-weight:900">${res.myScore}<span class="m-muted"> - </span>${res.oppScore}</div>${badge(pg.opp.id, 'lg')}</div>
      <div style="font-size:22px;font-weight:900;color:${won ? '#2fbf71' : res.myScore === res.oppScore ? '#fff' : '#e2554a'}">${won ? 'Victory' : res.myScore === res.oppScore ? 'Tie' : 'Defeat'}</div>
      <div class="m-small m-muted" style="margin-top:6px">${l.cmp}/${l.att} · ${l.pyd} yds · ${l.ptd} TD · ${l.int} INT</div></div>
    <div class="m-card pop" style="width:300px;animation-delay:.15s">
      <h3 class="m-h3">Progress</h3>
      <div style="font-size:26px;font-weight:900;color:#ffcf3d">+${out.xp} XP</div>
      ${out.levels ? `<div class="m-tag gold" style="margin:6px 0">Level up! ${out.levels} new point${out.levels > 1 ? 's' : ''}</div>` : ''}
      ${out.story ? `<div class="m-small" style="margin-top:8px"><b>${esc(out.story.title)}:</b> ${esc(out.story.challenge.text)} — ${out.storyOk ? '<span style="color:#2fbf71;font-weight:800">Done! +40 XP</span>' : '<span style="color:#e2554a;font-weight:800">Missed</span>'}</div>` : ''}
      <button class="m-btn gold center" style="width:100%;margin-top:12px" id="cont">${out.levels ? 'Spend points' : 'Continue'}</button>
    </div></div>
    ${g && g.box ? `<div class="m-card pop" style="margin-top:12px;animation-delay:.25s"><h3 class="m-h3">Box score</h3>${boxSides(g)}<p class="m-small m-muted" style="margin-bottom:0">FPTS = fantasy points (ESPN PPR). Tap a name for the player page.</p></div>` : ''}
    </div>`);
  s.querySelector('#cont').onclick = () => go('hub', { tab: out.levels ? 'qb' : 'week' });
};

// ---------------- offseason ----------------
SCREENS.offseason = () => {
  const champ = L.history.champions[0]; const mvp = L.history.mvps[0]; const roty = L.history.roty[0]; const mine = L.history.userSeasons[0];
  const s = screen(`<div class="m-row" style="margin-bottom:10px"><h2 class="m-h" style="margin:0">${L.year} season complete</h2><button class="m-btn" style="margin-left:auto" data-tab>League pages</button></div>
    <div class="m-grow m-grid" style="grid-template-columns:repeat(3,1fr);align-items:start">
      <div class="m-card pop" style="text-align:center"><h3 class="m-h3">Champion</h3>${badge(champ.team, 'lg')}<div style="font-weight:900;font-size:17px;margin-top:6px">${esc(LG.teamLabel(L, champ.team))}</div></div>
      <div class="m-card pop" style="animation-delay:.1s"><h3 class="m-h3">Awards</h3><div class="m-small" style="line-height:1.7"><b>MVP:</b> ${mvp ? esc(mvp.name) + ` (${mvp.pos})` : '—'}<br><b>Rookie of the Year:</b> ${roty ? esc(roty.name) + ` (${roty.pos})` : '—'}${L.history.awards?.[0]?.year === L.year ? `<br><b>Off. Player of the Year:</b> ${esc(L.history.awards[0].opoy?.name || '—')}<br><b>Def. Player of the Year:</b> ${esc(L.history.awards[0].dpoy?.name || '—')}` : ''}</div></div>
      <div class="m-card pop" style="animation-delay:.2s"><h3 class="m-h3">Your season</h3><div class="m-small" style="line-height:1.7">${mine.w}-${mine.l} · ${mine.pyd} yds · ${mine.ptd} TD · ${mine.int} INT${mine.champ ? '<br><span class="m-tag gold">Champions</span>' : ''}${mine.mvp ? ' <span class="m-tag blue">MVP</span>' : ''}</div></div>
    </div>
    <div class="m-row" style="justify-content:flex-end"><button class="m-btn gold" id="next">${L.offDone ? 'Continue the offseason' : 'Start the offseason'}</button></div>`);
  on(s, '[data-tab]', () => { hubTab = 'standings'; SCREENS.hub(); });
  s.querySelector('#next').onclick = () => {
    const r = LG.runOffseason(L); save();
    if (r.report) go('teamReport', { r });
    else go(r.expired ? 'freeAgency' : 'tradeRequest');
  };
};
// Your team before the new season: who got better, who got worse, who came and went.
SCREENS.teamReport = ({ r }) => {
  const rp = r.report; const ti = LG.teamInfo(L, rp.team);
  const arrow = (a, b) => b > a ? `<b style="color:#2fbf71">▲${b - a}</b>` : b < a ? `<b style="color:#e2554a">▼${a - b}</b>` : `<span class="m-muted">—</span>`;
  const delta = (lbl, [a, b]) => `<div style="text-align:center"><div class="m-small m-muted">${lbl}</div><div style="font-size:22px;font-weight:900">${a} → ${b}</div><div>${arrow(a, b)}</div></div>`;
  const row = (name, pos, right, sub = '', pid = null) => `<div class="pr"><span class="m-tag" style="min-width:42px;text-align:center">${pos}</span><div style="flex:1">${pid && L.players[pid] ? pLink(L.players[pid]) : `<b>${esc(name)}</b>`}${sub ? `<div class="m-small m-muted">${esc(sub)}</div>` : ''}</div>${right}</div>`;
  const stayed = [...rp.stayed].sort((a, b) => (b.to - b.r) - (a.to - a.r));
  const s = screen(`<div class="m-row" style="margin-bottom:10px">${badge(rp.team)}<h2 class="m-h" style="margin:0 0 0 8px">${esc(ti.city)} ${esc(ti.name)} · ${rp.year} preview</h2>
      <button class="m-btn gold" style="margin-left:auto" id="next">Continue</button></div>
    <div class="m-grow m-grid" style="grid-template-columns:1.3fr 1fr;align-items:start;overflow:auto">
      <div class="m-card pop"><h3 class="m-h3">Progression</h3>
        ${stayed.map((p) => row(p.name, p.pos, `<span style="font-weight:900;min-width:92px;text-align:right">${p.r} → ${p.to} ${arrow(p.r, p.to)}</span>`, `Age ${p.age}`, p.id)).join('') || '<p class="m-muted m-small">No returning players.</p>'}
      </div>
      <div style="display:flex;flex-direction:column;gap:10px">
        <div class="m-card pop" style="animation-delay:.1s"><h3 class="m-h3">Team ratings</h3><div class="m-row" style="justify-content:space-around">${delta('Offense', rp.off)}${delta('Defense', rp.def)}</div>
          <p class="m-small m-muted" style="margin:8px 0 0">Offense and defense move with the players around you.</p></div>
        <div class="m-card pop" style="animation-delay:.2s"><h3 class="m-h3">New arrivals</h3>
          ${rp.joined.map((p) => row(p.name, p.pos, `<b>${p.r}</b>`, p.how, p.id)).join('') || '<p class="m-muted m-small">Nobody new.</p>'}</div>
        <div class="m-card pop" style="animation-delay:.3s"><h3 class="m-h3">Departures</h3>
          ${rp.left.map((p) => row(p.name, p.pos, `<b class="m-muted">${p.r}</b>`, p.why)).join('') || '<p class="m-muted m-small">Everyone is back.</p>'}</div>
      </div>
    </div>`);
  s.querySelector('#next').onclick = () => go(r.expired ? 'freeAgency' : 'tradeRequest');
};
SCREENS.tradeRequest = () => {
  const s = screen(`<div class="m-grow" style="display:flex;align-items:center;justify-content:center">
    <div class="m-card" style="width:440px"><h2 class="m-h">Offseason · ${L.year}</h2>
      <p class="m-muted">You have ${L.user.contract.years} year${L.user.contract.years === 1 ? '' : 's'} left with ${esc(LG.teamLabel(L, L.user.teamId))}. Stay put, or ask for a trade?</p>
      <div class="m-row"><button class="m-btn gold center" style="flex:1" id="stay">Stay</button><button class="m-btn center" style="flex:1" id="trade">Request a trade</button></div></div></div>`);
  s.querySelector('#stay').onclick = finishOffseason;
  s.querySelector('#trade').onclick = () => go('offers', { kind: 'trade' });
};
SCREENS.freeAgency = () => {
  const s = screen(`<div class="m-grow" style="display:flex;align-items:center;justify-content:center">
    <div class="m-card" style="width:460px"><h2 class="m-h">Your contract is up</h2>
      <p class="m-muted">Re-sign with ${esc(LG.teamLabel(L, L.user.teamId))}, or test free agency and see who calls?</p>
      <div class="m-row"><button class="m-btn gold center" style="flex:1" id="re">Re-sign</button><button class="m-btn center" style="flex:1" id="fa">Free agency</button></div></div></div>`);
  if (L.user.noResign) { const re = s.querySelector('#re'); re.disabled = true; re.innerHTML = `Not offered<small>The ${esc(LG.teamInfo(L, L.user.teamId).name)} moved on</small>`; }
  s.querySelector('#re').onclick = () => { if (!L.user.noResign) go('contract', { team: L.user.teamId, kind: 'resign' }); };
  s.querySelector('#fa').onclick = () => go('offers', { kind: 'fa' });
};
SCREENS.offers = ({ kind }) => {
  const ids = LG.offers(L, 3);
  const s = screen(`${header(kind === 'trade' ? 'Trade offers' : 'Free agency offers', kind === 'trade' ? 'tradeRequest' : 'freeAgency')}
    <div class="m-grow m-grid" style="grid-template-columns:repeat(3,1fr);align-items:start">
      ${ids.map((id) => { const t = L.teams.find((x) => x.id === id); const ti = LG.teamInfo(L, id); return `<div class="m-card click" data-team="${id}" style="text-align:center">${badge(id, 'lg')}<div style="font-weight:900;font-size:17px;margin:6px 0">${esc(ti.city)} ${esc(ti.name)}</div>${ratings(t)}<div class="m-small m-muted" style="margin-top:6px">Last season ${rec(t)}</div></div>`; }).join('')}
    </div>`);
  wireBack(s);
  on(s, '[data-team]', (b) => go('contract', { team: b.dataset.team, kind }));
};
function finishOffseason() { LG.startSeason(L); save(); toast(`The ${L.year} season begins`); go('hub', { tab: 'week' }); }

// ---------------- team editor ----------------
SCREENS.editor = (arg = {}) => {
  const back = arg.back || 'home';
  const s = screen(`${header('Team editor', back)}
    <p class="m-small m-muted" style="margin:-4px 0 8px 50px">Rename any team or change colors. Edits are saved on this phone only and apply to every career.</p>
    <div class="m-grow m-scroll"><div class="m-grid" style="grid-template-columns:repeat(4,1fr)">
      ${TEAMS.map((t) => { const ti = LG.teamInfo(L, t.id); return `<div class="m-card click" data-team="${t.id}" style="display:flex;gap:8px;align-items:center;padding:8px">${badge(t.id)}<div style="min-width:0"><div class="m-small m-muted">${esc(ti.city)}</div><div style="font-weight:900;font-size:14px">${esc(ti.name)}</div></div></div>`; }).join('')}
    </div></div>`);
  wireBack(s);
  on(s, '[data-team]', (b) => go('editTeam', { id: b.dataset.team, back }));
};
SCREENS.editTeam = ({ id, back }) => {
  const ti = LG.teamInfo(L, id);
  const roster = L ? Object.values(L.players).filter((p) => p.team === id && !p.isUser) : [];
  const s = screen(`${header('Edit team', 'editor')}
    <div class="m-grow m-scroll"><div class="m-grid" style="grid-template-columns:1fr 1fr;align-items:start">
      <div class="m-card">
        <div class="m-row" style="margin-bottom:10px">${badge(id, 'lg')}<div class="m-muted m-small">Changes show up everywhere: menus, standings, uniforms and end zones.</div></div>
        <h3 class="m-h3">City</h3><input class="m-input" id="city" value="${esc(ti.city)}" maxlength="18">
        <h3 class="m-h3" style="margin-top:8px">Team name</h3><input class="m-input" id="name" value="${esc(ti.name)}" maxlength="16">
        <div class="m-row" style="margin-top:8px"><div style="flex:1"><h3 class="m-h3">Abbreviation</h3><input class="m-input" id="abbr" value="${esc(ti.abbr)}" maxlength="3"></div>
          <div><h3 class="m-h3">Primary</h3><input type="color" id="c1" value="${ti.c1}" style="width:60px;height:44px;border:0;background:none"></div>
          <div><h3 class="m-h3">Secondary</h3><input type="color" id="c2" value="${ti.c2}" style="width:60px;height:44px;border:0;background:none"></div></div>
        <div class="m-row" style="margin-top:12px"><button class="m-btn gold center" style="flex:1" id="sv">Save</button><button class="m-btn center" id="rs">Reset</button></div>
      </div>
      <div class="m-card"><h3 class="m-h3">Players ${L ? '' : '(open a career to rename players)'}</h3>
        ${roster.map((p) => `<div class="m-row" style="margin-bottom:6px"><span class="m-tag" style="width:44px;text-align:center">${p.pos}</span><input class="m-input" style="padding:7px;font-size:14px" data-pf="${p.id}" value="${esc(p.first)}"><input class="m-input" style="padding:7px;font-size:14px" data-pl="${p.id}" value="${esc(p.last)}"></div>`).join('')}
      </div></div></div>`);
  wireBack(s);
  s.querySelector('#sv').onclick = () => {
    const v = (k) => s.querySelector('#' + k).value.trim();
    LG.saveTeamEdit(id, { city: v('city') || ti.city, name: v('name') || ti.name, abbr: (v('abbr') || id).toUpperCase(), c1: v('c1'), c2: v('c2') });
    if (L) { s.querySelectorAll('[data-pf]').forEach((i) => { L.players[i.dataset.pf].first = i.value.trim() || L.players[i.dataset.pf].first; });
      s.querySelectorAll('[data-pl]').forEach((i) => { L.players[i.dataset.pl].last = i.value.trim() || L.players[i.dataset.pl].last; }); save(); }
    toast('Saved'); go('editor', { back });
  };
  s.querySelector('#rs').onclick = () => { LG.resetTeamEdit(id); toast('Reset to default'); go('editTeam', { id, back }); };
};

// ---------------- settings & quick play ----------------
function wireSound(box, redraw) {
  on(box, '[data-snd]', () => { initAudio(); setSound(!soundEnabled()); redraw(); });
  on(box, '[data-mus]', () => { initAudio(); setMusic(!musicEnabled()); redraw(); });
}
SCREENS.settings = () => {
  const d = localStorage.getItem('qbsim_diff') || 'pro';
  const s = screen(`${header('Settings', 'home')}
    <div class="m-card" style="max-width:560px"><h3 class="m-h3">Quick play difficulty</h3>
      <div class="seg2">${[['rookie', 'Rookie'], ['pro', 'Pro'], ['allpro', 'All-Pro'], ['legend', 'Legend']].map(([v, t]) => `<button data-d="${v}" class="${d === v ? 'on' : ''}">${t}</button>`).join('')}</div>
      <p class="m-small m-muted">Careers keep their own difficulty and quarter length (change them in the career's Settings tab). Graphics are in the in-game pause menu.</p><div class="m-row" style="margin-top:10px"><button class="m-btn center" style="flex:1" data-snd>Sound: ${soundEnabled() ? 'On' : 'Off'}</button><button class="m-btn center" style="flex:1" data-mus>Menu music: ${musicEnabled() ? 'On' : 'Off'}</button></div></div>`);
  wireBack(s);
  on(s, '[data-d]', (b) => { localStorage.setItem('qbsim_diff', b.dataset.d); go('settings'); });
  wireSound(s, () => go('settings'));
};
function quickPlay() {
  if (!window.QBGame) return toast('Still loading players…');
  const ids = TEAMS.map((t) => t.id).sort(() => Math.random() - 0.5);
  const me = LG.teamInfo(null, ids[0]), opp = LG.teamInfo(null, ids[1]);
  window.QBGame.start({ home: true, me, opp, myDef: 76, oppOff: 76, qLen: 3, difficulty: localStorage.getItem('qbsim_diff') || 'pro', attrs: null, label: 'Quick play' },
    (res) => { toast(`Final: ${me.abbr} ${res.myScore} - ${opp.abbr} ${res.oppScore}`); go('home'); });
}

// boot
const q = new URLSearchParams(location.search);
if (q.has('demo')) {
  // dev: build a sample career and jump to a screen (used for screenshots)
  slot = 3;
  L = LG.newLeague({ qbFirst: 'Jalen', qbLast: 'Carter', archetype: 'gunslinger', college: 'OSU', seasonLen: 17, qLen: 3, difficulty: 'pro', draftMode: 'top3' });
  const d = q.get('demo');
  if (d === 'draft') go('draft');
  else {
    const o = LG.draftOptions(L)[0]; LG.signWithTeam(L, o.id, 3, o.pick); LG.createRival(L, o.pick); L.user.starter = true; LG.startSeason(L);
    for (let i = 0; i < (+q.get('weeks') || 0); i++) {
      if (LG.userPlaysThisWeek(L)) LG.finishUserGame(L, { myScore: 27, oppScore: 20, line: { cmp: 22, att: 31, pyd: 286, ptd: 2, int: 1 } });
      LG.simRestOfWeek(L);
    }
    if (d === 'offseason') { while (L.phase !== 'offseason') { if (LG.userPlaysThisWeek(L)) LG.finishUserGame(L, { myScore: 27, oppScore: 20, line: { cmp: 22, att: 31, pyd: 286, ptd: 2, int: 1 } }); LG.simRestOfWeek(L); } go('offseason'); }
    else if (d === 'home' || d === 'newCareer' || d === 'editor') { if (d !== 'home') go(d); else go('home'); }
    else go('hub', { tab: d });
    if (q.has('autoplay')) setTimeout(() => { playUserGame(); if (q.get('autoplay') === 'sim') setTimeout(() => window.QBGame.simRest(), 1500); }, 300);
  }
} else go('home');
window.QBMenu = { go, get L() { return L; } };
