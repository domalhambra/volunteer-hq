# Synced booking race and immediate new-row availability

## Background

Two self-scheduler bugs in synced groups surfaced during live use:

1. **New open Shifts rows waited for a second read.** When an organizer added an open row on `Shifts`, the first read saw it with no hidden `ID`, so `placeShifts` (`src/lib/workbook/match.ts`) omitted it from `openSheetIds`. `afterSyncedRead` (`src/lib/server/mirror/run.ts`) then stamped an `ID` onto the sheet via `stampIds` (`src/lib/server/sync/sheets.ts`), leaving the new row unavailable on volunteer pickers until the next read minutes later.
2. **Booking race against sheet edits.** When an organizer filled or changed an open `Shifts` row in the sheet after a volunteer loaded their page, pressing Book still confirmed "You're booked", the outbox write was held on the `Volunteer` identity check (`src/lib/server/sync/outbox.ts`), and the next read silently dropped the booking from the volunteer's page with no notice to the volunteer or Updates entry for the organizer.

---

## Part 1. Immediate new-row availability (`carryStampedIds`)

After `stampIds` succeeds for a tab in `afterSyncedRead` (`src/lib/server/mirror/run.ts`), `carryStampedIds` carries the stamped IDs directly into the database inside the same run under the group lock (`inGroup`), aborting if a newer good read (`import_run`) has already landed:

- Updates `import_row.cells` for the stamped rows on that `import_run` so `knownCells` and parity checks see the new IDs immediately.
- For `People`, updates `person.sheet_id` and `result.people` so `syncPersonLinks` in the same run can queue links right away.
- For `Shifts`, recomputes `shift.open_sheet_ids` (and fills `shift.sheet_id` when unset) for each affected shift in sheet row order, including newly stamped open rows (`Volunteer` and `Status` blank, unique effective ID) while preserving any post-read IDs such as a concurrent cancel's `reopenRow`.

A newly added open `Shifts` row is therefore offered by `openSpots` (`src/lib/server/app/volunteer.ts`) on `/v/[token]` and bookable right after a single `runRead`.

---

## Part 2. Live sheet pre-check and dropped-booking notices

### 1. Live single-row pre-check before confirming

Before opening the booking transaction in `placePerson` and `takeSpots` (`src/lib/server/app/book.ts`), `verifyOpenRows` checks candidate open `Shifts` rows against the live sheet via `checkRow` (`src/lib/server/sync/sheets.ts`, which shares `readRowCells` with `writeRow`, one small read with `INTERACTIVE_TIMEOUT_MS`):

- Checks `Volunteer: ''`, `Status: ''`, `Date`, `Location`, and `Start` (when `Shifts` has a `Start` column).
- **Taken or changed row with another open row on the shift:** marks the taken row rejected and tries the next candidate open row of the same shift.
- **No candidate open row passes:** `placePerson` returns `{ ok: false, why: JUST_TAKEN }` (`'Just taken. Pick another.'`), `takeSpots` records the shift in `justTaken` without booking it, and `src/routes/(public)/v/[token]/+page.server.ts` redirects back with `JUST_TAKEN` (without booking).
- **Concurrent booking inside the lock:** if another request claimed the verified row between `verifyOpenRows` and `fillOpenRow`, `RetryLiveCheck` re-runs verification (up to 3 attempts).
- **Sheet unreachable (`google-error`, `timeout`, `no-column`, or `ServiceAccountConfigError`):** `verifyOpenRows` returns `null`, falling back to today's behavior (confirm and queue in `sheet_write`) so a Google outage never blocks bookings.

### 2. Surfacing held or given-up booking writes dropped on a read

Migration `drizzle/0036_wandering_random.sql` adds `dropped_at`, `volunteer_notice`, and `notice_seen_at` to `sheet_write` (`src/lib/server/db/schema.ts`):

- **Capture and mark across `applyRead` (`src/lib/server/mirror/store.ts`):**
  - Before replacing mirrored rows, `captureStuckBookings` (`src/lib/server/sync/outbox.ts`) finds held or given-up `Shifts` booking fills (`held_at` or `given_up_at` set, `dropped_at` null) whose volunteer still holds a spot on that shift, and builds `volunteer_notice` from the app's own `shift`, `place`, and `event` rows (never from sheet cell text):
    - Held write (`held_at` set): `"Your spot on <day> at <where> was taken in the sheet before it saved. Pick another."`
    - Given-up write (`given_up_at` set): `"Your spot on <day> at <where> did not save to the sheet before it updated. Pick another."`
  - After `reapplyPending`, `markDroppedBookings` checks which captured `(person_key, shift_key)` pairs no longer hold a spot (so cancelling before the read or finding the same volunteer already on another row of the shift leaves no false notice) and sets `dropped_at` and `volunteer_notice`.
- **Organizer visibility (no sheet cell values):**
  - **Problems (`/home/problems`, `writeProblems`):** appends `" The booking was dropped when the workbook was read."` to `stuckWords` alongside tab, row number, and `about`.
  - **Updates (`/updates`, `workbookNeeds` in `src/lib/server/app/needs.ts`):** `droppedBookingWrites` returns un-dismissed dropped `Shifts` writes (`kind: 'held' | 'not-written'`, tab, row, `about`, `personKey`), surfaced under `"Changes not saved to the workbook"` with tab + row + kind and a link to `/home/problems`.
- **Volunteer visibility (`/v/[token]`):**
  - `load` reads `volunteerNotices` and renders each unseen notice in an `.attention.dropped` banner with a `"Got it"` POST form (`?/dismissnotice`).
  - `GET` never clears a notice; only `?/dismissnotice` or booking another shift (`done.booked.length > 0`) calls `dismissVolunteerNotice`.
