# Failure-mode audit

This table tracks every plausible workbook edit an organizer could make, what breaks today, and what guard each needs. Every case is tested on **Volunteer HQ (audit)** before any fix goes to the live workbook, following `superpowers/specs/2026-12-11-test-copy-design.md` (section 10).

## How to run a case

Follow `docs/runbooks/audit-copy.md`: Part 4 before each session, Part 5 for each case, and Part 6 to reset after it. In short:

1. Start from the named `clean + app` version on **Volunteer HQ (audit)**, with checkDrift showing only the expected differences.
2. Set any email mode the case needs before the email comes due.
3. Make the one edit, in the Sheets interface in Chrome (or in the test app for a `W-` case).
4. Wait one app read (one minute) and one timed Apps Script run (five minutes).
5. Record what happened in `Sheet`, `Scripts`, `App`, `Today`, `Guard needed`, and `Tested` (date and result). Name tabs, column letters, row numbers, counts, and error kinds only; never write a cell value, name, phone number, street address, or email address.
6. Reset (runbook Part 6), then run `checkSafetyAfterCase`.

## Columns and IDs

- **Columns (from spec section 10.1):** `ID`, `Tab`, `Edit`, `Likely?` (`Seen already`, `plausible`, or `unlikely`), `Sheet` (formulas, validation, protections), `Scripts` (bound script and email scripts, including mail), `App` (what the test app reads, writes, or holds), `Today` (`Harmless`, `confusing`, `wrong data`, or `wrong email`), `Guard needed`, `Tested` (date and result, or `not yet`).
- **ID prefixes:** `P-` (`People`), `S-` (`Shifts`), `PL-` (`Places`), `A-` (`Availability`), `SL-` (`Sheet log`), `F-` (`Onboarding form responses` and form cases), `E-` (`Email templates`), `H-` (`Home` and `Priority data`), `X-` (cross-tab or concurrent edits), `W-` (test web app actions, sync, outbox, reads, and sign-in), `C-` (Code.js `onEdit` jobs), `M-` (workbook menus), `EM-` (email kinds, modes, alerts, and template/config checks), `AC-` (`Address check`), `FX-` (formulas, protections, chips, and conditional formatting).

