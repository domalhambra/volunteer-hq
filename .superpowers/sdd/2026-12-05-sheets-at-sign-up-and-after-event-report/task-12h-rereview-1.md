### Finding Verdicts
- 1 Frozen/on-filled skip reported before the same-value check: ADDRESSED. sheetLog.ts queueSheetLog now runs `same(at(header), value)` and the Circulator `names` check before the FREEZES and on-filled checks, so a frozen or on-filled skip is reported only when the wanted value differs. Test "Undo of a finished report on a delivered stack is a plain Undo" (sheetLog.test.ts) asserts the plain words and no sheet_log_kept; report shows RED with the old order, GREEN after.
- 2 leaveStack claimed Dennis's words with nothing hand-typed: ADDRESSED. leaveStack now adds the sentence only when a skip has why 'typed-by-hand'. Test "Clear on a delivered stack keeps the frozen cells..." asserts the plain words.
- 3 Late wording when nothing moved: ADDRESSED. needs.ts branches on `c.giverDay === c.shiftDate` to "The sheets for X's <Day> shift are planned for <Day>."; the other branch is kept for a later delivery day. Test covers both.
- 4 linkagain action untested / person page key wrong target: ADDRESSED. people/[key]/+page.svelte:194 is `<form method="POST" action="?/linkagain">` with a submit Button (no href, default type submit). New route test drives personActions.linkagain (one stack with Undo flash, two stacks counted, 400 when nothing left, 403 in moved, redirect to the person). The /updates linkagain action was already tested (updates.test.ts:275-286).
- 5 linkAgain history after held more than it set: ADDRESSED. sheetLog.ts linkAgain logs before `{unlinked_at: <was>}`, after `{unlinked_at: null}`. Test asserts line.after and that Undo still succeeds after a later claim sets sheet_log_id.
- Extra fix (reportStacks in undoWithSheetLog): checked, sound. Read before the Undo through forOrg, UUID-guarded, resolves report -> booking -> plan -> stack, merged with stacksOf in a Set; every stack is still re-read by id and skipped if absent. No effect in moved/mirror (hook returns before using it; only a few extra reads). Covered by the finished-report Undo test.

### New Breakage in the Fix Diff
None Critical or Important. Minor: the person-page linkagain with several dropped stacks flashes "Linked N stacks..." with no Undo (each stack's own line is still in history); and a per-stack `!ok` is now skipped silently rather than shown, though linkAgain only fails for not-synced, unknown or already-linked stacks, so nothing user-visible is lost. Constraints held: forOrg used throughout, no cell values logged, no em dashes in new text, form works without JS, Button is a standard 36px+ key.

### Out-of-Scope Observations
None.

### Verdict
Fix round: All findings addressed, no new Critical/Important breakage
