# Email Blasts tab: design

Status: waiting for Dom's approval. Dom agreed to the direction and to the drawing on 2026-12-27.

Lands on: Sandbox sheet first, then Live sheet. The web app does not change.

## Why

The organizer sends a group email every few days. The sheet makes three things hard:

- **One box has two meanings.** A tick in Ready for Email Blast on People means "send to this person" before a send and "we sent to this person" after it.
- **The steps are apart.** The organizer ticks people on People, then ticks Send on Email templates.
- **The record does not last.** Clear Email Blast erases the ticks, the time on each tick and the send summary. `Email Blast Sent` stays, but it looks the same after one blast or five.

Success: the organizer can send a blast from one tab without instructions, and can answer "who got which email?" by looking at it.

## What the organizer sees

One new tab, **Email Blasts**, between People and Email templates. Each person has one row. Each blast has one column. The newest blast is always column C.

| | A | B | C | D |
|---|---|---|---|---|
| 1 | New blast | ☐ | Edit the words · result of the last action | |
| 2 | Blast | | Last push for the weekend | Schedule your shifts |
| 3 | Sent to | | Nobody yet | 5 people, Dec 22 |
| 4 | Send to 5 people | | ☐ | |
| 5 | Show only people sent it | | | ☐ |
| 6 | Name | Booked next | Dec 28 | Dec 22 |
| 7 | Ana Ruiz | Sat, Jan 2 | ☐ | Sent Dec 22 |
| 8 | Ben Cole | Not booked | ☑ | Sent Dec 22 |
| 9 | Cara Webb | Not booked | ☑ | Not picked |
| 10 | Finn Moss | Not booked | Not sent: no email address | Not sent: no email address |

The clickable drawing is `../mockups/2026-12-27-email-blasts-tab/index.html`, with made-up people. It is the authority for layout and clicks. This document is the authority for rules and words.

**One rule holds everywhere: a box means "not sent yet", and words mean "this happened".** A ticked box is someone chosen who has not been emailed. Only column C can have boxes.

### What a cell can say

| Cell | Meaning | Look |
|---|---|---|
| ☐ or ☑ | Will not, or will, be sent this blast | Tick box |
| `Sent Dec 28` | Gmail accepted the email | Green |
| `Not sent: ` and a reason | Someone has to fix something | Pink, the sheet's color for "needs a person" |
| `Not picked` | The blast closed and this person was not ticked | Grey |
| `Added later` | The person joined after the blast closed | Grey |
| `Sending` | The script is sending to this person now | Grey |
| `Checking Sent mail` | A send stopped or gave an error, and the script is finding out whether the email went | Grey |

Reasons, in these words: `no email address`, `email address looks wrong`, `no Web app link`, `no longer on People`, `same email as another person`, `address not allowed on this copy`.

A reason shows in place of a box, because that person cannot be sent to. When the problem is fixed, the reason turns into an unticked box.

## What each action does

Every action shows a message when it starts and when it ends. The end message also stays in C1.

**New blast (B1).**

1. Nothing opens in three cases, and C1 says why:
   - someone in column C is still ticked: `5 people are still ticked. Tick Send, or untick them first.`
   - nobody has been sent the blast in column C: `Send the blast in column C first, or change its words.`
   - someone still says `Checking Sent mail`: `Still checking Sent mail. Try again in a few minutes.`
2. Show only people sent it turns off, so every new tick can be seen. Leftover boxes in the old column C turn into `Not picked`.
3. A new column opens at C and the older blasts move right.
4. Names are read again from People and sorted A to Z. A person with no name, no ID, or an ID that two rows share is not listed, and C1 says how many.
5. People who match the starting rule are ticked.
6. If the words on Email templates are the same as the last blast's, C1 says so: `These are the same words as the last blast. Edit them first if you want new ones.` This does not stop a send.

**Starting rule.** A person starts ticked when all of these are true:

- They have a valid email and a Web app link.
- Volunteer prospect is not `N`, and Collect signatures does not start with `No`.
- Status is not `Currently Uninterested`.
- Away until is blank or in the past.
- They have no shift booked from today on.

