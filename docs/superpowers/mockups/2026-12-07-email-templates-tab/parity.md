# Parity: the Email templates tab

Mockup: `index.html`, published as the private artifact "Proposed: Email templates tab" (https://claude.ai/artifact/4penbCS6fiu6KUtcdDJN1R). Rules: `docs/mockup-parity.md`. Every person, place and link in it is made up.

Source: Dom, 2026-12-07. Dennis will rely on the workbook more, so every email the web app writes is kept as a whole template on a workbook tab that Dennis edits as he likes, and the app builds each email from it. Look and feel from the Volunteer HQ review call, 6 December 2026: Dennis found the app "too busy", and Home already teaches "type only in the yellow typing area" and "click a number to jump to its section".

## What the mockup shows

- A new green (typing) tab, Email templates, between Priorities and Problems.
- Row 1: a green title band with one sentence. Row 2: what the colours mean. Row 3 (Dom, 2026-12-07: quieter than a row of buttons): one "Jump to an email" dropdown, the emails grouped by the four Messages steps and numbered by Dennis's pipeline stages (1, 3, 4, 6, 8); picking one moves the cursor there (the workbook's onEdit script). Beside it one line: "All 13 emails are ready", or "1 email needs a look: <name>" with a link to it.
- Per email: its name and when it goes; Subject and Email in yellow (column C); how it reads for a made-up volunteer, Jordan, in grey (column D, a formula); the fill-ins it can use, gold for one it cannot go without, and a check (column E).
- Thirteen emails: Onboarding form and Sheets question; You're booked (Dennis's Before your shift list and contact in its text); three reminders (not confirmed, confirmed, everyone at one place in Bcc); How did it go; and six Other emails in a closed row group.
- Column A, hidden, holds each email's key; the app finds rows by it and reads only column C.

## Rules

Now in `docs/superpowers/specs/2026-12-07-email-templates-tab-design.md`, which owns them. The proposals as first written:

- A line holding [square brackets] is left out of the email.
- A red check (unknown fill-in, a fill-in that does not fit, a missing required one, or blank), a missing row or a missing tab: the app uses its own words for that email and adds one Problems row saying which and why.
- Settings › Words in emails and Mark approved are retired; the tab is what goes out.
- No {group} fill-in (Dom, 2026-12-07): the group is Ankit Jain for DC, written into each email.

## Comment threads

| Thread | Asked | Where | State |
|---|---|---|---|
