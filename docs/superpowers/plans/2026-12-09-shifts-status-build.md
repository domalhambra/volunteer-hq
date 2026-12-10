# Shifts Status build: plan

Spec: `docs/superpowers/specs/2026-12-09-shifts-status-build-design.md`. Branch: `claude/status-build-563e18`, based on PR #85's branch `claude/pi-vhqgran-areafirst`. The Apps Script is a separate project, pushed with clasp; its repo is outside this one.

**Gate:** nothing below starts until Dom says yes to the spec, including the Sheet log header names (spec section 4) and Dom's answers of 2026-12-09 (the Pencil-in lapse goes; Off still marks as done).

## Who does what

| Step | Owner |
|---|---|
| B0. Edit `shape.ts` (aliases, optional headers) by hand, so no two workers touch it | this session |
| B1. App: status words, Emails sent, `STATUS_OVER`, Pencil in, the person words, one reminder in Messages, optional templates | pi worker `status-app` |
| B2. App: Sheet log renames, no write to E, Delivery instructions, `stages.ts`; Places Start time and End time | pi worker `status-sheetlog` |
| B3. Script: held and confirmed rules, Emails sent as the record, `emailsConfirmMoves` and its three callers, merged reminder, `jumpToEmail_`, `reopenCancelledSpot_` | pi worker `status-script` |
| B4. Script: `SetupCopy.js` writes Start time and End time | `status-script`, after the ward session's clasp push and a pull |
| B5. Review each diff; merge B1 and B2 (the test fixtures overlap); `npm test`, `npm run check`, `npm run build`; the script's tests; log the output | this session |
| B6. Docs: `docs/decisions.md`, `docs/handbook.md`, the email-sender runbook and spec, `docs/README.md` | this session |
| B7. Tell the self-scheduler session the values have landed | this session |

Workers run with `WORKER_ENGINE=pi`, parent name `status`, per `docs/runbooks/pi-workers.md`. Each task file stands alone and names its files, its tests, and what done looks like.

## Done for the build

- B1 to B4 merged on this branch and in the script repo, with tests for: every status word read and written; the confirmation move (stack match, Tentative only, future only, no Stack ID left alone); chips as the record (a chip blocks, a cleared chip resends, Off writes a "not sent" chip, the baseline writes chips); the merged reminder to all held; no You're booked for Tentative; E never written; the new stage words.
- `npm test`, `npm run check` and `npm run build` pass, and the output is in the session log.
- Nothing pushed, merged or clasp-pushed without Dom's yes.

## Live steps, in order (each needs Dom's yes)

Rule: a renamed or removed header goes into the sheet only after the app that reads the new name is live (Netlify `ready`). Aliases make the app read both names, so the app goes first and the sheet second.

1. **Check the mail paths.** All Shifts email modes are Off, and the triggers are not installed (they go in Dec 10). Confirm both before any edit.
2. **Snapshot** the workbook (`vhq-snapshot save`), and again before any multi-range step.
3. **App ships.** Push this branch into PR #85 (after messaging the other three sessions and rebasing on what they pushed); Dom merges; Netlify `ready`.
4. **Migrate the old status words** in Shifts H. Asked becomes Tentative. Confirmed becomes "Confirmed with sheets" when its stack has In use since filled or it has no stack, and "Confirmed, sheets scheduled" when the stack has only a scheduled date. Lea checks the list before it is written.
5. **Shifts H**: the new dropdown, the colour rules, the H1 note.
6. **Shifts I**: clear Reached and Left message, rename to Emails sent, chip validation, the I1 note.
7. **Script ships**: `clasp pull`, commit, `clasp version`, `clasp push`. One push at a time across sessions; the ward session's push goes first if it is ready.
8. **Formulas**: Home A36, Calendar data A2, Problems H4.
9. **Sheet log**: the header renames (E, G, H, I, M, and K and L if Dom agrees), the new Delivery instructions column after G, the notes, then B1, the B colour rules, Home A156, Home 2 D10 and E10, Home B156:B185 colour rules. Then a check that J, N, Home A125 and A148 still compute (an insert moves letters).
10. **Places**: insert Start time and End time, copy each place's Hours into them, then turn Hours into the joining formula. Check the app reads every event's time afterwards.
11. **Email templates**: merge the two reminder rows into one (reminder-confirmed's text under the reminder key); the rest of the template audit is work plan step 9.
12. **The "sends email" fill** on the five header cells, and its colour key entry.
13. **Developer Decoded** text.
14. **Verify**: read the workbook with the app (no problems listed for unknown status or missing header); run the script's run once by hand with every mode Off and check that it writes only "not sent, Off" chips and moves only what it should.

Steps 5 to 13 run in one sitting, after step 3 and step 7 are both live. Turning any email mode on is not in this plan.
