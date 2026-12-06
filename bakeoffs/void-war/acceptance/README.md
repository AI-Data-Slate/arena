# Void War Acceptance Suite

Black-box Playwright suite that verifies any Void War Rebellion contestant build against `bakeoffs/void-war/CONTRACT.md` and `rules/RULES.md` using real pointer, touch, and keyboard input only.

## Running against a built contestant demo

1. Build the arena and demos into `dist/`:

   ```sh
   VITE_BASE=/arena/ npm run build
   ```

2. Run the acceptance suite for a specific contestant slug (e.g. `void-war-hermes`, `void-war-claude-code`, `void-war-antigravity`):

   ```sh
   DEMO_SLUG=void-war-hermes npm run acceptance
   ```

## Running against the minimal fixture stub

To verify the suite itself without any contestant builds present:

```sh
npm run acceptance:stub
```

This serves `bakeoffs/void-war/acceptance/fixtures/` on port 4175 with `DEMO_SLUG=void-war-stub` and runs all acceptance specs (AC1–AC8). It is included in `npm run check`.

## Environment variables

- `DEMO_SLUG` (required): directory name under `<ACCEPTANCE_ROOT>/demos/`.
- `ACCEPTANCE_ROOT` (default: `<repo>/dist`): static root served for the run.
- `VITE_BASE` (default: `/arena/`): URL base prefix.
- `ACCEPTANCE_PORT` (default: `4175`): local preview server port.
