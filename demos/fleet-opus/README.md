# Ironwake — Battle for the Kessa Reach

A turn-based tabletop fleet battle in the browser. Two battle lines of heavy warships meet over a
ringed world: you command one fleet against an AI admiral. Ships carry their momentum, guns only
bear where they point, and every volley is a handful of visible dice whose odds you can read
before you commit.

Everything (ships, planet, asteroids, nebulae, effects, dice, sound) is drawn or synthesised in
code. No assets, no network.

## How to play

1. **Alternate activations.** Sides take turns activating one ship at a time (initiative swaps
   each round). Click one of your glowing ships.
2. **Order (optional).** Spend one of your 3 command points (2 if your flagship is lost):
   - **Flank Speed**: extra acceleration step; guns fire at +1 to the hit number.
   - **Come About**: turn up to 3 steps at any speed, but no acceleration.
   - **Lock On**: every gun hits 1 easier; hold speed and make gentle turns only.
   - **Brace**: double shields until the ship activates again; guns roll half dice.
3. **Helm.** Pick a ghost chevron: slow (violet), hold (cyan) or accelerate (green), then turn.
   **Hard turns are only possible while slowing down.** Orange means through an asteroid field
   (2 dice, each 1 deals 1 hull). Hover a chevron to see the ghost hull, your firing arcs from
   there, and expected damage against every enemy you could hit. Ships can't end a move on top
   of another ship. Hover any ship to see its firing arcs (threat zones).
4. **Fire.** Red-ringed enemies are in arc and range. Hover for the exact odds per weapon
   (dice, hit number, shields, expected hull damage, kill chance); click to fire every gun that
   bears. Space ends the activation.
5. **Dice.** Hit on 3+ close, 4+ mid, 5+ long range (torpedoes and strike craft: always 4+).
   +1 if the target sits in a nebula or asteroid field. Shields soak one normal hit each and stay
   down until next round, so focus fire pays. Lances pierce shields. Nebulae short out shields.
   A 6 is a **critical**: 2 hull, ignores shields, and rolls an effect (fires aboard, engines hit,
   battery wrecked, shield generator, magazine breach).
6. **Victory.** Destroy the enemy fleet, or lead on VP after round 8: ship points destroyed
   plus 1 VP per beacon you hold (alone, within its ring) at each round end.

Keys: `0`–`4` orders, `Space` end activation, `Esc` deselect, `M` mute. The `1× ▸` button
in the top bar doubles animation speed.

## The two fleets

- **Concord Line** (blue): Bulwark battleship (flagship), two Vigil cruisers with torpedo salvos,
  two Kestrel frigates. Thick shields and big 4–6 dice broadsides. They want to be side-on.
- **Cinder Pact** (red): Pyre lance dreadnought (flagship), Brand carrier with strike craft that
  attack in any direction, three fast Cinder raiders. Narrow forward lances that ignore shields.
  They want to point their noses at you.

Balance was tuned by simulating hundreds of AI-vs-AI battles with the pure rules module; the
final ruleset comes out roughly even (61/59 over the last 120-battle run).

## What I chose to build

- An original alternate-activation ruleset with momentum movement on a constant-curvature arc,
  four firing arcs, range bands, shield depletion, crits and command points.
- Direct on-board control: ghost chevrons for every legal manoeuvre, arc wedges, line-of-fire
  previews with expected damage, and per-weapon odds tooltips before you fire.
- A visible dice tray for every attack and every asteroid crossing, colour-coded hits, misses
  and gold criticals, followed by the shots themselves: staggered broadside tracers, lance beams,
  strike craft swarms, torpedoes, shield flares, hull flashes, fires, smoke and ships that break
  in two and drift as burning wrecks.
- An AI admiral that scores every order × manoeuvre for damage it can deal now, the danger of
  enemy arcs it will sit in, cover, hazards, beacons and its next-turn momentum, then chooses
  targets by expected damage and kill chance.
- A planet that blocks fire, asteroid fields (cover + collision dice), nebulae (cover, but no
  shields) and three scoring beacons, laid out point-symmetrically from the seed.
- Title screen (with a silent AI battle playing behind it) offering both factions and a
  how-to-play panel, in-game help, result screen with stats, "ship of the battle", rematch and
  switch sides. Synthesised WebAudio sound with mute, and a 2× speed toggle.
- The battle log and score only reveal an outcome once its animation has played, so the dice
  and the shots tell the story first.
- `?attract=1` AI-vs-AI loop with an action camera; `?seed=` makes battles reproducible.

## What I cut

Fleet builder and points-limited lists, multiple scenarios and a campaign, replays, ramming and
boarding actions, persistent torpedo tokens that move between turns, and per-weapon target
splitting (a click fires every gun that bears on that target).
