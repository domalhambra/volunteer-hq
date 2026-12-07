# Messages by step Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Messages opens on four steps of Dennis's pipeline and shows one email at a time, offers every email steps 4, 6 and 8 call for (including bookings typed in the workbook), and carries Dennis's approved words from Settings.

**Architecture:** Two new timestamps (`booking.booked_seen_at`, `person.first_seen_at`) record when the app first saw a booking booked or a person added; a first read stamps nothing. Pure modules decide Dennis's lines, each email's step and due time. `outbox.ts` gathers every offer into one sorted list; `/messages` shows the steps and `/messages/[step]` one email at a time. The app still sends nothing.

**Tech Stack:** SvelteKit 2 (Svelte 5 runes), TypeScript, Drizzle ORM on Postgres (Neon; PGlite in tests), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-messages-by-step-design.md`. Mockup (authority for layout and clicks): `docs/superpowers/mockups/2026-12-07-messages-queue/s/proposed-messages.html`, views `#grouped` and `#step-<slug>`. Open the mockup in a browser before building any screen.

## Global Constraints

- The app sends no email and no text. Open in Gmail uses `gmailLink`; Text uses `smsLink`.
- Real volunteer data never enters the repo: tests and fixtures use made-up rows only.
- Never log a cell value. Logs carry tab names, row numbers, counts and error kinds only.
- Every query on a group table goes through `forOrg`.
- Pages render on the server and forms work without JavaScript.
- Interface: information first, body text 18px or larger, controls 36px or taller, one primary action per screen, no gendered pronouns, no em dashes.
- Colours only from `src/lib/styles/tokens.css` and `materials.css` variables; no hex outside them. Amber due words use `--limonite-ink`; held lines use `--limonite-wash` with `--limonite-ink`.
- Step names, exactly: "Before Booking: Setup Form and Sheets", "Confirmation: After Booking", "Reminder: The Day Before", "After-Shift: How Did It Go?". Slugs: `before`, `confirm`, `remind`, `after`.
- `LATE.reportAskDays` = 5. Setup form offer window: 7 days. Sheets ask window: `LATE.sheetsSoonDays` (3). Not sending list: 7 days. Reminder due: 8 pm the evening before.
- Work on `claude/messages-right-time`; never commit to `main`. No model name, Co-Authored-By or "Generated with" line in any commit, PR or file.
- `npm test`, `npm run check` and `npm run build` pass before each commit. Quote only paths that exist (the docs check fails on a dead path).

## Review Focus

1. **A person with no email and no phone.** Expect the step view to say "No email or phone on file." with **Copy the message** as the primary key, never a broken `sms:` link. Test in Task 8.
2. **A stale `?at=` (the email was sent in another tab, or its booking was cancelled).** Expect the step view to show the first email still waiting, not an error or a blank card. Test in Task 8.
3. **A Shifts row that gains an ID between reads (`booking:` key becomes `row:`).** Expect `booked_seen_at` to survive the rekey and no second You're booked. Test in Task 2.
4. **A reminder still unsent after 8 pm the evening before.** Expect "Send now" in amber, not "Send before 8 pm today". Test in Task 5.
5. **Dennis's words typed with blank lines, trailing spaces or Windows line endings.** Expect blank lines dropped and each item trimmed. Test in Task 3.

---

### Task 1: Columns and migration

**Files:**
- Modify: `src/lib/server/db/schema.ts` (`booking`, `person`, `org`, `KEPT_ON_READ`)
- Create: `drizzle/0021_messages_by_step.sql` (generated, then the backfill appended), plus the journal and snapshot `npm run db:generate` writes
- Test: `tests/db/messagesBackfill.test.ts`

**Interfaces:**
- Produces: `booking.booked_seen_at: timestamp | null`; `person.first_seen_at: timestamp | null`; `org.before_shift_words: text | null`, `org.before_shift_ready: boolean` (default false), `org.day_contact_words: text | null`, `org.day_contact_ready: boolean` (default false). `KEPT_ON_READ.booking` gains `'booked_seen_at'`; `KEPT_ON_READ.person = ['first_seen_at']`.

