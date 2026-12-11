# Priority Shift Prominence Implementation Plan

**Goal:** Make priority shifts stand out clearly on both volunteer shift lists (`/v/[token]` day panel/sheet and `OpenSpots.svelte` on `/join/[slug]/new`) using Volunteer HQ's limonite callout treatment (amber wash + 6px left bar + solid 18px `★ Priority shift` pill), while adding breathing room around the day card's `.legend` (`● taken`, `○ open, yours to pick`) and leaving `ShiftCalendar.svelte` untouched.

**Design spec:** `docs/superpowers/specs/2026-12-10-priority-shift-prominence-design.md` (approved by Dom after pre-implementation audit).

**Branch / PR Scope:** Single PR / commit sequence on branch `highlight_priority_shifts` (do not commit to `main`; do not push to remote). Keep commits clean and focused (1 commit for code + tests + docs, or 2 commits: code+tests, then docs).

---

## 1. Exact Files, Public APIs, Markup, and CSS Contracts

### 1.1 `src/lib/schedule/priorities.ts`
- **Remove:** `export const PRIORITY_LABEL = 'Priority';` (zero remaining callers in `src/`; `ShiftCalendar.svelte` uses inline `, Priority`).
- **Add:** `export const PRIORITY_BADGE = 'Priority shift';`
- **Keep unchanged:** `PRIORITY_LEGEND = '★ Priority shift: please consider these first.'`, `PriorityKind`, `PrioritySource`, `starKey`, `buildPrioritySource`, `priorityOfSpot`, `priorityRank`, `prioritySymbol`, `priorityPrefix`, `comparePrioritySpots`, `isPriorityPlace`, `VolunteerOrder`, `compareVolunteerSpots`.

### 1.2 `src/lib/components/PriorityStar.svelte`
- Keep file path `src/lib/components/PriorityStar.svelte` unchanged (historical plans cite it and `docs_check.py` fails on dead paths).
- No props.
- **Script:** `import { PRIORITY_BADGE } from '../schedule/priorities';`
- **Markup:**
  ```svelte
  <span class="priority-badge"><span aria-hidden="true">★</span> {PRIORITY_BADGE}</span>
  ```
- **Styles (exact tokens, zero fixed `px`/`rem` on font-size/padding/margin/gap):**
  ```css
  .priority-badge {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    align-self: flex-start;
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--limonite-fill);
    border-radius: var(--radius-key);
    background: var(--limonite-fill);
    color: var(--on-fill);
    font-size: var(--fs-body);
    font-weight: 700;
    line-height: var(--lh-tight);
  }
  @media (prefers-contrast: more), (forced-colors: active), print {
    .priority-badge {
      background: var(--surface-raised);
      color: var(--text-strong);
      border-color: var(--text-strong);
    }
  }
  ```
- Do **not** set `white-space: nowrap` on `.priority-badge`.

### 1.3 `src/lib/components/PriorityLegend.svelte`
- Keep markup `<p class="priority-legend">{PRIORITY_LEGEND}</p>`.
- Update `.priority-legend` style to add `font-weight: 700;` (keep `margin: 0; font-size: var(--fs-body); color: var(--limonite-ink);`).

### 1.4 `src/routes/(public)/v/[token]/+page.svelte`
- **`where` snippet (lines 57–64):** Hoist `{#if r.priority}<PriorityStar />{/if}` once before `{#if r.place.confirm}` (remove the inline `<PriorityStar />` from inside `<strong>` and from before `<span class="tag tbc">` in the branch):
  ```svelte
  {#snippet where(r: { place: { title: string; note: string; confirm: boolean }; address: string | null; priority?: boolean }, maps = true)}
    {#if r.priority}<PriorityStar />{/if}
    {#if r.place.confirm}
      <span class="tag tbc">{r.place.title}</span><span class="quiet">{r.place.note}</span>
    {:else}
      <strong>{r.place.title}</strong>
      {#if r.place.note || r.address}<span class="quiet">{r.place.note}{#if maps && r.address}{' · '}<a href={mapsUrl(r.address)}>Open in maps</a>{/if}</span>{/if}
    {/if}
  {/snippet}
  ```
