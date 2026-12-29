# Volunteer HQ: design for version 1

_2026-12-03. Status: approved by Dom on 2026-12-03, with two changes that this
revision carries: the app starts as a mirror of the workbook (section 10), and
the app sends no email (section 8). No product code exists yet._

Mockups: https://claude.ai/artifact/XUmwdZjqjbkuo2VvbGsn1a (39 screens, private
to Dom). Screen numbers in this document are the numbers on that canvas. Every
name, phone number, address and count in the mockups is made up. Where a
mockup and this document differ, this document wins. The mockups were drawn
before the two changes above: where a mockup shows the app sending an email, the
app now gives the message to copy, and screens 7, 8 and 20 now connect the
workbook where they used to import it once.

Source handoff: Plateworks OS,
`00-09 System/01 Docs/superpowers/handoffs/2026-12-02-volunteer-scheduling-app-brainstorm.md`.

## 1. What this is

Volunteer HQ is a web app that schedules volunteers. It replaces a Google Sheet
and its script, also called Volunteer HQ, that one campaign uses today. It is a
Plateworks Tools product for any group that schedules volunteers. Petition
tracking is an add-on that a group turns on.

**Who it is for.** An organizer who finds a spreadsheet overwhelming: someone
who loses the thread in a wide grid, and equally when a screen shows so little
that they must scroll to find where they were, works alone and late, and needs the screen
to say what to do next. The interface must make volunteer coordination simple
for a person with ADHD or a learning disability.

**Success.** The first organizer is glad to bring a volunteer list into the app
and starts to use it without help.

**Version 1 is feature parity with the spreadsheet**, with the changes this
document names. It is a web app. It sends no email and no text: where a
message is needed, the app writes the words and the organizer sends them from
their own mail.

**It starts as a mirror.** The first organizer keeps working in the workbook.
The app reads the workbook every few minutes and shows the same data in a
clearer form. When the organizer is ready, they move over, and the app becomes
the place where changes are made (section 10).

## 2. People who use it

| Role | Signs in | Can do |
|---|---|---|
| Organizer | Google sign-in | Everything in the group. |
| Viewer | Google sign-in | Read the schedule and the petition progress. No phones, no addresses, no edits (screen 39). |
| Volunteer | No password. A personal link that the organizer sends them. Used after the group moves over. | See and change their own shifts, take open spots, say when they are free. |
| Runner | No sign-in | A person who delivers or picks up petition sheets. Gets one message from the organizer, with a link to a page with two answer buttons. |
| Operator | Private admin form | Dom. Creates a group and adds its first organizer's Google address. |

## 3. Scope

### In version 1

- Mirror: the app reads the Volunteer HQ workbook on a schedule and shows it. The workbook stays the place to edit until the organizer moves over.
- Messages to copy: every message the organizer needs to send, written by the app with the names, places and times filled in.
- People: one record per person, contact history, reminders, labels, notes.
- Places with repeating shifts. One-time events, which can be private.
- Booking with a capacity rule and a double-booking rule.
- Three states for a person on a shift: pencilled in, booked, confirmed.
- A plus one: an informal extra person who takes no spot.
- One schedule at three zooms: 1 day, 7 days, 28 days.
- Volunteer sign-up page and personal shift page.
- The day-before reminder, as messages the organizer sends. After the move, each carries answers that confirm or free the spot.
- Refill: who fits a spot that opened.
- Weekly availability, and the week's priorities.
- A list of what changed, with Undo.
- The workbook mirror and the move over, and import of a plain list.
- Export of everything as one spreadsheet.
- Petition add-on: progress to a goal, who holds sheets, deliveries and pickups, handoffs, after-shift counts.

### Not in version 1

- Email or text messages sent by the app. A sending service can be added in a later version.
- Any message from the app to many volunteers at once. Where the organizer wants to write to many people, the app gives the addresses and the words to copy (screen 35).
- Self-service sign-up for new groups, billing, and pricing.
- Donation data. The older volunteer list has a contributions column. It is dropped at import and stored nowhere, not even in the kept original row.
- Volunteer-to-volunteer swaps.
- Native phone apps.

## 4. Design rules

These rules decide every screen. A screen that breaks one is wrong.

