# Volunteer page header contact card and frame alignment

Date: 2026-12-15. Status: approved by Dom (audit complete). Plan: `docs/superpowers/plans/2026-12-15-scheduler-contact-header.md`.

## Why

Commit `a6eab59d` added a second copy of `ContactFooter` directly below the top metal bar in `src/routes/(public)/+layout.svelte` so volunteers could see who to contact without scrolling to the bottom of the page.

On desktop (`>= 768px`), the Volunteer Scheduling Page (`src/routes/(public)/v/[token]/+page.svelte`) widens its `<main>` to `1200px` (`--page-max`) for the side-by-side calendar, and `48rem` for its follow-up steps. Meanwhile, both the top bar inner wrapper (`.narrow-public`) and `ContactFooter` stayed capped at `36rem` (`576px`) centered. As a result:

- The `Volunteer HQ` label in the top metal bar floats near the horizontal center instead of aligning with the page content below it.
- The top contact block and its bottom hairline float in mid-air centered at `36rem`, visually disconnected from the left-aligned group name, greeting, and blue `Book a shift` band underneath.
- The bottom contact footer also floats at `36rem` centered beneath a `1200px` calendar.
- Stacking the top bar, a two-line contact band, the group name, and the greeting pushes the primary booking section down on every screen.

## Scope

### In scope
- **Public frame width syncing (`src/routes/(public)/+layout.svelte`):** Remove `<ContactFooter contact={data?.contact} place="top" />` from the layout. Wrap the public shell in a `.public-frame` container that exposes `--public-max` (`36rem` by default, `48rem` when `:global(main.own)` is present at `>= 768px`, and `var(--page-max)` when `:global(main.own.roomy)` is present at `>= 768px`) using CSS `:has()`. `.narrow-public`, `.public :global(main.wrap)`, and the bottom `ContactFooter` all read `var(--public-max)` so the top bar, page content, and footer share one vertical grid across every public route.
- **Contact component (`src/lib/components/ContactFooter.svelte`):** Replace the `'top'` variant with `place?: 'head' | 'foot'` (default `'foot'`).
  - `place="foot"` renders `<footer>` as before, reading `max-width: var(--public-max, 36rem)` so it aligns with the active page width while falling back cleanly to `36rem` when rendered standalone.
  - `place="head"` renders `<aside class="contact contact-head" aria-label="Contact">` as a quiet raised-paper card (`background: var(--surface-raised)`, `border: 1px solid var(--rule)`, `border-radius: var(--radius)`, token-only padding and spacing, `font-size: var(--fs-body)`), with text inside the card left-aligned at all widths.
- **Page-head contact placement on entry and long pages:**
  - `src/routes/(public)/v/[token]/+page.svelte`: Show `<ContactFooter {contact} place="head" />` beside the group name and `Hi {data.first}` greeting on both the volunteer calendar view and the runner Sheet runs view. On wide calendar screens (`>= 768px`), the greeting sits on the left and the quiet paper contact card sits on the right, using the open horizontal space above `Book a shift` and `Your sheet runs` with zero extra desktop vertical height. On narrow viewports (`< 768px`) or when a long name causes wrapping, the card stacks cleanly flush-left with left-aligned text. The first-visit bookmark line (`data.welcome`) sits directly below the page-head row in the volunteer calendar branch so the header stays compact.
  - `src/routes/(public)/join/[slug]/+page.svelte` and `src/routes/(public)/join/[slug]/new/+page.svelte`: Show `<ContactFooter contact={data.contact} place="head" />` inside a matching `.page-head` directly under the group name and `<h1>` heading (stacked full-width left-aligned in the `36rem` reading column across every screen state).
- **Server load parity (`src/routes/(public)/join/[slug]/+page.server.ts`, `src/routes/(public)/join/[slug]/new/+page.server.ts`):** Return `contact: groupContact(group)` from both route `load` functions so both SvelteKit runtime and direct Vitest route `render()` tests receive the group's Settings contact rather than falling back to the default constant.
- **Tests and docs:** Update `tests/routes/round2Pages.test.ts` and add coverage for page-head contact placement, all five `ContactFooter` fallback branches, negative placement on sub-pages, and Settings contact isolation on `/v/[token]`, `/join/[slug]`, and `/join/[slug]/new`. Verify `tests/components/restyle.test.ts` and `scripts/docs_check.py`. Update `docs/architecture.md`, `docs/decisions.md` (marking the earlier 2026-12-15 row superseded in place and adding a new row), `docs/changing-things.md`, and `docs/README.md`.

