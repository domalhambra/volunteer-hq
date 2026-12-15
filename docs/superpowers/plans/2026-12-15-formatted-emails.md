# Formatted emails Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bold, italics and bullets typed in the Email templates tab arrive formatted, with a plain-text copy, and a Test draft tick box shows the real email.

**Architecture:** One pure converter in the workbook scripts turns a template body (lines already dropped, fill-in tokens still in place) into plain text and HTML, filling in values last. Both renderers call it; both send paths pass `htmlBody`. The app strips the same marks from its copy-a-message text.

**Tech Stack:** Apps Script (V8), Vitest with `node:vm` loaders in `tests/appsScript/`, SvelteKit.

**Spec:** `docs/superpowers/specs/2026-12-15-formatted-emails-design.md`

**Who does what:** Tasks 1 to 3 go to one Gemini worker in order (`contact-emails`; they share files). Task 4 is a Gemini worker under the Sandbox lock. Task 5 is this session's.

## Global Constraints

- Real volunteer data never enters the repo: made-up names, places and addresses only. Never log a cell value.
- No model identifier and no co-author line in any commit. Work on `claude/*` branches; never commit to `main`.
- No manifest change in `apps-script/*/appsscript.json`.
- Marks, exactly: `**bold**`, `_italic_` (word-boundary rule), a line starting `- ` is a bullet, `\*` and `\_` are literal.
- HTML allowed: `<p>`, `<br>`, `<strong>`, `<em>`, `<ul>`, `<li>`, `<a href>`. No styles, images or tracking.
- Test draft header text, exactly: `Test draft`. Draft subject is the rendered subject with `Test: ` in front.
- Sandbox and test mail only to Dom's three allowed addresses; the existing recipient gate (`mailAllowed`) stays on every path.
- Gate before merge: `npm test`, `npm run check`, `npm run build` on the branch rebased on latest `main`.

## Review Focus

- **A link or email address containing `_` or `*`:** comes out exactly as typed, clickable (Task 1 tests).
- **A fill-in value containing `*`, `_`, `<` or `&`** (a made-up name like `A*B <Co> & Sons`): plain text shows it as is; HTML shows it escaped and unformatted (Task 1 test).
- **A multi-line fill-in (`{shift}`) inside a bullet or paragraph:** its lines become `<br>` inside the same paragraph or item (Task 1 test).
- **A template with no marks at all** (every live template today): plain text is byte-for-byte the body it renders now (Task 2 parity test over every default template).
- **A Test draft tick on a row that is not an email's subject row, or an untick:** nothing happens and nothing is sent (Task 3 test).

---

### Task 1: The converter

**Files:**
- Modify: `apps-script/welcome/Core.js` (loaded first by every test loader and in the same live project as the emails script; the spec left the location to the builder)
- Create: `tests/appsScript/emailFormat.test.ts` (loads `apps-script/welcome/Core.js` with `node:vm`, like `tests/appsScript/welcome.test.ts`)

**Interfaces:**
- Produces: `emailFormat(template: string, valueOf: (name: string) => string | undefined): { text: string, html: string }`. `template` is a body whose lines are already dropped, still holding `{fill-in}` tokens. `valueOf` gets the normalized fill-in name (as `welcomeNorm_` / `emailsNorm_` do). Unknown fill-ins become `''`.
- Produces: `emailStripMarks(text: string): string` (subject lines and anything else that is plain text only).

