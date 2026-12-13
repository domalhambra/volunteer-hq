# Volunteer HQ Object Map

## Part 0. How to read this

This document is a draft object map for Dom, defining the things people think about and act on in Volunteer HQ.
It was written on 2026-12-13 from commit `625fb7d9` (`git rev-parse --short HEAD`), building on `docs/primitives/primitive-evidence.md`.
It sorts all 56 data objects into four buckets, gives one card per core object and campaign add-on, and recommends one word per concept.
Every recommendation marked "Decision for Dom" is gathered in Part I so Dom can settle what blocks the primitive contracts.
It reads code and docs only and makes no code changes or visual design choices.

---

## Part A. The objects

This part follows object-oriented UX (OOUX, a method that designs interfaces around real-world things before screens) and its ORCA checklist: Objects, Relationships, Calls to action (what a person can do to an object), and Attributes (what an object holds).
Every one of the 56 data objects from `docs/primitives/primitive-evidence.md` Part B is placed in one bucket:

- **Core object (11):** A thing an organizer, volunteer, or runner thinks about and acts on that any volunteer campaign needs.
- **Campaign add-on (8):** A real thing people think about and act on, but only for some campaigns (petition sheets or a connected Google Sheet workbook).
- **Part of another object (29):** An attribute, sub-list, status record, or computed view inside a core or add-on object.
- **System only (8):** Storage, sync, authentication, or file-transfer machinery that no user manages as an object.

| # | Evidence object (source) | Bucket | Reason (one line) |
|---|---|---|---|
| 1 | Group (`src/lib/server/db/schema.ts` `org`) | Core object | Every campaign has one workspace with its name, settings, pages, and operating mode. |
| 2 | Team member (`src/lib/server/db/schema.ts` `member`) | Core object | Organizers add, rename, configure, and remove signed-in Organizers and Viewers. |
| 3 | Member session (`src/lib/server/db/schema.ts` `session`) | System only | Cookie login token hash managed automatically on sign-in and sign-out. |
| 4 | Operator session (`src/lib/server/db/schema.ts` `operator_session`) | System only | Operator cookie login token hash for `/admin` access. |
| 5 | Person (`src/lib/server/db/schema.ts` `person`) | Core object | The volunteer (or prospect) an organizer calls, schedules, and tracks across every campaign. |
| 6 | Place (`src/lib/server/db/schema.ts` `place`) | Core object | Where volunteer shifts happen, covering both regular locations and one-time events. |
| 7 | Event (`src/lib/server/db/schema.ts` `event`) | Part of another object | One-time subtype of **Place** (already merged into one `Places` tab and `/places` screen). |
| 8 | Shift (`src/lib/server/db/schema.ts` `shift`) | Core object | A scheduled date, time block, and spot count at one Place that volunteers fill. |
| 9 | Booking (`src/lib/server/db/schema.ts` `booking`) | Core object | One Person taking one Shift, with its own confirmation lifecycle, attendance, and actions. |
| 10 | Weekly availability (`src/lib/server/db/schema.ts` `availability`) | Part of another object | Legacy weekly free-day rows belonging to **Person**, retired in favor of usual days. |
| 11 | Weekly priorities (`src/lib/server/db/schema.ts` `priority`) | Part of another object | Weekly planner note (and unused 4 slots) belonging to **Campaign** schedule planning. |
| 12 | Priority star (`src/lib/server/db/schema.ts` `priority_star`) | Part of another object | Dated priority marker (`★`) attached to a **Shift** by place and date. |
| 13 | Sheet request (`src/lib/server/db/schema.ts` `sheet_request`) | Part of another object | Mirrored workbook `Sheet log` row backing one **Sheet stack**. |
| 14 | Handoff (`src/lib/server/db/schema.ts` `handoff`) | Campaign add-on | A custody transfer of petition sheets and signatures between people or drop spots (petition add-on). |
| 15 | Signature count history (`src/lib/server/db/schema.ts` `count_change`) | Part of another object | Dated workbook `Home data` tally rows feeding **Petition goal** pace charts. |
| 16 | Signature count source (`src/lib/server/db/schema.ts` `count_source`) | Part of another object | Workbook `Home data` breakdown-by-source rows feeding **Petition goal** totals. |
| 17 | Email template (`src/lib/server/db/schema.ts` `email_template`) | Core object | Editable message template (subject, body, fill-ins, check status) that any campaign customizes. |
| 18 | Home setting (`src/lib/server/db/schema.ts` `home_setting`) | Part of another object | Workbook `Home data` mirror of **Petition goal** settings (goal, deadline, weekly goal, overdue days). |
| 19 | Sign-up answer (`src/lib/server/db/schema.ts` `signup_answer`) | Part of another object | Submitted onboarding or sign-up Q&A list attached to **Person**. |
| 20 | Import run (`src/lib/server/db/schema.ts` `import_run`) | System only | Internal workbook read attempt log and column-index cache, pruned after 7 days. |
| 21 | Import row (`src/lib/server/db/schema.ts` `import_row`) | System only | Raw cell snapshot from the last workbook read, used by sync guards and raw-row folds. |
| 22 | Workbook problem (`src/lib/server/db/schema.ts` `problem`) | Campaign add-on | A row-level workbook issue or held write an organizer fixes or dismisses (workbook-sync add-on). |
| 23 | Repeating shift rule (`src/lib/server/db/schema.ts` `shift_rule`) | Part of another object | Recurring weekday, time, and spot schedule belonging to a regular **Place**. |
| 24 | Label (`src/lib/server/db/schema.ts` `label`) | Part of another object | Tag name and category (`good-to-know`, `group`, `area`) managed inside **Person** and **Campaign**. |
| 25 | Person label (`src/lib/server/db/schema.ts` `person_label`) | Part of another object | Join record attaching a tag to **Person**. |
| 26 | Note (`src/lib/server/db/schema.ts` `note`) | Part of another object | Dated free-text note list inside **Person**. |
| 27 | Contact (`src/lib/server/db/schema.ts` `contact`) | Part of another object | Outreach log (calls, texts, emails) inside **Person**. |
| 28 | Follow-up reminder (`src/lib/server/db/schema.ts` `follow_up`) | Part of another object | Dated reminder to reach out again inside **Person**. |
| 29 | Sent / dismissed message mark (`src/lib/server/db/schema.ts` `message_sent`) | Part of another object | Sent or dismissed status record of a **Message**. |
| 30 | Snooze (`src/lib/server/db/schema.ts` `snooze`) | Part of another object | Temporary set-aside or left-open deferral state on a **Needs-you item**. |
| 31 | Week email recipient (`src/lib/server/db/schema.ts` `week_recipient`) | Part of another object | Recipient list attached to the weekly summary **Message**. |
| 32 | Access link token (`src/lib/server/db/schema.ts` `token`) | System only | Secret URL token powering a Person's Volunteer Scheduling Page or old runner redirect. |
| 33 | Change history line (`src/lib/server/db/schema.ts` `change`) | Core object | Logged record change that organizers read on Updates and reverse with Undo. |
| 34 | Petition goal (`src/lib/server/db/schema.ts` `goal`) | Campaign add-on | Signature target, deadline, weekly target, and overdue threshold (petition add-on). |
| 35 | Signature verification batch (`src/lib/server/db/schema.ts` `signature_batch`) | Campaign add-on | Logged verification check (checked versus valid signatures) for valid-rate math (petition add-on). |
| 36 | Sheet run (`src/lib/server/db/schema.ts` `sheet_run`) | Campaign add-on | Planned sheet delivery or pickup trip assigned to a runner (petition add-on). |
| 37 | Sheet plan (`src/lib/server/db/schema.ts` `sheet_plan`) | Part of another object | One-to-one petition-sheet arrangement attached to a **Booking**. |
| 38 | After-shift report (`src/lib/server/db/schema.ts` `shift_report`) | Core object | Volunteer or organizer report after a shift (attendance and place feedback, plus petition fields when on). |
| 39 | Sheet stack (`src/lib/server/db/schema.ts` `sheet_stack`) | Campaign add-on | One lot of petition paper moving through custody stages from delivery to verification (petition add-on). |
| 40 | Run suggestion (`src/lib/server/db/schema.ts` `run_suggestion`) | Part of another object | Replacement-runner recommendation attached to a **Sheet run**. |
| 41 | Sheet ask (`src/lib/server/db/schema.ts` `sheet_ask`) | Campaign add-on | Volunteer top-up request for extra blank petition sheets (petition add-on). |
| 42 | Open Sheet log row (`src/lib/server/db/schema.ts` `sheet_log_open`) | System only | Internal pool of pre-stamped blank workbook `Sheet log` row IDs for synced writes. |
| 43 | Outbox workbook write (`src/lib/server/db/schema.ts` `sheet_write`) | System only | Database write queue (outbox) syncing app edits back to a Google Sheet. |
| 44 | Drop spot (`src/lib/server/db/schema.ts` `DropSpot` in `org.drop_spots`) | Campaign add-on | Named drop-off or pickup spot paired with a Petition Keeper (petition add-on). |
| 45 | Needs-you item (`src/lib/schedule/needs.ts` `NeedItem`) | Core object | Actionable exception or task surfaced on Schedule, Updates, and Sheets that organizers resolve or set aside. |
| 46 | Email / Message offer (`src/lib/schedule/messages.ts` `Message`) | Core object | Ready-to-send email or text prepared for an organizer to copy, launch, mark sent, or dismiss. |
| 47 | Pipeline stop (`src/lib/schedule/pipeline.ts` `StopResult`) | Part of another object | Computed journey stage attribute (stops 1 to 5, or 1 to 7 with petition on) derived for **Person**. |
| 48 | Pipeline board card (`src/lib/schedule/cardShape.ts` `Card`) | Part of another object | Unified board view over **Sheet run**, **Sheet ask**, **Sheet stack**, and **Booking** on `/pipeline`. |
| 49 | Today board tile & Signature line (`src/lib/server/app/today.ts`) | Part of another object | Computed live count summary belonging to **Campaign**. |
| 50 | Booking sheets tag (`src/lib/schedule/sheetsTag.ts` `SheetsTag`) | Part of another object | Computed sheet-readiness label attached to **Booking**. |
| 51 | Spot priority (`src/lib/schedule/priorities.ts` `PriorityKind`) | Part of another object | Computed priority level (`★`, `◆`, `★◆`, or volunteer priority shift) on **Shift**. |
| 52 | Fit score & Call tier (`src/lib/schedule/fit.ts`) | Part of another object | Computed shift-matching rank and call tier derived for **Person**. |
| 53 | Stack stage card (`src/lib/server/app/stages.ts` `StackCard`) | Part of another object | Computed 10-stage custody summary of **Sheet stack**. |
| 54 | Runner stock & carried sheets (`src/lib/server/app/runners.ts`, `runner.ts`) | Part of another object | Computed blank and signed sheet balance derived for a runner **Person**. |
| 55 | Still-out & two-count reconciliation view (`src/lib/server/app/homeNumbers.ts`, `sheetCounts.ts`) | Part of another object | Computed uncollected-sheet queue and sheet-count conflict view over **Sheet stack** and **Shift report**. |
| 56 | Export / Import / Calendar transfer (`exportBook.ts`, `importList.ts`, `ics.ts`) | System only | Stateless `.xlsx`, `.csv`, and `.ics` file-transfer utilities over core objects. |

---

## Part B. One card per core object and add-on

Cardinality below states how many records link on each side: one to one (1:1), one to many (1:N), or many to many (M:N).
JSONB means structured JSON stored inside one Postgres column.
A slug is the short URL-safe name used in a campaign's public sign-up links.

### Core objects (11)

#### 1. Campaign

- **Name:** **Campaign** (recommended). Other words now in use: `org`, `group` (collides with volunteer `group` labels).
- **What it is:** One organization's Volunteer HQ workspace, holding its name, time zone, operating mode, visible pages, and contact settings.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Name | Core | `org.name` (`src/lib/server/db/schema.ts` line 32) |
| Time zone | Core | `org.time_zone` (`src/lib/server/db/schema.ts` line 33) |
| Operating mode | Core | `org.mode` (`src/lib/server/db/schema.ts` line 35) |
| Visible pages | Core | `org.hidden_pages` (`src/lib/server/db/schema.ts` line 43) and `org.petition_on` (line 41) |
| Public sign-up slug | Core | `org.slug` (`src/lib/server/db/schema.ts` line 49) |
| Turned-off link contact (name, phone, email) | Core | `org.contact_name`, `org.contact_phone`, `org.contact_email` (`src/lib/server/db/schema.ts` lines 53 to 55) |
| Onboarding form URL | Core | `org.setup_form_url` (`src/lib/server/db/schema.ts` line 51) |
| Weekly planner note | Core | `priority.notes` (`src/lib/server/db/schema.ts` line 360) |
| Live operational counts (Today board) | Core | Computed in `src/lib/server/app/today.ts` |
| Connected workbook ID and sync timestamps | Campaign (workbook sync) | `org.workbook_id`, `org.last_matched_at`, `org.last_read_error`, `org.sync_since`, `org.moved_at`, `org.first_change_at` (`src/lib/server/db/schema.ts` lines 38 to 47, 63) |
| Petition add-on flags (`petition_on`, `print_own`, `runner_pool`, `drop_spots`) | Campaign (petition) | `org.petition_on`, `org.print_own`, `org.runner_pool`, `org.drop_spots` (`src/lib/server/db/schema.ts` lines 41, 57 to 61) |

- **States:** Operating mode moves in order: `no workbook` (`mode = 'mirror'`, `workbook_id = null`) to `mirror` (workbook connected, app read-only) to `synced` (workbook read and written by app, Operator toggles) to `moved` (app is the sole record, reversible to `mirror` via `?/moveback` only while `first_change_at` is null).
- **Relationships:** Has many Team members (1:N), People (1:N), Places (1:N), Shifts (1:N), Bookings (1:N), Shift reports (1:N), Messages (1:N), Message templates (1:N), Needs-you items (1:N), Changes (1:N), plus optional add-ons (1:1 Petition goal, 1:N Drop spots, Sheet stacks, Sheet runs, Sheet handoffs, Sheet asks, Signature checks, Workbook problems).
- **Calls to action:**
  - **Operator:** Create campaign (`src/routes/admin/+page.server.ts` `?/createGroup`), turn workbook sync on or off (`src/routes/(app)/settings/+page.server.ts` `?/sync`, `?/syncoff`).
  - **Organizer:** Connect, check, or stop workbook (`src/routes/home/connect/+page.server.ts` `?/connect`, `?/check`, `?/stop`), toggle visible pages and add-ons (`src/routes/(app)/settings/+page.server.ts` `?/pages`, `?/petition`, `?/sheets`), edit time zone, contact info, onboarding URL, and move-over (`src/routes/(app)/settings/+page.server.ts` `?/zone`, `?/reach`, `?/setupform`, `?/moveback`, `src/routes/(app)/settings/move/+page.server.ts` `?/read`, `?/move`), export backup (`/export/file`).
  - **Viewer:** View campaign name, mode, and last-matched line only.
  - **Volunteer / Runner:** View campaign name and turned-off contact info on public pages.
