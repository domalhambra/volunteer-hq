# Volunteer HQ (audit): build, check and reset the audit copy

Status: current. Nobody has followed it yet. The first run is plan tasks 9 to 11. Revised 2026-12-11 after an independent review against the code.

Use this runbook to make **Volunteer HQ (audit)**, the copy of the live workbook that holds only made-up rows. You'll also use it to connect the copy to the test app, run audit cases against both, reset between cases, and roll the recipient guard out to live later.

- The design is in `docs/superpowers/specs/2026-12-11-test-copy-design.md`, and the build plan is in `docs/superpowers/plans/2026-12-11-audit-copy-builder.md`.
- The code is in `apps-script/audit-builder/`, plus the recipient guard in `apps-script/welcome/` and `apps-script/emails/`.
- The audit cases are in `docs/audit-failure-modes.md`.

**Who runs it.** A Claude Code session runs every step, as Dom's personal Google account, in Chrome, the Apps Script editor and clasp. Dom does three things only:

- He clicks Allow on Google's permission screens. Those steps are marked **Dom: Allow**.
- He says go before anything touches live, or before a copy is deleted. Those steps are marked **Dom: go-ahead**.
- He reads the emails that arrive in HEY.

## Rules

- **Mail.** No email, draft, form receipt, sharing notice or comment notice may reach anyone but Dom. The guard lets a copy mail only the addresses on its hidden `Audit settings` tab: Dom's HEY address, and Dom's Gmail for failure alerts.
- **Data.** No real name, phone, email or address may be in the copy, in its version history, in the test app's database, in a log, in the repo, in the audit table or in a screenshot.
- **Live is off limits.** Nothing here writes to the live workbook, its script, its forms or the live app. The one exception is Part 8, and only with **Dom: go-ahead**. A link in the copy that leads to live counts as touching live: never follow one, and checkSafety fails on one.
- **What to write down.** Only tab names, column letters, row numbers and counts. That covers the build log, the audit table, commits and chat.
- **IDs and addresses stay out of chat.** Workbook, form and script IDs, and Dom's addresses, live only in Script Properties, the Keychain and the build log (outside the repo). Never paste them into chat.
- **Fail closed.** If a check fails or an output looks wrong, stop. Do not install triggers on a copy that has not passed checkSafety.
- **Edits.** Make every edit that stands in for Dennis or Lea in the Sheets interface in Chrome. Use the Sheets connector only to read. An edit made through the API does not fire `onEdit` or `onEditWelcome`, so it would test the wrong thing.

## What you need

- Dom's personal Google account, signed in to Chrome. It must be an editor on live.
- clasp, signed in as that account.
- The clasp backup of live's script at `~/Backups/volunteer-hq/script`.
- A Drive folder in Dom's account for audit copies, shared with nobody.
- The test app at `https://plateworks-volunteer-hq-audit.netlify.app`. It has its own Netlify site, Neon `audit` branch and `vhq-audit` service account (spec section 8). Its Keychain items are named `vhq-audit-*`.
- In HEY, Dom's Gmail approved in the Screener. Otherwise a failure alert, or a Send-mode test email from that address, looks lost.

## Part 1: Set up the builder (once)

The builder is a standalone Apps Script project owned by Dom's account. It is not bound to any workbook, and it is not live's script.

1. Copy `apps-script/audit-builder/` to `~/Backups/volunteer-hq/audit-builder/`. Never create a .clasp.json inside the repo.
2. In that folder, run `clasp create --type standalone --title "Volunteer HQ audit builder"`, then `clasp push`.
3. Open the project. In Project Settings, under Script Properties, add the properties below. Take the values from the Keychain or from Dom.

   | Property | Value |
   |---|---|
   | `liveSpreadsheetId` | live workbook's ID |
   | `auditFolderId` | the audit folder's ID |
   | `auditSendAs` | Dom's personal Gmail |
   | `auditRecipient` | Dom's HEY address |
   | `auditServiceAccount` | the `vhq-audit` service account's email |
   | `liveMarkers` | the live app's full host, comma-separated with any other live addresses to catch. Use full hosts only: a short piece such as `volunteer-hq` would also match the test site's host and fail every check. |

   Build writes `auditCopyId` itself. checkSafety adds live's own workbook and form IDs to `liveMarkers`.
