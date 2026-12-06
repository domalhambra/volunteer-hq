### Task 1: Tables, columns, history and the migration

**Files:**
- Modify: `src/lib/server/db/schema.ts`, `src/lib/server/app/history.ts` (`TRACKED`, `DATE_COLUMNS`, `Who.batch`, `newBatch`, `undo` by batch)
- Modify (PF20, the nullable runner): `src/lib/server/app/petition.ts`, `src/routes/(app)/petition/plan/+page.server.ts`, `src/routes/(public)/r/[token]/+page.server.ts`, and any other file `npm run check` names
- Create: the migration under `drizzle/`, by `npm run db:generate` (0018)
- Test: `tests/db/scoping.test.ts`, `tests/app/book.test.ts` (Undo of a tracked plan, Undo of a batch), `tests/routes/app.test.ts` (a run with no runner)

**Interfaces:**
- Produces: `sheet_plan`, `shift_report`, `sheet_stack`, `run_suggestion` exactly as spec section 11, each with `own()` columns. Unique indexes `sheet_plan_org_booking_idx` and `shift_report_org_booking_idx` on `(org_id, booking_key)`; `sheet_stack_org_log_idx` unique on `(org_id, sheet_log_id)` where `sheet_log_id` is not null.
- Produces: `sheet_stack.unlinked_at` (timestamp, nullable): set when the link is dropped or released (W5); the stack claims nothing while it is set, until "Link again". A plan-level addition the spec implies ("nothing new is claimed for that stack until the organizer presses it").
- Produces: `sheet_log_open` (`own()`, `sheet_id` text not null, `row` integer not null, unique `(org_id, sheet_id)`).
- Produces: `org.drop_spots` (`jsonb`, `$type<DropSpot[]>()`, not null, default `[]`), `org.print_own` (boolean, not null, default false), `org.sync_since` (timestamp, nullable: when sync was last turned on, 5.7).
- Produces: `sheet_run.runner` nullable; `sheet_run.taken` (integer), `sheet_run.flag` (text: `cancelled`, `moved:<date>`, `not_come`, `replaced`). `sheet_run.date` stays NOT NULL (PF15: an open pickup run takes the report's day, Task 9a).
- Produces: `shift_report.count_final` (integer, nullable) and `shift_report.count_from` (text: `report`, `run`, `other`), as the last paragraph of spec 11 (G13, used by Task 12d).
- Produces (PF7, a plan addition): `shift_report.w2_skipped` (boolean, not null, default false): set by Task 9 when W2 skipped the report's count on With circulator (`typed-by-hand` or `retrieved`), so Signatures reported leaves that report out (W10, Task 4c).
- Produces (PF9, a plan addition): `change.batch` (uuid, nullable). `Who` gains `batch?: string`, so `insertTracked`, `updateTracked`, `deleteTracked` and `logChange` stamp it; `newBatch(): string` gives a fresh one. Every tracked write in one save shares one batch, and the save returns its first line as `change`. `undo` on any line of a batch reverses every line of that batch, newest first, each under the existing check that the record is still as the line left it, all or nothing: one record changed since refuses the whole Undo with the existing words and reverses nothing. The Undo lines share a new batch. A line with no batch undoes as now.
- Produces (PF20): the least guards that keep `npm run check` green with a nullable runner: words use `run.runner ?? 'No runner yet'`; `/petition/plan?run=<id>` for a run with no runner skips the words for the runner and redirects to `/petition/sheets`; `/r/<token>` for a run with no runner answers `linkProblem`.
- Produces: `handoff.runner_key` (text, nullable, C3).
- Produces: `change.sheet_log_kept` (boolean, not null, default false): set on an Undo line whose reverse Sheet log writes the guards refused (W11).
- Produces: exported types `DropSpot = { name: string; taker: string | null }` (taker is a member's email), `SheetHas = 'have' | 'print' | 'pickup' | 'dropoff' | 'unsure'`, `ReturnHow = 'pickup' | 'dropoff' | 'handover' | 'later'`, `ReportReturn = 'pickup' | 'dropoff' | 'handover' | 'keep' | 'none' | 'unsure'`, `GiverKind = 'runner' | 'spot' | 'member' | 'own'`, `RunFlag`.
- Produces: `TRACKED` gains `sheet_plan`, `shift_report`, `sheet_stack`, `run_suggestion` (each keyed by `id`); `DATE_COLUMNS` gains `assigned_at`, `opened_at`, `closed_at`, `started_at`, `finished_at`, `unlinked_at`.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/db/scoping.test.ts
test('sheet_plan, shift_report, sheet_stack, sheet_log_open and run_suggestion carry org_id', …);
// forOrg(db, a).insert(each, {...}) then forOrg(db, b).select(each) → []
test('one sheet_plan and one shift_report per booking in a group', …); // second insert, same org and booking_key, rejects; another org is fine
test('two stacks in a group cannot hold one Sheet log ID; null is fine twice', …);
test('a run can exist with no runner', …); // sheet_run with runner null inserts
test('a new group has no drop spots, printing off, and no sync_since', …);
test('a new report has w2_skipped false and no chosen count', …); // PF7
// tests/app/book.test.ts
test('a sheet plan saved with insertTracked is undone by its history line', …); // undo → row gone
test('Undo of one line of a batch reverses every line of it, newest first', …); // two plans, one batch → both gone; two Undo lines share a new batch (PF9)
test('a batch with one record changed since is not undone at all', …); // second plan edited → refused with the existing words; first plan still there
// tests/routes/app.test.ts
test('the plan page sends a run with no runner back to Who has sheets', …); // /petition/plan?run=<id>, runner null → 303 /petition/sheets (PF20)
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/db/scoping.test.ts tests/app/book.test.ts tests/routes/app.test.ts` → FAIL (no such table).

- [ ] **Step 3: Implement.** Tables after `sheet_run`, org columns after `contact_email`. Run `npm run db:generate`; read the SQL; it holds only `CREATE TABLE`, `CREATE UNIQUE INDEX`, `ALTER TABLE ... ADD COLUMN` (among them `shift_report.w2_skipped` and `change.batch`) and one `ALTER COLUMN runner DROP NOT NULL`. Then `history.ts`: `Who.batch`, `newBatch`, and `undo` by batch. Then PF20's guards, until `npm run check` passes.

- [ ] **Step 4: Run and see them pass.** `npm test && npm run check` → PASS.

- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sheet plans, reports, stacks, open Sheet log rows and run suggestions: tables and columns"`

