'use client';

import { MotionConfig, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Celebration } from '@/components/report/Celebration';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ToastProvider, useToast } from '@/components/ui/Toast';
import { getMonitorReview, type MonitorPagePayload } from '@/lib/data/getMonitorReview';
import { monitorScenarioIds, monitorScenarioLabels, type MonitorScenarioId } from '@/lib/data/monitorMocks';
import {
  clearDraft,
  draftHasInput,
  loadDraft,
  nextInQueue,
  ratingIds,
  shouldWarnOnSwitch,
  type ChecklistItem,
  type QueueItem,
  type SubmittedReview,
} from '@/lib/monitor';
import { scoringConfig, type ComponentId } from '@/lib/report';
import { GuidelinesDrawer, QueueDrawer } from './Drawers';
import { EvidenceTabs } from './EvidenceTabs';
import { InfoTip } from './InfoTip';
import { MonitorScoreModal } from './MonitorScoreModal';
import { ClassReceiptModal, NextClassModal, SubmitReviewModal, SwitchWarningModal } from './Modals';
import { PlayerCard, usePlayer } from './PlayerCard';
import { ReviewForm } from './ReviewForm';
import { ReviewHeader, SubmitReviewButton } from './ReviewHeader';
import { ReviewProvider, useReview, type ReviewState } from './ReviewContext';
import { ReviewScoreCard } from './ReviewScoreCard';
import { OPEN_SHORTCUTS_EVENT } from './ShortcutsPopover';

const devEnabled = process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_SHOW_SCENARIOS === '1';

/** Page clock anchored to the server's "now"; `rate` > 1 fast-forwards it (dev only). */
function useSimClock(serverNow: number, rate: number): number {
  const anchor = useRef({ real: 0, sim: serverNow, rate });
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const a = anchor.current;
    const real = Date.now();
    const sim = a.real ? a.sim + (real - a.real) * a.rate : serverNow;
    anchor.current = { real, sim, rate };
    const tick = () => setNow(anchor.current.sim + (Date.now() - anchor.current.real) * anchor.current.rate);
    tick();
    const id = window.setInterval(tick, rate > 1 ? 250 : 1000);
    return () => window.clearInterval(id);
  }, [rate, serverNow]);
  return now;
}

type ModalState =
  | { type: 'queue' }
  | { type: 'guidelines' }
  | { type: 'score' }
  | { type: 'submit' }
  | { type: 'receipt'; focus?: ComponentId }
  | { type: 'next' }
  | null;

const stagger = { show: { transition: { staggerChildren: 0.06 } } };
const rise = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] as const } } };

const checklistTarget: Record<ChecklistItem['id'], string> = {
  decisions: 'section-a',
  section_b: 'section-b',
  text: 'section-c',
};

