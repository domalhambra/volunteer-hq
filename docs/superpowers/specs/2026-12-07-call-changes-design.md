# App changes from the Dec 7 call with Dennis and Lea

Status: built on the branch, not merged. Item ids (S1-n, S2-n, S3-n) are the call's, as mapped in the call-items status report (section 2) kept with the review notes. Dom decided each item; where this file and that report differ, this file is right.

The numbering below (1 to 11) follows the order of the task brief. Items 1 to 7 and 9 to 11 were built first; item 8, the buddy question, came last. Item 12 (S2-9) was decided on Dec 8 and changes where item 8's question is asked; item 13, also Dec 8, adds it to the new-volunteer sign-up form. Words on volunteer pages are plain and short throughout.

## 1. One shift at a time (S1-29)

What: the own link books one shift per pass. Picking a second shift replaces the first in the tray (`readPicks` and `addPick` in `src/lib/schedule/picks.ts`); the `book` action takes only the first pick. Check and book no longer has "Add another shift". After booking, **Book another shift** starts the next one.

Why: S1-29 took Add another shift off Check and book; Dom carried it through to one shift per pass, so each booking has its own sheets answer and its own buddy answer.

## 2. No Before your shift list on Booked or in the calendar file (S1-30, S1-31)

What: the Booked screen drops the list ("8½ × 14 paper" and the rest). The calendar file's description says "See your confirmation email for what to bring." (`src/lib/schedule/ics.ts`). The list in code stayed for the emails' defaults until 2026-12-10, when the Email templates list became the only one (`docs/decisions.md`).

Why: the draft list had a wrong line (printed on 8½ × 14 paper, S1-30), and Lea's final list goes in the confirmation email (S1-31). A second list in the app could disagree with it.

## 3. The two ways to get sheets (S2-6, S1-25)

What: "I'll pick them up from someone" and "Please drop them off" become **I can pick them up** and **I will need them dropped off**, everywhere a volunteer picks a way: `SheetsQuestions.svelte`, the old sheets page, the moved group's sign-up form, the follow-up and More sheets words.

Why: "Please drop them off" promised a drop-off the organizers had not set (S1-25). The new words say what the volunteer can do.

## 4. "You'll hear from us to schedule pickup." (S2-8)

What: replaces "We message you to set when and where." on the Sheets step, Check and book, I need more sheets, the follow-up and its thanks. Where the volunteer picked a way, the line names it: "You'll hear from us to schedule pickup." or "...to schedule drop-off." Where no way is picked yet, it reads "You'll hear from us to schedule pickup or drop-off." For signed sheets after a shift: "You'll hear from us to schedule getting the signed sheets back."

Why: the organizers may call, text or email; "message" promised one way. Dom, 2026-12-08, from Lea's words on the Dec 7 call ("further communications to schedule pickup"): say what the next contact is for, not "when and where".

## 5. No drop-off address on Check and book (S2-7)

What: Check and book no longer says "We drop them at <address>" or asks for an address. The old sheets page asks no drop-off address either (Dec 7): it says "We'll call you to set up when and where to bring them." The Sheet log's Deliver to is still filled from People.

Why: the page promised a drop-off at an address before the organizers had set one (S2-7).

## 6. "I changed my mind, don't cancel" (S2-2, S2-3)

What: Put me back on the Can't make it screen is now **I changed my mind, don't cancel**, with the helper sentence to match.

Why: "Put me back" did not say it undoes the cancel.

## 7. Sign-up words on volunteer pages (S3-17)

What: the finder asks for the phone or email given "when you signed up" (was "when you joined"). On volunteer pages the Onboarding form is called the **volunteer sign-up form** ("Open the volunteer sign-up form"). Organizer pages keep "Onboarding form".

Why: volunteers know it as the sign-up form; "joined" and "Onboarding" are the organizers' words. This narrows the 2026-12-07 "Onboarding form everywhere" decision to organizer pages and emails.

## 8. Want a buddy? (S3-24, S3-25)

