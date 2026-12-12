# Two-way sync and the self-scheduler: design

_Historical record (2026-12-04): the workbook Problems tab was renamed Needs Attention on 2026-12-11 (see `docs/decisions.md`)._

Status: approved by Dom, 2026-12-04; brought up to date with the day's rulings the same day (sections 5.4, 6a, 8, 10 and 10a).
Revises: `2026-12-03-volunteer-scheduling-design.md`, sections 8, 9 and 10. Where the two disagree, this document wins.
Sources: Dom's brainstorm in the "Volunteer HQ Web App" session, 2026-12-03 and 04; Dom's Granola notes of the Dec 3 call with Lea ("Dennis & Lea: Spreadsheet Updates"); the workbook as built by the "VolunteerHQ Sheet Edits" session.

## 1. Why

The campaign needs volunteers to book their own shifts now. The app was built as a mirror: it reads the workbook and changes nothing. Dennis still works in the workbook and does not yet trust the app. Dom's call is to hedge: **every record lives in both the workbook and the app, kept at parity**, until the app has earned the trust to do everything.

The app's job now is to make Lea and Dennis's work easy: managing, viewing and coordinating volunteers and petition sheets. The workbook stays a complete, working tool on its own.

## 2. Goals, non-goals, anti-goals

**Goals**

- Volunteers book shifts themselves in the app.
- Every tab the app knows exists in both places. A change made on either side reaches the other.
- Lea and Dennis see, in one place, what needs doing: check-ins due, people without sheets, open spots, sheets out.
- Petition sheets are tracked from handoff to verification without hand-kept totals.

**Non-goals**

- Automatic texts or emails. Messages are written by the app and sent by a person.
- Numbering petition sheets. Dom's decision: sheets are tracked by count, not by number.
- Merging tabs. Shifts, Locations and Availability stay separate (Dom, 2026-12-04).

**Anti-goals** (failure even if it works)

- The app overwrites a change Dennis made by hand.
- A volunteer's "maybe" is counted as a booking.
- Paper goes out with no record of who has it.
- Dennis has to learn the app's view of things to keep using his workbook.

## 3. Decisions made in the brainstorm

