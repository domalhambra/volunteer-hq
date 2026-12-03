# Information First: the redesign

_Status: built 2026-12-03 (plan tasks 1 to 11); the decisions are in `docs/decisions.md`. Designed 2026-12-03 with Dom, from Dom's comments on the local preview with 200 made-up people. Mockups: `docs/superpowers/mockups/2026-12-03-information-first/` (open `index.html`; static, made-up data)._

## Why

Version 1 was too spaced out. With a real-sized group, the organizer saw five things per screen and scrolled to find the rest, and the 28-day view stopped reading as a calendar. Dom: a person with a learning disability also loses their place when a screen shows too little. The flat design made actions and filters look alike. And the Petition page had lost most of the original design's graphics.

Success: a screen shows about 35 to 50 percent more, actions look different from filters, the Petition page brings back what the original mockups showed, and the organizer still finds the one next step on each screen.

## Goals

1. **One spacing system** for the whole app, defined once, so every page gets denser the same way.
2. **The Plateworks material look, lighter**, so a control reads as something to press and a filter reads as a switch.
3. **The top bar in one row**, led by the group's name. Sign out moves to a footer.
4. **The 28-day view as a real calendar.**
5. **The Petition pages brought back** to the original design, reworked by Dom's comments.
6. **The daily-work gaps** the audit found (rows 1 to 9 below), plus Dismiss on a message and the Updates rename.

## Non-goals

- No change to what is stored, read from the workbook, or sent. The app still sends nothing.
- No dark scheme in this round.
- Audit rows 10 to 19 (Places filters, setting priorities, connect screens, the public sign-up and "when are you free" pages, the volunteer's can't-make-it page): a second pass after this one.

## Anti-goals

- Smaller body text. Body stays 18 px everywhere.
- Saying the campaign is behind or late. Numbers state what keeps the effort on pace.
- Decoration that carries no meaning: patterns, textures, gradients on reading surfaces.
- More than one primary action on a screen.

## Constraints

- Charter, spec principles 9 and 12, `CLAUDE.md`: body text 18 px or more, controls 36 px or taller, information first (changed 2026-12-03, `docs/decisions.md`).
- Contrast at WCAG AA. Graphics that carry meaning at 3:1 against what they sit on. State shown by words or shape as well as color.
- Pages render on the server, forms work without JavaScript.
- Colors are Plateworks canon values (`color-standards.md` §2, §3, and the material look section). The material look is canon's recorded exception for the HD site; using it in an app is a new, recorded exception (Dom, 2026-12-03).

## Approaches considered

1. **One spacing and material system for the whole app (chosen, Dom).** Tokens and parts defined once in a shared stylesheet; every page and component uses them. Every page changes together, later pages inherit it.
2. **Page by page.** Finer control per screen, but pages drift apart, which is the disorder this work removes.
3. **Restyle without materials (flat, denser).** Cheapest, but leaves actions and filters looking alike, Dom's first complaint.

## The design

### Tokens (one stylesheet)

Taken from the mockups' `shared.css`. Values, all canon:

- **Ground:** page `--surface` `#F4F8F3`; paper `#FFFFFF` with a `--section-300` edge.
- **Text:** `--text` `#1B1E26`, strong `#020306`, muted `#565B67`.
- **Accent (azurite):** fill `#4973B3`, link `#38619F`, link hover `#174588`.
- **Attention (limonite):** wash `#EAE0D3`, ink `#835800`. Replaces the amber `#FFF4E5` / `#7A3E00`.
- **Spacing:** page up to 1200 px; side gutter 16 px on phones, 24 px from 768 px; items 12 px apart, rows and cards 16 px, groups 32 px; card padding 12 px.
- **Type:** page title 30 px, section heading 20 px, body 18 px, small labels (counts, weekday heads, chart ticks) 15 to 17 px and never body.
- **Controls:** 40 px tall, nothing pressable under 36 px.

`CLAUDE.md`'s palette line changes to these values.

### Materials, lighter

- **Metal:** a gradient from `#FFFFFF` to `--section-100` `#EAEEE9`, a white top edge, a soft drop. For the top bar, section plates (the heading strip of a card), and buttons.
- **Well:** `--section-150` with a shallow inset. For a tray of keys and the search field.
- **Window:** white with an inset edge. For a gauge.
- **Paper:** flat white. For everything a person reads.

### Three kinds of control

- **Primary:** the one filled azurite key on a screen ("Add a person", "Put someone somewhere").
- **Action:** raised metal, a darker edge and a deeper drop ("Ask who is free", "Bring in a list", "Fill Monday").
- **Filter or view:** a switch bank, one tray of keys; the chosen key sunk and bold, with a lamp dot. Used for People filters, the schedule's 1 / 7 / 28 days, the Petition tabs. Earlier and Later are two chevron keys in a tray.
- A button repeated on every row of a list (Call, Text, Plan a pickup) and a dismissal (Not now, Dismiss) is a flat outlined key, so a long list stays quiet.

### The frame

- **Top bar, one metal row:** the group's name largest at the top left, "Volunteer HQ" small under it, then the menu: Schedule, People, Places, Messages, Petition (when on), Updates, Settings. On a phone the menu scrolls inside the bar.
- **Status line** under the bar, one compact line: when the workbook last matched, and the rows-to-fix link.
- **Footer:** the group's name and Sign out.

