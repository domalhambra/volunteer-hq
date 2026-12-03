# Rehearse a workbook

Status: current

Use this runbook once, after `first-deploy.md`, before the organizer connects the real working file. It proves that the app reads every tab and counts every row. Nobody has followed it yet.

## Rules

- Use a private copy. Never connect the organizer's working file during the rehearsal.
- Own the copy yourself. Share it with nobody except the service account, as a viewer.
- Write down counts only. Never write a row, a name, an address or a phone number. This covers notes, `docs/decisions.md`, commits and chat.
- The app only reads. It cannot change the copy.

## What you need

- A finished `first-deploy.md`, with the first group made.
- Your own address added to that group as an organizer. Open `/admin`, then use "Add person" with the role "organizer".
- The workbook, open in Google Sheets.

## Steps

### Make the copy

1. Open the workbook in Google Sheets.
2. Select "File", then "Make a copy". Name it `Rehearsal copy`.
3. Check that the owner is you. Check that it is not shared with anyone.

### Count by hand

1. For each tab the app reads, count the rows that hold data. Skip blank rows. Skip the header row.
2. The tabs and their header rows are the `TABS` constant in `src/lib/workbook/shape.ts`. The Priorities tab has its headers in row 4.
3. Write each tab name and its count on paper. Write no row content.
4. The app reads a tab by its exact name. A tab missing from the copy shows as an error.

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
2. In Google Sheets, delete `Rehearsal copy`. Empty the Drive trash.
3. Check that the working file was never connected and never shared with the service account.

## Check

Every tab's "Rows in" equals the hand count, and `docs/decisions.md` holds the counts and the date with no row content.
