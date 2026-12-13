# Sheets at sign-up, the after-event report, and the pipeline: design

Status: built 2026-12-05. Proposed the same day, for Dom's review. Plan: `docs/superpowers/plans/2026-12-05-sheets-at-sign-up-and-after-event-report.md`.
Builds on: `2026-12-04-two-way-sync-and-self-scheduler-design.md` (D4, D6, D12, D13, D14, sections 6 and 7), `2026-12-04-home-tab-parity-design.md` (the Today board, still-out signatures, the stage board), and the screen review spec `2026-12-04-screen-review-changes-design.md`, merged as #27 (the `answerer` guard, Updates groups, the own link's several-spots form, the Today bands, change 38's raised keys, change 39's turned-off links, Task 12's "What happens next"). Where this document and the two-way sync spec disagree, this one wins; each change is named in section 12.
Sources: Lea's email of Dec 3 (the 7-step volunteer pipeline); the calls of Dec 2 and Dec 3 with Lea and Dennis; Dom's direction of Dec 5 (a Pipeline page of its own, light touches on Today, cues across the site); the Pipeline mockup, which will be committed at docs/superpowers/mockups/2026-12-05-pipeline/s/proposed-pipeline.html.

Mockup authority (Dom, 2026-12-06): the Pipeline mockup decides layout and clicks; this document decides rules and words. Where they disagree, ask Dom. See `docs/mockup-parity.md`.

Every name, address and count in this document is made up.

Each choice made here without a ruling from Dom, Lea or Dennis is marked **Decision** with its reason, so it can be overturned. The questions that need their answer are in section 14.

Two red team reviews of 2026-12-05 (a walk of one volunteer and one runner through every stop in each mode, and a review of the two-way sync and the rest of the app) were ruled on the same day. Their rulings are rolled into the sections they concern, and their decisions are listed in section 15 (W4 to W14, S12 to S18, R3 to R7, C2 to C5, G19 to G25). This document is the one authority; where an earlier line and a ruling disagreed, the line was replaced.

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
| 6 Signatures come back | Runs and handoffs (moved); still-out signatures (With circulator, no Retriever); the stage board. | The report's return plan becomes a pickup to plan, a drop-off to expect, or a person to ask. The campaign's receipt (an organizer's or the Petition Keeper's "Got them") moves the count from With circulator to In field hands, so custody and tally agree; a runner's pickup holds them "with Alex" until then (section 9). The Pipeline's stop 5 holds a person from the shift until the report is in and its way back has a time; stop 6 holds a return that is planned and not yet done. |
| 7 Schedule another shift | Open spots on the own link. | The report's thank-you page offers the next shift, the same place first when they said it was worth going back. The Pipeline's stop 7 lists who to book again. |

## 4. Principles

**Decision P1. Custody is recorded by the one who receives.** A volunteer's answer creates an expectation ("Finley will drop 34 signatures at the office front desk"), never a handoff. The handoff is written when an organizer or runner confirms it: the runner's Done on a pickup, or an organizer's "Got them". Why: the 80 sheets were lost to records nobody confirmed. A claim and a receipt must not look the same.

**Decision P2. Every answer has a default, and only what the pipeline cannot move without is required.** Required: one choice on each question screen, and an address when the volunteer asks for a drop-off or a pickup. Everything else can be skipped, and a count is always "a guess is fine". Why: volunteers are not technical, and Dennis is right that a demanded commitment loses people.

**Decision P3. The return plan is filled in for the volunteer from how the sheets reached them.** Sheets dropped at an address are picked up from the same address; sheets picked up from the organizer go back where they came from; sheets already held default to a pickup from the address on People. The volunteer sees the default as the selected answer and can change it, now or after the shift. Why: this is how Lea's rule (always a return plan on record) and Dennis's worry (no up-front commitment) are both met. The default is a plan on record; it asks nothing.

**Decision P4. A person's stop on the line is worked out from records already kept, never stored as a stage.** Section 10.2 gives the rule. The only new stored facts are answers (the sheets plan, the report) and one organizer confirmation (`assigned_at`). Why: a stored stage drifts from the records the moment someone edits the workbook or Undoes a save, and every stop here can be read from bookings, plans, reports, handoffs and runs.

## 5. Sheets at sign-up (step 2)

### 5.1 When it is asked

- On the own link (`/v/<token>`), right after a successful `take` of one or more spots, when the group has the petition on. The redirect goes to the sheets screen for the bookings just made, not back to the list. The thank-you line for the booking is the screen's first line.
- On the own link at any time: each shift on "Your shifts" shows its sheet tag and a row key "Change" (or "Do you have sheets for this shift?" when there is no answer; Dom, 2026-12-06), which opens the same screens for that booking.
- On the moved group's sign-up page (`/join/<slug>`): one optional fieldset under "Pick spots", "Petition sheets (if you picked a spot)", with the same four choices and, under "Please drop some off", the address field. The sign-up page has no link session yet, so it asks in the form itself. Its answer applies to every spot picked. Task 12's "What happens next" step about sheets is worded from the answer (5.6). **Decision S18. On the sign-up page a drop-off address is accepted only for a new person.** When the page matches an existing person by email or phone, the address field is not offered and the drop-off line reads "Your organizer will confirm where to bring them." Why: the same as S1; anyone who knows Avery's email could otherwise send 40 sheets to an address they typed.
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
- I'll pick some up: "**About how many sheets do you need?**" A number field. Then: "Your organizer will call you about where and when to pick them up." (Dec 7: arranged by phone.) When the group has drop spots (11.1), the volunteer may choose one as the place: "Where is easiest?" with one row key per spot and "Wherever the organizer says" selected.
- Please drop some off: no address is asked or shown (Dec 7); the plan is saved with none (`addressLater`). "**About how many sheets do you need?**" A number field, "A guess is fine." Then "**By when?**", a date field with the shift day filled in (`sheet_plan.want_by`), so the tag can say "by Thursday". Then the line: "We'll call you to set up when and where to bring them."
- Not sure yet: no S2. The volunteer goes to S3 with nothing chosen, and the organizer is asked to follow up (8.4).

**Screen S3, the way back** (optional).

> **After your shift, how will the signed sheets get back to us?**
>
> ( ) Pick them up from me *(with an optional address field under it that starts empty; nothing is filled in from the plan or People, Dec 7, and a pickup saves with no address when it is left empty)*
> ( ) I'll drop them at the office front desk *(one row per drop spot; "I'll drop them off" when the group has none)*
> ( ) I'll hand them to the organizer at the shift
> ( ) I'll decide after the shift
>
> You can change this after the shift.
>
> [Save] *(primary)*   Skip this *(link)*

The default selected row follows P3: drop-off → pick up from the same address; pick up → drop at the place they picked up from (the chosen drop spot, else "I'll drop them off"); have or print → "I'll decide after the shift" (since Dec 7, never a pickup at the address on People).

**After Save**, back to `/v/<token>` with the note: "Thank you. Sheets: we drop about 10 at 12 Sample St NE before Saturday. After the shift: we pick them up from the same address." The words come from the plan (`sheetLine` and `returnLine`, 5.6).

### 5.3 What the answer records

One `sheet_plan` row per booking (section 11). The answer, the count guess, the drop-off address and the day wanted, the way back and where, when and by whom. A second answer replaces the first on the same row, with a history line. The paper itself is a stack (`sheet_stack`, W4): one sheets answer covering several bookings, or one delivery, is one stack, and each plan points at its stack.

### 5.4 Where the answer goes next

