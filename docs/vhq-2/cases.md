# Plain cases for VHQ 2.0

## 1. How to read this

This page states every behaviour VHQ 2.0 must support, distilled from the previous Volunteer HQ app's tests, rules, and decision record.
Written 2026-12-13 for builders who will work in a new repository and never see the old code.
Each row is one plain behaviour using the terms of the VHQ 2.0 model, with no file paths, code names, or legacy-tool references outside section 9.
Cases are numbered once in page order as Case 1, Case 2, and so on, and never renumbered. The Same as column points to matching cases in the nuance ledger.

## 2. Cases by step of the workflow

### Sign up and screen

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 1 | When a volunteer signs up with a new email and phone, the app creates a Person marked new and records when they arrived. | Sign up and screen | Step | Yes | M14 |
| Case 2 | When a volunteer signs up again with an existing email address, the app matches that Person without duplicating and fills only blank fields. | Sign up and screen | Step | Yes | M6 |
| Case 3 | When a returning sign-up matches an archived Person by email, the app restores that Person to active status. | Sign up and screen | Rule | Yes | R5 |
| Case 4 | When a returning sign-up matches an existing Person with a different full name, the app flags the name change for an organizer. | Sign up and screen | Exception | Yes | M6 |
| Case 5 | When a sign-up matches a phone number with no matching email, the app matches an active Person only if the first name matches uniquely. | Sign up and screen | Rule | Yes | M6, M7 |
| Case 6 | When a sign-up shares a phone number under a different or duplicate first name, the app creates a new Person held for organizer review. | Sign up and screen | Exception | Yes | M7 |
| Case 7 | When a sign-up matches only an archived Person by phone with no matching email, the app leaves the archived Person alone and creates a new held Person. | Sign up and screen | Rule | Yes | R5 |
| Case 8 | When a non-onboarded Person submits the onboarding form again, their status changes to re-submitted while an onboarded Person keeps their onboarded status. | Sign up and screen | Step | Yes |  |
| Case 9 | When screening is on, a public sign-up stays held from the public finder until an organizer marks them reviewed, recording who reviewed and when. | Sign up and screen | Switch | Yes | M11 |
| Case 10 | When an organizer adds a Person by hand, imports a list, or sends a scheduling link directly, that Person counts as reviewed immediately. | Sign up and screen | Rule | Yes | M11 |
| Case 11 | When a volunteer is held for review, marking them reviewed is the single primary button on their Person screen. | Sign up and screen | View | Yes |  |
| Case 12 | A volunteer can enter a phone number or email on the public finder to open their Volunteer Scheduling Page without creating a Person or booking a shift. | Sign up and screen | Step | Yes | M66 |
| Case 13 | A newcomer opening the public finder sees a quiet link to the sign-up form right below the main button. | Sign up and screen | View | Yes |  |
| Case 14 | When a volunteer opens the Volunteer Scheduling Page from the public finder for the first time, the page shows a one-time reminder to bookmark it. | Sign up and screen | Content | Yes |  |
| Case 15 | When the public finder finds no active Person, trying again keeps what was typed without putting it in the web address and offers the sign-up link. | Sign up and screen | Step | Yes | M66 |
| Case 16 | When several active people share one phone number on the public finder, the app asks for a first name without listing anyone else on that number. | Sign up and screen | Exception | Yes | M7 |
| Case 17 | When a volunteer submits the public sign-up form, the app saves contact details with or without chosen shifts, discards any drop-off address, and shows a one-hour confirmation of their own new shifts. | Sign up and screen | Step | Yes | R34 |
| Case 18 | When a Person has no onboarding form on file, they can still book shifts while sheet release waits until the form is on file or marked not needed. | Sign up and screen | Switch | Ask | M10, R6 |
| Case 19 | An organizer can save an external onboarding form web address in settings, and the app requires a secure web address while refusing restricted form-results addresses. | Sign up and screen | Rule | Ask |  |
| Case 20 | An organizer can import a list of people from a data file, matching existing people by email, phone and first name, or lone active phone without triggering onboarding prompts. | Sign up and screen | Override | Yes | M3, M6, M7, R58 |
| Case 21 | When a new volunteer has no active Commitments and no logged contact after 3 days, or lacks a required onboarding form, an organizer exception appears at sign-up. | Sign up and screen | Exception | Yes | M10, M14 |

