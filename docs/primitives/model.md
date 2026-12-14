# The model for VHQ 2.0

## How to read this

This page states the model for VHQ 2.0 in one place.
VHQ 2.0 is the working name (Dom, 2026-12-13) for the version of Volunteer HQ with no spreadsheet, its own messages, and panels fitted to a campaign's steps.
Primitive contracts and later designs are written against it.
Written 2026-12-13. It changes nothing in the current app or the current campaign.
Section 2 holds what Dom decided. Section 9 holds what is only assumed.
The evidence is in the five other documents in this folder, listed in section 11.

## 1. What it is for

The aim is to fit Volunteer HQ to an organization's needs much faster.

1. The campaign establishes its workflow. The steps are theirs.
2. Plateworks fits panels into each step, once, at set-up. A panel is a piece of interface with one job and a known set of data.
3. It is finalized. The organizers learn it once, and the structure stays put.
4. A planned addition is allowed during the campaign, such as switching on a step the campaign has found it needs. The core status words are locked once the campaign is live, so early and late records stay comparable.

A later version might let organizers do some of the fitting. This model does not design for that and does not rule it out.

## 2. Decisions (Dom, 2026-12-13)

| Decision | In Dom's words or by his answer |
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

The 12 steps the campaign settled on, and how they map to these, are in `docs/primitives/step-panel-map.md` Part A.

## 4. The three rules

1. **Ask only when the answer is needed.** An address is asked for when a drop-off is chosen, not at sign-up.
2. **One conversation where a person is needed.** A call does the welcome, the check and the hand-off plan together.
3. **The person who receives confirms.** Signed sheets coming back to the campaign count as received only when the receiver says so.

## 5. The things

A "thing" is what a panel shows or changes. These replace the 19 objects carded in `docs/primitives/object-map.md`.

| Thing | What it is | Replaces |
|---|---|---|
| Person | Anyone the campaign works with. Volunteer and runner are roles. | Person |
| Place | Where shifts or hand-offs happen. | Place, Event, Drop spot |
| Opening | A place and a time with room, before anyone commits. | Shift |
| Commitment | A person, a day, and in time a place. It grows from soft to firm to done, and carries its result. | Booking, Shift report |
| Hand-off | A count of something moving from one named person to another. It is planned, then done. | Sheet stack, Sheet run, Sheet handoff, Sheet ask |
| Step | Whose move it is, the words to say, and the one action that finishes it. | Message, Message template, Needs-you item |
| Goal | The target, the dates, and the counts that move it. | Petition goal, Signature check |
| Workspace | The campaign's settings, its team, and undo. | Campaign, Team member, Change |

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
| Status words | The words of each message |
| Each message's mode | Goal numbers and dates |
| Campaign-specific fields | Any record, through an override |

This split is the lead session's reading of the meetings. Dom has not ruled on it, except for one point (2026-12-13): a planned addition, such as switching on a step, may be made by Plateworks during the campaign, and the core status words are locked once live.

## 9. Assumed until Dom says otherwise

Dom accepted the steps in section 3. The items below are recommendations from the evidence, not his decisions. Contracts may use them and must mark them as assumed.

1. **A soft commitment may have a day and no place yet.** From `docs/primitives/nuance-ledger.md` Part D, case M18.
2. **A hand-off has a kind** (blank stock, a volunteer's sheets, back for correction) **and can span several commitments.** Cases M40, M43 and M56.
3. **The goal takes counts from outside sources and holds verification batches.** Cases M57 and R39.
4. **Rule 3 is strict for signed sheets returning to the campaign. A blank-sheet drop-off may close on the courier's word, with a way for the volunteer to say the sheets have not come.** Case R25.
5. **Place and Event merge into one Place**, with regular and one-time kinds. From `docs/primitives/object-map.md` Part I, decision 1.
6. **Words:** Campaign for the workspace, Team member for signed-in staff, Group only for a volunteer tag; commitment states Tentative, Confirmed, Rescheduled, Cancelled, Declined; attendance Went and No-show; Volunteer Scheduling Page, Sign-up link, Onboarding form. From `docs/primitives/object-map.md` Part I, decisions 3, 4 and 8.
7. **Two levels of priority, on a place and on a single opening, both set in the app.** Decision 5 there.
8. **Every hardcoded name, phone number, email domain and ward becomes a setting.** Decision 6 there.
9. **Seven things are dropped from the first version**, among them print-your-own sheets and the unused runner pool. From `docs/primitives/nuance-ledger.md` Part E.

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
