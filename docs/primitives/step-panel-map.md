# Volunteer HQ Step-to-Panel Map

## Part 0. How to read this

This document maps this campaign's settled workflow (12 steps and 5 standing work items) to the interface panels each audience needs, showing which panels exist today and which panel types repeat.
It was written on 2026-12-13 from commit `9821a423` (`git rev-parse --short HEAD`), building on `docs/primitives/interface-inventory.md`, `docs/primitives/primitive-evidence.md`, and `docs/primitives/object-map.md`.
It is a test of the primitives kit, not a design or a primitive contract.
It reads code and docs only and changes no code.
Terms used below: a **panel** (or **primitive**) is one piece of interface with one job and a known set of data, a **slug** is the short URL-safe name for a campaign's sign-up link, and an **outbox** is the database queue of pending writes to a synced Google Sheet.

---

## Part A. The workflow

The goal this workflow serves is 3,000 valid petition signatures by the deadline, from about 4,500 to 5,000 collected.

### The 12 workflow steps

| # | What happens | Whose move | What moves it to the next step | Where the code holds it |
|---|---|---|---|---|
| 1 | A volunteer fills in the Onboarding form (contact details, how they want to help, usual days and times, address for sheets). | Volunteer | Form submission creates or updates a `People` row with `Status` set to `New Onboarding Signup` or `Re-submitted onboarding form` and `Onboarding form on file` set to `Yes`. | Pipeline Stop 1 (`Volunteer signed up`, `src/lib/schedule/pipeline.ts` line 23). Messages step `before` (`setup` email when `setup_on_file` is false, `src/lib/schedule/steps.ts` line 7). Status: `People` `Status` (`docs/status-definitions.md` lines 11 to 12). In `moved` mode, `/join/[slug]/new` collects volunteer sign-up directly (`src/routes/(public)/join/[slug]/new/+page.svelte`). |
| 2 | An organizer calls each new volunteer (the onboarding call) and marks it done. | Organizer | Organizer sets `People` `Status` to `Onboarding call done` (or `Onboarded already, no Welcome email` to skip Step 3, or `Left message`, `Maybe`, `No`). In the app, `Mark reviewed` (`person.reviewed_at`) clears the `/join/[slug]` hold and a logged contact clears `isNew && !contacted`. | Pipeline Stop 1 (`src/lib/schedule/pipeline.ts` line 23, late after 3 days at line 505). Messages: none (text fallback on `/people/[key]/call`). Status: `People` `Status` (`docs/status-definitions.md` lines 13 to 18). |
| 3 | The volunteer gets the Welcome message with the link to the Volunteer Scheduling Page. | Automatic | Workbook script sends (or drafts) `welcome` once `People` `Status` is `Onboarding call done` and `Web app link` is filled, then writes the `Welcome` chip in `People` `Email Status`. | Pipeline: no separate stop (stays at Stop 1 until booked). Messages step: none (`welcome` is excluded from `/messages` per `src/lib/schedule/templates.ts` line 62). Automated by `apps-script/welcome/Core.js` lines 59 to 65 and `apps-script/welcome/Main.js`. Status: `People` `Email Status` (`docs/status-definitions.md` line 22). |
| 4 | The volunteer books a shift on the Volunteer Scheduling Page, or an organizer books them by phone. They say whether they have sheets or need some, how many, and pickup or drop-off. They may ask for a buddy. | Volunteer or organizer | Booking fills an open `Shifts` row (`Tentative` if they need sheets, or `Confirmed with sheets` if they already have sheets, which skips Step 5). `People` `Buddy` gets `Wants Buddy` or `No Buddy Wanted`. Needing sheets opens a `Sheet log` row at `Need sheets`. | Pipeline Stop 2 (`Volunteer assigned`, `src/lib/schedule/pipeline.ts` line 24, or Stop 3/4 if sheets are in hand). Messages step `before` (`sheets` ask if booked with no sheets plan, `src/lib/schedule/steps.ts` line 7). Status: `Shifts` `Status` `Tentative` or `Confirmed with sheets`, `Sheet log` `Need sheets`, `People` `Buddy` (`docs/status-definitions.md` lines 29, 31, 54, 81 to 82). |
| 5 | If the volunteer needs sheets, an organizer calls to schedule the hand-off. The shift is tentative until then. | Organizer (and Runner if assigned) | Organizer types "Drop-off/pickup scheduled" (Sheet log column E), which moves `Shifts` `Status` to `Confirmed, sheets scheduled` via script, or assigns a giver/runner in the app. Typing `Delivered on` (column I), or marking a runner delivery done, moves the stack to `In use`. | Pipeline Stop 2 to Stop 3 (`Sheets assigned to volunteer`, `src/lib/schedule/pipeline.ts` line 25) to Stop 4 (`Volunteer committed and with sheets`, line 26). Messages: runner message on `/petition/plan` (not in `STEPS`). Status: `Sheet log` `Need sheets` to "Drop-off/pickup scheduled" to `In use`, and `Shifts` `Status` `Tentative` to `Confirmed, sheets scheduled` (`docs/status-definitions.md` lines 29 to 30, 52 to 54). |
| 6 | The volunteer gets the "You're booked" message with instructions. | Automatic | Workbook script sends `booked` (for `Confirmed with sheets`) or `booked-scheduled` (for `Confirmed, sheets scheduled`) and adds the `Confirmation` chip to `Shifts` `Emails sent`. | Pipeline: no separate stop (sits at Stop 3 or Stop 4). Messages step `confirm` (`booked` and `changed`, `src/lib/schedule/steps.ts` line 8). Automated by `apps-script/emails/Core.js` lines 34 to 45 and 769. Status: `Shifts` `Emails sent` chip `Confirmation` (`docs/status-definitions.md` line 66). |
| 7 | The volunteer gets a reminder the day before. | Automatic | Workbook script sends `reminder` the evening before (default 5 pm) for confirmed shifts booked at least 24 hours ahead, and adds the `Day-before` chip to `Shifts` `Emails sent`. | Pipeline: no separate stop (Stop 4). Messages step `remind` (`reminder` and Bcc `reminder-place`, `src/lib/schedule/steps.ts` line 9). Automated by `apps-script/emails/Core.js` lines 46 to 51 and 74. Status: `Shifts` `Emails sent` chip `Day-before` (`docs/status-definitions.md` line 67). |
| 8 | The shift happens. | Volunteer | Shift start and end times pass (`now >= shiftEnd`). Volunteer shift changes lock at start (`src/routes/(public)/v/[token]/+page.server.ts`), and the report opens after end. | Pipeline Stop 4 (`src/lib/schedule/pipeline.ts` line 26) moves to Stop 5 at `b.start <= now` (line 406). Messages: none. Status: `Shifts` `Status` stays held (`Confirmed with sheets`, `Confirmed, sheets scheduled`, or `Tentative`) and `Sheet log` stays `In use` (`docs/status-definitions.md` lines 29 to 31, 52). |
| 9 | When the shift ends, the volunteer is asked for the after-shift report: did they go, how many signatures, how was the place, how will the signed sheets come back, any place to suggest. | Volunteer (prompted automatically) | Volunteer submits `/v/[token]/report` (or organizer enters `/people/[key]/report` or `/after`). Writes `Shifts` `Status` `Went` or `No-show`, `Signatures reported`, `Worth going back`, `Report note`, optional `Went instead to`, and return plan on `Sheet log`. | Pipeline Stop 5 (`After action: Volunteer signature collection report`, `src/lib/schedule/pipeline.ts` line 27). Messages step `after` (`report`, `src/lib/schedule/steps.ts` line 10). Automated prompt by `apps-script/emails/Core.js` lines 52 to 57. Status: `Shifts` `Status` `Went` or `No-show`, `Emails sent` chip `After-shift`, `Sheet log` `Due for pickup` (`docs/status-definitions.md` lines 32 to 33, 51, 68). |
| 10 | Signed sheets come back to the campaign: collection is scheduled, then collected. Every sheet is in a named person's hands at all times. | Organizer or runner | Organizer schedules collection (`Collection scheduled`, `Who collects`, `Collect at`), then runner or organizer collects sheets (`Collected on` on `Sheet log`, or runner `Done` plus organizer/Petition Keeper receipt `Got them`). | Pipeline Stop 6 (`Sheet return planned`, `src/lib/schedule/pipeline.ts` line 28) to Stop 7 (`Signatures collected by campaign`, line 29). Messages: runner message on `/petition/plan` (not in `STEPS`). Status: `Sheet log` `Due for pickup` to `Collection scheduled` to `Collected` (`docs/status-definitions.md` lines 49 to 51). |
| 11 | Signatures are counted and verified, and the campaign's total goes up. | Organizer | Organizer types `Signatures counted` (column P) and `Signatures verified` (column Q) on `Sheet log`, or records a verification check batch on `/petition` in `moved` mode. | Pipeline: no separate stop (already at Stop 7 after collection, `src/lib/schedule/pipeline.ts` line 29). Messages: none. Status: `Sheet log` `Collected` to `Counted` to `Verified` (`docs/status-definitions.md` lines 47 to 49, `src/lib/server/app/stages.ts` lines 20 to 23). |
| 12 | The volunteer books an additional shift. Back to Step 4. | Volunteer | Volunteer opens their Volunteer Scheduling Page (or taps `Book your next shift`) and creates a new booking, looping back to Step 4. | Pipeline Stop 7 (`next: 'book them again'`, `src/lib/schedule/pipeline.ts` line 29, shown for 14 days at line 494, loop comment at line 41). Messages: none. Status: new `Shifts` row created as `Tentative` or `Confirmed with sheets`. |

### Differences between the 12 steps and the code's lists

1. **12 steps versus 7 Pipeline stops (`src/lib/schedule/pipeline.ts` lines 22 to 30):**
   - Steps 1, 2, and 3 (Onboarding form, Onboarding call, Welcome email) all sit inside Stop 1 (`Volunteer signed up`), whose `next` text says `"give them a spot"` instead of calling and welcoming.
   - Stops 3 and 4 still expect a separate pre-shift check-in confirmation after sheets are assigned (`"last check-in confirmation before they are fully committed"`), whereas the settled workflow confirms the shift in Step 5 when hand-off is scheduled (`Confirmed, sheets scheduled`, `docs/status-definitions.md` line 30) and has no day-before check-in call (`docs/handbook.md` line 102).
   - Automatic messages (Steps 3, 6, 7) have no Pipeline stops.
   - Step 8 (the shift happens) has no dedicated stop: `stopOf` jumps from Stop 4 to Stop 5 at `b.start <= now` (`src/lib/schedule/pipeline.ts` line 406), before shift end, while the report prompt waits until `shiftEnd` (`src/lib/server/app/outbox.ts` line 231, `apps-script/emails/Core.js` line 78).
   - Step 11 (count and verify signatures) has no Pipeline stop: Pipeline ends at Stop 7 (`Signatures collected by campaign`), even though `Sheet log` has two further stages (`Counted` and `Verified`, `src/lib/server/app/stages.ts` lines 20 to 23).
2. **12 steps versus 4 Messages steps (`src/lib/schedule/steps.ts` lines 6 to 11):**
   - Step 3 (Welcome email) is absent from `STEPS` by design: it lives only in `apps-script/welcome/Core.js` and `src/lib/schedule/templates.ts` line 62.
   - Messages Step 1 (`before`: `Send Onboarding Form, Ask About Sheets`) sends pre-onboarding nudges (`setup`) and post-booking missing-sheets asks (`sheets`), neither of which is one of the settled automatic steps.
   - Messages Step 2 (`confirm`) includes `Shift changed` alongside `You're booked`, always renders `templates.booked` (never `templates['booked-scheduled']`), and offers confirmations for `Tentative` (`booked`) shifts (`src/lib/server/app/outbox.ts` lines 375, 397), whereas `apps-script/emails/Core.js` lines 34 to 45 and 769 sends `booked` or `booked-scheduled` only for confirmed shifts.
   - Messages Step 3 (`remind`, `src/lib/server/app/outbox.ts` lines 481 to 494) offers day-before reminders for `Tentative` shifts and offers a Bcc `reminder-place` email, whereas `apps-script/emails/Core.js` lines 88 to 92 and `docs/status-definitions.md` line 29 skip `Tentative` shifts and drop the per-place template.
   - Because the web app sends no email (`CLAUDE.md` line 32), Steps 3, 6, 7, and the Step 9 prompt are automatic only in `apps-script/welcome/` and `apps-script/emails/` (where only Welcome is in `Send` mode as of 2026-12-10, `docs/status-definitions.md` line 103), and manual copy-and-send in `/messages`.
