# The workbook sends the other volunteer emails

Date: 2026-12-09. Status: proposed, built on a branch, not installed. Extends `2026-12-07-welcome-email-script-design.md` and `2026-12-09-email-status-column-design.md`, and uses the latter's `addEmailChip` and `addEmailNote` unchanged.

## Why

Dennis and Lea work only in the workbook. They do not open the app's Messages page. Every volunteer email's words already live on the workbook's **Email templates** tab, but only the Welcome email is sent by a script; every other email is copied into Gmail by hand. This script sends five more from the same tab, from the same campaign Gmail, the way the Welcome script does.

The app still sends nothing (`CLAUDE.md`). This is a Google Apps Script in the workbook, installed by its owner, running as the campaign account.

## The emails

| Email (key on Email templates) | Goes | People chip |
|---|---|---|
| You're booked (`booked`) | by itself | `4 Booked` |
| Day-before reminder (`reminder`) | by itself, Status Tentative | `6 Reminder` |
| Day-before reminder, already confirmed (`reminder-confirmed`) | by itself, Status Confirmed | `6 Reminder` |
| How did it go? (`report`) | by itself | `8 How did it go` |
| A spot opened up (`ask`) | only from the menu | `Spot opened` |
| Your scheduling link (`link`) | only from the menu | `Scheduling link` |

Not in this round: the Onboarding form, Shift changed, the reminder to everyone at one place (Bcc), the runner email and the week's email.

### What makes each one due

Read from the workbook only. "Held" means a Shifts row with a Volunteer and Status `Tentative` or `Confirmed` (case and spaces ignored). Now is the script's time zone, which must match the workbook's.

- **You're booked**: a held row whose shift has not started (its date is after today, or today with a Start later than now). It goes the first time a run sees it. Because the app books by writing Shifts through the Sheets API, and an API write does not fire `onEdit`, the five-minute timed trigger finds the app's bookings; the edit trigger only makes a hand-typed booking go within seconds.
- **Day-before reminder**: a held row whose shift is tomorrow, from the **reminder time** until midnight. `Confirmed` gets `reminder-confirmed`, `Tentative` gets `reminder`. One reminder per shift and person, whichever variant. A booking first seen inside that window gets You're booked and no reminder, the same rule as the app's Messages ("You're booked already says it"): the reminder is recorded without an email.
- **How did it go?**: a held row, from the **report time** on the morning after the shift through the 5th day after it. Not the same evening: the volunteer's page shows "Tell us how it went" only from the day after the shift (`src/routes/(public)/v/[token]/+page.server.ts`), so an email sent sooner would link to a page without the button (Dom's call through the parent session, 2026-12-09). Once Status reads `Went` or `No-show` (or anything but Tentative or Confirmed) it is no longer due.
- **A spot opened up**: an organizer selects one open Shifts row (no Volunteer, shift not started), picks **Email: a spot opened up** from the Volunteer HQ menu, and types one or more People names, with commas. Each gets the email.
- **Your scheduling link**: an organizer selects one or more People rows and picks **Email: their scheduling link**. Each selected person gets it.

The **reminder time** and **report time** are rows on Email templates: keys `reminder time` and `report time`, values such as `5 pm` or `09:00`. Blank or missing is 5 pm for the reminder and 9 am for the report. A value that is not a time stops that email and is reported; the others go on.

Shifts is read by header: Date, Start, End, Time, Location, Volunteer, Status and the optional Stack ID. The start comes from Start, or from what the Time formula shows when Start is blank or unreadable. A row with no date or no start is skipped. The volunteer is the People row with the same Name (trimmed, case ignored); no match, or two People rows with that name, holds the email.

### Fill-ins the workbook can fill

The same fill-ins, checks and words as the app (`src/lib/schedule/templates.ts`, `src/lib/schedule/messages.ts`); the tests compare the two.