- [ ] **Step 1: Write the failing test** `tests/db/messagesBackfill.test.ts`: `the backfill stamps waiting app bookings and leaves the rest null`. Use `testDb()`, a made-up group with one future shift and five bookings: source `organizer` booked (expect stamped), source `signup` confirmed (stamped), source `workbook` booked (null), source `organizer` booked with a `message_sent` row `booked:<key>` (null), source `organizer` booked on a past shift (null). Set every `booked_seen_at` to null, then run the backfill statement read from `drizzle/0021_messages_by_step.sql` (the part after the last `--> statement-breakpoint`) with `db.execute(sql.raw(...))`, and assert which rows are non-null.
- [ ] **Step 2: Run** `npx vitest run tests/db/messagesBackfill.test.ts`. Expected: FAIL (no column / no file).
- [ ] **Step 3: Add the columns** to `schema.ts` and the two `KEPT_ON_READ` entries, so a read's upsert never overwrites them. Run `npm run db:generate`, rename the file to `0021_messages_by_step.sql` (update the journal tag), and append:

```sql
--> statement-breakpoint
UPDATE "booking" SET "booked_seen_at" = now()
WHERE "source" IN ('organizer', 'volunteer', 'signup')
  AND "state" IN ('booked', 'confirmed')
  AND EXISTS (SELECT 1 FROM "shift" s WHERE s."org_id" = "booking"."org_id" AND s."source_key" = "booking"."shift_key" AND s."date" >= current_date)
  AND NOT EXISTS (SELECT 1 FROM "message_sent" m WHERE m."org_id" = "booking"."org_id" AND m."about" = 'booked:' || "booking"."source_key");
```
- [ ] **Step 4: Run** `npm test`. Expected: PASS, including every existing test (seeded groups now migrate with the new columns).
- [ ] **Step 5: Commit** `git commit -m "Messages by step: first-seen columns, Dennis's words columns, backfill for waiting app bookings"`.

### Task 2: Stamp first seen

**Files:**
- Create: `src/lib/server/mirror/firstSeen.ts`
- Modify: `src/lib/server/mirror/store.ts` (`store`, inside the batches loop)
- Modify: `src/lib/server/app/history.ts` (`insertTracked`, `updateTracked`)
- Test: `tests/mirror/firstSeen.test.ts`, `tests/app/firstSeen.test.ts`

**Interfaces:**
- Consumes: Task 1 columns.
- Produces, pure, in `firstSeen.ts`:
  - `export const BOOKED = ['booked', 'confirmed'] as const;`
  - `newlyBooked(before: Map<string, string> | null, after: { key: string; state: string }[]): string[]` returns the keys now booked or confirmed that were absent or not booked before. `before === null` (the table was empty) returns `[]`.
  - `newlyAdded(before: Set<string> | null, after: string[]): string[]`, same rule for people.
- Produces in `history.ts`: when `table === 'booking'`, `insertTracked` sets `booked_seen_at = new Date()` if the new state is booked or confirmed and the values carry none; `updateTracked` sets it when the state moves from not booked to booked or confirmed and `before.booked_seen_at` is null. When `table === 'person'`, `insertTracked` sets `first_seen_at = new Date()`.

- [ ] **Step 1: Write the failing tests.**
  - `tests/mirror/firstSeen.test.ts`, pure: `newlyBooked(null, [...])` is `[]`; a key absent before and Tentative now is returned; a key booked before is not; a key pencilled before and booked now is returned; a pencilled key now is not. Same three cases for `newlyAdded`.
  - Same file, against `applyRead` with `makeWorkbook()` (pattern from `tests/mirror/store.test.ts`): the first read into a new group leaves every `booked_seen_at` and `first_seen_at` null; a second read that adds one Tentative Shifts row and one People row stamps those two only, with the read's `now`; `a row that gains an ID keeps its stamp` (add an ID cell to a stamped row, read again, the `row:` booking has the same `booked_seen_at`).
  - `tests/app/firstSeen.test.ts`: `placePerson` (book) stamps the booking; a pencil-in does not, and answering yes stamps it; confirming a booking that already has a null stamp from before ship leaves it null; adding a person through `src/lib/server/app/personEdit.ts` stamps `first_seen_at`.
