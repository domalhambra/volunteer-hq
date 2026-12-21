# Workbook spot builder (`Places` Display Shifts (in Shifts tab), `Refresh all places`, and `Shifts` Ward)

Status: approved by Dom on 2026-12-18. Phase 1 implemented in `apps-script/spots/Core.js`, `apps-script/spots/Main.js`, and `apps-script/welcome/Main.js`, verified by `tests/appsScript/spots.test.ts`.

## Why

Adding and adjusting open shift spots by hand on `Shifts` required repeating rows for each shift window and day, and `Shifts` lacked a `Ward` column showing the place's `Area` beside `Location`. Organizers need a repeatable, reversible way to generate and adjust upcoming open `Shifts` rows directly from each `Places` row without ever deleting volunteer bookings or creating duplicates.

## Columns

1. **Places (`Spots per shift`, `Display Shifts (in Shifts tab)`):** inserted immediately after `Hours` (columns L and M on the 20-column `Places` sheet; renamed from `Create Shifts` on 2026-12-20, and both names read).
   - `Spots per shift`: whole number, required (`0` to undo; a blank is refused, 2026-12-21, was `1` when blank).
   - `Display Shifts (in Shifts tab)`: checkbox (`FALSE` by default; unticks itself when done). A cell note on `Display Shifts (in Shifts tab)` stores human-readable and machine-parseable fill memory so sorting `Places` moves the memory with its row.
2. **Shifts (`Ward`):** inserted immediately after `Location` (column F on `Shifts`; G once `Automatic or Manual` sits between them, 2026-12-21).
   - Holds a per-row lookup formula matching the pattern used by `Time` and `Spots`, looking up `TRIM(Location)` in `Places!A2:A` (`Name`) and returning `Places!D2:D` (`Area`), or blank when missing or unmatched.
   - `apps-script/spots/Main.js` and `~/Backups/volunteer-hq/script/Code.js` (`newShiftsRow_`) copy pre-filled formulas down when inserting beyond existing rows, and never overwrite formula cells.
   - `ID` shifts one column right; generated open rows receive unique 12-character base64url IDs (`spotsNewId`) so the `Shifts` sort guard in `apps-script/emails/Core.js` continues to track every row cleanly.

`Shifts` also has an optional `Automatic or Manual` column after `Location` (2026-12-21). `spotsAppendShiftsRows_` writes `Automatic` on each row it adds. The workbook's own `onEdit` writes `Manual` on a row a person types or pastes. Without the column, nothing is written.

## Fill behavior (`spotsPlanRow`)

When `Display Shifts (in Shifts tab)` is ticked on a `Places` row (under `onEditWelcome` in `apps-script/welcome/Main.js` sharing `LockService.getScriptLock()`):

