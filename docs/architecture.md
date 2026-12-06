# Architecture

## Shape

```
organizer's workbook (Google Sheet, read only)
        |  service account, spreadsheets.readonly
        v
  fetcher  -->  grids  -->  reader (pure function)  -->  rows + problems
                                                           |
                                                           v
                                     Postgres on Neon (every group table has org_id)
                                                           |
                                                           v
                              SvelteKit pages, rendered on the server
```

The reader is a pure function from cell grids to rows and problems. It is tested on made-up workbooks. The fetcher is thin: it gets the grids from Google and does nothing else.

## Module map

| File | Owns | Test |
|---|---|---|
| `src/routes/+page.svelte` | The home page: the name, the sign-in link, and links to Privacy and Terms. | `tests/smoke.test.ts`, `tests/routes/legal.test.ts` |
| `src/routes/privacy/`, `src/routes/terms/` | The privacy page and the terms, open to anyone. Google checks them before the sign-in screen can leave Testing. | `tests/routes/legal.test.ts` |
| `src/lib/server/db/schema.ts` | The tables: `org`, `member`, `session`, `operator_session`; the mirrored tables `person`, `place`, `event`, `shift`, `booking`, `availability`, `priority`, `sheet_request`, `handoff`, `signup_answer`, and from the optional Home data tab `count_change`, `count_source` and `home_setting`; and `import_run`, `import_row`, `problem`. | `tests/db/scoping.test.ts`, `tests/mirror/store.test.ts` |
| `src/lib/server/db/client.ts` | `getDb()`: the Neon connection, made on first use from `DATABASE_URL`. `makePool` adds a listener for errors on idle connections (it logs the error's code or name only) and closes idle connections after 5 seconds. The `Db` type is shared with tests. | `tests/db/client.test.ts` |
| `src/lib/server/db/scope.ts` | `forOrg(db, orgId)`: the scoped query helper. | `tests/db/scoping.test.ts` |
| `tests/helpers/db.ts` | `testDb()` (a fresh in-memory Postgres with the migrations applied) and `makeOrg()`. | `tests/db/scoping.test.ts` |
| `src/lib/server/auth/session.ts` | Create, read and delete member and operator sessions. Only the SHA-256 of a token is stored. | `tests/auth/session.test.ts` |
| `src/lib/server/auth/google.ts` | The Google client (a missing `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` or `ORIGIN` throws `MissingSettingError`, which names the variable only), `isOperator`, `memberForGoogle` and `requireMember`. | `tests/auth/access.test.ts` |
| `src/hooks.server.ts` | Reads the two cookies and sets `locals.member`, `locals.org` and `locals.operator`. | No test of its own. The session reads it calls are in `tests/auth/session.test.ts`; `activeOperator` is in `tests/auth/access.test.ts`. |
| `src/routes/sign-in/`, `src/routes/sign-out/` | Start and finish Google sign-in, and end both sessions. | No route test. What they call is tested: `memberForGoogle` and `googleClient` in `tests/auth/access.test.ts`; `clearSignIn` and the session functions in `tests/auth/session.test.ts`. |
| `src/routes/admin/` | The operator form: create a group, add someone. The load and every action answer 404 to anyone but an operator. | `tests/auth/access.test.ts` |
| `src/routes/home/` | The signed-in landing page: the group's name, when it last matched, and for an organizer the read error (with the address to share with when the workbook is not shared), the count of rows to fix and a link to Connect. A viewer sees the name and the last-matched line only. | `tests/auth/access.test.ts`, `tests/routes/connect.test.ts` |
| `src/routes/home/connect/` | Organizers only. Connect a workbook (the address to share, a link field, then `runRead` at once), see when it last matched and the counts per tab, "Check the workbook now", and "Stop reading this workbook" with a confirm step that works without JavaScript. | `tests/routes/connect.test.ts` |
| `src/routes/home/problems/` | Organizers only. "No workbook is connected yet." with a link to Connect, or the Problems list grouped by tab, each as the row, the column and `problemWords`, with a link that opens the workbook. Returns tab, row, kind and column only, never a cell. A synced group also gets "Changes for the workbook": each held or given-up write with who and which shift in words (`sheet_write.about`) and a Dismiss button (`dismissWrite`). | `tests/routes/connect.test.ts` |
| `src/lib/words.ts` | Every sentence the organizer reads about a problem row or a failed read: `problemWords`, `readErrorWords`, `parseReadError`, `lastMatchedWords`. A kind with no words gets a fallback. | `tests/words.test.ts` |
| `src/lib/server/mirror/screens.ts` | What the screens read: `readGroup` (fresh), `newestCounts`, `problemList`, `rowsToFix`. | `tests/routes/connect.test.ts` |
| `src/lib/server/mirror/stop.ts` | `stopReading`: one transaction under the group's lock that clears `workbook_id`, `last_read_error` and `last_matched_at` and deletes the mirrored rows, `import_row`, `problem` and `import_run`. | `tests/routes/connect.test.ts` |
| `src/routes/+layout.svelte` | The favicon (the Plateworks mark), the self-hosted Atkinson Hyperlegible 400 and 700, and the shared styles: ground, ink, accent, the 56px button, the amber box. | `tests/smoke.test.ts` |
| `drizzle/` | The generated migrations, in order. | `tests/db/scoping.test.ts` |
| `scripts/migrate.mjs` | Plain Node, run by `npm run build` before `vite build`. `decide(env)` returns run, skip or fail; `urlOf(env)` prefers `DATABASE_URL_DIRECT`. Applies `drizzle/` with drizzle-orm's Neon migrator and logs one line. Never logs the address. | `tests/scripts/migrate.test.ts` |
| `scripts/docs_check.py` | The documentation standard's mechanical checks. Vendored, unchanged. | `tests/docs.test.ts` |
| `src/lib/workbook/shape.ts` | The workbook's shape: the `TABS` constant (each tab's name, header row and headers), `COMPUTED` (read columns the workbook fills with a formula), `SIGNUP_TABS`, `NOT_READ`, `tabsToRead` (Places when the workbook has it, else Locations and Events), and `locate`, which finds each header of those tabs in a grid of cells. | `tests/workbook/shape.test.ts` |
| `tests/fixtures/crowd.ts` | `withCrowd()`: 200 more made-up people and their rows on every tab, the same on every run, with edge cases on purpose (odd names, a shared name, missing contact details, full and over-full shifts, a double booking, problem rows). | `tests/workbook/crowd.test.ts` |
| `tests/fixtures/workbook.ts` | `makeWorkbook()`: a made-up workbook with the real tab names and headers, plus helpers that edit a copy. `withPlaces()` moves its Locations and Events rows onto one Places tab. `withLeftoverRows()` adds rows no one typed in (checkboxes, computed values, form settings, error values) that must read as blank. | `tests/workbook/shape.test.ts` |
| `src/lib/workbook/cells.ts` | Cell parsers: `parseDate`, `parseTimeRange`, `parsePhone`, `parseYes`, `parseStatus`, `parseSpots`, plus `parseText` and `parseNumber`. | `tests/workbook/cells.test.ts` |
| `src/lib/workbook/tabs/common.ts` | `Problem`, `ProblemKind`, `countedColumns` (the columns that decide whether a row is blank), and `readTab`, which walks a tab's rows and skips blank ones. | `tests/workbook/tabs.test.ts` |
| `src/lib/workbook/tabs/*.ts` | One parser per tab (`parsePeople`, `parseShifts`, `parsePlaces`, `parseLocations`, `parseEvents`, `parseAvailability`, `parsePriorities`, `parseSheetLog`) and `parseSignups`, shared by the three signup tabs. | `tests/workbook/tabs.test.ts`, `tests/workbook/places.test.ts` |
| `src/lib/workbook/keys.ts` | `norm` and the record keys: `personKey`, `placeKey`, `eventKey`, `shiftKey`, `bookingKey`, and `keyring`, which appends `#2` to a key already used. | `tests/workbook/read.test.ts` |
| `src/lib/workbook/read.ts` | `readWorkbook`: the whole workbook into keyed records, `originals`, problems and counts per tab. Matches names and places across tabs. | `tests/workbook/read.test.ts` |
| `src/lib/workbook/match.ts` | `placeShifts`: groups Shifts rows into shifts and bookings, sets spots, and lists double bookings and shifts over their spots. | `tests/workbook/read.test.ts` |
| `src/lib/server/mirror/store.ts` | `applyRead`: stores one good read as a group's mirror, in one transaction under a per-group lock. `GroupMovedError`, `WorkbookChangedError`, `NewerReadError` and `StoreError`. | `tests/mirror/store.test.ts` |
| `src/lib/server/mirror/fetch.ts` | `fetchWorkbook` (tab titles, then one `values:batchGet` for the tabs present, each matched to its app name exactly, else by `norm` when only one title matches; a 20-second timeout, or `INTERACTIVE_TIMEOUT_MS`, 8 seconds, when a person waits), `sheetIdFromLink`, `serviceAccountEmail`, `serviceAccountEmailOrNull`, and `googleToken`, the read-only service-account token. | `tests/mirror/fetch.test.ts` |
| `src/lib/server/mirror/run.ts` | `runRead`: fetch, read and store one group, or record why not. `runAll`: every mirroring group, one after another, each dated when it starts. | `tests/mirror/run.test.ts` |
| `netlify/functions/read-workbooks.mts` | The scheduled function, `*/15 0-4,11-23 * * *`: every 15 minutes from 6 am to midnight Eastern. Calls `runAll` (mirror groups are read; a synced group only has its due writes drained), then `upkeep`, then refreshes the synced group list the minute check reads. First, `backstopRead` reads each synced group (taken from the database) when Drive's modified time differs from the last good read, or when Blobs or Drive cannot answer. | No test of its own: it only calls tested functions (`backstopRead` in `tests/sync/watch.test.ts`). `runAll` is tested in `tests/mirror/run.test.ts`. |
| `netlify/functions/check-workbooks.mts` | The scheduled function, every minute. For each synced group it asks Drive when the workbook last changed, and opens the database only when that changed or a write is waiting; then it reads and drains. Keeps its state in Netlify Blobs (`src/lib/server/sync/watch.ts`): the synced group list, the last modified time per group, and a pending-write flag that `flush` in `src/lib/server/app/book.ts` sets and the check clears when the outbox is empty. | `tests/sync/watch.test.ts`. |

