# Decisions

Dated sections, newest last. A reversed decision stays in place, marked superseded, and the new one goes under its own date. The numbered decisions in the spec are in `superpowers/specs/2026-12-03-volunteer-scheduling-design.md`, section 16.

## 2026-12-03

| Decision | Why | Source |
|---|---|---|
| The stack is SvelteKit on Netlify, with Postgres on Neon. | Pages render on the server and forms work without JavaScript. That serves the accessibility rules and slow phones. Plateworks already runs both hosts. | Spec section 15, decision 1 |
| The app reaches Neon with the `@neondatabase/serverless` Pool and the drizzle-orm neon-serverless driver. | The workbook read needs interactive transactions. The HTTP driver cannot run them. | Plan, stage 1 |
| Tests run the database in PGlite. | Tests need a real Postgres engine with no network and no real data. | Plan, stage 1 |
| Mirror first. The app reads the workbook every 5 minutes, and the workbook stays the place to edit until the organizer moves over. | The organizer keeps a working tool while the app earns trust. In mirror mode nothing in the app changes the schedule. | Spec section 10, decisions 3 and 11 |
| The app sends no email and no text. It writes messages for the organizer to copy. | No sending service means no sender reputation, no consent rules to run, and no data leaving to a third party. Messages in mirror mode carry no answer links. | Spec sections 8 and 15, decisions 1 and 14 |
| The organizer shares the workbook with the app's service account as a viewer. | Sharing with a viewer address needs no Google approval screen, does not expire, and the organizer can stop it by removing the share. | Spec section 10, decision 12 |
| The Google scope for the workbook is read-only. No code path writes to a sheet. | The workbook is the organizer's working tool. The app must not be able to damage it. | Spec section 10, rule 3 |
| Organizers and viewers sign in with Google, asking for the address only. | The app sends no email, so it cannot send sign-in links. Google sign-in needs no password and no message. | Spec section 15, decision 13 |
| No real volunteer data enters this repo. Fixtures are made-up rows under the real tab names and headers. | A volunteer's details belong to the organizer and the volunteer. A repo is copied and read by many tools. | Charter, Guardrails |
| The docs check is vendored from Plateworks OS and runs in the test suite. | A quoted path that no longer exists is a bug. The check finds it. | Documentation standard |
| A mirrored record refers to another by its key (`person_key`, `shift_key`), not by its id. | A read writes every table in one pass, in any order, with no lookup of ids. The keys are what the reader builds from the workbook and are unique per group. | Plan, Task 7 |
| Workbook numbers are stored as `double precision`. | A cell may hold a fraction. A read must not fail in the database where the reader accepted the value. | Plan, Task 7 |

## 2026-12-03, rulings made while building stages 1 and 2

Each ruling keeps its number from the build ledger. R4 is the neon-serverless row above. Rows are in number order.

| Ruling | Decision | Why | Cost if wrong |
|---|---|---|---|
| R1 | The smoke test renders the home page on the server and checks its text, instead of checking build output. | A test must not depend on an earlier command. | One small test. |
| R2 | The vendored `scripts/docs_check.py` is registered in the Plateworks OS vendored list. | The copy lives outside its source repo. | One table row. |
| R3 | Task 2 made only the tables sign-in and scoping need; Task 7 added every mirrored table in its own migration. | The plan could not define the schema before the reader types it copies. | Columns move between two migrations. |
| R5 | The sign-in claim check is its own function, tested directly. | It can be tested without mocking Google. | A refactor. |
| R6 | Shifts Spots: a number as is; text like "1 of 2" gives the 2; else the place's People wanted per shift; else 2. | The real Spots cell is computed text, so a number-only rule would always fall back. | One parser line. |
| R7 | A Shifts row with Status Tentative and the Confirmed box ticked is confirmed; otherwise Status alone decides. | The workbook's reminder script ticks that box when a volunteer says they will be there. | One mapping line. |
| R8 | An unknown person on Availability, Petition sheets or Sheet Handoffs is listed and not placed. An unknown place in a Priorities slot is listed; the row keeps the slots that matched. | It mirrors the Shifts rules. | Rows move between placed and listed. |
| R9 | The fetch asks for the tab titles first, then one `values:batchGet` for the tabs present. | A `batchGet` with one absent tab fails whole, so the app could not name the missing tab. | One extra request per read. |
| R10 | Sign-in reads session, member and org directly, outside the scoped helper. | The group is unknown before sign-in. | Two queries move. |
| R11 | An address in several groups signs into the newest membership. There is no group switcher. | Version 1 has one group per organizer. | A picker later. |
| R12 | The operator has a system table, `operator_session`, and its own cookie, `vhq_operator`. It has no `org_id`. | The operator must reach `/admin` before any group exists, and `session.member_id` cannot be null. | One table. |
| R13 | Problems found inside one tab come from the tab parsers; problems across tabs come from the whole-workbook read. | The cross-tab rules need every tab. | Problems move between two files. |
| R14 | Signup rows with an email or phone and no name are placed and matched later. | The Phone and text tab may lack names. | A few rows move to problems. |
| R15 | A blank required date is the problem `no-date`, and the row is not placed. | Counts must balance. | One word string. |
| R16 | A Shifts row with a volunteer and a blank Status is pencilled. A row with no volunteer is an open shift, placed with no booking. | The sheet has open-slot rows, and a name with no status is someone asked. | A few rows change state. |
| R17 | The petition counts (With circulator, In field hands, Validated, Signatures) are numbers. | The sheet tracks signature counts. | Three column types. |
| R18 | A signup's timestamp and Came in by are stored as such, not as answers. | A timestamp is not an answer. | Low. |
| R19 | Each mirrored table has a fixed key format built from the row; a second row with the same key gets `#2`. | The store upserts on these keys, so a row keeps its id from read to read. | Ids churn between reads. |
| R20 | Who delivers, Who picks up, and Handed by or to stay as text and are not matched to People. Superseded in part on 2026-12-05: Who delivers and Who picks up are read as the giver and the collector (S14). | Runners may not be on People. | Low. |
| R21 | `no-date` reads "This row has no date." Any other read error reads "The app could not read the workbook. It will try again in a few minutes." | Every kind needs words. | Low. |
| R22 | The Problems list links to the workbook, not to the tab; the tab name heads each group. | A tab link needs a stored tab id. | Add the id to the titles call. |
| R23 | "Stop reading" has a confirm step that works without JavaScript and runs in one transaction under the read's lock. It clears the workbook id, the error, the time, the mirrored rows and the read history. | Forms must work without JavaScript, and a stop must not race a read. | Low. |
| R24 | A row holding only checkboxes, computed values (Spots, Shifts placed, Placed that week) or cells outside the tab's read headers is blank: not counted, not listed. A Locations row with no name is `no-name`, not placed. | The workbook fills checkboxes and formulas down every tab. Counting them floods the Problems list (Review Focus 3). | A few rows move between skipped and listed. |
| R25 | A date serial outside 1 to 2958465 (9999-12-31) is the problem `date-unreadable`: "The app could not read the date. Pick it from the calendar in that cell." | Such a number made every read fail. The `date-as-text` words say the date is typed as words, which is false for a number. | One more word string. |
| R26 | Under the lock, a store or a failure whose start time is earlier than `last_matched_at` writes nothing and is reported as `changed`. `runAll` dates each group's read when it starts. | A slow older read must never cover a newer one. | Low. |
| R27 | `event.status` holds the Status cell as typed (migration 0003). `bookable` stays. | The Shifts status words turned Going and Maybe into nothing. | Low: nothing was deployed, so no data moves. |

## 2026-12-03, first deploy

