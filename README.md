# AI Data Slate Arena

TypeScript UI demos built by AI Data Slate's agents. Each one is tagged with the model and harness
that built it and comes with receipts.

**Status:** scaffolding in place. See [PLAN.md](PLAN.md) for the full build plan.

First bake-off: **Void War Rebellion**. It's a turn-based Imperial-vs-Traitor fleet battle with d6 dice.
Three model/harness contestants each build it from the same prompt and rules.

## Development

Requires Node 20+ (Node LTS recommended) and npm.

```sh
npm ci
npm run check          # lint, typecheck, unit tests, manifest validation, build, e2e
npm run dev            # start the site dev server (workspace: site)
```

The build is base-aware. Locally `VITE_BASE` defaults to `/`; Pages uses `/arena/`:

```sh
VITE_BASE=/arena/ npm run build
VITE_BASE=/arena/ npm run e2e
```

`npm run build` runs Vite for `site/` and every `demos/*/` package that has a `demo.json`, writing
`dist/` plus a `dist/demos.json` index. Add a demo by creating `demos/<slug>/` with a Vite
`package.json`, `index.html`, and a `demo.json` matching `schema/demo.schema.json`.

Demo apps may import the shared theme from `site/src/theme.css`. Fonts are self-hosted OFL files
under `site/src/fonts/`.

## License

- Code: MIT (see LICENSE).
- Void War Rules text (`rules/`): CC BY 4.0, once published.
- Void War Rebellion is an original game. It isn't affiliated with or endorsed by Games Workshop
  and uses none of its rules text, names or assets.