| `src/lib/schedule/dates.ts` | Dates in the group's zone (`todayIn`, `zonedInstant`, `mondayOf`), and the words for dates, times, names and phones. | `tests/schedule/dates.test.ts` |
| `src/lib/schedule/personWords.ts` | `personWords`: the words next to a name on the schedule ("Booked. Has not answered the reminder yet", "Asked Wednesday", "New. Picked this spot online"). | `tests/schedule/personWords.test.ts` |
| `src/lib/schedule/month.ts` | `monthWeeks`: the 28-day calendar's four weeks from a Monday, one row per shift with its marks. | `tests/components/month.test.ts` |
| `src/lib/schedule/needs.ts` | `needsYou`: the needs-you items from shifts, nearest first, less what "Set aside for today" hides; `groupPetition` folds petition requests into one row each. | `tests/schedule/needs.test.ts` |
| `src/lib/schedule/messages.ts` | Every message the app writes, as pure functions, and `gmailLink`. No answer link before the move. | `tests/schedule/messages.test.ts` |
| `src/lib/schedule/csv.ts` | `parseCsv`, and `guessField`, which sets a contributions or donations column to Leave out. | `tests/schedule/csv.test.ts` |
| `src/lib/server/app/schedule.ts` | `shiftsBetween` and `describeShifts`: shifts with their place or event and the people on them; the day and range sentences. | `tests/app/schedule.test.ts` |
| `src/lib/server/app/book.ts` | The booking rules: `placePerson`, `answer`, `movePerson`, `lapsePencils`. Capacity and overlap under the group's lock. | `tests/app/book.test.ts` |
| `src/lib/server/app/history.ts` | `TRACKED`, `inGroup`, `insertTracked`, `updateTracked`, `deleteTracked`, `logChange` and `undo`. | `tests/app/book.test.ts` |
| `src/lib/server/app/updates.ts` | `openUpdates` (the window's start: two days on a first visit, else the last visit once an hour has passed; kept in `member.updates_seen_at` and `updates_since`) and `updatesFor` (every needs-you item, then changes and sign-ups grouped by day in the group's zone, newest first). | `tests/app/updates.test.ts` |
| `src/lib/server/app/places.ts` | Places and events: the list, one place, adding, changing the days and times, removing, spots on a shift, and `extendShifts` (28 days ahead). `rulesFromWorkbook` at the move. | `tests/app/places.test.ts` |
| `src/lib/server/app/people.ts`, `personEdit.ts` | The People list, who to contact first, one person's page, and every change on a person. | `tests/routes/app.test.ts` |
| `src/lib/server/app/week.ts` | The week's plan and setting its priorities. | `tests/routes/app.test.ts` |
| `src/lib/server/app/outbox.ts`, `recipients.ts`, `askFree.ts`, `refill.ts` | The messages offered now, "I sent it", the week's recipients, who to ask about next week, and who fits an open spot. | `tests/routes/app.test.ts` |
| `src/lib/server/app/petition.ts`, `after.ts` | The petition add-on's numbers, holders, runs, handoffs and checks, its needs-you items, and the after-shift record. | `tests/app/petition.test.ts` |
| `src/lib/schedule/fit.ts`, `callWords.ts` | Who fits an open spot, by day: `usualOn` ("Every day" fits every day), `contactFlags` (phone missing, a phone to check, email missing), `bestSpot`, and `callTier`, the call list's groups. The words for each group. Shared by the call list, the open spots board and Refill. | `tests/schedule/fit.test.ts` |
| `src/lib/server/app/callList.ts` | `fitContext` (the next 14 days' open shifts and who fits each, in one pass), `callRows` (Who to call, best call first, as the workbook Home tab's section 5) and `openBoard` (places by day, each open shift counted by who could go). | `tests/app/callList.test.ts`, `tests/routes/callPage.test.ts`, `tests/routes/openBoard.test.ts` |
| `src/lib/server/app/homeNumbers.ts` | Home's numbers: `groupSettings` (Home's Settings while the workbook is read, else the app's), `homeNumbers` (the total as the three Shifts stages plus the counts typed on Home, this week, by source, the weeks) and `stillOut` (signatures with shift volunteers and no retriever). | `tests/app/homeNumbers.test.ts` |
| `src/lib/server/app/stages.ts` | `stageOf` (a Sheet log row's stage, the workbook's Status rule), `stackCards` (every stack, with who takes the next step or Not assigned) and `runsAhead` (deliveries and pickups in the next 7 days). | `tests/app/homeNumbers.test.ts`, `tests/routes/petitionStages.test.ts` |
| `src/lib/server/app/today.ts`, `src/lib/components/TodayBoard.svelte` | The Today board at the top of Schedule: one count per job, in pipeline order, red when it needs action today. | `tests/app/today.test.ts` |
| `src/lib/workbook/tabs/homeData.ts` | `readHomeData`: the optional hidden Home data tab (the typed counts' history, the counts now, Home's Settings), each block found by its headers. `readWorkbook` attaches it as `homeData` only when the tab is there; it is outside the row-by-row balance. | `tests/workbook/homeData.test.ts` |
| `src/lib/components/Reach.svelte` | How to reach a person: phone with Call and Text, Email, or Phone missing, Check number and Email missing in red. | `tests/routes/callPage.test.ts` |
| `src/lib/server/app/volunteer.ts`, `tokens.ts` | Public pages: a person, ask or runner link to its group; open spots; matching a sign-up by email then phone. | `tests/routes/app.test.ts` |
| `src/lib/server/app/settings.ts` | Members, time zone, the goal, `moveOver`, `moveBack`, and `upkeep` for groups that moved. | `tests/routes/app.test.ts` |
| `src/lib/server/app/exportBook.ts`, `importList.ts` | The Excel export of everything, and bringing in a CSV or Excel list. | `tests/routes/app.test.ts`, `tests/schedule/csv.test.ts` |
| `src/lib/server/app/guard.ts` | `member`, `organizer`, `changer` (403 in mirror mode), and the one-time saved note with its Undo. | `tests/routes/app.test.ts` |
| `src/routes/(app)/` | The signed-in pages: schedule, people, places, week, messages, refill, book, after, petition, updates, changes (a 308 to updates; it keeps the Undo action), export, import, settings. | `tests/routes/app.test.ts` |
| `src/routes/(public)/` | The pages with no sign-in: `/v/` a person's own page, `/a/` an ask, `/r/` a runner's errand, `/join/` sign up, `/free/` when are you free. | `tests/routes/app.test.ts` |
| `src/lib/components/` | Shared pieces: the marks, the needs-you card, a day row (`DayRow.svelte`), the 28-day calendar (`MonthGrid.svelte`), a message card, a copy block, the place form. | Rendered by the pages above. |
| `src/lib/components/SpotPicker.svelte` | The volunteer's open-spot picker on `/v/[token]` and the `/join` fallback: a list by day with a part-of-town filter, and a strip of the days with open spots. Radio buttons and CSS choose the view, the day and the part of town, so it works without script. The page passes the control for one spot as the `take` snippet. | `tests/components/spotPicker.test.ts` |
| `src/lib/styles/tokens.css`, `materials.css` | The design tokens (the only hex colors in `src/`), then the materials, base type, frame parts, controls and paper. Imported once by `src/routes/+layout.svelte`. | `tests/components/controls.test.ts` |
| `src/lib/schedule/spotFilter.ts`, `byPlace.ts`, `placeAnchor.ts` | `spotFilter` and `parseSpotQuery` (the When, Time of day and Part of town filters over open spots, and `overlapsHeld`, the same-time rule); `byPlace` (shifts grouped by place for the schedule day); `placeAnchor` (the anchor a place's block gets, so a link can jump to it). | `tests/schedule/spotFilter.test.ts`, `tests/schedule/byPlace.test.ts` |
| `src/lib/components/OpenSpots.svelte` | The open spots a volunteer checks, as one POST form: three filter trays, a count, "Show more days", and a take key. With a `formId` (the sign-up page) the filters and "Show more days" are submit keys of that form with `formnovalidate`, so typed fields and checked spots stay. | `tests/routes/join.test.ts`, `tests/routes/personLinks.test.ts` |
| `src/lib/components/Menu.svelte`, `NeedMenu.svelte`, `CopyButton.svelte` | A menu built on `<details>`, so it opens without script (`Menu`), the needs-you row's menu (`NeedMenu`), and a key that copies a link or text (`CopyButton`). | `tests/components/controls.test.ts`, `tests/components/dayRow.test.ts` |
| `src/lib/components/TurnedOff.svelte` | What a volunteer sees on a link an organizer turned off: the group, Call, Text and Email keys, and the way back to sign-up. `turnedOff` in `src/lib/server/app/tokens.ts` finds the group for such a token (it reads `token` and `org` without a group id, as `findToken` does; the token is all a volunteer has), and `linkProblem` in `volunteer.ts` builds the words. | `tests/components/turnedOff.test.ts`, `tests/routes/personLinks.test.ts` |
| `src/routes/(app)/people/[key]/call/` | The call page for a New person: the number, a way to start the call, a ready text, and the keys that log what happened. Anyone not New is sent to their page. | `tests/routes/callPage.test.ts` |
| `src/lib/components/Button.svelte`, `SwitchBank.svelte`, `Stepper.svelte` | The controls: a button or link in four weights, a tray of filter keys with counts, and the Earlier and Later pair. | `tests/components/controls.test.ts` |
| `src/lib/components/petition/` | The petition page's drawings: `Gauge.svelte`, `PaceChart.svelte`, `WeekBars.svelte`, `WeekGoalBars.svelte` (signatures by week against the weekly goal), `PlaceBars.svelte` and `FactBar.svelte`, hand-drawn SVG scaled by `scale.ts`. Each chart sits in a named, keyboard-scrollable region. Words for them: `src/lib/schedule/petitionWords.ts`. | `tests/components/petition.test.ts` |
| `src/routes/(app)/+layout.svelte` | The frame: one-row top bar, status line, saved-note toast with Undo, footer with Sign out. The toast posts Undo to `/changes?/undo`. | `tests/routes/frame.test.ts` |
| `src/lib/server/dev.ts` | The local preview with made-up data. Never in a build. | None. |
| `src/lib/server/devCrowd.ts` | For `VHQ_DEV=crowd`: the app's own made-up records (contacts, notes, reminders, labels, sheet runs, the goal and checks, the week's recipients). Never in a build. | None. |

