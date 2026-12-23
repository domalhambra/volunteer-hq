# The Welcome email: a workbook script that emails each volunteer after onboarding

Date: 2026-12-07. Approved by Dom on 2026-12-07. Trigger changed to People Status, with a one-time baseline, by Dom on 2026-12-08 (`docs/decisions.md`). Source: the Dec 7 call with Dennis and Lea (items S2-9 to S2-44 in `docs/review/2026-12-07-call-items.md` on the call-map branch) and Lea's Signature Collection Pipeline outline, which Dom pasted into the session.

## Why

Dennis and Lea asked for the email that follows the onboarding call to go out by itself, from Gmail, at no cost. The ideal on the call was that someone is onboarded and the email goes out without anyone opening Messages. The app sends no email (`CLAUDE.md`), and that does not change: this email is sent by a Google Apps Script that Dennis installs in his own workbook, from his own campaign account.

## Words

Dennis and Lea use the app's and workbook's words from now on (Dom, 2026-12-07). Their outline's words map like this:

| Their outline | The app and workbook |
|---|---|
| Volunteer Intake Form (the Google Form is titled "Onboarding Form") | Onboarding form |
| The personal review or intake call | The call. Its result is People's **Status**: `Onboarding call done`. |
| Volunteer Onboarding Email | **Welcome email** |
| Self scheduler | The volunteer's own page (Web app link) |

"Onboarding email" is not used, so it cannot be mistaken for the Onboarding form email.

## What happens

1. Dennis or Lea finish the call and set People's **Status** to `Onboarding call done`.
2. The script finds the row. If the row is due (below), it fills the Welcome email from the Email templates tab and drafts or sends it from the account that installed the script.
3. It writes the result into People's **Welcome email sent** column. That cell is how the script, the app and the organizers know the email went.

A row is due when all of these hold:

- Status is `Onboarding call done`. Spaces at either end, doubled spaces inside and case are ignored. Any other Status (New Signup, Not called, Left message, Maybe, No, or blank) is skipped and not stamped.
- Welcome email sent is blank, and holds no formula.
- Web app link is filled. When it is blank the row is skipped and not stamped: the app writes the link within minutes, and the next run picks the row up.
- Email is filled. When it is blank the cell is stamped `Not sent: no email`, so the organizer knows to call or text.

## The stamp

Welcome email sent holds exactly one of:

- `Sent YYYY-MM-DD`
- `Drafted YYYY-MM-DD`
- `Not sent: no email`
- `Already onboarded`: written once by the baseline (below), never emailed.

The date is the run's date in the script's time zone. An organizer may clear the cell to have the email go again, or type anything to stop it.

## The Email templates rows

The script reads Email templates the way the app does: a row is found by its key in column A, its value is in column C, and other rows are ignored.

| Key (column A) | Value (column C) |
|---|---|
| `welcome subject` | The subject. |
| `welcome email` | The body. |
| `welcome mode` | `Off`, `Draft` or `Send`, case ignored. Anything else, or a missing row, is Off. Installed as Draft. |
| `send as` | The address the script must be running as. Installed as `dennis@jainfordc.com`. |

Fill-ins are the app's: `{first name}` (the first word of Name) and `{your link}` (Web app link), and `{your link}` must be present. A line in [square brackets] is held out of the email, the same rule the app uses, so Lea can leave notes in the text. A subject or body with an unknown fill-in, or without `{your link}`, stops the run for every row and is reported, never sent half-filled.

## Safety

- **Wrong account:** if the account running the script is not the `send as` address (case ignored), or `send as` is blank, nothing is drafted or sent.
- **Two runs at once:** a script lock makes runs one at a time. The stamp is written straight after each email. A run that stops between the two is picked up from its sending record (2026-12-23, `docs/runbooks/workbook-email-sender.md`), so it never sends twice.
- **Quota:** before each send, the script checks the remaining daily quota and stops for the day at zero.
- **Failures:** a run that stops on an error emails the installing account once a day at most, naming the problem and never a cell value.
- **What it writes:** only Welcome email sent, and only on People. It never adds a column, and it stops if Welcome email sent is missing.
- **Logs:** they carry row numbers and counts, never a name, email or link.

## When it runs

`installTriggers()`, which the installer runs once, first runs the baseline (below), then removes the script's old triggers, then adds two:

- **An edit trigger.** A Status set to Onboarding call done is handled within seconds.
- **A five-minute timed trigger.** It catches changes the app writes, because Google's edit trigger does not fire for writes made through the Sheets API.

Both triggers call the same run. A trigger runs as the person who installed it, so Dennis installs it while signed in as dennis@jainfordc.com. The workbook itself stays owned by his personal Gmail.

## The baseline

People already has volunteers at Onboarding call done when the script is installed, and they must not all get the email at once. So `installTriggers()`, before it adds any trigger, writes `Already onboarded` into Welcome email sent for every row whose Status is Onboarding call done and whose Welcome email sent is blank with no formula. Link and email do not matter here. It sends and drafts nothing, leaves every other cell alone, and logs only the count.

It runs once. When it is done it sets the script property `welcomeBaselineDone` to that day (`yyyy-MM-dd`, the script's time zone); while that property is set, running `installTriggers()` again skips the baseline. Because the baseline runs before the triggers exist, the first timed run cannot email those rows.

Volunteers stamped `Already onboarded` get their link from Messages, where an organizer sends the "Their own page" email by hand.

## The app's part

- `welcome` joins the app's emails as "Welcome email", with fill-ins `{first name}` and `{your link}`, and `{your link}` must be present. The app checks the rows on Email templates like any other email and lists a bad one under Problems by name and kind. The app's own words are a starting draft, with [bracketed] lines where Lea's pieces go. The app never offers the Welcome email in Messages: the script sends it.
- People's optional **Welcome email sent** column is read, and the person page shows "Welcome email sent" with what the cell says. Messages never offers the "Their own page" email by itself (an organizer opens it by hand), so the stamp changes nothing there; the person page line is what tells an organizer the Welcome email already went out (2026-12-08).
- The app never writes Welcome email sent.

## Where it lives

- The script: `apps-script/welcome/`. `Core.js` holds the plain rules with no Google calls, and `Main.js` holds the Google calls. Both are pasted into the workbook's Extensions, Apps Script.
- Tests run `Core.js` in Node through `node:vm`.
- The install guide is `docs/runbooks/welcome-email-script.md`.

## Not in this round

- Texts. A workbook script sends only email.
- The confirmation, reminder and after-shift emails. They reuse the same parts.
- Attachments. The instructions and Ankit's note go in as links Lea writes into the body.

## Still to test

- A real run as dennis@jainfordc.com.
- That the jainfordc.com Workspace allows Apps Script and Gmail access.
- That the Workspace allows editing a file owned outside the domain.

Until then, the script is tested in Node, and Dom can run it from his own account on a copy of the workbook filled with made-up rows, with `send as` set to his own address and the mode on Draft.
