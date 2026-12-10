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
  redFlagDecidedAt: [],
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

  it('Watch time and Completeness never lower the score', () => {
    const r = score();
    expect(comp(r, 'watch_time').score).toBe(5);
    expect(comp(r, 'completeness').score).toBe(5);
    expect(comp(r, 'watch_time').deductions).toEqual([]);
    expect(comp(r, 'completeness').deductions).toEqual([]);
  });

  it('only Timeliness, Accuracy and Live response can lower it', () => {
    const r = score({
      submittedAt: END + 30 * HOUR,
      redFlagDecidedAt: [END + 2 * HOUR],
      audit: { overturned: 0, missedRedFlag: true },
      liveAlert: { raisedAt: END - HOUR, joinedAt: null },
    });
    const lowered = r.components.filter((c) => c.score < 5).map((c) => c.id).sort();
    expect(lowered).toEqual(['accuracy', 'live', 'timeliness']);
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
    const r = score({ submittedAt: END + 5 * HOUR, liveAlert: { raisedAt: END - HOUR, joinedAt: END - HOUR + 4 * MIN } });
    // 3×.25 + 5×.25 + 5×.15 + 5×.25 + 3×.1 = 4.3
    expect(r.total).toBe(4.3);
  });
});

describe('quality warnings', () => {
  const recent = (n: number, same: number, approvedAll = true) =>
    Array.from({ length: n }, (_, i) => ({ allRatingsSame: i < same, teacherChangesTotal: 1, teacherChangesApproved: approvedAll ? 1 : 0 }));
  const now = END + HOUR;

  it('very quick review: under 2 min after watching', () => {
    const w = (lastPlayedAgo: number) =>
      reviewQualityWarnings({ submittedAt: now, lastPlayedAt: now - lastPlayedAgo * MIN, teacherChangesTotal: 0, teacherChangesApproved: 0 }, []);
    expect(w(1)).toContain('very_quick');
    expect(w(3)).not.toContain('very_quick');
  });

  it('same ratings: only when more than 80% of the last 20 reviews had all five ratings the same', () => {
    const w = (n: number, same: number) =>
      reviewQualityWarnings({ submittedAt: now, lastPlayedAt: null, teacherChangesTotal: 0, teacherChangesApproved: 0 }, recent(n, same, false));
    expect(w(20, 17)).toContain('same_ratings'); // 85%
    expect(w(20, 16)).not.toContain('same_ratings'); // exactly 80%
    // Older reviews beyond the last 20 don't count.
    expect(w(30, 16)).not.toContain('same_ratings');
    // Fewer than 20 past reviews: never.
    expect(w(10, 10)).not.toContain('same_ratings');
  });

  it('same ratings: never because of the current review alone', () => {
    // The current review's ratings aren't an input at all; with a clean history there is no warning.
    expect(
      reviewQualityWarnings({ submittedAt: now, lastPlayedAt: null, teacherChangesTotal: 0, teacherChangesApproved: 0 }, recent(20, 0, false)),
    ).not.toContain('same_ratings');
  });

  it('approving everything: 100% of teacher changes in the last 20 reviews', () => {
    const w = (approved: number, past: number) =>
      reviewQualityWarnings({ submittedAt: now, lastPlayedAt: null, teacherChangesTotal: 2, teacherChangesApproved: approved }, recent(past, 0));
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
