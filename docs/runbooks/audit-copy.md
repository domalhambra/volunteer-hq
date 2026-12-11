# Volunteer HQ (audit): build, check and reset the audit copy

Status: current. Nobody has followed it yet. The first run is plan tasks 9 to 11.

Use this runbook to make **Volunteer HQ (audit)**, the copy of the live workbook that holds only made-up rows. You'll also use it to keep that copy safe while audit cases run, and to roll out the recipient guard to live later.

- The design is in `docs/superpowers/specs/2026-12-11-test-copy-design.md`, and the build plan is in `docs/superpowers/plans/2026-12-11-audit-copy-builder.md`.
- The code is in `apps-script/audit-builder/`, plus the recipient guard in `apps-script/welcome/` and `apps-script/emails/`.
- The audit cases are in `docs/audit-failure-modes.md`.

**Who runs it.** A Claude Code session runs every step, as Dom's personal Google account, in Chrome, the Apps Script editor and clasp. Dom does two things only:

- He clicks Allow on Google's permission screens. Those steps are marked **Dom: Allow**.
- He says go before anything touches live. Those steps are marked **Dom: go-ahead**.

## Rules

- **Mail.** No email, draft, form receipt, sharing notice or comment notice may reach anyone but Dom. The guard lets a copy mail only the addresses on its hidden `Audit settings` tab: Dom's HEY address, and Dom's Gmail for failure alerts.
- **Data.** No real name, phone, email or address goes into the copy after the clean, the test app, a log, the repo, the audit table or a screenshot.
- **Logs.** Write down only tab names, column letters, row numbers and counts. This covers the build log, the audit table, commits and chat.
- **Live.** Nothing here writes to the live workbook or its script. The one exception is the guard rollout at the end, and only with **Dom: go-ahead**.
- **Secrets.** Workbook, form and script IDs and Dom's addresses are Script Properties or Keychain values. They never go in a file in the repo or in chat.
- **Fail closed.** If a check fails or an output looks wrong, stop. Do not install triggers on a copy that has not passed checkSafety.

## What you need

- Dom's personal Google account, signed in to Chrome. It must be an editor on live.
- clasp, signed in as that account.
- The clasp backup of live's script at `~/Backups/volunteer-hq/script`.
- The test app at `https://plateworks-volunteer-hq-audit.netlify.app`. Its Netlify site, Neon `audit` branch and `vhq-audit` service account are in spec section 8. Its Keychain items are named `vhq-audit-*`.
- A Drive folder in Dom's account to hold audit copies. It is not shared with anyone.

## Part 1: Set up the builder (once)

The builder is a standalone Apps Script project owned by Dom's account. It is not bound to any workbook, and it is not live's script.

1. Copy `apps-script/audit-builder/` to `~/Backups/volunteer-hq/audit-builder/`. Never create a `.clasp.json` inside the repo.
2. In that folder, run `clasp create --type standalone --title "Volunteer HQ audit builder"`, then `clasp push`.
3. Open the project. In Project Settings, under Script Properties, add these five. Take the values from the Keychain or from Dom, and never paste them into chat:

   | Property | Value |
   |---|---|
   | `liveSpreadsheetId` | live workbook's ID |
   | `auditFolderId` | the audit folder's ID |
   | `auditSendAs` | Dom's personal Gmail |
   | `auditRecipient` | Dom's HEY address |
   | `auditServiceAccount` | the `vhq-audit` service account's email |

   Build writes the sixth property, `auditCopyId`, itself.
4. Run `previewClean`. **Dom: Allow** on the builder's permissions (Sheets, Drive, Forms).
5. Read the log. previewClean only reads live. Continue only when all three of these hold:
   - **No `unknown` tabs.** An unknown tab is a tab on live that the builder doesn't know. Add it to `AUDIT_CLEAN_TABS` or `AUDIT_KEEP_TABS` in `apps-script/audit-builder/Core.js` in a reviewed commit, push it again, and rerun.
   - **No `kept tab refused cell` lines.** A kept tab holds a real address or phone. Ask Dom what to do.
   - **The Sheet log `ID` formula matches what the made-up rows assume** (`stackIdFor` in `apps-script/audit-builder/Rows.js`). If it differs, change Rows.js in a reviewed commit.

## Part 2: Build a copy

1. Back up live's script first: `clasp pull` in `~/Backups/volunteer-hq/script`, then commit there if anything changed. A copy carries live's script as it is now, so the backup must match it.
2. Run `build`. It:
   1. stops before copying if live has an unknown tab;
   2. renames any older `Volunteer HQ (audit)` in the audit folder to `Volunteer HQ (audit, old <date>)` (it never deletes);
   3. copies live into the folder as `Volunteer HQ (audit)`, and saves its ID as `auditCopyId`;
   4. checks that the copied Onboarding form belongs to the copy and not to live, renames it `Onboarding form (audit)`, stops it accepting responses, and deletes the responses it carried;
   5. clears every typed cell and note from row 2 down on the clean tabs, leaving formulas and spilling columns alone;
   6. sets `send as` to Dom's Gmail and every `... mode` row to `Off` on Email templates;
   7. adds the hidden `Audit settings` tab with Dom's two addresses;
   8. fills People, Shifts, Places, Availability and Sheet log with made-up rows;
   9. runs checkSafety.