## Audit table

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| P-1 | People | Skip a row (type below a blank row) | plausible | to test | to test | to test | to test | to test | not yet |
| P-2 | People | Insert a row in the middle of the list | plausible | to test | to test | to test | to test | to test | not yet |
| P-3 | People | Sort the tab by one column, and by the whole sheet | plausible | to test | to test | to test | to test | to test | not yet |
| P-4 | People | Filter the tab and edit while filtered | plausible | to test | to test | to test | to test | to test | not yet |
| P-5 | People | Delete a row that has an ID or is booked on Shifts | plausible | to test | to test | to test | to test | to test | not yet |
| P-6 | People | Paste over a formula cell or a formula column | plausible | to test | to test | to test | to test | to test | not yet |
| P-7 | People | Copy a row that carries an ID or Web app link, and paste it as a new row | plausible | to test | to test | to test | to test | to test | not yet |
| P-8 | People | Rename, move, or delete a header | plausible | to test | to test | to test | to test | to test | not yet |
| P-9 | People | Type an unexpected value (a date as text, a name with a trailing space, a second email in one cell) | plausible | to test | to test | to test | to test | to test | not yet |
| P-10 | People | Undo after the app has written to the row | plausible | to test | to test | to test | to test | to test | not yet |
| S-1 | Shifts | Skip a row (type below a blank row) | plausible | to test | to test | to test | to test | to test | not yet |
| S-2 | Shifts | Insert a row in the middle of the list | plausible | to test | to test | to test | to test | to test | not yet |
| S-3 | Shifts | Sort the tab by one column, and by the whole sheet | plausible | to test | to test | to test | to test | to test | not yet |
| S-4 | Shifts | Filter the tab and edit while filtered | plausible | to test | to test | to test | to test | to test | not yet |
| S-5 | Shifts | Delete a row that is booked or has an ID | plausible | to test | to test | to test | to test | to test | not yet |
| S-6 | Shifts | Paste over a formula cell or a formula column | plausible | to test | to test | to test | to test | to test | not yet |
| S-7 | Shifts | Copy a row that carries an ID, Stack ID, or Emails sent chip, and paste it as a new row | plausible | to test | to test | to test | to test | to test | not yet |
| S-8 | Shifts | Rename, move, or delete a header | plausible | to test | to test | to test | to test | to test | not yet |
| S-9 | Shifts | Type an unexpected value (a date as text, a name with a trailing space, a second email in one cell) | plausible | to test | to test | to test | to test | to test | not yet |
| S-10 | Shifts | Undo after the app has written to the row | plausible | to test | to test | to test | to test | to test | not yet |
| S-11 | Shifts | Clear a chip in Emails sent | plausible | to test | to test | to test | to test | to test | not yet |
| S-12 | Shifts | Add a chip by hand in Emails sent | plausible | to test | to test | to test | to test | to test | not yet |
| S-13 | Shifts | Type a new volunteer over a Shifts row that already has Emails sent chips | plausible | to test | to test | to test | to test | to test | not yet |
| PL-1 | Places | Skip a row (type below a blank row) | plausible | to test | to test | to test | to test | to test | not yet |
| PL-2 | Places | Insert a row in the middle of the list | plausible | to test | to test | to test | to test | to test | not yet |
| PL-3 | Places | Sort the tab by one column, and by the whole sheet | plausible | to test | to test | to test | to test | to test | not yet |
| PL-4 | Places | Filter the tab and edit while filtered | plausible | to test | to test | to test | to test | to test | not yet |
| PL-5 | Places | Delete a row that has an ID or is used on Shifts | plausible | to test | to test | to test | to test | to test | not yet |
| PL-6 | Places | Paste over a formula cell or a formula column | plausible | to test | to test | to test | to test | to test | not yet |
| PL-7 | Places | Copy a row that carries an ID, and paste it as a new row | plausible | to test | to test | to test | to test | to test | not yet |
| PL-8 | Places | Rename, move, or delete a header | plausible | to test | to test | to test | to test | to test | not yet |
| PL-9 | Places | Type an unexpected value (a date as text, a name with a trailing space, a second email in one cell) | plausible | to test | to test | to test | to test | to test | not yet |
| PL-10 | Places | Undo after the app has written to the row | plausible | to test | to test | to test | to test | to test | not yet |
| A-1 | Availability | Skip a row (type below a blank row) | plausible | to test | to test | to test | to test | to test | 2026-12-12: no Availability tab on live or the copy; not applicable until the tab returns |
| A-2 | Availability | Insert a row in the middle of the list | plausible | to test | to test | to test | to test | to test | 2026-12-12: no Availability tab on live or the copy; not applicable until the tab returns |
| A-3 | Availability | Sort the tab by one column, and by the whole sheet | plausible | to test | to test | to test | to test | to test | 2026-12-12: no Availability tab on live or the copy; not applicable until the tab returns |
| A-4 | Availability | Filter the tab and edit while filtered | plausible | to test | to test | to test | to test | to test | 2026-12-12: no Availability tab on live or the copy; not applicable until the tab returns |
| A-5 | Availability | Delete a row that has an ID | plausible | to test | to test | to test | to test | to test | 2026-12-12: no Availability tab on live or the copy; not applicable until the tab returns |
| A-6 | Availability | Paste over a formula cell or a formula column | plausible | to test | to test | to test | to test | to test | 2026-12-12: no Availability tab on live or the copy; not applicable until the tab returns |
| A-7 | Availability | Copy a row that carries an ID, and paste it as a new row | plausible | to test | to test | to test | to test | to test | 2026-12-12: no Availability tab on live or the copy; not applicable until the tab returns |
| A-8 | Availability | Rename, move, or delete a header | plausible | to test | to test | to test | to test | to test | 2026-12-12: no Availability tab on live or the copy; not applicable until the tab returns |
| A-9 | Availability | Type an unexpected value (a date as text, a name with a trailing space, a second email in one cell) | plausible | to test | to test | to test | to test | to test | 2026-12-12: no Availability tab on live or the copy; not applicable until the tab returns |
| A-10 | Availability | Undo after the app has written to the row | plausible | to test | to test | to test | to test | to test | 2026-12-12: no Availability tab on live or the copy; not applicable until the tab returns |
| SL-1 | Sheet log | Skip a row (type below a blank row) | plausible | to test | to test | to test | to test | to test | not yet |
| SL-2 | Sheet log | Insert a row in the middle of the list | plausible | to test | to test | to test | to test | to test | not yet |
| SL-3 | Sheet log | Sort the tab by one column, and by the whole sheet | plausible | to test | to test | to test | to test | to test | not yet |
| SL-4 | Sheet log | Filter the tab and edit while filtered | plausible | to test | to test | to test | to test | to test | not yet |
| SL-5 | Sheet log | Delete a row that has an ID or a Stack ID used on Shifts | plausible | to test | to test | to test | to test | to test | not yet |
| SL-6 | Sheet log | Paste over a formula cell or a formula column | plausible | to test | to test | to test | to test | to test | not yet |
| SL-7 | Sheet log | Copy a row that carries an ID, and paste it as a new row | plausible | to test | to test | to test | to test | to test | not yet |
| SL-8 | Sheet log | Rename, move, or delete a header | plausible | to test | to test | to test | to test | to test | not yet |
| SL-9 | Sheet log | Type an unexpected value (a date as text, a name with a trailing space, a second email in one cell) | plausible | to test | to test | to test | to test | to test | not yet |
| SL-10 | Sheet log | Undo after the app has written to the row | plausible | to test | to test | to test | to test | to test | not yet |
| F-1 | Onboarding form responses | Edit a response row by hand | plausible | to test | Onboarding copy script tracks answers by row number; to test | to test | to test | to test | not yet |
| F-2 | Onboarding form responses | Sort the response rows | plausible | Protections are warning-only; to test | Onboarding copy script tracks answers by row number; to test | to test | to test | to test | not yet |
| F-3 | Onboarding form responses | Insert a row above existing responses | plausible | Protections are warning-only; to test | Onboarding copy script tracks answers by row number; to test | to test | to test | to test | not yet |
| F-4 | Onboarding form responses | Delete a response row | plausible | Protections are warning-only; to test | Onboarding copy script tracks answers by row number; to test | to test | to test | to test | not yet |
| F-5 | Onboarding form responses | Real-looking onboarding form answer arrives while test rows are being cleaned out cell by cell | Seen already | Rows cannot be deleted safely during cleanup; to test | Onboarding copy script tracks answers by row number and writes New Onboarding Signup to People (no Welcome due); to test | to test | to test | to test | not yet |
| F-6 | Onboarding form responses | Submit a form answer during an active audit case | plausible | to test | Copies answer to People as New Onboarding Signup (no Welcome due) and writes running account to Onboarding form log; to test | to test | to test | to test | not yet |
| E-1 | Email templates | Rename a key in column A | plausible | to test | to test | to test | to test | to test | not yet |
| E-2 | Email templates | Delete a mode row | plausible | to test | to test | to test | to test | to test | not yet |
| E-3 | Email templates | Break a fill-in in a subject or body cell | plausible | to test | to test | to test | to test | to test | not yet |
| E-4 | Email templates | Set a mode row to Send | plausible | to test | to test | to test | to test | to test | not yet |
| H-1 | Home | Tick a priority star in section 4 (Priority data) | plausible | to test | Bound script writes the editor email to Priority data "Ticked by"; to test | to test | to test | to test | not yet |
| X-1 | Shifts | Organizer and test app edit the same row within one minute | plausible | to test | to test | Outbox identity guard; to test | to test | to test | not yet |

### Test web app: volunteer page

