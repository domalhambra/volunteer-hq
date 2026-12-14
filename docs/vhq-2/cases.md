# Plain cases for VHQ 2.0

## 1. How to read this

This page states every behaviour VHQ 2.0 must support, distilled from the previous Volunteer HQ app's tests, rules, and decision record.
Written 2026-12-13 for builders who will work in a new repository and never see the old code.
Each row is one plain behaviour using the terms of the VHQ 2.0 model, with no file paths, code names, or legacy-tool references outside section 9.
Cases are numbered once as Case 1, Case 2, and so on, and never renumbered. Split cases and newly recovered rules start at Case 209 and are placed in the section and subsection where they belong, so case numbers do not run in numerical order within a section. The Same as column points to matching cases in the nuance ledger.

## 2. Cases by step of the workflow

### Sign up and screen

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 1 | When a volunteer signs up through the public sign-up form with a new email and phone, the app creates a Person marked new and records when they arrived. | Sign up and screen | Step | Yes | M14 |
| Case 2 | When a volunteer signs up again with an existing email address, the app matches that Person without duplicating and fills only blank fields. | Sign up and screen | Step | Yes | M6 |
| Case 3 | When a returning sign-up matches an archived Person by email, the app restores that Person to active status. | Sign up and screen | Rule | Yes | R5 |
| Case 4 | When a returning sign-up matches an existing Person with a different full name, the app flags the name change for an organizer. | Sign up and screen | Exception | Yes | M6 |
| Case 5 | When a sign-up matches a phone number with no matching email, the app matches an active Person only if the first name matches uniquely. | Sign up and screen | Rule | Yes | M6, M7 |
| Case 6 | When a sign-up shares a phone number under a different or duplicate first name, the app creates a new Person held for organizer review. | Sign up and screen | Exception | Yes | M7 |
| Case 7 | When a sign-up matches only an archived Person by phone with no matching email, the app leaves the archived Person alone and creates a new held Person. | Sign up and screen | Rule | Yes | R5 |
| Case 8 | When a non-onboarded Person submits the onboarding form again, their status changes to re-submitted while an onboarded Person keeps their onboarded status. | Sign up and screen | Step | Yes |  |
| Case 9 | When screening is on, a public sign-up stays held from the public finder until an organizer marks them reviewed, recording who reviewed and when. | Sign up and screen | Switch | Yes | M11 |
| Case 10 | When an organizer adds a Person by hand, imports a list, or sends a personal link directly, that Person counts as reviewed immediately. | Sign up and screen | Rule | Yes | M11 |
| Case 11 | When a volunteer is held for review, marking them reviewed is the single primary button on their Person screen. | Sign up and screen | View | Yes |  |
| Case 12 | A volunteer can enter a phone number or email on the public finder to open their Volunteer Scheduling Page without creating a Person or booking a shift. | Sign up and screen | Step | Yes | M66 |
| Case 13 | A newcomer opening the public finder sees a quiet link to the sign-up form right below the main button. | Sign up and screen | View | Yes |  |
| Case 14 | When a volunteer opens the Volunteer Scheduling Page from the public finder for the first time, the page shows a one-time reminder to bookmark it. | Sign up and screen | Content | Yes |  |
| Case 15 | When the public finder finds no active Person, trying again keeps what was typed without putting it in the web address. | Sign up and screen | Step | Yes | M66 |
| Case 16 | When several active people share one phone number on the public finder, the app asks for a first name without listing anyone else on that number. | Sign up and screen | Exception | Yes | M7 |
| Case 17 | When a volunteer submits the public sign-up form, the app saves their contact details with or without chosen shifts and discards any submitted drop-off address. | Sign up and screen | Step | Yes | R34 |
| Case 18 | When a Person has no onboarding form on file, they can still book shifts without waiting for organizer clearance. | Sign up and screen | Switch | Ask | M10, R6 |
| Case 19 | An organizer can save or clear an external onboarding form web address in settings, requiring a secure address and refusing restricted form-results addresses. | Sign up and screen | Rule | Ask |  |
| Case 20 | An organizer can import a list of people from a data file, matching existing people by email, phone and first name, or lone active phone without triggering onboarding prompts. | Sign up and screen | Override | Yes | M3, M6, M7, R58 |
| Case 21 | When a new volunteer has no active Commitments and no logged contact after 3 days, an organizer exception appears at sign-up. | Sign up and screen | Exception | Yes | M10, M14 |
| Case 209 | When an organizer adds a Person by hand, the app records when they arrived, whereas bulk list imports leave that arrival time blank. | Sign up and screen | Rule | Yes | M14 |
| Case 210 | Marking an already-reviewed Person reviewed again writes no duplicate history entry and preserves the original reviewer and review time. | Sign up and screen | Rule | Yes | M11 |
| Case 211 | When no external onboarding form web address is configured, the public finder's newcomer link opens the campaign's built-in public sign-up form. | Sign up and screen | Step | Yes |  |
| Case 212 | Settings lists shareable public finder and sign-up form links for organizers to copy. | Sign up and screen | View | Yes |  |
| Case 213 | After submitting the public sign-up form, the confirmation screen lists only that sign-up's own booked shifts for 1 hour (never restarting the hour on later edits) with next steps. | Sign up and screen | Step | Yes | R34 |
| Case 214 | When a Person lacks a required onboarding form on file, sheet release waits until the form is on file or marked not needed. | Sign up and screen | Switch | Ask | M10, R6 |
| Case 215 | When importing a list row with a blank name and a phone number shared by multiple active people, the app creates a new Person instead of guessing a match. | Sign up and screen | Override | Yes | M7, R58 |
| Case 216 | When a volunteer lacks a required onboarding form, an organizer exception appears at sign-up, linking directly to settings when no onboarding form web address is saved. | Sign up and screen | Exception | Yes | M10 |

### Book

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 22 | When two people try to take the last spot on an Opening at the same moment, one gets it and the other is told it is gone, with tentative holds counting against capacity. | Book | Rule | Yes | R10 |
| Case 23 | When a volunteer tries to book an Opening that overlaps an active Commitment they already hold, booking is refused and names the clashing Commitment. | Book | Rule | Yes | R10 |
| Case 24 | When an archived Person or someone already booked on an Opening submits a booking for it, the app refuses without duplicating. | Book | Rule | Yes | R55 |
| Case 25 | A volunteer can browse open shifts on a two-month Sunday-through-Saturday calendar where only days with open or held shifts are selectable. | Book | View | Yes | M8, M75 |
| Case 26 | A volunteer can filter open shifts by time of day (morning before noon, afternoon noon to 4:59 pm, evening 5 pm onward). | Book | View | Yes | M17, R19 |
| Case 27 | When volunteers browse open shifts on a day, standing priority Places sort first with a priority badge and legend, then earliest start time, then Place name alphabetically. | Book | View | Yes | M35, R19 |
| Case 28 | When a single Opening carries a staff date priority star without its Place being a standing priority Place, volunteer open-spot lists do not promote or badge it. | Book | Switch | Ask | R19 |
| Case 29 | By default, a volunteer selects one shift at a time in a not-yet-booked tray, replacing any earlier pick. | Book | Switch | Yes | M23 |
| Case 30 | When a volunteer selects a shift in the booking tray, Continue booking takes the screen's single primary button slot until the pick is booked or removed. | Book | Rule | Yes | M77 |
| Case 31 | When tracked materials are on and a volunteer chooses that they already have sheets, the app books and confirms the Commitment immediately without an extra review screen. | Book | Step | Petition | M29 |
| Case 32 | When tracked materials are on and a volunteer chooses that they need sheets, the app asks for a sheet count and pickup or drop-off before a final check screen. | Book | Step | Petition | M29 |
| Case 33 | When a volunteer already holds delivered sheets or an active commitment with sheets in hand (including self-printed sheets, ignoring cancelled shifts and pausing during an open extra-sheets request), new bookings skip the sheets question. | Book | Rule | Petition | M43 |
| Case 34 | When self-printed sheets are turned on, a volunteer can choose to print their own sheets during booking, while the choice is refused when turned off. | Book | Switch | Drop? (causes invalid home-printed sheets) | M39 |
| Case 35 | When a shift starts within 60 minutes on a campaign with tracked materials (rounding remaining minutes up and treating exact 60 minutes as inside the cutoff), online sheet requests and switches to needing sheets are blocked with direct campaign call and text links. | Book | Switch | Petition | M20 |
| Case 36 | When a volunteer books a shift, the form offers optional yes or no buddy buttons (never pre-selected, with no box for another person's name) that update their saved preference when answered. | Book | Field | Yes | M27 |
| Case 37 | When a volunteer books by phone or email lookup without their personal link, an organizer exception flags the booking to verify identity until the shift starts. | Book | Exception | Yes | R8 |
| Case 38 | When a booking finishes, the confirmation screen links straight back to the open-spots calendar for another shift. | Book | Step | Yes | R22 |
| Case 39 | An organizer can book or pencil in any Person onto any Opening directly, including backfilling started shifts. | Book | Override | Yes | M1, M20 |
| Case 40 | When an organizer records a requested buddy name on a Person, the app matches only an exact unique active full name (refusing the requester themselves, a first name alone, an archived Person, or a shared name). | Book | Exception | Ask | R3 |
| Case 41 | When a tentative hold waits 24 hours without an answer or comes within 24 hours of shift start, it raises an organizer exception and never expires silently. | Book | Exception | Yes | R16 |
| Case 42 | When a cancellation or organizer move opens a spot within 7 days and at least one spot stays open, an organizer refill exception appears with a leave-it-open override. | Book | Exception | Yes | M24, R15, R18 |
| Case 217 | When a volunteer tries to book a shift whose spots are gone, a full shift names its day and Place while a past or closed shift shows a neutral unavailable notice. | Book | Rule | Yes | R10 |
| Case 218 | When checking for overlapping Commitments, back-to-back shifts touching at end and start, as well as rescheduled and cancelled Commitments, are allowed. | Book | Rule | Yes | R10 |
| Case 219 | Archived people see no open spots on volunteer screens. | Book | Rule | Yes | R55 |
| Case 220 | On the volunteer browsing calendar, days with open priority Places show a star marker and Priority in their accessible label. | Book | View | Yes | M35, R57 |
| Case 221 | Each open shift on the volunteer calendar shows plain open-of-total counts, a map link, and an accessible checkbox label naming place, day, time, and open count. | Book | View | Yes | M8, R57 |
| Case 222 | A volunteer can filter open shifts by campaign district (1 through 8 in order, showing only districts with open spots plus any active selection), with spots lacking a district shown only under all districts. | Book | View | Yes | M17 |
| Case 223 | A volunteer can toggle a priority-only filter above the day list that swaps the priority legend, combines with time and district filters, persists across navigation, ignores unknown filter values, and omits default filters from the web address. | Book | View | Yes | R19 |
| Case 224 | When multi-pick booking is enabled, a volunteer can select multiple shifts in the booking tray and the app books every still-open non-overlapping pick in start order, keeping newly booked Commitments saved if a sheet plan fails validation. | Book | Switch | Yes | M23 |
| Case 225 | When multiple volunteer actions are due on the Volunteer Scheduling Page, the single primary button goes in order: 1) Continue booking a picked shift, 2) a due after-shift report, 3) a due sheet delivery confirmation, and 4) open spots, while the runner sheet runs view has no primary button. | Book | Rule | Yes | M77 |
| Case 226 | When a shift starts within 60 minutes on a campaign with tracked materials, volunteers who already hold sheets can still book online. | Book | Switch | Petition | M20 |
| Case 227 | When a volunteer leaves the buddy question unanswered during booking, the Commitment saves no buddy answer and the Person's saved buddy preference remains unchanged. | Book | Field | Yes | M27 |
| Case 228 | The post-booking confirmation screen omits inline packing lists. | Book | Content | Yes | R22 |
| Case 229 | When a booking finishes, the confirmation screen offers a Google Calendar link for each newly booked shift in date order. | Book | Step | Yes | R22 |
| Case 230 | When a booking finishes, the confirmation screen offers a downloadable Apple or Outlook calendar invite file with a day-before alarm (never downloading without a new booking) and promotes Book your next shift to the primary button once downloaded. | Book | Step | Yes | R22 |
| Case 231 | Opening the volunteer's downloadable calendar feed serves all upcoming active bookings in coordinated universal time when no Commitment is named, reuses one steady event identifier per Commitment, and returns not found for cancelled or another Person's bookings. | Book | Step | Yes | R22 |
| Case 232 | When organizers browse open spots in the staff spot picker, date-window choices cover today plus 2 days (default), 1 week (today plus 6 days), or 2 weeks (today plus 13 days). | Book | View | Yes | M1 |
| Case 233 | On the organizer spot picker, the campaign district filter lists active districts in numeric order (placing unassigned Places under All only) and hides the filter when only one district has open spots. | Book | View | Yes | M1, M17 |
| Case 234 | When a requested buddy name on a Person has no exact unique active match, an organizer exception alerts staff. | Book | Exception | Ask | R3 |
| Case 235 | When a matched buddy books or holds a shift, the app offers organizers quick-move or quick-book actions without telling volunteers. | Book | Override | Ask | R3 |
| Case 236 | On the refill screen, the opening sentence names who cancelled, when, and why, omitting blank reasons and one-step shift swaps while falling back to an earlier real cancellation if one exists on the same Opening. | Book | View | Yes | M24, R15 |

