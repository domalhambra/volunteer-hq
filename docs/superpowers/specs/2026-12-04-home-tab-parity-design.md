# Home tab parity: what the app lacks that the workbook's Home tab now has

Status: approved by Dom, 2026-12-04 (section 5 decided). Built on `claude/home-parity-build`, all three phases; checked against the live workbook (every Home number matched).
Sources: the workbook's Home tab as consolidated on 2026-12-04 (plateworks-os PRs #93, #95, #96); this repo at `6ecfb45`; Lea's "Post-Meeting" email of 2026-12-03 (her landing-page needs and the 7-step volunteer pipeline).

## 1. Why

Home is now the best view of "who, when, where": one screen, worked top to bottom, every job counted, every list ranked, color meaning one thing everywhere. The app has stronger pieces in places (who fits one shift, the petition charts, runner errands, messages), but it has no single place that answers Lea's list at a glance. When the workbook steps back, the app must not be the weaker dashboard.

The aim is to bring over what the sheet does well, then use what a sheet cannot do: tap to act, expand a row, draw a chart, show a map.

## 2. What the sheet does well (keep these)

1. **Everything counted on one screen.** Section 2 is one number per job, each a link to its list.
2. **Ranked lists with the reason shown.** Section 5 puts the best call first and says why (✓ ticked free, ★ priority, usual days).
3. **Color means one thing.** Green: good or ready. Amber: ask. Red: act now (Not assigned, Phone missing, None free, Overdue). Grey: done or booked.
4. **Gaps are written, not left blank.** "Phone missing", "· check number", "Not assigned", "Ask which days they're free".
5. **Settings change behavior without code.** Weekly goal, overdue days, campaign dates and the team list sit in one block.
6. **Every number can be traced.** Each count has a hover note saying what it counts.

## 3. Gaps, by Home section

Each row: what Home has, what the app has today, and the gap.

| Home | The app today | Gap |
|---|---|---|
| **1 Signatures.** Total = With circulator + In field hands + Validated (from Shifts) + counts typed for outside sources (online, paid, estimates), with a dated history. This week against a weekly goal; Needed this week; By source. | Petition page: in hand from handoffs and checks, a gauge, a pace chart, week bars, top places. Stores `with_circulator` and `in_field_hands` but does not use them. No outside sources, no weekly goal, no "this week". | **The two totals disagree.** No three-stage split, no outside sources, no weekly goal or this-week number. |
| **2 To do today.** Counts: check in, new sign-ups, deliveries, signatures out, open spots (14 days), problems. Each links to its list. | Needs-you card: one item at a time, "Not now". Updates: a feed. | **No overview of all the day's jobs at once.** |
| **3 Who's out, 7 days.** Status per booking, Check in marked 2 days ahead. | Schedule 1/7/28 days with person words ("Booked. Has not answered the reminder yet"). | Close. A check-in mark in the 2-day window, and Confirmed per D4 (answered and sheets logged), are not visible as a mark. |
| **4 Open spots, 14 days.** ★ priorities first, ward, Spots open, Free that day count (✓ marked / usually free; red none). | 28-day calendar marks open shifts. Week plan: per-priority counts. Who fits: per shift, on Refill. | **No list of open spots across places ranked by priority, and no "how many could fill it".** Hard-to-fill spots can't be spotted. |
| **5 Volunteers to call.** One person per row, best open spot for them, ranked ✓ → ★ → usual days → unreachable → ask which days → booked. Phone missing, Email missing, bad phone in red. | People: contact-first by contact status (reminders, cancellations, next steps). Week plan: people free this week and not placed, first fitting priority shift (Availability only). | **No person-first list ranked by fit across all open spots.** No missing-contact or bad-phone flags on the list (short phone is a Problem only). |
| **6a Deliveries and pickups, 7 days.** Red Not assigned when no runner. | Plan a delivery or pickup with a runner; late runs; waiting requests. | A 7-day list of runs that flags requests with no runner. |
| **6b Signatures still with shift volunteers.** Shifts with signatures With circulator and no Retriever, longest first; red past the overdue setting. | Holders from handoffs, "held over 10 days" (fixed). | **Per-shift signatures not yet collected aren't tracked.** The 10-day rule is fixed in code. |
| **6c Every circulator's stage.** One line per circulator: Waiting to go out, Out, Pickup due, Back, With the Petition Keeper, Verified. | Who has sheets (holders), waiting requests. The export models the Keeper stage; no screen shows it. | **No stage board for the whole chain of custody.** |
| **Settings.** Goal, deadline, weekly goal, campaign dates, overdue days, team. | Goal and date (Settings), members. | Weekly goal, overdue days, campaign dates, team (runners) list. |
| **Problems.** Adds: more spots than the place wants, no Status, signed up but not on People, count change not recorded, missing contact. | Problems list from the reader. | Those checks. |

