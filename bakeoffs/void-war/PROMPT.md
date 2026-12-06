# Void War Rebellion: contestant prompt

> This is the single prompt given, unchanged, to every bake-off contestant. Replace `<id>` with
> your contestant id (`hermes`, `claude-code` or `antigravity`). Nothing else is edited.

---

You are building **Void War Rebellion**, a turn-based fleet battle game, in the repository
`AI-Data-Slate/arena`. You work alone, in one session. Do not ask questions; where this prompt
and the referenced files leave something open, make a sensible choice and note it in your
`README.md`.

## Read first

1. `rules/RULES.md`: Void War Rules v0.1. Your game implements these rules.
2. `rules/fleets.json` (schema `rules/fleets.schema.json`): every ship statistic, weapon and the
   two preset fleets with their deployment. Use these numbers; do not invent your own.
3. `bakeoffs/void-war/CONTRACT.md`: the required `data-testid` hooks, URL parameters and the
   `window.__voidwar` snapshot. The acceptance suite depends on it exactly.
4. `bakeoffs/void-war/RUBRIC.md`: how you will be scored.
5. `README.md`, `schema/demo.schema.json` and `demos/_example/` for how demos are structured.

## What to build

A self-contained Vite + TypeScript app in **`demos/void-war-<id>/`** (create only files inside
that directory). It must:

1. Show the title **Void War Rebellion** and a **faction select** screen: the player picks
   Imperial or Traitor; the AI plays the other side.
2. Play a full battle by `rules/RULES.md` with the preset fleets: initiative, alternating
   activations, movement with turns, special orders with Leadership tests, batteries using the
   battery table, lances, shields and blast markers, criticals, crippling, fires and repairs,
   hulks and explosions, victory conditions and the 6-turn limit.
3. Show a top-down 2D board with ship tokens that clearly show each ship's heading, its arcs while
   it is active, its hits, shields and blast markers, and which ships have activated this turn.
4. Show **visible, animated dice rolls** for every roll and a readable **combat log**.
5. Include a **heuristic AI opponent** that plays the other side by the same rules: it should
   close to range, turn to bring broadsides or prow weapons to bear, pick sensible targets and use
   orders. It must be deterministic for a given seed (CONTRACT.md section 1).
6. End with a **victory / defeat / draw screen** and a **restart** button.
7. Work with **mouse and touch**, on desktop and on a 390 px wide phone (CONTRACT.md 2.5).
8. Use a **seeded RNG** for all dice and AI choices, controlled by the `?seed=` URL parameter, and
   support `?fast=1` (CONTRACT.md section 1).
9. Implement **every hook in `CONTRACT.md`** and the `window.__voidwar` snapshot.
10. Look like a **grimdark sci-fi tabletop game**: dark starfield, heavy armoured hulls,
    brass and gunmetal, glowing readouts. Use original art only (CSS, SVG, canvas or your own
    generated drawings). You may import the shared theme `site/src/theme.css` and its fonts.

## Engineering requirements

- TypeScript `strict`, no `any` escapes for game logic. Keep each source file under about 400
  lines; split by concern (rules engine, AI, rendering, input, RNG).
- Keep the **rules engine pure** (no DOM) so it can be unit tested.
- Write **vitest unit tests** for the rules engine in `demos/void-war-<id>/src/**/*.test.ts`
  (they run with the root `npm run test`). Cover at least: arcs and aspect, the battery table and
  column shifts, armour and lance hits, shields and blast markers, criticals, crippling,
  Leadership tests, movement limits and victory scoring. Reuse the worked examples in RULES.md.
- Your directory needs `package.json` (scripts `dev` and `build`, like `demos/_example`),
  `index.html`, `vite.config.ts` honouring `process.env.VITE_BASE` (like `demos/_example`), and a
  `README.md` with how to run it and the design choices you made.
- Add **`demo.json`** valid against `schema/demo.schema.json` with `slug: "void-war-<id>"`,
  `family: "void-war"`, `title: "Void War Rebellion"`, `prompt_ref:
  "bakeoffs/void-war/PROMPT.md"`, your `model`, `harness` and `route`, today's `date`, and
  `receipts`/`scores` set to zero/empty: the judge fills them in.
- Read the fleet data from `rules/fleets.json` (import it, or copy it unchanged into your
  directory). Do not change anything outside `demos/void-war-<id>/`. Add no new root
  dependencies; demo-local runtime dependencies are allowed but discouraged.
- **No external network at runtime**: no CDNs, web fonts, analytics or remote assets. Everything
  ships in the build.
- **No third-party intellectual property.** Use only the names in `fleets.json` and your own
  original ones. Do not use any trademarked setting, faction, ship or game names from existing
  tabletop or video games, nor their art or rules text. "Imperial" and "Traitor" are fine.

## Definition of done

Run these from the repository root and make them pass:

```sh
npm ci
npm run lint && npm run typecheck && npm run test && npm run validate
VITE_BASE=/arena/ npm run build
DEMO_SLUG=void-war-<id> npm run acceptance
```

The acceptance suite (`bakeoffs/void-war/acceptance/`) is the same one the judge runs. It plays
your game with real clicks, taps and key presses; it never writes to `window.__voidwar`. Do not
special-case the tests: the judge also plays the game by hand and scores rules fidelity, feel,
visuals and mobile play (RUBRIC.md).

When you are done, commit your work on your branch with a short summary of what you built and any
rules you could not finish.