- **`dayPanel` `<li>` (line 78):** Add `class:is-priority={r.priority}` and `class:is-clash={r.kind === 'clash'}` alongside existing `class:full={r.kind === 'full'}` and `class:is-picked={r.kind === 'picked'}`:
  ```svelte
  <li class:full={r.kind === 'full'} class:is-picked={r.kind === 'picked'} class:is-priority={r.priority} class:is-clash={r.kind === 'clash'}>
  ```
  Do **not** add `is-priority` or `is-clash` to any other `ul.shift-rows` (`done`, `check`, `mine`, `runs`).
- **Styles in `<style>`:**
  - Calendar column spacing (never touch `ShiftCalendar.svelte`):
    ```css
    .cal-col {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
    ```
  - Day panel corner clipping without collapsing in `DaySheet`'s `50dvh` flex column (never style `.paper`):
    ```css
    .day {
      flex-shrink: 0;
      overflow: hidden;
    }
    ```
  - Legend breathing room (`.pri-legend` and `.legend`):
    ```css
    .pri-legend {
      padding: var(--space-2) var(--space-4) 0;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-1) var(--space-4);
      padding: var(--space-2) var(--space-4);
      border-bottom: 1px solid var(--rule);
      color: var(--text-muted);
    }
    ```
  - Priority row wash, left bar, dividers, picked override, and `.tag.tbc` contrast (order matters for cascade!):
    ```css
    .shift-rows li.is-priority:not(.is-clash) {
      background: var(--limonite-wash);
      border-left: 6px solid var(--limonite-fill);
      border-bottom: 1px solid var(--limonite-fill);
    }
    .shift-rows li.is-priority:not(.is-clash):last-child {
      border-bottom: 0;
    }
    .shift-rows li.is-priority:not(.is-clash) + li {
      border-top: 0;
    }
    .shift-rows li.is-picked {
      background: var(--azurite-wash);
    }
    .shift-rows li.is-priority.is-picked {
      background: var(--azurite-wash);
      border-left-color: var(--accent-fill);
      border-bottom-color: var(--accent-fill);
    }
    .shift-rows li.is-priority:not(.is-picked):not(.is-clash) .tag.tbc {
      background: var(--paper);
    }
    ```
    Note: Keep existing `padding: var(--pad-card);` on `.shift-rows li`. Do not add `border-top` on `.is-priority` (that would double borders to 2px).

### 1.5 `src/lib/components/OpenSpots.svelte`
- **`row` snippet (lines 84–102):**
  - Add `class:is-priority={!!s.placePriority}` on `<li>`:
    ```svelte
    <li class:clash class:is-priority={!!s.placePriority}>
      <label for={`spot-${index(s)}`} class="what">
        {#if s.placePriority}<PriorityStar />{/if}
        <strong>{s.where}</strong>
    ```
    (Remove `<PriorityStar />` from inside `<strong>`.)
- **Styles in `<style>`:**
  - `.spots > li:not(.dayhead)`: add `flex-wrap: wrap;` (keep existing `display: flex; align-items: center; justify-content: space-between; gap: var(--space-2) var(--gap-item); padding: var(--space-2) var(--space-2); border-bottom: 1px solid var(--rule);`).
  - `.what`: add `gap: var(--space-1);` and change `flex: 1 1 auto;` to `flex: 1 1 12rem;`.
  - Priority row wash + checked specificity fix (`.spots > li.is-priority:has(input:checked)` has specificity `(0,3,2)` beating `:not(.clash)` `(0,3,1)`):
    ```css
    .spots > li.is-priority:not(.clash) {
      background: var(--limonite-wash);
      border-left: 6px solid var(--limonite-fill);
      border-bottom-color: var(--limonite-fill);
      padding-left: var(--pad-card);
    }
    .spots > li:has(input:checked) {
      background: var(--azurite-wash);
    }
    .spots > li.is-priority:has(input:checked) {
      background: var(--azurite-wash);
      border-left-color: var(--accent-fill);
      border-bottom-color: var(--accent-fill);
    }
    ```
  - Clashing row contrast fix (replace `.clash { opacity: 0.75; }` so `.priority-badge` keeps full 4.76:1 WCAG AA contrast):
    ```css
    .clash .what strong {
      color: var(--text-muted);
    }
    .clash .take {
      cursor: not-allowed;
      background: var(--section-100);
      opacity: 0.75;
    }
    ```

