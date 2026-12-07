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

## Parity checklist: by step

Every element and click of `#grouped` and `#step-<slug>` in the mockup. Task 8 of `docs/superpowers/plans/2026-12-07-messages-by-step.md` builds each one; its review and the parity check mark each `built`, then `checked` with the date. The one-queue view is not built. Words follow the spec where it differs.

| # | Where | Element or click | State |
|---|---|---|---|
| H1 | Home | Heading "Messages to send", then the muted line "Pick a step. You send one email at a time." No other intro paragraph, and no Write the week's email or ask-who-is-free keys at the top | mocked |
| H2 | Home | Four whole-width buttons, one column, in order: Before Booking: Setup Form and Sheets; Confirmation: After Booking; Reminder: The Day Before; After-Shift: How Did It Go? Metal key look, 64px or taller | mocked |
| H3 | Home | On each button: the name in bold at h2 size, a blue pill "N to send" to its right | mocked |
| H4 | Home | Under the name: "Next: <first name>. <due words>." muted; amber and bold when due before 8 pm today | mocked |
| H5 | Home | A step with nothing waiting: greyed, flat, not a link, "All sent" in place of the pill | mocked |
| H6 | Home | One quiet line: "Other emails: Write the week's email · Ask who is free next week · Tomorrow as a text", three links | mocked |
| H7 | All views | Sent today fold at the foot: "<kind>, to <first>, <time>" per line, Undo on the organizer's own marks | mocked |
| H8 | All views | Not sending fold under it, only when it holds something; summary "Not sending · N"; the line "Emails you chose not to send in the last 7 days. Bring one back and it goes back in its step."; Bring it back on each | mocked |
| H9 | Menu | "Messages" carries a pill with the number waiting | mocked |
| S1 | Step | Row key "All steps" above the heading, back to the home | mocked |
| S2 | Step | The step name as the page heading, then "Email i of n" muted | mocked |
| S3 | Step | One email on paper, about 44rem wide, in this order: To, the shift, due and note, keys, held tag, subject, the email, small links | mocked |
| S4 | Step | "To <first name>" at title size, bold | mocked |
| S5 | Step | The shift in words ("Tue Dec 8, Fixture Park, 10 am to 12 pm"); for a change "Was ... Now ..." | mocked |
| S6 | Step | Due words (amber and bold when soon), then " · <note>" muted | mocked |
| S7 | Step | Open in Gmail as the one primary key, Sent, next one as a row key beside it | mocked |
| S8 | Step | No email: amber line "No email on file. Text <first> at <phone> instead." and Text <first> as the primary key | mocked |
| S9 | Step | Held lines: limonite tag "N lines wait for Dennis" and "Left out of the email until he fills them in." | mocked |
| S10 | Step | "Subject: <subject>" muted, then the whole email in a sunk box at body size, held lines shown inline in gold | mocked |
| S11 | Step | Small links in one row: Skip for now (only when the step holds more than one), Don't send this one, and for a shared-shift reminder "Or one email to <names> together" | mocked |
| S12 | Step | Under the card, a row-key fold "Show all n" listing the step's emails | mocked |
| S13 | Step | Sent, next one shows the next email in the step; the note says "Marked sent. It is on the person's history. Undo is under Sent today." | mocked |
| S14 | Step | Don't send this one: the note "Not sending this one. Changed your mind? Not sending, at the foot of the page, has Bring it back." and the next email shows | mocked |
| S15 | Step | Empty step: "All <reminders> are sent." in bold, then a primary key "Next: <step name>" to the next step with emails, or "Nothing left to send. You are done for now." | mocked |
| S16 | Step | Phone width (390px): nothing wider than the screen; keys wrap under the text | mocked |
