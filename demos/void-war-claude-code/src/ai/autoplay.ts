// Runs one whole AI activation synchronously (used by tests and the headless simulator).
// The UI runs the same steps one at a time so it can animate between them.
import { activate, endActivation, fire, forward, order, turn } from '../engine/game';
import type { GameEvent, GameState } from '../engine/types';
import { chooseMoves, chooseOrder, chooseShot, chooseUnit } from './ai';

export function aiActivation(s: GameState): GameEvent[] {
  const events: GameEvent[] = [];
  events.push(...activate(s, chooseUnit(s)));
  const o = chooseOrder(s);
  if (o) events.push(...order(s, o));
  for (const a of chooseMoves(s)) events.push(...(a === 'forward' ? forward(s) : turn(s, a)));
  for (let guard = 0; guard < 10 && !s.result; guard++) {
    const shot = chooseShot(s);
    if (!shot) break;
    events.push(...fire(s, shot.targetId, shot.weaponIds));
  }
  if (!s.result) events.push(...endActivation(s));
  return events;
}

/** Play a whole game with the AI on both sides. */
export function autoplay(s: GameState, maxActivations = 200): void {
  for (let i = 0; i < maxActivations && !s.result; i++) aiActivation(s);
}
