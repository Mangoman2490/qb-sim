// Synthesized football sounds (Web Audio). No audio files needed.
let ctx = null, master = null, crowdGain = null, noiseBuf = null;
let enabled = localStorage.getItem('qbsim_sound') !== 'off';
let musicOn = localStorage.getItem('qbsim_music') !== 'off';
let crowdBus = null, musicBus = null, paused = false;

export function soundEnabled() { return enabled; }
export function setSound(on) {
  enabled = on; localStorage.setItem('qbsim_sound', on ? 'on' : 'off');
  if (master) master.gain.value = on ? 0.9 : 0;
}

// Must be called from a user gesture (iOS).
export function initAudio() {
  // play like media, so the iPhone silent switch doesn't mute the game (Safari 16.4+)
  try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { /* not supported */ }
  if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; } // 'suspended' or iOS 'interrupted'
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  // iOS unlock: a one-sample silent sound started inside the tap
  try { const b = ctx.createBuffer(1, 1, 22050), src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start(0); } catch (e) { /* ignore */ }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  master = ctx.createGain(); master.gain.value = enabled ? 0.9 : 0; master.connect(ctx.destination);
  // 2 s of white noise, reused by everything
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  crowdBus = ctx.createGain(); crowdBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = 0; musicBus.connect(master);
  startCrowd();
  syncMode();
  new MutationObserver(syncMode).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}

// Menus get music, games get the crowd.
function syncMode() {
  if (!ctx) return;
  const inGame = document.body.classList.contains('mode-game');
  const t = ctx.currentTime;
  crowdBus.gain.setTargetAtTime(inGame && !paused ? 1 : 0, t, paused ? 0.08 : 0.3);
  const wantMusic = !inGame && musicOn;
  musicBus.gain.setTargetAtTime(wantMusic ? 0.55 : 0, t, wantMusic ? 0.6 : 0.15);
  if (wantMusic) startMusic(); else setTimeout(() => { if (!(musicOn && !document.body.classList.contains('mode-game'))) stopMusic(); }, 800);
}
export function musicEnabled() { return musicOn; }
// pausing the game silences the crowd; resuming brings it back
export function setPaused(on) { paused = on; syncMode(); }
export function setMusic(on) { musicOn = on; localStorage.setItem('qbsim_music', on ? 'on' : 'off'); syncMode(); }

// ---------- menu music: an original 8-bar chiptune loop ----------
// 8th-note melody per bar (MIDI numbers, 0 = rest), one chord per bar
const MEL = [
  [74, 0, 74, 76, 78, 0, 76, 74], [71, 0, 74, 0, 78, 76, 74, 0], [71, 0, 71, 74, 79, 0, 78, 76], [76, 0, 0, 73, 76, 0, 0, 0],
  [79, 0, 78, 79, 81, 0, 79, 0], [76, 0, 76, 78, 73, 0, 0, 0], [78, 0, 76, 78, 81, 0, 78, 0], [83, 0, 81, 0, 78, 76, 73, 0],
];
const CHORDS = [[62, 66, 69], [59, 62, 66], [55, 59, 62], [57, 61, 64], [55, 59, 62], [57, 61, 64], [54, 57, 61], [59, 62, 66]];
const BPM = 132, STEP = 60 / BPM / 4; // 16th note
let musTimer = null, musStep = 0, musNext = 0;
const mhz = (m) => 440 * Math.pow(2, (m - 69) / 12);
function blip(t, freq, dur, type, gain, bus = musicBus) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
  const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.02);
}
function drum(t, kind) {
  if (kind === 'kick') {
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.16); return;
  }
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = kind === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = kind === 'hat' ? 7000 : 1800;
  const g = ctx.createGain(); const d = kind === 'hat' ? 0.03 : 0.11;
  g.gain.setValueAtTime(kind === 'hat' ? 0.09 : 0.28, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(f); f.connect(g); g.connect(musicBus); src.start(t, Math.random() * 1.5); src.stop(t + d + 0.02);
}
function scheduleStep(i, t) {
  const bar = Math.floor(i / 16) % 8, s16 = i % 16, ch = CHORDS[bar];
  if (s16 % 2 === 0) {
    const n = MEL[bar][s16 / 2]; if (n) blip(t, mhz(n), STEP * 1.8, 'square', 0.09);
    const b = ch[0] - 24 + (s16 % 4 === 2 ? 12 : 0); blip(t, mhz(b), STEP * 1.7, 'triangle', 0.28);
  }
  blip(t, mhz(ch[s16 % 3] + 12), STEP * 0.9, 'square', 0.025); // quiet arpeggio
  if (s16 === 0 || s16 === 8 || s16 === 10) drum(t, 'kick');
  if (s16 === 4 || s16 === 12) drum(t, 'snare');
  if (s16 % 2 === 1) drum(t, 'hat');
}
function startMusic() {
  if (musTimer) return;
  musNext = ctx.currentTime + 0.1;
  musTimer = setInterval(() => {
    while (musNext < ctx.currentTime + 0.2) { scheduleStep(musStep++, musNext); musNext += STEP; }
  }, 40);
}
function stopMusic() { clearInterval(musTimer); musTimer = null; }

