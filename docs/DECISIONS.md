# Decisions and assumptions

## Reuse
- This repository was empty. The teacher page lives in `OQA-Teacher-Report`; its design tokens, UI components, `ScoreRing`, `ComponentBars`, `ClassTimeline`, `Celebration`, `useServerNow` and `lib/report` engine were copied in. Small additive changes only:
  - `ComponentId` gains `quality` (Teaching quality) and `scoringConfig` gains `weights.heldWithQuality` and `includeMonitorQualityInClassScore` (default `false`). The teacher's weights and tests are unchanged.
  - `ClassTimeline` takes an optional `monitor` prop: a clickable "Flags" lane, watched shading, a playhead, click-to-seek and a hatched "not yet happened" area for live classes. Without the prop it renders exactly as on the teacher page.
  - `ScoreRing` takes optional `ariaLabel` and colour `thresholds`; `Tooltip` takes an optional `onActivate`.
  - New: `Segmented` (pill radio group) — the teacher page had no equivalent.
- `salaryDeductionTiers` lives in `lib/monitor/config.ts`. The teacher page's monthly tiers use a different shape (they can remove a student), so they're not merged; port this into a shared module when both pages share a codebase.

## Playback and live presence
- The player, timeline and "Play moment" links are optional. Watch time and flagged moments never block Submit and are not part of the monitor's score.
- Playback coverage and live presence (join time, live minutes) are still logged silently in the draft for the admin audit screen. They are not shown to the monitor; the timeline keeps its watched shading.
- Negative signs have no time field: ticking one silently saves the current class minute (live minute or player position) for admin's "jump to moment" link.
- "Very quick review" (a soft warning, no score change) is measured from the last moment something was playing.

## Decisions → teacher's class score
- Approve a lesson change: the provisional "doesn't match" curriculum score is removed. Reject: the system value is used; if that matches the book record the curriculum is 5, otherwise 3 (final).
- Accept a dispute or tick "System got this wrong": that deduction is removed. Reject a dispute: it stays, no longer marked disputed.
- Reject an attendance change: the system status is used. For classes not held, "Wrong" + a corrected status re-scores with that status (and shows section B if it's now a held class).
- Red-flag decisions don't change the class score (they go to admin).
- With `includeMonitorQualityInClassScore`, Teaching quality = average of the ratings given so far (pending at 5 until rated).

## Required fields
- Feedback is required when a change/dispute is rejected, attendance is marked wrong, a negative sign is added, or any rating is 1–2. Admin note is required when a red flag is confirmed.
- Submit is blocked until every decision is made (with severity/action or a rejection reason where needed), all 5 ratings are given when the class was held (or the attendance is confirmed), and the required feedback / admin note is written. These show as "Before you submit" in the score card and never lower the score.

## Monitor review quality (3 parts)
- Timeliness 35% · Accuracy 50% · Live response 15%. All numbers live in `monitorConfig`.
- Timeliness: within 4 hrs 5 · 4–12 hrs 3 · 12–24 hrs 2 · later 1; a red flag decided more than 1 hr after class end is −2 more (min 1). Measured from class end, using the time each verdict was set.
- Accuracy: "Pending audit" counts as 5. The admin audit (`AuditResult`) gives counts only: −2 per overturned decision, −2 per rating 2+ points from admin's (`countRatingsOff`), and a wrongly rejected or missed red flag sets Accuracy to 1.
- Live response: per alert, already in the class or joined within 3 min = 5, 3–6 min = 3, later or never = 1; several alerts are averaged; no alert = 5. "Already in the class" means the monitor's live join was at or before the alert.
- The monitor's 1–5 ratings of the teacher are not an input to `calculateMonitorReviewScore`; they only feed the teacher's class score. A test checks that all-1 and all-5 ratings give the same monitor score.
- "Same ratings every time" looks only at the last 20 submitted reviews (more than 80% with all five ratings the same), never at the current review.
- There is no admin audit screen in this repo yet; the logged data and `countRatingsOff` are ready for it.

## Queue and drafts
- Drafts (decisions, ratings, text and watched coverage) autosave to `localStorage` per session ID. Switching with unsubmitted input shows a "Leave this review for now?" prompt; the draft is kept either way.
- Queue order: unsubmitted red flags → live classes → closest deadline (red flags use their 1-hour deadline) → submitted.
- Live classes have no teacher report yet; the Teacher's report tab says so and shows system values.

## Not built
- No network calls; submit is local state. The video is a simulated surface (presence, noise and flag captions follow the class data).
- No monthly average is shown anywhere, by design.
