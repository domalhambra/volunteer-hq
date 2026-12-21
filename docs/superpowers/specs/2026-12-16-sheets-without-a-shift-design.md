# Get sheets without picking a shift: design

Status: approved by Dom, 2026-12-16. Brainstormed with Dom, built on Lea's email of 2026-12-15.

## Why

Some volunteers want to petition on their own time: at a party, around their block, whenever they're free. Today the only way to get sheets in the app is to book a shift, so people invent one, or Dennis types a Sheet log row by hand (Jerome Hinkle, Dec 15).

Lea asked for a button on the Volunteer Scheduling Page that asks for sheets with no shift, and that requires a return plan before anyone delivers. Dom, Dec 16: these volunteers want flexibility, so the app asks for no shift and no collecting time. Everything after the request is worked from the Sheet log.

## Goals

- **The request:** a volunteer with a Volunteer Scheduling Page can ask for blank sheets without picking a shift.
- **The return plan:** how the signed sheets come back, plus a back-by date, required.
- **The Sheet log row:** the request becomes one Sheet log row, written by the existing Sheet log path, which Dennis and Lea work like any other row.
- **Somewhere else:** signatures from any Sheet log row that no shift points to are credited to a new Places row, **Somewhere else**. That covers these requests and rows typed by hand.
- **Went instead to:** a shift with Went instead to credits that place when it's on Places, and Somewhere else when it isn't.
- **Retire the top-up:** "I need more sheets for this shift" is retired (Dom, Dec 16). Its storage is reused for this request.

## Non-goals

- **No Shifts row:** the request creates none.
- **No after-shift report:** "How did it go?" isn't offered for these requests. Dennis types Signatures counted when the sheets come back.
- **No organizer pages:** nothing in the app's collect list or "Name who picks up". Dennis and Lea work from the Sheet log, and the organizer pages are frozen as the product seed.
- **Synced groups only:** no button in moved or mirror groups. Live is synced.
- **No new Sheet log or Places column.**

## Anti-goals

These would make it a failure even if it works:

- A volunteer has to make up a time or place to collect.
- A typed Sheet log cell gets overwritten. The existing rule that what anyone types wins still holds.
- Home's signature total changes. Every Sheet log row is already counted there once, so moving credit between places must leave Home's total as it was.

## What the volunteer sees