3. Read the summary line. It must say `checkSafety ok`. If it says `unsafe`, stop: read the `checkSafety failure` lines (tab, row and kind), fix the cause, and build again. An unsafe copy gets no triggers.
4. Write the copy's ID and the form's ID in the build log, at `~/Backups/volunteer-hq/audit-builds.md`, not in the repo.

## Part 3: The checklist after a build

Do these in order, all of them, before any audit case.

1. **No triggers yet.** Open the copy, then Extensions, then Apps Script. Confirm that the Triggers page is empty.
2. **The code is live's.** `clasp pull` the copy's script into a new folder, `~/Backups/volunteer-hq/audit-copy-script/`. Diff it against `~/Backups/volunteer-hq/script`. The two should be the same. If they differ, live changed since the backup: stop, back up live (Part 2, step 1) and rebuild.
3. **Push the guard into the copy, and only the copy.**
   1. Open `.clasp.json` in that folder. Confirm its `scriptId` is not live's script ID. This is the only thing that stops this push from landing on live.
   2. Overwrite only these four files from the repo:

      | Repo file | File in the copy |
      |---|---|
      | `apps-script/welcome/Core.js` | `WelcomeCore.js` |
      | `apps-script/welcome/Main.js` | `WelcomeMain.js` |
      | `apps-script/emails/Core.js` | `EmailsCore.js` |
      | `apps-script/emails/Main.js` | `EmailsMain.js` |

   3. Keep the copy's own `appsscript.json`, `Code.js` and setup copy files as they are.
   4. Diff, then `clasp push`. The diff should show only the guard changes.
4. **Script Properties are empty.** Check them in the copy's Project Settings. Do not add `liveSpreadsheetId` to a copy, ever. That one property is what makes a script behave as live.
5. **The form.** Open `Onboarding form (audit)` in Google Forms, then:
   - set responders to restricted, with Dom's account only (if the account type doesn't offer this, leave the form unpublished except during a form case, and never share its link);
   - turn off "Send responders a copy";
   - turn off email notifications for new responses;
   - leave "Accepting responses" off, and turn it on only during a form case.
6. **No comments.** Open the comments panel on the copy. It should be empty: a copied mention could notify Dennis or Lea.
7. **Sharing.** The copy is shared with nobody yet, and link sharing is Restricted.
8. **Name a version.** File, then Version history, then Name current version: `clean <date>`.
9. **Install the triggers, as Dom's account.**
   1. In the copy's Apps Script, run `installTriggers` (in WelcomeMain). It runs Welcome and, through it, the shift emails. **Dom: Allow.**
   2. From the copy's Volunteer HQ menu, turn on the Onboarding form copy (`scMenuTurnOn`). **Dom: Allow** if asked.
   3. Do not run `installEmailTriggers`. The Welcome triggers already run the shift emails.
10. **The triggers are Dom's.** On the Triggers page, every trigger's owner must be Dom's account. The builder can't see another project's triggers, so this check is done by hand.
11. **The address check.** In the copy's Script Properties, set `addressCheckOn` to `yes` (see `docs/runbooks/workbook-email-sender.md`).
12. **The test account is not on live.** Open live's Share dialog and confirm the `vhq-audit` service account is not listed.
13. **Share the copy with the test app.** Share it with the `vhq-audit` service account as an editor, with "Notify people" unticked.
14. **Connect the test app.**
    1. Sign in on the test site as operator.
    2. Make one group and add Dom as organizer.
    3. Connect the copy on `/home/connect`, and turn on sync.
    4. Wait for the app to fill Web app links on People. That takes up to a few minutes.
15. **Check safety again.** In the builder, run `checkSafety`. It must log `checkSafety ok`.
16. **Prove the guard.** The first timed run has already baselined every row that was at Onboarding call done.
    1. Set `welcome mode` to `Draft`.
    2. Set the HEY-address volunteer's Status to Onboarding call done. Within five minutes, expect one draft to the HEY address, and a run log of `0 held`.
    3. Do the same for a made-up `@example.com` volunteer that has a Web app link. Expect a log line naming its row with `recipient not allowed on this copy`, and no draft.
    4. Set `welcome mode` back to `Off`. Delete the draft, undo both Status edits, and run `checkSafety(false)`.
