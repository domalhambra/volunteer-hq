# Plan: Requested buddy

Dennis asked for it on Dec 6 (item 4): "Reinstate your suggested 'Requested Buddy.' It's come up at least twice." Mockup: `docs/superpowers/mockups/2026-12-06-dennis-asks/s/proposed-dennis-asks.html`, anchor `#buddy`. Its parity list and Dom's ruling: `docs/superpowers/mockups/2026-12-06-dennis-asks/parity.md`.

## Rulings this plan follows

- **Volunteers never see a name from People** (Dom, 2026-12-06). A volunteer types a buddy's name on their own link. No picker, no suggestions, no "did you mean". They see the same thanks whether the name matches or not.
- **A match shows on the buddy's own link.** A name that matches nobody goes to organizers, in Updates and as a row on Problems.
- **First name only** (Dom, 2026-12-06). The buddy's link names the asker by first name, as spec section 9 says for shift partners. The mockup's full name is changed to match.
- **All of the `#buddy` screen is built** (Dom, 2026-12-06): the volunteer side and the organizer side.

## Where the request lives

People column Z, "Requested buddy", is the one place. Shifts column J is a workbook formula that looks it up from People, so the app never writes it.

- The reader reads "Requested buddy" when People has it (optional header) into `person.requested_buddy`, the text as typed.
- A name matches when exactly one person on People has it, by `norm`. Two people with that name, or none, is no match. The person's own name is no match.
- The reader lists a no-match as a Problem on the People row, column "Requested buddy", kind `unknown-buddy`. Like every problem it holds no cell value.

## Stages

1. **Data.** Migration: `person.requested_buddy`. People's optional header. The reader's field and the `unknown-buddy` problem with its words. `src/lib/schedule/buddy.ts`: `matchBuddy` and `askersOf`, pure. Tests on made-up rows.
2. **The volunteer's own link** (`/v/[token]`). Under their booked shifts: "Going with a friend? Type their name (optional)" and Save. The answer is always "Thanks. We'll try to put you on the same shift." A synced group writes the text to People "Requested buddy" through the outbox, by the row's hidden ID; a moved group saves it in the app.
3. **The buddy's own link.** For each person whose request matches this volunteer and who has an upcoming booking with a spot open that this volunteer could take: "<First> asked to go out with you. <First> is on <shift>. N spots left." with Take that spot, the existing take.
4. **Organizers.** Updates: the no-match item, "<Name> asked for a buddy named "<typed>". No one on People has that name.", with Pick the right person (the person page) and Add them to People. Problems: the reader's row. Person page: Requested buddy under Usual days, a field in a moved group (with a list of People to pick from) and the value with "Change this in the workbook" in a synced one. Schedule: "with <First>" after the name when the buddy is matched. After booking someone with a matched buddy: the line "<First> asked to go with <Buddy>." with Book <Buddy> too (when the buddy is free and a spot is left) or where the buddy is booked instead.
5. **Docs and checks.** Spec sections 6, 7 and 9; handbook; architecture rows; changing-things; decisions. `npm test`, `npm run check`, `npm run build`. Parity check against `#buddy` at 390px and 1280px, written in parity.md.
