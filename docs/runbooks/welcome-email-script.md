# Install the Welcome email script

Status: current

This guide is for Dom and Dennis. It puts a small script into the Volunteer HQ workbook that drafts or sends the Welcome email from Gmail after a volunteer's onboarding call. Nobody has followed it yet. The rules it follows are in `../superpowers/specs/2026-12-07-welcome-email-script-design.md`.

## What it does

When you set a volunteer's **Status** on People to `Onboard Call Done, Send Welcome`, the script finds the row, fills the Welcome email from the Email templates tab, and drafts or sends it from your campaign Gmail. Then it writes what happened into People's **Email Status** column (called **Welcome email sent** before; the script reads either name):

- `Welcome Sent` chip, with the note line `Welcome sent 2026-12-08`: the email went.
- `Welcome Sent` chip, with the note line `Welcome drafted 2026-12-08`: a draft is waiting in your Gmail Drafts. Hover the cell's note to see the date.
- `Email Error: No Email Address` chip, with the note line `Welcome not sent 2026-12-08: no email address`: Email is blank. Once Email is added (and Web app link is filled), the next run sends the email, removes the error chip, and writes `Welcome Sent`.
- `Email Error: Needs Web App Link` chip, with the note line `Welcome not sent 2026-12-08: needs Web app link`: Web app link is blank. Once the app fills in the link (and Email is filled), the next run sends the email, removes the error chip, and writes `Welcome Sent`. (If both are blank, both chips and note lines are written.)
- `Email Error: Not Ready for Individual Email` chip, with the note line `Welcome not sent 2026-12-30: Ready for Individual Email is not ticked`: Status is a Send Welcome choice, but the box is not ticked. Tick the box and the chip clears as the email goes. Changing Status clears it too.

Picking `Onboard Call Done, Send Welcome` on a row with blank Email as a single-cell edit is blocked by the workbook's simple `onEdit` trigger: it restores the old Status and shows a toast ("Add an email address first, then pick Send Welcome."). Pastes are not blocked and fall to the error chip. On a People edit, `onEditWelcome` runs only when the edit touches `Name`, `Email`, `Status`, `Web app link`, `Email Status`, `Ready for Individual Email` (when present), or `ID` (edits to other columns like `Next step` or `Notes` skip the edit pass; the five-minute run still checks every row). When `Status` was edited and Email is blank, the edit pass skips writing `Email Error: No Email Address` so it does not race the simple `onEdit` revert; the five-minute run writes it if needed. When Google stops the simple `onEdit` trigger before it can revert, the Status stays and the five-minute run writes that chip.

`Not Called, Send Welcome` (2026-12-25) sends the same email, under the same rules, to someone nobody has called yet. After the call, changing Status to `Onboard Call Done, Send Welcome` sends nothing more, because `Welcome Sent` is already there. `Email Blast Sent` does not hold the Welcome email back: someone who got the Email Blast still gets the Welcome email.

### Ready for Individual Email checkbox

When People has a `Ready for Individual Email` checkbox column (right after `Ready for Email Blast`), the two Send Welcome choices (`Onboard Call Done, Send Welcome` and `Not Called, Send Welcome`) send only when that box is ticked (`true` or pasted text `TRUE`). Status alone sends nothing and writes no error chip. Order does not matter: Status then tick, or tick already present then Status, both send from either an edit or the five-minute run.

- When the column has never been present on People, the script works as before and sends on Status alone.
- Once the script sees `Ready for Individual Email`, it remembers that in Script Properties (`welcomeReadyColSeen`). If the column is later renamed or removed, no Welcome email goes out, and the once-a-day alert names `Ready for Individual Email`. It never falls back to sending on Status alone.
- The box works like a button: after sending (or drafting in `Draft` mode), the script unticks it. When a ticked row is refused (Status is not a Send Welcome choice, or the person already has `Welcome Sent`, `Personal Welcome Sent`, or `Personal Email in Draft`), the script unticks it and shows a pop-up explaining why and what to do. Pasting several ticks judges each row on its own and sums up refusals by count in one pop-up. Pop-ups never hold a name, an email, or a link.
- When Status is changed by hand to a Send Welcome choice and the box is not ticked, a pop-up says: `Not sent yet. Tick Ready for Individual Email to send it.`
- Missing Email or Web app link writes `Email Error` chips and notes only on a ticked row, and leaves the box ticked so the email sends on its own once the missing field is filled in.
- The two Draft Personal Welcome choices do not use the box: they save a Gmail draft as before, including asking for a new draft on a hand Status edit.
- When `welcome mode` is `Off`, nothing is sent and ticks stay as they are.

The two Draft Personal Welcome choices (2026-12-27) save that one person's Welcome email in Gmail Drafts, whatever `welcome mode` says, unless it is `Off`. Email Status gets `Personal Email in Draft`. On each five-minute run the script looks for that draft in Gmail (`welcomeFollowDrafts_` in `apps-script/welcome/Main.js`): once it was sent to the person's address, the label becomes `Personal Welcome Sent`. If it is in neither Drafts nor Sent, which a scheduled send also looks like, the label stays and gets a note. When Gmail does not answer, nothing changes. Both labels hold back any other Welcome email.

