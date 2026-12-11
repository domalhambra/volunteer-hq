# Failure-mode audit

This table tracks every plausible workbook edit an organizer could make, what breaks today, and what guard each needs. Every case is tested on **Volunteer HQ (audit)** before any fix goes to the live workbook, following `superpowers/specs/2026-12-11-test-copy-design.md` (section 10).

## How to run a case

1. Run `checkDrift` in the audit builder project and confirm both lists are empty.
2. Start from the named `clean + app` version on **Volunteer HQ (audit)**.
3. Make one edit from the table below.
4. Wait at most one app sync cycle (one minute) and one timed Apps Script run (five minutes).
5. Record what happened in `Sheet`, `Scripts`, `App`, `Today`, `Guard needed`, and `Tested` (date and result). Name tabs, column letters, row numbers, counts, and error kinds only; never write a cell value, name, phone number, street address, or email address.
6. Reset the copy between cases (pause sync if needed, restore `clean + app`, restore the Neon `audit` branch to that timestamp, clear case Script Properties and test drafts/emails, and run `checkSafety`).

## Columns and IDs

- **Columns (from spec section 10.1):** `ID`, `Tab`, `Edit`, `Likely?` (`Seen already`, `plausible`, or `unlikely`), `Sheet` (formulas, validation, protections), `Scripts` (bound script and email scripts, including mail), `App` (what the test app reads, writes, or holds), `Today` (`Harmless`, `confusing`, `wrong data`, or `wrong email`), `Guard needed`, `Tested` (date and result, or `not yet`).
- **ID prefixes:** `P-` (`People`), `S-` (`Shifts`), `PL-` (`Places`), `A-` (`Availability`), `SL-` (`Sheet log`), `F-` (`Onboarding form responses` and form cases), `E-` (`Email templates`), `H-` (`Home` and `Priority data`), `X-` (cross-tab or concurrent edits).

## Audit table