### First call and hand-off

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 43 | When an organizer selects call or message for a Person still marked new, the app opens a guided first-call screen showing sign-up availability and a script signed with the organizer's display name. | First call and hand-off | View | Yes | R7 |
| Case 44 | When an organizer selects call or message for a returning volunteer, the app opens direct call and message links instead of the first-call script. | First call and hand-off | View | Yes | R7 |
| Case 45 | When a volunteer chooses drop-off for blank sheets, the app shows their formatted address on file (using the plan address when filled, else their home address) and waits for an organizer to confirm the delivery. | First call and hand-off | Step | Petition | M12, M41, M46 |
| Case 46 | When a volunteer chooses to pick up blank sheets themselves, they join the waiting list with no delivery run created. | First call and hand-off | Step | Petition | M42, M44 |
| Case 47 | When a volunteer saves a blank-sheet plan, the app fills a matching default return method without overwriting an existing return choice. | First call and hand-off | Rule | Petition | M38, M49 |
| Case 48 | When a volunteer has already asked for sheets on a Commitment, they cannot cancel that sheet request online and must contact an organizer to adjust or zero it out. | First call and hand-off | Override | Ask | M44 |
| Case 49 | An organizer can save or update a blank-sheet plan and return plan on behalf of a volunteer. | First call and hand-off | Override | Petition | M38, M44 |
| Case 50 | When an organizer plans a new blank-sheet delivery, the app blocks in fixed order on missing sheet count, missing delivery address, missing phone or email, or missing required onboarding form (never blocking pickups or missing return plans). | First call and hand-off | Rule | Petition | M10, M38, M49, R33 |
| Case 51 | When an organizer logs an already-completed blank-sheet delivery, saving never blocks and instead flags any missing address or contact details in red on the Person's record until fixed. | First call and hand-off | Exception | Petition | R33 |
| Case 52 | When a campaign switches on home-address verification, each non-blank volunteer home address is checked at street or building level inside the campaign area using only the first lookup result without overwriting saved addresses. | First call and hand-off | Switch | Petition | R9 |
| Case 53 | When a tentative Commitment for an upcoming shift has a scheduled non-zero sheet Hand-off date, the Commitment moves automatically to confirmed with sheets scheduled, while a zero-sheet request never confirms a shift. | First call and hand-off | Switch | Petition | M29, M45 |
| Case 54 | When an organizer plans a delivery or pickup, the planner excludes the volunteer themselves, non-runners, and duplicate viewer entries, sorting active runners nearest the volunteer's part of town first and pre-selecting the nearest runner. | First call and hand-off | View | Petition | M40, M42, M51 |
| Case 55 | An organizer who is also marked as a runner can claim an open delivery or pickup run (or take over an assigned or stalled run) with an agreed time and place in one step that can be undone, while non-runner organizers cannot. | First call and hand-off | Override | Petition |  |
| Case 56 | When a runner opens their Volunteer Scheduling Page, a top switch opens their sheet runs calendar showing assigned and open-pool counts while non-runners never see the switch or other people's addresses. | First call and hand-off | Switch | Petition | M40, M51, R26 |
| Case 57 | When an organizer reassigns a run to a different runner, the app clears the previous runner's time-and-place note and revokes their access to that run in one step that can be undone. | First call and hand-off | Override | Petition |  |
| Case 58 | When a runner hands a run back, the run returns to unassigned naming the assigning organizer and raises an organizer exception. | First call and hand-off | Exception | Petition | R26 |
| Case 59 | When an assigned run has no agreed time and place after 2 days, it escalates back to organizers with contact and reassignment actions until set. | First call and hand-off | Exception | Petition | R26 |
| Case 60 | When a runner delivery is scheduled on or after the shift day while the shift is still ahead, or misses its scheduled delivery day unconfirmed, an organizer exception alerts staff. | First call and hand-off | Exception | Petition | M47, R25 |
| Case 61 | When a blank-sheet delivery is scheduled for a volunteer, their Volunteer Scheduling Page lets them confirm receipt. | First call and hand-off | Step | Petition | R25 |
| Case 62 | When a scheduled delivery day arrives or passes, a volunteer can report that sheets have not arrived (never earlier), raising a red disputed-delivery exception until cleared by the volunteer or settled by an organizer. | First call and hand-off | Exception | Petition | R25 |
| Case 63 | When a volunteer who has asked for sheets cancels, any planned delivery run is flagged cancelled for an organizer and runner without being deleted. | First call and hand-off | Exception | Petition | M48 |
| Case 64 | When a volunteer cancels a shift after blank sheets were delivered, a sheets-out exception stays open until an organizer schedules a blank-sheet pickup or notes that the volunteer keeps them. | First call and hand-off | Exception | Petition | M48 |
| Case 65 | When an organizer moves or swaps a Commitment to a new date, any live delivery run serving it or dated on or after the new shift day is flagged with the new date. | First call and hand-off | Exception | Petition | M19 |
| Case 66 | When an optional open runner pool is enabled, unassigned offered runs and past-day deliveries that lost their runner show only the street without unit numbers and part of town. | First call and hand-off | Switch | Drop? (small teams assign runners directly) | R36 |
| Case 237 | On the guided first-call screen, one-tap outcome buttons log the contact (taking Said yes straight to booking and I texted back to the Person screen) alongside copyable text wording. | First call and hand-off | Step | Yes | R7 |
| Case 238 | When an organizer opens the first-call screen for a Person who is no longer marked new, the app redirects to that Person's screen. | First call and hand-off | Rule | Yes | R7 |
| Case 239 | When a volunteer chooses drop-off for blank sheets, saving fills blank delivery instructions without overwriting saved ones. | First call and hand-off | Step | Petition | M12, M46 |
| Case 240 | When a matched volunteer saves a drop-off plan choosing to give their address later, the plan saves with a blank delivery address and displays an urgent missing-address tag. | First call and hand-off | Step | Petition | M46 |
| Case 241 | When a volunteer chooses drop-off for blank sheets, the app creates or updates one unassigned delivery run without overwriting a run that already has a runner. | First call and hand-off | Step | Petition | M44 |
| Case 242 | When an organizer changes a sheet plan from drop-off to already having sheets, any unassigned delivery run and waiting request are removed unless another active shift still needs drop-off. | First call and hand-off | Override | Petition | M44 |
| Case 243 | Saving a blank-sheet plan never logs a completed Hand-off before physical transfer occurs. | First call and hand-off | Rule | Petition | M38 |
| Case 244 | An organizer can confirm self-reported own sheets by recording a positive whole-number count, logging one delivered-sheets Hand-off with undo. | First call and hand-off | Override | Petition | M38 |
| Case 245 | An organizer can assign a sheet request to a drop spot or team member at the shift (refusing blank assignments), putting sheets in hand only once that shift starts and that team member attends. | First call and hand-off | Override | Petition | M38 |
| Case 246 | Each runner choice in the delivery planner shows their blank sheets in hand, how many more sheets they would need if short, and their run count this week, alongside a four-quadrant town map. | First call and hand-off | View | Petition | M40 |
| Case 247 | When picking a delivery date in the planner, each candidate date is labeled relative to the volunteer's next shift and notes whether it matches or falls after the day the volunteer asked for. | First call and hand-off | View | Petition | M42 |
| Case 248 | Opening the runner confirmation view for a Hand-off that has no assigned runner redirects back to the sheets custody view. | First call and hand-off | View | Petition |  |
| Case 249 | When an organizer's email matches a Person record (ignoring case and outer spaces), runs assigned to that Person appear on their personal scheduling link and hand-backs display their first name. | First call and hand-off | Rule | Petition | M51 |
| Case 250 | On the runner sheet runs view, overdue runs appear above the calendar and each run shows the volunteer's full address and call and message links. | First call and hand-off | View | Petition | M40, R26 |
| Case 251 | When a runner's blank stock is lower than an assigned delivery run's needed count, the run card names the exact shortfall to collect from the named drop-spot keeper (or Petition Keeper). | First call and hand-off | View | Petition | M40 |
| Case 252 | On the runner sheet runs view, projected blank stock updates after each delivery in order, clamping shortfalls at zero and showing unlogged stock without a number. | First call and hand-off | View | Petition | M40 |
| Case 253 | An assigned runner or an organizer can save non-blank time-and-place notes on a run (notifying the organizer, marking the runner aware, and recording who and when with undo), while others are refused. | First call and hand-off | Field | Petition | M51, R26 |
| Case 254 | A runner can acknowledge an assigned run and enter their current blank and signed sheet counts on their sheet runs calendar, adjusting stock and signed totals in one step with undo without changing their personal volunteer ledger. | First call and hand-off | Override | Petition | M40 |
| Case 255 | Only the runner assigned to a run can mark that run completed by count only (subtracting deliveries from blank stock and updating custody on pickups). | First call and hand-off | Rule | Petition | M51 |
| Case 256 | On a runner's calendar, days with overdue assigned runs stay selectable until completed while past dates with only unassigned pool runs are marked past and unselectable (never showing Place priority flags). | First call and hand-off | View | Petition | M51, R26 |
| Case 257 | When a runner cannot complete an assigned run, they can hand it back to the assigning organizer from their sheet runs view. | First call and hand-off | Exception | Petition | R26 |
| Case 258 | When an organizer reassigns a run to a different runner, the volunteer's open sheet plans update to the new runner in the same step. | First call and hand-off | Override | Petition |  |
| Case 259 | When a runner hands a run back, the app refuses reassigning that run to the same runner. | First call and hand-off | Rule | Petition | R26 |
| Case 260 | When a volunteer pickup or a team handover at the shift is scheduled on the shift day itself, no alert is raised, whereas scheduling it after the shift day while the shift is still ahead raises an organizer exception. | First call and hand-off | Exception | Petition | M47, R25 |
| Case 261 | Once a runner is assigned to deliver sheets, the volunteer's shift card hides the runner's name and delivery date (reading only that drop-off is scheduled) until receipt is confirmed. | First call and hand-off | Content | Petition | M30, R25 |
| Case 262 | When a volunteer cancels a shift whose blank-sheet drop-off has no assigned run yet, the waiting item turns into one cancelled-shift waiting exception rather than showing two separate alerts. | First call and hand-off | Exception | Petition | M48 |
| Case 263 | When an organizer marks that a volunteer who cancelled a shift will keep their blank sheets, the app records a note on the Person and refuses repeat resolution or resolution after the cancelled shift's date has passed. | First call and hand-off | Exception | Petition | M48 |
| Case 264 | When the open runner pool is enabled, an eligible runner can claim an offered unassigned run first-come with undo, while non-runners and second claimants are refused. | First call and hand-off | Rule | Drop? (small teams assign runners directly) | R36 |
| Case 265 | When the open runner pool is enabled, a runner can nominate another runner or write-in contact for an open run, surfacing a dated suggestion at the top of its exception group with actions to assign, call, add the write-in Person, or dismiss. | First call and hand-off | Exception | Drop? (small teams assign runners directly) | R36 |

