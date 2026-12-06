# Pre-flight conflict scan: sheets at sign-up, the report, the Pipeline (38 tasks)

Plan `docs/superpowers/plans/2026-12-05-sheets-at-sign-up-and-after-event-report.md` against spec `docs/superpowers/specs/2026-12-05-...-design.md` (authority) and the code on `58a0400`. Findings are F1 to F30 (section 3). R = needs a ruling; M = a mechanical fix with no choice in it.

## 1. Task pairs that share a file or an interface

| # | Producer → consumer | What is passed (names, types, columns) | Result |
|---|---|---|---|
| 1 | T1 → T2, T2a | `SheetHas`, `ReturnHow`, `ReportReturn`, `GiverKind`, `DropSpot` | match spec 11 |
| 2 | T1 → T4 | `org.sync_since` read by `lastAppValue` | match |
| 3 | T1 → T4a, T4b | `sheet_log_open(sheet_id,row)`, `sheet_stack.sheet_log_id`, `unlinked_at` | match |
| 4 | T1 → T9, T4c | `shift_report` has no column for `w2Skipped`, which T9 records and T4c reads | **F7** |
| 5 | T1 → T12d | `count_final`, `count_from`: in spec 11 (last paragraph), not listed in T1 Interfaces | match ("exactly as spec 11"); list them |
| 6 | T1 → T5, T9a | `sheet_run.runner` made nullable; `sheet_run.date` stays NOT NULL; T9a's open pickup run has no date source | **F15** |
| 7 | T1 → existing code | `runner: string \| null` reaches `runnerRequest({runner: string})` (petition/plan, r/[token]) | **F20** (check fails at T1) |
| 8 | T1 → T12h | `change.sheet_log_kept` | match |
| 9 | T1 → T4b, T5, T12* | `sheet_stack.closed_at` read as "open stack"; no task ever sets it | **F8** |
| 10 | T2 → T5, T6, T7 | `sheetLine`, `returnLine(how, where)`, `returnDefault` | match (spec names `returnLine(plan)`; plan form fine). "Friday after 5" has no field: **F18** |
| 11 | T2 → T9, T10 | `reportNext(r, holdsSheets, petitionOn)` has no state for the skippable place step | **F16** |
| 12 | T2 → T8 | `sheetsGaps` words and order | match |
| 13 | T2a → T7, T13 | `sheetsAssigned`, `inHand`, `returnPlanned`, `LATE` | match; `returnPlanned` keep-day input missing **F19** |
| 14 | T2a → T9 | `reportLocked`, `signaturesOf` | match |
| 15 | T3 → T4c, T12a | `DropSpot.taker` (email) → `spotKeeper`/`memberName` display name | match |
| 16 | T4 → T4b | `same`, `knownCell`, `lastAppValue`, `replaceUntried`, `queueWrite(about)` | match on names; `knownCell` semantics **F1**, replace semantics **F4** |
| 17 | T4 → T9 | `queueOwnRow` skip reasons `typed-by-hand`/`retrieved` → `w2Skipped` | match on names; storage **F7** |
| 18 | T4 outbox.ts ↔ book.ts | `rowIdOf` is private in `src/lib/server/app/book.ts`, which imports outbox | **F21** |
| 19 | T4a → T4b | `openSheetLogIds` → `sheet_log_open` | match |
| 20 | T4b → T4c | `queueSheetLog(..., {clear})`, `releaseLink`, `SheetLogHeader`, `FREEZES` | match |
| 21 | T4b outbox drain ↔ sheetLog.ts | drain calls `releaseLink`; sheetLog imports outbox | **F21** (cycle); release scope **F2** |
| 22 | T4c → T5 | `syncStack`: with no giver named it would still link and write | **F5** |
| 23 | T4c → T7, T13a | `workbookGivers: Map<bookingKey>`, `workbookCollectors: Map<personKey>` | match |
| 24 | T4c → T7a | `sheetLogDiffers` rows `{stackId, personKey, header, app, workbook}` | match |
| 25 | T4c → T9a | `StackFacts.reports` has no way back (how, where, who_key), so `syncStack` cannot write the report's collector "with no press" | **F6** |
| 26 | T4c store.ts | `checkStackLinks` releases a stack whose claim has not landed when the read ran | **F3** |
| 27 | T5 → T5a | `moveBookingKey(t, orgId, from, to)` | match |
| 28 | T5 → T6 | `saveSheetPlan`, `saveReturn`, `plansFor` | match |
| 29 | T5 → T6a | `saveSheetPlan` refuses `dropoff` with blank `deliverTo`; T6a must save a matched person's drop-off with `deliver_to` null (S18) | **F14** |
| 30 | T5 ↔ T5b (sheetPlan.ts) | `markAssigned`, `confirmOwn` | match; multi-plan Undo **F9** |
| 31 | T5b, T8 → `/petition/plan` | `planRun(runId)` and the href `run=<id>`; `run=` already means "the runner's words" in that page's load; the page is in no task's Files before T14 | **F13** |
| 32 | T5b → T7a | `markAssigned`, `confirmOwn` behind `answerer` | match |
| 33 | T7a → T8 | panel key links `/petition/giver`, made in T8 | link only; harmless; no test follows it |
| 34 | T9 ↔ T9a (report.ts) | the end of the report (`finished_at`, `after_done`, the one line) is set only by `saveReport`; `back`/`blank` (T9a) are usually the last step | **F17** |
| 35 | T9/T9a → T10 | actions `went count none place back blank places` | match; T10's Go-again preselect needs T6's sheets page (not in T10 Files) **F29** |
| 36 | T9 → T12f, T12g | `saveReport`, `saveWayBack`, `nameCollector` in report.ts | match |
| 37 | T12 → T12a (petition.ts) | `EFFECT` for "Signed sheets with runner", "Filled sheets turned in"; holders drop every row with `runner_key` | **F11**, **F12** |
| 38 | T12a → T12b | `primaryKey` needs `deliveryDue` from the "I got them" key that T12c builds | **F22** |
| 39 | T12a, T12e → T13a | `runnerStock`, `recommendedFor` | match |
| 40 | T12h history.ts ↔ sheetLog.ts | `undo` calls `syncStack`; `linkAgain`/`clearStackCells` call `insertTracked` | **F21** (cycle) |
| 41 | T12i → T4 | `turnOnSync` sets `sync_since` | match (T4 tests set it directly) |
| 42 | T13 → T13a, T15 | `stopOf`, `STOPS`, `stopsFor`, `Tone` | match; spec 10.1 names and nexts match word for word |
| 43 | T14 → T14a | `JobDialog`, `data-job`, `safeBack(from, default)` | match |
| 44 | T14 → TodayBoard | `todayBoard` returns `Tile[]` today; plan says it "returns `pipelineLate`" | **F24** |
| 45 | T6, T10, T12a/b/c/e | all modify `src/routes/(public)/v/[token]/+page.server.ts` and `.svelte` | sequential; fine |
| 46 | T8, T12f, T12g | all modify `src/routes/(app)/petition/sheets/*` | sequential; fine |
| 47 | T8, T12f | `NeedKind` gains `sheets`, then `reports`, `collect`, `coming`; order after `answers` | match spec 8.4 |
| 48 | T15a ↔ T16 | both edit `docs/decisions.md`, `docs/architecture.md`, `docs/changing-things.md` | sequential; fine |

