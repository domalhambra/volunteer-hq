# The model for VHQ 2.0

## How to read this

This page states the model for VHQ 2.0 in one place.
VHQ 2.0 is the working name (Dom, 2026-12-13) for the version of Volunteer HQ with no spreadsheet, its own messages, and panels fitted to a campaign's steps.
Primitive contracts and later designs are written against it.
Written 2026-12-13 and updated 2026-12-14 with Dom's answers to the open decisions. It changes nothing in the current app or the current campaign.
Section 2 holds what Dom decided. Section 4 holds the rules every panel obeys. Section 9 holds what is still open.
The evidence is in the five other documents in this folder, listed in section 11.

## 1. What it is for

The aim is to fit Volunteer HQ to an organization's needs much faster.

1. The campaign establishes its workflow. The steps are theirs.
2. Plateworks fits panels into each step, once, at set-up. A panel is a piece of interface with one job and a known set of data.
3. It is finalized. The organizers learn it once, and the structure stays put.
4. A planned addition is allowed during the campaign, such as switching on a step the campaign has found it needs. The core status words are locked once the campaign is live, so early and late records stay comparable.

A later version might let organizers do some of the fitting. This model does not design for that and does not rule it out.

## 2. Decisions (Dom, 2026-12-13 and 2026-12-14)

### Made 2026-12-13

| Decision | In Dom's words or by the answer given |
|---|---|
| Who customizes, and when | "The campaign determines its steps and then sees how primitives/panels fit into each step. They were trying to finalize something, not constantly customize. We customize the tool around the established campaign workflow to reduce friction." |
| Organizers operating the kit | "In a future version, it could be that. For now, it's about making Volunteer HQ much more quickly customizable to the needs of an organization." |
| The spreadsheet | "The web app in its future state will completely remove the spreadsheet from the workflow." |
| Messages | VHQ 2.0 sends its own messages, with manual copy, draft or auto send set for each step. Answer: "Yes, in the app." |
| The steps | Six core steps plus two optional ones. Answer: "Accept the model." |
| The name | "We'll call it VHQ 2.0 for now." |
| A fresh start | VHQ 2.0 gets a new repository. "I think we should approach it without looking at the old code, so we can focus on the primitives work freshly." |
| Additions during a campaign | Planned additions are allowed mid-campaign, with the core status words locked once live. Answer: "Yes, allow additions." The evidence is `docs/vhq-2/principles.md`, Principle 7: the staff were still finding core steps two weeks in, and also pressed that structure must not keep changing. |
| Order of work | Stay in code and documents, with no screenshots or visual design, until each primitive's role and responsibilities are defined. |

### Made 2026-12-14

These answer the 19 open decisions gathered from `docs/vhq-2/principles.md` section 7, the assumed items once listed in section 9 of this page, the cases marked Ask or Drop? in `docs/vhq-2/cases.md`, and `docs/primitives/nuance-ledger.md` Part E. Where Dom chose the recommendation, the row says "Recommended".

| # | Decision | Answer |
|---|---|---|
| 1 | Paper custody | A Hand-off has a kind: blank stock, a volunteer's sheets, or back for correction. A volunteer's sheets can span several Commitments and take top-ups. How strict receipt is becomes a Switch: "the strictness likely depends on the care and thoroughness of a campaign." |
| 2 | Counts | Recommended. Reported, counted and verified are held apart. With Verify on, the headline shows verified only. |
| 3 | Access and privacy | Recommended rule set. Whether the public finder asks for a code becomes a Switch: "Depends on the scale of the campaign." No code for a campaign the size of the current one; probably a code for something larger. |
| 4 | Words | Recommended. Staff status words and volunteer words are separate. |
| 5 | The volunteer's experience | Recommended. A rule section every panel obeys. |
| 6 | Tracing counts | Recommended. Every summary count opens its source records in one step. |
| 7 | Soft and non-linear commitments | Recommended. A day with no place yet, late logging, credit to the place worked, clean reversal. |
| 8 | Ambiguous matches | Recommended. Never merge; make a new Person and raise an Exception. |
| 9 | Actions that send or change things | Recommended, including telling a runner when their run is called off. |
| 10 | Areas | Recommended. Home area and preferred working area, from one campaign area list. |
| 11 | Priority | Recommended. Two levels, one badge for volunteers. |
| 12 | Place and Event | Recommended. One Place with two kinds, regular and one-time. |
| 13 | Staff rehearsal | Recommended. A preview mode on made-up rows outside the totals. |
| 14 | Field notes on places | Recommended. A signature total and a free note; no ratings yet. |
| 15 | The onboarding form | "The web app will be the onboarding form, so we don't need to wait." Nothing waits on a form, and there is no outside form address. Dom added: "we're not even going to touch a spreadsheet in VHQ 2.0, except as an export option." |
| 16 | Buddy requests | Recommended. An optional note only, behind a Switch, promising no match. |
| 17 | Changing a sheet request | Recommended. Online until a hand-off is planned, then through an organizer. |
| 18 | Staff sign-in | "We'll use a better, industry-leading approach for staff sign-in that has better security and portability than just a Google only log in." The method is open (section 9). |
| 19 | Dropped from the first version | Recommended. All nine items in section 9's dropped list. |

