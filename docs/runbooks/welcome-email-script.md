# Install the Welcome email script

Status: current

This guide is for Dom and Dennis. It puts a small script into the Volunteer HQ workbook that drafts or sends the Welcome email from Gmail after a volunteer's onboarding call. Nobody has followed it yet. The rules it follows are in `../superpowers/specs/2026-12-07-welcome-email-script-design.md`.

## What it does

When you set a volunteer's **Status** on People to `Onboarding call done`, the script finds the row, fills the Welcome email from the Email templates tab, and drafts or sends it from your campaign Gmail. Then it writes what it did into People's **Email Status** column (called **Welcome email sent** before the migration below; the script reads either name):

- `Welcome` chip, with the note line `Welcome sent 2026-12-08`: the email went.
- `Welcome` chip, with the note line `Welcome drafted 2026-12-08`: a draft is waiting in your Gmail Drafts. Hover the cell's note to see the date.
- `Not sent: no email`: the row has no email address. Call or text this volunteer instead.
- `Already onboarded`: the volunteer was already at Onboarding call done when the script was turned on, so the script did not email them. Send their link from Messages.

It also checks every five minutes, so it picks up rows the app fills in. A row waits, with nothing written, until the app has filled in its Web app link.

To send the email again to someone, clear the `Welcome` chip in their Email Status cell. To make sure someone never gets it, add the `skip` chip, or type anything else in that cell.

## Moving from Welcome email sent to Email Status

Do this once, after the new script files are pasted in. Run each function from the script editor (pick it in the function menu, then Run).

1. Run `migrateEmailStatusDryRun`. It changes nothing. Open Executions and read the log: it gives counts only (how many `Sent`, `Drafted`, `no email`, `Already onboarded`, `skip`, blank, formula and unrecognized cells) and the row numbers of any unrecognized cells, which the migration leaves alone.
2. If the counts look right, run `migrateEmailStatus`. It renames the header to `Email Status`, turns each `Sent` or `Drafted` stamp into the `Welcome` chip plus a note line with its date, keeps `Already onboarded`, `Not sent: no email` and `skip`, and sets the dropdown list.
3. Apps Script cannot switch on chips or multiple selections. On People, select the Email Status column, open Data > Data validation, open Advanced options, choose Chip and tick Allow multiple selections. Do not run `migrateEmailStatus` again afterwards: it resets the rule.

Back up first: make a copy of the workbook. The app reads either header, so nothing breaks if you wait.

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
- A whole line in [square brackets] is left out of the email. Use it for notes to yourself or to Lea, like `[Lea: add the instructions link here]`.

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
5. Before it adds any trigger, the script marks everyone already at Onboarding call done as `Already onboarded` in Email Status, and emails none of them. Those volunteers get their link from Messages instead. This happens only the first time; running `installTriggers` again leaves those cells alone.
6. When it finishes, open **Triggers** (the clock on the left). You should see two: `onEditWelcome` on edit, and `runWelcome` every five minutes.

Run `installTriggers` only once. Running it again is safe: it removes its own two triggers first, and it never touches the workbook's other triggers.

## Step 5. Test with a made-up volunteer

1. On People, add a made-up volunteer, with your own email address in Email.
2. Wait until the app fills in the Web app link for that row (usually within a minute or two; about 15 minutes is the worst case).
3. Set that row's Status to `Onboarding call done`.
4. Within a few seconds, Email Status should say `Welcome`, its note should say `Welcome drafted` with today's date, and the draft should be in your Gmail Drafts. Read it. Check the link opens.
5. Delete the draft and the made-up row.

If nothing happens after ten minutes, open **Executions** (the list on the left in Apps Script) and look at the last run's log. The log shows row numbers and counts, never names or addresses.

## Step 6. Switch to Send

When the drafts look right, change `welcome mode` on Email templates from `Draft` to `Send`. From then on, the email goes out by itself.

Gmail allows a limited number of emails a day from a script. When the day's limit is reached, the script stops and carries on the next day.

## How to stop it

Change `welcome mode` to `Off`. That pauses the Welcome email at once until you change it back, while leaving any shift emails piggybacking on the Welcome triggers running (set `booked mode`, `reminder mode` and `report mode` to `Off` to stop those). To take both scripts out completely, delete `onEditWelcome` and `runWelcome` under **Triggers** in Apps Script.

## When something goes wrong

The script emails dennis@jainfordc.com, at most once a day, when it cannot finish. The email says what is wrong, for example a missing column, a fill-in it does not know, or a send as that does not match. Fix that in the workbook, and the next run within five minutes picks up from there. It never sends half-filled emails, and a run that stops partway never sends anyone a second one.

## Recipient guard

Before any `GmailApp.sendEmail`, `GmailApp.createDraft`, or `MailApp.sendEmail` call (including failure alerts in `welcomeFail_`), `welcomeRun_` checks `mailAllowed` using `welcomeMailGate_` (`apps-script/welcome/Core.js` and `apps-script/welcome/Main.js`). Mail goes out only when the active spreadsheet's ID matches the Script Property `liveSpreadsheetId` (non-empty) or when every address in the recipient field is listed in column A (row 2 down, headed `Allowed recipient`) of the hidden `Audit settings` tab. On a copy without `liveSpreadsheetId`, any unlisted recipient is held with no chip written and no address logged, and a missing `Audit settings` tab holds all mail. When rolling the guard out to the live workbook, set `liveSpreadsheetId` in Apps Script Project Settings first (this adds no scope and triggers no re-authorization), then push the updated code; pushing the code before setting `liveSpreadsheetId` holds all live mail until the property is saved.

## Testing from another account on a copy

This section is for Dom, to try the script before Dennis installs it.

1. Make a copy of the workbook from your own account, and fill People with made-up rows only (made-up names, example.com addresses, or your own address). Never test on a copy with real volunteers in it.
2. Follow steps 1 to 4 above in the copy, signed in as your own account, with `send as` set to your own address and `welcome mode` on `Draft`.
3. The copy is not connected to the app, so type a made-up link such as `https://example.com/v/test` in Web app link yourself.
4. Try each case: a row already marked `Already onboarded` (nothing happens), a row with no link (nothing happens, then add the link), a row with no email (`Not sent: no email`), a cleared Email Status cell (drafted again), a template with `{place}` in it (nothing drafted, one email to you), and `send as` set to another address (nothing drafted).
5. When done, delete the copy's triggers under **Triggers**, or delete the copy.

The script's rules are also tested in Node, in `../../tests/appsScript/welcome.test.ts`, by `npm test`.
