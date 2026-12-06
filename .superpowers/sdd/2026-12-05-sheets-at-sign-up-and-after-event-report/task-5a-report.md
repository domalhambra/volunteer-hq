# Task 5a report

Built: `rekey` (store.ts) and `fillOpenRow` (book.ts) call `moveBookingKey`; Put me back (synced) moves the old booking's plan (stack_id kept) to the new key, re-reading the old booking first since fillOpenRow may have renamed it. Never copies.
Tests added: store.test.ts (re-keyed by a read), book-synced.test.ts (put me back moves plan+stack; refilled row's old booking takes its plan), book.test.ts (moved-group put back keeps the one plan).
RED (impl stashed): 3 failed (re-key, put me back, refilled row); GREEN with impl: 81 pass.
Full: npm test 1494 passed, npm run check 0 errors, npm run build ok.
Files: src/lib/server/mirror/store.ts, src/lib/server/app/book.ts, three test files.
Note: book.ts and sheetPlan.ts now import each other (functions only, used at call time; works).

## Fix report (cycle)
Moved moveBookingKey to src/lib/server/app/bookingKey.ts (leaf: imports only drizzle, db client, schema, scope). book.ts and store.ts import it from there; sheetPlan.ts no longer defines or imports it, so book.ts and sheetPlan.ts have no cycle (sheetPlan -> book only). The sheetPlan test imports it from bookingKey. Ran store, book-synced, book, sheetPlan tests (107 passed), check 0 errors, build ok.
