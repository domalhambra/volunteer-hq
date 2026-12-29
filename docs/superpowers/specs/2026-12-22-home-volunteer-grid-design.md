# Home as a volunteer grid

Status: approved by Dom on 2026-12-22. Built on the Sandbox and then on Live the same day, both on Dom's word. Plan: `docs/superpowers/plans/2026-12-22-home-volunteer-grid.md`.

Mockup, the authority for layout and clicks: `docs/superpowers/mockups/2026-12-22-home-volunteer-grid/s/proposed-home-volunteer-grid.html`. This page is the authority for rules and words. If they disagree, ask Dom.

## Why

Home is arranged by task: calls, sheets, shifts. One volunteer can be in three sections or in none. Many active volunteers were nowhere on Home. The organizer has to put each person's story together alone.

Dom wants Home to show exactly where each volunteer is, what they have done, and what the organizer does next.

## Goals

- One row for each volunteer. Nobody is in two rows.
- Every row says where the person is and what the organizer does next.
- The list is short enough to finish. It never runs dry while people are waiting.
- One tick shows everyone.

## Non-goals

- No change to the app, its organizer pages or what volunteers see.
- No new columns on People, Shifts or Sheet log, and no new status words.
- No dropdowns or link rows on Home. The one new control is a checkbox.
- No VHQ 2.0 work. That product has no spreadsheet.

## Anti-goals

- A person disappears because of a date the organizer typed.
- People who did not answer hold the list, so others never get a turn.
- Something the volunteer must do hides something the organizer must do.
- The list looks complete when it has been cut short.

## What Dom decided (2026-12-22)

| Decision | Note |
|---|---|
| Build it for the current campaign, Sandbox first. | This is a structure change during the lock (2026-12-13 to 2027-01-03). Dom's request is the go-ahead. |
| In motion shows 6 people, To call 4 and To book 6. When one is finished, the next moves up. | Changed 2026-12-29: In motion grows to 17. See **The order**. |
| Priority people and people whose follow-up is due come first, then the most recently onboarded. | |
| One tick, **Show everyone**, opens the rest. | It changes Home for everyone who has the sheet open. |
| A later **Follow up on** date does not hide a person. | It does today, in the call list. Dom: that would confuse the organizer. |
| Someone who is onboarded with no shift booked is the organizer's move, from the first day. | |
| Leave **Signatures collected** alone, on the Sandbox and Live. | No edit to its rows (3 to 8), formulas, notes, colours or size. |
| New volunteers to call, Volunteers to call, Petition sheets and This week are hidden, below the grid. | They keep their checkboxes under **Show on Home**. Nothing is deleted. |

## Approaches

1. **One row per person, six steps across (picked).** It shows the past, the present and the next action together. It needs the most width.
2. A column of names under each step. Good for counts, but a name alone cannot say what was done or what to do next.
3. Pick one person and see their whole history. The most detail, but the organizer must already know who to look for, and does not use dropdowns on Home.

To keep the list short, a cut-off date (onboarded or active in the last 7 days) was considered. Stalled people would never come back, and people with no recorded date would vanish. With a few at a time, they rank lower and still get their turn.

## What Home shows, top to bottom

1. Signatures collected. Do not touch it, on the Sandbox or Live. The mockup shows a simplified copy, only for its place on the page.
2. **Volunteers**, new: the grid.
3. **Everyone else**, new: hidden until Show everyone is ticked.
4. Unassigned shifts to fill, unchanged.
5. The four hidden sections, All shifts, Signature counts and Settings, in their order today. To do today is above the grid and stays hidden, as it is now on Live.

Columns, at Home's widths today:

| Column | Holds |
|---|---|
| A | Volunteer. A ★ before the name means Priority 1. |
| B to G | The six steps, in Dom's words: To call, To book, Needs sheets, Going to a shift, Need After-Shift Report, Collect their sheets. A long name wraps to two lines. The number of people on each step is above its name. The cells say what happened in full words, on two lines when needed, so every row in the grid is 36 pixels high. Keep a month and its day on one line. Do not widen the columns: Signatures collected shares them. |
| H and I | Do next |
| P | Phone |
| Q to S | Email. A missing phone or email is red. |
| T to V | Your Next step note: People **Next step**, as written. |

P to V are seven new columns at the right edge of Home, 100 pixels each. Columns J to O are hidden: they hold the working formulas of Unassigned shifts, so they stay hidden, and on screen P sits right after I. The mockup shows these columns as J to P.

