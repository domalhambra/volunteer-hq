# The Email templates tab

_Historical record (2026-12-07): the workbook Problems tab was renamed Needs Attention on 2026-12-11 (see `docs/decisions.md`)._

Status: approved by Dom, 2026-12-07. Layout and clicks: the mockup `docs/superpowers/mockups/2026-12-07-email-templates-tab/` (parity notes beside it). This spec owns the rules and the words.

## Intent

Dennis relies on the workbook more than on the app. Today the words of every email the app writes live in code, and the only part Dennis can change (the "Before your shift" list and the campaign contact) sits behind Settings › Words in emails, which he has not opened. Dom (2026-12-07): keep every email as a whole template on a workbook tab that Dennis edits as he likes; the app builds each email from it.

Success: Dennis changes a sentence in the workbook, and the next email the app writes for that step says it, with no session and no deploy. A mistake in the tab never sends a broken email: the app falls back to its own words and says so.

- **Goals.** Every email the app writes comes from the tab. Dennis can see how each one reads before it goes. A mistake is caught in the tab as he types, and on the app's Problems screen.
- **Non-goals.** The app still sends nothing (it writes, the organizer sends). No new emails, no new triggers: the 13 emails and their timing are as they are today. No rich text, no attachments. Texts (SMS) keep the app's words.
- **Anti-goals.** A typo that sends "Hi {frist name}" to a volunteer. A Bcc email to everyone that carries one person's link. A tab Dennis is afraid to touch (the review call, 6 December: the app was "too busy").

## Approaches

