# VHQ 2.0: the day-one cases

## 1. How to read this

These are the cases the first version of VHQ 2.0 needs. Each one becomes a test.
The cases marked **Path** make up the first build: the first path, described in `docs/vhq-2/brief.md`. Build those first.

The list was chosen on 2026-12-15. Two readers, working separately, rated all 472 cases in `docs/vhq-2/cases.md` without knowing the purpose. Either reader called 59 of them needed on day one. Each of those 59 is below, or in section 10 with the reason it is left out. The other cases came from a throwaway proof.
The words follow `docs/primitives/model.md`. Where a case conflicts with a decision in that page, the decision wins, and the case says so.

Source column: a number is a case in `docs/vhq-2/cases.md`. "Proof" means the 2026-12-15 proof found it. "Model" means `docs/primitives/model.md`.

## 2. Sign up and screen

| # | Case | Path | Source |
|---|---|---|---|
| 1 | A new sign-up makes a Person. If screening is on, that Person is held for a call. | Path | 1 |
| 2 | Signing up again with the same email matches that Person and fills only the blank details. It never changes a name. | Path | 2, proof |
| 3 | A held Person cannot book until an organizer clears them. Clearing them takes the line off the list. | Path | Proof, model step 0 |
| 4 | The same phone and the same first name match a Person only when exactly one Person fits. | | 5 |
| 5 | A shared phone under another first name makes a new Person and puts "Same person?" on the list. Nothing is merged. | | 6, model 4.7 |
| 6 | Sign-up saves the contact details with or without a chosen shift. | | 17 |
| 7 | An organizer can add a Person by hand with no email or address. A blank name is refused. | | 100 |

## 3. Finding a volunteer's page

| # | Case | Path | Source |
|---|---|---|---|
| 8 | A phone number or email on the public finder opens that volunteer's page. It creates nothing. | | 12 |
| 9 | When several people share the phone number, the finder asks for a first name and names nobody. | | 16 |
| 10 | An unknown or revoked link shows "not found" and nothing else. | | 426 |
| 11 | An organizer can revoke and reissue a volunteer's link. The old link stops at once. | | 178 |
| 12 | The finder always has a rate limit. Whether it sends a one-time code first is a campaign switch. Case 179 said no rate limit. The model's decision 3 wins. | | 179, model 4.2 |

## 4. Book

| # | Case | Path | Source |
|---|---|---|---|
| 13 | When two people go for the last spot at the same moment, one gets it and the other is told it has gone. This holds across separate server processes sharing one database. | Path | 22, proof |
| 14 | Booking an Opening that overlaps one the person holds is refused, and the refusal names the clash. Back to back is allowed. | Path | 23, proof |
| 15 | Booking the same Opening twice is refused. An archived Person cannot book. | | 24 |
| 16 | An organizer can book anyone onto any Opening, including one that has started. A volunteer cannot book one that has started. | | 39, proof |
| 17 | A Commitment can hold a day with no place yet. Nobody is told they are booked until a place is set. Two days before, a missing place goes on the list. | | Proof, model 5 |
| 18 | Moving a Commitment keeps the old spot unless the new one is won. Undo puts both halves back. | | Proof |
| 19 | A volunteer can cancel an upcoming shift, with an optional reason. | | 69 |
| 20 | An organizer can change an Opening's spots, never below the number booked. | | 320 |
| 21 | A regular Place has weekly times. Openings are made four weeks ahead with no duplicates. Changing or archiving the Place removes empty future Openings, keeps booked ones and says how many it kept. | | 106, 107 |
| 22 | Asking for extra sheets never lowers a confirmed Commitment. | | 324 |

## 5. Hand-off (paper on)

| # | Case | Path | Source |
|---|---|---|---|
| 23 | A booked Person with no sheets and none planned puts "Get sheets to" them on the list. Sheets the person still holds from an earlier shift cover the next one. No sheet count per shift is needed. | Path | Proof |
| 24 | Sheets always sit under a named person until they come back. Sheets given out for a group sit with the named person who took them. | Path | Proof |
| 25 | An organizer can plan a Hand-off out and its return for a volunteer. A planned Hand-off puts "Hand over" on the list on its day. | Path | 49, proof |
| 26 | A volunteer can ask for sheets with a count and a choice of pickup or drop-off. A drop-off shows the address on file and waits for an organizer. | | 32, 45, 46 |
| 27 | A planned drop-off lets the volunteer confirm it came, or say it has not. How strict this is is a campaign switch. | | 61, model decision 1 |
| 28 | A cancelled shift with sheets out or planned puts a line on the list. It stays until the sheets are collected, the plan is cancelled, or the person keeps them. | | 64, proof |
| 29 | Moving sheets between volunteers is refused to the giver themselves, to an unknown person, for zero sheets, or for more than the giver holds. | | 335 |

