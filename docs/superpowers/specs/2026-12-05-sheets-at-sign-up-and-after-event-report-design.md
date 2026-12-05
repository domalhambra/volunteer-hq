# Sheets at sign-up, the after-event report, and the pipeline: design

Status: proposed 2026-12-05, for Dom's review. Not built. Plan: `docs/superpowers/plans/2026-12-05-sheets-at-sign-up-and-after-event-report.md`.
Builds on: `2026-12-04-two-way-sync-and-self-scheduler-design.md` (D4, D6, D12, D13, D14, sections 6 and 7), `2026-12-04-home-tab-parity-design.md` (the Today board, still-out signatures, the stage board), and the screen review spec on the branch `claude/funny-allen-7yeyf9` (the `answerer` guard, Updates groups, the own link's several-spots form, the Today bands, change 38's raised keys, change 39's turned-off links, Task 12's "What happens next"). Where this document and the two-way sync spec disagree, this one wins; each change is named in section 12.
Sources: Lea's email of Dec 3 (the 7-step volunteer pipeline); the calls of Dec 2 and Dec 3 with Lea and Dennis; Dom's direction of Dec 5 (a Pipeline page of its own, light touches on Today, cues across the site); the Pipeline mockup, which will be committed at docs/superpowers/mockups/2026-12-05-pipeline/s/proposed-pipeline.html.

Every name, address and count in this document is made up.

Each choice made here without a ruling from Dom, Lea or Dennis is marked **Decision** with its reason, so it can be overturned. The questions that need their answer are in section 14.

## 1. Why

Lea's pipeline has seven steps. The app does steps 1 (through the Setup form and the sign-up page), 2 (the self-scheduler), 3 (the reminder message) and 7 (open spots on the own link). It does not ask about sheets when a volunteer books, it does not ask the volunteer anything after the shift, and it has no single view of where each volunteer is on the line.

The cost of that gap is known. 80 sheets once went to a group with no record of who took them, no pickup plan and no contact, and none came back. Lea's rule since: no paper in anyone's hand until there is a record of how many, an address, and a return plan. Dennis's worry: volunteers will not commit to a return plan up front, yet Dennis does not want sheets out without knowing where to pick up the signatures. Both agreed the volunteer is asked at sign-up whether they have sheets and whether they pick up or need a drop-off, and asked after the event how many signatures and where to collect them.

The Pipeline's seven stops follow Lea's seven steps in order, not one for one: step 2 is two stops (a spot, then sheets assigned), the shift and its report are one stop, and getting signatures back is two (planned, then collected). Section 3 names which stop serves which step.

This design adds the two questions, makes every answer flow onward to the organizer's next job and, for a synced group, to the workbook, and gives the organizer one page that shows the whole line.

## 2. Goals, non-goals, anti-goals

**Goals**

- A volunteer who books is asked, on the same phone screen flow, whether they have sheets, and offered a return plan that is already filled in for them.
- A volunteer whose shift ended is asked, from the link in a message the organizer sends, did you go, about how many signatures, what was it like, and how do the signed sheets get back. It ends by offering the next shift.
- Every answer turns into one visible job for the organizer: a delivery to plan, sheets to log, signatures to collect, a person to call, a person to book again.
- The reported count reaches the signature tally the same day, in the app and, for a synced group, in the workbook's Home total.
- The organizer can see the whole line, top to bottom, on one Pipeline page, and the same stop marker on every screen that names a person.

**Non-goals**

- Sending anything. The app still sends no email and no text. Every ask reaches the volunteer as a message the organizer copies and sends, carrying the volunteer's link.
- Numbering sheets. Sheets are counted (D11).
- A new intake form. The Setup Google Form stays the intake for a synced group (D1); the app's sign-up page stays the intake after the move.
- Reordering or regrouping the Today panel. It is Stuart's, and it stays as built; it gains one quiet line.
- Rebuilding any existing page. Section 10 names the one page whose sections are reordered, and why.

**Anti-goals** (failure even if it works)

- Paper goes out with no count, no address or no contact on record.
- A volunteer's own word about custody ("I gave them to Casey") is recorded as a handoff that nobody on the receiving side confirmed.
- The app writes over a number Dennis typed in the workbook.
- A volunteer has to type more than a number and, sometimes, an address.

## 3. The pipeline, step by step

| Lea's step | What exists | What this adds |
|---|---|---|
| 1 Intake | Setup form into People (synced, D7); the sign-up page (moved); "Setup form on file" gates booking (D12). | Nothing new for intake. The Pipeline's stop 1 lists who signed up and has not been given a spot, with the Setup form gap in red. |
| 2 Self-schedule and sheets | The own link's open spots; several spots at once (screen review change 25); a fallback by phone or email (D13). | The sheets question right after booking, and an optional return plan with a default (section 5). The organizer sees each answer as a colored tag and one key (section 8). Pipeline stops 2 (a spot) and 3 (sheets assigned). |
| 3 Reminder the day before | The reminder message with date, time, place and the own link. | One line about sheets, worded from the answer; with no answer, the question and its link (section 7). Stop 4 is the volunteer's yes to it, with sheets. |
| 4 Collect at the event | The shift. | The schedule row shows the person's sheet tag, so the organizer sees on the day who has paper. Stop 5 starts when the shift starts. |
| 5 After-event report | The organizer's own "How did it go?" page (`/after`, moved only): showed, late, no-show, signatures, where the sheets are. | The volunteer's report on the own link, one question per screen (section 6), and the message that asks for it (section 7). The shift and the report are one Pipeline stop, stop 5. The report prefills `/after`. The count feeds the tally at once. |
| 6 Signatures come back | Runs and handoffs (moved); still-out signatures (With circulator, no Retriever); the stage board. | The report's return plan becomes a pickup to plan, a drop-off to expect, or a person to ask. A pickup or a "Got them" moves the count from With circulator to In field hands, so custody and tally agree (section 9). The Pipeline's stop 5 holds a person from the shift until the report is in and its way back has a time; stop 6 holds a return that is planned and not yet done. |
| 7 Schedule another shift | Open spots on the own link. | The report's thank-you page offers the next shift, the same place first when they said it was worth going back. The Pipeline's stop 7 lists who to book again. |

## 4. Principles

**Decision P1. Custody is recorded by the one who receives.** A volunteer's answer creates an expectation ("Finley will drop 34 signatures at the office front desk"), never a handoff. The handoff is written when an organizer or runner confirms it: the runner's Done on a pickup, or an organizer's "Got them". Why: the 80 sheets were lost to records nobody confirmed. A claim and a receipt must not look the same.

**Decision P2. Every answer has a default, and only what the pipeline cannot move without is required.** Required: one choice on each question screen, and an address when the volunteer asks for a drop-off or a pickup. Everything else can be skipped, and a count is always "a guess is fine". Why: volunteers are not technical, and Dennis is right that a demanded commitment loses people.

**Decision P3. The return plan is filled in for the volunteer from how the sheets reached them.** Sheets dropped at an address are picked up from the same address; sheets picked up from the organizer go back where they came from; sheets already held default to a pickup from the address on People. The volunteer sees the default as the selected answer and can change it, now or after the shift. Why: this is how Lea's rule (always a return plan on record) and Dennis's worry (no up-front commitment) are both met. The default is a plan on record; it asks nothing.

**Decision P4. A person's stop on the line is worked out from records already kept, never stored as a stage.** Section 10.2 gives the rule. The only new stored facts are answers (the sheets plan, the report) and one organizer confirmation (`assigned_at`). Why: a stored stage drifts from the records the moment someone edits the workbook or Undoes a save, and every stop here can be read from bookings, plans, reports, handoffs and runs.

## 5. Sheets at sign-up (step 2)

### 5.1 When it is asked

