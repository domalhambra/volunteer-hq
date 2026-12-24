# The workbook sends the other volunteer emails

Date: 2026-12-09. Status: proposed, built on a branch, not installed. Extends `2026-12-07-welcome-email-script-design.md` and `2026-12-09-email-status-column-design.md`, and uses the latter's `addEmailChip` and `addEmailNote` unchanged.

Changed on 2026-12-09 by the Shifts Status build (`2026-12-09-shifts-status-build-design.md`, sections 1, 2, 3 and 5): the new status words, one merged reminder, the Shifts **Emails sent** column as the no-repeat record in place of Script Properties, and the confirmation move. This spec is written to the changed model.

Changed on 2026-12-10 (`../../decisions.md`, 2026-12-10): A spot opened up (`ask`) is gone and the lost-link email (`lost-link`) takes its place on the menu, shown to copy and never sent; People's Email Status records the Welcome email only, so this script writes nothing to People; the reminder's starting words drop "Can you still make it?".

Changed on 2026-12-10 (`2026-12-10-piggyback-emails-on-welcome-triggers-design.md`): the shift emails can run through Dennis's existing Welcome triggers (`runWelcome` and `onEditWelcome`) via `emailsRunLocked_(fromEdit)` with an automatic one-time baseline (flushed before saving `emailsBaselineDone`), needing zero new triggers or OAuth permissions from Dennis; `emailsAddressRun_()` runs on timed ticks only (`fromEdit = false`). Confirmation was also split into `booked` and `booked-scheduled`, reminders became confirmed-only, and `link` was retired (`../../decisions.md`, 2026-12-10).

Changed on 2026-12-11 (`../../decisions.md`, 2026-12-11): `lost-link` and the workbook's `Volunteer HQ` menu (`emailsMenuItems_`) were removed; `How did it go?` goes at shift end (or start + 3 hours) on the shift's day with `report time` on days 2 to 5; day-before reminders skip bookings made under 24 hours before shift start (`Day-before not sent, booked late`); `{date}` reads like `"December 12th"`; and `Email templates` adds an optional `from address` row.

Changed on 2026-12-23 (`../../decisions.md`, 2026-12-23): You're booked and the day-before reminder go to Tentative shifts too.

## Why

Dennis and Lea work only in the workbook. They do not open the app's Messages page. Every volunteer email's words already live on the workbook's **Email templates** tab, but only the Welcome email is sent by a script; every other email is copied into Gmail by hand. This script sends four more from the same tab, and fills in a fifth to copy, from the same campaign Gmail, the way the Welcome script does.

The app still sends nothing (`CLAUDE.md`). This is a Google Apps Script in the workbook, installed by its owner, running as the campaign account.

## The emails

| Email (key on Email templates) | Goes | Shifts Emails sent chip |
|---|---|---|
| You're booked (`booked`) | by itself, confirmed rows only | `Confirmation` |
| Day-before reminder (`reminder`) | by itself, every held row | `Day-before` |
| How did it go? (`report`) | by itself, every held row | `After-shift` |
| Your scheduling link (`link`) | only from the menu | none |
| Lost link (`lost-link`) | never: shown from the menu to copy | none |

None of them writes to People: People's Email Status records the Welcome email only (2026-12-10).

Not in this round: the Onboarding form, Shift changed, the reminder to everyone at one place (Bcc), the runner email and the week's email.

### What makes each one due

Read from the workbook only. **Held** (`emailsHeld_`) means a Shifts row with a Volunteer and Status `Tentative`, `Confirmed, sheets scheduled` or `Confirmed with sheets` (case and spaces ignored); a legacy `Confirmed` still reads as confirmed until the changeover cleanup. **Confirmed** (`emailsConfirmed_`) means held with one of the confirmed values. Now is the script's time zone, which must match the workbook's. An email whose chip is in the row's **Emails sent** cell is not due (see the no-repeat record below).