Cases below run from the one test volunteer's link (`/v/<token>`) on the test app, with writes landing by hidden ID and the next timed run emailing only the operator HEY address.

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| W-1 | Shifts | Book a shift from `/v/<token>` (`?/book`) | plausible | to test | Next timed run sends `You're booked (with sheets)` to operator HEY only when `Confirmed with sheets`; to test | Checks open rows live, fills one open row by hidden ID with `Volunteer`, `Status`, blank `Emails sent`, blank `Going with a friend`, plus `Buddy` and sheets plan; to test | to test | to test | not yet |
| W-2 | Shifts | Take a shift into the picked tray (`/free/<slug>` or report Go again via `/v/<token>?/take`) | plausible | to test | No email until booked; to test | Places shift into `/v/<token>` `?pick=` tray with no DB booking or sheet write until `?/book`; to test | to test | to test | not yet |
| W-3 | Shifts | Cancel a booking from `/v/<token>/cant?/cancel` | plausible | to test | No shift email goes for a cancelled row; `reopenCancelledSpot_` ignores API writes; to test | Writes `Status = Cancelled` by hidden ID and queues `reopenRow` append once row reads `Cancelled`; to test | to test | to test | not yet |
| W-4 | Shifts | Put back a cancelled booking from `/v/<token>/cant?/putback` | plausible | to test | Next timed run holds `You're booked` until sheets are scheduled or in hand; to test | Leaves `Cancelled` row as record and fills an open row by hidden ID with `Volunteer`, `Status = Tentative`, `Stack ID`, and `Going with a friend`; to test | to test | to test | not yet |
| W-5 | Shifts / Sheet log | Submit after-shift report from `/v/<token>/report?/send` | plausible | to test | Stops `How did it go?` from coming due on that row; to test | Queues `Signatures reported`, `Status` (`Went` or `No-show` over held status), `Worth going back`, and `Report note` by hidden ID, plus `syncStack` if signatures > 0; to test | to test | to test | not yet |
| W-6 | Shifts / Sheet log | Switch booking sheets answer to `I already have sheets` (`/v/<token>/sheets?/have`) | plausible | to test | Next timed run sends `You're booked (with sheets)` to operator HEY only; to test | Updates `Shifts.Status` from `Tentative` to `Confirmed with sheets` by hidden ID and updates stack via `syncStack`; to test | to test | to test | not yet |
| W-7 | Shifts / Sheet log | Switch booking sheets answer to `I need sheets` (`/v/<token>/sheets?/need`) | plausible | to test | Once `Drop-off/pickup scheduled` is filled on `Sheet log`, next run moves to `Confirmed, sheets scheduled` and sends `booked-scheduled` to operator HEY only; to test | Sets `Shifts.Status` to `Tentative`, writes `Stack ID` by hidden ID, and claims or updates `Sheet log` (`Circulator`, `Sheets`, `Who delivers`, `Handoff location`); to test | to test | to test | not yet |
| W-8 | Sheet log | Ask for more sheets from `/v/<token>/more?/send` | plausible | to test | `Emails` script reads the new `Sheet log` row for `booked-scheduled` and `reminder` once scheduled; to test | Creates `sheet_ask` and `sheet_stack`, claiming or adding a `Sheet log` row by hidden ID without touching earlier lots; to test | to test | to test | not yet |
| W-9 | Shifts | Toggle `Going with a friend` Yes/No from `/v/<token>?/friend` | plausible | to test | No email triggered; to test | Writes `Yes` or `No` to `Shifts.Going with a friend` by hidden ID (leaves non-Yes/No text alone, separate from `People.Buddy`); to test | to test | to test | not yet |
| W-10 | People | Save `My usual days` from `/v/<token>?/usualdays` | plausible | to test | No email triggered; to test | Writes `People.Usual days` and `People.Usual times` by hidden ID expecting `knownCells`; to test | to test | to test | not yet |
| W-11 | Shifts | Tap Confirm (`?/confirm`) on `/v/<token>` | plausible | to test | No email triggered; to test | In synced mode refuses with `CONFIRM_LATER` and writes nothing; in moved mode marks booking `confirmed` in app DB only; to test | to test | to test | not yet |
| W-12 | App / Sheet runs | Tap `They haven't come` (`?/notcome`) on `/v/<token>` | plausible | to test | No sheet write or email; to test | Returns 404 in synced mode (`appEdits` required); in moved mode with petition on sets `sheet_run.flag = 'not_come'` and surfaces on `/updates`; to test | to test | to test | not yet |
| W-13 | App / Sheet runs | Tap `They came after all` (`?/came`) or `I got them` (`?/gotblank`) on `/v/<token>` | plausible | to test | No sheet write or email; to test | Returns 404 in synced mode; in moved mode clears `not_come` or logs `Blank sheets delivered` and closes run in app DB; to test | to test | to test | not yet |
| W-14 | App / Shifts | Download calendar file (`/v/<token>/calendar.ics`) | plausible | to test | No email triggered; to test | Streams my-shifts.ics for this volunteer's non-cancelled upcoming bookings (or `?b=` subset) with no DB or sheet write; to test | to test | to test | not yet |

