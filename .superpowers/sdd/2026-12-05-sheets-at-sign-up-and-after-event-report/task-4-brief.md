### Task 4: The outbox's compare, expect and replace, and With circulator (W2, W7)

**Files:**
- Modify: `src/lib/server/sync/outbox.ts`, `src/lib/server/sync/sheets.ts` (`same` replaces `holds`, PF28), `src/lib/server/sync/shiftCells.ts` (`rowIdOf` moves here, PF21), `src/lib/server/app/book.ts` (imports `rowIdOf`)
- Test: `tests/sync/outbox.test.ts`, `tests/sync/sheets.test.ts`

**Interfaces:**
- Produces: one `same(cell: unknown, written: string): boolean` (PF28). The outbox's private `same` and `holds` in `src/lib/server/sync/sheets.ts` are one rule; `same` moves to `src/lib/server/sync/sheets.ts`, exported, `holds` calls it, and `outbox.ts` imports and re-exports it (the outbox imports sheets.ts, never the reverse).
- Produces: `rowIdOf(b: Pick<Booking, 'sheet_id' | 'source_key'>): string | null` moves unchanged from `src/lib/server/app/book.ts` to `src/lib/server/sync/shiftCells.ts`, exported; book.ts and outbox.ts import it there, so the outbox never imports book.ts (PF21).
- Produces: `knownCell(t: Db, orgId: string, tab: string, sheetId: string, header: string): Promise<string>`: the cell as the app last knew it (PF1, following W7's "the way the outbox already does"): the last good read's cell for that row, then every write for that cell since that read began that is not held or given up, landed or pending, oldest first. Built like `identityOf`, which counts queued writes. So a second change queued while the first is taken expects the first's value, and is neither held `changed` nor skipped.
- Produces: `lastAppValue(t, orgId, tab, sheetId, header): Promise<string | null>`: the newest value the app wrote or queued for that cell (PF1): landed and pending writes count; held and given-up writes, and writes created before `org.sync_since` (5.7), do not. Null when none.
- Produces: `replaceUntried(t, orgId, w: { tab: string; sheetId: string; cells: Cells; expect: Cells }): Promise<boolean>`: one conditional `update ... where written_at is null and held_at is null and given_up_at is null and next_try_at is null and tries = 0` on the newest pending write for that row. The replace merges (PF4): cells are the old write's cells plus the new ones, the new value winning a header both hold; expect is the old write's expect, plus the new expect for headers the old write did not touch. So a claim (Circulator and Sheets) replaced by a later partial change still writes Circulator and still expects it blank. True when it replaced; false when no such write, and the caller queues a new one.
- Produces: `queueWrite` takes an optional `about: string` (kept in the database, shown on Problems, never logged).
- Produces: `queueOwnRow(t: Db, orgId: string, bookingKey: string, cells: { 'With circulator': string }): Promise<{ queued: string[]; skipped: { header: string; why: 'not-synced' | 'no-row-id' | 'typed-by-hand' | 'retrieved' }[] }>`: not synced → `not-synced`; no row ID (`rowIdOf`) → `no-row-id`; Retriever, In field hands or Validated filled → `retrieved`; `knownCell` non-blank and not `same` as `lastAppValue` → `typed-by-hand`; else `replaceUntried`, or one `update` on Shifts expecting the known value.

- [ ] **Step 1: Write the failing tests**

```ts
// with the synced made-up workbook of tests/app/book-synced.test.ts and tests/helpers/fakeSheets.ts
test('a count is queued on the booking\'s own row only', …); // one sheet_write: tab 'Shifts', Avery's ID, cells { 'With circulator': '34' }, expect 'With circulator': ''
test('a number Dennis typed is never written over', …); // read shows 30 → skipped typed-by-hand, no write
test('the app\'s own value read back is not typed by hand', …); // queue 34, drain, read 34, queue 36 → expect '34'
test('a date the app wrote reads back as a serial and is still the app\'s', …);
// lastAppValue '2026-12-10', read cell 46366 → same → a plan change queues a write (W7)
test('nothing is queued once Retriever, In field hands or Validated is filled', …); // each alone → 'retrieved'
test('three quick changes send one write', …); // '30', '32', '34' before a drain → 1 pending, cells '34'
test('a write a drain has taken is never replaced', …);
// drain paused mid-call (writer awaits a promise): queue '36' → a second write expecting '34', since the taken write counts (PF1); the first lands as '34', the second as '36', nothing held
test('a write held or given up is not the app\'s last value', …);
test('a held or given-up write is not what the app knows of the cell', …); // held '34' → the next write expects the read's '' (PF1)
test('a pending write is the app\'s last value', …); // queue '34', no drain, read '' → queueOwnRow '36' replaces, not typed-by-hand (PF1)
test('a replace keeps cells the new change leaves out, and the old expect', …); // pending { Circulator, Sheets } expecting Circulator '' + { Sheets '45' } → both cells, expect Circulator '' (PF4)
test('turning sync on again forgets earlier written values', …); // sync_since after the write → lastAppValue null
test('a formula in With circulator is tried again, then listed as not written', …); // fake answers 'formula' 5 times → given_up_at, writeProblems kind 'not-written'
test('moved and mirror groups queue nothing', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/sync/outbox.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Move `rowIdOf` and `same` first (PF21, PF28; `tests/sync/sheets.test.ts` still passes), then build on them. Do not change `IDENTITY`, the drain's order or the writer.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Outbox: compare, expect and replace as the app last knew the cell; With circulator on a booking's own row"`