- **You're booked**: a held row whose shift has not started (its date is after today, or today with a Start later than now). Tentative gets it too since 2026-12-23, with the `booked-scheduled` words. It goes the first time a run sees it. Because the app books by writing Shifts through the Sheets API, and an API write does not fire `onEdit`, the five-minute timed trigger finds the app's bookings; the edit trigger only makes a hand-typed booking go within seconds.
- **Day-before reminder**: every held row, Tentative or confirmed, whose shift is tomorrow, from the **reminder time** until midnight. There is one reminder; the old `reminder-confirmed` is gone, and its words become the starting point of the merged row on Email templates. A confirmed booking first seen inside that window gets You're booked and no reminder, the same rule as the app's Messages ("You're booked already says it"): the reminder gets its chip with the note `not sent, booked`, once You're booked has gone in the same run.
- **How did it go?**: a held row, from the **report time** on the morning after the shift through the 5th day after it. Not the same evening: the volunteer's page shows "Tell us how it went" only from the day after the shift (`src/routes/(public)/v/[token]/+page.server.ts`), so an email sent sooner would link to a page without the button (Dom's call through the parent session, 2026-12-09). Once Status reads `Went` or `No-show` (or anything not held) it is no longer due.
- **Your scheduling link**: an organizer selects one or more People rows and picks **Email: their scheduling link**. Each selected person gets it.
- **Lost link**: an organizer selects one People row and picks **Copy lost-link email for this person**. The script fills `{first name}` and `{your link}` (People Web app link) and shows the address, subject and email in a dialog (HtmlService) to copy. It sends nothing, drafts nothing and writes nothing, and reads no mode row. A blank Web app link, or rows the app would not use, gets a message in place of the dialog.

The **reminder time** and **report time** are rows on Email templates: keys `reminder time` and `report time`, values such as `5 pm` or `09:00`. Blank or missing is 5 pm for the reminder and 9 am for the report. A value that is not a time stops that email and is reported; the others go on.

Shifts is read by header: Date, Start, End, Time, Location, Volunteer, Status, Emails sent and the optional Stack ID. The start comes from Start, or from what the Time formula shows when Start is blank or unreadable. A row with no date or no start is skipped. The volunteer is the People row with the same Name (trimmed, case ignored); no match, or two People rows with that name, holds the email.

### Fill-ins the workbook can fill

The same fill-ins, checks and words as the app (`src/lib/schedule/templates.ts`, `src/lib/schedule/messages.ts`); the tests compare the two.

| Fill-in | From |
|---|---|
| `{first name}` | First word of People Name |
| `{place}` | Shifts Location |
| `{shift}` | Date, time, place and the place's Address on Places, on up to four lines |
| `{date}` | Shifts Date: "Dec 12" |
| `{time}`, `{start time}` | Shifts Start and End: "10 am to noon", "10 am" |
| `{when}` | "today", "on Wednesday" in the week past, else "on Dec 4" |
| `{with line}` | "You'll be with Alex and Max.": first names of the others held on the same date, place, start and end. No one else: the line is left out |
| `{sheets line}` | From the Sheet log row the shift's Stack ID names, only when Who delivers is filled and Delivered on is blank: "Kit drops off 20 sheets at the market gate on Thursday." The place is Handoff location (once Deliver to) and the day is Drop-off/pickup scheduled (once Plan to deliver); either header is read. Otherwise the line is left out |
| `{your link}`, `{yes or no link}`, `{report link}` | People **Web app link** |

The merged reminder may use the union of the two old reminders' fill-ins; `{yes or no link}` is allowed, not required, and `{your link}` is allowed too. Its starting words keep "Plans changed? {your link}" and have no "Can you still make it?" line (2026-12-10): a date on the Sheet log confirms a shift now.

**Links.** The workbook holds only each person's scheduling link (People, Web app link). It stands for all three link fill-ins: the Volunteer Scheduling Page it opens shows the yes or no answer for the next shift, and "Tell us how it went" from the day after a shift, so the one link does each job. The report link the app builds adds `/report?booking=...`; the workbook does not know the app's booking key, so the script never builds that.