None of these changes the current campaign. Its organizers stay in the workbook, the current app still sends no email, and the structure lock holds.

## 3. The steps

The campaign's goal sits above every step. For this campaign it is valid petition signatures by a deadline.

| # | Step | Core or optional | Whose move | What finishes it |
|---|---|---|---|---|
| 0 | Sign up and screen | Optional | Volunteer, then organizer | An organizer clears the person to book. |
| 1 | Book | Core | Volunteer, or an organizer for them | The person holds a commitment and has said whether they need sheets. |
| 2 | First call and hand-off | Core, and only where a person is needed | Organizer | Anyone who needs sheets has them, or has a planned hand-off. |
| 3 | Reminder | Core | Automatic | The message is sent, or the person says they cannot come. |
| 4 | Shift | Core | Volunteer | The shift's time passes. |
| 5 | Report and return | Core | Volunteer, or an organizer for them | The result is in, and the way the signed sheets come back is known. |
| 6 | Receive and count | Core | Whoever receives the sheets | The campaign holds the sheets and has counted them. |
| 7 | Verify | Optional | Organizer | The count is verified, or a bad sheet has gone back to its circulator. |

An optional step is switched on at set-up. A campaign that does not screen new volunteers, or does not verify counts, runs the six core steps.

The app is the sign-up and onboarding form. Nothing in any step waits on a form kept elsewhere (decision 15).

The 12 steps the campaign settled on, and how they map to these, are in `docs/primitives/step-panel-map.md` Part A.

## 4. The rules

Every panel contract obeys these. A contract that breaks one says so and says why.

### 4.1 The workflow

1. **Ask only when the answer is needed.** An address is asked for when a drop-off is chosen, not at sign-up.
2. **One conversation where a person is needed.** A call does the welcome, the check and the hand-off plan together.
3. **The person who receives confirms.** Signed sheets coming back to the campaign count as received only when the receiver says so. For blank sheets going out, how strict this is is a Switch: either the volunteer confirms, or a drop-off closes on the courier's word and the volunteer has a "They haven't come" action (decision 1).

### 4.2 Access and privacy (decision 3)

1. A volunteer never sees another volunteer's name. A reminder says how many others are on the shift, not who.
2. Signed-sheet pickups, and where they happen, are seen and handled by trusted staff only.
3. Leadership views are read-only.
4. A Viewer sees short names only. A per-member "Can see contact details" setting lets a reader such as a field director see phone numbers and email addresses.
5. A private home never appears on a public list of places.
6. Messages go out from a shared campaign sender, never from one person's account. Contacts belong to the campaign.
7. The public finder opens a volunteer's page from a phone number or email address. Whether it first sends a one-time code is a Switch, set by the campaign's size. It always has a rate limit.

### 4.3 Words (decision 4)

1. Staff status words stay with staff. For a Commitment: Tentative, Confirmed, Rescheduled, Cancelled, Declined. For attendance: Went, No-show.
2. A volunteer never sees a status word. Each status has a plain sentence for the volunteer that says what happens next, such as "We'll contact you to make sure you have sheets."
3. Other words: Campaign for the workspace, Team member for signed-in staff, Group only for a volunteer tag, Volunteer Scheduling Page, Sign-up link, Onboarding form.
4. At set-up, every word the campaign uses for its own work is checked with its staff before behaviour is built on it.