- **Whole emails in a workbook tab (picked, Dom).** One row for the subject and one for the whole email, per email; fill-ins in curly braces. Dennis edits where he already works. The if-this-then-that stays in the app by way of whole-line fill-ins (`{sheets line}`, `{with line}`).
- **Words in Settings (built in volunteer-hq#57).** Works, but Dennis does not open Settings, and it covers two blocks of words, not whole emails. Retired by this design.
- **Snippets only (the app keeps the email, the tab holds a few blocks).** Less to go wrong, but Dennis asked for whole emails ("Whole emails", Dom, 2026-12-07).

## The tab

The mockup is the authority for its look. In words:

- **Name and place.** `Email templates`, a green (typing) tab between Priorities and Problems. Optional: a workbook without it gets the app's own words for every email, as today.
- **Rows 1 to 3.** Title band with one sentence; what the colours mean; a "Jump to an email" dropdown and, beside it, the status line ("All 13 emails are ready" or "1 email needs a look: <name>").
- **Per email, four rows:** a head row (number and name in B, when it goes under it, the check in E), a Subject row, an Email row, a blank row.
- **Columns.** A, hidden: the row's key (below). B: labels. C, yellow: the subject or the whole email, as Dennis types it. D, grey: how it reads for a made-up volunteer, Jordan (a formula). E: the fill-ins this email can use, gold for a needed one, on the Subject row; the check on the head row.
- **Keys in column A.** `<key>` on the head row, `<key> subject` on the Subject row, `<key> email` on the Email row. The 13 keys: `setup`, `sheets`, `booked`, `reminder`, `reminder-confirmed`, `reminder-place`, `report`, `changed`, `ask`, `free`, `link`, `runner`, `week`. The app finds rows only by these keys, so Dennis may move, add or colour rows freely, as long as column A goes with them.
- **The six Other emails** sit in a closed row group at the bottom.
- **The app reads column A and column C only.** It never writes to this tab: the check, the preview and the status line are formulas, so they answer as Dennis types.
- **Protection.** Columns A, B, D and E are protected with a warning (Dennis can override); C is not.

## Fill-ins

A fill-in is a name in curly braces. Matching ignores case and spaces at either end: `{ First Name }` is `{first name}`. A value is put in once and never read again for fill-ins, so a volunteer's name holding braces stays as typed.

| Fill-in | Becomes |
|---|---|
| `{first name}` | the volunteer's first name |
| `{shift}` | date, time, place and address, on up to four lines |
| `{place}` | the place. In the runner email: the drop-off place and the volunteer's address, each once, or "Ask me for the address." when there is neither |
| `{date}` | short date, as the subjects show it today |
| `{long date}` | the date as a body writes it today ("Thursday, December 4"). `ask` and `runner` only |
| `{day}` | weekday |
| `{time}` | start to end |
| `{start time}` | start only |
| `{when}` | "today", "yesterday", "on Saturday" or a date, as the report email words it today |
| `{your link}` | the volunteer's own page |
| `{yes or no link}` | where they say yes or no (their own page today) |
| `{form link}` | the group's Onboarding form address |
| `{sheets link}` | the sheets question for this booking |
| `{report link}` | the after-shift report for this booking |
| `{sheets line}` | how their sheets reach them, one line (`reminderSheetsLine`) |
| `{with line}` | "You'll be with Sky and Robin.", or nothing. A whole line: it goes on a line of its own |
| `{old shift}` | the shift before the change, on one line |
| `{new shift}` | "Now you're at:", a blank line and the shift on four lines; or, when the shift is called off, the one line saying so. The lead-in is part of the fill-in, so the called-off case reads right |
| `{week}` | Monday to Sunday ("Dec 14 to Dec 20") |
| `{free link}` | the Who is free page |
| `{volunteer}` | the volunteer's first name (runner email) |
| `{runner}` | the runner's first name |
| `{runs link}` | the runner's own page |
| `{sheets}` | how many sheets to drop off, as the runner email words it today ("40", or "some" when no count is known). `runner` only |
| `{schedule}` | the week's opening sentence and every shift that week, by day, as the app writes them today. The organizer's own note, typed on the page, still goes above the email |

Which email may use which, and which it needs, is the mockup's table, with three changes: `ask` may not use `{with line}` (its one-line email has no line to give it); the runner email covers a drop-off only, and a pickup request keeps the app's own words; and `ask` and `runner` may use `{long date}`, `runner` also `{sheets}`, so their default words read as today. It (`may` and `must` per email) and moves into code as one list (`src/lib/schedule/templates.ts`). A Bcc email (`reminder-place`, `free`) may use no personal fill-in.

## Building an email

1. Take the email's subject and body from the tab (as last read), or the app's own words when the check says so (below).
2. Put each fill-in in. A fill-in with no value for this send (`{with line}` when no one else is on, `{your link}` in a mirror group) takes its whole line out with it.
3. A line holding [square brackets] stays out of the email. It is kept as a held line, so the message card shows it in gold with "left out until filled in", as held lines show today.
4. No two blank lines in a row, none at either end (`compose`, as today).
5. Subject: one line; trimmed.

If any link fill-in the email uses has no value for this send (a mirror group has no links), that one email is written in the app's own words, which carry the reply-by-email lines in place of the link. Nothing is listed as a problem: the tab is right, the group is not yet live.

## The check

The app's rules, run on each read; the tab's column E formula runs the same rules as Dennis types. In order, the first that applies:

| Check | Tone | Words in the tab |
|---|---|---|
| Subject or email blank | red | Blank. The app uses its own words for this email until it is filled in. |
| A fill-in the app does not know | red | The app does not know {x}. Check the spelling against the list. Until then it uses its own words. |
| A fill-in this email may not use (Bcc emails: any personal one) | red | {x} does not fit this email. Until it is taken out, the app uses its own words. (Bcc: This one goes to everyone in Bcc, so it cannot use {x}.) |
| A many-line fill-in in the subject (`{shift}`, `{new shift}`, `{schedule}`) | red | {x} is several lines, so it cannot go in the subject. Until it is moved, the app uses its own words. |
| A needed fill-in missing | red | Needs {x}: it is the link the volunteer taps. Until it is back, the app uses its own words. |
| Lines in [square brackets] | amber | The app uses this. N lines in [square brackets] stay out of the email until filled in. |
| None | green | The app uses this email. |

Red means the app uses its own words for that email, everywhere it writes it, until a read finds it fixed. A missing tab is not a problem. A tab with an email's rows missing (no key in column A) counts as red for that email.

## Where the app tells

- **Problems screen:** one line per red email: "Email templates: <name> uses the app's own words." and what kind of mistake, without the text Dennis typed (the tab's own check names the exact fill-in). It goes when a read finds it fixed.
- **Workbook page:** "Email templates: read, 13 emails, N need a look", or "No Email templates tab: the app uses its own words."
- Logs carry the group, the key and the check's kind, never a subject or a body.

## Reading

- The tab is read with every read of the group's workbook (mirror and synced alike), with the read-only scope. A synced group's change reaches the app at the next minute check that sees the workbook changed, so within 15 minutes, as the tab's first row says.
- What was read is kept per group in a new table, `email_template` (`org_id`, `source_key`, `subject`, `body`, `tone`, `check`), replaced whole on each good read. A read without the tab empties it. A failed read leaves it as it was.
- `import_run.columns` records that the tab was found (keys only).

## Settings › Words in emails

Retired. The section and Mark approved leave Settings. The `org` columns `before_shift_words`, `before_shift_ready`, `day_contact_words` and `day_contact_ready` stay one release, unused, then go in a migration. The app's own words (the fallback) keep Dennis's default list. With approval gone, only its [bracketed] lines are held; today an unapproved list holds every line. When the tab is built, any words already saved in Settings go into it (the session checks with the read-only role; as of 2026-12-07 none are saved).

## Making the tab

The app never adds a tab. After the app ships, a session builds it on Dom's word with the Sheets API: the rows and colours of the mockup, the 13 emails filled with the app's own words, generated from the code, not copied from the mockup, whose sample words differ in places (so nothing changes on the first read), the column D and E formulas, the row 3 status formula, the row group, and the protections. The dropdown's jump needs a small Apps Script (`onEdit`) that Dom pastes once; until then the status line's links jump. The session then checks that a read finds all 13 emails green or amber.

## Builder's calls

- The column D and E formulas: any formulas that give the same answers as the app's check on the test cases below.
- How the 13 builders in `src/lib/schedule/messages.ts` take a template: one renderer that each builder calls with its fill-in values, the current code kept as the own-words fallback.
- Fill-in values come from what each builder already computes; none is new data.
- The tab needs its own reader: it is found by keys in column A, not by a header row, so `locate()` does not fit it. Check that the workbook fetch includes a tab outside `TABS`.
- `email_template` is written inside the read's transaction, so a failed read leaves it as it was.
- A key found twice: the first row wins. `{}` or a lone brace counts as an unknown fill-in. Cell text: carriage returns stripped, each line trimmed at the end.
- [Square brackets] in a subject are not checked; the subject goes as typed.
- The mockup's check has the many-line subject rule since its 2026-12-07 revision (`parity.md`).

## Tests

- Rendering: each fill-in; case and spaces; a value holding braces; a whole-line fill-in with no value; a bracket line held; blank lines collapsed; a missing needed link in a mirror group uses the app's own words.
- The check: every row of the table, in order, and the Bcc rule.
- Reading: a fixture workbook with the tab (made-up words only) fills `email_template`; rows moved and rows added between emails still read; a missing key is red; a workbook without the tab empties it; a failed read keeps it.
- Every builder: with no tab, its email is unchanged from today (the existing message tests pass untouched); with the tab's default words, the same.
- Problems and Workbook page lines.

## Tasks

1. `src/lib/schedule/templates.ts`: the email list (keys, names, `may`, `must`, Bcc), the renderer and the check, with tests.
2. Reader: the optional `Email templates` tab in `src/lib/workbook/shape.ts` and a parser in `src/lib/workbook/tabs/`; the `email_template` table and migration; filled on each read in `src/lib/server/mirror/run.ts`. Tests.
3. Builders: each email in `src/lib/schedule/messages.ts` takes its group's template when green or amber. Callers pass the group's templates. Tests.
4. Problems screen and Workbook page lines.
5. Retire Settings › Words in emails (the page, its actions, `dennisWords` callers).
6. Docs: handbook (a section for Dennis on the tab), decisions, `docs/README.md` row, architecture module map.
7. Ship, then build the live tab (Making the tab) and check the read.
