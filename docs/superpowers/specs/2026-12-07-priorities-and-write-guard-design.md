# Priorities moved in the workbook, and guarding sheet writes against a partial sort

## Background

Two organizer-workbook changes landed on Dec 7, 2026:

1. **Priorities moved.** The weekly `Priorities` tab was replaced in organizers' workbooks by two sources: a hidden `Priority data` tab (`Place`, `Date`) marking single-day starred spots (★), and a new trailing `Priority` tick-box column on `Places` (◆, making every open spot at that place a priority on every day). A ★ stops counting once its date has passed.
2. **Partial-sort write guard.** Sorting `Shifts` over columns A to M without column N left hidden row IDs beside different shifts. Every workbook write found by hidden ID must check the target row's identity cells before writing, keep blocked changes owed without dropping them or giving up, and report only the tab, row number, and error kind on Problems.

---

## Part 1. Priorities moved in the workbook

### Data sources and expiry

- **`Priority data` tab** (`PRIORITY_DATA` in `src/lib/workbook/shape.ts`, reader `src/lib/workbook/tabs/priorityData.ts`):
  - Header row 1 with columns `Place` and `Date`, found by header name (`norm`, case- and whitespace-insensitive), never by position.
  - Missing tab or missing `Place` / `Date` header is not an error: it produces an empty list and zero problems.
  - Stored per group in `priority_star` (`src/lib/server/db/schema.ts`, migration `drizzle/0034_nappy_sunfire.sql`) with `place`, `place_key`, `date`, and `row_number`, replaced whole inside the `applyRead` transaction (`src/lib/server/mirror/store.ts`) and cleared in `src/lib/server/mirror/stop.ts`.
  - Past dates are kept in storage and ignored at read/query time when `date < today`, so midnight rollover expires a ★ without waiting for another workbook read.
- **`Places.Priority` column** (`PRIORITY_HEADER = 'Priority'` in `src/lib/workbook/shape.ts`, parsed in `src/lib/workbook/tabs/places.ts`):
  - Located as an optional column on `Places`. Missing column defaults every place and event to `priority = false`.
  - Stored on `place.priority` and `event.priority` (`boolean`, default `false`).
- **Weekly `Priorities` tab**:
  - `tabsToRead` skips `priorities` if the `Priorities` tab is absent from the workbook, while existing tests that pass `Priorities` still parse cleanly.
  - Ranking and priority marking across the app no longer read `schema.priority` or `weekRow`.

### Ranking and symbols

One shared pure module (`src/lib/schedule/priorities.ts`) loaded through `src/lib/server/app/priorities.ts` computes priority status and sort order for every spot `(placeName, date)`:

- `priorityOfSpot(source, placeName, date)` returns `'star'` (`★`) when `date >= today` and `(norm(placeName), date)` is in `Priority data`, else `'place'` (`◆`) when `norm(placeName)` has `Priority = TRUE` on `Places`, else `null`.
- `priorityRank`: `'star'` (0) before `'place'` (1) before `null` (2).
- `comparePrioritySpots`: `priorityRank` -> earliest `date` -> earliest `start`.
- `prioritySymbol` / `priorityPrefix`: renders `★` for `'star'`, `◆` for `'place'`, matching the workbook.

Callers updated to use this single rule:
- **Week view** (`src/lib/server/app/week.ts`, `src/routes/(app)/week/+page.svelte`)
- **Open spots board & Who to call** (`src/lib/schedule/fit.ts`, `src/lib/server/app/callList.ts`, `src/routes/(app)/schedule/open/+page.svelte`, `src/routes/(app)/people/call/+page.svelte`, and Today counts via `src/lib/server/app/today.ts`)
- **Pipeline** (`src/lib/server/app/pipeline.ts`, `src/routes/(app)/pipeline/+page.svelte`)
- **Organizer & volunteer open-spot finders** (`src/lib/server/app/refill.ts`, `src/routes/(app)/book/+page.server.ts`, `src/routes/(app)/book/+page.svelte`, `src/routes/(app)/people/[key]/+page.svelte`, `src/lib/server/app/volunteer.ts`, `src/lib/components/OpenSpots.svelte`, `src/routes/(public)/free/[slug]/+page.server.ts`, `src/routes/(public)/free/[slug]/+page.svelte`)

