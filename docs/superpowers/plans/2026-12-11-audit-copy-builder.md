# Volunteer HQ (audit): builder, recipient guard and safety check, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build everything needed to make the first Volunteer HQ (audit) copy safely: the recipient guard in both email scripts, a standalone builder script (build, checkSafety, checkDrift), the runbook and the empty audit table. Then make the first copy.

**Architecture:** Follow the existing pattern. Pure rules live in a Core file with no Google calls, so Vitest runs them in `node:vm`. The Google calls live in a Main file, which is tested against small fakes. The guard's rule goes in `apps-script/welcome/Core.js`, and the helper that reads the gate goes in `apps-script/welcome/Main.js`, which `apps-script/emails/Main.js` calls. The builder is a new standalone project, **apps-script/audit-builder/**, with four files: Core.js (cleaning and safety rules), Rows.js (made-up rows), Drift.js (structure snapshot and compare, reusable by the repair runbook), and Main.js (Drive, Sheets and Forms calls).

**Tech Stack:** Apps Script (V8, plain JS, one global scope per project, no import or export), Vitest with `node:vm`, clasp (run by this session, outside the repo).

**Spec:** `docs/superpowers/specs/2026-12-11-test-copy-design.md` (read sections 5, 6, 7 and 9 before any task).

## Global Constraints

- Never log a cell value. Logs carry tab names, column letters, row numbers, counts and error kinds only. This applies to the guard, build, checkSafety and checkDrift.
- No workbook ID, form ID, script ID, name or email address is ever written into the repo. Live's ID, Dom's Gmail, Dom's HEY address, the folder and the test service account are Script Properties on the builder project.
- Builder Script Property names: `liveSpreadsheetId`, `auditFolderId`, `auditSendAs` (Dom's Gmail), `auditRecipient` (Dom's HEY address), `auditServiceAccount`, `auditCopyId` (written by build).
- The workbook's Script Property for the guard is also named `liveSpreadsheetId`. The hidden tab is named exactly `Audit settings`: column A, header `Allowed recipient` in row 1, one address per row below it.
- The builder never writes to any spreadsheet whose ID equals `liveSpreadsheetId`, and never deletes a file.
- `apps-script/welcome/appsscript.json` and `apps-script/emails/appsscript.json` do not change: the guard adds no scope.
- Made-up data only: emails `@example.com` (one exception, `auditRecipient`), phones `202-555-01xx`, DC street addresses that are invented.
- No `.clasp.json` in the repo. This session pushes the builder from a copy under `~/Backups/volunteer-hq/`.
- Interface words follow the repo rules: no em dashes, no gendered pronouns.
- Every task ends with `npm test` passing. Tasks that touch `src/` also need `npm run check` (none here do).

## Review Focus

1. **A recipient cell with several addresses, mixed case or spaces** (`Dom@HEY.com `, `a@example.com, b@example.com`). Expected: compare trimmed and lowercased, and allow it only if every address in it is allowed. Test in Task 1.
2. **An `Audit settings` tab with only its header, or with a note typed in it** (`ask Dom`). Expected: no recipient is allowed and nothing goes out. Test in Task 1.
3. **`liveSpreadsheetId` set to blank or spaces on a copy.** Expected: treated as unset. A blank must never match a blank ID. Test in Task 1.
4. **A column filled by an ARRAYFORMULA in row 1 or row 2, whose cells below have no formula of their own.** Expected: the builder neither clears nor writes it, because a typed value would break the spill. Test in Task 4.
5. **Real data hiding inside text or numbers:** an email in the middle of a sentence, or a phone stored as the number 2025550123 instead of text. Expected: checkSafety finds substrings and number-typed phones. Test in Task 4.

---

## Who does what

- **Tasks 1 to 3** (guard): one worker on Gemini 4 Hydrogen, high, in order. They touch only the `apps-script/welcome` and `apps-script/emails` files and their tests.
- **Tasks 4 to 7** (builder): a second worker, running at the same time. Every file it touches is new.
- **Task 8** (docs): this session, after both workers are reviewed.
- **Tasks 9 to 11** (first copy): this session, with Chrome, clasp and secrets. Dom clicks Allow in Task 10.

---

### Task 1: The guard's rule

**Files:**
- Modify: `apps-script/welcome/Core.js` (append)
- Test: `tests/appsScript/welcome.test.ts` (new `describe('the recipient guard rule')`; add the new names to the `Core` type)

