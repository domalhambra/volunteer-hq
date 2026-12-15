# Signatures remap: Dennis's total plus collector counts

Status: approved by Dom, 2026-12-14. Lands on the Live sheet; the app is unchanged.

## Intent

Dennis is moving from his own "Petition Circulator Schedule and Tally" sheet to the Volunteer HQ workbook, likely on 2026-12-15. The workbook's signature numbers have to agree with the number he trusts, or he will keep second-guessing them and keep both sheets.

Nobody fills **Signatures verified** on the Sheet log. Verification happens outside the workbook (Ankit's brother's tool checks each line). So every workbook number built on verified counts reads zero or goes stale, and the **Sheets flagged** pink on Shifts never clears.

## Goals

- Home's headline = Dennis's total so far (his sheet, cell K101 of "Schedule + Collection", 2,345 on 2026-12-14) **plus** every Sheet log row's **Signatures counted** (P): the collector's own count, not what volunteers report.
- One visible line says how much of the headline comes from Dennis's sheet.
- Every place that reads Signatures verified reads Signatures counted instead.
- The Sheets flagged pink clears once the stack is counted.

## Non-goals

- Writing to Dennis's sheet. It is only read.
- Verified counts of any kind. The app's own total (`bestCount`: verified, else counted, else reported) stays as it is.
- A dividing date for the headline. Dom, 2026-12-14: Dennis will not enter a stack in both sheets; the dividing line is the day he stops using his. (Places and Highlights keep a date, for history only: change 5.)

## Anti-goals

- A headline that counts a signature twice. On 2026-12-14 the Sheet log has 4 rows and none has Signatures counted, so day one reads exactly K101.

## Approaches

| Approach | Trade-off | Picked |
|---|---|---|
| Read K101 live with IMPORTRANGE | Always current until he stops; needs one "Allow access" click by Dom in the Live sheet. | Yes |
| Dennis types his total into Home | No link, but goes stale the moment he forgets. | No |
| A nightly script copies K101 | Another moving part to fail quietly. | No |

For the counts: the collector's **Signatures counted** (Dom, 2026-12-14: "the unverified counts of the collectors"), not volunteers' **Signatures reported** and not **Signatures verified**.

## The changes (Live sheet)

1. **Home headline**: Dennis's total through IMPORTRANGE, plus the sum of Sheet log P. His total is the **largest number in his column K** (the formula uses MAX, since the total is the biggest number there) (row 101 on 2026-12-14, an unlabeled totals row), read wherever it sits, so a row he adds above it does not move the headline onto the wrong cell. If the link is not allowed yet or breaks, the headline shows the Sheet log sum and the line below says the link needs attention, instead of an error.
2. **Line under the headline**: "Includes 2,345 from Dennis's Petition Circulator Schedule and Tally." The number is live, from the same cell.
3. **Home typed rows 206 to 215** (Online, paid circulators, Ankit's estimate, and the hand-copied per-person rows): every number set to 0, As of set to 2026-12-14. They are all inside K101. Their Notes read "Add only signatures since Dec 15. Earlier ones are in Dennis's total." The Online row is where new online signatures go once he leaves his sheet.
4. **Home Shifts row (205)** and the signature table read Signatures counted.
5. **Verified through** (Home Settings, named range `VHQ_VerifiedThrough`) stays, renamed **Counted on Dennis's sheet through** and set to 2026-12-14. Shifts on or before that date keep counting their reported signatures on **Places** and **Highlights**, so the per-place history (1,297 signatures across 15 places on 2026-12-14) does not go blank. The headline leaves them out, because Dennis's total already holds them.
6. **Highlights** G9, G10 and A94 read the history before that date plus Signatures counted after it.
7. **Places** "Verified signatures" (O) is renamed "Counted signatures" and reads the history before that date plus Signatures counted after it.
8. **Shifts Sheets flagged pink** (conditional rule on Report note) clears when the stack's Sheet log row has Signatures counted. The Developer Decoded key line says so, and that counting a stack clears it whether or not the flag was dealt with (known and accepted, Dom, 2026-12-14).
9. **Sheet log Signatures verified (Q)** is hidden, not deleted: the app's workbook reader expects the header (`src/lib/workbook/shape.ts`).
10. A snapshot of every changed cell, rule and range goes to `~/Backups/volunteer-hq/` first. Each change is read back after.

## The link to Dennis's sheet

The headline keeps the live link for at least a week after Dennis switches (Dom, 2026-12-14), so it is not cut at the wrong time. After that, the link is replaced with the fixed number, one cell edit, so later edits to his sheet cannot move the headline. Revisit on or after 2026-12-22.

## Docs to match

`docs/handbook.md` lines on the Home headline (verified only, Verified through), the Sheets flagged pink, and the Sheet log columns; a `docs/decisions.md` entry.

## Left to the builder

The exact formulas and cell layout on Home, as long as the headline, the line under it and the typed rows read as above.