| Decision | Why | Source |
|---|---|---|
| The sign-in route passes `{ external: ['https://accounts.google.com'] }` to `redirect`. Only Google's origin is allowed, not every external address. | Kit 3 throws `redirect_external_not_allowed` on an external redirect without permission. The first deploy answered 500 on `/sign-in`. A list of one origin keeps the route from sending a person anywhere else. | First deploy check; `tests/routes/sign-in.test.ts` |
| The primary address is `volunteer.ankitdc.org`, not a `plateworks.org` subdomain. `vhq.plateworks.org` stays as an alias, sent there with a 301 in `netlify.toml`. This supersedes spec decision 9's address. | Dom bought `ankitdc.org` and chose this address. Sign-in cookies are per host and `ORIGIN` names one host, so a sign-in begun on the old host would fail at the callback. The redirect keeps one host. | Dom, 2026-12-03 |
| A workbook tab matches its app name exactly, else by `norm` (capitals and spaces) when exactly one title matches. Two loose matches and no exact one count as missing. The grid is stored under the app name. | The real workbook titles the tab `Sheet handoffs`; the reader wanted `Sheet Handoffs` and every read stopped. Columns and person names already match this way. | Rehearsal, 2026-12-02; `tests/mirror/fetch.test.ts` |
| A row whose only content in the counted columns is a Sheets error value (`#N/A`, `#REF!`, and the rest, alone or followed by whitespace and Google's explanation) is blank: not counted, not listed. | In the rehearsal, Signups row 2 held only an ARRAYFORMULA whose result was an error, because the tab it draws from is empty. The app counted it and listed `no-name`, a problem no organizer can fix. Typed text that starts with `#` still counts. | Rehearsal, 2026-12-02; `tests/workbook/cells.test.ts`, `withLeftoverRows` |


## 2026-12-02, rehearsal on a private copy

The copy was the real workbook's copy, owned by Dom and shared only with the service account as a viewer. Counts only; no row content was written anywhere. The second count was a counts-only script that follows this runbook's counting rules, written apart from the app's reader, run with the service account. It printed tab names and numbers only.

| Tab | Independent count | App "Rows in" | Problems listed |
|---|---|---|---|
| People | 39 | 39 | 0 |
| Shifts | 25 | 25 | 3 |
| Locations | 75 | 75 | 0 |
| Events | 18 | 18 | 6 |
| Availability | 7 | 7 | 0 |
| Priorities | 10 | 10 | 0 |
| Petition sheets | 16 | 16 | 0 |
| Sheet Handoffs (titled `Sheet handoffs`) | 12 | 12 | 0 |
| Signups | 0 | 0 (1 before the fixes) | 0 (1 before the fixes) |
| Phone & text signups | 0 | 0 | 0 |
| Form responses (raw) | 0 | 0 | 0 |

After the first error-value fix the app still read Signups as 1: the API returns the code with Google's explanation, `#N/A No matches are found in FILTER evaluation.`, and the fix matched the bare code only. The rule now takes both. Two reader fixes came from it: tab titles match regardless of capitals and spaces, and a row holding only a formula's error value is blank. Both rows are above. The Shifts and Events problems are rows the app read and listed for the organizer, not counting errors.

Result: passed. The read at 06:24 UTC on 2026-12-03 matched the independent count on all 11 tabs.

## 2026-12-02, building stages 3 to 9

Dom approved building every stage on one branch with one merge at the end, and approved these calls being made along the way. Plan: `superpowers/plans/2026-12-03-mirror-screens-to-move-over.md`.

| Decision | Why | Cost if wrong |
|---|---|---|
| The mirrored tables become the app's own tables at the move. Records the app makes get keys that start with `app:`. | One set of tables, one set of queries. The reader stops at the move, so nothing overwrites the app's changes. | A later move back after changes would need the export; that is the spec's rule anyway. |
| The app's own records (`change`, `contact`, `note`, `follow_up`, `label`, `person_label`, `shift_rule`, `message_sent`, `snooze`, `week_recipient`, `token`, `goal`, `signature_batch`, `sheet_run`) are new tables a read never touches. | "I sent it", "Not now" and the week's recipients must survive reads in mirror mode (spec section 10). | None found. |
| In mirror mode every change action answers 403 "Change this in the workbook". Only "I sent it", "Not now", "Leave it open", the week's recipients, members, time zone, the add-on switch and the goal work, because the workbook has no place for them. | Spec decision 11. A test runs every change action in mirror mode. | A page that forgets the guard. The test lists each action by name. |
| Every change runs in one transaction under the group's advisory lock, the same lock as a read, and writes one `change` line with the record before and after. | Capacity and overlap need the check and the insert to be one step (Review Focus 1). Undo needs the before and after. | Two organizers wait on each other for a moment. |
| Undo reverses one line only while the record still matches the line's "after"; a list import cannot be undone in one step. | Spec section 12: say why when it is not possible. | An organizer has to undo newer lines first. |
| The move makes repeating shifts for each regular place from the weekdays and times its shifts had in the 4 weeks before and after the move, with the place's people wanted. | Mirrored places have days but no times. Without rules, no shift would exist after the first 28 days. | A one-off time becomes a weekly one; the organizer changes the place's times. |
| Moving back (before the first change) deletes the repeating rules and the shifts the app made; the next read replaces the rest. | Spec section 10: reversible until the first change. | None. |
| A group with no workbook can "start working in the app" from Settings, then bring in a list. | Spec section 10's plain-list import is for a group with no workbook. | None. |
| Personal links are 32 random bytes and are stored as written, not hashed. | The organizer must be able to send a person their link again. Turning a link off makes a new one. | A database leak exposes links; the database already holds the people themselves. |
| Every public page shows a volunteer's partners by first name only, and opening any link changes nothing: only a button's POST does. Superseded in part on 2026-12-03: open spots show no names at all (below). | Spec section 9 and the mail-scanner rule in section 8. Tested. | None. |
| The sign-up page never shows the personal link. It says the organizer will send it. Superseded on 2026-12-07 (spec 5, question 13.7 ruled): the sign-up link sends a found, reviewed person to their own link (Task C2, below). | Typing someone else's email matches that person. Showing their link there would hand it to a stranger. | One extra message for the organizer. |
| The scheduled read runs every 15 minutes from 6 am to midnight Eastern (`*/15 0-4,11-23 * * *`), not every 5 minutes. | Neon suspends the database after 5 minutes idle; a 5-minute read kept it awake all day and night, past the free plan's compute. "Check the workbook now" still reads at once. Dom asked about the cost on 2026-12-02. | A change in the workbook takes up to 15 minutes to show. |
| A synced group is checked every minute, and read only when Drive says the workbook changed (`netlify/functions/check-workbooks.mts`). | Writes should show in the workbook, and edits in the workbook in the app, within about a minute, without Neon staying awake: the Drive check and the state in Netlify Blobs need no database. A quiet minute never opens it. | Our own writes change the workbook, so each is followed by one more read. A lost flag is covered by the 15-minute run, which drains every synced group and reads each one whose Drive time changed, or when Blobs or Drive cannot answer. |
| The export's history tab is named "Change history". | Excel reserves the name History and refuses a sheet with it. | None. |
| "In hand" counts handoffs whose What happened says picked up (or collected, turned in, back), and drop-offs are words like dropped off or delivered. | The workbook's Sheet Handoffs tab holds those words as typed. | A new word is not counted; it shows in who holds sheets. |
| The local preview (`VHQ_DEV=seeded npm run dev`) puts the made-up workbook in an in-memory database and signs in as a made-up organizer. The build leaves it out. | The screens need a look without real data or Google. The hook guards it with `import.meta.env.DEV`, which the build sets to false, so the build output holds none of it (checked by searching the build on 2026-12-02). | A change to the guard ships the preview code; it still cannot run without `VHQ_DEV`. |

## 2026-12-03, open spots show no names

| Decision | Why | Cost if wrong |
|---|---|---|
| Wherever a volunteer picks a spot (the sign-up page, the open spots on their own page, the other spots offered after "I can't make it", and any calendar-like view built later), the app shows the place, the time and how many spots are open. It never shows who holds the other spots, not even a first name. `openSpots` returns no `partners` field, so the names never reach the page's data. A volunteer still sees the first names of the people on a shift they hold. | Dom, 2026-12-03: privacy. The sign-up page is public, so any name on it goes to anyone with the link. Before this change the open spots carried first names. Test: "open spots show how many are open and never who is booked there". | A volunteer who wants to join a friend asks the organizer. |

## 2026-12-03, a crowd for the local preview

Dom asked for 200 more example volunteers that fill in edge cases, to see the app scaled up.

| Decision | Why | Cost if wrong |
|---|---|---|
| The crowd goes through the workbook reader (`tests/fixtures/crowd.ts`), not straight into the tables. Only what the workbook cannot hold (contacts, notes, labels, sheet runs, the goal) is written directly (`src/lib/server/devCrowd.ts`). | The screens then see what a real read gives them, original rows and problems included, and the reader is exercised at scale. | None beyond a slower preview start. |
| Fixed seeds, fixed dates around 2026-12-03. | A page looks the same each time the preview starts, so a comment on it still points at the same thing. | The made-up "today" drifts from the real one; the preview shows a fixed week. |
| Phones in the 555-0110 to 0199 range, emails at example domains. | Both are kept for fiction, and the range stays clear of the base fixture's 0101 to 0105, which a signup row would otherwise match. A test holds both. | None. |

## 2026-12-03, information first

Dom reviewed the preview with 200 made-up people: everything was too spaced out, and the 28-day view stopped reading as a calendar.

| Decision | Why | Cost if wrong |
|---|---|---|
| The charter and spec drop "large type" and add "information first". Body text stays 18 px or more; controls go from 44 px to 36 px or taller. (Dom) | A person with a learning disability also loses their place when a screen shows five things and the rest needs scrolling. Text size was never the problem; the layout was. | 36 px is under the 44 px of WCAG 2.5.5 (level AAA) and well over the 24 px of 2.5.8 (level AA). A person who taps with less precision has a smaller target. |

## 2026-12-03, the information-first redesign

Built over eleven tasks. The design is `superpowers/specs/2026-12-03-information-first-redesign-design.md`, the plan `superpowers/plans/2026-12-03-information-first-redesign.md`.

| Decision | Why | Cost if wrong |
|---|---|---|
| The app uses the Plateworks material look (windows, wells, paper, keys), as a recorded exception. Plateworks' color standards document is not edited here. Its material-look scope needs Dom's amendment there, in the workspace. | The look was chosen for this app so that a control reads as something to press and a filter as a switch. The canon lives outside this repo and this repo does not change it. | The canon and this app disagree until the amendment is made. |
| Colors come only from `src/lib/styles/tokens.css`, canon values only, and a test fails on any hex elsewhere in `src/`. The canon token `--azurite-wash` (`#DBE3EE`) was added for the petition charts. | One place to change a color, and a test that keeps it that way. | A new color needs a canon value first. |
| Buttons come in four weights: primary, action, row and quiet. The frame is one row, with Sign out in the footer. | One primary action to a screen, and actions that do not look like filters. | A fifth weight means a design change, not a class. |
| Updates shows what changed since the member's last visit. Its window opens two days back on a first visit, and at the last visit once an hour has passed, so a reload within the hour shows the same list. `/changes` redirects to it, and its Undo action stays. | The organizer asks "what happened while I was away", and an open window that moves under a reload loses the place. | A window kept on the member row (`member.updates_seen_at`, `updates_since`). |
| Dismiss on a message exists only on Messages. It is a `message_sent` row of kind `dismissed`, it writes nothing on the person's history, and Undo removes the row. | Not sending is a choice the organizer should be able to make and take back, without a false record that a message went. | One more kind of row to read past. |
| The petition's pace, history, next 7 days and valid rate are worked out from dated rows (handoffs, checks, bookings). No new table. | Nothing extra to enter, and the numbers cannot drift from the records. | A past date that was typed wrongly moves the history. |
| Petition wording never says behind, late or short. It says where things stand and what the date needs. | A volunteer count is not a failing. The organizer decides what a number means. | Less blunt than some organizers want. |
| A handoff has five kinds. Dropped off counts as sheets out. Picked up, Dropped at the office and Left at a drop spot count as sheets back, with their signatures. Turned in to the Board changes no count. Any other words count as neither. The match trims spaces and ignores case. | The workbook's rows carry free text in What happened. An exact table counts what it knows and leaves the rest alone, so a typo never moves a total. | A new kind written in the workbook counts as neither until it is added to the table. |
| The handoff table also holds the workbook's own dropdown words for What happened: Blank sheets delivered counts as sheets out; Filled sheets picked up, Filled sheets dropped off, Sheets left at a drop spot and Turned in to campaign count as sheets back, with their signatures. | The 2026-12-03 stress test showed no one holding sheets: none of the workbook's five words were in the table, so every mirrored handoff counted as neither. "Turned in" means signatures the campaign now holds (spec, Turned in), so the campaign turn-in is sheets back. | Dom, 2026-12-03; `tests/app/petition.test.ts` |
| "Handed to you" or "Left at a drop spot" on After a shift moves all the sheets the person holds, so a partial return overstates what came back. | A handoff with no count would change nothing: sheets out would stay where it was. A volunteer who keeps some sheets is logged on the handoff page, with the number. | Sheets out drops to 0 and "held over 10 days" goes quiet until the handoff page is used to correct it. |
| After a shift keeps a note on the shift (`shift.after_note`, migration 0006). | The organizer wants to say what the numbers do not. | One column. |
| On the schedule, the 28-day calendar is a grid from 1024 px up and a list below. Past days leave the open count. | A seven-column grid is unreadable on a phone. A past spot cannot be filled. | Two renderings of the month to keep alike. |
| Each petition chart and the day table scroll inside a wrapper that takes focus (`tabindex="0"`, `role="region"`) and has a name. | A keyboard cannot scroll a region it cannot focus, and a label on the SVG alone does not make the scroller reachable. | A tab stop for each chart. |

## 2026-12-03, fixes from the stress test

The stress test put about 1,000 made-up rows next to the real ones in the rehearsal copy. Dom asked for every issue it found to be fixed.

| Decision | Why | Cost if wrong |
|---|---|---|
| A Week of (Monday) date that is not a Monday moves to the Monday of its week, and the row is listed as `week-not-monday`. | A Wednesday date was stored and matched no week, so that availability never showed. | A date meant for the next week lands a week early; the listed row says so. |
| When Priorities has two rows for a week, the first with a place typed sets the week, and a later row with places is listed as `same-week-twice`. Saving priorities changes that same row. | The workbook keeps a blank row for each week; a second filled row was ignored, and a save could change the row the page does not show. | Two filled rows for one week show only the first. |
| A shift at an event on another day is `event-other-day`, not `unknown-place`. | "Not on the Locations or Events tab" sent the organizer looking for a typo that was not there. | None found. |
| A time range with no am or pm, as in "9-5", reads as daytime hours. "9-5" was unreadable before. | Organizers type event hours that way. | An early-morning or late-night range written without am or pm reads as daytime. |
| Locations may have an Address column, read when present and never required. | The workbook has no place addresses, so reminders went out with none. | None: a workbook without the column reads as before. |
| A whole date in an hours cell is read as the month and day typed: September 5 is "9-5". | Sheets turns a typed "9-5" into a date. The first fix read the text, and the production read still listed 9 event hours as unreadable. | A date meant as a date in an hours cell reads as hours. Day-month locales would read May 9; this workbook is US. |
| A read deletes the rows it no longer has in one statement per table. | It listed every stored row first; the store took 8.6 seconds from a Mac and 7.7 after. Neon and Netlify functions are both in us-east-2, so the live store is much faster. | None found. |

## 2026-12-03, the Sheets tab

The workbook gained a Sheets tab, one row per circulator, in place of Petition sheets. Design: Plateworks OS, `00-09 System/01 Docs/superpowers/specs/2026-12-03-volunteer-hq-sheets-tab-design.md`.

| Decision | Why | Cost if wrong |
|---|---|---|
| The app writes the workbook's own handoff words: "Blank sheets delivered", "Filled sheets picked up", "Filled sheets dropped off", "Sheets left at a drop spot", "Turned in to campaign". The words the app wrote before ("Dropped off", "Picked up", "Dropped at the office", "Left at a drop spot") still count, as aliases. | The team reads the workbook's dropdown words, and the log is one list for both. Rows the app already wrote must keep counting. | None found. |
| "Turned in to campaign" is a record only: it changes no count. It counted as sheets back before. | The design makes a turn-in a record of where the filled sheets went, not a return from a circulator. | Signatures turned in only through that word drop out of In hand. |
| The reader reads Sheets, not Petition sheets: one sheet request per circulator, keyed `sheet:<person key>`. Circulator, Onboarded (as the date asked), Delivery address, Who delivers, Date to deliver, Sheets needed, Sheets given, Signatures on hand, Estimate as of, Who picks up, Date to pick up and Notes are read. Quadrant and ZIP are null; a holder's ZIP comes from People. Petition sheets, Home and Developer Decoded are not read; Tally is gone. | The workbook moved to one row per circulator. There is no fallback to Petition sheets: the app reads the live workbook. | A workbook without a Sheets tab stops the read, as any missing tab does. |
| `sheet_request.delivered` is Sheets given above zero. No migration: Date to deliver is read but not stored, and Signatures verified and Petition Keeper are not read. | The waiting list and `finishRun` keep working on the field they have. The other columns need a migration, a follow-up. | The waiting list shows a circulator whose sheets went out with no log row. |
| On Sheets, Onboarded and Sheets given are computed (`COMPUTED`), and no date there makes a problem. | Both are formulas filled down the tab, so a row holding only them is blank. No one types Onboarded on Sheets, so a problem there could not be fixed there. | A typed date written as words on Sheets reads as blank, unlisted. |
| The export writes Sheets with the typed headers. Sheets given is the log's sum of sheets out; Date to deliver is blank, since it is not stored. | It matches what the workbook computes. | An export re-read marks a request delivered only when the log shows sheets out. |
| The reader keys every tab by its app name before it reads (`canonicalTabs`): an exact title first, else the one title equal under `norm`. `locate` does the same. | The fetch already did this, but a workbook handed to `readWorkbook` some other way, such as a test or a script, stopped on `Sheet handoffs`. | None found. |

## 2026-12-04, the Sheet log

The workbook moved all sheet tracking to one Sheet log tab, one row per stack of sheets; Sheets and Sheet handoffs are hidden and frozen, to be renamed and deleted. Design: Plateworks OS, `00-09 System/01 Docs/superpowers/specs/2026-12-04-volunteer-hq-sheet-log-design.md`.

| Decision | Why | Cost if wrong |
|---|---|---|
| The reader reads the Sheet log and not Sheets or Sheet handoffs. A workbook with neither old tab reads; one that still has them reads the same, ignoring them. | Dom, 2026-12-04: drop the dependency on those tabs, so they can be renamed and deleted. | A workbook without a Sheet log stops the read, as any missing tab does. |
| No migration. Each Sheet log row fills the existing `sheet_request` table (one row per stack, not per circulator) and adds one `handoff` row per step it reached: `:out`, `:back`, `:keeper`. | It is what the workbook's own bridge formula did while Sheet handoffs was rebuilt from the Sheet log, so the screens, `finishRun` and the after-shift record keep working on the tables they have. | Columns with no table column are lost: Plan to deliver, and Pick up at on a stack still out. |
| Rows are keyed `sheetlog:<ID>`. A row with a blank ID is listed as `no-id` and still placed, keyed by its row number. `same-circulator-twice` is gone: a circulator may have many stacks. | The ID is stamped for sync, so a key from it survives rows moving. A blank ID must not drop a stack from the counts. | A row with no ID gets a new key when rows move, so its mirror row is replaced. |
| ID and Status are computed (`COMPUTED`); Status is optional and not used. Typed Sheet log dates use `softDate`: words in a date cell are listed, and the row is still read with that date blank. | IDs are stamped and Status is a formula, so a row holding only them is blank. Superseded in part on 2026-12-05: the app never stamps a Sheet log ID (W6); the ID comes from the workbook. Every date on the Sheet log is typed, so a problem there can be fixed there. | A Delivered on typed as words reads as a request waiting to go out until it is fixed. |
| A stack's next pickup is Due back, else Delivered on plus 7 days (`OVERDUE_DAYS`, the workbook's overdue setting, not read from Home). The next pickup and the estimate are null once the stack is back. A holder's estimate sums the reports on stacks still out; the next pickup is the earliest due date. | The workbook defines due back this way. A stack that is back holds no signatures in the field. | A changed overdue setting on Home is not seen until `OVERDUE_DAYS` changes. "Held over 10 days" stays the app's own rule. |
| A pickup turns in Signatures counted, else Signatures reported. Keeper received on is a "Turned in to campaign" record with Signatures verified; it changes no count. Who picks up "Volunteer drops off" writes "Filled sheets dropped off". | Counted is the number at pickup; verified is the Petition Keeper's and already sits outside In hand. | Verified signatures do not reach the checks numbers, which come only from "Record a check". |
| The date asked for a request is the circulator's Onboarded on People, read with the People row. | The Sheet log has no date asked, and Onboarded is what the Sheets tab showed. | Every stack for one circulator shows the same date asked. |
| The export writes one Sheet log sheet in place of Sheets and Sheet Handoffs, a row per stack (`sheetLogLines`). A handoff logged in the app joins that person's oldest stack it fits, or starts a row of its own. Status and Plan to deliver are blank. Superseded in part on 2026-12-05: the export writes Plan to deliver from the stacks and runs (W13). | A group that leaves takes a log it can keep typing in. | An app handoff with unusual words lands on the Petition Keeper columns. |