**Interfaces:**
- Produces: `AUDIT_SETTINGS_TAB = 'Audit settings'`, `LIVE_ID_KEY = 'liveSpreadsheetId'`, `readAllowedRecipients(grid: unknown[][]): string[]`, and `mailAllowed(gate: { spreadsheetId: string; liveId: string; allowed: string[] }, to: unknown): boolean`.

- [ ] **Step 1: Write the failing tests.** They cover:
  - **live:** `mailAllowed({spreadsheetId:'id-1', liveId:'id-1', allowed:[]}, 'a@example.com')` is `true`.
  - **copy, listed:** `{spreadsheetId:'id-2', liveId:'', allowed:['dom@hey.example']}` with `' Dom@HEY.example '` is `true`.
  - **copy, not listed:** `'a@example.com'` is `false`.
  - **copy, no tab:** `allowed: []` is `false` for any address.
  - **blank live ID:** `{spreadsheetId:'', liveId:'  ', allowed:[]}` is `false`.
  - **several addresses:** `'dom@hey.example, a@example.com'` with only the first listed is `false`.
  - **empty `to`:** `''` or `null` is `false`.
  - **`readAllowedRecipients`:** `[['Allowed recipient'],['  Dom@HEY.example '],['ask Dom'],[''],['x@example.com']]` gives `['dom@hey.example','x@example.com']`, `[['Allowed recipient']]` gives `[]`, and `[]` gives `[]`.
- [ ] **Step 2:** Run `npx vitest run tests/appsScript/welcome.test.ts`. Expected: the new tests fail with "is not a function".
- [ ] **Step 3: Implement the rule in `apps-script/welcome/Core.js`.** `readAllowedRecipients` reads column A from row 2 down, trims and lowercases each value, and keeps only email-shaped values (`/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/`). `mailAllowed` returns `true` when `liveId.trim()` is non-empty and equals `spreadsheetId`. Otherwise it splits `to` on `,` or `;`, and returns `true` only if every non-empty part, trimmed and lowercased, is in `allowed`. An empty `to` is `false`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** with the message `Welcome script: the recipient guard rule`.

### Task 2: The guard in the Welcome script

**Files:**
- Modify: `apps-script/welcome/Main.js`, in `welcomeRun_` (the send loop near the `GmailApp.sendEmail` call) and in `welcomeFail_`
- Test: `tests/appsScript/welcome.test.ts`, in `describe('Main.js')`

**Interfaces:**
- Consumes: Task 1.
- Produces: `welcomeMailGate_(): { spreadsheetId: string; liveId: string; allowed: string[] }`, which reads `ss.getId()`, the Script Property `LIVE_ID_KEY` (or `''`), and the `AUDIT_SETTINGS_TAB` values through `readAllowedRecipients` (or `[]` if the tab is missing). `apps-script/emails/Main.js` calls it in Task 3.

- [ ] **Step 1: Extend the fakes, then write the failing tests.**
  - Fakes: `ss.getId()` returns `opts.spreadsheetId ?? 'made-up-live-id'`. Add an optional `auditSettings` sheet. Pre-set `props.liveSpreadsheetId` to `opts.liveId ?? 'made-up-live-id'`, so every existing test still runs as "live".
  - Tests, each with one due People row in Send mode:
    - **live:** the email is sent and the chip is written (the existing behavior holds).
    - **copy with the address on `Audit settings`:** sent.
    - **copy without it:** `gmail` is empty, there's no write to the Email Status cell, and a log line contains `row 2` and `recipient not allowed on this copy` but not the address.
    - **copy with no `Audit settings` tab:** held.
    - **Draft mode on a copy without the address:** no draft.
    - **`welcomeFail_` on a copy where the running account isn't listed:** `mailed` is empty and `welcomeFailureMailedOn` is not set.
    - **`welcomeFail_` on a copy where it is listed:** mailed once.
- [ ] **Step 2:** Run `npx vitest run tests/appsScript/welcome.test.ts`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** In `welcomeRun_`, build the gate once, before the loop. Right before the `try` that sends, `if (!mailAllowed(gate, to))`: add 1 to `counts.held`, log `'Welcome email: row ' + rowNumber + ' held: recipient not allowed on this copy.'`, and `continue`. The summary log adds `counts.held + ' held'`. In `welcomeFail_`, after `me` is known, build the gate. If `!mailAllowed(gate, me)`, log `'Welcome email: the failure email was held: recipient not allowed on this copy.'` and return, without setting the property.
- [ ] **Step 4:** Run `npx vitest run tests/appsScript/` to check the whole folder. Expected: PASS.
- [ ] **Step 5: Commit** with the message `Welcome script: hold mail to recipients a copy does not allow`.

