// Synthesised sound effects (WebAudio). Nothing is loaded from files.
let ctx = null, master = null, noiseBuf = null;
let muted = false, quiet = false;
export function setQuiet(q) { quiet = q; }
export function setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.55, ctx.currentTime, 0.02); }
export const isMuted = () => muted;
function ensure() {
  if (ctx) { if (ctx.state === 'suspended' && !muted) ctx.resume().catch(() => {}); return ctx; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.55;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 6;
    master.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ctx = null; }
  return ctx;
}
export function unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume().catch(() => {}); }
function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function noise(t, dur, f0, f1, q, peak, type = 'lowpass') {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); env(g, t, 0.005, peak, dur);
  src.connect(f); f.connect(g); g.connect(master); src.start(t, Math.random()); src.stop(t + dur + 0.1);
}
function tone(t, type, f0, f1, dur, peak, a = 0.005) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); env(g, t, a, peak, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + a + dur + 0.05);
}
const go = (fn) => { if (quiet) return; const c = ensure(); if (!c) return; try { fn(c.currentTime + 0.01); } catch (e) { /* ignore */ } };
export const sfx = {
  gun: (big = 1) => go((t) => { noise(t, 0.35 * big, 1800, 120, 0.7, 0.5 * big); tone(t, 'sine', 120, 40, 0.3, 0.5 * big); }),
  hit: () => go((t) => { noise(t, 0.25, 2500, 300, 1, 0.35); }),
  shield: () => go((t) => { tone(t, 'sine', 1300, 600, 0.22, 0.12); tone(t, 'triangle', 1950, 900, 0.18, 0.06); }),
  lance: () => go((t) => { tone(t, 'sawtooth', 330, 90, 0.9, 0.22, 0.04); tone(t, 'square', 660, 180, 0.7, 0.06, 0.03); noise(t, 0.9, 6000, 1500, 2, 0.12, 'bandpass'); }),
  craft: () => go((t) => { for (let i = 0; i < 5; i++) tone(t + i * 0.07, 'sawtooth', 900 + i * 60, 500, 0.25, 0.05, 0.02); }),
  torp: () => go((t) => { noise(t, 0.7, 400, 2500, 3, 0.25, 'bandpass'); tone(t, 'triangle', 200, 500, 0.6, 0.08); }),
  boom: () => go((t) => { noise(t, 1.6, 900, 40, 0.5, 0.9); tone(t, 'sine', 70, 25, 1.4, 0.8); noise(t + 0.1, 1.0, 3000, 200, 0.6, 0.2); }),
  crit: () => go((t) => { tone(t, 'square', 220, 110, 0.25, 0.08); noise(t, 0.4, 1500, 200, 0.8, 0.3); }),
  dice: (n = 5) => go((t) => { for (let i = 0; i < n + 3; i++) { const tt = t + Math.random() * 0.4; noise(tt, 0.03, 4000 + Math.random() * 3000, 2500, 4, 0.18, 'bandpass'); } }),
  click: () => go((t) => tone(t, 'triangle', 880, 660, 0.08, 0.08)),
  engine: () => go((t) => { noise(t, 1.0, 180, 90, 1, 0.12); tone(t, 'sawtooth', 55, 45, 0.9, 0.04, 0.2); }),
  bell: () => go((t) => { tone(t, 'sine', 523, 520, 1.2, 0.1, 0.01); tone(t + 0.12, 'sine', 784, 780, 1.2, 0.08, 0.01); }),
  win: () => go((t) => { [392, 494, 587, 784].forEach((f, i) => tone(t + i * 0.16, 'triangle', f, f, 0.9, 0.12, 0.02)); }),
  lose: () => go((t) => { [392, 349, 311, 262].forEach((f, i) => tone(t + i * 0.22, 'triangle', f, f * 0.98, 1.0, 0.11, 0.02)); }),
};