### 1.6 Documentation Updates
- **`docs/README.md`:** Add rows for:
  - `superpowers/specs/2026-12-10-priority-shift-prominence-design.md`
  - `superpowers/plans/2026-12-10-priority-shift-prominence.md`
- **`docs/architecture.md`:** Update rows for `src/lib/components/OpenSpots.svelte` and `src/lib/components/PriorityStar.svelte`, `src/lib/components/PriorityLegend.svelte` to describe the solid `★ Priority shift` badge and amber highlighted priority row (and `PRIORITY_BADGE`).
- **`docs/changing-things.md`:** Update the `Change the priority star on the volunteer pages` section (lines 179–184) to cite `docs/superpowers/specs/2026-12-10-priority-shift-prominence-design.md` and `PRIORITY_BADGE` instead of `PRIORITY_LABEL`.
- **`docs/handbook.md`:** Update line 141 (`The calendar` bullet) so it describes priority rows as amber-highlighted with a `★ Priority shift` badge (while calendar cells keep their small ★). Never write `"own page"` or `"own link"` in `docs/handbook.md`.

---

## 2. Constraints for the Coder

1. **Zero hex literals anywhere under `src/` outside `src/lib/styles/tokens.css`**, including in CSS/TS comments (`tests/components/restyle.test.ts`).
2. **Zero `px` or `rem` literals in `font-size`, `padding`, `margin`, or `gap` inside any `.svelte` `<style>` block** (`tests/components/restyle.test.ts`). `border-left: 6px`, `border: 1px`, and `flex: 1 1 12rem` are allowed.
3. **Never target `.paper`, `.plate`, `.card`, `.pill`, `.stack`, `.bar`, `.well`, or `.window` in any `.svelte` `<style>` block** (`tests/components/restyle.test.ts`). Use `.day` and `.priority-badge`.
4. **Never write em dashes (`—`) in `.svelte` markup/scripts/comments** (`tests/components/restyle.test.ts`).
5. **Never write `"own page"` or `"own link"` in `src/` or `docs/handbook.md`** (`tests/ownWording.test.ts`).
6. **Never include any model identifier or `Co-Authored-By` trailer** in any file or git commit (`CLAUDE.md`).
7. **Do not touch `src/lib/components/ShiftCalendar.svelte`**, booking/priority logic, staff pages, `src/lib/styles/tokens.css`, `src/lib/styles/materials.css`, or workbook sync.
8. **Do not leak `is-priority` / `is-clash` into other `ul.shift-rows` lists** (`done`, `check`, `mine`, `runs`) on `/v/[token]/+page.svelte`.
9. **Made-up fixture rows only** in all tests (`tests/`). Never log cell values.
10. **Quote only existing paths in docs** so `scripts/docs_check.py` (run inside `npm test`) passes.
11. **Do not push to remote and do not commit to `main`:** stay on `highlight_priority_shifts`.

---

## 3. Validation Checks & Validator Instructions

### 3.1 Required Test Updates & New Assertions
1. **`tests/schedule/priorities.test.ts`:**
   - Replace `PRIORITY_LABEL` import/assertion with `PRIORITY_BADGE` (`expect(PRIORITY_BADGE).toBe('Priority shift')`).
   - Keep `expect(PRIORITY_LEGEND).toBe('★ Priority shift: please consider these first.')`.
2. **`tests/components/openSpotsNames.test.ts`:**
   - Assert priority rows render `class="...is-priority..."` and `<span class="priority-badge"><span aria-hidden="true">★</span> Priority shift</span>` *before* `<strong>` (not inside `<strong>`).
   - Assert `priority: 'star'` alone gets neither `is-priority` nor `priority-badge`.
   - Assert a clashing priority spot gets both `clash` and `is-priority` and retains `priority-badge`.
   - Assert spots past day 4 inside `<details class="later">` also render `is-priority` and `priority-badge` identically.
   - Negative check: no `role="img" aria-label="Priority"` on spot rows, and when no spot has `placePriority`, no `priority-badge` and no `Priority shift` legend render.
