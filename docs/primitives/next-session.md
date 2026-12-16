# VHQ 2.0: where the work stands, and what comes next

## 1. How to read this

This is the handoff from the session of 2026-12-13 that planned VHQ 2.0.
Read it first when you pick this work up, in Claude Code or in Antigravity.
It is a snapshot. When the work moves on, replace it; do not append to it.

VHQ 2.0 is the working name for the version of Volunteer HQ with no spreadsheet, its own messages, and panels fitted to a campaign's steps.
Nothing here changes the current app or the current campaign. The structure lock holds until 2027-01-03.

## 2. Where everything is

All of it is on one branch, `claude/agy-primitives-c141-write-principles`, pushed to GitHub on 2026-12-13 as a backup.
It holds documents only. No pull request is open and nothing is merged to main.

Read in this order:

| Order | Document | What it gives |
|---|---|---|
| 1 | `docs/primitives/model.md` | The model on one page: the decisions, the steps, the things, where special cases live, and what is still assumed. |
| 2 | `docs/vhq-2/principles.md` | 16 first principles from the campaign staff's 16 recorded meetings, read in full. Section 7 lists 14 gaps in the model. |
| 3 | `docs/primitives/development-system.md` | How work moves: Local, Sandbox, Live; preview before main; Release, Change, Task. |
| 4 | `docs/vhq-2/cases.md` | 472 things the app must do, written with no reference to the old code. |
| 5 | `docs/primitives/nuance-ledger.md` | 154 special cases and where each lives in the model. |

The evidence behind them: `docs/primitives/interface-inventory.md`, `docs/primitives/primitive-evidence.md`, `docs/primitives/object-map.md`, `docs/primitives/step-panel-map.md` and `docs/primitives/case-sources.md`.

The folder `docs/vhq-2/` is the brief. Only that folder crosses to the new repository. Keep it free of old file names, old screen names and any mention of the spreadsheet.

## 3. What is decided

These are the owner's decisions made on 2026-12-13. The exact words are in `docs/primitives/model.md` section 2 and `docs/primitives/development-system.md` section 9.

1. The campaign sets its steps. Plateworks fits panels into each step at set-up, and then it is finalized.
2. Organizers doing the fitting themselves is possible in a later version. It is not designed for now.
3. VHQ 2.0 has no spreadsheet.
4. VHQ 2.0 sends its own messages, with manual copy, draft or auto send set for each step.
5. The workflow is six core steps plus two optional ones: sign up and screen, and verify.
6. Planned additions are allowed during a campaign. The core status words are locked once it is live.
7. The name is VHQ 2.0, for now.
8. VHQ 2.0 gets a new repository and is built without looking at the old code.
9. GitHub issues are the register. One issue is one Change, and its number is the Change number.
10. The owner walks the Sandbox before the first releases, from a written list.
11. The Release, Change and Task labels are in use now, for this work only.
12. Stay in code and documents, with no screenshots or visual design, until each primitive's role is defined.

On 2026-12-14 the owner answered the 19 open decisions gathered from the principles, the model's assumed items, the cases marked Ask or Drop?, and the ledger's Part E. Most took the recommendation. Three changed it: how strict receipt is and whether the public finder sends a code are now set-up Switches, chosen by a campaign's care and size; the app is the onboarding form, and a spreadsheet appears only as an export; staff sign-in will use a stronger method than Google-only sign-in. The answers are in `docs/primitives/model.md` section 2, and its section 4 now holds the rules every panel obeys.

## 4. What is open

For the owner to decide, in `docs/primitives/model.md` section 9:

1. The staff sign-in method, before the Workspace contract.
2. The rest of the set-up versus day-to-day split in section 8, and whether a campaign switcher is needed before a second campaign.

Known faults in the documents, not yet fixed:

1. About 68 cases still hold more than one behaviour. The longest lists nine time limits in one sentence.
2. About 15 cases describe the old app's screens, such as a board with seven stops. They need rewording to a behaviour, or dropping.
3. Thirteen of the 16 principles are rated strong. That is generous. Several hold three ideas in one sentence and could be split.
4. The Carry? column in `docs/vhq-2/cases.md` still shows Ask and Drop? on 29 cases. The answers are in `docs/primitives/model.md`; update each case while writing the contract it belongs to.

## 5. What comes next

Changed 2026-12-15 (Dom): build one working path first, before any panel contract. The brief is `docs/vhq-2/brief.md`, and the cases are `docs/vhq-2/day-one.md`. The order below is kept as history.

In this order:

1. Done 2026-12-14: the open decisions went to the owner as one list, and `docs/primitives/model.md` holds the answers.
2. Write contracts for the five most-used panel kinds: the form, the list, the message, the single record and the calendar. A contract is one page: the panel's one job, the things it can show, the data it needs, its states, its actions, where it may be placed, how an organizer does it for a volunteer, and what it never does. Contracts go in `docs/vhq-2/` and name no old code. Clean up the cases for each panel while writing its contract.
3. Prove the contracts on one step: fit it on paper, then check it against the ledger's and the cases page's entries for that step.
4. Write contracts for the other ten panel kinds.
5. Create the new repository. Its first Change sets up the preview branch, the checks, the labels and the made-up campaign, before any feature.
6. Build one thin path: one made-up volunteer through all six core steps on the Sandbox.

## 6. How to work on this

1. Take a Change number first: open a GitHub issue in the repository you are working in. Changes 139 (the cases) and 141 (the principles) are the first two. Their issues are still open.
2. Start from the branch in section 2 until it is merged.
3. Workers: Gemini Neon, high, for prose and design thinking; Gemini Hydrogen, high, for mechanical work. Gemini workers can read Granola by themselves.
4. Meeting evidence stays out of the repository. Roles only, no names, nothing personal, and short quotes. The three readers' notes from Change 141 are kept outside the repository and may be cleaned up; the transcripts in Granola are the source.
5. Ask the owner before pushing a branch, opening a pull request or merging. A merge to this repository deploys to Live.
6. Reports to the owner have three parts: just finished, being worked, needs you.
