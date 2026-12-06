# Task 6a report

Built: moved sign-up page asks an optional "Petition sheets (if you picked a spot)" fieldset (have, print only when allowed, pickup, dropoff; count; address) when petition_on. One answer saved via saveSheetPlan for all signup bookings just taken. Address kept only for a new person (matchOrAdd isNew); a matched person's drop-off saves with addressLater and deliver_to null, page says "Your organizer will confirm where to bring them." What happens next step uses whatHappensNext(has) (answer carried in the one-shot signup cookie, extended with has and confirmAddress). Synced fallback never asks; its booked page adds the organizer line (shown when petition_on).
Invalid count returns 400 before anything is stored. A failed plan save adds a note and does not fail the sign-up.

Tests: npx vitest run tests/routes/join.test.ts : 41 passed (9 new). RED earlier: 8 failed of the new 9 before implementation (missing fieldset text, no plans saved, no fallback line).
npm run build: pass. npm run check: 2 errors, both in src/lib/server/app/report.ts (imports handoffEffect and sheetsOutFrom from ./petition), committed at 8c96717, not touched by this task.
Full npm test not run (controller ruling).

Files: src/lib/server/app/signupNote.ts, src/routes/(public)/join/[slug]/+page.server.ts, +page.svelte, tests/routes/join.test.ts.
Concern: the address field is shown to everyone (no way to know a match before posting); a quiet hint says a returning volunteer's organizer will confirm.
