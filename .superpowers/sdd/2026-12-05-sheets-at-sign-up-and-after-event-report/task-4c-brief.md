### Task 4c: A stack's cells from the records, the link check, and the workbook's giver (W4, W5, W8, W9, W10, S14)

**Files:**
- Modify: src/lib/server/sync/sheetLog.ts (Task 4b), `src/lib/server/mirror/run.ts` (after a good synced read), `src/lib/server/mirror/store.ts` (the link check in the read's transaction; `applyRead` leaves rows with a pending write out of `sheet_log_open`, PF3)
- Test: tests/sync/sheetLog.test.ts, `tests/mirror/run.test.ts`

**Interfaces:**
- Produces: `stackCells(s: StackFacts): Partial<Record<SheetLogHeader, string>> | null` (pure), the W3 table in W8's words. `StackFacts` holds the person's name, the stack's sheets, its plans (has, giver kind and display name, `assigned_at`, giver day, deliver_to, pickup place, collector display name, collector set at, collect_on, return how and where, keeper display name), its reports (booking key, shift date, signatures, report date, `w2Skipped` from `shift_report.w2_skipped` (PF7), `return_how`, `return_where`, and the handover member's display name (PF6)), and the known Delivered on. Null until some plan of the stack has `assigned_at` set with a giver other than `own` (PF5, W3, W9; the rule of `stacksWaitingForRow`), so an answer with no giver named writes nothing. Rules: Who delivers "Volunteer picks up" with the place in Deliver to for a pickup, else the giver's name; Who picks up, Pick up at and Petition Keeper come from the latest report's way back when that report names a collector (a drop spot with a keeper, or a member handover), else from the sign-up plan's return (PF6); Who picks up "Volunteer drops off" with the place in Pick up at for a drop-off, else the collector's name, the newest plan's collector when plans differ (PF30); Petition Keeper only for a drop spot, the keeper's display name, never an email; Due back only from `collect_on`; Signatures reported the sum of reports on shifts dated on or after Delivered on, leaving out `w2Skipped`, and Reported on the latest report's date.
- Produces: `syncStack(t: Db, orgId: string, stackId: string): Promise<Awaited<ReturnType<typeof queueSheetLog>> | null>`: reads the facts, `stackCells`, then `queueSheetLog` with cells no longer planned sent as blanks through `clear` (so an Undo or a changed plan writes the earlier value or a blank, W11).
- Produces: `checkStackLinks(t: Db, orgId: string, at: Date): Promise<string[]>`: in a good synced read's transaction; each linked stack whose row is gone or whose `sheet_request.person_key` is not the stack's person gets `releaseLink`; returns the stack ids (Updates `stack-changed`, Task 12h). It skips a stack whose row has a Sheet log write not landed before the read began (the `reapplyPending` rule, PF3), so a claim racing a read keeps its link; `applyRead` likewise leaves such IDs out of `sheet_log_open`. A linked stack whose read row shows Picked up on gets `closed_at`, untracked (PF8), so the person's next booking starts a new stack.
- Produces: `syncWaitingStacks(db: Db, orgId: string): Promise<number>`: after a good synced read, `syncStack` for each stack waiting for a row, so writes go out once Dom stamps more rows.
- Produces: `sheetLogDiffers(db, orgId): Promise<{ stackId: string; personKey: string; header: SheetLogHeader; app: string; workbook: string }[]>` for "The Sheet log has other words for Rowan's stack: Who delivers reads Morgan, the app planned Alex." and the person page's "the app planned Alex".
- Produces: `workbookGivers(db, orgId): Promise<Map<string /* booking key */, string>>` (S14): Who delivers on the person's open stack row, else the booking's `deliverer`; a cell still holding the app's last value for a stack with no assigned plan is left out (W11). `workbookCollectors(db, orgId): Promise<Map<string /* person key */, string>>`: Who picks up on the open stack row.

- [ ] **Step 1: Write the failing tests**

```ts
test('stack cells are written in the workbook\'s own words', …);
// pickup from 'Office front desk' → { 'Who delivers': 'Volunteer picks up', 'Deliver to': 'Office front desk' }
// drop-off return at a spot with keeper dana@… named Dana Organizer → { 'Who picks up': 'Volunteer drops off', 'Pick up at': 'Office front desk', 'Petition Keeper': 'Dana Organizer' }
test('Due back is written only from a pickup day the organizer chose', …); // collect_on null → no Due back key
test('a stack of own sheets writes nothing', …); // all plans own → null
test('Signatures reported sums the stack\'s reports since Delivered on, and skips what W2 skipped', …); // 34 + 20, one with w2_skipped true and 12 → '54'
test('stack cells wait for a named giver', …); // answer only → null; giver named with assigned_at → cells (PF5)
test('a report naming a keeper or a member sets the collector cells over the sign-up plan', …); // PF6
test('the newest plan\'s collector is Who picks up', …); // PF30
test('a claim racing a read keeps its link', …); // claim queued after the read began; the read shows the row with only its ID → link kept, row not in sheet_log_open (PF3)
test('a read that shows Picked up on closes the stack', …); // closed_at set; the next booking starts a new stack (PF8)
test('changing the plan rewrites the app\'s cells; dropping it blanks them', …); // through syncStack
test('a read that finds another Circulator on the linked row drops the link', …); // Dennis typed Morgan into Rowan's row → unlinked; no write queued after
test('a read that no longer finds the linked row drops the link', …);
test('a waiting stack claims a row once a read finds one', …);
test('the workbook giver: Who delivers on the open stack, else Deliverer', …);
test('a Who delivers still holding the app\'s value for an unassigned plan is not a giver', …); // W11
test('other words: Dennis\'s value is listed with the app\'s', …); // { header: 'Who delivers', app: 'Alex Sample', workbook: 'Morgan Fixture' }
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/sync/sheetLog.test.ts tests/mirror/run.test.ts` → FAIL.
- [ ] **Step 3: Implement.** `checkStackLinks` runs inside `store` after `reapplyPending` for a synced group; `syncWaitingStacks` runs in `afterSyncedRead`. Log counts only.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sync: a stack's Sheet log cells from the records, the link check, and the workbook's giver"`

---

## Phase B: Sheets at sign-up