### Reminder

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 67 | When the evening before a shift reaches the campaign reminder hour (5 pm by default), an automated day-before reminder goes out for confirmed Commitments only, skipping tentative holds and bookings made inside the late-booking window (24 hours by default). | Reminder | Switch | Yes | M62, R48 |
| Case 68 | When a campaign uses volunteer check-in confirmation instead of sheet-driven confirmation, volunteers can confirm within 48 hours of shift start. | Reminder | Switch | Yes | M29, R17 |
| Case 69 | A volunteer can cancel an upcoming shift with an optional reason. | Reminder | Step | Yes | M24, M29, M43 |
| Case 70 | A volunteer can swap an upcoming shift for another open shift (including one overlapping the old shift) in one combined step that keeps the old spot until the new one books and triggers no cancellation refill alert. | Reminder | Step | Yes | R15, M28 |
| Case 266 | When a booking confirmation is sent or drafted during the evening reminder window for a shift more than 24 hours away, the day-before reminder is marked covered instead of sending two messages (unless confirmation is off, fails, or has no send time). | Reminder | Rule | Yes | M62 |
| Case 267 | Manual day-before reminder offers begin at 5 pm two days before a shift for both tentative and confirmed commitments (showing Confirmed or Not confirmed yet), skipping pencilled holds and commitments first seen at or after 5 pm two days before. | Reminder | Rule | Yes | M62 |
| Case 268 | When a campaign uses volunteer check-in confirmation, unanswered bookings past 9 pm the night before raise an organizer exception. | Reminder | Exception | Yes | R17 |
| Case 269 | Marking a day-before reminder sent never confirms an unconfirmed tomorrow Commitment or removes that Person from tomorrow's check-in list. | Reminder | Rule | Yes | R17 |
| Case 270 | On tomorrow's check-in rows, an unconfirmed Commitment offers both confirm and cancel buttons while an already-confirmed Commitment offers only cancel, with separate controls for each shift. | Reminder | View | Yes | R17 |
| Case 271 | A volunteer can undo a shift cancellation if a spot stays open and non-overlapping, restoring their buddy preference, sheet plan, open extra-sheets request, and sheets-in-hand confirmation (while scheduled-sheets bookings revert to tentative). | Reminder | Step | Yes | M24, M29, M43 |
| Case 272 | When a volunteer attempts to swap a Commitment whose shift has already started for a new Opening, the swap is refused so the old Commitment remains active while any open pick still books, and invalid swap parameters in the web address are ignored. | Reminder | Rule | Yes | M28 |

### Shift

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 71 | When a shift has started, any volunteer self-service change on that shift returns to the Volunteer Scheduling Page with a plain notice to book another shift without cancelling anything. | Shift | Rule | Yes | M21 |
| Case 72 | When a volunteer holds delivered sheets for an active shift before it ends, they can request 1 to 500 extra blank sheets for that shift. | Shift | Step | Petition | M43 |
| Case 73 | An organizer can toggle an informal plus-one guest marker on a Commitment without taking an Opening spot, even after the shift starts. | Shift | Override | Drop? (guests are not active volunteers) | R20 |
| Case 273 | When a volunteer submits a second extra-sheets request the same day, an unassigned request updates in place, whereas a request with a giver assigned or already delivered stays untouched and opens a separate request. | Shift | Rule | Petition | M43 |
| Case 274 | Open extra-sheets asks list newest first. | Shift | View | Petition | M43 |
| Case 275 | On the extra-sheets request screen, the app shows the volunteer's formatted home address on file (or prompts for one) and displays a tight-timing warning when the shift is today. | Shift | Step | Petition | M43 |
| Case 276 | When a volunteer requests extra blank sheets by drop-off, the app opens an unassigned delivery run dated for the chosen shift's day, removing it if switched to pickup the same day. | Shift | Step | Petition | M43 |
| Case 277 | When a volunteer cancels a Commitment with an open extra-sheets request, the open request moves to an exact same-date, same-time, same-Place rebook (or undo, or next active shift when organizing, refusing at-the-shift when none remain), while a different slot leaves it unmoved. | Shift | Rule | Petition | M43 |

### Report and return

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 74 | A volunteer cannot submit an after-shift report before the shift ends (or 3 hours after start for start-only shifts), while an organizer can enter one early. | Report and return | Switch | Yes | M63, R13, R38 |
| Case 75 | When a volunteer opens the after-shift report, they choose attendance (went, worked somewhere else, or could not go) before entering any signature count or return method. | Report and return | Step | Yes | M25, M49, M55, R24 |
| Case 76 | When a volunteer reports they could not go, the app records no-show and skips signature, return, and place questions. | Report and return | Step | Yes | M25 |
| Case 77 | When a volunteer reports working somewhere else than booked, they can choose a listed Place, type an unlisted place note, or both together (refusing only when both are blank), recording attendance as went without rating the booked Place. | Report and return | Override | Yes | M26 |
| Case 78 | When a volunteer rates a Place, busy and better-at-a-different-time (prepending the suggested time to the note) record worth going back, while not worth it records no. | Report and return | Step | Yes | M33 |
| Case 79 | When a volunteer chooses pickup for signed sheets, the step-by-step report requires an address (while the single-submit report allows blank for organizer follow-up) and opens one pickup run linked to the shift and prior delivery. | Report and return | Step | Petition | M49, R28, R32, R37 |
| Case 80 | When a volunteer changes the return plan across shifts sharing one sheet stack, the newest answered return method wins and switching away from pickup or to zero signatures flags the open pickup cancelled. | Report and return | Rule | Petition | M49, R37 |
| Case 81 | When a volunteer reports zero signatures or not attending while holding blank sheets, the app asks whether they are keeping them, returning them (opening a blank collection item), or hold none (raising a mismatch exception). | Report and return | Exception | Petition | R27 |
| Case 82 | When a volunteer finishes a report, the thank-you screen lets them suggest a new Place saved for organizer review. | Report and return | Field | Yes | M43, M78 |
| Case 83 | When custody of signed sheets moves to a runner or campaign staff confirm receipt, the volunteer's report locks read-only. | Report and return | Rule | Petition | M40, M50, R29 |
| Case 84 | When a report saves attendance, it updates only active held Commitments and never overwrites a manual terminal status. | Report and return | Rule | Yes |  |
| Case 85 | An organizer can enter a full after-shift report all at once for a volunteer, prefilled from volunteer reports with showed-up, came-late, or no-show and a shift note. | Report and return | Override | Yes | M25, R38 |
| Case 86 | When a shift ends with no volunteer report or organizer attendance record (excluding tentative holds), a missing-report line appears in updates at 6 pm the next day. | Report and return | Switch | Yes | R38 |
| Case 87 | When signed sheets have no return plan, no collector after 1 day, a missing return time, or handover to someone outside the team, an organizer exception stays open until resolved. | Report and return | Exception | Petition | M49, M50, R32 |
| Case 278 | The Volunteer Scheduling Page offers due after-shift reports oldest first for 14 days excluding finished, cancelled, custody-locked, or pre-cutoff shifts, while already-sent direct links for pre-cutoff shifts still accept submitted reports. | Report and return | Switch | Yes | M63, R38 |
| Case 279 | When tracked materials are on and the volunteer attended, the after-shift report asks for a signature count (0 to 10,000, never physical sheet count) and return method, omitting signature reminders when zero. | Report and return | Step | Yes | M25, M49, M55 |
| Case 280 | After answering shift and sheet questions step by step (refusing count or return before attendance), the volunteer answers place feedback and sees a final review screen, writing nothing until the final save. | Report and return | Step | Yes | R24 |
| Case 281 | When a volunteer reports they could not go, the app clears only a prior report count and suppresses follow-up messages. | Report and return | Rule | Yes | M25 |
| Case 282 | When a volunteer skips the Place rating in an after-shift report, the flow advances without re-asking. | Report and return | Step | Yes | M33 |
| Case 283 | When a volunteer chooses drop-off for signed sheets, they must pick one of the campaign's configured drop spots matched ignoring letter case. | Report and return | Step | Petition | M49 |
| Case 284 | When a volunteer chooses team handover for signed sheets, selecting a signed-in team member plans the return at once while typing a name or choosing to bring sheets to an organizer waits for organizer details. | Report and return | Step | Petition | M49, R32 |
| Case 285 | When a volunteer chooses to keep signed sheets for a later shift, they must choose one of their own active Commitments starting strictly after the reported shift (including later the same day), staying on time until that later shift's report becomes overdue. | Report and return | Step | Petition | R28 |
| Case 286 | When multiple shifts share one return Hand-off stack and one shift's report is undone, the other shift's return plan stays intact without being reused by later blank-sheet deliveries. | Report and return | Rule | Petition | M49, R37, R53 |
| Case 287 | When a volunteer finishes an after-shift report and holds a next upcoming shift, the thank-you screen button names that shift and links to the extra-sheets request if sheets were delivered for it (attaching any 1-to-500 end-of-report request to that shift), or directly to that shift on the Volunteer Scheduling Page if not. | Report and return | View | Yes | M43 |
| Case 288 | A runner's blank-stock return never locks their own shift report. | Report and return | Rule | Petition | M40 |
| Case 289 | When an organizer marks came-late on a Commitment, a later volunteer report confirming they went preserves the came-late mark. | Report and return | Rule | Yes |  |
| Case 290 | Marking a volunteer showed-up or came-late does not by itself satisfy the after-shift report; a report counts as received only when submitted, marked finished, marked no-show, or given a signature count (including 0) or staff receipt. | Report and return | Rule | Yes | M25 |
| Case 291 | When an organizer steps through unrecorded past shifts oldest first, the screen shows a Shift N of M counter plus that shift's and day's running signature totals (labeled Today or by weekday), advancing via Save and go to the next until returning to the schedule. | Report and return | View | Yes | R38 |
| Case 292 | The Person screen summarizes the volunteer's most recent after-shift report, and the organizer report entry form prefills any previously saved drop-off time under its drop spot. | Report and return | Override | Yes | M25 |
| Case 293 | When a shift ends with no volunteer report or organizer attendance record (excluding tentative holds), the missing report escalates to an organizer exception after 2 days. | Report and return | Switch | Yes | R38 |
| Case 294 | An organizer can name a team member, eligible runner, or typed collector and collection date or return time, filling any open pickup run and applying across every plan on that sheet stack in one step with undo while keeping each other shift's return method. | Report and return | Override | Petition | M49 |
| Case 295 | A signed-sheet pickup counts as planned only with an assigned runner, scheduled time, and pickup address, while a return drop-off counts as planned only with an assigned drop-spot keeper and scheduled time. | Report and return | Rule | Petition | M50 |
| Case 296 | When a volunteer holds sheets past the overdue days threshold, a scheduled blank-sheet pickup never clears the overdue reminder whereas a signed-sheet pickup does. | Report and return | Exception | Petition | M52, R37 |

