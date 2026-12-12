# Rehearse a workbook

Status: current

Use this runbook once, after `first-deploy.md`, before the organizer connects the real working file. It proves that the app reads every tab and counts every row. Nobody has followed it yet.

## Rules

- Use a private copy. Never connect the organizer's working file during the rehearsal.
- Own the copy yourself. Share it with nobody except the service account, as a viewer.
- Write down counts only. Never write a row, a name, an address or a phone number. This covers notes, `docs/decisions.md`, commits and chat.
- The app only reads. It cannot change the copy.

## The workbook's script

The workbook has a script inside it ("Extensions", then "Apps Script"). "Make a copy" copies the script's code. It does not copy its triggers or its saved settings: a test copy had 0 triggers. The app reads through the Sheets API as a viewer, and that runs no script. The risk is you, working inside the copy:

- Do not use the "Volunteer HQ" menu if an older copy still has one (the menu was removed from live on 2026-12-11). "Set up the sign-up form" builds an older form that sends email.
- Do not run any function in the Apps Script editor of the copy.
- If Google shows "Authorization required" in the copy, select "Cancel". The prompt means script code is about to run as you.
- Count without editing. Scroll and read; do not type in a cell. A script can run on an edit, as you.

## What you need

- A finished `first-deploy.md`, with the first group made.
- Your own address added to that group as an organizer. Open `/admin`, then use "Add person" with the role "organizer".
- The workbook, open in Google Sheets.

## Steps

### Make the copy

1. Open the workbook in Google Sheets.
2. Select "File", then "Make a copy". Name it `Rehearsal copy`.
3. In the "Make a copy" box, leave "Share it with the same people" off. Leave the comment options off.
4. If the workbook is linked to a Google Form, the copy makes a copy of the Form too, in the same Drive folder. Note its name. The clean-up deletes it.
5. Check that the owner of the copy is you. Check that it is not shared with anyone.

### Count by hand

1. The app reads these five required tabs (the `TABS` constant in `src/lib/workbook/shape.ts`), plus optional `Priority data`, `Home data`, and `Email templates`. A title that differs only in capitals or spaces, such as `Sheet Log`, still matches. Hidden tabs are read like the others; retired tabs (`Priorities`, `Signups`, `Phone & text signups`, `Form responses (raw)`, `Sheets`, `Sheet handoffs`, `Petition sheets`) are not read. When the copy has a Places tab, the old Locations and Events tabs are not read either; a copy with no Places tab is read from Locations and Events in its place (`tabsToRead`), so count those two instead:
   - People
   - Shifts
   - Places (each row is a place or an event, by its Type). Its required headers are Name, Type, Area, Quadrant, Address, Days (locations), Date (events), Hours, Notes and Send volunteers. A copy without Send volunteers stops the read and names it.
   - Availability
   - Sheet log
2. For each tab, count the rows below the header row that someone typed in.
3. Do not count these rows. The app skips them too:
   - A blank row.
   - A row whose only content is checkboxes, ticked or not.
   - A row whose only content is a formula's error, such as `#N/A`.
   - A row whose only content is a value the workbook computes: Spots on Shifts, Shifts placed on Events, Placed that week on Availability, ID and Status on the Sheet log. A Sheet log row with only a stamped ID is not a row.
   - A row whose only content is in a column the app does not read: on Places, everything but Name, Type, Area, Quadrant, Address, Days (locations), Date (events), Hours, Notes, Send volunteers and Priority (so Signatures collected, Worth going back?, What volunteers said, Place list for Shifts (automatic), Name last saved (automatic), and, until they are deleted, Status (type to override), Status now (automatic), Est. crowd, Est. DC residents, Who's going (lead), Shifts placed, Confidential, People wanted per shift, Last went and Next 7 days); the form settings to the right of People wanted per shift on Locations, and any column with no header.
4. Write each tab name and its count on paper. Write no row content.
5. A tab missing from the copy, or renamed, shows as an error on the connect page.

### Connect the copy

1. Sign in with your organizer address. Open `/home/connect`.
2. Copy the address shown in Step 1. It is the service account's `client_email`.
3. In Google Sheets, select "Share" on the copy. Paste the address. Choose "Viewer". Turn off "Notify people". Select "Share".
4. Back in the app, paste the link to the copy. Select "Connect".
5. The app reads the copy at once. Wait for the page to show the counts.

### Compare

1. On `/home/connect`, read the table. Find the column "Rows in" for each tab.
2. Put the number from the app beside your hand count for the same tab.
3. If every tab matches, the rehearsal passes.
4. If a tab differs, write down the tab name and the row number only. Write nothing from the row.

### Record

1. Open `docs/decisions.md`. Add a dated section for the rehearsal.
2. For each tab, write the tab name, the rows in, and your hand count.
3. Write nothing from any row.

### If a count differs

1. Note the tab and the row number only.
2. Do not copy the real row anywhere.
3. Ask for a fix. The fix uses a made-up fixture row of the same shape, in `tests/fixtures/workbook.ts`.
4. Deploy the fix. On `/home/connect`, select "Check the workbook now". Compare again.

### Clean up

1. On `/home/connect`, select "Stop reading this workbook". Then select "Yes, stop reading".
2. In Google Sheets, delete `Rehearsal copy`. If the copy made a copy of a Google Form, delete that Form too. Empty the Drive trash.
3. Check that the working file is not connected and is not shared with the service account. If it was, select "Stop reading this workbook" for it and remove the service account from its sharing. On 2026-12-02 it was connected for a few minutes before the rehearsal; the read failed on a tab name, and Neon held no row from it after the stop.

## Check

Every tab's "Rows in" equals the hand count, and `docs/decisions.md` holds the counts and the date with no row content.
