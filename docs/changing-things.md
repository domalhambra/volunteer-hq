# Changing things

Each section names the file to edit, the test that judges it, and the check that proves it. Read the spec first when one governs.

## Change the home page

- Edit `src/routes/+page.svelte`.
- The test is `tests/smoke.test.ts`. Run `npx vitest run tests/smoke.test.ts`.
- Keep one primary action on the screen, body text at 18px or larger, and no em dashes.

## Change the database

- Edit the tables in `src/lib/server/db/schema.ts`. A table that holds a group's data needs an `org_id` column, or `forOrg` refuses it.
- Run `npm run db:generate`. It writes a new migration into `drizzle/`. Read the SQL, and never edit a migration that has shipped.
- Run `npm run db:migrate` with `DATABASE_URL` set to apply it to Neon.
- Every query goes through `forOrg(db, orgId)`. Do not import a table into a route or a loader.
- The test is `tests/db/scoping.test.ts`. It builds a fresh in-memory database from `drizzle/`, so a broken migration fails there.

## Change how a read is stored

- Edit `src/lib/server/mirror/store.ts`. A new mirrored table needs a table in `src/lib/server/db/schema.ts` with `org_id`, `source_key`, `source_row` and a unique index on `(org_id, source_key)`, plus one entry in `mirrorBatches`.
- The test is `tests/mirror/store.test.ts`. Run `npx vitest run tests/mirror/store.test.ts`.
- Never log a cell value, and never pass on the driver's error: its message holds the query's parameters.

## Add an organizer or a viewer

- Sign in as an operator (an address on `OPERATOR_EMAILS`) and open `/admin`.
- Use "Create a group" for a new group, then "Add someone" with the group, the person's Google address and the role. The address is stored trimmed and lowercased.
- To make someone an operator, add the address to `OPERATOR_EMAILS` in Netlify environment settings and the macOS login Keychain.
- The tests are `tests/auth/session.test.ts` and `tests/auth/access.test.ts`.

## Add or change an environment variable

- Add the name, with no value, to `.env.example`.
- Set the value in Netlify environment settings and in the macOS login Keychain. Never put it in a file.
- Add the name to the Delivery section of `docs/architecture.md`.

## Change a document

- Edit the file. If it is new, add a row to `docs/README.md`.
- Quote only paths that exist. Describe a future file in words.
- Run `python3 scripts/docs_check.py --require docs/architecture.md --require docs/changing-things.md --require docs/decisions.md --require PROJECT_CHARTER.md`. It must exit 0.

## Record a decision

- Add a row under today's date in `docs/decisions.md`, with the decision, why, and the source.
- Mark a reversed decision superseded. Do not delete it.
- If the decision binds more than this repo, also record it in `plateworks-session-log`.

## Verify before a commit

- Run `npm test && npm run check && npm run build`. All three must pass with clean output.
- Read the spec section that governs the change: `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md`.

## Deploy

Not set up yet. The Netlify site, the Neon database and the Google Cloud client are not made. A later task adds this section.
