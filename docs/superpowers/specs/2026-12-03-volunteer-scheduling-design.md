# Volunteer HQ: design for version 1

_2026-12-03. Status: draft, waiting for Dom's approval. No product code exists.
Nothing is built until this document is approved._

Mockups: https://claude.ai/artifact/XUmwdZjqjbkuo2VvbGsn1a (39 screens, private
to Dom). Screen numbers in this document are the numbers on that canvas. Every
name, phone number, address and count in the mockups is made up. Where a
mockup and this document differ, this document wins.

Source handoff: Plateworks OS,
`00-09 System/01 Docs/superpowers/handoffs/2026-12-02-volunteer-scheduling-app-brainstorm.md`.

## 1. What this is

Volunteer HQ is a web app that schedules volunteers. It replaces a Google Sheet
and its script, also called Volunteer HQ, that one campaign uses today. It is a
Plateworks Tools product for any group that schedules volunteers. Petition
tracking is an add-on that a group turns on.

**Who it is for.** An organizer who finds a spreadsheet overwhelming: someone
who loses the thread in a wide grid, works alone and late, and needs the screen
to say what to do next. The interface must make volunteer coordination simple
for a person with ADHD or a learning disability.

**Success.** The first organizer is glad to bring a volunteer list into the app
and starts to use it without help.

**Version 1 is feature parity with the spreadsheet**, with the changes this
document names. It uses email and the web only.

## 2. People who use it

| Role | Signs in | Can do |
|---|---|---|
| Organizer | Emailed sign-in link | Everything in the group. |
| Viewer | Emailed sign-in link | Read the schedule and the petition progress. No phones, no addresses, no edits (screen 39). |
| Volunteer | No password. A personal link in each email. | See and change their own shifts, take open spots, say when they are free. |
| Runner | No sign-in | A person who delivers or picks up petition sheets. Gets one email with two answer buttons. |
| Operator | Private admin form | Dom. Creates a group and invites its first organizer. |

## 3. Scope

### In version 1

- People: one record per person, contact history, reminders, labels, notes.
- Places with repeating shifts. One-time events, which can be private.
- Booking with a capacity rule and a double-booking rule.
- Three states for a person on a shift: pencilled in, booked, confirmed.
- A plus one: an informal extra person who takes no spot.
- One schedule at three zooms: 1 day, 7 days, 28 days.
- Volunteer sign-up page and personal shift page.
- The day-before reminder, with answers that confirm or free the spot.
- Refill: who fits a spot that opened.
- Weekly availability, and the week's priorities.
- A list of what changed, with Undo.
- Import of the Volunteer HQ workbook, and import of a plain list.
- Export of everything as one spreadsheet.
- Petition add-on: progress to a goal, who holds sheets, deliveries and pickups, handoffs, after-shift counts.

### Not in version 1

- Text messages sent by the app.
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
9. **Readable by default.** Atkinson Hyperlegible, body text 18 px or more, touch targets 44 px or more, contrast at WCAG AA, every state shown by words and shape as well as color, full keyboard use, no emoji.
10. **The same marks everywhere.** A filled dot is a person booked. A dashed dot is a person pencilled in. An amber ring is an open spot.
11. **Least exposure.** A person's phone and address appear only where the task needs them, and only to the person who needs them.

The colors, type and spacing in the mockups are placeholders. Final values come
from the Plateworks color and typography canon when the build starts.

## 5. Words the app uses