## 2. Each task against itself

| Task | Agrees with itself? |
|---|---|
| 1 | No: the nullable `runner` breaks `npm run check` in files T1 does not list (F20). Also leaves out the columns F7 and F9 need. |
| 2 | No: `reportNext` cannot tell a skipped place step (F16); `returnLine` accepts `ReportReturn` but has words for 4 of its 6 values (F19); "Friday after 5" has no input (F18) |
| 2a | No: the test wants "Kept for Tuesday's shift" but `returnPlanned` has no input for the later day (F19) |
| 3 | No: "Drop spots saved." with Undo, but `org` has no `org_id` and is not `TRACKED`; `undo` refuses a line with no before or after (F10) |
| 4 | No: `knownCell` ("landed only") against the test "a write a drain has taken... the second lands as '36'" (F1) |
| 4a | Yes |
| 4b | Mostly. The replace rule "cells cover the same headers" is not defined for a claim (F4). Releasing on every held write goes past W5 (F2). |
| 4c | No: `StackFacts` cannot do what 9a asks of it (F6); no step closes a stack at Picked up on (F8); a race with a pending claim (F3) |
| 5 | Step 3 exports `flush` from `book.ts`, which is not in Files (F29). The dropoff refusal clashes with T6a (F14). It consumes `syncStack` but never says when it calls it (F5). |
| 5a | Yes |
| 5b | No: "Undo of naming the giver clears it" when `markAssigned` changes every plan of the stack but returns one `change` (F9). Its moved test needs the plan page (F13). |
| 6 | Yes |
| 6a | Its test (deliver_to null) clashes with T5's refusal (F14) |
| 7 | `reminderSheetsLine` is produced inline. The pickup time has the same gap as F18. |
| 7a | Yes (Link again is wired later by T12h, as stated) |
| 8 | No: the test "href includes run=<id>" points to a page branch that shows the runner's words, and the page is not in Files (F13) |
| 9 | No: "a step writes no line of its own" against Global Constraint 26 (F10); records `w2Skipped` with no column (F7); "with Undo" across report and booking (F9) |
| 9a | No: it never says it finishes the report (F17). `WayBack` is not defined (use `saveWayBack`'s `w` type). The open pickup run needs a date (F15). |
| 10 | Its test of the Has sheets preselect needs `v/[token]/sheets` (T6 file), which is not in Files (F29). Multi-step pages break the restyle one-primary test (F26). |
| 10a | Yes |
| 11 | Yes |
| 12 | No: with C3's exclusion and `EFFECT`, the runner path never takes sheets off the volunteer (F11, F12). No receipt closes the stack (F8). |
| 12a | No: "holders and `sheetsOutFrom` leave out rows with `runner_key`" drops every runner delivery from the volunteer (F11) |
| 12b | No: its test needs "I got them" from T12c (F22) |
| 12c | "Choosing a new giver sets `replaced`": `markAssigned` (sheetPlan.ts) is not in Files (F29). Spec 13's "Rowan cancelled. A drop-off is still waiting." is missing (F27). |
| 12d | Yes |
| 12e | Yes |
| 12f | Yes |
| 12g | `nameCollector` is per booking, but the Sheet log row is per stack: which plan's collector wins is not stated (F30) |
| 12h | Yes, apart from the import cycle (F21) |
| 12i | The export should reuse `stackCells`, not re-word W8 (F28) |
| 13 | `LATE` has no constant for stop 3's "handoff day passed a day ago" (F28) |
| 13a | Yes |
| 14 | No: the jobDialog tests (Escape, focus, a fail message inside) need a DOM. Tests here render with `svelte/server` only, and the plan says no new dependency (F23). It also changes `todayBoard`'s return type (F24). |
| 14a | Yes |
| 15 | `stopMove` has no file named (nit) |
| 15a | No conflict inside the task. Delivery risk: F25. |
| 16 | Yes |

## 3. Findings and proposed rulings

| F | Kind | Finding | Proposed ruling (spec as authority) | Cost if wrong |
|---|---|---|---|---|
| F1 | R | T4 `knownCell` counts landed writes only (spec W7 says so too). `writeRow` checks `expect` strictly. So a second write queued while the first is taken expects the pre-first value and is held `changed`, failing T4's own test (and spec W7's "drain paused" test). If `knownCell` counts pending writes but `lastAppValue` counts landed only, the second write is skipped as `typed-by-hand`. | Follow W7's heading ("the way the outbox already does"; `identityOf` counts queued writes). `knownCell` = the last read's value, then every write since that read that is not held or given up (landed or pending), oldest first. `lastAppValue` likewise counts pending writes, and leaves out held and given-up writes and writes before `sync_since`. Record the change in decisions. | Spurious holds on every quick second change, or the app's own count read as Dennis's |
| F2 | R | T4b releases the link on any Sheet log write held `changed`. Spec W5 releases only for "a claim that is held, given up or answered `no-row`". In synced, Dennis types Delivered on as instructed (G24), and the next queued write is held `changed`, so the link drops and a false "stack changed" item appears. | Release on `no-row` or `duplicate` for any write, and on any failure of the claiming write. A `changed` on a linked row is held only; the next read's `checkStackLinks` decides. | False "Link again" items in the normal synced flow |
| F3 | R | T4c `checkStackLinks` drops a link when no `sheet_request` carries the row's ID. A claim queued or landed after the read began reads as an ID-only row, so the link is released and the row is listed as open again. | Skip stacks whose row has a write not landed before the read began (the `reapplyPending` rule). `applyRead` leaves such IDs out of `sheet_log_open`. Test: claim, then a read that began earlier: the link stays. | A claim racing a read is lost, or two stacks take one row |
| F4 | R | T4b/T4 `replaceUntried` replaces "a pending write whose cells cover the same headers". For a claim (Circulator and Sheets) replaced by a later partial change, Circulator could be dropped while the expect stays Circulator `''`. | Replace merges: cells = old ∪ new (new wins); expect = old expect, plus new expect for headers the old write did not touch. | A claim that writes no Circulator |
| F5 | R | T4c `stackCells` is null only when every giver is `own`. `syncStack`, called by T5 on a re-answer, would link or claim and write for a stack with no giver. Spec W3 says a stack takes a row only "when a giver is named". | `stackCells` returns null until some plan of the stack has `assigned_at` with a giver other than `own` (the same rule as `stacksWaitingForRow`). T5 calls `syncStack` on every save; it is a no-op until assigned. | Rows written for unassigned answers (spec 5.4 says nothing reaches the workbook) |
| F6 | R | T9a: "synced: a drop spot with a keeper writes the collector cells with no press" (W3). T4c's `StackFacts.reports` carries no way back, so `syncStack` cannot do it. | `StackFacts.reports` gains `return_how`, `return_where` and the handover member's display name. `stackCells` takes the latest report's way back over the sign-up plan's when the report names a collector (keeper or member). | T9a's test cannot pass; W3's "without a press" is never written |
| F7 | R | T9 records `w2Skipped`, which T4c sums against. Neither spec 11 nor T1 has a column for it, and the one migration is in T1. | T1 adds `shift_report.w2_skipped` (boolean, not null, default false), additive. Record it in decisions as a plan addition. | A second migration, or Signatures reported double counting (W10) |
| F8 | R | `sheet_stack.closed_at` ("back or given up", spec 11) is set by no task. In moved, "not picked up" has no meaning, so every later booking joins one stack forever (W4). | Close the stack: moved, at a receipt (`receiveSigned`, `keeperReceived`, /after Handed to you) or a finished report with nothing to bring back (T12, T9a); synced, when a read shows that row's Picked up on (T4c, in `checkStackLinks`). | Stacks never end; Signatures reported sums across unrelated shifts |
| F9 | R | Undo is one line, one record (`undo` in `src/lib/server/app/history.ts`). Many plan saves touch several records but return one `change`: `saveSheetPlan` (N plans, a stack, a request, a run), `markAssigned` (every plan of a stack), `receiveSigned` and `keeperReceived` (several bookings), `saveReport` (report and booking). T5b's test "Undo of naming the giver clears it" fails for a two-booking stack. | T1 adds `change.batch` (uuid, nullable). Tracked writes in one save share it. `undo` reverses every line of the batch, newest first, under the same "still as left" check, all or nothing. Keep T1's single migration. | Undo half-reverts multi-shift answers |
| F10 | R | Global Constraint 26 ("every save is tracked, with Undo") conflicts with three things. (a) T9 and spec 11: one line per finished report, none per step. (b) T3: `org` cannot be tracked. (c) System updates (link, claim, release, `sheet_log_open`, `unlinked_at` from a read). | Spec wins. (a) Report steps update untracked inside `inGroup`. The finished line is an insert-style line on `shift_report`; its Undo removes the report and does not touch booking counts (the organizer corrects on /after or Enter report). (b) Settings logs a line through `logChange` with no Undo, as `turnOnSync` does. (c) Link and claim state is system state, untracked. Narrow GC 26 to "every organizer or volunteer save". | Implementers stall or bend `undo` |
| F11 | R | T12a: "holders and `sheetsOutFrom` leave out rows with `runner_key`". Spec C3 tags handoffs "to or from a runner", so Alex's delivery to Rowan carries `runner_key`, and Rowan never shows sheets in hand (stop 4 is unreachable after any runner delivery). | Runner stock = rows where `person_key = runner_key` (stock moves). A delivery to a volunteer counts on the volunteer's ledger (`person_key`) and comes off the runner's (`runner_key`). "Own shift, from stock" counts on both. Test: runner delivers 40 to Rowan → Rowan sheetsOut 40, Alex stock −40. | Every runner-delivered volunteer stuck at stop 3 |
| F12 | R | Runner path `EFFECT`s. (a) "Signed sheets with runner" is "not counted as turned in" but has no effect named. (b) Spec C2's "Filled sheets turned in" is not in `EFFECT` (the workbook word is "Turned in to campaign"), so the volunteer's sheets never come back and the keeper's receipt adds no signatures, while `receiveSigned`'s "Filled sheets dropped off" does. | "Signed sheets with runner": record only (no effect; carries `runner_key`, makes What you're carrying). "Filled sheets turned in": effect `back` on the volunteer's ledger (sheets back, signatures turned in at the keeper, C1). Test both receipts give equal totals. | Holders and the turned-in tally wrong after every runner pickup |
| F13 | R | `/petition/plan?run=<id>` already loads the "words for the runner" stage (`src/routes/(app)/petition/plan/+page.server.ts`). T8's test ("Plan the drop-off opens the plan form with the open run (href includes run=<id>)") and T5b's open-run fill collide with it. That page is in no task's Files until T12b and T14. | Use `?fill=<runId>` for an open run (prefill person, kind, date; post `runId` to `planRun`). Keep `run=` for the words. Add the plan page (`.server.ts` and `.svelte`) to T5b's Files; T8's test reads `fill=`. | Plan the drop-off opens a runner message with a null runner |
| F14 | R | T5 refuses `dropoff` with a blank `deliverTo`. T6a (S18) must save a matched person's drop-off with `deliver_to` null and "Your organizer will confirm where to bring them." | `saveSheetPlan` takes `addressLater?: true` (only the sign-up page passes it, for a matched person); it skips the refusal; the tag reads red "No address"; S2 still gates planning. | The sign-up loses a matched person's sheets answer, or the sign-up fails |
| F15 | R | `sheet_run.date` is NOT NULL. T9a's open pickup run (C4) has only free-text `when`. | Date = the report's day (today in the group's zone) and `return_when` kept as the run's where/notes; the organizer sets the real date when naming the runner. Do not drop NOT NULL (spec 11 drops only `runner`). | Insert fails at the first pickup report |
| F16 | R | `reportNext` input cannot tell that the optional place step (R3) was answered or skipped (all its fields may stay null), so a resumed report asks it again; with the petition off it never reaches `thanks`. | No new column: pass `after?: Step` (the step just posted) to `reportNext`; "Skip this" is a POST of `place` with nothing. On resume, treat place as done once `return_how` or `finished_at` is set, or the count step is done and the petition is off. | Volunteers see R3 twice |
| F17 | M | T9a `saveWayBack`/`saveBlank` usually end the report but do not set `finished_at`, `after_done` or the one line (T9 does that only in `saveReport`). | One internal `finishIfDone(t, …)` called by all three after each step. | Reports never finish; R2 never fires |
| F18 | R (spec) | "Will pick up 30 sheets, office front desk, Friday after 5" (spec 5.4, 5.6; T2, T7) has no source: `sheet_plan` has no pickup time, and S2 asks none. | Words come from `giver_day` (the day the spot sets them aside) once assigned ("…, office front desk, Friday"); drop "after 5". Note in decisions. | A test that cannot be written from the schema |
| F19 | M | `returnLine` has no words for `keep`, `none`, `unsure`; `returnPlanned` cannot name the kept-for day. | Add words ("After: keeps them for Tuesday's shift", null for `none`, "After: not sure yet") and an input `keptForDay: string \| null`. | Blank lines on the collect list |
| F20 | M | T1 makes `runner` nullable; existing callers pass it as `string` (`runnerRequest` in petition/plan and the `r/[token]` route), so `npm run check` fails at T1 (GC 29). | T1 adds the minimal guards (`runner ?? 'No runner yet'` in words; skip the message stage for a null runner) and lists those files. | T1 cannot commit green |
| F21 | M | Import cycles: outbox ↔ book (`rowIdOf`), outbox drain ↔ sheetLog (`releaseLink`), history `undo` ↔ sheetLog. | Move `rowIdOf` to `src/lib/server/sync/shiftCells.ts` (exported, book imports it). Put `releaseLink` in outbox.ts. Run the synced Undo step from a wrapper in sheetLog.ts (`undoWithSheetLog`) that /changes calls; history.ts stays free of sync. | Fragile load order; undefined at call time |
| F22 | M | T12b's G21 test needs "I got them" (T12c). | Swap: run T12c before T12b (12c touches no 12b output). | T12b red or a placeholder key |
| F23 | R | T14 jobDialog tests (Escape, focus kept inside, a `fail()` shown inside) need a DOM. Tests render with `svelte/server` only, and the plan says no new dependency. As written they become source-text checks (tests that assert little). | Export the click rule as a pure `isJobLink(a)` (TS) and test it. SSR-test the markup (`<dialog>`, title, Close key, form `use:enhance` target). Rely on native `showModal()` for Escape and focus. Check in the T16 preview at 390 px. Do not add jsdom. | Weak tests, or a dependency the plan forbids |
| F24 | M | `todayBoard` returns `Tile[]` (used in schedule's server and `tests/app/today.test.ts`). | Keep it; add `pipelineLate(db, group, now)` and load it beside the tiles. | Ripple edits to Today and its tests |
| F25 | R | T15a: "elsewhere: run when DATABASE_URL is set" means any local `npm run build` with the production URL in the shell (Dom's Mac, the runbook's Keychain export) applies a branch's migrations to production, the hazard the preview rule exists to stop. It also uses the pooled URL where the runbook uses `vhq-database-url-direct`. | Off Netlify, run only with `MIGRATE=1` (else skip with one line). On Netlify production, use `DATABASE_URL_DIRECT` when set, else `DATABASE_URL`. Add both to decisions and the runbook. | An unmerged schema applied to production from a laptop |
| F26 | M | `tests/components/restyle.test.ts` allows at most one `variant="primary"` per page outside `ONE_PER_STATE`. One `+page.svelte` per step-set (sheets, report) has several. | Add `v/[token]/sheets` and `v/[token]/report` pages to `ONE_PER_STATE` in T6 and T10. | Red suite at T6 |
| F27 | M | Spec 13 (cancel after answering, moved): "Rowan cancelled. A drop-off is still waiting." has no task (T12c covers only runs). | Add to T12c as the `run-flagged` words when the request has no run, with a test. | An edge case left uncovered |
| F28 | M | Duplication and constants: `same` (outbox) duplicates `holds` (sheets.ts). The export (T12i) should reuse `stackCells`. `gotBlank` and a delivery `finishRun` repeat one handoff. `LATE` lacks stop 3's one-day delivery rule. | Export one `same` and use it in both; T12i calls `stackCells`; one `logDelivered` helper; add `LATE.deliveredLateDays = 1`. | Reviewer churn; numbers drift |
| F29 | M | Files lists are incomplete. T5: `book.ts` (`flush`). T10: `v/[token]/sheets/+page.server.ts` (preselect). T12c: `sheetPlan.ts` (`replaced`). New job pages have no guard named. | Add them. Guards: `/petition/giver`, `/petition/collector`, `/people/<key>/sheets` and `/people/<key>/report` use `answerer`; `/petition/count` uses `changer`. | Missed edits, or wrong mode exposure |
| F30 | R | T12g `nameCollector` sets `collector` per booking; a stack's one Sheet log row has one Who picks up. | Set it on every plan of the stack (as `markAssigned` does). `stackCells` uses the newest. | Two collectors fight over one cell |

Nits, no ruling needed: the plan says SvelteKit 2, but `package.json` has `@sveltejs/kit ^3.2.0`. Spec G15's `?from=pipeline&stop=<n>` is malformed; the plan's `from=/pipeline?stop=<n>` is the one `safeBack` accepts. A `/r/` token whose run has no `runner_key` keeps `linkProblem` ("Ask your organizer for your link").

## 4. Ordering and green builds

- Consumes a later task's output: T12b ← T12c (F22). T7a links to the T8 page (a link only, fine). Everything else is produced earlier: T5 ← T4c, T7 ← T4c, T9 ← T4/T4c/T2a, T13a ← T12a/T12e, T14a ← T14.
- Not green on its own: T1 (F20). T6 and T10 (F26) unless they extend `ONE_PER_STATE`. T5b and T8 (F13) without the plan page. T9a (F6 and F15) without the rulings. With the rulings applied, every task can close green.
- Single-migration rule: F7 and F9 add columns, so both must go into T1 before T1 commits.
