# Status definitions

One page, by status. For each value: what it means, who or what sets it, what moves a row there, and whether it sends an email. Gathered from the design in `superpowers/specs/2026-12-09-shifts-status-build-design.md`, the restructure plan in `superpowers/plans/2026-12-08-pipeline-restructure.md`, and the 2026-12-18 People Status and Email Status rework (`decisions.md`).

The Shifts and Sheet log words below are the build's words (approved 2026-12-09). They are live in the workbook as of 2026-12-10. The People Status and Email Status words below are live as of 2026-12-18.

## 1. People Status (People column C)

| Value | Meaning | Who sets it | What moves a row there | Email |
|---|---|---|---|---|
| Filled Out Onboard Form | Came in on the Onboarding Form, or re-submitted before onboarding. Not called yet. People colors the row pink. | The Onboarding Form copy script | A new person arrives on the form, or an existing row whose Status is blank or `Currently Uninterested` submits again. | None |
| Not Called, Send Welcome | Not called yet, but they should get the Welcome email now. Still waiting for a call, so they stay under To call on Home. (Live since 2026-12-27.) | Lea or Dennis, by hand | Someone signed up and should be able to book before anyone can call them. After the call, change it to either Onboard Call Done choice: a second Welcome email does not go. | The Welcome email, once Email and Web app link are filled |
| Not Called, Draft Personal Welcome | Not called yet, and the organizer is writing this person their own Welcome email. Stays on the lists to call until that email is sent, then comes off: it takes the place of the call. (Live since 2026-12-27.) | Lea or Dennis, by hand | Something in the person's sign-up deserves a personal reply. | None by itself. The Welcome email is saved in Gmail Drafts, even when Welcome mode is Send. Changing to this from any other Status makes a new draft, also for someone already emailed (see the notes below). |
| Onboard Call Done, Draft Personal Welcome | Talked with them, and the organizer is writing them their own Welcome email. (Live since 2026-12-27.) | Lea or Dennis, by hand | The onboarding call happened and deserves a personal follow-up. | Same as above. |
| Onboard Call Done, Send Welcome | Talked with them and set them up, and they should get the Welcome email. | Lea or Dennis, by hand | The onboarding call happened and they should get the Welcome email. (Single-cell edit is blocked if Email is blank.) | The Welcome email, once Email and Web app link are filled |
| Onboard Call Done, Don't Welcome | Talked with them and set them up, or already onboarded, with no Welcome email. | Lea or Dennis, by hand | The onboarding call happened or the person needs no Welcome email. | None. The Welcome script skips every Status except the two Send Welcome choices and the two Draft Personal Welcome choices. |
| Currently Uninterested | Not interested right now. Left off the call list and treated like `No`. Can't be ticked in **Ready for Email Blast**, and never sent the Email Blast. | Lea or Dennis, by hand | The person said no or is not ready to volunteer right now. | None |
| Blank | No status yet (not called yet). | Nobody | A row with nothing typed. | None |

- Retired words: `New Onboarding Signup`, `Re-submitted onboarding form`, `Left message`, `Onboarding call done`, `Onboarded already, no Welcome email`, `Maybe`, and `No` (along with older `Not called` and `New Signup`).
- The Welcome script reads only `Onboard Call Done, Send Welcome`, `Not Called, Send Welcome` and the two Draft Personal Welcome choices. Spaces, case, and straight vs curly apostrophes do not matter. Picking `Onboard Call Done, Send Welcome` on a row with blank Email (single-cell edit) is blocked by the workbook's simple `onEdit`: it puts the old Status back and shows a toast ("Add an email address first, then pick Send Welcome."). Pastes are not blocked; the error chip below covers them.
- Changing Status by hand to a Draft Personal Welcome choice, from anything but the other Draft choice, asks for a new draft whatever **Email Status** says. If the last draft still waits in Gmail, no second one is made. Changing to a Send Welcome choice never emails someone who already has `Welcome Sent`, `Personal Email in Draft` or `Personal Welcome Sent`. A paste over several cells asks for nothing.
- People **Email Status** (column D) only reports the Welcome email outcome: `Welcome Sent`, `Personal Email in Draft` (a draft waits for the organizer), `Personal Welcome Sent` (the script saw it sent in Gmail), `Email Error: No Email Address`, or `Email Error: Needs Web App Link` (plus dated cell note lines; error chips clear automatically once the missing email or link is filled and the email goes). Other emails' chips (`1 Onboarding form`, `4 Booked`, `6 Reminder`, `8 How did it go`, `Shift changed`, `Spot opened`, `Scheduling link`) stay in the dropdown. Retired Welcome chips (`Welcome`, `No Welcome`, `Already onboarded`, `Not sent: no email`, `skip`) are gone, though any legacy stop or sent word still blocks a Welcome send if present.
- People **Volunteer prospect** (hidden): `N` marks staff or someone out of town, left off the call lists.

