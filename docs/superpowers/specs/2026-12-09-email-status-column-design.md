# Email Status column on People

Date: 2026-12-09. Status: proposed. Extends `docs/superpowers/specs/2026-12-07-welcome-email-script-design.md`.

Changed on 2026-12-10 (`../../decisions.md`): Email Status records the Welcome email only. The email script (`apps-script/emails/`) writes no chip or note line here; Shifts **Emails sent** holds every shift email, and A spot opened up is gone. The chips below other than Welcome and the stop tokens are no longer written by any script.

## Why

People currently has a **Welcome email sent** column (column AD), written by the Welcome Apps Script (`apps-script/welcome/`) with a single text stamp (`Sent YYYY-MM-DD`, `Drafted YYYY-MM-DD`, `Not sent: no email`, or `Already onboarded`), or hand-typed `skip`.

A second script will later send the other emails on the Email templates tab (`You're booked`, `Day-before reminder`, `How did it go?`, `A spot opened up`, `Your scheduling link`, and the rest) and record each email sent per volunteer. Rather than adding one column per email, People's **Welcome email sent** column becomes **Email Status**: a multi-select chip dropdown (like People's **Usual days** and **Usual times** columns) holding one chip per email type sent to that volunteer, with dates kept in the cell's note.

This spec covers the Email Status column design, the shared chip and note helpers, the Welcome script's part, header compatibility in the web app, and the one-time migration from **Welcome email sent**. Sending the other emails is out of scope for this round.

## The chip list

Chips follow the pipeline step numbers on the **Email templates** tab (column A / heading of each email):

| Email templates label | Chip | Meaning |
|---|---|---|
| `1  Onboarding form` | `1 Onboarding form` | Onboarding form email drafted or sent |
| `4  You're booked` | `4 Booked` | Booking confirmation email drafted or sent |
| `6  Day-before reminder, not confirmed yet`, `6  Day-before reminder, already confirmed`, `6  Reminder to everyone at one place` | `6 Reminder` | Day-before reminder email drafted or sent |
| `8  How did it go?` | `8 How did it go` | After-shift report email drafted or sent |
| `Shift changed` | `Shift changed` | Shift change or cancellation email drafted or sent |
| `A spot opened up` | `Spot opened` | Open spot offer email drafted or sent |
| `Your scheduling link` | `Scheduling link` | Scheduling link email drafted or sent |
| `Welcome email` | `Welcome` | Welcome email drafted or sent |
| (baseline) | `Already onboarded` | Already at Onboarding call done when the script was installed; never emailed by the script |
| (no email) | `Not sent: no email` | Status is Onboarding call done with Web app link filled, but Email is blank |
| (manual hold) | `skip` | Organizer chose not to send the Welcome email |

All three step-6 reminder templates share one `6 Reminder` chip so the dropdown stays compact and easy to scan. `Already onboarded`, `Not sent: no email`, and `skip` are included in the dropdown list so Google Sheets renders them as chips alongside any later email chips without showing an invalid-value warning.

Data validation uses `requireValueInList(..., true)` with `setAllowInvalid(true)` ("Show a warning", never reject), matching People's **Usual days** and **Usual times**. That preserves any hand-typed note (such as `leave it`) without blocking edits.

### Storage format and `addEmailChip`

Google Sheets stores multi-select dropdown chips as comma-and-space separated text (`", "`), the same separator used by **Usual days** (`src/lib/schedule/usualDays.ts`).

The shared pure helper `addEmailChip(cellText, chip)` in `apps-script/welcome/Core.js`:

1. Splits `cellText` on `,`, trims each token, and drops empty tokens.
2. Checks case-insensitively whether `chip` is already present.
3. If absent (and `chip` is non-blank), appends `chip` at the end while keeping all existing chips and tokens in their current order.
4. Joins the tokens with `", "`.

Keeping existing tokens in order rather than dropping unknown text guarantees that an organizer's hand-typed note or an earlier chip is never erased or reordered unexpectedly.

