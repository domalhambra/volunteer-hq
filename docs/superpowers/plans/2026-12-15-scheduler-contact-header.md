# Implementation plan: Volunteer page header contact card and frame alignment

Date: 2026-12-15. Spec: `docs/superpowers/specs/2026-12-15-scheduler-contact-header-design.md`.

## Goal

Fix the misaligned `36rem` header and contact strip on wide desktop public pages by syncing the public frame width (`Volunteer HQ` top bar, `<main>`, and bottom `ContactFooter`) to the active screen width (`36rem`, `48rem`, or `--page-max`), removing the layout-level top contact band, and placing a quiet raised-paper contact card beside the greeting on the Volunteer Scheduling Page (calendar and sheet runs views) and beneath the heading on the sign-up entry pages.

## PR / Task Scope & Interfaces

Single cohesive PR / commit sequence on the active feature branch (`scheduler_contact_info_header`).

### Files to modify

1. **`src/routes/(public)/+layout.svelte`**
   - Wrap `<header class="bar">`, `<p class="waiting" ...>`, `<div class="public">`, and the bottom `<ContactFooter contact={data?.contact} />` inside `<div class="public-frame">`.
   - Remove `<ContactFooter contact={data?.contact} place="top" />`.
   - Update the top HTML comment to state that the contact line sits in the page head of the scheduling and sign-up entry pages and at the foot of every volunteer page.
   - Add CSS:
     ```css
     .public-frame {
       --public-max: 36rem;
     }
     @media (min-width: 768px) {
       .public-frame:has(:global(main.own)) {
         --public-max: 48rem;
       }
       .public-frame:has(:global(main.own.roomy)) {
         --public-max: var(--page-max);
       }
     }
     ```
   - Update `.narrow-public` (keep the bare class selector; never `.bar .narrow-public`) from `max-width: 36rem` to `max-width: var(--public-max)`.
   - Update `.public :global(main.wrap)` from `max-width: 36rem` to `max-width: var(--public-max)`.

2. **`src/lib/components/ContactFooter.svelte`**
   - Public prop signature:
     ```ts
     let { contact = CONTACT, place = 'foot' }: { contact?: Contact; place?: 'head' | 'foot' } = $props();
     ```
   - Root element:
     ```svelte
     <svelte:element
       this={place === 'head' ? 'aside' : 'footer'}
       class="contact"
       class:contact-head={place === 'head'}
       aria-label={place === 'head' ? 'Contact' : undefined}
     >
     ```
   - Markup for all 5 fallback branches (preserving exact single-space flattened text when tags are stripped to empty string):
     ```svelte
     {#if ask}
       <span>Questions? Ask {ask}.</span>
       {#if contact.email || contact.phone}
         {' '}<span class="reach">
           {#if contact.email}<span>Email <a href={`mailto:${contact.email}`}>{contact.email}</a>.</span>{/if}
           {#if contact.email && contact.phone}{' '}{/if}
           {#if contact.phone}<span>Text or call {contact.phone}.</span>{/if}
         </span>
       {/if}
     {:else if contact.email && contact.phone}
       <span>Questions? Email <a href={`mailto:${contact.email}`}>{contact.email}</a>.</span>{' '}
       <span>Text or call {contact.phone}.</span>
     {:else if contact.email}
       <span>Questions? Email <a href={`mailto:${contact.email}`}>{contact.email}</a>.</span>
     {:else if contact.phone}
       <span>Questions? Text or call {contact.phone}.</span>
     {:else}
       <span>Questions? Ask {contact.name}.</span>
     {/if}
     ```
   - Styles (tokens only, no `.head` class name):
     - `.contact`: change `max-width: 36rem;` to `max-width: var(--public-max, 36rem);`.
     - `.reach`: `display: contents;` (keeps `foot` mode wrapping identical).
     - Replace `.contact.top` with `.contact.contact-head`:
       ```css
       .contact.contact-head {
         flex-direction: column;
         flex-wrap: nowrap;
         align-items: flex-start;
         justify-content: flex-start;
         gap: 0;
         max-width: none;
         margin: 0;
         padding: var(--space-2) var(--space-3);
         background: var(--surface-raised);
         border: 1px solid var(--rule);
         border-radius: var(--radius);
         font-size: var(--fs-body);
         line-height: var(--lh-body);
         color: var(--text-muted);
       }
       .contact.contact-head .reach {
         display: flex;
         flex-wrap: wrap;
         align-items: center;
         gap: 0 var(--space-2);
       }
       @media (prefers-contrast: more), (forced-colors: active), print {
         .contact.contact-head {
           border-color: var(--border-strong);
         }
       }
       ```
     - `.contact a`: upgrade `min-height: 36px;` to `min-height: var(--control-min);`.