3. **12 steps versus `Sheet log` stages (`docs/status-definitions.md` lines 43 to 55 and `src/lib/server/app/stages.ts` lines 20 to 31):**
   - `Sheet log` tracks 8 formula steps (`Need sheets`, "Drop-off/pickup scheduled", `In use`, `Due for pickup`, `Collection scheduled`, `Collected`, `Counted`, `Verified`), and `src/lib/server/app/stages.ts` adds 2 exception stages (`Shift cancelled, sheets out`, `Cancelled`). That splits Step 5 into three stages, Step 10 into three stages, and Step 11 into two stages.
4. **12 steps versus `src/lib/pages.ts` (8 organizer pages):**
   - `src/lib/pages.ts` lines 1 to 19 groups screens by object or tool (`schedule`, `pipeline`, `people`, `places`, `messages`, `petition`, `updates`, `settings`), not by workflow step.
5. **Edge flows in code outside the 12 steps:**
   - Cancellation and undo-cancel (`/v/[token]/cant`), shift swap (`Change to a different shift`), extra blank sheet top-ups (`/v/[token]/more`), last-hour online-sheets refusal (`src/lib/schedule/lastHour.ts`), volunteer-versus-runner sheet-count reconciliation (`/petition/count`), and the unreviewed sign-up hold on `/join/[slug]` (`person.reviewed_at`).

### Standing work (5 items)

| Code | Standing work | Audience | Where the code holds it |
|---|---|---|---|
| S1 | Plan the places and the shifts for the coming weeks, and mark the priority ones. | Organizer | `/places`, `/places/new`, `/places/[key]`, `/schedule` (7-day and 28-day), `/week`, `/week/email`, plus workbook `Places` `Priority` and `Priority data` (`src/lib/schedule/priorities.ts`). |
| S2 | Fill unassigned shifts by calling people who fit. | Organizer | `/schedule` (`TodayBoard`), `/schedule/open`, `/people/call`, `/people`, `/refill`, `/book` (`src/lib/schedule/fit.ts`). |
| S3 | Watch the goal: verified signatures against the target and the weekly need. | Organizer, Viewer | `/petition` (`src/lib/components/petition/`), `/schedule` (`TodayBoard` signature line, `src/lib/server/app/homeNumbers.ts`). |
| S4 | Clear administrative problems (a row that needs a fix, a sync error, or a Needs-you exception). | Organizer | `/home/problems`, `/updates`, `/schedule` (`NeedsCard`), `src/routes/(app)/+layout.svelte` (workbook status line and Undo toast). |
| S5 | Set the campaign up: contact details, message words, sign-in, which pages show. | Operator, Organizer | `/settings` (`src/lib/pages.ts`, `src/lib/server/app/settings.ts`), plus workbook `Email templates` tab (`src/lib/schedule/templates.ts`). |

---

## Part B. Step by step

Each panel below lists one of the 16 jobs from `docs/primitives/interface-inventory.md` Part 2 and uses the exact object names from `docs/primitives/object-map.md` Part B.
The first object named in "What it shows" is the panel's primary object for Part C.
Audiences with nothing to see or do at a step have no table there.
For automatic steps (Steps 3, 6, and 7), the message is listed under the audience that receives it.

### Step 1: Volunteer fills in the Onboarding form

#### Volunteer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Onboarding form | `ask a question or collect input (form)` | **Person** (name, phone, email, usual days and times, preferred areas, address, help choices) | Fill in contact details, availability, address, and submit | No: done in the workbook (external Google Form feeds `People`. In `moved` mode only, `src/routes/(public)/join/[slug]/new/+page.svelte` "About you fields card" collects name, email, phone, parts of town, and note, without address or usual days) |
| Sign-up confirmation and what happens next | `explain or teach (help text, legend)` | **Campaign**, Person | Read confirmation and learn that an organizer will call | No: done in the workbook (Google Form confirmation. In `moved` mode, `src/routes/(public)/join/[slug]/new/+page.svelte` "What happens next guide". On `/join/[slug]`, `src/routes/(public)/join/[slug]/+page.svelte` "Pending review screen" holds unreviewed sign-ups) |

### Step 2: Organizer calls each new volunteer and marks it done

#### Organizer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| New volunteers to call list | `list records` | **Person** | See who signed up and has not been called yet, and open a person to call | Yes: `src/routes/(app)/people/+page.svelte` ("Main people list" filtered to `New`), `src/routes/(app)/pipeline/+page.svelte` ("Stop people rows" at Stop 1) |
| Volunteer profile and sign-up answers | `show one record (one person, one shift, one place)` | **Person** | Read contact info, sign-up answers, usual days, and Welcome email status before calling | Yes: `src/routes/(app)/people/[key]/+page.svelte` ("Person header and primary actions", "Everything else on file card", "Sign-up answers card") |
| Call and text launcher with script | `reach someone (contact)` | **Person** | Tap to call or text the volunteer, read a short opening script, or copy a fallback SMS | Yes: `src/routes/(app)/people/[key]/call/+page.svelte` ("Phone number and Call/Text card", "A way to start card", "If you text instead fold") |
| Call outcome and onboarding status form | `ask a question or collect input (form)` | **Person** | Log call outcome (`We talked`, `Left a message`, `No answer`), add a note or follow-up reminder, mark reviewed, and set `People` `Status` (`Onboarding call done`) | Partial: `src/routes/(app)/people/[key]/call/+page.svelte` ("What happened outcome card") and `src/routes/(app)/people/[key]/+page.svelte` ("Talking with card (contact and reminder)", "Notes card", `?/reviewed`). No: done in the workbook for setting `People` `Status` to `Onboarding call done` in `synced` mode (`docs/handbook.md` line 96) |

### Step 3: Volunteer gets the Welcome message (Automatic)

#### Volunteer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Welcome message with Volunteer Scheduling Page link | `prepare a message to send outside the app` | **Message**, Message template, Person, Campaign | Read onboarding details and tap the personal Volunteer Scheduling Page link | No: done in the workbook (sent automatically by `apps-script/welcome/Core.js` and `apps-script/welcome/Main.js` from `Email templates` `welcome`. The web app has only a manual scheduling-link card in `src/routes/(app)/messages/link/+page.svelte` "Link message card") |

### Step 4: Volunteer or organizer books a shift (with sheets and buddy questions)

#### Volunteer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Sign-up finder | `ask a question or collect input (form)` | **Person**, Campaign | Enter phone or email (and first name if a phone is shared) to open their Volunteer Scheduling Page | Yes: `src/routes/(public)/join/[slug]/+page.svelte` ("Lookup form", "Shared-number first-name form") |
| Open shifts filter bar | `filter or switch views` | **Shift**, Place | Narrow open shifts by time of day, ward, and priority shifts only | Yes: `src/routes/(public)/v/[token]/+page.svelte` ("Open spots filters" and priority checkbox inside "Open spots calendar, tray, and day shift list") |
| Open shifts calendar and day shift picker | `show time (calendar, day, week)` | **Shift**, Place, Booking | Browse open days on a two-month calendar, open a day, check priority badges and open counts, and pick one shift into the tray | Yes: `src/routes/(public)/v/[token]/+page.svelte` ("Open spots calendar, tray, and day shift list") |
| Booking step progress bar | `show progress through steps` | **Booking** | See current step (`Pick shifts`, `Sheets`, `Finish your booking`) | Yes: `src/routes/(public)/v/[token]/+page.svelte` ("Booking step progress bar") |
| Sheets and buddy questions form | `ask a question or collect input (form)` | **Booking**, Person, Sheet stack | Request a buddy (`Yes` or `No`), say whether they have sheets or need sheets, choose count and pickup or drop-off with delivery note, or call in the last hour | Yes: `src/routes/(public)/v/[token]/+page.svelte` ("Sheets step screen", "Finish booking review screen") and `src/routes/(public)/v/[token]/sheets/+page.svelte` ("Sheets choice buttons form", "Need-sheets details form", "Last-hour contact card") |
| Booking confirmation and calendar export card | `show one record (one person, one shift, one place)` | **Booking**, Shift, Place | Confirm booked shift and sheets summary, add to Google Calendar or download a calendar invite file, or start another booking | Yes: `src/routes/(public)/v/[token]/+page.svelte` ("Booking done screen") |
| My usual days form | `ask a question or collect input (form)` | **Person** | Save usual days (Mon to Sun) and times (`Morning`, `Afternoon`, `Evening`) for shift matching | Yes: `src/routes/(public)/v/[token]/+page.svelte` ("My usual days form") |

#### Organizer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Book or move volunteer form | `ask a question or collect input (form)` | **Booking**, Person, Place, Shift | Search for a person, pick a fitting shift or place, and `Book`, `Pencil in`, or move with optional `+1` | Yes: `src/routes/(app)/book/+page.svelte` ("Person search and pick card", "Open spots that fit list", "Place search and pick card", "Booking and move confirm form") |
| Answer sheets for volunteer form | `ask a question or collect input (form)` | **Booking**, Person, Sheet stack, Drop spot | Record a volunteer's sheets answer (have, print, pickup, drop-off, count, address, by-when) after a phone booking | Yes: `src/routes/(app)/people/[key]/sheets/+page.svelte` ("Sheets answer form") and `src/routes/(app)/people/[key]/+page.svelte` ("Petition sheets card" folded `SheetsForm`) |
| Requested buddy form | `ask a question or collect input (form)` | **Person** | View buddy preference (`Wants Buddy` or `No Buddy Wanted`) or enter a named buddy match (`moved` mode) | Yes: `src/routes/(app)/people/[key]/+page.svelte` ("Requested buddy card") |

### Step 5: Organizer calls to schedule sheet hand-off (tentative until scheduled)

#### Organizer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| People needing sheets queue | `list records` | **Sheet stack**, Sheet run, Sheet ask, Booking, Person | See everyone who needs blank sheets before an upcoming shift, sorted by urgency, with missing phone or address flags | Yes: `src/routes/(app)/petition/sheets/+page.svelte` ("Arrange sheets list", "Asked for sheets list"), `src/routes/(app)/pipeline/+page.svelte` ("Three-column handoff board", "Stop people rows" at Stops 2 and 3, "Highlights view"), `src/routes/(app)/petition/stages/+page.svelte` ("Deliveries and pickups, 7 days list", "Stage columns board") |
| Call or text volunteer about hand-off | `reach someone (contact)` | **Person** | Call or text the volunteer to agree on a hand-off date and location | Yes: `src/routes/(app)/petition/stages/+page.svelte` (`Reach` in "Deliveries and pickups, 7 days list"), `src/routes/(app)/pipeline/+page.svelte` (`BoardCard` call links), `src/routes/(app)/people/[key]/+page.svelte` ("Person header and primary actions"). The scheduling conversation itself is by phone |
| Schedule hand-off and assign giver or runner form | `ask a question or collect input (form)` | **Sheet run**, Sheet stack, Person, Team member, Drop spot, Booking | Pick who delivers (runner, drop spot, or self), set hand-off date and `When and where`, and mark delivery done | Partial: `src/routes/(app)/petition/giver/+page.svelte` ("Giver assignment form"), `src/routes/(app)/petition/plan/+page.svelte` ("Plan delivery or pickup form"), `src/routes/(app)/pipeline/+page.svelte` (`BoardCard` inline Give-to and When-and-where forms). No: done in the workbook for typing "Drop-off/pickup scheduled" (Sheet log column E, which confirms the shift) and `Delivered on` (column I) in `synced` mode (`docs/handbook.md` lines 212, 221) |
| Runner delivery message | `prepare a message to send outside the app` | **Message**, Sheet run, Person | Open in Gmail or copy the delivery instructions for the assigned runner | Yes: `src/routes/(app)/petition/plan/+page.svelte` ("Runner message stage") |
| Pipeline progress track | `show progress through steps` | **Person**, Sheet stack, Booking | See counts and late waits across workflow stops and jump into any stop | Yes: `src/routes/(app)/pipeline/+page.svelte` ("Station track") and `src/routes/(app)/people/[key]/+page.svelte` ("Pipeline position bar") |

