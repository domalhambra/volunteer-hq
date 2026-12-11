# Install the volunteer email script

Status: current

This guide is for Dom and Dennis. It puts a second small script into the Volunteer HQ workbook, beside the Welcome email script, that drafts or sends the automatic shift emails from the campaign Gmail, using the words on the Email templates tab, and fills in the lost-link email for you to copy. Nobody has followed it yet. The rules it follows are in `../superpowers/specs/2026-12-09-workbook-email-sender-design.md`; the status words and the Emails sent column are in `../superpowers/specs/2026-12-09-shifts-status-build-design.md`.

Before step 4, Shifts must have the new status words and the **Emails sent** column (live steps 4 to 6 of `../superpowers/plans/2026-12-09-shifts-status-build.md`). Without Emails sent the install stops, and a run sends nothing.

Install the Welcome email script first (`welcome-email-script.md`). This script uses two of its helpers, and both must be in the same Apps Script project.

## What it does

| Email | When |
|---|---|
| You're booked (with sheets) (`booked`) | Within five minutes of a Shifts row with a volunteer reading **Confirmed with sheets**, before the shift starts, whether typed in the workbook or booked in the app. Tentative gets none. Shares `booked mode` and the `Confirmation` chip with `booked-scheduled`. |
| You're booked (sheets scheduled) (`booked-scheduled`) | Within five minutes of a Shifts row with a volunteer reading **Confirmed, sheets scheduled**, before the shift starts. Supports `{sheets line}` from the row's Stack ID. Moving to Confirmed with sheets never double-sends because `Confirmation` is already stamped. |
| Day-before reminder | The evening before the shift, from the reminder time, to confirmed rows only (**Confirmed, sheets scheduled** or **Confirmed with sheets**) booked more than 24 hours before the shift starts (a Confirmation note dated the day before or later counts as late, and gets no reminder and no chip). Tentative gets none (2026-12-10). |
| How did it go? | Once the shift ends on the shift's own day (start plus 3 hours if no End time), and from the report time on days 2 to 5, until Status says Went or No-show. |
| Lost link | Never sent or drafted. Select one People row and pick **Copy lost-link email for this person** from the Volunteer HQ menu: a dialog shows the address, the subject and the email, filled in, to copy into an email. |

