# People follow-up, notes and away; Sheet log blank-sheet headers

Approved by Dom on 2026-12-15, from the VHQ Walkthrough Continued call that day and the Scheduler Annotated Feedback doc. Dom approved exceptions to the structure lock (Dec 13 to Jan 3) for structural changes this week.

## Why

Dennis keeps his follow-ups in his head and his texts. He asked for four things on People: a way to mark who he must follow up with (he called it a tickler file), a place for notes on each conversation next to its date, a way to mark people who are away and can only help online, and a quick way to see one help category. On Sheet log he asked for headers that say the columns are about blank sheets.

The aim is the way contact tools do it (VAN, NationBuilder, HubSpot): a dated follow-up that comes due by itself, with the contact story read left to right. Everything lands in the list Dennis already works from, Home section 4b, not in new Home lists.

## Goals

- A follow-up comes due on its date, turns the People row gold, and sits at the top of Home's call list until the date is cleared or moved.
- Each conversation's date and notes sit together, left of what happens next.
- An away person stays off every call list until their date passes, except one band that reminds Dennis to ask about online promotion. They come back by themselves.
- Dennis can see one help category at a time on People.
- Sheet log D and E say they are about blank sheets.

## Non-goals

- No new Home lists. No dropdown or picker on Home (Dennis doesn't use them there).
- No settings section on People. The category view is People's existing column filter.
- No change to the Sheet log Status word "Drop-off/pickup scheduled". It drives the stage logic in the app and Home; changing it is a bigger job.
- No new organizer-page features in the app (they are the product seed and stay as they are), beyond the app reading the new away date. Retired on 2026-12-30: the organizer pages may change (`docs/decisions.md`, "a new look for the organizer pages").
- No script types N into Volunteer prospect.

## Anti-goals

- A follow-up that goes quiet before Dennis is done with it. An overdue one stays at the top of the call list until he clears it.
- An away person who stays hidden after they're back because nobody changed a flag.
- A header rename that breaks a reader for even one sync or one email run.

## The design

### People columns

The contact story reads left to right: what happened, what's next, when.

| Order | Header | Holds |
|---|---|---|
| existing | Last contact | Date (moves to sit left of the new notes column) |
| new | Interaction notes | Free text about that conversation |
| existing | Next step | Free text |
| new | Follow up on | Date. Blank means no follow-up |
| new | Away until | Date. Blank means not away |

- **Gold.** A conditional format turns the People row gold when Follow up on is today or earlier. Only Dennis ends a follow-up, by clearing the date or moving it later; a new Last contact does not end it, because he often reconfirms after a first reply and asked for nothing more automated than the reminder (Dom, 2026-12-15). The gold must come from the palette canon; take the value from the workbook's existing priority or highlight colour, never a new hex.
- **Unreported shifts start a follow-up (Dom, 2026-12-15).** When a shift with a volunteer and Status `Confirmed with sheets` or `Confirmed, sheets scheduled` ended 2 or more days ago (the app's `LATE.noReportDays`), the workbook's email script, on its timed run and whatever the email modes, fills that volunteer's Follow up on with today's date if it is blank, so the row turns gold and the person tops the call list. The cell is painted the workbook's existing pink (the house rule: an automated write that needs action stays pink until a person acts; colour from Developer Decoded, never a new hex). The script adds a `No report` chip to that shift's Emails sent so it flags each shift once and a date Dennis clears never comes back. A date already in the cell is left alone (the chip is still added). Dennis ends it by hand like any follow-up; any edit to the cell clears the pink and makes it his. If the shift's Status becomes Went or No-show while the cell is still pink and still holds the date the script wrote, the script clears the date and the pink. Shifts before the reports start date are never flagged.
- **Online promotion.** One new Yes/No column beside Collect signatures, Fundraising, Petition verification and Can deliver, with the same dropdown and look. Blank means not asked. It is filled by hand; it stays off the onboarding form.
- **Away counts as N.** While Away until is today or later, every reader of Volunteer prospect treats the person as N. Readers: Home sections 3, 4 (the "free that day" names) and 4b, and the app wherever it uses `volunteer_prospect` (the call list and the open spots board in `src/lib/server/app/callList.ts`). The app reads the Postgres person row, not the sheet, so Away until needs the header in `src/lib/workbook/shape.ts` and `src/lib/workbook/tabs/people.ts`, a column in `src/lib/server/db/schema.ts` with a migration, and the mapping in `src/lib/server/mirror/store.ts`; the Live Neon migration is its own step. Volunteer prospect itself is never written; N stays the staff marker.
- **Category view.** People's existing basic filter (funnel on every header) is the view: Dennis filters a help column to Yes. Nothing to build. The filter's range must grow to cover every new column. The filter is shared by everyone looking at People.

### Home section 4b

These bands were replaced on 2026-12-17 by `docs/superpowers/specs/2026-12-17-home-call-list-design.md`.

Heading becomes "Volunteers to call: follow-ups, open shifts, away". Nothing in the app or the scripts reads that heading (checked on 2026-12-15).

The list has three bands, in this order, above the 30-row cutoff so the first two always show:

1. **Follow-ups due (gold).** Follow up on is today or earlier, most overdue first. The "best spot" column shows "Follow up: " and their Next step, plus the due date. When the person has an unreported shift (as defined above), it shows "No report: <place>, <ddd mmm d>" instead, for the oldest such shift.
Staff (Volunteer prospect N) can show in band 1 when someone gives them a follow-up date, and never in band 2 or 3 (builder check, Claude's call).

2. **Away, not asked (grey).** Away until is today or later and Online promotion is blank. The column shows "Away until <date>, ask about online promotion". Once Online promotion holds Yes or No, they leave the band and stay off the list until the date passes.
3. **Everyone else,** ranked as today. Away people are not in this band.

A follow-up for an away person shows in band 1: a dated follow-up is Dennis's explicit ask and wins.

The description line under the heading changes to match (it says "Everyone on People except staff" today).

### Sheet log headers

| Column | Now | New |
|---|---|---|
| D | Sheets | Blank sheets needed |
| E | Drop-off/pickup scheduled | Blank sheets handoff date |

Four readers find these by name, and each must accept both names before the header changes:

- The app: `src/lib/workbook/shape.ts` (`SCHEDULED_HEADER`, the `Sheets` header, `HEADER_ALIASES`), with uses in `src/lib/server/app/sheetPlan.ts`, `src/lib/server/app/petition.ts`, `src/lib/server/app/exportBook.ts`, `src/lib/server/sync/sheetLog.ts`, `src/lib/server/mirror/peopleSortGuard.ts` and `src/lib/server/mirror/sheetOverrides.ts`.
- The email script: the Sheet log header map in `apps-script/emails/Core.js`, which its Sheet log fingerprint also uses.
- The workbook's own edit script (Code.js in the clasp backup; it is not in this repo): its Sheet log edit handler looks up the Drop-off/pickup scheduled column by name.
- The Sandbox builder: `apps-script/audit-builder/Rows.js`.

Home's link text "↓ Set a time: Sheet log › Drop-off/pickup scheduled" changes to the new header name. Home formulas read Sheet log by column letter, so they need no change for the rename. The handbook and Developer Decoded rows that name these headers change with it.

## Approaches considered

- **Priority:** a checkbox that turns the row gold (the first idea) or a dated follow-up. Picked the date: it comes due by itself and can't go stale.
- **Where follow-ups and away show:** new Home lists, or bands in the existing call list. Picked bands in 4b: Dennis already works from it.
- **Away:** a checkbox, retyping Volunteer prospect to N by script, or a date that readers treat as N. Picked the date read as N: it ends by itself, and a script restoring V couldn't tell a traveller from staff.
- **Category view:** a Home dropdown (Dennis won't use one), filter-view links on Home (Dom: no), a settings section on People (can't sit above row 1, which every reader uses as headers, and right of the last column is off screen), or People's existing filter. Picked the existing filter.

## Order of work

1. Back up People, Home and Sheet log on the Live sheet (a Drive copy, as earlier phases did).
2. Sandbox first: every change below on the Sandbox sheet and Sandbox app, under the Sandbox lock, then checks.
3. Code: the app reads Away until (with its database migration, Local then Live Neon) and accepts both Sheet log names (Local, then Live app). The email script, the workbook's own script and the Sandbox builder accept both Sheet log names.
4. Live sheet: People columns, formats, filter range; Home 4b and the sections that read V; then the Sheet log header rename, last.
5. Docs: `docs/handbook.md`, the Developer Decoded rows, `docs/decisions.md`.

## Left to the builder

- Before inserting or moving People columns, list every formula, conditional format, data validation, protected range and script that reads People by position, and check each after the change. Sheets follows moved columns in plain references; verify, don't assume.
- Exact band styling in 4b, within the canon palette.
- How the app's call list words an away person (it may simply leave them out, like N).
- Tests: made-up rows only, under the real tab names and headers.
