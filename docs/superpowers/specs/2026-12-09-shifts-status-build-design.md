# Shifts Status build: design

_Historical record (2026-12-09): the workbook Problems tab was renamed Needs Attention and the Volunteer HQ menu (including Repeat last week) was removed on 2026-12-11 (see `docs/decisions.md`)._

Status: approved by Dom (2026-12-09), with K and L renamed. Building.

Source: Dom's walkthrough with Lea on 2026-12-09 and Dom's decisions after it. The meeting notes and the ripple maps live outside the repo, because they quote real volunteers. This spec carries what the build needs. Its plan is `docs/superpowers/plans/2026-12-09-shifts-status-build.md`.

The workbook, its Apps Script and the web app all match status words exactly. So the three ship together, in the order the plan gives.

## 1. The Shifts Status list (Shifts H)

| Value | Meaning | Who sets it | Held? | Email |
|---|---|---|---|---|
| Tentative | Not confirmed yet: a phone ask, or an online booking that needs sheets | Lea by hand; the self-scheduler on "I need sheets"; the app's Pencil in | Yes | None at booking |
| Confirmed, sheets scheduled | Confirmed; a drop-off or pickup has a date | The script, when a date goes into the Sheet log scheduled column (section 3); or Lea by hand | Yes | Confirmation, once |
| Confirmed with sheets | Confirmed and holding sheets | The self-scheduler on "I already have sheets"; or Lea by hand | Yes | Confirmation, once (none if it already went) |
| Went | Went | The after-shift report, or Lea | No | None; stops After-shift |
| No-show | Didn't go | The after-shift report, or Lea | No | None; stops After-shift |
| Rescheduled | Unchanged | Unchanged | No | None |
| Cancelled | Unchanged | Unchanged | No | None |

Asked and plain Confirmed leave the dropdown.

- Old rows: the readers still accept "Asked" (as Tentative) and "Confirmed" (as a confirmed value), so a row typed before the change is not dropped. The live migration (plan, step L4) rewrites the old words anyway.
- Pencil in writes Tentative. The lapse at shift start (`book.ts` `lapsePencils`, which finds rows by the word Asked) goes. Lea calls Tentative people instead. Dom confirmed (2026-12-09).
- A rebook after a cancel is like any self-scheduler booking: the sheets answer decides the status.
- "I need more sheets" on a confirmed shift leaves the status alone. The new Sheet log row tracks the sheets.
- No sheets column on Shifts. The two confirmed values carry it.

## 2. Shifts I becomes "Emails sent"

Shifts I "Day-before call" (Reached, Left message) becomes **Emails sent**. Day-before calls are gone.

- The cell is a multi-select chip dropdown with three chips: **Confirmation**, **Day-before**, **After-shift**.
- Each chip the script writes also adds a dated line to the cell's note, like People AD Email Status: "Confirmation sent 2026-12-10", "Day-before drafted 2026-12-11" or "After-shift not sent, Off 2026-12-12".
- The chips are the script's no-repeat record for Shifts emails. They replace the Script Properties record (`emailsDone:` buckets) and `emailsToken`.
- A chip on the row means that email will not go. Clearing a chip resends it on the next run, if it is still due. Adding a chip by hand blocks it.
- A mode that is Off still marks the email as done, as today (Dom, 2026-12-09: keep the old rule). The script adds the chip, and the note line says "not sent, Off" with the date. So an email that came due while its mode was Off never goes later. To send one anyway, Lea clears that chip after switching the mode on.
- The install baseline (`installEmailTriggers`) works as today: everything already due gets its chip, with the note "not sent, baseline".
- A copied row starts blank. `reopenCancelledSpot_` and Repeat last week leave Emails sent empty, and the app clears it when it fills an open row with a person.
- One edge stays. If Lea types a different volunteer over a row that already has chips, the chips block the new person's emails. The fix is to clear the chips; the I1 note says so.
- The header gets the "sends email" fill (section 7).

