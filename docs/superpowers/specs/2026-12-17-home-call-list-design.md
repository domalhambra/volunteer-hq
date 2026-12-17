# Home section 4b as a short call list

Status: approved by Dom on 2026-12-17 and built the same day on the Sandbox and Live. It replaces the 4b bands in `docs/superpowers/specs/2026-12-15-people-follow-up-and-away-design.md`; the rest of that design stands.

## Why

Section 4b offered each person the single best-ranked open shift, so everyone free on the same day got the same line. Most people already had a Next step written on People, and 4b showed it only when a date or a Priority was set. Dom wants a short list that says why to call each person and what to do next.

## Goals

- Every row gives a reason to call that is true of that person, and a next step.
- The list is short enough to finish: at most 12 people.
- A call takes the person off the list, and the row says how.

## Non-goals

- No shift suggestions. Open shifts are in section 4, just above.
- No dropdowns, links or checkboxes in the list, and no new Home section.
- No change to the app's own call list.

## Anti-goals

- The same reason or next step running down the column.
- Someone dropping off the list before anyone has dealt with them.

## Approaches

1. **Next step leads (picked by Dom).** The sheet works out the reason; the next step is the organizer's own words. It depends on notes being kept up.
2. The sheet writes both columns. Nothing to keep up, but most rows would say the same thing.
3. Keep suggesting shifts, a different one for each person. Ends the repeats, but never says why to call.

## What it shows

Columns: Name, Phone, Why now, What to do next (two columns wide), Email, Usual days, OK to text. Best spot for them, Preferred areas and Status go. A ★ before the name means High priority.

**Follow up with** (up to 8 people). Why now is the first of these that fits:

1. No report from a shift, with the date. It comes before the follow-up date because the emails script fills that date in for an unreported shift
2. Follow-up due, with the date
3. Went out on a date, nothing booked since
4. Away until a date, while Online promotion is blank
5. Booked for a date, when a Next step or a Priority is also set
6. Last contact on a date, never been out, when a Next step or a Priority is also set
7. Onboarded, never been out, or Left message, never been out, when a Next step or a Priority is also set

Order: follow-ups due, then missing reports, then High, then Medium, then everyone else in the order above, longest since Last contact first.

**First calls** (up to 4 people). No shift, no Last contact and not onboarded, with a Next step or a Priority set. The group heading gives the reason once, so Why now stays blank.

**What to do next** is the Next step from People as written, without a leading PRIORITY or TIMELY, and cut short with … past 78 characters. When Next step is blank, the sheet suggests one that fits the reason: ask how the shift went, ask about another shift, ask about online promotion, or check in and write a Next step.

Its second line says how the person leaves the list: "Then set Follow up on, People row 12." For a shift with no report it is "Then set Went or No-show on Shifts." For someone away it is "Then fill Online promotion".

Each group heading counts who is shown out of everyone with a reason. The first also counts the people on People with nothing waiting.

## Who is left out

- Follow up on is in the future. They come back that day.
- Volunteer prospect is N or Status is No, unless a follow-up is due.
- Away until is today or later, except for reason 4 or a follow-up due.
- No reason fits. Clearing Next step removes someone unless another reason fits.

## Priority on People

Once, by hand: Next steps that start with PRIORITY set Priority to 1 High, and TIMELY to 2 Medium, where Priority is blank. The notes themselves are not changed.

## Building it

- One formula on Home, in place of the two in 4b, and new help text. The section shows 17 rows (61 to 77). Its spare rows (78 to 94) are hidden, not deleted, so the sections below keep their row numbers during the lock, and `VHQ_Rows_CallList` ends at row 77 so Show on Home leaves them hidden.
- Sandbox first, under the lock, with made-up rows for every reason. Then a Live snapshot, then Live. Check both in Chrome.
- Developer Decoded, `docs/handbook.md` and `docs/decisions.md` change with it.
- This is a structure change during the Dec 13 to Jan 3 lock. Dom's yes to this design is the go-ahead.

## Left to the builder

Column widths, wrapping, and the exact wording of the suggested next steps.
