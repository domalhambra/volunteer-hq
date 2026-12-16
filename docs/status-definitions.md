# Status definitions

One page, by status. For each value: what it means, who or what sets it, what moves a row there, and whether it sends an email. Gathered from the design in `superpowers/specs/2026-12-09-shifts-status-build-design.md` and the restructure plan in `superpowers/plans/2026-12-08-pipeline-restructure.md`. People Status meanings: Dom, 2026-12-09; Lea may reword them.

The Shifts and Sheet log words below are the build's words (approved 2026-12-09). They are live in the workbook as of 2026-12-10.

## 1. People Status (People column B)

| Value | Meaning | Who sets it | What moves a row there | Email |
|---|---|---|---|---|
| New Onboarding Signup | Came in on the Onboarding Form. Not called yet. | The Onboarding Form copy script | A new person arrives on the form. | None |
| Re-submitted onboarding form | Was already on People, not onboarded yet, and sent the Onboarding Form again. Call them. People colors the row pink, like New Onboarding Signup. | The Onboarding Form copy script | A form answer matches a People row whose Status is blank, Left message, Maybe or No. Onboarding call done, Onboarded already, New Onboarding Signup and an earlier re-submit keep their Status. | None |
| Left message | Called, no answer; left a voicemail or text. Call again. | Lea or Dennis, by hand | A call that reached no one. | None |
| Onboarding call done | Talked with them and set them up. | Lea or Dennis, by hand | The onboarding call happened. | The Welcome email, once Web app link is filled |
| Onboarded already, no Welcome email | Already set up, for example a volunteer from before. Skip the Welcome email. | Lea or Dennis, by hand | The person needs no onboarding. | None. The Welcome script skips every Status except Onboarding call done. |
| Maybe | Talked, not ready to commit. Follow up later. | Lea or Dennis, by hand | A call that ended undecided. | None |
| No | Does not want to volunteer. Do not call again. | Lea or Dennis, by hand | The person said no. | None |
| Blank | No status yet. | Nobody | A row with nothing typed. | None |

- "Not called" and "New Signup" are older words. Not called is gone: a person nobody has called yet has a blank Status (Dom, 2026-12-09). The plan removes New Signup once no row holds it.
- The Welcome script reads only Onboarding call done. Spaces and case do not matter.
- People **Email Status** (C) records the Welcome email: Welcome, Already onboarded, or Not sent: no email, skip.
- People **Volunteer prospect** (V, hidden): N marks staff or someone out of town, left off the call lists.

## 2. Shifts Status (Shifts column H)

| Value | Meaning | Who sets it | What moves a row there | Email |
|---|---|---|---|---|
| Tentative | Not confirmed yet. A phone ask, or an online booking that needs sheets. Holds the spot. | Lea by hand; the self-scheduler on "I need sheets"; the app's Pencil in | The booking is made. | None at booking and no day-before reminder (2026-12-10). After-shift still goes. |
| Confirmed, sheets scheduled | Confirmed. A drop-off or pickup has a date. Holds the spot. | The script; or Lea by hand | A date goes into Sheet log column E (Drop-off/pickup scheduled) for the shift's stack, on a Tentative shift that has not started. | Confirmation (`booked-scheduled`), once, and Day-before reminder |
| Confirmed with sheets | Confirmed and holding sheets. Holds the spot. | The self-scheduler on "I already have sheets"; or Lea by hand | The volunteer answers "I already have sheets". | Confirmation (`booked`), once (none if it already went), and Day-before reminder |
| Went | The volunteer went. Does not hold the spot. | The after-shift report, or Lea | The report says yes, or Lea types it. | None. Stops After-shift. |
| No-show | The volunteer did not go. Does not hold the spot. | The after-shift report, or Lea | The report says no, or Lea types it. | None. Stops After-shift. |
| Rescheduled | The shift was moved. Does not hold the spot. | The app, when an organizer moves the booking to another shift; or Lea | The booking moves. The new shift gets its own row. | None |
| Cancelled | The booking was cancelled. Does not hold the spot. | The app, when the volunteer cancels on their Volunteer Scheduling Page; or Lea | The volunteer cancels, or Lea types it. | None |

