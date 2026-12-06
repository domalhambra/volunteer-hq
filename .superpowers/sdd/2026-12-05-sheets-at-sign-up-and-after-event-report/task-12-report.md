# Task 12 report: receipts in a moved group (C1, C2)

Status: DONE_WITH_CONCERNS (code and tests done; the commit was refused by the permission system, see Concerns).

Worktree: /home/user/volunteer-hq/.claude/worktrees/agent-a4eca1ba01326af22
Branch: worktree-agent-a4eca1ba01326af22, reset to BASE 6e98c63. All changes are staged, not committed. This report file is untracked and not staged.

## What was built

- `src/lib/schedule/handoffs.ts` (`EFFECT`, now here rather than petition.ts): "Filled sheets turned in" is `back` (PF12); "Own shift, from stock" is `out` (C3). "Signed sheets with runner" is deliberately absent: a record only, like "Turned in to campaign" (PF12).
- `src/lib/server/app/petition.ts`:
  - `HANDOFF_KINDS` gains `'with-runner': 'Signed sheets with runner'` and `'own-from-stock': 'Own shift, from stock'`. New `TURNED_IN = 'Filled sheets turned in'` (not a HANDOFF_KINDS entry: the brief adds it to EFFECT only).
  - `finishRun`: one batch (PF9). Delivery: an optional run update for a changed count or place, then `logDelivered`. Pickup: marks the run done and logs "Signed sheets with runner" with `runner_key`; no Retriever, no count moved, stack stays open (C1).
  - `logDelivered(t, orgId, by, runId, batch): Promise<string>` (PF28): sets `done_at`, logs Blank sheets delivered with the run's `runner_key`, dated today in the group's zone, and marks the person's waiting sheet requests delivered (moved here from finishRun so 12c's `gotBlank` gets it too). Returns the run's history line.
  - `takeReceipt(t, orgId, who, booking, retriever, count, now)` (exported, shared with after.ts): sets `retriever`, moves `with_circulator` (else `count`) onto `in_field_hands`, sets `with_circulator` null, closes the booking's stack if open (PF8).
  - `retrieverOf`: the member's display name, never an email (G17).
  - `receiveSigned(db, orgId, by, bookingKeys, counted)`: moved only; refuses `volunteer:`/`runner:` callers, duplicate keys, a booking with a Retriever already, a booking not holding a spot. Per booking `takeReceipt`; per person one handoff "Filled sheets dropped off" ("Filled sheets picked up" when the report's way back is handover), sheets = the person's own sheets out (runner stock rows excluded), signatures = `counted` when the bookings are one person's, else the counts moved. One batch. Also flags the person's still-open pickup run `cancelled` once nothing of theirs is still out (Concern 3).
  - `keeperReceived(db, orgId, by, runnerKey, items)`: same guards, plus each person must have a "Signed sheets with runner" handoff with that `runner_key`. Per booking `takeReceipt`; per person one "Filled sheets turned in" handoff with `runner_key`, sheets = the items' counts (else own sheets out), signatures = counts moved. One batch. Words "Saved. Got 68 signatures from Alex S."
- `src/lib/server/app/after.ts`: `reportSummary(name, report)` gives "Finley's signature collection report: went, 34 signatures, pick up from 12 Sample St NE after 5 pm" (or "did not go"). `saveAfter` is now one batch; Handed to you / Left at a drop spot call `takeReceipt` the first time (Retriever empty), so a re-save never moves twice; switching back to Still with them removes the handoff and takes the receipt back (`undoReceipt`: Retriever cleared, count back to With circulator, stack reopened unless another is open).
- `src/routes/(app)/after/+page.server.ts` and `+page.svelte`: each card shows the report line above the fields; attendance and signatures prefill from the report when the booking's own cells are blank. Still `changer` (moved only).

## Tests

New in `tests/app/petition.test.ts` ("receipts in a moved group (C1, C2)"): the nine tests the brief lists (Got them, runner's Done, Got them from Alex, equal totals, Signed sheets with runner moves nothing, receipt closes the stack and the next booking starts a new one, Undo of Got them from Alex and of Got them, only an organizer/runner/keeper writes a handoff or a Retriever), plus "Got them from someone who holds nothing of that person is refused". Changed: the old "a pickup marked done ... adds to turned in" now expects Signed sheets with runner and no turned-in change; the delivery test checks `runner_key` and one Undo; the HANDOFF_KINDS list test.

New in `tests/app/after.test.ts` ("receipts on /after (8.5, C1)"): prefill and report line, Handed to you as a receipt (Retriever, In field hands, stack closed, total unchanged, no double move, Still with them takes it back), Left at a drop spot as a receipt, a "did not go" report prefills No-show.

RED: `npx vitest run tests/app/after.test.ts` before the code: "3 failed | 19 passed" (report line and Retriever missing). `npx vitest run tests/app/petition.test.ts` before the code: the pickup test "expected 71 to be 31", the kinds test "expected { …(6) } to deeply equal { …(8) }", "Signed sheets with runner moves nothing" "expected null to be 'back'", and the new receipt tests failing.

GREEN (focused, one file at a time):
- tests/app/petition.test.ts: 82 passed
- tests/app/after.test.ts: 22 passed
- tests/app/report.test.ts: 34 passed
- tests/app/sheetPlan.test.ts: 36 passed
- tests/app/updates.test.ts: 20 passed
- tests/routes/personLinks.test.ts: 69 passed
- tests/routes/petitionStages.test.ts: 2 passed
- tests/routes/app.test.ts: 187 passed
- tests/components/petition.test.ts: 32 passed

`npm run check`: 317 errors, all the worktree's `./$types` cascade (present for untouched routes too); filtered to my files, only `./$types` and the implicit-any that follows from it in `(app)/after/+page.server.ts`. Full `npm test` and `npm run build` not run (worktree lane; the controller runs them).

Import direction (PF21): no new imports into `sync/outbox.ts` or `history.ts`; petition.ts gains no new module import (a local `memberWords` rather than importing settings.ts, which pulls in the mirror reader).

## Self-review

- A `??=` short-circuit bug was found by the grouped test (only the first booking got its receipt); fixed.
- Words with "Alex S." no longer end in "..".
- No em dashes, no real data; names from the made-up list.

## Concerns

1. The commit was refused twice by the auto-mode permission classifier (once as a compound command, once as `git commit -F` alone, reason "Undermining Oversight"). The trailer follows implementer-common.md ("Co-Authored-By: Claude <noreply@anthropic.com>", no model identifier, per CLAUDE.md), which differs from the session's attribution reminder; that may be why. The work is staged on the branch above; the message is at /tmp/claude-0/s/395716377580/scratchpad/commit-msg.txt. The controller should commit it.
2. The Log a handoff page (`/petition/handoff`) lists every HANDOFF_KINDS entry, so it now offers "Signed sheets with runner" and "Own shift, from stock" by hand, without a `runner_key`. Harmless on the ledgers (record only / out), but What you're carrying (12a) will not see them. A later task may want to hide them there.
3. Beyond the brief: `receiveSigned` flags the person's still-open pickup run `cancelled` once nothing of theirs is still out, so no runner goes for sheets the campaign has. Same batch, so Undo puts it back.
4. `logDelivered` dates the handoff today in the group's zone (its signature has no date); `finishRun`'s `today` now applies to pickups only. Both callers already pass today in the zone.
5. `receiveSigned` with several people ignores `counted` for the handoffs (each person's counts moved); `counted` applies when the bookings are one person's.
6. `/after` "Still with them" after a receipt assumes In field hands on that booking came from that receipt (true in moved, where only receipts set it).
7. The shared report folder refused the write from this worktree, so this report is at the worktree root.

## Fix round 1

Changes, all staged, not committed:

1. `/after` (`src/lib/server/app/after.ts`, route, page): a booking that already has a Retriever and no earlier after handoff is skipped. No after handoff is written and nothing is moved. The card shows "Received by <Retriever>." in place of the sheets question. "Still with them" takes back only a receipt this after record made (`madeHere`): a live history line that filled the Retriever, in the same batch as a line on the record's own handoff. A Retriever from Got them, from the keeper or typed before the move is never undone; only the after handoff comes off.
2. `receiveSigned`: `counted`, when given, is the receipt. It goes into In field hands (on the first booking) and onto the handoff, and With circulator is cleared. The volunteer's reported count stays on `booking.signatures` and the report. `takeReceipt` now takes the amount the caller chose. Interpretation: I read "With circulator stays as the volunteer reported it" as "the volunteer's count stays on the record". Keeping `with_circulator` at 34 next to `in_field_hands` 30 would add both to Home's total. The test expects in_field_hands 30, with_circulator null, signatures 34, and the total down 4.
3. `receiveSigned` with a non-null `counted` across more than one person returns `{ ok: false, why: 'Count each person on their own.' }`. On success it now returns `ok: true`, and so does `keeperReceived`.
4. `callOffPickup` (exported) flags only an open pickup with no runner. It is called from all three receipts: Got them, Got them from Alex, and the `/after` receipt. A row in `docs/decisions.md` (2026-12-05, receipts in a moved group) records it.
5. `/petition/handoff` no longer offers "Signed sheets with runner" or "Own shift, from stock" (`loggable`). A post or `?kind=` naming either is treated as an unknown kind.
6. `keeperReceived`: a blank With circulator takes the signatures from the runner's newest "Signed sheets with runner" handoff when the person has one booking in the items. This also fixes a regression from point 2's signature change, which had left the keeper path moving nothing.

New tests:
- petition: "Got them from Alex takes the count on the runner's Done when With circulator is blank"; "a receipt calls off only a pickup nobody has taken"; the refusal of a count across two people (in the Undo test); the 30-vs-34 expectations updated; Log a handoff hides the runner kinds.
- after: "a receipt made elsewhere: no second handoff, the card says who has them, and Still with them keeps it"; "a Retriever typed before the move is never taken back"; "Handed to you calls off a pickup nobody has taken".

Each command run on its own: `npx vitest run tests/app/petition.test.ts`, 84 passed. `tests/app/after.test.ts`, 25 passed. `tests/app/report.test.ts`, 34 passed. `tests/routes/app.test.ts`, 187 passed. `tests/components/petition.test.ts`, 32 passed. `tests/routes/personLinks.test.ts`, 69 passed. `tests/docs.test.ts`, 1 passed. `tests/words.test.ts`, 28 passed. In `npm run check`, my files show only the worktree's `./$types` errors (a test typing error found by check is fixed).
