import '../../../site/src/fonts/share-tech-mono.css';
import '../../../site/src/fonts/cinzel.css';
import '../../../site/src/theme.css';
import './style.css';
import { GameController } from './controller.ts';
import { generateFallbackSeed } from './rng.ts';
import { GameUI } from './ui.ts';

const params = new URLSearchParams(window.location.search);
const rawSeed = params.get('seed')?.trim() ?? '';
const seed = rawSeed.length > 0 ? rawSeed : generateFallbackSeed();
const fast = params.get('fast') === '1';

if (fast) {
  document.documentElement.classList.add('fast-mode');
}

const app = document.getElementById('app');
if (!app) {
  throw new Error('#app mount element missing');
}

let ui: GameUI | null = null;

const controller = new GameController({
  seed,
  fast,
  onUpdate: () => {
    ui?.render();
  },
});

ui = new GameUI(app, controller);
ui.render();