- [ ] **Step 1: Failing tests**, each with its expected `text` and `html`:
  - `bold`: `Hi **there**.` → text `Hi there.`, html `<p>Hi <strong>there</strong>.</p>`
  - `italic at word edges`: `See _this_, now` → `See <em>this</em>, now`
  - `underscore inside a word stays`: `first_name and snake_case` unchanged in both
  - `bullets`: three `- ` lines → one `<ul>` with three `<li>`; text keeps the `- ` lines
  - `escapes`: `5 \* 3 and \_x\_` → `5 * 3 and _x_`
  - `link with underscores`: `https://forms.gle/a_b_c` and `https://example.com/x?y=**z**` unchanged in text, wrapped in `<a href>` in html
  - `email with underscores`: `first_last@example.com` unchanged, not italic
  - `fill-ins go in last and escaped`: template `Hi {first name}` with value `A*B <Co> & Sons` → text `Hi A*B <Co> & Sons`, html `<p>Hi A*B &lt;Co&gt; &amp; Sons</p>`
  - `multi-line fill-in`: `{shift}` with value `Sat\n1 to 3 pm` inside a paragraph → `Sat<br>1 to 3 pm`
  - `blank lines make paragraphs`; `stray single star stays`: `a * b` unchanged
- [ ] **Step 2: Run** `npx vitest run tests/appsScript/emailFormat.test.ts`. Expected: FAIL (not defined).
- [ ] **Step 3: Implement** in this order, per the spec: set aside links and email addresses (and `{fill-in}` tokens) behind placeholders; escape HTML in the remaining text; apply escapes, bold, italic (opening `_` after start, whitespace or `(`; closing `_` before end, whitespace or `.,;:!?)`); build paragraphs and lists; put links back as `<a href>`; fill in values (HTML-escaped, newlines as `<br>`); build `text` from the same steps with marks removed.
- [ ] **Step 4: Run** again. Expected: PASS.
- [ ] **Step 5: Commit** `checkpoint: emailFormat converter`.

### Task 2: Both renderers and both send paths use it; the app strips marks

**Files:**
- Modify: `apps-script/emails/Core.js` `emailsRender` → returns `{ subject, body, html }`: keep its line-dropping as is, then `emailFormat(kept template lines joined, value)`; `subject` through `emailStripMarks`.
- Modify: `apps-script/welcome/Core.js` `fillWelcome` → same shape `{ subject, body, html }`.
- Modify: `apps-script/emails/Main.js` `emailsDeliver_` and `apps-script/welcome/Main.js` send block: options become `{ htmlBody: mail.html }` plus `from` when set; plain `mail.body` stays the body argument.
- Modify: `apps-script/emails/Core.js` `emailsReadTemplates` and `apps-script/welcome/Core.js` `readTemplateRows`: read a new optional `from name` row (key in column A, value in column C) as `fromName`; blank means none.
- Modify: both send paths and the Test draft: when `fromName` is set, add `name: fromName` to the options, so every email shows that sender name whatever the Gmail alias settings say (the "looks spammy" fix, Dom 2026-12-15).
- Modify: `src/lib/schedule/templates.ts`: export `stripMarks(text: string): string` (same rules as `emailStripMarks`); `renderTemplate` returns stripped text.
- Modify: `docs/runbooks/workbook-email-sender.md`, `docs/handbook.md` (the marks Dennis can type), `docs/decisions.md` (one dated row).
- Test: `tests/appsScript/emails.test.ts`, `tests/appsScript/welcome.test.ts`, `tests/appsScript/reassignedShiftEmails.test.ts`

**Interfaces:**
- Consumes: `emailFormat`, `emailStripMarks` (Task 1).
- Produces: `emailsRender(subject, body, values) → { subject, body, html } | null`; `fillWelcome(subject, body, person) → { subject, body, html }`.

