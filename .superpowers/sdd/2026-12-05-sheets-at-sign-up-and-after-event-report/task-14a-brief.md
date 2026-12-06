### Task 14a: Job pop-ups across the organizer's screens (G23)

**Files:**
- Modify: the job pages' actions so each returns through `safeBack(from, ...)`: `src/routes/(app)/petition/handoff/+page.server.ts`, `src/routes/(app)/book/+page.server.ts`, `src/routes/(app)/people/[key]/call/+page.server.ts`, `src/routes/(app)/places/[key]/+page.server.ts` (change days), `src/routes/(app)/people/new/+page.server.ts`, `src/routes/(app)/import/+page.server.ts`, `src/routes/(app)/messages/link/+page.server.ts`, `src/routes/(app)/refill/+page.server.ts` (find someone)
- Modify: the keys that open them get `data-job` and `?from=` on People, the person page, the Schedule day, Who has sheets, Updates, Places and the place page, Messages, Settings, Refill and Petition (the `.svelte` files of those routes)
- Test: `tests/routes/app.test.ts`, `tests/server/safeBack.test.ts`

**Interfaces:**
- Consumes: `JobDialog` (Task 14).
- Produces: every job key on those screens is a real link with `data-job` and `from`; each job page's save redirects to `safeBack(from, <its old default>)`. One-press POST keys stay form buttons.

- [ ] **Step 1: Write the failing tests**

```ts
test('each marked screen\'s job keys carry data-job and from', …); // one per screen
test('each job page returns to from, and refuses an outside from', …); // from=https://example.invalid → old default
test('tel: and sms: links never carry data-job', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/app.test.ts tests/server/safeBack.test.ts -t "data-job|returns to from|tel:"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Job keys open in a pop-up on every marked screen, and return to the row"`