### Test web app: organizer actions

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| W-15 | Shifts | Place or answer a booking on `/book` (`?/book`, `?/yes`, `?/no`, `?/cancel`) | plausible | to test | Timed email run picks up resulting `Tentative` / `Cancelled` state; to test | In synced mode (`answerer`) fills open `Shifts` row or updates `Status` by hidden ID; `move`/`remove`/`putback`/`plusone` return 403 until moved; to test | to test | to test | not yet |
| W-16 | App / Places | Change shift spots on `/places/[key]?/spots` | plausible | to test | No sheet write; to test | Returns 403 in synced mode (`changer`); in moved mode updates `shift.spots` in app DB (refuses below held count); to test | to test | to test | not yet |
| W-17 | App / Places | Add an event shift on `/places/[key]?/shift` | plausible | to test | No sheet write; to test | Returns 403 in synced mode (`changer`); in moved mode adds shift to event in app DB; to test | to test | to test | not yet |
| W-18 | App / Places | Remove a place or event on `/places/[key]?/remove` | plausible | to test | No sheet write; to test | Returns 403 in synced mode (`changer`); in moved mode archives place/event, drops empty future shifts and rules, keeps booked shifts; to test | to test | to test | not yet |
| W-19 | App / People | Edit person fields on `/people/[key]?/edit` | plausible | to test | No sheet write; to test | Returns 403 in synced mode (`changer`); in moved mode updates `PERSON_FIELDS` in app DB; to test | to test | to test | not yet |
| W-20 | People | Generate a new link on `/people/[key]?/newlink` | plausible | to test | Old `/v/<token>` stops working; new test-site link lands in `People.Web app link`; to test | Works in synced and moved (`linker`); revokes old token and queues `Web app link` write by hidden ID (`queueNewLink`); to test | to test | to test | not yet |
| W-21 | App / People | Archive a person on `/people/[key]?/archive` | plausible | to test | No sheet write; to test | Returns 403 in synced mode (`changer`); in moved mode sets `archived = true` and disables their `/v/<token>`; to test | to test | to test | not yet |
| W-22 | App / People | Add a person on `/people/new` | plausible | to test | No sheet write; to test | Returns 403 in synced mode (`changer`); in moved mode inserts `app:...` person row with `is_new = true` in app DB; to test | to test | to test | not yet |
| W-23 | Sheet log / App | Undo a tracked change via `/changes?/undo` | plausible | to test | Reverted `Sheet log` cells affect subsequent email runs; to test | Works in synced and moved; reverses tracked DB change and in synced mode `undoWithSheetLog` writes reverted `Sheet log` cells by hidden ID; to test | to test | to test | not yet |
| W-24 | Sheet log / App | Settle or re-link on `/updates` (`?/settle`, `?/keep`, `?/linkagain`, `?/clearcells`, `?/keepstack`) | plausible | to test | `linkagain`/`clearcells`/`keepstack` write to `Sheet log` by hidden ID in synced mode; to test | `settle`/`keep` (`changer`, moved) resolve disputed/cancelled runs; `linkagain`/`clearcells`/`keepstack` (synced) mend or clear `Sheet log` cells; to test | to test | to test | not yet |
| W-25 | App / Problems | Dismiss a stuck write on `/home/problems?/dismiss` | plausible | to test | No sheet write; to test | Sets `dismissed_at` on a held or given-up `sheet_write` so it leaves `/home/problems`; to test | to test | to test | not yet |
| W-26 | App / People | Import a made-up CSV or XLSX list on `/import` (`?/read`, `?/bring`) | plausible | to test | No sheet write; to test | Returns 403 in synced mode (`changer`); in moved mode matches or adds made-up rows in app DB via `importList`; to test | to test | to test | not yet |
| W-27 | App | Export workbook file on `/export` (`GET /export/file`) | plausible | to test | No sheet write; to test | Streams `volunteer-hq-<date>.xlsx` from app DB in any mode (`organizer`); to test | to test | to test | not yet |
| W-28 | App / Settings | Move over on `/settings/move` (`?/read`, `?/move`) | plausible | to test | Workbook reads stop after `moveOver`; to test | Runs fresh read, sets `mode = 'moved'`, builds `shift_rule` and 28 days of shifts, copies `Home` settings to `goal`, and folds `Sheet log` requests into `sheet_stack`; to test | to test | to test | not yet |
| W-29 | App / Settings | Move back on `/settings?/moveback` (before and after an edit) | plausible | to test | Workbook reads resume when moved back to `mirror`; to test | Removes generated `shift_rule`, app shifts, and unjoined folded stacks while `first_change_at` is null; refuses once any change is made in moved mode; to test | to test | to test | not yet |

### Test web app: sign-up and dedupe

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| W-30 | People / App | Look up volunteer by email or unique phone on `/join/[slug]` | plausible | to test | No sheet write; to test | Works in synced and moved (`groupForJoin`); `findByPhoneOrEmail` redirects reviewed person to `/v/<token>?first=1`, shows `pending` if `isHeld`, or `notfound` to form; to test | to test | to test | not yet |
| W-31 | People / App | Look up volunteer with shared phone number and first name on `/join/[slug]` | plausible | to test | No sheet write; to test | When >1 non-archived `People` rows share 10-digit phone, `findByPhoneOrEmail` asks for first name (`shared` screen) and matches only on unique first-word match; to test | to test | to test | not yet |
| W-32 | App / People | Submit a new person on `/join/[slug]/new` | plausible | to test | No sheet write (`moved` mode only; 404 in `synced`); to test | `matchOrAdd` creates new `person` (`source_tab = 'Sign-up page'`, `is_new = true`, held until `markReviewed`) and books picked shifts via `takeSpots`; to test | to test | to test | not yet |
| W-33 | App / People | Submit `/join/[slug]/new` with an existing email or phone | plausible | to test | No sheet write; to test | `matchOrAdd` dedupes by lowercased email first, then 10-digit phone (unarchiving if archived) and reuses existing person without overwriting fields; to test | to test | to test | not yet |

### Test web app: outbox write failures

Failure kinds from `src/lib/server/sync/sheets.ts` and retry/drop handling in `src/lib/server/sync/outbox.ts`.

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| W-34 | Shifts / People / Sheet log | Queue a write whose hidden `ID` row was deleted (`no-row`) | plausible | Row absent; to test | No script mail; to test | On `Shifts`/`People` retries on backoff up to `MAX_TRIES = 5`; on `Sheet log` holds immediately (`held_at`), calls `releaseLink`, and shows `HELD_NO_ROW_WORDS` on `/home/problems`; to test | to test | to test | not yet |
| W-35 | Shifts / People / Sheet log | Queue a write after renaming or deleting `ID` or target header (`no-column`) | plausible | Header missing; to test | No script mail; to test | `readHeaders`/`columnOf` returns `no-column`; retries on 1/2/4/8 min backoff up to `MAX_TRIES = 5`; to test | to test | to test | not yet |
| W-36 | Shifts / People / Sheet log | Queue a write into a cell or column holding a formula (`formula`) | plausible | Formula cell preserved (`valueRenderOption=FORMULA`); to test | No script mail; to test | Detects leading `=` and refuses to overwrite; retries up to `MAX_TRIES = 5` before giving up; to test | to test | to test | not yet |
| W-37 | Shifts / People / Sheet log | Queue a write after expected identity or cell text changed (`changed`) | plausible | Sheet edit stays intact; to test | No script mail; to test | Holds write immediately (`held_at`, `row_number`), does not retry, and lists moved/changed row on `/home/problems`; to test | to test | to test | not yet |
| W-38 | Shifts / People / Sheet log | Queue a write when two rows share the hidden `ID` (`duplicate`) | plausible | Copied row keeps duplicate ID until stamped or fixed; to test | No script mail; to test | Holds write immediately (`held_at`), does not retry, and lists `HELD_DUPLICATE_WORDS` on `/home/problems`; to test | to test | to test | not yet |
| W-39 | Shifts | Queue `reopenRow` append before the cancelled row reads `Cancelled` (`waiting`) | plausible | No open row added while condition unmet; to test | No script mail; to test | `appendRow` checks `when: { ID, Status: 'Cancelled' }`, returns `waiting`, and retries on backoff until ready or `MAX_TRIES = 5`; to test | to test | to test | not yet |
| W-40 | Shifts / People / Sheet log | Trigger a Google API error or 20s timeout during outbox drain (`google-error` / `timeout`) | plausible | Sheet unchanged; to test | No script mail; to test | Non-2xx or aborted call returns `google-error` or `timeout` and schedules retry at 1/2/4/8 min backoff; to test | to test | to test | not yet |
| W-41 | Shifts / People / Sheet log | Let a retryable outbox failure hit 5 tries (`MAX_TRIES = 5`) | plausible | Sheet unchanged; to test | No script mail; to test | Sets `given_up_at`, stops retrying, lists `Not written to the workbook` on `/home/problems`, and for a `Sheet log` claim calls `releaseLink` and `forgetOpenRow`; to test | to test | to test | not yet |
| W-42 | Shifts / App | Let a held or given-up booking fill be dropped on the next workbook read | plausible | Sheet keeps competing booking or original state; to test | No script mail; to test | `captureStuckBookings` and `markDroppedBookings` set `dropped_at` and `volunteer_notice` shown on `/v/<token>` (dismissable) and list on `/updates`; to test | to test | to test | not yet |

