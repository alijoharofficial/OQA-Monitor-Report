import { clamp, round2 } from '@/lib/report/derive';
import { monitorConfig, type MonitorConfig } from './config';
import type { PastReview } from './types';

const HOUR = 3_600_000;
const MIN = 60_000;

export type ReviewComponentId = 'timeliness' | 'observation' | 'completeness' | 'accuracy' | 'live';

export const reviewComponentLabels: Record<ReviewComponentId, string> = {
  timeliness: 'Timeliness',
  observation: 'Observation',
  completeness: 'Completeness',
  accuracy: 'Accuracy',
  live: 'Live response',
};

export const reviewComponentHints: Record<ReviewComponentId, string> = {
  timeliness: 'Reviewing within 4 hours, red flags within 1 hour',
  observation: 'Watching enough of the class and every flagged moment',
  completeness: 'Filling every field the review needs',
  accuracy: 'Decisions that hold up when admin re-checks them',
  live: 'Joining quickly when a live alert is raised',
};

export interface ReviewScoreInput {
  /** ms the review was (or would be) submitted. */
  submittedAt: number;
  observation: {
    minimumMet: boolean;
    flagsTotal: number;
    flagsWatched: number;
  };
  /** ms each red flag verdict was made. */
  redFlagDecidedAt: number[];
  /** Conditional fields left empty. */
  missingConditional: number;
  /** Admin audit; null while pending. */
  audit: { overturned: number; missedRedFlag: boolean } | null;
  /** Live alert raised during the class, and when the monitor joined (ms). */
  liveAlert: { raisedAt: number; joinedAt: number | null } | null;
}

export interface ReviewScoreSession {
  /** ms the class ended (scheduled start + duration). */
  classEndAt: number;
}

export interface ReviewDeduction {
  label: string;
  points: number;
}

export interface ReviewComponentResult {
  id: ReviewComponentId;
  weight: number;
  start: number;
  score: number;
  weighted: number;
  /** Explains a score that isn't a plain deduction (bands). */
  note?: string;
  deductions: ReviewDeduction[];
  pending?: boolean;
}

export interface ReviewScoreResult {
  total: number;
  components: ReviewComponentResult[];
  pendingAudit: boolean;
}

function component(
  id: ReviewComponentId,
  start: number,
  deductions: ReviewDeduction[],
  config: MonitorConfig,
  extra: Partial<ReviewComponentResult> = {},
): ReviewComponentResult {
  const weight = config.weights[id];
  const raw = start + deductions.reduce((s, d) => s + d.points, 0);
  const score = round2(clamp(raw, config.componentMin, config.componentMax));
  return { id, weight, start, score, weighted: round2(score * weight), deductions, ...extra };
}

const hoursLabel = (h: number) => (h < 1 ? `${Math.max(0, Math.round(h * 60))} min` : `${round2(h)} hrs`);

/** Band score for hours after class end. Boundaries are inclusive (exactly 4 hrs = 5). */
export function timelinessBand(hours: number, config: MonitorConfig = monitorConfig): number {
  const band = config.timeliness.bands.find((b) => hours <= b.maxHours);
  return band ? band.score : config.timeliness.lateScore;
}

/** Live response band for minutes between the alert and joining. */
export function liveJoinBand(minutes: number | null, config: MonitorConfig = monitorConfig): number {
  if (minutes === null) return config.live.lateScore;
  const band = config.live.bands.find((b) => minutes <= b.maxMinutes);
  return band ? band.score : config.live.lateScore;
}

/**
 * The monitor's score for one review (1–5). Pure: everything it needs is in
 * the input. Each component starts at 5 (bands set the start), never below 1.
 */
