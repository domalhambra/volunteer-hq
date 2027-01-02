# Changing things

Each section names the file to edit, the test that judges it, and the check that proves it. Read the spec first when one governs.

## Change the home page

- Edit `src/routes/+page.svelte`.
- The test is `tests/smoke.test.ts`. Run `npx vitest run tests/smoke.test.ts`.
- Keep one primary action on the screen, body text at 18px or larger, and no em dashes.

## Change the database

- Edit the tables in `src/lib/server/db/schema.ts`. A table that holds a group's data needs an `org_id` column, or `forOrg` refuses it.
- Run `npm run db:generate`. It writes a new migration into `drizzle/`. Read the SQL, and never edit a migration that has shipped.
- The production build applies new migrations before it builds (`scripts/migrate.mjs`), so keep every migration additive: the old code runs until the new build goes live. Deploy previews skip them. The Sandbox's published deploy is locked, so its old code keeps running: after merging a migration that drops or renames a column, redeploy the Sandbox.
- Fallback: `MIGRATE=1 DATABASE_URL=... node scripts/migrate.mjs` applies them from a laptop. The test is `tests/scripts/migrate.test.ts`.
- Every query goes through `forOrg(db, orgId)`. Do not import a table into a route or a loader.
- The test is `tests/db/scoping.test.ts`. It builds a fresh in-memory database from `drizzle/`, so a broken migration fails there.

## Change how a read is stored

- Edit `src/lib/server/mirror/store.ts`. A new mirrored table needs a table in `src/lib/server/db/schema.ts` with `org_id`, `source_key`, `source_row` and a unique index on `(org_id, source_key)`, plus one entry in `mirrorBatches`.
- The test is `tests/mirror/store.test.ts`. Run `npx vitest run tests/mirror/store.test.ts`.
- Never log a cell value, and never pass on the driver's error: its message holds the query's parameters.

## Change a screen

- The signed-in pages are under `src/routes/(app)/`, the pages with no sign-in under `src/routes/(public)/`. Each page's load reads through a module in `src/lib/server/app/`; a route never imports a table.
- A page that changes something guards its action with `changer` from `src/lib/server/app/guard.ts`, so mirror mode answers 403. Add the action to the list in `tests/routes/app.test.ts`, which proves every change is refused before the move and works after it.
- Look at it with the local preview: `VHQ_DEV=seeded npm run dev`, then open `/schedule`. `?as=viewer` signs in as a viewer; `?dev-move` moves the made-up group over. `VHQ_DEV=crowd` adds 200 made-up people and the records around them, to see the screens at scale and with edge cases. `VHQ_DEV=parity` adds the states a parity check of the calendar mockup needs: sheets in hand and on the way, a stuck run and a dropped shift (`seedParity` in `src/lib/server/dev.ts`). Every mode has the made-up links `/v/preview-link-for-a-made-up-volunteer-000000` (Avery), `...-000001` (Casey, a follow-up waiting) and `...-000002` (Blake, a runner); `parity` adds `...-000003` (Devon) and `...-000004` (Rowan); `crowd` adds `/v/preview-link-for-a-made-up-runner-000000` (Corin, a runner) and `/v/preview-link-for-a-made-up-late-dropoff-000000` (Bryn, a drop-off that has not come; `CASES` in `src/lib/server/devCrowd.ts`). The list is in the comment at the top of `src/lib/server/dev.ts`; a new link needs a token no other mode uses, or the first request fails.
- In a new worktree, run `npm ci` or copy `node_modules` in. Don't link to another worktree's: the type check gives hundreds of false errors, and the preview refuses the fonts.
- A volunteer action (a POST on `src/routes/(public)/`) must be safe to receive twice: the second press lands on the same page and writes nothing. `tests/routes/doubleSubmit.test.ts` presses each one twice; add a case there for a new action.
- Keep the interface rules in `CLAUDE.md`: information first, one primary action, body text 18px or larger, controls 36px or taller, no em dashes, no gendered pronouns.

## Change an email's default words

- The words the app uses when the tab is missing or red are `defaultTemplates` in `src/lib/schedule/templates.ts`. Edit them there. Which fill-ins an email may or must use is `EMAILS` in the same file.
- The tests are `tests/schedule/templates.test.ts` and `tests/schedule/templateDefaults.test.ts`. The equality tests in the second pin each default to the email the builder writes without a template, so a change to one and not the other fails.
- A live Email templates tab keeps its own copy of the words. Changing the default does not change what Dennis typed.