- [ ] **Step 2: Run** `npx vitest run tests/mirror/firstSeen.test.ts tests/app/firstSeen.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `store`, for the booking batch, read the group's bookings (key and state) after `carryOverKeys` and before `upsert`; an empty result means `null`. After the upsert, `update booking set booked_seen_at = now` for `newlyBooked(...)`. Do the same for the person batch with `newlyAdded`. Then the two `history.ts` hooks.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Messages by step: stamp when a booking is first seen booked and a person first seen"`.

### Task 3: Dennis's lines in the emails

**Files:**
- Create: `src/lib/schedule/dennisWords.ts`
- Modify: `src/lib/schedule/messages.ts` (`Message`, `booked`, `reminder`, `placeReminder`)
- Modify: `src/lib/components/MessageCard.svelte` (the full-message preview and the held tag)
- Test: `tests/schedule/dennisWords.test.ts`, `tests/schedule/messages.test.ts`, `tests/components/messageCard.test.ts`

**Interfaces:**
- Produces in `dennisWords.ts`:
  - `export type Line = { text: string; held: boolean };`
  - `export const DEFAULT_BEFORE_SHIFT: string`, these seven lines joined by `\n`, exactly:
    `Your petition sheets, printed on 8½ × 14 paper. Printed, not photocopied.` / `A black pen.` / `Two clipboards, with the campaign QR code on the back.` / `Palm cards and stickers to hand out.` / `How to collect signatures: [Dennis's instructions]` / `The circulator affidavit: [how to fill it in, from Dennis]` / `Not registered to vote in DC? [DC Board of Elections online registration link]`
  - `export const DEFAULT_DAY_CONTACT = '[campaign contact name and number]';`
  - `beforeShiftLines(words: string | null, ready: boolean): Line[]`: `words ?? DEFAULT_BEFORE_SHIFT`, split on `\r?\n`, trimmed, blanks dropped; `held = !ready || /\[[^\]]*\]/.test(text)`.
  - `dayContactLine(words: string | null, ready: boolean): Line | null`: null when the trimmed words are empty; text `Questions on the day: <words>`; held by the same rule.
  - `export type DennisWords = { before: Line[]; contact: Line | null };` and `dennisWords(org: { before_shift_words: string | null; before_shift_ready: boolean; day_contact_words: string | null; day_contact_ready: boolean }): DennisWords`.
  - `heldCount(lines: Line[] | undefined): number`.
- Produces in `messages.ts`: `Message.lines?: Line[]`, every line of the email in order with held ones marked, set only when one is held. `body` never contains a held line and never has two blank lines in a row. `booked(o: {...; words?: DennisWords | null})`; `reminder(o: {...; contact?: Line | null})`; `placeReminder(o: {...; contact?: Line | null})`.

- [ ] **Step 1: Write the failing tests.**
  - `dennisWords.test.ts`: the default list gives 7 lines with the last 3 held when ready is true, all 7 held when false; `"A black pen.\r\n\r\n  Clipboards  \n"` gives two lines, trimmed (Review Focus 5); an empty contact gives null; a ready contact with no brackets is not held.
  - `messages.test.ts`: `booked` with ready words and a ready contact has a body containing `Before your shift:\n- Your petition sheets, printed on 8½ × 14 paper. Printed, not photocopied.` and `Questions on the day: Sam Example, 555-0100`, and no `lines`; with the default (bracketed) words its body has no `[` and `lines` holds 3 held lines; with nothing ready the body has no `Before your shift:` and no blank-line pair; `reminder` and `placeReminder` put the contact line before `Bringing a friend?`; `gmailLink` of a message with held lines contains none of their text.
  - `messageCard.test.ts`: rendering a message with held lines shows `3 lines wait for Dennis` and each held line inside an element with class `held`; Copy the message copies `body` only.
