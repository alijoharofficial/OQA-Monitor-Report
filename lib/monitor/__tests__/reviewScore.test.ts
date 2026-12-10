import { describe, expect, it } from 'vitest';
import {
  calculateMonitorReviewScore,
  monitorConfig,
  monitorSalaryDeduction,
  reviewQualityWarnings,
  type ReviewScoreInput,
} from '@/lib/monitor';

const END = Date.UTC(2026, 11, 10, 10, 30);
const MIN = 60_000;
const HOUR = 60 * MIN;
const session = { classEndAt: END };

const base = (over: Partial<ReviewScoreInput> = {}): ReviewScoreInput => ({
  submittedAt: END + HOUR,
  observation: { minimumMet: true, flagsTotal: 0, flagsWatched: 0 },
  redFlagDecidedAt: [],
  missingConditional: 0,
  audit: null,
  liveAlert: null,
  ...over,
});

const score = (over: Partial<ReviewScoreInput> = {}) => calculateMonitorReviewScore(base(over), session);
const comp = (r: ReturnType<typeof score>, id: string) => r.components.find((c) => c.id === id)!;

describe('calculateMonitorReviewScore', () => {
  it('a clean, timely review scores 5 with accuracy pending audit', () => {
    const r = score();
    expect(r.total).toBe(5);
    expect(r.pendingAudit).toBe(true);
    expect(comp(r, 'accuracy').note).toBe('Pending audit');
  });

  it('weights add up to 1', () => {
    expect(Object.values(monitorConfig.weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });

  describe('timeliness boundaries', () => {
    const t = (ms: number) => comp(score({ submittedAt: END + ms }), 'timeliness').score;
    it('within 4 hrs (inclusive) = 5', () => {
      expect(t(0)).toBe(5);
      expect(t(4 * HOUR)).toBe(5);
    });
    it('4 to 12 hrs = 3', () => {
      expect(t(4 * HOUR + MIN)).toBe(3);
      expect(t(12 * HOUR)).toBe(3);
    });
    it('12 to 24 hrs = 2', () => {
      expect(t(12 * HOUR + MIN)).toBe(2);
      expect(t(24 * HOUR)).toBe(2);
    });
    it('over 24 hrs = 1', () => {
      expect(t(24 * HOUR + MIN)).toBe(1);
    });
    it('red flag decided after 1 hr: −2', () => {
      expect(comp(score({ redFlagDecidedAt: [END + HOUR] }), 'timeliness').score).toBe(5);
      expect(comp(score({ redFlagDecidedAt: [END + HOUR + MIN] }), 'timeliness').score).toBe(3);
    });
    it('never below 1', () => {
      expect(comp(score({ submittedAt: END + 13 * HOUR, redFlagDecidedAt: [END + 2 * HOUR] }), 'timeliness').score).toBe(1);
    });
  });

  describe('observation', () => {
    it('−1 per flagged moment not watched', () => {
      expect(comp(score({ observation: { minimumMet: true, flagsTotal: 3, flagsWatched: 1 } }), 'observation').score).toBe(3);
    });
    it('minimum not met = 1', () => {
      expect(comp(score({ observation: { minimumMet: false, flagsTotal: 0, flagsWatched: 0 } }), 'observation').score).toBe(1);
    });
  });

  it('completeness: −1 per missing conditional field, min 1', () => {
    expect(comp(score({ missingConditional: 2 }), 'completeness').score).toBe(3);
    expect(comp(score({ missingConditional: 9 }), 'completeness').score).toBe(1);
  });

  describe('accuracy', () => {
    it('−2 per overturned decision', () => {
      const r = score({ audit: { overturned: 1, missedRedFlag: false } });
      expect(comp(r, 'accuracy').score).toBe(3);
      expect(r.pendingAudit).toBe(false);
    });
    it('missed red flag = 1', () => {
      expect(comp(score({ audit: { overturned: 0, missedRedFlag: true } }), 'accuracy').score).toBe(1);
    });
  });

  describe('live response boundaries', () => {
    const raisedAt = END - 20 * MIN;
    const l = (joinedAfterMin: number | null) =>
      comp(score({ liveAlert: { raisedAt, joinedAt: joinedAfterMin === null ? null : raisedAt + joinedAfterMin * MIN } }), 'live').score;
    it('no alert = 5', () => expect(comp(score(), 'live').score).toBe(5));
    it('within 3 min (inclusive) = 5', () => {
      expect(l(0.5)).toBe(5);
      expect(l(3)).toBe(5);
    });
    it('3 to 6 min = 3', () => {
      expect(l(3.1)).toBe(3);
      expect(l(6)).toBe(3);
    });
    it('over 6 min or never = 1', () => {
      expect(l(6.1)).toBe(1);
      expect(l(null)).toBe(1);
    });
  });

  it('total is the weighted sum, rounded to 2 decimals', () => {
    const r = score({ submittedAt: END + 5 * HOUR, missingConditional: 1, liveAlert: { raisedAt: END - HOUR, joinedAt: END - HOUR + 4 * MIN } });
    // 3×.25 + 5×.25 + 4×.15 + 5×.25 + 3×.1 = 4.15
    expect(r.total).toBe(4.15);
  });
});

describe('quality warnings', () => {
  const recent = (n: number, same: number, approvedAll = true) =>
    Array.from({ length: n }, (_, i) => ({ allRatingsSame: i < same, teacherChangesTotal: 1, teacherChangesApproved: approvedAll ? 1 : 0 }));
  const now = END + HOUR;

  it('very quick review: under 2 min after watching', () => {
    const w = (lastPlayedAgo: number) =>
      reviewQualityWarnings({ submittedAt: now, lastPlayedAt: now - lastPlayedAgo * MIN, ratings: [], teacherChangesTotal: 0, teacherChangesApproved: 0 }, []);
    expect(w(1)).toContain('very_quick');
    expect(w(3)).not.toContain('very_quick');
  });

  it('same ratings: identical here and in more than 80% of recent reviews', () => {
    const w = (ratings: number[], same: number) =>
      reviewQualityWarnings({ submittedAt: now, lastPlayedAt: null, ratings, teacherChangesTotal: 0, teacherChangesApproved: 0 }, recent(10, same, false));
    expect(w([4, 4, 4, 4, 4], 9)).toContain('same_ratings');
    expect(w([4, 4, 4, 4, 4], 8)).not.toContain('same_ratings');
    expect(w([4, 4, 5, 4, 4], 10)).not.toContain('same_ratings');
  });

  it('approving everything: 100% of teacher changes in the last 20 reviews', () => {
    const w = (approved: number, past: number) =>
      reviewQualityWarnings({ submittedAt: now, lastPlayedAt: null, ratings: [], teacherChangesTotal: 2, teacherChangesApproved: approved }, recent(past, 0));
    expect(w(2, 19)).toContain('approving_everything');
    expect(w(1, 19)).not.toContain('approving_everything');
    expect(w(2, 10)).not.toContain('approving_everything');
  });
});

describe('salary deduction tiers', () => {
  it('one deduction for the score range', () => {
    expect(monitorSalaryDeduction(4)).toBe(0);
    expect(monitorSalaryDeduction(3.99)).toBe(500);
    expect(monitorSalaryDeduction(3.5)).toBe(500);
    expect(monitorSalaryDeduction(3.49)).toBe(1000);
    expect(monitorSalaryDeduction(2.99)).toBe(1500);
    expect(monitorSalaryDeduction(2.49)).toBe(2000);
    expect(monitorSalaryDeduction(1)).toBe(2000);
  });
});