### 4.4 The volunteer's experience (decision 5)

1. No volunteer login or password.
2. Booking commits one shift at once, then offers another. There is no cart.
3. Every screen reads on a phone and on a desktop.
4. Every message to a volunteer repeats their personal link.
5. Availability shows as plain counts. No icon goes unexplained.
6. Every task ends in a clear finished state.
7. After a shift, the app asks how the sheets come back. It never grades attendance.
8. A volunteer sees one "Priority shift" badge, whether the priority comes from the place or from the single opening (decision 11).

### 4.5 Counts (decisions 2 and 6)

1. The Goal holds three numbers apart: reported, counted and verified.
2. With Verify on, the headline shows verified signatures only, with a "verified through" date. With Verify off, it shows counted signatures.
3. Paper in motion is counted in sheets. Totals are counted in signatures.
4. Every summary count opens the exact records behind it in one step.
5. Leadership views carry no admin errors. Those stay on the organizer's to-do list.

### 4.6 Actions that send or change things (decision 9)

1. An action that sends a message looks different from an ordinary edit.
2. Every save shows that it saved. Every delay shows that the app is working.
3. A value the app filled in looks unconfirmed until a person confirms it.
4. Nothing resets a flag that staff set by hand.
5. A message the app sent on its own leaves the manual queue, marked sent.
6. When staff take signed sheets directly while a runner was due to collect them, the run is called off and the runner is told, by that step's message mode.

### 4.7 Records (decisions 8 and 7)

1. An ambiguous contact match, such as a shared phone with a different first name, never merges. The app makes a new Person and raises an Exception. One-off imports use the same matching and land in the same workspace.
2. An organizer can log what happened after a shift has started.
3. Signatures are credited to the place actually worked.
4. A cancelled hand-off reverses cleanly.
5. Undoing a volunteer's after-shift report removes what the report created, such as an extra-sheets ask or a pickup run, and keeps the attendance and count recorded on the Commitment.
6. A volunteer can change or cancel a sheet request online until a hand-off is planned. After that, the change goes through an organizer (decision 17).

## 5. The things

A "thing" is what a panel shows or changes. These replace the 19 objects carded in `docs/primitives/object-map.md`.

| Thing | What it is | Replaces |
|---|---|---|
| Person | Anyone the campaign works with. Volunteer and runner are roles. Carries a home area (for delivery routing) and a preferred working area (for choosing shifts and urgent calls), both from the campaign's area list. May carry an optional "would like to go with" note when that Switch is on. | Person |
| Place | Where shifts or hand-offs happen. Regular or one-time. Shows its signature total, worked out from results, and a free note for seasonal dates and whether it is worth going back. May carry a standing priority. The app warns gently when most places are marked priority. | Place, Event, Drop spot |
| Opening | A place and a time with room, before anyone commits. May carry a priority star of its own. | Shift |
| Commitment | A person, a day, and in time a place. It grows from soft to firm to done, and carries its result. A soft Commitment may hold a day with no place; two days before, a missing place raises an Exception. | Booking, Shift report |
| Hand-off | A count of something moving from one named person to another. It is planned, then done. Its kind is blank stock, a volunteer's sheets, or back for correction. A volunteer's sheets may span several Commitments and take top-ups. A plain packing note covers anything else that travels with the sheets. A past shift whose sheet delivery was never logged raises an Exception. | Sheet stack, Sheet run, Sheet handoff, Sheet ask |
| Step | Whose move it is, the words to say, and the one action that finishes it. | Message, Message template, Needs-you item |
| Goal | The target, the dates, and the counts that move it: reported, counted and verified, dated counts from outside sources, and verification sample batches for the valid rate. | Petition goal, Signature check |
| Workspace | The campaign's settings, its team, undo, a preview mode, and exports. The preview mode walks the volunteer path signed out on made-up rows that never count toward totals. An export may produce a spreadsheet; nothing reads one back. | Campaign, Team member, Change |

The Workbook problem object has no place here, because there is no workbook.

## 6. Where nuance lives

