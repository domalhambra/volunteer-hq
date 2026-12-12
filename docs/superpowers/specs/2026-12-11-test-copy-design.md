# Volunteer HQ (audit): a test copy of the workbook and the app

Status: approved design, 2026-12-11. Its plan is `docs/superpowers/plans/2026-12-11-audit-copy-builder.md`. Note: later on 2026-12-11 the workbook's `Problems` tab was renamed `Needs Attention` and the `Volunteer HQ` menu (including `scMenuTurnOn` and the `lost-link` item) was removed (see `docs/decisions.md`).

Sources: the 2026-12-11 design session with Dom; the cleanup of 2026-12-11 (test rows cleaned out of the live workbook by hand, around a real onboarding signup); the 2026-12-09 incident (a test Welcome draft reached Dennis's inbox); `docs/runbooks/rehearse-a-workbook.md`, `docs/runbooks/welcome-email-script.md`, `docs/runbooks/workbook-email-sender.md`; the workbook script backup at `~/Backups/volunteer-hq/script`. Real volunteer data appears nowhere in this document.

## 1. Why

Dennis and Lea work only in the live workbook. Every test so far has happened there, or on a copy that drifted from it. Two things went wrong:

- On 2026-12-09 a test row on the live People tab made a Welcome draft that reached Dennis's inbox.
- On 2026-12-11 test rows had to be cleaned out of the live workbook cell by cell, around a real onboarding signup that arrived during the cleanup. Rows could not be deleted, because the onboarding copy script tells form answers apart by their row number on the Onboarding form responses tab. Every protection in the workbook is warning-only.

Dom wants one safe place, **Volunteer HQ (audit)**, where he can:

1. run a failure-mode audit: every plausible edit Dennis or Lea could make on each tab, what happens today, and the guard each needs;
2. test every email automation end to end, with mail reaching only Dom;
3. prove a change (script code, a sheet change, an app change) before it goes to the live workbook.

## 2. Goals, non-goals, anti-goals

### Goals

- A full copy of the live workbook: tabs, formulas, data validation, protections, conditional formatting, colors, the bound Apps Script and the linked Onboarding form.
- No real volunteer data in it: every row is made up.
- Every email path runs for real, under Dom's personal Google account, and can reach only Dom's HEY address.
- A separate test app that reads and writes the audit copy and nothing else.
- A way to tell when the audit copy no longer matches live, and to rebuild it quickly.
- A reset between audit cases that takes minutes, not a rebuild.
- A failure-mode table that a later session can fill in case by case.

### Non-goals

- The backups (hourly history in Neon, the hourly Drive copy from Dom's own account, Google version history) and the repair runbook. They are separate builds. Section 11 says only how this copy supports them.
- Changing the live workbook, its Apps Script, Neon or Netlify while building the copy. The one live change this design needs (section 6.2) is a later rollout step that Dom approves.
- Fixing anything the audit finds. Fixes are separate changes that are proven on the audit copy first.

### Anti-goals (a failure even if everything else works)

- Any email, draft, form receipt, sharing notice or comment notice reaches a real volunteer, Dennis or Lea.
- A real name, phone number, address or email enters the audit copy after the clean step, the test app's database, its logs, the repo, the audit table or a screenshot.
- The test app reads or writes the live workbook, or the live app reads or writes the audit copy.
- An audit result describes a workbook that is not live as it is today.

## 3. Decisions Dom made (2026-12-11)

| # | Decision |
|---|---|
| D1 | The copy is named **Volunteer HQ (audit)**. It is the audit playground, and the place where changes are proven before they go to the live workbook. |
| D2 | Dom installs the email triggers on the copy from his **personal Gmail** account. `send as` on the copy's Email templates tab is that Gmail address. Dom clicks Allow on every Google permission screen himself. |
| D3 | Every volunteer row is made up, with dummy emails and phone numbers. **Exactly one** test volunteer has Dom's HEY address. It is the only address that can receive mail. |
| D4 | The audit includes the web app: a separate test app with its own Netlify site, Neon database, service account and Google sign-in client. |
| D5 | The copy is **rebuilt fresh** from live when they drift apart (approach A in section 4), not kept in step by hand. |
| D6 | Claude runs the build checklist (section 5.3), except the Google permission screens. |
| D7 | The copied Onboarding form is renamed "(audit)" and accepts answers only from Dom's account. |
| D8 | (Relayed from the parent session.) The repair runbook runs from a Claude Code cloud session or a scheduled task, with its own sheet key issued after the exposed key is rotated (due 2026-12-14). It diagnoses and drafts the repair; Dom approves before any write to live. Claude Duet does not run it. |
| D9 | (2026-12-11, after the spec.) The test environment lives underneath what already exists: the same Google Cloud project, Neon project and Netlify team as live, each with its own separate piece (section 8). |

## 4. Approaches

| Approach | What it is | Trade-off | Chosen |
|---|---|---|---|
| A. Rebuild fresh, with a drift check | A standalone Apps Script in Dom's own account copies live, cleans it and fills it with made-up rows. A drift check compares live and the copy's structure and says when a rebuild is due. | About a day to build. A rebuild throws away audit work not yet pushed to live, so the drift check also lists what the copy has that live does not. | Yes (D5) |
| B. One long-lived copy, matched by hand | Every change to live is repeated on the copy. | No build. One forgotten change and the audit tests something that is not live. The Dec 7 "Volunteer HQ (model)" copy drifted exactly this way. | No |
| C. Netlify deploy preview for the app | Point a preview of the live site at the copy. | Scheduled functions, including `netlify/functions/check-workbooks.mts`, run only on a site's published deploy, and the `sync-watch` Blobs store (`src/lib/server/sync/watch.ts`) is site-wide, so a preview would share sync state with live. | No: a separate site instead (D4) |

## 5. How the copy is made and kept current

### 5.1 The builder

A standalone Apps Script project owned by Dom's personal account, not bound to any workbook. It is not the live workbook's bound script: adding Drive access there would make Dennis's live triggers ask for permission again. Its source goes in a new folder under `apps-script/` in this repo (the builder names it), and it never holds a workbook ID, a name or an address: live's ID is a Script Property on the builder project.

It has three functions, each run by hand from the editor:

- **build**: makes a fresh copy of live, cleans it, fills it, names it, and runs the safety check (section 6.3). Steps in 5.2.
- **checkDrift**: compares live and the current audit copy (section 5.4). Reads both; writes nothing to either.
- **checkSafety**: the safety check alone, for use after any reset.

It runs as Dom, who is an editor on live. It reads live and never writes to it: every write goes to the new copy's ID only, and the builder refuses to write to any spreadsheet whose ID equals live's.

### 5.2 Build steps

1. Copy live with Drive (`makeCopy`) into a folder in Dom's Drive. The copy is not shared with anyone. Comments are not copied (a copied comment that mentions Dennis or Lea could send them a notice).
2. Rename it `Volunteer HQ (audit)`. If an older audit copy exists, rename that one `Volunteer HQ (audit, old <date>)`. Dom deletes old copies by hand; the builder never deletes.
3. Find the Onboarding form that Drive copied with the sheet and linked to the copy. Rename it `Onboarding form (audit)`. Set its responder access to restricted, with Dom's account as the only responder. If Dom's account type does not offer that setting, leave the form unpublished except while a form case is being tested, and never share its link. Turn off "Send responders a copy" and owner notification emails, and delete any responses the copy carried. Record the form's ID in the build log (section 5.5). If no linked form is found, stop and say so. Whatever its settings, the form copy is linked only to the audit copy, so an answer to it can never land in live.
4. Clear every data row (row 2 down) on People, Shifts, Places, Availability, Sheet log, the Onboarding form responses tab, the Onboarding form log, Priority data, Home data's typed history (its Setting and Setting key columns are kept: they are configuration the Value formulas read), and any other tab the clean list in the builder names. Keep row 1, formulas in formula columns, validation, protections, conditional formatting and column widths. Clearing a typed cell must never clear a formula cell: the builder tells them apart with `getFormulas()` on each range, as `WelcomeMain.js` in `~/Backups/volunteer-hq/script` does.
5. Scrub every kept tab (Home, Highlights, Email templates, Developer Decoded and the rest of the keep list). In typed cells, notes and formulas, a live host (the `liveMarkers` property) becomes the test site's host, and any email that is not Dom's or `@example.com` becomes `organizer@example.com`. In typed cells and notes, a real phone becomes `202-555-0100`, and a line that matches a live People name or address becomes `Made-up name`. Any tab whose name holds the word "backup" is cleaned, not kept. The build log names the tab and counts by kind, never a value. Added 2026-12-11 after the first previewClean found live links and addresses in Email templates and a typed name on Home. A typed cell is one with a user-entered value that is not a formula, read through the Sheets advanced service: `getFormulas()` reports cells a spilling formula fills as blank formulas, so it cannot tell them from typed cells. The scrub runs before the fill, so a fill that stops leaves no kept tab unscrubbed.
6. Clear the Email templates tab's `send as` value and set it to Dom's personal Gmail (a Script Property on the builder, never in the repo). Set every mode row (`welcome mode`, `booked mode`, `reminder mode`, `report mode`) to `Off`.
7. Add the hidden `Audit settings` tab (section 6.2) with Dom's HEY address as the only allowed recipient.
8. Fill the tabs with made-up rows (section 6.1), in the order People, Places, Shifts, Availability, Sheet log, so a dropdown that lists another tab is read after that tab is filled. Each value is fitted to its column's dropdown or limit rule on the copy (exact or case match, nearest allowed time, yes or no for true or false, minimum and date range, else the first option), and the log gives counts by header. Live's lists change, so the fill reads them rather than assuming them. Added 2026-12-11 after the first build stopped on People Status.
9. Run checkSafety. If it fails, stop: the copy is left with no triggers and is flagged in the build log as unsafe.
The builder cannot install triggers, connect the app, click Allow, or name a version: Apps Script and the Drive API cannot name or restore a Sheets version. Those are in the checklist (5.3), which Claude runs in the Sheets interface as Dom.

### 5.3 The checklist after a build (Claude runs it; Dom clicks Allow)

1. Open the copy's Apps Script. Confirm it has no triggers. Confirm its code matches the clasp backup at `~/Backups/volunteer-hq/script` (a `clasp pull` of the copy's script, then a diff). A difference means live's script changed since the backup; stop and back up live first.
2. Confirm the Script Properties are empty (they are not copied). Note: `emailsBaselineDone` and the address-check cache start blank, so the first run baselines.
3. Save a named version in version history: `clean <date>` (Sheets interface: File, Version history, Name current version).
4. Install the triggers as Dom's personal account: `installTriggers` in `WelcomeMain` (which also runs the shift emails), and the Onboarding form copy's trigger through its menu item (the function `scMenuTurnOn` in `~/Backups/volunteer-hq/script/SetupCopyRun.js`). Dom clicks Allow. Do not run `installEmailTriggers` as well: the Welcome triggers already run the shift emails.
5. Turn on the address check on the copy: Script Property `addressCheckOn` set to `yes` (see `docs/runbooks/workbook-email-sender.md`), so the made-up addresses are geocoded.
6. Open the copy's Triggers page and confirm it lists only Dom's account. The builder cannot see another project's triggers, so this check is by hand, not part of checkSafety.
7. Share the copy with the test app's service account as an editor, with "Notify people" off.
8. In the test app, connect the copy and turn on sync (section 8.3).
9. Wait for the app to fill in Web app links. Run checkSafety again.
10. Name a second version, `clean + app <date>`, and note the time in the build log for the Neon restore (section 9).
11. Record the build in the build log.

### 5.4 The drift check

checkDrift compares live and the audit copy and prints a report with tab names, column letters and counts only, never a cell value:

- tab names, order and hidden state;
- row 1 of every tab (headers);
- the formula in each formula cell of row 1 and row 2, and every formula above row 2 or in a non-data tab (Home, Highlights, Problems);
- data validation rules per column (type, list, chip and multiple-selection settings);
- protected ranges and their warning-only state;
- conditional format rules per tab (ranges and formulas);
- named ranges;
- the bound script's files and a hash of each, compared with the clasp backup (the builder cannot read another project's code; Claude runs `clasp pull` on both and diffs);
- the linked form's questions (titles and types).

