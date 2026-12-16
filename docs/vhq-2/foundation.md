# VHQ 2.0: the foundation standard

Status: Draft, for Dom.

## 1. How to read this

This page sets how VHQ 2.0 is built, so that no choice is improvised during the build.
Each rule says what to do and why. A rule changes only through a dated entry in the new repository's `docs/decisions.md`.
`docs/primitives/development-system.md` says how work moves: Changes, the preview branch, releases. This page says what every Change must meet.
Change 1 sets all of this up, before any feature is built.

## 2. The stack

| Part | Choice | Why |
|---|---|---|
| App | SvelteKit 2 with Svelte 5, TypeScript | The current app proved it for this kind of work. A new stack adds learning and no benefit. |
| Database | Postgres on Neon | Postgres can enforce the schedule's promises itself (section 3). Neon gives each pull request its own copy of the data. |
| Host | Netlify | Already in use, with its settings for secrets. |
| Email | Chosen in the Change that first sends. Until then nothing sends. | The slice needs only an allow-list on Local and the Sandbox. |

Pin every version in the lock file. Add a dependency only when writing it ourselves would take longer than a day, and record why in the pull request.

## 3. The database keeps the promises

The rules that must never break live in the database, not only in app code. App code can be bypassed by a second server, a script or a bug. The database cannot.

1. **No overlap.** An exclusion constraint stops one person holding two live Commitments whose times overlap. It ignores cancelled ones. ([Postgres exclusion constraints](https://dev.to/franckpachot/postgresql-exclude-constraints-for-better-concurrency-than-serializable-pob))
2. **No overfilling.** Booking locks the Opening's row, counts, then inserts, all in one transaction. A second booking waits its turn.
3. **Links hold.** Every reference is a foreign key. Every count has a check that it is zero or more. Every name has a check that it is not blank.
4. **Every campaign is walled off.** Every table carries the campaign, and every query goes through one helper that adds it.
5. **Migrations only add, then remove later.** A release never removes or renames what the release before it still reads, so going back is always safe.
6. **The app reads the error code,** not the message, to tell a volunteer the spot has gone.

## 4. Types and lint

1. TypeScript `strict`, with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
2. typescript-eslint `strictTypeChecked` and `stylisticTypeChecked`, with `switch-exhaustiveness-check` on. ([typescript-eslint shared configs](https://typescript-eslint.io/users/configs))
3. No `any`, no `as` casts, and no `@ts-ignore` without a comment saying why.
4. Every kind of thing with variants is a discriminated union: one type per variant, with a field naming the variant. A new variant is then a type error everywhere that does not handle it.
5. `svelte-check` runs with zero warnings.
6. The rules that work things out (status, the organizer's list, due messages, totals) are pure functions with no database or clock inside. They take the records and the time, and return the answer. That makes them simple to test.

## 5. Input and forms

1. Every form works without JavaScript, through SvelteKit form actions. `use:enhance` only adds pending states. ([SvelteKit form actions](https://svelte.dev/docs/kit/form-actions))
2. All input is checked on the server, with one validation library, chosen in Change 1.
3. A button cannot be pressed twice while its action runs.

## 6. Tests

1. **One test per case.** Each case in `docs/vhq-2/day-one.md` becomes a test whose name starts with its number, such as "Case 13".
2. **Pure rules** are tested with Vitest, with no database.
3. **Database promises** are tested against a real Postgres, including two connections racing for the last spot.
4. **Random use.** A property-based test runs thousands of random actions and checks the promises after each: no overfilling, no overlap, totals equal their records, every list line can be cleared.
5. **The one path** is tested end to end in a browser with Playwright, with an accessibility scan on every page.
6. **Prove the tests bite.** Before a Change merges, break one rule it protects on purpose and see the test fail.
7. Tests use the made-up campaign only.

## 7. Checks on every pull request

These run on GitHub, not on Dom's Mac. A pull request with a failing check does not merge.

1. Types, lint and `svelte-check`.
2. Unit tests, database tests, and the browser test of the path.
3. The docs check, vendored unchanged from Plateworks OS.
4. The label check from `docs/primitives/development-system.md` section 3.
5. A secret scan.
6. A preview: each pull request gets its own Neon branch and a Netlify preview, made and removed by GitHub Actions. ([Neon preview deploys with Netlify](https://neon.com/guides/preview-deploys-netlify))

## 8. Data, secrets and logs

1. Real volunteer data never enters the repository, Local, the Sandbox, tests or logs.
2. One script builds the made-up campaign. Tests, demos and the Sandbox all use it.
3. Secrets live in Netlify's settings and the macOS login Keychain. The repository holds `.env.example`, with names only.
4. Logs hold counts, record numbers, setting names and error kinds. They never hold a name, a phone number, an email, a link or a message.

## 9. Documents

The repository meets the Medium level of Plateworks' documentation standard from Change 1: `README.md`, a `CLAUDE.md` that routes, `AGENTS.md`, `docs/README.md`, `docs/decisions.md`, `docs/architecture.md` and `docs/changing-things.md`.
`docs/vhq-2/brief.md`, `docs/vhq-2/day-one.md` and this page move into it in Change 1. A feature is not done until its documents are.

## 10. What done means for a Change

1. Its cases pass, and a deliberately broken rule makes them fail.
2. Every check in section 7 passes.
3. Its documents are updated in the same pull request.
4. If it changes a page, a person has walked that page on its preview.
5. Its pull request says where it lands: Local, Sandbox or Live.

## 11. The order of Changes

1. **Change 1: the foundation.** The repository, the checks, the database with the promises in section 3, the made-up campaign, and an empty app on the Sandbox. No feature.
2. **Changes 2 onward: the slice,** one step of the path per Change, in the brief's order.
3. **Then the second campaign,** fitted by settings and words only.

## 12. For Dom to decide

1. **Protecting main and preview.** GitHub can stop direct pushes and force the checks to pass, but on a private repository that needs a paid plan. Recommended: GitHub Pro, about 4 dollars a month (check the price on GitHub). Benefit: the rules in section 7 are enforced, not only promised. Cost: the fee. Risk of leaving it: work can reach main and Live without a check, as 131 pull requests did in 12 days in the current app. A public repository gets this free, but shows the code to anyone.
2. **Where the new repository lives on the Mac.** Recommended: `50-59 Properties, continued/52 VHQ 2.0`, the next free number, with its JDex row.