### Receive and count

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 88 | When a runner marks a signed-sheet pickup done, custody moves to the runner without counting signatures as received until an organizer or drop-spot keeper confirms receipt. | Receive and count | Step | Petition | M50 |
| Case 89 | When staff confirm direct receipt of signed sheets, the sheet stack closes permanently so future bookings start a new stack. | Receive and count | Step | Petition | M50, R29, R31 |
| Case 90 | When staff confirm direct receipt of signed sheets while a runner is assigned to pick them up, the run is called off on the runner's calendar with no automatic cancellation message sent. | Receive and count | Switch | Ask | R31 |
| Case 91 | When a runner delivers signed sheets to a drop spot, only that spot's assigned keeper sees the incoming-sheets exception and confirms receipt. | Receive and count | Exception | Petition | M50, R30 |
| Case 92 | When multiple volunteers from one shift hand signed sheets to the same collector or drop spot, the collection list groups them for one receipt while refusing a single combined signature count across people. | Receive and count | View | Petition |  |
| Case 93 | When an organizer records direct receipt on the after-shift screen, it moves all sheets held by that volunteer (partial returns use the hand-off form). | Receive and count | Override | Petition |  |
| Case 94 | When an organizer records counted signatures at receipt, that counted number supersedes the volunteer's estimate in received totals while keeping the original report intact. | Receive and count | Override | Petition | M54 |
| Case 95 | When an organizer logs receipt of returned blank sheets, the hand-off kind prefills only for a drop-off and stays blank for pickup or handover so the organizer picks explicitly. | Receive and count | Override | Petition |  |
| Case 96 | When a runner completes a pickup, the form prefills the volunteer's sheet count and records the runner's pickup count. | Receive and count | Exception | Drop? (volunteers no longer report sheets) | R35 |
| Case 297 | When staff confirm direct receipt of signed sheets, any open signed-sheet pickup run for that Commitment is called off automatically while blank-sheet pickups stay untouched. | Receive and count | Step | Petition | R31 |
| Case 298 | When staff repeat a direct receipt confirmation or a runner later attempts to finish a called-off pickup, the app refuses the action and creates no duplicate receipt; closed stacks are never reopened by a later pickup (while receipt undo stays valid). | Receive and count | Rule | Petition | R29 |
| Case 299 | When signed sheets go to an unstaffed drop spot, a nobody-to-take-them exception alerts staff and lets an organizer name a team member or person to receive them. | Receive and count | Exception | Petition | M50, R30 |
| Case 300 | On the after-shift screen, editing a direct receipt updates without duplicating and never revokes receipts logged elsewhere, while switching an after-shift receipt back to still with volunteer reopens the stack and returns signatures to circulator custody. | Receive and count | Override | Petition |  |
| Case 301 | Collection alone marks a sheet stack collected, and when a drop-spot keeper confirms receipt from a runner while the Commitment holds no circulator-held count, the receipt uses the signature count recorded by the runner. | Receive and count | Override | Petition | M50, M54 |
| Case 302 | When a runner's pickup sheet count differs from the volunteer's sheet count, an exception opens and totals use the lower count until an organizer picks the right count or enters another (updating the linked receipt with undo without altering reported signatures). | Receive and count | Exception | Drop? (volunteers no longer report sheets) | R35 |

### Verify

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 97 | When totaling signatures for a sheet stack, verified count overrides counted, which overrides reported, counting each stack once across all its shifts. | Verify | Rule | Petition | M54 |
| Case 98 | A campaign can choose whether its headline and per-place Goal totals show verified signatures only (with a verified-through cutoff date for earlier totals) or include counted signatures. | Verify | Switch | Petition | M54 |
| Case 99 | An organizer can record verification sample counts (signatures checked and valid) to compute a valid rate and project how many unverified signatures will hold up. | Verify | Step | Petition | R39 |
| Case 303 | When totaling signatures, zero counts as a real count distinct from blank, and summing across stacks or shifts that have only blank counts stays blank rather than displaying 0. | Verify | Rule | Petition | M54 |
| Case 304 | When verification sample checks are recorded, headline signatures in hand equals validated valid signatures from checked checks plus remaining unchecked turned-in signatures, keeping estimates on unreturned sheets separate. | Verify | Rule | Petition | R39 |

## 3. Cases about the things

### Person

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 100 | An organizer can add a Person by hand (allowing blank email or address) and edit their details while refusing a blank name. | Person | Override | Yes | M2, M12 |
| Case 101 | A Person stays marked new until they have at least one logged contact, an active booked or confirmed Commitment, or a past worked Commitment measured in the campaign time zone (never cleared by a cancelled ended shift). | Person | Rule | Yes | M14, R7 |
| Case 102 | A Person record holds readiness status and help interests. | Person | Field | Yes | M3, M4, M9, M13, M71, R6 |
| Case 103 | A volunteer can save and clear their usual days (Monday through Sunday) and usual times (morning, afternoon, evening) stored in fixed Monday-through-Sunday order. | Person | Field | Yes | M16 |
| Case 104 | A Person's buddy preference (wants buddy, no buddy wanted, or blank) lives on their Person record and persists across shifts. | Person | Field | Yes | M12, M27 |
| Case 105 | When an organizer logs that a volunteer cannot help right now, that Person drops to the bottom of fit rankings for 14 days and returns on day 15. | Person | Rule | Yes | R4 |
| Case 305 | An organizer can archive a Person off active lists and restore them later. | Person | Override | Yes | M2 |
| Case 306 | An organizer can set one active follow-up reminder on a Person. | Person | Override | Yes | M2 |
| Case 307 | An organizer can log attributed notes and contacts on a Person. | Person | Override | Yes | M2 |
| Case 308 | An organizer can apply and remove group labels on a Person. | Person | Override | Yes | M2 |
| Case 309 | A Person record holds optional circulator eligibility, recording registered non-residents as non-resident cleanly without raising a validation problem. | Person | Field | Yes | M9, R6 |
| Case 310 | A Person record holds an assigned caller and a non-prospect flag that keeps staff or out-of-town contacts off call lists. | Person | Field | Yes | M3, M4, M71 |
| Case 311 | Saving the exact same usual days and usual times again writes no duplicate change or history entry. | Person | Field | Yes | M16 |
| Case 312 | On the organizer schedule, a volunteer's buddy preference displays on each shift, showing wants a buddy until paired and the matched partner name once paired. | Person | View | Yes | M27 |

### Place

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 106 | An organizer can create a regular Place with recurring days and time blocks, generating Openings 4 weeks ahead without duplicating existing slots. | Place | Content | Yes | M32, M34 |
| Case 107 | When an organizer edits a Place's recurring schedule or archives it, empty future Openings update or vanish while already-booked Commitments stay intact and report how many were kept. | Place | Exception | Yes | R14 |
| Case 108 | When a Place is turned off for volunteers or marked suggested or done, its open spots hide everywhere while already-booked Commitments stay visible to booked volunteers and organizers. | Place | Content | Yes | M33, R23 |
| Case 109 | A Place can be marked private so it stays hidden from volunteers and unpermitted viewers while booked volunteers still see their own shift. | Place | Field | Yes | M31, R12 |
| Case 110 | A Place stores its part of town and optional numbered campaign district separately, preserving non-numbered custom area names when no district is picked. | Place | Field | Yes | M17, M33 |
| Case 111 | An organizer can configure up to 5 uniquely named drop spots (up to 120 characters each), pairing each keeper only with a signed-in team member. | Place | Content | Petition | R30 |
| Case 313 | An organizer can create a one-time event split into separate Openings for each configured time block. | Place | Content | Yes | M32, M34 |
| Case 314 | When creating a Place, the app refuses duplicate active Place names while allowing reuse of archived Place names. | Place | Rule | Yes |  |
| Case 315 | On the organizer Places list, tabs filter between all (default), regular places, and one-time events, preserving item counts across search and falling back to all on unknown values. | Place | View | Yes | M32 |
| Case 316 | A Place can be marked place-to-be-confirmed, remaining bookable while hiding the street address until the day before the shift. | Place | Field | Yes | R12 |
| Case 317 | One-time event Places carry no city quadrant or area label on schedule groupings. | Place | Field | Yes |  |
| Case 318 | A Place displays the 5 newest volunteer shift reports with busyness, worth-going-back ratings, and notes. | Place | View | Yes | M33 |
| Case 319 | When a drop spot's assigned keeper leaves the team, the app flags that spot as having nobody assigned to receive sheets. | Place | Content | Petition | R30 |

### Opening

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 112 | An Opening inherits its Place's default spot count, falling back to 2 spots for Places without a default or for one-time events. | Opening | Rule | Yes | M22, R14 |
| Case 113 | An Opening with a start time and no end time displays only its start time. | Opening | Rule | Yes | R13 |
| Case 114 | An Opening can hold a single-date priority star (expiring after its date) that outranks standing priority Places on staff views, with both flags together ranking highest. | Opening | Content | Yes | M35, R19 |
| Case 115 | A legacy four-slot weekly priorities table exists alongside Place and Opening priority flags. | Opening | Content | Drop? (replaced by Place priority flags) | R21 |
| Case 320 | An organizer can adjust an Opening's spot count between 1 and 99 without dropping below the currently booked count. | Opening | Rule | Yes | M22, R14 |
| Case 321 | An Opening with a start time and no end time counts as 1 hour after start (capped at 23:59) when checking shift overlaps and whether the shift has ended. | Opening | Rule | Yes | R13 |
| Case 322 | An Opening with a start time and no end time opens the after-shift report 3 hours after its start time. | Opening | Rule | Yes | R13 |

### Commitment

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 116 | A Commitment moves through tentative, confirmed with sheets, confirmed with sheets scheduled, went, no-show, rescheduled, and cancelled. | Commitment | Rule | Yes | M25, M28, M29 |
| Case 117 | When a volunteer switches a confirmed-with-sheets Commitment to needing sheets, it downgrades to tentative unless a hand-off is scheduled. | Commitment | Switch | Petition | M29, M43 |
| Case 118 | When volunteer or organizer screens show a Commitment, they use plain status words (such as Not confirmed yet and Tentative, never internal terms like pencilled) and hide a cancelled copy once that shift is booked again. | Commitment | Content | Petition | M30 |
| Case 323 | Rescheduling a Commitment preserves history on the prior record, and each Commitment holds at most one sheet plan and one after-shift report. | Commitment | Rule | Yes | M25, M28 |
| Case 324 | Requesting extra blank sheets never downgrades a confirmed Commitment. | Commitment | Switch | Petition | M43 |
| Case 325 | After a volunteer submits an extra-sheets request while holding sheets, the booking confirmation screen hides any earlier drop-off notice so it never shows outdated delivery wording. | Commitment | Content | Petition | M43 |