| Word | Meaning |
|---|---|
| Place | A regular location with repeating shifts. |
| Event | A one-time thing with a date. It can be private. A long event can be split into several shifts. |
| Shift | One place or event, on one date, from a start time to an end time. |
| Spot | One position on a shift. A shift has a number of spots. |
| Pencilled in | The organizer asked the person and is waiting. The spot is held. No email goes to the person. |
| Booked | The person said yes. The confirmation email went out. |
| Confirmed | Booked, and the person answered the reminder with "I'll be there". |
| +1 | The person brings someone. No name, no email, no spot. |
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
| 19 Email the week | A preview of the week sent to named staff. Private events are left out by default. The organizer can send it or copy it. |
| 25 Week's plan, 27 Set the priorities | Up to four priorities for the week, how many people each still needs, and the people who are free and not placed. |
| 33 Fill a spot, 34 Ask someone | People who fit a spot that opened, best fit first. "Ask" pencils the person in and gives words to copy, with a link the person taps to answer. |
| 35 Ask who is free | Addresses to copy into Bcc, a subject and a message to copy, and a button that records the date asked. The app sends nothing. |
| 37 What changed | Everything since the organizer's last visit: what needs them, and what took care of itself. |
| 38 Take a copy | One spreadsheet of everything. |
| 24 After a shift | Who showed up, came late or didn't show, and +1. With the petition add-on it also asks for signatures and where the sheets are now. |
| Settings (no mockup) | Who can sign in: add or remove an organizer or a viewer by email. Reminders on or off. Time zone. Add-ons. |
| 7, 8, 10, 16, 20 First visit | Bring in the workbook, see where each tab and column goes, then add a place. |

### Volunteer (phone first)

| Screen | What it does |
|---|---|
| 4, 5, 6 Sign up | About you, pick spots, you're in. Each place shows its address. |
| 3 My shifts | The next shift with two answer buttons, then open spots. |
| 30 Reminder email | The day-before email. |
| 31, 32 I can't make it | One check page, then a page that confirms, offers "Put me back", asks why (optional), and offers other spots. |
| 36 When are you free | Days, time of day, parts of town. |

### Petition add-on

| Screen | What it does |
|---|---|
| 21 Progress | The count toward the goal, the pace needed against the pace held, a 7-day forecast from booked shifts, signatures per volunteer per shift by place. |
| 22 Who has sheets | Each holder, sheets out, days held, and the next step as a button. |
| 28 Plan a delivery or pickup, 29 Does the runner know | Who goes, when, where. "Save and email" or "Save". Plain "Save" asks whether to tell the runner and gives words to copy. |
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

| From | Action | To | Email |
|---|---|---|---|
| none | Organizer pencils in | Pencilled in | none |
| none | Organizer books, or volunteer takes a spot | Booked | Confirmation to the volunteer |
| Pencilled in | "Said yes", or the person taps yes on the ask link | Booked | Confirmation |
| Pencilled in | "Said no", or the person taps no | Declined | none |
| Pencilled in | The shift starts with no answer | Lapsed | none |
| Booked | "I'll be there" | Confirmed | none |
| Booked or Confirmed | "I can't make it", confirmed on the page | Cancelled | none to the volunteer. The organizer gets a "needs you" item. |
| Booked or Confirmed | Organizer moves or removes the person | Moved or Cancelled | Notice to the volunteer |
| Cancelled | "Put me back", while the spot is still free | Booked | none |

The full set of states is pencilled in, booked, confirmed, cancelled, moved,
declined and lapsed. Only the first three hold a spot. A booking row is never
deleted.

- **Moving** a person marks the old booking Moved and makes a new booking on the new shift as Booked.
- **"Put me back"** after the spot was taken says so and offers other spots.
- **An organizer can answer for a volunteer.** "Coming" and "Can't make it" on the people list do what the volunteer's own buttons do.
- **"I'll be there"** works from the reminder email and from My shifts, once the shift is less than 48 hours away.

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
by email address, ignoring case, and then by phone digits. A match adds to that
person and overwrites nothing: new answers are stored as sign-up answers for the
organizer to read. No match makes a new person marked New.

**After a shift**, each booking records showed up, came late, or didn't show.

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

## 8. Emails the app sends

Each email goes to one person and is caused by one action or one booking.

| Email | To | When |
|---|---|---|
| Sign-in link | Organizer, viewer | They ask to sign in. |
| Invitation | New organizer or viewer | An organizer or the operator adds them. |
| You're in | Volunteer | They sign up. Carries their personal link. |
| Booking confirmation | Volunteer | They are booked. Never when pencilled in. |
| Day-before reminder | Volunteer | 5 pm the day before a shift. |
| Shift changed | Volunteer | An organizer moves or removes them. |
| Can you take this spot | One volunteer | The organizer picks "Email it from the app" on screen 34. |
| The week | Named staff the organizer picks | The organizer sends it from screen 19. |
| Delivery or pickup request | One runner | The organizer picks "Save and email" on screen 28. Petition add-on. |
| Your weekly copy | Organizer | Optional. A link to the export, never the file. |

