# Audit fix backlog

This is the working list of fixes the failure-mode audit turns up. Claude builds from it. Each row is one root cause, which may close several cases in `audit-failure-modes.md`.

A row starts as **predicted**: a code reading in `audit-predictions/` says it will fail. It becomes **confirmed** only when its cases fail on Volunteer HQ (audit), and **proven** only when the fix is built on a `claude/*` branch with tests and its cases pass on the copy. Nothing here is fixed mid-audit: rows are logged now and built once the runs confirm them (decision of 2026-12-11, audits log first and fix after).

Name tabs, columns, rows, counts and error kinds only. Never a cell value, name, phone, street address or email address.

## Rows

| # | Root cause | Cases | Where the fix lands | Status | Benefit of fixing | Cost of fixing | Risk of leaving |
|---|---|---|---|---|---|---|---|
| 1 | One-column sorts and whole-row copies split IDs, names, Stack ID and Emails sent | P-3, P-7, S-3, S-7, PL-3, PL-7, SL-3, SL-7 | app reader and mirror; sheet protections | predicted | Rows keep their identity | Medium: reader checks plus protections | A booking or email follows the wrong person |
| 2 | Per-row formulas break when a row is skipped, inserted or pasted over | S-1, S-2, S-6, PL-2, PL-6, SL-1, SL-2, SL-6, FX-5 | Shifts reader; sheet formulas; outbox | predicted | Rows stay visible to the app | Medium: formula change on live plus reader fallback | Shifts silently vanish from the app |
| 3 | One renamed or deleted header stops every read, while renaming a sync-critical optional header passes silently | P-8, S-8, PL-8, SL-8 | header check; header protection | predicted | Clear message instead of a stalled app | Low to medium | The app stops updating with no visible cause |
| 4 | Dates typed as text drop rows or blank dates | S-9, PL-9, SL-9 | date validation on live; reader message | predicted | No silent row loss | Low | Shifts or places disappear |
| 5 | A missing Email templates mode row reads as Off and stamps "not sent, Off" | E-1, E-2 | `apps-script/emails/Core.js` | predicted | Missing config alerts instead of silently skipping | Low | Volunteers miss emails with no alert |
| 6 | Off-mode stamps happen before the send-as and from-address checks; blank booked-scheduled mode does not fall back | EM-3, EM-4, EM-11, EM-13, EM-14 | `apps-script/emails/Core.js` | predicted | Config errors surface | Low | Wrong or missing email stamps |
| 7 | Onboarding form answers are tracked by row number, and an edited answer keeps its timestamp | F-1 to F-5, F-9 | bound script SetupCopyRun | predicted | Sorting or editing responses no longer duplicates or skips | Medium | Duplicate or skipped People updates |
| 8 | Place-only answers repeat in Notes; a many-match answer is logged Copied and never retried | F-11, F-12, M-5 | bound script SetupCopyRun | predicted | Clean Notes; merged rows get their answer | Low | Notes clutter; lost answers |
| 9 | Leftover lost-link and menu drift | C-8, M-4, M-6, M-7, EM-9 | bound script Code and SetupCopyRun, runbook | predicted (runbook name fixed 2026-12-12) | Less confusion | Low | Dead code paths |
| 10 | An edit job runs without a lock beside the Welcome trigger; multi-cell edits skip jobs | C-1, C-2, C-5, C-6, C-7 | bound script Code | predicted | No double moves or missed reopenings | Medium | Double or missed confirmation moves |
| 11 | New or revoked volunteer links reach the sheet late | W-20, W-30, W-31, W-48 | app sync | predicted | Links work as soon as they are given | Low to medium | A volunteer gets a dead link |
| 12 | Spot writes lack preconditions and retry safety | W-1, W-3, W-4, W-39, W-40 | app booking and outbox | predicted | No double bookings after a timeout | Medium | Two people in one spot |
| 13 | Outbox retries deterministic failures and words stuck rows vaguely | W-25, W-34 to W-37, W-41, W-42 | app outbox and problems pages | predicted | Faster, clearer failure notices | Medium | Dropped bookings go unnoticed |
| 14 | Undo in synced mode does not write back to Shifts or People | W-10, W-23 | app history and Sheet log | predicted | Undo sticks | Medium | Undo silently reverts |
| 15 | Loss of sharing is detected late and does not recover on its own | W-45, W-46, W-48 | app watcher and connect page | predicted | Faster recovery | Low to medium | Reads stop for hours |
| 16 | A shared phone binds sign-up to the first match | W-31, W-33 | app volunteer matching | predicted | Right person per household | Low | Wrong person's schedule shown |
| 17 | Sign-in callback leaves its cookie when access is refused; synced booking flash says to send a message | W-15, W-49, W-50 | app sign-in and book page | predicted | Clean sign-in; accurate words | Low | Confusing screens |
| 18 | The address check passes any first geocoder result in DC, even an approximate one, so an address that does not exist passes when the geocoder falls back to the city | runbook Part 3 step 12 (no case number yet) | bound script EmailsCore, `emailsAddressVerdict` | confirmed 2026-12-12: People row 39 (`99999 Nowhere Pl NW`) was not flagged on the copy; fix built 2026-12-12 on `claude/address-check-street-level` (b93c0cf8): street-level result types only, older cached ok verdicts checked again; proof on the copy pending | Lea sees addresses that need fixing | Low: treat `partial_match` and city-level results as not found, with tests | Wrong or missing home addresses stay unflagged |
| 19 | Nothing gives a Sheet log row its ID: the app never stamps one (the Sheet log keeps workbook IDs) and live's Sheet log ID column holds no formula and no values | runbook Part 3 step 15 (no case number yet) | the workbook's Sheet log ID column, or the app's ID stamping in `src/lib/workbook/read.ts` | confirmed 2026-12-12: all 10 Sheet log rows on the copy read as `no-id`; live's column is blank on every row | Stacks keep one ID through edits and sorts, and Problems stops asking for an ID nobody can make | Low to medium: decide who owns the ID, then one formula or one stamping rule, with tests | The first stack on live shows a Problem nobody can fix, and stack links ride on row numbers that a sort breaks |

Cases the predictions mark harmless or already guarded have no row until a run shows otherwise. The A-cases are not applicable: live has no Availability tab (2026-12-12).