## 2026-12-04, the Places tab

The workbook merged Locations and Events into one Places tab, a row per place with a Type of Location or Event (Dom, 2026-12-04). Locations and Events are hidden frozen copies from that day and will drift. The requirements are Task 5b of the two-way sync and self-scheduler plan, written on the design branch.

| Decision | Why | Cost if wrong |
|---|---|---|
| When the workbook has a Places tab, the reader reads it and ignores Locations and Events, even if they are still there. When it has none, it reads Locations and Events as before (`tabsToRead`). | The live app must keep reading until the switch deploys, and the frozen tabs must not shadow Places once it does. | A Places tab added by mistake to an old workbook hides its Locations and Events. |
| A Places row becomes the same Locations or Events row the old tabs gave, so records and keys (`placeKey`, `eventKey`) are the same either way. Rows are recorded under Places. No migration. | Bookings, shifts and history refer to place and event keys, so they survive the switch. | None found: a test compares every place, event, shift, booking and priority read both ways. |
| An event's status is Status now (automatic), never Status (type to override) alone. A formula's error value there is no status. | The automatic column already applies the typed override. | None while the formula applies the override. |
| A Type other than Location or Event is a new problem kind, `unknown-type`, listed and not placed. | A row the app cannot sort must be fixed in the workbook, not guessed at. | A blank Type with a name is listed rather than placed. |
| People wanted per shift on an event row is not read; an event's shift has 2 spots unless its Shifts rows say otherwise, as before. Confidential is read as on Events; blank on a location means nothing. | The workbook leaves it blank on event rows (meaning 2), and the event record has no such field. | A number typed there is ignored until events carry it. |
| The fetch skips Locations and Events when Places is there. The export writes one Places sheet in place of Locations and Events. The problem words name the Places tab. | Nothing reads the frozen tabs, and a group that leaves takes the tab it keeps typing in. | None. |

## 2026-12-04, Priorities is one row per place

The workbook session restructured Priorities to one row per place per week, and every live read stopped at the missing "Place or event 1" header.

| Decision | Why | Cost if wrong |
|---|---|---|
| The reader folds a week's rows into the one priority record the app already keeps: the first four Places are its slots, each Why becomes "Place: why" in its notes. No schema change and no migration. Supersedes `same-week-twice` (2026-12-03): several rows for a week are now normal. | The live read was down; the fix had to deploy alone, without clashing with the sync branch's migrations. | A fifth place in a week is listed as `too-many-places` and not shown. |
| The export still writes the old Priorities columns. | Out of scope for the read fix. | A group that leaves gets a Priorities sheet in the old layout until the export follows. |

## 2026-12-04, sync fixes before the live switch

The whole-branch review of two-way sync found ways a write could land on the wrong row, erase a name, or get stuck. These rules close them. Tests: `tests/sync/sheets.test.ts`, `tests/sync/outbox.test.ts`, `tests/app/book-synced.test.ts`, `tests/app/mode.test.ts`.

| Decision | Why | Cost if wrong |
|---|---|---|
| In a synced group, upkeep lapses only a pencil-in the app asked for: it wrote Asked for that booking while it named the same person. An Asked row or a name with a blank Status typed in the workbook is never lapsed or cleared. | The workbook is the record of its own asks. Clearing them would erase names the organizer typed, in bulk, on the first upkeep after the switch. | A workbook ask whose shift has passed stays Asked until someone changes it in the workbook. |
| A write to a row whose ID is on two rows is held (`duplicate`), and the reader lists both rows as `same-id-twice`. | Copying a whole row copies the hidden ID. Which row is meant cannot be known. | The organizer clears the ID on the copy before the write can go. |
| Every update expects the row's Date, Location, Start and Volunteer as the app last saw them: the last read, then the app's own writes since. Otherwise the write is held. Start is located as an optional Shifts header for this. | A sort of part of the columns leaves the IDs on other rows, and a hand edit since the last read must not be written over. | A row edited by hand in the minute before a change holds that change for the organizer. |
| Only an ISO date or a plain number is written as typed (USER_ENTERED). Every other cell, the ID always, is written RAW, as text. An add sends its RAW half first; a retry fills a date the first try left blank. | Typed, `7:30pm` becomes a time and breaks the Time formula; a name starting with `=` becomes a formula. | Two calls for an add instead of one. |
| No database transaction is held across a call to Google. A drain takes a lease on the group (`org.drain_until`, two minutes), sends at most 5 writes, and saves each outcome when Google answers. A second drain returns at once. A write whose cells already hold its values counts as written. | A function stopped mid-drain rolled back writes that had landed, and the retry then held them as changed. A volunteer's request must never wait on another drain. | What a drain leaves goes on the next minute's check. |
| Turning sync off is refused only while a write is still being sent. A held or given-up write stays on Problems, names the person and the shift, and can be dismissed by an organizer. | One held write made "turn it off" impossible without the database. A dropped booking must stay traceable after the read that drops it. | A dismissed write is gone from the list; the history keeps the booking's own lines. |
| The minute check asks Drive with a token for `drive.metadata.readonly` only. | Least access: it reads a modified time and nothing else. | None. |

## 2026-12-04, one row per spot, the picker, start-only shifts

The workbook moved to one Shifts row per spot, Lea asked for a quicker way to pick a shift, and four live rows had a Start and no End. Tests: `tests/workbook/ids.test.ts`, `tests/app/book-synced.test.ts`, `tests/sync/outbox.test.ts`, `tests/sync/sheets.test.ts`, `tests/components/spotPicker.test.ts`, `tests/workbook/startOnly.test.ts`.

| Decision | Why | Cost if wrong |
|---|---|---|
| A synced booking fills the first open row of its shift (no Volunteer, no Status) that no booking holds, in sheet order, or a row the app cleared since the read. No open row: the shift is full. The app never adds a Shifts row. Supersedes the spec's "each next booking adds a row beside it". | Spots is "X of N" with N the shift's rows: an added row adds a spot and overbooks. | A shift whose rows Dennis has not added cannot be booked from the app. |
| The reader keeps each shift's open row IDs (`shift.open_sheet_ids`, migration 0013). An ID on two rows is left out. | The booking must know every open row, not only the shift's first. | None found. |
| On a synced read, an open row whose ID is on another row gets a new ID (`restampIds`, `stampIds` with `replace`). The row that keeps the ID is the one that names someone, else the first. Two rows that both name someone are never re-stamped and stay `same-id-twice`. | Copying a row to add a spot copies its hidden ID; the copy must be bookable without Dennis clearing a cell. | A booked row copied and then cleared by hand keeps its booking's ID on the original only. |
| The volunteer picker offers a synced shift only while it has a free row, and never more spots than free rows. | Spots and rows can disagree for a moment; offering a spot the booking would then refuse is worse than offering one fewer. | A spot shows one read late. |
| A write whose cells already hold its values counts as landed only on a retry (`retried`: tries above 0, or taken before), and only when the expected cells it does not write (Date, Location, Start) still match. Review finding N1. | On a first try, or after a sort moved the ID onto an open row, "already holds" proves nothing: a clear would be marked written on the wrong row. | A retry whose row was also edited by hand is held for the organizer. |
| The picker is one component (`SpotPicker`) on the personal link and the fallback page: a list by day with a part-of-town filter, and a strip of only the days with open spots, both by radio buttons and CSS, no script. Each spot has its own button. | Dom and Lea, 2026-12-04. The fallback page keeps its typed phone or email only in a form, so switching views must not reload. | Very old browsers without `:has()` show both views at once. |
| The part of town is the place's Quadrant as a word (NW is Northwest). Events have no Quadrant and show under All only. | The workbook's Places Quadrant is the part of town the team uses. | An event is hidden when a part of town is chosen. |
| A Shifts row whose Time is one clock time ("9:45am", what the formula shows with End blank) is a start-only shift: end stored as empty text, shown as the start alone, an hour long for overlaps and "has it ended" (`shiftEnd`). No migration: `end_time` stays NOT NULL. Supersedes the plan to make it nullable. | Start-only rows are valid in the workbook; four live rows were left out. Empty text keeps every existing query and type as it is. | Code that compares `end_time` directly, without `shiftEnd`, treats a start-only shift as ending before it starts. |

## 2026-12-04, privacy page and terms

Google will not move the sign-in screen out of Testing without a home page, a privacy policy and terms on the app's own domain. In Testing, only listed test users can sign in.

| Decision | Why | Cost if wrong |
|---|---|---|
| Dom Alhambra runs the app and is named on both pages, with badwaterguidance@gmail.com for questions and deletion requests. The terms are governed by District of Columbia law (Dom, 2026-12-04). | Google and the people signing in need one responsible name and one address. | A change of operator means changing both pages and the consent screen. |
| The pages are plain words written from what the code does, not a lawyer's template. | They must be true for this app: openid and email only, sign-in cookies only, Netlify, Neon and Google, no analytics, no sending. | Not legal advice. A campaign with its own policy may need the two kept in step. |
| Both are public pages at `/privacy` and `/terms`, linked from the home page. | Google's review checks that the home page links the privacy policy. | None. |

## 2026-12-04, volunteer links in a synced group

| Decision | Why | Cost if wrong |
|---|---|---|
| An organizer makes, shows and replaces a person's own link in a synced group, as in a moved one (`linker` in `src/lib/server/app/guard.ts`), and writes the message with it. A mirror group still has none. Test: `tests/routes/personLinks.test.ts`. | The link is how a volunteer books in a synced group (D13), and it lives only in the app, so nothing reaches the workbook. Before, only a moved group could make one, so no volunteer could be given a link. | None found: the volunteer pages were already open in synced. |

## 2026-12-04, a cancel in the app reopens the spot

| Decision | Why | Cost if wrong |
|---|---|---|
| In a synced group, a cancel or remove in the app writes Cancelled and appends one open Shifts row (same Date, Start, End, Location; new ID), the app's copy of the workbook's onEdit reopen. The append waits (`when` in `appendRow`) until the cancelled row reads Cancelled. "Put me back" fills an open row as a new booking. Tests: `tests/app/book-synced.test.ts`. | A Cancelled row leaves Spots' N, and API writes never fire onEdit, so an app cancel removed the spot (seen in the live test). Matching the script keeps sheet and app the same. | Dennis also adding a row by hand gives one spot too many; Problems' "too many rows" check flags it. |

## 2026-12-04, Home tab parity

| Decision | Why | Cost if wrong |
|---|---|---|
| Home's signature total is the app's total: the three Shifts stages (With circulator, In field hands, Validated) plus the outside counts typed on Home. Handoffs and checks stay as the "sheets in hand" detail. | Dom, 2026-12-04. It is the number Dennis and Stuart read every day; two totals for one thing breed doubt. | The handoff view drifts from the headline. It is shown beside it, labelled. |
| The outside counts and Home's Settings are read from the hidden Home data tab, which is optional: a workbook without it reads as before. | Dom: read from the workbook while it is read, typed in the app after the move. Optional, so no other group's read can fail on it. | A renamed Home data header stops the counts arriving; the read still passes and the petition page says the outside counts are missing. |
| Green and red join the palette: canon malachite (`--success`) and cinnabar (`--danger`), ink, fill and wash. | The Home tab's color code (green ready, red act now) is what makes it glanceable, and Stuart reads it. Canon §3 values, so no new color. Every state is also written in words. | None found: both clear AA in canon's verifier. |
| The stage board for petition sheets is read-only. A card opens the existing Plan a pickup or Log a handoff forms. | Dom: nothing here may touch booking or the sync. No new write path reaches the workbook. | One more tap than dragging a card. |

## Rejected and deferred

| Option | Status | Why |
|---|---|---|
| A nicer page on top of the Google Sheet | Rejected | It is still the spreadsheet. The last-spot race, the lag and the privacy limits stay. It cannot serve a second group. |
| A layer over a bought scheduling service | Rejected | The data sits with another company, and the interface is the product. |
| A sending service for email or text | Deferred | Not in version 1. |
| Pricing and how the app is sold | Deferred | Not in version 1. |

## 2026-12-04, every key is raised

Dom, reviewing the screen-review mockups: flat buttons read as labels, not as things to press.

| Decision | Why | Cost if wrong |
|---|---|---|
| Every key is raised metal and sinks when pressed, row keys included (Call, Text, We talked, Change). This replaces the information-first redesign's flat row key. Status words stay flat. (Dom) | A control must look pressable; the material look only works if what you press and what you read look different. | Long lists look busier. Row keys stay smaller and lighter than action keys to keep them quiet. |

