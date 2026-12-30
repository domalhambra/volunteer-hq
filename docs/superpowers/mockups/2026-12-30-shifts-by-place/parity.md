# Parity: a day's shifts grouped by place

Mockup: `B-by-place.html` (computer) and `B-by-place-phone.html` (phone). Open either file in a browser; the keys, filters and calendar work. They are version B of the private artifact "Proposed: a shorter shift list" (https://claude.ai/artifact/CJ1ETz69R11PM6zHdPZznz), which also shows today's page, A (slim rows) and C (the whole day at once). Dom chose B on 2026-12-30. Rules: `docs/mockup-parity.md`. Every place and shift is made up.

It replaces the day's list in `../2026-12-07-scheduler-calendar/`. That mockup still decides the calendar, the steps and the tray.

## Checked 2026-12-30, in the local preview at 1280px and 390px

| In the mockup | In the app | State |
|---|---|---|
| One block for each place, its times as keys: three across on a computer, two on a phone | The same | checked |
| Priority places first, a star on each priority time | The same | checked |
| One click picks a time; the key turns blue; the picked box shows Continue booking | The same. On a phone the picked key stays in view above the pinned box. | checked |
| "Want to collect on your own time?" under the calendar, or after the shifts on a phone | The same, and at the end of the phone's day sheet | checked |

## Differences, and why

- The app also shows the part of town and the street address, as before, so a place's first lines can wrap.
- The mockup has one priority heading. The app has two when a shift is pinned, `★ Top priority shifts` and `★ More priority shifts` (Dom, 2026-12-30, after it went live).
- The mockup's calendar shows one month with a switch. The app's runs from this week on, across months (Dom, 2026-12-30).
- The app says `noon`, as everywhere else; the mockup says `12 pm`.
- Not drawn in the mockup, settled while building: booked, not free, within the hour, a place to be confirmed, and changing to a different shift. The rules are in `docs/decisions.md`, 2026-12-30.
- The sign-up page keeps a checkbox in each key, because people can take several shifts there.