### Out of scope (non-goals)
- **Short single-screen public sub-pages:** Booking steps (`sheets`, `check`, `done`, `runs.finish` inside `/v/[token]`), `/v/[token]/cant`, `/v/[token]/more`, `/v/[token]/report`, `/v/[token]/sheets`, `/v/[token]/suggest`, and `TurnedOff.svelte` do **not** show a page-head contact card; they keep the width-aligned bottom `ContactFooter` only so their focused task forms stay uncluttered (and `TurnedOff` already presents a prominent organizer contact card as its main content).
- **Contact wording and link behavior:** Unchanged. "Questions? Ask [name, title]. Email [mailto link]. Text or call [phone]." keeps email as an unencoded `mailto:` link (`min-height: var(--control-min)`) and phone as plain text (no `sms:` or `tel:` links in `ContactFooter`). `CallDennis.svelte` stays unchanged.
- **Organizer layout (`src/routes/(app)/+layout.svelte`), workbook, database, and Apps Script:** Unchanged.

## Design (Option 2: Page-head split card + frame width alignment)

All colors come exclusively from `src/lib/styles/tokens.css` (no hex values outside `tokens.css`). All `font-size`, `padding`, `margin`, and `gap` rules in `.svelte` style blocks use CSS custom property tokens only (per `tests/components/restyle.test.ts`). No `.svelte` style block references or redefines shared material classes (`.stack`, `.bar`, `.card`, `.paper`, `.plate`, `.well`, `.window`, `.pill`). Everything renders on the server and works without JavaScript.

