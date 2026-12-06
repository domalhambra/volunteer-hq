# How to work (every implementer reads this)

Repo: /home/user/volunteer-hq, branch claude/pipeline-priority-order. Work there; commit on that branch; do not push.
Read /home/user/volunteer-hq/CLAUDE.md and the global constraints file global-constraints.md in this folder. The spec docs/superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md is the binding authority; read the sections your brief cites. Never read the whole plan file; your brief is your requirements, with the exact values to use verbatim. Rulings marked PF<n> come from the pre-flight scan (preflight.md in this folder, section 3) if you need their reasoning.

Process:
1. If anything in the brief is unclear or contradicts the code, stop and report NEEDS_CONTEXT with specifics. It is OK to say a task is too hard (BLOCKED).
2. Test first: write the failing test, run it, see it fail for the expected reason, then implement.
3. While iterating run focused tests (npx vitest run <file>). Before committing run all three once: `npm test` (about 7 minutes), `npm run check`, `npm run build`. All must pass.
4. Migrations: generate with `npm run db:generate` only; additive only; never edit a shipped migration.
5. Commit with a clear message ending with exactly these two lines:
Co-Authored-By: Claude <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01CnQdRai3Gn4DxsGDMrpT3q
6. Never dispatch subagents (no helpers, no reviewers). A reviewer is dispatched by the controller after you report.
7. Follow existing patterns in the codebase. Do not restructure code outside your task. If a file you create grows beyond the brief's intent, report DONE_WITH_CONCERNS.
8. Rules that bite: no real volunteer data anywhere; never log a cell value; every group-table query through the scoped helper; palette only from tokens.css; no em dashes in any UI text, comment or doc; body text 18px or larger; controls 36px or taller; forms work without JavaScript; no gendered pronouns; no model identifier in any file or commit.

Self-review your own diff before reporting (completeness, names, YAGNI, tests verify behavior, pristine output).

Report: write the full report to the report file named in your dispatch: what you built, tests and results, TDD evidence (RED command and failing output, GREEN command and passing output), files changed, self-review findings, concerns. Then reply with ONLY (under 15 lines): Status (DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT), commits (short SHA + subject), one-line test summary, concerns, report path.

If you are resumed with review findings: fix them, re-run the covering tests (and the full trio if code changed broadly), commit, append a fix report to the same report file (what changed, tests, command, output), and reply with the same short contract.

## If you run in a separate worktree (parallel lane)
- You are in a git worktree, not /home/user/volunteer-hq. If node_modules is missing, run `ln -s /home/user/volunteer-hq/node_modules node_modules`. Read the brief and this file from /home/user/volunteer-hq/.superpowers/sdd/2026-12-05-sheets-at-sign-up-and-after-event-report/ and write the report there.
- Branch from the worktree's HEAD, commit there. Do not push, do not touch /home/user/volunteer-hq's working tree.
- Run focused tests and `npm run check` only (CPU is shared); the controller runs the full suite after merging. Say in the report which tests you ran.
- Report the worktree path and branch name.
- FIRST in a worktree: check `git log --oneline -1`. Worktrees are created from main, not the feature branch. Run `git checkout -B $(git branch --show-current) <BASE>` with the BASE sha your dispatch names before anything else.
- Worktree isolation may refuse writes to the shared workspace. If so, write your report to task-N-report.md at your worktree root, commit nothing for it, and give its path.
