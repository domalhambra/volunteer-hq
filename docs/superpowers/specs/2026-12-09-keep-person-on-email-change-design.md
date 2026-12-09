# Keep a volunteer's link and records when their email changes on People

Status: designed and built, 2026-12-09.

## Problem

`readWorkbook` (`src/lib/workbook/read.ts`) keys each People row by `personKey(row)` (`src/lib/workbook/keys.ts`): `email:<lowercased email>`, else `phone:<digits>`, else `name:<norm(name)>`. When an organizer edits a volunteer's email on People (or adds or removes one, changing the derived key), the next read sees a new `source_key`.

Before this change, `applyRead` (`src/lib/server/mirror/store.ts`) only upserted mirrored tables by `(org_id, source_key)` and deleted rows absent from the read. Changing someone's email therefore:

1. Deleted the `person` row under the old key and inserted a new `person` row under the new key, resetting `id` and `KEPT_ON_READ` columns (`reviewed_at`, `reviewed_by`, `first_seen_at`, `buddy_pending`, `buddy_pending_at`) plus `requested_buddy`.
2. Left the volunteer's scheduling link (`token` with `kind: 'person'`, `person_key = oldKey`) pointing at a deleted person, breaking the link the volunteer already held and causing `syncPersonLinks` (`src/lib/server/sync/personLinks.ts`) to mint a fresh token and overwrite People's **Web app link** column.
3. Orphaned the app's own records keyed by `person_key` (sheets plans, after-shift reports, stacks, asks, notes, contacts, reminders, labels, runs, history, and outbox traces) on the old key.

