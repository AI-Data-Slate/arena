// Synthesised sound. Everything is generated with WebAudio; nothing is loaded.
let ctx = null, master = null, muted = false, noiseBuf = null, idle = 0;

function ensure() {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ctx = null; }
  return ctx;
}
export function setMuted(m) {
  muted = m;
  if (!m) { ensure(); if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); }
  if (master) master.gain.value = m ? 0 : 0.55;
}
export const isMuted = () => muted;
let droneOn = false;
// A very quiet engine-room drone under the battle; starts with the first unmuted sound.
function drone() {
  if (droneOn || !ctx || ctx.state !== 'running') return;
  droneOn = true;
  const g = ctx.createGain(); g.gain.value = 0.045; g.connect(master);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; f.connect(g);
  for (const hz of [55, 55.6, 82.4, 110.3]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.connect(f); o.start(); }
  const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 0.09; lg.gain.value = 70; l.connect(lg); lg.connect(f.frequency); l.start();
}
export function unlock() { if (ctx && ctx.state === 'suspended' && !muted) ctx.resume().catch(() => {}); }

function tone(f0, f1, dur, type, vol, delay = 0) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol, f0, f1, delay = 0, type = 'lowpass') {
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; s.loop = true;
  f.type = type;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
export function sfx(name, n = 1) {
  if (!ensure()) return;
  if (ctx.state !== 'running') { if (++idle > 4) return; } else { idle = 0; if (!muted) drone(); }
  switch (name) {
    case 'click': tone(880, 660, 0.06, 'square', 0.06); break;
    case 'deny': tone(180, 120, 0.12, 'sawtooth', 0.08); break;
    case 'dice': for (let i = 0; i < 7; i++) noise(0.03, 0.18, 3000 + Math.random() * 3000, 1500, i * 0.07 + Math.random() * 0.03, 'bandpass'); break;
    case 'battery': for (let i = 0; i < Math.min(6, n); i++) { noise(0.16, 0.3, 900, 120, i * 0.045); tone(150, 50, 0.14, 'square', 0.07, i * 0.045); } break;
    case 'lance': tone(1500, 240, 0.5, 'sawtooth', 0.12); tone(760, 120, 0.5, 'square', 0.06); noise(0.45, 0.1, 5000, 800, 0, 'bandpass'); break;
    case 'shield': tone(1200, 1900, 0.28, 'sine', 0.14); tone(1810, 2500, 0.22, 'sine', 0.06, 0.03); break;
    case 'hit': noise(0.3, 0.4, 1400, 90); tone(120, 40, 0.3, 'sine', 0.25); break;
    case 'boom': noise(1.3, 0.7, 900, 40); tone(90, 24, 1.1, 'sine', 0.5); noise(0.5, 0.3, 4000, 300, 0.05, 'bandpass'); break;
    case 'torp': noise(0.5, 0.16, 400, 2600, 0, 'bandpass'); tone(200, 520, 0.4, 'triangle', 0.07); break;
    case 'move': noise(0.8, 0.07, 140, 320); break;
    case 'alarm': tone(660, 660, 0.12, 'square', 0.07); tone(520, 520, 0.12, 'square', 0.07, 0.15); tone(660, 660, 0.12, 'square', 0.07, 0.3); break;
    case 'round': tone(196, 196, 0.5, 'triangle', 0.14); tone(294, 294, 0.6, 'triangle', 0.12, 0.12); tone(392, 392, 0.8, 'triangle', 0.1, 0.24); break;
    case 'win': [262, 330, 392, 523].forEach((f, i) => tone(f, f, 0.6, 'triangle', 0.14, i * 0.14)); break;
    case 'lose': [330, 262, 220, 165].forEach((f, i) => tone(f, f * 0.97, 0.7, 'sawtooth', 0.07, i * 0.18)); break;
    default: break;
  }
}