It reports two lists:

- **Live has, the copy does not:** live changed. A rebuild is due before the next audit case.
- **The copy has, live does not:** a change proven on the copy and not yet pushed. Push it (section 5.6) or drop it before rebuilding.

Claude runs checkDrift before each audit session. A clean report is the precondition for recording a result in the audit table.

### 5.5 The build log

A Markdown file kept outside the repo, next to the clasp backup, under `~/Backups/volunteer-hq/` (the builder picks the name). One entry per build: date, the copy's ID, the form copy's ID, the safety check's counts, the version names, the Neon snapshot name. No cell values. The repo holds no workbook or form ID.

### 5.6 Pushing a proven change to live

- **Script code:** proven on the copy, then pushed to live with clasp, backed up first (`clasp pull`, commit, `clasp version`), as today.
- **Sheet changes:** written as a numbered change list (tab, range, what changes), run first on the copy, then on live by Claude with Dom's go-ahead, then confirmed by checkDrift (both lists empty for that change).
- **App changes:** merged to `main` as today; the test site builds from a branch first (section 8.1).

## 6. Real data, made-up data and the recipient guard

### 6.1 Made-up rows

Every row is made up, under the real tab names and headers. The builder generates them from the same rules as `tests/fixtures/workbook.ts` and `tests/fixtures/crowd.ts` (made-up people with deliberate edge cases: a shared name, missing contact details, full and over-full shifts, a double booking, problem rows). The builder may port those fixtures to Apps Script or generate a static set in Node and paste it; either way the rows live in the repo as fixtures, never real data.

