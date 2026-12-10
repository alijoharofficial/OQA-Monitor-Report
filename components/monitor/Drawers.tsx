'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import { TabList } from '@/components/ui/Tabs';
import { cn } from '@/lib/cn';
import {
  activeDeadline,
  filterQueue,
  monitorConfig,
  queueCounts,
  queueStatusLabels,
  reviewTypeLabels,
  sortQueue,
  type QueueFilter,
  type QueueItem,
  type QueueStatus,
} from '@/lib/monitor';
import { clockRange, countdown } from '@/lib/report/time';

const statusTone: Record<QueueStatus, ChipTone> = { not_started: 'neutral', in_progress: 'auto', submitted: 'success' };

function QueueDeadline({ item, now }: { item: QueueItem; now: number }) {
  if (item.status === 'submitted') return null;
  const left = activeDeadline(item) - now;
  const red = !!item.redFlagDeadlineAt;
  if (left <= 0)
    return (
      <Chip size="sm" tone="danger" icon="clock">
        {red ? 'Red flag overdue' : 'Overdue'} by {countdown(-left)}
      </Chip>
    );
  const mins = left / 60_000;
  const tone: ChipTone = red ? (mins < 10 ? 'danger' : mins < 20 ? 'warning' : 'neutral') : mins < 20 ? 'danger' : mins < 60 ? 'warning' : 'neutral';
  return (
    <Chip size="sm" tone={tone} icon="clock">
      {red ? 'Decide' : 'Review'} within {countdown(left)}
    </Chip>
  );
}

export function QueueDrawer({
  open,
  onClose,
  items,
  currentId,
  now,
  timezone,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  items: QueueItem[];
  currentId: string;
  now: number;
  timezone: string;
  onPick: (id: string) => void;
}) {
  const [filter, setFilter] = useState<QueueFilter>('all');
  const reduce = useReducedMotion();
  const counts = queueCounts(items, now);
  const sorted = sortQueue(items);
  const shown = filterQueue(sorted, filter, now);
  const n = (f: QueueFilter) => filterQueue(items, f, now).filter((i) => i.status !== 'submitted').length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="drawer"
      title="Review queue"
      description={
        <>
          <span className="font-medium text-ink">{counts.toReview} to review</span>
          {counts.overdue ? <span className="font-medium text-danger"> · {counts.overdue} overdue</span> : null}
        </>
      }
    >
      <div className="-mt-1 mb-3">
        <TabList<QueueFilter>
          label="Filter the queue"
          idPrefix="queue"
          variant="pill"
          value={filter}
          onChange={setFilter}
          tabs={[
            { id: 'all', label: 'All' },
            { id: 'red_flags', label: 'Red flags', badge: n('red_flags') ? <Chip size="sm" tone="danger">{n('red_flags')}</Chip> : undefined },
            { id: 'live', label: 'Live now', badge: n('live') ? <Chip size="sm" tone="danger">{n('live')}</Chip> : undefined },
            { id: 'overdue', label: 'Overdue', badge: n('overdue') ? <Chip size="sm" tone="warning">{n('overdue')}</Chip> : undefined },
          ]}
        />
      </div>
      <div role="tabpanel" id={`queue-panel-${filter}`} aria-labelledby={`queue-tab-${filter}`}>
        {shown.length ? (
          <ul className="grid gap-2">
            {shown.map((item, i) => {
              const current = item.id === currentId;
              return (
                <motion.li
                  key={item.id}
                  initial={reduce ? false : { opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: reduce ? 0 : i * 0.025, duration: 0.2 }}
                >
                  <button
                    type="button"
                    onClick={() => onPick(item.id)}
                    aria-current={current ? 'true' : undefined}
                    className={cn(
                      'w-full rounded-xl border px-3.5 py-3 text-left transition hover:-translate-y-px hover:shadow-card',
                      current ? 'border-accent bg-accent-soft/50' : 'border-line bg-card',
                      item.reviewTypes.includes('red_flag') && item.status !== 'submitted' && 'border-l-4 border-l-danger',
                      item.status === 'submitted' && 'opacity-70',
                    )}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink">
                          {item.teacher} → {item.student}
                        </span>
                        <span className="block text-xs text-muted">
                          {clockRange(item.startAt, item.durationMin, timezone)}
                          {item.classState === 'live' ? <span className="font-medium text-danger"> · live now</span> : null}
                          {current ? <span className="font-medium text-accent"> · open</span> : null}
                        </span>
                      </span>
                      <Chip size="sm" tone={statusTone[item.status]}>
                        {queueStatusLabels[item.status]}
                      </Chip>
                    </span>
                    <span className="mt-2 flex flex-wrap items-center gap-1.5">
                      {item.reviewTypes.map((t) => (
                        <Chip key={t} size="sm" tone={t === 'red_flag' ? 'danger' : 'neutral'}>
                          <span aria-hidden>{reviewTypeLabels[t].emoji}</span> {reviewTypeLabels[t].label}
                        </Chip>
                      ))}
                      <QueueDeadline item={item} now={now} />
                    </span>
                  </button>
                </motion.li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-muted">Nothing here right now.</p>
        )}
      </div>
    </Modal>
  );
}

const guidelines: { icon: IconName; text: string }[] = [
  {
    icon: 'clock',
    text: `Review every class within ${monitorConfig.timeliness.reviewWithinHours} hours; red flags within ${monitorConfig.timeliness.redFlagDecideWithinHours} hour.`,
  },
  {
    icon: 'eye',
    text: `Watch at least ${monitorConfig.minObservation.liveMinutes} minutes live or ${Math.round(monitorConfig.minObservation.recordingShare * 100)}% of the recording.`,
  },
  { icon: 'flag', text: 'Always play every flagged moment before deciding.' },
  { icon: 'radio', text: `Join live within ${monitorConfig.live.bands[0]!.maxMinutes} minutes when you get a live alert.` },
  { icon: 'book', text: 'Judge Tajweed and teaching — the system already records times and attendance.' },
  { icon: 'chat', text: 'Give specific, kind feedback whenever you mark something down.' },
  { icon: 'shield', text: 'Never share red-flag details with the teacher; escalate to admin.' },
  { icon: 'checkCircle', text: 'Rate honestly — admin re-checks 10% of reviews.' },
];

export function GuidelinesDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} variant="drawer" title="Guidelines" description="A quick checklist for every review.">
      <ol className="grid gap-2">
        {guidelines.map((item, i) => (
          <li key={i} className="flex items-start gap-3 rounded-xl bg-soft/70 px-3.5 py-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card text-accent shadow-sm">
              <Icon name={item.icon} size={16} />
            </span>
            <span className="pt-1 text-sm leading-relaxed text-ink">{item.text}</span>
          </li>
        ))}
      </ol>
    </Modal>
  );
}