A line in [square brackets] is left out, as is a line whose fill-in has no value. If a link fill-in the email uses has no value (Web app link blank), the email is held, nothing is recorded, and it goes on a later run once the link is there (if it is still due).

An email whose rows the app would not use (blank, missing, a fill-in nobody knows, one that does not fit the email, a many-line fill-in in the subject, a needed fill-in missing) is held and reported, never sent half-filled. The others go on.

## Safety

- **One mode row per email**, as `welcome mode`: `booked mode`, `reminder mode`, `report mode`, `link mode`, each `Off`, `Draft` or `Send`, case ignored. A missing row, or any other word, is Off. Every row is installed as **Off**: nothing drafts or sends until the owner switches one.
- **Off means skip, not pause.** While an email's mode is Off, a run still records each due email of that kind: it adds the chip to Emails sent with the note line `<chip> not sent, Off <date>`, and emails nobody. So switching a mode on later never emails what became due while it was off; to send one anyway, the organizer switches the mode on and clears that chip (Dom, 2026-12-09: keep the old rule). (The Welcome script's Off is a pause; these emails are about a moment, a booking or a day, and a late one is wrong.)
- **The baseline.** `installEmailTriggers` first runs the confirmation move, then runs once with every mode treated as Off: everything already due (confirmed bookings on Shifts, a reminder whose window is open, a report for a shift in the last 5 days) gets its Emails sent chip with the note `not sent, baseline`, and nobody is emailed. It sets the script property `emailsBaselineDone` and is skipped after that. It runs before any trigger exists, and stops with an error, adding no trigger, when Shifts has no Emails sent column. Reminders and reports for existing bookings that are not yet due still go later, when due.
- **Drafts** go to the Gmail of the account running the script, which must be the `send as` address, as for the Welcome email. Draft first, read, then Send.
- **Wrong account**: when the account is not `send as`, nothing is drafted or sent (Off still records), and it is reported.
- **Time zones**: the workbook and the script must match, as for the Welcome script.
- **Quota**: before each send the remaining daily quota is checked; at zero sending stops for the day.
- **Failures** (a tab or column missing, a template the app would not use, a bad reminder time, the wrong account, an address Gmail refused) email the running account at most once a day, naming the problem and the Shifts row numbers, never a cell value.
- **What it writes**: the Shifts row's Emails sent cell (the chip by `addEmailChip`, keeping other chips, and the note line by `addEmailNote`); Shifts Status, only `Confirmed, sheets scheduled` over Tentative, by the confirmation move; never a cell holding a formula, and nothing on People. Script Properties hold only `emailsBaselineDone` and the date of the last failure email. Nothing else. It never adds a row or a column.
- **Logs**: row numbers and counts only.
- **One run at a time**: the script lock, shared with the Welcome script.

## The no-repeat record

You're booked, the reminder and How did it go? are per shift, not per person: one person gets many. A per-person record cannot stop a repeat for one shift. The record is the Shifts row's **Emails sent** cell (Shifts I, once Day-before call), a multi-select chip cell with three chips: `Confirmation`, `Day-before`, `After-shift`. Sheets stores the chips as comma-separated text, as for People Email Status.

- **A chip on the row means that email is not due.** Matched trimmed, case ignored. A chip added by hand blocks the email.
- **Writing it.** When a step drafts or sends, the script adds the chip (keeping the others) and a note line `<chip> sent <date>` or `<chip> drafted <date>`, straight after the email, so a run that stops partway never sends twice. When the mode is Off it adds the chip and `<chip> not sent, Off <date>`; the baseline writes `not sent, baseline`; a reminder left out because You're booked went in the same run writes `not sent, booked`.
- **A cleared chip resends.** Clearing a chip makes that email due again on the next run, if it is still within its window.
- **No column, no email.** Without an Emails sent column every Shifts email is held, nothing is recorded, and the run reports it. A cell holding a formula holds that row's email.
- **The chip follows the row.** A copied row starts blank: the workbook's script (`reopenCancelledSpot_`, Repeat last week) and the app (when it fills an open row with a person) clear Emails sent. If someone types a different volunteer over a row that has chips, the chips block the new person's emails until they are cleared; the I1 note says so.

