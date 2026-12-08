# Synthesis: Today & Shifts (Consolidated Volunteer Journey)

## 1. The idea and the picture

Consolidate **Schedule** and **Pipeline** into one calm tab called **Today**, with two views over the same people, shifts, and sheets:

1. **By place & day** (default): opens straight onto **Tomorrow's shifts by place** with open spots and sheet custody inline, under a short **Needs you today** band.
2. **My list** (Lea's view): flips the same items into one plain-sentence checklist sorted most-urgent-first, with one **Do top move** button.

Dennis's Google workbook stays live and synced, and quiet top links open the **28-day calendar**, **Sheet routes (ZIP)**, the **Volunteer's first screen**, and a read-only **Campaign summary** for Stuart and Ankit.

**The picture to remember:** A two-sided desk pad. Side one lays out tomorrow's places, who is going, whether sheets are in hand, and who fits open spots (self-pickup volunteers first). Flip one switch to side two and every block turns into one plain sentence and one button.

## 2. Borrowings, with credit

- **From Concept C (Time and place):** Opening immediately on **who goes where when** by place, putting **open spots inside each shift card** beside local matches, and giving Lea a **plain-sentence list** mode.
- **From Concept B (What each person needs from me):** The **Do top move** stepper walking through calls one by one with a phone number and draft message to copy, plus plain urgency words instead of stage numbers.
- **From Concept A (The person's thread):** Keeping **sheet custody and shift rows together** on one screen with one row button, in-place dialogs with **Undo**, and a **Book again** loop once signatures return.

Dropped from all three: row bead/step meters, summary card stacks, 2-day date buckets, closed folders that hide moving sheets, and turning off Dennis's live workbook.

## 3. A walk through the page from the top

1. **Top bar & live workbook strip:** **Today** replaces Schedule and Pipeline. Directly below sits `Synced with Dennis's workbook · Read 4 min ago · Check now` and `1,420 of 4,500 signatures in · Goal Jan 3`.
2. **Header, primary button, and sparse controls:** One **2-view switch** (`By place & day` | `My list`), one **Area** filter (`All`, `NW`, `NE`, `SW`, `SE`), four quiet links (`28-day calendar`, `Sheet routes (ZIP)`, `Volunteer's first screen`, `Campaign summary`), and **one primary blue button**: **Quick log a yes or move** in `By place & day` (built for text-then-log edits, writing to open `Shifts` rows and `Sheet log` by hidden ID) or **Do top move** in `My list`.
3. **Needs you today:** Up to four urgent lines above tomorrow's schedule: silent sheet holders (staff alert), signed sheets awaiting staff pickup (Lea, Dennis, or Stuart only), overdue drops for tomorrow, and unreviewed sign-ups.
4. **Tomorrow, Tue Dec 8 (zero clicks):** Place cards show Place, **Quadrant + Neighborhood** (`NW · Columbia Heights`), time, and spots filled. Booked rows show neighborhood, **Self-pickup · Priority** when applicable, sheet state (`Needs sheets before confirming` vs `25 sheets in hand`), and human-set status (`Confirmed` only once sheets are in hand). Open spots list **self-pickup volunteers first**.
5. **Later this week & ready to rebook:** Exact dates (`Thu Dec 10` to `Sun Dec 13`) keep **in-transit drops visible** until handed over, followed by **Signatures back: Ready to book again**.

**Answering the three questions in one or two taps:**
- **Where is each person?** Zero taps: read Tomorrow's place cards (or filter by quadrant) to see shift, neighborhood, and sheet custody.
- **What do they need?** Zero taps: urgent blocks sit in **Needs you today**, and each shift row states if sheets or confirmation are missing. Flip to **My list** for one sentence per need.
- **Where do they go next?** One tap on the row button opens the form in place, saves with **Undo**, and updates the row.

**Without JavaScript:** View toggles (`?view=list`), quadrant filters (`?where=NW`), and tool views are server-rendered links; row actions post to server forms returning with Undo.

## 4. How it absorbs Schedule and Pipeline

| Today's piece | Where it lives in the synthesis |
|---|---|
| **Schedule: Today board & Who to call** | **Needs you today** + **My list** + inline open-spot matches |
| **Schedule: Tomorrow by place** | Default **Tomorrow, Tue Dec 8** place cards (zero clicks) |
| **Schedule: 7-day & 28-day grids** | Exact-day **Later this week** rows + **28-day calendar** link |
| **Schedule: Open spots (14 days)** | Inside each shift card, matched by quadrant, neighborhood, and self-pickup |
| **Pipeline: 7 stops & row discs** | Dropped; replaced by plain words (`Sheets in hand`, `Waiting on sheets`) |
| **Pipeline: Handoff board & Highlights** | On each shift/person row and in **My list** (**Do top move**) |
| **Pipeline: Runners & route planning** | **Sheet routes (ZIP)** table + runner picker |

**What was dropped, and why:**
- **Seven-stop bar and row meters:** Lea should not decode stop numbers or beads. Plain `18px+` words remove the model.
- **Standalone 3-column sheet board:** Putting custody directly on shift rows stops volunteers appearing in two places and enforces sheets before confirmation.
- **Closing active drops in a "Waiting on them" fold:** Moving paper stays visible on its target day until marked in hand.

## 5. A volunteer across the journey

- **New sign-up (Casey P., NW · Columbia Heights · Self-pickup):** Sits in **Needs you today** (`New sign-up, 4 days`) and local open-spot matches. Button: **Review & call**.
- **Booked, needs sheets (Rowan E., NE · Eckington):** Under `Sat Dec 12 · Fixture Park`. Reads `Needs 40 sheets dropped off` and cannot be Confirmed yet. Button: **Choose runner**.
- **Sheets in transit (Jules S., NW · Dupont Circle):** Visible under `Fri Dec 11 · Sheets in transit` until Dennis hands them over. Button: **Mark in hand**.
- **Sheets in hand, waiting confirmation (Emerson T., SE · Navy Yard):** Reads `25 sheets in hand · Tentative`. Organizer sets `Confirmed` after hearing back.
- **Confirmed and ready (Finley F., NW · Adams Morgan · Self-pickup):** Green tag `Confirmed · 25 sheets in hand` under Tomorrow's shift.
- **Silent sheet holder (Blake S., NW · Logan Circle):** Red staff alert in **Needs you today**: `30 sheets out, no report or reply in 2 days.` Button: **Call & enter report**.
- **Signed sheets waiting return (Jordan E., SE · Capitol Hill):** Staff-only pickup (`Lea, Dennis, or Stuart`): `12 signed sheets (290 sigs) ready Tue Dec 8`. Button: **Assign staff pickup**.
- **Signatures back, book again (Quinn S., NW · Columbia Heights · Self-pickup):** Sits in **Signatures back** (`14 sheets, 210 sigs verified`) and leads open-spot matches. Button: **Book next shift**.

## 6. How it passes the guardrails

- **Show "who goes where when" first:** Opens directly on Tomorrow's shifts by place and inline open spots with zero clicks.
- **Keep controls sparse:** Provides strictly two views (`By place & day` and `My list`), a 4-quadrant filter, one primary blue button, and zero row meters.
- **Sheets before confirmation:** Blocks `Confirmed` until sheets are marked in hand, keeps in-transit drops visible, flags silent holders, and restricts signed-sheet pickups to staff.
- **Match Dennis's tools:** Shows live workbook sync, puts **Quick log a yes or move** upfront for text-then-log edits, and links the **28-day calendar** and **Sheet routes (ZIP)** table.
- **Prioritize pickups and neighborhoods:** Shows quadrant plus neighborhood on every place and volunteer, and ranks **Self-pickup · Priority** matches first.
- **Keep human control and 18px text:** Never auto-sends or auto-confirms, links **Volunteer's first screen** and a calm **Campaign summary**, and keeps all text `18px`+.

## 7. Riskiest part, and a ten-minute test with Lea

**Riskiest part:** Showing both urgent alerts and tomorrow's shifts on one screen without pushing tomorrow's places too far down.

**Ten-minute test with Lea:** Open `s/synthesis.html` with no coaching and ask Lea to: (1) check who is going to Sample Farmers Market tomorrow and whether they have sheets, (2) pick a self-pickup volunteer for an open spot, (3) switch to `My list` and work the top urgent item, and (4) open `Campaign summary` and check if Stuart could read it easily. Watch where Lea looks first and whether any control feels noisy.

## 8. Open questions for Dom

1. **Default view per organizer:** Should **Today** always open on `By place & day`, or remember Lea's choice for `My list`?
2. **Urgent strip cap:** Should **Needs you today** cap at 3 lines with a `Show more` link so Tomorrow's places stay above the fold?
3. **Neighborhood column:** Does Dennis's `People` tab add a Neighborhood column, or should the app map neighborhood from address/ZIP?
