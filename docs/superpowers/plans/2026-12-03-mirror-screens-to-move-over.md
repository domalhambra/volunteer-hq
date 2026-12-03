# Mirror Screens to the Move Over: Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** built 2026-12-02 on branch `claude/mvp-screens`. Where the build differs from a step below, `docs/decisions.md` (2026-12-02, building stages 3 to 9) says how and why.

**Goal:** Version 1 as the charter defines it: an organizer can read the workbook through the app, then move over and run the campaign from the app alone, with volunteers using their own links.

**Architecture:** The mirrored tables from stage 2 become the app's own tables at the move. Before it, each read replaces them; after it, the reader stops and the app writes to the same tables, with keys of the form `app:<uuid>` for records it makes. The screens read through small query modules in `src/lib/server/app/`, each scoped with `forOrg`. Pure rules (capacity, overlap, state changes, needs-you triggers, message words) live in `src/lib/schedule/` and are tested without a database. Pages render on the server; every change is a form post.

**Tech Stack:** As stage 1 and 2. One new runtime dependency, `exceljs`, for the export.

**Spec:** `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md`, section 17, stages 3 to 9. Dom approved building every stage on one branch with one merge at the end (2026-12-02).

## Global Constraints

The constraints of the stage 1 and 2 plan hold, word for word. Two more:

- In mirror mode, no screen offers a change to the schedule. A test proves it for every change action.
- Every change in moved mode writes one `change` line, inside the same transaction as the change.

## Review Focus

1. Two bookings for the last spot at once. Expected: one wins, the other is told the shift is full. The check and the insert run under the group's lock in one transaction.
2. A person booked on two overlapping shifts, a pencil-in counted. Expected: refused with the other shift named.
3. A mirror-mode group posting any change action. Expected: 403, nothing written.
4. A volunteer link opened by a mail scanner. Expected: a GET changes nothing; only the button's POST does.
5. A viewer opening any organizer page or the people list. Expected: 403; the viewer screen shows short names only and no private event unless allowed.
6. Undo of a change whose record has changed since. Expected: refused with the reason.

## Stages and tasks

### Stage 3: the mirror's screens

- [x] **3.1 Dates and names.** `src/lib/schedule/dates.ts`: today and tomorrow in the group's zone, add days, Monday of a week, words for a date ("Friday, December 4") and a time range ("10 am to noon"). `shortName` ("Avery E."). Test `tests/schedule/dates.test.ts`.
- [x] **3.2 Schedule query.** `src/lib/server/app/schedule.ts`: shifts in a date range with their place or event name, spots, and the bookings that hold a spot, each with the person's short name and state. Open spots counted. Private events left out for a viewer without `sees_private`. Test `tests/app/schedule.test.ts` on the made-up workbook read into PGlite.
- [x] **3.3 Needs you.** `src/lib/schedule/needs.ts`: the triggers of spec section 7 that the data can show: a pencil-in waiting 24 hours or with its shift under 24 hours away, an open spot on a shift in the next 7 days that lost a person, a booked person not confirmed by 9 pm the day before, a shift that ended with no after-shift record (moved mode), and the petition triggers (stage 5). Nearest shift first. "Not now" is stored in `snooze` and hides an item until the next day. Test `tests/schedule/needs.test.ts`.
- [x] **3.4 Shared frame.** `src/routes/(app)/+layout.svelte` and `+layout.server.ts`: the top bar (Schedule, People, Places, Messages, and Petition when it is on), the last-matched line, the toast with Undo. Signed out goes to `/`.
- [x] **3.5 Schedule pages.** `/schedule` (1 day, opens on tomorrow, screen 1 and 26), `/schedule?zoom=7` (screen 9), `/schedule?zoom=28` (screen 14), `?from=` to page. One sentence on top, the amber card, place cards with the same marks everywhere. `/home` sends an organizer to `/schedule`.
- [x] **3.6 People.** `/people` (screen 12): who to contact first (next step set, oldest last contact first), then everyone, with a search field. `/people/[key]` (screen 15): every field, bookings, availability, sign-up answers, and the original rows.
- [x] **3.7 Places.** `/places` (screen 11): places and events, each with its next shift's marks. `/places/[key]`: its next 28 days.
- [x] **3.8 Week's plan.** `/week` (screen 25): this week's priorities, how many people each still needs, and people free this week and not placed.
- [x] **3.9 Mirror guard.** In mirror mode every page that would offer a change says "Change this in the workbook" and links to the tab. Test the words appear and no change form does.

### Stage 4: messages to copy

