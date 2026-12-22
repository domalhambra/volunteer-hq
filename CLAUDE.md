# CLAUDE.md

Volunteer HQ is a web app that schedules volunteers, for an organizer who finds a spreadsheet overwhelming. It replaces one campaign's Volunteer HQ workbook. SvelteKit on Netlify, Postgres on Neon. It is a Plateworks Tools product. The charter is `PROJECT_CHARTER.md`.

This file routes. It does not restate. The index of every document is `docs/README.md`.

## Read this before changing that

| Changing | Read first |
|---|---|
| Anything about what the app is, its done state, or its guardrails | `PROJECT_CHARTER.md` |
| Behavior, screens, rules, messages, the workbook reader | `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` |
| The current stage of work | `docs/superpowers/plans/2026-12-03-mirror-screens-to-move-over.md` (stages 3 to 9); stages 1 and 2 are `docs/superpowers/plans/2026-12-03-foundation-and-workbook-reader.md` |
| How an organizer uses the app | `docs/handbook.md` |
| The shape, the module map, delivery, environment variables | `docs/architecture.md` |
| Any task: which file, which test, which check | `docs/changing-things.md` |
| A screen that has a mockup: its layout, clicks, comments or review | `docs/mockup-parity.md` |
| A choice that looks odd, or recording a new one | `docs/decisions.md` |
| The workbook's live Apps Script: reading it, or putting a change live | `docs/changing-things.md`, **Change the workbook's live script** |
| Running workers from this session, or answering one | `docs/runbooks/pi-workers.md` |
| Any doc | `docs/README.md` |

## Rules that will bite you

- Real volunteer data never enters this repo: no rows in code, specs, tests, fixtures, logs or commit messages. Fixtures use made-up rows under the real tab names and column headers.
- This repo is public. Before a push, check the new text for real campaign counts, the client's name and private file paths.
- The app writes only to the one workbook it is connected to, and only for a synced group: rows found by their hidden ID, never a cell that holds a formula. Reading uses the read-only scope (`https://www.googleapis.com/auth/spreadsheets.readonly`); writing (`src/lib/server/sync/`) asks for edit access.
- Never log a cell value. Logs carry tab names, row numbers, counts and error kinds only.
- Every group table carries `org_id`. The two system tables, `org` and `operator_session`, do not: the operator is in no group. Every query on a group table goes through the scoped helper.
- Secrets live in Netlify environment settings and the macOS login Keychain, never in a file. The repo holds `.env.example` with names only.
- Pages render on the server and forms work without JavaScript.
- Interface: information first, body text 18px or larger, controls 36px or taller, Atkinson Hyperlegible, one primary action per screen, no gendered pronouns, no em dashes.
- Palette: `src/lib/styles/tokens.css` is the single source, canon values only, and no hex outside it. Main tokens: surface `#F4F8F3`, metal (the `--metal` gradient in `materials.css`, `#FFFFFF` to `#EAEEE9`), azurite fill `#4973B3`, link `#38619F`, limonite wash `#EAE0D3` with ink `#835800`, azurite wash `#DBE3EE`.
- The app sends no email and no text.
- No model identifier in any commit, pull request or file.
- A change to what volunteers see covers both volunteer pages, the Volunteer Scheduling Page and the sign-up page, unless Dom says otherwise.
- A mockup is the authority for layout and clicks, the spec for rules and words. When they disagree, stop and ask Dom. Never resolve a mockup comment thread before a parity check (`docs/mockup-parity.md`).
- Work on a `claude/*` branch. Never commit to `main`.
- Dom has no login to Dennis's campaign Google account. Any step that must run as that account waits for a call with Dennis.
- Quote only paths that exist. The docs check fails on a dead path.
- When a rule or a column changes on a workbook tab, check every writer and reader of that tab against it (app sync, both scripts, formulas, filters, Home, Needs Attention), and add a guard test or a Needs Attention check that fails if it breaks. Say an action on the live sheet is safe only after checking the sheet itself. Write only the wording Dom approved, and read the whole cell back for repeats before saving.
- Three places, three names, no others: Live (the campaign workbook and volunteer.ankitdc.org), Sandbox (the audit copy of the workbook and the audit Netlify site with its own Neon branch), and Local (a preview on Dom's Mac with made-up rows). Never call a place "audit" or "test". Every reported change starts with where it lands: Live app (a pull request merged to `main`), Live sheet (a script push or cell edit, snapshot first), Sandbox app, Sandbox sheet, or Code only. Merging to `main` does not update the Sandbox app.
- When the app drops something Dennis and Lea don't want, its code, tests, fixtures, types and doc mentions go too. Ask Dom before keeping any of it for a changeover; anything he keeps gets a dated TODO naming the step that removes it.

## Working here

- Before building something the client asked for, read the transcript of the latest client meeting in Notion, and list anything in it that differs from the plan.
- Before building, say who does each step: new app code (a screen, a module, a migration with its tests) goes to a worker on Gemini 4 Hydrogen per `docs/runbooks/pi-workers.md`, and to pi only when Dom asks; live workbook, Chrome, secrets and connector work, and the runbooks that drive them, stay in this session.
- Before a runbook is called done, a fresh reviewer traces each step against the code it runs.
- Before calling a plan done, check it item by item against the plan and this file's done rules (docs, the pitfalls doc, a live test), and list what is left.
- `npm test` runs Vitest once, including the docs check.
- `npm run check` and `npm run build` must also pass before a commit.
- Before reporting a change to a screen as built, look at it in the local preview with made-up data, on desktop and phone.
- The docs check is `scripts/docs_check.py`, vendored unchanged from Plateworks OS. Do not edit it here.
- A new document needs a row in `docs/README.md`.

## Session logging

Log each session to `plateworks-session-log`. Its convention file is self-contained. A cloud session that cloned only this repo clones that one too.

Before writing the entry, scan the session for anything Dennis or Lea could trip on in the workbook (an action that sets off a script, a quiet failure, an email that can't be taken back) and add it, with how to tell and how to undo, to the Google Doc [Volunteer HQ workbook: pitfalls and undo (working list)](https://docs.google.com/document/d/1EUwiVsmZ39EuKekHShcnHzJLLGecK3HtbO3oPJyhmYs/edit). Say in the entry what was added, or that nothing was.
