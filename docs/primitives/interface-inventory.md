# Volunteer HQ Interface Inventory

## Part 0. How to read this

This inventory lists every interface piece rendered by the Volunteer HQ SvelteKit web app, sorted by screen, job, and build pattern.
It was read on 2026-12-13 from commit `934ff1b8`.
It covers all 53 route pages, all 3 layout frames, all 51 files under `src/lib/components/`, `src/lib/styles/tokens.css`, and `src/lib/styles/materials.css`.
It does not cover routes that have no page file (server-only endpoints and redirects), how a piece looks when rendered, or the Live Google Sheets workbook.

## Part 1. Screen by screen

Audience confirmation from the route server files (`src/routes/`):

- **Organizer**: runs the campaign across `src/routes/(app)/`, `src/routes/home/connect/`, and `src/routes/home/problems/`. Two routes under `src/routes/(app)/` (`/schedule` and `/petition`) and `/home` also allow **Viewer** accounts in read-only mode.
- **Volunteer**: books shifts and manages sheets on the Volunteer Scheduling Page (`src/routes/(public)/v/[token]/`) and sign-up routes (`src/routes/(public)/join/`).
- **Runner**: carries petition sheets. `src/routes/(public)/r/[token]/` redirects active runs to the runner's Volunteer Scheduling Page (`/v/[token]?cal=runs`), where runner views live alongside volunteer views. Invalid or finished `/r/[token]/` links render the turned-off view.
- **Operator**: administers groups on `src/routes/admin/` (`404` for everyone else).
- **Anyone (pre-sign-in)**: views `/`, `/privacy`, `/terms`, and `/sign-in/not-added`.

### Layouts (frames)

#### Root layout: `/*`

- **File**: `src/routes/+layout.svelte`
- **Audience**: Anyone
- **Main job**: Load the Atkinson Hyperlegible font, the color and spacing tokens, the shared material styles, and the page icon for every screen.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Root asset and style loader | Inline markup and imports in `src/routes/+layout.svelte` | present a screen inside an overlay or shell | Page favicon, font faces, design tokens, shared CSS | none |

#### Signed-in layout: `/(app)/*`

- **File**: `src/routes/(app)/+layout.svelte`
- **Audience**: Organizer and Viewer
- **Main job**: Wrap every signed-in campaign page with top navigation, workbook sync status, flash undo notices, job dialogs, and sign-out.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Top navigation bar (`.bar`) | Inline markup in `src/routes/(app)/+layout.svelte` | move the person somewhere (navigation) | Group name, app name, visible page tabs, waiting message count badge | Link to `/schedule`, links to visible app sections |
| Workbook status line (`.status`) | Inline markup in `src/routes/(app)/+layout.svelte` | tell the person something needs attention (notice) | Last workbook match time, read error summary, count of rows to fix | Link to `/home/connect` on error, link to `/home/problems` when rows need fixing |
| Action flash toast (`.toast`) | Inline markup in `src/routes/(app)/+layout.svelte` | tell the person something needs attention (notice) | Last saved action summary, next pipeline stop hint, buddy booking prompt | Link to next pipeline stop, POST `/book?/book` or link to move buddy, POST `/changes?/undo` via `Button` |
| Job dialog overlay | Shared component (`src/lib/components/JobDialog.svelte`) | present a screen inside an overlay or shell | Loaded job page heading and content, save error alert | Close button, backdrop close, Escape key, in-dialog form and link handling |
| Signed-in footer (`.foot`) | Inline markup in `src/routes/(app)/+layout.svelte` | offer one action | Group name and app name | POST `/sign-out` via `Button` |

#### Public layout: `/(public)/*`

- **File**: `src/routes/(public)/+layout.svelte`
- **Audience**: Volunteer and Runner
- **Main job**: Wrap every volunteer and runner screen with a slim header bar, a saving indicator, and campaign contact links.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Public header bar (`.bar`) | Inline markup in `src/routes/(public)/+layout.svelte` | present a screen inside an overlay or shell | App name ("Volunteer HQ") | none |
| Saving and loading banner (`.waiting`) | Inline markup in `src/routes/(public)/+layout.svelte` | tell the person something needs attention (notice) | "Saving. One moment…" or "Loading…" status | none |
| Campaign contact footer | Shared component (`src/lib/components/ContactFooter.svelte`) | reach someone (contact) | Campaign contact email and phone number | Mailto email link, SMS text link, tel call link |

### Audience: Anyone (pre-sign-in and legal)

#### Page 1: Landing page (`/`)

- **Route**: `/`
- **File**: `src/routes/+page.svelte`
- **Audience**: Anyone
- **Main job**: Introduce Volunteer HQ and send organizers or viewers to Google sign-in.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| App intro | Inline markup in `src/routes/+page.svelte` | explain or teach (help text, legend) | App title and one-sentence summary | none |
| Sign-in action | Shared component (`src/lib/components/Button.svelte`) | offer one action | Button label ("Sign in with Google") | Link to `/sign-in` |
| Legal links | Inline markup in `src/routes/+page.svelte` | move the person somewhere (navigation) | Link labels ("Privacy", "Terms") | Links to `/privacy` and `/terms` |

#### Page 2: Privacy policy (`/privacy`)

- **Route**: `/privacy`
- **File**: `src/routes/privacy/+page.svelte`
- **Audience**: Anyone
- **Main job**: Explain what data Volunteer HQ stores, why it stores it, and how a person can have it deleted.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Privacy policy sections | Inline markup in `src/routes/privacy/+page.svelte` | explain or teach (help text, legend) | Policy change date, data categories, retention rules, service providers, deletion instructions | Mailto contact links, external Google API policy link, external Google permissions link |
| Legal footer links | Inline markup in `src/routes/privacy/+page.svelte` | move the person somewhere (navigation) | Link labels ("Terms", "Volunteer HQ") | Links to `/terms` and `/` |

#### Page 3: Terms of use (`/terms`)

- **Route**: `/terms`
- **File**: `src/routes/terms/+page.svelte`
- **Audience**: Anyone
- **Main job**: State the terms for using Volunteer HQ.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Terms sections | Inline markup in `src/routes/terms/+page.svelte` | explain or teach (help text, legend) | Terms change date, eligibility, acceptable use, liability, governing law | Mailto contact links, link to `/privacy` |
| Legal footer links | Inline markup in `src/routes/terms/+page.svelte` | move the person somewhere (navigation) | Link labels ("Privacy", "Volunteer HQ") | Links to `/privacy` and `/` |

#### Page 4: Not added yet (`/sign-in/not-added`)

- **Route**: `/sign-in/not-added`
- **File**: `src/routes/sign-in/not-added/+page.svelte`
- **Audience**: Anyone whose Google address is not in a group
- **Main job**: Tell a signed-in person their Google email has not been added to a campaign group yet.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Not-added notice | Inline markup in `src/routes/sign-in/not-added/+page.svelte` | tell the person something needs attention (notice) | Explanation that the email is not on any group | none |
| Back to start button | Shared component (`src/lib/components/Button.svelte`) | move the person somewhere (navigation) | Button label ("Back to the start") | Link to `/` |

### Audience: Operator

#### Page 5: Operator admin (`/admin`)

- **Route**: `/admin`
- **File**: `src/routes/admin/+page.svelte`
- **Audience**: Operator
- **Main job**: Create campaign groups and add organizers or viewers to groups.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Create a group form | Inline markup in `src/routes/admin/+page.svelte` | ask a question or collect input (form) | Group name field, time zone field, error or created confirmation | POST `?/createGroup` via `Button` |
| Add someone form | Inline markup in `src/routes/admin/+page.svelte` | ask a question or collect input (form) | List of groups, email field, role choices, error or added confirmation | POST `?/addPerson` via `Button` |
| Sign out button | Inline markup in `src/routes/admin/+page.svelte` | offer one action | Button label ("Sign out") | POST `/sign-out` via `Button` |

### Audience: Organizer and Viewer (landing, workbook setup, and campaign views)

#### Page 6: Group home (`/home`)

- **Route**: `/home`
- **File**: `src/routes/home/+page.svelte`
- **Audience**: Organizer and Viewer (Viewer sees group name, last-matched text, and sign-out only)
- **Main job**: Show workbook connection status and route an organizer to workbook settings, problem rows, or the schedule.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to schedule link | Inline markup in `src/routes/home/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to the schedule") | Link to `/schedule` |
| Group sync summary | Inline markup in `src/routes/home/+page.svelte` | show one record (one person, one shift, one place) | Group name, last workbook match time | none |
| Workbook read error notice (`.attention`) | Inline markup in `src/routes/home/+page.svelte` | tell the person something needs attention (notice) | Read error message, service account email when unshared | Link to `/home/connect` |
| Rows to fix count link | Inline markup in `src/routes/home/+page.svelte` | show a count or a measure | Count of workbook rows to fix | Link to `/home/problems` |
| Workbook connection navigation | Inline markup and `Button` (`src/lib/components/Button.svelte`) | move the person somewhere (navigation) | Connected link or "Connect your workbook" button | Link to `/home/connect` |
| Sign out button | Inline markup in `src/routes/home/+page.svelte` | offer one action | Button label ("Sign out") | POST `/sign-out` via `Button` |

#### Page 7: Connect workbook (`/home/connect`)

- **Route**: `/home/connect`
- **File**: `src/routes/home/connect/+page.svelte`
- **Audience**: Organizer
- **Main job**: Connect a Google Sheet workbook, inspect tab import counts, trigger a manual read, or stop reading the workbook.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to home link | Inline markup in `src/routes/home/connect/+page.svelte` | move the person somewhere (navigation) | Link label ("Back") | Link to `/home` |
| Moved-mode notice | Inline markup in `src/routes/home/connect/+page.svelte` | tell the person something needs attention (notice) | Message that the group moved over and no longer reads the workbook | none |
| Step 1 share-address card | Inline markup in `src/routes/home/connect/+page.svelte` | hand text out to copy | Service account email address, copy status message | Client-side Copy `Button` (when clipboard API is available) |
| Step 2 connect form | Inline markup in `src/routes/home/connect/+page.svelte` | ask a question or collect input (form) | Workbook link input, validation error message | POST `?/connect` via `Button` |
| Workbook status and error notice | Inline markup in `src/routes/home/connect/+page.svelte` | tell the person something needs attention (notice) | Last match time, read error message, service account email | none |
| Tab counts table | Inline markup in `src/routes/home/connect/+page.svelte` | show a count or a measure | Per-tab counts: tab name, rows in, rows placed, rows left out | none |
| Email templates status line | Inline markup in `src/routes/home/connect/+page.svelte` | show a count or a measure | Count of templates read and count needing attention | Link to `/home/problems` when templates need a look |
| Check workbook now form | Inline markup in `src/routes/home/connect/+page.svelte` | offer one action | Button label ("Check the workbook now") | POST `?/check` via `Button` |
| Stop reading confirmation or link | Inline markup in `src/routes/home/connect/+page.svelte` | offer one action | Confirmation prompt ("Stop reading this workbook?") | Link to `?stop=1`, POST `?/stop` confirm `Button`, cancel link to `/home/connect` |

#### Page 8: Rows to fix (`/home/problems`)

- **Route**: `/home/problems`
- **File**: `src/routes/home/problems/+page.svelte`
- **Audience**: Organizer
- **Main job**: List workbook read problems by tab and failed synced writes so an organizer can fix or dismiss them.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to home link | Inline markup in `src/routes/home/problems/+page.svelte` | move the person somewhere (navigation) | Link label ("Back") | Link to `/home` |
| Not-connected notice | Inline markup in `src/routes/home/problems/+page.svelte` | tell the person something needs attention (notice) | "No workbook is connected yet." | Link to `/home/connect` via `Button` |
| Changes for the workbook card | Inline markup in `src/routes/home/problems/+page.svelte` | list records | Synced write failures: tab, row, column, shift description, error words | POST `?/dismiss` via `Button` per row |
| Tab problem cards | Inline markup in `src/routes/home/problems/+page.svelte` | list records | Tab name, problem row numbers, columns, problem descriptions | External link to open the Google Sheet workbook |

#### Page 9: Schedule (`/schedule`)

- **Route**: `/schedule`
- **File**: `src/routes/(app)/schedule/+page.svelte`
- **Audience**: Organizer and Viewer
- **Main job**: Show today's priorities, needs-you alerts, and the schedule in 1-day, 7-day, or 28-day views.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Date stepper | Shared component (`src/lib/components/Stepper.svelte`) | filter or switch views | Current date label context | Links to earlier and later day, week, or 4-week window |
| Zoom switch bank | Shared component (`src/lib/components/SwitchBank.svelte`) | filter or switch views | Zoom choices ("1 day", "7 days", "28 days") | Links to `/schedule` with `zoom=1`, `7`, or `28` |
| Schedule lead and primary actions | Inline markup and `Button` (`src/lib/components/Button.svelte`) | offer one action | Summary sentence for the period | Job link to `/book` ("Put someone somewhere"), link to `/schedule/open` |
| Today urgency board | Shared component (`src/lib/components/TodayBoard.svelte`) | show a count or a measure | Urgency bands, job counts, idle counts, signature count vs goal, late pipeline count | Tile links to each job list, links to `/petition` and `/pipeline` |
| Needs you card | Shared component (`src/lib/components/NeedsCard.svelte`) | tell the person something needs attention (notice) | Top item needing attention and total waiting count | Primary action link or POST form, `NeedMenu` ("See details", POST `/schedule?/notnow`) |
| 1-day place shift cards | Shared component (`src/lib/components/DayRow.svelte`) | show one record (one person, one shift, one place) | Place name, area, fill ratio, time slots, volunteer names, `+1`, buddy status, status tags, `StopDisc`, `SheetTag` | Job links to `/book` or `/refill`, person links, `Change` menu (confirm, answer, cancel, move, `+1`) |
| 1-day footer links and mirror note | Inline markup in `src/routes/(app)/schedule/+page.svelte` | move the person somewhere (navigation) | Mirror-mode editing note | Link to `/messages?day=...` |
| 7-day week grid (`.week`) | Inline markup in `src/routes/(app)/schedule/+page.svelte` | show time (calendar, day, week) | 7 day cards with day name, today/tomorrow label, places, times, short names, open spot counts | Card links to `/schedule?day=...` |
| 28-day month calendar | Shared component (`src/lib/components/MonthGrid.svelte`) | show time (calendar, day, week) | 4 Monday-to-Sunday weeks, place rows, `Marks`, fill fractions, open/full summary, legend | Day and "N more" links to `/schedule?zoom=1&day=...` |
| Week plan footer links | Inline markup in `src/routes/(app)/schedule/+page.svelte` | move the person somewhere (navigation) | Link labels ("This week's plan", "Email the week") | Links to `/week` and `/week/email` |

#### Page 10: Open spots, 14 days (`/schedule/open`)

- **Route**: `/schedule/open`
- **File**: `src/routes/(app)/schedule/open/+page.svelte`
- **Audience**: Organizer
- **Main job**: Show a 14-day grid of open spots across places shaded by how many volunteers can fill each spot.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Page head navigation tools | Inline markup and `Button` (`src/lib/components/Button.svelte`) | move the person somewhere (navigation) | Date range and page title | Links to `/people/call` and `/schedule?zoom=28` |
| Open spots count summary | Inline markup in `src/routes/(app)/schedule/open/+page.svelte` | show a count or a measure | Total open spots, place count, count with nobody free | none |
| Availability and priority legend | Inline markup in `src/routes/(app)/schedule/open/+page.svelte` | explain or teach (help text, legend) | Color chips (`ticked`, `usual`, `nobody free`) and `★` / `◆` explanation | none |
| 14-day place-by-day grid | Inline markup in `src/routes/(app)/schedule/open/+page.svelte` | show time (calendar, day, week) | Places as rows, 14 dates as columns, open spot counts, shift times, free counts, priority marks | Cell links to `/refill?shift=...` |

#### Page 11: Updates (`/updates`)

- **Route**: `/updates`
- **File**: `src/routes/(app)/updates/+page.svelte`
- **Audience**: Organizer
- **Main job**: List everything that needs action and every recorded change since the organizer's last visit, with Undo.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Page intro | Inline markup in `src/routes/(app)/updates/+page.svelte` | explain or teach (help text, legend) | Heading and explanation of the updates window | none |
| Needs-you grouped lists | Inline markup with `StopDisc` (`src/lib/components/StopDisc.svelte`), `Button` (`src/lib/components/Button.svelte`), `NeedMenu` (`src/lib/components/NeedMenu.svelte`) | list records | Total count, groups of items needing action, stop numbers, late emphasis | Job links and POST action buttons per item, `NeedMenu`, "Show N more" links |
| Set aside for today fold | Inline markup in `src/routes/(app)/updates/+page.svelte` | list records | Count and list of deferred needs-you items | POST `/schedule?/bringback` via `Button` |
| What happened feed | Inline markup in `src/routes/(app)/updates/+page.svelte` | list records | Day-grouped changes and sign-ups, timestamps, undone strikethrough | Person links, POST `/changes?/undo` via `Button` |

#### Page 12: Put someone somewhere (`/book`)

- **Route**: `/book`
- **File**: `src/routes/(app)/book/+page.svelte`
- **Audience**: Organizer
- **Main job**: Book or move one volunteer onto a shift step by step.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to schedule link | Inline markup in `src/routes/(app)/book/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to the schedule") | Link to `/schedule` |
| Error alert (`.attention`) | Inline markup in `src/routes/(app)/book/+page.svelte` | tell the person something needs attention (notice) | Form validation or booking failure message | none |
| Person search and pick card | Inline markup in `src/routes/(app)/book/+page.svelte` | ask a question or collect input (form) | Name search input, matching people with status lines | GET search form, person selection links, link to `/people/new` |
| Selected person summary card | Inline markup in `src/routes/(app)/book/+page.svelte` | show one record (one person, one shift, one place) | Selected volunteer name, usual days, organizer labels | `Change` link via `Button` |
| Open spots that fit list | Inline markup in `src/routes/(app)/book/+page.svelte` | list records | Fitting shifts with priority marks, date, time, open count, fit reasons | Shift selection links |
| Place search and pick card | Inline markup in `src/routes/(app)/book/+page.svelte` | ask a question or collect input (form) | Place search input, matching places with schedule summary | GET search form, place selection links, link to `/places/new` |
| Selected place summary card | Inline markup in `src/routes/(app)/book/+page.svelte` | show one record (one person, one shift, one place) | Selected place name | `Change` link via `Button` |
| Booking and move confirm form | Inline markup with `Marks` (`src/lib/components/Marks.svelte`) | ask a question or collect input (form) | Shift date/time/marks or 4-week shift radios, book vs pencil-in radios, `+1` checkbox | POST `?/book` via primary `Button` |

#### Page 13: Refill a spot (`/refill`)

- **Route**: `/refill`
- **File**: `src/routes/(app)/refill/+page.svelte`
- **Audience**: Organizer
- **Main job**: Rank volunteers who fit an open shift so an organizer can confirm a tentative hold or book someone.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to day link | Inline markup in `src/routes/(app)/refill/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to the day") | Link to `/schedule?day=...` |
| Shift header and booked people | Inline markup with `SheetTag` (`src/lib/components/SheetTag.svelte`) | show one record (one person, one shift, one place) | Shift place/time, who opened it, booked people with statuses and sheet tags, error alert | none |
| Strong fit list | Snippet (`person`) in `src/routes/(app)/refill/+page.svelte` | list records | Volunteers free at that weekday and time, fit reasons, labels, last helped, phone | Person link, POST `?/answer` (`yes`/`no`), POST `?/book` |
| Could work list | Snippet (`person`) in `src/routes/(app)/refill/+page.svelte` | list records | Volunteers free that day or on usual days, folded past 4 rows | Person link, `<details>` expand, POST `?/answer`, POST `?/book` |
| Everyone else fold | Snippet (`person`) in `src/routes/(app)/refill/+page.svelte` | list records | Remaining volunteers matching area or New status | Person link, `<details>` expand, link to `/people?show=all`, POST actions |
| Leave spot open fold | Inline markup in `src/routes/(app)/refill/+page.svelte` | offer one action | Explanation of open-spot visibility | `<details>` expand, POST `?/leave` via `Button` |

#### Page 14: After a shift (`/after`)

- **Route**: `/after`
- **File**: `src/routes/(app)/after/+page.svelte`
- **Audience**: Organizer
- **Main job**: Record attendance, `+1` guests, signature counts, sheet locations, and notes after a shift ends.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to schedule link | Inline markup in `src/routes/(app)/after/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to the schedule") | Link to `/schedule` |
| Shift header and total | Inline markup in `src/routes/(app)/after/+page.svelte` | show one record (one person, one shift, one place) | Place name, shift title, running signature total | none |
| Attendance and sheets form | Inline markup in `src/routes/(app)/after/+page.svelte` | ask a question or collect input (form) | Per-person attendance radios, `+1` checkbox, signature count input, sheet location radios and drop-where text, shift note textarea | POST `?/save` via primary `Button`, POST `?/skip` via `Button` |
| Next pipeline stop footer | Shared component (`src/lib/components/NextStop.svelte`) | move the person somewhere (navigation) | Next pipeline stop number, name, and count | Link to next pipeline stop |

#### Page 15: Export spreadsheet (`/export`)

- **Route**: `/export`
- **File**: `src/routes/(app)/export/+page.svelte`
- **Audience**: Organizer
- **Main job**: Warn about private data and let an organizer download an Excel backup of all campaign tables.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Export summary and privacy warning | Inline markup in `src/routes/(app)/export/+page.svelte` | explain or teach (help text, legend) | List of exported tabs, privacy notice (`.attention`) | none |
| Download spreadsheet button | Shared component (`src/lib/components/Button.svelte`) | offer one action | Button label ("Download the spreadsheet") | Link to `/export/file` |

#### Page 16: Bring in a list (`/import`)