The app never sends one message to many volunteers. It never sends a text.

- **Emails wait two minutes.** An Undo inside that time sends nothing. An Undo after it sends "Shift changed".
- **A booking made after 5 pm the day before** gets the confirmation only.
- **A person already confirmed** still gets the reminder, worded as "See you tomorrow", with only "I can't make it".
- **Imported bookings send nothing at import.** Reminders are off for a new group until an organizer turns them on. The switch says how many people get one that evening.
- **"The week" recipients** are a saved list of names and addresses that the organizer keeps on screen 19.

**Answer links are safe against mail scanners.** Mail software opens links to
check them. A link in an email therefore only opens a page. The change happens
when the person taps a button on that page (screen 31). This applies to "I'll be
there", "I can't make it", the ask link and the runner's two buttons.

Emails come from a Plateworks sending domain with the group's name as the
sender name. A reply goes to the organizer.

## 9. Privacy

- A volunteer sees their own details and the open spots. A volunteer sees a shift partner's first name only.
- A viewer sees short names. No phones, no addresses, no notes.
- A runner gets one volunteer's address, in one email, for one errand.
- Private events are hidden from the sign-up page and the open-spots list, from the week email by default, and from viewers unless an organizer turns that on for a viewer. A volunteer whom the organizer books onto a private event sees it on their own page and gets its emails.
- Notes and Good to know labels are for organizers only.
- Personal links are long random tokens. A link can be turned off and replaced.
- The shared "when are you free" link shows nothing about any person. The page asks for an email address and fills nothing in. "Pick an open spot now" on that page books nothing on a typed address: it emails the person their own link.
- The export file holds phones and addresses. The page says so. The weekly copy is a link behind sign-in.
- Every group's data is separate. Every query is scoped to one group, and a test proves that one group cannot read another's rows.
- Real volunteer data never enters this repo: no rows in code, specs, tests or fixtures.

## 10. Import

Two paths.

**The Volunteer HQ workbook** has its own importer, because the first organizer
must lose nothing. The organizer pastes the Google Sheet link (screen 7).

| Workbook tab | Goes to |
|---|---|
| People | People. All 21 columns are placed (screen 20). |
| Shifts | Bookings on shifts, with status and after-shift counts. |
| Locations | Places. |
| Events | Events. "Confidential" becomes Private. |
| Availability | Availability by person and week. |
| Priorities | Priorities by week. |
| Petition sheets, Sheet handoffs | The petition add-on. |
| Signups, Phone & text signups, Form responses (raw) | Each answer goes to its person's page as sign-up answers. A person or booking that is not already there is added. |
| How to use, Calendar, Tally, Problems, Form slots, Calendar data | Not imported. The app computes these. Screen 8 must name all six. The mockup names four. |

Status mapping: Asked becomes Pencilled in. Tentative becomes Booked. Confirmed
stays Confirmed. Moved and Cancelled stay on the person's history.

Rules for the importer:

1. Every cell becomes a field, a note, or stays in the kept copy of its original row. The organizer can open the original row from the person's page.
2. Counts balance for every tab: rows in, rows placed, rows left behind. The target is zero left behind, and the screen shows the three numbers.
3. The workbook is only read. The app never writes to it.
4. An import can be undone as one step and run again. Running it twice does not make duplicates.
5. Before the first real import, the importer is rehearsed on a private copy of the workbook, and the counts are checked by hand.
6. Tests use made-up rows that have the real tab names and column headers.

**Any other list** (Excel or CSV): the organizer matches columns to fields
(screen 10). A column with no match is kept as a note. A column whose header
names contributions or donations is set to "Leave out" before the organizer
sees it, and a column left out is stored nowhere. This is the one exception to
rule 1.

## 11. Petition add-on

- A goal and a date. Three numbers, each with one owner:
  - **Collected** is the volunteer's own count for a shift, on `booking`.
  - **Turned in** is the count on sheets the campaign now holds, from handoffs to the campaign. Filing with an election board is outside version 1.
  - **Validated** is the count the campaign checked and found good. An organizer records it with "Record a check" on the progress page: the date, how many were checked, how many were good. It is stored in `signature_batch`.
