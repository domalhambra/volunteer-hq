### Task 6a: The sign-up page and the synced fallback

**Files:**
- Modify: `src/routes/(public)/join/[slug]/+page.server.ts`, `src/routes/(public)/join/[slug]/+page.svelte`
- Test: `tests/routes/join.test.ts`

**Interfaces:**
- Produces: on `/join/<slug>` (moved, petition on), the optional fieldset "Petition sheets (if you picked a spot)" with the four answers (printing only when allowed) and, under "Please drop some off", the address field; one answer saved for every spot picked by `saveSheetPlan`. A person matched by email or phone is never offered the address field, and a posted address from a matched person is dropped; their drop-off saves through `saveSheetPlan` with `addressLater: true` and `deliver_to` null (PF14), the tag reads red "No address", and the line reads "Your organizer will confirm where to bring them." (S18).
- Produces: "What happens next" step about sheets from `whatHappensNext` (5.6).
- Produces: the synced fallback's booked page adds "Your organizer will ask about petition sheets when they check the booking." and never shows the question (S1).

- [ ] **Step 1: Write the failing tests**

```ts
test('the moved sign-up saves one sheets answer for every spot picked', …);
test('a new person may give a drop-off address', …);
test('a person matched by email gives no address, and a posted one is dropped', …); // plan saved (addressLater, PF14), deliver_to null; "Your organizer will confirm where to bring them."
test('What happens next is worded from the answer', …); // dropoff → "Your organizer drops sheets at the address you gave before your first spot."
test('the synced fallback never asks about sheets', …); // booked page has the organizer line
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/join.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sign-up: the sheets question, an address only for a new person"`

