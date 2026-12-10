# Priority Star on the Volunteer Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Volunteers see which open spots are at Priority-ticked places: those spots come first in each day, carry a ★ read as "Priority", mark their day on the `/v` calendar, and bring one legend line.

**Architecture:** `openSpots` already loads the priority source for each open spot. It gains a `placePriority` boolean that reads only `Places.Priority`, next to the staff `priority` kind it keeps. Two pure helpers in `src/lib/schedule/priorities.ts` (one test, one order) feed the sign-up page's `OpenSpots.svelte` and the `/v` page's `dayRows` and `monthDays`. Two small components draw the star and the legend.

**Tech Stack:** SvelteKit (Svelte 5, server-rendered), TypeScript, Vitest with `svelte/server` `render`, PGlite test database.

**Spec:** `docs/superpowers/specs/2026-12-09-volunteer-priority-star-design.md`

## Global Constraints

- Only `'place'` priority counts on the volunteer pages: a spot is a priority spot when `Places.Priority` is ticked for its place. The deprecated Priority data `'star'` kind is never shown to volunteers, and neither is ◆.
- Legend copy, exact: `★ Priority shift: please consider these first.`
- Each star's accessible name, exact: `Priority`.
- The star is a nudge. Booking rules, the spot filters and the clash rule do not change.
- Staff pages keep ◆ and their order. `priorityOfSpot`, `priorityRank`, `prioritySymbol`, `priorityPrefix` and `comparePrioritySpots` do not change.
- No new workbook column, no migration, no new environment variable.
- Pages render on the server and work without JavaScript. No hex outside `src/lib/styles/tokens.css`. Body text 18px or larger. No em dashes in copy. The star is a glyph with a label, never color alone.
- Fixtures use made-up rows only (`tests/fixtures/workbook.ts`, `tests/helpers/seed.ts`). Never log a cell value.
- Commands: one file `npx vitest run <file>`; all tests `npm test` (includes the docs check); types `npm run check`; build `npm run build`. All three pass before each commit.
- Who builds: new app code goes to a worker per `docs/runbooks/pi-workers.md`. The worker commits on its `claude/*` branch and never pushes.
- Delivery: the repo deploys to Netlify when `main` merges. The finished work is added to the one open pull request for the repo (currently #85), not a new one, and Dom merges it.
- Docs: `CLAUDE.md` is the docs standard. Any README or docs row the change affects is updated in Task 6, and every new document has a row in `docs/README.md`.

## Review Focus

Found while reading the code against the spec:

- **The spec and `priorityOfSpot` disagree for a starred spot at a ticked place.** `priorityOfSpot` returns `'star'` before `'place'`, so a spot at a Priority-ticked place on a date also named on Priority data has `priority === 'star'`. Filtering on `priority === 'place'` would hide its star. Expected: the star shows. This is why the plan adds `placePriority` instead of reading `priority`. Pinned in Task 2 (`a ticked place starred on Priority data still counts`) and Task 5.
- **`OpenSpots.svelte` already ranks by the deprecated kind.** It sorts with `priorityRank(a.priority)`, which puts Priority data ★ spots first. Expected: only ticked places come first. Task 3 replaces that sort and pins it (`a Priority data star alone does not lift a spot`).
- **`dayRows` breaks ties by shift key, not place name.** The spec says earliest start, then place name. Task 4 sorts by priority, start, place title, then key, and pins it.
- **The legend must follow what is on the screen.** A filter that removes every priority spot (sign-up page), or a `/v` day with none while the month has some, shows no legend above that list. Pinned in Task 3 (`an evening filter leaves no priority spot and no legend`) and Task 5 (`a day with no priority spot has the calendar legend only`).
- **Rows that are not open spots carry no star.** On `/v` a day lists full shifts and the volunteer's own shifts next to open ones. Expected: open, picked and clash rows of a ticked place get the star and sort first; full and mine rows get neither. A place to be confirmed at a ticked place gets the star before "Place to be confirmed". Pinned in Task 4 (`only open-spot rows are priority rows`) and Task 5.

Notes for Dom, not tested:

- `PublicShift.priority` (which can be `'star'`) still travels in both pages' data to the browser. Nothing draws it. Removing it from volunteer data would change the staff code that shares `bookable`; this plan leaves it.
- Events marked Priority count too: `prioritySourceFrom` puts ticked events in `source.places`. On a Places workbook an event is a Places row of Type Event, so its tick is still `Places.Priority`.
- The spec names `DaySheet.svelte`, `PickTray.svelte` and `Marks.svelte`. The phone sheet gets the star and legend through the shared day panel. The tray, Check and book and Booked screens show no star: the spec limits the star to spot lists. `Marks.svelte` does not change.
- There is no mockup for this change. The spec sets the words and placement (`docs/mockup-parity.md`).

---

### Task 1: Volunteer priority helpers

**Files:**
- Modify: `src/lib/schedule/priorities.ts`
- Test: `tests/schedule/priorities.test.ts`

**Interfaces:**
- Consumes: `PrioritySource`, `buildPrioritySource`, `norm` (already in the file).
- Produces:
  - `export const PRIORITY_LEGEND = '★ Priority shift: please consider these first.'`
  - `export const PRIORITY_LABEL = 'Priority'`
  - `export function isPriorityPlace(source: PrioritySource, placeName: string | null | undefined): boolean`
  - `export type VolunteerOrder = { priority: boolean; start: string; place: string }`
  - `export function compareVolunteerSpots(a: VolunteerOrder, b: VolunteerOrder): number`

- [ ] **Step 1: Write the failing tests** in a new `describe('volunteer priority', ...)`:

```ts
test('isPriorityPlace reads the Places tick only, by normalized name', () => {
	const source = buildPrioritySource('2025-12-05', [{ place: 'Test Plaza', date: '2025-12-06' }], ['Example Market']);
	expect(isPriorityPlace(source, '  example   MARKET ')).toBe(true);
	expect(isPriorityPlace(source, 'Test Plaza')).toBe(false); // Priority data only
	expect(isPriorityPlace(source, null)).toBe(false);
	expect(isPriorityPlace(source, '')).toBe(false);
});
test('compareVolunteerSpots: priority first, then start, then place', () => {
	const spots = [
		{ priority: false, start: '09:00', place: 'Example Market' },
		{ priority: true, start: '14:00', place: 'Test Plaza' },
		{ priority: true, start: '14:00', place: 'Sample Library' },
		{ priority: false, start: '09:00', place: 'Another Place' }
	];
	expect([...spots].sort(compareVolunteerSpots).map((s) => s.place)).toEqual(['Sample Library', 'Test Plaza', 'Another Place', 'Example Market']);
});
test('the legend and label words', () => {
	expect(PRIORITY_LEGEND).toBe('★ Priority shift: please consider these first.');
	expect(PRIORITY_LABEL).toBe('Priority');
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/schedule/priorities.test.ts`
Expected: FAIL, `isPriorityPlace` is not exported.

- [ ] **Step 3: Implement the five exports in `src/lib/schedule/priorities.ts`**

`isPriorityPlace` is `!!placeName && source.places.has(norm(placeName))`. `compareVolunteerSpots` puts `priority: true` first, then `start.localeCompare`, then `place.localeCompare`. Leave every existing export as it is.

- [ ] **Step 4: Run them to see them pass**

Run: `npx vitest run tests/schedule/priorities.test.ts`
Expected: PASS, the existing staff tests too.

- [ ] **Step 5: Commit**

```bash
git add src/lib/schedule/priorities.ts tests/schedule/priorities.test.ts
git commit -m "Add the volunteer priority helpers: Places tick, order, legend words"
```

### Task 2: Open spots carry `placePriority`

**Files:**
- Modify: `src/lib/server/app/volunteer.ts` (`PublicShift`, `publicShift`, `bookable`)
- Test: `tests/app/sendVolunteers.test.ts` (new `describe`)

**Interfaces:**
- Consumes: `isPriorityPlace` (Task 1), `loadPrioritySource` (`src/lib/server/app/priorities.ts`).
- Produces:
  - `PublicShift.placePriority?: boolean`: Places.Priority is ticked for the shift's place, the only priority volunteers see. Optional, so hand-made test spots still type-check. `publicShift` always sets it.
  - `publicShift(s: ShiftView, priority: PriorityKind = null, placePriority = false): PublicShift`
  - `openSpots(...)` and `fullSpots(...)`: signatures unchanged, and each spot now has `placePriority`.

- [ ] **Step 1: Write the failing tests** in `describe('open spots carry the Places Priority tick (2026-12-09)', ...)`, on `seededGroup(db, makeWorkbook())`. The fixture's Priority data stars Example Market on THU and Test Plaza on FRI. Add a helper `tick(orgId, key)` that sets `schema.place.priority = true` for `org_id` and `source_key`, like `setSending`.

```ts
test('a spot at a ticked place has placePriority; others do not', async () => {
	const orgId = await seededGroup(db, makeWorkbook());
	await tick(orgId, 'place:sample library');
	const spots = await openSpots(db, await group(orgId), WED_EVENING, 14);
	expect(spots.some((s) => s.placePriority)).toBe(true);
	for (const s of spots) expect(s.placePriority).toBe(s.where === 'Sample Library');
});
test('a Priority data star alone is not a volunteer priority', async () => {
	const orgId = await seededGroup(db, makeWorkbook());
	const plaza = (await openSpots(db, await group(orgId), WED_EVENING, 14)).find((s) => s.where === 'Test Plaza')!;
	expect(plaza.priority).toBe('star');
	expect(plaza.placePriority).toBe(false);
});
test('a ticked place starred on Priority data still counts', async () => {
	const orgId = await seededGroup(db, makeWorkbook());
	await tick(orgId, PLAZA);
	const plaza = (await openSpots(db, await group(orgId), WED_EVENING, 14)).find((s) => s.where === 'Test Plaza')!;
	expect(plaza.priority).toBe('star');
	expect(plaza.placePriority).toBe(true);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/app/sendVolunteers.test.ts`
Expected: FAIL, `placePriority` is `undefined`.

- [ ] **Step 3: Add the field, the parameter, and in `bookable` pass `isPriorityPlace(prioritySource, s.where.name)` as the third argument of `publicShift`**

- [ ] **Step 4: Run them to see them pass**

Run: `npx vitest run tests/app/sendVolunteers.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/server/app/volunteer.ts tests/app/sendVolunteers.test.ts
git commit -m "Open spots say whether their place has Priority ticked"
```

### Task 3: The sign-up page: star, order, legend

**Files:**
- Create: `src/lib/components/PriorityStar.svelte`
- Create: `src/lib/components/PriorityLegend.svelte`
- Modify: `src/lib/components/OpenSpots.svelte` (the `days` sort, the `row` snippet, the legend above `<ul class="spots">`)
- Test: `tests/components/openSpotsNames.test.ts` (new `describe`), `tests/routes/join.test.ts` (new test in the "lists spots" `describe`)

**Interfaces:**
- Consumes: `PRIORITY_LEGEND`, `PRIORITY_LABEL`, `compareVolunteerSpots` (Task 1); `OpenSpot.placePriority` (Task 2).
- Produces:
  - `PriorityStar.svelte`, no props: `<span class="priority-star" role="img" aria-label="Priority">★</span>`, with the label from `PRIORITY_LABEL`.
  - `PriorityLegend.svelte`, no props: `<p class="priority-legend">` holding `PRIORITY_LEGEND`. Text colour from an existing token, body size.

- [ ] **Step 1: Write the failing component test** in `tests/components/openSpotsNames.test.ts`. Render with `spots` on one date: `a` Example Market 10:00 with no priority, `b` Test Plaza 14:00 with `placePriority: true`, `c` Sample Library 14:00 with `placePriority: true`, `d` Another Place 09:00 with `priority: 'star'` only. Strip tags with `body.replace(/<[^>]+>/g, ' ')` as `text`.

```ts
it('lists ticked places first, then by start and place', () => {
	const order = [...body.matchAll(/value="(\w)"/g)].map((m) => m[1]);
	expect(order).toEqual(['c', 'b', 'd', 'a']);
});
it('stars each ticked-place spot, with Priority as its name', () => {
	expect(body.match(/role="img" aria-label="Priority">★</g)).toHaveLength(2);
});
it('a Priority data star alone does not lift a spot or draw a star', () => {
	const dRow = body.split('<li').find((p) => p.includes('value="d"'))!;
	expect(dRow).not.toContain('★');
});
it('shows the legend once, above the list', () => {
	expect(text.split('★ Priority shift: please consider these first.').length).toBe(2);
	expect(body.indexOf('priority-legend')).toBeLessThan(body.indexOf('class="spots"'));
});
it('no ticked spot: no legend and no star', () => {
	// render again with only `a` and `d`
	expect(other).not.toContain('Priority shift');
	expect(other).not.toContain('aria-label="Priority"');
});
```

- [ ] **Step 2: Write the failing route test** in `tests/routes/join.test.ts`: `test('a ticked place is starred and the legend shows; an evening filter leaves no priority spot and no legend', ...)`. After `move()`, set `schema.place.priority = true` for `place:test plaza`. `html(await loadAt('?when=2w'), null)` contains `aria-label="Priority">★` and `★ Priority shift: please consider these first.`. `html(await loadAt('?when=2w&tod=eve'), null)` contains neither.

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run tests/components/openSpotsNames.test.ts tests/routes/join.test.ts`
Expected: FAIL. The order is `['d','a','c','b']` (`d`'s `'star'` ranks first today), and there is no star.

- [ ] **Step 4: Build the two components, and change `OpenSpots.svelte`**

- The `days` sort becomes `compareVolunteerSpots` over `{ priority: !!s.placePriority, start: s.start, place: s.where }`. Remove the `priorityRank` import.
- In `row`, put `{#if s.placePriority}<PriorityStar />{/if}` before the place name, inside `<strong>`.
- Put `{#if spots.some((s) => s.placePriority)}<PriorityLegend />{/if}` inside the form, just before the first `<ul class="spots">`.

- [ ] **Step 5: Run them to see them pass**

Run: `npx vitest run tests/components/openSpotsNames.test.ts tests/routes/join.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/components/PriorityStar.svelte src/lib/components/PriorityLegend.svelte src/lib/components/OpenSpots.svelte tests/components/openSpotsNames.test.ts tests/routes/join.test.ts
git commit -m "Star priority spots on the sign-up page and list them first"
```

### Task 4: The `/v` day rows and calendar days know their priority

**Files:**
- Modify: `src/lib/schedule/ownLink.ts` (`ShiftRow`, `shiftRow`, `dayRows`)
- Modify: `src/lib/schedule/calendarMonth.ts` (`CalDay`, `monthDays`, `runDays`)
- Test: `tests/routes/ownLink.test.ts` (new `describe` calling `dayRows` directly), `tests/schedule/calendarMonth.test.ts`

**Interfaces:**
- Consumes: `compareVolunteerSpots` (Task 1), `PublicShift.placePriority` (Task 2).
- Produces:
  - `ShiftRow.priority: boolean`: true only for kinds `'open'`, `'picked'` and `'clash'` whose shift has `placePriority`. Set in `shiftRow(s, kind)`.
  - `dayRows(...)`: same signature. It sorts with `compareVolunteerSpots({ priority: r.priority, start, place: r.place.title })`, then by key.
  - `CalDay.priority: boolean`: true when the day is not past and has an open spot with `placePriority`. `runDays` sets it to `false`.

- [ ] **Step 1: Write the failing tests**

In `tests/routes/ownLink.test.ts`, `describe('day rows: priority first (2026-12-09)', ...)`, with made-up `PublicShift`s on `2025-12-05`: open `o1` at Example Market 09:00, open `o2` at Test Plaza 14:00 with `placePriority: true`, full `f1` at Sample Library 08:00 with `placePriority: true`, mine `m1` at Another Place 07:00 with `placePriority: true`. Each is an hour long, so none overlaps another.

```ts
test('only open-spot rows are priority rows', () => {
	const rows = dayRows('2025-12-05', [o1, o2], [f1], [m1], [m1], []);
	expect(Object.fromEntries(rows.map((r) => [r.key, r.priority]))).toEqual({ o1: false, o2: true, f1: false, m1: false });
});
test('a priority row leads the day; the rest keep start, then place', () => {
	expect(dayRows('2025-12-05', [o1, o2], [f1], [m1], [m1], []).map((r) => r.key)).toEqual(['o2', 'm1', 'f1', 'o1']);
});
test('a picked priority spot keeps its star and place', () => {
	expect(dayRows('2025-12-05', [o1, o2], [], [], [], [o2]).find((r) => r.key === 'o2')).toMatchObject({ kind: 'picked', priority: true });
});
```

In `tests/schedule/calendarMonth.test.ts`:

```ts
it('flags a day with an open spot at a ticked place, not a Priority data star alone', () => {
	const days = monthDays('2026-12', '2026-12-07', [{ ...spot('2026-12-10'), placePriority: true }, { ...spot('2026-12-11'), priority: 'star' }], [], []);
	expect(days.find((d) => d.date === '2026-12-10')!.priority).toBe(true);
	expect(days.find((d) => d.date === '2026-12-11')!.priority).toBe(false);
});
it('a runner calendar day is never a priority day', () => {
	expect(runDays('2026-12', '2026-12-07', ['2026-12-10'], []).every((d) => d.priority === false)).toBe(true);
});
```

(Use the file's own spot builder, or add one shaped like the one in `tests/components/shiftCalendar.test.ts`.)

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/routes/ownLink.test.ts tests/schedule/calendarMonth.test.ts`
Expected: FAIL, `priority` is `undefined`.

- [ ] **Step 3: Implement the fields and the sort as given in Interfaces**

- [ ] **Step 4: Run them to see them pass**

Run: `npx vitest run tests/routes/ownLink.test.ts tests/schedule/calendarMonth.test.ts`
Expected: PASS, including the existing `/v` route tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/schedule/ownLink.ts src/lib/schedule/calendarMonth.ts tests/routes/ownLink.test.ts tests/schedule/calendarMonth.test.ts
git commit -m "Scheduling page rows and calendar days know their priority"
```

### Task 5: The `/v` page: star, calendar star, legends

**Files:**
- Modify: `src/lib/components/ShiftCalendar.svelte` (the open-day link, `shiftLabel`)
- Modify: `src/routes/(public)/v/[token]/+page.svelte` (the `where` snippet, `dayPanel`, `cal-col`)
- Test: `tests/components/shiftCalendar.test.ts`, `tests/routes/ownLink.test.ts`

**Interfaces:**
- Consumes: `CalDay.priority`, `ShiftRow.priority` (Task 4); `PriorityStar.svelte`, `PriorityLegend.svelte` (Task 3).
- Produces: no new names.

- [ ] **Step 1: Write the failing calendar test** in `tests/components/shiftCalendar.test.ts`:

```ts
it('a priority day gets a star and Priority in its label', () => {
	const days = monthDays('2026-12', '2026-12-07', [{ ...spot('2026-12-10'), placePriority: true }, spot('2026-12-14')], [], []);
	const { body } = render(ShiftCalendar, { props: props({ days }) });
	expect(body).toContain('aria-label="Thu 10 December, 1 shift open, Priority"');
	expect(body).toContain('aria-label="Mon 14 December, 1 shift open"');
	const cell = body.match(/<a[^>]*aria-label="Thu 10 December[^"]*"[^>]*>[\s\S]*?<\/a>/)![0];
	expect(cell).toContain('★');
});
```

- [ ] **Step 2: Write the failing page tests** in `tests/routes/ownLink.test.ts`, `describe('the priority star on the own link (2026-12-09)', ...)`. Add a helper `tick(key)` that sets `schema.place.priority = true` for `orgId`. Use `const LEGEND = '★ Priority shift: please consider these first.'`.

```ts
test('a ticked place: first in its day, starred, legend above the calendar and the day', async () => {
	await tick('place:test plaza');
	const token = await personToken(db, orgId, DEVON);
	const { data, body } = await page(token, '?day=2025-12-05');
	expect(data.rows[0].key).toBe(PLAZA_FRI);
	expect(body).toContain('role="img" aria-label="Priority">★');
	expect(body).toMatch(/aria-label="Fri 5 December, \d+ shifts? open, Priority"/);
	// Above the calendar, above the day beside it, and above the day in the phone sheet.
	expect(text(body).split(LEGEND).length - 1).toBe(3);
});
test('a day with no priority spot has the calendar legend only', async () => {
	await tick('place:test plaza');
	const token = await personToken(db, orgId, DEVON);
	expect(text((await page(token, '?day=2025-12-04')).body).split(LEGEND).length - 1).toBe(1);
});
test('a Priority data star alone shows nothing to the volunteer', async () => {
	const token = await personToken(db, orgId, DEVON);
	const { body } = await page(token, '?day=2025-12-05');
	expect(text(body)).not.toContain('Priority shift');
	expect(body).not.toContain('aria-label="Priority"');
	expect(body).not.toContain('◆');
});
test('a place to be confirmed at a ticked place is starred before its tag', async () => {
	await tick('place:test plaza');
	await db.update(schema.place).set({ to_confirm: true }).where(and(eq(schema.place.org_id, orgId), eq(schema.place.source_key, 'place:test plaza')));
	const token = await personToken(db, orgId, DEVON);
	expect(text((await page(token, '?day=2025-12-05')).body)).toMatch(/★ Place to be confirmed/);
});
```

Widen the file's `Data.rows` type to `{ key: string; kind: string; priority: boolean }[]`.

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run tests/components/shiftCalendar.test.ts tests/routes/ownLink.test.ts`
Expected: FAIL, no star and no legend.

- [ ] **Step 4: Change `ShiftCalendar.svelte`**

`shiftLabel` adds `, Priority` right after the open count when `d.priority`. In the open-day link, after `<span class="n">`, put `{#if d.priority}<span class="pri" aria-hidden="true">★</span>{/if}`. The label already says it, so the glyph is hidden from screen readers. `kind="runs"` is untouched.

- [ ] **Step 5: Change `src/routes/(public)/v/[token]/+page.svelte`**

- `where` takes `r.priority?: boolean` and puts `<PriorityStar />` before the title in both branches (the strong title, and the "Place to be confirmed" tag). Only `dayPanel` passes rows that have `priority`, so Your shifts, Check and book and Booked show no star.
- In `dayPanel`, put `{#if data.rows.some((r) => r.priority)}<PriorityLegend />{/if}` after the plate, before `<p class="legend">`.
- In the `cal-col` of the shifts booking area (not the runs one), put `{#if data.days.some((d) => d.priority)}<PriorityLegend />{/if}` before `<ShiftCalendar>`.

- [ ] **Step 6: Run them to see them pass**

Run: `npx vitest run tests/components/shiftCalendar.test.ts tests/routes/ownLink.test.ts tests/routes/personLinks.test.ts tests/routes/buddy.test.ts tests/components/restyle.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/components/ShiftCalendar.svelte "src/routes/(public)/v/[token]/+page.svelte" tests/components/shiftCalendar.test.ts tests/routes/ownLink.test.ts
git commit -m "Star priority spots and days on the scheduling page, with the legend"
```

### Task 6: Docs, full checks, and the pull request

**Files:**
- Modify: `docs/handbook.md` (the scheduling page's calendar bullet; the sign-up section)
- Modify: `docs/architecture.md` (the rows for `src/lib/schedule/priorities.ts`, `OpenSpots.svelte`, `ownLink.ts`, `calendarMonth.ts`; a row for `PriorityStar.svelte` and `PriorityLegend.svelte`)
- Modify: `docs/changing-things.md` (a short "Change the priority star on the volunteer pages" section: the files and tests above)
- Modify: `docs/decisions.md` (a 2026-12-09 entry: volunteers see `Places.Priority` only, through `placePriority`, and why `priority` is not read)
- Check: `docs/README.md` already has rows for the spec and this plan

- [ ] **Step 1: Update the docs above**

The handbook names the star, the order and the exact legend line, and says only the Priority tick on Places counts for volunteers. Staff ★ and ◆ wording stays as it is.

- [ ] **Step 2: Run the full checks**

Run: `npm test && npm run check && npm run build`
Expected: every test passes, including `tests/docs.test.ts` (no dead path, every doc indexed); `svelte-check` finds 0 errors; the build finishes.

- [ ] **Step 3: Commit**

```bash
git add docs/handbook.md docs/architecture.md docs/changing-things.md docs/decisions.md
git commit -m "Document the priority star on the volunteer pages"
```

- [ ] **Step 4: Hand over**

The worker stops at commits on its branch and reports. The parent session adds the branch's commits to the open pull request (currently #85) with Dom's yes. Dom merges. After the merge, confirm the Netlify deploy reached `ready`.
