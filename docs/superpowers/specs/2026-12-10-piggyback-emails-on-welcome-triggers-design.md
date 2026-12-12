# Running shift emails through the Welcome triggers (zero new permissions)

Date: 2026-12-10. Status: built and live (clasp version 21, bound script `bd54d82`). Extends `2026-12-07-welcome-email-script-design.md` and `2026-12-09-workbook-email-sender-design.md`. Note (2026-12-11): `Copy lost-link email for this person` and `script.container.ui` were removed on 2026-12-11 (`../../decisions.md`).

## Goal

Automate the shift emails (`booked`, `booked-scheduled`, `reminder`, `report`), the confirmation move, and the optional address check under Dennis's existing Dec 8 Google Apps Script authorization (`dennis@jainfordc.com`) without asking Dennis to open Apps Script, run a new installer, or accept new OAuth permissions, while keeping the live Welcome email insulated from regressions.

## Why

- Dennis already authorized the bound Apps Script project on 2026-12-08 with every scope required for automated Gmail sending and drafting: `spreadsheets.currentonly`, `forms`, `script.scriptapp`, `script.send_mail`, `userinfo.email`, `gmail.compose`, `gmail.send`, and `mail.google.com/`.
- Dennis's two installable triggers (`runWelcome` every 5 minutes and `onEditWelcome` on spreadsheet edit) run as `dennis@jainfordc.com` and always execute the current saved script code.
- Adding a new scope to the live `appsscript.json` would force Dennis to re-authorize and could break background triggers until he does.
- Creating separate `runEmails` / `onEditEmails` triggers programmatically under Dennis's account would leave triggers that Dom cannot view or delete if a rollback is needed.

## Design

### 1. Piggyback execution in `apps-script/welcome/Main.js`
- `welcomeWithLock_(logPrefix, fn)` acquires `LockService.getScriptLock()` (`tryLock(20000)`), runs `fn()`, and releases the lock in `finally`.
- `runWelcome()` (the 5-minute timed trigger) acquires the script lock once, runs `welcomeRun_()` first in its own try/catch block (`welcomePass_()`, errors go to `welcomeFail_()`), and then runs `emailsRunLocked_(false)` in a second, independent try/catch block (`welcomeEmailsPass_(false)`, guarded with `typeof emailsRunLocked_ === 'function'`; errors go to `emailsFail_()` if present or `console.log` with `welcomeErrorKind_(err)`, never `welcomeFail_()`). When `welcome mode` is `Off` or `welcomeRun_()` throws, `emailsRunLocked_(false)` still runs.
- `onEditWelcome(e)` inspects `name = e && e.range && e.range.getSheet() && e.range.getSheet().getName()`:
  - `People`: acquires the script lock and runs `welcomePass_()` only (never scans `Shifts` or `Sheet log`).
  - `Shifts` or `Sheet log` (checked via `typeof emailsRunLocked_ === 'function' && typeof EMAILS_TABS !== 'undefined' && (name === EMAILS_TABS.shifts || name === EMAILS_TABS.sheetLog)` before acquiring the lock): acquires the script lock and runs `welcomeEmailsPass_(true)` only (`fromEdit = true`, skipping `emailsAddressRun_()` so `Maps.newGeocoder` cannot starve `ScriptLock` during edits).
  - Any other tab (or missing `e` / `e.range`, or standalone `apps-script/welcome/Main.js` without `apps-script/emails/Main.js`): returns immediately without acquiring the lock.

### 2. Lock-free runner with auto-baseline in `apps-script/emails/Main.js`
- `emailsBaseline_()` (assumes caller holds the script lock):
  - Checks Script Property `emailsBaselineDone`. If already set, logs and returns `false`.
  - Otherwise runs `emailsApplyConfirmMoves_(SpreadsheetApp.getActiveSpreadsheet())` and `emailsRun_(true)`.
  - `emailsRun_(baseline)` flushes marked writes (`if (counts.marked) SpreadsheetApp.flush();`) before returning, and enforces the workbook vs. script timezone match unconditionally (including baseline and `Off` runs).
  - Structural errors thrown by `emailsRun_(true)` are created with `emailsSafeError_(words)` (tagging `err.emailsSafeMessage = words`) so callers can distinguish trusted structural messages from unexpected runtime exceptions.
  - Only after `emailsRun_(true)` succeeds and flushes does `emailsBaseline_()` write `emailsBaselineDone = emailsNow_().date` and return `true`.
- `emailsRunLocked_(fromEdit)` (assumes caller holds the script lock):
  - Calls `emailsBaseline_()` inside a try/catch block.
    - If it returned `true` (baseline just ran on this tick): returns immediately (skips `emailsRun_(false)` and `emailsAddressRun_()` on the baseline tick).
    - If it threw: leaves `emailsBaselineDone` unset, calls `emailsFail_(err && err.emailsSafeMessage ? err.emailsSafeMessage : 'The run stopped on an error: ' + emailsErrorKind_(err) + '.')`, and returns immediately (`emailsRun_(false)` is never reached).
  - If `emailsBaselineDone` was already set: runs `emailsApplyConfirmMoves_(ss)` and `emailsRun_(false)` inside a try/catch block (errors go to `emailsFail_()`), then runs `emailsAddressRun_()` only when `!fromEdit`. `emailsAddressWrite_()` calls `SpreadsheetApp.flush()` after rewriting the hidden tab.
- `runEmails()` (acquires script lock, calls `emailsRunLocked_(false)`), `onEditEmails(e)` (on `Shifts` / `Sheet log`, acquires script lock, calls `emailsRunLocked_(true)`), and `installEmailTriggers()` (calls `emailsBaseline_()` inside its lock, still throwing `/Emails sent/` before modifying triggers) remain available as standalone entry points.

### 3. Live manifest and `Copy lost-link email for this person`
- The live bound script's `appsscript.json` stays untouched (no `script.container.ui` added), so Dennis's existing triggers require zero re-authorization.
- `Copy lost-link email for this person` (`emailsLostLinkSelected`, `HtmlService` modal) stays in `apps-script/emails/` per PR #95 (`docs/decisions.md`, 2026-12-10). All automated shift emails run without `script.container.ui`; only clicking the interactive `Copy lost-link email` menu item requires `script.container.ui` if used in a project whose manifest omits it.

## Invariants and Rollback

- **Welcome isolation:** `welcomeRun_()` always runs before `emailsRunLocked_()`. Any shift-email error is caught separately and reported through `emailsFail_()`, never `welcomeFail_()`, and never aborts Welcome.
- **No lock deadlock or edit-trigger lock starvation:** `runWelcome()` and `onEditWelcome()` call the lock-free `emailsRunLocked_()`, never `runEmails()`. Edit triggers never run `emailsAddressRun_()`.
- **Baseline before first real run, flushed before commit:** `emailsRun_(true)` flushes `Shifts` writes before `emailsBaselineDone` is saved. A failed baseline leaves `emailsBaselineDone` unset and never falls through to `emailsRun_(false)`.
- **Rollback caution:** `emailsBaselineDone` persists in Script Properties across a `clasp` rollback. If you roll back and later re-push, ensure all shift email modes (`booked mode`, `reminder mode`, `report mode`) are `Off` (or delete `emailsBaselineDone` in Script Properties) before re-pushing so shifts created during the gap are not emailed unexpectedly.
- **No PII in logs or failure emails:** Logs and failure notices record row numbers, counts, and safe error messages or error names only, never cell values or `err.message`.