### Task 3: The guard in the shift-email script

**Files:**
- Modify: `apps-script/emails/Main.js` (the send loop before `emailsDeliver_`, and `emailsFail_`), and `apps-script/emails/Core.js` (`EMAILS_WHY_WORDS`)
- Test: `tests/appsScript/emails.test.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2. If `welcomeMailGate_` isn't defined, use the gate `{spreadsheetId:'', liveId:'', allowed:[]}`, which allows nothing (fail closed).
- Produces: a hold reason, `'not-allowed'`, whose words are `'recipient not allowed on this copy'`.

- [ ] **Step 1: Update the fakes, then write the failing tests.**
  - Fakes: every `load(..., withMain=true)` also loads `WELCOME_MAIN`. The fake `ss` gets `getId()`. Props start with `liveSpreadsheetId` equal to that ID, so existing tests keep passing.
  - Tests:
    - **copy, You're booked due, recipient not listed:** no Gmail call, no chip in Emails sent, and the hold log lists the Shifts row under `recipient not allowed on this copy`.
    - **copy, listed:** sent and chipped.
    - **live:** sent.
    - **`welcomeMailGate_` missing** (load EmailsMain without WelcomeMain): held.
    - **`emailsFail_` on a copy where the running account isn't listed:** nothing mailed, and `EMAILS_FAILURE_KEY` isn't set.
- [ ] **Step 2:** Run `npx vitest run tests/appsScript/emails.test.ts`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** Build the gate once per run. Before the quota check for a send step: `if (!mailAllowed(gate, s.mail.to)) { holdStep(s, 'not-allowed'); continue; }`. Add `'not-allowed'` to `EMAILS_WHY_WORDS`. Guard `emailsFail_` the same way `welcomeFail_` is guarded.
- [ ] **Step 4:** Run `npm test`. Expected: PASS, including the `words match the app` tests.
- [ ] **Step 5: Commit** with the message `Shift emails: hold mail to recipients a copy does not allow`.

### Task 4: Builder rules: what to clean, and the safety check

**Files:**
- Create: **apps-script/audit-builder/Core.js**
- Test: create **tests/appsScript/auditBuilder.test.ts**. Load the file with `node:vm`, as the welcome tests do.

**Interfaces:**
- Produces:
  - `AUDIT_CLEAN_TABS`: `['People','Shifts','Places','Availability','Sheet log','Onboarding form responses','Onboarding form log','Priority data','Home data']`
  - `AUDIT_KEEP_TABS`: `['Home','Highlights','Problems','Email templates','Audit settings']`
  - `AUDIT_FILL_TABS`: `['People','Shifts','Places','Availability','Sheet log']`
  - `tabPlan(names: string[]): { clean: string[]; keep: string[]; unknown: string[] }`
  - `computedColumns(formulaRows: string[][]): number[]`, where `formulaRows` is rows 1 and 2 of a tab, and the result is the 0-based columns that have any formula there
  - `cellsToClear(values: unknown[][], formulas: string[][], computed: number[]): { row: number; col: number }[]`, rows 1-based from row 2, skipping formula cells and computed columns
  - `findEmails(cell: unknown): string[]` and `findPhones(cell: unknown): string[]`, which return digits only and accept numbers
  - `phoneAllowed(digits: string): boolean`, true for `/^\d{3}55501\d\d$/`
  - `nameKey(text: unknown): string`, which trims, lowercases and collapses spaces
  - `safetyVerdict(input): { ok: boolean; counts: {...}; failures: { tab: string; row: number; kind: string }[] }`

  `input` is `{ tabs: Record<string, unknown[][]>, peopleNameColumn: number, emailColumns: Record<string, number[]>, recipient: string, sendAs: string, liveNameHashes: Set<string>, hash: (s: string) => string, sharedWith: string[], allowedSharers: string[], afterBuild: boolean }`.

  Places: `recipient` may appear only in People's email column (`emailColumns.People`) and anywhere on `Onboarding form responses`, `Onboarding form log` and `Audit settings`. `sendAs` may appear only on `Email templates` and `Audit settings`. Both addresses count as `allowed`; any other address not at `example.com` is `refused`.

  The failure kinds are `email-domain`, `recipient-place`, `recipient-count`, `send-as-place`, `phone`, `name-match` and `shared`. The counts are `cells`, `emails`, `allowed`, `refused`, `phones` and `nameMatches`.

- [ ] **Step 1: Write the failing tests.** Each rule gets its own test, with made-up grids:
  - **`tabPlan`:** `['People','Home','Settings 2']` puts `Settings 2` in `unknown`.
  - **`computedColumns`:** an ARRAYFORMULA in row 1 col C marks C, which is Review Focus 4.
  - **`cellsToClear`:** skips that column and any cell with its own formula.
  - **`findEmails`:** `'call x@Example.com today'` gives `['x@example.com']`.
  - **`findPhones`:** `2025550123` (a number) gives `['2025550123']`, and `'(202) 555-0199'` gives `['2025550199']`.
  - **`phoneAllowed`:** `'2025550123'` is true and `'2025551234'` is false.
  - **`safetyVerdict` cases:**
    - a clean made-up workbook is `ok`;
    - a real-looking domain on Places gives `email-domain` with the tab and row number;
    - the recipient on Shifts gives `recipient-place`;
    - the recipient twice on People with `afterBuild: true` gives `recipient-count`, but with `afterBuild: false` it passes;
    - `sendAs` outside `Email templates` and `Audit settings` gives `send-as-place`;
    - a name whose hash is in `liveNameHashes`, in any text cell on any tab, gives `name-match`;
    - `sharedWith` holding an address not in `allowedSharers` gives `shared`.
  - **No values leak:** `JSON.stringify(verdict)` never contains a cell value from the input.
- [ ] **Step 2:** Run `npx vitest run tests/appsScript/auditBuilder.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement these in Core.js.** Phone shape: a run of 10 digits, or 11 digits starting with 1, after removing spaces, dots, dashes and brackets. Only the last 10 digits are compared.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** with the message `Audit builder: cleaning and safety rules`.

