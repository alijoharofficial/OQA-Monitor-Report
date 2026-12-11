# Monitor class review

One page in the monitor portal where a monitor observes a 30-minute class (live as a silent observer, or from the recording), decides on red flags and the teacher's changes and disputes, rates the teaching, and submits one review. The monitor's own review quality (how well they reviewed, not how the class went) is shown live on the page.

Route: `/monitor/review/[sessionId]` (the site root and `/monitor` redirect to the top of the queue, `/monitor/review/c-1001`).

Built on the **Teacher Post-Session Report** design system (`alijoharofficial/OQA-Teacher-Report`). This repo was empty, so its tokens (`app/globals.css`), UI kit (`components/ui`), score ring, component bars, class timeline, celebration and the scoring engine (`lib/report`, `calculateScore`, `scoringConfig`) were brought over and reused as they are. The teacher's unit tests still pass here.

## Run

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # Vitest: teacher engine + monitor review score, class score, gating, queue, drafts
npm run typecheck
npm run build
```

### Mock scenarios

Add `?scenario=` to the URL, or use the **Dev** bar in the bottom-left (development, or production with `NEXT_PUBLIC_SHOW_SCENARIOS=1`). Switching never navigates.

| `?scenario=` | What it shows |
|---|---|
| `sample-clean` | Held class, no flags or edits, sampled. Full section B |
| `teacher-changes` | Teacher changed the main-book lesson and disputed noise and silence |
| `red-flag` | Contact-seeking detected at 12:40 in chat and speech. "Decide within …" countdown |
| `live-alert` | Class in progress (9 min in), teacher joined 4 min late, live alert raised 2 min ago |
| `noshow` | Student didn't join: only the attendance check is needed |
| `submitted` | Read-only, already-submitted review |

The queue drawer holds 12 mixed classes (2 overdue). The Dev bar also has **Clock ×20** (fast-forwards live classes and countdowns) and **Quality in class score** (turns on `includeMonitorQualityInClassScore`). The player has a dev-only **20×** speed.

## Structure

```
app/monitor/review/[sessionId]/page.tsx   server route, first load
lib/report/            teacher scoring engine (shared). Adds the optional `quality` component
lib/monitor/           pure monitor logic (no UI)
  config.ts            monitorConfig, salaryDeductionTiers
  reviewScore.ts       calculateMonitorReviewScore, quality warnings, salary deduction
  classScore.ts        teacher class score after the monitor's decisions
  requirements.ts      which sections show, submit gating checklist, missing fields
  flags.ts watched.ts  flagged moments and watched coverage
  queue.ts drafts.ts   queue sort/filter, per-session draft autosave
  __tests__/
lib/data/
  getMonitorReview.ts  data-access seam (swap for the real API)
  monitorMocks.ts      scenarios + 12-class queue
components/monitor/    MonitorReviewPage, ReviewContext, ReviewHeader, PlayerCard, EvidenceTabs,
                       ReviewForm, ReviewScoreCard, MonitorScoreModal, Drawers, Modals, ShortcutsPopover
```

## Connecting the real API

`getMonitorReview(id, { now })`, `getMonitorQueue()` and `getMonitorProfile()` in `lib/data/getMonitorReview.ts` return the shapes in `lib/monitor/types.ts` and `lib/monitor/queue.ts`. They're called on the server for the first load and in the browser when switching classes, so replace their bodies with fetches. Submitting currently updates local state (`confirm` in `MonitorReviewPage.tsx`); post the `SubmittedReview` there. The recording player is a simulated surface: drop a real `<video>` into `PlayerCard` and drive the same `tick`/`seek` actions from its `timeupdate`.

Red flags are only in the monitor payload (`MonitorSession.redFlags`), never in the teacher's `Session`.

## Keyboard

`J`/`K` next/previous flagged moment · `Space` play/pause · `1`–`5` rate the highlighted line (moves to the next) · `N` next class · `Ctrl+Enter` submit · `?` shortcuts.

See `docs/DECISIONS.md` for the choices made where the brief was open.
