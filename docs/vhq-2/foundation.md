# VHQ 2.0: the foundation standard

Status: Draft, for Dom.

## 1. How to read this

This page sets how VHQ 2.0 is built, so that no choice is improvised during the build.
Each rule says what to do and why. A rule changes only through a dated entry in the new repository's `docs/decisions.md`.
`docs/primitives/development-system.md` says how work moves: Changes, the preview branch, releases. This page says what every Change must meet. Section 11 lists where this page changes that one.
Change 1 sets all of this up, before any feature is built.
A senior-engineer reviewer checked this page against current practice on 2026-12-15, and its findings are folded in.

## 2. The stack

| Part | Choice | Why |
|---|---|---|
| App | SvelteKit 2 with Svelte 5, TypeScript | The current app proved it for this kind of work. A new stack adds learning and no benefit. |
| Database | Postgres on Neon, through Neon's serverless driver with `Pool` over WebSockets | Postgres can keep the schedule's promises itself (section 3). Its HTTP mode cannot run a transaction where one step depends on the last, which booking needs. ([Neon driver](https://neon.com/docs/serverless/serverless-driver)) |
| Migrations | One migration tool, chosen in Change 1. GitHub Actions runs migrations on merge, never a person by hand. | Every database is then in the state its branch says. |
| Host | Netlify | Already in use, with its settings for secrets. |
| Email | Chosen in the Change that first sends. Until then nothing sends. | The first path needs only an allow-list on Local and the Sandbox. |
| Versions | Node pinned in the repository. GitHub Actions pinned by commit hash. Dependabot proposes updates weekly. | The lock file does not cover Node or Actions. |

Add a dependency only when writing it ourselves would take longer than a day, and say why in the pull request.

## 3. The database keeps the promises

The rules that must never break live in the database, not only in app code. App code can be bypassed by a second server, a retry or a bug. The database cannot.

1. **No overlap.** Times are stored as `tstzrange` in UTC. An exclusion constraint, with the `btree_gist` extension, stops one person holding two live Commitments that overlap. Cancelled ones are left out. ([Exclusion constraints](https://dev.to/franckpachot/postgresql-exclude-constraints-for-better-concurrency-than-serializable-pob))
2. **No overfilling.** Booking locks the Opening's row, counts, then inserts, in one transaction. A second booking waits its turn.
3. **Each message goes once.** The message log has a unique key on the Commitment, the message kind and what it said. A retried function or a form posted twice cannot send it again.
4. **Links hold.** Every reference is a foreign key. Every count is checked to be zero or more. Every name is checked to be not blank.
5. **Every campaign is walled off.** Every table carries the campaign, and Postgres row-level security lets a request see only its own campaign's rows.
6. **Undo knows what to undo.** Every save carries an action number, and every record a version number. Undo reverses one action, and refuses if the version has moved on.
7. **Migrations add first and remove later.** A release never removes or renames what the release before it still reads, so going back is always safe.
8. **The app reads the error code,** not the message, to tell a volunteer the spot has gone.

## 4. Types and lint

1. TypeScript `strict`, with `noUncheckedIndexedAccess`.
2. typescript-eslint `strictTypeChecked`, with `switch-exhaustiveness-check` on. ([typescript-eslint configs](https://typescript-eslint.io/users/configs))
3. No `any`. No `as` cast outside the one file that checks input. No `@ts-ignore`. `@ts-expect-error` only with a written reason, which the lint rule enforces. ([ban-ts-comment](https://typescript-eslint.io/rules/ban-ts-comment/))
4. Every kind of thing with variants is a discriminated union: one type per variant, with a field naming the variant. A new variant is then a type error everywhere that does not handle it.
5. `svelte-check` runs with zero warnings.
6. The rules that work things out (status, the organizer's list, due messages, totals) are pure functions, with no database or clock inside. They take the records and the time and return the answer.

## 5. Input and forms

1. Every form works without JavaScript, through SvelteKit form actions. `use:enhance` only adds pending states. ([SvelteKit form actions](https://svelte.dev/docs/kit/form-actions))
2. All input is checked on the server, with one validation library, chosen in Change 1.
3. A button cannot be pressed twice while its action runs. The database promises in section 3 still hold if it is.

## 6. Tests

1. **One test per case.** Each case in `docs/vhq-2/day-one.md` becomes a test whose name starts with its number, such as "Case 13".
2. **Pure rules** are tested with Vitest, with no database.
3. **Database promises** are tested against a real Postgres, including two connections racing for the last spot. On GitHub, Postgres runs as a service beside the tests.
4. **Random use.** A property-based test runs random actions and checks the promises after each: no overfilling, no overlap, totals equal their records, every list line can be cleared. A short run on every pull request, a long run at each release.
5. **The first path** is tested end to end in a browser with Playwright, with an accessibility scan on every page.
6. **Speed.** Tests count database calls for each tap. Change 1 sets the limit.
7. **Prove the tests bite.** Before a Change merges, break one rule it protects on purpose and see its test fail.
8. Tests use the made-up campaign only.

## 7. Checks on every pull request

These run on GitHub, not on Dom's Mac. A pull request with a failing check does not merge. Together they stay under about 5 minutes.

1. Types, lint and `svelte-check`.
2. Unit tests, database tests, the short random run, and the browser test of the first path.
3. The docs check, vendored unchanged from Plateworks OS.
4. The label check, on branch names and pull request titles.
5. A secret scan with gitleaks. ([gitleaks-action](https://github.com/gitleaks/gitleaks-action))

A release pull request adds the long random run and a walk of the changed pages on the Sandbox.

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
4. If it changes a page, a person has walked that page on the Sandbox.
5. Its pull request says where it lands: Local, Sandbox or Live.

## 11. Where this changes the development system

1. **No preview per pull request.** One writer works on each Change, and the Sandbox already shows the next release. Pages are walked there after merge. This answers the first open question in `docs/primitives/development-system.md` section 9.
2. **How branches merge.** A Change is squashed into preview. A release reaches main as a merge commit, so the two branches never drift apart.
3. **A fix for Live.** It branches from main, merges to main as its own release, then merges back into preview.
4. **The label check** reads branch names and pull request titles only, not documents.

## 12. The order of Changes

1. **Change 1: the foundation.** The repository, the checks, the database with the promises in section 3, the made-up campaign, and an empty app on the Sandbox. No feature.
2. **Changes 2 onward: the first path,** one step of it per Change, in the brief's order.
3. **Then the second campaign,** fitted by settings and words only.

## 13. For Dom to decide

1. **Protecting main and preview.** GitHub can stop direct pushes and require the checks, but on a private repository that needs a paid plan. Recommended: GitHub Pro, about 4 dollars a month (check the price on GitHub). Benefit: the rules in section 7 are enforced, not only promised. Cost: the fee. Risk of leaving it: work reaches main and Live without a check, as 131 pull requests did in 12 days in the current app. A public repository gets this free but shows the code to anyone.
2. **The Sandbox as its own Netlify site.** Netlify does not run scheduled functions on branch deploys, so reminders would never send from a preview-branch Sandbox. ([Scheduled functions](https://docs.netlify.com/build/functions/scheduled-functions/)) Recommended: a second Netlify site that deploys from preview. Benefit: the Sandbox behaves like Live, reminders included. Cost: each deploy uses Netlify credits. ([Credits](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/)) Risk of leaving it: the reminder step can only be checked on Live.
3. **Where the new repository lives on the Mac.** Recommended: `50-59 Properties, continued/52 VHQ 2.0`, the next free number, with its JDex row.