- **Email:** every volunteer's email is `<made-up name>@example.com`, except **one test volunteer**, whose email is Dom's HEY address. To test several emails, that volunteer books several shifts.
- **Phone:** every phone is a 555-01xx number (the range reserved for fiction).
- **Addresses:** made-up street addresses inside DC, so the address check has something to geocode, plus one outside DC and one that does not exist, for the flagged cases.
- **Consistency:** Shifts rows name People rows that exist; Stack IDs on Shifts match Sheet log IDs; Places rows include both types, ticked and unticked Send volunteers, a Suggested and a Done status, and a priority place.
- **Size:** about 40 people, 60 Shifts rows over the next three weeks and the last week, and 10 Sheet log rows, so the audit sees real volume without slow formulas. The builder may tune this.

### 6.2 The recipient guard (code change, proven on the copy, then rolled out)

Both email scripts get one check, in one helper both use, called immediately before every `GmailApp.sendEmail`, `GmailApp.createDraft` and `MailApp.sendEmail` in `apps-script/welcome/Main.js` and `apps-script/emails/Main.js`. In the live bound project these are `WelcomeMain` and `EmailsMain`, in one project; the helper goes in the Welcome files, which the Emails files already depend on, and the plan settles the exact file:

> Mail may go only if (a) this spreadsheet's ID equals the Script Property `liveSpreadsheetId`, or (b) the recipient is listed on the hidden `Audit settings` tab.

