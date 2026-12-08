# Concept C: Time and place

## 1. The idea

Every volunteer, open spot, and stack of sheets already lives at a time and in a part of town, so this page replaces Schedule and Pipeline with one board built around a week strip and a four-part town map. Instead of switching between a calendar and a seven-stop pipeline, an organizer sees where each person is, what paper they need, and which open spot fits them in one view.

**The one picture to remember:** A week strip across the top and a four-quadrant town map beside it, pinning every volunteer, runner, and open spot to when and where it happens.

## 2. What we borrowed and from where

- **Airport departures and arrivals board:** Flight boards put outbound departures, inbound arrivals, and delays on one timeline sorted by clock and gate. We borrowed that single time ribbon so yesterday's signature returns, today's handoffs, and weekend shifts live together on one spine.
- **Courier and parcel dispatch:** Parcel tracking pairs custody ("with Alex in NE, due to Rowan Thursday") with a delivery zone. We borrowed the custody badge and four-quadrant map (`NW`, `NE`, `SW`, `SE`) so an organizer matches unplaced volunteers, runner sheets, and pickups inside the same part of town.
- **Hospital patient flow whiteboard:** An emergency department board keeps every patient visible from arrival to discharge with a wait timer and one next owner. We borrowed the wait-time flags and one-row journey bar so nobody waiting on a call or return slips off the calendar.

## 3. A walk through the page from the top

When Lea opens **This week**, three bands appear:

1. **Header and triage keys:** Top right holds the primary button, **Put someone somewhere**, beside a switch between **Board** and **Simple list** (one plain sentence per waiting person). Four filter keys show **All active (18)**, **Needs you now (7)**, **Open spots (4)**, and **On track (7)**.
2. **The Time and Place spine:** Left holds a 7-slot time ribbon from **Signed up (no day yet)** through **Past returns (Dec 5 to 8)**, **Today (Dec 9)**, **Thu to Fri**, **Weekend (Dec 12 to 13)**, **Mon to Tue**, and **Book again (signatures back)**. Right holds a four-quadrant town map (**NW**, **NE**, **SW**, **SE**) showing places, open spots, waiting volunteers, and runners, with a runner stock bar underneath.
3. **The board below:** Cards group volunteers by day and shift place, plus short docks for unplaced sign-ups and people ready to book again. Open spots sit inside each shift card.

How Lea answers the three questions in one or two taps:

- **Where is each person?** Read the card's time and place heading (`Sat Dec 12 · NE · Fixture Park`) and 7-bar strip (`1` to `7`). Tap a time slot or map quadrant to filter at once.
- **What do they need?** Read the colored status line and custody badge: red flags overdue calls, late drops, missing reports, or unassigned pickups; amber flags pending confirmations or check-ins; green shows sheets in hand. Tap **Needs you now** for action items only.
- **Where do they go next?** Tap the single raised button on the right (**Plan the drop-off**, **Call & place Casey**, **Choose who picks up**), which shows which stop the move lands on.

Without JavaScript, every filter chip and view switch works as a server link (`?when=weekend&where=NE`), and every action button opens its own server-rendered form page.

## 4. How it absorbs Schedule and Pipeline

| Today's piece | Where it lives now |
|---|---|
| Schedule: Today board | Top triage keys plus **Simple list** |
| Schedule: 1 / 7 / 28 days + stepper | Top range switcher and 7-slot **Time ribbon** |
| Schedule: Shifts by place + Open spots 14 days | Place cards per day, with open spots beside matching local volunteers |
| Pipeline: 7-stop track and dropdown peeks | **Time ribbon** docks (`Signed up`, `Past returns`, `Book again`) and 7-bar row strip |
| Pipeline: 3-column sheet handoff board | Custody badges and buttons on each row, filterable by quadrant or runner |
| Pipeline: Highlights | **Simple list** switch at top right |
| Petition: Runners list and 4-quadrant map | **Town Map** and **Runners & Drop Spots** bar in the spine |

**What we would drop, and why:**
- **The 3-column Kanban handoff board.** Separate cards duplicate people who already have shifts. Putting sheet custody on the shift row removes the duplicate list.
- **The standalone Open spots 14-day grid.** A bare matrix hides who lives nearby and is free. Placing open spots inside each shift card beside local volunteers makes matching immediate.

## 5. A volunteer across the journey

1. **Signed up (Stop 1):** Sits in the left dock (**Signed up**) and their map quadrant (`NE · Free Sat/Sun`), showing wait days and gaps (**No email**), with **Call & place**.
2. **Spot booked, no sheets (Stop 2):** Anchored to their shift's day and place card, showing their answer (`Needs drop-off, 40 sheets`), with **Plan the drop-off** or **Confirm sheets**.
3. **Sheets assigned (Stop 3):** Shows the runner or desk chip (`Alex Sample, NE`), 3-step paper bar (`Assigned, On the way, In hand`), and check-in button.
4. **Committed with sheets (Stop 4):** Green tag (`Committed · 20 sheets in hand`) inside the shift card.
5. **After shift, report or pickup needed (Stop 5):** Moves to **Past returns** with red/amber alerts (**No report after 4 days** or **Nobody to pick up**) and **Enter report** or **Choose who picks up**.
6. **Sheet return planned (Stop 6):** Shows who carries the signed sheets (`Alex picks up Today after 5`) with **Mark picked up** or **Got them**.
7. **Signatures back, book again (Stop 7):** Moves to **Book again**, showing verified signatures (`14 sheets, 310 signatures`) and a matching local open spot so **Book again** loops back to Stop 2.

## 6. Riskiest part, and a 10-minute test with Lea

**Riskiest part:** Combining dated shifts with undated work (unplaced sign-ups, late returns, and rebooking) on one screen could feel busy or make Lea worry unplaced people are hidden off the calendar.

**10-minute test with Lea:**
Open the mockup and ask Lea to do three tasks without hints:
1. "Find who goes to Fixture Park on Saturday and check whether they have sheets."
2. "Someone in NE just signed up. Find them an open spot this weekend."
3. "Switch to Simple list and tell me the first thing that needs you today."
Watch where Lea pauses, whether the 7-bar strip reads clearly without memorizing numbers, and whether the edge docks feel natural.

## 7. Three open questions for Dom

1. Should **Simple list** open by default for Lea while **Board** opens for Dennis, or should both start on **Board**?
2. Is `NW / NE / SW / SE` enough detail on the map for DC matching, or should places group by smaller neighborhoods?
3. When a volunteer books two shifts in one week, should they appear once under their soonest shift with a "+1 more shift" badge, or on both days?