### Test web app: lasting read failures

Lasting read failure kinds in `src/lib/server/sync/watch.ts` (`LASTING_KINDS`) and recovery.

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| W-43 | Shifts (or required tab) | Rename or delete a required tab (`missing-tab`) | plausible | Tab missing; to test | Bound/email scripts may fail or skip; to test | `runRead` sets `last_read_error` to `missing-tab`, logs failed `import_run`, keeps prior mirror data, and `watch.ts` `settled` pauses reads for same `modifiedTime`; to test | to test | to test | not yet |
| W-44 | Shifts / People | Rename or delete a required header (`missing-header`) | plausible | Header missing; to test | Email scripts fail on missing columns; to test | `runRead` sets `last_read_error` to `missing-header`, logs failed `import_run`, keeps prior mirror data, and `watch.ts` `settled` pauses reads for same `modifiedTime`; to test | to test | to test | not yet |
| W-45 | Workbook | Unshare the `vhq-audit` service account mid-case (`not-shared`) | plausible | Workbook intact; to test | Scripts keep running as Dom; to test | `fetchWorkbook` gets HTTP 403 (`not-shared`), `runRead` saves `last_read_error = 'not-shared'`, and `watch.ts` `settled` records `seen:<orgId>`; to test | to test | to test | not yet |
| W-46 | Workbook | Recover after `missing-tab`, `missing-header`, or `not-shared` is fixed | plausible | Restored tab/header or sharing; to test | Scripts resume normally; to test | Re-sharing alone may leave Drive `modifiedTime` unchanged (`settled` skips until an edit or `/home/connect?/check`); good read clears `last_read_error` and resumes minute sync; to test | to test | to test | not yet |

### Test web app: sync toggle and sign-in

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| W-47 | Settings / App | Turn sync off (`?/syncoff`) then back on (`?/sync`, `sync_since`) | plausible | Sheet intact; to test | No script mail; to test | `turnOffSync` blocks only on pending (not held/given-up) writes; `turnOnSync` sets `sync_since = now` so pre-off app writes no longer count in `lastAppValue`; to test | to test | to test | not yet |
| W-48 | App / Schedule | Observe `netlify/functions/read-workbooks.mts` during the off-hours window (05:00 to 10:59 UTC) | plausible | Sheet intact; to test | No script change; to test | Cron `*/15 0-4,11-23 * * *` skips mirror reads, `backstopRead`, `upkeep`, and `rememberSyncedGroups` during 05:00 to 10:59 UTC (minute `checkWorkbooks` still runs for known synced groups); to test | to test | to test | not yet |
| W-49 | App / Sign-in | Sign in with an account on `OPERATOR_EMAILS` (`/sign-in` -> `/sign-in/callback`) | plausible | None; to test | None; to test | Creates `operator_session` cookie (and `session` if a group member) and redirects to `/schedule` (member) or `/admin` (operator-only); to test | to test | to test | not yet |
| W-50 | App / Sign-in | Sign in with a verified Google account not in `member` or `OPERATOR_EMAILS` | plausible | None; to test | None; to test | Sets no session cookie and redirects to `/sign-in/not-added`; to test | to test | to test | not yet |

### Test spreadsheet: Code.js onEdit jobs

Cases below run as interactive edits in Chrome on Volunteer HQ (audit) so simple `onEdit` triggers in Code.js fire.

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| C-1 | Places | Rename a place in `Places.Name` (and test >5 renames at once or duplicate name) | plausible | `Shifts.Location` updates for 1 to 5 non-duplicate renames (skipping formulas); to test | `renamePlace_` updates `Shifts.Location` and `Name last saved (automatic)`, or toasts refusal on >5 rows or duplicate name; to test | Next read sees updated place and shift keys cleanly; to test | to test | to test | not yet |
| C-2 | Places | Untick then re-tick `Places.Send volunteers` | plausible | Untick clears data validation on matching `Shifts.Location` cells; re-tick restores `Place list for Shifts (automatic)` rule; to test | `sendVolunteersUntick_` updates `Shifts.Location` validation without adding rows; to test | Next read hides or restores open shifts for that place; to test | to test | to test | not yet |
| C-3 | Home / Highlights | Toggle `Show` or edit `Order` in `Home` Settings (`VHQ_HL_*`) | plausible | `Highlights` rows hide/show or reorder via upward `moveRows`; to test | `highlightsToggled_` -> `vhqApplyHighlights_` matches Col H keys down to `highlights_end`; to test | App ignores `Highlights`; to test | to test | to test | not yet |
| C-4 | Home / Priority data | Tick `★` in `Home` section 4 twice (on then off) | plausible | Checkbox resets to `FALSE`; `Home` `★` indicator reads `Priority data`; to test | `togglePriority_` (`VHQ_Section4`) adds then deletes `(Place, Date)` row on `Priority data` with `Ticked on` and `Ticked by`; to test | Next read syncs `priority_star` rows; to test | to test | to test | not yet |
| C-5 | Home / Home data | Change a signature count or rename a `Source` in `VHQ_Counts` on `Home` | plausible | `As of` updates to today; weekly table sums `Home data` (`VHQ_History`); to test | `logCountChange_` appends delta row to `Home data` (`Change = 0` on `Source` rename); to test | Next read syncs `count_change` and `count_source`; to test | to test | to test | not yet |
| C-6 | Shifts | Set `Shifts.Status` to `Cancelled` (or `Rescheduled`) on a booked future row in the sheet | plausible | New open row appended (`Date`, `Start`, `End`, `Location`; blank `Volunteer`/`Status`/`Emails sent`/`ID`, copied `Time`/`Spots`); cell note prevents double reopen; to test | `reopenCancelledSpot_` appends open row and adds note; `onEditEmails` does not email cancelled row; to test | Next read stamps new `ID` on reopened row and marks old booking `cancelled`; to test | to test | to test | not yet |
| C-7 | Sheet log / Shifts | Type a date in `Sheet log.Drop-off/pickup scheduled` for a stack linked to a `Tentative` `Shifts` row | plausible | Matching non-started `Tentative` `Shifts` rows move to `Confirmed, sheets scheduled` (formula cells skipped); to test | `sheetLogScheduled_` -> `emailsApplyConfirmMoves_` moves `Shifts.Status`, then `onEditWelcome` / `runWelcome` queues `You're booked (sheets scheduled)`; to test | Next read updates booking state to `confirmed`; to test | to test | to test | not yet |
| C-8 | Email templates | Pick an email in `Email templates!C3` (`Jump to`) | plausible | `C3` resets to `Jump to an email…`, collapsed row groups expand, cursor moves to Subject cell; to test | `jumpToEmail_` locates key in column A and focuses `C` on `row + 1`; to test | App ignores cursor/collapse state; to test | to test | to test | not yet |

