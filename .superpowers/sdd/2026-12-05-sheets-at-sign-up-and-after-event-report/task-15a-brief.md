### Task 15a: The build applies the migrations

The cloud session cannot reach Neon, and Dom's Mac is not attached, so production migrations run in Netlify's build. The migration of Task 1 must be live before the code that reads its tables, and this makes that automatic.

**Files:**
- Create: scripts/migrate.mjs, tests/scripts/migrate.test.ts
- Modify: `package.json` (`"build": "node scripts/migrate.mjs && vite build"`), `.env.example` (the name `DATABASE_URL_DIRECT`, PF25), `docs/decisions.md`, `docs/changing-things.md`, `docs/architecture.md`, `docs/runbooks/first-deploy.md` (Part 4 says the build now runs them; the Mac command, now with `MIGRATE=1`, stays as a fallback; Netlify's production context gets `DATABASE_URL_DIRECT`)

**Interfaces:**
- Produces: scripts/migrate.mjs, plain Node (no TypeScript, no drizzle-kit, which is a dev dependency): `Pool` from `@neondatabase/serverless`, `drizzle` from `drizzle-orm/neon-serverless`, `migrate` from `drizzle-orm/neon-serverless/migrator`, folder `drizzle`. Exports `urlOf(env): string | undefined`, `DATABASE_URL_DIRECT` when set, else `DATABASE_URL` (PF25: Neon advises the direct connection for a schema change, as the runbook's `vhq-database-url-direct` does), and `decide(env): 'run' | 'skip' | 'fail'`:
  - on Netlify (`NETLIFY === 'true'`) with `CONTEXT === 'production'`: `run` when `urlOf(env)` is set, else `fail`;
  - on Netlify in any other context: `skip`, even with a URL set (a deploy preview of an unmerged branch must not change the production schema);
  - elsewhere: `run` only when `MIGRATE === '1'` and `urlOf(env)` is set (PF25), else `skip`. A plain `npm run build` on a laptop whose shell holds the production URL (the runbook's Keychain export) never applies a branch's migrations.
- Produces: run: connects with `urlOf(env)`, counts rows in `drizzle.__drizzle_migrations` before and after and logs one line, "migrations: 1 applied, 18 already there"; on error logs "migrations: failed (<code or name>)" with `poolErrorKind` semantics and exits 1. Skip logs "migrations: skipped (<reason>)" and exits 0; off Netlify without `MIGRATE=1` the reason is "set MIGRATE=1 to run them here". Fail logs "migrations: DATABASE_URL is not set for a production deploy" and exits 1. Never logs the URL or any part of it.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/scripts/migrate.test.ts: spawnSync('node', ['scripts/migrate.mjs'], { env: { PATH: process.env.PATH, ...given } })
test('with no DATABASE_URL off Netlify it skips with one line', …); // MIGRATE '1' → status 0, stdout "migrations: skipped (DATABASE_URL is not set)"
test('off Netlify a DATABASE_URL alone never runs them', …); // no MIGRATE → status 0, "migrations: skipped (set MIGRATE=1 to run them here)"; the URL never printed (PF25)
test('a production deploy with no DATABASE_URL fails the build', …); // NETLIFY 'true', CONTEXT 'production' → status 1
test('a deploy preview skips even with a DATABASE_URL, and never prints it', …);
// DATABASE_URL 'postgres://made-up:made-up-secret@made-up.example.invalid/made-up' → status 0; output lacks 'made-up-secret' and 'made-up.example.invalid'
test('decide covers every branch, and urlOf prefers DATABASE_URL_DIRECT', …); // import { decide, urlOf } from '../../scripts/migrate.mjs' (PF25)
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/scripts/migrate.test.ts` → FAIL.
- [ ] **Step 3: Implement.** The script runs `main()` only when it is the entry file, so the test can import `decide`.
- [ ] **Step 4: Docs.** A new row in `docs/decisions.md`, in a dated section "2026-12-05, the build runs the migrations": "The production build runs the migrations (scripts/migrate.mjs) before `vite build`, with drizzle-orm's Neon migrator and `DATABASE_URL_DIRECT` when set, else the app's `DATABASE_URL`; a production build with neither fails; other Netlify contexts skip; off Netlify the script runs only with `MIGRATE=1`. Supersedes running `npm run db:migrate` from Dom's Mac (`docs/runbooks/first-deploy.md`, Part 4)." Why: a cloud session cannot reach Neon and the Mac is not always attached, and a deploy whose tables are missing must never go live; `MIGRATE=1` keeps a laptop build with the production URL in its shell from applying a branch's migrations, and the direct URL is the one Neon advises for a schema change (PF25). Cost if wrong: with no `DATABASE_URL_DIRECT` set, the pooled connection may refuse a statement a later migration sends; the build fails and the deploy does not go live, and the fix is to set `DATABASE_URL_DIRECT` in Netlify's production context. The runbook: Part 3 adds `DATABASE_URL_DIRECT` (from `vhq-database-url-direct`) to Netlify's production context only, in place of "Do not add `vhq-database-url-direct`"; Part 4's Mac command gains `MIGRATE=1`. `.env.example` gains the name `DATABASE_URL_DIRECT`, with no value. `docs/changing-things.md` "Change the database": the build applies new migrations; migrations stay additive; `npm run db:migrate` is the fallback. `docs/architecture.md` Delivery: the build runs the migrations first; the environment variables gain `DATABASE_URL_DIRECT` (production build only) and `MIGRATE` (off Netlify); the module map gains scripts/migrate.mjs.
- [ ] **Step 5: Verify.** `npm test && npm run check && npm run build` → PASS (the build prints "migrations: skipped (set MIGRATE=1 to run them here)").
- [ ] **Step 6: Commit.** `git add -A && git commit -m "Build: apply the migrations before the build, never in a preview"`

