# Highlights tab redesign: campaign leadership progress board

Status: approved design (incorporating pre-implementation audit findings), 2026-12-11. Execution plan: `docs/superpowers/plans/2026-12-11-highlights-redesign.md`. Note: later on 2026-12-11 the workbook's `Problems` tab was renamed `Needs Attention` and `Refresh Highlights` left the removed `Volunteer HQ` menu (`vhqApplyHighlights_` stays in Apps Script; `docs/decisions.md`).

Sources: Dec 3 call (`Dennis & Lea: Spreadsheet Updates`), Dec 6 review call (`Volunteer HQ review`), `docs/superpowers/specs/2026-12-07-workbook-review-changes-design.md` (D14), the live workbook snapshot (`2026-12-10_214828_after-dec10-cleanup-and-dec19-20`), and the 2026-12-11 design session and audit sign-off with Dom. Real volunteer data appears nowhere in this document.

## 1. Why

The current `Highlights` tab mirrors fixed operational blocks from `Home` verbatim. As a result, it feels incomplete and cluttered for its real audience (campaign leadership: Stuart, Ankit, and Dennis for quick status checks):

- There is no top-level campaign coverage summary (scheduled vs. open spots, active volunteers, or Ward/date breakdown) after the signature tally.
- Operational details from `Home` leak into `Highlights`: `Unassigned shifts to fill` prints `Needs buddy` and references `Volunteers free that day (See Section 5)` even though `Highlights` has no Section 5.
- `Unassigned shifts to fill` sits above `Who's scheduled`, and fixed mirror ranges leave ~20-row blank gaps between tables.
- `Volunteers to call` dumps tactical phone-banking statuses (`Best spot for them`, `Ask which days they're free`, `check number`, `Phone missing`) rather than a clean contact list of reachable, unbooked volunteers.
- `Home` Settings can only show or hide sections; organizers cannot control section order.

## 2. Goals, non-goals, anti-goals

### Goals
- Turn `Highlights` into a calm, view-only **campaign leadership progress board** answering: how close are we to the signature goal, how covered are wards and upcoming dates, **who is scheduled where and when** (with phone), what open spots remain (priority first), and who is available to call.
- Strip operational noise (`Problems` counts, `Suggested places`, `Needs buddy`, `See Section 5`, `Best spot for them`, `check number`, `Phone missing`, `Email missing`).
- Give `Home` Settings both **`Show`** (checkbox) and **`Order`** (`1` to `7`) controls for every `Highlights` section, driven by the existing simple `onEdit` trigger in `~/Backups/volunteer-hq/script/Code.js` with zero new OAuth scopes and full Transfer Ownership survival.
- Keep every `Highlights` table driven by live Google Sheets formulas so web app bookings and workbook edits appear immediately without waiting for a script run.

