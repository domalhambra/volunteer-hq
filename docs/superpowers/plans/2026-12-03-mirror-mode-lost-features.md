# Lost Features, Mirror-Mode Pass, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the parts of audit rows 10, 12, 17 and 18 that a group still reading its workbook can use: Places that find and sort well, Connect that says where every tab and column goes, a real viewer page, and Ask who is free with a picker and a "Don't contact" mark.

**Architecture:** Everything here is read-only in both modes except one new app-own mark, `person.do_not_contact`, which is kept across reads and set through an `organizer`-guarded action, so it works in mirror mode. Words live in `src/lib/words.ts` or `src/lib/schedule/`; queries in `src/lib/server/app/`. One migration.

**Tech Stack:** SvelteKit 2 / Svelte 5 (runes), Drizzle on Postgres (PGlite in tests), Vitest. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` (sections 5, 6, 9, 10). The audit: appendix of `docs/superpowers/plans/2026-12-03-information-first-redesign.md`, rows 10, 12, 17, 18. Mockup wording: the original mockups, `https://claude.ai/artifact/XUmwdZjqjbkuo2VvbGsn1a`, screens 11 (Places), 8 and 20 (Connect), 39 (Viewer), 35 (Ask who is free).

**Out of this plan (the after-the-move pass, needs Dom's answers first):** rows 11, 13, 14, 15, 16, 19; from row 10 the inline spots, private regular places and "Show 2 more places"; deriving groups from the workbook's category columns.

## Global Constraints

- The Global Constraints of `2026-12-03-information-first-redesign.md` apply unchanged (18 px body, 40 px controls, tokens only, one primary action, server-rendered forms that work without JavaScript, AA contrast, no em dashes, no gendered pronouns, no emoji, made-up test data only).
- Mirror mode: no screen offers a change to the schedule. The `CHANGES` table in `tests/routes/app.test.ts` stays green, and no action added here goes in it.
- A viewer sees short names only. No phones, no addresses, no notes (spec section 9).
- Interface words follow the app as it behaves. Where a mockup promises something the app does not do (an email sent, a preview before saving, groups made from columns), the page says what the app does.
- Work on a `claude/*` branch from `main`. Commit per task. No model identifier and no Co-Authored-By line in commits. One PR at the end; the agent that opens it merges it, and a merge is a deploy.
- `npm test && npm run check && npm run build` pass at the end of every task.

## Calls made for Dom to check

1. **Events and part of town.** Events have no part of town in the workbook. The filter adds "Not set" for them and for any place without one. No `event.quadrant` column yet.
2. **Connect counts rows, not records** ("64 rows go to Schedule"), so the balance rule holds (spec section 10, rule 2).
3. **Connect describes the app as it is:** Ankit's category and List year are "kept on each person's page", not "a group". Deriving groups waits for the second pass.
4. **The viewer's week** opens on this week's Monday; Earlier and Later step a week. Organizers keep the 7-days-from-today zoom.
5. **Viewers see a name and "(asked)" only.** The organizer words ("Booked. Has not answered the reminder yet", "New. Picked this spot online") are left out for viewers.
6. **Ask who is free keeps "Everyone with an email address"** and adds "Let me pick". The counts include people with no email, as the mockup does.
7. **"Don't contact" leaves a person out of Ask who is free and the refill list**, and shows on the person page and People row. Shift reminders to someone already booked still appear. The screen names who was left out.

## Review Focus

1. **A read after setting "Don't contact"** keeps the mark. Test in Task 4.
2. **A viewer in a group whose petition is off, or has no goal,** sees no signature line and no "NaN" or "-2 days left". Test in Task 3.
3. **A tab the reader adds later** (a new entry in `TABS` or `NOT_READ`) without a Connect line fails a test, not the page. Test in Task 2.
4. **A Places search for part of a street** ("7th St") finds the place by address; a place with no address and no area still shows and sorts. Test in Task 1.
5. **"Let me pick" with nothing picked** shows the picker and no addresses, and "Yes, I sent it" is not offered. Test in Task 4.

---

### Task 1: Places: part of town, address search, times, next-shift order (row 10)

**Files:**
- Create: `src/lib/schedule/shiftWords.ts` (move `daysWords` here from `src/lib/server/app/week.ts`; `week.ts` imports it)
- Modify: `src/lib/server/app/places.ts` (`placesList`), `src/routes/(app)/places/+page.server.ts`, `+page.svelte`
- Test: `tests/app/places.test.ts`, `tests/routes/app.test.ts` (places load)

**Interfaces:**
- Produces: `daysWords(shifts: { date: string; start: string; end: string }[]): string` from `src/lib/schedule/shiftWords.ts`, same output as today.
- Produces: `placesList` sorts regular places by `next.date`, then `next.start`, then name, places with no coming shift last; events after places, by date, as today. A place with no `shift_rule` rows gets `pattern = daysWords(its coming shifts)`, else the Locations "Days" text, else "No regular days yet".
- Produces: Places load reads `?part=<Northwest|Northeast|Southeast|Southwest|none>` and `?q=`; `q` matches name, area or address, case-insensitive. A `SwitchBank` labelled "Which part of town" lists "All" plus the parts present in the data, with counts, and "Not set" when any card has no `area`. Search placeholder: "Type a name or a street".

- [ ] **Step 1: Failing tests:** a mirror place with shifts Fri and Sat 10:00 to 12:00 and no rules shows exactly `daysWords` of those shifts, not the raw Days text; the place with tomorrow's shift sorts before the one with Saturday's, and a place with no coming shift is last; `?part=Southeast` keeps only Southeast cards; `?part=none` keeps events and places with no area; `?q=7th st` finds a place whose address is "225 7th St SE"; the existing `daysWords` tests pass from the new import path.
- [ ] **Step 2: Run; fail. Step 3: Implement. Step 4: Run; pass; full check.**
- [ ] **Step 5: Commit** `Places: part of town, street search, times from shifts, next shift first`

### Task 2: Connect: where each tab and each People column goes (row 12)

**Files:**
- Create: `src/lib/workbook/destinations.ts`, `src/routes/home/connect/columns/+page.server.ts`, `+page.svelte`
- Modify: `src/routes/home/connect/+page.server.ts`, `+page.svelte`
- Test: `tests/workbook/destinations.test.ts` (create), `tests/routes/connect.test.ts`

**Interfaces:**
- Produces: `TAB_DESTINATIONS: { tabs: string[]; goesTo: string; href: string; what: string }[]`, one entry per destination; the three sign-up tabs (`SIGNUP_TABS`) share one entry. Exact lines:
  - People → "People" `/people`: "All 21 columns have a home." with the link "See every column" to `/home/connect/columns`
  - Shifts → "Schedule" `/schedule`: "Past and coming. Asked, Tentative, Confirmed, Moved and Cancelled all kept, with their notes."
  - Locations → "Places" `/places`: "With area, part of town, usual days and people wanted per shift."
  - Events → "Places, as one-time events" `/places`: "With address, hours, crowd estimates, lead and notes. Confidential ones stay private."
  - Availability → "Each person's page": "Free days, times and areas, by week."
  - Priorities → "This week's plan" `/week`: "The places and events picked for each week."
  - Petition sheets → "Petition sheets" `/petition/sheets`: "Who holds sheets, who delivers, who picks up."
  - Sheet handoffs → "Petition sheets, as the log" `/petition/sheets`: "Every time sheets changed hands."
  - Sign-up tabs → "Each person's page": "Everything they wrote on the form, word for word."
- Produces: `destinationLines(counts: ({ tab: string } & TabCount)[]): { goesTo: string; href: string | null; what: string; rowsIn: number; placed: number; leftOut: number }[]` summing the sign-up tabs, in `TAB_DESTINATIONS` order, leaving out entries with no counts.
- Produces: `PEOPLE_COLUMN_HOMES: Record<string, string>`, keyed by every header in `TABS.people.headers` (21), each value saying where the column shows on the person page today (for example Status → "Everything else on file", Ankit's category → "Everything else on file, as Category", Volunteer prospect → "Kept, and in the export"). Read `src/routes/(app)/people/[key]/+page.svelte` and `PERSON_FIELDS` for each value; none may promise a group.
- Connect page, after a read: heading "I read your whole workbook.", sentence "N rows in, N placed, N left out.", one line per destination ("139 rows go to People: All 21 columns have a home."), then "6 tabs I don't need to copy" naming every `NOT_READ` tab: "The app works them out from the same shifts, so they show the same thing here." When `leftOut > 0`: "N rows name something the app could not place. See the Problems list" linking `/home/problems`. Keep Check now, Stop and the existing counts table below a `<details>` "See the counts by tab".
- Columns page (organizer only, both modes): "People: where each column goes. All 21 columns from your People tab." Two columns, "In your workbook" and "On each person's page". Closing note: "A column the app does not read stays in the copy of each original row, on the person's page." Link "Back to Connect".

- [ ] **Step 1: Failing tests:** every name in `TABS` (minus the sign-up tabs, which count once) and every `NOT_READ` name is covered by `TAB_DESTINATIONS` or the not-copied list (Review Focus 3); `Object.keys(PEOPLE_COLUMN_HOMES)` equals `TABS.people.headers`; no value contains "group"; `destinationLines` sums three sign-up tabs of 50, 20 and 30 rows into one line of 100; the connect page after a read shows "I read your whole workbook." and a viewer gets 403 on `/home/connect/columns`; the page still has one primary action.
- [ ] **Step 2: Run; fail. Step 3: Implement. Step 4: Run; pass; full check.**
- [ ] **Step 5: Commit** `Connect: where each tab and each People column goes`

### Task 3: The viewer's page (row 17)

**Files:**
- Modify: `src/routes/(app)/+layout.server.ts` (`frame.seesPrivate`), `src/routes/(app)/+layout.svelte`, `src/routes/(app)/schedule/+page.server.ts`, `+page.svelte`, `src/lib/components/DayRow.svelte`, `src/lib/server/app/schedule.ts`
- Test: `tests/routes/app.test.ts` ("viewers (Review Focus 5)"), `tests/app/schedule.test.ts`

**Interfaces:**
- Produces: `viewerSentence(shifts: ShiftView[]): string` in `schedule.ts`: "9 spots are filled across 7 shifts. 5 are still open." Filled = booked and confirmed people (not pencilled); open = `ShiftView.open`. With no shifts: "Nothing is planned this week."
- Produces: for `m.role === 'viewer'` the schedule load ignores `zoom`: `from = mondayOf(?day or today)`, `to = from + 6`, title "Monday, December 7 to Sunday, December 13" (`dateWords` for both ends), Earlier week / Later week step 7 days, an empty day says "Nothing planned".
- Produces: layout shows the tag "View only" beside the group name for a viewer, and the schedule ends with "You can look at this page but not change it. Short names only, with no phone numbers or addresses." plus "Private events are left out." when `frame.seesPrivate` is false, and "To change something, tell your organizer."
- Produces: `DayRow` gets `viewer: boolean`; for a viewer each person shows the short name, and " (asked)" when pencilled, nothing else.
- Produces: when `group.petition_on` and a goal exists, the viewer's schedule shows "Signatures" and "2,140 of 5,000 in hand." plus the days-left words from `src/lib/schedule/petitionWords.ts` (never a negative number), and "See the progress page" linking `/petition`. Data from `petitionState(db, group, now)`.

- [ ] **Step 1: Failing tests:** a viewer on Thursday 2026-12-10 sees Monday 7 to Sunday 13; Later week shows 14 to 20; `viewerSentence` for 9 booked, 1 pencilled and 5 open spots across 7 shifts is the exact sentence; a pencilled person shows "Sam O. (asked)" and no "Asked Wednesday"; the notice and "View only" render for a viewer and not for an organizer; "Private events are left out." is absent for a viewer who sees private events; petition off or no goal shows no "Signatures" heading, and a goal date in the past never prints a negative (Review Focus 2); an organizer's `?zoom=7` is unchanged.
- [ ] **Step 2: Run; fail. Step 3: Implement. Step 4: Run; pass; full check.**
- [ ] **Step 5: Commit** `Viewer: a Monday to Sunday week, view-only notice and the signature count`

### Task 4: Ask who is free: let me pick, and "Don't contact" (row 18)

**Files:**
- Create: `drizzle/0007_person_do_not_contact.sql` (with the meta snapshot and journal entry, generated by `npm run db:generate`), `tests/app/askFree.test.ts`
- Modify: `src/lib/server/db/schema.ts` (`person.do_not_contact boolean not null default false`), `src/lib/server/mirror/store.ts` (`KEPT_ON_READ` gains `[schema.person, ['do_not_contact']]`), `src/lib/server/app/askFree.ts`, `src/lib/server/app/refill.ts` (`whoFits`), `src/lib/server/app/people.ts` (`PersonRow.doNotContact`), `src/lib/server/app/personEdit.ts`, `src/routes/(app)/people/[key]/+page.server.ts` and `+page.svelte`, `src/routes/(app)/people/+page.svelte`, `src/routes/(app)/people/ask-free/+page.server.ts` and `+page.svelte`
- Test: `tests/app/askFree.test.ts`, `tests/mirror/store.test.ts`, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: `setDoNotContact(db, orgId, by, key, on: boolean)` in `personEdit.ts`, writing through `updateTracked` so Undo works; person-page action `?/dnc` guarded by `organizer` (allowed in mirror mode, not in `CHANGES`). The person page shows a switch "Don't contact" with the help line "Left out of Ask who is free and Fill a spot." The People row shows "Don't contact" after the name.
- Produces: `FreeWho = 'noshift' | 'recent' | 'all' | 'pick'`; `freeAskList(db, orgId, today, monday, who, pick?: { keys: string[]; groupIds: string[] })` returns `{ withEmail; noEmail; leftOut: { key: string; name: string }[] }`, where `leftOut` is the chosen people marked `do_not_contact`, removed from both lists. Option 3 is "Let me pick" ("Choose people or a group."), option 4 "Everyone with an email address". The count beside each option is everyone chosen, email or not.
- Produces: the pick travels as `?who=pick&p=<key>&g=<groupId>` (repeated), a GET form with the People page's find box and a checklist; groups listed from `groupLabels` (none in mirror mode, and the group heading is then left out). The sent mark's `about` is `free:<monday>:pick:<keys and groups sorted, joined by commas>`.
- Produces: when `leftOut` is not empty the page says "Left out: N people marked Don't contact." with their names in a `<details>`.
- Produces: `whoFits` leaves out people marked `do_not_contact`.

- [ ] **Step 1: Failing tests:** `freeAskList` for each of the four choices, the no-email split, archived people left out, another group's people never returned; a person marked Don't contact is in `leftOut` and not in `withEmail`; `pick` with no keys and no groups returns empty lists, and the page then shows no addresses and no "Yes, I sent it" (Review Focus 5); `whoFits` leaves the marked person out; a read of the same workbook twice keeps `do_not_contact` (Review Focus 1); `?/dnc` works in mirror mode, writes a change line, and Undo clears it; a viewer gets 403 on `?/dnc`.
- [ ] **Step 2: Run; fail. Step 3: Implement. Step 4: Run; pass; full check.**
- [ ] **Step 5: Commit** `Ask who is free: pick people or a group, and a Don't contact mark kept across reads`

### Task 5: Docs and the whole-app check

**Files:**
- Modify: `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` (section 10, "What stays in the app between reads": add the Don't contact mark; section 7, Weeks: the viewer's week is Monday to Sunday), `docs/decisions.md` (a dated section with the seven calls above and the `dnc` action as an allowed mirror-mode write; note that a person whose workbook row is deleted loses the mark), `docs/architecture.md` (Connect destinations; `KEPT_ON_READ` now holds two tables), `docs/handbook.md` (Don't contact; Let me pick; what a viewer sees), `docs/README.md` (a row for this plan), and the appendix of `2026-12-03-information-first-redesign.md` (rows 12, 17 and 18 done, row 10 in part, pointing here)

- [ ] **Step 1:** Update the docs. **Step 2:** `npm test && npm run check && npm run build`; all pass. **Step 3:** Run the app locally (`npm run dev`) against a mirror-mode group with made-up rows; load `/places`, `/home/connect`, `/home/connect/columns`, `/schedule` as a viewer, `/people/ask-free?who=pick` and a person page, in mirror mode, at 1280 px and 390 px; no horizontal scroll at 390 px (`document.documentElement.scrollWidth <= innerWidth`). **Step 4: Commit** `Docs: the mirror-mode pass of lost features`
- [ ] **Step 5:** Open the PR, merge it, confirm the Netlify deploy is ready, then read the rehearsal copy once and load the four pages on the live site.