4. Run `previewClean`. **Dom: Allow** on the builder's permissions (Sheets, Drive, Forms).
5. Read the log. previewClean only reads live. Go on only when all of these hold:
   - **No `unknown` tabs.** If there are any, add each one to `AUDIT_CLEAN_TABS` or `AUDIT_KEEP_TABS` in `apps-script/audit-builder/Core.js` in a reviewed commit, push it again, and rerun.
   - **No `kept tab refused cell` lines.** previewClean first scrubs the kept tabs in memory, the way build will (the `previewClean: scrub` lines give counts by kind), and leaves formula results to the check after build. A refused cell that is still left means a kept tab holds something the scrub can't fix. Ask Dom.
   - The last line reads `previewClean: no unknown tabs, 0 refused cells after scrub`.
   - **The Sheet log `ID` formula is understood.** The app writes the Sheet log IDs, so the made-up Shifts rows leave Stack ID blank.

## Part 2: Build a copy

1. Back up live's script: `clasp pull` in `~/Backups/volunteer-hq/script`, then commit there if anything changed. The copy carries live's script as it is now.
2. Run `build`. It:
   1. stops before copying if live has an unknown tab;
   2. renames any older `Volunteer HQ (audit)` in the folder to `Volunteer HQ (audit, old <date>)`;
   3. copies live, then cleans the copy:
      - clears every typed cell and note from row 2 down on the clean tabs, leaving formulas and spilling columns alone;
      - sets `send as` to Dom's Gmail and every `... mode` row to `Off`;
      - scrubs the kept tabs: live links point to the test site, and real addresses, phones and typed names become stand-ins (spec section 5.2, step 5);
      - adds the hidden `Audit settings` tab, as the last tab;
      - fills People, Places, Shifts, Availability and Sheet log with made-up rows, each value fitted to its column's dropdown on the copy;
   4. copies the cleaned copy once more, because a copy's version history starts empty. The second copy is **Volunteer HQ (audit)**. The first is renamed `Volunteer HQ (audit, unclean <date>)`.
   5. on both copies, checks that each linked form belongs to that copy and not to live. It then renames each form, `Onboarding form (audit)` on the clean copy and `Onboarding form (audit, unclean <date>)` on the first copy, stops it accepting responses, and deletes the responses it carried;
   6. saves the second copy's ID as `auditCopyId`, and runs checkSafety on it.
3. The summary line must say `checkSafety ok`. If it says `unsafe`:
   1. Read the `checkSafety failure` lines, which give the tab, row and kind.
   2. Fix the cause.
   3. Build again.

   An unsafe copy gets no triggers.
4. **Delete the unclean copy.** The unclean copy's version history holds live's real rows. **Dom: go-ahead**, then Dom deletes `Volunteer HQ (audit, unclean <date>)` and every `Onboarding form (audit, unclean <date>)` from Drive, and empties them from the trash.
5. **Check the history.** Open `Volunteer HQ (audit)`, then File, then Version history. No revision should exist from before the build. If one does, stop and tell Dom.
6. **Check the form copies.** Every `Onboarding form (audit)` must sit in the audit folder and be shared with nobody. checkSafety fails with `form-shared` if one is shared.
7. **Check drift now.** Run `checkDrift`. It should list only the expected differences (the `Audit settings` tab and the form title).
8. Write the build in `~/Backups/volunteer-hq/audit-builds.md`, outside the repo: the date, the copy's ID, the form IDs, and the counts from checkSafety.

## Part 3: The checklist after a build

Do these in order, all of them, before any audit case.

### The script

1. **No triggers yet.** Open the copy, then Extensions, then Apps Script. The Triggers page must be empty.
2. **The code is live's.**
   1. `clasp pull` the copy's script into a new dated folder, `~/Backups/volunteer-hq/audit-copy-script-<date>/`.
   2. Diff it against `~/Backups/volunteer-hq/script`. The two should be the same.
   3. If they differ, live changed since the backup. Stop, back up live (Part 2, step 1) and rebuild.
