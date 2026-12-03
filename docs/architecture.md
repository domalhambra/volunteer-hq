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
| `src/lib/server/db/schema.ts` | The tables: `org`, `member`, `session`, `operator_session`, `person`. Later tasks add the rest. | `tests/db/scoping.test.ts` |
| `src/lib/server/db/client.ts` | `getDb()`: the Neon connection, made on first use from `DATABASE_URL`. The `Db` type is shared with tests. | `tests/db/scoping.test.ts` |
| `src/lib/server/db/scope.ts` | `forOrg(db, orgId)`: the scoped query helper. | `tests/db/scoping.test.ts` |
| `tests/helpers/db.ts` | `testDb()` (a fresh in-memory Postgres with the migrations applied) and `makeOrg()`. | `tests/db/scoping.test.ts` |
| `src/lib/server/auth/session.ts` | Create, read and delete member and operator sessions. Only the SHA-256 of a token is stored. | `tests/auth/session.test.ts` |
| `src/lib/server/auth/google.ts` | The Google client, `isOperator`, `memberForGoogle` and `requireMember`. | `tests/auth/access.test.ts` |
| `src/hooks.server.ts` | Reads the two cookies and sets `locals.member`, `locals.org` and `locals.operator`. | `tests/auth/access.test.ts` |
| `src/routes/sign-in/`, `src/routes/sign-out/` | Start and finish Google sign-in, and end both sessions. | `tests/auth/access.test.ts` |
| `src/routes/admin/` | The operator form: create a group, add someone. | `tests/auth/access.test.ts` |
| `src/routes/home/` | The signed-in landing page for a member. | `tests/auth/access.test.ts` |
| `drizzle/` | The generated migrations, in order. | `tests/db/scoping.test.ts` |
| `scripts/docs_check.py` | The documentation standard's mechanical checks. Vendored, unchanged. | `tests/docs.test.ts` |

| `src/lib/workbook/shape.ts` | The workbook's shape: the `TABS` constant (each tab's name, header row and headers), `NOT_READ`, and `locate`, which finds each header in a grid of cells. | `tests/workbook/shape.test.ts` |
| `tests/fixtures/workbook.ts` | `makeWorkbook()`: a made-up workbook with the real tab names and headers, plus helpers that edit a copy. | `tests/workbook/shape.test.ts` |
| `src/lib/workbook/cells.ts` | Cell parsers: `parseDate`, `parseTimeRange`, `parsePhone`, `parseYes`, `parseStatus`, `parseSpots`, plus `parseText` and `parseNumber`. | `tests/workbook/cells.test.ts` |
| `src/lib/workbook/tabs/common.ts` | `Problem`, `ProblemKind`, and `readTab`, which walks a tab's rows and skips blank ones. | `tests/workbook/tabs.test.ts` |
| `src/lib/workbook/tabs/*.ts` | One parser per tab (`parsePeople`, `parseShifts`, `parseLocations`, `parseEvents`, `parseAvailability`, `parsePriorities`, `parsePetitionSheets`, `parseHandoffs`) and `parseSignups`, shared by the three signup tabs. | `tests/workbook/tabs.test.ts` |

Later tasks add the cross-tab rules and the fetcher. Each adds its row here when it lands.

## Workbook shape

The tab names, header rows and header texts live in one place, the `TABS` constant in `src/lib/workbook/shape.ts`. Priorities is the one tab whose headers are in row 4. Six tabs are never read (`NOT_READ`).

`locate` finds each column by its header text, trimmed and without regard to case, anywhere in the header row. It never uses a position. A column the organizer adds or moves breaks nothing, and a missing tab or header comes back by name. The three signup tabs are located only for Full Name, Email and the phone header; every other column there is a question and its answer. The tests use `tests/fixtures/workbook.ts`, which holds made-up rows only.

## Parsers

Each tab parser takes a grid and that tab's located columns and returns `{ rows, problems, rowsIn }`. It reads one tab and knows nothing about the others. Every row keeps its 1-based `sourceRow` and the whole `original` row, extra columns included. A row of blank cells is skipped and not counted in `rowsIn`.

A problem holds the tab, the sheet row, a kind and the exact header text. It never holds a cell value. A Shifts row with a text date, an unreadable time or an unknown status is listed and not placed. A short phone or a text Date asked is listed and the row is still placed. Shifts keep the volunteer and place as trimmed text. Matching names between tabs, grouping shifts, double booking and over-filled spots are the next task's rules.

## Runtime behavior worth knowing

- Pages render on the server. Forms work without JavaScript.
- Every query goes through one scoped helper, so one group never reads another group's rows. The helper is `forOrg` in `src/lib/server/db/scope.ts`. It refuses a table with no `org_id` column, and its `update` and `delete` always carry the group filter. Only `src/lib/server/db/` and the admin route import a table directly. One more exception: `src/lib/server/auth/` queries `session`, `member`, `org` and `operator_session` without `forOrg`, because a session is found by its token hash before the group is known.

## Sign-in

- `/sign-in` sends the browser to Google with scopes `openid` and `email` only, plus state and a PKCE verifier held in short-lived HttpOnly cookies.
- `/sign-in/callback` checks the state, reads `email` and `email_verified` from the ID token, and ends there when the email is not verified.
- A verified address that is a member gets a session in the cookie `vhq_session` and goes to `/home`. An address in more than one group signs into the most recently added membership. There is no group switcher.
- A verified address on `OPERATOR_EMAILS` also gets an operator session in the cookie `vhq_operator`, kept in the table `operator_session`. The operator may have no member row, so an operator who is not a member goes to `/admin`. `/admin` checks `locals.operator` and answers 404 to anyone else.
- An address that is neither gets the page that says it has not been added, and no session.
- Both cookies are HttpOnly, Secure and SameSite=Lax, last 30 days, and hold a random token. The database holds only its SHA-256. Signing out (a POST to `/sign-out`) clears both cookies and deletes both rows.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ORIGIN` and `OPERATOR_EMAILS` are read at request time, never at import.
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
