# Priority shift prominence on volunteer shift lists

Date: 2026-12-10. Status: approved by Dom (audit complete). Plan: `docs/superpowers/plans/2026-12-10-priority-shift-prominence.md`. Builds on `docs/superpowers/specs/2026-12-09-volunteer-priority-star-design.md`.

## Why

Dennis Jaffe asked for priority shifts to stand out much more clearly in the volunteer shift selector. Today a priority row shares the exact same white paper surface and divider as every regular shift, differing only by a small inline ★ before the place name. Volunteers skimming a day's list can easily miss it.

## Scope

### In scope
- **Volunteer scheduling page day panel and phone day sheet:** `src/routes/(public)/v/[token]/+page.svelte` (the shift rows inside `dayPanel`, `.day` container corner clipping, `.pri-legend` and `.legend` spacing above the shift rows, and `.cal-col` vertical spacing above the calendar).
- **Volunteer sign-up spot list:** `src/lib/components/OpenSpots.svelte` (used by `src/routes/(public)/join/[slug]/new/+page.svelte`).
- **Shared priority badge and legend components:** `src/lib/components/PriorityStar.svelte`, `src/lib/components/PriorityLegend.svelte`, and shared label constant in `src/lib/schedule/priorities.ts`.
- **Tests and docs:** `tests/schedule/priorities.test.ts`, `tests/components/openSpotsNames.test.ts`, `tests/routes/join.test.ts`, `tests/routes/ownLink.test.ts`, `docs/architecture.md`, `docs/changing-things.md`, `docs/handbook.md`, and `docs/README.md`.

### Out of scope (non-goals)
- **`src/lib/components/ShiftCalendar.svelte` day cells:** Unchanged. Priority days keep their existing small ★ and aria-label.
- **Priority source of truth, ordering, and booking rules:** Unchanged (`Places.Priority` tick only; priority rows still sort first via `compareVolunteerSpots`; booking, filtering, and clash rules stay identical).
- **Staff pages and workbook:** Unchanged. Staff pages keep ★ / ◆ and their order; no new workbook columns, migrations, or env vars.
- **No new filters or separate "Priority shifts" section:** Priority rows stay at the top of the day list so each shift appears once.

## Design (Option A: Amber row + solid pill)

All colors come exclusively from `src/lib/styles/tokens.css` (zero hex literals anywhere under `src/` outside `tokens.css`, including in comments). All spacing and font sizes in `.svelte` style blocks use tokens only (no fixed `px`/`rem` in `font-size`, `padding`, `margin`, or `gap`, per `tests/components/restyle.test.ts`). All pages remain server-rendered and work without JavaScript.

### 1. Priority pill (`src/lib/components/PriorityStar.svelte`)
Upgrade `src/lib/components/PriorityStar.svelte` in place (keeping the file path so existing references and historical plans stay valid) from an inline bare star into a solid limonite pill badge:
- **Constant (`src/lib/schedule/priorities.ts`):** Replace the unused `PRIORITY_LABEL` export with `export const PRIORITY_BADGE = 'Priority shift';`. Keep `PRIORITY_LEGEND = '★ Priority shift: please consider these first.'`.
- **Markup:** `<span class="priority-badge"><span aria-hidden="true">★</span> {PRIORITY_BADGE}</span>` so screen readers announce `"Priority shift"` once (never `"Priority Priority shift"`).
- **Placement:** Sits on its own line above the place title (and above `<span class="tag tbc">` when `place.confirm` is true) inside `.what`.
  - In `src/routes/(public)/v/[token]/+page.svelte`, hoist `{#if r.priority}<PriorityStar />{/if}` once at the top of `where` before `{#if r.place.confirm}`. Only `dayPanel` passes rows with `priority: true`, so `Your shifts`, `Check and book`, and `Booked` remain unaffected.
  - In `src/lib/components/OpenSpots.svelte`, render `{#if s.placePriority}<PriorityStar />{/if}` directly above `<strong>{s.where}</strong>` inside `<label class="what">`.
- **Visual styling:**
  - `display: inline-flex; align-items: center; gap: var(--space-1); align-self: flex-start;`
  - `background: var(--limonite-fill); color: var(--on-fill);` (`4.76:1` WCAG AA).
  - `border: 1px solid var(--limonite-fill); border-radius: var(--radius-key);`
  - `padding: var(--space-1) var(--space-2); font-size: var(--fs-body); font-weight: 700; line-height: var(--lh-tight);` (18px body size, matching `.tag.ok`, `.tag.picked`, `.tag.tbc`, and `.tag.sheets` on `/v/[token]`, with no `white-space: nowrap` so narrow screens never overflow).
  - High-contrast and print fallback: under `@media (prefers-contrast: more), (forced-colors: active), print`, switch to `background: var(--surface-raised); color: var(--text-strong); border-color: var(--text-strong);` so stripped print backgrounds cannot create white-on-white text.

