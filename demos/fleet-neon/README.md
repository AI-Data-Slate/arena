# Iron Eclipse

**Iron Eclipse** is a turn-based tabletop space fleet battle game designed to feel like painted miniatures manoeuvring across an admiral's brass-and-starlight orbital chart.

## How to Play

1. **Choose Armada & Chart**: Pick either the **Solaris Compact** (heavy armored broadsides, strong regenerating shields) or the **Veylan Corsairs** (agile crescent raiders, armor-piercing prow lances, heavy torpedo salvos) across three tactical scenarios, or customize your 1,000-point taskforce in the **Fleet Requisition Dock**.
2. **Alternating Ship Activations**: Commanders alternate activating one ship at a time. Select a ready ship (click on the board or press `Tab`).
3. **Command Orders (`1–5`)**: Before plotting your course, choose a stance with clear trade-offs:
   - **1 · Standard Cruise**: Balanced speed and turn; shields recharge normally.
   - **2 · All Ahead Full**: `+45%` max speed and narrower turn (`×0.55`), at `+1` target number penalty to gunnery.
   - **3 · Burn Thrusters (Hard Turn)**: `×1.65` turn arc to whip broadsides around, at `−28%` max speed and `−1` battery die.
   - **4 · Lock On Targets**: `−1` to-hit target number (e.g. `4+ → 3+`) and ignores cover, at `−30%` speed and turn.
   - **5 · Brace for Impact**: Cannot fire this turn, but immediately recharges `+2` Shields and grants a `4+` armor save against incoming hull hits.
4. **Manoeuvre with Momentum**: Warships cannot stop dead. Hover inside the swept **movement fan** to preview your curved flight path, future firing arcs (**Prow**, **Port**, **Starboard**), and live hit odds on enemy ships before clicking to commit.
5. **Visible d6 Combat, Crits & Admiral's Seals**: Click highlighted targets in arc to roll visible six-sided dice on the tabletop tray. Standard hits land on **4+** (**3+** at Close Range ≤ 285u; **5+** at Long Range or through asteroid/nebula cover). Natural **6s** on unshielded hulls trigger **Critical Damage** (Thruster Rupture, Deck Fire, Shield Overload, Gunnery Hit, or Magazine Detonation). You begin each battle with **2 Admiral's Command Seals** — click **Reroll Misses** right on the Dice Tray to re-cast missed dice on a crucial salvo! Launch persistent **Torpedo Salvos** and shield-bypassing **Bomber Wings** that advance each turn and duel enemy Point Defense flak.
6. **Threat Inspection**: Hover any enemy ship on the war table to inspect its hull/shield stats, weapons, and projected firing-arc blind spots.
7. **Victory**: Control orbital **Relay Beacons** (`+10` to `+20` VP/turn) and sink enemy warships to reach the scenario VP target first or destroy the opposing fleet.

### Shortcuts
- `Tab`: Cycle ready ships
- `1–5`: Select command order
- `Enter`: Fire all remaining in-arc weapons on active ship
- `Space`: Hold fire / end activation
- `M`: Toggle synthesized WebAudio sound

## What Was Built

- **Original Tabletop Engine & Ruleset**: Deterministic seeded PRNG (`Mulberry32` + FNV-1a) separated cleanly from visual effects so `?seed=` replays are 100% reproducible.
- **Two Asymmetric Factions & 8 Custom Miniature Ship Classes**:
  - *Solaris Compact*: Aurelia Dreadnought, Helios Battlecruiser, Aegis Fleet Carrier, Cavalier Frigate.
  - *Veylan Corsairs*: Nightveil Sovereign, Scythe Hunter, Wraith Torpedo Cruiser, Fang Corvette.
- **Direct On-Board Manoeuvre & Firing-Arc Previews**: Tangent-continuous quadratic Bezier trajectories with live ghost firing arcs, enemy target highlights, kill/shield-break odds, and ship inspection cards.
- **Tactical Terrain & Objectives**: Ringed planets with Line-of-Sight blocking and Gravity Slingshot wells (`+65u` boost), Asteroid Belts (cover + high-speed navigation hazard), Ion Nebulae (cover + `+2` shield recharge), and capturable Relay Beacons.
- **Persistent Ordnance & Critical Table**: Lead-aimed Torpedo Salvos, target-tracking Bomber Wings, Point Defense flak interception, and 5 critical damage effects.
- **Tactical AI Admiral**: Samples `(Order × Speed × Turn)` candidate manoeuvres to line up multi-arc broadsides, focus crippled targets, dodge torpedoes, capture beacons, and use Brace when focused.
- **Fleet Requisition Dock (1,000 pts)** & **3 Handcrafted Scenarios** (*Eclipse Relay*, *The Shattered Belt*, *Twin Well Corridor*).
- **Procedural Canvas Art & WebAudio Synthesizer**: Multi-layered warship miniatures on arc-notched tabletop bases, laser lances, macro-battery salvos, shield ripples, ship hulks, and synthesized cannon/lance/dice/explosion audio (muted by default in `?attract=1`).

## What Was Cut

- **Multi-mission branching campaign & persistent veteran crews**: Cut to focus time on core tactical clarity, AI positioning strength, visual craft, and responsive direct control.
- **Boarding actions & fighter-vs-fighter dogfight micro**: Simplified strike craft to Bombers vs. automated Point Defense flak so turns remain brisk and legible on a single screen.
- **Replay scrubber / turn-by-turn VCR playback**: Cut in favor of deterministic seeded attract mode (`?attract=1&seed=<s>`) and instant rematches.

## Development

```bash
npm run dev    # local dev server
npm run build  # typecheck + production build into dist/
npm run shot   # build and capture verification screenshots in shots/
```