function ReviewScreen({
  queue,
  queueCount,
  onPick,
  onNext,
  onSubmitted,
  devPanel,
}: {
  queue: QueueItem[];
  queueCount: number;
  onPick: (id: string) => void;
  onNext: () => void;
  onSubmitted: (r: SubmittedReview) => void;
  devPanel: React.ReactNode;
}) {
  const ctx = useReview();
  const { state, dispatch, req, readOnly, now, profile } = ctx;
  const toast = useToast();
  const { jump, togglePlay } = usePlayer();
  const [modal, setModal] = useState<ModalState>(null);
  const close = () => setModal(null);
  const next = nextInQueue(queue, state.ms.id);

  const trySubmit = useCallback(() => {
    if (readOnly) return;
    const missing = req.checklist.find((c) => !c.met);
    if (missing) {
      toast(missing.label, 'warning');
      const el = document.getElementById(checklistTarget[missing.id]);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el?.classList.remove('needs-attention');
      void el?.offsetWidth;
      el?.classList.add('needs-attention');
      if (missing.id === 'text') {
        const field = document.getElementById(req.adminNoteRequired && !state.draft.adminNote.trim() ? 'field-admin-note' : 'field-feedback');
        window.setTimeout(() => field?.focus(), 350);
      }
      return;
    }
    setModal({ type: 'submit' });
  }, [readOnly, req, toast, state.draft.adminNote]);

  // Keyboard shortcuts.
  const handlers = useRef({ jump, togglePlay, trySubmit, onNext });
  handlers.current = { jump, togglePlay, trySubmit, onNext };
  const live = useRef(ctx);
  live.current = ctx;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const h = handlers.current;
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        h.trySubmit();
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
      const c = live.current;
      const k = e.key;
      if (k === 'j' || k === 'J') h.jump(1);
      else if (k === 'k' || k === 'K') h.jump(-1);
      else if (k === ' ') {
        if (t.closest('button, [role="radio"], [role="tab"], a')) return;
        e.preventDefault();
        h.togglePlay();
      } else if (k === 'n' || k === 'N') h.onNext();
      else if (k === '?') window.dispatchEvent(new Event(OPEN_SHORTCUTS_EVENT));
      else if (/^[1-5]$/.test(k) && c.req.classHeld && !c.readOnly) {
        const id = c.state.focusedRating ?? ratingIds.find((r) => !c.state.draft.ratings[r]) ?? ratingIds[0]!;
        const value = Number(k);
        c.dispatch({ type: 'draft', patch: (d) => ({ ...d, ratings: { ...d.ratings, [id]: value } }) });
        // Move on to the next unrated line, for speed.
        const after = ratingIds.slice(ratingIds.indexOf(id) + 1).find((r) => !c.state.draft.ratings[r]);
        c.dispatch({ type: 'focusRating', id: after ?? id });
      } else return;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const confirm = () => {
    dispatch({ type: 'submit', now });
    onSubmitted({ draft: state.draft, observation: state.obs, submittedAt: now });
    clearDraft(window.localStorage, state.ms.id);
    close();
    toast('Review sent');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => setModal({ type: 'next' }), 1100);
  };

  return (
    <>
      <ReviewHeader
        queueCount={queueCount}
        actions={{
          onQueue: () => setModal({ type: 'queue' }),
          onGuidelines: () => setModal({ type: 'guidelines' }),
          onScoreHelp: () => setModal({ type: 'score' }),
          onSubmit: trySubmit,
        }}
      />

      <motion.main
        key={state.ms.id}
        className="mx-auto grid max-w-7xl grid-cols-1 gap-5 px-4 pb-24 pt-5 sm:px-6 sm:pb-16 sm:pt-6"
        variants={stagger}
        initial="hidden"
        animate="show"
      >
        {readOnly ? (
          <motion.div variants={rise} role="status" className="flex items-start gap-3 rounded-card border border-success/20 bg-success-soft px-4 py-3.5 text-sm text-success">
            <Icon name="checkCircle" size={20} className="mt-px shrink-0" />
            <span>
              <span className="font-semibold">Review sent.</span> This review is read-only now.
            </span>
          </motion.div>
        ) : null}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="grid min-w-0 grid-cols-1 gap-5">
            <motion.div variants={rise} id="player" className="scroll-mt-40 rounded-card">
              <PlayerCard devSpeeds={devEnabled} />
            </motion.div>
            <motion.div variants={rise}>
              <EvidenceTabs onComponent={(focus) => setModal({ type: 'receipt', focus })} />
            </motion.div>
          </div>

          <motion.aside
            variants={rise}
            aria-label="Review form"
            className="grid gap-4 lg:sticky lg:top-36 lg:max-h-[calc(100dvh-10rem)] lg:overflow-y-auto lg:overscroll-contain lg:pb-2 lg:pr-1"
          >
            <ReviewScoreCard onOpen={() => setModal({ type: 'score' })} />
            <ReviewForm />
            <div className="flex flex-wrap items-center gap-2">
              <SubmitReviewButton onSubmit={trySubmit} className="flex-1" full />
              {!readOnly ? <InfoTip id="submit" label="Submit review" side="top" align="end" /> : null}
              <Button variant="secondary" onClick={onNext} disabled={!next} className={readOnly ? 'w-full justify-center' : ''}>
                Next class <Icon name="arrowRight" size={16} />
              </Button>
            </div>
          </motion.aside>
        </div>
      </motion.main>

      <QueueDrawer
        open={modal?.type === 'queue'}
        onClose={close}
        items={queue}
        currentId={state.ms.id}
        now={now}
        timezone={profile.timezone}
        onPick={(id) => {
          close();
          if (id !== state.ms.id) onPick(id);
        }}
      />
      <GuidelinesDrawer open={modal?.type === 'guidelines'} onClose={close} />
      <MonitorScoreModal open={modal?.type === 'score'} onClose={close} />
      <ClassReceiptModal open={modal?.type === 'receipt'} onClose={close} focus={modal?.type === 'receipt' ? modal.focus : undefined} />
      <SubmitReviewModal open={modal?.type === 'submit'} onClose={close} onConfirm={confirm} />
      <NextClassModal
        open={modal?.type === 'next'}
        next={next}
        onClose={close}
        onGo={() => {
          close();
          onNext();
        }}
        timezone={profile.timezone}
      />
      <Celebration play={readOnly && !state.ms.submitted} />
      {devPanel}
    </>
  );
}

