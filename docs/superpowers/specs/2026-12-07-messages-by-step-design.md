# Messages by step: the right email at the right time

Status: Built 2026-12-07. Plan: `docs/superpowers/plans/2026-12-07-messages-by-step.md`.
Mockup: `docs/superpowers/mockups/2026-12-07-messages-queue/s/proposed-messages.html`, published as the private artifact "Proposed: Messages, two layouts" (https://claude.ai/artifact/1UX3RL1mEvPToFQTaePBr9). Its parity notes and comment threads: `docs/superpowers/mockups/2026-12-07-messages-queue/parity.md`.
Builds on: section 8 of `2026-12-03-volunteer-scheduling-design.md` (Messages), and `2026-12-05-sheets-at-sign-up-and-after-event-report-design.md` (the sheets question, the after-event report, the Pipeline). Where this document and section 8 disagree, this one wins.
Sources: the Volunteer HQ review call with Dennis and Lea, 6 December 2026 (Granola note "Volunteer HQ review", pipeline steps 4, 6, 8 and 9); Dom's direction and mockup comments of 7 December 2026.

Mockup authority (`docs/mockup-parity.md`): the mockup decides layout and clicks; this document decides rules and words. Where they disagree, ask Dom.

Every name, address and count in this document is made up.

A choice made here without a ruling from Dom, Lea or Dennis is marked **Decision** with its reason, so it can be overturned.

## 1. Why

On the 6 December call Dennis and Lea asked for automated emails: a confirmation after booking with what to bring (step 4), a reminder the day before (step 6), a follow-up after the shift (step 8), and alerts when sheets are ready or overdue (step 9). Lea sends all of these by hand today.

The app sends no email (decisions.md, 2026-12-03). Dom, 7 December: he is not ruling out a sending service, but is not sure the campaign wants to pay for one. For now the Messages tab becomes the place where the right email for the right person is ready at the right time, and the organizer still presses Send in their own Gmail.

The app already writes most of these emails. What is missing:

- **You're booked** carries no "Before your shift" list, and in a synced group it is never offered for a booking typed on Shifts in the workbook. That is most bookings in the live group.
- **The reminder** has no campaign contact.
- **How did it go** is offered for 3 days only, and asks for counts and the sheets' way back, not the rest of Dennis's step 8 questions.
- **Ask about sheets** and **the Onboarding form** are offered only one at a time from Pipeline and People, never on Messages.
- The page is a long list of cards with five buttons each. On the call Dennis said the volunteer page was "too busy", "way too much", and that it overwhelms him. He asked for a simple Home Highlights view beside the full one.

## 2. Goals, non-goals, anti-goals

**Goals**

- Messages opens on four steps of Dennis's pipeline, each with how many emails wait and who is next.
- Inside a step, one email at a time, in large type, with one primary key: Open in Gmail. Then Sent, next one.
- Every email Dennis's steps 4, 6 and 8 call for is offered on its own, at the right time, in synced and moved groups, including bookings typed in the workbook.
- The lines only Dennis can write (the Before your shift list, the campaign contact) are typed once by an organizer and appear in every email that needs them, only after an organizer marks them ready to send.
- Anything not sent can be brought back.

**Non-goals**

- Sending email or text from the app. The guardrail stands.
- Step 9 (sheets ready for pickup or overdue). It is an alert for Lea, Dennis or a runner on Updates and Pipeline, not an email to a volunteer (Dom, 2026-12-07).
- Editing whole templates in the app. Only Dennis's lines are editable (section 6).
- Shift changed for a move typed in the workbook. It stays offered only for a change an organizer makes in the app, as now.
- Building the one-queue layout. It stays in the mockup for comparison only.
- The after-shift page itself (did you go, what was the place like, book another). That belongs to the self-scheduler work (`claude/scheduler-calendar-mockup`).
- New words for How did it go. **Decision:** this build keeps today's words and link (`/report?booking=`), which match the report page that exists. The mockup's longer line ("We'll ask if you went as planned...") ships with the after-shift page, so no email promises questions its page does not ask.

**Anti-goals**

- A page Dennis cannot read at a glance. If the step home grows past four buttons and one quiet line, it has failed.
- A flood. Turning this on must not offer an email for every booking and person already in the workbook.
- An email that goes out with a [bracketed] line in it.

## 3. Approaches considered

| Approach | Gains | Costs | Chosen |
|---|---|---|---|
| One queue: every email in one list, soonest due first | Lea works top to bottom; nothing urgent sits low | Ten rows of three buttons each; the "too busy" Dennis rejected | No, kept in the mockup to compare |
| Grouped by step, as a list | Matches Dennis's pipeline words | Still the whole list at once | No |
| **By step, one email at a time** | Dennis sees one decision at a time, like the calendar the call agreed on; Lea keeps the list behind Show all | A step view and a "next email" pointer to build | **Yes** (Dom, 2026-12-07: "grouped by step for now"; "mock it up", then "I like it so far, write the spec") |

## 4. The four steps and their emails

The step names are Dom's for steps 6 and 8. The other two are proposed in the same pattern and not yet confirmed (section 11).

| Step | Email | Offered when | Leaves the step when |
|---|---|---|---|
| Before Booking: Send Onboarding Form, Ask About Sheets | Onboarding form (`setupFormAsk`) | A person with no Onboarding form on file, not archived, first seen in the last 7 days, and the group has a Onboarding form link | Sent, not sending, or Onboarding form on file |
| Before Booking: Send Onboarding Form, Ask About Sheets | Ask about sheets (`askSheets`) | Petition on; a booked or confirmed booking with no sheets plan, whose shift is today or later and within `LATE.sheetsSoonDays` (3) days | Sent, not sending, a sheets plan exists, or the shift starts |
| Confirmation: After Booking | You're booked (`booked`) | A booking first seen as booked or confirmed after this feature ships, shift in the future, by any source: the app, the volunteer's link, or a row typed on Shifts | Sent, not sending, or the shift starts |
| Confirmation: After Booking | Shift changed (`changed`) | An organizer moved or took off a person in the app, as now | Sent, not sending, or the shift starts |
| Reminder: The Day Before | Reminder, per person (`reminder`) and per place in Bcc (`placeReminder`) | As now: tomorrow's shifts, and the day after's from 5 pm today. Never a pencilled-in person | Sent, not sending, or the shift starts |
| After-Shift: How Did It Go? | How did it go (`howDidItGo`) | A shift that ended in the last 5 days whose report is not finished (Dom, 2026-12-07: was 3) | Sent, not sending, the report is finished, or 5 days pass |

**Decision: You're booked wins over a reminder.** When a booking was first seen as booked inside its reminder window (from 5 pm two days before the shift), the reminder for that person is not offered, whether You're booked is waiting, sent or not sending. The You're booked email already names the day, place and list. Why: two emails in one evening for one shift is noise.

**Decision: the Onboarding form email stops after 7 days.** After that the person keeps the existing Send the Onboarding form key on People and Pipeline. Why: the step should hold today's work, not a backlog.

People reach Before Booking by being added to People by hand: a name and cell from Ankit's list, or someone met at an event. The sign-up link never lets anyone book without a Onboarding form on file (thread bcb29808).

### When it is due, and the words

Each email has a due time. Within a step, emails are in due order, then by shift time. The step button's "Next:" line names the first.

| Email | Due | Words on the page |
|---|---|---|
| Reminder | 8 pm the evening before the shift | "Send before 8 pm today", or "Send tomorrow, before 8 pm" |
| You're booked, Shift changed | When first offered | "Send now" |
| Onboarding form | When first offered | "Send now" |
| Ask about sheets | 3 days before the shift, which is when it is first offered | "Send now" |
| How did it go | The morning after the shift | "N days left to ask" |

The "Next:" line and the due words are amber (`--limonite-ink`) when the email is due before 8 pm today. Everything else is plain.

## 5. The page

### 5.1 Step home (`/messages`)

- Heading "Messages to send", then one line: "Pick a step. You send one email at a time."
- Four buttons, one per step, in pipeline order (section 4), each a whole-width link: the step name, a pill with "N to send", and under it "Next: <first name>. <due words>." A step with nothing waiting stays in the list, greyed, with "All sent", and is not a link.
- One quiet line: "Other emails: Write the week's email · Ask who is free next week · Tomorrow as a text". **Decision:** "Tomorrow as a text" is the existing copy block, moved behind a link to keep the home to four buttons.
- At the foot: Sent today (a fold), then Not sending (a fold, shown only when it holds something).
- The main menu shows the total waiting as a pill after "Messages".

### 5.2 One step (`/messages/<step>`)

The step slugs are `before`, `confirm`, `remind` and `after`.

- A row key "All steps" back to `/messages`.
- The step name as the page heading, then "Email 1 of 3".
- One email, on paper, in large type:
  - "To <first name>" at title size.
  - The shift in words, the due words, and a short note in muted text (for example "Not confirmed yet", "Typed on Shifts by Lea", "No Onboarding form on file").
  - No email on file: an amber line "No email on file. Text <first> at <phone> instead." and the primary key becomes "Text <first>" (`smsLink`).
  - Two keys: **Open in Gmail** (primary, `gmailLink`) and **Sent, next one**.
  - If Dennis's lines are not ready (section 6): a limonite tag "N lines wait for Dennis" and "Left out of the email until Dennis fills them in."
  - "Subject:" and the subject, then the whole email.
  - Small links: Skip for now (only when the step holds more than one), Don't send this one, and, for a reminder at a place with two or more people who have email, "Or one email to <names> together", which opens the per-place Bcc email.
- Under the card, a fold "Show all N" lists the step's emails as rows (due, kind, first name, shift; Open in Gmail, Sent, Dismiss; Show the message). It is for Lea.
- When the step is empty: "All <step's emails> are sent." and one primary key to the next step that has something, or "Nothing left to send. You are done for now."

Sent, next one records the mark and shows the next email in the step. Skip for now moves to the next email and keeps the skipped one in place; it is not saved. The page works without JavaScript: every key is a link or a form post, and the step view takes the email to show from the query (`?at=<about>`).

### 5.3 Sent today and Not sending

- **Sent today** lists what was marked sent since midnight in the group's time zone: kind, first name, time, and Undo for the organizer's own marks. Undo deletes the `message_sent` row and its contact line.
- **Not sending** lists what was marked not to send in the last 7 days, newest first, each with **Bring it back**. Bring it back deletes the dismissed `message_sent` row, so the email returns to its step if it is still offered. The note after Don't send this one says: "Not sending this one. Changed your mind? Not sending, at the foot of the page, has Bring it back." (thread 11cdc0c2). Nothing goes on the person's history either way, as now.

### 5.4 What stays

- `/messages?only=<about>`, the single-email job page that Pipeline and People open, stays as it is.
- The I sent it mark still writes the person's contact history (`markSent`).
- Clicks to send one email: Open in Gmail, Send in Gmail, Sent here. Three.

## 6. Dennis's words

Two blocks of words only Dennis can write. Both are typed in Settings by an organizer, under a new section "Words in emails" (Dom, 2026-12-07: Settings, not a workbook tab).

- **Before your shift**: one item per line. It starts filled with the self-scheduler's draft (`claude/scheduler-calendar-mockup`, `proposed-scheduler-calendar.html`, the `BEFORE` list): the four known lines, and four lines that hold a [bracketed] note of what Dennis must supply (how to collect signatures, the circulator affidavit, the DC Board of Elections registration link, the campaign contact).
- **Questions on the day**: one line, the campaign contact name and number. Starts empty.
- Each block has an approval: "Not yet approved by Dennis." beside **Mark approved**, or "Approved by Dennis." beside **Take back approval**. Until it is approved, the whole block is left out of every email. Saving any change to a block's words takes the approval back (Dom, 2026-12-07), so nothing unapproved goes out after an edit. **Mark approved** carries a fingerprint of the words the page showed, and changes nothing when the stored words differ (changed in another tab), with a note to read them again.
- After it is approved, any line that still holds text in square brackets is left out of the email.

Where they appear:

- **You're booked**: after the shift block, "Before your shift:" and the list, one "- " item per line; then "Questions on the day: " and the contact.
- **Reminder, per person and per place**: "Questions on the day: " and the contact, before the friend line.
- **Decision:** the self-scheduler's booked screen and calendar file are to read the same stored words, so Dennis approves them once. Wiring them is not part of this build: those screens are on the unmerged `claude/scheduler-calendar-mockup` branch, and that work reads the columns in section 8 when it lands.

On the page, a left-out line is shown in the email preview in gold with the tag from section 5.2. Open in Gmail, Copy and Text never carry it.

**Decision: only Dennis's lines are editable, not whole templates.** Why: the rest of each email carries links, dates and names the app fills in; a hand edit can break them, and Dennis asked for fewer words, not more control. Who presses Mark approved is the organizers' business; the app records who approved it and when, in History.

## 7. Synced, moved and mirror groups

| | Synced (the live group) | Moved | Mirror |
|---|---|---|---|
| You're booked for a row typed on Shifts | Yes, first seen after ship | Not applicable | Yes, first seen after ship, with no link |
| Links in emails | The volunteer's own link | The volunteer's own link | None: "Reply to this email" wording, as now |
| Shift changed | App changes only | App changes only | Never |
| Ask about sheets | Yes, link to the sheets page | Yes | Yes, "Reply and tell us" |

A synced read already brings each Shifts row in as a booking. "First seen as booked" is new (section 8): the reader stamps it the first time a row reads Tentative or Confirmed, and the app's own booking path stamps it when it writes one. Asked rows (pencilled) are not stamped until they become Tentative.

## 8. Data

- `booking.booked_seen_at` (timestamp, null): the first time the app saw this booking booked or confirmed. Set by the reader and by `src/lib/server/app/book.ts`. A null row is never offered You're booked. This is what stops the flood.
  - The migration leaves workbook rows null. **Decision:** it stamps every booking made by an organizer in the app or at sign-up (source organizer or signup, the bookings the old Messages page offered You're booked for) whose shift is in the future and whose You're booked has no `message_sent` row, so what Messages offers today does not vanish on ship day. A booking on the volunteer's own link (source volunteer) stays null, as the old page never offered it. The stamp is 7 days before the migration time, not the migration time itself: a stamp inside a shift's reminder window (from 5 pm two days before) would make You're booked win and hold back that shift's reminder.
  - **Decision: a first read stamps nothing.** When a read finds the group's booking table empty (a group's first read, or a reconnect after Stop removed the mirrored tables), it leaves every row it inserts null. The same holds for `person.first_seen_at` and an empty person table. Why: otherwise a reconnect offers You're booked for every future booking and the Onboarding form to everyone without one.
- `person.first_seen_at` (timestamp, null): set by the reader when it inserts a People row it has not seen, and by the app when it adds a person. Existing rows stay null and are never offered the Onboarding form email.
- `org.before_shift_words` (text), `org.before_shift_ready` (boolean), `org.day_contact_words` (text), `org.day_contact_ready` (boolean).
- `LATE.reportAskDays` becomes 5. It is used only by `reportMessages`.
- A dismissed `message_sent` row keeps its `person_key` (today it is written null), so Not sending can name the person. The kind is read from the `about` prefix (`reminder:`, `booked:`, `report:` and so on).

No cell value is logged. The new columns hold no volunteer data beyond what the tables already hold.

## 9. Tests

Fixtures use made-up rows only.

- A booking first read as Tentative after ship is offered You're booked; one read before ship (null) is not; an Asked row is not until it reads Tentative.
- Saving a change to a block takes back its approval.
- You're booked carries Dennis's list and contact only once approved; a bracketed line is left out of the Gmail link and Copy text, and shown in the preview.
- The reminder carries the contact line once approved, per person and per place.
- A booking whose You're booked waits and whose shift is tomorrow gets no reminder.
- How did it go is offered on day 5 after the shift and not on day 6.
- A first read into an empty group stamps no booking and no person; a later read stamps only the rows it has not seen.
- An app booking made before ship, still waiting for You're booked, is still offered after the migration.
- The Onboarding form email is offered for a person first seen today with no Onboarding form, not for a null `first_seen_at`, and not after 7 days.
- Ask about sheets is offered 3 days before the shift and leaves once a sheets plan exists.
- Bring it back returns a dismissed email to its step; Undo on Sent today returns a sent one and removes the contact line.
- The step home lists four steps with counts and the next name; a step view shows one email and "Email 1 of N"; both render on the server without JavaScript.
- Parity with the mockup at 390px and 1280px (`docs/mockup-parity.md`).

## 10. Left to the builder

- How the step view keeps its place between posts (query, cookie or the about of the shown email).
- The exact `about` keys for the two new offers on the list (reuse `setup:` and `sheets:`).
- Where the due-time logic lives, as long as it is pure and tested.
- Whether Show all reuses `MessageCard` or a new row component.

## 11. Open

For Dom:

- Settled 2026-12-07 (Dom): the first step is "Before Booking: Send Onboarding Form, Ask About Sheets", and the form is the Onboarding form everywhere the app shows it. The workbook's People column is renamed "Onboarding form on file" too (Dom, 2026-12-07); the reader still reads the old name.

- Dennis's hand-in checklist (`docs/superpowers/mockups/2026-12-06-dennis-asks/parity.md`, ask 5) was mocked on a workbook Wording tab with a Cleared to send tick. With these words in Settings, it may belong in Words in emails too, so all of Dennis's approved wording sits in one place.

For Dennis (through Dom):

- The four bracketed lines and the campaign contact.
- Who supplies clipboards, palm cards and stickers: the volunteer or the campaign (from the self-scheduler mockup).
- Where his "photos or videos of you collecting" note goes.

## 12. Changes to earlier documents

- Volunteer scheduling design, section 8: the "Offered when" column for You're booked now includes bookings typed in the workbook (section 4); the page is by step (section 5); How did it go is offered 5 days.
- `docs/handbook.md`, "Sending messages", is rewritten when this is built.