Bookings already survive a key change when a Shifts row gains an ID via `carryOverKeys` and `rekey` in `src/lib/server/mirror/store.ts`. People rows also carry a stable hidden row ID (`person.sheet_id`, People's `ID` column), which does not change when the email changes.

## Design

### Matching and guards

Inside the `applyRead` transaction in `src/lib/server/mirror/store.ts`, before `captureStuckBookings` and `mirrorBatches`, `rekeyPeople(t, orgId, result)` checks `result.people` against existing `schema.person` rows for the group:

1. **ID required:** Only rows where both the incoming `PersonRecord.sheetId` and an existing `person.sheet_id` are non-empty are matched. Rows without a `sheet_id` (a workbook with no `ID` column, or a row not stamped yet) keep today's behaviour.
2. **Unique ID on both sides:** If `sheet_id` appears more than once in `result.people` (already listed by `readWorkbook` as `same-id-twice`) or more than once in `schema.person`, do not move.
3. **Unchanged key:** If `existing.source_key === incoming.key`, nothing needs moving.
4. **Key clash (two rows merged):** If `incoming.key` already belongs to any existing `person` row in the group (`existingByKey.has(incoming.key)`), do not move and leave today's behaviour. `upsert` updates the existing `incoming.key` row and `notInArray` deletes any removed old row. No problem row is recorded because none of the existing `ProblemKind` values in `src/lib/workbook/tabs/common.ts` (all of which describe workbook tab, header, cell, or template errors) fits a key clash on read.

When a row passes these checks, `rekeyPerson(t, orgId, oldPerson.source_key, incoming.key)` moves the person and every dependent reference in the group using `forOrg(t, orgId)` so every query carries `org_id`.

Running `rekeyPeople` before `captureStuckBookings` and `mirrorBatches` ensures that:
- `upsert` on `person` matches `(org_id, incoming.key)` on the moved row, keeping its `id`, `KEPT_ON_READ` columns, and `requested_buddy`.
- `firstSeenKeys` sees `incoming.key` already in `person`, so `first_seen_at` is kept and no second Onboarding form email is offered (superseding the 2026-12-07 note in `docs/decisions.md` about rekeyed people getting a second Onboarding form offer).
- `releaseGoneBookings` on `booking` sees `sheet_plan.person_key` and `shift_report.person_key` already equal to `incoming.key`, so it does not mark them `gone:<uuid>`.
- `captureStuckBookings` and `markDroppedBookings` see consistent `newKey` values across `booking` and `sheet_write`.
- `afterSyncedRead` calls `syncPersonLinks`, which finds the moved `token` under `incoming.key`, sees the same `/v/<token>` URL already in the **Web app link** cell, and queues no write for that row.

### Every table with `person_key` (or derived person reference)

Audited across every table in `src/lib/server/db/schema.ts`:

| Table | Column(s) | Moves? | Why / how |
|---|---|---|---|
| `person` | `source_key` | Yes | Updated to `newKey` before `upsert` so the row keeps `id` and app-only columns (`KEPT_ON_READ`, `requested_buddy`). |
| `booking` | `person_key`, `source_key` | Yes | `person_key` updated to `newKey`. Any row keyed `booking:<oldKey>\|<shiftKey>` (Shifts row with no ID) is moved via `rekey` to `booking:<newKey>\|<shiftKey>` when that target key is not taken, preserving `id`, `KEPT_ON_READ`, and booking-keyed children; `row:<ID>` rows keep their key and already receive `person_key = newKey` on `upsert`. |
| `availability` | `person_key`, `source_key` | Yes | `person_key` updated to `newKey`, and `availability:<oldKey>:<weekOf>` updated to `availability:<newKey>:<weekOf>` when not taken so `upsert` updates in place. |
| `sheet_request` | `person_key` | Yes | `person_key` updated to `newKey` (`upsert` also writes `newKey` for rows in the read). |
| `handoff` | `person_key`, `runner_key` | Yes | Both `person_key` and `runner_key` updated to `newKey`. |
| `signup_answer` | `person_key` | Yes | Preserved across reads when signup tabs are absent; `person_key` updated to `newKey`. |
| `person_label` | `person_key` | Yes | Updated to `newKey`. |
| `note` | `person_key` | Yes | Updated to `newKey`. |
| `contact` | `person_key` | Yes | Updated to `newKey`. |
| `follow_up` | `person_key` | Yes | Updated to `newKey`. |
| `message_sent` | `person_key`, `about` | Yes | `person_key` updated to `newKey`. `about` strings `setup:<oldKey>` and `link:<oldKey>:<suffix>` updated to `<newKey>` when not already present (`booking:`-suffixed `about` strings move via `rekey` when a `booking:` key moves). |
| `snooze` | `item` | Yes | Items embedding the person key (`blank-mismatch:<oldKey>`, `sheets-unlogged:<oldKey>`, `buddy:<oldKey>:<name>`, `petition-held:<oldKey>:<since>`, with or without `aside:` prefix) updated to `<newKey>` when not already present (`booking:`-suffixed items move via `rekey`). |
| `token` | `person_key` | Yes | All kinds (`person`, `ask`, `runner`) updated from `oldKey` to `newKey`, keeping the existing `token` value intact so the volunteer's link stays live. |
| `change` | `record_key` | Yes | Rows with `table_name = 'person'` and `record_key = oldKey` updated to `newKey` (`table_name = 'booking'` rows move via `rekey`). |
| `sheet_run` | `person_key`, `runner_key` | Yes | Both `person_key` and `runner_key` updated to `newKey`. |
| `sheet_plan` | `person_key`, `answered_by` | Yes | `person_key` updated to `newKey`; `answered_by` updated from `volunteer:<oldKey>` to `volunteer:<newKey>`. |
| `shift_report` | `person_key`, `return_who_key`, `answered_by` | Yes | `person_key` and `return_who_key` updated to `newKey`; `answered_by` updated from `volunteer:<oldKey>` to `volunteer:<newKey>`. |
| `sheet_stack` | `person_key` | Yes | Updated to `newKey`. |
| `run_suggestion` | `person_key` | Yes | Updated to `newKey`. |
| `sheet_ask` | `person_key` | Yes | Updated to `newKey`. |
| `sheet_write` | `record_key`, `record` | Yes | `People` writes with `record_key = oldKey` move `record_key` (and `record.source_key` if set) to `newKey`. Writes with `record.person_key = oldKey` (such as `Shifts` writes) update `record.person_key` to `newKey` so `reapplyPending` and dropped-booking notices follow the person. |
| `import_row` | `target_key` | No | Replaced whole on every good read from `result.originals`, which already carries `newKey`. |

All remaining tables in `src/lib/server/db/schema.ts` (`org`, `member`, `session`, `operator_session`, `place`, `event`, `shift`, `priority`, `priority_star`, `count_change`, `count_source`, `email_template`, `home_setting`, `import_run`, `problem`, `shift_rule`, `label`, `week_recipient`, `goal`, `signature_batch`, `sheet_log_open`) hold no `person_key`. (`org.drop_spots[].taker` and `member.email` identify signed-in team members, not People keys.)