| Fill-in | From |
|---|---|
| `{first name}` | First word of People Name |
| `{place}` | Shifts Location |
| `{shift}` | Date, time, place and the place's Address on Places, on up to four lines |
| `{date}`, `{long date}` | Shifts Date: "Dec 12", "Saturday, December 12" |
| `{time}`, `{start time}` | Shifts Start and End: "10 am to noon", "10 am" |
| `{when}` | "today", "on Wednesday" in the week past, else "on Dec 4" |
| `{with line}` | "You'll be with Alex and Max.": first names of the others held on the same date, place, start and end. No one else: the line is left out |
| `{sheets line}` | From the Sheet log row the shift's Stack ID names, only when Who delivers is filled and Delivered on is blank: "Kit drops off 20 sheets at the market gate on Thursday." Otherwise the line is left out |
| `{your link}`, `{yes or no link}`, `{report link}` | People **Web app link** |

**Links.** The workbook holds only each person's scheduling link (People, Web app link). It stands for all three link fill-ins: the Volunteer Scheduling Page it opens shows the yes or no answer for the next shift, and "Tell us how it went" from the day after a shift, so the one link does each job. The report link the app builds adds `/report?booking=...`; the workbook does not know the app's booking key, so the script never builds that.

A line in [square brackets] is left out, as is a line whose fill-in has no value. If a link fill-in the email uses has no value (Web app link blank), the email is held, nothing is recorded, and it goes on a later run once the link is there (if it is still due).

An email whose rows the app would not use (blank, missing, a fill-in nobody knows, one that does not fit the email, a many-line fill-in in the subject, a needed fill-in missing) is held and reported, never sent half-filled. The others go on.

## Safety

- **One mode row per email**, as `welcome mode`: `booked mode`, `reminder mode`, `reminder-confirmed mode`, `report mode`, `ask mode`, `link mode`, each `Off`, `Draft` or `Send`, case ignored. A missing row, or any other word, is Off. Every row is installed as **Off**: nothing drafts or sends until the owner switches one.
- **Off means skip, not pause.** While an email's mode is Off, a run records each due email of that kind as done without emailing. So switching a mode on later never emails what became due while it was off. (The Welcome script's Off is a pause; these emails are about a moment, a booking or a day, and a late one is wrong.)
- **The baseline.** `installEmailTriggers` first runs once with every mode treated as Off: everything already due (bookings on Shifts, a reminder whose window is open, a report for a shift in the last 5 days) is recorded, nobody is emailed, no chip is written. It sets the script property `emailsBaselineDone` and is skipped after that. It runs before any trigger exists. Reminders and reports for existing bookings that are not yet due still go later, when due.
- **Drafts** go to the Gmail of the account running the script, which must be the `send as` address, as for the Welcome email. Draft first, read, then Send.
- **Wrong account**: when the account is not `send as`, nothing is drafted or sent (Off still records), and it is reported.
- **Time zones**: the workbook and the script must match, as for the Welcome script.
- **Quota**: before each send the remaining daily quota is checked; at zero sending stops for the day.
- **Failures** (a tab or column missing, a template the app would not use, a bad reminder time, the wrong account, an address Gmail refused) email the running account at most once a day, naming the problem and the Shifts row numbers, never a cell value.
- **What it writes**: People's Email Status cell of the person emailed (the chip by `addEmailChip`, the note line by `addEmailNote`, such as `4 Booked sent 2026-12-10`), never a cell holding a formula; and its own Script Properties. Nothing else. It never adds a row or a column.
- **Logs**: row numbers and counts only.
- **One run at a time**: the script lock, shared with the Welcome script.

## The no-repeat record

You're booked, the reminder and How did it go? are per shift, not per person: one person gets many. The Email Status chip says "this person has had a booked email", so it cannot stop a repeat for one shift. The record of which shift's email went lives in **Script Properties**, one property per shift date, `emailsDone:2026-12-12`, holding comma-separated tokens. A token is a letter (`b` booked, `r` either reminder, `h` How did it go?) and a hash of the shift's date, start, place and volunteer name. It is written straight after each email, before the chip, so a run that stops partway never sends twice. Properties for shift dates over 14 days old are deleted on each run.

