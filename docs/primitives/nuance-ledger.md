# Volunteer HQ Nuance Ledger

## Part 0. How to read this

This document lists every special case raised by the campaign staff or recorded in this repo, and tests where each one lives in a proposed leaner version of Volunteer HQ.
It was written on 2026-12-13 from commit `245dd0bd` (`git rev-parse --short HEAD`), building on `docs/primitives/interface-inventory.md`, `docs/primitives/primitive-evidence.md`, `docs/primitives/object-map.md`, and `docs/primitives/step-panel-map.md`.
The lean version is a proposal under test, not a settled design.
This is a document only, and it changes no code and designs no screens.
Terms used below: an **opening** is a place and time block with room before anyone commits, a **commitment** is one person's assignment to a shift, a **hand-off** is a planned or completed transfer of physical sheets between two named people, an **outbox** is the database queue of pending writes to a synced spreadsheet, a **slug** is the short URL-safe name for a campaign's public link, and **Bcc** means blind carbon copy on an email.

---

## Part A. What is being tested

### Fixed decisions (not reopened)

1. The campaign settles its workflow first. Plateworks fits panels into each step once at set-up, and then the structure is finalized.
2. The future web app removes the Google Sheet completely. It has no workbook reader, no two-way sync, and no workbook problem queue.
3. The future web app sends its own messages, with one mode set per step: manual copy, draft, or auto send.
4. None of this changes the current campaign, whose organizers stay in the workbook.

### The proposed lean version

**The six-step spine:**

1. **Book.** A person signs up and takes an opening, or an organizer books them. They say whether they need sheets.
2. **First call and hand-off.** Only where a person is needed: a call to a new or flagged volunteer, and getting sheets to anyone who needs them.
3. **Reminder.** A message the day before, with a way to say "I can't make it".
4. **Shift.** The volunteer does the work.
5. **Report and return.** The volunteer says how it went and how the signed sheets come back.
6. **Receive and count.** The campaign gets the sheets back and counts them. The goal total moves.

**Three rules:**

1. Ask only when the answer is needed.
2. One conversation where a person is needed.
3. The person who receives something confirms it.

**Candidate things it is built from:** **Person**, **Place**, **Opening**, **Commitment** (a person, a place, and a time, growing from soft to firm to done with its result), **Hand-off** (a count of something moving from one named person to another, planned and then done), and **Step** (whose move it is, the words to say, and the one action that finishes it). Beside them sit the **Goal** and the **Workspace** (campaign settings, team, and undo).