- [x] **4.1 Words.** `src/lib/schedule/messages.ts`: You're booked, Day-before reminder (and "See you tomorrow" for confirmed), Shift changed, Can you take this spot, Who is free, The week, Your link, Delivery or pickup request. Pure functions. In mirror mode no answer link. Test `tests/schedule/messages.test.ts`.
- [x] **4.2 Messages to send.** `/messages`: tomorrow's reminders grouped by place, one per person or one per place in Bcc. Each with Copy (works without JavaScript as selectable text), Open in Gmail, and "I sent it", which writes `message_sent` and a contact line. Offered from 5 pm two days before.
- [x] **4.3 The week.** `/week/email` (screen 19): the saved `week_recipient` list (add, remove), the preview, private events left out unless ticked.
- [x] **4.4 Who is free.** `/people/ask-free` (screen 35): addresses for Bcc, subject and words, "I asked them today" records the date.
- [x] **4.5 Ask someone.** From an open spot: people who fit, best first (free that day, usual days, area), and the words to copy (screen 33, 34). In moved mode "Ask" pencils the person in.

### Stage 5: petition screens in mirror mode

- [x] **5.1 Progress.** `/petition` (screen 21): the goal (stored in `goal`), in hand (validated plus turned in), pace needed and held, a table view. Signatures by place.
- [x] **5.2 Who has sheets.** `/petition/sheets` (screen 22): holders, sheets out, days held, next step words.
- [x] **5.3 Settings for the add-on.** Goal number and date, the add-on on or off.

### Stage 6: the move over

- [x] **6.1 Tables.** Migration: `change`, `message_sent`, `snooze`, `week_recipient`, `contact`, `note`, `token`, `goal`, `signature_batch`, `sheet_run`, and columns `booking.plus_one`, `booking.attendance`, `booking.asked_at`, `booking.source`, `booking.answered_at`, `place.address`, `place.archived`, `place.start_time`, `place.end_time`, `person.can_run_sheets`, `person.archived`, `org.moved_at`, `org.first_change_at`.
- [x] **6.2 Settings.** `/settings`: members (add or remove an organizer or viewer, `sees_private`), time zone, petition on, the workbook link and the move. Move: one last read, the counts, a typed "yes", then `mode = moved`. Move back while `first_change_at` is null.
- [x] **6.3 Booking rules.** `src/lib/server/app/book.ts`: `book`, `pencil`, `saidYes`, `saidNo`, `confirm`, `cancel`, `putBack`, `move`, `remove`, each in one transaction under the group's lock, checking capacity and overlap, writing a `change` line. States `declined` and `lapsed` added. Test `tests/app/book.test.ts`, including two bookings at once.
- [x] **6.4 Put someone somewhere.** `/book` (screens 2, 17, 18): who, where, when as buttons, Book or Pencil in, plus one.
- [x] **6.5 Edit records.** Add or edit a person, a place with its repeating days and times (shifts made 28 days ahead), an event with shifts, spots on one shift. Contact log by one tap, dated notes.
- [x] **6.6 History and Undo.** `/changes` (screen 37). Undo reverses one line while the record is as the line left it.
- [x] **6.7 Export.** `/export` (screen 38): one Excel file, tabs named as the workbook's, plus History.

### Stage 7: volunteer pages

- [x] **7.1 Tokens.** A personal link per person, turned off and replaced from the person's page. One-use answer links for an ask.
- [x] **7.2 My shifts.** `/v/[token]` (screen 3): next shift with "I'll be there" (within 48 hours) and "I can't make it" (screens 31, 32, with "Put me back"), open spots to take.
- [x] **7.3 Sign up.** `/join/[org]` (screens 4 to 6): about you, pick spots, you're in. Matching by email then phone.
- [x] **7.4 When are you free.** `/free/[org]` (screen 36): days, time of day, parts of town, by email address.
- [x] **7.5 Ask link.** `/a/[token]`: yes or no buttons; yes books, no declines.
- [x] **7.6 Refill.** A cancellation in the next 7 days becomes a needs-you item that opens the ask list.

### Stage 8: petition changes after the move

- [x] **8.1 Plan a delivery or pickup** (screens 28, 29), with the runner's words. Mark done.
- [x] **8.2 Log a handoff** (screen 23).
- [x] **8.3 After a shift** (screen 24): showed up, came late, didn't show, +1, signatures, where the sheets are.
- [x] **8.4 Record a check** on the progress page.

### Stage 9: viewer and plain-list import

- [x] **9.1 Viewer screen** (screen 39): the week with short names and marks, the petition count.
- [x] **9.2 Import a list.** `/import`: a CSV, columns matched to fields, unknown columns kept as a note, contribution columns left out.

### Close

- [x] Docs: architecture module map, changing-things sections, decisions, charter milestones, the handbook for the organizer.
- [x] `npm test && npm run check && npm run build`, one pull request, one merge, check the deploy.