The app reads it as an optional header, as it read Day-before call. Three spots change: `shape.ts` optional list, `tabs/shifts.ts` (`dayBeforeCall` becomes `emailsSent`, still unused), and `exportBook.ts` (exports blank).

## 3. The confirmation trigger

Lea types one date in one place. The Sheet log scheduled column (E, section 4) is that place.

- When a Sheet log row has a date in E, every Shifts row whose Stack ID (Shifts Q) is that row's ID, whose Status is Tentative, and whose shift has not started, moves to "Confirmed, sheets scheduled".
- The move is a pure function in `EmailsCore.js`, `emailsConfirmMoves(shifts, stacks, now)`, which returns the rows to change. Three callers run it, so it works whether or not the email triggers are installed:
  - the simple `onEdit` in `Code.js`, when the edit touches Sheet log E (an instant move while Lea watches);
  - `onEditEmails`, first, before it plans the emails;
  - `runEmails`, the 5-minute run, first (it catches dates the app writes through the API, which fire no edit trigger).
- The move is idempotent, so all three running is safe.
- A shift with no Stack ID is not moved. A phone booking that Lea types by hand gets its status by hand.
- To undo a move, Lea clears E and sets the status back. If E keeps its date, the next run moves the row again.
- The app stops writing E (section 4). So a volunteer's answer never confirms a shift. Only Lea's date does.

## 4. Sheet log columns and steps

Dom asked for column names that match the step words one for one. Lea's steps: Need sheets, Drop-off/pickup scheduled, In use, Due for pickup, Collection scheduled, Collected.

**Headers** (Dom, 2026-12-09).

| Col | Today | Proposed | Step it drives |
|---|---|---|---|
| E | Plan to deliver | **Drop-off/pickup scheduled** | Drop-off/pickup scheduled |
| G | Deliver to | **Handoff location** (decided) | none |
| H | Delivered on | unchanged (Lea asked for no change, L-17); typing it is the only thing that moves a row to In use (Dom, 2026-12-09) | In use |
| I | Due back | **Collection scheduled** | Collection scheduled |
| J | Due for pickup (formula) | unchanged | Due for pickup |
| M | Picked up on | **Collected on** | Collected |
| new | none | **Delivery instructions** (decided), inserted after G | none |

