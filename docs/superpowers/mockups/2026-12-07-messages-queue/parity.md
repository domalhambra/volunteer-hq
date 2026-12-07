# Parity: Messages, two layouts

Mockup: `s/proposed-messages.html`, published as the private artifact "Proposed: Messages, two layouts" (https://claude.ai/artifact/1UX3RL1mEvPToFQTaePBr9). Rules: `docs/mockup-parity.md`. Every person, place and address in it is made up.

Source: the Volunteer HQ review call with Dennis and Lea, 6 December 2026, pipeline steps 4, 6, 8 and 9. Dom, 2026-12-07: the Messages tab is centered on templated emails sent at the right time; the app still sends nothing.

## What the mockup shows

- **By step** (`#grouped`, the start view; Dom picked it, 2026-12-07): four large buttons, one per step, in pipeline order: Before Booking: Setup Form and Sheets; Confirmation: After Booking; Reminder: The Day Before; After-Shift: How Did It Go? Each shows "N to send" and who is next, with when it is due (amber when due tonight). Other emails (the week, who is free) are one quiet line under them.
- **One step** (`#step-before`, `#step-confirm`, `#step-remind`, `#step-after`): All steps, the step name, "Email 1 of 3", then one email in large type: To and the first name, the shift, when to send, Open in Gmail (primary) and Sent, next one, then the subject and the whole email. Small links: Skip for now, Don't send this one, and for reminders at one place, one email together in Bcc. Show all lists the step's emails as rows, for Lea. When a step is empty: "All reminders are sent." and a primary key to the next step with emails.
- **One queue** (`#queue`, not picked, kept to compare): every email in one list, the soonest due first.
- All views: a person with no email gets Text instead; Sent moves an email to Sent today, with Undo.
- You're booked carries the Before your shift list from the self-scheduler mockup (`claude/scheduler-calendar-mockup`, `docs/superpowers/mockups/2026-12-07-scheduler-calendar/`). Lines only Dennis can supply are gold and are left out of the email until he fills them in. The reminder carries the campaign contact line the same way.
- Why one at a time: on the Dec 6 review call Dennis called the volunteer page "too busy", "way too much", said it overwhelms him, and asked for a simple Home Highlights view beside the full one.

## Decided so far (Dom, 2026-12-07)

| Item | Decision |
|---|---|
| How did it go | Offered for 5 days after the shift, not 3. |
| Step 8 | The email links to the volunteer's own page, which asks the after-shift questions. |
| Step 9 | Sheets ready for pickup or overdue is an alert for Lea, Dennis or a runner on Updates and Pipeline, not an email on Messages. |
| Campaign contact | Waits on Dennis. Shown as a placeholder. |
| Dennis's words | Typed in Settings, Words in emails, with a Dennis approved these words tick that any edit clears. |
| Layout | Grouped by step, for now. Dom likes the one queue but expects it to overwhelm Dennis. |

## Open

- The names of the first two steps (Before Booking: Setup Form and Sheets; Confirmation: After Booking) are proposed in Dom's pattern; not yet confirmed.

## Comment threads

| Thread | Asked | Where | State |
|---|---|---|---|
| 0f56a3dd | The count after a group heading reads like a random number. | By step, each step button | mocked: the count is a pill, "3 to send" |
| 307161ce | Heading "Reminder: The Day Before". | Grouped view, step 6 heading | mocked |
| 346165af | Heading "After-Shift: How Did It Go?". | Grouped view, step 8 heading | mocked |
| bcb29808 | How would people sign up without a Setup form, now that the sign-up link has safeguards? | Setup form email, Jordan | mocked: Jordan is a person Lea added to People by hand; due the day they are added |
| 11cdc0c2 | After Don't send this one, how do you go back to it? | Every view, foot of the page | mocked: a Not sending fold (last 7 days) with Bring it back; the note after the press says where it is |
