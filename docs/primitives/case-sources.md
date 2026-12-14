# Sources for the VHQ 2.0 cases

## 1. How to read this

This page stays in this repository and ties every case in `docs/vhq-2/cases.md` back to the tests, rule files, and documents it came from.
Written 2026-12-13. Section 2 maps each case by its primary source folder, and section 3 accounts for every test file under `tests/`.
Builders working on VHQ 2.0 read `docs/vhq-2/cases.md` alone and never open this page.

## 2. The trace

### App rules (`tests/app/` and `src/lib/server/app/`)

| Case | Sources |
|---|---|
| Case 9 | `tests/app/people.test.ts`, `tests/routes/join.test.ts`, `src/lib/server/app/personEdit.ts`, `docs/decisions.md` L499-L502 |
| Case 10 | `tests/app/people.test.ts`, `docs/decisions.md` L500, `docs/handbook.md` L159 |
| Case 20 | `tests/app/firstSeen.test.ts`, `tests/audit/sharedPhone.test.ts`, `src/lib/server/app/importList.ts`, `src/lib/server/app/volunteer.ts` |
| Case 22 | `tests/app/book.test.ts`, `tests/app/book-synced.test.ts`, `src/lib/server/app/book.ts`, `docs/decisions.md` L96 |
| Case 23 | `tests/app/book.test.ts`, `tests/schedule/spotFilter.test.ts`, `tests/routes/join.test.ts`, `tests/workbook/read.test.ts`, `src/lib/schedule/spotFilter.ts` |
| Case 24 | `tests/app/book.test.ts`, `tests/app/book-synced.test.ts`, `tests/routes/ownLink.test.ts`, `src/lib/server/app/book.ts`, `docs/handbook.md` L148 |
| Case 29 | `tests/app/book.test.ts`, `tests/schedule/picks.test.ts`, `tests/components/pickTray.test.ts`, `tests/routes/ownLink.test.ts`, `src/lib/server/app/book.ts` |
| Case 34 | `tests/app/sheetPlan.test.ts`, `tests/app/petition.test.ts`, `tests/routes/join.test.ts`, `src/lib/server/app/sheetPlan.ts`, `docs/decisions.md` L1041, L1440 |
| Case 37 | `src/lib/server/app/needs.ts`, `src/lib/server/app/book.ts` |
| Case 42 | `tests/app/refill.test.ts`, `tests/schedule/needs.test.ts`, `src/lib/server/app/refill.ts`, `src/lib/schedule/needs.ts`, `docs/handbook.md` L99 |
| Case 45 | `tests/app/sheetPlan.test.ts`, `tests/app/moreSheets.test.ts`, `tests/sync/sheetLog.test.ts`, `src/lib/server/app/sheetPlan.ts`, `docs/decisions.md` L1266, L1457 |
| Case 46 | `tests/app/sheetPlan.test.ts`, `src/lib/server/app/sheetPlan.ts` |
| Case 47 | `tests/app/sheetPlan.test.ts`, `tests/schedule/sheets.test.ts`, `src/lib/server/app/sheetPlan.ts`, `src/lib/schedule/sheets.ts` |
| Case 49 | `tests/app/sheetPlan.test.ts`, `tests/app/petition.test.ts`, `tests/app/board.test.ts`, `tests/routes/app.test.ts`, `src/lib/server/app/sheetsAnswer.ts` |
| Case 50 | `tests/app/petition.test.ts`, `tests/schedule/sheets.test.ts`, `tests/schedule/bookingSheets.test.ts`, `src/lib/server/app/petition.ts`, `docs/decisions.md` L392 |
| Case 51 | `tests/app/petition.test.ts`, `tests/routes/app.test.ts`, `src/lib/server/app/petition.ts`, `docs/decisions.md` L460 |
| Case 54 | `tests/app/planForm.test.ts`, `tests/app/petition.test.ts`, `tests/schedule/nearWords.test.ts`, `src/lib/server/app/planForm.ts`, `src/lib/schedule/planWords.ts` |
| Case 55 | `tests/app/board.test.ts`, `src/lib/server/app/board.ts`, `docs/decisions.md` L571, L601, L632, `docs/handbook.md` L205 |
| Case 57 | `tests/app/board.test.ts`, `tests/app/petition.test.ts`, `src/lib/server/app/tokens.ts`, `docs/decisions.md` L594 |
| Case 58 | `tests/app/runner.test.ts`, `tests/app/board.test.ts`, `src/lib/server/app/runner.ts` |
| Case 59 | `tests/app/board.test.ts`, `tests/schedule/boardCards.test.ts`, `src/lib/server/app/board.ts` |
| Case 60 | `tests/app/runner.test.ts`, `tests/sync/sheetLog.test.ts`, `src/lib/server/app/runFlags.ts`, `docs/decisions.md` L322 |
| Case 62 | `tests/app/runner.test.ts`, `tests/app/board.test.ts`, `tests/routes/personLinks.test.ts`, `src/lib/server/app/runFlags.ts`, `docs/decisions.md` L612-L614 |
| Case 63 | `tests/app/runner.test.ts`, `tests/app/book.test.ts`, `src/lib/server/app/runFlags.ts`, `docs/decisions.md` L419, L1287 |
| Case 64 | `tests/app/board.test.ts`, `tests/app/runner.test.ts`, `docs/decisions.md` L596-L598, L1286 |
| Case 65 | `tests/app/runner.test.ts`, `tests/app/book.test.ts`, `src/lib/server/app/runFlags.ts` |
| Case 66 | `tests/app/runner.test.ts`, `tests/app/planForm.test.ts`, `tests/routes/personLinks.test.ts`, `tests/components/shiftCalendar.test.ts`, `src/lib/server/app/runner.ts` |
| Case 68 | `tests/app/book-synced.test.ts`, `tests/app/people.test.ts`, `tests/schedule/needs.test.ts`, `tests/routes/updates.test.ts`, `docs/handbook.md` L94, L97 |
| Case 69 | `tests/app/book.test.ts`, `tests/app/wantsBuddy.test.ts`, `tests/audit/spotWrites.test.ts`, `tests/sync/cancelAndRebook.test.ts`, `tests/routes/personLinks.test.ts` |
| Case 70 | `tests/app/book.test.ts`, `tests/routes/haveSheets.test.ts`, `tests/routes/ownLink.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L301, L303 |
| Case 72 | `tests/app/moreSheets.test.ts`, `tests/routes/moreSheets.test.ts`, `tests/app/board.test.ts`, `tests/sync/cancelAndRebook.test.ts`, `tests/schedule/moreWords.test.ts`, `src/lib/server/app/moreSheets.ts` |
| Case 73 | `tests/app/book.test.ts`, `tests/components/dayRow.test.ts`, `tests/routes/app.test.ts`, `docs/decisions.md` L1444 |
| Case 74 | `tests/app/report.test.ts`, `tests/schedule/followUp.test.ts`, `tests/routes/personLinks.test.ts`, `src/lib/server/app/report.ts`, `docs/decisions.md` L531, L1419 |
| Case 75 | `tests/app/report.test.ts`, `tests/schedule/followUp.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L529-L532, L1415-L1418 |
| Case 76 | `tests/app/report.test.ts`, `tests/schedule/followUp.test.ts`, `src/lib/server/app/report.ts`, `docs/status-definitions.md` L33 |
| Case 77 | `tests/app/report.test.ts`, `tests/schedule/followUp.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L1264, L1416-L1417 |
| Case 78 | `tests/app/report.test.ts`, `tests/schedule/followUp.test.ts`, `docs/decisions.md` L528, L901, `docs/handbook.md` L176 |
| Case 79 | `tests/app/report.test.ts`, `tests/audit/pickupReachesWorkbook.test.ts`, `tests/schedule/pipeline.test.ts`, `src/lib/server/app/report.ts` |
| Case 80 | `tests/app/report.test.ts`, `tests/audit/pickupReachesWorkbook.test.ts`, `tests/sync/sheetLog.test.ts`, `docs/decisions.md` L393, L405, L1356-L1360 |
| Case 81 | `tests/app/report.test.ts`, `tests/app/homeNumbers.test.ts`, `tests/schedule/sheets.test.ts`, `src/lib/server/app/needs.ts` |
| Case 82 | `tests/app/report.test.ts`, `tests/routes/personLinks.test.ts`, `tests/routes/doubleSubmit.test.ts`, `docs/decisions.md` L536, L1376 |
| Case 83 | `tests/app/report.test.ts`, `tests/schedule/custody.test.ts`, `tests/routes/personLinks.test.ts`, `src/lib/server/app/report.ts` |
| Case 84 | `tests/app/report.test.ts`, `docs/decisions.md` L886, L1007, `docs/status-definitions.md` L37 |
| Case 85 | `tests/app/after.test.ts`, `tests/app/report.test.ts`, `tests/routes/app.test.ts`, `src/lib/server/app/after.ts`, `src/lib/server/app/reportEntry.ts`, `docs/decisions.md` L150, L340 |
| Case 86 | `tests/app/board.test.ts`, `tests/app/updates.test.ts`, `tests/schedule/followUp.test.ts`, `tests/schedule/needs.test.ts`, `docs/decisions.md` L547, L599 |
| Case 87 | `tests/app/homeNumbers.test.ts`, `tests/app/pipeline.test.ts`, `tests/schedule/custody.test.ts`, `src/lib/server/app/report.ts`, `docs/decisions.md` L545, L1360 |
| Case 88 | `tests/app/petition.test.ts`, `tests/app/homeNumbers.test.ts`, `tests/schedule/custody.test.ts`, `src/lib/server/app/petition.ts`, `docs/handbook.md` L190 |
| Case 89 | `tests/app/petition.test.ts`, `tests/app/runner.test.ts`, `tests/audit/pickupReachesWorkbook.test.ts`, `src/lib/server/app/petition.ts`, `docs/decisions.md` L316, L418, L420 |
| Case 91 | `tests/app/petition.test.ts`, `tests/app/homeNumbers.test.ts`, `tests/routes/updates.test.ts`, `docs/decisions.md` L338, L346, L349 |
| Case 92 | `tests/app/homeNumbers.test.ts`, `tests/app/petition.test.ts`, `src/lib/server/app/homeNumbers.ts`, `src/lib/server/app/petition.ts` |
| Case 93 | `tests/app/after.test.ts`, `src/lib/server/app/after.ts`, `docs/decisions.md` L149 |
| Case 94 | `tests/app/petition.test.ts`, `tests/app/reportStack.test.ts`, `tests/app/homeNumbers.test.ts`, `docs/status-definitions.md` L48-L49 |
| Case 96 | `tests/app/runner.test.ts`, `tests/routes/app.test.ts`, `src/lib/server/app/sheetCounts.ts`, `docs/decisions.md` L467 |
| Case 99 | `tests/app/petition.test.ts`, `tests/components/petition.test.ts`, `src/lib/server/app/petition.ts`, `docs/handbook.md` L119, L128 |
| Case 100 | `tests/app/people.test.ts`, `src/lib/server/app/personEdit.ts`, `src/lib/server/app/people.ts`, `docs/decisions.md` L40, `docs/handbook.md` L96 |
| Case 101 | `tests/app/people.test.ts`, `tests/app/refill.test.ts`, `tests/app/schedule.test.ts`, `tests/schedule/personWords.test.ts`, `src/lib/schedule/personWords.ts` |
| Case 102 | `tests/app/callList.test.ts`, `tests/workbook/read.test.ts`, `docs/status-definitions.md` L7-L23, `docs/handbook.md` L244 |
| Case 103 | `tests/app/usualDays.test.ts`, `tests/routes/ownLink.test.ts`, `tests/schedule/fit.test.ts`, `src/lib/schedule/usualDays.ts`, `docs/handbook.md` L151 |
| Case 104 | `tests/app/wantsBuddy.test.ts`, `tests/components/dayRow.test.ts`, `src/lib/server/app/schedule.ts` |
| Case 105 | `tests/app/refill.test.ts`, `tests/schedule/fit.test.ts`, `src/lib/schedule/fit.ts` |
| Case 106 | `tests/app/places.test.ts`, `tests/routes/placesKind.test.ts`, `src/lib/server/app/places.ts`, `src/lib/server/app/settings.ts` |
| Case 107 | `tests/app/places.test.ts`, `src/lib/server/app/places.ts` |
| Case 108 | `tests/app/sendVolunteers.test.ts`, `tests/workbook/places.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L832, L836-L837 |
| Case 109 | `tests/app/places.test.ts`, `tests/app/schedule.test.ts`, `tests/schedule/calendarMonth.test.ts`, `tests/routes/app.test.ts`, `docs/decisions.md` L667, L833 |
| Case 111 | `tests/app/sheetPlan.test.ts`, `tests/routes/app.test.ts`, `tests/routes/settingsQuestions.test.ts`, `src/lib/server/app/settings.ts` |
| Case 112 | `tests/app/places.test.ts`, `tests/app/sendVolunteers.test.ts`, `tests/workbook/places.test.ts`, `tests/workbook/read.test.ts`, `docs/handbook.md` L98 |
| Case 114 | `tests/app/sendVolunteers.test.ts`, `tests/schedule/priorities.test.ts`, `src/lib/server/app/priorities.ts`, `docs/decisions.md` L766 |
| Case 115 | `tests/app/week.test.ts`, `docs/decisions.md` L766 |
| Case 117 | `tests/app/planCells.test.ts`, `src/lib/server/app/sheetPlan.ts`, `docs/decisions.md` L1173, `docs/status-definitions.md` L40 |
| Case 119 | `tests/app/homeNumbers.test.ts`, `tests/db/scoping.test.ts`, `tests/workbook/tabs.test.ts`, `src/lib/server/app/stages.ts`, `docs/status-definitions.md` L43-L55 |
| Case 120 | `tests/app/sheetPlan.test.ts`, `tests/sync/sheetLog.test.ts`, `docs/decisions.md` L386, L401, L1072-L1074, L1170 |
| Case 123 | `tests/app/runner.test.ts`, `tests/app/petition.test.ts`, `tests/app/board.test.ts`, `tests/schedule/custody.test.ts`, `src/lib/schedule/handoffs.ts`, `docs/decisions.md` L408, L573 |
| Case 124 | `tests/app/petition.test.ts`, `src/lib/schedule/handoffs.ts`, `docs/decisions.md` L302 |
| Case 125 | `tests/app/runner.test.ts`, `tests/app/petition.test.ts`, `tests/sync/cancelAndRebook.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L1288, L1290 |
| Case 127 | `tests/app/homeNumbers.test.ts`, `tests/app/today.test.ts`, `tests/components/petition.test.ts`, `src/lib/server/app/settings.ts` |
| Case 137 | `tests/app/offers.test.ts`, `tests/appsScript/emails.test.ts`, `tests/schedule/due.test.ts`, `docs/handbook.md` L47-L50, L54 |
| Case 147 | `src/lib/server/app/recipients.ts`, `tests/routes/messagesSteps.test.ts`, `docs/handbook.md` L32, L77 |
| Case 148 | `tests/app/offers.test.ts`, `tests/routes/messagesSteps.test.ts`, `tests/schedule/messages.test.ts`, `tests/components/messageCard.test.ts` |
| Case 150 | `tests/app/schedule.test.ts`, `tests/schedule/byPlace.test.ts`, `tests/components/dayRow.test.ts`, `tests/components/month.test.ts`, `tests/routes/app.test.ts` |
| Case 152 | `tests/app/updates.test.ts`, `tests/schedule/needs.test.ts`, `tests/routes/updates.test.ts`, `docs/decisions.md` L143, L473, L546 |
| Case 153 | `tests/app/updates.test.ts`, `tests/app/petition.test.ts`, `tests/schedule/needs.test.ts`, `tests/routes/updates.test.ts` |
| Case 156 | `tests/app/board.test.ts`, `tests/schedule/boardCards.test.ts`, `tests/routes/pipeline.test.ts`, `docs/handbook.md` L259-L263 |
| Case 157 | `tests/app/callList.test.ts`, `tests/app/refill.test.ts`, `tests/app/people.test.ts`, `tests/schedule/fit.test.ts`, `tests/routes/callPage.test.ts` |
| Case 158 | `tests/app/callList.test.ts`, `tests/routes/openBoard.test.ts`, `docs/handbook.md` L22 |
| Case 159 | `tests/app/people.test.ts`, `docs/handbook.md` L94, L96 |
| Case 160 | `tests/app/week.test.ts`, `src/lib/server/app/week.ts`, `docs/handbook.md` L103 |
| Case 161 | `tests/app/runners.test.ts`, `tests/app/homeNumbers.test.ts`, `tests/components/petition.test.ts`, `tests/routes/petitionStages.test.ts`, `tests/schedule/sheetBadge.test.ts` |
| Case 163 | `tests/app/petition.test.ts`, `tests/routes/app.test.ts`, `src/lib/server/app/exportBook.ts`, `docs/decisions.md` L106, `docs/handbook.md` L88 |
| Case 191 | `tests/app/addressOnFile.test.ts`, `tests/schedule/address.test.ts`, `tests/app/report.test.ts`, `docs/decisions.md` L1420, L1431, L1442 |
| Case 204 | `tests/app/book.test.ts`, `src/lib/server/app/history.ts`, `docs/decisions.md` L96-L97, L387 |
| Case 205 | `tests/app/report.test.ts`, `docs/decisions.md` L388, L538, L666 |
| Case 206 | `tests/app/planForm.test.ts`, `tests/app/people.test.ts`, `tests/routes/pipeline.test.ts`, `src/lib/server/app/pipeline.ts`, `docs/decisions.md` L444, L468, L575 |

### Automated messages and address checks (`tests/appsScript/`)

| Case | Sources |
|---|---|
| Case 52 | `tests/appsScript/addressCheck.test.ts`, `docs/decisions.md` L1342, `docs/handbook.md` L226 |
| Case 53 | `tests/appsScript/emails.test.ts`, `docs/decisions.md` L1005, L1290, `docs/status-definitions.md` L30 |
| Case 67 | `tests/appsScript/emails.test.ts`, `tests/app/offers.test.ts`, `src/lib/server/app/outbox.ts`, `docs/decisions.md` L1182, L1269, `docs/status-definitions.md` L29, L67 |
| Case 130 | `tests/appsScript/emails.test.ts`, `tests/appsScript/emailsConfig.test.ts`, `tests/appsScript/welcome.test.ts`, `docs/handbook.md` L54 |
| Case 131 | `tests/appsScript/emails.test.ts`, `tests/appsScript/emailsConfig.test.ts`, `docs/decisions.md` L948, L1090, L1338-L1339 |
| Case 133 | `tests/appsScript/emails.test.ts`, `tests/appsScript/welcome.test.ts`, `tests/app/firstSeen.test.ts`, `docs/decisions.md` L686 |
| Case 134 | `tests/appsScript/welcome.test.ts`, `docs/status-definitions.md` L14-L15, L22 |
| Case 135 | `tests/appsScript/emails.test.ts`, `tests/app/offers.test.ts`, `tests/schedule/messages.test.ts`, `docs/decisions.md` L687, L1181 |
| Case 136 | `tests/appsScript/emailsConfig.test.ts`, `tests/appsScript/emails.test.ts`, `docs/decisions.md` L1340 |
| Case 138 | `tests/appsScript/emails.test.ts`, `tests/appsScript/emailsConfig.test.ts`, `tests/schedule/messages.test.ts`, `tests/schedule/dennisWords.test.ts`, `tests/app/outbox.test.ts` |
| Case 143 | `tests/appsScript/emails.test.ts`, `tests/appsScript/emailsConfig.test.ts`, `tests/appsScript/welcome.test.ts`, `docs/decisions.md` L1269 |
| Case 144 | `tests/appsScript/emails.test.ts`, `tests/appsScript/emailsConfig.test.ts`, `tests/appsScript/welcome.test.ts`, `docs/primitives/development-system.md` L19 |
| Case 149 | `tests/appsScript/emails.test.ts`, `docs/decisions.md` L1125-L1126 |
| Case 177 | `tests/appsScript/emails.test.ts`, `tests/schedule/messages.test.ts`, `tests/routes/personLinks.test.ts` |

### Audit checks (`tests/audit/`)

| Case | Sources |
|---|---|
| Case 2 | `tests/audit/sharedPhone.test.ts`, `tests/routes/join.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L1263, L1319 |
| Case 3 | `tests/audit/sharedPhone.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L1319, L1324 |
| Case 4 | `tests/audit/sharedPhone.test.ts`, `docs/decisions.md` L1263, `docs/handbook.md` L244 |
| Case 5 | `tests/audit/sharedPhone.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L1263 |
| Case 6 | `tests/audit/sharedPhone.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L1263, `docs/handbook.md` L244 |
| Case 7 | `tests/audit/sharedPhone.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L1319, L1324 |
| Case 190 | `tests/audit/sharedPhone.test.ts`, `tests/workbook/read.test.ts`, `tests/schedule/dates.test.ts`, `docs/decisions.md` L602, L1319 |

