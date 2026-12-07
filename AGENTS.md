# AGENTS.md

For any coding agent. Read `CLAUDE.md` first. The index of every document is `docs/README.md`.

- Install: `npm install`
- Test: `npm test`
- Check types: `npm run check`
- Build: `npm run build`

Two rules agents break most easily:

- Real volunteer data never enters this repo. Fixtures use made-up rows only.
- The app writes to the workbook only for a synced group, only through `src/lib/server/sync/`, to rows found by their hidden ID, and never to a cell that holds a formula. A booking fills an open Shifts row; it never adds one. A cancel adds one open row for the same shift, as the workbook's script does, only once the cancelled row reads Cancelled.

## Workers (Gemini 4 Hydrogen through agy, or pi)

If a Claude Code session started you with `.agents/bin/spawn-pi-worker`, the worker rules in `.agents/worker-rules.md` apply: stay in your worktree, commit to your branch, never push `main` or merge, and use `ask-parent` for anything you cannot do. How it all fits is in `docs/runbooks/pi-workers.md`.
