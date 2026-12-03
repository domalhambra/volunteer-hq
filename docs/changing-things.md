# Changing things

Each section names the file to edit, the test that judges it, and the check that proves it. Read the spec first when one governs.

## Change the home page

- Edit `src/routes/+page.svelte`.
- The test is `tests/smoke.test.ts`. Run `npx vitest run tests/smoke.test.ts`.
- Keep one primary action on the screen, body text at 18px or larger, and no em dashes.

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
