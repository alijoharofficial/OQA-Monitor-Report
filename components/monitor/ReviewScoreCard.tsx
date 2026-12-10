'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { ScoreRing } from '@/components/report/ScoreRing';
import { Chip } from '@/components/ui/Chip';
import { Icon } from '@/components/ui/Icon';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { monitorConfig, qualityWarningHints, qualityWarningLabels, reviewComponentLabels, type ReviewComponentResult } from '@/lib/monitor';
import { useReview } from './ReviewContext';

const tone = (v: number) => (v >= monitorConfig.ring.green ? 'bg-success' : v >= monitorConfig.ring.amber ? 'bg-warn' : 'bg-danger');

export function ReviewBars({ components }: { components: ReviewComponentResult[] }) {
  const reduce = useReducedMotion();
  return (
    <ul className="grid gap-1" aria-label="Review quality by part">
      {components.map((c, i) => (
        <li key={c.id} className="grid grid-cols-[6.75rem_minmax(0,1fr)_2rem] items-center gap-2">
          <span className="truncate text-[12px] text-ink">
            {reviewComponentLabels[c.id]} <span className="text-[10px] text-muted">{Math.round(c.weight * 100)}%</span>
          </span>
          <span className="block h-1 overflow-hidden rounded-full bg-soft">
            <motion.span
              className={cn('block h-full rounded-full', c.pending ? 'bg-locked' : tone(c.score))}
              initial={reduce ? false : { width: 0 }}
              animate={{ width: `${(c.score / 5) * 100}%` }}
              transition={{ duration: reduce ? 0 : 0.6, delay: reduce ? 0 : 0.1 + i * 0.05, ease: [0.22, 1, 0.36, 1] }}
            />
          </span>
          <span className={cn('text-right text-[12px] font-semibold tabular-nums', c.deductions.length ? 'text-ink' : 'text-success')}>
            {c.score.toFixed(1)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "Your review quality" mini card above the form. Click to open "How your score works". */
export function ReviewScoreCard({ onOpen }: { onOpen: () => void }) {
  const { reviewScore, warnings, readOnly, todos } = useReview();
  return (
    <section aria-labelledby="review-score-heading" className="rounded-card border border-line bg-card shadow-card">
      <button type="button" onClick={onOpen} className="block w-full rounded-card px-4 py-3.5 text-left transition hover:bg-soft/40 sm:px-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 id="review-score-heading" className="font-serif text-base font-semibold">
              Your review quality
            </h2>
            <p className="text-[11px] text-muted">How well you reviewed — not how the class went</p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-0.5 text-[12px] font-medium text-accent">
            How it works <Icon name="chevronRight" size={13} />
          </span>
        </div>
        <div className="mt-2 flex items-center gap-4">
          <ScoreRing
            value={reviewScore.total}
            size={76}
            thresholds={monitorConfig.ring}
            ariaLabel={`Your review quality ${reviewScore.total.toFixed(2)} out of 5${readOnly ? '' : ', provisional'}`}
          />
          <div className="min-w-0 flex-1">
            <ReviewBars components={reviewScore.components} />
          </div>
        </div>
      </button>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-4 py-2.5 sm:px-5">
        {reviewScore.pendingAudit ? (
          <Chip size="sm" tone="locked" icon="hourglass">
            Accuracy: pending audit
          </Chip>
        ) : null}
        <span className="text-[11px] text-muted">{readOnly ? 'As submitted.' : 'Provisional, if you submit now.'}</span>
        {warnings.map((w) => (
          <Tooltip key={w} content={`${qualityWarningHints[w]} Logged for admin; no score change here.`} label={qualityWarningLabels[w]}>
            <Chip size="sm" tone="warning" icon="alert">
              {qualityWarningLabels[w]}
            </Chip>
          </Tooltip>
        ))}
      </div>
      {!readOnly && todos.length ? (
        <div className="border-t border-line px-4 py-3 sm:px-5">
          <p className="mb-1.5 text-[12px] font-semibold text-ink">Before you submit</p>
          <ul className="grid gap-0.5" aria-label="Before you submit">
            {todos.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => document.getElementById(t.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className="flex w-full items-start gap-2 rounded-md px-1 py-0.5 text-left text-[12px] text-ink transition hover:bg-soft"
                >
                  <span aria-hidden className="mt-0.5 h-3 w-3 shrink-0 rounded-[3px] border border-line-strong bg-card" />
                  {t.label}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[11px] text-muted">These block Submit; they don&apos;t lower your score.</p>
        </div>
      ) : null}
    </section>
  );
}
