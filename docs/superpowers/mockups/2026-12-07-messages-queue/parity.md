# Parity: Messages, two layouts

Mockup: `s/proposed-messages.html`, published as the private artifact "Proposed: Messages, two layouts" (https://claude.ai/artifact/1UX3RL1mEvPToFQTaePBr9). Rules: `docs/mockup-parity.md`. Every person, place and address in it is made up.

Source: the Volunteer HQ review call with Dennis and Lea, 6 December 2026, pipeline steps 4, 6, 8 and 9. Dom, 2026-12-07: the Messages tab is centered on templated emails sent at the right time; the app still sends nothing.

## What the mockup shows

- **One queue** (`#queue`, the start view): every message due, the soonest first, one row each: when it is due, the kind, the first name, the shift, then Open in Gmail, Sent and Dismiss. Only the top row's Open in Gmail is the primary key. Show the message opens the address, subject and words, with Copy keys.
- **Grouped by step** (`#grouped`): the same rows under four headings: You're booked and shift changes (step 4), Reminders for the day before (step 6, one subheading per day), How did it go (step 8), Setup form and sheets.
- Both: reminders for one place offer one email in Bcc; a person with no email gets Text instead; Sent moves a row to Sent today, with Undo.
- You're booked carries the Before your shift list from the self-scheduler mockup (`claude/scheduler-calendar-mockup`, `docs/superpowers/mockups/2026-12-07-scheduler-calendar/`). Lines only Dennis can supply are gold and are left out of the email until he fills them in. The reminder carries the campaign contact line the same way.

## Decided so far (Dom, 2026-12-07)

| Item | Decision |
|---|---|
| How did it go | Offered for 5 days after the shift, not 3. |
| Step 8 | The email links to the volunteer's own page, which asks the after-shift questions. |
| Step 9 | Sheets ready for pickup or overdue is an alert for Lea, Dennis or a runner on Updates and Pipeline, not an email on Messages. |
| Campaign contact | Waits on Dennis. Shown as a placeholder. |
| Layout | Grouped by step, for now. Dom likes the one queue but expects it to overwhelm Dennis. |

## Open

- How the grouped page stays calm enough for Dennis (review call, Dec 6: "too busy", "way too much", a simple Home Highlights view, large type).

## Comment threads

| Thread | Asked | Where | State |
|---|---|---|---|
| 0f56a3dd | The count after a group heading reads like a random number. | Grouped view, each step heading | mocked: the count is a pill, "3 to send" |
| 307161ce | Heading "Reminder: The Day Before". | Grouped view, step 6 heading | mocked |
| 346165af | Heading "After-Shift: How Did It Go?". | Grouped view, step 8 heading | mocked |