## 2026-12-04, screen review changes

| Decision | Why | Cost if wrong |
|---|---|---|
| No Coming key in a synced group. Can't make it, Said yes, Said no and Put them here still show. | In a synced group the workbook's check-in confirms (D4); a Coming written by the app would race it. | An organizer who talked to a volunteer has no way to note it in the app; History and the workbook hold it. |
| "I want another spot instead" is for moved groups only. A synced post carrying it leaves the old booking unchanged. | The swap cancels one booking and books another in one step; a synced group writes each change to Shifts with no dependent writes. | A synced volunteer cancels, then takes a spot, in two steps. |
| `passed-on` is a handoff kind only the app has. It shows only in moved groups, and logs two rows: the sheets leave the giver and arrive with the receiver. | The workbook's "What happened" list has no word for a pass, so a synced or mirror group cannot write one. | A group that moves back to the workbook leaves these lines behind. |
| A booking has a `cancel_reason` column: `swapped` for a spot given up for another, null for a real cancel. | A swap is not "can't make it": it must not show as a cancel on the volunteer's list, Updates, People or Refill. | A swapped booking put back needs the reason cleared (`putback` does). |
| "Update the estimate" is left out of this round. | The app has no estimate form to link it to. | The menu lacks one item the mockup showed. |

## 2026-12-05, the build runs the migrations

| Decision | Why | Cost if wrong |
|---|---|---|
| The production build runs the migrations (`scripts/migrate.mjs`) before `vite build`, with drizzle-orm's Neon migrator and `DATABASE_URL_DIRECT` when set, else the app's `DATABASE_URL`. A production build with neither fails. Other Netlify contexts skip. Off Netlify the script runs only with `MIGRATE=1`. Supersedes running `npm run db:migrate` from Dom's Mac (`runbooks/first-deploy.md`, Part 4). | A cloud session cannot reach Neon and the Mac is not always attached, and a deploy whose tables are missing must never go live. `MIGRATE=1` keeps a laptop build with the production address in its shell from applying a branch's migrations. The direct address is the one Neon advises for a schema change. | With no `DATABASE_URL_DIRECT` set, the pooled connection may refuse a statement a later migration sends. The build fails and the deploy does not go live. The fix is to set `DATABASE_URL_DIRECT` in Netlify's production context. |

## 2026-12-05, receipts in a moved group

| Decision | Why | Cost if wrong |
|---|---|---|
| A receipt (an organizer's Got them, the keeper's Got them from Alex, Handed to you or Left at a drop spot on `/after`) calls off the person's open pickup that no runner has taken, once nothing of theirs is still out: the run is flagged `cancelled`, never deleted (S11), in the receipt's batch. A pickup a runner has taken stays. | Nobody should be sent for sheets the campaign has, and a runner who took the job hears it from the organizer, not from a flag. | A taken pickup for sheets already received stays on the plan until the organizer cancels it. |

## 2026-12-05, the Sheet log's late item after the final review

