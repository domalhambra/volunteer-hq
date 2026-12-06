# Task 10 report: the volunteer's report screens

## Built
- `src/routes/(public)/v/[token]/report/+page.server.ts` and `+page.svelte`: steps went, count, place, back, blank, thanks, plus locked (R6). Actions went, count, none, place, places call `saveReport` with `by = volunteer:<person key>` and redirect to the `next` it returns (PF16). Every screen carries the label "Your signature collection report". Mirror and another person's booking are 404.
- Thanks screen: summary, "What happens next" (`wayBackWords`), Go again (up to 3 open spots: the same place first when go_back is yes or maybe, then `spotsFor`'s fit rule), "Take this spot" rows posting to the own link's `take` (hidden `has=have` when the way back is `keep`), or "Your next shift" with "See your shifts" when a shift is ahead; "Know a good place to petition?" posts `places`.
- Own link: first panel "How did it go at <place> on <day>?" with the primary "Tell us how it went" while `reportDue` is not empty (mode not mirror). `OpenSpots` got a `primary` prop (default true); the own link passes false while a report is due so its key is outlined (`action` variant).
- `take` reads `has=have` and carries it on the redirect to the sheets question; the sheets page already returned `has` from its query, so it now also shows "You told us you still have your sheets." and outlines the Has sheets row on the `has` step. (No change was needed in sheets/+page.server.ts.)
- `src/lib/server/app/report.ts`: one word, `lockedWords` is now exported (needed to show the read-only report). Task 9a edits the same file, so expect a trivial merge.
- restyle test: report page added to `ONE_PER_STATE`.

## Stubs awaiting Task 9a
The `back` and `blank` form actions call `saveWayBackStub` / `saveBlankStub` in the report route's `+page.server.ts`, which return `{ ok: false, why: 'Not ready yet.' }` (the page shows it as the error). Wire them to `saveWayBack` and `saveBlank` once 9a lands. The back form posts `way` as `pickup`, `dropoff:<spot>`, `member:<member id>`, `given` (with `given_name`), `keep:<later booking key>` or `unsure`, plus `pickup_where`, `pickup_when`, `dropoff_when_<i>`. The blank screen posts `blank` as `keep`, `give-back` or `none`. The thanks "kept" test seeds `return_how: 'keep'` directly because the saver is not there yet.

## Not done
The spec's "count left after the shift" is not preselected on the sheets count (the report holds no such number).

## Tests
- RED: `npx vitest run tests/routes/personLinks.test.ts -t "report|How did it go|Go again"` failed before the route existed (module not found).
- GREEN: 14 new tests in `tests/routes/personLinks.test.ts` (inside the sheets screens describe) cover every line of the brief; `tests/components/restyle.test.ts` passes. `npm run check`: 0 errors. `npm run build`: done. Full `npm test` not run, per the controller's ruling.
