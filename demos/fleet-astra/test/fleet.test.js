import test from "node:test";
import assert from "node:assert/strict";
import {
  battle,
  chooseAI,
  execute,
  advance,
  plan,
  lookup,
  ready,
  nextRelay,
  zoneCounts,
  alive,
  LIMIT,
} from "../src/rules.js";

function fight(seed, theatre, recording) {
  const g = battle(seed, theatre),
    tape = [];
  let status;
  do {
    const command = recording?.[tape.length];
    const p = command
      ? plan(
          g,
          lookup(g, command.ship),
          command.order,
          command.helm,
          command.target,
          command.focus,
        )
      : chooseAI(g);
    assert(ready(g).some((s) => s.id === p.ship));
    const e = execute(g, p, command?.rolls);
    tape.push({
      ship: p.ship,
      order: p.order,
      helm: p.helm,
      target: p.shot?.target || null,
      focus: p.focus,
      rolls: e.rolls,
    });
    status = advance(g);
    assert(g.round <= LIMIT);
    assert(tape.length <= LIMIT * 6);
    for (const s of g.ships) {
      assert(s.hull >= 0 && s.hull <= s.hp);
      assert(s.guard >= 0 && s.guard <= s.shield);
    }
  } while (status !== "result");
  return {
    tape,
    round: g.round,
    winner: g.winner,
    score: g.signals,
    stats: g.stats,
    hulls: g.ships.map((s) => s.hull),
  };
}
test("seeded engagements finish and their recorded dice reproduce the full outcome", () => {
  for (const theatre of [0, 1])
    for (const seed of ["gate", "show", "écho", ""]) {
      const played = fight(seed, theatre);
      assert.deepEqual(fight(seed, theatre), played);
      assert.deepEqual(
        fight("independent replay RNG", theatre, played.tape),
        played,
      );
    }
});
test("focus is spent on firing and a burn keeps it in reserve", () => {
  const g = battle("forecast"),
    s = g.ships[0],
    base = plan(g, s);
  const focused = plan(g, s, "salvo", 0, base.shot.target, true);
  assert.equal(focused.shot.dice, base.shot.dice + 2);
  assert.equal(plan(g, s, "burn", 0, null, true).focus, false);
  const target = lookup(g, focused.shot.target);
  const e = execute(g, focused, Array(focused.shot.dice).fill(6));
  assert.equal(g.focus[0], false);
  assert.equal(e.critical, true);
  assert.equal(e.damage, focused.shot.dice * focused.shot.power + 1);
  assert.equal(e.blocked, e.previous.guard);
  assert.equal(alive(target), target.hull > 0);
});
test("the drift relay scores its current position before advancing to the next orbit", () => {
  const g = battle("intercept", 1),
    next = nextRelay(g),
    s = g.ships[0];
  g.ships.forEach((ship) => {
    ship.spent = true;
    ship.x = 55;
    ship.y = 55;
  });
  s.x = g.relay.x;
  s.y = g.relay.y;
  assert.deepEqual(zoneCounts(g), [1, 0]);
  assert.equal(advance(g), "round");
  assert.deepEqual(g.signals, [1, 0]);
  assert.deepEqual(g.relay, next);
  assert.equal(g.side, 1);
  assert.equal(ready(g).length, 3);
});
