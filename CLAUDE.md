# CLAUDE.md

Volunteer HQ is a web app that schedules volunteers, for an organizer who finds a spreadsheet overwhelming. It replaces one campaign's Volunteer HQ workbook. SvelteKit on Netlify, Postgres on Neon. It is a Plateworks Tools product. The charter is `PROJECT_CHARTER.md`.

This file routes. It does not restate. The index of every document is `docs/README.md`.

## Read this before changing that

| Changing | Read first |
|---|---|
| Anything about what the app is, its done state, or its guardrails | `PROJECT_CHARTER.md` |
| Behavior, screens, rules, messages, the workbook reader | `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md` |
| The current stage of work | `docs/superpowers/plans/2026-12-03-mirror-screens-to-move-over.md` (stages 3 to 9); stages 1 and 2 are `docs/superpowers/plans/2026-12-03-foundation-and-workbook-reader.md` |
| How an organizer uses the app | `docs/handbook.md` |
| The shape, the module map, delivery, environment variables | `docs/architecture.md` |
| Any task: which file, which test, which check | `docs/changing-things.md` |
| A screen that has a mockup: its layout, clicks, comments or review | `docs/mockup-parity.md` |
| A choice that looks odd, or recording a new one | `docs/decisions.md` |
| The workbook's live Apps Script: reading it, or putting a change live | `docs/changing-things.md`, **Change the workbook's live script** |
| Running workers from this session, or answering one | `docs/runbooks/pi-workers.md` |
| Any doc | `docs/README.md` |

## Principles

When a case isn't covered, reason from these. Dom's newest word beats all of them.

A new lesson sharpens, merges or replaces one of these. It becomes an exact rule only when no principle could have told you.

1. **The organizer is busy, mid-campaign, and easily overwhelmed.** Every extra tab, control, step or word costs them something. Ask for what's needed first, one thing at a time, and show a button only when it can be used. Work inside the place they already use. If an idea needs them to remember something new, make it one click or drop it.

2. **Real people are on the other end.** A wrong email or a broken booking can't be taken back. Try it first in the Sandbox, with made-up people and rows in the same shapes Live has. A test can't catch a case the Sandbox doesn't hold. Before touching Live, know everything the change could send, and to whom.

3. **It works when it works the way the organizer would do it.** Notes, scripts and API reads can all say "fine" while the screen is broken. Look at the live thing before offering it, or calling it open, broken or done. Test by hand, including on an empty row. Do the same with any fix you tell someone to make: follow your own steps on the Sandbox, then compare the formulas, not only the look.

4. **Everything reads everything.** Formulas, colors, scripts, the app and the guides all find things by name and position. Some rules are kept in two places, such as Needs Attention and the app's Rows to fix. Change both, then compare them. Before you rename, move or reword, find what depends on it and change it all together.

5. **The sheet shows what needs a person.** Color means something: pink is "someone must act", and it stays until they do. Don't add color or signals that compete with it. Anything a person sets off should show that it started and that it finished. When the app or a script decides something by itself, it says why, next to the result, and the reason stays there after any pop-up is gone. When it can't decide, it says why and who can fix it. It never answers "not found" or does nothing.

6. **People's own entries win.** Automation adds and suggests. It never overwrites, clears, merges or hides what someone typed or ticked.

7. **Find the cause, then leave nothing behind.** Quick fixes pile up. Understand the whole path before changing one stop on it. When something is dropped, its code, tests and docs go too.

8. **Past decisions serve the goal.** If an old one blocks the best answer, give the best answer and name the decision it would retire, before Dom says yes to it. Safety and privacy limits are the exception.

9. **Dom should see at a glance where things stand.** Say where a change landed (Live, Sandbox, Local or code only), what is done, and what needs him. Use plain words, and one name for each thing.

10. **VHQ 2.0 starts from the campaign's workflow, not from this workbook.** The campaign sets its steps, and we fit the tool to them once. Carry over lessons, not code.

## Exact rules

**Privacy**
- This repo is public. Real volunteer data never enters it: no rows in code, specs, tests, fixtures, logs or commit messages. Fixtures use made-up rows under the real tab names and headers. Before a push, check for real campaign counts, the client's name and private file paths.
- Never log a cell value. Logs carry tab names, row numbers, counts and error kinds only.
- Secrets live in Netlify settings and the macOS Keychain. `.env.example` holds names only.
- No model identifier in any commit, pull request or file. Leave out the `Co-Authored-By` line that names one, even when the tool's default asks for it.

**Live and Sandbox**
- On Live, never tick a box that sends as a test. It emails real people at once. Test volunteers use only Dom's own addresses.
- Never reset the Sandbox database from anything but a made-up snapshot. Take the Sandbox lock before writing to it.
- The Live workbook's structure is locked until 2027-01-03: fixes and wording only, unless Dom says so.
- The places are Live, Sandbox and Local. Merging to `main` deploys the Live app and does not update the Sandbox. Work on a `claude/*` branch, never on `main`.
- Dom can't sign in to the campaign's Google account. A step that must run as that account waits for a call with the client.

**Code**
- The app writes only to its one connected workbook, only for a synced group, to rows found by their hidden ID (with two exceptions: Places rows are found by their contents, and Email templates rows by their column A key), and never to a cell that holds a formula. Reading uses the read-only scope; `src/lib/server/sync/` asks for edit access.
- Every group table carries `org_id`, and its queries go through the scoped helper. `org` and `operator_session` are the exceptions.
- Pages render on the server, and forms work without JavaScript.
- The app sends no email and no text.
- Body text 18px or larger, controls 36px or taller, Atkinson Hyperlegible, one primary action per screen, no gendered pronouns, no em dashes. Colors come only from `src/lib/styles/tokens.css`.
- A change to what volunteers see covers both the Volunteer Scheduling Page and the sign-up page.
- A mockup decides layout and clicks; the spec decides rules and words. If they disagree, ask Dom.

## Before calling it done

- `npm test`, `npm run check` and `npm run build` pass. There is no CI.
- You looked at a changed screen in the local preview, on desktop and phone.
- A new document has a row in `docs/README.md`. Don't edit `scripts/docs_check.py` here; it is a copy.
- Anything the organizer could trip on is in the [pitfalls list](https://docs.google.com/document/d/1EUwiVsmZ39EuKekHShcnHzJLLGecK3HtbO3oPJyhmYs/edit), with how to undo it.
