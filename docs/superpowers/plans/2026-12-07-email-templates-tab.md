# Email templates tab Implementation Plan

_Historical record (2026-12-07): the workbook `Problems` tab was renamed `Needs Attention` on 2026-12-11 (see `docs/decisions.md`)._

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every email the app writes is built from the workbook's Email templates tab when it is there and checks out, and from the app's own words otherwise.

**Architecture:** A pure module (`src/lib/schedule/templates.ts`) holds the email list, the default words, the renderer and the check. The reader reads the optional tab the way it reads the optional Home data tab, keeps the emails in a mirrored table and reports red ones as read problems, which the Problems screen already lists. Each message builder takes its group's template and falls back to today's code.

**Tech Stack:** SvelteKit (Svelte 5), Drizzle on Neon Postgres, PGlite and Vitest for tests.

**Spec:** `docs/superpowers/specs/2026-12-07-email-templates-tab-design.md`. Mockup: `docs/superpowers/mockups/2026-12-07-email-templates-tab/`.

## Global Constraints

- Real volunteer data never enters the repo: fixtures use made-up names, places and links.
- Never log a cell value: no subject, body or typed fill-in name in a log. Logs carry the group, the key, the check's kind and counts.
- Every query on a group table goes through `forOrg`. The new table carries `org_id`.
- The app never writes to the Email templates tab; it is read with the read-only scope.
- The app sends no email and no text. Texts (SMS) keep the app's own words.
- Interface words: no em dashes, no gendered pronouns. Tokens only, no hex, in app styles.
- No model identifier in any commit, pull request or file.
- `npm test`, `npm run check` and `npm run build` pass before each commit.
- The Problems screen names the email and the kind of mistake, never the text Dennis typed (the tab's own check shows the exact fill-in).
- Tab name `Email templates`. The 13 keys: `setup`, `sheets`, `booked`, `reminder`, `reminder-confirmed`, `reminder-place`, `report`, `changed`, `ask`, `free`, `link`, `runner`, `week`. Column A holds `<key>`, `<key> subject`, `<key> email`; the app reads columns A and C only.

## Review Focus

1. Dennis types `{First Name}` or `{ first name }`: it fills in as `{first name}` does.
2. Dennis deletes the `{yes or no link}` line from the not-confirmed reminder: the app writes that email in its own words and the Problems screen says so; no volunteer gets a reminder with no way to answer.
3. Dennis drags an email's rows to another place or adds a note row between emails: the read still finds every email by column A.
4. A Bcc email (`reminder-place`, `free`) with `{first name}` typed in: red, own words, never one person's name or link in a Bcc email.
5. The tab removed or renamed: every email goes back to the app's own words with no problem listed, and the next read with it back picks it up.

Each has a test in the task that owns the code (Tasks 1 and 2).

---

### Task 1: The email list, the renderer and the check

**Files:**
- Create: `src/lib/schedule/templates.ts`
- Test: `tests/schedule/templates.test.ts`

**Interfaces:**
- Produces:
  - `type TemplateKey` (the 13 keys) and `EMAILS: Record<TemplateKey, { name: string; may: FillIn[]; must: FillIn[]; bcc: boolean }>`, with `may` and `must` from the mockup's `STEPS` (`index.html`), changed per the spec: `ask` has no `with line`; `runner` is drop-off only.
  - `type FillIn` (the 23 names in the spec's table), `MANY_LINE: FillIn[]` = `['shift', 'new shift', 'schedule']`, `LINK_FILL_INS: FillIn[]` = `['your link', 'yes or no link', 'form link', 'sheets link', 'report link', 'free link', 'runs link']`.
  - `type Template = { subject: string; body: string }`.
  - `type Check = { tone: 'green' | 'amber' | 'red'; kind: 'ok' | 'held' | 'blank' | 'unknown' | 'unfit' | 'subject-lines' | 'needs' | 'missing'; fillIn?: string; held?: number }`.
  - `checkTemplate(key: TemplateKey, t: Template | null): Check` (null: `missing`, red).
  - `renderTemplate(t: Template, values: Partial<Record<FillIn, string | null>>): { subject: string; body: string; lines?: Line[] } | null`: null when any link fill-in the template uses has no value (the caller then uses its own words).
  - `usable(c: Check): boolean`: green or amber.
- Consumes: `Line` and `compose` behaviour from `src/lib/schedule/messages.ts` (export `compose` from there so the renderer reuses it).

- [ ] **Step 1: Write the failing tests** in `tests/schedule/templates.test.ts`:
  - `checkTemplate` returns, in this order of precedence: `blank` for an empty subject or body; `unknown` with `fillIn: 'frist name'` for `{frist name}`; `unknown` for `{}` and for a lone `{`; `unfit` for `{your link}` in `free`; `unfit` for `{first name}` in `reminder-place`; `subject-lines` for `{shift}` in a subject; `needs` with `fillIn: 'yes or no link'` for a `reminder` body without it; `held` with `held: 2` for two [bracketed] lines; `ok` otherwise. `checkTemplate('booked', null)` is `missing`, red.
  - Matching ignores case and end spaces: `{ First Name }` checks `ok` and renders as `{first name}`.
  - `renderTemplate`: a value holding `{place}` is not filled again; `{with line}` with a null value takes its line out; a `[bracket]` line is in `lines` with `held: true` and not in `body`; no two blank lines in a row and none at either end; a subject is trimmed to one line; a template using `{your link}` with `your link: null` returns null.
- [ ] **Step 2: Run** `npx vitest run tests/schedule/templates.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `src/lib/schedule/templates.ts`. Fill-ins are found with one pass of `/\{([^{}]*)\}/g`, names normalized with trim and lower case; values are put in with a single `replace` callback so a value is never scanned again. A lone brace is found with `/[{}]/` on the text left after removing matched fill-ins.
- [ ] **Step 4: Run** the test file. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Templates: the email list, the renderer and the check"`.

### Task 2: Read the tab, keep it, report red emails

**Files:**
- Create: `src/lib/workbook/tabs/emailTemplates.ts`, migration `drizzle/0032_email_template.sql` (from `npx drizzle-kit generate`)
- Modify: `src/lib/server/mirror/fetch.ts` (fetch the optional tab, beside Home data), `src/lib/workbook/read.ts` (`emailTemplates` on the read result, beside `homeData`; red checks as problems), `src/lib/server/db/schema.ts` (table `email_template`), `src/lib/server/mirror/store.ts` (a mirror batch, as `count_source`), `src/lib/words.ts` (problem words)
- Test: `tests/workbook/emailTemplates.test.ts`, `tests/mirror/emailTemplates.test.ts`

**Interfaces:**
- Consumes: `checkTemplate`, `EMAILS`, `TemplateKey` (Task 1).
- Produces:
  - `EMAIL_TEMPLATES = { name: 'Email templates' }` and `readEmailTemplates(grid: Grid): { key: TemplateKey; row: number; subject: string; body: string }[]`: for each key, the column C text of the first row whose column A is `<key> subject` and of the first whose column A is `<key> email`; a key with either row missing is left out. Cell text: `\r` stripped, each line's end trimmed. Column A matched with trim and lower case.
  - Read result field `emailTemplates?: ...` (absent when the tab is absent).
  - Table `email_template`: `org_id`, `source_key` (the key), `source_row`, `sheet_id` (null), `subject`, `body`, `tone`, `check` (the `Check.kind`). Mirrored like `count_source`: replaced whole on a good read, emptied by a read without the tab, untouched by a failed read.
  - For each key not usable (including `missing` when the tab is there): one read problem on tab `Email templates`, the head row (or row 1 when missing), `kind` = `template-<check kind>`, `column` = the email's name. Problem words in `src/lib/words.ts`, one per kind, each saying the app uses its own words for that email and what to fix, for example `template-needs`: "This email is missing a fill-in it cannot go without, such as the link a volunteer taps. The app uses its own words for it until the link is back." No typed text in the words.

- [ ] **Step 1: Write the failing tests.**
  - `tests/workbook/emailTemplates.test.ts`: a made-up grid with all 13 keys reads 13 emails; rows moved, and a note row added between two emails, still read all 13; `{key} subject` found twice: the first wins; `\r\n` becomes `\n`; a grid missing `ask email` reads 12.
  - `tests/mirror/emailTemplates.test.ts` (PGlite, as `tests/workbook/homeData.test.ts` and the mirror tests seed groups): a read with the tab fills `email_template` with 13 rows; a read with one red email lists one problem with `kind` starting `template-` and `column` the email's name; a read without the tab empties the table and lists no template problem; a failed read (fetch returning `google-error`) leaves the table as it was. Assert no `console.log` or `console.error` call carries a subject or body string.
- [ ] **Step 2: Run** both files. Expected: FAIL.
- [ ] **Step 3: Implement** the reader, fetch, schema, migration (`npx drizzle-kit generate`, then rename the file to `0032_email_template.sql` (renumbered from 0030 when main took 0030 and 0031) and its journal tag to match), store batch, problems and words.
- [ ] **Step 4: Run** both files, then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Read the Email templates tab and list red emails on Problems"`.

### Task 3: Default words, and builders that take a template

**Files:**
- Modify: `src/lib/schedule/templates.ts` (`defaultTemplates`), `src/lib/schedule/messages.ts` (each builder), `src/lib/server/app/outbox.ts`, `src/routes/(app)/people/ask-free/+page.server.ts`, `src/routes/(app)/petition/plan/+page.server.ts`, `src/routes/(app)/messages/link/+page.server.ts`, `src/routes/(app)/week/email/+page.server.ts`, `src/routes/(app)/refill/ask/+page.server.ts`
- Create: `src/lib/server/app/templates.ts`
- Test: `tests/schedule/templateDefaults.test.ts`; existing `tests/schedule/messages.test.ts` passes unchanged

**Interfaces:**
- Consumes: Task 1, and the `email_template` table (Task 2).
- Produces:
  - `defaultTemplates(group: string): Record<TemplateKey, Template>`: today's words for each email, written with fill-ins, the group's name written into the text (there is no `{group}` fill-in). No group name is hard-coded in the repo; the live tab is seeded from `defaultTemplates` called with the live group's name.
  - `groupTemplates(db: Db, orgId: string): Promise<Partial<Record<TemplateKey, Template>>>`: the usable rows only, through `forOrg`.
  - Each builder in `messages.ts` gains an optional `template?: Template | null`. When given, it renders with its fill-in values; when the render returns null, or no template is given, it runs today's code. The fill-in values each builder passes are the spec's table, from what it already computes (`first(o.name)`, `block(o.shift)`, `reminderSheetsLine`, the partners line, the links). `ask` passes no `with line`. `runnerRequest` uses its template only for a drop-off. `theWeek` puts the organizer's typed `extra` above the rendered body, and `{schedule}` is its opening sentence plus the days. `{new shift}` includes "Now you're at:" and a blank line, or is the called-off line. `{when}` uses `shiftDayWords` with the builder's `today`.
  - The Before your shift list and contact: with approval retired (Task 5), the own-words fallback holds only [bracketed] lines. `booked`, `reminder` and `placeReminder` keep taking the default list from `dennisWords.ts`, called with `ready: true`.

- [ ] **Step 1: Write the failing test** `tests/schedule/templateDefaults.test.ts`: for each of the 13 builders, with made-up facts, in a live group (links given) and a mirror group (links null), the message built with `template: defaultTemplates(group)[key]` has the same `subject`, `body` and `lines` as the message built with no template. One case per builder with a changed template (a different first line) shows the change. A `reminder` template without its link line and the app's check red is never passed (caller test in Step 5).
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** `defaultTemplates` and the builders' template path. Where today's code differs between live and mirror (reply lines in place of links), the template path returns to today's code by way of the null render, so the defaults need only the live wording.
- [ ] **Step 4: Run** it and `tests/schedule/messages.test.ts`. Expected: PASS, the existing file untouched.
- [ ] **Step 5: Wire the callers**: each caller loads `groupTemplates` once per request or run and passes `template: templates[key]`. Add a test in `tests/app/` (seeded group, `email_template` rows inserted directly) that the booked message on Messages uses a changed template, and that a red row in the table (tone `red`) is not used.
- [ ] **Step 6: Run** `npm test`, `npm run check`. Expected: PASS.
- [ ] **Step 7: Commit** `git commit -m "Build each email from the group's template, or the app's own words"`.

### Task 4: The Workbook page line

**Files:**
- Modify: `src/routes/home/connect/+page.server.ts`, `src/routes/home/connect/+page.svelte`
- Test: a case in `tests/routes/connect.test.ts`

**Interfaces:**
- Consumes: `email_template` (Task 2).
- Produces: one line under the read status: "Email templates: 13 emails read, N need a look." (N from rows with tone red, plus keys with no row while any row exists; "all ready" when 0), linking to Problems when N > 0; or "No Email templates tab. The app uses its own words." when the table is empty.

- [ ] **Step 1: Write the failing test**: the page load returns the line's counts for a group with 13 rows and 1 red, and for a group with none.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement.** Body text 18px or larger; the link is the only control.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Workbook page: how the Email templates tab read"`.

### Task 5: Retire Settings › Words in emails

**Files:**
- Modify: `src/routes/(app)/settings/+page.server.ts`, `src/routes/(app)/settings/+page.svelte`, `src/lib/server/app/settings.ts`, `src/lib/server/app/outbox.ts` (`dennisWords(org)` callers), `src/lib/schedule/dennisWords.ts`
- Delete: `tests/app/dennisWordsSettings.test.ts`
- Modify test: `tests/schedule/dennisWords.test.ts`

**Interfaces:**
- Produces: `dennisWords()` with no argument: the default list and contact, held only on [brackets]. The `org` columns stay, unread (the migration that drops them is the next release's).

- [ ] **Step 1: Update** `tests/schedule/dennisWords.test.ts`: a default line without brackets is not held; one with brackets is.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement**: remove the Settings section and its actions, the `org`-words reads, and the Settings test file.
- [ ] **Step 4: Run** `npm test`, `npm run check`, `npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Retire Settings words: the Email templates tab holds them"`.

### Task 6: Docs

**Files:**
- Modify: `docs/handbook.md` (a section for Dennis: the tab, the colours, fill-ins, the check, what happens with a mistake), `docs/decisions.md` (a 2026-12-07 section: whole emails in the workbook, why; Settings words retired), `docs/architecture.md` (module map: `templates.ts`, `tabs/emailTemplates.ts`, `email_template`), `docs/README.md` (a row for this plan), `docs/changing-things.md` (changing an email's default words: `defaultTemplates`)

- [ ] **Step 1: Write** the docs.
- [ ] **Step 2: Run** `npm test` (the docs check). Expected: PASS.
- [ ] **Step 3: Commit** `git commit -m "Docs: the Email templates tab"`.

### Task 7: Ship, build the live tab, check the read (session, on Dom's word)

Not app code. After the pull request merges and the deploy is ready:

- [ ] **Step 1:** Print the seed with a script run in the session, not committed: the 13 subjects and bodies of `defaultTemplates` for the live group's name, subjects and bodies.
- [ ] **Step 2:** With the Sheets API, add the `Email templates` tab between Priorities and Problems: the mockup's rows, colours, hidden column A with the keys, the seeded column C, the column D preview formulas (fill-ins swapped for Jordan's made-up values, [bracket] lines dropped), the column E fill-in lists and check formulas, the row 3 status formula, the Other emails row group, warning protections on A, B, D and E. Prove the formulas on a copy of one email first.
- [ ] **Step 3:** The Jump to dropdown needs `onEdit`, and the workbook's script project already has one (it logs Home's typed counts to Home data); a project holds only one. Ask Dom for the script's current text, add the jump inside the existing `onEdit` (one branch: an edit to the Email templates dropdown cell moves the cursor to that email's head row), and give the whole function back to paste. Check after: a typed count on Home still logs a Home data row.
- [ ] **Step 3a:** Bring the mockup in line with the spec: its `check()` gains the many-line subject rule, `ask` loses `{with line}`, `{new shift}` carries its lead-in, and its sample words match `defaultTemplates`. Note it in `parity.md`.
- [ ] **Step 4:** After the next read, check with the read-only role: 13 rows in `email_template`, none red; no template problem listed. Log counts only.
- [ ] **Step 5:** Check one email end to end: change one word in the tab's `booked` email, wait for the read, see it in the next You're booked message on Messages; change it back.