- Script Properties are not copied with a workbook, so any copy, this one or a future one made by anyone, can only mail the addresses on its `Audit settings` tab. With no tab, or an empty list, a copy sends and drafts nothing.
- A refused email is held, not marked sent: the row gets no chip, and the run log gives the row number and "recipient not allowed on this copy". It never logs the address.
- The failure alerts (`welcomeFail_` and the email script's alert, which mail the running account) go through the same check. On the copy, Dom's personal Gmail goes on the `Audit settings` list as a second address, for alerts only.
- **Rollout order on live (a later step, Dom approves):** first set `liveSpreadsheetId` in the live script's Script Properties (Project Settings; no new permission), then push the code. Pushed in the other order, live sends nothing until the property is set. The code adds no scope, so Dennis is not asked to authorize again.
- Tests in `tests/appsScript/welcome.test.ts` and `tests/appsScript/emails.test.ts`: live ID matches, sends; copy with the address listed, sends; copy without, holds; copy with no tab, holds; alert on a copy without the Gmail listed, holds.

### 6.3 The safety check (before any trigger)

checkSafety reads every cell of every tab of the copy and passes only if:

- every email-shaped value is at `example.com`, except Dom's HEY address and Dom's personal Gmail. The HEY address may appear only in People's Email column, the Onboarding form responses tab, the Onboarding form log and `Audit settings`, and on the formula views of People (Home, Highlights, Problems, Needs Attention and any backup tab), whose formulas list the made-up recipient row by design and which no script sends from; right after a build it is typed exactly once, on People. The views were added 2026-12-11 after the first checkSafety failed on Home's formula listing of that row. The Gmail may appear only in `send as`, on `Audit settings`, on Priority data (the workbook script writes the editor's email to "Ticked by") and on the Onboarding form log (the form copy writes the running account). Dom approved the last two on 2026-12-11. (A form case may add the HEY address again through a test answer; that is allowed. Form cases otherwise answer with made-up `example.com` addresses.)
- every phone-shaped value is in the 555-01xx range;
- no People name matches a name on live's People tab. The comparison uses SHA-256 hashes of the trimmed, lowercased names, held only in memory;
- the Onboarding form responses tab and Onboarding form log have only made-up rows (same rules);
- the copy is shared with nobody but Dom and the test service account (the Drive sharing list). Triggers are checked by hand (5.3 step 6).

It logs counts only: cells read, emails found, allowed, refused, phones, name matches. A failure names the tab and row number.

## 7. Every path that drafts or sends mail, and how each is confined

| Path | What can send | Confinement on the audit copy |
|---|---|---|
| Welcome on edit (`onEditWelcome`, installable) | Draft or send of the Welcome email to the People row's Email | Runs only as Dom (installed by Dom; the `send as` check stops any other account). Recipient guard (6.2). Only one People row has a deliverable address. |
| Welcome timed run (`runWelcome`, every 5 minutes) | The Welcome email, and through the piggyback the shift emails: You're booked (both kinds), Day-before reminder, How did it go? | Same as above. Every mode starts `Off`; the first run baselines. |
| `welcomeFail_` alert | `MailApp.sendEmail` to the running account | Running account is Dom's Gmail. Recipient guard, with the Gmail on the list. |
| Shift email alert in `apps-script/emails/Main.js` | `MailApp.sendEmail` to the running account | As above. |
| `onEditEmails` and `runEmails` (only if `installEmailTriggers` is run) | The shift emails | Not installed on the copy (5.3 step 4). If installed by mistake: same `send as` check and recipient guard. |
| Onboarding form submit (`onSetupFormSubmit`) | No mail: it copies answers to People. Its new rows are New Onboarding Signup, which never makes a Welcome due. | The form copy accepts only Dom's account (D7); answers land only in the copy. |
| The Google Form itself | Responder receipts and owner notifications | Both turned off at build (5.2 step 3). |
| Lost-link menu item | Nothing: a dialog to copy from | None needed. |
| `Code.js` simple `onEdit` | Nothing (simple triggers cannot send mail; the script has no mail call) | None needed. |
| Sharing and comments | Drive sharing notices, comment mentions | Shared only with the test service account, with Notify off. Comments not copied. |
| The test app | Nothing: the app sends no email and no text | None needed. |

Before each audit session Claude reads the copy's live triggers and Script Properties and checks this table still holds (the 2026-12-09 rule: read live triggers and block every draft and send path before any test row).

## 8. The test app

### 8.1 The site (built 2026-12-11)

- Netlify site `plateworks-volunteer-hq-audit`, in the same team as live, at `https://plateworks-volunteer-hq-audit.netlify.app` (no custom domain). Linked to this repo, building `main`, production context, so its scheduled function runs and its migrations run on build. Its Blobs stores are its own.
- To prove an app change before it goes to live, point the site's production branch at the `claude/*` branch for that change, then back to `main`.

### 8.2 Its environment (names from `.env.example`; values in that site's Netlify settings and the macOS login Keychain, never in a file)

| Name | Value | Keychain item |
|---|---|---|
| `DATABASE_URL`, `DATABASE_URL_DIRECT` | Neon project `volunteer-hq`, branch `audit`, made schema-only from `production` (no live rows), database `vhq_audit`, which is empty apart from the tables its own migrations made. | `vhq-audit-database-url`, `vhq-audit-database-url-direct` |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | A new service account, `vhq-audit`, in the live Google Cloud project `volunteer-hq`, with its own key. It does not depend on the shared key due for rotation on 2026-12-14. It is never shared on live, and live's accounts are never shared on the copy. | `vhq-audit-service-account-json` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Live's sign-in client, "Volunteer HQ web", with the test site's `/sign-in/callback` added as a third redirect address. | `vhq-google-client-id`, `vhq-google-client-secret` (live's) |
| `OPERATOR_EMAILS` | The same as live: Dom. | none |
| `ORIGIN` | The test site's address. Web app links the test app writes point here, so the one test volunteer's emails open the test app, never live. | none |

Secret values are set as Netlify secrets in the production, deploy-preview and branch-deploy contexts.

### 8.3 Connecting

Dom signs in as operator on the test site, makes one group, adds himself as organizer, connects the audit copy on `/home/connect`, and turns on sync (`src/lib/server/app/settings.ts` sets `mode: 'synced'` and `sync_since`). From then on the scheduled function reads the copy every minute and drains writes to it, as live does.

Guard: the test site's service account has access only to the audit copy. Before connecting, Claude confirms on live's sharing list that the test account is absent.

## 9. Resetting between audit cases

Many cases break the copy on purpose (a sorted tab, a pasted-over formula, a renamed header). A reset takes four steps, which Claude runs. Step 2 is done in the Sheets interface, because no API restores a named version:

1. Pause the test app's reads: on the test site, stop the group's sync if the case touched the app; otherwise skip.
2. Restore the named version `clean + app <date>` from version history (whole file: tabs, formulas, validation, formatting). Triggers survive, because they belong to the script project.
3. Restore the Neon `audit` branch to the time the `clean + app` version was saved (Neon restore from the branch's own history). Never restore it from its parent: the parent is live's `production` branch, and that would copy live rows into the test database.
4. Delete the copy's Script Properties written during the case (the baseline flag, `addressCheckOn` and the address-check cache stay), confirm the test site's `sync-watch` Blobs keys clear themselves on the next check (or clear them), delete any drafts and test emails in Dom's mailboxes, and run checkSafety.

A full rebuild (section 5) is needed only when checkDrift says live changed.

## 10. The failure-mode audit

### 10.1 The table

A Markdown file in `docs/` (the plan names it and adds it to `docs/README.md`). One row per case. Columns:

| Column | Holds |
|---|---|
| ID | Tab letter and number, such as P-3 or S-7 |
| Tab | People, Shifts, Places, Availability, Sheet log, Email templates, Onboarding form responses, Home, Problems |
| Edit | What Dennis or Lea does, in their words |
| Likely? | Seen already, plausible, or unlikely |
| Sheet | What the formulas, validation and protections do |
| Scripts | What the bound script and the email scripts do, including mail |
| App | What the test app reads, writes or holds |
| Today | Harmless, confusing, wrong data, or wrong email |
| Guard needed | The fix: protection, validation, script check, app check, or a line in the handbook |
| Tested | Date and result on the audit copy, or not yet |

Results name tabs, columns and row numbers only. No cell values from the copy either, to keep the habit.

### 10.2 The starting cases (the plan adds more)

For each of People, Shifts, Places, Availability and Sheet log:

- skip a row (type below a blank row);
- insert a row in the middle of the list;
- sort the tab, by a column and by the whole sheet;
- filter the tab and edit while filtered;
- delete a row that is booked, or that has an ID;
- paste over a formula cell or a formula column;
- copy a row that carries an ID, Stack ID, Web app link or Emails sent chip, and paste it as a new row;
- rename, move or delete a header;
- type an unexpected value (a date as text, a name with a trailing space, a second email in one cell);
- undo after the app has written to the row.

Plus:

- Onboarding form responses: edit, sort, insert or delete a response row (the copy script finds answers by row number);
- Email templates: rename a key, delete a mode row, break a fill-in, set a mode to Send;
- Shifts Emails sent: clear a chip, add one by hand, type a new volunteer over a row with chips;
- the same edit by Dennis and the app within one minute (the outbox identity guard);
- a real-looking onboarding answer arriving during a cleanup (the 2026-12-11 case).

### 10.3 Shape for fast testing

Each case starts from the `clean + app` version, does one edit, waits at most one app read (one minute) and one timed script run (five minutes), records the result, and resets (section 9). Claude drives the copy (Sheets in Chrome as Dom, or the Sheets connector) and the test app; Dom reads the emails that arrive in HEY.

## 11. How this supports the backups and the repair runbook (D8)

- The audit copy is where the backup and repair work is rehearsed before it touches live: break the copy, then restore it from the Neon history or the Drive copy, and time it.
- The repair runbook (a separate spec) runs from a Claude Code cloud session or a scheduled task, with its own sheet key issued after the exposed key is rotated (due 2026-12-14). It diagnoses and drafts the repair; Dom approves before any write to live. Its first runs are against the audit copy.
- The drift check's structure comparison (5.4) is the same comparison the repair runbook needs to say what changed on live, so the plan should build it as a function the runbook can reuse.

## 12. Constraints

- Real volunteer data never enters the repo, the test app's database, its logs or the audit table.
- Never log a cell value: tab names, row numbers, counts and error kinds only. This applies to the builder, checkDrift, checkSafety and the guard.
- Secrets (the test service account key, the OAuth client secret, the Neon addresses, Dom's addresses as Script Properties) live in the macOS login Keychain and the test site's Netlify settings, never in a file.
- No model identifier in any commit, pull request or file.
- Work on a `claude/*` branch.
- The live workbook's `appsscript.json` is not changed by anything here, so Dennis is never asked to authorize again.

## 13. Left to the builder

- The builder script's folder name, function layout and the clean list's exact tabs (from `src/lib/workbook/shape.ts` and the live tab list).
- Porting the fixtures to Apps Script or generating them in Node.
- The exact made-up row counts.
- The build log's file name.
- The order of the plan's stages, with one fixed point: the recipient guard (6.2) and checkSafety (6.3) are built and tested before any trigger is installed on the copy.

## 14. Calls Claude made in writing this (Dom to check)

- Named versions are saved and restored by Claude in the Sheets interface, not by script: no API can do it. A reset is therefore driven, not scripted.
- The trigger check is a manual checklist step (5.3 step 6), not part of checkSafety, because a standalone script cannot see another project's triggers.
- Form cases answer with made-up `example.com` addresses; a case that needs the Welcome email after a form answer uses Dom's HEY address, which checkSafety allows on the form tabs.
- The address check is switched on in the copy, so its cases can be tested.
- The test environment sits inside live's existing projects (D9): a schema-only Neon branch with its own empty database, a new service account in live's Google Cloud project, and live's sign-in client with one more redirect address.
- The recipient guard lives in the shared email scripts and is rolled out to live later, property first, code second.

## 15. Open items

- Built 2026-12-11: the Neon branch and database, the service account and key, the redirect address, and the Netlify site with its settings. The site built and ran all migrations; the database has tables and no rows.
- Next: the builder, the recipient guard and checkSafety, then the first audit copy and the checklist (section 5.3).
- Later, Dom approves the live rollout of the recipient guard (6.2), in that order.