### Hand-off

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 119 | A Hand-off can be saved before a runner is assigned and tracks stages from the furthest completed step backward. | Hand-off | Switch | Petition | M45, M48, M52, M54 |
| Case 120 | When a volunteer already holds an open sheet stack for an earlier Commitment, a later Commitment needing sheets joins that open stack ahead of any open extra-sheets ask without overwriting its count. | Hand-off | Rule | Petition | M43 |
| Case 121 | When checking whether a shift has blank sheets covered, older sheets still out, earlier deliveries, cancelled or replaced runs, and blank return pickups never satisfy a new request. | Hand-off | Rule | Petition | R27, R37 |
| Case 122 | When a volunteer holds one shift needing sheets beside another shift marked already having sheets, the shift needing sheets stays marked waiting until physical delivery turns all upcoming shifts to sheets in hand (and drop-spot assignments stay not in hand until picked up). | Hand-off | Rule | Petition |  |
| Case 123 | A runner's regional blank stock tracks on a separate ledger from volunteer custody so stock holders never appear overdue. | Hand-off | Rule | Petition | M40, M48 |
| Case 124 | When a volunteer passes blank sheets to another volunteer, the giver's balance drops and the receiver's rises by that count while campaign totals stay unchanged and zero signatures count as turned in. | Hand-off | Step | Petition | R32 |
| Case 125 | When an organizer zeroes out an unneeded sheet request, it marks cancelled without touching already-delivered sheets or any other active Commitment sharing the stack. | Hand-off | Rule | Petition | M44, R31 |
| Case 126 | When a sheet run belongs to a Person with no shift on record, the run card shows its own scheduled date and never invents a shift reference. | Hand-off | Rule | Petition |  |
| Case 326 | A Hand-off sets its due-back date from scheduled collection, else the day after its last active shift (ignoring cancelled, rescheduled, and no-show Commitments), else delivery date plus campaign overdue days (7 days by default), or blank if undelivered. | Hand-off | Rule | Petition | M52 |
| Case 327 | When a volunteer finishes an after-shift report with no-show or zero signatures while holding no delivered blank sheets (ignoring cancelled bookings), any open sheet stack closes automatically. | Hand-off | Rule | Petition |  |
| Case 328 | When a volunteer has an unassigned extra-sheets ask and no normal open request, a Commitment set to need sheets joins that ask and adds its count (replacing its own count on re-saves and subtracting cleanly if switched back, and updating cleanly across cancel and rebook or reverse-cancel switches). | Hand-off | Rule | Petition | M43 |
| Case 329 | Once a Commitment sheet plan has joined an extra-sheets ask, undoing the ask itself is refused until the Commitment sheet plan change is undone first. | Hand-off | Rule | Petition | M43, R53 |
| Case 330 | Closed sheet stacks, already-delivered sheet stacks, and extra-sheets asks with a giver already assigned are never joined or rewritten by a new Commitment sheet answer. | Hand-off | Rule | Petition | M43 |
| Case 331 | Every signed-sheet pickup links explicitly to its shift and delivery. | Hand-off | Rule | Petition | R37 |
| Case 332 | A runner can draw blank sheets from their stock for their own upcoming shift (refusing zero counts or other people's shifts) with undo, moving those sheets to personal custody, while blank returns rejoin stock. | Hand-off | Step | Petition | M40 |
| Case 333 | When unlogged runner stock goes negative after deliveries, it displays as not counted yet rather than a negative count. | Hand-off | Rule | Petition | M40 |
| Case 334 | The manual hand-off form omits runner-only hand-off kinds and ignores them if supplied in the web address. | Hand-off | View | Petition |  |
| Case 335 | When logging a blank-sheet hand-off between volunteers, the app refuses transfers to the giver themselves, to an unknown Person, of zero sheets, or of more sheets than the giver currently holds, and any signatures entered stay on the giver's record without crediting the receiver or campaign receipts. | Hand-off | Rule | Petition | R32 |
| Case 336 | Called-off runs stay visible to runners for 7 days past pickup (or from today for deliveries) while blocking completion. | Hand-off | Rule | Petition | R31 |

### Goal

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 127 | A campaign's Goal holds a signature target (zero meaning no goal set), optional deadline, optional weekly target, and overdue-days threshold. | Goal | Content | Petition | M52, M57, M58 |
| Case 128 | When crediting signatures to Places, a stack used at one Place credits that Place. | Goal | Rule | Petition | M26, M54 |
| Case 129 | When displaying Goal progress, a four-part gauge shows validated, turned-in unchecked, estimated unreturned, and remaining signatures scaled to the goal with an on-pace marker, clamping cleanly past the goal or at zero. | Goal | View | Petition | M33, M58, M59, R40, R41 |
| Case 337 | Goal totals combine shift totals with dated outside signature sources, where a campaign's starting-point signature count adds to the overall total without counting toward any individual week. | Goal | Rule | Petition | M57 |
| Case 338 | A stack shared across multiple Places credits only the campaign headline, and shifts worked elsewhere never credit the booked Place. | Goal | Rule | Petition | M26, M54 |
| Case 339 | Goal progress computes 14-day daily pace, projected completion date, weekly signatures needed (adjusted to the nearest 10), and historical pace charts from dated records (excluding future-dated hand-offs, handling single points, zero goals, and past deadlines cleanly). | Goal | View | Petition | M58, R41 |
| Case 340 | The next-7-days forecast charts daily booked and open-spot estimates against the daily needed line, reporting booked volunteer counts when expected signatures per shift is zero. | Goal | View | Petition | M59 |
| Case 341 | On Goal progress, the single primary button links to the schedule for the first upcoming day whose booked estimate sits below the daily needed pace, and is omitted when no day sits below the line. | Goal | View | Yes | M58 |
| Case 342 | Goal Place comparisons display bars for the top 6 Places (scaled to the widest bar) with an expandable table of all Places. | Goal | View | Yes | M33 |
| Case 343 | Goal summaries, gauges, and pace sentences never use judgmental words like behind, late, or short. | Goal | Content | Yes | R40 |
| Case 344 | When no Goal is set, charts are omitted cleanly and organizers see a prompt to set a goal in settings while viewers see only that no goal is set yet. | Goal | View | Yes | M58, R51 |

## 4. Cases about messages

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 130 | An organizer can set each message type (welcome, booking confirmation, day-before reminder, after-shift prompt) to off, manual copy, draft, or auto send, defaulting to off when blank or unrecognized. | Step | Switch | Yes | M61 |
| Case 131 | When a shift message type is set to off, due items are marked skipped so turning sending on later never floods old shifts. | Step | Rule | Yes | M61, M63 |
| Case 132 | When an automated message sends on its own, that same message still appears in the manual message queue unless marked handled. | Step | Switch | Ask | M61 |
| Case 133 | When automated messaging starts on an active campaign, a one-time baseline marks currently due messages handled without emailing anyone. | Step | Override | Yes | M63 |
| Case 134 | When a Person's onboarding call is marked done and they have both an email and personal link, the welcome email sends once unless already welcomed, onboarded, or marked skip. | Step | Step | Yes | M11, R6, R44 |
| Case 135 | When a booking is confirmed before shift start, booking confirmation sends once, sharing one send-once mark across with-sheets and sheets-scheduled variants. | Step | Step | Yes | M29, M45, R46 |
| Case 136 | When a booking confirmation is held back by a configuration or delivery error, the day-before reminder for that Commitment waits rather than marking itself booked late. | Step | Rule | Yes | M62 |
| Case 137 | When an onboarding form link is set, an onboarding-form offer waits for 7 days after arrival. | Step | Switch | Yes | M10, M63, R24, R48 |
| Case 138 | When building a day-before reminder, a sheet hand-off line appears after the shift block and before partner names only while sheets remain undelivered with a positive count. | Step | Content | Yes | M45, M60, M67 |
| Case 139 | When a runner is assigned a run, the runner message names the count or pickup, volunteer first name, date, and their Volunteer Scheduling Page link, keeping the longer address when meeting place and home address overlap. | Step | Content | Petition | M41 |
| Case 140 | An organizer can edit message templates live with fill-in names matched without regard to letter case or end spaces. | Step | Content | Yes | M60, R43 |
| Case 141 | When validating an edited message template, the app checks in strict order: 1) missing template, 2) blank subject or body, 3) unknown fill-ins or stray braces, 4) disallowed fill-ins for that message kind, 5) multi-line fill-ins in the subject, and 6) missing required link fill-ins. | Step | Exception | Yes | R43 |
| Case 142 | When a volunteer lacks an email address, manual messages switch to shorter plain-text wording for texting or copying. | Step | Rule | Yes | R43, R44 |
| Case 143 | A campaign sends automated messages through one verified shared sender account and optional verified send-from alias. | Workspace | Exception | Yes | M64, R48 |
| Case 144 | When running in Local or Sandbox, all outgoing sends, drafts, and alerts are restricted to an explicit allow-list of approved test email addresses, failing closed when empty and rejecting multi-address strings. | Workspace | Rule | Yes | R50 |
| Case 145 | An organizer works through manual messages across four ordered steps sorted by urgency, viewing one card at a time or expanding the full list. | Step | Override | Yes | M65, M77, R45 |
| Case 146 | When any link from an email is opened, the page never changes any booking, plan, notice, or report on page load so automated mail scanners cannot trigger actions. | Step | Rule | Yes | R42 |
| Case 147 | An organizer can keep a saved deduplicated recipient list for weekly leadership schedule emails. | Step | View | Yes | M69, R49 |
| Case 148 | When multiple volunteers with email share a shift, a combined blind-carbon-copy reminder omits personal links and individual sheet lines, omits anyone receiving a booking confirmation (dropping entirely if fewer than two remain), and marks every recipient sent at once. | Step | Switch | Drop? (individual reminders carry personal links) | R47 |
| Case 149 | A separate lost-link email template sends volunteers their personal link by email. | Step | Content | Drop? (public campaign finder replaces it) | M66 |
| Case 345 | When the scheduled-sheets booking confirmation mode is left blank, it inherits the booking confirmation mode. | Step | Switch | Yes | M61 |
| Case 346 | When the welcome message type is set to off, sending pauses without marking ready volunteers as skipped. | Step | Rule | Yes | M61 |
| Case 347 | When a message type's mode setting is missing, the app halts only that message type with a once-daily organizer alert while letting other message types run. | Step | Exception | Yes | M61 |
| Case 348 | Bulk list imports never trigger automatic welcome or booking messages. | Step | Rule | Yes | M63 |
| Case 349 | Pencilled-in holds leave booking-seen blank until accepted. | Step | Rule | Yes | M63 |
| Case 350 | When a volunteer ready for a welcome message has a personal link but no email address, the app records no-email, whereas lacking both personal link and email waits silently for the personal link. | Step | Rule | Yes | R44 |
| Case 351 | When an organizer moves or cancels a Commitment before shift start, the app offers a shift-changed notice instead of a booking confirmation. | Step | Step | Yes | R46 |
| Case 352 | When an onboarding form link is set, a sheets-question offer waits inside 3 days before a shift with no plan. | Step | Switch | Yes | M63 |
| Case 353 | An automated after-shift prompt becomes due at shift end (or 3 hours after start) on shift day and from the after-shift send time (9 am by default) on days 1 through 5 after the shift, sending once unless already marked went, no-show, or cancelled. | Step | Switch | Yes | R24, R48 |
| Case 354 | A campaign's day-of contact details appear only in day-before reminders right before the friend-invitation line (never in booking confirmations). | Step | Content | Yes | M60, M67 |
| Case 355 | A campaign starts with a built-in 7-line before-shift checklist whose last 3 bracketed placeholder lines remain held out of sent confirmations until edited. | Step | Content | Yes | M60 |
| Case 356 | In after-shift prompts, the shift-when fill-in uses today on the shift day, the weekday within 7 days, and short month and day afterward (with after-shift subjects using month and ordinal day and booking confirmations using month and day or ordinal day). | Step | Content | Yes | M60 |
| Case 357 | When rendering a message template, a blank volunteer first name falls back to the greeting word there. | Step | Content | Yes | M60, R43 |
| Case 358 | When rendering a message template, each fill-in substitutes once so inserted braces in volunteer or Place text never expand again, ignoring object-inherited property names. | Step | Rule | Yes | R43 |
| Case 359 | When an optional fill-in on a template body line has no value, that line is dropped cleanly (collapsing double blank lines, trimming leading or trailing blank lines, and flattening subjects to one line). | Step | Rule | Yes | M60 |
| Case 360 | Any line enclosed in square brackets in a message template or before-shift checklist is hidden from sent messages, email links, and copied text, appearing highlighted with a waiting count only inside the expanded manual card view. | Step | Rule | Yes | R43 |
| Case 361 | When a message template uses a link fill-in whose link value is missing, rendering falls back safely to built-in wording without links. | Step | Rule | Yes | R43 |
| Case 362 | A template failing validation turns red, alerts organizers, and falls back safely to built-in wording, whereas a template with only bracketed draft lines turns amber and stays usable (and day-before reminders may use either link fill-in without requiring either). | Step | Exception | Yes | R43 |
| Case 363 | When a volunteer lacks an email address, a needed personal link, or a unique name match, automated drafts and sends hold back until resolved. | Step | Rule | Yes | R44 |
| Case 364 | Custom edited email templates update outgoing emails while plain-text messaging links always keep the app's built-in wording. | Step | Rule | Yes | R43 |
| Case 365 | On a manual no-email message card, the single primary button becomes texting if a phone number is on file or copying the message if both email and phone are missing. | Step | View | Yes | R44 |
| Case 366 | When the sender account, send-from alias, or a message type's send time is missing or invalid, active sends and drafts for the affected type halt with a once-daily organizer alert while off and late-booking skips still record. | Workspace | Exception | Yes | M64, R48 |
| Case 367 | When mail delivery refuses a recipient address, the app leaves that item unrecorded, alerts organizers without leaking the address, and continues the rest of the send. | Workspace | Exception | Yes | R48 |
| Case 368 | When daily sending quota runs out, automated sending pauses cleanly without marking unsent messages handled. | Workspace | Rule | Yes | R48 |
| Case 369 | On a manual message card, skipping for now moves to the next due message (wrapping from last to first) without saving anything, and an empty step points to the next step with due messages. | Step | Override | Yes | M65, R45 |
| Case 370 | An organizer can dismiss a due manual message for 7 days (recoverable from the not-sending list without logging a contact) and bring it back (writing history while ignoring repeat bring-backs). | Step | Override | Yes | R45 |
| Case 371 | The sent-today summary lists messages marked sent since midnight newest first, and an organizer can undo their own same-day sent mark (removing the logged contact and returning the message to the queue) or resend while due, while another organizer's mark and any dismissal cannot be undone. | Step | Override | Yes | R45 |
| Case 372 | On the manual message queue, day-before reminders turn urgent before 8 pm the evening before (reading Send now after 8 pm), after-shift prompts open at 9 am the next day counting down 5 days, and messages sort by due time, then shift date, then shift start. | Step | View | Yes | M65 |
| Case 373 | A manual message card displays line 1 above a closed full-message fold, places email-compose and mark-sent actions on the recipient line, offers message, subject, and address copy buttons (hiding address copy when blank), and collapses sent messages. | Step | View | Yes | R44, R45 |
| Case 374 | The navigation waiting-messages badge shows the count of waiting messages and hides when zero. | Step | View | Yes | M65 |
| Case 375 | An organizer can open a copy-ready one-line-per-shift text roster of tomorrow's shifts. | Step | View | Yes | M69, R49 |