- [ ] **Step 2: Run** the three files. Expected: FAIL.
- [ ] **Step 3: Implement** the module, the template changes, and the preview: when `message.lines` is set, the full-message block renders each line, held ones in `<span class="held">`, followed by the tag "N lines wait for Dennis" and "Left out of the email until he fills them in." (mockup `#step-confirm`).
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Messages by step: Dennis's Before your shift list and contact line, held until approved"`.

### Task 4: Words in emails, in Settings

**Files:**
- Modify: `src/lib/server/app/settings.ts`
- Modify: `src/routes/(app)/settings/+page.server.ts`, `src/routes/(app)/settings/+page.svelte`
- Test: `tests/app/dennisWordsSettings.test.ts`

**Interfaces:**
- Consumes: Task 1 columns; `DEFAULT_BEFORE_SHIFT`, `DEFAULT_DAY_CONTACT` from Task 3.
- Produces in `settings.ts`:
  - `type WordsBlock = 'before_shift' | 'day_contact'`
  - `saveWords(db: Db, orgId: string, by: string, block: WordsBlock, words: string): Promise<{ changed: boolean }>`: stores the words; when they differ from what is stored (null compares as the default), sets `<block>_ready = false` (Dom, 2026-12-07) and logs `Changed the <Before your shift list | campaign contact> in emails. It needs Dennis's approval again.` with `logChange`.
  - `approveWords(db: Db, orgId: string, by: string, block: WordsBlock, ready: boolean): Promise<void>`: sets the flag and logs `Marked the <...> approved by Dennis.` or `Took back Dennis's approval of the <...>.`
- Produces: Settings section "Words in emails" (organizers only, every mode): for each block a textarea (the stored words or the default), **Save words**, then a separate one-press form: "Dennis approved these words" with **Mark approved** or, once ready, "Approved." and **Take back approval**. Actions `words` and `approve`.

- [ ] **Step 1: Write the failing tests:** saving unchanged words keeps `ready`; saving changed words clears it and writes one History line with the words above; approving sets it and logs; a viewer's post is refused (pattern from other Settings actions); the page shows the default list when the column is null.
- [ ] **Step 2: Run** `npx vitest run tests/app/dennisWordsSettings.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the two functions, the two actions and the section (after "How volunteers reach you").
- [ ] **Step 4: Run** `npm test && npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Messages by step: Words in emails in Settings, approval cleared by any edit"`.

### Task 5: Steps and due times

**Files:**
- Create: `src/lib/schedule/steps.ts`, `src/lib/schedule/due.ts`
- Modify: `src/lib/schedule/custody.ts` (`LATE.reportAskDays: 5`)
- Test: `tests/schedule/steps.test.ts`, `tests/schedule/due.test.ts`

**Interfaces:**
- Produces in `steps.ts`: `export type StepSlug = 'before' | 'confirm' | 'remind' | 'after';` `export const STEPS: readonly { slug: StepSlug; name: string; emails: string }[]` in that order with the names from Global Constraints and `emails` = `'setup forms and sheets questions'`, `'confirmations'`, `'reminders'`, `'after-shift emails'`; `stepOf(kind: Message['kind']): StepSlug | null` (setup, sheets to before; booked, changed to confirm; reminder to remind; report to after; anything else null); `isStep(s: string): s is StepSlug`.
- Produces in `due.ts`: `export type Due = { at: Date; words: string; soon: boolean };` and `dueFor(o: { kind: Message['kind']; shiftDate: string | null; offeredAt: Date; now: Date; zone: string }): Due`:
  - reminder: `at` = 8 pm the day before `shiftDate` in `zone`. Before `at` on that day: "Send before 8 pm today", soon. On an earlier day: "Send tomorrow, before 8 pm". At or after `at`: "Send now", soon.
  - booked, changed, setup, sheets: `at = offeredAt`, "Send now", not soon.
  - report: `at` = 9 am the day after `shiftDate`; `left = LATE.reportAskDays - daysBetween(shiftDate, today)`; words `${left} days left to ask`, or `Last day to ask` when `left === 1`; not soon.
  - `byDue(a, b)` sorts by `at`, then shift date and start.

