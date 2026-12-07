# Parity: the scheduler as a calendar

Mockup: `s/proposed-scheduler-calendar.html`, published as the private artifact "Proposed: the scheduler as a calendar" (https://claude.ai/artifact/5wMkrXvRPZyo2UkxeTRFwn). It is the authority for layout and clicks once Dom approves it; the spec stays the authority for rules and words. Rules: `docs/mockup-parity.md`.

Source: the Volunteer HQ review call with Dennis and Lea, 6 December 2026 (Granola note "Volunteer HQ review"). Every person, shift and address in the mockup is made up.

## What the mockup shows

- **Own link, first visit** (`/v/<token>`, `#first`): the calendar first, no history, with a step bar (1 Pick shifts, 2 Sheets, 3 Check and book). Pick one or more shifts; a Picked tray says "Nothing is booked yet" and has Next. Sheets is one screen for all the picked shifts. Check and book lists them with Remove, Add another shift and the sheets answer with Change; nothing is written until its Book button. Phone: calendar, then the day, then the steps. Desktop: calendar left, tray and the picked day right; the steps are their own screens.
- **Own link, coming back** (`#back`): a Your shifts panel sits above the calendar, fully working: each shift with Change to another shift and I can't make it, then I need more sheets and Going with a friend. Booked days carry a check. Booking skips the sheets questions because the person has sheets. A first visit has no panel.
- **Sign-up link** (`/join/<slug>`, `#join`): one field, phone or email, then Continue. The line above it reads "This will take you to a page to see shifts to book and shifts you've already booked." (Dom, 2026-12-07). Found: lands on the own page with "This is your own page. Bookmark it to come back." Signed up but not yet reviewed: "Thanks, we have your details. Lea or Dennis looks at every new sign-up first, and may call you", with no calendar and no sheets. Not found: "We couldn't find you", Try again, Open the Setup form. The sign-up link never makes a profile.
- **Own link, after a shift** (`#after`): it is the day after Rowan's shift, so the page opens with a band, "How did Saturday 12 Dec go?" and Tell us how it went. Four steps, one question each, nothing sent until Send: Did you go (Yes, as planned / Yes, but at a different time or place, with what was different / No, I couldn't go, which skips to the end); Signatures (how many, a guess is fine; how the signed sheets get back: Please pick them up from me / I'll bring them to you); The place (Busy, worth going back / Worth going back at a different time, with what time / Not worth going back, plus an optional note); Check and send, with Change on each answer. Thanks: Book another shift and I need more sheets. Outside the phone, a dashed box shows what Lea and Dennis see on Updates, and the "hasn't said how it went" line if there is no answer by the next evening.
- **Own link, runner** (`#runner`): Rowan is marked Runner on People, so the top of the page has a two-way switch, Volunteer shifts or Sheet runs (with a count waiting). Volunteer shifts is the normal page. Sheet runs shows What you're carrying, Your runs (with the full address, Open in maps and the volunteer's first name and number; Done: I dropped them off / Done: I have them, which asks the count, the planned number filled in for a drop-off; I can't do it, which puts the run back), then an amber Your sheet runs band and a second calendar: amber circles on days with runs assigned to Rowan (see the runner rulings below). A day lists each run as Drop off or Pick up, how many sheets, for whom, when, and only the part of town and street until it is yours. Same steps as booking: Take this run, a tray that says nothing is taken yet, Check and take, then the full address and number. A dashed box under the phone shows how Dennis turns it on: one Runner tick on the person's page in People. No other view shows the switch, runs, counts or addresses.
- **What they raised** (`#raised`): the pain points mapped to the scheduler, what the call settled, the open questions.

## Pain points, mapped

| Pain point | Who | What the scheduler does | Where |
|---|---|---|---|
| Shifts timed after the crowd had left | Lea | The after-shift follow-up asks "Did you go as scheduled?" and "What was the place like? Worth going back?" (where the answers are stored is a spreadsheet decision) | After the shift |
| Website sign-ups from strangers each need a call | Lea | The sign-up link only opens an existing person's page; an unreviewed sign-up is held until Lea or Dennis reviews it; nobody gets the link or sheets before review | Sign-up link |
| A shift can't be confirmed until the sheets are in hand | Lea | Sheets asked once, at the first booking, so the handoff starts that day; someone with sheets goes straight to booked | Booking |
| Confirmations, reminders and instructions sent by hand | Lea | Not covered: the app sends no email or text | Not covered |
| Chasing counts and sheets after shifts | Lea | "How will signed sheets get back" moves to the after-shift follow-up | After the shift |
| Every handoff arranged one-on-one | Lea, Dennis | Booking asks only pick up or drop off and how many sheets; Lea settles time and place by text, so no address question; pick-ups first | Booking |
| Returns can't be known in advance | Dennis | Booking no longer asks about returns | After the shift |
| Volunteers on several shifts run out of sheets | Lea, Dennis | A standing "I need more sheets" button | Own page |
| Placeholder locations, no spot list from the campaign | Dennis, Lea | "Place to be confirmed: we message you the place the day before"; real places show address and Open in maps | Calendar |
| Intake-form time slots don't match the workbook's | Lea | The calendar shows the workbook's own shifts | Workbook |
| The process changes day to day | Dennis | Two or three screens, one question each; organizer-editable questions are a separate decision | Booking |
| The volunteer page was too busy, unreadable on desktop | Dennis, Lea | No tabs, filters or sections; desktop layout with 20px type | Own page |

## Left out on purpose

- The runner sections (What you're carrying, Your runs, Sheets to move near you): runs are Lea, Dennis or Stuart only.
- Time-of-day, when and part-of-town filters.
- "Tell us when you are free": its slots don't match the workbook's shifts.
- "Do you have sheets for this shift?" on each shift, "By when?", "I'll print my own", "How will signed sheets get back".

## Open questions for Dom

Each has the mockup's proposal.

1. One calendar, or one per part of town? Proposal: one, with the part of town on every shift.
2. Month, week or list? Proposal: month.
3. How does a full shift look? Proposal: greyed with "Full" in the day's list, not counted on the calendar.
4. Can Maryland and Virginia volunteers book DC shifts? Proposal: yes; home never hides a shift.

## Still missing from the call (2026-12-07 review)

- **No open shifts yet.** Until the campaign sends real places, the calendar may be empty; the page needs a line for that.
- **Where the Runner mark lives.** Live today it does not stick (People has no runner column, and each workbook read resets it). Either wait for the move over or add a Runner column to the People tab that the reader maps.
- **Dennis's tracked edits to the to-do doc** were in progress on the call and may change steps.

## Fix before sending the sign-up link

The live "Find me" on `/join/<slug>` makes a new profile instead of opening the person's own page (Dom, on the call). Don't send the sign-up link until that's fixed. This design never makes a profile from the sign-up link.

## A risk to know

The sign-up link opens a person's own page from their phone or email alone, so anyone who knows the number can see their first name and shifts and book or cancel for them.

## Rulings

- **Nothing is written until Check and book (Dom, 2026-12-07).** Picking a shift, answering sheets and going back change nothing in the workbook. Book writes every pick, the sheets answer and any swap together. The browser Back button and the in-page Back walk back one screen at a time and keep picks and answers. Spots are not held while picking.
- **"Never mind, remove this shift" (Dom, 2026-12-07)** is the words on every remove link for a picked shift: the Picked tray, the day's list and Check and book.
- **The sheets step opens with one choice (Dom, 2026-12-07):** two large buttons, "I need sheets" and "I already have sheets". Only "I need sheets" shows the count question and Next; "I already have sheets" goes straight to Check and book.
- **The sheets step says why (Dom, 2026-12-07):** "Signatures are collected on official petition sheets, so you need them at every shift."
- **Pick-up wording (Dom, 2026-12-07):** "I'll pick them up from someone", with "We'll figure out who you can get them from." under it. This keeps the pick-up or drop-off question; the "Pick-ups get their sheets first" line is gone.
- **"Message", not "text" (Dom, 2026-12-07):** the volunteer may hear back by text or email, so every line says "we message you".
- **The booking area has its own heading (Dom, 2026-12-07):** a solid blue band, "Book more shifts" once the person has a booking ("Book a shift" before, "Pick your new shift" while changing one), then the calendar line, the step bar and the calendar. Your shifts sits above it.
- **The sign-up link schedules exactly like the own link (Dom, 2026-12-07).** It only looks the person up; a match goes to their own `/v/<token>` page, so there is one scheduler, never a second copy. Checked in the mockup at both widths: found, pick, sheets, check, Back, book, Your shifts.
- **After-shift follow-up mocked (Dom asked for it, 2026-12-07).** Lea's step 8 questions, on the own link, same rules as booking: one question a screen, Back keeps answers, nothing sent until Send. How the person is told the follow-up is waiting (Lea wanted an email; the app sends none) is still open.
- **A second calendar for runners (Dom, 2026-12-07, verbatim: "When Runners are marked in People, it should turn on the ability to see a second calendar in the self-scheduler that is dedicated to the dropping off and picking up of sheets in that person's web app profile.")** Mocked as `#runner`. Runner-only: a plain volunteer never sees runs, counts or addresses (Dennis and Lea: only Lea, Dennis or Stuart pick up or deliver). Open: the live synced app resets Runner on every workbook read because People has no runner column, so marking needs either the move over or a new Runner column on the People tab.
- **What you're carrying is a question the runner can answer now (Dom, 2026-12-07):** "How many sheets do you have with you right now?" with Blank sheets and Signed sheets, filled in, and Update. Finishing a run changes them by itself; the runner fixes them here any time.
- **Before your shift checklist, a DRAFT for Dennis (Dom, 2026-12-07: "let's at least draft it up and make sure Dennis does a final approval when he gets to see it").** On the booked screen, marked "Draft for Dennis to approve", and carried in the Add to my calendar entry. Wording from Dennis's step 4 list: sheets printed on 8½ × 14 paper, printed not photocopied; a black pen; two clipboards with the campaign QR code on the back; palm cards and stickers; then four lines whose content only Dennis can supply, shown as [placeholders]: how to collect signatures, the circulator affidavit, the DC Board of Elections registration link, the campaign contact for questions on the day. Kept as one list in the page script so Messages and the calendar file can reuse the same words. Open for Dennis: who supplies the clipboards, palm cards and stickers (volunteer or campaign), and where his "photos or videos of you collecting" note goes.
- **Sheets on the way status (Dom, 2026-12-07: "Makes sense").** Step 5b from the call: Lea can't confirm a shift until the person has sheets. A booking reads "Booked, sheets on the way" (amber) in Your shifts and on the booked screen until the sheets are marked delivered, or "Booked, sheets in hand" (green) when the person said "I already have sheets" or already had them. The coming-back view shows one of each.
- **Runs are assigned by default; the runner pool is off unless they want it (Dom, 2026-12-07, a middle way that respects Lea arranging each handoff one-on-one).** Lea or Dennis gives each run to one person; a runner's Sheet runs calendar shows only their own runs ("Assigned to you by Lea"), with Done and I can't do it (which hands it back to Lea to reassign). On a run an organizer can choose "Ask the runners"; only then, and only with the pool on, it shows to every runner, dashed, marked Asked, with Take this run. Open question for Lea, Dennis and Stuart: pool off (proposed) or on. The mockup's dashed organizer box has an Off/On switch to show both.
- **Sheet runs are phone-first (Dom, 2026-12-07: "Let's see it").** Coordination happens by phone or text, so each of a runner's runs has Call and Text buttons with the number (they open the phone in the app; the mockup frame can't), an optional "What you agreed" line with Save (for example "Thu 9 am, Brookland Metro"; Lea and Dennis see it), and Done with the count. An "Asked" run is claimed in one tap, "I'll call them"; the picked tray and Check and take are gone from runs. The calendar stays for seeing which days have runs.
- **I need more sheets resets the status (Dom, 2026-12-07).** Asking for more means the person is out, so every coming shift goes back to "Booked, sheets on the way" until the new sheets are marked delivered, and the thanks line says so.
- **Several shifts in one booking, one sheets question for all (2026-12-07, from the call: signing up for 3 at once).** My call, to meet Dom's ask to return to the picker without anything being chosen.
- **A day is bookable or not (Dom, 2026-12-07).** Bookable days are a tinted circle with a bold number; the picked day is a filled circle; every other day is plain grey. No per-day counts, no cell borders, no key. A booked day carries a check (and the word Booked on desktop).
- **Add to my calendar on the booked screen (Dom, 2026-12-07).** A calendar file the volunteer saves, so their own phone or computer reminds them the day before; the app still sends nothing. In the mockup it is the screen's primary key; Book another shift becomes primary once it is used.
- **Open spots as the app's marks (Dom asked for it more visual, 2026-12-07).** One dot per spot: filled is taken, an amber ring is open, with "2 of 4 spots open" beside them. No names.
- **Sign-up line in Dom's words (2026-12-07).** See the sign-up link above.
- **Your shifts is a working panel above the calendar (Dom, 2026-12-07),** not a line linking to a separate page. It shows only once the person has a booking.
- **Calendar line in Dom's words (2026-12-07).** Under "Hi Rowan", at both widths: "Pick a day you're available on the calendar to see shifts."
- **Proposed, from the second sweep of the call and Lea's to-do doc (2026-12-07), for Dom to confirm:** the delivery step asks no address or time, only pick up or drop off and how many sheets, with "We message you to set when and where" (Lea drives to people and settles it by text); an unreviewed sign-up on the sign-up link is held, not booked.
- **The follow-up asks about blank sheets (Dom, 2026-12-07: "Yes, add that question.").** On the Sheets step, when the person has another shift booked: "Do you have blank sheets left for your next shift, Thursday 17 December?" "No, I need more" opens the same count and pick-up questions as I need more sheets. On Send, every coming shift shows "Booked, sheets on the way", the same as pressing I need more sheets, and Updates shows how many blank sheets they need and by when.
- **Sheets board mocked, proposed to replace Pipeline's rows (Dom, 2026-12-07: "maybe the Pipeline rows could get replaced by this board? Mockup the board.").** The "Organizers: Sheets board" view, at `/pipeline`, signed in as Lea. One card per sheet handoff, in three columns that stack on a phone: Needs someone, In progress, Done this week.
  - Needs someone holds a run given back, sheets asked for with no runner, signed sheets with nobody to collect them, a dropped shift, a report not in, and a run with no time agreed after 2 days.
  - Each run card shows the runner, the agreed line (from the runner's Sheet runs, or typed by an organizer after a call) or "Not agreed yet, N days", and the last call logged in People.
  - Actions: Give it to a runner (the runner who gave it back is not offered), I'll do it myself, Set what was agreed, Change runner, Mark done; on a dropped shift, Get the blank sheets back or they keep them.
  - Whose runs filters to one runner's load.
  - Open for Dom: whether the board replaces the whole Pipeline page or only the rows under its stop key. Proposed: the whole page, with Updates keeping the feed.
- **Every board card shows where (Dom, 2026-12-07: "We'll likely want to see location for these so a person could determine if they could it themselves.").** Under the title: the part of town in bold, then the shift's place and address, and Open in maps. The exact handoff spot is still what the runner and the volunteer agree.
- **"When and where", not "agreed" (Dom, 2026-12-07: "Change when and where for the drop off or pick up, maybe?").** On the board: "When and where: Mon 9 am, at Sam's door", "No when and where yet, 3 days", and the buttons "Set when and where" and "Change when and where". The runner's Sheet runs use the same words.
- **Highlights for Dennis mocked (Dom, 2026-12-07: "I'm going to guess that Dennis is going to get super overwhelmed by this", then "Yes, mock it").** The "Organizers: Highlights (Dennis)" view, at `/pipeline`, signed in as Dennis. It follows the Dec 6 call: Dennis said the busy page overwhelmed him, and he and Lea asked for a view-only "home highlights" page.
  - "Sheets today": a few big sentences, nothing to edit, then "N signed sheets came back this week", then Your runs if he is a runner.
  - One button, "Show me the first one", opens the waiting cards one at a time, full width and larger, with the board's actions, "Skip, show the next one" and Back to highlights. The browser Back button works.
  - "See the full board" is one tap away. Same cards as the board, so nothing is kept twice.
  - Open for Dom: whether the page opens on Highlights for everyone and remembers each person's last choice (proposed).
- **On a phone, a day opens as a sheet over the calendar (Dom, 2026-12-07: "In the phone view, can this be a pop-over?").** Tapping a day slides its shifts up from the bottom of the screen, over a dimmed calendar that stays where it was. The Picked tray shows inside the sheet. Close, the browser Back button, Escape or a tap on the dimmed calendar closes it. The runner's Sheet runs days open the same way. Desktop keeps the calendar and the day side by side.
- **A stuck run says what the run is (Dom, 2026-12-07: "hasn't set when and where regarding what?").** Highlights reads "Rowan is taking 5 blank sheets to Kai, and they haven't picked when and where yet. It's been 3 days." The board card reads "Rowan has had this run 3 days, and Rowan and Kai haven't picked when and where yet."
- **A dropped shift and a missing report name the shift (Dom, 2026-12-07: "can't make what?").** Highlights reads "Morgan can't make the Wednesday shift at Union Market, and still has 6 blank sheets." and "Taylor hasn't said how the Saturday shift at Columbia Heights Metro went." The board cards read "Morgan can't make the Wednesday 16 Dec shift" and "Taylor hasn't said how the Saturday 12 Dec shift went".
- **The organizer page opens on Highlights for everyone and remembers each person's last choice (Dom, 2026-12-07: "Open on Highlights for everyone, remember the choice.").** In the mockup, Dennis left it on Highlights, so his opens there. Lea left it on the full board, so hers opens there, with "Opens on the full board, since that's where you left it." and a "See highlights" link. Each view links to the other, and the browser Back button walks between them.
- **The board replaces only Pipeline's rows (Dom, 2026-12-07: "Only the rows").** The page is Pipeline again. Its seven-stop key stays on top, each stop with its people count and how many cards sit at it. Opening a stop shows only that stop's cards, with "Show every stop" to go back. The board's columns, cards and Whose runs sit where the rows were. The bottom bar's button is now "Organizers: Pipeline (Lea)", and Highlights' link reads "See the full Pipeline".
  - My call: which stop a card sits at. Drop-off with no runner: 2. With a runner: 3. Done, or blank sheets to fetch from a dropped shift: 4. Report owed, or signed sheets with no collector: 5. Pick-up with a runner: 6. Picked up: 7.
  - My call: Highlights shows no stop key, so it stays plain for Dennis.
- **Fixed: the stop key showed white text on white (Dom, 2026-12-07).** The stop buttons and the Whose runs buttons set no text colour, so a browser in dark mode drew them white on a white card. Both now use the app's text colour. The key was also renamed from `track` to `stopkey`, since `app.css` already styles `.track` as a progress bar. Checked in dark mode across every view: no white-on-white controls remain.
- **Switching views saves it, and says so (Dom, 2026-12-07: "If Lea chooses highlights, will it save that as her default look then?").** Yes. Switching away from a person's opening view saves the new one, with a quiet line: "Saved: Pipeline opens on Highlights for you from now on." Switching back saves that view again, with no line.

## Comment threads

The spec is `docs/superpowers/specs/2026-12-07-scheduler-calendar-and-sheets-board-design.md`. Each thread on the artifact, with its state (`mocked`, `built`, `checked`, or `answered` for a question with no change). The "Left out on purpose" list above predates the runner rulings; the runner calendar is now in scope.

| Thread | Ask | Spec | State |
|---|---|---|---|
| 25d4ca11 | Spots more visual | 4.2 | checked (A4, 2026-12-07) (resolved by Dom before the parity check) |
| d78c8a74 | A cleaner, Calendly-like calendar | 4.2 | checked (A4, 2026-12-07) |
| 523a96c2 | Sign-up line in Dom's words | 5 | checked (C2, 2026-12-07) |
| c3b9e2ea | Calendar line in Dom's words | 4.1 | checked (A4, 2026-12-07) |
| f295b57a | Your shifts as a working panel above the calendar | 4.1 | checked (A4, B2, D1; I need more sheets and the status tags side by side in the final pass, 2026-12-07) |
| 83b16c0a | "Never mind, remove this shift" | 4.3 | checked (A4, 2026-12-07) |
| 890907eb | "I already have sheets" vs Next | 4.3 | checked (A4, 2026-12-07) |
| 3854d24e | Pick up and drop off the same? | 4.3 | answered |
| c6884358 | Say why sheets are needed | 4.3 | checked (A4, 2026-12-07) |
| f2db4367 | "I'll pick them up from someone" | 4.3 | checked (A4, 2026-12-07) |
| d9455d43 | "Message", not "text" | 4.3, 11 | checked (A4, 2026-12-07) |
| 3b075949 | Make the booking area read as booking more | 4.1 | checked (A4, 2026-12-07) |
| ce9106a7 | Carrying as a question to update now | 7 | checked (E2, 2026-12-07) |
| d74f0bfa | Coordination happens by phone | 7 | checked (E2, 2026-12-07) |
| 23ab84f5 | I need more sheets resets the status; blank-sheets question | 4.4, 4.5, 6 | checked (D1, 2026-12-07): the blank-sheets question and its reset; the status tag and its colours side by side in the final pass, 2026-12-07 |
| 4d20df48 | Location on board cards | 8.2 | checked (F2, 2026-12-07) |
| 19c438bb | "When and where" | 7, 8.2 | checked on Sheet runs (E2, 2026-12-07) and on the board (F2, 2026-12-07) |
| a5363bb5 | Dennis would be overwhelmed; Highlights | 8.3 | checked (F2, 2026-12-07) |
| a0194c68 | Phone day as a pop-over | 4.2 | checked (A4, 2026-12-07) |
| dc3fdef9 | "When and where regarding what?" | 8.3 | checked (the stuck run side by side in the final pass, 2026-12-07) |
| 0e095b03 | "Can't make what?" | 8.2, 8.3 | checked (the report owed in F2; the dropped shift side by side in the final pass, 2026-12-07) |
| d7e21674 | White on white on the stop key | 8.1 | checked (F2, 2026-12-07) |
| a91d08af | White on white on Whose runs | 8.1 | checked (F2, 2026-12-07) |
| 7d087c10 | Switching views saves the default | 8.1 | checked (F2, 2026-12-07) |
- **Rows kept for jobs that are not sheet handoffs (Dom, 2026-12-07, answering the spec's question 13.9: "Keep rows for those stops").** Opening stop 1 shows today's rows in place of the board. Opening stop 3 or 7 shows the stop's cards, then its rows ("Check-ins at this stop"; the people to book again). With every stop showing, a line under the board points to stops 1, 3 and 7.
- **The Runner mark for a synced group is a Runner column on the People tab (Dom, 2026-12-07, question 13.1),** and the spec's other open questions were ruled as proposed, except the runner pool, which is for Lea, Dennis and Stuart.

## Build check: the own link (Task A4, 2026-12-07)

Built page (`VHQ_DEV=seeded`, `/v/preview-link-for-a-made-up-volunteer-000000`) against "Own link, first visit" and "Own link, coming back", at 390px and 1280px. The clicks match: a day, Pick this shift, Next, Book (2 steps for a person with sheets on record), and Change to another shift, Pick this one instead, Book. Differences, none fixed yet unless said:

- **Later tasks, not built here:** the status tags (A5) on Your shifts and the Booked screen; I need more sheets (4.5); the Booked screen's sheets summary, Before your shift and Add to my calendar (B2). The Booked screen's key is "Book another shift" (spec 4.3), where the mockup has "Back to my page".
- **Kept from today, not in the mockup (spec 4.1 Decisions or the brief):** the booking's state word (Booked, Pencilled in) where the tag will go; "You're the first one here." / "N of M spots filled here."; the "Sheets:" line and its Change (or "Do you have sheets for this shift?") key to the old sheets page; I'll be there; Use sheets from my stock; the runner sections and Your sheets for, above Your shifts, unchanged; the report band in today's panel, not the mockup's amber band (section 6 is a later task); the group's name above Hi.
- **Going with a friend?** opens the field in place as a disclosure (no script needed), drawn as the app's disclosure, not the mockup's plain link.
- **Month switch:** two month keys (this month and next) beside the month name (spec 4.2 Decision); the mockup shows one month.
- **Desktop width:** the calendar screen widens to the page width (1200px), as the mockup's desktop; Sheets, Check and book and Booked keep a 48rem reading column, where the mockup's desktop steps use the full width. Type is 20px from 1024px; the page title stays the app's title size (the mockup's is 34px).
- **Phone:** the day sheet is fixed to the bottom of the screen at up to 80% of its height, over a dimmed page; the mockup's sits inside the phone frame. The picked tray is in the page above the calendar and again in the sheet (one is under the dim).
- **"Change or cancel"** on a booked shift's row links to Your shifts on the plain page; the mockup scrolls to it in place.
- **Booked screen notes:** a pick that filled up ("Saturday 12 Dec at Union Market filled up before you booked."), an overlap, "already booked", or a sheets answer that was not saved show as a line above the new shifts; the mockup has no such state.
- **Not seen in the browser:** the Sheets step and an empty calendar, since the preview's volunteer has sheets on record and the made-up schedule has open shifts. Both are checked by render tests in `tests/routes/ownLink.test.ts`.

## Build check: the Booked screen (Task B2, 2026-12-07)

Built page (`VHQ_DEV=seeded`, a made-up volunteer booked on two shifts) against the mockup's Booked screen (doneHTML), at 390px and 1280px, with the file not yet taken and taken. State: `checked` for the Booked screen's layout order and clicks. The order matches: heading, new shifts with their tags, Before your shift with the Draft for Dennis to approve label, Add them to my calendar (primary) with its quiet line, then the last key. Clicks: one to take the calendar file, as in the mockup; the file then reads "Saved to your calendar, with a reminder the day before." Differences:

- **Four lines, not eight (spec 4.6 ruling):** Before your shift shows the four lines Dennis does not still have to write. The mockup shows all eight, the other four as bracketed placeholders.
- **The last key is "Book another shift"** (spec 4.3, A4), where the mockup has "Back to my page". It is the quiet-weight key until the file is taken, then primary, as the mockup's key does.
- **"Download it again"** link under the saved notice, not in the mockup: the download starts by itself when the page loads, so there must be a way to repeat it.
- **Not built, kept from A4:** the "Open in maps" link (the made-up places have no address, so none shows); per-shift calendar keys in Your shifts (spec 4.7; the mockup has none).
- **Phone:** the "Draft for Dennis to approve" label wraps under the heading at 390px, as in the mockup.

## Build check: the sign-up link (Task C2, 2026-12-07)

Built page (`VHQ_DEV=seeded`, the made-up group moved over with `?dev-move`, `/join/made-up`) against the mockup's "Sign-up link" view (findHTML, pendingHTML, notFoundHTML), at 390px and 1280px. State: `checked`. The words and the order match on every screen: Book a shift, the line under it, the one field and Continue; Thanks, we have your details, its three lines; We couldn't find you, the typed value "is not on our volunteer list.", the check line, Try again (primary) and Open the Setup form (a link). The clicks match: Continue on a found, reviewed person (a made-up phone) lands on their own link with "This is your own page. Bookmark it to come back." under Hi; a held person (a made-up Signups row) gets the pending screen and stays on the sign-up link; anyone else gets We couldn't find you, and Try again goes back to the find step with what was typed still in the field, as the mockup does (fix round 1: a POST, so the value never goes in the address). Differences:

- **No Setup form saved:** a moved group links its own sign-up form (`/join/<slug>/new`) under the same words; a synced group says "Ask your organizer for the Setup form." The mockup has no such state.
- **Width and type:** the public frame's 36rem column, where the mockup's desktop is 720px; the field is 20px (the section-heading token), where the mockup's is 22px; the frame's bar says "Volunteer HQ" with the group's name above the title, where the mockup's bar names the group and "Volunteer shifts".
- **The empty-field message** ("Type your phone number or email.") shows only when the browser lets an empty field through; the field is `required`.

## Build check: Own link, after a shift (Task D1, 2026-12-07)

Built page (`VHQ_DEV=seeded`, the made-up group moved over with `?dev-move`, `/v/preview-link-for-a-made-up-volunteer-000001`, a made-up volunteer with a past shift and one booked ahead) against the mockup's "Own link, after a shift" view (fuBand, fu1HTML to fuThanksHTML), at 390px and 1280px. Thread 23ab84f5 (the blank-sheets question): `checked`. State: `checked` for the band, the four steps and Thanks. The words and the order match on every screen: the band (How did <day> go?, "<time> at <place>. Three quick questions.", Tell us how it went, primary, above Your shifts, limonite wash with the left rule); Did you go to your shift? with the three answers as large keys and "What was different?" under the second; Sheets with the count, the two ways back and the line under them, and "Do you have blank sheets left for your next shift, <day>?" only with a booking ahead, its "No, I need more" opening the 4.3 count and how questions; What was the place like? with its three answers, "What time would be better?" under the second, and the optional note; Check and send with every answer and its Change, "Nothing is sent until you press the blue button.", Send; Thanks with the count line, the signed-sheets line, the blank-sheets line ("We get 3 blank sheets to you before Thursday 10 December too. Your shift shows "sheets on the way" until they reach you.") and the place line, then Book another shift. The clicks match: a choice, Next, three times, then Send (the mockup's count). Browser Back walks back one step before Send, and after Send it lands on Thanks. Differences:

- **Kept from the spec, not in the mockup:** "Know a good place to petition?" under Thanks, with Send this place (13.3, ruled); "I need more sheets" under Thanks when no blank sheets were asked for (spec 6; the mockup shows it in the same place).
- **No script:** a choice key reloads the step, so on a phone the page returns to its top; the mockup re-renders in place. Enter in a field is Next.
- **The public frame:** the 36rem column at 1280px, where the mockup's desktop is 720px; the radios for the way back and the fieldset are the public frame's boxed choices, as on Sheets and More sheets; the mockup draws plain radios.
- **Check and send** keeps a little space under the last row inside the panel before Send.
- **The band** waits for the day after the shift and skips a report custody made read only (Decisions, D1); the mockup has one past shift.
- **What organizers see (fix round 1):** Updates shows the mockup's org-note line for each Send and "<first> hasn't said how <day> went." from 6 pm the day after (checked by tests in `tests/app/report.test.ts`, not in the browser).

## Build check: Own link, runner (Task E2, 2026-12-07)

Built page (`VHQ_DEV=seeded`, the made-up group moved over with `?dev-move`, `/v/preview-link-for-a-made-up-volunteer-000002`, a made-up runner with three made-up runs and a made-up stock) against the mockup's "Own link, runner" view (`calSwitch`, `carryHTML`, `runsScreen`, `runCalHTML`, `runLI`, `runReportHTML`), at 390px and 1280px. The browser pane would not drive the served mockup, so the mockup side was read from its source; the built side was clicked in the browser. Threads ce9106a7, d74f0bfa and 19c438bb (runner side): `checked`. State: `checked` for the switch, What you're carrying, the band, the calendar, a run and Done.

The order and the clicks match: Hi, the switch (Volunteer shifts, or Sheet runs with "N yours", and ", N asked" with the pool on), the notice, What you're carrying with "How many sheets do you have with you right now?", Blank sheets and Signed sheets filled in, Update and the quiet line under it, then the amber Your sheet runs band, the line under it, and the calendar with amber circles on run days (the chosen day filled amber). Desktop: the calendar left, the day's runs right. Phone: a tap on a run day opens the day as a sheet over the dimmed calendar; Close, the dim or Escape closes it. A run: Drop off or Pick up tag, "Drop off 5 blank sheets for Avery", the volunteer's shift when one is found, the full address and Open in maps, Call and Text (`tel:` and `sms:`) with the number, When and where with "(you can skip this)" and Save, or "When and where: ..." with Change, then Done and I can't do it. Done opens "Dropped off for Avery" with "How many blank sheets did you drop off?", the planned number filled in, its quiet line, Save and Back; Save goes back to the calendar with "Saved. Avery has 5 sheets." and the blank count down by 5. Each control sets its own text colour (the "Whose runs" fix); in dark mode no control is white on white. Differences:

- **Kept from the spec, not in the mockup:** "Assigned to you by <organizer>" on each run (spec 7); Use sheets from my stock under What you're carrying (spec 4.1); the keeper line under the counts, "Bring the N signed sheets to ... by ..." (G11, B3); the run's stock line ("Needs 5. You have 30.", G12) and its flag line (G14, S11); Runs called off as its own panel (S11).
- **Words:** the line under the band says "Your organizer gives you each run." where the mockup names Lea or Dennis (decisions, E2). The When and where notice names the organizer who gave the run ("Saved. Morgan sees when and where."), where the mockup names Lea and Dennis.
- **One filled key:** none on Sheet runs; Done is a row key, as the mockup draws it (fix round 1).
- **Still to do (fix round 1):** a panel above the band for runs with no day on the calendar shown (an earlier month, or asked and past their day), each with its due day and the same keys. The mockup has no such state.
- **Asked runs (fix round 1):** the mockup's words, what, when, then "part · near street".
- **The calendar** keeps the app's two month keys (spec 4.2) and the shift calendar's sizes; the mockup shows December only.
- **The phone sheet** repeats the notice at its top, since the page's own copy is under the dim.
- **Asked runs** (pool on) are built and tested, dashed with "<organizer> asked the runners" and I'll call them, but not seen in the browser: nothing turns the pool on (13.2).
- **Gone from today's page:** Sheets to move near you, its map, Recommend someone else and Got it, I'll go (decisions, E2).

## Build check: the Pipeline board and Highlights (Task F2, 2026-12-07)

Built page (`VHQ_DEV=seeded`, the made-up group moved over with `?dev-move`, signed in as the seed's made-up organizer, `/pipeline`, `/pipeline?view=board`, `?stop=all`, `?stop=3`, `?stop=all&who=<runner>`, `?view=highlights&card=1`) against the mockup's "Organizers: Pipeline (Lea)" and "Organizers: Highlights (Dennis)" views (`boardHTML`, `bCard`, `highHTML`, `hcardHTML`, `STOPS`, `stopOf`, `ROWS`, `rowsHTML`), at 390px and 1280px, in light and dark mode. The browser pane would not drive the served mockup (a local file), so the mockup side was read from its source; the built side was clicked in the browser. The seed's waiting cards are five reports owed and three runs in progress; the other card kinds (a run with no runner, a stuck run, a dropped shift, signed sheets to collect, done this week) were checked by `tests/routes/pipeline.test.ts`, not in the browser. Threads 4d20df48, 19c438bb (board side), a5363bb5, dc3fdef9, 0e095b03, d7e21674, a91d08af and 7d087c10: `checked`.

The order and the clicks match. Highlights: Hi <first>, the Saved line when a switch changed the view, Sheets today with one large sentence per waiting thing (the name bold, a limonite rule on the left), the green signed-sheets line, Show me the first one with "N things waiting. You see one at a time.", Your runs, See the full Pipeline; no stop key. Show me the first one: Back to highlights, "1 of N waiting", the card full width and larger with its keys, Skip, show the next one (Skip this one on the last), then That's all of them. The board: Back to highlights or See highlights, Pipeline with This week and Everyone, the Saved line or "Opens on the full Pipeline, since that's where you left it.", the stop key with each stop's people and "N cards", the open stop's line with Show every stop, Whose runs as pills, the three columns (side by side at 1280px, stacked at 390px), and the line pointing to stops 1, 3 and 7. A card: its tag and when, the title, the part of town in bold, the place, address and Open in maps, the reason, Runner and When and where or "No when and where yet, N days" (red after 2), Last call, then its keys. Set or Change when and where opens "When and where?" in place with Save and Never mind; Save came back to the same view with "Saved. Blake sees it on the run too." and Undo. Every control sets its own text colour; in dark mode no control is white on white. Differences:

- **Kept from the app, not in the mockup:** the stop key stays today's dropdowns (each with Who is here and its panel), with the card count added; the loop line under it. The rows under stops 1, 3 and 7 are today's rows, with their headings "Check-ins at this stop" and "People at this stop", not the mockup's sample rows.
- **Words:** stop 3's line says "its cards and its people show." (decisions, F2); That's all of them says "for later or for someone else." where the mockup names Lea; the card tag for Blank sheets to collect follows spec 8.2.
- **One primary:** a card's Save is an action key; Show me the first one is the page's one primary.
- **No script needed:** Give it to and When and where open in place as dropdowns; Never mind goes back to the same view. A save reloads the page at the top, with the toast and Undo.
- **Seen, not the build's:** a run card in progress can read "Before Avery's shift, Tue 8 Dec" over "No shift booked yet" when the run's person has no shift on record (the seed's runs); the words come from F1's `cardsFor`.

## Build check: the final parity pass (final review I4, 2026-12-07)

The final review found four threads marked `checked` with no side-by-side check of the states they are about: the status tags and their colours, I need more sheets under Your shifts, the stuck run and the dropped shift. This pass checked them. Built pages ran on `VHQ_DEV=parity npm run dev` (the `seeded` group plus `seedParity` in `src/lib/server/dev.ts`, moved over with `?dev-move`, all made up). The mockup was served locally and clicked in the same browser. Each pair was looked at at 390px and 1280px, with the words read from the page and the tag colours read from the computed styles.

**The states, as seeded:**

- Avery (`/v/preview-link-for-a-made-up-volunteer-000000`) has two shifts ahead with blank sheets in hand.
- Devon (`...-000003`) has one shift ahead, with Blake bringing the sheets.
- Blake has had the run to Devon 3 days, with no when and where: the stuck run.
- Casey dropped Friday's shift and still holds blank sheets: the dropped shift.

**Views compared:** "Own link, coming back", its I need more sheets and its thanks; and "Organizers: Highlights (Dennis)" and "Organizers: Pipeline (Lea)".

**f295b57a and 23ab84f5 (tag half): `checked`.**

- **Tag colours.** They match the mockup exactly:
  - In hand: text `rgb(45, 109, 63)` on `rgb(218, 230, 220)`, border `rgb(64, 128, 79)`.
  - On the way: text `rgb(131, 88, 0)` on `rgb(234, 224, 211)`, border `rgb(155, 105, 0)`.
- **The panel.** Your shifts reads as the mockup's: "N coming up", a date column, the tag above the place, then Change to another shift and I can't make it, and I need more sheets and Going with a friend? under the list. The date column wraps a long weekday at 390px in both.
- **I need more sheets.** It opens More sheets with the mockup's words and order. Send (5, pick up) comes back with the mockup's thanks word for word. Every coming booking then reads "Booked, sheets on the way". The card's sheets line no longer says "3 in hand" (final review M2).

**Differences in the volunteer pages:**

- The tag is 18px; the mockup's is 15px. The body text rule wins.
- The tag is the person's, not each booking's (decisions, A5). The mockup shows one booking in hand beside one on the way. The built page shows one person in hand and another on the way.
- Each card adds what the mockup leaves out:
  - the state word ("Booked") above the tag;
  - "You're the first one here.";
  - the sheets line;
  - a Change key for the sheets answer.

  It shows the part of town where the mockup shows the street address.
- "Your sheets for <day>" (G14) sits above Your shifts when a runner is named. The mockup has no such panel.
- The thanks after Send is a plain notice; the mockup's is a green wash.

**dc3fdef9 and 0e095b03 (dropped-shift half): `checked`.**

- **Highlights** reads, in the spec 8.3 shape the mockup uses:
  - "Blake is taking 4 blank sheets to Devon, and they haven't picked when and where yet. It's been 3 days."
  - "Casey can't make the Friday shift at Test Plaza, and still has 11 blank sheets."
- **The board's stuck card** matches the mockup's. It has the red left rule and "Drop off". Under "Before Devon's shift, Thu 10 Dec" and "4 blank sheets to Devon", it reads "Blake has had this run 3 days, and Blake and Devon haven't picked when and where yet.", then "Runner: Blake" and the red "No when and where yet, 3 days". The keys are Call Blake, the Give it to someone else chooser, and "I set it up myself" as a link.
- **The board's dropped-shift card** matches too. It has "Shift dropped" and "Casey can't make the Friday 11 Dec shift". It reads "The spot is open again on the calendar. Casey still has 11 blank sheets." The keys are Call Casey, Get the blank sheets back, and "Casey keeps them" as a link.
- **Layout.** At 390px the cards stack in one column with no sideways scroll. At 1280px they sit in the board's columns.

**Differences in the organizer pages:**

- The card's day is short ("Thu 10 Dec"); the mockup's is long ("Tuesday 15 Dec").
- The made-up place has no address, so the card has no address and no Open in maps.
- No call is logged in the seed, so there is no "Last call, from People" line.
- "Give it to someone else" and "I set it up myself" need a second runner and the organizer on People as a runner. `seedParity` adds both.

**Also seen:**

- **The day sheet on a phone (final review M7).** It is a dialog without `aria-modal`. Close has focus once the page runs. The tray under it is `visibility: hidden`.
- **At 1280px** the sheet is hidden, the side tray shows, and focus stays put.

