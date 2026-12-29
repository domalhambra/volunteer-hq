# Formatted emails from the Email templates tab

Approved by Dom on 2026-12-15. On the VHQ Walkthrough Continued call that day, Dom told Dennis the script would turn what he types in a template into real formatting, so his after-shift email can have bold, italics and bullets.

## Why

Dennis writes the emails in the Email templates tab. They go out as plain text, so he was planning to send the after-shift instructions by hand to get bold and bullets. He should be able to type simple marks and have the email arrive formatted.

## Goals

- In a template, `**bold**`, `_italic_` and lines starting with `- ` arrive as bold, italics and bullets.
- Added 2026-12-29: `[words](address)` arrives as a link on the words.
- The test draft and the real email come from one converter, so they can't disagree. The preview column is a close plain-text read, not exact (Dom accepted this, 2026-12-15).
- Every email also carries a plain-text copy with the marks removed.
- No new permission for the workbook scripts.

## Non-goals

- Headings, images, colours, fonts, tables or tracking. The email should look like a person wrote it, not like a newsletter.
- A pop-up preview window or a menu item. Both need the `script.container.ui` permission, which was removed with the Volunteer HQ menu on 2026-12-11 (`docs/decisions.md`); adding it back means the campaign account approves the scripts again.

## Anti-goals

- A link or email address that comes out half italic.
- A volunteer's name or a place name that gets formatted because it holds a star or underscore.
- A bug that garbles a real Welcome email (Welcome is on Send).

## The design

### One converter

A pure function in the email scripts turns template text into two bodies: HTML and plain text. It lives beside the renderer in `apps-script/emails/Core.js` (`emailsRender`), and the Welcome renderer (`apps-script/welcome/Core.js`, `fillWelcome`) calls the same function: both scripts already run in one bound project (`apps-script/welcome/Main.js` calls into the emails script). Both renderers today drop lines and fill in values in one pass, line by line, and some fill-ins span several lines (`{shift}`), so each renderer is restructured to keep the line-dropping, then format, then fill in.

Rules, applied in this order:

0. **Typed links (2026-12-29).** `[words](address)` is set aside first, and its words are formatted on their own, so a mark never straddles a link. The address must be a web address (`https://` may be left off), an email address or one link fill-in. Anything else in brackets is still a note, and its line is left out. The plain-text copy reads `words (address)`; a subject keeps the words only.
1. **Set aside links and email addresses.** Every web link and email address is swapped for a placeholder before any formatting, and put back untouched at the end.
2. **Format the template's own text.** `**text**` is bold. `_text_` is italic only when the opening underscore follows a space, a line start or opening punctuation, and the closing one comes before a space, a line end or punctuation; an underscore inside a word (`first_name`) stays. A line starting with `- ` is a bullet; consecutive bullet lines make one list. `\*` and `\_` give a literal star or underscore.
3. **Fill in last.** Fill-in values (names, places, links) go in after formatting, HTML-escaped, so volunteer data is never formatted.
4. **Plain text.** The same text with the marks removed, bullets kept as `- ` lines.

The HTML is minimal: paragraphs, `<strong>`, `<em>`, `<ul>`, and links. No styles beyond what the client defaults to.

### Sending

Where the scripts call `GmailApp.sendEmail` and `GmailApp.createDraft` (`apps-script/emails/Main.js`, `apps-script/welcome/Main.js`), they pass the plain text as the body and the HTML as `htmlBody`. The current scopes already cover this.

### Previewing

- The preview column on Email templates stays a formula. It strips the marks, so Dennis reads clean text there.
- A new "Test draft" tick box on each Email templates row (Dom's pick, 2026-12-15). Ticking it builds that row's email with the example fill-ins the preview column uses, saves it as a draft in the campaign Gmail (the account the email script's edit trigger runs as, which is the account the real emails come from), and clears the box. It runs from the existing edit trigger (`onEditEmails` in `apps-script/emails/Main.js`) and needs no new permission. The builder first confirms that trigger is installed on Live.

### The app

The app's copy-a-message text (`src/lib/schedule/messages.ts`, rendering through `src/lib/schedule/templates.ts`) strips the same marks, so nobody copies raw stars.

## Approaches considered

- **A, one converter for sending and previewing** (picked). Preview and send can't disagree; plain-text copy included; no new permission.
- **B, the script writes bold and italics into the preview cells after each edit.** Feels natural in the sheet, but it only approximates the email and adds another script that runs on every edit.
- **C, strip the marks from the preview only.** Cheapest, but Dennis never sees the formatting before it goes out.

## Testing

- Unit tests in `tests/appsScript/` next to `tests/appsScript/emails.test.ts`: bold, italics, bullets, escapes; links and email addresses with underscores; `snake_case` words; stray single stars; names and places with `*`, `_`, `<` and `&` as fill-ins; every existing template row rendered before and after, plain text unchanged apart from removed marks.
- Sandbox: under the Sandbox lock, push to the Sandbox's own script only (check its script ID is not Live's), set the email modes to Draft, and run each email type. Drafts go only to the three allowed test addresses. Dom checks them in HEY, Gmail and Fastmail, on desktop and phone.
- Live: only after Dom's yes, pushed with the modes as they are. No manifest change.

## Left to the builder

- Whether numbered lists (`1. `) are worth adding; skip unless a template needs them.
- Where the shared converter lives if the two scripts are separate files in the live project.
- The runbook update in `docs/runbooks/workbook-email-sender.md` and a handbook line on the marks Dennis can type.