## Change what an email's marks do

- The marks are `**bold**`, `_italic_`, `- ` bullets and `[words](address)` links. The converter is `emailFormat` in `apps-script/welcome/Core.js`; the app strips the same marks in `stripMarks` in `src/lib/schedule/templates.ts`. The test is `tests/appsScript/emailFormat.test.ts`.
- The pattern for a typed link is in three places: `EMAIL_TYPED_LINK_RE_` in the converter, `LINK_RE` in the app (a test compares the two), and cell A3 of `Email templates`, in the hidden column, which the check cells (column E) and the previews (column D) read. Change all three together: `~/Backups/volunteer-hq/tools/apply_typed_links.py` first wrote the cell and its formulas.
- A line with any other [bracket] stays out of the email, so a new mark that uses brackets must be told apart from a note in all three places.

## Change how it looks

- Colors, spacing and type are custom properties in `src/lib/styles/tokens.css`. It is the only file in `src/` that holds a hex color. Change a value there; never type a hex in a page, a component or `materials.css`. A new color must be a Plateworks canon value.
- The materials (window, well, paper, the controls) and the shared classes are in `src/lib/styles/materials.css`. A page's own `<style>` block uses tokens only, with no fixed font, padding, margin or gap size.
- Controls are `src/lib/components/Button.svelte` (variants primary, action, row and quiet), `SwitchBank.svelte` (filter keys with counts) and `Stepper.svelte` (Earlier and Later). One primary action to a screen.
- The tests are `tests/components/controls.test.ts` and `tests/components/restyle.test.ts`. The second fails on any hex outside `src/lib/styles/tokens.css` and on fixed sizes in a page.
- Check at 390 px as well as wide: `document.documentElement.scrollWidth` must not pass `innerWidth`. A chart or table that has to scroll sideways sits in a wrapper with `tabindex="0"`, `role="region"` and an `aria-label` that names it, so a keyboard can scroll it.

## Change a petition chart or number

- The numbers are `petitionState` in `src/lib/server/app/petition.ts`. The pace, the in-hand history and the next 7 days come from dated rows (handoffs, checks, bookings); there is no table for them. Words for them are in `src/lib/schedule/petitionWords.ts`, and no word may say behind, late or short.
- The charts are in `src/lib/components/petition/` (`Gauge.svelte`, `PaceChart.svelte`, `WeekBars.svelte`, `PlaceBars.svelte`, `FactBar.svelte`), drawn by hand as SVG from `scale.ts`. Each is inside a named, keyboard-scrollable wrapper.
- The tests are `tests/components/petition.test.ts` and `tests/app/petition.test.ts`.

## Change how a handoff counts

- Edit the table `EFFECT` in `src/lib/schedule/handoffs.ts`, and `HANDOFF_KINDS` in `src/lib/server/app/petition.ts` for the words a kind writes. A row with `runner_key` is the runner's stock, not a volunteer's (C3). The match trims spaces and ignores case. Words not in the table count as neither sheets out nor sheets back.
- The words are the workbook's dropdown words; the old app words stay in the table as aliases, and "Turned in to campaign" is a record only. The test is `tests/app/petition.test.ts`. The table's reasons are in `docs/decisions.md`, under the information-first redesign, the Sheets tab and the Sheet log. The reader writes these words for each Sheet log step, in `src/lib/workbook/read.ts`; a test checks they are all in `HANDOFF_KINDS`.

## Change what the app writes to the workbook