- "In hand" is validated plus turned in and not yet checked. Signatures still with volunteers are shown as an estimate and are not in the count.
- A sheet request comes from the sign-up page, from the volunteer's own page, or from an organizer on the person's page.
- The progress page follows the dataviz rules used for the mockup: one headline number, a unit grid, a pace line, a forecast, ranked bars, a table view of every chart, and no meaning carried by color alone.
- A person can be marked "Can deliver and pick up petition sheets". Those people are the runners offered on screen 28. People who cover the volunteer's part of town come first. The app measures no distances.
- A delivery or pickup is a plan first. The sheets and counts change only when it is marked done, by the runner from the email or by the organizer.
- "Left at a drop spot" asks which spot, where exactly, and when.
- DC resident (Y, N, ?) is a field on the person, shown when the add-on is on.

## 12. History and Undo

Every change writes one line: who, when, what. Screen 37 reads those lines. An
Undo reverses one line when that is still possible. If it is not, the app says
why. Lines are never edited or deleted.

## 13. Export

One Excel file. Tabs use the workbook's names: People, Shifts, Locations,
Events, Availability, Priorities, Petition sheets, Sheet handoffs, and History.
A group that leaves takes everything.

## 14. Data

One Postgres database. Every table except `org` carries `org_id`.

| Table | Holds |
|---|---|
| `org` | A group: name, time zone, add-ons, sender name. |
| `member` | An organizer or viewer: email, role, may see private events. |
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
| `email_log` | Every email sent, and why. |
| `change` | The history lines. |
| `import_run`, `import_row` | Each import, and every original row. |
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
- Resend for email, on a Plateworks sending domain.
- A scheduled function sends reminders and extends shifts.
- The Google Sheets API reads the workbook for import, with read-only access that the organizer grants once.
- Secrets live in the host's environment settings and in the macOS login Keychain, never in a file.

**Tests.** Rules first: capacity under two bookings at once, double booking,
every state change in section 7, one group never reading another's rows, import
counts that balance on made-up workbooks, an import run twice, every "needs you" trigger, and the two-minute email wait. Each page is
checked for keyboard use and contrast. Email links are tested as a scanner
would open them.

**Docs.** The repo is documented to the Plateworks documentation standard, at
the Large tier with a handbook, because it has several surfaces and a
non-technical user. The floor files are the first task of the plan.

## 16. Open decisions

Each has a recommendation. Dom decides.

| # | Question | Recommendation |
|---|---|---|
| 1 | The stack in section 15. | As written. |
| 2 | Who creates a group? | Dom, by hand, through a private admin form. The organizer gets an invite. Self-service waits. |
| 3 | When does the first campaign move? | It stays on the workbook through its January 6 deadline. The importer is rehearsed on a copy before then. The move happens after. |
| 4 | Which signatures count toward the goal? | Validated plus turned in. Estimates are shown apart. |
| 5 | Do the field director and the candidate sign in? | Yes. The field director as an organizer, so priorities are set at the source. The candidate as a viewer. |
| 6 | Does a viewer see private events? | Off by default, set per viewer. |
| 7 | Drop spots: a saved list, or typed each time? | A saved list with "Somewhere else". |
| 8 | What does the organizer's phone cover? | Booking and tomorrow's list. The rest is laptop first and must still work on a phone. |
| 9 | Name, address, and Johnny Decimal home. | Volunteer HQ, at a `plateworks.org` subdomain Dom picks, as project 51. |
| 10 | Pricing, and how it is sold. | Not in this version. |

## 17. Order of work

The plan will cut this into stages that each end in something usable:

1. The repo floor, the database, groups, sign-in.
2. People, places, shifts, booking and its rules, the day view.
3. Volunteer sign-up, personal links, the confirmation and reminder emails, cancel and refill.
4. Week and 28-day views, availability, priorities, what changed, export.
5. The workbook importer, rehearsed on a copy.
6. The petition add-on.
7. The viewer role and the week email.
