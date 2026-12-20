# VHQ 2.0: the brief for the first build

## 1. What this is

VHQ 2.0 schedules volunteers for a small campaign team, with no spreadsheet.
A campaign brings its own steps. Plateworks fits the app to those steps once, at set-up, and the organizers learn it once.
The aim is that a new campaign runs in the app quickly, with as little to learn as possible.

The first build is one working path, not a set of panel parts (Dom, 2026-12-15).
Panel contracts come later, taken from what the path and a second campaign both used.
This page replaces the order of work in `docs/primitives/next-session.md` section 5.

## 2. Who it is for

1. **The organizer.** One list each morning. Each line is one thing to do, and it goes away when that thing is done.
2. **The volunteer.** No login. A personal link, plain sentences, one shift at a time, readable on a phone.
3. **Whoever reports the totals.** Numbers they can trust, each one opening the records behind it.

## 3. The first path

One made-up volunteer in one made-up petition campaign, first on Local, then on the Sandbox.
The campaign's settings: screening on, paper on, verify on, every message sent automatically, and the campaign's own timezone for days and times.
Sign-up asks for a name, a phone number, an email and an area.

The path:

1. They sign up.
2. An organizer calls them and clears them to book.
3. They book a shift.
4. They get blank sheets.
5. A booked message and a reminder go out, to allow-listed addresses only.
6. The shift ends, and they report their signature count.
7. The sheets come back. An organizer counts them, then verifies them.
8. The organizer's list is empty, and the three totals (reported, counted, verified) are right. Each total opens its records.

The first path needs plain working pages only. Screen design comes after it.

The first path is done when every case marked **Path** in `docs/vhq-2/day-one.md` passes as a test, and a person walks the path on the Sandbox.

## 3a. Addresses

Every campaign lives at `vhq.plateworks.org` (Dom, 2026-12-20). A campaign's short name is set once at set-up and never changes, because links carry it.

| Who | Address |
|---|---|
| Anyone signing up | `vhq.plateworks.org/<campaign>` |
| A volunteer's Volunteer Scheduling Page | `vhq.plateworks.org/<campaign>/v/<their link>` |
| Staff signing in | `vhq.plateworks.org/sign-in` |
| Staff pages | `vhq.plateworks.org/<campaign>/staff/...` |

## 4. The second milestone: a second campaign

Fit a second made-up campaign, a phone bank with no paper, by changing its settings and words only.
Count the lines of code that had to change, and time the fitting. The aim is zero lines. Dom sets the time target.

## 5. What to store, and what to work out

Store six things: Person, Place, Opening, Commitment, Hand-off, and the history of every change and message.
A Commitment usually sits on an Opening. It may hold a day with no place yet (day-one case 17).
Each campaign's steps, switches, words and goal live in one settings file.

Work out, and never store: a Commitment's status, whose move it is, the organizer's list, the messages that are due, and the totals.
Then nothing on screen can disagree with the records.

Build the first path this way. It is a proposal, and Dom has not decided it. It changes `docs/primitives/model.md` in two ways:

1. Step, Goal and Workspace become settings, not stored records.
2. Status words are worked out from what happened, not set by hand. Staff still see the same words.

If the first path shows that something must be stored, store it and record why in the new repository's decisions.

## 6. Rules the first path must keep

The full rule set is `docs/primitives/model.md` section 4. These are the ones a first build most often breaks:

1. An Opening never holds more Commitments than spots. A person never holds two Commitments that overlap. Check both on every save, undo included.
2. Every line on the organizer's list names the one action that clears it.
3. Each message goes once. A change of time or place after a message sends one "changed" message. Opening a page never sends anything.
4. A person with no email turns a due message into a "phone them" line. Nobody is skipped in silence.
5. A volunteer never writes over what staff recorded.
6. Undo puts back exactly one save, meaning everything one action changed. It refuses if the record changed since.
7. There are no runners. Staff dropped the role on 2026-12-09, though `docs/primitives/model.md` 4.6.6 and decision 9 still name it.
8. Real volunteer data never enters Local, the Sandbox, tests or logs. Logs hold counts, record numbers and error kinds only.

## 7. What a throwaway proof showed (2026-12-15)

A small core with no screens tested this model: about 260 lines and 35 tests.
It kept the spot limit while 20 separate programs raced for one last spot, five times over.
It ran 10,000 random actions without breaking a rule, and every line on the list could be cleared.
It ran the phone-bank campaign on changed settings and words alone.
When 10 rules were broken on purpose, the tests failed all 10 times.

The session that wrote it had seen the old app, so the proof stays out of the new repository. Do not ask for it.
Every behaviour it tested is a case in `docs/vhq-2/day-one.md`.

## 8. Still open: do not decide these in code

1. **Staff sign-in.** Use a stand-in on Local until Dom chooses the method.
2. **The fitting target.** Dom sets how fast a new campaign must be fitted.
3. **The second campaign.** It could be made-up, or the current candidate's campaign after 6 January.
4. **Storing or working out status.** Section 5 is the starting point, not a decision.
5. **The stack and the Sandbox.** `docs/vhq-2/foundation.md` proposes them, as a draft for Dom.
6. **The other cases.** `docs/vhq-2/cases.md` stays as it is. Build only from `docs/vhq-2/day-one.md` until Dom decides what happens to the rest.

## 9. How the build runs

1. Dom approved creating the new repository on 2026-12-15. It is `domalhambra/vhq-2`, private.
2. Work follows `docs/primitives/development-system.md`: Change numbers, a preview branch, and the Sandbox before Live.
3. Every Change meets `docs/vhq-2/foundation.md`: the stack, the database rules, the tests and the checks. Change 1 sets that up before any feature.
4. A fresh session builds. It reads this page, `docs/vhq-2/foundation.md`, `docs/vhq-2/day-one.md`, `docs/primitives/model.md` section 4 and `docs/vhq-2/principles.md`.
5. It reads no code from the current app.