## 2. Shifts Status (Shifts column L)

| Value | Meaning | Who sets it | What moves a row there | Email |
|---|---|---|---|---|
| Tentative | Not confirmed yet. A phone ask, or an online booking that needs sheets. Holds the spot. | Lea by hand; the self-scheduler on "I need sheets"; the app's Pencil in | The booking is made. | Confirmation (`booked-scheduled`), once, when they book (2026-12-23), Day-before reminder (2026-12-23), and How did it go? after the shift. |
| Confirmed, sheets scheduled | Confirmed. A drop-off or pickup has a date. Holds the spot. | The script; or Lea by hand | A date goes into Sheet log column E (Drop-off/pickup scheduled) for the shift's stack, on a Tentative shift that has not started. | Confirmation (`booked-scheduled`), once (none if it already went while Tentative), and Day-before reminder |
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

## 4. Emails sent chips (Shifts column M)

The chips are the script's no-repeat record. A chip on the row means that email will not go. Clear a chip to resend, if it is still due. Adding a chip by hand blocks the email.

| Chip | Meaning | Who sets it | Due when |
|---|---|---|---|
| Confirmation | You're booked (`booked` for Confirmed with sheets, or `booked-scheduled` for Tentative and Confirmed, sheets scheduled) is done. | The script, or Lea by hand | Tentative (2026-12-23) or a confirmed value, on a shift that has not started |
| Day-before | The day-before reminder is done. | The script, or Lea by hand | Tentative or a confirmed value (2026-12-23), the day before, from the reminder time, when booked at least 24 hours before the shift starts (late bookings get the chip with `Day-before not sent, booked late`) |
| After-shift | How did it go? is done. | The script, or Lea by hand | Tentative or a confirmed value (2026-12-23), once the shift ends on its own day (start plus 3 hours if no End time), and from the report time on days 2 to 5 |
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

## 5b. Going with a friend (Shifts column N, added 2026-12-11, unused since 2026-12-12)

The app no longer reads or writes this column (2026-12-12): the volunteer's toggle is gone. The column may stay on Shifts, or be hidden; the app reads the tab either way. Any word in it is Lea's or Dennis's own.

## 6. Columns that send an email

Editing these can send an email. Their headers get the "sends email" fill. The fill is the "sends email" color in the workbook's color key (Dom approved it, 2026-12-09).

- People Status (column C): `Onboard Call Done, Send Welcome` or `Not Called, Send Welcome` sends the Welcome email once Email and Web app link are filled. (A single-cell edit to `Onboard Call Done, Send Welcome` with blank Email is blocked until an email is added.)
- People Email: filling a missing email for someone at `Onboard Call Done, Send Welcome` (with Web app link filled) clears `Email Error: No Email Address` and sends the Welcome email on the next run.
- People Web app link: filling it for someone at `Onboard Call Done, Send Welcome` (with Email filled) clears `Email Error: Needs Web App Link` and sends the Welcome email. A volunteer's scheduling link usually reaches the sheet within a minute or two; about 15 minutes is the worst case.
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