- The report writes Went or No-show only over Tentative or either confirmed value. A word Lea typed stays.
- A shift with no Stack ID is never moved by the script. Lea sets its status by hand.
- To undo a move to Confirmed, sheets scheduled, clear Sheet log E and set the status back.
- An own-time request on **Get sheets without picking a shift** (`For shift` = `No shift`) has no shift and never touches a shift's status.
- Asked and plain Confirmed are gone from the list. Since the changeover cleanup (2026-12-10) the app lists a row that still holds one as a status it does not know, and does not place it.

## 3. Sheet log steps (Sheet log column B)

The formula picks the furthest step reached. Listed here from the furthest back.

- **Verified**: Signatures verified (Q) is filled.
- **Counted**: Signatures counted (P) is filled.
- **Collected**: Collected on (N) is filled. It alone moves a row here.
- **Collection scheduled**: Collection scheduled (J) is filled, and the stack is out with the circulator (Delivered on (I) is filled, Notes (R) is `Own sheets`, or Reported on shifts (O) is above 0).
- **Due for pickup**: the stack is out with the circulator (Delivered on, `Own sheets`, or Reported on shifts above 0), and Due for pickup (K) is on or before today. Covers what was Pickup due and Pickup overdue.
- **In use**: the stack is out with the circulator: Delivered on (I) is filled, Notes (R) is `Own sheets`, or Reported on shifts (O) is above 0.
- **Shift cancelled, sheets out**: the stack is out with the circulator, and every Shifts row naming it is Cancelled, Rescheduled or No-show.
- **Drop-off/pickup scheduled**: Drop-off/pickup scheduled (E) is filled (before the stack is out).
- **Cancelled**: not yet out, and either Sheets (D) is 0 or every Shifts row naming it is Cancelled, Rescheduled or No-show.
- **Need sheets**: none of the above.

Email: none of these steps sends one by itself. Column E sends one indirectly, through the confirmation (section 2).

- **Delivery instructions** (column H, after G Handoff location) comes from the delivery instructions typed on the sheets question or own-time request form, or People's Drop-off instructions. **For shift** holds `No shift` for an own-time request or a manual row outside a shift (or a legacy top-up Shifts row ID).

## 4. Emails sent chips (Shifts column I)

The chips are the script's no-repeat record. A chip on the row means that email will not go. Clear a chip to resend, if it is still due. Adding a chip by hand blocks the email.

| Chip | Meaning | Who sets it | Due when |
|---|---|---|---|
| Confirmation | You're booked (`booked` for Confirmed with sheets, or `booked-scheduled` for Confirmed, sheets scheduled) is done. | The script, or Lea by hand | A confirmed value, on a shift that has not started |
| Day-before | The day-before reminder is done. | The script, or Lea by hand | A confirmed value (Tentative gets none, 2026-12-10), the day before, from the reminder time, when booked at least 24 hours before the shift starts (late bookings get the chip with `Day-before not sent, booked late`) |
| After-shift | How did it go? is done. | The script, or Lea by hand | Any held value, once the shift ends on its own day (start plus 3 hours if no End time), and from the report time on days 2 to 5 |
| No report | Unreported shift follow-up is recorded (writes today's date in pink to People's Follow up on if blank). | The script, or Lea by hand | A confirmed value (`Confirmed, sheets scheduled` or `Confirmed with sheets`), on or after 2026-12-11, ended 2 or more days ago |

- **To send a Shifts email by hand:** clear its chip in the row's Emails sent cell. The next script run sends it if it is still due. If it is no longer due (for example, the shift has started), nothing goes.
- Each chip the script adds also adds a dated line to the cell's note, such as "Confirmation sent 2026-12-10".
- A mode that is Off still adds the chip, with the note "not sent, Off". That email never goes later unless Lea clears the chip after switching the mode on.
- Held means Tentative, Confirmed, sheets scheduled or Confirmed with sheets.
- A copied row starts blank. The app clears the cell when it fills an open row with a person.
- If Lea types a different volunteer over a row with chips, the chips block the new person's emails. Clear them.

