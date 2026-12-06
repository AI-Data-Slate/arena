/**
 * Deterministic seeded PRNG (cyrb128 + sfc32) for Void War Rebellion.
 * Never uses Math.random() or wall-clock time.
 */
function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i += 1) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

export class SeededRng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  private rollCount = 0;
  readonly seed: string;

  constructor(seed: string) {
    this.seed = seed;
    const [a, b, c, d] = cyrb128(seed);
    this.a = a;
    this.b = b;
    this.c = c;
    this.d = d;
    // Warm up the generator to diffuse initial state
    for (let i = 0; i < 12; i += 1) {
      this.nextUint32();
    }
  }

  private nextUint32(): number {
    const t = (this.a + this.b) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.d = (this.d + 1) | 0;
    const out = (t + this.d) | 0;
    this.c = (this.c + out) | 0;
    return out >>> 0;
  }

  /** Returns a float in [0, 1). Does not increment die roll counter. */
  nextFloat(): number {
    return this.nextUint32() / 4294967296;
  }

  /** Rolls a single 6-sided die (1..6) and increments roll counter. */
  d6(): number {
    this.rollCount += 1;
    return (this.nextUint32() % 6) + 1;
  }

  /** Rolls n 6-sided dice and returns their values. */
  rollD6(count: number): number[] {
    const out: number[] = [];
    for (let i = 0; i < count; i += 1) {
      out.push(this.d6());
    }
    return out;
  }

  get rolls(): number {
    return this.rollCount;
  }
}