### Task 5: Builder rules: made-up rows

**Files:**
- Create: **apps-script/audit-builder/Rows.js**
- Test: **tests/appsScript/auditBuilder.test.ts** (new describe block)

**Interfaces:**
- Produces: `madeUpRows(headers: Record<string, string[]>, opts: { today: number; recipient: string }): Record<string, unknown[][]>`.
  - `headers` holds each fill tab's row-1 headers. `today` is a spreadsheet serial date.
  - It fills cells by header text, so it follows whatever column order live has. Unknown headers, `ID`, `Web app link`, `Email Status` and `Emails sent` stay blank: the app and the scripts fill those.
  - Rows come out deterministic, with no random numbers, so the same build always produces the same rows.

- [ ] **Step 1: Write the failing tests.** Use headers from `tests/fixtures/workbook.ts` (`PEOPLE_HEADERS`, `SHIFTS_HEADERS`, `PLACES_HEADERS`, `SHEET_LOG_HEADERS`), and Availability's from `TABS.availability` in `src/lib/workbook/shape.ts`. Assert:
  - **Counts:** 40 People rows, 60 Shifts rows (dates between `today - 7` and `today + 21`), at least 10 Places rows, and 10 Sheet log rows.
  - **Emails:** every email is at `example.com`, except exactly one People row whose email is `opts.recipient`. That person appears on at least 3 Shifts rows.
  - **Phones:** every phone passes `phoneAllowed`.
  - **Edge cases:** two People rows share a name; one row has no email and no phone; one shift is full and one is over-full; one person is double-booked at overlapping times on one date.
  - **Cross-references:** every Shifts volunteer names a People row, and every Shifts Stack ID matches a Sheet log ID.
  - **Places:** Places has both types, ticked and unticked Send volunteers, a `Suggested` and a `Done` status, and a priority place.
  - **The app can read it:** `readWorkbook` from `src/lib/workbook/read.ts`, run on `makeWorkbook()` with these rows in place of the fill tabs' data, returns `ok: true`.