What:
- Check and book asks **Want a buddy?** Yes or No (since item 12, the Sheets step asks it when there is one) (`src/lib/components/BuddyQuestion.svelte`). Yes opens an optional box, **Anyone in mind? (optional)**. The radios come before the box so CSS opens it: no script needed. Not answering is allowed and books as before.
- The answer is saved on the booking, `booking.wants_buddy` (true, false, null; migration `drizzle/0037_booking_wants_buddy.sql`).
- A name typed with Yes goes to People's Requested buddy through `saveBuddyRequest`, by the existing rules: the volunteer reads the same thanks whether it matches or not ("Thanks. We'll try to put you on the same shift."), never sees anyone's name, a match shows only on the buddy's own link by the asker's first name, and a miss goes to Updates (Buddy requests to sort out) and Problems. Yes with no name keeps any earlier name and reads "Thanks. We'll try to pair you with a buddy." No leaves the name alone.
- Shifts gets an optional header, **Wants a buddy** (`WANTS_BUDDY_HEADER`). In a synced group the app writes Yes or No to the booking's own row (`queueWantsBuddyCell`, `src/lib/server/sync/buddyCell.ts`), only when the last good read saw the column. It is its own write, queued after the plan cells, so a formula typed in that column holds only that cell, never the booking. Put me back carries the answer to the new row.
- A missing column is not an error: nothing is written, nothing is listed, and a read keeps the app's answer. With the column, the read takes Yes or No typed there (other words read as no answer). Shifts' Requested buddy (a lookup of People's) keeps the name.
- Organizers see it where Requested buddy shows: the schedule row reads "wants a buddy" when no buddy is matched ("with <first>" wins), and the person page's Requested buddy panel lists each coming shift where the answer was Yes.

Why: S3-25 asked for a way to say "pair me with a buddy" without naming anyone. A Yes per shift, apart from the name, keeps name matching (`docs/decisions.md`, Requested buddy) untouched.

## 9. Rescheduled (S3-23)

What: the reader takes **Rescheduled** in Shifts' Status as it took Moved (`STATUSES` in `src/lib/workbook/cells.ts`; Moved still reads). The person page and the export say Rescheduled.

Why: the workbook's dropdown changes Moved to Rescheduled; the reader had to accept the new word first.

## 10. Today board and priority spots (S1-4, S1-7, S2-14, S2-15)

What: the Today board's tiles read **New volunteers we need to call** and **Unassigned shifts**. The check-ins tile is gone; **unfilled priority spots** (★ and ◆, next 14 days, open spots counted) takes its place (`src/lib/server/app/today.ts`, `prioritySpots` in `src/lib/server/app/callList.ts`). Refill, the booking screen's fits and the when-are-you-free page sort priority first and never cut a priority spot off their list, so a 16th ★ spot still shows.

Why: the labels match Home's section 2 (S1-7, S2-15), the check-in row left Home (S2-14), and the organizers asked for the priority count (S1-4).

## 11. The report email (S2-32)

What: the app's own After-Shift email (the default when the Email templates tab has none) says "The link opens a short 3-question check-in" (`src/lib/schedule/templates.ts`, `src/lib/schedule/messages.ts`).

Why: volunteers should know the link opens a quick check-in, not a long report (S2-32).

## Also: "Not needed" counts as Onboarding form on file

What: People's Onboarding form on file reads **Not needed** as on file, with Yes, Staff and "Staff, not needed" (`SETUP_ON_FILE` in `src/lib/workbook/shape.ts`).

Why: people who have done campaign work for a while do not need the form; the organizers mark them Not needed so they can book.

## 12. "I already have sheets" books straight away (S2-9, Dec 8)

What:
- On the own link, **I already have sheets** on the Sheets step books the picked shift at once and lands on **You're booked**, with no Check and book. It is a key in a form that POSTs to `?/book`, the same action as Book on Check and book, with `have=1`: the same `takeSpots` and booking-race checks, the same writes, the same sheets answer (Has sheets) and the same words when it fails. A shift that filled up or was just taken books nothing and the calendar shows the same sentence Check and book would, so the volunteer can pick again. A GET never books: a link preview or a reload of the Sheets step changes nothing.
- **Want a buddy?** moves to the Sheets step, above the two sheet choices, in the same form, so either key sends the answer. Unanswered is still allowed. The Sheets step asks Yes or No only, with no name box: its form is a GET, and a typed name must never ride in a page address. **I need sheets** carries the Yes or No in the address (`buddy`) to Check and book, which shows the answer ("No." or "Yes.") with **Change**, not a second question, and after Yes asks **Anyone in mind? (optional)** in its POST form. **I already have sheets** saves the Yes or No with no name; the organizer pairs them, and the volunteer can add a name later in the box under their shifts. A `mate` in the address is ignored. With no Sheets step (petition off; since 2026-12-14, the Sheets step always shows when the petition is on), Check and book asks it as before.
- The step bar shows Pick shifts and Sheets until **I need sheets** is chosen; then Check and book joins it. Petition off is unchanged: Pick shifts and Check and book.
- Changing a shift: the Sheets step says "This replaces your <day> shift at <place>. That spot opens for someone else." before either key, since I already have sheets now swaps at once.
- With the count open, Enter in a box means Next: an off-screen Next is the form's first key, so Enter never books.

Why: Dom, Dec 8 (S2-9): volunteers with sheets stalled or failed at Check and book. One tap fewer for them; the need path keeps its check because it carries a count and a way to get sheets.

## 13. The new-volunteer sign-up form: Want a buddy?, and no address box (Dec 8)

What:
- The moved group's sign-up form (`/join/<slug>/new`) asks **Want a buddy?** with the same `BuddyQuestion.svelte`, in its own panel after the spots ("A buddy (if you picked a spot)", "You can skip this"). Its fields join the page's one form by `form="join-form"`.
- The answer is saved as on the own link: `takeSpots` takes `wantsBuddy` for each spot booked (`booking.wants_buddy`, and Shifts' Wants a buddy in a synced group), and a name typed with Yes goes to Requested buddy through `saveBuddyRequest`, only when a spot booked. All the buddy rules of item 8 hold: the page reads "Thanks. We'll try to put you on the same shift." matched or not (or "Thanks. We'll try to pair you with a buddy." with no name), never a name; a match shows only on the buddy's own link; a miss goes to Updates. Unanswered signs up as before. An error or a filter key brings the page back with the answer and the name kept.
- The box "If you chose 'I will need them dropped off', what is your address?" is gone, and a posted `address` is never read. A drop-off is saved with no address, as when the box was left empty (`addressLater`, red "No address" until an organizer adds one); nothing from this form writes an address anywhere. Places' addresses shown on the page are unchanged.

Why: Dom, Dec 8. A new volunteer gets the same buddy question as anyone booking; the address auto-fill left with the Dec 7 call, and drop-offs are arranged by phone.

## Not changed

- The box under Your shifts ("Going with a friend? Type their name") stays: it is still how a volunteer changes or removes a name.
- The header note on Shifts' Requested buddy (S3-24's workbook half) is a workbook change for the session that owns the sheet.
