# Task 11 report

Built howDidItGo, askSheets, setupFormAsk (messages.ts); reportMessages and oneMessage (outbox.ts); /messages heading "Signature collection reports to ask for" and ?only=&from= single-message view.
Tests run: tests/schedule/messages.test.ts and tests/routes/app.test.ts (-t messages and new tests): 25 passed. npm run check: only worktree ./$types errors in my files. Full suite not run (controller does).
RED not captured before implementing the pure message tests (written together); route tests were first run failing on fixture dates, then fixed.
Imports: outbox.ts imports nothing from sync/ (grep clean).
