# The development system for VHQ 2.0

## How to read this

This page is a draft of how VHQ 2.0 is built, checked and released.
VHQ 2.0 is the working name (Dom, 2026-12-13) for the version of Volunteer HQ with no spreadsheet, its own messages, and panels fitted to a campaign's steps.
It exists so that Claude Code, Antigravity and people all work the same way, and so that nothing reaches Live until it is ready.
Written 2026-12-13 as a draft for Dom. It changes nothing in the current app, the current campaign or the structure lock.
Section 8 lists what each rule fixes, from the last two weeks of records. Section 9 lists what Dom still has to decide.
The model this system builds is in `docs/primitives/model.md`.

## 1. The three places

There are three places, and these are their only names.

| Place | What it is | Branch | Data | Messages |
|---|---|---|---|---|
| Local | A copy on one machine, for building. | A change's own branch | Made-up | Never sent |
| Sandbox | The preview. It always shows what the next release will be. | preview | Made-up, in its own database | Sent only to addresses on an allow-list |
| Live | What the campaign uses. | main | Real | Sent |

Rules:

1. Real volunteer data exists only on Live.
2. One script builds a complete made-up campaign for Local and Sandbox. It covers the special cases in `docs/primitives/nuance-ledger.md`, so the same data serves tests, demos and walkthroughs.
3. Sandbox and Live never share a database, a key or a sender address.

## 2. How a change moves

1. **Take a number.** Every piece of work is a Change and gets the next number from the one register (section 3).
2. **Build on its own branch,** started from the latest preview branch. One writer for each Change.
3. **Open a pull request into preview.** The fast checks run by themselves (section 4).
4. **Merge to preview.** The Sandbox updates. Nothing on Live changes.
5. **Release.** When Dom is satisfied with the Sandbox, one pull request from preview to main carries every Change since the last release (section 5).

Nothing is merged straight to main. A fix for something broken on Live follows the same path, as a release that holds one Change.

## 3. The labels

Three levels, with fixed names. No other scheme is used for batching work.

| Level | What it is | Written | Short form |
|---|---|---|---|
| Release | Everything that goes to Live at one time. | Release 12 | R12 |
| Change | One piece of work, one branch, one pull request into preview. | Change 142 | C142 |
| Task | One step inside a Change. | Task 142.3 | C142.3 |

Rules:

1. **One counter.** Change numbers come from one shared register that hands out the next number, so two agents can never take the same one. A number is never reused or renumbered.
2. **The number goes everywhere.** The branch is named claude/c142-short-name. The pull request title starts "C142:". Commit messages, task files, reports and session-log entries name it the same way.
3. **Words for work are reserved.** Release, Change and Task mean only the above. Wave, round, tier, phase, batch, lot, slice, pass and sprint are not used to label work.
4. **Step means a step of the campaign's workflow,** as in `docs/primitives/model.md` section 3, and nothing else.
5. **Inside a document,** sections are numbered 1, 2, 3. If rows need their own names, the document says so in its first section and uses a whole word: Case 12, Question 3. Bare codes such as S-2, B23 or 2.3 are not used.
6. **A check enforces this.** It reads branch names, pull request titles and the documents for VHQ 2.0, and fails on a banned label.

The five evidence documents in this folder were written before this rule and keep their part letters and case codes.

## 4. The checks

Checks run by themselves on every pull request, on GitHub and not on Dom's Mac.

| When | What runs | Limit |
|---|---|---|
| Every pull request into preview | Types, the tests for what changed, the docs check, the label check, a scan for secrets, the accessibility check for any panel touched | About 5 minutes |
| Every release pull request into main | The full test run, the whole workflow walked end to end on the Sandbox with made-up data, the speed limits | As long as it takes |

Rules:

1. A pull request with a failing check is not merged.
2. Speed is a check: each page has a limit on database calls for one tap.
3. A panel is checked against its contract. The contract is the one authority for what a panel does. A summary in a plan or a task file is not.

## 5. A release

1. Open one pull request from preview to main, titled with the Release number.
2. It carries a release note in plain words for the organizers: what changed, and what they will see.
3. The full checks pass.
4. A person walks the changed steps on the Sandbox.
5. Dom gives a typed yes.
6. Merge. Live updates.
7. Check Live once by eye, then update the page that states what is live: the Release number, the date, the Changes in it, and each message's mode.
8. If the release changes a screen the organizers use, their walkthrough is updated in the same release.

Rules for going back:

1. A release must be safe to undo. It never removes or renames something in the database that the release before it still reads.
2. Going back to the last release is practised once before the first real release.

## 6. Rules for both agents

`AGENTS.md` is the one rules file. `CLAUDE.md` routes to it and does not restate it.

1. Take a Change number before starting. Use it in the branch, the pull request and every report.
2. Start from the latest preview branch. Never start from a stale copy.
3. Branches are named claude/c142-short-name, whichever agent makes them.
4. Hand work to another agent only after it is committed. The hand-off names the branch and the commit.
5. Worktrees live in one folder and are removed when their Change is merged.
6. Say where each change lands: Local, Sandbox or Live.
7. Reports have three parts: just finished, being worked, needs Dom.
8. No model name in any commit, pull request or file.
9. Ask Dom before pushing a branch, opening a pull request, or merging.

## 7. The records

| Record | Where | Rule |
|---|---|---|
| Decisions | `docs/decisions.md` | Each has the date, Dom's words, and the Change it belongs to. Other notes point here. |
| What is live | One page, updated by each release | Never updated from memory. |
| A document's status | One word from a fixed list: Draft, Approved, Built, Live, Retired | At the top of the document. |
| Secrets | The login Keychain and the host's settings | Never in a file. Each key has a rotation date on record. |

## 8. What each rule fixes

From the repo's history and the session log, 2 to 13 December 2026.

| What happened | Rule |
|---|---|
| 131 pull requests merged to main in 12 days, and each one deployed to Live. | Section 2: changes merge to preview. Section 5: a release is one deliberate step. |
| The made-up-data copy arrived on 11 December. Before it, tests with made-up volunteers ran on Live. | Section 1: the Sandbox has its own data from the first day. |
| No checks ran on GitHub. The full test run took about 23 minutes behind one shared lock, and sessions queued. | Section 4: checks run off the Mac, with a fast set and a full set. |
| At least ten labelling schemes are in the documents and pull request titles. | Section 3. |
| Screens reached code through a spec, a plan and a brief, and no review opened the mockup. | Section 4, rule 3. |
| A document quoted a message setting two days after it had changed. Branches sat unpushed for days. | Section 5, step 7, and section 7. |
| 144 worktrees and 234 local branches, and a working folder 539 commits behind. | Section 6, rules 2 and 5. |
| One agent's branches skipped the prefix. A hand-off arrived before its commit. | Section 6, rules 3 and 4. |
| One tap ran 45 to 75 database calls, found after volunteers felt it. | Section 4, rule 2. |
| A service account key was exposed. | Section 7 and the scan in section 4. |
| The organizers' walkthrough fell behind the screens. | Section 5, step 8. |

## 9. For Dom to decide

Each has one recommendation.

1. **A new repository, or this one?** Recommended: a new one. Benefit: the system above is in place before the first line of code, and the current app stays untouched through the campaign. Cost: setting up hosting and a database again. Risk of sharing this one: the old history, branches and habits come along.
   **Decided (Dom, 2026-12-13):** A new repository. "I think we should approach it without looking at the old code, so we can focus on the primitives work freshly."
2. **What is the register?** Recommended: GitHub issues in the new repository. One issue is one Change, and its number is the Change number. Benefit: GitHub hands out numbers one at a time, so both agents stay in step with no file to fight over. Cost: one more place beside Basecamp. Risk of a file in the repo: two agents take the same number on two branches.
   **Decided (Dom, 2026-12-13):** "Makes sense." GitHub issues are the register.
3. **Who walks the Sandbox before a release?** Recommended: Dom for the first releases, with a written list of what to walk taken from the changed steps. Benefit: one clear owner of "satisfied". Cost: Dom's time at each release. Risk of leaving it open: a release goes out on passing checks alone.
   **Decided (Dom, 2026-12-13):** "Sounds good." Dom walks the Sandbox before the first releases, from a written list.
4. **Adopt the labels now, in this repo?** Recommended: yes, for the primitives work only, starting with its first pull request. Benefit: the habit is formed before the new app starts. Cost: none for the live campaign. Risk of waiting: the contracts add more improvised labels.
   **Decided (Dom, 2026-12-13):** "Sounds good." The labels start now, for the primitives work only. In this repository the counter is shared with pull requests, so the first Change is about Change 138. In the new repository the count starts at 1.

To confirm before building, because the lead session is not sure:

- Whether the host gives each pull request its own copy of the Sandbox database, or whether pull request previews must share one.
- Whether the GitHub plan in use has enough minutes for the full test run at each release.