## 5. Cases about the organizer's standing views

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 150 | The organizer schedule opens on tomorrow by default with 1-day, 7-day, and Monday-start 28-day views. | Workspace | View | Yes | M75, R18, R24 |
| Case 151 | The Today board sits above the schedule in three urgency bands (needs you today, ready to fill, worth a call), hiding empty bands and turned-off sections and linking every count to its rows. | Workspace | View | Yes | M70, M72, M77, R56 |
| Case 152 | The updates view remembers each team member's last visit (starting 2 days back on first visit) and freezes that window for 1 hour so refreshes keep the list steady. | Workspace | View | Yes | M72, R53 |
| Case 153 | An organizer can set any exception aside until local midnight into a recoverable bottom fold, restoring individually snoozed items inside a folded group when brought back. | Workspace | Override | Yes | R18, R54 |
| Case 154 | The organizer workflow view opens on plain Highlights by default with one sentence per waiting item and one-card-at-a-time triage with skip. | Workspace | View | Yes | M70, M72, M77, R24 |
| Case 155 | When placing volunteers on the workflow view, unreturned past signatures take priority over upcoming shifts with no age limit. | Workspace | View | Petition | M52, M72, R38 |
| Case 156 | The sheets board groups unassigned runs, runs stuck 2 or more days without time and place, disputed deliveries even if marked done, cancelled shifts with blank sheets, and missing reports into needs-someone; assigned runs under 2 days stuck and volunteer bring-backs into in-progress; and finished runs into done-this-week. | Hand-off | View | Petition | M48, M72, R25, R26 |
| Case 157 | When picking a volunteer's best matching Opening for the call list, a ticked available day beats a single-date priority Opening, which beats a standing priority Place, which beats an earlier date, and an earlier start time breaks a tie. | Person | View | Yes | M1, M3, M15, M16, R4, R19 |
| Case 158 | The 14-day open-spots board lists only offered Places sorted by priority level (both flags, single-date star, standing priority, ordinary). | Opening | View | Yes | R18, R19, R23 |
| Case 159 | The to-contact-today list ranks in order: 1) unconfirmed Commitments for tomorrow, 2) cancellations from the last 2 days for upcoming shifts (excluding swaps), 3) due reminders, 4) oldest next steps, and 5) uncontacted new sign-ups. | Person | View | Yes | M14, M24, R17 |
| Case 160 | The weekly plan lists priority Places and events with grouped days, times, and spot counts beside unplaced free volunteers and their best matching priority shift. | Opening | View | Yes | M16, M35, R19 |
| Case 161 | The sheets custody view groups waiting paper into four operational lists: blank deliveries due within 7 days (turning urgent within 3 days), signatures to collect, expected drop-offs, and blank returns. | Hand-off | View | Petition | M38, M42, M51, M52 |
| Case 162 | A leadership overview combines the verified signature tally, next-7-days schedule, district and date coverage, and unfilled priority spots on one customizable summary view. | Goal | View | Yes | M68 |
| Case 163 | An organizer can export a full data backup containing people, contact history, shifts, place feedback, worked-elsewhere places, places, priorities, sheet custody (keeping runner stock separate), and change history. | Workspace | Override | Yes | M40, R32, R58 |
| Case 164 | When an organizer previews settings changes, the preview uses the campaign's own live shift, private event, volunteer first name, and signature total without inventing sample rows or leaking contact details. | Workspace | View | Yes | R51 |
| Case 376 | Organizer 1-day schedule views use Previous day and Next day steppers while 7-day and 28-day views use Earlier and Later steppers. | Workspace | View | Yes | M75 |
| Case 377 | On organizer daily schedule views, Places sort by each Place's earliest opening start time that day (with openings sorted by start time), showing area, filled-of-total counts, and Put someone here links on open slots. | Workspace | View | Yes | M75, R18 |
| Case 378 | On organizer schedule views, a tentative hold's asked-on label shows Asked today on the same day, Asked plus weekday within 7 days, and Asked plus short month and day when older than 7 days. | Workspace | View | Yes | M75 |
| Case 379 | On the 28-day organizer schedule grid, each day cell caps at 5 Place rows with an N more link to that day, shows unclipped Place names, marks today and past without color alone, and shows a plain-word legend. | Workspace | View | Yes | M75, R57 |
| Case 380 | On the 28-day organizer schedule view, the summary sentence counts only open spots from today onward, ignoring earlier days in the 4-week grid. | Workspace | View | Yes | M75 |
| Case 381 | On the organizer day schedule, each volunteer displays flat plain-word status labels (Not confirmed yet, Tentative, or New) and per-volunteer sheet tags (hidden for viewers). | Commitment | View | Yes | M30, R24 |
| Case 382 | On the organizer day schedule, each volunteer's Change menu offers confirming coming, unable to make it, recording yes or no on a tentative hold, moving to another shift, and toggling a plus-one guest. | Commitment | Override | Yes | M19, R16, R20 |
| Case 383 | On the Today board, zero-count items fold into a single Nothing waiting line with one link per task, omitted when no items are at zero. | Workspace | View | Yes | M77 |
| Case 384 | At the foot of the Today board, a Goal summary line sits above a workflow line counting overdue people or confirming everyone is on time. | Workspace | View | Yes | M70 |
| Case 385 | The updates view groups exceptions by kind (nearest shift first, showing up to 4 rows with a Show more link) and groups history, sign-up, and suggested-place lines by date newest first. | Workspace | View | Yes | M72 |
| Case 386 | On the organizer updates view, items tied to a Person display a stop badge showing which workflow stop that Person sits at. | Workspace | View | Yes | M70, M72 |
| Case 387 | The updates view folds 2 or more delivery requests, overdue held-sheet alerts (using overdue-days threshold, defaulting to 10 days on alerts), or late runs (and 5 or more unscheduled sheet requests) into one summary row naming 4 people plus the remainder. | Hand-off | View | Petition | M72 |
| Case 388 | The updates view summarizes each finished after-shift report inside the visit window in one line showing date, Place, attendance, signatures, Place rating, return plan, and extra-sheets ask. | Report and return | View | Yes | M72, M78 |
| Case 389 | An organizer can mark an opened spot leave-it-open until shift start. | Workspace | Override | Yes | R18 |
| Case 390 | An organizer can switch the workflow view to a full board of 7 ordered stops with tracked materials on (or 5 stops with tracked materials off, opening on the stop with the most overdue people else stop 2), placing each Person at one stop and sorting stop 1 by longest wait, assignment by priority, and delivery by late hand-offs. | Workspace | View | Yes | M72, R24 |
| Case 391 | Each team member's chosen workflow view (Highlights or full board) saves per member on navigation without saving or preloading on hover. | Workspace | View | Yes | M77 |
| Case 392 | Every focused organizer job screen ends with a Next in the pipeline link to the next workflow stop (omitting waiting counts when scoped to one message type). | Workspace | View | Yes | M70 |
| Case 393 | Each workflow stop summarizes concrete overdue reasons most frequent first, previews up to 3 longest waits (reserving a row at stop 5 for a volunteer needing a collector, and listing data-quality gaps at stop 1). | Workspace | View | Petition | M52, M72 |
| Case 394 | Finished volunteers remain visible at the final workflow stop for 14 days after receipt or finished report and drop off the board afterward. | Workspace | View | Yes | M72, R38 |
| Case 395 | Default overdue thresholds are 3 days for uncontacted new sign-ups, 3 days before shift for unassigned sheets (turning the tag red), 2 days after shift for missing reports, 1 day for missing return collector or overdue delivery or return pickup, 5 days for report prompts, 7 days for upcoming delivery planning, 14 days for after-shift report offers and final-stop retention, and 30 days for recent sign-ups on stop 1. | Workspace | Rule | Yes |  |
| Case 396 | The sheets board can be filtered by runners who hold active cards, maps cards to stops 2 through 7 showing a reason line only in needs-someone alongside each runner's active run count and newest logged contact. | Hand-off | View | Petition | M72 |
| Case 397 | A blank-sheet delivery dated the same day as an extra-sheets ask never hides the ask on the sheets board, whereas a delivery dated after the ask day hides it. | Hand-off | Rule | Petition | M43 |
| Case 398 | When a volunteer with an open blank-sheet request also holds a Commitment, the organizer queue merges both into one no-sheets-assigned item instead of showing a separate delivery request. | Hand-off | Exception | Petition | M47 |
| Case 399 | On the ranked call list, volunteers rank in 8 fixed groups (reachable people first in each): 1) ticked free for priority, 2) priority Opening on usual days, 3) usual days, 4) no contact details and no usual days (below usual days, above ask), 5) ask which days, 6) other days, 7) already booked, and 8) declined. | Person | View | Yes | M1, M3, M15, M16 |
| Case 400 | When scoring how well a volunteer fits an Opening, matching availability and time of day ranks as a strong fit, matching availability at another time of day (such as free Saturday afternoons for Saturday 8 am) or usual day alone ranks as could work, and area or new status alone ranks in everyone else (with a usual day outranking an area match). | Person | View | Yes | M1, M16 |
| Case 401 | When matching a Person's area to a Place, a numbered district match wins over a city quadrant mismatch. | Person | Rule | Yes | M17 |
| Case 402 | When matching a Person's area to a Place and both specify a numbered district, a district miss is no match even when the city quadrants agree. | Person | Rule | Yes | M17 |
| Case 403 | When matching a Person's area to a Place and either the Place has no area or the Person has only neighborhood text, matching falls back to city quadrant. | Person | Rule | Yes | M17 |
| Case 404 | On fit and call lists, missing phone numbers and missing emails are flagged in red, and phone numbers that are not 10 digits or 11 digits starting with 1 are flagged to check. | Person | View | Yes | M15 |
| Case 405 | On a Person screen, the fitting-spots preview caps at 5 non-priority spots in the next two weeks while never truncating priority spots (showing the top matching shift, fit reason, and remaining count on call entries). | Person | View | Yes | R19 |
| Case 406 | On the refill matcher, a volunteer holding a tentative Commitment on that Opening sorts first within their fit group, and the could-work group shows 4 people with a Show more fold when 2 or more extras remain. | Person | View | Yes | M16 |
| Case 407 | When ranking fitting spots for a Person, shifts already started today, full Openings, and held or overlapping Openings are excluded, and volunteers marked declined are excluded from the 14-day open-spots board. | Person | Rule | Yes | M1 |
| Case 408 | On the 14-day open-spots board, single-date priority Openings show a star marker and standing priority Places show a diamond marker, listing how many volunteers fit each spot and a count of spots with nobody free. | Opening | View | Yes | M35, R18, R19, R23 |
| Case 409 | An organizer can filter the people list by group label, with the filter bar listing only groups that currently contain at least one Person. | Person | View | Yes |  |
| Case 410 | A Person screen displays up to the 12 newest logged contacts or notes newest first, naming the team member who logged each entry. | Person | View | Yes |  |
| Case 411 | The weekly plan lists volunteers asked for availability that week who have not replied yet, showing plain summary notices when nobody was asked or everyone answered. | Opening | View | Yes | M16 |
| Case 412 | The runners view lists non-archived runners sorted with overdue hand-ins and late runs first in red, then disputed deliveries, then by first name, prompting idle runners with zero blank stock and zero runs this week. | Hand-off | View | Petition | M40, M51, M52 |
| Case 413 | Custody and runner views put one suggested action first per holder (moving extra actions into a More menu), mark self-reported sheets unconfirmed, and show uncounted stock without a number. | Hand-off | View | Petition | M38, M40 |
| Case 468 | When a volunteer placed elsewhere on the workflow view also holds an upcoming Commitment needing sheets, that upcoming shift appears in an extra fold at the assignment stop and counts toward its urgent count. | Workspace | View | Petition | M72 |

