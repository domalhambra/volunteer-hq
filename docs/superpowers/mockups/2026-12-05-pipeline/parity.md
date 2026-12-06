# Parity: the Pipeline page

Mockup: `s/proposed-pipeline.html`, published as the artifact "Proposed: Pipeline page" (https://claude.ai/artifact/XNNxaRMi1HfxqX4Dh1Vhqv). Rules: `docs/mockup-parity.md`.

The stops were renamed and renumbered during the comment rounds. Anchors below use the current seven stops: 1 Volunteer signed up, 2 Volunteer assigned, 3 Sheets assigned to volunteer, 4 Volunteer committed and with sheets, 5 After action report, 6 Sheet return planned, 7 Signatures collected by campaign. Where a thread was placed on an older number, the row says so.

First parity check: 2026-12-06, below. Every thread has an answer from the mockup round, so none is an open question. A row reads `checked 2026-12-06` when the built screen matches, `differs (Dn)` when it does not, and `mocked` when the check has not reached it yet. Read 2026-12-06: 43 threads, 24 open, 19 resolved.

## Comment threads

| Thread | Open | Screen and anchor | What Dom asked | Mockup change | State |
|---|---|---|---|---|---|
| a04d7757 | open | Pipeline page, opening line | Make the first line an explanation of the Pipeline, not a row of counts. | First line explains the page in plain words with no numbers; counts stay on the stop keys. | checked 2026-12-06 |
| 5ace0b20 | resolved | Pipeline page, all stop keys | Make each stop key a dropdown with a summary of the people and sheets at that stop. | Each stop opens a dropdown: count, sheets, the three longest waits, "and N more", a key to the full stop; works without script. | differs (D3, D6) |
| a56405b9 | resolved | Pipeline stop 1 key | Rename the stop to "Volunteer signed up". | Renamed on the stop and in the notes at the top. | checked 2026-12-06 |
| 6c211ec3 | resolved | Pipeline stop 1 dropdown, summary box | Point out records with missing data an organizer should fix. | Tan "To fix" box per stop with a Show link, and a gap tag on each person in the list (G7). | mocked |
| 4af3fe47 | resolved | Pipeline stop 2 key | Rename the stop to "Volunteer assigned". | Renamed everywhere the stop is named. | checked 2026-12-06 |
| f92de56a | resolved | Pipeline stop 2 list heading | Does "no sheets sorted" mean no sheets assigned to the volunteer? | Yes; heading, next step, the "Sheets are assigned" key and the schedule tag now say "assigned"; "sorted" is gone. | mocked |
| 98da8a7d | open | Pipeline stop 2 key, next line | Change it to "Next: assign someone to give them sheets." | Reads that way on the key, the person page and in the plan's `STOPS` list. | differs (D1) |
| 0e488c85 | resolved | Pipeline stop 2 dropdown, sheet need | Show the number of sheets needed more visually, without making everything red. | Sheet badge with a paper icon and a large number, color only on a thin left edge (G4). | mocked |
| e4dae98e | open | Pipeline stop 2 dropdown, Rowan's row | Why is a person at stop 2 already holding sheets to drop off? | Wording error; badge now reads "40 sheets needed, we drop them off" (G4). | mocked |
| 86913694 | open | Pipeline stop 2 dropdown, "we drop them off" | Where did the volunteer say we drop sheets off or they pick them up? | A line under each stop 2 row says who chose the answer and when, from sign-up or a phone call (spec 5.1, 5.2). | mocked |
| 83af3186 | open | Pipeline stop 2 dropdown, shift date | Show the shift place next to the date, shortened if needed. | Place shows beside the date on stops 2 to 5, cut with "…" and full on hover (spec 10.1). | checked 2026-12-06 |
| dde3dc24 | resolved | Pipeline stop 2 list, sort order | Put priority shifts first, then the soonest. | Shifts at a priority place first with a ★, then soonest (G3). | checked 2026-12-06 |
| 99fd770d | resolved | Pipeline stop 2 list, Avery's row | Does Avery have signatures or sheets, and why log 20 sheets that already show green? | Tag "Says they have sheets", badge "their guess, not on the record", one-press "Yes, Avery has 20" key with Undo. | mocked |
| 4a6f5bc1 | resolved | Pipeline stop 3 key | Rename the stop to "Sheets assigned to volunteer". | Renamed on the stop, the Go to 3 key and the after-save line. | checked 2026-12-06 |
| e6221f07 | open | Pipeline stop 3 key, next line | Change it to "Next: volunteers have sheets, last check-in confirmation before they are fully committed". | Reads that way on the key and in the spec and plan. | differs (D1) |
| 0417d4a3 | open | Pipeline stop 3 dropdown, giver badge | Use a different color for the people and groups who deliver sheets. | Graphite circles with white initials for runners, partners and the office (G9). | mocked |
| a8acf896 | open | Pipeline stop 3 list, Avery's row | The row is an odd way to show a person who already has sheets. | No giver badge or bar; green "Has their own sheets" and "Nobody needs to bring them"; heading reworded (G9). | mocked |
| d75f6d88 | resolved | Pipeline stop 4 key | Rename the stop to "Volunteer confirmed with sheets". | Renamed; later replaced by 4d35fdba. | mocked |
| 4d35fdba | resolved | Pipeline stop 4 key | Rename the stop to "Volunteer committed and with sheets". | Renamed on the stop. | checked 2026-12-06 |
| c69b68e2 | open | Pipeline stop 4 key, next line | Change it to "Next: they're going to the shift; we need their after-shift report and a person assigned to pick their sheets up". | Reads that way on the key and in the spec and plan. | differs (D1) |
| 06622c4f | resolved | Pipeline stop key, old stop 5 | Rename the stop to "Volunteer at event". | Renamed on the stop. | mocked |
| 3a38970f | resolved | Pipeline stop 5 key (old stop 6) | Rename the stop to "After action: Volunteer signature collection report". | Renamed; each count moved under its numbered disc so the counts line up. | checked 2026-12-06 |
| 0df15c95 | open | Pipeline stop 5 key, next line | Change it to "Next: we need to have a final confirmation of how the sheets are coming back to the campaign". | Reads that way on the key and in the spec and plan; the key row grew taller. | differs (D1) |
| afa2f484 | open | Pipeline stop 5 dropdown, "Will hand off at a pickup" | Add buttons to assign a person or group to pick the sheets up. | Rows with nobody named get a red "?" and a "Choose who picks up" or "Choose who drops them off" key (G10). | mocked |
| 7fb1df8f | resolved | Pipeline stop keys, before the last stop | Add a stop for planning how the sheets come back. | New stop "Sheet return planned", now stop 6. | checked 2026-12-06 |
| 39f21a07 | open | Pipeline stop 6 key, next line | Change it to "Next: confirm our sheet collectors received the sheets, and coming back to the campaign now." | Reads "...and they are coming back to the campaign now" in the mockup, spec and plan. | differs (D1) |
| 87c56f04 | open | Pipeline stop 6 dropdown, collector line | Make the person collecting the sheets more visible. | Collector shows as a badge with initials and a bold name; no collector shows a red dashed "?" (G9). | mocked |
| c7b74175 | open | Pipeline stop 6 dropdown, Jordan's pickup row | How was a pickup time set with no runner? Stop 6 must mean a named person takes the sheets. | Stop 6 now needs a named collector; drop spots get "Who takes sheets here" in Settings; Jordan moved back to stop 5 (S10 replaces S9). | mocked |
| 24cf6f17 | resolved | Pipeline stop 7 key | Rename the stop to "Signatures collected by campaign". | Renamed on the stop and in the notes at the top. | checked 2026-12-06 |
| b18a1ca7 | open | Pipeline stop 7 dropdown, "Ready to book again" | Does booking a person again take them off this list? | Yes; a line in the stop 7 dropdown says they go back to stop 2, or drop off the line after 14 days. | mocked |
| 62068ac3 | open | Plan the drop-off pop-up, from the stop 2 list key | What does "Plan the drop-off" look like? Job buttons should open pop-ups, not new pages. | Picture of the filled plan form added; every job button opens its form in a pop-up over the Pipeline (G15). | checked 2026-12-06 |
| f82a5a6b | resolved | Plan the drop-off pop-up, Who goes? | Do we already mark circulators who can bring sheets? Show where each one is in town. | Map of the four parts of town and runner rows nearest first, with part of town, sheets in hand and runs this week (G5). | mocked |
| 6be99818 | resolved | Plan the drop-off pop-up, When? | Remind the reader when the shift is, so they do not scroll back up. | Note with the shift date, time and place; each date says how it sits against the shift. | mocked |
| fbe3b94e | resolved | Plan the drop-off pop-up, Does the runner know yet? | Is the message for Alex? Runners' own links should show where they can help move sheets. | The message carries Alex's link; new frame for Alex's runner link with Your runs and Sheets to move near you (G6). | mocked |
| 20377144 | open | When two counts differ card, "Alex's 5 is right" | What happens when we click these options? | Two "after" panels: the chosen count with who and when, Undo, and "A different number" asking for the count (G13). | mocked |
| 6f8b42c5 | open | Alex's runner link, frame heading | A runner can also volunteer, so a runner or organizer just gets more sections on one link. | Frame is "one link, more sections", with a key of sections per role and Your shifts on Alex's link (G16). | mocked |
| 07930017 | open | Alex's runner link, Your runs frame | What is this missing for runner and delivery work? | Added What you're carrying, stock per run, a count on Done with the two-counts card, Rowan's "I got them", and the "I can't do it" rule (G11 to G14, S11; cancellations logged as Q17). | mocked |
| a6b23bd7 | open | Alex's runner link, What you're carrying | Rename "campaign office" to Petition Keeper. | Petition Keeper is the role of the person taking sheets at a drop spot, Dana in the mockup (G17). | mocked |
| 87510607 | open | Alex's runner link, Your runs, "Done: I delivered them" | Why isn't this key highlighted? | Only the next run due gets the filled key; the row now says "Tomorrow, Thu Dec 10" and a note explains the rule. | mocked |
| 07487514 | open | Alex's runner link, Your runs heading | Make section headings easier to find. | Each section heading has a tinted band with a thick left edge and more space above; same on Rowan's link. | mocked |
| 7e9db8ca | open | Alex's runner link, Sheets to move near you, run row | Add "Recommend someone else", a pop-up that sends a suggested person to Updates and the Pipeline. | Key and pop-up added; Updates item and a note on the Pipeline row; new frame under Alex's link (G18). | mocked |
| 8a360375 | open | Rowan's volunteer link, Your sheets for Saturday, "They haven't come" | What happens when we click this? | "After" frame with Rowan's thanks message, a red Updates item, and a note on Alex's run (G14). | mocked |
| 32cc02f9 | resolved | The same marker, on the screens you already use | I don't understand this section. | Rewritten as cards for five existing pages, each "Now" beside "With this change" with one line on why. | mocked |

## Parity check, 2026-12-06

Built screen: `/pipeline` in the local preview (`VHQ_DEV=crowd`, a moved group, made-up data), at 1280px and at a 375px phone. Mockup: `s/proposed-pipeline.html` served locally at the same widths. Neither page scrolls sideways at 375px.

**Matches.** The opening line, the seven stop names and their order, the disc, count, red line and next line on each key, the pressed key for the open stop, the open stop's heading and sort note (priority places with ★, then soonest), place beside the date, the "When a row is done" line with its Go to key, and the loop line from 7 back to 2. The stop 7 dropdown's 14-day line (thread b18a1ca7) was not seen, so that thread stays `mocked`.

**Differences, for Dom.** The mockup decides layout and clicks; the spec decides words.

| # | Where | Mockup | Built | Proposed |
|---|---|---|---|---|
| D1 | Every stop key, the next line | "Next: give them a spot", lowercase after the colon, as Dom wrote the threads | "Next: Give them a spot" (`STOPS` in `src/lib/schedule/pipeline.ts`) | Build follows the mockup: lowercase. |
| D2 | Red line on keys 1, 2, 3 and 5 | The reason: "5 not called in 3 days", "3 shift soon, no sheets", "1 handoff overdue", "2 no report after 2 days" and "2 nobody to collect yet" | "N waited too long", which is spec line 542 | Fixed 2026-12-06 (Dom chose it): the spec now takes the reasons, one line each with its count. |
| D3 | An open stop's dropdown, 1280px | Opens under its key | Floats over the loop line and the heading below it | Build follows the mockup: the dropdown pushes the content down. |
| D4 | The loop marker | A small "1 ← 2" bracket above the key row | Only the "From 7, back to 2" line below the row | Build adds the bracket, or Dom accepts the line alone. |
| D5 | Which stop is open on arrival | Stop 2 pressed | Stop 5 open, in this data | May follow the data, not the layout; not traced. Accept unless Dom wants a fixed first stop. |
| D6 | Each key's toggle | "Who is here" with a caret; on a phone the count sits at the right end of the title row | A caret alone; on a phone the count sits before the title | Build follows the mockup on both. |
| D7 | Job keys from an open stop (thread 62068ac3, G15) | The job's form opens in a pop-up over the Pipeline | "Write the report ask" opens the Messages page, with Back | Fixed 2026-12-06 (Dom chose it): two bugs kept every job from opening over the page. The router took the click first, and the dialog's page list matched no file. Now the report ask opens over the Pipeline; I sent it saves, closes, and the row changes in place. |
| D8 | After opening a stop 5 job | (not in the mockup) | Messages shows "Next in the pipeline: 4 Volunteer committed and with sheets", pointing back a stop, and "Nothing waiting to send." above the message it shows | Fixed 2026-12-06: the line follows the message (a report ask points to 6, a sheets ask or Setup form to 3), and a single message no longer says how many are waiting. |

**Not checked with this data.** Stop 1 had nobody, so its "To fix before you call" box was not seen on screen; the code has it (`FIX_LEAD` in `src/lib/server/app/pipeline.ts`).

**Not reached yet.** These are built but had no side-by-side check: the Plan the drop-off pop-up, the two-counts card, Alex's runner link (What you're carrying, Your runs, Sheets to move near you, Recommend someone else), Rowan's volunteer link (Your sheets, I got them, They haven't come), the stop marker on People, the person page and Schedule, and the Today panel line. Their threads stay `mocked`.

**Questions still with Dom from the mockup round:** c69b68e2 (a Choose who picks up key on stop 4), a6b23bd7 (Petition Keeper as the person or the place), 0417d4a3 (graphite for giver badges), 39f21a07 ("they are" against Dom's exact words), and 07930017 (cancellations, logged as Q17).