The rule only suggests. The organizer's ticks decide who gets the email. "Not called yet" is not in the rule, because the organizer sends to people they have not called.

**Send (C4).** The label beside the box counts the ticks as they change. Send goes right away, with no confirm step. If Show only people sent it is on, the first tick on Send only turns it off and says `Everyone is showing again. Check the ticks, then tick Send.`

The script stops before the first email, sends nothing, and says why in C1 when:

- nobody is ticked
- the script is not running as the Send as account, or the From address is not allowed
- the subject or email is blank, or has a fill-in it cannot fill
- the day's email limit is too low for everyone ticked
- someone was already sent this blast and the words have changed since: `The words have changed since this blast went out. Tick New blast to send the new words.`
- People looks as if one column was sorted without the others, which puts emails beside the wrong names
- a row on this tab shows another person's name

Then, for each ticked person, the script does this:

1. Reads their name, email and link from their row on People, found by ID.
2. Checks the record of sends (below). If this person, or this email address, was already sent this blast, it does not send.
3. Writes the send in the record, then sends one email to that person alone.
4. Writes `Sent` with the date in the record, and then on the tab.

If the script runs out of time, the people it did not reach keep their ticks, and C1 says to tick Send again.

**When a send stops or gives an error.** Gmail can send an email and still report an error. The person says `Checking Sent mail`. After three minutes, the five-minute run searches Sent mail. If the email is there, the cell says `Sent`. If it is not, the tick comes back, and C1 says `2 emails did not go. Those people are still ticked. Tick Send to try again.`

**Adding someone later.** After a send, people who were not ticked keep their boxes. The organizer ticks them and sends again. Nobody in the record of sends can get that blast twice, even if someone types or drags a tick over the word `Sent`.

**Show only people sent it (row 5).** The box shows only on a blast that someone was sent. Ticking it hides everyone else. Only one can be on. Unticking it shows everyone. It uses the sheet's own filter, so it follows people when the tab is sorted.

**New people.** The script's five-minute run adds a row for each new person on People, at the bottom, with an unticked box. Older blasts say `Added later`. A person removed from People keeps their row and history.

**Blast name (row 2).** A yellow cell. It starts as `New blast`. If it still says that at the first send, it becomes the email's subject without `{first name}`.

## What stays, moves and goes

| Piece | Now | After |
|---|---|---|
| Subject, email and Test draft | Email templates | Stay there. C1 links to them |
| Safety checks, one email each, no Bcc, no repeats | `Blast` in the private script folder | Stay, read the new tab, and use the record of sends in place of a note on each tick |
| `Email Blast Sent` and `Blast Error:` labels on Email Status | People | Stay. The web app shows this column on a person's page |
| Choosing people | Ready for Email Blast on People | Moves to column C |
| Send Email Blast | Email templates | Moves to C4. Its row stays and says `Choose people and send on the Email Blasts tab`, so nothing below it moves |
| Clear Email Blast | Volunteer HQ menu | Removed |
| Ready for Email Blast column | People | Hidden, and the script stops reading it. Deleted after January 3, because deleting it moves every column after it |

This retires two decisions in `../../decisions.md`: ticks stay on after a send (2026-12-22), and the script never clears ticks (2026-12-27). A tick now turns into words in the same cell, so nothing is cleared and nothing is lost.

## Rules for the builder

