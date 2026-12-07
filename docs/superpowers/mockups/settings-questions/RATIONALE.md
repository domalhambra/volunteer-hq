# Settings Redesign Mockup: "Questions" Direction

## The idea in three sentences

Every settings group is rewritten as a plain-language question an organizer would actually ask, paired side-by-side with a live "What this changes" preview of what teammates or volunteers will see. Instead of guessing what a toggle or blank box does across the rest of the app, the organizer sees the live top menu, volunteer turned-off page, call script, or drop-spot card update right next to the control as they change it. Hiding pages in the main menu sits first as Question 1, folding the existing Petition add-on toggle into the same list and explaining clearly that hiding a page hides its links without deleting any data.

## Old-to-new map

Every existing control and form action from `src/routes/(app)/settings/+page.svelte` and `+page.server.ts` lands in one of eight numbered question cards, reachable from a quick jump bar at the top:

| Old section & control (`+page.svelte`) | Where it lands in the mockup | Notes |
|---|---|---|
| *(New)* Main menu page visibility (`Schedule`, `Pipeline`, `People`, `Places`, `Messages`, `Petition`, `Updates`) | **1. Which pages does your team use?** | Interactive switches update the live top bar, viewer menu preview, and cross-link impact list. `Settings` is locked on. |
| **Petition add-on** on/off button (`?/petition`) | **1. Which pages does your team use?** (`Petition` switch) | Folded directly into page visibility. Turning `Petition` off pauses Questions 7 and 8 without deleting saved goals or drop spots. |
| **Who can sign in** (`?/rename`, `?/private`, `?/remove`, `?/add`) | **2. Who can sign in?** | Keeps all team rows, inline name edit, viewer private-events toggle, safe removal guard on the last organizer, and the add-person form. |
| **Your workbook** (`?/sync`, `?/syncoff`, `?/setupform`, `?/moveback`, links to `/home/connect`, `/settings/move`, `/export`) | **3. Where does your team make changes?** | Covers all 4 states (`mirror`, `synced`, `moved`, no workbook) with Onboarding form URL (`setup_form_url`) and move-over/export actions. |
| **Links to share** (`CopyBlock` for `/join/<slug>`, `/join/<slug>/new`, `/free/<slug>`) | **4. Which links can you share with volunteers?** | Shows active vs paused state based on workbook mode, with copy buttons and tabbed volunteer page previews. |
| **How volunteers reach you** (`?/reach`: `cname`, `cphone`, `cemail`) | **5. How do volunteers reach you if their link is off?** | Live miniature of the volunteer "This link is turned off" page updates as name, phone, or email changes. |
| **Time zone** (`?/zone`) | **6. What time zone are your shifts in?** | All 7 time zones with a live shift check-in and clock preview. |
| **Petition add-on** goal form (`?/goal`: `signatures`, `by`, `weekly`, `overdue`) + workbook Home note | **7. What is your signature goal?** | Shows workbook-read notice when not moved; pauses cleanly with a one-click restore button when `Petition` is hidden in Question 1. |
| **Petition sheets** (`?/sheets`: Petition Keepers, 5 drop spots, orphaned keeper tag, Runners list + People link, `print_own` checkbox) | **8. How do petition sheets move and come back?** | Side-by-side Keeper vs Runner role cards, 5 drop spot inputs, print-own checkbox, and live volunteer drop-spot preview. |

## What each setting's implication note says

- **1. Which pages does your team use?**
  - `Schedule`: Shows or hides the daily, weekly, and 28-day shift calendar (and notes fallback routing if Schedule itself is hidden).
  - `Pipeline`: Hides Pipeline and removes "Open the pipeline" from Schedule's Today board.
  - `People`: Hides People and turns volunteer names on Schedule and Pipeline into plain text instead of profile links.
  - `Places`: Hides the Places page and removes the place picker in Pipeline and "Add a place" links; nothing is deleted.
  - `Messages`: Hides Messages, its waiting badge, "Messages for this day" on Schedule, and email step buttons in Pipeline.
  - `Petition`: Turns off the Petition add-on, hides Petition, removes sheet stops from Pipeline, and pauses Questions 7 and 8 without deleting saved settings.
  - `Updates`: Hides the Updates feed and keeper drop-off confirmation rows.
  - `Settings`: Always on so the team can always return to Settings.