Each step's cell shows its own state, so a person can have a yellow step and a blue one in the same row. They count once, at the step Do next is about. There are three marks, each with a colour: ✓ green for done, ● yellow for the organizer's move, ● blue for waiting on the volunteer. The mark and the words carry the meaning without the colour. The heading row and its counts are near-black (`#202124`) with white text, the same for every column, so colour only ever means one of the three marks. A solid line (`#94A3B8`) runs down both sides of every step column, through empty cells too, so each step reads as one column. A thin line separates the volunteers; there are no stripes.

## Who is in the grid

- Everyone on People with a name.
- Not in it: **Volunteer prospect** `N`, or Status `Currently Uninterested`. Exception: if that person still has a shift, a report or sheets open, they show under In motion until it is closed.
- **Collect signatures** `No`, already called, with nothing open: listed under Helping another way, inside Everyone else, and not counted in To book. Someone new who said No still gets their onboarding call first.

## Which step a person is on

Look for something the organizer must do first. Only when there is nothing, show what the volunteer is doing. Use the first rule that fits.

| Order | Step | When | Whose move |
|---|---|---|---|
| 1 | Need After-Shift Report | A shift from 2026-12-11 on, two or more days ago, has no result. | The organizer |
| 2 | Needs sheets | A Sheet log row says Need sheets, or says Drop-off/pickup scheduled and its date has passed or **Who delivers** is blank. | The organizer |
| 3 | Going to a shift | A shift today or later says Tentative, or has a name and no Status. | The organizer |
| 4 | Collect their sheets | A Sheet log row says Due for pickup, Shift cancelled, sheets out, or Collected. Or it says Collection scheduled and its date is today or past, or **Who collects** is blank. | The organizer |
| 5 | The step below that fits | A follow-up is due, and one of rules 6 to 9 fits. Do next: Call: follow-up was due Dec 20. | The organizer |
| 6 | Needs sheets | A handoff is set for today or later, with a name. | Waiting |
| 7 | Going to a shift | A shift today or later says either Confirmed word. | Waiting |
| 8 | Need After-Shift Report | Yesterday's shift has no result. | Waiting |
| 9 | Collect their sheets | Sheets are In use, or a pickup is set for a later day, with a name. | Waiting |
| 10 | To book | Status is either Onboard Call Done word, or the person has been out before. | The organizer |
| 11 | To call | Everyone else: Status is Filled Out Onboard Form or blank. | The organizer |

- **No result** means the shift's Status is Tentative, either Confirmed word, or blank with a name.
- **Been out before** means a shift marked Went, or any shift before 2026-12-11 that was not a No-show, Cancelled or Rescheduled. That is the date Home uses today. Earlier shifts are in the organizer's own signature count and ask for nothing.
- A No-show or a cancelled shift sends the person back to To book, or to To call if they were never called and have never been out.
- With several open at one step, use the oldest and say how many: `2 with no result`.

## What each row says

| Step | The step's cell | Do next |
|---|---|---|
| To call | `Filled out form Dec 21`, or `Added by hand, no form` | Call. With no phone: Email for a phone number. With neither: Add a phone or email on People. |
| To book, never been out | The latest of `Filled out form Dec 16` and `Last called Nov 29`, or `No form or call date` | See the booking link table below |
| To book, been out | `Last shift was Dec 17` | See the booking link table below |
| To book, after a No-show or cancelled shift | `No-show Dec 19`, `Cancelled Dec 26` | See the booking link table below |
| Needs sheets, no date | `Needs 10 sheets` | Set a handoff date → Sheet log |
| Needs sheets, date set, no name | `Handoff Wed, Dec 23` | Name who delivers → Sheet log |
| Needs sheets, date passed | `Handoff was Dec 20` | Handed over? → Sheet log |
| Needs sheets, date set | `Handoff Wed, Dec 23` | Nothing: handoff Wednesday, with the name |
| Going to a shift, Tentative | `Sat, Dec 26, 10am?`, then the place | Call to confirm → Shifts › Status |
| Going to a shift, no Status | `Sat, Dec 26, 10am?`, then the place | Pick a Status → Shifts |
| Going to a shift, Confirmed | `Sat, Dec 26, 10am`, then the place | Nothing: going out Saturday |
| Need After-Shift Report, yesterday's shift | `No result yet` | Nothing: ask tomorrow |
| Need After-Shift Report, two or more days ago | `No result yet` | Ask how it went → Shifts › Status |
| Collect their sheets, In use | `Has 10 sheets` | Nothing: due back Dec 28 |
| Collect their sheets, due, no pickup date | `Due Dec 20` | Set a pickup date → Sheet log |
| Collect their sheets, shift cancelled | `Has 10 sheets` | Get them back → Sheet log |
| Collect their sheets, pickup set, no name | `Pickup Dec 28` | Name who collects → Sheet log |
| Collect their sheets, pickup set for later | `Pickup Dec 28` | Nothing: pickup Monday, with the name |
| Collect their sheets, pickup today or past | `Pickup Dec 20` | Picked up? → Sheet log |
| Collect their sheets, Collected | `Collected Dec 21` | Count them → Sheet log |