Each later task adds its row here when it lands.

## Workbook shape

The tab names, header rows and header texts live in one place, the `TABS` constant in `src/lib/workbook/shape.ts`. Priorities is the one tab whose headers are in row 4. Six tabs are never read (`NOT_READ`).

`locate` finds each column by its header text, trimmed and without regard to case, anywhere in the header row. It never uses a position. A column the organizer adds or moves breaks nothing, and a missing tab or header comes back by name. The three signup tabs are located only for Full Name, Email and the phone header; every other column there is a question and its answer. The tests use `tests/fixtures/workbook.ts`, which holds made-up rows only.

## Parsers

Each tab parser takes a grid and that tab's located columns and returns `{ rows, problems, rowsIn }`. It reads one tab and knows nothing about the others. Every row keeps its 1-based `sourceRow` and the whole `original` row, extra columns included.

A row no one typed in is skipped and not counted in `rowsIn` or listed (ruling R24, Review Focus 3). `countedColumns` picks the columns that decide: the tab's read headers less `COMPUTED` (Spots on Shifts, Status now (automatic) and Shifts placed on Places, Shifts placed on Events, Placed that week on Availability, ID and Status on the Sheet log). Columns outside the read headers never count: the Locations form settings, Priorities' "Shifts booked that week" and "Still needs a shift", a column with no header. On the three signup tabs every column with a header counts, since each one is kept as an answer. In the counted columns a cell counts only when it is not blank, not a checkbox and not a formula's error value (`isErrorValue`: `#N/A`, `#REF!` and the other Sheets error codes, alone or followed by Google's explanation, such as `#N/A No matches are found in FILTER evaluation.`). A ticked or unticked box alone is not a row, because the workbook fills them down the tab. An error value alone is not a row either: an ARRAYFORMULA with nothing to show leaves `#N/A` in its first cell.

