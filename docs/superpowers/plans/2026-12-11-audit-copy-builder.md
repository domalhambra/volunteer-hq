# Volunteer HQ (audit): builder, recipient guard and safety check, implementation plan

_Historical record (2026-12-11): later on 2026-12-11 the workbook `Problems` tab was renamed `Needs Attention` (see `docs/decisions.md`)._

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build everything needed to make the first Volunteer HQ (audit) copy safely: the recipient guard in both email scripts, a standalone builder script (build, previewClean, checkSafety, checkDrift), the runbook and the empty audit table. Then make the first copy.

**Architecture:** This follows the existing pattern:

- Pure rules live in a Core file with no Google calls, so Vitest can run them in `node:vm`. The Google calls live in a Main file, tested against small fakes.
- The guard's rule goes in `apps-script/welcome/Core.js`. The helper that reads the gate goes in `apps-script/welcome/Main.js`, and `apps-script/emails/Main.js` calls it.
- The builder is a new standalone project, **apps-script/audit-builder/**, with four files:
  - **Core.js**: the cleaning and safety rules;
  - **Rows.js**: the made-up rows;
  - **Drift.js**: the structure snapshot and compare, which the repair runbook can reuse;
  - **Main.js**: the Drive, Sheets and Forms calls.

**Tech Stack:** Apps Script (V8, plain JS, one global scope per project, no import or export), Vitest with `node:vm`, and clasp, which this session runs from outside the repo.

**Spec:** `docs/superpowers/specs/2026-12-11-test-copy-design.md`. Read sections 5, 6, 7 and 9 before any task.

**Validated:** an independent review on 2026-12-11 checked this plan against the code and the live script backup. Its findings are folded in below.

## Global Constraints

- **Never log a cell value or a note.** Logs carry only tab names, column letters, row numbers, counts and error kinds. This covers the guard, build, previewClean, checkSafety and checkDrift.
- **No IDs, names or addresses in the repo.** That means no workbook, form or script ID, no name and no email address. Five values are Script Properties on the builder project instead: live's ID, Dom's Gmail, Dom's HEY address, the folder and the test service account.
- **Builder Script Property names:**
  - `liveSpreadsheetId`
  - `auditFolderId`
  - `auditSendAs` (Dom's Gmail, which is also who the builder runs as)
  - `auditRecipient` (Dom's HEY address)
  - `auditServiceAccount`
  - `auditCopyId` (written by build)
- **The guard's property and tab.** The workbook's Script Property for the guard is also named `liveSpreadsheetId`. The hidden tab is named exactly `Audit settings`, with column A headed `Allowed recipient` in row 1 and one address per row below it.
- **The builder's limits:**
  - It writes only to the copy. Every Drive, Sheets or Forms write goes through the gates in Task 7.
  - It never deletes a file.
  - It never runs `Session.getEffectiveUser()`. It uses `auditSendAs` instead, so it needs no `userinfo.email` scope.
- **Manifests stay as they are.** `apps-script/welcome/appsscript.json` and `apps-script/emails/appsscript.json` do not change, because the guard adds no scope.
- **Made-up data only:**
  - every email at `@example.com` (one exception: `auditRecipient`);
  - every phone `202-555-01xx`;
  - invented DC street addresses.
- **Clasp.** No `.clasp.json` in the repo. This session pushes the builder from a copy under `~/Backups/volunteer-hq/`.
- **Wording.** No em dashes and no gendered pronouns in any interface words.
- **Git:**
  - Each worker gets its own `claude/*` branch. Merge the guard branch first, then the builder branch.
  - No model identifier and no co-author trailer in any commit.
- **Checks.** Every task ends with both `npm test` and `npm run check` passing. `tsconfig.json` includes `tests`, so the new test files are type-checked too.

## Review Focus

1. **A recipient cell with several addresses, mixed case or spaces** (`Dom@HEY.com `, `a@example.com, b@example.com`). Compare them trimmed and lowercased, and allow the cell only if every address in it is allowed. Tested in Task 1.
2. **An `Audit settings` tab with only its header, or with a note typed in it.** Nothing is allowed. Tested in Task 1.
3. **`liveSpreadsheetId` set to blank or spaces on a copy.** Treat it as unset: blank never matches. Tested in Task 1.
4. **A spilling formula (ARRAYFORMULA, FILTER, QUERY, MAP, BYROW, or a `{` array) in row 1 or row 2.** The builder neither clears nor writes that column. A column with one formula per row is different: its non-formula cells are cleared. Tested in Task 4.
5. **Real data hiding in a note, inside text, or as a number** (an email mid-sentence, the phone 2025550123 stored as a number). checkSafety reads notes as well as values, and finds substrings and phones stored as numbers. Tested in Task 4.

---

## Who does what

- **Tasks 1 to 3 (the guard):** one worker on Gemini 4 Hydrogen at high effort, doing the tasks in order. It touches only the `apps-script/welcome` and `apps-script/emails` files and their tests.
- **Tasks 4 to 7 (the builder):** a second worker, running at the same time. All its files are new.
- **Task 8 (docs):** this session, after both workers are reviewed.
- **Tasks 9 to 11 (the first copy):** this session, with Chrome, clasp and secrets. Dom clicks Allow in Tasks 9 and 10.

---

### Task 1: The guard's rule

**Files:**
- Modify: `apps-script/welcome/Core.js` (add to the end).
- Test: `tests/appsScript/welcome.test.ts`. Add a new `describe('the recipient guard rule')` and add the new names to the `Core` type.

**Interfaces:**
- Produces:
  - `AUDIT_SETTINGS_TAB = 'Audit settings'`
  - `LIVE_ID_KEY = 'liveSpreadsheetId'`
  - `readAllowedRecipients(grid: unknown[][]): string[]`
  - `mailAllowed(gate: { spreadsheetId: string; liveId: string; allowed: string[] }, to: unknown): boolean`

- [ ] **Step 1: Write the failing tests.**
  - On live, `mailAllowed({spreadsheetId:'id-1', liveId:'id-1', allowed:[]}, 'a@example.com')` is `true`.
  - On a copy, with the gate `{spreadsheetId:'id-2', liveId:'', allowed:['dom@hey.example']}`:
    - `' Dom@HEY.example '` is `true`;
    - `'a@example.com'` is `false`;
    - `'dom@hey.example, a@example.com'` is `false`;
    - `''` and `null` are `false`.
  - On a copy with no tab (`allowed: []`), every address is `false`.
  - With a blank live ID, `{spreadsheetId:'', liveId:'  ', allowed:[]}` is `false`.
  - `readAllowedRecipients`:
    - `[['Allowed recipient'],['  Dom@HEY.example '],['ask Dom'],[''],['x@example.com']]` gives `['dom@hey.example','x@example.com']`;
    - `[['Allowed recipient']]` gives `[]`;
    - `[]` gives `[]`.
- [ ] **Step 2:** Run `npx vitest run tests/appsScript/welcome.test.ts`. Expected: the new tests fail with "is not a function".
- [ ] **Step 3: Implement both functions.**
  - `readAllowedRecipients` reads column A from row 2 down. It trims and lowercases each value, and keeps only email-shaped ones (`/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/`).
  - `mailAllowed` is `true` when `liveId.trim()` is not empty and equals `spreadsheetId`. Otherwise it splits `to` on `,` or `;` and needs every non-empty part, trimmed and lowercased, to be in `allowed`. An empty `to` is `false`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit with the message `Welcome script: the recipient guard rule`.

### Task 2: The guard in the Welcome script

**Files:**
- Modify: `apps-script/welcome/Main.js`, in two places: the send loop in `welcomeRun_`, near the `GmailApp.sendEmail` call, and `welcomeFail_`.
- Test: `tests/appsScript/welcome.test.ts`, in `describe('Main.js')`.

**Interfaces:**
- Consumes: Task 1.
- Produces: `welcomeMailGate_(): { spreadsheetId: string; liveId: string; allowed: string[]; hasTab: boolean }`. It reads:
  - `ss.getId()`;
  - the Script Property `LIVE_ID_KEY`, or `''`;
  - the values of `AUDIT_SETTINGS_TAB` through `readAllowedRecipients`, or `[]` if the tab is missing.

  `apps-script/emails/Main.js` calls it in Task 3.

- [ ] **Step 1: Extend the fakes.**
  - `ss.getId()` returns `opts.spreadsheetId ?? 'made-up-live-id'`.
  - Add an optional `auditSettings` sheet.
  - Set `props.liveSpreadsheetId` to `opts.liveId ?? 'made-up-live-id'` before the run, so every existing test still runs as live.
  - Return `props` from `fakes()`.
- [ ] **Step 2: Write the failing tests.** Each uses one due People row in Send mode:
  - **Live:** the email is sent and the chip is written.
  - **Copy, with the address on `Audit settings`:** sent.
  - **Copy, without it:**
    - `gmail` is empty;
    - there is no write to the Email Status cell;
    - one log line contains `row 2` and `recipient not allowed on this copy`, and no log contains the address.
  - **Copy, with no `Audit settings` tab:** held, and a log line contains `no Audit settings tab`.
  - **Draft mode on a copy without the address:** no draft.
  - **`welcomeFail_` on a copy whose running account is not listed:** nothing in `mailed`, and `welcomeFailureMailedOn` is not set.
  - **`welcomeFail_` when the running account is listed:** mailed once.
- [ ] **Step 3:** Run `npx vitest run tests/appsScript/welcome.test.ts`. Expected: the new tests fail.
- [ ] **Step 4: Implement.**
  - In `welcomeRun_`, build the gate once, the first time a row is due.
  - Before the `try` that sends: `if (!mailAllowed(gate, to))`, add 1 to `counts.held`, log `'Welcome email: row ' + rowNumber + ' held: recipient not allowed on this copy.'` and `continue`.
  - If `!gate.hasTab` and the gate is not live, log once: `'Welcome email: no Audit settings tab and not the live workbook; nothing will be sent.'`
  - The summary line adds `counts.held + ' held'`.
  - In `welcomeFail_`, after `me` is known, build the gate. If `!mailAllowed(gate, me)`, log that the failure email was held and return without setting the property.
- [ ] **Step 5:** Run `npx vitest run tests/appsScript/` and `npm run check`. Expected: PASS.
- [ ] **Step 6:** Commit with the message `Welcome script: hold mail to recipients a copy does not allow`.

### Task 3: The guard in the shift-email script

**Files:**
- Modify:
  - `apps-script/emails/Main.js`: the send loop, `emailsDeliver_` and `emailsFail_`;
  - `apps-script/emails/Core.js`: `EMAILS_WHY_WORDS`.
- Test: `tests/appsScript/emails.test.ts`.

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces:
  - **Fail closed:** when `welcomeMailGate_` is not defined, the gate is `{spreadsheetId:'', liveId:'', allowed:[], hasTab:false}`, which allows nothing.
  - **The hold reason:** `'not-allowed'`, with the words `'recipient not allowed on this copy'`.

- [ ] **Step 1: Update the harness and fakes.**
  - `load` in `tests/appsScript/emails.test.ts` already takes a `withWelcomeMain` parameter. Make it default to `true` whenever `withMain` is `true`. Keep it able to be turned off, for the fail-closed test.
  - The fake `ss` gets `getId()`.
  - Props start with `liveSpreadsheetId` equal to that ID, so existing tests keep passing.
- [ ] **Step 2: Write the failing tests.**
  - **Copy, recipient not listed, You're booked due:**
    - no Gmail call;
    - no chip in Emails sent;
    - the hold log lists that Shifts row under `recipient not allowed on this copy`.
  - **Copy, recipient listed:** sent and chipped.
  - **Live:** sent.
  - **EmailsMain loaded without WelcomeMain:** held.
  - **`emailsFail_` on a copy whose running account is not listed:** nothing mailed, and the failure key is not set.
  - **`tests/appsScript/addressCheck.test.ts`:** passes unchanged. It loads EmailsMain without WelcomeMain and sends nothing.
- [ ] **Step 3:** Run `npx vitest run tests/appsScript/emails.test.ts`. Expected: the new tests fail.
- [ ] **Step 4: Implement.**
  - Build the gate once per run, the first time a send step is reached.
  - Before the quota check for a send step: `if (!mailAllowed(gate, s.mail.to)) { holdStep(s, 'not-allowed'); continue; }`.
  - As a second layer, have `emailsDeliver_` take the gate and throw `Error('not allowed')` if the recipient fails. The loop's catch then counts the row as failed, which never sends.
  - Add `'not-allowed'` to `EMAILS_WHY_WORDS`.
  - Guard `emailsFail_` the same way as `welcomeFail_`.
- [ ] **Step 5:** Run `npm test` and `npm run check`. Expected: PASS.
- [ ] **Step 6:** Commit with the message `Shift emails: hold mail to recipients a copy does not allow`.

### Task 4: Builder rules: what to clean, and the safety check

**Files:**
- Create: **apps-script/audit-builder/Core.js**
- Test: **tests/appsScript/auditBuilder.test.ts**, which loads the file through `node:vm`, as the welcome tests do.

**Interfaces:**
- Produces:
  - Three tab lists:
    - `AUDIT_CLEAN_TABS = ['People','Shifts','Places','Availability','Sheet log','Onboarding form responses','Onboarding form log','Priority data','Home data']`
    - `AUDIT_KEEP_TABS = ['Home','Highlights','Problems','Email templates','Audit settings','Address check']`
    - `AUDIT_FILL_TABS = ['People','Places','Shifts','Availability','Sheet log']` (Places before Shifts, whose Location dropdown lists Places)
  - `tabPlan(names: string[]): { clean: string[]; keep: string[]; unknown: string[] }`
  - `spillingColumns(formulaRows: string[][]): number[]`. Its input is the formulas in rows 1 and 2. It returns the 0-based columns whose row 1 or row 2 formula contains, case-insensitively, `ARRAYFORMULA(`, `FILTER(`, `QUERY(`, `MAP(`, `BYROW(`, `SORT(`, `UNIQUE(` or `={`.
  - `cellsToClear(values: unknown[][], formulas: string[][], notes: string[][], spilling: number[]): { row: number; col: number; note: boolean }[]`. Rows are 1-based and start at row 2. It skips formula cells and spilling columns, and includes a cell with no value but a note (`note: true`).
  - `findEmails(cell: unknown): string[]`. Lowercased.
  - `findPhones(cell: unknown): string[]`. It returns the last 10 digits of each match of `/(?<![\w])(?:\+?1[\s.\-]?)?\(?\d{3}\)?[\s.\-]?\d{3}[\s.\-]?\d{4}(?![\w])/g`, plus a number-typed cell with 10 digits, or 11 digits starting with 1.
  - `phoneAllowed(digits: string): boolean`. True for `/^\d{3}55501\d\d$/`.
  - `nameKey(text: unknown): string`. Trims, lowercases and collapses spaces. The caller applies it before `hash`.
  - `safetyVerdict(input)`, which returns `{ ok: boolean; counts: {...}; failures: { tab: string; row: number; kind: string }[] }`.

  **The `safetyVerdict` input** is `{ tabs: Record<string, { values: unknown[][]; notes: string[][]; formulas: string[][] }>, emailColumns: Record<string, number[]>, recipient: string, sendAs: string, liveHashes: Set<string>, hash: (s: string) => string, sharing: { access: string; people: string[] }, allowedSharers: string[], afterBuild: boolean }`.
  - `liveHashes` holds the hashes of live People names and home addresses, each passed through `nameKey`.
  - `allowedSharers` is `[sendAs, auditServiceAccount]`.

  **Where each address may appear:**
  - `recipient` may appear only in People's email columns (`emailColumns.People`), and anywhere on `Onboarding form responses`, `Onboarding form log` and `Audit settings`. Right after a build (`afterBuild: true`) it must appear exactly once, on People.
  - `sendAs` may appear only on `Email templates`, `Audit settings`, `Priority data` and `Onboarding form log`. The workbook script writes the editor's email to Priority data "Ticked by", and the form copy writes the running account to the form log. Dom approved this widening of spec 6.3 on 2026-12-11.
  - Both addresses count as `allowed`. Any other address not at `example.com` counts as `refused`.

  **Failure kinds:** `email-domain`, `recipient-place`, `recipient-count`, `send-as-place`, `phone`, `name-match`, `import-formula` (any `IMPORTRANGE(`, `IMPORTDATA(`, `IMPORTXML(`, `IMPORTHTML(` or `IMPORTFEED(` formula) and `shared` (sharing access not `PRIVATE`, or a person not on the allowed list; reported with `tab: ''` and `row: 0`).

  **Counts:** `cells`, `notes`, `emails`, `allowed`, `refused`, `phones` and `nameMatches`.

  Values and notes go through the same rules.

- [ ] **Step 1: Write the failing tests,** one per rule, using made-up grids:
  - `tabPlan`: `['People','Home','Settings 2']` puts `Settings 2` in `unknown`.
  - `spillingColumns`: an ARRAYFORMULA in column C of row 1 marks column C. A plain `=B2*2` in row 2 marks nothing.
  - `cellsToClear`:
    - It skips a spilling column and every formula cell.
    - In a column with one formula per row, it clears a typed value that sits where a formula should be.
    - It includes a blank cell that has a note.
  - `findEmails('call x@Example.com today')` gives `['x@example.com']`.
  - `findPhones`:
    - `2025550123` as a number gives `['2025550123']`;
    - `'(202) 555-0199'` gives `['2025550199']`;
    - `'12-11 202-555-0123'` gives exactly `['2025550123']`;
    - a UUID and `https://example.com/v/ab12-cd34-ef56` give `[]`.
  - `phoneAllowed('2025550123')` is true, and `phoneAllowed('2025551234')` is false.
  - `safetyVerdict`:
    - a clean made-up workbook is `ok`;
    - a real-looking domain in a Places value gives `email-domain` with its tab and row, and so does one in a Shifts note;
    - the recipient on Shifts gives `recipient-place`;
    - the recipient twice on People with `afterBuild: true` gives `recipient-count`, but with `afterBuild: false` it passes;
    - `sendAs` on Priority data passes, and on People it gives `send-as-place`;
    - a hashed live name or address in any text cell or note gives `name-match`;
    - an `IMPORTRANGE` formula gives `import-formula`;
    - `sharing.access: 'ANYONE_WITH_LINK'` gives `shared`;
    - `JSON.stringify(verdict)` never contains a cell value or note from the input.
- [ ] **Step 2:** Run `npx vitest run tests/appsScript/auditBuilder.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the rules in Core.js.
- [ ] **Step 4:** Run the same command, then `npm run check`. Expected: PASS.
- [ ] **Step 5:** Commit with the message `Audit builder: cleaning and safety rules`.

### Task 5: Builder rules: made-up rows

**Files:**
- Create: **apps-script/audit-builder/Rows.js**
- Test: **tests/appsScript/auditBuilder.test.ts**, in a new describe block.

**Interfaces:**
- Consumes: `phoneAllowed` from Task 4, in tests only.
- Produces: `madeUpRows(headers: Record<string, string[]>, opts: { today: number; recipient: string }): Record<string, unknown[][]>`.
  - `headers` holds each fill tab's row 1 headers. `today` is a spreadsheet serial date.
  - Cells are filled by header text, so the output follows whatever column order live has.
  - These columns are left blank: unknown headers, `ID`, `Web app link`, `Email Status`, `Emails sent`, `Time`, and every header in `COMPUTED` in `src/lib/workbook/shape.ts`. The workbook, the app or the scripts fill those. The list is copied into Rows.js as `AUDIT_BLANK_HEADERS`.
  - Live Shifts `Time` is a formula over `Start` and `End`, so the rows fill `Start` and `End`.
  - Every People row sets `Onboarding form on file` to `yes`, except two that are blank. Without it, the test app books no one.
  - Every Places row sets `Name last saved (automatic)` equal to `Name`. The rename audit cases depend on it.
  - The output is deterministic: no random numbers.
  - Stack IDs: rows fill Shifts `Stack ID` with the Sheet log row's ID as live computes it. Task 9 step 3 confirms the formula, and until then `stackIdFor(sheetLogIndex)` returns `SL-<n>`. If live's ID column computes something else, Task 9 records it and this function changes in a reviewed commit.

- [ ] **Step 1: Write the failing tests.**
  - **Headers.** Use the headers from `tests/fixtures/workbook.ts` (`PEOPLE_HEADERS`, `SHIFTS_HEADERS`, `PLACES_HEADERS`, `SHEET_LOG_HEADERS`) plus `Start`, `End`, `Onboarding form on file` and `Name last saved (automatic)`. Availability's headers come from `TABS.availability`.
  - **Counts:**
    - 40 People rows;
    - 60 Shifts rows, dated from `today - 7` to `today + 21`;
    - 12 Places rows;
    - 20 Availability rows;
    - 10 Sheet log rows.
  - **Addresses and phones:**
    - Every email is at `example.com`, except exactly one People row whose email is `opts.recipient`.
    - That volunteer is on at least 3 Shifts rows.
    - Every phone passes `phoneAllowed`.
  - **Deliberate edge cases:**
    - two People rows share a name;
    - one row has no email and no phone;
    - one shift is full and one is over-full;
    - one person is double-booked at overlapping times on one date.
  - **Cross-references:**
    - every Shifts volunteer names a People row;
    - every Shifts Stack ID equals a Sheet log `stackIdFor`.
  - **Places coverage:** both types, ticked and unticked Send volunteers, a `Suggested` status and a `Done` status, and a priority place.
  - **No values in blank columns:** every header in `AUDIT_BLANK_HEADERS` is blank in every row.
  - **The app can read the rows:** `readWorkbook` from `src/lib/workbook/read.ts`, on `makeWorkbook()` with these rows in place of the fill tabs' data, returns `ok: true`. Its problem list holds only the kinds that the deliberate edge cases cause. Assert the exact list of kinds.
- [ ] **Step 2:** Run `npx vitest run tests/appsScript/auditBuilder.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `madeUpRows`.**
  - Port the ideas in `tests/fixtures/crowd.ts`, with every value invented.
  - Addresses are invented DC street addresses, plus one in Maryland and one that does not exist.
- [ ] **Step 4:** Run the same command, then `npm run check`. Expected: PASS.
- [ ] **Step 5:** Commit with the message `Audit builder: made-up rows`.

### Task 6: Drift: structure snapshot and compare

**Files:**
- Create: **apps-script/audit-builder/Drift.js**
- Test: **tests/appsScript/auditDrift.test.ts**

**Interfaces:**
- Produces:
  - `flattenStructure(s: Structure): Record<string, string>`
  - `compareStructure(live: Structure, copy: Structure, ignoreTabs: string[], ignoreKeys: string[]): { liveOnly: string[]; copyOnly: string[] }`
  - `DRIFT_IGNORE_TABS = ['Audit settings', 'Address check']`
  - `DRIFT_IGNORE_KEYS = ['form title']`
  - `driftReport(result): string`

  **The `Structure` shape:** `{ tabs: { name: string; index: number; hidden: boolean; headers: string[]; formulas: Record<string, string>; validation: Record<string, string> }[]; protections: { range: string; warningOnly: boolean }[]; conditional: { tab: string; ranges: string; rule: string }[]; named: Record<string, string>; formTitle: string; form: { title: string; type: string }[] }`.
  - `formulas` maps A1 references to formulas: every formula in rows 1 and 2 of each tab, and every formula anywhere on `Home`, `Highlights` and `Problems`.
  - `validation` maps a column letter to its type and arguments, read from row 2.

  **Keys:** `tab People`, `header People!K1`, `formula Home!B4`, `validation Shifts!E`, `protection People!A1:Z1`, `conditional People#2 A2:Z` (the `#` ordinal is the rule's place in the list), `named Lists`, `form item 3` and `form title`.
  - Any key under an ignored tab is dropped.
  - A key whose value differs goes in both lists.
  - Report lines name the key only, never a value.

  This module is the one the repair runbook reuses (spec section 11), so it takes plain data and makes no Google calls. Chip and multiple-selection settings can't be read through Apps Script, so the runbook covers them with a visual check.

- [ ] **Step 1: Write the failing tests.**
  - The same structure gives two empty lists.
  - A header renamed on live gives `header People!K1` in both lists.
  - A tab live added gives `liveOnly` of `['tab Pickups']`.
  - A validation rule only on the copy goes in `copyOnly`.
  - Every key on `Audit settings` and `Address check`, and the form title, is ignored.
  - Two conditional rules on one range give two keys.
  - `driftReport` never contains header text or a formula from the input.
- [ ] **Step 2:** Run `npx vitest run tests/appsScript/auditDrift.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same command, then `npm run check`. Expected: PASS.
- [ ] **Step 5:** Commit with the message `Audit builder: drift compare`.

### Task 7: Builder Main: build, previewClean, checkSafety, checkDrift

**Files:**
- Create: **apps-script/audit-builder/Main.js** and **apps-script/audit-builder/appsscript.json**.
  - The manifest uses V8 and the time zone `America/New_York`.
  - Its scopes are `https://www.googleapis.com/auth/spreadsheets`, `https://www.googleapis.com/auth/drive` and `https://www.googleapis.com/auth/forms`.
- Test: **tests/appsScript/auditBuilderMain.test.ts**, with fakes for `DriveApp`, `SpreadsheetApp`, `FormApp`, `PropertiesService` and `Utilities.computeDigest`, in the style of the existing `fakes()` helpers.

**Interfaces:**
- Consumes: Tasks 4, 5 and 6.
- Produces four top-level functions, each run by hand from the editor:
  - **`previewClean()`** reads live only and writes nothing. It logs, per tab:
    - whether the tab will be cleaned or kept, or is unknown;
    - how many cells and notes it would clear;
    - the column letters it would skip (spilling columns);
    - for kept tabs, the tab and row of each cell that checkSafety would refuse.

    It also logs the formula in Sheet log's `ID` column on row 2. That is a formula, not a cell value, and Task 9 needs it.
  - **`build()`** runs spec section 5.2, steps 1 to 8. It stores the new ID in `auditCopyId`, and logs a summary block for the build log, including the copy's ID and the form's ID. It stops before copying if `tabPlan` reports any unknown tab.
  - **`checkSafety()`** runs on `auditCopyId`. It logs counts, plus the tab and row of each failure, and returns `ok`.
  - **`checkDrift()`** snapshots live and the copy, and logs `driftReport`.

  **The gates. Every write goes through one of these:**
  - `auditTarget_(id)` returns the spreadsheet. It throws `'refused: that is the live workbook'` when `id === liveSpreadsheetId`.
  - `auditFile_(id)` returns the Drive file under the same refusal.
  - `auditForm_(form, copyId, liveFormId)` throws unless `form.getDestinationId() === copyId` and `form.getId() !== liveFormId`. `liveFormId` comes from reading live's linked form.
  - The old copy is found only inside `auditFolderId`, owned by `auditSendAs`, and named exactly `Volunteer HQ (audit)`. The builder renames it through `auditFile_`.

  **Writing:**
  - The clean clears values and notes in batches through `RangeList`, never cell by cell, so a run stays well under the 6-minute limit.
  - The fill writes made-up values only into runs of cells that are neither formula cells nor in spilling columns.
  - Email templates: `send as` becomes `auditSendAs`, and every key ending in ` mode` becomes `Off`. That includes `booked-scheduled mode`.
  - Audit settings: the tab is created, hidden, and lists `auditRecipient` and `auditSendAs`.
  - The form: its title and its Drive file name both become `Onboarding form (audit)`. Then `setAcceptingResponses(false)` and `deleteAllResponses()` are called.
  - Hashes: live People names and home addresses are hashed with `Utilities.computeDigest(SHA_256)` after `nameKey`, and are held in memory only.
  - Sharing: `getSharingAccess()`, `getEditors()` and `getViewers()`.
  - Drift snapshot: `getDataValidation` on row 2 per column, `getProtections` for RANGE and SHEET, `getConditionalFormatRules`, `getNamedRanges`, and the linked form's `getTitle()`, plus the titles and types from `getItems()`.

- [ ] **Step 1: Write the failing tests.**
  - **The gates:**
    - `auditTarget_` and `auditFile_` refuse live's ID.
    - `auditForm_` refuses a form whose destination is live, and a form whose ID equals live's form ID.
  - **No writes to live:** build makes only read calls on the live fake.
  - **Stops:**
    - Build stops before `makeCopy` when live has an unknown tab.
    - A copy with no linked form stops with `no linked form`.
  - **Renames and the clean:**
    - Build renames an existing `Volunteer HQ (audit)` in the folder to `Volunteer HQ (audit, old <yyyy-mm-dd>)`, ignores a same-named file outside the folder, and deletes nothing.
    - On the copy, formula cells and spilling columns are untouched, and notes on cleaned cells are gone.
  - **The fill:** no made-up value lands in a formula cell.
  - **Settings:**
    - Every ` mode` key is `Off`, including `booked-scheduled mode`, and `send as` equals `auditSendAs`.
    - Audit settings is hidden and lists both addresses.
    - The form's title and file name are both changed, and responses are off and deleted.
  - **Unsafe copy:** a failing checkSafety leaves `auditCopyId` set and logs `unsafe`.
  - **No values in logs:** no log line contains any made-up email, phone, name or note from the fakes.
- [ ] **Step 2:** Run `npx vitest run tests/appsScript/auditBuilderMain.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement Main.js and the manifest.
- [ ] **Step 4:** Run `npm test` and `npm run check`. Expected: PASS.
- [ ] **Step 5:** Commit with the message `Audit builder: build, previewClean, checkSafety, checkDrift`.

### Task 8: Docs (this session)

**Files:**
- Create: **docs/runbooks/audit-copy.md**, covering:
  - Builder setup: clasp from a copy outside the repo, and the builder's Script Properties.
  - previewClean, then build.
  - The checklist from spec 5.3, with these additions:
    - **Push the guard into the copy, after step 1.** Use the copy's own script project.
      1. `clasp pull` the copy into its own folder.
      2. Confirm its `.clasp.json` script ID is not live's.
      3. Overwrite only `WelcomeCore`, `WelcomeMain`, `EmailsCore` and `EmailsMain` from the repo's `Core.js` and `Main.js` files.
      4. Keep the copy's own manifest and other files.
      5. Diff, then `clasp push`.

      Never push to live this way. The copy must carry the guard before any trigger is installed.
    - **The form.** In the Forms interface:
      - set responders to restricted, with Dom only;
      - turn off responder copies and owner notifications;
      - accept responses only during a form case.
    - **Comments.** Confirm the copy has no comments.
    - **Chips.** Check the chip and multiple-selection settings by eye, because checkDrift can't read them.
    - **Live's sharing list.** Before connecting the test app, confirm the test service account is not on it (spec 8.3).
  - **Old copies.** Before connecting a new copy, delete the old copy's triggers, and disconnect or repoint the test app.
  - Resetting between cases (spec section 9). Notes are part of the restored version.
  - The drift check before each session.
  - The live rollout order of the guard: the property first, then the code, with Dom's go-ahead.
- Create: **docs/audit-failure-modes.md**. It holds the table from spec 10.1 with every starting case from spec 10.2 as a row, each marked `not yet`. It adds two cases: a priority tick (Priority data "Ticked by"), and an answer to the form during a case.
- Modify:
  - `docs/README.md`: add rows for both new docs.
  - `docs/runbooks/workbook-email-sender.md` and `docs/runbooks/welcome-email-script.md`: one paragraph each on the guard and the `liveSpreadsheetId` property.

- [ ] **Step 1:** Write the docs.
- [ ] **Step 2:** Run `npm test`, `npm run check` and `npm run build`. Expected: all pass.
- [ ] **Step 3:** Commit with the message `Docs: audit copy runbook and failure-mode table`. Ask Dom before pushing or opening a pull request.

### Task 9: The builder project (this session; Dom clicks Allow)

- [ ] **Step 1:** Copy **apps-script/audit-builder/** to a new folder under `~/Backups/volunteer-hq/`. Run `clasp create --type standalone --title "Volunteer HQ audit builder"` there, as Dom's personal account, then `clasp push`.
- [ ] **Step 2:** Set the six properties from Global Constraints in Project Settings. Values come from the Keychain or from Dom, and never go into a file or the chat.
- [ ] **Step 3:** Run previewClean. Dom clicks Allow for the builder's scopes. Expected:
  - no unknown tabs;
  - no refused cells on kept tabs;
  - the formula in Sheet log's `ID` column is logged.
  - If there is an unknown tab, add it to a list.
  - If the ID formula differs from `stackIdFor`, change Rows.js.
  - If a kept tab holds a refused cell, ask Dom.

  Each of those changes goes in through a reviewed commit, and previewClean runs again.

### Task 10: The first copy (this session; Dom clicks Allow)

- [ ] **Step 1:** `clasp pull` live's script into `~/Backups/volunteer-hq/script`, and commit there if it changed. That is the spec's blocker check.
- [ ] **Step 2:** Run build. Expected: the summary shows `checkSafety ok`.
- [ ] **Step 3:** Work through the runbook checklist in order, up to and including installing triggers. That includes pushing the guarded code into the copy. Dom clicks Allow.
- [ ] **Step 4:** Connect the test app: sign in on the test site, connect the copy, turn on sync, and wait for the Web app links. Then run checkSafety again.
- [ ] **Step 5:** Prove the guard. The trigger's first run has already baselined every row at Onboarding call done.
  1. Set `welcome mode` to `Draft`.
  2. Set the HEY volunteer's Status to Onboarding call done. Expected within 5 minutes: one draft to the HEY address, and the run log shows `0 held`.
  3. Do the same for a made-up `@example.com` volunteer that has a Web app link. Expected: that row is held, the log shows `recipient not allowed on this copy`, and there is no draft.
  4. Set the mode back to `Off`. Delete the draft, and run checkSafety with `afterBuild: false`.
- [ ] **Step 6:** Name the `clean + app` version and note the time. Run checkDrift. Expected: both lists empty.

### Task 11: Record (this session)

- [ ] **Step 1:** Write the first entry in **~/Backups/volunteer-hq/audit-builds.md**: the date, the IDs, the counts, the version names, and the time to restore Neon to.
- [ ] **Step 2:** Write the session log entry. Complete the Basecamp to-do "Plan and build the Volunteer HQ (audit) builder, recipient guard and safety check", and add one for running the audit cases.
