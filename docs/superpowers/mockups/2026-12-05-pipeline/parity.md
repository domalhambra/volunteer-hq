# Parity: the Pipeline page

Mockup: `s/proposed-pipeline.html`, published as the artifact "Proposed: Pipeline page" (https://claude.ai/artifact/XNNxaRMi1HfxqX4Dh1Vhqv). Rules: `docs/mockup-parity.md`.

The stops were renamed and renumbered during the comment rounds. Anchors below use the current seven stops: 1 Volunteer signed up, 2 Volunteer assigned, 3 Sheets assigned to volunteer, 4 Volunteer committed and with sheets, 5 After action report, 6 Sheet return planned, 7 Signatures collected by campaign. Where a thread was placed on an older number, the row says so.

First parity check: 2026-12-06, below. Every thread has an answer from the mockup round, so none is an open question. A row reads `checked 2026-12-06` when the built screen matches, `differs (Dn)` when it does not, and `mocked` when the check has not reached it yet. Read 2026-12-06: 43 threads, 24 open, 19 resolved.

## Comment threads

| Thread | Open | Screen and anchor | What Dom asked | Mockup change | State |
|---|---|---|---|---|---|
| a04d7757 | open | Pipeline page, opening line | Make the first line an explanation of the Pipeline, not a row of counts. | First line explains the page in plain words with no numbers; counts stay on the stop keys. | checked 2026-12-06 |
| 5ace0b20 | resolved | Pipeline page, all stop keys | Make each stop key a dropdown with a summary of the people and sheets at that stop. | Each stop opens a dropdown: count, sheets, the three longest waits, "and N more", a key to the full stop; works without script. | built 2026-12-06 (D6); D3 with Dom |
| a56405b9 | resolved | Pipeline stop 1 key | Rename the stop to "Volunteer signed up". | Renamed on the stop and in the notes at the top. | checked 2026-12-06 |
| 6c211ec3 | resolved | Pipeline stop 1 dropdown, summary box | Point out records with missing data an organizer should fix. | Tan "To fix" box per stop with a Show link, and a gap tag on each person in the list (G7). | mocked |
| 4af3fe47 | resolved | Pipeline stop 2 key | Rename the stop to "Volunteer assigned". | Renamed everywhere the stop is named. | checked 2026-12-06 |
| f92de56a | resolved | Pipeline stop 2 list heading | Does "no sheets sorted" mean no sheets assigned to the volunteer? | Yes; heading, next step, the "Sheets are assigned" key and the schedule tag now say "assigned"; "sorted" is gone. | checked 2026-12-06 |
| 98da8a7d | open | Pipeline stop 2 key, next line | Change it to "Next: assign someone to give them sheets." | Reads that way on the key, the person page and in the plan's `STOPS` list. | built 2026-12-06 (D1) |
| 0e488c85 | resolved | Pipeline stop 2 dropdown, sheet need | Show the number of sheets needed more visually, without making everything red. | Sheet badge with a paper icon and a large number, color only on a thin left edge (G4). | built 2026-12-06 (P9) |
| e4dae98e | open | Pipeline stop 2 dropdown, Rowan's row | Why is a person at stop 2 already holding sheets to drop off? | Wording error; badge now reads "40 sheets needed, we drop them off" (G4). | built 2026-12-06 (P9) |
| 86913694 | open | Pipeline stop 2 dropdown, "we drop them off" | Where did the volunteer say we drop sheets off or they pick them up? | A line under each stop 2 row says who chose the answer and when, from sign-up or a phone call (spec 5.1, 5.2). | checked 2026-12-06 |
| 83af3186 | open | Pipeline stop 2 dropdown, shift date | Show the shift place next to the date, shortened if needed. | Place shows beside the date on stops 2 to 5, cut with "…" and full on hover (spec 10.1). | checked 2026-12-06 |
| dde3dc24 | resolved | Pipeline stop 2 list, sort order | Put priority shifts first, then the soonest. | Shifts at a priority place first with a ★, then soonest (G3). | checked 2026-12-06 |
| 99fd770d | resolved | Pipeline stop 2 list, Avery's row | Does Avery have signatures or sheets, and why log 20 sheets that already show green? | Tag "Says they have sheets", badge "their guess, not on the record", one-press "Yes, Avery has 20" key with Undo. | mocked |
| 4a6f5bc1 | resolved | Pipeline stop 3 key | Rename the stop to "Sheets assigned to volunteer". | Renamed on the stop, the Go to 3 key and the after-save line. | checked 2026-12-06 |
| e6221f07 | open | Pipeline stop 3 key, next line | Change it to "Next: volunteers have sheets, last check-in confirmation before they are fully committed". | Reads that way on the key and in the spec and plan. | built 2026-12-06 (D1) |
| 0417d4a3 | open | Pipeline stop 3 dropdown, giver badge | Use a different color for the people and groups who deliver sheets. | Graphite circles with white initials for runners, partners and the office (G9). | mocked |
| a8acf896 | open | Pipeline stop 3 list, Avery's row | The row is an odd way to show a person who already has sheets. | No giver badge or bar; green "Has their own sheets" and "Nobody needs to bring them"; heading reworded (G9). | mocked |
| d75f6d88 | resolved | Pipeline stop 4 key | Rename the stop to "Volunteer confirmed with sheets". | Renamed; later replaced by 4d35fdba. | mocked |
| 4d35fdba | resolved | Pipeline stop 4 key | Rename the stop to "Volunteer committed and with sheets". | Renamed on the stop. | checked 2026-12-06 |
| c69b68e2 | open | Pipeline stop 4 key, next line | Change it to "Next: they're going to the shift; we need their after-shift report and a person assigned to pick their sheets up". | Reads that way on the key and in the spec and plan. | built 2026-12-06 (D1) |
| 06622c4f | resolved | Pipeline stop key, old stop 5 | Rename the stop to "Volunteer at event". | Renamed on the stop. | mocked |
| 3a38970f | resolved | Pipeline stop 5 key (old stop 6) | Rename the stop to "After action: Volunteer signature collection report". | Renamed; each count moved under its numbered disc so the counts line up. | checked 2026-12-06 |
| 0df15c95 | open | Pipeline stop 5 key, next line | Change it to "Next: we need to have a final confirmation of how the sheets are coming back to the campaign". | Reads that way on the key and in the spec and plan; the key row grew taller. | built 2026-12-06 (D1) |
| afa2f484 | open | Pipeline stop 5 dropdown, "Will hand off at a pickup" | Add buttons to assign a person or group to pick the sheets up. | Rows with nobody named get a red "?" and a "Choose who picks up" or "Choose who drops them off" key (G10). | checked 2026-12-06 |
| 7fb1df8f | resolved | Pipeline stop keys, before the last stop | Add a stop for planning how the sheets come back. | New stop "Sheet return planned", now stop 6. | checked 2026-12-06 |
| 39f21a07 | open | Pipeline stop 6 key, next line | Change it to "Next: confirm our sheet collectors received the sheets, and coming back to the campaign now." | Reads "...and they are coming back to the campaign now" in the mockup, spec and plan. | built 2026-12-06 (D1) |
| 87c56f04 | open | Pipeline stop 6 dropdown, collector line | Make the person collecting the sheets more visible. | Collector shows as a badge with initials and a bold name; no collector shows a red dashed "?" (G9). | mocked |
| c7b74175 | open | Pipeline stop 6 dropdown, Jordan's pickup row | How was a pickup time set with no runner? Stop 6 must mean a named person takes the sheets. | Stop 6 now needs a named collector; drop spots get "Who takes sheets here" in Settings; Jordan moved back to stop 5 (S10 replaces S9). | differs (B1) |
| 24cf6f17 | resolved | Pipeline stop 7 key | Rename the stop to "Signatures collected by campaign". | Renamed on the stop and in the notes at the top. | checked 2026-12-06 |
| b18a1ca7 | open | Pipeline stop 7 dropdown, "Ready to book again" | Does booking a person again take them off this list? | Yes; a line in the stop 7 dropdown says they go back to stop 2, or drop off the line after 14 days. | mocked |
| 62068ac3 | open | Plan the drop-off pop-up, from the stop 2 list key | What does "Plan the drop-off" look like? Job buttons should open pop-ups, not new pages. | Picture of the filled plan form added; every job button opens its form in a pop-up over the Pipeline (G15). | checked 2026-12-06 |
| f82a5a6b | resolved | Plan the drop-off pop-up, Who goes? | Do we already mark circulators who can bring sheets? Show where each one is in town. | Map of the four parts of town and runner rows nearest first, with part of town, sheets in hand and runs this week (G5). | differs (P1) |
| 6be99818 | resolved | Plan the drop-off pop-up, When? | Remind the reader when the shift is, so they do not scroll back up. | Note with the shift date, time and place; each date says how it sits against the shift. | differs (P2) |
| fbe3b94e | resolved | Plan the drop-off pop-up, Does the runner know yet? | Is the message for Alex? Runners' own links should show where they can help move sheets. | The message carries Alex's link; new frame for Alex's runner link with Your runs and Sheets to move near you (G6). | mocked |
| 20377144 | open | When two counts differ card, "Alex's 5 is right" | What happens when we click these options? | Two "after" panels: the chosen count with who and when, Undo, and "A different number" asking for the count (G13). | differs (P6) |
| 6f8b42c5 | open | Alex's runner link, frame heading | A runner can also volunteer, so a runner or organizer just gets more sections on one link. | Frame is "one link, more sections", with a key of sections per role and Your shifts on Alex's link (G16). | built 2026-12-06 (P5) |
| 07930017 | open | Alex's runner link, Your runs frame | What is this missing for runner and delivery work? | Added What you're carrying, stock per run, a count on Done with the two-counts card, Rowan's "I got them", and the "I can't do it" rule (G11 to G14, S11; cancellations logged as Q17). | checked 2026-12-06 |
| a6b23bd7 | open | Alex's runner link, What you're carrying | Rename "campaign office" to Petition Keeper. | Petition Keeper is the role of the person taking sheets at a drop spot, Dana in the mockup (G17). | mocked |
| 87510607 | open | Alex's runner link, Your runs, "Done: I delivered them" | Why isn't this key highlighted? | Only the next run due gets the filled key; the row now says "Tomorrow, Thu Dec 10" and a note explains the rule. | mocked |
| 07487514 | open | Alex's runner link, Your runs heading | Make section headings easier to find. | Each section heading has a tinted band with a thick left edge and more space above; same on Rowan's link. | checked 2026-12-06 |
| 7e9db8ca | open | Alex's runner link, Sheets to move near you, run row | Add "Recommend someone else", a pop-up that sends a suggested person to Updates and the Pipeline. | Key and pop-up added; Updates item and a note on the Pipeline row; new frame under Alex's link (G18). | differs (P7) |
| 8a360375 | open | Rowan's volunteer link, Your sheets for Saturday, "They haven't come" | What happens when we click this? | "After" frame with Rowan's thanks message, a red Updates item, and a note on Alex's run (G14). | mocked |
| 32cc02f9 | resolved | The same marker, on the screens you already use | I don't understand this section. | Rewritten as cards for five existing pages, each "Now" beside "With this change" with one line on why. | checked 2026-12-06 |

## Parity check, 2026-12-06

Built screen: `/pipeline` in the local preview (`VHQ_DEV=crowd`, a moved group, made-up data), at 1280px and at a 375px phone. Mockup: `s/proposed-pipeline.html` served locally at the same widths. Neither page scrolls sideways at 375px.

**Matches.** The opening line, the seven stop names and their order, the disc, count, red line and next line on each key, the pressed key for the open stop, the open stop's heading and sort note (priority places with ★, then soonest), place beside the date, the "When a row is done" line with its Go to key, and the loop line from 7 back to 2. The stop 7 dropdown's 14-day line (thread b18a1ca7) was not seen, so that thread stays `mocked`.

**Differences, for Dom.** The mockup decides layout and clicks; the spec decides words.

| # | Where | Mockup | Built | Proposed |
|---|---|---|---|---|
| D1 | Every stop key, the next line | "Next: give them a spot", lowercase after the colon, as Dom wrote the threads | "Next: Give them a spot" (`STOPS` in `src/lib/schedule/pipeline.ts`) | Build follows the mockup: lowercase. Built 2026-12-06: every next line in `STOPS` and the petition-off list is lowercase; the person page prints it as is. |
| D2 | Red line on keys 1, 2, 3 and 5 | The reason: "5 not called in 3 days", "3 shift soon, no sheets", "1 handoff overdue", "2 no report after 2 days" and "2 nobody to collect yet" | "N waited too long", which is spec line 542 | Fixed 2026-12-06 (Dom chose it): the spec now takes the reasons, one line each with its count. |
| D3 | An open stop's dropdown, 1280px | Opens under its key | Floats over the loop line and the heading below it | Build follows the mockup: the dropdown pushes the content down. Not built 2026-12-06: the mockup's panel floats too (`.pl-panel` is `position:absolute`, and at 1280px stop 1's open panel covers the loop line and the heading). Build and mockup match; pushing the content down would differ from the mockup. For Dom. |
| D4 | The loop marker | A small "1 ← 2" bracket above the key row | Only the "From 7, back to 2" line below the row | Build adds the bracket, or Dom accepts the line alone. Not built 2026-12-06: the "1" and "2" above the key row are the mockup's proposal markers (`.pv-mark`, "Proposal 1" and "Proposal 2", linking to its legend), not part of the screen. The loop is the "From 7, back to 2" line, which the build has. For Dom to close. |
| D5 | Which stop is open on arrival | Stop 2 pressed | Stop 5 open, in this data | May follow the data, not the layout; not traced. Accept unless Dom wants a fixed first stop. |
| D6 | Each key's toggle | "Who is here" with a caret; on a phone the count sits at the right end of the title row | A caret alone; on a phone the count sits before the title | Build follows the mockup on both. Built 2026-12-06: each key ends in "Who is here" with a caret that turns up when open (the shared summary chevron and bold are off the key); on a phone the count sits at the right end of the title row, and the lines under it line up with the name. |
| D7 | Job keys from an open stop (thread 62068ac3, G15) | The job's form opens in a pop-up over the Pipeline | "Write the report ask" opens the Messages page, with Back | Fixed 2026-12-06 (Dom chose it): two bugs kept every job from opening over the page. The router took the click first, and the dialog's page list matched no file. Now the report ask opens over the Pipeline; I sent it saves, closes, and the row changes in place. |
| D8 | After opening a stop 5 job | (not in the mockup) | Messages shows "Next in the pipeline: 4 Volunteer committed and with sheets", pointing back a stop, and "Nothing waiting to send." above the message it shows | Fixed 2026-12-06: the line follows the message (a report ask points to 6, a sheets ask or Setup form to 3), and a single message no longer says how many are waiting. |

**Not checked with this data.** Stop 1 had nobody, so its "To fix before you call" box was not seen on screen; the code has it (`FIX_LEAD` in `src/lib/server/app/pipeline.ts`).

**Not reached in the first pass:** the pop-ups and links. They are checked in part 2, below.

**Questions still with Dom from the mockup round:** c69b68e2 (a Choose who picks up key on stop 4), a6b23bd7 (Petition Keeper as the person or the place), 0417d4a3 (graphite for giver badges), 39f21a07 ("they are" against Dom's exact words), and 07930017 (cancellations, logged as Q17).

## Parity check, part 2: pop-ups, links and existing pages, 2026-12-06

Built screens in the local preview (`VHQ_DEV=crowd`, moved, made-up data), after the D2, D7 and D8 fixes (366055a). To reach each screen, one made-up case was set up through the app: Skyler asked for a drop-off of 40 sheets; one runner said "I can't do it"; another recommended Alex; Alex was named; Blake's report (6 sheets) was entered with a pickup; Alex marked it Done with 5.

**Matches.**
- The drop-off and pickup jobs open in the pop-up. Saving a plan with "Just save" shows "Skyler moved to 3 Sheets assigned to volunteer… Go to 3", as the mockup's after-save card does.
- The runner link has one link with more sections: What you're carrying, Your runs (with the stock line, a count on Done, Got it and I can't do it) and Sheets to move near you (parts of town, street only until taken, I'll take it, Recommend someone else). The section headings have the tinted band. I can't do it puts the run back on the open list.
- The volunteer's link shows "Your sheets for Thursday" with the giver badge and I got them. They haven't come stays hidden until the run's date, as the mockup says.
- On the Pipeline, stop 2's told line, stop 5's red "?" with "No runner yet" and Choose who picks up, the "A recommends Alex" note, and stop 3's giver badge with Assigned, On the way and In hand all match.
- The two-counts card shows both counts and the three keys, and Alex's 5 is right saves with Undo.
- On existing pages: the disc and tag on People, the seven-bar strip and next step on the person page, the sheet tag on Schedule rows, and the Today line "82 people have waited too long somewhere on the line. Open the pipeline" all match.

**Differences, for Dom.**

| # | Where | Mockup | Built | Proposed |
|---|---|---|---|---|
| P1 | Plan the drop-off, Who goes? (f82a5a6b) | Runners only, nearest first, each with part of town, sheets in hand and runs this week, plus a small map | Every runner as a plain radio; only the first says "covers that part of town"; no map, stock or runs | Build follows the mockup. It is the part of the form that picks the right runner. **Built 2026-12-06:** runners nearest first with part of town, blank sheets and runs this week, and the map of the four parts. |
| P2 | Plan the drop-off, When? (6be99818) | A note with the shift's date, time and place, and each date says how it sits against the shift | Plain dates; the heading line says only "Asked for 40 sheets today" | Build follows the mockup. **Built 2026-12-06:** a note with the shift's day, time and place, and each date says how it sits against the shift. |
| P3 | Plan the drop-off, the key's name | "Plan the drop-off" | "Choose who drops them off" (spec G10) | Spec words win; accept. |
| P4 | After "No. Save and write the message", then I sent it | The move line, "Rowan moved to 3…" | "Marked sent. It is written on the person's contact history." | Build adds the move line after I sent it. **Built 2026-12-06:** I sent it after the plan's message shows the same move line as Just save. |
| P5 | Runner link, order (6f8b42c5) | Carrying, runs, sheets to move, then Your shifts | Your shifts first | Accept, or build follows the mockup. Built 2026-12-06: a runner's link reads What you're carrying, Your runs, Sheets to move near you, then Your shifts and Your sheets. The report prompt stays at the top. |
| P6 | Two counts, after a choice (20377144) | "5 sheets, Alex's count, chosen by you Wed Dec 9, 6:40 pm" and "Until you choose, totals use the lower count" | "5 sheets, chosen chosen by you Dec 6.": a doubled word (`chosenLine` in `sheetCounts.ts`), no whose count, no time, no lower-count line | Bug: fix the words to the mockup's. Fixed 2026-12-06: the badge is the count alone, then "Alex's count, chosen by you Wed Dec 9, 6:40 pm." (`chosenLine`); before a choice the card says "Until you choose, totals use the lower count, 5." A different number reads "a different number, chosen by you…". |
| P7 | Recommend someone else (7e9db8ca) | A pop-up; an Updates item with Make Morgan the runner, Call Morgan and Not now; Choose who picks lists Morgan first, "recommended by Alex" | Opens inline under the run; Updates shows it only as a history line with Undo; the plan form does not list the recommended runner first | Build follows the mockup. Without the Updates keys the recommendation is easy to miss. **Built 2026-12-06:** a pop-up over the runner link; the Updates item's three keys; the recommended runner first, "recommended by Alex", on Choose who picks up and the plan form. |
| P8 | People list | A key that fixes the gap from the list ("Plan it") | The disc and tag only; the list keeps its own keys (a test holds this) | Accept: the tag already links to the person. |
| P9 | Stop 2 rows, sheet badge (0e488c85, e4dae98e) | "40 sheets needed, we drop them off" with a paper icon | No badge; the number shows only in the pop-up | Build follows the mockup. Built 2026-12-06: stop 2 rows, in the list, the dropdown and the later-shift fold, carry the badge (`SheetBadge.svelte`, words in `src/lib/schedule/sheetBadge.ts`): "40 sheets needed, we drop them off", "they pick them up", "they print their own", and for "Yes, I have sheets" "20 blank sheets their guess, not on the record" on a limonite edge. No count, no badge. |
| P10 | Runner link, carrying | Large number with a paper icon, "on the record" | A small tag, "0 blank sheets" | Build follows the mockup. Built 2026-12-06: each stack is the sheet badge, "60 blank sheets on the record" and "10 signed sheets from Blake, picked up Mon" on a graphite edge; the Petition Keeper line sits under them in an azurite note. A stock not counted yet still says so in words. |

**Likely bugs found on the way** (not parity, each worth a test):
- **B1.** After Choose who picks up saves a collector for Blake, the line says "Blake is still at 5… no pickup planned yet" (c7b74175). Fixed 2026-12-06 (Dom's ruling): the cause was that a pickup run carried no shift, so `pickupFor` matched it by date and Thursday's pickup, dated after Saturday, was never Thursday's. A pickup now names its shift and its drop-off when it is made (`sheet_run.booking_key`, `closes_run`), and old rows are linked by a one-time backfill where exactly one shift fits. The after-save line at stop 5 now names the row's own reason: with Saturday unreported, "Blake is still at 5…: not asked yet."
- **B2.** Once Alex is the runner, Skyler's Schedule row still says "Needs a drop-off", and stop 3 still says "A recommends Alex". Fixed 2026-12-06: a drop-off with its giver named reads "Sheets assigned", the words stop 3 already uses (`sheetTag`); the note shows only while the run is open with no runner, as the Updates item does (`recommendedFor`).
- **B3.** Done on a pickup says "Bring the signed sheets to the Petition Keeper", but the carrying note on the same page says "to your organizer" (a6b23bd7 is still a question).

**Not seen with this data:** stop 1's To fix box, stop 6's collector badge, Avery's "Yes, has 20", the own-sheets row, the filled-key rule on runs (87510607), They haven't come and its Updates item (it needs the run's date to pass), and whether the drop-off message carries the runner's link. Those threads stay `mocked`.

## Made-up cases for the final check

Seeded by `seedFinalCheckCases` in `src/lib/server/devCrowd.ts`, so nothing is set up by hand: start `VHQ_DEV=crowd npm run dev`, open `/pipeline?dev-move` once, then the addresses below. Every case person is a made-up Casewell. Dates count from the real today in the group's zone, so each case stays at its stop on any day. Add `&all=1` to a Pipeline address to list every row.

- **Stop 1, To fix before you call.** Tove (no part of town, not called in 3 days, late), Marlo (no phone or email), Ines (nothing missing). `/pipeline?stop=1`; `/pipeline?stop=1&fix=1` shows the two.
- **Stop 2, "Yes, Hollis has 20".** Hollis said "Yes, I have sheets", 20, on their own link. `/pipeline?stop=2&all=1`.
- **Stop 3, own sheets.** Pell has 15 of their own on the record: "Has their own sheets", no giver badge. `/pipeline?stop=3&all=1`.
- **Stop 6, a named collector.** Gale: Corin picks up in two days; the badge reads "Corin Casewell, runner, NW". `/pipeline?stop=6`.
- **Stop 5, no collector.** Hale: a pickup with a time and an address and nobody named, so the red "?" and "Choose who picks up". `/pipeline?stop=5&all=1`. Stop 6 cannot show a "?": a named collector is what puts a person there (S10).
- **A runner with several runs (87510607).** Corin's own link: three runs, and only the first, Fenn's drop-off tomorrow, has the filled Done. `/v/preview-link-for-a-made-up-runner-000000`.
- **They haven't come (8a360375).** Dell's drop-off to Bryn was due yesterday and is not done. Bryn's link shows "They haven't come": `/v/preview-link-for-a-made-up-volunteer-000001`. Updates already has "Bryn's 20 sheets haven't come"; after the press, What happened has the volunteer's line. On the Pipeline, Bryn is late at stop 3: `/pipeline?stop=3`.
- **The drop-off message (fbe3b94e).** Fenn asked for a drop-off of 30; Corin is named and does not know yet. `/petition/plan?run=00000000-0000-4000-8000-00000000ca01` shows the words for Corin, with Corin's own link.
- **Stop 7, book again (b18a1ca7).** Ivo's signatures came back five days ago and Ivo said it was worth going back: "Find Ivo a spot". `/pipeline?stop=7&all=1`.

Seen in the preview on 2026-12-06, with two findings for Dom:
- **B4.** "Yes, Hollis has 20" returns a server error: `/petition/giver` has a default action and a named one (`own`), which SvelteKit refuses. Every "Yes, ... has N" and "Yes, ... prints their own" key fails the same way. Fixed 2026-12-06: the page's actions are all named (`assign` and `own`), its form posts to `assign`, and a test fails on any page that mixes a default action with named ones (`tests/routes/namedActions.test.ts`).
- **B5.** The drop-off message prints the address twice ("14 Sample St NW 14 Sample St NW") when the run's place is the person's home address, which is what a drop-off answer writes. Fixed 2026-12-06: when the run's place and the address hold one another, the message says the longer once (`runnerRequest` in `src/lib/schedule/messages.ts`).

## Final parity check, 2026-12-06, 1280px

Built screen: `/pipeline` and the screens its jobs open, in the local preview (`VHQ_DEV=crowd`, `/pipeline?dev-move` once, the made-up cases from `seedFinalCheckCases`), at 1280 by 900, at commit 60be34b. Mockup: `s/proposed-pipeline.html` served locally at 1280 by 900. Each job was done by clicking, and the clicks were counted. The phone width (390px) is a separate check.

**D3 and D4: the part-1 rows were wrong.** The visuals agent is right on both counts.
- D3: the mockup's open dropdown floats too. `.pl-panel` is `position:absolute` above the phone breakpoint. At 1280px, stop 1's open panel runs from y 1199 to 1779, over the loop line (y 1201 to 1233) and the stop 2 heading (y 1288). The built panel is also `position:absolute`. They match, so the part-1 "Built" column described a difference that is not there.
- D4: the "1" and "2" above the key row are `<a class="pv-mark" href="#pv-legend" title="Proposal 1">` and "Proposal 2". They are proposal markers, not a loop bracket. The loop is the "From 7, back to 2" line, which the build has.
- One real difference sits under D3, listed as W1 below: the build opens the current stop's dropdown on every arrival (`open={s.n === data.stop}`). The mockup presses the current stop (2) and leaves its dropdown closed. Stop 1's open dropdown there is a demonstration.

**Threads now `checked 2026-12-06` at 1280px:**
- 98da8a7d, e6221f07, c69b68e2, 0df15c95, 39f21a07: all seven next lines match the mockup word for word (D1). 39f21a07 still has Dom's open question about "they are", but the build and the mockup agree.
- 0e488c85, e4dae98e: the stop 2 sheet badge, "25 sheets needed, we drop them off" (P9).
- 99fd770d: Hollis's row has the tag, the "their guess, not on the record" badge, and "Yes, Hollis has 20". That is one click, with Undo, and B4 is fixed. One gap remains, W7.
- 0417d4a3: on the stop 3 list, giver badges are graphite circles with white initials.
- d75f6d88: replaced by 4d35fdba, which was checked earlier.
- 06622c4f: replaced by 3a38970f, which was checked earlier.
- c7b74175: Gale is at stop 6 with Corin named, and Hale is at stop 5 with "?" and "Choose who picks up" (B1, S10).
- f82a5a6b: the plan form lists runners nearest first, with part of town, sheets in hand, runs this week and the map (P1). The pickup form does not, W10.
- fbe3b94e: Fenn's drop-off message carries Corin's own link, and the address prints once (B5).
- 6f8b42c5: the runner link reads What you're carrying, Your runs, Sheets to move near you, then shifts (P5).

**Threads that still differ:** 5ace0b20 (W2 to W4), 6c211ec3 (W5), a8acf896 (W8), 87c56f04 (W3), b18a1ca7 (W12, B12), 6be99818 (W11), 20377144 (W14), a6b23bd7 (B3), 87510607 (W15), 7e9db8ca (B10), 8a360375 (W16, B6) and 62068ac3 (B7). Every other open thread stays in its earlier state.

**Clicks.** Counts are from the first click on the row's key to the saved result.

| Job | Clicks, mockup | Clicks, built | Note |
|---|---|---|---|
| "Yes, Hollis has 20" | 1 | 1 | Matches. |
| Choose who drops them off, Just save | 3 | 3 | Matches. Sol moved to 3. |
| Plan, Save and write the message, then I sent it | 3 or more | 4 | 4 counts entering the sheet number, which the mockup fills from the answer. Shows "Skyler moved to 3", as P4 says. |
| Find Ivo a spot, then Book | 3 | 4 | B7 adds the extra Close. |
| Recommend someone else, Send | 3 | 3 | Matches. |
| Alex's 5 is right (here Corin's) | 1 | 1 | Matches. |

**Remaining differences:**

| # | Where | Mockup | Built | Proposed |
|---|---|---|---|---|
| W1 | Pipeline on arrival | The current stop is pressed and its dropdown is closed, so the list under it is clear | The current stop's dropdown opens on every load and covers the list heading and first rows | Dom's call. The lean is to fix it: the list below already shows that stop, so opening the dropdown too adds nothing. Fixed 2026-12-06: every dropdown starts closed; only an opened key shows its panel. |
| W2 | Key state while another stop's dropdown is open | The open key stays raised, with an azurite border and an azurite inset ring. The current stop is the only sunk key. | The open key is sunk with a grey border (the shared `details[open]` style), so two keys look pressed | Fix to the mockup. Fixed 2026-12-06: an open key stays raised with the azurite ring; only the current stop is sunk. |
| W3 | Dropdown rows, stops 3, 5, 6 (5ace0b20, 87c56f04) | Stop 3 rows carry the giver badge. Stop 5 rows carry "?" Nobody to pick up yet and a Choose who picks up key. Stop 6 rows carry the collector badge and a line such as "Alex picks up Wed Dec 9, 6 sheets". Stop 2 rows carry their job key. | Name, date and place, and a wait only. No badges and no row keys in any dropdown. | Fix to the mockup. Fixed 2026-12-06 for stops 3, 5 and 6 (M3 to M5); stop 2 rows already carried their key. |
| W4 | Dropdown wording | Stop 1 rows say "signed up Mon Nov 30" and "Not called, 5 days". The more line is "and 10 more, longest wait first". The sheets line starts "Sheets:", for example "290 in hand, 90 on the way". The stop 5 summary is "6 owe a report, 7 have reported…". | "4 days, late". "and 7 more". "90 sheets assigned, 45 already in hand." "88 people". | Spec words. Dom's call. |
| W5 | To fix box (6c211ec3) | A bold heading line, the counts under it, and a bold Show the 3 on its own line | One run-on line, with an inline Show the 2 | Fix to the mockup. Fixed 2026-12-06: heading, reasons and Show the N on their own lines. |
| W6 | Loop line | ↺ arrow, "5 people to book again" as a link, 15px grey, indented to run from under stop 2 to under stop 7 | No arrow, no link, 18px, full width | Fix the arrow, the link and the indent. The 18px follows the repo's type floor: accept. Fixed 2026-12-06: ↺ arrow, the count as a link to 7, indented from under 2 to under 7 (flush at narrow widths). |
| W7 | After "Yes, Hollis has 20" and after every save over the Pipeline | The row updates in place, and the line says where the person went ("…moved to 3 … Go to 3") | The page reloads to the top, `&all=1` is dropped, and the stop dropdown reopens. "Saved. Hollis has 20 sheets of their own." gives no move line. | Fix: keep the scroll and `all`, and add the move line to the one-press keys. Fixed 2026-12-06: every row key saves in place, keeps `&all=1` and the scroll, focuses the row, and shows "…moved to N… Go to N" where the row was; "Yes, X has N" names the move. |
| W8 | Stop 3 own-sheets row (a8acf896) | Sheet badge with a paper icon. "Nobody needs to bring them" in green bold where the progress bar sits. "Check in Thu Dec 10." | A plain green-edged tag "15 blank sheets, on the record". "Nobody needs to bring them" in plain text under it. No check-in date. | Fix to the mockup. Fixed 2026-12-06: green-edged sheet badge, "Nobody needs to bring them" green bold, "Check in" two days before the shift. |
| W9 | Stop 3 rows in general | The sheet badge "30 sheets drop Tue Dec 8". Sort is late handoffs first, then soonest. The heading is "14 people have their sheets coming or in hand". | Plain text "20 sheets, Sat Dec 5". Priority ★ first, so a late handoff sits under on-time priority rows. "…have someone assigned to bring their sheets". Skyler's row has no sheets and date line at all. | Badge and sort: fix to the mockup. Heading: spec words. Badge and sort fixed 2026-12-06: "20 sheets drop Sat Dec 5" badge, late handoffs first, then the soonest shift. Heading left to the spec pass. |
| W10 | Choose who picks up form (`/petition/collector`) | The same plan form as Plan the drop-off: runners nearest first, map, stock, runs | Inline radios that wrap. Accounts listed by role ("organizer", "viewer"). "Jordan Lee" twice. Seven say "covers that part of town" without naming it. No order, map, stock or runs. | Fix: reuse the plan form's runner list (P1). Fixed 2026-12-06: Choose who picks up shows the plan form's runner list (`RunnerPicker.svelte`): runners only, each person once, nearest first, recommended first, with the map. |
| W11 | Plan form, When? note (6be99818) | One sentence: "Rowan's shift: Sat Dec 12, 10 am · Fixture Park. Rowan asked…" | It breaks after the time, and the place starts its own line with "· " | Fix the wrap. |
| W12 | Stop 7 (b18a1ca7) | "Booking a new shift takes a person off this list and back to 2… Anyone not booked again within 14 days leaves the line." | The line is missing from the dropdown and the list. Booking again does move Ivo to 2 (checked). | Fix: add the line. See also B12. Fixed 2026-12-06: the book-again line and the leave-the-line sentence are in the stop 7 dropdown; the days come from `LATE.STOP7_DAYS`, which the 14-day rule (B12) sets. |
| W13 | Pop-up content | Only the form, with the job's name in the bar | The page's own back link ("Back to the schedule", "Back to who has sheets", "Back") and its H1 repeat inside the pop-up | Fix: hide the page chrome in the pop-up. Fixed 2026-12-06: inside the pop-up the page's Back link and H1 are hidden (`JobDialog.svelte`). |
| W14 | Two counts card (20377144) | Heading "Shay's sheets from Saturday: two counts" | No heading. The after-choice line matches, and so does Undo. | Fix: add the heading. |
| W15 | Runner link, run rows (87510607) | "Tomorrow, Thu Dec 10 · Drop 40 sheets with Rowan". Keys "Done: I delivered them" and "Done: I have them". | Title "Drop off 30 sheets to Fenn Casewell", date line "Mon Dec 7· 14 Sample St NW" with no Today or Tomorrow, key "Done". The filled-key rule matches. | Fix the date words. The key words are the spec's: Dom's call. |
| W16 | They haven't come (8a360375) | "Thanks, we told your organizer. Alex was due Thu Dec 10. Someone will be in touch before your shift." The Updates item adds "Rowan's shift is Sat Dec 12." | "Thanks, we told your organizer." only, shown twice (top and in the section). The Updates item has no shift line. Bryn's Your sheets sits under Your shifts, where the mockup puts it above. | Fix to the mockup. |
| W17 | Stop key type and disc | Disc 40px. Next, red and Who is here lines at 15px. | Disc 31px. Those lines at 18px. | Disc: fix. Type: the repo's 18px floor: accept. |
| W18 | Hale's row at stop 5 | Jordan's row: "Reported. Asked for a pickup Tue Dec 8 after 5, 12 sheets" | Hale's pickup time, address and sheet count are not on the row, only "Nobody to pick up yet" | Fix to the mockup. |

**Bugs:**
- **B3, still open.** Reproduce: on Corin's link, `/v/preview-link-for-a-made-up-runner-000000`, enter 5 on Gale's pickup and press Done. The top line says "Bring the signed sheets to the Petition Keeper". The carrying note under it says "Bring the 5 signed sheets to your organizer by Wed Dec 16".
- **B6. The Updates stop disc shows the wrong person.** Reproduce: on Bryn's link, `/v/preview-link-for-a-made-up-volunteer-000001`, press They haven't come, then open `/updates`. "Bryn's 20 sheets haven't come" carries the disc "Stop 1, Volunteer signed up", but Bryn is at stop 3. The same happens on "Corin recommends Zoë Ångström for Sol's delivery", which shows 5 for someone at stop 2 or 3. Cause: `needPerson` in `src/lib/server/app/pipeline.ts` takes the first `/people/<key>` href, and the first action is "Call Dell" or "Call Zoë", so the disc is the runner's stop. Fixed 2026-12-06: each Updates item carries the person it is about (`NeedItem.person`), and `needPerson` reads it before any href.
- **B7. Find a spot breaks in the pop-up.** Reproduce: `/pipeline?stop=7&all=1`, then Find Ivo a spot, then click any spot. The page behind the pop-up goes to the full `/book` page, and the pop-up still shows the list. Close leaves you on `/book`, not the Pipeline. The same applies to every "Find X a spot" key. Fixed 2026-12-06: inside an open job, any link to a job page loads in the pop-up, marked or not (`jobClick` in `jobLink.ts`); Close returns to the Pipeline.
- **B8.** `/pipeline?stop=6` shows "Open stop 6: all 1 people". Source: `+page.svelte` line 119. Fixed 2026-12-06: "Open stop 6: the 1 person" and "See the 1 person below".
- **B9. Raw ISO dates.** On Choose who picks up for Hale, the line reads "…Pick up at 18 Sample St NE. 2026-12-07.". On Gale's person page, Last report reads "Way back: pick up from 17 Sample St NW 2026-12-08.". Fixed 2026-12-06: a dated way back reads "on Tue Dec 8" (`whenPhrase` in `dates.ts`).
- **B10. Missing spaces.** On the runner link, run dates print as "Mon Dec 7· 14 Sample St NW" and "Fri Dec 11· 25 sheets". On Choose who drops them off for Sol, after a recommendation, the name prints as "Zoë Ångströmrecommended by Corin".
- **B11. The tab title is wrong after a save.** Reproduce: Choose who drops them off from `/pipeline?stop=2`, then Save. The Pipeline shows, but the tab title stays "Plan a delivery or pickup | Volunteer HQ". Fixed 2026-12-06: the pop-up holds the tab title when it opens and puts it back when it closes (`holdTitle`).
- **B12. Stop 7 ignores the 14-day rule.** `/pipeline?stop=7&all=1` lists Uma Mockett at "Here 17 days". Fixed 2026-12-06: `LATE.STOP7_DAYS` was 30, not 14; it is 14 now (Dom), so 15 and 17 days leave. Booking again still sends a person to 2.
- **Questions, not yet bugs.** At stop 3 (`/pipeline?stop=3&all=1`), Arden, Dakota, Sage and others show "Has sheets, not confirmed" with "? No runner yet", although stop 3 means someone named brings the sheets. After Ivo was booked again, the stop 7 dropdown reads "0 sheets back, 129 signatures in.", which is signatures with no sheets. Stop 3 part fixed 2026-12-06 (Dom's ruling): with sheets in hand the row shows a neutral "Sheets in hand, X has them"; the red "?" stays only while sheets are not in hand. Stop 7 part fixed 2026-12-06: the sheets part shows only when sheets were counted back, and a booking's signatures add its three stages as Home's total does.

**Not seen at 1280 with this data:** stop 2's To fix box (no stop 2 row has a gap), a write-in recommendation, and the Petition Keeper line with a keeper set in Settings.

## Final parity check, 2026-12-06, 390px

Built screens in the local preview (`VHQ_DEV=crowd`, moved, made-up data) at 390px beside the mockup. No page scrolls sideways (`scrollWidth` 390 on every Pipeline address, Updates, both links and all four pop-ups). Every pop-up fills the screen, keeps focus inside and closes on Escape, returning focus to its key. Body text is 18px or more; 15px remains on badge initials, map labels, section tags and the volunteer link's filter labels.

**Differences.**

| # | Where | Mockup | Built | Proposed |
|---|---|---|---|---|
| M1 | Stop 1 dropdown, To fix box | Bold heading, reasons, bold "Show the 3" on their own lines | One run-on paragraph | Fix (same as W-list) Fixed 2026-12-06. |
| M2 | Dropdown rows, stops 1 and 5 | "signed up Mon Nov 30" and a red reason, "Not called, 5 days" | "4 days, late" in grey bold | Fix Fixed 2026-12-06: "signed up" date and "Not called, N days", red when late. |
| M3 | Stop 3 dropdown rows | Giver badge, "Late: due…, 30 sheets" | Date and wait only | Fix Fixed 2026-12-06. |
| M4 | Stop 6 dropdown rows | Collector badge, "Alex picks up Wed Dec 9, 6 sheets" | Date and wait only | Fix Fixed 2026-12-06. |
| M5 | Stop 5 dropdown | "13 people: 6 owe a report, 7 have reported…", rows with "?" and Choose who picks up | A count only, no split, no keys | Fix Fixed 2026-12-06: the split, and the "?" rows show even behind older reports owed. |
| M6 | Stop 7 (b18a1ca7) | The book-again and 14-day line | Missing; people past 14 days still listed | Fix the line; the 14-day exit is Dom's call Exit fixed 2026-12-06: `LATE.STOP7_DAYS` was 30; it is 14 (Dom). The line itself is W12. Fixed 2026-12-06: the line, with the days from `LATE.STOP7_DAYS` (Dom accepted the 14-day exit). |
| M7 | Stop 3 rows | Sheet badge with the drop date; red late reason under the bar; key on the right | Status tag and plain text; grey reason at top; key on the left | Fix Fixed 2026-12-06: badge with the drop date, red "Late: due …" under the bar, key on the right. |
| M8 | Stop 3, own sheets | Badge with a green edge; "Nobody needs to bring them" green bold | Green pill; plain text | Fix Fixed 2026-12-06 (see W8). |
| M9 | Stop 3 sort note | "Late handoffs first, then the soonest shift" | The generic note; a late row is not first | Fix Fixed 2026-12-06: the sort and the note now agree. |
| M10 | Stop 1 sort note | Longest wait first | The priority-place note, for people with no shift | Fix the words Fixed 2026-12-06: longest wait first, and the note says so. |
| M11 | Stop rows, shift date | Date and time, "Mon Dec 14, 10 am · …" | No time | Fix Fixed 2026-12-06: "Sat Dec 12, 10 am · place". |
| M12 | Choose who picks up | The plan form's runner cards, recommended first | Plain radios; lists organizer and viewer accounts; one name twice; no map, stock or runs | Fix. Fixed 2026-12-06: the shared runner list, as W10. |
| M13 | Runner link, runs | "Tomorrow, Thu Dec 10"; "Done: I delivered them", "Done: I have them" | No Today or Tomorrow; "Done" | Fix the day words; key words are Dom's call |
| M14 | Runner link, Sheets to move | "NE · near you", "For a shift Sat Dec 12", stock warning | None; a run asks for more than the runner holds with no warning | Fix |
| M15 | Recommend someone else | First runner chosen; Send is the filled key | Nothing chosen; Send outlined | Fix |
| M16 | Volunteer link, Your sheets | Above Your shifts, banded heading, "Dell brings them", sheet badge, "They haven't come" as a link | Below shifts, plain heading, plain box, a second key | Fix order, band and badge; link or key is Dom's call |
| M17 | After They haven't come | One thank-you with the giver and date | The thank-you printed twice; the page jumps to the top | Fix |

**Bugs** (numbered after the 1280px list; the 390px check also found the 1280px list's raw dates and tab title):
- **B13.** A drop-off asked on a volunteer's own link never reaches the Pipeline. Steps: Avery's link, take a spot, choose Please drop some off, 40 sheets. Avery's link says "Needs a drop-off"; the person page says "Sheets delivered"; the Pipeline shows Avery only at 5, not at 2; the run does reach the runner's list.
- **B14.** Recommend someone else: "Their name" and "Anything your organizer should know" have no `type`, so they render at 13.3px and 22px tall.
- **B15.** The volunteer's shift card still says "Needs a drop-off… by Tuesday" after a runner is named and after I got them (B2's fix, missing on the volunteer's link).
- **B16.** The report ask says "Thank you for going to … today." for a shift three days earlier. Fixed 2026-12-06: "today" only for today's shift, else "on Thursday", or "on Dec 4" past a week.
- **B17.** The volunteer's drop-off form radios are named "home" and "other" to a screen reader.

**Smaller:** curly quotes on "Yes, I have sheets"; Bryn's Updates item lacks "Bryn's shift is…"; ", 1 person there." wraps alone after the report ask's link at 390px (fixed 2026-12-06: it stays with its link, `NextStop.svelte`); job keys drop `&all=1` from `from` (fixed 2026-12-06: `keyFrom` sets it on every row key).