## How dates survive, and how `Already onboarded` and `skip` carry over

A Google Sheets dropdown chip holds only its label, not a date. Dates are kept in the **cell note** on that same People cell, one entry per line (`"\n"`-separated), oldest first:

- Sent Welcome email: `Welcome sent YYYY-MM-DD`
- Drafted Welcome email: `Welcome drafted YYYY-MM-DD`
- Future emails (by the second script): `<Chip> sent YYYY-MM-DD` or `<Chip> drafted YYYY-MM-DD` (for example, `4 Booked sent 2026-12-10`)

The shared pure helper `addEmailNote(noteText, entry)` in `apps-script/welcome/Core.js` normalizes `\r`, splits on `\n`, keeps existing non-empty lines in order, appends `entry` only if that exact trimmed line is not already present, and joins with `"\n"`. Any note an organizer already wrote on the cell stays intact above the email log lines.

Carry-over of special values:

- **`Already onboarded`:** Kept as the `Already onboarded` chip, with no date note. The one-time baseline (`welcomeBaseline_`) still writes `Already onboarded` via `addEmailChip`, so existing non-Welcome chips (if any) are preserved.
- **`skip`:** Kept as the `skip` chip, with no date note. `dueRows` skips rows containing `skip` (case-insensitive).
- **`Not sent: no email`:** Kept as the `Not sent: no email` chip, with no date note. `dueRows` skips rows containing it until an organizer clears that chip after adding an email address.
- **Any other hand-typed text (such as `leave it`):** Kept untouched in the cell (valid under `setAllowInvalid(true)` with a warning) and skipped by `dueRows`.

### Which cells trigger the Welcome script (`dueRows` and `baselineRows`)

Now that future scripts may write other chips (such as `1 Onboarding form` or `4 Booked`) before a volunteer completes their onboarding call, a non-blank **Email Status** cell no longer always means the Welcome email was handled:

- A cell is **still open for Welcome** if it is blank OR every comma-separated token in it is a known non-Welcome email chip (`1 Onboarding form`, `4 Booked`, `6 Reminder`, `8 How did it go`, `Shift changed`, `Spot opened`, `Scheduling link`).
- A cell is **skipped by Welcome** if it holds a formula, or contains `Welcome`, `Already onboarded`, `Not sent: no email`, `skip`, an unmigrated `Sent ...` / `Drafted ...` stamp, or any unrecognized hand-typed text.

When the Welcome script runs for a due row that already holds `4 Booked`, it updates the cell to `4 Booked, Welcome` and appends `Welcome sent YYYY-MM-DD` (or `Welcome drafted YYYY-MM-DD`) to the cell note.

## The header rename and web app compatibility

### Current app usage of `WELCOME_HEADER`

Grep of `WELCOME_HEADER` and `welcomeSent` / `welcome_sent` across `src/`:

- `src/lib/workbook/shape.ts`: defines `WELCOME_HEADER = 'Welcome email sent'` and lists it in `TABS.people.optional`.
- `src/lib/workbook/tabs/people.ts`: `parsePeople` reads it when present into `PersonRow.welcomeSent` (null when blank or missing).
- `src/lib/server/mirror/store.ts`: stores `p.welcomeSent` into `person.welcome_sent` (`src/lib/server/db/schema.ts`).
- `src/routes/(app)/people/[key]/+page.svelte`: displays `p.welcome_sent` under `<dt>Welcome email sent</dt>` when non-empty. The app never writes this column.

### Transition rule (both headers accepted)

Both the Welcome script and the web app accept either header during the rollout:

- **Web app (`src/lib/workbook/shape.ts`, `src/lib/workbook/tabs/people.ts`):** `EMAIL_STATUS_HEADER = 'Email Status'` joins `WELCOME_HEADER = 'Welcome email sent'` in `TABS.people.optional` (keeping `HEADER_ALIASES` empty per existing shape tests). `parsePeople` reads `Email Status` if present, else `Welcome email sent`, else `null` (the same pattern as `setupOnFile`). Because **Email Status** holds comma-separated chip labels (such as `Welcome` or `4 Booked, Welcome`), `person.welcome_sent` continues to store and display the cell text cleanly with no schema migration needed.
- **Welcome script (`apps-script/welcome/Core.js`):** `findColumns` looks up `'Email Status'` first and falls back to `'Welcome email sent'`. If neither is present, `missing` reports `'Email Status'`.

## One-time migration

Two functions in `apps-script/welcome/Main.js` (backed by pure planners in `Core.js`) let the owner migrate the live **People** tab from the Apps Script editor:

1. **`migrateEmailStatusDryRun()`**: Reads People under the script lock, locates the `Email Status` / `Welcome email sent` column, inspects every data row (values, formulas, and notes), and logs only counts (whether the header needs renaming, and how many rows are `sent`, `drafted`, `no-email`, `already-onboarded`, `skip`, `already-chips`, `blank`, `formula`, or `other`, plus 1-based row numbers of `other` rows). Makes zero edits and logs no names, emails, links, or cell values.
2. **`migrateEmailStatus()`**:
   - Renames the header cell from `Welcome email sent` to `Email Status` if not already renamed.
   - Converts each `Sent YYYY-MM-DD` -> chip `Welcome` + cell note line `Welcome sent YYYY-MM-DD`.
   - Converts each `Drafted YYYY-MM-DD` -> chip `Welcome` + cell note line `Welcome drafted YYYY-MM-DD`.
   - Normalizes `Not sent: no email`, `Already onboarded`, and `skip` to their chip text, leaving notes untouched.
   - Leaves `blank`, `already-chips`, `formula`, and `other` rows untouched.
   - Applies `SpreadsheetApp.newDataValidation().requireValueInList(EMAIL_STATUS_CHIPS, true).setAllowInvalid(true).build()` to rows `2..maxRows` of the column.
   - Logs only summary counts and `other` row numbers.

### Manual step required by Google Apps Script limits

Google Apps Script's `DataValidationBuilder` has no method to enable **Allow multiple selections** or set the **Chip** display style programmatically. After running `migrateEmailStatus()`, the owner opens **Data > Data validation** on People's `Email Status` column in Google Sheets, opens **Advanced options**, selects **Chip** display style, and checks **Allow multiple selections**. (Running `migrateEmailStatus()` again after enabling multiple selections in Sheets would overwrite the rule via `setDataValidation` and clear that checkbox, so run `migrateEmailStatus()` before enabling the checkbox.)

## Open questions

1. **Step number conflict with Developer Decoded:** On the **Email templates** tab, `Onboarding form` is step 1, `You're booked` is step 4, `Day-before reminder` is step 6, `How did it go?` is step 8, and `Welcome email` has no step number. On the workbook's **Developer Decoded** tab, step 4 is `Welcome` (1 Plan, 2 Sign up, 3 Call, 4 Welcome, 5 Book, 6 Sheets out, 7 Confirm, 8 Report, 9 Pickup, 10 Count, 11 Rebook). This spec uses the **Email templates** numbers for now; reconcile the two step numberings with Dom before the second email script ships.
2. **Person page label in the web app:** `src/routes/(app)/people/[key]/+page.svelte` currently renders `<dt>Welcome email sent</dt>`. Once the live workbook column is migrated to **Email Status**, decide whether to update that label to `Email status` (or read the header label dynamically).
3. **Separate reminder chips vs one `6 Reminder` chip:** Currently all three step-6 reminder templates map to `6 Reminder`. Confirm with Dennis and Lea whether they ever need separate chips for unconfirmed vs confirmed vs place-wide reminders.
4. **Runner email chip:** `Runner: take sheets to someone` goes to runners, not general volunteers, and is omitted from the chip list for now. Decide whether a runner chip is needed when the second script is built.
