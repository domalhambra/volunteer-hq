# Workbook changes from the Dec 6 review: intake, People, Places, Shifts, Home

_Historical record (2026-12-07): the workbook Problems tab was renamed Needs Attention and Usual times switched to Morning, Afternoon and Evening only on 2026-12-11 (see `docs/decisions.md`)._

Status: for Dom's approval, 2026-12-07. Nothing here is built. No live workbook change happens before Dom approves this document, and every live change is preceded by a backup copy in Drive named "Volunteer HQ BACKUP before <change>, <date>".

Sources: the Dec 6 review call with Dennis and Lea (Granola note `not_2vv647r35fqng1`); Lea's "Todo" doc and the Volunteer Onboarding Form in her Volunteers folder; the live workbook "Volunteer HQ (Ankit campaign, real data)" as read on 2026-12-07; the brainstorm with Dom on 2026-12-07 (this session). Real volunteer data appears nowhere in this document.

## 1. Why

On the Dec 6 call Dennis and Lea went through Home and left a list: an intake form whose answers have no home in People, a Home section built on old numbers, a petition-sheets table that doesn't answer "when were they dropped off, when are they due back", a Places tab that scrolls too far, and a handover still to do. Dennis takes over the workbook in the next days. The aim is a workbook that holds what the new form asks, shows each team member what they need, and keeps working after Dom steps back.

## 2. Goals, non-goals, anti-goals

Goals:
- Every answer on Lea's Volunteer Onboarding Form has one home in the workbook.
- People, Places and Shifts read in the order they are used, with the daily columns first.
- What volunteers report after a shift reaches the sheet, on the row it is about.
- Priorities are marked where Lea and Dennis already look: Home.
- Stuart has a view he can read without touching anything.

Non-goals:
- Building the Onboarding Form. Dennis and Lea finalize it; this document proposes questions only where they asked for them.
- Messages and the "Before your shift" list. They belong to the app (proposed Messages spec on `claude/messages-right-time`).
- The self-scheduler's screens (its own session and mockup).

Anti-goals (a failure even if it works):
- A Home or Problems number that silently reads the wrong column after a column moves.
- A suggested place that volunteers can be booked at before anyone approved it.
- A form answer or report that overwrites something Lea or Dennis typed.
- Anything running under Dom's account after the handover.

## 3. Constraints

- The workbook holds real volunteer data. Fixtures and tests use made-up rows; no cell value is copied into this repo, a log or a commit.
- Color key: green = type here, blue = fills itself, yellow with an orange border = setting.
- The app reads every tab by header name, never by position (`src/lib/workbook/shape.ts`). The Setup form copy script (`SetupCopy.js`, kept with clasp in `~/Backups/volunteer-hq/script`) also finds columns by header.
- Some workbook formulas find People columns by position. Before any People column moves they are rewritten to point at the column itself (decision D4).
- The app writes only rows found by their hidden ID, never a formula cell. Places has no ID column, so the app does not write to Places.
- Dennis keeps his own parallel sheets: a quiet tab is not an unused tab.

## 4. Approaches considered

| Question | Considered | Chosen, and why |
|---|---|---|
| How form answers reach People | (1) the form's own tab plus the copy script; (2) formulas pulling the answers into People; (3) the form writing straight into People | (1). Formulas would make People rows uneditable and scramble on sort; (3) is not possible, since linking a form always makes its own tab. (1) also answers Dennis's fear of data loss and Lea's worry about feeding an unfinished workbook: answers wait in their tab, and the copy stays off until someone turns it on. |
| Where suggested places land | (1) a Leads tab (Dennis's-asks mockup, Dec 6); (2) Places rows with Status Suggested | (2), Dom 2026-12-07. One tab to look at. The leak (a suggestion in Shifts' place dropdown or bookable in the app) is closed by excluding Suggested in both. |
| Places and Events | one tab or two | One tab with filter views and color. Shifts' place list, Problems, Calendar, Priority choices and Home all read Places; splitting would rewrite all of them. |
| Where priorities are marked | the Priorities tab; a tick on Home | Home, Dom 2026-12-07 (mockup "Priorities from Home"). |
| Highlights | a locked tab in Volunteer HQ; a separate file via IMPORTRANGE | The tab: it is for Stuart, who already handles volunteers' addresses. |

## 5. Decisions

Each decision names what it changes. Section 6 lists the changes by tab, in build order.

**D1. Lea's Volunteer Onboarding Form is the Setup form.** There is no other Setup form. Lea, the form's owner, links it to the workbook; its answers land in their own hidden tab, renamed Setup form responses. The existing copy (menu Volunteer HQ › Setup form copy, designed in Plateworks OS `00-09 System/01 Docs/superpowers/specs/2026-12-06-volunteer-hq-setup-form-copy-design.md`) is remapped from Dennis's old questions to Lea's (section 7). The copy may stay off after linking until Dom or Dennis turns it on; Home's "Setup form copy" line shows how far behind it is.