### Test spreadsheet: workbook menus (removed 2026-12-11)

Historical cases from before the `Volunteer HQ` menu and `lost-link` email were removed on 2026-12-11 (editor-run helpers remain in Apps Script; `M-1` to `M-7` no longer exist in the live UI).

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| M-1 | Places / Shifts | *(Removed 2026-12-11)* Run `Volunteer HQ > Add open spots for this place` on a selected `Places` row | retired | Appends open `Shifts` rows (`Location` first, copied `Time`/`Spots` formulas, blank `Emails sent`) and ticks `Send volunteers`; retired | `vhqAddOpenSpots` removed on 2026-12-11; retired | Next read stamps IDs on new open rows and offers them; retired | retired | none (menu removed) | retired 2026-12-11 |
| M-2 | Shifts | *(Removed 2026-12-11)* Run `Volunteer HQ > Repeat last week's open spots` | retired | Copies `today-7`..`today-1` slots (not `Cancelled`/`Rescheduled`/`Moved`, accepted by `vhqPlaceRefusal_`, not already full) to `+7 days` as open rows; retired | `vhqRepeatLastWeek` removed on 2026-12-11; retired | Next read stamps IDs on repeated open rows; retired | retired | none (menu removed) | retired 2026-12-11 |
| M-3 | Highlights | *(Removed 2026-12-11)* Run `Volunteer HQ > Refresh Highlights` | retired | Re-applies `Show` and `Order` visibility/order on `Highlights`; retired | `vhqRefreshHighlights` removed on 2026-12-11 (`vhqApplyHighlights_` stays for `onEdit` and editor use); retired | App ignores `Highlights`; retired | retired | none (menu removed) | retired 2026-12-11 |
| M-4 | Onboarding form log | *(Removed from menu 2026-12-11)* Run `Onboarding form copy > Check all answers (no changes)` | retired | `People` untouched; `Dry run` rows cleared and regenerated on `Onboarding form log`; editor-run only | `scMenuCheckAll` removed on 2026-12-11; editor-run copy helpers remain | App ignores `Onboarding form log`; retired | retired | none (menu removed) | retired 2026-12-11 |
| M-5 | People / Onboarding form log | *(Removed from menu 2026-12-11)* Run `Onboarding form copy > Copy all answers now` | retired | Uncopied responses, catch-up suggestions, and catch-up grid applied to `People`; logged to `Onboarding form log`; editor-run via `scRunAll_` | `scMenuCopyAll` removed on 2026-12-11 (`scRunAll_` remains in editor) | Next read picks up new/updated `People` rows and stamps blank IDs; to test via editor | retired | none (menu removed) | retired 2026-12-11 |
| M-6 | Workbook | *(Removed from menu 2026-12-11)* Run `Onboarding form copy > Turn off for me` (then `Turn on for me`) | retired | None; retired | `scMenuTurnOff` / `scMenuTurnOn` removed on 2026-12-11; editor-run trigger install remains | App unaffected; retired | retired | none (menu removed) | retired 2026-12-11 |
| M-7 | People | *(Removed 2026-12-11)* Select one `People` row and run `Copy lost-link email for this person` | retired | Nothing written to any cell; retired | `emailsLostLinkSelected` and `lost-link` removed on 2026-12-11; retired | App unaffected; retired | retired | none (removed) | retired 2026-12-11 |

### Test spreadsheet: email kinds, modes, and checks

