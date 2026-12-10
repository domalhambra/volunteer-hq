# Screen review: changes to the organizer's screens

_Status: designed 2026-12-04 with Dom, from Dom's comments on every screen of the local preview (made-up data). Built. Plan: `docs/superpowers/plans/2026-12-04-screen-review-changes.md`. Mockups: `docs/superpowers/mockups/2026-12-04-screen-review/` (open `index.html`; static, made-up data; the numbered circles on each screen are the change numbers below)._

## Why

Dom went through every screen after PR 25 and left 25 comments, then more on the proposals and the volunteer pages. Most of them were the same few problems:

- A button whose words read like a status ("Said yes: place Finley"), or a tag that uses the same words as a call outcome ("No answer").
- A button that answers for one shift only when the person has two shifts that day.
- A screen that names the wrong thing ("Who can take Wren's spot?" when the organizer clicked Specimen Square).
- A place to look with no way to act there (Morgan's page, which has no way to record a yes or a cancel).
- Too much white space. A refill row took about 200 px, and an Updates item a whole card.
- "Not now" hides an item until midnight, with no way to bring it back.

Success: every change below is on screen, and each screen still has one primary action. The organizer can answer, cancel or fill a spot from the screen where they see it.

## Non-goals

- The volunteer pages other than the own link and Can't make it (ask link, runner link, sign-up, when are you free). Dom's comments on them will be added here as they come.
- New stored values beyond `member.name` (changes 19 and 20) `org.setup_form_url` (change 31, already built on main), and `org.contact_name`, `org.contact_phone`, `org.contact_email` (change 39). Google sign-in asks only for the email, so the name comes from the Settings form. Everything else is worked out from rows already stored.
- Sending anything. The app still sends no email and no text.

## Modes

Three modes run through this whole spec. `canChange(mode)` (synced or moved) means the app may change the schedule. `appEdits(mode)` (moved only) means the app also edits people, places and petition runs. Mirror is read-only.

A change that answers for a booking (Coming, Can't make it, Said yes, Said no) shows its buttons when `canChange`. Before that, in mirror mode, the same place reads "Change it in the workbook." A change to places, people or petition runs shows when `appEdits`. In synced mode, the place's words point at the workbook ("Add shifts in the workbook", "Record handoffs in the workbook").

## The changes

The numbers are the change numbers in the mockups and in the review thread notes.

### People list

1. **The row button reads "Place Finley".** It opens `/book?person=<key>`, as now. "Said yes" stays as a call outcome on the person page, where it means "write down that they said yes, then book them."
2. **Coming and Can't make it sit under the shift they answer.** A person booked for tomorrow gets one line per booked shift under their row: "Finley, Sample Farmers Market, 10 am to noon", then Coming and Can't make it. A person with two shifts tomorrow gets two lines. The "Tomorrow: not confirmed" group is split into a sub-heading per shift (place and time), in start order. The call outcomes move into one menu per row, "After a call", that holds Left a message, No answer and Can't help now.
3. **The tag for a booked person who has not confirmed reads "Tomorrow: not confirmed".** "No answer" stays only as a call outcome.
12. **Density.** One row per person: the name with its tags, then a quiet line (phone · Last contact date, or "No contact yet"), with the buttons to the right on a laptop and under the text on a phone. A reminder shows as one line, "Your reminder: …".
13. **Buttons name their result.** "Ask who is free" becomes "Write an ask-who-is-free email". One quiet hint under the screen's tools: "Each button names what it does. Writing an email only drafts it; you send it yourself."

### New people

9. **"New" clears at the first logged contact or the first booked shift.** A person is new when `person.is_new` is true, no contact line exists for them, and no booking of theirs is in a state that holds a spot or has ended. The rule is the same on People, the person page, Refill and the schedule's "New. Picked this spot online." The People screen's New group says, under its heading: "New until the first logged call, text or email, or the first booked shift."

### Call or text a new person

8. **Call and Text on a new person's row open a page first**, `/people/<key>/call`. The page shows:
   - "Calling a new volunteer", the New tag and the heading "Call <full name>".
   - The phone number in large type, with "Call <number>" (primary, a `tel:` link) and "Text instead".
   - "A way to start": "Hi <first>, this is <organizer's name> with <group>. You signed up to help on <sign-up date>. Thanks for that. Do you have a minute to find a time that suits you?" Then a quiet line with what they told the group: free days and times, parts of town, Good to know labels.
   - "What happened?": We talked, Said yes, Left a message, No answer, Can't help now. Each one logs a contact. Said yes then opens `/book?person=<key>`.
   - A fold, "If you text instead", holding a ready text ("Hi <first>, it's <organizer> with <group>. Thanks for signing up. Could you help on a <day> <time of day> in <part of town>? Reply with a day that works.") with "Copy the text" and "I texted".
   - A hint: "One tap writes down today's date on <first>'s history."

   A person who is not new keeps plain `tel:` and `sms:` links. When the member has no name stored, "this is <organizer's name>" becomes "this is the organizer".

### Person page

14. **Each shift has its answer buttons.** Confirmed: "<first> can't make it". Booked, not confirmed: "<first> is coming", "<first> can't make it". Pencilled: "<first> said yes", "<first> said no". A "More" menu holds Move to another shift and Bringing +1. A hint under the list: "Can't make it opens the spot again and offers Find someone for this spot." The buttons post to the same `/book` actions the schedule uses, with `back` set to the person page, and show when `canChange`. In mirror mode the line reads "Change it in the workbook."
18. **"Spots that fit <first>"** sits under "When <first> is free". It lists up to 5 open spots in the next 14 days, best fit first, using the same scoring as Refill (change 11) from the person's side. Each line: place, day, time, open count; a quiet line of reasons; "Put <first> here" (when `canChange`). Then a link: "See every open spot, sorted by fit for <first>", which opens `/book?person=<key>`. With a person chosen, the booking screen lists shifts by that fit order. With no fitting spot: "No open spot fits <first>'s free times in the next two weeks."
19. **History shows who logged each entry.** Each line: "<date> · <what happened> · logged by you" when the member is the viewer, "· logged by <name>" for another member (their `member.name`, else the part of the email before the @). The person's workbook Last contact date shows as a last line, "<date> · Last contact · from the workbook", when no logged line has that date.

### Places

4. **A place with no shifts coming up links to adding them.** Moved: "No shifts coming up" with a link, "Add days and times", to the place page's change form. Synced or mirror: "No shifts coming up. Add shifts in the workbook."
5. **Spots are reachable from the list and changeable on the place page.** On the list, the "Tomorrow: 3 spots open" line links to that day's schedule at the place (`/schedule?day=<date>#place-<key>`). On the place page, each of the next 4 weeks has a minus and plus beside its spot count, two form posts to the existing `spots` action. A spot count never goes below the number of people booked on the shift. When it would, the minus button is disabled and the hint says "<n> people are booked. Move someone first." Moved only.
6. **Hours, one line per time.** The list and the place page show hours as a two-column list: the time (strong), then its days ("Mon, Wed, Fri"). Times sort by start. An event shows its one date as the days.

### Messages

7. **Each message folds.** A message card shows: "To <first>" with Open in Gmail and I sent it on the same line; a quiet line with the address and subject; the message's first line; Copy the message, Copy the subject, Copy the address; then a `<details>` "Show full message" holding the full text. Bcc cards fold the same way.
13. **Tools name their result:** "Email the week" becomes "Write the week's email", and "Ask who is free" becomes "Write an ask-who-is-free email". The page's lead line stays.

### Refill

10. **The heading names the place and the spots.** "Fill <n> spot(s) at <place>". Under it, the day and time and the part of town. Then a quiet line naming the cancel, when there was one: "Wren cancelled yesterday at 5:20 pm: sick." (`opened`, as now), plus "Nobody else is on this shift" when that is true.
11. **Ranking by fit, in three groups.**
    - **Strong fit:** told the group they are free that weekday, and their times fit the shift's start (or they gave no times, "Any time" or "Weekends"), and they did not say "Can't help now" in the last 14 days.
    - **Could work:** free that weekday at another time of day, or usually does that weekday.
    - **Everyone else (folded, with its count):** only the part of town or only New matches, and everyone who said "Can't help now" in the last 14 days, last.

    Times fit by the shift's start: before noon is Mornings; noon to before 5 pm is Afternoons; 5 pm on is Evenings. Times text that names none of those fits any start. Within a group, the existing score orders people (free that day +5, usual day +3, part of town +2, New +1; since 2026-12-09 part of town is the place's ward among the person's preferred wards when both name a ward, else Home quadrant: `docs/decisions.md`, "2026-12-09, wards replace neighborhoods"), then name. Could work shows 4 and "Show <n> more who could work". A person already pencilled in stays on top.
12. **Density.** One row per person: name and reasons on one line ("Free Sat mornings · Usually does Sat · SE"), labels after a dot in quiet type, a quiet line with Last helped and phone, Ask and Book to the right. A hint under the heading: "Ask writes a message to send. Book puts them on the shift because they already said yes." "Already said yes: book Kai" becomes "Book Kai". "Leave this spot open" moves into a fold at the bottom.

### Updates

14. **Answers on the Updates row.** In synced and moved, the pencil and reminder items carry their answer buttons (Said yes / Said no; Coming / Can't make it), not "See <first>'s details". In mirror, those items carry no buttons and end with "Change it in the workbook." This also fixes `needsYou` using `appEdits` where it means `canChange`.
15. **Not now becomes "Set aside for today".** It sits in a per-row menu (…), with See details. Set-aside items gather at the bottom in a fold, "Set aside for today · <n>", each with "Bring back" (deletes the snooze). They come back on their own at midnight, as now. "Leave it open" stays its own action and is not listed in the fold.
15. **Same-kind items are grouped.** Petition requests become one row: "<n> people asked for sheets and have no delivery planned." with the first four short names and "and <n> more", and one button "Plan deliveries" (`/petition/sheets?show=asked`). Held sheets the same: "<n> people have held sheets over 10 days with no pickup planned.", "Plan pickups" (`?show=held`). Late runs: "<n> planned runs are not marked done", "Mark them".
16. **One list per kind, one row per item.** Headings, in order: "Needs you · <total>", then "Answers to record · <n>", "Open spots after a cancel · <n>", "Petition sheets", "Say who showed up · <n>", "Booked without their link · <n>". Each group shows 4 rows, then "Show <n> more" (a link with `?all=<kind>`). Each row: the words, buttons on the right. The "1 of 79" counter goes.

The schedule's amber card keeps showing the one nearest item, with "Set aside for today" in place of "Not now".

### Schedule day

17. **Places grouped, short status words, two columns.** The day view groups shifts by place (places in order of their first start). Each place is one card: the name, then "SW · 7 of 12 filled". Each time slot is a line: the time, "3 of 6", and on the right "3 open" with "Put someone here", or "Full". People list under their slot, in two columns at 900 px and wider. Each person: name (link), a status word, and a "Change" menu holding the actions they have now. The status words: Confirmed; No reply (booked in the next 2 days and not confirmed, the window of Home's Check in). No reply is a key, not a word: a raised action key (`.key.key-action`) reading "No reply · Call", with a red lamp and "No reply" in `--danger`, that opens `/people/<key>/call` for that person (change 8's page). It takes the place of the built Booked plus Check in pair, so one red key marks the person to chase and is the way to reach them; Tentative (pencilled in, has not said yes); Booked (a later booking); New (picked online, change 9's rule). "Tentative" replaces "Pencilled" as a status word everywhere it shows, on the person page too; the actions keep their verbs (Pencil Kai in). The day's step buttons read "Previous day" and "Next day". A place card does not clip what sticks out of it, so a Change menu on the last row opens in full. The 7-day and 28-day views do not change.

37. **Today as one panel.** The Today board (`src/lib/components/TodayBoard.svelte`, built by the Home parity work) becomes one card: a metal title plate "Today" with the line "Most urgent first. Each number opens its list.", then one band per urgency, in this order: Needs you today (tiles in state `act`), Ready to fill (`ready`), Worth a call (`ask`). A band has a 6 px stripe on its left in its color (`--danger-fill`, `--success-fill`, `--limonite-fill`) and its name in the matching ink. Its numbers sit side by side in a well (`--well`, inset), each a raised metal key holding the number in the band's ink, the words, and the sub line; a key sinks when pressed. Tiles at zero (`done`) fold into one quiet line at the bottom, "Nothing waiting:" and a link per job. On a phone a band's name sits above its well and the keys go two to a row.

### Settings

20. **Adding someone.** The heading over the form: "Add someone to your team". The label: "Their email: the Google account they will sign in with". The roles, one line each: "Organizer: everything you can do." and "Viewer: sees the schedule and the petition count, short names only. No phones, no addresses, no changes." A second, optional field: "Their name", with the hint "Shown on call history and the call script. Leave blank to show the email." It is stored as `member.name`. The button: "Let them sign in". The word "person" is not used here, since it means a volunteer.
21. **Removing.** The only organizer has no Remove button; their row says "The only organizer. Add another before you can remove this one." Your own row, when another organizer exists, reads "Remove me (signs you out)".

### Petition sheets

22. **More handoffs on each row.** The row keeps its suggested next step as the first button. A "More" menu holds: Picked up sheets, Gave more sheets, Passed sheets to someone, Plan a pickup, Update the estimate. Each opens `/petition/handoff?person=<key>&kind=<kind>` with the kind chosen (`picked-up`, `dropped-off`, `passed-on`), or the plan page, or the estimate form. Synced and mirror: the row says "Record handoffs in the workbook" and has no buttons. A hint above the list: "The first button is the suggested next step. More holds every other handoff and opens the handoff form filled in for that person."

"Passed sheets to someone" needs a handoff kind. It is `passed-on`, "Sheets passed to someone else", which moves the sheets from one holder to another (sheets out stays the same for the group). The workbook's Sheet log has no such word yet. In synced mode the menu does not offer it.

### A volunteer's own link

These are the pages at `/v/<token>` and `/v/<token>/cant`. No sign-in, and they show only the volunteer's own name.

23. **The shift says how full it is, never who else is on it.** "You'll be with Casey." becomes "<filled> of <spots> spots filled here." When the volunteer is the only one: "You're the first one here." The reminder email's "You'll be with" line is the organizer's to send and stays as it is (open question below).
24. **I want another spot instead.** Moved groups only (see The workbook). Beside "I can't make it", a row key "I want another spot instead" links to `/v/<token>?swap=<booking>#open-spots`. A spot taken with `swap` set replaces the old one: the old booking is released (state `cancelled`, reason "swapped") in the same transaction that books the new one, and the old spot opens for someone else. Without a new pick, nothing changes. A hint under the shift list: "I want another spot instead shows the open spots below; your spot stays yours until you pick a new one, then it opens for someone else."
25. **Open spots: one line per spot, several at once.** The List / By day switch goes. Spots list by day: a heading per day, then one row per spot, the place in bold and a quiet line "<time> · <n> spots open · <part of town>". The right column holds a checkbox labelled "Take this spot", the same width on every row. A checked row takes the azurite wash. One form holds every row; its button, "Sign me up for the spots I checked", stays in view at the bottom of the screen while the list scrolls. The part-of-town filter becomes a line of links (`?part=`). The first 4 days show, the rest sit in a fold "Later days · <n> more spots". The `take` action accepts several `shift` values and books each one that is still open. The message after says "You took 3 spots. They are on your list below." and, when some were gone, "1 was taken by someone else first."
26. **Can't make it offers another shift.** Under "Yes, take me off this shift" (primary), a row key "I can do another shift instead" links to `/v/<token>#open-spots`, with the hint "Shows the open spots. Pick a new one there; your current spot stays yours until you choose." "No, keep me on it" stays as a link.
27. **You're off the shift.** "See open spots" sits beside "Put me back", with one hint under both: "Put me back gives you the spot again. See open spots shows other times you could take." The "Could another time work?" heading goes. The Why box follows.

28. **No overlapping spots.** An open spot that overlaps a shift the volunteer already holds is shown greyed, its checkbox disabled, with "A spot at the same time as one of yours can't be checked." When two checked spots overlap each other, the first is booked, the second is skipped, and the message says "<place>, <time> was skipped: it is at the same time as <place>." This uses the overlap rule `book.ts` already enforces.
29. **Filters and a count.** Above the open spots, three groups of links (each a GET parameter, so they work without script): When (`?when=3d|week|2w`, default 3d), Time of day (`?tod=any|am|pm|eve`; morning starts before noon, afternoon from noon to 5 pm, evening from 5 pm), Part of town (`?part=`). Under them: "Showing <n> of <total> open spots." and a "Show more days" link that widens When by one step.
30. **Your shifts panel.** Every shift coming up is listed in one paper panel with a metal plate header "Your shifts · <n> coming up". Each row: place (bold) and its status word, the day and time, a quiet line with address, Open in maps and the fill count (change 23), then that shift's answer buttons ("I'll be there" when not answered, "I want another spot instead", "I can't make it"). On 768 px and wider, the buttons sit in a right column.

### Sign-up page and after

31. **The sign-up page says who it is for.** A note at the top: "Before the move over, this page is only for people the group already has: it asks for a phone or email and books a Tentative spot. New people go to the Setup form. After the move over, this page is the intake." "Setup form" links to the group's Setup form URL (a new optional setting, `org.setup_form_url`; the link is left out when it is empty).
32. **The sign-up spot list matches the own link.** Same rows, filters and count as changes 25, 28 and 29, under "Pick spots · You can skip this". The About you fields sit in a two-column grid on 768 px and wider.
33. **After signing up.** "You're in, <first>". A panel "Your spots · <n>" lists each spot as on the own link (place, status Tentative, day and time, address, Open in maps, fill count). A panel "What happens next" with four steps: "Today or tomorrow: your organizer sends you a link to your own page. Keep it: it shows your spots and lets you change them." "Two days before each spot: a message asks if you are still coming. Answer from the link in it, and the spot is Confirmed." "Before your first spot: your organizer gets petition sheets to you and tells you where to meet." "Plans change? Use your link to say you can't make it, so someone else can take the spot."
34. **When are you free, after sending.** "Thank you, <first>". A panel "What you told us" (week, days, time of day, parts of town) with "Change my answers". A panel "What happens next": "By <the Saturday before that week>: your organizer matches you to spots on those days and messages you where to go." "You answer that message to say yes. Then the spot is yours." "Two days before: a message asks if you are still coming." When the page came from the volunteer's own link (it knows who they are), a third panel "Want to pick now?" lists up to 3 open spots that fit what they said, with "Take this spot".
36. **The way to When are you free.** The own link page always ends with a panel "None of these work?" and the link "Tell us when you are free". In Settings, each link under Your public pages (the sign-up page and the When are you free page) gets a Copy link button, with a hint saying who each is for. The ask-free email (moved only) keeps its link.

39. **A turned-off link gives the way back.** A volunteer opening a link that was turned off (its `token.revoked_at` is set) no longer gets a bare 404. The page shows the group's name, "This link is turned off", and "Your organizer turned it off, usually because they sent you a newer one. Check your messages for a newer link first. Your shifts have not changed." A panel "Ask <contact name> for a new link" shows the phone in large type and three keys: "Call <name>" (primary, `tel:`), "Text <name>" (`sms:`) and "Email <name>" (`mailto:`), the last two with a message already written ("Hi <name>, my Volunteer HQ link for <group> says it is turned off. Could you send me a new one? Thanks."), and the address as a link. A second panel, "Or pick shifts now", links to the sign-up page and When are you free (moved groups only; before the move over it links the sign-up page alone). The contact comes from a new Settings section, "How volunteers reach you": name, phone, email, each optional; an empty one is left off the page, and with none set the panel reads "Ask your organizer for a new link." A link the app has never seen (mistyped, cut short) cannot be traced to a group: that page says "We could not find this link. Check that it was copied whole, or ask the person who sent it." and shows no contact. The same rules apply to ask and runner links.

### Petition progress

35. **Bars that fit.** The places chart on Petition is a list (`<ul>`), one row per place: the name, a bar whose length is the place's share of the largest count, the count, and the goal. On under 600 px, the name takes its own line above the bar and the goal column hides. Nothing scrolls sideways.

### Shared parts

- **Every control looks pressable (change 38).** Read against the materials in `src/lib/styles/materials.css`: metal for what you press, paper for what you read, a well for a tray of keys. Nothing you can press is flat with no edge. `.key-quiet` gets the row key's edge on paper. A `<details>` summary that is not already a key looks like a row key with a chevron, and sinks while open. A link that is a count or a colored chip (the Who to call spot chips and summary strip, the Open spots cells, the Today keys) is raised and sinks when pressed. A link in a heading is underlined. Status words (Confirmed, Tentative, New, Full) stay flat. Every key is raised metal, row keys included: `.key-row` and `.key-quiet` (Call, Text, Email, We talked, Change, Copy the message) take the action key's metal, edge and drop, and sink when pressed. This replaces the information-first redesign's flat row key (Dom, 2026-12-04); they stay smaller and lighter than an action key.
- **A menu without script.** "After a call", "More", "Change" and "…" are `<details class="menu">` with a `<summary>` styled as a row key with a chevron and a panel of row keys. They work without JavaScript. They are 36 px or taller and keep their label on one line.
- **Hints.** A quiet line (`.hint`, text-muted, 18 px) under a button or group of buttons that change something. One hint per row of small buttons, never one per button.
- **Status tags.** `.tag` (limonite wash and ink) for something that needs attention ("Tomorrow: not confirmed", "Tentative"); `.tag.new` (azurite wash, link ink) for New; `.tag.ok` (section wash) for Confirmed and Full.

## The workbook

None of the 39 changes adds a column, a tab or a new kind of write to the workbook. The app writes to the workbook only for a synced group, and only to the Shifts tab: a row's Volunteer and Status cells, and a new open row when a cancel reopens a spot. Everything new here is either screen work, a rule worked out from rows already read, or a value kept in the app's own tables (`member.name`, the `org` contact fields, snoozes, contact lines).

Changes that write, and how, in a synced group:

| Change | What it writes | Notes |
|---|---|---|
| 2, 14, 16 (answer buttons on People, the person page, Updates) | The existing answer writes: Said yes sets Status to Tentative, Can't make it sets Cancelled and reopens a row, Said no clears the row. | Coming writes nothing: Confirmed comes from the workbook's check-in (D4). In a synced group the Coming button is left off; the No reply tag clears when the next read brings the check-in. |
| 24 (I want another spot instead) | A booking write for the new spot, then Cancelled on the old row and a reopened row. | Offered in moved groups only. In a synced group the old row's cancel would be sent even if the new booking's write is held, leaving the volunteer with neither spot in the workbook; the outbox has no way to make one write wait on another. |
| 25, 28 (several spots at once, no overlaps) | One booking write per spot, as a single booking does now. | No new rule. |
| 31 (the sign-up page before the move over) | The synced fallback that is already built: find by phone or email, then a Tentative booking write. | Copy only. Mirror groups have no sign-up page. |
| 5, 22 (spot counts, more handoffs) | Nothing in a synced group: moved only, as the spec says. | Synced pages point at the workbook. |

What stays in the app and never reaches the workbook, as now: contact lines and Last contact (change 19 shows the workbook's own Last contact beside them), Set aside for today (15), plus ones (14), attendance (16), member names (19, 20), and the contact details for a turned-off link (39). After the move over the workbook is no longer read or written.

## Constraints

- `CLAUDE.md`'s interface rules: information first, body text 18 px or larger, controls 36 px or taller, Atkinson Hyperlegible, one primary action per screen, no gendered pronouns, no em dashes. Colors only from `src/lib/styles/tokens.css`.
- Pages render on the server, and every form and menu works without JavaScript.
- Mirror mode offers no change to the schedule (existing test in `tests/routes/app.test.ts`).
- Real volunteer data never enters the repo.
- The Home parity screens stay: the Today board above the schedule day, Who to call first on People, the petition tabs (Signatures so far, Who has sheets, Every stack by stage) and Home's Settings fields. Fit rules live in `src/lib/schedule/fit.ts`, shared by Refill, the call list and the open spots board.

## Open questions

- Change 24: offered in moved groups only, and the old spot is released when a new one is picked with `swap`. Confirm both, or whether the volunteer should keep both spots until they press I can't make it.
- Changes 2, 14 and 16: in a synced group the Coming button is left off, since the workbook's check-in confirms. Confirm that is wanted.
- Change 29: are morning, afternoon and evening split at noon and 5 pm for this campaign?
- Change 23: whether the reminder email should also drop partner names.


- Change 5: Dom chose both the link on the list and the stepper on the place page from the review. If one turns out to be enough, drop the other.
- Change 22: whether "Passed sheets to someone" belongs in the Sheet log's dropdown. Until it does, synced groups cannot record it.
