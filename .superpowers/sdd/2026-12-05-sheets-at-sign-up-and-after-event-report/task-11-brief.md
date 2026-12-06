### Task 11: The "How did it go?", "Ask about sheets" and Setup form messages

**Files:**
- Modify: `src/lib/schedule/messages.ts`, `src/lib/server/app/outbox.ts`, `src/routes/(app)/messages/+page.server.ts`, `src/routes/(app)/messages/+page.svelte`
- Test: `tests/schedule/messages.test.ts`, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: `howDidItGo(o: { bookingKey; personKey; name; email; shift: ShiftFacts; group; link: string | null }): Message`, `about` `report:<booking>`, kind `report`, the words of spec 7; with `link` null, the reply wording.
- Produces: `askSheets(o: { bookingKey; personKey; name; email; shift; group; link })`, `about` `sheets:<booking>`, kind `sheets`.
- Produces: `setupFormAsk(o: { personKey; name; email; link: string; group })`, `about` `setup:<person>`, kind `setup` (stop 1's "Send <first> the Setup form").
- Produces: `reportMessages(db, group, now, origin)`: one per person per shift that ended in the last `LATE.reportAskDays` days, not finished, not dismissed; never Bcc; links only when `canChange`.
- Produces: the Messages heading "Signature collection reports to ask for · <n>"; `/messages?only=<about>&from=<path>` shows one message (the job page for "Write the report ask", "Ask Robin about sheets" and "Send Sky the Setup form"); "I sent it" there returns to `safeBack(from, '/messages')`.

- [ ] **Step 1: Write the failing tests**

```ts
test('the report message carries the volunteer\'s report link', …); // "/report?booking="
test('in mirror the report message asks for a reply and carries no link', …);
test('each person on a shift gets their own report message, never Bcc', …);
test('a finished report or a dismissed message is not offered; after 3 days neither', …);
test('Ask about sheets links the sheets question for that booking', …);
test('the Setup form message carries the group\'s Setup form link', …);
test('Messages can show one message and return where it came from', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/schedule/messages.test.ts tests/routes/app.test.ts -t "report message|Ask about sheets|Setup form message|one message"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Messages: How did it go, Ask about sheets, and the Setup form"`

