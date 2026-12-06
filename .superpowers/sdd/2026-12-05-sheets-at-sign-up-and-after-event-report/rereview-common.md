# How to re-review a fix round

Verdict each finding in your dispatch and inspect the fix diff, nothing else. Read the brief, the report file (fix reports appended at the end, unverified claims), and the fix diff file named in your dispatch (read it once). Read-only checkout; never dispatch subagents.
Scope: the findings list and the fix diff. Issues entirely outside the fix diff go under Out-of-Scope Observations (non-blocking).
Tests: confirm the fix report names the covering tests and shows their output; do not re-run the suite; a focused test only for a specific doubt.

Output, beginning directly with the first verdict:
### Finding Verdicts
- [finding one-liner]: ADDRESSED | NOT ADDRESSED, with file:line evidence. Attempted is not addressed.
### New Breakage in the Fix Diff
(severity, file:line, or None)
### Out-of-Scope Observations
(or None)
### Verdict
Fix round: All findings addressed, no new Critical/Important breakage | Findings remain open (list)
