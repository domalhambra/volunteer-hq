# Priority star on the volunteer pages

Date: 2026-12-09. Status: approved by Dom. Its plan is `docs/superpowers/plans/2026-12-09-volunteer-priority-star.md`.

## Why

Dennis Jaffe, the volunteer coordinator, needs volunteers who schedule themselves to see which spots are priorities and consider them first. Today the priority flag reaches staff only.

## Source of truth

The **Priority** tick box on the Places tab (`Places.Priority`). The Priorities tab is deprecated: nothing here builds on it. The old `'star'` kind (from Priority data) is not shown to volunteers. On the volunteer pages only `'place'` priority counts: an open spot is a priority spot when its place has Priority ticked.

## What changes

On both volunteer pages:

- the sign-up page, `src/routes/(public)/join/[slug]/new/`, which lists spots with `src/lib/components/OpenSpots.svelte`;
- the volunteer's own scheduling page, `src/routes/(public)/v/[token]/`, with `ShiftCalendar.svelte`, `DaySheet.svelte`, `PickTray.svelte` and `Marks.svelte`.

1. **Order.** Within each day, open spots at Priority-ticked places come first. Then the existing order: earliest start time, then place name.
2. **Star.** A small ★ before the place name on each priority spot. It has an accessible label, so a screen reader says "Priority".
3. **Calendar day.** On `/v`, a day with at least one open priority spot also gets a small ★ in its calendar cell.
4. **Legend.** One line, exactly:

   > ★ Priority shift: please consider these first.

   It sits above the spot list, and on `/v` also above the calendar. It shows only when at least one priority spot is open in what the page is showing.

## What does not change

- Staff pages keep their ◆ marker and their order.
- Booking rules. The star is a nudge; nothing is forced, and every open spot can still be taken.
- The workbook. No new columns.

## Approaches considered

1. **Chosen: star, priority-first order and a legend**, reusing the priority data the app already puts on each open spot. Small, and the same on both pages.
2. **A separate "Priority spots" section.** Rejected: it lists each priority spot twice.
3. **Color only.** Rejected: it fails colorblind readers and is hard to see on small phones.

## Words

- Legend: `★ Priority shift: please consider these first.`
- Accessible name of each star: `Priority`.