- **Rows are matched by ID, never by position or name.** ID is a fixed value in a hidden column. Name is a fixed value the script refreshes. A list of names made by one formula would slide past the ticks when People is sorted, and the wrong person would get the email.
- **Booked next agrees with Home.** It uses the same meaning of an upcoming shift as the hidden `Volunteer steps` tab (`Next shift to confirm` and `Next confirmed shift`), so the two tabs never disagree.
- **A hidden tab is the record of sends, and the visible tab is a picture of it.** It holds one line for each person and blast: the blast, the person's ID, the address used, the result and the time. It also holds each blast's exact subject and email, which the two word checks read. Only the script writes to it.
- **The record decides who was sent, not the cell.** The five-minute run writes the words again from the record, so a `Sent` that was typed over, dragged over or put on the wrong row comes back. It never changes a tick, except to bring one back after a failed send.
- **Reuse the two checks the Welcome email has:** `welcomeMailWent_` in `apps-script/welcome/Main.js` searches Sent mail, and `welcomeCheckPeopleSort` in `apps-script/welcome/Core.js` spots a sort of one column on People.
- **It runs from the installed edit trigger** (`onEditWelcome` in `apps-script/welcome/Main.js`), so emails go from the campaign's account. No new permission is needed.
- **New blast, Send and the five-minute run share the script's lock,** so a column can never open during a send.
- **Logs hold counts and error kinds only.**
- **The tab is protected with a warning,** except New blast, Send, Show only, the blast name and column C. Sheets can protect cells but not boxes, so column C stays open. The record covers what happens there.

## Approaches considered

| Approach | Trade-off |
|---|---|
| **A. One new tab, reusing today's send code (picked)** | Fixes all three problems. Moves nothing that exists. The organizer learns one new tab |
| B. Keep ticking on People and add a log tab | Smallest change. The box with two meanings stays, and so do the two places to click |
| C. New tab, and write each email as a Gmail draft | Best formatting. The organizer also uses a second Gmail account, so a draft can be saved where the script cannot see it. Left for later |

Dom picked A on 2026-12-27.

## Not in this change

- Writing the message as a Gmail draft.
- Counting who booked after a blast. Shifts already notes when each confirmation went out, so it can be added.
- Marking bounced emails. A bounce still says `Sent`, and the notice goes to the campaign's inbox.
- Email opens, scheduled sends and Bcc.
- The campaign's large list. It stays in the campaign's own email tool.

## How it goes live

1. Build and test on the Sandbox, holding the Sandbox lock. Start from the newest script. Other finished changes may be on the Sandbox and not yet on Live.
2. Wait until the organizer has sent the blast planned for this week with today's steps.
3. Get Dom's yes. The sheet's structure is locked until January 3, so this is an exception. New tabs move nothing.
4. On Live: take a snapshot, add the two tabs, and fill in the past blasts from the dated notes on Email Status, in the record first. For those columns, a person with no note says `Not picked`.
5. Push the script, change the Send row, and hide the People column.
6. Run the format check on both sheets. On Live, look only. Never tick Send on Live as a test.
7. Tell the organizer, and update the visual guide, the pitfalls document, Developer Decoded, the handbook, the runbook and `../../decisions.md`.

**To undo:** push the earlier script, put the Send row back from the snapshot, and show the People column again. The new tabs can stay, because nothing else reads them.

**After January 3:** delete Ready for Email Blast from People, and review the Collect signatures part of the starting rule. It fits the petition push and may not fit the work that follows.

## Done when

Each of these is seen working on the Sandbox with real Gmail, sent only to Dom's test addresses:

1. New blast opens a column with the right people ticked, and refuses in each of its three cases.
2. Send emails exactly the ticked people, once each, and each tick turns into `Sent`.
3. A second Send in the same column emails only the people ticked since.
4. Changed words stop a second Send in the same column, but not when nobody was sent the blast.
5. Each reason a person can't be sent to shows in the right words, and a fixed one turns into an unticked box.
6. A tick dragged over `Sent` emails nobody again, and `Sent` comes back within about five minutes.
7. Two people with one address get one email, also after the first person's row is deleted.
8. Sorting only the Email column on People, or only the Name column on the new tab, stops Send.
9. Sorting the new tab or adding a person during a send emails nobody wrongly. A result that lands on the wrong row is corrected within about five minutes.
10. A send stopped halfway, and a send where Gmail gives an error, email nobody twice.
11. Show only people sent it stays right after a sort, and New blast and Send never leave a ticked person hidden.
12. Someone added on People shows up within about five minutes.
13. An old row, the newest row and a blank row each take a tick by hand.
