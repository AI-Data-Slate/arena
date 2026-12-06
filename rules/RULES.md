# Void War Rules v0.1

> Copyright 2026 AI Data Slate. Licensed under the
> [Creative Commons Attribution 4.0 International License (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
> You may share and adapt this text for any purpose if you give credit to "Void War Rules v0.1,
> AI Data Slate" and link the license.
>
> Void War is an original game written from genre-standard mechanics. It is not affiliated with
> or endorsed by any other game publisher and uses no other game's text, names or statistics.

Two fleets fight on a flat starfield for six turns. All randomness is six-sided dice (d6). Ship
statistics and the preset fleets are in [`fleets.json`](fleets.json), which validates against
[`fleets.schema.json`](fleets.schema.json). Where this text and the data disagree, the data wins
for numbers and this text wins for procedure.

Key words: **must**, **may**, and **cannot** are binding. Notes in _italics_ are explanation only.

## 1. Board, units and geometry

### 1.1 Board

- The board is a rectangle **60 units wide (x) by 40 units tall (y)**. The origin (0, 0) is the
  top-left corner; x grows to the right, y grows downward.
- v0.1 has no terrain. Line of sight is always clear; ships never block movement or fire.
- Ships are points located at their centre. Ships may overlap.
- A ship's centre can never leave the board: `0 <= x <= 60` and `0 <= y <= 40`.

### 1.2 Units

A **unit** is one token on the board. There are two unit kinds:

| Kind     | Classes in v0.1  | Notes                                                                 |
| -------- | ---------------- | --------------------------------------------------------------------- |
| Capital  | Cruiser, Battleship | One ship. Can be crippled, suffers criticals, becomes a hulk or explodes. |
| Squadron | Escort squadron  | Three escorts on one token. Hits = escorts remaining. No criticals, never crippled. |

Every unit has these statistics (see `fleets.json`):

| Stat            | Meaning                                                                    |
| --------------- | -------------------------------------------------------------------------- |
| `points`        | Value for scoring.                                                         |
| `hits`          | Starting hull points. For a squadron, the number of escorts (always 3).    |
| `speed`         | Maximum distance moved per activation, in units.                           |
| `turns`         | Maximum number of 45° turns per activation.                                |
| `turnDistance`  | Units the unit must move straight before each turn (see 4.3).              |
| `shields`       | Hits absorbed per game turn (see 6.4).                                     |
| `armour`        | `prow`, `flank` and `aft` values; the d6 score a battery die needs to hit. |
| `leadership`    | Ld, used for special orders (see 5).                                       |
| `weapons`       | List of batteries and lances, each with `strength`, `range` and `arcs`.    |

### 1.3 Heading

- A unit's **heading** is one of eight compass values in degrees: 0, 45, 90, 135, 180, 225, 270,
  315. **0 points toward y = 0 (up the screen)** and values grow clockwise, so 90 points toward
  x = 60 (right) and 270 toward x = 0 (left).
- Moving 1 unit along heading `h` changes the position by `dx = sin(h)`, `dy = -cos(h)`.
  Diagonal steps therefore move about 0.707 on each axis. Positions are real numbers; do not round
  them to a grid (round only for display).

### 1.4 Distance and range

Distance is the straight-line (Euclidean) distance between two centres. A target is **in range**
of a weapon when `distance <= range`. It is at **long range** when `distance > range / 2`.

### 1.5 Arcs

Every unit has four 90° fire arcs centred on its heading. To find which arc of unit **A** contains
point **P**:

1. Compute the compass bearing from A to P: `bearing = atan2(Px - Ax, -(Py - Ay))` in degrees,
   normalised to `[0, 360)`. (This uses the same 0 = up, clockwise convention as headings.)
2. Compute the relative bearing `r = (bearing - A.heading)` normalised to `[0, 360)`.
3. Classify:

| Arc         | Relative bearing `r`              |
| ----------- | --------------------------------- |
| `prow`      | `r <= 45` or `r >= 315`           |
| `starboard` | `45 < r < 135`                    |
| `aft`       | `135 <= r <= 225`                 |
| `port`      | `225 < r < 315`                   |

Boundaries are fixed: the exact 45° and 315° lines belong to the prow, the exact 135° and 225°
lines belong to the aft. If two centres coincide (distance 0), the point is in the prow arc.

A weapon can fire at a target only if the target's centre is in one of the weapon's `arcs` and in
range.

### 1.6 Aspect

When a unit is fired on, find which arc **of the target** contains the **shooter**:

| Shooter is in target's... | Aspect  | Armour used    | Battery start column |
| ------------------------- | ------- | -------------- | -------------------- |
| `port` or `starboard`     | abeam   | `armour.flank` | 1                    |
| `prow`                    | closing | `armour.prow`  | 2                    |
| `aft`                     | away    | `armour.aft`   | 2                    |

## 2. Setup

1. The player chooses **Imperial** or **Traitor**. The AI plays the other side.
2. Each side uses its preset fleet from `fleets.json` (`fleets[]`). Every unit starts at the
   listed `x`, `y`, `heading`, with full hits, zero blast markers and no criticals.
3. Each fleet names one unit as its **flagship**.
4. The game begins at turn 1. All dice come from one seeded pseudo-random number generator (see
   the bake-off contract); with the same seed and the same inputs the game must replay exactly.

## 3. Turn sequence

The game lasts at most **6 turns**. Each turn:

1. **Initiative.** Each side rolls 1d6 (Imperial first, then Traitor). Re-roll ties. The higher
   roll has the initiative this turn.
2. **Activations.** The side with initiative activates one of its unactivated, undestroyed units.
   Then the other side activates one. Sides keep alternating. When one side has no unactivated
   units left, the other side activates all its remaining units one after another.
3. **End phase** (after every unit has activated): resolve in this order:
   1. Fires (7.3), Imperial units first, then Traitor, each in fleet order.
   2. Repair rolls (7.4) in the same order.
   3. Remove all blast markers from every unit (shields recharge).
   4. Check victory (9). If this was turn 6, the game ends and is scored. Otherwise the turn
      counter increases by one.

Destroyed units do not activate. A unit destroyed before its activation simply loses it.

### 3.1 Activation

A unit's activation always goes in this order:

1. **Order** (optional): attempt one special order (5). Only allowed before the unit has moved or
   turned.
2. **Move** (4).
3. **Shoot** (6): each working weapon may fire once.
4. **End activation.** The unit is marked as activated for this turn.

Once a unit fires any weapon its movement is over; it cannot move or turn again this activation.

## 4. Movement

### 4.1 Distance

- A unit must move **at least half its current speed, rounded down** (`minMove = floor(speed / 2)`)
  and at most its current speed (`maxMove = speed`).
- Movement is made in **steps of exactly 1 unit** straight ahead along the current heading.
- A step that would put the centre off the board is not allowed. If the board edge stops a unit
  before it reaches `minMove`, the minimum is waived.

### 4.2 Finishing the move

A unit cannot fire until it has moved at least `minMove` (or the board edge waived the minimum).
If the activation is ended before `minMove` is reached, the unit first moves straight ahead
automatically, one step at a time, until it has reached `minMove` or the board edge.

### 4.3 Turning

- A turn changes the heading by exactly 45° to port (`heading - 45`) or starboard
  (`heading + 45`), normalised to `[0, 360)`. Turning does not move the unit.
- A unit may make at most `turns` turns per activation.
- Before **each** turn the unit must have moved at least `turnDistance` straight units since the
  start of its activation or since its previous turn, whichever is later.
- Turns may happen at any point of the move, including after the last step, as long as the unit
  has not fired.

### 4.4 Current speed

Current speed is the unit's `speed`, then:

1. minus 2 for each unrepaired Engines critical (minimum 1);
2. halved, rounded down, if the unit is crippled (minimum 1);
3. plus the All Ahead Full bonus (5.1), if that order is in effect.

## 5. Special orders and Leadership

Before moving, a unit may attempt **one** special order. Roll **2d6**: if the total is **less than
or equal to** the unit's current Leadership, the order succeeds and lasts until the end of this
activation (Brace for Impact lasts longer, see below). If the roll fails, the unit activates
normally and cannot attempt another order this activation.

Current Leadership = `leadership`, minus 1 if crippled, minus 2 for each unrepaired Bridge
critical (minimum 2).

| Order                     | Effect                                                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **All Ahead Full**        | Roll 1d6 and add it to current speed. `minMove` becomes the speed before the bonus. No turns allowed. Batteries shift +1 column; lances cannot fire. |
| **Come to New Heading**   | `turns + 1` for this activation, and `turnDistance` is 0. Batteries shift +1 column.                                   |
| **Lock On**               | No turns allowed. When shooting, re-roll every battery or lance die that missed, once.                                 |
| **Brace for Impact**      | The unit cannot fire this activation. Until the start of its next activation, roll 1d6 for each hull hit it would take: on 4+ that hit is ignored (it does no damage and causes no critical). |

## 6. Shooting

Choose a target for each weapon that can fire (1.5). Different weapons may pick different
targets. Resolve each weapon completely before the next. Weapons disabled by a Weapons critical
cannot fire. Hulks and destroyed units cannot be targeted.

For a squadron, a weapon's strength is **`strength` x escorts remaining** (its current hits).

### 6.1 Batteries

1. **Firepower** = weapon strength (times escorts remaining for a squadron).
2. **Column:** start from the aspect column (1.6), then add +1 for each of these that applies:
   - the target is at long range for this weapon;
   - the target is a squadron;
   - the shooter is crippled;
   - the shooter has one or more blast markers;
   - the shooter is under All Ahead Full or Come to New Heading.

   A column above 4 counts as column 4.
3. Look up the **number of dice** in the battery table.
4. Roll that many d6. Each die that scores **at least the target's armour** for the aspect is a
   hit. A 6 always hits.

**Battery table** (dice to roll):

| Firepower | Col 1 | Col 2 | Col 3 | Col 4 |
| --------: | ----: | ----: | ----: | ----: |
|         1 |     1 |     1 |     1 |     1 |
|         2 |     2 |     2 |     1 |     1 |
|         3 |     3 |     3 |     2 |     1 |
|         4 |     4 |     3 |     2 |     1 |
|         5 |     5 |     4 |     3 |     2 |
|         6 |     6 |     5 |     3 |     2 |
|         7 |     7 |     6 |     4 |     2 |
|         8 |     8 |     6 |     4 |     2 |
|         9 |     9 |     7 |     5 |     3 |
|        10 |    10 |     8 |     5 |     3 |
|        11 |    11 |     9 |     6 |     3 |
|        12 |    12 |     9 |     6 |     3 |
|        13 |    13 |    10 |     7 |     4 |
|        14 |    14 |    11 |     7 |     4 |
|        15 |    15 |    12 |     8 |     4 |
|        16 |    16 |    12 |     8 |     4 |

For firepower above 16, column `c` gives `ceil(F x m)` with `m` = 1, 3/4, 1/2, 1/4 for columns
1 to 4. _The table is exactly that formula; use the table when in doubt._

### 6.2 Lances

Roll **one d6 per point of strength** (times escorts remaining for a squadron). Each die scoring
**4 or more** is a hit, whatever the target's armour, aspect or range. Lances ignore the column
shifts.

### 6.3 Re-rolls

Lock On (5) re-rolls each missed die once; the re-roll result replaces the original. A die can be
re-rolled at most once.

### 6.4 Shields and blast markers

Apply a weapon's hits one at a time, **sorting the hit dice from lowest to highest value**:

1. While the target has fewer blast markers than its `shields`, the hit is absorbed: place one
   blast marker on the target. It does no damage.
2. Otherwise the hit reaches the hull. If the target is Braced, roll 1d6: on 4+ the hit is
   ignored. If not ignored, the target loses 1 hit point.
3. If a hull hit came from a die showing **6** and the target is a capital ship, it also suffers a
   **critical** (7.1).

Blast markers stay until the end phase. _Sorting lowest first means the shields soak the weakest
dice and sixes are the most likely to reach the hull._

### 6.5 Worked example: battery fire

The Imperial Dominion cruiser (port broadside, strength 8, range 25) fires at the Traitor
Severance cruiser 18 units away. The Imperial cruiser lies in the Severance's starboard arc, so
the aspect is **abeam**: start at column 1 and use flank armour 5. 18 is more than 25 / 2 = 12.5,
so long range adds +1: **column 2**. Firepower 8 in column 2 gives **6 dice**.

Rolls: `6, 5, 3, 1, 2, 6`. Dice of 5 or more hit: `6, 5, 6` = **3 hits**. Sorted: `5, 6, 6`.
The Severance has shields 2 and no blast markers: the 5 and the first 6 are absorbed (2 blast
markers). The second 6 reaches the hull: the Severance drops from 8 to 7 hits and, because the
die was a 6, rolls on the critical table. It rolls a 3: **Engines** (speed 9 becomes 7).

### 6.6 Worked example: lance and squadron

A Traitor Hexfang raider squadron with 3 escorts left fires its prow battery (strength 2 per
escort, range 25) at an Imperial Sentinel squadron 10 units away. The shooter lies in the
Sentinels' prow arc: **closing**, column 2. Short range: no shift. The target is a squadron: +1,
**column 3**. Firepower 2 x 3 = 6, column 3: **3 dice** against armour 5. Rolls `5, 4, 6`:
2 hits. The Sentinels have shields 1: the 5 is absorbed, the 6 destroys one escort (hits 3 to 2).
Squadrons do not suffer criticals.

Next, the Traitor Malice battleship fires its port lance (strength 2) at the same squadron:
**2 dice**, hitting on 4+. Rolls `4, 2`: 1 hit. The Sentinels already carry 1 blast marker equal to
their shields of 1, so the hit reaches the hull: 2 escorts become 1.

### 6.7 Worked example: Leadership

The Imperial Bastion battleship (Ld 8) attempts Lock On. It rolls 2d6 = 5 + 4 = 9. 9 is more
than 8: the order fails. The battleship moves and fires normally and cannot try again this
activation. Had it rolled 3 + 4 = 7, Lock On would succeed: it could not turn, and every battery
and lance die that missed would be re-rolled once.

## 7. Damage

### 7.1 Critical table (capital ships only)

Roll 1d6 for each critical:

| d6  | Critical      | Effect                                                                                     |
| --- | ------------- | ------------------------------------------------------------------------------------------ |
| 1-2 | **Fire**      | Place a fire marker. Resolved in the end phase (7.3).                                       |
| 3   | **Engines**   | Speed -2 (minimum 1). Stacks.                                                              |
| 4   | **Weapons**   | The first weapon in the unit's `weapons` list that is not already disabled is disabled. If all are disabled, no further effect. |
| 5   | **Bridge**    | Leadership -2 (minimum 2). Stacks.                                                          |
| 6   | **Hull breach** | The unit loses 1 further hit point immediately. This loss ignores shields and causes no further critical. |

### 7.2 Crippled

A capital ship is **crippled** while its current hits are **at most half its starting hits,
rounded down** (`hits <= floor(maxHits / 2)`). A crippled ship: halves its speed (4.4), shifts
its batteries +1 column (6.1) and has Leadership -1 (5). Squadrons are never crippled.

### 7.3 Fires

In the end phase roll 1d6 for each fire marker on a unit: on **4+** the fire is put out (remove
the marker). On **1-3** the unit loses 1 hit point (ignores shields, causes no critical) and the
marker stays.

### 7.4 Repairs

In the end phase roll 1d6 for each unrepaired Engines, Weapons and Bridge critical: on a **6** it is
repaired and its effect ends. Hull breaches are never repaired.

### 7.5 Destroyed

A unit at **0 hits** is destroyed.

- A **squadron** is removed from the board.
- A **capital ship** rolls 1d6: on **1-3** it becomes a **drifting hulk** (stays on the board,
  never acts, cannot be targeted). On **4-6** it **explodes**: every other unit (either side, not
  hulks) whose centre is within **3 units** takes **1 hit**, applied as in 6.4 (shields absorb it;
  it causes no critical). Explosions can chain.

Hulks and exploded ships both count as destroyed for victory and scoring.

## 8. Fleets

The preset fleets in `fleets.json` are near-equal in points. _Imperial ships have armoured prows,
heavy broadsides and a prow nova lance. Traitor ships are faster, with longer-range batteries,
more lances and weaker prows._ Unit `id`s in `fleets.json` (for example `imp-bs`) are the
canonical identifiers for the unit.

## 9. Victory

Check victory after every weapon is resolved (including any explosions it caused) and at step 4
of the end phase.

1. **Flagship destroyed:** if one side's flagship is destroyed, the other side wins immediately.
2. **Annihilation:** if every unit of one side is destroyed, the other side wins immediately.
3. If both sides meet a condition at the same check, the game is a **draw**.
4. **Turn limit:** after the end phase of turn 6, each side scores victory points for the enemy
   units it damaged:
   - destroyed unit: its full `points`;
   - crippled (but not destroyed) capital ship: `floor(points / 2)`;
   - squadron not destroyed: `floor(points x escortsLost / 3)`.

   The side with more victory points wins. Equal scores are a draw.

## 10. Quick reference

| Thing             | Rule                                                                 |
| ----------------- | -------------------------------------------------------------------- |
| Board             | 60 x 40, origin top-left, heading 0 = up, clockwise                  |
| Move              | 1-unit steps, `floor(speed/2)` to `speed`; 45° turns after `turnDistance` |
| Order test        | 2d6 <= Ld                                                            |
| Battery hit       | d6 >= armour (prow / flank / aft by aspect), 6 always hits           |
| Lance hit         | d6 >= 4                                                              |
| Shields           | Absorb lowest hit dice first, one blast marker each                   |
| Critical          | Hull hit from a 6 on a capital ship                                  |
| Crippled          | hits <= floor(maxHits / 2)                                           |
| Destroyed capital | 1-3 hulk, 4-6 explode (1 hit to units within 3)                      |
| Game end          | Flagship lost, side annihilated, or after turn 6 on points           |
