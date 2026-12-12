# Highlights Redesign Implementation Plan & Validator Playbook

_Historical record (2026-12-11): later on 2026-12-11 the workbook `Problems` tab was renamed `Needs Attention` and `Refresh Highlights` left the removed `Volunteer HQ` menu (see `docs/decisions.md`)._

Status: ready for implementation sign-off, 2026-12-11.
Design spec: `docs/superpowers/specs/2026-12-11-highlights-redesign-design.md`.
Branch: `claude/highlights-redesign` (off `origin/main`).

## Ownership Split

- **Slice 1 (Code, Tests, Apply Script, Docs — built and unit-validated first):**
  - `~/Backups/volunteer-hq/script/Code.js`
  - `~/Backups/volunteer-hq/script/tests/highlights.test.mjs`
  - `~/Backups/volunteer-hq/tools/apply_highlights_redesign.py`
  - `docs/handbook.md`, `docs/decisions.md`, `docs/README.md` (in this repo)
- **Slice 2 (Live-environment work — stays in main session, never run by Slice 1):**
  - Rehearse `apply_highlights_redesign.py` against `Volunteer HQ (model)` (`1yZIGRtk9kvYT3JePwXYKzKBrbt67v1GNM3a8vHNbMYA`) and test real `moveRows` + formulas.
  - Switch live `Highlights` protection (`1700565719`) to `warningOnly: true`.
  - Take fresh `vhq-snapshot save`, run `apply_highlights_redesign.py` on live (`1jRDgf9F0boA4XD3sHuxhazGT_DTUxQVR7Mlu4k3Aqj8`), run `clasp create-version` -> `clasp push` -> `clasp create-version`, and run `--verify-only` on live.

---

## Task 1: Apps Script (`~/Backups/volunteer-hq/script/Code.js`)

### Exact Public & Internal Interfaces
Keep `onEdit(e)` and `vhqRefreshHighlights()` signatures unchanged. Update the Highlights block at the bottom of `Code.js`:

1. **Constants:**
   ```js
   var VHQ_HL_TAB = 'Highlights';
   var VHQ_HL_KEY_COL = 8;
   var VHQ_HL_END_KEY = 'highlights_end';
   var VHQ_HL_SECTIONS = [
     { range: 'VHQ_HL_Signatures', key: 'signatures' },
     { range: 'VHQ_HL_Snapshot', key: 'snapshot' },
     { range: 'VHQ_HL_Coverage', key: 'coverage' },
     { range: 'VHQ_HL_Scheduled', key: 'scheduled14' },
     { range: 'VHQ_HL_OpenSpots', key: 'unassigned' },
     { range: 'VHQ_HL_Volunteers', key: 'tocall' },
     { range: 'VHQ_HL_Sheets', key: 'sheetsout' }
   ];
   ```
2. **`vhqParseOrder_(val)`:**
   - Returns a positive finite number when valid, else `99`.
   - Must explicitly reject: `val === null || val === undefined || val === ''`, `typeof val === 'boolean'`, `val instanceof Date`, whitespace-only strings (`typeof val === 'string' && !val.trim()`), `isNaN(n)`, `!isFinite(n)`, or `n <= 0`.
3. **`highlightsToggled_(e)`:**
   - Checks every entry in `VHQ_HL_SECTIONS` via `ss.getRangeByName(sec.range)`.
   - Matches when `e.range` intersects the section's `Show` cell OR its adjacent `Order` cell:
     ```js
     r.getRow() <= nr.getLastRow() && r.getLastRow() >= nr.getRow() &&
     r.getColumn() <= nr.getLastColumn() + 1 && r.getLastColumn() >= nr.getColumn()
     ```
   - Calls `vhqApplyHighlights_(ss)` once even on a multi-cell paste across `B225:C231`, then returns `true`.