### Book

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 22 | When two people take the last spot on an Opening at the same moment, one gets it and the other is told it is gone, with tentative holds counting against capacity. | Book | Rule | Yes | R10 |
| Case 23 | When a volunteer tries to book an Opening that overlaps a Commitment they already hold, booking is refused and names the clash, while back-to-back shifts touching at end and start are allowed. | Book | Rule | Yes | R10 |
| Case 24 | When an archived Person or someone already booked on an Opening submits a booking for it, the app refuses without duplicating and shows no open spots to archived people. | Book | Rule | Yes | R55 |
| Case 25 | A volunteer can browse open shifts on a two-month calendar where only days with open or held shifts are selectable and each open shift shows plain open-of-total counts and a map link. | Book | View | Yes | M8, M75 |
| Case 26 | A volunteer can filter open shifts by time of day (morning, afternoon, evening), by campaign district (showing only districts with open spots plus any active choice), and by a priority-only checkbox that persists across navigation. | Book | View | Yes | M17, R19 |
| Case 27 | When volunteers browse open shifts, standing priority Places sort first with a priority badge and legend. | Book | View | Yes | M35, R19 |
| Case 28 | When a single Opening carries a staff date priority star without its Place being a standing priority Place, volunteer open-spot lists do not promote or badge it. | Book | Switch | Ask | R19 |
| Case 29 | A volunteer selects one shift at a time in a not-yet-booked tray by default (replacing an earlier pick), or selects multiple shifts when enabled, booking every still-open non-overlapping pick in start order. | Book | Switch | Yes | M23 |
| Case 30 | When a volunteer selects a shift in the booking tray, the continue-booking button takes the screen's single primary button slot until the pick is booked or removed. | Book | Rule | Yes | M77 |
| Case 31 | When tracked materials are on and a volunteer chooses that they already have sheets, the app books and confirms the Commitment immediately without an extra review screen. | Book | Step | Petition | M29 |
| Case 32 | When tracked materials are on and a volunteer chooses that they need sheets, the app asks for a sheet count and pickup or drop-off before a final check screen. | Book | Step | Petition | M29 |
| Case 33 | When a volunteer already holds delivered sheets or an active commitment with sheets in hand (ignoring cancelled shifts and pausing during an open extra-sheets request), new bookings skip the sheets question. | Book | Rule | Petition | M43 |
| Case 34 | When self-printed sheets are turned on, a volunteer can choose to print their own sheets during booking and an organizer can confirm it without logging a blank-sheet hand-off. | Book | Switch | Drop? (causes invalid home-printed sheets) | M39 |
| Case 35 | When a shift starts within 60 minutes on a campaign with tracked materials, online sheet requests and switches to needing sheets are blocked with direct campaign call and text links, while volunteers with sheets can still book. | Book | Switch | Petition | M20 |
| Case 36 | When a volunteer books a shift, the form offers optional yes or no buddy buttons (never pre-selected, with no box for another person's name) that update their saved preference. | Book | Field | Yes | M27 |
| Case 37 | When a volunteer books by phone or email lookup without their personal link, an organizer exception flags the booking to verify identity until the shift starts. | Book | Exception | Yes | R8 |
| Case 38 | When a booking finishes, the confirmation screen links straight to the calendar for another shift, offers a Google Calendar link and a downloadable calendar invite file (a file that adds an event with a day-before alarm to Apple or Outlook calendars), and omits inline packing lists. | Book | Step | Yes | R22 |
| Case 39 | An organizer can book or pencil in any Person onto any Opening directly (including backfilling started shifts) and browse open spots in a no-script day or area picker. | Book | Override | Yes | M1, M20 |
| Case 40 | When an organizer records a requested buddy name on a Person, the app matches only an exact unique active full name, alerts organizers on misses, and offers quick-move or quick-book actions on booking without telling volunteers. | Book | Exception | Ask | R3 |
| Case 41 | When a tentative hold waits 24 hours without an answer or comes within 24 hours of shift start, it raises an organizer exception and never expires silently. | Book | Exception | Yes | R16 |
| Case 42 | When a cancellation or organizer move opens a spot within 7 days and at least one spot stays open, an organizer refill exception shows who cancelled, when, and why (hiding names for atomic swaps) with a leave-it-open override. | Book | Exception | Yes | M24, R15, R18 |

### First call and hand-off

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 43 | When an organizer selects call or message for a Person still marked new, the app opens a guided first-call screen with sign-up availability, a script signed with the organizer's display name, and one-tap outcome buttons. | First call and hand-off | View | Yes | R7 |
| Case 44 | When an organizer selects call or message for a returning volunteer, the app opens direct call and message links instead of the first-call script. | First call and hand-off | View | Yes | R7 |
| Case 45 | When a volunteer chooses drop-off for blank sheets, the app shows their formatted address on file, fills blank delivery instructions without overwriting saved ones, and waits for an organizer to confirm the delivery. | First call and hand-off | Step | Petition | M12, M41, M46 |
| Case 46 | When a volunteer chooses to pick up blank sheets themselves, they join the waiting list with no delivery run created, whereas drop-off creates or updates one unassigned delivery run without overwriting an assigned runner. | First call and hand-off | Step | Petition | M42, M44 |
| Case 47 | When a volunteer saves a blank-sheet plan, the app suggests a matching return method without overwriting an existing return choice and never logs a completed Hand-off until physical transfer occurs. | First call and hand-off | Rule | Petition | M38, M49 |
| Case 48 | When a volunteer has already asked for sheets on a Commitment, they cannot cancel that sheet request online and must contact an organizer to adjust or zero it out. | First call and hand-off | Override | Ask | M44 |
| Case 49 | An organizer can answer sheet questions for a volunteer, confirm self-reported own sheets by recording a positive count with undo, or assign a request to a runner, a drop spot, or a team member at the shift. | First call and hand-off | Override | Petition | M38, M44 |
| Case 50 | When an organizer plans a new blank-sheet delivery, the app blocks if count, delivery address, phone or email, or required onboarding form is missing, while missing return plans never block outbound delivery. | First call and hand-off | Rule | Petition | M10, M38, M49, R33 |
| Case 51 | When an organizer logs an already-completed blank-sheet delivery, saving never blocks and instead flags any missing address or contact details in red on the Person's record until fixed. | First call and hand-off | Exception | Petition | R33 |
| Case 52 | When a campaign switches on home-address verification, each non-blank volunteer home address is checked at street or building level inside the campaign area without overwriting saved addresses or flagging temporary lookup outages. | First call and hand-off | Switch | Petition | R9 |
| Case 53 | When a tentative Commitment for an upcoming shift has a scheduled non-zero sheet Hand-off date, the Commitment moves automatically to confirmed with sheets scheduled, while a zero-sheet request never confirms a shift. | First call and hand-off | Switch | Petition | M29, M45 |
| Case 54 | When an organizer plans a delivery or pickup, the planner excludes the volunteer themselves and non-runners, sorts active runners nearest the volunteer's part of town first with blank stock and shortfall, and labels dates against the shift day. | First call and hand-off | View | Petition | M40, M42, M51 |
| Case 55 | An organizer who is also marked as a runner can claim an open delivery or pickup run themselves with an agreed time and place in one undoable step, while non-runner organizers cannot. | First call and hand-off | Override | Petition |  |
| Case 56 | When a runner opens their Volunteer Scheduling Page, a top switch opens their sheet runs calendar showing overdue runs, full addresses, contact buttons, projected blank stock, editable time-and-place notes, count-only completion, and hand-back actions. | First call and hand-off | Switch | Petition | M40, M51, R26 |
| Case 57 | When an organizer reassigns a run to a different runner, the app clears the previous runner's time-and-place note, revokes their access to that run, and updates the volunteer's open sheet plans in one undoable step. | First call and hand-off | Override | Petition |  |
| Case 58 | When a runner hands a run back, the run returns to unassigned naming the assigning organizer, refuses reassigning to that same runner, and raises an organizer exception. | First call and hand-off | Exception | Petition | R26 |
| Case 59 | When an assigned run has no agreed time and place after 2 days, it escalates back to organizers with contact and reassignment actions until set. | First call and hand-off | Exception | Petition | R26 |
| Case 60 | When a courier delivery is scheduled on or after the shift day while the shift is ahead, or misses its delivery day unconfirmed, an organizer exception alerts staff, whereas shift-day pickups or handovers at the shift raise no alarm. | First call and hand-off | Exception | Petition | M47, R25 |
| Case 61 | When a blank-sheet delivery is scheduled for a volunteer, their Volunteer Scheduling Page shows the count, date, and runner first name only (no runner phone) and lets them confirm receipt. | First call and hand-off | Step | Petition | R25 |
| Case 62 | When a scheduled delivery day arrives or passes, a volunteer can report that sheets have not arrived (never earlier), raising a red disputed-delivery exception until cleared by the volunteer or settled by an organizer. | First call and hand-off | Exception | Petition | R25 |
| Case 63 | When a volunteer who has asked for sheets cancels, the planned delivery run is flagged cancelled for an organizer and runner without being deleted. | First call and hand-off | Exception | Petition | M48 |
| Case 64 | When a volunteer cancels a shift after blank sheets were delivered, a sheets-out exception stays open until an organizer schedules a blank-sheet pickup or notes that the volunteer keeps them. | First call and hand-off | Exception | Petition | M48 |
| Case 65 | When an organizer moves or swaps a Commitment to a new date, any live delivery run serving it or dated on or after the new shift day is flagged with the new date. | First call and hand-off | Exception | Petition | M19 |
| Case 66 | When an optional open runner pool is enabled, unassigned runs show only neighborhood and street until atomically claimed and let runners nominate replacements for organizer approval. | First call and hand-off | Switch | Drop? (small teams assign runners directly) | R36 |

### Reminder

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 67 | When the evening before a shift reaches the campaign reminder hour, a day-before reminder goes out for confirmed Commitments only, skipping tentative holds and bookings made inside the late-booking window (24 hours by default). | Reminder | Switch | Yes | M62, R48 |
| Case 68 | When a campaign uses volunteer check-in confirmation instead of sheet-driven confirmation, volunteers can confirm within 48 hours of shift start, and unanswered bookings past 9 pm the night before raise an organizer exception. | Reminder | Switch | Yes | M29, R17 |
| Case 69 | A volunteer can cancel an upcoming shift with an optional reason and undo the cancellation if a spot stays open and non-overlapping, restoring their buddy preference, sheet plan, open extra-sheets request, and sheets-in-hand confirmation. | Reminder | Step | Yes | M24, M29, M43 |
| Case 70 | A volunteer can swap an upcoming shift for another open shift (including one overlapping the old shift) in one atomic step that keeps the old spot until the new one books and triggers no cancellation refill alert. | Reminder | Step | Yes | R15, M28 |

### Shift

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 71 | When a shift has started, any volunteer self-service change on that shift returns to the Volunteer Scheduling Page with a plain notice to book another shift without cancelling anything. | Shift | Rule | Yes | M21 |
| Case 72 | When a volunteer holds delivered sheets for an active shift before it ends, they can request 1 to 500 extra blank sheets for that shift, with same-day unassigned repeats updating in place and same-slot rebooks reattaching the open request. | Shift | Step | Petition | M43 |
| Case 73 | An organizer can toggle an informal plus-one guest marker on a Commitment without taking an Opening spot, even after the shift starts. | Shift | Override | Drop? (guests are not active volunteers) | R20 |

### Report and return

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 74 | When a shift ends on its own day (or 3 hours after start for start-only shifts), the Volunteer Scheduling Page offers the after-shift report oldest first for 14 days unless finished, cancelled, locked, or before the campaign cutoff date. | Report and return | Switch | Yes | M63, R13, R38 |
| Case 75 | When a volunteer opens the after-shift report, it asks attendance (went, worked elsewhere, or could not go), signature count (0 to 10,000, never physical sheet count) and return method when tracked materials are on, place feedback, and a final review screen before saving. | Report and return | Step | Yes | M25, M49, M55, R24 |
| Case 76 | When a volunteer reports they could not go, the app records no-show, skips signature, return, and place questions, clears only a prior report count, and suppresses follow-up messages. | Report and return | Step | Yes | M25 |
| Case 77 | When a volunteer reports working somewhere else than booked, they must choose a listed Place or type an unlisted one, attendance records as went, the booked Place is not rated, and signatures credit the worked Place. | Report and return | Override | Yes | M26 |
| Case 78 | When a volunteer rates a Place, busy and better-at-a-different-time (prepending the suggested time to the note) record worth going back, not worth it records no, and skipping advances without re-asking. | Report and return | Step | Yes | M33 |
| Case 79 | When a volunteer reports signatures, they choose how signed sheets return (pickup linked to that shift and delivery, configured drop spot, team handover, bringing to an organizer, or keeping for a later active shift). | Report and return | Step | Petition | M49, R28, R32, R37 |
| Case 80 | When a volunteer changes the return plan across shifts sharing one sheet stack, the newest answered return method wins and switching away from pickup or to zero signatures flags the open pickup cancelled. | Report and return | Rule | Petition | M49, R37 |
| Case 81 | When a volunteer reports zero signatures or not attending while holding blank sheets, the app asks whether they are keeping them, returning them (opening a blank collection item), or hold none (raising a mismatch exception). | Report and return | Exception | Petition | R27 |
| Case 82 | When a volunteer finishes a report, the thank-you screen lets them suggest a new Place (saved for organizer review) and links to request extra sheets for their next upcoming shift if one exists. | Report and return | Field | Yes | M43, M78 |
| Case 83 | When custody of signed sheets moves to a runner or campaign staff confirm receipt, the volunteer's report locks read-only while a runner's blank-stock return never locks their own shift report. | Report and return | Rule | Petition | M40, M50, R29 |
| Case 84 | When a report saves attendance, it updates only active held Commitments, never overwrites a manual terminal status, and preserves an organizer's came-late mark when the volunteer confirms they went. | Report and return | Rule | Yes |  |
| Case 85 | An organizer can step through unrecorded past shifts oldest first (prefilled from volunteer reports, with showed-up, came-late, or no-show and a shift note) or enter a full report atomically for a volunteer. | Report and return | Override | Yes | M25, R38 |
| Case 86 | When a shift ends with no volunteer report or organizer attendance record (excluding tentative holds), a missing-report line appears in updates at 6 pm the next day and escalates to an organizer exception after 2 days. | Report and return | Switch | Yes | R38 |
| Case 87 | When signed sheets have no return plan, no collector after 1 day, a missing return time, or handover to someone outside the team, an organizer exception stays open until staff name a collector and time. | Report and return | Exception | Petition | M49, M50, R32 |

### Receive and count

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 88 | When a runner marks a signed-sheet pickup done, custody moves to the runner without counting signatures as received until an organizer or drop-spot keeper confirms receipt. | Receive and count | Step | Petition | M50 |
| Case 89 | When staff confirm direct receipt of signed sheets, the sheet stack closes permanently, any open signed pickup run is called off automatically (leaving blank pickups untouched), and repeat confirmation or late runner completion creates no duplicate. | Receive and count | Step | Petition | M50, R29, R31 |
| Case 90 | When staff confirm direct receipt of signed sheets while a runner is assigned to pick them up, the run is called off on the runner's calendar with no automatic cancellation message sent. | Receive and count | Switch | Ask | R31 |
| Case 91 | When a runner delivers signed sheets to a drop spot, only that spot's assigned keeper sees the incoming-sheets exception and confirms receipt, while an unstaffed drop spot raises a nobody-to-take-them exception. | Receive and count | Exception | Petition | M50, R30 |
| Case 92 | When multiple volunteers from one shift hand signed sheets to the same collector or drop spot, the collection list groups them for one receipt while refusing a single combined signature count across people. | Receive and count | View | Petition |  |
| Case 93 | When an organizer records direct receipt on the after-shift screen, it moves all sheets held by that volunteer (partial returns use the hand-off form), edits update without duplicating, and receipts logged elsewhere are never revoked there. | Receive and count | Override | Petition |  |
| Case 94 | When an organizer records counted signatures at receipt, that counted number supersedes the volunteer's estimate in received totals while keeping the original report intact, and collection alone marks the stack collected. | Receive and count | Override | Petition | M54 |
| Case 95 | When an organizer logs receipt of returned blank sheets, the hand-off kind prefills only for a drop-off and stays blank for pickup or handover so the organizer picks explicitly. | Receive and count | Override | Petition |  |
| Case 96 | When a runner's pickup sheet count differs from a volunteer's sheet count, totals use the lower count until an organizer picks which count is right without changing reported signatures. | Receive and count | Exception | Drop? (volunteers no longer report sheets) | R35 |

### Verify

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 97 | When totaling signatures for a sheet stack, verified count overrides counted, which overrides reported, treating zero as a real count distinct from blank and counting each stack once across all its shifts. | Verify | Rule | Petition | M54 |
| Case 98 | A campaign can choose whether its headline and per-place Goal totals show verified signatures only (with a verified-through cutoff date for earlier totals) or include counted signatures. | Verify | Switch | Petition | M54 |
| Case 99 | An organizer can record verification sample counts (signatures checked and valid) to compute a valid rate and project how many unverified signatures will hold up. | Verify | Step | Petition | R39 |

## 3. Cases about the things

### Person

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 100 | An organizer can add a Person by hand (allowing blank email or address), edit details while refusing a blank name, archive them off active lists, set one active follow-up reminder, log attributed notes and contacts, and apply labels. | Person | Override | Yes | M2, M12 |
| Case 101 | A Person stays marked new until they have at least one logged contact, an active booked or confirmed Commitment, or a past worked Commitment measured in the campaign time zone. | Person | Rule | Yes | M14, R7 |
| Case 102 | A Person record holds readiness status, help interests, optional circulator eligibility (including registered non-residents), assigned caller, and a non-prospect flag that keeps staff or out-of-town contacts off call lists. | Person | Field | Yes | M3, M4, M9, M13, M71, R6 |
| Case 103 | A volunteer can save and clear their usual days (Monday through Sunday) and usual times (morning, afternoon, evening) stored in canonical order, with identical re-saves treated as a no-op. | Person | Field | Yes | M16 |
| Case 104 | A Person's buddy preference (wants buddy, no buddy wanted, or blank) lives on their Person record, persists across shifts, and displays to organizers on each shift. | Person | Field | Yes | M12, M27 |
| Case 105 | When an organizer logs that a volunteer cannot help right now, that Person drops to the bottom of fit rankings for 14 days and returns on day 15. | Person | Rule | Yes | R4 |

### Place

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 106 | An organizer can create a regular Place (generating Openings 4 weeks ahead without duplicates) or a one-time event split into time blocks, refusing duplicate active names while permitting reuse of archived names. | Place | Content | Yes | M32, M34 |
| Case 107 | When an organizer edits a Place's recurring schedule or archives it, empty future Openings update or vanish while already-booked Commitments stay intact and report how many were kept. | Place | Exception | Yes | R14 |
| Case 108 | When a Place is turned off for volunteers or marked suggested or done, its open spots hide everywhere while already-booked Commitments stay visible to booked volunteers and organizers. | Place | Content | Yes | M33, R23 |
| Case 109 | A Place can be marked private (hidden from volunteers and unpermitted viewers while booked volunteers still see their own shift) or place-to-be-confirmed (bookable while hiding the street address until the day before). | Place | Field | Yes | M31, R12 |
| Case 110 | A Place stores its part of town and optional campaign district separately and displays the 5 newest volunteer shift reports with busyness, worth-going-back ratings, and notes. | Place | Field | Yes | M17, M33 |
| Case 111 | A campaign can configure up to 5 uniquely named drop spots (up to 120 characters each) paired with signed-in team members as drop-spot keepers, flagging any spot whose keeper leaves. | Place | Content | Petition | R30 |

### Opening

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 112 | An Opening inherits its Place's default spot count (falling back to 2 spots), and an organizer can adjust spots between 1 and 99 without dropping below the booked count. | Opening | Rule | Yes | M22, R14 |
| Case 113 | An Opening with a start time and no end time displays the start time alone, counts as 1 hour (capped at midnight) for overlaps, and opens the after-shift report 3 hours after start. | Opening | Rule | Yes | R13 |
| Case 114 | An Opening can hold a single-date priority star (expiring after its date) that outranks standing priority Places on staff views, with both flags together ranking highest. | Opening | Content | Yes | M35, R19 |
| Case 115 | A legacy four-slot weekly priorities table exists alongside Place and Opening priority flags. | Opening | Content | Drop? (replaced by Place priority flags) | R21 |

### Commitment

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 116 | A Commitment moves through tentative, confirmed with sheets, confirmed with sheets scheduled, went, no-show, rescheduled (preserving history on the prior record), and cancelled, holding at most one sheet plan and one after-shift report. | Commitment | Rule | Yes | M25, M28, M29 |
| Case 117 | When a volunteer switches a confirmed-with-sheets Commitment to needing sheets, it downgrades to tentative unless a hand-off is scheduled, while requesting extra sheets never downgrades a confirmed Commitment. | Commitment | Switch | Petition | M29, M43 |
| Case 118 | When volunteer screens show a Commitment, they use plain status words (never internal terms like tentative) and hide a cancelled copy once that shift is booked again. | Commitment | Content | Petition | M30 |

### Hand-off

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 119 | A Hand-off can be saved before a runner is assigned, tracks stages from furthest completed step backward, and sets its due-back date from scheduled collection, else the day after its last active shift, else delivery plus overdue days. | Hand-off | Switch | Petition | M45, M48, M52, M54 |
| Case 120 | When multiple Commitments share one open sheet stack, later bookings needing sheets join without overwriting its count (adding to an unassigned extra-sheets ask and subtracting cleanly if switched back), while closed stacks are never joined. | Hand-off | Rule | Petition | M43 |
| Case 121 | When checking whether a shift has blank sheets covered, older sheets still out, earlier deliveries, cancelled or replaced runs, and blank return pickups never satisfy a new request, and every signed pickup links explicitly to its shift and delivery. | Hand-off | Rule | Petition | R27, R37 |
| Case 122 | When a volunteer holds one shift needing sheets beside another shift marked already having sheets, the shift needing sheets stays marked waiting until physical delivery turns all upcoming shifts to sheets in hand. | Hand-off | Rule | Petition |  |
| Case 123 | A runner's regional blank stock tracks separately from volunteer custody so stock holders never appear overdue, own-shift draws move sheets to personal custody, blank returns rejoin stock, and negative stock displays as not counted yet. | Hand-off | Rule | Petition | M40, M48 |
| Case 124 | When a volunteer hands blank sheets to another volunteer, the giver's balance drops and the receiver's rises with total sheets out unchanged and zero signatures returned, refusing transfers to self, unknown people, zero, or more than held. | Hand-off | Step | Petition | R32 |
| Case 125 | When an organizer zeroes out an unneeded sheet request, it marks cancelled without touching delivered sheets or other active shifts, and called-off runs stay visible to runners for 7 days past pickup (or from today for deliveries) while blocking completion. | Hand-off | Rule | Petition | M44, R31 |
| Case 126 | When a sheet run belongs to a Person with no shift on record, the run card shows its own scheduled date and never invents a shift reference. | Hand-off | Rule | Petition |  |

### Goal

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 127 | A campaign's Goal holds a signature target (zero meaning no goal set), optional deadline, optional weekly target, and overdue-days threshold, combining shift totals with dated outside signature sources. | Goal | Content | Petition | M52, M57, M58 |
| Case 128 | When crediting signatures to Places, a stack used at one Place credits that Place, a stack shared across Places credits only the campaign headline, and shifts worked elsewhere never credit the booked Place. | Goal | Rule | Petition | M26, M54 |
| Case 129 | When displaying Goal progress, gauges, historical pace charts, next-7-days forecasts, and top-6 Place comparisons compute from dated records (handling zero goals or past deadlines cleanly) and never use words like behind, late, or short. | Goal | View | Petition | M33, M58, M59, R40, R41 |

## 4. Cases about messages

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 130 | An organizer can set each message type (welcome, booking confirmation, day-before reminder, after-shift prompt) to off, manual copy, draft, or auto send, defaulting to off when blank. | Step | Switch | Yes | M61 |
| Case 131 | When a shift message type is off, due items are marked skipped so turning sending on later never floods old shifts, whereas welcome off pauses without skipping, and a missing mode setting halts with a once-daily organizer alert. | Step | Rule | Yes | M61, M63 |
| Case 132 | When an automated message sends on its own, that same message still appears in the manual message queue unless marked handled. | Step | Switch | Ask | M61 |
| Case 133 | When automated messaging starts on an active campaign, a one-time baseline marks currently due messages handled without emailing anyone, and bulk list imports never trigger automatic welcome or booking messages. | Step | Override | Yes | M63 |
| Case 134 | When a Person's onboarding call is marked done, the welcome email sends once if they have an email and scheduling link and are not already welcomed, onboarded, or marked skip, recording no-email when email is blank. | Step | Step | Yes | M11, R6, R44 |
| Case 135 | When a booking is confirmed before shift start, booking confirmation sends once (sharing one send-once mark across with-sheets and sheets-scheduled variants), while an organizer move or cancellation offers a shift-changed notice instead. | Step | Step | Yes | M29, M45, R46 |
| Case 136 | When a booking confirmation is held back by a configuration or delivery error, the day-before reminder for that Commitment waits rather than marking itself booked late. | Step | Rule | Yes | M62 |
| Case 137 | When an onboarding form link is set, an onboarding-form offer waits for 7 days after arrival, a sheets-question offer waits inside 3 days before a shift with no plan, and an after-shift prompt repeats daily through day 5 until resolved. | Step | Switch | Yes | M10, M63, R24, R48 |
| Case 138 | When building shift emails, a sheet hand-off line appears only while sheets stay undelivered with a positive count, day-of contact details appear only in day-before reminders, and after-shift dates include the weekday while confirmations use month and ordinal day. | Step | Content | Yes | M45, M60, M67 |
| Case 139 | When a runner is assigned a run, the runner message names the count or pickup, volunteer first name, date, and runner link, keeping the longer address when meeting place and home address overlap. | Step | Content | Petition | M41 |
| Case 140 | An organizer can edit email templates live with case- and space-insensitive fill-ins (blank first name falling back to there), single-step substitution so inserted braces never expand, empty optional lines dropped, and bracketed draft lines hidden from sent messages. | Step | Content | Yes | M60, R43 |
| Case 141 | When an edited template is blank, holds an unknown or disallowed fill-in, places a multi-line fill-in in a subject, or lacks a required link, the app alerts organizers and falls back safely to built-in wording. | Step | Exception | Yes | R43 |
| Case 142 | When a volunteer lacks an email address, manual messages switch to shorter plain-text wording for texting or copying, while automated sends hold back until a missing email, scheduling link, or ambiguous name is resolved. | Step | Rule | Yes | R43, R44 |
| Case 143 | A campaign uses one verified shared sender address and reply-to group, halting active sends with a once-daily alert if sender or send hour is invalid, skipping only a refused recipient, and pausing cleanly when daily sending quota runs out. | Workspace | Exception | Yes | M64, R48 |
| Case 144 | When running in Local or Sandbox, all outgoing sends, drafts, and alerts are restricted to an explicit allow-list (a list of approved test email addresses), failing closed when empty and rejecting multi-address strings. | Workspace | Rule | Yes | R50 |
| Case 145 | An organizer works through manual messages across four ordered steps sorted by urgency, seeing one at a time or a full list, with skip-for-now, 7-day recoverable dismiss (logging no contact), same-day undo of their own sent mark, and manual resend while due. | Step | Override | Yes | M65, M77, R45 |
| Case 146 | When any link from an email is opened, the page never changes any booking, plan, notice, or report on page load so automated mail scanners cannot trigger actions. | Step | Rule | Yes | R42 |
| Case 147 | An organizer can keep a saved deduplicated recipient list for weekly leadership schedule emails and open a copy-ready one-line-per-shift text roster of tomorrow's shifts. | Step | View | Yes | M69, R49 |
| Case 148 | When multiple volunteers with email share a shift, a combined blind-carbon-copy (hidden recipient list) reminder omits personal links and individual sheet lines and marks every recipient sent at once. | Step | Switch | Drop? (individual reminders carry personal links) | R47 |
| Case 149 | A separate lost-link email template sends volunteers their scheduling link by email. | Step | Content | Drop? (public campaign finder replaces it) | M66 |

## 5. Cases about the organizer's standing views

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 150 | The organizer schedule opens on tomorrow by default with 1-day, 7-day, and Monday-start 28-day views grouped by Place in start-time order, showing booked, tentative, and open counts with a plain-word legend and per-volunteer sheet tags. | Workspace | View | Yes | M75, R18, R24 |
| Case 151 | The Today board sits above the schedule in three urgency bands (needs you today, ready to fill, worth a call), hiding empty bands and turned-off sections, folding zero counts into one nothing-waiting line, and linking every count to its rows. | Workspace | View | Yes | M70, M72, M77, R56 |
| Case 152 | The updates view remembers each team member's last visit (starting 2 days back on first visit and freezing the window for 1 hour so refreshes keep the list steady), groups exceptions by kind, folds bulk sheet alerts, and summarizes each report in one line. | Workspace | View | Yes | M72, R53 |
| Case 153 | An organizer can set any exception aside until local midnight into a recoverable bottom fold (restoring individually snoozed items inside a folded group when brought back), separate from marking an opened spot leave-it-open until shift start. | Workspace | Override | Yes | R18, R54 |
| Case 154 | The organizer workflow view opens on plain Highlights by default (one sentence per waiting item and one-card-at-a-time triage with skip) or switches to a 7-stop full board (5 stops without tracked materials), saving each member's view choice without saving on hover. | Workspace | View | Yes | M70, M72, M77, R24 |
| Case 155 | When placing volunteers on the workflow view, unreturned past signatures take priority over upcoming shifts, concrete overdue reason counts show per stop, and finished volunteers stay visible at the final stop for 14 days. | Workspace | View | Petition | M52, M72, R38 |
| Case 156 | The sheets board groups active runs, extra-sheets asks, unassigned pickups, cancelled shifts with blank sheets, and missing reports into needs-someone, in-progress, and done-this-week columns filtered by runners who have active cards. | Hand-off | View | Petition | M48, M72, R25, R26 |
| Case 157 | The ranked call list, refill matcher, and per-person fitting-spots list score volunteers by availability, usual days, time of day, area or district (district before quadrant), new status, and priority openings, never truncating priority spots and flagging missing contacts in red. | Person | View | Yes | M1, M3, M15, M16, R4, R19 |
| Case 158 | The 14-day open-spots board lists only offered Places sorted by priority level (both flags, single-date star, standing priority, ordinary) showing how many volunteers fit each spot and a count of spots with nobody free. | Opening | View | Yes | R18, R19, R23 |
| Case 159 | The to-contact-today list ranks unconfirmed tomorrow shifts first, then recent cancellations, due reminders, oldest next steps, and uncontacted new sign-ups, filters by populated group labels, and shows the 12 newest contacts on a Person's screen. | Person | View | Yes | M14, M24, R17 |
| Case 160 | The weekly plan lists priority Places and events with grouped days, times, and spot counts beside unplaced free volunteers and their best matching priority shift. | Opening | View | Yes | M16, M35, R19 |
| Case 161 | The sheets custody and runners views group waiting paper into four operational lists (deliveries due in 7 days turning urgent within 3, signatures to collect, expected drop-offs, blank returns), put one suggested action first per holder, and sort overdue runners to the top in red. | Hand-off | View | Petition | M38, M42, M51, M52 |
| Case 162 | A leadership overview combines the verified signature tally, next-7-days schedule, district and date coverage, and unfilled priority spots on one customizable summary view. | Goal | View | Yes | M68 |
| Case 163 | An organizer can export a full data backup containing people, contact history, shifts, place feedback, worked-elsewhere places, places, priorities, sheet custody (keeping runner stock separate), and change history. | Workspace | Override | Yes | M40, R32, R58 |
| Case 164 | When an organizer previews settings changes, the preview uses the campaign's own live shift, private event, volunteer first name, and signature total without inventing sample rows or leaking contact details. | Workspace | View | Yes | R51 |

## 6. Cases about who may see and do what

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 165 | When a signed-out visitor opens any team screen or submits a team action, the app redirects them to the public sign-in screen. | Workspace | Rule | Yes |  |
| Case 166 | When a team member signs in, the app requires a verified email matched case-insensitively against invited members or operators, clears any prior session on refusal, and redirects alias hosts to one primary host. | Workspace | Rule | Yes |  |
| Case 167 | A team member signs in with a Google account only, with no email sign-in link option. | Workspace | Rule | Ask |  |
| Case 168 | When a team member belongs to more than one campaign, sign-in opens their most recently added campaign with no switcher to move between campaigns. | Workspace | Rule | Ask |  |
| Case 169 | A staff sign-in session lasts 30 days, stores only one-way scrambled tokens (codes that cannot be reversed back to the original key), keeps operator sessions separate, and clears only that browser's sessions on sign-out or new sign-in. | Workspace | Rule | Yes |  |
| Case 170 | When a non-operator opens platform administration or submits its actions, the app responds as not found, and removing an address from the operator list revokes active operator sessions immediately. | Workspace | Rule | Yes |  |
| Case 171 | An organizer can add and remove team members (ending removed members' sessions immediately and updating display names), and the app refuses to remove the sole remaining organizer even under simultaneous requests. | Workspace | Rule | Yes | R52 |
| Case 172 | A viewer sees only read-only schedule and summary views with volunteers named by first name and last initial only (no person links, waiting-message counts, action menus, exports, or edits), seeing private events only when explicitly granted. | Workspace | View | Yes | M31, R51 |
| Case 173 | A viewer can never see volunteer phone numbers or email addresses, even in a leadership role such as a field director. | Workspace | View | Ask | M68, R51 |
| Case 174 | Every campaign's records are strictly isolated so one campaign can never read, modify, undo, or delete another campaign's data or collide on unique keys. | Workspace | Rule | Yes |  |
| Case 175 | A volunteer can view and act only on their own shifts and reports (any link to another person's shift returns not found) and can never set or overwrite organizer-only scheduled dates or counted and verified signature totals. | Workspace | Rule | Yes | M46, M50, M54 |
| Case 176 | When viewing open spots, volunteers never see who holds other spots on any shift. | Workspace | Rule | Yes | R11 |
| Case 177 | When a day-before reminder goes out for a held Commitment, it names other volunteers on that shift by first name only, whereas volunteer pages hide all other volunteer names. | Workspace | Rule | Ask | R11 |
| Case 178 | An organizer can revoke and reissue a volunteer's personal link, immediately turning off old personal and runner links and showing campaign contacts on the turned-off page while unknown links reveal nothing. | Workspace | Override | Yes | M67, R2 |
| Case 179 | When a volunteer enters their phone number or email on the public finder after their old link was revoked, the finder opens their new Volunteer Scheduling Page directly with no rate limit or verification code. | Workspace | Rule | Ask | R2 |
| Case 180 | When someone opens a legacy per-run link after the run is reassigned, finished, or revoked, the link stops working and never creates a new personal link. | Hand-off | Rule | Drop? (personal scheduling link replaces them) |  |
| Case 181 | When a volunteer enters lookup details, sign-up names, delivery instructions (such as gate codes), or buddy names, those values never appear in web addresses and stay in short-lived private browser storage until submitted or cleared. | Workspace | Rule | Yes | R34 |
| Case 182 | When importing people from a comma-separated file, any column mentioning donations, contributions, amounts, or currency defaults to leave out and is dropped completely. | Workspace | Rule | Yes | R1 |
| Case 183 | When a screen accepts a return path after an action, it allows only relative paths on the same site (falling back safely on external links, script links, backslashes, or control characters), and email links encode addresses against header injection. | Workspace | Rule | Yes |  |
| Case 184 | Operational logs, error alerts, and failure summaries record only counts, identifiers, missing setting names, and error kinds, never volunteer personal details, personal links, message bodies, or secrets, and staff references use display names rather than email addresses. | Workspace | Rule | Yes |  |
| Case 185 | Public privacy and terms pages reachable from the sign-in screen name the operator, data processors, 30-day data deletion contact, and governing law, while real volunteer data never enters Local, Sandbox, or tests. | Workspace | Content | Yes |  |
| Case 186 | An organizer can hide optional top-level sections (keeping Schedule and Settings locked on, and pausing tracked materials without erasing saved data), redirecting hidden screens for the whole team and showing plain names instead of links to hidden people. | Workspace | Switch | Yes | R56 |

## 7. Cases about dates, times, names, phone numbers and other input

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 187 | A campaign runs in one configured time zone (falling back safely to coordinated universal time, the global standard clock, if invalid) for today, tomorrow, midnight snoozes, contact dates, shift cutoffs, and daylight-saving shifts, displaying dates in readable ordinal words. | Workspace | Switch | Yes | R48 |
| Case 188 | When reading shift time ranges, the app accepts 12-hour, 24-hour, noon, bare daytime ranges (such as 9 to 5), and start-only times, rejects backwards or impossible times, and formats ranges compactly without duplicate am or pm. | Opening | Rule | Yes | R13 |
| Case 189 | When reading phone numbers, the app strips punctuation and a leading country code of 1 to 10 digits, formats valid numbers in 3-3-4 groups, accepts blank numbers, and flags malformed numbers without hiding the stored value. | Person | Rule | Yes | M15 |
| Case 190 | When matching or shortening names, the app trims and collapses spaces, ignores letter case, accents, and titles (such as Dr, Mr, Ms, Mx), reads comma-reversed names as first name after the comma, and shortens restricted names to first name plus last initial. | Person | Rule | Yes | M6, R51 |
| Case 191 | When formatting venue or home addresses, the app strips stray dots and blank segments without leftover commas, places a city quadrant once after the street, labels bare unit numbers with Unit, and treats a missing street as no address. | Place | Rule | Yes |  |
| Case 192 | When reading city quadrants or numbered districts from text, the app normalizes fixed four-quadrant abbreviations without false-matching street names and parses numbered districts 1 through 8. | Place | Field | Ask | M17 |
| Case 193 | When matching usual days and times, full or three-letter weekday names and everyday words match cleanly, morning is before noon, afternoon is noon to 5 pm, evening is 5 pm onward, and blank or unrecognized time words fit any shift. | Person | Rule | Yes | M16 |
| Case 194 | When validating counts and free text, whole-number bounds hold (0 to 10,000 for signatures, 1 to 500 for extra sheets), text limits stay bounded (200 characters for time-and-place, 500 for notes), sheet-count boxes start empty with hint text above, and changed or tampered answers clear dependent fields safely. | Workspace | Rule | Yes |  |
| Case 195 | When importing comma-separated files, quoted commas, doubled quotes, mixed line endings, byte-order marks (invisible file-start markers), blank lines, common yes-or-no words, and out-of-range or unreadable dates are handled cleanly without crashing. | Workspace | Rule | Yes | R58 |
| Case 196 | When generating calendar invite files and external links, calendar files fold lines at 75 bytes without splitting multi-byte characters and escape punctuation properly, while map and web calendar links percent-encode parameters cleanly. | Opening | Rule | Yes | R22 |

## 8. Cases about the interface for everyone

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 197 | Every screen renders on the server and every form, filter, calendar, menu, and booking action works with JavaScript (browser scripting) turned off, preserving typed values and showing inline server validation errors below invalid fields. | Workspace | Rule | Yes | R57 |
| Case 198 | Every screen keeps body text at least 18 pixels tall, controls at least 36 pixels tall, width capped at 1200 pixels, at most one primary button, raised styling on interactive controls versus flat styling on read-only labels, high-contrast borders, underlined heading links, and non-color-only labels. | Workspace | Rule | Yes | M77, R57 |
| Case 199 | Every horizontally scrollable chart or table wrapper is keyboard-focusable and announced to screen readers (software that reads the page aloud) as a distinct named region. | Workspace | Rule | Yes | R57 |
| Case 200 | When a person submits an action form, the pressed button shows a saving label, sibling buttons disable quietly, a top status bar appears after a brief delay (about 120 milliseconds), and repeat presses are safely ignored on browser and server. | Workspace | Rule | Yes | M74, R55 |
| Case 201 | When a person submits a read-only filter form, buttons stay enabled for repeated adjustments, and returning to any submitted page via the browser back button re-enables all buttons and clears saving indicators. | Workspace | Rule | Yes | R55 |
| Case 202 | On phone screens, tapping a calendar day opens a half-screen bottom sheet while keeping the calendar visible above it, moves keyboard focus to close, hides background duplicate trays from screen readers, pins the compact booking tray to the bottom, and preserves scroll position across filter, day, and remove actions. | Workspace | Rule | Yes | M75, R57 |
| Case 203 | When an organizer opens a focused workflow task, it opens in an accessible dialog keeping validation errors and multi-step screens inside (falling back to a full page if inline loading fails), restores the page title on close, and returns keyboard focus to the originating row or confirmation notice. | Workspace | View | Yes | R57 |
| Case 204 | Every save writes an append-only history record reversed all-or-nothing by undo while affected records still match, while bulk imports and settings edits cannot be undone. | Workspace | Rule | Yes | R53 |
| Case 205 | When an organizer undoes a submitted after-shift report, the app removes the report, extra-sheets ask, and open pickup run while leaving recorded attendance and signature count on the Commitment. | Workspace | Rule | Ask | R53 |
| Case 206 | When an organizer saves a workflow action, the confirmation banner states whether the volunteer moved stops (or names another shift holding them), keeps active filters, and on a runner calendar stays on the day after saving a note while returning to the month view after finishing or handing back a run. | Workspace | View | Yes | M70, M77 |
| Case 207 | Every screen uses plain words, accessible verbs (select rather than click, messaged rather than texted), zero em dashes, zero gendered pronouns, calls the volunteer screen the Volunteer Scheduling Page, puts the campaign name before the product name with sign-out in the footer, and puts editable tappable contact links at the foot of every volunteer page. | Workspace | Content | Yes | M67, M76 |
| Case 208 | When computing an optional navigation count badge fails, the page loads cleanly without the badge rather than crashing, and retired web addresses redirect cleanly to the Volunteer Scheduling Page or public finder. | Workspace | Rule | Yes |  |

## 9. What did not cross

The old app had tests that existed only because of the Google Sheets workbook, two-way sync, or internal plumbing with no visible behaviour. Those tests did not become cases.

| Kind | Category | Tests not crossed |
|---|---|---:|
| Two-way sync, outbox, and mode gating | Spreadsheet or sync | 327 |
| Workbook reader, parsers, and cell guards | Spreadsheet or sync | 202 |
| Sheet log sync and stack linking | Spreadsheet or sync | 179 |
| Mirror polling, Drive watcher, and sharing recovery | Spreadsheet or sync | 132 |
| Apps Script triggers, email chips, and audit copy tools | Spreadsheet or sync | 120 |
| Framework and markup internals | Plumbing | 45 |
| Dev tooling, migrations, and lint checks | Plumbing | 43 |
| Query count and caching internals | Plumbing | 24 |
| **Subtotal: Spreadsheet or sync** | | **960** |
| **Subtotal: Plumbing** | | **112** |
| **Total not crossed** | | **1072** |

## 10. Counts

Total cases: **208**.

### Cases by section

| Section | Cases |
|---|---:|
| 2. Cases by step of the workflow | 99 |
| 3. Cases about the things | 30 |
| 4. Cases about messages | 20 |
| 5. Cases about the organizer's standing views | 15 |
| 6. Cases about who may see and do what | 22 |
| 7. Cases about dates, times, names, phone numbers and other input | 10 |
| 8. Cases about the interface for everyone | 12 |
| **Total** | **208** |

### Cases by where it lives

| Where it lives | Cases |
|---|---:|
| Step | 25 |
| Switch | 24 |
| Exception | 23 |
| Override | 18 |
| Field | 8 |
| View | 28 |
| Content | 14 |
| Rule | 68 |
| **Total** | **208** |

### Cases by Carry?

| Carry? | Cases |
|---|---:|
| Yes | 128 |
| Petition | 58 |
| Drop? | 8 |
| Ask | 14 |
| **Total** | **208** |

### Cases by step or thing

| Step or thing | Cases |
|---|---:|
| Workspace | 46 |
| First call and hand-off | 24 |
| Book | 21 |
| Sign up and screen | 21 |
| Step | 18 |
| Report and return | 14 |
| Hand-off | 11 |
| Person | 11 |
| Receive and count | 9 |
| Opening | 8 |
| Place | 8 |
| Goal | 4 |
| Reminder | 4 |
| Commitment | 3 |
| Shift | 3 |
| Verify | 3 |
| **Total** | **208** |

### Cases compared with the nuance ledger

| Match with nuance ledger | Cases |
|---|---:|
| Points to one or more ledger cases | 181 |
| Not in the nuance ledger (blank Same as) | 27 |
| **Total** | **208** |
