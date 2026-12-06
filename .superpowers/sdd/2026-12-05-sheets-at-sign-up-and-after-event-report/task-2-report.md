# Task 2 report: Sheet and report words

Built src/lib/schedule/sheets.ts (pure; type-only import of SheetHas/ReturnHow/ReportReturn from schema) and tests/schedule/sheets.test.ts (18 tests).

RED: `npx vitest run tests/schedule/sheets.test.ts` failed, module src/lib/schedule/sheets not found ("no tests").
GREEN: same command, 18 passed. Full: npm test 73 files / 1365 passed; npm run check 0 errors; npm run build ok.

Readings I chose (reviewer please confirm):
- Pickup place is `pickup_at` (spec 11: the chosen drop spot); drop-off place is `deliver_to`.
- `sheetLine` ignores `today` (kept in the signature, named `_today`).
- sheetTag: no plan, or has unsure: red "Shift soon, no sheets" when the shift is 3 or fewer days away, else "No sheets assigned". `have` is "Says they have sheets" until assigned or delivered, then "Sheets delivered". For pickup/dropoff: delivered with no return_how gives "No return plan" (ask), delivered with one gives "Sheets delivered"; else drop-off with no address gives "No address", `setupOnFile === false` gives "Setup form not on file", else "Will pick up" / "Needs a drop-off".
- reportNext: after `blank`, goes to `thanks` (the "Yes, and I'll give them back" row is expected to post `back` directly from the UI in Task 9). Resumed report (no `after`): place done if return_how set, finished, or signatures present with petition off.
- wayBackWords: `first` is read as the default first "What happens next" line, returned for pickup and none. Dropoff and keep use generic words ("Bring them to the place you chose, when you said." / "Bring them to your next shift. We ask again after it.") since the function gets no place or day; handover uses "Your organizer checks with the person who has them."
- returnLine with no address/day: "After: pick up, no address yet", "After: drops them off", "After: keeps them for a later shift".

## Fix report (review findings)
1. wayBackWords(how, first, where = null, keptForDay = null): dropoff "Bring them to the <where> when you said.", keep "Bring them to your shift on <day>. We ask again after it."; generic fallbacks when null; none "Nothing to bring back. Thank you." Exact-string test for all six values.
2. reportNext input gained `giveBack?: boolean`; after `blank` with giveBack and no return_how it returns `back`, else `thanks`. Both branches tested.
Tests: `npx vitest run tests/schedule/sheets.test.ts` 19 passed; `npm run check` 0 errors. Note: tests and code were edited in one pass, so no separate RED run was recorded for this fix.