- Shifts rows: `src/lib/server/app/book.ts` and `src/lib/server/sync/shiftCells.ts`. The Sheet log: `src/lib/server/sync/sheetLog.ts` (`stackCells` decides the cells, `syncStack` links, claims and writes). A buddy request: `saveBuddyRequest` in `src/lib/server/app/buddy.ts` stays in the app; the volunteer's Yes/No buddy preference updates `person.wants_buddy` and writes People Buddy via `queuePersonBuddyCell` in `src/lib/server/sync/buddyCell.ts` (falling back to Shifts Buddy via `queueWantsBuddyCell` only on older workbooks without People Buddy). A volunteer's typed delivery instructions on booking (`src/lib/server/app/sheetPlan.ts`), own-time requests (`src/lib/server/app/sheetRequest.ts`), or booked-shift edits also write People's exact `Drop-off instructions` column via `queuePersonDropOffCell` in `src/lib/server/sync/dropOffCell.ts` when that cell was blank on the last read. A People write puts back only the cells in `PEOPLE_FIELD` after a read (`Usual days`, `Usual times`, People Buddy, and People `Drop-off instructions`). Shifts Stack ID: `queuePlanCells` in `src/lib/server/sync/planCells.ts` for a plan's bookings that hold their spot (a cancelled or moved row keeps its ID; tests `tests/app/stackRebook.test.ts`), and `linkToOpenStack` in the same file for a reported booking of no stack (called from `putCount` in `src/lib/server/app/report.ts`; tests `tests/app/reportStack.test.ts`). Shifts Signatures reported, Status Went or No-show, and Worth going back and Report note (the report's place answer, `placeCells` in `src/lib/server/app/report.ts`): `queueOwnRow` in `src/lib/server/sync/outbox.ts`, and `queuePendingReports` in `src/lib/server/app/report.ts` (called from `src/lib/server/mirror/store.ts`) once a booking with a finished report's `pending_cells` learns its row ID; the tests are `tests/app/reportCells.test.ts`. Every write goes through the outbox, `src/lib/server/sync/outbox.ts`.
- Keep the rules: a row is found by its hidden ID; the app never appends a Sheet log row while an open one is left; it stamps a Sheet log row whose ID is blank, with uppercase letters and digits only (2026-12-13, audit row 19, superseding that part of W6); a write expects the row's identity cells (Circulator on the Sheet log) and is held when they changed; a cell someone typed is never written over; the "on" dates (Delivered on, Collected on), Drop-off/pickup scheduled and Signatures counted are never written, nor is Reported on shifts, a formula; Status is written only Went or No-show over Tentative or Confirmed.
- Imports run one way: `history.ts` imports nothing from `src/lib/server/sync/`, and the outbox imports neither `book.ts` nor the Sheet log writer.
- The tests are `tests/sync/sheetLog.test.ts`, `tests/sync/outbox.test.ts` and `tests/app/book-synced.test.ts`. Any new code that makes a Sheet log row must name its shift (or `'No shift'` for a standalone own-time request); the guard test is `tests/sync/sheetLogRowsNameShift.test.ts`. The rules are spec section 5.5 (W2 to W13) in `docs/superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md`.

## Change the sheets question or the report

- The volunteer's pages are `src/routes/(public)/v/[token]/sheets/` and `src/routes/(public)/v/[token]/report/`; the organizer's are `src/routes/(app)/people/[key]/sheets/` and `src/routes/(app)/people/[key]/report/`, with the forms `SheetsForm.svelte` and `ReportForm.svelte` in `src/lib/components/`.
- Own-time sheet requests: `src/lib/server/app/sheetRequest.ts`, its page `src/routes/(public)/v/[token]/request/`, the drop-off split in `src/lib/components/SheetsQuestions.svelte`, and shared `ReturnQuestion.svelte` / `CirculatorChecklist.svelte`; booking tags live in `src/lib/schedule/sheetsTag.ts`.
- The calendar file or Before your shift: `src/lib/schedule/ics.ts`, the one list in the Email templates booked template (its default `DEFAULT_BEFORE_SHIFT` in `src/lib/schedule/dennisWords.ts`; since the Dec 7 call neither the Booked screen nor the file shows it), the endpoint `src/routes/(public)/v/[token]/calendar.ics/+server.ts`, and the Booked screen in `src/routes/(public)/v/[token]/+page.svelte`.
- Saving: `src/lib/server/app/sheetPlan.ts` and `src/lib/server/app/report.ts`. Which open stack an answer joins is `openStack` in `sheetPlan.ts` (2026-12-10: an own-sheets answer skips a stack with a delivery planned for another booking); the tests are `tests/app/stackRebook.test.ts`. The words and the report's next screen: `src/lib/schedule/sheets.ts`. Who holds what: `src/lib/schedule/custody.ts`.
- The volunteer's follow-up (spec 6) has two pages and Check and send: Your shift (Did you go, with the signed-sheets questions) and The place (`STEPS` in `src/lib/schedule/followUp.ts`, 2026-12-12). The reveal of the place fields and the hiding of the signed-sheets questions after No are CSS only, in `src/routes/(public)/v/[token]/report/+page.svelte`. The fresh-start date `REPORTS_FROM` is in `followUp.ts`, with its copy `EMAILS_REPORTS_FROM` in `apps-script/emails/Core.js`. It keeps its answers in the address (`src/lib/schedule/followUp.ts`) and writes once, on Send (`sendReport` in `report.ts`) in one transaction and batch. The band on the scheduling link comes from `reportDue`.
- Report steps are untracked; only the finished report writes a history line. A save that touches several records shares one `change.batch`.
- The tests are `tests/app/sheetPlan.test.ts`, `tests/app/report.test.ts`, `tests/schedule/sheets.test.ts`, `tests/schedule/custody.test.ts`, `tests/schedule/followUp.test.ts` and the follow-up screens in `tests/routes/personLinks.test.ts`.

## Change a runner's Sheet runs

- The view is the Sheet runs branch of `src/routes/(public)/v/[token]/+page.svelte` (the switch, What you're carrying, the run calendar, the day's runs, the Done screen); its data is `runnerView` and the runner actions (`takerun`, `cantdo`, `whenwhere`, `carry`, `rundone`, `fromstock`) in `+page.server.ts`.
- The rules are in `src/lib/server/app/runner.ts`: `setWhenWhere`, `setCarrying` and `signedTotal`, `cantDo` with `giverFirst` and `personForOrganizer`, `openRunsNear` and `takeRun` (the pool). Who gave a run is set by `planRunIn` in `src/lib/server/app/petition.ts`.
- The calendar is `ShiftCalendar.svelte` with `kind="runs"`, fed by `runDays` in `src/lib/schedule/calendarMonth.ts`; the phone's day is `DaySheet.svelte`.
- The tests are `tests/app/runner.test.ts`, the Sheet runs block in `tests/routes/personLinks.test.ts`, `tests/schedule/calendarMonth.test.ts` and `tests/components/shiftCalendar.test.ts`.
- The preview's made-up runner is `/v/preview-link-for-a-made-up-volunteer-000002` (`seedRunner` in `src/lib/server/dev.ts`, after `?dev-move`).

## Change the pipeline

- Which stop a person is at: `stopOf` in `src/lib/schedule/pipeline.ts` (pure). The rows, keys and counts: `src/lib/server/app/pipeline.ts`. The page: `src/routes/(app)/pipeline/`. The marker on other screens: `StopDisc.svelte`, `StopStrip.svelte` and `NextStop.svelte` in `src/lib/components/`.
- A stop is derived from records and never stored. The late rules are `LATE` in `src/lib/schedule/custody.ts`.
- A job key opens over the page only with `data-job`; the rule is `isJobLink` in `src/lib/components/jobLink.ts`. Inside an open job, any link to a job page loads in the pop-up (`jobClick`), and the pop-up hides the page's own Back link and heading.
- The runner list (Who goes?) on the plan form and on Choose who picks up is one component, `src/lib/components/RunnerPicker.svelte`, fed by `runnerChoices` in `src/lib/server/app/planForm.ts`.
- The sheet badge (paper icon, large number, one colored edge) is `src/lib/components/SheetBadge.svelte`; its words for stop 2 and What you're carrying are in `src/lib/schedule/sheetBadge.ts`, tested in `tests/schedule/sheetBadge.test.ts`. No word may say behind, late or short.
- The tests are `tests/schedule/pipeline.test.ts`, `tests/app/pipeline.test.ts`, `tests/routes/pipeline.test.ts`, `tests/routes/stopMarker.test.ts` and `tests/routes/jobLinks.test.ts`.
- The stop key dropdowns (the panel under each key, and which key looks pressed) are tested in `tests/routes/pipelineDropdowns.test.ts`; each dropdown row's words are `peekFor` in `src/lib/server/app/pipeline.ts`.
- Check the page and a job dialog at 390 px: Escape closes the dialog and focus stays inside it.

## Change a booking rule

- Edit `src/lib/server/app/book.ts`. Every change runs in `inGroup` and writes a history line through `src/lib/server/app/history.ts`.
- The test is `tests/app/book.test.ts`: capacity, overlap, two bookings for the last spot, every state change, a move and Undo.
- A volunteer's started shift (B1) is `startedBooking` in `src/lib/server/app/volunteer.ts`, used by the per-shift pages and I'll be there; the hour before a shift (B2) is `src/lib/schedule/lastHour.ts`, read by the day rows, the Sheets step and the `sheets`, `book` and booked-shift `need` actions. The contact on the call card, refusals, the footer (`src/routes/(public)/+layout.server.ts`), and the page-head contact card on the scheduling page (`src/routes/(public)/v/[token]/+page.svelte`) and sign-up entry pages (`src/routes/(public)/join/[slug]/+page.server.ts`, `src/routes/(public)/join/[slug]/new/+page.server.ts`) is `groupContact` in `src/lib/schedule/contact.ts`, reading Settings with `CONTACT` as fallback. Tests: `tests/routes/round2Pages.test.ts`, `tests/schedule/lastHour.test.ts`.

## Change a message

- Edit `src/lib/schedule/messages.ts`. A message to more than one volunteer puts the addresses in Bcc. In mirror mode a message carries no answer link.
- The test is `tests/schedule/messages.test.ts`.

## Change who fits a spot, Who to call, or the open spots board

- The rule is `src/lib/schedule/fit.ts`; the lists are `src/lib/server/app/callList.ts`. Refill uses `usualOn` too, so the three never disagree.
- The pages are `src/routes/(app)/people/call/` and `src/routes/(app)/schedule/open/`. The Today board is `src/lib/server/app/today.ts`.
- The tests are `tests/schedule/fit.test.ts`, `tests/app/callList.test.ts`, `tests/routes/callPage.test.ts`, `tests/routes/openBoard.test.ts` and `tests/app/today.test.ts`.
- Keep it the same rule as the workbook's Home tab (sections 4 and 5): matched by day, booked at that time left out, staff left out.

## Change Home's signature numbers, the stages or the Home data tab

- The numbers are `src/lib/server/app/homeNumbers.ts`; the stages `src/lib/server/app/stages.ts`; the tab's parser `src/lib/workbook/tabs/homeData.ts`.
- **The headline on Home is `collectedOnHome`**: the counts typed on Home plus every **Signatures counted** on the Sheet log. It is collected, not verified. Every page under `/next` shows this one total (Overview, Counted on Today's Checklist and Signatures, and the goal on Settings). Never add signature checker results to it (they are part of the same signatures) or reports nobody has counted. `tests/next/collectedTotal.test.ts` works the headline out from the workbook's cells and fails if a page differs.
- **Before calling a launch or a change to these numbers done, open Home in the connected workbook and the Overview side by side.** The total, the goal and the still needed number must be the same. A page that loads with no error is not a check of its numbers.
- **Made-up rows never go in the Live database.** Use the Sandbox or the local preview. If a test ever needs Live, its list of rows to remove is kept in `~/Backups/volunteer-hq/`, not a temporary folder, and the test is not done until they are gone.
- `homeNumbers().total`, on the earlier pages, is the rule from before 2026-12-14 and can be higher than Home: each stack counted once (Signatures verified, else Signatures counted, else reported on its shifts), leaving out No-show, Cancelled and Rescheduled shifts, plus the counts typed on Home. Home's settings are found by typed keys in Home data column O. A starting point counts in no week.
- The Petition page's headline and the Today panel's signature line share one rule, `headlineOf` in `src/lib/server/app/homeNumbers.ts`: Home's total whenever Home has a count, else the handoffs (decision 5.1). The line is `signatureLine` in `src/lib/server/app/today.ts`.
- The Home data tab is optional. A workbook without it reads as before; a block whose headers are missing reads empty.
- The tests are `tests/app/homeNumbers.test.ts` and `tests/workbook/homeData.test.ts`.

## Change what counts as a row to fix

- The app's Rows to fix page and the workbook's **Needs Attention** tab are two sets of rules over the same rows. Change one and check the other. The app's are in `src/lib/workbook/tabs/places.ts`, `src/lib/workbook/match.ts` and `src/lib/workbook/read.ts`, with the words in `src/lib/words.ts`; the workbook's is one formula on Needs Attention.
- Run `scripts/rowsToFixCompare.mjs` on the Sandbox and on Live, before the change goes live and after. It only reads, and prints no cell's words. On Dom's Mac, `~/Backups/volunteer-hq/tools/rows_to_fix.sh live` (or `sandbox`) sets its keys; a second argument is the folder of the code to check. Exit 0 means the two agree.
- A row on one list only is a bug, or a difference to write down in `docs/decisions.md` and mark `appWider` in the script. New Needs Attention words for a shared rule need the same change in `SHARED_RULES` there.
- If Live has a shape of row the Sandbox lacks, add a made-up one to the Sandbox first.

## Change what needs the organizer

- Edit `src/lib/schedule/needs.ts`, and `src/lib/server/app/petition.ts` for the petition's items.
- The tests are `tests/schedule/needs.test.ts` and `tests/app/petition.test.ts`.

## Change a buddy request

The matching rule is `src/lib/schedule/buddy.ts`; the save, the person page line and the booking offer are `src/lib/server/app/buddy.ts`; the Updates item is `buddyNeeds` in `src/lib/server/app/needs.ts`. A volunteer never sees a name from People (spec section 9), and the Volunteer Scheduling Page has no friend box of its own (2026-12-09, D6): a volunteer names a buddy only through Want a buddy? at booking. Tests: `tests/schedule/buddy.test.ts`, `tests/routes/buddy.test.ts`, `tests/app/buddy-synced.test.ts`.

Want a buddy? at booking: the question is `src/lib/components/BuddyQuestion.svelte` (under its own `Want a buddy?` `h2` heading on `SheetsStep.svelte`), read by the `book` action in `src/routes/(public)/v/[token]/+page.server.ts` with neither radio checked by default unless carried in the current booking flow; People's Buddy column is `BUDDY_COLUMN` in `src/lib/workbook/shape.ts`, read by `src/lib/workbook/tabs/people.ts` and written by `queuePersonBuddyCell` in `src/lib/server/sync/buddyCell.ts` (falling back to Shifts' Buddy column via `queueWantsBuddyCell` only on older workbooks without People Buddy); without either column nothing is written and the app keeps the answer. Tests: `tests/app/wantsBuddy.test.ts`, `tests/routes/buddy.test.ts`, `tests/routes/haveSheets.test.ts`.

## Change the workbook spot builder

- Pure planning functions live in `apps-script/spots/Core.js`, Google Sheets handlers and `onOpen` live in `apps-script/spots/Main.js`, and the installable edit hook runs inside `onEditWelcome` in `apps-script/welcome/Main.js`.
- Never log cell values; log tab names, row numbers, counts, and error kinds only.
- The spec is `docs/superpowers/specs/2026-12-18-spot-builder-design.md`, and the test suite is `tests/appsScript/spots.test.ts`.

## Change what the workbook does on an edit

Two scripts run on every edit a person makes. `onEdit` does the small jobs at once: marking a shift Manual, reopening a cancelled spot, renaming a place on `Shifts`, the `Location` dropdown, the onboarding note, a `Home` count or section. It lives in the private script folder, not here. `onEditWelcome` in `apps-script/welcome/Main.js` does the emails and `Display Shifts`.

- Google stops `onEdit` at 30 seconds and `onEditWelcome` at 6 minutes. When `onEdit` was stopped, `onEditWelcome` ends by doing its small jobs (`vhqFinishStoppedEdit_`, in the private folder too), and logs `Small jobs: finished for` with the tab and row.
- A new small job must be safe to do twice, and to pick up after half of it was done. Add its column to `VHQ_FINISH_COLUMNS` and its call to `vhqRedoJobs_`.
- The tests are `tests/appsScript/emails.test.ts` here, and the edit tests in the private script folder.

## Change a place's repeating shifts

- Edit `src/lib/server/app/places.ts`. `extendShifts` keeps 28 days ahead; a future shift with people on it never follows a change by itself.
- The test is `tests/app/places.test.ts`.

## Change the privacy page or the terms

- Edit `src/routes/privacy/+page.svelte` or `src/routes/terms/+page.svelte`, and change the date under the heading.
- The privacy page must match what the app does. A change to sign-in scopes, cookies, the companies that handle data, or what is kept or deleted changes this page in the same pull request.
- Google's OAuth consent screen for `volunteer-hq-516605` links to `https://volunteer.ankitdc.org/`, `/privacy` and `/terms`. Moving either page breaks that.
- The test is `tests/routes/legal.test.ts`.

## Add an organizer or a viewer

- An organizer adds or removes people under Settings, "Who can sign in". The first organizer of a group is added by the operator, below.
- Sign in as an operator (an address on `OPERATOR_EMAILS`) and open `/admin`.
- Use "Create a group" for a new group, then "Add someone" with the group, the person's Google address and the role. The address is stored trimmed and lowercased.
- To make someone an operator, add the address to `OPERATOR_EMAILS` in Netlify environment settings and the macOS login Keychain.
- The tests are `tests/auth/session.test.ts` and `tests/auth/access.test.ts`.

## Add or change an environment variable

- Add the name, with no value, to `.env.example`.
- Set the value in Netlify environment settings and in the macOS login Keychain. Never put it in a file.
- Add the name to the Delivery section of `docs/architecture.md`.

## Change a document

- Edit the file. If it is new, add a row to `docs/README.md`.
- Quote only paths that exist. Describe a future file in words.
- Run `python3 scripts/docs_check.py --require docs/architecture.md --require docs/changing-things.md --require docs/decisions.md --require PROJECT_CHARTER.md`. It must exit 0.

## Record a decision

- Add a row under today's date in `docs/decisions.md`, with the decision, why, and the source.
- Mark a reversed decision superseded. Do not delete it.
- If the decision binds more than this repo, also record it in `plateworks-session-log`.

## Verify before a commit

- Run `npm test && npm run check && npm run build`. All three must pass with clean output.
- A full `npm test` waits for the machine-wide lock first (`tests/setup/suiteLock.ts`), so only one full suite runs on the Mac at a time, and each run uses at most 4 cores (`VHQ_TEST_WORKERS` changes that). A run that names files, such as `npx vitest run tests/schedule/wards.test.ts`, skips the lock: use one while you work and the full suite once before a commit. Do not make the lock folder by hand; `npm test` takes and gives it back. A lock whose process is gone, or older than 30 minutes, is cleared. `VHQ_SUITE_LOCK=off` skips the lock. The test is `tests/setup/suiteLock.test.ts`.
- Read the spec section that governs the change: `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md`.

## Change the workbook's live script

The workbook's Apps Script is not deployed by a merge. It is one script project bound to the live workbook, and it is reached with clasp from a folder outside this repo.

- **Where it lives:** `~/Backups/volunteer-hq/script` on Dom's Mac is linked by clasp to the live project, with its own git history (commits named `checkpoint: ...`) and its own tests (`node --test tests/*.test.mjs`). This repo holds no clasp project file on purpose; never create one here.
- **Two homes for the code:** `apps-script/spots`, `apps-script/emails` and `apps-script/welcome` here are the source for six files in that folder, named by joining the folder and file name (`apps-script/spots/Core.js` is SpotsCore there, `apps-script/welcome/Main.js` is WelcomeMain). Five files live only in that folder: Code (the sheet's simple `onEdit`), Blast, NewNote, SetupCopy and SetupCopyRun.
- **To read or compare live:** run `clasp clone <script id>` into a scratch folder and diff it against the folder and against `apps-script/`. Check `git status` in the folder before a `clasp pull` there: a pull overwrites uncommitted files.
- **To put a change live:** merge here first, and wait for the app's deploy when the change needs the app to know a new header or word. Copy the changed files into the folder under their names there, run its tests, `clasp push`, check one real edit in the workbook, then commit in the folder.
- **After a change to a tab's columns, cell formats or entry rules:** run `~/Backups/volunteer-hq/tools/format_check.py` on the Sandbox and on Live. It only reads. It lists the cells whose number format makes Google refuse a correct entry, such as a tick box in a plain-text cell. Then click three rows by hand on the Sandbox: an old one, the newest one and a blank one. A value written by a script skips the entry rule, so it proves nothing.
- **Order for a header rename:** the scripts and the app learn the new name first (keeping the old as an alias), then the header is renamed in the workbook.
- Only Dom or a session he has asked puts a change live. A worker never does.

## Deploy

A merge to `main` deploys to Netlify. The first deploy is `runbooks/first-deploy.md`; checking a workbook before an organizer connects it is `runbooks/rehearse-a-workbook.md`.

## Change the signature-collecting instructions

- The words are in `src/lib/components/CollectingHelp.svelte`, shown on the sign-up link, the Volunteer Scheduling Page and the Booked screen while the petition is on.
- The You're booked emails, on the workbook's Email templates tab, say much the same in their own words. When a rule changes, change both.
- Never change `COLLECTING_ID` in `src/lib/schedule/collecting.ts`: emails already sent link to it.
- A form on the sign-up link's find step needs its own `action`. Without one, the browser carries `#before-you-collect` through Continue, and the person's page opens at its foot.
- The tests are the last block of `tests/routes/join.test.ts` and of `tests/routes/ownLink.test.ts`.

## Change the priority star on the volunteer pages

<<<<<<< HEAD
- The design is `docs/superpowers/specs/2026-12-10-priority-shift-prominence-design.md` (building on `docs/superpowers/specs/2026-12-09-volunteer-priority-star-design.md`). Two ticks count for volunteers (`docs/superpowers/specs/2026-12-21-shifts-priority-column-design.md`): `shiftPriority` (Pinned Priority on Shifts, called Priority shift until 2026-12-30) and `placePriority` (Priority on Places), set by `publicShift` in `src/lib/server/app/volunteer.ts`. `spotMatches` in `src/lib/schedule/spotFilter.ts` lifts an open shift ticked on Shifts past the ward filter.
- The words and order are in `src/lib/schedule/priorities.ts` (`PRIORITY_ONLY_LEGEND`, `isVolunteerPriority`, `placeIdentity`, `volunteerDayOrder`); the place blocks and the group headings are `src/lib/schedule/dayGroups.ts`. The priority-only legend line is `src/lib/components/PriorityLegend.svelte`.
- The sign-up page's list is `src/lib/components/OpenSpots.svelte`. The scheduling link's day rows are `dayRows` in `src/lib/schedule/ownLink.ts`, its calendar days `comingDays` in `src/lib/schedule/calendarMonth.ts`, drawn by `src/lib/components/ShiftCalendar.svelte` and `src/routes/(public)/v/[token]/+page.svelte`.
=======
- The design is `docs/superpowers/specs/2026-12-10-priority-shift-prominence-design.md` (building on `docs/superpowers/specs/2026-12-09-volunteer-priority-star-design.md`). Two ticks count for volunteers (`docs/superpowers/specs/2026-12-21-shifts-priority-column-design.md`): `shiftPriority` (Pinned Priority on Shifts, called Priority shift until 2026-12-30) and `placePriority` (Priority on the shift's own Places row, `where.priority` from `describeShifts`), set by `publicShift` in `src/lib/server/app/volunteer.ts`. `spotMatches` in `src/lib/schedule/spotFilter.ts` lifts an open shift ticked on Shifts past the ward filter.
- The words and order are in `src/lib/schedule/priorities.ts` (`PRIORITY_ONLY_LEGEND`, `isVolunteerPriority`, `placeIdentity`, `volunteerDayOrder`); the place blocks and two group headings are `src/lib/schedule/dayGroups.ts`. The priority-only legend line is `src/lib/components/PriorityLegend.svelte`.
- The sign-up page's list is `src/lib/components/OpenSpots.svelte`. The scheduling link's day rows are `dayRows` in `src/lib/schedule/ownLink.ts`, its calendar days `monthDays` in `src/lib/schedule/calendarMonth.ts`, drawn by `src/lib/components/ShiftCalendar.svelte` and `src/routes/(public)/v/[token]/+page.svelte`.
>>>>>>> origin/main
- The tests are `tests/schedule/priorities.test.ts`, `tests/schedule/dayGroups.test.ts`, `tests/app/sendVolunteers.test.ts`, `tests/components/openSpotsNames.test.ts`, `tests/components/shiftCalendar.test.ts`, `tests/schedule/calendarMonth.test.ts`, `tests/routes/join.test.ts` and `tests/routes/ownLink.test.ts`.
