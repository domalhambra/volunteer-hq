# The scheduler as a calendar, sheet runs, and the Pipeline board: design

Status: approved. Proposed 2026-12-07; Dom's rulings on the open questions recorded the same day, and the plan, `../plans/2026-12-07-scheduler-calendar-and-sheets-board.md`, written from it.
Builds on: `2026-12-05-sheets-at-sign-up-and-after-event-report-design.md` (the sheets questions, the after-event report, runs, the Pipeline), `2026-12-04-two-way-sync-and-self-scheduler-design.md` (synced mode, the self-scheduler) and `2026-12-04-screen-review-changes-design.md` (the own link's several-spots form). Where this document and those disagree, this one wins; each change is named in section 12.
Sources: the Volunteer HQ review call with Dennis and Lea, 6 December 2026; Lea's to-do doc of the same day; Dom's comment threads and rulings of 7 December on the mockup.

Mockup: `docs/superpowers/mockups/2026-12-07-scheduler-calendar/s/proposed-scheduler-calendar.html`, published as the private artifact "Proposed: the scheduler as a calendar". Its record, with every comment thread and ruling, is `docs/superpowers/mockups/2026-12-07-scheduler-calendar/parity.md`. The mockup decides layout and clicks; this document decides rules and words. Where they disagree, ask Dom (`docs/mockup-parity.md`).

Every name, address and count in this document is made up.

A choice made here without a ruling from Dom, Lea or Dennis is marked **Decision** with its reason, so it can be overturned. Questions that need an answer are in section 13.

## 1. Why

On the 6 December call Dennis and Lea could not use the volunteer page. Dennis: it is "too busy", with "too many different tabs and sections", and it "overwhelms me". They asked for a calendar of open shifts where a person clicks the shift they want. They also named what costs them time today: strangers from the website who each need a call, shifts that can't be confirmed until sheets are in hand, every sheet handoff arranged one-on-one by phone, volunteers running out of sheets, and chasing counts after shifts.

Most of the machinery already exists (the own link, the sheets plan, the after-event report, runs, the Pipeline). What fails is the surface: too many choices on one page, a booking that saves on the first click, and organizer screens that make Dennis scroll through everything to find the few things that need him.

This design changes the surface and adds the few pieces the call asked for that do not exist yet.

## 2. Goals, non-goals, anti-goals

**Goals**

- A volunteer opens their link and sees a calendar of shifts they can book, picks one or more, answers one sheets question for all of them, checks, and books. Nothing is saved until the last button, and going back never loses a pick.
- A volunteer who runs low on sheets can say so any time, in one tap, and their coming shifts show that sheets are on the way.
- A runner sees a second calendar of the sheet runs given to them, with what they need to phone the volunteer and a place to note the when and where they agreed.
- Lea sees every sheet handoff on one board, with what needs someone at the top. Dennis sees a few plain sentences and can take the waiting jobs one at a time.

**Non-goals**

- Sending anything. The app still sends no email and no text. "Add to my calendar" is a file the volunteer saves; their own phone reminds them.
- Organizer-editable questions. The process changes day to day (Dennis), but letting organizers rewrite the steps is its own decision.
- The workbook side: the intake form's time slots, the campaign's list of real places.

**Anti-goals**

- A second scheduler. The sign-up link only finds the person and sends them to their own page.
- Any spot held while someone is picking. A pick is not a booking.
- A plain volunteer seeing runs, other people's names, counts or addresses.
- Dennis's screen showing everything Lea's shows.

## 3. Approaches

1. **Rework the existing pages in place to match the mockup (chosen).** The own link, its sheets and report steps, the runner sections on the own link, and the Pipeline page keep their routes and their server code (`src/lib/server/app/volunteer.ts`, `src/lib/server/app/book.ts`, `src/lib/server/app/sheetPlan.ts`, `src/lib/server/app/runner.ts`, `src/lib/server/app/pipeline.ts`). The pages change; the records mostly stay. Trade-off: each page's current tests change with it, and the old layout is gone once a page ships.
2. **New routes beside the old pages, switched over at the end.** Safer to roll back, but two schedulers would live side by side for weeks, against the anti-goal, and every fix would land twice.
3. **A client-side calendar app on the own link.** Smoother picking, but it breaks the rule that pages render on the server and forms work without JavaScript.

**Decision:** approach 1. Dom handed over the how; the records already fit, and the anti-goal rules out two schedulers.

## 4. The volunteer's own link (`/v/<token>`)

Mockup views: "Own link, first visit", "Own link, coming back".

### 4.1 The page, top to bottom

1. "Hi <first name>". On a first visit from the sign-up link: "This is your own page. Bookmark it to come back."
2. The after-shift band, when a report is due (section 6).
3. For a runner only, the two-way switch: Volunteer shifts or Sheet runs (section 7).
4. **Your shifts**, only once the person has a booking: each coming shift with its status tag (4.4), place, address and Open in maps, then Change to another shift and I can't make it; under the list, I need more sheets (4.5) and Going with a friend? (the existing buddy request).
5. **The booking area**, under a solid blue band: "Book a shift" before any booking, "Book more shifts" after, "Pick your new shift" while changing one. Then "Pick a day you're available on the calendar to see shifts.", the step bar, and the calendar.

The time-of-day, when and part-of-town filters go. Home location never hides a shift.

What today's page has that the mockup does not (Decisions, so nothing is lost by accident):

- **Kept:** I'll be there on a pencilled booking; I got them and They haven't come (4.4); a runner's Use sheets from my stock, which moves to the Sheet runs view (section 7); the Setup-form gate before booking in a synced group, shown in place of the booking area.
- **Changed:** a buddy invitation's Take that spot adds the shift to the picked tray instead of booking it.
- **Dropped:** Tell us when you are free (its slots don't match the workbook's shifts; left out on the call).

### 4.2 The calendar

- One month grid for the whole group. Every shift in the group shows, with its part of town on the shift line.
- A day with an open shift is a tinted circle with a bold number; any other day is plain grey. No per-day counts, no key. A booked day carries a check (and the word Booked on a desktop); a day with a picked shift carries a dot (and Picked).
- **Desktop:** the calendar on the left; the picked tray and the chosen day's shifts on the right, the first bookable day chosen to start.
- **Phone:** tapping a day opens its shifts in a sheet over the dimmed calendar. The picked tray shows inside the sheet. Close, the browser Back button, Escape or a tap on the dimmed calendar closes it, and the calendar keeps its scroll.
- Each shift: start and end time, place name, part of town, address, Open in maps; "2 of 4 shifts open" (no dots, and no dot legend; the priority checkbox and priority line sit inside the top of the day panel above the date heading, `Saturday, December 12th`); then the action. A full shift shows greyed with "Full" alone, without dots or a shifts count (Dom, 2026-12-12). A shift that overlaps one already held or picked says "You have a shift at this time." No names, ever.
- A shift whose place is not set yet shows "Place to be confirmed" and "We message you the place the day before." It stays bookable.
- With no open shifts at all, the calendar area says so in one line (open: the words, question 13.8).
- **Changed 2026-12-30** (`docs/decisions.md`): the calendar runs from this week on, across months, with no month switch. A runner's Sheet runs keep the switch. As first decided:
- **Decision:** the calendar covers the current month and the next, with a month switch. The mockup shows one month; the existing page covers 14 days. Two months fits a campaign's planning horizon without a long scroll.

### 4.3 Picking and booking: nothing saved until Book

Ruling (Dom, 2026-12-07): picking a shift, answering the sheets question and going back change nothing. Book writes every pick, the sheets answer and any swap together.

- **Pick this shift** adds the shift to the picked tray: "N shifts picked. Not booked yet.", each with "Never mind, remove this shift", and **Next: sheets** (which takes the page's blue primary slot whenever the tray shows, even when a report or "I got them" is due). The pick link carries a fragment anchor (`#pick-<key>`, or `#sheet-pick-<key>` in the phone sheet) so picking lands on the shift just picked without JavaScript.
- **Steps:** 1 Pick shifts, 2 Sheets, 3 Finish your booking. With the petition on, the Sheets step always shows (updated 2026-12-14, superseding skipping for sheets on record); for a person who already holds sheets (a "have" answer, sheets in hand, printing their own, or an assigned giver, 4.4), a line at the top says which sheets they have and **I already have sheets** is the primary button, while **I need sheets** stays secondary.
- **Sheets** (one screen for every picked shift): "Signatures are collected on official petition sheets, so you need them at every shift." followed by "Tell us below whether you need sheets for this shift. If you run low after they arrive, tap 'I need more sheets for this shift' on that shift on your Volunteer Scheduling Page." (plural: "these N shifts"). Above the two sheet choices sits the buddy box with its own `h2` heading (`Want a buddy?`) and neither radio checked by default. Two large buttons: "I need sheets" and "I already have sheets", with one line directly under them: "Tapping 'I already have sheets' books your shift right away." (or "shifts"). "I already have sheets" books straight away; "I need sheets" shows "Each sheet has 10 signature rows. How many sheets would you like?" (a number, nothing filled in), then "How do you want to get them?": "I can pick them up" with "We'll figure out who you can get them from." under it, or "I will need them dropped off"; then "You'll hear from us soon to schedule pickup or drop-off." and Next.
- **Check and book:** "Nothing is booked until you press the blue button." The picked shifts, each with "Never mind, remove this shift", Add another shift, the sheets answer with Change, and "Book these N shifts".
- **Booked:** the shifts with their status tags, the sheets summary, the Before your shift list (4.6), "Add it to my calendar" (4.7) as the primary key, then Book your next shift (primary once the calendar file is taken).
- **Picks live in the address.** The tray, the sheets answer and the step are query parameters, so each step is its own page, the browser Back button walks back one step, a reload keeps everything, and it all works without JavaScript. **Decision:** the address, because it meets the server-rendered rule and Dom's Back-button ask with no stored draft to clean up.
- **At Book**, the existing `takeSpots` runs once for all picks in one transaction under the group lock, then the sheets answer is saved for each new booking. A pick that filled up meanwhile, or now overlaps, is skipped and named on the Booked screen ("Saturday 12 Dec at Union Market filled up before you booked."); the rest still book.
- **Change to another shift** opens the booking area as "Pick your new shift" with "Your <day> shift stays yours until you book the new one." and Never mind. The old booking is cancelled only when the new one books. Where swap is not available today (synced groups), Change to another shift does not show (question 13.4).

### 4.4 The status tag on each booking

Ruling (Dom, 2026-12-07, "Makes sense"): Lea can't confirm a shift until the person has sheets.

- **Booked, sheets in hand** (green): the person said "I already have sheets", or blank sheets reached them (a delivery run marked done, or their own "I got them").
- **Booked, sheets on the way** (amber): any other booking, until the sheets reach them.
- Asking for more sheets (4.5, or the follow-up's blank-sheets question in section 6) turns every coming booking back to "on the way" until the new sheets reach them.
- **Decision:** the tag is worked out from the sheet plan, runs and handoffs each time it is shown, like the Pipeline stop, and is never stored.
- **Decision:** the tag is a label only. It never changes the booking's state: Confirmed still comes from the check-in, as today. A pencilled booking (an organizer put the person on it) shows "Pencilled in" with **I'll be there**, as today, and the sheets tag beside it.
- **"I got them":** a booking that reads "sheets on the way" keeps today's **I got them** and **They haven't come** under it in Your shifts, so the person can turn the tag green (Decision: the mockup leaves them out, but 4.4 needs them; to be added to the mockup).
- **With the petition off,** the Sheets step, both tags, I need more sheets and the runner calendar do not show; a booking reads "Booked".

### 4.5 I need more sheets

New. A standing button under Your shifts and on the follow-up's thanks screen. One screen: the count question and the two ways to get them (the same words as 4.3), then Send. On Send: "Thanks. We get N sheets to you. … and we message you to set when and where." and, if the person has coming shifts, "Your shifts show "sheets on the way" until they reach you."

The request is one new record per ask (count, pick up or drop off, asked at, the next booked shift if any). In a moved group a drop-off also opens an unassigned delivery run, as a drop-off answer does today. A pick-up opens no run: it waits for an organizer to name who gives the sheets, with today's givers (a runner, a drop spot, an organizer at the shift), which is what "We'll figure out who you can get them from" promises. In a synced group it is written where the sheets plan goes today (question 13.5). It shows on the Pipeline board (section 8) as a card that needs a runner.

### 4.6 Before your shift (a draft for Dennis)

Ruling (Dom, 2026-12-07): draft it, and Dennis approves the final words. Shown on the Booked screen marked "Draft for Dennis to approve" until he does, and carried in the calendar file. The draft is the list in the mockup (sheets printed on 8½ × 14 paper, printed not photocopied; a black pen; two clipboards with the campaign QR code on the back; palm cards and stickers), plus four lines only Dennis can write: how to collect signatures, the circulator affidavit, the DC Board of Elections registration link, the campaign contact for the day. **Decision:** the list is kept in one place in the code so Messages and the calendar file use the same words. Until Dennis supplies the four lines, they do not show in the live app.

### 4.7 Add to my calendar

New. A calendar file (`.ics`) with one event per booked shift: the time, the place and address, and the Before your shift list in the description. Downloaded from the Booked screen and from each shift in Your shifts. The app sends nothing; the person's own calendar reminds them.

## 5. The sign-up link (`/join/<slug>`)

Mockup view: "Sign-up link". Ruling (Dom, 2026-12-07): it schedules exactly like the own link, because it only finds the person.

- One field and Continue. Above it: "Book a shift" and "Type the phone number or email you gave us when you joined. This will take you to a page to see shifts to book and shifts you've already booked."
- **Found and reviewed:** go to their own `/v/<token>`, with the first-visit line. Booking happens there, never on the sign-up page. (Today a synced group books one spot on the sign-up page itself; that goes.)
- **Found, not yet reviewed:** "Thanks, we have your details. Lea or Dennis looks at every new sign-up first, and may call you." No calendar, no sheets.
- **Not found:** "We couldn't find you", with Try again and the Setup form link.
- The sign-up link never creates a person, in any mode. (Today a moved group's sign-up page does, through `matchOrAdd`; that form stays the moved group's intake on its own address, question 13.6.)
- **Reviewed** is new: a person is held until an organizer marks them reviewed on their person page. **Decisions:** everyone already on People when this ships counts as reviewed, so nobody who books today is suddenly held; a person an organizer adds, in the app or the workbook, is reviewed; a person who came in through the Setup form or the sign-up page is held. The hold applies only on the sign-up link: an own link is sent by an organizer, so sending it counts as review. In a synced group the Setup-form gate (`setup_on_file`) stays as it is, beside the hold. The new column must survive a workbook read (added to the kept-on-read list in the mirror store), or every synced person would be held again after each read.
- **Before the link is sent:** Dom saw "Find me" make a new profile on the call. The synced path in the code never creates one, so the live group's mode or another path is involved. Find the cause and fix it before the sign-up link goes to anyone.
- **A risk to know:** anyone who knows a person's phone number or email can open their page, see their first name and shifts, and book or cancel for them. The design accepts this for now (question 13.7).

## 6. After the shift: the follow-up

Mockup view: "Own link, after a shift". This is the existing report (`src/routes/(public)/v/[token]/report/+page.server.ts`, `shift_report`), reshaped.

- From the day after the shift, the page opens with a band: "How did <day> go?", "<time> at <place>. Three quick questions.", and "Tell us how it went".
- **Did you go?** "Yes, as planned", "Yes, but at a different time or place" (then "What was different?", optional), "No, I couldn't go" (skips to Check and send).
- **Sheets:** "How many signatures did you get?" (a guess is fine). "Signed sheets are precious. How should they get back to us?": "Please pick them up from me" or "I'll bring them to you"; "We message you to set when and where. Only an organizer collects signed sheets." Then, only if the person has another shift booked: "Do you have blank sheets left for your next shift, <day>?": "Yes, I have enough" or "No, I need more", which opens the 4.5 questions.
- **The place:** "Busy. Worth going back.", "Worth going back, at a different time" (then "What time would be better?", optional), "Not worth going back"; and "Anything else about the place?" (optional).
- **Check and send:** every answer with Change; "Nothing is sent until you press the blue button."; Send.
- **Thanks:** the count and place lines; if they asked for blank sheets, that line and no more-sheets key; otherwise, when they have another booked shift, a **More sheets for \<day\>** button (e.g. `More sheets for Sat Dec 13`) pointing to that next shift (hidden when none); Book your next shift.
- Nothing is saved until Send. The answers ride in the address the same way as booking (4.3).
- On Send with "No, I need more": the same request as 4.5, and every coming booking reads "sheets on the way".
- **What changes from today's report:** the steps become three plus Check and send; "How many sheets have signatures?" and the separate busy and go-back questions fold into the mockup's three place answers; today's return choices (drop spot, a named person, keep for later, unsure) narrow to two; the blank-sheets question is tied to the next shift; the thanks screen's "Know a good place to petition?" is not in the mockup (question 13.3).
- **What organizers see:** on Updates, one line per answer, and "<name> hasn't said how <day> went" if nothing is sent by the next evening, so someone can call. How the person learns the follow-up is waiting is still the organizer's message carrying the link.

## 7. Runners: a second calendar

Mockup view: "Own link, runner". Ruling (Dom, 2026-12-07): when a person is marked Runner in People, their own page gains a second calendar for dropping off and picking up sheets.

- **The switch:** "Volunteer shifts" or "Sheet runs (N yours)". A plain volunteer never sees the switch, runs, counts or addresses.
- **How many sheets do you have with you right now?** Blank sheets and Signed sheets, filled in from the ledger, and Update. Finishing a run changes them; the runner corrects them here any time. (Today this is read-only badges.)
- **Your sheet runs:** an amber band, then a calendar with amber circles on days with runs given to this runner. A day lists each run: Drop off or Pick up, how many sheets, for whom, the volunteer's shift, the full address and Open in maps, "Assigned to you by <organizer>", **Call <first name>** and **Text <first name>** (they open the phone), the number, then **When and where** (an optional line, for example "Mon 9 am, at Sam's door", with Save; once saved it reads "When and where: …" with Change), then **Done** ("How many blank sheets did you drop off?", the planned number filled in; or "How many signed sheets did you get?") and **I can't do it** (it goes back to the organizer who gave it: "Done. Lea gets … back to give to someone else.").
- **Runs are given by an organizer by default** (ruling, Dom, 2026-12-07). The open pool, where any runner takes a run, is off unless a group turns it on (question 13.2). With it on, an organizer can choose "Ask the runners" on one run; only that run shows to every runner, dashed and marked Asked, with "I'll call them". Today's "Sheets to move near you" (every unassigned run, first come wins) is what the pool replaces.
- **When and where is new:** one free-text line on a run, saved by the runner or an organizer. **Decision:** free text, not a date and time, because the handoff is settled by phone and the line is for people, not for sorting.
- **Phone first** (ruling, Dom, 2026-12-07): coordination happens by phone or text, so Call and Text sit on every run, and the picked tray and check step are gone from runs.
- **Organizers who run sheets** (Decision): an organizer runs sheets as a person on People with the Runner tick, matched to their sign-in by email, so runs, the ledger and stock stay on `person` as today. An organizer with no such person does not see I'll do it myself or Your runs.
- **Who gave the run:** a run records the organizer who gave it, for "Assigned to you by <name>" and for I can't do it, which hands it back to them (new on `sheet_run`).
- **Marking a runner:** one Runner tick on the person page in a moved group. In a synced group the mark is a Runner column on the workbook's People tab, which the reader maps (ruling, Dom, 2026-12-07, question 13.1); today a read resets the tick, so the runner calendar waits for that column.

## 8. The organizer's Pipeline: the board and Highlights

Mockup views: "Organizers: Pipeline (Lea)" and "Organizers: Highlights (Dennis)". Rulings (Dom, 2026-12-07): the board replaces only the rows under Pipeline's stop key; the page opens on Highlights for everyone and remembers each person's last choice.

### 8.1 The page

- `/pipeline` keeps its title, its seven-stop key and its This week / Everyone scope. The key's stops show their people count, and how many cards sit at each.
- **Opening a stop** shows only that stop's cards, with "Stop N, <name>: only its cards show." and "Show every stop".
- **Where the rows were:** "Whose runs" (Everyone, then each runner) and three columns, which stack on a phone: **Needs someone**, **In progress**, **Done this week**.
- **The opening view:** Highlights for everyone at first; then whichever view the organizer last chose. Switching says so: "Saved: Pipeline opens on Highlights for you from now on." (or "on the full board"). Each view links to the other. **New:** one saved choice per organizer (on `member`).

### 8.2 The cards

One card per sheet handoff, built from records that exist: runs, sheet plans, the 4.5 requests, reports, cancelled bookings. Nothing new is stored for a card except "When and where".

Every card: its kind (Drop off, Pick up, Shift dropped, No report yet); whose shift and when; the title ("4 blank sheets to Casey", "About 4 signed sheets from Sam", "Morgan can't make the Wednesday 16 Dec shift", "Taylor hasn't said how the Saturday 12 Dec shift went"); then **where**: the part of town in bold, the shift's place and address, Open in maps (ruling, Dom, 2026-12-07); then the runner, the when and where line or "No when and where yet, N days", and "Last call, from People: <the newest logged contact>".

**Needs someone**, each with its reason line:

- a run given back ("Stuart can't do it and gave it back."): Give it to a runner (the runner who gave it back is not offered), I'll do it myself;
- blank sheets asked for and not yet planned (at booking, from 4.5, or from the follow-up): a drop-off needs a runner (the same two actions); a pick-up needs a giver, so its Give it to list also offers the drop spots and "At the shift" (Decision: the mockup draws Avery's pick-up as a Drop off card; the card kind for blank sheets a person picks up is **Blank sheets to collect**, to be fixed in the mockup);
- signed sheets with nobody to collect them: the same two actions; when the person chose "I'll bring them to you", the card reads "<name> is bringing about N signed sheets" in In progress, with **Got them**;
- a run with no when and where after 2 days ("Rowan has had this run 3 days, and Rowan and Kai haven't picked when and where yet."): Call <runner>, Give it to someone else, I set it up myself; the card has a red edge;
- a dropped shift whose person holds blank sheets ("The spot is open again on the calendar. Morgan still has 6 blank sheets."): Call, Get the blank sheets back (it becomes a pick-up that needs a runner), "<name> keeps them";
- a report not in by the next evening: Call, Open <name> in People.

**In progress:** runs with a runner. Mark done, Set or Change when and where, Change runner. **Done this week:** one line each ("Dennis dropped 4 blank sheets with Theo, Fri 11 Dec."), with "N signed sheets back with the campaign."

**Give it to a runner** opens the list of runners with each one's load ("Lea · 2 runs") in place on the card. **I'll do it myself** and **I set it up myself** ask "When and where?" and give the run to the organizer.

**Which stop a card sits at** (Decision, mine, so the stop filter has an answer): a drop-off with no runner, 2; with a runner, 3; delivered, or blank sheets to fetch from a dropped shift, 4; a report owed or signed sheets with no collector, 5; a pick-up with a runner, 6; picked up, 7.

### 8.3 Highlights

For Dennis, from the call: the busy page "overwhelms me"; he and Lea asked for a view-only "home highlights" page.

- "Hi <first name>", then **Sheets today**: one large sentence per waiting thing, nothing to edit. "3 sheet runs need a runner." "Rowan is taking 5 blank sheets to Kai, and they haven't picked when and where yet. It's been 3 days." "Morgan can't make the Wednesday shift at Union Market, and still has 6 blank sheets." "Taylor hasn't said how the Saturday shift at Columbia Heights Metro went." Then, in green, "8 signed sheets came back this week."
- **Show me the first one**, the one key: the waiting cards one at a time, full width and larger, "1 of 6 waiting", with the card's actions and "Skip, show the next one"; at the end, "That's all of them" and how many were skipped.
- **Your runs**, if the organizer is a runner: each with its day and when and where.
- **See the full Pipeline.** Highlights has no stop key (Decision, mine: it stays plain).

### 8.4 What the rows did that the board must not lose

Today's rows carry jobs that are not sheet handoffs: stop 1's "Find <name> a spot" (and the Setup-form step in synced groups), stop 2's check-in when the petition is off, stop 3's check-ins, and stop 7's "Find a spot" to book them again. Ruling (Dom, 2026-12-07, on 13.9): these keep today's rows. Opening stop 1 shows its rows in place of the board ("its people show"); opening stop 3 or 7 shows the board's cards for that stop, then today's rows for it (stop 3: "Check-ins at this stop"; stop 7: the people to book again). With every stop showing, one line under the board says "People who need a spot or a check-in keep their rows: open stop 1, 3 or 7." With the petition off there are no sheet handoffs, so the page shows today's rows only, as it does now.

## 9. Modes

| | Moved | Synced | Mirror |
|---|---|---|---|
| Calendar, picking, Check and book | yes | yes (fills open Shifts rows; never adds one) | no booking |
| Change to another shift | yes | not today (13.4) | no |
| Sheets step, status tags, I need more sheets | yes | yes, written where the sheets plan goes (13.5) | no |
| Follow-up | yes | yes (count queued to Shifts, as today) | no |
| Runner calendar | yes | once the People tab has the Runner column (13.1) | no |
| Pipeline board, Highlights, saved view | yes | yes; run actions follow today's synced rules | read-only |

## 10. Data

New:

- **`sheet_run`: when and where**, one free-text line, saved by the runner or an organizer, with who saved it and when; and **who gave it**, the organizer who assigned the run.
- **A sheets request**, one row per "I need more sheets" or follow-up "No, I need more": person, count, pick up or drop off, asked at, next booking, and the run it opened if any.
- **`person`: reviewed**, a time and who; everyone on People at launch is set as reviewed.
- **`member`: the Pipeline view** last chosen, Highlights or board.
- **The group: the runner pool**, on or off, off by default; and **`sheet_run`: asked**, set by "Ask the runners".
- **A place to be confirmed**, so a shift can be booked before its place is set (question 13.8).

Unchanged: one sheet plan and one report per booking; the Pipeline stop and the status tag are worked out, never stored; every write is tracked with Undo and takes the group lock; a volunteer never sees another person's name.

## 11. Words that must match

The mockup has the words; these are the ones a builder is most likely to paraphrase, and must not: "Pick a day you're available on the calendar to see shifts."; "N shifts picked. Nothing is booked yet."; "Never mind, remove this shift"; "Signatures are collected on official petition sheets, so you need them at every shift."; "I need sheets" / "I already have sheets"; "Each sheet has 10 signature rows. How many sheets would you like?"; "I'll pick them up from someone" / "We'll figure out who you can get them from."; "We message you to set when and where." (always "message", never "text", ruling, Dom); "Nothing is booked until you press the blue button."; "Booked, sheets on the way" / "Booked, sheets in hand"; "When and where"; "Show me the first one"; "See the full Pipeline".

## 12. Changes to earlier specs

- **2026-12-05 sheets design, section 5 (sheets at sign-up):** the "has" step's print and unsure answers, the details step (deliver-to, want-by, pickup spot) and the back step (return plan at booking) go. Return is asked after the shift (Dennis on the call: returns can't be known in advance; Lea: she settles time and place by text). Lea's earlier rule, no paper out without a return plan, now rests on the follow-up and the board's "signed sheets with nobody to collect them" card.
- **2026-12-05, section 6 (the report):** reshaped as in section 6 here.
- **2026-12-05, runs:** the open pool is off by default; "Sheets to move near you" becomes "Ask the runners", per run.
- **2026-12-05, section 10 (the Pipeline):** the rows under the stop key become the board; Highlights is new.
- **2026-12-04 self-scheduler and screen review:** booking no longer saves on the first click; the filters go; the sign-up page in a synced group no longer books a spot.

## 13. Open questions

Dom ruled on 13.1, 13.3 to 13.9 on 2026-12-07: 13.9 as written in 8.4 (rows kept, not the proposal), the rest as proposed. Only 13.2 is open, for Lea, Dennis and Stuart; the build ships with the pool off.

1. **Where the Runner mark lives for a synced group.** Today every workbook read resets it. **Ruled (Dom): a Runner column on the People tab that the reader maps**, so the tick is made in the workbook until the move over. The workbook needs the column before the runner calendar works for the live group.
2. **The runner pool:** on or off for this campaign (Lea, Dennis and Stuart). Proposal: off.
3. **"Know a good place to petition?"** on the follow-up's thanks screen: keep or drop. The mockup drops it. **Ruled (Dom): as proposed.** keep it as an optional line under Thanks, since places are short.
4. **Change to another shift in a synced group,** where swap is not built. **Ruled (Dom): as proposed.** hide it there; I can't make it, then a new booking, covers it.
5. **Where a synced group's "I need more sheets" is written** in the workbook. **Ruled (Dom): as proposed.** a new Sheet log row, like a booking's sheets answer.
6. **The moved group's full sign-up form,** which creates people. **Ruled (Dom): as proposed.** it stays at its own address for new people; the sign-up link is find-only everywhere.
7. **The phone-or-email risk on the sign-up link.** **Ruled (Dom): as proposed.** accept for this campaign; revisit with a one-time code if a page is misused.
8. **No open shifts, and places to be confirmed:** the words for an empty calendar, and how a shift gets "Place to be confirmed" (a place named "to be confirmed" in the workbook, or a flag). **Ruled (Dom): as proposed.** "No shifts are open yet. Check back soon, or call Lea." and a flag on the place.
9. **The Pipeline rows that are not sheet handoffs** (8.4). **Ruled (Dom): keep today's rows for those stops** (see 8.4). The proposal, people cards on the board, was not taken.

## 14. Decisions in this document

- Approach 1, rework in place (section 3).
- Two months on the calendar, with a month switch (4.2).
- Picks, answers and steps in the address (4.3, 6).
- The status tag is worked out, not stored (4.4).
- One list for Before your shift; its four Dennis-only lines hidden until he writes them (4.6).
- Everyone on People at launch counts as reviewed (5).
- When and where is free text (7).
- Which stop each card sits at; no stop key on Highlights (8.2, 8.3).
- The tag is a label only; Confirmed still comes from the check-in; I got them and They haven't come stay (4.4).
- Today's own-link pieces kept, changed and dropped (4.1).
- A pick-up asks an organizer to name a giver; "I'll bring them to you" is an In progress card with Got them; Blank sheets to collect is a card kind (4.5, 8.2).
- Organizers run sheets as a person with the Runner tick, matched by email; a run records who gave it (7).
- Who is held for review, and that the column survives a read (5).
- Petition off: no sheets parts on the own link (4.4).
- From the builder check of 2026-12-07: these decisions answer its six questions.