- Why I is "Collection scheduled" and not "Pickup scheduled" (Dom's earlier name): "pickup" already means the volunteer picking sheets up, in "Drop-off/pickup scheduled". Two meanings of one word in one tab is the confusion Dom asked to remove.
- K "Who picks up" becomes **Who collects**, and L "Pick up at" becomes **Collect at** (Dom, 2026-12-09). Same reason.

**The Status formula (B1), new words, furthest step wins:**

1. P Signatures verified filled: **Verified**
2. O Signatures counted filled: **Counted**
3. M Collected on filled: **Collected**
4. I Collection scheduled filled, and H filled: **Collection scheduled**
5. H filled and J on or before today: **Due for pickup**
6. H Delivered on filled: **In use**
7. E filled: **Drop-off/pickup scheduled**
8. otherwise: **Need sheets**

- The steps carry no numbers. A number can be added later without breaking any formula that matches by prefix.
- Counted and Verified replace "4a Needs count", "4b Needs verify" and "Done · Verified". The rule is unchanged; only the words change.
- Due for pickup covers today's "Pickup due" and "Pickup overdue". Home's sheets lists keep showing "overdue" from J's date.
- J "Due for pickup" keeps its formula: a date in I wins, otherwise the day after the stack's last held shift. It reads the held words, so the confirmed values count as held there (section 6).
- What moves a row to In use (typing H) and to Collection scheduled (typing I) is unchanged. Both triggers stay as they are.

**The app's Sheet log writes** (`src/lib/server/sync/sheetLog.ts`):

- E is never written. `answerCells` and the named-giver path stop filling Plan to deliver.
- G Handoff location gets the place: the People address, "At the shift, from …" or "From …". The People Drop-off instructions go into Delivery instructions when that column exists, and stay in G when it does not.
- I is written as today (the organizer's chosen collection day), under its new name.
- Renames went through `HEADER_ALIASES` in `src/lib/workbook/shape.ts`, so the app could deploy before the sheet was renamed. The old names left with the changeover cleanup (D9-36, 2026-12-10); only the new names read.
- `src/lib/server/app/stages.ts` `STAGES` and `stageOf` take the same eight words and the same order as B1. Its due day becomes: I if typed, otherwise the day after the stack's last held shift, otherwise Delivered on plus the overdue days. That matches J.

## 5. Emails

The email kinds after the build (`EMAILS_KINDS` in `EmailsCore.js`):

| Key | Template | Chip on Shifts I | Due when |
|---|---|---|---|
| `booked` | You're booked | Confirmation | A confirmed value, on a shift that has not started |
| `reminder` | Day-before reminder (merged) | Day-before | Any held value, the day before, from the reminder time |
| `report` | How did it go? | After-shift | Any held value, from the report time the day after, through day 5 |
| `ask`, `link` | unchanged (menu only) | none | unchanged |

- **Held** (`emailsHeld_`) means a name plus Tentative, "Confirmed, sheets scheduled" or "Confirmed with sheets"; legacy Confirmed reads as confirmed. **Confirmed** (`emailsConfirmed_`, new) means a held row with either confirmed value.
- Tentative gets no You're booked. It still gets the day-before reminder and How did it go?, because there are no calls the day before any more, and a Tentative person may have gone.
- The two reminders merge into one, `reminder`. `reminder-confirmed` leaves `EMAILS_KINDS`, `EMAILS_AUTO`, `Code.js` `jumpToEmail_`, and the Email templates tab. The merged template allows the union of the two fill-in lists. "yes or no link" becomes allowed, not required. The Email templates row keeps the "See you tomorrow" text from reminder-confirmed as its starting point; Lea rewrites it later (step 10 of the work plan).
- People AD Email Status chips stay as they are. They are the per-person history. Shifts I is the per-shift record that decides.
- `Code.js` `jumpToEmail_` drops reminder-confirmed, reminder-place and runner.
- App: `src/lib/schedule/templates.ts` makes `reminder-confirmed`, `reminder-place` and `runner` optional. So the template audit (work plan step 9) can delete those rows without the app listing a missing template. Messages offers one reminder (`src/lib/server/app/outbox.ts`, the split on state goes).

## 6. Workbook formulas and look

| Where | Change |
|---|---|
| Shifts H2:H validation (P1-07, P1-08) | The seven values in section 1 |
| Shifts H colour rules (P3-21) | Tentative keeps the yellow fill; both confirmed values take the old Confirmed look; Asked and Confirmed rules go |
| Shifts H1 note | The new list and who sets each value; that a Sheet log date confirms |
| Shifts I (P3-10 made it Day-before call, as L before phase 4) | Header "Emails sent"; chip validation (Confirmation, Day-before, After-shift), multi-select; the old Reached and Left message values cleared; I1 note on what a chip means. The chips (multi-select) are set in the Sheets UI: the API has no multi-select setting |
| Home A36 (P3-13) | The "· Call today" mark goes. The keep rule is unchanged |
| Calendar data A2 (P3-24) | ✓ for either confirmed value or Went; ? for Tentative. Asked leaves the test |
| Problems H4 (P3-26) | "No status: set Tentative"; "Status still says" matches the three held values |
| Sheet log B1 (P3-25) | The formula in section 4 |
| Sheet log B colour rules (P3-28) | Keyed on the new words |
| Home A156 (P3-16) | Ranks by the new list (Due for pickup, Collection scheduled, Need sheets, Drop-off/pickup scheduled, In use, Collected, Counted, Verified, overdue first through J), and drops the `^(3/4\|2/4)` and `^1/4` prefix tests for exact words |
| Home 2 D10, E10 (P3-18) | Count the new words |
| Home B156:B185 colour rules (P3-30) | Keyed on the new words |
| Sheet log headers and notes | Section 4; the new Delivery instructions column after G, with a note |
| Sheet log filter view Needs action (P3-29) | Hides rows whose B is Verified, in place of rows starting "Done" |
| Shifts Caller (P3-11) | The column is deleted (Dom and Lea, 2026-12-09), found by header, after the app stops reading it. Its dropdown source on Home data stays unless nothing else uses it |
| Developer Decoded (P3-32) | The status list, the confirmation trigger, Emails sent, the Sheet log steps and the sends-email columns |
| `Code.js` `vhqApplyHighlights_` | Checked against Home's changed sections |

The rows in brackets are the Dec 8 pipeline restructure's (`docs/superpowers/plans/2026-12-08-pipeline-restructure.md`), which set these cells on Dec 9. Its letters predate phase 4's deletes; the letters here are the live ones. Each rename above is paired with its re-pointed formulas, as that plan requires. Once this spec is approved, these changes go into that plan as rows D9-20 and up under "Dec 9 walkthrough", and A9 is marked approved.

Cells that test "not Cancelled, Rescheduled or No-show" (Home A16, A60, A125, A148, B191, Calendar I4, Sheet log J and N, Places L and N) need no change. They already count every other word as held.

## 7. The "sends email" header fill

The fill is approved (restructure open item A9; P3-07 placed only the notes). The colour is #9a3412 with white text (approved). It is one entry in the workbook's colour key.

The fill goes on row 1 of every column whose edit can send an email:

- People B Status and People AG Web app link (Welcome);
- Shifts H Status (Confirmation, and stops After-shift);
- Shifts I Emails sent (clearing a chip resends);
- Sheet log E Drop-off/pickup scheduled (confirms, then Confirmation).

Each gets a note line: "Sends an email: …".

## 8. Places time (L-46)

Free-text Hours gives way to three columns:

- **Start time** and **End time**: dropdowns in half-hour steps, the same list as Shifts B and C.
- **Hours**: kept under that name, as a grey formula that joins them ("10:00 AM – 2:00 PM"). The app's required header is still there, so an old app keeps reading.

App: `src/lib/workbook/tabs/places.ts` reads Start time and End time when the tab has them (optional headers), and falls back to Hours. `exportBook.ts` writes Start time and End time. The live step copies today's typed Hours into Start time and End time row by row, then puts in the formula.

`SetupCopy.js` writes Hours for suggested places, a path that is dormant (L-52). It changes to write Start time and End time. The ward session also edits `SetupCopy.js`, so this edit waits for its push and goes in after a pull.

## 9. The web app, by file

- `src/lib/workbook/cells.ts`: STATUSES map tentative to `booked`; "confirmed, sheets scheduled" and "confirmed with sheets" to `confirmed`. Legacy asked and confirmed read until the changeover cleanup (D9-36) and are unknown since.
- `src/lib/server/app/book.ts`: `placeIn` writes Tentative, or "Confirmed with sheets" when the volunteer has sheets in hand. Pencil in writes Tentative. The ask-link yes and put-back write Tentative. `askedByApp` and `lapsePencils` go. `CONFIRM_LATER` words lose the check-in.
- `src/lib/server/sync/outbox.ts`: `STATUS_OVER` takes the three held words, so Went and No-show write over them. Legacy Confirmed left with the changeover cleanup (D9-36).
- `src/lib/server/app/report.ts`, `src/lib/server/app/after.ts`: unchanged words (Went, No-show), checked against the new `STATUS_OVER`.
- `src/lib/schedule/personWords.ts`: "No reply" and the day-before check-in words go; Tentative reads "Not confirmed yet", the confirmed values read "Confirmed".
- `src/lib/server/sync/sheetLog.ts`, `src/lib/workbook/tabs/sheetLog.ts`, `src/lib/server/app/stages.ts`: section 4.
- `src/lib/workbook/shape.ts`: aliases for the renamed Sheet log headers; Delivery instructions, Emails sent, Start time and End time optional.
- Caller: `shape.ts` drops it from the Shifts optional list, `tabs/shifts.ts` stops reading it into `deliverer`, and `exportBook.ts` stops writing it.
- `src/lib/schedule/templates.ts`, `src/lib/server/app/outbox.ts`: section 5.
- `src/lib/workbook/tabs/places.ts`, `src/lib/server/app/exportBook.ts`: section 8.
- The volunteer-facing words (`src/lib/schedule/moreWords.ts`, `src/lib/schedule/sheetsTag.ts`, the volunteer page) belong to the self-scheduler session. This build tells it when the values land and does not edit those files.
- Tests: every test that pins Asked, Tentative, Confirmed, Plan to deliver, Deliver to, Due back, Picked up on, Day-before call, the old stage words or reminder-confirmed, in `tests/` and in the script's tests.
- Docs: `docs/decisions.md` (new entry; it supersedes the 2026-12-09 entry that kept the no-repeat record off Shifts), `docs/handbook.md`, `docs/runbooks/workbook-email-sender.md`, `docs/superpowers/specs/2026-12-09-workbook-email-sender-design.md`.

## 9b. Shifts Buddy becomes Wants Buddy or No Buddy Wanted (L-26, added 2026-12-09)

The cell holds the volunteer's button words (Dom, 2026-12-09, later the same night). The runbook values are STATUS-RUNBOOK-VALUES §10.

Shifts Buddy becomes a strict dropdown: **Wants Buddy** or **No Buddy Wanted**. Blank means not asked.

- The app writes Wants Buddy or No Buddy Wanted from the volunteer's answer, over a blank cell or its own words. It never writes a name, and never writes over a name or anything else someone typed. A buddy name the volunteer types is dropped (Dom, 2026-12-09); Lea finds the buddy by phone.
- The reader: Wants Buddy means "wants a buddy", No Buddy Wanted means not, blank means not asked. A name is never read as a pairing. Since the changeover cleanup (D9-36), any other word (an old Yes, No, "Wants one" or a name) is listed on Problems as an unknown Buddy word and reads as not asked; the shift is still placed.
- `BUDDY_YES` and `BUDDY_NO` in `src/lib/workbook/shape.ts` hold the two words; `src/lib/server/sync/buddyCell.ts`, `src/lib/server/app/buddy.ts`, `src/lib/workbook/match.ts` and `src/lib/server/mirror/store.ts` follow.
- Live: the live values are migrated (D9-34: Yes, "Wants one" and names to Wants Buddy, No to No Buddy Wanted), then the dropdown changes (D9-35), then the Home data V2 list that fed the old dropdown goes if nothing else reads it. Formulas that read Shifts Buddy are checked first.
- Scope of the decision: only the name typed on the booking buddy question ("Anyone in mind?"), which was written to Shifts Buddy. That box has nowhere to write and goes. The "Going with a friend?" box under Your shifts saves the person's requested buddy in the app and feeds Updates; it is not Shifts Buddy and stays.
- The buddy question's wording on the volunteer page belongs to the self-scheduler session.

## 10. Out of scope

- Volunteer-page wording ("won't be confirmed until …"): the self-scheduler session.
- Wards: the ward session.
- Home review: status build phase 2, in the second PR.
- Sheet log numbering: none. The steps carry no numbers.
- The In use and Collection scheduled triggers: unchanged.
- Turning any email mode on: after Dennis installs the triggers on Dec 10, and only with Dom's yes.