---

## Part 2. Guard writes against a partial sort

### Identity columns per writable tab

Every tab written by hidden ID is listed in `IDENTITY` (`src/lib/server/sync/outbox.ts`):

| Tab | Identity columns checked before write | When written / changed in-flight |
|---|---|---|
| `Shifts` | `Date`, `Location`, `Volunteer` (plus optional `Start` when present) | Fills check pre-change `Volunteer: ''`; clears/status edits check pre-change `Volunteer` via `knownCells`. Untried coalescing (`replaceUntried`) preserves the earlier `expect` values so a pending booking fill still compares against `''`, not the newly queued volunteer name. |
| `People` | `Name` | Links (`src/lib/server/sync/personLinks.ts`) and buddy requests (`src/lib/server/app/buddy.ts`) always check `Name` against the mirror's `Name` for that row ID. |
| `Sheet log` | `Circulator` | Claims check pre-change `Circulator: ''` alongside claim guards; updates on linked stacks check pre-change `Circulator` (plus handoff cells in `src/lib/server/sync/sheetLog.ts`). |

No other tabs are written by hidden ID.

### Comparison and single-read reuse

- `writeRow` (`src/lib/server/sync/sheets.ts`) already reads headers, finds the ID column once, and batches `[...want, ...expected]` into one `values:batchGet` (`valueRenderOption=FORMULA`). No extra per-row API call is added.
- `sameIdentity` handles blank-vs-blank (`null`, `undefined`, `''`, whitespace-only), case and repeated internal whitespace (`norm`), numeric equality, and symmetric date equality between Google Sheets serial numbers and `YYYY-MM-DD` strings.

### Mismatch handling and Problems reporting

- On identity mismatch, `writeRow` skips the write and returns `{ ok: false, why: 'changed', row: rowNumber }`.
- `drainWrites` in `src/lib/server/sync/outbox.ts` stores `held_at = now`, `last_error = 'changed'`, and `row_number` (`sheet_write.row_number`, migration `drizzle/0035_short_bromley.sql`) without incrementing `tries` or setting `given_up_at`. The queued write stays owed in `sheet_write` until handled (`dismissWrite` or manual resolution), never dropped and never counted as given up.
- Logs (`console.error`) record only group id, write id, tab name, row number, and error kind. Zero cell values appear in logs or on Problems.
- Problems (`writeProblems` and `src/routes/home/problems/`) surfaces `tab`, `row` number, and kind wording (`Row moved: ID beside a different shift` / `different person` / `different stack`), without exposing typed cell values.

---

## Approaches

### Part 1: Priority storage & ranking source

1. **Dedicated `priority_star` table + `priority` booleans on `place` and `event` (chosen).**
   - Replacing `priority_star` whole on each good read mirrors how `home_setting` / `email_template` work and lets expired stars stay queryable or filter dynamically against `today`.
   - Alternative considered: filtering past stars at read time or computing `Priority data` dynamically from `import_row`. Filtering at read time would keep stale stars active after midnight if reads fail or pause; parsing `import_row` per request duplicates sheet logic and couples screens to raw cells.

2. **Tolerating optional `Priorities` tab vs hard-failing `locate`.**
   - Skipping `priorities` in `tabsToRead` when absent (chosen) lets newer workbooks remove the retired tab without breaking reads, while preserving parser test coverage for historical fixtures.

### Part 2: In-flight identity expectation and mismatch state

1. **Populating `IDENTITY` in `queueWrite` and `replaceUntried` + preserving pre-change `expect` + storing `row_number` on held writes (chosen).**
   - Centralizing `IDENTITY` across `Shifts`, `People`, and `Sheet log` ensures callers like `personLinks.ts` and `buddy.ts` get identity checks automatically without each call site reconstructing row identity. Preserving `old.expect` on untouched identity columns in `replaceUntried` guarantees in-flight coalesced updates compare against the workbook's pre-change state.
   - Alternative considered: retrying mismatched writes on normal exponential backoff (`tries` -> `given_up_at`). That would hit `MAX_TRIES` and count a sorted sheet as "given up" after 5 tries, violating the requirement not to count partial sorts as given up. Keeping `held_at` with `tries = 0` and `given_up_at = null` keeps the change owed on the outbox and surfaces the exact row on Problems without uselessly polling Google until resolved.