- On the own link (`/v/<token>`), right after a successful `take` of one or more spots, when the group has the petition on. The redirect goes to the sheets screen for the bookings just made, not back to the list. The thank-you line for the booking is the screen's first line.
- On the own link at any time: each shift on "Your shifts" shows its sheet tag and a row key "Change" (or "Tell us about sheets" when there is no answer), which opens the same screens for that booking.
- On the moved group's sign-up page (`/join/<slug>`): one optional fieldset under "Pick spots", "Petition sheets (if you picked a spot)", with the same four choices and, under "Please drop some off", the address field. The sign-up page has no link session yet, so it asks in the form itself. Its answer applies to every spot picked. Task 12's "What happens next" step about sheets is worded from the answer (5.6).
- **Decision S1. Not on the synced fallback** (phone or email, no link). That page shows nothing about the person and only adds a flagged Tentative booking (D13). An address typed there by someone else would send paper to a stranger. The fallback's booked page adds one line: "Your organizer will ask about petition sheets when they check the booking."
- By an organizer, for a volunteer on the phone (step 1's "a volunteer who enters it by hand"): the person page's "Petition sheets" panel (8.2) has the same questions as one compact form.

Several spots taken at once get one answer, saved on each booking. A volunteer whose record already shows sheets out sees that first.

### 5.2 The volunteer's screens

Phone first. Each screen is one form that posts and redirects to the next, so it works without script. Choices are raised row keys, one per line, 36 px or taller, each a submit button with its value; the screen has no primary button where the answers are equal choices.

**Screen S1, the question.** Path: `/v/<token>/sheets?booking=<key>` (the key repeated for several bookings).

> You took the spot. Sample Farmers Market, Saturday, December 12, 10 am to noon.
>
> **Do you have petition sheets for this shift?**
>
> Our record says you have 10 sheets. *(only when the record shows sheets out)*
>
> [Yes, I have sheets]
> [I'll print my own] *(only when the group allows it, 11.1)*
> [I'll pick some up]
> [Please drop some off]
> [Not sure yet]
>
> We keep a record of every sheet, so they all come back with their signatures.

For several bookings the first line reads "You took 3 spots. They are on your list." and the question reads "Do you have petition sheets for these shifts?".

**Screen S2, the details**, one variant per choice. Each has a primary "Next" and a quiet link "Skip this".

- Yes, I have sheets: "**About how many blank sheets do you have?**" A number field, prefilled with the record's count when there is one. Hint: "A guess is fine."
- I'll print my own: "**About how many will you print?**" A number field. Hint: "A guess is fine. Bring them all back after the shift, used or not."
- I'll pick some up: "**About how many sheets do you need?**" A number field. Then: "Your organizer will text you where and when to pick them up." When the group has drop spots (11.1), the volunteer may choose one as the place: "Where is easiest?" with one row key per spot and "Wherever the organizer says" selected.
- Please drop some off: "**Where should we drop them off?**" Radio rows: the address on People (address and unit) when there is one, selected; "Somewhere else" with a text field under it. This field is required: "We need an address to bring them to." Then "**About how many sheets do you need?**" A number field, "A guess is fine." Then the line: "We drop them off before your shift."
- Not sure yet: no S2. The volunteer goes to S3 with nothing chosen, and the organizer is asked to follow up (8.4).

**Screen S3, the way back** (optional).

> **After your shift, how will the signed sheets get back to us?**
>
> ( ) Pick them up from me at 12 Sample St NE *(the address given, else the one on People; "Pick them up from me" when there is none, with an address field under it)*
> ( ) I'll drop them at the office front desk *(one row per drop spot; "I'll drop them off" when the group has none)*
> ( ) I'll hand them to the organizer at the shift
> ( ) I'll decide after the shift
>
> You can change this after the shift.
>
> [Save] *(primary)*   Skip this *(link)*

The default selected row follows P3: drop-off → pick up from the same address; pick up → drop at the place they picked up from (the chosen drop spot, else "I'll drop them off"); have or print → pick up from the address on People, else "I'll decide after the shift".

**After Save**, back to `/v/<token>` with the note: "Thank you. Sheets: we drop about 10 at 12 Sample St NE before Saturday. After the shift: we pick them up from the same address." The words come from the plan (`sheetLine` and `returnLine`, 5.6).

### 5.3 What the answer records

One `sheet_plan` row per booking (section 11). The answer, the count guess, the drop-off address, the way back and where, when and by whom. A second answer replaces the first on the same row, with a history line.

### 5.4 Where the answer goes next

| Answer | Moved group | Synced group | Mirror group |
|---|---|---|---|
| Has sheets, and the record shows sheets out | The person is at stop 3 at once (sheets assigned by the record). | Same, from the Sheet log as read. | No volunteer pages (nothing to answer). The organizer's own records only. |
| Has sheets, record shows none | Stop 2, tag "Says they have sheets" and the sheet badge "20 blank sheets, their guess". Key: "Yes, Avery has 20": one press writes the Blank sheets delivered handoff (other "Already had them", the guessed count), with Undo; "A different number" under it opens Log a handoff prefilled. The answer is blank sheets, never signatures. Why a press at all: the volunteer's word is not the record (P1), and only a record puts the sheets on Who has sheets and in what comes back after the shift. An Updates item (8.4). | Stop 2, same tag. Key: "Sheets are assigned" after Dennis types a Sheet log row; the row shows the words to type (8.3). | n/a |
| Prints own | Stop 2, tag "Prints their own, about 15". Key: "Yes, Quinn prints their own" (sets `assigned_at`, giver `own`). | Same key; the app keeps it. | n/a |
| Picks up | Stop 2, tag "Will pick up 30 sheets", with the spot and "Friday after 5" when given. A `sheet_request` (who delivers "Volunteer picks up") joins the waiting list. Key: "Choose who hands Jules the sheets": the drop spot (the office, or a partner group's front desk) or a member, and a day (sets `assigned_at` and the giver); the handoff is logged when they collect. | Stop 2. Key: "Sheets are ready for Jules" (app only), with the Sheet log words to type. | n/a |
| Drop-off | Stop 2, tag "Needs a drop-off, 40 sheets, 12 Sample St NE, by Thursday". A `sheet_request` with the address and count joins the waiting list. Key: "Plan the drop-off" (the plan form, prefilled). Planning a run with a runner and a date moves the person to stop 3. | Stop 2, same tag. Key: "Sheets are assigned", with the Sheet log words to type; also assigned when the read shows sheets out for the person. | n/a |
| Not sure yet, or never answered | Stop 2, tag "No answer yet". Key: "Ask Robin about sheets" (writes a text with the link to S1). Red when the shift is within 3 days. | Same. | n/a |
| Return plan | Shown under the tag ("After: pick up from the same address"). Used by the report's defaults and by the collect list (9). | Same, and written to the optional Return plan column (5.5). | n/a |

**Decision G8 on these keys (Dom, 2026-12-05).** Every key that moves a person from stop 2 to stop 3 names who gets them the sheets, the giver: a runner (a person marked "Can deliver and pick up petition sheets", through a planned run), a drop spot (the office, or a partner group's front desk from the drop spots list, 11), a member at the shift, or the volunteer's own sheets on the record. A key with no giver does not exist; the synced "Sheets are assigned" asks for one before it saves. Why: stop 2 and stop 3 must differ in a way the organizer can see. Stop 2 is "nobody is getting them sheets yet"; stop 3 is "this named person or group is". In a synced group the giver is written to the stack's Who delivers (W3), and a giver the workbook already names counts too: Who delivers on the person's open Sheet log row, else the Shifts Deliverer on the booking's row (read today into `booking.deliverer` and so far unused).

**Decision S2. Lea's record gates planning, not answering.** Planning a delivery in the app refuses until the record has a count, an address to deliver to, a phone or email for the person, and (synced) the Setup form on file: "Not yet: Rowan has no address on file. Add it, or ask Rowan." A missing return plan does not block; it shows in amber, "No return plan yet", on the delivery and on the stop row. Logging a handoff that already happened is never refused: the record must show what is true, and a handoff given with a gap shows that gap in red on the person page. Why: Lea's three items are hard facts the app can check. The return plan has a default for every plan except "I'll decide after", and making that a hard stop is the open question between Lea and Dennis (14, Q1).

### 5.5 The workbook (synced groups)

The app already writes the Volunteer and Status cells of a booking's own Shifts row, found by its hidden ID, and appends a reopened row after a cancel. This design adds cells on the **same row**, and nothing on any other tab.

**Decision W1 (superseded by W3, 2026-12-05). Two optional Shifts columns, "Sheets plan" and "Return plan", written only when the workbook has them.** Each holds one short phrase from the volunteer's answer, the same words the app shows: "Has sheets, about 20", "Drop off 40 at 12 Sample St NE by Dec 10", "Pick up from 12 Sample St NE". The reader locates them as optional headers, as it does Start. A workbook without them reads as before and gets no write for them. Why: the Sheet log is one row per stack, written by Dennis when paper moves. A request is not a stack, and appending one there from a phone would be a second write path on a tab the app has never written, with a row to keep in step when the volunteer changes the answer. The booking's own row is already the app's, is found by ID, and an answer there depends on no other write. Dennis sees the answer beside the booking without opening the app.

Every such write:

- is one update to one row, found by the booking's ID, with the identity check the outbox already does (Date, Location, Start, Volunteer);
- expects the cell blank or holding what the app last wrote there, so a phrase Dennis retyped is never written over (the write is not queued, and the person page says "The workbook has other words here");
- replaces a pending write for the same row and the same column that has not been tried yet, so three quick changes send one;
- is refused by the writer on a formula cell (held, listed on Problems), as now.

Nothing is written to People, Status or Confirmed. D4 is unchanged: Confirmed in the workbook still waits for the check-in and sheets logged on the Sheet log.

**Decision W3. The app keeps the Sheet log complete (Dom, 2026-12-05).** Supersedes W1, and the reasoning above against writing the Sheet log. In a synced group, the app writes each Sheet log cell it is the source for, so the workbook stays a full record for anyone who still works in it. Why: the Sheet log already has a column for each step a stack takes (`src/lib/workbook/shape.ts`), and a workbook review found ten of them the design left blank; writing them puts no new column on Dennis's tabs, which W1 needed.

One Sheet log row per stack, as now. What the app writes, and when:

| Sheet log column | Written from | When |
|---|---|---|
| Circulator, Sheets | The volunteer and the count planned | When a giver is named (stop 3, G8) |
| Plan to deliver, Who delivers, Deliver to | The plan: day, giver, address or place | Same; rewritten when the plan changes, until Delivered on is filled |
| Delivered on | The volunteer's "I got them", or the giver's Done | On that press only (P1) |
| Due back | The pickup day, else Delivered on plus the overdue days | When the return is planned, or on Delivered on |
| Who picks up, Pick up at | The collector and place (S10) | When stop 6 names them; rewritten until Picked up on is filled |
| Picked up on | The runner's Done on a pickup | On that press only |
| Signatures reported, Reported on | The volunteer's report | When the report is saved |
| Petition Keeper | The drop spot's keeper (G17) | When the return names a drop spot |
| Keeper received on | The keeper's "Got them from <name>" | On that press only |

The app never writes ID once a row has one, Status (a formula), Signatures counted or Signatures verified (the campaign's), or Notes.

The rules for every Sheet log write:

- **The row is found by its hidden ID**, as on Shifts. A new stack takes the first Sheet log row with an ID and nothing else typed (a pre-stamped open row). With none left, the app adds one row at the foot of the tab with its own new ID in the ID column, as the reader already stamps IDs on rows read without one. Dom will pre-stamp rows and hide the ID column, as on Shifts.
- **Dennis types in every green column, so a cell is the app's only while it holds what the app wrote.** A write expects the cell blank or holding the app's last value for it. When Dennis has typed something else, nothing is written, his value stands and is what the app reads, and Updates says "The Sheet log has other words for Rowan's stack: Who delivers reads Morgan, the app planned Alex." From then on the app does not write that cell on that row.
- **A plan can change; a fact cannot be planned.** Planned columns (Plan to deliver, Who delivers, Deliver to, Due back, Who picks up, Pick up at) follow the plan until the matching "on" column is filled, then freeze. The "on" columns (Delivered on, Picked up on, Keeper received on) are written only on the receiver's or the runner's own press, never from a plan.
- **A cancelled plan clears only what the app wrote.** When a plan is dropped before Delivered on (S11), the app blanks the cells that still hold its values and leaves the row's ID, so the row is open again. Anything Dennis typed stays (Q17).
- **Formula cells are refused** by the writer, held and listed on Problems, as now. One write per row per change, replacing an untried pending write for the same cells.
- **Which presses exist where.** Runs, "I got them" and "Got them from <name>" are moved-only today (9.2), so in a synced group the "on" dates stay Dennis's to type; the app writes them there only if those presses reach synced groups later. In a synced group the app writes the planned columns (from "Sheets are assigned" and "Name who picks up") and the report's columns.
- **Mirror groups** get no writes. **Moved groups** keep the same columns in the app, and the export writes them (it already writes one Sheet log row per stack).

W2 stays: the reported count also goes to With circulator on the booking's own Shifts row, because Home's total reads Shifts.

### 5.6 Words

`sheetLine(plan, today)` and `returnLine(plan)` give the phrases used on the volunteer's note, the reminder, the tag and the Shifts cell. Examples: "Has sheets, about 20"; "Prints their own, about 15"; "Will pick up 30 sheets, office front desk, Friday after 5"; "Needs a drop-off, 40 sheets, 12 Sample St NE, by Thursday"; "No answer yet". Return: "After: pick up from 12 Sample St NE"; "After: drops them at the office front desk"; "After: hands them to the organizer at the shift"; "After: decides after the shift".

Task 12's sign-up "What happens next" step about sheets reads, by answer: "You have sheets: bring them, and a pen." / "You print your own: bring them all back after, used or not." / "Your organizer texts you where and when to pick up sheets." / "Your organizer drops sheets at the address you gave before your first spot." / no answer: "Before your first spot: your organizer gets petition sheets to you and tells you where to meet." (Task 12's own words.)

## 6. The after-event report: the signature collection report (step 5)

**Its name.** The report is the "After action: Volunteer signature collection report", the name of the Pipeline's stop 5 (Dom, 2026-12-05), which holds a volunteer from the start of the shift until the report is in and its way back has a time. The Pipeline uses the full name. The organizer's other screens call it the signature collection report: Messages ("Signature collection reports to ask for"), Updates ("Signature collection reports to chase"), the person page and `/after`. **Decision N1. The volunteer sees the shorter "Your signature collection report" as the label over each report screen, and the questions stay in plain words ("How did it go?").** Why: "After action" and "Volunteer" are the organizer's words about the volunteer; on the volunteer's own phone the label names what it is, and the question is what they answer.

### 6.1 Where and when

On the own link, D6's "same reply link". **Decision R1. The report lives at `/v/<token>/report?booking=<key>`, not on a new one-use token.** Why: the person link is already in every message and already proves who they are (D13); a one-use token would add a token kind for no gain. The ask link (`/a/`) stays for pencil-ins.

From the shift's end until 14 days after, the own link's first panel is "How did it go at Sample Farmers Market on Saturday?" with the primary key "Tell us how it went". While it shows, the open spots' button is not primary (one primary per screen). After 14 days the report is not offered; the organizer can still enter one (8.2).

A report can be changed until the signatures are back (a pickup done, a Got them, or a Retriever typed on Shifts). After that the own link shows the report as read-only: "Picked up on Sunday. Thank you."

### 6.2 The volunteer's screens

One question per screen. Each step saves as it goes, so a volunteer who stops halfway has told us something.

Every report screen starts with the quiet label "Your signature collection report" above its question (N1).

**R1, did you go.**

> **How did it go at Sample Farmers Market on Saturday?**
> Saturday, December 12, 10 am to noon
>
> **Did you go?**
> [Yes, I went]
> [No, I couldn't go]

**R2, the count** (went).

> **About how many signatures did you get?**
> [ number ]
> A guess is fine. We count them again when they come back.
>
> [Next] *(primary)*   [I got none] *(row key)*

**R3, the place** (went; optional).

> **Tell us about the place** (you can skip this)
>
> How busy was it? ( ) Busy, good for signing ( ) Some people ( ) Quiet
> Worth going back if it happens again? ( ) Yes ( ) Maybe ( ) No
> Anything we should know about it? [ text, 2 lines ]
>
> [Next] *(primary)*   Skip this *(link)*

**R4, the way back.** Shown when the count is above zero, or when the record or the plan says the volunteer holds sheets.

With signatures:

> **How will the signed sheets get back to us?**
>
> ( ) Pick them up from me at 12 Sample St NE *(default from the plan, P3)*
>   When is a good time? (a guess is fine) [ text ]
> ( ) I'll drop them at the office front desk *(one row per drop spot)*
>   When? [ text ]
> ( ) I already gave them to someone: [ name ]
> ( ) Not sure yet
>
> [Save] *(primary)*

A pickup with no address shows the field "Where should we pick them up?" under the row, required: "We need an address to come to." Choosing another way drops the requirement.

With no signatures and sheets held (got none, or didn't go):

> **Do you still have the blank sheets?**
> [Yes, I'll keep them for my next shift]
> [Yes, and I'll give them back] *(then the way-back rows above)*
> [No, I don't have any]

**R5, thank you.**

> **Thank you, Finley.**
> 34 signatures from Sample Farmers Market.
> We pick them up from 12 Sample St NE, after 5 pm today.
>
> **What happens next**
> 1. Your organizer plans the pickup and tells you who is coming. *(by the way back: "Bring them to the office front desk when you said." / "Your organizer checks with the person who has them." / "Your organizer will call you about getting them back.")*
> 2. Your signatures count toward the goal once they are checked.
>
> **Go again?**
> Sample Farmers Market, Saturday, December 19, 10 am to noon · 2 spots open [Take this spot]
> *(up to 3 spots: the same place first when they said Yes or Maybe to going back, then spots that fit what they told us, the screen review's fit rule)*
>
> [Pick your next shift] *(primary, to the open spots)*
>
> Know a good place to petition? (you can skip this)
> [ text ] [Send this place]

When the volunteer already holds a shift ahead, "Go again?" becomes "Your next shift" with that shift, and the primary reads "See your shifts". A spot taken here goes through the same sheets screens, with S1 preselected from what they told us: kept sheets → "Yes, I have sheets" and the count left after the shift if they said one.

Didn't go: R1 → R4 (the sheets question, when they hold sheets) → R5 with "Sorry you couldn't make it. Thanks for telling us." and the same Go again panel.

### 6.3 What the report records and where it goes

One `shift_report` row per booking (section 11), saved step by step.

| Answer | Moved group | Synced group | Mirror group |
|---|---|---|---|
| Went / didn't go | `booking.attendance` showed or no-show, and `after_done` once R4 or R5 is reached. Shown on `/after`, the person page and the schedule. | The same app-only fields (`KEPT_ON_READ`). **Nothing is written to Status**: the workbook has no word for a no-show. | No volunteer pages. |
| Signatures | `booking.signatures` and `booking.with_circulator` set to the count, so Home's total, the still-out list and the Today tile show it at once. | `booking.signatures` and `booking.with_circulator` in the app, and **With circulator written on the booking's own Shifts row** (Decision W2). | n/a |
| Busy, worth going back, note | On the report; shown on `/after`, the person page, and the place's page as "What volunteers said" (last 5). | Same; app only. | n/a |
| Way back | Drives the collect list (9): a pickup to plan, a drop-off to expect, a person to ask. | Same list, with the Shifts words to type (Retriever) in place of planning keys; the phrase goes to the optional Return plan column (W1). | n/a |
| Places worth petitioning | Saved on the report; shown on the person page and as one Updates line, "Finley suggested a place: near the Sample library." It does not make a place. | Same; app only. | n/a |

**Decision W2. The reported count is written to With circulator on the booking's own Shifts row.** Why: the workbook's Home total is the three Shifts stages plus the typed counts (Home parity decision 1), and "Signatures still with shift volunteers" is With circulator with no Retriever. The volunteer's count belongs exactly there: the signatures are with the circulator until someone collects them. One cell, one row, found by ID, depends on no other write. The write expects the cell blank or holding the app's last value; when Dennis has typed another number, nothing is queued and an Updates item says "Two counts for Finley on Saturday: 30 in the workbook, 34 from Finley." No write once Retriever, In field hands or Validated is filled on that row: custody has moved, and a later write to With circulator would count the same signatures twice on Home. The count is Dennis's from then. Shifts "Signatures" is not written (14, Q6).

**Decision R2. A finished report marks the booking's after-record done.** Why: the organizer's "How did it go?" queue should not ask again about a person who answered for themself. `/after` still opens the shift, prefilled from the report, and the organizer can change anything.

## 7. Messages (steps 3 and 5)

**The reminder** (built) gains one line when the petition is on, after the shift block:

- has sheets: "Bring your petition sheets and a pen."
- prints own: "Bring the sheets you printed."
- picks up: "Pick up your sheets: <spot and time when given, else 'your organizer will text you where'>."
- drop-off, run planned: "Avery drops off 40 sheets at 12 Sample St NE on Thursday."
- drop-off, not planned yet: "We drop off sheets at 12 Sample St NE before your shift."
- no answer, with a link: "Do you have petition sheets? Tell us here: <link>/sheets?booking=<key>"
- no answer, mirror (no link): "Do you have petition sheets? Reply and tell us."

**"How did it go?"**, a new message kind `report`, one per volunteer per shift. Offered on Messages under a new heading "Signature collection reports to ask for · <n>" from the shift's end until 3 days after, for each person on the shift who has not finished a report. Copy, Open in Gmail and I sent it as for every message; Dismiss as now.

> Subject: How did it go at Sample Farmers Market?
>
> Hi Finley. Thank you for going to Sample Farmers Market today.
>
> How did it go? Your signature collection report takes a minute. Tell us here: <link>/report?booking=<key>
>
> We'll ask about how many signatures you got and how the signed sheets get back to us.
>
> Thanks,
> Made-up Group

Mirror (no link): the second paragraph reads "How did it go? Reply with about how many signatures you got, and where we can pick up the signed sheets." A shift with several people gets one message each, never one in Bcc, since each carries its own link.

**"Ask about sheets"**, a message kind `sheets`, written by the Pipeline's and the person page's "Ask Robin about sheets" key:

> Hi Robin. Thanks for taking Monday at the Mock Community Center.
> Do you have petition sheets for it? Tell us here, it is three taps: <link>/sheets?booking=<key>
> Thanks, Made-up Group

## 8. The organizer's side

### 8.1 The answer, everywhere a booking shows

A **sheet tag** follows the status word on every booking row: the schedule day (after "Tentative" or "Confirmed"), the person page's shifts, Refill's "on this shift" line, and the Pipeline. Tags are flat status words (screen review: status words stay flat), colored by meaning:

| Tag | Color |
|---|---|
| Prints their own · Sheets delivered | `--success` wash and ink (ready) |
| Says they have sheets *(not on the record yet)* | `--limonite-wash`, `--limonite-ink` (check) |
| Will pick up · Needs a drop-off | `--azurite-wash`, `--link` ink (arranged, a job is set) |
| No sheets assigned *(no answer)* · No return plan | `--limonite-wash`, `--limonite-ink` (ask) |
| Setup form not on file · No address · Shift soon, no sheets | `--danger-wash`, `--danger` (act now) |

"No sheets assigned" turns red ("Shift soon, no sheets") within 3 days of the shift. With the petition off, no tag shows.

### 8.2 The person page

A "Petition sheets" panel, under Shifts, when the petition is on:

- One line per shift ahead: the shift, its tag, the return line, and the key that moves it on (the same key the Pipeline offers).
- "What <first> has": sheets out on the record and since when; "Gave sheets with no address on file" in red when a handoff went out with a gap.
- The last signature collection report: "Saturday at Sample Farmers Market: went, 34 signatures, busy, worth going back. Way back: pick up from 12 Sample St NE after 5 pm."
- **Answer for <first>**, a `<details>` fold holding the sheets questions as one form, and a second fold "Enter <first>'s report". Both post with the `answerer` guard (synced and moved); in mirror the panel reads "Change it in the workbook." The history line says "Answered for Finley by <member>".

### 8.3 Petition, Who has sheets

**One restructure, and why.** The page today lists holders first. It becomes the custody page in pipeline order, with three sections above the holders: "Before shifts: sheets to arrange · <n>", "After shifts: signatures to collect · <n>" (the built still-out list, now grouped by way back, 9), and "Drop-offs to expect · <n>". The holders list and the planned runs stay below, unchanged. Why: the page is where paper is handled, and today it starts at the middle of the chain (who holds sheets). Putting the job before the shift first and the job after it second is a real shift toward the pipeline: the organizer works it top to bottom. Nothing is removed.

Each row: name, shift, tag, return line, one key. In a synced group the key is replaced by the words to type and "Sheets are assigned" (app only): "Sheet log: Circulator Rowan Example, Deliver to 12 Sample St NE, Notes: asked for 40 by Dec 10."

### 8.4 Updates

New kinds, beside the screen review's groups, in this order after "Answers to record": "Sheets to arrange · <n>", "Signature collection reports to chase · <n>", "Signatures to collect · <n>". Items:

| Id | Words | Keys |
|---|---|---|
| `sheets-none:<booking>` (shift within 3 days, no answer) | "Robin has no sheets assigned for Monday at the Mock Community Center." | Ask Robin about sheets · Answer for Robin |
| `sheets-unlogged:<person>` (has sheets, record shows none) | "Avery says they have about 20 sheets. None are on the record." | Yes, Avery has 20 (moved) · See Avery's details |
| `report-missing:<booking>` (ended 2+ days, no report) | "No report from Robin for Saturday at Sample Farmers Market." | Write the ask · Enter Robin's report |
| `return-unsure:<booking>` | "Finley has 34 signatures and no way back for them yet." | Call or text Finley |
| `count-differs:<booking>` (synced) | "Two counts for Finley on Saturday: 30 in the workbook, 34 from Finley." | See it on the workbook |
| `pickup-unplanned:<booking>` (pickup asked, no run, 1+ day) | "Pick up 34 signatures from Finley at 12 Sample St NE, after 5 pm." | Plan the pickup (moved) |

A suggested place is a feed line, not an item.

### 8.5 After a shift (`/after`, moved)

Each person's card shows the volunteer's signature collection report above the fields, "Finley's signature collection report: went, 34 signatures, pick up from 12 Sample St NE after 5 pm", and prefills attendance and signatures from it. "Where are the sheets now?" keeps its three answers; "Handed to you" and "Left at a drop spot" are the organizer confirming receipt (P1), so they also set the Retriever and move the count (9).

### 8.6 Settings

"Petition sheets", under the goal: "Where volunteers can drop signed sheets" (up to 5 rows, each a place and a short note, such as "Office front desk, weekdays 9 to 5", and beside it "Who takes sheets here", a choice of the group's members or "Nobody set", S10) and a switch "Volunteers may print their own sheets" (off by default). Both are the app's own, in every mode.

## 9. Getting signatures back (step 6)

The collect list is every booking with a count in With circulator and no Retriever (the built still-out rule), each with its way back:

| Way back | The row | Moved key | Synced |
|---|---|---|---|
| Pickup | "Pick up 34 signatures from Finley at 12 Sample St NE, after 5 pm today." Red "Nobody to pick up yet" after 1 day without a run (S10). | Choose who picks up (the plan form prefilled with the person, the address and the date). | "Name who picks up" (a member or a typed name, and a day), which writes Who picks up, Pick up at and Due back on the stack's Sheet log row (W3) and counts for stop 6; then "Type a Retriever on Finley's Shifts row when someone has them." |
| Drop-off | "Finley drops 34 signatures at the office front desk, Monday." | Got them (the count prefilled, editable) | Same words to type. |
| Gave to someone | "Finley gave 34 signatures to Casey." Grouped under Casey when Casey is on People. | Got them from Casey | Same. |
| Not sure, or no report | "Finley has 34 signatures. No way back yet." | Call or text Finley | Same. |

Several volunteers at one shift whose way back names the same place or person are one row: "Sample Fair, Saturday: 3 people, about 85 signatures, all with Casey." One pickup covers them.

**Decision C1. In a moved group, confirming receipt moves the count from With circulator to In field hands and fills the Retriever.** The runner's Done on a pickup (`finishRun`), and Got them, set `retriever` to the runner's or member's name and move each of that person's open shift counts from `with_circulator` to `in_field_hands`; when the runner's count differs from the volunteer's, the organizer chooses which is right (G13). Why: the Home model already has the stages; this keeps the total the same, takes the shift off the still-out list, and makes stop 7, "Signatures collected by campaign", a fact of the record. In a synced group the Retriever and the stage move are Dennis's to type, as now.

### 9.1 When a return counts as planned

The report's way back (R4) is the volunteer's part of the return plan. A person stays at stop 5 until the report is in and its way back names the campaign person who will take the sheets, the collector; then they move to stop 6, Sheet return planned. A volunteer's answer such as "I'll drop them at the office Thursday" is part of that plan: it moves the person to stop 6 when someone takes sheets at the office (the drop spot's taker, Settings), and they wait there until the campaign has the signatures. It does not skip stop 6. No answer of the volunteer's moves anyone past stop 6; only a receipt does (P1). All of this is read from records already kept (P4):

| Way back | Moves to stop 6 when | Until then, at stop 5, the row reads | Key at stop 5 | At stop 6, still to do |
|---|---|---|---|---|
| Pickup | A collector: a pickup run with a runner and a date (moved), or "Who picks up" filled on an open Sheet log row (synced). The volunteer's address and good time prefill the run. | "Nobody to pick up yet" (red after 1 day); "Said pickup, no time set"; "No address" (red; only an organizer's entry can lack one). | Choose who picks up (the plan form prefilled with the person, the address and the volunteer's time) · Add the time · Call or text <first> | Collect. |
| Drop-off | A place and a time, and someone to take them there: the drop spot's taker (Settings), or a member the organizer names for this return. | "Said drop-off, no time set"; "Nobody to take them at <place>" (red after 1 day). | Choose who receives them · Add the time · Call or text <first> | Expect it, and "Got them" when it arrives. |
| Gave to someone | A member's name: they are the collector (S7). A name that is not a member needs a collector to get them from that person. | "With Casey, nobody to collect yet". | Choose who picks up (from Casey) | Collect from that person: "Got them from Casey". |
| Not sure, or skipped | Once a way back with a time is given, by the volunteer or by the organizer with "Answer for <first>". | "No way back yet". | Call or text <first> · Answer for <first> | n/a |

**Decision S7. A handover to a member moves to stop 6 at once.** Why: a member is a campaign person, so the sheets are already with someone assigned; the organizer's next job is to have that member bring them in. A handover to anyone else waits at stop 5 for a collector (S10). The handover itself is never recorded (P1).

**Decision S10 (Dom, 2026-12-05). Stop 6 means a named campaign person will take the sheets: a runner collecting, or a taker where the volunteer drops them off.** The volunteer's place and time alone leave the person at stop 5, with "Choose who picks up" or "Choose who receives them". Why: the sheets must reach a person assigned to take them, the same rule as stop 3 (G8), and a time nobody is coming to is not a plan. This supersedes S9, which let a pickup reach stop 6 before it had a runner.

A person whose report has no signatures to bring back (got none, didn't go) goes from stop 5 straight to stop 7 once the report is in (10.2 rule 3). Blank sheets they keep or return are custody, on Who has sheets.

**Waited too long.** At stop 5: no report 2 days after the shift ended; a report in whose way back has no time 1 day later ("Said pickup, no time set"), or no collector 1 day later ("Nobody to pick up yet"). At stop 6: the planned time passed a day ago and the signatures are not back; or the signatures have been out longer than the overdue days setting (the built still-out rule).

Undo of the time or of the collector, a runner's "I can't do it", or a report changed to "Not sure yet", moves the person back to stop 5. A run marked Done, a Got them, or a Retriever typed on Shifts moves them on to stop 7.

### 9.2 Runners and what they carry (moved groups)

These follow G6 and Dom's answers of 2026-12-05.

- **One link, more sections (Decision G16).** Every person has one personal link, and its sections follow what the person does: everyone who volunteers sees Your shifts and Your sheets (G14); a runner also sees What you're carrying, Your runs and Sheets to move near you (G11, G12); a Petition Keeper or organizer also sees Sheets coming to them, with "Got them from <name>". A runner with a shift of their own sees both, and sheets for that shift come from what they carry (giver kind `own`), which the stock line counts (G12). One key is filled: Done on the next run due. Each section opens with a banded heading (azurite wash, azurite edge) and space above it, so a long link reads as separate sections. Why: a runner is usually a volunteer too (Dom); two links for one person would split what they need to see.
- **Petition Keeper (Decision G17).** On screen, the member who takes sheets at a drop spot is the Petition Keeper ("Bring the 10 signed sheets to Dana, the Petition Keeper, by Fri Dec 11"). The data keeps the name `taker`. Why: Dom's name for the role.
- **Recommend someone else (Decision G18).** Each open run on a runner's link (Sheets to move near you) has "Recommend someone else" beside "I'll take it". It opens a pop-up: the group's runners, nearest first, or "Someone else" with a name, a phone if known, and a note. "Send to your organizer" asks nobody. It puts an Updates item up ("Alex recommends Morgan Fixture for Jordan's pickup") with "Make Morgan the runner" (fills the run's runner, as Choose who picks up or Choose who drops them off would) and "Call Morgan", or for a write-in "Add Sam as a person" and "Call Sam"; and on the Pipeline row it adds "Alex recommends Morgan", with Morgan listed first, marked "recommended by Alex", when the organizer chooses. A write-in is not a person until the organizer adds them. Why: the runner often knows who is free; the organizer still decides who is asked (Dom).
- **What you're carrying (Decision G11).** A runner's own link opens with what the record says they hold: blank sheets (handoffs to them less handoffs from them) and signed sheets, each as a sheet badge, the signed one with a graphite edge and where it came from ("10 signed sheets, from Reese, picked up Mon"). Signed sheets carry one line: "Bring the 10 signed sheets to Dana, the Petition Keeper, by <day>. Dana is at the campaign office. They count as back when Dana says they arrived." The day is the overdue days setting from the pickup. Who has sheets lists the runner as holder until the taker presses "Got them from Alex". Why: signatures in a runner's car are signatures in the field; nothing may treat them as back on the runner's word (P1).
- **Stock against runs (Decision G12).** Each run ahead shows the runner's blank sheets after the runs before it: "Needs 40. You have 60." in green, or "Needs 25. After Rowan's drop you have 20. Get 5 more at the office first." in limonite. The same count shows on the plan form's runner rows ("60 blank sheets"), and a runner short for the run reads "would need 5 more". Short is a note, not a refusal.
- **A count on Done, and choosing between counts (Decision G13).** Done on a pickup asks "How many signed sheets did you get?", prefilled with the volunteer's report. When it differs, the person page and Updates show both counts as badges ("6 sheets, Shay reported, 140 signatures"; "5 sheets, Alex picked up") with "Alex's 5 is right", "Shay's 6 is right" and "A different number". Until the organizer chooses, totals use the lower count. The chosen count is the one every total uses (sheets back, signatures in, stop 7); the other stays in the history with who chose and when, and Undo. This replaces C1's "the count the runner typed replaces the volunteer's". Choosing a count clears the Updates item and leaves one line on the person page: the chosen badge, "chosen by you <when>", the other count, and Undo. "A different number" asks "How many sheets came back?" and saves that count with `count_from` `other`. Only the sheet count is chosen; the signature count stays as the volunteer reported it.
- **The volunteer's side (Decision G14).** Once a runner is named for a delivery, the volunteer's own link shows "Your sheets for <day>": the runner's first name as a giver chip, the badge "40 sheets, Thu Dec 10 to 12 Sample St NE", the primary "I got them", and the link "They haven't come". "I got them" logs the Blank sheets delivered handoff and closes the run: the one who received saying so (P1). The runner's Done does the same when the volunteer never presses it. "They haven't come" shows from the run's date on. Pressing it moves no sheets (nobody received any): it sets the run's `flag` to `not_come`, puts a red Updates item up at once ("Rowan's 40 sheets haven't come. Alex was due Thu Dec 10.") with "Call Alex" and "Choose who drops them off" (the stop 3 pop-up, G15), shows the volunteer "Thanks, we told your organizer" with the link "They came after all", and shows the runner a line on that run. If the runner then presses Done, Updates shows both, as in G13. With no press from either side, the same red item comes the day after the run's date.
- **When plans change (Decision S11).** The runner's "I can't do it" clears the runner: the run goes back to "Sheets to move near you", a red Updates item says so, and the person goes back to stop 2 (a delivery) or 5 (a pickup). A booking cancelled after its delivery run is planned flags the run on Updates and on the runner's link ("Rowan cancelled. Keep the 40 sheets for another run."); a shift that moves flags it with the new day. Nothing is deleted. What a cancellation means for the workbook is open (Q17).
- **Where a runner covers.** Only their home part of town, as now (G6). There is no setting for other parts or days; the organizer asks (Dom).

## 10. The pipeline (its own phase; can be cut)

Built last. Cutting it leaves sections 5 to 9 whole: the tags, the panels, Updates and the collect list still carry every job.

### 10.1 The Pipeline page

A new page `/pipeline`, its own tab after Schedule, organizers only. It matches the Pipeline mockup as Dom settled it on 2026-12-05: seven stops, the shift and its report as one stop, the loop from 7 back to 2, and these names: 1 "Volunteer signed up", 2 "Volunteer assigned", 3 "Sheets assigned to volunteer", 4 "Volunteer committed and with sheets", 5 "After action: Volunteer signature collection report", 6 "Sheet return planned", 7 "Signatures collected by campaign". Stop 3 is where campaign members have been assigned to get the sheets to the volunteer (10.2 rule 2); it stays apart from stop 4, the volunteer's own yes to the shift (Dom). The word for sheets is "assigned" throughout: in that rule, the stop 2 tag "No sheets assigned", and the organizer's key "Sheets are assigned".

- A first line that explains the page, with no numbers (the stops carry the counts): "The Pipeline follows each volunteer from sign-up until the campaign has their signatures. Each stop below is one step on that way. Open a stop to see who is waiting there and do the one job that moves them on. Red means someone has waited too long." (Dom) Two keys at the top right: "This week" and "Everyone" (whether stop 1 holds only sign-ups from the last 30 days, or all never placed).
- **The line:** seven stops on one track, in a well. Each stop is a dropdown, a `<details>` whose `<summary>` is a raised metal key (change 38) holding its disc, its name, its count, "Next: <the next step>", and in red, with a red dot, how many waited too long. The seven share one `name`, so one is open at a time, with no script (Dom, 2026-12-05, from the mockup). Open, a stop shows:
  - the people count ("9 people");
  - the sheets at that stop: **Decision G2.** Each stop names its own paper, as the mockup does: stop 1, none out yet and how many said they print their own; stop 2, about how many are needed for their shifts; stop 3, how many are assigned and how many already in hand; stop 4, how many are out with volunteers; stop 5, how many are still in the field and the signatures reported so far; stop 6, how many sheets are to collect, by way back ("3 pickups, 1 drop at the office"); stop 7, the sheets back and the signatures in. Why: at each stop the paper that matters is a different thing, and naming which one keeps "sheets" from meaning blank paper at one stop and signatures at the next;
  - what to fix: **Decision G7 (Dom, 2026-12-05).** When anyone at the stop lacks a fact the next step needs, a limonite line under the sheets line counts them and says what is missing ("To fix before you call: 3 records. 2 have no phone or email. 1 has no part of town."), with a link "Show the <n>" to the stop list filtered to them; each such person in the three longest waits carries a limonite tag ("No phone or email"). What counts, by stop: stop 1, no phone or email, or no part of town; stop 2, the S2 gates (no address to deliver to, no phone or email, synced and no Setup form on file); stop 6, a pickup with no address. Other stops show no line, and a stop with nothing missing shows none. Limonite, not red: a gap is the organizer's to fix, not a wait gone too long, and red stays for late. Why: the organizer finds the gap before the call or the drop-off stalls on it;
  - the three longest waits, each a name, the shift or report (its day and place, "Sat Dec 12 · Fixture Park"; a place name too long for the line ends in an ellipsis, with the full name as its title and in the stop list), and how long, the late ones in red with "late" in words (never color alone);
  - "and <n> more" when there are more;
  - one key, "Open stop <n>: all <count> people", to `?stop=<n>`, which lists the whole stop below the track; on the stop already listed it reads "See all <count> below".

  The stop listed below the track is pressed in (`aria-current`) and its dropdown starts open. On a phone the track stacks into a list of the same dropdowns. Under the track, a dashed loop from 7 back to 2: "From 7, back to 2: 5 people to book again. Someone who books again starts over at Volunteer assigned."
- **The open stop** (`?stop=2`, default the stop with the most waiting too long, else 2): after its disc, "Volunteer assigned: 9 people have a spot and no sheets assigned yet", then "Shifts at a priority place (★) first, then the soonest shift. What each person told us is in color. One key moves them to Sheets assigned to volunteer." One row per person: the name (link to the person page), the shift, what they told us as a colored tag with its detail, where and when they told us (stop 2: "Rowan chose "Please drop some off" when signing up, Mon Dec 7", "on their own link" when changed later, or "on the phone with Dana" when an organizer entered it, from `answered_by` and `answered_at`, 5.1), how long they have been here (red when too long), and one key. Show 6, then "Show <n> more". **Decision G3 (Dom, 2026-12-05).** Rows are in this order: shifts at a place the week's priorities mark (the ★ the Week page and Call list use) first, then the soonest shift. Why: a priority place is where sheets matter most that week.
- **The giver (Decision G9, Dom, 2026-12-05).** Wherever a stop names who moves the paper (stop 3 and stop 6, in the dropdown and in the list), the giver shows as a chip: a graphite disc (`--section-800`, white initials) for whoever delivers or holds the paper, so they read apart from link blue and from the state colors: round for a person (a runner; the organizer, dashed and light), square for a place (a drop spot or partner group), and a dashed red "?" disc with "No runner yet" in red when nobody is named. The name in bold, then what they are in small words ("runner, NE", "partner group, front desk", "you, at the shift"). Stop 3's list adds the three steps as a bar under the giver: Assigned (named), On the way (the runner said yes, or the spot has them set aside), In hand (the handoff is on the record). A volunteer with their own sheets on the record has no giver chip and no steps: the green tag "Has their own sheets", the green-edged badge "20 blank sheets, on the record", and "Nobody needs to bring them" (Dom). Why: "who is bringing them" is the whole point of stop 3, and it must read at a glance, not as a line of grey text; and a person who brings their own is not someone being brought anything.
- **Keys in the dropdown (Decision G10, Dom, 2026-12-05).** A row in a dropdown whose next move is to name who moves the paper carries that key under it: "Choose who drops them off" (stop 2, a drop-off), "Choose who picks up" (stop 5, a report that said pickup with nobody named; stop 6, a pickup with no runner). The key opens the plan form (the one "Plan the drop-off" uses, with "Pick up from" for a pickup) with the runner map, the partner groups and drop spots, and the members. Naming a giver with a day gives the way back its time, so a stop 5 row moves to 6. Other rows keep no key in the dropdown; the stop list below has them. Why: assigning someone is the job at these rows, and it should not take a trip down the page.
- **Jobs open over the page (Decision G15, Dom, 2026-12-05).** The keys that start a job (Plan the drop-off, Choose who drops them off, Choose who picks up, Choose who receives them, Choose who hands <first> the sheets, Yes, <first> has <n> and A different number, Enter <first>'s report, Add the time, Write <first>'s check-in or the report ask, Send <first> the Setup form, Delivered, <first> has them, the two count choices) open that job's page in a pop-up over the Pipeline: a modal `<dialog>` with the job's own title, a Close key, Escape and the backdrop to close, focus kept inside, and full screen on a phone. Built with SvelteKit shallow routing: each key stays a real link to the job's page with `?from=pipeline&stop=<n>`; with script, the page's data loads into the dialog and the address changes, so Back closes it. Save closes it, refreshes the Pipeline's data, and shows the "moved to" line (proposal 5) as a toast. Without script the link opens the page as now, and its save returns to `/pipeline?stop=<n>` at that row. Keys that go somewhere to look (a name, "Open stop <n>", "See the day", "Go to <n>") stay plain links. Why: the organizer works down a list; a full page away and back loses their place.
- **A closing line:** "When a row is done, that person moves to 3 Sheets assigned to volunteer. 14 people are there, waiting for the check-in two days before their shift." with the key "Go to 3, Sheets assigned to volunteer".

| Stop | Who is here | Next | Waited too long (red) | Rows: tag and key |
|---|---|---|---|---|
| 1 Volunteer signed up | Not booked on any shift ahead and never booked, or New with no logged contact. | Give them a spot | Not called in 3 days (New, no contact line, 3+ days since sign-up). | Tag: "Setup form not on file" (synced, red) or what they said they can do. Key: "Send <first> the Setup form" (synced, writes the message with the group's Setup form link) or "Find <first> a spot" (`/book?person=`). |
| 2 Volunteer assigned | A shift ahead with no giver named for its sheets (5.4, G8). | Assign someone to give them sheets | Shift within 3 days and no sheets assigned. | Tags and keys from 5.4: Plan the drop-off · Yes, Avery has 20 · Choose who hands Jules the sheets · Ask Robin about sheets · Send Sky the Setup form · Yes, Quinn prints their own. |
| 3 Sheets assigned to volunteer | A shift ahead with a giver named (G8), and not both in hand and confirmed. | Volunteers have sheets, last check-in confirmation before they are fully committed | A handoff whose day passed a day ago and is not marked delivered. | The giver (G9), the sheet badge with the day ("30 sheets, drop Tue Dec 8"), and the three steps Assigned, On the way, In hand. Key: "Delivered" or "<first> has them" (logs the Blank sheets delivered handoff), "Ask <giver> about it" when late (writes the runner a text), "Handed over" for a member at the shift, or, once in hand, "Write <first>'s check-in". |
| 4 Volunteer committed and with sheets | Confirmed for the next shift ahead, with sheets assigned (D4's two conditions). | They're going to the shift; we need their after-shift report and a person assigned to pick their sheets up | None. | Tag: the sheet line. Key: "See the day" (`/schedule?day=`). |
| 5 After action: Volunteer signature collection report | From the start of a shift until the report is in and its way back names a collector (9.1, S10). | We need to have a final confirmation of how the sheets are coming back to the campaign | No report 2 days after the shift ended; no time, or nobody to collect, 1 day after the report. | Tag: "Ask sent Sunday", "Not asked yet", or the way back and what it lacks ("Said pickup, no time set", "Nobody to pick up yet", the red "?" chip, G9). Key: "Write the report ask" (Messages, that report message), "Enter <first>'s report", "Add the time", "Choose who picks up" or "Choose who receives them" (G10). |
| 6 Sheet return planned | A report in, signatures not back (With circulator above zero, no Retriever), and a collector named with a time: a pickup run with a runner, a drop-off with a taker, or a handover to a member (9.1, S10). | Confirm our sheet collectors received the sheets, and they are coming back to the campaign now | The planned time passed a day ago and the signatures are not back; or out longer than the overdue days setting. | Tag: the plan, in words that say whose time it is ("Alex picks up Wed Dec 9", "Lane drops at the office by Thu Dec 10"), with the collector as a giver chip (G9). Key: "Got them" (moved; the runner's Done does the same), or the words to type (synced). |
| 7 Signatures collected by campaign | The last shift's signatures are back (or none were collected), and no shift ahead. | Book them again | None. | Tag: "Worth going back: Yes" and the last count. Key: "Find <first> a spot". |

A person is at one stop at a time. With the petition off the line has five stops: Volunteer signed up, Volunteer assigned (next: check in), Volunteer committed, After action report (next: their report), Report in (next: book them again); the discs are numbered by position, and the loop runs from 5 back to 2. **Decision S8.** With no petition stops 3 and 6 drop, stop 5 is named "After action report", and stop 7 becomes "Report in". Why: there are no sheets to assign, return or collect, so "signature collection" and "Signatures collected by campaign" would name nothing, and the people to book again still need a stop to wait at (Q16).

### 10.2 Which stop a person is at

Worked out by `stopOf` from the person's bookings, sheet plans, reports, handoffs and runs (P4):

1. **An unfinished last shift comes first.** If a shift the person held started in the last 14 days and its report is not finished: stop 5. If its report is in and its signatures are not back: stop 5 while the way back has no time, stop 6 once it has one (9.1). Why first: signatures in the field are the risk the whole pipeline exists for.
2. **Otherwise, the next shift ahead decides:** no giver named → 2; a giver named, and the sheets not in hand or the shift not confirmed → 3; sheets in hand and confirmed → 4. Sheets are checked first, so a person confirmed with no giver stays at 2: stop 4's name, "Volunteer committed and with sheets", holds both of D4's conditions ("committed" is the Shifts Status Confirmed, "with sheets" is in hand). A giver is named by a run planned with a runner and a date, or by `sheet_plan.giver_kind` set with `assigned_at` (G8). In hand means the record shows sheets out to them (a handoff), or the giver is `own` and the organizer pressed the key that confirms it. "Prints their own" and "Has sheets" without a record wait at 2 for the organizer's key.
3. **Otherwise:** a shift in the last 14 days → 7 (its signatures are back, or there were none to bring back). Never booked, or New with no contact → 1.
4. Everyone else is off the line (an old volunteer with nothing recent). People lists them as now, with no disc.

**What waits** in a person whose stop is 5 or 6 but whose next shift needs sheets: stop 2's list ends with a fold, "Also needing sheets for a later shift: <n>", listing them with the same keys. They are counted once, at their stop.

**Time at a stop** comes from the record that put them there: the plan's `answered_at` or the booking's first history line (2), the shift's start (5), the moment the way back got its time (6: the report's save that added the time or the name, or the pickup run's planning history line), the Retriever or Done (7). The one stored confirmation is `sheet_plan.assigned_at`, because "Prints their own" and "Has sheets" have no other record that the organizer is satisfied. **No stage column is stored** (P4).

### 10.3 The same marker on the screens already used

No page is rebuilt. Each gets the disc, and the job screens get one closing line.

- **The stop disc** (`StopDisc`): a numbered circle in `--accent-fill` with `--accent-on-fill`, beside the name on People rows, the person page, schedule person rows, the Pipeline and Updates rows. Its accessible name is "Stop 2, Volunteer assigned". It is one meaning only (where on the line); state stays in the tag's color and words. **Decision G1.** One color for every disc, not a color per stop. Why: the app's colors already mean one thing each (green ready, amber ask, red act now, grey done); seven more colors would break that.
- **People list:** the disc beside the name, then the tag of what they told us, and the stop's one key as a row key ("Needs a drop-off · Plan it"), in the person's row.
- **Person page:** under the name, a seven-bar progress strip (done bars filled, the current bar taller; five bars with the petition off) and "2 Volunteer assigned. Next: assign someone to give them sheets." with the link "See the pipeline".
- **Schedule day:** the sheet tag after the status word: "Rowan Example · Tentative · No sheets assigned".
- **After any job:** the flash note names the move: "Saved. Rowan moved to 3 Sheets assigned to volunteer. Next stop: 14 waiting for a check-in." with the key "Go to 3". When the person did not move: "Saved. Rowan is still at 2 Volunteer assigned: no runner yet." The flash type gains an optional `next` (stop, words, link); Undo stays.
- **Job screens end with "Next in the pipeline":** Messages (after the check-ins: "Next: 6 people out today"), Who has sheets, `/after`, Who to call: one quiet line naming the next stop and its count, with a link.
- **The Today panel:** one quiet line at its foot, "11 people have waited too long somewhere on the line." with the link "Open the pipeline". Nothing else on the panel changes. With nobody late the line reads "Everyone on the line is on time. Open the pipeline".

### 10.4 Modes on the Pipeline

| | Mirror | Synced | Moved |
|---|---|---|---|
| Counts and rows | From the read records; no plans or reports exist, so stop 2 rows read "No answer yet" and stop 5 rows "Not asked yet". | All. | All. |
| Keys | None. Each row ends "Change it in the workbook." | Answer keys and app-only confirmations (Sheets are assigned, Sheets are ready, Ask, Write the check-in, Enter the report). Keys that are workbook edits (Log sheets, Plan the drop-off, Plan the pickup, Got them) are replaced by the words to type. | All. |

## 11. Data

All new tables are the app's own (`own()`: `id`, `org_id`), so a read never touches them. Every query goes through `forOrg`. One migration, generated by `npm run db:generate`, numbered after the screen review's.

**`sheet_plan`**, one per booking.

| Column | Type | Note |
|---|---|---|
| `booking_key` | text, not null | Unique with `org_id`. |
| `person_key`, `shift_key` | text, not null | |
| `has` | text enum `have`, `print`, `pickup`, `dropoff`, `unsure` | |
| `sheets` | integer | The guess; null when skipped. |
| `deliver_to` | text | Drop-off address. |
| `pickup_at` | text | For `pickup`: the chosen drop spot, else null. |
| `return_how` | text enum `pickup`, `dropoff`, `handover`, `later` | Null when skipped. |
| `return_where` | text | Address or drop spot. |
| `answered_at` | timestamp, not null | |
| `answered_by` | text, not null | `volunteer:<person key>` or the member's email. |
| `assigned_at` | timestamp | When a giver was named (G8). |
| `giver_kind` | text enum `runner`, `spot`, `member`, `own` | Null until named. `runner` comes from a planned run. |
| `giver` | text | The person key (runner), the drop spot, or the member's email; null for `own`. |
| `assigned_by` | text | |

**`shift_report`**, one per booking.

| Column | Type | Note |
|---|---|---|
| `booking_key` | text, not null | Unique with `org_id`. |
| `person_key`, `shift_key` | text, not null | |
| `went` | text enum `yes`, `no`, not null | The first step makes the row. |
| `signatures` | integer | Null: not said. 0: none. |
| `busy` | text enum `busy`, `some`, `quiet` | |
| `go_back` | text enum `yes`, `maybe`, `no` | |
| `note` | text | Up to 500 characters. |
| `return_how` | text enum `pickup`, `dropoff`, `handover`, `keep`, `none`, `unsure` | `keep`: keeps blank sheets for the next shift. `none`: holds nothing. |
| `return_where` | text | Address, drop spot, or the name given. |
| `return_when` | text | As typed. |
| `places` | text | Places worth petitioning. Up to 500 characters. |
| `started_at`, `finished_at` | timestamp | `finished_at` on reaching R5. |
| `answered_by` | text, not null | |

**`sheet_run`** gains `taken` (integer: the count the runner typed on Done, G13) and `flag` (text: "cancelled" or "moved:<date>", S11, or "not_come", G14). **`run_suggestion`** (new, carries `org_id`): `id`, `run_id`, `by` (person key), `person_key` (nullable: a runner in the group), `name` and `phone` (a write-in), `note`, `created_at`, `closed_at` (set when the organizer makes someone the runner, adds the write-in, or presses Not now) (G18). **`shift_report`** gains `count_final` (integer) and `count_from` (text enum `report`, `run`, `other`), set when the organizer chooses (G13).

**`org`** gains `drop_spots` (jsonb, a list of up to 5 `{ name, taker }`, default empty; `taker` is the member who takes sheets there, or null, S10) and `print_own` (boolean, default false).

**Shifts tab:** no new columns (W1 superseded by W3). **Sheet log tab:** no new columns; the writer locates the existing headers from the last good read. **`sheet_plan`** gains `sheet_log_id` (text, the stack's row ID once one is taken, W3), `collector` (text, who picks up or takes the sheets, S10) and `collect_on` (text date). **`sheet_log_open`** (new, carries `org_id`): `sheet_id`, `row`; the pre-stamped Sheet log rows with an ID and nothing else typed, replaced on each good synced read. **`sheet_run.runner`** becomes nullable, so a run can wait for a runner (S10, S11). Each Sheet log write is a `sheet_write` row like a Shifts write, holding the values written, which are the app's last values for those cells.

**Keys move with their booking.** When "Put me back" makes a new booking for the same person and shift, the plan is copied to it. A booking whose key changes (`fillOpenRow` re-keys a cleared booking) leaves its plan and report behind; neither applies to a cleared booking.

History: every save is `insertTracked` or `updateTracked`, so it has a history line and Undo for the organizer. A volunteer's save writes the line "Finley reported 34 signatures from Sample Farmers Market." with `by` `volunteer:<key>`. No cell value is logged anywhere; the outbox's `about` stays in the database.

## 12. Changes to the two-way sync spec

| There | Now | Why |
|---|---|---|
| D6: "The same reply link carries the after-event report: went or not, about how many signatures, pickup or drop-off." | The report is on the person's own link, at `/report` (R1), and adds what it was like, worth going back, the way back with when, and places worth petitioning. | The own link already proves who they are and is in every message. |
| D14: "Outcomes are written to the workbook: Status, the signatures the volunteer reported, and the pickup or drop-off answer." | The reported count goes to With circulator on the booking's own Shifts row (W2). The sheets and return answers go to the optional "Sheets plan" and "Return plan" columns only when the workbook has them (W1). Attendance stays in the app. | With circulator is where Home counts signatures still out. No column the workbook has today is the app's to own for a free-text answer, and the Sheet log is Dennis's record of paper actually moving. |
| Section 6, Sheets row: "written to Sheet log when handed off". | The app writes the Sheet log row for each stack from the plan on, and its "on" dates only on a receipt; Dennis's typed values win (W3). | The Sheet log already holds a stack's whole life; keeping it complete costs no new column. |
| Section 7: the home view lists. | The lists are the Pipeline page (10), plus the Updates groups (8.4). The Today panel stays as built. | Dom, 2026-12-05. |
| D4 | Unchanged. The app shows "Sheets assigned to volunteer" separately from Confirmed. | |
| D12 | Unchanged, and enforced on planning a delivery too (S2). | |

## 13. Edge cases

| Case | What happens |
|---|---|
| **No answer** to the sheets question | Tag "No sheets assigned", amber; red "Shift soon, no sheets" within 3 days; stop 2 late; the reminder carries the question; Updates `sheets-none`. The shift goes ahead: nothing blocks the booking. |
| **No report** | Stop 5; the "How did it go?" message is offered for 3 days; at 2 days stop 5 is late and Updates `report-missing` offers "Enter Robin's report". After 14 days the own link stops asking. Signatures unknown: With circulator is not touched. |
| **Wrong count** | The volunteer changes it until the signatures are back; each change rewrites With circulator (expecting the app's last value) and the history keeps each. The runner's count at pickup replaces it (C1). The organizer can correct it on `/after` (moved) or the person page (synced and moved). |
| **Went but got none** | R2's "I got none" saves 0. With circulator is written 0 (Dennis sees the report came in); nothing is added to the collect list. R4 asks whether they still have the blank sheets; "keep" leaves the sheets out on the record and preselects "Has sheets" on the next booking. Stop 7 once the report is in. |
| **Didn't go** | Attendance no-show (app only). No count, no write. R4 asks about sheets held. R5 offers another shift. Stop 7, with "Didn't go" as its tag. Blank sheets to give back are custody, shown on Who has sheets, not a pipeline stop. |
| **Pickup address missing** | On S2 and R4 the address field under the pickup or drop-off row is required; the volunteer can pick another way. A plan saved by an organizer without one shows red "No address" and planning the run refuses (S2). |
| **Sheets already held** | Record shows sheets out: S1 says "Our record says you have 10 sheets." and the person's sheets are assigned at once. Record shows none: the claim is shown, never logged (P1); "Log 20 sheets with Avery" (moved) or the Sheet log words (synced). |
| **Says has sheets, but the record shows more than they say** | Both shown on the person page: "Avery says about 20. The record shows 40 out since November 28." No item; the next pickup settles it. |
| **A group of several at one event** | Each volunteer reports their own count, so the total is right however the paper moved. "I already gave them to someone: Casey" groups the collect rows under Casey (9). One pickup covers them; Got them from Casey (moved) moves every grouped count. A group that takes sheets as one (the 80 sheets case) is given them only through one named person on People with an address and a phone (S2); the plus-one field covers helpers who take no spot. |
| **Several spots booked at once** | One sheets answer for all, saved per booking. One drop-off covers every shift until the sheets are back. |
| **Volunteer cancels after answering** | The plan stays with the cancelled booking. "Put me back" copies it to the new booking. A `sheet_request` made from it (moved) stays on the waiting list until the organizer takes it off; Updates says "Rowan cancelled. A drop-off is still waiting." |
| **The fallback booking** (synced, no link) | No sheets question (S1). The organizer asks when checking the booking. |
| **A synced row with no ID** | Nothing is queued; the collect row shows "Type 34 in With circulator on Finley's Shifts row." |
| **Dennis typed a different count** | No write (W2); Updates `count-differs`. The workbook's number is the one Home and the app count. |
| **Retriever already typed** | The report saves in the app; no write; the own link shows "Picked up. Thank you." |
| **Petition off** | No sheets screens, no tags, no R2 or R4 (the report is went, the place, places worth petitioning, and the next shift). The pipeline has five stops. |
| **A shift with no end time** | Start-only shifts end an hour after the start (`shiftEnd`), as everywhere. |

## 14. Open questions

| # | Question | For | What the design does until answered |
|---|---|---|---|
| Q1 | Is a missing return plan a hard stop for handing out sheets, or an amber warning? | Lea and Dennis | Amber, not blocking (S2), with a default return plan filled in for every answer except "decide after". |
| Q2 | May volunteers print their own sheets? If so, how are printed sheets counted and turned in? | Lea | Off by default; a switch in Settings. A printed stack is counted by the volunteer's guess and the report. |
| Q3 | Where can volunteers drop signed sheets? (the office front desk, a staffer's home, a drop box) | Lea and Dennis | Up to 5 typed in Settings; with none, the option reads "I'll drop them off" and the volunteer types where. |
| Q4 | Closed (Dom, 2026-12-05): no new Shifts columns; the Sheet log is written instead (W3). | | |
| Q5 | Should a volunteer's reported count go into With circulator in the workbook at once, or wait for Dennis? | Dennis and Dom | At once, never over a typed number (W2). |
| Q6 | Is the Shifts "Signatures" column typed or a formula, and should the report write it too? | Dennis | Not written. |
| Q7 | Should "didn't go" write anything on Shifts (a Status word, or a note)? | Dennis | Nothing; attendance stays in the app as it does today. |
| Q8 | The late rules: not called in 3 days, shift within 3 days with no sheets, no report after 2 days, a way back with no time after 1 day (stop 5), a pickup with no runner after 1 day and a planned return not done a day after its time (stop 6). Right numbers? | Lea | As written; each is a named constant in one module. |
| Q9 | Does the report reach the volunteer by the organizer's message alone, or should the reminder already say "After the shift, tell us how it went"? | Lea | The message alone (one ask, at the right time). |
| Q10 | A stored stage was considered and rejected (P4). Confirm. | Dom | Derived. |
| Q11 | The one restructure: Who has sheets reordered into before, after and expected sections above the holders (8.3). Confirm. | Dom | Built as proposed. |
| Q12 | Should "What volunteers said" on a place (busy, worth going back) feed the Priorities or the open spots ranking? | Dom and Lea | Shown on the place only. |
| Q13 | Stop 1 under "This week": sign-ups from the last 30 days. Right window? | Lea | 30 days; "Everyone" shows all never placed. |
| Q14 | Does a handover to a named person count as a planned return (stop 6) at once, or only once an organizer has spoken to that person? | Lea | At once (S7). |
| Q15 | For a pickup, is the volunteer's "good time" enough as the time, or must the organizer set one when planning the run? | Lea and Dennis | Moved: the run's date. Synced: the volunteer's time (9.1). |
| Q16 | With the petition off, is "Report in" the right name for the last stop, where people wait to be booked again? | Dom | "Report in" (S8). |
| Q17 | When a volunteer cancels a shift whose sheets are planned or already out, what happens to the run, the sheets, and the workbook's rows (Shifts, Sheet log)? | Dom, Lea and Dennis | Open. S11 only flags the run and keeps every record; what to write to the workbook needs more thought (Dom, 2026-12-05). |
| Q18 | Which Sheet log columns are green? Dom: Dennis types in every green one. The design assumes every column W3 writes is green and protects each the same way. | Dennis | Every W3 column treated as typed by Dennis. |
| Q19 | Should the app add a Sheet log row when no pre-stamped open row is left, or hold the write until Dom stamps more? | Dom | Adds one at the foot (W3). |

## 15. Decisions in this document

| # | Decision | Section |
|---|---|---|
| P1 | Custody is recorded by the one who receives; a volunteer's answer is an expectation. | 4 |
| P2 | Every answer has a default; required only: a choice per screen, and an address for a drop-off or pickup. | 4 |
| P3 | The return plan is filled in from how the sheets reached them. | 4 |
| P4 | A person's stop is derived, never stored; `assigned_at` is the one stored confirmation. | 4, 10.2 |
| S1 | No sheets question on the synced fallback. | 5.1 |
| S2 | Lea's record (count, address, contact, Setup form) gates planning a delivery; a missing return plan is amber. | 5.4 |
| W1 | Superseded by W3. Optional "Sheets plan" and "Return plan" Shifts columns. | 5.5 |
| W2 | The reported count goes to With circulator on the booking's own row; never over a typed number, never once Retriever, In field hands or Validated is filled. | 6.3 |
| W3 | The app keeps the Sheet log complete: each stack's planned columns from the plan, its "on" dates only on a receipt, on a row found by its hidden ID, never over what Dennis typed (Dom). | 5.5 |
| R1 | The report is on the own link, not a new token. | 6.1 |
| R2 | A finished report marks the after-record done. | 6.3 |
| C1 | In a moved group, receipt moves the count to In field hands and fills the Retriever. | 9 |
| G1 | One color for every stop disc; state stays in the tag. | 10.3 |
| G2 | Each stop dropdown names its own paper, as the mockup does: sheets needed, assigned, out, in the field, to collect, back. | 10.1 |
| G3 | The open stop lists shifts at a priority place first, then the soonest shift (Dom). | 10.1 |
| G4 | Where a person needs sheets (stop 2), the count shows as a sheet badge: a small stack of paper, the number large, what the number is and who moves the paper, in words ("40 sheets needed, we drop them off"; never "to drop off", which reads as sheets the volunteer already holds), with one quiet colored edge (azurite to arrange, limonite for a count the volunteer gave that nobody has put on the record). Red stays for late only (Dom). | 10.1 |
| G5 | "Plan the drop-off" and "Plan the pickup" open the plan form with "Who goes?" as a small map of the four parts of town (the volunteer's part shaded, each runner a dot) above the runners, nearest first: same part, then next part over, then across town. Each runner row shows their part of town, blank sheets in hand and runs this week. Runners are the people marked "Can deliver and pick up petition sheets"; their part is People's home quadrant (Dom). | 10.1 |
| G6 | A runner's own link (a person marked "Can deliver and pick up petition sheets") shows "Your runs" and "Sheets to move near you": runs ahead with no runner, their part of town first, each with "I'll take it". The list shows the street and part of town, never the house number, until they take it. Taking one is first come, shown on Updates with Undo. The runner message carries this link. Moved groups only (Dom). Plan Task 12a. | 9 |
| G7 | Each stop's dropdown names the records missing what its next step needs (stop 1: phone or email, part of town; stop 2: the S2 gates; stop 6: pickup address), in limonite with "Show the <n>", and tags those people in its three longest waits (Dom). | 10.1 |
| G8 | Stop 3 means a giver is named: a runner, a drop spot (the office or a partner group), a member at the shift, or their own sheets. Every key from 2 to 3 names one; stop 4 needs the sheets in hand as well as confirmed (Dom). | 5.4, 10.2, 11 |
| G9 | The giver shows as a chip with a graphite disc (round for a person, square for a place, dashed red "?" for nobody) on stops 3 and 6; stop 3's list adds Assigned, On the way, In hand. Their own sheets show as a green tag and badge, with no chip (Dom). | 10.1 |
| G10 | A dropdown row that needs a giver named carries its key: "Choose who drops them off" (2), "Choose who picks up" (5 and 6), opening the plan form with runners, partner groups, drop spots and members (Dom). | 10.1 |
| S10 | Stop 6 needs a named collector: a runner on a pickup run, the drop spot's taker or a named member for a drop-off, or a member for a handover. The volunteer's place and time alone stay at stop 5 (Dom). | 9.1, 10.1, 11 |
| G11 | A runner's own link shows what they carry, blank and signed; signed sheets stay with the runner on the record until the taker's "Got them from <runner>" (Dom). | 9.2 |
| G12 | Each run shows the runner's blank stock after the runs before it, and a shortfall in limonite: "Get 5 more at the office first" (Dom). | 9.2 |
| G13 | Done on a pickup asks for a count; when it differs from the report the organizer picks which is right, and totals use the choice (the lower count until then) (Dom). | 9.2, 9 |
| G14 | The volunteer's own link shows who brings their sheets and when, with "I got them" (logs the handoff, closes the run) and "They haven't come" (a red Updates item at once, no sheets moved) (Dom). | 9.2 |
| G15 | Job keys on the Pipeline open the job in a pop-up over it (shallow routing, a modal dialog, Back closes); without script they open the page and return to the row (Dom). | 10.1 |
| G16 | One personal link per person; its sections follow what the person does (volunteer, runner, Petition Keeper or organizer) (Dom). | 9.2 |
| G17 | On screen the drop spot's taker is the Petition Keeper (Dom). | 9.2 |
| G18 | "Recommend someone else" on an open run: a runner names another runner or writes someone in; it reaches Updates and the Pipeline, and only the organizer asks or books (Dom). | 9.2 |
| S11 | "I can't do it" puts the run back in the open list and the person back a stop; a cancelled or moved shift flags its run; nothing is deleted; the workbook side is Q17 (Dom). | 9.2 |
| S7 | A handover to a member moves to stop 6 at once; to anyone else it waits for a collector. | 9.1 |
| S9 | Superseded by S10. | 9.1 |
| S8 | With the petition off: five stops, stops 3 and 6 drop, the last is "Report in". | 10.1 |
| N1 | The volunteer sees "Your signature collection report"; the organizer sees the stop's full name. | 6 |
| - | Who has sheets is reordered into pipeline order (the one restructure). | 8.3 |
| - | The Today panel gets one line and nothing else. | 10.3 |