### Pages

Every page takes the tokens, the frame and the three controls. These change in layout or content too:

- **Schedule, one day:** places as compact rows (name, time, the marks, "1 of 2 spots filled", names inline) in place of cards. Fuller words per person (audit row 4): "Booked. Has not answered the reminder yet", "Asked Wednesday", "New. Picked this spot online". The amber Needs you card keeps its one main button.
- **Schedule, 28 days:** four weeks, Monday to Sunday. Each day lists its places as one-line rows with marks and "2 of 4"; "N more" past about 5; today marked, past days quieter; a legend; "3 open" or "Full" in words (audit row 9). A name that will not fit wraps to a second line rather than shrinking below 18 px. Below about 768 px it becomes a list of days.
- **People:** filters as a switch bank, actions raised, "Add a person" primary. "To contact today" adds booked people who have not answered tomorrow's reminder and people who just cancelled, with Coming and Can't make it buttons on those rows, and a filter by group (audit row 1).
- **One person:** the same parts; no content change.
- **Messages:** "I sent it" and **Dismiss** on each message. Dismiss hides that message for good, writes no contact line, and offers Undo.
- **Updates** (was What changed): menu label and page heading "Updates". Line under it: "What happened since your last visit, and anything that needs you. You can undo any change." It covers everything since the organizer's last visit (falling back to two days), includes new sign-ups, lists every needs-you item rather than one, groups by day, and gives each line its action (audit row 2). Needs two stored values per member: when they last opened the page, and the start of the window they are reading (kept for an hour, so a refresh or an Undo does not empty the list).
- **After a shift:** per person, "Where are the sheets now?" (still with them, handed to you, left at a drop spot, with where and when); "Shift 1 of 3" with "Save and go to the next"; a shift note; a running signature total (audit row 3).
- **The week's plan:** each priority with its days, times and "2 booked, 1 pencilled in, 1 open"; dates in words; who was asked and has not answered (audit row 5).
- **Fill a spot:** who cancelled, when, and why (audit row 6).
- **Log a handoff:** all five kinds (dropped off, picked up, dropped at the office, left at a drop spot, turned in to the Board); "has 6 sheets out, about 70 signatures"; a searchable person picker; a summary sentence (audit row 7).
- **Plan a delivery or pickup:** "asked for 5 sheets on Tuesday"; sheets prefilled from the request (audit row 8).

### The Petition pages

As in `petition-progress.html` and `petition-sheets.html`:

- **Tab rail:** Signatures so far, Who has sheets (with "2 need you"), and See where spots are open, as one switch bank.
- **Where you stand:** signatures in hand of the goal; the pace sentence ("At the pace of the last 14 days you reach 5,000 on January 20. That is 12 days before February 1. You need 66 a day. The last 14 days brought 82 a day.").
- **Toward 5,000:** one gauge bar in a window, 0 to the goal, filled dark (validated), middle (turned in, not checked), pale (still with volunteers, their estimate), empty (still to collect); ticks every 1,000; a notch labelled "On pace today: N". Legend with words and counts, then "To stay on pace from here: N a day, about N a week." Replaces the 100 squares.
- **Your pace so far:** signatures in hand over time, with the pace held and the pace needed drawn to the deadline, and the outcome in a line. "See these numbers as a table".
- **Where a volunteer's two hours count most:** signatures per volunteer per shift, top 6 places, "See all N places as a table". Beside it, **How many count**: "77 in 100 signatures checked so far were valid. 1,392 checked, 1,071 valid. At that rate, the 2,086 still with volunteers should give about 1,600."
- **What the next 7 days should bring:** a bar per day, booked solid and "if the open spots fill" pale on top with no gap and the same width; the needed-per-day line; a table; the sentence "In the next 7 days, booked shifts should bring about N. ... Monday has no one booked yet: filling its 3 open spots would bring about N." and one button to fill the first day short of the line.
- **Other numbers:** one fact bar at the end: sheets out with how many people, people holding over 10 days, days left, signatures checked; Manage the sheets.
- **Who has sheets:** summary sentence, the Needs you card, filters as a switch bank (Everyone with sheets, Held over 10 days, Asked for sheets, Pickup this week), each holder a compact row with one mark per sheet out, back so far, estimate and its date, days held, the pickup line, and one next-step button.

**Wording rule for the petition:** state the numbers that keep the effort on pace; never "behind", "late" or "short". When the pace held falls short, the pace sentence gives the daily and weekly number that finishes on time.

**Data:** everything above comes from stored data. The in-hand history is worked out from the dates already on checks and handoffs, so the chart has its whole history from the start.

## Left to the builder

- How the tokens and parts are split into files, and whether Svelte components wrap the three controls.
- Chart drawing details (SVG by hand, as in the mockups, no new dependency).
- The exact phone breakpoints, within the rules above.
- Test coverage for the new rules (Updates since last visit, Dismiss, the pace numbers, the 28-day rows) at the level the existing tests set.

## Order of work

1. Tokens, materials, controls and the frame, applied to every page (the restyle).
2. The Petition pages.
3. The 28-day calendar and the one-day rows.
4. Audit rows 1 to 9, Dismiss, Updates.

Each step leaves the app working. All of it is on `claude/preview-crowd` and merges once, when Dom has finished commenting.