#### Runner

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Delivery runs calendar and day list | `show time (calendar, day, week)` | **Sheet run**, Person, Booking | View assigned delivery runs by date with volunteer first name, address, map link, and call or text links | Yes (`moved` mode only): `src/routes/(public)/v/[token]/+page.svelte` ("Runner sheet runs calendar and day view", "Runner still-to-do runs card"). No: done in the workbook in `synced` mode (`Sheet log` filter view, `docs/handbook.md` line 264) |
| Runner delivery completion and stock form | `ask a question or collect input (form)` | **Sheet run**, Sheet handoff, Person | Save `When and where`, mark delivery `Done` with blank sheet count, hand a run back (`I can't do it`), or update carried stock | Yes (`moved` mode only): `src/routes/(public)/v/[token]/+page.svelte` ("Runner finish-run screen", "Runner carrying stock card", inline forms in "Runner still-to-do runs card"). No: done in the workbook in `synced` mode |

#### Volunteer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Incoming sheets status and receipt card | `show one record (one person, one shift, one place)` | **Booking**, Sheet stack, Sheet run | See who brings sheets and when, tap `I got them`, or report `They haven't come` | Yes: `src/routes/(public)/v/[token]/+page.svelte` ("Your sheets incoming card" in `moved` mode, and sheets status line inside "Your shifts list" in `synced` and `moved` modes) |

### Step 6: Volunteer gets the "You're booked" message (Automatic)

#### Volunteer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| "You're booked" confirmation message | `prepare a message to send outside the app` | **Message**, Message template, Booking, Shift, Place, Person | Read shift date, time, place, what to bring, sheets status line, and link to Volunteer Scheduling Page | No: done in the workbook (automated by `apps-script/emails/Core.js` `booked` and `booked-scheduled`, `Off` in the repo's record of 2026-12-10; the Live mode is set in the workbook and may differ per `docs/status-definitions.md` line 103. Manual copy-and-send queue for organizers exists in `src/routes/(app)/messages/[step=step]/+page.svelte` "Current email card" and "Show all emails fold" under `confirm`, using `booked` only) |

### Step 7: Volunteer gets a reminder the day before (Automatic)

#### Volunteer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Day-before reminder message | `prepare a message to send outside the app` | **Message**, Message template, Booking, Shift, Place, Person | Read tomorrow's shift details, sheets line, shift partner first name, and link to change plans | No: done in the workbook (automated by `apps-script/emails/Core.js` `reminder`, `Off` in the repo's record of 2026-12-10; the Live mode is set in the workbook and may differ. Manual organizer queue exists in `src/routes/(app)/messages/[step=step]/+page.svelte` under `remind`) |
| Cancel or swap booked shift | `offer one action` | **Booking**, Shift | Cancel (`I can't make it`), undo cancel (`I changed my mind, don't cancel`), give a reason, or swap shifts (`moved` mode) | Yes: `src/routes/(public)/v/[token]/cant/+page.svelte` ("Cancel confirmation view", "Cancelled undo and reason view") and `src/routes/(public)/v/[token]/+page.svelte` ("Your shifts list") |

### Step 8: The shift happens

#### Volunteer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Upcoming shifts list | `list records` | **Booking**, Shift, Place, Sheet stack | Check shift time, address, map link, and sheets status before heading out | Yes: `src/routes/(public)/v/[token]/+page.svelte` ("Your shifts list") |
| Day-of campaign contact bar | `reach someone (contact)` | **Campaign** | Call, text, or email the campaign contact if something comes up on shift day | Yes: `src/routes/(public)/+layout.svelte` ("Campaign contact footer") |

#### Organizer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Today's schedule by place | `show one record (one person, one shift, one place)` | **Shift**, Place, Booking, Person | See who is out today at each place, check sheets tags, and adjust last-minute changes | Yes: `src/routes/(app)/schedule/+page.svelte` ("1-day place shift cards") |
| Tomorrow schedule copy block | `hand text out to copy` | **Shift**, Place, Booking, Person | Copy tomorrow's plain-text shift roster to paste into a team text | Yes: `src/routes/(app)/messages/tomorrow/+page.svelte` ("Tomorrow schedule copy block") |

#### Viewer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Read-only schedule view | `show one record (one person, one shift, one place)` | **Shift**, Place, Booking, Person | View today's, 7-day, and 28-day shifts with short volunteer names only (no contact info or actions) | Yes: `src/routes/(app)/schedule/+page.svelte` ("1-day place shift cards", "7-day week grid", "28-day month calendar" in Viewer mode) |

### Step 9: After-shift report (when shift ends)

#### Volunteer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| "How did it go?" report prompt message | `prepare a message to send outside the app` | **Message**, Message template, Booking, Shift, Person | Receive the prompt after shift end and tap the link to the report | No: done in the workbook (automated by `apps-script/emails/Core.js` `report`, `Off` in the repo's record of 2026-12-10; the Live mode is set in the workbook and may differ. Manual organizer queue exists in `src/routes/(app)/messages/[step=step]/+page.svelte` under `after`) |
| Return sheets or report due banner | `tell the person something needs attention (notice)` | **Shift report**, Booking, Shift | See that an ended shift needs a report and tap `Return sheets` (or `Send shift report`) | Yes: `src/routes/(public)/v/[token]/+page.svelte` ("After-shift follow-up band") |
| Report step progress bar | `show progress through steps` | **Shift report** | See progress across the report wizard steps | Yes: `src/routes/(public)/v/[token]/report/+page.svelte` ("Report step progress bar") |
| After-shift report wizard | `ask a question or collect input (form)` | **Shift report**, Booking, Place, Drop spot | Answer attendance (or alternate place), signature count, signed-sheet return plan, place rating, review and send, and optionally suggest a place | Yes: `src/routes/(public)/v/[token]/report/+page.svelte` ("Step 1 Shift and sheets form", "Step 2 Place feedback form", "Step 3 Review and send card", "Step 4 Thanks and place suggestion") |

#### Organizer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Missing reports alert | `tell the person something needs attention (notice)` | **Needs-you item**, Shift report, Booking, Person | See volunteers who have not reported 1 to 2 days after a shift so an organizer can call them | Yes: `src/routes/(app)/updates/+page.svelte` ("Needs-you grouped lists"), `src/routes/(app)/schedule/+page.svelte` ("Needs you card"), `src/routes/(app)/pipeline/+page.svelte` ("Stop people rows" at Stop 5) |
| Enter volunteer's report or after-shift attendance form | `ask a question or collect input (form)` | **Shift report**, Booking, Shift, Sheet handoff, Drop spot | Enter a volunteer's report after a phone call, or log shift attendance (`Went`, `Late`, `No-show`), signatures, and shift note | Yes: `src/routes/(app)/people/[key]/report/+page.svelte` ("Report entry form"), `src/routes/(app)/people/[key]/+page.svelte` ("Petition sheets card" folded `ReportForm`), `src/routes/(app)/after/+page.svelte` ("Attendance and sheets form") |

### Step 10: Signed sheets come back to the campaign (named custody throughout)

#### Organizer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Signatures to collect and custody stage queues | `list records` | **Sheet stack**, Sheet run, Sheet handoff, Shift report, Person | Track every volunteer holding signed or blank sheets by return method or stage, spot overdue pickups, and open collection actions | Yes: `src/routes/(app)/petition/sheets/+page.svelte` ("After shifts: signatures to collect", "Drop-offs to expect list", "Blank sheets to collect list", "Everyone with sheets list", "Planned deliveries and pickups list"), `src/routes/(app)/petition/stages/+page.svelte` ("Deliveries and pickups, 7 days list", "Stage columns board"), `src/routes/(app)/pipeline/+page.svelte` ("Three-column handoff board", "Stop people rows" at Stop 6) |
| Runners stock and runs ledger | `list records` | **Person**, Sheet run, Sheet handoff | Check each runner's carried blank and signed sheets, overdue runs, and prompt hand-ins | Yes: `src/routes/(app)/petition/runners/+page.svelte` ("Runners ledger list") |
| Call or text volunteer or runner about collection | `reach someone (contact)` | **Person** | Call or text the volunteer or runner to schedule pickup or confirm hand-in | Yes: `src/routes/(app)/petition/sheets/+page.svelte` (`Reach` in "After shifts: signatures to collect" and "Drop-offs to expect list"), `src/routes/(app)/petition/stages/+page.svelte` (`Reach` in "Deliveries and pickups, 7 days list"). The coordination conversation itself is by phone |
| Schedule collection and assign collector form | `ask a question or collect input (form)` | **Sheet run**, Sheet stack, Shift report, Person, Team member, Drop spot | Name who collects (runner, team member, or drop spot) and set collection date and time | Yes: `src/routes/(app)/petition/collector/+page.svelte` ("Collector or time form"), `src/routes/(app)/petition/plan/+page.svelte` ("Plan delivery or pickup form"), `src/routes/(app)/pipeline/+page.svelte` (`BoardCard` inline Give-to and When-and-where forms) |
| Runner pickup message | `prepare a message to send outside the app` | **Message**, Sheet run, Person | Open in Gmail or copy the pickup instructions for the assigned runner | Yes: `src/routes/(app)/petition/plan/+page.svelte` ("Runner message stage") |
| Record receipt, ad-hoc handoff, or sheet-count conflict form | `ask a question or collect input (form)` | **Sheet handoff**, Sheet stack, Shift report, Person | Mark sheets received (`Got them`), log an ad-hoc handoff, or pick the right count when volunteer and runner counts disagree | Partial: `src/routes/(app)/petition/handoff/+page.svelte` ("Handoff details form", "Handoff review confirmation step"), `src/routes/(app)/petition/count/+page.svelte` ("Corrected count form"), `src/routes/(app)/petition/sheets/+page.svelte` (`?/received`, `?/keeper`, `?/done`), `src/routes/(app)/pipeline/+page.svelte` (`BoardCard` `?/done`, `?/gotthem`, `?/hasthem`). No: done in the workbook for typing `Collected on` (Sheet log column N) in `synced` mode (`docs/handbook.md` line 221) |

#### Runner

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Pickup runs calendar and day list | `show time (calendar, day, week)` | **Sheet run**, Person, Drop spot | View assigned pickup runs by date with address, map link, volunteer phone, and Petition Keeper drop spot | Yes (`moved` mode only): `src/routes/(public)/v/[token]/+page.svelte` ("Runner sheet runs calendar and day view", "Runner still-to-do runs card"). No: done in the workbook in `synced` mode |
| Complete pickup and update carried sheets form | `ask a question or collect input (form)` | **Sheet run**, Sheet handoff, Person | Save `When and where`, tap `Done` and enter signed sheets collected, hand back a run, or update carried stock | Yes (`moved` mode only): `src/routes/(public)/v/[token]/+page.svelte` ("Runner finish-run screen", "Runner carrying stock card"). No: done in the workbook in `synced` mode |

### Step 11: Signatures are counted and verified, and the campaign's total goes up

#### Organizer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Per-stack counted and verified entry | `ask a question or collect input (form)` | **Sheet stack** | Enter `Signatures counted` and `Signatures verified` on each collected stack | No: done in the workbook (`Sheet log` columns P and Q. The web app reads them in `src/lib/server/app/stages.ts` lines 112 and 148 and never writes them, `docs/handbook.md` line 221) |
| Record a signature verification check form | `ask a question or collect input (form)` | **Signature check** | Log a verification batch (date, checked count, valid count) to update the valid rate | Yes (`moved` mode only): `src/routes/(app)/petition/+page.svelte` ("Record a check form") |
| Campaign signature total and valid-rate measures | `show a count or a measure` | **Petition goal**, Signature check, Sheet stack, Sheet handoff | Confirm the headline signature total rose and check valid rate (`N in 100`) | Yes: `src/routes/(app)/petition/+page.svelte` ("Where you stand summary card", "How many count card") |

### Step 12: Volunteer books an additional shift (back to Step 4)

#### Volunteer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Book next shift prompt | `offer one action` | **Booking**, Shift, Person | Tap `Book your next shift` after booking or reporting to re-enter the Step 4 calendar | Yes: `src/routes/(public)/v/[token]/+page.svelte` ("Booking done screen" `Book your next shift` button) and `src/routes/(public)/v/[token]/report/+page.svelte` ("Step 4 Thanks and place suggestion" link to `/v/[token]`) |
| Request more blank sheets form | `ask a question or collect input (form)` | **Sheet ask**, Booking, Person | Ask for extra blank sheets (count, pickup or drop-off, delivery instructions) for an upcoming shift | Yes: `src/routes/(public)/v/[token]/more/+page.svelte` ("Request more sheets form") |

#### Organizer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Ready to book again list (Stop 7) | `list records` | **Person**, Shift report, Booking | See volunteers whose sheets came back in the last 14 days and nudge them to book again | Yes: `src/routes/(app)/pipeline/+page.svelte` ("Stop people rows" at Stop 7) |