At the top of the shift-picker column (the right-hand column beside the calendar on desktop; under the calendar on a phone), above the day's shift list or the "None of these work?" panel, a band: "Want to collect on your own time? Get sheets now. No shift or set hours needed." with a full-width button **Get sheets without picking a shift**. On a phone, when a day's shifts open in the day sheet, the band also sits at the top of that sheet, above the shift list (Claude's call). It shows only while the group's petition is on.

```
Get sheets without picking a shift
  How many sheets?              [ 8 ]
  Getting them:                 (•) Drop them off   ( ) I'll pick up
  Where you plan to collect:    [ Columbia Heights, weekends       ]
  How they come back:           (•) Please pick them up from me   ( ) I'll bring them to you
  Pick a date to have the signed sheets back to us: [ Sat, Dec 19 ]
  Anything else?                [                                  ]
                                [ Send request ]
```

- **Count and getting them:** the shared sheets questions (`src/lib/components/SheetsQuestions.svelte`). The count and "How do you want to get them?" keep today's words. The drop-off details split into **Drop-off address** (filled in from People when there is one, editable) and **Delivery instructions** (optional), matching the Sheet log's Handoff location and Delivery instructions columns. The split is made in the shared piece, so the booking Sheets step and the booked-shift Change screen get it too (Dom, 2026-12-16). The Sheet log already has both columns, so no column is added.
- **Where you plan to collect:** free text, optional. It goes to Notes and is never counted.
- **How they come back:** the two choices from the after-shift report, same words, both required. This becomes a shared piece. The report page uses it too, and what volunteers see on the report doesn't change.
- **Where should we pick them up?** Shown for "Please pick them up from me", and required. Pickup is usually not at home (Dom, Dec 16), so it is always asked. Two choices work without JavaScript:
  - "My address: <address on file>", shown only when People has one;
  - "Somewhere else", with a text box.

  On the request page this is part of the shared return piece. The report page doesn't show it, so it stays unchanged.
- **Back by:** a date, optional (Dom, 2026-12-21; it was required). When given, it must be today or later. The label reads "Pick a date to have the signed sheets back to us: (optional)". With no date, the card and Collect at leave out "by …", and Notes reads "No return date given (bringing them)." or "(pick up).". How they come back stays required.
- **Anything else:** optional. It goes to Notes.
- **More than one request:** a volunteer may have several open requests. Each gets its own Sheet log row and its own card.
- **Cancel:** until Delivered on is filled, the card offers **I don't need these anymore**. It puts 0 in Blank sheets needed, so the row's Status reads Cancelled, the way the Sheet log already handles a cancel. A typed count is still never overwritten: if Dennis typed one, the cancel says so and leaves it.
- **After sending:**
  - "Somewhere else" under Where should we pick them up? reads "(please contact us if this changes, and we'll confirm with you before picking them up)".
  - Back by is a date only, no time (Dom, 2026-12-16, replacing the earlier "time required").
  - Optional questions are labelled "(optional)", not "(you can skip this)": where you plan to collect, and anything else.
  - The count and "How do you want to get them?" are the shared sheets questions as they are today, word for word. "I can pick them up" already says "We'll message you soon with where and when." For drop-off, the request page splits the details the way the Sheet log does: **Drop-off address** (filled in from People when there is one, editable, goes to Handoff location) and **Delivery instructions** (optional, goes to Delivery instructions).
  - Just above **Send request**, the circulator checklist from the after-shift report ("Before you hand in your signed sheets, check each one:" and its four points), as reading only: no "Did you check every sheet?" question, since nothing is collected yet.
  - Above Your shifts, a **Your own-time sheets** card, tagged No shift. It never borrows another shift's day or place. It reads, for example:
    - "We'll be in contact to schedule a drop-off of 8 sheets." For a pickup it says "We'll be in contact to schedule your pickup of 8 sheets."
    - "When you're done: we'll pick them up at Columbia Heights Metro, 14th St exit, by Sat, Dec 19." For "I'll bring them to you" it says "bring them to us by …".
  - A request in progress doesn't change any booked shift's sheets tag.
- **No JavaScript:** the form works without it, like every page.

## What lands on the Sheet log

One row, through the existing Sheet log path, which either uses the person's open row, claims a blank row, or adds one.

| Column | Written |
|---|---|
| Circulator | the volunteer's name |
| Blank sheets needed | the count |
| Who delivers | "Volunteer picks up" for a pickup; blank for a drop-off |
| Handoff location, Delivery instructions | Drop-off address and Delivery instructions, each in its own column |
| Collect at | for "Please pick them up from me": the pickup place they gave, then "by Sat, Dec 19" |
| Notes | "Own time. Plans to collect: Columbia Heights, weekends. Back by Sat, Dec 19 (bringing them)." plus anything else they typed |
| For shift | `No shift` |

- **Typed cells win:** anything Dennis or Lea type is never overwritten.
- **Pink until scheduled:** Who collects and Collect at stay pink until Collection scheduled or Collected on is filled. That's the existing workbook rule, unchanged.
- **Needs Attention:** it already accepts `No shift`.
- **After that:** Dennis and Lea work the row as usual: Delivered on, Collection scheduled, Collected on, Signatures counted.
- **When the request closes:** it stays open until Collected on is filled.

## Places credit (workbook)

**The new row.** One Places row: Name `Somewhere else`, Type Location, Send volunteers unticked, Status blank. It never appears in shift lists, and the Shifts place list already filters on Send volunteers.

**The new rule** for the "Counted signatures" formula (Places column O):

1. A shift with nothing in Went instead to credits its Location. This is today's rule.
2. A shift with Went instead to credits the Places row whose name matches it. When no row matches, Somewhere else gets the credit.
3. A Sheet log row that no Shifts row points to by Stack ID credits Somewhere else. That covers these requests and hand-typed rows.

The split before and after the verified-through date stays as it is.

**Check:** the sum of column O plus anything still counted only on Home must equal Home's total before and after the edit.

## Retiring "I need more sheets for this shift"

Removed, with its code, tests, fixtures, types and docs:

- the `/v/[token]/more` page;
- the button on booked shift cards;
- "More sheets for <day>" on the report's thank-you screen;
- the top-up Notes and For shift writing;
- the top-up join and same-day rewrite rules;
- the "on the way" tag rules that come from top-ups.

**Stays:** "I actually need sheets" on a booked shift answered "I already have sheets".

**Reuse:** the table that held top-up asks (`sheet_ask`, already allowed to have no booking) becomes the store for this request:

- **Dropped:** its booking link.
- **Added:** return how, back-by date, and the plan text.

The code that writes it moves from `src/lib/server/app/moreSheets.ts` to a request module. Before deploying, check the Live database for open top-up asks and close each by hand with Dennis.

**The guard test** (`tests/sync/sheetLogRowsNameShift.test.ts`) changes so that an app-made row may read `No shift` only when it comes from this request.

## Settled after the builder check (Claude's calls, for Dom to check)

- **What "points to a shift" means for rule 3.** A Sheet log row points to a shift when a Shifts row's Stack ID holds its ID, or when its For shift holds a Shifts row ID. Only rows with For shift blank or `No shift`, and no Stack ID pointing at them, credit Somewhere else. Past top-up rows, which name their shift in For shift, credit that shift's place. That also closes the old top-up credit gap.
- **The request's row stands alone.** It always claims a blank row or adds a new one, and never links the person's open row. In the other direction, an after-shift report never links its shift to a request's row (the "exactly one open stack" link skips request stacks). So a request's row keeps crediting Somewhere else. Guard tests cover both directions.
- **The Home check.** The pass/fail for the formula edit:
  - Home's headline total is unchanged.
  - Column O's total changes only by credit moving between rows: Somewhere else gains what used to reach no place.
- **Organizer views.** Requests appear in none of the app's organizer lists, Updates or Undo. The giver fields and code on the reused table go with the top-up retirement.

## Approaches considered

- **A. Thin request, Sheet log first. Chosen.** It's the smallest change that gives Lea's ask and credits Somewhere else, with no new column.
- **E. The request makes its own Shifts row.** It gives full reuse of the shift tools. Rejected by Dom: it forces a time and place on someone who wants flexibility.
- **B. A new Sheet log "Collecting at" column.** It gives per-place credit for own-time collecting. Rejected: it's a new column under the freeze, and one Somewhere else bucket is enough.
- **C. A prefilled message to Dennis.** Rejected: nothing would be required or structured.
- **D. Rebuild every sheets path to stand apart from shifts.** Rejected for this app mid-campaign. It's recorded as an idea for VHQ 2.0's building blocks.

## Decided with Dom (2026-12-16)

- There's no Shifts row and no set collecting time.
- Credit goes to Somewhere else, and hand-typed rows credit it automatically.
- `No shift` is allowed in For shift for this request, which replaces part of the 2026-12-11 rule that every app row names a shift.
- The top-up is retired, and its table is reused.
- Went instead to credits its place if that place is listed, else Somewhere else.
- Back by is a date only, required (Dom changed this on 2026-12-16 from date and time).
- A volunteer can have several open requests, each cancellable before delivery.
- The pickup place is always asked and required; the address on file is only one choice.

## Left to the builder

- The module and route names, and the database migration.
- Moving the return question into a shared piece without changing the report page's field names (`back`), values (`pickup`, `bring`) or wording.
- The exact error wording, which goes in the words file with the other sheets words.
- The Places formula edit is a separate workbook task with a snapshot first, done in the Sandbox before Live, and run as its own task.
- Docs:
  - the handbook;
  - a row in `docs/decisions.md` (`No shift`, the top-up retirement, the credit rule);
  - a row in `docs/README.md` for this spec.