- [ ] **Step 1: Write the failing tests** with the mockup's clock, Monday 2026-12-07 6:10 pm America/New_York: a Tue Dec 8 shift reads "Send before 8 pm today" and soon; a Wed Dec 9 shift reads "Send tomorrow, before 8 pm"; at 8:30 pm the Tue shift reads "Send now" and soon (Review Focus 4); a report for Sat Dec 5 reads "3 days left to ask", Sun Dec 6 "4 days left to ask", Wed Dec 2 "Last day to ask"; `stepOf('report')` is `after`; `LATE.reportAskDays` is 5.
- [ ] **Step 2: Run** both files. Expected: FAIL.
- [ ] **Step 3: Implement** with `zonedInstant`, `addDays`, `todayIn` and `daysBetween` from `src/lib/schedule/dates.ts`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS (fix any existing test that pinned 3 days for How did it go to 5).
- [ ] **Step 5: Commit** `git commit -m "Messages by step: the four steps, due times, How did it go for 5 days"`.

### Task 6: Every offer in one list

**Files:**
- Modify: `src/lib/server/app/outbox.ts`
- Test: `tests/app/outbox.test.ts` (extend), `tests/app/offers.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 3 and 5.
- Produces: `export type Offer = { step: StepSlug; message: Message; due: Due; what: string; note: string | null; together: Message | null };` and `offers(db: Db, group: Group, now: Date, origin: string): Promise<Offer[]>`, sorted by `byDue`, without anything sent or dismissed. It gathers:
  - **You're booked** (`bookedOffers`, replacing the booked half of `bookingMessages`): every booking with `booked_seen_at` set, state booked or confirmed, shift not yet started, in every mode; link only when `canChange`; `words: dennisWords(group)`. Note: source `workbook` "Typed on Shifts", `volunteer` or `signup` "Booked on their own link", `organizer` "Booked in the app".
  - **Shift changed**: as `bookingMessages` does now (`canChange` only). Note "Changed in the app".
  - **Reminders**: from `reminders()`, with `contact: dennisWords(group).contact` on each and on `together`; skip a person whose booking's `booked_seen_at` is at or after 5 pm two days before the shift. Note "Confirmed" or "Not confirmed yet".
  - **How did it go**: `reportMessages()` (now 5 days). Note "No report yet".
  - **Setup form**: `group.setup_form_url` set; people with `setup_on_file` false, not `archived`, `first_seen_at` within 7 days of `now`. `what`: "Added to People today" or "Added to People on <Dec 5>". Note "No Setup form on file".
  - **Ask about sheets**: `group.petition_on`; booked or confirmed bookings with no `sheet_plan` row, shift today to `LATE.sheetsSoonDays` days ahead and not started; link when `canChange`. Note "No sheets plan yet".
  - `what` for a shift: "Tue Dec 8, Fixture Park, 10 am to 12 pm"; for a change: "Was <that>. Now <that>" (or "Was <that>. Off the schedule now").
  - `waitingCount(db, group, now, origin): Promise<number>` = `(await offers(...)).length`.

- [ ] **Step 1: Write the failing tests** in `offers.test.ts` (synced group, seeded, clock set): a Tentative row added by a second read is offered You're booked with note "Typed on Shifts"; a row present at the first read is not; the same booking cancelled is no longer offered; a booking first seen tomorrow-minus-one at 6 pm gets You're booked and no reminder; a booking seen earlier gets its reminder with the ready contact line; a mirror group's You're booked has no link and says "Reply"; a person added on a second read with no Setup form is offered the Setup form today, not 8 days later, and not when `setup_form_url` is null; a booking 3 days out with no sheets plan is offered Ask about sheets, and not once a plan exists; How did it go is offered on day 5, not day 6; the list is sorted with the reminder due tonight before a report. Update existing `outbox.test.ts` expectations that assumed workbook bookings never get You're booked.
- [ ] **Step 2: Run** `npx vitest run tests/app/offers.test.ts tests/app/outbox.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `offers`, `bookedOffers`, `setupOffers`, `sheetsOffers` and `waitingCount`. Keep `oneMessage`, `reminders`, `reportMessages`, `markSent` exported for `?only=` and existing callers.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Messages by step: one sorted list of every email due, including bookings typed on Shifts"`.

