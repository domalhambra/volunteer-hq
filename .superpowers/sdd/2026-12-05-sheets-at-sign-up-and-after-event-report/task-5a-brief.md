### Task 5a: Keys move with their booking

**Files:**
- Modify: `src/lib/server/mirror/store.ts` (`rekey`), `src/lib/server/app/book.ts` (`fillOpenRow`, Put me back)
- Test: `tests/mirror/store.test.ts`, `tests/app/book-synced.test.ts`, `tests/app/book.test.ts`

**Interfaces:**
- Consumes: `moveBookingKey` (Task 5).
- Produces: `rekey` and the re-key inside `fillOpenRow` call `moveBookingKey`, so a plan and a report follow their booking. Put me back that makes a new booking key moves the old booking's plan, stack link with it, to the new key; it never copies one (11).

- [ ] **Step 1: Write the failing tests**

```ts
test('a booking re-keyed by a read keeps its plan and its report', …); // booking:<p>|<s> → row:<ID>; planFor(row:<ID>) found
test('a refilled row\'s old booking takes its plan with it', …);
test('Put me back moves the plan and its stack to the new booking, never a copy', …); // one plan, new key, same stack_id
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/mirror/store.test.ts tests/app/book-synced.test.ts tests/app/book.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Plans and reports move with their booking's key"`