---

## Open for Dom

1. **`setPriorities` / `/week/priorities` / `schema.priority` in `src/lib/server/app/week.ts`.**
   - `setPriorities` and `/week/priorities` currently write only to `schema.priority` in Postgres (for moved-mode groups), never to Google Sheets. Because `/week`, Open spots, Who to call, and Pipeline now rank and display priorities exclusively from `priority_star` (★) and `place.priority` / `event.priority` (◆), edits made via `/week/priorities` no longer affect ranking or tiles (except keeping `row?.notes` readable).
   - **Recommendation:** In a follow-up cleanup, retire `/week/priorities`, `setPriorities`, `weekRow`, and `schema.priority` once moved-mode organizers are ready, and instead allow toggling `place.priority` (◆) directly on Places and adding/removing single-date stars (★) on Week/Places if moved-mode groups need in-app priority editing.
2. **Excel export (`src/lib/server/app/exportBook.ts`).**
   - `exportBook.ts` still exports the `Priorities` sheet from `schema.priority` (`tests/routes/app.test.ts` checks worksheet names). Decide whether a follow-up should add `Priority` to exported `Places` and switch `Priorities` export to `Priority data`.
3. **Volunteer-facing badges for priority spots.**
   - Ranking uses `comparePrioritySpots` on volunteer finders (`/free/[slug]`, `OpenSpots.svelte`), while `★` and `◆` symbols are shown on organizer screens (`/week`, `/schedule/open`, `/people/call`, `/pipeline`, `/book`, `/people/[key]`). Confirm whether volunteers should keep seeing plain place names or also see any priority cue.

---

## Part 3. Retiring the four old workbook tabs (follow-up)

Organizers are deleting four legacy tabs from the live workbook: the old weekly `Priorities` tab and three empty sign-up tabs (`Signups`, `Phone & text signups`, and `Form responses (raw)` from forms closed on Dec 4). To keep reads and syncs running whether those tabs are still present or already deleted:

- **Weekly `Priorities` tab (supersedes Part 1's skip-when-absent note):**
  - Removed `priorities` from `TABS` and the `hasPriorities` skip logic in `src/lib/workbook/shape.ts`, removed its parse/fold from `src/lib/workbook/read.ts` (and the `too-many-places` problem kind from `src/lib/workbook/tabs/common.ts` and `src/lib/words.ts`), and removed its legacy parser.
  - `schema.priority`, `/week/priorities`, `setPriorities` (`src/lib/server/app/week.ts`), and `exportBook.ts` stay as app-only / historical data for now. `applyRead` (`src/lib/server/mirror/store.ts`) no longer touches `schema.priority` in `mirrorBatches`, so a read never wipes app-set or existing `schema.priority` rows. Nothing in `src/lib/server/sync/` writes to `Priorities`.
- **Three sign-up tabs (`Signups`, `Phone & text signups`, `Form responses (raw)`):**
  - Dropped from `TABS` and `SIGNUP_TABS` in `src/lib/workbook/shape.ts`, removed `SIGNUP_TABS` special-casing from `src/lib/workbook/tabs/common.ts`, removed their reads and person-creation loop from `src/lib/workbook/read.ts`, and removed their legacy parser.
  - `applyRead` (`src/lib/server/mirror/store.ts`) no longer touches `schema.signup_answer` in `mirrorBatches`, so reads do not wipe moved-group or existing rows. `schema.signup_answer` and its readers/writers (`src/lib/server/app/updates.ts`, `src/lib/server/app/personEdit.ts` `HELD_SOURCES`, `src/lib/server/app/people.ts`, `src/lib/server/app/pipeline.ts`, `src/lib/server/app/volunteer.ts`, and `src/lib/server/devCrowd.ts`) stay intact for moved-group sign-ups and existing rows.
- **Fixtures and compatibility:**
  - `fetchWorkbook` (`src/lib/server/mirror/fetch.ts`), `locate`, and `readWorkbook` succeed both when none of the four tabs exist (`makeWorkbook()` in `tests/fixtures/workbook.ts`) and when all four still exist (`withRetiredTabs()` in `tests/fixtures/workbook.ts`), ignoring them in both places.