Cases below test `apps-script/welcome/` and `apps-script/emails/` on Volunteer HQ (audit) with `Audit settings` confining all mail to the operator addresses.

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| EM-1 | Email templates / Shifts | Set `booked mode` to `Draft` for a future `Confirmed with sheets` shift of the test volunteer | plausible | `Confirmation` chip and `Confirmation drafted <date>` note written to `Shifts.Emails sent`; to test | Creates one Gmail draft to operator HEY only; `@example.com` rows held by recipient guard; to test | App reads `Emails sent`; to test | to test | to test | not yet |
| EM-2 | Email templates / Shifts | Set `booked mode` to `Send` for a future `Confirmed with sheets` shift of the test volunteer | plausible | `Confirmation` chip and `Confirmation sent <date>` note written to `Shifts.Emails sent`; to test | Sends one email to operator HEY only; `@example.com` rows held by recipient guard; to test | App reads `Emails sent`; to test | to test | to test | not yet |
| EM-3 | Email templates / Shifts | Set `booked-scheduled mode` (or `booked mode`) to `Draft` for a future `Confirmed, sheets scheduled` shift | plausible | `Confirmation` chip and `Confirmation drafted <date>` note written to `Shifts.Emails sent`; to test | Renders `{sheets line}` from `Sheet log` and creates one Gmail draft to operator HEY only; to test | App reads `Emails sent`; to test | to test | to test | not yet |
| EM-4 | Email templates / Shifts | Set `booked-scheduled mode` (or `booked mode`) to `Send` for a future `Confirmed, sheets scheduled` shift | plausible | `Confirmation` chip and `Confirmation sent <date>` note written to `Shifts.Emails sent`; to test | Renders `{sheets line}` from `Sheet log` and sends one email to operator HEY only; to test | App reads `Emails sent`; to test | to test | to test | not yet |
| EM-5 | Email templates / Shifts | Set `reminder mode` to `Draft` and test before vs after `reminder time` on day before a confirmed shift | plausible | Nothing before `reminder time`; `Day-before` chip + `drafted` note (or `not sent, booked` if booked in same run) after; to test | Renders `{sheets line}` and `{with line}` and creates one Gmail draft to operator HEY only; invalid `reminder time` holds and alerts; to test | App reads `Emails sent`; to test | to test | to test | not yet |
| EM-6 | Email templates / Shifts | Set `reminder mode` to `Send` and test before vs after `reminder time` on day before a confirmed shift | plausible | Nothing before `reminder time`; `Day-before` chip + `sent` note after; to test | Sends one email to operator HEY only after `reminder time`; invalid `reminder time` holds and alerts; to test | App reads `Emails sent`; to test | to test | to test | not yet |
| EM-7 | Email templates / Shifts | Set `report mode` to `Draft` and test `report time` and the 5-day window (`date+1`..`date+5` vs `date+6`) | plausible | `After-shift` chip + `drafted` note written for `date+1` (from `report time`) through `date+5`; `date+6` skipped; to test | Renders `{report link}` and creates one Gmail draft to operator HEY only within window; invalid `report time` holds and alerts; to test | App reads `Emails sent`; to test | to test | to test | not yet |
| EM-8 | Email templates / Shifts | Set `report mode` to `Send` and test `report time` and the 5-day window (`date+1`..`date+5` vs `date+6`) | plausible | `After-shift` chip + `sent` note written within `date+1`..`date+5`; `date+6` skipped; to test | Sends one email to operator HEY only within window; invalid `report time` holds and alerts; to test | App reads `Emails sent`; to test | to test | to test | not yet |
| EM-9 | Email templates | *(Removed 2026-12-11)* Set `lost-link mode` (if present) to `Draft` or `Send` | retired | No chip or note written; retired | `lost-link` and `emailsLostLinkSelected` removed on 2026-12-11; retired | App unaffected; retired | retired | none (removed) | retired 2026-12-11 |
| EM-10 | Email templates / Script | Trigger a failure alert (`welcomeFail_` and `emailsFail_`) twice in one day | plausible | Sheet unchanged; to test | Mails running Gmail account (when listed on `Audit settings`) at most once per day using `welcomeFailureMailedOn` / `emailsFailureMailedOn`; to test | App unaffected; to test | to test | to test | not yet |
| EM-11 | Email templates | Set `send as` to an address other than the running Gmail account while a mode is `Draft` or `Send` | plausible | No email chips written; to test | Both Welcome and shift scripts hold all mail (`send-as`) and trigger the once-daily failure alert; to test | App reads `Email templates`; to test | to test | to test | not yet |
| EM-12 | Workbook / Script | Change spreadsheet time zone to differ from script time zone | plausible | No email chips written; to test | Both Welcome and shift scripts stop with the Eastern time mismatch error and send the once-daily failure alert; to test | App reads group `time_zone` separately; to test | to test | to test | not yet |
| EM-13 | Email templates | Introduce template errors (blank subject/body, unknown `{fill-in}`, stray brace, unfit fill-in, multi-line fill-in in subject, missing `{your link}`/`{report link}`) | plausible | Broken email kind writes no chips; other kinds keep running; to test | `checkTemplate` / `emailsCheckTemplate` holds the broken kind (`template`) and sends the once-daily failure alert; to test | App marks broken rows red on `/home/connect` and template previews; to test | to test | to test | not yet |
| EM-14 | Email templates / Shifts | Leave a shift email mode `Off` while a shift comes due, then switch the mode to `Draft` or `Send` | plausible | `Emails sent` receives the chip with `not sent, Off <date>` note while `Off`; to test | `emailsPlan` marks due rows `not sent, Off`, so switching to `Draft` or `Send` later sends nothing for those rows; to test | App reads `Emails sent`; to test | to test | to test | not yet |
| EM-15 | People / Shifts / Audit settings | Make a Welcome or shift email due for an `@example.com` row not on `Audit settings` | plausible | No chip or note written (`not-allowed`); to test | `mailAllowed` holds the row and logs `recipient not allowed on this copy`; to test | App unaffected; to test | to test | to test | not yet |

### Test spreadsheet: address check

Cases below run with Script Property `addressCheckOn` set to `yes` on Volunteer HQ (audit).

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| AC-1 | People / Address check | Run timed script against made-up DC addresses on `People.Home address` | plausible | Rows omitted from hidden `Address check` tab; `People` untouched; to test | `emailsAddressRun_` caches `ok|<date>` in `emailsAddress:<hash>` Script Property; to test | App ignores `Address check`; to test | to test | to test | not yet |
| AC-2 | People / Address check | Run timed script with the made-up out-of-DC address on `People.Home address` | plausible | Hidden `Address check` lists `[row, 'Home address is outside Washington, DC']`; `People` untouched; to test | `emailsAddressVerdict` returns `outside` and caches `outside|<date>`; to test | App ignores `Address check`; to test | to test | to test | not yet |
| AC-3 | People / Address check | Run timed script with the made-up non-existent address on `People.Home address` | plausible | Hidden `Address check` lists `[row, 'Home address not found in Washington, DC']`; `People` untouched; to test | `emailsAddressVerdict` returns `none` (`ZERO_RESULTS`) and caches `none|<date>`; to test | App ignores `Address check`; to test | to test | to test | not yet |
| AC-4 | People / Address check | Fix or clear a flagged `People.Home address` and wait one timed run | plausible | Cleared row disappears from hidden `Address check`; to test | `emailsAddressPlan` drops stale `emailsAddress:<hash>` properties and rewrites `Address check`; to test | Next read updates `People.home_address`; to test | to test | to test | not yet |