## 4. Plan

Three phases, cheapest and most visible first. Each phase is a separate plan and PR.

### Phase 1: the "who, when, where" screens (before Sunday's test if possible)

The app already has all the data for these. They're screens and queries only: no schema, no new workbook reads.

1. **Today board** (new top of the signed-in home, above the needs-you card). A row of count tiles, one per job, in pipeline order: Check in (2 days), New sign-ups, Open spots (14 days), Deliveries and pickups (7 days), Not assigned, Sheets out over the limit, Problems. A tile is red when the count needs action today, and grey at zero. Tapping a tile opens its list.
2. **Call list** (People, a new "Who to call" key, first). The inverse of `whoFits`: for each person, the best open spot in the next 14 days, using the same scoring (Availability 5, usual days 3, area 2, new 1), plus ★ priority as a tie-breaker. Groups and colors match Home section 5. Each row shows phone and email, or red Phone missing / Email missing / Check number. "+N more" expands the other spots, each with **Ask** (pencil in and write the message, as Refill does). One rule shared with Refill, so the two never disagree. People marked "Don't contact" (open PR #17, `person.do_not_contact`) are left out, as on Refill.
3. **Open spots board** (Schedule, a 14-day view). A grid: places down the side, days across, ★ priority rows first. Each cell shows open spots, shaded by how many people could fill it: dark green many ✓, light green usual days only, red nobody. Tap a cell for Who fits. This is the visual the sheet can't draw: where the hard gaps are this fortnight.
4. **Marks on the schedule:** Check in on bookings within 2 days; Confirmed only when D4 holds; red Not assigned on runs with no runner.

### Phase 2: one signature count (needs Dom's ruling first, see 5.1)

1. Use the three stages already stored on bookings: With circulator, In field hands, Validated. Show them as a stacked bar under the gauge, so the app's total and Home's total add up the same way.
2. Outside sources (online, paid, estimates): a small `signature_source` table with a dated history, the same rule as the Home data tab (only a change counts toward a week, never the starting point). Then either read the workbook's Home counts or type them in the app (5.2).
3. A weekly goal in Settings. The petition page adds a weekly-bars chart against the weekly-goal line, This week, Needed this week, and By source.
4. **Signatures still out** (6b): per shift, with circulator and no retriever, with days out against the overdue setting. **Ask a runner** sends it into the existing pickup errand.

### Phase 3: chain of custody and settings

1. **Stage board** for petition sheets: columns Waiting to go out → Out → Pickup due → Back → With the Petition Keeper → Verified, one card per stack (Sheet log row). Overdue and Not assigned in red. Drag or tap to move a card; each move is a handoff record, so the history stays.
2. **Settings:** overdue days (replacing the fixed 10), campaign dates, and the team list for runners.
3. **The missing Problems checks** from section 3.

### Later, only if wanted

- **Map** of the week's shifts by place, colored by fill, from place addresses or quadrants. Something the sheet can't do at all. It costs geocoding and a map library.
- **Time-of-day matching**, once "times they can do" is a choice, not free text. Home and the app both match by day today.

## 5. Decisions (Dom, 2026-12-04)

1. **Home's signature total is the truth.** The three Shifts stages plus the typed outside counts. The handoff view stays as detail ("sheets in hand").
2. **Outside counts come from the workbook while it is read:** the hidden Home data tab, which also carries Home's Settings (goal, deadline, weekly goal, campaign dates, overdue days) as formula columns. After the move they are typed in the app.
3. **The Today board sits at the top of the page the app opens on** (Schedule), above the needs-you card.
4. **All three phases now.** None of it changes booking or the scheduler. The stage board is read-only: a card opens the existing Plan a pickup or Log a handoff forms, so no new write path reaches the workbook.
5. **Glanceable, and built for follow-up.** Every list that names a person shows how to reach them (Call, Text, Email) and their last contact and next step, so Stuart can act from the screen. Missing or doubtful contact details are written in red, never left blank.

## 6. Out of scope

- Changing the workbook. Home stays as built. This plan only brings its strengths to the app.
- Automatic texts or emails (still a non-goal).
