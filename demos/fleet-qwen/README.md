# Ember Lanes

A turn-based tabletop space fleet duel you play in the browser. Two fleets of heavy ships —
the shielded **Verdance Compact** and the armour-heavy **Meridian League** — fight over three
relay spires on a hex star map with asteroids, a dead moon and nebula cover. You command one
fleet against an AI admiral across eight turns.

Everything here is original and made in code: hex map, ships, effects, dice, sound
(WebAudio synthesis) — no assets, no network at runtime.

## How to play

1. **Orders.** Click one of your ships. Blue hexes show where it can go — ships are heavy:
   every 60° turn costs 1 movement point, and each hex of straight flight costs 1 too.
   Click a blue hex to commit a course; click the ship again to hold.
2. **Fire lanes.** With a ship selected, click an enemy to assign its guns. The side panel shows
   every weapon's dice, hit threshold and expected damage *before* you commit.
3. **End turn.** Press END TURN (or Space). Courses execute, volleys resolve with visible dice,
   then the enemy admiral moves and fires.
4. **Winning.** Hold the three spires for eight turns, or annihilate the enemy fleet.
   At turn 8 the side controlling more spires wins.

Key rules that create the decisions:

- **Facing and arcs.** Bow lances fire only ahead; broadside batteries fire only from the sides,
  so bringing them to bear costs the movement you needed. Turrets fire anywhere at close range.
- **Dice on the table.** Hit on 4+, +1 at close range, −1 at long range, −1 against a nebula
  target, −1 if you steamed hard this turn. A natural 6 is a critical (double damage).
  Torpedoes (range 3–6, 3 damage, ignores nebulae) can be shot down by point-defense turrets.
- **Terrain.** Asteroids and the dead moon block line of fire; nebulae hide ships.

Controls: click to select / order / target · N next ship · Space end turn · M mute · H rules ·
Esc deselect. Sound is synthesised and starts muted on the title screen (toggle top-right).

## What I built

- Hex-grid movement with facing, momentum cost, firing arcs, range bands and line of sight.
- Readable combat odds panel per weapon, visible dice with hit/critical/intercept outcomes.
- Two asymmetric factions (Verdance: shields + lances; Meridian: armour + batteries + torpedoes),
  six ship classes from corvettes to grand ships.
- Objective map: three capturable relay spires, asteroids, nebulae, a dead moon.
- Deterministic AI admiral that manoeuvres for spires, focuses damaged ships and repositions
  for arcs; `?attract=1` runs AI-vs-AI with no input, `?seed=<s>` fixes all randomness.
- Title screen with faction choice, one-screen how-to-play, result screen with rematch /
  same-seed replay, battle log, synthesised sound with mute, mobile layout.
- `window.__arena.getState()` reporting screen / turn / result for the harness.

## What I cut

- Fleet builder and campaign modes (depth over breadth — one polished scenario instead).
- Fighters/bombers and boarding parties; torpedoes + point defense carry the "more than guns" role.
- Camera controls (fixed board framing the whole theatre) and replays beyond same-seed rematch.
- Multiple scenarios — the spire map is the one scenario, tuned for an 8-turn arc.

## Dev

```sh
npm run build   # static site in dist/
npm run shot    # screenshots via the harness capture tool
```