| Answer | Moved group | Synced group | Mirror group |
|---|---|---|---|
| Has sheets, and the record shows sheets out | The person is at stop 3 at once (sheets assigned by the record). | Same, from the Sheet log as read. | No volunteer pages (nothing to answer). The organizer's own records only. |
| Has sheets, record shows none | Stop 2, tag "Says they have sheets" and the sheet badge "20 blank sheets, their guess". Key: "Yes, Avery has 20": one press writes the Blank sheets delivered handoff (other "Already had them", the guessed count), with Undo; "A different number" under it opens Log a handoff prefilled. The answer is blank sheets, never signatures. Why a press at all: the volunteer's word is not the record (P1), and only a record puts the sheets on Who has sheets and in what comes back after the shift. An Updates item (8.4). | Stop 2, same tag. Key: "Yes, Avery has 20" (sets `assigned_at`, giver `own`). App only: no Sheet log stack for giver `own` (W9). | n/a |
| Prints own | Stop 2, tag "Prints their own, about 15". Key: "Yes, Quinn prints their own" (sets `assigned_at`, giver `own`). | Same key; app only, no Sheet log stack (W9). | n/a |
| Picks up | Stop 2, tag "Will pick up 30 sheets", with the spot and "Friday after 5" when given. A `sheet_request` (who delivers "Volunteer picks up") joins the waiting list. Key: "Choose who hands Jules the sheets": the drop spot (the office, or a partner group's front desk) or a member, and a day (sets `assigned_at` and the giver); the handoff is logged when they collect. | Stop 2. Key: "Sheets are ready for Jules", which names the giver (the drop spot or a member, and a day, G8) and writes the stack: Who delivers "Volunteer picks up", the place in Deliver to (W3, W8). | n/a |
| Drop-off | Stop 2, tag "Needs a drop-off, 40 sheets, 12 Sample St NE, by Thursday" (the day from `want_by`). A `sheet_request` with the address and count joins the waiting list, and an open delivery run with no runner is made for the day asked (C4). Key: "Plan the drop-off" (the plan form, prefilled). Naming a runner and a date on the run moves the person to stop 3. | Stop 2, same tag. Key: "Sheets are assigned", which names the giver (a runner, a member or a drop spot, G8) and writes the stack (W3); the row then shows "The app wrote this on the Sheet log" with the Circulator and the date (G24). Also assigned when the read shows sheets out for the person, or the workbook names a giver (10.2). | n/a |
| Not sure yet, or never answered | Stop 2, tag "No answer yet". Key: "Ask Robin about sheets" (writes a text with the link to S1). Red when the shift is within 3 days. | Same. | n/a |
| Return plan | Shown under the tag ("After: pick up from the same address"). Used by the report's defaults and by the collect list (9). | Same, app only. Nothing reaches the workbook until a collector is named; then Who picks up and Pick up at are written on the stack (W3). | n/a |

**Decision G8 on these keys (Dom, 2026-12-05).** Every key that moves a person from stop 2 to stop 3 names who gets them the sheets, the giver: a runner (a person marked "Can deliver and pick up petition sheets", through a planned run), a drop spot (the office, or a partner group's front desk from the drop spots list, 11), a member at the shift, or the volunteer's own sheets on the record. A key with no giver does not exist; the synced "Sheets are assigned" asks for one before it saves. Why: stop 2 and stop 3 must differ in a way the organizer can see. Stop 2 is "nobody is getting them sheets yet"; stop 3 is "this named person or group is". In a synced group the giver is written to the stack's Who delivers (W3). A synced group has no runs, so "Sheets are assigned" also takes a runner's person key as the giver and writes Who delivers, with no run. A giver the workbook already names counts too, in every mode that reads (S14): Who delivers on the person's open stack, else the Shifts Deliverer on the booking's row (read today into `booking.deliverer` and so far unused). A cell that still holds the app's last value for a plan that is no longer assigned is not a giver (W11).

**Decision S2. Lea's record gates planning, not answering.** Planning a delivery in the app refuses until the record has a count, an address to deliver to, a phone or email for the person, and (synced) the Setup form on file: "Not yet: Rowan has no address on file. Add it, or ask Rowan." A missing return plan does not block; it shows in amber, "No return plan yet", on the delivery and on the stop row. Logging a handoff that already happened is never refused: the record must show what is true, and a handoff given with a gap shows that gap in red on the person page. Why: Lea's three items are hard facts the app can check. The return plan has a default for every plan except "I'll decide after", and making that a hard stop is the open question between Lea and Dennis (14, Q1).

### 5.5 The workbook (synced groups)

The app already writes the Volunteer and Status cells of a booking's own Shifts row, found by its hidden ID, and appends a reopened row after a cancel. This design adds cells on that same row, With circulator (W2) and Sheets plan and Return plan (W14), and the Sheet log cells of W3. It adds no tab, and changes nothing the workbook's formulas use.

**Decision W1 (superseded by W3, 2026-12-05). Two optional Shifts columns, "Sheets plan" and "Return plan".** The answer was to go beside the booking on Shifts, so the Sheet log would stay Dennis's record of paper actually moving. Dom chose instead to keep the Sheet log complete (W3) and add no column. Nothing is written to a "Sheets plan" or "Return plan" column, and the reader does not look for them. W14 (2026-12-06) brought the two columns back as a two-way copy of the plan, beside the complete Sheet log, not in place of it.

**Decision W14. Sheets plan and Return plan on Shifts, both ways (Dom, 2026-12-06).** Two optional columns at the right end of Shifts carry each booking's plan, so the plan can be set in the app or typed in the workbook. Each cell holds one word from a fixed list, a dropdown in the workbook (`src/lib/schedule/planCells.ts`):

| Column | Words |
|---|---|
| Sheets plan | Has sheets, Prints their own, Will pick up, Needs a drop-off, Not sure yet |
| Return plan | We pick them up, They drop them off, Hand to organizer at shift, Decide after the shift |

- **App to workbook.** Every save of a plan (a sheets answer, a way back, an Undo of either) writes both words on the booking's own row, by the rules for writes to Shifts below. A cell that already says the same is left alone. A cell holding words not on the list is a note typed by hand and is never written over.
- **Workbook to app.** After each good read, a word from the list that differs from the plan, and that the app did not write itself, was typed in the workbook. The app takes it in through its own saves, answered by "workbook" (the person page says "typed on Shifts in the workbook"). A new Sheets plan keeps the count, address and pickup spot the app has; a drop-off typed with no address saves with none, as a sign-up may (S18). A Return plan of We pick them up uses the address on People, or none. A blank cell, words not on the list, a Return plan with no Sheets plan, and a kind the group does not allow (Prints their own when the group does not print) change nothing.
- **Which side wins.** The newest change that reaches the workbook. A row with an app write the read cannot show yet is left alone by that read. An app write expects the cell as the app last knew it, so a word typed since the last read is never written over: the write fails as changed, and the next read takes the typed word in. A typed plan cell is not a parity miss.
- **Nothing breaks.** The columns are optional. A workbook without both reads and writes as before, and the app writes neither cell. The reader finds columns by header name, so their place at the right end moves nothing the formulas use. Mirror groups get no writes and take nothing in; moved groups do not write the workbook.

Why: Dom wants the plan where Dennis already works, without giving up the app's flow. Cost if wrong: two places say the plan; the Sheet log stays the record of paper actually moving (W3).

**Writes to Shifts.** Every Shifts write this design adds (W2's With circulator):

- is one update to one row, found by the booking's ID, with the identity check the outbox already does (Date, Location, Start, Volunteer);
- expects the cell as the app last knew it: the last read's value, then each write that landed since that read (W7). A value Dennis typed is never written over: nothing is queued, and the person page says "The workbook has other words here";
- replaces a pending write for the same row and column only while that write is untried (W7); otherwise a new write is queued;
- on a formula cell, is tried again, then listed on Problems as not written, as the drain does now.

Nothing is written to People, Status or Confirmed by this design. D4 is unchanged: Confirmed in the workbook still waits for the check-in and sheets logged on the Sheet log.

**Decision W3. The app keeps the Sheet log complete (Dom, 2026-12-05).** Supersedes W1. In a synced group, the app writes each Sheet log cell it is the source for, so the workbook stays a full record for anyone who still works in it. Why: the Sheet log already has a column for each step a stack takes (`src/lib/workbook/shape.ts`), and a workbook review found ten of them the design left blank; writing them puts no new column on Dennis's tabs, which W1 needed.

**Decision W4. The stack, not the booking, is the Sheet log unit.** A stack is one lot of paper with one person: one sheets answer covering several bookings, or one delivery, is one stack. The app keeps it as a `sheet_stack` row (section 11), which holds the Sheet log row's ID once one is linked; each `sheet_plan` points at its stack. A new booking for someone with an open stack (no Picked up on, not closed) joins it. Why: one Sheet log row per booking would put 120 sheets on Dennis's log for 40 on paper, and one row overwritten by each report would lose signatures. Cost if wrong: if Dennis keeps one row per shift, the app's rows read as fewer, larger stacks than his (Q24).

What the app writes, and when:

| Sheet log column | Written from | When |
|---|---|---|
| Circulator, Sheets | The stack's person, by display name, and the count planned; always together | When the stack takes a row: a giver is named (stop 3, G8). Since 2026-12-09, also when a pickup or drop-off is answered (`docs/decisions.md`) |
| Plan to deliver, Who delivers, Deliver to | The plan: day, giver, address or place. Who delivers reads "Volunteer picks up" when the volunteer collects blank sheets, with the place in Deliver to; otherwise the giver's display name (W8) | Same; rewritten when the plan changes, until Delivered on is filled. Since 2026-12-09 a pickup or drop-off answer writes Plan to deliver (the day wanted, else the shift's day) and Deliver to at once, and Who delivers "Volunteer picks up" for a pickup only; a drop-off's Who delivers waits for the organizer |
| Delivered on | The volunteer's "I got them", or the giver's Done | On that press only (P1) |
| Due back | The pickup day the organizer chose | Only then: never from Delivered on plus the overdue days, never from the volunteer's free text (W8) |
| Who picks up, Pick up at | "Volunteer drops off" for a drop-off, with the place in Pick up at; otherwise the collector's display name and the place (S10, W8) | When stop 6 names them, with or without a press (below); rewritten until Picked up on is filled |
| Picked up on | The runner's Done on a pickup | On that press only |
| Signatures reported, Reported on | The sum of the reports of the stack's bookings since Delivered on, and the latest report's date (W4) | When a report is saved; skipped whenever W2 skips that booking, and frozen at Picked up on (W10) |
| Petition Keeper | The drop spot's keeper by display name (`member.name`, else the part of the email before @), never an email (G17, W8) | When the return names a drop spot |
| Keeper received on | The keeper's "Got them from <name>" | On that press only |

The app never writes ID, Status (a formula), Signatures counted or Signatures verified (the campaign's), or Notes. It never adds a row (W6).

The rules for every Sheet log write:

- **The row is found by its hidden ID**, as on Shifts. Dom pre-stamps rows and hides the ID column, as on Shifts. The app never stamps or re-stamps a Sheet log ID (Q37). Superseded 2026-12-13: the app stamps a Sheet log row whose ID is blank (audit row 19); see `docs/decisions.md`.
- **Link before claiming.** Before a stack takes a row, the app looks for the person's newest Sheet log row whose Circulator is the person and whose Picked up on is blank. That row is the stack. Only when there is none does the stack claim a pre-stamped open row (an ID and nothing else typed). A claim always writes Circulator and Sheets together; `queueSheetLog` refuses to claim from a call with no Circulator.
- **No open row left: hold, never append.** The claim is held and Problems lists "Add Sheet log rows with IDs (no open row left)" (W6). The writes go out once Dom stamps more rows and a read finds them.
- **The identity is the stack's person (W5).** Each write expects Circulator equal to the stack person's name, supplied by the caller, not taken from the outbox's `identityOf`. On each good synced read the app checks every stack's row. When the row is gone, or its Circulator is not the stack's person, the link is cleared and one Updates item says "Rowan's stack on the Sheet log changed. The app stopped writing to it." with the key "Link again"; nothing new is claimed for that stack until the organizer presses it. A claim that is held, given up or answered `no-row` releases the link too. The reader lists `same-id-twice` on the Sheet log, as it does on Shifts and People.
- **Dennis types in every green column, so a cell is the app's only while it holds what the app wrote.** A write expects the cell as the app last knew it: the last read's value, then each write that landed since. Cells compare with the outbox's `same`, so a date the app wrote and the serial number it reads back as are equal (W7). When Dennis has typed something else, nothing is written, his value stands and is what the app reads and shows (S14), and Updates says "The Sheet log has other words for Rowan's stack: Who delivers reads Morgan, the app planned Alex." From then on the app does not write that cell on that row.
- **A plan can change; a fact cannot be planned.** Planned columns (Plan to deliver, Who delivers, Deliver to, Due back, Who picks up, Pick up at) follow the plan until the matching "on" column is filled, then freeze. Signatures reported and Reported on freeze at Picked up on. The "on" columns (Delivered on, Picked up on, Keeper received on) are written only on the receiver's or the runner's own press, never from a plan. Every Sheet log write also expects Delivered on, Picked up on and Keeper received on as last read, so a write queued before Dennis typed one of them is held, not sent. The app never blanks Circulator or Sheets once any "on" column is filled.
- **A collector named without a press is written too.** When the return becomes planned at the report itself, with no "Name who picks up" (a drop spot with a keeper, a handover to a member, S7), the app queues the same cells that press would.
- **A cancelled or moved shift is never cleared by itself (W12).** Updates names the stack and offers to clear the app's cells, guarded as above.
- **One write per row per change.** A pending write for the same cells is replaced only while it is untried, in one conditional update (W7); otherwise a new write is queued. On a formula cell a write is tried again, then listed on Problems as not written, as the drain does now.
- **Problems name the stack.** Each Sheet log write carries `about` ("Rowan's stack, 40 sheets"), kept in the database and never logged. Parity skips a row whose last app write was a clear, and any cell that has a Sheet log "other words" item.
- **Which presses exist where.** Runs, "I got them" and "Got them from <name>" are moved-only today (9.2), so in a synced group the "on" dates stay Dennis's to type; the app writes them there only if those presses reach synced groups later. In a synced group the app writes the planned columns (from "Sheets are assigned", "Sheets are ready for <first>" and "Name who picks up", or the report when it names the collector) and the report's columns.
- **Mirror groups** get no writes. **Moved groups** keep the same facts in the app, and the export writes them (W13, 5.7).

**Decision W5. A Sheet log write knows whose stack it is for, and stops when the row stops being that person's.** Why: the ID column is hidden and stays put when Dennis sorts the visible columns or types into a row that looked blank, so "the row as last read" can be someone else's stack; checking the Circulator against the stack's person keeps Rowan's pickup off Morgan's row. Cost if wrong: the organizer presses "Link again" after an edit that did not need it.

**Decision W6. No Sheet log append: with no open row left, the claim waits.** Why: the safest choice with no workbook change; an appended row would carry an ID unlike Dennis's S-numbers, and an append fails on any formula in a column it writes. Cost if wrong: a group that runs out of open rows waits until Dom stamps more (Q19, answered).

**Decision W7. Writes compare, expect and replace the way the outbox already does.** Cells compare with the outbox's `same`, exported, so a serial date equals its ISO date. The expected value is built like `identityOf`: the last read's cell, then each write that landed since that read; `lastAppValue` counts landed writes only. An untried write is replaced only when `next_try_at` is null and `tries` is 0, in one conditional update. Tests: write a date, read back the serial, change the plan, expect a write; and replace with a drain paused mid-call. Why: a plain text compare makes every date the app wrote look typed by hand after the next read, and a replace during a drain would record the newer count as written when Google got the older one. Cost if wrong: false "other words" items and held writes, both of which show on Updates and Problems.

**Decision W8. The app writes in the workbook's own words.** Who delivers reads "Volunteer picks up" when the volunteer collects blank sheets, and Who picks up reads "Volunteer drops off" for a drop-off, with the place in Deliver to or Pick up at and the keeper in Petition Keeper; otherwise the giver's or collector's display name. Petition Keeper gets the member's display name, never an email. Due back is written only from a pickup day the organizer chose. Why: the reader already uses "Volunteer drops off" to tell a drop-off from a pickup, and a typed date the app made up from a setting would stop following that setting. Cost if wrong: if these columns are dropdowns that reject other words, the write is tried again and listed as not written (Q22).

**Decision W9. No Sheet log stack for giver `own`** (prints their own, or has their own). That stays in the app only. Why: nobody delivers, so Delivered on would never fill and the row would wait as "to go out" forever. Cost if wrong: Dennis's log does not show sheets a volunteer printed or already had (Q27).

W2 stays: the reported count also goes to With circulator on the booking's own Shifts row, because Home's total reads Shifts.

**Decision W10. W2 and W3 skip together.** When W2 skips With circulator because Dennis typed another number or custody has moved (a Retriever, In field hands or Validated), Signatures reported on the stack is skipped too. Signatures reported and Reported on freeze at Picked up on. Why: otherwise the app itself would put two different counts in the workbook. Cost if wrong: the Sheet log's Signatures reported lags the app's count, which the `count-differs` item already shows.

**Decision W11. Undo in a synced group undoes the workbook too.** Undo of a line that queued Sheet log writes queues the reverse through `queueSheetLog`: the earlier app values, or blanks, with every guard above. When the guards refuse (Dennis typed, or an "on" column is filled), Undo still reverts the app and Updates says "The Sheet log kept Dennis's words." The workbook-giver rule (S14) ignores a cell that still holds the app's last value for a plan that is no longer assigned, so a reverse still waiting to go out does not put the person back at stop 3. Why: Undo that leaves the app's own cells behind does not undo, and the next read would move the person back. Cost if wrong: a reverse the guards refuse leaves Dennis to tidy the row by hand, which Updates tells him (Q33).

**Decision W12. A synced cancel or move never clears the Sheet log by itself.** When a booking whose stack is on the Sheet log is cancelled, Updates says "Rowan cancelled Saturday. Their stack on the Sheet log (40 sheets, Alex) is still planned." with the keys "Clear the app's cells" (guarded as above) and "Keep it". When a shift moves, the stack is flagged and nothing is deleted (S11). Any plan whose delivery day is on or after the shift day is flagged too. Why: the paper may already be out, and only the organizer knows whether it serves another shift. Cost if wrong: a cancelled stack sits on the log until the organizer presses a key (Q17 stays open with this as its default).

### 5.6 Words

`sheetLine(plan, today)` and `returnLine(plan)` give the phrases used on the volunteer's note, the reminder and the tag. Examples: "Has sheets, about 20"; "Prints their own, about 15"; "Will pick up 30 sheets, office front desk, Friday after 5"; "Needs a drop-off, 40 sheets, 12 Sample St NE, by Thursday"; "No answer yet". Return: "After: pick up from 12 Sample St NE"; "After: drops them at the office front desk"; "After: hands them to the organizer at the shift"; "After: decides after the shift".

Task 12's sign-up "What happens next" step about sheets reads, by answer: "You have sheets: bring them, and a pen." / "You print your own: bring them all back after, used or not." / "Your organizer calls you about where and when to pick up sheets." / "Your organizer drops sheets at the address you gave before your first spot." / no answer: "Before your first spot: your organizer gets petition sheets to you and tells you where to meet." (Task 12's own words.)

### 5.7 Mode changes

A group changes mode in three ways. What happens to plans, reports, stacks and runs:

| Change | What happens |
|---|---|
| Sync off (synced to mirror) | Plans and reports stay, shown read only. The app stops writing; stack links are kept, unused. Held and given-up writes stay on Problems. |
| The move (mirror to moved) | Each Sheet log request read before the move (`sheetlog:`) that is not delivered is folded into the person's stack, so no second `app:plan` request is made for the same paper. From then on the app is the record. |
| Turning sync on again | Earlier `sheet_write` values no longer count as the app's last values, so a cell is the app's only after a new write lands. |

A synced group reaches moved only through mirror (sync off, then the move), as the built move does.

**The export** (`src/lib/server/app/exportBook.ts`) writes each stack and run into the Sheet log sheet's Plan to deliver, Who delivers, Deliver to, Who picks up, Pick up at, Signatures reported and Reported on, in the words of W8, and no longer blanks Plan to deliver.

**Decision W13. Mode changes keep every record and change only who writes.** Why: a plan or report is the volunteer's word and the organizer's work, and losing it on a mode switch would lose the pipeline's history; a stale `sheet_write` counted as the app's would let the app write over a cell Dennis left alone while sync was off. Cost if wrong: after sync off, read-only plans the organizer no longer wants stay on the person page.

## 6. The after-event report: the signature collection report (step 5)

**Its name.** The report is the "After action: Volunteer signature collection report", the name of the Pipeline's stop 5 (Dom, 2026-12-05), which holds a volunteer from the start of the shift until the report is in and its way back has a time. The Pipeline uses the full name. The organizer's other screens call it the signature collection report: Messages ("Signature collection reports to ask for"), Updates ("Signature collection reports to chase"), the person page and `/after`. **Decision N1. The volunteer sees the shorter "Your signature collection report" as the label over each report screen, and the questions stay in plain words ("How did it go?").** Why: "After action" and "Volunteer" are the organizer's words about the volunteer; on the volunteer's own phone the label names what it is, and the question is what they answer.

### 6.1 Where and when

On the own link, D6's "same reply link". **Decision R1. The report lives at `/v/<token>/report?booking=<key>`, not on a new one-use token.** Why: the person link is already in every message and already proves who they are (D13); a one-use token would add a token kind for no gain. The ask link (`/a/`) stays for pencil-ins.

From the shift's end until 14 days after, the own link's first panel is "How did it go at Sample Farmers Market on Saturday?" with the key "Tell us how it went". After 14 days the report is not offered; the organizer can still enter one (8.2). The 14 days limit only this offer on the own link; they do not move anyone off the Pipeline (S12).

**Decision G21. The own link has one filled key, chosen in this order:** a report due ("Tell us how it went"), then "I got them" for a delivery due today or past, then Done on the next run due, then the open spots' key. Every other key on the page is outlined. Why: one primary per screen, and the order is the order of harm: signatures in the field first, paper that may not have arrived next. Cost if wrong: a runner with a report due sees Done outlined for a day (Q36).

**Decision R6. The report locks once custody moved.** It can be changed until any of these is filled: Retriever, In field hands or Validated (Shifts), the stack's Picked up on or Keeper received on (Sheet log), or a done run. After that the own link shows the report read only: "Picked up on Sunday. Thank you." Why: a count changed after the pickup would reach the Sheet log and the tally on the volunteer's word alone (P1). Cost if wrong: a volunteer who remembers a better count after the pickup tells the organizer instead.

### 6.2 The volunteer's screens

*Superseded in part on 2026-12-12 (Dennis round 2, B17; `docs/decisions.md`): the follow-up's first page, Your shift, asks "Did you go to your shift?" with "Yes, I went", "I petitioned somewhere else" (the Places list, or a typed place that goes to Report note) and "No, I couldn't make it", together with the count and the way back; then The place, then Check and send. The screens below are the first design.*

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
> **About how many sheets have signatures?** (you can skip this)
> [ number ]
> A guess is fine.
>
> [Next] *(primary)*   [I got none] *(row key)*

**Decision R3. The report asks for a sheet count as well as a signature count.** The second number is optional (`shift_report.sheets`). G13 compares sheet counts, and the chosen sheet count drives sheets back; signatures stay as the volunteer reported them. Why: a runner counts sheets at the door, not signatures, and G13 needs two of the same kind to compare. Cost if wrong: one more field on a phone screen, skippable.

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
> ( ) I'll hand them to Dana at the shift *(one row per member, from the group's member list)*
> ( ) I already gave them to someone: [ name ]
> ( ) Keep them for my shift on Tuesday *(only when a later booking exists)*
> ( ) Not sure yet
>
> [Save] *(primary)*

A pickup with no address shows the field "Where should we pick them up?" under the row, required: "We need an address to come to." Choosing another way drops the requirement.

**Decision R5. A handover counts for S7 only when the volunteer chose a member from the list.** The choice is stored as `shift_report.return_who_key` (the member's id, or a person key for a name matched on People). A typed name waits for a collector (S10), as before. The sign-up plan's "I'll hand them to the organizer at the shift" defaults to this row. Why: a typed name cannot be trusted to be a campaign person, and a member chosen from a list can. Cost if wrong: a volunteer who gave sheets to a member under a nickname waits at stop 5 until the organizer names the collector.

**Decision R4. A volunteer with signatures may keep the sheets for a later shift.** "Keep them for my shift on <day>" shows only when a later booking exists; that later shift's report becomes the way back, and its shift is where the signatures are collected. Why: one drop-off can cover several shifts (13), and a pickup after the first would take the second shift's paper. Cost if wrong: signatures stay out a few days longer, still at stop 5 or 6 and never off the line (S12, Q31).

With no signatures and sheets held (got none, or didn't go):

> **Do you still have the blank sheets?**
> [Yes, I'll keep them for my next shift]
> [Yes, and I'll give them back] *(then the way-back rows above)*
> [No, I don't have any]

"Yes, and I'll give them back" makes a blank-sheets return: an Updates item "Blank sheets to bring back" and a row on Who has sheets' "Blank sheets to collect" (C5). "No, I don't have any" against a record of sheets out raises a mismatch item ("Finley says they have no sheets. The record shows 40 out since Dec 7.").

**R5, thank you.**

> **Thank you, Finley.**
> 34 signatures from Sample Farmers Market.
> We pick them up from 12 Sample St NE, after 5 pm today.
>
> **What happens next**
> 1. Your organizer plans the pickup and tells you who is coming. *(by the way back: "Bring them to the office front desk when you said." / "Your organizer checks with the person who has them." / "Bring them to your shift on Tuesday. We ask again after it." / "Your organizer will contact you about getting them back.")*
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
| Signatures | `booking.signatures` and `booking.with_circulator` set to the count, so Home's total, the still-out list and the Today tile show it at once. | Kept on `shift_report.signatures` (and `with_circulator`), and **With circulator written on the booking's own Shifts row** (Decision W2). The Petition figures that read `booking.signatures` read `shift_report.signatures` when the booking's own cell is blank (R7). | n/a |
| Busy, worth going back, note | On the report; shown on `/after`, the person page, and the place's page as "What volunteers said" (last 5). | Same; app only. | n/a |
| Way back | Drives the collect list (9): a pickup to plan, a drop-off to expect, a person to ask, sheets kept for a later shift (R4), blank sheets to collect (C5). | Same list. "Name who picks up" writes the stack's collector cells; a collector known at the report (a keeper, a member) is written without a press (W3). Words to type only for Picked up on or a Retriever (G24). | n/a |
| Places worth petitioning | Saved on the report; shown on the person page and as one Updates line, "Finley suggested a place: near the Sample library." It does not make a place. | Same; app only. | n/a |

**Decision W2. The reported count is written to With circulator on the booking's own Shifts row.** Why: the workbook's Home total is the three Shifts stages plus the typed counts (Home parity decision 1), and "Signatures still with shift volunteers" is With circulator with no Retriever. The volunteer's count belongs exactly there: the signatures are with the circulator until someone collects them. One cell, one row, found by ID, depends on no other write. The write expects the cell as the app last knew it (W7); when Dennis has typed another number, nothing is queued and an Updates item says "Two counts for Finley on Saturday: 30 in the workbook, 34 from Finley." No write once Retriever, In field hands or Validated is filled on that row: custody has moved, and a later write to With circulator would count the same signatures twice on Home. The count is Dennis's from then, and the stack's Signatures reported is skipped with it (W10). Shifts "Signatures" is not written (14, Q6).

**Decision R7. In a synced group the reported count lives on `shift_report`.** A read sets `booking.signatures` back to the Shifts cell, which the report never writes, so the Petition figures read `shift_report.signatures` when the booking's own cell is blank. Why: otherwise Finley's 34 drops out of the Petition page after the next read. Cost if wrong: if Dennis types a Signatures cell, his number wins there, which is the workbook's rule anyway.

**Decision R2. A finished report marks the booking's after-record done.** Why: the organizer's "How did it go?" queue should not ask again about a person who answered for themself. `/after` still opens the shift, prefilled from the report, and the organizer can change anything.

## 7. Messages (steps 3 and 5)

**The reminder** (built) gains one line when the petition is on, after the shift block:

- has sheets: "Bring your petition sheets and a pen."
- prints own: "Bring the sheets you printed."
- picks up: "Pick up your sheets: <spot and time when given, else 'your organizer will contact you about where'>."
- drop-off, run planned: "Avery drops off 40 sheets at 12 Sample St NE on Thursday."
- drop-off, not planned yet: "We drop off sheets at 12 Sample St NE before your shift."
- no answer, with a link: "Do you have petition sheets? Tell us here: <link>/sheets?booking=<key>"
- no answer, mirror (no link): "Do you have petition sheets? Reply and tell us."

The line goes only in a reminder to one person. The place reminder (one message in Bcc for everyone on a shift, `src/lib/schedule/messages.ts`) carries no per-person sheets line, since it cannot say what each person told us or carry each link.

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

A **sheet tag** follows the status word on every booking row: the schedule day (after "Tentative" or "Confirmed"), the person page's shifts, Refill's "on this shift" line (a plan task of its own), and the Pipeline. Tags are flat status words (screen review: status words stay flat), colored by meaning:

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
- In a synced group the giver and collector shown are the Sheet log's when they differ from the app's last write, with the app's own value as "the app planned Alex" (S14). A stack whose link was dropped shows "The app stopped writing to Rowan's stack" and "Link again" (W5).
- The last signature collection report: "Saturday at Sample Farmers Market: went, 34 signatures, busy, worth going back. Way back: pick up from 12 Sample St NE after 5 pm."
- **Answer for <first>**, a `<details>` fold holding the sheets questions as one form, and a second fold "Enter <first>'s report". Both post with the `answerer` guard (synced and moved); in mirror the panel reads "Change it in the workbook." The history line says "Answered for Finley by <member>".

### 8.3 Petition, Who has sheets

**One restructure, and why.** The page today lists holders first. It becomes the custody page in pipeline order, with four sections above the holders: "Sheets to distribute (next 7 days) · <n>", with the 3-day late rule shown in red, "After shifts: signatures to collect · <n>" (the built still-out list, now grouped by way back, 9), "Drop-offs to expect · <n>", and "Blank sheets to collect · <n>" (zero-count reports with a way back, C5). The holders list and the planned runs stay below. Runner stock never shows among the holders (C3); signed sheets with a runner show in the collect section as "with Alex". Why: the page is where paper is handled, and today it starts at the middle of the chain (who holds sheets). Putting the job before the shift first and the job after it second is a real shift toward the pipeline: the organizer works it top to bottom. Nothing is removed.

Each row: name, shift, tag, return line, one key. In a synced group the row keeps the app's keys ("Sheets are assigned", "Sheets are ready for <first>", "Name who picks up"), and a cell the app wrote shows "The app wrote this on the Sheet log: Rowan Example, Dec 7" (the Circulator and the date). Words to type show only for the cells the app never writes (G24): "When the sheets reach Rowan, type Delivered on on Rowan's Sheet log row."

**Decision G24. In a synced group, words to type are only for cells the app never writes:** Delivered on, Picked up on, Keeper received on, Signatures counted, a Retriever, and the stage moves. For a cell W3 writes, the screen shows "The app wrote this on the Sheet log" with the Circulator and the date, so Dennis can find the row with its ID hidden. Why: words to type for a cell the app also writes lead Dennis to type a second stack, or to type into the row the app just claimed and hold its write. Cost if wrong: Dennis has to look for the row by name and date.

### 8.4 Updates

New kinds, beside the screen review's groups, in this order after "Answers to record": "Sheets to distribute (next 7 days) · <n>" (named and counted as on Who has sheets, the 3-day late rule in red), "Signature collection reports to chase · <n>", "Signatures to collect · <n>". Items:

| Id | Words | Keys |
|---|---|---|
| `sheets-none:<booking>` (shift within 7 days, no giver; red within 3) | "Robin has no sheets assigned for Monday at the Mock Community Center." | Ask Robin about sheets · Answer for Robin |
| `sheets-unlogged:<person>` (has sheets, record shows none) | "Avery says they have about 20 sheets. None are on the record." | Yes, Avery has 20 · See Avery's details |
| `report-missing:<booking>` (ended 2+ days, no report; synced and moved) | "No report from Robin for Saturday at Sample Farmers Market." | Write the ask · Enter Robin's report |
| `return-unsure:<booking>` | "Finley has 34 signatures and no way back for them yet." | Call or text Finley |
| `count-differs:<booking>` (synced) | "Two counts for Finley on Saturday: 30 in the workbook, 34 from Finley." | See it on the workbook |
| `pickup-unplanned:<booking>` (pickup asked, no run, 1+ day) | "Pick up 34 signatures from Finley at 12 Sample St NE, after 5 pm." | Plan the pickup (moved) |
| `sheet-counts-differ:<booking>` (moved, G13) | "Two sheet counts for Shay: 6 reported, 5 picked up by Alex." | Alex's 5 is right · Shay's 6 is right · A different number |
| `run-not-come:<run>` (moved, G14) | "Rowan's 40 sheets haven't come. Alex was due Thu Dec 10." | Call Alex · Choose who drops them off |
| `blank-back:<booking>` (zero-count report with a way back, C5) | "Blank sheets to bring back: Finley has 40 and will drop them at the office." | Got them · Call or text Finley |
| `blank-mismatch:<person>` (says none, record shows some, C5) | "Finley says they have no sheets. The record shows 40 out since Dec 7." | See Finley's details |
| `stack-changed:<stack>` (synced, W5) | "Rowan's stack on the Sheet log changed. The app stopped writing to it." | Link again |
| `stack-cancelled:<booking>` (synced, W12) | "Rowan cancelled Saturday. Their stack on the Sheet log (40 sheets, Alex) is still planned." | Clear the app's cells · Keep it |
| `sheetlog-kept:<line>` (synced, W11) | "Undone in the app. The Sheet log kept Dennis's words." | See it on the workbook |

"Sheets coming to you" is a group of its own on a member's Updates page, holding what a runner is bringing that member as Petition Keeper, each with "Got them from Alex" (C2).

**Decision G20. One item per job, never two.** Where a new item and a built one would name the same job, the new one replaces the built one: `report-missing` replaces `after:<shift>` for a shift whose bookings can report (synced, moved); `run-not-come` replaces `petition-late` for the same run; `pickup-unplanned` and `return-unsure` replace `petition-held` for a person with a report; `sheets-none` replaces the built `petition-deliver` for anyone with a booking. G13's item is named `sheet-counts-differ`, apart from W2's `count-differs`. In a synced group, a waiting Sheet log request whose Who delivers or Plan to deliver is filled counts as planned for `petition-deliver`. Why: two items for one job double the organizer's list and disagree about what is late. Cost if wrong: a built item someone relied on stops showing for people with bookings.

A suggested place is a feed line, not an item.

### 8.5 After a shift (`/after`, moved)

Each person's card shows the volunteer's signature collection report above the fields, "Finley's signature collection report: went, 34 signatures, pick up from 12 Sample St NE after 5 pm", and prefills attendance and signatures from it. "Where are the sheets now?" keeps its three answers; "Handed to you" and "Left at a drop spot" are the organizer confirming receipt (P1), so they also set the Retriever and move the count (9).

### 8.6 Settings

"Petition sheets", under the goal: "Where volunteers can drop signed sheets" (up to 5 rows, each a place and a short note, such as "Office front desk, weekdays 9 to 5", and beside it "Who takes sheets here", a choice of the group's members or "Nobody set", S10) and a switch "Volunteers may print their own sheets" (off by default). Both are the app's own, in every mode. A drop spot whose keeper is no longer a member shows in amber, "Nobody takes sheets here", and counts as "Nobody set" for S10.

## 9. Getting signatures back (step 6)

The collect list is every booking with a count in With circulator and no Retriever (the built still-out rule), each with its way back. Signed sheets a runner has picked up stay on it, as "with Alex", until the Petition Keeper or an organizer has them (C2).

| Way back | The row | Moved key | Synced |
|---|---|---|---|
| Pickup | "Pick up 34 signatures from Finley at 12 Sample St NE, after 5 pm today." Red "Nobody to pick up yet" after 1 day without a runner (S10). Then "34 signatures with Alex, for Dana" once the runner's Done is in. | Choose who picks up (the plan form prefilled with the person, the address and the date); then the keeper's "Got them from Alex". | "Name who picks up" (a member, a runner or a typed name, and a day), which writes Who picks up, Pick up at and Due back on the stack's row (W3) and counts for stop 6. Then the words to type, for cells the app never writes: "When someone has them, type Picked up on on Finley's Sheet log row, or a Retriever on Finley's Shifts row." |
| Drop-off | "Finley drops 34 signatures at the office front desk, Monday." | Got them (the organizer, or the keeper from "Sheets coming to you"; the count prefilled, editable) | The app writes "Volunteer drops off", the place and the keeper (W8). Words to type: Keeper received on, or a Retriever. |
| Hand to a member at the shift | "Finley hands 34 signatures to Dana at the shift." | Got them | Who picks up gets Dana's name without a press (W3). Words to type: a Retriever. |
| Gave to someone | "Finley gave 34 signatures to Casey." Grouped under Casey when Casey is on People. | Got them from Casey | Words to type: a Retriever. |
| Kept for a later shift | "Finley keeps 34 signatures for Tuesday's shift." | None until Tuesday's report (R4) | Same. |
| Blank sheets back | "Finley brings 40 blank sheets back to the office." | Got them (logs blank sheets back) | Same, app only. |
| Not sure, or no report | "Finley has 34 signatures. No way back yet." | Call or text Finley | Same. |

Several volunteers at one shift whose way back names the same place or person are one row: "Sample Fair, Saturday: 3 people, about 85 signatures, all with Casey." One pickup covers them.

**Decision C1 (changed 2026-12-05). In a moved group, the campaign's receipt moves the count from With circulator to In field hands and fills the Retriever.** The receipt is the Petition Keeper's "Got them from Alex" (`keeperReceived`), an organizer's Got them (`receiveSigned`), or "Handed to you" on `/after`. Each sets `retriever` and moves each of that person's open shift counts from `with_circulator` to `in_field_hands`. The runner's Done on a pickup (`finishRun`) is not a receipt by the campaign: it logs the handoff "Signed sheets with runner", which is not counted as turned in, and the person stays at stop 6 with "with Alex". When the runner's sheet count differs from the volunteer's, the organizer chooses (G13). Why: the Home model already has the stages; this keeps the total the same, takes the shift off the still-out list only when the campaign has the sheets, and makes stop 7, "Signatures collected by campaign", a fact of the record. In a synced group the Retriever and the stage move are Dennis's to type, as now.

**Decision C2. Custody in a moved group runs volunteer, runner, then Petition Keeper; stop 7 means the keeper or an organizer has them.** `keeperReceived(db, orgId, by, runnerKey, items)` is the keeper's "Got them from Alex": it sets the Retriever, moves the count to In field hands, logs "Filled sheets turned in", and the person goes to 7. The keeper is a member, and members have no personal link, so "Sheets coming to you" is a group on the member's Updates page, with "Got them from Alex" on each. The three receipts have three names: `receiveSigned` is the organizer's per-booking receipt, `gotBlank` is the volunteer's receipt of blank sheets ("I got them", G14), and `keeperReceived` is the keeper's. Why: signatures in a runner's car are signatures in the field (P1, G11). Cost if wrong: if Lea counts the runner's pickup as collected, stop 7 waits a day longer than she would (Q28).

### 9.1 When a return counts as planned

The report's way back (R4) is the volunteer's part of the return plan. A person stays at stop 5 until the report is in and its way back names the campaign person who will take the sheets, the collector; then they move to stop 6, Sheet return planned. A volunteer's answer such as "I'll drop them at the office Thursday" is part of that plan: it moves the person to stop 6 when someone takes sheets at the office (the drop spot's taker, Settings), and they wait there until the campaign has the signatures. It does not skip stop 6. No answer of the volunteer's moves anyone past stop 6; only a receipt does (P1). All of this is read from records already kept (P4):

| Way back | Moves to stop 6 when | Until then, at stop 5, the row reads | Key at stop 5 | At stop 6, still to do |
|---|---|---|---|---|
| Pickup | A collector: a pickup run with a runner and a date (moved), or Who picks up filled on the person's open stack (synced and mirror). The volunteer's address and good time prefill the run. | "Nobody to pick up yet" (red after 1 day); "Said pickup, no time set"; "No address" (red; only an organizer's entry can lack one). | Choose who picks up (the plan form prefilled with the person, the address and the volunteer's time) · Add the time · Call or text <first> | Collect; then, in moved, the runner brings them to the Petition Keeper (C2). |
| Drop-off | A place and a time, and someone to take them there: the drop spot's taker (Settings), or a member the organizer names for this return. | "Said drop-off, no time set"; "Nobody to take them at <place>" (red after 1 day). | Choose who receives them · Add the time · Call or text <first> | Expect it, and "Got them" when it arrives. |
| Hand to a member | A member chosen from the list (R5): they are the collector (S7). | n/a | n/a | Have that member bring them in: "Got them". |
| Gave to someone | A typed name is not a member, so it needs a collector to get them from that person. | "With Casey, nobody to collect yet". | Choose who picks up (from Casey) | Collect from that person: "Got them from Casey". |
| Kept for a later shift | When the later shift's report names a collector (R4). | "Kept for Tuesday's shift", not late before Tuesday's report is due. | None | As that later way back. |
| Not sure, or skipped | Once a way back with a time is given, by the volunteer or by the organizer with "Answer for <first>". | "No way back yet". | Call or text <first> · Answer for <first> | n/a |

**Decision S7. A handover to a member chosen from the list moves to stop 6 at once (R5).** Why: a member is a campaign person, so the sheets are already with someone assigned; the organizer's next job is to have that member bring them in. A handover to anyone else waits at stop 5 for a collector (S10). The handover itself is never recorded (P1).

**Decision S10 (Dom, 2026-12-05). Stop 6 means a named campaign person will take the sheets: a runner collecting, or a taker where the volunteer drops them off.** The volunteer's place and time alone leave the person at stop 5, with "Choose who picks up" or "Choose who receives them". Why: the sheets must reach a person assigned to take them, the same rule as stop 3 (G8), and a time nobody is coming to is not a plan. This supersedes S9, which let a pickup reach stop 6 before it had a runner.

A person whose report has no signatures to bring back (got none, didn't go) goes from stop 5 straight to stop 7 once the report is in (10.2 rule 3). Blank sheets they keep are custody, on Who has sheets. Blank sheets they give back are a job of their own (C5): the Updates item "Blank sheets to bring back" and Who has sheets' "Blank sheets to collect".

**Decision C5. Blank sheets coming back have a home.** A zero-count report with a way back makes an Updates item "Blank sheets to bring back" (collect group) and a row in a "Blank sheets to collect" section on Who has sheets; a volunteer who says they have none while the record shows some raises a mismatch item. Why: this is the 80-sheets case again: paper with no signatures still has to come back, and nobody had a list of it. Cost if wrong: one more list for Lea to clear, if she would rather track blank sheets on custody alone (Q30).

**Waited too long.** At stop 5, in synced and moved groups only (a mirror group cannot ask for a report): no report 2 days after the shift ended; a report in whose way back has no time 1 day later ("Said pickup, no time set"), or no collector 1 day later ("Nobody to pick up yet"). At stop 6: the planned time passed a day ago and the signatures are not back; or the signatures have been out longer than the overdue days setting (the built still-out rule).

Undo of the time or of the collector, a runner's "I can't do it", or a report changed to "Not sure yet", moves the person back to stop 5. Signatures back (S13) moves them on to stop 7: a Retriever typed, In field hands or Validated filled, the stack's Picked up on or Keeper received on filled, or in moved the keeper's or an organizer's receipt. A runner's Done alone keeps them at stop 6, "with Alex" (C2).

### 9.2 Runners and what they carry (moved groups)

These follow G6 and Dom's answers of 2026-12-05.

- **One link, more sections (Decision G16).** Every person has one personal link, and its sections follow what the person does: everyone who volunteers sees Your shifts and Your sheets (G14); a runner also sees What you're carrying, Your runs and Sheets to move near you (G11, G12). A Petition Keeper is a member, and members have no personal link: what is coming to them is the "Sheets coming to you" group on their Updates page, with "Got them from <name>" (C2). A runner with a shift of their own sees both, and sheets for that shift come from their stock through a handoff "Own shift, from stock" (C3), which the stock line counts (G12). One key is filled, in the order of G21. Each section opens with a banded heading (azurite wash, azurite edge) and space above it, so a long link reads as separate sections. Why: a runner is usually a volunteer too (Dom); two links for one person would split what they need to see.
- **The old runner link (Decision G22).** The per-run link `/r/<token>` redirects to the person's own link, and the runner message (`runnerRequest`) carries the own link. Why: one link per person (G16), and the old page still deletes a run on "can't" (S11 says nothing is deleted). Cost if wrong: a runner who saved an old link lands on their own link instead, which holds the same run (Q35).
- **Petition Keeper (Decision G17).** On screen, the member who takes sheets at a drop spot is the Petition Keeper ("Bring the 10 signed sheets to Dana, the Petition Keeper, by Fri Dec 11"). The data keeps the name `taker`. Why: Dom's name for the role. The Petition Keeper is a person, not a place (Dom, 2026-12-06, thread a6b23bd7, parity B3): every line on a runner's link that says where signed sheets go names that person, "Dana, the Petition Keeper" where a keeper is on file and "the Petition Keeper" otherwise, never "your organizer"; the Done line on a pickup and the carrying note always agree.
- **Recommend someone else (Decision G18).** Each open run on a runner's link (Sheets to move near you) has "Recommend someone else" beside "I'll take it". It opens a pop-up: the group's runners, nearest first, or "Someone else" with a name, a phone if known, and a note. "Send to your organizer" asks nobody. It puts an Updates item up ("Alex recommends Morgan Fixture for Jordan's pickup") with "Make Morgan the runner" (fills the run's runner, as Choose who picks up or Choose who drops them off would) and "Call Morgan", or for a write-in "Add Sam as a person" and "Call Sam"; and on the Pipeline row it adds "Alex recommends Morgan", with Morgan listed first, marked "recommended by Alex", when the organizer chooses. A write-in is not a person until the organizer adds them. Why: the runner often knows who is free; the organizer still decides who is asked (Dom).
- **Open runs (Decision C4).** In a moved group, a drop-off answer (`saveSheetPlan` with `dropoff`) makes an open delivery `sheet_run` with no runner, dated the day asked, and a report with a pickup way back (`saveReport`) makes an open pickup run. These are what "Sheets to move near you", "I'll take it" and "Recommend someone else" list. `petitionState`, `petitionNeedsFrom` and `cancelRun` handle a run with no runner, and `cancelRun` flags, never deletes (S11). An open run shows only the street and part of town, never another volunteer's name ("Pick up signed sheets, Mock Ave NE"); once taken, the name and the full address show. Why: nothing else makes a run without a runner, so the runner's lists would be empty. Cost if wrong: runners see jobs the organizer meant to give someone in particular; "Make Morgan the runner" still decides.
- **Got it, I'll go.** Your runs has "Got it, I'll go" on each run assigned to the runner; it sets `runner_knows`, which "On the way" (G9) reads.
- **Runner stock is its own ledger (Decision C3).** Handoffs to or from a runner carry `runner_key` (a new nullable column on `handoff`). A runner's stock is blank sheets in less blank sheets out, from those rows only. Those rows never count among Who has sheets' holders or in `stopOf`'s "sheets out", so a runner's stock does not put their own shift at stop 3. Why: sheets a runner carries for others are not a volunteer's custody, and free-text handoffs could not tell the two apart. Cost if wrong: an organizer who logs stock to a runner without marking it as runner stock sees it as that runner's own sheets.
- **What you're carrying (Decision G11).** A runner's own link opens with what the record says they hold: blank sheets (the runner ledger, C3) and signed sheets, each as a sheet badge, the signed one with a graphite edge and where it came from ("10 signed sheets, from Reese, picked up Mon"). Signed sheets carry one line: "Bring the 10 signed sheets to Dana, the Petition Keeper, by <day>. Dana is at the campaign office. They count as back when Dana says they arrived." The day is the overdue days setting from the pickup. Until the keeper presses "Got them from Alex", the person stays at stop 6 and Who has sheets shows the signatures "with Alex" in the collect section (C2). Why: signatures in a runner's car are signatures in the field; nothing may treat them as back on the runner's word (P1).
- **Stock against runs (Decision G12).** Each run ahead shows the runner's blank sheets after the runs before it: "Needs 40. You have 60." in green, or "Needs 25. After Rowan's drop you have 20. Get 5 more from Dana first." in limonite, naming the Petition Keeper; the link shows no office stock. The same count shows on the plan form's runner rows ("60 blank sheets"), and a runner short for the run reads "would need 5 more". Short is a note, not a refusal.
- **A count on Done, and choosing between counts (Decision G13).** Done on a pickup asks "How many signed sheets did you get?", prefilled with the sheet count the volunteer reported (R3). When it differs, the person page and Updates show both counts as badges ("6 sheets, Shay reported, 140 signatures"; "5 sheets, Alex picked up") with "Alex's 5 is right", "Shay's 6 is right" and "A different number". Until the organizer chooses, totals use the lower count. The chosen sheet count drives sheets back; the other stays in the history with who chose and when, and Undo. The Updates item is `sheet-counts-differ`. Choosing a count clears it and leaves one line on the person page: the chosen badge, "chosen by you <when>", the other count, and Undo. "A different number" asks "How many sheets came back?" and saves that count with `count_from` `other`. Only the sheet count is chosen; the signature count stays as the volunteer reported it.
- **The volunteer's side (Decision G14).** Once a runner is named for a delivery, the volunteer's own link shows "Your sheets for <day>": the runner's first name as a giver chip, the badge "40 sheets, Thu Dec 10 to 12 Sample St NE", the primary "I got them", and the link "They haven't come". "I got them" logs the Blank sheets delivered handoff and closes the run: the one who received saying so (P1). The runner's Done does the same when the volunteer never presses it. "They haven't come" shows from the run's date on. Pressing it moves no sheets (nobody received any): it sets the run's `flag` to `not_come`, puts a red Updates item up at once ("Rowan's 40 sheets haven't come. Alex was due Thu Dec 10.") with "Call Alex" and "Choose who drops them off" (the stop 3 pop-up, G15), shows the volunteer "Thanks, we told your organizer" with the link "They came after all", and shows the runner a line on that run. Choosing a new giver closes the flagged run (flag `replaced`), so it leaves stop 3's late count and the first runner's link. "They came after all" clears the flag and shows "I got them". If the runner then presses Done, Updates shows both, as in G13. With no press from either side, the same red item comes the day after the run's date.
- **When plans change (Decision S11).** The runner's "I can't do it" clears the runner: the run goes back to "Sheets to move near you", a red Updates item says so, and the person goes back to stop 2 (a delivery) or 5 (a pickup). A booking cancelled after its delivery run is planned flags the run on Updates and on the runner's link ("Rowan cancelled. Keep the 40 sheets for another run."); a shift that moves flags it with the new day, and a plan whose delivery day is now on or after the shift day is flagged too. Nothing is deleted. In a synced group the Sheet log is never cleared by itself (W12); what a cancellation should finally mean for the workbook stays open (Q17).
- **Where a runner covers.** Only their home part of town, as now (G6). There is no setting for other parts or days; the organizer asks (Dom).

## 10. The pipeline (its own phase; can be cut)

Built last. Cutting it leaves sections 5 to 9 whole: the tags, the panels, Updates and the collect list still carry every job.

### 10.1 The Pipeline page

A new page `/pipeline`, its own tab after Schedule, organizers only. It matches the Pipeline mockup as Dom settled it on 2026-12-05: seven stops, the shift and its report as one stop, the loop from 7 back to 2, and these names: 1 "Volunteer signed up", 2 "Volunteer assigned", 3 "Sheets assigned to volunteer", 4 "Volunteer committed and with sheets", 5 "After action: Volunteer signature collection report", 6 "Sheet return planned", 7 "Signatures collected by campaign". Stop 3 is where campaign members have been assigned to get the sheets to the volunteer (10.2 rule 2); it stays apart from stop 4, the volunteer's own yes to the shift (Dom). The word for sheets is "assigned" throughout: in that rule, the stop 2 tag "No sheets assigned", and the organizer's key "Sheets are assigned".

- A first line that explains the page, with no numbers (the stops carry the counts): "The Pipeline follows each volunteer from sign-up until the campaign has their signatures. Each stop below is one step on that way. Open a stop to see who is waiting there and do the one job that moves them on. Red means someone has waited too long." (Dom) Two keys at the top right: "This week" and "Everyone" (whether stop 1 holds only sign-ups from the last 30 days, or all never placed).
- **The line:** seven stops on one track, in a well. Each stop is a dropdown, a `<details>` whose `<summary>` is a raised metal key (change 38) holding its disc, its name, its count, "Next: <the next step>", and in red, with a red dot, why people are late and how many, one line per reason, the most first: "5 not called in 3 days", "2 no report after 2 days" (Dom, 2026-12-06, from the mockup). Rows whose late words differ only by a day or a number share a reason (`lateReason` in `src/lib/schedule/pipeline.ts`). The seven share one `name`, so one is open at a time, with no script (Dom, 2026-12-05, from the mockup). Open, a stop shows:
  - the people count ("9 people");
  - the sheets at that stop: **Decision G2.** Each stop names its own paper, as the mockup does: stop 1, none out yet (people at stop 1 have no booking, so no sheets answer); stop 2, about how many are needed for their shifts; stop 3, how many are assigned and how many already in hand; stop 4, how many are out with volunteers; stop 5, how many are still in the field and the signatures reported so far; stop 6, how many sheets are to collect, by way back ("3 pickups, 1 drop at the office"); stop 7, the sheets back and the signatures in. Why: at each stop the paper that matters is a different thing, and naming which one keeps "sheets" from meaning blank paper at one stop and signatures at the next;
  - what to fix: **Decision G7 (Dom, 2026-12-05).** When anyone at the stop lacks a fact the next step needs, a limonite line under the sheets line counts them and says what is missing ("To fix before you call: 3 records. 2 have no phone or email. 1 has no part of town."), with a link "Show the <n>" to the stop list filtered to them; each such person in the three longest waits carries a limonite tag ("No phone or email"). What counts, by stop: stop 1, no phone or email, or no part of town; stop 2, the S2 gates (no address to deliver to, no phone or email, synced and no Setup form on file); stop 6, a pickup with no address. Other stops show no line, and a stop with nothing missing shows none. Limonite, not red: a gap is the organizer's to fix, not a wait gone too long, and red stays for late. Why: the organizer finds the gap before the call or the drop-off stalls on it;
  - the three longest waits, each a name, the shift or report (its day and place, "Sat Dec 12 · Fixture Park"; a place name too long for the line ends in an ellipsis, with the full name as its title and in the stop list), and how long, the late ones in red with "late" in words (never color alone);
  - "and <n> more" when there are more;
  - one key, "Open stop <n>: all <count> people", to `?stop=<n>`, which lists the whole stop below the track; on the stop already listed it reads "See all <count> below".

  The stop listed below the track is pressed in (`aria-current`) and its dropdown starts open. On a phone the track stacks into a list of the same dropdowns. Under the track, a dashed loop from 7 back to 2: "From 7, back to 2: 5 people to book again. Someone who books again starts over at Volunteer assigned."
- **The open stop** (`?stop=2`, default the stop with the most waiting too long, else 2): after its disc, "Volunteer assigned: 9 people have a spot and no sheets assigned yet", then "Shifts at a priority place (★) first, then the soonest shift. What each person told us is in color. One key moves them to Sheets assigned to volunteer." One row per person: the name (link to the person page), the shift, what they told us as a colored tag with its detail, where and when they told us (stop 2: "Rowan chose "Please drop some off" when signing up, Mon Dec 7", "on their own link" when changed later, or "on the phone with Dana" when an organizer entered it, from `answered_by` and `answered_at`, 5.1), how long they have been here (red when too long), and one key. Show 6, then "Show <n> more". **Decision G3 (Dom, 2026-12-05).** Rows are in this order: shifts at a place the week's priorities mark (the ★ the Week page and Call list use) first, then the soonest shift. Why: a priority place is where sheets matter most that week.
- **The giver (Decision G9, Dom, 2026-12-05).** Wherever a stop names who moves the paper (stop 3 and stop 6, in the dropdown and in the list), the giver shows as a chip: a graphite disc (`--section-800`, white initials) for whoever delivers or holds the paper, so they read apart from link blue and from the state colors: round for a person (a runner; the organizer, dashed and light), square for a place (a drop spot or partner group), and a dashed red "?" disc with "No runner yet" in red when nobody is named. The name in bold, then what they are in small words ("runner, NE", "partner group, front desk", "you, at the shift"). Stop 3's list adds the three steps as a bar under the giver: Assigned (named), On the way (the runner pressed "Got it, I'll go", which sets `runner_knows`; or a drop spot giver has a day recorded, shown as "Set aside at the desk Wed"), In hand (the handoff is on the record). A volunteer with their own sheets on the record has no giver chip and no steps: the green tag "Has their own sheets", the green-edged badge "20 blank sheets, on the record", and "Nobody needs to bring them" (Dom). Why: "who is bringing them" is the whole point of stop 3, and it must read at a glance, not as a line of grey text; and a person who brings their own is not someone being brought anything.
- **Keys in the dropdown (Decision G10, Dom, 2026-12-05).** A row in a dropdown whose next move is to name who moves the paper carries that key under it: "Choose who drops them off" (stop 2, a drop-off), "Choose who picks up" (stop 5, a report that said pickup with nobody named; stop 6, a pickup with no runner). The key opens the plan form (the one "Plan the drop-off" uses, with "Pick up from" for a pickup) with the runner map, the partner groups and drop spots, and the members. Naming a giver with a day gives the way back its time, so a stop 5 row moves to 6. Other rows keep no key in the dropdown; the stop list below has them. Why: assigning someone is the job at these rows, and it should not take a trip down the page.
- **Jobs open over the page (Decision G15, Dom, 2026-12-05; widened by G23).** The keys that start a job (Plan the drop-off, Choose who drops them off, Choose who picks up, Choose who receives them, Choose who hands <first> the sheets, A different number, Enter <first>'s report, Add the time, Write <first>'s check-in or the report ask, Send <first> the Setup form) open that job's page in a pop-up over the Pipeline. One-press keys that save at once ("Yes, <first> has <n>", "Delivered", "<first> has them", "Alex's 5 is right") stay form buttons with no page to open: a modal `<dialog>` with the job's own title, a Close key, Escape and the backdrop to close, focus kept inside, and full screen on a phone. Built with SvelteKit shallow routing: each key stays a real link to the job's page with `?from=<page>` (here `?from=pipeline&stop=<n>`); with script, the page's data loads into the dialog and the address changes, so Back closes it. Save closes it, refreshes the Pipeline's data, and shows the "moved to" line (proposal 5) as a toast. Without script the link opens the page as now, and its save returns to `/pipeline?stop=<n>` at that row. Keys that go somewhere to look (a name, "Open stop <n>", "See the day", "Go to <n>") stay plain links. Why: the organizer works down a list; a full page away and back loses their place.
- **Pop-ups across the organizer's screens (Decision G23).** One shared `JobDialog` component (plan Task 14) opens jobs over the page with shallow routing and `?from=<page>`, and returns to the same row. A key is a job key only when it carries an explicit `data-job` attribute, never by its label words, and `tel:` and `sms:` links are never caught. Without script the link opens the page and `safeBack` returns. One-press POST keys stay form buttons. A job form inside the dialog uses its own enhance, so a `fail()` message ("We need an address to bring them to.") shows in the dialog. It applies on the Pipeline and on the organizer screens the screen-review mockups mark: People, the person page, the Schedule day, Who has sheets, Updates, Places and the place page, Messages, Settings, Refill and Petition. The jobs these keys open, each with a `from` return through `safeBack`: the plan form, the handoff form, the book form, the call or text page, change days, add a person, bring in a list, write a message, find someone. Why: the screen-review mockups already open pop-ups on these screens, and one component with one rule keeps them alike. Cost if wrong: more pages need a `from` return than the Pipeline alone would (Q34).
- **A closing line:** "When a row is done, that person moves to 3 Sheets assigned to volunteer. 14 people are there, waiting for the check-in two days before their shift." with the key "Go to 3, Sheets assigned to volunteer".

| Stop | Who is here | Next | Waited too long (red) | Rows: tag and key |
|---|---|---|---|---|
| 1 Volunteer signed up | Not booked on any shift ahead and never booked, only cancelled bookings, or New with no logged contact (S15). | Give them a spot | Not called in 3 days (New, no contact line, 3+ days since sign-up). | Tag: "Setup form not on file" (synced, red) or what they said they can do. Key: "Send <first> the Setup form" (synced, writes the message with the group's Setup form link) or "Find <first> a spot" (`/book?person=`). |
| 2 Volunteer assigned | A shift ahead, a pencilled (Asked) booking included, with no giver named for its sheets (5.4, G8, S17). | Assign someone to give them sheets | Shift within 3 days and no sheets assigned, the fold's red rows included (S17). | Tags and keys from 5.4: Plan the drop-off · Yes, Avery has 20 · Choose who hands Jules the sheets · Ask Robin about sheets · Send Sky the Setup form · Yes, Quinn prints their own. |
| 3 Sheets assigned to volunteer | A shift ahead with a giver named (G8), and not both in hand and confirmed. | Volunteers have sheets, last check-in confirmation before they are fully committed | A handoff whose day passed a day ago and is not marked delivered. | The giver (G9), the sheet badge with the day ("30 sheets, drop Tue Dec 8"), and the three steps Assigned, On the way, In hand. Key: "Delivered" or "<first> has them" (logs the Blank sheets delivered handoff), "Ask <giver> about it" when late (writes the runner a text), "Handed over" for a member at the shift, or, once in hand, "Write <first>'s check-in". |
| 4 Volunteer committed and with sheets | Confirmed for the next shift ahead, with sheets assigned (D4's two conditions). | They're going to the shift; we need their after-shift report and a person assigned to pick their sheets up | None. | Tag: the sheet line, and "Pickup ready" when the sign-up return plan names a collector (S16). Key: "See the day" (`/schedule?day=`). |
| 5 After action: Volunteer signature collection report | From the start of a shift until the report is in and its way back names a collector (9.1, S10). | We need to have a final confirmation of how the sheets are coming back to the campaign | No report 2 days after the shift ended (synced and moved only, S12); no time, or nobody to collect, 1 day after the report. | Tag: "Ask sent Sunday", "Not asked yet", or the way back and what it lacks ("Said pickup, no time set", "Nobody to pick up yet", the red "?" chip, G9). Key: "Write the report ask" (Messages, that report message), "Enter <first>'s report", "Add the time", "Choose who picks up" or "Choose who receives them" (G10). |
| 6 Sheet return planned | A report in (S12), signatures not back (S13), and a collector named with a time: a pickup run with a runner, a drop-off with a taker, or a handover to a member (9.1, S10). In moved, also signed sheets with a runner on their way to the keeper ("with Alex", C2). | Confirm our sheet collectors received the sheets, and they are coming back to the campaign now | The planned time passed a day ago and the signatures are not back; or out longer than the overdue days setting. | Tag: the plan, in words that say whose time it is ("Alex picks up Wed Dec 9", "Lane drops at the office by Thu Dec 10"), with the collector as a giver chip (G9). Key: "Got them" (moved, the organizer; the keeper's is "Got them from Alex" on their Updates, C2), or the words to type for Picked up on or a Retriever (synced, G24). |
| 7 Signatures collected by campaign | The last shift's signatures are back (S13), or none were collected, and no shift ahead; held for `STOP7_DAYS` (S15). | Book them again | None. | Tag: "Worth going back: Yes" and the last count. Key: "Find <first> a spot". |

A person is at one stop at a time. With the petition off the line has five stops: Volunteer signed up, Volunteer assigned (next: check in), Volunteer committed, After action report (next: their report), Report in (next: book them again); the discs are numbered by position, and the loop runs from 5 back to 2. **Decision S8.** With no petition stops 3 and 6 drop, stop 5 is named "After action report", and stop 7 becomes "Report in". Why: there are no sheets to assign, return or collect, so "signature collection" and "Signatures collected by campaign" would name nothing, and the people to book again still need a stop to wait at (Q16).

### 10.2 Which stop a person is at

Worked out by `stopOf` from the person's bookings, sheet plans, reports, handoffs and runs (P4):

1. **Signatures not back come first, with no day limit.** If a shift the person held has started and its signatures are not back: stop 5 until its report is in and its way back names a collector with a time, then stop 6 (9.1). Why first: signatures in the field are the risk the whole pipeline exists for, and nobody with signatures out leaves the line.
2. **Otherwise, the next shift ahead decides.** A pencilled (Asked) booking counts as a shift ahead (S17). No giver named → 2; a giver named, and the sheets not in hand or the shift not confirmed → 3; sheets in hand and confirmed → 4. Sheets are checked first, so a person confirmed with no giver stays at 2: stop 4's name, "Volunteer committed and with sheets", holds both of D4's conditions ("committed" is the Shifts Status Confirmed, "with sheets" is in hand). A giver is named by a run planned with a runner and a date, by `sheet_plan.giver_kind` set with `assigned_at` (G8), or by the workbook (S14): Who delivers on the person's open stack, else the Shifts Deliverer. `sheetsAssigned` and `stopOf` take this as a `workbookGiver` input, in every mode that reads. A cell that still holds the app's last value for a plan that is no longer assigned does not count (W11). In hand means the record shows sheets out to them (a handoff, runner stock excluded, C3), or the giver is `own` and the organizer pressed the key that confirms it. "Prints their own" and "Has sheets" without a record wait at 2 for the organizer's key. A member who hands sheets over at the shift puts them in hand only when the shift starts, so that person goes from 3 to 5 without stop 4 (S16).
3. **Otherwise:** a past shift and none ahead → 7, held there for `STOP7_DAYS` (14, a named constant in `LATE`; Dom, 2026-12-06, the mockup's rule, was 30) from the day they reached it (S15). Only cancelled bookings, never booked, or New with no contact → 1.
4. Everyone else is off the line (an old volunteer with nothing recent). People lists them as now, with no disc.

**A shift's report is in** when any of these holds (S12): `shift_report.finished_at` is set; `booking.after_done` is set; attendance is no-show; With circulator is filled (typed, or written by W2); or a receipt exists (a Retriever, In field hands, Validated, the stack's Picked up on or Keeper received on, a done pickup, a keeper's receipt).

**Signatures are back** (stop 7) when any of these holds (S13): a Retriever is typed; In field hands or Validated is filled; the stack's Picked up on or Keeper received on is filled; or, in moved, the keeper's or an organizer's receipt is recorded (C2). A report with nothing to bring back (got none, didn't go) counts as back. A runner's Done alone does not.

**Mirror** has no plans and no reports, so stops 5 to 7 come from the workbook: stop 5 from a started shift with no With circulator and no receipt; stop 6 once With circulator is filled and the person's open stack has a Who picks up; stop 7 once a Retriever is typed or the stack's Picked up on is filled. Stops 2 to 4 read the workbook giver (rule 2) and Delivered on.

**What waits** in a person whose stop is 5 or 6 but whose next shift needs sheets: stop 2's list ends with a fold, "Also needing sheets for a later shift: <n>", listing them with the same keys. They are counted once, at their stop, but a fold row gone red ("Shift soon, no sheets") counts in stop 2's late count and in the Today line (S17).

**Time at a stop** comes from the record that put them there: the plan's `answered_at` or the booking's first history line (2), the shift's start (5), the moment the way back got its time (6: the report's save that added the time or the name, or the pickup run's planning history line), the receipt that brought the signatures back (7: the keeper's or organizer's receipt, the Retriever, or the Sheet log date). A booking Dennis typed into Shifts has no history line; its time at stop 2 starts at the read that first found it. The one stored confirmation is `sheet_plan.assigned_at`, because "Prints their own" and "Has sheets" have no other record that the organizer is satisfied. **No stage column is stored** (P4).

The decisions behind these rules:

- **Decision S12. Stop 5 and 6 are keyed on signatures not back, with no day limit, and a report counts as in from any record that shows it.** The 14 days only limit offering the report on the own link (6.1), and the "no report" late rule applies only in synced and moved groups. Why: a volunteer holding 34 signatures dropped off the line at day 15, and a person whose sheets came back without a volunteer's report sat at stop 5 for good. Cost if wrong: a group with old shifts nobody closed sees them at stop 5 until someone records the report or the receipt.
- **Decision S13. Signatures are back on any receipt the workbook or the app holds**: a Retriever, In field hands or Validated, the stack's Picked up on or Keeper received on, or in moved a keeper's receipt. Why: Dennis's custody record is the Sheet log as much as Shifts, and either one must end the line. Cost if wrong: if Dennis types Picked up on for a pickup that has not reached the campaign, stop 7 comes early (Q28).
- **Decision S14. The workbook's giver and collector count and lead.** Rule 2 takes a giver from the Sheet log's Who delivers on the open stack, else the Shifts Deliverer, in every mode that reads. In synced, the giver and collector shown and used are the Sheet log's when they differ from the app's last write, and the app's own value shows as "the app planned Alex". Why: a mirror group would otherwise sit at stop 2 in red however Dennis had typed, and the app's copy would hide his edit. Cost if wrong: if Dennis keeps a stale Deliverer, someone shows at stop 3 who has no giver (Q26).
- **Decision S15. Stop 7 holds people for `STOP7_DAYS` (30), and a person whose only bookings are cancelled is at stop 1.** Nobody with signatures out leaves the line (S12). Why: the "book them again" list shrank silently when people fell off after 14 days. Cost if wrong: stop 7 grows long if Lea wants a shorter wait (Q29).
- **Decision S16. Stop 4 can show the return already planned, and can be skipped.** A sign-up return plan with a named collector shows "Pickup ready" at stop 4. A member who hands sheets over at the shift goes from 3 to 5, and that is accepted. Why: stop 4's "next" asks for a person to pick the sheets up, which only a sign-up plan can name before the shift; and the member's handover happens at the shift itself. Cost if wrong: stop 4's count is a little lower than the people actually committed.
- **Decision S17. A pencilled (Asked) booking is a shift ahead, and the fold's red rows count as late.** Why: a pencilled volunteer still needs sheets by the day, and a later shift's "Shift soon, no sheets" was late nowhere, so the Today line missed it. Cost if wrong: a pencil-in that lapses is asked about sheets for nothing.

### 10.3 The same marker on the screens already used

No page is rebuilt. Each gets the disc, and the job screens get one closing line.

- **The stop disc** (`StopDisc`): a numbered circle in `--accent-fill` with `--accent-on-fill`, beside the name on People rows, the person page, schedule person rows, the Pipeline and Updates rows. Its accessible name is "Stop 2, Volunteer assigned". It is one meaning only (where on the line); state stays in the tag's color and words. **Decision G1.** One color for every disc, not a color per stop. Why: the app's colors already mean one thing each (green ready, amber ask, red act now, grey done); seven more colors would break that.
- **People list:** the disc beside the name, then the stop's tag. **Decision G19. People rows keep their existing keys** (Call, Text, Email, Place, After a call); the Pipeline adds only the disc and the tag, no sixth key. Why: one more key per row breaks the row's one-glance reading, and the stop's key is one press away on the person page and the Pipeline. Cost if wrong: an organizer working from People opens the person page for the stop's job.
- **Person page:** under the name, a seven-bar progress strip (done bars filled, the current bar taller; five bars with the petition off) and "2 Volunteer assigned. Next: assign someone to give them sheets." with the link "See the pipeline". When the strip (the person's stop) and the Petition sheets panel (each shift's tag) disagree, the strip leads: it is the one place that says what to do next.
- **Schedule day:** the sheet tag after the status word: "Rowan Example · Tentative · No sheets assigned".
- **After any job:** the flash note names the move: "Saved. Rowan moved to 3 Sheets assigned to volunteer. Next stop: 14 waiting for a check-in." with the key "Go to 3". When the person did not move: "Saved. Rowan is still at 2 Volunteer assigned: no runner yet." The flash type gains an optional `next` (stop, words, link); Undo stays.
- **Job screens end with "Next in the pipeline":** Messages (after the check-ins: "Next: 6 people out today"), Who has sheets, `/after`, Who to call: one quiet line naming the next stop and its count, with a link.
- **The Today panel:** one quiet line at its foot, "11 people have waited too long somewhere on the line." with the link "Open the pipeline". Nothing else on the panel changes. With nobody late the line reads "Everyone on the line is on time. Open the pipeline".

### 10.4 Modes on the Pipeline

| | Mirror | Synced | Moved |
|---|---|---|---|
| Counts and rows | From the read records. No plans or reports exist, so stop 2 rows with no workbook giver read "No answer yet", and stops 5 to 7 come from Shifts and the Sheet log (10.2, Mirror). | All. | All. |
| Keys | None. Each row ends "Change it in the workbook." | The answer keys and the keys that write the Sheet log (Sheets are assigned, Sheets are ready for <first>, Name who picks up), Ask, Write the check-in, Enter the report. A cell the app wrote shows "The app wrote this on the Sheet log" with the Circulator and date. Words to type only for the cells the app never writes: Delivered on, Picked up on, Keeper received on, Signatures counted, a Retriever, the stage moves (G24). | All. |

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
| `want_by` | text date | The day asked for ("By when?"), the shift day by default; null when not asked. |
| `pickup_at` | text | For `pickup`: the chosen drop spot, else null. |
| `return_how` | text enum `pickup`, `dropoff`, `handover`, `later` | Null when skipped. |
| `return_where` | text | Address or drop spot. |
| `answered_at` | timestamp, not null | |
| `answered_by` | text, not null | `volunteer:<person key>` or the member's email. |
| `assigned_at` | timestamp | When a giver was named (G8). |
| `giver_kind` | text enum `runner`, `spot`, `member`, `own` | Null until named. `runner` comes from a planned run (moved), or from "Sheets are assigned" with a runner's person key (synced, G8). |
| `giver` | text | The person key (runner), the drop spot, or the member's email; null for `own`. |
| `giver_day` | text date | For a spot giver, the day the sheets are set aside there ("Set aside at the desk Wed", G9). |
| `assigned_by` | text | |
| `stack_id` | uuid | The plan's `sheet_stack` (W4). Replaces the earlier `sheet_log_id` on the plan. |
| `collector`, `collect_on` | text, text date | Who picks up or takes the sheets, and the day (S10). |

**`shift_report`**, one per booking.

| Column | Type | Note |
|---|---|---|
| `booking_key` | text, not null | Unique with `org_id`. |
| `person_key`, `shift_key` | text, not null | |
| `went` | text enum `yes`, `no`, not null | The first step makes the row. |
| `signatures` | integer | Null: not said. 0: none. In synced, the count the Petition figures read when the booking's own cell is blank (R7). |
| `sheets` | integer | About how many sheets have signatures; optional (R3). |
| `busy` | text enum `busy`, `some`, `quiet` | |
| `go_back` | text enum `yes`, `maybe`, `no` | |
| `note` | text | Up to 500 characters. |
| `return_how` | text enum `pickup`, `dropoff`, `handover`, `keep`, `none`, `unsure` | `keep`: keeps the sheets for a later shift, blank or signed (R4). `none`: holds nothing. |
| `return_where` | text | Address, drop spot, the name given, or for `keep` the later booking's key. |
| `return_who_key` | text | For `handover`: the member's id chosen from the list, or a person key (R5). Only a member counts for S7. |
| `return_when` | text | As typed. |
| `places` | text | Places worth petitioning. Up to 500 characters. |
| `started_at`, `finished_at` | timestamp | `finished_at` on reaching R5. |
| `answered_by` | text, not null | |

**`sheet_stack`** (new, carries `org_id`), one per lot of paper with one person (W4):

| Column | Type | Note |
|---|---|---|
| `id` | uuid | |
| `person_key` | text, not null | |
| `sheet_log_id` | text | The Sheet log row's ID once linked or claimed; unique per org where not null. Cleared when the row stops being this person's (W5). |
| `sheets` | integer | The count planned. |
| `opened_at` | timestamp, not null | |
| `closed_at` | timestamp | Set when the stack is back or given up; an open stack has no Picked up on and no `closed_at`. |

**`handoff`** gains `runner_key` (text, nullable): set on handoffs to or from a runner, which make the runner ledger (C3). New handoff kinds: "Signed sheets with runner" (the runner's Done on a pickup, not counted as turned in, C1) and "Own shift, from stock".

**`sheet_run`** gains `taken` (integer: the count the runner typed on Done, G13) and `flag` (text: "cancelled" or "moved:<date>", S11; "not_come", G14; "replaced", when a new giver is chosen after "They haven't come"). **`run_suggestion`** (new, carries `org_id`): `id`, `run_id`, `by` (person key), `person_key` (nullable: a runner in the group), `name` and `phone` (a write-in), `note`, `created_at`, `closed_at` (set when the organizer makes someone the runner, adds the write-in, or presses Not now) (G18). **`shift_report`** gains `count_final` (integer) and `count_from` (text enum `report`, `run`, `other`), set when the organizer chooses (G13).

**`org`** gains `drop_spots` (jsonb, a list of up to 5 `{ name, taker }`, default empty; `taker` is the member who takes sheets there, or null, S10) and `print_own` (boolean, default false).

**Shifts tab:** no new columns (W1 superseded by W3). **Sheet log tab:** no new columns; the writer locates the existing headers from the last good read. **`sheet_log_open`** (new, carries `org_id`): `sheet_id`, `row`; the pre-stamped Sheet log rows with an ID and nothing else typed, replaced on each good synced read. **`sheet_run.runner`** becomes nullable, so a run can wait for a runner (S10, S11). Each Sheet log write is a `sheet_write` row like a Shifts write, holding the values written and an `about` ("Rowan's stack, 40 sheets"); the values of writes that landed are the app's last values for those cells (W7).

**Keys move with their booking.** The read's `rekey` and the booking path's `fillOpenRow` move `sheet_plan`, `shift_report` and the stack link with the booking, as they already move tokens, history, writes and messages, and `run_suggestion` follows its run. "Put me back" moves the stack link to the new booking, never copies it, so two plans never point at one Sheet log row for two people.

History: every save is `insertTracked` or `updateTracked`, so it has a history line and Undo for the organizer. `TRACKED` gains `sheet_plan`, `shift_report`, `sheet_stack` and `run_suggestion` (plan Task 1). A volunteer's report writes one history line when it is finished, not one per step: "Finley reported 34 signatures from Sample Farmers Market." with `by` `volunteer:<key>`. In a synced group, Undo of a line that queued Sheet log writes queues their reverse (W11). No cell value is logged anywhere; the outbox's `about` stays in the database.

## 12. Changes to the two-way sync spec

| There | Now | Why |
|---|---|---|
| D6: "The same reply link carries the after-event report: went or not, about how many signatures, pickup or drop-off." | The report is on the person's own link, at `/report` (R1), and adds what it was like, worth going back, the way back with when, and places worth petitioning. | The own link already proves who they are and is in every message. |
| D14: "Outcomes are written to the workbook: Status, the signatures the volunteer reported, and the pickup or drop-off answer." | The reported count goes to With circulator on the booking's own Shifts row (W2). The sheets and return answers stay in the app until a giver or collector is named (since 2026-12-09 a pickup or drop-off answer writes its request at once, `docs/decisions.md`); then the app writes the stack's Sheet log cells, and the stack's Signatures reported and Reported on (W3, W4). Attendance stays in the app. | With circulator is where Home counts signatures still out, and the Sheet log already has a column for each step a stack takes, so no new column is needed. |
| Section 6, Sheets row: "written to Sheet log when handed off". | The app writes the Sheet log row for each stack from the plan on, and its "on" dates only on a receipt; Dennis's typed values win (W3). | The Sheet log already holds a stack's whole life; keeping it complete costs no new column. |
| Section 7: the home view lists. | The lists are the Pipeline page (10), plus the Updates groups (8.4). The Today panel stays as built. | Dom, 2026-12-05. |
| D4 | Unchanged. The app shows "Sheets assigned to volunteer" separately from Confirmed. | |
| D12 | Unchanged, and enforced on planning a delivery too (S2). | |
| The built Updates items `after:<shift>`, `petition-late`, `petition-held`, `petition-deliver` | Replaced, for the same job, by the items of 8.4 (G20). | One item per job. |
| The runner link `/r/<token>` | Redirects to the person's own link (G22). | One link per person (G16). |

**Other documents this changes** (plan Task 16):

- `docs/decisions.md`: the Sheet log export notes (Plan to deliver is now written, W13), "IDs are stamped" (the app never stamps a Sheet log ID, W6), and R20 (Who delivers and Who picks up are now read as giver and collector, S14).
- `docs/architecture.md`: `/r/` (now a redirect, G22), the Sheet log notes, and a `src/lib/server/sync/` row in the module map.
- `docs/handbook.md`, the line that says Who has sheets starts with holders (8.3).
- `docs/changing-things.md`: a new task, "Change what the app writes to the workbook".

**Plan tasks this spec needs beyond the ones it names:** the place page's "What volunteers said" (6.3) and Refill's sheet tag on "on this shift" (8.1) each get a task; the plan's own "words to type" passages follow G24. The Pipeline mockup follows this spec where they differ: an open run shows no other volunteer's name (C4), stop 1 has no "said they print their own" line (G2), "Set aside at the desk" is the words for a spot giver with a day (G9), and the runner screen asks for more from the keeper, not from office stock (G12).

## 13. Edge cases

| Case | What happens |
|---|---|
| **No answer** to the sheets question | Tag "No sheets assigned", amber; red "Shift soon, no sheets" within 3 days; stop 2 late; the reminder carries the question; Updates `sheets-none`. The shift goes ahead: nothing blocks the booking. |
| **No report** | Stop 5; the "How did it go?" message is offered for 3 days; at 2 days stop 5 is late (synced and moved) and Updates `report-missing` offers "Enter Robin's report". After 14 days the own link stops asking, and the person stays at stop 5 (S12). Signatures unknown: With circulator is not touched. A no-show recorded on `/after`, a Retriever, or a receipt counts as the report (10.2). |
| **Wrong count** | The volunteer changes it until custody moves (R6); each change rewrites With circulator (expecting the app's last value, W7) and the history keeps each. When a runner's sheet count differs from the volunteer's, the organizer chooses (G13). The organizer can correct it on `/after` (moved) or the person page (synced and moved). |
| **Went but got none** | R2's "I got none" saves 0. With circulator is written 0 (Dennis sees the report came in); nothing is added to the signatures collect list. R4 asks whether they still have the blank sheets; "keep" leaves the sheets out on the record and preselects "Has sheets" on the next booking; "give them back" makes a blank-sheets return (C5). Stop 7 once the report is in. |
| **Didn't go** | Attendance no-show (app only). No count, no write. R4 asks about sheets held. R5 offers another shift. Stop 7, with "Didn't go" as its tag. Blank sheets to give back are a job on Updates and Who has sheets (C5), not a pipeline stop. |
| **Pickup address missing** | On S2 and R4 the address field under the pickup or drop-off row is required; the volunteer can pick another way. A plan saved by an organizer without one shows red "No address" and planning the run refuses (S2). |
| **Sheets already held** | Record shows sheets out: S1 says "Our record says you have 10 sheets." and the person's sheets are assigned at once. Record shows none: the claim is shown, never logged (P1), until the organizer presses "Yes, Avery has 20" (app only in synced, W9). |
| **Says has sheets, but the record shows more than they say** | Both shown on the person page: "Avery says about 20. The record shows 40 out since November 28." No item; the next pickup settles it. |
| **A group of several at one event** | Each volunteer reports their own count, so the total is right however the paper moved. "I already gave them to someone: Casey" groups the collect rows under Casey (9). One pickup covers them; Got them from Casey (moved) moves every grouped count. A group that takes sheets as one (the 80 sheets case) is given them only through one named person on People with an address and a phone (S2); the plus-one field covers helpers who take no spot. |
| **Several spots booked at once** | One sheets answer for all, saved per booking, and one stack (W4): one Sheet log row, whose Signatures reported is the sum of the shifts' reports. One drop-off covers every shift until the sheets are back. |
| **Volunteer cancels after answering** | The plan stays with the cancelled booking. "Put me back" moves its stack link to the new booking. A `sheet_request` made from it (moved) stays on the waiting list until the organizer takes it off; Updates says "Rowan cancelled. A drop-off is still waiting." In synced, the stack is never cleared by itself: Updates offers "Clear the app's cells" or "Keep it" (W12). |
| **Two people, one Sheet log row** | Dennis sorts the visible columns, or types Morgan's stack into a row the app had linked to Rowan. The next read finds a Circulator that is not Rowan: the link is dropped, Updates says "Rowan's stack on the Sheet log changed", and nothing is written until "Link again" (W5). |
| **A copied Sheet log row** | Two rows share an ID: Problems lists `same-id-twice`, writes to that ID are held, and the app never re-stamps the copy (Q37). |
| **No open Sheet log row left** | The claim is held; Problems says "Add Sheet log rows with IDs (no open row left)" (W6). |
| **The runner has the signatures, the keeper does not yet** | Moved: stop 6, "with Alex"; not counted as turned in until "Got them from Alex" (C2). |
| **The group changes mode** | See 5.7. |
| **The fallback booking** (synced, no link) | No sheets question (S1). The organizer asks when checking the booking. |
| **A synced row with no ID** | Nothing is queued; the collect row shows "Type 34 in With circulator on Finley's Shifts row." |
| **Dennis typed a different count** | No write (W2); Updates `count-differs`. The workbook's number is the one Home and the app count. |
| **Retriever already typed** | The report is locked; the own link shows "Picked up on Sunday. Thank you." (R6). |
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
| Q8 | The late rules: not called in 3 days, shift within 3 days with no sheets, no report after 2 days (synced and moved), a way back with no time after 1 day (stop 5), a pickup with no runner after 1 day and a planned return not done a day after its time (stop 6). Right numbers? | Lea | As written; each is a named constant in `LATE`, with `STOP7_DAYS` (Q29). |
| Q9 | Does the report reach the volunteer by the organizer's message alone, or should the reminder already say "After the shift, tell us how it went"? | Lea | The message alone (one ask, at the right time). |
| Q10 | A stored stage was considered and rejected (P4). Confirm. | Dom | Derived. |
| Q11 | The one restructure: Who has sheets reordered into before, after and expected sections above the holders (8.3). Confirm. | Dom | Built as proposed. |
| Q12 | Should "What volunteers said" on a place (busy, worth going back) feed the Priorities or the open spots ranking? | Dom and Lea | Shown on the place only. |
| Q13 | Stop 1 under "This week": sign-ups from the last 30 days. Right window? | Lea | 30 days; "Everyone" shows all never placed. |
| Q14 | Does a handover to a named person count as a planned return (stop 6) at once, or only once an organizer has spoken to that person? | Lea | At once for a member chosen from the list (S7, R5); a typed name waits for a collector. |
| Q15 | For a pickup, is the volunteer's "good time" enough as the time, or must the organizer set one when planning the run? | Lea and Dennis | Moved: the run's date. Synced: the volunteer's time (9.1). |
| Q16 | With the petition off, is "Report in" the right name for the last stop, where people wait to be booked again? | Dom | "Report in" (S8). |
| Q17 | When a volunteer cancels a shift whose sheets are planned or already out, what happens to the run, the sheets, and the workbook's rows (Shifts, Sheet log)? | Dom, Lea and Dennis | Open. S11 flags the run and keeps every record. In synced the app never clears the Sheet log by itself: Updates offers "Clear the app's cells" (guarded) or "Keep it" (W12). |
| Q18 | Which Sheet log columns are green? Dom: Dennis types in every green one. The design assumes every column W3 writes is green and protects each the same way. | Dennis | Every W3 column treated as typed by Dennis. |
| Q19 | Answered (2026-12-05): should the app add a Sheet log row when no pre-stamped open row is left? | Dom | No. The claim is held and listed on Problems until Dom stamps more rows (W6). |
| Q20 | How are the Sheet log's S-numbers made: typed, a formula, or a script? | Dennis | The app never makes or changes one (W6). |
| Q21 | Do you copy rows to start a new stack, or sort the Sheet log (the whole sheet or a selection)? | Dennis | A copied ID is listed as `same-id-twice`; each read checks every stack's Circulator and drops a link that no longer matches (W5). |
| Q22 | Are Who delivers and Who picks up dropdowns that reject other input? What is on the list? | Dennis | The app writes the workbook's own words, "Volunteer picks up" and "Volunteer drops off", else a display name (W8); a refused write is tried again, then listed as not written. |
| Q23 | Is there a totals row, or a formula in Sheets, Due back or the ID column? | Dennis | No effect on claims, since the app never appends (W6); a formula cell is tried again, then listed as not written. |
| Q24 | One stack per person until the sheets come back, or one per shift? | Dennis | One per lot of paper with one person; a new booking joins the open stack (W4). |
| Q25 | Do you type volunteer phone reports as an "Estimate" row on Home data? | Dennis | W2 writes With circulator as designed; an Estimate row for the same signatures would count them twice on Home. |
| Q26 | Do you keep both Shifts Deliverer and Sheet log Who delivers? Which should the app trust? | Dennis | Who delivers on the open stack first, else Deliverer (S14). |
| Q27 | Should a stack exist for someone who prints their own, or has their own? | Dennis | No; app only (W9). |
| Q28 | Does "Signatures collected by campaign" (stop 7) mean the Petition Keeper has them, or the runner? | Lea | The keeper or an organizer (C2); in synced, any receipt Dennis types (S13). |
| Q29 | How long should someone with no shift ahead wait at stop 7 before leaving the line? | Lea | `STOP7_DAYS`, 30 (S15); nobody with signatures out ever leaves (S12). |
| Q30 | After "I got none" or a no-show, is getting the blank sheets back a job, or only custody on Who has sheets? | Lea | A job: an Updates item and a Who has sheets section (C5). |
| Q31 | May a volunteer with signatures keep the sheets for their next shift? | Lea and Dennis | Yes, when a later booking exists; that shift's report is the way back (R4). |
| Q32 | On the moved sign-up page, may a drop-off address be accepted for someone matched by email or phone? | Lea | Only for a new person (S18). |
| Q33 | In a synced group, should Undo reverse the workbook cells, or be refused for lines that wrote them? | Dom | Reverse, through the same guards (W11). |
| Q34 | Pop-ups on every organizer screen the screen-review mockups mark, or on the Pipeline only? | Dom | Every marked screen, through one `JobDialog` (G23). |
| Q35 | Retire the per-run `/r/` link? | Dom | It redirects to the own link (G22). |
| Q36 | Which single key leads the own link when a report, a delivery and a run are all due? | Dom | Report, then "I got them", then Done, then the open spots (G21). |
| Q37 | May the app re-stamp a copied Sheet log row, as it does on Shifts? | Dom and Dennis | No; the copy is listed and its writes held (W5). |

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
| W4 | The stack, not the booking, is the Sheet log unit: a `sheet_stack` per lot of paper, linked before a row is claimed, with Signatures reported summed over its bookings since Delivered on. | 5.5, 11 |
| W5 | Each Sheet log write expects the stack person's Circulator; a read that finds another drops the link and asks "Link again"; held or `no-row` claims release it; `same-id-twice` is listed; no re-stamping. | 5.5 |
| W6 | No Sheet log append: with no open row left the claim is held and listed on Problems (answers Q19). | 5.5 |
| W7 | Writes compare with the outbox's `same`, expect the last read plus landed writes, and replace an untried write only in one conditional update; a formula cell is tried again, then listed as not written. | 5.5 |
| W8 | The app writes the workbook's own words ("Volunteer picks up", "Volunteer drops off"), the keeper's display name, and Due back only from a pickup day the organizer chose. | 5.5 |
| W9 | No Sheet log stack for giver `own`. | 5.5, 5.4 |
| W10 | When W2 skips With circulator, W3 skips Signatures reported; both freeze once custody moves. | 5.5, 6.3 |
| W11 | Undo in synced queues the reverse Sheet log writes through the same guards; a refused reverse leaves Dennis's words and says so. | 5.5, 11 |
| W12 | A synced cancel or move never clears the Sheet log by itself: Updates offers "Clear the app's cells" or "Keep it"; late delivery days are flagged. | 5.5, 9.2 |
| W13 | Mode changes keep every record and change only who writes; the export writes stacks and runs into the Sheet log sheet. | 5.7 |
| W14 | Optional Sheets plan and Return plan columns on Shifts carry the plan both ways, one dropdown word each; the newest change that reaches the workbook wins, and a note typed by hand is never written over (Dom). | 5.5 |
| W15 | Since the pipeline restructure (2026-12-08): the after-shift check-in (the volunteer's report or the organizer's After a shift) writes Shifts Status **Went** or **No-show** on the booking's own row, only over Tentative or Confirmed; any other word is left as typed by hand. The report's count goes to Shifts Signatures reported (With circulator until the rename) and is skipped once the stack's Sheet log row has Signatures counted; W3 no longer writes Signatures reported, Reported on, Petition Keeper or Keeper received on. W14's plan words are no longer written; Shifts Stack ID is. | 2026-12-08 change list |
| R1 | The report is on the own link, not a new token. | 6.1 |
| R2 | A finished report marks the after-record done. | 6.3 |
| R3 | The report asks about how many sheets have signatures (optional); G13 compares sheet counts. | 6.2 |
| R4 | A volunteer with signatures may keep the sheets for a later shift; that shift's report is the way back. | 6.2, 9 |
| R5 | R4 offers "I'll hand them to <member> at the shift" from the member list; only that counts for S7. | 6.2, 9.1 |
| R6 | The report locks once custody moved (Retriever, In field hands, Validated, Picked up on, Keeper received on, a done run). | 6.1 |
| R7 | In synced the reported count lives on `shift_report`, and the Petition figures read it when the booking's cell is blank. | 6.3 |
| C1 | In a moved group, the campaign's receipt (keeper, organizer, `/after`) moves the count to In field hands and fills the Retriever; a runner's Done does not. | 9 |
| C2 | Custody in moved runs volunteer, runner, Petition Keeper; stop 7 means the keeper or an organizer has them; the keeper's "Got them from Alex" is on their Updates; three receipt names (`receiveSigned`, `gotBlank`, `keeperReceived`). | 9 |
| C3 | Runner stock is its own ledger (`handoff.runner_key`), kept out of holders and out of `stopOf`'s sheets out. | 9.2, 11 |
| C4 | In moved, a drop-off answer and a pickup report make open runs with no runner; an open run shows the street and part of town only until taken; `cancelRun` flags, never deletes. | 9.2 |
| C5 | Blank sheets coming back are a job: an Updates item, a Who has sheets section, and a mismatch item. | 9.1, 8.3, 8.4 |
| G1 | One color for every stop disc; state stays in the tag. | 10.3 |
| G2 | Each stop dropdown names its own paper, as the mockup does: sheets needed, assigned, out, in the field, to collect, back. | 10.1 |
| G3 | The open stop lists shifts at a priority place first, then the soonest shift (Dom). | 10.1 |
| G4 | Where a person needs sheets (stop 2), the count shows as a sheet badge: a small stack of paper, the number large, what the number is and who moves the paper, in words ("40 sheets needed, we drop them off"; never "to drop off", which reads as sheets the volunteer already holds), with one quiet colored edge (azurite to arrange, limonite for a count the volunteer gave that nobody has put on the record). Red stays for late only (Dom). | 10.1 |
| G5 | "Plan the drop-off" and "Plan the pickup" open the plan form with "Who goes?" as a small map of the four parts of town (the volunteer's part shaded, each runner a dot) above the runners, nearest first: same part, then next part over, then across town. Each runner row shows their part of town, blank sheets in hand and runs this week. Runners are the people marked "Can deliver and pick up petition sheets"; their part is People's home quadrant (Dom). | 10.1 |
| G6 | A runner's own link (a person marked "Can deliver and pick up petition sheets") shows "Your runs" and "Sheets to move near you": runs ahead with no runner, their part of town first, each with "I'll take it". The list shows the street and part of town, never the house number or another volunteer's name, until they take it (C4). Taking one is first come, shown on Updates with Undo. The runner message carries this link. Moved groups only (Dom). Plan Task 12a. | 9 |
| G7 | Each stop's dropdown names the records missing what its next step needs (stop 1: phone or email, part of town; stop 2: the S2 gates; stop 6: pickup address), in limonite with "Show the <n>", and tags those people in its three longest waits (Dom). | 10.1 |
| G8 | Stop 3 means a giver is named: a runner, a drop spot (the office or a partner group), a member at the shift, or their own sheets. Every key from 2 to 3 names one; stop 4 needs the sheets in hand as well as confirmed (Dom). | 5.4, 10.2, 11 |
| G9 | The giver shows as a chip with a graphite disc (round for a person, square for a place, dashed red "?" for nobody) on stops 3 and 6; stop 3's list adds Assigned, On the way, In hand. Their own sheets show as a green tag and badge, with no chip (Dom). | 10.1 |
| G10 | A dropdown row that needs a giver named carries its key: "Choose who drops them off" (2), "Choose who picks up" (5 and 6), opening the plan form with runners, partner groups, drop spots and members (Dom). | 10.1 |
| S10 | Stop 6 needs a named collector: a runner on a pickup run, the drop spot's taker or a named member for a drop-off, or a member for a handover. The volunteer's place and time alone stay at stop 5 (Dom). | 9.1, 10.1, 11 |
| G11 | A runner's own link shows what they carry, blank (the runner ledger) and signed; signed sheets stay with the runner on the record until the keeper's "Got them from <runner>" (Dom). | 9.2 |
| G12 | Each run shows the runner's blank stock after the runs before it, and a shortfall in limonite: "Get 5 more from Dana first", naming the keeper; no office stock (Dom). | 9.2 |
| G13 | Done on a pickup asks for a sheet count; when it differs from the report's sheet count the organizer picks which is right (`sheet-counts-differ`), and the choice drives sheets back (the lower count until then); signatures stay as reported (Dom). | 9.2, 9 |
| G14 | The volunteer's own link shows who brings their sheets and when, with "I got them" (logs the handoff, closes the run) and "They haven't come" (a red Updates item at once, no sheets moved); a new giver closes the flagged run, and "They came after all" clears the flag (Dom). | 9.2 |
| G15 | Job keys on the Pipeline open the job in a pop-up over it (shallow routing, a modal dialog, Back closes); without script they open the page and return to the row; one-press keys stay form buttons (Dom). | 10.1 |
| G16 | One personal link per person; its sections follow what the person does (volunteer, runner); a Petition Keeper, a member, gets "Sheets coming to you" on Updates (Dom). | 9.2 |
| G17 | On screen the drop spot's taker is the Petition Keeper (Dom). | 9.2 |
| G18 | "Recommend someone else" on an open run: a runner names another runner or writes someone in; it reaches Updates and the Pipeline, and only the organizer asks or books (Dom). | 9.2 |
| G19 | People rows keep their keys; the Pipeline adds only the disc and tag; the person page strip leads when it disagrees with the panel. | 10.3 |
| G20 | One Updates item per job: the new items replace the built ones for the same job; G13's item is `sheet-counts-differ`; "Sheets to distribute (next 7 days)" is named alike on Updates and Who has sheets. | 8.4, 8.3 |
| G21 | The own link has one filled key: a report due, then "I got them", then Done on the next run, then the open spots. | 6.1 |
| G22 | `/r/<token>` redirects to the own link; the runner message carries the own link. | 9.2 |
| G23 | Pop-ups on every organizer screen the screen-review mockups mark, through one `JobDialog`, chosen by `data-job`, with `safeBack` without script. | 10.1 |
| G24 | In synced, words to type only for cells the app never writes; a cell the app wrote says so, with the Circulator and date. | 8.3, 10.4 |
| S11 | "I can't do it" puts the run back in the open list and the person back a stop; a cancelled or moved shift flags its run; nothing is deleted; in synced, W12 until Q17 is answered (Dom). | 9.2 |
| S12 | Stops 5 and 6 are keyed on signatures not back, with no day limit; a report counts as in from any record that shows it; the 14 days only limit the own link's offer. | 10.2 |
| S13 | Signatures are back on a Retriever, In field hands, Validated, the stack's Picked up on or Keeper received on, or a keeper's receipt; mirror derives 5 to 7 from Shifts and the Sheet log. | 10.2 |
| S14 | The workbook's giver (Who delivers, else Deliverer) counts in every mode that reads, and in synced the Sheet log's giver and collector lead. | 10.2, 5.4 |
| S15 | Stop 7 holds people for `STOP7_DAYS` (30); only cancelled bookings means stop 1; nobody with signatures out leaves the line. | 10.2 |
| S16 | Stop 4 shows "Pickup ready" for a sign-up plan with a named collector; a member's handover at the shift goes 3 to 5. A volunteer at stop 4 who chose a pickup with nobody named has "Choose who picks up" (synced: "Name who picks up"), the same form as stop 5, so the pickup is settled before the shift (Dom, 2026-12-06, mockup c69b68e2). | 10.1, 10.2 |
| S17 | A pencilled (Asked) booking is a shift ahead; the fold's red rows count in stop 2's late count and the Today line. | 10.2 |
| S18 | On the moved sign-up page a drop-off address is accepted only for a new person. | 5.1 |
| S19 | Decided 2026-12-06 (Dom): stop 6's next line keeps "and they are coming back to the campaign now"; G9's graphite stays, with no new palette color; a runner's run has no call link. | 10.1, 9.2 |
| S20 | Decided 2026-12-06 (Dom): the Petition pages get a Runners tab, beside Who has sheets, for organizers. One row per runner (People, Can deliver and pick up petition sheets, not archived): part of town; blank sheets on hand from the runner ledger ("No blank sheets on record" when none was ever logged, "Out of blank sheets" when it ran out); signed sheets held, from whom and since when, read with `signedHeld`, the same rule as What you're carrying; this week's runs as open (including late ones carried over) and done; red lines for a hand-in past the overdue days or a run past its date. One key per row, the first that applies: Ask <runner> to hand in <n> signed; Ask <runner> about <volunteer>'s drop or pickup (late); Ask <runner> about <volunteer>'s drop (said not to have come); Plan a run for <runner> when they have no runs this week and no blank sheets. Late rows first, then not-come, then by name. Code: `runnerRows` in `src/lib/server/app/runners.ts`. | 9.2, 8.3 |
| S21 | Decided 2026-12-06 (Dom): Done on a runner's link asks a sheet count only. A pickup asks "How many signed sheets did you get?" (G13), with no signature count: signatures come from the volunteer's report and the Petition Keeper's count, and no total read the runner's guess. A delivery records the planned count; "Dropped a different number?" opens the field, already filled in, and a delivery with no planned count shows it open. | 9.2 |
| S7 | A handover to a member chosen from the list moves to stop 6 at once; to anyone else it waits for a collector. | 9.1 |
| S9 | Superseded by S10. | 9.1 |
| S8 | With the petition off: five stops, stops 3 and 6 drop, the last is "Report in". | 10.1 |
| N1 | The volunteer sees "Your signature collection report"; the organizer sees the stop's full name. | 6 |
| - | Who has sheets is reordered into pipeline order (the one restructure). | 8.3 |
| - | The Today panel gets one line and nothing else. | 10.3 |
