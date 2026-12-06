// Helpers for unit tests: build a game, place ships, make a unit active, script dice.
import { newGame } from './game';
import type { Activation, GameState, OrderKind, Ship } from './types';

export function game(): GameState {
  const s = newGame('test');
  s.turn = 1;
  s.initiative = 'imperial';
  s.activeSide = 'imperial';
  s.phase = 'pick';
  return s;
}

export function ship(s: GameState, id: string): Ship {
  const sh = s.ships.find((x) => x.id === id);
  if (!sh) throw new Error(id);
  return sh;
}

export function place(s: GameState, id: string, x: number, y: number, heading: number): Ship {
  const sh = ship(s, id);
  sh.x = x;
  sh.y = y;
  sh.heading = heading;
  return sh;
}

/** Make `id` the active unit, as if it had already met its minimum move. */
export function makeActive(
  s: GameState,
  id: string,
  extra: Partial<Activation> = {},
  order: OrderKind | null = null,
): Activation {
  const sh = ship(s, id);
  s.activeSide = sh.faction;
  s.phase = 'move';
  s.activation = {
    shipId: id,
    moved: 99,
    sinceTurn: 99,
    turnsMade: 0,
    orderAttempted: order !== null,
    order,
    speedBonus: 0,
    fired: false,
    firedWeapons: [],
    ...extra,
  };
  return s.activation;
}

export function script(s: GameState, ...dice: number[]): void {
  s.scripted = [...dice];
}

/** Move every ship far apart in a corner so they do not interfere with a test. */
export function parkAll(s: GameState): void {
  s.ships.forEach((sh, i) => {
    sh.x = 2 + i * 0.5;
    sh.y = 38;
    sh.heading = 0;
  });
}