The steps describe the smooth path. A special case lives in one of these places, not in a new step. `docs/primitives/nuance-ledger.md` sorts 154 cases into them.

| Place | Meaning | Example |
|---|---|---|
| Switch | A choice on a step, made at set-up. | Call every new volunteer, only flagged ones, or none. |
| Exception | Something off the smooth path. It shows as a reason on the organizer's to-do list, with one action that clears it. | A shift was cancelled after its sheets went out. |
| Override | A person sets or corrects what the app worked out, or does a volunteer's action for them. | An organizer books a volunteer by phone and enters it afterwards. |
| Field | A note or a campaign-specific field on a record. | Drop-off instructions. |
| View | A standing view for a reader, outside the steps. | The field director's one page. |
| Content | What the organizers change day to day. | Places, openings, message words, goal numbers. |

## 7. The panel kinds

The step map found that 15 kinds of panel, used on different things, cover the workflow. Five make up 53 of its 77 uses: the form, the list, the message, the single record and the calendar. Contracts are written for those five first.

Each contract states: the panel's one job, the things it can show, the data it needs, its states, the actions it offers, where it may be placed, how an organizer does it for a volunteer, and what it never does.

## 8. Fixed at set-up, or changed day to day

| Fixed by Plateworks at set-up | Changed by the organizers during the campaign |
|---|---|
| Which steps are on, and their switches | Places and openings |
| The panels in each step | Priorities |
| Status words, and the volunteer sentence for each | The words of each message |
| Each message's mode | Goal numbers and dates |
| Campaign-specific fields | Any record, through an override |
| The area list | Who may see contact details |
| How strict receipt of blank sheets is | |
| Whether the public finder sends a code | |
| Whether Confirmed waits on sheets being arranged | |
| How far ahead openings are listed (1 to 2 weekends by default) | |

Every name, phone number, email domain and area the current app hardcodes becomes a setting here.

The split is the lead session's reading of the meetings. Dom has ruled on parts of it: a planned addition, such as switching on a step, may be made by Plateworks during the campaign, and the core status words are locked once live (2026-12-13); the receipt, finder and area rows (2026-12-14).

## 9. Still open

Contracts may use the assumed items below and must mark them as assumed.

### Assumed until Dom says otherwise

1. **The rest of the split in section 8.** Dom has not ruled on the whole table.
2. **No campaign switcher** until a team member belongs to a second campaign. Case 168 in `docs/vhq-2/cases.md`; not answered on 2026-12-14.

### Not decided

1. **The staff sign-in method.** Decision 18 sets the bar: better security and portability than Google-only sign-in. The method itself is for a later decision, before the Workspace contract.

### Dropped from the first version (decision 19)

Any of these can return later as an add-on if a campaign needs it.

1. Print-your-own sheets at booking (ledger M39).
2. Inventory of literature, palm cards, stickers and clipboards (M53). The packing note on Hand-off replaces it.
3. The informal "+1" guest marker (R20).
4. The old four-slot weekly priorities table (R21).
5. The volunteer-versus-runner sheet-count resolver (R35).
6. The open runner pool and runner nominations (R36).
7. The combined Bcc reminder for a place (R47).
8. The lost-link email. The public finder replaces it.
9. Old per-run links. The personal link replaces them.

Also gone: the gate that held sheets until an onboarding form was on file, the setting for an outside onboarding-form address, and exact-name buddy matching (decisions 15 and 16).

## 10. What comes next

1. Contracts for the five most-used panel kinds, written against this page.
2. A proof: fit one step with those contracts and check it against the ledger's cases for that step.
3. Contracts for the other ten panel kinds.
4. Pages as data: each step's panels saved as settings for a campaign.

## 11. The evidence

| Document | What it gives |
|---|---|
| `docs/primitives/interface-inventory.md` | Every piece of interface in today's app: 300 pieces on 53 screens, in 16 jobs. |
| `docs/primitives/primitive-evidence.md` | What the code shows about each job and each data object. |
| `docs/primitives/object-map.md` | The 19 objects, their states, their links and the words in use. |
| `docs/primitives/step-panel-map.md` | The campaign's 12 steps, the panels each needs, and which panels repeat. |
| `docs/primitives/nuance-ledger.md` | 154 special cases and where each lives in this model. |
