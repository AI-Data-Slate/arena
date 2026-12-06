import '../../../site/src/theme.css';
import '../../../site/src/fonts/cinzel.css';
import '../../../site/src/fonts/share-tech-mono.css';
import './style.css';
import { App } from './ui/app';
import { timing } from './ui/timing';

// Seed: ?seed=<s>, or a fresh random one shown in the UI (CONTRACT 1). Choosing a seed is the
// only use of randomness outside the seeded game RNG.
function pickSeed(): string {
  const fromUrl = new URLSearchParams(location.search).get('seed');
  if (fromUrl) return fromUrl;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0].toString(36);
}

const params = new URLSearchParams(location.search);
const seed = pickSeed();
const fast = params.get('fast') === '1';
document.title = 'Void War Rebellion';

const root = document.getElementById('root')!;
const app = new App(root, seed, timing(fast));

Object.defineProperty(window, '__voidwar', {
  configurable: false,
  enumerable: true,
  get: () => app.snapshot(),
  set: () => {
    /* read-only: writes are ignored */
  },
});
