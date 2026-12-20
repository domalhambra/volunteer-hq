# VHQ 2.0: the foundation standard

Status: Approved (Dom, 2026-12-20).

## 1. How to read this

This page sets how VHQ 2.0 is built, so that no choice is improvised during the build.
Each rule says what to do and why. A rule changes only through a dated entry in the new repository's `docs/decisions.md`.
`docs/primitives/development-system.md` says how work moves: Changes, the preview branch, releases. This page says what every Change must meet. Section 11 lists where this page changes that one.
Change 1 sets all of this up, before any feature is built.
The host moved from Netlify and Neon to Google Cloud on 2026-12-16 (Dom). The comparison is in the Plateworks session log for that date. Postgres, the database rules and GitHub did not change.
A senior-engineer reviewer checked this page against current practice on 2026-12-15, and its findings are folded in.

## 2. The stack

| Part | Choice | Why |
|---|---|---|
| App | SvelteKit 2 with Svelte 5, TypeScript | The current app proved it for this kind of work. A new stack adds learning and no benefit. |
| Database | Cloud SQL for PostgreSQL, reached with `node-postgres` through the Cloud SQL Node.js Connector, signing in with the service's Google identity and no password | Postgres can keep the schedule's promises itself (section 3), and Cloud SQL supports the `btree_gist` extension they need. ([Cloud SQL extensions](https://docs.cloud.google.com/sql/docs/postgres/extensions), [Node.js connector](https://codelabs.developers.google.com/codelabs/cloud-sql-nodejs-connector)) |
| Migrations | One migration tool, chosen in Change 1. A Cloud Run job runs them on each deploy, before the new version takes traffic. Never a person by hand. | Every database is then in the state its branch says. |
| Host | Cloud Run, with SvelteKit's Node adapter, in `us-east4` (Virginia, nearest the campaign) | One container that runs the same on Local and on Google Cloud. ([SvelteKit on Cloud Run](https://docs.cloud.google.com/run/docs/quickstarts/frameworks/deploy-sveltekit-service)) |
| Timed work | Cloud Scheduler starts a Cloud Run job every few minutes, which sends what is due. The job has no web address. | Reminders run the same on the Sandbox as on Live. The public app needs no secret endpoint. Section 3.3 stops a repeat run sending twice. ([Scheduler](https://docs.cloud.google.com/run/docs/triggering/using-scheduler)) |
| Deploys | GitHub Actions signs in to Google Cloud with Workload Identity Federation, with no stored key. The provider accepts only this repository, by an attribute condition. | No service account key exists to leak, as one did on 2026-12-07. ([Workload Identity Federation](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines)) |
| Infrastructure | Every Google Cloud setting is written as code in the repository, chosen in Change 1. Nobody sets anything by hand in the console. | Settings that matter, such as the database edition in section 2a, are then pinned and reviewed like code. |
| Places | Sandbox and Live are two separate Google Cloud projects, each with its own database, secrets and sender | They then cannot share a database, a key or a sender address by mistake. Plateworks Stats has its own third project (Dom, 2026-12-16). |
| Email | Chosen in the Change that first sends. Until then nothing sends. | The first path needs only an allow-list on Local and the Sandbox. |
| Versions | Node pinned in the repository. GitHub Actions pinned by commit hash. Dependabot proposes updates weekly. | The lock file does not cover Node or Actions. |

### 2a. Google Cloud settings that must be pinned

1. **Database edition and size.** Cloud SQL defaults new PostgreSQL 16 and later instances to Enterprise Plus, which costs many times more. Pin the Enterprise edition and the smallest shared-core size in code. ([Editions](https://docs.cloud.google.com/sql/docs/postgres/editions-intro))
2. **Connections.** The smallest size allows 25 connections. Cap Cloud Run at 3 copies and each copy's pool at 5. ([Flags](https://docs.cloud.google.com/sql/docs/postgres/flags))
3. **Live's database** has deletion protection and point-in-time recovery from Change 1.
4. **Old container images** are removed by a cleanup policy in Artifact Registry.
5. **A budget alert** on each project. An alert warns but does not stop spending.

Add a dependency only when writing it ourselves would take longer than a day, and say why in the pull request.

## 3. The database keeps the promises

The rules that must never break live in the database, not only in app code. App code can be bypassed by a second server, a retry or a bug. The database cannot.

1. **No overlap.** Times are stored as `tstzrange` in UTC. An exclusion constraint, with the `btree_gist` extension, stops one person holding two live Commitments that overlap. Cancelled ones are left out. ([Exclusion constraints](https://dev.to/franckpachot/postgresql-exclude-constraints-for-better-concurrency-than-serializable-pob))
2. **No overfilling.** Booking locks the Opening's row, counts, then inserts, in one transaction. A second booking waits its turn.
3. **Each message goes once.** The message log has a unique key on the Commitment, the message kind and what it said. A retried function or a form posted twice cannot send it again.
4. **Links hold.** Every reference is a foreign key. Every count is checked to be zero or more. Every name is checked to be not blank.
5. **Every campaign is walled off.** Every table carries the campaign, and Postgres row-level security lets a request see only its own campaign's rows. The migration job's sign-in owns the tables, and the app's sign-in does not, because Postgres skips these rules for a table's owner. Every table also sets `FORCE ROW LEVEL SECURITY`.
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
3. Secrets live in Google Secret Manager, one set for each project, and in the macOS login Keychain for Local. The repository holds `.env.example`, with names only.
4. Logs go to Cloud Logging and hold counts, record numbers, setting names and error kinds. They never hold a name, a phone number, an email, a link or a message.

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

## 13. Decided (Dom, 2026-12-20)

In Dom's words: "Cloud SQL, GitHub Pro, separate projects, and folder 52 approved. Cloud SQL so long as we can confirm that my Google AI Ultra plan covers the costs."

1. **GitHub Pro,** so main and preview are protected and the checks are required. Dom buys it.
2. **Separate Google Cloud projects** for Sandbox and Live.
3. **The repository lives in** `50-59 Properties, continued/52 VHQ 2.0`, with its JDex row.
4. **Cloud SQL.** Dom's condition, that his Google AI Ultra plan covers the cost, was met on 2026-12-20 (section 13a).

### 13a. How the cost is covered

1. Dom's Google AI Ultra plan gives 100 dollars a month in Google Cloud credit through the Google Developer Program. ([Plans and pricing](https://developers.google.com/program/plans-and-pricing)) On 2026-12-20 the credit was linked to the billing account "My Billing Account", with a balance of 100 dollars. The estimate of 25 to 36 dollars a month fits inside it.
2. The credit covers Cloud SQL, Cloud Run, Cloud Scheduler and Firebase Hosting. Database backups are excluded, so backups and point-in-time recovery are billed to the card, for cents. ([Excluded products](https://cloud.google.com/skus/exclusions))
3. The credit applies to one billing account. Sandbox and Live both use "My Billing Account".
4. Each month's credit expires 12 months after it is granted. Use above the credit is charged to the billing account's card.
5. **A budget alert at 80 dollars a month** covers both projects, on top of the alert on each project.
6. The credit is linked, so Change 1 may create the projects and databases.

### 13b. The web address

In Dom's words (2026-12-20): "Use a Plateworks address". This settles the open choice of address that section 14 used to hold.

1. **One address for every campaign:** `vhq.plateworks.org`. Each campaign is named in the path. The paths are in `docs/vhq-2/brief.md` section 3a.
2. **Staff sign in once on that address,** so one passkey works for every campaign they belong to.
3. **Firebase Hosting serves the address,** in front of Cloud Run. Change 1 confirms it works.
4. **DNS for plateworks.org is in Cloudflare.** Today `vhq.plateworks.org` sends visitors on to the current app. At cutover that redirect is replaced by the Firebase Hosting custom domain. The record is set to DNS only, so Firebase can issue its certificate.
5. **No volunteer's link breaks.** Volunteers of the current campaign hold links on `volunteer.ankitdc.org`, such as `/join/<slug>`. After cutover each one lands, by a permanent (301) redirect, on the matching VHQ 2.0 page. The redirect stays for as long as that campaign runs. The list of link shapes is taken at cutover from the links that were sent, as shapes and counts only, never from the old code.