- **Route**: `/import`
- **File**: `src/routes/(app)/import/+page.svelte`
- **Audience**: Organizer
- **Main job**: Import people from a CSV or Excel file in two steps: upload, then map columns.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to people link | Inline markup in `src/routes/(app)/import/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to people") | Link to `/people` |
| Error alert (`.attention`) | Inline markup in `src/routes/(app)/import/+page.svelte` | tell the person something needs attention (notice) | File parse or import error | none |
| File upload form | Inline markup in `src/routes/(app)/import/+page.svelte` | ask a question or collect input (form) | Instructions and `.csv`/`.xlsx` file picker | POST `?/read` via primary `Button` |
| Column mapping form | Inline markup in `src/routes/(app)/import/+page.svelte` | ask a question or collect input (form) | Row count, column headers, sample cell values, destination field `<select>` per column | POST `?/bring` via primary `Button` |

#### Page 17: People (`/people`)

- **Route**: `/people`
- **File**: `src/routes/(app)/people/+page.svelte`
- **Audience**: Organizer
- **Main job**: Filter, search, contact, and log quick outcomes across the volunteer list.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Page head and primary tools | Inline markup and `Button` (`src/lib/components/Button.svelte`) | offer one action | Total people count, to-contact count | Job links to `/import` and `/people/new` |
| View filter bank | Shared component (`src/lib/components/SwitchBank.svelte`) | filter or switch views | Tab labels and counts ("Who to call", "To contact today", "New", "Free, not placed", "Everyone") | Links to `/people/call` and `/people?show=...` |
| People search form | Inline markup in `src/routes/(app)/people/+page.svelte` | ask a question or collect input (form) | Search query input | GET search submit via `Button` |
| Group filter bank | Shared component (`src/lib/components/SwitchBank.svelte`) | filter or switch views | Custom group names and counts | Links to `/people?show=...&group=...` |
| Mirror-mode edit note | Inline markup in `src/routes/(app)/people/+page.svelte` | explain or teach (help text, legend) | Note to edit People in the workbook | none |
| Tomorrow unconfirmed shift lists | Snippet (`person`) in `src/routes/(app)/people/+page.svelte` | list records | Shift headings, people rows (`StopDisc`, `SheetTag`, tags, phone/email, last contact), shift sub-rows | Person link, job/tel/SMS/email `Button`s, `Menu` ("After a call"), POST `/book?/confirm` and `/book?/cancel` |
| Main people list | Snippet (`person`) in `src/routes/(app)/people/+page.svelte` | list records | Filtered volunteer rows with status tags, stop markers, contact info, last contact | Person link, Call/Text/Email/Setup/Place buttons, `Menu` ("After a call") |

#### Page 18: Add a person (`/people/new`)

- **Route**: `/people/new`
- **File**: `src/routes/(app)/people/new/+page.svelte`
- **Audience**: Organizer
- **Main job**: Add a new volunteer to the group.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to people link | Inline markup in `src/routes/(app)/people/new/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to people") | Link to `/people` |
| Error alert (`.attention`) | Inline markup in `src/routes/(app)/people/new/+page.svelte` | tell the person something needs attention (notice) | Validation error message | none |
| Add person form | Inline markup in `src/routes/(app)/people/new/+page.svelte` | ask a question or collect input (form) | Name, phone, and email inputs | POST default action via primary `Button` |

#### Page 19: Who to call (`/people/call`)

- **Route**: `/people/call`
- **File**: `src/routes/(app)/people/call/+page.svelte`
- **Audience**: Organizer
- **Main job**: Rank volunteers by best open-shift fit so organizers know whom to call first.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Fitting and missing-phone summary | Inline markup in `src/routes/(app)/people/call/+page.svelte` | show a count or a measure | Count of fitting volunteers and count missing a good phone number | none |
| View filter bank | Shared component (`src/lib/components/SwitchBank.svelte`) | filter or switch views | People views with fitting count | Links to `/people/call` and `/people?show=...` |
| Tier proportional bar (`nav.strip`) | Inline markup in `src/routes/(app)/people/call/+page.svelte` | show a count or a measure | Tier short names and counts sized by share | Anchor links to `#<tier>` sections |
| Call list legend | Inline markup in `src/routes/(app)/people/call/+page.svelte` | explain or teach (help text, legend) | Explanation of `✓`, `★`, `◆`, and day matching | none |
| Tiered call lists | Inline markup with `Reach` (`src/lib/components/Reach.svelte`) | list records | Person name, `New` pill, status, last contact, usual days, next step, best spot tag, extra spots fold, `Reach` strip | Person link, `/refill` spot links, `Reach` Call/Text/Email, POST `?/contact` ("We talked", "Left a message") |
| Mirror-mode call logging note | Inline markup in `src/routes/(app)/people/call/+page.svelte` | explain or teach (help text, legend) | Note about updating People tab in workbook | none |
| Next pipeline stop footer | Shared component (`src/lib/components/NextStop.svelte`) | move the person somewhere (navigation) | Next pipeline stop number, name, and count | Link to next pipeline stop |

#### Page 20: Person detail (`/people/[key]`)

