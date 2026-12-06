# Parity: Dennis's asks (Dec 5 and 6 emails)

Mockup: `s/proposed-dennis-asks.html`, published as the artifact "Proposed: Dennis's asks" (https://claude.ai/artifact/3r6mRTLEfC1a9o23aNjr1Z). Rules: `docs/mockup-parity.md`.

The workbook side is mocked in a Drive copy of the live workbook, "PROPOSAL COPY - Dennis's asks, Dec 6 (mockup, do not use for real work)". The new rows on its tabs are made up. The rest of that copy holds real campaign data, so it stays in Dom's Drive and never enters this repo. The live workbook is unchanged.

An ask Dennis made in so many words was mocked in the workbook first, then in the app. An ask that is only implied (from Lea's notes) is mocked in the app only.

## Asks

| # | Ask | Source | Workbook (proposal copy) | App mockup anchor | State |
|---|---|---|---|---|---|
| 1 | A place to drop event tips: link, text, or flyer photo | Dennis, Dec 6, item 2 (explicit) | New **Leads** tab: Added on, From, Link, What they said, Photo, Event date, Decision, Place name, On Places? (fills itself), Notes | `#leads`, `#going` | mocked |
| 2 | Volunteers suggest a place | Lea, Dec 3 notes, item 5 (implied) | Lands in Leads with From = Volunteer | `#suggest` | mocked |
| 3 | To-dos, and who still needs literature | Dennis, Dec 6, item 3 (explicit) | New **To-dos** tab; its Still needs literature list fills itself from People, Literature (column AA) | `#todos` | mocked |
| 4 | Requested buddy | Dennis, Dec 6, item 4 (explicit) | Already live: People Z, Shifts J (Dec 6) | `#buddy` | checked 2026-12-06 |
| 5 | Sheet-review and affidavit checklist in the return prompt, after clearance | Dennis, Dec 6, ONE (explicit) | New **Wording** tab with a Cleared to send tick | `#checklist` | mocked |
| 6 | A short link instead of the long own link | Dennis, Dec 6, FIRST (explicit) | People, new **Short link** column AB (fills itself) | `#short` | mocked |

Already covered, listed on the mockup and not mocked: entering WhatsApp leads (item 1), 13 days ahead (TWO), who has blank sheets (THREE, FOUR), sign-up abuse (FIVE a), day-before reminders (FIVE c).

## Rulings

- **Requested buddy, volunteer side (Dom, 2026-12-06).** A volunteer never sees another person's name from People: no picker, no suggestions. On their own link they type a buddy's name. If it matches a person on People, the request shows on that person's own link. If the name is wrong or matches nobody, it goes to organizers in Updates and as a row on Problems, and the volunteer is not told. Organizers, signed in, can still pick from People. Mocked in `#buddy`.
- **Requested buddy, the buddy's link names the asker by first name only (Dom, 2026-12-06).** Spec section 9. The mockup said "Rowan Example"; it now says "Rowan".
- **Build all of `#buddy`, volunteer and organizer sides (Dom, 2026-12-06).** Plan: `docs/superpowers/plans/2026-12-06-requested-buddy.md`.

## Open questions for Dom

- To-dos as its own tab in the main menu, or a panel on Schedule? The mockup proposes a tab.
- Short link: our own `volunteer.ankitdc.org/go/<first name>` instead of bit.ly. Is a guessable path acceptable when the page only opens for the phone or email on that row?
- Checklist ticks: a reminder (as mocked) or a gate before the return can be planned?

## Parity check: `#buddy`, 2026-12-06

Built on `claude/requested-buddy`. Checked in the local preview with made-up data (a moved group), at phone width (375px, the browser pane's mobile preset, not 390px) and desktop width (the pane's own size, about 1024px, not 1280px). Clicks: Book <buddy> too is one tap from the saved note, as mocked. Typing a buddy is a field and Save, as mocked.

Matches: the person page line ("Avery asked to go with Blake Sample.") and its Pick from People or type a name field; the saved note after booking, with Book <buddy> too; "with <first>" on the schedule row; the volunteer's "Going with a friend? Type their name (optional)" and Save; the same thanks for a match and a miss; the Updates item with Pick the right person and Add them to People; the Problems row.

Differences. Dom accepted all seven on 2026-12-06, the seventh with new words:

1. The buddy's link puts "<First> asked to go out with you" as the panel's heading, with the shift line under it. Take that spot is a row key, not a filled one, because the page already has its one primary key (the report or the open spots).
2. The saved note says "<Buddy> is not booked on <day> (Usual days: Sat)". The mockup says "is free that day". The app knows bookings, not who is free.
3. "Not this time" is not built. The saved note goes away on its own (decisions.md, 2026-12-06).
4. The Updates item has no date or "from Rowan's own link" line. The app keeps the request's text, not when or where it was typed. The history line under What happened has both.
5. In a synced group (the live one) the person page shows the request and links to the workbook: organizers change People column Z there. Updates offers Pick the right person only. Add them to People is for moved groups.
6. Requested buddy is its own panel above Everything else on file, not a line under Usual days, so that it can hold the field and Save.
7. The volunteer's own page shows "We have your buddy request. To change it, type a different name and tap Save." and Remove my request when a request is on file. The mockup had neither. The page never shows the name. The first words, "A new name takes its place.", were unclear; Dom chose these (2026-12-06).

## Comment threads

None yet. Add each new thread here: thread id, what was asked, anchor, state.