3. **`src/routes/(public)/v/[token]/+page.svelte`**
   - Import `ContactFooter` from `../../../../lib/components/ContactFooter.svelte`.
   - Add `{#snippet greetingHead()}` inside `<main class="wrap own" ...>`:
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
   - Replace the `<p class="quiet">{data.group}</p>` + `<h1>Hi {data.first}</h1>` pair with `{@render greetingHead()}` in:
     - The runner `runs` branch (around line 425).
     - The default volunteer calendar branch (around line 507), keeping `{#if data.welcome}<p class="quiet">This is your Volunteer Scheduling Page. Bookmark it to come back.</p>{/if}` directly below `{@render greetingHead()}`.
   - Do NOT add `greetingHead()` to `done`, `sheets`, `check`, `runs.finish`, or `data.off` (`TurnedOff`).
   - Keep the existing `h1 + .quiet` rule (used on the `check` screen) and existing `main.wrap.own` / `main.wrap.own.roomy` max-width rules (browser fallback for `:has()`).
   - Add `.page-head` styles:
     ```css
     .page-head {
       display: flex;
       flex-direction: column;
       gap: var(--space-3);
     }
     @media (min-width: 768px) {
       main.roomy .page-head {
         flex-direction: row;
         flex-wrap: wrap;
         align-items: flex-end;
         justify-content: space-between;
         gap: var(--space-3) var(--space-6);
       }
     }
     ```
     (No `:global(.contact...)` overrides needed; `.head-title` is already defined globally in `src/lib/styles/materials.css`.)

4. **`src/routes/(public)/join/[slug]/+page.server.ts` & `src/routes/(public)/join/[slug]/+page.svelte`**
   - In `+page.server.ts`: import `groupContact` from `../../../../lib/schedule/contact` and include `contact: groupContact(group)` in the `load` return object.
   - In `+page.svelte`: import `ContactFooter` from `../../../../lib/components/ContactFooter.svelte`, define `{#snippet pageHead(title: string)}`:
     ```svelte
     {#snippet pageHead(title: string)}
       <div class="page-head">
         <div class="head-title">
           <p class="quiet">{data.group}</p>
           <h1>{title}</h1>
         </div>
         <ContactFooter contact={data.contact} place="head" />
       </div>
     {/snippet}
     ```
     Remove the standalone `<p class="quiet">{data.group}</p>` above the `{#if screen === ...}` chain, and replace each screen's `<h1>...</h1>` with `{@render pageHead('...')}` across all 4 branches (`pending`, `shared`, `notfound`, `find`).
   - Add `.page-head { display: flex; flex-direction: column; gap: var(--space-3); }` in `<style>`.

5. **`src/routes/(public)/join/[slug]/new/+page.server.ts` & `src/routes/(public)/join/[slug]/new/+page.svelte`**
   - In `+page.server.ts`: `groupContact` is already imported on line 6; include `contact: groupContact(group)` in the `load` return object.
   - In `+page.svelte`: import `ContactFooter` from `../../../../../lib/components/ContactFooter.svelte`, define `{#snippet pageHead(title: string)}` identically to `join/[slug]/+page.svelte`, remove the standalone `<p class="quiet">{data.group}</p>`, and replace both `<h1>` tags (`done !== null` and the sign-up form branch) with `{@render pageHead(...)}`.
   - Add `.page-head { display: flex; flex-direction: column; gap: var(--space-3); }` in `<style>`.

6. **Tests (`tests/routes/round2Pages.test.ts`, plus verify `tests/routes/join.test.ts` and `tests/routes/ownLink.test.ts`)**
   - Update `C5: the footer and the call card` in `tests/routes/round2Pages.test.ts` for the new layout and component behavior (exact assertions listed under Validator Checks below).