| ID | Tab | Edit | Likely? | Sheet | Scripts | App | Today | Guard needed | Tested |
|---|---|---|---|---|---|---|---|---|---|
| P-1 | People | Skip a row (type below a blank row) | plausible | to test | to test | to test | to test | to test | not yet |
| P-2 | People | Insert a row in the middle of the list | plausible | to test | to test | to test | to test | to test | not yet |
| P-3 | People | Sort the tab by one column, and by the whole sheet | plausible | to test | to test | to test | to test | to test | not yet |
| P-4 | People | Filter the tab and edit while filtered | plausible | to test | to test | to test | to test | to test | not yet |
| P-5 | People | Delete a row that has an ID or is booked on Shifts | plausible | to test | to test | to test | to test | to test | not yet |
| P-6 | People | Paste over a formula cell or a formula column | plausible | to test | to test | to test | to test | to test | not yet |
| P-7 | People | Copy a row that carries an ID or Web app link, and paste it as a new row | plausible | to test | to test | to test | to test | to test | not yet |
| P-8 | People | Rename, move, or delete a header | plausible | to test | to test | to test | to test | to test | not yet |
| P-9 | People | Type an unexpected value (a date as text, a name with a trailing space, a second email in one cell) | plausible | to test | to test | to test | to test | to test | not yet |
| P-10 | People | Undo after the app has written to the row | plausible | to test | to test | to test | to test | to test | not yet |
| S-1 | Shifts | Skip a row (type below a blank row) | plausible | to test | to test | to test | to test | to test | not yet |
| S-2 | Shifts | Insert a row in the middle of the list | plausible | to test | to test | to test | to test | to test | not yet |
| S-3 | Shifts | Sort the tab by one column, and by the whole sheet | plausible | to test | to test | to test | to test | to test | not yet |
| S-4 | Shifts | Filter the tab and edit while filtered | plausible | to test | to test | to test | to test | to test | not yet |
| S-5 | Shifts | Delete a row that is booked or has an ID | plausible | to test | to test | to test | to test | to test | not yet |
| S-6 | Shifts | Paste over a formula cell or a formula column | plausible | to test | to test | to test | to test | to test | not yet |
| S-7 | Shifts | Copy a row that carries an ID, Stack ID, or Emails sent chip, and paste it as a new row | plausible | to test | to test | to test | to test | to test | not yet |
| S-8 | Shifts | Rename, move, or delete a header | plausible | to test | to test | to test | to test | to test | not yet |
| S-9 | Shifts | Type an unexpected value (a date as text, a name with a trailing space, a second email in one cell) | plausible | to test | to test | to test | to test | to test | not yet |
| S-10 | Shifts | Undo after the app has written to the row | plausible | to test | to test | to test | to test | to test | not yet |
| S-11 | Shifts | Clear a chip in Emails sent | plausible | to test | to test | to test | to test | to test | not yet |
| S-12 | Shifts | Add a chip by hand in Emails sent | plausible | to test | to test | to test | to test | to test | not yet |
| S-13 | Shifts | Type a new volunteer over a Shifts row that already has Emails sent chips | plausible | to test | to test | to test | to test | to test | not yet |
| PL-1 | Places | Skip a row (type below a blank row) | plausible | to test | to test | to test | to test | to test | not yet |
| PL-2 | Places | Insert a row in the middle of the list | plausible | to test | to test | to test | to test | to test | not yet |
| PL-3 | Places | Sort the tab by one column, and by the whole sheet | plausible | to test | to test | to test | to test | to test | not yet |
| PL-4 | Places | Filter the tab and edit while filtered | plausible | to test | to test | to test | to test | to test | not yet |
| PL-5 | Places | Delete a row that has an ID or is used on Shifts | plausible | to test | to test | to test | to test | to test | not yet |
| PL-6 | Places | Paste over a formula cell or a formula column | plausible | to test | to test | to test | to test | to test | not yet |
| PL-7 | Places | Copy a row that carries an ID, and paste it as a new row | plausible | to test | to test | to test | to test | to test | not yet |
| PL-8 | Places | Rename, move, or delete a header | plausible | to test | to test | to test | to test | to test | not yet |
| PL-9 | Places | Type an unexpected value (a date as text, a name with a trailing space, a second email in one cell) | plausible | to test | to test | to test | to test | to test | not yet |
| PL-10 | Places | Undo after the app has written to the row | plausible | to test | to test | to test | to test | to test | not yet |
| A-1 | Availability | Skip a row (type below a blank row) | plausible | to test | to test | to test | to test | to test | not yet |
| A-2 | Availability | Insert a row in the middle of the list | plausible | to test | to test | to test | to test | to test | not yet |
| A-3 | Availability | Sort the tab by one column, and by the whole sheet | plausible | to test | to test | to test | to test | to test | not yet |
| A-4 | Availability | Filter the tab and edit while filtered | plausible | to test | to test | to test | to test | to test | not yet |
| A-5 | Availability | Delete a row that has an ID | plausible | to test | to test | to test | to test | to test | not yet |
| A-6 | Availability | Paste over a formula cell or a formula column | plausible | to test | to test | to test | to test | to test | not yet |
| A-7 | Availability | Copy a row that carries an ID, and paste it as a new row | plausible | to test | to test | to test | to test | to test | not yet |
| A-8 | Availability | Rename, move, or delete a header | plausible | to test | to test | to test | to test | to test | not yet |
| A-9 | Availability | Type an unexpected value (a date as text, a name with a trailing space, a second email in one cell) | plausible | to test | to test | to test | to test | to test | not yet |
| A-10 | Availability | Undo after the app has written to the row | plausible | to test | to test | to test | to test | to test | not yet |
| SL-1 | Sheet log | Skip a row (type below a blank row) | plausible | to test | to test | to test | to test | to test | not yet |
| SL-2 | Sheet log | Insert a row in the middle of the list | plausible | to test | to test | to test | to test | to test | not yet |
| SL-3 | Sheet log | Sort the tab by one column, and by the whole sheet | plausible | to test | to test | to test | to test | to test | not yet |
| SL-4 | Sheet log | Filter the tab and edit while filtered | plausible | to test | to test | to test | to test | to test | not yet |
| SL-5 | Sheet log | Delete a row that has an ID or a Stack ID used on Shifts | plausible | to test | to test | to test | to test | to test | not yet |
| SL-6 | Sheet log | Paste over a formula cell or a formula column | plausible | to test | to test | to test | to test | to test | not yet |
| SL-7 | Sheet log | Copy a row that carries an ID, and paste it as a new row | plausible | to test | to test | to test | to test | to test | not yet |
| SL-8 | Sheet log | Rename, move, or delete a header | plausible | to test | to test | to test | to test | to test | not yet |
| SL-9 | Sheet log | Type an unexpected value (a date as text, a name with a trailing space, a second email in one cell) | plausible | to test | to test | to test | to test | to test | not yet |
| SL-10 | Sheet log | Undo after the app has written to the row | plausible | to test | to test | to test | to test | to test | not yet |
| F-1 | Onboarding form responses | Edit a response row by hand | plausible | to test | Onboarding copy script tracks answers by row number; to test | to test | to test | to test | not yet |
| F-2 | Onboarding form responses | Sort the response rows | plausible | Protections are warning-only; to test | Onboarding copy script tracks answers by row number; to test | to test | to test | to test | not yet |
| F-3 | Onboarding form responses | Insert a row above existing responses | plausible | Protections are warning-only; to test | Onboarding copy script tracks answers by row number; to test | to test | to test | to test | not yet |
| F-4 | Onboarding form responses | Delete a response row | plausible | Protections are warning-only; to test | Onboarding copy script tracks answers by row number; to test | to test | to test | to test | not yet |
| F-5 | Onboarding form responses | Real-looking onboarding form answer arrives while test rows are being cleaned out cell by cell | Seen already | Rows cannot be deleted safely during cleanup; to test | Onboarding copy script tracks answers by row number and writes New Onboarding Signup to People (no Welcome due); to test | to test | to test | to test | not yet |
| F-6 | Onboarding form responses | Submit a form answer during an active audit case | plausible | to test | Copies answer to People as New Onboarding Signup (no Welcome due) and writes running account to Onboarding form log; to test | to test | to test | to test | not yet |
| E-1 | Email templates | Rename a key in column A | plausible | to test | to test | to test | to test | to test | not yet |
| E-2 | Email templates | Delete a mode row | plausible | to test | to test | to test | to test | to test | not yet |
| E-3 | Email templates | Break a fill-in in a subject or body cell | plausible | to test | to test | to test | to test | to test | not yet |
| E-4 | Email templates | Set a mode row to Send | plausible | to test | to test | to test | to test | to test | not yet |
| H-1 | Home | Tick a priority star in section 3 (Priority data) | plausible | to test | Bound script writes the editor email to Priority data "Ticked by"; to test | to test | to test | to test | not yet |
| X-1 | Shifts | Organizer and test app edit the same row within one minute | plausible | to test | to test | Outbox identity guard; to test | to test | to test | not yet |