4. **`vhqApplyHighlights_(ss)`:**
   - Acquires `LockService.getDocumentLock()` with `tryLock(5000)`. If unavailable, logs `Highlights: busy, skipped` and calls `vhqToast_('Busy, try Highlights settings again in a moment.')` (no em dashes), then returns.
   - Always releases lock in `finally`.
   - Reads `hl = ss.getSheetByName(VHQ_HL_TAB)`; if missing, logs `Highlights: tab Highlights missing` and returns.
   - Reads `last = hl.getLastRow()`; if `last < 1`, returns.
   - Reads Column H keys once: `hl.getRange(1, VHQ_HL_KEY_COL, last, 1).getValues()`.
   - Locates each section's 1-based start row (`starts[i]`) and `endSentinelRow` (`VHQ_HL_END_KEY`, matched case-insensitively with `trim()`). Logs `Highlights: key <key> (<i+1> of 7) missing, that section skipped` when absent.
   - Computes each present section's initial span `[start, end]`:
     - `end` = `(minimum row among all present section starts > start and endSentinelRow > start) - 1`, else `last`.
     - `count = Math.max(end, start) - start + 1`.
   - For each present section, reads its named range `nr = ss.getRangeByName(sec.range)`:
     - If `!nr`, logs `Home: named range <i+1> of 7 missing`, marks `hasRange = false`, `order = 99`, and **never** calls `hideRows`/`showRows` on it (preserving its existing visibility).
     - Otherwise reads `[showVal, orderVal]` in **one** call: `nr.getSheet().getRange(nr.getRow(), nr.getColumn(), 1, 2).getValues()[0]` (never uses `.offset()`). Sets `hasRange = true`, `show = showVal !== false`, `order = vhqParseOrder_(orderVal)`.
   - Computes current order (present sections sorted by `start` ascending) and target order (present sections sorted by `order` ascending, tie-breaking by canonical `VHQ_HL_SECTIONS` index `i`).
   - Computes `needsReorder`: `true` iff any index `k` has `current[k].index !== target[k].index`.
   - If `needsReorder`:
     - Determines `topRow = current[0].start` and `totalHeight = sum(count)` across present sections.
     - Calls `hl.showRows(topRow, totalHeight)` before moving so hidden rows never interfere with `moveRows` (note: any section with `!hasRange` must record whether we should avoid altering it; if `!hasRange` is present alongside a reorder, only `showRows` movable blocks or skip reordering when `hasRange` is false for a block — specifically, if every present section has `hasRange` or we record initial hidden rows via `isRowHiddenByUser` when available, restore `!hasRange` sections' hidden state after moving!).
     - Walks `target` in order with cursor `dest = topRow`, updating tracked `start` values in memory (no per-move Column H rescan):
       - For item `t`: if `t.start > dest`, call `hl.moveRows(hl.getRange(t.start, 1, t.count, 1), dest)`.
       - Update in-memory starts for every item `p` whose `p.start >= dest && p.start < t.start`: `p.start += t.count`.
       - Set `t.start = dest`, then `dest += t.count`.
   - Visibility pass (runs whether reordered or not):
     - For each present section with `hasRange === true`: if `show === false`, call `hl.hideRows(sec.start, sec.count)`; else call `hl.showRows(sec.start, sec.count)`.
     - For any present section with `hasRange === false`: if `needsReorder` called `showRows` on its rows, restore its recorded pre-move hidden state; if `!needsReorder`, do not touch its visibility at all.
   - Outer `try/catch`: logs `Highlights: could not apply (<err.name>)`, never logs cell values.

### Coder Constraints for Task 1
- **Do NOT touch `appsscript.json`** (existing scope-guard test in `tests/code.test.mjs` enforces unchanged scopes).
- **Do NOT use `.offset()`** on ranges (not implemented in `tests/fakeSheets.mjs`); use `nr.getSheet().getRange(nr.getRow(), nr.getColumn(), 1, 2)`.
- **No cell values in any `console.log` or toast message.** Log only tab name, key name, index, or error class name.
- **No em dashes** in code comments, strings, or toasts.
- **No model names** in code, tests, or commit messages.

---

## Task 2: Apps Script Unit Tests (`~/Backups/volunteer-hq/script/tests/highlights.test.mjs`)

Extend `HLSheet` in `highlights.test.mjs` with accurate Google Sheets `moveRows(rangeSpec, destIndex)` + `isRowHiddenByUser(row)` + `moveCalls` counter:
- `moveRows(rangeSpec, destIndex)` must accurately splice `[r..r+nr-1]` from `this.data` and update `this.hidden` row indices (including shifting rows between `destIndex` and `r` down by `nr` on upward moves), matching real Google Sheets semantics.
- Update fixture constants to all 7 sections (`KEYS`, `NAMES`, `HEADINGS`) plus the `highlights_end` sentinel row at the bottom (and keep explicit tests for missing `highlights_end` fallback!).
- Required test coverage:
  1. Each of the 7 `Show` checkboxes hides and shows its exact span (including the sparse/empty bottom `sheetsout` section bounded by `highlights_end`).
  2. Reordering tests: bottom-to-top (`sheetsout` Order `1`), adjacent swap (`Order` 2 and 3 swapped), full reverse (`7..1`), and no-op idempotency (`moveCalls === 0` when `Order` already matches `1..7`).
  3. Negative/malformed `Order` inputs: `""`, `"   "`, `null`, `0`, `-3`, `"abc"`, `true`, `false`, `new Date(2026, 0, 2)` (must fall back to `99`), duplicates (`1, 1, 2` -> stable tie-break by canonical index), floats (`1.5`), out-of-range (`999`).
  4. Multi-cell edit/paste across `C10:C16` and `B10:C16` fires `vhqApplyHighlights_` cleanly.
  5. Combined `Order` + `Show = FALSE`: a hidden empty bottom section (`sheetsout`) moved to top carries all allocated blank rows + spacer and stays hidden at the new rows; ticking `Show = TRUE` reveals all of its rows at the top.
  6. Missing `highlights_end` falls back to `getLastRow()` without throwing.
  7. Missing section key logs `key <k> (<i> of 7) missing` (zero cell values logged) and skips safely.
  8. Missing `VHQ_HL_*` named range does not alter that section's hidden state (both with and without reorder).
  9. Lock contention (`tryLock` returns `false`): skips safely, toasts without em dash, logs no cell values, `moveCalls === 0`, `hideCalls === 0`.
  10. L-80 retitled Column A headings still reorder and hide cleanly by Column H keys.
  11. `Refresh Highlights` restores both order and hidden state after manual unhiding.

---

## Task 3: Workbook Apply & Verify Script (`~/Backups/volunteer-hq/tools/apply_highlights_redesign.py`)

Create a clean, idempotent Python 3 script (invocable via `/Users/dom/.local/bin/uvx --quiet --with google-api-python-client --with google-auth python ~/Backups/volunteer-hq/tools/apply_highlights_redesign.py`) with CLI flags:
- `--sheet-id <id>` (required; never hardcode live as a silent default without requiring explicit `--sheet-id`)
- `--creds <path>` (defaults to `~/.config/gsheets/service-account.json`, also supports OAuth `~/.config/gsheets/token.json` when `--oauth` is passed)
- `--dry-run` (prints planned operations and validates every formula string locally without writing)
- `--verify-only` (reads live evaluated values from `Highlights`, `Home`, `Problems`, and `Developer Decoded` and asserts zero `#REF!`/`#ERROR!`/`#VALUE!`/`#NAME?`/`#N/A`/`#DIV/0!` errors, exact named range targets, `C224:C231` unprotected, `highlights_end` present, and `Developer Decoded` R163 updated)
- `--apply` (executes the structured update)

### Exact Operations in `--apply`

1. **`Home` Settings update (`Show on Highlights`):**
   - Locate `Show on Highlights` header row dynamically by reading `Home!A215:A245` (expect row 224).
   - Check if `VHQ_HL_Snapshot` already exists (idempotency guard: if already 7 rows, skip `insertDimension` and update in place!).
   - If still 5 rows (`225:229`): insert 2 rows at `startIndex = headerRow + 1` (row 226) with `inheritFromBefore = True` so `Home` `Behind section 1` shifts cleanly and `Home!A6` auto-updates.
   - Write `A<hdr>:C<hdr+7>`:
     - Header: `["Show on Highlights", "Show", "Order"]`
     - Rows 1..7:
       - `["Signatures", True, 1]`
       - `["Campaign snapshot", True, 2]`
       - `["Ward & date coverage", True, 3]`
       - `["Who's scheduled (14 days)", True, 4]`
       - `["Open priority spots", True, 5]`
       - `["Volunteers available to call", True, 6]`
       - `["Petition sheets out", False, 7]`
     - Helper row (`hdr+8`): `Untick Show to hide a section on Highlights. Type 1 to 7 in Order to rearrange sections.`
   - Set checkboxes on `B<hdr+1>:B<hdr+7>` and whole-number validation `1..7` (`NUMBER_BETWEEN`, `strict: false` or `true` with clear help text `"Enter a number from 1 to 7"`) on `C<hdr+1>:C<hdr+7>`.
   - Style `C<hdr>:C<hdr+7>` to match Settings (clear stray dark-blue fill on `C224`; header matches `A224:B224`; white/yellow editable input cells matching Settings).
   - Update/create all 7 named ranges pointing at `Home!B<hdr+1>`..`B<hdr+7>`: `VHQ_HL_Signatures`, `VHQ_HL_Snapshot`, `VHQ_HL_Coverage`, `VHQ_HL_Scheduled`, `VHQ_HL_OpenSpots`, `VHQ_HL_Volunteers`, `VHQ_HL_Sheets`.
   - Update `Home` protection (`616395599`) `unprotectedRanges` to include `C<hdr>:C<hdr+7>` (preserving every existing unprotected range!).

2. **`Highlights` tab rebuild (rows 1 to 111, trim trailing rows > 111):**
   - Unmerge existing merges, clear existing values/formats/CFs on `Highlights`, and resize grid cleanly to 111 rows × 8 columns (`A:H`).
   - Column widths (`A:H`): `A=175`, `B=130`, `C=260` (Location), `D=180` (Volunteer / Ward / For shift), `E=175` (Phone / Spots / Usual days), `F=165` (Status / Goal), `G=180` (Where), `H=135` (Filled % / Phone).
   - Pin rows 1..2 (`frozenRowCount: 2` or 0? Keep `frozenRowCount: 0` or `2`: keep `0` to match current `Highlights` so scrolling works nicely on smaller laptops, with R1 `Highlights` bold 18pt and R2 `"View-only campaign progress board. Change visible sections or order in Home Settings."` quiet 10pt).
   - Build all 7 sections at exact default rows (`R3:R8`, `R9:R12`, `R13:R24`, `R25:R43`, `R44:R63`, `R64:R92`, `R93:R110`) plus sentinel `R111` (`H111 = "highlights_end"`, white text on white fill):
     - **Every formula uses absolute external refs (`$`) or named ranges (`VHQ_Goal`, `VHQ_WeeklyGoal`) — ZERO relative cross-section refs.**
     - **Every section heading row merges `A:G` and stores its hidden key in Column H in text color matching the heading background fill (invisible visually, readable by `Code.js`).**
     - **Every single-row merge stays inside one row (`A1:H1` banner, `A2:H2` subtitle, `A:G` section headings, `B4:E4` sparkline, `snapshot` KPI pairs `A10:B10`..`G10:H10` and `A11:B11`..`G11:H11`, and overflow note rows `E23:H23`, `A42:F42`, `A62:E62`, `A91:E91`). Base sheet wrap is `OVERFLOW_CELL`. Zero multi-row merges.**
     - **All formulas satisfy every Phase 2 audit invariant:**
       - `Signatures`: sparkline uses `VHQ_Goal` (not `Home!$B$217`).
       - `Campaign snapshot`: 4 live KPI formulas (`Shifts scheduled`, `Open spots` + `X priority` label, `Active volunteers` + `X onboarded` label using `Status IN ("Onboarding call done", "Onboarded already, no Welcome email")`, `Petition sheets out` using `(Circulator<>"")*NOT(ISNUMBER(Collected on))*(Signatures verified="")` + `X delivered · Y requested` label).
       - `Ward & upcoming date coverage`: `By Ward` (`Ward 1`..`Ward 8` + `Other`, `Scheduled` across all active booked shifts, `Open` across offered places only, `TRIM(LOWER(...))` place join); `By Upcoming Date` (up to 8 dates in `[TODAY(), TODAY()+13]`, `TEXT(d, "ddd, mmm d")`, `Scheduled`, `Open`, `Filled %` guarded against `0/0`, overflow note on row +9 if >8 dates).
       - `Who's scheduled (next 14 days)`: `Date | Time | Location | Volunteer | Phone | Status`, chronological `Start` sort via `REGEXREPLACE`, `TRIM(LOWER(...))` phone lookup with `^1?\d{10}$` formatter, `SUM(keep)=0` guard, `ARRAY_CONSTRAIN(..., 15, 6)`, overflow note on row +17 when `>15`.
       - `Open priority spots (next 14 days)`: `When | Time | Location | Ward | Spots open`, all open spots at offered places sorted `★◆` -> `★` -> `◆` -> regular -> `Date` -> chronological `Start`, `SUM(keep)=0` guard, `ARRAY_CONSTRAIN(..., 16, 5)`, overflow note on row +18 when `>16`, zero `Needs buddy` or `Section 5`.
       - `Volunteers available to call`: `Name | Phone | Email | Preferred Wards | Usual Days`, filtered to active prospects (`Volunteer prospect <> "N"`, `Status <> "No"`), reachable (`Phone <> ""` OR `Email <> ""`), not booked in `[TODAY(), TODAY()+13]` (`TRIM(LOWER(...))`), sorted new/uncalled first -> has `Usual days` -> Name, clean phone formatter, `ARRAY_CONSTRAIN(..., 25, 5)`, overflow note on row +27 when `>25`.
       - `Petition sheets out`: `Circulator | Sheets | Dropped off | For shift | Due for pickup | Who collects | Where | Phone`, adapted from `Home!A125` with blank fallback (not `"No phone on People"` / `"No address on People"`), `ARRAY_CONSTRAIN(..., 15, 8)`, empty message `"No petition sheets currently out."`.
     - **Move-safe conditional formatting on `Highlights`:**
       - Within `unassigned` (`A46:E61`): highlight starred rows (`★`) in soft gold `#FFF6D6` + bold using `=LEFT(INDEX($A:$A, ROW()), 1)="★"` (uses `INDEX($A:$A, ROW())`, never hardcoded row offsets!).
       - Within `coverage` (`H15:H22`): subtle green tint when `Filled %` >= 50% using `=AND(ISNUMBER(INDEX($H:$H, ROW())), INDEX($H:$H, ROW())>=0.5)`.
   - Hide `sheetsout` (`R93:R110`) immediately after apply since its default `Show` is `FALSE`!

3. **`Developer Decoded` R163 update:**
   - Find row where Column A equals `Highlights` (expect row 163), update Column C to describe the visible view-only leadership progress board with its 7 sections controlled by `Show` and `Order` in `Home` Settings.

---

## Task 4: Repo Documentation Updates (`claude/highlights-redesign`)

- `docs/handbook.md`: update the `Highlights` / `Home` Settings note (around line 25) to mention the 7 sections, `Order` (`1–7`), and the pinned `highlights_end` sentinel key.
- `docs/decisions.md`: add a `2026-12-11` decision table recording:
  - Highlights redesigned as a 7-section leadership progress board (live self-contained formulas, no `Home` operational clutter).
  - `Show` + `Order` controls in `Home` Settings driven by simple `onEdit` `moveRows` + `highlights_end` sentinel.
  - Approved metric definitions (`Active volunteers` onboarded `Status`, `Open priority spots` showing all open spots priority-first, `coverage` reconciling all active booked shifts + `Other` ward row, `Petition sheets out` hidden by default, viewer phone/email visibility).
  - `Highlights` sheet protection switched to `warningOnly: true` for editor `onEdit` compatibility while Drive Viewer protects viewers.
- `docs/README.md`: add row for `superpowers/plans/2026-12-11-highlights-redesign.md` and update status of `superpowers/specs/2026-12-11-highlights-redesign-design.md`.

---

## Validation Checks & Instructions (Validator Playbook)

The Slice 1 implementer must run and report **exact commands, raw exit codes, and key outputs** for every check below:

1. **Apps Script full test suite:**
   ```bash
   cd ~/Backups/volunteer-hq/script && node --test tests/*.test.mjs
   ```
   - Must pass 100% (0 failed, 0 skipped), including all new tests in `tests/highlights.test.mjs` and the unchanged-scopes test in `tests/code.test.mjs`.
2. **Apply script syntax & dry-run self-check:**
   ```bash
   python3 -m py_compile ~/Backups/volunteer-hq/tools/apply_highlights_redesign.py
   /Users/dom/.local/bin/uvx --quiet --with google-api-python-client --with google-auth python ~/Backups/volunteer-hq/tools/apply_highlights_redesign.py --sheet-id DRY_RUN_MODEL --dry-run
   ```
   - Must print all 7 sections, exact row ranges (`R3:R111`), verify balanced parentheses in every generated Google Sheets formula, assert zero relative cross-section refs, assert zero hardcoded `Home!B217` (uses `VHQ_Goal`), assert zero em dashes, and exit `0` without making any write API call.
3. **Repo test, docs, typecheck, and build suite (`51 Volunteer HQ` worktree):**
   ```bash
   npm test
   npm run check
   npm run build
   python3 scripts/docs_check.py
   ```
   - All four must exit `0` with `0` findings.
4. **Hygiene & privacy checks:**
   - `git diff` in both `~/Backups/volunteer-hq/script` and `51 Volunteer HQ` contains zero real volunteer names/phones/emails, zero model identifiers, zero em dashes in UI/script copy, and zero edits to `appsscript.json` or live spreadsheets.
5. **Required Validation Report Format (posted on Swarm board):**
   - Commits created (in `~/Backups/volunteer-hq/script` and `51 Volunteer HQ` branch `claude/highlights-redesign`; do NOT push or merge).
   - Commands run with raw exit codes and summary lines.
   - Check-by-check Pass/Fail table covering all 11 `highlights.test.mjs` scenarios, dry-run formula audit, and repo checks.