function DevPanel({
  scenario,
  onScenario,
  fast,
  onFast,
  quality,
  onQuality,
}: {
  scenario: MonitorScenarioId | null;
  onScenario: (s: MonitorScenarioId | null) => void;
  fast: boolean;
  onFast: (v: boolean) => void;
  quality: boolean;
  onQuality: (v: boolean) => void;
}) {
  if (!devEnabled) return null;
  return (
    <div className="fixed bottom-3 left-3 z-40">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-ink/30 bg-card/95 px-3 py-1.5 text-xs text-muted shadow-card backdrop-blur">
        <span className="font-semibold uppercase tracking-wide">Dev</span>
        <select
          aria-label="Mock scenario"
          value={scenario ?? ''}
          onChange={(e) => onScenario((e.target.value || null) as MonitorScenarioId | null)}
          className="h-8 rounded-full bg-soft px-2 text-xs text-ink focus:outline-none"
        >
          <option value="">Queue class (no override)</option>
          {monitorScenarioIds.map((id) => (
            <option key={id} value={id}>
              {monitorScenarioLabels[id]}
            </option>
          ))}
        </select>
        <label className="inline-flex items-center gap-1">
          <input type="checkbox" checked={fast} onChange={(e) => onFast(e.target.checked)} className="accent-[var(--accent)]" /> Clock ×20
        </label>
        <label className="inline-flex items-center gap-1">
          <input type="checkbox" checked={quality} onChange={(e) => onQuality(e.target.checked)} className="accent-[var(--accent)]" /> Quality in class score
        </label>
      </div>
    </div>
  );
}

export function MonitorReviewPage({ data }: { data: MonitorPagePayload }) {
  const [payload, setPayload] = useState({ review: data.review, scenario: data.scenario });
  const [fast, setFast] = useState(false);
  const [quality, setQuality] = useState(scoringConfig.includeMonitorQualityInClassScore);
  const now = useSimClock(data.serverNow, fast ? 20 : 1);
  const [submitted, setSubmitted] = useState<Record<string, SubmittedReview>>({});
  const [pendingSwitch, setPendingSwitch] = useState<QueueItem | null>(null);
  const [draftsTick, setDraftsTick] = useState(0);
  const latest = useRef<ReviewState | null>(null);
  const classConfig = useMemo(() => ({ ...scoringConfig, includeMonitorQualityInClassScore: quality }), [quality]);
  const currentId = payload.review.id;

  // Queue rows with live status: submitted (this session or before), in progress (a saved draft), or not started.
  const queue: QueueItem[] = useMemo(() => {
    void draftsTick;
    const canRead = typeof window !== 'undefined';
    return data.queue.map((q) => {
      if (submitted[q.id] || q.status === 'submitted') return { ...q, status: 'submitted' };
      const cur = latest.current;
      if (q.id === currentId && cur?.ms.id === q.id && shouldWarnOnSwitch(cur.draft, cur.obs, false))
        return { ...q, status: 'in_progress' };
      const saved = canRead ? loadDraft(window.localStorage, q.id) : null;
      const started = saved && (draftHasInput(saved.draft) || saved.observation.watched.length > 0);
      return { ...q, status: started ? 'in_progress' : 'not_started' };
    });
  }, [data.queue, submitted, currentId, draftsTick]);

  // Refresh queue statuses now and then (drafts are saved as the monitor works).
  useEffect(() => {
    const id = window.setInterval(() => setDraftsTick((t) => t + 1), 4000);
    return () => window.clearInterval(id);
  }, []);

  const load = useCallback(
    async (id: string, scenario: MonitorScenarioId | null = null) => {
      const next = await getMonitorReview(id, { scenario: scenario ?? undefined, now });
      const saved = submitted[id];
      setPayload({ review: saved && !scenario ? { ...next.review, submitted: saved } : next.review, scenario: next.scenario });
      setDraftsTick((t) => t + 1);
      const url = `/monitor/review/${encodeURIComponent(id)}${scenario ? `?scenario=${scenario}` : ''}`;
      window.history.replaceState(null, '', url);
      window.scrollTo({ top: 0 });
    },
    [now, submitted],
  );

  const pick = (id: string) => {
    const s = latest.current;
    const isSubmitted = !!s?.submittedAt || !!s?.ms.submitted;
    if (s && shouldWarnOnSwitch(s.draft, s.obs, isSubmitted)) {
      setPendingSwitch(queue.find((q) => q.id === id) ?? null);
      return;
    }
    void load(id);
  };

  const goNext = () => {
    const n = nextInQueue(queue, currentId);
    if (n) pick(n.id);
  };

  const toReview = queue.filter((q) => q.status !== 'submitted').length;

  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <ReviewProvider
          key={`${currentId}-${payload.scenario ?? ''}`}
          ms={payload.review}
          now={now}
          profile={data.profile}
          classConfig={classConfig}
          playbackRate={1}
          onStateChange={(s) => {
            latest.current = s;
          }}
        >
          <ReviewScreen
            queue={queue}
            queueCount={toReview}
            onPick={pick}
            onNext={goNext}
            onSubmitted={(r) => setSubmitted((m) => ({ ...m, [currentId]: r }))}
            devPanel={
              <DevPanel
                scenario={payload.scenario}
                onScenario={(sc) => void load(currentId, sc)}
                fast={fast}
                onFast={setFast}
                quality={quality}
                onQuality={setQuality}
              />
            }
          />
        </ReviewProvider>
        <SwitchWarningModal
          target={pendingSwitch}
          onStay={() => setPendingSwitch(null)}
          onSwitch={() => {
            const id = pendingSwitch?.id;
            setPendingSwitch(null);
            if (id) void load(id);
          }}
        />
      </ToastProvider>
    </MotionConfig>
  );
}