### Standing Work S1: Plan places and shifts for coming weeks, and mark priority ones

#### Organizer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Places list and filter | `list records` | **Place**, Shift | Browse regular places and one-time events with hours and next-shift fill marks, and filter by kind or search | Yes: `src/routes/(app)/places/+page.svelte` ("Places list", "Kind filter bank", "Place search form") |
| Place detail, feedback, and spot counts | `show one record (one person, one shift, one place)` | **Place**, Shift, Shift report | Inspect a place's schedule, read volunteer feedback, toggle `Place to be confirmed`, and adjust weekly spot counts | Yes: `src/routes/(app)/places/[key]/+page.svelte` ("Place header and confirm toggle", "Upcoming shifts list", "What volunteers said list") |
| Add or edit place and shift schedule form | `ask a question or collect input (form)` | **Place**, Shift | Add a regular place or one-time event, edit days, times, spots, and ward, or add an event shift | Yes (`moved` mode): `src/routes/(app)/places/new/+page.svelte` ("Add place form") and `src/routes/(app)/places/[key]/+page.svelte` ("Edit place form", "Add another shift form"). No: done in the workbook in `mirror` and `synced` modes |
| Mark priority places and shift dates | `ask a question or collect input (form)` | **Place**, Shift, Campaign | Mark a place always-priority (`◆`), mark a specific shift date priority (`★`), or save a weekly planner note | No: done in the workbook (`Places` `Priority` checkbox for `◆` and `Priority data` tab for `★`, `docs/primitives/primitive-evidence.md` Part D lines 1034 to 1035. `src/routes/(app)/week/priorities/+page.svelte` "Priorities selection form" saves a weekly note and 4 unused slots in `moved` mode) |
| Multi-week schedule and week's plan view | `show time (calendar, day, week)` | **Shift**, Place, Booking | Review 7-day and 28-day coverage and priority-place fill status across upcoming weeks | Yes: `src/routes/(app)/schedule/+page.svelte` ("7-day week grid", "28-day month calendar") and `src/routes/(app)/week/+page.svelte` ("Priority place tiles") |
| Weekly staff schedule email | `prepare a message to send outside the app` | **Message**, Message template, Shift, Place, Booking | Manage staff recipients, add a note, and send the week's schedule summary | Yes: `src/routes/(app)/week/email/+page.svelte` ("Recipients list and add form", "Email customization form", "Weekly email preview card") |

### Standing Work S2: Fill unassigned shifts by calling people who fit

#### Organizer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Today urgency board | `show a count or a measure` | **Campaign**, Person, Shift, Sheet stack, Workbook problem | Scan live counts (who to call, unassigned shifts, priority spots, overdue pickups, rows to fix) and jump to each queue | Yes: `src/routes/(app)/schedule/+page.svelte` ("Today urgency board") |
| 14-day open spots heatmap | `show time (calendar, day, week)` | **Shift**, Place, Person | Scan open spots by place and day, priority first, shaded by volunteer availability, and open a spot to refill | Yes: `src/routes/(app)/schedule/open/+page.svelte` ("14-day place-by-day grid", "Open spots count summary") |
| Ranked call list (Who to call) | `list records` | **Person**, Shift, Place | Work down volunteers ranked by fit to priority and open spots, see missing phone flags, call or text, and log `We talked` or `Left a message` | Yes: `src/routes/(app)/people/call/+page.svelte` ("Tiered call lists", "Tier proportional bar", "Fitting and missing-phone summary") and `src/routes/(app)/people/+page.svelte` ("Tomorrow unconfirmed shift lists", "Main people list") |
| Spot refill matcher | `list records` | **Person**, Shift, Booking | See who cancelled, call ranked `Strong fit` and `Could work` volunteers, book someone who says yes, or `Leave this spot open` | Yes: `src/routes/(app)/refill/+page.svelte` ("Shift header and booked people", "Strong fit list", "Could work list", "Everyone else fold", "Leave spot open fold") |

### Standing Work S3: Watch the goal (verified signatures against target and weekly need)

#### Organizer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Signature goal and pace charts | `show a trend or a comparison (chart)` | **Petition goal**, Sheet stack, Sheet handoff, Shift, Place | Watch goal gauge, weekly goal bars, pace over time, top places per shift, and next 7 days forecast | Yes: `src/routes/(app)/petition/+page.svelte` ("This week figures and goal chart", "Goal gauge card", "Pace over time card", "Top places bar chart", "Next 7 days forecast chart") |
| Signature and custody summary measures | `show a count or a measure` | **Petition goal**, Signature check, Sheet stack, Sheet handoff | Check headline total, valid rate, sheets out, holders over limit, and days left | Yes: `src/routes/(app)/petition/+page.svelte` ("Where you stand summary card", "How many count card", "Other numbers fact bar") and `src/routes/(app)/schedule/+page.svelte` ("Today urgency board" signature line) |

#### Viewer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Read-only signature goal and pace charts | `show a trend or a comparison (chart)` | **Petition goal**, Sheet stack, Sheet handoff, Place | Watch goal gauge, weekly bars, pace over time, and top places (no edit actions or personal contact info) | Yes: `src/routes/(app)/petition/+page.svelte` ("This week figures and goal chart", "Goal gauge card", "Pace over time card", "Top places bar chart" in Viewer mode) |
| Read-only signature summary measures | `show a count or a measure` | **Petition goal**, Signature check, Sheet stack | Check headline signature total and valid rate (`N in 100`) | Yes: `src/routes/(app)/petition/+page.svelte` ("Where you stand summary card", "How many count card" in Viewer mode) |

### Standing Work S4: Clear administrative problems

#### Organizer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Workbook status and rows-to-fix notice | `tell the person something needs attention (notice)` | **Workbook problem**, Campaign | See workbook read errors and count of rows to fix across every signed-in screen | Yes: `src/routes/(app)/+layout.svelte` ("Workbook status line") and `src/routes/home/+page.svelte` ("Workbook read error notice", "Rows to fix count link") |
| Rows to fix and failed writes list | `list records` | **Workbook problem**, Message template | Inspect bad workbook rows by tab and row number, open the workbook to fix them, or dismiss held synced writes | Yes: `src/routes/home/problems/+page.svelte` ("Changes for the workbook card", "Tab problem cards") |
| Needs-you attention card | `tell the person something needs attention (notice)` | **Needs-you item**, Booking, Person, Sheet stack, Sheet run | Act on the single highest-priority exception or set it aside for today | Yes: `src/routes/(app)/schedule/+page.svelte` ("Needs you card") and `src/routes/(app)/petition/sheets/+page.svelte` ("Needs you card") |
| Needs-you grouped exceptions list | `list records` | **Needs-you item**, Booking, Person, Sheet stack, Sheet run | Resolve grouped exceptions (unmatched buddies, dropped bookings, unlinked Sheet log rows, missing reports), set aside, or bring back | Yes: `src/routes/(app)/updates/+page.svelte` ("Needs-you grouped lists", "Set aside for today fold") |
| Recent changes and Undo feed | `list records` | **Change** | Review recorded changes since last visit and reverse any tracked save with `Undo` | Yes: `src/routes/(app)/updates/+page.svelte` ("What happened feed") and `src/routes/(app)/+layout.svelte` ("Action flash toast") |

### Standing Work S5: Set the campaign up

#### Operator

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Sync mode switch | `ask a question or collect input (form)` | **Campaign** | Turn two-way workbook sync on (`mirror` to `synced`) or off (`synced` to `mirror`) | Yes: `src/routes/(app)/settings/+page.svelte` ("Q3 Mode status and workbook forms" `?/sync` and `?/syncoff`, Operator-only) |

#### Organizer