3. **Push the guard into the copy, and only the copy.**
   1. Open .clasp.json in that folder. Confirm its `scriptId` is not live's script ID. This check is the only thing that keeps the push off live.
   2. Overwrite only these four files from the repo:

      | Repo file | File in the copy |
      |---|---|
      | `apps-script/welcome/Core.js` | WelcomeCore |
      | `apps-script/welcome/Main.js` | WelcomeMain |
      | `apps-script/emails/Core.js` | EmailsCore |
      | `apps-script/emails/Main.js` | EmailsMain |

   3. Keep the copy's own manifest, Code and setup copy files.
   4. Diff. Only the guard changes should show. Then run `clasp push`.
4. **Script Properties are empty.** Check them in the copy's Project Settings. Never add `liveSpreadsheetId` to a copy. That one property makes a script act as live.

### The form, comments and sharing

5. **The form.** Open each `Onboarding form (audit)` in Google Forms and set it up like this:
   - responders restricted to Dom's account only. If the account type doesn't offer that, leave the form unpublished except during a form case, and never share its link;
   - "Send responders a copy" off;
   - email notifications for new responses off;
   - "Accepting responses" off. It is turned on only during a form case.
6. **No comments.** Open the comments panel on the copy. It must be empty: a copied mention could notify Dennis or Lea.
7. **Sharing.** The copy is shared with nobody yet, and its link sharing is Restricted.
8. **The test account is not on live.** Open live's Share dialog and confirm that the `vhq-audit` service account is not listed.

### Triggers

9. **Install the triggers as Dom's account.**
   1. In the copy's Apps Script, run `installTriggers` (in WelcomeMain). **Dom: Allow.** Before installing anything, it runs the Welcome baseline: every People row already at Onboarding call done is marked as onboarded, so no Welcome goes to those rows.
   2. From the Apps Script editor, run the onboarding form trigger installer (`installFormTrigger` in `SetupCopyRun`). The Volunteer HQ menu was removed on 2026-12-11 (`scMenuTurnOn` is gone). **Dom: Allow** if asked.
   3. Do not run `installEmailTriggers`. The Welcome triggers already run the shift emails.
10. **The triggers are Dom's.** Every trigger on the Triggers page must be owned by Dom's account. The builder can't see another project's triggers, so this is checked by hand.
11. **Wait for the first timed run,** within five minutes. It baselines the shift emails (`emailsBaselineDone`): every shift email already due is recorded "not sent, baseline", so nothing goes out for those rows.
12. **The address check.** In the copy's Script Properties, set `addressCheckOn` to `yes` (see `docs/runbooks/workbook-email-sender.md`). After the next timed run, open the `Address check` tab. The made-up DC addresses (public buildings) should pass, and the Maryland address should be flagged. The address that doesn't exist should be flagged too, but passes until backlog row 18 is fixed.

### The test app

13. **Share the copy with the test app.** Share it with the `vhq-audit` service account as an editor, with "Notify people" unticked.
14. **Connect the test app.**
    1. Sign in on the test site as operator.
    2. On the first build only, before the group exists, write in the build log the time when the test database is empty but fully migrated. Rebuilds restore Neon to this point.
    3. Make one group, and add Dom as organizer.
    4. On `/home/connect`, connect the copy.
    5. Press Check, and wait for a good read. The counts should match the made-up rows: 40 people, 60 Shifts rows, 12 places and 10 Sheet log rows, plus 20 Availability rows only if live still has that tab (it had none on 2026-12-12).
    6. In `/settings`, set the onboarding form link to the audit form copy's address, or leave it blank. Never leave it pointing at live's form.
    7. In `/settings`, turn on sync.
