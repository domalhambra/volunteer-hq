# Handoff: run the remaining Chrome audit cases on Volunteer HQ (audit)

Status: current. Written 2026-12-12 for an Antigravity agent working without the session that built the copy. Revised when the first 30 Chrome cases are recorded.

You run the audit cases in `docs/audit-failure-modes.md` that have no result yet, on **Volunteer HQ (audit)** and its test app. You record what happens. You do not fix anything. This page is all you need; `docs/runbooks/audit-copy.md` has the detail behind each step.

## What the copy is

- **Volunteer HQ (audit)** is a Google Sheet in Dom's Drive, in the audit folder. It is a copy of the live workbook with every row made up. Its bound script is "Volunteer HQ workbook scripts", and its form is "Onboarding form (audit)".
- The **test app** is `https://plateworks-volunteer-hq-audit.netlify.app`. It reads and writes the copy only, and keeps its data on Neon's `audit` branch.
- The **live workbook** is "Volunteer HQ (Ankit campaign)", owned by Dennis. Real volunteers. You never open it, follow a link to it, or edit it.

The spreadsheet, form and script IDs are in Dom's private build log, `~/Backups/volunteer-hq/audit-builds.md`. Never write them in the repo, a commit or chat.

## Stop and ask Dom first

Stop, change nothing more, and ask Dom (through the session that started you) when:

- a page, tab or link is the live workbook, the live app (`volunteer-hq` without `-audit`), or anything owned by Dennis or Lea;
- an email, draft, sharing notice or form receipt went, or would go, to any address but Dom's two (named in the copy's hidden `Audit settings` tab);
- a case needs an email mode set to `Draft` or `Send`;
- a Google permission screen appears (Dom clicks Allow);
- `checkSafetyAfterCase` logs anything but `checkSafety ok`;
- a reset fails, or the copy looks different from the `clean + app` version before a case starts;
- you would need to delete a file, a trigger or a Neon branch other than the `audit_old_<time>` branch a restore leaves behind.

## Safety rules

- **Copy only.** Every edit happens on Volunteer HQ (audit), in the Sheets interface in Chrome, or on the test app. An API or connector write does not fire `onEdit`, so it tests the wrong thing. Use connectors to read only.
- **Mail.** The four modes on `Email templates` (`welcome mode`, `booked mode`, `reminder mode`, `report mode`) stay `Off`. The recipient guard in the copy's script mails only the addresses on `Audit settings`, but you do not rely on it.
- **Data.** Type made-up values only: `@example.com` emails, `202-555-01xx` phones, the public buildings already in `Places`. No real name, phone, email or street address anywhere.
- **Form.** Turn "Accepting responses" on for a form case only, answer with an `@example.com` address, then turn it off and delete all responses.
- **Branches.** Write results on the claude/audit-builder-tabs branch only. Never commit to `main`, never open a pull request, and add no model name or co-author line to a commit.

## Which cases

Run every row of `docs/audit-failure-modes.md` whose `Tested` column reads `not yet` and whose edit is made in the Sheets interface or the Google Form. Skip these:

- `A-` rows: the `Availability` tab is not in the copy. Record `n/a: no Availability tab`.
- `M-` rows: the Volunteer HQ menu was removed on 2026-12-11. Record `n/a: menu removed`.
- `W-` rows and any case that only tests app code or email logic: those run in code, not in Chrome.

Run the cases in table order. Run cases that set a `Shifts.Status`, rename a place or untick `Send volunteers` (the `C-` rows) last, because they write to `Sheet log`.

## Before each session

1. Open the copy's Version history and confirm a version named `clean + app <date>` exists. If the date is more than a week old, stop and ask: the copy needs a rebuild.
2. In the builder project ("Volunteer HQ audit builder"), run `checkDrift`. If it lists anything under "live has, the copy does not", stop and ask: live changed.
3. Run `checkSafetyAfterCase`. It must log `checkSafety ok`.
4. Read `Email templates` rows 32 to 35: all four modes `Off`.

## Each case

1. Start from `clean + app`. If the previous case changed anything, reset first (below).
2. Make the one edit the row describes, in Chrome.
3. Wait one app read (one minute) and one timed script run (five minutes).
4. Look at:
   - **Sheet:** formulas, validation, protections, chips and colours on the tabs the edit touches, and on `Sheet log`, `Needs Attention` and `Highlights`.
   - **Scripts:** the copy's Apps Script Executions page, for errors and what each run logged.
   - **App:** the test site's Home problems list and the affected screen.
5. Record the result in the row's columns (`Sheet`, `Scripts`, `App`, `Today`, `Guard needed`, `Tested`). `Tested` reads `2026-12-DD confirmed`, `2026-12-DD not seen` or `2026-12-DD different: <one line>`. `Today` is one of `Harmless`, `confusing`, `wrong data` or `wrong email`. Write tab names, column letters, row numbers, counts and error kinds only. Never a cell value, name, phone, address or email.
6. If the result is `confirmed` or `different` and no row of `docs/audit-backlog.md` names its root cause, add a row there with the case ID and status `found`. If a row already names it, add the case ID to that row.
7. Reset.

## Reset

1. On the test site's `/settings`, turn sync off.
2. In the copy, File, then Version history: restore `clean + app <date>`.
3. Ask the session that started you to restore Neon's `audit` branch to the reset point in the build log, and to delete the `audit_old_<time>` branch the restore leaves behind. Never restore `audit` from its parent: the parent is live's database.
4. In the copy's script, Project Settings, Script Properties: delete any property the case wrote, plus `welcomeFailureMailedOn` and `emailsFailureMailedOn`. Keep `welcomeBaselineDone`, `emailsBaselineDone`, `addressCheckOn`, every `emailsAddress:` entry and `SETUP_FORM_COPY`.
5. Delete any form responses the case made.
6. Turn sync on in `/settings`, then confirm the app read the copy within two minutes.
7. Run `checkSafetyAfterCase`: `checkSafety ok`.

## After every 10 cases

1. Commit `docs/audit-failure-modes.md` and `docs/audit-backlog.md` on the claude/audit-builder-tabs branch, with a message such as `Audit: S-1 to S-10 recorded`.
2. Run `npm test` (it includes the docs check), then push the branch.
3. Report a tally to the session that started you: how many confirmed, not seen and different, and any new backlog row.
