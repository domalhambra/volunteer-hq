# Home section 4b as a short call list

Status: proposed 2026-12-17, waiting for Dom's yes. Dom picked the approach, the Follow up on rule and seeing the Priority marks the same day. It replaces the 4b bands in `docs/superpowers/specs/2026-12-15-people-follow-up-and-away-design.md`; the rest of that design stands.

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

Columns: Name, Phone, Why now, What to do next, After the call, Usual days, Email, OK to text. Best spot for them, Preferred areas and Status go. A ★ before the name means High priority.

**Follow up with** (up to 8 people). Why now is the first of these that fits:

1. Follow-up due, with the date
2. No report from a shift, with the date
3. Went out on a date, nothing booked since
4. Away until a date, while Online promotion is blank
5. Booked for a date, when a Next step or a Priority is also set
6. Last contact on a date, never been out
7. Onboarded, never been out, or Left message, never been out

Order: follow-ups due, then missing reports, then High, then Medium, then everyone else in the order above, longest since Last contact first.

**First calls** (up to 4 people). No shift, no Last contact and not onboarded, with a Next step or a Priority set. The group heading gives the reason once, so Why now stays blank.

**What to do next** is the Next step from People as written, without a leading PRIORITY or TIMELY. When Next step is blank, the sheet suggests one that fits the reason: ask how the shift went, ask about another shift, ask about online promotion, or check in and write a Next step.

**After the call** names the cell to change: "Set Follow up on, People row 12".

The last line counts who is not shown: how many more have a reason, and how many on People have none.

## Who is left out

- Follow up on is in the future. They come back that day.
- Volunteer prospect is N, unless a follow-up is due.
- Away until is today or later, except for reason 4 or a follow-up due.
- No reason fits. Clearing Next step removes someone unless another reason fits.

## Priority on People

Once, by hand: Next steps that start with PRIORITY set Priority to 1 High, and TIMELY to 2 Medium, where Priority is blank. The notes themselves are not changed.

## Building it

- One formula on Home, in place of the two in 4b, and new help text. The section loses its spare rows, so `VHQ_Rows_CallList`, the jump links and Show on Home are checked afterwards.
- Sandbox first, under the lock, with made-up rows for every reason. Then a Live snapshot, then Live. Check both in Chrome.
- Developer Decoded, `docs/handbook.md` and `docs/decisions.md` change with it.
- This is a structure change during the Dec 13 to Jan 3 lock. Dom's yes to this design is the go-ahead.

## Left to the builder

Column widths, wrapping, and the exact wording of the suggested next steps.