7. **Docs (`docs/architecture.md`, `docs/changing-things.md`, `docs/decisions.md`, `docs/README.md`)**
   - `docs/architecture.md` (line 133): update the `ContactFooter.svelte` table row to describe the footer on every volunteer page (`src/routes/(public)/+layout.svelte` with width synced via `--public-max`), the page-head contact card (`place="head"`) on the Volunteer Scheduling Page calendar and sheet runs views plus the sign-up entry pages, and plain-text phone (fixing the stale "email, text and call links" wording).
   - `docs/changing-things.md` (line 99): note that `groupContact` also feeds the page-head contact card on the scheduling page and sign-up entry pages (`src/routes/(public)/join/[slug]/+page.server.ts`, `src/routes/(public)/join/[slug]/new/+page.server.ts`).
   - `docs/decisions.md`: mark the existing 2026-12-15 row on line 1688 as superseded in place (do not delete it), and add a new row recording the Option 2 page-head contact card and public frame width alignment decision.
   - `docs/README.md`: keep the spec and plan rows up to date (both marked Approved / active).

## Coder Constraints (Mandatory Guardrails)

1. **Svelte 5 `:has()` scoping:** In `src/routes/(public)/+layout.svelte`, ALWAYS write `.public-frame:has(:global(main.own))` and `.public-frame:has(:global(main.own.roomy))`. Never omit `:global(...)` inside `:has()` for child-page elements, and verify zero Svelte `css_unused_selector` warnings during `npm run build` and `npm run check`.
2. **No global `.head` collision:** Never apply class `head` to `<aside>` in `ContactFooter.svelte`; use `contact-head` and set `flex-wrap: nowrap; justify-content: flex-start;` explicitly.
3. **`tests/components/restyle.test.ts` invariants:**
   - Never add hex colors anywhere under `src/` outside `src/lib/styles/tokens.css` (not even in comments).
   - Never write fixed `px` or `rem` measurements in `font-size`, `padding`, `margin`, or `gap` inside `.svelte` `<style>` blocks, and **never write `px` or `rem` after the words `padding`, `margin`, or `gap` inside CSS comments** in `<style>` blocks (the lint regex scans raw style text including comments).
   - Never reference `.bar`, `.card`, `.paper`, `.plate`, `.well`, `.window`, `.pill`, or `.stack` in any `.svelte` `<style>` block (keep `.narrow-public` bare).
   - Never put an em dash (`—`) anywhere outside `<style>` in `.svelte` files (including `<script>` and HTML comments).
   - Never use banned legacy classes (`ghost`, `dark`, `amberline`, `grid`, `button`, `wide`, `link`, `small`, `primary`, `secondary`).
4. **Contact text, links, and fallback safety:**
   - Keep `mailto:${contact.email}` unencoded.
   - Never add `tel:` or `sms:` links to `ContactFooter.svelte`.
   - Never emit an empty `<span class="reach">` when `contact.email` and `contact.phone` are both empty.
   - Preserve exact single-space flattened text across all 5 fallback branches.
   - Keep `ContactFooter` text left-aligned inside `.contact-head` at every breakpoint; do not add `:global(.contact...)` overrides in page files.
   - Do not modify `CallDennis.svelte`, `TurnedOff.svelte`, or the short sub-pages (`/cant`, `/more`, `/report`, `/sheets`, `/suggest`).
5. **Repo privacy, docs, and git rules:**
   - Never put real volunteer data in any file, test, fixture, or commit message (use made-up fixtures such as `Sam Example`, `sam@example.com`, `202-555-0142` in new tests).
   - Never include any model identifier or `Co-Authored-By` trailer in any file, doc, or commit message.
   - In top-level `docs/*.md`, never backtick slash-separated non-repo tokens (for example, write `head` or `foot` separately, never slash-joined inside backticks) so `scripts/docs_check.py` reports 0 findings.
   - Install dependencies with `npm install` first if `node_modules` is absent in the worktree. Do not push to a remote.

## Validation Checks & Instructions

Execute every check below after implementation and report exact raw exit codes and key output lines.

