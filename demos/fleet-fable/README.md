# Ironwake

A tabletop space fleet battle for one admiral. Two fleets of miniatures face each other across a
star map; ships are heavy, dice are visible, and every activation asks for a real decision.

Everything is original and made in code: rules, factions, ship art (canvas paths), effects and
sound (WebAudio synthesis). No assets, no network, one small JS bundle.

## How to play

Fleets alternate **one ship at a time**. Each ship acts once per round.

1. **Pick a ship** with a pulsing base (click it, its roster card, or press Tab).
2. **Choose an order** (optional). You get **3 orders per round**, 2 if your flagship is dead.
   - *Flank Speed* — +50% move and a wider turn, guns at half dice.
   - *Lock On* — re-roll every missed die, but the helm is nearly locked.
   - *Brace* — save each hull hit on 4+ until the ship's next activation, guns at half dice.
3. **Move**: click inside the blue fan. Ships must keep way on and swing in an arc; the ghost
   shows exactly where the hull ends up, what its arcs will cover and the odds on every enemy it
   would bear on.
4. **Fire**: click a marked enemy to fire *every weapon that bears* on it. The label over each
   target shows dice, the number needed and expected damage; hover for the exact chance to hurt
   and to kill. Ships with enemies on both beams can fire two broadsides at two targets.
5. **End the activation** (Space). The enemy admiral then activates one ship.

Dice are d6, all rolled in the tray:

- Batteries hit on **4+**, or **3+** inside half range. Escorts at long range are +1 harder, a
  target inside a nebula is +1 harder, and **raking a ship's stern is −1 easier**.
- **Shields** soak the first battery hits *each round*, so concentrating fire pays.
- **Lances** always hit on 4+ and ignore shields.
- Each natural 6 that damages the hull causes a **critical**: fire, engines, a weapon knocked
  out, shields down, or a magazine hit. Damage control rolls at the end of each round.
- **Torpedoes** run straight ahead along the dashed track, sprint again at the end of every
  round, ignore shields and hit the first ship they meet — friend or foe. **Bombers** home on the
  target you name. Flak dice (5+) thin both out before they attack.
- Asteroids and the planet block movement and line of fire.

**Winning**: break the enemy fleet (reduce it to a quarter of its starting hull) or destroy it.
After round 8 the fleet with more of its hull left holds the field.

Keys: `1-4` orders · `Space` end activation · `T` torpedoes · `B` bombers · `Tab` next ship ·
`M` sound · `H` help. Touch works too: tap to place the ghost, then *Confirm move*.

## The fleets

- **Hesperan Concord** — line of battle. A Bastion battleship, two Warden cruisers, two Lantern
  frigates. Deep shields and big broadsides on slow hulls; wants enemies on its beams.
- **Ember Throne** — prow strike. A Pyre carrier with bomber wings, two Talon strike cruisers,
  three Cinder raiders. Shield-piercing prow lances, torpedo spreads, fast and fragile.

Headless AI-versus-AI runs over 20 seeds come out close to even (12–8 on the default battlefield).

## URL parameters

- `?attract=1` — AI versus AI, no input, loops forever, sound muted.
- `?seed=anything` — fixes the battlefield and every die. The rules engine never touches
  `Math.random`; only particles do.
- `window.__arena.getState()` reports `screen`, `turn`, `over`, `winner`.

## What I built

- `src/rules.js` — a pure, deterministic rules engine (movement, arcs, exact odds, criticals,
  ordnance, round structure) and the AI admiral, which scores candidate poses for expected damage
  dealt and taken, stern exposure, torpedo tracks and torpedo opportunities.
- `src/render.js` — the star map, procedurally drawn ships and battlefield, movement and arc
  previews, and the event playback: tracers, lances, shield flares, hull breakups.
- `src/main.js` — screens, HUD, dice tray, input, attract loop. `src/audio.js` — synthesised sound.
- A battlefield generated from the seed: planet, asteroid clusters and nebulae differ each battle,
  with four presets on the title screen (uncharted, open void, asteroid belt, veil nebula).
- Wreck markers stay where ships die, and the title screen runs a live AI battle behind the menu.

## What I cut

Fleet builder with points, campaign, objective-based scenarios, boarding actions, and a replay
viewer (a seed in the address bar replays the same battlefield and dice instead). I chose to spend the hour on one battle that reads clearly and feels good to play
rather than on breadth.

## Develop

```
npm run build   # static site in dist/
npm run shot    # screenshots in shots/
node sim.mjs    # headless AI-vs-AI balance check
```
