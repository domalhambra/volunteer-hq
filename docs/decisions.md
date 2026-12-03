# Decisions

Dated sections, newest last. A reversed decision stays in place, marked superseded, and the new one goes under its own date. The numbered decisions in the spec are in `superpowers/specs/2026-12-03-volunteer-scheduling-design.md`, section 16.

## 2026-12-03

| Decision | Why | Source |
|---|---|---|
| The stack is SvelteKit on Netlify, with Postgres on Neon. | Pages render on the server and forms work without JavaScript. That serves the accessibility rules and slow phones. Plateworks already runs both hosts. | Spec section 15, decision 1 |
| The app reaches Neon with the `@neondatabase/serverless` Pool and the drizzle-orm neon-serverless driver. | The workbook read needs interactive transactions. The HTTP driver cannot run them. | Plan, stage 1 |
| Tests run the database in PGlite. | Tests need a real Postgres engine with no network and no real data. | Plan, stage 1 |
| Mirror first. The app reads the workbook every 5 minutes, and the workbook stays the place to edit until the organizer moves over. | The organizer keeps a working tool while the app earns trust. In mirror mode nothing in the app changes the schedule. | Spec section 10, decisions 3 and 11 |
| The app sends no email and no text. It writes messages for the organizer to copy. | No sending service means no sender reputation, no consent rules to run, and no data leaving to a third party. Messages in mirror mode carry no answer links. | Spec sections 8 and 15, decisions 1 and 14 |
| The organizer shares the workbook with the app's service account as a viewer. | Sharing with a viewer address needs no Google approval screen, does not expire, and the organizer can stop it by removing the share. | Spec section 10, decision 12 |
| The Google scope for the workbook is read-only. No code path writes to a sheet. | The workbook is the organizer's working tool. The app must not be able to damage it. | Spec section 10, rule 3 |
| Organizers and viewers sign in with Google, asking for the address only. | The app sends no email, so it cannot send sign-in links. Google sign-in needs no password and no message. | Spec section 15, decision 13 |
| No real volunteer data enters this repo. Fixtures are made-up rows under the real tab names and headers. | A volunteer's details belong to the organizer and the volunteer. A repo is copied and read by many tools. | Charter, Guardrails |
| The docs check is vendored from Plateworks OS and runs in the test suite. | A quoted path that no longer exists is a bug. The check finds it. | Documentation standard |
| A mirrored record refers to another by its key (`person_key`, `shift_key`), not by its id. | A read writes every table in one pass, in any order, with no lookup of ids. The keys are what the reader builds from the workbook and are unique per group. | Plan, Task 7 |
| Workbook numbers are stored as `double precision`. | A cell may hold a fraction. A read must not fail in the database where the reader accepted the value. | Plan, Task 7 |

## Rejected and deferred

| Option | Status | Why |
|---|---|---|
| A nicer page on top of the Google Sheet | Rejected | It is still the spreadsheet. The last-spot race, the lag and the privacy limits stay. It cannot serve a second group. |
| A layer over a bought scheduling service | Rejected | The data sits with another company, and the interface is the product. |
| A sending service for email or text | Deferred | Not in version 1. |
| Pricing and how the app is sold | Deferred | Not in version 1. |