3. **`tests/routes/join.test.ts`:**
   - Update lines 332–341 to assert `class="priority-badge"` + `Priority shift` + `is-priority` on the ticked place's row and `★ Priority shift: please consider these first.` in the legend; evening filter renders neither `priority-badge` nor `Priority shift` nor `is-priority`.
4. **`tests/routes/ownLink.test.ts`:**
   - Update the `the priority star on the own link (2026-12-09)` suite and add assertions covering:
     - Open priority row has `is-priority` (and neither `is-picked` nor `is-clash`) and renders `<span class="priority-badge"><span aria-hidden="true">★</span> Priority shift</span>` before `<strong>` (not inside `<strong>`).
     - Picked priority row (`?pick=<PLAZA_FRI>&day=2025-12-05`) has both `is-picked` and `is-priority` and keeps `priority-badge`.
     - Clashing priority row (person holds a shift overlapping the priority spot) has both `is-clash` and `is-priority` and keeps `priority-badge`.
     - `full` and `mine` rows at a Priority-ticked place have neither `is-priority` nor `priority-badge`.
     - `toConfirm === true` at a Priority-ticked place renders `priority-badge` (`Priority shift`) before `<span class="tag tbc">Place to be confirmed</span>`.
     - Non-`dayPanel` screens (`Your shifts`, `Check and book`, `Booked`) have zero `is-priority` and zero `priority-badge` even when the booked/picked shift is at a Priority-ticked place.
     - Day with zero priority shifts renders `.legend` with no `.pri-legend` and no `is-priority` rows.
     - Calendar day cell still renders `aria-label="Fri 5 December, ... Priority"` (unchanged `ShiftCalendar`).

### 3.2 Automated Commands (All Must Pass with Exit Code 0)
Run targeted tests while iterating, then run all three required repo gates in full before finishing:
1. Targeted: `npx vitest run tests/schedule/priorities.test.ts tests/components/openSpotsNames.test.ts tests/components/restyle.test.ts tests/routes/join.test.ts tests/routes/ownLink.test.ts tests/ownWording.test.ts tests/docs.test.ts`
2. Full test suite (includes `tests/docs.test.ts`, `restyle.test.ts`, `ownWording.test.ts`, `materials.test.ts`): `npm test`
3. Type & Svelte check: `npm run check`
4. Production build: `npm run build`

### 3.3 Logical & CSS Verification Checks
Verify directly in the final diff / built output:
1. Grep `src/` (excluding `tokens.css`) for hex colors -> 0 matches.
2. Grep `src/` for `PRIORITY_LABEL` -> 0 matches.
3. Confirm `git diff --name-only` does NOT include `src/lib/components/ShiftCalendar.svelte` or `src/lib/styles/tokens.css` or `src/lib/styles/materials.css`.
4. Confirm exact CSS cascade order in `src/routes/(public)/v/[token]/+page.svelte` (`.is-priority.is-picked` after `.is-priority:not(.is-clash)`, `.day` has `flex-shrink: 0; overflow: hidden;`, `.legend` has `padding: var(--space-2) var(--space-4); border-bottom: 1px solid var(--rule);`) and `src/lib/components/OpenSpots.svelte` (`.spots > li.is-priority:has(input:checked)` after `.spots > li.is-priority:not(.clash)`, no `.clash { opacity: 0.75; }`, `.spots > li:not(.dayhead)` has `flex-wrap: wrap;`).
5. Confirm `git log -n 2` has zero model identifiers and zero `Co-Authored-By` trailers.

### 3.4 Required Validation Report Format
Post to `@coordinator` on the Swarm board with:
- Commits created (hash + subject) and `git status`
- Exact commands run with raw exit codes and key summary lines (test file/case counts, `svelte-check` errors/warnings, build result)
- Check-by-check Pass/Fail table covering every item in §3.1, §3.2, and §3.3
- Any deviations or observations (expected: none)
