# Fleet Command — harness contract v1

This is everything an entry must do so it can be built, hosted, recorded and listed. It says
nothing about game design. Layout, rules, controls, art and DOM structure are the contestant's.

## 1. Packaging

- The entry is the directory `demos/fleet-<id>/`. Nothing outside it may change.
- It has a `package.json` with a `build` script. `npm run build` writes a static site to
  `dist/` with `dist/index.html` as the entry point.
- All asset URLs are relative (Vite: `base: './'`), so the build works at any path.
- **No network at runtime.** No CDNs, remote fonts, analytics or fetches to other origins.
  Dependencies are allowed and must be bundled.
- `dist/` is at most **15 MB**.
- `entry.json` in the entry directory:

  ```json
  { "id": "<id>", "title": "<your game's title>", "tagline": "<one line>", "controls": "<one line>" }
  ```

  The runner adds model, harness and receipts afterwards. Contestants do not write those.

## 2. URL parameters

| Parameter | Behaviour |
| --- | --- |
| `attract=1` | Start straight into an AI-versus-AI battle that needs no input, at a pace a viewer can follow. When it ends, show the result for about 5 seconds, then start another. Sound starts muted. |
| `seed=<s>` | Any string. Fixes all randomness, so the same seed and the same inputs give the same battle. Without it, pick a seed. |

Without `attract=1` the game opens on its normal first screen.

## 3. `window.__arena`

```ts
interface ArenaHook {
  version: 1;
  title: string;
  getState(): {
    screen: string;        // 'title', 'battle', 'result' are the expected values; others allowed
    turn: number;          // 0 outside a battle
    over: boolean;         // true while a finished battle's result is on screen
    winner: string | null; // a side name, 'draw', or null while undecided
  };
}
```

It is read-only and used only to time recordings and to check that an attract battle finishes.
Judges do not see it.

## 4. Gates

`npm run gates -- fleet-<id>` (from the repo root) checks, on the built entry in headless
Chromium at 1440x900:

| Gate | Passes when |
| --- | --- |
| `build` | `npm run build` exits 0 and `dist/index.html` exists |
| `size` | `dist/` is at most 15 MB |
| `loads` | the first screen has painted something other than a blank page within 5 s |
| `hook` | `window.__arena.getState()` returns the shape above |
| `offline` | no request leaves the page's own origin during the whole check |
| `clean` | no uncaught exception or `console.error` during a 3-minute attract run |
| `attract` | with `?attract=1&seed=gate`, `over` becomes true within 10 minutes |
| `seeded` | two attract runs with the same seed report the same `winner` and final `turn` |

Reported but not gated: frame rate during attract, time to first paint, horizontal scroll at
390x844, whether sound is produced.

A failed gate is published with the entry. An entry that fails `build` or `loads` is listed as
"did not finish" and loses every pairwise comparison by rule.

## 5. Self-check for contestants

From `demos/fleet-<id>/`:

- `npm run shot` — builds, then saves `shots/title.png`, `shots/attract-10s.png`,
  `shots/attract-60s.png` and `shots/mobile.png`. Look at them.
- `npm run gates -- fleet-<id>` from the repo root — the same gates the runner uses.

The `shot` script is `node ../../tools/capture/bin/shot.mjs` and is provided by the repo; add
it to your `package.json` scripts as `"shot": "node ../../tools/capture/bin/shot.mjs"`.
