# Lessons from the workbook's Calendar tab

_2026-12-03. Input for the design, not a decision. Where a lesson asks for a
change, the change waits for Dom and then goes in the spec and `decisions.md`._

On 2026-12-02 and 12-03 the Calendar tab of the Volunteer HQ workbook was
rebuilt so that the candidate and the field manager can see who is going where
and when at a glance. The record is in Plateworks OS:
`00-09 System/01 Docs/superpowers/specs/2026-12-02-volunteer-hq-calendar-stops-design.md`.
The work found the lessons below. Each one says what the app does today and
what is still open.

## 1. The unit is the shift, not the person

The old tab gave each person their own card. A shift with two people became
two cards, and the place was on the second line. The question "who is going
where" needs one card per shift, with the place first, then the time, then the
people.

**The app today:** the schedule groups people under each shift. Nothing open.

## 2. Coverage has three states

Dom's decision, 2026-12-02: a shift is covered only when it has all the
people it wants. One person on a shift that wants two is a gap. A shift with no
one is worse than a shift that is one short, and the two must look different.
The Calendar shows no one, short and full in red, amber and green, and also in
words: "No one yet · need 2", "Sam T. · need 1". Since 2026-12-29 only a
★ Pinned Priority shift with no one gets a red card (lesson 7).

**The app today:** each shift shows "N open spots", and the day sentence counts
open spots. A shift with no one and a shift one short look alike apart from
the number.

**Open:** give each shift a state (no one, short, full) in words and shape, and
lead the day with the shifts that have no one.

## 3. Lead with the people who are booked

_Changed 2026-12-29._ The Calendar opens on "Coming up": everyone booked,
soonest first, with the day, time, place, Status and what to do next. Under it
is "No report yet": everyone whose shift has passed with no result. The organizer
tracks people, and most shifts have no one, so a list of shifts said "No one yet"
line after line.

Before that, the Calendar opened on "Next up": the next day with any shift, its counts
("6 locations · 5 of 12 filled · 1 empty"), then one line per shift, then one
line naming the day after that. It was checked on a phone.

**The app today:** design rule 1 opens on tomorrow. A tomorrow with no shifts
shows "No shifts on this day."

**Open:** when tomorrow is empty, say so in one line and show the next day that
has shifts.

## 4. Use the campaign's words

Dom, 2026-12-03: the Calendar says "locations", not "stops", and "scheduled",
not "out". Dom asked what "out" meant.

**The app today:** the spec's word is "place", and the interface says "going
out" ("5 people are going out to 3 places") and "who is out tomorrow".

**Open, for Dom:** whether the app keeps "place" or uses "location", and
whether "going out" becomes "scheduled". The answer changes interface text and
section 5 of the spec.

## 5. Status is mostly blank

No one fills the workbook's Status column. Confirmation arrives two ways: Status
Confirmed, or the Confirmed box that the reminder script ticks (ruling R7).

**The app today:** a Shifts row with a volunteer and no Status is read as
pencilled in. With the real workbook, almost every booking will show the
dashed "pencilled in" mark, and the day will look unconfirmed when it is not.

**Open:** decide what a blank Status means in mirror mode. The Calendar counts
it as booked. Check the rehearsal counts either way.

## 6. Real rows are messy

The Calendar audit used made-up rows with: a name with extra spaces, a
one-word name, a date with a time of day, a shift with no time, a date typed
as text, Cancelled and Moved rows, an Asked row, places that want 1, 3, 0 and
blank, three people on a shift that wants two, and nine places on one day.

**The app today:** the reader trims text, drops a time of day from a date, lists
a text date as a problem, keeps Cancelled and Moved off the count, and treats
0 or blank spots as 2 (ruling R6). Nothing open, except that each case above
should be in the reader's fixtures if it is not already.

## 7. A busy day needs a limit, and the limit must never hide a person

A wide grid that grows without limit is what the organizer finds overwhelming.
Until 2026-12-29 a day showed its first seven shifts by start time and then
"… 2 more". Once every place made its own open shifts, a day could hold dozens,
and an evening booking fell past the seventh. The organizer could not see the
one person who was going out.

Now a day shows every shift with someone booked, then ★ Pinned Priority shifts with no
one, and then one line for the rest: "+ 12 open shifts". What gets cut is the
empty shifts, never the people.

**Open:** set a limit for the 7-day and 28-day zooms, with a "more" line that
opens the day. Booked shifts come before the limit applies.

## 8. Text to copy

The Calendar has a list for the candidate with one line per shift, ready to
paste into a text. It was the most used part of the old tab.

**The app today:** messages to copy cover volunteers and "The week" for staff.

**Open:** check that "The week" gives the candidate the same one line per shift.

## 9. Counts are proved, not trusted

Every Calendar change was checked by recounting from the Shifts rows: shifts,
people booked and spots wanted for each of 28 days. The audit found its
defects this way.

**The app today:** reader rule 2 balances rows in each tab, and the rehearsal
checks counts by hand.

**Open:** a test that recounts the schedule views from the mirrored bookings
for a made-up month, so a screen can never show a count the data does not hold.

## What the 2 December call adds

The organizer, a helper and Dom walked through the workbook on 2026-12-02. The
call backs up the lessons above and adds the points below. People are named
here by role.

- **The field director's one page.** The field director will not use the full
  workbook. Asked what that page needs, the organizer said: who is signed up
  for what, what has no one signed up, and a record of who is free, so the
  organizer can phone someone free in the right part of town and ask them to
  take the empty shift. The first two are lessons 1 and 2. The third is the
  Refill screen (screens 33 and 34), which the workbook never had.
- **Blank Status, seen live.** The organizer asked why the old Calendar had no
  colour. The answer was that no one was confirmed. That is lesson 5.
- **Access the sheet cannot control.** The candidate wants the team to have
  edit access in a shared Drive. A sheet can only warn before a protected tab
  is changed. The app's viewer role gives read-only access.
- **Open spots without names.** Volunteers want to see which places and times
  need people, and pick one themselves. Dom's rule, 2026-12-03: an open spot
  shows the place, the time and how many spots are open, never who holds the
  others. This is in spec section 9 and `decisions.md`, and the app now
  follows it.
- **The helper's three goals, as said on the call:** volunteers sign up for a shift
  without touching the spreadsheet, two people cannot take the same last spot,
  and as little hand reconciliation as possible. The capacity rule covers the
  second.
- **Sheets out with no record.** A large batch of petition sheets went out with
  no record of who took them, and none came back. The petition add-on's
  "who has sheets" exists for this.