### 1. Automated test, typecheck, build, and docs commands
Run all four and confirm exit code `0` with zero Svelte `css_unused_selector` warnings:
- `npm test`
- `npm run check`
- `npm run build`
- `python3 scripts/docs_check.py --require docs/architecture.md --require docs/changing-things.md --require docs/decisions.md --require PROJECT_CHARTER.md`

### 2. Required unit and route tests (`tests/routes/round2Pages.test.ts` and existing suites)
Prove every case below with real assertions (no skipped tests):
- **Layout frame & single footer:** `PublicLayout` renders `.public-frame` and ONLY the bottom `<footer>` (1 occurrence of `mailto:`, zero `<aside` elements in layout output before `<div class="public"`).
- **`ContactFooter` component (`place="foot"` default and `place="head"`):**
  - `place="foot"` renders `<footer class="contact"` with no `contact-head` class and no `aria-label="Contact"`.
  - `place="head"` renders `<aside class="contact contact-head" aria-label="Contact">`.
  - Exact flattened single-space text and link checks across **all 5 fallback branches** (in both `foot` and `head` modes, and confirming no `tel:` or `sms:` links):
    1. `ask` + `email` + `phone` -> `Questions? Ask ... Email ... Text or call ...`
    2. `ask` + `email` only (no phone)
    3. `ask` + `phone` only (no email)
    4. `ask` only (no email, no phone) -> also assert no `<span class="reach">` is emitted
    5. No `ask`: `email` + `phone`, `email` only, `phone` only, and neither (`Questions? Ask your organizer.`)
- **Positive page-head placement & Settings contact isolation (made-up Settings contact `Sam Example`, `sam@example.com`, `202-555-0142`):**
  - `/v/[token]` volunteer calendar view (with and without `?first=1` `welcome`): renders `<aside class="contact contact-head" aria-label="Contact">` inside `.page-head` with only the made-up contact (`sam@example.com`, `202-555-0142`, no `Dennis`, no `Volunteer Coordinator`, no `202-905-1153`, no `JainForDC` inside the `<aside>`).
  - `/v/[token]?cal=runs` runner Sheet runs view: renders `<aside class="contact contact-head" aria-label="Contact">` inside `.page-head` with only the made-up contact.
  - `/join/[slug]` across all 4 screen states (`find`, `pending`, `shared`, `notfound`): renders `<aside class="contact contact-head" aria-label="Contact">` inside `.page-head` with only the made-up contact (scope any `JainForDC` check to the `<aside>` block because `pending` has separate email-deliverability copy).
  - `/join/[slug]/new` across form view, filtered POST return, validation error return, and `done !== null` view: renders `<aside class="contact contact-head" aria-label="Contact">` inside `.page-head` with only the made-up contact.
- **Negative page-head placement assertions (no `<aside` with `aria-label="Contact"`):**
  - `/v/[token]` booking steps (`sheets`, `check`, `done`), runner `runs.finish`, and `data.off` (`TurnedOff`).
  - Short sub-pages: `/v/[token]/cant`, `/v/[token]/more`, `/v/[token]/report`, `/v/[token]/sheets`, `/v/[token]/suggest`.
- **Existing suite parity:** Confirm `tests/routes/join.test.ts`, `tests/routes/ownLink.test.ts`, and `tests/components/restyle.test.ts` all pass unchanged (or with clean non-breaking updates if needed).

### 3. Logical & compiled CSS verification
- Inspect the compiled CSS output from `npm run build` (or Vitest SSR `head` CSS) to confirm the `:has(main.own)` and `:has(main.own.roomy)` rules survive Svelte 5 compilation intact and are not stripped.
- Confirm `git diff` has zero hex colors outside `tokens.css`, zero em dashes in UI markup/strings, zero model identifiers, zero real volunteer data, and zero `Co-Authored-By` trailers.
- *(Note: Live browser visual verification across `1200px`, `900px`, `768px`, and `390px` viewports on `VHQ_DEV=seeded` runs in the coordinator session during Phase 5.)*

### 4. Required Validation Report format
Post to `@coordinator` on the Swarm board with:
1. Commits created (short hash + commit message) and exact files modified.
2. Commands run with exact exit codes and key summary output lines (test counts, check errors/warnings, build warnings, `docs_check.py` findings).
3. Check-by-check Pass/Fail table covering every item in sections 1–3 above.
4. Any edge cases, warnings, or follow-ups noticed.
