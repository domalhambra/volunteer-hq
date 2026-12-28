# Priority column on Shifts: design

Changed on 2026-12-23 (`../../decisions.md`, 2026-12-23): the column is called **Prioritize just this shift**, and **Place is a priority** (◆, a formula) sits beside it. Changed again on 2026-12-27 (`../../decisions.md`, 2026-12-27): they are called **Priority shift** and **Priority location**. Below, Priority on Shifts means the first of these.

Status: approved by Dom, 2026-12-22. The direction is Dom's (2026-12-21). The live sheet change still needs their OK during the structure lock.

## Why

Dennis would like Moultrie Courthouse to show at the top for everyone, whatever ward they pick, and is not sure yet. Dom's idea: move the priority choice from Home to a column on Shifts, "so that shift can take precedence over everything else in the Scheduler".

What happens today:

- **The ★ boxes on Home** mark a place on a date. Only organizers see the result. None are ticked (checked 2026-12-21).
- **The Priority tick on Places** is the only priority volunteers see. It is on for 19 places. They hold 117 of the 249 open shifts in the next 14 days, so the top group is nearly half the list and no longer singles anything out.
- **Picking a ward** hides every other ward's shifts, priority or not.

## What changes

**Live sheet, Shifts.** A new checkbox column, **Priority**, right after Automatic or Manual. Tick it to put that shift first for every volunteer. Several ticks can be filled down at once.

**Live app, Volunteer Scheduling Page and sign-up page.** A ticked shift with an open spot:

- comes first in its day, at the top of the existing "★ Priority shifts" group, ahead of the Places priorities;
- shows whichever ward the volunteer picked. Its ward label (live since 2026-12-21) says where it is;
- still follows the time filter: a morning shift does not show under Evening.

What a volunteer who picked Ward 7 would see:

```
★ Priority shifts: please consider these first
  ★ Made-up Courthouse      Ward 2 · Northwest    9 to 11am     <- ticked on Shifts
  ★ Made-up Market          Ward 7 · Northeast    10am to noon  <- Priority on Places
Other shifts this day
  Made-up Library           Ward 7 · Southeast    1 to 3pm
```

**Live sheet, Home.** The ★ boxes in section 4 go. The list still puts ★ shifts first and still shows ★ in front of the date, now read from Shifts.

## The rules

1. **One tick is enough.** A shift with three spots is three rows. If any of its rows is ticked, the whole shift is a priority. Rows marked Cancelled or Rescheduled do not count.
2. **It is per shift, not per place and date.** Two shifts at one place on one day can differ. The Home ★ could not do that.
3. **A reopened spot keeps the tick,** as it keeps its Automatic or Manual word. This holds in the workbook script and in the app.
4. **New rows start unticked.** The shift builder never sets or clears a tick, and running it again leaves ticks alone.
5. **Full or past shifts are not lifted.** A full shift follows the ward filter as it does now.
6. **An empty ward still says so.** If the only shifts left come from other wards, the page says no open shift in the picked ward matches, then shows them. (Worded for the filters, 2026-12-22: the ward may have a shift at another time of day.)
7. **"Show the campaign's priority shifts"** includes both kinds.
8. **Order:** ticked on Shifts, then Priority on Places, then the rest; earliest start first within each.

## What is lost

- One-click ★ from Home. The organizer finds the row on Shifts instead.
- The hidden Priority data tab, with its record of who ticked what and when. It holds no ticks today, so nothing needs moving.
- Two decisions are retired: "volunteers see the Places Priority tick, not the Priority data star" (2026-12-09), and the ★ boxes on Home.

## What stays

- The Priority tick on Places, for places that matter every time.
- No priority colors on People.
- The ◆ mark on Home and the organizer pages.

## Approaches

| Approach | Trade-off | |
|---|---|---|
| **A Priority column on Shifts** | Exact, and it sits where shifts are already managed. Costs a new column, and each date needs a tick. | Dom's choice |
| Show every Places priority in every ward | No sheet change. But 19 places would show in all wards, so picking a ward would stop meaning much. | Rejected |
| Let volunteers see the Home ★ | No new column. But Home lists 16 shifts at most, so a shift may not be there to tick, and it marks the whole date. | Rejected |

## What gets built

- **Workbook script:** remove the ★ box code and its tests; copy the tick to a reopened spot; give builder rows and typed rows a checkbox.
- **Workbook:** add the column, change Home section 4's formula, heading and notes, correct the Shifts column letters in the guides, and remove the Priority data tab after a backup.
- **App:** read the column by its heading; sort and filter by the rules above; stop reading Priority data. A workbook without the column works as if nothing is ticked.
- **Docs:** handbook, decisions, and this file.

**To prove on the Sandbox first:** checkboxes must not make empty rows count as filled, or the script would add new shifts far below the list. Boxes go only on rows that hold a shift unless that test shows otherwise.

**Order of release:** app first, since it ignores a missing column; then the sheet and script together; then remove the Priority data tab.

## Done when

- On the Sandbox, a ticked shift tops its day with Any ward, its own ward and a different ward, and is absent when the time filter excludes it.
- Cancelling a booking on a ticked shift, in the sheet and in the app, leaves a ticked open spot.
- The shift builder adds rows directly under the list, unticked, and changes no existing tick.
- Home has no formula errors and lists ticked shifts first.
- The full test, type check and build pass, and the live page is checked after release.

## For Dom to decide

Adding a column and removing the Home boxes changes the sheet's structure, which is locked until 2027-01-03. Building and Sandbox testing can start before then; the live sheet change needs Dom's OK, and a word to Dennis about the new column.
