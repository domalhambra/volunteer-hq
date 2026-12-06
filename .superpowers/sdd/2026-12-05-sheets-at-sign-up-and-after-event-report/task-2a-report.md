# Task 2a report
Built src/lib/schedule/custody.ts (LATE, sheetsAssigned, inHand, returnPlanned, reportIn, signaturesBack, reportLocked, signaturesOf) and tests/schedule/custody.test.ts (16 tests).
RED: `npx vitest run tests/schedule/custody.test.ts` failed, module not found. GREEN: 16 passed. Full: npm test 1382 passed (74 files), npm run check 0 errors, npm run build ok.
Judgment calls: returnPlanned checks time, then address, then collector for pickup; a run's date counts as a time; 'none' returns { planned: false, gap: null }; handover with no member and no name gives 'No way back yet'; reportIn treats any non-null attendance as in (brief: each input alone); reportLocked also counts keeperReceipt; inHand: own sheets with assignedAt, or member giver with memberAtShift and shiftStarted, or sheetsOut > 0.

## Fix report
reportIn now counts attendance only when it is no-show (S12). Added showed and late cases expecting false; RED showed 1 failure, GREEN 16 passed; npm run check 0 errors.
