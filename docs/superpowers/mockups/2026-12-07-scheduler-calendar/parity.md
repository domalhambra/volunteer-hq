# Parity: the scheduler as a calendar

Mockup: `s/proposed-scheduler-calendar.html`, published as the private artifact "Proposed: the scheduler as a calendar" (https://claude.ai/artifact/5wMkrXvRPZyo2UkxeTRFwn). It is the authority for layout and clicks once Dom approves it; the spec stays the authority for rules and words. Rules: `docs/mockup-parity.md`.

Source: the Volunteer HQ review call with Dennis and Lea, 6 December 2026 (Granola note "Volunteer HQ review"). Every person, shift and address in the mockup is made up.

## What the mockup shows

- **Own link, first visit** (`/v/<token>`, `#first`): the calendar first, no history, with a step bar (1 Pick shifts, 2 Sheets, 3 Check and book). Pick one or more shifts; a Picked tray says "Nothing is booked yet" and has Next. Sheets is one screen for all the picked shifts. Check and book lists them with Remove, Add another shift and the sheets answer with Change; nothing is written until its Book button. Phone: calendar, then the day, then the steps. Desktop: calendar left, tray and the picked day right; the steps are their own screens.
- **Own link, coming back** (`#back`): a Your shifts panel sits above the calendar, fully working: each shift with Change to another shift and I can't make it, then I need more sheets and Going with a friend. Booked days carry a check. Booking skips the sheets questions because the person has sheets. A first visit has no panel.
- **Sign-up link** (`/join/<slug>`, `#join`): one field, phone or email, then Continue. The line above it reads "This will take you to a page to see shifts to book and shifts you've already booked." (Dom, 2026-12-07). Found: lands on the own page with "This is your own page. Bookmark it to come back." Signed up but not yet reviewed: "Thanks, we have your details. Lea or Dennis looks at every new sign-up first, and may call you", with no calendar and no sheets. Not found: "We couldn't find you", Try again, Open the Setup form. The sign-up link never makes a profile.
- **Own link, after a shift** (`#after`): it is the day after Rowan's shift, so the page opens with a band, "How did Saturday 12 Dec go?" and Tell us how it went. Four steps, one question each, nothing sent until Send: Did you go (Yes, as planned / Yes, but at a different time or place, with what was different / No, I couldn't go, which skips to the end); Signatures (how many, a guess is fine; how the signed sheets get back: Please pick them up from me / I'll bring them to you); The place (Busy, worth going back / Worth going back at a different time, with what time / Not worth going back, plus an optional note); Check and send, with Change on each answer. Thanks: Book another shift and I need more sheets. Outside the phone, a dashed box shows what Lea and Dennis see on Updates, and the "hasn't said how it went" line if there is no answer by the next evening.
- **Own link, runner** (`#runner`): Rowan is marked Runner on People, so the top of the page has a two-way switch, Volunteer shifts or Sheet runs (with a count waiting). Volunteer shifts is the normal page. Sheet runs shows What you're carrying, Your runs (with the full address, Open in maps and the volunteer's first name and number; Done: I dropped them off / Done: I have them, which asks the count, the planned number filled in for a drop-off; I can't do it, which puts the run back), then an amber Take sheet runs band and a second calendar: amber circles on days with runs waiting. A day lists each run as Drop off or Pick up, how many sheets, for whom, when, and only the part of town and street until it is yours. Same steps as booking: Take this run, a tray that says nothing is taken yet, Check and take, then the full address and number. A dashed box under the phone shows how Dennis turns it on: one Runner tick on the person's page in People. No other view shows the switch, runs, counts or addresses.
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

- **Booking status until sheets are in hand.** Lea can't confirm a shift until the person has sheets. Your shifts shows no status; it could say "Booked, sheets on the way" until a runner marks them delivered.
- **What to do at a shift.** The booked screen has no instructions or contact ("bring your sheets; questions, call Lea or Dennis"). Lea wanted that in a confirmation email; the app sends none, so it could live on the booked screen and in the calendar file.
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
- **Several shifts in one booking, one sheets question for all (2026-12-07, from the call: signing up for 3 at once).** My call, to meet Dom's ask to return to the picker without anything being chosen.
- **A day is bookable or not (Dom, 2026-12-07).** Bookable days are a tinted circle with a bold number; the picked day is a filled circle; every other day is plain grey. No per-day counts, no cell borders, no key. A booked day carries a check (and the word Booked on desktop).
- **Add to my calendar on the booked screen (Dom, 2026-12-07).** A calendar file the volunteer saves, so their own phone or computer reminds them the day before; the app still sends nothing. In the mockup it is the screen's primary key; Book another shift becomes primary once it is used.
- **Open spots as the app's marks (Dom asked for it more visual, 2026-12-07).** One dot per spot: filled is taken, an amber ring is open, with "2 of 4 spots open" beside them. No names.
- **Sign-up line in Dom's words (2026-12-07).** See the sign-up link above.
- **Your shifts is a working panel above the calendar (Dom, 2026-12-07),** not a line linking to a separate page. It shows only once the person has a booking.
- **Calendar line in Dom's words (2026-12-07).** Under "Hi Rowan", at both widths: "Pick a day you're available on the calendar to see shifts."
- **Proposed, from the second sweep of the call and Lea's to-do doc (2026-12-07), for Dom to confirm:** the delivery step asks no address or time, only pick up or drop off and how many sheets, with "We message you to set when and where" (Lea drives to people and settles it by text); an unreviewed sign-up on the sign-up link is held, not booked.