A change of Status by hand to a Draft choice, from any Status but the other Draft choice, makes a new draft even for someone already emailed (2026-12-28). `welcomeAskNewDraft_` stores the request in Script Properties as `welcomeRedraft:<People ID>`, and the run that makes the draft removes it, so a busy or failed run only delays the draft. The request is dropped, with no draft, when the last draft is still in Gmail Drafts or Status has moved off the Draft choices.

To send the email again to someone, clear the `Welcome Sent` chip in their Email Status cell while Status stays on either Send Welcome choice (and tick `Ready for Individual Email` when that column is on People). To skip the Welcome email, use `Onboard Call Done, Don't Welcome` in Status instead. Legacy stop or sent words (`Welcome`, `No Welcome`, `Already onboarded`, `skip`, `Not sent: no email`) still block a send if left in Email Status.

## Moving from Welcome email sent to Email Status (retired 2026-12-18)

Retired on 2026-12-18 (superseded by the Status rework). `migrateEmailStatusDryRun` and `migrateEmailStatus` in `apps-script/welcome/Main.js` are now no-op stubs kept only so old triggers or calls do not emit retired chips. If a sheet needs the chip dropdown set by hand, select the `Email Status` column on `People`, open **Data > Data validation**, choose **Chip** and tick **Allow multiple selections**.

## Who does what

- **Dom does steps 1 to 3**, as an editor of the workbook, from Dom's own account: the People column, the Email templates rows, and pasting the script in.
- **Dennis does step 4**, signed in as **dennis@jainfordc.com**: running the install once and selecting Allow. The script runs and sends as whoever does step 4, so it must be Dennis's campaign account. If anyone else does it, the send as check stops every run and nothing is drafted or sent.
- **Step 5**, the test, can start with either of them, but the draft lands in the campaign Gmail, so Dennis checks it.

## What you need

- For steps 1 to 3: edit access to the workbook.
- For step 4: dennis@jainfordc.com signed in to Google, with edit access to the workbook.
- The three files from the app's code: `apps-script/welcome/Core.js`, `apps-script/welcome/Main.js` and `apps-script/welcome/appsscript.json`. Dom can send them to you.

## Step 1. Add the column on People (Dom)

1. Open the People tab.
2. In the first empty column on the right, type this header exactly: `Email Status` (`Welcome email sent` also works)
3. Leave the cells under it blank.

## Step 2. Add four rows to Email templates (Dom)

On the Email templates tab, add these four rows below the others. The name goes in column A and the value in column C. Leave column B as you like.

| Column A | Column C |
|---|---|
| `welcome subject` | The subject line, for example `Welcome to the team, {first name}` |
| `welcome email` | The words of the email. It must have `{your link}` in it somewhere. |
| `welcome mode` | `Draft` |
| `send as` | `dennis@jainfordc.com` |

About the words:

- `{first name}` becomes the first word of the volunteer's name.
- `{your link}` becomes the volunteer's own page (their Web app link). It must be there.
- No other fill-ins work in this email. If the script finds one, it sends nothing and emails you about it.
- A whole line in [square brackets] is left out of the email. Use it for notes to yourself or to Lea, like `[Lea: add the instructions link here]`. A typed link, `[words](https://address)`, is not a note, and its line is sent.

## Step 3. Put the script in the workbook (Dom)

1. In the workbook, open **Extensions**, then **Apps Script**. Any editor's account can do this step.
2. The workbook already has its own script in there. Leave every file that is already there alone.
3. Next to **Files**, select the plus sign, then **Script**. Name it `WelcomeCore`. Delete what is in the new file, and paste in all of `Core.js`.
4. Do the same again for a file named `WelcomeMain`, and paste in all of `Main.js`.
5. Select the save icon.
6. Open **Project Settings** (the gear on the left). Check that the **Time zone** is (GMT-05:00) Eastern Time. Turn on **Show "appsscript.json" manifest file in editor**.
7. Back in the **Editor**, open `appsscript.json`. Do not replace it. Instead:
   - If it already has an `"oauthScopes"` list, add each scope from our `appsscript.json` that is not already there.
   - If it has no `"oauthScopes"` list, leave it as it is. Google then works out the scopes by itself.
   - Save.
8. In the workbook, open **File**, then **Settings**, and check that its time zone is also Eastern Time. If the two time zones differ, the script stops and emails you.

## Step 4. Turn it on (Dennis)

1. Sign in to Google as dennis@jainfordc.com, open the workbook, then **Extensions**, then **Apps Script**. Check the account shown at the top right is dennis@jainfordc.com.
2. In the Apps Script editor, open `WelcomeMain`.
3. In the list of functions at the top, pick `installTriggers`, then select **Run**.
4. Google shows a permission screen. Pick dennis@jainfordc.com, check what it asks for (your spreadsheet, making and sending Gmail, running on a schedule, and your email address), and select **Allow**. If Google says the app is not verified, select **Advanced**, then go to the project. This is your own script.
5. The old `Already onboarded` baseline was retired on 2026-12-18: `Onboard Call Done, Send Welcome` in Status alone controls who gets the Welcome email, so `installTriggers` marks `welcomeBaselineDone` without writing any chip to `People`.
6. When it finishes, open **Triggers** (the clock on the left). You should see two: `onEditWelcome` on edit, and `runWelcome` every five minutes.