- **Where it shows today:** `/admin`, `/home`, `/home/connect`, `/home/problems`, `/settings`, `/settings/move`, `src/routes/(app)/+layout.svelte`, `/join/[slug]`, `/join/[slug]/new`, `/v/[token]` and its sub-routes, `/r/[token]`.
- **Questions for Dom:** Should campaign-wide public contact info (footer and last-hour card) and email domain also live on **Campaign**, replacing hardcoded single-campaign values in `src/lib/schedule/contact.ts`?

#### 2. Team member

- **Name:** **Team member** (recommended). Other words now in use: `member`, `on the team`, `staff`, `organizer`, `viewer`.
- **What it is:** A signed-in Organizer or Viewer authorized to open a Campaign's internal screens.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Email | Core | `member.email` (`src/lib/server/db/schema.ts` line 83) |
| Display name | Core | `member.name` (`src/lib/server/db/schema.ts` line 86) |
| Role (`organizer` or `viewer`) | Core | `member.role` (`src/lib/server/db/schema.ts` line 84) |
| Can see private events | Core | `member.sees_private` (`src/lib/server/db/schema.ts` line 87) |
| Updates watermark | Core | `member.updates_seen_at`, `member.updates_since` (`src/lib/server/db/schema.ts` lines 89 to 90) |
| Saved Pipeline view (`highlights` or `board`) | Campaign (petition) | `member.pipeline_view` (`src/lib/server/db/schema.ts` line 92) |

- **States:** Active (`member` row exists, cannot remove the last Organizer) or Removed (row and sessions deleted).
- **Relationships:** Belongs to one Campaign (N:1). Authored many Notes, Contacts, and Changes (1:N by email). Optionally serves as Petition Keeper on Drop spots (1:N by email) or assigns Sheet runs (1:N).
- **Calls to action:**
  - **Operator:** Add initial team member (`src/routes/admin/+page.server.ts` `?/addPerson`).
  - **Organizer:** Add, rename, toggle private-event access, or remove team member (`src/routes/(app)/settings/+page.server.ts` `?/add`, `?/rename`, `?/private`, `?/remove`), save own Pipeline view (`src/routes/(app)/pipeline/+page.server.ts` GET `?view=`).
  - **Viewer:** Sign in and sign out (`POST /sign-out`).
  - **Volunteer / Runner:** None.
- **Where it shows today:** `/settings`, `/admin`, `src/routes/(app)/+layout.svelte`, `/people/[key]`, `/people/[key]/call`, `/petition/giver`, `/petition/collector`, `/pipeline`, `/updates`, `/home`.
- **Questions for Dom:** Can an Organizer change an existing Team member's role between `organizer` and `viewer` without removing and re-adding them?

#### 3. Person

- **Name:** **Person** (recommended for internal lists and records, matching the `People` workbook tab and `/people` route, while **Volunteer** remains the role word when speaking to or about people who take shifts). Other words now in use: `volunteer`, `circulator`.
- **What it is:** An individual volunteer or prospective volunteer whom organizers contact, schedule onto shifts, and follow over time.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Name, phone, email | Core | `person.name`, `person.phone`, `person.email` (`src/lib/server/db/schema.ts` lines 159 to 161), `People` `Name`, `Phone`, `Email` |
| Onboarding status | Core | `person.status` (`src/lib/server/db/schema.ts` line 162), `People` `Status` |
| Last contact and next step | Core | `person.last_contact`, `person.next_step` (`src/lib/server/db/schema.ts` lines 163 to 164), `People` `Last contact`, `Next step` |
| Usual days and usual times | Core | `person.usual_days`, `person.usual_times` (`src/lib/server/db/schema.ts` lines 178 to 179), `People` `Usual days`, `Usual times` |
| Preferred areas | Core | `person.wants_to_petition_near` (`src/lib/server/db/schema.ts` line 167), `People` `Preferred areas to volunteer` |
| Home address, unit, ZIP | Core | `person.home_address`, `person.unit`, `person.zip` (`src/lib/server/db/schema.ts` lines 169 to 170, 176), `People` `Home address`, `Unit`, `ZIP` |
| Buddy preference (`wants_buddy`) and requested buddy name | Core | `person.wants_buddy`, `person.requested_buddy` (`src/lib/server/db/schema.ts` lines 187 to 189), `People` `Buddy` |
| Onboarding form on file and review stamp | Core | `person.setup_on_file`, `person.reviewed_at`, `person.reviewed_by`, `person.is_new` (`src/lib/server/db/schema.ts` lines 182, 185, 197 to 198), `People` `Onboarding form on file` |
| Labels (`good-to-know`, `group`, `area`), notes, contact log, follow-up reminders, sign-up answers, legacy weekly availability | Core | `label`, `person_label`, `note`, `contact`, `follow_up`, `signup_answer`, `availability` (`src/lib/server/db/schema.ts` lines 323, 480, 591 to 630) |
| Computed pipeline stop and call-list fit tier | Core | `src/lib/schedule/pipeline.ts` and `src/lib/schedule/fit.ts` |
| Archived flag | Core | `person.archived` (`src/lib/server/db/schema.ts` line 201) |
| Volunteer prospect flag and email status | Campaign (workbook) | `person.volunteer_prospect`, `person.welcome_sent` (`src/lib/server/db/schema.ts` lines 166, 191), `People` `Volunteer prospect`, `Email Status` |
| DC geography and voter fields (quadrant, ward, DC resident, VAN ID, list year, candidate category) | Campaign (this campaign) | `person.home_quadrant`, `person.ward`, `person.dc_resident`, `person.van_id`, `person.list_year`, `person.ankits_category` (`src/lib/server/db/schema.ts` lines 165, 168, 171, 173 to 175) |
| Runner flag, drop-off instructions, and runner stock balance | Campaign (petition) | `person.can_run_sheets`, `person.drop_off_instructions` (`src/lib/server/db/schema.ts` lines 177, 183), computed stock (`src/lib/server/app/runners.ts`) |

- **States:**
  - *Onboarding status* (`People` `Status`, `docs/status-definitions.md`): Blank or `New Onboarding Signup` or `Re-submitted onboarding form` to `Left message` or `Maybe` to `Onboarding call done` (or `Onboarded already, no Welcome email`) or `No`. Also gated by `reviewed_at` (held on `/join/[slug]` until marked reviewed) and `archived` (active versus archived).
  - *Computed pipeline stop* (`src/lib/schedule/pipeline.ts`): Stops 1 to 5 without petition (`Signed up` to `Assigned` to `Committed` to `After action report` to `Report in`), or Stops 1 to 7 with petition on.
- **Relationships:** Belongs to one Campaign (N:1). Holds many Bookings (1:N), Shift reports (1:N), Messages (1:N), and Changes (1:N). Optionally references one matched buddy Person (N:1 by name). With petition on: holds many Sheet stacks (1:N), Sheet asks (1:N), Sheet handoffs (1:N), and Sheet runs as volunteer or as runner (1:N).
- **Calls to action:**
  - **Organizer:** Add (`src/routes/(app)/people/new/+page.server.ts` default), import from CSV/XLSX (`src/routes/(app)/import/+page.server.ts` `?/read`, `?/bring`), edit fields (`src/routes/(app)/people/[key]/+page.server.ts` `?/edit`), log contact (`?/contact`, `src/routes/(app)/people/[key]/call/+page.server.ts` `?/outcome`), add note (`?/note`), set reminder (`?/followup`), toggle labels (`?/label`), mark reviewed (`?/reviewed`), set requested buddy (`?/buddy`), toggle runner (`?/runner`), mint or revoke Volunteer Scheduling Page link (`?/link`, `?/newlink`), archive (`?/archive`).
  - **Viewer:** See short name only on `/schedule`. No detail view or edits.
  - **Volunteer:** Sign up (`src/routes/(public)/join/[slug]/new/+page.server.ts` default), find own Volunteer Scheduling Page (`src/routes/(public)/join/[slug]/+page.server.ts` default), update usual days (`src/routes/(public)/v/[token]/+page.server.ts` `?/usualdays`), set buddy preference (`?/book`), update drop-off instructions (`src/routes/(public)/v/[token]/sheets/+page.server.ts` `?/need`, `src/routes/(public)/v/[token]/more/+page.server.ts` `?/send`).
  - **Runner:** Update own carried blank/signed sheet counts (`src/routes/(public)/v/[token]/+page.server.ts` `?/carry`) and view assigned volunteer's first name, phone, address, and drop-off instructions.
  - **Operator:** None directly.
- **Where it shows today:** `/people`, `/people/call`, `/people/[key]`, `/people/[key]/call`, `/people/[key]/sheets`, `/people/[key]/report`, `/schedule`, `/schedule/open`, `/book`, `/refill`, `/after`, `/week`, `/messages` and its sub-routes, `/petition` sub-routes, `/pipeline`, `/updates`, `/settings`, `/v/[token]` and its sub-routes, `/export`.
- **Questions for Dom:** Should `People` `Status` values become a configurable per-campaign list, or stay a fixed set of onboarding states?

#### 4. Place

