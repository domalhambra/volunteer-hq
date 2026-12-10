# AGENTS.md

For any coding agent. Read `CLAUDE.md` first. The index of every document is `docs/README.md`.

- Install: `npm install`
- Test: `npm test`
- Check types: `npm run check`
- Build: `npm run build`

Two rules agents break most easily:

- Real volunteer data never enters this repo. Fixtures use made-up rows only.
- The app writes to the workbook only for a synced group, only through `src/lib/server/sync/`, to rows found by their hidden ID, and never to a cell that holds a formula. A booking fills an open Shifts row; it never adds one. A cancel adds one open row for the same shift, as the workbook's script does, only once the cancelled row reads Cancelled.

## Subagents and workers

- Work on a feature branch (not `main`), commit to your branch, and never push `main` or merge without Dom's approval.
- Antigravity subagents handle isolated code and test work; live workbook, Chrome, secrets, and connector work stays in the main session.
- If started as a background worker via `~/.agent-workers`, stay in your worktree, use `ask-parent` for anything you cannot do, and follow `docs/runbooks/pi-workers.md`.
