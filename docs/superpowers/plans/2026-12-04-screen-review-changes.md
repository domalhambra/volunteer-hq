# Screen Review Changes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the 39 changes from Dom's screen review: the organizer's screens (People, the person page, a new call page, Refill, Updates, the schedule day, Places, Messages, Settings, Petition sheets) a volunteer's own link, the sign-up and When are you free pages, and Petition progress.

**Architecture:** Rules stay where their neighbors live: query modules in `src/lib/server/app/`, pure rules and words in `src/lib/schedule/`. One new shared component, `Menu.svelte` (a `<details>` menu that works without script), and one new route, `/people/[key]/call`. New stored values: `member.name` (migration `0015`) and `org.contact_name`, `org.contact_phone`, `org.contact_email` (migration `0016`). `0014` is the Home parity work's `0014_home_data.sql`, and `org.setup_form_url` is already built (schema, Settings action and the synced sign-up fallback), so neither needs a migration here. Every other change is worked out from rows already stored.

**Tech Stack:** SvelteKit 2 / Svelte 5 (runes), Drizzle on Postgres (PGlite in tests), Vitest. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-04-screen-review-changes-design.md`. Mockups (the visual reference for every task): `docs/superpowers/mockups/2026-12-04-screen-review/`. Each mockup screen is named for the screen it changes; the numbered circles are the spec's change numbers.

## Global Constraints

- Body text 18 px or larger; controls 36 px or taller; Atkinson Hyperlegible.
- One primary action per screen. A button repeated on every row is a row key, never primary.
- Colors only from `src/lib/styles/tokens.css`. No hex anywhere else in `src/`.
- Pages render on the server. Every form and every menu works without JavaScript.
- No em dashes, no gendered pronouns, no emoji in interface text. The word "person" is not used on Settings for a team member.
- Answer buttons (Can't make it, Said yes, Said no, Put X here) show when `canChange(mode)`; Coming shows when `appEdits(mode)` only, since a synced group's check-in confirms (D4). I want another spot instead shows when `appEdits(mode)`. Changes to places, people and petition runs show when `appEdits(mode)`. Mirror mode offers no change to the schedule.
- The app sends no email and no text. Never log a cell value.
- Real volunteer data never enters the repo. Tests use made-up rows.
- Every query on a group table goes through the scoped helper.
- Work on `claude/funny-allen-7yeyf9`. Commit per task. No model identifier in any commit or file.
- `npm test && npm run check && npm run build` pass at the end of every task.

- The Home parity work (`docs/superpowers/specs/2026-12-04-home-tab-parity-design.md`) is built: the Today board on Schedule, Who to call (`/people/call`), the open spots board (`/schedule/open`), the petition stages, and red (`--danger`) for act-now. Keep them; these changes sit around them.

## Review Focus

1. **A person with two shifts tomorrow.** People shows two shift lines under one row, each with its own Coming and Can't make it posting that booking's key; the person appears under both shift sub-headings. Test in Task 2.
2. **Mirror and synced on the new buttons.** The person page, Updates rows and Refill show answer buttons in synced and moved, and "Change it in the workbook." in mirror; place steppers and the petition More menu show only when moved. The `book` actions still return 403 in mirror. Tests in Tasks 3, 5 and 6.
3. **Spots below the booked count.** The minus on the place page is disabled at the booked count, and `setShiftSpots` refuses a posted count below it with "<n> people are booked. Move someone first." Test in Task 8.
4. **A shift time and free-times text that match nothing.** "Saturdays only", "after work", or an empty times field fits any start; a shift at exactly 12:00 is Afternoons and at 17:00 is Evenings. Test in Task 4.
5. **Removing yourself or the last organizer.** The only organizer gets no Remove button, and a forged post still fails with "The group needs at least one organizer."; removing yourself signs you out. Test in Task 9.

---

### Task 1: Shared parts, `member.name`, and the New rule

**Files:**
- Create: `src/lib/components/Menu.svelte`
- Modify: `src/lib/styles/materials.css` (`.menu`, `.hint`, `.tag`, `.tag.new`, `.tag.ok`, `.tag.alert`, `.rows`)
- Modify: `src/lib/server/db/schema.ts` (`member.name: text('name')`, nullable)
- Create: `drizzle/0015_member_name.sql` (by `npm run db:generate`)
- Modify: `src/lib/server/app/people.ts`
- Modify: `src/lib/schedule/personWords.ts`
- Test: `tests/components/controls.test.ts`, `tests/app/people.test.ts`, `tests/schedule/personWords.test.ts`

**Interfaces:**
- Produces: `Menu.svelte` with props `{ label: string; children: Snippet }`, rendering `<details class="menu"><summary class="key">{label}</summary><div>…</div></details>`.
- Produces: `stillNew(p: { isNew: boolean; contacts: number; heldOrPast: number }): boolean` in `src/lib/schedule/personWords.ts`.
- Produces: `PersonRow.isNew` now means `stillNew(...)`; `PersonRow.contacts: number` (logged contact lines).
- Produces: `memberName(m: { name: string | null; email: string }): string` in `src/lib/server/app/settings.ts` (the name, else the part of the email before the @).

- [ ] **Step 1: Write the failing tests**

```ts
test('Menu is a details element with a one-line summary', () => {
	const { body } = render(Menu, { props: { label: 'After a call', children: textSnippet('x') } });
	expect(body).toMatch(/<details class="menu">\s*<summary class="key">After a call<\/summary>/);
});
test('New clears at the first logged contact', async () => {
	await db.update(schema.person).set({ is_new: true }).where(and(eq(schema.person.org_id, orgId), eq(schema.person.key, AVERY)));
	expect((await peopleList(db, orgId, TODAY)).find((p) => p.key === AVERY)!.isNew).toBe(true);
	await logContact(db, orgId, 'organizer@example.org', AVERY, 'left-message');
	expect((await peopleList(db, orgId, TODAY)).find((p) => p.key === AVERY)!.isNew).toBe(false);
});
test('New clears at the first booked shift', async () => { /* book AVERY on a shift, state 'booked' → isNew false */ });
test('a pencilled or asked booking does not clear New', async () => { /* state 'pencilled' → isNew true */ });
test('memberName falls back to the email before the @', () => {
	expect(memberName({ name: null, email: 'sam@example.org' })).toBe('sam');
	expect(memberName({ name: 'Sam R', email: 'sam@example.org' })).toBe('Sam R');
});
```

`personWords` for a booking whose person is no longer new must not say "New. Picked this spot online"; add that case to `tests/schedule/personWords.test.ts`.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/components/controls.test.ts tests/app/people.test.ts tests/schedule/personWords.test.ts`
Expected: FAIL (no `Menu.svelte`, no `stillNew`, `memberName` undefined).

