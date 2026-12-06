# Project Charter: Volunteer HQ

_Chartered 2026-12-03, the day the design was approved._

## What it is

A web app that schedules volunteers, for an organizer who finds a spreadsheet
overwhelming. It replaces the Volunteer HQ workbook, a Google Sheet and its
script that one DC petition campaign uses today. It is a Plateworks Tools
product for any group that schedules volunteers. Petition tracking is an
add-on a group turns on.

The interface is the product. It must make volunteer coordination simple for a
person with ADHD or a learning disability: one thing to do next, plain words,
readable type, and an Undo after every save. Information comes first: enough
on one screen that the organizer keeps their place without scrolling around,
with just enough space between things to keep them in order.

## Done state

Version 1 is done when the first organizer has moved off the workbook and runs
the campaign from the app alone. Success is that organizer being glad to bring
a volunteer list in and starting to use it without help.

The way there has three modes. First the app mirrors the organizer's workbook,
read every 5 minutes, and shows it in a clearer form while the workbook stays
the place to edit. Then the two are synced: volunteers book themselves in the
app, and every change reaches both sides. When the organizer is ready, they
move over, and the app becomes the place to edit.

## Current status (2026-12-05)

- Sheets at sign-up, the after-event report and the Pipeline built and reviewed: spec `docs/superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md`, plan `docs/superpowers/plans/2026-12-05-sheets-at-sign-up-and-after-event-report.md`. The sheets question after booking, the volunteer's signature collection report, getting signatures back (receipts, runners on their own link, the collect list), the app writing a synced group's Sheet log, and the Pipeline page with its stop marker. Most of the spec's open questions (section 14) still wait on Lea, Dennis or Dom; the build follows what the design does until they are answered.

## Status on 2026-12-04

- Two-way sync and the self-scheduler built and reviewed: spec `docs/superpowers/specs/2026-12-04-two-way-sync-and-self-scheduler-design.md`, plan `docs/superpowers/plans/2026-12-04-two-way-sync-and-self-scheduler.md`. One Shifts row per spot, the volunteer's picker (a list by day and a strip of days), and start-only shifts added 2026-12-04. The first live test on the real workbook is the next step, on Dom's word.

## Status on 2026-12-03

- Design approved by Dom. Spec: `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md`.
- Stages 1 and 2 built: the foundation and the workbook reader. Plan: `docs/superpowers/plans/2026-12-03-foundation-and-workbook-reader.md`.
- Stages 3 to 9 built 2026-12-02: the mirror's screens, messages to copy, the petition screens, the move over with editing, booking rules, history and Undo, export, volunteer pages and links, petition runs and handoffs, the viewer view and list import. Plan: `docs/superpowers/plans/2026-12-03-mirror-screens-to-move-over.md`. What is left is the organizer's part: connect the real workbook, use the mirror, and move over when ready. The organizer's guide is `docs/handbook.md`.
- Mockups: 39 screens on a private canvas, https://claude.ai/artifact/XUmwdZjqjbkuo2VvbGsn1a. Every name and number on it is made up.
- First deploy made 2026-12-02: Neon project `volunteer-hq`, Google Cloud project `volunteer-hq-516605` (sign-in client and the service account `volunteer-hq-reader`), Netlify site `plateworks-volunteer-hq` at https://volunteer.ankitdc.org. The rehearsal on a private copy passed 2026-12-02: all 11 tabs matched an independent count (`docs/decisions.md`).

## Location and filing

- **Repo folder:** `50-59 Properties, continued/51 Volunteer HQ/` (51 because 20-29 is full).
- **GitHub:** `domalhambra/volunteer-hq`, private.
- **Netlify site and address:** `plateworks-volunteer-hq`, at https://volunteer.ankitdc.org. `vhq.plateworks.org` redirects there.
- **Workspace filing:** JDex row 51 and the Projects table in Plateworks OS, from 2026-12-03.
- **Began from:** the brainstorm handoff of 2026-12-02 in Plateworks OS, `00-09 System/01 Docs/superpowers/handoffs/`.

## Architecture

SvelteKit on Netlify, Postgres on Neon. Pages render on the server and forms
work without JavaScript. The workbook reader is a pure function from cell grids
to rows and problems, tested on made-up workbooks; a thin fetcher gets the
grids from Google through a service account that the organizer adds to the
file as a viewer. Organizers and viewers sign in with Google. Detail:
`docs/architecture.md`.

## Logging

Each session ends with an entry in `plateworks-session-log`. Open work is a
to-do in Basecamp, Plateworks Admin, list Apps. Decisions that bind this repo
go in `docs/decisions.md`.

## Verification gates

- `npm test`: Vitest, including the docs check, group scoping, and every workbook rule on made-up rows.
- `npm run check` and `npm run build` pass before a commit.
- The reader is rehearsed on a private copy of the workbook, with each tab's count checked by hand, before the first organizer connects.

## Milestones

- [x] Design approved, with mirror mode and messages to copy. 2026-12-03
- [x] Foundation: the app, the database, Google sign-in, the operator form. 2026-12-03
- [x] Workbook reader on made-up workbooks, reading on a schedule. 2026-12-03
- [x] First deploy and the rehearsal on a private copy. 2026-12-02
- [x] The mirror's screens and messages to copy. 2026-12-02
- [ ] The first organizer connects a workbook
- [x] The move over: editing, booking rules, volunteer pages, the petition add-on, export and import, built and tested. 2026-12-02
- [ ] The first organizer runs on the app alone

## Guardrails

- **Real volunteer data never enters this repo.** No rows in code, specs, tests, fixtures, logs or commit messages. Fixtures use made-up rows under the real tab names and headers.
- **The workbook is written only in sync.** A mirror group's workbook is only read. A synced group's workbook gets the app's changes, written by hidden row ID to the one connected file, never over a formula; a booking fills an open Shifts row and never adds one; a cancel adds one open row for the same shift, as the workbook's script does. Sync is turned on by the operator, on Dom's word, after a dated backup.
- **Least exposure.** A volunteer sees their own details and the open spots. A viewer sees short names. Logs carry tab names, row numbers and counts, never a cell value.
- **The app sends nothing in version 1.** No email, no text. It writes each message for the organizer to send from their own mail.
- **Secrets** live in Netlify's environment settings and the macOS login Keychain, never in a file.
- **The organizer's working tools are not touched.** The live workbook, its script and its form stay as the organizer has them.