| Panel | Job | What it shows | What the person can do | Exists today? |
|---|---|---|---|---|
| Campaign settings forms | `ask a question or collect input (form)` | **Campaign**, Team member, Petition goal, Drop spot, Person | Toggle visible pages and Petition add-on, add or remove Organizers and Viewers, save Onboarding form URL, set contact details, time zone, goal, and drop spots | Yes: `src/routes/(app)/settings/+page.svelte` ("Q1 Page toggles form", "Q2 Team list and add-member form", "Q3 Mode status and workbook forms", "Q5 Reach contact form", "Q6 Time zone form", "Q7 Signature goal form", "Q8 Petition keepers and runners form") |
| Settings live previews | `present a screen inside an overlay or shell` | **Campaign**, Team member, Petition goal, Drop spot | Preview how each setting changes Organizer, Viewer, and Volunteer screens | Yes: `src/routes/(app)/settings/+page.svelte` ("Q1 Pages preview" through "Q8 Sheets preview") |
| Shareable volunteer links copy block | `hand text out to copy` | **Campaign** | Copy the Sign-up link (`/join/[slug]`) and Sign-up form link (`/join/[slug]/new`) | Yes: `src/routes/(app)/settings/+page.svelte` ("Q4 Shareable volunteer links") |
| Edit message template words and auto-send modes | `ask a question or collect input (form)` | **Message template** | Edit subject and body wording for each email, check fill-ins, and switch automatic emails between `Off`, `Draft`, and `Send` | No: done in the workbook (`Email templates` tab in the Google Sheet. The web app reads and validates templates into `email_template` but has no in-app editor, `docs/primitives/object-map.md` Part B #9) |

---

## Part C. The panel catalog

Each panel type below pairs one job from `docs/primitives/interface-inventory.md` Part 2 with the primary object from Part B.
"Different builds today" counts distinct web-app builds for that job and object in `docs/primitives/interface-inventory.md` Part 2 and Part 3 (`0` means workbook-only or external today).
The 16th inventory job, `move the person somewhere (navigation)`, is page-to-page chrome (top navigation bar, back links, `NextStop` footers) rather than a workflow panel, so 15 of the 16 jobs appear below.

| # | Panel type (job: primary object) | Steps and standing work | Audiences | Uses | Different builds today (from inventory Part 2 and Part 3) |
|---|---|---|---|---|---|
| 1 | `prepare a message to send outside the app: Message` | 3, 5, 6, 7, 9, 10, S1 | Volunteer, Organizer | 7 | 3 (`src/lib/components/MessageCard.svelte`, `/messages/[step=step]` `.one` card, `/people/[key]/call` SMS fold. Automatic sends live in `apps-script/`) |
| 2 | `ask a question or collect input (form): Person` | 1, 2, 4 | Volunteer, Organizer | 5 | 14 (inline forms across `/join/[slug]`, `/join/[slug]/new`, `/v/[token]` usual days, `/people`, `/people/new`, `/people/[key]` 6 cards, `/import` 2 forms, plus external Google Form) |
| 3 | `list records: Person` | 2, 10, 12, S2 | Organizer | 5 | 7 (`person` snippet on `/people` and `/refill`, `/people/call` tiered list, `/petition/runners` ledger, `/pipeline` stop rows, `/week` free and asked lists) |
| 4 | `ask a question or collect input (form): Sheet run` | 5, 10 | Organizer, Runner | 4 | 5 (`/petition/plan`, `/petition/collector`, `/petition/giver`, `/v/[token]` runner finish and stock forms, plus `src/lib/components/BoardCard.svelte` inline forms) |
| 5 | `ask a question or collect input (form): Booking` | 4 | Volunteer, Organizer | 3 | 6 (`src/lib/components/SheetsStep.svelte`, `/v/[token]` finish screen, `/v/[token]/sheets` `src/lib/components/SheetsQuestions.svelte`, `/book` confirm form, `src/lib/components/SheetsForm.svelte`, `/join/[slug]/new` `src/lib/components/OpenSpots.svelte` and `src/lib/components/BuddyQuestion.svelte`) |
| 6 | `show time (calendar, day, week): Shift` | 4, S1, S2 | Volunteer, Organizer | 3 | 4 (`src/lib/components/ShiftCalendar.svelte` shifts mode, `src/lib/components/MonthGrid.svelte`, `/schedule` `.week` grid, `/schedule/open` 14-day table) |
| 7 | `reach someone (contact): Person` | 2, 5, 10 | Organizer | 3 | 2 (`/people/[key]/call` phone card, `src/lib/components/Reach.svelte` used inside `/people/call`, `/petition/sheets`, `/petition/stages`) |
| 8 | `show a count or a measure: Petition goal` | 11, S3 | Organizer, Viewer | 3 | 3 (`/petition` Where you stand card, `/petition` How many count card, `src/lib/components/petition/FactBar.svelte`) |
| 9 | `ask a question or collect input (form): Shift report` | 9 | Volunteer, Organizer | 2 | 5 (`/v/[token]/report` 3 step forms, `src/lib/components/ReportForm.svelte`, `/after` attendance and sheets form) |
| 10 | `ask a question or collect input (form): Place` | S1 | Organizer | 2 | 4 (`src/lib/components/PlaceForm.svelte`, `/places/[key]` add-shift form, `/places` search form, `/week/priorities` form. Workbook handles `◆` and `★` priorities) |
| 11 | `ask a question or collect input (form): Campaign` | S5 | Operator, Organizer | 2 | 7 (Settings Q1, Q2, Q3, Q5, Q6, Q7, Q8 inline forms in `src/routes/(app)/settings/+page.svelte`) |
| 12 | `list records: Sheet stack` | 5, 10 | Organizer | 2 | 8 (`src/lib/components/BoardCard.svelte` 3-column board, `/petition/stages` 7-day list and stage columns board, `/petition/sheets` 5 lists using `entries` snippet and inline lists) |
| 13 | `show one record (one person, one shift, one place): Booking` | 4, 5 | Volunteer | 2 | 2 (`/v/[token]` Booking done screen, `/v/[token]` Your sheets incoming card) |
| 14 | `show one record (one person, one shift, one place): Shift` | 8 | Organizer, Viewer | 2 | 1 (`src/lib/components/DayRow.svelte` on `/schedule`) |
| 15 | `show time (calendar, day, week): Sheet run` | 5, 10 | Runner | 2 | 1 (`src/lib/components/ShiftCalendar.svelte` `kind="runs"` with `src/lib/components/DaySheet.svelte` and `runDay` snippet on `/v/[token]?cal=runs`) |
| 16 | `show a trend or a comparison (chart): Petition goal` | S3 | Organizer, Viewer | 2 | 5 (`src/lib/components/petition/WeekGoalBars.svelte`, `src/lib/components/petition/Gauge.svelte`, `src/lib/components/petition/PaceChart.svelte`, `src/lib/components/petition/PlaceBars.svelte`, `src/lib/components/petition/WeekBars.svelte`) |
| 17 | `offer one action: Booking` | 7, 12 | Volunteer | 2 | 2 (`/v/[token]/cant` cancel confirm view, `/v/[token]` Book your next shift button) |
| 18 | `tell the person something needs attention (notice): Needs-you item` | 9, S4 | Organizer | 2 | 1 (`src/lib/components/NeedsCard.svelte` used on `/schedule` and `/petition/sheets`) |
| 19 | `ask a question or collect input (form): Sheet handoff` | 10 | Organizer | 1 | 3 (`/petition/handoff` details and review forms, `/petition/count` corrected count form) |
| 20 | `ask a question or collect input (form): Sheet stack` | 11 | Organizer | 1 | 0 (done in workbook `Sheet log` columns P and Q) |
| 21 | `ask a question or collect input (form): Signature check` | 11 | Organizer | 1 | 1 (`/petition` Record a check form) |
| 22 | `ask a question or collect input (form): Sheet ask` | 12 | Volunteer | 1 | 1 (`/v/[token]/more` `src/lib/components/SheetsQuestions.svelte` form) |
| 23 | `ask a question or collect input (form): Message template` | S5 | Organizer | 1 | 0 (done in workbook `Email templates` tab) |
| 24 | `list records: Booking` | 8 | Volunteer | 1 | 2 (`/v/[token]` Your shifts list, `/join/[slug]/new` booked summary card. Organizers also see `/people/[key]` Shifts card) |
| 25 | `list records: Place` | S1 | Organizer | 1 | 1 (`/places` Places list) |
| 26 | `list records: Workbook problem` | S4 | Organizer | 1 | 2 (`/home/problems` Changes for the workbook card and Tab problem cards) |
| 27 | `list records: Needs-you item` | S4 | Organizer | 1 | 2 (`/updates` Needs-you grouped lists and Set aside for today fold) |
| 28 | `list records: Change` | S4 | Organizer | 1 | 1 (`/updates` What happened feed) |
| 29 | `show one record (one person, one shift, one place): Person` | 2 | Organizer | 1 | 3 (`/people/[key]` header, `.file` card, and raw workbook row fold) |
| 30 | `show one record (one person, one shift, one place): Place` | S1 | Organizer | 1 | 1 (`/places/[key]` Place header and confirm toggle) |
| 31 | `reach someone (contact): Campaign` | 8 | Volunteer | 1 | 3 (`src/lib/components/ContactFooter.svelte`, `src/lib/components/TurnedOff.svelte`, `src/lib/components/CallDennis.svelte`) |
| 32 | `show a count or a measure: Campaign` | S2 | Organizer | 1 | 1 (`src/lib/components/TodayBoard.svelte`) |
| 33 | `show progress through steps: Person` | 5 | Organizer | 1 | 2 (`src/lib/components/StopStrip.svelte` and `src/lib/components/StopDisc.svelte` on `/people/[key]`, `.track` station bar on `/pipeline`) |
| 34 | `show progress through steps: Booking` | 4 | Volunteer | 1 | 1 (`stepBar` snippet on `/v/[token]`) |
| 35 | `show progress through steps: Shift report` | 9 | Volunteer | 1 | 1 (`stepBar` snippet on `/v/[token]/report`) |
| 36 | `tell the person something needs attention (notice): Shift report` | 9 | Volunteer | 1 | 1 (`.fu-band` follow-up band on `/v/[token]`) |
| 37 | `tell the person something needs attention (notice): Workbook problem` | S4 | Organizer | 1 | 2 (`src/routes/(app)/+layout.svelte` `.status` line, `/home` read error notice) |
| 38 | `filter or switch views: Shift` | 4 | Volunteer | 1 | 2 (`src/lib/components/SwitchBank.svelte` filter bar and inline priority checkbox on `/v/[token]`) |
| 39 | `explain or teach (help text, legend): Campaign` | 1 | Volunteer | 1 | 1 (`/join/[slug]/new` What happens next guide) |
| 40 | `hand text out to copy: Shift` | 8 | Organizer | 1 | 1 (`src/lib/components/CopyBlock.svelte` on `/messages/tomorrow`) |
| 41 | `hand text out to copy: Campaign` | S5 | Organizer | 1 | 1 (`src/lib/components/CopyBlock.svelte` on `/settings` Q4) |
| 42 | `present a screen inside an overlay or shell: Campaign` | S5 | Organizer | 1 | 1 (`src/lib/components/SettingsPreview.svelte`, rendered 8 times on `/settings`) |

**42 panel types cover the whole workflow (77 panel uses across 12 steps and 5 standing work items), and 18 reused panel types account for 53 of those 77 uses.**

---

## Part D. Coverage, both ways

### Steps or standing work with no panel today (or partial coverage)

| Step or standing work | What lacks a web-app panel today | What the person does instead | Would a panel help, or is the current way the point? |
|---|---|---|---|
| Step 1 (Onboarding form) | Full volunteer onboarding intake (address, usual days, help preferences) in `synced` mode | Volunteer fills in an external Google Form that copies into the workbook `People` tab (`/join/[slug]/new` exists only in `moved` mode and omits address and usual days). | A panel would help app-only campaigns keep intake inside the app. While synced, the Google Form already works. |
| Step 2 (Onboarding call) | Calling the new volunteer and setting `People` `Status` to `Onboarding call done` in `synced` mode | Organizer makes a phone call (using `Call a new volunteer` to dial and log contact) and types `Onboarding call done` in the workbook `People` tab. | The phone call is the point and cannot become a form. A one-tap status control that writes `Onboarding call done` would remove the workbook hop. |
| Step 3 (Welcome message) | Sending the automatic Welcome email | Workbook script (`apps-script/welcome/`) drafts or sends it from campaign Gmail once `Onboarding call done` and `Web app link` are set. | Automation is the point, so no per-send screen is needed. A read-only sent-status indicator (already on `/people/[key]`) is enough. |
| Step 5 (Schedule sheet hand-off) | Calling to agree on hand-off, typing "Drop-off/pickup scheduled" (column E) and `Delivered on` (column I) in `synced` mode, and runner delivery runs in `synced` mode | Organizer calls by phone and types dates into workbook `Sheet log` columns E and I. Runners use a workbook filter view in `synced` mode (`docs/handbook.md` line 264). | The phone call is the point for agreeing on time and place. A fast panel to save the agreed date and delivery confirmation (syncing to columns E and I) would remove manual spreadsheet typing. |
| Step 6 ("You're booked") | Sending the automatic confirmation email | Workbook script (`apps-script/emails/` `booked` and `booked-scheduled`, `Off` in the repo's record of 2026-12-10; the Live mode is set in the workbook and may differ), or organizer copies manually from `/messages/confirm` (which omits `booked-scheduled`). | Automation is the point once turned on, so no per-send panel is needed. |
| Step 7 (Day-before reminder) | Sending the automatic day-before reminder | Workbook script (`apps-script/emails/` `reminder`, `Off` in the repo's record of 2026-12-10; the Live mode is set in the workbook and may differ), or organizer copies manually from `/messages/remind`. | Automation is the point once turned on, so no per-send panel is needed. |
| Step 8 (The shift happens) | Doing the shift in the field | Volunteer goes to the place and collects signatures in person. | Field work is the point. Existing shift detail and Today views are enough. |
| Step 9 (After-shift report prompt) | Sending the automatic `How did it go?` prompt email | Workbook script (`apps-script/emails/` `report`, `Off` in the repo's record of 2026-12-10; the Live mode is set in the workbook and may differ), or organizer copies manually from `/messages/after`. | Automation is the point once turned on. The report form itself (`/v/[token]/report`) already has full panel coverage. |
| Step 10 (Signed sheets come back) | Typing `Collected on` (column N) and running runner pickup views in `synced` mode | Organizer types `Collected on` on `Sheet log` in `synced` mode. Runners use a workbook filter view (`moved` mode has `/v/[token]?cal=runs` and receipt buttons). | A quick receipt panel writing `Collected on` and a synced-mode runner list would help protect chain of custody. |
| Step 11 (Count and verify signatures) | Entering per-stack `Signatures counted` (column P) and `Signatures verified` (column Q) | Organizer types counts into workbook `Sheet log` columns P and Q (`/petition` has only the campaign-wide `Record a check` batch form in `moved` mode). | A simple per-stack count and verify panel would let organizers finish Step 11 without opening the workbook. |
| Standing Work S1 (Plan places and priorities) | Marking priority places (`◆`) and dated priority shifts (`★`), and editing places in `synced` mode | Organizer ticks `Places` `Priority` and toggles `Priority data` in the workbook (`/week/priorities` saves 4 unused slots). | A panel would help, because `moved` campaigns today have no working way to set `★` or `◆` priorities. |
| Standing Work S5 (Message words and modes) | Editing `Email templates` wording and `Off`, `Draft`, `Send` modes | Organizer edits the workbook `Email templates` tab directly. | A panel would help any campaign that runs without a Google Sheet. |

In short, 6 workflow steps have no web-app panel for their primary action today: **Step 1** (external Google Form in `synced` mode), **Step 3** (automatic Welcome script), **Step 6** (automatic confirmation script), **Step 7** (automatic reminder script), **Step 8** (field work in person), and **Step 11** (per-stack count and verify in workbook `Sheet log` columns P and Q).

### All 53 screens from the inventory's Part 1

Every route page from `docs/primitives/interface-inventory.md` Part 1 (Pages 1 to 53), mapped to the workflow step or standing work it serves, or `none` with one category (`set-up`, `sign-in`, `legal`, `import or export`, `leftover`).

| # | Screen and route | File | Serves | Category (if `none`) |
|---|---|---|---|---|
| 1 | Landing page (`/`) | `src/routes/+page.svelte` | none | sign-in |
| 2 | Privacy policy (`/privacy`) | `src/routes/privacy/+page.svelte` | none | legal |
| 3 | Terms of use (`/terms`) | `src/routes/terms/+page.svelte` | none | legal |
| 4 | Not added yet (`/sign-in/not-added`) | `src/routes/sign-in/not-added/+page.svelte` | none | sign-in |
| 5 | Operator admin (`/admin`) | `src/routes/admin/+page.svelte` | none | set-up |
| 6 | Group home (`/home`) | `src/routes/home/+page.svelte` | none | set-up |
| 7 | Connect workbook (`/home/connect`) | `src/routes/home/connect/+page.svelte` | none | set-up |
| 8 | Rows to fix (`/home/problems`) | `src/routes/home/problems/+page.svelte` | S4 | |
| 9 | Schedule (`/schedule`) | `src/routes/(app)/schedule/+page.svelte` | Step 8, S1, S2, S3, S4 | |
| 10 | Open spots, 14 days (`/schedule/open`) | `src/routes/(app)/schedule/open/+page.svelte` | S2 | |
| 11 | Updates (`/updates`) | `src/routes/(app)/updates/+page.svelte` | Step 9, S4 | |
| 12 | Put someone somewhere (`/book`) | `src/routes/(app)/book/+page.svelte` | Step 4, S2 | |
| 13 | Refill a spot (`/refill`) | `src/routes/(app)/refill/+page.svelte` | S2 | |
| 14 | After a shift (`/after`) | `src/routes/(app)/after/+page.svelte` | Step 9 | |
| 15 | Export spreadsheet (`/export`) | `src/routes/(app)/export/+page.svelte` | none | import or export |
| 16 | Bring in a list (`/import`) | `src/routes/(app)/import/+page.svelte` | none | import or export |
| 17 | People (`/people`) | `src/routes/(app)/people/+page.svelte` | Step 2, S2 | |
| 18 | Add a person (`/people/new`) | `src/routes/(app)/people/new/+page.svelte` | Step 1, Step 4 (`moved` mode fallback) | |
| 19 | Who to call (`/people/call`) | `src/routes/(app)/people/call/+page.svelte` | S2 | |
| 20 | Person detail (`/people/[key]`) | `src/routes/(app)/people/[key]/+page.svelte` | Steps 2, 4, 5, 9, 10, 12 | |
| 21 | Call a new volunteer (`/people/[key]/call`) | `src/routes/(app)/people/[key]/call/+page.svelte` | Step 2 | |
| 22 | Enter volunteer's report (`/people/[key]/report`) | `src/routes/(app)/people/[key]/report/+page.svelte` | Step 9 | |
| 23 | Answer sheets for volunteer (`/people/[key]/sheets`) | `src/routes/(app)/people/[key]/sheets/+page.svelte` | Step 4 | |
| 24 | Places (`/places`) | `src/routes/(app)/places/+page.svelte` | S1 | |
| 25 | Add a place (`/places/new`) | `src/routes/(app)/places/new/+page.svelte` | S1 | |
| 26 | Place detail (`/places/[key]`) | `src/routes/(app)/places/[key]/+page.svelte` | S1 | |
| 27 | Messages (`/messages`) | `src/routes/(app)/messages/+page.svelte` | Steps 4, 6, 7, 9 (manual fallback) | |
| 28 | Message step queue (`/messages/[step=step]`) | `src/routes/(app)/messages/[step=step]/+page.svelte` | Steps 4, 6, 7, 9 (manual fallback) | |
| 29 | Send scheduling link (`/messages/link`) | `src/routes/(app)/messages/link/+page.svelte` | none | leftover |
| 30 | Tomorrow as a text (`/messages/tomorrow`) | `src/routes/(app)/messages/tomorrow/+page.svelte` | Step 8 (organizer summary) | |
| 31 | This week's plan (`/week`) | `src/routes/(app)/week/+page.svelte` | S1, S2 | |
| 32 | Email the week (`/week/email`) | `src/routes/(app)/week/email/+page.svelte` | S1 (leadership summary) | |
| 33 | Set the priorities (`/week/priorities`) | `src/routes/(app)/week/priorities/+page.svelte` | none | leftover |
| 34 | Petition progress (`/petition`) | `src/routes/(app)/petition/+page.svelte` | Step 11, S3 | |
| 35 | Who has sheets (`/petition/sheets`) | `src/routes/(app)/petition/sheets/+page.svelte` | Steps 5, 10 | |
| 36 | Runners (`/petition/runners`) | `src/routes/(app)/petition/runners/+page.svelte` | Step 10 (and Step 5 stock) | |
| 37 | Every stack, by stage (`/petition/stages`) | `src/routes/(app)/petition/stages/+page.svelte` | Steps 5, 10, 11 | |
| 38 | Plan a delivery or pickup (`/petition/plan`) | `src/routes/(app)/petition/plan/+page.svelte` | Steps 5, 10 | |
| 39 | Log a handoff (`/petition/handoff`) | `src/routes/(app)/petition/handoff/+page.svelte` | Step 10 | |
| 40 | Set collector or collection time (`/petition/collector`) | `src/routes/(app)/petition/collector/+page.svelte` | Step 10 | |
| 41 | Assign sheet giver (`/petition/giver`) | `src/routes/(app)/petition/giver/+page.svelte` | Step 5 | |
| 42 | Resolve sheet count (`/petition/count`) | `src/routes/(app)/petition/count/+page.svelte` | Step 10 | |
| 43 | Pipeline (`/pipeline`) | `src/routes/(app)/pipeline/+page.svelte` | Steps 2, 5, 9, 10, 12 | |
| 44 | Settings (`/settings`) | `src/routes/(app)/settings/+page.svelte` | S5 | |
| 45 | Move over (`/settings/move`) | `src/routes/(app)/settings/move/+page.svelte` | none | set-up |
| 46 | Sign-up finder (`/join/[slug]`) | `src/routes/(public)/join/[slug]/+page.svelte` | Step 4, Step 12 | |
| 47 | New volunteer sign-up form (`/join/[slug]/new`) | `src/routes/(public)/join/[slug]/new/+page.svelte` | Step 1, Step 4 (`moved` mode) | |
| 48 | Old runner link (`/r/[token]`) | `src/routes/(public)/r/[token]/+page.svelte` | none | leftover |
| 49 | Volunteer Scheduling Page (`/v/[token]`) | `src/routes/(public)/v/[token]/+page.svelte` | Steps 4, 5, 7, 8, 9, 10, 12 | |
| 50 | Can't make it (`/v/[token]/cant`) | `src/routes/(public)/v/[token]/cant/+page.svelte` | Step 7 | |
| 51 | More sheets (`/v/[token]/more`) | `src/routes/(public)/v/[token]/more/+page.svelte` | Step 8, Step 12 | |
| 52 | After-shift report (`/v/[token]/report`) | `src/routes/(public)/v/[token]/report/+page.svelte` | Step 9 | |
| 53 | Booked shift petition sheets (`/v/[token]/sheets`) | `src/routes/(public)/v/[token]/sheets/+page.svelte` | Step 4 | |

Summary of screens serving no workflow step or standing work (**13 of 53**): 2 `sign-in` (`/`, `/sign-in/not-added`), 2 `legal` (`/privacy`, `/terms`), 4 `set-up` (`/admin`, `/home`, `/home/connect`, `/settings/move`), 2 `import or export` (`/export`, `/import`), and 3 `leftover` (`/messages/link`, `/week/priorities`, `/r/[token]`).

---

## Part E. Fixed at set-up, or changed day to day

**Status: Lead session reading, not a settled rule.**
Column 4 draws from `docs/primitives/primitive-evidence.md` Part D ("What a campaign can already change").

| Step or standing work | Fixed at set-up by Plateworks | Changed day to day by organizers | What a campaign can already change in code today |
|---|---|---|---|
| Step 1 (Onboarding form) | Whether onboarding uses an external form or an in-app form, the fields asked, and the incoming `People` `Status` values. | Reviewing new sign-ups and updating a person's details if they change. | Onboarding form URL (`org.setup_form_url` in Settings Q3) and `People` `Onboarding form on file` values (`src/lib/workbook/shape.ts` lines 11 to 24). |
| Step 2 (Onboarding call) | Call-outcome buttons, onboarding `Status` list, review-gate rule, and default opening script. | Logging calls, notes, follow-up reminders, `Good to know` tags, and marking calls done or reviewed. | Team member display name shown in call script (`member.name`), `reviewed_at` (`?/reviewed`), `label` / `person_label` tags (`?/label`), `People` `Status` in workbook. |
| Step 3 (Welcome message) | Which `People` `Status` triggers the Welcome email, required `{your link}` fill-in, and delivery channel. | The words inside the Welcome email and whether the mode is `Off`, `Draft`, or `Send`. | `Email templates` `welcome` subject, body, `[bracketed]` held lines, `welcome mode`, and `from address` (`apps-script/welcome/Core.js` lines 104 to 120, `email_template` table). |
| Step 4 (Book a shift) | Whether the Sheets step and last-hour cutoff are on, the buddy Yes/No prompt, area/ward filter list, and `Tentative` versus `Confirmed` status rules. | Booking or moving volunteers by phone, entering sheets answers, and matching requested buddies. | `org.petition_on` (Settings Q1), `org.print_own` (Settings Q8, wired on `/join/[slug]/new` and `SheetsForm`), `org.time_zone` (Settings Q6), `person.usual_days` and `usual_times`, `person.wants_buddy`, `person.requested_buddy`. |
| Step 5 (Schedule sheet hand-off) | Whether petition sheets are on, custody stage names, overdue thresholds, and which date confirms a `Tentative` shift. | Assigning runners or drop spots, setting hand-off dates and `When and where`, and marking deliveries done. | `org.drop_spots` (up to 5 drop spots and Petition Keepers in Settings Q8), `person.can_run_sheets` (Runner toggle on `/people/[key]`), `org.runner_pool` (DB-only flag, no UI yet), `Sheet log` column E and I dates. |
| Step 6 ("You're booked") | Which booking statuses trigger `booked` versus `booked-scheduled` and which fill-ins each allows. | The wording of both confirmation emails, `[bracketed]` pre-shift instructions, and `booked mode` (`Off`, `Draft`, `Send`). | `Email templates` `booked` and `booked-scheduled` rows (`email_template` table, `apps-script/emails/Core.js` lines 34 to 45), `message_sent` sent/dismissed marks in `/messages`. |
| Step 7 (Day-before reminder) | Reminder lead window (24-hour late-booking skip, confirmed-only rule) and cancel or swap rules. | Reminder wording, reminder send time (default 5 pm), and `reminder mode` (`Off`, `Draft`, `Send`). | `Email templates` `reminder` row, `reminder time` and `reminder mode` in workbook (`apps-script/emails/Core.js` line 74), `message_sent` marks in `/messages`. |
| Step 8 (The shift happens) | Shift-start lock rule, Viewer short-name privacy rule, and day-of contact footer layout. | Last-minute reassignments or cancellations on `/schedule`, and copying tomorrow's text roster. | `member.sees_private` (Settings Q2), `place.to_confirm` (`/places/[key]`), `event.private` (`/places/new`). (Day-of footer contact is still hardcoded in `src/lib/schedule/contact.ts`.) |
| Step 9 (After-shift report) | Report wizard steps, report lock rule, fresh-start cutoff date (`REPORTS_FROM`), and whether petition fields show. | Report prompt wording, `report mode`, report send time, and entering missing reports after phone calls. | `org.petition_on` (hides signature/return fields), `Email templates` `report` row and `report time` (`apps-script/emails/Core.js` line 81), `org.drop_spots` choices. |
| Step 10 (Signed sheets come back) | Custody stages (`Due for pickup` to `Collected`), runner stock ledger rules, and count-conflict rule. | Naming collectors, setting pickup dates and `When and where`, recording receipts, and resolving count disagreements. | `org.drop_spots` keepers, `person.can_run_sheets`, `goal.overdue_days` / `home_setting.overdue_days`, `member.pipeline_view` (`highlights` or `board`). |
| Step 11 (Count and verify) | Whether `Counted` and `Verified` stages and verification checks are enabled, and deduplication by `Stack ID`. | Typing per-stack counted and verified numbers, and logging verification check batches. | Workbook `Sheet log` P and Q cells, `Home` `Verified through` date, and `/petition` `?/check` (`signature_batch`, `moved` mode only). |
| Step 12 (Additional shift) | Loop-back rule (Stop 7 to Stop 2 for 14 days) and top-up `Sheet ask` flow. | Calling Stop 7 volunteers and fulfilling extra blank sheet asks. | `org.petition_on` (enables `/v/[token]/more`). |
| S1 (Places, shifts, priorities) | Unified `Place` (`regular` or `one-time`) model, 4-week shift generation horizon, and `◆` versus `★` priority rules. | Adding or archiving places, changing hours and spot counts, toggling `Place to be confirmed`, toggling `◆` and `★` priorities, and editing weekly staff email recipients. | `place.send_volunteers` / `event.bookable` (workbook), `place.priority` / `priority_star` (workbook), `place.to_confirm`, `event.private`, `shift_rule` (`moved` mode), `week_recipient` (`/week/email`), `priority.notes` (`/week/priorities`). |
| S2 (Fill unassigned shifts) | Fit-ranking tiers and 14-day open-spots window. | Calling volunteers from Who to call and Refill, booking them, or leaving a spot open. | `snooze` (`Leave this spot open` on `/refill`), `person.archived`, `person.volunteer_prospect` (workbook), `label` tags. |
| S3 (Watch the goal) | Chart types (gauge, weekly bars, pace chart, top places, 7-day forecast) and Viewer read-only scope. | Signature goal, deadline, weekly goal, overdue days, and external source tallies (`Home data`). | `goal` (Settings Q7) and `home_setting` (`Home data` tab, overrides `goal` while workbook is read), `count_source` and `count_change` (workbook). |
| S4 (Clear problems) | Workbook validation rules (`25` problem kinds), partial-sort write guard, and Undo batching. | Fixing rows in the workbook, dismissing held writes, setting Needs-you items aside, and clicking `Undo`. | `snooze` (`Set aside for today` / `Bring back`), `sheet_write.dismissed_at`, `member.updates_seen_at`, `change` Undo. |
| S5 (Set the campaign up) | Available page list (`src/lib/pages.ts`), operating modes (`mirror`, `synced`, `moved`), and fixed `ALWAYS_ON_PAGES`. | Turning hideable pages on or off, managing Organizers and Viewers, updating contact details, time zone, onboarding URL, and message words. | `org.hidden_pages`, `org.petition_on`, `member` add/rename/private/remove, `org.contact_*`, `org.time_zone`, `org.setup_form_url`, `org.mode` (`mirror`/`synced` Operator-only, `moved` via `/settings/move`). |

---

## Part F. A second workflow (no petition sheets)

`src/lib/schedule/pipeline.ts` lines 32 to 39 defines a five-stop workflow (`STOPS_NO_PETITION`) when `org.petition_on` is `false`:
1. `Volunteer signed up` (`give them a spot`)
2. `Volunteer assigned` (`check in`)
3. `Volunteer committed` (`they're going to the shift; we need their after-shift report`)
4. `After action report` (`their report`)
5. `Report in` (`book them again`)

The table below shows what the code keeps, drops, or changes when `org.petition_on` is `false`.

| Step or standing work | Shorter workflow in code | What changes in code | Part C panel types kept, dropped, or changed |
|---|---|---|---|
| Step 1 (Onboarding form) | **Keep** | Unchanged. | Keeps `ask a question or collect input (form): Person` and `explain or teach (help text, legend): Campaign`. |
| Step 2 (Onboarding call) | **Keep** | Unchanged. Stop 1 stays `Volunteer signed up` (`src/lib/schedule/pipeline.ts` line 34). | Keeps `list records: Person`, `show one record: Person`, `reach someone (contact): Person`, `ask a question or collect input (form): Person`. |
| Step 3 (Welcome message) | **Keep** | Unchanged (`apps-script/welcome/`). | Keeps `prepare a message to send outside the app: Message`. |
| Step 4 (Book a shift) | **Change** | Drops Sheets step (`needsSheets = false`, `src/routes/(public)/v/[token]/+page.server.ts` line 106), drops last-hour refusal (line 101), returns 404 on `/v/[token]/sheets` (`src/routes/(public)/v/[token]/sheets/+page.server.ts` line 51), hides sheets section on `/join/[slug]/new` and `/people/[key]`. Keeps calendar, filters, buddy question (asked on Finish your booking), `/book`, usual days. | Keeps all 6 Step 4 panel types. `ask a question or collect input (form): Booking` and `show one record: Booking` drop sheet fields. |
| Step 5 (Schedule sheet hand-off) | **Drop** (replaced by simple check-in) | `STOPS_NO_PETITION` drops Stop 3 (`Sheets assigned`) and moves Stop 2 (`Volunteer assigned`) to Stop 3 (`Volunteer committed`) on `next.state === 'confirmed'` (`src/lib/schedule/pipeline.ts` lines 35, 443). `Pipeline` drops Highlights and the 3-column handoff board (`src/routes/(app)/pipeline/+page.server.ts` line 67). Runner `Sheet runs` tab turns off (`src/routes/(public)/v/[token]/+page.server.ts` line 404). | **Drops** `list records: Sheet stack`, `ask a question or collect input (form): Sheet run`, `show time: Sheet run`. Keeps `show progress through steps: Person` (5 stops) and `reach someone (contact): Person`. |
| Step 6 ("You're booked") | **Change** | Drops `booked-scheduled` and `{sheets line}`. Keeps core confirmation email (`src/lib/server/app/outbox.ts` line 397). | Keeps `prepare a message to send outside the app: Message` (without sheets copy). |
| Step 7 (Day-before reminder) | **Change** | Drops `{sheets line}` (`src/lib/server/app/outbox.ts` line 124). Keeps reminder and `/v/[token]/cant`. | Keeps `prepare a message to send outside the app: Message` and `offer one action: Booking`. |
| Step 8 (The shift happens) | **Change** | `Your shifts` hides sheets line and sheets buttons (`src/routes/(public)/v/[token]/+page.svelte` lines 555, 568) and shows plain `Booked` tag. `/v/[token]/more` returns 404 (`src/routes/(public)/v/[token]/more/+page.server.ts` line 24). (Note: `src/lib/schedule/ics.ts` line 26 still prefixes `"Petition shift: "`.) | Keeps `list records: Booking`, `reach someone (contact): Campaign`, `show one record: Shift`, `hand text out to copy: Shift`. |
| Step 9 (After-shift report) | **Change** | Follow-up band changes heading to `"How did your shift at <place> go?"` and button to `Send shift report` (`src/routes/(public)/v/[token]/+page.server.ts` line 215). `src/routes/(public)/v/[token]/report/+page.server.ts` lines 73, 107, and 137 and `src/routes/(app)/after/+page.server.ts` line 74 hide signature count and sheet-return fields, keeping attendance, alternate place, place rating, note, and place suggestion. | Keeps all 5 Step 9 panel types (`Message`, `notice: Shift report`, `show progress: Shift report`, `form: Shift report`, `notice: Needs-you item`). Report forms drop petition fields. |
| Step 10 (Signed sheets come back) | **Drop** | `STOPS_NO_PETITION` drops Stop 6 (`Sheet return planned`). `/petition` and all 8 sub-routes redirect to `/schedule` (`src/lib/pages.ts` line 36, `src/routes/(app)/+layout.server.ts` line 16). Runner tab turns off. | **Drops** `list records: Sheet stack`, `ask a question or collect input (form): Sheet run`, `ask a question or collect input (form): Sheet handoff`, `show time: Sheet run`. |
| Step 11 (Count and verify) | **Drop** | No signature counting or verification. `/petition` redirects to `/schedule`. | **Drops** `ask a question or collect input (form): Sheet stack`, `ask a question or collect input (form): Signature check`, `show a count or a measure: Petition goal`. |
| Step 12 (Additional shift) | **Change** | Stop 5 (`Report in`, `next: 'book them again'`, `src/lib/schedule/pipeline.ts` line 38) loops back to Stop 2. `/v/[token]/more` turns off. | **Drops** `ask a question or collect input (form): Sheet ask`. Keeps `offer one action: Booking` and `list records: Person`. |
| S1 (Places, shifts, priorities) | **Keep** | Unchanged. | Keeps all 5 S1 panel types. |
| S2 (Fill unassigned shifts) | **Change** | `TodayBoard` drops the signature line and 3 petition tiles (`runs`, `overdue`, `still-out`, `src/lib/server/app/today.ts` lines 53 to 64, 81 to 82). Keeps `call`, `new`, `open`, `priority`, `phone`, `fix`. | Keeps all 3 S2 panel types (`show a count: Campaign`, `show time: Shift`, `list records: Person`). |
| S3 (Watch the goal) | **Drop** | `Petition` tab disappears for Organizers and Viewers (`src/lib/pages.ts` line 36). `signatureLine` returns `null`. | **Drops** `show a trend or a comparison (chart): Petition goal` and `show a count or a measure: Petition goal`. |
| S4 (Clear problems) | **Change** | Drops petition Needs-you kinds (`sheets`, `collect`, `coming`, `petition`, `sheetlog`). Keeps booking, report, buddy, and workbook problems. | Keeps all 5 S4 panel types. |
| S5 (Set the campaign up) | **Change** | Settings Q7 (Signature goal) and Q8 (Petition sheets) show `"Paused: Petition is off"` (`src/routes/(app)/settings/+page.svelte` lines 621, 695). Keeps Q1 to Q6 and message templates. (Note: `src/lib/schedule/steps.ts` line 7 still titles Messages Step 1 `"Before Booking: Send Onboarding Form, Ask About Sheets"` even when `sheetsOffers` returns `[]`.) | Keeps all 4 S5 panel types. |

**Test result:** Switching to the five-stop workflow drops 4 steps or standing work items (Steps 5, 10, 11, and S3) and drops exactly **9 petition-only panel types** from Part C (those whose primary object is `Sheet stack`, `Sheet run`, `Sheet handoff`, `Sheet ask`, `Petition goal`, or `Signature check`). The remaining **33 core panel types** cover the entire shorter workflow with no new panel types needed.

---

## Part G. The objects each step needs

Rows are all 19 objects carded in `docs/primitives/object-map.md` Part B (11 Core, 8 Add-on).
An `X` marks a step or standing work item where a Part B panel shows or changes that object.
The rightmost column tests the lead session's candidate smaller set of five things (**Person**, **Place**, **Commitment**, **Hand-off**, **Step**) and is marked **Candidate, not decided**.

| # | Object (bucket) | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | S1 | S2 | S3 | S4 | S5 | Candidate smaller set (Candidate, not decided) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | **Campaign** (Core) | X | | X | X | | | | X | | | | | X | X | | X | X | **Does not fit any of the five.** Workspace container holding settings, time zone, mode, visible pages, and contact info. |
| 2 | **Team member** (Core) | | | | | X | | | | | X | | | | | | | X | **Does not fit any of the five.** Signed-in Google auth account and Organizer or Viewer role (overlaps with **Person** only when an organizer is also a runner). |
| 3 | **Person** (Core) | X | X | X | X | X | X | X | X | X | X | | X | | X | | X | X | **Person.** Direct fit (volunteer, prospect, runner). |
| 4 | **Place** (Core) | | | | X | | X | X | X | X | | | | X | X | X | | | **Place.** Direct fit (regular location or one-time event). |
| 5 | **Shift** (Core) | | | | X | | X | X | X | X | | | X | X | X | X | | | **Commitment** (partial). Holds unfilled place-and-time capacity (`spots`) before any person commits. Sits between **Place**'s schedule and **Commitment**. |
| 6 | **Booking** (Core) | | | | X | X | X | X | X | X | | | X | X | X | | X | | **Commitment.** Direct fit (person, place, time moving from soft/Tentative to firm/Confirmed to done/Went or Cancelled). |
| 7 | **Shift report** (Core) | | | | | | | | | X | X | | X | X | | | | | **Commitment.** Direct fit ("done with its result": attendance, signatures, place rating). |
| 8 | **Message** (Core) | | | X | | X | X | X | | X | X | | | X | | | | | **Step.** Direct fit ("the words to say" produced for a step). |
| 9 | **Message template** (Core) | | | X | | | X | X | | X | | | | X | | | X | X | **Step.** Direct fit (reusable "words to say" configured on a step). |
| 10 | **Needs-you item** (Core) | | | | | | | | | X | | | | | | | X | | **Step.** Direct fit ("whose move" and "the one action that finishes it" when waiting on an organizer). |
| 11 | **Change** (Core) | | | | | | | | | | | | | | | | X | | **Does not fit any of the five.** Cross-cutting audit log and Undo mechanism across edits. |
| 12 | **Sheet stack** (Petition) | | | | X | X | | | X | | X | X | | | X | X | X | | **Hand-off** (partial). Custody chain fits **Hand-off**, but post-collection `Counted` and `Verified` signature tallies do not. |
| 13 | **Sheet run** (Petition) | | | | | X | | | | | X | | | | | | X | | **Hand-off.** Direct fit (planned transfer of blank or signed sheets from one named person to another). |
| 14 | **Sheet handoff** (Petition) | | | | | X | | | | X | X | X | | | | X | | | **Hand-off.** Direct fit (completed transfer of a count of sheets between named people). |
| 15 | **Sheet ask** (Petition) | | | | | X | | | | | | | X | | | | | | **Hand-off.** Direct fit (volunteer request that opens a blank-sheet Hand-off). |
| 16 | **Drop spot** (Petition) | | | | X | X | | | | X | X | | | | | | | X | **Place.** Direct fit (a custody location, paired with a Petition Keeper). |
| 17 | **Petition goal** (Petition) | | | | | | | | | | | X | | | | X | | X | **Does not fit any of the five.** Campaign target, deadline, weekly pace target, and external tally ledger. |
| 18 | **Signature check** (Petition) | | | | | | | | | | | X | | | | X | | | **Does not fit any of the five.** Verification sample batch (checked versus valid signatures) for valid-rate math. |
| 19 | **Workbook problem** (Sync) | | | | | | | | | | | | | | X | | X | | **Does not fit any of the five.** External Google Sheet read-validation or outbox write failure. |

### Objects used by no step

- **Objects used by neither the 12 workflow steps nor the 5 standing work items:** none (all 19 objects appear in at least one Part B panel).
- **Objects used by no workflow step 1 to 12 (standing work only):** 2 objects, **Change** (S4 Undo feed only) and **Workbook problem** (S2 Today board and S4 Rows to fix only).

### Objects that do not fit the five-thing candidate set

Six of the 19 objects do not fit any of the five candidate things (**Person**, **Place**, **Commitment**, **Hand-off**, **Step**), plus two partial fits (**Shift** open capacity before a person commits, and the `Counted`/`Verified` end of **Sheet stack**). The six non-fits split into two distinct non-workflow layers:

- **Workspace and platform layer (4):** **Campaign**, **Team member**, **Change**, **Workbook problem**.
- **Goal and verification layer (2):** **Petition goal**, **Signature check**.

---

## Part H. Corrections, doubts and questions for Dom

### Corrections to earlier primitives documents

1. **`docs/primitives/object-map.md` Part B #9 (lines 326, 335) and `docs/primitives/primitive-evidence.md` Part D (line 1027):** Both state that `Email templates` `booked-scheduled` renders on `/messages` and `/messages/[step=step]`. In code, `src/lib/schedule/templates.ts` lines 39 to 45 parses and validates `booked-scheduled`, but `src/lib/server/app/outbox.ts` lines 190 and 397 only ever render `templates.booked`. Only `apps-script/emails/Core.js` line 769 uses `booked-scheduled`. Similarly, `welcome` and `generic-link` are read into `email_template` but never rendered on `/messages`.
2. **`docs/primitives/interface-inventory.md` Part 2 (line 1251):** Under `reach someone (contact)`, Part 2 lists `src/lib/components/CallDennis.svelte` only on `/v/[token]/sheets`, omitting the two other call sites on `/v/[token]` (`src/routes/(public)/v/[token]/+page.svelte` line 144 and `src/lib/components/SheetsStep.svelte` line 80).

### Panels unsure how to classify

- **Automatic outbound messages (Steps 3, 6, 7, and the Step 9 prompt):** Because the 16 inventory jobs come from a web app that sends no email, no job literally means "send an automatic message". This map places them under `prepare a message to send outside the app: Message` so manual and automatic outbound messages share one panel type, rather than splitting them into `notice`.
- **Compound public cards (`Booking done screen` and `Your sheets incoming card` on `/v/[token]`):** Both mix record display, status notices, and action buttons (also noted in `docs/primitives/primitive-evidence.md` Part A row 1). This map keeps Inventory Part 1's job (`show one record: Booking`) so Part C's build counts stay aligned with the inventory.
- **Schedule summary helpers (`/messages/tomorrow` and `/week/email`):** Neither is named in the 12 steps or 5 standing work items, yet both are documented in `docs/handbook.md` lines 32 and 77. This map places `/messages/tomorrow` under Step 8 and `/week/email` under S1 instead of marking them `leftover`.
- **Booking-time sheets forms (Step 4 Volunteer `Sheets and buddy questions form` and Organizer `Answer sheets for volunteer form`):** Both touch `Booking`, `Person`, and `Sheet stack`. This map assigns `Booking` as their primary object so all booking-time forms group under one panel type.

### Questions for Dom

1. **Should automatic outbound messages (Steps 3, 6, 7, and the Step 9 prompt) become a first-class panel/step capability with a delivery mode (`manual copy`, `draft`, `auto send`), or stay outside the app in external scripts?**
   - **Recommendation:** Model outbound messages as one **Step** message primitive with a per-campaign delivery mode (`manual copy`, `draft`, or `auto send`) instead of keeping "app sends no email" as a hard architecture boundary.
   - **Benefit of fixing:** Four of the 12 settled steps are automatic messages, and unifying manual `/messages` with automatic sending eliminates the drift already visible between `src/lib/server/app/outbox.ts` and `apps-script/emails/Core.js`.
   - **Cost of fixing:** Adding a mail sender integration and per-step mode switch in the fresh app.
   - **Risk of not fixing:** Every new campaign needs separate Google Apps Script installation, triggers, and duplicate template rules outside the web app.
   - **Decided (Dom, 2026-12-13):** Yes, in the app. The next app sends its own messages, with manual copy, draft or auto send set for each step. The current app is unchanged: it still sends no email, and the workbook scripts stay through this campaign.

2. **Should the fresh kit treat the organizers' 12-step workflow as the reference model instead of the code's 7 Pipeline stops?**
   - **Recommendation:** Adopt the organizers' 12 steps as the reference workflow and drop the separate pre-shift check-in confirmation between Pipeline Stops 3 and 4.
   - **Benefit of fixing:** Matches how Lea and Dennis actually work (onboarding call -> automatic Welcome -> booking -> hand-off date confirms the shift -> report -> collect -> count and verify) and removes an unused confirmation gate.
   - **Cost of fixing:** Updating stop definitions and progress indicators in the fresh app to cover onboarding calls and count/verify.
   - **Risk of not fixing:** Organizers keep seeing Pipeline statuses (`Has sheets, not confirmed`) and next-step prompts that disagree with `Shifts` `Status` and `Sheet log`.

3. **Should the five-thing candidate object set (`Person`, `Place`, `Commitment`, `Hand-off`, `Step`) be paired with two explicit non-workflow layers (Workspace and Goal/Verification) rather than squeezing all 19 objects into five?**
   - **Recommendation:** Keep the five candidate things for the day-to-day volunteer workflow and define two small companion layers: Workspace (`Campaign`, `Team member`, `Change`, `Workbook problem`) and Goal/Verification (`Petition goal`, `Signature check`).
   - **Benefit of fixing:** Keeps the 5 workflow objects crisp and honest while giving setup, auth, Undo, goals, and verification clear homes.
   - **Cost of fixing:** Two small extra contracts outside the five core workflow objects.
   - **Risk of not fixing:** Forcing goals, verification samples, or Google auth into `Step` or `Hand-off` muddies every primitive contract.

4. **Should Steps 2, 5, 10, and 11 stay workbook-only for status and count writes while `synced`, or get quick in-app panels in the current campaign?**
   - **Recommendation:** Leave `Onboarding call done`, "Drop-off/pickup scheduled", `Delivered on`, `Collected on`, `Signatures counted`, and `Signatures verified` workbook-only for the current synced campaign, and build them as standard form panels in the fresh app-only version.
   - **Benefit of leaving them in the current campaign:** Avoids disrupting Lea and Dennis's live spreadsheet habits and email triggers mid-campaign.
   - **Cost of fixing now:** New outbox sync writers, write-guard checks, and live workbook retraining.
   - **Risk of not fixing in the fresh app:** An app-only campaign without a workbook cannot finish Steps 2, 5, 10, or 11.
   - **Decided (Dom, 2026-12-13):** The future web app removes the spreadsheet from the workflow completely. So every workbook-only write in Part D needs an in-app panel there, and the next app has no workbook reader, no sync and no `Workbook problem` object. The current campaign is unchanged: its organizers stay in the workbook.

5. **Should `/messages` (`src/lib/server/app/outbox.ts`) be brought into parity with `apps-script/emails/Core.js` (`booked-scheduled`, skipping `Tentative` on confirmations and reminders, and hiding `"Ask About Sheets"` in Step 1 when `petition_on` is false)?**
   - **Recommendation:** Fix the `Before Booking` title when `petition_on` is false, and fix `src/lib/server/app/outbox.ts` parity only if organizers plan to send shift emails from `/messages` instead of turning on the workbook script.
   - **Benefit of fixing:** Prevents `/messages` from offering a confirmation or reminder to a `Tentative` shift or showing petition wording to a non-petition group.
   - **Cost of fixing:** One small PR touching `src/lib/schedule/steps.ts` and `src/lib/server/app/outbox.ts` plus unit tests.
   - **Risk of not fixing:** Low while the current campaign uses the workbook script, but confusing if an organizer opens `/messages` manually.

6. **Should the 3 leftover screens (`/messages/link`, `/week/priorities`, `/r/[token]`) and 2 summary screens (`/messages/tomorrow`, `/week/email`) be omitted from the fresh kit's default setup?**
   - **Recommendation:** Omit the 3 leftovers from the fresh kit, and offer tomorrow-text and weekly-summary messages only as optional panels fitted if a campaign asks for them.
   - **Benefit of fixing:** Shrinks the default surface area and removes dead UI (such as `/week/priorities`'s ignored 4 slots).
   - **Cost of fixing:** Zero during setup. Adding a summary message panel later takes one template.
   - **Risk of not fixing:** Carrying retired routes forward adds screens organizers keep asking to remove.

---

## Part I. Coverage check

All counts verified on 2026-12-13 at commit `9821a423` (`git rev-parse --short HEAD`).

| Check | Expected | Found in this doc | Difference | Command used |
|---|---|---|---|---|
| Workflow steps in Part A versus Step sections in Part B | 12 | 12 | 0 | Python check parsing Part A numbered rows (`1` to `12`) and `### Step N:` headings in Part B |
| Standing work items in Part A versus Standing Work sections in Part B | 5 | 5 | 0 | Python check parsing Part A `S1` to `S5` rows and `### Standing Work SN:` headings in Part B |
| Distinct `(job: primary object)` panel types in Part B versus Part C rows | 42 | 42 | 0 | Python check aggregating every Part B table row's `(Job, first bold object)` and comparing against Part C rows and sums (77 uses total) |
| Screens in `docs/primitives/interface-inventory.md` Part 1 versus rows in Part D screen table | 53 | 53 | 0 | `grep -c '^#### Page ' docs/primitives/interface-inventory.md` (53) versus Python row count of Part D screen table (53) |
| Objects carded in `docs/primitives/object-map.md` Part B versus rows in Part G table | 19 | 19 | 0 | `grep -c '^#### [0-9]\+\.' docs/primitives/object-map.md` (19) versus Python row count of Part G table (19) |
| Part G `X` marks versus Part B object mentions | Exact match | Exact match | 0 | Python check comparing every object named in Part B "What it shows" cells per step/standing work against `X` marks in Part G |

---

## Seen in passing

New bugs or mismatches found during this pass (not repeating those logged in `docs/primitives/interface-inventory.md`, `docs/primitives/primitive-evidence.md`, or `docs/primitives/object-map.md`):

1. `src/lib/schedule/steps.ts` line 7 and `src/routes/(app)/messages/+page.server.ts` lines 39 to 48: `STEPS[0]` (`before`) is always titled `'Before Booking: Send Onboarding Form, Ask About Sheets'` even when `org.petition_on` is `false` (when `sheetsOffers` in `src/lib/server/app/outbox.ts` line 542 returns `[]`).
2. `src/lib/server/app/outbox.ts` lines 190, 375, 397, and 481 to 494 versus `src/lib/schedule/templates.ts` lines 39 to 45 and `apps-script/emails/Core.js` lines 34 to 51, 88 to 92, and 769: `src/lib/server/app/outbox.ts` never renders `templates['booked-scheduled']` (always using `templates.booked`), and both `bookedOffers` (line 375) and `reminderOffers` (line 483) include `b.state === 'booked'` (workbook `Tentative`), even though the approved status rules (`docs/status-definitions.md` lines 29, 66 to 67) and the workbook email script skip `Tentative` for both confirmations and day-before reminders.
3. `src/lib/schedule/pipeline.ts` line 406 versus `src/lib/server/app/outbox.ts` line 231 and `apps-script/emails/Core.js` line 78: `stopOf` advances a volunteer from Stop 4 to Stop 5 (`After action: Volunteer signature collection report`) as soon as `b.start <= now` (when the shift starts), whereas the after-shift report prompt waits until `shiftEnd` (when the shift ends).
