# People Column J Ward Chips Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `People` column J (**Preferred areas to volunteer**) a `Ward 1` to `Ward 8` multi-select chip dropdown, normalize Onboarding Form ward answers to comma-separated chips in Apps Script, migrate the 22 legacy free-text rows (preserving originals in `Notes`), and update repo docs.

**Architecture:** Three small, self-contained parts: (1) pure formatting change and Node unit tests in the bound Apps Script project's `SetupCopy.js`, pushed via `clasp`; (2) snapshotted live workbook migration and `ONE_OF_LIST` validation on `People!J2:J241` via Sheets API plus the Google Sheets UI toggle for Chip style and Allow multiple selections; (3) documentation updates and verification in this repository.

**Tech Stack:** Google Apps Script (`clasp` 3.4.1, Node `node:test`), Google Sheets API v4 (Python `google-api-python-client`), Vitest, SvelteKit (`npm test`, `npm run check`, `npm run build`).

**Spec:** `docs/superpowers/specs/2026-12-10-people-ward-chips-design.md`

## Global Constraints

- Real volunteer data never enters this repository (no rows, names, or cell values in code, specs, plans, tests, or commits).
- No AI or model identifier and no `Co-Authored-By` trailer in any commit, PR, or file.
- No em dashes in user-facing or repo copy.
- Take a full workbook snapshot before any live workbook edit.
- Verify no live email or `onEdit` trigger reacts to `People` column J or L writes before touching the workbook.

## Review Focus

- Colon-style form options (`"Ward 1: place, place., Ward 6: place."`) must output `"Ward 1, Ward 6"` (comma-space), never `"Ward 1; Ward 6"`, so Sheets renders chips.
- Out-of-order or duplicate ward answers (`"Ward 4, Ward 2, Ward 4"`) must normalize to deduplicated canonical ward order (`"Ward 2, Ward 4"`), matching `Usual days` and `Usual times`.
- Lowercase or extra-whitespace ward text (`"ward 3,  Ward  1"`) must normalize to `"Ward 1, Ward 3"`.
- A `scSame_` comparison against an already-normalized cell must treat re-ordered or identically-set wards cleanly without spurious rewrites.
- Appending original text to `People` column L (`Notes`) must preserve existing notes separated by a newline, never overwrite them, and must be idempotent if a note already starts with or contains that line.

---

### Task 1: Normalize Onboarding Form Ward Answers to Chip Format in Bound Apps Script

**Files:**
- Modify: bound script `SetupCopy.js` (`scAreaNames_` and ward chip constants)
- Modify: bound script tests `tests/wardHeader.test.mjs`, `tests/leaForm1207.test.mjs`, `tests/readAnswer.test.mjs`, `tests/run.test.mjs`

**Interfaces:**
- Produces: `SC_WARD_CHIPS = ['Ward 1', ..., 'Ward 8']`, `scAreaNames_(text)` returning comma-and-space separated canonical ward chips (`"Ward 1, Ward 6"`).

- [ ] **Step 1: Write failing tests for comma-separated ward chip normalization**
  Update `wardHeader.test.mjs`, `leaForm1207.test.mjs`, `readAnswer.test.mjs`, and `run.test.mjs` to assert:
  - Colon-style options (`'Ward 1: Mock Park, Mock Square., Ward 6: Mock Market.'`) produce `'Ward 1, Ward 6'` (not semicolon-separated).
  - Unsorted/duplicated options (`'Ward 4, Ward 2, Ward 4'` and `[WARD_A, WARD_B, WARD_C]`) normalize to canonical ward order (`'Ward 2, Ward 4'` and `'Ward 1, Ward 2, Ward 3'`).
  - Case/whitespace variations (`'ward 3,  Ward  1'`) normalize to `'Ward 1, Ward 3'`.
  - Blank input returns `''`.
- [ ] **Step 2: Run bound script tests to verify failure**
  Run: `node --test ~/Backups/volunteer-hq/script/tests/*.test.mjs`
  Expected: FAIL on the new comma-and-order assertions.
- [ ] **Step 3: Implement `SC_WARD_CHIPS` and update `scAreaNames_` in `SetupCopy.js`**
  Extract all `Ward [1-8]` tokens (case-insensitive), deduplicate in `SC_WARD_CHIPS` order, and join with `', '`. If no `Ward [1-8]` token is present, strip any `: ...` suffixes as before and join with `', '` (not `'; '`).
- [ ] **Step 4: Run bound script tests and verify all pass**
  Run: `node --test ~/Backups/volunteer-hq/script/tests/*.test.mjs`
  Expected: 0 failures.
- [ ] **Step 5: Commit in the bound script git repo and push live with `clasp push`**
  Verify live script parity before pushing, commit without AI co-author trailer, then run `clasp push`.

### Task 2: Snapshot and Migrate Live Workbook `People` Column J

**Files:**
- Live Google Sheets workbook: `People!J1:J241`, `People!L2:L241`, `Developer Decoded` row 155.

- [ ] **Step 1: Save full workbook snapshot**
  Run: `vhq-snapshot save before-people-ward-chips`
- [ ] **Step 2: Migrate the 22 legacy `People` J rows and append originals to `People` L (`Notes`)**
  Read live `People!J2:L46` before writing, verify each of the 22 rows matches the approved mapping, update `J` to the approved `Ward 1` to `Ward 8` chip string (or blank for rows 19 and 42), and append `Preferred areas note: <original>` to `L` (`Notes`, newline-separated if `L` is non-empty). Leave rows 4 and 46 untouched.
- [ ] **Step 3: Apply `ONE_OF_LIST` (`Ward 1` to `Ward 8`) validation and update notes**
  Apply `ONE_OF_LIST` (`Ward 1`..`Ward 8`, `showCustomUi: true`, `strict: false`) to `People!J2:J241`, update `People!J1` note to document multi-select ward chips, and update `Developer Decoded` row 155.
- [ ] **Step 4: Read back live `People!J1:J241`, `People!L2:L46`, and `Developer Decoded` row 155 to verify**
  Confirm: every non-empty `People!J` value consists solely of canonical `Ward 1`..`Ward 8` chips joined by `", "`; all 22 rows have their original text preserved in `Notes`; `J2:J241` has the `ONE_OF_LIST` validation with `strict: false`; no test rows exist.
- [ ] **Step 5: Google Sheets UI step for Chip style and Allow multiple selections**
  Note clearly for the owner (or perform in Sheets UI) the one-time toggle: select `People` column J (`J2:J241`), open **Data > Data validation**, open **Advanced options**, set Display style to **Chip**, and tick **Allow multiple selections**.

### Task 3: Update Repository Docs and Verify Suite

**Files:**
- Modify: `docs/README.md`, `docs/decisions.md`, `docs/handbook.md`

- [ ] **Step 1: Update `docs/decisions.md` and `docs/handbook.md`**
  Add a 2026-12-10 decision row recording `People` J as a `Ward 1` to `Ward 8` multi-select chip dropdown (`strict: false`), the `SetupCopy.js` comma-space normalization, and the legacy row conversion to `Notes`. Update the `People` bullet in `docs/handbook.md`.
- [ ] **Step 2: Run full repository verification**
  Run: `npm test`, `npm run check`, `npm run build`
  Expected: all tests (including `scripts/docs_check.py`), type check, and production build pass with 0 errors.
- [ ] **Step 3: Commit docs on the working branch**
  Commit with no AI/model identifier and no `Co-Authored-By` trailer.