**D2. New People columns:** OK to text, Registered to vote in DC, How often, How they'd like to help, and Runner (a checkbox; Lea or Dennis tick it; the copy never writes it). Runner is the mark the self-scheduler's runner view needs (scheduler mockup `#runner`).

**D3. People column order** (Dom 2026-12-07), grouped by who fills each column and how often it changes:

| Group | Columns, in order | Filled by |
|---|---|---|
| Who | Name (frozen; stays column A) | Form |
| Work them | Status, Volunteer prospect, Next step, Last contact | Lea, Dennis |
| Reach them | Best phone, OK to text, Email | Form |
| Fit them to a shift | Usual days, Usual times, How often, Wants to petition near, Home quadrant, Requested buddy, How they'd like to help | Form; Requested buddy from the app |
| Get sheets to them | Home address, Unit, ZIP, Drop-off instructions | Form |
| Cleared to collect | Setup form on file, Onboarded, Registered to vote in DC, DC resident, Runner | Form, copy, Lea, Dennis |
| Notes | Notes | Everyone, plus the copy's line |
| (visible, parked) | Literature | Not decided (section 9) |
| Hidden | ID, Ankit's category, Ward, List year, VAN ID | App, or nobody |

The six hidden columns are hidden, not deleted: the app requires some of their headers. (Collect next was one until 2026-12-10, when Dom dropped it as unused.) A form-filled column's header carries the note "Filled by the Setup form. A newer form answer replaces what you type here."

**D4. Position lookups are rewritten before any People column moves.** Today: Home 6a and 6c look up `People!A2:S` by column number (11 Home address, 18 Unit, 19 Drop-off instructions); Problems looks up `People!A1:D` column 4 (Status) and `People!A1:V` column 22 (Setup form on file). Each becomes a lookup of that one column (for example `XLOOKUP(name, People!A:A, People!D:D)`), which follows the column when it moves. Shifts' `INDEX(People!$I...)` and `INDEX(People!$Z...)` and Problems' direct `People!L` and `People!M` references follow moves already. Columns are moved with Sheets' own move, never cut and paste.

**D5. Availability from the form's grid.** Lea's grid (Morning, Afternoon, Evening by day) stays, with hours on its three columns: "Morning (8am–12pm)", "Afternoon (12–5pm)", "Evening (5–8pm)". The copy writes Usual days as every day with any box ticked, and Usual times as each day's parts, for example "Sat morning; Sun afternoon, evening", shortened to "Mornings, afternoons" when every ticked day is the same. The weekly Availability tab is unchanged.

**D6. A new person arrives as Not called.** The copy sets Status to Not called on a new People row (today it sets Yes). Home section 2's "new volunteers nobody has called" then counts them, which is Lea's step 2, the personal review call.

**D7. Suggested places and events on the form, as short questions** (Dom 2026-12-07; the screenshot mockup for Lea is in the session scratchpad, not the repo). A Yes to "Is there a place or event you think we should go to?" opens up to three identical pages, Place or event 1 to 3, each ending "Suggest another?". Each page asks: name; one-time event or regular spot; address or cross streets; if an event, the date; if a regular spot, which days; what hours; website; would you go yourself. An Organizations page asks name, website, someone you know there, and would you reach out; "Additional thoughts" sits on that page so a No still reaches it. The copy writes each suggestion as a Places row with Status Suggested: Name, Type (Event or Location), Address, Date (events) or Days (locations), Hours, Notes (website, and "From the form"), and Who's going (lead) when they would go. Organizations go in the person's Notes line.