### 1. Frame width alignment (`src/routes/(public)/+layout.svelte`)
- Wrap `<header class="bar">`, `<p class="waiting">`, `<div class="public">`, and the bottom `<ContactFooter contact={data?.contact} />` inside `<div class="public-frame">`.
- Remove `<ContactFooter contact={data?.contact} place="top" />` from `+layout.svelte`.
- Define width alignment purely in CSS with Svelte 5 `:global(...)` inside `:has()` so child `<main>` elements match and Svelte never strips the selectors as unused:
  - `.public-frame { --public-max: 36rem; }`
  - Under `@media (min-width: 768px)`:
    - `.public-frame:has(:global(main.own)) { --public-max: 48rem; }`
    - `.public-frame:has(:global(main.own.roomy)) { --public-max: var(--page-max); }`
  - `.narrow-public { max-width: var(--public-max); min-height: var(--control-h); display: flex; align-items: center; }` (keep bare `.narrow-public`, never `.bar .narrow-public`, per `tests/components/restyle.test.ts`).
  - `.public :global(main.wrap) { max-width: var(--public-max); margin: 0 auto; width: 100%; }` (keep `v/[token]/+page.svelte`'s own `main.wrap.own` and `main.wrap.own.roomy` max-width rules as a fallback for browsers without `:has()`).
- Result: `Volunteer HQ` in the top bar, `<main>`, and the bottom `ContactFooter` always share the exact same left and right edges on every screen (`36rem`, `48rem`, or `1200px`).

### 2. Contact component (`src/lib/components/ContactFooter.svelte`)
- Props: `let { contact = CONTACT, place = 'foot' }: { contact?: Contact; place?: 'head' | 'foot' } = $props();`
- Element: `<svelte:element this={place === 'head' ? 'aside' : 'footer'} class="contact" class:contact-head={place === 'head'} aria-label={place === 'head' ? 'Contact' : undefined}>`
  - Uses `.contact-head` rather than `.head` so global `.head` in `src/lib/styles/materials.css` never collides with the `<aside>`.
- Structure: Keep the exact existing 5 fallback branches and exact rendered text (`Questions? Ask ...`, `Email ...`, `Text or call ...`). Keep `mailto:${contact.email}` unencoded.
  - When `ask` is present and `(contact.email || contact.phone)` is truthy, wrap the email and phone spans inside `<span class="reach">` with single-space whitespace preserved between sibling spans so tag-stripped text matches byte-for-byte. When `ask` is present with neither email nor phone, omit `.reach`.
  - In `foot` mode, `.reach { display: contents; }` keeps wrapping identical to today.
  - In `head` mode, `.contact.contact-head .reach { display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--space-2); }` keeps email and phone together on line 2 underneath `Questions? Ask ...`.
- Styling:
  - `.contact` (foot): `max-width: var(--public-max, 36rem);` with existing spacing, `border-top: 1px solid var(--rule)`, `font-size: var(--fs-body)`, `color: var(--text-muted)`.
  - `.contact.contact-head`:
    - `flex-direction: column; flex-wrap: nowrap; align-items: flex-start; justify-content: flex-start; gap: 0;`
    - `max-width: none; margin: 0; padding: var(--space-2) var(--space-3);`
    - `background: var(--surface-raised); border: 1px solid var(--rule); border-radius: var(--radius);`
    - `font-size: var(--fs-body); line-height: var(--lh-body); color: var(--text-muted);`
    - Text inside `.contact-head` stays left-aligned at all breakpoints so the bordered card reads cleanly whether parked on the right or wrapped flush-left.
  - `.contact a`: `display: inline-flex; align-items: center; min-height: var(--control-min); color: var(--link);`
  - High-contrast and print safety: under `@media (prefers-contrast: more), (forced-colors: active), print`, strengthen `.contact.contact-head` border to `border-color: var(--border-strong);`.

### 3. Page-head layout on wide vs. narrow pages
- **Wide scheduler greeting (`src/routes/(public)/v/[token]/+page.svelte`):**
  - Extract a single `{#snippet greetingHead()}` used in both the Volunteer shifts calendar branch and the Sheet runs branch (and never on `done`, `sheets`, `check`, `runs.finish`, or `data.off`):
    ```svelte
    {#snippet greetingHead()}
      <div class="page-head">
        <div class="head-title">
          <p class="quiet">{data.group}</p>
          <h1>Hi {data.first}</h1>
        </div>
        <ContactFooter {contact} place="head" />
      </div>
    {/snippet}
    ```
  - Keep `{#if data.welcome}<p class="quiet">This is your Volunteer Scheduling Page. Bookmark it to come back.</p>{/if}` immediately below `{@render greetingHead()}` in the volunteer calendar branch, and preserve the existing `h1 + .quiet` rule (still used on the `check` screen).
  - Layout styles for `.page-head`:
    - Default (mobile): `display: flex; flex-direction: column; gap: var(--space-3);`
    - Desktop inside `main.roomy` (`@media (min-width: 768px)`):
      - `main.roomy .page-head { flex-direction: row; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--space-3) var(--space-6); }`
    - Zero `:global(.contact...)` cross-component overrides needed.
- **Narrow entry pages (`src/routes/(public)/join/[slug]/+page.svelte`, `src/routes/(public)/join/[slug]/new/+page.svelte`):**
  - Define a `{#snippet pageHead(title: string)}` in each page that renders `<div class="page-head"><div class="head-title"><p class="quiet">{data.group}</p><h1>{title}</h1></div><ContactFooter contact={data.contact} place="head" /></div>` and call it inside each existing `{#if}` screen branch (`pending`, `shared`, `notfound`, `find` on `join/[slug]`; `done !== null` and form branch on `join/[slug]/new`).
  - Style `.page-head { display: flex; flex-direction: column; gap: var(--space-3); }` so the contact card stacks full-width left-aligned under the heading in the `36rem` column.
  - Return `contact: groupContact(group)` from `load` in both `src/routes/(public)/join/[slug]/+page.server.ts` and `src/routes/(public)/join/[slug]/new/+page.server.ts`.

### 4. Accessibility and constraints checklist
- **Landmarks:** `place="head"` renders `<aside class="contact contact-head" aria-label="Contact">` (distinct from the bottom `<footer>` landmark) and never duplicates a second `<footer>`.
- **Type and tap targets:** `.contact-head` explicitly sets `font-size: var(--fs-body)` (18px floor, even inside `main.wrap.own` at `>= 1024px`) and the `mailto:` link keeps `min-height: var(--control-min)` (`36px`).
- **No JS required:** Width syncing (`:has()`), responsive stacking (`@media`), and server-rendered markup work identically with JavaScript disabled.
- **No real volunteer data or hex values:** All new tests use made-up fixtures only; all styling uses `tokens.css` variables.
