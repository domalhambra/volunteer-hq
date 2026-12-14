# Sources for the VHQ 2.0 cases

## 1. How to read this

This page stays in this repository and ties every case in `docs/vhq-2/cases.md` back to the tests, rule files, and documents it came from.
Written 2026-12-13 and expanded in C139.4. Section 2 maps each case by its primary source folder and tracks which cases split from earlier ones, section 3 accounts for every test file under `tests/`, and section 4 lists every test in the 141 files that produced cases.
Builders working on VHQ 2.0 read `docs/vhq-2/cases.md` alone and never open this page.

## 2. The trace

### App rules (`tests/app/` and `src/lib/server/app/`)

| Case | Split from | Sources |
|---|---|---|
| Case 9 |  | `tests/app/people.test.ts`, `tests/routes/join.test.ts`, `src/lib/server/app/personEdit.ts`, `docs/decisions.md` L499-L502 |
| Case 10 |  | `tests/app/people.test.ts`, `docs/decisions.md` L500, `docs/handbook.md` L159 |
| Case 20 |  | `tests/app/firstSeen.test.ts`, `tests/audit/sharedPhone.test.ts`, `src/lib/server/app/importList.ts`, `src/lib/server/app/volunteer.ts` |
| Case 22 |  | `tests/app/book.test.ts`, `tests/app/book-synced.test.ts`, `src/lib/server/app/book.ts`, `docs/decisions.md` L96 |
| Case 23 |  | `tests/app/book.test.ts`, `tests/schedule/spotFilter.test.ts`, `tests/routes/join.test.ts`, `tests/workbook/read.test.ts`, `src/lib/schedule/spotFilter.ts` |
| Case 24 |  | `tests/app/book.test.ts`, `tests/app/book-synced.test.ts`, `tests/routes/ownLink.test.ts`, `src/lib/server/app/book.ts`, `docs/handbook.md` L148 |
| Case 29 |  | `tests/app/book.test.ts`, `tests/schedule/picks.test.ts`, `tests/components/pickTray.test.ts`, `tests/routes/ownLink.test.ts`, `src/lib/server/app/book.ts` |
| Case 34 |  | `tests/app/sheetPlan.test.ts`, `tests/app/petition.test.ts`, `tests/routes/join.test.ts`, `src/lib/server/app/sheetPlan.ts`, `docs/decisions.md` L1041, L1440 |
| Case 37 |  | `src/lib/server/app/needs.ts`, `src/lib/server/app/book.ts` |
| Case 42 |  | `tests/app/refill.test.ts`, `tests/schedule/needs.test.ts`, `src/lib/server/app/refill.ts`, `src/lib/schedule/needs.ts`, `docs/handbook.md` L99 |
| Case 45 |  | `tests/app/sheetPlan.test.ts`, `tests/app/moreSheets.test.ts`, `tests/sync/sheetLog.test.ts`, `src/lib/server/app/sheetPlan.ts`, `docs/decisions.md` L1266, L1457 |
| Case 46 |  | `tests/app/sheetPlan.test.ts`, `src/lib/server/app/sheetPlan.ts` |
| Case 47 |  | `tests/app/sheetPlan.test.ts`, `tests/schedule/sheets.test.ts`, `src/lib/server/app/sheetPlan.ts`, `src/lib/schedule/sheets.ts` |
| Case 49 |  | `tests/app/sheetPlan.test.ts`, `tests/app/petition.test.ts`, `tests/app/board.test.ts`, `tests/routes/app.test.ts`, `src/lib/server/app/sheetsAnswer.ts` |
| Case 50 |  | `tests/app/petition.test.ts`, `tests/schedule/sheets.test.ts`, `tests/schedule/bookingSheets.test.ts`, `src/lib/server/app/petition.ts`, `docs/decisions.md` L392 |
| Case 51 |  | `tests/app/petition.test.ts`, `tests/routes/app.test.ts`, `src/lib/server/app/petition.ts`, `docs/decisions.md` L460 |
| Case 54 |  | `tests/app/planForm.test.ts`, `tests/app/petition.test.ts`, `tests/schedule/nearWords.test.ts`, `src/lib/server/app/planForm.ts`, `src/lib/schedule/planWords.ts` |
| Case 55 |  | `tests/app/board.test.ts`, `src/lib/server/app/board.ts`, `docs/decisions.md` L571, L601, L632, `docs/handbook.md` L205 |
| Case 57 |  | `tests/app/board.test.ts`, `tests/app/petition.test.ts`, `src/lib/server/app/tokens.ts`, `docs/decisions.md` L594 |
| Case 58 |  | `tests/app/runner.test.ts`, `tests/app/board.test.ts`, `src/lib/server/app/runner.ts` |
| Case 59 |  | `tests/app/board.test.ts`, `tests/schedule/boardCards.test.ts`, `src/lib/server/app/board.ts` |
| Case 60 |  | `tests/app/runner.test.ts`, `tests/sync/sheetLog.test.ts`, `src/lib/server/app/runFlags.ts`, `docs/decisions.md` L322 |
| Case 62 |  | `tests/app/runner.test.ts`, `tests/app/board.test.ts`, `tests/routes/personLinks.test.ts`, `src/lib/server/app/runFlags.ts`, `docs/decisions.md` L612-L614 |
| Case 63 |  | `tests/app/runner.test.ts`, `tests/app/book.test.ts`, `src/lib/server/app/runFlags.ts`, `docs/decisions.md` L419, L1287 |
| Case 64 |  | `tests/app/board.test.ts`, `tests/app/runner.test.ts`, `docs/decisions.md` L596-L598, L1286 |
| Case 65 |  | `tests/app/runner.test.ts`, `tests/app/book.test.ts`, `src/lib/server/app/runFlags.ts` |
| Case 66 |  | `tests/app/runner.test.ts`, `tests/app/planForm.test.ts`, `tests/routes/personLinks.test.ts`, `tests/components/shiftCalendar.test.ts`, `src/lib/server/app/runner.ts` |
| Case 68 |  | `tests/app/book-synced.test.ts`, `tests/app/people.test.ts`, `tests/schedule/needs.test.ts`, `tests/routes/updates.test.ts`, `docs/handbook.md` L94, L97 |
| Case 69 |  | `tests/app/book.test.ts`, `tests/app/wantsBuddy.test.ts`, `tests/audit/spotWrites.test.ts`, `tests/sync/cancelAndRebook.test.ts`, `tests/routes/personLinks.test.ts` |
| Case 70 |  | `tests/app/book.test.ts`, `tests/routes/haveSheets.test.ts`, `tests/routes/ownLink.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L301, L303 |
| Case 72 |  | `tests/app/moreSheets.test.ts`, `tests/routes/moreSheets.test.ts`, `tests/app/board.test.ts`, `tests/sync/cancelAndRebook.test.ts`, `tests/schedule/moreWords.test.ts`, `src/lib/server/app/moreSheets.ts` |
| Case 73 |  | `tests/app/book.test.ts`, `tests/components/dayRow.test.ts`, `tests/routes/app.test.ts`, `docs/decisions.md` L1444 |
| Case 74 |  | `tests/app/report.test.ts`, `tests/schedule/followUp.test.ts`, `tests/routes/personLinks.test.ts`, `src/lib/server/app/report.ts`, `docs/decisions.md` L531, L1419 |
| Case 75 |  | `tests/app/report.test.ts`, `tests/schedule/followUp.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L529-L532, L1415-L1418 |
| Case 76 |  | `tests/app/report.test.ts`, `tests/schedule/followUp.test.ts`, `src/lib/server/app/report.ts`, `docs/status-definitions.md` L33 |
| Case 77 |  | `tests/app/report.test.ts`, `tests/schedule/followUp.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L1264, L1416-L1417 |
| Case 78 |  | `tests/app/report.test.ts`, `tests/schedule/followUp.test.ts`, `docs/decisions.md` L528, L901, `docs/handbook.md` L176 |
| Case 79 |  | `tests/app/report.test.ts`, `tests/audit/pickupReachesWorkbook.test.ts`, `tests/schedule/pipeline.test.ts`, `src/lib/server/app/report.ts` |
| Case 80 |  | `tests/app/report.test.ts`, `tests/audit/pickupReachesWorkbook.test.ts`, `tests/sync/sheetLog.test.ts`, `docs/decisions.md` L393, L405, L1356-L1360 |
| Case 81 |  | `tests/app/report.test.ts`, `tests/app/homeNumbers.test.ts`, `tests/schedule/sheets.test.ts`, `src/lib/server/app/needs.ts` |
| Case 82 |  | `tests/app/report.test.ts`, `tests/routes/personLinks.test.ts`, `tests/routes/doubleSubmit.test.ts`, `docs/decisions.md` L536, L1376 |
| Case 83 |  | `tests/app/report.test.ts`, `tests/schedule/custody.test.ts`, `tests/routes/personLinks.test.ts`, `src/lib/server/app/report.ts` |
| Case 84 |  | `tests/app/report.test.ts`, `docs/decisions.md` L886, L1007, `docs/status-definitions.md` L37 |
| Case 85 |  | `tests/app/after.test.ts`, `tests/app/report.test.ts`, `tests/routes/app.test.ts`, `src/lib/server/app/after.ts`, `src/lib/server/app/reportEntry.ts`, `docs/decisions.md` L150, L340 |
| Case 86 |  | `tests/app/board.test.ts`, `tests/app/updates.test.ts`, `tests/schedule/followUp.test.ts`, `tests/schedule/needs.test.ts`, `docs/decisions.md` L547, L599 |
| Case 87 |  | `tests/app/homeNumbers.test.ts`, `tests/app/pipeline.test.ts`, `tests/schedule/custody.test.ts`, `src/lib/server/app/report.ts`, `docs/decisions.md` L545, L1360 |
| Case 88 |  | `tests/app/petition.test.ts`, `tests/app/homeNumbers.test.ts`, `tests/schedule/custody.test.ts`, `src/lib/server/app/petition.ts`, `docs/handbook.md` L190 |
| Case 89 |  | `tests/app/petition.test.ts`, `tests/app/runner.test.ts`, `tests/audit/pickupReachesWorkbook.test.ts`, `src/lib/server/app/petition.ts`, `docs/decisions.md` L316, L418, L420 |
| Case 91 |  | `tests/app/petition.test.ts`, `tests/app/homeNumbers.test.ts`, `tests/routes/updates.test.ts`, `docs/decisions.md` L338, L346, L349 |
| Case 92 |  | `tests/app/homeNumbers.test.ts`, `tests/app/petition.test.ts`, `src/lib/server/app/homeNumbers.ts`, `src/lib/server/app/petition.ts` |
| Case 93 |  | `tests/app/after.test.ts`, `src/lib/server/app/after.ts`, `docs/decisions.md` L149 |
| Case 94 |  | `tests/app/petition.test.ts`, `tests/app/reportStack.test.ts`, `tests/app/homeNumbers.test.ts`, `docs/status-definitions.md` L48-L49 |
| Case 96 |  | `tests/app/runner.test.ts`, `tests/routes/app.test.ts`, `src/lib/server/app/sheetCounts.ts`, `docs/decisions.md` L467 |
| Case 99 |  | `tests/app/petition.test.ts`, `tests/components/petition.test.ts`, `src/lib/server/app/petition.ts`, `docs/handbook.md` L119, L128 |
| Case 100 |  | `tests/app/people.test.ts`, `src/lib/server/app/personEdit.ts`, `src/lib/server/app/people.ts`, `docs/decisions.md` L40, `docs/handbook.md` L96 |
| Case 101 |  | `tests/app/people.test.ts`, `tests/app/refill.test.ts`, `tests/app/schedule.test.ts`, `tests/schedule/personWords.test.ts`, `src/lib/schedule/personWords.ts` |
| Case 102 |  | `tests/app/callList.test.ts`, `tests/workbook/read.test.ts`, `docs/status-definitions.md` L7-L23, `docs/handbook.md` L244 |
| Case 103 |  | `tests/app/usualDays.test.ts`, `tests/routes/ownLink.test.ts`, `tests/schedule/fit.test.ts`, `src/lib/schedule/usualDays.ts`, `docs/handbook.md` L151 |
| Case 104 |  | `tests/app/wantsBuddy.test.ts`, `tests/components/dayRow.test.ts`, `src/lib/server/app/schedule.ts` |
| Case 105 |  | `tests/app/refill.test.ts`, `tests/schedule/fit.test.ts`, `src/lib/schedule/fit.ts` |
| Case 106 |  | `tests/app/places.test.ts`, `tests/routes/placesKind.test.ts`, `src/lib/server/app/places.ts`, `src/lib/server/app/settings.ts` |
| Case 107 |  | `tests/app/places.test.ts`, `src/lib/server/app/places.ts` |
| Case 108 |  | `tests/app/sendVolunteers.test.ts`, `tests/workbook/places.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L832, L836-L837 |
| Case 109 |  | `tests/app/places.test.ts`, `tests/app/schedule.test.ts`, `tests/schedule/calendarMonth.test.ts`, `tests/routes/app.test.ts`, `docs/decisions.md` L667, L833 |
| Case 111 |  | `tests/app/sheetPlan.test.ts`, `tests/routes/app.test.ts`, `tests/routes/settingsQuestions.test.ts`, `src/lib/server/app/settings.ts` |
| Case 112 |  | `tests/app/places.test.ts`, `tests/app/sendVolunteers.test.ts`, `tests/workbook/places.test.ts`, `tests/workbook/read.test.ts`, `docs/handbook.md` L98 |
| Case 114 |  | `tests/app/sendVolunteers.test.ts`, `tests/schedule/priorities.test.ts`, `src/lib/server/app/priorities.ts`, `docs/decisions.md` L766 |
| Case 115 |  | `tests/app/week.test.ts`, `docs/decisions.md` L766 |
| Case 117 |  | `tests/app/planCells.test.ts`, `src/lib/server/app/sheetPlan.ts`, `docs/decisions.md` L1173, `docs/status-definitions.md` L40 |
| Case 119 |  | `tests/app/homeNumbers.test.ts`, `tests/db/scoping.test.ts`, `tests/workbook/tabs.test.ts`, `src/lib/server/app/stages.ts`, `docs/status-definitions.md` L43-L55 |
| Case 120 |  | `tests/app/sheetPlan.test.ts`, `tests/sync/sheetLog.test.ts`, `docs/decisions.md` L386, L401, L1072-L1074, L1170 |
| Case 123 |  | `tests/app/runner.test.ts`, `tests/app/petition.test.ts`, `tests/app/board.test.ts`, `tests/schedule/custody.test.ts`, `src/lib/schedule/handoffs.ts`, `docs/decisions.md` L408, L573 |
| Case 124 |  | `tests/app/petition.test.ts`, `src/lib/schedule/handoffs.ts`, `docs/decisions.md` L302 |
| Case 125 |  | `tests/app/runner.test.ts`, `tests/app/petition.test.ts`, `tests/sync/cancelAndRebook.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L1288, L1290 |
| Case 127 |  | `tests/app/homeNumbers.test.ts`, `tests/app/today.test.ts`, `tests/components/petition.test.ts`, `src/lib/server/app/settings.ts` |
| Case 137 |  | `tests/app/offers.test.ts`, `tests/appsScript/emails.test.ts`, `tests/schedule/due.test.ts`, `docs/handbook.md` L47-L50, L54 |
| Case 147 |  | `src/lib/server/app/recipients.ts`, `tests/routes/messagesSteps.test.ts`, `docs/handbook.md` L32, L77 |
| Case 148 |  | `tests/app/offers.test.ts`, `tests/routes/messagesSteps.test.ts`, `tests/schedule/messages.test.ts`, `tests/components/messageCard.test.ts` |
| Case 150 |  | `tests/app/schedule.test.ts`, `tests/schedule/byPlace.test.ts`, `tests/components/dayRow.test.ts`, `tests/components/month.test.ts`, `tests/routes/app.test.ts` |
| Case 152 |  | `tests/app/updates.test.ts`, `tests/schedule/needs.test.ts`, `tests/routes/updates.test.ts`, `docs/decisions.md` L143, L473, L546 |
| Case 153 |  | `tests/app/updates.test.ts`, `tests/app/petition.test.ts`, `tests/schedule/needs.test.ts`, `tests/routes/updates.test.ts` |
| Case 156 |  | `tests/app/board.test.ts`, `tests/schedule/boardCards.test.ts`, `tests/routes/pipeline.test.ts`, `docs/handbook.md` L259-L263 |
| Case 157 |  | `tests/app/callList.test.ts`, `tests/app/refill.test.ts`, `tests/app/people.test.ts`, `tests/schedule/fit.test.ts`, `tests/routes/callPage.test.ts` |
| Case 158 |  | `tests/app/callList.test.ts`, `tests/routes/openBoard.test.ts`, `docs/handbook.md` L22 |
| Case 159 |  | `tests/app/people.test.ts`, `docs/handbook.md` L94, L96 |
| Case 160 |  | `tests/app/week.test.ts`, `src/lib/server/app/week.ts`, `docs/handbook.md` L103 |
| Case 161 |  | `tests/app/runners.test.ts`, `tests/app/homeNumbers.test.ts`, `tests/components/petition.test.ts`, `tests/routes/petitionStages.test.ts`, `tests/schedule/sheetBadge.test.ts` |
| Case 163 |  | `tests/app/petition.test.ts`, `tests/routes/app.test.ts`, `src/lib/server/app/exportBook.ts`, `docs/decisions.md` L106, `docs/handbook.md` L88 |
| Case 191 |  | `tests/app/addressOnFile.test.ts`, `tests/schedule/address.test.ts`, `tests/app/report.test.ts`, `docs/decisions.md` L1420, L1431, L1442 |
| Case 204 |  | `tests/app/book.test.ts`, `src/lib/server/app/history.ts`, `docs/decisions.md` L96-L97, L387 |
| Case 205 |  | `tests/app/report.test.ts`, `docs/decisions.md` L388, L538, L666 |
| Case 206 |  | `tests/app/planForm.test.ts`, `tests/app/people.test.ts`, `tests/routes/pipeline.test.ts`, `src/lib/server/app/pipeline.ts`, `docs/decisions.md` L444, L468, L575 |
| Case 209 |  | `tests/app/firstSeen.test.ts`, `src/lib/server/app/personEdit.ts` |
| Case 210 |  | `tests/app/people.test.ts`, `src/lib/server/app/personEdit.ts` |
| Case 219 | Case 24 | `tests/app/book.test.ts`, `tests/routes/ownLink.test.ts` |
| Case 224 | Case 29 | `tests/app/book.test.ts`, `tests/components/pickTray.test.ts` |
| Case 236 | Case 42 | `tests/app/refill.test.ts` |
| Case 239 | Case 45 | `tests/app/sheetPlan.test.ts` |
| Case 240 |  | `tests/app/sheetPlan.test.ts` |
| Case 241 | Case 46 | `tests/app/sheetPlan.test.ts` |
| Case 242 |  | `tests/app/sheetPlan.test.ts` |
| Case 243 | Case 47 | `tests/app/sheetPlan.test.ts`, `tests/schedule/sheets.test.ts` |
| Case 244 | Case 49 | `tests/app/sheetPlan.test.ts`, `tests/app/petition.test.ts` |
| Case 245 | Case 49 | `tests/app/sheetPlan.test.ts`, `tests/schedule/custody.test.ts` |
| Case 246 | Case 54 | `tests/app/planForm.test.ts` |
| Case 247 | Case 54 | `tests/app/planForm.test.ts` |
| Case 249 |  | `tests/app/runner.test.ts` |
| Case 252 | Case 56 | `tests/app/runner.test.ts` |
| Case 253 | Case 56 | `tests/app/runner.test.ts`, `tests/routes/personLinks.test.ts` |
| Case 254 | Case 56 | `tests/app/runner.test.ts`, `tests/app/runners.test.ts` |
| Case 255 | Case 56 | `tests/app/runner.test.ts`, `tests/routes/personLinks.test.ts` |
| Case 258 | Case 57 | `tests/app/board.test.ts`, `tests/app/petition.test.ts` |
| Case 259 | Case 58 | `tests/app/runner.test.ts`, `tests/app/board.test.ts` |
| Case 260 | Case 60 | `tests/sync/sheetLog.test.ts`, `tests/app/runner.test.ts` |
| Case 262 | Case 63 | `tests/app/runner.test.ts` |
| Case 263 | Case 64 | `tests/app/board.test.ts` |
| Case 264 | Case 66 | `tests/app/runner.test.ts` |
| Case 265 | Case 66 | `tests/app/runner.test.ts`, `tests/app/planForm.test.ts` |
| Case 267 |  | `tests/app/offers.test.ts` |
| Case 269 |  | `tests/app/people.test.ts` |
| Case 270 |  | `tests/app/people.test.ts` |
| Case 271 | Case 69 | `tests/app/book.test.ts`, `tests/audit/spotWrites.test.ts` |
| Case 272 | Case 70 | `tests/app/book.test.ts`, `tests/routes/ownLink.test.ts` |
| Case 273 | Case 72 | `tests/sync/sheetLog.test.ts`, `tests/app/moreSheets.test.ts` |
| Case 274 |  | `tests/app/moreSheets.test.ts` |
| Case 276 | Case 72 | `tests/app/moreSheets.test.ts` |
| Case 277 | Case 72 | `tests/sync/cancelAndRebook.test.ts`, `tests/app/board.test.ts` |
| Case 278 | Case 74 | `tests/app/report.test.ts`, `tests/routes/personLinks.test.ts` |
| Case 281 | Case 76 | `tests/app/report.test.ts` |
| Case 282 | Case 78 | `tests/app/report.test.ts` |
| Case 283 | Case 79 | `tests/app/report.test.ts` |
| Case 284 | Case 79 | `tests/app/report.test.ts` |
| Case 285 | Case 79 | `tests/app/report.test.ts`, `tests/schedule/pipeline.test.ts` |
| Case 291 | Case 85 | `tests/app/after.test.ts` |
| Case 293 | Case 86 | `tests/app/board.test.ts`, `tests/schedule/needs.test.ts` |
| Case 294 | Case 87 | `tests/app/report.test.ts` |
| Case 296 |  | `tests/app/petition.test.ts` |
| Case 297 | Case 89 | `tests/app/petition.test.ts` |
| Case 298 | Case 89 | `tests/app/petition.test.ts`, `tests/audit/pickupReachesWorkbook.test.ts` |
| Case 300 | Case 93 | `tests/app/after.test.ts` |
| Case 301 | Case 94 | `tests/app/petition.test.ts` |
| Case 302 | Case 96 | `tests/app/runner.test.ts` |
| Case 304 | Case 99 | `tests/app/petition.test.ts` |
| Case 305 | Case 100 | `tests/app/people.test.ts`, `src/lib/server/app/personEdit.ts` |
| Case 306 | Case 100 | `tests/app/people.test.ts`, `tests/routes/app.test.ts` |
| Case 307 | Case 100 | `tests/app/people.test.ts`, `tests/routes/app.test.ts` |
| Case 308 | Case 100 | `tests/app/people.test.ts` |
| Case 310 | Case 102 | `tests/app/callList.test.ts` |
| Case 311 | Case 103 | `tests/app/usualDays.test.ts` |
| Case 313 | Case 106 | `tests/app/places.test.ts` |
| Case 316 | Case 109 | `tests/app/places.test.ts`, `tests/app/schedule.test.ts` |
| Case 318 | Case 110 | `tests/app/places.test.ts`, `tests/app/report.test.ts` |
| Case 320 | Case 112 | `tests/app/places.test.ts`, `tests/workbook/places.test.ts` |
| Case 327 |  | `tests/app/report.test.ts` |
| Case 328 | Case 120 | `tests/sync/sheetLog.test.ts`, `tests/app/sheetAsks.test.ts` |
| Case 329 | Case 120 | `tests/sync/sheetLog.test.ts` |
| Case 330 | Case 120 | `tests/sync/sheetLog.test.ts` |
| Case 332 | Case 123 | `tests/app/runner.test.ts` |
| Case 333 | Case 123 | `tests/app/runner.test.ts` |
| Case 334 |  | `tests/app/petition.test.ts` |
| Case 335 | Case 124 | `tests/app/petition.test.ts` |
| Case 336 | Case 125 | `tests/app/runner.test.ts`, `tests/app/petition.test.ts` |
| Case 337 | Case 127 | `tests/app/homeNumbers.test.ts`, `tests/components/petition.test.ts` |
| Case 339 | Case 129 | `tests/app/petition.test.ts`, `tests/components/petition.test.ts`, `tests/schedule/petitionWords.test.ts` |
| Case 348 | Case 133 | `tests/app/firstSeen.test.ts`, `tests/app/people.test.ts` |
| Case 349 |  | `tests/app/firstSeen.test.ts` |
| Case 351 | Case 135 | `tests/app/offers.test.ts`, `tests/schedule/messages.test.ts` |
| Case 370 | Case 145 | `tests/app/outbox.test.ts`, `tests/routes/messagesSteps.test.ts` |
| Case 371 | Case 145 | `tests/app/outbox.test.ts`, `tests/routes/messagesSteps.test.ts` |
| Case 389 | Case 153 | `tests/app/refill.test.ts`, `tests/app/updates.test.ts` |
| Case 397 |  | `tests/app/board.test.ts` |
| Case 398 |  | `tests/app/petition.test.ts` |
| Case 405 | Case 157 | `tests/app/people.test.ts`, `tests/routes/callPage.test.ts` |
| Case 406 | Case 157 | `tests/app/refill.test.ts` |
| Case 407 | Case 157 | `tests/app/people.test.ts`, `tests/app/callList.test.ts` |
| Case 409 | Case 159 | `tests/app/people.test.ts` |
| Case 410 | Case 159 | `tests/app/people.test.ts` |
| Case 411 | Case 160 | `tests/app/week.test.ts` |
| Case 412 | Case 161 | `tests/app/runners.test.ts` |
| Case 424 | Case 175 | `tests/sync/scheduledNeverWritten.test.ts` |
| Case 429 | Case 184 | `tests/app/people.test.ts`, `tests/routes/app.test.ts` |
| Case 438 |  | `tests/app/petition.test.ts` |
| Case 440 | Case 191 | `tests/app/addressOnFile.test.ts`, `tests/schedule/address.test.ts` |
| Case 441 | Case 191 | `tests/app/addressOnFile.test.ts`, `tests/schedule/address.test.ts` |
| Case 445 | Case 194 | `tests/app/after.test.ts`, `tests/routes/updates.test.ts` |
| Case 461 | Case 204 | `tests/app/book.test.ts` |
| Case 468 | Case 155 | `tests/app/pipeline.test.ts` |
| Case 469 | Case 191 | `tests/app/addressOnFile.test.ts`, `tests/schedule/address.test.ts` |

### Automated messages and address checks (`tests/appsScript/`)

| Case | Split from | Sources |
|---|---|---|
| Case 52 |  | `tests/appsScript/addressCheck.test.ts`, `docs/decisions.md` L1342, `docs/handbook.md` L226 |
| Case 53 |  | `tests/appsScript/emails.test.ts`, `docs/decisions.md` L1005, L1290, `docs/status-definitions.md` L30 |
| Case 67 |  | `tests/appsScript/emails.test.ts`, `tests/app/offers.test.ts`, `src/lib/server/app/outbox.ts`, `docs/decisions.md` L1182, L1269, `docs/status-definitions.md` L29, L67 |
| Case 130 |  | `tests/appsScript/emails.test.ts`, `tests/appsScript/emailsConfig.test.ts`, `tests/appsScript/welcome.test.ts`, `docs/handbook.md` L54 |
| Case 131 |  | `tests/appsScript/emails.test.ts`, `tests/appsScript/emailsConfig.test.ts`, `docs/decisions.md` L948, L1090, L1338-L1339 |
| Case 133 |  | `tests/appsScript/emails.test.ts`, `tests/appsScript/welcome.test.ts`, `tests/app/firstSeen.test.ts`, `docs/decisions.md` L686 |
| Case 134 |  | `tests/appsScript/welcome.test.ts`, `docs/status-definitions.md` L14-L15, L22 |
| Case 135 |  | `tests/appsScript/emails.test.ts`, `tests/app/offers.test.ts`, `tests/schedule/messages.test.ts`, `docs/decisions.md` L687, L1181 |
| Case 136 |  | `tests/appsScript/emailsConfig.test.ts`, `tests/appsScript/emails.test.ts`, `docs/decisions.md` L1340 |
| Case 138 |  | `tests/appsScript/emails.test.ts`, `tests/appsScript/emailsConfig.test.ts`, `tests/schedule/messages.test.ts`, `tests/schedule/dennisWords.test.ts`, `tests/app/outbox.test.ts` |
| Case 143 |  | `tests/appsScript/emails.test.ts`, `tests/appsScript/emailsConfig.test.ts`, `tests/appsScript/welcome.test.ts`, `docs/decisions.md` L1269 |
| Case 144 |  | `tests/appsScript/emails.test.ts`, `tests/appsScript/emailsConfig.test.ts`, `tests/appsScript/welcome.test.ts`, `docs/primitives/development-system.md` L19 |
| Case 149 |  | `tests/appsScript/emails.test.ts`, `docs/decisions.md` L1125-L1126 |
| Case 177 |  | `tests/appsScript/emails.test.ts`, `tests/schedule/messages.test.ts`, `tests/routes/personLinks.test.ts` |
| Case 266 | Case 67 | `tests/appsScript/emails.test.ts` |
| Case 345 | Case 130 | `tests/appsScript/emails.test.ts` |
| Case 346 | Case 131 | `tests/appsScript/welcome.test.ts` |
| Case 347 | Case 131 | `tests/appsScript/emailsConfig.test.ts` |
| Case 350 | Case 134 | `tests/appsScript/welcome.test.ts` |
| Case 353 | Case 137 | `tests/appsScript/emails.test.ts` |
| Case 363 | Case 142 | `tests/appsScript/emails.test.ts`, `tests/appsScript/welcome.test.ts` |
| Case 366 | Case 143 | `tests/appsScript/emails.test.ts`, `tests/appsScript/emailsConfig.test.ts` |
| Case 367 | Case 143 | `tests/appsScript/emails.test.ts`, `tests/appsScript/welcome.test.ts` |
| Case 368 | Case 143 | `tests/appsScript/welcome.test.ts` |

### Audit checks (`tests/audit/`)

| Case | Split from | Sources |
|---|---|---|
| Case 2 |  | `tests/audit/sharedPhone.test.ts`, `tests/routes/join.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L1263, L1319 |
| Case 3 |  | `tests/audit/sharedPhone.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L1319, L1324 |
| Case 4 |  | `tests/audit/sharedPhone.test.ts`, `docs/decisions.md` L1263, `docs/handbook.md` L244 |
| Case 5 |  | `tests/audit/sharedPhone.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L1263 |
| Case 6 |  | `tests/audit/sharedPhone.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L1263, `docs/handbook.md` L244 |
| Case 7 |  | `tests/audit/sharedPhone.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L1319, L1324 |
| Case 190 |  | `tests/audit/sharedPhone.test.ts`, `tests/workbook/read.test.ts`, `tests/schedule/dates.test.ts`, `docs/decisions.md` L602, L1319 |
| Case 215 |  | `tests/audit/sharedPhone.test.ts`, `src/lib/server/app/importList.ts` |
| Case 286 | Case 80 | `tests/audit/pickupReachesWorkbook.test.ts` |
| Case 437 | Case 190 | `tests/audit/sharedPhone.test.ts`, `tests/schedule/personWords.test.ts` |

### Sign-in and access (`tests/auth/`)

| Case | Split from | Sources |
|---|---|---|
| Case 165 |  | `tests/auth/access.test.ts`, `tests/smoke.test.ts`, `tests/routes/app.test.ts`, `tests/routes/hiddenPages.test.ts`, `tests/routes/pipeline.test.ts` |
| Case 166 |  | `tests/auth/access.test.ts`, `tests/routes/sign-in.test.ts`, `tests/routes/signInCallback.test.ts`, `docs/decisions.md` L60, L1320 |
| Case 168 |  | `tests/auth/access.test.ts`, `docs/decisions.md` L37 |
| Case 169 |  | `tests/auth/session.test.ts` |
| Case 170 |  | `tests/auth/access.test.ts`, `docs/decisions.md` L38 |
| Case 172 |  | `tests/auth/access.test.ts`, `tests/routes/app.test.ts`, `tests/components/dayRow.test.ts`, `tests/schedule/dates.test.ts`, `docs/handbook.md` L272-L273 |
| Case 173 |  | `tests/auth/access.test.ts`, `docs/decisions.md` L1228, `docs/handbook.md` L273 |
| Case 416 | Case 169 | `tests/auth/session.test.ts` |
| Case 417 | Case 169 | `tests/auth/session.test.ts` |
| Case 418 | Case 169 | `tests/auth/session.test.ts` |
| Case 419 | Case 170 | `tests/auth/access.test.ts` |
| Case 421 | Case 172 | `tests/auth/access.test.ts`, `tests/app/schedule.test.ts`, `tests/components/dayRow.test.ts` |
| Case 465 | Case 207 | `tests/auth/access.test.ts`, `tests/routes/frame.test.ts` |

### Interface components (`tests/components/`)

| Case | Split from | Sources |
|---|---|---|
| Case 25 |  | `tests/components/shiftCalendar.test.ts`, `tests/schedule/calendarMonth.test.ts`, `tests/routes/ownLink.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/handbook.md` L144 |
| Case 27 |  | `tests/components/openSpotsNames.test.ts`, `tests/schedule/priorities.test.ts`, `tests/routes/ownLink.test.ts`, `src/lib/schedule/priorities.ts`, `docs/decisions.md` L1035, L1119 |
| Case 28 |  | `tests/components/openSpotsNames.test.ts`, `tests/schedule/priorities.test.ts`, `tests/routes/ownLink.test.ts` |
| Case 30 |  | `tests/components/pickTray.test.ts`, `tests/routes/ownLink.test.ts`, `src/lib/server/app/runner.ts`, `docs/decisions.md` L1372, `docs/handbook.md` L145 |
| Case 39 |  | `tests/components/spotPicker.test.ts`, `tests/app/book.test.ts`, `src/lib/server/app/book.ts`, `docs/handbook.md` L92 |
| Case 129 |  | `tests/components/petition.test.ts`, `tests/schedule/petitionWords.test.ts`, `tests/app/petition.test.ts`, `tests/routes/app.test.ts`, `docs/decisions.md` L145-L146 |
| Case 142 |  | `tests/components/messageCard.test.ts`, `tests/components/noEmailCopy.test.ts`, `tests/routes/messagesSteps.test.ts`, `tests/schedule/templateDefaults.test.ts`, `tests/appsScript/emails.test.ts` |
| Case 151 |  | `tests/components/todayBoard.test.ts`, `tests/app/today.test.ts`, `docs/handbook.md` L18 |
| Case 197 |  | `tests/components/controls.test.ts`, `tests/routes/join.test.ts`, `tests/routes/ownLink.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L9, L1441 |
| Case 199 |  | `tests/components/petition.test.ts`, `docs/decisions.md` L152, L276 |
| Case 203 |  | `tests/components/jobDialog.test.ts`, `tests/routes/jobLinks.test.ts` |
| Case 220 | Case 25 | `tests/components/shiftCalendar.test.ts` |
| Case 221 | Case 25 | `tests/components/openSpotsNames.test.ts`, `tests/routes/ownLink.test.ts` |
| Case 233 | Case 39 | `tests/components/spotPicker.test.ts` |
| Case 312 | Case 104 | `tests/components/dayRow.test.ts`, `tests/app/wantsBuddy.test.ts` |
| Case 340 | Case 129 | `tests/components/petition.test.ts`, `tests/app/petition.test.ts`, `tests/schedule/petitionWords.test.ts` |
| Case 341 | Case 129 | `tests/components/petition.test.ts` |
| Case 342 | Case 129 | `tests/components/petition.test.ts`, `tests/routes/app.test.ts` |
| Case 343 | Case 129 | `tests/components/petition.test.ts`, `tests/schedule/petitionWords.test.ts` |
| Case 344 | Case 129 | `tests/components/petition.test.ts` |
| Case 373 | Case 145 | `tests/components/messageCard.test.ts` |
| Case 379 | Case 150 | `tests/components/month.test.ts` |
| Case 381 | Case 150 | `tests/components/dayRow.test.ts`, `tests/app/schedule.test.ts` |
| Case 382 |  | `tests/components/dayRow.test.ts` |
| Case 383 | Case 151 | `tests/components/todayBoard.test.ts` |
| Case 384 | Case 151 | `tests/components/todayBoard.test.ts` |
| Case 422 | Case 172 | `tests/components/dayRow.test.ts` |
| Case 425 | Case 178 | `tests/components/turnedOff.test.ts`, `tests/routes/personLinks.test.ts` |
| Case 451 | Case 198 | `tests/components/restyle.test.ts`, `tests/components/petition.test.ts`, `tests/components/pickTray.test.ts`, `tests/components/turnedOff.test.ts` |
| Case 459 | Case 203 | `tests/components/jobDialog.test.ts` |
| Case 460 | Case 203 | `tests/components/jobDialog.test.ts` |

### Data isolation and constraints (`tests/db/`)

| Case | Split from | Sources |
|---|---|---|
| Case 116 |  | `tests/db/scoping.test.ts`, `tests/app/book.test.ts`, `tests/app/schedule.test.ts`, `docs/status-definitions.md` L27-L36 |
| Case 174 |  | `tests/db/scoping.test.ts`, `tests/app/schedule.test.ts`, `tests/app/sheetPlan.test.ts`, `tests/app/templates.test.ts`, `tests/app/updates.test.ts`, `tests/app/book.test.ts`, `tests/routes/app.test.ts` |
| Case 184 |  | `tests/db/client.test.ts`, `tests/auth/access.test.ts`, `tests/routes/offersOnce.test.ts`, `tests/appsScript/emails.test.ts`, `tests/sync/sheetLog.test.ts` |
| Case 323 | Case 116 | `tests/db/scoping.test.ts`, `tests/app/book.test.ts` |

### Root checks (`tests/`)

| Case | Split from | Sources |
|---|---|---|
| Case 200 |  | `tests/submitOnce.test.ts`, `tests/routes/doubleSubmit.test.ts`, `docs/decisions.md` L1080-L1081, L1409, L1450 |
| Case 201 |  | `tests/submitOnce.test.ts` |
| Case 202 |  | `tests/scrollReset.test.ts`, `tests/components/pickTray.test.ts`, `tests/styles/materials.test.ts`, `tests/routes/ownLink.test.ts`, `docs/decisions.md` L668, L743 |
| Case 207 |  | `tests/ownWording.test.ts`, `tests/components/restyle.test.ts`, `tests/routes/frame.test.ts`, `tests/routes/round2Pages.test.ts`, `tests/schedule/personWords.test.ts`, `src/lib/schedule/contact.ts`, `docs/handbook.md` L152 |
| Case 454 | Case 200 | `tests/submitOnce.test.ts` |
| Case 456 | Case 201 | `tests/submitOnce.test.ts` |

### Screens and forms (`tests/routes/`)

| Case | Split from | Sources |
|---|---|---|
| Case 1 |  | `tests/routes/app.test.ts`, `tests/routes/join.test.ts`, `tests/app/firstSeen.test.ts`, `src/lib/server/app/volunteer.ts` |
| Case 12 |  | `tests/routes/join.test.ts`, `tests/audit/links.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L508, L516 |
| Case 13 |  | `tests/routes/join.test.ts`, `docs/decisions.md` L1236, `docs/handbook.md` L158 |
| Case 14 |  | `tests/routes/join.test.ts`, `docs/decisions.md` L508, `docs/handbook.md` L158 |
| Case 15 |  | `tests/routes/join.test.ts`, `docs/decisions.md` L511, `docs/handbook.md` L160 |
| Case 16 |  | `tests/routes/join.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L859, `docs/handbook.md` L275 |
| Case 17 |  | `tests/routes/join.test.ts`, `tests/routes/app.test.ts`, `src/lib/server/app/signupNote.ts`, `docs/handbook.md` L276 |
| Case 18 |  | `tests/routes/setupFormJob.test.ts`, `tests/schedule/setupFormJob.test.ts`, `tests/app/book-synced.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L790, L878 |
| Case 19 |  | `tests/routes/app.test.ts`, `docs/decisions.md` L860, `docs/handbook.md` L275 |
| Case 26 |  | `tests/routes/ownLink.test.ts`, `tests/schedule/spotFilter.test.ts`, `src/lib/schedule/spotFilter.ts`, `docs/decisions.md` L1368-L1369, L1393-L1395 |
| Case 31 |  | `tests/routes/haveSheets.test.ts`, `tests/app/book.test.ts`, `tests/app/book-synced.test.ts`, `docs/decisions.md` L819, L1374, `docs/handbook.md` L146 |
| Case 32 |  | `tests/routes/haveSheets.test.ts`, `tests/schedule/moreWords.test.ts`, `docs/handbook.md` L146-L147 |
| Case 33 |  | `tests/routes/ownLink.test.ts`, `tests/routes/haveSheets.test.ts`, `docs/decisions.md` L867, L907, L1172, `docs/handbook.md` L146 |
| Case 36 |  | `tests/routes/buddy.test.ts`, `tests/routes/haveSheets.test.ts`, `tests/app/wantsBuddy.test.ts`, `src/lib/server/app/book.ts`, `docs/decisions.md` L1373, L1429 |
| Case 38 |  | `tests/routes/calendarFile.test.ts`, `tests/routes/ownLink.test.ts`, `tests/schedule/ics.test.ts`, `src/lib/schedule/ics.ts`, `docs/decisions.md` L489-L492, L799 |
| Case 40 |  | `tests/routes/buddy.test.ts`, `tests/schedule/buddy.test.ts`, `src/lib/server/app/buddy.ts`, `docs/handbook.md` L112-L113 |
| Case 43 |  | `tests/routes/call.test.ts`, `tests/routes/jobLinks.test.ts`, `tests/schedule/personWords.test.ts`, `docs/handbook.md` L95 |
| Case 44 |  | `tests/routes/call.test.ts`, `docs/handbook.md` L95 |
| Case 48 |  | `tests/routes/ownLink.test.ts`, `tests/app/sheetPlan.test.ts`, `docs/decisions.md` L1288, L1445, `docs/handbook.md` L150 |
| Case 56 |  | `tests/routes/personLinks.test.ts`, `tests/app/runner.test.ts`, `tests/components/shiftCalendar.test.ts`, `src/lib/server/app/runner.ts`, `docs/decisions.md` L566-L581 |
| Case 61 |  | `tests/routes/personLinks.test.ts`, `tests/app/runner.test.ts`, `src/lib/server/app/runner.ts` |
| Case 71 |  | `tests/routes/round2Pages.test.ts`, `tests/app/book.test.ts`, `src/lib/server/app/volunteer.ts`, `docs/decisions.md` L1438, `docs/handbook.md` L140 |
| Case 110 |  | `tests/routes/placeWard.test.ts`, `tests/app/places.test.ts`, `src/lib/server/app/places.ts` |
| Case 145 |  | `tests/routes/messagesSteps.test.ts`, `tests/app/offers.test.ts`, `tests/app/outbox.test.ts`, `tests/schedule/steps.test.ts`, `tests/schedule/due.test.ts`, `tests/appsScript/emails.test.ts` |
| Case 146 |  | `tests/routes/app.test.ts`, `tests/routes/haveSheets.test.ts`, `tests/routes/ownLink.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L102 |
| Case 154 |  | `tests/routes/pipeline.test.ts`, `tests/routes/pipelineDropdowns.test.ts`, `tests/routes/stopMarker.test.ts`, `tests/app/pipeline.test.ts`, `tests/schedule/pipeline.test.ts`, `docs/decisions.md` L623-L646 |
| Case 164 |  | `tests/routes/settingsQuestions.test.ts`, `src/lib/server/app/settingsPreview.ts` |
| Case 167 |  | `tests/routes/sign-in.test.ts`, `docs/decisions.md` L16 |
| Case 171 |  | `tests/routes/app.test.ts`, `src/lib/server/app/settings.ts`, `docs/handbook.md` L105 |
| Case 175 |  | `tests/routes/personLinks.test.ts`, `tests/routes/calendarFile.test.ts`, `tests/routes/moreSheets.test.ts`, `tests/sync/scheduledNeverWritten.test.ts` |
| Case 176 |  | `tests/routes/app.test.ts`, `tests/routes/join.test.ts`, `tests/routes/personLinks.test.ts`, `docs/decisions.md` L114 |
| Case 178 |  | `tests/routes/personLinks.test.ts`, `tests/components/turnedOff.test.ts`, `tests/audit/links.test.ts`, `src/lib/server/app/tokens.ts`, `docs/handbook.md` L278 |
| Case 179 |  | `tests/routes/join.test.ts`, `docs/decisions.md` L513-L514 |
| Case 180 |  | `tests/routes/personLinks.test.ts`, `src/lib/server/app/tokens.ts`, `docs/handbook.md` L207 |
| Case 181 |  | `tests/routes/dropOffNote.test.ts`, `tests/routes/join.test.ts`, `tests/schedule/picks.test.ts`, `src/lib/server/app/dropOffNote.ts`, `src/lib/server/app/signupNote.ts` |
| Case 185 |  | `tests/routes/legal.test.ts`, `docs/decisions.md` L17, L254-L256 |
| Case 186 |  | `tests/routes/hiddenPages.test.ts`, `tests/routes/settingsQuestions.test.ts`, `src/lib/server/app/settings.ts` |
| Case 208 |  | `tests/routes/offersOnce.test.ts`, `tests/routes/ownLink.test.ts`, `docs/decisions.md` L696, L891, `docs/handbook.md` L277 |
| Case 211 |  | `tests/routes/join.test.ts` |
| Case 212 |  | `tests/routes/app.test.ts` |
| Case 213 | Case 17 | `tests/routes/join.test.ts`, `src/lib/server/app/signupNote.ts` |
| Case 214 | Case 18 | `tests/routes/setupFormJob.test.ts`, `tests/schedule/setupFormJob.test.ts` |
| Case 217 |  | `tests/routes/personLinks.test.ts`, `src/lib/server/app/book.ts` |
| Case 225 | Case 30 | `tests/routes/personLinks.test.ts`, `tests/routes/ownLink.test.ts` |
| Case 227 | Case 36 | `tests/routes/buddy.test.ts`, `tests/app/wantsBuddy.test.ts` |
| Case 228 | Case 38 | `tests/routes/haveSheets.test.ts`, `tests/routes/ownLink.test.ts` |
| Case 229 | Case 38 | `tests/routes/ownLink.test.ts`, `tests/routes/calendarFile.test.ts` |
| Case 230 | Case 38 | `tests/routes/ownLink.test.ts`, `tests/routes/calendarFile.test.ts` |
| Case 231 | Case 38 | `tests/routes/calendarFile.test.ts`, `tests/schedule/ics.test.ts` |
| Case 234 | Case 40 | `tests/routes/buddy.test.ts`, `tests/schedule/buddy.test.ts` |
| Case 235 | Case 40 | `tests/routes/buddy.test.ts`, `tests/schedule/buddy.test.ts` |
| Case 237 | Case 43 | `tests/routes/call.test.ts`, `tests/routes/jobLinks.test.ts` |
| Case 238 |  | `tests/routes/call.test.ts` |
| Case 248 |  | `tests/routes/app.test.ts` |
| Case 250 | Case 56 | `tests/routes/personLinks.test.ts`, `tests/app/runner.test.ts` |
| Case 251 | Case 56 | `tests/routes/personLinks.test.ts` |
| Case 257 | Case 56 | `tests/routes/personLinks.test.ts`, `tests/app/runner.test.ts` |
| Case 261 | Case 61 | `tests/routes/personLinks.test.ts` |
| Case 275 | Case 72 | `tests/routes/moreSheets.test.ts` |
| Case 279 | Case 75 | `tests/routes/personLinks.test.ts`, `tests/app/report.test.ts` |
| Case 280 | Case 75 | `tests/routes/personLinks.test.ts`, `tests/app/report.test.ts` |
| Case 287 | Case 82 | `tests/routes/personLinks.test.ts`, `tests/app/report.test.ts` |
| Case 292 | Case 85 | `tests/routes/app.test.ts` |
| Case 299 | Case 91 | `tests/routes/app.test.ts`, `tests/app/petition.test.ts` |
| Case 315 |  | `tests/routes/placesKind.test.ts` |
| Case 319 | Case 111 | `tests/routes/app.test.ts` |
| Case 325 | Case 118 | `tests/routes/dropOffNote.test.ts` |
| Case 365 |  | `tests/routes/messagesSteps.test.ts` |
| Case 369 | Case 145 | `tests/routes/messagesSteps.test.ts` |
| Case 374 |  | `tests/routes/messagesSteps.test.ts` |
| Case 375 | Case 147 | `tests/routes/messagesSteps.test.ts` |
| Case 376 | Case 150 | `tests/routes/app.test.ts` |
| Case 380 | Case 150 | `tests/routes/app.test.ts` |
| Case 386 |  | `tests/routes/jobLinks.test.ts` |
| Case 391 | Case 154 | `tests/routes/pipeline.test.ts` |
| Case 392 |  | `tests/routes/stopMarker.test.ts` |
| Case 408 | Case 158 | `tests/routes/openBoard.test.ts`, `tests/app/callList.test.ts` |
| Case 415 | Case 166 | `tests/routes/signInCallback.test.ts`, `tests/routes/sign-in.test.ts` |
| Case 420 | Case 171 | `tests/routes/app.test.ts` |
| Case 423 | Case 172 | `tests/routes/app.test.ts`, `tests/app/schedule.test.ts` |
| Case 426 | Case 178 | `tests/routes/personLinks.test.ts`, `tests/components/turnedOff.test.ts` |
| Case 427 | Case 181 | `tests/routes/dropOffNote.test.ts` |
| Case 431 | Case 186 | `tests/routes/hiddenPages.test.ts`, `tests/routes/settingsQuestions.test.ts` |
| Case 436 |  | `tests/routes/personLinks.test.ts` |
| Case 449 | Case 197 | `tests/routes/join.test.ts`, `tests/routes/ownLink.test.ts` |
| Case 450 |  | `tests/routes/join.test.ts`, `tests/routes/haveSheets.test.ts` |
| Case 455 | Case 200 | `tests/routes/doubleSubmit.test.ts`, `tests/routes/dropOffNote.test.ts` |
| Case 457 | Case 202 | `tests/routes/ownLink.test.ts`, `tests/routes/personLinks.test.ts` |
| Case 458 | Case 202 | `tests/routes/ownLink.test.ts`, `tests/scrollReset.test.ts` |
| Case 462 | Case 204 | `tests/routes/app.test.ts`, `tests/routes/hiddenPages.test.ts` |
| Case 463 | Case 206 | `tests/routes/pipeline.test.ts` |
| Case 464 | Case 206 | `tests/routes/personLinks.test.ts` |
| Case 466 | Case 207 | `tests/routes/app.test.ts` |
| Case 467 | Case 208 | `tests/routes/app.test.ts`, `tests/routes/personLinks.test.ts` |
| Case 472 | Case 197 | `tests/routes/join.test.ts` |

### Schedule and message rules (`tests/schedule/` and `src/lib/schedule/`)

| Case | Split from | Sources |
|---|---|---|
| Case 21 |  | `tests/schedule/pipeline.test.ts`, `tests/schedule/setupFormJob.test.ts`, `src/lib/schedule/pipeline.ts` |
| Case 35 |  | `tests/schedule/lastHour.test.ts`, `tests/routes/round2Pages.test.ts`, `tests/routes/join.test.ts`, `src/lib/schedule/lastHour.ts`, `docs/decisions.md` L1439 |
| Case 41 |  | `tests/schedule/needs.test.ts`, `tests/app/book-synced.test.ts`, `src/lib/schedule/needs.ts`, `docs/decisions.md` L1006 |
| Case 97 |  | `tests/schedule/signatureCount.test.ts`, `tests/app/homeNumbers.test.ts`, `tests/routes/pipelineDropdowns.test.ts`, `src/lib/schedule/signatureCount.ts`, `docs/handbook.md` L235 |
| Case 118 |  | `tests/schedule/sheetsTag.test.ts`, `tests/routes/ownLink.test.ts`, `tests/components/dayRow.test.ts`, `docs/decisions.md` L736-L737, L1443 |
| Case 121 |  | `tests/schedule/bookingSheets.test.ts`, `tests/schedule/pipeline.test.ts`, `tests/app/moreSheets.test.ts`, `tests/app/petition.test.ts`, `src/lib/server/app/pickupLink.ts` |
| Case 126 |  | `tests/schedule/boardCards.test.ts`, `tests/app/board.test.ts`, `src/lib/schedule/boardCards.ts` |
| Case 139 |  | `tests/schedule/messages.test.ts`, `src/lib/schedule/messages.ts` |
| Case 140 |  | `tests/schedule/templates.test.ts`, `tests/schedule/dennisWords.test.ts`, `tests/app/templates.test.ts`, `tests/components/messageCard.test.ts`, `tests/appsScript/emails.test.ts` |
| Case 141 |  | `tests/schedule/templates.test.ts`, `tests/routes/welcomeEmail.test.ts`, `tests/words.test.ts`, `tests/appsScript/emails.test.ts` |
| Case 155 |  | `tests/schedule/pipeline.test.ts`, `tests/app/pipeline.test.ts`, `src/lib/schedule/pipeline.ts` |
| Case 182 |  | `tests/schedule/csv.test.ts`, `src/lib/schedule/csv.ts`, `src/lib/server/app/importList.ts` |
| Case 187 |  | `tests/schedule/dates.test.ts`, `tests/app/outbox.test.ts`, `tests/app/people.test.ts`, `tests/app/planForm.test.ts`, `src/lib/schedule/dates.ts`, `docs/decisions.md` L1398, L1428 |
| Case 189 |  | `tests/schedule/fit.test.ts`, `tests/schedule/dates.test.ts`, `tests/workbook/cells.test.ts`, `tests/workbook/tabs.test.ts`, `tests/routes/personLinks.test.ts` |
| Case 192 |  | `tests/schedule/address.test.ts`, `tests/schedule/wards.test.ts`, `tests/components/spotPicker.test.ts`, `src/lib/schedule/wards.ts` |
| Case 193 |  | `tests/schedule/fit.test.ts`, `tests/app/refill.test.ts`, `tests/app/usualDays.test.ts`, `src/lib/schedule/usualDays.ts` |
| Case 194 |  | `tests/schedule/counts.test.ts`, `tests/schedule/followUp.test.ts`, `tests/app/after.test.ts`, `tests/app/moreSheets.test.ts`, `tests/app/runner.test.ts`, `tests/routes/haveSheets.test.ts`, `docs/decisions.md` L1427, L1440-L1441 |
| Case 195 |  | `tests/schedule/csv.test.ts`, `tests/workbook/cells.test.ts`, `tests/workbook/read.test.ts` |
| Case 196 |  | `tests/schedule/ics.test.ts`, `tests/schedule/maps.test.ts`, `src/lib/schedule/ics.ts`, `src/lib/schedule/maps.ts` |
| Case 216 | Case 21 | `tests/schedule/pipeline.test.ts`, `tests/schedule/setupFormJob.test.ts` |
| Case 222 | Case 26 | `tests/schedule/spotFilter.test.ts`, `tests/routes/ownLink.test.ts` |
| Case 223 | Case 26 | `tests/schedule/spotFilter.test.ts`, `tests/routes/ownLink.test.ts` |
| Case 226 | Case 35 | `tests/schedule/lastHour.test.ts`, `tests/routes/round2Pages.test.ts` |
| Case 232 | Case 39 | `tests/schedule/spotFilter.test.ts` |
| Case 256 |  | `tests/schedule/calendarMonth.test.ts` |
| Case 268 | Case 68 | `tests/schedule/needs.test.ts`, `tests/app/people.test.ts` |
| Case 288 | Case 83 | `tests/schedule/custody.test.ts`, `tests/app/report.test.ts` |
| Case 290 |  | `tests/schedule/custody.test.ts` |
| Case 295 | Case 87 | `tests/schedule/custody.test.ts` |
| Case 303 | Case 97 | `tests/schedule/signatureCount.test.ts` |
| Case 317 | Case 110 | `tests/schedule/byPlace.test.ts` |
| Case 331 | Case 121 | `tests/schedule/bookingSheets.test.ts`, `tests/schedule/pipeline.test.ts` |
| Case 352 | Case 137 | `tests/schedule/due.test.ts`, `tests/app/offers.test.ts` |
| Case 354 | Case 138 | `tests/schedule/messages.test.ts`, `tests/schedule/dennisWords.test.ts` |
| Case 355 |  | `tests/schedule/dennisWords.test.ts` |
| Case 356 | Case 138 | `tests/schedule/messages.test.ts`, `tests/appsScript/emails.test.ts` |
| Case 357 | Case 140 | `tests/schedule/templates.test.ts`, `tests/appsScript/welcome.test.ts` |
| Case 358 | Case 140 | `tests/schedule/templates.test.ts`, `tests/appsScript/emails.test.ts` |
| Case 359 | Case 140 | `tests/schedule/templates.test.ts` |
| Case 360 | Case 140 | `tests/schedule/templates.test.ts`, `tests/components/messageCard.test.ts` |
| Case 361 | Case 140 | `tests/schedule/templates.test.ts` |
| Case 362 | Case 141 | `tests/schedule/templates.test.ts` |
| Case 364 |  | `tests/schedule/templateDefaults.test.ts` |
| Case 372 | Case 145 | `tests/schedule/due.test.ts` |
| Case 377 | Case 150 | `tests/schedule/byPlace.test.ts`, `tests/components/dayRow.test.ts` |
| Case 378 | Case 150 | `tests/schedule/personWords.test.ts` |
| Case 385 | Case 152 | `tests/schedule/needs.test.ts`, `tests/routes/updates.test.ts`, `tests/app/updates.test.ts` |
| Case 387 | Case 152 | `tests/schedule/needs.test.ts`, `tests/app/updates.test.ts` |
| Case 388 | Case 152 | `tests/schedule/sheets.test.ts`, `tests/app/updates.test.ts` |
| Case 390 | Case 154 | `tests/schedule/pipeline.test.ts`, `tests/routes/pipeline.test.ts`, `tests/app/pipeline.test.ts` |
| Case 393 | Case 155 | `tests/schedule/pipeline.test.ts`, `tests/routes/pipelineDropdowns.test.ts`, `tests/app/pipeline.test.ts` |
| Case 394 | Case 155 | `tests/schedule/pipeline.test.ts`, `tests/app/pipeline.test.ts` |
| Case 395 |  | `tests/schedule/custody.test.ts`, `tests/schedule/sheets.test.ts`, `tests/schedule/pipeline.test.ts` |
| Case 396 | Case 156 | `tests/schedule/boardCards.test.ts`, `tests/app/board.test.ts` |
| Case 399 | Case 157 | `tests/schedule/fit.test.ts`, `tests/app/callList.test.ts` |
| Case 400 | Case 157 | `tests/schedule/fit.test.ts`, `tests/app/refill.test.ts` |
| Case 401 | Case 157 | `tests/schedule/fit.test.ts` |
| Case 402 | Case 157 | `tests/schedule/fit.test.ts` |
| Case 403 | Case 157 | `tests/schedule/fit.test.ts` |
| Case 404 | Case 157 | `tests/schedule/fit.test.ts`, `tests/app/callList.test.ts` |
| Case 413 | Case 161 | `tests/schedule/sheetBadge.test.ts`, `tests/components/petition.test.ts` |
| Case 432 | Case 187 | `tests/schedule/dates.test.ts` |
| Case 439 | Case 191 | `tests/schedule/address.test.ts`, `tests/app/addressOnFile.test.ts` |
| Case 442 | Case 192 | `tests/schedule/wards.test.ts` |
| Case 443 | Case 193 | `tests/schedule/fit.test.ts` |
| Case 444 | Case 194 | `tests/schedule/followUp.test.ts`, `tests/schedule/buddy.test.ts` |
| Case 446 | Case 194 | `tests/schedule/followUp.test.ts`, `tests/schedule/picks.test.ts`, `tests/routes/personLinks.test.ts` |
| Case 448 | Case 196 | `tests/schedule/maps.test.ts`, `tests/schedule/ics.test.ts` |
| Case 470 | Case 194 | `tests/schedule/counts.test.ts`, `tests/routes/ownLink.test.ts`, `tests/app/sheetPlan.test.ts` |
| Case 471 | Case 194 | `tests/schedule/followUp.test.ts` |

### Server safety helpers (`tests/server/`)

| Case | Split from | Sources |
|---|---|---|
| Case 183 |  | `tests/server/safeBack.test.ts`, `tests/components/reach.test.ts`, `tests/routes/jobLinks.test.ts`, `tests/routes/personLinks.test.ts`, `tests/app/board.test.ts` |
| Case 428 | Case 183 | `tests/server/safeBack.test.ts`, `tests/components/reach.test.ts` |

### Visual and contrast rules (`tests/styles/`)

| Case | Split from | Sources |
|---|---|---|
| Case 198 |  | `tests/styles/materials.test.ts`, `tests/components/controls.test.ts`, `tests/components/restyle.test.ts`, `tests/components/openSpotsNames.test.ts`, `tests/components/pickTray.test.ts`, `docs/decisions.md` L132, L142, L294 |
| Case 452 | Case 198 | `tests/styles/materials.test.ts` |
| Case 453 | Case 198 | `tests/styles/materials.test.ts`, `tests/components/month.test.ts` |

### Input parsing (`tests/workbook/`)

| Case | Split from | Sources |
|---|---|---|
| Case 113 |  | `tests/workbook/startOnly.test.ts`, `tests/appsScript/emails.test.ts`, `tests/schedule/ics.test.ts`, `src/lib/server/app/report.ts`, `docs/decisions.md` L246 |
| Case 188 |  | `tests/workbook/cells.test.ts`, `tests/workbook/startOnly.test.ts`, `tests/schedule/dates.test.ts`, `tests/appsScript/emails.test.ts` |
| Case 218 | Case 23 | `tests/workbook/read.test.ts`, `tests/app/book.test.ts` |
| Case 309 | Case 102 | `tests/workbook/read.test.ts` |
| Case 321 | Case 113 | `tests/workbook/startOnly.test.ts` |
| Case 322 | Case 113 | `tests/workbook/startOnly.test.ts`, `src/lib/server/app/report.ts` |
| Case 326 | Case 119 | `tests/workbook/tabs.test.ts`, `tests/app/homeNumbers.test.ts` |
| Case 433 | Case 188 | `tests/workbook/startOnly.test.ts` |
| Case 434 | Case 188 | `tests/workbook/cells.test.ts` |
| Case 435 | Case 189 | `tests/workbook/tabs.test.ts` |
| Case 447 | Case 195 | `tests/workbook/cells.test.ts`, `tests/schedule/csv.test.ts` |

### Decisions, status definitions, and handbook (`docs/`)

| Case | Split from | Sources |
|---|---|---|
| Case 8 |  | `docs/decisions.md` L1202, `docs/status-definitions.md` L12 |
| Case 11 |  | `docs/decisions.md` L502 |
| Case 90 |  | `docs/decisions.md` L418, L420 |
| Case 95 |  | `docs/decisions.md` L339 |
| Case 98 |  | `docs/decisions.md` L1118, L1259, `docs/handbook.md` L235 |
| Case 122 |  | `docs/decisions.md` L1172, `tests/schedule/sheetsTag.test.ts` |
| Case 128 |  | `docs/decisions.md` L1259, `docs/handbook.md` L235 |
| Case 132 |  | `docs/decisions.md` L1322, `docs/handbook.md` L54 |
| Case 162 |  | `docs/decisions.md` L1226-L1228 |
| Case 289 | Case 84 | `docs/decisions.md` L886, L1007, `docs/status-definitions.md` L37 |
| Case 314 | Case 106 | `src/lib/server/app/places.ts`, `docs/decisions.md` |
| Case 324 | Case 117 | `docs/decisions.md` L1173, `docs/status-definitions.md` L40 |
| Case 338 | Case 128 | `docs/decisions.md` L1259, `docs/handbook.md` L235 |
| Case 414 | Case 166 | `src/hooks.server.ts`, `docs/decisions.md` |
| Case 430 | Case 185 | `CLAUDE.md` L24, `docs/primitives/development-system.md` L24 |

## 3. Coverage

Command that counts every test file and test declaration under `tests/`:

```bash
python3 -c 'import glob,re; fs=sorted(glob.glob("tests/**/*.test.ts",recursive=True)); p=re.compile(r"^\s*(?:it|test)(?:\.(?:only|skip|todo|concurrent|sequential|fails|each|for))?\s*\(",re.M); cs=[(f,len(p.findall(open(f).read()))) for f in fs]; print("\n".join(f"{f}\t{c}" for f,c in cs)); print("TOTAL",len(cs),sum(c for _,c in cs))'
```

That command finds **179** test files and **2924** test declarations. After reading every test body in C139.4, **1900** tests support crossing cases in `docs/vhq-2/cases.md` (48 more than the first estimate of 1852, reclassified inside mixed test files), **954** exist only for the spreadsheet or sync, and **70** are internal plumbing.

| Test file | Tests | Cases produced | Why none (when 0) |
|---|---:|---:|---|
| `tests/app/addressOnFile.test.ts` | 9 | 6 |  |
| `tests/app/after.test.ts` | 25 | 10 |  |
| `tests/app/board.test.ts` | 29 | 26 |  |
| `tests/app/book-synced.test.ts` | 56 | 8 |  |
| `tests/app/book.test.ts` | 31 | 20 |  |
| `tests/app/buddy-synced.test.ts` | 3 | 0 | spreadsheet or sync (workbook Buddy column ignores) |
| `tests/app/callList.test.ts` | 13 | 12 |  |
| `tests/app/firstSeen.test.ts` | 7 | 9 |  |
| `tests/app/homeNumbers.test.ts` | 23 | 14 |  |
| `tests/app/mode.test.ts` | 24 | 0 | spreadsheet or sync (mirror, synced, and moved mode rules) |
| `tests/app/moreSheets.test.ts` | 20 | 9 |  |
| `tests/app/offers.test.ts` | 28 | 18 |  |
| `tests/app/outbox.test.ts` | 13 | 8 |  |
| `tests/app/people.test.ts` | 57 | 30 |  |
| `tests/app/personLinks.test.ts` | 9 | 0 | spreadsheet or sync (People Web app link column sync and email re-keying) |
| `tests/app/petition.test.ts` | 83 | 59 |  |
| `tests/app/pipeline.test.ts` | 28 | 21 |  |
| `tests/app/places.test.ts` | 19 | 10 |  |
| `tests/app/planCells.test.ts` | 6 | 1 |  |
| `tests/app/planForm.test.ts` | 14 | 7 |  |
| `tests/app/refill.test.ts` | 24 | 17 |  |
| `tests/app/report.test.ts` | 79 | 51 |  |
| `tests/app/reportCells.test.ts` | 19 | 0 | spreadsheet or sync (Shifts cell writes and pre-ID buffering, place ratings covered by `tests/app/report.test.ts`) |
| `tests/app/reportStack.test.ts` | 18 | 2 |  |
| `tests/app/runner.test.ts` | 68 | 39 |  |
| `tests/app/runners.test.ts` | 9 | 4 |  |
| `tests/app/schedule.test.ts` | 13 | 13 |  |
| `tests/app/scheduledOnSheetLog.test.ts` | 2 | 0 | spreadsheet or sync (reading Sheet log scheduled and delivered dates) |
| `tests/app/sendVolunteers.test.ts` | 8 | 6 |  |
| `tests/app/sheetAsks.test.ts` | 3 | 0 | spreadsheet or sync (Sheet log row reuse across rebooks, plan rules covered by `tests/app/sheetPlan.test.ts`) |
| `tests/app/sheetPlan.test.ts` | 42 | 20 |  |
| `tests/app/stackRebook.test.ts` | 6 | 0 | spreadsheet or sync (Sheet log Stack ID preservation across cancel and rebook, plan rules covered by `tests/app/sheetPlan.test.ts`) |
| `tests/app/templates.test.ts` | 4 | 4 |  |
| `tests/app/today.test.ts` | 8 | 9 |  |
| `tests/app/updates.test.ts` | 27 | 12 |  |
| `tests/app/usualDays.test.ts` | 11 | 4 |  |
| `tests/app/wantsBuddy.test.ts` | 16 | 5 |  |
| `tests/app/week.test.ts` | 10 | 5 |  |
| `tests/appsScript/addressCheck.test.ts` | 21 | 2 |  |
| `tests/appsScript/auditBuilder.test.ts` | 25 | 0 | spreadsheet or sync (audit workbook copy builder and sanitizer) |
| `tests/appsScript/auditBuilderMain.test.ts` | 14 | 0 | spreadsheet or sync (audit workbook and form copy runner) |
| `tests/appsScript/auditDrift.test.ts` | 7 | 0 | spreadsheet or sync (live versus audit workbook drift checker) |
| `tests/appsScript/emails.test.ts` | 87 | 28 |  |
| `tests/appsScript/emailsConfig.test.ts` | 17 | 14 |  |
| `tests/appsScript/welcome.test.ts` | 70 | 19 |  |
| `tests/audit/links.test.ts` | 6 | 1 |  |
| `tests/audit/outboxFailures.test.ts` | 9 | 0 | spreadsheet or sync (outbox failures and dropped-write notices) |
| `tests/audit/pickupReachesWorkbook.test.ts` | 24 | 10 |  |
| `tests/audit/sharedPhone.test.ts` | 11 | 9 |  |
| `tests/audit/sharingRecovery.test.ts` | 8 | 0 | spreadsheet or sync (Drive sharing 403 and 404 polling recovery) |
| `tests/audit/spotWrites.test.ts` | 14 | 1 |  |
| `tests/audit/undoSynced.test.ts` | 6 | 0 | spreadsheet or sync (refusing undo in synced mode, undo rules covered by `tests/app/book.test.ts`) |
| `tests/auth/access.test.ts` | 15 | 10 |  |
| `tests/auth/session.test.ts` | 9 | 4 |  |
| `tests/components/controls.test.ts` | 8 | 4 |  |
| `tests/components/dayRow.test.ts` | 11 | 9 |  |
| `tests/components/jobDialog.test.ts` | 17 | 4 |  |
| `tests/components/messageCard.test.ts` | 8 | 5 |  |
| `tests/components/month.test.ts` | 10 | 3 |  |
| `tests/components/noEmailCopy.test.ts` | 2 | 2 |  |
| `tests/components/openSpotsNames.test.ts` | 8 | 4 |  |
| `tests/components/petition.test.ts` | 27 | 16 |  |
| `tests/components/pickTray.test.ts` | 5 | 8 |  |
| `tests/components/reach.test.ts` | 2 | 1 |  |
| `tests/components/restyle.test.ts` | 11 | 3 |  |
| `tests/components/shiftCalendar.test.ts` | 8 | 6 |  |
| `tests/components/spotPicker.test.ts` | 6 | 5 |  |
| `tests/components/todayBoard.test.ts` | 8 | 4 |  |
| `tests/components/turnedOff.test.ts` | 6 | 4 |  |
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
| `tests/routes/app.test.ts` | 103 | 79 |  |
| `tests/routes/buddy.test.ts` | 11 | 7 |  |
| `tests/routes/calendarFile.test.ts` | 5 | 3 |  |
| `tests/routes/call.test.ts` | 10 | 4 |  |
| `tests/routes/callPage.test.ts` | 4 | 5 |  |
| `tests/routes/connect.test.ts` | 28 | 0 | spreadsheet or sync (connecting and reading a Google Sheets workbook) |
| `tests/routes/doubleSubmit.test.ts` | 20 | 29 |  |
| `tests/routes/dropOffNote.test.ts` | 10 | 12 |  |
| `tests/routes/frame.test.ts` | 5 | 3 |  |
| `tests/routes/haveSheets.test.ts` | 12 | 12 |  |
| `tests/routes/hiddenPages.test.ts` | 10 | 6 |  |
| `tests/routes/jobLinks.test.ts` | 20 | 7 |  |
| `tests/routes/join.test.ts` | 50 | 34 |  |
| `tests/routes/legal.test.ts` | 6 | 2 |  |
| `tests/routes/messagesSteps.test.ts` | 31 | 14 |  |
| `tests/routes/moreSheets.test.ts` | 9 | 12 |  |
| `tests/routes/namedActions.test.ts` | 1 | 0 | plumbing (framework form-action naming rule) |
| `tests/routes/offersOnce.test.ts` | 4 | 2 |  |
| `tests/routes/openBoard.test.ts` | 2 | 2 |  |
| `tests/routes/ownLink.test.ts` | 64 | 50 |  |
| `tests/routes/personLinks.test.ts` | 97 | 72 |  |
| `tests/routes/petitionStages.test.ts` | 2 | 2 |  |
| `tests/routes/pipeline.test.ts` | 43 | 24 |  |
| `tests/routes/pipelineDropdowns.test.ts` | 13 | 8 |  |
| `tests/routes/placeWard.test.ts` | 5 | 3 |  |
| `tests/routes/placesKind.test.ts` | 6 | 2 |  |
| `tests/routes/round2Pages.test.ts` | 10 | 9 |  |
| `tests/routes/settingsQuestions.test.ts` | 11 | 15 |  |
| `tests/routes/setupFormJob.test.ts` | 4 | 2 |  |
| `tests/routes/sign-in.test.ts` | 1 | 2 |  |
| `tests/routes/signInCallback.test.ts` | 9 | 8 |  |
| `tests/routes/stopMarker.test.ts` | 14 | 8 |  |
| `tests/routes/updates.test.ts` | 25 | 15 |  |
| `tests/routes/welcomeEmail.test.ts` | 8 | 6 |  |
| `tests/schedule/address.test.ts` | 4 | 3 |  |
| `tests/schedule/boardCards.test.ts` | 15 | 7 |  |
| `tests/schedule/bookingSheets.test.ts` | 7 | 2 |  |
| `tests/schedule/buddy.test.ts` | 6 | 4 |  |
| `tests/schedule/byPlace.test.ts` | 3 | 2 |  |
| `tests/schedule/calendarMonth.test.ts` | 15 | 6 |  |
| `tests/schedule/counts.test.ts` | 2 | 1 |  |
| `tests/schedule/csv.test.ts` | 2 | 2 |  |
| `tests/schedule/custody.test.ts` | 16 | 17 |  |
| `tests/schedule/dates.test.ts` | 9 | 7 |  |
| `tests/schedule/dennisWords.test.ts` | 5 | 3 |  |
| `tests/schedule/due.test.ts` | 6 | 2 |  |
| `tests/schedule/fit.test.ts` | 21 | 13 |  |
| `tests/schedule/followUp.test.ts` | 11 | 10 |  |
| `tests/schedule/ics.test.ts` | 12 | 8 |  |
| `tests/schedule/lastHour.test.ts` | 6 | 5 |  |
| `tests/schedule/maps.test.ts` | 2 | 2 |  |
| `tests/schedule/messages.test.ts` | 22 | 14 |  |
| `tests/schedule/moreWords.test.ts` | 2 | 3 |  |
| `tests/schedule/nearWords.test.ts` | 3 | 1 |  |
| `tests/schedule/needs.test.ts` | 18 | 11 |  |
| `tests/schedule/personWords.test.ts` | 12 | 7 |  |
| `tests/schedule/petitionWords.test.ts` | 13 | 3 |  |
| `tests/schedule/picks.test.ts` | 8 | 8 |  |
| `tests/schedule/pipeline.test.ts` | 32 | 27 |  |
| `tests/schedule/priorities.test.ts` | 7 | 5 |  |
| `tests/schedule/setupFormJob.test.ts` | 3 | 4 |  |
| `tests/schedule/sheetBadge.test.ts` | 8 | 4 |  |
| `tests/schedule/sheets.test.ts` | 28 | 22 |  |
| `tests/schedule/sheetsTag.test.ts` | 11 | 5 |  |
| `tests/schedule/signatureCount.test.ts` | 8 | 2 |  |
| `tests/schedule/spotFilter.test.ts` | 11 | 9 |  |
| `tests/schedule/steps.test.ts` | 3 | 1 |  |
| `tests/schedule/templateDefaults.test.ts` | 12 | 11 |  |
| `tests/schedule/templates.test.ts` | 22 | 8 |  |
| `tests/schedule/wards.test.ts` | 4 | 1 |  |
| `tests/scripts/backfillPickupLinks.test.ts` | 1 | 0 | plumbing (one-time historical pickup-link backfill script) |
| `tests/scripts/migrate.test.ts` | 5 | 0 | plumbing (deployment migration script gating) |
| `tests/scrollReset.test.ts` | 3 | 2 |  |
| `tests/server/safeBack.test.ts` | 3 | 1 |  |
| `tests/setup/suiteLock.test.ts` | 8 | 0 | plumbing (local test-runner concurrency lock) |
| `tests/smoke.test.ts` | 1 | 2 |  |
| `tests/styles/materials.test.ts` | 9 | 2 |  |
| `tests/submitOnce.test.ts` | 9 | 4 |  |
| `tests/sync/cancelAndRebook.test.ts` | 9 | 3 |  |
| `tests/sync/outbox.test.ts` | 46 | 0 | spreadsheet or sync (Sheets write outbox, leases, backoff, and write guards) |
| `tests/sync/read-workbooks.test.ts` | 1 | 0 | plumbing (scheduled function fallback when blob store is absent) |
| `tests/sync/scheduledNeverWritten.test.ts` | 1 | 1 |  |
| `tests/sync/scopes.test.ts` | 1 | 0 | spreadsheet or sync (Drive metadata read-only scope for polling) |
| `tests/sync/sheetLog.test.ts` | 99 | 10 |  |
| `tests/sync/sheetLogRowsNameShift.test.ts` | 1 | 0 | spreadsheet or sync (Sheet log shift-ID column guard, shift-link rule covered by `tests/schedule/pipeline.test.ts`) |
| `tests/sync/sheets.test.ts` | 42 | 0 | spreadsheet or sync (Google Sheets API writer and formula guards) and plumbing (token retry) |
| `tests/sync/watch.test.ts` | 21 | 0 | spreadsheet or sync (Drive modified-time watcher) and plumbing (blob fallback and token retry) |
| `tests/words.test.ts` | 11 | 1 |  |
| `tests/workbook/cells.test.ts` | 5 | 4 |  |
| `tests/workbook/crowd.test.ts` | 5 | 0 | plumbing (synthetic local preview fixture generator) |
| `tests/workbook/emailTemplates.test.ts` | 8 | 0 | spreadsheet or sync (parsing workbook Email templates tab grid) |
| `tests/workbook/homeData.test.ts` | 7 | 0 | spreadsheet or sync (parsing workbook Home data tab blocks) |
| `tests/workbook/ids.test.ts` | 12 | 0 | spreadsheet or sync (workbook hidden row IDs and duplicate restamping) |
| `tests/workbook/places.test.ts` | 24 | 2 |  |
| `tests/workbook/priorityData.test.ts` | 4 | 0 | spreadsheet or sync (parsing workbook Priority data tab) |
| `tests/workbook/read.test.ts` | 57 | 6 |  |
| `tests/workbook/shape.test.ts` | 15 | 0 | spreadsheet or sync (workbook tab headers, retired columns, and aliases) |
| `tests/workbook/startOnly.test.ts` | 6 | 4 |  |
| `tests/workbook/tabs.test.ts` | 41 | 3 |  |
| **Total (179 files: 141 produced cases, 38 produced none)** | **2924** | **472 distinct cases** | **954 spreadsheet or sync, 70 plumbing** |

## 4. Test by test

One row per test across all 141 files that produced cases (**2496** test rows total): **1900** tests support crossing cases in `docs/vhq-2/cases.md`, while **551** spreadsheet-only or sync tests and **45** plumbing tests live inside those same mixed files and did not cross. The **1900** crossing tests exceed the first estimate of 1,852 by 48 because reading every test body reclassified 48 tests inside mixed files (primarily in `tests/appsScript/`, `tests/sync/`, `tests/routes/`, and `tests/app/`) that also enforce crossing app rules.

| File | Test | Case |
|---|---|---|
| `tests/app/addressOnFile.test.ts` | street, Washington, DC with a bare unit reads street, Unit, city and ZIP | Case 440, Case 441 |
| `tests/app/addressOnFile.test.ts` | no comma and D.C. spellings read the same | Case 441 |
| `tests/app/addressOnFile.test.ts` | a unit that already says what it is keeps its words | Case 440 |
| `tests/app/addressOnFile.test.ts` | no ZIP still ends at DC, without doubling the city | Case 441 |
| `tests/app/addressOnFile.test.ts` | another shape keeps its words, adding the unit and a ZIP it lacks | Case 440, Case 441 |
| `tests/app/addressOnFile.test.ts` | the quadrant follows the street | Case 439, Case 192 |
| `tests/app/addressOnFile.test.ts` | a street that already ends with its quadrant does not get it twice | Case 439 |
| `tests/app/addressOnFile.test.ts` | a blank or unknown quadrant, unit or ZIP leaves no stray comma, space or dot | Case 191 |
| `tests/app/addressOnFile.test.ts` | no street is no address, whatever the ZIP | Case 469 |
| `tests/app/after.test.ts` | handed to you writes a Picked up handoff to the organizer, with the sheets they held | Case 93, Case 85 |
| `tests/app/after.test.ts` | left at a drop spot writes that handoff with where | Case 93, Case 85 |
| `tests/app/after.test.ts` | still with them, or no answer, writes no handoff | Case 93 |
| `tests/app/after.test.ts` | saving again changes the one handoff, and does not add a second | Case 300 |
| `tests/app/after.test.ts` | saving again with the sheets still with them, or no answer, takes the earlier handoff off, in the history | Case 300, Case 204 |
| `tests/app/after.test.ts` | a sheets question never asked (undefined) leaves an earlier handoff as it is | Case 300 |
| `tests/app/after.test.ts` | the save action with the petition off posts no sheets field and keeps the earlier handoff; turning it on again changes nothing | Case 186, Case 300 |
| `tests/app/after.test.ts` | signatures from a hand-built post: Infinity, a negative and text are not counts | Case 445 |
| `tests/app/after.test.ts` | a null note leaves the saved note as it is | Case 85 |
| `tests/app/after.test.ts` | the shift note goes on the shift, and an empty note clears it | Case 85 |
| `tests/app/after.test.ts` | after_note survives a second read | Not crossed (spreadsheet or sync) |
| `tests/app/after.test.ts` | Shift N of M for the shifts that ended without an after-record | Case 291 |
| `tests/app/after.test.ts` | a shift with its after-record saved is not counted | Case 291 |
| `tests/app/after.test.ts` | the page: the place in the queue, the one primary, the running total and the sheets question | Case 291, Case 451 |
| `tests/app/after.test.ts` | the form preloads the saved sheets answer and drop spot | Case 85, Case 93 |
| `tests/app/after.test.ts` | the last shift in the queue saves with plain Save | Case 291, Case 451 |
| `tests/app/after.test.ts` | a shift on another day names that day in the running total | Case 291 |
| `tests/app/after.test.ts` | Save and go to the next writes the sheets and the note, then opens the next shift | Case 291, Case 93 |
| `tests/app/after.test.ts` | with no shift left, Save goes back to the schedule | Case 291 |
| `tests/app/after.test.ts` | /after is prefilled from the volunteer's report, and Handed to you is a receipt | Case 85, Case 89, Case 93, Case 300 |
| `tests/app/after.test.ts` | a receipt made elsewhere: no second handoff, the card says who has them, and Still with them keeps it | Case 300 |
| `tests/app/after.test.ts` | a Retriever typed before the move is never taken back | Not crossed (spreadsheet or sync) |
| `tests/app/after.test.ts` | Handed to you calls off a pickup nobody has taken | Case 297, Case 93 |
| `tests/app/after.test.ts` | Left at a drop spot is a receipt too | Case 93 |
| `tests/app/after.test.ts` | a report that says they did not go prefills No-show | Case 85 |
| `tests/app/board.test.ts` | a run whose person has no shift says the run\'s own day, not a shift (F2 fix round, I2) | Case 126 |
| `tests/app/board.test.ts` | a run given back needs a runner, and the runner who gave it back is not offered | Case 58, Case 259, Case 55, Case 204 |
| `tests/app/board.test.ts` | a runner with no when and where for 2 days needs someone, with a red reason, worked out from now | Case 59 |
| `tests/app/board.test.ts` | I set it up myself gives the run to the organizer's People record with when and where, in one batch | Case 55, Case 204, Case 461 |
| `tests/app/board.test.ts` | a run done this week is one line in Done, and Mark done puts it there | Case 156 |
| `tests/app/board.test.ts` | a synced group shows runs with no run actions; a mirror group none that write | Not crossed (spreadsheet or sync) |
| `tests/app/board.test.ts` | a pick-up ask is Blank sheets to collect; once answered it never shows, though the ask stays open | Case 156, Case 46, Case 396 |
| `tests/app/board.test.ts` | a drop-off ask in a moved group is its run, with the ask as its reason | Case 156, Case 276, Case 396 |
| `tests/app/board.test.ts` | "I\'ll bring them to you" is In progress with Got them | Case 156, Case 89, Case 396 |
| `tests/app/board.test.ts` | a pick-up with nobody to collect needs a runner at stop 5 | Case 156, Case 87, Case 396 |
| `tests/app/board.test.ts` | a dropped shift with blank sheets: Call, Get the blank sheets back, keeps them | Case 64, Case 156, Case 204, Case 396 |
| `tests/app/board.test.ts` | blank sheets back, given and done, leave the volunteer and join the runner\'s stock, never signed custody | Case 123, Case 332 |
| `tests/app/board.test.ts` | "<name> keeps them" writes a note and the card goes | Case 263 |
| `tests/app/board.test.ts` | a report not in by the next evening is a card, from 6 pm the day after | Case 86, Case 156, Case 396 |
| `tests/app/board.test.ts` | the newest logged contact is the last call, in words that say message | Case 396, Case 307 |
| `tests/app/board.test.ts` | petition off: no cards | Case 186, Case 156 |
| `tests/app/board.test.ts` | only organizer routes and server modules import the board (M2) | Not crossed (plumbing) |
| `tests/app/board.test.ts` | stillOut and the board keep Sam\'s signed sheets apart from a blank pick-up, open and done | Case 121, Case 123 |
| `tests/app/board.test.ts` | the runner pool labels a blank pick-up as blank sheets | Case 66, Case 123 |
| `tests/app/board.test.ts` | Got them on Sam\'s signed sheets leaves the blank pick-up alone, and the bring card goes | Case 89, Case 121 |
| `tests/app/board.test.ts` | a delivery the volunteer says never came: "<first> has them" settles it in a moved group, never in a synced one | Case 62 |
| `tests/app/board.test.ts` | synced: a lot given to a runner counts in their load until it is delivered (eight-volunteer run) | Not crossed (spreadsheet or sync) |
| `tests/app/board.test.ts` | blank sheets to collect at booking go to a drop spot or At the shift through markAssigned | Case 245, Case 156, Case 204 |
| `tests/app/board.test.ts` | synced: a drop-off ask is given on the ask itself, never on the booking\'s plan (final review C1); with no stack of its own it is read only | Not crossed (spreadsheet or sync) |
| `tests/app/board.test.ts` | a handoff dated the ask\'s own day never hides it: it may be the morning\'s drop; one dated after its day does (fix round 2, N3) | Case 397 |
| `tests/app/board.test.ts` | synced: an ask follows the person off a cancelled shift, and with no shift left offers no At the shift (walkthrough 2026-12-07) | Case 277, Case 245 |
| `tests/app/board.test.ts` | synced: with no runners marked, a drop-off still has Give it to, and the organizer can bring them (walkthrough 2026-12-07) | Case 245, Case 55 |
| `tests/app/board.test.ts` | synced: a drop-off plan from booking is a card a runner can be named on | Not crossed (spreadsheet or sync) |
| `tests/app/board.test.ts` | I\'ll do it myself on signed sheets keeps the count, and is refused once someone collects them | Case 55, Case 87 |
| `tests/app/book-synced.test.ts` | the reader reads the Onboarding form: Casey has it on file, Devon does not | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | "Setup form on file" reads Yes or Staff, in any case; a workbook without the column has no one on file | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | the column renamed "Onboarding form on file" reads the same, and wins when both are there | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | locate finds the renamed column as an optional People header | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | "Staff, not needed", the workbook\'s own staff answer, counts as on file | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | "Not needed" (long-time campaign volunteers) counts as on file | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | booking an open row fills it: Volunteer and Status Tentative, same ID | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | booking a shift whose first open row is taken fills its next open row, in sheet order | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a shift with no open row left is full: nothing is added to Shifts and nothing is booked | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | two bookings for the last spot: one ok, one told it is full | Case 22 |
| `tests/app/book-synced.test.ts` | open spots offer only shifts with a free row on Shifts, and never more spots than free rows | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a self-scheduler booking with sheets in hand writes Confirmed with sheets; one that needs sheets writes Tentative (2026-12-09) | Case 31, Case 53 |
| `tests/app/book-synced.test.ts` | booking clears Emails sent on the row it fills, and writes no such cell when the column is not there (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | book-first: a person on People with Onboarding form on file blank books Tentative | Case 18 |
| `tests/app/book-synced.test.ts` | an archived person is still not booked | Case 24, Case 219 |
| `tests/app/book-synced.test.ts` | a moved group still books without the Onboarding form, and writes nothing | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a write that fails stays queued, and the booking stands | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | the ask link yes writes Tentative on the row | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | the ask link no clears Volunteer and Status, so the spot reads open | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | can't make it writes Cancelled and adds one open row for the same shift, offered at once | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | put me back fills the reopened row as a new booking; the cancelled row stays Cancelled | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | put me back when someone took the reopened row: the spot is taken, nothing is written | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | put me back moves the plan and its stack to the new booking, never a copy | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a no on an ask clears its row and adds none: the cleared row is the open spot | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | "I will be there" does not mark a confirmed Status: that comes from the sheets | Case 68, Case 53 |
| `tests/app/book-synced.test.ts` | Pencil in writes Tentative on the open row (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a pencil-in never lapses: the scheduled upkeep changes no booking and clears no row in a synced group (2026-12-09) | Case 41 |
| `tests/app/book-synced.test.ts` | each change carries the row as last read: Location, Start and Volunteer | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a change before the next read checks the cells the app wrote | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a cancel lands Cancelled and adds one open row below the last shift, which the next read offers | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | cleared cancel: keeps X out of free rows, queues Cancelled with blank expect, restores Cancelled on drain, and queues no second write | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | cleared cancel with replacement deleted: nothing is queued and X is offered as an open row | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | cleared cancel reused with another volunteer: nothing is queued | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | cleared cancel in a non-synced group is unaffected | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | cleared cancel stays out of open_sheet_ids when another row on the same shift is stamped with an ID | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a change to a row the app just filled, before any read, lands | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a sort of part of the columns moved the IDs: the change is held and nothing is written | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a sort moved the ID onto an open row: a clear that would "already hold" there is held, not marked written | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a copied row carries the ID twice: the change is held and neither row is written | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a Volunteer retyped in the workbook since the last read is not cleared | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a held booking keeps a trace after the next read: Problems, Updates, and the volunteer notice fire with no cell values | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a booking given up after 5 tries names the person and the shift too, and notifies after a read drops it | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | after a no clears the row, the next booking fills that same row | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a refilled row's old booking takes its plan with it | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a cancelled row keeps its name, so the next booking fills the next open row | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | dates, starts and ends the app writes read back as the same shift | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | filled rows read back the same: no row is added, no formula is written, and parity finds nothing | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | two drains at once never run together: the rows land on different rows | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a sheets answer with two picks saves both plans and fills open rows, adding none | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | the new volunteer never takes over the last one\'s sheets plan, and booking two shifts plans both | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | a new open Shifts row with no ID is stamped and offered on openSpots in a single read, and can be booked right away | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | if open1 was taken in the sheet, booking checks open3 and uses it cleanly | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | booking uses checkRow with known ID column and writeRow with one batchGet each (5 Sheets requests total) | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | when the only open row is filled or shifted in the sheet, placePerson and takeSpots return JUST_TAKEN and book nothing for it | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | when the sheet is unreachable during pre-check, booking still confirms and queues | Not crossed (spreadsheet or sync) |
| `tests/app/book-synced.test.ts` | cancelling before read or finding the same volunteer already on the shift leaves no false taken notice | Not crossed (spreadsheet or sync) |
| `tests/app/book.test.ts` | a free person is booked, with a history line, and the group is marked as changed | Case 39, Case 204 |
| `tests/app/book.test.ts` | two people for the last spot at once: one wins; a full shift refuses, and a pencil-in holds a spot | Case 22 |
| `tests/app/book.test.ts` | an overlapping shift is refused and named; a pencil-in counts | Case 23, Case 218 |
| `tests/app/book.test.ts` | a person already on the shift, a started shift, and an unknown person are refused | Case 24, Case 71 |
| `tests/app/book.test.ts` | pencilled in, said yes, coming, cannot make it, put back | Case 69, Case 271, Case 116 |
| `tests/app/book.test.ts` | put back in a moved group keeps the one plan on the same booking | Case 271 |
| `tests/app/book.test.ts` | said no frees the spot; put back after the spot was taken is refused | Case 271 |
| `tests/app/book.test.ts` | a plus one takes no spot | Case 73 |
| `tests/app/book.test.ts` | moving makes the old booking Moved and a new one Booked | Case 116, Case 323 |
| `tests/app/book.test.ts` | undo a booking removes it; undo again is refused | Case 204 |
| `tests/app/book.test.ts` | undo is refused once the record changed again | Case 204 |
| `tests/app/book.test.ts` | undo puts a state back | Case 204 |
| `tests/app/book.test.ts` | another group cannot undo this group change | Case 174, Case 204 |
| `tests/app/book.test.ts` | a sheet plan saved with insertTracked is undone by its history line | Case 204 |
| `tests/app/book.test.ts` | Undo of one line of a batch reverses every line of it, newest first | Case 461 |
| `tests/app/book.test.ts` | an Undo line of a batch cannot itself be undone | Case 204 |
| `tests/app/book.test.ts` | two lines on one record in one batch (insert, then update) are undone newest first | Case 461 |
| `tests/app/book.test.ts` | a batch with one record changed since is not undone at all | Case 461 |
| `tests/app/book.test.ts` | putting a swapped booking back clears the swapped reason | Case 271 |
| `tests/app/book.test.ts` | a swap of a booking whose shift is already past is refused: the old booking stays | Case 272, Case 71 |
| `tests/app/book.test.ts` | a swap of a booking still ahead releases it when something new is booked | Case 70 |
| `tests/app/book.test.ts` | a cancelled shift flags its run and deletes nothing | Case 63, Case 204 |
| `tests/app/book.test.ts` | a cancel in a synced group flags nothing | Not crossed (spreadsheet or sync) |
| `tests/app/book.test.ts` | a moved shift flags its run and a delivery now on or after the shift day | Case 65 |
| `tests/app/book.test.ts` | a swap for another spot flags the old spot's delivery with the new day | Case 65 |
| `tests/app/book.test.ts` | takes every pick and saves one sheets answer on each new booking | Case 224, Case 461 |
| `tests/app/book.test.ts` | "have" saves has=have with no count | Case 31 |
| `tests/app/book.test.ts` | a pick filled by someone else is counted in full and the rest still book | Case 224 |
| `tests/app/book.test.ts` | booking the same picks twice books nothing new and names them in already | Case 24, Case 224 |
| `tests/app/book.test.ts` | a refused sheets answer keeps the bookings and says why in planError | Case 224 |
| `tests/app/book.test.ts` | sheets null saves no sheet_plan | Case 224 |
| `tests/app/callList.test.ts` | staff (Volunteer prospect N) are not on it | Case 310 |
| `tests/app/callList.test.ts` | someone with a shift coming up is grouped as booked, with the shift | Case 399 |
| `tests/app/callList.test.ts` | ticked free on Availability for a priority spot: first group, that spot first | Case 157, Case 399 |
| `tests/app/callList.test.ts` | free that day at another time of day is not ticked, but still fits | Case 400, Case 443 |
| `tests/app/callList.test.ts` | usual days only: the usual group, and never a spot at a time already held | Case 399, Case 407, Case 443 |
| `tests/app/callList.test.ts` | no days known: ask which days; no phone and no email are flagged | Case 399, Case 404 |
| `tests/app/callList.test.ts` | a short phone is flagged to check | Case 404, Case 435 |
| `tests/app/callList.test.ts` | the groups come in order, and within a group a reachable person comes first | Case 399 |
| `tests/app/callList.test.ts` | said no comes last and is left off the board | Case 399, Case 407 |
| `tests/app/callList.test.ts` | priority places first, each open shift counted by who is free | Case 158, Case 408 |
| `tests/app/callList.test.ts` | a shift nobody can take counts toward "nobody free" | Case 408 |
| `tests/app/callList.test.ts` | ranks ★ spots before ◆ Places before unstarred dates, and ignores passed ★ dates | Case 158, Case 408, Case 114, Case 108 |
| `tests/app/callList.test.ts` | a place that is a priority twice (★ and the Places tick) comes before one with either (C4) | Case 158, Case 408, Case 114 |
| `tests/app/firstSeen.test.ts` | booking a person stamps the booking | Case 135, Case 133 |
| `tests/app/firstSeen.test.ts` | a pencil-in is not stamped, and answering yes stamps it | Case 349, Case 135 |
| `tests/app/firstSeen.test.ts` | confirming a booking first read before ship leaves its stamp null | Case 133 |
| `tests/app/firstSeen.test.ts` | a stamped booking keeps its stamp when confirmed, and Undo of a cancel puts it back | Case 135, Case 204 |
| `tests/app/firstSeen.test.ts` | adding a person by hand stamps first seen | Case 209, Case 100 |
| `tests/app/firstSeen.test.ts` | a person added by their own sign-up is stamped first seen | Case 1 |
| `tests/app/firstSeen.test.ts` | a person added by a list import is not stamped | Case 209, Case 20, Case 348 |
| `tests/app/homeNumbers.test.ts` | with no Home data, the app keeps its own rule | Case 127, Case 326 |
| `tests/app/homeNumbers.test.ts` | while the workbook is read, Home's Settings win | Not crossed (spreadsheet or sync) |
| `tests/app/homeNumbers.test.ts` | after the move, the app Settings win | Not crossed (spreadsheet or sync) |
| `tests/app/homeNumbers.test.ts` | at the move, Home's Settings become the app's own | Not crossed (spreadsheet or sync) |
| `tests/app/homeNumbers.test.ts` | a read without the tab clears what an earlier read stored | Not crossed (spreadsheet or sync) |
| `tests/app/homeNumbers.test.ts` | total is the three stages, the new rule (2026-12-08), plus every typed count | Case 97, Case 337 |
| `tests/app/homeNumbers.test.ts` | one stack in each state: with the circulator, counted, verified | Case 97 |
| `tests/app/homeNumbers.test.ts` | a stack verified with no count typed counts once, at its verified count (L-18) | Case 97 |
| `tests/app/homeNumbers.test.ts` | this week: shifts dated this week plus changes logged this week; a starting point counts in no week | Case 337, Case 339 |
| `tests/app/homeNumbers.test.ts` | a past shift with signatures with the circulator and no retriever; late past the setting | Case 161, Case 127 |
| `tests/app/homeNumbers.test.ts` | the collect list groups volunteers whose sheets went to one person | Case 92, Case 161 |
| `tests/app/homeNumbers.test.ts` | signed sheets with a runner stay on the collect list as with Alex | Case 88, Case 91, Case 161 |
| `tests/app/homeNumbers.test.ts` | Drop-offs to expect and Blank sheets to collect list their rows | Case 81, Case 299, Case 161 |
| `tests/app/homeNumbers.test.ts` | the workbook's Status words (2026-12-09), furthest first | Case 119 |
| `tests/app/homeNumbers.test.ts` | the Collected on date alone moves a stack to Collected; a count is the Counted step | Case 119, Case 301 |
| `tests/app/homeNumbers.test.ts` | the due day: Collection scheduled, else the day after the last held shift, else Delivered on plus the overdue days | Case 326 |
| `tests/app/homeNumbers.test.ts` | every stack is a card; a next step with nobody set to go is Not assigned | Case 161, Case 119 |
| `tests/app/homeNumbers.test.ts` | a read group's cards take the typed dates from the read, and the last held shift on the stack | Case 326, Case 97 |
| `tests/app/homeNumbers.test.ts` | a card shows the most validated count: verified, else counted, else reported (L-18) | Case 97 |
| `tests/app/homeNumbers.test.ts` | a verified stack shows its verified count; a collected stack with no count shows what was reported | Case 97 |
| `tests/app/homeNumbers.test.ts` | a Cancelled, Rescheduled or No-show shift is not held: the due day falls back to the last held one | Case 326 |
| `tests/app/homeNumbers.test.ts` | stackCards marks rows whose shifts are all off as Cancelled or Shift cancelled, sheets out (via Stack ID or For shift), and Sheets = 0 as Cancelled | Case 119, Case 125, Case 161 |
| `tests/app/homeNumbers.test.ts` | since the changeover cleanup (D9-36), a Sheet log under its old header names does not read | Not crossed (spreadsheet or sync) |
| `tests/app/moreSheets.test.ts` | an ask stores one row tied to the chosen shift | Case 72 |
| `tests/app/moreSheets.test.ts` | a pickup opens no run | Case 46, Case 72 |
| `tests/app/moreSheets.test.ts` | a drop-off opens an unassigned delivery run for the chosen shift date and stores its id | Case 276 |
| `tests/app/moreSheets.test.ts` | a second ask the same day for the same shift changes the open row instead of adding one (Review Focus 4) | Case 273 |
| `tests/app/moreSheets.test.ts` | an ask for a different shift the same day is a new row | Case 273 |
| `tests/app/moreSheets.test.ts` | a drop-off served the same day is answered: the next ask is a new row with its own run (I1) | Case 273 |
| `tests/app/moreSheets.test.ts` | a drop-off with a runner already named is answered: the next ask gets its own run (I1) | Case 273 |
| `tests/app/moreSheets.test.ts` | a pickup answered by a delivery after it is not merged into (I1) | Case 273 |
| `tests/app/moreSheets.test.ts` | a handoff dated the day of the ask answers it for the tag; a revised ask that day still changes the ungiven ask (final review I3, N6) | Case 273 |
| `tests/app/moreSheets.test.ts` | a drop logged that morning does not split a revised same-day drop-off: one waiting run, the new count (N6) | Case 273 |
| `tests/app/moreSheets.test.ts` | a pickup with nothing come since is merged into | Case 273 |
| `tests/app/moreSheets.test.ts` | a pickup the same day after a drop-off takes the unassigned run off the plan | Case 276 |
| `tests/app/moreSheets.test.ts` | an ask on another day is a new row | Case 273 |
| `tests/app/moreSheets.test.ts` | an ask with no valid booked shift is refused | Case 72 |
| `tests/app/moreSheets.test.ts` | one Undo takes back the ask and its run | Case 72, Case 461 |
| `tests/app/moreSheets.test.ts` | openAsks lists the open asks, newest first | Case 274 |
| `tests/app/moreSheets.test.ts` | mirror and petition off refuse | Case 186, Case 72 |
| `tests/app/moreSheets.test.ts` | a count that is not a whole number from 1 to 500 is refused | Case 72, Case 470 |
| `tests/app/moreSheets.test.ts` | N7: drop-off instructions fill People when blank and never overwrite existing ones | Case 239, Case 72 |
| `tests/app/moreSheets.test.ts` | opens no run, starts a new lot of paper with For shift and Top-up Notes, keeps booking Stack ID untouched | Not crossed (spreadsheet or sync) |
| `tests/app/offers.test.ts` | a Tentative row added by a second read is offered, typed on Shifts, with a link | Case 135, Case 138 |
| `tests/app/offers.test.ts` | a row present at the first read is not offered | Case 133 |
| `tests/app/offers.test.ts` | the same booking cancelled is no longer offered | Case 135 |
| `tests/app/offers.test.ts` | a mirror group's You're booked has no link and asks for a reply | Not crossed (spreadsheet or sync) |
| `tests/app/offers.test.ts` | the moved-to booking of a move is not offered: Shift changed covers it | Case 351 |
| `tests/app/offers.test.ts` | a sent one is not offered again | Case 135, Case 145 |
| `tests/app/offers.test.ts` | an archived person with a live booking gets no You're booked | Case 24, Case 135 |
| `tests/app/offers.test.ts` | an archived person is not asked about sheets | Case 24, Case 352 |
| `tests/app/offers.test.ts` | handled bookings make no token and add no statement | Not crossed (plumbing) |
| `tests/app/offers.test.ts` | reminders / How did it go | Not crossed (plumbing) |
| `tests/app/offers.test.ts` | a booking first seen after 5 pm two days before gets You\'re booked and no reminder | Case 267, Case 135 |
| `tests/app/offers.test.ts` | a booking seen earlier gets its reminder with no contact line | Case 267, Case 354 |
| `tests/app/offers.test.ts` | each reminder carries the place email to everyone on the shift | Case 148 |
| `tests/app/offers.test.ts` | marking the place email sent leaves out each own reminder for that shift; undoing it brings them back | Case 148, Case 371 |
| `tests/app/offers.test.ts` | dismissing the place email leaves every person's own reminder offered | Case 148, Case 370 |
| `tests/app/offers.test.ts` | the place email leaves out a person who gets You\'re booked instead | Case 148, Case 267 |
| `tests/app/offers.test.ts` | a confirmed person is noted Confirmed | Case 267 |
| `tests/app/offers.test.ts` | one reminder for every held booking: Tentative and confirmed both use the reminder template (2026-12-09) | Case 267, Case 140 |
| `tests/app/offers.test.ts` | a person added on a second read is offered the Onboarding form that day | Case 137, Case 145 |
| `tests/app/offers.test.ts` | a later day names the day it was added | Case 137 |
| `tests/app/offers.test.ts` | not 8 days later | Case 137 |
| `tests/app/offers.test.ts` | not when the group has no Onboarding form link | Case 137 |
| `tests/app/offers.test.ts` | not once the Onboarding form is on file | Case 137 |
| `tests/app/offers.test.ts` | a booking 3 days out with no sheets plan is offered, and not once a plan exists | Case 352 |
| `tests/app/offers.test.ts` | not 4 days out, and not with the petition off | Case 352, Case 186 |
| `tests/app/offers.test.ts` | offered all of day 5, not day 6 | Case 353, Case 372 |
| `tests/app/offers.test.ts` | never for a shift dated before 11 December 2026, once that day has come (B16) | Case 278, Case 353 |
| `tests/app/offers.test.ts` | is sorted, with the reminder due tonight before a report | Case 372 |
| `tests/app/outbox.test.ts` | a message marked sent at 9 pm in New York shows that day, not the next | Case 187, Case 371 |
| `tests/app/outbox.test.ts` | hides the message from reminders, writes no contact line, and says so | Case 370 |
| `tests/app/outbox.test.ts` | Undo brings it back, and dismissing again hides it again | Case 370, Case 204 |
| `tests/app/outbox.test.ts` | none with the petition off | Case 186, Case 138 |
| `tests/app/outbox.test.ts` | with the petition on, a mirror group is asked to reply and a moved group gets the link | Case 138 |
| `tests/app/outbox.test.ts` | a booking with an answer carries that answer's line | Case 138 |
| `tests/app/outbox.test.ts` | a dismissed "You\'re booked" is not offered again | Case 370, Case 135 |
| `tests/app/outbox.test.ts` | Dismiss is offered only where it is asked for, so other screens never show a false "marked sent" | Case 370, Case 373 |
| `tests/app/outbox.test.ts` | sentToday lists marks since midnight in the zone, newest first, with who sent them | Case 371, Case 187 |
| `tests/app/outbox.test.ts` | a dismissed reminder is listed in notSending, returns to offers after bringBack, and bringBack is logged | Case 370, Case 204 |
| `tests/app/outbox.test.ts` | a dismissal 8 days old is not listed | Case 370 |
| `tests/app/outbox.test.ts` | undoSent removes the mark and the contact line, and the email returns | Case 371 |
| `tests/app/outbox.test.ts` | another organizer's mark cannot be undone, and neither can a dismissal | Case 371 |
| `tests/app/people.test.ts` | a call logged at 9 pm in New York is that day, not the next | Case 187, Case 307 |
| `tests/app/people.test.ts` | a note written at 9 pm in New York is that day | Case 187, Case 307 |
| `tests/app/people.test.ts` | booked tomorrow and not answered is first in To contact today; confirmed is not | Case 159 |
| `tests/app/people.test.ts` | a reminder marked sent does not take the person off tomorrow | Case 269 |
| `tests/app/people.test.ts` | tomorrow is the next calendar day in the group\'s time zone | Case 187, Case 159 |
| `tests/app/people.test.ts` | a cancellation yesterday for a shift in 3 days is listed after the unanswered, and an old or far one is not | Case 159 |
| `tests/app/people.test.ts` | a swapped booking is not a cancel, and a real cancel beside it is | Case 70, Case 159 |
| `tests/app/people.test.ts` | ?group= filters, and the switch bank lists only groups with people | Case 409 |
| `tests/app/people.test.ts` | the forms carry show, group and search, and the redirect rebuilds the view without ?/contact | Case 463 |
| `tests/app/people.test.ts` | each contact form on a row posts the view it came from | Case 463 |
| `tests/app/people.test.ts` | an email read from the workbook is encoded in the Email link | Case 428 |
| `tests/app/people.test.ts` | in mirror mode the rows show neither button and the book routes answer 403 with nothing written | Not crossed (spreadsheet or sync) |
| `tests/app/people.test.ts` | synced shows Can\'t make it and After a call but no Coming | Not crossed (spreadsheet or sync) |
| `tests/app/people.test.ts` | the unanswered row offers both buttons and the answered row only Can\'t make it | Case 270 |
| `tests/app/people.test.ts` | the buttons post the booking to /book with a way back to this view | Case 463 |
| `tests/app/people.test.ts` | Coming confirms through /book and goes back to /people | Case 270, Case 463 |
| `tests/app/people.test.ts` | Can\'t make it cancels and the person is then listed as just cancelled | Case 270, Case 69, Case 159 |
| `tests/app/people.test.ts` | a person with two shifts tomorrow has two entries and two sets of answers | Case 270, Case 159 |
| `tests/app/people.test.ts` | tomorrowGroups lists only unanswered entries, in start order, one group per shift | Case 159, Case 270 |
| `tests/app/people.test.ts` | the tag reads "Tomorrow: not confirmed", never "No answer" | Case 118, Case 207 |
| `tests/app/people.test.ts` | the not-confirmed group has a sub-heading for the shift | Case 159 |
| `tests/app/people.test.ts` | the row button reads "Place <first>" and opens the booking screen | Case 39, Case 159 |
| `tests/app/people.test.ts` | call outcomes sit in one After a call menu | Case 307, Case 105 |
| `tests/app/people.test.ts` | the New group explains when New ends | Case 101 |
| `tests/app/people.test.ts` | no ask-who-is-free tool since the pipeline restructure (2026-12-08) | Case 100 |
| `tests/app/people.test.ts` | a person with no contact reads "No contact yet", with a phone and last contact on one quiet line | Case 307, Case 159 |
| `tests/app/people.test.ts` | at the first logged contact | Case 101 |
| `tests/app/people.test.ts` | at the first booked shift | Case 101 |
| `tests/app/people.test.ts` | at a shift that has ended | Case 101 |
| `tests/app/people.test.ts` | a cancelled booking on an ended shift leaves the person New | Case 101 |
| `tests/app/people.test.ts` | a pencilled or asked booking does not clear New | Case 101 |
| `tests/app/people.test.ts` | memberName falls back to the email before the @ | Case 429 |
| `tests/app/people.test.ts` | the Runner tick stays moved only (403 in synced, no runner box outside moved) | Not crossed (spreadsheet or sync) |
| `tests/app/people.test.ts` | each shift has its answers, posting back to the person page | Case 39, Case 41, Case 69, Case 73 |
| `tests/app/people.test.ts` | synced shows Can\'t make it, Said yes and Said no but no Coming | Not crossed (spreadsheet or sync) |
| `tests/app/people.test.ts` | mirror shows no answers and says where to change it | Not crossed (spreadsheet or sync) |
| `tests/app/people.test.ts` | Can\'t make it, Said yes and Said no work from the person page and the People row | Not crossed (spreadsheet or sync) |
| `tests/app/people.test.ts` | a synced Coming is not written as confirmed | Not crossed (spreadsheet or sync) |
| `tests/app/people.test.ts` | mirror refuses every answer with 403 | Not crossed (spreadsheet or sync) |
| `tests/app/people.test.ts` | +1 stays moved only | Not crossed (spreadsheet or sync) |
| `tests/app/people.test.ts` | a pencilled shift reads Tentative | Case 118, Case 207 |
| `tests/app/people.test.ts` | history names who logged each line | Case 307, Case 410 |
| `tests/app/people.test.ts` | the workbook last contact shows once, as from the workbook, and not when a logged line has that date | Not crossed (spreadsheet or sync) |
| `tests/app/people.test.ts` | a call logged at 9 pm local shows that day, not the next UTC day | Case 187, Case 307 |
| `tests/app/people.test.ts` | with 15 logged lines and a workbook line, History shows the 12 newest and still the workbook line | Case 410 |
| `tests/app/people.test.ts` | spots that fit list up to 5 open spots, best fit first | Case 405 |
| `tests/app/people.test.ts` | a shift that has already started today is left out | Case 407, Case 187 |
| `tests/app/people.test.ts` | a full spot, or one the person holds, is left out | Case 407 |
| `tests/app/people.test.ts` | no fitting spot says so on the person page | Case 405 |
| `tests/app/people.test.ts` | the person page lists the spot, Put Avery here, and the link to every open spot | Case 405, Case 39 |
| `tests/app/people.test.ts` | the booking screen with a person orders shifts by fit | Case 400, Case 39 |
| `tests/app/people.test.ts` | at least 16 priority spots show before any cap, ranked star then place ahead of ordinary spots | Case 405, Case 114 |
| `tests/app/people.test.ts` | a person an organizer adds is not held | Case 10 |
| `tests/app/people.test.ts` | someone from the Onboarding form or the sign-up page is held; one from People is not | Case 9, Case 10 |
| `tests/app/people.test.ts` | Mark reviewed lets them through, records who, and Undo holds them again | Case 9, Case 204 |
| `tests/app/people.test.ts` | a second mark writes nothing and keeps the first reviewer | Case 210 |
| `tests/app/people.test.ts` | the person page offers Mark reviewed as its one primary action while held, and not after | Case 11, Case 451 |
| `tests/app/petition.test.ts` | in hand is validated plus turned in and not yet checked; estimates stay apart | Case 97, Case 304 |
| `tests/app/petition.test.ts` | who holds sheets: drop-offs less pick-ups | Case 123, Case 161 |
| `tests/app/petition.test.ts` | a holder ZIP comes from People, since the Sheet log holds none | Not crossed (spreadsheet or sync) |
| `tests/app/petition.test.ts` | a request with no delivery planned needs you, until a delivery is planned | Case 156, Case 161 |
| `tests/app/petition.test.ts` | held sheets past the overdue days: a blank pick-up never quiets the nudge, a signed pickup does (F1 fix round 2) | Case 296, Case 121 |
| `tests/app/petition.test.ts` | a delivery with no runner reads "No runner yet", and still needs you | Case 241, Case 156 |
| `tests/app/petition.test.ts` | a report's count is read when the booking's own cell is blank (R7) | Case 94, Case 97 |
| `tests/app/petition.test.ts` | a pickup marked done logs the sheets with the runner, and turns nothing in yet (C1) | Case 88 |
| `tests/app/petition.test.ts` | a delivery marked done logs the workbook words for sheets out, with the runner | Case 45, Case 204 |
| `tests/app/petition.test.ts` | after the due date the days left are zero or negative, not one, and the headline in hand skips future rows | Case 339 |
| `tests/app/petition.test.ts` | inHandOn is zero before any row, and counts only rows on or before the date | Case 339 |
| `tests/app/petition.test.ts` | with no goal, no checks, no handoffs: nulls, an empty history, and no NaN | Case 339, Case 344 |
| `tests/app/petition.test.ts` | pace, history, next 7 days and valid rate from a goal and a check | Case 99, Case 339, Case 340 |
| `tests/app/petition.test.ts` | pace numbers from a fixture with known figures | Case 339 |
| `tests/app/petition.test.ts` | with no counted bookings, next7 still counts the people booked | Case 340 |
| `tests/app/petition.test.ts` | a request waits to go out; an out stack is held; an overdue stack needs a pickup; a stack back counts as turned in | Case 326, Case 127, Case 161 |
| `tests/app/petition.test.ts` | a stack back counts once, at its most validated count: verified, else counted, else reported (L-18) | Case 97 |
| `tests/app/petition.test.ts` | a row with no ID still shows on the screens, and is on the Problems list | Not crossed (spreadsheet or sync) |
| `tests/app/petition.test.ts` | the reader writes only handoff words the app knows | Not crossed (spreadsheet or sync) |
| `tests/app/petition.test.ts` | the kinds and their words | Case 119, Case 123 |
| `tests/app/petition.test.ts` | Dropped off puts sheets out and counts no signatures | Case 123 |
| `tests/app/petition.test.ts` | %s brings sheets back and turns signatures in | Case 88, Case 89, Case 94, Case 123 |
| `tests/app/petition.test.ts` | other words count as neither, even ones the old matching took | Not crossed (spreadsheet or sync) |
| `tests/app/petition.test.ts` | Blank sheets delivered, from the workbook, puts sheets out and counts no signatures | Not crossed (spreadsheet or sync) |
| `tests/app/petition.test.ts` | %s, from the workbook, brings sheets back and turns signatures in | Not crossed (spreadsheet or sync) |
| `tests/app/petition.test.ts` | Turned in to campaign, from the workbook, is a record only: no count changes | Not crossed (spreadsheet or sync) |
| `tests/app/petition.test.ts` | the old app words still count as before | Not crossed (spreadsheet or sync) |
| `tests/app/petition.test.ts` | a holder from the workbook words shows with the sheets still out and the day they went out | Not crossed (spreadsheet or sync) |
| `tests/app/petition.test.ts` | the table ignores case and spaces at the ends, as a typed cell may have them | Not crossed (spreadsheet or sync) |
| `tests/app/petition.test.ts` | inHandOn uses the same table | Case 339 |
| `tests/app/petition.test.ts` | logHandoff writes each kind with its words | Case 119, Case 123 |
| `tests/app/petition.test.ts` | a link with the key: the name as text, what they hold, and Change person | Case 161, Case 184 |
| `tests/app/petition.test.ts` | someone who holds no sheets, and someone with no estimate | Case 161 |
| `tests/app/petition.test.ts` | one picker, by name: no option value or visible field holds a key | Case 184 |
| `tests/app/petition.test.ts` | the handoff form opens with the kind chosen | Case 95 |
| `tests/app/petition.test.ts` | an unknown kind is ignored | Case 446 |
| `tests/app/petition.test.ts` | passed-on moves sheets from one holder to another and keeps sheets out the same | Case 124 |
| `tests/app/petition.test.ts` | a kind that is an inherited property name is refused and nothing is written | Case 446 |
| `tests/app/petition.test.ts` | a pass larger than the giver holds is refused and nothing is written; the whole stack is fine | Case 335 |
| `tests/app/petition.test.ts` | a pass with signatures entered stores them on the giver row | Case 335 |
| `tests/app/petition.test.ts` | the exported Sheet log gives each person the same sheets out after a pass, and notes who it came from | Case 124, Case 163 |
| `tests/app/petition.test.ts` | passed-on needs a holder to pass to, from the list, and a count | Case 335 |
| `tests/app/petition.test.ts` | every kind is offered but the runner\'s own, none chosen for you | Case 334 |
| `tests/app/petition.test.ts` | Check gives the summary before Save, with the name as text; Save writes it | Case 184, Case 451, Case 455 |
| `tests/app/petition.test.ts` | a duplicate name is told apart, and resolves to the person meant | Case 438 |
| `tests/app/petition.test.ts` | an unknown name: the error, and every other field kept | Case 449 |
| `tests/app/petition.test.ts` | what happened, missing or unknown: Pick what happened. | Case 449, Case 446 |
| `tests/app/petition.test.ts` | in every state the first submit button is the primary, so Enter runs Check or Save | Case 450, Case 451 |
| `tests/app/petition.test.ts` | Change person keeps the other fields and brings the picker back | Case 449 |
| `tests/app/petition.test.ts` | a delivery shows the request and prefills its sheets | Case 46, Case 54 |
| `tests/app/petition.test.ts` | with no request: no line, nothing prefilled | Case 54 |
| `tests/app/petition.test.ts` | moved: planning the drop-off fills the open run | Case 241, Case 53 |
| `tests/app/petition.test.ts` | one Undo empties the run and clears the giver | Case 461, Case 241 |
| `tests/app/petition.test.ts` | a run that is not the person\'s open run is refused | Case 241, Case 57, Case 258 |
| `tests/app/petition.test.ts` | sheets to distribute lists the next 7 days, pencilled included, soonest first, red within 3 | Case 161, Case 395 |
| `tests/app/petition.test.ts` | planning a delivery with no address is refused and says what is missing | Case 50 |
| `tests/app/petition.test.ts` | the plan form shows the refusal | Case 50, Case 449 |
| `tests/app/petition.test.ts` | logging a handoff with no address is saved and flagged on the person page | Case 51 |
| `tests/app/petition.test.ts` | a missing return plan does not block a delivery | Case 50 |
| `tests/app/petition.test.ts` | sheets-none replaces petition-deliver for a person with a booking | Case 398, Case 49 |
| `tests/app/petition.test.ts` | synced: a waiting Sheet log request with Who delivers filled is planned | Not crossed (spreadsheet or sync) |
| `tests/app/petition.test.ts` | a Has sheets claim with none on record is an Updates item, never a handoff | Case 243, Case 244 |
| `tests/app/petition.test.ts` | G20: a moved drop-off with an open run is one item, sheets-none, not petition-runner too | Case 156, Case 241 |
| `tests/app/petition.test.ts` | 5.4: Yes, Robin prints their own is offered with no count, once, and saves | Case 34, Case 49 |
| `tests/app/petition.test.ts` | 5.4: a Has sheets answer still needs a count | Case 244 |
| `tests/app/petition.test.ts` | the schedule tag and Sheets to distribute agree for the same booking | Case 45, Case 161, Case 381 |
| `tests/app/petition.test.ts` | no return plan reads this booking\'s plan, not the person\'s others | Case 50, Case 121 |
| `tests/app/petition.test.ts` | synced: the giver page offers no runner for a pickup, and refuses one | Not crossed (spreadsheet or sync) |
| `tests/app/petition.test.ts` | a %s run cannot be marked done or cancelled, and is not listed | Case 121, Case 336 |
| `tests/app/petition.test.ts` | Got them moves the count to In field hands and keeps the total | Case 89, Case 297, Case 94, Case 75 |
| `tests/app/petition.test.ts` | a runner's Done on a pickup is custody to the runner, not a receipt | Case 88 |
| `tests/app/petition.test.ts` | Got them from Alex sets the Retriever and moves every grouped count | Case 89, Case 91, Case 92 |
| `tests/app/petition.test.ts` | Got them from Alex takes the count on the runner\'s Done when With circulator is blank | Case 91, Case 301 |
| `tests/app/petition.test.ts` | a receipt calls off a pickup, taken or not (red team 4) | Case 297, Case 90 |
| `tests/app/petition.test.ts` | Got them from someone who holds nothing of that person is refused | Case 91 |
| `tests/app/petition.test.ts` | Got them and Got them from Alex give equal totals | Case 88, Case 89, Case 91 |
| `tests/app/petition.test.ts` | the collect list's Got them is the organizer's receipt, and comes back with its Undo | Case 89, Case 298, Case 183, Case 204 |
| `tests/app/petition.test.ts` | Got them from Alex, on the collect list and on the keeper's Updates, is the keeper's receipt with the runner's key | Case 91 |
| `tests/app/petition.test.ts` | Signed sheets with runner moves nothing on the ledgers | Case 88, Case 123 |
| `tests/app/petition.test.ts` | the two ledgers: a runner's delivery and own shift count for the volunteer, and a receipt brings them back (PF11) | Case 123, Case 332 |
| `tests/app/petition.test.ts` | a receipt closes the stack; the next booking starts a new one | Case 89, Case 330 |
| `tests/app/petition.test.ts` | Undo of Got them from Alex reverses every booking it moved | Case 461, Case 92 |
| `tests/app/petition.test.ts` | only an organizer, a runner or a keeper writes a handoff or a Retriever | Case 243, Case 424 |
| `tests/app/pipeline.test.ts` | the stops carry their counts, late counts and own paper | Case 390, Case 393 |
| `tests/app/pipeline.test.ts` | a stop names the records missing what its next step needs | Case 390, Case 393 |
| `tests/app/pipeline.test.ts` | priority-place shifts come first (★ then ◆), then the soonest | Case 114, Case 390 |
| `tests/app/pipeline.test.ts` | the fold lists later shifts needing sheets and its red rows count late at stop 2 | Case 468 |
| `tests/app/pipeline.test.ts` | the giver chip is a person, a place, or No runner yet | Case 54, Case 390 |
| `tests/app/pipeline.test.ts` | a recommended runner shows on the row | Case 265, Case 390 |
| `tests/app/pipeline.test.ts` | the recommendation note clears once a runner is named on the run (B2) | Case 265, Case 390 |
| `tests/app/pipeline.test.ts` | mirror rows carry no keys; synced rows carry the keys that write the Sheet log | Not crossed (spreadsheet or sync) |
| `tests/app/pipeline.test.ts` | job keys carry from=/pipeline?stop=n and are marked as jobs; Open stop and names are not | Case 459, Case 463 |
| `tests/app/pipeline.test.ts` | stop 4: a volunteer who chose a pickup with nobody named gets Choose who picks up (c69b68e2) | Case 87, Case 390 |
| `tests/app/pipeline.test.ts` | petition off: five stops, keyed by what each stop is | Case 390 |
| `tests/app/pipeline.test.ts` | an earlier shift's done delivery never names the giver for a later shift | Case 121, Case 390 |
| `tests/app/pipeline.test.ts` | stop 3: the check-in works in synced; in moved "has them" is one press | Case 45, Case 390 |
| `tests/app/pipeline.test.ts` | where the answer was given, what they can do, and stop 7 counts no planned sheets as back | Case 390, Case 394 |
| `tests/app/pipeline.test.ts` | an old sign-up nobody called counts on the line | Case 21, Case 395 |
| `tests/app/pipeline.test.ts` | a member who hands sheets over at the shift: "Handed over" | Case 245, Case 390 |
| `tests/app/pipeline.test.ts` | own sheets: the green tag, the badge with the green edge, the check-in day, nobody needs to bring them, no chip (M8) | Case 33, Case 390 |
| `tests/app/pipeline.test.ts` | stop 5: Not asked yet with Write the report ask; Ask sent <day> with Enter the report | Case 86, Case 390 |
| `tests/app/pipeline.test.ts` | stop 5: Add the time opens the time form; synced says Name who picks up | Case 87, Case 390 |
| `tests/app/pipeline.test.ts` | stop 3: late handoffs first, then the soonest shift, even before a priority place (M9) | Case 60, Case 390 |
| `tests/app/pipeline.test.ts` | stop 1 sorts the longest wait first, and the notes say how each stop sorts (M9, M10) | Case 390 |
| `tests/app/pipeline.test.ts` | stop 3, sheets already in hand with no giver on record: a neutral in-hand chip, never the red "?" | Case 122, Case 390 |
| `tests/app/pipeline.test.ts` | a row with a shift names its day and time (M11) | Case 390 |
| `tests/app/pipeline.test.ts` | keyFrom moves a key to another way back, and leaves a plain link alone | Not crossed (plumbing) |
| `tests/app/pipeline.test.ts` | counts calendar days in the group zone, so a wait reads the same all day | Case 187, Case 390 |
| `tests/app/pipeline.test.ts` | the new booking shows at 2, needing a runner, beside the old one at 5 | Case 121, Case 468 |
| `tests/app/pipeline.test.ts` | the person page tag reads Needs a drop-off, not Sheets delivered, until the new drop-off is done | Case 118, Case 121 |
| `tests/app/pipeline.test.ts` | names the address and, when it is before the shift, the day asked for | Case 45, Case 390 |
| `tests/app/places.test.ts` | a new regular place has its shifts for the next 4 weeks | Case 106 |
| `tests/app/places.test.ts` | an event's page opens and lists its shifts | Case 313 |
| `tests/app/places.test.ts` | a one-time event can be cut into shifts | Case 313, Case 109 |
| `tests/app/places.test.ts` | changing days moves empty shifts and keeps a shift with someone on it | Case 107 |
| `tests/app/places.test.ts` | removing a place keeps only the shifts with people on them | Case 107 |
| `tests/app/places.test.ts` | the same slot under another key is not made twice | Case 106 |
| `tests/app/places.test.ts` | rule words | Case 106, Case 434 |
| `tests/app/places.test.ts` | ruleLines gives one line per time, sorted by start | Case 106, Case 434 |
| `tests/app/places.test.ts` | spots never go below the booked count | Case 320 |
| `tests/app/places.test.ts` | hours read one line per time, the days after it | Case 106 |
| `tests/app/places.test.ts` | a place with no shifts coming up links to Add days and times when moved | Case 106, Case 203 |
| `tests/app/places.test.ts` | a synced or mirror place with no shifts says to add them in the workbook | Not crossed (spreadsheet or sync) |
| `tests/app/places.test.ts` | the tomorrow line links to the schedule at that place | Case 150 |
| `tests/app/places.test.ts` | the stepper is two forms posting spots one lower and one higher | Case 320, Case 197 |
| `tests/app/places.test.ts` | the minus is disabled at the booked count and the hint says why | Case 320 |
| `tests/app/places.test.ts` | with room above the booked count the minus works and there is no hint | Case 320 |
| `tests/app/places.test.ts` | a synced group sees no stepper | Not crossed (spreadsheet or sync) |
| `tests/app/places.test.ts` | a place page lists the last five reports about it | Case 318 |
| `tests/app/places.test.ts` | a place with nothing said shows no such section | Case 318 |
| `tests/app/planCells.test.ts` | a linked stack writes its row ID to Stack ID | Not crossed (spreadsheet or sync) |
| `tests/app/planCells.test.ts` | an ID typed by hand in Stack ID is never written over; the app\'s own value is | Not crossed (spreadsheet or sync) |
| `tests/app/planCells.test.ts` | "I already have sheets" claims no row until the report has a count; then the row takes Notes "Own sheets" and the shift its Stack ID | Not crossed (spreadsheet or sync) |
| `tests/app/planCells.test.ts` | switching sheets answer updates Shifts Status between Confirmed with sheets and Tentative (V4/V5) | Case 117 |
| `tests/app/planCells.test.ts` | is not read, and the app writes nothing there | Not crossed (spreadsheet or sync) |
| `tests/app/planCells.test.ts` | reads, and a linked stack queues no Stack ID cell | Not crossed (spreadsheet or sync) |
| `tests/app/planForm.test.ts` | runners only, nearest first, each with part of town, sheets in hand and runs this week | Case 54, Case 246 |
| `tests/app/planForm.test.ts` | the plan form draws the map and a row per runner, nearest first | Case 54, Case 246 |
| `tests/app/planForm.test.ts` | a runner short for the run says how many more (G12) | Case 246 |
| `tests/app/planForm.test.ts` | a note with the shift, and each day says how it sits against the shift | Case 247 |
| `tests/app/planForm.test.ts` | the day asked for, and a later day, are named | Case 247 |
| `tests/app/planForm.test.ts` | with no shift ahead, the days are plain and no note shows | Case 247 |
| `tests/app/planForm.test.ts` | Choose a runner lists the recommended runner first, "recommended by Alex" | Case 54, Case 265 |
| `tests/app/planForm.test.ts` | Choose who picks up lists the recommended runner first, "recommended by Alex" | Case 54, Case 265 |
| `tests/app/planForm.test.ts` | runners only, each once, nearest first, with part of town, sheets in hand, runs this week and the map | Case 54, Case 246 |
| `tests/app/planForm.test.ts` | the pickup line names the day in date words, never an ISO date (B9) | Case 432 |
| `tests/app/planForm.test.ts` | the saved choice still names a runner | Case 294, Case 54 |
| `tests/app/planForm.test.ts` | the item is dated when it was sent, so it shows above older rows with its three keys | Case 265 |
| `tests/app/planForm.test.ts` | the words page carries the stop before the save, and I sent it shows the move line | Case 206 |
| `tests/app/planForm.test.ts` | I sent it from anywhere else says only that it was marked sent | Case 206 |
| `tests/app/refill.test.ts` | a pencilled shift dated today does not clear New at 9 pm in New York | Case 101, Case 187 |
| `tests/app/refill.test.ts` | opened: the latest cancelled booking on the shift | Case 236 |
| `tests/app/refill.test.ts` | a swap is an open spot with no name, and a real cancel still names its person | Case 236, Case 70 |
| `tests/app/refill.test.ts` | an empty note is no reason | Case 236 |
| `tests/app/refill.test.ts` | no cancelled booking: opened is null | Case 236 |
| `tests/app/refill.test.ts` | the page leads with the sentence | Case 236 |
| `tests/app/refill.test.ts` | with no reason the sentence ends at the time | Case 236 |
| `tests/app/refill.test.ts` | "Every day" on People fits a Friday spot, as on the Home tab | Case 193, Case 400 |
| `tests/app/refill.test.ts` | timesFit(%s, %s) is %s | Case 443 |
| `tests/app/refill.test.ts` | strong fit: free that day at a fitting time | Case 400, Case 443 |
| `tests/app/refill.test.ts` | reasons read as one line: Free Sat mornings · Usually does Sat · SE | Case 400, Case 403 |
| `tests/app/refill.test.ts` | free that day at another time, or a usual day, could work | Case 400 |
| `tests/app/refill.test.ts` | only the part of town or only New is everyone else | Case 400 |
| `tests/app/refill.test.ts` | can't help now in the last 14 days goes last in everyone else; 15 days ago it is back in its tier | Case 105, Case 400 |
| `tests/app/refill.test.ts` | a pencilled person is first in their group | Case 406 |
| `tests/app/refill.test.ts` | the New tag clears with a logged contact, as on People | Case 101, Case 400 |
| `tests/app/refill.test.ts` | the heading names the place and the spots | Case 42, Case 400 |
| `tests/app/refill.test.ts` | could work shows 4 and a Show more fold | Case 406 |
| `tests/app/refill.test.ts` | a pencilled person on the shift reads tentative, never pencilled in | Case 118, Case 207 |
| `tests/app/refill.test.ts` | Refill shows each person's sheet tag on this shift | Case 118, Case 381 |
| `tests/app/refill.test.ts` | New is the New tag, not a pill | Case 400, Case 452 |
| `tests/app/refill.test.ts` | the button reads Book, with no Ask (A spot opened up went 2026-12-10), and Leave this spot open is in a fold | Case 42, Case 39, Case 389 |
| `tests/app/refill.test.ts` | a synced group shows Book but no Coming; mirror shows neither | Not crossed (spreadsheet or sync) |
| `tests/app/refill.test.ts` | Book is refused in mirror and books in a synced group | Not crossed (spreadsheet or sync) |
| `tests/app/report.test.ts` | the first answer makes the report and the attendance | Case 76, Case 84 |
| `tests/app/report.test.ts` | a count reaches the tally at once in a moved group | Case 279, Case 84, Case 97, Case 127 |
| `tests/app/report.test.ts` | the sheet count is saved beside the signatures | Case 279 |
| `tests/app/report.test.ts` | a count must be a whole number; the sheet count may be skipped | Case 280, Case 194 |
| `tests/app/report.test.ts` | "I got none" saves 0 | Case 279 |
| `tests/app/report.test.ts` | a finished report writes one history line | Case 78, Case 204 |
| `tests/app/report.test.ts` | Undo of a finished report removes the report and keeps the booking's counts | Case 205, Case 204 |
| `tests/app/report.test.ts` | Skip this on the place step moves on, and a resumed report does not ask it again | Case 282 |
| `tests/app/report.test.ts` | a finished report with nothing to bring back closes the stack | Case 76, Case 327 |
| `tests/app/report.test.ts` | a got-none report closes the stack | Case 327 |
| `tests/app/report.test.ts` | a volunteer answers only for their own bookings that hold a spot | Case 175, Case 84, Case 85 |
| `tests/app/report.test.ts` | a stack stays open while the volunteer holds sheets | Case 81 |
| `tests/app/report.test.ts` | holdsSheets ignores a cancelled booking even when its stack is still open | Case 327 |
| `tests/app/report.test.ts` | reaching the end marks the after-record done | Case 82, Case 204 |
| `tests/app/report.test.ts` | the report locks once custody moved | Case 83 |
| `tests/app/report.test.ts` | a runner's stock coming back is not a receipt that locks their own report (C3, PF11) | Case 288 |
| `tests/app/report.test.ts` | a volunteer cannot report before the shift ends; an organizer may | Case 74, Case 85 |
| `tests/app/report.test.ts` | changing Yes, 30 to No clears the counts the report put on the booking | Case 281 |
| `tests/app/report.test.ts` | a No leaves counts the report did not set | Case 281 |
| `tests/app/report.test.ts` | an entered report refused part way saves nothing | Case 85 |
| `tests/app/report.test.ts` | mirror refuses every step | Not crossed (spreadsheet or sync) |
| `tests/app/report.test.ts` | no volunteer step writes a handoff, a Retriever or In field hands | Case 88, Case 424 |
| `tests/app/report.test.ts` | reportDue offers ended shifts for 14 days, oldest first | Case 278, Case 83 |
| `tests/app/report.test.ts` | reportDue and Send with no end time wait 3 hours after start on the same day | Case 74, Case 278, Case 322 |
| `tests/app/report.test.ts` | starts from the address on file in the app's format, with no stray comma for a blank part | Case 85, Case 191, Case 440, Case 441, Case 469 |
| `tests/app/report.test.ts` | reportDue offers no shift dated before 11 December 2026, once that day has come | Case 278 |
| `tests/app/report.test.ts` | synced: the count is queued for Signatures reported and kept on the report | Not crossed (spreadsheet or sync) |
| `tests/app/report.test.ts` | synced: after a read the Petition figures still count Casey's 34 | Not crossed (spreadsheet or sync) |
| `tests/app/report.test.ts` | synced: Dennis's typed count wins and Signatures reported is skipped too | Not crossed (spreadsheet or sync) |
| `tests/app/report.test.ts` | synced: a count with no row ID to write skips Signatures reported too | Not crossed (spreadsheet or sync) |
| `tests/app/report.test.ts` | synced: no Status is written for a no-show, and the stack closes | Not crossed (spreadsheet or sync) |
| `tests/app/report.test.ts` | a pickup way back needs an address | Case 79, Case 191, Case 440, Case 441 |
| `tests/app/report.test.ts` | a member chosen from the list is a collector at once; a typed name is not | Case 284, Case 87, Case 184 |
| `tests/app/report.test.ts` | keep for a later shift needs a later booking | Case 285 |
| `tests/app/report.test.ts` | moved: a pickup way back makes one open pickup run | Case 79 |
| `tests/app/report.test.ts` | changing the way back from pickup leaves no live open run | Case 80 |
| `tests/app/report.test.ts` | the last step of a report finishes it, whichever step that is | Case 280, Case 81, Case 204 |
| `tests/app/report.test.ts` | got none and giving the blank sheets back makes a blank return | Case 81, Case 243 |
| `tests/app/report.test.ts` | says none while the record shows 40 out raises the mismatch | Case 81 |
| `tests/app/report.test.ts` | the blank sheets question is for a report with no signatures | Case 81 |
| `tests/app/report.test.ts` | the way back is refused before the first answer, for another volunteer and once custody moved | Case 280, Case 83, Case 175 |
| `tests/app/report.test.ts` | synced: a drop spot with a keeper writes the collector cells with no press | Case 283 |
| `tests/app/report.test.ts` | synced: a drop spot is one of the group's | Case 283, Case 111 |
| `tests/app/report.test.ts` | synced: Name who picks up moves the person to stop 6 and writes Who picks up, Pick up at and Due back | Case 294, Case 88 |
| `tests/app/report.test.ts` | synced: Add the time sets the way back's time with no Due back | Case 294, Case 204 |
| `tests/app/report.test.ts` | naming the collector sets it on every plan of the stack | Case 294, Case 461 |
| `tests/app/report.test.ts` | synced: no press writes Delivered on, Picked up on or Keeper received on | Not crossed (spreadsheet or sync) |
| `tests/app/report.test.ts` | synced: Dennis's different count is a count-differs item | Not crossed (spreadsheet or sync) |
| `tests/app/report.test.ts` | synced: a count with no row ID is the words to type in With circulator | Not crossed (spreadsheet or sync) |
| `tests/app/report.test.ts` | moved: Choose who picks up fills the open pickup run | Case 294, Case 88 |
| `tests/app/report.test.ts` | moved: a saved collector is a planned return, so the person moves from stop 5 to 6 (S10) | Case 294, Case 390, Case 206 |
| `tests/app/report.test.ts` | Blake's case: Thursday's pickup, dated after Saturday, is Thursday's planned return | Case 79, Case 331, Case 206 |
| `tests/app/report.test.ts` | the plan form with no open pickup names the shift whose report asked for one | Case 79, Case 331 |
| `tests/app/report.test.ts` | a pickup after a drop-off names that drop-off | Case 79, Case 331 |
| `tests/app/report.test.ts` | No, I couldn't go saves only went, and finishes the report | Case 76, Case 281 |
| `tests/app/report.test.ts` | a full answer saves one shift_report, the count on the booking, and the way back | Case 279, Case 79, Case 84 |
| `tests/app/report.test.ts` | the place answers map to go back: good is yes, a different time is yes with the time in the note, not worth it is no | Case 78 |
| `tests/app/report.test.ts` | I petitioned somewhere else: a Places name saves went_instead_to, a typed place goes in the note (B17) | Case 77 |
| `tests/app/report.test.ts` | the dropped "at a different time" answer is refused, and a typed place is ignored for a plain Yes | Case 75, Case 77, Case 446 |
| `tests/app/report.test.ts` | I'll bring them to you is today's handover way back, with nobody named | Case 284 |
| `tests/app/report.test.ts` | pick them up with no address on People still saves: the organizer messages to set where | Case 79, Case 87 |
| `tests/app/report.test.ts` | no signatures: no way back is saved | Case 279, Case 81 |
| `tests/app/report.test.ts` | No, I need more asks for more sheets in the same Send: the ask, its run, and every coming booking on the way | Case 287, Case 72 |
| `tests/app/report.test.ts` | Yes, I have enough asks for nothing | Case 287 |
| `tests/app/report.test.ts` | one Send is one batch: one Undo takes back the report and the ask together | Case 461, Case 205, Case 287 |
| `tests/app/report.test.ts` | Send pressed twice saves once: the second changes nothing and still lands on thanks | Case 455 |
| `tests/app/report.test.ts` | a report saved part way by the old steps is finished by Send | Case 280 |
| `tests/app/report.test.ts` | refused: before the shift ends, on another person, a bad count, after custody moved, in mirror; nothing is written | Case 74, Case 279, Case 83, Case 175, Case 194, Case 470 |
| `tests/app/report.test.ts` | the petition off: the count and the sheets answers are not saved | Case 279 |
| `tests/app/report.test.ts` | synced: Send queues the count for Signatures reported and Status Went, on one write | Not crossed (spreadsheet or sync) |
| `tests/app/report.test.ts` | synced: the organizer's after-shift record queues Status Went or No-show on each row | Not crossed (spreadsheet or sync) |
| `tests/app/report.test.ts` | synced: a row reading Cancelled is left as typed by hand | Not crossed (spreadsheet or sync) |
| `tests/app/report.test.ts` | I'll bring them to you reads as bringing them to an organizer, waiting to hear when | Case 284, Case 87 |
| `tests/app/report.test.ts` | the pickup run Send makes is in its batch, so Undo takes it back | Case 461, Case 205 |
| `tests/app/report.test.ts` | No, or no signatures, calls off a pickup an old part-way report opened; Undo puts it back | Case 80, Case 204 |
| `tests/app/report.test.ts` | synced: No, I need more opens a stack, queues its Sheet log write, all in one batch | Case 287, Case 461 |
| `tests/app/report.test.ts` | one line per Send, in the mockup words, the ask and the pickup folded into it | Case 388 |
| `tests/app/report.test.ts` | bring, a different time, and No read as the mockup has them | Case 388 |
| `tests/app/report.test.ts` | <name> hasn't said how <day> went: from the next evening, once, and gone when the report is sent | Case 86 |
| `tests/app/reportStack.test.ts` | one open stack: the count queues that stack's ID into the booking's Stack ID with the count, and the app keeps the link | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | the linked report's way back rewrites the stack's Sheet log row | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | Home counts the signatures once after the organizer counts the stack | Case 94, Case 97 |
| `tests/app/reportStack.test.ts` | two open stacks with a Sheet log row: nothing is linked | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | a second stack with no Sheet log row, or a closed or unlinked one, does not count | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | no open stack: nothing is linked | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | the open stack closed: nothing is linked | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | "No, I couldn't go" links nothing | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | a count of none links nothing | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | a Stack ID typed in the workbook and read is never written over | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | a Stack ID typed after the read: the write is held, not written over | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | a booking that already has a stack behaves as today | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | a moved group writes nothing and links nothing | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | a mirror group writes nothing and links nothing | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | the report-linked booking's Stack ID follows the stack to its new row | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | a report-linked booking alone keeps the stack wanted | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | a Stack ID typed over the app's is never written over | Not crossed (spreadsheet or sync) |
| `tests/app/reportStack.test.ts` | the next read gives the ID, then queues the count and the Stack ID once | Not crossed (spreadsheet or sync) |
| `tests/app/runner.test.ts` | runner stock is its own ledger and never a holder | Case 123 |
| `tests/app/runner.test.ts` | a runner's delivery puts the sheets in the volunteer's hands and takes them off the stock | Case 123, Case 255 |
| `tests/app/runner.test.ts` | a runner's stock is no one's Sheet log row | Case 163, Case 123 |
| `tests/app/runner.test.ts` | a runner's own shift takes sheets from stock | Case 332, Case 204 |
| `tests/app/runner.test.ts` | the open list shows the street and part of town, never a name or a house number | Case 66 |
| `tests/app/runner.test.ts` | a past-day delivery stays on offer once it lost its runner, and not otherwise | Case 66 |
| `tests/app/runner.test.ts` | a unit with no comma is cut, and the part of town comes from the run's own address (M3) | Case 66, Case 192 |
| `tests/app/runner.test.ts` | a taken, done or called-off run is not on the list, nor the runner's own | Case 66 |
| `tests/app/runner.test.ts` | I'll take it sets the runner once; a second taker is told someone took it first | Case 264, Case 204 |
| `tests/app/runner.test.ts` | a person not marked Can deliver and pick up cannot take a run | Case 264 |
| `tests/app/runner.test.ts` | Got it, I'll go sets runner_knows | Case 254 |
| `tests/app/runner.test.ts` | What you're carrying shows blank and signed sheets, the signed with the keeper line | Case 254, Case 88, Case 123 |
| `tests/app/runner.test.ts` | each run shows the stock before it and asks for more from the keeper | Case 251, Case 252 |
| `tests/app/runner.test.ts` | a stock never logged is not counted: no number, never a negative one | Case 333, Case 252 |
| `tests/app/runner.test.ts` | Done from a runner's link is refused for a run given to someone else | Case 255, Case 175 |
| `tests/app/runner.test.ts` | I got them logs the handoff and closes the run | Case 61, Case 455 |
| `tests/app/runner.test.ts` | the runner's Done after They haven't come keeps both on Updates until the organizer settles it (G14) | Case 62, Case 204 |
| `tests/app/runner.test.ts` | I got them after They haven't come settles it: no dispute | Case 62 |
| `tests/app/runner.test.ts` | I got them is Rowan's alone | Case 61, Case 175 |
| `tests/app/runner.test.ts` | They haven't come moves no sheets and is red on Updates at once | Case 62, Case 250 |
| `tests/app/runner.test.ts` | with no press, run-not-come comes the day after the run's date and petition-late does not | Case 60 |
| `tests/app/runner.test.ts` | choosing a new giver closes the flagged run as replaced | Case 62, Case 57 |
| `tests/app/runner.test.ts` | choosing a drop spot as the giver closes the flagged run as replaced too | Case 62, Case 57 |
| `tests/app/runner.test.ts` | an organizer's cancelRun flags the run and deletes nothing; Undo puts it back | Case 63, Case 204 |
| `tests/app/runner.test.ts` | They came after all clears the flag | Case 62 |
| `tests/app/runner.test.ts` | I can't do it puts an asked run back in the open list | Case 58, Case 66 |
| `tests/app/runner.test.ts` | a cancelled shift flags its run; the runner keeps the sheets for another run | Case 63, Case 336 |
| `tests/app/runner.test.ts` | Keep them for another run settles the cancelled run: still flagged, never deleted, with Undo (S11) | Case 64, Case 336, Case 204 |
| `tests/app/runner.test.ts` | a cancel whose drop-off has no run yet says a drop-off is still waiting | Case 262 |
| `tests/app/runner.test.ts` | Done on a pickup is prefilled with the volunteer's sheet count and stores the runner's | Case 96 |
| `tests/app/runner.test.ts` | a different sheet count raises sheet-counts-differ and totals use the lower | Case 302 |
| `tests/app/runner.test.ts` | the same count on both sides raises nothing | Case 302 |
| `tests/app/runner.test.ts` | choosing a count clears the item and drives sheets back; Undo restores | Case 302, Case 204 |
| `tests/app/runner.test.ts` | A different number saves that count from other | Case 302 |
| `tests/app/runner.test.ts` | choosing after the keeper's receipt changes the sheets back; Undo restores | Case 302, Case 204 |
| `tests/app/runner.test.ts` | a later choice moves that booking's own receipt, never a later unrelated one (red team 6) | Case 302 |
| `tests/app/runner.test.ts` | with no tracked receipt, the choice falls back to the receipt on or after Done, else refuses with words (re-check 3) | Case 302 |
| `tests/app/runner.test.ts` | an organizer's Got them takes the lower count, and a later choice moves it | Case 302 |
| `tests/app/runner.test.ts` | a receipt for two bookings: the one with no two counts falls back to the sheets out (red team 3) | Case 302 |
| `tests/app/runner.test.ts` | the keeper's receipt for two bookings falls back the same way | Case 302 |
| `tests/app/runner.test.ts` | the signature count stays as the volunteer reported it | Case 302 |
| `tests/app/runner.test.ts` | a recommendation reaches Updates and asks nobody | Case 265 |
| `tests/app/runner.test.ts` | the recommendation leads its Updates group, so a busy group does not hide it behind Show n more | Case 265, Case 385 |
| `tests/app/runner.test.ts` | Make Morgan the runner fills the run and closes the suggestion | Case 265, Case 461 |
| `tests/app/runner.test.ts` | Make Morgan the runner and Not now cannot both win; one is refused (I3) | Case 265, Case 455 |
| `tests/app/runner.test.ts` | Make Morgan the runner is refused once Morgan no longer runs sheets; nobody recommends themselves | Case 265 |
| `tests/app/runner.test.ts` | a write-in is not a person until the organizer adds them | Case 265 |
| `tests/app/runner.test.ts` | Not now closes a recommendation and changes nothing else | Case 265 |
| `tests/app/runner.test.ts` | a pickup never touches the plan's giver: taking it, or saying I can't do it | Case 58, Case 66, Case 331 |
| `tests/app/runner.test.ts` | I can't do it keeps an earlier moved or not_come flag; taking the run clears only dropped | Case 58, Case 62, Case 65, Case 66 |
| `tests/app/runner.test.ts` | Got them first: Alex's pickup is called off on Alex's link, and Done records nothing | Case 297, Case 298, Case 90, Case 336 |
| `tests/app/runner.test.ts` | Done on a pickup whose sheets are already in records no second receipt and leaves nothing carried | Case 298, Case 336 |
| `tests/app/runner.test.ts` | Done first, then Got them: one receipt, nothing carried | Case 88, Case 89 |
| `tests/app/runner.test.ts` | a group that is not moved cannot finish a run | Not crossed (spreadsheet or sync) |
| `tests/app/runner.test.ts` | the Petition Keeper by name when there is one, else your organizer | Case 111, Case 336 |
| `tests/app/runner.test.ts` | an organizer's cancel says who took it off; only a receipt says the campaign has the sheets | Case 336, Case 297 |
| `tests/app/runner.test.ts` | taking or filling a given-back not_come run clears not_come: a new delivery, and Rowan reads right | Case 62, Case 264 |
| `tests/app/runner.test.ts` | a receipt call-off keeps its line after Finley books a new shift | Case 297, Case 336 |
| `tests/app/runner.test.ts` | a run given back, past its day, with its drop-off waiting, shows only run-dropped | Case 58, Case 385 |
| `tests/app/runner.test.ts` | with the pool off no run shows to the runners, and none can be taken | Case 66, Case 264 |
| `tests/app/runner.test.ts` | with the pool on only the runs asked of the runners show, and only those can be taken | Case 66, Case 264 |
| `tests/app/runner.test.ts` | a run an organizer gives records who gave it, and is no longer asked | Case 58, Case 66 |
| `tests/app/runner.test.ts` | When and where saves the text, who and when; the runner or an organizer, nobody else | Case 253, Case 175, Case 204 |
| `tests/app/runner.test.ts` | Undo works on a run once When and where is set: a second When and where, and I can't do it (final review I1) | Case 204, Case 253, Case 58 |
| `tests/app/runner.test.ts` | setCarrying makes the ledger total equal the typed counts, one handoff each way | Case 254, Case 123, Case 461 |
| `tests/app/runner.test.ts` | a stock never logged counts from zero, so the typed count stands | Case 333, Case 254 |
| `tests/app/runner.test.ts` | I can't do it names the organizer who gave the run, and hands it back | Case 58 |
| `tests/app/runner.test.ts` | an organizer is matched to People by email: their name, and their runs on their own link | Case 249, Case 58 |
| `tests/app/runners.test.ts` | lists every runner who is not archived, with initials and part of town | Case 412 |
| `tests/app/runners.test.ts` | a signed hand-in past the keeper date is red and asks the runner to hand them in | Case 412 |
| `tests/app/runners.test.ts` | a runner's own correction on Sheet runs shows on the tab (spec 7, signedTotal) | Case 412, Case 254 |
| `tests/app/runners.test.ts` | a late run is red and names the volunteer; this week counts open and done | Case 412 |
| `tests/app/runners.test.ts` | a drop the volunteer says never came asks the runner about it, after anything late | Case 412, Case 62 |
| `tests/app/runners.test.ts` | an idle runner out of blank sheets gets Plan a run; one with sheets, or a run done this week, gets no key | Case 412 |
| `tests/app/runners.test.ts` | a runner who is also the volunteer reads their own | Case 412 |
| `tests/app/runners.test.ts` | late rows sort first, then the never-came, then by name | Case 412 |
| `tests/app/runners.test.ts` | a cancelled run is not counted | Case 412, Case 336 |
| `tests/app/schedule.test.ts` | a person with a logged contact no longer reads New | Case 101 |
| `tests/app/schedule.test.ts` | a group in New York keeps New until its shift day is over there | Case 101, Case 187 |
| `tests/app/schedule.test.ts` | a caller in another zone gets that zone's today, not New York's | Case 101, Case 187 |
| `tests/app/schedule.test.ts` | Thursday has its two shifts, with people in state order and open spots counted | Case 377, Case 381 |
| `tests/app/schedule.test.ts` | a moved or cancelled person holds no spot and is listed as gone | Case 150, Case 116 |
| `tests/app/schedule.test.ts` | a private event is hidden unless the person may see it | Case 109, Case 423 |
| `tests/app/schedule.test.ts` | another group sees none of these shifts | Case 174 |
| `tests/app/schedule.test.ts` | the day and the range say the state in words | Case 150, Case 380 |
| `tests/app/schedule.test.ts` | the day shows the sheet tag after the status word | Case 381 |
| `tests/app/schedule.test.ts` | a shift within 3 days with no answer reads Shift soon, no sheets | Case 381, Case 395 |
| `tests/app/schedule.test.ts` | no tag shows with the petition off | Case 381, Case 186 |
| `tests/app/schedule.test.ts` | a drop-off reads Sheets assigned once a runner is named, as stop 3 does (B2) | Case 381 |
| `tests/app/schedule.test.ts` | a viewer is shown no sheet tag | Case 421 |
| `tests/app/sendVolunteers.test.ts` | a read keeps whether Send volunteers is ticked, per place | Not crossed (spreadsheet or sync) |
| `tests/app/sendVolunteers.test.ts` | an unticked location's shifts are not offered to volunteers | Case 108 |
| `tests/app/sendVolunteers.test.ts` | an unticked location's open spots are not on the organizer's open spots board | Case 108, Case 158 |
| `tests/app/sendVolunteers.test.ts` | a shift already booked at an unticked place still shows to the person booked and to organizers | Case 108 |
| `tests/app/sendVolunteers.test.ts` | a place's spots come from its shifts, else 2, never from People wanted per shift | Case 112 |
| `tests/app/sendVolunteers.test.ts` | a spot at a ticked place has placePriority; others do not | Case 27 |
| `tests/app/sendVolunteers.test.ts` | a Priority data star alone is not a volunteer priority | Case 28 |
| `tests/app/sendVolunteers.test.ts` | a ticked place starred on Priority data is a priority twice on the staff side (C4) | Case 114 |
| `tests/app/sheetPlan.test.ts` | one answer saves a plan on each booking taken together, on one stack | Case 45, Case 120 |
| `tests/app/sheetPlan.test.ts` | a new booking for someone with an open stack joins it | Case 120 |
| `tests/app/sheetPlan.test.ts` | a closed stack is not joined | Case 330 |
| `tests/app/sheetPlan.test.ts` | a second answer replaces the first, with Undo | Case 46, Case 241, Case 461 |
| `tests/app/sheetPlan.test.ts` | a drop-off needs an address | Case 45 |
| `tests/app/sheetPlan.test.ts` | printing your own is refused unless the group allows it | Case 34 |
| `tests/app/sheetPlan.test.ts` | a booking that holds no spot, or is another group's, is refused | Case 174 |
| `tests/app/sheetPlan.test.ts` | the return default is filled in from how the sheets come | Case 47 |
| `tests/app/sheetPlan.test.ts` | the day wanted defaults to the shift day | Case 45 |
| `tests/app/sheetPlan.test.ts` | moved: a drop-off joins the waiting list once and makes one open delivery run | Case 241 |
| `tests/app/sheetPlan.test.ts` | moved: a re-answer updates the waiting-list request and the open run | Case 241 |
| `tests/app/sheetPlan.test.ts` | moved: a drop-off that becomes "have" takes the open run and the request off, with Undo | Case 242, Case 461 |
| `tests/app/sheetPlan.test.ts` | moved: another booking answered "have" keeps the drop-off for the first | Case 242 |
| `tests/app/sheetPlan.test.ts` | moved: a run with a runner and a request from the workbook are left alone | Case 241 |
| `tests/app/sheetPlan.test.ts` | a re-answer on the same bookings sets the stack's count; another booking joining keeps it | Case 120, Case 461 |
| `tests/app/sheetPlan.test.ts` | an identical re-save saves, and its Undo leaves the answer | Case 204 |
| `tests/app/sheetPlan.test.ts` | moved: a pickup on one booking keeps the drop-off address another booking still needs (ledger Task 5) | Case 46, Case 241 |
| `tests/app/sheetPlan.test.ts` | moved: a cancelled booking's old drop-off does not hold the request against a new pickup | Case 46 |
| `tests/app/sheetPlan.test.ts` | moved: a pickup joins the waiting list as "Volunteer picks up", with no run | Case 46 |
| `tests/app/sheetPlan.test.ts` | moved: an undelivered request from before the move is reused | Not crossed (spreadsheet or sync) |
| `tests/app/sheetPlan.test.ts` | a matched person's drop-off with the address to come saves with no address | Case 240 |
| `tests/app/sheetPlan.test.ts` | Undo of an answer on two bookings removes both plans and the new stack | Case 461 |
| `tests/app/sheetPlan.test.ts` | no handoff is written by a plan | Case 243 |
| `tests/app/sheetPlan.test.ts` | a pickup needs an address, from the answer or People | Case 49, Case 191 |
| `tests/app/sheetPlan.test.ts` | addressLater keeps a pickup with no address, never the one on People | Case 49 |
| `tests/app/sheetPlan.test.ts` | one Undo reverses the way back on every booking | Case 461, Case 49 |
| `tests/app/sheetPlan.test.ts` | mirror refuses | Not crossed (spreadsheet or sync) |
| `tests/app/sheetPlan.test.ts` | synced: the answer alone writes the request to the Sheet log, with no Who delivers (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/app/sheetPlan.test.ts` | a plan, a report, and an open ask follow their booking; a closed ask stays put | Not crossed (spreadsheet or sync) |
| `tests/app/sheetPlan.test.ts` | every key to stop 3 names a giver | Case 245 |
| `tests/app/sheetPlan.test.ts` | moved: a runner is named through a planned run, not here | Case 245, Case 54 |
| `tests/app/sheetPlan.test.ts` | a sheets answer over the shared ceiling is refused (re-check 4) | Case 470 |
| `tests/app/sheetPlan.test.ts` | confirming their own sheets needs a count of 1 or more | Case 244 |
| `tests/app/sheetPlan.test.ts` | mirror refuses | Not crossed (spreadsheet or sync) |
| `tests/app/sheetPlan.test.ts` | synced: naming a drop spot starts the stack on the Sheet log | Not crossed (spreadsheet or sync) |
| `tests/app/sheetPlan.test.ts` | synced: a runner's person key is a giver with no run | Not crossed (spreadsheet or sync) |
| `tests/app/sheetPlan.test.ts` | synced: Sheets are ready for Jules writes Volunteer picks up and the place | Not crossed (spreadsheet or sync) |
| `tests/app/sheetPlan.test.ts` | synced: Yes, Quinn prints their own sets the giver own and writes nothing | Case 34 |
| `tests/app/sheetPlan.test.ts` | moved: Yes, Avery has 20 writes one Blank sheets delivered handoff, with Undo | Case 244, Case 204 |
| `tests/app/sheetPlan.test.ts` | synced: once the stack is linked, Undo of the giver and then of the answer both go through | Not crossed (spreadsheet or sync) |
| `tests/app/sheetPlan.test.ts` | Undo of naming the giver clears it | Case 245, Case 461 |
| `tests/app/sheetPlan.test.ts` | two drop spots with one name, in any case, are refused by name | Case 111 |
| `tests/app/templates.test.ts` | with no rows, You're booked is the app's own words | Case 140 |
| `tests/app/templates.test.ts` | You're booked on Messages uses the group's changed template | Case 140, Case 364 |
| `tests/app/templates.test.ts` | a red row is never used | Case 362 |
| `tests/app/templates.test.ts` | another group's rows are not read | Case 174 |
| `tests/app/today.test.ts` | one tile per job in pipeline order, each a link; zero is quiet | Case 151, Case 383 |
| `tests/app/today.test.ts` | unfilled priority spots (★ and ◆) are counted, without a to-check-in tile | Case 151, Case 114, Case 158 |
| `tests/app/today.test.ts` | with the petition on, the sheet tiles join, after the schedule ones | Case 151, Case 21 |
| `tests/app/today.test.ts` | with the petition off there is no line | Case 384, Case 186 |
| `tests/app/today.test.ts` | with Home's counts, the line is Home's total against Home's goal, as the Petition page reads it (5.1) | Case 384, Case 127, Case 337 |
| `tests/app/today.test.ts` | with no Home counts, the line is the handoff count, the same as the Petition page | Case 384, Case 127 |
| `tests/app/today.test.ts` | Home's total wins whenever Home has a count (5.1) | Case 127 |
| `tests/app/today.test.ts` | with no Home counts, the handoffs, and a goal of no signatures is no goal | Case 127 |
| `tests/app/updates.test.ts` | a first visit looks back two days | Case 152 |
| `tests/app/updates.test.ts` | a visit 10 minutes later keeps the same start | Case 152 |
| `tests/app/updates.test.ts` | a visit 2 hours later starts at the first visit | Case 152 |
| `tests/app/updates.test.ts` | a member who is not stored still gets the two-day window | Case 152 |
| `tests/app/updates.test.ts` | a change after the start appears; one before does not | Case 385 |
| `tests/app/updates.test.ts` | a sign-up on or after the start date is a signup line that links to the person | Case 385, Case 1, Case 437 |
| `tests/app/updates.test.ts` | every needs-you item comes back, not only the first | Case 385 |
| `tests/app/updates.test.ts` | the Sheet log items are a kind of their own, and only a synced group has them | Not crossed (spreadsheet or sync) |
| `tests/app/updates.test.ts` | lines group by date in the group zone, newest day first | Case 385, Case 187 |
| `tests/app/updates.test.ts` | a set-aside item comes back with Bring back | Case 153 |
| `tests/app/updates.test.ts` | it comes back on its own once the snooze ends | Case 153 |
| `tests/app/updates.test.ts` | Leave it open is not listed as set aside | Case 153, Case 389 |
| `tests/app/updates.test.ts` | a spot left open until a shift at 00:00 is not listed as set aside | Case 153, Case 389 |
| `tests/app/updates.test.ts` | Set aside for today on an opened spot is listed as set aside | Case 153 |
| `tests/app/updates.test.ts` | bringing back touches only its own group | Case 174, Case 153 |
| `tests/app/updates.test.ts` | items set aside one by one all come back with the folded row | Case 153 |
| `tests/app/updates.test.ts` | the same through Set aside for today, and a single item brings back only itself | Case 153 |
| `tests/app/updates.test.ts` | a posted % or _ clears nothing but its own prefix | Case 153 |
| `tests/app/updates.test.ts` | many requests with no delivery are one row with four names | Case 387, Case 153 |
| `tests/app/updates.test.ts` | a suggested place is a feed line, not an item | Case 82, Case 385 |
| `tests/app/updates.test.ts` | since the last visit: the existing line gains the way back and a link, and keeps Undo and who answered | Case 388, Case 204 |
| `tests/app/updates.test.ts` | a report finished before the last visit makes no line | Case 388 |
| `tests/app/updates.test.ts` | an unfinished report adds nothing to a line | Case 388 |
| `tests/app/updates.test.ts` | a did-not-go report reads as before, with the link and no way back | Case 388 |
| `tests/app/updates.test.ts` | the way back is in the person page words, the handover named as the person page names it | Case 388 |
| `tests/app/updates.test.ts` | an undone report, gone from the record, keeps its plain line | Case 388, Case 204 |
| `tests/app/updates.test.ts` | a suggested place stays its own line | Case 388 |
| `tests/app/usualDays.test.ts` | the dropdown tokens are exactly the change list's | Case 103 |
| `tests/app/usualDays.test.ts` | a cell is the picked tokens in dropdown order, comma and space separated; unknown words drop | Case 103 |
| `tests/app/usualDays.test.ts` | reading a cell back: chip words, and old typed days by their first three letters | Case 103, Case 193, Case 443 |
| `tests/app/usualDays.test.ts` | a start fits the slots picked; text with no slot falls back to the old rule | Case 443 |
| `tests/app/usualDays.test.ts` | a save sets the person and queues People "Usual days" = "Mon, Sat" on the row's ID, expecting the value last read | Not crossed (spreadsheet or sync) |
| `tests/app/usualDays.test.ts` | saving the same chips again changes nothing and queues nothing | Case 311 |
| `tests/app/usualDays.test.ts` | the drain writes both cells, and the next read reads them back | Not crossed (spreadsheet or sync) |
| `tests/app/usualDays.test.ts` | a read before the drain keeps the volunteer's choice | Not crossed (spreadsheet or sync) |
| `tests/app/usualDays.test.ts` | never over a value someone typed in the workbook after the read: the write is held | Not crossed (spreadsheet or sync) |
| `tests/app/usualDays.test.ts` | a moved group saves the chips and writes nothing | Case 103 |
| `tests/app/usualDays.test.ts` | saving writes Morning, Afternoon and Evening in dropdown order | Case 103, Case 311 |
| `tests/app/wantsBuddy.test.ts` | Wants Buddy and No Buddy Wanted read, case and spaces ignored; blank as not asked; the old Wants a buddy is not read | Not crossed (spreadsheet or sync) |
| `tests/app/wantsBuddy.test.ts` | since the changeover cleanup (D9-36), an old Yes, No, "Wants one" or a name is an unknown Buddy word: listed, read as not asked, and the shift still placed | Not crossed (spreadsheet or sync) |
| `tests/app/wantsBuddy.test.ts` | a Shifts tab without Buddy reads as before, with no problem | Not crossed (spreadsheet or sync) |
| `tests/app/wantsBuddy.test.ts` | Yes is saved on the booking and written to its own Shifts row, as its own write | Case 36 |
| `tests/app/wantsBuddy.test.ts` | No writes No Buddy Wanted; no answer writes nothing over a blank cell (Dom, 2026-12-09) | Case 36, Case 227 |
| `tests/app/wantsBuddy.test.ts` | without the column the booking still books, nothing is written for it, and a read keeps the answer | Not crossed (spreadsheet or sync) |
| `tests/app/wantsBuddy.test.ts` | a workbook with only the old Wants a buddy gets no buddy cell written | Not crossed (spreadsheet or sync) |
| `tests/app/wantsBuddy.test.ts` | a formula in the cell holds only that write: the booking lands | Not crossed (spreadsheet or sync) |
| `tests/app/wantsBuddy.test.ts` | a word typed in the workbook is read in, and organizers see it on the shift | Case 312 |
| `tests/app/wantsBuddy.test.ts` | Put me back carries the answer to the new row | Case 271, Case 104 |
| `tests/app/wantsBuddy.test.ts` | a typed buddy name, matched or not, writes Yes and never the name; the name stays in the app | Not crossed (spreadsheet or sync) |
| `tests/app/wantsBuddy.test.ts` | a name already in Buddy is left alone, reads as not asked and is listed as an unknown Buddy word | Not crossed (spreadsheet or sync) |
| `tests/app/wantsBuddy.test.ts` | since the changeover cleanup (D9-36), an old word in Buddy (Yes, "Wants one", No) is no longer the app's: a new answer leaves it alone | Not crossed (spreadsheet or sync) |
| `tests/app/wantsBuddy.test.ts` | a Yes already in Buddy is never written over, and an answer of No clears only a Yes the app wrote | Not crossed (spreadsheet or sync) |
| `tests/app/wantsBuddy.test.ts` | booking writes People Buddy (not Shifts Buddy) and persists across shifts and reads | Case 104, Case 36, Case 312 |
| `tests/app/wantsBuddy.test.ts` | works with Shifts Buddy deleted, reads organizer edits on People, and flags unknown words | Not crossed (spreadsheet or sync) |
| `tests/app/week.test.ts` | days and times in words, and the three counts | Case 160 |
| `tests/app/week.test.ts` | days that share a time are named together | Case 160 |
| `tests/app/week.test.ts` | asked who is free this week, with no answer since | Case 411 |
| `tests/app/week.test.ts` | someone who answered is not in the list | Case 411 |
| `tests/app/week.test.ts` | a free person shows the area alone, with no "Will go to" | Case 160 |
| `tests/app/week.test.ts` | nobody asked at all: nobody is waiting on an answer | Case 411 |
| `tests/app/week.test.ts` | asked, and everyone answered: says so | Case 411 |
| `tests/app/week.test.ts` | shows the days, the counts, dates in words and who has not answered | Case 160, Case 411, Case 432 |
| `tests/app/week.test.ts` | ranks ★ spots before ◆ Places and ignores the weekly Priorities tab | Case 114, Case 115, Case 160 |
| `tests/app/week.test.ts` | the week page shows the row with places in it, not the blank one | Case 115 |
| `tests/appsScript/addressCheck.test.ts` | the Home address column is found by header, and blank addresses are skipped | Not crossed (spreadsheet or sync) |
| `tests/appsScript/addressCheck.test.ts` | an address is normalized before it is hashed | Not crossed (plumbing) |
| `tests/appsScript/addressCheck.test.ts` | digest bytes become lowercase hex | Not crossed (plumbing) |
| `tests/appsScript/addressCheck.test.ts` | the verdict: DC is ok, outside DC and nothing found are flagged, no answer waits | Case 52 |
| `tests/appsScript/addressCheck.test.ts` | a match only to the city, a street, or a guessed spot is not found (backlog row 18) | Case 52 |
| `tests/appsScript/addressCheck.test.ts` | an ok cached before the street-level rule is checked again; none and outside stay cached | Not crossed (spreadsheet or sync) |
| `tests/appsScript/addressCheck.test.ts` | a cached address is not geocoded again, and its verdict is flagged from the cache | Not crossed (spreadsheet or sync) |
| `tests/appsScript/addressCheck.test.ts` | the cap is respected: the rest wait, and one address on two rows is geocoded once | Not crossed (spreadsheet or sync) |
| `tests/appsScript/addressCheck.test.ts` | step two: new verdicts are flagged and cached with the date; no answer waits; gone addresses are stale | Not crossed (spreadsheet or sync) |
| `tests/appsScript/addressCheck.test.ts` | the flagged rows carry only a row number and the sentence | Not crossed (spreadsheet or sync) |
| `tests/appsScript/addressCheck.test.ts` | switched on, it geocodes each address once, held to DC, flags by row on a new hidden tab, and caches by hash | Case 52 |
| `tests/appsScript/addressCheck.test.ts` | nothing in the address check writes to People | Case 52 |
| `tests/appsScript/addressCheck.test.ts` | it logs counts only, never an address or a name | Case 184 |
| `tests/appsScript/addressCheck.test.ts` | switched off (no addressCheckOn yes), it does nothing at all | Case 52 |
| `tests/appsScript/addressCheck.test.ts` | the cap holds: the rest wait and are not flagged until checked | Not crossed (spreadsheet or sync) |
| `tests/appsScript/addressCheck.test.ts` | an old list is cleared, and cache keys for addresses gone from People are dropped | Not crossed (spreadsheet or sync) |
| `tests/appsScript/addressCheck.test.ts` | a geocoder failure is caught, logged by its kind only, and caches nothing | Case 52, Case 184 |
| `tests/appsScript/addressCheck.test.ts` | a failed email run does not stop the address check, and an address check failure does not fail the run | Not crossed (plumbing) |
| `tests/appsScript/addressCheck.test.ts` | People with no Home address column: skipped, said in the log | Not crossed (spreadsheet or sync) |
| `tests/appsScript/addressCheck.test.ts` | emailsAddressWrite_ flushes after rewriting the Address check tab | Not crossed (plumbing) |
| `tests/appsScript/addressCheck.test.ts` | onEditEmails does not invoke Maps.newGeocoder even when addressCheckOn is yes | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | words match the app: dateWords, shortDateWords, and weekdayWords match the app | Case 356, Case 432 |
| `tests/appsScript/emails.test.ts` | words match the app: ordinal month and day matches the app (1st, 2nd, 3rd, 4th, 10th-13th, 21st-23rd, 31st) | Case 356, Case 432 |
| `tests/appsScript/emails.test.ts` | words match the app: timeWords matches the app (ranges, start-only, midnight) | Case 434 |
| `tests/appsScript/emails.test.ts` | emailsClock parses 12-hour, 24-hour, noon, and bare daytime numbers and rejects invalid times | Case 188 |
| `tests/appsScript/emails.test.ts` | emailsTimeRange parses 12-hour and compact ranges and start-only times and rejects non-times | Case 188 |
| `tests/appsScript/emails.test.ts` | each email has its own mode row, booked-scheduled inherits booked mode, and a missing or unknown mode is Off | Case 130, Case 143, Case 345 |
| `tests/appsScript/emails.test.ts` | the reminder time is 5 pm when blank, read when typed, and flagged when not a time | Case 67, Case 366 |
| `tests/appsScript/emails.test.ts` | the report time is 9 am when blank, read when typed, and flagged when not a time | Case 353, Case 366 |
| `tests/appsScript/emails.test.ts` | checkTemplate matches the app across valid, unfit, unknown, stray-brace, and blank templates | Case 141, Case 362 |
| `tests/appsScript/emails.test.ts` | a missing row is a problem | Case 141 |
| `tests/appsScript/emails.test.ts` | rendering matches the app, [bracketed] lines left out, a line with no value dropped | Case 358, Case 359, Case 360 |
| `tests/appsScript/emails.test.ts` | a link fill-in with no value holds the email back, as the app does | Case 363 |
| `tests/appsScript/emails.test.ts` | held: a name plus Tentative or either confirmed value; plain Confirmed is not held (D9-36) | Case 116 |
| `tests/appsScript/emails.test.ts` | confirmed: held and one of the two confirmed values (D9-36) | Case 116 |
| `tests/appsScript/emails.test.ts` | a status cell is read trimmed, case ignored, inner spaces made one | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | You're booked: a confirmed spot whose shift has not started; Tentative gets none | Case 135 |
| `tests/appsScript/emails.test.ts` | the reminder: confirmed spots only (Tentative gets none, 2026-12-10), the day before, from the reminder time to midnight | Case 67 |
| `tests/appsScript/emails.test.ts` | How did it go?: when the shift ends (or start + 3h), then from report time on days 2 to 5, while not Went or No-show | Case 322, Case 353 |
| `tests/appsScript/emails.test.ts` | How did it go?: never for a shift dated before 11 December 2026, once that day has come (B16) | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | reminder-confirmed is gone from the kinds and the run; booked-scheduled runs with booked | Case 67, Case 135 |
| `tests/appsScript/emails.test.ts` | it allows the union of the two old fill-in lists, and yes or no link is not required | Case 141, Case 362 |
| `tests/appsScript/emails.test.ts` | {your link} and {yes or no link} both fill with the Web app link | Case 140 |
| `tests/appsScript/emails.test.ts` | each Shifts email has its chip | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | the Emails sent cell is read as chips; no column reads as null | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | an email whose chip is in the row's cell is not due; the others still are | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | a cleared chip makes the email due again while it is still in its window | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | the chip follows the row: another volunteer typed over chips is blocked until they are cleared | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | without an Emails sent column every Shifts email is held and a problem is listed, even when Off | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | the Script Properties record is gone | Not crossed (plumbing) |
| `tests/appsScript/emails.test.ts` | moves Tentative rows not yet started whose Stack ID names a Sheet log row with a scheduled date | Case 53 |
| `tests/appsScript/emails.test.ts` | is idempotent: a moved row does not move again | Case 53 |
| `tests/appsScript/emails.test.ts` | a Sheet log row with Sheets 0 never moves its shift, even with a date and a deliverer still filled | Case 53 |
| `tests/appsScript/emails.test.ts` | the old header Plan to deliver no longer reads (changeover over, D9-36) | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | mode Off sends nothing: every due email is marked "not sent, Off" | Case 130, Case 131 |
| `tests/appsScript/emails.test.ts` | the baseline marks everything due "not sent, baseline", whatever the modes, and emails nobody | Case 133 |
| `tests/appsScript/emails.test.ts` | in Draft, each due email is planned with its words; Tentative gets no reminder (2026-12-10) | Case 67, Case 130, Case 356, Case 359 |
| `tests/appsScript/emails.test.ts` | Confirmed, sheets scheduled sends booked-scheduled with sheets line, and Confirmation chip stops re-sending on Confirmed with sheets | Case 135, Case 138 |
| `tests/appsScript/emails.test.ts` | You're booked leaves out [bracketed] lines | Case 360 |
| `tests/appsScript/emails.test.ts` | a Tentative booking gets no You're booked | Case 135 |
| `tests/appsScript/emails.test.ts` | a confirmed booking that arrives inside the reminder window (>24h out) gets You're booked, and its reminder is only marked | Case 67, Case 135, Case 266 |
| `tests/appsScript/emails.test.ts` | a booking made less than 24 hours before the shift start gets no day-before reminder, recorded as booked late | Case 67 |
| `tests/appsScript/emails.test.ts` | the Confirmation note line keeps the time; other lines keep the date only | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | a missing link, a missing email, an unknown or doubled name hold the email back | Case 363 |
| `tests/appsScript/emails.test.ts` | a template the app would not use holds that email and is reported; the others go on | Case 184, Case 362 |
| `tests/appsScript/emails.test.ts` | the wrong account holds every email whose mode is on | Case 366 |
| `tests/appsScript/emails.test.ts` | a bad reminder time holds reminders and is reported | Case 366 |
| `tests/appsScript/emails.test.ts` | a bad report time holds How did it go? and is reported | Case 366 |
| `tests/appsScript/emails.test.ts` | the sheets line comes from the Sheet log row the Stack ID names, under the new headers, and clears once delivered | Case 138 |
| `tests/appsScript/emails.test.ts` | a Sheet log row with Sheets 0 gives no sheets line, though Who delivers is kept for telling the giver | Case 138 |
| `tests/appsScript/emails.test.ts` | A spot opened up, Your scheduling link, and Lost link are gone | Not crossed (plumbing) |
| `tests/appsScript/emails.test.ts` | a tab without lost-link rows reads without error | Not crossed (plumbing) |
| `tests/appsScript/emails.test.ts` | Draft drafts once, adds the Confirmation chip and note on Shifts, writes nothing to People, and logs no cell value | Case 130, Case 135, Case 184, Case 360 |
| `tests/appsScript/emails.test.ts` | the Shifts chip keeps other chips and the note keeps earlier lines; People Email Status keeps Welcome only (2026-12-10) | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | People needs no Email Status column: the shift emails never read or write it (2026-12-10) | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | a cleared chip sends again on the next run; a chip added by hand blocks | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | mode Off sends and drafts nothing, writes no People chip, and records the Shifts chip "not sent, Off" | Case 130, Case 131 |
| `tests/appsScript/emails.test.ts` | a missing link holds the email back: no email, no chip, and it goes once the link is there | Case 363 |
| `tests/appsScript/emails.test.ts` | without an Emails sent column nothing is sent or recorded, and it is reported | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | an Emails sent cell holding a formula holds the email | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | the wrong account emails nothing and reports once a day | Case 366 |
| `tests/appsScript/emails.test.ts` | from address: blank passes no options; valid alias passes {from}; invalid alias sends nothing and reports without leaking the address | Case 143, Case 184, Case 366 |
| `tests/appsScript/emails.test.ts` | a refused address is not recorded, goes on, and is reported by row | Case 184, Case 367 |
| `tests/appsScript/emails.test.ts` | a reminder is only marked "not sent, booked" when You\'re booked went in the same run (>24h out) | Case 266 |
| `tests/appsScript/emails.test.ts` | Main.js reads the Confirmation note time: a late booking is marked booked late; a date-only line still gets its reminder | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | the edit trigger acts on Shifts and the Sheet log only | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | runEmails moves the row first, so its confirmation goes in the same run; a row with no Stack ID stays | Case 53, Case 135, Case 184 |
| `tests/appsScript/emails.test.ts` | onEditEmails on the Sheet log moves the row and sends the confirmation | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | with every mode Off it still moves, and records the confirmation "not sent, Off" | Case 53, Case 131 |
| `tests/appsScript/emails.test.ts` | no scheduled date, no move; a Status holding a formula is not written | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | installEmailTriggers: the baseline records every due email "not sent, baseline" before any trigger, emails nobody, then sets only its own triggers | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | installEmailTriggers stops before any trigger when Shifts has no Emails sent column | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | emailsRunLocked_(false) auto-baselines on the first tick, flushes before committing, and skips emailsRun_(false) and address check | Case 133 |
| `tests/appsScript/emails.test.ts` | failed baseline leaves emailsBaselineDone unset, reports safely, skips emailsRun_(false), and retries cleanly | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | onEditEmails passes fromEdit=true and skips the address check even when addressCheckOn is yes | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | runWelcome runs Welcome then shift emails under one non-reentrant ScriptLock | Not crossed (plumbing) |
| `tests/appsScript/emails.test.ts` | runWelcome with welcome mode Off still auto-baselines and runs shift emails | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | a failure in Welcome notifies welcomeFail_ and still runs shift emails | Not crossed (plumbing) |
| `tests/appsScript/emails.test.ts` | a failure in Emails notifies emailsFail_ (never welcomeFail_) and does not abort runWelcome | Not crossed (plumbing) |
| `tests/appsScript/emails.test.ts` | onEditWelcome dispatches strictly by tab: People -> Welcome only, Shifts/Sheet log -> Emails without address check, others -> no lock | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | on a copy, recipient not listed holds You\'re booked without Gmail call or chip and logs the row | Case 144, Case 184 |
| `tests/appsScript/emails.test.ts` | on a copy, listed recipient is sent and chipped | Case 144 |
| `tests/appsScript/emails.test.ts` | on live, sends without an Audit settings tab | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emails.test.ts` | fails closed when EmailsMain is loaded without WelcomeMain | Not crossed (plumbing) |
| `tests/appsScript/emails.test.ts` | emailsFail_ on a copy whose running account is not listed mails nothing and leaves emailsFailureMailedOn unset | Case 144 |
| `tests/appsScript/emails.test.ts` | emailsDeliver_ refuses to send when recipient is not allowed by the gate | Case 144 |
| `tests/appsScript/emails.test.ts` | the email sender redefines no name the Welcome script defines | Not crossed (plumbing) |
| `tests/appsScript/emails.test.ts` | the manifest keeps Eastern time and has no menu or broad spreadsheet scope | Not crossed (plumbing) |
| `tests/appsScript/emailsConfig.test.ts` | missing booked mode row (deleted or renamed key) holds booked kinds, writes no chip, reports problem, and lets other kinds run | Case 184, Case 347 |
| `tests/appsScript/emailsConfig.test.ts` | missing reminder mode row holds due reminders (including late bookings) without stamping a chip | Case 347 |
| `tests/appsScript/emailsConfig.test.ts` | missing report mode row holds due reports without stamping a chip | Case 347 |
| `tests/appsScript/emailsConfig.test.ts` | explicit booked-scheduled mode still works when booked mode is missing | Not crossed (spreadsheet or sync) |
| `tests/appsScript/emailsConfig.test.ts` | missing booked mode row holds the same-run reminder (booked-failed) instead of stamping booked late | Case 136 |
| `tests/appsScript/emailsConfig.test.ts` | any held confirmation (here bad send-as) holds the same-run reminder too | Case 136 |
| `tests/appsScript/emailsConfig.test.ts` | baseline still marks not sent, baseline without missing-mode problems | Case 133 |
| `tests/appsScript/emailsConfig.test.ts` | Main.js: missing mode row writes no chip, lets other kinds run, and alerts via emailsFail_ at most once a day | Case 184, Case 347 |
| `tests/appsScript/emailsConfig.test.ts` | Main.js: recipient guard still blocks emailsFail_ on a copy when a mode row is missing | Case 144 |
| `tests/appsScript/emailsConfig.test.ts` | emailsPlan stamps not sent, Off and booked late marks even when sendAsOk is false; only drafts and sends are held | Case 67, Case 131, Case 366 |
| `tests/appsScript/emailsConfig.test.ts` | emailsPlan stamps not sent, Off even when fromAddressOk is false; only drafts and sends are held | Case 131, Case 366 |
| `tests/appsScript/emailsConfig.test.ts` | Main.js: bad send-as while any mode is on still writes Off chips, holds the send, and alerts once | Case 131, Case 366 |
| `tests/appsScript/emailsConfig.test.ts` | Main.js: bad from address while any mode is on still writes Off chips, holds the draft, and alerts once without leaking the address | Case 131, Case 184, Case 366 |
| `tests/appsScript/emailsConfig.test.ts` | blank booked-scheduled mode row falls back to booked mode (Draft, Send, Off, and missing) | Case 345 |
| `tests/appsScript/emailsConfig.test.ts` | Main.js: blank booked-scheduled mode drafts/sends Confirmed, sheets scheduled using booked mode | Case 138, Case 345 |
| `tests/appsScript/emailsConfig.test.ts` | report email {date} includes the weekday while booked and booked-scheduled {date} stay month and ordinal day | Case 356 |
| `tests/appsScript/emailsConfig.test.ts` | all four modes Send, no booked-scheduled mode row, blank from address, good send-as: each due email sends once with its usual chip | Case 130, Case 135, Case 138, Case 143, Case 345, Case 356 |
| `tests/appsScript/welcome.test.ts` | welcomeMode parses Draft, Send, and Off (case- and space-insensitive) and defaults blank or unknown values to off | Case 130 |
| `tests/appsScript/welcome.test.ts` | finds rows by column A, reads column C, ignores the rest | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | missing rows read as blank and off | Case 130 |
| `tests/appsScript/welcome.test.ts` | reads from address trimmed and checks alias or running account | Case 143 |
| `tests/appsScript/welcome.test.ts` | first name and your link are fine | Case 140 |
| `tests/appsScript/welcome.test.ts` | an unknown fill-in is reported | Case 141 |
| `tests/appsScript/welcome.test.ts` | a fill-in the app knows but the Welcome email cannot use is unknown here | Case 141 |
| `tests/appsScript/welcome.test.ts` | missing your link is reported | Case 141 |
| `tests/appsScript/welcome.test.ts` | your link in the subject counts | Case 141 |
| `tests/appsScript/welcome.test.ts` | a stray curly bracket is reported | Case 141 |
| `tests/appsScript/welcome.test.ts` | a blank subject or body is reported | Case 141 |
| `tests/appsScript/welcome.test.ts` | fills first name and your link | Case 140 |
| `tests/appsScript/welcome.test.ts` | holds out [bracketed] lines and closes the gap they leave | Case 359, Case 360 |
| `tests/appsScript/welcome.test.ts` | a blank name is "there" | Case 357 |
| `tests/appsScript/welcome.test.ts` | matches the app for the same words | Case 358, Case 359 |
| `tests/appsScript/welcome.test.ts` | finds columns by header text, trimmed and case ignored | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | accepts the old Welcome email sent header as well | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | prefers Email Status if both headers are present | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | reports what is missing | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | reports Status missing when it is absent | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | adds a chip to a blank cell | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | keeps existing chips and their order when adding a new chip | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | adds a chip at most once (case-insensitive) and keeps existing order | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | keeps non-chip text already typed in the cell | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | ignores a blank chip argument | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | starts a note when blank and appends new dated entries in order | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | preserves existing human notes, normalizes CRLF, and avoids duplicates | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | dueRows returns send, skip, or no-email from readiness status, existing Email Status chips, Web app link, and Email | Case 134, Case 350, Case 363 |
| `tests/appsScript/welcome.test.ts` | a formula in Email Status is skipped | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | marks Onboarding call done rows open for Welcome, link and email or not | Case 133 |
| `tests/appsScript/welcome.test.ts` | does not mark Welcome, Already onboarded, skip, old stamps, free text, a formula or another Status | Case 133 |
| `tests/appsScript/welcome.test.ts` | the baseline stamp | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | the three results | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | migrates Sent YYYY-MM-DD to Welcome chip + Welcome sent note | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | migrates Drafted YYYY-MM-DD to Welcome chip + Welcome drafted note, keeping existing notes | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | carries over Not sent: no email, Already onboarded, and skip | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | leaves blank, already-chips, formula, and other values unchanged | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | plans migration across all kinds and reports counts and other row numbers | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | draft mode drafts, writes Welcome chip and dated note, and logs no cell value | Case 130, Case 134, Case 184, Case 350, Case 360 |
| `tests/appsScript/welcome.test.ts` | keeps existing non-Welcome chips and existing cell notes when writing Welcome | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | send mode sends, and a second run sends nothing more | Case 130, Case 134 |
| `tests/appsScript/welcome.test.ts` | send mode stops at a quota of zero | Case 368 |
| `tests/appsScript/welcome.test.ts` | mode off does nothing | Case 130, Case 346 |
| `tests/appsScript/welcome.test.ts` | the wrong account does nothing but report, once a day | Case 366 |
| `tests/appsScript/welcome.test.ts` | a blank send as does nothing | Case 366 |
| `tests/appsScript/welcome.test.ts` | from address: blank passes no options; valid alias passes {from}; invalid alias sends nothing and reports without leaking the address | Case 143, Case 184, Case 366 |
| `tests/appsScript/welcome.test.ts` | a bad template stops every row and is reported without a cell value | Case 184, Case 362 |
| `tests/appsScript/welcome.test.ts` | a missing Email Status column stops the run | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | different time zones stop the run | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | a refused address leaves that row unstamped, goes on, and logs no address | Case 184, Case 367 |
| `tests/appsScript/welcome.test.ts` | the edit trigger acts only on People | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | standalone WelcomeMain.js without EmailsMain.js succeeds on runWelcome and ignores Shifts, Sheet log, Places, and missing e without acquiring ScriptLock | Not crossed (plumbing) |
| `tests/appsScript/welcome.test.ts` | migrateEmailStatusDryRun writes nothing and logs only counts and unrecognized row numbers | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | migrateEmailStatus renames header, converts stamps to chips + notes, sets validation, and is idempotent | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | on live, sends the email and writes the Welcome chip | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | on a copy with the address on Audit settings, sends the email | Case 144 |
| `tests/appsScript/welcome.test.ts` | on a copy without the address, holds mail, skips Email Status write, and logs row without address | Case 144, Case 184 |
| `tests/appsScript/welcome.test.ts` | on a copy with no Audit settings tab, holds mail and logs that the tab is missing | Case 144 |
| `tests/appsScript/welcome.test.ts` | in Draft mode on a copy without the address, creates no draft | Case 144 |
| `tests/appsScript/welcome.test.ts` | welcomeFail_ on a copy whose running account is not listed mails nothing and leaves welcomeFailureMailedOn unset | Case 144 |
| `tests/appsScript/welcome.test.ts` | welcomeFail_ on a copy when the running account is listed mails once | Case 144 |
| `tests/appsScript/welcome.test.ts` | removes only its own triggers, then adds the edit and five-minute triggers | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | first marks rows already at Onboarding call done, before any trigger, preserving other chips and emailing nobody | Case 133 |
| `tests/appsScript/welcome.test.ts` | skips the baseline once welcomeBaselineDone is set | Case 133 |
| `tests/appsScript/welcome.test.ts` | allows any address on the live workbook when liveId matches spreadsheetId | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | on a copy, allows only listed addresses (trimmed, lowercased) and rejects empty or mixed lists | Case 144 |
| `tests/appsScript/welcome.test.ts` | on a copy with no Audit settings tab or blank liveId, every address is refused | Case 144 |
| `tests/appsScript/welcome.test.ts` | readAllowedRecipients reads column A from row 2 down and keeps only email-shaped values | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | exposes the Audit settings tab name and liveSpreadsheetId property key | Not crossed (spreadsheet or sync) |
| `tests/appsScript/welcome.test.ts` | Eastern time and only the scopes the script needs | Not crossed (plumbing) |
| `tests/audit/links.test.ts` | join minting a missing token in synced mode queues the Web app link write and flushes it | Not crossed (spreadsheet or sync) |
| `tests/audit/links.test.ts` | join with an existing token in synced mode does not queue a redundant link write | Not crossed (spreadsheet or sync) |
| `tests/audit/links.test.ts` | join minting a missing token in moved mode queues no workbook write | Not crossed (spreadsheet or sync) |
| `tests/audit/links.test.ts` | people/[key]?/newlink in synced mode queues and flushes the replacement link right away | Not crossed (spreadsheet or sync) |
| `tests/audit/links.test.ts` | people/[key]?/newlink keeps the link write queued and still redirects when the flush fails | Not crossed (spreadsheet or sync) |
| `tests/audit/links.test.ts` | join still redirects to /v/<token>?first=1 and logs only the group id when queueNewLink throws | Case 184 |
| `tests/audit/pickupReachesWorkbook.test.ts` | synced, no plan, no stack, no open row: pickup queues an append to Sheet log with Circulator, For shift, where/when, and Notes; Updates is unchanged | Not crossed (spreadsheet or sync) |
| `tests/audit/pickupReachesWorkbook.test.ts` | synced, no plan, no stack, no open row via sendReport: pickup also appends a Sheet log row | Not crossed (spreadsheet or sync) |
| `tests/audit/pickupReachesWorkbook.test.ts` | synced, one open row for the person (typed by hand): it is linked and pickup cells are written there with no new row, preserving typed Notes | Not crossed (spreadsheet or sync) |
| `tests/audit/pickupReachesWorkbook.test.ts` | synced, one open row for the person with blank Notes: pickup writes Collect at and Notes there with no new row | Not crossed (spreadsheet or sync) |
| `tests/audit/pickupReachesWorkbook.test.ts` | synced, two open rows for the person: no Sheet log write, and the case appears in Updates Needs you | Not crossed (spreadsheet or sync) |
| `tests/audit/pickupReachesWorkbook.test.ts` | synced, with a plan stack (today's path): stays on the plan stack with no new stack or row | Not crossed (spreadsheet or sync) |
| `tests/audit/pickupReachesWorkbook.test.ts` | moved mode: unchanged (creates an open pickup run, writes nothing to Sheet log) | Case 79 |
| `tests/audit/pickupReachesWorkbook.test.ts` | way back changed from pickup to keep: untouched app-created row is cleared, and a row someone typed into is never cleared | Not crossed (spreadsheet or sync) |
| `tests/audit/pickupReachesWorkbook.test.ts` | pickup-only stack is not reused by a later sheets request: drop-off for another shift adds a second row and leaves the pickup row unchanged | Case 121 |
| `tests/audit/pickupReachesWorkbook.test.ts` | count-only report with one hand-typed open row: writes no Stack ID and creates no stack | Not crossed (spreadsheet or sync) |
| `tests/audit/pickupReachesWorkbook.test.ts` | releasing a pickup-created row clears the app-written Shifts Stack ID and removes the empty stack on keep (never clearing a typed Stack ID) | Not crossed (spreadsheet or sync) |
| `tests/audit/pickupReachesWorkbook.test.ts` | Undo of a pickup report clears the app-created Sheet log row, clears Shifts Stack ID, and leaves no open stack (never clearing a typed row) | Not crossed (spreadsheet or sync) |
| `tests/audit/pickupReachesWorkbook.test.ts` | closed stack whose Sheet log row is still open: pickup links to that row with no duplicate row; two open rows keep the Updates item | Not crossed (spreadsheet or sync) |
| `tests/audit/pickupReachesWorkbook.test.ts` | second shift changing way back or being undone never wipes another shift's pickup request | Case 80, Case 286, Case 461 |
| `tests/audit/pickupReachesWorkbook.test.ts` | open Sheet log row held by another person's stack is skipped instead of crashing on unique constraint | Not crossed (spreadsheet or sync) |
| `tests/audit/pickupReachesWorkbook.test.ts` | sendReport pickup changed to keep still allows Undo of the original pickup report | Case 204, Case 461 |
| `tests/audit/pickupReachesWorkbook.test.ts` | closed pickup stack stays closed after re-saving way back, nameCollector, and Undo (Collected on filled, and retriever press), and a later count does not join it | Case 89, Case 298, Case 330 |
| `tests/audit/pickupReachesWorkbook.test.ts` | count-only report with no way back stays linked to an open pickup-only stack instead of being cleared in the same save | Case 80, Case 120 |
| `tests/audit/pickupReachesWorkbook.test.ts` | Undo of pickup stack creator keeps surviving pickup tracked with no synthetic plan, so later Undo reverses cleanly and later plans do not reuse it | Case 121, Case 286, Case 461 |
| `tests/audit/pickupReachesWorkbook.test.ts` | closed stack with a retriever press is not reopened by a new pickup: new pickup gets its own row and receipt Undo still succeeds | Case 89, Case 298, Case 461 |
| `tests/audit/pickupReachesWorkbook.test.ts` | releasePickupStack preserves closed_at when the pickup-only stack is already closed | Not crossed (spreadsheet or sync) |
| `tests/audit/pickupReachesWorkbook.test.ts` | Undo of pickup creator picks the surviving report newest finishing line batch deterministically | Not crossed (plumbing) |
| `tests/audit/pickupReachesWorkbook.test.ts` | a handover to a typed name (not a team member) also wins: Who collects stays blank (team dropdown), Collect at clears, Notes names the person, both shifts stay linked | Case 80 |
| `tests/audit/pickupReachesWorkbook.test.ts` | newest way-back answer wins on a pickup Sheet log row: pickup then handover, handover then pickup, pickup then drop-off, typed Who collects kept, and single report has no second sentence | Case 80 |
| `tests/audit/sharedPhone.test.ts` | shared phone with two active people matches the one whose first name matches | Case 5 |
| `tests/audit/sharedPhone.test.ts` | shared phone with a different first name creates a new person held for review | Case 6 |
| `tests/audit/sharedPhone.test.ts` | single active person on a phone: a different first name creates a new person held for review | Case 6 |
| `tests/audit/sharedPhone.test.ts` | two active people sharing phone and first name: ambiguous match creates a new person | Case 6 |
| `tests/audit/sharedPhone.test.ts` | phone-only match does not silently unarchive an archived person | Case 7 |
| `tests/audit/sharedPhone.test.ts` | same email matches the existing person even when phone or name differs | Case 2, Case 4 |
| `tests/audit/sharedPhone.test.ts` | same phone and matching first name (ignoring case and accents) matches the single active person | Case 5, Case 190 |
| `tests/audit/sharedPhone.test.ts` | archived person matched by email is found and unarchived | Case 3 |
| `tests/audit/sharedPhone.test.ts` | import row with only a phone matches the one active person with that phone | Case 20 |
| `tests/audit/sharedPhone.test.ts` | "Smith, Jane" and "Dr. Jane Smith" match Jane on that phone | Case 5, Case 190 |
| `tests/audit/sharedPhone.test.ts` | row with no name and a phone shared by two people creates a new person | Case 215 |
| `tests/audit/spotWrites.test.ts` | W-1: fillOpenRow expects Status blank and holds when Status was already set in the sheet | Not crossed (spreadsheet or sync) |
| `tests/audit/spotWrites.test.ts` | W-3: cancel goes through when Status changed from Tentative to Confirmed, sheets scheduled | Not crossed (spreadsheet or sync) |
| `tests/audit/spotWrites.test.ts` | W-3: cancel goes through when Status changed from Tentative to Confirmed with sheets | Not crossed (spreadsheet or sync) |
| `tests/audit/spotWrites.test.ts` | W-3: cancel is held when Status in the sheet is Rescheduled | Not crossed (spreadsheet or sync) |
| `tests/audit/spotWrites.test.ts` | W-3: cancel is held when Status in the sheet is Went, No-show, or Cancelled | Not crossed (spreadsheet or sync) |
| `tests/audit/spotWrites.test.ts` | W-4: synced putback runs verifyOpenRows first and refuses when the reopened row was taken in the sheet | Not crossed (spreadsheet or sync) |
| `tests/audit/spotWrites.test.ts` | W-4: synced putback keeps Confirmed with sheets when the booking had Confirmed with sheets before cancel | Case 271 |
| `tests/audit/spotWrites.test.ts` | W-39: a held cancel whose reopen append gives up never leaves a phantom open row on the shift | Not crossed (spreadsheet or sync) |
| `tests/audit/spotWrites.test.ts` | W-39: a delayed reopen append advertises its open row once the append lands | Not crossed (spreadsheet or sync) |
| `tests/audit/spotWrites.test.ts` | W-40: appendRow retry after a timeout checks the ID column and does not add a second open row | Not crossed (spreadsheet or sync) |
| `tests/audit/spotWrites.test.ts` | undo right after a cancel whose flush did not send succeeds on a one-spot shift and leaves no queued writes | Not crossed (spreadsheet or sync) |
| `tests/audit/spotWrites.test.ts` | undo when the cancel write is held keeps the original row and fills no other open row | Not crossed (spreadsheet or sync) |
| `tests/audit/spotWrites.test.ts` | putback writes Tentative when no prior Status was recorded, even if booking was confirmed before cancel | Not crossed (spreadsheet or sync) |
| `tests/audit/spotWrites.test.ts` | putback writes Tentative when prior Status was Confirmed, sheets scheduled and keeps Confirmed with sheets when prior Status was Confirmed with sheets | Case 271 |
| `tests/auth/access.test.ts` | signed out is redirected to / | Case 165 |
| `tests/auth/access.test.ts` | a viewer gets 403 on an organizer page | Case 172 |
| `tests/auth/access.test.ts` | an organizer passes, and a viewer passes a plain page | Case 172, Case 421 |
| `tests/auth/access.test.ts` | /home redirects when signed out | Case 165 |
| `tests/auth/access.test.ts` | /home returns the group name for a member | Case 421, Case 465, Case 173 |
| `tests/auth/access.test.ts` | /admin is 404 for a non-operator, even a signed-in organizer | Case 170 |
| `tests/auth/access.test.ts` | createGroup and addPerson actions are 404 for a non-operator, signed in or not | Case 170 |
| `tests/auth/access.test.ts` | a missing GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, or ORIGIN throws an error naming it and holding no value | Case 184 |
| `tests/auth/access.test.ts` | with every setting it builds, and Google sends the person back to ORIGIN | Not crossed (plumbing) |
| `tests/auth/access.test.ts` | compares lowercased against a comma separated list | Case 166, Case 170 |
| `tests/auth/access.test.ts` | an unverified Google email gets no member | Case 166 |
| `tests/auth/access.test.ts` | a verified email matches case-insensitively | Case 166 |
| `tests/auth/access.test.ts` | an unknown email gets no member | Case 166 |
| `tests/auth/access.test.ts` | an address in two groups gets the most recently added membership | Case 168 |
| `tests/auth/access.test.ts` | a session whose email is no longer listed is not an operator | Case 419 |
| `tests/auth/session.test.ts` | a created session reads back with its member and group | Case 169 |
| `tests/auth/session.test.ts` | a wrong token reads null | Case 169, Case 416 |
| `tests/auth/session.test.ts` | an expired session reads null | Case 169 |
| `tests/auth/session.test.ts` | the stored value is the hash, not the token | Case 416 |
| `tests/auth/session.test.ts` | deleting a session ends it | Case 169 |
| `tests/auth/session.test.ts` | a created operator session reads back the email, and only the hash is stored | Case 416, Case 417 |
| `tests/auth/session.test.ts` | a wrong, expired or deleted operator session reads null | Case 169, Case 417 |
| `tests/auth/session.test.ts` | deletes both rows and both cookies before a new sign-in | Case 418 |
| `tests/auth/session.test.ts` | works when no cookies are present, and deletes no one else's sign-in | Case 418 |
| `tests/components/controls.test.ts` | renders a link when it has an href | Case 197 |
| `tests/components/controls.test.ts` | renders a submit button without an href | Case 197 |
| `tests/components/controls.test.ts` | passes name, value and formaction to the button | Case 197 |
| `tests/components/controls.test.ts` | is a details element with a one-line summary | Case 197 |
| `tests/components/controls.test.ts` | marks exactly one key current and prints its count | Case 453 |
| `tests/components/controls.test.ts` | has an Earlier and a Later link | Case 197, Case 376 |
| `tests/components/controls.test.ts` | tokens holds --fs-body: 18px, --control-min: 36px, --control-h: 40px, --page-max: 1200px | Case 198 |
| `tests/components/controls.test.ts` | no rgba outside tokens.css restates a palette color: only black and white alpha shadows | Not crossed (plumbing) |
| `tests/components/dayRow.test.ts` | is a safe id: lowercase, other characters as hyphens | Not crossed (plumbing) |
| `tests/components/dayRow.test.ts` | one card per place, with its id, area and "7 of 12 filled" | Case 377 |
| `tests/components/dayRow.test.ts` | each slot shows its open count and Put someone here, or Full | Case 377, Case 39 |
| `tests/components/dayRow.test.ts` | Wants a buddy shows as "wants a buddy" unless a buddy is matched (2026-12-07 call) | Case 312 |
| `tests/components/dayRow.test.ts` | a person's actions sit in one Change menu, named for the person | Case 382, Case 452 |
| `tests/components/dayRow.test.ts` | moved: the menu holds the answers, Move and +1; a booked person also has Coming | Case 73, Case 382 |
| `tests/components/dayRow.test.ts` | synced: Can't make it, Said yes, Said no and Put someone here show; Coming, Move and +1 do not | Not crossed (spreadsheet or sync) |
| `tests/components/dayRow.test.ts` | mirror shows no Change menu, no answers and no Put someone here | Not crossed (spreadsheet or sync) |
| `tests/components/dayRow.test.ts` | a Tentative booking reads Not confirmed yet as a word, with no No reply · Call key (2026-12-09) | Case 381, Case 452 |
| `tests/components/dayRow.test.ts` | the other status words are words, not keys | Case 381, Case 452 |
| `tests/components/dayRow.test.ts` | a viewer sees short names, no links, no keys | Case 421, Case 422 |
| `tests/components/jobDialog.test.ts` | isJobLink is true only for same-origin data-job links, never tel:, sms: or mailto: | Case 203 |
| `tests/components/jobDialog.test.ts` | a job path finds its page file, groups dropped and params matched | Not crossed (plumbing) |
| `tests/components/jobDialog.test.ts` | the dialog markup holds a dialog element, the job title, a Close key and the job form | Case 203 |
| `tests/components/jobDialog.test.ts` | closed, it draws an empty dialog and no job | Case 203 |
| `tests/components/jobDialog.test.ts` | a review, a refusal or a file read shows in place, as the page form | Case 459 |
| `tests/components/jobDialog.test.ts` | the plan's second step loads in the dialog; a return to from leaves it | Case 459 |
| `tests/components/jobDialog.test.ts` | a page's own enhance runs first; GET loads in the dialog; POST saves | Case 459 |
| `tests/components/jobDialog.test.ts` | after a save, focus goes to the row it opened from, else the page heading | Case 460 |
| `tests/components/jobDialog.test.ts` | only a job page on this site loads in the dialog; anything else is a normal page | Case 203 |
| `tests/components/jobDialog.test.ts` | a job page that does not load goes there as a normal page | Case 203 |
| `tests/components/jobDialog.test.ts` | a job link click opens the job before the router navigates (D7) | Not crossed (plumbing) |
| `tests/components/jobDialog.test.ts` | the report ask and the check-in message open as jobs (G15, G23) | Case 203, Case 145 |
| `tests/components/jobDialog.test.ts` | a link to a job page inside the open job loads in the dialog, marked or not | Case 459 |
| `tests/components/jobDialog.test.ts` | inside the job, any other link is a normal page; a new tab is left alone | Case 203, Case 459 |
| `tests/components/jobDialog.test.ts` | outside a job, only a marked job link opens one | Case 203 |
| `tests/components/jobDialog.test.ts` | the title held when the job opened comes back when it closes | Case 460 |
| `tests/components/jobDialog.test.ts` | the count stays with its link, so ", 1 person there." never wraps alone | Not crossed (plumbing) |
| `tests/components/messageCard.test.ts` | shows the first line and folds the rest | Case 373 |
| `tests/components/messageCard.test.ts` | Open in Gmail and I sent it share the To line | Case 373 |
| `tests/components/messageCard.test.ts` | a quiet line names the address and subject, and three copy keys follow | Case 373 |
| `tests/components/messageCard.test.ts` | a Bcc card folds the same way and says to use Bcc | Case 148 |
| `tests/components/messageCard.test.ts` | with no address there is no address copy key | Case 142, Case 373 |
| `tests/components/messageCard.test.ts` | a sent message is a quiet line only | Case 373 |
| `tests/components/messageCard.test.ts` | held lines show gold in the full message with a tag, and only there | Case 360 |
| `tests/components/messageCard.test.ts` | dismiss stays when dismissable | Case 370 |
| `tests/components/month.test.ts` | is four weeks of seven days from the Monday | Case 150 |
| `tests/components/month.test.ts` | marks today and the days before it | Case 379 |
| `tests/components/month.test.ts` | gives each shift a row with its marks and how many spots are filled | Case 379 |
| `tests/components/month.test.ts` | renders 28 day cells in 4 rows of 7, starting on Monday | Case 150 |
| `tests/components/month.test.ts` | shows 5 rows of a day with 11 places, then "6 more" linking to that day | Case 379 |
| `tests/components/month.test.ts` | ends each day with its open spots in words, or Full | Case 379 |
| `tests/components/month.test.ts` | has a legend that says each mark in words | Case 379 |
| `tests/components/month.test.ts` | marks today and the past in words or shape, not color alone | Case 379, Case 453 |
| `tests/components/month.test.ts` | renders a 70-character place name whole, with a title | Case 379 |
| `tests/components/month.test.ts` | every day heading opens that day | Case 379 |
| `tests/components/noEmailCopy.test.ts` | the card copies the app's own words, and the template when there is an address | Case 142, Case 364 |
| `tests/components/noEmailCopy.test.ts` | the Show all row copies the app's own words, and the template when there is an address | Case 142, Case 364 |
| `tests/components/openSpotsNames.test.ts` | each checkbox names its place, day and time, not just its value | Case 221 |
| `tests/components/openSpotsNames.test.ts` | lists ticked places first, then by start and place | Case 27 |
| `tests/components/openSpotsNames.test.ts` | renders the solid Priority shift badge before <strong> on each ticked-place row with is-priority | Case 27 |
| `tests/components/openSpotsNames.test.ts` | a Priority data star alone does not lift a spot or draw a badge or is-priority | Case 28 |
| `tests/components/openSpotsNames.test.ts` | a clashing priority spot gets both clash and is-priority and retains priority-badge | Case 27, Case 23 |
| `tests/components/openSpotsNames.test.ts` | spots past day 4 inside <details class="later"> also render is-priority and priority-badge identically | Case 27 |
| `tests/components/openSpotsNames.test.ts` | shows the legend once, above the list | Case 27 |
| `tests/components/openSpotsNames.test.ts` | no ticked spot: no legend and no badge | Case 27 |
| `tests/components/petition.test.ts` | its four parts fill the goal's width, each as wide as its share of the goal | Case 129 |
| `tests/components/petition.test.ts` | still fills the width, and no more, when the counts run past the goal | Case 129 |
| `tests/components/petition.test.ts` | names the four counts and the on-pace notch | Case 129, Case 453 |
| `tests/components/petition.test.ts` | draws no notch and no NaN with no pace and a goal of 0 | Case 129, Case 339 |
| `tests/components/petition.test.ts` | sits each pale part right on its booked part, at the same width | Case 340 |
| `tests/components/petition.test.ts` | draws the needed line and puts the numbers in its label | Case 340, Case 453 |
| `tests/components/petition.test.ts` | draws no line and no NaN when nothing is booked and there is no goal | Case 340, Case 339 |
| `tests/components/petition.test.ts` | draws the top 6 of 11 places and offers all 11 as a table | Case 342 |
| `tests/components/petition.test.ts` | draws no NaN when every place averages 0 | Case 342 |
| `tests/components/petition.test.ts` | carries its numbers in its label and labels both ends | Case 339, Case 453 |
| `tests/components/petition.test.ts` | draws one point of history without NaN | Case 339 |
| `tests/components/petition.test.ts` | sets each fact as a term and its value, the number in bold | Case 129 |
| `tests/components/petition.test.ts` | reads in the mockup order, every svg chart an image with its numbers | Case 129, Case 453 |
| `tests/components/petition.test.ts` | says where you stand in the mockup words | Case 339, Case 99 |
| `tests/components/petition.test.ts` | never says behind, late or short | Case 343 |
| `tests/components/petition.test.ts` | the sentence and the bars count the same days | Case 340 |
| `tests/components/petition.test.ts` | has one primary: fill the first day under the line, on that day | Case 341, Case 451 |
| `tests/components/petition.test.ts` | offers no fill when no day is under the line, and none in the mirror | Case 341 |
| `tests/components/petition.test.ts` | with no goal: asks for one, and draws no goal chart and no NaN | Case 344, Case 421 |
| `tests/components/petition.test.ts` | the tab rail: this one current, with the count that needs you, the stages and the open spots board | Case 129, Case 161 |
| `tests/components/petition.test.ts` | draws one mark per sheet out and each row its next step | Case 413 |
| `tests/components/petition.test.ts` | each row keeps its next step and adds a More menu | Case 413, Case 451 |
| `tests/components/petition.test.ts` | in the mirror: no primary, no row buttons, no menu; each row says where to record | Not crossed (spreadsheet or sync) |
| `tests/components/petition.test.ts` | never says behind, late or short | Case 343 |
| `tests/components/petition.test.ts` | gauge, pace, and week can be scrolled with the keyboard and is named | Case 199 |
| `tests/components/petition.test.ts` | gives the week's chart and its table different names | Case 199 |
| `tests/components/petition.test.ts` | leads with the total so far, then this week against the weekly goal, by source, with a weekly chart | Case 127, Case 337 |
| `tests/components/pickTray.test.ts` | builds separate date tile, fullDate, time, place and words fields without string parsing | Case 29, Case 316, Case 113 |
| `tests/components/pickTray.test.ts` | renders nothing when the tray is empty | Case 29 |
| `tests/components/pickTray.test.ts` | renders the heading, next-step line, calendar-matched date tile with full-date aria-label, separate time and place, and remove link with data-sveltekit-reset="false" | Case 29, Case 30, Case 457 |
| `tests/components/pickTray.test.ts` | pluralizes the heading for multiple shifts and uses action variant when primary is false | Case 224, Case 225, Case 451 |
| `tests/components/pickTray.test.ts` | pinned: the count, the picked shift, Not booked yet, and Continue booking, never Next: sheets | Case 457, Case 30 |
| `tests/components/reach.test.ts` | encodes the email in the mailto link, so an address read from the workbook cannot add headers | Case 428 |
| `tests/components/reach.test.ts` | still links an ordinary address | Case 428 |
| `tests/components/restyle.test.ts` | finds the pages | Not crossed (plumbing) |
| `tests/components/restyle.test.ts` | no page uses the old class ghost, dark, amberline, grid, button, wide, link, small, primary, or secondary | Not crossed (plumbing) |
| `tests/components/restyle.test.ts` | no list row wears the old "who" class (it is only the inline name and marks now) | Not crossed (plumbing) |
| `tests/components/restyle.test.ts` | the layouts keep none of the old globals, and the app layout none that materials.css defines | Not crossed (plumbing) |
| `tests/components/restyle.test.ts` | no file under src/ but tokens.css holds a hex color | Not crossed (plumbing) |
| `tests/components/restyle.test.ts` | no page style block holds a fixed font, padding, margin or gap size | Not crossed (plumbing) |
| `tests/components/restyle.test.ts` | no page style block redefines a shared class from materials.css | Not crossed (plumbing) |
| `tests/components/restyle.test.ts` | a page has at most one primary button | Case 451 |
| `tests/components/restyle.test.ts` | every page body sits in the page frame | Case 198 |
| `tests/components/restyle.test.ts` | no interface text holds an em dash | Case 207 |
| `tests/components/restyle.test.ts` | no inline style sets a fixed rem size | Not crossed (plumbing) |
| `tests/components/shiftCalendar.test.ts` | links open days with the day in the address, | Case 25 |
| `tests/components/shiftCalendar.test.ts` | pads the 1st by weekday, Sunday first | Case 25 |
| `tests/components/shiftCalendar.test.ts` | marks booked and picked days | Case 25, Case 29 |
| `tests/components/shiftCalendar.test.ts` | labels with the count, and past or empty days carry no marks | Case 25 |
| `tests/components/shiftCalendar.test.ts` | offers this month and the next | Case 25 |
| `tests/components/shiftCalendar.test.ts` | says so when nothing is open | Case 25, Case 207 |
| `tests/components/shiftCalendar.test.ts` | a runner's Sheet runs: amber, labels in runs, an asked day marked Asked, its own empty words | Case 56, Case 66 |
| `tests/components/shiftCalendar.test.ts` | a priority day gets a star and Priority in its label | Case 220 |
| `tests/components/spotPicker.test.ts` | the day strip has a chip only for days with open spots, in date order, the first chosen | Case 39 |
| `tests/components/spotPicker.test.ts` | both views show every spot, each with its own control, and the list starts chosen | Case 39, Case 197 |
| `tests/components/spotPicker.test.ts` | the ward filter lists the wards present, in Ward 1 to 8 order; a spot with no ward shows under All only | Case 233, Case 442 |
| `tests/components/spotPicker.test.ts` | one ward only: no filter | Case 233 |
| `tests/components/spotPicker.test.ts` | no spots: one plain line, no switches | Case 39 |
| `tests/components/spotPicker.test.ts` | a place's Quadrant becomes the part-of-town word however it is typed | Case 192 |
| `tests/components/todayBoard.test.ts` | a title plate with the line, then bands in the order Needs you today, Ready to fill, Worth a call | Case 151 |
| `tests/components/todayBoard.test.ts` | each tile is a link inside its band, keeping its tile order within the band | Case 151 |
| `tests/components/todayBoard.test.ts` | zero tiles fold into one Nothing waiting line, one link per job | Case 383 |
| `tests/components/todayBoard.test.ts` | a band with no tiles is not drawn, and with nothing at zero there is no line | Case 151, Case 383 |
| `tests/components/todayBoard.test.ts` | the foot line counts the late people, or says everyone is on time | Case 384 |
| `tests/components/todayBoard.test.ts` | the total against the goal, linking to the Petition page | Case 384 |
| `tests/components/todayBoard.test.ts` | with no goal it says so; with no line it is not drawn | Case 384 |
| `tests/components/todayBoard.test.ts` | no word says behind, late or short | Case 343 |
| `tests/components/turnedOff.test.ts` | with only an email, Email is the one primary key and the line does not mention Message | Case 425, Case 451 |
| `tests/components/turnedOff.test.ts` | with only a phone, Call is primary and Message is offered (never Text) | Case 425, Case 207 |
| `tests/components/turnedOff.test.ts` | with both, Call is primary and the line names Message and Email | Case 425 |
| `tests/components/turnedOff.test.ts` | the sign-up link button opens the finder and says so (spec 5) | Case 425, Case 179, Case 207 |
| `tests/components/turnedOff.test.ts` | with no contact, Find your page is the one primary key, and nothing offers When are you free (2026-12-08) | Case 425, Case 451 |
| `tests/components/turnedOff.test.ts` | with no sign-up link, there is no second panel | Case 425 |
| `tests/db/client.test.ts` | an error on an idle connection is logged by kind and does not throw | Case 184 |
| `tests/db/client.test.ts` | idle connections are closed after a short time | Not crossed (plumbing) |
| `tests/db/client.test.ts` | the kind is the code, else the name, never the message | Case 184 |
| `tests/db/scoping.test.ts` | one group cannot read, change or delete another group's rows | Case 174 |
| `tests/db/scoping.test.ts` | update and delete with a filter stay inside the group | Case 174 |
| `tests/db/scoping.test.ts` | updateReturning changes and answers only the group's own rows | Case 174 |
| `tests/db/scoping.test.ts` | the same source_key twice in one group is refused | Case 174 |
| `tests/db/scoping.test.ts` | the same source_key in two groups is allowed | Case 174 |
| `tests/db/scoping.test.ts` | a table with no org_id column is refused | Case 174 |
| `tests/db/scoping.test.ts` | an update that carries org_id or id is refused and the row stays put | Case 174 |
| `tests/db/scoping.test.ts` | sheet_plan, shift_report, sheet_stack, sheet_log_open and run_suggestion carry org_id | Case 174 |
| `tests/db/scoping.test.ts` | one sheet_plan and one shift_report per booking in a group | Case 323, Case 174 |
| `tests/db/scoping.test.ts` | two stacks in a group cannot hold one Sheet log ID; null is fine twice | Not crossed (spreadsheet or sync) |
| `tests/db/scoping.test.ts` | a run with no runner, and a handoff that names one, both store and read back | Case 119 |
| `tests/ownWording.test.ts` | no file in src/ says someone's own page or own link | Case 207 |
| `tests/ownWording.test.ts` | the handbook says Volunteer Scheduling Page and scheduling link | Not crossed (plumbing) |
| `tests/routes/app.test.ts` | mirror mode: each state-changing action (CHANGES: 27 actions) answers 403 and writes nothing | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | the schedule offers no change: every POST it offers answers 403 or changes no record | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | a synced group turns it on and off with Undo, and a mirror group has no key | Case 316, Case 204 |
| `tests/routes/app.test.ts` | synced opens /book and the place action is not a 403, and book-first: no Onboarding form note | Case 18, Case 22 |
| `tests/routes/app.test.ts` | a +1 from a synced group is a 403 and writes nothing; moved still takes it | Case 73 |
| `tests/routes/app.test.ts` | mirror answers 403 for both | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | moving someone stays moved only | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | synced group app-only actions (OWN: 6 contact, followup, note, and label actions) save and queue nothing for the workbook | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | the person page shows the call log, reminder, notes and labels, and no runner tick | Case 306, Case 307, Case 308, Case 102 |
| `tests/routes/app.test.ts` | the runner tick and the edits that a read writes over stay moved only | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | the plan page sends a run with no runner back to Who has sheets | Case 248 |
| `tests/routes/app.test.ts` | fill= opens the plan form prefilled from the open run; run= still shows the words for the runner | Case 54, Case 139, Case 180 |
| `tests/routes/app.test.ts` | moved mode: each state-changing action (CHANGES: 27 actions) does not answer 403 | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | a booking from the page writes a history line and its Undo | Case 204, Case 39 |
| `tests/routes/app.test.ts` | a back path with a backslash falls back, so an answer form cannot redirect off the site | Case 183 |
| `tests/routes/app.test.ts` | the move made repeating shifts from what the workbook showed | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | needs a typed yes, and can go back until the first change | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | after a change, moving back is refused | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | viewers: organizer screens (ORGANIZER_LOADS: people, person, places, week, messages, settings, sheets, updates) answer 403 | Case 172 |
| `tests/routes/app.test.ts` | the old What changed address sends everyone to Updates with a 308 | Case 467 |
| `tests/routes/app.test.ts` | the schedule shows short names only, no needs, and no private event unless allowed | Case 421, Case 422, Case 423 |
| `tests/routes/app.test.ts` | signed out goes to the front page | Case 165 |
| `tests/routes/app.test.ts` | opening the can\'t-make-it page changes nothing; the button does | Case 146, Case 69 |
| `tests/routes/app.test.ts` | a link cannot touch another person\'s booking | Case 175 |
| `tests/routes/app.test.ts` | my shifts says how full each is and shows no one else, and open spots | Case 176, Case 221 |
| `tests/routes/app.test.ts` | open spots show how many are open and never who is booked there | Case 176 |
| `tests/routes/app.test.ts` | a link from a group in mirror mode does not work | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | sign-up matches an email to the person already there and books the picked spot | Case 2, Case 17 |
| `tests/routes/app.test.ts` | sign-up with a new email makes a new person marked New | Case 1 |
| `tests/routes/app.test.ts` | one Excel file with the workbook tab names and History | Case 163 |
| `tests/routes/app.test.ts` | a note and a contact from 9 pm in New York are dated that day, not the next | Case 163, Case 187 |
| `tests/routes/app.test.ts` | the Sheet log puts a handoff logged in the app on the stack it belongs to | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | the export writes each stack\'s planned and reported cells | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | the export puts an old pickup on the stack it collected, never on a returning volunteer\'s new stack | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | the export never names a blank pick-up as a stack\'s Who picks up (F1 fix round 2) | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | a viewer cannot take the export | Case 421, Case 163 |
| `tests/routes/app.test.ts` | the last organizer cannot be removed | Case 420 |
| `tests/routes/app.test.ts` | two removals at once leave one organizer | Case 420 |
| `tests/routes/app.test.ts` | removing yourself goes straight to sign-in, with no Saved message | Case 420, Case 418 |
| `tests/routes/app.test.ts` | the add form uses the team words | Case 171, Case 207 |
| `tests/routes/app.test.ts` | an organizer sets their own name and another member\'s, in every mode | Case 171 |
| `tests/routes/app.test.ts` | a name cannot be set on a member of another group, or by a viewer | Case 174, Case 172, Case 171 |
| `tests/routes/app.test.ts` | rename, private and remove answer 400 for a malformed member id, not 500 | Case 171 |
| `tests/routes/app.test.ts` | each team row has a name form: Your name on your own row, Their name on the others, with a Save key | Case 171 |
| `tests/routes/app.test.ts` | the only organizer has no Remove button and says why | Case 420 |
| `tests/routes/app.test.ts` | your own row reads Remove me (signs you out) | Case 420 |
| `tests/routes/app.test.ts` | Settings lists the sign-up links to copy, and no When are you free link (2026-12-08) | Case 212 |
| `tests/routes/app.test.ts` | Settings refuses a Onboarding form link that is not https | Case 19 |
| `tests/routes/app.test.ts` | Settings refuses a form's answers sheet as the Onboarding form link: volunteers cannot open it | Case 19 |
| `tests/routes/app.test.ts` | Settings saves How volunteers reach you and refuses an email with no @ | Case 466 |
| `tests/routes/app.test.ts` | Settings saves up to five drop spots, each with its taker, and the print switch | Case 111, Case 34 |
| `tests/routes/app.test.ts` | a taker who is not a member is refused | Case 111 |
| `tests/routes/app.test.ts` | a viewer cannot save drop spots | Case 172, Case 111 |
| `tests/routes/app.test.ts` | with the petition off, questions 7 and 8 stay, dimmed, with a way to turn it back on (settings redesign) | Case 186 |
| `tests/routes/app.test.ts` | drop spots save in mirror and synced too | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | saving drop spots writes one history line with no Undo | Case 462, Case 111 |
| `tests/routes/app.test.ts` | a spot whose keeper is no longer a member reads Nobody takes sheets here | Case 319 |
| `tests/routes/app.test.ts` | Petition sheets shows both roles: keepers need a login, runners are People marked as runners (Dom, 2026-12-06) | Case 111, Case 56 |
| `tests/routes/app.test.ts` | a name given on the add form is stored | Case 171 |
| `tests/routes/app.test.ts` | tomorrow\'s reminders are offered, and I sent it is written once | Case 371, Case 138 |
| `tests/routes/app.test.ts` | the report message carries the volunteer\'s report link | Case 278, Case 138 |
| `tests/routes/app.test.ts` | in mirror the report message asks for a reply and carries no link | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | each person on a shift gets their own report message, never Bcc | Case 148, Case 278 |
| `tests/routes/app.test.ts` | a finished report or a dismissed message is not offered; after 5 days neither | Case 353, Case 370 |
| `tests/routes/app.test.ts` | Ask about sheets links the sheets question for that booking | Case 49 |
| `tests/routes/app.test.ts` | the Onboarding form message carries the group\'s Onboarding form link | Case 137 |
| `tests/routes/app.test.ts` | Messages can show one message and return where it came from | Case 183, Case 145 |
| `tests/routes/app.test.ts` | the book page keeps the way back on Change, so a booking after Change still returns to the Pipeline | Case 183, Case 39 |
| `tests/routes/app.test.ts` | organizer pages (PAGES: 14 routes in mirror and moved) each have at most one key-primary | Case 451 |
| `tests/routes/app.test.ts` | the People page: filters in a switch bank, the controls in their kinds | Case 451, Case 452, Case 100 |
| `tests/routes/app.test.ts` | the People page in the mirror has no primary and no bring-in | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | the schedule zoom is a switch bank, and the day steps read Previous day and Next day | Case 376 |
| `tests/routes/app.test.ts` | the 7 and 28 day views keep Earlier and Later | Case 376 |
| `tests/routes/app.test.ts` | the 28 days open on the Monday of the asked week and step by four weeks | Case 150, Case 379 |
| `tests/routes/app.test.ts` | the 28-day sentence counts open spots from today onward only | Case 380 |
| `tests/routes/app.test.ts` | one day: places grouped, each with its id, "n of m filled" and short status words | Case 377, Case 381, Case 118 |
| `tests/routes/app.test.ts` | mirror shows no Change menu and no Put someone here; synced shows Can\'t make it but no Coming; moved shows both | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | after the move the schedule has one primary: Put someone somewhere | Case 451, Case 150 |
| `tests/routes/app.test.ts` | remaining pages (PAGES: 13 routes in mirror and moved) each have at most one primary | Case 451 |
| `tests/routes/app.test.ts` | each team member is one list item, in order: who, then the role | Case 171 |
| `tests/routes/app.test.ts` | petition places render as a list of bars, widest = largest count | Case 342 |
| `tests/routes/app.test.ts` | Updates and Who has sheets name the window alike | Case 161, Case 385 |
| `tests/routes/app.test.ts` | mirror: the page has no arrange keys | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | synced: rows say what the app wrote on the Sheet log and offer Sheets are assigned | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | synced: a pickup row offers Sheets are ready for Robin, and the giver page names a drop spot | Case 245, Case 183 |
| `tests/routes/app.test.ts` | moved: Plan the drop-off opens the plan form with the open run | Case 241, Case 54 |
| `tests/routes/app.test.ts` | the panel lists each shift ahead with its tag, return line and key | Case 122, Case 49, Case 186 |
| `tests/routes/app.test.ts` | what the person has: the record against what they say, and the red gap line | Case 123, Case 51 |
| `tests/routes/app.test.ts` | Answer for Finley saves a plan with the member as author | Case 49, Case 174 |
| `tests/routes/app.test.ts` | the job page saves and returns to where it came from | Case 49, Case 183 |
| `tests/routes/app.test.ts` | mirror: the panel has no keys and says Change it in the workbook | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | synced: the panel shows the Sheet log\'s giver and what the app planned | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | synced: a dropped link says the app stopped writing, with Link again | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | moved: Yes, Avery has 20 is one press with Undo; A different number opens the handoff form prefilled | Case 244, Case 204 |
| `tests/routes/app.test.ts` | two sheet counts: both as badges, the choice on /petition/count, then one line with Undo (G13) | Case 302, Case 204 |
| `tests/routes/app.test.ts` | Enter Finley's report works in synced and moved, and is refused in mirror | Case 85, Case 174 |
| `tests/routes/app.test.ts` | the saved words say the report is in only once it finished | Case 85, Case 87 |
| `tests/routes/app.test.ts` | the person page shows the last report, and the job page keeps a saved drop-off time | Case 292 |
| `tests/routes/app.test.ts` | mirror: the collect list has no keys | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | synced: Name who picks up opens the job page and its save names the collector | Case 294 |
| `tests/routes/app.test.ts` | synced: words to type only for cells the app never writes | Not crossed (spreadsheet or sync) |
| `tests/routes/app.test.ts` | moved: Choose who picks up opens the collector page and a runner fills the pickup run | Case 294, Case 54 |
| `tests/routes/app.test.ts` | synced: Choose who receives them names who takes a drop-off at a spot with no keeper | Case 299, Case 294 |
| `tests/routes/buddy.test.ts` | the page shows no friend-name box and no "asked to go out with you", and the buddy action is gone | Case 36 |
| `tests/routes/buddy.test.ts` | a name that matches no one is a needs-you item with Pick the right person and Add them to People | Case 234 |
| `tests/routes/buddy.test.ts` | a matched name is no item, and fixing the name clears the item | Case 40, Case 234 |
| `tests/routes/buddy.test.ts` | the schedule shows "with <first>" on the asker\'s row, and the booking offer names the buddy | Case 312, Case 235 |
| `tests/routes/buddy.test.ts` | no offer when the request matches no one | Case 40, Case 235 |
| `tests/routes/buddy.test.ts` | Check and book asks it, with no name box (Dom, 2026-12-09: a typed buddy name is dropped) | Case 36 |
| `tests/routes/buddy.test.ts` | Yes books and saves the answer, thanks with the pair line, and a posted name is ignored | Case 36 |
| `tests/routes/buddy.test.ts` | No saves No and leaves any name alone | Case 36 |
| `tests/routes/buddy.test.ts` | no answer books as before, with nothing saved for it | Case 36, Case 227 |
| `tests/routes/buddy.test.ts` | organizers see Wants a buddy on the schedule row and the person page | Case 312, Case 104 |
| `tests/routes/buddy.test.ts` | P-6: neither buddy radio option is checked by default even when People has a saved preference | Case 36, Case 227, Case 104 |
| `tests/routes/calendarFile.test.ts` | serves every coming booking of the person as text/calendar, in UTC | Case 231 |
| `tests/routes/calendarFile.test.ts` | with ?b= serves just that booking, and the uid is the same each time | Case 231 |
| `tests/routes/calendarFile.test.ts` | an unknown token is a 404 | Case 426 |
| `tests/routes/calendarFile.test.ts` | a ?b= that is another person\'s booking, or not a booking, is a 404 | Case 175 |
| `tests/routes/calendarFile.test.ts` | a cancelled booking is not served | Case 231 |
| `tests/routes/call.test.ts` | shows the number, the script and the outcomes | Case 43, Case 237 |
| `tests/routes/call.test.ts` | posting Said yes logs a talk and goes to the booking screen | Case 237 |
| `tests/routes/call.test.ts` | I texted logs a text and goes back to the person page | Case 237 |
| `tests/routes/call.test.ts` | a kind that is not offered writes nothing | Case 237 |
| `tests/routes/call.test.ts` | a person who is not new goes to the person page | Case 238 |
| `tests/routes/call.test.ts` | a member with a name signs the script with it | Case 43 |
| `tests/routes/call.test.ts` | before the move it only says where to log the call | Not crossed (spreadsheet or sync) |
| `tests/routes/call.test.ts` | synced logs the call | Not crossed (spreadsheet or sync) |
| `tests/routes/call.test.ts` | mirror answers 403 and writes nothing | Not crossed (spreadsheet or sync) |
| `tests/routes/call.test.ts` | a new person opens the call page; anyone else keeps tel: and sms: | Case 43, Case 44 |
| `tests/routes/callPage.test.ts` | the best call leads, with its spot, its marks and how to reach them | Case 399, Case 405 |
| `tests/routes/callPage.test.ts` | missing contact details are written in red words, never left blank | Case 404, Case 103 |
| `tests/routes/callPage.test.ts` | in a synced group the call log shows and says the workbook keeps Status and Last contact | Not crossed (spreadsheet or sync) |
| `tests/routes/callPage.test.ts` | a viewer cannot open it | Case 172 |
| `tests/routes/doubleSubmit.test.ts` | join: the same person found twice makes one link | Case 455, Case 12 |
| `tests/routes/doubleSubmit.test.ts` | sign-up: the same person and spots twice books once | Case 455, Case 2, Case 24 |
| `tests/routes/doubleSubmit.test.ts` | book: twice is already booked, no second booking | Case 455, Case 24 |
| `tests/routes/doubleSubmit.test.ts` | sheets: Next on the Sheets step only sends the answer on, writes nothing | Case 455, Case 32 |
| `tests/routes/doubleSubmit.test.ts` | take: only builds the tray, writes nothing | Case 455, Case 29 |
| `tests/routes/doubleSubmit.test.ts` | usualdays and dismissnotice | Case 455, Case 311, Case 14 |
| `tests/routes/doubleSubmit.test.ts` | confirm | Case 455, Case 68 |
| `tests/routes/doubleSubmit.test.ts` | cancel, put me back, and the why note | Case 455, Case 69, Case 271 |
| `tests/routes/doubleSubmit.test.ts` | sheets: I already have sheets | Case 455, Case 31 |
| `tests/routes/doubleSubmit.test.ts` | sheets: I need sheets, a pickup and then a drop-off with another count | Case 455, Case 46, Case 241, Case 328 |
| `tests/routes/doubleSubmit.test.ts` | I need more sheets: Send twice makes one ask, and a later different answer still changes it | Case 455, Case 273 |
| `tests/routes/doubleSubmit.test.ts` | after-shift report: Send twice, and the places note twice | Case 455, Case 279, Case 280, Case 82 |
| `tests/routes/doubleSubmit.test.ts` | I'll call them (takerun) | Case 455, Case 264 |
| `tests/routes/doubleSubmit.test.ts` | I can't do it (cantdo) | Case 455, Case 58, Case 257 |
| `tests/routes/doubleSubmit.test.ts` | when and where | Case 455, Case 253 |
| `tests/routes/doubleSubmit.test.ts` | how many sheets I carry | Case 455, Case 254 |
| `tests/routes/doubleSubmit.test.ts` | Done on a run (rundone) | Case 455, Case 255, Case 88 |
| `tests/routes/doubleSubmit.test.ts` | use sheets from my stock (fromstock) | Case 455, Case 332 |
| `tests/routes/doubleSubmit.test.ts` | I got them (gotblank) | Case 455, Case 61 |
| `tests/routes/doubleSubmit.test.ts` | They haven't come (notcome), and They came after all (came) | Case 455, Case 62 |
| `tests/routes/dropOffNote.test.ts` | with the questions open, the Sheets step form posts, so its note goes in the body | Case 181, Case 32 |
| `tests/routes/dropOffNote.test.ts` | Sheets, Check and book, Book and Booked: no address the flow makes carries the note, and the note is saved | Case 181, Case 427, Case 239, Case 184 |
| `tests/routes/dropOffNote.test.ts` | a refused count goes back with the error, the note still typed, and no note in the address | Case 427, Case 449 |
| `tests/routes/dropOffNote.test.ts` | choosing pickup forgets a kept note, and a kept note belongs to its own shift only | Case 427 |
| `tests/routes/dropOffNote.test.ts` | an old link with the note in its address neither shows nor saves it | Case 181 |
| `tests/routes/dropOffNote.test.ts` | picksQuery never writes a note, whatever the picks hold | Case 181 |
| `tests/routes/dropOffNote.test.ts` | pressed twice, Next lands on the same page and writes nothing | Case 455 |
| `tests/routes/dropOffNote.test.ts` | a drop-off still waiting shows the line; once the sheets are in hand, the chip says so and the line goes | Case 118, Case 122 |
| `tests/routes/dropOffNote.test.ts` | a booking made with sheets already in hand shows no drop-off line beside its chip | Case 33, Case 118 |
| `tests/routes/dropOffNote.test.ts` | after a top-up ask, the first answer is not shown as if it were the current one | Case 325, Case 72 |
| `tests/routes/frame.test.ts` | puts the group name before Volunteer HQ | Case 465 |
| `tests/routes/frame.test.ts` | has an Updates menu item pointing at /updates and no What changed | Case 152, Case 467 |
| `tests/routes/frame.test.ts` | keeps Sign out in the footer | Case 465 |
| `tests/routes/frame.test.ts` | gives a long group name a title with the full name | Case 465 |
| `tests/routes/frame.test.ts` | shows the read error and the rows to fix in the status line | Not crossed (spreadsheet or sync) |
| `tests/routes/haveSheets.test.ts` | one POST books the picked shift and lands on You\'re booked | Case 31, Case 38 |
| `tests/routes/haveSheets.test.ts` | saves the same sheets answer as have, then Book on Check and book | Case 31 |
| `tests/routes/haveSheets.test.ts` | a shift taken first books nothing and says so where the volunteer can pick again | Case 22, Case 217, Case 31 |
| `tests/routes/haveSheets.test.ts` | a GET never books, whatever the query says | Case 146 |
| `tests/routes/haveSheets.test.ts` | changing a shift: the Sheets step says what it replaces, and have books the swap | Case 70, Case 31 |
| `tests/routes/haveSheets.test.ts` | asked above the two sheet choices, in the same form, with its own h2 heading and neither radio checked by default (P-6) | Case 36 |
| `tests/routes/haveSheets.test.ts` | the have path saves Yes with no name, and the organizer pairs them | Case 36, Case 31 |
| `tests/routes/haveSheets.test.ts` | unanswered on the have path books as before | Case 36, Case 227, Case 31 |
| `tests/routes/haveSheets.test.ts` | the need path carries the answer to Check and book, shows it once, and saves it | Case 36, Case 32 |
| `tests/routes/haveSheets.test.ts` | Yes on the need path: Check and book shows the answer, asks no name, and a name in the address or the post is ignored | Case 36, Case 32 |
| `tests/routes/haveSheets.test.ts` | with the petition off, or sheets on record, Check and book still asks it | Case 36, Case 33 |
| `tests/routes/haveSheets.test.ts` | the count opens in a form that posts to Next, Enter means Next, and Check and book books | Case 32, Case 450, Case 471 |
| `tests/routes/hiddenPages.test.ts` | exposes frame.hidden and removes hidden pages and the Messages waiting pill from the menu | Case 431, Case 421 |
| `tests/routes/hiddenPages.test.ts` | shown() and hiddenPages() use petition_on as the single source of truth for Petition | Case 186 |
| `tests/routes/hiddenPages.test.ts` | hiding each optional page (pipeline, people, places, messages, petition, updates) redirects its address and sub-pages to /schedule for the whole team | Case 431 |
| `tests/routes/hiddenPages.test.ts` | refuses non-organizers | Case 172, Case 165 |
| `tests/routes/hiddenPages.test.ts` | refuses Schedule, Settings, and unknown pages | Case 186 |
| `tests/routes/hiddenPages.test.ts` | saves hidden_pages or petition_on, flashes an Undo token, and /changes?/undo reverses it | Case 186, Case 462 |
| `tests/routes/hiddenPages.test.ts` | refuses Undo if hidden_pages changed again since, while allowing petition_on to undo independently | Case 186, Case 462 |
| `tests/routes/hiddenPages.test.ts` | Schedule hides TodayBoard pipeline link, Messages for this day, and renders person names as plain text | Case 431 |
| `tests/routes/hiddenPages.test.ts` | Schedule open, Week, Messages, Book, Person, and Runners hide links to hidden pages | Case 431 |
| `tests/routes/hiddenPages.test.ts` | Pipeline, Updates, Refill, and Petition sheets hide links to hidden pages and render plain names | Case 431 |
| `tests/routes/jobLinks.test.ts` | isJobPath, withFrom and jobAction | Not crossed (plumbing) |
| `tests/routes/jobLinks.test.ts` | People: Add, Bring in, Place, and Call and Text for a new person only | Case 203, Case 43 |
| `tests/routes/jobLinks.test.ts` | the person page: Put somewhere and the link message | Case 203 |
| `tests/routes/jobLinks.test.ts` | Schedule: Put someone somewhere and the day rows | Case 203 |
| `tests/routes/jobLinks.test.ts` | Places and a place: Add days and times, Change days, times or spots | Case 203 |
| `tests/routes/jobLinks.test.ts` | Messages: no ask-who-is-free email since the pipeline restructure (2026-12-08) | Case 203 |
| `tests/routes/jobLinks.test.ts` | Who has sheets: plan and handoff keys | Case 203 |
| `tests/routes/jobLinks.test.ts` | Refill has no Ask link (2026-12-10); the week email is not a job (I9) | Case 203, Case 147 |
| `tests/routes/jobLinks.test.ts` | Add a person | Case 183, Case 203 |
| `tests/routes/jobLinks.test.ts` | the call page: an outcome returns to from; Said yes carries from on to Book | Case 183, Case 237 |
| `tests/routes/jobLinks.test.ts` | the link message: its way back is from, or the person | Case 183 |
| `tests/routes/jobLinks.test.ts` | Log a handoff: the load offers from, refusing an outside one | Case 183 |
| `tests/routes/jobLinks.test.ts` | Book: the save returns to from; an outside from falls back; the form keeps from | Case 183, Case 197 |
| `tests/routes/jobLinks.test.ts` | Bring in a list: from rides through the read step and the bring | Case 183, Case 197 |
| `tests/routes/jobLinks.test.ts` | Change days, times or spots returns to from; the form keeps it | Case 183, Case 197 |
| `tests/routes/jobLinks.test.ts` | Refill: Put them here returns to from | Case 183, Case 197 |
| `tests/routes/jobLinks.test.ts` | Log a handoff: the review and the save keep from; the back link is from | Case 183, Case 197 |
| `tests/routes/jobLinks.test.ts` | the collector, the count and the report pages open as jobs | Case 203 |
| `tests/routes/jobLinks.test.ts` | Updates rows about a person carry the stop disc | Case 386 |
| `tests/routes/jobLinks.test.ts` | a run's Call key goes to the call page | Case 43 |
| `tests/routes/join.test.ts` | the page is one field and Continue, with the spec words above it, in both modes | Case 12, Case 13, Case 451 |
| `tests/routes/join.test.ts` | a found, reviewed person is sent to their own link with the first-visit line, by their existing token | Case 12, Case 14 |
| `tests/routes/join.test.ts` | a person with no own link yet gets one made, the way the app makes them | Case 12 |
| `tests/routes/join.test.ts` | the own link greets a first visit, and only a first visit | Case 14 |
| `tests/routes/join.test.ts` | a held person sees the pending words, with no calendar and no sheets, and is not redirected | Case 9 |
| `tests/routes/join.test.ts` | a held person marked reviewed is sent to their own link | Case 9 |
| `tests/routes/join.test.ts` | not found: We couldn\'t find you, with Try again and the Onboarding form link | Case 15, Case 13 |
| `tests/routes/join.test.ts` | Try again returns the find step with what was typed, looks nothing up, and keeps it out of the address | Case 15, Case 181 |
| `tests/routes/join.test.ts` | a moved group with no volunteer sign-up form address points new people to its own sign-up form; a synced one says to ask | Case 13, Case 211 |
| `tests/routes/join.test.ts` | an empty find asks again; an archived person is not found | Case 15, Case 305 |
| `tests/routes/join.test.ts` | two people on one phone: the finder asks for a first name, names no one, and the right name opens that person | Case 16 |
| `tests/routes/join.test.ts` | book-first: a synced group sends a found person without the Onboarding form to their scheduling link, which shows the calendar | Case 18 |
| `tests/routes/join.test.ts` | the sign-up link never creates a person or books a spot, in any mode, whatever is posted (spec 5) | Case 12 |
| `tests/routes/join.test.ts` | the full sign-up form lives at /join/<slug>/new, for a moved group only | Case 17 |
| `tests/routes/join.test.ts` | a mirror group\'s sign-up link is closed | Not crossed (spreadsheet or sync) |
| `tests/routes/join.test.ts` | nothing typed is logged | Case 184 |
| `tests/routes/join.test.ts` | a ticked place has the priority badge and is-priority and the legend shows; an evening filter leaves no priority spot and no legend | Case 27 |
| `tests/routes/join.test.ts` | the sign-up page lists spots with the same filters and count | Case 26, Case 221, Case 17 |
| `tests/routes/join.test.ts` | the Ward filter offers All and each ward with an open spot, and narrows the spots | Case 222 |
| `tests/routes/join.test.ts` | a filter key submits the form: what was typed stays, the filter applies, and nothing typed goes in the address | Case 181, Case 449, Case 26 |
| `tests/routes/join.test.ts` | the filter keys are buttons in the sign-up form, not links, and Enter in a field still signs up | Case 197, Case 450 |
| `tests/routes/join.test.ts` | a filter that matches nothing still leaves one Sign me up key | Case 451, Case 17 |
| `tests/routes/join.test.ts` | a sign-up that fails keeps the checked parts of town and the note | Case 449 |
| `tests/routes/join.test.ts` | a filter keeps a checked spot it hides, as a hidden field | Case 472 |
| `tests/routes/join.test.ts` | with no open spots the page still has one Sign me up key | Case 451, Case 17 |
| `tests/routes/join.test.ts` | after signing up, each spot shows its details and four next steps | Case 213, Case 118, Case 181 |
| `tests/routes/join.test.ts` | only spots with a recent sign-up booking are listed; crafted keys are dropped | Case 213 |
| `tests/routes/join.test.ts` | the result page says the word for its own sign-up, never another person\'s booking | Case 213, Case 118 |
| `tests/routes/join.test.ts` | a later edit does not restart the hour | Case 213 |
| `tests/routes/join.test.ts` | every filter key skips the browser checks, so a filter works before a name is typed | Case 197, Case 449 |
| `tests/routes/join.test.ts` | a filter post with no name and half an email is handled as a filter | Case 197, Case 449 |
| `tests/routes/join.test.ts` | Show more days is a submit key of the form, not a link, and posting it keeps the typed fields and checked spots | Case 197, Case 449, Case 472 |
| `tests/routes/join.test.ts` | two checked spots at the same time: one booked, the other said to be skipped for the clash | Case 23, Case 224 |
| `tests/routes/join.test.ts` | two identical skip notes render without a duplicate key error | Not crossed (plumbing) |
| `tests/routes/join.test.ts` | a full spot is said to be taken by someone else first, and any other refusal gets the neutral sentence | Case 217, Case 213 |
| `tests/routes/join.test.ts` | the first name never goes in the address, and the next page still greets by it | Case 181, Case 213 |
| `tests/routes/join.test.ts` | the moved sign-up saves one sheets answer for every spot picked | Case 17, Case 34 |
| `tests/routes/join.test.ts` | re-booking a spot once cancelled still saves the sheets answer | Case 17 |
| `tests/routes/join.test.ts` | printing is offered only when the group allows it | Case 34 |
| `tests/routes/join.test.ts` | with the petition off the page asks nothing about sheets | Case 186, Case 17 |
| `tests/routes/join.test.ts` | no sheets asked for online in the last hour before the shift; own sheets still book (B2) | Case 35 |
| `tests/routes/join.test.ts` | the form has no address box, and a new person\'s posted address is ignored (Dec 8) | Case 17 |
| `tests/routes/join.test.ts` | a person matched by email gives no address, and a posted one is dropped | Case 17, Case 2 |
| `tests/routes/join.test.ts` | a person matched by phone is treated the same | Case 17, Case 5 |
| `tests/routes/join.test.ts` | What happens next is worded from the answer | Case 34, Case 213 |
| `tests/routes/join.test.ts` | a bad answer or count books nothing | Case 470, Case 17 |
| `tests/routes/join.test.ts` | the form shows the buddy question with no name box (Dom, 2026-12-09), in the sign-up form | Case 36 |
| `tests/routes/join.test.ts` | Yes, No, and no answer; a posted name is ignored | Case 36, Case 227 |
| `tests/routes/join.test.ts` | with no spot booked nothing is saved for it | Case 36, Case 227 |
| `tests/routes/join.test.ts` | an error or a filter keeps the buddy answer | Case 36, Case 449 |
| `tests/routes/legal.test.ts` | links both from the home page, which Google checks before publishing sign-in | Case 185 |
| `tests/routes/legal.test.ts` | names who runs the app and how to reach them on both pages | Case 185 |
| `tests/routes/legal.test.ts` | says what Google sign-in gives the app and points to the Limited Use policy | Case 185 |
| `tests/routes/legal.test.ts` | says how to have information deleted | Case 185 |
| `tests/routes/legal.test.ts` | names the District of Columbia as the governing law | Case 185 |
| `tests/routes/legal.test.ts` | uses no em dash on either page | Case 207 |
| `tests/routes/messagesSteps.test.ts` | takes the four slugs and nothing else | Not crossed (plumbing) |
| `tests/routes/messagesSteps.test.ts` | lists the four steps in order, with the count and who is next | Case 145 |
| `tests/routes/messagesSteps.test.ts` | an empty step says All sent and is not a link; a step with emails is | Case 145, Case 369 |
| `tests/routes/messagesSteps.test.ts` | the next one due soon is amber | Case 372 |
| `tests/routes/messagesSteps.test.ts` | one quiet line holds the other emails, and the top has no keys | Case 145, Case 375 |
| `tests/routes/messagesSteps.test.ts` | Sent today lists my mark with Undo, and Undo puts it back | Case 371 |
| `tests/routes/messagesSteps.test.ts` | Not sending shows only when it holds something, and Bring it back returns the email | Case 370 |
| `tests/routes/messagesSteps.test.ts` | shows the soonest email first, one of n, to the first name | Case 372, Case 373 |
| `tests/routes/messagesSteps.test.ts` | Show all lists every email in the step as a row: due, kind, name, shift, and the keys (checklist S12) | Case 145, Case 373 |
| `tests/routes/messagesSteps.test.ts` | the reminder carries no contact line by default, so nothing waits for Dennis on it | Case 354 |
| `tests/routes/messagesSteps.test.ts` | ?at= of the second shows email 2 of 2 | Case 145 |
| `tests/routes/messagesSteps.test.ts` | Skip for now links to the next email, and the last wraps to the first | Case 369 |
| `tests/routes/messagesSteps.test.ts` | after Skip for now the page says it stays on the list, and nothing is saved | Case 369 |
| `tests/routes/messagesSteps.test.ts` | a stale ?at= shows the first email still waiting (Review Focus 2) | Case 145 |
| `tests/routes/messagesSteps.test.ts` | no email and no phone: says so, and Copy the message is the primary key (Review Focus 1) | Case 142, Case 365 |
| `tests/routes/messagesSteps.test.ts` | no email but a phone: an amber line and Text <first> as the primary key | Case 142, Case 365 |
| `tests/routes/messagesSteps.test.ts` | Sent, next one lands back on the step with the next email, and says where Undo is | Case 371, Case 369 |
| `tests/routes/messagesSteps.test.ts` | from the last email, Sent, next one lands on the one before it | Case 369 |
| `tests/routes/messagesSteps.test.ts` | Don't send this one posts dismiss with the person and the way back | Case 370 |
| `tests/routes/messagesSteps.test.ts` | an empty step says all are sent and offers the next step with emails | Case 369 |
| `tests/routes/messagesSteps.test.ts` | when nothing is left anywhere: You are done for now | Case 369, Case 371 |
| `tests/routes/messagesSteps.test.ts` | two people with email on one shift: the card offers one email together, and Show all has the Bcc fold | Case 148 |
| `tests/routes/messagesSteps.test.ts` | Sent on the place email marks both reminders for that shift | Case 148 |
| `tests/routes/messagesSteps.test.ts` | the together names count only people with an email (spec 5.2) | Case 148 |
| `tests/routes/messagesSteps.test.ts` | with only one person with an email on the shift, no together link | Case 148 |
| `tests/routes/messagesSteps.test.ts` | Or one email together names the people on the shift | Case 148 |
| `tests/routes/messagesSteps.test.ts` | has the copy block for tomorrow | Case 375 |
| `tests/routes/messagesSteps.test.ts` | /messages?only= still shows the one message | Case 145 |
| `tests/routes/messagesSteps.test.ts` | /messages/link still loads | Case 149 |
| `tests/routes/messagesSteps.test.ts` | the layout carries no waiting count for a viewer | Case 421 |
| `tests/routes/messagesSteps.test.ts` | Messages carries a pill with the number waiting, and none at 0 | Case 374 |
| `tests/routes/moreSheets.test.ts` | no general button under Your shifts; card shows button only after delivery and until shift end | Case 72, Case 186 |
| `tests/routes/moreSheets.test.ts` | uses reportEndInstant (start + 3 hours) when end_time is blank | Case 72, Case 321, Case 322, Case 71 |
| `tests/routes/moreSheets.test.ts` | before delivery in a synced group, Change on the shift updates the same Sheet log row | Not crossed (spreadsheet or sync) |
| `tests/routes/moreSheets.test.ts` | with no shift query value, redirects back to the Volunteer Scheduling Page | Case 72 |
| `tests/routes/moreSheets.test.ts` | returns 404 when petition off, mirror, unknown shift, other person shift, cancelled, before delivery, or after end (GET and POST) | Case 72, Case 175, Case 186 |
| `tests/routes/moreSheets.test.ts` | D2b & N7: heading, subline, address on file, missing address line, optional box, and same-day notice | Case 45, Case 275 |
| `tests/routes/moreSheets.test.ts` | Send with no count, or no way, says what is missing and keeps typed values | Case 449, Case 72 |
| `tests/routes/moreSheets.test.ts` | D2c: Send saves the ask tied to the chosen shift and shows exact thanks lines (future and same-day) | Case 273, Case 239 |
| `tests/routes/moreSheets.test.ts` | links to next booked shift at #shift-... before delivery, /more?shift=... after delivery, names the shift day, and hides when no next shift is booked | Case 287 |
| `tests/routes/offersOnce.test.ts` | the layout and the step page share one computation | Not crossed (plumbing) |
| `tests/routes/offersOnce.test.ts` | the layout and the step home share one computation | Not crossed (plumbing) |
| `tests/routes/offersOnce.test.ts` | each request computes its own | Not crossed (plumbing) |
| `tests/routes/offersOnce.test.ts` | leaves the page up with no pill, and logs only the kind of error | Case 208, Case 184 |
| `tests/routes/openBoard.test.ts` | a grid of places by day, priority first, each spot saying who could go in words | Case 158, Case 408 |
| `tests/routes/openBoard.test.ts` | shows ★ for Priority data and ◆ for Places Priority | Case 408 |
| `tests/routes/ownLink.test.ts` | with no query: the calendar, the line above it, the step bar, and no tray | Case 25, Case 26, Case 451 |
| `tests/routes/ownLink.test.ts` | a second pick in the query is ignored so only one shift is picked, with its card, date tile, remove link and Continue booking | Case 29, Case 30, Case 457 |
| `tests/routes/ownLink.test.ts` | P-3: Pick this shift links to the picked shift anchor, target row has id and tabindex=-1 when picked, and day panel does not block fragment scroll | Case 458 |
| `tests/routes/ownLink.test.ts` | P-5: when a shift is picked, Continue booking is the single primary even when a report and I got them are due | Case 30, Case 225, Case 451 |
| `tests/routes/ownLink.test.ts` | with a day open the tray under the sheet is marked hidden on a phone, and the sheet renders the tray card and is not modal (final review M7, D10) | Case 202, Case 457 |
| `tests/routes/ownLink.test.ts` | a pick that is not open, or repeated, is dropped | Case 24, Case 29 |
| `tests/routes/ownLink.test.ts` | a day shows its shifts as rows: open, picked, and the same time as a pick | Case 25, Case 202 |
| `tests/routes/ownLink.test.ts` | a bad day or swap is dropped without a word | Case 25, Case 272 |
| `tests/routes/ownLink.test.ts` | a GET never writes, whatever the query says | Case 146 |
| `tests/routes/ownLink.test.ts` | a person with no sheets has the Sheets step; Check and book without an answer falls back to Sheets | Case 31, Case 32 |
| `tests/routes/ownLink.test.ts` | P-7 & P-8: SheetsStep uses plural copy for several shifts and quotes the live Volunteer Scheduling Page button word for word | Case 31, Case 32, Case 207 |
| `tests/routes/ownLink.test.ts` | I need sheets asks the count and how, with 4 in grey | Case 32, Case 449, Case 471 |
| `tests/routes/ownLink.test.ts` | a count over 500 is no answer: the count question shows again | Case 470 |
| `tests/routes/ownLink.test.ts` | B4: Next with the count box empty says "How many sheets? Type a number." under the box, from the server | Case 449 |
| `tests/routes/ownLink.test.ts` | I already have sheets is a POST to Book, not a link (S2-9) | Case 31, Case 146 |
| `tests/routes/ownLink.test.ts` | a person with sheets on record skips the Sheets step | Case 33 |
| `tests/routes/ownLink.test.ts` | with the petition off there is no Sheets step | Case 31, Case 186 |
| `tests/routes/ownLink.test.ts` | Book books one pick, goes to the Booked screen, and Book your next shift lets them book a second | Case 29, Case 38 |
| `tests/routes/ownLink.test.ts` | Book saves the sheets answer on each new booking | Case 32 |
| `tests/routes/ownLink.test.ts` | Book with the sheets question unanswered goes back to it and books nothing | Case 31, Case 32 |
| `tests/routes/ownLink.test.ts` | someone who already holds sheets is not asked again, and the new booking says Has sheets | Case 33, Case 120 |
| `tests/routes/ownLink.test.ts` | someone who holds sheets and has an open ask is not stamped Has sheets: every booking reads on the way | Case 33, Case 120 |
| `tests/routes/ownLink.test.ts` | a double press says the shifts are already booked, never not open | Case 24, Case 455 |
| `tests/routes/ownLink.test.ts` | a booking shows with Change to a different shift and I can\'t make it; the area says Book an additional shift | Case 36, Case 69, Case 70, Case 207 |
| `tests/routes/ownLink.test.ts` | changing a shift: Pick your new shift, and a pick goes straight to Check and book | Case 70 |
| `tests/routes/ownLink.test.ts` | a synced group: no Change to another shift, and book-first: no Onboarding form gate on the booking area | Case 18 |
| `tests/routes/ownLink.test.ts` | a "have" answer counts for the person: both cards read in hand, and the Booked screen carries the tag | Case 33, Case 118 |
| `tests/routes/ownLink.test.ts` | a shift needing sheets stays Tentative beside a later "have" booking (R-e) | Case 118, Case 122 |
| `tests/routes/ownLink.test.ts` | a cancelled "have" booking does not skip the Sheets step or tag a new booking as sheets in hand | Case 33 |
| `tests/routes/ownLink.test.ts` | a booking with no plan of its own reads in hand when the person said have on another booking | Case 33 |
| `tests/routes/ownLink.test.ts` | a "have" answer followed by an open ask reads on the way for every booking | Case 33 |
| `tests/routes/ownLink.test.ts` | one done delivery turns both coming bookings to in hand | Case 122 |
| `tests/routes/ownLink.test.ts` | a done delivery turns the tag to in hand; the petition off reads Booked | Case 118, Case 186 |
| `tests/routes/ownLink.test.ts` | Back and Change from Check and book carry a valid answer and show no error | Case 32, Case 449 |
| `tests/routes/ownLink.test.ts` | the Sheets step suggests 4 in grey, shows N7 drop-off details, and saves instructions through booking | Case 45, Case 181, Case 239, Case 427, Case 471 |
| `tests/routes/ownLink.test.ts` | a swap for a person with no sheets on record goes to the Sheets step and books with the plan | Case 32, Case 70 |
| `tests/routes/ownLink.test.ts` | a double press of Book on a swap lands on the Booked screen and says already booked | Case 24, Case 70, Case 455 |
| `tests/routes/ownLink.test.ts` | the Booked screen drops the Before your shift checklist | Case 207, Case 228 |
| `tests/routes/ownLink.test.ts` | Add to Google Calendar is the one primary key, Apple/Outlook downloads the invite file, and Book your next shift waits | Case 38, Case 196, Case 229, Case 230, Case 448, Case 451 |
| `tests/routes/ownLink.test.ts` | several bookings in done show one Google Calendar button per shift in date order, with day labels and "shifts" wording | Case 229, Case 230, Case 451 |
| `tests/routes/ownLink.test.ts` | after the file is taken (got=1) the page starts the download, says so, and Book your next shift is primary | Case 230, Case 451 |
| `tests/routes/ownLink.test.ts` | after the file is taken (got=1) for several shifts the notice says "shifts" | Case 230 |
| `tests/routes/ownLink.test.ts` | the calendar link names the booking just booked, and the got link keeps the screen | Case 230 |
| `tests/routes/ownLink.test.ts` | got=1 with no new booking is the ordinary page, no download | Case 146, Case 230 |
| `tests/routes/ownLink.test.ts` | the Booked screen shows the sheets answer just saved (spec 4.3), and nothing for "I already have sheets" | Case 31, Case 32, Case 38 |
| `tests/routes/ownLink.test.ts` | the block shows the chips, ticks what is on file, and has no primary key of its own | Case 103, Case 197, Case 451 |
| `tests/routes/ownLink.test.ts` | a person with no usual days is asked to pick them | Case 103 |
| `tests/routes/ownLink.test.ts` | Save writes the chips as the workbook holds them and comes back to the block with a Saved indicator | Case 103, Case 457 |
| `tests/routes/ownLink.test.ts` | a link that is off saves nothing | Case 178 |
| `tests/routes/ownLink.test.ts` | only open-spot rows are priority rows | Case 27 |
| `tests/routes/ownLink.test.ts` | a priority row leads the day; the rest keep start, then place | Case 27 |
| `tests/routes/ownLink.test.ts` | a picked priority spot keeps its star and place | Case 27 |
| `tests/routes/ownLink.test.ts` | a ticked place: first in its day, priority-badge before <strong>, is-priority on row, legend above calendar and day | Case 27, Case 220, Case 223 |
| `tests/routes/ownLink.test.ts` | a picked priority row has both is-picked and is-priority and keeps priority-badge | Case 27 |
| `tests/routes/ownLink.test.ts` | a clashing priority row has both is-clash and is-priority and keeps priority-badge | Case 23, Case 27 |
| `tests/routes/ownLink.test.ts` | full and mine rows at a Priority-ticked place have neither is-priority nor priority-badge | Case 27, Case 221 |
| `tests/routes/ownLink.test.ts` | non-dayPanel screens (Your shifts, Check and book, Booked) have zero is-priority and zero priority-badge | Case 27 |
| `tests/routes/ownLink.test.ts` | a day with no priority spot has the checkbox in the day panel and no .pri-legend or is-priority rows | Case 27, Case 223 |
| `tests/routes/ownLink.test.ts` | a Priority data star alone shows nothing to the volunteer | Case 28 |
| `tests/routes/ownLink.test.ts` | a place to be confirmed at a ticked place renders priority-badge before <span class="tag tbc"> | Case 27, Case 316 |
| `tests/routes/ownLink.test.ts` | the filters sit at the top in the order time, ward (no Day filter, no Priority button); old days= links still load | Case 26, Case 222, Case 223, Case 467 |
| `tests/routes/ownLink.test.ts` | a ward narrows the calendar and the day, and works from the address alone | Case 222 |
| `tests/routes/ownLink.test.ts` | the ward combines with time, and every link keeps the filters on | Case 26, Case 222, Case 223 |
| `tests/routes/ownLink.test.ts` | D1, D2, D2b+D3, D6, D8: priority checkbox sits at the top of dayPanel above the ordinal heading, swaps legend when pri=1, and keeps scroll with data-sveltekit-reset="false" | Case 223, Case 457 |
| `tests/routes/personLinks.test.ts` | an organizer makes the link, sees it on the person page, and writes the message with it | Case 178 |
| `tests/routes/personLinks.test.ts` | a viewer cannot make a link, and a mirror group has none | Case 172, Case 178 |
| `tests/routes/personLinks.test.ts` | the shift says how full it is and names nobody else | Case 176, Case 221 |
| `tests/routes/personLinks.test.ts` | the first one here sees the spot count instead of a special message | Case 176, Case 221 |
| `tests/routes/personLinks.test.ts` | a swapped spot is left out of the list; a real cancel still shows as Can\'t make it | Case 70, Case 118 |
| `tests/routes/personLinks.test.ts` | a pick that filled up is named and extra picks are ignored (one shift per booking) | Case 29, Case 217 |
| `tests/routes/personLinks.test.ts` | a full pick is named; any other closed pick gets the neutral sentence | Case 217 |
| `tests/routes/personLinks.test.ts` | Book with nothing picked goes back to the calendar | Case 29 |
| `tests/routes/personLinks.test.ts` | none open books nothing and says so | Case 217 |
| `tests/routes/personLinks.test.ts` | a shift at the same time as a held one says so, with no Pick key | Case 23 |
| `tests/routes/personLinks.test.ts` | a shift at the same time as an already-booked shift is skipped | Case 23 |
| `tests/routes/personLinks.test.ts` | swap releases the old spot only when a new one is booked | Case 70, Case 175 |
| `tests/routes/personLinks.test.ts` | a new spot may overlap the spot being swapped out | Case 70 |
| `tests/routes/personLinks.test.ts` | Can't make it offers I want a different shift instead | Case 69, Case 70 |
| `tests/routes/personLinks.test.ts` | after cancelling, See open shifts sits beside I changed my mind, don't cancel | Case 271 |
| `tests/routes/personLinks.test.ts` | a second cancel on an already cancelled booking goes to the done page with no error | Case 69, Case 455 |
| `tests/routes/personLinks.test.ts` | a synced link shows no Change to another shift and ignores swap | Not crossed (spreadsheet or sync) |
| `tests/routes/personLinks.test.ts` | a booked shift within 48 hours shows no I\'ll be there, and there is no None of these work panel | Not crossed (spreadsheet or sync) |
| `tests/routes/personLinks.test.ts` | a live link is not found, and no action reads or writes | Not crossed (spreadsheet or sync) |
| `tests/routes/personLinks.test.ts` | a saved phone that is not ten digits is not given a country code | Case 436, Case 466 |
| `tests/routes/personLinks.test.ts` | a turned-off own link shows the group, Call, Message and Email keys with the saved contact | Case 425, Case 451, Case 466 |
| `tests/routes/personLinks.test.ts` | the contact email is encoded in the mailto link, so it cannot add headers | Case 428 |
| `tests/routes/personLinks.test.ts` | before the move over, a turned-off link offers the sign-up page alone | Not crossed (spreadsheet or sync) |
| `tests/routes/personLinks.test.ts` | a turned-off link with no contact saved says Ask your organizer for a new link | Case 425 |
| `tests/routes/personLinks.test.ts` | an unknown link says We could not find this link and shows no contact | Case 426 |
| `tests/routes/personLinks.test.ts` | a turned-off link keeps its other pages off too | Case 425 |
| `tests/routes/personLinks.test.ts` | the old When are you free address sends anyone to the sign-up link | Case 467 |
| `tests/routes/personLinks.test.ts` | from a scheduling link, it sends the volunteer to My usual days on their page | Case 467 |
| `tests/routes/personLinks.test.ts` | a synced group redirects too; an unknown address is not open | Case 467 |
| `tests/routes/personLinks.test.ts` | a shift posted from another page goes in the picked tray, and nothing is booked (4.3) | Case 29, Case 146 |
| `tests/routes/personLinks.test.ts` | Change opens the booking sheets screen: the two choices, then the count and the way to get them | Case 31, Case 32, Case 451 |
| `tests/routes/personLinks.test.ts` | the screen opens on the answer the booking has | Case 32 |
| `tests/routes/personLinks.test.ts` | Save on I need sheets saves the count and the way, then thanks on the scheduling page | Case 32, Case 46 |
| `tests/routes/personLinks.test.ts` | the thanks speaks only for the shift changed, not the other shifts (audit A2, 2026-12-09) | Case 32 |
| `tests/routes/personLinks.test.ts` | Save with no count or no way says what is missing and keeps what was typed | Case 449, Case 471 |
| `tests/routes/personLinks.test.ts` | I already have sheets saves have at once, then thanks on the scheduling page | Case 31 |
| `tests/routes/personLinks.test.ts` | B9 (2026-12-12): a need-sheets booking offers no I actually don\'t need sheets on the scheduling page | Case 48 |
| `tests/routes/personLinks.test.ts` | have sheets shows I actually need sheets, a link that opens the count and the way | Case 32, Case 117 |
| `tests/routes/personLinks.test.ts` | a booking with no plan asks Do you have sheets for this shift? | Case 31, Case 32 |
| `tests/routes/personLinks.test.ts` | the way back chosen before stays: the report asks it | Case 47 |
| `tests/routes/personLinks.test.ts` | another person's booking key is refused | Case 175 |
| `tests/routes/personLinks.test.ts` | synced: I already have sheets writes no Sheet log row and moves Tentative to Confirmed with sheets (V5) | Not crossed (spreadsheet or sync) |
| `tests/routes/personLinks.test.ts` | mirror: the sheets page is not found | Not crossed (spreadsheet or sync) |
| `tests/routes/personLinks.test.ts` | the petition off: the sheets page is not found | Case 186 |
| `tests/routes/personLinks.test.ts` | the page shows no other volunteer's name | Case 176 |
| `tests/routes/personLinks.test.ts` | the own link opens with the band once the shift ends on its own day, until a report is sent | Case 278 |
| `tests/routes/personLinks.test.ts` | a shift with no end time shows the band 3 hours after start on its own day | Case 278, Case 322 |
| `tests/routes/personLinks.test.ts` | a page opened before the Shifts row got its ID still works after the read re-keys the booking | Not crossed (spreadsheet or sync) |
| `tests/routes/personLinks.test.ts` | Your shift (Did you go with the signed sheets), The place, Check and send, then Thanks, in the mockup words (B17) | Case 75, Case 78, Case 79, Case 279, Case 280, Case 451 |
| `tests/routes/personLinks.test.ts` | the place fields are in the page for every answer, labelled, so the reveal needs no JavaScript (B17) | Case 197 |
| `tests/routes/personLinks.test.ts` | I petitioned somewhere else: the Places list, a typed place, validation, Check and send, and what Send writes (B17) | Case 77, Case 197 |
| `tests/routes/personLinks.test.ts` | I petitioned somewhere else with a listed place and a typed one: both on Check and send | Case 77 |
| `tests/routes/personLinks.test.ts` | an address from before the change, with "at a different time", asks Did you go again | Case 75, Case 446 |
| `tests/routes/personLinks.test.ts` | opening any step writes nothing; only Send does | Case 146, Case 280 |
| `tests/routes/personLinks.test.ts` | No, I couldn't make it: two steps, the signature questions skipped, then Thanks | Case 76, Case 281 |
| `tests/routes/personLinks.test.ts` | no blank-sheets question, even with another booking ahead (pipeline restructure, 2026-12-08): count and way back only | Case 79, Case 279 |
| `tests/routes/personLinks.test.ts` | 1.6 & P-9: Thanks screen More sheets button names next booked shift (top-up if delivered, else scheduling page anchor) and hides with none | Case 287 |
| `tests/routes/personLinks.test.ts` | Send pressed twice saves once, and Back after Send shows Thanks again | Case 455, Case 456 |
| `tests/routes/personLinks.test.ts` | a tampered address: answers out of range read as unanswered, a step past the gap falls back, Send writes nothing | Case 175, Case 446 |
| `tests/routes/personLinks.test.ts` | Know a good place to petition? saves under Thanks, and only once the report is sent | Case 82 |
| `tests/routes/personLinks.test.ts` | Send before the shift ends is refused with its words; a locked report is read only | Case 74, Case 83 |
| `tests/routes/personLinks.test.ts` | the petition off: Your shift asks only Did you go, then The place | Case 75, Case 186 |
| `tests/routes/personLinks.test.ts` | synced: Send queues the count for Signatures reported, and Status Went | Not crossed (spreadsheet or sync) |
| `tests/routes/personLinks.test.ts` | mirror: the follow-up is not found | Not crossed (spreadsheet or sync) |
| `tests/routes/personLinks.test.ts` | fix round 1: a count of 0 leaves the count line out of Thanks; each choice group is named by its question | Case 279 |
| `tests/routes/personLinks.test.ts` | no screen shows another volunteer | Case 176 |
| `tests/routes/personLinks.test.ts` | the switch: Volunteer shifts or Sheet runs with the count, for a runner only | Case 56, Case 66, Case 176 |
| `tests/routes/personLinks.test.ts` | Sheet runs: what you carry, the amber band and the run calendar, a run with Call, Text, When and where, Done | Case 250, Case 453 |
| `tests/routes/personLinks.test.ts` | a day opens as a sheet over the calendar on a phone, and Close goes back | Case 56, Case 202 |
| `tests/routes/personLinks.test.ts` | When and where: Save, then it reads as a line with Change, and the runner knows of the run | Case 253, Case 464 |
| `tests/routes/personLinks.test.ts` | How many sheets do you have: Update makes the ledger say what was typed | Case 123, Case 254 |
| `tests/routes/personLinks.test.ts` | Done on a drop-off asks the count with the plan filled in, logs it, and takes the sheets off the stock | Case 255, Case 451, Case 455 |
| `tests/routes/personLinks.test.ts` | Done on a run given to someone else is refused and saves nothing | Case 57, Case 255 |
| `tests/routes/personLinks.test.ts` | an asked run: dashed, I'll call them, then it is Casey's; Done asks the signed sheets only (B3) | Case 66, Case 88, Case 255, Case 264 |
| `tests/routes/personLinks.test.ts` | blank sheets back read as blank, and Done puts them in the runner stock, never signed custody (F1 fix I1) | Case 123, Case 255 |
| `tests/routes/personLinks.test.ts` | a run from last month is Still to do above the calendar, and can be finished and given back (review I1, M1) | Case 58, Case 66, Case 250, Case 257, Case 264 |
| `tests/routes/personLinks.test.ts` | with the pool off an unassigned run shows to no runner and cannot be taken | Case 66, Case 264 |
| `tests/routes/personLinks.test.ts` | I can't do it hands the run back to the organizer who gave it, by name | Case 58, Case 257, Case 464 |
| `tests/routes/personLinks.test.ts` | a called-off delivery shows on Sheet runs with no keys | Case 336 |
| `tests/routes/personLinks.test.ts` | a picked shift leads, else report due, then I got them, then the open spots; Sheet runs has no filled key | Case 225, Case 451 |
| `tests/routes/personLinks.test.ts` | a short run names the Petition Keeper | Case 251 |
| `tests/routes/personLinks.test.ts` | a stock never logged is left empty, never a negative count | Case 333 |
| `tests/routes/personLinks.test.ts` | Use sheets from my stock is on Sheet runs, for the runner's own shift | Case 56, Case 332 |
| `tests/routes/personLinks.test.ts` | Your sheets (G14): the giver, the badge, I got them; They haven't come from the run's date on | Case 61, Case 62, Case 451 |
| `tests/routes/personLinks.test.ts` | Your sheets is not on a synced link, and its keys answer 404 | Not crossed (spreadsheet or sync) |
| `tests/routes/personLinks.test.ts` | the old runner link goes to the runner's own link | Case 56, Case 180 |
| `tests/routes/personLinks.test.ts` | an old runner link never leads to a later runner of the same run (C1) | Case 180 |
| `tests/routes/personLinks.test.ts` | New link also stops the runner links, and an old runner link never makes an own link (red team) | Case 178, Case 180 |
| `tests/routes/personLinks.test.ts` | a recommendation is an item on Updates, and its keys work (G18) | Case 265 |
| `tests/routes/personLinks.test.ts` | M16: Your sheets sits above Your shifts, banded, with the giver line and the sheet badge | Case 61 |
| `tests/routes/personLinks.test.ts` | M17: after They haven't come, one thank-you with the giver and the day, and the page returns to that row | Case 62 |
| `tests/routes/personLinks.test.ts` | B15: the shift card stops saying Needs a drop-off once a runner is named, and reads in hand after I got them | Case 61, Case 118, Case 261 |
| `tests/routes/personLinks.test.ts` | the Updates item for sheets that have not come names the shift | Case 62 |
| `tests/routes/personLinks.test.ts` | synced and mirror own links show no Sheet runs, and no run action reaches a run | Not crossed (spreadsheet or sync) |
| `tests/routes/personLinks.test.ts` | Bug 1: a new open Shifts row with no hidden ID appears on /v/[token] right after a single runRead | Not crossed (spreadsheet or sync) |
| `tests/routes/personLinks.test.ts` | Bug 2 part 1: pre-check declines a filled single row with JUST_TAKEN, picks another open row when present, and falls back when sheet is unreachable | Not crossed (spreadsheet or sync) |
| `tests/routes/personLinks.test.ts` | Bug 2 part 2: when a held write is dropped by a read, Updates, Problems, and /v/[token] surface it and dismiss works without writing on GET | Not crossed (spreadsheet or sync) |
| `tests/routes/petitionStages.test.ts` | a column per Sheet log stage in the workbook's words; read-only before the move | Not crossed (spreadsheet or sync) |
| `tests/routes/petitionStages.test.ts` | listed on Who has sheets, after shifts, by way back | Case 87, Case 161 |
| `tests/routes/pipeline.test.ts` | the Pipeline tab shows for organizers after Schedule | Case 172, Case 390 |
| `tests/routes/pipeline.test.ts` | seven stops in order, each named | Case 390 |
| `tests/routes/pipeline.test.ts` | an open stop shows its people, paper, gaps, three longest waits and N more | Case 390, Case 393 |
| `tests/routes/pipeline.test.ts` | the stop key names why people are late, with how many (D2) | Case 393 |
| `tests/routes/pipeline.test.ts` | a dropdown row that needs a giver carries its key; other rows carry none | Case 390, Case 396 |
| `tests/routes/pipeline.test.ts` | the loop line and the closing line read as the spec | Case 186, Case 390, Case 393 |
| `tests/routes/pipeline.test.ts` | the open stop is pressed in; with the petition off the default is the stop with most late, else 2 | Case 186, Case 390 |
| `tests/routes/pipeline.test.ts` | a job saved from the Pipeline without script returns to /pipeline?stop=n | Case 183, Case 203, Case 459 |
| `tests/routes/pipeline.test.ts` | mirror: no keys; each row says Change it in the workbook | Not crossed (spreadsheet or sync) |
| `tests/routes/pipeline.test.ts` | each key reads its next line in lowercase and has a Who is here toggle (D1, D6) | Case 390 |
| `tests/routes/pipeline.test.ts` | stop 2 shows the board, not rows; its dropdown rows carry the sheet badge (P9, spec 8.1) | Case 390, Case 396 |
| `tests/routes/pipeline.test.ts` | a viewer cannot open the pipeline | Case 172 |
| `tests/routes/pipeline.test.ts` | the late row first, its badge, the red reason under the bar, the sort note | Case 155, Case 390, Case 396 |
| `tests/routes/pipeline.test.ts` | own sheets: the green-edged badge and the green line (M8) | Case 31, Case 390 |
| `tests/routes/pipeline.test.ts` | the rows under the cards carry the sheet badge: paper, a large number, never red (M2) | Case 390, Case 453 |
| `tests/routes/pipeline.test.ts` | a count only the volunteer gave is limonite in stop 2's dropdown, never red (M2) | Case 390, Case 453 |
| `tests/routes/pipeline.test.ts` | stop 1 says longest wait first (M10) | Case 390 |
| `tests/routes/pipeline.test.ts` | row keys keep the view and name the row, so the save comes back to it | Case 463 |
| `tests/routes/pipeline.test.ts` | the move line shows where the row was, with Go to | Case 206 |
| `tests/routes/pipeline.test.ts` | a row that stays shows the line inside it | Case 206 |
| `tests/routes/pipeline.test.ts` | the toast at the top leaves the move line to the row on the Pipeline | Case 206 |
| `tests/routes/pipeline.test.ts` | "Yes, Hollis has 20" names the move | Case 206, Case 244 |
| `tests/routes/pipeline.test.ts` | the station's Next sentence and late count use the body size | Case 198 |
| `tests/routes/pipeline.test.ts` | a member with no saved view gets Highlights, with no stop key | Case 154 |
| `tests/routes/pipeline.test.ts` | Highlights' sentences match spec 8.3 for the seeded cards | Case 154, Case 156, Case 451 |
| `tests/routes/pipeline.test.ts` | Show me the first one: one card per page, Skip, then That\'s all of them | Case 154 |
| `tests/routes/pipeline.test.ts` | ?view=board saves board and says so; the next visit opens there with no Saved line | Case 391 |
| `tests/routes/pipeline.test.ts` | switching back to the view it opened on saves it with no Saved line | Case 391 |
| `tests/routes/pipeline.test.ts` | every stop: the key counts cards, the three columns, Whose runs, and the line pointing to stops 1, 3 and 7 | Case 390, Case 396 |
| `tests/routes/pipeline.test.ts` | Whose runs shows one runner\'s cards | Case 396 |
| `tests/routes/pipeline.test.ts` | ?stop=1 shows today\'s rows and no board | Case 390 |
| `tests/routes/pipeline.test.ts` | ?stop=3 and ?stop=7 show their cards, then their rows | Case 390, Case 396 |
| `tests/routes/pipeline.test.ts` | with the petition off the page shows today\'s rows only | Case 186, Case 390 |
| `tests/routes/pipeline.test.ts` | a card action works without script: it saves and returns to the page it came from | Case 183, Case 197, Case 204, Case 396 |
| `tests/routes/pipeline.test.ts` | the card draws its actions as forms: Give it to opens the runners with their load | Case 197, Case 246, Case 396 |
| `tests/routes/pipeline.test.ts` | no link that carries ?view= is preloaded on hover, since its load saves the view (I1) | Case 391 |
| `tests/routes/pipeline.test.ts` | the page\'s own links carry where the visit opened, so switching back says nothing (M1) | Case 391 |
| `tests/routes/pipeline.test.ts` | This week and Everyone keep Whose runs (M5) | Case 396 |
| `tests/routes/pipeline.test.ts` | a card from another group is refused and nothing changes (M3) | Case 174 |
| `tests/routes/pipeline.test.ts` | a viewer gets 403 on a board action, and a signed-out post goes to sign in (M3) | Case 165, Case 172 |
| `tests/routes/pipeline.test.ts` | with the petition off a board action is refused and nothing changes (M4) | Case 186 |
| `tests/routes/pipeline.test.ts` | mirror with the petition on: the board is read only, and the rows at 3 and 7 say Change it in the workbook (M2, spec 9) | Not crossed (spreadsheet or sync) |
| `tests/routes/pipeline.test.ts` | in a synced group a run card carries no run actions | Not crossed (spreadsheet or sync) |
| `tests/routes/pipelineDropdowns.test.ts` | on arrival the current stop is pressed and every dropdown is closed (W1) | Case 390 |
| `tests/routes/pipelineDropdowns.test.ts` | the To fix box: a bold heading, the reasons, and Show the N, each on its own line (M1) | Case 390, Case 393 |
| `tests/routes/pipelineDropdowns.test.ts` | stop 1 rows: the sign-up date and a red reason, not a grey wait (M2) | Case 393 |
| `tests/routes/pipelineDropdowns.test.ts` | stop 3 rows: the giver badge and the drop, red when late (M3) | Case 390, Case 393 |
| `tests/routes/pipelineDropdowns.test.ts` | stop 5: the split, and a reported row with "?" and Choose who picks up (M5) | Case 87, Case 393 |
| `tests/routes/pipelineDropdowns.test.ts` | stop 5: with older reports owed, the "?" row still shows in the dropdown (M5) | Case 393 |
| `tests/routes/pipelineDropdowns.test.ts` | stop 6 rows: the collector badge and who picks up when (M4) | Case 390 |
| `tests/routes/pipelineDropdowns.test.ts` | one person reads in the singular (B8) | Case 207, Case 390 |
| `tests/routes/pipelineDropdowns.test.ts` | stop 7 says booking again takes a person back to 2, and when they leave the line (M6) | Case 394, Case 395 |
| `tests/routes/pipelineDropdowns.test.ts` | stop 7 counts signatures as Home does, and names sheets back only when some were counted | Case 97, Case 303, Case 393 |
| `tests/routes/pipelineDropdowns.test.ts` | stop 7 counts a stack once, at its verified count over its counted and reported ones (L-18) | Case 97 |
| `tests/routes/pipelineDropdowns.test.ts` | stackSignatures: each stack once, at verified, else counted, else reported; a booking on no stack counts its own | Case 97 |
| `tests/routes/pipelineDropdowns.test.ts` | a booking with no stage typed counts its report; staged counts add all three | Case 97 |
| `tests/routes/placeWard.test.ts` | reads the ward and the part of town as two fields | Case 110, Case 192, Case 442 |
| `tests/routes/placeWard.test.ts` | shows Ward 1 to Ward 8 and a none choice, with the saved ward and part of town checked | Case 110, Case 192, Case 442 |
| `tests/routes/placeWard.test.ts` | adding a place saves the ward to the Area and the part of town to the Quadrant | Case 110 |
| `tests/routes/placeWard.test.ts` | changing a place saves a new ward, keeps the part of town, and the page shows both | Case 110 |
| `tests/routes/placeWard.test.ts` | no ward chosen keeps an older Area that names no ward | Case 110 |
| `tests/routes/placesKind.test.ts` | all is the default and lists both kinds | Case 315 |
| `tests/routes/placesKind.test.ts` | events shows only one-time events | Case 315 |
| `tests/routes/placesKind.test.ts` | places shows only regular places | Case 315 |
| `tests/routes/placesKind.test.ts` | an unknown kind falls back to all | Case 315, Case 467 |
| `tests/routes/placesKind.test.ts` | the page draws the three tabs and keeps the kind when searching | Case 315 |
| `tests/routes/placesKind.test.ts` | a search with no match in this kind says so | Case 315 |
| `tests/routes/round2Pages.test.ts` | the sheets page, its have and need saves, the cant page and its actions, the more page and send, and I\'ll be there | Case 71, Case 72 |
| `tests/routes/round2Pages.test.ts` | a booking that is not theirs still says not found | Case 175 |
| `tests/routes/round2Pages.test.ts` | before the start the pages work as before | Case 71 |
| `tests/routes/round2Pages.test.ts` | the day row shows the two ways, with a call and a text link, and Pick this shift | Case 35 |
| `tests/routes/round2Pages.test.ts` | more than an hour ahead, or with the petition off, the row is plain | Case 35, Case 186 |
| `tests/routes/round2Pages.test.ts` | the Sheets step swaps I need sheets for the call card; I already have sheets still books | Case 31, Case 35, Case 226 |
| `tests/routes/round2Pages.test.ts` | the server refuses a need answer from a stale page, and writes nothing | Case 35 |
| `tests/routes/round2Pages.test.ts` | a booked shift within the hour: I actually need sheets shows the call card and the need save is refused | Case 35 |
| `tests/routes/round2Pages.test.ts` | the footer names the email, text and call links, each a real link | Case 466 |
| `tests/routes/round2Pages.test.ts` | the call card is two plain links, so it needs no script | Case 35, Case 197 |
| `tests/routes/settingsQuestions.test.ts` | the next shift with short names only, the first name to call, today and now | Case 164, Case 437 |
| `tests/routes/settingsQuestions.test.ts` | the next private event is its own field, never the shift a viewer sees | Case 109, Case 164 |
| `tests/routes/settingsQuestions.test.ts` | the signature count is the one the Petition page shows | Case 164 |
| `tests/routes/settingsQuestions.test.ts` | runners load with the petition off, so question 8 still shows them | Case 164, Case 186 |
| `tests/routes/settingsQuestions.test.ts` | with no shifts ahead the preview says so instead of making one up | Case 164 |
| `tests/routes/settingsQuestions.test.ts` | eight numbered questions, a jump bar to each, and a preview beside each | Case 164 |
| `tests/routes/settingsQuestions.test.ts` | question 1: a switch for each hideable page; Schedule and Settings locked on | Case 186 |
| `tests/routes/settingsQuestions.test.ts` | the previews draw the group\'s data: the viewer\'s next shift, and the call script with your name | Case 43, Case 164, Case 421, Case 422 |
| `tests/routes/settingsQuestions.test.ts` | the reach preview reads the saved contact, as the turned-off page does | Case 164, Case 425, Case 466 |
| `tests/routes/settingsQuestions.test.ts` | every form action is reachable in the state that offers it, with its field names | Case 19, Case 34, Case 109, Case 111, Case 127, Case 171, Case 186, Case 187 |
| `tests/routes/settingsQuestions.test.ts` | a group with no workbook is offered both ways to start, and no move over | Not crossed (spreadsheet or sync) |
| `tests/routes/setupFormJob.test.ts` | with no form link: the row says to add it, and offers no booking | Case 18, Case 214 |
| `tests/routes/setupFormJob.test.ts` | with a form link and no phone or email: send it, and say how | Case 18, Case 214 |
| `tests/routes/setupFormJob.test.ts` | once the form is on file: Place Joe is back | Case 18, Case 214 |
| `tests/routes/setupFormJob.test.ts` | a moved group does not gate on the form | Case 18 |
| `tests/routes/sign-in.test.ts` | redirects to Google sign-in, which Kit 3 allows only for a listed origin | Case 166, Case 167 |
| `tests/routes/signInCallback.test.ts` | rejects missing or mismatched OAuth state with 400 and clears OAuth cookies | Case 166, Case 167 |
| `tests/routes/signInCallback.test.ts` | rejects when Google authorization validation fails with 400 and clears OAuth cookies | Case 166, Case 167 |
| `tests/routes/signInCallback.test.ts` | clears existing member and operator sessions before redirecting when access is refused | Case 166, Case 415 |
| `tests/routes/signInCallback.test.ts` | clears existing member session before redirecting when Google email is unverified | Case 166, Case 415 |
| `tests/routes/signInCallback.test.ts` | creates a member session, replaces any prior session, and redirects to /schedule | Case 166, Case 169, Case 415, Case 418 |
| `tests/routes/signInCallback.test.ts` | creates an operator session and redirects to /admin for an operator-only account | Case 166, Case 169, Case 415, Case 417 |
| `tests/routes/signInCallback.test.ts` | creates both sessions and redirects to /schedule when the account is both a member and an operator | Case 166, Case 169, Case 415, Case 417 |
| `tests/routes/signInCallback.test.ts` | drops the manual "You\'re booked" message instruction in synced mode | Not crossed (spreadsheet or sync) |
| `tests/routes/signInCallback.test.ts` | keeps the "You\'re booked" message instruction in moved mode for a booking, and drops it for a pencil-in | Case 135, Case 206 |
| `tests/routes/stopMarker.test.ts` | People shows the disc and tag, and keeps its own keys plus Plan it (P8) | Case 390, Case 453 |
| `tests/routes/stopMarker.test.ts` | P8: a person waiting for a drop-off has Plan it on People, opening the plan form | Case 241, Case 390 |
| `tests/routes/stopMarker.test.ts` | the person page shows the strip and the next step | Case 390 |
| `tests/routes/stopMarker.test.ts` | the schedule row shows the disc and the sheet tag | Case 381, Case 390 |
| `tests/routes/stopMarker.test.ts` | a save that moves a person names the move and offers Go to 2 | Case 204, Case 206 |
| `tests/routes/stopMarker.test.ts` | a save that does not move a person says where they still are | Case 206 |
| `tests/routes/stopMarker.test.ts` | Undo after a move still works | Case 204 |
| `tests/routes/stopMarker.test.ts` | each job screen ends with Next in the pipeline | Case 392 |
| `tests/routes/stopMarker.test.ts` | a single message points to the stop that message moves people to (D8) | Case 186, Case 392 |
| `tests/routes/stopMarker.test.ts` | a single message does not say how many are waiting (D8) | Case 392 |
| `tests/routes/stopMarker.test.ts` | the disc has an accessible name and is never a color-only signal | Case 453 |
| `tests/routes/stopMarker.test.ts` | a call outcome that does not move them says where they still are | Case 206 |
| `tests/routes/stopMarker.test.ts` | the report, naming who collects, and Got them each name the move | Case 206 |
| `tests/routes/stopMarker.test.ts` | naming who picks up on one shift, while a later shift holds them at 5, says which shift (B1) | Case 206 |
| `tests/routes/updates.test.ts` | two sign-ups by the same short name on one day get two keys | Case 385 |
| `tests/routes/updates.test.ts` | every action on the page asks to come back to Updates, and the needs list is one landmark | Case 183, Case 199, Case 385 |
| `tests/routes/updates.test.ts` | "You can undo any change" is said only after the move | Case 204 |
| `tests/routes/updates.test.ts` | a local path is honored | Case 183 |
| `tests/routes/updates.test.ts` | no back, an outside address or a protocol-relative one goes to the schedule | Case 183 |
| `tests/routes/updates.test.ts` | one list per kind with counts, one total, and no "1 of N" | Case 153, Case 385 |
| `tests/routes/updates.test.ts` | a group longer than 4 shows 4 rows and "Show n more" with ?all=<kind> | Case 385 |
| `tests/routes/updates.test.ts` | Set aside for today puts the item in a fold with Bring back, and Bring back returns it | Case 153 |
| `tests/routes/updates.test.ts` | Bring back is an organizer action in every mode: it only deletes the snooze row | Case 153, Case 172 |
| `tests/routes/updates.test.ts` | synced: answer buttons, no Coming, and each answer a row posts is not a 403 | Not crossed (spreadsheet or sync) |
| `tests/routes/updates.test.ts` | moved: Coming and Can\'t make it show on an unanswered booking | Case 268 |
| `tests/routes/updates.test.ts` | mirror: no answer buttons, the words end with the workbook line, details stay in the menu | Not crossed (spreadsheet or sync) |
| `tests/routes/updates.test.ts` | the schedule card says Set aside for today too | Case 153 |
| `tests/routes/updates.test.ts` | finite, never below zero, rounded; blank and non-numbers are null | Case 445 |
| `tests/routes/updates.test.ts` | a pencilled person\'s said yes and said no forms return to the day being viewed | Case 41, Case 183 |
| `tests/routes/updates.test.ts` | report-missing replaces after for a shift whose bookings can report | Case 86, Case 293 |
| `tests/routes/updates.test.ts` | pickup-unplanned and return-unsure replace petition-held for a person with a report | Case 87 |
| `tests/routes/updates.test.ts` | blank-back replaces petition-held for a person whose report has no signatures (G20) | Case 81, Case 87 |
| `tests/routes/updates.test.ts` | blank-back and blank-mismatch carry the spec words | Case 81, Case 95 |
| `tests/routes/updates.test.ts` | a keeper sees Sheets coming to you with Got them from Alex; another member does not | Case 91 |
| `tests/routes/updates.test.ts` | Link again is a row of its own group, posts to Updates and comes back with Undo | Not crossed (spreadsheet or sync) |
| `tests/routes/updates.test.ts` | Clear the app\'s cells and Keep it take the plan off the stack, and /changes Undo puts it back | Not crossed (spreadsheet or sync) |
| `tests/routes/updates.test.ts` | A plan for the shift day is no alarm; a later day is, until the shift is past (I1) | Not crossed (spreadsheet or sync) |
| `tests/routes/updates.test.ts` | Link again on the person page links each dropped stack and comes back to the person | Not crossed (spreadsheet or sync) |
| `tests/routes/updates.test.ts` | the Sheet log keys are for a synced group only | Not crossed (spreadsheet or sync) |
| `tests/routes/welcomeEmail.test.ts` | the reader picks up either Welcome email sent or Email Status, as typed; null when blank or missing | Not crossed (spreadsheet or sync) |
| `tests/routes/welcomeEmail.test.ts` | a read stores it on the person | Not crossed (spreadsheet or sync) |
| `tests/routes/welcomeEmail.test.ts` | Messages offers neither the Welcome email nor the own page email, stamped or not | Not crossed (spreadsheet or sync) |
| `tests/routes/welcomeEmail.test.ts` | the person page shows the stamp when filled, and no line when blank | Not crossed (spreadsheet or sync) |
| `tests/routes/welcomeEmail.test.ts` | a group migrated to Email Status stores chips and shows them on the person page | Not crossed (spreadsheet or sync) |
| `tests/routes/welcomeEmail.test.ts` | is listed like every other email | Case 134, Case 140 |
| `tests/routes/welcomeEmail.test.ts` | without {your link} it is a problem | Case 141, Case 362 |
| `tests/routes/welcomeEmail.test.ts` | the app's draft holds Lea's pieces as [bracketed] lines | Case 207, Case 360, Case 362 |
| `tests/schedule/address.test.ts` | a venue address with no ZIP ends cleanly | Case 191 |
| `tests/schedule/address.test.ts` | a clean address is unchanged | Case 191 |
| `tests/schedule/address.test.ts` | nothing left is null | Case 191 |
| `tests/schedule/address.test.ts` | reads each way People writes a quadrant | Case 192, Case 439 |
| `tests/schedule/boardCards.test.ts` | a drop-off with no runner is 2, with a runner 3 | Case 390, Case 396 |
| `tests/schedule/boardCards.test.ts` | delivered, or blank sheets to fetch from a dropped shift, is 4 | Case 390, Case 396 |
| `tests/schedule/boardCards.test.ts` | a report owed or signed sheets with no collector is 5 | Case 390, Case 396 |
| `tests/schedule/boardCards.test.ts` | a pick-up with a runner is 6, picked up 7 | Case 390, Case 396 |
| `tests/schedule/boardCards.test.ts` | blank sheets to collect wait at 2; "I\'ll bring them to you" is a planned return at 6 | Case 390, Case 396 |
| `tests/schedule/boardCards.test.ts` | a runner with no when and where for 2 days needs someone; 1 day is in progress | Case 59, Case 156 |
| `tests/schedule/boardCards.test.ts` | a bring card is in progress; done is done; a shift and a report need someone | Case 156 |
| `tests/schedule/boardCards.test.ts` | a delivery the volunteer says never came needs someone, though done | Case 62, Case 156 |
| `tests/schedule/boardCards.test.ts` | titles match the spec | Case 156, Case 396 |
| `tests/schedule/boardCards.test.ts` | a done line names the runner and the day | Case 156, Case 396 |
| `tests/schedule/boardCards.test.ts` | a run with no when and where for 2 days says how long | Case 59, Case 396 |
| `tests/schedule/boardCards.test.ts` | the reason lines | Case 396 |
| `tests/schedule/boardCards.test.ts` | only a Needs someone card has a reason line | Case 396 |
| `tests/schedule/boardCards.test.ts` | no em dash, and "message", never "text" | Case 207 |
| `tests/schedule/boardCards.test.ts` | the top line, the day and the load | Case 126, Case 396 |
| `tests/schedule/bookingSheets.test.ts` | a workbook giver counts only where the group still reads the workbook (S14) | Not crossed (spreadsheet or sync) |
| `tests/schedule/bookingSheets.test.ts` | the drop-off address is the plan’s when filled, else the address on People | Case 45 |
| `tests/schedule/bookingSheets.test.ts` | any open run with a runner counts as planned, of either kind | Case 121 |
| `tests/schedule/bookingSheets.test.ts` | B13: for a drop-off asked for, a pickup of an earlier shift and sheets still out do not assign it | Case 121 |
| `tests/schedule/bookingSheets.test.ts` | a cancelled or replaced run neither plans nor delivers | Case 121 |
| `tests/schedule/bookingSheets.test.ts` | delivered: sheets out, or a delivery done after this answer | Case 121 |
| `tests/schedule/bookingSheets.test.ts` | a blank pick-up with a runner plans nothing for later shifts; a signed one does (F1 fix round 2) | Case 121 |
| `tests/schedule/buddy.test.ts` | the whole name matches one person, ignoring case and spaces | Case 40 |
| `tests/schedule/buddy.test.ts` | a first name, two people with the name, the asker, or an archived person is no match | Case 40 |
| `tests/schedule/buddy.test.ts` | pairs, askers and the unmatched | Case 234, Case 235 |
| `tests/schedule/buddy.test.ts` | typed text is trimmed, spaces folded, and cut | Case 40, Case 444 |
| `tests/schedule/buddy.test.ts` | a workbook without the column reads, with no buddy and no problem | Not crossed (spreadsheet or sync) |
| `tests/schedule/buddy.test.ts` | a workbook that still has the column reads it as no buddy, with no problem | Not crossed (spreadsheet or sync) |
| `tests/schedule/byPlace.test.ts` | groups a day by place, in the order of each place first start, slots by start | Case 377 |
| `tests/schedule/byPlace.test.ts` | counts filled against spots across the slots | Case 377 |
| `tests/schedule/byPlace.test.ts` | an event has no area | Case 317, Case 377 |
| `tests/schedule/calendarMonth.test.ts` | lists every day of the month, none before the 1st | Case 25 |
| `tests/schedule/calendarMonth.test.ts` | marks a day with an open spot as open | Case 25 |
| `tests/schedule/calendarMonth.test.ts` | keeps a day open when its only shift is one the person holds | Case 25 |
| `tests/schedule/calendarMonth.test.ts` | marks a past day past, even with open spots | Case 25 |
| `tests/schedule/calendarMonth.test.ts` | treats today as not past, and flags it | Case 25 |
| `tests/schedule/calendarMonth.test.ts` | counts the open shifts of a day, not the ones held | Case 25, Case 221 |
| `tests/schedule/calendarMonth.test.ts` | follows the picked dates | Case 25 |
| `tests/schedule/calendarMonth.test.ts` | flags no today in another month | Case 25 |
| `tests/schedule/calendarMonth.test.ts` | skips past days and days with nothing open | Case 25 |
| `tests/schedule/calendarMonth.test.ts` | is null with no open day | Case 25 |
| `tests/schedule/calendarMonth.test.ts` | shows the place and address for a set place | Case 25 |
| `tests/schedule/calendarMonth.test.ts` | says the place is to be confirmed, with no address | Case 316 |
| `tests/schedule/calendarMonth.test.ts` | opens a day with runs given to the runner, past or not, and a day ahead with runs asked of the runners | Case 256 |
| `tests/schedule/calendarMonth.test.ts` | flags a day with an open spot at a ticked place, not a Priority data star alone | Case 28, Case 220 |
| `tests/schedule/calendarMonth.test.ts` | a runner calendar day is never a priority day | Case 256 |
| `tests/schedule/counts.test.ts` | a count is a whole number from 0 to 10,000 | Case 194 |
| `tests/schedule/counts.test.ts` | typed text: blank is null, a count is a number, anything else undefined | Case 194 |
| `tests/schedule/csv.test.ts` | quotes, commas inside quotes, doubled quotes and blank lines | Case 195 |
| `tests/schedule/csv.test.ts` | a contributions or donations column is left out before anyone sees it | Case 182 |
| `tests/schedule/custody.test.ts` | a workbook giver assigns the sheets in every mode that reads | Not crossed (spreadsheet or sync) |
| `tests/schedule/custody.test.ts` | a run, a named giver with a date, or sheets out each assign | Case 119, Case 245 |
| `tests/schedule/custody.test.ts` | a giver with no assigned_at, or a blank workbook giver, does not | Case 119 |
| `tests/schedule/custody.test.ts` | runner stock is not sheets out (C3) | Case 123, Case 332 |
| `tests/schedule/custody.test.ts` | a member at the shift puts sheets in hand only when the shift starts | Case 245 |
| `tests/schedule/custody.test.ts` | sheets out or the volunteer own sheets are in hand; a drop spot giver is not until sheets are out | Case 122, Case 244, Case 245 |
| `tests/schedule/custody.test.ts` | a return is planned only when a named collector will take the sheets | Case 295 |
| `tests/schedule/custody.test.ts` | a handover to a member is planned; a typed name waits | Case 87, Case 284 |
| `tests/schedule/custody.test.ts` | keep, unsure and null | Case 87 |
| `tests/schedule/custody.test.ts` | synced: the workbook collector with a time is planned | Not crossed (spreadsheet or sync) |
| `tests/schedule/custody.test.ts` | a report is in from any record that shows it | Case 290 |
| `tests/schedule/custody.test.ts` | signatures are back on any receipt, never on a runner Done alone | Case 88, Case 89 |
| `tests/schedule/custody.test.ts` | a report with nothing to bring back counts as back | Case 76, Case 81, Case 327 |
| `tests/schedule/custody.test.ts` | the report locks once custody moved | Case 83 |
| `tests/schedule/custody.test.ts` | the Petition figures read the report when the booking cell is blank | Not crossed (spreadsheet or sync) |
| `tests/schedule/custody.test.ts` | LATE holds the spec numbers | Case 395 |
| `tests/schedule/dates.test.ts` | today is the date in the zone, not in UTC | Case 187 |
| `tests/schedule/dates.test.ts` | adding days crosses months and years | Case 187 |
| `tests/schedule/dates.test.ts` | Monday is 1 and Sunday is 7; a week starts on Monday | Case 150, Case 432 |
| `tests/schedule/dates.test.ts` | a local time becomes the right instant | Case 187 |
| `tests/schedule/dates.test.ts` | a date and a short day | Case 432 |
| `tests/schedule/dates.test.ts` | month and ordinal day handles st, nd, rd, and teens | Case 356, Case 432 |
| `tests/schedule/dates.test.ts` | a time range drops the first am or pm when both halves match | Case 434 |
| `tests/schedule/dates.test.ts` | a short name is the first name and an initial | Case 422, Case 437 |
| `tests/schedule/dates.test.ts` | a bare ISO date reads as the app\'s date words; any other text stays as typed | Case 432 |
| `tests/schedule/dennisWords.test.ts` | the default list is 7 lines, the last 3 held for their brackets | Case 355 |
| `tests/schedule/dennisWords.test.ts` | a line without brackets is not held; one with brackets is | Case 360 |
| `tests/schedule/dennisWords.test.ts` | blank lines, trailing spaces and Windows line endings are cleaned | Case 360 |
| `tests/schedule/dennisWords.test.ts` | an empty contact gives null; one with no brackets is not held, one with brackets is | Case 354, Case 360 |
| `tests/schedule/dennisWords.test.ts` | dennisWords takes no argument: the default list and no contact line | Case 354, Case 355 |
| `tests/schedule/due.test.ts` | reminder for tomorrow is due before 8 pm today, soon | Case 372 |
| `tests/schedule/due.test.ts` | reminder for the day after is due tomorrow, not soon | Case 372 |
| `tests/schedule/due.test.ts` | reminder still unsent after 8 pm reads Send now, soon | Case 372 |
| `tests/schedule/due.test.ts` | booked, changed, setup and sheets are due when offered | Case 372 |
| `tests/schedule/due.test.ts` | report counts the days left to ask | Case 353, Case 372 |
| `tests/schedule/due.test.ts` | sorts by time, then shift date and start | Case 372 |
| `tests/schedule/fit.test.ts` | a weekday named in Usual days matches, in any case | Case 193 |
| `tests/schedule/fit.test.ts` | "Every day" matches every day | Case 193 |
| `tests/schedule/fit.test.ts` | a full day name matches too, and blank matches nothing | Case 193 |
| `tests/schedule/fit.test.ts` | ten digits, or eleven starting with 1, is a good phone | Case 189 |
| `tests/schedule/fit.test.ts` | a short or long phone is flagged to check, a blank one as missing | Case 404, Case 435 |
| `tests/schedule/fit.test.ts` | a ticked day beats ★, ★ beats ◆, ◆ beats an earlier date, an earlier start breaks a tie | Case 157 |
| `tests/schedule/fit.test.ts` | ticked, then priority on usual days, then usual days | Case 399 |
| `tests/schedule/fit.test.ts` | no contact and no usual days drops below the usual-days group, not below ask | Case 399 |
| `tests/schedule/fit.test.ts` | no fitting spot: ask which days, or ask about other days | Case 399 |
| `tests/schedule/fit.test.ts` | booked and said no come last | Case 399 |
| `tests/schedule/fit.test.ts` | before noon, noon to before 5 pm, 5 pm on | Case 443 |
| `tests/schedule/fit.test.ts` | timesFit(%s, %s) is %s (Mornings/Afternoons/Evenings/Midday/blank/after work/Any time/Weekends) | Case 443 |
| `tests/schedule/fit.test.ts` | free Saturday afternoons is not a strong fit for a Saturday 8 am spot, but could work | Case 400 |
| `tests/schedule/fit.test.ts` | a usual day alone could work; a part of town or New alone is everyone else | Case 400 |
| `tests/schedule/fit.test.ts` | Can't help now in the last 14 days moves a person to everyone else, last | Case 105 |
| `tests/schedule/fit.test.ts` | ward match wins over a quadrant mismatch | Case 401 |
| `tests/schedule/fit.test.ts` | ward miss is no match even when quadrants agree | Case 402 |
| `tests/schedule/fit.test.ts` | a place with a blank Area falls back to quadrant | Case 403 |
| `tests/schedule/fit.test.ts` | a person with only neighborhood text falls back to quadrant | Case 403 |
| `tests/schedule/fit.test.ts` | "Ward 2; Ward 6" and "Ward 2, Ward 6" both work | Case 442 |
| `tests/schedule/fit.test.ts` | a ward match ranks a person above one with no match, and below a usual day | Case 400 |
| `tests/schedule/followUp.test.ts` | a full answer reads back the same, and writes the same address | Case 279, Case 280 |
| `tests/schedule/followUp.test.ts` | an answer that does not fit the question before it is dropped | Case 77, Case 281, Case 446 |
| `tests/schedule/followUp.test.ts` | a tampered address reads as unanswered, never as an error | Case 194, Case 444, Case 446, Case 470 |
| `tests/schedule/followUp.test.ts` | the steps: Your shift (Did you go with the signed sheets), The place, Check and send; two after No (B17) | Case 280 |
| `tests/schedule/followUp.test.ts` | a step asked for past the first unanswered question falls back to it | Case 446 |
| `tests/schedule/followUp.test.ts` | Next and Back walk the steps | Case 280 |
| `tests/schedule/followUp.test.ts` | each step's problem is the mockup's words | Case 77, Case 279, Case 449 |
| `tests/schedule/followUp.test.ts` | a choice clears what hung off the old one | Case 446 |
| `tests/schedule/followUp.test.ts` | complete answers make the FollowUp Send takes; anything missing makes none | Case 77, Case 280, Case 281 |
| `tests/schedule/followUp.test.ts` | a shift dated before 11 December 2026 is past asking for, once that day has come | Case 278 |
| `tests/schedule/followUp.test.ts` | wentElsewhere: a Places name, or a typed place in the note | Case 77 |
| `tests/schedule/ics.test.ts` | starts with BEGIN:VCALENDAR, ends with END:VCALENDAR, and has one VEVENT per event | Case 196 |
| `tests/schedule/ics.test.ts` | every line ends CRLF and none is over 75 octets | Case 196 |
| `tests/schedule/ics.test.ts` | a folded line unfolds to the original text | Case 196 |
| `tests/schedule/ics.test.ts` | commas, semicolons, backslashes and newlines are escaped | Case 196 |
| `tests/schedule/ics.test.ts` | times are UTC with a Z, and the stamp is now | Case 196 |
| `tests/schedule/ics.test.ts` | an event with no end has no DTEND | Case 196, Case 321 |
| `tests/schedule/ics.test.ts` | the description points to the confirmation email for what to bring, instead of the Before your shift list | Case 228, Case 230 |
| `tests/schedule/ics.test.ts` | builds the template URL with the same title, location, description and UTC times as the .ics | Case 229, Case 448 |
| `tests/schedule/ics.test.ts` | encodes special characters in the place name and address without iCalendar backslash escaping | Case 448 |
| `tests/schedule/ics.test.ts` | converts local times to UTC across a daylight-saving change | Case 187, Case 448 |
| `tests/schedule/ics.test.ts` | with no end time uses the start time as end, matching the .ics rule | Case 196, Case 321 |
| `tests/schedule/ics.test.ts` | a place to be confirmed uses the confirmed title and puts the part note in details | Case 316, Case 448 |
| `tests/schedule/lastHour.test.ts` | counts whole minutes, rounded up | Case 35 |
| `tests/schedule/lastHour.test.ts` | inside the hour gives the minutes left; the hour itself counts | Case 35 |
| `tests/schedule/lastHour.test.ts` | more than an hour away, or started, is not the last hour | Case 35, Case 71, Case 226 |
| `tests/schedule/lastHour.test.ts` | one minute is singular | Case 35 |
| `tests/schedule/lastHour.test.ts` | the number and address Dennis gave | Case 35, Case 207, Case 466 |
| `tests/schedule/lastHour.test.ts` | the refusals point to the phone, with no em dash | Case 35, Case 207, Case 466 |
| `tests/schedule/maps.test.ts` | uses Google's documented search link with the address encoded | Case 221, Case 448 |
| `tests/schedule/maps.test.ts` | encodes characters that would break the link | Case 448 |
| `tests/schedule/messages.test.ts` | a reminder in mirror mode asks for a reply and carries no link | Not crossed (spreadsheet or sync) |
| `tests/schedule/messages.test.ts` | after the move a reminder carries the person link, one wording for every held booking (2026-12-09) | Case 140, Case 354 |
| `tests/schedule/messages.test.ts` | a merged reminder template may use the yes or no link or your link; both are the person link | Case 362 |
| `tests/schedule/messages.test.ts` | a message to many puts the addresses in Bcc and carries no personal link | Case 148 |
| `tests/schedule/messages.test.ts` | booked, changed and your link | Case 135, Case 142, Case 351 |
| `tests/schedule/messages.test.ts` | the week lists days and lines, with the extra line first | Case 147 |
| `tests/schedule/messages.test.ts` | says how sheets reach the volunteer | Case 138 |
| `tests/schedule/messages.test.ts` | with no answer it asks, with the link only when there is one | Case 138 |
| `tests/schedule/messages.test.ts` | the reminder puts the line after the shift block, and none when not given | Case 138 |
| `tests/schedule/messages.test.ts` | the place reminder carries no sheets line | Case 148 |
| `tests/schedule/messages.test.ts` | the report message carries the volunteer's report link and ordinal date | Case 356 |
| `tests/schedule/messages.test.ts` | a report template using {when} says today only for today\'s shift; otherwise the shift\'s day (B16) | Case 356 |
| `tests/schedule/messages.test.ts` | in mirror the report message asks for a reply and carries no link | Not crossed (spreadsheet or sync) |
| `tests/schedule/messages.test.ts` | Ask about sheets links the sheets question for that booking | Case 352 |
| `tests/schedule/messages.test.ts` | the Onboarding form message carries the group's Onboarding form link | Case 137 |
| `tests/schedule/messages.test.ts` | the runner message carries the runner's scheduling link | Case 139 |
| `tests/schedule/messages.test.ts` | B5: the address shows once when the run is at the volunteer\'s home | Case 139 |
| `tests/schedule/messages.test.ts` | words without brackets are in the body, with no held lines; the contact line stays out of the booked email | Case 354 |
| `tests/schedule/messages.test.ts` | default bracketed words are held out of the body | Case 360 |
| `tests/schedule/messages.test.ts` | with only bracketed lines there is no heading and no double blank line | Case 360 |
| `tests/schedule/messages.test.ts` | the contact line comes before Bringing a friend? | Case 354 |
| `tests/schedule/messages.test.ts` | Open in Gmail carries none of the held text | Case 360 |
| `tests/schedule/moreWords.test.ts` | the count, the way, and the shifts line by number | Case 32, Case 117 |
| `tests/schedule/moreWords.test.ts` | future-day and same-day pickup and drop-off, singular and plural | Case 72 |
| `tests/schedule/nearWords.test.ts` | names the part when the run words do not end in it | Case 54 |
| `tests/schedule/nearWords.test.ts` | does not say the part twice when the address already ends in it | Case 54 |
| `tests/schedule/nearWords.test.ts` | matches the part as a whole word only | Case 54 |
| `tests/schedule/needs.test.ts` | five requests become one row with four names and "and 1 more" | Case 387 |
| `tests/schedule/needs.test.ts` | held sheets and late runs fold the same way; a lone item stays as it is | Case 387 |
| `tests/schedule/needs.test.ts` | the held row names the group setting, not a fixed 10 days | Case 127, Case 387 |
| `tests/schedule/needs.test.ts` | a group that cannot plan points at who has sheets, and other kinds pass through | Case 385, Case 387 |
| `tests/schedule/needs.test.ts` | a pencil-in under 24 hours away needs you; one further away does not | Case 41 |
| `tests/schedule/needs.test.ts` | a pencil-in asked 24 hours ago needs you even when the shift is days away | Case 41 |
| `tests/schedule/needs.test.ts` | a booked person needs you from 9 pm the day before | Case 268 |
| `tests/schedule/needs.test.ts` | a cancellation that opened a spot in the next 7 days needs you | Case 42 |
| `tests/schedule/needs.test.ts` | a swapped booking is no can\'t-make-it, and a real cancel beside it still is | Case 42, Case 70 |
| `tests/schedule/needs.test.ts` | a shift that ended with no record needs you only after the move | Case 86 |
| `tests/schedule/needs.test.ts` | a moved group gets answer buttons on a pencil item and Coming on an unanswered one | Case 41, Case 268 |
| `tests/schedule/needs.test.ts` | a synced group gets the answers but no Coming | Not crossed (spreadsheet or sync) |
| `tests/schedule/needs.test.ts` | a mirror group gets no buttons, and the words end with the workbook line | Not crossed (spreadsheet or sync) |
| `tests/schedule/needs.test.ts` | each item is filed under the Updates group it belongs to | Case 385 |
| `tests/schedule/needs.test.ts` | getting signatures back has its own kinds: reports to chase, signatures to collect, sheets coming | Case 387, Case 413 |
| `tests/schedule/needs.test.ts` | sheets to distribute are never folded, and keep their red mark | Case 387, Case 413 |
| `tests/schedule/needs.test.ts` | nearest shift first, and Not now hides an item | Case 153, Case 385 |
| `tests/schedule/needs.test.ts` | Not now lasts until the next day starts in the group zone | Case 153, Case 187 |
| `tests/schedule/personWords.test.ts` | a confirmed person is Confirmed | Case 381 |
| `tests/schedule/personWords.test.ts` | a Tentative booking is Not confirmed yet, tomorrow or later (2026-12-09) | Case 325, Case 381 |
| `tests/schedule/personWords.test.ts` | pencilled in says the weekday it was asked | Case 381 |
| `tests/schedule/personWords.test.ts` | the weekday comes from the group zone, not UTC | Case 187 |
| `tests/schedule/personWords.test.ts` | asked today, or more than a week ago, says so plainly | Case 378 |
| `tests/schedule/personWords.test.ts` | pencilled in with no ask time is Tentative | Case 325, Case 381 |
| `tests/schedule/personWords.test.ts` | a new person who picked the spot on the sign-up page | Case 1, Case 381 |
| `tests/schedule/personWords.test.ts` | a sign-up from someone already known reads as any booking | Case 2, Case 381 |
| `tests/schedule/personWords.test.ts` | confirmed outranks new | Case 381 |
| `tests/schedule/personWords.test.ts` | the zone defaults to UTC | Case 187 |
| `tests/schedule/personWords.test.ts` | is new only while flagged, never contacted and never booked | Case 101 |
| `tests/schedule/personWords.test.ts` | statusWord: %s (Confirmed, Not confirmed yet, Tentative, New) | Case 325, Case 381 |
| `tests/schedule/petitionWords.test.ts` | on pace: the mockup copy | Case 339 |
| `tests/schedule/petitionWords.test.ts` | the held pace reaches the goal after the date: what keeps the effort on pace | Case 339 |
| `tests/schedule/petitionWords.test.ts` | the mockup copy | Case 340 |
| `tests/schedule/petitionWords.test.ts` | a single day, and several empty days | Case 340 |
| `tests/schedule/petitionWords.test.ts` | a booked day never gets the no-one-booked clause; an empty day gives the open count only | Case 340 |
| `tests/schedule/petitionWords.test.ts` | one person booked, and no one booked | Case 340 |
| `tests/schedule/petitionWords.test.ts` | several empty days, no estimate | Case 340 |
| `tests/schedule/petitionWords.test.ts` | everyone booked: no clause at all | Case 340 |
| `tests/schedule/petitionWords.test.ts` | no output says behind, late or short, and none is empty or NaN | Case 339, Case 340, Case 343 |
| `tests/schedule/petitionWords.test.ts` | over: the mockup line | Case 339 |
| `tests/schedule/petitionWords.test.ts` | under: the number it lands on, with no word of falling short | Case 339 |
| `tests/schedule/petitionWords.test.ts` | exactly on, and no line without a date or a goal | Case 339 |
| `tests/schedule/petitionWords.test.ts` | past the date it says so, with what is in hand | Case 339 |
| `tests/schedule/picks.test.ts` | readPicks round-trips picksQuery | Case 29, Case 32 |
| `tests/schedule/picks.test.ts` | round-trips have, swap and day | Case 29, Case 31, Case 70 |
| `tests/schedule/picks.test.ts` | drops a key not open, extra picks beyond one, and an empty key; keeps first open pick | Case 29 |
| `tests/schedule/picks.test.ts` | step=check with no shifts is step pick | Case 29, Case 446 |
| `tests/schedule/picks.test.ts` | count=0 or count=abc gives no sheets answer | Case 32, Case 446, Case 470 |
| `tests/schedule/picks.test.ts` | removePick of the last shift returns step pick | Case 29, Case 225 |
| `tests/schedule/picks.test.ts` | addPick replaces the current pick with the new one | Case 29 |
| `tests/schedule/picks.test.ts` | empty values are left out of the query | Case 29, Case 181 |
| `tests/schedule/pipeline.test.ts` | the seven stops carry their names and next steps | Case 390 |
| `tests/schedule/pipeline.test.ts` | every next line starts in lowercase, as Dom wrote the threads (D1) | Case 207, Case 390 |
| `tests/schedule/pipeline.test.ts` | each person is at exactly one stop | Case 390, Case 394 |
| `tests/schedule/pipeline.test.ts` | signatures not back win over the next shift, with no day limit | Case 155, Case 468 |
| `tests/schedule/pipeline.test.ts` | a report is in from a no-show, After done, With circulator or a receipt | Case 281, Case 290, Case 390 |
| `tests/schedule/pipeline.test.ts` | any receipt ends the line; a runner's Done alone keeps 6 with Alex | Case 88, Case 297, Case 390 |
| `tests/schedule/pipeline.test.ts` | an earlier shift's delivery run names no giver for a later shift | Case 121, Case 331 |
| `tests/schedule/pipeline.test.ts` | a later shift's pickup run is not an earlier shift's way back | Case 121, Case 331 |
| `tests/schedule/pipeline.test.ts` | mirror: no collector a day after With circulator is filled is late | Not crossed (spreadsheet or sync) |
| `tests/schedule/pipeline.test.ts` | a pencilled booking is a shift ahead | Case 390 |
| `tests/schedule/pipeline.test.ts` | a workbook giver puts the person at 3 in mirror and synced | Not crossed (spreadsheet or sync) |
| `tests/schedule/pipeline.test.ts` | confirmed without a giver stays at 2; a giver named, not in hand, is 3; in hand and confirmed is 4 | Case 122, Case 390 |
| `tests/schedule/pipeline.test.ts` | Has sheets with nothing on record stays at 2 until the organizer's key | Case 244, Case 390 |
| `tests/schedule/pipeline.test.ts` | a member handing over at the shift goes from 3 to 5 | Case 245, Case 390 |
| `tests/schedule/pipeline.test.ts` | B13: sheets still out from an earlier shift do not meet a drop-off asked for the next one | Case 121, Case 122 |
| `tests/schedule/pipeline.test.ts` | Pickup ready shows at stop 4 for a sign-up plan with a collector | Case 47, Case 390 |
| `tests/schedule/pipeline.test.ts` | a pickup with a time and no runner stays at 5, late after 1 day; a runner moves it to 6 | Case 87, Case 295, Case 390 |
| `tests/schedule/pipeline.test.ts` | a drop at the office moves to 6 only when the office has a keeper | Case 91, Case 390 |
| `tests/schedule/pipeline.test.ts` | kept for a later shift is not late before that report is due | Case 285, Case 286, Case 390 |
| `tests/schedule/pipeline.test.ts` | got none or did not go goes from 5 straight to 7 | Case 81, Case 281, Case 390 |
| `tests/schedule/pipeline.test.ts` | stop 7 holds people for 14 days, then they leave the line (B12, M6) | Case 394 |
| `tests/schedule/pipeline.test.ts` | only cancelled bookings is stop 1 | Case 21, Case 216, Case 390 |
| `tests/schedule/pipeline.test.ts` | mirror: 5 from a started shift, 6 with Who picks up, 7 with a Retriever or Picked up on | Not crossed (spreadsheet or sync) |
| `tests/schedule/pipeline.test.ts` | the late rules use LATE | Case 21, Case 260, Case 293, Case 295, Case 395 |
| `tests/schedule/pipeline.test.ts` | with the petition off the line has five stops | Case 390 |
| `tests/schedule/pipeline.test.ts` | a booking typed into Shifts starts its time at stop 2 at the read that found it | Not crossed (spreadsheet or sync) |
| `tests/schedule/pipeline.test.ts` | Blake's case: a pickup linked to Thursday is Thursday's, though dated after Saturday | Case 121, Case 331 |
| `tests/schedule/pipeline.test.ts` | a linked pickup is never taken by the date rule for another shift | Case 121, Case 331 |
| `tests/schedule/pipeline.test.ts` | an old row with no link keeps the date rule, as a read fallback only | Not crossed (spreadsheet or sync) |
| `tests/schedule/pipeline.test.ts` | the shift start at 5, the way back at 6, the receipt at 7 | Case 390, Case 393 |
| `tests/schedule/pipeline.test.ts` | each late row has a short reason; rows that differ only by a day or number share one | Case 393 |
| `tests/schedule/pipeline.test.ts` | reasons are counted, the most first; on-time rows are left out | Case 393 |
| `tests/schedule/priorities.test.ts` | stars count on their date only and stop counting once passed | Case 114 |
| `tests/schedule/priorities.test.ts` | the star and the tick on one spot make it a priority twice (C4) | Case 114 |
| `tests/schedule/priorities.test.ts` | a spot that is a priority twice ranks above one with the star or the tick, which ranks above none (C4) | Case 114, Case 158, Case 408 |
| `tests/schedule/priorities.test.ts` | ranks ★ before ◆ before earliest date and exposes ★ / ◆ symbols | Case 114, Case 158, Case 408 |
| `tests/schedule/priorities.test.ts` | isPriorityPlace reads the Places tick only, by normalized name | Case 27, Case 28 |
| `tests/schedule/priorities.test.ts` | compareVolunteerSpots: priority first, then start, then place | Case 27 |
| `tests/schedule/priorities.test.ts` | the legend and badge words | Case 27 |
| `tests/schedule/setupFormJob.test.ts` | with a form link and a way to reach them: send the form | Case 214, Case 216 |
| `tests/schedule/setupFormJob.test.ts` | no phone or email: still send, and say how | Case 142, Case 216 |
| `tests/schedule/setupFormJob.test.ts` | no form link in Settings: add it first | Case 19, Case 216 |
| `tests/schedule/sheetBadge.test.ts` | each answer says what the count is for, never that the person holds it | Case 413 |
| `tests/schedule/sheetBadge.test.ts` | one sheet reads singular; no count, or none, gives no badge | Case 413 |
| `tests/schedule/sheetBadge.test.ts` | no word says late, behind or short | Case 343, Case 413 |
| `tests/schedule/sheetBadge.test.ts` | the count and the day the handoff is set for | Case 413 |
| `tests/schedule/sheetBadge.test.ts` | own sheets: blank sheets on the record, with the green edge | Case 244, Case 413 |
| `tests/schedule/sheetBadge.test.ts` | no word says late, behind or short | Case 343, Case 413 |
| `tests/schedule/sheetBadge.test.ts` | blank sheets on the record, then each signed stack with whose and when | Case 413 |
| `tests/schedule/sheetBadge.test.ts` | a stock the record cannot count shows no blank badge; zero shows 0 | Case 333, Case 413 |
| `tests/schedule/sheets.test.ts` | sheetLine words every answer | Case 45, Case 46, Case 390 |
| `tests/schedule/sheets.test.ts` | a drop-off line names the day wanted | Case 45, Case 325 |
| `tests/schedule/sheets.test.ts` | a pickup line names the day the spot sets them aside, once assigned, and no time | Case 46, Case 325 |
| `tests/schedule/sheets.test.ts` | a drop-off asked for, in the volunteer voice | Case 45, Case 325 |
| `tests/schedule/sheets.test.ts` | a pickup asked for | Case 46, Case 325 |
| `tests/schedule/sheets.test.ts` | once the Sheet log shows it scheduled: no date, just that it is scheduled | Case 261, Case 325 |
| `tests/schedule/sheets.test.ts` | their own sheets, or sheets that reached them | Case 31, Case 325 |
| `tests/schedule/sheets.test.ts` | no answer yet asks for one | Case 32, Case 325 |
| `tests/schedule/sheets.test.ts` | a count left blank still reads | Case 32 |
| `tests/schedule/sheets.test.ts` | returnLine words every way back | Case 47, Case 79 |
| `tests/schedule/sheets.test.ts` | the return default follows how the sheets came | Case 47 |
| `tests/schedule/sheets.test.ts` | a tag turns red three days before the shift with no giver | Case 395 |
| `tests/schedule/sheets.test.ts` | the ready, set and ask tags | Case 390, Case 413 |
| `tests/schedule/sheets.test.ts` | once someone is named to bring or hand over the sheets, the tag says Sheets assigned (B2) | Case 390, Case 413 |
| `tests/schedule/sheets.test.ts` | Onboarding form not on file and No address are red | Case 50, Case 214, Case 390 |
| `tests/schedule/sheets.test.ts` | Says they have sheets is limonite until assigned | Case 244, Case 390 |
| `tests/schedule/sheets.test.ts` | the gaps name what Lea needs on record, in order | Case 50 |
| `tests/schedule/sheets.test.ts` | the first screen asks if they went | Case 75 |
| `tests/schedule/sheets.test.ts` | report steps: count and back are skipped with the petition off | Case 279, Case 280, Case 281 |
| `tests/schedule/sheets.test.ts` | got none and holding sheets goes to the blank sheets question | Case 81 |
| `tests/schedule/sheets.test.ts` | with the petition off, a skipped place step ends at thanks | Case 280 |
| `tests/schedule/sheets.test.ts` | way back words name each way | Case 79 |
| `tests/schedule/sheets.test.ts` | giving blank sheets back goes to the way-back rows | Case 81 |
| `tests/schedule/sheets.test.ts` | what happens next is worded from the sign-up answer | Case 45, Case 46, Case 325 |
| `tests/schedule/sheets.test.ts` | no word sheets.ts builds carries an em dash | Case 207 |
| `tests/schedule/sheets.test.ts` | the spec line | Case 388 |
| `tests/schedule/sheets.test.ts` | a way back dated as an ISO date reads as date words (B9) | Case 388, Case 432 |
| `tests/schedule/sheets.test.ts` | other ways back, a blank report, and an older shift by its date | Case 388 |
| `tests/schedule/sheetsTag.test.ts` | "I already have sheets" is in hand | Case 33, Case 325 |
| `tests/schedule/sheetsTag.test.ts` | a done delivery is in hand | Case 33, Case 325 |
| `tests/schedule/sheetsTag.test.ts` | their own "I got them" is in hand | Case 61, Case 325 |
| `tests/schedule/sheetsTag.test.ts` | any other booking is on the way | Case 325 |
| `tests/schedule/sheetsTag.test.ts` | an open ask for more turns in hand back to on the way | Case 33, Case 72, Case 122 |
| `tests/schedule/sheetsTag.test.ts` | a delivery done after the ask turns the tag back to in hand | Case 33, Case 72, Case 122 |
| `tests/schedule/sheetsTag.test.ts` | a delivery done before the ask does not | Case 33, Case 72 |
| `tests/schedule/sheetsTag.test.ts` | petition off: no tag | Case 325 |
| `tests/schedule/sheetsTag.test.ts` | the on-the-way tag says we will contact them, never Tentative (B6, 2026-12-12) | Case 325 |
| `tests/schedule/sheetsTag.test.ts` | a scheduled drop-off or pickup reads Booked, unless an ask for more is open (B7) | Case 325 |
| `tests/schedule/sheetsTag.test.ts` | in hand means have, print, or the tag read without an ask | Case 33, Case 122 |
| `tests/schedule/signatureCount.test.ts` | verified only | Case 97 |
| `tests/schedule/signatureCount.test.ts` | counted only | Case 97 |
| `tests/schedule/signatureCount.test.ts` | reported only | Case 97 |
| `tests/schedule/signatureCount.test.ts` | all three: verified wins | Case 97 |
| `tests/schedule/signatureCount.test.ts` | none: no count | Case 97 |
| `tests/schedule/signatureCount.test.ts` | counted differing from reported: counted wins | Case 97 |
| `tests/schedule/signatureCount.test.ts` | a zero is a count, not a blank | Case 97 |
| `tests/schedule/signatureCount.test.ts` | sumKnown: null when nothing is known | Case 303 |
| `tests/schedule/spotFilter.test.ts` | time of day splits at noon and 5 pm | Case 26, Case 443 |
| `tests/schedule/spotFilter.test.ts` | when=3d shows today and the next two days only | Case 232 |
| `tests/schedule/spotFilter.test.ts` | the ward narrows, null means all, and a spot with no ward shows under All only | Case 222 |
| `tests/schedule/spotFilter.test.ts` | the ward combines with when and time of day | Case 26, Case 222 |
| `tests/schedule/spotFilter.test.ts` | an unknown when or tod falls back to the default | Case 26, Case 232, Case 446 |
| `tests/schedule/spotFilter.test.ts` | reads 6 or "Ward 6"; anything else is All | Case 442 |
| `tests/schedule/spotFilter.test.ts` | each filter narrows, they combine, and old days= params are ignored | Case 222, Case 223 |
| `tests/schedule/spotFilter.test.ts` | unknown values and old days= are no filter, and the defaults stay out of the address | Case 222, Case 223 |
| `tests/schedule/spotFilter.test.ts` | the Ward keys are the wards with an open spot, in Ward 1 to 8 order, plus the chosen one | Case 222 |
| `tests/schedule/spotFilter.test.ts` | is true for a spot that starts before a held shift ends | Case 23 |
| `tests/schedule/spotFilter.test.ts` | is false for a spot that starts when the held shift ends, or on another day | Case 218 |
| `tests/schedule/steps.test.ts` | lists the four steps in order with their names | Case 145 |
| `tests/schedule/steps.test.ts` | maps a message kind to its step | Case 145 |
| `tests/schedule/steps.test.ts` | knows a step slug | Case 145 |
| `tests/schedule/templateDefaults.test.ts` | one for every email, each one the check passes | Case 140, Case 141, Case 362 |
| `tests/schedule/templateDefaults.test.ts` | the group's name is written in from the argument | Case 140 |
| `tests/schedule/templateDefaults.test.ts` | every case, live and mirror, own words and template | Case 140, Case 207 |
| `tests/schedule/templateDefaults.test.ts` | default template matches builder words (${key}, ${what}, ${mode}) | Case 140 |
| `tests/schedule/templateDefaults.test.ts` | the Runner and the two other reminder templates are gone (2026-12-09) | Case 139, Case 140 |
| `tests/schedule/templateDefaults.test.ts` | a changed template changes the email while SMS keeps built-in wording (per template key) | Case 364 |
| `tests/schedule/templateDefaults.test.ts` | every email has a case, except workbook-only emails | Not crossed (plumbing) |
| `tests/schedule/templateDefaults.test.ts` | A spot opened up and Lost link are gone | Case 140, Case 149 |
| `tests/schedule/templateDefaults.test.ts` | a templated reminder keeps its text in today's words | Case 364 |
| `tests/schedule/templateDefaults.test.ts` | {new shift} carries its lead-in, or is the called-off line | Case 351 |
| `tests/schedule/templateDefaults.test.ts` | {when} uses the builder\'s today | Case 356 |
| `tests/schedule/templateDefaults.test.ts` | the week puts the organizer's note above the template | Case 147, Case 359 |
| `tests/schedule/templates.test.ts` | every email has a name and its rules: each must fill-in is one it may use, each a known fill-in | Case 140, Case 141 |
| `tests/schedule/templates.test.ts` | is missing and red for no template | Case 141 |
| `tests/schedule/templates.test.ts` | is blank for an empty subject or body | Case 141 |
| `tests/schedule/templates.test.ts` | names an unknown fill-in | Case 141 |
| `tests/schedule/templates.test.ts` | finds a fill-in that does not fit | Case 141 |
| `tests/schedule/templates.test.ts` | refuses a many-line fill-in in a subject | Case 141 |
| `tests/schedule/templates.test.ts` | needs the link | Case 141 |
| `tests/schedule/templates.test.ts` | the merged reminder may use either link, and needs neither (2026-12-09) | Case 362 |
| `tests/schedule/templates.test.ts` | holds bracketed lines, amber | Case 362 |
| `tests/schedule/templates.test.ts` | is ok otherwise, green | Case 362 |
| `tests/schedule/templates.test.ts` | follows the order of precedence | Case 141 |
| `tests/schedule/templates.test.ts` | the Runner fill-ins and {long date}, which only A spot opened up used, are gone | Case 141 |
| `tests/schedule/templates.test.ts` | the reminder's default keeps Plans changed? and has no yes or no line (2026-12-10) | Case 140 |
| `tests/schedule/templates.test.ts` | ignores case and end spaces | Case 140 |
| `tests/schedule/templates.test.ts` | puts values in once and never again | Case 358 |
| `tests/schedule/templates.test.ts` | normalizes names | Case 357 |
| `tests/schedule/templates.test.ts` | takes a line out when its value is null | Case 359 |
| `tests/schedule/templates.test.ts` | keeps [bracket] lines in lines as held, out of the body | Case 360 |
| `tests/schedule/templates.test.ts` | has no double blank lines or blank ends | Case 359 |
| `tests/schedule/templates.test.ts` | trims a subject to one line | Case 359 |
| `tests/schedule/templates.test.ts` | returns null when a used link has no value | Case 361 |
| `tests/schedule/templates.test.ts` | reads only values it was given, never inherited ones | Case 358 |
| `tests/schedule/wards.test.ts` | lists the eight wards | Case 442 |
| `tests/schedule/wards.test.ts` | reads wards whatever the separator, once each | Case 442 |
| `tests/schedule/wards.test.ts` | ignores neighborhood text and wards outside 1 to 8 | Case 442 |
| `tests/schedule/wards.test.ts` | reads a place Area | Case 442 |
| `tests/scrollReset.test.ts` | src/ uses no data-sveltekit-noscroll | Not crossed (plumbing) |
| `tests/scrollReset.test.ts` | the volunteer page keeps scroll on the calendar, the filters and the day sheet | Case 457 |
| `tests/scrollReset.test.ts` | no Pick this shift link sits inside a scroll-keeping container | Case 458 |
| `tests/server/safeBack.test.ts` | unsafe return paths (protocol-relative, backslashes, external origins, javascript links, whitespace, control tabs, empty, null, or non-string) fall back | Case 183 |
| `tests/server/safeBack.test.ts` | an encoded backslash stays a path on this origin | Case 183 |
| `tests/server/safeBack.test.ts` | safe relative paths (/updates, /people?group=3&q=a b, /schedule?zoom=1&day=2026-12-04) pass through unchanged | Case 183 |
| `tests/smoke.test.ts` | names the app and links to Google sign-in | Case 165, Case 167 |
| `tests/styles/materials.test.ts` | .key-row and .key-quiet are raised metal and sink when pressed | Case 452 |
| `tests/styles/materials.test.ts` | a details summary that is not a key has an edge and a chevron | Case 452 |
| `tests/styles/materials.test.ts` | a link chip or cell with a state class is raised and sinks when pressed | Case 452 |
| `tests/styles/materials.test.ts` | the summary strip links are raised and sink when pressed | Case 452 |
| `tests/styles/materials.test.ts` | status words stay flat: only links with a state class are raised | Case 452 |
| `tests/styles/materials.test.ts` | a summary that is a key sinks while its menu is open (it is raised through .key-row) | Case 452 |
| `tests/styles/materials.test.ts` | the summary strip wraps on a phone | Case 453 |
| `tests/styles/materials.test.ts` | every raised rule of change 38 has its flat fallback (canon rule 7) | Case 453 |
| `tests/styles/materials.test.ts` | a link in a heading is underlined | Case 453 |
| `tests/submitOnce.test.ts` | the first press goes through and disables the buttons; a second is stopped | Case 200 |
| `tests/submitOnce.test.ts` | buttons are disabled after the press is read, not before | Case 200 |
| `tests/submitOnce.test.ts` | a GET form (a filter) is left alone | Case 201 |
| `tests/submitOnce.test.ts` | a page shown again makes its forms live again | Case 456 |
| `tests/submitOnce.test.ts` | the pressed button says Saving and the page is told; the other buttons only go quiet (Dennis, 2026-12-12) | Case 454 |
| `tests/submitOnce.test.ts` | Enter on a one-button form marks that button | Case 200 |
| `tests/submitOnce.test.ts` | Saving waits for the press to be read, like the disabling | Case 454 |
| `tests/submitOnce.test.ts` | a GET form shows no Saving | Case 201 |
| `tests/submitOnce.test.ts` | a page shown again clears Saving and tells the page | Case 456 |
| `tests/sync/cancelAndRebook.test.ts` | putback fills the row that cancel reopened before another open row of the shift | Not crossed (spreadsheet or sync) |
| `tests/sync/cancelAndRebook.test.ts` | putback falls back to another open row when the reopened row was taken | Not crossed (spreadsheet or sync) |
| `tests/sync/cancelAndRebook.test.ts` | putback moves an open top-up ask to the new booking and rewrites For shift and Notes | Case 271, Case 277 |
| `tests/sync/cancelAndRebook.test.ts` | a fresh booking of the same date, start, end and place moves an open ask whose booking is cancelled | Case 277 |
| `tests/sync/cancelAndRebook.test.ts` | a fresh booking of a different slot leaves the open ask alone | Case 277 |
| `tests/sync/cancelAndRebook.test.ts` | switching an undelivered request to have sets Sheets = 0 and Notes = "Asked for <n>, not needed: has sheets" | Not crossed (spreadsheet or sync) |
| `tests/sync/cancelAndRebook.test.ts` | keeps a hand-typed cell untouched when switching to have | Not crossed (spreadsheet or sync) |
| `tests/sync/cancelAndRebook.test.ts` | does not change a row that was already delivered | Case 125 |
| `tests/sync/cancelAndRebook.test.ts` | does not change a row where another booking\'s request still lives | Case 125 |
| `tests/sync/scheduledNeverWritten.test.ts` | booking with a sheets answer, I need more sheets, Change and the report | Case 424 |
| `tests/sync/sheetLog.test.ts` | a new stack links the person\'s open Sheet log row before claiming one | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | with no open stack row, the lowest open row is claimed with Circulator and Sheets together | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a claim without Circulator is refused | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a second stack never takes a row another stack holds | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | no open row left: the app adds a row with a new ID and writes to it (W6 reversed) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | Problems asks for a count when a waiting stack has none, and stays quiet while a row is free (deferred 4b) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | an unlinked stack claims nothing until linked again | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a sheets answer never joins an unlinked stack: it opens a new stack that writes its row (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | moved and mirror groups queue nothing | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | each write expects the person\'s Circulator and the three on columns as last read | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a cell Dennis typed is never written over | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a cell already holding the value is not written again | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | planned columns freeze at their on date | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a clear blanks only the app\'s values and never Circulator or Sheets once delivered | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a plain call never blanks a cell | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a clear that leaves the row empty frees it | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a clear frees a row whose Status holds a formula | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a pending untried write for the row is replaced, a taken one is not | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | ID, Status, Signatures counted, Signatures verified and the workbook-summed columns are refused | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a no-row or duplicate answer releases the link | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a claim held or given up for any answer releases the link | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a changed answer on a linked row is held and keeps the link | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a no-row failure on Shifts is held at once instead of retrying | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | parity skips a cleared row and a cell Dennis retyped | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | no cell value is logged | Case 184 |
| `tests/sync/sheetLog.test.ts` | stack cells are written in the workbook\'s own words | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a pickup given to a runner or a member names them in Handoff location (2026-12-07) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | "At the shift" (a member on a pickup) says so in Handoff location, with who hands them over (eight-volunteer run) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a drop-off with no address given takes the address on People, with the drop-off note after it while the Sheet log has no Delivery instructions (2026-12-07) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | with a Delivery instructions column on the Sheet log, the drop-off note goes there and the address alone to Handoff location (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | since the changeover cleanup (D9-36), a Sheet log still under its old header names does not read | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | since the changeover cleanup (D9-36), a write queued under an old header name is not the app\'s last value under the new one | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a drop-off with no address on People says to ask for one (eight-volunteer run) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | Collection scheduled is written only from a collection day the organizer chose | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a stack of own sheets writes nothing until a report has a count above 0, then claims a row with Notes "Own sheets" | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | an undelivered linked stack switched to own sheets writes Sheets = 0 and Asked for <n>, not needed: has sheets (C) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a request with a giver named keeps Who delivers when it switches to own sheets, so the giver can be told (2026-12-11) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | the count is never written to the Sheet log: the workbook sums Shifts by Stack ID (2026-12-08) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | only a pickup or a drop-off writes before a giver is named; print, unsure and own sheets wait (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a report naming a keeper or a member sets the collector cells over the sign-up plan | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | the newest plan\'s collector is Who collects | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | newest way-back answer wins on pickup-only and delivered stacks, with plain Notes (2026-12-12) | Case 80 |
| `tests/sync/sheetLog.test.ts` | a pickup writes Circulator, Sheets, Volunteer picks up and the place, and never Drop-off/pickup scheduled | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a drop-off writes Circulator, Sheets and Handoff location, and never Who delivers or Drop-off/pickup scheduled | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | Handoff location gets the place only; the drop-off note goes to Delivery instructions when the Sheet log has it (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | the count is the stack\'s, else the answer\'s, and the newest answer decides | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | the collector cells and Collection scheduled still come with the request | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | naming a giver gives the giver\'s name and the place, and never a day (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a pickup answer writes its row at once, with no Drop-off/pickup scheduled | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a row deleted from the Sheet log comes back on the next read while the booking holds its spot (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a row deleted after its booking was cancelled does not come back: the stack is closed (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a drop-off answer writes the address, and no Who delivers and no day, even with a day wanted | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a Who delivers typed in the workbook survives every later save | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a pickup turned into a drop-off clears the Volunteer picks up the app wrote | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | own sheets write nothing until a report, and a moved group writes nothing | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | changing the plan rewrites the app\'s cells; dropping it blanks them | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a drop spot\'s keeper is written by display name, never an email | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a stack whose answer is not a pickup or a drop-off takes no row before a giver is named | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a read that finds another Circulator on the linked row drops the link | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a read that no longer finds the linked row drops the link | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a claim racing a read keeps its link | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a read that shows Picked up on closes the stack | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a stack given before any write takes its row on the next read, adding one when none is open | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a row typed in other case for the person links, its writes land, and the check keeps it | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a row picked up is not an open stack | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a claim for another name is refused | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a clear on a stack with no row links nothing | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a Sheet log write held for a gone row has its own words | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | the workbook giver: Who delivers on the open stack, and only there (Shifts Deliverer went 2026-12-08; its column 2026-12-10) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | the batched last app value agrees with the per-row one on every row | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a Who delivers still holding the app\'s value for an unassigned plan is not a giver | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | other words: Dennis\'s value is listed with the app\'s | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a stack whose row changed is linked again by the read itself, with no item (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a dropped stack is still an item with Link again until a read mends it | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | Link again links or claims and writes again | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a synced cancel never clears the Sheet log by itself | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | Clear the app\'s cells blanks only the app\'s values | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | Keep it leaves the row and drops the item | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | Undo of naming the giver writes the earlier value or a blank | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | Undo the guards refuse still reverts the app and says the Sheet log kept Dennis\'s words | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | Undo of a finished report on a delivered stack is a plain Undo | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | Clear on a delivered stack keeps the frozen cells and claims no words of Dennis\'s | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a delivery run on the shift day is flagged in its own words; a member at the shift is not (I1) | Case 60, Case 260 |
| `tests/sync/sheetLog.test.ts` | Link again logs only what it set, so a later link does not block its Undo | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | other words on the Sheet log are an item | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | Give it to writes the ask\'s own Sheet log row and leaves the older lot\'s row as it was | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | with no open Sheet log row left, the ask adds a row, and Give it to says Saved only once it is in the workbook | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a Give it to whose Sheet log write fails says it is not in the workbook, never just Saved | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | Undo of Give it to blanks the giver on the ask\'s row, keeps the request, and touches nothing else | Not crossed (spreadsheet or sync) |
| `tests/sync/sheetLog.test.ts` | a second ask the same day never rewrites one already given: it gets its own stack and row (fix round 2, N2) | Case 273 |
| `tests/sync/sheetLog.test.ts` | a later booking\'s plan never joins the ask\'s stack, so Undo of the ask leaves that plan its stack (B1 M6) | Case 120 |
| `tests/sync/sheetLog.test.ts` | book with have, ask for 5 dropped off, Change to pick up 3: one Sheet log row, reading pickup and 5 + 3 = 8 (B4) | Case 328 |
| `tests/sync/sheetLog.test.ts` | a second answer from the same booking replaces its own part, never adds twice: 5 + 3, then 5 + 4 (B4) | Case 328 |
| `tests/sync/sheetLog.test.ts` | switching the joined booking back to I already have sheets takes its 3 back out: the ask and its row read 5 (B3) | Case 328 |
| `tests/sync/sheetLog.test.ts` | an ask joined before counts added (it took the booking\'s 3) stays as it is when that booking switches to have (B3) | Not crossed (plumbing) |
| `tests/sync/sheetLog.test.ts` | an Undo of the ask is refused once the answer joined it, so no plan loses its stack (B1 M6); Undo of the Change puts the ask back | Case 329, Case 204 |
| `tests/sync/sheetLog.test.ts` | an ask already given is never rewritten: the answer keeps a lot of its own | Case 330 |
| `tests/sync/sheetLog.test.ts` | a row already delivered is never rewritten: the answer keeps a lot of its own | Case 330 |
| `tests/sync/sheetLog.test.ts` | a booking whose person has no open ask saves on its own stack as before | Case 328 |
| `tests/words.test.ts` | every problem kind in KINDS (6 template error kinds and 19 workbook problem kinds) has its plain-word message | Case 141 |
| `tests/words.test.ts` | a made-up kind still gets words | Not crossed (spreadsheet or sync) |
| `tests/words.test.ts` | every fetch failure kind | Not crossed (spreadsheet or sync) |
| `tests/words.test.ts` | a missing service account key has its own words, with no promise to try again | Not crossed (spreadsheet or sync) |
| `tests/words.test.ts` | a missing tab and a missing header name what is missing | Not crossed (spreadsheet or sync) |
| `tests/words.test.ts` | anything else gets the fallback | Not crossed (spreadsheet or sync) |
| `tests/words.test.ts` | a missing tab with no name still gets words | Not crossed (spreadsheet or sync) |
| `tests/words.test.ts` | splits the stored text into a kind and a detail | Not crossed (spreadsheet or sync) |
| `tests/words.test.ts` | says when, in the group time zone | Not crossed (spreadsheet or sync) |
| `tests/words.test.ts` | before any good read | Not crossed (spreadsheet or sync) |
| `tests/words.test.ts` | a bad time zone does not crash | Not crossed (spreadsheet or sync) |
| `tests/workbook/cells.test.ts` | table of input-to-expected cases for parseDate, parseTimeRange, parsePhone, parseYes, parseStatus, parseAttendance, and parseSpots | Case 188, Case 189, Case 435, Case 447 |
| `tests/workbook/cells.test.ts` | a row whose only content is a Sheets error value is blank | Not crossed (spreadsheet or sync) |
| `tests/workbook/cells.test.ts` | an error code followed by Google\'s explanation is an error value | Not crossed (spreadsheet or sync) |
| `tests/workbook/cells.test.ts` | typed text that starts with # is not an error value | Not crossed (spreadsheet or sync) |
| `tests/workbook/cells.test.ts` | an error value beside typed text keeps the row | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | (1) a workbook with Places and no Locations or Events tab reads | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | (2) a workbook with Locations and Events and no Places reads as before | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | (3) every place and event gets the same key and record either way, and so do shifts and bookings | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | today's layout, with every column that is coming out, reads exactly as the trimmed one | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | a Location reads Send volunteers | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | an Event is bookable when Send volunteers is ticked, whatever its old Status says | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | an Event read from Places is never private, even with Confidential ticked | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | keys match even when two places share a name: the second still gets #2 | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | when the workbook has Places, Locations and Events are ignored, even if they are still there | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | a Places tab titled in other capitals is still Places | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | a workbook without Send volunteers stops the read and names it | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | a missing Places header stops the read and names Places | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | a row goes to its table by Type, and each row is recorded under Places | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | Send volunteers ticked: Test Plaza is an unticked location, Example Street Fair a ticked event | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | a Status of Suggested is not offered, even with Send volunteers ticked | Case 108 |
| `tests/workbook/places.test.ts` | a Status of Done is not offered either; Active and blank are | Case 108 |
| `tests/workbook/places.test.ts` | a Places tab without a Status column still reads | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | an event takes its time from Start time and End time when both are filled, else from Hours (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | an event shift with no Spots on Shifts means 2 spots | Case 112 |
| `tests/workbook/places.test.ts` | a Type that is neither Location nor Event is listed and not placed | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | Type is read in any capitals | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | a Location with no name is no-name; an Event with a text date is date-as-text | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | a row with only automatic values or checkboxes is blank | Not crossed (spreadsheet or sync) |
| `tests/workbook/places.test.ts` | Places Priority column sets priority=true for TRUE and false for FALSE, blank or missing column | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | norm trims, lowercases and makes inner spaces one | Case 190 |
| `tests/workbook/read.test.ts` | a person is keyed by email, then phone digits, then name | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | place, event, shift and booking keys | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | the made-up workbook reads with no problems and balanced counts | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | the result carries keyed, typed rows ready to store | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | Shifts names match People without case or spacing | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a volunteer name that matches two people is listed, not guessed | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | an unknown volunteer and an unknown location are listed with tab and row | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a Shifts location matches an Events row by name and date, not by name alone | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a row with no volunteer is an open shift with no booking; it still needs a known place | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | three rows for one place, date and time make one shift with three bookings | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | spots fall back from the Spots cell to the place, then to 2 | Case 112 |
| `tests/workbook/read.test.ts` | a later row for the same shift gives the spots when the first has none | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a person on overlapping shifts is double-booked; Moved and Cancelled do not count | Case 23, Case 218 |
| `tests/workbook/read.test.ts` | a row on three overlapping shifts is listed once | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a shift over its spots is listed once | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a blank Status is pencilled; Tentative, Confirmed with sheets and Confirmed, sheets scheduled map to booked and confirmed | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | an event keeps its Status as typed: Going and Maybe are not lost | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a Confidential event is private; a Going event is bookable | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | an unknown person on Availability or the Sheet log is listed and not placed | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | two source rows with the same key: the second gets #2 | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | every row is in originals with its tab and row number | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | counts balance when rows have problems | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | Review Focus 3: rows with only checkboxes, computed values or unread columns are not counted or listed | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a Locations row with no name is no-name and is not a place | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | never throws on any value in a date column: People, Shifts, Events, Availability, and Sheet log date headers | Case 447 |
| `tests/workbook/read.test.ts` | reading the same workbook twice gives the same keys | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a log tab titled "Sheet Log" reads the same as "Sheet log" | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a missing tab returns ok: false and names it | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a missing header returns ok: false and names the tab and header | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | an Availability week that is not a Monday moves to its Monday and is listed | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a shift at an event on another day is listed as event-other-day, not unknown-place | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a Locations Address column is read when the workbook has one, and not required | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | since the changeover cleanup (D9-36), each old Sheet log header no longer reads: the new header is missing | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | Delivery instructions is optional on the Sheet log (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | old Sheets and Sheet handoffs tabs, still in a workbook, are ignored | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | rows are keyed by their ID, so moving a row keeps its key | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | two rows with one ID: the second gets #2 and both are placed | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a Sheet log row with only an ID is listed as open, not as a stack | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a Sheet log ID on two rows is same-id-twice and never restamped | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a row with no ID is listed as a problem, not dropped: it is placed, keyed by its row | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a request, an out stack, an overdue stack and a stack that is back each land as the screens read them | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a pickup with no count carries no count, even when the old Signatures reported is still there | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a workbook that still has the four retired tabs reads identically and ignores them | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a workbook without Availability reads, with no availability rows (P4-10) | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | DC resident "N, registered" is not a resident, with no problem | Case 309 |
| `tests/workbook/read.test.ts` | each sheet request has no date asked, even when People still has Onboarded | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a workbook that still has the columns phase 4 deleted reads the same, and they are not read (2026-12-08) | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a Shifts row at Went is placed as confirmed with attendance came; No-show with no-show | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | Signatures reported is read onto the booking | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | Buddy and Stack ID are read onto the booking | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | Buddy reads the button words: Wants Buddy wants one, No Buddy Wanted does not (Dom, 2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | since the changeover cleanup (D9-36), an old Buddy word (Yes, "Wants one", No, a name) reads as not asked and is listed as unknown-buddy-word | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | a Sheet log without Reported on shifts reads, with no signatures on hand | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | Turned in to campaign is made once Signatures verified is filled, dated Picked up on | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | the new header reads | Not crossed (spreadsheet or sync) |
| `tests/workbook/read.test.ts` | since the changeover cleanup (D9-36), the old header "Wants to petition near" no longer reads: the header is missing | Not crossed (spreadsheet or sync) |
| `tests/workbook/startOnly.test.ts` | a single clock time with am or pm reads as a start; anything else does not | Case 433 |
| `tests/workbook/startOnly.test.ts` | it shows the start alone | Case 113 |
| `tests/workbook/startOnly.test.ts` | for overlaps and "has it ended", an unknown end is one hour after the start | Case 321 |
| `tests/workbook/startOnly.test.ts` | the reader places a start-only row: end blank, no problem listed | Not crossed (spreadsheet or sync) |
| `tests/workbook/startOnly.test.ts` | an unreadable Time is still listed | Not crossed (spreadsheet or sync) |
| `tests/workbook/startOnly.test.ts` | a start-only shift counts as an hour for double bookings | Case 321, Case 23 |
| `tests/workbook/tabs.test.ts` | returns the fixture rows with no problems | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | skips a blank row in the middle and does not count it | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | rows with only checkboxes, computed values or unread columns are skipped and not counted | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a tab with headers only has no rows and no problems | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | rows carry their sheet row number and the whole original row | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | an extra column value is kept in original and breaks nothing | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | reads a person into typed fields | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a person with no name is a no-name problem and is not placed | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a short phone is a problem and the person is still placed | Case 435 |
| `tests/workbook/tabs.test.ts` | a blank phone is not a problem | Case 435 |
| `tests/workbook/tabs.test.ts` | problems never hold a cell value | Case 184 |
| `tests/workbook/tabs.test.ts` | a Shifts tab with the column reads the same rows, and the value is not read into any field | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | reads a shift into typed fields | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a shift with a text date is one date-as-text problem and is not placed | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a date serial of 3000000 or 2025550123 is one date-unreadable problem and the shift is not placed | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a row with only a Spots result is skipped | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | an unreadable time is a problem and the shift is not placed | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a status of Maybe is unknown-status and the shift is not placed | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | Status alone decides: Tentative with Emails sent Confirmation stays booked | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | the new Status list reads (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | since the changeover cleanup (D9-36), Asked and plain Confirmed are unknown-status and the shift is not placed | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a Shifts Caller column is not read (2026-12-09) | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a row with several problems lists each once | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | spots fall back to null when the cell is not readable | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | volunteer and location are trimmed text, not matched | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a blank required date is a no-date problem and the row is not placed, on every dated tab | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a blank Shifts Time is listed, not placed, and the counts balance | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a blank status with a volunteer is pencilled and raises no problem | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a shift with no volunteer and no status is an open shift: placed, nulls, no problem | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | reads times, and an unreadable Hours cell is a problem but the event is placed | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a blank Hours cell is not a problem | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a text date is a problem and the event is not placed | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a text Week of makes an availability problem and the row is not placed | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a text Asked on is a problem but the availability row is placed with a null date | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | an impossible Asked on serial is date-unreadable; the row is placed with a null date | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | Sheet log rows are read from row 2, one per stack, with their IDs | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a row stamped with an ID and nothing typed is blank; a typed row with no ID is read with a null ID | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | a Sheet log date typed as words is a problem; the row is still read with that date blank | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | due back is Due back as typed, else Delivered on plus the overdue days, else none | Case 326 |
| `tests/workbook/tabs.test.ts` | a row with no name but other read cells is no-name and is not placed | Not crossed (spreadsheet or sync) |
| `tests/workbook/tabs.test.ts` | reads a place | Not crossed (spreadsheet or sync) |