17. **Check chips by eye.** Chip and multiple-selection settings on dropdowns can't be read by a script. Compare a few dropdown columns on People and Shifts with live by eye.
18. **Name the reset point.** Name a second version, `clean + app <date>`, and write its time in the build log. Resets restore the Neon `audit` branch to this time.
19. **Check drift.** Run `checkDrift`. Both lists must be empty.

## Part 4: Before each audit session

1. **Check drift.** Run `checkDrift`.
   - **Live has, the copy does not:** live changed. Rebuild (Part 2, then Part 3) before recording any result.
   - **The copy has, live does not:** a change was proven on the copy but not pushed. Push it to live (Part 7) or drop it before rebuilding.
2. **Diff the scripts.** `clasp pull` live's script and diff it against the backup. Chips and dropdown settings are checked by eye, as in Part 3 step 17.
3. **Check the mail paths.** Read the copy's Triggers page and Script Properties, and confirm the mail-path table in spec section 7 still holds.
4. **Check safety.** Run `checkSafety(false)`. It must log `checkSafety ok`.

## Part 5: Run a case

Each case is a row in `docs/audit-failure-modes.md`.

1. Start from the `clean + app` version. If the last case changed anything, reset first (Part 6).
2. Make the one edit the case describes, in the copy, in Chrome or with the Sheets connector.
3. Wait one app read (one minute) and one timed script run (five minutes).
4. Record what the sheet, the scripts and the app did, and whether any email went. Dom checks HEY. Record tab, column and row only, never a value.
5. Reset (Part 6).

For a form case:

1. Turn "Accepting responses" on for the case only, and answer with a made-up `@example.com` address. Use the HEY address only when the case needs a Welcome email.
2. Turn "Accepting responses" off again before resetting.

## Part 6: Reset between cases

1. If the case touched the app, stop the group's sync on the test site.
2. Restore the `clean + app <date>` version: File, then Version history, select it, then Restore. Triggers survive, because they belong to the script project.
3. Restore the Neon `audit` branch to the time in the build log, from the branch's own history. Never restore it from its parent: the parent is live's `production` branch, and that would copy live rows into the test database.
4. Clean up after the case:
   - Delete any Script Properties the case wrote. Keep `emailsBaselineDone`, the Welcome baseline flag, `addressCheckOn` and the address-check cache.
   - The test site's `sync-watch` keys clear themselves on the next check.
   - Delete any drafts and test emails the case made in Dom's mailboxes.
5. Turn sync back on if you stopped it. Then run `checkSafety(false)`.

Rebuild only when checkDrift says live changed.

## Old copies

When a new copy replaces an old one:

1. Before connecting the new copy, open the old copy's Apps Script and delete all its triggers. The guard still confines an old copy's mail, but there's no reason to leave it running every five minutes.
2. On the test site, disconnect the old copy, or repoint the group to the new one.
3. Dom deletes the old copies by hand when he no longer needs them. The builder never deletes.

## Part 7: Push a proven change to live

- **Script code:**
  1. Back up live (`clasp pull`, commit, `clasp version`).
  2. **Dom: go-ahead.**
  3. Push from `~/Backups/volunteer-hq/script` only. Never push from the copy's folder.
- **Sheet changes:**
  1. Write them as a numbered change list (tab, range, what changes).
  2. Run the list on the copy first.
  3. **Dom: go-ahead**, then run it on live.
  4. Run checkDrift: both lists should be empty for that change.
- **App changes:**
  1. Point the test site's production branch at the change's `claude/*` branch.
  2. Prove the change, then point the test site back to `main`.
  3. Merge as usual.

### The recipient guard on live

Live's script does not have the guard yet. Roll it out only with **Dom: go-ahead**, in this order:

1. In live's Apps Script, open Project Settings. Add the Script Property `liveSpreadsheetId`, set to live's own ID. This needs no new permission.
2. Back up live (`clasp pull`, commit, `clasp version`).
3. Push the four guarded files from the repo to live with clasp, under their live names (`WelcomeCore`, `WelcomeMain`, `EmailsCore`, `EmailsMain`). Keep live's `appsscript.json` unchanged, so Dennis is not asked to authorize again.
4. Wait one timed run. Check that live's run log shows `0 held`, and that Welcome and shift emails behave as before.

If the code is pushed before the property is set, live holds every email until the property is set. Nothing is lost: held rows get no chip, so they go on the next run after the property is set.

## If something goes wrong

- **An email reached someone other than Dom:**
  1. Stop all triggers on the copy (delete them on the Triggers page).
  2. Tell Dom.
  3. Find the path in spec section 7 that let it through, and add the case to the audit table before building again.
- **checkSafety fails after a case:** reset (Part 6). If it still fails, rebuild.
- **The builder logs `refused: that is the live workbook`, or `refused: form is not linked to the audit copy`:** a gate worked. Check the Script Properties before running anything again.