- [ ] **Step 3: Implement**

A booking clears New when its state is `booked`, `confirmed` or `showed`, or its shift has ended. `peopleList` counts contact lines and those bookings per person in its existing queries. Add `name` to `member`, run `npm run db:generate`, rename the generated file to `0015_member_name.sql` and its journal entry to match. The CSS classes copy the mockups' `proposal.css` values (`pv-menu`, `pv-hint`, `pv-tag`, `pv-rows`) without the `pv-` prefix.

- [ ] **Step 4: Run the tests and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Shared menu, hint and tag parts; member.name; New clears at the first contact or booking"
```

---

### Task 2: People list (changes 1, 2, 3, 9, 12, 13)

**Files:**
- Modify: `src/lib/server/app/people.ts`
- Modify: `src/routes/(app)/people/+page.server.ts`, `src/routes/(app)/people/+page.svelte`
- Test: `tests/app/people.test.ts`

**Interfaces:**
- Consumes: `Menu.svelte`, `PersonRow.isNew` (Task 1).
- Produces: `PersonRow.tomorrows: { shiftKey: string; bookingKey: string; where: string; start: string; end: string; answered: boolean }[]` in start order, replacing `tomorrow`. `contactFirst` puts people with any unanswered entry first.
- Produces: `tomorrowGroups(people: PersonRow[]): { shiftKey: string; where: string; start: string; end: string; people: PersonRow[] }[]` in `people.ts`, start order, only unanswered entries.

- [ ] **Step 1: Write the failing tests**

```ts
test('a person with two shifts tomorrow has two entries and two sets of answers', async () => {
	await shiftOn('shift:a', '2025-12-04', '09:00', '11:00');
	await shiftOn('shift:b', '2025-12-04', '14:00', '16:00');
	await book(DEVON, 'shift:a'); await book(DEVON, 'shift:b');
	const devon = (await peopleList(db, orgId, TODAY)).find((p) => p.key === DEVON)!;
	expect(devon.tomorrows.map((t) => t.shiftKey)).toEqual(['shift:a', 'shift:b']);
	await moveOver(db, orgId);
	const body = text(render(peoplePage, { props: { data: await load() } }).body);
	expect(body.match(/Coming/g)).toHaveLength(2);
	expect(tomorrowGroups(await peopleList(db, orgId, TODAY)).map((g) => g.shiftKey)).toEqual(['shift:a', 'shift:b']);
});
test('the tag reads "Tomorrow: not confirmed", never "No answer"', …);
test('the row button reads "Place <first>" and opens the booking screen', …); // href /book?person=…
test('call outcomes sit in one After a call menu', …); // Left a message, No answer, Can't help now inside <details class="menu">
test('the New group explains when New ends', …); // "New until the first logged call, text or email, or the first booked shift."
test('the ask tool reads "Write an ask-who-is-free email" with the hint under the tools', …);
test('mirror shows no Coming or Can\'t make it', …);
test('synced shows Can\'t make it but no Coming', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/app/people.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

The page follows `proposed-people.html`: the not-confirmed group has one sub-heading per `tomorrowGroups` entry ("Sample Farmers Market, 10 am to noon"), each row then has its entry's Coming / Can't make it posting `booking=<bookingKey>` to `/book?/confirm` and `/book?/cancel` with `back=/people`. "Said yes: place X" becomes "Place <first>". The hint copy is in the spec, change 13.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "People: answers under each shift, Place X, After a call menu, plainer tags"
```

---

### Task 3: Person page and the call page (changes 8, 14, 18, 19)

**Files:**
- Modify: `src/lib/server/app/people.ts` (`personDetail`)
- Modify: `src/lib/schedule/fit.ts` (the fit rules the call list, the open spots board and Refill already share; add the person-side scoring here)
- Modify: `src/lib/server/app/refill.ts`
- Modify: `src/routes/(app)/people/[key]/+page.server.ts`, `+page.svelte`
- Create: `src/routes/(app)/people/[key]/call/+page.server.ts`, `+page.svelte`
- Modify: `src/routes/(app)/book/+page.server.ts` (`?person=` orders shifts by fit)
- Test: `tests/app/people.test.ts`, `tests/app/book.test.ts`, new `tests/routes/call.test.ts`

**Interfaces:**
- Consumes: `memberName` (Task 1).
- Produces in `src/lib/schedule/fit.ts`, beside `usualOn`, `contactFlags`, `bestSpot` and `callTier`, which stay as they are: `type FitPerson = { key; isNew; freeDays: string[]; freeTimes: string; areas: string[]; usualDays: string[]; cantHelpSince: Date | null }`, `type FitShift = { key; date; start; end; area: string | null }`, `fitScore(p: FitPerson, s: FitShift): { score: number; reasons: string[]; tier: 'strong' | 'could' | 'other' }`. Task 4 defines the tier rule inside it; this task uses only `score` and `reasons`.
- Produces: `spotsFor(db, orgId, personKey, today): Promise<{ shiftKey; where; date; start; end; open: number; reasons: string[] }[]>` (up to 5, next 14 days, open spots only, best score first, then date).
- Produces: `personDetail(...).history: { date: string; words: string; by: 'you' | string | 'workbook' }[]` given the viewer's email.
- Produces: `personDetail(...).shifts[]` gains `bookingKey` and `state` so the page can post answers.

- [ ] **Step 1: Write the failing tests**

```ts
test('each shift on the person page has its answers', …);
// confirmed → "<first> can't make it"; booked → "<first> is coming" + "<first> can't make it";
// pencilled → "<first> said yes" + "<first> said no"; each posts back=/people/<key>; mirror → "Change it in the workbook."
test('history names who logged each line', async () => {
	await logContact(db, orgId, 'me@example.org', AVERY, 'talked');
	await logContact(db, orgId, 'sam@example.org', AVERY, 'texted');
	const h = (await personDetail(db, orgId, AVERY, 'me@example.org')).history;
	expect(h.map((l) => l.by)).toEqual(['sam', 'you']); // newest first; sam has no member.name
});
test('the workbook last contact shows once, as from the workbook', …); // and not when a logged line has that date
test('spots that fit list up to 5 open spots, best fit first', …);
test('no fitting spot says so', …); // "No open spot fits Avery's free times in the next two weeks."
test('the booking screen with a person orders shifts by fit', …);
test('the call page shows the number, the script and the outcomes', async () => {
	// GET /people/<key>/call for a new person: "Call Avery Example", "tel:", "Hi Avery, this is the organizer with Made-up Group."
	// posting outcome=said-yes logs a contact and redirects 303 to /book?person=<key>
});
test('the call page for a person who is not new redirects to the person page', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/app/people.test.ts tests/app/book.test.ts tests/routes/call.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Move `whoFits`'s scoring into `fitScore` unchanged (free that day +5, usual day +3, area +2, new +1), so `tests/app/refill.test.ts` stays green before Task 4. The call page's outcomes post `?/outcome` with `kind` from `CONTACT_KINDS` plus `said-yes` (logged as `talked`). The text fold copies with a `<button>` that is plain text without script; "I texted" logs `texted`. Copy for every line is in the spec, changes 8, 14, 18, 19. On People, Call and Text on a row with `isNew` link to `/people/<key>/call` and `/people/<key>/call#text`.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Person page answers, spots that fit, who logged history, and the call page"
```

---

### Task 4: Refill (changes 10, 11, 12)

**Files:**
- Modify: `src/lib/schedule/fit.ts`, `src/lib/server/app/refill.ts`
- Modify: `src/routes/(app)/refill/+page.server.ts`, `+page.svelte`
- Test: `tests/app/refill.test.ts`

**Interfaces:**
- Consumes: `fitScore` (Task 3).
- Produces: `timeOfDay(start: string): 'Mornings' | 'Afternoons' | 'Evenings'` (before 12:00, 12:00 to before 17:00, from 17:00) and `timesFit(freeTimes: string, start: string): boolean` in `src/lib/schedule/fit.ts`. The call list (`/people/call`) and the open spots board (`/schedule/open`) use `timesFit` too, so Refill, the call list and the board never disagree about who fits.
- Produces: `whoFits(...)` returns `{ strong: Fit[]; could: Fit[]; other: Fit[] }`, each sorted by score then name; a pencilled person first in its tier.

- [ ] **Step 1: Write the failing tests**

```ts
test.each([
	['Mornings', '08:00', true], ['Mornings', '12:00', false], ['Afternoons', '12:00', true],
	['Afternoons', '17:00', false], ['Evenings', '17:00', true], ['Any time', '06:00', true],
	['Weekends', '19:00', true], ['', '10:00', true], ['after work', '10:00', true]
])('timesFit(%s, %s) is %s', (times, start, want) => expect(timesFit(times, start)).toBe(want));
test('strong fit is free that day at a fitting time', …);
test('free that day at another time, or a usual day, could work', …);
test('can\'t help now in the last 14 days goes last in everyone else', …); // 15 days ago → back in its tier
test('the heading names the place and the spots', …); // "Fill 2 spots at Specimen Square", the cancel line
test('could work shows 4 and a Show more fold', …);
test('the buttons read Ask and Book, and Leave this spot open is in a fold', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/app/refill.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

`tier` in `fitScore`: strong when free that weekday, `timesFit`, and no `cant-help` contact in the last 14 days; could when free that weekday or a usual day; other otherwise. A `cant-help` within 14 days moves the person to the end of `other`. Add one test to `tests/schedule/fit.test.ts` that a person free Saturday afternoons does not rank as a strong fit for a Saturday 8 am spot on the call list either. The page follows `proposed-refill.html`.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Refill: name the place, rank by fit in three groups, one row per person"
```

---

### Task 5: Updates and the needs list (changes 14, 15, 16)

**Files:**
- Modify: `src/lib/schedule/needs.ts`
- Modify: `src/lib/server/app/needs.ts`
- Modify: `src/routes/(app)/updates/+page.server.ts`, `+page.svelte`
- Modify: `src/routes/(app)/schedule/+page.server.ts` (`bringback` action), `src/lib/components/NeedsCard.svelte`
- Test: `tests/schedule/needs.test.ts`, `tests/app/updates.test.ts`, `tests/routes/updates.test.ts`

**Interfaces:**
- Produces: `NeedItem.kind: 'answers' | 'opened' | 'petition' | 'after' | 'fallback'`, from the id prefix (`pencil:` and `unanswered:` are `answers`; `petition-*` is `petition`).
- Produces: `needsYou` uses `canChange(mode)` for answer actions; in mirror the items carry no actions and `words` end with "Change it in the workbook."
- Produces: `needsFor(...)` returns `{ items: NeedItem[]; setAside: NeedItem[] }`.
- Produces: `groupPetition(items: NeedItem[]): NeedItem[]` folds same-id-prefix petition items into one item each (copy in the spec, change 15).
- Produces: `bringBack(db, orgId, item: string)` in `src/lib/server/app/needs.ts`; schedule action `bringback`.

- [ ] **Step 1: Write the failing tests**

```ts
test('a synced group gets answer buttons on a pencil item', () => {
	const [item] = needsYou({ ...pencilled, mode: 'synced' });
	expect(item.actions.map((a) => a.label)).toEqual(['Said yes', 'Said no']);
});
test('a mirror group gets no buttons and the workbook line', …);
test('five petition requests become one row with four names and "and 1 more"', …);
test('a set-aside item comes back with Bring back', async () => { /* snooze, needsFor → setAside has it; bringBack → items has it */ });
test('Updates shows one list per kind with counts and no "1 of N"', …);
test('a group longer than 4 shows "Show n more" linking ?all=<kind>', …);
test('Not now reads Set aside for today everywhere', …); // NeedsCard and Updates
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/schedule/needs.test.ts tests/app/updates.test.ts tests/routes/updates.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

The answer actions post to `/book?/yes|no|confirm|cancel` with `back=/updates`. Group headings and order are in the spec, change 16. The fold is `<details>`; Bring back posts `item` to `/schedule?/bringback`, which deletes the snooze row through the scoped helper.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Updates: answers on the row, grouped kinds, set aside with Bring back"
```

---

### Task 6: Schedule day by place and the Today panel (changes 17, 37)

**Files:**
- Modify: `src/routes/(app)/schedule/+page.svelte` and its day view component (`src/lib/components/DayRow.svelte`)
- Modify: `src/lib/schedule/personWords.ts`
- Modify: `src/lib/components/TodayBoard.svelte` (change 37: bands by state, a well of metal keys, zero tiles in one Nothing waiting line)
- Test: `tests/app/schedule.test.ts`, `tests/schedule/personWords.test.ts`

**Interfaces:**
- Produces: `statusWord(p, today, zone): 'Confirmed' | 'No reply' | 'Tentative' | 'Booked' | 'New'` in `personWords.ts` (the long `personWords` stays for the person page and title text).
- Produces: `byPlace(shifts): { placeKey; name; area; filled: number; spots: number; slots: Shift[] }[]` in `src/lib/schedule/` beside the day view's current grouping, places in order of first start.

- [ ] **Step 1: Write the failing tests**

```ts
test.each([...])('statusWord', …); // confirmed, booked for tomorrow unanswered → No reply (class tag alert), later booking → Booked, pencilled → Tentative, picked online and still new → New
test('the day view groups shifts by place with "7 of 12 filled"', …);
test('each slot shows its open count and Put someone here, or Full', …);
test('a person\'s actions sit in one Change menu', …);
test('the day steps read Previous day and Next day', …);
test('mirror shows no Change menu and no Put someone here', …);
test('No reply is a key reading No reply · Call that links to /people/<key>/call', …);
test('Today groups tiles into Needs you today, Ready to fill, Worth a call, in that order, and lists zero tiles on one Nothing waiting line', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/app/schedule.test.ts tests/schedule/personWords.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Follows `proposed-schedule.html`. Each place card has `id="place-<key>"` so Task 8's link lands on it. The 7-day and 28-day views do not change.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Schedule day: grouped by place, short status words, Change menu"
```

---

### Task 7: Messages (changes 7, 13)

**Files:**
- Modify: `src/lib/components/MessageCard.svelte`, `src/routes/(app)/messages/+page.svelte`
- Test: `tests/components/restyle.test.ts` (or a new `tests/components/messageCard.test.ts`)

**Interfaces:**
- Consumes: the message objects `src/lib/schedule/messages.ts` already produces; no change to them.

- [ ] **Step 1: Write the failing tests**

```ts
test('a message card shows the first line and folds the rest', …); // <details> "Show full message" holds the full body; the first line sits above it
test('Open in Gmail and I sent it share the To line', …);
test('the tools read "Write the week\'s email" and "Write an ask-who-is-free email"', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/components`
Expected: FAIL.

- [ ] **Step 3: Implement** following `proposed-messages.html`.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Messages: fold each message, name what the tools write"
```

---

### Task 8: Places (changes 4, 5, 6)

**Files:**
- Modify: `src/lib/server/app/places.ts`
- Modify: `src/routes/(app)/places/+page.svelte`, `src/routes/(app)/places/[key]/+page.server.ts`, `+page.svelte`
- Test: `tests/app/places.test.ts`

**Interfaces:**
- Produces: `ruleLines(rules: Rule[]): { time: string; days: string }[]` in `places.ts`, beside `ruleWords`, sorted by start.
- Produces: `setShiftSpots(...)` returns `{ ok: false; error: string }` when `spots` is below the booked count.
- Produces: place detail rows carry `booked: number` for each of the next 4 weeks' shifts.

- [ ] **Step 1: Write the failing tests**

```ts
test('ruleLines gives one line per time, sorted by start', () => {
	expect(ruleLines([{ days: [1, 3, 5], start: '14:00', end: '16:00' }, { days: [6], start: '09:00', end: '11:00' }]))
		.toEqual([{ time: '9 to 11 am', days: 'Sat' }, { time: '2 to 4 pm', days: 'Mon, Wed, Fri' }]);
});
test('spots never go below the booked count', async () => {
	// book 2 on a shift; setShiftSpots(..., 1) → { ok: false, error: '2 people are booked. Move someone first.' }
});
test('the stepper minus is disabled at the booked count', …);
test('a place with no shifts coming up links to Add days and times when moved', …); // and says "Add shifts in the workbook." when synced
test('the tomorrow line links to the schedule at that place', …); // /schedule?day=2025-12-04#place-<key>
```

Match the time words to the format `ruleWords` already uses; the values above show the shape, and the test takes the existing format.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/app/places.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** following `proposed-places.html` and `proposed-place.html`. The stepper is two forms posting `spots` with the current count minus or plus one; it uses the existing `Stepper.svelte` look if its markup fits two forms, otherwise row keys.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Places: hours one line per time, spot stepper, a way to add shifts"
```

---

### Task 9: Settings team (changes 20, 21)

**Files:**
- Modify: `src/lib/server/app/settings.ts` (`addMember` takes `name: string | null`)
- Modify: `src/routes/(app)/settings/+page.server.ts`, `+page.svelte`
- Test: `tests/routes/app.test.ts` or the settings tests it holds

**Interfaces:**
- Consumes: `member.name` (Task 1).
- Produces: `addMember(db, orgId, email, role, seesPrivate, name: string | null)`.
- Produces: settings load gives each member `canRemove: boolean` and `isYou: boolean`.

- [ ] **Step 1: Write the failing tests**

```ts
test('the add form uses the team words', …); // "Add someone to your team", "Their email: the Google account they will sign in with", "Let them sign in"; no "person"
test('the only organizer has no Remove button and says why', …);
test('a forged remove of the last organizer still fails', …); // 'The group needs at least one organizer.'
test('your own row reads Remove me (signs you out)', …);
test('a name given on the add form is stored', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/routes/app.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** following `proposed-settings.html`.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Settings: plain team words, a name, no way to remove the last organizer"
```

---

### Task 10: Petition sheets More menu (change 22)

**Files:**
- Modify: `src/lib/server/app/petition.ts` (`HANDOFF_KINDS['passed-on'] = 'Sheets passed to someone else'`)
- Modify: `src/routes/(app)/petition/handoff/+page.server.ts` (reads `?kind=`)
- Modify: `src/routes/(app)/petition/sheets/+page.svelte`
- Test: `tests/app/petition.test.ts`, `tests/components/petition.test.ts`

**Interfaces:**
- Consumes: `Menu.svelte` (Task 1).
- Produces: the handoff load prefills `what` from `?kind=` when it names a key of `HANDOFF_KINDS`, and ignores any other value.

- [ ] **Step 1: Write the failing tests**

```ts
test('the handoff form opens with the kind chosen', …); // ?person=…&kind=picked-up → what = 'picked-up'
test('an unknown kind is ignored', …); // ?kind=wipe → what = ''
test('passed-on moves sheets from one holder to another and keeps sheets out the same', …);
test('each row keeps its next step and adds a More menu', …); // moved only
test('synced rows say Record handoffs in the workbook and have no buttons', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/app/petition.test.ts tests/components/petition.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** following `proposed-petition-sheets.html`. `passed-on` asks for the other person in the form's existing `other` field. The sync writer never offers it, since the Sheet log's dropdown has no such word.

- [ ] **Step 4: Run and see them pass**

Run: `npm test && npm run check && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Petition sheets: a More menu with every handoff, prefilled"
```

---

### Task 11: A volunteer's own link (changes 23 to 30, 36)

**Files:**
- Modify: `src/routes/(public)/v/[token]/+page.server.ts`, `+page.svelte`
- Modify: `src/routes/(public)/v/[token]/cant/+page.server.ts`, `+page.svelte`
- Create: `src/lib/components/OpenSpots.svelte` (the dense list, filters and count; Task 12 reuses it)
- Create: `src/lib/schedule/spotFilter.ts`
- Test: `tests/routes/personLinks.test.ts`, `tests/schedule/spotFilter.test.ts`

**Interfaces:**
- Produces: `spotFilter(spots: OpenSpot[], q: { when: '3d'|'week'|'2w'; tod: 'any'|'am'|'pm'|'eve'; part: string | null }, today: string): { shown: OpenSpot[]; total: number }`. Morning starts before 12:00, afternoon 12:00 to 16:59, evening 17:00 on. Unknown parameter values fall back to the defaults (`3d`, `any`, all parts).
- Produces: `overlapsHeld(spot: OpenSpot, held: { start: Date; end: Date }[]): boolean`, the same overlap rule `src/lib/server/app/book.ts` refuses with.
- Produces: `OpenSpots.svelte` props `{ spots: OpenSpot[]; total: number; held: { start: Date; end: Date }[]; query: SpotQuery; action: string }`. One `<form method="POST">`, checkboxes named `shift`, button "Sign me up for the spots I checked".
- Produces: the own-link load gives each held shift `filled: number` and `spots: number` in place of `partners`.
- Produces: `take` reads every `shift` value (`form.getAll('shift')`) and an optional `swap` booking id. It books each still-open, non-overlapping one in start order; a second spot overlapping one booked in the same post is skipped. With `swap`, the old booking is set to `cancelled` with reason `swapped` in the same transaction, only when at least one new spot was booked. It redirects with "You took <n> spot(s). They are on your list below." plus " <m> was taken by someone else first." and " <place>, <time> was skipped: it is at the same time as <place>." as they apply; none booked → `fail(400, { error: 'Those spots are not open any more.' })`.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/schedule/spotFilter.test.ts
test('time of day splits at noon and 5 pm', …); // 11:30 am, 12:00 pm, 5:00 pm → am, pm, eve
test('when=3d shows today and the next two days only', …);
test('an unknown when or tod falls back to the default', …); // ?when=zzz → 3d
test('overlapsHeld is true for a spot that starts before a held shift ends', …); // 9–11 vs held 8–10 → true; 10–12 vs 8–10 → false
// tests/routes/personLinks.test.ts
test('the shift says how full it is and names nobody else', …); // "3 of 4 spots filled"; no other volunteer's name in the body
test('I want another spot instead links to the open spots with swap set', …); // href ends "?swap=<booking>#open-spots"
test('taking three spots at once books all three', …);
test('a spot taken meanwhile is skipped and said so', …);
test('a spot overlapping a held shift is disabled and says why', …); // disabled checkbox; "can't be checked"
test('two checked spots at the same time: the second is skipped', …);
test('swap releases the old spot only when a new one is booked', …);
test('a synced link shows no I want another spot instead and ignores swap', …); // synced post with swap → old booking unchanged // post swap with no open shift → old booking unchanged
test('filters are links and the count reads Showing n of total', …); // ?tod=am narrows; "Showing 2 of 9 open spots."
test('the page ends with Tell us when you are free', …); // href /free/<slug>
test('Can\'t make it offers I want another spot instead', …);
test('after cancelling, See open spots sits beside Put me back', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/routes/personLinks.test.ts tests/schedule/spotFilter.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** following `proposed-volunteer-own-link.html`, `proposed-volunteer-cant.html` and `proposed-volunteer-off.html`. Keep the existing per-spot checks (`openSpots` for this person) for each posted shift. Never log a shift key with a name beside it.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Own link: no names, another spot instead, several spots at once, no overlaps"
```

---

### Task 12: Sign-up, When are you free and turned-off link pages (changes 31 to 34, 36, 39)

**Files:**
- Modify: `src/routes/(public)/join/[slug]/+page.server.ts`, `+page.svelte`
- Modify: `src/routes/(public)/free/[slug]/+page.server.ts`, `+page.svelte`
- Modify: `src/routes/(app)/settings/+page.server.ts`, `+page.svelte`
- Modify: `src/lib/server/db/schema.ts` (`org.contact_name`, `org.contact_phone`, `org.contact_email`, text, nullable); create `drizzle/0016_org_contact.sql` by `npm run db:generate`
- Modify: `src/lib/server/app/tokens.ts` (add `turnedOff`), `src/routes/(public)/v/[token]/+page.server.ts`, `+page.svelte`, and the ask and runner routes
- Test: `tests/routes/join.test.ts`, `tests/routes/personLinks.test.ts`, `tests/routes/app.test.ts`

**Interfaces:**
- Consumes: `OpenSpots.svelte`, `spotFilter`, `overlapsHeld` from Task 11.
- Consumes: `org.setup_form_url` and the Settings action that saves it, already built; keep its https check.
- Produces: Settings form action `reach` saving `contact_name`, `contact_phone`, `contact_email` (an email must hold one `@`, else `fail(400, { error: 'That email does not look right' })`; empty saves null).
- Produces: `turnedOff(db, token): Promise<{ group: Group } | null>` in `tokens.ts`: the group of a token row whose `revoked_at` is set; null for an unknown token. The public routes render the turned-off page from it, or the not-found words when it is null.

- [ ] **Step 1: Write the failing tests**

```ts
test('before the move over, the sign-up note links the Setup form', …); // synced org with setup_form_url → link present
test('with no Setup form link, the note has no link', …);
test('the sign-up page lists spots with the same filters and count', …);
test('after signing up, each spot shows its details and four next steps', …); // "What happens next"; 4 list items
test('after sending free times, the page repeats them and gives the date of the next step', …); // "By Saturday, December 5"
test('after sending free times from an own link, spots that fit show; from the public link they do not', …);
test('Settings lists the sign-up and When are you free links to copy', …);
test('Settings refuses a Setup form link that is not https', …);
test('a turned-off own link shows the group, Call, Text and Email keys with the saved contact', …); // tel:, sms: and mailto: hrefs; status 200
test('a turned-off link with no contact saved says Ask your organizer for a new link', …);
test('an unknown link says We could not find this link and shows no contact', …); // status 404
test('Settings saves How volunteers reach you and refuses an email with no @', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/routes/join.test.ts tests/routes/personLinks.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** following `proposed-volunteer-sign-up.html`, `proposed-volunteer-signed-up.html`, `proposed-volunteer-free-sent.html` the Links to share and How volunteers reach you sections of `proposed-settings.html`, and `proposed-volunteer-link-off.html`. The date in "By <date>" is the Saturday before the week they gave.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Sign-up and free pages say what happens next; Settings shares both links"
```

---

### Task 13: Petition progress bars (change 35)

**Files:**
- Modify: `src/routes/(app)/petition/+page.svelte`
- Test: `tests/routes/app.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
test('petition places render as a list of bars, widest = largest count', …); // <ul class="bars">; first bar style width:100%
```

- [ ] **Step 2: Run and see it fail.** Run: `npx vitest run tests/routes/app.test.ts -t "petition places"`. Expected: FAIL.
- [ ] **Step 3: Implement** the list from `proposed-petition.html` (`pv-bars` values without the prefix). Bar width is `count / max * 100%`; a zero max gives empty bars.
- [ ] **Step 4: Run and see it pass.** Run: `npm test`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Petition progress bars fit the screen"
```

---

### Task 13a: Every control looks pressable (change 38)

**Files:**
- Modify: `src/lib/styles/materials.css`
- Test: `tests/styles/materials.test.ts` (new; reads the CSS file as text)

- [ ] **Step 1: Write the failing tests**

```ts
test('.key-row and .key-quiet are raised metal and sink when pressed', …); // background-image var(--metal), box-shadow with --bevel-hi-control and --drop-control; :active uses --inset-key
test('a details summary that is not a key has an edge and a chevron', …); // details > summary:not(.key) rule with a border and ::after
test('a link chip or cell with a state class is raised and sinks when pressed', …); // box-shadow uses --bevel-hi-control and --drop-control; :active uses --inset-key
test('a link in a heading is underlined', …);
```

- [ ] **Step 2:** Run `npx vitest run tests/styles/materials.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Add the rules to `materials.css` with tokens only (the mockup's `app.css` tail, marked `/* 38 */`, has the values). The Today keys come with Task 6.
- [ ] **Step 4:** Run the test again. Expected: PASS. In the preview, tab through Schedule, Who to call and Open spots: every control shows an edge or relief, and a focus ring.
- [ ] **Step 5: Commit**

```bash
git add src/lib/styles/materials.css tests/styles/materials.test.ts
git commit -m "Every control looks pressable"
```

### Task 14: Docs and a look in the preview

**Files:**
- Modify: `docs/handbook.md` (People, the call page, Refill, Updates, Settings, and what volunteers see)
- Modify: `docs/superpowers/specs/2026-12-04-screen-review-changes-design.md` (status line: built)

- [ ] **Step 1:** Run `VHQ_DEV=crowd npx vite dev` and open each changed screen at 1280 and 390 px wide. Nothing scrolls sideways; menus open without script (disable it in the browser); every button is 36 px or taller.
- [ ] **Step 2:** Update the handbook wording to match the new buttons.
- [ ] **Step 3:** Run `npm test && npm run check && npm run build`. Expected: PASS.
- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "Handbook follows the screen review"
```