## 6. Messages

| # | Case | Path | Source |
|---|---|---|---|
| 30 | The booked message, the reminder and the report request each go once. The reminder is due from 24 hours before the start. Opening a page never sends anything. | Path | Proof |
| 31 | A change of time or place after a message has gone sends one "changed" message, even after the reminder. | Path | Proof |
| 32 | No placeholder, bracket or staff status word ever reaches a volunteer. A message line with nothing to fill in drops out. | Path | Proof, model 4.3 |
| 33 | On Local and the Sandbox, messages go only to addresses on an allow-list. An empty list sends nothing. | Path | 144 |
| 34 | A late booking gets one message, not a booked message and a reminder together. | | Proof |
| 35 | A person with no email turns a due message into a "Phone them" line on the list. | Path | Proof |
| 36 | Marking a reminder sent never confirms a Commitment. | | 269 |

## 7. Report and return

| # | Case | Path | Source |
|---|---|---|---|
| 37 | After the shift, "Ask how it went" stays on the list until a result is in. | Path | Proof |
| 38 | The report asks for signatures, from 0 to 10,000, and how the sheets come back. Zero skips the sheet questions. | Path | 279 |
| 39 | With no return plan, "Arrange to get sheets back" stays on the list. On the planned day, "Collect" takes its place. | Path | 87, proof |
| 40 | A volunteer cannot report before the shift ends, or over what staff recorded. | | 84, 424, proof |
| 41 | A no-show keeps no count and skips the other questions. Their sheets are still chased. | | 76, proof |
| 42 | An organizer can enter the whole report for a volunteer: went, came late or no-show, with a note. | | 85 |
| 43 | Signatures are credited to the place actually worked. | | Proof, model 4.7 |

## 8. Receive, count and verify

| # | Case | Path | Source |
|---|---|---|---|
| 44 | Sheets count as received only when the receiver records it. A second receipt is refused. | Path | 89, 298 |
| 45 | Reported, counted and verified stay three separate totals. Counted beats reported, and verified beats counted, for each Hand-off, counted once across all its shifts. | Path | 94, 97, model 4.5 |
| 46 | Every total can list the exact records behind it. | Path | Proof, model 4.5 |
| 47 | Part of a Hand-off can come back. The rest stays under the person's name. | | 93, proof |
| 48 | Zero is a count and blank is not. A total of only blanks shows blank. | | 303 |
| 49 | A misdated sheet goes back for correction and leaves the counted total until it returns. | | Proof |
| 50 | Outside counts, such as online or paid signatures, count without a shift and wait for verification. | | Proof |
| 51 | With verification samples, the headline is valid signatures from checked samples plus counted signatures not yet checked. | | 304 |
| 52 | The goal holds a target (zero means none), a deadline, a weekly target and an overdue limit, in the campaign's settings. | | 127 |

## 9. Records and safety

| # | Case | Path | Source |
|---|---|---|---|
| 53 | Undo puts back exactly one save. It refuses if the record changed since, or if undoing would leave linked records with nothing to point to. | Path | Proof |
| 54 | Real volunteer data never enters Local, the Sandbox or tests. | Path | 430 |
| 55 | Logs and alerts hold counts, record numbers, setting names and error kinds only. | Path | 184 |
| 56 | Every campaign's records are walled off from every other campaign's. | | 174 |
| 57 | A volunteer sees and acts on their own Commitments only. A link to anyone else's shows "not found". | | 175 |
| 58 | A volunteer never sees who holds the other spots on a shift. | | 176 |
| 59 | A Viewer never sees a phone number or email unless given that setting. | | 173, model 4.2 |
| 60 | An organizer adds team members to their own campaign only. | | 171 |
| 61 | Everything can be exported to a file. Nothing reads a file back. | | 163, model decision 15 |
| 62 | An import from a file drops any money column. | | 182 |
| 63 | Every link volunteers already hold on the old address lands on the matching page by a permanent redirect, for as long as their campaign runs. | | Dom, 2026-12-20 |

## 10. Left out, and why

| Case | Why it is left out |
|---|---|
| 50 | It orders checks around an outside onboarding form. The app is now the form (model decision 15). |
| 79, 241, 331 | They describe delivery runs and runners. Staff dropped the runner role on 2026-12-09. Case 25 covers planned hand-offs. |
| 116 | It lists stored status words. The brief proposes working them out instead. |
| 150 | It describes one design's schedule views. Screens come after the first path. |
| 299 | It describes unstaffed drop spots, which went with the runner role. |
