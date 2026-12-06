## Agent skills

### Issue tracker

Issues and specs live as markdown files under `.scratch/` in this repo. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `GLOSSARY.md` at the repo root and `docs/adr/` for decisions. See `docs/agents/domain.md`.

## Working rules

### The mock server is not ours

- Never change `src/`, `test/`, `scripts/`, `fixtures/`, `client/index.html` or the root
  `package.json`. The client lives in `game/`.

### Verifying

- `pnpm -r check` runs the client typecheck, lint, format check and test.
- `pnpm -r --include-workspace-root test` runs the server suite and the client suite.
- The mock server listens on 8080. `pnpm start` fails with EADDRINUSE when one is already up.

### Where things are

- The plan and the tickets: `.scratch/coinflip-client/`.
- The decisions: `docs/adr/` and the decision log. The vocabulary: `GLOSSARY.md`.
- The client: `game/src/core` (the framework), `game/src/ui` (the shared HUD parts),
  `game/src/games/<game>` (the game, its contract and its own composition root).
