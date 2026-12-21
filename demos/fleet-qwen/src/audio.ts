// Ember Lanes — synthesised audio (WebAudio, no assets).
export class Audio {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  muted = true;
  ambient: OscillatorNode[] = [];

  ensure() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      this.startAmbient();
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05);
    }
  }

  private startAmbient() {
    if (!this.ctx || !this.master) return;
    const o1 = this.ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = 55;
    const o2 = this.ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = 55.7;
    const g = this.ctx.createGain();
    g.gain.value = 0.05;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const lg = this.ctx.createGain();
    lg.gain.value = 0.02;
    lfo.connect(lg).connect(g.gain);
    o1.connect(g);
    o2.connect(g);
    g.connect(this.master);
    o1.start();
    o2.start();
    lfo.start();
    this.ambient.push(o1, o2, lfo);
  }

  private env(gain: number, dur: number): GainNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    g.connect(this.master!);
    return g;
  }

  laser() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(900, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + 0.25);
    const g = this.env(0.25, 0.28);
    o.connect(g);
    o.start();
    o.stop(ctx.currentTime + 0.3);
  }

  pulse() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(320, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(90, ctx.currentTime + 0.12);
    const g = this.env(0.12, 0.14);
    o.connect(g);
    o.start();
    o.stop(ctx.currentTime + 0.15);
  }

  torpedo() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(300, ctx.currentTime);
    f.frequency.exponentialRampToValueAtTime(1200, ctx.currentTime + 0.4);
    const g = this.env(0.2, 0.5);
    src.connect(f).connect(g);
    src.start();
  }

  explosion(big: boolean) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const dur = big ? 0.9 : 0.4;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(big ? 900 : 600, ctx.currentTime);
    f.frequency.exponentialRampToValueAtTime(80, ctx.currentTime + dur);
    const g = this.env(big ? 0.7 : 0.35, dur);
    src.connect(f).connect(g);
    src.start();
    if (big) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(90, ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(30, ctx.currentTime + 0.7);
      const g2 = this.env(0.5, 0.7);
      o.connect(g2);
      o.start();
      o.stop(ctx.currentTime + 0.75);
    }
  }

  dice() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1400 + Math.random() * 400, ctx.currentTime);
    const g = this.env(0.08, 0.06);
    o.connect(g);
    o.start();
    o.stop(ctx.currentTime + 0.07);
  }

  click() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(660, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.07);
    const g = this.env(0.12, 0.08);
    o.connect(g);
    o.start();
    o.stop(ctx.currentTime + 0.09);
  }

  shieldHit() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1200, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(300, ctx.currentTime + 0.2);
    const g = this.env(0.18, 0.22);
    o.connect(g);
    o.start();
    o.stop(ctx.currentTime + 0.25);
  }
}