**D8. Places.**
- Status gets a new value, **Suggested**. Shifts' place list (Places column "Place list for Shifts (automatic)") leaves Suggested rows out, and the app reads Suggested as not bookable, the way it reads Skipped. Lea or Dennis approve a suggestion by changing its Status.
- Name and Type cells are colored by kind: Location lavender, Event rose, Suggested tan (Suggested wins). Only those two cells, so the green and blue key still reads everywhere else. Shades come from the workbook's existing palette at build time.
- One tab, reordered the People way: Name frozen, typed columns first, blue automatic columns after; the event-only and location-only columns in groups that open and close; three saved filter views, Locations, Events and Suggested.
- Two new blue columns: **Volunteers say** (a count of Shifts' Worth going back answers for that place, for example "3 yes, 1 maybe · last Dec 13") and **What volunteers said** (every Report note from shifts at that place, newest first, one line each, for example "Dec 13, busy: lots of foot traffic by the entrance"; it grows as reports come in).

**D9. Shifts gets three columns at the end:** Went (Yes or No), Worth going back (Yes, Maybe or No), Report note. The app writes them to the shift's own row, found by its ID; Lea or Dennis can type them too. Shifts' Notes is never written by the app.

**D10. The after-shift survey** is the app's after-shift report on the person's own page, reached from their own link or from the sign-up link (the scheduler mockup's decision, Dec 7: the sign-up link opens a found person's own page). Where each answer lands:

| Answer | Lands in |
|---|---|
| Did you go? | Shifts, Went |
| How many signatures? | Shifts, With circulator (decision W2 of the Dec 5 spec) |
| Worth going back? | Shifts, Worth going back, which feeds Places, Volunteers say |
| How the sheets get back | Shifts, Return plan, and that stack's pickup cells on Sheet log |
| What it was like, and a note | Shifts, Report note, which feeds Places, What volunteers said |
| Places worth petitioning | See section 9, question 1 |

**D11. Priorities are marked on Home** (Dom 2026-12-07; mockup "Priorities from Home"). Section 4 (Open spots) gets a green tick column. Each tick cell is a formula ("is this place and date in Priority data?"), so the right row stays ticked when the list re-sorts. Clicking a tick runs a new job in the workbook's existing `onEdit` (the same pattern as Places' Send volunteers): it adds or removes the place and date on a hidden Priority data tab, then restores the formula. Ticked rows sort first with a ★. Home lists dates from today on, so a past priority drops off by itself; its Priority data row stays as a record. The Priorities tab and its Priority choices helper are retired: hidden, not deleted. Accepted trade-offs: only open spots in the next 14 days can be starred; there is no "why" note; a tick stars one date, not a week. Test a tick from the Sheets phone app before relying on it. A warning-only protection covers the tick column against paste.

**D12. Home section 2 (To do today) stays** as the row of counts that jump to their sections, with two fixes: the "signatures still with volunteers" count is removed (it reads With circulator on old shifts, the early mix-up Dom named on the call), and the open-spots count's hover note is corrected (it describes cancelled shifts).

**D13. Petition sheets (Home section 6).**
- Due for pickup, on Sheet log: a typed Due back wins; otherwise the day after the circulator's last booked shift (not Cancelled or Moved) dated on or after the drop-off; with no such shift, 7 days after Delivered on (the overdue setting).
- 6a becomes one row per stack still out, overdue first: Circulator, Sheets, Dropped off ("Planned <day>" until delivered), For shift, Due for pickup, Who picks up (red Not assigned when empty), Where, Phone.

**D14. Home Highlights is a locked tab in Volunteer HQ, for Stuart.** Nothing on it can be typed in, and it carries no "type here" notes. What goes on it is to be decided at the Dec 7 meeting (section 9).

**D15. Handover** (Dom does it, later): Dom turns the Setup form copy off for himself; transfers ownership to Dennis's Gmail; Dennis accepts and turns the copy on; Stuart gets view-only access. The app's service account stays shared on the file; Dom stays an editor.

