import { HEIGHT, WIDTH, draw } from './render.js';
import { createBattle, stepTurn, type Battle } from './sim.js';

const TURN_MS = 580;
const RESULT_MS = 5000;
const TITLE = 'Reference entry (not a contestant)';

type Screen = 'title' | 'battle' | 'result';

interface ArenaState {
  screen: string;
  turn: number;
  over: boolean;
  winner: string | null;
}

declare global {
  interface Window {
    __arena: { version: 1; title: string; getState(): ArenaState };
  }
}

const params = new URLSearchParams(location.search);
const attract = params.get('attract') === '1';
const baseSeed = params.get('seed') ?? `auto-${Date.now().toString(36)}`;

const canvas = document.getElementById('view') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
canvas.width = WIDTH;
canvas.height = HEIGHT;
const titleEl = document.getElementById('title')!;
const resultEl = document.getElementById('result')!;
const resultText = document.getElementById('result-text')!;
const resultSub = document.getElementById('result-sub')!;

let screen: Screen = 'title';
let battle: Battle | null = null;
let round = 0;
let accumulated = 0;
let resultElapsed = 0;

function startBattle(): void {
  // The first battle uses the seed as given; later ones in the same session derive from it.
  battle = createBattle(round === 0 ? baseSeed : `${baseSeed}:${round}`);
  round += 1;
  accumulated = 0;
  screen = 'battle';
  titleEl.hidden = true;
  resultEl.hidden = true;
}

function showResult(): void {
  if (!battle?.winner) return;
  screen = 'result';
  resultElapsed = 0;
  resultText.textContent = battle.winner === 'draw' ? 'Draw' : `${battle.winner} wins`;
  resultSub.textContent = `Decided on turn ${battle.turn}.`;
  resultEl.hidden = false;
}

window.__arena = {
  version: 1,
  title: TITLE,
  getState: () => ({
    screen,
    turn: screen === 'title' ? 0 : (battle?.turn ?? 0),
    over: screen === 'result',
    winner: screen === 'result' ? (battle?.winner ?? null) : null,
  }),
};

document.getElementById('start')!.addEventListener('click', startBattle);
document.getElementById('again')!.addEventListener('click', startBattle);

let last = performance.now();
function frame(now: number): void {
  // Fixed turn length, driven by elapsed time, so a slow frame never changes the outcome.
  const dt = Math.min(now - last, 250);
  last = now;
  if (screen === 'battle' && battle) {
    accumulated += dt;
    while (accumulated >= TURN_MS && !battle.winner) {
      accumulated -= TURN_MS;
      stepTurn(battle);
    }
    if (battle.winner) showResult();
  } else if (screen === 'result' && attract) {
    resultElapsed += dt;
    if (resultElapsed >= RESULT_MS) startBattle();
  }
  draw(ctx, screen === 'title' ? null : battle, Math.min(1, accumulated / TURN_MS));
  requestAnimationFrame(frame);
}

if (attract) startBattle();
else titleEl.hidden = false;
requestAnimationFrame(frame);