## 6. Cases about who may see and do what

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 165 | When a signed-out visitor opens any team screen or submits a team action, the app redirects them to the public sign-in screen. | Workspace | Rule | Yes |  |
| Case 166 | When a team member signs in with Google, the app checks sign-in state and requires a verified email matched case-insensitively against invited members or operators. | Workspace | Rule | Yes |  |
| Case 167 | A team member signs in with a Google account only, with no email sign-in link option. | Workspace | Rule | Ask |  |
| Case 168 | When a team member belongs to more than one campaign, sign-in opens their most recently added campaign with no switcher to move between campaigns. | Workspace | Rule | Ask |  |
| Case 169 | A team member session and an operator session each stay valid for 30 days unless expired or ended. | Workspace | Rule | Yes |  |
| Case 170 | When a non-operator opens platform administration or submits its actions, the app responds as not found. | Workspace | Rule | Yes |  |
| Case 171 | An organizer can add team members and set or clear display names within their campaign, refusing viewers and other campaigns. | Workspace | Rule | Yes | R52 |
| Case 172 | When a viewer opens an organizer-only screen or submits an organizer action, the app refuses access as forbidden. | Workspace | View | Yes | M31, R51 |
| Case 173 | A viewer can never see volunteer phone numbers or email addresses, even in a leadership role such as a field director. | Workspace | View | Ask | M68, R51 |
| Case 174 | Every campaign's records are strictly isolated so one campaign can never read, modify, undo, or delete another campaign's data or collide on unique keys. | Workspace | Rule | Yes |  |
| Case 175 | A volunteer can view and act only on their own Commitments and reports, with any link to another Person's Commitment returning not found. | Workspace | Rule | Yes | M46, M50, M54 |
| Case 176 | When viewing open spots, volunteers never see who holds other spots on any shift. | Workspace | Rule | Yes | R11 |
| Case 177 | When a day-before reminder goes out for a held Commitment, it names other volunteers on that shift by first name only, whereas volunteer pages hide all other volunteer names. | Workspace | Rule | Ask | R11 |
| Case 178 | An organizer can create, revoke, and reissue a volunteer's personal link from their Person screen (which viewers cannot do), immediately turning off old personal and legacy runner links. | Workspace | Override | Yes | M67, R2 |
| Case 179 | When a volunteer enters their phone number or email on the public finder after their old link was revoked, the finder opens their new Volunteer Scheduling Page directly with no rate limit or verification code. | Workspace | Rule | Ask | R2 |
| Case 180 | When someone opens a legacy per-run link after the run is reassigned, finished, or revoked, the link stops working and never creates a new personal link. | Hand-off | Rule | Drop? (personal scheduling link replaces them) |  |
| Case 181 | When a volunteer enters lookup details, sign-up names, delivery instructions (such as gate codes), or buddy names, those values never appear in web addresses and any delivery instructions in an old web address are ignored. | Workspace | Rule | Yes | R34 |
| Case 182 | When importing people from a comma-separated file, any column mentioning donations, contributions, amounts, or currency defaults to leave out and is dropped completely. | Workspace | Rule | Yes | R1 |
| Case 183 | When a screen accepts a return path after an action, it allows only relative paths on the same site, falling back safely on external links, script links, backslashes, or control characters. | Workspace | Rule | Yes |  |
| Case 184 | Operational logs, error alerts, failure summaries, and validation problem reports record only counts, identifiers, missing setting names, and error kinds, never volunteer personal details, personal links, message bodies, or secrets. | Workspace | Rule | Yes |  |
| Case 185 | Public privacy and terms pages reachable from the sign-in screen name the operator, data processors, 30-day data deletion contact, and governing law, plus Google sign-in email scope and Limited Use policy. | Workspace | Content | Yes |  |
| Case 186 | An organizer can hide optional top-level sections (keeping Schedule and Settings locked on) and pause tracked materials without erasing saved data. | Workspace | Switch | Yes | R56 |
| Case 414 | Alias sign-in hosts redirect to one primary campaign host. | Workspace | Rule | Yes |  |
| Case 415 | When Google sign-in is refused, the app clears any existing member and operator sessions before redirecting; when sign-in succeeds, it replaces prior sessions and routes operator-only accounts to platform administration. | Workspace | Rule | Yes |  |
| Case 416 | Active member and operator sessions store only one-way scrambled session codes, never the raw browser session code. | Workspace | Rule | Yes |  |
| Case 417 | Operator sessions are stored and validated separately from campaign team-member sessions. | Workspace | Rule | Yes |  |
| Case 418 | Signing out or starting a new sign-in clears only that browser's member and operator sessions without ending anyone else's active session. | Workspace | Rule | Yes |  |
| Case 419 | Removing an address from the operator list revokes active operator sessions immediately. | Workspace | Rule | Yes |  |
| Case 420 | An organizer can remove team members (ending their sessions immediately, and sending self-removal straight to sign-in with no saved notice), while the app refuses to remove the sole remaining organizer even under simultaneous requests. | Workspace | Rule | Yes | R52 |
| Case 421 | A viewer sees only read-only schedule and summary views with no person links, waiting-message counts, action menus, sheet tags, exports, or edits. | Workspace | View | Yes | R51 |
| Case 422 | On viewer screens, volunteers appear by first name and last initial only. | Workspace | View | Yes | R51 |
| Case 423 | A viewer sees private events only when explicitly granted private-event permission. | Workspace | Switch | Yes | M31, R51 |
| Case 424 | Volunteer actions (booking, requesting extra sheets, changing a sheet plan, or submitting an after-shift report) can never set or overwrite organizer-only scheduled dates or counted and verified signature totals. | Workspace | Rule | Yes | M46, M50, M54 |
| Case 425 | When a volunteer opens a turned-off personal link, the page shows campaign contact options (Call primary when phone exists, else Email, else public finder) and hides the finder panel if no sign-up link exists. | Workspace | View | Yes | M67, R2 |
| Case 426 | Opening an unknown personal link returns not found with zero volunteer, shift, or campaign contact details revealed. | Workspace | Rule | Yes | R2 |
| Case 427 | During booking, typed delivery instructions stay in short-lived private browser storage scoped to that single shift across errors and step changes, and are cleared once booked or switched to pickup. | Workspace | Rule | Yes | R34 |
| Case 428 | Email links encode addresses safely against header injection. | Workspace | Rule | Yes |  |
| Case 429 | Staff references in operational logs, alerts, and summaries use display names rather than email addresses, falling back to the portion before the at-sign when display name is blank. | Workspace | Rule | Yes |  |
| Case 430 | Real volunteer data never enters Local, Sandbox, or tests. | Workspace | Rule | Yes |  |
| Case 431 | When an optional section is hidden, opening its addresses or sub-pages redirects the whole team to Schedule, navigation removes its links, and links to hidden people render as plain names. | Workspace | Switch | Yes | R56 |