15. **The app's writes.** Within a few minutes, the app fills IDs on Shifts and People, then Web app links on People, ten rows a run. It never stamps a Sheet log ID, so Sheet log rows read as `no-id` until backlog row 19 is settled. Open a few Web app links: their host must be the test site, never live. Confirm in the test site's Netlify function log that `check-workbooks` ran a read for the group.
16. **Check safety again.** In the builder, run `checkSafetyAfterCase`. It must log `checkSafety ok`.
17. **Settle, then name the reset point.**
    1. Wait until the app shows no pending writes and its last read is newer than the last sheet edit.
    2. Name a version: File, then Version history, then Name current version, `clean + app <date>`.
    3. Write the time in the build log. Every reset restores Neon's `audit` branch to this time.
18. **Check chips by eye.** Chip and multiple-selection settings on dropdowns can't be read by a script. Compare a few dropdown columns on People and Shifts with live.
19. **Check the formula tabs by eye.** Home, Highlights, Needs Attention (Problems in copies built before 2026-12-11) and Priority data should show the made-up edge cases: the double booking, the over-full shift, the shared name, and the two people with no Onboarding form on file.

### Prove the guard

The made-up row with Dom's HEY address starts as `Left message`, so the Welcome baseline leaves it alone.

20. **Draft.**
    1. Set `welcome mode` to `Draft`.
    2. Change the HEY volunteer's Status to Onboarding call done. Within five minutes, there should be one draft to the HEY address in Dom's Gmail, and the run log should show `1 drafted` and `0 held`.
    3. Change a made-up `@example.com` volunteer that is not at Onboarding call done (for example `Left message`) and has a Web app link to Onboarding call done. The log should name its row with `recipient not allowed on this copy`, and no draft should be made.
21. **Send.** Lea keeps live on Send, so prove Send too.
    1. Reset (Part 6).
    2. Set `welcome mode` to `Send`, then repeat step 20.
    3. Expect one email in HEY, a log of `1 sent` and `0 held`, and the example.com row held.
22. **Reset** (Part 6). The copy is now ready for cases.

## Part 4: Before each audit session

1. **Check how old the copy is.** Made-up dates are set from the build day, so "tomorrow" goes stale. If the copy is more than a week old, rebuild (Part 7).
2. **Check drift.** Run `checkDrift`.
   - **Live has, the copy does not:** live changed. Rebuild before recording any result.
   - **The copy has, live does not:** a change was proven on the copy but not pushed. Push it to live (Part 8) or drop it before rebuilding.
3. **Diff the scripts.** `clasp pull` live's script and diff it against the backup.
4. **Check the mail paths.** Read the copy's Triggers page and Script Properties, and confirm the mail-path table in spec section 7 still holds.
5. **Check Neon.** The reset point must still be inside the Neon project's restore window. If a deploy of the test site since the reset point ran a migration, take a new reset point (Part 3, step 17) after a reset.
6. **Check the app.** The Netlify function log shows `check-workbooks` reading the group in the last few minutes.
7. **Check safety.** Run `checkSafetyAfterCase`.

## Part 5: Run a case

Each case is a row in `docs/audit-failure-modes.md`.

1. Start from the `clean + app` version. If the last case changed anything, reset first (Part 6).
2. **Set modes first.** Set any email mode the case needs before the email comes due. While a mode is `Off`, a due email is recorded "not sent, Off", and switching the mode later sends nothing for that row.
3. **Make the one edit the case describes,** in the Sheets interface in Chrome, or in the test app for an app case.
   - App cases that act as a volunteer use the HEY volunteer's Web app link, on the test site only.
   - Import cases use made-up files only.
4. **Wait** one app read (one minute) and one timed script run (five minutes). For a case that needs the 15-minute backstop read, note that it runs only between 11:00 and 04:59 UTC.
5. **Record** what the sheet, the scripts and the app did, and whether any email went (Dom checks HEY). Write the tab, column and row only, never a value.
6. **Reset** (Part 6).

### Form cases

1. Turn "Accepting responses" on for the case only.
2. Answer with a made-up `@example.com` address. Use the HEY address only when the case needs a Welcome email.
3. Turn "Accepting responses" off, and delete the form's responses (Responses, then the menu, then Delete all responses). Restoring a Sheets version does not delete form responses.

## Part 6: Reset between cases

