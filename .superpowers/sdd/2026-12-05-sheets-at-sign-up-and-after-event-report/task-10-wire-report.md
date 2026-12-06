# Task 10 follow-up: wire the report back and blank actions

## Built
- `src/routes/(public)/v/[token]/report/+page.server.ts`: removed `saveWayBackStub` and `saveBlankStub`. `back` and `blank` now go through `saveWay`, which reads the form (`readWayBack` maps `way` = pickup | dropoff:<spot> | member:<id> | given | keep:<booking> | unsure, plus pickup_where, pickup_when, dropoff_when_<i> by the spot's index, given_name, to a `WayBack`), calls `saveWayBack` or `saveBlank` (`blank` = keep | give-back | none, with a way back when `way` is posted), shows a refusal's `why` as a 400, and redirects to the `next` from the answer.
- The rendered back and blank forms already posted every field the savers need, so `+page.svelte` is unchanged.
- Tests in `tests/routes/personLinks.test.ts`: back pickup and drop spot (saved fields, redirect to thanks), back refusals ("We need an address to come to.", "Choose how the sheets get back."), blank keep with a later booking, blank give-back with a way back, blank refusals. The old "Not ready yet." assertions were removed.

## Results
- `npx vitest run tests/routes/personLinks.test.ts -t "report|back|blank"`: 22 passed, 47 skipped.
- `npm run check`: 0 errors. `npm run build`: done. Full `npm test` not run, as instructed.
- Uncommitted in the working tree.

## Concerns
- `blank=keep` stores the person's earliest later booking (the saver chooses it), not one the form names.
- `blank=give-back` with no `way` posted saves nothing and goes to the back step (saver behavior); the blank form posts no way, so that is the normal path.