Run `installTriggers` only once. Running it again is safe: it removes its own two triggers first, and it never touches the workbook's other triggers.

## Step 5. Test with a made-up volunteer

1. On People, add a made-up volunteer, with your own email address in Email.
2. Wait until the app fills in the Web app link for that row (usually within a minute or two; about 15 minutes is the worst case).
3. Set that row's Status to `Onboard Call Done, Send Welcome`.
4. Within a few seconds, Email Status should say `Welcome Sent`, its note should say `Welcome drafted` with today's date, and the draft should be in your Gmail Drafts. Read it. Check the link opens.
5. Delete the draft and the made-up row.

If nothing happens after ten minutes, open **Executions** (the list on the left in Apps Script) and look at the last run's log. The log shows row numbers and counts, never names or addresses.

## Step 6. Switch to Send

When the drafts look right, change `welcome mode` on Email templates from `Draft` to `Send`. From then on, the email goes out by itself.

Gmail allows a limited number of emails a day from a script. When the day's limit is reached, the script stops and carries on the next day.

## How to stop it

Change `welcome mode` to `Off`. That pauses the Welcome email at once until you change it back, while leaving any shift emails piggybacking on the Welcome triggers running (set `booked mode`, `reminder mode` and `report mode` to `Off` to stop those). To take both scripts out completely, delete `onEditWelcome` and `runWelcome` under **Triggers** in Apps Script.

## When something goes wrong

The script emails dennis@jainfordc.com, at most once a day, when it cannot finish. The address in the Script Property `alertCopyTo` gets the same email (see **Copy the alerts to someone else**, below). The email says what is wrong, for example a missing column, a fill-in it does not know, or a send as that does not match. Fix that in the workbook, and the next run within five minutes picks up from there. When the headings are not in row 1, the email says which row they moved to, or which heading is gone, and lists the steps to put them back (`headingAlertWords` in `apps-script/welcome/Core.js`). It never sends half-filled emails, and a run that stops partway never sends anyone a second one.

## Recipient guard

Before any `GmailApp.sendEmail`, `GmailApp.createDraft`, or `MailApp.sendEmail` call (including failure alerts in `welcomeFail_`), `welcomeRun_` checks `mailAllowed` using `welcomeMailGate_` (`apps-script/welcome/Core.js` and `apps-script/welcome/Main.js`). Mail goes out only when the active spreadsheet's ID matches the Script Property `liveSpreadsheetId` (non-empty) or when every address in the recipient field is listed in column A (row 2 down, headed `Allowed recipient`) of the hidden `Audit settings` tab. On a copy without `liveSpreadsheetId`, any unlisted recipient is held with no chip written and no address logged, and a missing `Audit settings` tab holds all mail. When rolling the guard out to the live workbook, set `liveSpreadsheetId` in Apps Script Project Settings first (this adds no scope and triggers no re-authorization), then push the updated code; pushing the code before setting `liveSpreadsheetId` holds all live mail until the property is saved.

## Copy the alerts to someone else

The "needs a look" emails from this script and from the volunteer email script go to the account the scripts run as. To send a copy to one more person, open Apps Script, then **Project Settings**, then **Script Properties**, and add `alertCopyTo` with that person's address. It works from the next alert, with no new permission. Both people are on one email, so each sees the other's address.

- To stop the copies, delete the property.
- Only one address works. A blank value, a list or a typing mistake is left out, and the account still gets its alert.
- On a copy of the workbook, the address must also be on the `Audit settings` tab.
- Keep the address out of this repo. `alertRecipients` in `apps-script/welcome/Core.js` holds the rule.

## Testing from another account on a copy

This section is for Dom, to try the script before Dennis installs it.

1. Make a copy of the workbook from your own account, and fill People with made-up rows only (made-up names, example.com addresses, or your own address). Never test on a copy with real volunteers in it.
2. Follow steps 1 to 4 above in the copy, signed in as your own account, with `send as` set to your own address and `welcome mode` on `Draft`.
3. The copy is not connected to the app, so type a made-up link such as `https://example.com/v/test` in Web app link yourself.
4. Try each case: a row at `Onboard Call Done, Don't Welcome` or `Filled Out Onboard Form` (nothing happens), a row already marked `Welcome Sent` or a legacy stop word like `Already onboarded` (nothing happens), a row at `Onboard Call Done, Send Welcome` with no link (`Email Error: Needs Web App Link`, then add the link so it drafts and clears the error chip), a row with no email (`Email Error: No Email Address` on the timed run, and a single-cell edit blocked by the toast when Email is blank), a cleared Email Status cell (drafted again), a template with `{place}` in it (nothing drafted, one email to you), and `send as` set to another address (nothing drafted).
5. When done, delete the copy's triggers under **Triggers**, or delete the copy.

The script's rules are also tested in Node, in `../../tests/appsScript/welcome.test.ts`, by `npm test`.