A problem holds the tab, the sheet row, a kind and the exact header text. It never holds a cell value. A Shifts row with a text date, an unreadable time or an unknown status is listed and not placed. A short phone or a text Date asked is listed and the row is still placed. A Locations row with no name is `no-name` and not placed, since a place is found by its name. On Places, a Location row with no Name is `no-name`, an Event row needs its Date (events) as an Events row needs its Date, and a Type other than Location or Event (in any capitals) is `unknown-type`; each is listed and not placed.

A true date arrives as a serial number. A serial outside 1 to 2958465 (9999-12-31) is `date-unreadable`, ruling R25: no date can be made from it, and it must not stop the read. It is treated like a text date: listed, and the row is placed or not as a text date would be. Shifts keep the volunteer and place as trimmed text. Matching between tabs is the reader's job, below.

## Reading a workbook

`readWorkbook` in `src/lib/workbook/read.ts` runs `locate` first, on the tabs `tabsToRead` names: Places when the workbook has a Places tab, and then Locations and Events are ignored even if they are still there; else Locations and Events, as before Places. A missing tab or header returns `ok: false` with its name, and nothing is parsed. Otherwise it runs every tab parser and applies the rules that need more than one tab. It is a pure function: no database and no network.

- **Names.** Names are compared with `norm`: trimmed, lowercased, inner spaces made one. A Shifts Volunteer, an Availability Name and a Sheet log Circulator must match exactly one person on People. No match is `unknown-person`; two matches is `same-name-twice`. Either way the row is listed and not placed. Who delivers, Who picks up and Petition Keeper stay as text and are not matched.
- **Places tab.** A Places row of Type Location is read as a Locations row (Name is Location, Days (locations) is Days) and a row of Type Event as an Events row (Name is Event, Date (events) is Date). An event's Status is Status now (automatic), which already applies a typed override; the typed Status (type to override) is never read. Places and events get the same records and keys either way (`placeKey`, `eventKey`), so bookings and history carry over when a workbook moves to Places. Their rows are recorded under the Places tab. People wanted per shift on an event row is not read: an event's shift has 2 spots unless its Shifts rows say otherwise. The fetch skips Locations and Events when the workbook has Places.
- **Places.** A Shifts Location matches a Locations row by name, else an Events row with the same name on the shift's date. No match, or a blank Location, is `unknown-place` and the row is not placed; when an event has that name on another day, the kind is `event-other-day` instead. A Priorities Place matches a place, else an event of that name (the one in that week when there are several). An unknown one is listed on its own row, column Place, and the week keeps the places that matched.
- **Weeks.** A Week of (Monday) date on Availability or Priorities that is not a Monday moves back to the Monday of its week; the row is listed as `week-not-monday` and still placed. Priorities has one row per place per week (Week of (Monday), Place, Why (note for Dennis)). The reader folds a week's rows, in sheet order, into one priority record keyed `priority:<week>`: the first four Places are its slots, and each filled Why becomes "Place: why" in its notes. A fifth or later place is listed as `too-many-places` and still placed; a blank Place makes no slot. The formula columns Open spots that week and Booked that week are not read.
- **Hours.** A time range with no am or pm at all, such as "9-5", reads as daytime hours: 7 to 11 are morning, 12 and 1 to 6 afternoon, and an end before the start moves to the evening. Sheets turns a typed "9-5" into a date, September 5; a whole date in an hours cell is read back as the month and day typed.
- **Optional columns.** Locations may have an Address column. It is read when present and is not required; without it, a place has no address. The Sheet log's Status is read the same way, and never used: the app works out each stack's stage itself.
- **Sheet log.** Each row is one stack of sheets and one sheet request, keyed `sheetlog:<ID>`. A row with no ID is listed as `no-id` and still placed, keyed `sheetlog:row:<row>` until it has one. The request's date asked is the circulator's Onboarded on People; Deliver to is its delivery address; Due back, else Delivered on plus `OVERDUE_DAYS` (7, the workbook's overdue setting), is its next pickup, and Signatures reported and Reported on are its estimate, both only while the stack is out. Each step the stack has reached is a handoff with the workbook's own words: Delivered on is "Blank sheets delivered" (`:out`); Picked up on is "Filled sheets picked up", or "Filled sheets dropped off" when Who picks up says Volunteer drops off (`:back`), carrying Signatures counted, else Signatures reported; Keeper received on is "Turned in to campaign" (`:keeper`), a record only, carrying Signatures verified. Plan to deliver is read and not stored.
- **Shifts.** Shifts rows with the same place or event, date and time are one shift. Its spots are the first Spots number among its rows, else the place's People wanted per shift, else 2. An event's shift uses its rows' Spots, else 2. A row with no volunteer is an open shift: it makes the shift and no booking.
- **Bookings.** Each row with a volunteer is a booking with its state and the row's own columns (signatures, the three counts, retriever, deliverer, campaign contact, notes, wants to petition near). A person on two shifts that overlap on one date is `double-booked`, and an over-filled shift is `over-spots` on its first row. Both count only pencilled, booked and confirmed bookings, and both leave the rows placed. Each row is listed once.
- **Events.** An event keeps its Status as typed (Going, Maybe, anything), ruling R27; on Places, as Status now (automatic) shows it, and a formula's error value there is no status. Status Going makes it bookable. A ticked Confidential makes it private.
- **Signups.** Each signup row matches a person by email, then by phone digits. No match adds a person marked `isNew`; a later row with the same email or phone joins that same new person. Each row's answers are kept as question and answer pairs.
- **Keys.** Each record has a key built from what the row says (`src/lib/workbook/keys.ts`), unique within its table: a second row with the same key gets `#2` appended.
- **Originals and counts.** `originals` holds every non-blank row of every read tab, with the table and key it went to, or null when it was not placed. For every tab, rows in equals rows placed plus rows listed and not placed. A row that is listed and placed counts as placed.

## Storing a read

`applyRead(db, orgId, result, now)` in `src/lib/server/mirror/store.ts` stores a read that found every tab and header. It runs in one transaction.

- **One read at a time.** The first statement takes `pg_advisory_xact_lock(hashtext(orgId))`, so a second read for the same group waits until the first commits. Then it checks `org.mode` and refuses a group that has moved over with `GroupMovedError`.
- **Rows keep their ids.** Each mirrored table is upserted on `(org_id, source_key)`, where `source_key` is the reader's key. A row the read no longer has is deleted. A row changed in the workbook is changed in place.
- **References are keys.** A booking holds `person_key` and `shift_key`, a shift `place_key` or `event_key`, and so on: the other record's `source_key`, not its id. The tables can be written in any order, and a join goes through `(org_id, source_key)`.
- **The last read only.** `import_row` (every original row and where it went) and `problem` (the Problems list) are replaced whole. One `import_run` row is added with `ok` true and the counts per tab. Runs older than 7 days are deleted.
- **Last matched.** `org.last_matched_at` becomes `now` and `org.last_read_error` is cleared.
- **A newer read always wins.** Under the lock, `store` throws `NewerReadError` when `org.last_matched_at` is later than this read's `now`: a read that started later has already stored. `runRead` reports it as `changed` and nothing is written (ruling R26).
- **A read that outlived its workbook writes nothing.** `runRead` passes the workbook id it fetched. Under the lock, `store` throws `WorkbookChangedError` when `org.workbook_id` is null or different, so a read that fetched before a Stop cannot refill the mirror. `runRead` reports it as `changed`, a skip, not a failure.
- **A failure changes nothing.** Any other error rolls the transaction back and is thrown as `StoreError`, which carries the Postgres error code only. The driver's own error holds the query's parameters, which are cell values, so it is never passed on.
- **Column types.** Workbook numbers are `double precision`, since a cell may hold a fraction. Dates are `date`, times are `HH:MM` text. Three columns are renamed from the reader's field names so that no query has to quote a reserved word: an event's and a shift's `start_time` and `end_time`, a handoff's `where_text`, and a problem's `column_name`.
- **Scoping.** Selects and deletes on group tables go through `forOrg`. Four kinds of statement use the transaction directly, and each carries the group: the upsert (every row has this `org_id`, and the conflict target includes it), the bulk inserts into `import_row` and `problem` (every row has this `org_id`), and the read and update of `org` (by its id).

## Fetching and running

`fetchWorkbook(sheetId)` in `src/lib/server/mirror/fetch.ts` reads the workbook with the service account in `GOOGLE_SERVICE_ACCOUNT_JSON`, scope `https://www.googleapis.com/auth/spreadsheets.readonly`. The variable is read when a function runs, never at import. A missing or malformed key throws `ServiceAccountConfigError`, whose message holds no part of the key.

- **Two calls.** `values:batchGet` fails whole when one range names an absent tab, so the first call is `spreadsheets.get` for the tab titles. The second is one `batchGet` for the tabs that are there, with `UNFORMATTED_VALUE` and `SERIAL_NUMBER`. An absent tab is left out of the workbook, and `readWorkbook` names it.
- **Failures.** 403 is `not-shared`, 404 is `not-found`, any other non-2xx or a network error is `google-error`, and the timeout, which covers both calls, is `timeout`. The scheduled read allows 20 seconds. Connect and "Check the workbook now" pass 8 seconds, so a read a person waits on fits inside Netlify's page time limit, about 10 seconds.
- **A run.** `runRead(db, orgId, now)` fetches, reads and stores. On any failure it sets `org.last_read_error` (a kind, then the tab or header name where there is one, such as `missing-header: Events, Status`) and adds one `import_run` with `ok` false. The failure write takes the same lock and runs only while `workbook_id` is still the fetched one and no newer read has stored (`last_matched_at` is not later than `now`); otherwise nothing is written and the result is `changed`. It changes nothing else: mirrored rows, `import_row`, `problem` and `last_matched_at` stay as the last good read left them. It prunes only failed runs older than 7 days; no `import_row` hangs off a failed run. It never deletes a good run, because `import_row` cascades from it. A group that has moved over is skipped and nothing is written.
- **The schedule.** `netlify/functions/read-workbooks.mts` runs every 15 minutes from 6 am to midnight Eastern and calls `runAll`, which reads every group with a `workbook_id` and mode `mirror`, one after another. Each group's read is dated when it starts, not when the schedule fired. A failure in one group is caught and the next group runs. The query over all groups is a bootstrap query, like auth's.
- **Logs.** Group ids, tab and header names, row counts and error kinds. Never a cell value, never a message from Google or the driver.
- **The pool.** pg-pool re-emits an error on an idle connection on the pool itself. With no listener that crashes the function, so `makePool` listens and logs the code or name only.

## Screens

- **Who.** `/home/connect` and `/home/problems` call `requireMember(event, 'organizer')`, so a viewer gets 403. Every action does too, and refuses a group that has moved over with 403.
- **Connect.** `sheetIdFromLink` takes a full link (with or without the scheme, or a multi-account `/u/1/` link) or a bare id. A link it cannot read shows the `not-found` words and saves nothing. A good one saves `workbook_id` and calls `runRead` at once; if Google then refuses, the id stays and the page says why. With no service account key the page says "The app is not set up to read workbooks yet.", hides the Connect form and "Check the workbook now", and a posted form saves nothing.
- **Words.** `src/lib/words.ts` holds all of it. `org.last_read_error` is stored as `kind` or `kind: detail`; `parseReadError` splits it and `readErrorWords` turns it into a sentence. The kinds `not-shared`, `not-found`, `not-configured`, `google-error`, `timeout`, `missing-tab` and `missing-header` have their own; any other kind (a store error, `crashed`, an unknown one) gets "The app could not read the workbook. It will try again in a few minutes."
- **Last matched.** Written in the group's time zone with `Intl.DateTimeFormat`, as in "2:05pm on Thursday, December 3". An unknown time zone name falls back to UTC.
- **Counts.** The table on Connect is the `counts` of the newest `import_run` with `ok` true. "Rows left out" there is the stored count of rows listed and not placed. The link on `/home` ("rows to fix") counts each sheet row once on the Problems list, so a row that is placed and still listed is in the link and not in the table. The two numbers have different names because they count different things.
- **Problems.** The load returns the tab, row, kind, column and the words. `import_row.cells` is never read by a page. A write the workbook did not take adds its id, tab, column, words and `about` (the person and shift, made when it was queued); never a cell value. The link opens the workbook at `https://docs.google.com/spreadsheets/d/{workbook_id}/edit`, with no tab id.
- **Stop.** The link goes to `?stop=1`, which shows "Stop reading this workbook?" and a "Yes, stop reading" button. Only that button, which sends `confirm=yes`, runs the action, so it works without JavaScript. `stopReading` also clears `last_matched_at` and deletes the group's `import_run` rows, so a reconnect never shows the old counts or time.
- **Copy.** The service account address is always on the page as text. The Copy button appears only after the page loads with JavaScript. Its result ("Copied", or a line saying to copy it by hand when the browser refuses) is in an `aria-live="polite"` region.
- **One primary action.** While the stop question is open, "Yes, stop reading" is the only primary button; "Check the workbook now" turns secondary.
- **Loads read the group fresh.** After a form action SvelteKit re-runs the load with the same `locals`, so Connect reads the group from the database, not from `locals.org`.

## After the reader: the app

- **Two modes.** In mirror mode the pages read the mirrored tables and every change action answers 403 through `changer`. After the move (`org.mode = 'moved'`) the reader stops and the same tables are the app's own. Records the app makes have keys that start with `app:`.
- **Every change.** Runs in `inGroup`: one transaction under `pg_advisory_xact_lock(hashtext(orgId))`, the read's lock. It writes the record and one `change` line with the record before and after. The page shows a note with Undo, held for one page in the cookie `vhq_flash`.
- **Booking.** A shift has spots; pencilled in, booked and confirmed hold one, a +1 does not. A person cannot hold two overlapping shifts. Both are checked inside the locked transaction. A booking row is never deleted; its state moves.
- **Shifts ahead.** After the move each regular place has `shift_rule` rows. `extendShifts` makes the shifts 28 days ahead, skipping any that exist for the same place, date and times. The scheduled function runs `upkeep` for moved groups: extend, and lapse pencil-ins whose shift started.
- **Public pages.** A link's token is the only way a volunteer is known. `findToken` is the one lookup not scoped by group; everything after it is scoped to the token's group. Opening a link changes nothing; a button's POST does. Links work only for a group that has moved over.
- **Messages.** Written, never sent. "I sent it" writes `message_sent` and a contact line.
- **Local preview.** `VHQ_DEV=seeded npm run dev` runs the made-up workbook in memory, dates moved 52 weeks later, signed in as a made-up organizer (`?as=viewer` for a viewer, `?dev-move` to move over). `VHQ_DEV=crowd` does the same with 200 more made-up people. The hook checks `import.meta.env.DEV`, so a build leaves it out.

## Runtime behavior worth knowing

- Pages render on the server. Forms work without JavaScript.
- Every query goes through one scoped helper, so one group never reads another group's rows. The helper is `forOrg` in `src/lib/server/db/scope.ts`. It refuses a table with no `org_id` column, and its `update` and `delete` always carry the group filter. Only `src/lib/server/db/`, `src/lib/server/mirror/`, the connect route and the admin route import a table directly. One more exception: `src/lib/server/auth/` queries `session`, `member`, `org` and `operator_session` without `forOrg`, because a session is found by its token hash before the group is known.

## Sign-in

- `/sign-in` sends the browser to Google with scopes `openid` and `email` only, plus state and a PKCE verifier held in short-lived HttpOnly cookies.
- `/sign-in/callback` checks the state, reads `email` and `email_verified` from the ID token, and ends there when the email is not verified.
- A verified address that is a member gets a session in the cookie `vhq_session` and goes to `/schedule`, which opens on tomorrow. An address in more than one group signs into the most recently added membership. There is no group switcher.
- A verified address on `OPERATOR_EMAILS` also gets an operator session in the cookie `vhq_operator`, kept in the table `operator_session`. The operator may have no member row, so an operator who is not a member goes to `/admin`. `/admin` checks `locals.operator` and answers 404 to anyone else.
- An address that is neither gets the page that says it has not been added, and no session.
- Both cookies are HttpOnly, Secure and SameSite=Lax, last 30 days, and hold a random token. The database holds only its SHA-256. Signing out (a POST to `/sign-out`) clears both cookies and deletes both rows.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ORIGIN` and `OPERATOR_EMAILS` are read at request time, never at import. A missing one of the first three throws `MissingSettingError` naming it, as `getDb` does for `DATABASE_URL`.
- Logs carry tab names, row numbers, counts and error kinds. They never carry a cell value.
- The app sends no email and no text.

## Delivery

- Host: Netlify, built with the Netlify adapter. Node 22, set in `netlify.toml` and `.nvmrc`.
- Build: `npm run build`. It runs the migrations first (`scripts/migrate.mjs`): on Netlify only in the production context, where a missing database address fails the build; elsewhere only with `MIGRATE=1`.
- Database: Neon Postgres.
- Domain: `volunteer.ankitdc.org`, the primary address on the Netlify site `plateworks-volunteer-hq`. DNS is a CNAME in Cloudflare, DNS only. The first address, `vhq.plateworks.org`, is an alias that `netlify.toml` sends to the primary address with a 301.
- First deploy: `runbooks/first-deploy.md`. Before a real workbook is connected: `runbooks/rehearse-a-workbook.md`.
- Environment variables: the names are in `.env.example`. `DATABASE_URL_DIRECT` is read by the production build only, for the migrations. `MIGRATE` is read off Netlify only. The values live in Netlify environment settings and the macOS login Keychain, never in a file.

## Verification harness

- `npm test` runs Vitest once. It includes the docs check and the smoke test.
- `npm run check` runs svelte-check.
- `npm run build` builds the site.

## Cross-repo dependencies

- `plateworks-session-log` takes the entry for each session.
- The documentation standard and the docs check come from Plateworks OS. They are quoted here as `00_Resources/documentation-standard.md`.