- **Name:** **Place** (recommended, unifying regular locations and one-time events as the workbook's `Places` tab and `/places` already do). Other words now in use: `location`, `event`, `site`.
- **What it is:** A physical location or one-time event where volunteer shifts take place.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Name | Core | `place.name`, `event.event` (`src/lib/server/db/schema.ts` lines 211, 234), `Places` `Name` |
| Kind (`location` or `event`) | Core | Separate `place` and `event` tables in `src/lib/server/db/schema.ts` lines 206, 229, and unified `Places` `Type` (`src/lib/workbook/shape.ts` line 196) |
| Address | Core | `place.address`, `event.address` (`src/lib/server/db/schema.ts` lines 217, 235), `Places` `Address` |
| Area (neighborhood or district) | Core | `place.area` (`src/lib/server/db/schema.ts` line 212), `Places` `Area` |
| Offered for booking (`send_volunteers` / `bookable`) | Core | `place.send_volunteers`, `event.bookable` (`src/lib/server/db/schema.ts` lines 219, 247), `Places` `Send volunteers` |
| Always-priority flag (`priority`) | Core | `place.priority`, `event.priority` (`src/lib/server/db/schema.ts` lines 223, 251), `Places` `Priority` |
| Place to be confirmed (`to_confirm`) | Core | `place.to_confirm` (`src/lib/server/db/schema.ts` line 221) |
| Private flag (events) | Core | `event.private` (`src/lib/server/db/schema.ts` line 249) |
| Repeating schedule rules (regular places) | Core | `shift_rule` (`src/lib/server/db/schema.ts` lines 580 to 588), `place.days`, `place.people_wanted` |
| Event date, hours, and notes (one-time events) | Core | `event.date`, `event.start_time`, `event.end_time`, `event.notes` (`src/lib/server/db/schema.ts` lines 233 to 243) |
| Archived flag | Core | `place.archived`, `event.archived` (`src/lib/server/db/schema.ts` lines 224, 252) |
| Quadrant and legacy crowd estimates (`est_crowd`, `est_dc_residents`, `whos_going`) | Campaign (this campaign) | `place.quadrant`, `event.est_crowd`, `event.est_dc_residents`, `event.whos_going` (`src/lib/server/db/schema.ts` lines 213, 238 to 240) |

- **States:** `Suggested` (proposed by volunteer, not offered) to `Active` (offered when `send_volunteers` is true, with optional `to_confirm` hiding the street name from volunteers) to `Done` (not offered, existing shifts kept) or `Archived` (removed from lists and pickers).
- **Relationships:** Belongs to one Campaign (N:1). Has many Shifts (1:N), Repeating shift rules (1:N, regular places), and volunteer Shift report feedback lines (1:N via Shifts).
- **Calls to action:**
  - **Organizer:** Add regular place or event (`src/routes/(app)/places/new/+page.server.ts` default), edit schedule and details (`src/routes/(app)/places/[key]/+page.server.ts` `?/change`), add an extra event shift (`?/shift`), toggle `Place to be confirmed` (`?/confirm`), archive/remove (`?/remove`).
  - **Viewer:** View place names on `/schedule` and top-places chart on `/petition` (private events hidden unless `member.sees_private`).
  - **Volunteer:** View offered non-private places on open shifts (sees `"Place to be confirmed"` when `to_confirm` is true) and rate or suggest places in Shift report.
  - **Runner / Operator:** None directly.
- **Where it shows today:** `/places`, `/places/new`, `/places/[key]`, `/schedule`, `/schedule/open`, `/book`, `/refill`, `/after`, `/week`, `/week/priorities`, `/week/email`, `/messages` and its sub-routes, `/petition`, `/pipeline`, `/v/[token]`, `/v/[token]/report`, `/join/[slug]/new`, `/export`.
- **Questions for Dom:** Should the fresh app unify `place` and `event` into one **Place** object with a `kind` (`regular` or `one-time`), matching the workbook's `Places` tab and `/places` UI?

#### 5. Shift

- **Name:** **Shift** (recommended for the scheduled time block, matching the `Shifts` workbook tab, while **open spot** or **spot** refers to one unfilled seat inside a Shift). Other words now in use: `spot`, `open spot`, `slot`, `Unassigned shifts`.
- **What it is:** One scheduled block of time at a Place on a specific date with a target number of volunteer spots.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Place (regular location or event) | Core | `shift.place_key` or `shift.event_key` (`src/lib/server/db/schema.ts` lines 262 to 263), `Shifts` `Location` |
| Date | Core | `shift.date` (`src/lib/server/db/schema.ts` line 264), `Shifts` `Date` |
| Start time and end time | Core | `shift.start_time`, `shift.end_time` (`src/lib/server/db/schema.ts` lines 265 to 266), `Shifts` `Start`, `Time` |
| Total spots and computed open spots | Core | `shift.spots` (`src/lib/server/db/schema.ts` line 267), `Shifts` `Spots` |
| Priority (`★`, `◆`, `★◆`, or volunteer priority shift) | Core | `priority_star`, `place.priority`, `event.priority`, `src/lib/schedule/priorities.ts` |
| Organizer after-shift note | Core | `shift.after_note` (`src/lib/server/db/schema.ts` line 273) |
| Synced open workbook row IDs | Campaign (workbook sync) | `shift.open_sheet_ids` (`src/lib/server/db/schema.ts` line 271) |

- **States:** Derived from date and active bookings: `Open` (future, open spots > 0) to `Full` (future, open spots = 0) or `Over-filled` (held bookings > spots, triggers workbook problem) to `In progress / Last hour` (within 60 minutes of start, triggers last-hour rule) to `Past` (ended, awaiting or finished after-shift review).
- **Relationships:** Belongs to one Campaign (N:1) and one Place (N:1). Has many Bookings (1:N) and Shift reports (1:N via Bookings).
- **Calls to action:**
  - **Organizer:** Create via Place rules or event shift form (`src/routes/(app)/places/[key]/+page.server.ts` `?/shift`), adjust spot count (`?/spots`), refill an open spot (`src/routes/(app)/refill/+page.server.ts` `?/book`, `?/answer`), leave open (`?/leave`, `src/routes/(app)/schedule/+page.server.ts` `?/leave`), save after-shift note (`src/routes/(app)/after/+page.server.ts` `?/save`, `?/skip`).
  - **Viewer:** View shifts and spot fill marks on `/schedule` (no edits).
  - **Volunteer:** Browse and filter open shifts by date, time of day, area/ward, and priority on `/v/[token]` and `/join/[slug]/new`, and pick a shift to create a Booking.
  - **Runner / Operator:** None directly.
- **Where it shows today:** `/schedule`, `/schedule/open`, `/book`, `/refill`, `/after`, `/places`, `/places/[key]`, `/people/[key]`, `/week`, `/week/email`, `/messages` and its sub-routes, `/pipeline`, `/updates`, `/petition` sub-routes, `/join/[slug]/new`, `/v/[token]` and its sub-routes, `/export`.
- **Questions for Dom:** How should a moved (app-only) campaign mark a single date's shift as priority (`★`), since `priority_star` currently only comes from the workbook's `Priority data` tab?

#### 6. Booking

- **Name:** **Booking** (recommended). Other words now in use: `held shift`, `shift` (when referring to one person's assignment on `Shifts`).
- **What it is:** One Person's assignment to one Shift, tracking confirmation state, attendance, and any per-shift arrangements.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Person and Shift | Core | `booking.person_key`, `booking.shift_key` (`src/lib/server/db/schema.ts` lines 282 to 283) |
| Booking state | Core | `booking.state` (`src/lib/server/db/schema.ts` line 284), `Shifts` `Status` |
| Bringing a +1 | Core | `booking.plus_one` (`src/lib/server/db/schema.ts` line 301) |
| Attendance outcome | Core | `booking.attendance` (`src/lib/server/db/schema.ts` line 303), `Shifts` `Status` (`Went`, `No-show`) |
| Source, who last changed it, cancel reason, timestamps (`asked_at`, `answered_at`, `after_done`) | Core | `booking.source`, `booking.changed_by`, `booking.cancel_reason`, `booking.asked_at`, `booking.answered_at`, `booking.after_done` (`src/lib/server/db/schema.ts` lines 305 to 316) |
| Notes | Core | `booking.notes` (`src/lib/server/db/schema.ts` line 291), `Shifts` `Notes` |
| Legacy per-booking buddy preference | Core (legacy fallback) | `booking.wants_buddy` (`src/lib/server/db/schema.ts` line 295, superseded by `person.wants_buddy`) |
| Sheet plan, computed sheets tag, and Sheet log Stack ID | Campaign (petition) | `sheet_plan` (`src/lib/server/db/schema.ts` lines 758 to 789), `SheetsTag` (`src/lib/schedule/sheetsTag.ts`), `booking.stack_sheet_id` (line 299) |
| Signature counts and retriever (mirrored) | Campaign (petition) | `booking.signatures`, `with_circulator`, `in_field_hands`, `validated`, `retriever` (`src/lib/server/db/schema.ts` lines 285 to 289) |

- **States:** `pencilled` (organizer asked, holds a spot) to `booked` (holds a spot, not yet confirmed, workbook `Tentative`) to `confirmed` (holds a spot, volunteer confirmed or has sheets, workbook `Confirmed, sheets scheduled` or `Confirmed with sheets`) to terminal non-holding states: `moved` (`Rescheduled`), `cancelled` (`Cancelled`), or `declined` (`Said no`). After the shift ends, `attendance` records `showed` (`Went`), `late`, or `no-show` (`No-show`).
- **Relationships:** Belongs to one Campaign (N:1), one Person (N:1), and one Shift (N:1). Has at most one Shift report (1:1). With petition on: has at most one Sheet plan (1:1), links to one Sheet stack (N:1), and links to Sheet runs (1:N) or Sheet asks (1:N).
- **Calls to action:**
  - **Organizer:** Book or pencil in (`src/routes/(app)/book/+page.server.ts` `?/book`, `src/routes/(app)/refill/+page.server.ts` `?/book`), record yes/no answer (`?/yes`, `?/no`, `/refill` `?/answer`), confirm (`?/confirm`), cancel or undo cancel (`?/cancel`, `?/remove`, `?/putback`), toggle +1 (`?/plusone`, `?/noplusone`), move to another shift (`?/book` with `move`), record after-shift attendance (`src/routes/(app)/after/+page.server.ts` `?/save`), answer sheets for volunteer (`src/routes/(app)/people/[key]/sheets/+page.server.ts` default).
  - **Viewer:** See short volunteer name on `/schedule` only.
  - **Volunteer:** Book or swap (`src/routes/(public)/v/[token]/+page.server.ts` `?/book`, `src/routes/(public)/join/[slug]/new/+page.server.ts` default), confirm (`?/confirm`), cancel, undo cancel, or give cancel reason (`src/routes/(public)/v/[token]/cant/+page.server.ts` `?/cancel`, `?/putback`, `?/why`), answer sheets (`src/routes/(public)/v/[token]/sheets/+page.server.ts` `?/have`, `?/need`), download `.ics` invite.
  - **Runner:** Assign sheets from own stock to own shift (`src/routes/(public)/v/[token]/+page.server.ts` `?/fromstock`).
  - **Operator:** None directly.
- **Where it shows today:** `/schedule`, `/book`, `/refill`, `/after`, `/people`, `/people/[key]`, `/places/[key]`, `/week`, `/week/email`, `/messages` and its sub-routes, `/petition` sub-routes, `/pipeline`, `/updates`, `/v/[token]` and its sub-routes, `/join/[slug]/new`, `/export`.
- **Questions for Dom:** Should `pencilled` and `booked` stay separate states, and should the workbook's `Tentative` map cleanly to one clear word instead of splitting across `pencilled` and `booked`?

#### 7. Shift report

- **Name:** **Shift report** (recommended). Other words now in use: `after-shift report`, `after-event report`, `signature collection report`, `After action`, `follow-up` (collides with Person contact reminders), `How did it go?`.
- **What it is:** The post-shift check-in submitted by a volunteer or entered by an organizer, recording attendance, place feedback, and (when petition is on) signatures and sheet return details.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Booking, Person, and Shift | Core | `shift_report.booking_key`, `person_key`, `shift_key` (`src/lib/server/db/schema.ts` lines 796 to 798) |
| Attendance (`yes` or `no`) | Core | `shift_report.went` (`src/lib/server/db/schema.ts` line 799) |
| Alternate place visited (`went_instead_to`) | Core | `shift_report.went_instead_to` (`src/lib/server/db/schema.ts` line 805), `Shifts` `Went instead to` |
| Place busy rating (`busy`, `some`, `quiet`) and worth going back (`yes`, `maybe`, `no`) | Core | `shift_report.busy`, `shift_report.go_back` (`src/lib/server/db/schema.ts` lines 802 to 803), `Shifts` `Worth going back` |
| Shift note and suggested new place | Core | `shift_report.note`, `shift_report.places` (`src/lib/server/db/schema.ts` lines 804, 810), `Shifts` `Report note` |
| Timestamps and author (`started_at`, `finished_at`, `answered_by`) | Core | `shift_report.started_at`, `finished_at`, `answered_by` (`src/lib/server/db/schema.ts` lines 811 to 813) |
| Signatures collected, sheet count, and reconciled final count | Campaign (petition) | `shift_report.signatures`, `sheets`, `count_final`, `count_from` (`src/lib/server/db/schema.ts` lines 800 to 801, 815 to 816), `Shifts` `Signatures reported` |
| Signed-sheet return plan (`return_how`, `return_where`, `return_who_key`, `return_when`) | Campaign (petition) | `shift_report.return_how`, `return_where`, `return_who_key`, `return_when` (`src/lib/server/db/schema.ts` lines 806 to 809) |

- **States:** `Due` (shift ended, no finished report) to `Submitted` (`finished_at` set, volunteer or organizer saved it) to `Locked` (sheet custody has already moved on, preventing edits, computed in `src/lib/schedule/custody.ts` `reportLocked`). When volunteer and runner sheet counts differ, enters `Count conflict` until resolved (`count_final` set).
- **Relationships:** Belongs to one Campaign (N:1), one Booking (1:1), one Person (N:1), and one Shift (N:1). Feeds Place feedback (N:1 via Shift). With petition on: feeds Sheet stack counts and may open a pickup Sheet run or blank Sheet ask.
- **Calls to action:**
  - **Organizer:** Enter report for volunteer (`src/routes/(app)/people/[key]/report/+page.server.ts` default, `src/routes/(app)/people/[key]/+page.server.ts` `?/report`), set collector or collection time (`src/routes/(app)/petition/collector/+page.server.ts` default), resolve sheet-count conflict (`src/routes/(app)/petition/count/+page.server.ts` `?/choose`, `?/other`).
  - **Viewer:** None.
  - **Volunteer:** Submit multi-step report and suggest new places (`src/routes/(public)/v/[token]/report/+page.server.ts` `?/send`, `?/places`).
  - **Runner / Operator:** None directly.
- **Where it shows today:** `/v/[token]/report`, `/people/[key]`, `/people/[key]/report`, `/after`, `/places/[key]`, `/petition/sheets`, `/petition/collector`, `/petition/count`, `/pipeline`, `/updates`, `/export`.
- **Questions for Dom:** Should **Shift report** stay a core object (so any campaign can collect attendance and place feedback after a shift), or be folded into **Booking**?

#### 8. Message

- **Name:** **Message** (recommended). Other words now in use: `email`, `offer`, `text`, `message_sent`.
- **What it is:** A ready-to-send outbound email or text composed by the app for an organizer to open in Gmail, send by SMS, copy, mark sent, or dismiss.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Kind (`setup`, `booked`, `reminder`, `report`, `changed`, `link`, `week`, `sheets`, `runner`) and step (`before`, `confirm`, `remind`, `after`) | Core (with `sheets`, `runner` for petition) | `src/lib/schedule/messages.ts`, `src/lib/schedule/steps.ts` |
| Recipient name, email addresses, Bcc flag, and optional SMS text | Core | `Message` (`src/lib/schedule/messages.ts`), `week_recipient` (`src/lib/server/db/schema.ts` lines 658 to 662) |
| Subject, body, and held-placeholder line count | Core | `Message` (`src/lib/schedule/messages.ts`), `src/lib/schedule/templates.ts` |
| Due timing and urgency | Core | `Offer` (`src/lib/server/app/outbox.ts`) |
| Sent or dismissed mark (`about`, `at`, `by`) | Core | `message_sent` (`src/lib/server/db/schema.ts` lines 633 to 644) |

- **States:** `Waiting` (derived as due, no `message_sent` row) to `Sent` (`message_sent` row with message kind, also logs an `emailed` Contact on the Person) or `Not sending` (`message_sent` row with `kind = 'dismissed'`). Both `Sent` and `Not sending` can be reversed back to `Waiting`.
- **Relationships:** Belongs to one Campaign (N:1). Composed from one Message template (N:1). Usually targets one Person (N:1) and references one Booking, Shift, or Sheet run (N:1). The weekly schedule message links to many Week recipients (`week_recipient`, 1:N).
- **Calls to action:**
  - **Organizer:** Open in Gmail or SMS, copy text, mark sent (`src/routes/(app)/messages/+page.server.ts` `?/sent`), dismiss (`?/dismiss`), undo sent (`?/undosent`), bring back dismissed (`?/bringback`), manage weekly recipients (`src/routes/(app)/week/email/+page.server.ts` `?/add`, `?/remove`).
  - **Viewer / Volunteer / Runner / Operator:** None.
- **Where it shows today:** `src/routes/(app)/+layout.svelte` (waiting count pill), `/messages`, `/messages/[step=step]`, `/messages/link`, `/messages/tomorrow`, `/week/email`, `/petition/plan`.
- **Questions for Dom:** In a future multi-campaign app, should the app remain compose-and-copy only, or should **Message** carry a delivery channel state for future direct sending?

#### 9. Message template

- **Name:** **Message template** (recommended). Other words now in use: `email template`, `Email templates`, `dennisWords` (code defaults).
- **What it is:** The customizable subject, body, and allowed fill-in fields for one kind of campaign email.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Template key (`setup`, `booked`, `booked-scheduled`, `reminder`, `report`, `changed`, `link`, `generic-link`, `week`, `welcome`, `sheets`) | Core (with `sheets`, `booked-scheduled` for petition) | `email_template.source_key` (`src/lib/server/db/schema.ts` line 456), `EMAILS` (`src/lib/schedule/templates.ts`) |
| Subject and body text (including `{fill-in}` placeholders and `[bracketed]` held lines) | Core | `email_template.subject`, `email_template.body` (`src/lib/server/db/schema.ts` lines 457 to 458), workbook `Email templates` tab |
| Validation check status and tone (`green`, `amber`, `red`) | Core | `email_template.tone`, `email_template.check` (`src/lib/server/db/schema.ts` lines 459 to 460), `checkTemplate` (`src/lib/schedule/templates.ts` lines 83 to 106) |

- **States:** `Default` (using app's built-in words) or `Custom` checked as `Green` (`ok`, active), `Amber` (`held`, active with `[bracketed]` lines omitted), or `Red` (`blank`, `unknown`, `unfit`, `subject-lines`, `needs`, `missing`, falls back to app defaults and lists a Workbook problem).
- **Relationships:** Belongs to one Campaign (N:1). Renders many outgoing Messages (1:N). Invalid rows emit Workbook problems (1:N).
- **Calls to action:**
  - **Organizer:** View read/problem summary on `/home/connect` and `/home/problems`. Edited today in the workbook `Email templates` tab (no in-app editor yet).
  - **Viewer / Volunteer / Runner / Operator:** None.
- **Where it shows today:** `/home/connect`, `/home/problems`, and indirectly in `/messages`, `/messages/[step=step]`, `/messages/link`, `/week/email`.
- **Questions for Dom:** Will moved (app-only) campaigns edit **Message templates** inside Settings or Messages, since today templates can only be customized through the workbook?

#### 10. Needs-you item

- **Name:** **Needs-you item** (recommended, matching the `"Needs you"` cards and `/updates` heading). Other words now in use: `need`, `NeedItem`, `snooze`, `set aside`.
- **What it is:** One actionable exception or pending task surfaced to organizers until resolved, set aside for the day, or left open.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Kind (`answers`, `opened`, `after`, `buddy`, `fallback`, `reports`, plus petition/workbook kinds `sheets`, `collect`, `coming`, `petition`, `sheetlog`, `workbook`) | Core (subset for petition/workbook) | `NeedKind` (`src/lib/schedule/needs.ts`) |
| Summary words, optional person name, and detail link | Core | `NeedItem` (`src/lib/schedule/needs.ts`) |
| Primary action (link or POST button), timestamp, urgency (`late`), and priority (`leads`) | Core | `NeedItem` (`src/lib/schedule/needs.ts`) |
| Snooze expiry (`until`) and kind (`aside:` versus `leave`) | Core | `snooze` (`src/lib/server/db/schema.ts` lines 647 to 655) |

- **States:** `Active` (shown in Needs you card and `/updates` list) to `Set aside` (snoozed until tomorrow via `aside:`) or `Left open` (open spot snoozed until shift start) to `Resolved` (underlying condition cleared). `Set aside` items can move back to `Active` via `Bring back`.
- **Relationships:** Belongs to one Campaign (N:1). Points to one underlying Person, Shift, Booking, Shift report, Sheet stack, Sheet run, or Workbook problem (N:1).
- **Calls to action:**
  - **Organizer:** Perform the item's primary resolution action, open details, set aside for today (`src/routes/(app)/schedule/+page.server.ts` `?/notnow`), bring back (`?/bringback`), leave spot open (`?/leave`, `src/routes/(app)/refill/+page.server.ts` `?/leave`), or act on special sheet-log/suggestion items (`src/routes/(app)/updates/+page.server.ts` `?/linkagain`, `?/clearcells`, `?/keepstack`, `?/settle`, `?/keep`, `?/suggestion`).
  - **Viewer / Volunteer / Runner / Operator:** None.
- **Where it shows today:** `/schedule` (`NeedsCard.svelte`), `/updates`, `/petition/sheets`.
- **Questions for Dom:** Should `"Set aside for today"` and `"Leave it open"` be treated as two actions on one **Needs-you item** object, or should `"Leave it open"` live only on **Shift**?

#### 11. Change

- **Name:** **Change** (recommended, matching `/changes` and `change` table). Other words now in use: `history line`, `What happened`, `Updates`.
- **What it is:** One logged record of an edit, booking, or sign-up in the campaign that organizers review on Updates and can reverse with Undo.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Plain-English description (`words`), timestamp (`at`), and actor (`by`) | Core | `change.words`, `change.at`, `change.by` (`src/lib/server/db/schema.ts` lines 686 to 688) |
| Target record (`table_name`, `record_key`) and before/after JSON snapshots | Core | `change.table_name`, `record_key`, `before`, `after` (`src/lib/server/db/schema.ts` lines 689 to 692) |
| Batch ID (groups multi-row saves for all-or-nothing Undo) | Core | `change.batch` (`src/lib/server/db/schema.ts` line 697) |
| Undone timestamp (`undone_at`) and reversed-line pointer (`undoes`) | Core | `change.undone_at`, `change.undoes` (`src/lib/server/db/schema.ts` lines 693 to 695) |
| Workbook guard kept-words flag (`sheet_log_kept`) | Campaign (workbook sync) | `change.sheet_log_kept` (`src/lib/server/db/schema.ts` line 699) |

- **States:** `Active` (`undone_at` is null, eligible for Undo) to `Undone` (`undone_at` stamped, shown struck through, accompanied by a new Undo `Change` row pointing to it via `undoes`).
- **Relationships:** Belongs to one Campaign (N:1). References the changed Person, Place, Shift, Booking, Shift report, or Petition record (N:1 via `table_name` and `record_key`). Authored by one Team member or Volunteer (N:1).
- **Calls to action:**
  - **Organizer:** View in day-grouped feed on `/updates` and in action flash toasts, and reverse a batch via Undo (`src/routes/(app)/changes/+page.server.ts` `?/undo`).
  - **Viewer / Volunteer / Runner / Operator:** None.
- **Where it shows today:** `/updates`, `src/routes/(app)/+layout.svelte` (action flash toast), `/pipeline` (inline moved bar), `/export`.
- **Questions for Dom:** None.

---

### Campaign add-on objects (8)

#### 12. Sheet stack (Petition add-on)

- **Name:** **Sheet stack** (recommended, matching `sheet_stack` and `Stack ID`). Other words now in use: `stack`, `lot of paper`, `sheet_request`, `Sheet log` row, `sheets`.
- **What it is:** One lot of petition paper issued to a volunteer, tracked through delivery, collection, counting, and verification.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Volunteer (`person_key`) and sheet count | Campaign (petition) | `sheet_stack.person_key`, `sheets` (`src/lib/server/db/schema.ts` lines 830, 833), `Sheet log` `Circulator`, `Sheets` |
| Workbook Sheet log ID (`S####`), opened, closed, and unlinked timestamps | Campaign (petition + workbook sync) | `sheet_stack.sheet_log_id`, `opened_at`, `closed_at`, `unlinked_at` (`src/lib/server/db/schema.ts` lines 832, 834 to 837) |
| Delivery and collection details (`home_address`, `who_delivers`, `delivered`, `who_picks_up`, `next_pickup`, `notes`) | Campaign (petition) | `sheet_request` (`src/lib/server/db/schema.ts` lines 381 to 401), `Sheet log` columns |
| Computed custody stage (10 stages), best signature count, and overdue flag | Campaign (petition) | `src/lib/server/app/stages.ts`, `src/lib/schedule/signatureCount.ts` |

- **States:** Derived 10-stage lifecycle (`src/lib/server/app/stages.ts`, `docs/status-definitions.md`): `Need sheets` to `Drop-off/pickup scheduled` to `In use` (or `Shift cancelled, sheets out`) to `Due for pickup` to `Collection scheduled` to `Collected` to `Counted` to `Verified` (or `Cancelled`). Sync link state: `Linked`, `Unlinked` (`unlinked_at` set when workbook circulator changed), or `Closed` (`closed_at` set).
- **Relationships:** Belongs to one Campaign (N:1) and one Person (N:1). Links to Bookings via `sheet_plan.stack_id` and `booking.stack_sheet_id` (1:N), Sheet asks (1:N), and Sheet handoffs (1:N).
- **Calls to action:**
  - **Organizer:** View by stage (`/petition/stages`) and holder (`/petition/sheets`), assign giver (`src/routes/(app)/petition/giver/+page.server.ts` `?/assign`, `?/own`), mark received or handed to keeper (`src/routes/(app)/petition/sheets/+page.server.ts` `?/received`, `?/keeper`), relink or clear synced Sheet log cells (`src/routes/(app)/updates/+page.server.ts` `?/linkagain`, `?/clearcells`, `?/keepstack`, `src/routes/(app)/people/[key]/+page.server.ts` `?/linkagain`).
  - **Viewer / Volunteer / Runner / Operator:** None directly (Volunteers see derived `SheetsTag` on their Booking).
- **Where it shows today:** `/petition/sheets`, `/petition/stages`, `/people/[key]`, `/pipeline`, `/updates`, `/export`.
- **Questions for Dom:** Can the fresh app merge `sheet_stack` and `sheet_request` into one **Sheet stack** table instead of splitting mirrored and app-owned stack fields?

#### 13. Sheet run (Petition add-on)

- **Name:** **Sheet run** (recommended, matching `sheet_run` and the runner `"Sheet runs"` tab). Other words now in use: `run`, `errand`, `plan`, `delivery`, `drop-off`, `pickup`, `collection`.
- **What it is:** One planned delivery of blank petition sheets to a volunteer, or pickup of signed (or blank recovery) sheets from a volunteer.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Kind (`delivery` or `pickup`) and blank-recovery flag (`blank`) | Campaign (petition) | `sheet_run.kind`, `blank` (`src/lib/server/db/schema.ts` lines 725, 754) |
| Volunteer (`person_key`), assigned runner (`runner`, `runner_key`), and assigning organizer (`assigned_by`) | Campaign (petition) | `sheet_run.person_key`, `runner`, `runner_key`, `assigned_by` (`src/lib/server/db/schema.ts` lines 727 to 730, 750) |
| Date, location (`where_text`), `when_where` coordination line, sheet count, signature count, and runner's `taken` count | Campaign (petition) | `sheet_run.date`, `where_text`, `when_where`, `sheets`, `signatures`, `taken` (`src/lib/server/db/schema.ts` lines 731 to 738, 746 to 748) |
| Runner pool flag (`asked`), `runner_knows`, completion (`done_at`), and exception `flag` | Campaign (petition) | `sheet_run.asked`, `runner_knows`, `done_at`, `flag` (`src/lib/server/db/schema.ts` lines 735 to 739, 752) |
| Linked Booking (`booking_key`), closed delivery run (`closes_run`), and runner recommendations (`run_suggestion`) | Campaign (petition) | `sheet_run.booking_key`, `closes_run` (`src/lib/server/db/schema.ts` lines 742 to 744), `run_suggestion` (lines 847 to 857) |

- **States:** `Unassigned` (`runner_key` null, optionally `asked = true` in runner pool) to `Assigned` (`runner_key` set, `done_at` null) to `Done` (`done_at` set). Exception flags: `dropped` (runner said "I can't do it"), `not_come` (volunteer reported sheets did not arrive), `moved:<date>` (shift moved), `cancelled` (shift cancelled), `cancelled-kept` (organizer settled cancelled run), `replaced` (superseded by a new giver).
- **Relationships:** Belongs to one Campaign (N:1), one volunteer Person (N:1), and optionally one runner Person (N:1), one Booking (N:1), one Sheet ask (1:1), and one delivery Sheet run (`closes_run`, 1:1). Produces Sheet handoffs on completion (1:N).
- **Calls to action:**
  - **Organizer:** Plan or assign (`src/routes/(app)/petition/plan/+page.server.ts` default, `src/routes/(app)/petition/collector/+page.server.ts` default, `src/routes/(app)/pipeline/+page.server.ts` `?/give`, `?/self`), set when/where (`?/whenwhere`), mark done or drop (`src/routes/(app)/petition/sheets/+page.server.ts` `?/done`, `?/drop`, `/pipeline` `?/done`, `?/fetch`, `?/keep`, `?/gotthem`, `?/hasthem`), settle flagged runs (`src/routes/(app)/updates/+page.server.ts` `?/settle`, `?/keep`, `?/suggestion`).
  - **Runner:** View on `Sheet runs` calendar (`/v/[token]?cal=runs`), claim pool run (`src/routes/(public)/v/[token]/+page.server.ts` `?/takerun`), save when/where (`?/whenwhere`), complete with sheet count (`?/rundone`), hand back (`?/cantdo`).
  - **Volunteer:** Confirm blank delivery arrived or report not arrived (`src/routes/(public)/v/[token]/+page.server.ts` `?/gotblank`, `?/notcome`, `?/came`).
  - **Viewer / Operator:** None.
- **Where it shows today:** `/petition/sheets`, `/petition/plan`, `/petition/runners`, `/petition/collector`, `/petition/count`, `/pipeline`, `/updates`, `/people/[key]`, `/messages` (reminders), `/v/[token]` (volunteer and runner views), `/r/[token]`, `/export`.
- **Questions for Dom:** Should `org.runner_pool` (`sheet_run.asked`) and `run_suggestion` stay in the petition add-on model or be removed as unused?

#### 14. Sheet handoff (Petition add-on)

- **Name:** **Sheet handoff** (recommended, matching `handoff` and `"Log a handoff"`). Other words now in use: `handoff`, `receipt`.
- **What it is:** A recorded transfer of blank or signed petition sheets (and optional signature count) that updates volunteer custody, runner stock, and campaign totals.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Date, kind (`what_happened`), sheet count, and signature count | Campaign (petition) | `handoff.date`, `what_happened`, `sheets`, `signatures` (`src/lib/server/db/schema.ts` lines 408 to 413) |
| Volunteer (`person_key`), runner ledger link (`runner_key`), other party (`handed_by_or_to`), location (`where_text`), and notes | Campaign (petition) | `handoff.person_key`, `runner_key`, `handed_by_or_to`, `where_text`, `notes` (`src/lib/server/db/schema.ts` lines 407, 411, 415 to 418) |

- **States:** Immutable ledger entry (reversed only via Change Undo or a correcting entry). Kinds (`src/lib/server/app/petition.ts`): `Blank sheets delivered`, `Filled sheets picked up`, `Filled sheets dropped off`, `Sheets left at a drop spot`, `Turned in to campaign`, `Sheets passed to someone else`, `Signed sheets with runner`, `Own shift, from stock`, `Filled sheets turned in`.
- **Relationships:** Belongs to one Campaign (N:1), one volunteer Person (N:1), and optionally one runner Person (`runner_key`, N:1). Derived from or paired with Sheet stacks and Sheet runs.
- **Calls to action:**
  - **Organizer:** Log ad-hoc handoff in two steps (`src/routes/(app)/petition/handoff/+page.server.ts` `?/review`, `?/edit`, `?/save`), or create automatically when marking receipts/runs done (`/petition/sheets`, `/after`, `/pipeline`, `/petition/count`).
  - **Runner:** Create automatically via `?/rundone`, `?/fromstock`, or `?/carry` on `/v/[token]`.
  - **Volunteer:** Create automatically via `?/gotblank` or `?/came` on `/v/[token]`.
  - **Viewer:** See aggregate signature totals derived from handoffs on `/petition`.
  - **Operator:** None.
- **Where it shows today:** `/petition`, `/petition/sheets`, `/petition/stages`, `/petition/runners`, `/petition/handoff`, `/petition/plan`, `/petition/count`, `/after`, `/people/[key]`, `/pipeline`, `/schedule` (signature line), `/v/[token]`, `/export`.
- **Questions for Dom:** None.

#### 15. Sheet ask (Petition add-on)

- **Name:** **Sheet ask** (recommended, matching `sheet_ask`). Other words now in use: `I need more sheets`, `top-up`, `ask for more sheets`.
- **What it is:** A volunteer's request for extra blank petition sheets (count, pickup or drop-off, and delivery instructions), independent of booking a new shift.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Volunteer (`person_key`), requested sheet count, and method (`pickup` or `dropoff`) | Campaign (petition) | `sheet_ask.person_key`, `count`, `how` (`src/lib/server/db/schema.ts` lines 865 to 867) |
| Delivery instructions and request timestamp | Campaign (petition) | `sheet_ask.delivery_instructions`, `asked_at` (`src/lib/server/db/schema.ts` lines 868 to 869) |
| Giver assignment (`giver_kind`, `giver`, `giver_day`, `assigned_at`, `assigned_by`) and `closed_at` | Campaign (petition) | `sheet_ask.giver_kind`, `giver`, `giver_day`, `assigned_at`, `assigned_by`, `closed_at` (`src/lib/server/db/schema.ts` lines 877 to 882) |
| Links to next Booking (`booking_key`), Sheet run (`run_id`), and Sheet stack (`stack_id`) | Campaign (petition) | `sheet_ask.booking_key`, `run_id`, `stack_id` (`src/lib/server/db/schema.ts` lines 871 to 875) |

- **States:** `Open / Unassigned` (`closed_at` null, no giver or runner) to `Assigned` (giver named or delivery run assigned) to `Fulfilled / Closed` (delivery run done, blank sheets reached volunteer, or `closed_at` set). A second ask by the same person on the same day updates the open row.
- **Relationships:** Belongs to one Campaign (N:1) and one Person (N:1). Optionally links to one Booking (N:1), one Sheet run (1:1 in moved mode), or one Sheet stack (1:1 in synced mode).
- **Calls to action:**
  - **Volunteer:** Submit or update request (`src/routes/(public)/v/[token]/more/+page.server.ts` `?/send`).
  - **Organizer:** Assign a giver or take it on `/pipeline` (`src/routes/(app)/pipeline/+page.server.ts` `?/give`, `?/self`) or plan a delivery on `/petition/plan`.
  - **Viewer / Runner / Operator:** None directly.
- **Where it shows today:** `/v/[token]/more`, `/v/[token]` (turns `SheetsTag` to on the way), `/pipeline` (board card), `/petition/sheets` (`Asked for sheets` tab), `/updates`.
- **Questions for Dom:** None.

#### 16. Drop spot (Petition add-on)

- **Name:** **Drop spot** (recommended, matching `DropSpot` and Settings Q8). Other words now in use: `pickup spot`, `Collect at`, `Handoff location`.
- **What it is:** A named location where petition sheets are set aside for pickup or drop-off, paired with a Team member who acts as Petition Keeper.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Spot name | Campaign (petition) | `DropSpot.name` in `org.drop_spots` (`src/lib/server/db/schema.ts` lines 21, 57) |
| Petition Keeper (`taker`, Team member email or null) | Campaign (petition) | `DropSpot.taker` in `org.drop_spots` (`src/lib/server/db/schema.ts` line 21) |

- **States:** `Active` (named, with a current Team member as keeper or unassigned) or `Orphaned keeper` (the `taker` email was removed from `member`, flagged in Settings Q8). Maximum 5 per campaign today.
- **Relationships:** Embedded in one Campaign (N:1, JSONB array on `org.drop_spots`). Links to at most one Team member (`taker`, N:1). Referenced by name from Sheet plans, Shift reports, and Sheet handoffs.
- **Calls to action:**
  - **Organizer:** Add, rename, assign Petition Keeper, or clear spots (`src/routes/(app)/settings/+page.server.ts` `?/sheets`), choose a drop spot on `/petition/giver`, `/petition/collector`, `/people/[key]/sheets`, or `/people/[key]/report`.
  - **Runner:** See the default Petition Keeper's drop spot name in the return reminder on `/v/[token]?cal=runs`.
  - **Volunteer:** Choose a drop spot in after-shift report return options when offered.
  - **Viewer / Operator:** None.
- **Where it shows today:** `/settings`, `/people/[key]`, `/people/[key]/sheets`, `/people/[key]/report`, `/petition/giver`, `/petition/collector`, `/petition/sheets`, `/pipeline`, `/v/[token]?cal=runs`.
- **Questions for Dom:** Should **Drop spot** have its own stable ID (instead of matching by name string inside JSONB) so renaming a spot does not break existing links?

#### 17. Petition goal (Petition add-on)

- **Name:** **Petition goal** (recommended, matching `goal` and Settings Q7). Other words now in use: `Home` Settings, `home_setting`, `signature goal`.
- **What it is:** The campaign's signature target, deadline, weekly target, overdue threshold, and external signature count totals that drive Petition progress charts.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Target signatures, deadline (`by_date`), weekly goal, and overdue days | Campaign (petition) | `goal` (`src/lib/server/db/schema.ts` lines 705 to 712) and `home_setting` (lines 466 to 478) |
| External signature counts and history (`count_source`, `count_change`) | Campaign (petition + workbook) | `count_source`, `count_change` (`src/lib/server/db/schema.ts` lines 424 to 450, from workbook `Home data` tab) |

- **States:** `Not set` (no target, charts hide pace lines) or `Active` (target set. While the workbook is read, `home_setting` overrides `goal`. After moving over, `goal` is authoritative).
- **Relationships:** Belongs to one Campaign (1:1). Measures aggregate counts from Sheet stacks, Sheet handoffs, Bookings, and Signature checks.
- **Calls to action:**
  - **Organizer:** Set or update goal, deadline, weekly target, and overdue days (`src/routes/(app)/settings/+page.server.ts` `?/goal`).
  - **Viewer:** View signature totals, goal gauge, and pace charts on `/petition`.
  - **Volunteer / Runner / Operator:** None.
- **Where it shows today:** `/petition`, `/petition/sheets`, `/petition/stages`, `/petition/runners`, `/schedule` (Today board signature line), `/settings`, `/updates`.
- **Questions for Dom:** Should overdue days default to 7 or 10 when neither `Home data` nor `goal` sets one (`src/lib/workbook/tabs/sheetLog.ts` line 59 uses 7 while `src/lib/server/app/homeNumbers.ts` line 21 uses 10)?

#### 18. Signature check (Petition add-on)

- **Name:** **Signature check** (recommended, matching `"Record a check"`). Other words now in use: `signature_batch`, `valid rate`.
- **What it is:** One verification batch recording how many signatures were checked and how many were valid on a given date.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Check date | Campaign (petition) | `signature_batch.date` (`src/lib/server/db/schema.ts` line 717) |
| Signatures checked and signatures valid (`good`) | Campaign (petition) | `signature_batch.checked`, `good` (`src/lib/server/db/schema.ts` lines 718 to 719) |

- **States:** Logged entry (reconciled via Change Undo).
- **Relationships:** Belongs to one Campaign (N:1). Feeds the valid-rate card and estimated valid signatures on Petition progress (1:1 with Petition goal reporting).
- **Calls to action:**
  - **Organizer:** Record a check (`src/routes/(app)/petition/+page.server.ts` `?/check`, moved mode only).
  - **Viewer:** View computed valid rate (`N in 100`) on `/petition`.
  - **Volunteer / Runner / Operator:** None.
- **Where it shows today:** `/petition`.
- **Questions for Dom:** None.

#### 19. Workbook problem (Workbook sync add-on)

- **Name:** **Workbook problem** (recommended, matching `/home/problems` and `problem` table). Other words now in use: `Rows to fix`, `held write`, `Changes for the workbook`.
- **What it is:** A validation error found on a connected Google Sheet row or a synced app write that the workbook refused and held for review.
- **Attributes:**

| Attribute | Core or campaign | Source |
|---|---|---|
| Workbook tab name, 1-based row number, and column header | Campaign (workbook sync) | `problem.tab`, `row_number`, `column_name` (`src/lib/server/db/schema.ts` lines 557 to 561), `sheet_write.tab`, `row_number` (lines 911, 921) |
| Problem kind (25 kinds) and plain-language explanation | Campaign (workbook sync) | `problem.kind` (`src/lib/workbook/tabs/common.ts`), `src/lib/words.ts` |
| Held-write summary (`about`) and error kind (for failed synced writes) | Campaign (workbook sync) | `sheet_write.about`, `last_error`, `held_at`, `given_up_at`, `dismissed_at` (`src/lib/server/db/schema.ts` lines 919 to 935) |

- **States:** Read problem: `Open` (present in last good read, clears automatically on next clean read). Held write: `Held` or `Given up` (after 5 retries) to `Dismissed` (organizer clicked Dismiss).
- **Relationships:** Belongs to one Campaign (N:1). Points to a row in the connected Google Sheet (and for failed writes, the underlying Booking, Person, or Sheet stack).
- **Calls to action:**
  - **Organizer:** Open the workbook to fix a read problem (`/home/problems`), dismiss a held or given-up synced write (`src/routes/home/problems/+page.server.ts` `?/dismiss`).
  - **Volunteer:** Dismiss a plain dropped-booking notice on `/v/[token]` (`src/routes/(public)/v/[token]/+page.server.ts` `?/dismissnotice`).
  - **Viewer / Runner / Operator:** None.
- **Where it shows today:** `/home/problems`, `/home`, `src/routes/(app)/+layout.svelte` (count), `/schedule` (Today board fix tile), `/settings/move`, `/updates` (dropped writes), `/v/[token]` (dropped booking notice).
- **Questions for Dom:** None.

---

## Part C. The relationship grid

How the 11 core objects link to each other. Read row-to-column (for example, one Campaign has many People). Blank means no direct link.

| Object | Campaign | Team member | Person | Place | Shift | Booking | Shift report | Message | Message template | Needs-you item | Change |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **Campaign** | | has many (1:N) | has many (1:N) | has many (1:N) | has many (1:N) | has many (1:N) | has many (1:N) | has many (1:N) | has many (1:N) | has many (1:N) | has many (1:N) |
| **Team member** | belongs to (N:1) | | logs notes, contacts, reviews (1:N) | | | changes or confirms (1:N) | enters for volunteer (1:N) | marks sent or dismissed (1:N) | | snoozes or resolves (1:N) | authors (1:N) |
| **Person** | belongs to (N:1) | contacted by (N:1) | requests buddy (N:1) | | fits open shifts (M:N derived) | holds (1:N) | submits (1:N) | receives (1:N) | | triggers (1:N) | subject of (1:N) |
| **Place** | belongs to (N:1) | | | | hosts (1:N) | | rated by via Shift (1:N) | | | | subject of (1:N) |
| **Shift** | belongs to (N:1) | | matched with (M:N derived) | takes place at (N:1) | | filled by (1:N) | reported via Booking (1:N) | named in (1:N) | | triggers when open or past (1:N) | subject of (1:N) |
| **Booking** | belongs to (N:1) | changed by (N:1) | belongs to (N:1) | | fills one spot of (N:1) | | has at most one (1:1) | triggers (1:N) | | triggers when unconfirmed or cancelled (1:N) | subject of (1:N) |
| **Shift report** | belongs to (N:1) | entered by (N:1) | submitted by (N:1) | rates via Shift (N:1) | describes (N:1) | belongs to (1:1) | | triggers if overdue (1:N) | | triggers if missing or conflicting (1:N) | subject of (1:N) |
| **Message** | belongs to (N:1) | sent or dismissed by (N:1) | addressed to (N:1) | | references (N:1) | references (N:1) | references (N:1) | | rendered from (N:1) | | |
| **Message template** | belongs to (N:1) | | | | | | | renders (1:N) | | | |
| **Needs-you item** | belongs to (N:1) | snoozed by (N:1) | points to (N:1) | | points to (N:1) | points to (N:1) | points to (N:1) | | | | |
| **Change** | belongs to (N:1) | authored by (N:1) | records edit to (N:1) | records edit to (N:1) | records edit to (N:1) | records edit to (N:1) | records edit to (N:1) | | | | reverses (1:1 via `undoes`) |

---

## Part D. Calls to action by audience

What each audience can do to each of the 11 core objects today (blank means no access or no actions).

| Audience | Campaign | Team member | Person | Place | Shift | Booking | Shift report | Message | Message template | Needs-you item | Change |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **Organizer** | Connect, check, or stop workbook. Toggle pages and add-ons. Edit time zone, contact, onboarding URL. Move over or undo move. Export backup. | Add, rename, toggle private-event access, remove. Save own Pipeline view. | Add, import, edit, call/log contact, note, remind, tag, review, set buddy, toggle runner, mint/revoke link, archive. | Add, edit schedule/details, add event shift, toggle `to_confirm`, remove. | Adjust spots, refill open spot, leave open, add after-shift note. | Book, pencil in, record yes/no, confirm, move, cancel, undo cancel, toggle +1, record attendance. | Enter for volunteer, resolve sheet count, set collector/time. | Open in Gmail or SMS, copy, mark sent, undo sent, dismiss, bring back, edit week recipients. | View read/error summary (edit in workbook only). | Resolve via primary action, open details, set aside, bring back, leave open. | Review feed on Updates, reverse via Undo. |
| **Viewer** | View name, mode, and last-matched time. | Sign in and sign out. | See short name on Schedule only. | View names on Schedule and Petition charts (private events if allowed). | View shifts and spot marks on Schedule. | See short name on Schedule only. | | | | | |
| **Volunteer** | View name and turned-off contact info. | | Sign up (moved), find own Volunteer Scheduling Page, edit usual days, set buddy preference, edit drop-off note. | View offered non-private places (masked if `to_confirm`), rate or suggest places. | Browse and filter open shifts by date, time, ward, priority. | Book, swap, confirm, cancel, undo cancel, give cancel reason, download `.ics`. | Submit after-shift report and place suggestion. | | | | |
| **Runner** | View name and turned-off contact info. | | Update own carried sheet counts. View assigned volunteer contact and address. | | | Use sheets from own stock for own shift. | | | | | |
| **Operator** | Create campaign. Toggle `mirror` and `synced` workbook modes. | Add initial team member on `/admin`. | | | | | | | | | |

---

## Part E. One word for each thing

All 24 concepts from `docs/primitives/primitive-evidence.md` Part B ("Words for the same thing"), with usage counts from a case-insensitive Python regex scan across all 302 `.ts`, `.svelte`, and `.css` files under `src/` (`find src -type f \( -name '*.ts' -o -name '*.svelte' -o -name '*.css' \) | wc -l` returns 302).
Because Lea and Dennis spend most of their time in the Google Sheets workbook, workbook tab and column names carry heavy weight unless a word is tied to this single campaign or collides with another concept.
Every row below is marked **Decision for Dom**.

| # | Concept | Words in use and where each appears | Count in `src/` (hits / files / `.svelte`) | In workbook? | Recommended word | Reason (one line) | Status |
|---|---|---|---|---|---|---|---|
| 1 | A scheduled shift and its open capacity | `shift` (`src/lib/server/db/schema.ts`, `/schedule`), `spot` / `open spot` (`src/lib/schedule/fit.ts`, `src/lib/components/OpenSpots.svelte`), `slot` (`src/lib/components/DayRow.svelte`, `src/lib/workbook/shape.ts`), `Unassigned shifts` (`src/lib/server/app/today.ts` line 38) | `shift`: 2,354 / 166 / 399. `spot`: 699 / 114 / 191. `slot`: 73 / 14 / 47. `Unassigned shifts`: 1 / 1 / 0. | `Shifts` tab, `Spots` column, `Form slots` | **Shift** (for the time block) and **spot** (for one open seat) | Matches the workbook's `Shifts` tab and `Spots` column while dropping `slot` and `Unassigned shifts`. | Decision for Dom |
| 2 | A volunteer | `person` / `People` (`src/lib/server/db/schema.ts`, `/people`), `volunteer` (`src/lib/workbook/shape.ts`, `/v/[token]`), `circulator` (`src/lib/workbook/shape.ts` `Sheet log`, `src/lib/server/app/petition.ts`) | `person`/`people`: 2,223 / 181 / 324. `volunteer`: 704 / 177 / 180. `circulator`: 96 / 21 / 0. | `People` tab, `Shifts` `Volunteer`, `Sheet log` `Circulator` | **Person** (list/record) and **Volunteer** (role) | Matches the workbook's `People` tab and `Volunteer` column, and leaves `circulator` inside the petition add-on only. | Decision for Dom |
| 3 | A place where shifts or handoffs happen | `place` / `Places` (`src/lib/server/db/schema.ts`, `/places`), `location` (`src/lib/workbook/shape.ts` `Shifts` `Location`), `event` (`src/lib/server/db/schema.ts`), `site` (`src/lib/workbook/shape.ts` line 118), `drop spot` (`org.drop_spots`), `Handoff location` / `Collect at` (`Sheet log`) | `place`: 1,003 / 122 / 229. `event`: 1,110 / 104 / 36. `location`: 115 / 19 / 13. `drop spot`: 77 / 24 / 7. `Handoff location`: 14 / 5 / 0. `Collect at`: 9 / 5 / 0. `site`: 5 / 4 / 0. | `Places` tab (`Type` `Location` or `Event`), `Shifts` `Location`, `Sheet log` `Handoff location`, `Collect at` | **Place** (with `regular` and `event` kinds) and **Drop spot** (petition) | Matches the unified `Places` tab and `/places` page while keeping `Drop spot` separate for sheet hand-ins. | Decision for Dom |
| 4 | Booking states and display words | `pencilled` / `Tentative` / `Asked` / `Waiting for your answer`, `booked` / `Tentative` / `Not confirmed yet`, `confirmed` / `Coming` / `Confirmed, sheets scheduled` / `Confirmed with sheets`, `moved` / `Rescheduled`, `cancelled` / `Canceled` / `Can't make it` / `dropped`, `declined` / `Said no` | `booked`: 354 / 81 / 90. `moved`: 393 / 95 / 88. `cancelled`: 209 / 43 / 13. `confirmed`: 126 / 36 / 12. `pencilled`: 84 / 29 / 30. `Coming`: 55 / 24 / 15. `Tentative`: 40 / 19 / 7. `Can't make it`: 16 / 12 / 9. `Said no`: 15 / 12 / 5. `declined`: 11 / 5 / 1. `Not confirmed yet`: 8 / 4 / 1. `Rescheduled`: 8 / 6 / 1. | `Shifts` `Status`: `Tentative`, `Confirmed, sheets scheduled`, `Confirmed with sheets`, `Rescheduled`, `Cancelled` | **Tentative** (unconfirmed), **Confirmed**, **Rescheduled**, **Cancelled**, **Declined** | Aligns core states directly with Lea and Dennis's live `Shifts` `Status` dropdown and removes the `Tentative`/`pencilled`/`booked` split. | Decision for Dom |
| 5 | Attendance outcomes | `showed` (`src/lib/server/db/schema.ts` line 303), `came` (`src/lib/workbook/cells.ts` line 205), `Went` (`src/lib/workbook/cells.ts` line 183), `no-show` / `No show` (`src/lib/workbook/cells.ts` line 206), `Didn't go` (`src/lib/schedule/pipeline.ts` line 498) | `Went`: 203 / 36 / 20. `came`: 55 / 33 / 7. `no-show`/`No show`: 47 / 16 / 2. `showed`: 28 / 15 / 5. `Didn't go`: 4 / 3 / 0. | `Shifts` `Status`: `Went`, `No-show` | **Went** and **No-show** (plus optional **Late**) | Matches the live `Shifts` `Status` words directly and is plain English for both organizers and volunteers. | Decision for Dom |
| 6 | A stack of petition sheets | `stack` / `sheet_stack` (`src/lib/server/db/schema.ts` line 826), `lot of paper` (`src/lib/server/db/schema.ts` line 825), `sheet_request` (`src/lib/server/db/schema.ts` line 381), `sheets` (`/petition/sheets`) | `sheets`: 2,024 / 118 / 339. `stack`/`sheet_stack`: 771 / 57 / 33. `sheet_request`: 46 / 17 / 0. `lot of paper`: 6 / 4 / 0. | `Shifts` `Stack ID`, `Sheet log` tab (`Sheets`) | **Sheet stack** (short: **stack**) | Matches `Stack ID` in the workbook and `sheet_stack` in code, replacing `lot of paper` and `sheet_request`. | Decision for Dom |
| 7 | A planned sheet trip | `run` / `sheet_run` (`src/lib/server/db/schema.ts` line 723), `errand` (`src/lib/server/db/schema.ts` line 665), `plan` (`/petition/plan`), `delivery` / `drop-off` / `drop`, `pickup` / `pick-up` / `collection` | `run`/`sheet_run`: 1,596 / 92 / 169. `pickup`/`pick-up`: 817 / 71 / 74. `drop-off`/`dropoff`: 387 / 62 / 47. `delivery`/`deliver`: 262 / 38 / 26. `collection`: 39 / 17 / 5. `errand`: 4 / 4 / 0. | `Sheet log` `Drop-off/pickup scheduled`, `Collection scheduled` | **Sheet run** (kinds: **delivery** and **pickup**) | Matches the runner `"Sheet runs"` tab and `sheet_run.kind`, retiring `errand` and `plan`. | Decision for Dom |
| 8 | People who move or hold petition sheets | `runner` (`src/lib/server/db/schema.ts` line 729), `giver` (`sheet_plan.giver`), `Who delivers` (`Sheet log`), `collector` / `Who collects` (`Sheet log`), `Who picks up` (`sheet_request`), `retriever` (`booking.retriever`), `Petition Keeper` / `taker` (`DropSpot.taker`) | `runner`: 916 / 68 / 137. `giver`: 239 / 27 / 17. `collector`/`Who collects`: 215 / 24 / 10. `retriever`: 78 / 19 / 0. `Petition Keeper`/`taker`: 65 / 17 / 11. `Who delivers`: 25 / 10 / 0. `Who picks up`: 22 / 10 / 1. | `Sheet log` `Who delivers`, `Who collects`, `Petition Keeper` | **Runner** (role), **Petition Keeper** (drop-spot holder), and action roles **Who delivers** / **Who collects** | Keeps the workbook's exact three people concepts and drops internal aliases `giver`, `retriever`, `Who picks up`, and `taker`. | Decision for Dom |
| 9 | Signed-in users and organization | `org`, `group` (collides with volunteer `group` label), `campaign`, `member` / `team member`, `organizer`, `viewer`, `staff` | `group`: 2,122 / 148 / 100. `org`: 845 / 94 / 2. `organizer`: 455 / 101 / 75. `member`: 439 / 65 / 29. `viewer`: 86 / 23 / 39. `team`: 68 / 16 / 13. `campaign`: 39 / 19 / 9. `staff`: 14 / 7 / 0. | `Home` `VHQ_Team`, `People` `Staff` | **Campaign** (workspace), **Team member** (`Organizer` or `Viewer`), and **Group** (volunteer label only) | Breaks the live `group` collision cleanly so `group` never means both the tenant and a volunteer tag. | Decision for Dom |
| 10 | Volunteer links and pages | `Volunteer Scheduling Page` (`src/lib/schedule/templates.ts` line 182), `scheduling link` (`/people/[key]`), `own link` (`src/lib/schedule/ownLink.ts`), `Web app link` (`People` column), `your link` (`templates.ts`), `sign-up link` / `Generic scheduling link` (`/join/[slug]`) | `scheduling link`: 65 / 31 / 17. `Volunteer Scheduling Page`: 27 / 20 / 12. `your link`: 23 / 4 / 2. `sign-up link`: 17 / 9 / 9. `Web app link`: 9 / 5 / 0. `own link`/`ownLink`: 8 / 7 / 3. `Generic scheduling link`: 3 / 1 / 0. | `People` `Web app link` | **Volunteer Scheduling Page** (personal `/v/[token]`) and **Sign-up link** (shared `/join/[slug]`) | Follows Dom's standing rule ("Always write the Volunteer Scheduling Page, never own page") and separates it from the shared finder link. | Decision for Dom |
| 11 | Volunteer intake form | `Onboarding form` / `Onboarding form on file` (`src/lib/workbook/shape.ts` line 11), `Setup form` / `setup_form_url` / `setup_on_file` / `?/setupform` (`src/lib/server/db/schema.ts` lines 51, 185) | `Onboarding form`: 63 / 23 / 5. `Setup form`/`setup_form`/`setup_on_file`/`setupform`: 45 / 17 / 2. | `People` `Onboarding form on file` | **Onboarding form** | Matches Lea's live form and the renamed `People` header, retiring the legacy `Setup form` wording. | Decision for Dom |
| 12 | Priorities | `priority_star` / `starred` (`★`), `Places.Priority` / `priority site` (`◆`), `priority twice` (`★◆`), `Priority shift` (volunteer UI), `priority spot` (`src/lib/server/app/today.ts` line 46), `weekly priorities` (`priority` table) | `priority`/`priorities`: 264 / 43 / 59. `priority_star`/`starred`: 17 / 11 / 0. `Priority shift`: 5 / 2 / 1. `priority spot`: 5 / 4 / 0. `priority site`: 1 / 1 / 0. | `Places` `Priority`, `Priority data` tab | **Priority place** (always, `◆`) and **Priority shift** (specific date, `★`) | Separates the two real levels cleanly and aligns with the volunteer badge `★ Priority shift`. | Decision for Dom |
| 13 | Post-shift reporting | `shift_report` (`src/lib/server/db/schema.ts` line 792), `after-shift report` (`src/lib/workbook/shape.ts` line 51), `after-event report`, `signature collection report`, `After action`, `follow-up` (collides with `follow_up` contact reminder), `How did it go?` | `shift_report`: 103 / 27 / 0. `follow-up`/`followUp`: 63 / 16 / 8. `after-shift report`: 14 / 9 / 1. `signature collection report`: 8 / 7 / 2. `How did it go?`: 7 / 5 / 1. `After action`: 4 / 2 / 2. `after-event report`: 3 / 3 / 0. | `Shifts` `Report note`, `Emails sent` `After-shift` | **Shift report** (object) and **Follow-up reminder** (contact reminder only) | Breaks the `follow-up` collision and works for non-petition campaigns too (keeping `How did it go?` as the friendly email subject). | Decision for Dom |
| 14 | Getting sheets back | `way back` (`src/lib/schedule/custody.ts` line 80), `return plan` / `Sheet return` (`src/lib/schedule/pipeline.ts` line 28), `return_how` (`src/lib/server/db/schema.ts` line 772) | `way back`: 89 / 26 / 4. `return_how`: 87 / 17 / 0. `return plan`/`Sheet return`: 17 / 10 / 3. | `Sheet log` `Collection scheduled`, `Who collects` | **Return plan** | Clearer than `way back` as a cross-campaign attribute label while still plain English. | Decision for Dom |
| 15 | Top-up sheet requests | `sheet_ask` (`src/lib/server/db/schema.ts` line 863), `more sheets` / `I need more sheets` (`/v/[token]/more`), `top-up` (`src/lib/workbook/shape.ts` line 73) | `sheet_ask`: 54 / 12 / 0. `more sheets`: 38 / 18 / 9. `top-up`: 16 / 9 / 0. | `Sheet log` `For shift` (top-up row) | **Sheet ask** (object) and **More sheets** (volunteer button) | Keeps the object name concise (`Sheet ask`) while preserving the volunteer's natural phrase (`I need more sheets`). | Decision for Dom |
| 16 | Signature counts across stages | `signatures`, `with_circulator`, `Signatures reported`, `Reported on shifts`, `in_field_hands` / `Turned in` / `Signatures counted`, `validated` / `Signatures verified` / `good` | `signatures`: 508 / 72 / 100. `validated`: 85 / 17 / 13. `with_circulator`: 71 / 18 / 0. `in_field_hands`: 36 / 12 / 0. `Signatures reported`: 21 / 12 / 0. `Turned in`: 19 / 6 / 5. `Reported on shifts`: 16 / 9 / 0. `Signatures counted`: 14 / 9 / 0. `Signatures verified`: 7 / 6 / 0. | `Shifts` `Signatures reported`, `Sheet log` `Signatures counted`, `Signatures verified` | **Reported**, **Counted**, and **Verified** signatures | Matches the three exact live workbook columns in `Shifts` and `Sheet log` and replaces `with_circulator`, `in_field_hands`, `Turned in`, and `good`. | Decision for Dom |
| 17 | Geography and areas | `part of town`, `quadrant`, `area`, `ward`, `Preferred areas to volunteer`, `wants_to_petition_near` | `ward`: 256 / 23 / 86. `area`: 167 / 46 / 31. `quadrant`: 88 / 26 / 6. `part of town`: 50 / 21 / 11. `wants_to_petition_near`: 9 / 5 / 0. `Preferred areas to volunteer`: 6 / 6 / 0. | `Places` `Area`, `Quadrant`, `People` `Preferred areas to volunteer`, `Home quadrant`, `Ward` | **Area** (generic core word, with campaign-configured area list such as wards or neighborhoods) | Works for any city or campaign without hardcoding DC wards or quadrants, while still matching `Places` `Area` and `People` `Preferred areas to volunteer`. | Decision for Dom |
| 18 | Delivery instructions and coordination notes | `Drop-off instructions` (`person.drop_off_instructions`), `Delivery instructions` (`Sheet log`, `sheet_plan`, `sheet_ask`), `drop-off note` (`dropOffNote.ts`), `When and where` (`sheet_run.when_where`) | `When and where`/`when_where`: 121 / 13 / 24. `Delivery instructions`: 43 / 8 / 0. `drop-off note`: 30 / 6 / 5. `Drop-off instructions`: 22 / 10 / 0. | `People` `Drop-off instructions`, `Sheet log` `Delivery instructions` | **Delivery instructions** (standing address note) and **When and where** (one run's agreed meeting) | Matches `Sheet log` `Delivery instructions` for the address note and keeps `When and where` distinct for a live runner meeting. | Decision for Dom |
| 19 | Hiding or postponing a Needs-you item | `snooze` (`src/lib/server/db/schema.ts` line 647), `Not now` (`?/notnow`), `Set aside` (`Set aside for today`), `Leave it open` (`?/leave`) | `snooze`: 18 / 4 / 0. `Set aside`: 18 / 8 / 3. `Not now`/`notnow`: 15 / 7 / 1. `Leave it open`/`Leave this spot open`: 7 / 4 / 2. | None (app-only) | **Set aside** (for today) and **Leave open** (open shift until start) | Matches the visible organizer labels and drops internal jargon `snooze` and `Not now`. | Decision for Dom |
| 20 | Workbook validation issues | `problem` / `Problems` (`src/lib/server/db/schema.ts` line 550, `/home/problems`), `Rows to fix` (`src/lib/server/app/today.ts` line 68) | `problem`/`Problems`: 144 / 34 / 13. `Rows to fix`/`rowsToFix`: 13 / 8 / 2. | `Problems` (app), `Needs Attention` (workbook) | **Rows to fix** (UI label) and **Workbook problem** (object) | Uses plain action words for organizers while matching `problem` in code and `/home/problems`. | Decision for Dom |
| 21 | Runner recommendation | `run_suggestion` (`src/lib/server/db/schema.ts` line 847), `recommend` / `recommendation` (`src/lib/components/RecommendPop.svelte`) | `recommend`/`recommendation`: 48 / 11 / 17. `run_suggestion`: 18 / 5 / 0. | None (app-only, unwired) | **Runner suggestion** (or drop if unwired feature is retired) | Plain English if kept, and avoids overloading `recommendation`. | Decision for Dom |
| 22 | Bringing an extra person | `plus_one` / `+1` (`src/lib/server/db/schema.ts` line 301), `Bringing a friend` (`src/lib/schedule/templates.ts` line 165), `going_with_friend` (`src/lib/server/db/schema.ts` line 297, unused) | `plus_one`/`+1`: 67 / 14 / 22. `Bringing a friend`: 3 / 2 / 0. `going_with_friend`: 2 / 1 / 0. | Unused `Going with a friend` column on `Shifts` | **+1** (in compact lists) and **Bringing a guest** (in forms/messages) | Matches the active `plus_one` / `+1` badge and separates it cleanly from the retired `Going with a friend` column. | Decision for Dom |
| 23 | Welcome email tracking column | `Email Status` (`src/lib/workbook/shape.ts` line 20), `Welcome email sent` / `welcome_sent` (`src/lib/workbook/shape.ts` line 21, `person.welcome_sent`) | `Welcome email sent`/`welcome_sent`: 10 / 5 / 2. `Email Status`: 6 / 3 / 2. | `People` `Email Status` (replaced `Welcome email sent`) | **Email status** | Matches the live workbook column `Email Status` introduced on 2026-12-09 (`docs/status-definitions.md` line 22). | Decision for Dom |
| 24 | History and Updates | `change` / `changes` (`src/lib/server/db/schema.ts` line 682, `/changes`), `history`, `Updates` (`/updates`), `What happened` (`src/routes/(app)/updates/+page.svelte`) | `change`/`changes`: 646 / 113 / 118. `history`: 146 / 51 / 28. `Updates`: 86 / 27 / 19. `What happened`: 13 / 12 / 6. | None (app-only) | **Change** (one history record) and **Updates** (the screen) | Matches the `/updates` nav tab and the `change` record that Undo acts on. | Decision for Dom |

---

## Part F. What every object shares

This table lists the common attributes and calls to action across the 11 core objects.
A primitive contract such as "show one record" or "list records" can rely on these shared traits instead of naming a specific object.
(`Yes` = present today, `Partial` = present on some variants or derived only, `No` = absent today.)

| Shared trait | Campaign | Team member | Person | Place | Shift | Booking | Shift report | Message | Message template | Needs-you item | Change | Notes for primitives |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **Unique identifier (`id` or `source_key`)** | Yes (`id`) | Yes (`id`) | Yes (`source_key`) | Yes (`source_key`) | Yes (`source_key`) | Yes (`source_key`) | Yes (`booking_key`) | Yes (`about`) | Yes (`source_key`) | Yes (`id`) | Yes (`id`) | Every core object can be addressed stably in URLs, forms, and actions. |
| **Campaign scope (`org_id`)** | Yes (self) | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Enforced by `forOrg` (`src/lib/server/db/scope.ts`) on every group query. |
| **Display name or title** | Yes (`name`) | Yes (`name` or email) | Yes (`name`) | Yes (`name` / `event`) | Partial (derived from place + date/time) | Partial (derived from person + shift) | Partial (derived from person + shift) | Yes (`subject` / step) | Yes (`EMAILS` name) | Yes (`words`) | Yes (`words`) | Every record can produce one primary title string for headings and list rows. |
| **Status or state** | Yes (`mode`) | Partial (active only) | Yes (`status` + pipeline stop) | Yes (`send_volunteers`, `to_confirm`, `archived`) | Partial (derived open/full/past) | Yes (`state` + `attendance`) | Yes (due/sent/locked) | Yes (waiting/sent/dismissed) | Yes (`tone` + `check`) | Yes (active/set aside/left open) | Yes (active/undone) | 10 of 11 have a meaningful state or status badge (all except Team member). |
| **Summary or secondary line** | Yes (`lastMatched`) | Yes (`role`, `email`) | Yes (contact, usual days) | Yes (address, hours) | Yes (fill ratio, spots) | Yes (time, sheet tag) | Yes (ratings, counts) | Yes (recipient, due) | Yes (check words) | Yes (`details`) | Yes (`at`, `by`) | Supports a standard two-line list row or card subtitle. |
| **Notes** | Partial (weekly note) | No | Yes (`notes` + `note` table) | Partial (`event.notes` only) | Yes (`after_note`) | Yes (`notes`) | Yes (`note`) | No | No | No | No | Present on 5 core objects (and partially on Campaign and Place). |
| **Key date or timestamp** | Yes (`last_matched_at`) | Yes (`created_at`) | Yes (`last_contact`, `first_seen_at`) | Partial (`event.date`) | Yes (`date`, `start_time`) | Yes (`asked_at`, `answered_at`) | Yes (`finished_at`) | Yes (`at` when sent) | No | Yes (`at`) | Yes (`at`) | Drives chronological sorting, overdue checks, and calendar views. |
| **Change history and Undo (`change`)** | Partial (`?/pages`, `?/petition`, `?/sheets`) | No | Yes | Yes | Yes | Yes | Yes | Partial (`?/dismiss` only) | No | No | Yes (reverses itself) | Core editing objects (`Person`, `Place`, `Shift`, `Booking`, `Shift report`) all participate in tracked Undo batches (`src/lib/server/app/history.ts`). |
| **Archive or remove action** | No | Yes (`?/remove`, hard delete) | Yes (`?/archive`, soft) | Yes (`?/remove`, soft `archived`) | No | Yes (`?/cancel`, state change) | No | Yes (`?/dismiss`) | No | Yes (`?/notnow`, `?/leave`) | No | Soft archive is consistent on Person and Place. Team member hard-deletes, and Booking cancels. |
| **Search or filter support** | No | No | Yes (`show`, `group`, `q`) | Yes (`kind`, `q`) | Yes (`zoom`, `day`, `tod`, `ward`, `pri`) | Partial (via Person/Shift/Pipeline) | No | Yes (`step`) | No | Yes (`kind`) | Partial (`updates_since` window) | Search and `SwitchBank` filtering apply to the main collection objects (`Person`, `Place`, `Shift`, `Message`, `Needs-you item`). |
| **Workbook mirror link (`source_row`, `sheet_id`)** | Yes (`workbook_id`) | No | Yes | Yes | Yes | Yes | Partial (writes 4 `Shifts` cells) | No | Yes | No | No | Only mirrored objects carry workbook row links, optional for app-only campaigns. |

---

## Part G. Campaign-specific and hardcoded

Every place in `src/` where a person's name, contact details, place name, ward, quadrant, email domain, or petition-specific rule is written into code instead of read from a campaign setting.
(Sources: `docs/primitives/primitive-evidence.md` Parts C, D, and E.)

| File and line | What is hardcoded | What it would be as a setting |
|---|---|---|
| `src/lib/schedule/contact.ts` lines 6 to 16 | One organizer's first name (Dennis), campaign email address, and phone number in `CONTACT` and `CALL_OR_TEXT`. | Read from **Campaign** contact settings (`org.contact_name`, `org.contact_phone`, `org.contact_email`), or a dedicated day-of contact setting. |
| `src/lib/components/CallDennis.svelte` lines 1 to 12 | Component named for Dennis, rendering `tel:` and `sms:` buttons from hardcoded `CONTACT`. | Generic last-hour contact component reading **Campaign** contact settings (hidden if no phone is set). |
| `src/lib/components/ContactFooter.svelte` lines 5 to 11 | Public footer email, text, and call links read hardcoded `CONTACT` instead of `org.contact_*`. | Read **Campaign** contact settings, showing only the channels the campaign configured. |
| `src/lib/schedule/lastHour.ts` lines 7, 28, 31 | Last-hour refusal strings embed hardcoded `CALL_OR_TEXT` (Dennis's name and phone) and a fixed 60-minute cutoff. | Read **Campaign** contact name/phone and an optional configurable last-hour cutoff (default 60 minutes). |
| `src/lib/schedule/dennisWords.ts` lines 1 to 49 | Module named for Dennis. Default pre-shift checklist hardcodes `[Dennis's instructions]`, 8.5 x 14 legal paper, black pen, two clipboards with campaign QR code, palm cards, circulator affidavit, and DC Board of Elections voter registration link. | Store per-campaign pre-shift checklist in **Message template** (`booked` / `booked-scheduled`) or a campaign checklist setting, with petition items shown only when petition add-on is on. |
| `src/lib/components/MessageCard.svelte` line 70, `src/lib/components/StepRow.svelte` line 52, `src/routes/(app)/messages/[step=step]/+page.svelte` line 58 | Held-placeholder UI badges hardcode Dennis's name (`"line(s) wait(s) for Dennis"`). | Use neutral text (`"waiting to be filled in"`) or the campaign's configured contact name. |
| `src/lib/components/ShiftCalendar.svelte` line 66 | Empty-calendar prompt hardcodes Lea's name (`"Check back soon, or call Lea."`). | Read **Campaign** contact name and phone, or show neutral text (`"Check back soon, or contact your organizer."`). |
| `src/routes/(public)/join/[slug]/+page.svelte` lines 19, 21, 58 | Pending-review copy names Lea and Dennis explicitly, and spam notes hardcode the campaign email domain. | Read reviewer wording (generic `"An organizer"` or campaign setting) and a **Campaign** `email_domain` (or sender address) setting. |
| `src/routes/(public)/join/[slug]/new/+page.svelte` line 65, `src/routes/(public)/v/[token]/+page.svelte` line 283 | Confirmation spam-folder notes hardcode the campaign email domain. | Read **Campaign** `email_domain` setting (omit line if blank). |
| `src/lib/server/app/needs.ts` line 397, `src/lib/server/sync/sheetLog.ts` lines 1338, 1408 | Undo flash strings hardcode Dennis's name (`"The Sheet log kept Dennis's words."`). | Use neutral wording (`"The Sheet log kept the workbook's words."`). |
| `src/lib/server/db/schema.ts` line 165, `src/lib/workbook/shape.ts` line 145, `src/lib/workbook/tabs/people.ts` lines 16, 64, `src/routes/(app)/people/[key]/+page.svelte` line 549 | Candidate-named category column on `person` (`ankits_category`, workbook header for candidate category). | Replace with generic custom fields or **Person** labels in the fresh app. |
| `src/routes/privacy/+page.svelte` lines 10 to 12, 83, `src/routes/terms/+page.svelte` lines 10 to 11, 38, 48 | Operator full name, operator email, and District of Columbia governing law hardcoded in legal pages. | Deployment-level operator config (environment or operator settings table). |
| `src/lib/schedule/wards.ts` lines 6 to 22, `src/lib/components/PlaceForm.svelte` lines 3, 24, 31 to 43, `src/lib/components/OpenSpots.svelte` lines 4, 22, 35, `src/lib/components/SpotPicker.svelte` lines 264 to 271 | DC's 8 wards (`Ward 1` to `Ward 8`) and 4 quadrants (`NW`, `NE`, `SE`, `SW`) hardcoded as filter choices, regexes, and CSS classes. | Per-campaign **Areas** list on **Campaign** (empty hides the area filter, and any campaign defines its own neighborhoods, districts, or wards). |
| `src/lib/schedule/fit.ts` lines 108 to 147, `src/lib/server/app/runner.ts` lines 42 to 43, 70, 132 to 154, `src/lib/server/app/people.ts` line 286 | DC 4-quadrant proximity map (`NW`/`NE`/`SE`/`SW`) used for volunteer fit scoring and runner nearness. | Match against the campaign's configured **Areas** list (with optional proximity pairs if needed). |
| `src/lib/schedule/address.ts` lines 16 to 19, `src/lib/server/app/moreSheets.ts` lines 43 to 55 | Hardcoded Washington, DC address formatting (`endsWithQuadrant`, `"Washington, DC <ZIP>"`). | Optional default city/state on **Campaign** (or free-form street, city, state, postal code). |
| `src/lib/server/db/schema.ts` lines 168, 171, 173, 175, 239, `src/lib/workbook/tabs/people.ts` lines 67 to 92 | DC-specific and partisan voter-file columns (`dc_resident`, `ward`, `home_quadrant`, `est_dc_residents`, `van_id`). | Move to optional custom fields on **Person** and **Place**, or campaign add-on fields. |
| `src/routes/(public)/v/[token]/+page.svelte` line 194, `src/routes/(public)/v/[token]/report/+page.svelte` line 165 | Placeholder examples name DC transit (`"Sat 9 am, Brookland Metro"`, `"Metro stop"`). | Generic neutral placeholders (such as `"Sat 9 am, library entrance"` or campaign-configured examples). |
| `src/lib/schedule/moreWords.ts` lines 4 to 43, `src/lib/components/SheetsQuestions.svelte` lines 24 to 25 | Petition rules hardcoded: 8.5 x 14 legal paper, 10 signature rows per sheet, `"Most people take 3 to 5 sheets"`, `MAX_ASK = 500`. | Per-campaign petition add-on settings (`rows_per_sheet`, `typical_sheets`, `paper_size_note`, `max_sheets_per_ask`). |
| `src/lib/schedule/ics.ts` line 26 | Calendar event title always prefixes `"Petition shift: "` regardless of `org.petition_on`. | Prefix with configurable shift title (default `"Volunteer shift: "`, or `"Petition shift: "` when petition add-on is on). |
| `src/lib/schedule/custody.ts` lines 1 to 182, `src/lib/workbook/tabs/sheetLog.ts` line 59, `src/lib/server/app/homeNumbers.ts` line 21 | Hardcoded late thresholds (`notCalledDays: 3`, `sheetsSoonDays: 3`, `noReportDays: 2`, `STOP7_DAYS: 14`) and conflicting overdue defaults (7 days versus 10 days). | One per-campaign `overdue_days` setting (already on `goal` / `home_setting`) plus optional campaign thresholds with clear defaults. |
| `src/lib/server/app/people.ts` lines 276 to 283 | Default `GOOD_TO_KNOW` preset tags (`Weekends only`, `Wants a partner`, `Needs a ride`, `Needs a place to sit`, `Speaks Spanish`, `New, pair with someone`). | Per-campaign editable preset tag list on **Campaign** (seeded with sensible defaults on creation). |
| `src/lib/workbook/shape.ts` lines 7 to 310, `src/lib/workbook/tabs/homeData.ts`, `src/lib/workbook/tabs/emailTemplates.ts` | Exact tab titles, column headers, dropdown values, and hidden `Home data` layout of one specific Google Sheets workbook. | Keep strictly inside the optional **Workbook sync** adapter, and never couple core app primitives to workbook column names. |

**Recommendation for the group as a whole (Decision for Dom):** Move every organizer name, phone, email, email domain, area/ward list, and petition sheet rule into **Campaign** settings (using neutral fallback text when blank), and keep DC-specific voter columns and Google Sheets headers outside core objects inside optional campaign fields or adapters.

---

## Part H. Corrections, gaps and doubts

### Corrections to earlier primitives documents

- **`docs/primitives/primitive-evidence.md` lines 99, 244, 568, 569, 598, and 1046:** A text-sanitization pass replaced the letters `Lea` inside the word `Leave`, producing `"one organizerve"` in six places (`"Leave it open"`, `"Leave spot open fold"`, and `"Leave this spot open"`). The real source strings in `src/routes/(app)/refill/+page.svelte` and `src/routes/(app)/schedule/+page.server.ts` all say `Leave`.
- **`docs/primitives/primitive-evidence.md` Part B row 5 (`Person`):** Notes `person.status` checks `'no'` and `'new'`, while `docs/status-definitions.md` lists eight full live workbook values (`New Onboarding Signup`, `Re-submitted onboarding form`, `Left message`, `Onboarding call done`, `Onboarded already, no Welcome email`, `Maybe`, `No`, and blank) that the workbook's Onboarding Form and Welcome email scripts act on.
- **`docs/primitives/interface-inventory.md`:** No additional corrections beyond those logged in `docs/primitives/primitive-evidence.md` Part A.

### Objects unsure how to bucket

- **`Event` (`#7`, placed in *Part of another object*, parent: `Place`):** In `src/lib/server/db/schema.ts`, `place` and `event` are still separate tables and `shift` holds either `place_key` or `event_key`. However, the workbook already merged `Locations` and `Events` into one `Places` tab (`src/lib/workbook/shape.ts` lines 186 to 209), and `/places`, `/places/new`, and `/places/[key]` treat them as one object with a `regular` or `one-time` kind. Bucketing `Event` inside **Place** reflects how organizers work today, though keeping two separate objects is possible if Dom wants distinct primitive contracts.
- **`Shift report` (`#38`, placed in *Core object*):** It is strictly one-to-one with `Booking`, so it could be modeled as attributes inside **Booking**. It is kept as a Core object because it has its own multi-step volunteer screen (`/v/[token]/report`), its own organizer entry screen (`/people/[key]/report`), its own locked state, and applies even when `org.petition_on` is `false` (collecting attendance and place ratings).
- **`Message template` (`#17`, placed in *Core object*):** Today it is edited only in the workbook `Email templates` tab and read on `/home/connect` and `/home/problems`. It is placed in *Core object* (rather than *Part of Campaign*) because it has 11 named instances with individual validation states (`green`, `amber`, `red`) that any future campaign will edit.
- **`Workbook problem` (`#22`, placed in *Campaign add-on*):** It could be *System only*, since it reports import/sync failures. It is placed in *Campaign add-on* (specifically for campaigns running with a connected Google Sheet) because organizers open `/home/problems`, read the list, fix rows, and dismiss failed writes.
- **`Label` (`#24`) and `Person label` (`#25`, placed in *Part of another object*, parent: `Person`):** Organizers toggle tags on `/people/[key]` and filter `/people` by `group` labels. Because labels have no standalone management screen or lifecycle today, they sit inside **Person** (with presets on **Campaign**). If future campaigns manage teams or tags independently, `Label` could become a Core object.
- **`Pipeline board card` (`#48`, placed in *Part of another object*):** `Card` (`src/lib/schedule/cardShape.ts`) projects six underlying record types (`sheet_run`, `sheet_ask`, `sheet_plan`, `booking`, `shift_report`, `handoff`) onto one 3-column board. It is a UI view over petition objects rather than a stored domain thing, so it is not given its own add-on card.

### What code reading cannot settle

- Which terms Lea and Dennis actually say out loud when coordinating shifts and sheets (for example, whether they say `shift` or `spot`, `stack` or `sheets`, and `sheet run` or `delivery`/`pickup`).
- Whether future non-petition campaigns want the full 5-stop Pipeline view, or only Schedule, People, Places, Messages, and Updates.
- Whether `org.runner_pool` and `run_suggestion` represent planned future workflow or ideas tried and set aside during December 2026.

---

## Part I. Decisions for Dom

Every item marked "Decision for Dom" in Parts B, E, and G, ordered most important first.

### Blocks primitive contracts

1. **Merge `Place` and `Event` into one `Place` object (with `regular` and `one-time` kinds) (Part B #4, Part E #3)?**
   - **Recommendation:** Merge them into one **Place** object, matching the workbook's `Places` tab and `/places`.
   - **Benefit of taking it:** One place-list, place-card, and place-picker primitive works for both regular spots and one-time events with no duplicate contracts.
   - **Cost:** The fresh app's `Place` record carries optional event-only fields (single date, private flag) alongside optional repeating rules.
   - **Risk of leaving it open:** Every schedule, booking, and place primitive must fork between `place_key` and `event_key` as today's code does.

2. **Keep `Shift report` as a Core object for all campaigns, with petition fields as an add-on layer (Part B #7, Part E #13)?**
   - **Recommendation:** Keep **Shift report** as a Core object (attendance, place busy rating, worth going back, note, place suggestion) and attach signature/return fields only when Petition is on.
   - **Benefit of taking it:** Any volunteer campaign gets post-shift check-ins and place feedback out of the box, and the report wizard contract stays cleanly separate from booking.
   - **Cost:** Adds one core object (11 instead of 10) whose contract must handle optional petition sections.
   - **Risk of leaving it open:** Folding it into Booking bloats Booking contracts, while moving it to Petition strips attendance check-ins from non-petition campaigns.

3. **Break the two live word collisions: `Campaign` versus `Group`, and `Shift report` versus `Follow-up reminder` (Part E #9, #13)?**
   - **Recommendation:** Use **Campaign** for the workspace (`org`), **Team member** (`Organizer` or `Viewer`) for signed-in staff, **Group** exclusively for volunteer tags, **Shift report** for post-shift check-ins, and **Follow-up reminder** exclusively for outreach reminders.
   - **Benefit of taking it:** Eliminates two real ambiguities where the same word (`group`, `follow-up`) currently points to different database tables and screens.
   - **Cost:** Requires retiring `group` as the tenant word across new contracts and copy (and keeping `follow-up` strictly for reminders).
   - **Risk of leaving it open:** Primitive contracts and page-as-data schemas inherit colliding field names that confuse both organizers and builders.

4. **Adopt workbook-aligned words for the core scheduling objects and states (Part E #1, #2, #4, #5)?**
   - **Recommendation:** Use **Person** (list/record) and **Volunteer** (role), **Shift** (time block) and **spot** (open seat), Booking states **Tentative**, **Confirmed**, **Rescheduled**, **Cancelled**, **Declined**, and attendance **Went**, **No-show** (plus optional **Late**).
   - **Benefit of taking it:** Matches Lea and Dennis's live workbook tabs (`People`, `Shifts`) and `Shifts` `Status` dropdown while ending the `Tentative`/`pencilled`/`booked` split.
   - **Cost:** Requires deciding whether organizer "asked by phone" (`pencilled`) stays a separate `Invited` sub-state or merges into `Tentative`.
   - **Risk of leaving it open:** Status badge and shift-list primitives keep translating between three incompatible status vocabularies (`schema.ts`, `personWords.ts`, and `Shifts` `Status`).

5. **Unify priority as `Priority place` (`◆`) and `Priority shift` (`★`) and make both editable in-app (Part B #5, Part E #12)?**
   - **Recommendation:** Define two clean levels (`Priority place` on **Place** for all dates, `Priority shift` on **Shift** for one date), let both surface consistently (or explicitly choose whether volunteers see dated `★` shifts too), and retire the unused 4-slot `schema.priority` table.
   - **Benefit of taking it:** Gives moved (app-only) campaigns a working way to set priorities and aligns calendar, open-spots, call-list, and badge primitives.
   - **Cost:** Adds two simple priority toggles to Place and Shift editing contracts in the fresh app.
   - **Risk of leaving it open:** Priority badges remain workbook-only and broken in `moved` mode, while staff and volunteer views disagree on what `★` means.

6. **Move all hardcoded campaign names, contact info, domains, DC wards/quadrants, and petition sheet rules into `Campaign` settings (Part G, Part E #17)?**
   - **Recommendation:** Replace every hardcoded organizer name (Dennis, Lea), `CONTACT` phone/email, email domain, DC ward/quadrant list, and legal-paper rule with **Campaign** settings (using neutral fallback copy when blank), and replace `ward`/`quadrant` with a generic configurable **Area** list.
   - **Benefit of taking it:** Every contact, filter, calendar, and message primitive works for any city or volunteer campaign with zero code edits.
   - **Cost:** Adds a small set of campaign settings (contact, email domain, areas, petition sheet rules) and removes `CallDennis.svelte` / `dennisWords.ts` single-campaign coupling.
   - **Risk of leaving it open:** New campaigns inherit hardcoded DC geography, one campaign's email domain, and another campaign's organizer names and phone number.

7. **Keep `Needs-you item` and `Change` (Undo) as Core objects with canonical labels (Part A, Part B #10, #11, Part E #19, #24)?**
   - **Recommendation:** Keep **Needs-you item** (actions: **Set aside**, **Leave open**) and **Change** (screen: **Updates**, action: **Undo**) as Core objects.
   - **Benefit of taking it:** Gives notice/attention cards, Updates feeds, and flash-Undo toasts clean first-class objects in their primitive contracts, fulfilling `PROJECT_CHARTER.md`'s Undo guardrail.
   - **Cost:** Two extra core objects (total 11) that reference other core objects generically by key.
   - **Risk of leaving it open:** Attention cards and Undo feeds stay bespoke layout logic that cannot be placed or configured as primitives.

8. **Lock in the public link and intake words: `Volunteer Scheduling Page`, `Sign-up link`, and `Onboarding form` (Part E #10, #11)?**
   - **Recommendation:** Use **Volunteer Scheduling Page** for `/v/[token]`, **Sign-up link** for `/join/[slug]`, and **Onboarding form** for the intake form everywhere, retiring `own link`, `Web app link`, `Generic scheduling link`, and `Setup form`.
   - **Benefit of taking it:** Matches Dom's standing wording decision and Lea's live form/column name across every public-page and message contract.
   - **Cost:** Minor renaming of internal references (`setup_form_url`, `ownLink.ts`) in the fresh app.
   - **Risk of leaving it open:** Copy primitives and templates continue mixing six different phrases for two links.

### Can wait

9. **Standardize Petition add-on vocabulary (Part E #6, #7, #8, #14, #15, #16, #18)?**
   - **Recommendation:** Adopt **Sheet stack** (`stack`), **Sheet run** (`delivery` and `pickup`), **Runner**, **Petition Keeper**, **Who delivers** / **Who collects**, **Return plan**, **Sheet ask** (`More sheets` button), **Reported** / **Counted** / **Verified** signatures, **Delivery instructions**, and **When and where**.
   - **Benefit of taking it:** Aligns petition add-on contracts directly with `Sheet log` and `Shifts` headers and removes overlapping aliases (`lot of paper`, `errand`, `giver`, `retriever`, `taker`, `way back`, `top-up`, `with_circulator`, `in_field_hands`).
   - **Cost:** Needs one review pass with Lea and Dennis only if the current campaign's app screens are updated. Otherwise it applies cleanly to the fresh app's petition add-on.
   - **Risk of leaving it open:** Petition primitives stay harder to read and keep duplicating fields across tables (`sheet_request` versus `sheet_stack`, `drop_off_instructions` versus `delivery_instructions`).

10. **Standardize secondary core and workbook vocabulary (Part E #20, #21, #22, #23)?**
    - **Recommendation:** Use **Rows to fix** (UI) / **Workbook problem** (object), **Runner suggestion** (if kept), **+1** / **Bringing a guest**, and **Email status**.
    - **Benefit of taking it:** Removes leftover column names (`Welcome email sent`, `Going with a friend`) and aligns UI labels with live workbook headers.
    - **Cost:** Trivial wording updates when those add-on contracts are written.
    - **Risk of leaving it open:** Low. It affects only secondary badges and workbook sync diagnostics.

11. **Retire or finish unwired features (`org.runner_pool`, `sheet_run.asked`, `run_suggestion`, dead `data.nextDay` report branch, unused schema columns) (Part B #13, Part H)?**
    - **Recommendation:** Drop unwired tables and columns (`run_suggestion`, `org.before_shift_*`, `org.day_contact_*`, `booking.going_with_friend`, `token.used_at`, dead `data.nextDay` branch) from the fresh app's object model, and keep `runner_pool` only if open-claim runs are a real requirement for campaign two.
    - **Benefit of taking it:** Keeps add-on contracts lean and avoids carrying dead features into the fresh app.
    - **Cost:** Rebuilding runner recommendations later if a future campaign asks for them.
    - **Risk of leaving it open:** Primitive contracts waste complexity specifying states and buttons that no route actually triggers.

12. **Merge `sheet_stack` with `sheet_request` and give `Drop spot` its own stable ID (Part B #12, #16)?**
    - **Recommendation:** Store one unified **Sheet stack** record in the fresh app and give **Drop spot** a stable UUID instead of matching by name string inside `org.drop_spots` JSONB.
    - **Benefit of taking it:** Prevents renaming a drop spot from breaking historical links and removes the split between mirrored `sheet_request` and app-owned `sheet_stack`.
    - **Cost:** One small table for Drop spots in the fresh schema.
    - **Risk of leaving it open:** Moderate maintenance friction inside the petition add-on only.

13. **Pick one overdue-days default (7 versus 10) and decide whether `People` `Status` values are configurable per campaign (Part B #3, #17)?**
    - **Recommendation:** Default overdue days to **7** everywhere (matching `src/lib/workbook/tabs/sheetLog.ts` line 59 and `docs/architecture.md` line 181) when no setting overrides it, and allow each campaign to configure its own `People` `Status` labels (seeded with a plain default set).
    - **Benefit of taking it:** Fixes the 7-versus-10 mismatch across screens and lets non-petition campaigns customize onboarding statuses without code changes.
    - **Cost:** Adds one status-list setting to Campaign setup.
    - **Risk of leaving it open:** Low for core scheduling contracts, but leaves inconsistent overdue counts between `Sheet log` due dates and Petition overdue tallies.

14. **Add in-app `Message template` editing, clarify `Team member` role changes, and decide if `Message` stays copy-only (Part B #2, #8, #9)?**
    - **Recommendation:** Keep **Message** copy-only in version 1 of the fresh app (with optional future send state), add an in-app **Message template** editor for non-workbook campaigns, and let Organizers switch a **Team member**'s role (`organizer` / `viewer`) in place.
    - **Benefit of taking it:** App-only campaigns can customize their own emails without a Google Sheet and manage team roles without deleting accounts.
    - **Cost:** Requires one template-editor form and one role-change action in Settings later.
    - **Risk of leaving it open:** Non-workbook campaigns remain stuck with hardcoded default email wording.

---

## Part J. Coverage check

All counts verified on 2026-12-13 at commit `625fb7d9` (`git rev-parse --short HEAD`).

### Objects in Evidence Part B versus buckets in Object Map Part A

- Objects in `docs/primitives/primitive-evidence.md` Part B: **56** (43 stored database tables from `grep -c 'pgTable(' src/lib/server/db/schema.ts` plus 13 embedded, derived, or runtime objects).
- Objects sorted in Part A of `docs/primitives/object-map.md`: **56** across four buckets:
  - **Core object:** 11
  - **Campaign add-on:** 8
  - **Part of another object:** 29
  - **System only:** 8
  - **Sum:** `11 + 8 + 29 + 8 = 56` (0 missing, 0 duplicated).
- Cards in Part B of `docs/primitives/object-map.md`: **19** (11 Core objects + 8 Campaign add-on objects).
- Matrix axes in Part C (Relationship grid) and Part D (Calls to action by audience): all **11** Core objects.

### Vocabulary concepts in Evidence Part B versus rows in Object Map Part E

- Concepts in `docs/primitives/primitive-evidence.md` Part B ("Words for the same thing"): **24** rows.
- Rows in Part E of `docs/primitives/object-map.md`: **24** rows (every row marked `Decision for Dom`).
- Files scanned for Part E frequency counts: `find src -type f \( -name '*.ts' -o -name '*.svelte' -o -name '*.css' \) | wc -l` returns **302**.

---

## Seen in passing

New bugs or stale code comments found during this pass (not repeating the 28 already logged in `docs/primitives/primitive-evidence.md`):

1. `src/lib/workbook/shape.ts` line 161 and `src/lib/server/db/schema.ts` line 184: both comments state `"a synced group books no one without it"` for `Onboarding form on file` (`setup_on_file`), which is stale since volunteer booking became book-first (`src/lib/server/app/volunteer.ts` lines 104 to 112).