### Task 7: Sent today and Not sending

**Files:**
- Modify: `src/lib/server/app/outbox.ts` (`markSent`, `dismissMessage`)
- Modify: `src/lib/components/MessageCard.svelte` (the Dismiss form also posts `person`)
- Test: `tests/app/outbox.test.ts`

**Interfaces:**
- Produces:
  - `markSent` writes the `message_sent` row and the contact line with one shared `at`.
  - `dismissMessage(db, orgId, by, about, kind, personKey: string | null)`: stores `person_key`; words `Not sending this one. Changed your mind? Not sending, at the foot of the page, has Bring it back.`
  - `type Done = { about: string; label: string; at: string; mine: boolean }`; `label` is `<kind words>, to <first name>`, kind words from the `about` prefix: reminder "Reminder", reminder-place "Reminder, to everyone on a shift" (no "to <name>"), booked "You're booked", changed "Shift changed", report "How did it go", sheets "Ask about sheets", setup "Setup form".
  - `sentToday(db, orgId, zone, now, by): Promise<Done[]>` (since midnight in `zone`, newest first; `mine` when `by` matches).
  - `notSending(db, orgId, now): Promise<Done[]>` (dismissed in the last 7 days, newest first).
  - `undoSent(db, orgId, by, about): Promise<boolean>`: only the organizer's own mark; deletes the row and its contact line (same `person_key`, kind `emailed`, same `at`).
  - `bringBack(db, orgId, by, about): Promise<boolean>`: deletes the dismissed row and logs `Brought back an email: <label>.`

- [ ] **Step 1: Write the failing tests:** the new dismiss words (update the two existing dismiss tests); a dismissed reminder appears in `notSending` with its label and returns to `offers` after `bringBack`; a dismissal 8 days old is not listed; `undoSent` removes the mark and the contact line and the email returns; another organizer's mark cannot be undone.
- [ ] **Step 2: Run** `npx vitest run tests/app/outbox.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Messages by step: Sent today with Undo, Not sending with Bring it back"`.

### Task 8: The pages

**Files:**
- Modify: `src/routes/(app)/messages/+page.server.ts`, `src/routes/(app)/messages/+page.svelte` (step home; `?only=` stays as it is)
- Create: `src/params/step.ts`, `src/routes/(app)/messages/[step=step]/+page.server.ts`, `src/routes/(app)/messages/[step=step]/+page.svelte`
- Create: `src/routes/(app)/messages/tomorrow/+page.server.ts`, `src/routes/(app)/messages/tomorrow/+page.svelte` (the existing "Tomorrow as a text message" copy block, moved)
- Modify: `src/routes/(app)/+layout.server.ts`, `src/routes/(app)/+layout.svelte` (the waiting pill)
- Test: `tests/routes/messagesSteps.test.ts`