**Due** comes from Sheet log **Due for pickup**, which fills itself. **Pickup** comes from **Collection scheduled**, which is typed.

**Booking.** Volunteers book themselves on their Volunteer Scheduling Page. Their own link is in People **Web app link**, and a booking made there reaches Shifts by itself, so the person moves to In motion with nothing typed.

| In To book, when | Do next |
|---|---|
| Email Status says Welcome Sent or Scheduling link | Link sent: offer help booking |
| No record of the link being sent, and there is an email | Send their booking link |
| No email, and there is a phone | Text their booking link. If **OK to text** is No: Call, and book for them |
| Neither | Add a phone or email on People |

If the organizer books someone by phone, their name and a Status go on Shifts. A link the organizer sent from their own email leaves no record in Email Status.

For Priority or a due follow-up, Do next gives the reason: `Call: Priority 1`, `Priority 1: send booking link`, `Call: follow-up was due Dec 20`.

**Done steps show ✓ only when the sheet says so.** A blank cell means nobody has recorded it.

| Step | ✓ when | Says |
|---|---|---|
| To call | Status is either Onboard Call Done word, or the person has had a shift | |
| To book | There is a shift behind this row | Its date |
| Needs sheets | The stack is out or back, or the shift says Confirmed with sheets | `10 sheets`, or `Has sheets` |
| Going to a shift | The shift is marked Went, or its day has passed with no result yet | Its date |
| Need After-Shift Report | The shift is marked Went | `42 signatures`, or nothing when none were reported |

These facts come from the shift or stack Do next is about. If it is about neither, use the next shift, or else the last one.

Each group heading says who these people are first, then how a person leaves the group:

- **TO CALL: next 4 of 15.** They filled out the onboarding form, or were added by hand, and are waiting for a call. After you talk, set People › Status to Onboard Call Done, Send Welcome: that emails their booking link. No answer? Fill in People › Last contact, and the next person moves up.
- **TO BOOK: next 6 of 34.** They have had their onboarding call and have no shift booked. Send their booking link (People › Web app link). Once they book, they move to In motion. Not yet? Fill in People › Last contact, and the next person moves up.

## The order

**In motion** comes first and shows everyone in it, up to 17 (2026-12-29; it was six). Past six, each extra row comes from the lists below: first the grey rows, then To book, never under three, then To call, never under two. The organizer's moves are on top, by the date in the step's cell, oldest first; a row with no date there uses its shift's date. People the organizer is waiting on are below. Priority does not change this order. With more than 17, the heading says so: `IN MOTION: first 17 of 19. The rest are under Show everyone.` If any of the rest are the organizer's move, it says that instead: `IN MOTION: first 17 of 20. 2 more are your move: tick Show everyone.` People with a confirmed shift are then the first to drop off, and the Calendar's list still has them.

The heading **Going to a shift** opens the Calendar, which lists everyone booked with the same Do next words.

**To call** shows four and **To book** shows six, in this order:

1. **Follow-up due**, oldest first: **Follow up on** is today or earlier, and **Last contact** is blank or before that date.
2. **Priority 1, then Priority 2.** Inside each, never called first, then called longest ago.
3. **Not called since they arrived**, newest first. They arrived on the latest of their form date and the last time they went out. With no date and no Last contact, they come last in this group.
4. **Called since then**, longest ago first.

So a call sends a person to the back of the line, and everyone gets a turn. Tried on real numbers, working through both lists once a day with nobody booking: everyone in both lists is reached in about a week.