### 2. Amber highlighted row treatment
Give pickable priority shift rows Volunteer HQ's established limonite callout treatment (matching `.attention`, `.fu-band`, and `.needs`):
- **On `src/routes/(public)/v/[token]/+page.svelte` (`dayPanel`):**
  - Add `class:is-priority={r.priority}` and `class:is-clash={r.kind === 'clash'}` on `dayPanel`'s `<li>` rows only.
  - Give `.day` `flex-shrink: 0; overflow: hidden;` so bottom rounded corners clip cleanly on a last-child priority or picked row without causing `section.day` to flex-collapse inside `DaySheet`'s `max-height: 50dvh; overflow: auto` flex column.
  - Open priority rows (`.shift-rows li.is-priority:not(.is-clash)`): `background: var(--limonite-wash); border-left: 6px solid var(--limonite-fill); border-bottom: 1px solid var(--limonite-fill);` while keeping `padding: var(--pad-card);`.
  - Clean divider seams:
    - `.shift-rows li.is-priority:not(.is-clash):last-child { border-bottom: 0; }` (no doubled bottom edge on the card).
    - `.shift-rows li.is-priority:not(.is-clash) + li { border-top: 0; }` (single 1px divider between consecutive priority rows and between the last priority row and the first regular row, without erasing the divider after a white clashing priority row).
  - Picked priority rows (`.shift-rows li.is-priority.is-picked`, placed after the open priority rule): `background: var(--azurite-wash); border-left-color: var(--accent-fill); border-bottom-color: var(--accent-fill);` while keeping `.priority-badge` visible.
  - Clashing priority rows (`li.is-priority.is-clash`): stay on white paper without the loud amber wash, keeping `.priority-badge` to explain their top sort position.
  - `Place to be confirmed` tag inside an open priority row (`.shift-rows li.is-priority:not(.is-picked):not(.is-clash) .tag.tbc`): `background: var(--paper);` so the tag stays crisp against `--limonite-wash`.
  - `mine` and `full` rows already have `priority: false` in `ownLink.ts` and stay unchanged.
- **On `src/lib/components/OpenSpots.svelte` (`ul.spots`):**
  - Add `class:is-priority={!!s.placePriority}` on each spot `<li>`.
  - Add `flex-wrap: wrap;` on `.spots > li:not(.dayhead)` and `gap: var(--space-1); flex: 1 1 12rem;` on `.what` so the 18px pill has clear spacing above the place name and never overflows a 390px phone viewport.
  - Open priority rows (`.spots > li.is-priority:not(.clash)`): `background: var(--limonite-wash); border-left: 6px solid var(--limonite-fill); border-bottom-color: var(--limonite-fill); padding-left: var(--pad-card);`.
  - Checked priority rows (`.spots > li.is-priority:has(input:checked)`, explicit specificity `(0,3,2)` beating `:not(.clash)`): `background: var(--azurite-wash); border-left-color: var(--accent-fill); border-bottom-color: var(--accent-fill);` while keeping `.priority-badge` visible.
  - Clashing rows (`.clash`): replace whole-row `opacity: 0.75` (which dropped `.priority-badge` contrast to 3.05:1) with targeted muting (`.clash .what strong { color: var(--text-muted); }` and `.clash .take { opacity: 0.75; }`), keeping `.priority-badge` at full 4.76:1 WCAG AA contrast and leaving clashing priority rows on white paper without the amber wash.

### 3. Legend breathing room and polish
- **Day card legend spacing (`src/routes/(public)/v/[token]/+page.svelte`):**
  - `.pri-legend { padding: var(--space-2) var(--space-4) 0; }` (`16px` left/right).
  - `.legend { padding: var(--space-2) var(--space-4); border-bottom: 1px solid var(--rule); }` (`8px` top/bottom, `16px` left/right) so the `● taken` circle sits comfortably away from the left card border and cleanly separated from the amber priority row directly below.
  - `.cal-col { display: flex; flex-direction: column; gap: var(--space-2); }` so the bold legend has clean breathing room above `ShiftCalendar` without modifying `ShiftCalendar.svelte`.
- **Legend weight (`src/lib/components/PriorityLegend.svelte`):**
  - Keep `PRIORITY_LEGEND = '★ Priority shift: please consider these first.'` unchanged for the day panel and `OpenSpots.svelte`.
  - Add `font-weight: 700;` to `.priority-legend`.
  - Updated 2026-12-12 (P-2): above the calendar on `src/routes/(public)/v/[token]/+page.svelte`, a small GET-form checkbox labelled `Priority shift: please consider these first` (beside the `★`) replaces both the old `Priority places only` button and the standalone calendar `PriorityLegend`, so the checkbox label doubles as the calendar legend line without repeating it.

### 4. Accessibility, contrast, high contrast, and print
- Color never stands alone: every priority row carries explicit text (`★ Priority shift`), a `6px` left border, and a bordered pill.
- Verified WCAG 2.1 AA contrast ratios: `--on-fill` on `--limonite-fill` (`4.76:1`), `--text-strong` on `--limonite-wash` (`15.81:1`), `--text-muted` on `--limonite-wash` (`5.21:1`), `--link` on `--limonite-wash` (`4.77:1`), `--limonite-ink` on `--limonite-wash` (`4.79:1`), `--focus-ring` on `--limonite-wash` / `--azurite-wash` (`3.43:1` / `3.46:1`), and `.dot.ring` on `--limonite-wash` (`3.65:1`).
- Under `@media (prefers-contrast: more), (forced-colors: active), print`, borders (`border-left`, pill `border`) and text remain intact and high-contrast.