1. **Stop sync** if the case touched the app: in `/settings` on the test site, turn sync off.
2. **Restore the sheet.** Open File, then Version history, select `clean + app <date>`, and choose Restore. Triggers survive, because they belong to the script project.
3. **Restore Neon.**
   1. Restore the `audit` branch to the time in the build log, from the branch's own history. Never restore from its parent: the parent is live's `production` branch, and that would copy live rows into the test database.
   2. Delete the `audit_old_<time>` backup branch the restore leaves behind, so the project stays under its branch limit.
4. **Clean the script's properties.**
   - Delete any Script Properties the case wrote, plus `welcomeFailureMailedOn` and `emailsFailureMailedOn`, so the next case sees its own alert.
   - Keep these: `welcomeBaselineDone`, `emailsBaselineDone`, `addressCheckOn`, the `emailsAddress:` cache, and `SETUP_FORM_COPY`.
5. **Clean the mailboxes and the form.** Delete any drafts in Dom's Gmail and test emails in HEY that the case made. Delete any form responses (Part 5).
6. **Turn sync on** in `/settings`. Then confirm in the Netlify function log that `check-workbooks` read the group within two minutes. If it doesn't, the minute check has lost the group; turn sync off and on again.
7. Run `checkSafetyAfterCase`. It must log `checkSafety ok`.

Rebuild only when checkDrift says live changed, or the copy is more than a week old.

## Part 7: Rebuild

1. In `/settings` on the test site, turn sync off. The app refuses to connect a new workbook while a group is synced.
2. Open the old copy's Apps Script and delete all its triggers. The guard would still confine its mail, but there's no reason to leave it running every five minutes.
3. Restore Neon's `audit` branch to the empty, migrated point in the build log. Delete the backup branch the restore leaves behind.
4. Do Part 2 and Part 3 again, with a new group.
5. Old copies are deleted by Dom by hand when he no longer needs them (**Dom: go-ahead**). The builder never deletes.

## Part 8: Push a proven change to live

- **Script code:**
  1. Back up live (`clasp pull`, commit, `clasp version`).
  2. **Dom: go-ahead.**
  3. Push from `~/Backups/volunteer-hq/script` only, never from a copy's folder.
- **Sheet changes:**
  1. Write them as a numbered change list (tab, range, what changes).
  2. Run the list on the copy first.
  3. **Dom: go-ahead**, then run it on live.
  4. Run checkDrift. Both lists should be empty for that change.
- **App changes:**
  1. Point the test site's production branch at the change's `claude/*` branch.
  2. Prove the change, then point the test site back to `main`.
  3. If the branch ran a migration, restore Neon to the reset point and redeploy `main`.
  4. Merge as usual.

### The recipient guard on live

Live's script does not have the guard yet. Roll it out only with **Dom: go-ahead**, in this order:

1. In live's Apps Script, open Project Settings. Add the Script Property `liveSpreadsheetId`, set to live's own ID. This needs no new permission.
2. Back up live (`clasp pull`, commit, `clasp version`).
3. Push the four guarded files to live with clasp, under their live names (WelcomeCore, WelcomeMain, EmailsCore, EmailsMain). Keep live's manifest unchanged, so Dennis is not asked to authorize again.
4. Wait one timed run. Live's run log should show `0 held`, and Welcome and shift emails should behave as before.

If the code goes out before the property is set, live holds every email until the property is set. Nothing is lost: held rows get no chip, so they go out on the first run after the property is set.

## If something goes wrong

- **An email reached someone other than Dom:**
  1. Delete every trigger on the copy.
  2. Tell Dom.
  3. Find the path in spec section 7 that let it through, and add the case to the audit table before building again.
- **checkSafety fails after a case:** reset (Part 6). If it still fails, rebuild (Part 7).
- **The builder logs `refused: that is the live workbook` or `refused: form is not linked to the audit copy`:** a gate worked. Check the Script Properties before running anything again.
- **The app stops reading the copy:** check the Netlify function log for a lasting read failure (a missing tab, a missing header, or the copy not shared). Fix the cause, and confirm the next read is good before recording any result.