function noise(dur, { type = 'bandpass', freq = 1000, q = 1, gain = 0.5, attack = 0.002, at = 0, sweepTo = null } = {}) {
  const t0 = ctx.currentTime + at;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t0, Math.random() * 1.5); src.stop(t0 + dur + 0.05);
}
function tone(dur, { freq = 100, to = null, type = 'sine', gain = 0.5, at = 0, attack = 0.003 } = {}) {
  const t0 = ctx.currentTime + at;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
}

function startCrowd() {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  const bp = ctx.createBiquadFilter(); bp.type = 'peaking'; bp.frequency.value = 450; bp.gain.value = 6;
  crowdGain = ctx.createGain(); crowdGain.gain.value = 0.05;
  // slow swell so it breathes
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.13;
  const lfoG = ctx.createGain(); lfoG.gain.value = 0.015; lfo.connect(lfoG); lfoG.connect(crowdGain.gain);
  src.connect(lp); lp.connect(bp); bp.connect(crowdGain); crowdGain.connect(crowdBus);
  src.start(); lfo.start();
}

const ok = () => ctx && enabled;

export const sfx = {
  // menu button blip; 'confirm' is a rising two-note for big buttons
  click(kind = 'tap') {
    if (!ok()) return;
    const t = ctx.currentTime;
    if (kind === 'confirm') { blip(t, 660, 0.07, 'square', 0.07, master); blip(t + 0.06, 990, 0.1, 'square', 0.07, master); }
    else if (kind === 'back') blip(t, 520, 0.06, 'square', 0.06, master);
    else blip(t, 880, 0.045, 'square', 0.06, master);
  },
  // QB's snap call: two short barked syllables
  hut() {
    if (!ok()) return;
    for (const at of [0, 0.32]) {
      tone(0.13, { freq: 190, to: 140, type: 'sawtooth', gain: 0.12, at });
      noise(0.12, { freq: 750, q: 3, gain: 0.25, at });
      noise(0.1, { freq: 1600, q: 4, gain: 0.12, at });
    }
  },
  // pads colliding; power 0..1
  hit(power = 0.6, at = 0) {
    if (!ok()) return;
    noise(0.07 + power * 0.06, { freq: 1100 + Math.random() * 600, q: 1.2, gain: 0.35 + power * 0.4, at });
    tone(0.12 + power * 0.08, { freq: 95 + Math.random() * 20, to: 45, gain: 0.35 + power * 0.45, at });
    noise(0.025, { type: 'highpass', freq: 3000, gain: 0.2 * power, at });
  },
  // line clash right after the snap
  lineClash() {
    if (!ok()) return;
    for (let i = 0; i < 6; i++) this.hit(0.35 + Math.random() * 0.3, 0.18 + Math.random() * 0.35);
  },
  tackle() { if (!ok()) return; this.hit(1); this.hit(0.7, 0.06); this.ooh(); },
  // ball leaving the QB's hand: an airy whoosh that rises then falls away, with a spiral flutter
  throw() {
    if (!ok()) return;
    const t0 = ctx.currentTime, dur = 0.55;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(350, t0); bp.frequency.exponentialRampToValueAtTime(1500, t0 + 0.14);
    bp.frequency.exponentialRampToValueAtTime(500, t0 + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.45, t0 + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const flutter = ctx.createGain(); flutter.gain.value = 0.75;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 16; const lfoG = ctx.createGain(); lfoG.gain.value = 0.25;
    lfo.connect(lfoG); lfoG.connect(flutter.gain);
    src.connect(bp); bp.connect(g); g.connect(flutter); flutter.connect(master);
    src.start(t0, Math.random()); src.stop(t0 + dur + 0.05); lfo.start(t0); lfo.stop(t0 + dur + 0.05);
  },
  catch() { if (!ok()) return; tone(0.09, { freq: 160, to: 90, gain: 0.5 }); noise(0.05, { freq: 900, q: 2, gain: 0.3 }); },
  ground() { if (!ok()) return; tone(0.12, { freq: 80, to: 50, gain: 0.35 }); noise(0.08, { type: 'lowpass', freq: 600, gain: 0.2 }); },
  // ref's pea whistle: soft, slightly breathy, with an uneven trill
  whistle(at = 0) {
    if (!ok()) return;
    const t0 = ctx.currentTime + at, dur = 0.42;
    const out = ctx.createGain(); out.gain.setValueAtTime(0.0001, t0);
    out.gain.exponentialRampToValueAtTime(0.045, t0 + 0.03);
    out.gain.setValueAtTime(0.045, t0 + dur - 0.08);
    out.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3800;
    out.connect(lp); lp.connect(master);
    const trill = ctx.createGain(); trill.gain.value = 0.6; trill.connect(out);
    const am = ctx.createOscillator(); am.frequency.setValueAtTime(34, t0); am.frequency.linearRampToValueAtTime(26, t0 + dur);
    const amG = ctx.createGain(); amG.gain.value = 0.4; am.connect(amG); amG.connect(trill.gain);
    for (const [f, g] of [[2350, 0.6], [2410, 0.4]]) {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f * 0.97, t0); o.frequency.linearRampToValueAtTime(f, t0 + 0.05);
      const og = ctx.createGain(); og.gain.value = g; o.connect(og); og.connect(trill);
      o.start(t0); o.stop(t0 + dur + 0.05);
    }
    am.start(t0); am.stop(t0 + dur + 0.05);
    noise(dur, { freq: 2400, q: 6, gain: 0.012, attack: 0.03, at }); // breath
  },
  cheer(size = 1) {
    if (!ok()) return;
    noise(1.2 + size * 1.5, { freq: 1300, q: 0.6, gain: 0.12 + size * 0.2, attack: 0.25 });
    noise(1.0 + size * 1.2, { freq: 600, q: 0.8, gain: 0.08 + size * 0.15, attack: 0.3 });
    if (crowdGain) { const t = ctx.currentTime; crowdGain.gain.setTargetAtTime(0.05 + size * 0.06, t, 0.2); crowdGain.gain.setTargetAtTime(0.05, t + 2, 0.8); }
  },
  ooh() { if (!ok()) return; noise(0.8, { freq: 500, sweepTo: 350, q: 2, gain: 0.12, attack: 0.15 }); },
  groan() { if (!ok()) return; noise(1.3, { freq: 420, sweepTo: 260, q: 1.5, gain: 0.2, attack: 0.2 }); },
};

// Unlock audio on every kind of tap. iPhone Safari only counts some events (touchend/click/pointerup) as a
// real gesture, so listening to pointerdown alone left the audio engine switched off.
if (typeof window !== 'undefined') {
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, () => initAudio(), { capture: true, passive: true });
  // coming back from the lock screen or another app: wake the audio back up
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); });
}
