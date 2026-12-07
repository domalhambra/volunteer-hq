# People's Web app link column

Status: approved by Dom, 2026-12-07. Small change: design and tasks in one file.

## Intent

Dennis works in the workbook more than in the app. Each volunteer's own page link (`/v/<token>`) is today only in the app, behind the person page's Link fold. A People column holding it lets Dennis or Lea copy a link straight from the row. When the link is reset (New link on the person page), the column follows.

## Approaches

- **The app writes the column (picked).** A synced group already writes one People column, Requested buddy, by the row's hidden ID. The same outbox writes "Web app link". The app is the only writer of that column; a cell someone types over is written back.
- **A formula in the workbook.** The token is in the app's database, not the workbook, so no formula can build the link.
- **Show the link only in the app.** That is today, and it is what Dom wants to change.

## Design

- **The column.** People gains an optional column with the header **Web app link**. The app never adds a column; an organizer (or a session, on Dom's word) types the header once. Without the header, nothing here happens.
- **The value** is the whole link, `<ORIGIN>/v/<token>`, where ORIGIN is the app's own address (the `ORIGIN` setting). It is the same link the person page shows.
- **When it is written.**
  - After each read of a synced group (`afterSyncedRead`): every People row with an ID, whose person is not archived, gets its live link. A person with no link yet gets one made (`personTokens`). A row is written only when its cell differs from the live link: blank, typed over, or old.
  - On **New link** on the person page: the new link is queued for that row at once, so the column does not wait for the workbook to change. The old link is already off in the app.
- **Not written:** archived people (their cell is left as it is), rows without an ID (the read stamps one first; the next read writes the link), signup tabs, mirror groups (the app writes no workbook), and a group whose People has no Web app link column.
- **Writes** go through `queueWrite`, folded into an untried write for the same row with `replaceUntried`, as Requested buddy does. Nothing about the link is read back into the person record: the token stays in the `token` table.
- **Logs** carry the group and a count only, never a link.
- **Privacy.** Anyone who can open the workbook can open each volunteer's page from it. That is acceptable for Dom, Dennis and Lea. If the workbook is shared wider, hide or protect the column first. Recorded in `docs/decisions.md`.

## Tasks

1. Read the column: `LINK_HEADER` in `src/lib/workbook/shape.ts`, optional on People; `PersonRow.webAppLink` in `src/lib/workbook/tabs/people.ts` (null without the column, '' when blank). Test in `tests/app/personLinks.test.ts`.
2. `syncPersonLinks` and `queueNewLink` in `src/lib/server/sync/personLinks.ts`, with tests for: a blank cell, a typed-over cell, a matching cell, an archived person, no column, mirror mode, a second pass before the drain.
3. Call `syncPersonLinks` from `afterSyncedRead` in `src/lib/server/mirror/run.ts`; call `queueNewLink` from the person page's `newlink` action.
4. Docs: handbook, decisions, `docs/README.md` row for this file.
5. Ship, then add the header on the live People tab and check the column fills.
