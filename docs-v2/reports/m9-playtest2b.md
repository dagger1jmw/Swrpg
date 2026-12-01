# m9-playtest2b: survey hours, the mission roll's count, the Trials projection (Jared, 30 Nov 2026)

Follows docs-v2/reports/m9-playtest2.md. Decisions D-649 to D-651 (decisions.md, 2026-11-30). Tests: tests/m9/playtest2b.test.ts (6 new).

## Results

- npm test: 2,553 of 2,553 green (92 s).
- typecheck and lint: clean.
- test:all: 2,615 of 2,615 green (1,211 s); rank ages and the Padawan curve hold at 5 h.

## 1. The fundamentals over 5 hours (D-649)

FORM_TRANSFER_HOURS 20 → 5. The Trials' opening age (the survey's own blocks):

| Character | One-session transfer (before m9-playtest2) | 20 h | 5 h (now) |
| --- | --- | --- | --- |
| Jared's playtest character, no priorities | 10.02 | 10.45 | 10.11 |
| Jared, Forms II-VI as priorities from 10 | 10.01 | 10.11 | 10.04 |
| The Average, no priorities | 11.32 | 11.32 | 11.32 |
| The Average, Forms II-VI as priorities from 10 | 11.28 | 11.28 | 11.28 |

Jared's Trials now open about 40 days after his 10th birthday, about the "month of the survey" asked for. The Average doesn't change at any setting: Shii-Cho 24 at 11.3 is what holds it back, and the ramps are done well before then.

## 2. The mission roll's count (D-650)

The daily roll now counts days at home from the same point as the duty card (one function, `offDutyFrom`): the latest of the last mission's end, the last return home and the rank's start. The first two quiet days stay. A new Padawan starts at the bottom of the hazard curve, not at the top from a campaign start years ago; a long stay at home still raises it (tested on the hazard function with the hook's count). This changes mission timing for anyone whose rank began or who came home after their last mission; the mission-spacing measures (`npm run missions`, outside test:all) were not re-run.

## 3. The Trials projection (D-651)

The routine preview and the Initiate's Rank card show "On this routine the Initiate Trials open at about 10.1" (Jared; the real skip opens them at 10.11). It's the preview's day loop carried on a week at a time on a copy of the state, up to the Service Corps age. When the Trials don't open by 13, a warning says what holds them back and what to change. The Average with Forms II-VI as priorities from 7 gets: "Shii-Cho reaches only 21 by 13 (24 needed); only 0 of Forms II-VI reach 18 by 13 (4 needed): give the saber class back its hour (no priorities, or Shii-Cho only) or add Shii-Cho; their fundamentals come from Shii-Cho, so it comes first".

It takes a few seconds (about 2 ms a game day, up to about 4 s from 7 to 13), so the app runs it off the render, once per state and routine (only the latest draft while editing), and shows "Working out when the Initiate Trials open on this routine…" meanwhile. Not checked in a browser.

## Tests corrected for a ruling

- The 20 h tests now read FORM_TRANSFER_HOURS: formTransfer, niman, playtest2 (the skip card's line; Jared's opening age now 10.05-10.3).
- b12: with Ataru at push the week holds all 5 hours, so it projects the whole transfer plus a week's drills.
- b11 and fixTrials: back to their original 10.3 bound (the Trials open by about 10.11 again).