### Non-goals
- Changing `Home` sections 1 to 6 (only `Home` Settings' `Show on Highlights` block expands to 7 rows plus an `Order` column).
- Creating a separate Drive spreadsheet (`IMPORTRANGE`); `Highlights` stays a tab inside the Volunteer HQ workbook.
- Changing the web app's `/pipeline` Highlights view or `src/lib/workbook/` (the web app does not read the `Highlights` tab).

### Anti-goals (failures even if they appear to work)
- **Hiding blank data rows inside a visible formula table:** web app bookings write via the Sheets API and do not fire `onEdit`, so new bookings could silently land inside hidden rows. Only hide entire unchecked sections.
- **Truncating the bottom section via `getLastRow()`:** an empty bottom table (`sheetsout`) would lose its blank spill rows on `moveRows` (causing `#REF!`) and bleed visibly on `hideRows`. Bound the bottom section with a pinned `highlights_end` sentinel row in Column H.
- **Relative cross-section references on `Highlights`:** `moveRows` shifts relative references and would silently break formulas after reordering. Every formula on `Highlights` must use absolute external references (`$`) or named ranges (`VHQ_Goal`, etc.).
- **Conditional formatting rules spanning multiple sections or hardcoding row offsets:** every conditional format rule on `Highlights` stays strictly within its own section block and uses `INDEX($A:$A, ROW())` or non-formula rules so `moveRows` never mis-shifts it.
- **Breaking simple-trigger portability:** never require an installable trigger or new OAuth scope for `Highlights` ordering or visibility.

## 3. Architecture (Approach A: live formula blocks + `Code.js` `moveRows`)

Three approaches were compared:
1. **Live formula blocks + `Code.js` `moveRows` (chosen):** each section is a self-contained formula block tagged by a hidden key in Column H (with `A:G` single-row merged headings so titles never clip), terminated at the bottom by a pinned `highlights_end` sentinel; `onEdit` on `Home` Settings reorders blocks via `sheet.moveRows` and toggles visibility via `hideRows`/`showRows`. Instant live updates (including web app API writes), full typography/merge/sparkline fidelity, zero new permissions.
2. **Script-rendered `Highlights`:** rejected because web app API bookings go stale without a time-driven trigger (which breaks on Transfer Ownership) and adds heavy formatting script code.
3. **Single `VSTACK` mega-formula:** rejected because it loses per-section merges (such as the Signatures progress bar), custom row heights, distinct header styling, and clean column formatting.

## 4. Section lineup and formulas (`Highlights`)

Rows 1 and 2 stay pinned at the top of `Highlights` (title `Highlights` merged `A1:H1` and brief view-only subtitle merged `A2:H2`) and never move. Every movable section starts at row 3 or below, merges its heading across `A:G`, carries its hidden lowercase key in **Column H** of its section heading row (text color matching heading background), and ends with one blank spacer row included inside its block. Immediately after the 7th section's spacer row sits a pinned sentinel row with `highlights_end` in Column H (`H111`, white-on-white text) so every section block has a fixed, exact span even when its table is empty. Base cell wrapping uses `OVERFLOW_CELL` so empty-state messages and wide text overflow cleanly across empty columns.

| Default order | Column H key | Section title | Default `Show` | Exact block height | Default rows |
|---|---|---|---|---|---|
| (pinned) | (none) | Title & subtitle | always | 2 rows | R1:R2 |
| 1 | `signatures` | Signatures | `TRUE` | 6 rows (heading + 4 content + 1 spacer) | R3:R8 |
| 2 | `snapshot` | Campaign snapshot | `TRUE` | 4 rows (heading + KPI numbers + KPI labels + 1 spacer) | R9:R12 |
| 3 | `coverage` | Ward & upcoming date coverage | `TRUE` | 12 rows (heading + subheader + 9 rows + 1 spacer) | R13:R24 |
| 4 | `scheduled14` | Who's scheduled (next 14 days) | `TRUE` | 19 rows (heading + header + 15 rows + 1 overflow + 1 spacer) | R25:R43 |
| 5 | `unassigned` | Open priority spots (next 14 days) | `TRUE` | 20 rows (heading + header + 16 rows + 1 overflow + 1 spacer) | R44:R63 |
| 6 | `tocall` | Volunteers available to call | `TRUE` | 29 rows (heading + header + 25 rows + 1 overflow + 1 spacer) | R64:R92 |
| 7 | `sheetsout` | Petition sheets out | `FALSE` | 18 rows (heading + header + 15 rows + 1 spacer) | R93:R110 |
| (pinned) | `highlights_end` | (sentinel row) | always | 1 row | R111 |

### Section specifications (approved rulings folded in)

1. **Signatures (`signatures`, 6 rows):**
   - Keeps the big signature tally, single-row merged green progress sparkline (`B:E`), goal (`of 4,500 goal`), remaining count, daily pace, days left, weekly progress (`This week`), and `With circulators / In field hands / Validated` breakdown.
   - All references are absolute (`Home!$A$4`, `Home!$F$4`, `Home!$E$210`, `VHQ_Goal`, etc.) so `moveRows` never shifts them.

2. **Campaign snapshot (`snapshot`, 4 rows):**
   - Four paired-column KPI tiles (`A:B`, `C:D`, `E:F`, `G:H`, single-row horizontal merges only; large bold numbers on row +1, plain labels on row +2; zero `Problems` count, zero `Suggested places`, zero buddy flags):
     - **Shifts scheduled (next 14 days):** live count of `Shifts` rows with `Date` in `[TODAY(), TODAY()+13]`, non-blank trimmed `Volunteer`, and `Status` not `Cancelled`, `Rescheduled`, or `No-show`.
     - **Open spots (next 14 days):** total open spots at offered places (`Send volunteers = TRUE`, `Status` not `Suggested`/`Done`), with label showing priority count (`X priority`).
     - **Active volunteers:** count of `People` rows with non-blank `Name`, `Volunteer prospect <> "N"`, and `Status <> "No"`, with onboarded subtitle counting onboarded **`Status`** (`Onboarding call done` or `Onboarded already, no Welcome email`, per Dom's 2026-12-11 ruling).
     - **Petition sheets out:** count of active rows on `Sheet log` matching `Home` section 6a (`Circulator <> ""`, `Collected on` not a number, `Signatures verified = ""`), with label distinguishing delivered vs. requested (`X delivered · Y requested`).

3. **Ward & upcoming date coverage (`coverage`, 12 rows):**
   - Two side-by-side compact rollup tables covering `[TODAY(), TODAY()+13]`, excluding `Cancelled`/`Rescheduled`/`No-show`:
     - **Left (`A:C` — By Ward):** 9 rows: `Ward 1` through `Ward 8` plus `Other` (catches places with blank/non-ward `Area`) | `Scheduled` | `Open`. `Scheduled` counts all active booked shifts (reconciling with KPI #1 and `scheduled14`); `Open` counts offered places only (reconciling with KPI #2). Joins `Shifts!$E$2:$E` to `Places!$A$2:$D` with `TRIM(LOWER(...))`.
     - **Right (`E:H` — By Upcoming Date):** up to 8 distinct upcoming dates in `[TODAY(), TODAY()+13]` sorted chronologically (`Date` formatted via `TEXT(..., "ddd, mmm d")` | `Scheduled` | `Open` | `Filled %`, guarded against `0/0`), plus row +9 overflow note if >8 dates exist.

4. **Who's scheduled (next 14 days) (`scheduled14`, 19 rows):**
   - Columns (`A:F`): `Date` | `Time` | `Location` | `Volunteer` | `Phone` | `Status` (no `Ward`, no `Email`; phones visible for campaign leadership per Dom's 2026-12-11 ruling).
   - Filters `Shifts!$A$2:$H` to `[TODAY(), TODAY()+13]`, non-blank trimmed `Volunteer`, `Status` not `Cancelled`/`Rescheduled`/`No-show`.
   - Sorts by numeric `Date`, then chronological `Start` using the workbook's `REGEXREPLACE` parser (`IF(ISNUMBER(sr), MOD(sr, 1), IFERROR(TIMEVALUE(REGEXREPLACE(TRIM(sr&""), "(?i)\s*(am|pm)$", " $1")), 0.99))`), then `Location`.
   - `Phone` looked up via `TRIM(LOWER(...))` against `People!$A$2:$E`, formatted with `Home!A36`'s `^1?\d{10}$` rule (10-digit formatted as `XXX-XXX-XXXX`, non-10-digit passed through cleanly, blank if missing).
   - Displays up to 15 rows (`ARRAY_CONSTRAIN`), with overflow note on row +17 when >15 exist, and `"No shifts scheduled in the next 14 days."` when 0 exist.

5. **Open priority spots (next 14 days) (`unassigned`, 20 rows):**
   - Columns (`A:E`): `When` (with `★◆ `, `★ `, or `◆ ` prefix) | `Time` | `Location` | `Ward` | `Spots open`. (`Location` aligns vertically in wide Column C under `scheduled14`.)
   - Shows **all open spots** at offered places in `[TODAY(), TODAY()+13]`, sorted `★◆` -> `★` -> `◆` -> regular, then numeric `Date`, then chronological `Start` via `REGEXREPLACE`, capped at 16 distinct slots with overflow note on row +18 (per Dom's 2026-12-11 ruling).
   - Completely strips `Needs buddy` and `Volunteers free that day (See Section 5)`.

6. **Volunteers available to call (`tocall`, 29 rows):**
   - Columns (`A:E`): `Name` | `Phone` | `Email` | `Preferred Wards` | `Usual Days` (phones and emails visible for Stuart/Ankit per Dom's 2026-12-11 ruling).
   - Filters `People!$A$2:$T` to active prospects (`Name <> ""`, `Volunteer prospect <> "N"`, `Status <> "No"`), reachable (`Phone <> ""` OR `Email <> ""`), and not already booked on a live shift in `[TODAY(), TODAY()+13]` (`TRIM(LOWER(...))` match).
   - Sorted: new/uncalled signups (`New Onboarding Signup`, `Re-submitted onboarding form`, `Not called`, blank) first, then volunteers with non-blank `Usual days`, then alphabetical by `Name`.
   - Phone formatted cleanly (`XXX-XXX-XXXX` for 10 digits, raw passthrough otherwise, blank if empty). Zero tactical strings (`Best spot for them`, `Ask which days they're free`, `check number`, `Phone missing`, `Email missing`).
   - Capped at 25 rows with overflow note on row +27; `"No unbooked volunteers available right now."` when empty.

7. **Petition sheets out (`sheetsout`, 18 rows):**
   - Columns (`A:H`): `Circulator` | `Sheets` | `Dropped off` | `For shift` | `Due for pickup` | `Who collects` | `Where` | `Phone`.
   - Pulls active stacks directly from `Sheet log` (`Circulator <> ""`, `Collected on` not a number, `Signatures verified = ""`), capped at 15 rows, displaying `"No petition sheets currently out."` when empty, and leaving missing phone/address blank instead of `"No phone on People"` / `"No address on People"`.
   - Defaults to **`Show = FALSE`** in `Home` Settings (visual decluttering only, not an access-control boundary).

## 5. `Home` Settings layout & named ranges

1. Insert 2 rows inside `Show on Highlights` at `Home` row 226 (expanding `225:229` to `225:231` and shifting `Behind section 1` at row 231 down to row 233; `Home!A6` auto-adjusts to `$A$235:$D$242`).
2. Explicitly re-point all existing `VHQ_HL_*` named ranges (live `Home` previously had `VHQ_HL_OpenSpots` above `VHQ_HL_Scheduled`) and add `VHQ_HL_Snapshot` and `VHQ_HL_Coverage`:
   - `225`: `Signatures` | `TRUE` | `1` (`VHQ_HL_Signatures` = `B225`)
   - `226`: `Campaign snapshot` | `TRUE` | `2` (`VHQ_HL_Snapshot` = `B226`)
   - `227`: `Ward & date coverage` | `TRUE` | `3` (`VHQ_HL_Coverage` = `B227`)
   - `228`: `Who's scheduled (14 days)` | `TRUE` | `4` (`VHQ_HL_Scheduled` = `B228`)
   - `229`: `Open priority spots` | `TRUE` | `5` (`VHQ_HL_OpenSpots` = `B229`)
   - `230`: `Volunteers available to call` | `TRUE` | `6` (`VHQ_HL_Volunteers` = `B230`)
   - `231`: `Petition sheets out` | `FALSE` | `7` (`VHQ_HL_Sheets` = `B231`)
3. Style `C224:C231` (`Order` header + whole-number validation `1` to `7`) to match Settings, add `C224:C231` to `Home` protection `616395599`'s `unprotectedRanges` (no warning popups when editing `Order`), and update helper note on row 232 (no em dashes).

## 6. Sheet protection & Apps Script summary

- **Sheet protection (`1700565719`):** Switch `Highlights` protection to `warningOnly: true` (`"Highlights: view only. Change sections from Home › Settings."`) so editors receive a warning on direct edits while simple `onEdit` triggers work for Dennis and Lea without maintaining an editor allowlist, and Drive Viewer permissions keep Stuart/Ankit read-only.
- **Apps Script (`~/Backups/volunteer-hq/script/Code.js`):** Zero changes to `appsscript.json`. Simple `onEdit` handles both `Show` (Col B) and `Order` (Col C) edits under `LockService.getDocumentLock()`, reading `[show, order]` in one 2-cell `getValues()[0]` call, bounding spans with `highlights_end`, tracking row offsets in memory, calling `showRows` before upward-only `moveRows` only when `needsReorder` is true, and preserving initial hidden state for any section whose named range is missing.