## 5. Buddy (People column L, moved from Shifts 2026-12-10)

| Value | Meaning | Who sets it | Email |
|---|---|---|---|
| Wants Buddy | The volunteer wants to be paired with a buddy. | The self-scheduler (from the volunteer's Yes answer); Lea can set or change it on People | None |
| No Buddy Wanted | No buddy wanted. | The self-scheduler (from the volunteer's No answer); Lea can set or change it on People | None |
| Blank | Not asked. | Nobody | None |

- The Volunteer Scheduling Page asks "Would you like to request a buddy?" (Dennis, 2026-12-12) with **Yes** / **No** buttons and pre-fills from People's Buddy cell (2026-12-10). The workbook dropdown keeps Wants Buddy / No Buddy Wanted.
- The app writes People's Buddy column (falling back to Shifts' Buddy column only on older workbooks without People Buddy). It never writes a name here, and never writes over a name or anything else someone typed. Lea finds the buddy by phone.
- Any other word, such as an old Yes, No, "Wants one" or a name, is listed on the app's Problems screen as an unknown Buddy word and reads as not asked.

## 5b. Going with a friend (Shifts column J, added 2026-12-11, unused since 2026-12-12)

The app no longer reads or writes this column (2026-12-12): the volunteer's toggle is gone. The column may stay on Shifts, or be hidden; the app reads the tab either way. Any word in it is Lea's or Dennis's own.

## 6. Columns that send an email

Editing these can send an email. Their headers get the "sends email" fill. The fill is the "sends email" color in the workbook's color key (Dom approved it, 2026-12-09).

- People B Status: Onboarding call done sends the Welcome email.
- People AC Web app link: filling it for someone at Onboarding call done sends the Welcome email. A volunteer's scheduling link usually reaches the sheet within a minute or two; about 15 minutes is the worst case.
- Shifts H Status: a confirmed value sends Confirmation. Went or No-show stops After-shift.
- Shifts I Emails sent: clearing a chip resends that email.
- Sheet log E Drop-off/pickup scheduled: a date confirms the shift, then Confirmation goes.

Only the Welcome email's mode is Send (2026-12-10); every other mode is Off until Dom says to turn one on.

## 7. Email fill-ins

The words in curly brackets that an email template on the Email templates tab may use. The email puts the volunteer's own value in their place. Each email allows only some of them; the list per email is `EMAILS` in `src/lib/schedule/templates.ts`.

- `{first name}`: the volunteer's first name.
- `{shift}`: the shift on its own lines: place, date and time. Body only.
- `{place}`: the place or event name.
- `{date}`: the shift's date, ordinal month and day (such as "December 12th").
- `{long date}`: the shift's date, written out.
- `{day}`: the shift's day of the week.
- `{time}`: the shift's start and end time.
- `{start time}`: the shift's start time only.
- `{when}`: the shift's day, said from today, such as yesterday.
- `{your link}`: the volunteer's scheduling link (their Volunteer Scheduling Page). It stays in the day-before reminder.
- `{yes or no link}`: the link to answer yes or no. Allowed, not required, in the day-before reminder; no email needs it since A spot opened up was dropped (2026-12-10).
- `{form link}`: the Onboarding form.
- `{sheets link}`: the petition sheets question.
- `{report link}`: the after-shift check-in (How did it go?).
- `{sheets line}`: one line about the volunteer's petition sheets.
- `{with line}`: who else is on the shift, such as "You'll be with Sam."
- `{old shift}`: the shift before a change.
- `{new shift}`: the shift after a change, on its own lines. Body only.
- `{week}`: the week, in the staff week email.
- `{schedule}`: the week's schedule, in the staff week email. Body only.

A fill-in an email does not allow, or a misspelled one, makes the app use its own words for that email until it is fixed (app Problems screen: template-unknown, template-unfit).