### Sign-in and access (`tests/auth/`)

| Case | Sources |
|---|---|
| Case 165 | `tests/auth/access.test.ts`, `tests/smoke.test.ts`, `tests/routes/app.test.ts`, `tests/routes/hiddenPages.test.ts`, `tests/routes/pipeline.test.ts` |
| Case 166 | `tests/auth/access.test.ts`, `tests/routes/sign-in.test.ts`, `tests/routes/signInCallback.test.ts`, `docs/decisions.md` L60, L1320 |
| Case 168 | `tests/auth/access.test.ts`, `docs/decisions.md` L37 |
| Case 169 | `tests/auth/session.test.ts` |
| Case 170 | `tests/auth/access.test.ts`, `docs/decisions.md` L38 |
| Case 172 | `tests/auth/access.test.ts`, `tests/routes/app.test.ts`, `tests/components/dayRow.test.ts`, `tests/schedule/dates.test.ts`, `docs/handbook.md` L272-L273 |
| Case 173 | `tests/auth/access.test.ts`, `docs/decisions.md` L1228, `docs/handbook.md` L273 |

### Interface components (`tests/components/`)

| Case | Sources |
|---|---|
| Case 25 | `tests/components/shiftCalendar.test.ts`, `tests/schedule/calendarMonth.test.ts`, `tests/routes/ownLink.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/handbook.md` L144 |
| Case 27 | `tests/components/openSpotsNames.test.ts`, `tests/schedule/priorities.test.ts`, `tests/routes/ownLink.test.ts`, `src/lib/schedule/priorities.ts`, `docs/decisions.md` L1035, L1119 |
| Case 28 | `tests/components/openSpotsNames.test.ts`, `tests/schedule/priorities.test.ts`, `tests/routes/ownLink.test.ts` |
| Case 30 | `tests/components/pickTray.test.ts`, `tests/routes/ownLink.test.ts`, `src/lib/server/app/runner.ts`, `docs/decisions.md` L1372, `docs/handbook.md` L145 |
| Case 39 | `tests/components/spotPicker.test.ts`, `tests/app/book.test.ts`, `src/lib/server/app/book.ts`, `docs/handbook.md` L92 |
| Case 129 | `tests/components/petition.test.ts`, `tests/schedule/petitionWords.test.ts`, `tests/app/petition.test.ts`, `tests/routes/app.test.ts`, `docs/decisions.md` L145-L146 |
| Case 142 | `tests/components/messageCard.test.ts`, `tests/components/noEmailCopy.test.ts`, `tests/routes/messagesSteps.test.ts`, `tests/schedule/templateDefaults.test.ts`, `tests/appsScript/emails.test.ts` |
| Case 151 | `tests/components/todayBoard.test.ts`, `tests/app/today.test.ts`, `docs/handbook.md` L18 |
| Case 197 | `tests/components/controls.test.ts`, `tests/routes/join.test.ts`, `tests/routes/ownLink.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L9, L1441 |
| Case 199 | `tests/components/petition.test.ts`, `docs/decisions.md` L152, L276 |
| Case 203 | `tests/components/jobDialog.test.ts`, `tests/routes/jobLinks.test.ts` |

### Data isolation and constraints (`tests/db/`)

| Case | Sources |
|---|---|
| Case 116 | `tests/db/scoping.test.ts`, `tests/app/book.test.ts`, `tests/app/schedule.test.ts`, `docs/status-definitions.md` L27-L36 |
| Case 174 | `tests/db/scoping.test.ts`, `tests/app/schedule.test.ts`, `tests/app/sheetPlan.test.ts`, `tests/app/templates.test.ts`, `tests/app/updates.test.ts`, `tests/app/book.test.ts`, `tests/routes/app.test.ts` |
| Case 184 | `tests/db/client.test.ts`, `tests/auth/access.test.ts`, `tests/routes/offersOnce.test.ts`, `tests/appsScript/emails.test.ts`, `tests/sync/sheetLog.test.ts` |

### Root checks (`tests/`)

| Case | Sources |
|---|---|
| Case 200 | `tests/submitOnce.test.ts`, `tests/routes/doubleSubmit.test.ts`, `docs/decisions.md` L1080-L1081, L1409, L1450 |
| Case 201 | `tests/submitOnce.test.ts` |
| Case 202 | `tests/scrollReset.test.ts`, `tests/components/pickTray.test.ts`, `tests/styles/materials.test.ts`, `tests/routes/ownLink.test.ts`, `docs/decisions.md` L668, L743 |
| Case 207 | `tests/ownWording.test.ts`, `tests/components/restyle.test.ts`, `tests/routes/frame.test.ts`, `tests/routes/round2Pages.test.ts`, `tests/schedule/personWords.test.ts`, `src/lib/schedule/contact.ts`, `docs/handbook.md` L152 |

### Screens and forms (`tests/routes/`)

| Case | Sources |
|---|---|
| Case 1 | `tests/routes/app.test.ts`, `tests/routes/join.test.ts`, `tests/app/firstSeen.test.ts`, `src/lib/server/app/volunteer.ts` |
| Case 12 | `tests/routes/join.test.ts`, `tests/audit/links.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L508, L516 |
| Case 13 | `tests/routes/join.test.ts`, `docs/decisions.md` L1236, `docs/handbook.md` L158 |
| Case 14 | `tests/routes/join.test.ts`, `docs/decisions.md` L508, `docs/handbook.md` L158 |
| Case 15 | `tests/routes/join.test.ts`, `docs/decisions.md` L511, `docs/handbook.md` L160 |
| Case 16 | `tests/routes/join.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L859, `docs/handbook.md` L275 |
| Case 17 | `tests/routes/join.test.ts`, `tests/routes/app.test.ts`, `src/lib/server/app/signupNote.ts`, `docs/handbook.md` L276 |
| Case 18 | `tests/routes/setupFormJob.test.ts`, `tests/schedule/setupFormJob.test.ts`, `tests/app/book-synced.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L790, L878 |
| Case 19 | `tests/routes/app.test.ts`, `docs/decisions.md` L860, `docs/handbook.md` L275 |
| Case 26 | `tests/routes/ownLink.test.ts`, `tests/schedule/spotFilter.test.ts`, `src/lib/schedule/spotFilter.ts`, `docs/decisions.md` L1368-L1369, L1393-L1395 |
| Case 31 | `tests/routes/haveSheets.test.ts`, `tests/app/book.test.ts`, `tests/app/book-synced.test.ts`, `docs/decisions.md` L819, L1374, `docs/handbook.md` L146 |
| Case 32 | `tests/routes/haveSheets.test.ts`, `tests/schedule/moreWords.test.ts`, `docs/handbook.md` L146-L147 |
| Case 33 | `tests/routes/ownLink.test.ts`, `tests/routes/haveSheets.test.ts`, `docs/decisions.md` L867, L907, L1172, `docs/handbook.md` L146 |
| Case 36 | `tests/routes/buddy.test.ts`, `tests/routes/haveSheets.test.ts`, `tests/app/wantsBuddy.test.ts`, `src/lib/server/app/book.ts`, `docs/decisions.md` L1373, L1429 |
| Case 38 | `tests/routes/calendarFile.test.ts`, `tests/routes/ownLink.test.ts`, `tests/schedule/ics.test.ts`, `src/lib/schedule/ics.ts`, `docs/decisions.md` L489-L492, L799 |
| Case 40 | `tests/routes/buddy.test.ts`, `tests/schedule/buddy.test.ts`, `src/lib/server/app/buddy.ts`, `docs/handbook.md` L112-L113 |
| Case 43 | `tests/routes/call.test.ts`, `tests/routes/jobLinks.test.ts`, `tests/schedule/personWords.test.ts`, `docs/handbook.md` L95 |
| Case 44 | `tests/routes/call.test.ts`, `docs/handbook.md` L95 |
| Case 48 | `tests/routes/ownLink.test.ts`, `tests/app/sheetPlan.test.ts`, `docs/decisions.md` L1288, L1445, `docs/handbook.md` L150 |
| Case 56 | `tests/routes/personLinks.test.ts`, `tests/app/runner.test.ts`, `tests/components/shiftCalendar.test.ts`, `src/lib/server/app/runner.ts`, `docs/decisions.md` L566-L581 |
| Case 61 | `tests/routes/personLinks.test.ts`, `tests/app/runner.test.ts`, `src/lib/server/app/runner.ts` |
| Case 71 | `tests/routes/round2Pages.test.ts`, `tests/app/book.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L1438, `docs/handbook.md` L140 |
| Case 110 | `tests/routes/placeWard.test.ts`, `tests/app/places.test.ts`, `src/lib/server/app/places.ts` |
| Case 145 | `tests/routes/messagesSteps.test.ts`, `tests/app/offers.test.ts`, `tests/app/outbox.test.ts`, `tests/schedule/steps.test.ts`, `tests/schedule/due.test.ts`, `tests/appsScript/emails.test.ts` |
| Case 146 | `tests/routes/app.test.ts`, `tests/routes/haveSheets.test.ts`, `tests/routes/ownLink.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L102 |
| Case 154 | `tests/routes/pipeline.test.ts`, `tests/routes/pipelineDropdowns.test.ts`, `tests/routes/stopMarker.test.ts`, `tests/app/pipeline.test.ts`, `tests/schedule/pipeline.test.ts`, `docs/decisions.md` L623-L646 |
| Case 164 | `tests/routes/settingsQuestions.test.ts`, `src/lib/server/app/settingsPreview.ts` |
| Case 167 | `tests/routes/sign-in.test.ts`, `docs/decisions.md` L16 |
| Case 171 | `tests/routes/app.test.ts`, `src/lib/server/app/settings.ts`, `docs/handbook.md` L105 |
| Case 175 | `tests/routes/personLinks.test.ts`, `tests/routes/calendarFile.test.ts`, `tests/routes/moreSheets.test.ts`, `tests/sync/scheduledNeverWritten.test.ts` |
| Case 176 | `tests/routes/app.test.ts`, `tests/routes/join.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L114 |
| Case 178 | `tests/routes/personLinks.test.ts`, `tests/components/turnedOff.test.ts`, `tests/audit/links.test.ts`, `src/lib/server/app/tokens.ts`, `docs/handbook.md` L278 |
| Case 179 | `tests/routes/join.test.ts`, `docs/decisions.md` L513-L514 |
| Case 180 | `tests/routes/personLinks.test.ts`, `src/lib/server/app/tokens.ts`, `docs/handbook.md` L207 |
| Case 181 | `tests/routes/dropOffNote.test.ts`, `tests/routes/join.test.ts`, `tests/schedule/picks.test.ts`, `src/lib/server/app/dropOffNote.ts`, `src/lib/server/app/signupNote.ts` |
| Case 185 | `tests/routes/legal.test.ts`, `docs/decisions.md` L17, L254-L256 |
| Case 186 | `tests/routes/hiddenPages.test.ts`, `tests/routes/settingsQuestions.test.ts`, `src/lib/server/app/settings.ts` |
| Case 208 | `tests/routes/offersOnce.test.ts`, `tests/routes/ownLink.test.ts`, `docs/decisions.md` L696, L891, `docs/handbook.md` L277 |

### Schedule and message rules (`tests/schedule/` and `src/lib/schedule/`)

| Case | Sources |
|---|---|
| Case 21 | `tests/schedule/pipeline.test.ts`, `tests/schedule/setupFormJob.test.ts`, `src/lib/schedule/pipeline.ts` |
| Case 35 | `tests/schedule/lastHour.test.ts`, `tests/routes/round2Pages.test.ts`, `tests/routes/join.test.ts`, `src/lib/schedule/lastHour.ts`, `docs/decisions.md` L1439 |
| Case 41 | `tests/schedule/needs.test.ts`, `tests/app/book-synced.test.ts`, `src/lib/schedule/needs.ts`, `docs/decisions.md` L1006 |
| Case 97 | `tests/schedule/signatureCount.test.ts`, `tests/app/homeNumbers.test.ts`, `tests/routes/pipelineDropdowns.test.ts`, `src/lib/schedule/signatureCount.ts`, `docs/handbook.md` L235 |
| Case 118 | `tests/schedule/sheetsTag.test.ts`, `tests/routes/ownLink.test.ts`, `tests/components/dayRow.test.ts`, `docs/decisions.md` L736-L737, L1443 |
| Case 121 | `tests/schedule/bookingSheets.test.ts`, `tests/schedule/pipeline.test.ts`, `tests/app/moreSheets.test.ts`, `tests/app/petition.test.ts`, `src/lib/server/app/pickupLink.ts` |
| Case 126 | `tests/schedule/boardCards.test.ts`, `tests/app/board.test.ts`, `src/lib/schedule/boardCards.ts` |
| Case 139 | `tests/schedule/messages.test.ts`, `src/lib/schedule/messages.ts` |
| Case 140 | `tests/schedule/templates.test.ts`, `tests/schedule/dennisWords.test.ts`, `tests/app/templates.test.ts`, `tests/components/messageCard.test.ts`, `tests/appsScript/emails.test.ts` |
| Case 141 | `tests/schedule/templates.test.ts`, `tests/routes/welcomeEmail.test.ts`, `tests/words.test.ts`, `tests/appsScript/emails.test.ts` |
| Case 155 | `tests/schedule/pipeline.test.ts`, `tests/app/pipeline.test.ts`, `src/lib/schedule/pipeline.ts` |
| Case 182 | `tests/schedule/csv.test.ts`, `src/lib/schedule/csv.ts`, `src/lib/server/app/importList.ts` |
| Case 187 | `tests/schedule/dates.test.ts`, `tests/app/outbox.test.ts`, `tests/app/people.test.ts`, `tests/app/planForm.test.ts`, `src/lib/schedule/dates.ts`, `docs/decisions.md` L1398, L1428 |
| Case 189 | `tests/schedule/fit.test.ts`, `tests/schedule/dates.test.ts`, `tests/workbook/cells.test.ts`, `tests/workbook/tabs.test.ts`, `tests/routes/personLinks.test.ts` |
| Case 192 | `tests/schedule/address.test.ts`, `tests/schedule/wards.test.ts`, `tests/components/spotPicker.test.ts`, `src/lib/schedule/wards.ts` |
| Case 193 | `tests/schedule/fit.test.ts`, `tests/app/refill.test.ts`, `tests/app/usualDays.test.ts`, `src/lib/schedule/usualDays.ts` |
| Case 194 | `tests/schedule/counts.test.ts`, `tests/schedule/followUp.test.ts`, `tests/app/after.test.ts`, `tests/app/moreSheets.test.ts`, `tests/app/runner.test.ts`, `tests/routes/haveSheets.test.ts`, `docs/decisions.md` L1427, L1440-L1441 |
| Case 195 | `tests/schedule/csv.test.ts`, `tests/workbook/cells.test.ts`, `tests/workbook/read.test.ts` |
| Case 196 | `tests/schedule/ics.test.ts`, `tests/schedule/maps.test.ts`, `src/lib/schedule/ics.ts`, `src/lib/schedule/maps.ts` |

### Server safety helpers (`tests/server/`)

| Case | Sources |
|---|---|
| Case 183 | `tests/server/safeBack.test.ts`, `tests/components/reach.test.ts`, `tests/routes/jobLinks.test.ts`, `tests/routes/personLinks.test.ts`, `tests/app/board.test.ts` |

### Visual and contrast rules (`tests/styles/`)

| Case | Sources |
|---|---|
| Case 198 | `tests/styles/materials.test.ts`, `tests/components/controls.test.ts`, `tests/components/restyle.test.ts`, `tests/components/openSpotsNames.test.ts`, `tests/components/pickTray.test.ts`, `docs/decisions.md` L132, L142, L294 |

### Input parsing (`tests/workbook/`)

| Case | Sources |
|---|---|
| Case 113 | `tests/workbook/startOnly.test.ts`, `tests/appsScript/emails.test.ts`, `tests/schedule/ics.test.ts`, `src/lib/server/app/report.ts`, `docs/decisions.md` L246 |
| Case 188 | `tests/workbook/cells.test.ts`, `tests/workbook/startOnly.test.ts`, `tests/schedule/dates.test.ts`, `tests/appsScript/emails.test.ts` |

### Decisions, status definitions, and handbook (`docs/`)

| Case | Sources |
|---|---|
| Case 8 | `docs/decisions.md` L1202, `docs/status-definitions.md` L12 |
| Case 11 | `docs/decisions.md` L502 |
| Case 90 | `docs/decisions.md` L418, L420 |
| Case 95 | `docs/decisions.md` L339 |
| Case 98 | `docs/decisions.md` L1118, L1259, `docs/handbook.md` L235 |
| Case 122 | `docs/decisions.md` L1172, `tests/schedule/sheetsTag.test.ts` |
| Case 128 | `docs/decisions.md` L1259, `docs/handbook.md` L235 |
| Case 132 | `docs/decisions.md` L1322, `docs/handbook.md` L54 |
| Case 162 | `docs/decisions.md` L1226-L1228 |

## 3. Coverage

Command that counts every test file and test declaration under `tests/`:

```bash
python3 -c 'import glob,re; fs=sorted(glob.glob("tests/**/*.test.ts",recursive=True)); p=re.compile(r"^\s*(?:it|test)(?:\.(?:only|skip|todo|concurrent|sequential|fails|each|for))?\s*\(",re.M); cs=[(f,len(p.findall(open(f).read()))) for f in fs]; print("\n".join(f"{f}\t{c}" for f,c in cs)); print("TOTAL",len(cs),sum(c for _,c in cs))'
```

That command finds **179** test files and **2924** test declarations. Of those, **1852** support crossing cases in `docs/vhq-2/cases.md`, **960** exist only for the spreadsheet or sync, and **112** are internal plumbing.

| Test file | Tests | Cases produced | Why none (when 0) |
|---|---:|---:|---|
| `tests/app/addressOnFile.test.ts` | 9 | 1 |  |
| `tests/app/after.test.ts` | 25 | 3 |  |
| `tests/app/board.test.ts` | 29 | 13 |  |
| `tests/app/book-synced.test.ts` | 56 | 6 |  |
| `tests/app/book.test.ts` | 31 | 15 |  |
| `tests/app/buddy-synced.test.ts` | 3 | 0 | spreadsheet or sync (workbook Buddy column ignores) |
| `tests/app/callList.test.ts` | 13 | 3 |  |
| `tests/app/firstSeen.test.ts` | 7 | 3 |  |
| `tests/app/homeNumbers.test.ts` | 23 | 10 |  |
| `tests/app/mode.test.ts` | 24 | 0 | spreadsheet or sync (mirror, synced, and moved mode rules) |
| `tests/app/moreSheets.test.ts` | 20 | 4 |  |
| `tests/app/offers.test.ts` | 28 | 5 |  |
| `tests/app/outbox.test.ts` | 13 | 3 |  |
| `tests/app/people.test.ts` | 57 | 9 |  |
| `tests/app/personLinks.test.ts` | 9 | 0 | spreadsheet or sync (People Web app link column sync and email re-keying) |
| `tests/app/petition.test.ts` | 83 | 19 |  |
| `tests/app/pipeline.test.ts` | 28 | 3 |  |
| `tests/app/places.test.ts` | 19 | 5 |  |
| `tests/app/planCells.test.ts` | 6 | 1 |  |
| `tests/app/planForm.test.ts` | 14 | 4 |  |
| `tests/app/refill.test.ts` | 24 | 5 |  |
| `tests/app/report.test.ts` | 79 | 14 |  |
| `tests/app/reportCells.test.ts` | 19 | 0 | spreadsheet or sync (Shifts cell writes and pre-ID buffering, place ratings covered by `tests/app/report.test.ts`) |
| `tests/app/reportStack.test.ts` | 18 | 1 |  |
| `tests/app/runner.test.ts` | 68 | 14 |  |
| `tests/app/runners.test.ts` | 9 | 1 |  |
| `tests/app/schedule.test.ts` | 13 | 5 |  |
| `tests/app/scheduledOnSheetLog.test.ts` | 2 | 0 | spreadsheet or sync (reading Sheet log scheduled and delivered dates) |
| `tests/app/sendVolunteers.test.ts` | 8 | 3 |  |
| `tests/app/sheetAsks.test.ts` | 3 | 0 | spreadsheet or sync (Sheet log row reuse across rebooks, plan rules covered by `tests/app/sheetPlan.test.ts`) |
| `tests/app/sheetPlan.test.ts` | 42 | 9 |  |
| `tests/app/stackRebook.test.ts` | 6 | 0 | spreadsheet or sync (Sheet log Stack ID preservation across cancel and rebook, plan rules covered by `tests/app/sheetPlan.test.ts`) |
| `tests/app/templates.test.ts` | 4 | 2 |  |
| `tests/app/today.test.ts` | 8 | 2 |  |
| `tests/app/updates.test.ts` | 27 | 4 |  |
| `tests/app/usualDays.test.ts` | 11 | 2 |  |
| `tests/app/wantsBuddy.test.ts` | 16 | 3 |  |
| `tests/app/week.test.ts` | 10 | 2 |  |
| `tests/appsScript/addressCheck.test.ts` | 21 | 1 |  |
| `tests/appsScript/auditBuilder.test.ts` | 25 | 0 | spreadsheet or sync (audit workbook copy builder and sanitizer) |
| `tests/appsScript/auditBuilderMain.test.ts` | 14 | 0 | spreadsheet or sync (audit workbook and form copy runner) |
| `tests/appsScript/auditDrift.test.ts` | 7 | 0 | spreadsheet or sync (live versus audit workbook drift checker) |
| `tests/appsScript/emails.test.ts` | 87 | 20 |  |
| `tests/appsScript/emailsConfig.test.ts` | 17 | 6 |  |
| `tests/appsScript/welcome.test.ts` | 70 | 5 |  |
| `tests/audit/links.test.ts` | 6 | 2 |  |
| `tests/audit/outboxFailures.test.ts` | 9 | 0 | spreadsheet or sync (outbox failures and dropped-write notices) |
| `tests/audit/pickupReachesWorkbook.test.ts` | 24 | 3 |  |
| `tests/audit/sharedPhone.test.ts` | 11 | 8 |  |
| `tests/audit/sharingRecovery.test.ts` | 8 | 0 | spreadsheet or sync (Drive sharing 403 and 404 polling recovery) |
| `tests/audit/spotWrites.test.ts` | 14 | 1 |  |
| `tests/audit/undoSynced.test.ts` | 6 | 0 | spreadsheet or sync (refusing undo in synced mode, undo rules covered by `tests/app/book.test.ts`) |
| `tests/auth/access.test.ts` | 15 | 7 |  |
| `tests/auth/session.test.ts` | 9 | 1 |  |
| `tests/components/controls.test.ts` | 8 | 2 |  |
| `tests/components/dayRow.test.ts` | 11 | 5 |  |
| `tests/components/jobDialog.test.ts` | 17 | 1 |  |
| `tests/components/messageCard.test.ts` | 8 | 3 |  |
| `tests/components/month.test.ts` | 10 | 1 |  |
| `tests/components/noEmailCopy.test.ts` | 2 | 1 |  |
| `tests/components/openSpotsNames.test.ts` | 8 | 3 |  |
| `tests/components/petition.test.ts` | 27 | 5 |  |
| `tests/components/pickTray.test.ts` | 5 | 4 |  |
| `tests/components/reach.test.ts` | 2 | 1 |  |
| `tests/components/restyle.test.ts` | 11 | 2 |  |
| `tests/components/shiftCalendar.test.ts` | 8 | 3 |  |
| `tests/components/spotPicker.test.ts` | 6 | 2 |  |
| `tests/components/todayBoard.test.ts` | 8 | 1 |  |
| `tests/components/turnedOff.test.ts` | 6 | 1 |  |
| `tests/db/client.test.ts` | 3 | 1 |  |
| `tests/db/dropAskLapsedDeliverer.test.ts` | 3 | 0 | plumbing (one-time historical database migration) |
| `tests/db/messagesBackfill.test.ts` | 1 | 0 | plumbing (one-time historical message backfill migration) |
| `tests/db/scoping.test.ts` | 11 | 3 |  |
| `tests/docs.test.ts` | 1 | 0 | plumbing (documentation lint check) |
| `tests/mirror/emailTemplates.test.ts` | 8 | 0 | spreadsheet or sync (mirroring Email templates tab, template checks covered by `tests/schedule/templates.test.ts`) |
| `tests/mirror/fetch.test.ts` | 17 | 0 | spreadsheet or sync (Google Sheets fetch) and plumbing (service-account token cache) |
| `tests/mirror/firstSeen.test.ts` | 13 | 0 | spreadsheet or sync (workbook mirror diffing for first-seen stamps) |
| `tests/mirror/run.test.ts` | 14 | 0 | spreadsheet or sync (workbook mirror runner and stale-read aborts) |
| `tests/mirror/store.test.ts` | 30 | 0 | spreadsheet or sync (mirror table upsert and email-change re-keying) |
| `tests/ownWording.test.ts` | 2 | 1 |  |
| `tests/routes/app.test.ts` | 103 | 19 |  |
| `tests/routes/buddy.test.ts` | 11 | 2 |  |
| `tests/routes/calendarFile.test.ts` | 5 | 2 |  |
| `tests/routes/call.test.ts` | 10 | 2 |  |
| `tests/routes/callPage.test.ts` | 4 | 1 |  |
| `tests/routes/connect.test.ts` | 28 | 0 | spreadsheet or sync (connecting and reading a Google Sheets workbook) |
| `tests/routes/doubleSubmit.test.ts` | 20 | 2 |  |
| `tests/routes/dropOffNote.test.ts` | 10 | 1 |  |
| `tests/routes/frame.test.ts` | 5 | 1 |  |
| `tests/routes/haveSheets.test.ts` | 12 | 7 |  |
| `tests/routes/hiddenPages.test.ts` | 10 | 2 |  |
| `tests/routes/jobLinks.test.ts` | 20 | 3 |  |
| `tests/routes/join.test.ts` | 50 | 16 |  |
| `tests/routes/legal.test.ts` | 6 | 1 |  |
| `tests/routes/messagesSteps.test.ts` | 31 | 4 |  |
| `tests/routes/moreSheets.test.ts` | 9 | 2 |  |
| `tests/routes/namedActions.test.ts` | 1 | 0 | plumbing (framework form-action naming rule) |
| `tests/routes/offersOnce.test.ts` | 4 | 2 |  |
| `tests/routes/openBoard.test.ts` | 2 | 1 |  |
| `tests/routes/ownLink.test.ts` | 64 | 17 |  |
| `tests/routes/personLinks.test.ts` | 97 | 21 |  |
| `tests/routes/petitionStages.test.ts` | 2 | 1 |  |
| `tests/routes/pipeline.test.ts` | 43 | 4 |  |
| `tests/routes/pipelineDropdowns.test.ts` | 13 | 2 |  |
| `tests/routes/placeWard.test.ts` | 5 | 1 |  |
| `tests/routes/placesKind.test.ts` | 6 | 1 |  |
| `tests/routes/round2Pages.test.ts` | 10 | 3 |  |
| `tests/routes/settingsQuestions.test.ts` | 11 | 3 |  |
| `tests/routes/setupFormJob.test.ts` | 4 | 1 |  |
| `tests/routes/sign-in.test.ts` | 1 | 2 |  |
| `tests/routes/signInCallback.test.ts` | 9 | 1 |  |
| `tests/routes/stopMarker.test.ts` | 14 | 1 |  |
| `tests/routes/updates.test.ts` | 25 | 4 |  |
| `tests/routes/welcomeEmail.test.ts` | 8 | 1 |  |
| `tests/schedule/address.test.ts` | 4 | 2 |  |
| `tests/schedule/boardCards.test.ts` | 15 | 3 |  |
| `tests/schedule/bookingSheets.test.ts` | 7 | 2 |  |
| `tests/schedule/buddy.test.ts` | 6 | 1 |  |
| `tests/schedule/byPlace.test.ts` | 3 | 1 |  |
| `tests/schedule/calendarMonth.test.ts` | 15 | 2 |  |
| `tests/schedule/counts.test.ts` | 2 | 1 |  |
| `tests/schedule/csv.test.ts` | 2 | 2 |  |
| `tests/schedule/custody.test.ts` | 16 | 4 |  |
| `tests/schedule/dates.test.ts` | 9 | 5 |  |
| `tests/schedule/dennisWords.test.ts` | 5 | 2 |  |
| `tests/schedule/due.test.ts` | 6 | 2 |  |
| `tests/schedule/fit.test.ts` | 21 | 5 |  |
| `tests/schedule/followUp.test.ts` | 11 | 7 |  |
| `tests/schedule/ics.test.ts` | 12 | 3 |  |
| `tests/schedule/lastHour.test.ts` | 6 | 1 |  |
| `tests/schedule/maps.test.ts` | 2 | 1 |  |
| `tests/schedule/messages.test.ts` | 22 | 5 |  |
| `tests/schedule/moreWords.test.ts` | 2 | 2 |  |
| `tests/schedule/nearWords.test.ts` | 3 | 1 |  |
| `tests/schedule/needs.test.ts` | 18 | 6 |  |
| `tests/schedule/personWords.test.ts` | 12 | 3 |  |
| `tests/schedule/petitionWords.test.ts` | 13 | 1 |  |
| `tests/schedule/picks.test.ts` | 8 | 2 |  |
| `tests/schedule/pipeline.test.ts` | 32 | 5 |  |
| `tests/schedule/priorities.test.ts` | 7 | 3 |  |
| `tests/schedule/setupFormJob.test.ts` | 3 | 2 |  |
| `tests/schedule/sheetBadge.test.ts` | 8 | 1 |  |
| `tests/schedule/sheets.test.ts` | 28 | 3 |  |
| `tests/schedule/sheetsTag.test.ts` | 11 | 2 |  |
| `tests/schedule/signatureCount.test.ts` | 8 | 1 |  |
| `tests/schedule/spotFilter.test.ts` | 11 | 2 |  |
| `tests/schedule/steps.test.ts` | 3 | 1 |  |
| `tests/schedule/templateDefaults.test.ts` | 12 | 1 |  |
| `tests/schedule/templates.test.ts` | 22 | 2 |  |
| `tests/schedule/wards.test.ts` | 4 | 1 |  |
| `tests/scripts/backfillPickupLinks.test.ts` | 1 | 0 | plumbing (one-time historical pickup-link backfill script) |
| `tests/scripts/migrate.test.ts` | 5 | 0 | plumbing (deployment migration script gating) |
| `tests/scrollReset.test.ts` | 3 | 1 |  |
| `tests/server/safeBack.test.ts` | 3 | 1 |  |
| `tests/setup/suiteLock.test.ts` | 8 | 0 | plumbing (local test-runner concurrency lock) |
| `tests/smoke.test.ts` | 1 | 1 |  |
| `tests/styles/materials.test.ts` | 9 | 2 |  |
| `tests/submitOnce.test.ts` | 9 | 2 |  |
| `tests/sync/cancelAndRebook.test.ts` | 9 | 3 |  |
| `tests/sync/outbox.test.ts` | 46 | 0 | spreadsheet or sync (Sheets write outbox, leases, backoff, and write guards) |
| `tests/sync/read-workbooks.test.ts` | 1 | 0 | plumbing (scheduled function fallback when blob store is absent) |
| `tests/sync/scheduledNeverWritten.test.ts` | 1 | 1 |  |
| `tests/sync/scopes.test.ts` | 1 | 0 | spreadsheet or sync (Drive metadata read-only scope for polling) |
| `tests/sync/sheetLog.test.ts` | 99 | 5 |  |
| `tests/sync/sheetLogRowsNameShift.test.ts` | 1 | 0 | spreadsheet or sync (Sheet log shift-ID column guard, shift-link rule covered by `tests/schedule/pipeline.test.ts`) |
| `tests/sync/sheets.test.ts` | 42 | 0 | spreadsheet or sync (Google Sheets API writer and formula guards) and plumbing (token retry) |
| `tests/sync/watch.test.ts` | 21 | 0 | spreadsheet or sync (Drive modified-time watcher) and plumbing (blob fallback and token retry) |
| `tests/words.test.ts` | 11 | 1 |  |
| `tests/workbook/cells.test.ts` | 5 | 3 |  |
| `tests/workbook/crowd.test.ts` | 5 | 0 | plumbing (synthetic local preview fixture generator) |
| `tests/workbook/emailTemplates.test.ts` | 8 | 0 | spreadsheet or sync (parsing workbook Email templates tab grid) |
| `tests/workbook/homeData.test.ts` | 7 | 0 | spreadsheet or sync (parsing workbook Home data tab blocks) |
| `tests/workbook/ids.test.ts` | 12 | 0 | spreadsheet or sync (workbook hidden row IDs and duplicate restamping) |
| `tests/workbook/places.test.ts` | 24 | 2 |  |
| `tests/workbook/priorityData.test.ts` | 4 | 0 | spreadsheet or sync (parsing workbook Priority data tab) |
| `tests/workbook/read.test.ts` | 57 | 5 |  |
| `tests/workbook/shape.test.ts` | 15 | 0 | spreadsheet or sync (workbook tab headers, retired columns, and aliases) |
| `tests/workbook/startOnly.test.ts` | 6 | 2 |  |
| `tests/workbook/tabs.test.ts` | 41 | 2 |  |
| **Total (179 files: 141 produced cases, 38 produced none)** | **2924** | **208 distinct cases** | **960 spreadsheet or sync, 112 plumbing** |
