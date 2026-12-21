export function soundDesk(initialMuted = false) {
  let muted = initialMuted,
    ctx = null,
    master = null,
    noise = null,
    opened = false;
  function unlock() {
    opened = true;
    if (muted) return;
    try {
      if (!ctx) {
        const Engine = window.AudioContext || window.webkitAudioContext;
        if (!Engine) return;
        ctx = new Engine();
        master = ctx.createGain();
        master.gain.value = 0.38;
        master.connect(ctx.destination);
        noise = ctx.createBuffer(
          1,
          Math.floor(ctx.sampleRate * 1.4),
          ctx.sampleRate,
        );
        const a = noise.getChannelData(0);
        let k = 23;
        for (let i = 0; i < a.length; i++) {
          k = (Math.imul(k, 1664525) + 1013904223) >>> 0;
          a[i] = k / 2147483648 - 1;
        }
      }
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
    } catch {
      ctx = null;
    }
  }
  function tone(from, to, len, type = "sine", gain = 0.15, delay = 0) {
    const t = ctx.currentTime + delay,
      osc = ctx.createOscillator(),
      env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(16, to), t + len);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.024, len * 0.2));
    env.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(env);
    env.connect(master);
    osc.start(t);
    osc.stop(t + len + 0.02);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }
  function hiss(freq, end, len, gain = 0.12, delay = 0, q = 0.7) {
    const t = ctx.currentTime + delay,
      src = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      env = ctx.createGain();
    src.buffer = noise;
    filter.type = "lowpass";
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freq, t);
    filter.frequency.exponentialRampToValueAtTime(end, t + len);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(filter);
    filter.connect(env);
    env.connect(master);
    src.start(t);
    src.stop(t + len + 0.01);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      env.disconnect();
    };
  }
  function play(name) {
    if (muted || !opened) return;
    if (!ctx) unlock();
    if (!ctx || !master) return;
    if (name === "tap") {
      tone(510, 630, 0.065, "sine", 0.07);
    }
    if (name === "select") {
      tone(390, 522, 0.12, "triangle", 0.1);
      tone(660, 700, 0.09, "sine", 0.05, 0.055);
    }
    if (name === "deploy") {
      [196, 261.63, 392, 523.25].forEach((n, i) =>
        tone(n * 0.92, n, 0.43, "triangle", 0.13, i * 0.115),
      );
      hiss(310, 48, 1, 0.24);
    }
    if (name === "drive") {
      hiss(760, 115, 0.87, 0.19);
      tone(102, 44, 0.68, "sine", 0.19);
    }
    if (name === "dice") {
      for (let i = 0; i < 6; i++) {
        hiss(
          2700 - i * 190,
          420,
          0.045 + i * 0.003,
          0.2 - i * 0.013,
          i * 0.074,
        );
        tone(810 - i * 37, 330, 0.027, "triangle", 0.1, i * 0.074);
      }
    }
    if (name === "guns") {
      tone(140, 33, 0.24, "triangle", 0.3);
      hiss(2400, 130, 0.19, 0.29);
    }
    if (name === "lance") {
      tone(920, 135, 0.27, "sawtooth", 0.085);
      tone(1380, 310, 0.22, "sine", 0.15);
      hiss(2600, 300, 0.26, 0.11);
    }
    if (name === "torpedo") {
      tone(220, 38, 0.42, "triangle", 0.27);
      hiss(3700, 200, 0.45, 0.2);
    }
    if (name === "shield") {
      tone(950, 270, 0.27, "sine", 0.16);
      tone(1426, 580, 0.15, "sine", 0.08);
    }
    if (name === "impact") {
      hiss(1600, 70, 0.4, 0.35);
      tone(112, 31, 0.44, "sine", 0.34);
    }
    if (name === "lost") {
      hiss(2800, 58, 1.15, 0.58);
      tone(136, 22, 1.05, "triangle", 0.41);
      hiss(380, 95, 0.55, 0.24, 0.3);
    }
    if (name === "round") {
      tone(392, 392, 0.19, "sine", 0.11);
      tone(587, 587, 0.36, "sine", 0.09, 0.14);
    }
    if (name === "victory") {
      [261.63, 329.63, 392, 523.25].forEach((n, i) =>
        tone(n, n, 1.2 - i * 0.11, "triangle", 0.125, i * 0.145),
      );
    }
    if (name === "loss") {
      [246.94, 220, 174.61].forEach((n, i) =>
        tone(n, n, 0.68, "triangle", 0.13, i * 0.21),
      );
    }
  }
  return {
    unlock,
    play,
    get muted() {
      return muted;
    },
    toggle() {
      muted = !muted;
      if (muted && master)
        master.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      if (!muted) {
        unlock();
        if (master) master.gain.setTargetAtTime(0.38, ctx.currentTime, 0.02);
        play("tap");
      }
      return muted;
    },
  };
}