**Interfaces:**
- Consumes: `offers`, `waitingCount`, `sentToday`, `notSending`, `undoSent`, `bringBack`, `STEPS`, `isStep`.
- Produces:
  - `/messages`: "Messages to send", "Pick a step. You send one email at a time.", four whole-width links in `STEPS` order: name, a pill "N to send", "Next: <first>. <due words>." (amber when soon). An empty step is greyed text with "All sent", not a link. Then the quiet line "Other emails: Write the week's email · Ask who is free next week · Tomorrow as a text" (`/week/email`, `withFrom('/people/ask-free', '/messages')`, `/messages/tomorrow`). Then Sent today (fold, Undo on own marks) and Not sending (fold, only when not empty, Bring it back). Actions: `sent`, `dismiss` (now takes `person`), `undosent`, `bringback`.
  - `/messages/<step>`: All steps (row key), the step name, "Email i of n", the card from spec 5.2: "To <first>" at title size; `what`; due words (amber when soon) and the note; **Open in Gmail** (primary, `target="_blank"`) and **Sent, next one** (posts to `/messages?/sent` with `back=/messages/<step>`); no email but a phone: amber line and **Text <first>** primary; neither: "No email or phone on file." and **Copy the message** primary; the held tag; "Subject:"; the email. Small links: Skip for now (a link to `?at=<next about>`, wrapping; only when n > 1), Don't send this one (posts `dismiss` with `back`), and for a reminder with `together`, "Or one email to <names> together" (opens `gmailLink(together)`). Under it "Show all n" folds the step's emails as `MessageCard`s. Empty: "All <emails> are sent." and a primary key "Next: <step name>" to the next step with emails, else "Nothing left to send. You are done for now."
  - `?at=<about>` that is not in the step falls back to the first email.
  - Layout: `frame.waiting: number | null` (organizers only, from `waitingCount`), drawn as a pill after "Messages" when above 0.

- [ ] **Step 1: Write the failing tests** (pattern from `tests/routes/setupFormJob.test.ts`): the home lists the four step names in order with their counts and the next name; an empty step says "All sent" and is not a link; `/messages/remind` shows "Email 1 of N" and "To <first>" for the soonest reminder; `?at=` of the second shows "Email 2 of N"; Skip for now links to the next about and the last one wraps to the first; a stale `?at=` shows the first (Review Focus 2); a person with neither email nor phone shows "No email or phone on file." and Copy the message (Review Focus 1); after `sent`, the redirect lands on `/messages/remind`; an empty step shows the next-step key; the nav pill shows the waiting count; `/messages/link` and `/messages?only=` still render.
- [ ] **Step 2: Run** `npx vitest run tests/routes/messagesSteps.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the pages to the mockup, with tokens only. Build every row of "Parity checklist: by step" in `docs/superpowers/mockups/2026-12-07-messages-queue/parity.md` (H1 to H9, S1 to S16) and set each to `built`.
- [ ] **Step 4: Run** `npm test && npm run check && npm run build`. Expected: PASS.
- [ ] **Step 5: Parity check** (`docs/mockup-parity.md`): run `VHQ_DEV=seeded npm run dev`, take the built `/messages` and `/messages/remind` and the mockup's `#grouped` and `#step-remind` at 390px and 1280px, walk the checklist row by row, set each to `checked` with the date or write the difference beside it, fix each difference or record it for Dom.
- [ ] **Step 6: Commit** `git commit -m "Messages by step: the step home, one email at a time, and the waiting count"`.

### Task 9: Docs

**Files:**
- Modify: `docs/handbook.md` ("Sending messages"), `docs/decisions.md`, `docs/superpowers/specs/2026-12-07-messages-by-step-design.md` (status line), `docs/superpowers/mockups/2026-12-07-messages-queue/parity.md` (thread states to `built`)

- [ ] **Step 1: Rewrite** "Sending messages" in the handbook for the step home, the step view, Words in emails in Settings, Sent today and Not sending.
- [ ] **Step 2: Add** a `docs/decisions.md` section "2026-12-07, Messages by step" with one row each: by step, one email at a time; You're booked for rows typed on Shifts, from `booked_seen_at`; a first read stamps nothing; Dennis's words in Settings, an edit clears approval; How did it go for 5 days; You're booked wins over a reminder.
- [ ] **Step 3: Set** the spec's status to "Built <date>. Plan: `docs/superpowers/plans/2026-12-07-messages-by-step.md`."
- [ ] **Step 4: Run** `npm test`. Expected: PASS (the docs check finds no dead path).
- [ ] **Step 5: Commit** `git commit -m "Messages by step: handbook, decisions and spec status"`.
