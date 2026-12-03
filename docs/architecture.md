# Architecture

## Shape

```
organizer's workbook (Google Sheet, read only)
        |  service account, spreadsheets.readonly
        v
  fetcher  -->  grids  -->  reader (pure function)  -->  rows + problems
                                                           |
                                                           v
                                     Postgres on Neon (every table but org has org_id)
                                                           |
                                                           v
                              SvelteKit pages, rendered on the server
```

The reader is a pure function from cell grids to rows and problems. It is tested on made-up workbooks. The fetcher is thin: it gets the grids from Google and does nothing else.

## Module map

| File | Owns | Test |
|---|---|---|
| `src/routes/+page.svelte` | The home page: the name and the sign-in link. | `tests/smoke.test.ts` |
| `src/lib/server/db/schema.ts` | The tables: `org`, `member`, `session`, `person`. Later tasks add the rest. | `tests/db/scoping.test.ts` |
| `src/lib/server/db/client.ts` | `getDb()`: the Neon connection, made on first use from `DATABASE_URL`. The `Db` type is shared with tests. | `tests/db/scoping.test.ts` |
| `src/lib/server/db/scope.ts` | `forOrg(db, orgId)`: the scoped query helper. | `tests/db/scoping.test.ts` |
| `tests/helpers/db.ts` | `testDb()` (a fresh in-memory Postgres with the migrations applied) and `makeOrg()`. | `tests/db/scoping.test.ts` |
| `drizzle/` | The generated migrations, in order. | `tests/db/scoping.test.ts` |
| `scripts/docs_check.py` | The documentation standard's mechanical checks. Vendored, unchanged. | `tests/docs.test.ts` |

Later tasks add Google sign-in, the operator form, the reader and the fetcher. Each adds its row here when it lands.

## Runtime behavior worth knowing

- Pages render on the server. Forms work without JavaScript.
- Every query goes through one scoped helper, so one group never reads another group's rows. The helper is `forOrg` in `src/lib/server/db/scope.ts`. It refuses a table with no `org_id` column, and its `update` and `delete` always carry the group filter. Only `src/lib/server/db/` and the admin route import a table directly.
- Logs carry tab names, row numbers, counts and error kinds. They never carry a cell value.
- The app sends no email and no text.

## Delivery

- Host: Netlify, built with the Netlify adapter. Node 22, set in `netlify.toml` and `.nvmrc`.
- Build: `npm run build`.
- Database: Neon Postgres.
- Domain: a `plateworks.org` subdomain that Dom picks. Not made yet.
- Environment variables: the names are in `.env.example`. The values live in Netlify environment settings and the macOS login Keychain, never in a file.

## Verification harness

- `npm test` runs Vitest once. It includes the docs check and the smoke test.
- `npm run check` runs svelte-check.
- `npm run build` builds the site.

## Cross-repo dependencies

- `plateworks-session-log` takes the entry for each session.
- The documentation standard and the docs check come from Plateworks OS. They are quoted here as `00_Resources/documentation-standard.md`.
