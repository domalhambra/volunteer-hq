### Task 3: Settings, drop spots, Petition Keepers and printing your own

**Files:**
- Modify: `src/lib/server/app/settings.ts`, `src/routes/(app)/settings/+page.server.ts`, `src/routes/(app)/settings/+page.svelte`
- Test: `tests/routes/app.test.ts`

**Interfaces:**
- Produces: `saveSheetSettings(db, orgId, by, s: { spots: DropSpot[]; printOwn: boolean }): Promise<{ ok: true; change: string } | { ok: false; why: string }>`: up to 5 spots, names trimmed, blank rows dropped, each at most 120 characters; a taker not a member is refused ("Choose a member, or Nobody set."). It logs the history line "Drop spots saved." through `logChange` with no Undo, as `turnOnSync` does (PF10: `org` has no `org_id` and is not tracked).
- Produces: `spotKeeper(spot: DropSpot, members: { email: string; name: string | null }[]): { name: string } | null`: the keeper's display name (`memberName`), null for "Nobody set" or a taker who is no longer a member (8.6).
- Produces: Settings action `sheets`, guarded by `organizer` in every mode (the app's own). Section "Petition sheets" (petition on only): "Where volunteers can drop signed sheets" (up to 5 rows of a place, a short note, and "Who takes sheets here" with the members and "Nobody set"), hint "For example: Office front desk, weekdays 9 to 5", switch "Volunteers may print their own sheets". A spot whose keeper left shows the amber tag "Nobody takes sheets here".

- [ ] **Step 1: Write the failing tests**

```ts
test('Settings saves up to five drop spots, each with its taker, and the print switch', …);
// six rows, one blank → 5; " Sample library  " → "Sample library"; taker not a member → 400 "Choose a member, or Nobody set."
test('a viewer cannot save drop spots', …); // 403
test('the Petition sheets section shows only with the petition on', …);
test('drop spots save in mirror and synced too', …); // 303, saved
test('saving drop spots writes one history line with no Undo', …); // change row with before and after null (PF10)
test('a spot whose keeper is no longer a member reads Nobody takes sheets here', …); // remove the member → amber tag; spotKeeper → null
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/app.test.ts -t "drop spot|print switch|Petition sheets section|Nobody takes"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Settings: drop spots with their Petition Keeper, and printing your own"`