export function calculateMonitorReviewScore(
  review: ReviewScoreInput,
  session: ReviewScoreSession,
  config: MonitorConfig = monitorConfig,
): ReviewScoreResult {
  const t = config.timeliness;

  // Timeliness
  const hours = (review.submittedAt - session.classEndAt) / HOUR;
  const band = timelinessBand(hours, config);
  const timeDeds: ReviewDeduction[] = [];
  if (band < config.componentMax)
    timeDeds.push({ label: `Submitted ${hoursLabel(hours)} after class`, points: band - config.componentMax });
  const redFlagLimit = session.classEndAt + t.redFlagDecideWithinHours * HOUR;
  if (review.redFlagDecidedAt.some((d) => d > redFlagLimit))
    timeDeds.push({ label: `Red flag decided after ${t.redFlagDecideWithinHours} hr`, points: -t.redFlagLatePenalty });
  const timeliness = component('timeliness', config.componentMax, timeDeds, config);

  // Observation
  const o = review.observation;
  const unwatched = Math.max(0, o.flagsTotal - o.flagsWatched);
  const obsDeds: ReviewDeduction[] = [];
  if (!o.minimumMet) obsDeds.push({ label: 'Minimum observation not met', points: -(config.componentMax - config.componentMin) });
  if (unwatched)
    obsDeds.push({
      label: `${unwatched} flagged moment${unwatched > 1 ? 's' : ''} not watched`,
      points: -config.observationPenaltyPerFlag * unwatched,
    });
  const observation = component('observation', config.componentMax, obsDeds, config);

  // Completeness
  const miss = review.missingConditional;
  const completeness = component(
    'completeness',
    config.componentMax,
    miss ? [{ label: `${miss} required field${miss > 1 ? 's' : ''} missing`, points: -config.completenessPenaltyPerField * miss }] : [],
    config,
  );

  // Accuracy
  const a = review.audit;
  let accuracy: ReviewComponentResult;
  if (!a) {
    accuracy = component('accuracy', config.componentMax, [], config, { pending: true, note: 'Pending audit' });
  } else if (a.missedRedFlag) {
    accuracy = component(
      'accuracy',
      config.componentMax,
      [{ label: 'Admin found a red flag you missed', points: config.accuracy.missedRedFlagScore - config.componentMax }],
      config,
    );
  } else {
    accuracy = component(
      'accuracy',
      config.componentMax,
      a.overturned
        ? [{ label: `${a.overturned} decision${a.overturned > 1 ? 's' : ''} overturned by admin`, points: -config.accuracy.overturnedPenalty * a.overturned }]
        : [],
      config,
    );
  }

  // Live response
  let live: ReviewComponentResult;
  const alert = review.liveAlert;
  if (!alert) {
    live = component('live', config.live.noAlertScore, [], config, { note: 'No live alert in this class' });
  } else {
    const mins = alert.joinedAt === null ? null : (alert.joinedAt - alert.raisedAt) / MIN;
    const score = liveJoinBand(mins, config);
    live = component(
      'live',
      config.componentMax,
      score < config.componentMax
        ? [
            {
              label: mins === null ? 'Did not join after the live alert' : `Joined ${round2(mins)} min after the live alert`,
              points: score - config.componentMax,
            },
          ]
        : [],
      config,
      { note: mins === null ? undefined : `Joined ${Math.max(0, Math.round(mins * 10) / 10)} min after the alert` },
    );
  }

  const components = [timeliness, observation, completeness, accuracy, live];
  const total = round2(components.reduce((s, c) => s + c.score * c.weight, 0));
  return { total, components, pendingAudit: !a };
}

/* ---------- Quality warnings (no score change on this page) ---------- */

export type QualityWarningId = 'very_quick' | 'same_ratings' | 'approving_everything';

export const qualityWarningLabels: Record<QualityWarningId, string> = {
  very_quick: 'Very quick review',
  same_ratings: 'Same ratings every time',
  approving_everything: 'Approving everything',
};

export const qualityWarningHints: Record<QualityWarningId, string> = {
  very_quick: 'Submitted less than 2 min after you stopped watching.',
  same_ratings: 'All five ratings are the same here and in most of your recent reviews.',
  approving_everything: 'You approved every teacher change in your last 20 reviews.',
};

export function reviewQualityWarnings(
  current: {
    submittedAt: number;
    lastPlayedAt: number | null;
    ratings: number[];
    teacherChangesTotal: number;
    teacherChangesApproved: number;
  },
  recent: PastReview[],
  config: MonitorConfig = monitorConfig,
): QualityWarningId[] {
  const w = config.warnings;
  const out: QualityWarningId[] = [];
  if (current.lastPlayedAt !== null && current.submittedAt - current.lastPlayedAt < w.veryQuickMinutes * MIN)
    out.push('very_quick');

  const same = current.ratings.length === 5 && current.ratings.every((r) => r === current.ratings[0]);
  if (same && recent.length) {
    const share = recent.filter((r) => r.allRatingsSame).length / recent.length;
    if (share > w.sameRatingsShare) out.push('same_ratings');
  }

  // The last N reviews, counting this one when it has teacher changes.
  const window: { total: number; approved: number }[] = [
    ...(current.teacherChangesTotal
      ? [{ total: current.teacherChangesTotal, approved: current.teacherChangesApproved }]
      : []),
    ...recent.map((r) => ({ total: r.teacherChangesTotal, approved: r.teacherChangesApproved })),
  ].slice(0, w.approvingEverythingWindow);
  const total = window.reduce((s, r) => s + r.total, 0);
  const approved = window.reduce((s, r) => s + r.approved, 0);
  if (window.length >= w.approvingEverythingWindow && total > 0 && approved === total) out.push('approving_everything');
  return out;
}

/** The single monthly salary deduction for an average review score. */
export function monitorSalaryDeduction(avg: number, config: MonitorConfig = monitorConfig): number {
  for (const t of config.salaryDeductionTiers) if (avg < t.below) return t.deductionPkr;
  return 0;
}
