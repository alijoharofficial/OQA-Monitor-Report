# Decisions and assumptions

## Reuse
- This repository was empty. The teacher page lives in `OQA-Teacher-Report`; its design tokens, UI components, `ScoreRing`, `ComponentBars`, `ClassTimeline`, `Celebration`, `useServerNow` and `lib/report` engine were copied in. Small additive changes only:
  - `ComponentId` gains `quality` (Teaching quality) and `scoringConfig` gains `weights.heldWithQuality` and `includeMonitorQualityInClassScore` (default `false`). The teacher's weights and tests are unchanged.
  - `ClassTimeline` takes an optional `monitor` prop: a clickable "Flags" lane, watched shading, a playhead, click-to-seek and a hatched "not yet happened" area for live classes. Without the prop it renders exactly as on the teacher page.
  - `ScoreRing` takes optional `ariaLabel` and colour `thresholds`; `Tooltip` takes an optional `onActivate`.
  - New: `Segmented` (pill radio group) — the teacher page had no equivalent.
- `salaryDeductionTiers` lives in `lib/monitor/config.ts`. The teacher page's monthly tiers use a different shape (they can remove a student), so they're not merged; port this into a shared module when both pages share a codebase.

## Observation
- A flagged moment counts as watched once the monitor has played from **10 seconds before it to 1 minute after**. The brief says "±1 min", but clicking a marker seeks to 10 s before it, so a symmetric ±1 min window could never be completed by clicking the flag. `config.seekLeadMin` / `flagWindowMin` control it.
- Flagged moments (must be played) = red flags + teacher-disputed signals that have a time. Other detected signals and the live alert are on the timeline but optional.
- Recording coverage counts every minute played, live or from the recording. Live minutes are counted separately for the 10-minute live rule.
- "Very quick review" is measured from the last moment something was playing.

## Decisions → teacher's class score
- Approve a lesson change: the provisional "doesn't match" curriculum score is removed. Reject: the system value is used; if that matches the book record the curriculum is 5, otherwise 3 (final).
- Accept a dispute or tick "System got this wrong": that deduction is removed. Reject a dispute: it stays, no longer marked disputed.
- Reject an attendance change: the system status is used. For classes not held, "Wrong" + a corrected status re-scores with that status (and shows section B if it's now a held class).
- Red-flag decisions don't change the class score (they go to admin).
- With `includeMonitorQualityInClassScore`, Teaching quality = average of the ratings given so far (pending at 5 until rated).

## Required fields and completeness
- Feedback is required when a change/dispute is rejected, attendance is marked wrong, a negative sign is added, or any rating is 1–2. Admin note is required when a red flag is confirmed.
- "Missing conditional fields" (Completeness) = rejection reasons, red-flag severity/action, negative-sign times, "Other" texts, and required feedback/note. Submitting is blocked while any are missing, so a submitted review always scores 5 here; the live card shows the deduction while you work.
- Red-flag 1-hour rule is measured from class end, using the time each verdict was set.

## Queue and drafts
- Drafts (decisions, ratings, text and watched coverage) autosave to `localStorage` per session ID. Switching with unsubmitted input shows a "Leave this review for now?" prompt; the draft is kept either way.
- Queue order: unsubmitted red flags → live classes → closest deadline (red flags use their 1-hour deadline) → submitted.
- Live classes have no teacher report yet; the Teacher's report tab says so and shows system values.

## Not built
- No network calls; submit is local state. The video is a simulated surface (presence, noise and flag captions follow the class data).
- No monthly average is shown anywhere, by design.