Why there, and not a script-owned column on Shifts:

- **Shifts is shared.** The app reads and writes Shifts by header, the workbook's own script copies Shifts rows ("Repeat last week's open spots" copies a row and blanks named columns), and the app's cancel adds an open row. A new column there would be copied into new shifts by any copy that does not know it, so a copied shift would look already emailed and its volunteer would get nothing. Script Properties are touched by nothing else.
- **No layout change.** No new column on a tab the app reads, no header the app or the workbook's script must learn.
- **The key follows the spot, not the row.** The record is keyed by the shift's date, start, place and volunteer, not by row number (rows move when sorted) or the hidden ID (a hand-made row has none until the app stamps it, and a key that changes would send twice). Another volunteer typed into the row is a new key and gets their own email. A shift moved to another date or start is a new key and gets a new You're booked, which says the new time. One person booked twice on the same shift at the same place and time gets one email.
- **No names stored.** The token is a hash.
- **Cost**: it cannot be seen or cleared in the workbook. To send one again, the organizer uses Messages or Gmail by hand; the Email Status chip and its dated note show what went.

The menu emails need no record: an organizer asks for each one. The menu asks "Draft (or Send) ... to N people?" before it does anything.

## When it runs

`installEmailTriggers()` (run once by the owner as the `send as` account) runs the baseline, removes only its own triggers (`runEmails`, `onEditEmails`) and adds:

- an **edit trigger**, acting on edits to Shifts, and
- a **five-minute timed trigger**, which finds the app's API writes and the clock-based emails.

So a reminder goes within five minutes after the reminder time, and a report within five minutes after the report time on the morning after.

## The menu

The workbook's Volunteer HQ menu is built by `onOpen` in the workbook's own script, and a project may have only one `onOpen`. This script adds `emailsMenuItems_(menu)`: the owner adds one line to that `onOpen`, before `.addToUi()`, and the menu gets a separator and the two email items. This script does not change the workbook's own script.

## Where it lives

- `apps-script/emails/Core.js`: the rules, no Google calls. `apps-script/emails/Main.js`: the Google calls. Both go into the workbook's Apps Script project beside the Welcome script, whose `Core.js` must be there too. Every name starts with `emails`, `EMAILS_`, `runEmails`, `onEditEmails` or `installEmailTriggers`, so nothing clashes with the Welcome script or the workbook's own `vhq` functions; a test checks the Welcome clash.
- `apps-script/emails/appsscript.json`: the scopes, the Welcome script's plus the menu's (`script.container.ui`).
- Tests: `tests/appsScript/emails.test.ts`, in Node through `node:vm`.
- Install guide: `docs/runbooks/workbook-email-sender.md`.

## Open questions

1. **Messages and the script both offering an email.** The app's Messages page still lists You're booked, reminders and How did it go? for the same shifts. Dennis and Lea do not use it, but anyone who does could send a second copy. Should the app hide a step's email when the person's Email Status has that chip, or when the script's mode is on? Not built.
2. **Reminder time.** Default 5 pm. The app's Messages calls a reminder due by 8 pm. Dennis and Lea pick the time on the tab.
3. **The Day-before call column.** Status alone decides confirmed or not (as the app, 2026-12-08); a Reached in Day-before call does not change the reminder's variant.
4. **The report link.** The scheduling link opens the volunteer's page, which leads with "Tell us how it went" for the oldest past shift with no report. The email does not point at one shift, so a person with two unreported shifts reports the older first.
7. **A same-evening How did it go?** The app could show "Tell us how it went" from the shift's end time rather than the day after; then the report time could move to the evening of the shift. Not changed in this task.
5. **Shift changed.** A moved shift is a new spot to this script, so it gets a new You're booked, not the Shift changed email. Sending Shift changed needs the old shift, which the workbook does not keep.
6. **Step numbers.** The chips follow the Email templates numbers (open question 1 of the Email Status spec).