**The Emails sent column on Shifts is the record.** Each Shifts email has a chip there: **Confirmation** (You're booked), **Day-before** (the reminder), **After-shift** (How did it go?). The script adds the chip, keeping any others, and a dated line to the cell's note: `Confirmation sent 2026-12-10`, `Day-before drafted 2026-12-11`, `After-shift not sent, Off 2026-12-12`.

- A chip on the row means that email does not go. Adding a chip by hand blocks it.
- Clearing a chip sends that email again on the next run, if it is still due (for example, the reminder only until midnight before the shift).
- If you type a different volunteer over a row that already has chips, clear the chips, or the new person gets none of those emails.

**People's Email Status records the Welcome email only** (2026-12-10). This script writes nothing to People. The Welcome script still writes its `Welcome` chip there. Emails sent on Shifts holds every shift email.

**The confirmation move.** When a Sheet log row has a date in **Drop-off/pickup scheduled**, every Shifts row whose Stack ID is that row's ID, whose Status is Tentative and whose shift has not started is set to **Confirmed, sheets scheduled**. The script does this first on every run, so the confirmation goes in the same run. A row with no Stack ID is never moved. To undo a move, clear the date and set the status back; while the date stays, the next run moves the row again.

Every email starts **Off**. Nothing is drafted or sent until you switch one on.

**Off means skip.** While an email is Off, the script still adds its chip when it comes due, with the note `not sent, Off` and the date. So when you switch it on, it starts from then: it never sends a pile of old emails. To send one anyway, switch the mode on, then clear that chip.

## Who does what

- **Dom does steps 1 to 3**, from Dom's own account: the Email templates rows, the script files, and the menu line.
- **Step 4 (triggers):** If the Welcome email triggers (`runWelcome` and `onEditWelcome`) are already installed as **dennis@jainfordc.com**, Dennis does not need to open Apps Script or run `installEmailTriggers`. `WelcomeMain` runs the shift emails through those two existing triggers under his Dec 8 authorization, and the first run auto-baselines `Shifts` before sending anything (keep the live `appsscript.json` untouched so no re-authorization is prompted; only clicking the interactive `Copy lost-link email` modal needs `script.container.ui`). Run `installEmailTriggers` in step 4 only on a fresh workbook that does not have the Welcome triggers yet.
- **Step 5**, switching one email to Draft, then Send, is Dennis or Lea.

## Step 1. Add the rows to Email templates (Dom)

The emails' subject and email rows are already on the tab. Add these rows below the others: the name in column A, the value in column C.

| Column A | Column C |
|---|---|
| `booked mode` | `Off` |
| `reminder mode` | `Off` |
| `report mode` | `Off` |
| `reminder time` | `5 pm` |
| `report time` | `9 am` |
| `from address` | _(blank)_ |

`send as` is already there from the Welcome script. Both scripts use it. `from address` is optional: leave it blank to send from the `send as` address, or set it to a verified Gmail "Send mail as" alias for that account (if it is not a verified alias, both scripts stop sending/drafting and email you about `from address`).

Also add `booked-scheduled subject` and `booked-scheduled email` (for Confirmed, sheets scheduled; it shares `booked mode`, supports `{sheets line}`, and uses the `Confirmation` chip) and the lost-link email's two rows, `lost-link subject` and `lost-link email`, with its words in column C. `lost-link` takes `{first name}` and must have `{your link}` and has no mode row: nothing sends it. The app's starting words are in `src/lib/schedule/templates.ts`. The old `link` ("Your scheduling link") menu email was retired (2026-12-10) and replaced on Email templates by a copy-paste `generic-link` ("Generic scheduling link") template carrying the generic `/join/...` URL.

If the tab still has `ask subject`, `ask email`, `ask mode`, or `link mode` rows, delete them. Nothing reads them.

About the words, the same as for every email on the tab:

- Fill-ins in curly braces are filled in for each volunteer. The ones each email can use are listed beside it on the tab.
- There is one Day-before reminder, for confirmed bookings only (Tentative gets none, 2026-12-10). Its starting words end "Plans changed? Tap here: {your link}" and do not ask "Can you still make it?": a date on the Sheet log confirms a shift now. It may still use `{yes or no link}`; neither link is required.
- `{your link}`, `{yes or no link}` and `{report link}` all become the volunteer's scheduling link (People, Web app link), which opens their Volunteer Scheduling Page. That page has their yes or no for the next shift and, from the day after a shift, "Tell us how it went".
- A whole line in [square brackets] is left out of the email.
- If an email's words have a mistake the app would flag, the script sends none of that email and emails you about it. The other emails go on.
- If a volunteer has no Web app link yet, an email that uses a link waits until the app fills it in.

## Step 2. Put the script in the workbook (Dom)

1. Open **Extensions**, then **Apps Script**. You will see the workbook's own files and `WelcomeCore` and `WelcomeMain`. Leave them all alone.
2. Next to **Files**, select the plus sign, then **Script**. Name it `EmailsCore` and paste in all of `apps-script/emails/Core.js`.
3. Do the same for `EmailsMain`, with all of `apps-script/emails/Main.js`.
4. Open `appsscript.json` (turn on **Show "appsscript.json" manifest file in editor** under Project Settings if you cannot see it). If it has an `"oauthScopes"` list, add each scope from `apps-script/emails/appsscript.json` that is not there yet; the new one is `https://www.googleapis.com/auth/script.container.ui`, for the menu. If it has no list, leave it.
5. Save.

## Step 3. Add the menu item (Dom)

The Volunteer HQ menu is made by `onOpen` in the workbook's own script. A project can have only one `onOpen`, so this script does not make its own.

1. In the workbook's own script file, find `function onOpen`.
2. Find where it builds the Volunteer HQ menu, ending in `.addToUi()`.
3. Wrap the menu in `emailsMenuItems_(...)` just before `.addToUi()`. For example, if it reads `ui.createMenu('Volunteer HQ').addItem(...).addItem(...).addToUi();`, make it `emailsMenuItems_(ui.createMenu('Volunteer HQ').addItem(...).addItem(...)).addToUi();`. If the menu is kept in a variable, such as `menu`, add `emailsMenuItems_(menu);` on the line before `menu.addToUi();`.
4. Save. Back up the workbook's own script first, as for any change to it (`clasp pull`, commit, `clasp version`).

Reload the workbook. The Volunteer HQ menu now ends with a line and **Copy lost-link email for this person**.

## Step 4. Turn it on (automatic via Welcome triggers, or Dennis on a fresh workbook)

**If Dennis already installed the Welcome triggers (`runWelcome` and `onEditWelcome`):** skip this manual run. Within five minutes of pushing `WelcomeMain`, `EmailsCore`, and `EmailsMain` (with `appsscript.json` unchanged), `runWelcome` automatically runs the one-time baseline: it runs the confirmation move, stamps every currently due shift `not sent, baseline` on `Shifts.Emails sent` (sending and drafting nothing, even if a mode were on), flushes the sheet, and saves `emailsBaselineDone`. Real drafting or sending begins only on subsequent runs once you switch a mode from `Off`.

**On a fresh workbook without the Welcome triggers (Dennis):**

1. Sign in as dennis@jainfordc.com, open the workbook, then **Extensions**, then **Apps Script**.
2. Open `EmailsMain`, pick `installEmailTriggers` in the function list, and select **Run**.
3. Allow the permissions Google asks for (your spreadsheet, making and sending Gmail, running on a schedule, showing a menu and dialogs, your email address).
4. **The baseline.** Before it adds any trigger, the script runs the confirmation move, then gives every email that is already due its Emails sent chip, with the note `not sent, baseline`, and emails nobody: every confirmed booking already on Shifts, tonight's reminders if the reminder time has passed, and How did it go? for the last 5 days of shifts. Reminders and How did it go? for shifts that are still ahead will go when they come due. This happens once; running `installEmailTriggers` again skips it. If Shifts has no Emails sent column, it stops with an error and adds no trigger.
5. Open **Triggers** (the clock). You should see `onEditEmails` on edit and `runEmails` every five minutes, beside the Welcome script's two.

## Step 5. Switch one email to Draft first

Start with one email, for example You're booked.

1. On Email templates, set `booked mode` to `Draft`.
2. On Shifts, put a made-up volunteer whose People row has your own email address on an open shift, Status Confirmed with sheets. (Or wait for a real booking.)
3. Within five minutes the draft is in the campaign Gmail's Drafts, and the row's Emails sent shows `Confirmation` with a dated note. That person's Email Status on People does not change. Read the draft and check the link opens.
4. Delete the draft and undo the test booking, clearing its Emails sent chip too, so the spot starts blank.
5. When the drafts look right, set `booked mode` to `Send`.

Then do the same for each of the others, one at a time. For a volunteer who lost their link, select their People row and pick **Copy lost-link email for this person**; it only shows the email to copy.

## How to stop it

Set that email's mode to `Off`. It stops at once. Remember that Off means skip: what comes due while it is Off gets its chip with `not sent, Off` and is not sent later, unless you clear the chip.

If the script is piggybacking on the Welcome triggers, rolling back `WelcomeMain` stops the shift emails from running without touching Dennis's triggers (leave `runWelcome` and `onEditWelcome` in place if you want Welcome emails to continue). Note that `emailsBaselineDone` persists in Script Properties across a `clasp` rollback: before re-pushing after a rollback, make sure `booked mode`, `reminder mode`, and `report mode` are `Off` (or delete `emailsBaselineDone` in Script Properties) so shifts created during the gap are not emailed unexpectedly. If you installed standalone triggers via `installEmailTriggers`, delete `onEditEmails` and `runEmails` under **Triggers**.

## When something goes wrong

The script emails the running account, at most once a day, when it cannot do something: a missing tab or column (without Emails sent on Shifts, no Shifts email goes and none is recorded), words the app would flag, a reminder or report time that is not a time, the wrong account, or an address Gmail refused. It names the email and the Shifts row numbers, never a name or address. Fix it in the workbook and the next run, within five minutes, picks up from there.

Open **Executions** in Apps Script to see each run's log: how many were sent, drafted, marked without an email, and held, with the Shifts row numbers of any held, and why (no People row with that name, two rows with that name, no email, no Web app link yet).

## Address check

Lea asked for it; Dom approved it as **read and flag only**. On each timed run, after the emails and inside the same lock, the script looks up People's **Home address** (found by its header) with Apps Script's built-in Maps geocoder, held to Washington, DC (`setBounds` south 38.79, west -77.12, north 39.00, east -76.90, and `setRegion('us')`). An address is fine when the first result is in Washington, DC (state `DC`). An address with no result, or a first result outside DC, is flagged. Blank addresses are skipped.

- **It never edits an address.** It writes nothing to People. It writes only its own hidden tab and its own Script Properties.
- **The helper tab.** `Address check`, hidden, made by the script when it is missing. Row 1 is `Row` and `Problem`. Each run rewrites row 2 and down: one row per flagged People row, with the People row number and "Home address not found in Washington, DC" or "Home address is outside Washington, DC". No address, name or other cell value goes on it. Do not type on it.
- **The cache.** One Script Property per address, `emailsAddress:` and the SHA-256 of the address (trimmed, lowercased, spaces made one) in hex. Its value is `ok`, `none` or `outside` and the date checked, such as `outside|2026-12-10`. A cached address is not looked up again, so a corrected address on People is looked up on the next run (it hashes differently), and the old key is dropped once no People row has that address.
- **The cap.** At most 40 new look-ups per run, so one run stays well inside the geocoder's daily quota. The rest wait for the next run, and are not flagged until they are looked up. If the geocoder gives no answer (a quota or a refusal), the run stops looking up and tries again later.
- **Logs.** Counts only: addresses, looked up, flagged, waiting. An error is logged by its kind. A failure in the address check never stops or fails the email run.
- **Scopes.** Google's reference for the Maps `Geocoder` lists no authorization scope, so `appsscript.json` is unchanged. Confirm at the live install that the run asks for nothing new.

### Turn it on

1. In Apps Script, open **Project Settings**, then **Script Properties**, and add `addressCheckOn` with the value `yes`. Any other value, or no property, keeps it off. To stop it, set it to `no` or delete it.
2. Within five minutes the hidden `Address check` tab appears. **Executions** shows a line like "address check, 120 addresses, 40 looked up, 3 flagged, 80 waiting for a later run."
3. **Needs Attention tab (Dom, on the live workbook):** add a block to the H4 formula that lists `Address check` rows as tab People, the row number, and the Problem sentence. The block, in the style of the others, with who and date blank:

```
IFERROR(FILTER(HSTACK(IF('Address check'!A2:A<>"","People"),'Address check'!A2:A,IF('Address check'!A2:A<>"",""),IF('Address check'!A2:A<>"",""),'Address check'!B2:B),'Address check'!A2:A<>""))
```

Join it into H4 the same way the neighboring blocks are joined, and handle an empty result the way they do (an empty list must not add a blank row of the wrong width). Snapshot Needs Attention before and diff after, as for any Needs Attention change.

## Recipient guard

Before any shift email is sent or drafted in `emailsDeliver_` and before any failure alert in `emailsFail_`, `emailsRun_` checks `mailAllowed` using `emailsMailGate_` (`apps-script/emails/Main.js`), which calls `welcomeMailGate_` in `apps-script/welcome/Main.js` and fails closed (allowing nothing) if `WelcomeMain` is absent. Mail is allowed only when the active spreadsheet's ID matches the non-empty Script Property `liveSpreadsheetId` or when every address in the recipient field appears in column A (row 2 down, headed `Allowed recipient`) of the hidden `Audit settings` tab. On a copy without `liveSpreadsheetId`, any unlisted recipient is held under `recipient not allowed on this copy` (`not-allowed` in `EMAILS_WHY_WORDS`) with no chip written to `Emails sent` and no address logged. When rolling the guard out to the live workbook, set `liveSpreadsheetId` in Apps Script Project Settings first (no scope changes, so no re-authorization prompt), then push the updated code; pushing the code first holds all live shift emails until `liveSpreadsheetId` is set.

## Testing on a copy

As for the Welcome script: make a copy of the workbook from your own account, fill People with made-up rows only (never a copy with real volunteers in it), set `send as` to your own address, follow steps 1 to 5, and type made-up Web app links yourself, since the copy is not connected to the app. Try a booking, a confirmation move (a Tentative booking with a Stack ID, then a date in that Sheet log row's Drop-off/pickup scheduled), a cleared chip, a reminder (set `reminder time` to a few minutes from now and book someone for tomorrow), a report (book someone for yesterday after installing), each mode, and a template with `{sheets link}` in You're booked (nothing drafted, one email to you).

The script's rules are tested in Node, in `../../tests/appsScript/emails.test.ts` and, for the address check, `../../tests/appsScript/addressCheck.test.ts`, by `npm test`.
