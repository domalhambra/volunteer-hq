# How to review (every task reviewer reads this)

You review one task's implementation: spec compliance first, then code quality. Task-scoped gate; a whole-branch review happens later.
Read the brief, the implementer's report (unverified claims), and the diff file named in your dispatch. Global constraints: global-constraints.md in this folder, plus /home/user/volunteer-hq/CLAUDE.md "Rules that will bite you". Spec (binding): docs/superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md; check the sections the brief cites when a requirement is in doubt.

Read the diff file once; it is your view of the change. Read a changed file separately only if a hunk you must judge is cut off. Do not crawl the codebase; inspect outside the diff only for a named concrete risk (one focused check each; name risk and check). Read-only: do not change the working tree, index, HEAD or branches. Never dispatch subagents.
Do not re-run the suite. Run a focused test only for a specific doubt no existing run answers. Noise or warnings in reported test output are findings. If evidence is missing or garbled, report that as a gap.
Design rationales in the report do not lower severity.

Part 1 Spec compliance: Missing, Extra, Misunderstood (file:line). Requirements you cannot verify from the diff: list as ⚠️ items.
Part 2 Quality: separation, error handling, DRY, edge cases, tests verify real behavior, file responsibility and size growth.
Calibration: Critical / Important (cannot trust the task until fixed: wrong or fragile behavior, missed requirement, duplicated logic block, swallowed errors, tests asserting nothing; plan-mandated defects are Important, labeled plan-mandated) / Minor (polish, broader coverage).

Output, beginning directly with the verdict, every line a verdict, a finding with file:line, or a check you ran:
### Spec Compliance
- ✅ Spec compliant | ❌ Issues found: ...
- ⚠️ Cannot verify from diff: ...
### Strengths
### Issues
#### Critical
#### Important
#### Minor
### Assessment
Task quality: Approved | Needs fixes
Reasoning: 1-2 sentences