- [ ] **Step 2:** Run `npx vitest run tests/appsScript/auditBuilder.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `madeUpRows`.** Port the ideas in `tests/fixtures/crowd.ts`, with every value invented. Addresses are invented DC street addresses, plus one in Maryland and one that does not exist.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** with the message `Audit builder: made-up rows`.

### Task 6: Drift: structure snapshot and compare

**Files:**
- Create: **apps-script/audit-builder/Drift.js**
- Test: create **tests/appsScript/auditDrift.test.ts**

**Interfaces:**
- Produces:
  - `flattenStructure(s: Structure): Record<string, string>`
  - `compareStructure(live: Structure, copy: Structure, ignore: string[]): { liveOnly: string[]; copyOnly: string[] }`
  - `DRIFT_EXPECTED = ['tab Audit settings', 'form title']`, the differences every audit copy is built to have
  - `driftReport(result): string`, a report with keys only

  `Structure` is `{ tabs: { name, index, hidden, headers: string[], formulas: Record<string,string> /* A1 → formula */, validation: Record<string,string> /* column letter → type + args */ }[], protections: { range: string; warningOnly: boolean }[], conditional: { tab: string; ranges: string; rule: string }[], named: Record<string,string>, form: { title: string; type: string }[] }`.

  Keys look like `tab People`, `header People!K1`, `formula Home!B4`, `validation Shifts!E`, `protection People!A1:Z1`, `conditional People!A2:Z`, `named Lists`, `form item 3` and `form title`. A key whose value differs goes in both lists. Report lines name the key only, never a value. This module is the one the repair runbook reuses (spec section 11), so it takes plain data and makes no Google calls.

- [ ] **Step 1: Write the failing tests.**
  - The same structure gives two empty lists.
  - A header renamed on live gives `header People!K1` in both lists.
  - A tab live added gives `liveOnly` = `['tab Pickups']`.
  - A validation rule only on the copy goes in `copyOnly`.
  - The `Audit settings` tab and the form title are ignored through `DRIFT_EXPECTED`.
  - `driftReport` never contains a header text or formula from the input.
- [ ] **Step 2:** Run `npx vitest run tests/appsScript/auditDrift.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** with the message `Audit builder: drift compare`.

### Task 7: Builder Main: build, previewClean, checkSafety, checkDrift

**Files:**
- Create: **apps-script/audit-builder/Main.js**, and **apps-script/audit-builder/appsscript.json** (V8, time zone `America/New_York`). Its scopes are `https://www.googleapis.com/auth/spreadsheets`, `https://www.googleapis.com/auth/drive` and `https://www.googleapis.com/auth/forms`.
- Test: create **tests/appsScript/auditBuilderMain.test.ts**, with fakes for `DriveApp`, `SpreadsheetApp`, `FormApp`, `PropertiesService`, `Utilities.computeDigest` and `Session`, in the style of the existing `fakes()` helpers

**Interfaces:**
- Consumes: Tasks 4, 5 and 6.
- Produces four top-level functions, each run by hand from the editor:
  - `previewClean()` reads live only. It logs per tab whether it will be cleaned, kept or is unknown, with counts of the cells it would clear and the letters of the columns it would skip. It writes nothing.
  - `build()` runs spec section 5.2, steps 1 to 8. It stores the new ID in `auditCopyId` and logs a summary block for the build log. It stops before copying if `tabPlan` returns any unknown tab.
  - `checkSafety()` runs on `auditCopyId`. It logs counts, plus tab and row for each failure, and returns `ok`.
  - `checkDrift()` takes snapshots of live and the copy, and logs `driftReport`.

  One write gate: `auditTarget_(id)` throws `'refused: that is the live workbook'` when `id === liveSpreadsheetId`. Every write goes through a sheet obtained from `auditTarget_`.

- [ ] **Step 1: Write the failing tests.**
  - **The write gate:** `auditTarget_` refuses live's ID.
  - **No writes to live:** build makes no call on the live fake except reads.
  - **Unknown tab:** build stops before `makeCopy` when live has an unknown tab.
  - **The old copy:** build renames an existing `Volunteer HQ (audit)` file to `Volunteer HQ (audit, old <yyyy-mm-dd>)` and deletes nothing.
  - **Clearing:** formula cells and computed columns on the copy are untouched after the clean.
  - **Email templates:** `send as` becomes `auditSendAs`, and all four mode rows become `Off`.
  - **Audit settings:** the tab is hidden and lists `auditRecipient` and `auditSendAs`.
  - **The form:** it is renamed `Onboarding form (audit)`, `setAcceptingResponses(false)` and `deleteAllResponses()` are called, and the copy with no linked form stops with `no linked form`.
  - **Safety:** a failing checkSafety leaves `auditCopyId` set and logs `unsafe`.
  - **No values in logs:** no log line contains any made-up email, phone or name from the fakes.
