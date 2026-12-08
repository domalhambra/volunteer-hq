# Settings rebuilt as plain questions, with pages you can hide

Dom, 2026-12-07. Status: draft for Dom's approval.

## Why

Settings grew one box at a time and reads as a pile. Organizers should see, before they change anything, what a setting does and who notices. Dom also wants to hide pages the team does not use.

## Approaches

Three mockups were made from scratch (section rail, plain questions, chapters on one page). Dom picked **plain questions**: `docs/superpowers/mockups/settings-questions/index.html`. The mockup is the authority for layout and clicks; this spec is the authority for rules and words.

## What gets built

1. **Settings page** rebuilt as eight numbered question cards with a jump bar, each with a "What this changes" preview beside the controls, as in the mockup. Every current form action keeps working (`add`, `remove`, `rename`, `private`, `zone`, `petition`, `sheets`, `goal`, `setupform`, `reach`, `sync`, `syncoff`, `moveback`). Previews are drawn from the group's own data, not made-up data.
2. **Which pages does your team use?** (question 1). A switch for Pipeline, People, Places, Messages, Petition and Updates.
   - Stored per group as a list of hidden pages (new column, migration in `scripts/migrate.mjs` and `src/lib/server/db/schema.ts`).
   - The Petition switch *is* the petition add-on (`petition_on`); no second setting.
   - A hidden page is gone from the menu for the whole team, its address sends people to Schedule, and links to it elsewhere disappear (the waiting count on Messages, "Open the pipeline", person links become plain names when People is hidden, place picker when Places is hidden). Nothing is deleted.
   - Each switch saves at once and shows the usual Undo toast, like the petition button does today.

## Calls made on the mockup's open questions

- **Schedule and Settings are always on.** Schedule is the home page and the only page Viewers always have, so hiding it leaves nowhere to land. (Answers open questions 1 and 3.)
- **Switches save at once, with Undo.** (Question 2.)
- **When Petition is off, questions 7 and 8 stay visible but dimmed**, with a line saying the saved goal and drop spots are kept and a button to turn Petition back on. (Question 4.)

## Not in this change

Any new setting beyond page visibility; changes to what Viewers may see; email.

## Done when

Every old control is reachable in the new page; hiding each page removes it and its links, and its address redirects; `npm test`, `npm run check` and `npm run build` pass; the built page is checked side by side against the mockup at phone and desktop width.
