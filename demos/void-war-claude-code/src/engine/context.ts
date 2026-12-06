// Action context: wraps a mutable GameState, rolls dice from its seeded RNG and records
// events (with a view frame of the board at that moment) for the UI to play back.
import { d6From, nextRandom } from './rng';
import type { GameEvent, GameState, LogLine, RollKind, Ship } from './types';

type EventBody = GameEvent extends infer E
  ? E extends unknown
    ? Omit<E, keyof Frame>
    : never
  : never;
type Frame = { ships: Ship[]; turn: number; logLen: number };

export class Ctx {
  readonly events: GameEvent[] = [];
  constructor(readonly s: GameState) {}

  ship(id: string): Ship {
    const sh = this.s.ships.find((x) => x.id === id);
    if (!sh) throw new Error(`unknown ship ${id}`);
    return sh;
  }

  d6(): number {
    if (this.s.scripted && this.s.scripted.length > 0) {
      this.s.rolls += 1;
      return this.s.scripted.shift()!;
    }
    const r = nextRandom(this.s.rng);
    this.s.rng = r.state;
    this.s.rolls += 1;
    return d6From(r.value);
  }

  /** Roll `n` dice, record one roll event and return the values. */
  roll(
    n: number,
    kind: RollKind,
    label: string,
    success?: (d: number) => boolean,
    shipId?: string,
  ): number[] {
    const dice: number[] = [];
    for (let i = 0; i < n; i++) dice.push(this.d6());
    this.emit({
      type: 'roll',
      kind,
      label,
      dice,
      success: success ? dice.map(success) : undefined,
      shipId,
    });
    return dice;
  }

  log(text: string, tone: LogLine['tone'] = 'info'): void {
    this.s.log.push({ text, tone });
    this.emit({ type: 'log' });
  }

  emit(e: EventBody): void {
    const frame: Frame = {
      ships: this.s.ships.map((sh) => ({ ...sh, criticals: sh.criticals.map((c) => ({ ...c })) })),
      turn: this.s.turn,
      logLen: this.s.log.length,
    };
    this.events.push({ ...frame, ...e } as GameEvent);
  }
}