## 7. Cases about dates, times, names, phone numbers and other input

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 187 | A campaign runs in one configured time zone (falling back safely to coordinated universal time, the global standard clock, if invalid) for today, tomorrow, midnight snoozes, contact dates, shift cutoffs, and daylight-saving local times. | Workspace | Switch | Yes | R48 |
| Case 188 | When reading shift time ranges, the app accepts 12-hour, 24-hour, noon, and bare hour ranges (such as 9 to 5 or 6 to 9), and rejects backwards, equal-start-end, or impossible times. | Opening | Rule | Yes | R13 |
| Case 189 | When reading phone numbers, the app strips punctuation and a leading country code of 1 on an 11-digit number, formatting valid 10-digit numbers in 3-3-4 groups. | Person | Rule | Yes | M15 |
| Case 190 | When matching names, the app trims and collapses spaces, ignores letter case, accents, and titles (such as Dr, Mr, Ms, Mx), and reads comma-reversed names as first name after the comma. | Person | Rule | Yes | M6, R51 |
| Case 191 | When formatting venue or home addresses, the app strips stray dots, extra spaces, and blank segments without leftover commas, returning no address if nothing remains. | Place | Rule | Yes |  |
| Case 192 | When reading city quadrants from text, the app normalizes fixed four-quadrant abbreviations without false-matching street names. | Place | Field | Ask | M17 |
| Case 193 | When matching a volunteer's usual days, full or three-letter weekday names and phrases like every day match regardless of letter case, while blank matches no day. | Person | Rule | Yes | M16 |
| Case 194 | Signature counts accept whole numbers from 0 to 10,000, treating blank as no count distinct from 0. | Workspace | Rule | Yes |  |
| Case 195 | When importing comma-separated files, quoted commas, doubled quotes, mixed line endings, byte-order marks (invisible file-start markers), and blank lines are handled cleanly without crashing. | Workspace | Rule | Yes | R58 |
| Case 196 | Generated calendar invite files use standard carriage-return line endings, fold lines at 75 UTF-8 bytes without splitting multi-byte characters, escape commas, semicolons, backslashes, and newlines, and omit end times when none is set. | Opening | Rule | Yes | R22 |
| Case 432 | Campaign weeks run Monday through Sunday, and ISO dates display in readable weekday-month-day, short day, or ordinal day (1st through 31st) words while leaving free-text time notes verbatim. | Workspace | Content | Yes | M60, M75 |
| Case 433 | When reading a start-only shift time, only a single clock time with am or pm is accepted, rejecting bare numbers without am or pm and the word noon. | Opening | Rule | Yes | R13 |
| Case 434 | When formatting a shift time range, the app formats ranges compactly without duplicate am or pm. | Opening | Rule | Yes | R13 |
| Case 435 | When saving or reading a Person phone number, a blank number is accepted without error, while a malformed or short number is flagged without hiding the stored digits. | Person | Rule | Yes | M15 |
| Case 436 | Telephone links omit +1 when the stored phone number is not 10 digits or already starts with 1. | Person | Rule | Yes | M15 |
| Case 437 | Restricted names shorten to first name plus last initial. | Person | Rule | Yes | R51 |
| Case 438 | When two active people share a full name in a hand-off person picker, each choice includes their email in parentheses and the bare ambiguous name is refused. | Person | Rule | Yes | M6 |
| Case 439 | When formatting a home or venue address, a recognized city quadrant appears once after the street without duplicating a quadrant already at the end of the street. | Place | Rule | Yes |  |
| Case 440 | When formatting an address with a unit, bare unit numbers are labeled Unit while keeping any existing unit prefix unchanged. | Place | Rule | Yes |  |
| Case 441 | When formatting an address, D.C. spellings normalize and a missing postal code appends without duplicating one already present. | Place | Rule | Yes |  |
| Case 442 | When reading numbered districts from text, the app parses districts 1 through 8. | Place | Field | Ask | M17 |
| Case 443 | Time-of-day matching treats before noon as morning, noon to 4:59 pm as afternoon (or midday), and 5 pm onward as evening, supporting comma-separated times and matching blank or unrecognized words to any shift. | Person | Rule | Yes | M16 |
| Case 444 | Time-and-place notes cap at 200 characters, shift and follow-up notes cap at 500 characters, and buddy names cap at 80 characters. | Workspace | Rule | Yes |  |
| Case 445 | On organizer and updates count saves, fractional inputs adjust to the nearest whole number, negative numbers clamp to zero, and non-numeric inputs clear the count. | Workspace | Rule | Yes |  |
| Case 446 | When a volunteer changes an earlier answer or opens a tampered or out-of-range step link, dependent fields clear silently without saving and invalid steps fall back to the first unanswered step. | Workspace | Rule | Yes |  |
| Case 447 | Structured inputs handle common yes-or-no words and out-of-range or unreadable dates cleanly without crashing. | Workspace | Rule | Yes | R58 |
| Case 448 | Map links and web calendar links percent-encode Place names and addresses cleanly without calendar backslash escaping. | Opening | Rule | Yes | R22 |
| Case 469 | When formatting a home or venue address with a missing street, the app treats it as having no address regardless of any unit or postal code. | Place | Rule | Yes |  |
| Case 470 | Booking and extra-sheet requests accept whole numbers from 1 to 500, while initial organizer blank-sheet plans enforce an upper limit of 10,000 sheets. | Workspace | Rule | Yes |  |
| Case 471 | Sheet-count boxes start empty with hint text above. | Workspace | Content | Yes |  |

## 8. Cases about the interface for everyone

| Case | What the app does | Step or thing | Where it lives | Carry? | Same as |
|---|---|---|---|---|---|
| Case 197 | Every screen renders on the server and every form, filter, calendar, menu, and booking action works with browser scripting turned off. | Workspace | Rule | Yes | R57 |
| Case 198 | Every screen keeps body text at least 18 pixels tall, interactive controls at least 36 pixels tall (40 pixels standard), and page content width capped at 1200 pixels. | Workspace | Rule | Yes | M77, R57 |
| Case 199 | Every horizontally scrollable chart or table wrapper is keyboard-focusable and announced to screen readers (software that reads the page aloud) as a distinct named region. | Workspace | Rule | Yes | R57 |
| Case 200 | When a person submits an action form (by click or Enter on a single-button form), the browser blocks repeat submits and disables buttons only after reading the submission so the chosen button's value still submits. | Workspace | Rule | Yes | M74, R55 |
| Case 201 | When a person submits a read-only filter form, buttons stay enabled for repeated adjustments. | Workspace | Rule | Yes | R55 |
| Case 202 | On phone screens, selecting a calendar day opens a non-modal bottom sheet keeping the calendar visible above it, moves keyboard focus to close, and hides background duplicate trays from screen readers. | Workspace | Rule | Yes | M75, R57 |
| Case 203 | When an organizer selects a marked same-site task link (excluding phone, messaging, email, or new-tab links), the task opens in an accessible labelled dialog, falling back to a full page if inline loading fails. | Workspace | View | Yes | R57 |
| Case 204 | Every data edit writes a permanent history record that is never edited and is reversed all-at-once by undo when affected records still match (with undo records themselves never undone). | Workspace | Rule | Yes | R53 |
| Case 205 | When an organizer undoes a submitted after-shift report, the app removes the report, extra-sheets ask, and open pickup run while leaving recorded attendance and signature count on the Commitment. | Workspace | Rule | Ask | R53 |
| Case 206 | When an organizer saves a workflow action, the confirmation banner states whether the volunteer moved stops (or names another shift holding them), suppressing the top notice when an inline row notice shows. | Workspace | View | Yes | M70, M77 |
| Case 207 | Every screen uses plain words, accessible verbs (select rather than click, messaged rather than texted), zero em dashes, zero gendered pronouns, and calls the volunteer screen the Volunteer Scheduling Page with its scheduling link. | Workspace | Content | Yes | M67, M76 |
| Case 208 | When computing an optional navigation count badge fails, the page loads cleanly without the badge and logs only the error kind without personal details. | Workspace | Rule | Yes |  |
| Case 449 | Forms preserve typed values and show inline server validation errors below invalid fields. | Workspace | Rule | Yes | R57 |
| Case 450 | In multi-step or filterable forms, pressing Enter inside a text or number field submits the primary form or advance action rather than a filter or final confirmation. | Workspace | Rule | Yes | R57 |
| Case 451 | Every rendered screen state has at most one primary button. | Workspace | Rule | Yes | M77 |
| Case 452 | Interactive buttons, menu summaries, summary strip links, and linked state chips use raised styling that depresses on press, while read-only status words stay flat. | Workspace | Rule | Yes | R57 |
| Case 453 | Under high-contrast mode, raised shadows flatten, open menu keys show a solid outline, heading links stay underlined, summary strips wrap on phones, and status or calendar indicators never rely on color alone. | Workspace | Rule | Yes | R57 |
| Case 454 | On action form submission, the pressed button shows a saving label, sibling buttons disable quietly, and a top status bar appears after about 120 milliseconds. | Workspace | Rule | Yes | M74 |
| Case 455 | When any action form is submitted twice with the same inputs, the server makes no duplicate rows, history records, or changed counts and lands on the same destination. | Workspace | Rule | Yes | R55 |
| Case 456 | Returning to any submitted page via the browser back button re-enables all buttons and clears saving indicators. | Workspace | Rule | Yes | R55 |
| Case 457 | On phone screens, the Volunteer Scheduling Page pins a compact booking tray below the day list and preserves scroll position across filter and remove actions. | Workspace | Rule | Yes | M75, R57 |
| Case 458 | On the Volunteer Scheduling Page, selecting a shift jumps focus to that shift row's focusable anchor using distinct desktop and phone-sheet row identifiers rather than keeping calendar scroll. | Workspace | Rule | Yes | M75, R57 |
| Case 459 | Inside an open task dialog, validation errors, filters, and multi-step task links stay inside the dialog until the flow returns to the originating screen. | Workspace | View | Yes | R57 |
| Case 460 | When a task dialog closes, the app restores the prior page title and returns keyboard focus to the originating row, saved confirmation notice, or main page heading. | Workspace | View | Yes | R57 |
| Case 461 | When an organizer undoes a multi-record edit, the app reverses every entry in that set newest first all-at-once, refusing the entire set if any affected record changed since. | Workspace | Rule | Yes | R53 |
| Case 462 | Bulk list imports and drop-spot saves cannot be undone, whereas hiding optional sections and pausing tracked materials write history records that undo independently while unchanged. | Workspace | Rule | Yes | R53 |
| Case 463 | Workflow saves keep active filters. | Workspace | View | Yes | M70, M77 |
| Case 464 | On a runner calendar, saving a time-and-place note stays on that day while finishing or handing back a run returns to the month view. | Workspace | View | Yes | M77 |
| Case 465 | Team screens put the campaign name before the product name with sign-out in the footer, exposing long campaign names in a hover title. | Workspace | Content | Yes | M67 |
| Case 466 | Volunteer screens put editable tappable campaign contact links in the footer, and settings refuses campaign contact email addresses without a single at-sign. | Workspace | Content | Yes | M67 |
| Case 467 | Retired web addresses redirect cleanly to their current screens (such as the Updates screen, Volunteer Scheduling Page, or public finder). | Workspace | Rule | Yes |  |
| Case 472 | When filtering open shifts on the public sign-up form hides an already-selected shift, the form keeps that selection quietly so submitting still includes it. | Sign up and screen | Step | Yes | R57 |

## 9. What did not cross

The old app had tests that existed only because of the Google Sheets workbook, two-way sync, or internal plumbing with no visible behaviour. Those tests did not become cases.
A file-by-file audit moved 48 tests inside mixed test files from non-crossing into crossing cases, leaving 1,024 non-crossing tests below.

| Kind | Category | Tests not crossed |
|---|---|---:|
| App and screen sync, mode gating, and audit checks | Spreadsheet or sync | 378 |
| Two-way sync, write queue, and stack linking | Spreadsheet or sync | 202 |
| Workbook reader, parsers, and cell guards | Spreadsheet or sync | 177 |
| Apps Script triggers, email chips, and audit copy tools | Spreadsheet or sync | 115 |
| Mirror polling and store | Spreadsheet or sync | 82 |
| Framework, markup, and test-harness internals | Plumbing | 32 |
| Dev tooling, migrations, and suite checks | Plumbing | 19 |
| Apps Script test helpers and internal plumbing | Plumbing | 15 |
| Query count and caching internals | Plumbing | 4 |
| **Subtotal: Spreadsheet or sync** | | **954** |
| **Subtotal: Plumbing** | | **70** |
| **Total not crossed** | | **1024** |

## 10. Counts

Total cases: **472**.

### Cases by section

| Section | Cases |
|---|---:|
| 2. Cases by step of the workflow | 195 |
| 3. Cases about the things | 70 |
| 4. Cases about messages | 51 |
| 5. Cases about the organizer's standing views | 54 |
| 6. Cases about who may see and do what | 40 |
| 7. Cases about dates, times, names, phone numbers and other input | 30 |
| 8. Cases about the interface for everyone | 32 |
| **Total** | **472** |

### Cases by where it lives

| Where it lives | Cases |
|---|---:|
| Step | 47 |
| Switch | 35 |
| Exception | 39 |
| Override | 38 |
| Field | 16 |
| View | 98 |
| Content | 28 |
| Rule | 171 |
| **Total** | **472** |

### Cases by Carry?

| Carry? | Cases |
|---|---:|
| Yes | 313 |
| Petition | 130 |
| Drop? | 11 |
| Ask | 18 |
| **Total** | **472** |

### Cases by step or thing

| Step or thing | Cases |
|---|---:|
| Workspace | 110 |
| First call and hand-off | 53 |
| Step | 46 |
| Book | 41 |
| Person | 35 |
| Report and return | 34 |
| Sign up and screen | 30 |
| Hand-off | 28 |
| Place | 20 |
| Opening | 16 |
| Receive and count | 15 |
| Goal | 12 |
| Reminder | 11 |
| Commitment | 8 |
| Shift | 8 |
| Verify | 5 |
| **Total** | **472** |

### Cases compared with the nuance ledger

| Match with nuance ledger | Cases |
|---|---:|
| Points to one or more ledger cases | 413 |
| Not in the nuance ledger (blank Same as) | 59 |
| **Total** | **472** |
