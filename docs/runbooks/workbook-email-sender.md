# Install the volunteer email script

Status: current

This guide is for Dom and Dennis. It puts a second small script into the Volunteer HQ workbook, beside the Welcome email script, that drafts or sends the automatic shift emails from the campaign Gmail, using the words on the Email templates tab. Nobody has followed it yet. The rules it follows are in `../superpowers/specs/2026-12-09-workbook-email-sender-design.md`; the status words and the Emails sent column are in `../superpowers/specs/2026-12-09-shifts-status-build-design.md`.

Before step 4, Shifts must have the new status words and the **Emails sent** column (live steps 4 to 6 of `../superpowers/plans/2026-12-09-shifts-status-build.md`). Without Emails sent the install stops, and a run sends nothing. For Sandbox and Live steps, the Shifts **Emails sent** dropdown validation must accept `Confirmation`, `Day-before`, `After-shift`, and `No report`.

Install the Welcome email script first (`welcome-email-script.md`). This script uses two of its helpers, and both must be in the same Apps Script project.

## What it does

| Email | When |
|---|---|
| You're booked (with sheets) (`booked`) | Within five minutes of a Shifts row with a volunteer reading **Confirmed with sheets**, before the shift starts, whether typed in the workbook or booked in the app. Shares `booked mode` and the `Confirmation` chip with `booked-scheduled`. |
| You're booked (sheets scheduled) (`booked-scheduled`) | Within five minutes of a Shifts row with a volunteer reading **Tentative** or **Confirmed, sheets scheduled**, before the shift starts: they still need sheets (Tentative since 2026-12-23). Supports `{sheets line}` from the row's Stack ID; with no handoff planned yet, that line is left out. It goes once: a handoff date, or a move to Confirmed with sheets, never double-sends because `Confirmation` is already stamped. |
| Day-before reminder | The evening before the shift, from the reminder time, to every held row (**Tentative**, **Confirmed, sheets scheduled** or **Confirmed with sheets**, 2026-12-23) booked at least 24 hours before the shift starts. A later booking gets no reminder: its Day-before chip is added with the note line `Day-before not sent, booked late`. The booking time is the time on the Confirmation note line; a line with a date only, written before 2026-12-11, gives no time, and then the reminder goes. |
| How did it go? | Once the shift ends on the shift's own day (start plus 3 hours if no End time), and from the report time on days 2 to 5, until Status says Went or No-show. **Tentative**, **Confirmed, sheets scheduled** and **Confirmed with sheets** all get it (2026-12-23). |
| No report follow-up (`noReport`) | On every timed run (whatever the email modes), for a confirmed shift (**Confirmed, sheets scheduled** or **Confirmed with sheets**) on or after 2026-12-11 that ended 2 or more days ago without a `No report` chip. Writes the `No report` chip on Shifts first, then writes today's date and pink (`#f3d6ea`) to People's **Follow up on** when blank (after re-reading that row's ID or Name and Follow up on cell). Clears an untouched pink date once Status becomes **Went** or **No-show**; any edit to **Follow up on** clears the pink. |

**The Emails sent column on Shifts is the record.** Each Shifts email (and unreported-shift check) has a chip there: **Confirmation** (You're booked), **Day-before** (the reminder), **After-shift** (How did it go?), and **No report** (unreported shift follow-up). The script adds the chip, keeping any others, and a dated line to the cell's note: `Confirmation sent 2026-12-10 14:05` (the Confirmation line keeps the time too), `Day-before drafted 2026-12-11`, `After-shift not sent, Off 2026-12-12`, `No report flagged 2026-12-15` (or `No report not flagged 2026-12-15` when People already held a date).

- A chip on the row means that email or follow-up check does not run again. Adding a chip by hand blocks it.
- Clearing a chip sends that email again on the next run, if it is still due (for example, the reminder only until midnight before the shift).
- Reassigning a shift by editing a single **Volunteer** cell on Shifts clears stale chips (including `No report`) whose note names a different volunteer; for rows without ID-tagged notes, clear the chips by hand.

**People's Email Status records the Welcome email only** (2026-12-10). This script writes nothing to Email Status. Its only write to People is **Follow up on** for unreported shifts (writing today's date and `#f3d6ea` pink when blank, clearing an untouched pink date once reported, and clearing the pink when a person edits the cell). Emails sent on Shifts holds every shift email and the `No report` chip.

**The confirmation move.** When a Sheet log row has a date in **Drop-off/pickup scheduled**, every Shifts row whose Stack ID is that row's ID, whose Status is Tentative and whose shift has not started is set to **Confirmed, sheets scheduled**. The script does this first on every run. You're booked has usually gone by then, when the Tentative booking was made; if not, it goes in the same run. A row with no Stack ID is never moved. To undo a move, clear the date and set the status back; while the date stays, the next run moves the row again.

Every email starts **Off**. Nothing is drafted or sent until you switch one on.

**Off means skip.** While an email is Off, the script still adds its chip when it comes due, with the note `not sent, Off` and the date. So when you switch it on, it starts from then: it never sends a pile of old emails. To send one anyway, switch the mode on, then clear that chip.

## Who does what

- **Dom does steps 1 and 2**, from Dom's own account: the Email templates rows and the script files.
- **Step 3 (triggers):** If the Welcome email triggers (`runWelcome` and `onEditWelcome`) are already installed as **dennis@jainfordc.com**, Dennis does not need to open Apps Script or run `installEmailTriggers`. `WelcomeMain` runs the shift emails through those two existing triggers under his Dec 8 authorization, and the first run auto-baselines `Shifts` before sending anything (keep the live `appsscript.json` untouched so no re-authorization is prompted). Run `installEmailTriggers` in step 3 only on a fresh workbook that does not have the Welcome triggers yet.
- **Step 4**, switching one email to Draft, then Send, is Dennis or Lea.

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
| `from name` | _(blank)_ |

`send as` is already there from the Welcome script. Both scripts use it. `from address` is optional: leave it blank to send from the `send as` address, or set it to a verified Gmail "Send mail as" alias for that account (if it is not a verified alias, both scripts stop sending/drafting and email you about `from address`). `from name` is optional too: when filled in, both scripts pass it as the sender display name (`name`) on every email and draft.

Also add `booked-scheduled subject` and `booked-scheduled email` (for Tentative and Confirmed, sheets scheduled; it shares `booked mode`, supports `{sheets line}`, and uses the `Confirmation` chip). The app's starting words are in `src/lib/schedule/templates.ts`. The old `link` ("Your scheduling link") menu email was retired (2026-12-10) and replaced on Email templates by a copy-paste `generic-link` ("Generic scheduling link") template carrying the generic `/join/...` URL. Since 2026-12-22 that template is the **Email Blast** (called Welcome Blast until 2026-12-27): ticking the `generic-link send` row sends each person ticked in Ready for Email Blast on `People` their own email (`docs/decisions.md`, 2026-12-22 and 2026-12-27).

If the tab still has `ask subject`, `ask email`, `ask mode`, `link mode`, `lost-link subject`, or `lost-link email` rows, delete them. Nothing reads them.

About the words, the same as for every email on the tab:

- Fill-ins in curly braces are filled in for each volunteer. The ones each email can use are listed beside it on the tab.
- There is one Day-before reminder, for Tentative and confirmed bookings (2026-12-23). Its starting words end "Plans changed? Tap here: {your link}" and do not ask "Can you still make it?": a date on the Sheet log confirms a shift now. It may still use `{yes or no link}`; neither link is required.
- `{your link}`, `{yes or no link}` and `{report link}` all become the volunteer's scheduling link (People, Web app link), which opens their Volunteer Scheduling Page. That page has their yes or no for the next shift and, once a shift ends, "Schedule sheet pickup and send report".
- A whole line in [square brackets] is left out of the email. A typed link, `[words](address)`, does not count.
- `[words](address)` becomes a link on the words. The address is a web address (`https://` may be left off), an email address, or a link fill-in such as `{your link}`. The plain-text copy reads `words (address)`, and a subject keeps the words only. If the address is anything else, or there is a space between the two parts, the line is treated as a [bracketed] note and left out, and the check cell on `Email templates` says how to type it.
- Simple formatting marks turn into formatted HTML while keeping a clean plain-text copy: `**bold**`, `_italic_` (at word edges, so `snake_case` stays), lines starting with `- ` for bullet lists, and `\*` or `\_` for literal symbols. Web links, email addresses, and link fill-ins starting with `http://` or `https://` become clickable links in the HTML without formatting their characters; volunteer names and other fill-in values are HTML-escaped and unformatted.
- **Test draft tick box.** On `Email templates`, a checkbox column headed **Test draft** sits on each email's ` subject` row (including `welcome subject`). Ticking it builds that email with `EMAILS_EXAMPLE_VALUES`, creates a Gmail draft (`Test: ` in front of the rendered subject) to the running account (checked by `mailAllowed`), and clears the checkbox. If `from address` is not a Gmail Send mail as alias for the account, the draft is still created without `from`, the box clears, a short note is written on the checkbox cell, and the failure alert reports it. If another run holds the script lock (`tryLock(5000)`), the box stays ticked with a note on the cell so you can tick again in a moment.
- **Test emails tab (`Send a Test` from the app).** The hidden `Test emails` tab lets organizers send or draft a test email from the app's email editor using example values. Row 1 headings (found by heading): `ID`, `Asked at`, `Asked by`, `Email`, `How`, `To`, `Subject`, `Content`, `Result`, `Done at`, one blank column, `Test name`, and `Test address` (at most 20 addresses). On timed runs only (not edits and not the baseline tick), `emailsTestRequests_` runs in its own error handler before `emailsRun_`, so sort holds or `Off` modes never block a test and a test failure never stops real emails. Every recipient must be a single plain address on `Test address` and pass `mailAllowed` (checked even on Live); at most 5 addresses per request and 30 test emails per Eastern day (tracked in Script Property `emailsTestDailyCount`). Requests older than 60 minutes are skipped (`Not sent: too old`). `Result` is set to `Sending` and flushed before delivery; any row still at `Sending` on a later run becomes `Not sure: check the inbox` and is never resent.
- For Sandbox and Live steps: ensure the Shifts **Emails sent** multi-select chip dropdown accepts `No report` alongside `Confirmation`, `Day-before`, and `After-shift`, and add the **Test draft** checkbox column on `Email templates` ` subject` rows.
- If an email's words have a mistake the app would flag, the script sends none of that email and emails you about it. The other emails go on.
- If a volunteer has no Web app link yet, an email that uses a link waits until the app fills it in.

## Step 2. Put the script in the workbook (Dom)

1. Open **Extensions**, then **Apps Script**. You will see the workbook's own files and `WelcomeCore` and `WelcomeMain`. Leave them all alone.
2. Next to **Files**, select the plus sign, then **Script**. Name it `EmailsCore` and paste in all of `apps-script/emails/Core.js`.
3. Do the same for `EmailsMain`, with all of `apps-script/emails/Main.js`.
4. Open `appsscript.json` (turn on **Show "appsscript.json" manifest file in editor** under Project Settings if you cannot see it). If it has an `"oauthScopes"` list, ensure it matches `apps-script/emails/appsscript.json` (the same scopes as the Welcome script). If it has no list, leave it.
5. Save.

## Step 3. Turn it on (automatic via Welcome triggers, or Dennis on a fresh workbook)

**If Dennis already installed the Welcome triggers (`runWelcome` and `onEditWelcome`):** skip this manual run. Within five minutes of pushing `WelcomeMain`, `EmailsCore`, and `EmailsMain` (with `appsscript.json` unchanged), `runWelcome` automatically runs the one-time baseline: it runs the confirmation move, stamps every currently due shift `not sent, baseline` on `Shifts.Emails sent` (sending and drafting nothing, even if a mode were on), flushes the sheet, and saves `emailsBaselineDone`. Real drafting or sending begins only on subsequent runs once you switch a mode from `Off`.

**On a fresh workbook without the Welcome triggers (Dennis):**

1. Sign in as dennis@jainfordc.com, open the workbook, then **Extensions**, then **Apps Script**.
2. Open `EmailsMain`, pick `installEmailTriggers` in the function list, and select **Run**.
3. Allow the permissions Google asks for (your spreadsheet, making and sending Gmail, running on a schedule, your email address).
4. **The baseline.** Before it adds any trigger, the script runs the confirmation move, then gives every email that is already due its Emails sent chip, with the note `not sent, baseline`, and emails nobody: every confirmed booking already on Shifts, tonight's reminders if the reminder time has passed, and How did it go? for the last 5 days of shifts. Reminders and How did it go? for shifts that are still ahead will go when they come due. This happens once; running `installEmailTriggers` again skips it. If Shifts has no Emails sent column, it stops with an error and adds no trigger.
5. Open **Triggers** (the clock). You should see `onEditEmails` on edit and `runEmails` every five minutes, beside the Welcome script's two.

## Step 4. Switch one email to Draft first

Start with one email, for example You're booked.

1. On Email templates, set `booked mode` to `Draft`.
2. On Shifts, put a made-up volunteer whose People row has your own email address on an open shift, Status Confirmed with sheets. (Or wait for a real booking.)
3. Within five minutes the draft is in the campaign Gmail's Drafts, and the row's Emails sent shows `Confirmation` with a dated note. That person's Email Status on People does not change. Read the draft and check the link opens.
4. Delete the draft and undo the test booking, clearing its Emails sent chip too, so the spot starts blank.
5. When the drafts look right, set `booked mode` to `Send`.

Then do the same for each of the others, one at a time.

## How to stop it

Set that email's mode to `Off`. It stops at once. Remember that Off means skip: what comes due while it is Off gets its chip with `not sent, Off` and is not sent later, unless you clear the chip.

If the script is piggybacking on the Welcome triggers, rolling back `WelcomeMain` stops the shift emails from running without touching Dennis's triggers (leave `runWelcome` and `onEditWelcome` in place if you want Welcome emails to continue). Note that `emailsBaselineDone` persists in Script Properties across a `clasp` rollback: before re-pushing after a rollback, make sure `booked mode`, `reminder mode`, and `report mode` are `Off` (or delete `emailsBaselineDone` in Script Properties) so shifts created during the gap are not emailed unexpectedly. If you installed standalone triggers via `installEmailTriggers`, delete `onEditEmails` and `runEmails` under **Triggers**.

## When something goes wrong

The script emails the running account, at most once a day, when it cannot do something: a missing tab or column (without Emails sent on Shifts, no Shifts email goes and none is recorded), words the app would flag, a reminder or report time that is not a time, the wrong account, or an address Gmail refused. It names the email and the Shifts row numbers, never a name or address. Fix it in the workbook and the next run, within five minutes, picks up from there.

Open **Executions** in Apps Script to see each run's log: how many were sent, drafted, marked without an email, and held, with the Shifts row numbers of any held, and why (no People row with that name, two rows with that name, no email, no Web app link yet).

## When a run is cut off, or a chip cannot be written

Google stops a run at 6 minutes, and a cell can refuse a write. Neither sends an email twice. Just before each send, the script stores a Script Property: `emailsSending:<Shifts ID>:<email>` here, `welcomeSending:<People ID>` for the Welcome email. It holds IDs, a mode and times, never a name, an address or a link. It is deleted once the chip and note are on the sheet, so on a normal day there are none.

The next run that finds one does this:

- **The email went, only the chip is missing:** it writes the chip and note as usual, and sends nothing.
- **It is not known whether the email went:** it looks in the campaign Gmail's Sent mail (Drafts, in Draft mode). Found, it writes the chip. Not found, it sends once the record is 3 minutes old.
- **Gmail gives no answer:** it does nothing, and the next run tries again.
- **The chip is already there:** it deletes the record, so clearing the chip later sends the email again.

If the record itself cannot be stored, that email is not sent, and the next run tries again.

The log counts these as `finished from an earlier run`. Nothing shows on the sheet. To make an email go again on purpose, clear its chip, as always.

Right before each email, and again before its chip, the script reads the row and finds it by its `ID`. If someone sorted, moved or changed it during the run, the log says `changed during the run`, and the next run plans it afresh.

## Address check

Lea asked for it; Dom approved it as **read and flag only**. On each timed run, after the emails and inside the same lock, the script looks up People's **Home address** (found by its header) with Apps Script's built-in Maps geocoder, held to Washington, DC (`setBounds` south 38.79, west -77.12, north 39.00, east -76.90, and `setRegion('us')`). An address is fine when the first result is a building or street address in Washington, DC (state `DC`; result type `street_address`, `premise`, `subpremise`, `establishment` or `point_of_interest`). An address with no result, a first result outside DC, or a first result that is only the city, a street, a ZIP code or a neighborhood is flagged as not found: the geocoder answers that way for an address that does not exist. Blank addresses are skipped.

- **The address check never edits an address.** It writes nothing to People. It writes only its own hidden tab and its own Script Properties.
- **The helper tab.** `Address check`, hidden, made by the script when it is missing. Row 1 is `Row` and `Problem`. A run rewrites row 2 and down only when a flag changed, because any write makes the app read the whole workbook again: one row per flagged People row, with the People row number and "Home address not found as a house address in Washington, DC. A public building or a street with no house number can show up here; if the address is right, leave it." or "Home address is outside Washington, DC". No address, name or other cell value goes on it. Do not type on it.
- **The cache.** One Script Property per address, `emailsAddress:` and the SHA-256 of the address (trimmed, lowercased, spaces made one) in hex. Its value is `ok`, `none` or `outside` and the date checked, such as `outside|2026-12-10`; an `ok` also carries `|street`, such as `ok|2026-12-12|street`. An `ok` without that mark came from the older rule, which passed city-only matches, so it is looked up again once. A cached address is not looked up again, so a corrected address on People is looked up on the next run (it hashes differently), and the old key is dropped once no People row has that address.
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

Failure alerts also go to the address in the Script Property `alertCopyTo`, when there is one. How to set it: `docs/runbooks/welcome-email-script.md`, **Copy the alerts to someone else**.

When the headings on `People` or `Shifts` are not in row 1, the alert names the row they moved to, or the heading that is gone, and lists the steps (`headingAlertWords` in `apps-script/welcome/Core.js`, shared with the Welcome email script).

### Put a moved heading row back

It happens when rows below the headings are dragged above them. Google warns first, but the warning can be clicked past.

1. **Undo** in the window where it happened. It puts back every formula and rule.
2. If Undo is gone, open **File > Version history**, open the detailed versions, and restore the last one from before the move. First write down what was typed since, because the restore undoes that too. Then check `Emails sent` and `Email Status` for emails sent since: a chip the restore removed can send its email again.
3. **Never move the rows back by hand.** The headings look right, but formulas that read `Shifts!$A$2:$A` then read `Shifts!$A$1:$A`, and the protected ranges take in row 1.
4. Afterward, search the formulas for Shifts ranges that start at row 1 and compare them with the Sandbox.

Tried on the Sandbox, 2026-12-29: Undo and a restore each left 0 formulas different. Moving the rows back by hand changed formulas on `Priorities`, `Priority choices` and `Volunteer steps`, among others.

## Testing on a copy

As for the Welcome script: make a copy of the workbook from your own account, fill People with made-up rows only (never a copy with real volunteers in it), set `send as` to your own address, follow steps 1 to 4, and type made-up Web app links yourself, since the copy is not connected to the app. Try a booking, a confirmation move (a Tentative booking with a Stack ID, then a date in that Sheet log row's Drop-off/pickup scheduled), a cleared chip, a reminder (set `reminder time` to a few minutes from now and book someone for tomorrow), a report (book someone for yesterday after installing), each mode, and a template with `{sheets link}` in You're booked (nothing drafted, one email to you).

The script's rules are tested in Node, in `../../tests/appsScript/emails.test.ts` and, for the address check, `../../tests/appsScript/addressCheck.test.ts`, by `npm test`.
