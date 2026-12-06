## Global Constraints

- Body text 18 px or larger; controls 36 px or taller; Atkinson Hyperlegible. Every pressable thing is raised metal; status words and tags stay flat.
- One primary action per screen. Equal choices (the sheets answers, Did you go, Do you still have the blank sheets) are row keys with no primary. On the own link exactly one key is filled, in the order of G21.
- Colors only from `src/lib/styles/tokens.css`. No hex anywhere else in `src/`.
- Pages render on the server. Every form works without JavaScript: each volunteer step is a POST that redirects to the next; each job key is a real link with `?from=` whose save returns through `safeBack`.
- No em dashes, no gendered pronouns, no emoji in interface text. A count is a field with the hint "A guess is fine."
- Modes: `canChange(mode)` (synced, moved) shows answer keys and the volunteer pages; `appEdits(mode)` (moved) shows keys that change runs, handoffs, receipts and the petition record; mirror shows "Change it in the workbook." and no keys. The volunteer pages 404 in mirror.
- A synced group's workbook gets only: With circulator on the booking's own Shifts row (W2), and the Sheet log cells of W3's table on a stack's own row, linked or claimed by its hidden ID (W4 to W8). Never ID, Status, Signatures counted, Signatures verified or Notes; never a Shifts Status for a no-show; never a new row, tab or column; never a cell Dennis typed. Every write expects the cell as the app last knew it: the last read, then the app's landed and pending writes, never a held or given-up one (W7 as PF1 reads it, Task 4).
- Migrations: every schema change is generated with `npm run db:generate` (never hand-written) and is additive: new tables, new nullable or defaulted columns, and dropping a NOT NULL (only `sheet_run.runner`). Enum-like columns are `text` with a TypeScript enum, so a new value needs no migration. Nothing is renamed or dropped. One migration, in Task 1.
- No sending. The app writes messages; a person sends them. Never log a cell value, a URL with credentials, or `sheet_write.about`.
- Every group table query goes through `forOrg`. New tables carry `org_id`. Every organizer or volunteer save is `insertTracked`, `updateTracked` or `deleteTracked` inside `inGroup`, with a history line and Undo; the tracked writes of one save share one `change.batch`, and Undo reverses the whole batch (PF9, Task 1). Three kinds of write are not tracked (PF10): a report's steps, which update `shift_report` and the booking inside `inGroup` with no line of their own, the finished report writing the one line (Task 9); Settings, which writes `org` and logs a line through `logChange` with no Undo, as `turnOnSync` does, because `org` has no `org_id`; and the link, claim and close state that a read, the drain or `syncStack` sets (`sheet_log_id`, `unlinked_at`, `closed_at` from a read, `sheet_log_open`).
- Imports run one way (PF21): `src/lib/server/sync/outbox.ts` imports nothing from `src/lib/server/app/book.ts` or the Sheet log writer, and `src/lib/server/app/history.ts` imports nothing from `src/lib/server/sync/`. `rowIdOf` lives in `src/lib/server/sync/shiftCells.ts`, `releaseLink` in the outbox, and the synced Undo step in the Sheet log writer's `undoWithSheetLog`.
- Real volunteer data never enters the repo. Tests use made-up rows and names (Rowan Example, Avery Sample, Finley Mock, Alex Sample, Dana Organizer, Casey Placeholder, Morgan Fixture).
- Work on a `claude/*` branch. Commit per task. No model identifier in any commit or file.
- `npm test && npm run check && npm run build` pass at the end of every task. A single test file runs with `npx vitest run <file>`.

## Review Focus

1. **Synced writes never go over Dennis, and never double count.** A number Dennis typed in With circulator, or any Sheet log cell he retyped, is never written; a date the app wrote and reads back as a serial is still the app's (W7); planned columns freeze at their "on" date; Signatures reported is skipped whenever W2 skips (W10). Tests in Tasks 4, 4b, 4c.
2. **A Sheet log row that stops being the stack's person's is never written.** Dennis sorts the visible columns or types Morgan into Rowan's row: the next read drops the link, Updates says "Rowan's stack on the Sheet log changed. The app stopped writing to it.", and nothing goes out until "Link again" (W5). Tests in Tasks 4b, 4c, 12h.
3. **A volunteer's word is never a handoff or a receipt (P1).** No volunteer step inserts a `handoff` row, sets `retriever`, or moves a count to In field hands; a runner's Done keeps the person at stop 6 "with Alex" (C1, C2). Tests in Tasks 9, 9a, 12.
4. **Least exposure on the volunteer's pages.** Only their own address, count and the group's drop spots; an open run shows the street and part of town, never another volunteer's name (C4); the sign-up page accepts a drop-off address only for a new person (S18); the synced fallback never asks about sheets (S1). Tests in Tasks 6, 6a, 12a.
5. **Nobody with signatures out leaves the line.** A shift 40 days old whose signatures are not back is still at stop 5 or 6; any receipt in the app or the workbook ends it (S12, S13). Tests in Tasks 2a, 13.

---

