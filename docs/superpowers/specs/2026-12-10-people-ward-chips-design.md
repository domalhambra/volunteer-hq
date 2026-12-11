# People Column J Ward Chips Design

**Date:** 2026-12-10
**Status:** Approved

## Intent

Make `People` column J (**Preferred areas to volunteer**) a multi-select chip dropdown for DC's eight wards (`Ward 1` through `Ward 8`), and have the workbook's Onboarding Form copy script write ward answers in chip format so every volunteer's preferred wards pair reliably with `Places` column D (**Area**, already a `Ward 1` to `Ward 8` dropdown) and with `wardsIn` / `wardOf` (`src/lib/schedule/wards.ts`).

## Goals and Non-Goals

- **Goals:**
  - `People` column J (`J2:J241`) holds a `ONE_OF_LIST` validation for `Ward 1` through `Ward 8` with `showCustomUi: true` and `strict: false` (show a warning, matching `Usual days` and `Usual times`), with Chip display style and Allow multiple selections turned on in Google Sheets.
  - The Onboarding Form copy script normalizes any ward answer (plain comma lists, semicolon lists, colon-suffixed options like `"Ward 1: place., Ward 6: place."`, or unsorted selections) to canonical `Ward 1` to `Ward 8` tokens in ward order, deduplicated, joined by `", "` so Google Sheets renders them as chips.
  - Existing legacy free-text cells in `People` column J (22 rows) are converted to `Ward 1` to `Ward 8` chips, with each row's original text appended to `People` column L (`Notes`) prefixed with `Preferred areas note: `. Rows that already hold clean ward values stay untouched.
- **Non-Goals:**
  - Changing `Places` column D (already `Ward 1` to `Ward 8`).
  - Changing the web app's ward-matching logic (`src/lib/schedule/wards.ts` and `src/lib/schedule/fit.ts` already read comma-separated `Ward 1` to `Ward 8`).

## Constraints

- Neither the Google Sheets API nor Apps Script `DataValidationBuilder` can toggle **Chip** display style or **Allow multiple selections**. Those two settings are turned on once in Google Sheets (**Data > Data validation > Advanced options**) after applying the `ONE_OF_LIST` rule via API.
- `strict: false` is required so a future unrecognized option on the Onboarding Form shows a warning instead of making Apps Script `setValue()` throw and abort the copy.
- Take a full workbook snapshot before any live edit. Real volunteer rows never enter this repository.

## Approaches

1. **Normalize form output to `", "` chips + convert legacy rows + `strict: false` list validation (chosen):** Matches `People` H (`Usual days`) and I (`Usual times`). Every Onboarding Form answer renders as chips, legacy preferences are preserved in `Notes` while immediately unlocking ward pairing, and `strict: false` keeps form copy resilient.
2. **Keep `strict: false` without converting the 22 legacy rows (rejected):** Leaves older volunteers showing validation warning triangles and falling back to quadrant matching instead of pairing on wards.
3. **Use `strict: true` validation (rejected):** Would cause Apps Script `setValue()` to throw if the form ever adds an unexpected option before the script is updated.

## Decisions Made

- **Separator and order:** Canonical `Ward 1` through `Ward 8` tokens, deduplicated in ward order (`Ward 1` to `Ward 8`), joined by `", "`. If a form answer contains no `Ward [1-8]` token at all, non-ward colon-stripped names join by `", "` (never `"; "`).
- **Legacy migration:** Convert the 22 free-text rows in `People` J to Ward chips (broad "anywhere" rows to all 8 wards, broad NW rows to `Ward 1, Ward 2, Ward 3, Ward 4`, rows with no identifiable ward cleared to blank so they fall back to quadrant), appending `Preferred areas note: <original>` to `People` L (`Notes`).
- **Documentation:** Update `People!J1` note, `Developer Decoded` row 155, `docs/decisions.md`, and `docs/handbook.md`.