- **2. Who can sign in?**
  - *Google email*: Lets that Google account sign in right away.
  - *Their name*: Shown on call history and the call script; leaving it blank shows the email.
  - *Role (`Organizer` / `Viewer`)*: Organizer gets full access; Viewer sees only Schedule (and Petition if on) with short names, no phones, no addresses, and no edits.
  - *Let them see private events*: Shows or hides private events on a Viewer's Schedule.
  - *Remove*: Ends that person's sign-in access (blocked for the last remaining organizer).
- **3. Where does your team make changes?**
  - *Workbook mode / Sync / Move over*: Picks whether edits happen only in the Google Sheet, write both ways (`synced`), or live only in Volunteer HQ (`moved`).
  - *Onboarding form's address*: Sends unrecognized volunteers on the sign-up link to this form instead of a dead end.
  - *Take a copy of everything*: Downloads a full spreadsheet copy of schedules, people, and sheets.
- **4. Which links can you share with volunteers?**
  - *Sign-up link*: Volunteers type their phone or email and go straight to their own page to book a shift (active in `synced` and `moved`).
  - *Sign-up form link*: Lets brand-new volunteers sign up and pick spots; each new person waits for review (`moved` only).
  - *When are you free link*: Lets volunteers who cannot make listed shifts tell you which days they are free (`moved` only).
- **5. How do volunteers reach you if their link is off?**
  - *Your name*: Sets the name in "Ask [Name] for a new link".
  - *Phone for calls and texts*: Shows Call and Message buttons on the turned-off page; clearing it hides them.
  - *Email*: Shows an Email button and your address; clearing it hides email.
- **6. What time zone are your shifts in?**
  - *Time zone*: Sets what "today" is, when shift check-ins trigger, and the clock shown on timestamps.
- **7. What is your signature goal?**
  - *Signatures needed*: Sets the target bar and remaining count on the Petition page.
  - *By this date*: Calculates how many signatures per day are needed to finish on time.
  - *Signatures a week*: Draws the weekly target line on the Petition week-by-week chart.
  - *Days sheets can be out before a pickup is overdue*: Flags holders on Petition and Pipeline when sheets have been out longer than this (empty means 10).
- **8. How do petition sheets move and come back?**
  - *Drop spots & Petition Keepers*: Listed on every volunteer's own page and tells Updates whose queue gets each drop-off.
  - *Runners*: Shown in the runner picker on Pipeline with a Sheet Runs link; managed on People.
  - *Volunteers may print their own sheets*: Lets volunteers choose "I can print my own sheets" when booking a shift.

## Open questions

1. **What if an organizer hides `Schedule`?** The specification says a hidden page's URL redirects to `Schedule`. If `Schedule` itself is allowed to be hidden, should visiting `/schedule` (or any other hidden page) redirect to the first visible page in the menu order, or should `Schedule` remain locked on alongside `Settings`?
2. **Immediate toggle vs explicit Save for page visibility:** In the current app, `?/petition` submits immediately on button press while text/number forms use a Save button. Should each page-visibility switch submit immediately (with an Undo toast), or batch with a Save button?
3. **Viewers when both `Schedule` and `Petition` are hidden:** Viewers only ever see `Schedule` and `Petition`. If an organizer hides both, what should a Viewer see upon signing in?
4. **Paused Petition sections vs hidden sections:** This mockup keeps Questions 7 and 8 visible in a dimmed "paused" state when `Petition` is hidden so organizers know their goals and drop spots were not lost. Should those two sections stay dimmed and inspectable, or collapse into a single summary line?