| Decision | Why | Cost if wrong |
|---|---|---|
| Updates flags a plan as late only for a delivery run on or after the shift day, or any other giver after it, and only while the shift is still ahead. A pickup, a drop spot or a member handing sheets over at the shift, planned for the shift day, is no alarm. Narrows W12's "on or after the shift day". | S16 makes the shift-day handover normal, and both keys on the item take the plan off its stack, which a false alarm should never invite. A past shift has nothing left to warn about. | A member who will truly hand sheets over a day late is still flagged; one handing over late on the shift day itself is not. |
| "Keep it" and "Clear the app's cells" take the plan off its stack. A booking that still holds its spot then has its report counted nowhere on the Sheet log (the review's M6). Left as is. | The keys exist for cancelled and moved bookings, where leaving the stack is right; the late-item fix above removes the common case of a held booking reaching them. | An organizer who presses Keep it on a real late item must link the person's next stack by hand. |
| A Sheet log claim that fails takes that row off the open rows until the next read. Problems asks for a sheet count when a waiting stack has none, and lists "no open row left" only when no open row is free. | A row Dennis typed into would otherwise fail every later claim and unlink each stack. A stack with no count cannot claim, so asking for rows sent Dom to add rows that did not help. | A row whose claim failed for a passing Google error waits one read before it can be claimed again. |

## 2026-12-05, the review's leftovers

| Decision | Why | Cost if wrong |
|---|---|---|
| Problems hides only as many counted waiting stacks as there are free open rows, oldest first, the order they claim in on the next read. Refines the row above that hid every waiting stack while any row was free. | Three stacks and one free row should still ask for two rows. | A stack that will not claim on the next read (Dennis types in the free row first) is hidden for one read. |
| In a moved group, a pickup answered on one booking leaves the waiting-list request's address and "Who delivers" alone while another booking of the person still needs a drop-off. Only the sheet count follows. | The drop-off is the one that needs an address on the list; the run already keeps it. | A person with a pickup and a drop-off shows the drop-off address on the waiting list until the drop-off is answered otherwise. |
| `forOrg` has `updateReturning` for a conditional take (the drain's lease, replacing an untried write, dismissing a held write). Updates reads and stamps the member's visit through `forOrg` too. | CLAUDE.md: every query on a group table goes through the scoped helper. These were the last ones outside it, apart from the mirror's bulk upsert, which sets `org_id` on every row itself. | None known; the filter is the same one the raw statements carried. |

## 2026-12-05, getting signatures back (Task 12f)

| Decision | Why | Cost if wrong |
|---|---|---|
| The Petition Keeper for a runner's signed sheets is the first drop spot whose taker is still a member. No run names a keeper, so "Sheets coming to you" shows only for that member, and the collect row reads "for <that member>". | G17 names the keeper as the member who takes sheets at a drop spot and gives no rule for several takers. The first spot is the one Settings lists first, the main one. | With several drop spots, a second spot's taker does not see "Sheets coming to you"; an organizer's Got them from the collect list still receives the sheets. |
| A blank sheets "Got them" opens the handoff form with "Sheets left at a drop spot" only when the way back is a drop-off. A pickup or a handover leaves the kind for the organizer to pick. | No handoff kind names blank sheets picked up or handed back; a preset kind that names the wrong way would be saved without a second look. | One more choice on the form for a blank pickup. |
| The organizer's report says "Saved. <first>'s report is in." only once the report finished; otherwise "Saved. <first>'s report is not finished yet: choose how the sheets get back." | With the petition on, a count with no way back is saved but not finished, and the Updates item stays. | None: the words follow the record. |

## 2026-12-05, naming who collects (Task 12g)

| Decision | Why | Cost if wrong |
|---|---|---|
| A drop-off at a spot with no keeper and no named collector shows "Choose who receives them" (the collector job page) and, a day after it was asked, the red "Nobody to take them at the <place>". In a moved group "Got them" stays beside it. | 9.1 and S10 keep the person at stop 5 until someone takes sheets there; the receipt must still work when the volunteer turns up first. | Two keys on that row in a moved group. |
| "Name who picks up" in a synced group needs the person's sheets answer, because the collector is set on the plans of the stack the app writes. With none, the save says "Answer the sheets question first." | The app writes only a Sheet log row it linked or claimed (W4); a row Dennis keeps alone stays Dennis's to type. | One more step for a person whose sheets were arranged only in the workbook. |
| In a synced group, "Choose who receives them" keeps the chosen receiver in the app: the Sheet log gets "Volunteer drops off" with the place in Pick up at, and Petition Keeper stays empty unless the drop spot has a keeper. | W3 and W8 fill Petition Keeper only from a drop spot's keeper, and Who picks up reads "Volunteer drops off" for every drop-off. The receiver shows on Who has sheets, and the person moves to stop 6. | Dennis does not see on the Sheet log who will take a drop-off at a spot with no keeper. |
| Only the Petition Keeper's own press is "Got them from Alex" (`keeperReceived`). Another organizer sees Got them (`receiveSigned`) on the same row, and the keeper action refuses anyone but the keeper. Naming a collector writes the named booking's plan last, so the stack's Sheet log row takes that booking's way back. | C1 and C2 give the three receipts three owners. A stack's plans can have different ways back; only the named one follows the report. | An organizer who is not the keeper cannot record the runner's key on the handoff. |

## 2026-12-05, the Pipeline's own words (Tasks 13a to 15)

| Decision | Why | Cost if wrong |
|---|---|---|
| The fix leads "To fix before sheets go out" (stop 2) and "To fix before the pickup" (stop 6), and, with the petition off, "To fix before the check-in" (stop 2). Stop 1's "To fix before you call" is the spec's. Approved as written by Dom, 2026-12-06. | G7 names what to fix but gives a lead for stop 1 only. | Words change in one map in `src/lib/server/app/pipeline.ts`. |
| Keys follow the stop's identity, not its number. With the petition off, stop 2's key is "Write <first>'s check-in" and stop 4's is "Enter <first>'s report"; there is no giver, told line or paper line. | S8 renumbers the five stops by position, so a number names a different stop in each group. | None found. |
| Each job screen's "Next in the pipeline" is the stop the job moves people to: Who to call 2, Messages 4 (3 with the petition off), Who has sheets 3, the after-shift page 6 (5 off). | 10.3: a job points to the next stop. | One line at the foot of a screen points one stop off. |

## 2026-12-05, runner lane review (G13, G14, G18)

| Decision | Why | Cost if wrong |
|---|---|---|
| A run carries no booking key. The booking a delivery serves, and the report a pickup collects, are found from the person's shift days: the first held shift on or after the run's day, else the soonest (S2); for a pickup, the latest pickup report with a sheet count on or before the run's day. | Every run already names the person and a day; a booking key would need a migration and a value for every run the workbook brought. | A person with two shifts close together can have a cancel, a move or a count matched to the other shift. |
| The person page's G13 line says "chosen by you <day>", the day only, not the time. | The history line holds the exact time; the day is what tells the organizer the choice is theirs and recent. | Two choices on one day read alike on the person page; the history tells them apart. |
| A runner's recommendation on Updates has a third key, "Not now", which closes it (`closed_at`). | The spec closes a suggestion on Not now; without a key the only way to end one was to make someone the runner or add the write-in. | One more key on the row. |

## 2026-12-05, sheets at sign-up, the report and the Pipeline (built)

Spec: `superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md`. Plan: `superpowers/plans/2026-12-05-sheets-at-sign-up-and-after-event-report.md`. The spec's numbered decisions (P1 to P4, S1 to S18, W1 to W13, R1 to R7, C1 to C5, G1 to G24, N1, and the one restructure of Who has sheets) are listed in its section 15, each with the section that gives its reason and cost; they are not repeated here. The spec's R1 to R7 are not the reader rulings R1 to R24 above. W1 is superseded by W3, and S9 by S10. W7's words are changed by PF1 below. The rows below are the plan's own choices, the pre-flight rulings (PF, from the plan's pre-flight scan) and the rulings made while building. Rows already recorded under the 2026-12-05 sections above are not repeated.

| Decision | Why | Cost if wrong |
|---|---|---|
| `sheet_stack.unlinked_at` keeps "until Link again": a stack whose link was dropped or released claims nothing until an organizer presses Link again. | The spec says the app stops writing until Link again, and a read alone must not re-link a row someone else now uses. | A stack waits for a press after a passing mismatch. |
| `change.sheet_log_kept` marks an Undo whose reverse Sheet log write was refused, so Updates can show "The Sheet log kept Dennis's words." | The Undo item must be found from the history line, not from the outbox. | None known. |
| `org.sync_since` is when sync was last turned on; Sheet log writes from before it no longer count as the app's. | The spec says earlier writes no longer count after a mode change, and only a date can say which. | A write landed just before a mode change counts as typed. |
| A Sheet log write answered `no-row` is held, not retried. | The row is gone; a retry cannot find it, and the link is released (W5). | A row that comes back waits for Link again. |
| Updates kinds `coming` (what is coming to the Petition Keeper), and the item ids `sheetlog-words:` and `run-suggested:`. | The spec names the words, not the ids. | None. |
| New job pages, so every G15 job key has a page to open: `/petition/giver`, `/petition/collector`, `/petition/count`, `/people/<key>/sheets`, `/people/<key>/report`, `/messages?only=`. The first four and the report use `answerer`; count uses `changer` (PF29). | A job opens in the dialog and, without script, as its own page; both need a page. | More routes to keep in step with the screens. |
| PF1, a change to W7's words: `knownCell` and `lastAppValue` count pending writes as well as landed ones. `knownCell` is the last read's value, then every write since that read that is not held or given up, oldest first. | W7's own heading says "the way the outbox already does", and `identityOf` counts queued writes. Counting landed writes only would hold a quick second change as `changed`, or take it for Dennis's typing. | A write that later fails was briefly counted as the app's. |
| PF2: a Sheet log link is released on `no-row` or `duplicate` for any write, and on any failure of the claiming write. A `changed` on a linked row is only held; the next read's `checkStackLinks` decides. | Dennis types Delivered on as told (G24); releasing on `changed` would put up a false "stack changed" item in the normal synced flow. | A row that really changed hands keeps its link until the next read. |
| PF3: the link check skips a stack whose row has a write not landed before the read began, and `sheet_log_open` leaves that row out. | A claim racing a read would otherwise be lost, or two stacks would take one row. | A newly claimed row shows as taken one read early. |
| PF4: a replaced untried write merges cells (the new value wins) and keeps the old expect, adding the new expect only for headers the old write did not touch. | A claim replaced by a later partial change must still write its Circulator, and expect what the claim expected. | None known. |
| PF5: `stackCells` is null until some plan of the stack has `assigned_at` with a giver other than `own`. A save calls `syncStack` every time; it is a no-op until then. | Spec 5.4: nothing reaches the workbook before a giver is named, and W9 gives `own` no stack. | An answer with no giver is not on the Sheet log until one is named. |
| PF6: a report that names a collector (a drop spot's keeper or a member at the shift) sets the collector cells over the sign-up plan's. | W3 writes the collector "without a press", and the report is newer than the sign-up answer. | A collector named at sign-up is replaced by the report's. |
| PF7: `shift_report.w2_skipped`, a plan addition to spec 11. Set when W2 skipped the report's count on With circulator, so Signatures reported leaves it out (W10). | The sum needs to know which reports were skipped, and the one migration was in Task 1. | None known. |
| PF8: a stack closes at a receipt in moved (Got them, Got them from <runner>, Handed to you or Left at a drop spot on `/after`), at a finished report with nothing to bring back, or in synced when a read shows the row's Picked up on (or Keeper received on). | Spec 11 has `closed_at` and no task set it; without it every later booking joins one stack forever and Signatures reported sums unrelated shifts. | A stack closed early starts a new row at the next booking. |
| PF9: `change.batch`, a plan addition. The tracked writes of one save share a batch, and Undo reverses the whole batch, newest first, all or nothing, under the same "still as left" check. | Many saves touch several records (a plan per booking, a stack, a request, a run); Undo of one line would leave the rest. | One changed record refuses the Undo of the whole save. |
| PF10: which saves are tracked. Report steps are untracked; the finished report writes one line, whose Undo removes the report and leaves the booking's counts (the organizer corrects them on `/after` or Enter report). Settings logs its line with no Undo. Link, claim, release and close are untracked system state. The plan's global rule "every save is tracked" is narrowed to every organizer or volunteer save. | The spec asks for one line per finished report; `org` cannot be tracked; a read's system updates are not anyone's save. | An Undo of a report leaves attendance and counts for the organizer to fix. |
| PF11: runner stock is the rows where `person_key = runner_key`. A runner's delivery to a volunteer counts on the volunteer's ledger and comes off the runner's stock. "Own shift, from stock" counts on both. | Leaving out every row with `runner_key` would mean a volunteer never shows sheets in hand after a runner's delivery, so stop 4 could not be reached. | None known. |
| PF12: "Signed sheets with runner" is a record only; "Filled sheets turned in" brings the sheets back with their signatures. | Signed sheets are back only when the campaign has them (C1, C2). | None known. |
| PF13: `/petition/plan?fill=<runId>` fills the plan form from an open run; `run=` stays the words for the runner. | `run=` already loaded the runner's words. | None. |
| PF14: `saveSheetPlan` takes `addressLater` for a matched person's drop-off on the sign-up page: saved with no address, tagged red "No address", and S2 still gates planning the delivery. | S18 accepts an address only from a new person; the sign-up must not lose the answer. | The organizer asks for the address. |
| PF15: an open pickup run is dated the report's day, with the volunteer's time in its notes; `sheet_run.date` stays NOT NULL. | The report has only free-text "when"; the organizer sets the real date when naming the runner. | A pickup run shows the report's day until a runner is named. |
| PF16: no column for the optional place step; `reportNext` reads the step just posted, and a resume treats the place step as done once a way back or a finish is saved. | All of the step's fields may stay empty, so the record alone cannot say it was answered. | A report resumed mid-way may ask the place question again. |
| PF18: the pickup line names the giver's day and no time of day ("Will pick up 30 sheets, office front desk, Friday"). | The spec's "Friday after 5" has no record behind it: no table holds a pickup time. | Volunteers see no time; the organizer adds it in the message. |
| PF21: `rowIdOf` lives in `src/lib/server/sync/shiftCells.ts`, `releaseLink` in the outbox, and `undoWithSheetLog` in the Sheet log writer, so imports run one way: `history.ts` imports nothing from sync, and the outbox imports neither `book.ts` nor the writer. | Import cycles left values undefined at call time. | None known. |
| PF23: the job dialog relies on the native `showModal()` for Escape and keeping focus inside. It is tested as markup and as the pure `isJobLink`, with no jsdom; the 390 px check is by hand. | Tests render on the server only, and the plan adds no dependency. | A browser bug in the dialog is caught by eye, not by a test. |
| PF24: `pipelineLate` loads beside `todayBoard`, which keeps returning tiles. | Changing `todayBoard`'s return would ripple through Today and its tests. | Two loads where one would do. |
| PF28: one `same` (in `src/lib/server/sync/sheets.ts`) for every writer; the export calls `stackCells`; one `logDelivered` for a delivery's handoff; `LATE.deliveredLateDays = 1` for stop 3. | Duplicates drift. | None known. |
| PF30: a collector is set on every plan of the stack, and the Sheet log takes the newest. | A stack's one row has one Who picks up. | A newer collector on one booking replaces an older one for the whole stack. |
| The finished report's history line holds only the fields the finish set, so a step posted after the finish does not block its Undo. A stack closes in both modes when the report has nothing to bring back (pure `nothingToBring`, the same rule as the Pipeline's S13), with no "still holds blank sheets" condition. | The stack is about signed sheets; blank sheets stay on the handoff record. | A holder of blank sheets gets a new stack at the next booking. |
| On the volunteer's sheets screens: notes about missed spots carry onto the first sheets screen; "You took ..." shows only after a take; the drop-off screen has Skip this, which saves a drop-off with no address or count; Skip on the way-back screen keeps the P3 default. | P2: every answer has a default and a volunteer can skip; P3: the default is a plan on record. | A skipped drop-off waits for an address on Updates. |
| "Yes, Quinn prints their own" saves with no count. | Spec 5.4 asks no count for print. | A print plan has no number on record. |
| One shared per-booking function says whether a giver is named and which tag shows (`src/lib/schedule/bookingSheets.ts`), used by the schedule and Sheets to arrange. The workbook's givers count only while the workbook is read (S14). | Two copies of the rule had already drifted. | In a moved group the schedule tag stops counting a giver typed in the old workbook. |
| A way-back change that drops a pickup flags the open pickup run, as `cancelRun` does; one `isLiveRun` rule (not flagged, not done) is used by the Pipeline, the petition readers and the plan form's guards. | S11: nothing is deleted, and a flagged run must not read as planned anywhere. | None known. |
| In a moved group the organizer's counted number is the receipt: it moves into In field hands and the handoff. The volunteer's reported count stays on the booking and the report. | Spec 3 and C1: custody and tally agree at the receipt. | Two counts are on record for one booking. |
| The synced export fills Plan to deliver from the stack when the read left it empty; values read from the workbook lead for every column the reader stores (S14). | W13: the export writes stacks and runs into the Sheet log sheet. Supersedes "Plan to deliver is blank" in the 2026-12-04 Sheet log section. | None known. |
| A negative runner ledger means the stock is unknown: the runner's link shows no count, "Blank sheets: not counted yet". | Stock logged outside the app can make the ledger negative, and a negative count is wrong on its face. | A runner whose stock came in outside the app sees no count until a stock-in is logged. |
| Runner links made before 2026-12-05 name no runner, so `/r/<token>` shows the link-problem page for them, not a redirect. | G22 redirects only for the runner the link was issued to (C1), and an old link records no runner. | A runner with an old link asks for a new one. |
| Problems' free-row count does not know a stack that will link its own existing row rather than claim a free one, so it may list one stack too many as having no open row, for one read. | Knowing it would mean running the link check inside the Problems read. | Problems over-lists for one read; the next read corrects it. |
| Tests time out at 20 seconds and hooks at 30. | Under parallel load the suite's 5-second timeouts failed tests that pass alone. | A real hang reports later. |

## 2026-12-05, runner lane red team

| Decision | Why | Cost if wrong |
|---|---|---|
| Undo of a runner change (I can't do it, I'll take it, Make the runner, Choose who picks up) gives the run back but leaves the old per-run runner link turned off. | G22: the runner's own link is the path to their runs; the per-run link is only an old address that forwards there. A revoked link shows the turned-off page with a way to reach the organizer. | A runner who kept only an old per-run link after an Undo reaches the turned-off page and must use their own link. |
| A receipt by the campaign calls off a pickup a runner has taken too (flag `cancelled`), and Done on a pickup whose signatures are all in records nothing. Replaces "a pickup a runner has taken stays, for the organizer and the runner to settle". | Otherwise the runner is told to bring sheets the campaign already has, and nothing clears it (red team). | A runner who already drove over sees the run called off; the line on their link says why. |
| A delivery called off by a cancel has "Keep them for another run" on its Updates item. It sets the run's flag to `cancelled-kept`: still flagged and off the plan, never deleted, and the item closes; Undo puts `cancelled` back. "Take the run off the plan" was not chosen. | S11 and 9.2 say the run is flagged, not deleted, and the runner keeps the sheets for another run; the run is already off the plan, so the only open job is the organizer seeing that. | One more flag value: code that reads `cancelled` alone would treat a kept run as live. `isLiveRun` and the runner's lists know it; pipeline.ts checks only runs with no runner, which a kept run never is. |
| A pickup a runner had taken that an organizer takes off the plan says on the runner's link "Dana took this pickup off the plan. Nothing to collect. If you already have Finley's sheets, bring them to the Petition Keeper." (the member's first name, else "Your organizer"; the last sentence added by Dom, 2026-12-06, so sheets collected before the cancel have somewhere to go). "The campaign has Finley's signed sheets. No pickup needed." shows only when a receipt called the pickup off, read from the history line that flagged it. | S11 and 9.2 give the runner words only for a cancelled booking's delivery; a pickup taken off by the organizer had none, and the receipt line would be false. | The cause is read from the history line's words (they end with the receipt's fixed words): a change to those words in code must keep `RECEIVED_OFF`. |

## 2026-12-06, the sign-up page's Setup form step

| Decision | Why | Cost if wrong |
|---|---|---|
| On a synced group's sign-up page, someone not found, or found without the Setup form on file, gets a page that explains the Setup form and links it, instead of a silent jump to the form or a bare error (Dom, 2026-12-06). Both cases get the same page. Superseded on 2026-12-07 (Task C2, below): a found person goes to their own link, which shows the Setup form step there; only someone not found gets the Setup form link on the sign-up link. | A volunteer sent straight to a Google Form didn't know why, and with no form link saved they only saw "We could not find you", with no next step. | Someone who mistyped their email reads that they need the Setup form; the "Already sent it?" line covers that. |

## 2026-12-06, Requested buddy

| Decision | Why | Cost if wrong |
|---|---|---|
| A buddy name matches only the whole name of exactly one other person on People, ignoring case and spaces. A first name alone never matches. | A loose match could put the request, with the asker's first name and shift, on a stranger's link. A miss costs only an Updates item. | Volunteers who type a first name all land on Updates for an organizer to fix. |
| The buddy's own link names the asker by first name, not the full name the mockup showed. | Dom, 2026-12-06: spec section 9 gives a volunteer a shift partner's first name only. | None known. |
| A People write puts back only its own cells after a read, not the whole saved row as a Shifts write does. | A whole People row saved at queue time would hide an edit someone made to the person's other columns in the workbook until the next read. | A future People write must list its header in `PEOPLE_FIELD` (`src/lib/server/sync/outbox.ts`) or it is not put back. |
| The booking offer's "Not this time" is not built: the saved note goes away on its own. | The note is a one-shot toast with no state to dismiss. | One mockup key missing; listed in the parity file. |
| A Pipeline stop key names why people are late, with a count per reason, not "N waited too long". | Dom, 2026-12-06, parity D2: the reason says what to do; the bare count made the organizer open the stop to find out. | A new late reason shows as its own line until `lateReason` groups it with its kind. |
| Job keys are heard in the click's capture phase, and the dialog's page list escapes `(app)` in its glob. | Parity D7, 2026-12-06: SvelteKit's router took every job click first, and an unescaped `(app)` is a glob group that matched no file, so every job opened as a full page. | A page's own click handler on a job key now runs after the dialog's. None exists today. |

## 2026-12-06, a pickup names its shift and drop-off

| Decision | Why | Cost if wrong |
|---|---|---|
| A pickup run stores `booking_key` (the shift whose signatures it collects) and `closes_run` (the drop-off that brought that shift its sheets, null when the volunteer had their own or collected them), set when the pickup is made: the report's way back, Choose who picks up, and the plan form. `pickupFor`, the report lock and the two sheet counts read the link. Rows made before it keep the old date rule as a read fallback; a one-time backfill in `scripts/migrate.mjs` links each old pickup with exactly one fitting shift and leaves the rest. | Dom, 2026-12-06, parity B1: "A pickup should be associated with an initial drop off of sheets, so we don't have this wrong attachment issue." The date rule gave a pickup dated after a later shift to that later shift. | A plan-form pickup with no open pickup takes the person's latest past shift whose report asked for one; a pickup meant for an older shift then needs its report's way back saved first. |
| After a save that leaves a person at stop 5, the line names the row's own reason ("not asked yet", "nobody to pick up yet"), not always "no pickup planned yet". Other stops keep their fixed words. | Dom, 2026-12-06, parity B1: one shift's report can be in while another shift keeps the person at 5, and the fixed words then named the wrong gap. | The words follow the Pipeline row's tag; a new tag shows in the line as it is. |

## 2026-12-06, the Petition Keeper is a person

| Decision | Why | Cost if wrong |
|---|---|---|
| Petition Keeper is a person (Dom, 2026-12-06). On a runner's link the Done line after a pickup, the carrying note and the stock line name that person: "Dana, the Petition Keeper" where a keeper is on file, "the Petition Keeper" otherwise, never "your organizer". The spec's G17 says so. | Thread a6b23bd7 and parity B3: the Done line said the Petition Keeper while the carrying note on the same page said your organizer. | A group with no keeper on file reads "the Petition Keeper" with no name until a drop spot's taker is set in Settings. |
| People's "Setup form on file" counts Yes, Staff and "Staff, not needed" as on file, in any case and with spaces trimmed (Dom, 2026-12-06). | The real workbook marks staff "Staff, not needed", and the check read only Yes or Staff, so three staff rows could not book. | Any other wording still reads as not on file, so the check stays closed. |
| The own link's sheets button reads "Do you have sheets for this shift?" before an answer, in place of "Tell us about sheets" (Dom, 2026-12-06). | "Tell us about sheets" did not say what it opens; the new words match the question on the next screen. "Your next shift" was considered and dropped: the button sits under every booked shift. | None known. |

## 2026-12-06, Sheets plan and Return plan on Shifts (W14)

| Decision | Why | Cost if wrong |
|---|---|---|
| Two optional Shifts columns, Sheets plan and Return plan, carry each booking's plan both ways, one dropdown word each (Dom, 2026-12-06). Supersedes W3's "add no column" for these two only. | Dom wants the plan set in the app or typed in the workbook. The Sheet log stays the record of paper moving. | Two places say the plan; a stale cell can mislead until the next read. |
| The newest change that reaches the workbook wins. A read takes in a typed word the app did not write; an app write expects the cell as last read, so a word typed since is never written over. | The same rule the app already uses for With circulator (W7), turned two-way: the read is how a typed word reaches the app. | An app change and a typed change inside one read interval: the typed one wins and the app's change is undone without a prompt. |
| A typed word keeps the plan's count, address and pickup spot; a drop-off typed with no address saves with none. | A dropdown has room for the kind only; the details stay where the app collects them, and S2 already blocks planning a delivery with no address. | A drop-off typed by hand shows "Needs a drop-off" with no address until someone adds one. |
| Words not on the list are a note typed by hand: the read ignores them and the app never writes over them. | A note Dennis typed in the column must not be lost. | The app's plan and that row disagree until the note is cleared. |

## 2026-12-06, Pipeline parity bugs

| Decision | Why | Cost if wrong |
|---|---|---|
| After a choice the two-counts badge reads "5 sheets" and the line names whose count, who chose, the date and the clock time: "Alex's count, chosen by you Dec 6, 6:40 pm." Before a choice the person page says "Until you choose, totals use the lower count, 5." (`chosenLine` in `src/lib/server/app/sheetCounts.ts`). | Parity P6: the line read "chosen chosen by you Dec 6." with no whose count and no time, and nothing said which count the totals used. | None known. |
| When a save on one shift leaves the person at stop 5 because a different shift holds them there, the note names that shift and why (`stopMove` in `src/lib/server/app/pipeline.ts` takes the booking). | Parity B1: the note said "no pickup planned yet" right after a pickup was named, which read as a failed save. | A pickup dated after the next shift counts for that later shift. Whether one pickup should collect both shifts' sheets is open for Dom. |
| Once a runner or giver is named, the Schedule sheet tag reads "Sheets assigned" instead of "Needs a drop-off" or "Will pick up" (`sheetTag` in `src/lib/schedule/sheets.ts`). | Parity B2: the old tag kept asking for a step that was already done. | None known. |
| The Pipeline row stops showing "X recommends Y" once the run has a runner. | Parity B2: the recommendation is a prompt to choose; after the choice it is noise. | Who recommended the runner is no longer on the row. |
| The runner link names where signed sheets go the same way everywhere: "Dana, the Petition Keeper" when the group has one, else "your organizer" (`keeperWords` in `src/lib/server/app/runner.ts`), in the Done note and the called-off line. | Parity B3: Done said "the Petition Keeper" and the carrying note on the same page said "your organizer". | A runner whose group has no Petition Keeper reads "your organizer", which may not say who to hand the sheets to. |
| The list of shifts in the next 7 days where the volunteer has no blank sheets and nobody is bringing any is headed "Sheets to distribute (next 7 days)", on Updates and Who has sheets alike (`ARRANGE_HEADING` in `src/lib/schedule/needs.ts`; code names keep "arrange"). | Dom, 2026-12-06: the job is getting blank sheets out to volunteers, and "distribute" names that job. | Notes and older docs that say "Sheets to arrange" now name a heading the app no longer shows. |
| A finished report's line in Updates › What happened links to the person and, when they went, ends with the way back ("Way back: hands them to Sam Member."), worked out when Updates is read (`wayBackPart` in `src/lib/schedule/sheets.ts`, used by `reportLine` and `updatesFor`). It extends the history line the report already writes; it is not a second line (Dom, 2026-12-06). | Dom wanted each finished report on Updates. Finishing a report already writes one line with Undo and who answered, so a new line would repeat it; only the way back and the link were missing. | The way back shown is the report's current one, not the one at finish time. A report already finished shows it too. |

## 2026-12-07, I need more sheets (Task B1)

| Decision | Why | Cost if wrong |
|---|---|---|
| In a synced group an ask starts a new `sheet_stack` with the count and writes it through `syncStack`, like a booking's sheets answer (13.5). So nothing reaches the Sheet log until a giver is named for that stack (PF5). The ask keeps the stack's id (`sheet_ask.stack_id`, a column the plan did not list). | 13.5 says "a new Sheet log row, like a booking's sheets answer", and an answer writes nothing before a giver (PF5). Writing Circulator and Sheets at once would be cleared again by the next `syncStack` on that stack, which blanks cells no plan backs. | Nothing names a giver on an ask yet, so a synced ask does not reach the workbook until the board (section 8) can name one. A new booking's answer joins the newest open stack, so its giver does write the row. |
| The tag compares the newest open ask with the last time blank sheets reached the person: a delivery run's done time, or a "Blank sheets delivered" handoff from the start of its day. A handoff dated the day of the ask does not answer it. | A5's `bookedAt` (the plan's answered time) was unstable. Handoffs carry a day, not a time. | A delivery logged only as a handoff on the same day as the ask keeps "sheets on the way" until the next day, or until a run is marked done. |
| A second ask the same day (group time) changes the open row's count, way and time only while that ask is unanswered: its run still waits for a runner, or it has no run and no blank sheets reached the person since. Then a drop-off's waiting run takes the new count and the next shift's day, and a change to pickup takes that run off the plan. An ask already served or given a runner is answered, so a later ask that day is a new row with its own run (fix round 1). | Review Focus 4: one card per person per day. | Two asks the same day with different needs read as one. |
| I need more sheets shows under Your shifts with the petition on, outside mirror, and only when the person has a coming booking. The page itself opens for anyone with the link while the petition is on. | Spec 4.1 item 4 and the controller's brief. The follow-up's thanks screen gets its own link later (section 6). | A person with no coming shift reaches the page only from the follow-up. |
| A person with an open ask still skips the Sheets step on a new booking (sheets on record, 4.3), and the new booking reads "Booked, sheets on the way" until the sheets reach them (fix round 1, M1). | Benefit: no second sheets request for the same need; the open ask already says how many and how. Cost: the new booking's own count is not asked. | Risk: a person whose new shifts need more than the open ask covers is short; they can ask again from I need more sheets, which updates the open ask the same day. |

## 2026-12-07, Add to my calendar and Before your shift (Task B2)

| Decision | Why | Cost if wrong |
|---|---|---|
| "Add it to my calendar" is a plain link to the Booked screen with `got=1`; that page says "Saved to your calendar..." and starts the download itself with a meta refresh to `/v/<token>/calendar.ics?b=...`. Book another shift turns primary on that page, and a "Download it again" link stays. | The server cannot see a file download, and the screen must work without script. A link that is only the file leaves the page unable to know it was taken. | A reload of the `got=1` page downloads the file again (harmless: the uid is stable). A browser that blocks a refresh to a download shows the notice and the "Download it again" link. |
| The file has one VEVENT per booking, uid `<bookingKey>@volunteer-hq.shifts`, times converted from the shift's local time in the group's time zone to UTC (`zonedInstant`), and a one-day-before alarm. A shift with no end time has no DTEND. | A stable uid makes a second import update the event. The page promises a reminder the day before. | A calendar that ignores alarms reminds on its own settings. |
| The endpoint finds the person by token, serves only their coming, not cancelled bookings, and returns 404 for an unknown token or a `?b=` that is not one of them. | One person never sees another's shifts. | None known. |
| The calendar file is offered on the Booked screen only. Spec 4.7 also says "from each shift in Your shifts"; the mockup's Your shifts has no such key, so it is not built (the mockup is the authority for layout). | Mockup parity. | A volunteer who skipped the file at booking has no key for it later; ask Dom. |
| Before your shift is one list in `src/lib/schedule/beforeShift.ts`, with four lines marked `dennis: true` that stay out of the screen and the file until he approves them. The screen labels the list "Draft for Dennis to approve". | Spec 4.6. | None known. |

## 2026-12-07, Reviewed (Task C1)

| Decision | Why | Cost if wrong |
|---|---|---|
| `isHeld` holds a person with no `reviewed_at` whose `source_tab` is `Signups`, `Form responses (raw)` or `Sign-up page`. The first two are the web-form tabs the workbook reader files Setup-form answers under; the third is the moved group's own sign-up. `Phone & text signups`, `Imported list`, `People` and `App` are not held: an organizer made those rows. | Spec 5: a person an organizer adds is reviewed; one who came in through the Setup form or the sign-up page is held. The spec does not name `Phone & text signups`; an organizer keys those in from a call or text. | If Lea wants phone and text sign-ups reviewed too, add the tab to `HELD_SOURCES` in `personEdit.ts`. |
| The migration sets `reviewed_at = now()` and `reviewed_by = 'before review existed'` for every person already there. | Spec 5 and 10: nobody on People at launch is held. A reason in `reviewed_by` tells them apart from a person an organizer marked. | None known. |
| `markReviewed` runs under `answerer`, not `changer`: a synced group's organizers can mark a person reviewed, though they cannot edit the person in the app. The button shows when `canAnswer`. Reviewed is app-only (kept on read), never written to the workbook. | The live group is synced; `changer` would leave the button dead there. | None known. |
| While a person is held, Mark reviewed is the one primary key on their page; Put somewhere (moved groups) drops to the action style. The words come from the brief; the spec gives none. | One primary action per screen. | Dom may want other words. |

## 2026-12-07, the sign-up link finds the person (Task C2)

| Decision | Why | Cost if wrong |
|---|---|---|
| `/join/<slug>` only finds: `findByPhoneOrEmail`, then `isHeld`. Found and reviewed: a 303 to `/v/<token>?first=1`. Held: the pending words, no redirect. Anyone else: "We couldn't find you". It books nothing and adds no person and no sign-up answer, in any mode; its one write is the person's own link when they have none, made by `personToken` (untracked, as every link is). Test: `tests/routes/join.test.ts`, which counts `person`, `booking` and `signup_answer` rows around every kind of post in moved, synced and mirror. | Spec 5: it schedules exactly like the own link because it only finds the person. | None known. |
| The moved group's full sign-up form moved to `/join/<slug>/new`, unchanged (`matchOrAdd`), and opens for a moved group only (`groupBySlug`); a synced or mirror group gets 404 there. Settings lists both links for a moved group, and only the sign-up link for a synced one. | Spec 13.6, ruled. | A moved group's old shared `/join/<slug>` link now finds instead of signing up; the organizer shares the new address from Settings. |
| A synced group's found, reviewed person without the Setup form on file goes to their own link, which shows the Setup form step in place of the calendar (D12 gate, unchanged there). | Spec 5 keeps the gate beside the hold; the own link already has it, so the sign-up link need not. | Someone who knows the person's phone or email learns they are on People (accepted risk, 13.7). |
| Not found: "Open the Setup form" links the saved Setup form; a moved group with none links its own sign-up form; a synced group with none says "Ask your organizer for the Setup form." Try again is a small POST form with the typed value hidden and `retry=1` (fix round 1): it returns the find step with the field filled, looks nothing up, and the value never goes in the address. | The mockup has a Setup form link and no state without one. | A moved group's newcomer reads "Setup form" over a link to the sign-up form. |
| The pending words name "Lea or Dennis", as the spec and the mockup write them. | Spec 5 and 11: copy the words exactly. | Another group would see this campaign's names; make it the group's contact name if a second group uses the app. |
| The finder hands a person whose link an organizer turned off their current link: the turned-off page's "Find your page" button opens the finder, and a found, reviewed person lands on their live own link (made by `personToken` if they have none). This is the 13.7 risk: anyone with their phone number or email can reach it too. | The turned-off page already pointed at `/join/<slug>`; spec 5 makes that page a finder. | A link turned off because it reached the wrong person is one phone number or email away from them again; revisit with 13.7. |
| The finder has no rate limit. The 13.7 revisit should look at one. | Spec 5 and 13.7 accept the phone-or-email risk for this campaign; a limit is part of that revisit. | Someone could try many phone numbers or emails to find who is on People. |
| The finder makes a missing own link inside the group's lock (`inGroup`), still untracked like every link. | Two finds at once for the same person make one link, not two. | None known. |
| The own link shows "This is your own page. Bookmark it to come back." under the greeting only with `?first=1`, on the calendar screen. | Spec 5, the first-visit line; the mockup's `welcome`. | None known. |

**The live "Find me" report (spec 5, "Before the link is sent").** Dom saw "Find me" make a new profile on the live group, which is synced. Every path from the old `/join/<slug>` action to a person insert was traced. There is one: `matchOrAdd`, reached for every post with a name and an email or phone whenever the group's mode is not `synced`, which for an open page means `moved`. A post there whose email and phone match no one exactly adds a person. The test "the sign-up link never creates a person or books a spot, in any mode" failed on the old code for a moved group (7 people where 6 were expected) and passes now. The synced path ("Find me", the old `fallback`) called only `findByPhoneOrEmail`, `mayBook` and `placePerson`; none inserts a person. Also ruled out: the workbook reader adds a person only for a Signups, Phone & text signups or Form responses (raw) row that matches no one by email or phone, never for a Shifts row (`matchPerson` lists an unknown name and skips the row); `addPerson` and `importList` are organizer routes; `/free/<slug>` calls `matchOrAdd` but opens for a moved group only. So the live report is not reproduced from code for a synced group. Two explanations fit and neither is confirmed: the live group was `moved` when Dom tried it, so the page was the full form and Sign me up added a person; or the profile came from the Setup form the old page sent him to, as a Form responses (raw) row whose email and phone matched no People row. The fix holds either way: the sign-up link has no path to any person insert in any mode, and the only public page that adds people is `/join/<slug>/new`, moved groups only. Before the link goes out, check the live group's mode in Settings and whether a Form responses (raw) row was added during the call.

## 2026-12-07, the after-shift follow-up (Task D1)

| Decision | Why | Cost if wrong |
|---|---|---|
| Send asks for more sheets inside its own transaction: `askMore`'s body is now `askMoreIn(t, group, personKey, a, now, who)`, which runs in the caller's transaction (already under the group lock) with the caller's batch; `askMore` wraps it in `inGroup` as before. `sendReport` takes the lock once, saves the report, calls `askMoreIn` with its batch, then finishes the report, and sends any workbook write after the commit. Tested: one batch per Send, one Undo takes back the report and the ask, and two Sends at once save one report and one ask. | Calling `askMore` inside `sendReport`'s transaction would open a second transaction on another connection that waits for the lock the first holds: a deadlock on Postgres. Calling it after the commit would leave a sent report without its ask if the second step failed, and two batches. | None known. A future caller of `askMoreIn` must already hold the lock. |
| "Yes, but at a different time or place" saves `went: yes`. What was different, the better time and the note go in the report's one `note`, as "What was different: ...", "Better time: ...", then the note, joined with " · ". | The report has no column for either, and a migration for two optional lines is more than they need. The brief puts the time in the note. | An organizer reading Places sees the prefixes; a column later can split them back out. |
| "Busy. Worth going back." also sets `busy: busy`; the other two leave `busy` empty. `go_back` follows the brief (good and time are yes, not worth it is no). | The answer says busy in its first word. | None known. |
| "Please pick them up from me" saves today's pickup with the People address, or no address at all when People has none (the pickup run's place is then empty). Today's way-back step refused a pickup with no address. "I'll bring them to you" saves today's handover with nobody named. With 0 signatures there is no way back. | The new screen promises "We message you to set when and where. Only an organizer collects signed sheets."; it asks no address. | An organizer sees a pickup with no place and has to ask, which the message already does. |
| The report's sheet count (`sheets`) is no longer asked and stays empty from the follow-up. "Yes, I have enough" writes nothing. | Spec 6 folds "How many sheets have signatures?" away; the blank-sheets question is about the next shift. | Anything that read `sheets` from a volunteer's report shows nothing for new reports. |
| The band shows from the day after the shift (the shift's date is before today in the group's zone), and only while the report can still change: `reportDue` now skips a report that custody made read only. The report page itself still opens once the shift has ended. | Spec 6. A band that opens on "Picked up on Friday. Thank you." asks for nothing (seen in the parity check). | A person who wants to report the same evening opens the link from the organizer's message. |
| With the petition off, the follow-up is Did you go, The place and Check and send, and the band says "Two quick questions." | Spec 6 counts three with the petition on; the count and the sheets have nothing to ask without it (the old report skipped them too). | None known. |
| Each step is a GET form back to the page. A choice key posts `set=<question>:<answer>` with the typed fields; Next posts `go=next`. The page answers both with a redirect to the step's own address (`booking`, the answers, `step`), or shows the missing answer's words in place. An off-screen first key makes Enter mean Next. | Answers in the address, no script, Back walks back a step (spec 4.3 pattern), and a typed number survives a choice press. | A choice press is a page load, so the page returns to its top on a phone; script could keep the place later. |
| Send posts to the Check and send address, so a refusal shows Check and send again with its words; answers that are not complete (a tampered address) go back to the first step missing one, with its words, and write nothing. A finished report shows Thanks at any address, and a second Send writes nothing and lands on Thanks. | Back after Send, a double press and a tampered address must never write twice or write half. | None known. |
| The volunteer's report page no longer has the per-step actions (went, count, none, place, back, blank). `saveReport`, `saveWayBack` and `saveBlank` stay for the organizer's report form. The thank-you screen's Go again list and the "Your signature collection report" label are gone: the mockup's Thanks has Book another shift (primary) and I need more sheets. | Nothing may be written before Send; the mockup is the authority for layout. | A volunteer with a report half saved by the old steps finishes it with Send, which overwrites the half. |
| "Know a good place to petition?" stays under Thanks as an optional line (13.3, ruled) and saves only once the report is sent, untracked like every report step (PF10), then shows "Saved. Thank you." | The spec keeps it; the mockup has no words for after it is sent. | None known. |
| Thanks finds the ask this Send made by its time (`asked_at` equal to the report's `finished_at`). | The ask names the next booking, not the reported one, and no column links the two. | A same-day ask that merged into an older one still carries the Send's time, so it is found. |
| The booking's attendance and count, and the pickup run, stay untracked, as every report step is (PF10). Undo of a Send removes the report and the ask, as today's finish line removes the report. | The existing report rule; tracking the booking would block Undo after any check-in or read. | Undo of a Send leaves the attendance and count on the booking, as today. |
| The local preview seeds a second made-up link, `/v/preview-link-for-a-made-up-volunteer-000001`, for a person whose past shifts still wait for the follow-up. | The first made-up person's only past booking is locked, so the band could not be checked in the browser. | None: dev only. |

## 2026-12-07, the after-shift follow-up, fix round 1 (Task D1)

| Decision | Why | Cost if wrong |
|---|---|---|
| "I'll bring them to you" stays a handover, with no member and nobody named (`return_who_key` and `return_where` empty), and that shape now reads as its own way back everywhere: the collect list says "<first> brings <n> to an organizer." (with ", <time>" once one is added), its keys are Add the time (until a time is set) and Got them in a moved group, Add the time and the Retriever words to type in a synced one; the person page and Updates say "brings them to an organizer"; `returnPlanned` reads it as "Waiting to hear when" until a time is set, then planned; the Pipeline tag is "<first> brings them". | Review I1: it read as "gave 34 signatures to null" and "No way back yet". Today's "I already gave them to someone" always names someone, so the empty shape is free. The words are not in spec 6 or 11; they follow the mockup's org note ("Rowan brings them"). | An old handover saved with an empty name (none expected) now reads as bringing them. |
| Updates shows one line per Send, in the mockup's org-note words ("<first>: <day> at <place> done. <n> signatures. Signed sheets: ...; message to set a time. Place: .... Needs <n> blank sheets before <day>: ...", or "<first> did not go to <day> at <place>."). The Send's other history lines (the ask, the pickup run) fold into it; Undo on it still takes back the whole batch. Reports entered by an organizer, or by the old steps, keep today's line. | Spec 6, "one line per answer"; the mockup is the only source of the words. | An organizer who wants the ask as its own line loses it; it is still on the board. |
| "<first> hasn't said how <day> went." shows on Updates from 6 pm the day after the shift, in the group's time, for a booking that holds a spot with no report in (`reportIn`: a finished report, After a shift done, a no-show or a count), outside mirror. It is worked out each time, so it shows once and is gone when a report comes in. Day words are the calendar's ("Saturday 12 Dec"); the sentence ends with a period like every Updates line. | Spec 6: "by the next evening". The spec does not say the hour. | 6 pm may be early for an evening shift; change `NO_REPORT_AT` in `src/lib/schedule/followUp.ts`. |
| The pickup run Send opens, changes or calls off is tracked in Send's batch (review M1); a Send with no way back (No, or no signatures) calls off the booking's live open pickup run (M2). The booking's attendance and count stay untracked (PF10). | Undo of a Send now takes back the run too. | None known. |
| Thanks leaves out the count line for 0 signatures (review M4). | The mockup has no words for 0, and "your 0 signatures" reads oddly. | None known. |
| "I already have sheets" is the person's answer, not one booking's: any plan with `has` of have turns every coming booking's tag to in hand (spec 4.4), unless an open ask for more sheets was made after that answer and no sheets have reached them since, then every booking reads on the way. | Spec 4.4 words it as what the person said; a booking with no plan of its own read "on the way" beside one that said have. | An ask made before the have answer no longer turns the tag; the answer is newer. |

## 2026-12-07, the Runner column and run fields (Task E1)

| Decision | Why | Cost if wrong |
|---|---|---|
| People's optional "Runner" column sets `person.can_run_sheets` on every read, through the same yes reader as the other Yes columns (Yes, Y, True, a tick or x). Blank, No, anything else, or no Runner column means not a runner. | A read used to reset the tick to false, because the mirror row never named it. Now the column is the source in a read. A workbook without the column still reads with no problem. | None known. |
| The writer never writes the Runner column, and a People write puts back only `PEOPLE_FIELD` cells, so `can_run_sheets` is taken from the read. | The app marks runners in a moved group, which is never read. In a synced group the workbook is the place to mark one. | None known. |
| The migration adds `sheet_run` `when_where`, `when_where_by`, `when_where_at`, `assigned_by` (the organizer's email) and `asked` (false), and `org.runner_pool` (false). No screen or setting uses them yet. | Stage E builds on them. The runner pool stays off until Lea, Dennis and Stuart answer 13.2. | None known. |
| In a synced group, the Runner tick on a person's page is overwritten by the next read from the column. | Same rule as every other mirrored cell. A tick there does not stick; the column is the way. | An organizer may expect the tick to stick; Stage E can say so on the person page. |

## 2026-12-07, the Sheet runs calendar (Task E2)

| Decision | Why | Cost if wrong |
|---|---|---|
| Sheet runs is moved groups only, with the petition on. A synced group shows no switch and no run action reaches a run (404). | Controller ruling: runs need `appEdits`; Dom has not decided synced runs. | A synced runner with the Runner column waits for the move over. |
| The view is in the address (`cal=runs`, `month`, `day`, `edit`, `finish`), and every runner form posts with that query, so a refusal shows on the same view and day. A plain volunteer's `cal=runs` is ignored. | Pages render on the server and forms work without script, as the rest of the own link. | None known. |
| `openRunsNear` returns nothing unless `org.runner_pool` is on, and then only runs with `asked`. `takeRun` refuses anything else. "I'll call them" posts the old take action. | Spec 7: runs are given by an organizer; the pool is off until 13.2 is answered. | None known: nothing turns the pool on. |
| Sheets to move near you, its part-of-town map, Recommend someone else on the own link, and Got it, I'll go are gone from the page. `recommend`, `gotItIllGo` and the Updates side of a recommendation stay in code. | The pool replaces Sheets to move (spec 12), and the mockup's runs have none of these keys. Saving When and where now sets `runner_knows`, which Got it set. | A recommendation can no longer be sent from a page; the Updates path keeps working for any already sent. |
| `assigned_by` is the organizer's `who.by` (their member email, lowercased), set by `planRunIn` whenever an organizer gives or fills a run; a volunteer never sets it. Giving a run clears `asked`. | One identity string, the one `change.by` and `whoCalledOff` already use. | None known. |
| I can't do it keeps `assigned_by` and keeps `asked`: the run is back with the organizer who gave it, and an asked run stays asked. Its words name that organizer by member name, else by the People person matched to their email, else "Your organizer". | Spec 7: it goes back to the organizer who gave it. Keeping `asked` leaves "It is open for another runner" on Updates true. | An organizer who wanted a run off the pool after a give-back asks again or gives it. |
| Organizers matched to People by email (`personForOrganizer`): trimmed and case-blind, not archived. | Spec 7, Decision. Runs, the ledger and stock stay on `person`. | Two people with one email: the first is used. |
| `setCarrying` writes at most one handoff per count: a stock row ("Blank sheets delivered" up, "Sheets passed to someone else" down) and one "Signed sheets with runner" row on the runner holding the signed difference, more or fewer. `signedTotal` reads pickups not taken back plus those rows since the keeper last took sheets from the runner, never below zero. Same counts again writes nothing. | The typed counts become the ledger's, in one batch with Undo, with no new handoff words. A hand-in to the keeper empties the car, so an old correction stops counting. | A correction typed the same day as a keeper hand-in may count once too often; the runner corrects it again. |
| A blank stock never logged (below zero) leaves Blank sheets empty, never a negative number; Update then sets it from what was typed. | P10, G12: no count below zero. | None known. |
| Sheet runs has no filled key: Done is a row key, as in the mockup's runs screen (fix round 1, review M2). On Volunteer shifts Done no longer competes either. | The mockup is the authority for layout; G21 asks for at most one filled key, and none is allowed. | A runner with a run due has no key that leads; the run's day is chosen on the calendar. |
| After Done or I can't do it the page goes back to the month, not the day, so the next run day is chosen. When and where, Update and I'll call them stay on the day. | The mockup goes back to the calendar once a run leaves the list. | None known. |
| The Sheet runs line under the band says "Your organizer gives you each run." where the mockup names Lea or Dennis. | Spec 11 does not fix these words; organizer names differ by group. | None known. |
| Outside a moved group the person page shows "<first> delivers and picks up petition sheets." or "<first> is not marked as a runner." with "The Runner column on the workbook's People tab sets this." in place of the key. The Runner action was already moved-only (`changer`). | The E1 carry: a tick there would be undone by the next read. Words, not a hidden control, so the organizer knows where to mark it. | None known. |
| A **Still to do** panel above the Your sheet runs band lists the runner's runs dated before the month shown and runs asked of the runners past their day, each with its due day and the same row and keys as a calendar day (fix round 1, review I1, M1). The mockup has no such state. | The calendar shows this month and the next; without it a run from an earlier month counted in "N yours" with no way to finish or give it back, and openRunsNear's past asked pickups and dropped deliveries had nowhere to show. | None known. |
| The switch reads "Sheet runs" with "N yours" (", N asked" with the pool on) on its own line under it, as the mockup draws it, where spec 7 writes "Sheet runs (N yours)" (fix round 1, review M6). | The mockup is the authority for layout; spec 11 does not fix these words. | None known. |
| Done refuses an empty count with "Type a number. A guess is fine.", as the mockup does (fix round 1, review M3). | A drop-off's field is filled with the plan; an empty one is a slip, not "the plan". | None known. |
| Update with the counts already on the record goes back saying "Saved. You have ..." and writes nothing; any other refusal from `setCarrying` shows as an error (fix round 1, review M5). | A later refusal must never read as saved. | None known. |
| An asked run reads as the mockup's: "Drop off N blank sheets" or "Pick up signed sheets", then "Before a shift on <day>" (a delivery's shift) or "After a shift, from <day>", then "<part of town> · near <street>". No name, no house number until it is taken (fix round 1, review M4). | The mockup's words, with the volunteer's name left out (C4). | None known. |
| The Runners tab shows a runner's own corrected signed count (`signedTotal`) as one badge, "N signed as <first> counted them", in place of the pickup stacks whenever the two differ; the stacks still feed the late lines (fix round 1, review M7). | Organizers see what the runner says they have. | A late line may name a stack the runner already counted away. |


## 2026-12-07, the board's cards (Task F1)

| Decision | Why | Cost if wrong |
|---|---|---|
| Card ids name their source: `run:<id>`, `ask:<id>`, `plan:<booking>`, `out:<booking>`, `shift:<booking>`, `report:<booking>`. The board's actions take the id and call the existing save for that source. | Nothing new is stored for a card (spec 8.2); the id is enough to find the record again. | None known. |
| Answered asks are filtered, not closed: the board shows each person's newest open ask only, and only while `unanswered` (moreSheets' own rule, now exported) says so and nothing planned it after it was asked (a giver on its shift's plan, or a runner on a delivery). | Closing asks would change the status tag (4.4), which reads the newest open ask. One rule for both. | An ask stays open in the table forever; a later cleanup may close them. |
| No `sheet_ask(org_id, person_key)` index: the board reads the group's open asks once (`openAsks`), not by person. | B1 carry: add it only if the board queries by person. | None known. |
| A board action never undoes an ask, so the B1 risk (a synced Undo of an ask deleting a stack a later plan points to) is not reachable from the board. | B1 carry: checked, not guarded. | None from the board. |
| `cantDo` is not called from the board. Give it to someone else, Change runner and I set it up myself take the old runner off in the same batch (`clearRunner`, which also clears When and where) and give the run through `planRunIn`. | `cantDo` is the runner's own give-back: it refuses anyone but the runner and writes as the volunteer. The organizer's change is one batch with one Undo. | None known. |
| A moved group names a runner for Blank sheets to collect through a delivery run with that runner on the shift's day (`planRunIn`); a drop spot or At the shift go through `markAssigned`. At the shift is giver `member`, the organizer who chose it. | `markAssigned` refuses a runner in a moved group ("Plan the drop-off to name a runner"). | A runner who meets the volunteer elsewhere reads as a drop-off. |
| Get the blank sheets back adds a pickup run with `sheet_run.blank` set (migration `0025_sheet_run_blank`), for the cancelled booking, with the sheets the person holds. ~~A pickup run whose booking is cancelled is a blank-sheets pick-up; the board's own Mark done writes the ledger.~~ Superseded in fix round 1, below. | No new column at first. | Superseded. |
| "<name> keeps them" writes a dated note on the person: "Keeps the blank sheets after dropping the <Wednesday 16 Dec> shift." The shift card is gone while that note is there. | A tracked write with Undo that an organizer can read on People; no new column. | Editing the note's text brings the card back. |
| A dropped shift is a card while its shift is today or later, the booking was not swapped, and the person's own ledger shows blank sheets out. One card per person, the soonest dropped shift. | Sheets in hand are person-level (A5b). | None known. |
| A report card shows from 6 pm the day after the shift (the Updates line's time) for up to 14 days (`LATE.reportOfferDays`), in moved and synced groups. | Same rule as spec 6's Updates line, so the two never disagree. | None known. |
| Signed sheets with nobody to collect them is any still-out row with no runner, no pickup run, no collector, and a way back that names nobody (pickup, unsure, a drop spot with no keeper, or none given). "I'll bring them to you" is a `bring` card at stop 6, a planned return. | Spec 8.2 gives stop 5 to "no collector"; bring has one, an organizer. | Bring could read as stop 5; a one-line change in `stopOfCard`. |
| "I'll do it myself" and "I set it up myself" show only when the viewer is on People, marked Runner, under their sign-in email (spec 7). The card list takes the viewer for that. | Spec 7, Decision. | None known. |
| Last call reads the newest `contact` row: "Lea called Kai, Fri 11 Dec: left a message." A text reads "messaged", an email "emailed". | Spec 11: message, never text. | None known. |
| A Card carries `when`, `runnerKey`, `sheets` and `blank` beyond the brief's fields. | The top line, Whose runs, the signed count under Done, and the stop of a blank pick-up need them. | None known. |

### Fix round 1 (review I1 to I3, M1 to M5)

| Decision | Why | Cost if wrong |
|---|---|---|
| A blank pick-up is marked on the run, `sheet_run.blank`, read only through `isBlankPickup` / `isSignedPickup` in `src/lib/schedule/custody.ts`. Every pickup reader branches on it: `finishRun`, the runner page's words and Done, `openRunsNear`, `calledOff`, `callOffPickup`, `stillOut`, `lockedWords`, `nameCollector`'s run fill, `openPickupRun`, `sheetCounts`, Who has sheets. | Review I1, I2: a rule that only `board.ts` knew let other modules read blank sheets as signed. A column cannot drift from a booking's state. | None known. |
| `finishRun` on a blank pick-up writes "Sheets passed to someone else" on the volunteer and "Blank sheets delivered" on the runner's stock (C3), never "Signed sheets with runner". The runner's Done and the board's Mark done both reach it. | One place for the ledger, whoever presses Done. | None known. |
| The runner's page reads a blank pick-up as "Pick up N blank sheets from <first>", "<first> dropped the shift on <day, time, place>", asks "How many blank sheets did you get?", and after Done says "Saved. You have N blank sheets." The pool reads "Pick up blank sheets". A blank pick-up called off reads "Your organizer took this pickup off the plan. Nothing to collect." | Spec 8.2's "Blank sheets", in the pattern of the signed words. | Words only. |
| "<first> has them" (`settleNotCome`) shows and works in moved groups only. | Spec 9: a synced board has no run actions (review I3a). | None known. |
| A synced drop-off ask with a booking that has a plan offers "Give it to a runner", which names the runner on the plan (`markAssigned`). A synced ask with no booking or no plan shows read only: no chooser, no Call. No card ever shows an empty Give it to list. | Review I3b, I3c; the mockup has no Call on a card with no runner. | A synced ask with no booking waits for its person's next booking to be named. |
| Card words chosen here, not in the spec (review M1): the collect card's title "N blank sheets for <first> to pick up" and its key "Give it to"; "Nobody is set to collect <first>'s signed sheets yet."; the ask reasons "<first> asked today, on their own page." and "<first> asked when booking." (with "Picks them up from someone." for a pick-up); the disputed delivery card, a Needs someone card with "<runner> marked it done, and <first> says the sheets haven't come." and the keys Call <first> and "<first> has them". | The spec names the kinds, not these lines. F2 or Dom may change them. | Words only. |
| The board computes answered asks from the runs and handoffs it already read (`unansweredFrom`, the same rule `unanswered` now calls) and reads history only for live runs (`record_key` in their ids). | Review M3: no query per person, no full history scan. | None known. |
| Every board action checks its card again under the lock: `doItMyself` on signed sheets (still out, no collector, no runner on a signed pickup) and keeps the report's sheet count; `droppedShift` for keeps them and Get the blank sheets back (not swapped, today or later, not kept already, no live blank pick-up); `markDone` through `finishRun` with the run's runner key. | Review M4. | None known. |
| Only routes under `src/routes/(app)` and modules under `src/lib/server` may import `src/lib/server/app/board.ts` or `src/lib/schedule/boardCards.ts`; a test scans `src` for importers. | Review M2. F2's `BoardCard.svelte` under `src/lib/components` will need the `Card` type: it should import a type-only re-export through a server-free path, or the rule widens to `src/lib/components` in F2 with the controller's yes. | One test line in F2. |

## 2026-12-07, the board on /pipeline, Highlights and the saved view (Task F2)

| Decision | Why | Cost if wrong |
|---|---|---|
| The saved view is `member.pipeline_view` (`highlights` or `board`, null opens Highlights; migration `0026_member_pipeline_view`). `?view=` saves it on the page load, untracked, like `updates_seen_at`. | Spec 8.1 and the brief's `?view=board`; a preference is not a record anyone undoes. | A shared link with `?view=` changes the opener's saved view. |
| "Saved: Pipeline opens on ..." shows only when the save changed the stored view and the new view is not the one this visit opened on. Each view's switch link carries `&opened=<view>`; with none, the stored view is where it opened. | The mockup's rule (parity, "Switching views saves it"): switching away says so, switching back says nothing. The server has no other memory of where a visit began. | After opening a stop, the board's links drop `opened`, so switching to Highlights then says Saved even for someone who began there. The line is still true. |
| `?stop=<n>` opens the board at that stop, and `?stop=all` shows every stop, without saving a view; with no `?stop` the saved view decides. A board with no stop open has `stop` null. Links from elsewhere (`Go to 3`, a job's way back) still land on the board. | Spec 8.1: Show every stop; the existing links all carry `?stop=`. | None known. |
| With the petition off the page is today's: rows, the default stop, no board and no Highlights, whatever `?view=` says. | Spec 8.4: no sheet handoffs, so today's rows only. | None known. |
| Opening stop 3 says "its cards and its people show.", as stop 7 does; the mockup's code says "only its cards show." for 3 while it draws stop 3's rows under the cards. | The words would be wrong for what the page shows. | One line of words; Dom may prefer the mockup's. |
| The open stop's dropdown, when its stop shows only cards, ends with "See its cards below" (to `#board`) in place of "See all N below". | There are no rows below to see. | None known. |
| "Opens on the full Pipeline, since that's where you left it." shows on a bare `/pipeline` that opens on a saved board; the mockup's words. | The mockup's line on Lea's landing. | None known. |
| Highlights' end page says "N things you skipped are still waiting, for later or for someone else."; the mockup names Lea. | No organizer's name is fixed in the app. | None known. |
| "N sheet runs need a runner." counts drop-off, pick-up and Blank sheets to collect cards with no runner. | All three are given to a runner from the card. | Collect cards can go to a drop spot too. |
| Your runs lists In progress cards whose runner is the organizer's own People record, matched by sign-in email (`personForOrganizer`), as in the mockup. | Spec 8.3 and the brief. | None known. |
| Whose runs lists the runners on the cards, not every person with the Runner mark. | A runner with no card would show an empty board. | A runner with no runs is not offered; their load is zero anyway. |
| Card tags: Drop off, Pick up, Blank sheets to collect (spec 8.2's Decision), Shift dropped, No report yet; "I'll bring them to you" wears Pick up. | The mockup has no tag for a return the volunteer brings; it is signed sheets coming back. | One word. |
| A card's Save (When and where) is an action key, not the mockup's primary, and Highlights' end page Back is a row key. Show me the first one is the only primary. | One primary action per screen; several cards can be open at once. | Slightly less weight on Save. |
| The card's types moved to `src/lib/schedule/cardShape.ts` (types only), re-exported from `boardCards.ts`. `BoardCard.svelte` and `Highlights.svelte` import the types from there, so the importer rule for `board.ts` and `boardCards.ts` stands unchanged. | F1's note: a type-only path with no server code, without widening the rule. | None known. |
| With the petition on, stop 2's rows no longer show (the board stands in their place); the earlier tests for stop 2's rows and the W7 move line now run with the petition off, where the rows remain. | Spec 8.4: only stops 1, 3 and 7 keep rows. | Stop 2's row badges show only in its dropdown now. |

### Fix round 1 (review I1, I2, M1 to M7)

| Decision | Why | Cost if wrong |
|---|---|---|
| Every link that carries `?view=` (the switch links, Show me the first one, Skip, Back to highlights, and a card's Never mind, whose way back may carry it) sets `data-sveltekit-preload-data="off"`. `Button.svelte` takes `preload="off"` for it. | Review I1: the app preloads on hover, and that load saves the view. | A link added later with `?view=` must set it too; a test checks every such link on the page. |
| A run card whose person has no shift on record reads "Run set for <Tue 8 Dec>" on its top line (the run's own day), never "Before <first>'s shift". `whenWords` takes `onShift`. | Review I2: the card said a shift and "No shift booked yet" at once. New words; the spec has none for it. | One line of words. |
| The page's own links (the stops, Show every stop, Whose runs, This week, Everyone, Back to highlights) carry `&opened=<view>` while the visit began on a view other than the saved one. Where it began on the saved view, the links stay bare. | Review M1: switching back says nothing on every path. | None known. |
| This week and Everyone keep the open stop and Whose runs. | Review M5. | None known. |
| A board action refuses when the petition is off ("That card has changed. Look again."), before any save. | Review M4: the server matches spec 8.4. | None known. |
| Highlights skips the Pipeline's rows and keys: `pipeline()` runs only for the board and the rows. | Review M7. | None known. |

## 2026-12-07, calls, reminders, notes and labels in a synced group

| Decision | Why | Cost if wrong |
|---|---|---|
| In a synced group an organizer logs a call (person page, People's After a call, Who to call), sets a reminder, adds a note and sets Good to know, Parts of town and Groups labels, as in a moved group. These actions use `answerer`, not `changer` (`src/lib/server/app/guard.ts`). Test: `tests/routes/app.test.ts`, `tests/routes/callPage.test.ts`. | Dom, 2026-12-06: the person page looked like a dashboard but nothing could be recorded on it in the live group. These are the app's own records, which a read never touches, so nothing reaches the workbook. The guard's comment already named logging a call. | The workbook's Last contact, Status and Next step are not filled by a logged call; they are still typed on People. |
| The runner tick (Can deliver and pick up petition sheets) stays moved only. | A synced group's read writes every People column over, `can_run_sheets` included, so a tick in synced would be undone within minutes. | A synced group cannot mark runners in the app; the Sheet log's Who delivers and Who picks up name them. |
