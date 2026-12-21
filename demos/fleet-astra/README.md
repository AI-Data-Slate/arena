# Wake Meridian

A solo tabletop fleet duel in deep orbit. Command the three ships of the Meridian Line against the Cinder Compact. A course determines where your miniature ends its move, which battery can bear and how many dice you bring to the attack.

## Play

Choose **Deploy fleet** for a battle against the admiral. **Watch battle** lets the two admirals fight, and **Take command** hands the Meridian ships back to you. The operation selector above the title switches between two theatres.

- **Cinder Relay** has a fixed signal station between two asteroid shoals.
- **Glasswake Drift** moves the station after each round scores. A diamond marks its next orbit.

Select a ready ship on the chart or its fleet card. Choose **Salvo**, **Brace** or **Burn**, then plot a port, straight or starboard course. The ghost shows the endpoint. A turn begins along the old heading, and a ship needs time to change speed.

Click a hostile miniature or select a target on the command deck. Clicking a target can preview a different helm setting if that brings it into arc. Review the firing solution and choose **Commit order**. A ship without a shot can still commit its move.

| Order | Movement and weapons |
| --- | --- |
| Salvo | Cruise and fire the full battery. |
| Brace | Slow down, restore up to two shield and fire one fewer die. |
| Burn | Increase speed and turn up to 24° farther. Weapons go offline for the activation. |

### The dice

Each die that equals or exceeds the threshold hits. Up to 180 km needs a 3+, up to 300 km needs a 4+, and longer shots need a 5+. The hit chance on the command deck is the probability of at least one hit from the whole pool.

- A cruiser carries its strongest battery on the broadside. A frigate’s prow lance reaches farther and ignores cover. A cutter’s forward torpedoes deal two damage per hit.
- The forward arc covers 39° on each side of the bow. The broadside extends to 143°. The stern is blind.
- Shooting into an enemy’s stern adds a die. A target inside a marked shoal raises the threshold by one. Compact ships gain a die at close range. Meridian ships carry more shielding.
- **Fleet focus** adds two dice to one attack per fleet per round. Rolling at least two sixes adds one point of damage. Shields absorb damage before hull.

### Winning

The fleets alternate ship activations. Each surviving ship acts once per round, and the opening side alternates between rounds. At round end, the fleet with more ships inside the relay ring captures one signal. A tie scores nothing.

Capture three signals or eliminate the opposing fleet. After seven rounds, signals decide the battle, followed by surviving hull and then a draw. The report includes the roll log, an exact replay, a rematch and a downloadable illustrated battle card.

### Controls

| Input | Action |
| --- | --- |
| Click or tap | Select a ship, course or target |
| 1, 2, 3 | Select a ready Meridian ship |
| A, S, D | Plot port, ahead or starboard |
| F | Toggle fleet focus |
| Enter | Commit the plotted order, or activate a focused control |
| P or Escape | Pause or resume. Escape also closes a dialog |
| M | Toggle sound |
| ? | Open the field manual |
| Magnifier, then drag | Zoom and pan the tactical chart |

The chart header toggles firing arcs. The transport controls pause the engagement and switch between normal and double speed.

## Build and run

From this directory, run the following commands.

```sh
npm run build
npm run dev
```

Open `dist/index.html` directly from disk, or serve the contents of `dist/` from any HTTP subpath. All illustrations, scripts and styles ship with the build. Audio uses local Web Audio oscillators and filtered noise.

- `?attract=1` starts a muted, hands-free battle. A report stays up for about five seconds before the next theatre begins.
- `?seed=example` fixes the gameplay randomness.
- `?operation=drift` selects Glasswake Drift.
- `window.__arena.getState()` exposes the showcase state.

Run `npm test` for the independent rules and replay checks. The supplied `npm run shot` command captures the title, spectator battle and mobile view when Chromium and a local HTTP listener are available.

## Design scope

I built two short operations around the same six miniatures. Both admirals evaluate legal courses, firing arcs, exposed sterns, shield recovery, incoming fire and relay position. The moving relay adds an intercept problem without adding another phase.

I chose exact replays and printable engagement records over a campaign or points-based fleet builder. The three fixed classes keep each activation legible and let a rematch start immediately.

The artwork is original to this game. The generation prompts and asset paths are in [ARTWORK.md](ARTWORK.md).
