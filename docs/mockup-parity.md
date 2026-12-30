# Mockup parity

How a screen gets from Dom's comments on a mockup to the built app without loss. Read this before you change a mockup, write a spec or plan from one, brief an implementer, or review a screen.

## Why this exists

Until 2026-12-06 a screen reached the code through four retellings: the mockup, then the spec's prose, then a plan task, then a task brief. Implementers were told the brief is the requirement. Reviewers checked against the brief and the spec. Nobody opened the mockup, and no step compared the built screen with it. Dom's comment threads on the published mockups were answered ("Done") and then left open, so no list said which asks had reached the app.

Two copies of the Pipeline mockup also drifted: red team rulings (C4, G2, G9, G12) changed the repo copy, and the published artifact was not republished. The docs index said the built app follows the spec where the two differ, so the spec's prose won by default.

## Who is the authority

| Question | Authority |
|---|---|
| Layout, order, what is visible, what a click does, how many clicks a job takes | The mockup |
| Rules, data, permissions, words, edge cases | The spec |
| A disagreement between the two | Nobody. Stop and ask Dom. Record his answer in the spec and in the mockup's legend. |

## The rules

1. **One mockup, one file.** The repo file is the source. Each comment round edits the repo file, commits it, and republishes the same file to the same artifact. Never edit the artifact alone, and never edit the repo copy without republishing.
2. **Comment threads are the requirements list.** Each round, add every new thread to the mockup's parity.md, beside the mockup: thread id, what Dom asked, the element or anchor, and its state (`mocked`, `built`, `checked`). A spec section that comes from a thread names the thread id.
3. **A thread closes only after a parity check.** Reply "Done" in the thread when the mockup changes. Resolve the thread only when the built screen matches it and the check below has passed. An open thread is unfinished work.
4. **Every plan task for a screen names the mockup file and the anchor.** The brief says: open the mockup in a browser before you build, and match it. The spec text alone is not enough.
5. **Every screen review has a parity step.** Take screenshots of the built page and the mockup at phone width (390px) and desktop width (1280px), side by side. List every difference. Each difference is fixed, or it is a ruling from Dom that is written in the spec and the mockup's legend.

## The parity check

1. Open the mockup and the built page with the same made-up data.
2. Take the four screenshots: mockup and build, at 390px and 1280px.
3. Walk parity.md. For each thread in `mocked` or `built`, find the element in both screenshots.
4. Do each job on the page by clicking, and count the clicks in both.
5. Write the result in parity.md: `checked` with the date, or the difference.
6. Resolve the checked threads on the artifact.

## Where the mockups are

| Mockup | Artifact |
|---|---|
| `superpowers/mockups/2026-12-30-shifts-by-place/B-by-place.html` | Proposed: a shorter shift list (B) |
| `superpowers/mockups/2026-12-07-scheduler-calendar/s/proposed-scheduler-calendar.html` | Proposed: the scheduler as a calendar |
| `superpowers/mockups/2026-12-07-messages-queue/s/proposed-messages.html` | Proposed: Messages, two layouts |
| `superpowers/mockups/2026-12-07-email-templates-tab/index.html` | Proposed: Email templates tab |
| `superpowers/mockups/2026-12-06-dennis-asks/s/proposed-dennis-asks.html` | Proposed: Dennis's asks |
| `superpowers/mockups/2026-12-05-pipeline/s/proposed-pipeline.html` | Proposed: Pipeline page |
| `superpowers/mockups/2026-12-04-screen-review/` | Volunteer HQ screen review |
| `superpowers/mockups/2026-12-03-information-first/` | Volunteer HQ mockups |