| # | Decision |
|---|---|
| D1 | The Setup Google Form stays the broad intake. The app is the home of the self-scheduler and of petition management. |
| D2 | Both sides hold everything. Only one person edits at a time, in the sheet or the app, never both. The self-scheduler is the one exception (section 5.4). |
| D3 | A booking appears on Shifts right away with Status **Tentative**, the word the workbook already uses. |
| D4 | **Confirmed** needs two things: the volunteer answered the two-day check-in, and sheets are logged to them. |
| D5 | Check-ins: the app writes the message; Lea or Dennis copies it, sends it from their own phone, and taps Mark as sent. Each message carries the volunteer's reply link. |
| D6 | The same reply link carries the after-event report: went or not, about how many signatures, pickup or drop-off of the filled sheets. |
| D7 | The Setup form feeds a hidden raw tab in the workbook. A script copies each response into People and Availability. |
| D8 | A returning person is matched by phone, then email. The script fills blank cells only. A differing answer goes to Problems for Dennis to accept. A near-name match goes to Problems. |
| D9 | Form slots is dissolved. Open times live on Shifts as rows with no volunteer. The Google shift form stays on until the app's booking page is live. |
| D10 | Sheet tracking is option C: a **Sheet log** (one row per stack handed out) underneath, and a **Circulators** tab (one row per person, Dennis's Distribution layout) built from it by formulas. Petition sheets and Sheet handoffs fold into these two. |
| D11 | Sheets are counted, not numbered. |
| D12 | Nobody gets sheets before the Setup form is on file (the rule already on People column V). Booking needs only a People row (book-first, 2026-12-08): the Onboarding form on file gates sheets only. |
| D13 | A volunteer proves who they are with their **personal link**, texted once after the Setup form and carried in every later message. As a fallback, a volunteer can type their phone **or** email (either one matches). A fallback booking can only add a Tentative booking: it shows nothing about the person or anyone else, cannot cancel or change bookings, and is flagged for Lea or Dennis. |
| D14 | Outcomes are written to the workbook: Status (Tentative, Confirmed), the signatures the volunteer reported, and the pickup or drop-off answer. Message logistics (Mark as sent, when a reply came) stay in the app only. |

## 4. Approaches considered

**Where a booking is entered.** (a) In the workbook through the Google form, with the app copying it; (b) in the app, which writes to the workbook; (c) in the app, which submits through the Google form. Dom chose (b) with every record on both sides. (a) left the app as a viewer; (c) breaks whenever the form changes.

**How both sides stay equal.** (a) Each piece of information has one home and the other side mirrors it; (b) every tab on both sides, one editor at a time. Dom chose (b): the workbook must remain whole by itself. (a) was safer but left Dennis's workbook incomplete.

**Sheet tracking.** (A) one row per circulator; (B) one row per stack; (C) B underneath with A built on top. Dom chose C: Dennis keeps his layout, nobody keeps totals by hand, and the app syncs clean log rows.

## 5. Two-way sync

### 5.1 Rule changes this requires

- The app's Google access changes from read-only to **edit, on the one workbook file**. This replaces the earlier rule that the app never writes to a sheet.
- Every write is tested on the rehearsal copy (`1biTBN6I…`) before the app is pointed at the real workbook. The real workbook is connected only on Dom's word.
- A dated backup copy of the workbook is made before the first write and nightly after.

### 5.2 Hidden row IDs

Every tab the app writes gets a hidden **ID** column. The app finds a row by ID, never by position, so Dennis can sort, insert and delete freely. A row Dennis types without an ID is new: the app gives it one on its next read. A row whose ID disappears was deleted in the sheet.

The Setup intake script stamps IDs the same way.

### 5.3 Reading and writing

- **Sheet to app.** Once a minute the app asks Drive for the workbook's last-changed time. If it changed, the app reads every tab it knows and replaces its copy. Before anyone edits in the app, it checks again; if the sheet changed, it reads first and shows "The sheet changed, refreshed".
- **App to sheet.** A change made in the app is written to the workbook at once, to the row with that ID, and only to the cells that changed. A write that fails is retried and, if it keeps failing, shown to the organizer as unsent. It is never dropped silently.
- **Parity check.** After each read, the app compares what it last wrote with what it read back and lists any difference on its Problems screen.

### 5.4 The self-scheduler exception

Volunteers book at any time, including while Dennis has the sheet open. A booking writes only the Volunteer and Status cells of the shift row it fills, found by ID. If that row changed in the sheet since the app last read it, the app holds the booking, tells the volunteer it is pencilled in, and flags it for Lea or Dennis instead of writing over the change.

**One row per spot** (the workbook, 2026-12-04). Each spot on a shift is its own Shifts row, and Spots reads "X of N": N is the shift's rows (not Cancelled or Moved), X those with a Volunteer. A booking fills one open row of its shift (no Volunteer, no Status), the first in sheet order that no booking holds, and never adds a row: an added row would add a spot and overbook. No open row means the shift is full; Dennis adds a row for each spot. A row copied whole carries the hidden ID: on a synced read an open copy gets its own ID, and the volunteer picker offers only shifts with a free row. A Cancelled row keeps its name and leaves N, as the workbook does. **A cancel reopens the spot** (2026-12-04): the workbook's onEdit script adds an open copy (same Date, Start, End, Location) when a person types Cancelled on a future booking, but API writes never fire it, so the app does the same for its own cancels: one appended open row with a new ID, sent only once the cancelled row reads Cancelled (a held cancel adds no spot). "Put me back" fills an open row of the shift as a new booking (normally the reopened one); the cancelled row stays as the record, and with no open row the spot is taken.

## 6. The volunteer's path

| Step | What happens | Where |
|---|---|---|
| Intake | Setup form → hidden raw tab → script fills People and Availability | Workbook script |
| Book | Volunteer finds themself by phone or email, picks an open shift, is **Tentative** | App, written to Shifts |
| Sheets | Booking asks: do you have sheets, can you pick them up, or should we drop them off, and where | App, written to Sheet log when handed off |
| Check-in | Two days before: still coming? sheets in hand? | App message, reply link |
| Confirmed | Check-in answered and sheets logged | Both |

### 6a. The picker

The volunteer picks from two views of the same open spots, on the personal link page and the fallback page (Dom, 2026-12-04):

- **List:** spots under day headings, each row the place, the time, how many are open and the part of town, with a part-of-town filter (from the place's Quadrant; events have none and show under All).
- **By day:** a horizontal strip of the days in the next 14 that have open spots (no empty days), like a booking app. Choosing a day shows its spots below, by place, as times.

Neither shows who else is on a shift. Both work without JavaScript. Each spot has its own button; there is no second step.
| After | Went? about how many signatures? pickup or drop-off? | App message, reply link |

A volunteer who is not found by link, phone or email is sent to the Setup form first. Since 2026-12-08 (book-first) anyone on People can book; the Setup (Onboarding) form on file gates sheets only (D12). The paragraph below describes the page a stranger sees; someone found on People goes to their Volunteer Scheduling Page.

On the fallback, "sent to the Setup form" is a page, not a jump to the form (Dom, 2026-12-06). Someone not found, and someone found without the Setup form on file, get the same page, so it never says who is on People. Heading "Fill in the Setup form first"; a panel "Before your first shift" with the line "We can’t book a spot for you yet. Every volunteer fills in the Setup form once, so your organizer knows how to reach you and how to get petition sheets to you." and three steps: "Open the Setup form with the button below." (with no Setup form link saved: "Ask your organizer for the Setup form."), "Fill it in and send it.", "Your organizer sends you your scheduling link. Use it to pick your spots."; the primary key "Open the Setup form", when the link is saved. Below it: "Already sent it? Check that you typed the phone number or email you gave on the form, and try again. A new form can take a little while to reach your organizer." and the find step again, its key "Try again".

## 7. The app's screens for Lea and Dennis

The home view lists, each with a count:

- check-ins due today, sent with no reply, answered;
- booked but no sheets arranged (with their pickup or drop-off preference);
- reports due after an event;
- open spots in the next 14 days, starred when on Priorities;
- sheets past their due-back date;
- parity problems and form differences waiting for Dennis.

Messages show **Copy** and **Mark as sent**. A day without a reply moves the person back up the list.

## 8. The workbook

Built by the "VolunteerHQ Sheet Edits" session, in the order below, each after a backup.

1. **Setup form wiring** (D7, D8): hidden raw tab, intake script, Problems rows for differences and near matches.
2. **Dissolve Form slots** (D9): Home section 4 reads open rows on Shifts; check Problems and Developer Decoded for references. Test on the rehearsal copy that a Spots-2 row with one booking still shows one open place.
3. **Sheet log** (D10, D11; the Circulators tab was not built, and Sheet log is the one place for sheet tracking). Planned columns, superseded by the columns as built in the plan's Task 8: ID, Circulator, Sheets (count), Delivered on, Delivered by, Due back, Picked up on, Picked up by, Petition Keeper, Keeper received on, Signatures reported, Signatures counted, Signatures verified, Notes. Circulators builds Dennis's Distribution columns from it. Petition sheets and Sheet handoffs retire after their rows move over.
4. **Hidden ID columns** on every tab the app writes (5.2).
5. **Shifts Status** keeps Tentative, Confirmed, Cancelled, Moved.

## 9. The app

1. A third group mode, **synced**, beside mirror and moved over. In synced mode the volunteer pages are on, and every change is written to the workbook.
2. The writer: edit access, write by ID, retries, the parity check (5.3).
3. The booking page reading open rows on Shifts (5.4, section 6).
4. Check-in and after-event messages with Copy, Mark as sent and the reply link (D5, D6).
5. The Sheet log screen and the Confirmed rule (D4).
6. The home view lists (section 7).

The paused plan `2026-12-03-mirror-mode-lost-features.md` (PR 17) is revisited after this plan is written; its Task 1 is committed and unreviewed.

## 10. Timing

Dom, 2026-12-04: the first test booking runs straight on the **live workbook**, today, with marked TEST rows and a dated backup first (plan Task 6). The live group stays synced or goes back to mirror on Dom's word after the test. The Google shift form stays on until the app's booking page is live.

## 10a. Calls made after the builder check (Claude's, for Dom to check)

- **Open rows.** Superseded by one row per spot (5.4): Dennis, or the Places "Send volunteers" script, makes one open row per spot. The app does not create open rows.
- **Start-only shifts.** A Shifts row with a Start and no End is a real shift: the Time formula shows the start alone ("9:45am"), the app shows it the same way, and counts it an hour long for overlaps and for "has it ended".
- **Capacity.** The app's database is the authority for bookings. A booking is accepted under a database lock, then queued for the sheet. Two volunteers cannot take the last spot.
- **States.** Tentative is the workbook word for the app's Booked. The rest of the version 1 state model (pencilled in, asked, declined, lapsed, cancelled, moved) still holds in the app.
- **"Changed since the app last read it"** means the row's cells differ from the app's last snapshot of that row.
- **Unsent changes during a read.** App changes waiting to be written win: after a read the app re-applies them and writes them again. This is safe because only one person edits at a time.
- **Sequencing.** The workbook steps in section 8 are not built yet. The plan orders them first, so the app's writer has ID columns to write to. PR 17 stays paused until this plan is written.

## 11. Left to the builder

- Exact retry timing and the wording of sync messages.
- How the Circulators formulas group a person's stacks.
- Whether the minute-by-minute change check needs Drive's read access added to the app's sign-in.

## 12. Open, for Dom

- None beyond the review of this document. D13 and D14 were settled by Dom after the builder check.