1. **Date window:** fills dates from tomorrow through 14 days from today in `America/New_York`, capped at `SPOTS_CAMPAIGN_END` (`2027-01-03`).
2. **Skip dates:** dates in `SPOTS_SKIP_DATES` (`2026-12-25`, `2027-01-01`) never receive newly created spots.
3. **Eligibility and refusals:** a row requires `Name`, `Status` other than `Done` or `Suggested`, `Info is in Order` ticked (`TRUE`), membership in `Place list for Shifts (automatic)` (a row missing from it is refused with the cause: `Event date has passed (Sat, Dec 5).`, `Type must be Location or Event.`, or `The place list isn't picking up this row. Tell Dom.`), a valid whole-number `Spots per shift` (a blank is refused as missing), both `Start time` and `End time` on half-hour marks with `End > Start` (an off-half-hour time is refused naming the time), and either `Days (locations)` or `Date (events)`. Planned rows are checked against `Shifts` strict validation before any sheet writes; when invalid, inactive, or not listed for `Shifts`, nothing is added or removed, the reason is written to the `Display Shifts (in Shifts tab)` cell note, and the box unticks. Newly generated `Shifts` rows have `Start` and `End` forced to plain text (`@`), are built in full (preserving formula columns `Time`, `Ward`, and `Spots`), and are written in one `setValues` followed by `SpreadsheetApp.flush()` inside `try`; if any write throws, added rows are rolled back, the box unticks, and the note records `Not filled:` with the error kind only.
4. **Window splitting (`spotsSplitWindow`):** windows longer than 2.5 hours (`150` minutes) split into the fewest pieces of at most 2.5 hours on half-hour boundaries, as equal as half hours allow, with earlier pieces getting any extra half hour (for example `9am–1pm` -> `9am–11am` and `11am–1pm`; `3pm–6pm` -> `3pm–4:30pm` and `4:30pm–6pm`; `9am–12:30pm` -> `9am–11am` and `11am–12:30pm`; `10am–4pm` -> `10am–12pm`, `12pm–2pm`, `2pm–4pm`; `8:30am–11am` stays whole; `9am–2:30pm` -> `9am–11am`, `11am–1pm`, `1pm–2:30pm`).
5. **Matching and counts:** each piece receives `Spots per shift` identical rows (a blank is refused). Existing active `Shifts` rows (`Status` not `Cancelled` or `Rescheduled`) at the same `Location` and date whose times sit inside the `Places` row's window and overlap the piece count toward that piece's spot total, whether hand-typed or generated. Re-ticking creates zero duplicates.
6. **Reducing counts and booked rows:** lowering `Spots per shift` deletes only empty open rows (`Volunteer` blank and no `Status`). Booked rows are never modified or removed; if booked rows exceed `Spots per shift`, all remain and are listed in the `Display Shifts (in Shifts tab)` note.
7. **Out-of-date rows:** empty future rows inside the active date window at that `Location` whose times fit none of that place's active `Places` rows for that day (across all non-`Done` rows with positive or blank spots, so a refused blank row's open shifts are kept, so multi-window places like `Columbia Heights Metro Station` never conflict) are deleted; booked non-fitting rows stay and are listed in the note.
8. **Deleted days stay deleted:** on a subsequent tick with unchanged `Start time` and `End time`, a piece on a date on or before the note's remembered filled-through date is skipped if zero matching rows exist on `Shifts`; shifts that still have rows adjust up or down normally, and dates after the remembered filled-through date are filled. Unparseable notes fall back cleanly to never-filled while still respecting existing rows.
9. **Changed times:** if `Start time` or `End time` changed since the note, the row fills cleanly from tomorrow while out-of-date rules clean empty old-time rows and list any booked old-time rows.
10. **Progress pop-ups (2026-12-18):** a tick can queue behind other edit triggers for about half a minute, so as soon as the handler sees a ticked box it shows a toast, `Displaying shifts for the next two weeks. This can take about half a minute.` (was `Creating Shifts...` until 2026-12-20), before taking the lock. When the run ends it shows `Done. Hover over the box to see what changed.`, or `Not displayed. Hover over the box to see why.` after an error (notes say `Displayed` and `Not displayed` from 2026-12-20; older `Filled` notes still read as memory). Progress never goes in the cell note, because the note holds the row's fill memory. Unticking shows no toast.
11. **Undo (`Spots per shift` = `0`):** removes every empty row belonging to that `Places` row's windows in the active range, lists booked rows in the note, writes a `Cleared ...` note (clearing active memory), and unticks.

## Menu (`Volunteer HQ › Refresh all places`)

Simple `onOpen` in `apps-script/spots/Main.js` adds a single-item `Volunteer HQ` menu with `Refresh all places`. It previews (`Name (Start–End)`, the first 20 and a count of the rest) every named `Places` row with `Info is in Order` ticked and `Status` not `Done` or `Suggested`, plus non-`Done` rows whose `Display Shifts (in Shifts tab)` note holds a parseable active memory, lets the organizer confirm with OK or Cancel, runs all selected rows sequentially under `LockService.getScriptLock()`, and shows a summary dialog. Rows never ticked are included since 2026-12-21. Shifts match a place by exact name, so when upcoming active shifts use a name that is not on `Places`, the preview lists those names and counts first and asks the organizer to cancel and correct them; it changes nothing itself, and a tick on one row does not run this check.

## Safety

No cell values (names, volunteers, notes, times, or dates) are ever written to script logs; logs record tab names, row numbers, counts, and error kinds only. No changes to `appsscript.json` OAuth scopes are needed.
