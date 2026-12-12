# Shifts Status build: plan

_Historical record (2026-12-09): superseded in part on 2026-12-11: the workbook `Problems` tab became `Needs Attention` and the `Volunteer HQ` menu (including `Repeat last week`) was removed (see `docs/decisions.md`)._

Spec: `docs/superpowers/specs/2026-12-09-shifts-status-build-design.md`. Branch: `claude/status-build-563e18`, based on PR #85's branch `claude/pi-vhqgran-areafirst`. The Apps Script is a separate project, pushed with clasp; its repo is outside this one.

**Gate:** passed. Dom approved the spec on 2026-12-09, with K and L renamed.

## Who does what

| Step | Owner |
|---|---|
| B1. App: status words, Emails sent, Caller gone, `STATUS_OVER`, Pencil in, the person words, one reminder in Messages, optional templates | pi worker `status-app` (deep) |
| B2. App: Sheet log renames, no write to E, Delivery instructions, `stages.ts`; Places Start time and End time | pi worker `status-sheetlog` (deep) |
| B3. Email script in this repo (`apps-script/emails/Core.js`, `Main.js`, `tests/appsScript/`): held and confirmed rules, Emails sent as the record, `emailsConfirmMoves`, the merged reminder, renamed Sheet log headers | pi worker `status-emails` (deep) |
| B3b. Workbook script project (`Code.js`): `onEdit` runs the confirmation move, `reopenCancelledSpot_` and Repeat last week blank Emails sent, `jumpToEmail_` | pi worker `status-code` (standard), in the script repo |
| B4. Script: `SetupCopy.js` writes Start time and End time | this session, after the ward session's clasp push and a pull |
| B5. Review each diff; merge B1 and B2 (the test fixtures overlap); `npm test`, `npm run check`, `npm run build`; the script's tests; log the output | this session |
| B6. Docs: `docs/decisions.md`, `docs/handbook.md`, the email-sender runbook and spec, `docs/README.md` | this session |
| B7. Tell the self-scheduler session the values have landed | this session |

Workers run with `WORKER_ENGINE=pi`, parent name `status`, per `docs/runbooks/pi-workers.md`. Each task file stands alone and names its files, its tests, and what done looks like.

## Done for the build

- B1 to B4 merged on this branch and in the script repo, with tests for: every status word read and written; the confirmation move (stack match, Tentative only, future only, no Stack ID left alone); chips as the record (a chip blocks, a cleared chip resends, Off writes a "not sent" chip, the baseline writes chips); the merged reminder to all held; no You're booked for Tentative; E never written; the new stage words.
- `npm test`, `npm run check` and `npm run build` pass, and the output is in the session log.
- Nothing pushed, merged or clasp-pushed without Dom's yes.
- Every removed feature leaves no code, test, fixture, type or doc mention behind (rule in `CLAUDE.md`). What stays for the changeover carries a dated TODO naming live step 15.

## Live steps, in order (each needs Dom's yes)

Rule: a renamed or removed header goes into the sheet only after the app that reads the new name is live (Netlify `ready`). Aliases make the app read both names, so the app goes first and the sheet second.

1. **Check the mail paths.** All Shifts email modes are Off, and no email trigger (`onEditEmails`, `runEmails`) is installed (they go in Dec 10). The Welcome and copy triggers are present and expected. Confirm both before any edit.
2. **Snapshot** the workbook (`vhq-snapshot save`), and again before any multi-range step.
3. **App ships.** Push this branch into PR #85 (after messaging the other three sessions and rebasing on what they pushed); Dom merges; Netlify `ready`.
4. **Migrate the old status words** in Shifts H. Asked becomes Tentative. Confirmed becomes "Confirmed with sheets" when its stack has Delivered on filled or it has no stack, and "Confirmed, sheets scheduled" when the stack has only a scheduled date. There is no hold for Lea: every row converts by this rule. Done 2026-12-10 by the parent session (D9-21): 22 rows Confirmed to "Confirmed with sheets", the list regenerated with vhq_tonight.py status.
5. **Shifts H**: the new dropdown, the colour rules, the H1 note.
6. **Shifts I**: clear Reached and Left message, rename to Emails sent, chip validation, the I1 note. The chips (multi-select) are set in the Sheets UI: the API has no multi-select setting.
7. **Script ships**: `clasp pull`, commit, `clasp version`, `clasp push`, from the script folder's main at f9a6026 (195 tests: the ward fix plus the status Code.js and the new Emails files). One push at a time across sessions; the ward session's push goes first if it is ready.
8. **Formulas**: Home A36, Calendar data A2, Problems H4. The "Picked up" message edits on Problems are required, not optional.
9. **Sheet log**: the header renames (E, G, I, M, K, L; H stays Delivered on), the new Delivery instructions column after G, the notes, then B1, the B colour rules, Home A156, Home 2 D10 and E10, Home B156:B185 colour rules. Then a check that J, N, Home A125 and A148 still compute (an insert moves letters).
10. **Places**: insert Start time and End time, copy each place's Hours into them, then turn Hours into the joining formula. Check the app reads every event's time afterwards.
11. **Email templates**: merge the two reminder rows into one (reminder-confirmed's text under the reminder key); the rest of the template audit is work plan step 9.
12. **The "sends email" fill** on the five header cells, and its colour key entry: #9a3412 with white text (approved).
13. **Developer Decoded** text.
14. **Verify**: read the workbook with the app (no problems listed for unknown status or missing header); run the script's run once by hand with every mode Off and check that it writes only "not sent, Off" chips and moves only what it should.

15. **Changeover cleanup** (Dom, 2026-12-09): one commit, right after steps 4 to 11 and D9-34, deletes what was kept only for the changeover, each marked in code with a dated TODO naming this step: the old Sheet log header aliases, the readers of Asked and plain Confirmed (app and email script), the readers of "Wants one" and old Buddy names, and the script's old-header fallbacks (Plan to deliver, Deliver to, Day-before call). It ships like step 3 and step 7. App side done 2026-12-10 (D9-36); the email script's markers go with that script's session.

Steps 5 to 13 run in one sitting, after step 3 and step 7 are both live. Turning any email mode on is not in this plan.