**Four places nuance can live without adding a step:** a **Switch** (a set-up choice on a step), an **Exception** (something off the smooth path that shows on the organizer's to-do list with one action that clears it), an **Override** (a person sets or corrects what the app worked out, or acts for a volunteer), and a **Field** (a note or campaign-specific field on a record).

### Homes used in the ledger

Where a case needs two homes, the main home appears first, followed by the secondary home in parentheses. Counts in Part G group each case once under its main home.

| Home | Meaning |
|---|---|
| Spine | One of the six steps handles it as it stands. The row names which step or baseline rule. |
| Switch | A set-up choice on a step. |
| Exception | A reason on the organizer's to-do list, with one action that clears it. |
| Override | A person sets or corrects what the app worked out, or acts for a volunteer. |
| Field | A note or a campaign-specific field on a record. |
| View | A standing view for a reader, outside the steps. |
| Content | Something the organizers change day to day: places, openings, words, numbers. |
| Other workflow | It belongs to another kind of help, or to a workflow of its own. |
| Gone | It existed only because of the spreadsheet or the sync. |
| Drop? | A candidate to drop on purpose. Dom decides. Part E states what would be lost. |
| No home | The lean version does not hold it. The model must change. |

---

## Part B. The ledger

### 1. People and intake

| ID | The case, in one plain sentence | Source | Spine step it touches | Home | How the lean version holds it, in one line (or why it cannot) | Sure? (yes, fairly, no) |
|---|---|---|---|---|---|---|
| M1 | The organizer recruits by calling, texting, and emailing, and assigns people on the fly because a form alone cannot do the scheduling. | Staff meetings, `docs/handbook.md` line 92, `src/routes/(app)/book/+page.server.ts` | Step 1 | Override (plus View) | Organizers call from a ranked call view and book a person directly onto an opening at any time. | yes |
| M2 | Leads arrive as a name and a phone number only, and an organizer adds them by hand. | Staff meetings, `src/routes/(app)/people/new/+page.server.ts`, `docs/decisions.md` line 1321 | Step 1 | Override (plus Field) | Organizers add a minimal Person record with name and phone only, leaving email and address optional. | yes |
| M3 | A list of donors and event guests who are not yet volunteers must stay off the call list until the organizer is ready. | Staff meetings, `docs/status-definitions.md` line 23, `docs/superpowers/specs/2026-12-04-home-tab-parity-design.md` line 47 | None (pre-Step 1) | Field (plus View) | A prospect or do-not-call flag on Person excludes those rows from active call views until cleared. | yes |
| M4 | Volunteers offer many kinds of help (collecting, text bank, phone bank, data entry, design, printing, driving, events, fundraising, verifying), and collecting is only one. | Staff meetings, `docs/handbook.md` line 244, `docs/decisions.md` line 1268 | Step 1 | Other workflow (plus Field) | Non-collecting roles belong to other workflows, while a multi-choice help field on Person lets intake capture and filter them. | yes |
| M5 | The intake form was too long, so the campaign cut it to about four questions and put "how would you like to help" first. | Staff meetings | Step 1 | Switch (plus Content) | Plateworks fits a short Step 1 intake form with campaign-chosen questions and help role first at set-up. | yes |
| M6 | When the same person signs up twice, they match by email, or by phone plus first name, and update rather than duplicate. | Staff meetings, `src/lib/server/app/volunteer.ts` lines 305 to 350, `docs/decisions.md` lines 1263 and 1319 | Step 1 | Spine (plus Exception) | Step 1 Person intake matches by email or phone plus first name and flags an exception if the name changed. | yes |
| M7 | Two people in a household share one phone number and must not be merged automatically, so a person decides. | Staff meetings, `src/lib/server/app/volunteer.ts` lines 85 to 101, `docs/decisions.md` lines 859 and 1263 | Step 1 | Exception (plus Override) | A shared phone with a different first name creates a new Person and an exception for the organizer to mark "Same household" or merge, while lookup asks first name without listing others. | yes |
| M8 | Volunteers who live outside the city still take shifts, and a location filter must never hide shifts from them. | Staff meetings, `docs/superpowers/specs/2026-12-07-scheduler-calendar-and-sheets-board-design.md` line 63, `docs/decisions.md` line 925 | Step 1 | Spine | Step 1 shows every open shift by default and never filters openings by a volunteer's home address. | yes |
| M9 | A circulator must be eligible (registered voter or board-registered), and that check came off the form to be handled on a call. | Staff meetings, `docs/decisions.md` lines 884 and 1110 | Step 2 | Field | A campaign-specific eligibility field on Person records the call answer without putting it on the public form. | yes |
| M10 | Someone refuses to fill in the form, so they get no sheets until a record exists. | Staff meetings, `src/lib/server/app/volunteer.ts` lines 108 to 112, `docs/handbook.md` line 161, `docs/decisions.md` line 878 | Step 2 | Switch (plus Exception) | A Step 2 set-up switch gates sheet release on having an intake record on file, raising an exception until filled or overridden. | yes |
| M11 | Personal review calls unknown or incomplete sign-ups before sending next steps, and sends next steps right away when clear. | Staff meetings, `src/lib/server/app/personEdit.ts` lines 212 to 217, `docs/decisions.md` lines 499 to 502 | Before Step 1 | No home | The lean spine puts First call in Step 2 after Book, so it cannot hold an unbooked sign-up for review before sending the booking link. | no |
| M12 | The first call collects details the form does not, including drop-off instructions and whether the volunteer wants a buddy. | Staff meetings, `docs/handbook.md` line 109, `docs/decisions.md` line 1179 | Step 2 | Field | Step 2 call notes update Person fields for drop-off instructions and buddy preference directly on the record. | yes |
| M13 | "Interested" and "signed up" were confused in one status, and the organizer wants to know who actually signed up. | Staff meetings, `docs/status-definitions.md` lines 11 to 18, `docs/decisions.md` line 1202 | Before Step 1 | No home | The six-step spine starts at Book and gives Person no pre-booking readiness states separating leads from completed sign-ups. | no |
| M14 | New sign-ups must stay easy to spot until someone acts on them. | Staff meetings, `src/lib/schedule/personWords.ts` lines 8 to 21, `docs/decisions.md` line 1260 | Before Step 1 | No home | An unbooked new sign-up has no Commitment and no Step 1 home in the lean spine, so it falls outside Steps 1 to 6 until an intake step exists. | no |
| M15 | Phone numbers arrive malformed, such as two numbers in one field or a digit short. | Staff meetings, `src/lib/schedule/fit.ts` lines 46 to 51, `docs/handbook.md` line 19 | Step 1 | Exception | Malformed or missing contact details surface as a check-contact exception cleared by editing the Person record. | yes |
| M16 | A volunteer's usual days, usual times, and preferred work area (distinct from where they live) are used to find who fits an open shift. | Staff meetings, `src/lib/schedule/fit.ts` lines 145 to 196, `src/lib/schedule/usualDays.ts` lines 17 to 34 | Step 1 | Field (plus View) | Person holds usual days, usual times, and preferred work area separate from home address, feeding ranked fit views. | yes |
| M17 | Volunteers switch the area they signed up for, and neighborhood preference can be free text. | Staff meetings, `src/lib/schedule/wards.ts` lines 6 to 22, `docs/decisions.md` lines 925 and 1211 | Step 1 | Field | Person holds editable area/ward selections plus a free-text neighborhood note, and volunteers can still book any area. | yes |
| R1 | Donation or contribution columns in imported lists are pre-set to Leave out and dropped completely, stored nowhere. | `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` lines 80 and 459 to 461, `src/lib/schedule/csv.ts` lines 54 to 67 | Workspace | Spine | Workspace list import strips donation columns by default as a standing privacy safeguard. | yes |
| R2 | Revoking a volunteer's scheduling link replaces their random token and shows a "turned off" page with campaign contact details, while unknown tokens show no group info. | `src/lib/server/app/tokens.ts` lines 8 and 41 to 48, `src/lib/server/app/volunteer.ts` lines 449 to 472, `docs/handbook.md` line 278 | Workspace | Override | Organizers can reissue or revoke a Person's link on demand, with a safe turned-off recovery page. | yes |
| R3 | A volunteer's free-text requested buddy matches only an exact unique full name without revealing names or match status to volunteers, and misses surface for organizers. | `src/lib/schedule/buddy.ts` lines 23 to 52, `src/lib/server/app/needs.ts` lines 311 to 336, `docs/superpowers/mockups/2026-12-06-dennis-asks/parity.md` lines 24 to 25 and 38 | Step 1 | Exception (plus Field) | Named buddy requests store on Person and raise an organizer exception when unmatched, ambiguous, or self-named, while keeping volunteer views private. | yes |
| R4 | Logging "Can't help now" demotes a volunteer to the bottom of fit rankings for 14 days so organizers do not re-call them right away. | `src/lib/schedule/fit.ts` lines 160 and 193 to 194 | Step 1 | Field (plus View) | The latest contact outcome on Person drives a 14-day cooldown in call and refill ranking views. | yes |
| R5 | Re-submitting intake with an existing email unarchives an archived person, whereas a phone-only match never unarchives an archived row. | `src/lib/server/app/volunteer.ts` lines 305 to 350, `docs/decisions.md` lines 1319 and 1324 | Step 1 | Spine | Step 1 identity matching applies the email-unarchives and phone-creates-new guard when looking up Person records. | yes |
| R6 | Organizers can mark staff or veteran volunteers "Not needed" for the onboarding form and "Onboarded already, no Welcome email" to skip onboarding steps. | `docs/status-definitions.md` line 15, `docs/handbook.md` line 161, `docs/decisions.md` line 790 | Step 2 | Override (plus Field) | An organizer override on Person marks intake cleared and suppresses the onboarding call and Welcome message. | yes |
| R7 | Calling or texting a person still marked New opens a short script and outcome form first, while returning volunteers get direct dial links. | `src/lib/schedule/personWords.ts` lines 8 to 21, `docs/superpowers/specs/2026-12-04-screen-review-changes-design.md` lines 44 to 56 | Step 2 | View | Step 2 contact actions show the guided first-call script while a Person has zero contacts and zero shifts, then switch to direct call/text links. | yes |
| R8 | A booking made by phone or email lookup without a personal link flags an organizer check until the shift starts. | `src/lib/server/app/needs.ts` lines 277 to 303, `docs/superpowers/specs/2026-12-04-two-way-sync-and-self-scheduler-design.md` line 53 | Step 1 | Exception | Unverified fallback bookings raise a "check it was them" exception cleared by organizer review or shift start. | yes |
| R9 | An optional address check flags home addresses that cannot be verified at street level inside the campaign's jurisdiction. | `apps-script/emails/Core.js` lines 986 to 1170, `docs/decisions.md` line 1342, `docs/audit-failure-modes.md` lines 234 to 237 | Step 2 | Switch (plus Exception) | A set-up switch enables street-level address checks for a campaign area, surfacing bad addresses as an exception before delivery. | yes |

### 2. Commitments, openings and places

| ID | The case, in one plain sentence | Source | Spine step it touches | Home | How the lean version holds it, in one line (or why it cannot) | Sure? (yes, fairly, no) |
|---|---|---|---|---|---|---|
| M18 | Volunteers commit softly to a day a week out, then firmly to a place and time two days before the shift. | Staff meetings | Step 1 | No home | Candidate Commitment requires a Person, a Place, and a time, so a dated soft commitment with no Place or Opening chosen yet has no object. | no |
| M19 | The organizer moves a volunteer to another place at the last minute, even the same day, to rebalance over-staffed places. | Staff meetings, `src/lib/server/app/book.ts` lines 955 to 984, `src/lib/server/app/runFlags.ts` lines 66 to 98 | Step 1, Step 4 | Override (plus Exception) | Organizers move a Commitment to another Opening at any time, flagging any already-planned sheet Hand-off as an exception to update. | yes |
| M20 | A volunteer offers an hour ahead with no sheets, so web booking blocks online sheet requests inside 60 minutes while the organizer books by phone and enters it afterwards. | Staff meetings, `src/lib/schedule/lastHour.ts` lines 11 to 31, `docs/decisions.md` line 1439 | Step 1 | Switch (plus Override) | A Step 1 cutoff switch blocks online sheet requests within 60 minutes (showing campaign contact), while an organizer override can book or backfill a started shift. | yes |
| M21 | Booking or changing a shift right as it starts broke the page because the shift became a different thing at its start time. | Staff meetings, `src/lib/server/app/book.ts` lines 787 to 789, `docs/decisions.md` line 1438 | Step 1, Step 4 | Spine | At start time, Step 1 self-service changes lock cleanly with a plain notice rather than failing or cancelling the Commitment. | yes |
| M22 | Three spots per shift is the standard to allow for no-shows, while some places take 2 to 4 spots. | Staff meetings, `docs/decisions.md` lines 32 and 207, `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` lines 174 to 175 | Step 1 | Content | Each Place sets a default spot count and each Opening can override that count day to day. | yes |
| M23 | Volunteers book one shift at a time, or several across a week when sheets may run out before the third shift. | Staff meetings, `docs/decisions.md` lines 716 and 798, `src/lib/schedule/picks.ts` lines 24 to 43 | Step 1 | Switch | A Step 1 switch sets one-shift-per-pass versus multi-shift booking, while tracking sheet depletion across shifts depends on fixing M43. | fairly |
| M24 | Volunteers can tap "I can't make it" and undo it with "I changed my mind, don't cancel", while a cancel reopens the spot on the organizer's refill list. | Staff meetings, `src/lib/server/app/book.ts` lines 832 to 907, `src/lib/schedule/needs.ts` lines 135 to 148, `docs/decisions.md` line 802 | Step 3 | Spine (plus Exception) | Step 3 provides cancel and undo-cancel, immediately reopening the Opening and creating an opened-spot refill exception. | yes |
| M25 | A no-show, "I couldn't go", and "I went somewhere else" are three distinct outcomes, and a no-show gets no follow-up message. | Staff meetings, `src/lib/schedule/followUp.ts` lines 16 and 179, `docs/status-definitions.md` lines 32 to 33, `docs/decisions.md` line 1415 | Step 5 | Spine (plus Override) | Step 5 distinguishes went, went elsewhere, and couldn't go, while an organizer override marks a silent no-show and suppresses report prompts. | yes |
| M26 | When a volunteer works a different time or place than booked, their signatures must count for the place they actually worked. | Staff meetings, `src/lib/schedule/followUp.ts` lines 39 to 43, `docs/decisions.md` lines 1264 and 1416 to 1417 | Step 5 | Override (plus Field) | Step 5 records an alternate worked Place (or typed note) on the Commitment, skips rating the booked Place, and credits signatures to the worked Place. | yes |
| M27 | A volunteer asks for a buddy, an organizer matches by hand, a shift with a buddy request gets filled first, and "bringing a friend" was removed. | Staff meetings, `docs/status-definitions.md` lines 77 to 91, `docs/decisions.md` lines 1179 and 1444 | Step 1 | Exception (plus Field) | A buddy-wanted field on Person flags solo-booked Openings as a "Needs buddy" exception and ranks them higher on refill views. | fairly |
| M28 | A rescheduled commitment keeps its history. | Staff meetings, `docs/status-definitions.md` line 34, `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` lines 193 to 198 | Step 1 | Spine | Moving a Commitment marks the prior record Rescheduled (never deleted) and links it to the new Commitment in the append-only history. | yes |
| M29 | Organizers moved from "only a person sets Confirmed" to confirming self-booked volunteers with sheets at once while holding others tentative until hand-off is scheduled. | Staff meetings, `docs/status-definitions.md` lines 29 to 31, `docs/decisions.md` lines 819, 1005, and 1092 | Step 1, Step 2 | Switch | A set-up switch on Steps 1 and 2 chooses what firms up a Commitment: on booking, on sheets in hand or scheduled hand-off, or by organizer only. | yes |
| M30 | Volunteers do not understand the word "tentative", so volunteer screens need plain words. | Staff meetings, `src/lib/schedule/sheetsTag.ts` lines 31 to 35, `docs/decisions.md` line 1443 | Step 1, Step 2 | Content | Volunteer-facing status labels use plain campaign copy ("We will contact you to make sure you have sheets") while internal states stay short. | yes |
| M31 | Confidential events must not appear to volunteers or on shared views. | Staff meetings, `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` line 313, `docs/decisions.md` line 833 | Step 1 | Field | A private flag on Place or Opening hides it from public sign-up, open-spot lists, default emails, and viewers without private access. | yes |
| M32 | One "place" was really a meetup where sheets were replenished, not a signature collection site. | Staff meetings | Step 2 | Field | A Place kind field (collection site, one-time event, or drop/meetup spot) keeps replenishment meetups out of collection stats and place ratings. | fairly |
| M33 | Places disappoint (dead or mediocre markets, seasonal markets ending), so the campaign tracks "Worth going back?" and retires finished places. | Staff meetings, `src/lib/schedule/followUp.ts` lines 18 and 286 to 292, `docs/decisions.md` lines 837 and 901 | Step 5 | Spine (plus Content) | Step 5 collects place feedback attached to Place, and organizers mark finished or poor places Done in day-to-day content. | yes |
| M34 | Shifts exist only for chosen weekends, with some repeating and some one-off. | Staff meetings, `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` lines 205 to 209, `src/lib/server/app/settings.ts` lines 309 to 323 | Step 1 | Content | Organizers define repeating schedule rules or one-off Openings for chosen dates and places. | yes |
| M35 | Priority lost meaning when nearly every place was marked, so priority is set deliberately on a place or a single shift and does not reset weekly. | Staff meetings, `src/lib/schedule/priorities.ts` lines 38 to 94, `docs/decisions.md` lines 766 and 1119 | Step 1 | Content | Persistent priority flags live on Place (standing) and Opening (single date) and stay set until an organizer clears them. | yes |
| M36 | The field director picks a few priority places each week. | Staff meetings, `docs/superpowers/specs/2026-12-07-priorities-and-write-guard-design.md` lines 16 to 20 | Step 1 | Content | Leadership or organizers toggle standing Place and dated Opening priorities each week as live schedule content. | yes |
| M37 | A one-off external form with 16 shifts collected sign-ups outside the system, and the data had to be pasted in by hand. | Staff meetings | Step 1 | Override | Without a spreadsheet, organizers either create the 16 Openings directly in Step 1 or import an external CSV file into Workspace. | yes |
| R10 | Capacity checks run atomically so two volunteers cannot take the last open spot, and one person cannot hold two overlapping shifts (including pencilled holds). | `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` lines 170 to 178, `src/lib/schedule/spotFilter.ts` lines 104 to 107, `src/lib/server/app/book.ts` lines 33 to 34 | Step 1 | Spine | Step 1 locks Opening capacity and enforces overlap prevention in one database transaction. | yes |
| R11 | Open spots never reveal who holds the other spots on a shift, and volunteers see partners by first name only on shifts they hold. | `docs/decisions.md` line 114, `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` lines 308 and 310 | Step 1, Step 3 | Spine | Step 1 open-spot views strip all volunteer names, and Step 3 reminders show partner first names only on held Commitments. | yes |
| R12 | A shift marked "Place to be confirmed" stays bookable while hiding the street address until the day before. | `src/lib/schedule/calendarMonth.ts` lines 76 to 81, `docs/decisions.md` line 667, `docs/handbook.md` line 98 | Step 1 | Field | A "to be confirmed" flag on Place or Opening hides the address from volunteers and adds a day-before notice. | yes |
| R13 | Start-only shifts with no end time are valid, treated as 1 hour for overlaps and 3 hours for opening the after-shift report. | `src/lib/workbook/cells.ts` lines 96 to 100, `src/lib/server/app/report.ts` lines 72 to 78, `docs/decisions.md` line 246 | Step 1, Step 5 | Spine | Opening accepts an optional end time and applies default overlap and report-opening durations cleanly. | yes |
| R14 | Editing or archiving a place updates empty future shifts while keeping booked shifts intact and raising an alert, and spot counts cannot drop below booked counts. | `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` lines 205 to 209, `docs/superpowers/specs/2026-12-04-screen-review-changes-design.md` line 67, `docs/audit-failure-modes.md` lines 117 and 119 | Step 1 | Exception (plus Spine) | Place edits protect active Commitments and raise an exception for organizers to move or notify affected volunteers. | yes |
| R15 | A volunteer can swap one booked shift for another in one atomic step so the old spot stays theirs until the new one books and triggers no cancel refill alert. | `docs/decisions.md` lines 301 and 303, `src/lib/server/app/book.ts` lines 619 and 658 | Step 3 | Spine | Step 3 shift swap books the new Opening and marks the old Commitment swapped in one transaction. | yes |
| R16 | A pencilled-in hold waiting 24 hours (or within 24 hours of start) flags an organizer check and never auto-lapses silently. | `src/lib/schedule/needs.ts` lines 100 to 117, `docs/decisions.md` line 1006 | Step 1, Step 2 | Exception | Aging soft Commitments raise a "has not said yes" exception cleared by organizer Yes or No. | yes |
| R17 | When confirmation is not sheet-driven, volunteers can tap "I'll be there" within 48 hours of start, and unanswered bookings past 9 pm the night before raise an alert. | `src/lib/schedule/needs.ts` lines 118 to 133, `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` line 200 | Step 3 | Switch (plus Exception) | A Step 3 switch turns on volunteer check-in confirmation for non-petition campaigns, raising an unanswered-reminder exception at 9 pm the night before. | yes |
| R18 | Schedule views treat an empty shift as more urgent than a short shift, and organizers can mark an opened spot "Leave it open" to silence refill alerts until start. | `docs/calendar-lessons.md` lines 22 to 35, `src/lib/schedule/needs.ts` lines 135 to 148, `src/lib/server/app/needs.ts` lines 75 to 79 | Step 1 | View (plus Override) | Schedule views show three coverage states (empty, short, full), and an organizer override marks a spot left open until start. | yes |
| R19 | Staff views rank single-date stars and standing priority places in two tiers while volunteer views show standing priority places only, and priority spots are never truncated off lists. | `src/lib/schedule/priorities.ts` lines 38 to 94, `docs/decisions.md` lines 806, 1035, and 1119 | Step 1 | Switch (plus View) | A Step 1 switch controls whether single-date stars show to volunteers or staff only, and all lists keep priority Openings above any row cap. | fairly |
| R20 | Organizers can toggle an informal "+1" companion on a booking without naming them or deducting a shift spot. | `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` lines 115 and 172, `src/lib/server/app/book.ts` line 746 | Step 1 | Drop? | Candidate to drop because friends are not circulators and the volunteer "Going with a friend?" toggle was already removed. | yes |
| R21 | A legacy 4-slot weekly priorities table and planner note exist in code even though place ticks and date stars replaced them. | `docs/decisions.md` line 766, `docs/primitives/primitive-evidence.md` line 1204 | Step 1 | Drop? | Candidate to drop because persistent Place and Opening priority flags already supersede it. | yes |
| R22 | After booking, volunteers can add the shift to Google Calendar or download a calendar invite file with a day-before alarm. | `docs/handbook.md` line 148, `docs/decisions.md` lines 489 to 492, `src/lib/schedule/ics.ts` | Step 1 | Spine | Step 1 confirmation offers a Google Calendar link and a downloadable calendar invite file for the Commitment. | yes |
| R23 | Turning a place off (or marking it Suggested or Done) hides open spots everywhere while keeping already-booked shifts visible. | `docs/decisions.md` lines 832 and 836 to 837, `docs/handbook.md` line 241 | Step 1 | Content | Place carries an active, paused, suggested, or done state that gates new Openings without hiding active Commitments. | yes |
| R24 | Campaigns without petition sheets drop sheet hand-off, sheet return, and signature counting while keeping booking, reminders, attendance, and place feedback. | `docs/primitives/step-panel-map.md` lines 489 to 521, `src/lib/schedule/pipeline.ts` lines 32 to 39 | Steps 2, 5, 6 | Switch | A top-level set-up switch ("Uses tracked materials or sheets") turns off Hand-off and count panels across Steps 2, 5, and 6. | yes |

### 3. Paper

| ID | The case, in one plain sentence | Source | Spine step it touches | Home | How the lean version holds it, in one line (or why it cannot) | Sure? (yes, fairly, no) |
|---|---|---|---|---|---|---|
| M38 | Eighty sheets went out with no record and none came back, so no paper leaves without a named holder, count, and address, while return details wait until after the shift. | Staff meetings, `docs/calendar-lessons.md` lines 140 to 142, `src/lib/server/app/petition.ts` lines 128 to 136 and 180 to 189 | Step 2, Step 5 | Spine | Step 2 Hand-off requires a named recipient, count, and contact/address, while Rule 1 defers the return plan until Step 5. | yes |
| M39 | Sheets are official legal-size forms that cannot be photocopied, and printing your own was removed from volunteer pages though still an open question. | Staff meetings, `docs/decisions.md` lines 1041 and 1440, `docs/primitives/primitive-evidence.md` line 1201 | Step 1 | Drop? | Candidate to drop as a volunteer option and let rare legal-size home printers simply pick "I already have sheets". | yes |
| M40 | A few people around the city hold the campaign's blank sheet stock. | Staff meetings, `src/lib/schedule/handoffs.ts` lines 49 and 75 to 88, `src/lib/server/app/settings.ts` lines 326 to 353 | Step 2 | No home | Candidate Hand-off does not separate regional blank-stock inventory from circulator custody, so a stock holder looks like a volunteer overdue to return signatures. | no |
| M41 | A drop-off is negotiated by phone for a metro station, home, timed front desk, or doorstep with instructions. | Staff meetings, `docs/decisions.md` lines 1266 and 1457 | Step 2 | Spine (plus Field) | Step 2 relies on one phone call (Rule 2) and records the agreed place, time, and delivery instructions on the Hand-off and Person. | fairly |
| M42 | The same volunteer can pick up for one shift and need a drop-off for another, and people who can pick up are handled first. | Staff meetings, `docs/superpowers/mockups/2026-12-07-scheduler-calendar/parity.md` line 69 | Step 1, Step 2 | Spine (plus View) | Each Hand-off stores its own pickup or drop-off method, and Step 2 organizer queues can sort pickup requests ahead of drop-offs. | yes |
| M43 | A volunteer still holds unused sheets from an earlier shift, "I need more sheets" belongs to one shift, and one volunteer used 7 sheets in a day. | Staff meetings, `src/lib/server/app/moreSheets.ts` lines 107 to 217, `docs/decisions.md` lines 1072 to 1074 and 1265 | Step 1, Step 2, Step 4 | No home | The lean spine asks about sheets only at Step 1 and has no model for one sheet lot spanning multiple Commitments or for mid-shift top-up requests after Step 2. | no |
| M44 | Allowing volunteers to toggle "I already have them" after asking for sheets broke the flow, so the toggle was removed and an organizer corrects the count. | Staff meetings, `docs/decisions.md` lines 1288 and 1445 | Step 2 | Override | Once a volunteer requests sheets, only an organizer override cancels or zeroes out the Hand-off. | yes |
| M45 | A hand-off is scheduled days ahead, and booking confirmation goes out when it is scheduled rather than when sheets are delivered. | Staff meetings, `docs/status-definitions.md` lines 30 and 66, `apps-script/emails/Core.js` lines 593 to 602 | Step 2 | Switch | A Step 2 switch sends confirmation when the Hand-off enters its `planned` state instead of waiting for `done`. | yes |
| M46 | An address typed by a volunteer is not confirmed for delivery until an organizer acts on it. | Staff meetings, `docs/decisions.md` lines 801, 858, and 1266 | Step 2 | Spine | Step 2 leaves the Hand-off in an unplanned state until an organizer calls, confirms the location, and marks it planned. | yes |
| M47 | A shift passed and its sheets were never scheduled. | Staff meetings, `src/lib/schedule/pipeline.ts` lines 448 to 450, `src/lib/server/app/petition.ts` lines 526 to 536 | Step 2 | Exception | Unscheduled or overdue pre-shift Hand-offs stay on the organizer exception list until confirmed, reassigned, or closed. | yes |
| M48 | A shift was cancelled after its sheets were delivered, leaving blank sheets out with no active shift. | Staff meetings, `docs/decisions.md` lines 1285 to 1287, `src/lib/server/app/stages.ts` lines 20 to 62, `src/lib/server/app/runner.ts` lines 944 to 956 | Step 2, Step 3 | Exception | Cancelling a Commitment with delivered sheets raises a "sheets out, no shift" exception cleared by scheduling a blank return or noting "keeps for next shift". | yes |
| M49 | Sheet return cannot be planned before the shift because yield varies wildly, so the campaign asks after the shift. | Staff meetings, `docs/handbook.md` lines 166 and 180, `docs/decisions.md` line 1041 | Step 5 | Spine | Rule 1 ("ask only when needed") keeps return questions out of Step 1 and puts them in Step 5 after the shift. | yes |
| M50 | Signed sheets are "gold", only staff coordinate their pickup, and a runner saying "done" is not campaign receipt. | Staff meetings, `src/lib/schedule/custody.ts` lines 166 to 169, `src/lib/server/app/petition.ts` lines 47 and 972 to 1126 | Step 5, Step 6 | Spine (plus Exception) | Rule 3 requires two Hand-offs (Volunteer to Runner, then Runner to Staff/Keeper), so campaign receipt happens only when staff confirm in Step 6. | yes |
| M51 | The runners are two people, so there is no need to manage runners as a formal list. | Staff meetings, `docs/decisions.md` line 1159, `src/lib/server/app/runner.ts` lines 108 to 114 | Step 2, Step 5 | Switch | A Hand-off simply names a Team member or Person as courier, with no runner-list management unless a campaign switches a runner role on. | yes |
| M52 | Sheets are due back by a set day, and pickups go overdue. | Staff meetings, `src/lib/server/app/stages.ts` lines 49 and 164, `src/lib/server/app/petition.ts` lines 537 to 546, `src/lib/schedule/custody.ts` line 15 | Step 5, Step 6 | Switch (plus Exception) | A Step 5 overdue-days switch sets when held sheets or missed pickup dates raise an overdue exception until received. | yes |
| M53 | Other materials go out too, including literature, palm cards, stickers, and clipboards. | Staff meetings, `docs/superpowers/mockups/2026-12-06-dennis-asks/parity.md` line 16 | Step 2 | Drop? (plus Field) | Candidate to drop separate inventory tracking for non-sheet items and keep a plain packing note field on Hand-off or Place. | yes |
| R25 | A volunteer can report "They haven't come" from the delivery day (even after a runner marked done), and blank sheets left at a door have no receiver present to confirm. | `src/lib/server/app/runner.ts` lines 762 to 775 and 890 to 919, `docs/superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md` line 545 | Step 2 | Exception | Raises a disputed-delivery exception, but clashes with Rule 3 ("receiver confirms") because unattended doorstep drop-offs cannot wait for the volunteer to confirm. | no |
| R26 | A runner can hand an assigned run back ("I can't do it") to the organizer who assigned it, and a run with no when/where after 2 days escalates back to "Needs someone". | `src/lib/server/app/runner.ts` lines 277 to 300 and 920 to 932, `src/lib/schedule/boardCards.ts` lines 11 and 29 | Step 2, Step 5 | Exception | Given-back or stalled Hand-offs raise an exception naming the assigning organizer, cleared by assigning another person or setting when/where. | yes |
| R27 | Zero-signature or no-show shifts with blank sheets create a blank-sheet collection job, and claiming "no sheets" against a non-zero balance flags a mismatch. | `src/lib/server/app/needs.ts` lines 201 to 237, `src/lib/schedule/custody.ts` lines 37 to 39, `src/lib/server/app/homeNumbers.ts` lines 599 to 646 | Step 5, Step 6 | Exception (plus Spine) | Step 5 tracks blank returns separately from signed sheets and raises a `blank-mismatch` exception when a volunteer reports zero sheets while holding paper. | yes |
| R28 | A volunteer with another booked shift ahead can keep their signed sheets and return both shifts together after the later shift. | `src/lib/schedule/pipeline.ts` lines 270 to 281 and 345 to 350, `docs/superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md` line 331 | Step 5 | Override | Step 5 lets the volunteer defer return to a later Commitment, pausing collection alerts until that shift ends (relies on fixing M43). | fairly |
| R29 | Once custody of signed sheets moves to a runner or the campaign, the volunteer's after-shift report locks read-only. | `src/lib/schedule/custody.ts` lines 171 to 174, `src/lib/server/app/report.ts` lines 109 to 142 | Step 5, Step 6 | Spine | Completing a return Hand-off locks the Commitment's Step 5 report so late edits cannot alter received tallies. | yes |
| R30 | Drop spots pair a location with a named Petition Keeper (a signed-in Team member), and a drop-off at a spot with no keeper raises a "Nobody to take them" alert. | `src/lib/server/app/settings.ts` lines 326 to 353, `src/lib/server/app/needs.ts` lines 161 to 174, `docs/decisions.md` lines 338 and 346 | Step 5, Step 6 | Content (plus Exception) | A drop spot is a Place linked to a Team member keeper, raising an exception if a volunteer drops off where no keeper is set. | yes |
| R31 | When staff confirm direct receipt of a volunteer's signed sheets, any open pickup run for those sheets is called off automatically without deleting it. | `docs/decisions.md` lines 316, 418, and 420, `src/lib/server/app/petition.ts` lines 972 to 1054 | Step 6 | Spine | Completing a Step 6 receipt Hand-off marks redundant open pickup Hand-offs cancelled and notifies the assigned courier. | yes |
| R32 | Handing signed sheets to a non-team person leaves collection open until staff are named, while passing blank sheets between two volunteers transfers custody without changing campaign totals. | `src/lib/schedule/custody.ts` lines 107 to 111, `docs/decisions.md` lines 302 and 1360, `src/lib/schedule/handoffs.ts` line 25 | Step 2, Step 5 | Spine (plus Exception) | Hand-off records transfers between any two named people, counting campaign receipt only when the receiver is staff and flagging non-staff holders for pickup. | yes |
| R33 | Planning a new delivery blocks until count, address, and contact exist, whereas logging an already-completed handoff never blocks and instead flags missing fields in red. | `src/lib/server/app/petition.ts` lines 128 to 136 and 180 to 189, `docs/superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md` lines 140 and 149 | Step 2 | Spine (plus Exception) | Step 2 enforces completeness before planning a Hand-off while permitting post-hoc Hand-off logging with a missing-info exception. | yes |
| R34 | Public sign-up never accepts a drop-off address for an existing person, and delivery instructions (such as gate codes) never ride in URL query strings. | `docs/superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md` lines 78 to 79, `docs/decisions.md` line 1276, `src/lib/schedule/picks.ts` lines 6 to 7 | Step 1 | Spine | Step 1 keeps addresses and delivery notes in authenticated POST bodies or short-lived cookies, never URLs or unverified match overrides. | yes |
| R35 | When a runner's pickup sheet count differs from the volunteer's reported sheet count, totals use the lower count until an organizer picks which count is right. | `src/lib/server/app/sheetCounts.ts` lines 77 to 211, `src/lib/server/app/runner.ts` lines 980 to 995 | Step 6 | Drop? | Candidate to drop because volunteers no longer report sheet counts in Step 5 (only signature counts), leaving this conflict flow rarely triggered. | yes |
| R36 | An open runner pool broadcasts unassigned runs (street-only) to all runners and lets runners recommend replacements for organizer approval. | `src/lib/server/app/runner.ts` lines 108 to 160 and 1153 to 1195, `docs/handbook.md` line 203 | Step 2, Step 5 | Drop? | Candidate to drop because the pool was never turned on and M51 confirms two runners are assigned directly by organizers. | yes |
| R37 | Each pickup links explicitly to its originating shift and drop-off, and old sheets still out do not silently satisfy a new shift's drop-off request. | `docs/decisions.md` line 443, `src/lib/schedule/custody.ts` lines 41 to 49 | Step 2, Step 5 | Spine | Return Hand-offs link directly to their originating delivery Hand-off and Commitment rather than guessing by date. | yes |
| R38 | Missing reports show in Updates from 6 pm the next day, raise a to-do item after 2 days, and leave the volunteer link open for 14 days while custody alerts never expire. | `src/lib/schedule/followUp.ts` line 295, `src/lib/schedule/custody.ts` lines 12 and 16, `src/lib/server/app/needs.ts` lines 119 to 149 | Step 5 | Switch (plus Exception) | Step 5 escalation switches control when a missing report raises an exception cleared by volunteer submit or organizer entry. | yes |

### 4. Counts and the goal

| ID | The case, in one plain sentence | Source | Spine step it touches | Home | How the lean version holds it, in one line (or why it cannot) | Sure? (yes, fairly, no) |
|---|---|---|---|---|---|---|
| M54 | The campaign tracks three counts (reported, collected, verified), and the headline total shows verified only with a "verified through" date. | Staff meetings, `docs/handbook.md` line 235, `docs/decisions.md` lines 1118 and 1259, `src/lib/schedule/signatureCount.ts` lines 17 to 22 | Step 6 | No home | Step 6 merges receiving, counting, and moving the Goal total into one step, leaving no separate verification stage or verified-only headline rule. | no |
| M55 | Volunteers confuse sheet counts with signature counts (5 sheets is not 5 signatures), and sheets come back part-filled so sheets in hand must be tracked separately. | Staff meetings, `src/lib/schedule/followUp.ts` line 93, `docs/handbook.md` line 180 | Step 5, Step 6 | Spine | Hand-off tracks physical sheet count while Commitment and Step 6 track signature count separately, with plain hints ("each sheet holds up to 10"). | yes |
| M56 | A sheet with a wrong date written by its circulator puts its 10 signatures at risk and must go back to that specific circulator to fix. | Staff meetings | Step 6 | No home | The one-way six-step spine has no rework loop sending a flawed signed sheet back out from Step 6 to its specific circulator and back again. | no |
| M57 | Signatures also arrive from outside sources, such as an online petition or an event the candidate worked. | Staff meetings, `docs/superpowers/specs/2026-12-04-home-tab-parity-design.md` lines 54 and 71 to 72, `docs/decisions.md` line 274 | Goal | No home | In the lean version only Step 6 moves the Goal total, leaving no home for dated outside-source signature tallies with no shift or Hand-off. | no |
| M58 | The signature goal and its deadline change mid-campaign, and a weekly need is shown. | Staff meetings, `src/lib/server/app/homeNumbers.ts` line 21, `docs/superpowers/specs/2026-12-03-information-first-redesign-design.md` lines 29 and 111 | Goal | Content (plus View) | Organizers edit target and deadline on Goal at any time, and Goal views recompute weekly need automatically. | yes |
| M59 | Pace runs about 7 signatures per volunteer-hour, so the campaign translates its weekly signature need into volunteer-hours needed each week. | Staff meetings | Goal | View (plus Field) | Goal views derive needed volunteer-hours from a campaign signatures-per-hour field and Opening durations (needs a default duration for start-only shifts). | fairly |
| R39 | Organizers log verification sample batches (checked versus valid signatures) to compute a valid rate and project how many in-hand and still-out signatures will hold up. | `src/lib/server/app/petition.ts` lines 60 to 70, `docs/superpowers/specs/2026-12-03-information-first-redesign-design.md` line 106, `docs/primitives/object-map.md` line 59 | Step 6, Goal | No home | Neither Step 6 nor Goal holds verification check batches or valid-rate projection math. | no |
| R40 | Goal and pace wording states where counts stand and what daily or weekly pace the deadline needs, never saying "behind", "late", or "short". | `docs/decisions.md` line 146, `docs/superpowers/specs/2026-12-03-information-first-redesign-design.md` lines 29 and 111 | Goal | View | Goal views follow neutral, non-judgmental pace copy across all charts and summary cards. | yes |
| R41 | Historical pace charts are computed from dated handoffs, verification checks, and outside-source deltas rather than manual daily snapshots. | `docs/decisions.md` line 145, `docs/superpowers/specs/2026-12-03-information-first-redesign-design.md` line 113 | Goal | View | Goal pace charts read dated Step 6 receipts and Goal entries directly so history cannot drift from records. | yes |

### 5. Messages

| ID | The case, in one plain sentence | Source | Spine step it touches | Home | How the lean version holds it, in one line (or why it cannot) | Sure? (yes, fairly, no) |
|---|---|---|---|---|---|---|
| M60 | Organizers edit message wording live during the campaign, fill-in placeholders must survive edits, and unfinished instructions sit in drafts while live. | Staff meetings, `src/lib/schedule/templates.ts` lines 83 to 134, `docs/handbook.md` lines 58 to 75 | Steps 1, 2, 3, 5 | Content | Each Step holds editable message templates in Content with live fill-in checks and `[bracketed]` lines held back until ready. | yes |
| M61 | Each message step can be set to Off, Draft, or Send, and organizers try Draft first. | Staff meetings, `apps-script/emails/Core.js` lines 61, 332, and 891 to 897, `apps-script/welcome/Core.js` lines 94 to 97 | Steps 1, 2, 3, 5 | Switch | Fixed Decision 3 puts an Off, Manual copy, Draft, or Auto send mode switch on every Step message. | yes |
| M62 | No day-before reminder goes to someone who booked less than 24 hours before their shift. | Staff meetings, `apps-script/emails/Core.js` lines 793 to 800, `src/lib/server/app/outbox.ts` lines 480 to 484 | Step 3 | Switch | A Step 3 switch suppresses the day-before reminder when a Commitment was booked inside a set lead window (default 24 hours). | yes |
| M63 | The after-shift prompt repeats daily for up to 5 days, and prompts for old shifts can be suppressed after a reset. | Staff meetings, `src/lib/schedule/custody.ts` line 17, `src/lib/schedule/followUp.ts` lines 25 and 32, `apps-script/emails/Core.js` lines 64, 71, and 803 to 820 | Step 5 | Switch (plus Override) | Step 5 sets a repeat-day window switch (default 5 days) plus a baseline cutoff date when enabling auto send so old shifts do not flood. | yes |
| M64 | Messages should come from a shared campaign address, and replies should reach both organizers. | Staff meetings, `docs/decisions.md` line 1269, `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` line 297 | Workspace | Content | Workspace email settings configure a shared From address and Reply-To group for all Step messages. | yes |
| M65 | An organizer wants to send a message again or trigger one by hand. | Staff meetings, `docs/status-definitions.md` line 70, `src/lib/server/app/outbox.ts` lines 643 to 657 | Steps 1, 2, 3, 5 | Override | Organizers can manually resend or trigger any Step message for a specific Person or Commitment. | yes |
| M66 | A volunteer loses their scheduling link, and a general link finds them by phone or email. | Staff meetings, `src/routes/(public)/join/[slug]/+page.server.ts`, `src/lib/server/app/volunteer.ts` lines 85 to 101 | Step 1 | Spine | Step 1 provides a public campaign finder link (`/join/[slug]`) that matches email or phone (plus first name if shared) and opens their scheduling page. | yes |
| M67 | Campaign contact details appear on every volunteer page, and organizers should be able to change them instead of exposing a personal phone number. | Staff meetings, `src/lib/schedule/contact.ts` lines 6 to 16, `docs/decisions.md` line 1448 | Workspace | Content | Workspace holds editable public contact details (name, shared email, campaign phone) rendered on every volunteer footer and last-hour card. | yes |
| R42 | Opening any link from an email never mutates state on GET because mail scanners pre-fetch URLs, so changes wait for a button POST. | `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` lines 301 to 304, `docs/decisions.md` line 102 | Steps 1, 3, 5 | Spine | All Step links land on confirmation screens that perform state changes only on explicit POST. | yes |
| R43 | Lines in `[square brackets]` stay out of sent emails, empty fill-ins drop their line, substitution runs single-pass, and broken templates halt or fall back safely. | `src/lib/schedule/templates.ts` lines 83 to 134, `docs/superpowers/specs/2026-12-07-email-templates-tab-design.md` lines 38, 73 to 74, and 82 to 100 | Steps 1, 2, 3, 5 | Spine (plus Exception) | The Step message renderer enforces single-pass safe rendering and raises an exception if a template breaks rather than sending raw braces. | yes |
| R44 | When a volunteer has no email on file, a step message switches automatically to an SMS text or Copy text fallback. | `docs/handbook.md` line 35, `docs/superpowers/specs/2026-12-07-messages-by-step-design.md` line 114 | Steps 1, 2, 3, 5 | Spine | Step message queues fall back to text or copy-to-clipboard whenever a Person lacks an email address. | yes |
| R45 | Organizers can dismiss a queued message (recoverable for 7 days, no contact logged) or undo a manual "Sent" mark (removing the contact log). | `src/lib/server/app/outbox.ts` lines 37 to 77 and 633 to 657, `docs/decisions.md` line 144 | Steps 1, 2, 3, 5 | Override | Organizers can skip, restore, or undo sent marks on Step messages without polluting Person contact history. | yes |
| R46 | Moving or cancelling a volunteer's shift by hand offers a "Shift changed" message instead of a duplicate "You're booked". | `src/lib/server/app/outbox.ts` lines 372 to 450, `docs/handbook.md` line 48 | Step 1, Step 3 | Spine | Organizer-initiated Commitment changes trigger the Step change notice rather than a fresh booking confirmation. | yes |
| R47 | A Bcc group reminder emails everyone on a shared shift together while blocking personal fill-ins like `{first name}` or `{your link}`. | `src/lib/server/app/outbox.ts` lines 140 to 167 and 479, `docs/superpowers/specs/2026-12-07-email-templates-tab-design.md` line 68, `docs/decisions.md` line 1011 | Step 3 | Drop? | Candidate to drop because the workbook email sender already retired it and auto-sent individual reminders carry personal links cleanly. | yes |
| R48 | Each campaign runs in one time zone with configurable evening reminder hour and next-day report catch-up hour. | `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` line 223, `apps-script/emails/Core.js` lines 74 and 81 | Step 3, Step 5 | Switch | Workspace sets one time zone, and Steps 3 and 5 set configurable send hours at set-up (editable in settings). | yes |
| R49 | Organizers can send a weekly schedule summary email to a saved list of campaign leadership recipients. | `src/routes/(app)/week/email/+page.svelte`, `docs/handbook.md` line 77 | Step 4 | View (plus Switch) | An optional leadership summary message view sends the week's Openings and Commitments to saved recipients. | yes |
| R50 | Test and staging environments restrict all outgoing messages to an explicit recipient allowlist so tests never email real volunteers. | `docs/superpowers/specs/2026-12-11-test-copy-design.md` lines 150 to 160, `apps-script/welcome/Core.js` lines 476 to 488 | Workspace | Spine | Workspace message sending enforces a non-production allowlist gate before any draft or send leaves the app. | yes |

### 6. Organizers and other readers

| ID | The case, in one plain sentence | Source | Spine step it touches | Home | How the lean version holds it, in one line (or why it cannot) | Sure? (yes, fairly, no) |
|---|---|---|---|---|---|---|
| M68 | The field director needs one page with the tally, who is where in the next 7 days, unfilled priority spots, and a contact list. | Staff meetings, `docs/calendar-lessons.md` lines 120 to 125, `docs/superpowers/specs/2026-12-11-highlights-redesign-design.md` lines 12 and 21 | Goal, Step 4 | View | A standing leadership overview combines Goal tally, 7-day schedule, and priority openings (contact-list visibility depends on Viewer policy, see R51). | fairly |
| M69 | The candidate asks who is where and wants one line per shift ready to paste into a text. | Staff meetings, `docs/calendar-lessons.md` lines 93 to 100, `src/routes/(app)/messages/tomorrow/+page.svelte` | Step 4 | View | A standing copy-ready text view formats upcoming shifts as one line per shift for pasting into a text. | yes |
| M70 | One organizer cannot trust a summary without seeing where each number comes from, while the other reads it at a glance. | Staff meetings, `docs/decisions.md` lines 623 and 629, `docs/handbook.md` lines 265 to 266 | All steps | View | Standing summary views (Highlights and Today board) make every headline count click straight through to the exact underlying rows. | yes |
| M71 | Organizers record which organizer owns the contact with a volunteer (a "caller"). | Staff meetings, `docs/handbook.md` line 241, `docs/decisions.md` line 1218 | Step 2 | Field | An optional owner/caller Team member field sits on Person and Commitment so two organizers do not duplicate outreach. | yes |
| M72 | Organizers work from a to-do list grouped by phase: new volunteers to call, hand-offs, collections, sheets to verify, unassigned shifts, and fixes. | Staff meetings, `docs/handbook.md` line 245, `src/lib/server/app/needs.ts` lines 36 to 82, `src/lib/schedule/needs.ts` line 12 | All steps | View | The organizer's Exception list groups open items by Step (new volunteers and verification buckets rely on fixing M11/M14 and M54). | fairly |
| M73 | The workflow structure stays frozen during the campaign so only words and fixes change. | Staff meetings, `docs/handbook.md` line 248, `docs/decisions.md` line 1261 | Workspace | Spine | Matches Fixed Decision 1: Plateworks fits steps and switches once at set-up, and organizers edit only Content day to day. | yes |
| M74 | A slow confirmation after a tap needs an immediate "please wait" indicator so volunteers do not tap twice or think the page froze. | Staff meetings, `docs/decisions.md` lines 1409 and 1450 | Workspace | Spine | Workspace layout shows a "Saving. One moment..." status bar after a short pause on every form submit. | yes |
| M75 | Organizers work on a laptop while the volunteer page must work on a phone first. | Staff meetings, `docs/decisions.md` lines 151 and 743 | Workspace | View | Volunteer views use phone-first sheets and sticky trays, while organizer views use information-first desktop layouts that still fold cleanly on phones. | yes |
| M76 | Interface copy uses accessible wording ("select", not "click"), plain language, and no gendered pronouns. | Staff meetings, `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` line 95, `docs/superpowers/specs/2026-12-03-information-first-redesign-design.md` lines 28 and 35 to 37 | Workspace | Content | Workspace writing and UI standards enforce accessible verbs, plain words, and gender-neutral copy everywhere. | yes |
| M77 | Organizers worry that the system is too complicated and few volunteers or staff will use it. | Staff meetings, `docs/decisions.md` lines 132 and 685 | All steps | View | Keeps one primary action per screen, opens on plain Highlights by default, and hides steps a campaign does not use. | yes |
| M78 | Volunteers suggest new places to petition and partner organizations to contact. | Staff meetings, `docs/handbook.md` line 180, `docs/decisions.md` line 1111, `docs/audit-failure-modes.md` line 249 | Step 1, Step 5 | Field (plus Other workflow) | Place suggestions save to a Person note or Suggested Place for review, while partner-organization outreach belongs to another workflow. | yes |
| R51 | Viewers see the schedule and goal counts with short volunteer names only (no phones, addresses, notes, or edits), with an explicit per-viewer flag for private events. | `docs/handbook.md` lines 272 to 273, `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` lines 49, 164 to 166, and 313, `src/lib/server/db/schema.ts` line 87 | Workspace | View | Workspace enforces Viewer read-only redaction by default, creating a policy choice against M68's field-director contact list. | fairly |
| R52 | The sole remaining organizer in a campaign cannot be removed until another organizer is added. | `src/lib/server/app/settings.ts` lines 45 to 46, `docs/handbook.md` line 105 | Workspace | Spine | Workspace Team management blocks removing the last Organizer so a campaign can never lock itself out. | yes |
| R53 | Every save writes an append-only history batch that Undo reverses all-or-nothing while records still match, and Updates freezes the reading window for one hour. | `docs/decisions.md` lines 96 to 97, 143, and 387, `src/lib/server/app/updates.ts` lines 16 to 17 and 42 to 51 | Workspace | Spine | Workspace maintains append-only Change batches with safe Undo and a 1-hour frozen Updates watermark per Team member. | yes |
| R54 | Organizers can set any exception aside for today (hiding it until local midnight in a recoverable bottom fold) without resolving it. | `src/lib/server/app/needs.ts` lines 26, 75 to 79, and 463 to 476, `src/lib/schedule/needs.ts` lines 172 to 174 | All steps | Override | Every Exception supports a daily snooze with "Bring back" until local midnight. | yes |
| R55 | Public forms disable submit buttons on first tap to stop double-submits, and every server POST handles identical repeats safely without JavaScript. | `docs/decisions.md` lines 1080 to 1081, `src/lib/submitOnce.ts` | Workspace | Spine | Workspace enforces double-tap locking in the browser and idempotent POST handlers on the server. | yes |
| R56 | Campaigns can hide unneeded tabs (keeping Schedule and Settings locked on) and pause Petition without deleting saved data. | `docs/superpowers/specs/2026-12-07-settings-questions-redesign-design.md` lines 18 to 26, `src/lib/pages.ts` | Workspace | Switch | Set-up switches hide unused sections cleanly without deleting underlying records (fitted once at set-up per Decision 1). | yes |
| R57 | All screens render on the server, work without JavaScript, keep 18 px+ body text and 36 px+ controls, never rely on color alone, and preserve high-contrast and print readability. | `docs/superpowers/specs/2026-12-03-information-first-redesign-design.md` lines 28 and 35 to 37, `docs/superpowers/specs/2026-12-10-priority-shift-prominence-design.md` lines 30 to 39 and 72 to 74 | Workspace | Spine | Workspace UI kit enforces server-rendered, zero-JS, accessible components as a permanent baseline. | yes |
| R58 | Organizers can export a full spreadsheet backup at any time and import an initial people list from CSV or Excel files. | `docs/handbook.md` line 88, `src/lib/server/app/exportBook.ts`, `src/lib/server/app/importList.ts` | Workspace | Override | Workspace includes one-click backup export and plain list import for starting up or leaving. | yes |

### 7. Spreadsheet and sync

| ID | The case, in one plain sentence | Source | Spine step it touches | Home | How the lean version holds it, in one line (or why it cannot) | Sure? (yes, fairly, no) |
|---|---|---|---|---|---|---|
| R59 | Hidden row IDs must be stamped on `People`, `Shifts`, and `Sheet log`, copied open rows restamped, and duplicate or missing IDs held. | `src/lib/server/sync/sheets.ts` lines 284 to 344 and 503 to 538, `docs/decisions.md` lines 226 and 240 to 241, `docs/audit-failure-modes.md` lines 29, 31, 147, and 151 | None | Gone | Gone with the spreadsheet: database primary keys never duplicate or vanish on row copy. | yes |
| R60 | Every workbook write checks identity columns (`Date`, `Location`, `Start`, `Volunteer`, `Name`, `Circulator`) against partial column sorts, and `onEdit` flags filters narrower than used columns. | `src/lib/server/sync/sheets.ts` lines 36 to 40 and 404 to 410, `docs/decisions.md` lines 768 to 769, 1262, and 1307, `docs/audit-failure-modes.md` lines 27, 37, and 150 | None | Gone | Gone with the spreadsheet: no user can partially sort database columns apart from their IDs. | yes |
| R61 | Sync writes refuse cells starting with `=`, readers ignore formula-error rows (`#N/A`, `#REF!`) and checkbox-only rows, and formula tabs need warning-only protections. | `src/lib/server/sync/sheets.ts` lines 258, 402, and 477, `docs/decisions.md` lines 50 and 62, `docs/audit-failure-modes.md` lines 30, 149, and 262 | None | Gone | Gone with the spreadsheet: there are no spreadsheet formulas or error cells to protect or skip. | yes |
| R62 | Synced booking fills pre-created open Shifts rows, live-checks candidate rows before booking, appends one reopened row only after a cancel reads `Cancelled`, and re-marks cleared cancelled rows. | `src/lib/server/app/book.ts` lines 131 to 205, 231 to 301, and 894 to 907, `docs/decisions.md` lines 239, 268, 787 to 789, 1196, and 1299 to 1304, `docs/audit-failure-modes.md` lines 97, 99, and 152 | None | Gone | Gone with the spreadsheet: Opening capacity is an integer count updated in one database transaction. | yes |
| R63 | An outbox drains up to 5 writes per 2-minute lease with exponential backoff, splits `RAW` and `USER_ENTERED` batches, coalesces untried writes, and surfaces dropped bookings. | `src/lib/server/sync/outbox.ts` lines 19 to 23, 286 to 319, 509 to 649, and 891 to 975, `src/lib/server/sync/sheets.ts` lines 232 to 256, `src/lib/server/app/needs.ts` lines 430 to 453 | None | Gone | Gone with the spreadsheet: writes commit directly to Postgres with no external outbox queue. | yes |
| R64 | Minute-level Drive `modifiedTime` polling via Netlify Blobs avoids waking Neon on quiet minutes, skips off-hours mirror cron, and recovers after sustained Drive 403/404 errors. | `src/lib/server/sync/watch.ts` lines 80, 159, and 245, `docs/decisions.md` lines 104 to 105 and 1331 to 1332, `docs/audit-failure-modes.md` lines 163 to 166 and 173 | None | Gone | Gone with the spreadsheet: there is no external file to poll or share with a service account. | yes |
| R65 | Tabs, headers, named ranges (`VHQ_*`), hidden key columns, cell notes, and the `highlights_end` sentinel must stay intact with no row above row 1. | `docs/handbook.md` lines 25, 248, and 252, `docs/decisions.md` lines 61, 1107 to 1109, 1227, and 1262, `docs/audit-failure-modes.md` lines 32, 84, and 258 to 261 | None | Gone | Gone with the spreadsheet: no fragile sheet coordinates, sentinels, or header-name contracts exist. | yes |
| R66 | Sheet log sync tracks `lastAppValue` and column freeze rules, auto-relinks dropped stacks, flags organizer-typed differences and ambiguous open rows, and refuses synced booking Undo. | `src/lib/server/app/needs.ts` lines 348 to 424, `src/lib/server/sync/sheetLog.ts` lines 53 to 87, 1113 to 1212, and 1338 to 1341, `docs/decisions.md` lines 373 to 381, 974, 1330, and 1348 | None | Gone | Gone with the spreadsheet: one database holds Hand-offs directly, so app and sheet can never drift or block Undo. | yes |
| R67 | Three operating modes (`mirror`, `synced`, `moved`) split write permissions, track `sync_since` and `first_change_at`, gate `moveBack`, and flag workbook-versus-volunteer count conflicts. | `src/lib/server/app/mode.ts` lines 3 to 18, `src/lib/server/app/settings.ts` lines 175 to 302, `src/lib/server/app/needs.ts` lines 248 to 274, `docs/audit-failure-modes.md` lines 129 to 130 and 172 | None | Gone | Gone with the spreadsheet: every campaign runs natively in the app from day one. | yes |
| R68 | Editing a person's email in Google Sheets requires migrating `source_key` and foreign keys across 21 database tables by `sheet_id` so scheduling links do not break. | `docs/superpowers/specs/2026-12-09-keep-person-on-email-change-design.md` lines 7 to 64, `docs/decisions.md` line 933 | None | Gone | Gone with the spreadsheet: a stable database Person ID never changes when an email is edited. | yes |
| R69 | Reports finished before a Shifts row gets a hidden ID must buffer in `pending_cells`, and volunteer links must forward `booking:` keys to `row:` keys. | `src/lib/server/app/report.ts` lines 286 to 289 and 315 to 373, `docs/decisions.md` lines 866 and 913 | None | Gone | Gone with the spreadsheet: every Commitment has its permanent ID from the moment it is created. | yes |
| R70 | Google Form response rows must never be deleted because the copy script tracks row numbers, retitled form headers break copy mapping, and Sheets chip checkboxes require manual UI clicks. | `docs/audit-failure-modes.md` lines 78 to 83, 245 to 250, and 263, `docs/decisions.md` lines 1211 and 1242, `docs/superpowers/specs/2026-12-09-email-status-column-design.md` line 110 | None | Gone | Gone with the spreadsheet: in-app intake writes structured fields directly into the database. | yes |
| R71 | Apps Script shift emails piggyback on Welcome triggers to preserve OAuth scopes, check script-versus-sheet time zones, store no-repeat chips in cells, and auto-baseline via Script Properties. | `docs/superpowers/specs/2026-12-10-piggyback-emails-on-welcome-triggers-design.md` lines 11 to 49, `docs/status-definitions.md` lines 60 to 75 and 93 to 103, `docs/audit-failure-modes.md` lines 45 to 47 and 212 to 225 | None | Gone | Gone with the spreadsheet and Decision 3: the app sends its own messages and logs deliveries in its own database. | yes |
| R72 | The app continuously overwrites `People.Web app link` so workbook-only organizers can copy links, exposing every volunteer's scheduling link to anyone with sheet access. | `docs/superpowers/specs/2026-12-07-people-link-column-design.md` lines 11 to 25, `docs/decisions.md` lines 730 and 1318 | None | Gone | Gone with the spreadsheet: links stay inside the authenticated app and outgoing volunteer messages. | yes |
| R73 | Google Sheets coerces typed hours like `"9-5"` into September 5 dates and allows out-of-range serial dates and text dates that readers must rescue or flag. | `docs/decisions.md` lines 51, 163, 165, and 1021, `docs/calendar-lessons.md` lines 75 to 83, `docs/audit-failure-modes.md` line 33 | None | Gone | Gone with the spreadsheet: typed form inputs store validated dates and times directly. | yes |
| R74 | Organizers rely on a five-color header key, sky/violet phase underlines, and "pink until a person acts" conditional formatting rules on tabs to tell data sources apart. | `docs/handbook.md` lines 247 to 250, `docs/decisions.md` lines 1260 to 1261 and 1361, `docs/audit-failure-modes.md` line 264 | None | Gone | Gone with the spreadsheet: the app's screens, read-only fields, and Exception queue replace manual cell coloring. | yes |
| R75 | Testing requires a standalone audit workbook builder, manual Sheets version snapshots, and a separate Netlify site so scheduled sync functions and Blobs do not collide with live sync. | `docs/superpowers/specs/2026-12-11-test-copy-design.md` lines 65, 71 to 91, and 196 to 207 | None | Gone | Gone with the spreadsheet: standard app staging branches test everything without cloning Google Sheets. | yes |
| R76 | Changing live workbook columns requires dual `HEADER_ALIASES`, multi-phase add-code-rename-delete deployments, and retired-tab ignore lists. | `docs/decisions.md` lines 777 to 779, 893 to 894, 994 to 996, and 1017 | None | Gone | Gone with the spreadsheet: normal database migrations replace fragile column-header renaming. | yes |

---

## Part C. The lists the ledger produces

Each list below collects every ledger row whose main or secondary home matches that category.

### 1. The switch list (set-up checklist by spine step)

Plateworks walks through these switches once with a new campaign at set-up (Fixed Decision 1).

**Campaign-wide (Workspace)**
- **Tracked materials / petition sheets (R24):** Off (5-step scheduling and feedback only) or On (enables sheet Hand-offs, custody, and signature counts across Steps 2, 5, and 6).
- **Visible sections (R56):** Which optional panels show (Schedule and Settings stay locked on).
- **Campaign time zone and message hours (R48):** One local time zone, evening reminder hour (default 5 pm), and next-day report catch-up hour (default 9 am).

**Step 1: Book**
- **Intake form fields and question order (M5):** Short form (for example, 4 questions with "how would you like to help" first) or extended form.
- **Shifts per booking pass (M23):** One shift at a time (default) or multi-shift cart.
- **Last-hour sheet cutoff (M20):** Off, or block online sheet requests inside N minutes of shift start (default 60 minutes) and show campaign contact.
- **Volunteer-facing priority scope (R19):** Standing priority places only, or both standing priority places and single-date stars.
- **Booking confirmation trigger (M29):** Confirm at booking, confirm when sheets are in hand or hand-off is scheduled, or confirm by organizer only.
- **Booking confirmation message mode (M61):** Off, Manual copy, Draft, or Auto send.

**Step 2: First call and hand-off**
- **Intake record gate for sheets (M10):** Allow sheet release for any Person on file, or require completed intake record (with organizer "Not needed" override).
- **When confirmation message sends on sheet bookings (M45):** When hand-off is scheduled (`planned`), or when sheets are delivered (`done`).
- **Runner role management (M51):** Simple named-person assignment (default for small teams), or dedicated Runner flag and Runner calendar.
- **Drop-off address verification check (R9):** Off, or verify street-level addresses inside a configured geographic boundary.
- **Onboarding / Welcome message mode (M61):** Off, Manual copy, Draft, or Auto send (depends on adding Step 0 intake in Part D).

**Step 3: Reminder**
- **Day-before reminder message mode (M61):** Off, Manual copy, Draft, or Auto send.
- **Late-booking reminder suppression (M62):** Send to all confirmed shifts, or skip bookings made under N hours before start (default 24 hours).
- **Volunteer pre-shift check-in confirmation (R17):** Off (sheets confirm the shift), or On (volunteer taps "I'll be there" within 48 hours, with 9 pm eve escalation).

**Step 4: Shift**
- **Weekly leadership summary email (R49):** Off, or On with a saved recipient list.

**Step 5: Report and return**
- **After-shift report prompt mode (M61):** Off, Manual copy, Draft, or Auto send.
- **After-shift prompt repeat window and baseline cutoff (M63):** Repeat daily for N days (default 5), with a fresh-start cutoff date when switching auto send on.
- **Missing-report escalation timings (R38):** Updates note hour (default 6 pm next day), organizer to-do delay (default 2 days), and volunteer link open window (default 14 days).
- **Overdue sheet return threshold (M52):** Days held after shift or delivery before flagging overdue (campaign setting, default 7 or 10 days).

*(Note: Step 6 gains one more switch if Part D's Verify change is adopted: whether the headline Goal total moves at Counted or Verified only, per M54.)*

### 2. The exception list (organizer to-do queue)

Every item below appears on the organizer's to-do list (`M72`) and clears with one primary action (or daily snooze via `R54`).

| Exception (ID) | Trigger | Whose move | One action that clears it |
|---|---|---|---|
| Shared phone signup (M7) | New sign-up matches an existing phone with a different first name | Organizer | Mark "Same household" or merge into the existing Person |
| Name changed on re-submit (M6) | Returning sign-up matches email or phone with a different name | Organizer | Confirm updated name or keep original on Person |
| Malformed or missing contact (M15) | Phone missing/not 10 digits or email missing on an active Person | Organizer | Edit phone or email on Person |
| Missing intake record before sheets (M10) | Volunteer needs sheets with no intake record on file (when gate switch is on) | Organizer | Send intake link or mark "Not needed" |
| Unmatched requested buddy (R3) | Typed buddy name matches zero people, two people, or self | Organizer | Pick the right Person, add them, or clear the request |
| Unverified fallback booking (R8) | Booking made via phone/email lookup without a personal link | Organizer | Review and confirm it was them (or auto-clears at shift start) |
| Invalid drop-off address (R9) | Address check cannot verify street address in campaign area | Organizer | Edit and confirm Home address on Person |
| Spot opened by cancel (M24) | Volunteer cancels a shift inside the next 7 days leaving an open spot | Organizer | Book a replacement from Refill or press "Leave it open" |
| Shift needs a buddy (M27) | Solo booked volunteer on an Opening requested a buddy | Organizer | Book a second volunteer onto that Opening or clear buddy request |
| Booked shifts affected by place edit/archive (R14) | Organizer changes schedule or archives a Place with active future Commitments | Organizer | Move or contact each affected volunteer |
| Aging pencilled-in hold (R16) | Soft hold waiting 24 hours or within 24 hours of shift start | Organizer | Record "Said yes" or "Said no" |
| Unanswered reminder (R17) | Non-petition booked volunteer has not confirmed by 9 pm the night before | Organizer | Record "Coming" or "Can't make it" |
| Unscheduled or missed sheet hand-off (M47) | Shift soon or passed with blank sheets still unscheduled or undelivered | Organizer | Schedule Hand-off, confirm they have sheets, or close request |
| Sheets out with no active shift (M48) | Shift cancelled after blank sheets were delivered (or while delivery is planned) | Organizer | Schedule blank-sheet return, reassign to next shift, or note "keeps them" |
| Disputed or missed delivery (R25) | Volunteer taps "They haven't come" or delivery day passes unconfirmed | Organizer | Settle ("Volunteer has them") or reassign Hand-off |
| Runner dropped or stalled run (R26) | Runner taps "I can't do it" or sets no when/where within 2 days | Organizer | Assign another courier or set when/where |
| Planned hand-off needs update after shift move (M19) | Organizer moves a Commitment that already has a planned Hand-off | Organizer | Update Hand-off date/location or replace courier |
| Missing delivery details on post-hoc handoff (R33) | Already-delivered Hand-off logged for a Person lacking address or phone/email | Organizer | Add missing address or contact on Person |
| Missing after-shift report (R38) | Shift ended 2+ days ago with no volunteer report or organizer attendance | Organizer | Send report prompt or enter report for volunteer |
| Signed sheets with no return plan or unassigned pickup (M49, M50, R32) | Report shows signatures with no return plan, pickup unassigned past 1 day, or sheets with non-staff holder | Organizer | Assign a staff collector and pickup date |
| Drop spot has no Petition Keeper (R30) | Volunteer plans drop-off at a spot with no assigned keeper | Organizer | Name who receives them or confirm receipt |
| Signed sheets coming to keeper (M50, R30) | Runner marks pickup done and brings signed sheets to Petition Keeper | Petition Keeper | Press "Got them from runner" to confirm campaign receipt |
| Overdue sheets out (M52) | Volunteer or runner holds sheets past overdue threshold or missed planned return day | Organizer | Schedule pickup or confirm receipt |
| Blank sheets to collect or blank mismatch (R27) | Zero-signature/no-show report returns blank sheets, or reports zero while ledger shows paper out | Organizer | Confirm blank return receipt or correct sheet count |
| Broken message template (R43) | Edited Step message template has blank text, bad fill-in, or missing required link | Organizer | Fix the template wording in Content |

*(If Part D's changes are adopted, three more exceptions join this list: unreviewed new sign-up waiting for call from M11/M14, place-less soft commitment needing a place from M18, and flawed signed sheet out for circulator correction from M56.)*

### 3. The override list

**Setting or correcting what the app worked out:**
- Add a bare lead (name and phone only) by hand (`M2`).
- Mark onboarding form "Not needed" or "Onboarded already, no Welcome email" (`R6`).
- Confirm "Same household" or merge duplicate People (`M7`).
- Revoke or reissue a Person's scheduling link (`R2`).
- Book, pencil in, or move a volunteer onto any Opening on the fly, including inside the 60-minute cutoff or backfilling a started/past shift (`M1`, `M19`, `M20`).
- Import an external list of people or sign-ups via CSV/XLSX, and export a full backup (`M37`, `R58`).
- Mark an opened spot "Leave it open" to stop refill alerts (`R18`).
- Mark a Commitment as silent `No-show` (stopping follow-up prompts) (`M25`).
- Override which Place a shift's signatures count toward when the volunteer worked elsewhere (`M26`).
- Cancel, zero out, or adjust a sheet Hand-off count after a volunteer's needs change (`M44`).
- Allow a volunteer to keep signed sheets across back-to-back shifts until the later shift ends (`R28`).
- Manually resend, trigger, dismiss, or undo-sent any Step message (`M65`, `R45`).
- Set a baseline cutoff date when switching automated messages on mid-campaign (`M63`).
- Set any Exception aside for today until midnight (`R54`).

**Doing a volunteer's action for them (acting on their behalf):**
- Enter a volunteer's intake details or usual days/times (`M1`, `M2`, `M12`, `M16`).
- Book or cancel a shift on a volunteer's behalf (`M1`, `M19`, `M20`, `M24`).
- Record a volunteer's sheets answer (count, pickup/drop-off, delivery note) after a phone call (`M41`, `M44`).
- Enter a volunteer's after-shift report (attendance, worked place, signature count, return plan, place rating) after a phone call (`M25`, `M26`, `R38`).

### 4. The field list (notes and campaign-specific fields by record)

**Person**
- Minimal contact fields (optional email and address for name-and-phone leads) (`M2`).
- Prospect / do-not-call flag (keeps donors and guests off call lists) (`M3`).
- Help roles offered (multi-choice: collecting, phone bank, driving, verifying, other) (`M4`).
- Eligibility check result (campaign-specific, filled on first call) (`M9`).
- Onboarding-form cleared / "Not needed" override (`R6`).
- Usual days, usual times, preferred work areas/wards, and free-text neighborhood note (separate from home address) (`M16`, `M17`).
- Drop-off instructions note (`M12`, `M41`).
- Buddy preference (wants buddy / no buddy) and optional organizer-only requested buddy name (`M12`, `M27`, `R3`).
- Assigned caller / organizer owner (`M71`).
- Contact history outcomes (including "Can't help now" date for 14-day cooldown) and dated notes (`R4`, `M78`).
- Suggested places and organizations note (`M78`).

**Place**
- Place kind (regular collection site, one-time event, or drop/meetup spot) (`M32`, `R30`).
- Private / confidential flag (`M31`).
- "Place to be confirmed" flag (hides street address until day before) (`R12`).
- Standing priority flag, active/paused/suggested/done status, and default spot count (`M22`, `M35`, `R23`).
- Assigned Petition Keeper Team member (for drop spots) (`R30`).
- Aggregated volunteer "Worth going back?" feedback and notes (`M33`).

**Opening**
- Single-date priority flag and per-shift spot count override (`M22`, `M35`).
- Optional end time (`R13`).

**Commitment**
- Assigned caller / organizer owner (per shift) (`M71`).
- Outcome detail: `Went`, `Went elsewhere` (with worked Place or typed note), `Couldn't go`, or `No-show` (`M25`, `M26`).
- Place rating and shift report note (`M33`).

**Hand-off**
- Pickup versus drop-off method, agreed location, time, and delivery instructions (`M41`, `M42`).
- Optional packing note for non-sheet materials (literature, clipboards, stickers) (`M53`).

**Goal**
- Signatures-per-volunteer-hour pace assumption (`M59`).

**Workspace**
- Shared From/Reply-To email settings and editable public contact details (`M64`, `M67`).

### 5. The view list (standing views and readers)

| View | Primary reader | What it shows | Ledger IDs |
|---|---|---|---|
| Phased organizer to-do list and Today board | Organizer | Live counts and grouped Exceptions by workflow phase (sorting sheet pickups ahead of drop-offs), with every headline count linking to its underlying rows | M42, M70, M72, M77 |
| Highlights / plain daily overview | Organizer (default landing) | One-sentence-per-item daily summary of what needs attention now, with one-tap switch to full detail | M70, M77 |
| Schedule (1-day, 7-day, 28-day) and Open spots | Organizer, Viewer | Shifts by place with three coverage states (empty, short, full), priority first, with redacted short names for Viewers | R18, R19, R51, M75 |
| Ranked call list and Refill matcher | Organizer | Unbooked volunteers (excluding non-volunteer prospects) ranked by usual days, times, preferred area/ward, buddy need, and 14-day cooldown | M1, M3, M16, M27, R4, R7 |
| Guided first-call view | Organizer | Opening script, sign-up details, and call-outcome form for volunteers still marked New | R7 |
| Leadership / Field director overview | Field director, Leadership | Goal tally, next 7 days who-is-where, unfilled priority spots, and (subject to policy in Part H) volunteer contact list | M68, R51 |
| Tomorrow as a text (copy block) | Candidate, Organizer | Plain one-line-per-shift roster formatted to paste into a text message | M69 |
| Weekly leadership schedule email | Leadership, Organizer | Formatted weekly schedule summary sent to a saved recipient list | R49 |
| Goal and pace dashboard | Organizer, Viewer, Leadership | Verified total against goal, weekly signature and volunteer-hour need, neutral pace charts from dated records | M58, M59, R40, R41 |
| Phone-first Volunteer Scheduling Page | Volunteer | Calendar of open shifts, upcoming bookings with plain status words, cancel/swap, and after-shift report | M30, M75, M77 |

---

## Part D. No home

Every case tagged `No home` (10 cases) or marked `no` in the `Sure?` column (1 additional case, `R25`) appears below.

### Cases the lean version does not hold (11 cases)

1. **M11 (Personal review before sending next steps):**
   - *What breaks:* Step 2 ("First call and hand-off") comes *after* Step 1 ("Book"). The spine cannot hold an unknown or incomplete sign-up for an organizer call before letting them book.
   - *Smallest model change:* Add **Step 0: Sign up and screen** (switched on at set-up for campaigns that review new volunteers before booking), holding unreviewed People from booking until cleared.
2. **M13 (Separating "interested" from "signed up"):**
   - *What breaks:* Starting the spine at Book gives **Person** no pre-booking readiness state, so leads, interested prospects, and completed sign-ups blur together.
   - *Smallest model change:* Give **Person** a pre-booking readiness state (`Prospect`, `New sign-up`, `Reviewed / ready`, `Not volunteering`) owned by Step 0.
3. **M14 (Spotting unacted-on new sign-ups):**
   - *What breaks:* A new sign-up who has not booked yet has no Commitment and no Step 1 home on the lean spine, so the organizer's phased to-do list loses "New volunteers to call".
   - *Smallest model change:* Let Step 0 emit a "New sign-up to call" Exception for every unreviewed Person until an organizer logs contact or marks them reviewed.
4. **M18 (Soft commitment to a day before picking a place and time):**
   - *What breaks:* Candidate **Commitment** requires a Person, a Place, and a time (an Opening). A volunteer who says "I can do Saturday" a week out before picking a corner has no object to hold that promise.
   - *Smallest model change:* Allow a soft **Commitment** to carry a Person and a date (plus optional time of day) with **Place and Opening optional** until confirmed into a specific Opening.
5. **M40 (Regional blank-sheet stock held around the city):**
   - *What breaks:* Candidate **Hand-off** does not distinguish campaign blank stock carried by a runner or drop spot from blank sheets issued to a volunteer for a shift, so a stock holder looks overdue to return signatures.
   - *Smallest model change:* Add a `kind` on **Hand-off** (`stock` versus `circulator`) so stock holders have a separate blank-inventory ledger that never triggers signature-return alerts.
6. **M43 (Unused sheets carried across shifts and mid-shift top-ups):**
   - *What breaks:* Step 1 asks about sheets at booking and Step 2 delivers them, assuming a clean one-to-one path per Commitment. Real volunteers carry one stack of paper across several shifts and request extra sheets mid-shift after delivery.
   - *Smallest model change:* Group circulator **Hand-offs** into a lightweight **lot** (or allow a Hand-off to link to 0 to many Commitments) and allow a volunteer or organizer to open a new top-up Hand-off against an active Commitment at any time before shift end.
7. **M54 (Three signature counts and verified-only headline total):**
   - *What breaks:* Step 6 ("Receive and count") assumes counting received sheets moves the Goal total immediately. In reality, receiving/counting and verifying signatures against voter rolls are separate stages, and the headline Goal must show verified only with a "verified through" date.
   - *Smallest model change:* Add **Step 7: Verify** (switched on for campaigns that audit counts), storing `reported`, `counted`, and `verified` separately, with a set-up Switch choosing whether the Goal headline moves at Counted or Verified.
8. **M56 (Flawed signed sheet returned to its circulator for correction):**
   - *What breaks:* The six-step spine runs strictly forward (Step 5 return to Step 6 receive). Sending a misdated signed sheet back out to the exact circulator who signed it, holding its 10 signatures unverified until fixed and returned again, breaks the one-way spine.
   - *Smallest model change:* Bind every returned sheet lot to its circulator **Person** and add a `return for correction` **Hand-off** kind from Verify back to that Person (raising an Exception until re-received).
9. **M57 (Outside signature sources feeding the Goal):**
   - *What breaks:* In the lean version, only Step 6 moves the Goal total. Signatures from an online petition, a candidate event, or a pre-cutoff baseline have no Opening, Commitment, or Hand-off.
   - *Smallest model change:* Allow **Goal** to hold dated outside-source entries (source name, count, date, delta) alongside Step 6 totals.
10. **R25 (Disputed or unattended doorstep drop-offs versus Rule 3):**
    - *What breaks:* **Rule 3** ("the person who receives something confirms it") works strictly for signed sheets returning to the campaign (`M50`), but breaks for blank sheets left on a volunteer's porch (`M41`), where the volunteer may never tap "I got them" and instead needs a way to flag "They haven't come".
    - *Smallest model change:* Narrow **Rule 3** so receiver confirmation is mandatory for returns to campaign custody, while outbound blank-sheet drop-offs can close on courier confirmation paired with a volunteer dispute exception ("They haven't come").
11. **R39 (Signature verification sample batches and valid-rate math):**
    - *What breaks:* Neither Step 6 nor Goal holds verification batch records (`checked` versus `valid`) needed to calculate the campaign's valid rate (`N in 100`) and projected yield.
    - *Smallest model change:* Add optional verification batch records to **Goal** (paired with Step 7 Verify) to compute valid rate and projected yield without altering verified totals.

### Does the six-step spine survive?

The six-step core survives as the main operational loop, **but it cannot stand alone at six steps for a real petition campaign without losing intake screening at the front and signature verification at the back**. Keeping the middle intact and adding two optional bookend steps turned on by Switch (**Step 0: Sign up and screen** before Book, and **Step 7: Verify** after Receive and count) resolves six of the eleven breaks (`M11`, `M13`, `M14`, `M54`, `M56`, `R39`) while letting simpler campaigns run the six-step core unchanged. The remaining five breaks require four small adjustments to the candidate objects and rules rather than new workflow steps: allow a soft **Commitment** without a Place (`M18`), separate `stock`, `circulator`, top-up, and `correction` transfers on **Hand-off** spanning multiple Commitments (`M40`, `M43`, `M56`), let **Goal** take dated outside-source tallies and verification batches (`M57`, `R39`), and narrow **Rule 3** so unattended outbound blank-sheet drop-offs do not stall waiting for a volunteer tap (`R25`).

---

## Part E. Drop on purpose?

Every case tagged `Drop?` is a decision for Dom. Each row states what would be lost and gives one recommendation with benefit, cost, and risk.

| ID | What it is | What would be lost | Recommendation (Decision for Dom) |
|---|---|---|---|
| M39 | Volunteer "Print my own 8½ × 14 sheets" choice at booking | Volunteers with a legal-size home printer would not see a separate print option during booking. | **Drop it.** Benefit of fixing: removes a half-wired option that caused photocopy mistakes (`docs/primitives/primitive-evidence.md` line 1201). Cost of fixing: zero in the fresh app. Risk of not dropping: volunteers print letter-size invalid sheets. **Decision for Dom.** |
| M53 | Separate inventory tracking for literature, palm cards, stickers, and clipboards | Campaign cannot query exact counts of clipboards or palm cards out in the field. | **Drop inventory tracking and keep a plain packing note on Hand-off.** Benefit of fixing: avoids turning Volunteer HQ into a general warehouse tool. Cost of fixing: one text note field on Hand-off. Risk of not dropping: extra prompts at booking and return slow down sheet tracking. **Decision for Dom.** |
| R20 | Informal organizer "+1" companion toggle on bookings | Organizers lose a dedicated "+1" badge for an unnamed guest tagging along on a shift. | **Drop it.** Benefit of fixing: aligns with removing volunteer "Going with a friend?" (`docs/decisions.md` line 1444) because unnamed guests are not circulators. Cost of fixing: zero in the fresh app. Risk of not dropping: confusion over headcounts and whether guests hold spots. **Decision for Dom.** |
| R21 | Legacy 4-slot weekly priorities table (`/week/priorities`) | Organizers lose the unused 4-slot weekly picker screen. | **Drop it.** Benefit of fixing: removes dead UI already replaced by persistent Place and Opening priority flags (`docs/decisions.md` line 766). Cost of fixing: zero in the fresh app. Risk of not dropping: organizers edit priorities in a place nothing reads. **Decision for Dom.** |
| R35 | Volunteer-versus-runner sheet-count conflict resolver (`sheet-counts-differ`) | Organizers lose the side-by-side picker for resolving mismatched sheet counts between volunteer and runner. | **Drop it unless volunteer sheet counts return to Step 5.** Benefit of fixing: removes complex reconciliation code already idle since Step 5 stopped asking volunteers for sheet counts (`docs/decisions.md` line 530). Cost of fixing: zero in the fresh app. Risk of not dropping: dead UI and extra custody states nobody uses. **Decision for Dom.** |
| R36 | Open runner pool (`org.runner_pool`) and runner-to-runner recommendations (`run_suggestion`) | Large campaigns could not broadcast unassigned runs to a self-claim pool of runners or let runners nominate replacements. | **Drop it for version 1 of the lean app.** Benefit of fixing: removes an entire dispatch and privacy layer (`streetOf`, pool flags, recommendation approvals) that was never turned on (`M51`). Cost of fixing: zero now, and it can be added later as an optional add-on if a large campaign needs it. Risk of not dropping: building and maintaining unused runner-marketplace UI. **Decision for Dom.** |
| R47 | Bcc per-place day-before reminder (`reminder-place`) | Organizers could not send one combined Bcc email to everyone working a shared shift. | **Drop it.** Benefit of fixing: removes a second reminder template and personal-placeholder guard that the workbook email script already retired (`docs/decisions.md` line 1011). Cost of fixing: zero when the app sends individual reminders automatically. Risk of not dropping: volunteers miss their personal cancel/change link in a shared Bcc email. **Decision for Dom.** |

---

## Part F. Gone with the spreadsheet

Removing the Google Sheet from the future web app (Fixed Decision 2) eliminates **18 grouped spreadsheet-and-sync special cases** (`R59` to `R76`), covering dozens of individual failure modes in `docs/audit-failure-modes.md` and `src/lib/server/sync/`.

| Kind of complexity removed | Count | Ledger IDs | What disappears |
|---|---|---|---|
| Row IDs, sorting, and column-structure guards | 4 | R59, R60, R65, R76 | Hidden row ID stamping and duplicate restamping, partial-sort identity write guards, narrow-filter checks, named ranges and sentinel keys, header aliases, and multi-phase column renames |
| Formula, cell-type, and formatting workarounds | 3 | R61, R73, R74 | Formula-cell write refusals, `#N/A` blank-row filtering, warning-only tab protections, Sheets `"9-5"` date coercion fixes, color-key headers, and "pink until acted on" conditional formatting |
| Sync timing, outbox, and booking-row choreography | 4 | R62, R63, R64, R69 | One-row-per-spot pre-checks, cancel reopen-append waits, cleared-cancel repairs, outbox drain leases and backoff retries, `RAW` vs `USER_ENTERED` splits, Drive minute polling via Blobs, `pending_cells`, and `booking:` key forwarding |
| Dual-authority conflict handling and mode machinery | 3 | R66, R67, R68 | Sheet log `lastAppValue` and column freeze guards, dropped-stack relinking, synced-Undo refusal, three-mode (`mirror`/`synced`/`moved`) guards, workbook-vs-app count conflicts, and 21-table email-change rekeying |
| External form, Apps Script email, and test-copy wiring | 4 | R70, R71, R72, R75 | Google Form response row-number locks, manual Sheets chip checkboxes, trigger piggybacking and OAuth scope freezes, cell-chip email ledgers, `People.Web app link` column exposure, and standalone audit-copy builders |
| **Total Gone** | **18** | **R59 to R76** | |

---

## Part G. Counts and coverage

All counts verified on 2026-12-13 against commit `245dd0bd` by parsing Part B of this file with a Python check script.

### Total cases and meeting coverage

- **Total cases in Part B:** **154** (`78` meeting cases `M1` to `M78` plus `76` distinct repo cases `R1` to `R76`).
- **Meeting case coverage:** All **78 of 78** meeting cases (`M1` to `M78`) are present with their exact IDs. Zero meeting cases were merged into another row, and zero were omitted. Where a repo file recorded a meeting case, that file and line number were added to the meeting row's `Source` column instead of creating a duplicate `R` row.
- **Headings note:** The staff meeting list has six headings (`People and intake`, `Commitments, openings and places`, `Paper`, `Counts and the goal`, `Messages`, `Organizers and other readers`), plus `Spreadsheet and sync` as the seventh heading in Part B.

### Count per home (main home)

| Home | Meeting cases (`M`) | Repo cases (`R`) | Total |
|---|---:|---:|---:|
| Spine | 17 | 22 | 39 |
| Switch | 11 | 7 | 18 |
| Exception | 5 | 7 | 12 |
| Override | 7 | 6 | 13 |
| Field | 9 | 2 | 11 |
| View | 7 | 6 | 13 |
| Content | 10 | 2 | 12 |
| Other workflow | 1 | 0 | 1 |
| Gone | 0 | 18 | 18 |
| Drop? | 2 | 5 | 7 |
| No home | 9 | 1 | 10 |
| **Total** | **78** | **76** | **154** |

*(Secondary homes noted in parentheses on Part B rows are included in the Part C working lists so no switch, exception, override, field, or view is missed: 19 Switch, 25 Exception, 18 Override, 20 Field, and 20 View mentions total. Part D lists all 10 `No home` cases plus the 1 `Exception` case marked `no` in `Sure?`, `R25`, for 11 items total.)*

### Count per heading

| Heading | Meeting cases (`M`) | Repo cases (`R`) | Total |
|---|---:|---:|---:|
| 1. People and intake | 17 | 9 | 26 |
| 2. Commitments, openings and places | 20 | 15 | 35 |
| 3. Paper | 16 | 14 | 30 |
| 4. Counts and the goal | 6 | 3 | 9 |
| 5. Messages | 8 | 9 | 17 |
| 6. Organizers and other readers | 11 | 8 | 19 |
| 7. Spreadsheet and sync | 0 | 18 | 18 |
| **Total** | **78** | **76** | **154** |

### Count of repo cases (`R1` to `R76`) per primary source file

Each `R` row is counted once under the first source file cited in its `Source` column (`76` rows across `41` primary source files).

| Primary source file | Repo cases (`R`) | IDs |
|---|---:|---|
| `docs/decisions.md` | 12 | R11, R15, R21, R23, R31, R37, R40, R41, R53, R55, R73, R76 |
| `docs/handbook.md` | 6 | R22, R44, R51, R58, R65, R74 |
| `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` | 6 | R1, R10, R14, R20, R42, R48 |
| `src/lib/server/app/needs.ts` | 4 | R8, R27, R54, R66 |
| `src/lib/server/app/outbox.ts` | 3 | R45, R46, R47 |
| `src/lib/server/app/runner.ts` | 3 | R25, R26, R36 |
| `src/lib/server/sync/sheets.ts` | 3 | R59, R60, R61 |
| `docs/superpowers/specs/2026-12-11-test-copy-design.md` | 2 | R50, R75 |
| `src/lib/schedule/custody.ts` | 2 | R29, R32 |
| `src/lib/schedule/needs.ts` | 2 | R16, R17 |
| `src/lib/server/app/petition.ts` | 2 | R33, R39 |
| `src/lib/server/app/settings.ts` | 2 | R30, R52 |
| `apps-script/emails/Core.js` | 1 | R9 |
| `docs/audit-failure-modes.md` | 1 | R70 |
| `docs/calendar-lessons.md` | 1 | R18 |
| `docs/primitives/step-panel-map.md` | 1 | R24 |
| `docs/status-definitions.md` | 1 | R6 |
| `docs/superpowers/specs/2026-12-03-information-first-redesign-design.md` | 1 | R57 |
| `docs/superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md` | 1 | R34 |
| `docs/superpowers/specs/2026-12-07-people-link-column-design.md` | 1 | R72 |
| `docs/superpowers/specs/2026-12-07-settings-questions-redesign-design.md` | 1 | R56 |
| `docs/superpowers/specs/2026-12-09-keep-person-on-email-change-design.md` | 1 | R68 |
| `docs/superpowers/specs/2026-12-10-piggyback-emails-on-welcome-triggers-design.md` | 1 | R71 |
| `src/lib/schedule/buddy.ts` | 1 | R3 |
| `src/lib/schedule/calendarMonth.ts` | 1 | R12 |
| `src/lib/schedule/fit.ts` | 1 | R4 |
| `src/lib/schedule/followUp.ts` | 1 | R38 |
| `src/lib/schedule/personWords.ts` | 1 | R7 |
| `src/lib/schedule/pipeline.ts` | 1 | R28 |
| `src/lib/schedule/priorities.ts` | 1 | R19 |
| `src/lib/schedule/templates.ts` | 1 | R43 |
| `src/lib/server/app/book.ts` | 1 | R62 |
| `src/lib/server/app/mode.ts` | 1 | R67 |
| `src/lib/server/app/report.ts` | 1 | R69 |
| `src/lib/server/app/sheetCounts.ts` | 1 | R35 |
| `src/lib/server/app/tokens.ts` | 1 | R2 |
| `src/lib/server/app/volunteer.ts` | 1 | R5 |
| `src/lib/server/sync/outbox.ts` | 1 | R63 |
| `src/lib/server/sync/watch.ts` | 1 | R64 |
| `src/lib/workbook/cells.ts` | 1 | R13 |
| `src/routes/(app)/week/email/+page.svelte` | 1 | R49 |
| **Total** | **76** | |

### Verification method

Counts were checked by running a Python script over `docs/primitives/nuance-ledger.md` that parses every Part B table row, verifies `M1` to `M78` and `R1` to `R76` without gaps or duplicates, cross-checks every Part G total, confirms every `No home` and `no`-confidence row appears in Part D, every `Drop?` row appears in Part E, and every `Gone` row appears in Part F, verifies every backtick-quoted repo path exists on disk, and checks for zero em dashes, en dashes, semicolons, or gendered pronouns.

---

## Part H. Doubts and questions for Dom

Ordered most important first, with one recommendation each.

1. **Should the lean spine add the two optional bookend steps (Step 0: Sign up and screen, and Step 7: Verify) as set-up Switches, or stay strictly at six steps?**
   - **Recommendation:** Adopt the six-step core with two optional bookend steps turned on by Switch (**Step 0: Sign up and screen** and **Step 7: Verify**).
   - **Benefit of fixing:** Accommodates real onboarding calls (`M11`, `M13`, `M14`) and verified-only signature totals with rework loops (`M54`, `M56`, `R39`) without cluttering simpler campaigns that do not need them.
   - **Cost of fixing:** Two optional step modules fitted at set-up.
   - **Risk of not fixing:** Organizers either lose pre-booking screening and verified counts, or build ad-hoc workarounds outside the app.

2. **Should the lean app support soft Commitments to a date with no Place chosen yet (`M18`), or require every Commitment to pick an Opening?**
   - **Recommendation:** Allow an optional Place/Opening on a soft Commitment so an organizer or volunteer can lock in a day a week out and assign the Place two days before.
   - **Benefit of fixing:** Captures how volunteers actually decide close to the day without forcing fake placeholder places.
   - **Cost of fixing:** One nullable Place/Opening state on soft Commitments plus a "needs a place" exception two days before.
   - **Risk of not fixing:** Organizers track "maybe Saturday" on sticky notes or in free-text Person notes where schedule counts miss them.

3. **Should Hand-off carry a transfer kind (`stock`, `circulator`, `correction`) and group into multi-shift lots, or stay strictly one flat transfer per Commitment?**
   - **Recommendation:** Give Hand-off an explicit kind (`stock`, `circulator`, `correction`) and allow circulator paper to span multiple Commitments with mid-shift top-ups (`M40`, `M43`, `M56`).
   - **Benefit of fixing:** Prevents regional stock holders from triggering overdue-return alerts, supports multi-shift volunteers cleanly, and handles wrong-date sheet corrections.
   - **Cost of fixing:** One `kind` enum and an optional lot reference on Hand-off.
   - **Risk of not fixing:** Repeating the exact custody bugs this repo spent weeks fixing (runner stock mixed with volunteer holds, top-ups overwriting original stacks).

4. **How should Rule 3 ("the person who receives something confirms it") apply to unattended doorstep blank-sheet drop-offs (`M41`, `R25`)?**
   - **Recommendation:** Keep Rule 3 strict for all signed-sheet returns to the campaign (`M50`), and let outbound blank-sheet drop-offs complete on courier confirmation paired with a volunteer "They haven't come" dispute action (`R25`).
   - **Benefit of fixing:** Porch drop-offs do not stall forever waiting for a volunteer tap while signed sheets stay strictly receipt-gated.
   - **Cost of fixing:** One explicit exception in Rule 3 and one disputed-delivery Exception item.
   - **Risk of not fixing:** Half of delivered blank sheets look undelivered in the app because volunteers rarely tap "I got them".

5. **Should a read-only Field Director role be allowed to see volunteer phone numbers and emails (`M68`), or should every Viewer stay redacted to short names (`R51`)?**
   - **Recommendation:** Keep the default Viewer role redacted to short names only (for candidates and casual readers) and add one per-member toggle ("Can see contact details") beside the existing private-events toggle for a Field Director.
   - **Benefit of fixing:** Gives the field director their one-page operational view with a contact list without exposing volunteer phones to every viewer.
   - **Cost of fixing:** One boolean permission on Team member.
   - **Risk of not fixing:** Either the field director gets full Organizer edit rights just to see phone numbers, or they ask for exported spreadsheets again.

6. **Should volunteers see single-date priority stars (`★`) as well as standing priority places (`◆`) in the future app (`M35`, `M36`, `R19`)?**
   - **Recommendation:** Show one unified "Priority shift" badge to both staff and volunteers for any Opening marked priority (whether inherited from its Place or starred for that date).
   - **Benefit of fixing:** Eliminates a confusing split where a shift the field director urgently starred for this Saturday looks ordinary to volunteers browsing the calendar.
   - **Cost of fixing:** Zero, and it simplifies priority logic from two systems to one.
   - **Risk of not fixing:** Staff have to recruit single-date priority shifts only by phone even while volunteers browse the self-scheduler.

7. **Which of the seven `Drop?` items in Part E (`M39`, `M53`, `R20`, `R21`, `R35`, `R36`, `R47`) should be dropped permanently from the lean app?**
   - **Recommendation:** Drop all seven from version 1 of the lean app (keeping only a plain packing note on Hand-off for `M53`).
   - **Benefit of fixing:** Cuts unused dispatch, reconciliation, and legacy-priority code before building the fresh app.
   - **Cost of fixing:** Zero now. Any dropped feature (such as an open runner pool) can return as a clean add-on if a future campaign actually needs it.
   - **Risk of not fixing:** Carrying forward seven features the current campaign already turned off or stopped using.

---

## Seen in passing

New code bugs found while auditing rules for this ledger (not repeating any bug already logged in `docs/primitives/interface-inventory.md`, `docs/primitives/primitive-evidence.md`, `docs/primitives/object-map.md`, or `docs/primitives/step-panel-map.md`):

1. **`src/lib/server/app/book.ts` lines 964 to 982 (`movePerson`):** Creates `const batch = newBatch()` on line 964 and passes `batch` to `flagForBooking` (line 965) and `updateTracked` (line 966), but omits `batch` on `insertTracked` (line 972) and returns `insertTracked`'s change ID (line 982). Pressing Undo after moving a volunteer therefore deletes only the new booking, leaving the old booking marked `moved` and any delivery run flagged `moved:<date>`.
2. **`src/lib/server/app/needs.ts` lines 119 to 149 versus `src/lib/server/app/outbox.ts` line 289 (`collectNeeds` and `oneMessage`):** `collectNeeds` generates `report-missing:<booking>` items for shifts up to 14 days old without checking `beforeReportsFrom(s.date, today)` (`REPORTS_FROM = '2026-12-11'`), while its primary button (`Write the ask`, line 143) calls `oneMessage`, which enforces `beforeReportsFrom` at line 289 and returns `null`.
3. **`src/lib/server/app/homeNumbers.ts` line 622 versus `src/lib/schedule/handoffs.ts` lines 49 to 52 (`blankSheets`):** `blankSheets` filters volunteer handoffs with `h.person_key === r.person_key && h.runner_key !== r.person_key` instead of calling `ownRows`, which excludes `"Own shift, from stock"` rows (where `runner_key === person_key`) when checking whether a runner still holds blank sheets after a zero-signature or no-show shift.
