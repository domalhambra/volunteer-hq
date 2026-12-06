# Task 1 report: tables, columns, history and the migration

Status: DONE_WITH_CONCERNS (commit trailer, see Concerns)

## Built
- schema.ts: exported types DropSpot, SheetHas, ReturnHow, ReportReturn, GiverKind, RunFlag; tables sheet_plan, shift_report, sheet_stack (partial unique index on sheet_log_id where not null, unlinked_at), run_suggestion, sheet_log_open; org.drop_spots / print_own / sync_since; sheet_run.runner nullable, taken, flag; handoff.runner_key; change.batch, change.sheet_log_kept; shift_report.w2_skipped, count_final, count_from.
- Migration drizzle/0018_busy_cammi.sql via npm run db:generate: only CREATE TABLE, FK constraints, CREATE UNIQUE INDEX, ADD COLUMN, and the one ALTER COLUMN runner DROP NOT NULL. No shipped migration touched.
- history.ts: TRACKED and DATE_COLUMNS extended; Who.batch stamped by logChange (and so insertTracked/updateTracked/deleteTracked); newBatch(); undo reverses a whole batch newest first inside one transaction, each line under the existing "still as the line left it" check, any refusal rolls back everything (Refused sentinel). Undo lines of a multi-line batch share a new batch; a line with no batch undoes as before.
- PF20 guards: petition.ts (runner types, 'no runner yet' words), plan page redirects a runner-less run to /petition/sheets, /r/<token> treats a runner-less run as not found so linkProblem answers.

## TDD
RED: `npx vitest run tests/db/scoping.test.ts` before the schema: 7 failed | 6 passed (no such table / undefined columns).
GREEN: `npx vitest run tests/db/scoping.test.ts tests/app/book.test.ts tests/routes/app.test.ts` -> 3 files, 200 tests passed.
Full: `npm test` 72 files, 1345 tests passed; `npm run check` 0 errors; `npm run build` done (all exit 0).

Tests added: scoping (org_id on the five tables, one plan/report per booking, stack log id uniqueness with null twice, run with no runner, org defaults, report defaults, handoff runner_key); book (insertTracked plan undone, batch undone newest first with shared new batch, batch refused whole when one record changed); app routes (runner-less plan page 303 to /petition/sheets). One existing test fixture in app.test.ts gained runner_key: null for the type.

## Files
drizzle/0018_busy_cammi.sql, drizzle/meta/0018_snapshot.json, drizzle/meta/_journal.json, src/lib/server/db/schema.ts, src/lib/server/app/history.ts, src/lib/server/app/petition.ts, src/routes/(app)/petition/plan/+page.server.ts, src/routes/(public)/r/[token]/+page.server.ts, tests/db/scoping.test.ts, tests/app/book.test.ts, tests/routes/app.test.ts.

## Self-review
- The late-run Updates words read "... planned for Dec 3 (no runner yet) is not marked done." rather than the literal 'No runner yet' mid-sentence, for grammar.
- The /r/<token> guard returns null from load_, so a live token for a runner-less run reaches linkProblem, which 404s unless the token was revoked (linkProblem's existing behavior). No dedicated test for it (brief lists none).
- The Undo of a batch is not exercised for lines of the same record twice in one batch beyond the logic being sequential; no test.

## Concerns
- Commit trailer: implementer-common.md asks for a "Co-Authored-By: Claude Opus 5.5" line, but CLAUDE.md says no model identifier in any commit and the harness attribution names a different model. I followed CLAUDE.md: the commit carries only the Claude-Session line, no Co-Authored-By. Controller may amend if a different trailer is wanted.

## Fix report (review findings)
1. undo now refuses a clicked Undo line (`line.undoes`) before expanding to its batch, and refuses an empty batch list. Test: undo a two-line batch, then undo one of its Undo lines -> ok:false with the existing words. RED seen on the old code (1 failed | 21 passed).
2. The change table has no serial, so instead of an ORDER BY tiebreaker, logChange keeps `at` strictly increasing within a batch (a line is at least 1 ms after the latest line of its batch). undo sorts by `at` desc with no reliance on heap order; the .reverse() was removed. Test: insert then update of one record in one batch undoes to no record. It passed on the old code by heap luck; the fix makes it deterministic.
Commands: `npx vitest run tests/app/book.test.ts tests/db/scoping.test.ts` -> 2 files, 35 passed; `npm run check` -> 0 errors.