Why on Shifts and not Script Properties (where it lived before, as hashed tokens): the organizers can see it, clear it to resend and add it to block, and the copy problem that kept it off Shifts is handled by blanking the cell wherever a row is copied (`../../decisions.md`, 2026-12-09, the Shifts Status build).

The menu emails need no record: an organizer asks for each one. The menu asks "Draft (or Send) ... to N people?" before it does anything.

## The confirmation move

When a Sheet log row has a date in **Drop-off/pickup scheduled** (once Plan to deliver), every Shifts row whose Stack ID is that row's ID, whose Status is Tentative, and whose shift has not started moves to **Confirmed, sheets scheduled**. The rule is the pure `emailsConfirmMoves(shifts, stacks, now)` in `Core.js`, which returns the rows; `emailsApplyConfirmMoves_(ss)` in `Main.js` writes the Status cells, never over a formula. `runEmails` and `onEditEmails` (through `runEmails`) run it first, before they plan the emails, so the confirmation goes in the same run; the edit trigger acts on Sheet log edits as well as Shifts. The workbook's own `onEdit` runs the same move for an instant change. A row with no Stack ID is never moved. The move is idempotent: a moved row is no longer Tentative.

## When it runs

`installEmailTriggers()` (run once by the owner as the `send as` account) runs the baseline, removes only its own triggers (`runEmails`, `onEditEmails`) and adds:

- an **edit trigger**, acting on edits to Shifts and the Sheet log, and
- a **five-minute timed trigger**, which finds the app's API writes and the clock-based emails.

So a reminder goes within five minutes after the reminder time, and a report within five minutes after the report time on the morning after.

## The menu

The workbook's Volunteer HQ menu is built by `onOpen` in the workbook's own script, and a project may have only one `onOpen`. This script adds `emailsMenuItems_(menu)`: the owner adds one line to that `onOpen`, before `.addToUi()`, and the menu gets a separator, **Email: their scheduling link (selected People rows)** and **Copy lost-link email for this person**. This script does not change the workbook's own script.

## Where it lives

- `apps-script/emails/Core.js`: the rules, no Google calls. `apps-script/emails/Main.js`: the Google calls. Both go into the workbook's Apps Script project beside the Welcome script, whose `Core.js` must be there too. Every name starts with `emails`, `EMAILS_`, `runEmails`, `onEditEmails` or `installEmailTriggers`, so nothing clashes with the Welcome script or the workbook's own `vhq` functions; a test checks the Welcome clash.
- `apps-script/emails/appsscript.json`: the scopes, the Welcome script's plus the menu's (`script.container.ui`).
- Tests: `tests/appsScript/emails.test.ts`, in Node through `node:vm`.
- Install guide: `docs/runbooks/workbook-email-sender.md`.

## Open questions

1. **Messages and the script both offering an email.** The app's Messages page still lists You're booked, reminders and How did it go? for the same shifts. Dennis and Lea do not use it, but anyone who does could send a second copy. Should the app hide a step's email when the Shifts row's Emails sent has that chip, or when the script's mode is on? Not built.
2. **Reminder time.** Default 5 pm. The app's Messages calls a reminder due by 8 pm. Dennis and Lea pick the time on the tab.
3. **The Day-before call column.** Gone: it became Emails sent. Day-before calls are no longer made, and one reminder goes to every held row.
4. **The report link.** The scheduling link opens the volunteer's page, which leads with "Tell us how it went" for the oldest past shift with no report. The email does not point at one shift, so a person with two unreported shifts reports the older first.
7. **A same-evening How did it go?** The app could show "Tell us how it went" from the shift's end time rather than the day after; then the report time could move to the evening of the shift. Not changed in this task.
5. **Shift changed.** The record follows the row, so a shift whose date or time is changed on the same row keeps its chips and gets no new You're booked. To send one, clear its Confirmation chip. Sending Shift changed needs the old shift, which the workbook does not keep.
6. **Step numbers.** The chips follow the Email templates numbers (open question 1 of the Email Status spec).