1. **The app opens on tomorrow.** The organizer sees who is out tomorrow and what is open (screen 1).
2. **One thing needs you at a time.** Problems appear as one amber card with one main button. A count says how many more there are.
3. **Plain sentences before numbers.** Each page starts with one sentence that says the state: "9 shifts are filled. 10 spots are still open."
4. **Every save confirms, with Undo.** A save is one deliberate tap. The app then says what it saved and offers Undo. A form with several fields saves nothing until its save button is tapped. A one-tap log, such as "Left a message", is itself the save.
5. **Buttons say the next step in plain words.** "Plan a pickup", "Mark picked up", "Lena said yes". No workbook words, no design words.
6. **Choices are buttons, not typing.** Times, days, places and reasons are offered as buttons. A count is always a field the person can type in, with plus and minus as an extra.
7. **A question that depends on an answer appears under that answer**, on the same page (screen 24, the drop spot).
8. **No gendered pronouns in the interface.** The app does not know them.
9. **Readable by default.** Atkinson Hyperlegible, body text 18 px or more, controls 36 px or taller, contrast at WCAG AA, every state shown by words and shape as well as color, full keyboard use, no emoji.
10. **The same marks everywhere.** A filled dot is a person booked. A dashed dot is a person pencilled in. An amber ring is an open spot.
11. **Least exposure.** A person's phone and address appear only where the task needs them, and only to the person who needs them.
12. **Information first.** A screen shows as much as it can while staying in order: tight, even spacing, compact rows over large cards, the page as wide as the screen allows. Space separates groups, not every item. (Changed 2026-12-03: the first build was too spaced out to keep one's place.)

The colors, type and spacing in the mockups are placeholders. Final values come
from the Plateworks color and typography canon when the build starts.

## 5. Words the app uses

| Word | Meaning |
|---|---|
| Place | A regular location with repeating shifts. |
| Event | A one-time thing with a date. It can be private. A long event can be split into several shifts. |
| Shift | One place or event, on one date, from a start time to an end time. |
| Spot | One position on a shift. A shift has a number of spots. |
| Pencilled in | The organizer asked the person and is waiting. The spot is held. No message is written for the person. |
| Booked | The person said yes. The app wrote a "You're booked" message for the organizer to send. |
| Confirmed | Booked, and the person answered the reminder with "I'll be there". |
| +1 | The person brings someone. No name, no address, no spot. |
| Good to know | Labels that matter when placing a person: "Weekends only", "Needs a ride". |
| Groups | The organizer's own labels for sorting people. One labelling system replaces the workbook's categories and tags. |
| Priority | One of up to four places or events that matter most in a week. |

## 6. Screens

### Organizer

| Screen | What it does |
|---|---|
| 1 Tomorrow | Day view. The one thing that needs the organizer, then each place with its people and their state. Switch for 1 day, 7 days, 28 days. |
| 9 Week, 14 Next 28 days | The same schedule at two wider zooms. Each day lists its places with spot marks. |
| 26 Day view states | One place card with a confirmed person, a booked person with a +1, a pencilled-in person and an open spot. |
| 2, 17, 18 Put someone somewhere | Who, where, when. "When" offers that place's real shifts as buttons. Then "Book" or "Pencil in", and "plus 1". Screens 17 and 18 are the phone version. |
| 11 Places, 13 Add a place | A list of places with the next shift's marks. Adding a place asks for a name, an address, days, times and spots per shift. A long event can be cut into shifts. |
| 12 People, 15 One person | A list with who to contact first. A person's page has contact history logged by one tap, a reminder, Good to know labels, parts of town, Groups, dated notes, the delivery tick, and every other field from the import. |
| 19 Email the week | A preview of the week sent to named staff. Private events are left out by default. The organizer copies it or opens it in Gmail. |
| 25 Week's plan, 27 Set the priorities | Up to four priorities for the week, how many people each still needs, and the people who are free and not placed. |
| 33 Fill a spot, 34 Ask someone | People who fit a spot that opened, best fit first. "Ask" pencils the person in and gives words to copy, with a link the person taps to answer. |
| 35 Ask who is free | Addresses to copy into Bcc, a subject and a message to copy, and a button that records the date asked. The app sends nothing. |
| 37 What changed | Everything since the organizer's last visit: what needs them, and what took care of itself. |
| 38 Take a copy | One spreadsheet of everything. |
| 24 After a shift | Who showed up, came late or didn't show, and +1. With the petition add-on it also asks for signatures and where the sheets are now. |
| Settings (no mockup) | Who can sign in: add or remove an organizer or a viewer by Google address. The workbook link, when it last matched, and the move over. Time zone. Add-ons. |
| 7, 8, 10, 16, 20 First visit | Connect the workbook and see where each tab and column goes. Adding a place by hand is for a group with no workbook, or after the move. |
| Messages to send (no mockup) | Today's list of messages the app has written: tomorrow's reminders first. Each has Copy, Open in Gmail, and "I sent it". |

### Volunteer (phone first)

| Screen | What it does |
|---|---|
| 4, 5, 6 Sign up | About you, pick spots, you're in. Each place shows its address. |
| 3 My shifts | The next shift with two answer buttons, then open spots. No friend box and no word that someone asked for this volunteer (removed 2026-12-09, D6): Want a buddy? at booking covers it. |
| 30 Reminder | The day-before message as the volunteer reads it. The organizer sends it. |
| 31, 32 I can't make it | One check page, then a page that confirms, offers "Put me back", asks why (optional), and offers other spots. |
| 36 When are you free | Days, time of day, parts of town. |
| Suggest a place and time | From the volunteer scheduling page (under each day's shift list and once when no days or shifts show), a form broken out to match `Places` columns; in a synced group it appends one `Status` `Suggested` row (with ` (suggested)` on a name clash) and says Thanks, while a group with no workbook saves nothing. |

### Petition add-on

| Screen | What it does |
|---|---|
| 21 Progress | The count toward the goal, the pace needed against the pace held, a 7-day forecast from booked shifts, signatures per volunteer per shift by place. |
| 22 Who has sheets | Each holder, sheets out, days held, and the next step as a button. |
| 28 Plan a delivery or pickup, 29 Does the runner know | Who goes, when, where. "Save and write the message" or "Save". Either way the app gives the words to copy for the runner. Plain "Save" asks first whether the runner already knows. |
| 23 Log a handoff | Record sheets changing hands, filled in from the plan where one exists. |

### Viewer

Screen 39: the week, short names, spot marks, the petition count. Nothing can be
changed. The mockup's title names the field director too. Under open decision 5
the field director is an organizer, and this screen is for viewers only.

## 7. Rules

**Capacity.** A booking is one checked step in the database. Two people cannot
take the last spot. Pencilled in, booked and confirmed all count against the
spots. Cancelled and moved do not. A +1 never counts.

**Spots.** A place sets the default number of spots per shift. One shift can
override it.

**Double booking.** A person cannot hold two shifts that overlap. A pencilled-in
hold counts. The organizer sees why and can pick another time.

**States.**

| From | Action | To | Message written for the organizer to send |
|---|---|---|---|
| none | Organizer pencils in | Pencilled in | none |
| none | Organizer books, or volunteer takes a spot | Booked | You're booked |
| Pencilled in | "Said yes" (the ask link went 2026-12-10) | Booked | You're booked |
| Pencilled in | "Said no", or the person taps no | Declined | none |
| Booked | "I'll be there" | Confirmed | none |
| Booked or Confirmed | "I can't make it", confirmed on the page | Cancelled | none to the volunteer. The organizer gets a "needs you" item. |
| Booked or Confirmed | Organizer moves or removes the person | Moved or Cancelled | Shift changed |
| Cancelled | "Put me back", while the spot is still free | Booked (synced: a new booking on an open row; the cancelled row stays) | none |

The full set of states is pencilled in, booked, confirmed, cancelled, moved
and declined (lapsed went 2026-12-10, migration 0042: a pencil-in never lapses). Only the first three hold a spot. A booking row is never
deleted.

- **Moving** a person marks the old booking Moved and makes a new booking on the new shift as Booked.
- **"Put me back"** after the spot was taken says so and offers other spots.
- **An organizer can answer for a volunteer.** "Coming" and "Can't make it" on the people list do what the volunteer's own buttons do.
- **"I'll be there"** works from the link in the reminder and from My shifts, once the shift is less than 48 hours away.

**Volunteers change their own shifts** up to the start of the shift. A drop
needs no approval. It opens the spot at once and tells the organizer.

**Shifts extend themselves.** A place's repeating shifts exist 28 days ahead at
all times. When a place's days, times or spots change, future shifts with no
bookings follow the change. A future shift that has bookings stays as it is and
becomes a "needs you" item. Removing a place archives it, removes its empty
future shifts, and does the same for the booked ones.

**Weeks.** A week is Monday to Sunday for priorities, availability, the week's
plan and the week email. The "7 days" and "28 days" zooms count from today.

**Matching a person.** A sign-up or an answer is matched to an existing person
by email address, ignoring case, and then by phone digits. When several people
share the email or phone, the name says which one; when it can't, a new person
is made and held for review, never a guess (2026-12-28). A match adds to that
person and overwrites nothing: new answers are stored as sign-up answers for the
organizer to read. No match makes a new person marked New.

**After a shift**, each booking records showed up, came late, or didn't show. On the volunteer's Volunteer Scheduling Page, the after-shift report band and report page open once the shift ends (its End time, or start plus 3 hours when no End time is set). The report's first page, **Your shift**, asks `"Did you go to your shift?"` with three answers, `"Yes, I went"`, `"I petitioned somewhere else"` and `"No, I couldn't make it"`, together with the signed-sheets questions (petition on); then **Your sheets** (when the petition is on and they got at least one signature), then **The place**, then **Check and send** (after No, Your shift and Check and send only). `"I petitioned somewhere else"` asks `"Where did you go?"` from the Places list, with `"Not on the list? Type the place"` beside it (one of the two is needed); it keeps Status `Went`, writes `Shifts` **Went instead to** only with a Places name, puts a typed place in **Report note** as `"Went instead to: ..."`, and leaves **Worth going back** blank for the booked place. The place fields and the signed-sheets questions are always in the page, each shown by CSS only when it applies, so the page needs no JavaScript. No band, report email or message asks about a shift dated before 11 December 2026 (`REPORTS_FROM`); a report link already sent still opens.

Changed 2026-12-11, and on 2026-12-12 (Dennis round 2, B16 and B17), see decisions.md.

**Time.** A group has one time zone. The reminder goes at 5 pm in that zone.

### What "needs you"

An item appears on the amber card when one of these is true. Nearest shift
first, then oldest.

| Trigger | Goes away when |
|---|---|
| A cancellation opened a spot on a shift in the next 7 days. | The spot is filled, or the organizer picks "Leave it open" or lowers the spots. |
| A pencil-in has waited 24 hours, or its shift is less than 24 hours away. | Said yes, said no, or the shift starts. |
| A booked person has not answered the reminder by 9 pm. | They answer, or the organizer answers for them. |
| A shift ended and has no after-shift record. | The record is saved or skipped. |
| A booked shift was caught by a change to its place. | The organizer keeps or moves each person. |
| Petition: a sheet request has no delivery planned. | A delivery is planned. |
| Petition: a planned delivery or pickup is a day late. | It is marked done or planned again. |
| Petition: sheets held more than 10 days with no pickup planned. | A pickup is planned. |

"Not now" hides an item until the next day. A new sign-up with no shift is not
a "needs you" item. It appears in What changed and at the top of People.

**Requested buddy.** Dennis, 2026-12-06; Dom's rulings the same day. A person's
request is one text, People's "Requested buddy" (column Z); Shifts' column of
the same name is a workbook formula that looks it up, and the app never writes
it. A volunteer types it after Want a buddy? Yes when booking; an organizer types or picks it on
the person page in a moved group, and on People in a synced or mirror one. A
synced group writes the volunteer's text to People by the row's hidden ID. It
matches when exactly one other person on People has that whole name, ignoring
case and spaces. A match shows "with
<first>" on the asker's schedule row (the buddy's scheduling link says nothing, since 2026-12-09), and, after an organizer books the asker,
Book <buddy> too (a spot left), or where the buddy is booked that day (Move
<buddy> here, moved groups). A name that matches no one, two people, or the
asker is a row on Problems (`unknown-buddy`) and an item on Updates, "Buddy
requests to sort out", with Pick the right person and Add them to People. The
volunteer reads "Thanks. We'll try to put you on the same shift." whether it
matched or not. Their page never shows the name, and since 2026-12-09 (D6) it
has no box to change or remove it. One request per person: a new name
replaces the old. After booking, the note says the buddy is "not booked" that
day, never "free", and has no Not this time key. In a synced group, Updates
offers Pick the right person only. Dom accepted these differences from the
mockup on 2026-12-06 (the mockup's parity.md).

## 8. Messages

The app sends nothing. It writes each message, and the organizer sends it from
their own mail. Dom's decision, 2026-12-03. The cost is that the organizer sends
each one by hand. The gain is that version 1 needs no sending service, no
sending domain and no spam handling, and every message comes from an address
the volunteer already knows.

**How a message is handed over.** Each message shows three parts: who it goes
to, the subject, and the words. Each part has its own Copy button. "Open in
Gmail" opens a new Gmail draft with all three filled in. "I sent it" records
the date on the person's contact history and takes the message off the list.
The app cannot know that a message was sent. It records only what the organizer
says.

| Message | To | Offered when |
|---|---|---|
| Your link | One volunteer | They sign up, or the organizer asks for it on the person's page. After the move. |
| You're booked | One volunteer | They are booked. Never when pencilled in. |
| Day-before reminder | One volunteer | From 5 pm two days before a shift, on the Messages to send list. The workbook email script sends to Tentative and confirmed bookings and skips any booking made under 24 hours before the shift's start (`Day-before not sent, booked late`). |
| Shift changed | One volunteer | An organizer moves or removes them. |
| Can you take this spot | One volunteer | Gone 2026-12-10 (`../../decisions.md`): Refill has no Ask. The `lost-link` email that briefly replaced it and the workbook's `Volunteer HQ` menu were removed on 2026-12-11. |
| Who is free | Many, in Bcc | Screen 35. One message, addresses in Bcc, a shared link. |
| The week | Named staff | Screen 19. |
| Delivery or pickup request | One runner | Screen 28. Petition add-on. |

- **Bcc for many people.** A message to more than one volunteer puts the addresses in Bcc, so no volunteer sees another's address.
- **Reminders in one sitting.** The list groups tomorrow's reminders by place. The organizer can send one per person, or one per place with that shift's people in Bcc. The per-place message carries no personal links.
- **A person already confirmed** gets the reminder worded as "See you tomorrow".
- **In mirror mode a message carries no answer links.** The volunteer replies to the organizer, and the organizer changes the workbook. After the move, a message to one person carries that person's link, and the answer changes the booking.
- **"The week" recipients** are a saved list of names and addresses that the organizer keeps on screen 19.
- **Nothing is offered for imported history.** Only future shifts produce messages.
- **Workbook email script additions (2026-12-11).** `How did it go?` first goes once the shift ends on the shift's own day (End time, or start plus 3 hours), with `report time` (9 am) as the catch-up hour on days 2 to 5; `{date}` reads like `"December 12th"`; and `Email templates` carries an optional `from address` row validated against Gmail Send mail as aliases.

Changed 2026-12-11, see decisions.md.

**Answer links are safe against mail scanners.** Mail software opens links to
check them. A link in a message therefore only opens a page. The change happens
when the person taps a button on that page (screen 31). This applies to "I'll be
there", "I can't make it" and the runner's two buttons. (The ask link went 2026-12-10.)

## 9. Privacy

- A volunteer sees their own details and the open spots. A volunteer sees a shift partner's first name only.
- Requested buddy (Dom, 2026-12-06): a volunteer never sees a name from People. No picker, no suggestions, no "did you mean", and no word on whether the typed name matched. No volunteer's page tells them who asked for them (2026-12-09, D6). The asker's Volunteer Scheduling Page never shows the name they typed.
- An open spot shows the place, the time and how many spots are open, and never who holds the others. This holds on the sign-up page, on the volunteer's Volunteer Scheduling Page and in any calendar view for volunteers. Dom, 2026-12-03.
- A viewer sees short names. No phones, no addresses, no notes.
- A runner gets one volunteer's address, in one message, for one errand.
- Private events are hidden from the sign-up page and the open-spots list, from the week email by default, and from viewers unless an organizer turns that on for a viewer. A volunteer whom the organizer books onto a private event sees it on their Volunteer Scheduling Page and its messages are written for the organizer to send. Since 2026-12-07 there are no invite-only events in the workbook: an event read from Places is never private (Dom). An event the organizer adds in the app can still be private.
- Notes and Good to know labels are for organizers only.
- Personal links are long random tokens. A link can be turned off and replaced.
- The shared "when are you free" link shows nothing about any person. The page asks for an email address and fills nothing in. "Pick an open spot now" on that page books nothing on a typed address: it records the request, and the organizer sends that person their link.
- The export file holds phones and addresses. The page says so. It is behind sign-in.
- Every group's data is separate. Every query is scoped to one group, and a test proves that one group cannot read another's rows.
- The app reads the workbook with read-only access to that one file. It cannot see the organizer's other files or mail.
- Real volunteer data never enters this repo: no rows in code, specs, tests or fixtures.

## 10. The workbook: mirror first, then move over

A group is in one of two modes.

| | Mirror | Moved over |
|---|---|---|
| Where changes are made | The workbook | The app |
| The app | Reads the workbook and shows it. Writes messages to copy. | Does everything in this document. |
| Volunteer pages and personal links | Off. The workbook's own sign-up form stays in use. | On. |
| The rules in section 7 | Checked. A broken rule is listed, not blocked. | Enforced. |

**Connecting.** The organizer owns their copy of the workbook. They share it,
as a viewer, with one address that belongs to the app, and paste the link
(screen 7). Sharing with a viewer address needs no Google approval screen and
does not expire. The organizer can stop it at any time by removing the share.

**Reading.** The app reads the whole workbook every 5 minutes, and at once when
the organizer picks "Check the workbook now". Every screen says when the app
last matched the workbook. Each read replaces the mirrored data, so a row
changed or deleted in the workbook changes or leaves the app at the next read.

**What stays in the app between reads.** Only things the workbook has no place
for: "I sent it" marks, "Not now" on a needs-you item, and the saved list of
week recipients. They are tied to a person by email, then phone, then name, and
to a booking by person, place, date and time.

**In mirror mode nothing in the app changes the schedule.** Buttons that would
change it are not shown. Where the organizer would expect one, the screen says
"Change this in the workbook" and links to the right tab.

**Rows the app cannot read.** A date typed as text, an unknown name, a person
booked twice at one time, a place over its spots: each appears on a Problems
list with its tab and row number, so the organizer can fix it in the workbook.
A row is never dropped silently. If a tab or a column header is missing or
renamed, the app keeps the last good read, says which tab or header it could not
find, and tries again at the next read.

**What goes where.**

| Workbook tab | Goes to |
|---|---|
| People | People. The 21 original columns are placed (screen 20); Onboarded must be present but is not stored yet. Collect next is no longer required and leaves the workbook (Dom, 2026-12-10). |
| Shifts | Bookings on shifts, with status and after-shift counts. |
| Places | Places and events, one row each, by Type (it replaced Locations and Events). Info is in Order (Send volunteers until 2026-12-18, Ready for Shifts until 2026-12-20) is the on/off switch: ticked, the place or event is offered for booking; unticked, its open spots are offered nowhere, though shifts already booked there still show to the people on them and to organizers. Priority marks a standing priority (◆). Status Suggested marks a place suggested on the Onboarding form and not checked yet: it is not offered, whatever Info is in Order says (Dom, 2026-12-08). An event from Places is never private. Spots come from Shifts, else 2. Dom, 2026-12-07. |
| Locations | Places. Read only when the workbook has no Places tab. |
| Events | Events. "Confidential" becomes Private. Read only when the workbook has no Places tab. |
| Availability | Availability by person and week. |
| Priorities | Priorities by week. |
| Sheet log | The petition add-on: one row per stack of sheets, keyed by its ID. The Sheet log replaced Sheets and Sheet handoffs on 2026-12-04; they replaced Petition sheets on 2026-12-03. Optional **Delivery instructions** and **For shift** (the Shifts row ID a top-up row serves); every row the app creates names a shift. |
| Signups, Phone & text signups, Form responses (raw) | Each answer goes to its person's page as sign-up answers. A person or booking that is not already there is added. |
| How to use, Home, Developer Decoded, Calendar, Needs Attention, Form slots, Calendar data, Petition sheets (hidden) | Not read (Needs Attention was named Problems until 2026-12-11). The app computes these, or they are notes for people. Screen 8 must name them. The mockup names four. |

Status mapping: Asked becomes Pencilled in. Tentative becomes Booked. Confirmed
stays Confirmed. Moved and Cancelled stay on the person's history.

**Pipeline restructure (2026-12-08).** Change list:
`docs/superpowers/plans/2026-12-08-pipeline-restructure.md`; decisions under
that date in `docs/decisions.md`. The volunteer's page is the **Volunteer
Scheduling Page** and its address the **scheduling link**. Status alone decides
a booking (Shifts' Confirmed becomes Day-before call, read for nothing).
Status **Went** and **No-show** read as Confirmed with the after-shift record
set. Since 2026-12-09 the live workbook has all four phases: the app reads the
new headers only (People Phone; Shifts Day-before call, Caller, Signatures
reported), never the deleted columns, and Availability only if a workbook still
has the tab. Email templates Sheets question and The week, for staff are
optional: a workbook without them shows no problem. Anyone on People can book (book-first; the
Onboarding form on file gates sheets only). In a synced group the app writes
Shifts **Buddy** ("Wants one", or the typed name when it equals exactly one
People name), Shifts **Stack ID** (the ID of the booking's stack's Sheet log
row; since 2026-12-09 also a reported booking of no stack, to the person's one
open stack), Shifts **Status** Went or No-show from the after-shift check-in, Shifts
**Signatures reported** from the report, Shifts **Worth going back** (Yes or
No, never Maybe, skipped when the volunteer petitioned somewhere else), **Report note** from
the report's place answer and note (2026-12-09; in the same write as the count
and Status, only over a blank cell or the app's last value, and skipped when the
workbook has no such column; a place typed under `"I petitioned somewhere else"`
goes here, 2026-12-12), and **Went instead to** with the Places name picked under
`"I petitioned somewhere else"`, and People **Usual days** and **Usual times** from My usual days
(the chip words, comma separated; since 2026-12-11 **Usual times** uses only
**Morning** before 12:00, **Afternoon** 12:00 to before 17:00, and **Evening**
17:00 or later). The app's writes to Status after the shift sit beside W2 to W13
of the sheets-at-sign-up spec: only over Tentative or Confirmed, never over a
word typed by hand. The "when are you free" page and the "Who is free next
week" email are gone; `/free/...` redirects to My usual days or the sign-up
link.

**Workbook and volunteer-page updates (2026-12-11).** Workbook **Problems** is
renamed **Needs Attention**. Live **Home**'s headline and **Places** count
verified signatures only (everything dated on or before the Home Settings
**Verified through** cutoff `2026-12-11` counts as verified, estimates included;
on Places, only single-place stacks count and **Went instead to** rows are
skipped). Home shows this week's confirmed shifts as a list, eight to-do cards
in process order (with pink "Administrative updates needed" linking to Needs
Attention), and all shifts at the bottom, dropping the old priority-spots and
suggested-places boxes. Workbook cells follow the Developer Decoded colour key
(heading fills by data source, Sheet log sky/violet phase lines, pink until a
person acts, yellow for soon/today, red for Needs Attention; headings never
change text). No row sits above row 1, every new column sits inside its tab's
filter (`onEdit` flags narrow filters), `People` adds four Yes/No help columns
(`Collect signatures`, `Fundraising`, `Petition verification`, `Can deliver`),
and the onboarding form script updates on email match or phone + first name
(flagging other shared-phone rows on Needs Attention until `"Same household"`
is noted, and pinking `Name` on a name change). The `Volunteer HQ` menu is
removed (editor-run tools stay in Apps Script). On the Volunteer Scheduling
Page, `Finish your booking` replaces `Check and book`, the Booked screen adds
Google Calendar buttons beside the `.ics` download, and a priority-only checkbox
(`Priority shift: please consider these first`) sits beside the star above the
calendar (doubling as its legend; the Weekdays/Weekends filter is removed). On
the scheduling page, `Pick this shift` lands on the shift just picked, the tray
button reads `Next: sheets` (`Continue booking` since 2026-12-12) and takes primary whenever the tray shows, the
Sheets step gives the buddy box its own `h2` heading with neither radio checked
in advance, adds `Tapping 'I already have sheets' books your shift right away.` under the sheet
buttons, and quotes `I need more sheets for this shift` in its intro line; the
after-shift thank-you button names the next shift (`More sheets for <day>`).

Changed 2026-12-12, see decisions.md.

**Moving over.** One button in Settings, for an organizer. The app reads the
workbook one last time, shows the counts, and asks for a typed yes. After that
the app stops reading the workbook, turns on editing, volunteer pages and
personal links, and enforces the rules. Problems still open are listed first
and do not block the move. The workbook is left as it is. The app tells the
organizer to stop editing it and to close its sign-up form. The move can be
reversed until the first change is made in the app. After that the way back is
the export (section 13).

Rules for the reader:

1. Every cell becomes a field, a note, or stays in the kept copy of its original row. The organizer can open the original row from the person's page.
2. Counts balance for every tab at every read: rows in, rows placed, rows on the Problems list.
3. The workbook is only read. The app never writes to it.
4. Reading twice makes no duplicates.
5. Before the first organizer connects, the reader is rehearsed on a private copy of the workbook, and the counts are checked by hand.
6. Tests use made-up rows that have the real tab names and column headers.

**Any other list** (Excel or CSV), for a group with no workbook or after the
move: the organizer matches columns to fields (screen 10). A column with no
match is kept as a note. A column whose header names contributions or donations
is set to "Leave out" before the organizer sees it, and a column left out is
stored nowhere. This is the one exception to rule 1.

## 11. Petition add-on

- A goal and a date. Three numbers, each with one owner:
  - **Collected** is the volunteer's own count for a shift, on `booking`.
  - **Turned in** is the count on sheets the campaign now holds, from handoffs to the campaign. Filing with an election board is outside version 1.
  - **Validated** is the count the campaign checked and found good. An organizer records it with "Record a check" on the progress page: the date, how many were checked, how many were good. It is stored in `signature_batch`.
- "In hand" is validated plus turned in and not yet checked. Signatures still with volunteers are shown as an estimate and are not in the count.
- A sheet request comes from the sign-up page, from the volunteer's Volunteer Scheduling Page, or from an organizer on the person's page.
- The progress page follows the dataviz rules used for the mockup: one headline number, a unit grid, a pace line, a forecast, ranked bars, a table view of every chart, and no meaning carried by color alone.
- A person can be marked "Can deliver and pick up petition sheets". Those people are the runners offered on screen 28. People who cover the volunteer's part of town come first. The app measures no distances.
- A delivery or pickup is a plan first. The sheets and counts change only when it is marked done, by the runner from the link in the message or by the organizer.
- A pickup is tied, when it is made, to the drop-off that brought the sheets, and to the shift whose report asked for it (or, with no drop-off, that shift alone), so it never attaches to the wrong shift by its date (Dom, 2026-12-06). Pickups made before this keep the old date rule until a one-time backfill links them.
- "Left at a drop spot" asks which spot, where exactly, and when.
- DC resident (Y, N, ?) is a field on the person, shown when the add-on is on.
- Volunteer words after the walkthrough with Lea (2026-12-09). Buddy legend: "If somebody is available, would you prefer to go with a buddy or alone?", answers "Wants Buddy" and "No Buddy Wanted" (Dom, later on 2026-12-09), with help text under the legend: "If another volunteer is free for the same shift, we'll try to pair you up." Check and book reads "Buddy" with "Wants Buddy, if another volunteer is free." or "No Buddy Wanted." Sheets: "Your shift won't be confirmed until someone calls you to schedule the sheet drop-off." (or pickup; "Your shifts" for more than one); with no coming shift, "You'll hear from us soon to schedule drop-off." Every "You'll hear from us" on a volunteer page reads "hear from us soon". The count box starts empty with a grey 4 ("Most people use 3 to 5 sheets a shift.") and is required; an empty count is refused on the server with "Type how many sheets you would like." (Dom, later on 2026-12-09; updated 2026-12-11). A booked shift's sheets button names the switch: **I actually need sheets** (answered I already have sheets; opens the count and the way) or **I actually don't need sheets** (answered I need sheets; saves sheets in hand at once). A second cancel of an already cancelled booking goes to the done page with no error box. Later on 2026-12-09 (Dom): the tag that read "Booked, sheets on the way" reads "Tentative: we'll call about sheets".
- Top-up sheets and drop-off notes (2026-12-11, updated 2026-12-14): **I need more sheets for this shift** sits on each booked shift card only after that shift's blank sheets are in hand and until the shift ends; before delivery, **Change** adjusts the count on the existing `Sheet log` row. Each top-up opens its own `Sheet log` row tied by **For shift** and **Notes** (`Top-up for ...`), leaving the shift's **Stack ID** on its original stack. On the after-report thank-you screen, **I need more sheets** opens the next booked shift. Choosing `"I will need them dropped off"` shows the address on file and an optional box whose note writes to `Sheet log` **Delivery instructions** and, when `People` `Drop-off instructions` is blank (and `People` has an exact `Drop-off instructions` column in a synced group), to `People` `Drop-off instructions` as well. Changed 2026-12-11 and 2026-12-14, see decisions.md.
- Dennis's round 2 (2026-12-12; reasons in `docs/decisions.md`). Once a shift has started, its per-shift pages and I'll be there go back to the Volunteer Scheduling Page with "Oops! This shift has already started, so it can't be changed here. Please book another shift."; nothing is cancelled, and a shift that is not theirs is still not found. An open shift starting within 60 minutes shows "Starts in N minutes: two ways to book": **I already have petition sheets** with Pick this shift, and **I need petition sheets** with Call Dennis 202-905-1153 and Text Dennis; on the Sheets step the need path becomes the same card, and the server refuses a need answer for such a shift (petition on only; one shift is picked at a time, so any pick inside the hour turns the step). The Sheets step opens "Use only the official sheets we give you, or use a printer that can print 8½ × 14."; the count hint is "Most people take 3 to 5 sheets."; an empty count shows "How many sheets? Type a number." under the box, from the server (the browser check is off); pickup reads "We'll message you soon with where and when." The address on file adds the Home quadrant after the street unless it already ends with one, with no stray comma. The waiting tag reads "We will contact you to make sure you have sheets." and turns to Booked once the Sheet log shows the drop-off or pickup scheduled; "calls you" reads "contacts you". A booked card's sheets line speaks to the volunteer ("You need 4 petition sheets by Saturday. You asked for a drop-off. We will message you to schedule it.", "Drop-off is scheduled." with no date, "You have your own petition sheets. Bring them to your shift, with a pen."). Going with a friend? and I actually don't need sheets are gone; the database column `booking.going_with_friend` stays unused, and the workbook column is neither read nor written. Wording: "Book an additional shift", "Change to a different shift", "I want a different shift instead", "Pick a different day", JainForDC.com. The Booked screen adds, in bold, "You are done booking this shift. If you wish, you can book an additional shift.", Book your next shift opens `#open-spots`, and a second press says only "This shift is already booked". On a phone the picked tray in the day sheet is short and sticks to the bottom, with **Continue booking**. Every volunteer page ends with "Questions? Email Dennis@JainForDC.com. Text or call 202-905-1153." With the petition on, the after-shift band reads "Next: get your signed sheets back to us" with the place and day, **Return sheets**, and "Signed sheets only count once they reach us, so someone has to be scheduled to collect them." The "Saving. One moment…" line shows after 0.12 seconds.
- What to do when you collect signatures (2026-12-29; reasons in `docs/decisions.md`): while the petition is on, the sign-up link's find step, the Volunteer Scheduling Page's calendar and the Booked screen end with the instructions, at `#before-you-collect`. The first two have one line near the top that jumps to them.
- Circulator checklist (2026-12-14; reasons in `docs/decisions.md`). With the petition on, after "Yes, I went" or "I petitioned somewhere else", the after-shift report adds a step, **Your sheets**, between Your shift and The place: Dennis's four checks, then **Did you check every sheet?** with **Yes, all good** or **Yes, and there's something I couldn't fix** (which asks **What couldn't you fix?**). A flag goes into Shifts **Report note** as "Sheets flagged: ..." and shows pink until the stack's Signatures verified is filled on Sheet log; the Thanks page then asks the volunteer to contact Dennis by email or phone. No new column.

## 12. History and Undo

Every change writes one line: who, when, what. Screen 37 reads those lines. An
Undo reverses one line when that is still possible. If it is not, the app says
why. Lines are never edited or deleted.

## 13. Export

One Excel file. Tabs use the workbook's names: People, Shifts, Locations,
Events, Availability, Priorities, Sheet log, and History.
A group that leaves takes everything.

## 14. Data

One Postgres database. Every table except the system tables `org` and `operator_session` carries `org_id`.

| Table | Holds |
|---|---|
| `org` | A group: name, time zone, add-ons, mode (mirror or moved over), the workbook link, when it last matched. |
| `member` | An organizer or viewer: Google address, role, may see private events. |
| `week_recipient` | Names and addresses that get "The week". |
| `person` | A volunteer or contact, with the workbook's fields. |
| `label`, `person_label` | Good to know labels, Groups, parts of town. |
| `note`, `contact`, `follow_up` | Dated notes, contact history, reminders. |
| `place`, `shift_rule` | Places and their repeating shifts. |
| `event` | One-time events, with the private flag. |
| `shift` | One date and time at a place or event, with its spots. |
| `booking` | A person on a shift: state, +1, source, asked at, attendance, signatures. |
| `availability` | A person's free days, times and areas for one week, and the date asked. |
| `priority` | Week, rank 1 to 4, place or event, note, who set it. |
| `token` | Personal links and one-use answer links. |
| `message` | Every message the app wrote, why, and when the organizer marked it sent. |
| `change` | The history lines. |
| `import_run`, `import_row`, `problem` | Each read of the workbook or import of a list, every original row, and rows that need fixing. |
| `sheet_request`, `sheet_holding`, `sheet_run`, `handoff`, `drop_spot`, `signature_batch`, `goal` | The petition add-on: requests, who holds what, planned runs, the handoff log, drop spots, checks, the goal. |

## 15. How it is built

Three approaches were weighed.

| Approach | For | Against |
|---|---|---|
| A hosted web app with its own database | Capacity and privacy become database rules. One codebase serves many groups. | The largest build. |
| A nicer page on top of the Google Sheet | Cheap. The organizer keeps the file. | It is still the spreadsheet. The last-spot race, the lag and the privacy limits stay. It cannot serve a second group. |
| A layer over a bought scheduling service | Fast start. | The data sits with another company. The interface, which is the product, is limited by their model. |

**Recommended: the hosted web app.**

- SvelteKit on Netlify. Pages are rendered on the server and forms work without JavaScript, which serves the accessibility rules and slow phones.
- Postgres on Neon. Plateworks already runs both hosts.
- No sending service in version 1. Messages are text the organizer copies.
- Google sign-in for organizers and viewers, asking for the address only.
- The Google Sheets API reads the workbook through a service account that the organizer adds to the file as a viewer.
- Scheduled functions read the workbook every 5 minutes, write the day's messages, and extend shifts after the move.
- Secrets live in the host's environment settings and in the macOS login Keychain, never in a file.

**Tests.** Rules first: capacity under two bookings at once, double booking,
every state change in section 7, one group never reading another's rows, import
counts that balance on made-up workbooks, a workbook read twice, a row changed and a row deleted between reads, a renamed tab, every "needs you" trigger, and that mirror mode offers no change to the schedule. Each page is
checked for keyboard use and contrast. Answer links are tested as a scanner
would open them.

**Docs.** The repo is documented to the Plateworks documentation standard, at
the Large tier with a handbook, because it has several surfaces and a
non-technical user. The floor files are the first task of the plan.

## 16. Decisions

Dom approved these on 2026-12-03.

| # | Question | Decision |
|---|---|---|
| 1 | The stack in section 15. | SvelteKit, Netlify, Neon. No sending service in version 1. |
| 2 | Who creates a group? | Dom, by hand, through a private admin form. Self-service waits. |
| 3 | When does the first campaign move? | When its organizer decides. Until then the app mirrors the workbook. |
| 4 | Which signatures count toward the goal? | Validated plus turned in. Estimates are shown apart. |
| 5 | Do the field director and the candidate sign in? | Yes. The field director as an organizer. The candidate as a viewer. In mirror mode the field director still sets priorities in the workbook. |
| 6 | Does a viewer see private events? | Off by default, set per viewer. |
| 7 | Drop spots: a saved list, or typed each time? | A saved list with "Somewhere else". |
| 8 | What does the organizer's phone cover? | Booking and tomorrow's list. The rest is laptop first and must still work on a phone. |
| 9 | Name, address, and Johnny Decimal home. | Volunteer HQ, at a `plateworks.org` subdomain Dom picks, as project 51. |
| 10 | Pricing, and how it is sold. | Not in this version. |

Dom confirmed these on 2026-12-03, after the two changes above:

| # | Question | Decision |
|---|---|---|
| 11 | In mirror mode, can anything in the app change the schedule? | No. The workbook is the only place to edit until the move. |
| 12 | How does the app get to read the workbook? | The organizer shares it with the app's viewer address. |
| 13 | How do organizers sign in, with no email from the app? | Google sign-in. |
| 14 | Do messages in mirror mode carry answer links? | No. Volunteers reply to the organizer. |

## 17. Order of work

The plan will cut this into stages that each end in something usable. The
mirror comes first, so the organizer has a use for the app while the workbook
is still the working tool.

1. The repo floor, the database, groups, Google sign-in.
2. The workbook reader on made-up workbooks: every tab, the counts, the Problems list, reading on a schedule.
3. The mirror's screens: the day, 7-day and 28-day views, people, places, what needs you, the week's plan.
4. Messages to copy: reminders, the week, asks, who is free.
5. The petition add-on's screens in mirror mode: progress, who has sheets.
6. The move over: editing, booking and its rules, history and Undo, export.
7. Volunteer pages, personal links, answer pages, refill.
8. Petition changes after the move: deliveries, pickups, handoffs, after-shift counts.
9. The viewer role, and import of a plain list.