**Called lately.** When **Last contact** is today or in the two days before it, the person leaves the list's four or six and sits just under them in grey: `Last called Dec 21`, `Resting until Dec 24`. The next person moves up. Up to three show in each group, latest first; more are under Show everyone. This includes the onboarding call, since Last contact cannot tell a no answer from a good talk. A due follow-up ends the rest early.

**Away until** today or later: the person is not in the four or six. They are under Show everyone with `Away until Dec 28`. A due follow-up overrides this too, as it does today.

A **Follow up on** date in the future changes nothing in the grid until that day. The emails script writes a date there for a shift with no report, and clears it when the report comes in, so it does not need a rule here.

**Everyone else** holds everyone not shown above it, in the same columns: also in motion, also to call, also to book, then helping another way.

## How it is built

- **A hidden helper tab, `Volunteer steps`.** One row for each person, worked out by formulas from People, Shifts, Sheet log and Onboarding Form responses. Home reads its rows from there. The rules live in one place, and Home's own formulas stay short.
- **Form date:** the latest Timestamp on Onboarding Form responses with the same email, or else the same phone number.
- **No onboarding date exists.** The form date and Last contact are the only dates, and the row names the one it uses. The dates in the notes on Email Status are from a bulk update on 2026-12-18. Do not use them.
- **New rows go in after To do today**, before New volunteers to call: about 30 for the grid and 90 for Everyone else. Everything below moves down.
- **Show everyone** is a checkbox named `VHQ_Show_Everyone`, and its rows are `VHQ_Rows_Everyone`. The workbook's script already hides and shows rows for boxes named this way. The one script change is to add `Everyone` to its list of sections, `VHQ_HOME_SECTIONS` in Code. A formula alone would leave about 90 blank rows on Home when the box is off.
- **Row 1's links:** add `↓ Volunteers`. Links to hidden sections already go blank; close the gaps they leave.
- **Unassigned shifts:** its `↓ Call list` link points to the To book group.
- **Developer Decoded** cites Home by row number. Update every row it cites, and add the grid's colours to the colour key.
- **Docs:** `docs/handbook.md`, `docs/decisions.md` and `docs/README.md` change with it.

The app reads only the tabs it names, so the helper tab does not reach it. Check this with a read of the Sandbox.

## Safety

- Sandbox first, under the lock file, with made-up people for every row of the two tables above.
- Before Live: `vhq-snapshot save`, and note the time in Google's version history. The snapshot tool cannot undo inserted rows. Version history can.
- Insert the rows and write the section in one batch, so a failure leaves Home as it was.
- To back out without a restore: hide the new rows and tick the four old sections. They keep working.

## How we know it works

1. Each made-up case on the Sandbox lands on the step the table says, with the words it says.
2. The six step counts plus Helping another way equal the people in the grid. Nobody is in two rows, shown or hidden.
3. Fill in Last contact for someone in To call or To book: they turn grey and the next person appears. Move the date back three days: they are at the back of the line. Set a future Follow up on: nothing moves.
4. Tick and untick Show everyone as an editor who is not the owner.
5. The app's read of the Sandbox reports no new problem.
6. Home rows 3 to 8 are the same before and after, on the Sandbox and on Live: values, formatting, notes, colour rules and row heights. Their formulas differ only where Google moved a reference down with the inserted rows.
7. Look at it in Chrome beside the mockup, on the Sandbox and then on Live.
8. On Live, compare the step counts with a separate count from a snapshot.

## Limits

- The grid is only as true as what is typed. Without Last contact, a person who did not answer keeps their place in the list.
- Up to about ten blank rows sit under the grid when few people are in motion or called lately.
- When the organizer sends a link by hand, only the Last contact date they type records it.
- 12 of the 36 people marked as called have no Last contact. They count as not called, after the people with dates.

## My calls, for Dom to check

1. Called people rest for three days, in grey, in place, then go to the back of the line. This includes someone the organizer has just onboarded.
2. In motion goes above To call and To book. If more than 17 people are in motion, the heading warns when any hidden one is the organizer's move.
3. The day after a shift is the volunteer's day to report. From the second day it is the organizer's move, as in today's call list.
4. People who said no to collecting signatures are listed apart.
5. When the organizer and the volunteer both have something to do, the row shows the organizer's.
6. A name typed on Shifts with no Status counts as booked, and the row asks for the Status.
7. The new section has no number, and no box under Show on Home.

## Left to the builder

The helper tab's columns, exact colours within the palette above, row heights, and how a long note is cut.
