// Status banner text: whose activation it is and what the active ship still needs to do.
import { activeShip, limits } from '../engine/legal';
import type { Faction, GameState } from '../engine/types';
import type { PanelModel } from './panel';

export function statusText(
  s: GameState,
  player: Faction,
  busy: boolean,
): { text: string; tone: PanelModel['statusTone'] } {
  if (s.result) return { text: 'The battle is decided.', tone: 'neutral' };
  if (s.phase === 'end-phase')
    return { text: 'End phase: fires, repairs, shields recharge.', tone: 'neutral' };
  const active = activeShip(s);
  if (s.activeSide !== player) {
    return {
      text: active ? `Enemy activation: ${active.name}…` : 'Enemy fleet is choosing a ship…',
      tone: 'ai',
    };
  }
  if (busy)
    return { text: active ? `${active.name} executes orders…` : 'Rolling…', tone: 'player' };
  if (!active) return { text: 'Your activation: tap one of your glowing ships.', tone: 'player' };
  const lim = limits(s)!;
  const act = s.activation!;
  if (act.fired)
    return {
      text: `${active.name} has fired. Pick another target or end activation.`,
      tone: 'player',
    };
  const need = Math.max(0, lim.minMove - act.moved);
  return {
    text: need
      ? `${active.name}: move ${need} more before firing (max ${lim.maxMove - act.moved}). Tap an enemy to target.`
      : `${active.name}: tap an enemy to target, then Fire, or keep moving.`,
    tone: 'player',
  };
}