**D16. The readiness checklist** (Dennis's confirmation-email list: legal-size paper printed not photocopied, black pen, palm cards, stickers, two clipboards, instructions, campaign contact, Board of Elections link, circulator affidavit) lives in the app: the proposed Messages spec's "Before your shift" words, which Dennis approves once. The workbook gets nothing.

**D17. Small fixes.** A Problems message that says "get Dennis's form filled in" says "the Onboarding Form". The Developer Decoded tab is updated for every change in this document.

## 6. Workbook changes, by tab, in build order

Who and when (Dom, 2026-12-07): a Claude Code session builds every step before Dom transfers ownership, so the bound script and its triggers move to Dennis with the file. The session changes formulas, headers, formats and the script through the Sheets API and clasp, reads only headers and formulas, and never copies a cell value into the repo, a log or a chat. Dennis gets a short note of what changed.

Each step: backup copy first, build on "Volunteer HQ (model)" where the step can be tried there, then the live workbook, then check every Home and Problems number against the backup.

1. **Home and Problems lookups** (D4). Rewrite the five position lookups. Check: every Home section and the Problems list read the same as the backup.
2. **People** (D2, D3). Add the five columns; move columns into the D3 order with Sheets' move; hide the six; header notes on form-filled columns. Check: Home, Problems and Shifts' I and J columns unchanged against the backup; the app's next read reports no missing header.
3. **Setup form copy remap** (D1, D5, D6, D7). Remap `SetupCopy.js` to Lea's questions and test on the model workbook with a throwaway copy of the form (section 7). Lea links the real form; the copy stays off until Dom or Dennis turns it on.
4. **Shifts** (D9). Add Went, Worth going back, Report note at the end, with dropdowns for the first two.
5. **Places** (D8). Suggested status and the Shifts place-list change; colors; reorder, groups, filter views; Volunteers say and What volunteers said.
6. **Home section 4 priorities** (D11). Tick column, Priority data tab, the `onEdit` job; retire Priorities and Priority choices.
7. **Home section 2 and section 6** (D12, D13). Remove the one count, fix the note; Sheet log due rule; new 6a table.
8. **Highlights** (D14) once its contents are decided.
9. **Problems wording and Developer Decoded** (D17).

### Calls made for the builder (from the builder check, 2026-12-07)

- **Step 0: check the model workbook against the live one** (tabs, headers, formulas, `Code.js`) and rebuild it with made-up rows if it has drifted. A test on a drifted model proves nothing.
- **`Code.js` reads Places and Shifts by position** in places (Places' Send volunteers among them). Before the Places reorder, those reads find columns by header, the same rule as D4.
- **The app's Suggested rule ships before the copy writes any Suggested row.** Today the app treats every Location as bookable whatever its Status.
- **The three Place or event pages share question titles,** so the copy matches them by order within the response row.
- **A Suggested Places row is written once** and never updated by a later answer, so nothing Lea or Dennis typed on it is overwritten.
- **Lea's form has no answers yet** (it was not accepting responses on 2026-12-07), so there is nothing to backfill at link time. The remap is written against her final wording; a later wording change shows as "Missing form question" in the log, and the remap follows it. Dennis's old form's linked tab stays as history; the copy reads only Lea's.

## 7. The Setup form copy remap (for D1)

| Form question (Lea's form) | People column |
|---|---|
| Name | Name |
| Email | Email (never changed on an existing row, as today) |
| Phone number | Best phone |
| Ok to text to that #? | OK to text |
| Street Address (street number and name only) | Home address, written "<street>, Washington, DC" as today; the street alone when Quadrant is Not in DC |
| Quadrant | Home quadrant; left blank for Not in DC |
| Unit # (was Unit Number) | Unit |
| Zip Code | ZIP (and DC resident Y for a ZIP starting 200, as today) |
| Are you Registered to Vote in DC? | Registered to vote in DC |
| How often would you like to volunteer? | How often |
| Tentative Availability (grid; removed from the form on Dec 7, so nothing is written) | Usual days and Usual times (D5) |
| Prefferred Neighborhoods to Volunteer (her spelling; the old spelling still matches) | Wants to petition near, the region names only, joined by "; " |
| Place or event 1 to 3 | Places rows, Status Suggested (D7) |
| Organizations page | Notes line |
| How would you like to help? | How they'd like to help |
| Additional Thoughts or Comments | Notes line |
| (any answer) | Setup form on file Yes; a new person Status Not called (D6) |

Section 7 follows Lea's form as she left it on Dec 7 at 18:21 UTC. Its events and organizations questions are still single long answers, with new titles; the copy does not read them yet, because Dom has sent Lea the page design for D7 and is waiting on her (Dom, Dec 7).

Lea's form no longer asks "Can we deliver?", "When can you collect next?" or "Need delivery by", so the copy no longer writes Drop-off instructions or Collect next from the form.

## 8. App changes this implies (separate plans in this repo)

- Read the new People columns, Runner included (it sets `can_run_sheets` in a synced group, which today a read resets).
- Read Places Status Suggested as not bookable, and the two new Places columns if a screen shows them.
- Write Went, Worth going back and Report note to the booking's Shifts row (the outbox, by ID).
- Nothing changes in how the app reads Priorities until D11 is built; then it reads Priority data instead.

## 9. Open, for the Dec 7 meeting or later

These are on the Granola prep note for the "Volunteer HQ V2 Meeting", Dec 7, unless marked.

1. **Places a volunteer suggests in the after-shift report.** The app cannot write a new Places row (section 3). Either they stay in the app (an Updates line with a key to add the place), or the app gets a narrow new write: append a Places row with Status Suggested. For Dom.
2. **Clipboard QR codes:** a volunteer page or redirect on Ankit's site (recommended) or the form directly.
3. **Literature on People:** what it tracks and who fills it. Untouched until then.
4. **Highlights contents.** Proposed: section 1 signatures, section 3 who's scheduled, section 4 open spots, the new 6a.
5. **Home's "By source" line (row 8)** and the typed sources area: keep or cut.
6. **Neighborhoods on the form:** a short list plus Google Forms' "Other" box (Dom agrees; for Lea and Dennis).
7. **Section 5 wording** ("Open" to "Unassigned", availability): Dennis and Lea's, as agreed on Dec 6.
8. **Form questions Dennis and Lea listed but the form lacks:** a buddy question (Lea's Todo: "Prefer a buddy?"), "Can we deliver?" and "Quadrant outside DC" (Dennis's additions in Lea's Todo). If added, they map to Requested buddy, Drop-off instructions and Home quadrant.
9. **Files outside this workbook that read it** (Dennis's or Lea's own sheets, IMPORTRANGE): does any read People, Places or Shifts by column position? If so, D3 and D8 would break them silently. To ask Dennis and Lea before step 2.
