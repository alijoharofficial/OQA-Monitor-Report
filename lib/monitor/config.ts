import { scoringConfig } from '@/lib/report/config';

/**
 * Salary deduction tiers by monthly average review score. Checked from the
 * lowest limit up; the first tier the average is below applies. Only one
 * deduction is made. Shared shape with the teacher page's monthly tiers.
 */
export const salaryDeductionTiers = [
  { below: 2.5, deductionPkr: 2000 },
  { below: 3, deductionPkr: 1500 },
  { below: 3.5, deductionPkr: 1000 },
  { below: 4, deductionPkr: 500 },
] as const;

/** Every number the monitor review uses. */
export const monitorConfig = {
  componentMax: 5,
  componentMin: 1,

  weights: { timeliness: 0.25, observation: 0.25, completeness: 0.15, accuracy: 0.25, live: 0.1 },

  timeliness: {
    /** Hours after class end (inclusive upper bound) → score. Later than the last = `lateScore`. */
    bands: [
      { maxHours: 4, score: 5 },
      { maxHours: 12, score: 3 },
      { maxHours: 24, score: 2 },
    ],
    lateScore: 1,
    redFlagDecideWithinHours: 1,
    redFlagLatePenalty: 2,
    reviewWithinHours: 4,
  },

  /** Minimum observation before a review can be submitted. */
  minObservation: { liveMinutes: 10, recordingShare: 0.7 },
  /** A flagged moment counts as watched once [at − seekLead, at + 1 min] has been played. */
  flagWindowMin: 1,
  /** Seeking to a marker starts this many minutes before it (10 s). */
  seekLeadMin: 10 / 60,
  observationPenaltyPerFlag: 1,

  completenessPenaltyPerField: 1,

  accuracy: { overturnedPenalty: 2, missedRedFlagScore: 1 },

  live: {
    bands: [
      { maxMinutes: 3, score: 5 },
      { maxMinutes: 6, score: 3 },
    ],
    lateScore: 1,
    noAlertScore: 5,
  },

  warnings: {
    veryQuickMinutes: 2,
    sameRatingsShare: 0.8,
    approvingEverythingWindow: 20,
  },

  /** A class not reviewed within this many hours scores 1 (server-side). */
  missedReviewHours: 24,
  missedReviewScore: 1,

  /** Each confirmed negative sign: −1 Conduct on the teacher's class score. */
  negativeSignConductPenalty: 1,

  textMax: 300,
  otherTextMax: 120,

  ring: { green: 4, amber: 3.5 },

  salaryDeductionTiers,
  /** Same leave rules as teachers. */
  leave: scoringConfig.monthly.leave,
} as const;

export type MonitorConfig = typeof monitorConfig;