- [ ] **Step 2:** Run `npx vitest run tests/appsScript/auditBuilderMain.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement Main.js.**
  - Build reads live's People names, hashes them with `Utilities.computeDigest(SHA_256)`, and keeps the hashes in memory only.
  - Sharing comes from `DriveApp.getFileById(id).getEditors()` and `.getViewers()`.
  - The snapshot for drift uses `getDataValidation` on row 2 per column, `getProtections` for both RANGE and SHEET, `getConditionalFormatRules`, `getNamedRanges`, and the linked form's `getItems()` titles and types.
  - Comments are not copied by `makeCopy`, and the runbook says to confirm that by eye.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** with the message `Audit builder: build, previewClean, checkSafety, checkDrift`.

### Task 8: Docs (this session)

**Files:**
- Create: **docs/runbooks/audit-copy.md**. It covers:
  - setting up the builder project (clasp from a copy outside the repo, and its Script Properties);
  - previewClean, then build;
  - the checklist from spec 5.3, with three additions:
    - after step 1, push the guarded Welcome and Emails files into the copy's own script project with clasp. Never push them to live. The copy must carry the guard before any trigger.
    - in the Forms interface, set responders to restricted with Dom only, turn off responder copies and owner notifications, and accept responses only during a form case;
    - confirm the copy has no comments;
  - resetting between cases (spec section 9);
  - the drift check before each session;
  - the live rollout order of the guard (property first, code second, with Dom's go-ahead).
- Create: **docs/audit-failure-modes.md**. It is the table from spec 10.1, with every starting case from spec 10.2 as a row, `Tested` set to `not yet`.
- Modify: `docs/README.md` (rows for both new docs and this plan; the spec row now says "its plan is" this file), and `docs/runbooks/workbook-email-sender.md` and `docs/runbooks/welcome-email-script.md` (one paragraph each on the guard and the `liveSpreadsheetId` property).

- [ ] **Step 1:** Write the four docs.
- [ ] **Step 2:** Run `npm test`. Expected: PASS, docs check included.
- [ ] **Step 3:** Run `npm run check && npm run build`. Expected: both pass.
- [ ] **Step 4: Commit** with the message `Docs: audit copy runbook and failure-mode table`. Then ask Dom before pushing or opening a pull request.

### Task 9: The builder project (this session)

- [ ] **Step 1: Set up the project.** Copy **apps-script/audit-builder/** to `~/Backups/volunteer-hq/` under a new folder. Run `clasp create --type standalone --title "Volunteer HQ audit builder"` there, as Dom's personal account, then `clasp push`.
- [ ] **Step 2: Set the Script Properties.** Set the six properties from Global Constraints in Project Settings. Values come from the Keychain or from Dom, and never go into a file or the chat.
- [ ] **Step 3: Run previewClean.** Dom clicks Allow for the builder's scopes. Expected: no unknown tabs. If there are any, add them to `AUDIT_CLEAN_TABS` or `AUDIT_KEEP_TABS` through a reviewed commit, and run it again.

### Task 10: The first copy (this session; Dom clicks Allow)

- [ ] **Step 1: Check the backup.** Run `clasp pull` on live's script into `~/Backups/volunteer-hq/script` and commit there if it changed. This is the spec's blocker check.
- [ ] **Step 2: Build.** Run build. Expected: the summary shows `checkSafety ok`.
- [ ] **Step 3: Run the checklist.** Go through the runbook checklist in order, including pushing the guarded code to the copy. Dom clicks Allow when the triggers are installed.
- [ ] **Step 4: Check that only the listed address gets mail.** On the copy, set `welcome mode` to `Draft`. Expected: within 5 minutes, one draft addressed to the HEY address, and the run log shows `0 held`. Then add a made-up `@example.com` volunteer whose Welcome is due. Expected: that row is held, with the log reading `recipient not allowed on this copy`, and no draft. Set the mode back to `Off`.
- [ ] **Step 5: Connect the test app.** Sign in on the test site, connect the copy, turn on sync, wait for the Web app links, run checkSafety again, and name the `clean + app` version.
- [ ] **Step 6: Run checkDrift.** Expected: both lists empty apart from `DRIFT_EXPECTED`.

### Task 11: Record (this session)

- [ ] **Step 1: Write the build log entry.** Add the first entry to **~/Backups/volunteer-hq/audit-builds.md**: the date, IDs, counts, version names, and the Neon restore time.
- [ ] **Step 2: Log the session.** Write the session log entry. Complete the Basecamp to-do "Plan and build the Volunteer HQ (audit) builder, recipient guard and safety check", and add one for running the audit cases.