- **Route**: `/people/[key]`
- **File**: `src/routes/(app)/people/[key]/+page.svelte`
- **Audience**: Organizer
- **Main job**: Show and edit one volunteer's profile, contact log, shifts, petition sheets, fit spots, labels, buddy, and scheduling link.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to people link | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to people") | Link to `/people` |
| Person header and primary actions | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | show one record (one person, one shift, one place) | Full name, `New` tag, phone, email | Call/Text `Button`s, mailto link, `?edit=1#file` link, POST `?/reviewed`, job link to `/book` |
| Pipeline position bar | Shared components (`src/lib/components/StopStrip.svelte`, `src/lib/components/StopDisc.svelte`) | show progress through steps | Stop strip, stop disc, current stop name, next step | Link to `/pipeline?stop=...` |
| Error alert and mirror-mode note | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | tell the person something needs attention (notice) | Form error alert, workbook-read note | none |
| Talking with card (contact and reminder) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | ask a question or collect input (form) | Last contact, next step, due reminder, outcome keys, reminder timing radio bank, date/text inputs, call history list | Job link `/book`, POST `?/contact` buttons, POST `?/followup` form |
| Shifts card | Inline markup with `Menu` (`src/lib/components/Menu.svelte`) | list records | Upcoming shift count, booked/tentative dots, shift place/date/time, state, `+1`, `Past shifts` fold | POST `/book?/confirm`, `/book?/cancel`, `/book?/yes`, `/book?/no`, `Menu` ("Move", `+1`) |
| Petition sheets card | Inline markup with `SheetTag` (`src/lib/components/SheetTag.svelte`), `SheetBadge` (`src/lib/components/SheetBadge.svelte`), `SheetsForm` (`src/lib/components/SheetsForm.svelte`), `ReportForm` (`src/lib/components/ReportForm.svelte`) | list records | Per-shift sheet tags and return lines, sheets out count, conflicting sheet counts, diffs, last report, folded `SheetsForm` and `ReportForm` | POST `?/linkagain`, job/action buttons, POST `/petition/count?/choose`, POST `/changes?/undo`, `/petition/count` link, `SheetsForm` (`?/sheets`), `ReportForm` (`?/report`) |
| Notes card | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | ask a question or collect input (form) | Add note textarea, saved notes list, workbook notes | POST `?/note` via `Button` |
| When free card | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | list records | Weekly availability rows (week, days, times, areas) | none |
| Spots that fit card | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | list records | Fitting open spots with priority prefix, date, time, open count, fit reasons | Job `Button` to `/book` per spot, job link to `/book` |
| Sign-up answers card | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | list records | Source tab, date, question-and-answer pairs | none |
| Good to know tags card | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | ask a question or collect input (form) | Tag toggle buttons and "Add your own" text input | POST `?/label` toggle and add forms |
| Parts of town and runner card | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | ask a question or collect input (form) | Area toggle buttons and runner toggle button | POST `?/label` and POST `?/runner` forms |
| Groups card | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | ask a question or collect input (form) | Active group remove buttons and datalist add input | POST `?/label` remove and add forms |
| Requested buddy card | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | ask a question or collect input (form) | Buddy status/match/asked-by info, datalist input (moved mode) or workbook link | Links to matched/asking people, POST `?/buddy` form |
| Everything else on file card (`.file`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | show one record (one person, one shift, one place) | Key-value profile fields (or inline edit inputs when `?edit=1`) | POST `?/edit` form and Cancel link when editing |
| Original workbook row fold | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | show one record (one person, one shift, one place) | Workbook tab name, row number, raw cell values | none |
| Scheduling link card | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | hand text out to copy | Explanation and selectable scheduling link URL (`<pre class="window copy">`) | Job `Button` to `/messages/link`, POST `?/newlink` or `?/link` forms |
| Archive person form | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` | offer one action | Button label ("Take [first] off the list") | POST `?/archive` via `Button` |

#### Page 21: Call a new volunteer (`/people/[key]/call`)

- **Route**: `/people/[key]/call`
- **File**: `src/routes/(app)/people/[key]/call/+page.svelte`
- **Audience**: Organizer
- **Main job**: Guide an organizer through calling or texting a new volunteer and logging the outcome.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back link and header | Inline markup in `src/routes/(app)/people/[key]/call/+page.svelte` | move the person somewhere (navigation) | Volunteer name, `New` tag, error alert | Link to `/people/[key]` |
| Phone number and Call/Text card | Inline markup in `src/routes/(app)/people/[key]/call/+page.svelte` | reach someone (contact) | Large formatted phone number or missing-phone alert | `Call` and `Text instead` `Button`s (`tel:` / `sms:`) |
| A way to start card | Inline markup in `src/routes/(app)/people/[key]/call/+page.svelte` | explain or teach (help text, legend) | Call script and what the volunteer told the group | none |
| What happened outcome card | Inline markup in `src/routes/(app)/people/[key]/call/+page.svelte` | offer one action | Outcome buttons or mirror-mode note | POST `?/outcome` `Button`s per outcome |
| If you text instead fold | Inline markup in `src/routes/(app)/people/[key]/call/+page.svelte` | prepare a message to send outside the app | Pre-written SMS text (`<pre class="window copy">`) | Client-side Copy button, POST `?/outcome` ("I texted") |

#### Page 22: Enter volunteer's report (`/people/[key]/report`)

- **Route**: `/people/[key]/report`
- **File**: `src/routes/(app)/people/[key]/report/+page.svelte`
- **Audience**: Organizer
- **Main job**: Enter an after-shift report on behalf of a volunteer.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back link and shift context | Inline markup in `src/routes/(app)/people/[key]/report/+page.svelte` | move the person somewhere (navigation) | Person name, shift info, error alert or locked message | Back link to `data.from` |
| Report entry form | Shared component (`src/lib/components/ReportForm.svelte`) | ask a question or collect input (form) | Attendance, signature count, sheet count, busy rating, return-worth, note, sheet return options | POST default action via primary `Button` |

#### Page 23: Answer sheets for volunteer (`/people/[key]/sheets`)

- **Route**: `/people/[key]/sheets`
- **File**: `src/routes/(app)/people/[key]/sheets/+page.svelte`
- **Audience**: Organizer
- **Main job**: Answer the petition-sheets questions for a volunteer's booking.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back link and shift context | Inline markup in `src/routes/(app)/people/[key]/sheets/+page.svelte` | move the person somewhere (navigation) | Person name, shift date, error alert | Back link to `data.from` |
| Sheets answer form | Shared component (`src/lib/components/SheetsForm.svelte`) | ask a question or collect input (form) | Have/print/pickup/dropoff/unsure radios, sheet count, address, by-when date, pickup spot radios | POST default action via primary `Button` |

#### Page 24: Places (`/places`)

- **Route**: `/places`
- **File**: `src/routes/(app)/places/+page.svelte`
- **Audience**: Organizer
- **Main job**: List regular places and one-time events with their schedules and next-shift fill state.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Page head and Add place tool | Inline markup and `Button` (`src/lib/components/Button.svelte`) | offer one action | Regular place and one-time event counts | Link to `/places/new` |
| Kind filter bank | Shared component (`src/lib/components/SwitchBank.svelte`) | filter or switch views | Choices ("All", "Regular places", "One-time events") with counts | Links to `/places?kind=...` |
| Place search form | Inline markup in `src/routes/(app)/places/+page.svelte` | ask a question or collect input (form) | Search query input | GET search submit via `Button` |
| Marks legend and mirror note | Inline markup in `src/routes/(app)/places/+page.svelte` | explain or teach (help text, legend) | Meaning of dot, dashed dot, and ring, workbook edit note | none |
| Places list | Inline markup with `Marks` (`src/lib/components/Marks.svelte`) | list records | Place name, event/Private pill, address, area, hours `<dl>`, next shift `Marks` and open count | Place link, next-shift link to `/schedule`, job link to `/places/[key]?edit=1` |

#### Page 25: Add a place (`/places/new`)

- **Route**: `/places/new`
- **File**: `src/routes/(app)/places/new/+page.svelte`
- **Audience**: Organizer
- **Main job**: Create a new regular place or one-time event.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to places link | Inline markup in `src/routes/(app)/places/new/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to places") | Link to `/places` |
| Error alert (`.attention`) | Inline markup in `src/routes/(app)/places/new/+page.svelte` | tell the person something needs attention (notice) | Validation error message | none |
| Add place form | Shared component (`src/lib/components/PlaceForm.svelte`) inside inline `<form>` | ask a question or collect input (form) | Name, address, part of town, ward, frequency, days, date, time slots, spots, privacy | POST default action via primary `Button` |

#### Page 26: Place detail (`/places/[key]`)

- **Route**: `/places/[key]`
- **File**: `src/routes/(app)/places/[key]/+page.svelte`
- **Audience**: Organizer
- **Main job**: Show and edit one place's schedule, upcoming shifts, spot counts, and volunteer feedback.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to places link | Inline markup in `src/routes/(app)/places/[key]/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to places") | Link to `/places` |
| Place header and confirm toggle | Inline markup in `src/routes/(app)/places/[key]/+page.svelte` | show one record (one person, one shift, one place) | Place name, address, event notes, hours `<dl>`, "Place to be confirmed" toggle state | POST `?/confirm` toggle, job `Button` to `?edit=1` |
| Error alert (`.attention`) | Inline markup in `src/routes/(app)/places/[key]/+page.svelte` | tell the person something needs attention (notice) | Form validation error message | none |
| Edit place form | Shared component (`src/lib/components/PlaceForm.svelte`) inside inline `<form>` | ask a question or collect input (form) | Editable place name, address, area, ward, days, times, spots | POST `?/change` via primary `Button` |
| Upcoming shifts list | Inline markup with `Marks` (`src/lib/components/Marks.svelte`) | list records | Date, time, booked volunteer short names, `Marks`, spot count, floor hint | Date link to `/schedule`, POST `?/spots` minus/plus `.spotstep` buttons |
| What volunteers said list | Inline markup in `src/routes/(app)/places/[key]/+page.svelte` | list records | Volunteer name, shift date, busy and go-back ratings, place note | none |
| Add another shift form | Inline markup in `src/routes/(app)/places/[key]/+page.svelte` | ask a question or collect input (form) | Start time, end time, spots inputs (for events) | POST `?/shift` via `Button` |
| Remove place form | Inline markup in `src/routes/(app)/places/[key]/+page.svelte` | offer one action | Removal warning note | POST `?/remove` via `Button` |

#### Page 27: Messages (`/messages`)

- **Route**: `/messages`
- **File**: `src/routes/(app)/messages/+page.svelte`
- **Audience**: Organizer
- **Main job**: Route the organizer to each ready-to-send message step, or show a single email card when opened from a job.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Single-email card view | Shared component (`src/lib/components/MessageCard.svelte`) + `Button` | prepare a message to send outside the app | Single message card, intro note, sent state | `Open in Gmail`, `Copy` buttons, POST `/messages?/sent`, POST `/messages?/dismiss`, Back `Button` |
| Step keys menu (`.step-keys`) | Inline markup in `src/routes/(app)/messages/+page.svelte` | move the person somewhere (navigation) | Step name, count to send, next due person and timing | Links to `/messages/<slug>` |
| Other emails links | Inline markup in `src/routes/(app)/messages/+page.svelte` | move the person somewhere (navigation) | Link labels ("Write the week's email", "Tomorrow as a text") | Links to `/week/email` and `/messages/tomorrow` |
| Sent today and Not sending folds | Shared component (`src/lib/components/MessageFolds.svelte`) | list records | Messages marked sent today and dismissed messages from last 7 days | POST `/messages?/undosent` and `/messages?/bringback` via `Button` |
| Next pipeline stop footer | Shared component (`src/lib/components/NextStop.svelte`) | move the person somewhere (navigation) | Next pipeline stop number, name, and count | Link to next pipeline stop |

#### Page 28: Message step queue (`/messages/[step=step]`)

- **Route**: `/messages/[step=step]`
- **File**: `src/routes/(app)/messages/[step=step]/+page.svelte`
- **Audience**: Organizer
- **Main job**: Show one ready-to-send email at a time for a step, plus an expandable list of every queued email in that step.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| All steps navigation button | Shared component (`src/lib/components/Button.svelte`) | move the person somewhere (navigation) | Button label ("All steps") | Link to `/messages` |
| Step progress and skip banner | Inline markup in `src/routes/(app)/messages/[step=step]/+page.svelte` | show a count or a measure | Step name, "Email X of Y", skipped status banner | none |
| Current email card (`.one`) | Inline markup with `Button` and `CopyButton` (`src/lib/components/CopyButton.svelte`) | prepare a message to send outside the app | Recipient, shift context, due status, missing-contact alert, held lines count, subject, full body | `Open in Gmail` or `Text` or `CopyButton`, POST `/messages?/sent`, `Skip`, POST `/messages?/dismiss`, Bcc group Gmail link |
| Show all emails fold | Inline markup with `StepRow` (`src/lib/components/StepRow.svelte`) | list records | Expandable list of every email in the step with due status, message preview fold, Bcc group fold | `Open in Gmail` / `Text`, `CopyButton`s, POST `/messages?/sent`, POST `/messages?/dismiss` |
| All sent empty state | Inline markup with `Button` (`src/lib/components/Button.svelte`) | tell the person something needs attention (notice) | "All sent" completion message | Link to next step via primary `Button` |
| Sent today and Not sending folds | Shared component (`src/lib/components/MessageFolds.svelte`) | list records | Sent today and dismissed lists | POST `/messages?/undosent` and `/messages?/bringback` |

#### Page 29: Send scheduling link (`/messages/link`)

- **Route**: `/messages/link`
- **File**: `src/routes/(app)/messages/link/+page.svelte`
- **Audience**: Organizer
- **Main job**: Provide the ready-to-send message containing a volunteer's scheduling link.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to person link | Inline markup in `src/routes/(app)/messages/link/+page.svelte` | move the person somewhere (navigation) | Person name | Back link to `data.from` |
| Link message card | Shared component (`src/lib/components/MessageCard.svelte`) | prepare a message to send outside the app | Recipient, subject, scheduling link message body, sent status | `Open in Gmail`, `CopyButton`s, POST `/messages?/sent` |

#### Page 30: Tomorrow as a text (`/messages/tomorrow`)

- **Route**: `/messages/tomorrow`
- **File**: `src/routes/(app)/messages/tomorrow/+page.svelte`
- **Audience**: Organizer
- **Main job**: Hand out tomorrow's schedule summary as a plain text block ready to copy.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| All steps navigation button | Shared component (`src/lib/components/Button.svelte`) | move the person somewhere (navigation) | Button label ("All steps") | Link to `/messages` |
| Tomorrow schedule copy block | Shared component (`src/lib/components/CopyBlock.svelte`) | hand text out to copy | Tomorrow's schedule text or empty message | `CopyButton` |

#### Page 31: This week's plan (`/week`)

- **Route**: `/week`
- **File**: `src/routes/(app)/week/+page.svelte`
- **Audience**: Organizer
- **Main job**: Review priority places for a week alongside unplaced available volunteers and unanswered availability asks.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Week stepper | Shared component (`src/lib/components/Stepper.svelte`) | filter or switch views | Week date range | Links to earlier and later week |
| Priority action and planner note | Inline markup with `Button` (`src/lib/components/Button.svelte`) | offer one action | Coverage sentence, priority source note, organizer note card | Link to `/week/priorities` |
| Priority place tiles (`.tiles`) | Inline markup with `Marks` (`src/lib/components/Marks.svelte`) | list records | Priorities 1 to 4: place name, days, `Marks`, counts, Covered/Still needs pill | Link to `/refill` or `/schedule?zoom=7` via `Button` |
| Free this week and not placed list | Inline markup in `src/routes/(app)/week/+page.svelte` | list records | Name, areas, asked date, 7-day `M T W T F S S` strip, fitting priority shift | Person link, link to `/book` via `Button` |
| Asked, no answer yet list | Inline markup in `src/routes/(app)/week/+page.svelte` | list records | Name and asked date | Person link |

#### Page 32: Email the week (`/week/email`)

- **Route**: `/week/email`
- **File**: `src/routes/(app)/week/email/+page.svelte`
- **Audience**: Organizer
- **Main job**: Manage the weekly-summary email recipient list, customize options, and send the email.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to week link | Inline markup in `src/routes/(app)/week/email/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to the week") | Link to `/week?week=...` |
| Week stepper | Shared component (`src/lib/components/Stepper.svelte`) | filter or switch views | Week date range | Links to earlier and later week |
| Error alert (`.attention`) | Inline markup in `src/routes/(app)/week/email/+page.svelte` | tell the person something needs attention (notice) | Recipient form error | none |
| Recipients list and add form | Inline markup in `src/routes/(app)/week/email/+page.svelte` | ask a question or collect input (form) | Recipient names and emails, name and email inputs | POST `?/remove` per row, POST `?/add` form |
| Email customization form | Inline markup in `src/routes/(app)/week/email/+page.svelte` | ask a question or collect input (form) | Custom note input, private-events checkbox, private count note | GET refresh via `Button` |
| Weekly email preview card | Shared component (`src/lib/components/MessageCard.svelte`) | prepare a message to send outside the app | Weekly schedule email recipients, subject, body, sent status | `Open in Gmail`, `CopyButton`s, POST `/messages?/sent` |

#### Page 33: Set the priorities (`/week/priorities`)

- **Route**: `/week/priorities`
- **File**: `src/routes/(app)/week/priorities/+page.svelte`
- **Audience**: Organizer
- **Main job**: Choose up to 4 priority places for a week and write a planner note.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to week link | Inline markup in `src/routes/(app)/week/priorities/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to the week") | Link to `/week?week=...` |
| Priorities selection form | Inline markup in `src/routes/(app)/week/priorities/+page.svelte` | ask a question or collect input (form) | Week range, 4 priority `<select>` menus, note textarea | POST default action via primary `Button` |

#### Page 34: Petition progress (`/petition`)

- **Route**: `/petition`
- **File**: `src/routes/(app)/petition/+page.svelte`
- **Audience**: Organizer and Viewer
- **Main job**: Show campaign signature totals, pace toward the goal, validity rate, top-yielding places, next-7-day forecast, and check recording.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Petition tab switch bank | Shared component (`src/lib/components/SwitchBank.svelte`) | filter or switch views | Due date/days left, 5 Petition sub-page tabs (with need count for organizers) | Links to `/petition`, `/petition/sheets`, `/petition/runners`, `/petition/stages`, `/schedule/open` |
| Petition-off and error alerts | Inline markup in `src/routes/(app)/petition/+page.svelte` | tell the person something needs attention (notice) | Add-on disabled warning, check form error | none |
| Where you stand summary card | Inline markup in `src/routes/(app)/petition/+page.svelte` | show a count or a measure | Headline signature count vs goal, daily/weekly pace sentences | none |
| This week figures and goal chart | Inline markup + `WeekGoalBars` (`src/lib/components/petition/WeekGoalBars.svelte`) | show a trend or a comparison (chart) | This week count vs weekly goal, needed this week, `bySource` pills, weekly stacked bar chart vs goal line | none |
| Goal gauge card | Shared component (`src/lib/components/petition/Gauge.svelte`) | show a trend or a comparison (chart) | Horizontal segmented bar (validated, turned in, with volunteers, to collect), on-pace notch, legend, daily/weekly pace line | none |
| Pace over time card | Shared component (`src/lib/components/petition/PaceChart.svelte`) + inline `<details>` table | show a trend or a comparison (chart) | Historical line chart with pace-held and pace-needed projections, outcome sentence, expandable weekly table | `<details>` toggle for table |
| Top places bar chart | Shared component (`src/lib/components/petition/PlaceBars.svelte`) | show a trend or a comparison (chart) | Horizontal bars of signatures per volunteer per shift, expandable all-places table | `<details>` toggle for table |
| How many count card | Inline markup in `src/routes/(app)/petition/+page.svelte` | show a count or a measure | Valid rate per 100, checked/valid totals, estimated valid signatures still out | none |
| Next 7 days forecast chart | Shared component (`src/lib/components/petition/WeekBars.svelte`) + `Button` | show a trend or a comparison (chart) | Stacked daily forecast bars vs daily need, 7-day table, summary sentence | `Fill <day>` primary `Button` linking to `/schedule?zoom=1&day=...` |
| Other numbers fact bar | Shared component (`src/lib/components/petition/FactBar.svelte`) | show a count or a measure | Sheets out, holders over limit, days left, checked count | `Manage the sheets` `Button` linking to `/petition/sheets` |
| Record a check form | Inline markup in `src/routes/(app)/petition/+page.svelte` | ask a question or collect input (form) | Date, checked count, and valid count inputs | POST `?/check` via `Button` |

#### Page 35: Who has sheets (`/petition/sheets`)

- **Route**: `/petition/sheets`
- **File**: `src/routes/(app)/petition/sheets/+page.svelte`
- **Audience**: Organizer
- **Main job**: Track every petition sheet holder, pending deliveries/pickups, uncollected signatures, and handoffs.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Petition tab switch bank | Shared component (`src/lib/components/SwitchBank.svelte`) | filter or switch views | Date/days left, 5 Petition sub-page tabs | Links to Petition pages and `/schedule?zoom=28` |
| Sheet summary, error, and log handoff button | Inline markup and `Button` (`src/lib/components/Button.svelte`) | offer one action | Holder and sheet totals, overdue count, error alert, mirror note | Job `Button` to `/petition/handoff` |
| Needs you card | Shared component (`src/lib/components/NeedsCard.svelte`) | tell the person something needs attention (notice) | Highest-priority petition item needing attention | Action link/form, `NeedMenu` |
| Arrange sheets list | Inline markup with `SheetTag` (`src/lib/components/SheetTag.svelte`) | list records | Upcoming shifts needing sheet delivery/confirmation, gaps, Sheet log note | Person links, job/action buttons or POST forms |
| After shifts: signatures to collect | Snippet (`entries`) in `src/routes/(app)/petition/sheets/+page.svelte` | list records | Uncollected signature totals, volunteer links, place/date, days out, `Reach` | Person links, `Reach` Call/Text/Email, job/action buttons or POST forms |
| Drop-offs to expect list | Snippet (`entries`) in `src/routes/(app)/petition/sheets/+page.svelte` | list records | Expected volunteer drop-offs with `Reach`, days out, status | Person links, `Reach`, job/action buttons or POST forms |
| Blank sheets to collect list | Inline markup in `src/routes/(app)/petition/sheets/+page.svelte` | list records | Volunteers holding blank sheets with words and action keys | Person links, job/action `Button`s |
| Holder filter bank and search | Shared component (`src/lib/components/SwitchBank.svelte`) + inline `<form>` | filter or switch views | Filter tabs ("Everyone with sheets", "Held over", "Asked for sheets", "Pickup this week") + search input | Filter links and GET search submit |
| Asked for sheets list | Inline markup in `src/routes/(app)/petition/sheets/+page.svelte` | list records | Volunteer, requested count, ask date, delivery status | Person link, `#run-...` anchor or job `Button` to `/petition/plan` |
| Everyone with sheets list | Inline markup with `Menu` (`src/lib/components/Menu.svelte`) | list records | Sheet-icon legend, holder rows with sheet icons, back so far, estimate, days held, pickup status | Person link, primary next-step button, `More` `Menu` to `/petition/handoff` or `/petition/plan`, `Show N more` `Button` |
| Planned deliveries and pickups list | Inline markup in `src/routes/(app)/petition/sheets/+page.svelte` | list records | Planned runs with runner, date, return-plan status, inline Sheets/Signatures inputs | POST `?/done` and POST `?/drop` forms per run |
| Next pipeline stop footer | Shared component (`src/lib/components/NextStop.svelte`) | move the person somewhere (navigation) | Next pipeline stop number, name, and count | Link to next pipeline stop |

#### Page 36: Runners (`/petition/runners`)

- **Route**: `/petition/runners`
- **File**: `src/routes/(app)/petition/runners/+page.svelte`
- **Audience**: Organizer
- **Main job**: List every petition runner with the blank and signed sheets they hold and their planned runs this week.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Petition tab switch bank | Shared component (`src/lib/components/SwitchBank.svelte`) | filter or switch views | 5 Petition sub-page tabs | Links to Petition pages and `/schedule/open` |
| Petition-off or empty-runners notice | Inline markup with `Button` (`src/lib/components/Button.svelte`) | tell the person something needs attention (notice) | Explanation that Petition is off or no runners are marked yet | `Go to People` `Button` to `/people?show=all` |
| Runners ledger list | Inline markup with `SheetBadge` (`src/lib/components/SheetBadge.svelte`) | list records | Summary count, runner initials disc, name, area, blank/signed `SheetBadge`s, weekly run counts, late warnings | Person link, next-action `Button` |

#### Page 37: Every stack, by stage (`/petition/stages`)

- **Route**: `/petition/stages`
- **File**: `src/routes/(app)/petition/stages/+page.svelte`
- **Audience**: Organizer
- **Main job**: Show the full petition sheet chain of custody by stage and list the next 7 days of deliveries and pickups.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Petition tab switch bank | Shared component (`src/lib/components/SwitchBank.svelte`) | filter or switch views | 5 Petition sub-page tabs | Links to Petition pages and `/schedule/open` |
| Stage board intro and mirror note | Inline markup in `src/routes/(app)/petition/stages/+page.svelte` | explain or teach (help text, legend) | Pickup-due rule, unassigned count warning, workbook note | none |
| Stage proportional bar (`nav.strip`) | Inline markup in `src/routes/(app)/petition/stages/+page.svelte` | show a count or a measure | Stage names and stack counts sized proportionally | Anchor links to stage columns |
| Deliveries and pickups, 7 days list | Inline markup with `Reach` (`src/lib/components/Reach.svelte`) | list records | Due/overdue label, volunteer link, sheet count, address, runner or `Not assigned` pill, `Reach` | Person link, `Reach` Call/Text/Email |
| Stage columns board (`.board`) | Inline markup with `Button` (`src/lib/components/Button.svelte`) | list records | One column per stage with stack cards (person, sheets, signatures, due date, runner, missing-phone pill) | Person link, job `Button` to `/petition/plan` or `/petition/handoff` |

#### Page 38: Plan a delivery or pickup (`/petition/plan`)

- **Route**: `/petition/plan`
- **File**: `src/routes/(app)/petition/plan/+page.svelte`
- **Audience**: Organizer
- **Main job**: Assign a runner, date, and sheet count for a delivery or pickup, then hand the organizer the message to send the runner.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to sheets link | Inline markup in `src/routes/(app)/petition/plan/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to who has sheets") | Link to `/petition/sheets` |
| Runner message stage (`stage === 'words'`) | Shared component (`src/lib/components/MessageCard.svelte`) | prepare a message to send outside the app | Saved notice and `MessageCard` to the runner | `Open in Gmail`, `CopyButton`s, POST `/messages?/sent` |
| Plan delivery or pickup form | Inline markup with `RunnerPicker` (`src/lib/components/RunnerPicker.svelte`) and `StopDisc` (`src/lib/components/StopDisc.svelte`) | ask a question or collect input (form) | Volunteer address/ask info, error alert, `RunnerPicker` map and radios, other name, shift note, date radios, where, sheet count, notify-runner radios | POST default action via primary `Button` |

#### Page 39: Log a handoff (`/petition/handoff`)

- **Route**: `/petition/handoff`
- **File**: `src/routes/(app)/petition/handoff/+page.svelte`
- **Audience**: Organizer
- **Main job**: Record an ad-hoc petition sheet handoff in two steps: enter details, then review the count impact and save.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back link | Inline markup in `src/routes/(app)/petition/handoff/+page.svelte` | move the person somewhere (navigation) | Link label ("Back" or "Back to who has sheets") | Back link to `data.from` |
| Error alert (`.attention`) | Inline markup in `src/routes/(app)/petition/handoff/+page.svelte` | tell the person something needs attention (notice) | Handoff validation error | none |
| Handoff review confirmation step | Inline markup in `src/routes/(app)/petition/handoff/+page.svelte` | ask a question or collect input (form) | Holder summary, sentence preview, explanation of count change | POST `?/save` via primary `Button`, POST `?/edit` ("Change something") |
| Handoff details form | Inline markup in `src/routes/(app)/petition/handoff/+page.svelte` | ask a question or collect input (form) | Person datalist or locked holder, handoff kind radios, other person datalist, date, sheets, signatures, where inputs | POST `?/review` via primary `Button`, POST `?/edit` ("Change person") |

#### Page 40: Set collector or collection time (`/petition/collector`)

- **Route**: `/petition/collector`
- **File**: `src/routes/(app)/petition/collector/+page.svelte`
- **Audience**: Organizer
- **Main job**: Name who collects a volunteer's signed sheets or set when they can be collected.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back link and context line | Inline markup in `src/routes/(app)/petition/collector/+page.svelte` | show one record (one person, one shift, one place) | Volunteer name, shift day, signature count, pickup/drop location, error alert | Back link to `data.from` |
| Collector or time form | Inline markup with `RunnerPicker` (`src/lib/components/RunnerPicker.svelte`) | ask a question or collect input (form) | Either free-text collection time input OR `RunnerPicker` + team member radios + typed name + where + date | POST default action via primary `Button` |

#### Page 41: Assign sheet giver (`/petition/giver`)

- **Route**: `/petition/giver`
- **File**: `src/routes/(app)/petition/giver/+page.svelte`
- **Audience**: Organizer
- **Main job**: Choose which runner, drop spot, or team member gets blank sheets to a volunteer in a synced group.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back link and context line | Inline markup in `src/routes/(app)/petition/giver/+page.svelte` | show one record (one person, one shift, one place) | Volunteer name, shift date, pickup or delivery note, error alert | Back link to `data.from` |
| Giver assignment form | Inline markup in `src/routes/(app)/petition/giver/+page.svelte` | ask a question or collect input (form) | Runner radios (with part-of-town match), drop spot radios, team member radios, day date input | POST `?/assign` via primary `Button` |

#### Page 42: Resolve sheet count (`/petition/count`)

- **Route**: `/petition/count`
- **File**: `src/routes/(app)/petition/count/+page.svelte`
- **Audience**: Organizer
- **Main job**: Enter a corrected count of signed sheets when the volunteer's report and the runner's pickup count disagree.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back link and count conflict summary | Inline markup in `src/routes/(app)/petition/count/+page.svelte` | show a count or a measure | Reported count vs runner pickup count, explanation that signatures stay unchanged, error alert | Back link to `data.back` |
| Corrected count form | Inline markup in `src/routes/(app)/petition/count/+page.svelte` | ask a question or collect input (form) | Number input for sheets that came back | POST `?/other` via primary `Button` |

#### Page 43: Pipeline (`/pipeline`)

- **Route**: `/pipeline`
- **File**: `src/routes/(app)/pipeline/+page.svelte`
- **Audience**: Organizer
- **Main job**: Track every volunteer across the 5-stop or 7-stop journey and manage sheet handoff cards in Highlights or Board view.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Highlights view | Shared component (`src/lib/components/Highlights.svelte`) | show one record (one person, one shift, one place) | Greeting, "Sheets today" bullet sentences, signed sheets count, organizer's own runs, single-card step-through (`BoardCard`) | Link to first card or next card, Back to highlights, link to full Pipeline board |
| Highlights/Board switch link | Inline markup in `src/routes/(app)/pipeline/+page.svelte` | filter or switch views | Link label ("Back to highlights" or "See highlights") | Link to `/pipeline?view=highlights` |
| Scope switch bank | Inline markup in `src/routes/(app)/pipeline/+page.svelte` | filter or switch views | Choices ("This week", "Everyone") | Links to `/pipeline?stop=...&scope=...` |
| Station track (`.track`) | Inline markup with `StopDisc` (`src/lib/components/StopDisc.svelte`), `SheetBadge` (`src/lib/components/SheetBadge.svelte`), `face` snippet, `rowKey` snippet | show progress through steps | 5 or 7 stops with counts, card counts, late counts, next labels, loop-back arrow, per-station `<details>` peek list of longest waiters | Peek person links, `fix` filter link, `rowKey` action, anchor links (`#board` / `#stop-list`), stop switch links |
| Open stop status line (`.stopnow-l`) | Inline markup in `src/routes/(app)/pipeline/+page.svelte` | show one record (one person, one shift, one place) | Current stop number, name, and display rule | Link to `/pipeline?stop=all` |
| Runner filter bar (`.bwho`) | Inline markup in `src/routes/(app)/pipeline/+page.svelte` | filter or switch views | "Everyone" plus runner filter pills | Links to `/pipeline?...&who=...` |
| Three-column handoff board (`.board`) | Inline markup with `BoardCard` (`src/lib/components/BoardCard.svelte`) | list records | Columns ("Needs someone", "In progress", "Done this week"), `BoardCard`s with tag, place/maps, runner, when/where, last call, done titles, signed total | `BoardCard` actions (call, person link, inline Give-to form, inline When-and-where form, POST done/fetch/keep/got/has) |
| Stop people rows (`#stop-list`) | Inline markup with `StopDisc`, `SheetTag`, `SheetBadge`, `chip`/`moved`/`rowKey` snippets | list records | Stop heading, guidance, person rows with shift, wait time, giver chip, 3-step sub-progress, inline moved flash bar, `Also needing sheets` fold | Person links, `rowKey` links/forms, inline Undo, `Show N more` link |
| Next stop footer card (`.nextstop`) | Inline markup in `src/routes/(app)/pipeline/+page.svelte` | move the person somewhere (navigation) | Next stop number, name, and count | Link to `/pipeline?stop=...` via `Button` |

#### Page 44: Settings (`/settings`)

- **Route**: `/settings`
- **File**: `src/routes/(app)/settings/+page.svelte`
- **Audience**: Organizer
- **Main job**: Configure visible pages, team access, workbook mode, volunteer links, reach info, time zone, goal, and sheet drop-offs with live previews.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Settings intro and error alert | Inline markup in `src/routes/(app)/settings/+page.svelte` | explain or teach (help text, legend) | Explanation of the 8 questions and form error alert | none |
| Question jump bar (`nav.jump`) | Inline markup in `src/routes/(app)/settings/+page.svelte` | move the person somewhere (navigation) | Numbered links 1 to 8 | Anchor links to `#q-pages` through `#q-sheets` |
| Q1 Page toggles form | Inline markup in `src/routes/(app)/settings/+page.svelte` | ask a question or collect input (form) | List of 8 pages (2 locked, 6 toggleable) with descriptions and tags | POST `?/pages` toggle buttons |
| Q1 Pages preview | Shared component (`src/lib/components/SettingsPreview.svelte`) | present a screen inside an overlay or shell | Simulated Organizer and Viewer nav bars and impact list | none |
| Q2 Team list and add-member form | Inline markup in `src/routes/(app)/settings/+page.svelte` | ask a question or collect input (form) | Member rows with rename/private/remove forms, plus Add someone form (email, name, role) | POST `?/rename`, `?/private`, `?/remove`, `?/add` |
| Q2 Sign-in preview | Shared component (`src/lib/components/SettingsPreview.svelte`) | present a screen inside an overlay or shell | Tabbed preview of Viewer schedule view and Organizer call script | Local state tab buttons ("Viewer sees", "Call script says") |
| Q3 Mode status and workbook forms | Inline markup in `src/routes/(app)/settings/+page.svelte` | ask a question or collect input (form) | Current mode status, onboarding form URL input, transition buttons | POST `?/moveback`, `?/syncoff`, `?/sync`, `?/setupform`, links to `/export`, `/home/connect`, `/settings/move` |
| Q3 Mode preview | Shared component (`src/lib/components/SettingsPreview.svelte`) | present a screen inside an overlay or shell | 4-tab preview of Mirror, Synced, App-only, and No-workbook states | Local state tab buttons for the 4 modes |
| Q4 Shareable volunteer links | Shared component (`src/lib/components/CopyBlock.svelte`) + off notice | hand text out to copy | Sign-up link URL and Sign-up form URL (or off notice) | `CopyButton` per link |
| Q4 Links preview | Shared component (`src/lib/components/SettingsPreview.svelte`) | present a screen inside an overlay or shell | Tabbed mockup of `/join/[slug]` and `/join/[slug]/new` | Local state tab buttons ("Sign-up link", "Sign-up form") |
| Q5 Reach contact form | Inline markup in `src/routes/(app)/settings/+page.svelte` | ask a question or collect input (form) | Name, phone, and email inputs with live preview text | POST `?/reach` via `Button` |
| Q5 Reach preview | Shared component (`src/lib/components/SettingsPreview.svelte`) | present a screen inside an overlay or shell | Live mockup of the `TurnedOff` contact card | none |
| Q6 Time zone form | Inline markup in `src/routes/(app)/settings/+page.svelte` | ask a question or collect input (form) | Time zone `<select>` dropdown | POST `?/zone` via `Button` |
| Q6 Time zone preview | Shared component (`src/lib/components/SettingsPreview.svelte`) | present a screen inside an overlay or shell | Live today date and clock in the selected zone | none |
| Q7 Signature goal form | Inline markup in `src/routes/(app)/settings/+page.svelte` | ask a question or collect input (form) | Petition-off alert, workbook notice, goal/deadline/weekly/overdue inputs | POST `?/petition` (`Turn Petition back on`), POST `?/goal` via `Button` |
| Q7 Goal preview | Shared component (`src/lib/components/SettingsPreview.svelte`) | present a screen inside an overlay or shell | Live progress bar, percent, daily pace needed, weekly line, overdue threshold | none |
| Q8 Petition keepers and runners form | Inline markup in `src/routes/(app)/settings/+page.svelte` | ask a question or collect input (form) | Drop-spot name and keeper select rows, runners list with initials discs, print-own checkbox | Links to `/people/[key]` and `/people?show=all`, POST `?/petition`, POST `?/sheets` via `Button` |
| Q8 Sheets preview | Shared component (`src/lib/components/SettingsPreview.svelte`) | present a screen inside an overlay or shell | Mockup of Volunteer Scheduling Page drop spots and print-own pill | none |

#### Page 45: Move over (`/settings/move`)

- **Route**: `/settings/move`
- **File**: `src/routes/(app)/settings/move/+page.svelte`
- **Audience**: Organizer
- **Main job**: Guide an organizer through the final workbook read, count check, and confirmation to move operations into the app.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Back to settings link | Inline markup in `src/routes/(app)/settings/move/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to settings") | Link to `/settings` |
| Move-over explanation and error alert | Inline markup in `src/routes/(app)/settings/move/+page.svelte` | explain or teach (help text, legend) | Four consequences of moving over, error alert | none |
| Step 1 Read workbook card | Inline markup in `src/routes/(app)/settings/move/+page.svelte` | offer one action | Last match time | POST `?/read` ("Read it now") via `Button` |
| Step 2 Check counts table | Inline markup in `src/routes/(app)/settings/move/+page.svelte` | show a count or a measure | Per-tab counts (`Tab`, `Rows in`, `Placed`, `To fix`), problems warning | Link to `/home/problems` |
| Step 3 Confirm move-over form | Inline markup in `src/routes/(app)/settings/move/+page.svelte` | ask a question or collect input (form) | Confirmation input ("Type yes to move over") | POST default (`?/move`) via primary `Button` |

### Audience: Volunteer and Runner (public scheduling and sign-up)

#### Page 46: Sign-up finder (`/join/[slug]`)

- **Route**: `/join/[slug]`
- **File**: `src/routes/(public)/join/[slug]/+page.svelte`
- **Audience**: Volunteer
- **Main job**: Find an existing volunteer by phone or email and send them to their Volunteer Scheduling Page.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Lookup form (`screen === 'find'`) | Inline markup in `src/routes/(public)/join/[slug]/+page.svelte` | ask a question or collect input (form) | Group name, instructions, error alert, phone/email input, honeypot, spam note | POST default action via primary `Button`, link to `data.setupUrl` |
| Shared-number first-name form (`screen === 'shared'`) | Inline markup in `src/routes/(public)/join/[slug]/+page.svelte` | ask a question or collect input (form) | Group name, mismatch alert, first-name input, honeypot | POST default action via primary `Button` |
| Pending review screen (`screen === 'pending'`) | Inline markup in `src/routes/(public)/join/[slug]/+page.svelte` | tell the person something needs attention (notice) | Review-waiting message and spam note | none |
| Not found screen (`screen === 'notfound'`) | Inline markup in `src/routes/(public)/join/[slug]/+page.svelte` | tell the person something needs attention (notice) | Not-found message with entered lookup string | POST retry via primary `Button`, link to `form.setupUrl` |

#### Page 47: New volunteer sign-up form (`/join/[slug]/new`)

- **Route**: `/join/[slug]/new`
- **File**: `src/routes/(public)/join/[slug]/new/+page.svelte`
- **Audience**: Volunteer
- **Main job**: Sign up a new volunteer, let them pick initial open shifts, and ask buddy and petition-sheet questions.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Confirmation greeting and notices (`done !== null`) | Inline markup in `src/routes/(public)/join/[slug]/new/+page.svelte` | tell the person something needs attention (notice) | First-name greeting, clash notes, buddy confirmation | none |
| Booked shifts summary card (`done !== null`) | Inline markup in `src/routes/(public)/join/[slug]/new/+page.svelte` | list records | Booked place, status, time, address, fill count (or fallback message) | Map links (`mapsUrl`) |
| What happens next guide (`done !== null`) | Inline markup in `src/routes/(public)/join/[slug]/new/+page.svelte` | explain or teach (help text, legend) | 4-step onboarding summary and email spam note | Link to `?` ("Sign up someone else") |
| Error alert (`done === null`) | Inline markup in `src/routes/(public)/join/[slug]/new/+page.svelte` | tell the person something needs attention (notice) | Validation error alert | none |
| About you fields card (`done === null`) | Inline markup in `src/routes/(public)/join/[slug]/new/+page.svelte` | ask a question or collect input (form) | Name, email, phone, parts-of-town checkboxes, note textarea, honeypot | Hidden Enter submit button for `#join-form` |
| Open spots picker (`done === null`) | Shared component (`src/lib/components/OpenSpots.svelte`) | ask a question or collect input (form) | `SwitchBank` filters (When, Time, Ward), total count, `PriorityStar`, `PriorityLegend`, day-grouped shift checkboxes, later days fold, clash note | Filter submit buttons, "Show more days", shift checkboxes, primary submit `Button` |
| Buddy question section (`done === null`) | Shared component (`src/lib/components/BuddyQuestion.svelte`) | ask a question or collect input (form) | Buddy Yes/No radios and help sentence | Radio selection bound to `#join-form` |
| Petition sheets section (`done === null`) | Inline markup in `src/routes/(public)/join/[slug]/new/+page.svelte` | ask a question or collect input (form) | Have/print/pickup/dropoff radios and estimated sheet count input | Inputs bound to `#join-form` |
| Fallback sign-up button (`!spots.length`) | Shared component (`src/lib/components/Button.svelte`) | offer one action | Button label ("Sign me up") | Submit `#join-form` |

#### Page 48: Old runner link (`/r/[token]`)

- **Route**: `/r/[token]`
- **File**: `src/routes/(public)/r/[token]/+page.svelte`
- **Audience**: Runner (server redirects active runs to `/v/[token]`, so this template renders only for turned-off, expired, or invalid tokens)
- **Main job**: Show the turned-off link guidance when an old per-run link is no longer active.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Turned-off link screen | Shared component (`src/lib/components/TurnedOff.svelte`) | reach someone (contact) | Group name, explanation, organizer phone and email | Call, Message, Email, and Find your page `Button`s |

#### Page 49: Volunteer Scheduling Page (`/v/[token]`)

- **Route**: `/v/[token]`
- **File**: `src/routes/(public)/v/[token]/+page.svelte`
- **Audience**: Volunteer and Runner
- **Main job**: Let a volunteer view upcoming shifts, confirm or change bookings, pick and book open shifts, update usual days, and let a runner manage sheet runs.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Turned-off link screen | Shared component (`src/lib/components/TurnedOff.svelte`) | reach someone (contact) | Group name, explanation, organizer phone and email | Call, Message, Email, and Find your page `Button`s |
| Booking step progress bar (`stepBar`) | Snippet (`stepBar`) in `src/routes/(public)/v/[token]/+page.svelte` | show progress through steps | 3-step indicator ("Pick shifts", "Sheets", "Finish your booking") | none |
| Booking done screen (`screen === 'done'`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` | show one record (one person, one shift, one place) | Confirmation heading, moved/error notices, booked shifts with sheets tag and place/maps, saved sheets line, calendar download notice, spam note, done line | Add to Google Calendar `Button`s, download `.ics` `Button` and link, `Book your next shift` `Button` |
| Sheets step screen (`screen === 'sheets'`) | Shared component (`src/lib/components/SheetsStep.svelte`) | ask a question or collect input (form) | `BuddyQuestion`, last-hour `CallDennis` card or `I need sheets`/`I already have sheets` keys, `SheetsQuestions`, error alerts | GET `?/sheets` or POST `?/book`, Next `Button`, Back link |
| Finish booking review screen (`screen === 'check'`) | Inline markup with `BuddyQuestion` (`src/lib/components/BuddyQuestion.svelte`) | ask a question or collect input (form) | Picked shift rows, replacing-shift note, sheets summary, buddy question or summary, error alert | Remove shift links, Change sheets/buddy links, POST `?/book` primary `Button`, Back link |
| Runner finish-run screen (`runs.finish`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` | ask a question or collect input (form) | Run title, sheet count input, hint, error alert | Back links, POST `?/rundone` primary `Button` |
| Runner calendar switch (`calSwitch`) | Snippet (`calSwitch`) in `src/routes/(public)/v/[token]/+page.svelte` | filter or switch views | "Volunteer shifts" and "Sheet runs" tabs with runner counts | Links between `/v/[token]` and `/v/[token]?cal=runs` |
| Runner carrying stock card (`runs`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` | ask a question or collect input (form) | Blank and signed sheet count inputs, keeper note, per-shift stock transfer forms | POST `?/carry` (`Update`) and POST `?/fromstock` forms |
| Runner runs called off card (`runs`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` | tell the person something needs attention (notice) | Cancelled or moved run titles, dates, and alert lines | none |
| Runner still-to-do runs card (`runs`) | Snippets (`runItem`, `askedItem`) in `src/routes/(public)/v/[token]/+page.svelte` | list records | Past or off-calendar assigned runs and pool-asked runs with tags, address/maps, stock status, phone, when/where | Call/Text links, inline POST `?/whenwhere`, Done link, POST `?/cantdo`, POST `?/takerun` |
| Runner sheet runs calendar and day view (`runs`) | Shared components (`src/lib/components/ShiftCalendar.svelte`, `src/lib/components/DaySheet.svelte`) + `runDay` snippet | show time (calendar, day, week) | Month run calendar (`kind="runs"`), desktop side day panel, mobile `DaySheet` with `runItem` and `askedItem` rows | Month links, day links, Close sheet link, run item actions |
| Status and dropped-booking notices (`cal`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` | tell the person something needs attention (notice) | Welcome line, dropped-shift notices, done confirmation, form errors | POST `?/dismissnotice` ("Got it") via `Button` |
| After-shift follow-up band (`.fu-band`, `cal`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` | tell the person something needs attention (notice) | Question heading, ended shift chip, prompt line | `Return sheets` or `Send shift report` `Button` to `/v/[token]/report` |
| Your sheets incoming card (`#your-sheets`, `cal`) | Inline markup with `SheetBadge` (`src/lib/components/SheetBadge.svelte`) | show one record (one person, one shift, one place) | Giver initials disc and name, `SheetBadge` or status line | POST `?/gotblank`, `?/notcome`, `?/came` forms |
| Your shifts list (`#your-shifts`, `cal`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` | list records | Live count, shift date/time, state, sheets tag, `where` snippet, fill count, sheets explanation | `I'll be there` (`?/confirm`), `Change to a different shift`, `/cant`, `/sheets`, `/more` `Button`s |
| Swapping banner (`.swap`, `cal`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` | tell the person something needs attention (notice) | Shift being replaced | `Never mind` link to `/v/[token]` |
| Open spots filters (`#open-spots`, `cal`) | Shared component (`src/lib/components/SwitchBank.svelte`) | filter or switch views | Time of day and Ward filter banks, filtered-out notice | Filter links |
| Open spots calendar, tray, and day shift list (`#open-spots`, `cal`) | Shared components (`src/lib/components/ShiftCalendar.svelte`, `src/lib/components/PickTray.svelte`, `src/lib/components/DaySheet.svelte`, `src/lib/components/PriorityStar.svelte`, `src/lib/components/PriorityLegend.svelte`, `src/lib/components/CallDennis.svelte`) + `dayPanel` and `priFilter` snippets | show time (calendar, day, week) | Month availability calendar, picked shifts tray (desktop side and mobile pinned), desktop/sheet day shift list with priority checkbox, legend, open/picked/mine/full/clash states, and last-hour two-ways `CallDennis` card | Day/month links, priority checkbox GET form, Pick/Remove links, `Continue booking` `Button`, `CallDennis` links |
| My usual days form (`#usual-days`, `cal`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` | ask a question or collect input (form) | Saved day/time chips, Days and Times checkboxes, saved tag | POST `?/usualdays` via `Button` |

#### Page 50: Can't make it (`/v/[token]/cant`)

- **Route**: `/v/[token]/cant`
- **File**: `src/routes/(public)/v/[token]/cant/+page.svelte`
- **Audience**: Volunteer
- **Main job**: Let a volunteer cancel a booked shift, undo an accidental cancellation, or record why they cancelled.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Turned-off link screen | Shared component (`src/lib/components/TurnedOff.svelte`) | reach someone (contact) | Group name, explanation, organizer phone and email | Call, Message, Email, and Find your page `Button`s |
| Back link and error alert | Inline markup in `src/routes/(public)/v/[token]/cant/+page.svelte` | move the person somewhere (navigation) | Link label ("Back to your shifts") and error alert | Link to `/v/[token]` |
| Cancel confirmation view | Inline markup with `Button` (`src/lib/components/Button.svelte`) | offer one action | Shift place and date/time card, explanation text | POST `?/cancel` primary `Button`, link to `?swap=...`, keep-shift link |
| Cancelled undo and reason view | Inline markup with `Button` (`src/lib/components/Button.svelte`) | ask a question or collect input (form) | Cancelled shift card, POST `?/putback` ("I changed my mind, don't cancel"), open shifts link, optional reason textarea | POST `?/putback`, link to `/v/[token]#open-spots`, POST `?/why` |

#### Page 51: More sheets (`/v/[token]/more`)

- **Route**: `/v/[token]/more`
- **File**: `src/routes/(public)/v/[token]/more/+page.svelte`
- **Audience**: Volunteer
- **Main job**: Let a volunteer request extra blank petition sheets for an upcoming shift.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Turned-off link screen | Shared component (`src/lib/components/TurnedOff.svelte`) | reach someone (contact) | Group name, explanation, organizer phone and email | Call, Message, Email, and Find your page `Button`s |
| Back link and header | Inline markup in `src/routes/(public)/v/[token]/more/+page.svelte` | move the person somewhere (navigation) | Title, shift subline | Link to `/v/[token]` |
| Same-day tight timing notice | Inline markup in `src/routes/(public)/v/[token]/more/+page.svelte` | tell the person something needs attention (notice) | Same-day timing warning | none |
| Request more sheets form | Shared component (`src/lib/components/SheetsQuestions.svelte`) inside inline `<form>` | ask a question or collect input (form) | Sheet count input, pickup/dropoff radios, address on file, drop-off instructions textarea, error alerts | POST `?/send` via primary `Button`, Back link |

#### Page 52: After-shift report (`/v/[token]/report`)

- **Route**: `/v/[token]/report`
- **File**: `src/routes/(public)/v/[token]/report/+page.svelte`
- **Audience**: Volunteer
- **Main job**: Walk a volunteer through reporting attendance, signature count, sheet return plan, and place feedback.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Turned-off link screen | Shared component (`src/lib/components/TurnedOff.svelte`) | reach someone (contact) | Group name, explanation, organizer phone and email | Call, Message, Email, and Find your page `Button`s |
| Report step progress bar | Snippet (`stepBar`) in `src/routes/(public)/v/[token]/report/+page.svelte` | show progress through steps | Numbered step indicator | none |
| Locked report notice (`step === 'locked'`) | Inline markup in `src/routes/(public)/v/[token]/report/+page.svelte` | tell the person something needs attention (notice) | Locked explanation and shift date/place | Link to `/v/[token]` |
| Step 1 Shift and sheets form (`step === 'shift'`) | Inline markup with `SheetsQuestions` (`src/lib/components/SheetsQuestions.svelte`) | ask a question or collect input (form) | Attendance radios, conditional alternate place select/input, signature count input, signed-sheet return radios, blank-sheet choice buttons, conditional `SheetsQuestions` | GET `Next` submit via primary `Button`, Back link |
| Step 2 Place feedback form (`step === 'place'`) | Inline markup in `src/routes/(public)/v/[token]/report/+page.svelte` | ask a question or collect input (form) | Place rating choice buttons, conditional better-time input, place note textarea | GET `Next` submit via primary `Button`, Back link |
| Step 3 Review and send card (`step === 'check'`) | Inline markup in `src/routes/(public)/v/[token]/report/+page.svelte` | ask a question or collect input (form) | Answer summary list with per-question Change links, error alert | POST `?/send` via primary `Button`, Back link |
| Step 4 Thanks and place suggestion (`step === 'thanks'`) | Inline markup in `src/routes/(public)/v/[token]/report/+page.svelte` | explain or teach (help text, legend) | Summary lines, Next steps card, action buttons, optional good-place textarea form | Links to `/v/[token]` and `moreHref`, POST `?/places` form |

#### Page 53: Booked shift petition sheets (`/v/[token]/sheets`)

- **Route**: `/v/[token]/sheets`
- **File**: `src/routes/(public)/v/[token]/sheets/+page.svelte`
- **Audience**: Volunteer
- **Main job**: Let a volunteer say whether they need sheets or already have sheets for an already-booked shift.

| Piece | How it is built | Job | Data it shows | Actions it offers |
|---|---|---|---|---|
| Turned-off link screen | Shared component (`src/lib/components/TurnedOff.svelte`) | reach someone (contact) | Group name, explanation, organizer phone and email | Call, Message, Email, and Find your page `Button`s |
| Page intro and error alert | Inline markup in `src/routes/(public)/v/[token]/sheets/+page.svelte` | explain or teach (help text, legend) | Title, `SHEETS_INTRO`, more-sheets hint, error alert | none |
| Last-hour contact card | Shared component (`src/lib/components/CallDennis.svelte`) inside inline `.call-card` | reach someone (contact) | Minutes until shift starts and `CallDennis` buttons | `tel:` Call and `sms:` Text links |
| Sheets choice buttons form | Inline markup in `src/routes/(public)/v/[token]/sheets/+page.svelte` | offer one action | "I need sheets" (when not last-hour) and "I already have sheets" | GET `?want=need` submit, POST `?/have` submit |
| Need-sheets details form (`want === 'need'`) | Shared component (`src/lib/components/SheetsQuestions.svelte`) inside inline `<form>` | ask a question or collect input (form) | Count input, pickup/dropoff radios, address on file, instructions textarea, error alert | POST `?/need` via primary `Button`, Back link |

## Part 2. The same pieces, sorted by job

This part sorts all 300 pieces from Part 1 by the job each piece does.

### Changes to the starter job list

The inventory started from 12 jobs and made four changes based on what the code does:

1. **Added `filter or switch views`**: separated filter trays (`SwitchBank`), date/week steppers (`Stepper`), and view mode switches (`calSwitch`, Highlights/Board toggle, scope bank, runner pills) from `move the person somewhere (navigation)`, because they narrow or reframe the current screen rather than sending the person to a different job.
2. **Added `reach someone (contact)`**: separated phone/text/email contact panels (`Reach`, `CallDennis`, `ContactFooter`, `TurnedOff`, and the new-volunteer call header) from `offer one action`, because contacting a person outside the app recurs as a distinct pattern with missing-contact checks and multiple channels.
3. **Added `prepare a message to send outside the app`**: separated full message cards and queues (`MessageCard`, `StepRow`, single-email card, SMS text fold) from `hand text out to copy`, because they combine recipient metadata, Gmail/SMS launch links, copy buttons, and sent/dismiss tracking.
4. **Added `present a screen inside an overlay or shell`**: added for layout frames (`src/routes/+layout.svelte`, `src/routes/(public)/+layout.svelte`), modal/sheet overlays (`JobDialog`), and preview containers (`SettingsPreview`) that wrap other content.

Count of different builds below counts each shared component once across all pages that import it, each named page snippet once across its call sites on that page, and each distinct inline block once.

### ask a question or collect input (form)

| Piece | Page | How it is built |
|---|---|---|
| Create a group form | Operator admin (`/admin`) (`src/routes/admin/+page.svelte`) | Inline markup in `src/routes/admin/+page.svelte` |
| Add someone form | Operator admin (`/admin`) (`src/routes/admin/+page.svelte`) | Inline markup in `src/routes/admin/+page.svelte` |
| Step 2 connect form | Connect workbook (`/home/connect`) (`src/routes/home/connect/+page.svelte`) | Inline markup in `src/routes/home/connect/+page.svelte` |
| Person search and pick card | Put someone somewhere (`/book`) (`src/routes/(app)/book/+page.svelte`) | Inline markup in `src/routes/(app)/book/+page.svelte` |
| Place search and pick card | Put someone somewhere (`/book`) (`src/routes/(app)/book/+page.svelte`) | Inline markup in `src/routes/(app)/book/+page.svelte` |
| Booking and move confirm form | Put someone somewhere (`/book`) (`src/routes/(app)/book/+page.svelte`) | Inline markup with `Marks` (`src/lib/components/Marks.svelte`) |
| Attendance and sheets form | After a shift (`/after`) (`src/routes/(app)/after/+page.svelte`) | Inline markup in `src/routes/(app)/after/+page.svelte` |
| File upload form | Bring in a list (`/import`) (`src/routes/(app)/import/+page.svelte`) | Inline markup in `src/routes/(app)/import/+page.svelte` |
| Column mapping form | Bring in a list (`/import`) (`src/routes/(app)/import/+page.svelte`) | Inline markup in `src/routes/(app)/import/+page.svelte` |
| People search form | People (`/people`) (`src/routes/(app)/people/+page.svelte`) | Inline markup in `src/routes/(app)/people/+page.svelte` |
| Add person form | Add a person (`/people/new`) (`src/routes/(app)/people/new/+page.svelte`) | Inline markup in `src/routes/(app)/people/new/+page.svelte` |
| Talking with card (contact and reminder) | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Notes card | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Good to know tags card | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Parts of town and runner card | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Groups card | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Requested buddy card | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Report entry form | Enter volunteer's report (`/people/[key]/report`) (`src/routes/(app)/people/[key]/report/+page.svelte`) | Shared component (`src/lib/components/ReportForm.svelte`) |
| Sheets answer form | Answer sheets for volunteer (`/people/[key]/sheets`) (`src/routes/(app)/people/[key]/sheets/+page.svelte`) | Shared component (`src/lib/components/SheetsForm.svelte`) |
| Place search form | Places (`/places`) (`src/routes/(app)/places/+page.svelte`) | Inline markup in `src/routes/(app)/places/+page.svelte` |
| Add place form | Add a place (`/places/new`) (`src/routes/(app)/places/new/+page.svelte`) | Shared component (`src/lib/components/PlaceForm.svelte`) inside inline `<form>` |
| Edit place form | Place detail (`/places/[key]`) (`src/routes/(app)/places/[key]/+page.svelte`) | Shared component (`src/lib/components/PlaceForm.svelte`) inside inline `<form>` |
| Add another shift form | Place detail (`/places/[key]`) (`src/routes/(app)/places/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/places/[key]/+page.svelte` |
| Recipients list and add form | Email the week (`/week/email`) (`src/routes/(app)/week/email/+page.svelte`) | Inline markup in `src/routes/(app)/week/email/+page.svelte` |
| Email customization form | Email the week (`/week/email`) (`src/routes/(app)/week/email/+page.svelte`) | Inline markup in `src/routes/(app)/week/email/+page.svelte` |
| Priorities selection form | Set the priorities (`/week/priorities`) (`src/routes/(app)/week/priorities/+page.svelte`) | Inline markup in `src/routes/(app)/week/priorities/+page.svelte` |
| Record a check form | Petition progress (`/petition`) (`src/routes/(app)/petition/+page.svelte`) | Inline markup in `src/routes/(app)/petition/+page.svelte` |
| Plan delivery or pickup form | Plan a delivery or pickup (`/petition/plan`) (`src/routes/(app)/petition/plan/+page.svelte`) | Inline markup with `RunnerPicker` (`src/lib/components/RunnerPicker.svelte`) and `StopDisc` (`src/lib/components/StopDisc.svelte`) |
| Handoff review confirmation step | Log a handoff (`/petition/handoff`) (`src/routes/(app)/petition/handoff/+page.svelte`) | Inline markup in `src/routes/(app)/petition/handoff/+page.svelte` |
| Handoff details form | Log a handoff (`/petition/handoff`) (`src/routes/(app)/petition/handoff/+page.svelte`) | Inline markup in `src/routes/(app)/petition/handoff/+page.svelte` |
| Collector or time form | Set collector or collection time (`/petition/collector`) (`src/routes/(app)/petition/collector/+page.svelte`) | Inline markup with `RunnerPicker` (`src/lib/components/RunnerPicker.svelte`) |
| Giver assignment form | Assign sheet giver (`/petition/giver`) (`src/routes/(app)/petition/giver/+page.svelte`) | Inline markup in `src/routes/(app)/petition/giver/+page.svelte` |
| Corrected count form | Resolve sheet count (`/petition/count`) (`src/routes/(app)/petition/count/+page.svelte`) | Inline markup in `src/routes/(app)/petition/count/+page.svelte` |
| Q1 Page toggles form | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Inline markup in `src/routes/(app)/settings/+page.svelte` |
| Q2 Team list and add-member form | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Inline markup in `src/routes/(app)/settings/+page.svelte` |
| Q3 Mode status and workbook forms | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Inline markup in `src/routes/(app)/settings/+page.svelte` |
| Q5 Reach contact form | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Inline markup in `src/routes/(app)/settings/+page.svelte` |
| Q6 Time zone form | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Inline markup in `src/routes/(app)/settings/+page.svelte` |
| Q7 Signature goal form | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Inline markup in `src/routes/(app)/settings/+page.svelte` |
| Q8 Petition keepers and runners form | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Inline markup in `src/routes/(app)/settings/+page.svelte` |
| Step 3 Confirm move-over form | Move over (`/settings/move`) (`src/routes/(app)/settings/move/+page.svelte`) | Inline markup in `src/routes/(app)/settings/move/+page.svelte` |
| Lookup form (`screen === 'find'`) | Sign-up finder (`/join/[slug]`) (`src/routes/(public)/join/[slug]/+page.svelte`) | Inline markup in `src/routes/(public)/join/[slug]/+page.svelte` |
| Shared-number first-name form (`screen === 'shared'`) | Sign-up finder (`/join/[slug]`) (`src/routes/(public)/join/[slug]/+page.svelte`) | Inline markup in `src/routes/(public)/join/[slug]/+page.svelte` |
| About you fields card (`done === null`) | New volunteer sign-up form (`/join/[slug]/new`) (`src/routes/(public)/join/[slug]/new/+page.svelte`) | Inline markup in `src/routes/(public)/join/[slug]/new/+page.svelte` |
| Open spots picker (`done === null`) | New volunteer sign-up form (`/join/[slug]/new`) (`src/routes/(public)/join/[slug]/new/+page.svelte`) | Shared component (`src/lib/components/OpenSpots.svelte`) |
| Buddy question section (`done === null`) | New volunteer sign-up form (`/join/[slug]/new`) (`src/routes/(public)/join/[slug]/new/+page.svelte`) | Shared component (`src/lib/components/BuddyQuestion.svelte`) |
| Petition sheets section (`done === null`) | New volunteer sign-up form (`/join/[slug]/new`) (`src/routes/(public)/join/[slug]/new/+page.svelte`) | Inline markup in `src/routes/(public)/join/[slug]/new/+page.svelte` |
| Sheets step screen (`screen === 'sheets'`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Shared component (`src/lib/components/SheetsStep.svelte`) |
| Finish booking review screen (`screen === 'check'`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Inline markup with `BuddyQuestion` (`src/lib/components/BuddyQuestion.svelte`) |
| Runner finish-run screen (`runs.finish`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` |
| Runner carrying stock card (`runs`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` |
| My usual days form (`#usual-days`, `cal`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` |
| Cancelled undo and reason view | Can't make it (`/v/[token]/cant`) (`src/routes/(public)/v/[token]/cant/+page.svelte`) | Inline markup with `Button` (`src/lib/components/Button.svelte`) |
| Request more sheets form | More sheets (`/v/[token]/more`) (`src/routes/(public)/v/[token]/more/+page.svelte`) | Shared component (`src/lib/components/SheetsQuestions.svelte`) inside inline `<form>` |
| Step 1 Shift and sheets form (`step === 'shift'`) | After-shift report (`/v/[token]/report`) (`src/routes/(public)/v/[token]/report/+page.svelte`) | Inline markup with `SheetsQuestions` (`src/lib/components/SheetsQuestions.svelte`) |
| Step 2 Place feedback form (`step === 'place'`) | After-shift report (`/v/[token]/report`) (`src/routes/(public)/v/[token]/report/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/report/+page.svelte` |
| Step 3 Review and send card (`step === 'check'`) | After-shift report (`/v/[token]/report`) (`src/routes/(public)/v/[token]/report/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/report/+page.svelte` |
| Need-sheets details form (`want === 'need'`) | Booked shift petition sheets (`/v/[token]/sheets`) (`src/routes/(public)/v/[token]/sheets/+page.svelte`) | Shared component (`src/lib/components/SheetsQuestions.svelte`) inside inline `<form>` |

Count: 58 instances across 56 different builds.

### list records

| Piece | Page | How it is built |
|---|---|---|
| Changes for the workbook card | Rows to fix (`/home/problems`) (`src/routes/home/problems/+page.svelte`) | Inline markup in `src/routes/home/problems/+page.svelte` |
| Tab problem cards | Rows to fix (`/home/problems`) (`src/routes/home/problems/+page.svelte`) | Inline markup in `src/routes/home/problems/+page.svelte` |
| Needs-you grouped lists | Updates (`/updates`) (`src/routes/(app)/updates/+page.svelte`) | Inline markup with `StopDisc` (`src/lib/components/StopDisc.svelte`), `Button` (`src/lib/components/Button.svelte`), `NeedMenu` (`src/lib/components/NeedMenu.svelte`) |
| Set aside for today fold | Updates (`/updates`) (`src/routes/(app)/updates/+page.svelte`) | Inline markup in `src/routes/(app)/updates/+page.svelte` |
| What happened feed | Updates (`/updates`) (`src/routes/(app)/updates/+page.svelte`) | Inline markup in `src/routes/(app)/updates/+page.svelte` |
| Open spots that fit list | Put someone somewhere (`/book`) (`src/routes/(app)/book/+page.svelte`) | Inline markup in `src/routes/(app)/book/+page.svelte` |
| Strong fit list | Refill a spot (`/refill`) (`src/routes/(app)/refill/+page.svelte`) | Snippet (`person`) in `src/routes/(app)/refill/+page.svelte` |
| Could work list | Refill a spot (`/refill`) (`src/routes/(app)/refill/+page.svelte`) | Snippet (`person`) in `src/routes/(app)/refill/+page.svelte` |
| Everyone else fold | Refill a spot (`/refill`) (`src/routes/(app)/refill/+page.svelte`) | Snippet (`person`) in `src/routes/(app)/refill/+page.svelte` |
| Tomorrow unconfirmed shift lists | People (`/people`) (`src/routes/(app)/people/+page.svelte`) | Snippet (`person`) in `src/routes/(app)/people/+page.svelte` |
| Main people list | People (`/people`) (`src/routes/(app)/people/+page.svelte`) | Snippet (`person`) in `src/routes/(app)/people/+page.svelte` |
| Tiered call lists | Who to call (`/people/call`) (`src/routes/(app)/people/call/+page.svelte`) | Inline markup with `Reach` (`src/lib/components/Reach.svelte`) |
| Shifts card | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup with `Menu` (`src/lib/components/Menu.svelte`) |
| Petition sheets card | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup with `SheetTag` (`src/lib/components/SheetTag.svelte`), `SheetBadge` (`src/lib/components/SheetBadge.svelte`), `SheetsForm` (`src/lib/components/SheetsForm.svelte`), `ReportForm` (`src/lib/components/ReportForm.svelte`) |
| When free card | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Spots that fit card | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Sign-up answers card | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Places list | Places (`/places`) (`src/routes/(app)/places/+page.svelte`) | Inline markup with `Marks` (`src/lib/components/Marks.svelte`) |
| Upcoming shifts list | Place detail (`/places/[key]`) (`src/routes/(app)/places/[key]/+page.svelte`) | Inline markup with `Marks` (`src/lib/components/Marks.svelte`) |
| What volunteers said list | Place detail (`/places/[key]`) (`src/routes/(app)/places/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/places/[key]/+page.svelte` |
| Sent today and Not sending folds | Messages (`/messages`) (`src/routes/(app)/messages/+page.svelte`) | Shared component (`src/lib/components/MessageFolds.svelte`) |
| Show all emails fold | Message step queue (`/messages/[step=step]`) (`src/routes/(app)/messages/[step=step]/+page.svelte`) | Inline markup with `StepRow` (`src/lib/components/StepRow.svelte`) |
| Sent today and Not sending folds | Message step queue (`/messages/[step=step]`) (`src/routes/(app)/messages/[step=step]/+page.svelte`) | Shared component (`src/lib/components/MessageFolds.svelte`) |
| Priority place tiles (`.tiles`) | This week's plan (`/week`) (`src/routes/(app)/week/+page.svelte`) | Inline markup with `Marks` (`src/lib/components/Marks.svelte`) |
| Free this week and not placed list | This week's plan (`/week`) (`src/routes/(app)/week/+page.svelte`) | Inline markup in `src/routes/(app)/week/+page.svelte` |
| Asked, no answer yet list | This week's plan (`/week`) (`src/routes/(app)/week/+page.svelte`) | Inline markup in `src/routes/(app)/week/+page.svelte` |
| Arrange sheets list | Who has sheets (`/petition/sheets`) (`src/routes/(app)/petition/sheets/+page.svelte`) | Inline markup with `SheetTag` (`src/lib/components/SheetTag.svelte`) |
| After shifts: signatures to collect | Who has sheets (`/petition/sheets`) (`src/routes/(app)/petition/sheets/+page.svelte`) | Snippet (`entries`) in `src/routes/(app)/petition/sheets/+page.svelte` |
| Drop-offs to expect list | Who has sheets (`/petition/sheets`) (`src/routes/(app)/petition/sheets/+page.svelte`) | Snippet (`entries`) in `src/routes/(app)/petition/sheets/+page.svelte` |
| Blank sheets to collect list | Who has sheets (`/petition/sheets`) (`src/routes/(app)/petition/sheets/+page.svelte`) | Inline markup in `src/routes/(app)/petition/sheets/+page.svelte` |
| Asked for sheets list | Who has sheets (`/petition/sheets`) (`src/routes/(app)/petition/sheets/+page.svelte`) | Inline markup in `src/routes/(app)/petition/sheets/+page.svelte` |
| Everyone with sheets list | Who has sheets (`/petition/sheets`) (`src/routes/(app)/petition/sheets/+page.svelte`) | Inline markup with `Menu` (`src/lib/components/Menu.svelte`) |
| Planned deliveries and pickups list | Who has sheets (`/petition/sheets`) (`src/routes/(app)/petition/sheets/+page.svelte`) | Inline markup in `src/routes/(app)/petition/sheets/+page.svelte` |
| Runners ledger list | Runners (`/petition/runners`) (`src/routes/(app)/petition/runners/+page.svelte`) | Inline markup with `SheetBadge` (`src/lib/components/SheetBadge.svelte`) |
| Deliveries and pickups, 7 days list | Every stack, by stage (`/petition/stages`) (`src/routes/(app)/petition/stages/+page.svelte`) | Inline markup with `Reach` (`src/lib/components/Reach.svelte`) |
| Stage columns board (`.board`) | Every stack, by stage (`/petition/stages`) (`src/routes/(app)/petition/stages/+page.svelte`) | Inline markup with `Button` (`src/lib/components/Button.svelte`) |
| Three-column handoff board (`.board`) | Pipeline (`/pipeline`) (`src/routes/(app)/pipeline/+page.svelte`) | Inline markup with `BoardCard` (`src/lib/components/BoardCard.svelte`) |
| Stop people rows (`#stop-list`) | Pipeline (`/pipeline`) (`src/routes/(app)/pipeline/+page.svelte`) | Inline markup with `StopDisc`, `SheetTag`, `SheetBadge`, `chip`/`moved`/`rowKey` snippets |
| Booked shifts summary card (`done !== null`) | New volunteer sign-up form (`/join/[slug]/new`) (`src/routes/(public)/join/[slug]/new/+page.svelte`) | Inline markup in `src/routes/(public)/join/[slug]/new/+page.svelte` |
| Runner still-to-do runs card (`runs`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Snippets (`runItem`, `askedItem`) in `src/routes/(public)/v/[token]/+page.svelte` |
| Your shifts list (`#your-shifts`, `cal`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` |

Count: 41 instances across 36 different builds.

### move the person somewhere (navigation)

| Piece | Page | How it is built |
|---|---|---|
| Top navigation bar (`.bar`) | `/(app)/*` (`src/routes/(app)/+layout.svelte`) | Inline markup in `src/routes/(app)/+layout.svelte` |
| Legal links | Landing page (`/`) (`src/routes/+page.svelte`) | Inline markup in `src/routes/+page.svelte` |
| Legal footer links | Privacy policy (`/privacy`) (`src/routes/privacy/+page.svelte`) | Inline markup in `src/routes/privacy/+page.svelte` |
| Legal footer links | Terms of use (`/terms`) (`src/routes/terms/+page.svelte`) | Inline markup in `src/routes/terms/+page.svelte` |
| Back to start button | Not added yet (`/sign-in/not-added`) (`src/routes/sign-in/not-added/+page.svelte`) | Shared component (`src/lib/components/Button.svelte`) |
| Back to schedule link | Group home (`/home`) (`src/routes/home/+page.svelte`) | Inline markup in `src/routes/home/+page.svelte` |
| Workbook connection navigation | Group home (`/home`) (`src/routes/home/+page.svelte`) | Inline markup and `Button` (`src/lib/components/Button.svelte`) |
| Back to home link | Connect workbook (`/home/connect`) (`src/routes/home/connect/+page.svelte`) | Inline markup in `src/routes/home/connect/+page.svelte` |
| Back to home link | Rows to fix (`/home/problems`) (`src/routes/home/problems/+page.svelte`) | Inline markup in `src/routes/home/problems/+page.svelte` |
| 1-day footer links and mirror note | Schedule (`/schedule`) (`src/routes/(app)/schedule/+page.svelte`) | Inline markup in `src/routes/(app)/schedule/+page.svelte` |
| Week plan footer links | Schedule (`/schedule`) (`src/routes/(app)/schedule/+page.svelte`) | Inline markup in `src/routes/(app)/schedule/+page.svelte` |
| Page head navigation tools | Open spots, 14 days (`/schedule/open`) (`src/routes/(app)/schedule/open/+page.svelte`) | Inline markup and `Button` (`src/lib/components/Button.svelte`) |
| Back to schedule link | Put someone somewhere (`/book`) (`src/routes/(app)/book/+page.svelte`) | Inline markup in `src/routes/(app)/book/+page.svelte` |
| Back to day link | Refill a spot (`/refill`) (`src/routes/(app)/refill/+page.svelte`) | Inline markup in `src/routes/(app)/refill/+page.svelte` |
| Back to schedule link | After a shift (`/after`) (`src/routes/(app)/after/+page.svelte`) | Inline markup in `src/routes/(app)/after/+page.svelte` |
| Next pipeline stop footer | After a shift (`/after`) (`src/routes/(app)/after/+page.svelte`) | Shared component (`src/lib/components/NextStop.svelte`) |
| Back to people link | Bring in a list (`/import`) (`src/routes/(app)/import/+page.svelte`) | Inline markup in `src/routes/(app)/import/+page.svelte` |
| Back to people link | Add a person (`/people/new`) (`src/routes/(app)/people/new/+page.svelte`) | Inline markup in `src/routes/(app)/people/new/+page.svelte` |
| Next pipeline stop footer | Who to call (`/people/call`) (`src/routes/(app)/people/call/+page.svelte`) | Shared component (`src/lib/components/NextStop.svelte`) |
| Back to people link | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Back link and header | Call a new volunteer (`/people/[key]/call`) (`src/routes/(app)/people/[key]/call/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/call/+page.svelte` |
| Back link and shift context | Enter volunteer's report (`/people/[key]/report`) (`src/routes/(app)/people/[key]/report/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/report/+page.svelte` |
| Back link and shift context | Answer sheets for volunteer (`/people/[key]/sheets`) (`src/routes/(app)/people/[key]/sheets/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/sheets/+page.svelte` |
| Back to places link | Add a place (`/places/new`) (`src/routes/(app)/places/new/+page.svelte`) | Inline markup in `src/routes/(app)/places/new/+page.svelte` |
| Back to places link | Place detail (`/places/[key]`) (`src/routes/(app)/places/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/places/[key]/+page.svelte` |
| Step keys menu (`.step-keys`) | Messages (`/messages`) (`src/routes/(app)/messages/+page.svelte`) | Inline markup in `src/routes/(app)/messages/+page.svelte` |
| Other emails links | Messages (`/messages`) (`src/routes/(app)/messages/+page.svelte`) | Inline markup in `src/routes/(app)/messages/+page.svelte` |
| Next pipeline stop footer | Messages (`/messages`) (`src/routes/(app)/messages/+page.svelte`) | Shared component (`src/lib/components/NextStop.svelte`) |
| All steps navigation button | Message step queue (`/messages/[step=step]`) (`src/routes/(app)/messages/[step=step]/+page.svelte`) | Shared component (`src/lib/components/Button.svelte`) |
| Back to person link | Send scheduling link (`/messages/link`) (`src/routes/(app)/messages/link/+page.svelte`) | Inline markup in `src/routes/(app)/messages/link/+page.svelte` |
| All steps navigation button | Tomorrow as a text (`/messages/tomorrow`) (`src/routes/(app)/messages/tomorrow/+page.svelte`) | Shared component (`src/lib/components/Button.svelte`) |
| Back to week link | Email the week (`/week/email`) (`src/routes/(app)/week/email/+page.svelte`) | Inline markup in `src/routes/(app)/week/email/+page.svelte` |
| Back to week link | Set the priorities (`/week/priorities`) (`src/routes/(app)/week/priorities/+page.svelte`) | Inline markup in `src/routes/(app)/week/priorities/+page.svelte` |
| Next pipeline stop footer | Who has sheets (`/petition/sheets`) (`src/routes/(app)/petition/sheets/+page.svelte`) | Shared component (`src/lib/components/NextStop.svelte`) |
| Back to sheets link | Plan a delivery or pickup (`/petition/plan`) (`src/routes/(app)/petition/plan/+page.svelte`) | Inline markup in `src/routes/(app)/petition/plan/+page.svelte` |
| Back link | Log a handoff (`/petition/handoff`) (`src/routes/(app)/petition/handoff/+page.svelte`) | Inline markup in `src/routes/(app)/petition/handoff/+page.svelte` |
| Next stop footer card (`.nextstop`) | Pipeline (`/pipeline`) (`src/routes/(app)/pipeline/+page.svelte`) | Inline markup in `src/routes/(app)/pipeline/+page.svelte` |
| Question jump bar (`nav.jump`) | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Inline markup in `src/routes/(app)/settings/+page.svelte` |
| Back to settings link | Move over (`/settings/move`) (`src/routes/(app)/settings/move/+page.svelte`) | Inline markup in `src/routes/(app)/settings/move/+page.svelte` |
| Back link and error alert | Can't make it (`/v/[token]/cant`) (`src/routes/(public)/v/[token]/cant/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/cant/+page.svelte` |
| Back link and header | More sheets (`/v/[token]/more`) (`src/routes/(public)/v/[token]/more/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/more/+page.svelte` |

Count: 41 instances across 36 different builds.

### tell the person something needs attention (notice)

| Piece | Page | How it is built |
|---|---|---|
| Workbook status line (`.status`) | `/(app)/*` (`src/routes/(app)/+layout.svelte`) | Inline markup in `src/routes/(app)/+layout.svelte` |
| Action flash toast (`.toast`) | `/(app)/*` (`src/routes/(app)/+layout.svelte`) | Inline markup in `src/routes/(app)/+layout.svelte` |
| Saving and loading banner (`.waiting`) | `/(public)/*` (`src/routes/(public)/+layout.svelte`) | Inline markup in `src/routes/(public)/+layout.svelte` |
| Not-added notice | Not added yet (`/sign-in/not-added`) (`src/routes/sign-in/not-added/+page.svelte`) | Inline markup in `src/routes/sign-in/not-added/+page.svelte` |
| Workbook read error notice (`.attention`) | Group home (`/home`) (`src/routes/home/+page.svelte`) | Inline markup in `src/routes/home/+page.svelte` |
| Moved-mode notice | Connect workbook (`/home/connect`) (`src/routes/home/connect/+page.svelte`) | Inline markup in `src/routes/home/connect/+page.svelte` |
| Workbook status and error notice | Connect workbook (`/home/connect`) (`src/routes/home/connect/+page.svelte`) | Inline markup in `src/routes/home/connect/+page.svelte` |
| Not-connected notice | Rows to fix (`/home/problems`) (`src/routes/home/problems/+page.svelte`) | Inline markup in `src/routes/home/problems/+page.svelte` |
| Needs you card | Schedule (`/schedule`) (`src/routes/(app)/schedule/+page.svelte`) | Shared component (`src/lib/components/NeedsCard.svelte`) |
| Error alert (`.attention`) | Put someone somewhere (`/book`) (`src/routes/(app)/book/+page.svelte`) | Inline markup in `src/routes/(app)/book/+page.svelte` |
| Error alert (`.attention`) | Bring in a list (`/import`) (`src/routes/(app)/import/+page.svelte`) | Inline markup in `src/routes/(app)/import/+page.svelte` |
| Error alert (`.attention`) | Add a person (`/people/new`) (`src/routes/(app)/people/new/+page.svelte`) | Inline markup in `src/routes/(app)/people/new/+page.svelte` |
| Error alert and mirror-mode note | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Error alert (`.attention`) | Add a place (`/places/new`) (`src/routes/(app)/places/new/+page.svelte`) | Inline markup in `src/routes/(app)/places/new/+page.svelte` |
| Error alert (`.attention`) | Place detail (`/places/[key]`) (`src/routes/(app)/places/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/places/[key]/+page.svelte` |
| All sent empty state | Message step queue (`/messages/[step=step]`) (`src/routes/(app)/messages/[step=step]/+page.svelte`) | Inline markup with `Button` (`src/lib/components/Button.svelte`) |
| Error alert (`.attention`) | Email the week (`/week/email`) (`src/routes/(app)/week/email/+page.svelte`) | Inline markup in `src/routes/(app)/week/email/+page.svelte` |
| Petition-off and error alerts | Petition progress (`/petition`) (`src/routes/(app)/petition/+page.svelte`) | Inline markup in `src/routes/(app)/petition/+page.svelte` |
| Needs you card | Who has sheets (`/petition/sheets`) (`src/routes/(app)/petition/sheets/+page.svelte`) | Shared component (`src/lib/components/NeedsCard.svelte`) |
| Petition-off or empty-runners notice | Runners (`/petition/runners`) (`src/routes/(app)/petition/runners/+page.svelte`) | Inline markup with `Button` (`src/lib/components/Button.svelte`) |
| Error alert (`.attention`) | Log a handoff (`/petition/handoff`) (`src/routes/(app)/petition/handoff/+page.svelte`) | Inline markup in `src/routes/(app)/petition/handoff/+page.svelte` |
| Pending review screen (`screen === 'pending'`) | Sign-up finder (`/join/[slug]`) (`src/routes/(public)/join/[slug]/+page.svelte`) | Inline markup in `src/routes/(public)/join/[slug]/+page.svelte` |
| Not found screen (`screen === 'notfound'`) | Sign-up finder (`/join/[slug]`) (`src/routes/(public)/join/[slug]/+page.svelte`) | Inline markup in `src/routes/(public)/join/[slug]/+page.svelte` |
| Confirmation greeting and notices (`done !== null`) | New volunteer sign-up form (`/join/[slug]/new`) (`src/routes/(public)/join/[slug]/new/+page.svelte`) | Inline markup in `src/routes/(public)/join/[slug]/new/+page.svelte` |
| Error alert (`done === null`) | New volunteer sign-up form (`/join/[slug]/new`) (`src/routes/(public)/join/[slug]/new/+page.svelte`) | Inline markup in `src/routes/(public)/join/[slug]/new/+page.svelte` |
| Runner runs called off card (`runs`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` |
| Status and dropped-booking notices (`cal`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` |
| After-shift follow-up band (`.fu-band`, `cal`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` |
| Swapping banner (`.swap`, `cal`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` |
| Same-day tight timing notice | More sheets (`/v/[token]/more`) (`src/routes/(public)/v/[token]/more/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/more/+page.svelte` |
| Locked report notice (`step === 'locked'`) | After-shift report (`/v/[token]/report`) (`src/routes/(public)/v/[token]/report/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/report/+page.svelte` |

Count: 31 instances across 30 different builds.

### offer one action

| Piece | Page | How it is built |
|---|---|---|
| Signed-in footer (`.foot`) | `/(app)/*` (`src/routes/(app)/+layout.svelte`) | Inline markup in `src/routes/(app)/+layout.svelte` |
| Sign-in action | Landing page (`/`) (`src/routes/+page.svelte`) | Shared component (`src/lib/components/Button.svelte`) |
| Sign out button | Operator admin (`/admin`) (`src/routes/admin/+page.svelte`) | Inline markup in `src/routes/admin/+page.svelte` |
| Sign out button | Group home (`/home`) (`src/routes/home/+page.svelte`) | Inline markup in `src/routes/home/+page.svelte` |
| Check workbook now form | Connect workbook (`/home/connect`) (`src/routes/home/connect/+page.svelte`) | Inline markup in `src/routes/home/connect/+page.svelte` |
| Stop reading confirmation or link | Connect workbook (`/home/connect`) (`src/routes/home/connect/+page.svelte`) | Inline markup in `src/routes/home/connect/+page.svelte` |
| Schedule lead and primary actions | Schedule (`/schedule`) (`src/routes/(app)/schedule/+page.svelte`) | Inline markup and `Button` (`src/lib/components/Button.svelte`) |
| Leave spot open fold | Refill a spot (`/refill`) (`src/routes/(app)/refill/+page.svelte`) | Inline markup in `src/routes/(app)/refill/+page.svelte` |
| Download spreadsheet button | Export spreadsheet (`/export`) (`src/routes/(app)/export/+page.svelte`) | Shared component (`src/lib/components/Button.svelte`) |
| Page head and primary tools | People (`/people`) (`src/routes/(app)/people/+page.svelte`) | Inline markup and `Button` (`src/lib/components/Button.svelte`) |
| Archive person form | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| What happened outcome card | Call a new volunteer (`/people/[key]/call`) (`src/routes/(app)/people/[key]/call/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/call/+page.svelte` |
| Page head and Add place tool | Places (`/places`) (`src/routes/(app)/places/+page.svelte`) | Inline markup and `Button` (`src/lib/components/Button.svelte`) |
| Remove place form | Place detail (`/places/[key]`) (`src/routes/(app)/places/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/places/[key]/+page.svelte` |
| Priority action and planner note | This week's plan (`/week`) (`src/routes/(app)/week/+page.svelte`) | Inline markup with `Button` (`src/lib/components/Button.svelte`) |
| Sheet summary, error, and log handoff button | Who has sheets (`/petition/sheets`) (`src/routes/(app)/petition/sheets/+page.svelte`) | Inline markup and `Button` (`src/lib/components/Button.svelte`) |
| Step 1 Read workbook card | Move over (`/settings/move`) (`src/routes/(app)/settings/move/+page.svelte`) | Inline markup in `src/routes/(app)/settings/move/+page.svelte` |
| Fallback sign-up button (`!spots.length`) | New volunteer sign-up form (`/join/[slug]/new`) (`src/routes/(public)/join/[slug]/new/+page.svelte`) | Shared component (`src/lib/components/Button.svelte`) |
| Cancel confirmation view | Can't make it (`/v/[token]/cant`) (`src/routes/(public)/v/[token]/cant/+page.svelte`) | Inline markup with `Button` (`src/lib/components/Button.svelte`) |
| Sheets choice buttons form | Booked shift petition sheets (`/v/[token]/sheets`) (`src/routes/(public)/v/[token]/sheets/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/sheets/+page.svelte` |

Count: 20 instances across 18 different builds.

### filter or switch views

| Piece | Page | How it is built |
|---|---|---|
| Date stepper | Schedule (`/schedule`) (`src/routes/(app)/schedule/+page.svelte`) | Shared component (`src/lib/components/Stepper.svelte`) |
| Zoom switch bank | Schedule (`/schedule`) (`src/routes/(app)/schedule/+page.svelte`) | Shared component (`src/lib/components/SwitchBank.svelte`) |
| View filter bank | People (`/people`) (`src/routes/(app)/people/+page.svelte`) | Shared component (`src/lib/components/SwitchBank.svelte`) |
| Group filter bank | People (`/people`) (`src/routes/(app)/people/+page.svelte`) | Shared component (`src/lib/components/SwitchBank.svelte`) |
| View filter bank | Who to call (`/people/call`) (`src/routes/(app)/people/call/+page.svelte`) | Shared component (`src/lib/components/SwitchBank.svelte`) |
| Kind filter bank | Places (`/places`) (`src/routes/(app)/places/+page.svelte`) | Shared component (`src/lib/components/SwitchBank.svelte`) |
| Week stepper | This week's plan (`/week`) (`src/routes/(app)/week/+page.svelte`) | Shared component (`src/lib/components/Stepper.svelte`) |
| Week stepper | Email the week (`/week/email`) (`src/routes/(app)/week/email/+page.svelte`) | Shared component (`src/lib/components/Stepper.svelte`) |
| Petition tab switch bank | Petition progress (`/petition`) (`src/routes/(app)/petition/+page.svelte`) | Shared component (`src/lib/components/SwitchBank.svelte`) |
| Petition tab switch bank | Who has sheets (`/petition/sheets`) (`src/routes/(app)/petition/sheets/+page.svelte`) | Shared component (`src/lib/components/SwitchBank.svelte`) |
| Holder filter bank and search | Who has sheets (`/petition/sheets`) (`src/routes/(app)/petition/sheets/+page.svelte`) | Shared component (`src/lib/components/SwitchBank.svelte`) + inline `<form>` |
| Petition tab switch bank | Runners (`/petition/runners`) (`src/routes/(app)/petition/runners/+page.svelte`) | Shared component (`src/lib/components/SwitchBank.svelte`) |
| Petition tab switch bank | Every stack, by stage (`/petition/stages`) (`src/routes/(app)/petition/stages/+page.svelte`) | Shared component (`src/lib/components/SwitchBank.svelte`) |
| Highlights/Board switch link | Pipeline (`/pipeline`) (`src/routes/(app)/pipeline/+page.svelte`) | Inline markup in `src/routes/(app)/pipeline/+page.svelte` |
| Scope switch bank | Pipeline (`/pipeline`) (`src/routes/(app)/pipeline/+page.svelte`) | Inline markup in `src/routes/(app)/pipeline/+page.svelte` |
| Runner filter bar (`.bwho`) | Pipeline (`/pipeline`) (`src/routes/(app)/pipeline/+page.svelte`) | Inline markup in `src/routes/(app)/pipeline/+page.svelte` |
| Runner calendar switch (`calSwitch`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Snippet (`calSwitch`) in `src/routes/(public)/v/[token]/+page.svelte` |
| Open spots filters (`#open-spots`, `cal`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Shared component (`src/lib/components/SwitchBank.svelte`) |

Count: 18 instances across 6 different builds.

### explain or teach (help text, legend)

| Piece | Page | How it is built |
|---|---|---|
| App intro | Landing page (`/`) (`src/routes/+page.svelte`) | Inline markup in `src/routes/+page.svelte` |
| Privacy policy sections | Privacy policy (`/privacy`) (`src/routes/privacy/+page.svelte`) | Inline markup in `src/routes/privacy/+page.svelte` |
| Terms sections | Terms of use (`/terms`) (`src/routes/terms/+page.svelte`) | Inline markup in `src/routes/terms/+page.svelte` |
| Availability and priority legend | Open spots, 14 days (`/schedule/open`) (`src/routes/(app)/schedule/open/+page.svelte`) | Inline markup in `src/routes/(app)/schedule/open/+page.svelte` |
| Page intro | Updates (`/updates`) (`src/routes/(app)/updates/+page.svelte`) | Inline markup in `src/routes/(app)/updates/+page.svelte` |
| Export summary and privacy warning | Export spreadsheet (`/export`) (`src/routes/(app)/export/+page.svelte`) | Inline markup in `src/routes/(app)/export/+page.svelte` |
| Mirror-mode edit note | People (`/people`) (`src/routes/(app)/people/+page.svelte`) | Inline markup in `src/routes/(app)/people/+page.svelte` |
| Call list legend | Who to call (`/people/call`) (`src/routes/(app)/people/call/+page.svelte`) | Inline markup in `src/routes/(app)/people/call/+page.svelte` |
| Mirror-mode call logging note | Who to call (`/people/call`) (`src/routes/(app)/people/call/+page.svelte`) | Inline markup in `src/routes/(app)/people/call/+page.svelte` |
| A way to start card | Call a new volunteer (`/people/[key]/call`) (`src/routes/(app)/people/[key]/call/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/call/+page.svelte` |
| Marks legend and mirror note | Places (`/places`) (`src/routes/(app)/places/+page.svelte`) | Inline markup in `src/routes/(app)/places/+page.svelte` |
| Stage board intro and mirror note | Every stack, by stage (`/petition/stages`) (`src/routes/(app)/petition/stages/+page.svelte`) | Inline markup in `src/routes/(app)/petition/stages/+page.svelte` |
| Settings intro and error alert | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Inline markup in `src/routes/(app)/settings/+page.svelte` |
| Move-over explanation and error alert | Move over (`/settings/move`) (`src/routes/(app)/settings/move/+page.svelte`) | Inline markup in `src/routes/(app)/settings/move/+page.svelte` |
| What happens next guide (`done !== null`) | New volunteer sign-up form (`/join/[slug]/new`) (`src/routes/(public)/join/[slug]/new/+page.svelte`) | Inline markup in `src/routes/(public)/join/[slug]/new/+page.svelte` |
| Step 4 Thanks and place suggestion (`step === 'thanks'`) | After-shift report (`/v/[token]/report`) (`src/routes/(public)/v/[token]/report/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/report/+page.svelte` |
| Page intro and error alert | Booked shift petition sheets (`/v/[token]/sheets`) (`src/routes/(public)/v/[token]/sheets/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/sheets/+page.svelte` |

Count: 17 instances across 17 different builds.

### show one record (one person, one shift, one place)

| Piece | Page | How it is built |
|---|---|---|
| Group sync summary | Group home (`/home`) (`src/routes/home/+page.svelte`) | Inline markup in `src/routes/home/+page.svelte` |
| 1-day place shift cards | Schedule (`/schedule`) (`src/routes/(app)/schedule/+page.svelte`) | Shared component (`src/lib/components/DayRow.svelte`) |
| Selected person summary card | Put someone somewhere (`/book`) (`src/routes/(app)/book/+page.svelte`) | Inline markup in `src/routes/(app)/book/+page.svelte` |
| Selected place summary card | Put someone somewhere (`/book`) (`src/routes/(app)/book/+page.svelte`) | Inline markup in `src/routes/(app)/book/+page.svelte` |
| Shift header and booked people | Refill a spot (`/refill`) (`src/routes/(app)/refill/+page.svelte`) | Inline markup with `SheetTag` (`src/lib/components/SheetTag.svelte`) |
| Shift header and total | After a shift (`/after`) (`src/routes/(app)/after/+page.svelte`) | Inline markup in `src/routes/(app)/after/+page.svelte` |
| Person header and primary actions | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Everything else on file card (`.file`) | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Original workbook row fold | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Place header and confirm toggle | Place detail (`/places/[key]`) (`src/routes/(app)/places/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/places/[key]/+page.svelte` |
| Back link and context line | Set collector or collection time (`/petition/collector`) (`src/routes/(app)/petition/collector/+page.svelte`) | Inline markup in `src/routes/(app)/petition/collector/+page.svelte` |
| Back link and context line | Assign sheet giver (`/petition/giver`) (`src/routes/(app)/petition/giver/+page.svelte`) | Inline markup in `src/routes/(app)/petition/giver/+page.svelte` |
| Highlights view | Pipeline (`/pipeline`) (`src/routes/(app)/pipeline/+page.svelte`) | Shared component (`src/lib/components/Highlights.svelte`) |
| Open stop status line (`.stopnow-l`) | Pipeline (`/pipeline`) (`src/routes/(app)/pipeline/+page.svelte`) | Inline markup in `src/routes/(app)/pipeline/+page.svelte` |
| Booking done screen (`screen === 'done'`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Inline markup in `src/routes/(public)/v/[token]/+page.svelte` |
| Your sheets incoming card (`#your-sheets`, `cal`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Inline markup with `SheetBadge` (`src/lib/components/SheetBadge.svelte`) |

Count: 16 instances across 16 different builds.

### show a count or a measure

| Piece | Page | How it is built |
|---|---|---|
| Rows to fix count link | Group home (`/home`) (`src/routes/home/+page.svelte`) | Inline markup in `src/routes/home/+page.svelte` |
| Tab counts table | Connect workbook (`/home/connect`) (`src/routes/home/connect/+page.svelte`) | Inline markup in `src/routes/home/connect/+page.svelte` |
| Email templates status line | Connect workbook (`/home/connect`) (`src/routes/home/connect/+page.svelte`) | Inline markup in `src/routes/home/connect/+page.svelte` |
| Today urgency board | Schedule (`/schedule`) (`src/routes/(app)/schedule/+page.svelte`) | Shared component (`src/lib/components/TodayBoard.svelte`) |
| Open spots count summary | Open spots, 14 days (`/schedule/open`) (`src/routes/(app)/schedule/open/+page.svelte`) | Inline markup in `src/routes/(app)/schedule/open/+page.svelte` |
| Fitting and missing-phone summary | Who to call (`/people/call`) (`src/routes/(app)/people/call/+page.svelte`) | Inline markup in `src/routes/(app)/people/call/+page.svelte` |
| Tier proportional bar (`nav.strip`) | Who to call (`/people/call`) (`src/routes/(app)/people/call/+page.svelte`) | Inline markup in `src/routes/(app)/people/call/+page.svelte` |
| Step progress and skip banner | Message step queue (`/messages/[step=step]`) (`src/routes/(app)/messages/[step=step]/+page.svelte`) | Inline markup in `src/routes/(app)/messages/[step=step]/+page.svelte` |
| Where you stand summary card | Petition progress (`/petition`) (`src/routes/(app)/petition/+page.svelte`) | Inline markup in `src/routes/(app)/petition/+page.svelte` |
| How many count card | Petition progress (`/petition`) (`src/routes/(app)/petition/+page.svelte`) | Inline markup in `src/routes/(app)/petition/+page.svelte` |
| Other numbers fact bar | Petition progress (`/petition`) (`src/routes/(app)/petition/+page.svelte`) | Shared component (`src/lib/components/petition/FactBar.svelte`) |
| Stage proportional bar (`nav.strip`) | Every stack, by stage (`/petition/stages`) (`src/routes/(app)/petition/stages/+page.svelte`) | Inline markup in `src/routes/(app)/petition/stages/+page.svelte` |
| Back link and count conflict summary | Resolve sheet count (`/petition/count`) (`src/routes/(app)/petition/count/+page.svelte`) | Inline markup in `src/routes/(app)/petition/count/+page.svelte` |
| Step 2 Check counts table | Move over (`/settings/move`) (`src/routes/(app)/settings/move/+page.svelte`) | Inline markup in `src/routes/(app)/settings/move/+page.svelte` |

Count: 14 instances across 14 different builds.

### present a screen inside an overlay or shell

| Piece | Page | How it is built |
|---|---|---|
| Root asset and style loader | `/*` (`src/routes/+layout.svelte`) | Inline markup and imports in `src/routes/+layout.svelte` |
| Job dialog overlay | `/(app)/*` (`src/routes/(app)/+layout.svelte`) | Shared component (`src/lib/components/JobDialog.svelte`) |
| Public header bar (`.bar`) | `/(public)/*` (`src/routes/(public)/+layout.svelte`) | Inline markup in `src/routes/(public)/+layout.svelte` |
| Q1 Pages preview | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Shared component (`src/lib/components/SettingsPreview.svelte`) |
| Q2 Sign-in preview | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Shared component (`src/lib/components/SettingsPreview.svelte`) |
| Q3 Mode preview | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Shared component (`src/lib/components/SettingsPreview.svelte`) |
| Q4 Links preview | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Shared component (`src/lib/components/SettingsPreview.svelte`) |
| Q5 Reach preview | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Shared component (`src/lib/components/SettingsPreview.svelte`) |
| Q6 Time zone preview | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Shared component (`src/lib/components/SettingsPreview.svelte`) |
| Q7 Goal preview | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Shared component (`src/lib/components/SettingsPreview.svelte`) |
| Q8 Sheets preview | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Shared component (`src/lib/components/SettingsPreview.svelte`) |

Count: 11 instances across 4 different builds.

### reach someone (contact)

| Piece | Page | How it is built |
|---|---|---|
| Campaign contact footer | `/(public)/*` (`src/routes/(public)/+layout.svelte`) | Shared component (`src/lib/components/ContactFooter.svelte`) |
| Phone number and Call/Text card | Call a new volunteer (`/people/[key]/call`) (`src/routes/(app)/people/[key]/call/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/call/+page.svelte` |
| Turned-off link screen | Old runner link (`/r/[token]`) (`src/routes/(public)/r/[token]/+page.svelte`) | Shared component (`src/lib/components/TurnedOff.svelte`) |
| Turned-off link screen | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Shared component (`src/lib/components/TurnedOff.svelte`) |
| Turned-off link screen | Can't make it (`/v/[token]/cant`) (`src/routes/(public)/v/[token]/cant/+page.svelte`) | Shared component (`src/lib/components/TurnedOff.svelte`) |
| Turned-off link screen | More sheets (`/v/[token]/more`) (`src/routes/(public)/v/[token]/more/+page.svelte`) | Shared component (`src/lib/components/TurnedOff.svelte`) |
| Turned-off link screen | After-shift report (`/v/[token]/report`) (`src/routes/(public)/v/[token]/report/+page.svelte`) | Shared component (`src/lib/components/TurnedOff.svelte`) |
| Turned-off link screen | Booked shift petition sheets (`/v/[token]/sheets`) (`src/routes/(public)/v/[token]/sheets/+page.svelte`) | Shared component (`src/lib/components/TurnedOff.svelte`) |
| Last-hour contact card | Booked shift petition sheets (`/v/[token]/sheets`) (`src/routes/(public)/v/[token]/sheets/+page.svelte`) | Shared component (`src/lib/components/CallDennis.svelte`) inside inline `.call-card` |

Count: 9 instances across 4 different builds.

### prepare a message to send outside the app

| Piece | Page | How it is built |
|---|---|---|
| If you text instead fold | Call a new volunteer (`/people/[key]/call`) (`src/routes/(app)/people/[key]/call/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/call/+page.svelte` |
| Single-email card view | Messages (`/messages`) (`src/routes/(app)/messages/+page.svelte`) | Shared component (`src/lib/components/MessageCard.svelte`) + `Button` |
| Current email card (`.one`) | Message step queue (`/messages/[step=step]`) (`src/routes/(app)/messages/[step=step]/+page.svelte`) | Inline markup with `Button` and `CopyButton` (`src/lib/components/CopyButton.svelte`) |
| Link message card | Send scheduling link (`/messages/link`) (`src/routes/(app)/messages/link/+page.svelte`) | Shared component (`src/lib/components/MessageCard.svelte`) |
| Weekly email preview card | Email the week (`/week/email`) (`src/routes/(app)/week/email/+page.svelte`) | Shared component (`src/lib/components/MessageCard.svelte`) |
| Runner message stage (`stage === 'words'`) | Plan a delivery or pickup (`/petition/plan`) (`src/routes/(app)/petition/plan/+page.svelte`) | Shared component (`src/lib/components/MessageCard.svelte`) |

Count: 6 instances across 3 different builds.

### show a trend or a comparison (chart)

| Piece | Page | How it is built |
|---|---|---|
| This week figures and goal chart | Petition progress (`/petition`) (`src/routes/(app)/petition/+page.svelte`) | Inline markup + `WeekGoalBars` (`src/lib/components/petition/WeekGoalBars.svelte`) |
| Goal gauge card | Petition progress (`/petition`) (`src/routes/(app)/petition/+page.svelte`) | Shared component (`src/lib/components/petition/Gauge.svelte`) |
| Pace over time card | Petition progress (`/petition`) (`src/routes/(app)/petition/+page.svelte`) | Shared component (`src/lib/components/petition/PaceChart.svelte`) + inline `<details>` table |
| Top places bar chart | Petition progress (`/petition`) (`src/routes/(app)/petition/+page.svelte`) | Shared component (`src/lib/components/petition/PlaceBars.svelte`) |
| Next 7 days forecast chart | Petition progress (`/petition`) (`src/routes/(app)/petition/+page.svelte`) | Shared component (`src/lib/components/petition/WeekBars.svelte`) + `Button` |

Count: 5 instances across 5 different builds.

### show time (calendar, day, week)

| Piece | Page | How it is built |
|---|---|---|
| 7-day week grid (`.week`) | Schedule (`/schedule`) (`src/routes/(app)/schedule/+page.svelte`) | Inline markup in `src/routes/(app)/schedule/+page.svelte` |
| 28-day month calendar | Schedule (`/schedule`) (`src/routes/(app)/schedule/+page.svelte`) | Shared component (`src/lib/components/MonthGrid.svelte`) |
| 14-day place-by-day grid | Open spots, 14 days (`/schedule/open`) (`src/routes/(app)/schedule/open/+page.svelte`) | Inline markup in `src/routes/(app)/schedule/open/+page.svelte` |
| Runner sheet runs calendar and day view (`runs`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Shared components (`src/lib/components/ShiftCalendar.svelte`, `src/lib/components/DaySheet.svelte`) + `runDay` snippet |
| Open spots calendar, tray, and day shift list (`#open-spots`, `cal`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Shared components (`src/lib/components/ShiftCalendar.svelte`, `src/lib/components/PickTray.svelte`, `src/lib/components/DaySheet.svelte`, `src/lib/components/PriorityStar.svelte`, `src/lib/components/PriorityLegend.svelte`, `src/lib/components/CallDennis.svelte`) + `dayPanel` and `priFilter` snippets |

Count: 5 instances across 5 different builds.

### hand text out to copy

| Piece | Page | How it is built |
|---|---|---|
| Step 1 share-address card | Connect workbook (`/home/connect`) (`src/routes/home/connect/+page.svelte`) | Inline markup in `src/routes/home/connect/+page.svelte` |
| Scheduling link card | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Inline markup in `src/routes/(app)/people/[key]/+page.svelte` |
| Tomorrow schedule copy block | Tomorrow as a text (`/messages/tomorrow`) (`src/routes/(app)/messages/tomorrow/+page.svelte`) | Shared component (`src/lib/components/CopyBlock.svelte`) |
| Q4 Shareable volunteer links | Settings (`/settings`) (`src/routes/(app)/settings/+page.svelte`) | Shared component (`src/lib/components/CopyBlock.svelte`) + off notice |

Count: 4 instances across 3 different builds.

### show progress through steps

| Piece | Page | How it is built |
|---|---|---|
| Pipeline position bar | Person detail (`/people/[key]`) (`src/routes/(app)/people/[key]/+page.svelte`) | Shared components (`src/lib/components/StopStrip.svelte`, `src/lib/components/StopDisc.svelte`) |
| Station track (`.track`) | Pipeline (`/pipeline`) (`src/routes/(app)/pipeline/+page.svelte`) | Inline markup with `StopDisc` (`src/lib/components/StopDisc.svelte`), `SheetBadge` (`src/lib/components/SheetBadge.svelte`), `face` snippet, `rowKey` snippet |
| Booking step progress bar (`stepBar`) | Volunteer Scheduling Page (`/v/[token]`) (`src/routes/(public)/v/[token]/+page.svelte`) | Snippet (`stepBar`) in `src/routes/(public)/v/[token]/+page.svelte` |
| Report step progress bar | After-shift report (`/v/[token]/report`) (`src/routes/(public)/v/[token]/report/+page.svelte`) | Snippet (`stepBar`) in `src/routes/(public)/v/[token]/report/+page.svelte` |

Count: 4 instances across 4 different builds.

## Part 3. The redundancy ledger

Every job in Part 2 is built more than one way. The table below lists them, most instances first.

| Job | Different builds | What differs | What is the same |
|---|---|---|---|
| ask a question or collect input (form) (58 instances, 56 builds) | Shared components (`OpenSpots`, `PlaceForm`, `SheetsForm`, `ReportForm`, `SheetsQuestions`, `BuddyQuestion`, `SheetsStep`, `RunnerPicker`, `RecommendPop`, `SpotPicker`) and inline forms across `src/routes/admin/+page.svelte`, `src/routes/home/connect/+page.svelte`, `src/routes/(app)/book/+page.svelte`, `src/routes/(app)/after/+page.svelte`, `src/routes/(app)/import/+page.svelte`, `src/routes/(app)/people/+page.svelte`, `src/routes/(app)/people/new/+page.svelte`, `src/routes/(app)/people/[key]/+page.svelte`, `src/routes/(app)/places/+page.svelte`, `src/routes/(app)/places/[key]/+page.svelte`, `src/routes/(app)/week/email/+page.svelte`, `src/routes/(app)/week/priorities/+page.svelte`, `src/routes/(app)/petition/+page.svelte`, `src/routes/(app)/petition/handoff/+page.svelte`, `src/routes/(app)/petition/collector/+page.svelte`, `src/routes/(app)/petition/giver/+page.svelte`, `src/routes/(app)/petition/count/+page.svelte`, `src/routes/(app)/settings/+page.svelte`, `src/routes/(app)/settings/move/+page.svelte`, `src/routes/(public)/join/[slug]/+page.svelte`, `src/routes/(public)/join/[slug]/new/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte`, `src/routes/(public)/v/[token]/cant/+page.svelte`, `src/routes/(public)/v/[token]/report/+page.svelte` | Field layout (`.field`, `.fields`, `.q`, `.rq`, `.card`), validation timing (POST vs GET wizard vs `:has()` conditional reveal), error placement (page-top `.attention` vs inline `.err`), button variants, and domain fields | Server-rendered HTML `<form>` submissions that work without JavaScript, using `materials.css` input/fieldset/choice styles |
| list records (41 instances, 36 builds) | Shared components (`MessageFolds`, `StepRow`, `BoardCard`), page snippets (`person` on `people` and `refill`, `entries` on `/petition/sheets`, `runItem`/`askedItem` on `/v/[token]`), and inline lists across `src/routes/home/problems/+page.svelte`, `src/routes/(app)/updates/+page.svelte`, `src/routes/(app)/book/+page.svelte`, `src/routes/(app)/people/[key]/+page.svelte`, `src/routes/(app)/places/+page.svelte`, `src/routes/(app)/places/[key]/+page.svelte`, `src/routes/(app)/week/+page.svelte`, `src/routes/(app)/petition/sheets/+page.svelte`, `src/routes/(app)/petition/runners/+page.svelte`, `src/routes/(app)/petition/stages/+page.svelte`, `src/routes/(app)/pipeline/+page.svelte`, `src/routes/(public)/join/[slug]/new/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` | Row markup (`.rows`, `.lines`, `.list`, `.shifts`, `.shift-rows`, `.peek`, `.bdone`), column grids, status tags (`SheetTag`, `SheetBadge`, `.pill`, `.tag`), and inline action placement (`Menu` vs flat buttons) | Paper-backed `<ul>` lists with hairline dividers (`--rule`), linking volunteer names to `/people/[key]` when shown |
| move the person somewhere (navigation) (41 instances, 36 builds) | Shared components (`NextStop`, `Button`), `(app)/+layout.svelte` top `.bar`, `src/routes/(app)/messages/+page.svelte` `.step-keys` and footer links, `src/routes/(app)/settings/+page.svelte` `.jump` links, `src/routes/(app)/pipeline/+page.svelte` `.nextstop`, and inline `<a class="back">` links across 25+ pages | Visual weight (flat text link `.back`, raised `.step-key` metal tile, `.jump` chip, `Button`, `.nextstop` card), placement (top of page vs bottom of flow), and return-target handling (`data.from` vs fixed route) | Plain `<a>` navigation that preserves browser history without JavaScript |
| tell the person something needs attention (notice) (31 instances, 30 builds) | Shared component (`NeedsCard`), `(app)/+layout.svelte` `.status` and `.toast`, `(public)/+layout.svelte` `.waiting`, `src/routes/(public)/v/[token]/+page.svelte` `.fu-band`, `.swap`, `.dropped`, `.notice`, `.notice-sheets`, `runs.off` card, `src/routes/(public)/join/[slug]/+page.svelte` pending/notfound screens, and inline `.attention` / `.err` banners across 20+ pages | Tone and border style (limonite `.attention`/`.needs`/`.fu-band`, dark `.toast`, azurite `.swap`/`.notice-sheets`, malachite `.notice`, cinnabar `.err`), dismissibility, and presence of an action key | Prominent status or alert copy (`role="status"` or `role="alert"`) calling out an error, change, or overdue item |
| offer one action (20 instances, 18 builds) | Shared `Button` standalone (`src/routes/+page.svelte`, `src/routes/(app)/export/+page.svelte`, `src/routes/(public)/join/[slug]/new/+page.svelte`), `(app)/+layout.svelte` `.foot` sign-out, `src/routes/admin/+page.svelte` sign-out, `src/routes/home/+page.svelte` sign-out, `src/routes/home/connect/+page.svelte` check/stop forms, `src/routes/(app)/refill/+page.svelte` leave-open fold, `src/routes/(app)/people/+page.svelte` head tools, `src/routes/(app)/people/[key]/+page.svelte` archive form, `src/routes/(app)/people/[key]/call/+page.svelte` outcomes, `src/routes/(app)/places/+page.svelte` head tool, `src/routes/(app)/places/[key]/+page.svelte` remove form, `src/routes/(app)/week/+page.svelte` priority button, `src/routes/(app)/petition/sheets/+page.svelte` log handoff button, `src/routes/(app)/settings/move/+page.svelte` read card, `src/routes/(public)/v/[token]/cant/+page.svelte` cancel confirm, `src/routes/(public)/v/[token]/sheets/+page.svelte` big choice form | Weight (`primary`, `action`, `row`, `big`), confirmation pattern (inline two-step `?stop=1` vs immediate POST vs `<details>` fold), and whether it is a link or POST form | Single clear button (`Button` or `.key`) triggering one explicit action |
| explain or teach (help text, legend) (17 instances, 17 builds) | Inline prose and lists on `src/routes/+page.svelte`, `src/routes/privacy/+page.svelte`, `src/routes/terms/+page.svelte`, `src/routes/(app)/schedule/open/+page.svelte`, `src/routes/(app)/updates/+page.svelte`, `src/routes/(app)/export/+page.svelte`, `src/routes/(app)/people/+page.svelte`, `src/routes/(app)/people/call/+page.svelte`, `src/routes/(app)/people/[key]/call/+page.svelte`, `src/routes/(app)/places/+page.svelte`, `src/routes/(app)/petition/stages/+page.svelte`, `src/routes/(app)/settings/+page.svelte`, `src/routes/(app)/settings/move/+page.svelte`, `src/routes/(public)/join/[slug]/new/+page.svelte`, `src/routes/(public)/v/[token]/report/+page.svelte`, `src/routes/(public)/v/[token]/sheets/+page.svelte` (plus `PriorityLegend.svelte` inside `OpenSpots` and `/v/[token]`) | Formatting (full policy headings/lists vs `.legend` key chips vs `.quiet` helper paragraphs vs `.steps` numbered list) | Non-interactive prose or visual key explaining rules, symbols, or next steps |
| show one record (one person, one shift, one place) (16 instances, 16 builds) | Shared components (`DayRow`, `Highlights`), inline summary cards on `src/routes/home/+page.svelte`, `src/routes/(app)/book/+page.svelte`, `src/routes/(app)/refill/+page.svelte`, `src/routes/(app)/after/+page.svelte`, `src/routes/(app)/people/[key]/+page.svelte` (header, `.file`, raw row fold), `src/routes/(app)/places/[key]/+page.svelte`, `src/routes/(app)/petition/collector/+page.svelte`, `src/routes/(app)/petition/giver/+page.svelte`, `src/routes/(app)/pipeline/+page.svelte` (`.stopnow-l`), `src/routes/(public)/v/[token]/+page.svelte` (`done` and `#your-sheets`) | Card density and layout (`.head` header, `<dl class="file">`, `.paper` card with `.plate`, inline summary sentence, `.shift-rows`) | Presents details of one selected person, shift, place, or stack |
| show a count or a measure (14 instances, 11 builds) | Shared components (`TodayBoard`, `FactBar`), inline tables (`src/routes/home/connect/+page.svelte`, `src/routes/(app)/settings/move/+page.svelte`), inline proportional `nav.strip` (`src/routes/(app)/people/call/+page.svelte`, `src/routes/(app)/petition/stages/+page.svelte`), inline big-number cards (`src/routes/(app)/petition/+page.svelte`), inline summary counts (`src/routes/home/+page.svelte`, `src/routes/home/connect/+page.svelte`, `src/routes/(app)/schedule/open/+page.svelte`, `src/routes/(app)/people/call/+page.svelte`, `src/routes/(app)/messages/[step=step]/+page.svelte`, `src/routes/(app)/petition/count/+page.svelte`) | Visual form (`.today` urgency bands, `<dl class="factbar">`, `nav.strip` proportional bars, `<table>`, `.figure`/`.stat` hero numbers, lead sentences) | Numeric tallies, fractions, or rates derived from campaign data |
| filter or switch views (18 instances, 6 builds) | Shared components (`SwitchBank`, `Stepper`), `src/routes/(app)/pipeline/+page.svelte` highlights switch, scope `.bank`, and `.bwho` runner pills, `src/routes/(public)/v/[token]/+page.svelte` `calSwitch` snippet (plus inline priority checkbox and `OpenSpots` filter banks) | Control type (link-based `SwitchBank` vs submit-button `SwitchBank`, `Stepper` prev/next, `.bwho` pill links, `.calswitch` two-line cards, checkbox GET form) | Sits above a list or board to change the visible subset, date window, or layout mode without mutating data |
| present a screen inside an overlay or shell (11 instances, 4 builds) | Shared components (`SettingsPreview` used 8 times, `JobDialog`, `DaySheet` inside `/v/[token]` time view), root `src/routes/+layout.svelte`, `src/routes/(public)/+layout.svelte` header (plus unused `RecommendPop`) | Container behavior (native `<dialog>` modal in `JobDialog`, bottom-pinned mobile `.day-sheet` in `DaySheet`, sticky `.well` preview card in `SettingsPreview`, top-level page shell) | Wraps another piece of interface or page and supplies framing without owning the inner domain logic |
| reach someone (contact) (9 instances, 4 builds) | Shared components (`TurnedOff` used 6 times, `ContactFooter`, `CallDennis` used on `/v/[token]/sheets` and inside `SheetsStep`/`/v/[token]`), inline number + Call/Text card on `src/routes/(app)/people/[key]/call/+page.svelte` (plus inline links in `/people/[key]` header and `/v/[token]` `runItem`) | Audience and urgency (red missing-contact pills in `Reach`, large urgent card in `CallDennis` and `/people/[key]/call`, muted footer links in `ContactFooter`, full recovery screen in `TurnedOff`) | Renders `tel:`, `sms:`, and/or `mailto:` links for direct communication outside the app |
| prepare a message to send outside the app (6 instances, 3 builds) | Shared component (`MessageCard` used on 4 pages), `src/routes/(app)/messages/[step=step]/+page.svelte` `.one` card, `src/routes/(app)/people/[key]/call/+page.svelte` text fold (plus `StepRow` inside `messages/[step=step]`) | Granularity and controls (reusable `MessageCard` with fold vs single-focus `.one` card with "Sent, next one" and "Skip" vs minimal SMS `<details>` fold) | Shows message body, `Open in Gmail` or `sms:` link, `CopyButton`, and a "Sent" confirmation form |
| show a trend or a comparison (chart) (5 instances, 5 builds) | Five distinct SVG/CSS components in `src/lib/components/petition/`: `Gauge`, `PaceChart`, `PlaceBars`, `WeekBars`, `WeekGoalBars` | Chart geometry (segmented progress bar, dual-projection line chart, horizontal CSS bars, stacked vertical daily/weekly SVG bars) | Read-only petition progress graphics using tokens from `tokens.css` and helpers from `scale.ts` |
| show time (calendar, day, week) (5 instances, 5 builds) | Shared components (`MonthGrid`, `ShiftCalendar` used twice with different `kind` and day panels), inline `.week` grid on `src/routes/(app)/schedule/+page.svelte`, inline 14-day table on `src/routes/(app)/schedule/open/+page.svelte` | Time span and interaction (7-day link cards, 28-day month grid, 14-day place-by-day availability heatmap table, volunteer/runner month circle calendar paired with side panel and `DaySheet`) | Organizes shifts or runs chronologically by calendar day |
| hand text out to copy (4 instances, 3 builds) | Shared component (`CopyBlock` used on 2 pages), inline `<code>` + clipboard `Button` on `src/routes/home/connect/+page.svelte`, inline `<pre class="window copy">` on `src/routes/(app)/people/[key]/+page.svelte` | Whether a JS `CopyButton` is included (`CopyBlock` and `/home/connect` include one, `/people/[key]` relies on `user-select: all`) | Displays a selectable read-only string (URL, email address, or SMS summary) for manual pasting |
| show progress through steps (4 instances, 4 builds) | Shared components (`StopStrip` + `StopDisc`), inline `.track` station bar on `src/routes/(app)/pipeline/+page.svelte`, `stepBar` snippet on `src/routes/(public)/v/[token]/+page.svelte`, `stepBar` snippet on `src/routes/(public)/v/[token]/report/+page.svelte` | Scope and interactivity (read-only bar on `/people/[key]`, interactive station `<details>` track on `pipeline`, numbered pill list on public booking and report wizards) | Shows ordered steps and marks which step is active |

## Part 4. Shared component census

Search commands run from the repo root for counts below:

- Component files: `find src/lib/components -type f | sort` (51 files total: 49 `.svelte` components and 2 `.ts` helper modules).
- Importer and prop counts: Python scan of import statements in `src/routes/**/+page.svelte` (53 files), `src/routes/**/+layout.svelte` (3 files), and `src/lib/components/**/*` (51 files), plus `$props()` destructuring count per component.

| File | Job | Pages importing | Components importing | Props | Domain-specific or generic |
|---|---|---|---|---|---|
| `src/lib/components/BoardCard.svelte` | list records (manage one Pipeline handoff card) | 1 | 1 | 4 | Domain-specific (Petition handoff card kinds, runners, `whenWhere`) |
| `src/lib/components/BuddyQuestion.svelte` | ask a question or collect input (form) | 2 | 1 | 2 | Domain-specific (volunteer buddy Yes/No copy) |
| `src/lib/components/Button.svelte` | offer one action / navigation | 46 (45 pages, 1 layout) | 17 | 13 | Mostly generic (4 weight variants, includes `job` flag) |
| `src/lib/components/CallDennis.svelte` | reach someone (contact) | 2 | 1 | 0 | Domain-specific (reads hardcoded campaign `CONTACT`) |
| `src/lib/components/ContactFooter.svelte` | reach someone (contact) | 1 (layout) | 0 | 0 | Domain-specific (reads hardcoded campaign `CONTACT`) |
| `src/lib/components/CopyBlock.svelte` | hand text out to copy | 2 | 0 | 2 | Generic (`label` and `text`) |
| `src/lib/components/CopyButton.svelte` | hand text out to copy | 1 | 3 | 3 | Generic (`label`, `text`, `variant`) |
| `src/lib/components/DayRow.svelte` | show one record (one place's shifts on one day) | 1 | 0 | 9 | Domain-specific (shifts, statuses, `StopDisc`, `SheetTag`, booking/move menu) |
| `src/lib/components/DaySheet.svelte` | present a screen inside an overlay or shell | 1 | 0 | 3 | Mostly generic (mobile bottom sheet, queries `.cal-col` to scroll) |
| `src/lib/components/Highlights.svelte` | show one record (leadership highlights summary) | 1 | 0 | 9 | Domain-specific (Pipeline highlights, sheets today, runs, `BoardCard`) |
| `src/lib/components/JobDialog.svelte` | present a screen inside an overlay or shell | 1 (layout) | 0 | 1 | Domain-specific (loads `(app)` pages dynamically via `jobLink.ts`) |
| `src/lib/components/Marks.svelte` | show a count or a measure (spot status dots) | 4 | 1 | 4 | Domain-specific (booked, tentative, open counts) |
| `src/lib/components/Menu.svelte` | offer one action (disclosure menu) | 3 | 0 | 2 | Generic (`label` and `children` snippet) |
| `src/lib/components/MessageCard.svelte` | prepare a message to send outside the app | 4 | 0 | 6 | Domain-specific (Gmail/SMS links, Dennis held lines, `/messages?/sent`) |
| `src/lib/components/MessageFolds.svelte` | list records (Sent today and Not sending) | 2 | 0 | 3 | Domain-specific (posts `/messages?/undosent` and `/messages?/bringback`) |
| `src/lib/components/MonthGrid.svelte` | show time (28-day schedule calendar) | 1 | 0 | 2 | Domain-specific (4-week place rows, `Marks`, `/schedule` links) |
| `src/lib/components/NeedMenu.svelte` | offer one action (needs-you row menu) | 1 | 1 | 3 | Domain-specific (`NeedItem` details and `/schedule?/notnow`) |
| `src/lib/components/NeedsCard.svelte` | tell the person something needs attention (notice) | 2 | 0 | 3 | Domain-specific (`NeedItem`, `NeedMenu`, `jobAction`) |
| `src/lib/components/NextStop.svelte` | move the person somewhere (navigation) | 4 | 0 | 4 | Domain-specific (next pipeline stop count and `StopDisc`) |
| `src/lib/components/OpenSpots.svelte` | ask a question or collect input (form) | 1 | 0 | 11 | Domain-specific (open shifts, filters, priority stars, time clashes) |
| `src/lib/components/PickTray.svelte` | show one record / booking tray | 1 | 0 | 4 | Domain-specific (picked shifts, date tiles, sheets step prompt) |
| `src/lib/components/PlaceForm.svelte` | ask a question or collect input (form) | 2 | 0 | 3 | Domain-specific (places, quadrants, wards, weekly days, times, spots) |
| `src/lib/components/PriorityLegend.svelte` | explain or teach (help text, legend) | 1 | 1 | 1 | Domain-specific (prints `PRIORITY_LEGEND` or `PRIORITY_ONLY_LEGEND`) |
| `src/lib/components/PriorityStar.svelte` | tell the person something needs attention (priority badge) | 1 | 1 | 0 | Domain-specific (prints `PRIORITY_BADGE`) |
| `src/lib/components/Reach.svelte` | reach someone (contact) | 3 | 0 | 3 | Domain-specific (`contactFlags` rules and missing-contact pills) |
| `src/lib/components/RecommendPop.svelte` | ask a question or collect input (form) | 0 | 0 | 3 | Domain-specific (runner recommendation modal, unimported in `src/`) |
| `src/lib/components/ReportForm.svelte` | ask a question or collect input (form) | 2 | 0 | 11 | Domain-specific (organizer after-shift signature report) |
| `src/lib/components/RunnerPicker.svelte` | ask a question or collect input (form) | 2 | 0 | 7 | Domain-specific (runners, quadrant mini-map, load words) |
| `src/lib/components/SettingsPreview.svelte` | present a screen inside an overlay or shell | 1 | 0 | 5 | Mostly generic ("What this changes" container with `who` pill and snippets) |
| `src/lib/components/SheetBadge.svelte` | show a count or a measure (paper-stack count badge) | 4 | 0 | 1 | Domain-specific (petition sheet counts and tones) |
| `src/lib/components/SheetTag.svelte` | tell the person something needs attention (sheet status tag) | 5 | 1 | 2 | Domain-specific (petition sheet status tones) |
| `src/lib/components/SheetsForm.svelte` | ask a question or collect input (form) | 2 | 0 | 9 | Domain-specific (organizer sheets answer form) |
| `src/lib/components/SheetsQuestions.svelte` | ask a question or collect input (form) | 3 | 1 | 3 | Domain-specific (sheet count, pickup/dropoff, delivery instructions) |
| `src/lib/components/SheetsStep.svelte` | ask a question or collect input (form) | 1 | 0 | 12 | Domain-specific (booking step 2: buddy, last-hour `CallDennis`, sheets) |
| `src/lib/components/ShiftCalendar.svelte` | show time (month calendar for shifts or runs) | 1 | 0 | 8 | Domain-specific (open shifts or sheet runs, priority stars, booked/picked marks) |
| `src/lib/components/SpotPicker.svelte` | ask a question or collect input (form) | 0 | 0 | 3 | Domain-specific (list/day-strip open-spot picker, imported in tests only) |
| `src/lib/components/StepRow.svelte` | prepare a message to send outside the app | 1 | 0 | 8 | Domain-specific (queued step email row, Bcc fold, sent/dismiss) |
| `src/lib/components/Stepper.svelte` | filter or switch views | 3 | 0 | 5 | Generic (Earlier and Later link pair) |
| `src/lib/components/StopDisc.svelte` | show progress through steps | 5 | 2 | 3 | Domain-specific (numbered pipeline stop disc) |
| `src/lib/components/StopStrip.svelte` | show progress through steps | 1 | 0 | 2 | Mostly generic (segmented progress bar, aria-label names stops) |
| `src/lib/components/SwitchBank.svelte` | filter or switch views | 9 | 1 | 3 | Generic (link or submit-button switch tray) |
| `src/lib/components/TodayBoard.svelte` | show a count or a measure | 1 | 0 | 4 | Domain-specific (Today urgency bands, job tiles, signatures, late line) |
| `src/lib/components/TurnedOff.svelte` | reach someone (contact) | 6 | 0 | 1 | Domain-specific (turned-off volunteer/runner link recovery page) |
| `src/lib/components/jobLink.ts` | helper module (job dialog routing) | 14 | 3 | 0 | Domain-specific (hardcodes `JOB_PATHS` regexes) |
| `src/lib/components/petition/FactBar.svelte` | show a count or a measure | 1 | 0 | 2 | Generic (key-value `<dl>` grid with optional action slot) |
| `src/lib/components/petition/Gauge.svelte` | show a trend or a comparison (chart) | 1 | 0 | 6 | Domain-specific (signature goal stages and on-pace notch) |
| `src/lib/components/petition/PaceChart.svelte` | show a trend or a comparison (chart) | 1 | 0 | 5 | Domain-specific (signatures in hand vs pace held and pace needed) |
| `src/lib/components/petition/PlaceBars.svelte` | show a trend or a comparison (chart) | 1 | 0 | 2 | Domain-specific (signatures per volunteer per shift by place) |
| `src/lib/components/petition/WeekBars.svelte` | show a trend or a comparison (chart) | 1 | 0 | 2 | Domain-specific (next 7 days signature forecast vs daily need) |
| `src/lib/components/petition/WeekGoalBars.svelte` | show a trend or a comparison (chart) | 1 | 0 | 2 | Domain-specific (weekly signatures vs weekly goal) |
| `src/lib/components/petition/scale.ts` | helper module (SVG chart axis scaling) | 0 | 5 | 0 | Generic (axis step, top, ratio, rounding, number formatting) |

## Part 5. Styling census

### Page-level `<style>` classes defined on more than one page

Search: Python parser scanning every `<style>` block across all 53 `src/routes/+page.svelte` files under `src/routes/`, excluding `:global(...)` selectors, collecting class names defined in more than 1 file.

| Class | Pages defining | Files |
|---|---|---|
| `.danger` | 4 | `src/routes/(app)/people/call/+page.svelte`, `src/routes/(app)/petition/sheets/+page.svelte`, `src/routes/(app)/petition/stages/+page.svelte`, `src/routes/(app)/schedule/open/+page.svelte` |
| `.end` | 4 | `src/routes/(public)/v/[token]/+page.svelte`, `src/routes/(public)/v/[token]/more/+page.svelte`, `src/routes/(public)/v/[token]/report/+page.svelte`, `src/routes/(public)/v/[token]/sheets/+page.svelte` |
| `.field` | 4 | `src/routes/(app)/settings/+page.svelte`, `src/routes/(public)/join/[slug]/new/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte`, `src/routes/(public)/v/[token]/report/+page.svelte` |
| `.filters` | 4 | `src/routes/(app)/people/+page.svelte`, `src/routes/(app)/petition/sheets/+page.svelte`, `src/routes/(app)/places/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.find` | 4 | `src/routes/(app)/people/+page.svelte`, `src/routes/(app)/petition/sheets/+page.svelte`, `src/routes/(app)/places/+page.svelte`, `src/routes/(public)/join/[slug]/+page.svelte` |
| `.late` | 4 | `src/routes/(app)/petition/runners/+page.svelte`, `src/routes/(app)/petition/sheets/+page.svelte`, `src/routes/(app)/pipeline/+page.svelte`, `src/routes/(app)/updates/+page.svelte` |
| `.steps` | 4 | `src/routes/(app)/pipeline/+page.svelte`, `src/routes/(public)/join/[slug]/new/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte`, `src/routes/(public)/v/[token]/report/+page.svelte` |
| `.back` | 3 | `src/routes/(public)/v/[token]/more/+page.svelte`, `src/routes/(public)/v/[token]/report/+page.svelte`, `src/routes/(public)/v/[token]/sheets/+page.svelte` |
| `.day` | 3 | `src/routes/(app)/petition/plan/+page.svelte`, `src/routes/(app)/schedule/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.disc` | 3 | `src/routes/(app)/petition/runners/+page.svelte`, `src/routes/(app)/settings/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.err` | 3 | `src/routes/(public)/v/[token]/more/+page.svelte`, `src/routes/(public)/v/[token]/report/+page.svelte`, `src/routes/(public)/v/[token]/sheets/+page.svelte` |
| `.full` | 3 | `src/routes/(app)/after/+page.svelte`, `src/routes/(public)/join/[slug]/new/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.pick` | 3 | `src/routes/(app)/book/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte`, `src/routes/(public)/v/[token]/report/+page.svelte` |
| `.place` | 3 | `src/routes/(app)/pipeline/+page.svelte`, `src/routes/(app)/places/+page.svelte`, `src/routes/(app)/schedule/open/+page.svelte` |
| `.q` | 3 | `src/routes/(public)/v/[token]/+page.svelte`, `src/routes/(public)/v/[token]/more/+page.svelte`, `src/routes/(public)/v/[token]/sheets/+page.svelte` |
| `.sheets` | 3 | `src/routes/(app)/petition/sheets/+page.svelte`, `src/routes/(app)/pipeline/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.tag` | 3 | `src/routes/(app)/people/call/+page.svelte`, `src/routes/(app)/settings/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.when` | 3 | `src/routes/(app)/book/+page.svelte`, `src/routes/(app)/petition/plan/+page.svelte`, `src/routes/(app)/petition/stages/+page.svelte` |
| `.who` | 3 | `src/routes/(app)/people/call/+page.svelte`, `src/routes/(app)/petition/runners/+page.svelte`, `src/routes/(app)/pipeline/+page.svelte` |
| `.act` | 2 | `src/routes/(app)/petition/runners/+page.svelte`, `src/routes/(app)/pipeline/+page.svelte` |
| `.acts` | 2 | `src/routes/(app)/petition/sheets/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.ask` | 2 | `src/routes/(app)/people/[key]/+page.svelte`, `src/routes/(app)/petition/sheets/+page.svelte` |
| `.big` | 2 | `src/routes/(public)/v/[token]/report/+page.svelte`, `src/routes/(public)/v/[token]/sheets/+page.svelte` |
| `.board` | 2 | `src/routes/(app)/petition/stages/+page.svelte`, `src/routes/(app)/pipeline/+page.svelte` |
| `.choose` | 2 | `src/routes/(public)/v/[token]/report/+page.svelte`, `src/routes/(public)/v/[token]/sheets/+page.svelte` |
| `.col` | 2 | `src/routes/(app)/people/[key]/+page.svelte`, `src/routes/(app)/petition/stages/+page.svelte` |
| `.count` | 2 | `src/routes/(app)/messages/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.done` | 2 | `src/routes/(app)/messages/+page.svelte`, `src/routes/(app)/pipeline/+page.svelte` |
| `.drop` | 2 | `src/routes/(app)/pipeline/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.gap` | 2 | `src/routes/(app)/people/[key]/+page.svelte`, `src/routes/(app)/pipeline/+page.svelte` |
| `.hand` | 2 | `src/routes/(app)/pipeline/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.head` | 2 | `src/routes/(public)/join/[slug]/new/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.intro` | 2 | `src/routes/(app)/messages/+page.svelte`, `src/routes/(app)/messages/[step=step]/+page.svelte` |
| `.l` | 2 | `src/routes/(public)/v/[token]/+page.svelte`, `src/routes/(public)/v/[token]/report/+page.svelte` |
| `.n` | 2 | `src/routes/(app)/pipeline/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.name` | 2 | `src/routes/(app)/messages/+page.svelte`, `src/routes/(app)/pipeline/+page.svelte` |
| `.next` | 2 | `src/routes/(app)/messages/+page.svelte`, `src/routes/(app)/pipeline/+page.svelte` |
| `.note` | 2 | `src/routes/(app)/messages/[step=step]/+page.svelte`, `src/routes/(app)/settings/+page.svelte` |
| `.now` | 2 | `src/routes/(public)/v/[token]/+page.svelte`, `src/routes/(public)/v/[token]/report/+page.svelte` |
| `.own` | 2 | `src/routes/(app)/pipeline/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.panel` | 2 | `src/routes/(app)/pipeline/+page.svelte`, `src/routes/(public)/v/[token]/report/+page.svelte` |
| `.quiet` | 2 | `src/routes/(public)/v/[token]/+page.svelte`, `src/routes/(public)/v/[token]/report/+page.svelte` |
| `.shifts` | 2 | `src/routes/(public)/join/[slug]/new/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.short` | 2 | `src/routes/(app)/petition/runners/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.soon` | 2 | `src/routes/(app)/messages/+page.svelte`, `src/routes/(app)/messages/[step=step]/+page.svelte` |
| `.spot` | 2 | `src/routes/(app)/people/call/+page.svelte`, `src/routes/(app)/settings/+page.svelte` |
| `.state` | 2 | `src/routes/(app)/pipeline/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.switch` | 2 | `src/routes/(app)/pipeline/+page.svelte`, `src/routes/(app)/settings/+page.svelte` |
| `.textlink` | 2 | `src/routes/(public)/join/[slug]/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.today` | 2 | `src/routes/(app)/schedule/+page.svelte`, `src/routes/(app)/schedule/open/+page.svelte` |
| `.two` | 2 | `src/routes/(app)/people/[key]/+page.svelte`, `src/routes/(public)/v/[token]/+page.svelte` |
| `.was` | 2 | `src/routes/(public)/v/[token]/+page.svelte`, `src/routes/(public)/v/[token]/report/+page.svelte` |
| `.week` | 2 | `src/routes/(app)/petition/+page.svelte`, `src/routes/(app)/schedule/+page.svelte` |

### Classes in `src/lib/styles/materials.css` and how many files use each

Search: Python script parsing all 91 class selectors from `src/lib/styles/materials.css` and scanning `class="..."` attributes and `class:...` directives across all 105 `.svelte` files (53 pages, 3 layouts, 49 components). Where a class is emitted dynamically from a template expression or script map, that note is added beside the static count.

| Class | Static Svelte file hits | Dynamic or compound notes |
|---|---|---|
| `.quiet` | 59 | Also matched in `Button.svelte` (`variant="quiet"`) |
| `.wrap` | 55 | none |
| `.paper` | 46 | none |
| `.attention` | 37 | none |
| `.card` | 36 | none |
| `.narrow` | 28 | none |
| `.back` | 27 | none |
| `.key` | 23 | Also emitted by `Button.svelte` |
| `.row` | 22 | Also used via `Button` `variant="row"` (32 files) |
| `.lead` | 18 | none |
| `.head` | 17 | none |
| `.choice` | 16 | none |
| `.key-row` | 16 | Plus `Button` `variant="row"` in 32 files |
| `.plate` | 16 | none |
| `.head-title` | 14 | none |
| `.tag` | 14 | Plus `DayRow.svelte` (`WORD_CLASS`) |
| `.label` | 13 | none |
| `.field` | 12 | none |
| `.grow` | 12 | none |
| `.stack` | 11 | none |
| `.sr` | 10 | none |
| `.tools` | 9 | none |
| `.pill` | 8 | none |
| `.key-action` | 7 | Plus `Button` `variant="action"` in 20 files |
| `.who` | 7 | none |
| `.act` | 6 | none |
| `.bank` | 6 | none |
| `.big` | 6 | none |
| `.gap` | 6 | none |
| `.hint` | 6 | none |
| `.list` | 6 | none |
| `.new` | 6 | Plus `DayRow.svelte` (`WORD_CLASS`) |
| `.state` | 6 | Also dynamic `state-${...}` in `src/routes/(app)/people/call/+page.svelte` |
| `.count` | 5 | none |
| `.group` | 5 | none |
| `.n` | 5 | none |
| `.what` | 5 | none |
| `.window` | 5 | none |
| `.copy` | 4 | none |
| `.done` | 4 | none |
| `.dot` | 4 | none |
| `.inline` | 4 | none |
| `.lines` | 4 | none |
| `.strip` | 4 | none |
| `.foot` | 3 | none |
| `.lateness` | 3 | none |
| `.main` | 3 | none |
| `.menu` | 3 | none |
| `.next` | 3 | none |
| `.ok` | 3 | Plus `DayRow.svelte` (`WORD_CLASS`) |
| `.bar` | 2 | none |
| `.brand-app` | 2 | none |
| `.dashed` | 2 | none |
| `.fill` | 2 | none |
| `.hours` | 2 | none |
| `.hp` | 2 | none |
| `.sm` | 2 | none |
| `.brand` | 1 | none |
| `.brand-org` | 1 | none |
| `.cell` | 1 | none |
| `.file` | 1 | none |
| `.marks` | 1 | none |
| `.nav` | 1 | none |
| `.needs` | 1 | none |
| `.plain` | 1 | none |
| `.plus` | 1 | none |
| `.prev` | 1 | none |
| `.ready` | 1 | none |
| `.ring` | 1 | none |
| `.spotstep` | 1 | none |
| `.state-act` | 1 | Also `src/routes/(app)/people/call/+page.svelte` and `src/routes/(app)/schedule/open/+page.svelte` via script map |
| `.state-ask` | 1 | Also `src/routes/(app)/people/call/+page.svelte` via script map |
| `.state-done` | 1 | Also `src/routes/(app)/people/call/+page.svelte` via script map |
| `.state-ready` | 1 | Also `src/routes/(app)/people/call/+page.svelte` and `src/routes/(app)/schedule/open/+page.svelte` via script map |
| `.state-sure` | 1 | Also `src/routes/(app)/schedule/open/+page.svelte` via script map |
| `.status` | 1 | none |
| `.stepper` | 1 | none |
| `.tick` | 1 | Only `Gauge.svelte` SVG `<line class="tick">` (unused as `.bank.toggles .tick`) |
| `.tiles` | 1 | Defined twice in `src/lib/styles/materials.css` (lines 328 and 355) |
| `.track` | 1 | none |
| `.well` | 3 | none |
| `.alert` | 0 | Selector `.tag.alert` unused in `src/` |
| `.key-primary` | 0 | Emitted dynamically by `Button.svelte` (`variant="primary"` in 38 files) |
| `.key-quiet` | 0 | Emitted dynamically by `Button.svelte` (`variant="quiet"` in 7 files) |
| `.li` | 0 | Selector `.list > .li` unused in `src/` |
| `.meter` | 0 | Unused in `src/` |
| `.tile` | 0 | Unused in `src/` (superseded by `.stat` in `TodayBoard.svelte`) |
| `.tile-sub` | 0 | Unused in `src/` |
| `.tile-words` | 0 | Unused in `src/` |
| `.toggles` | 0 | Selector `.bank.toggles` unused in `src/` |

## Part 6. The workbook's tabs (secondary)

From the repo's documents, not checked against the Live sheet.

Sources: `docs/superpowers/specs/2026-12-04-home-tab-parity-design.md`, `docs/superpowers/specs/2026-12-11-highlights-redesign-design.md`, and `docs/status-definitions.md`.

| Tab | Section | Job it does |
|---|---|---|
| `Home` | 1 Signatures | show a count or a measure, show a trend or a comparison (total, stage split, typed outside counts, dated history, weekly goal, by source) |
| `Home` | 2 To do today | show a count or a measure, tell the person something needs attention (linked counts for check-ins, sign-ups, deliveries, signatures out, open spots, problems) |
| `Home` | 3 Who's out, 7 days | show time, list records (status per booking with 2-day check-in mark) |
| `Home` | 4 Open spots, 14 days | list records, show a count or a measure (priority-ranked open shifts with ward and free-that-day count) |
| `Home` | 5 Volunteers to call | list records, reach someone (one person per row, best open spot, ranked by fit, missing/bad contact in red) |
| `Home` | 6a Deliveries and pickups, 7 days | list records, tell the person something needs attention (7-day run list flagging `Not assigned` in red) |
| `Home` | 6b Signatures still with shift volunteers | list records, tell the person something needs attention (uncollected signatures ordered longest first, flagging overdue in red) |
| `Home` | 6c Every circulator's stage | show progress through steps (one line per circulator from Waiting to go out to Verified) |
| `Home` | Settings (bottom of `Home`) | ask a question or collect input (goal, deadline, weekly goal, campaign dates, overdue days, team list, plus `Show` and `Order` controls for `Highlights`) |
| `Highlights` | Title and subtitle (pinned rows 1 to 2) | explain or teach (board title and view-only notice) |
| `Highlights` | 1 Signatures (`signatures`) | show a count or a measure, show a trend or a comparison (tally, green progress sparkline, goal, pace, weekly progress, stage split) |
| `Highlights` | 2 Campaign snapshot (`snapshot`) | show a count or a measure (4 KPI tiles: shifts scheduled 14 days, open spots 14 days, active volunteers, petition sheets out) |
| `Highlights` | 3 Ward and upcoming date coverage (`coverage`) | show a trend or a comparison (Ward 1 to 8 plus Other rollup and up to 8 upcoming dates with filled percentage) |
| `Highlights` | 4 Who's scheduled, next 14 days (`scheduled14`) | list records (date, time, place, volunteer, phone, status, up to 15 rows) |
| `Highlights` | 5 Open priority spots, next 14 days (`unassigned`) | list records (priority-sorted open spots at offered places, up to 16 rows) |
| `Highlights` | 6 Volunteers available to call (`tocall`) | list records, reach someone (reachable unbooked prospects sorted by call priority, up to 25 rows) |
| `Highlights` | 7 Petition sheets out (`sheetsout`, hidden by default) | list records (active `Sheet log` stacks currently out with volunteers, up to 15 rows) |

## Part 7. What this inventory cannot see

Reading Svelte, CSS, and TypeScript source files misses several runtime realities:

- **Visual rendering**: layout proportions, font sizing, color contrast, overflow wrapping on long names, and phone viewport behavior at 390px.
- **Data-dependent branches**: states that only appear with specific live records, such as mirror vs synced vs moved mode, petition off, `lastHour` urgent shifts, `droppedNotices`, Dennis held template lines, empty states, and `TurnedOff` pages.
- **Runtime DOM and CSS behavior**:
  - `JobDialog.svelte` loads other `(app)` route pages into a `<dialog>` at run time and hides the inner page's `h1` and `.back` link with `:global(...)` selectors.
  - `src/lib/submitOnce.ts` adds `data-saving` to pressed buttons and drives the `.waiting` banner in `src/routes/(public)/+layout.svelte`.
  - `DaySheet.svelte` scrolls `.cal-col` into view and moves focus to `.close` on `afterNavigate`, while media queries switch between `.day-side` and `DaySheet`.
  - CSS `:has()` rules in `src/lib/components/SheetsQuestions.svelte` and `src/routes/(public)/v/[token]/report/+page.svelte` hide conditional fields only in browsers supporting `:has()`.
  - Clipboard copy buttons in `src/routes/home/connect/+page.svelte` and `src/lib/components/CopyButton.svelte` depend on client JavaScript and `navigator.clipboard`.
  - Print and high-contrast media overrides in `src/lib/styles/materials.css` and `src/lib/components/PriorityStar.svelte`.

### Pieces least sure of

- `src/lib/components/RecommendPop.svelte`: complete modal component for recommending a replacement runner (`?/recommend`), but imported by zero routes or components and no `recommend` action exists in `src/routes/(public)/v/[token]/+page.server.ts`. Cannot confirm from code reading alone whether it is unfinished or superseded.
- `src/lib/components/SpotPicker.svelte`: complete list/day-strip spot picker imported only by `tests/components/spotPicker.test.ts`, not by any route page. Cannot confirm from code reading alone whether it is kept for reference or left behind after `OpenSpots` and `ShiftCalendar` replaced it.
- Unused `materials.css` classes (`.meter`, `.tile`, `.tile-sub`, `.tile-words`, `.toggles`, `.tag.alert`, `.list > .li`): defined in `src/lib/styles/materials.css` with zero static template usage in `src/`.
- Server-gated or redirect-first routes (`src/routes/(public)/r/[token]/+page.svelte`, `src/routes/(app)/people/[key]/call/+page.svelte`, and `src/routes/(public)/v/[token]/+page.svelte`): which branch renders depends on server-side redirects and database/session state not visible in the Svelte template alone.

## Part 8. Coverage check

Commands and counts verified on 2026-12-13 at commit `934ff1b8`:

- Route `src/routes/+page.svelte` files: `find src/routes -type f -name '+page.svelte' | wc -l` -> **53**.
- Page sections in Part 1: **53** (`Page 1` through `Page 53`, plus **3** layout sections for `find src/routes -type f -name '+layout.svelte' | wc -l` -> **3**).
- Component files under `src/lib/components/`: `find src/lib/components -type f | wc -l` -> **51** (`find src/lib/components -type f -name '*.svelte' | wc -l` -> **49** `.svelte` components plus **2** `.ts` helper files).
- Rows in Part 4: **51** (49 `.svelte` components plus 2 `.ts` helper files).
- Total `.svelte` files in `src/`: `find src -type f -name '*.svelte' | wc -l` -> **105** (`53 + 3 + 49 = 105`).

## Seen in passing

- `src/lib/components/RecommendPop.svelte`: unimported anywhere in `src/`, and references `?/recommend` which is not implemented in `src/routes/(public)/v/[token]/+page.server.ts`.
- `src/lib/components/SpotPicker.svelte`: unimported anywhere in `src/`, imported only by `tests/components/spotPicker.test.ts`.
- `src/routes/(app)/petition/sheets/+page.svelte` lines 48, 232, and 236: hardcodes `10` days (`daysHeld > 10`) instead of `data.overdueDays`, whereas lines 33 and 75 use `data.overdueDays`.
- `src/lib/styles/materials.css` lines 328 and 355: `.tiles` is defined twice, so line 355 overrides line 328.