- [ ] **Step 1: Failing tests:** `every default template renders the same plain text as before` (loop the existing default templates; `body` equals today's output); `html is present for every email`; `deliver passes htmlBody and from` (fake `GmailApp` records options for send and draft, both scripts); `from name sets the sender name` (with `from name` = `Volunteer for Ankit`, options carry `name`; blank row or no row, no `name`); `app and script strip the same marks` (a template with marks: `renderTemplate` text equals script `body`).
- [ ] **Step 2: Run** `npx vitest run tests/appsScript`. Expected: the new tests FAIL, the old ones pass.
- [ ] **Step 3: Implement** the changes above.
- [ ] **Step 4: Run** `npx vitest run tests/appsScript tests/app`. Expected: PASS.
- [ ] **Step 5: Commit** `checkpoint: formatted send paths`.

### Task 3: The Test draft tick box

**Files:**
- Modify: `apps-script/emails/Main.js` and `apps-script/welcome/Main.js`: one handler `emailsTestDraftEdit_(e)` called from both installed edit entry points (`onEditWelcome`, `onEditEmails`), before their own tab checks, handled once per edit.
- Modify: `apps-script/emails/Core.js`: `EMAILS_EXAMPLE_VALUES`, one entry per fill-in with the example the preview column uses. The full list is in the Sandbox Email templates preview formulas (column D, read with the vhq-audit service account); for example first name `Jordan`, place `Fixture Park`, date `Sat Dec 12`, time `1 to 3 pm`, when `on Saturday`, your link `volunteer.ankitdc.org/v/example`. A test checks every fill-in in `EMAILS_KINDS` has an entry.
- Test: `tests/appsScript/emails.test.ts`

**Interfaces:**
- Consumes: `emailsReadTemplates`, `emailsRender`, `fillWelcome`, `mailAllowed`.
- Produces: `emailsTestDraftEdit_(e) → boolean` (true when it handled the edit).

Behaviour: on the `Email templates` tab, an edit that sets a cell in the column headed `Test draft` to TRUE on a row whose column A key ends in ` subject` builds that email (Welcome via `fillWelcome`, the rest via `emailsRender`) with `EMAILS_EXAMPLE_VALUES`, creates a Gmail draft to `Session.getEffectiveUser().getEmail()` (through `mailAllowed`, with `htmlBody` and `from` when set), subject `Test: ` + subject, then sets the cell back to FALSE. Any other edit returns false and does nothing.

- [ ] **Step 1: Failing tests:** `ticking Test draft on a subject row makes one draft and clears the box`; `unticking does nothing`; `ticking on a body row does nothing`; `a recipient the gate refuses gets no draft`; `other tabs are untouched`.
- [ ] **Step 2: Run** `npx vitest run tests/appsScript/emails.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** again, then the full gate. Expected: PASS.
- [ ] **Step 5: Commit** on `claude/agy-contact-emails`; report `RESULT: done`.

### Task 4: Sandbox trial (worker `contact-emails-sandbox`, under the lock)

- [ ] **Step 1:** Take the lock. `clasp pull` the Sandbox copy script into a new dated folder; confirm its script ID is not Live's; copy in the Task 1 to 3 script files; diff shows only those changes; `clasp push`.
- [ ] **Step 2:** On the Sandbox Email templates tab (Python tool or the Sheets API with the vhq-audit service account): add the `Test draft` tick-box column on every ` subject` row; wrap each preview formula so it strips the marks (`**x**` → `x`, word-edge `_x_` → `x`, `\*` → `*`). Add `**bold**`, `_italic_` and a three-line bullet list to one made-up template body.
- [ ] **Step 3:** Tick Test draft on each email row; report each draft made (no cell values). Set every email mode to Draft, run each email type once against made-up rows whose addresses are Dom's allowed test addresses; set every mode back to Off.
- [ ] **Step 4:** Put the template text back, return the lock with a History line, report.
- [ ] **Step 5 (this session):** Dom checks the drafts in HEY, Gmail and Fastmail on desktop and phone.

### Task 5: Live (this session; Dom's yes)

- [ ] **Step 1:** Merge the branch to `main` (the app's mark stripping deploys with it).
- [ ] **Step 2:** `clasp pull` in `~/Backups/volunteer-hq/script`, commit, copy in the script files, diff, `clasp push`. No manifest change. Email modes as they are.
- [ ] **Step 3:** Through the Sheets connector: add the `Test draft` column and the mark-stripping preview formulas, as proven on the Sandbox; add the `from name` row with a readable label in column B and column C left blank for Dennis to fill.
- [ ] **Step 4:** Confirm an edit trigger that calls the handler is installed on Live (`onEditWelcome` or `onEditEmails`). Tick Test draft on the Welcome row; the draft lands in the campaign Gmail. Tell Dennis where to look.