### Test spreadsheet: onboarding form (extended)

Cases below use the restricted `Onboarding form (audit)` linked to Volunteer HQ (audit) with made-up `@example.com` answers (or operator HEY only when testing Welcome).

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| F-7 | Onboarding form responses / People | Submit a new answer for someone not on `People` | plausible | Appends `People` row (`Status = New Onboarding Signup`, `Onboarding form on file = Yes`, `Volunteer prospect = Y`, note on `Name`); to test | `onSetupFormSubmit` -> `scPlan` (`match.kind === 'none'`) logs `New person` and `Copied` to `Onboarding form log`; to test | Next read imports new person and queues `Web app link`; to test | to test | to test | not yet |
| F-8 | Onboarding form responses / People | Submit a re-submission for someone already on `People` | plausible | Updates changed fields, flips blank/`Left message`/`Maybe`/`No` `Status` to `Re-submitted onboarding form`, keeps onboarded statuses, appends `Notes`; to test | `scPlan` (`match.kind === 'row'`) logs `Changed`, any `Check: email/phone changed`, and `Copied` to `Onboarding form log`; to test | Next read updates person fields in app DB; to test | to test | to test | not yet |
| F-9 | Onboarding form responses / People | Edit an existing response in Google Forms (same row, original `Timestamp`) | plausible | Response row updates in place, but `People` cells do not update; to test | `scApply_` sees `(Responses row, Answer time)` already logged as `Copied` (`seen === true`) and skips re-applying edited fields; to test | App stays with stale `People` row; to test | to test | to test | not yet |
| F-10 | Onboarding form responses / People | Submit an answer with availability grid selections (and test missing grid header) | plausible | `People.Usual days` and `People.Usual times` receive formatted chips; to test | `scReadGrid_`, `scGridDays`, and `scGridTimes` map `Morning`/`Afternoon`/`Evening` to chips, or log `Error` if grid columns are missing; to test | Next read syncs `usual_days` and `usual_times`; to test | to test | to test | not yet |
| F-11 | Onboarding form responses / People | Submit an answer with repeated place/event and organization suggestions | plausible | Appends formatted `Suggested place: ...; Organization: ...` line to `People.Notes`; adds no `Places` row; to test | `scPages_` and `scNotesLine_` log `Changed` (`Notes`) and `Organization noted` to `Onboarding form log`; to test | Next read imports updated `Notes`; to test | to test | to test | not yet |
| F-12 | Onboarding form responses / People | Submit an answer matching a `People` name whose email and phone disagree (or matching two rows) | plausible | `dupe` adds a new row; `many` writes nothing to `People`; to test | `scFindMatch` logs `Check: possible duplicate` (`dupe`) or `Check: more than one match` (`many`) in `Onboarding form log`; to test | Next read reflects duplicate or unchanged rows; to test | to test | to test | not yet |

### Test spreadsheet: formulas and formatting after a build

Checks run on Volunteer HQ (audit) right after a build and app connect (`clean + app`).

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| FX-1 | Home | Inspect `Home` formulas after build and app connect | plausible | Counts, open spots, section 4 `★` indicators, `VHQ_Counts`/`VHQ_History` totals, and `Onboarding form copy` status resolve with no formula errors; to test | Scripts read named ranges (`VHQ_Goal`, `VHQ_Counts`, `VHQ_History`, `VHQ_Section4`, `VHQ_HL_*`); to test | App reads `Home data` mirror settings and counts; to test | to test | to test | not yet |
| FX-2 | Highlights | Inspect `Highlights` 7 sections after build | plausible | All 7 sections (`signatures`, `snapshot`, `coverage`, `scheduled14`, `unassigned`, `tocall`, `sheetsout`) render made-up data; to test | `vhqApplyHighlights_` reads Col H keys and `highlights_end` sentinel; to test | App ignores `Highlights`; to test | to test | to test | not yet |
| FX-3 | Needs Attention | Inspect `Needs Attention` (formerly `Problems`) formula tab for made-up edge cases | plausible | Surfaces the over-full 3-for-2 shift, the overlapping double booking, the shared-name volunteer ambiguity on `Shifts`, and the two people missing `Onboarding form on file`; to test | Scripts do not write `Needs Attention`; to test | App surfaces corresponding problems on `/home/problems`; to test | to test | to test | not yet |
| FX-4 | Priority data | Inspect `Priority data` and its `★` formula link to `Home` | plausible | `(Place, Date)` rows on `Priority data` light up `★` on `Home` section 4; to test | `togglePriority_` writes `Place`, `Date`, `Ticked on`, and `Ticked by` by header; to test | App syncs `Priority data` into `priority_star`; to test | to test | to test | not yet |
| FX-5 | Highlights / Onboarding form responses / Formula ranges | Edit protected formula tabs/columns, `Highlights`, and `Onboarding form responses` as editor | plausible | Protections are `warningOnly: true`; warning appears without blocking `onEdit` or installable triggers; to test | Simple `onEdit` and `onSetupFormSubmit` keep running cleanly when protections stay warning-only; to test | App writes skip formula cells (`formula`); to test | to test | to test | not yet |
| FX-6 | People / Shifts | Inspect chip dropdowns and multi-select UI settings after copy and app/script writes | plausible | `People` (`Email Status`, `Preferred areas to volunteer` Ward chips, `Usual days`, `Usual times`) and `Shifts` (`Emails sent`, `Status`, `Going with a friend`) keep multi-select chip style with no invalid red corners; to test | Scripts write comma-separated chip values (`addEmailChip`, `scAreaNames_`, `scGridDays`/`scGridTimes`); to test | App writes chip-compatible text (`Usual days`, `Usual times`, `Going with a friend`, clears `Emails sent`); to test | to test | to test | not yet |
| FX-7 | People / Shifts / Home / Needs Attention / Sheet log | Inspect conditional formatting after build and script/app edits | plausible | `New Onboarding Signup`/`Re-submitted onboarding form` pink rows on `People`, `Shifts.Status` colors, and `Home`/`Needs Attention`/`Sheet log` highlights match live; to test | Scripts set `Name` notes and `Status` values that drive formatting rules; to test | App writes `Status` and `Usual days`/`Usual times` without clearing formatting; to test | to test | to test | not yet |
