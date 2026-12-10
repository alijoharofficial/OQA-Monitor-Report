import type { AttendanceStatus, Disputes, Edits, Session, SignalId, Span } from '@/lib/report/types';

/**
 * Monitor-side types. The class itself reuses the teacher report's `Session`
 * (meeting facts, lesson record, signals). Red flags live only here: they are
 * never part of the teacher's payload.
 */

export type ReviewType = 'red_flag' | 'teacher_changes' | 'sample' | 'probation' | 'parent_complaint';

export type RedFlagKind = 'contact_seeking' | 'inappropriate_language' | 'payment_request';
export type RedFlagSource = 'chat' | 'speech' | 'screen';

export interface RedFlag {
  id: string;
  kind: RedFlagKind;
  /** Class minute (offset from the scheduled start). */
  at: number;
  sources: RedFlagSource[];
  /** What the system picked up, already redacted for display. */
  excerpt: string;
}

/** The teacher's submitted report, as the monitor receives it. */
export interface TeacherReport {
  edits: Edits;
  disputes: Disputes;
  /** 'pending' while the class is still live (the report comes after class). */
  status: 'submitted' | 'auto_submitted' | 'pending';
  submittedAt: string | null;
}

export interface LiveAlert {
  raisedAt: string;
  reason: string;
}

export interface HistoryEntry {
  date: string;
  status: AttendanceStatus;
  classScore: number | null;
  monitorRating: number | null;
}

/** One past review by this monitor, for the quality warnings. */
export interface PastReview {
  allRatingsSame: boolean;
  teacherChangesTotal: number;
  teacherChangesApproved: number;
}

export interface MonitorProfile {
  name: string;
  timezone: string;
  /** Most recent first. */
  recentReviews: PastReview[];
}

export interface MonitorSession {
  id: string;
  /** Class facts, shared with the teacher report. */
  session: Session;
  teacherReport: TeacherReport;
  /** 'live' while the class is in progress. */
  classState: 'live' | 'ended';
  reviewTypes: ReviewType[];
  redFlags: RedFlag[];
  liveAlert: LiveAlert | null;
  history: HistoryEntry[];
  /** Only for an already-submitted review. */
  submitted: SubmittedReview | null;
  /** Admin audit result, when it exists (never on a fresh review). */
  audit: { overturned: number; missedRedFlag: boolean } | null;
}

/* ---------- Monitor input ---------- */

export type Verdict = 'approve' | 'reject';
export type RejectReason = 'recording_shows_otherwise' | 'no_valid_reason' | 'other';
export type Severity = 'low' | 'medium' | 'high';
export type RedFlagAction = 'warning' | 'escalate' | 'call_parent' | 'suspend';

export interface RejectableDecision {
  verdict?: Verdict;
  reason?: RejectReason;
  otherText?: string;
}

export interface RedFlagDecision {
  verdict?: 'confirm' | 'reject';
  severity?: Severity;
  action?: RedFlagAction;
  /** ms timestamp of the last verdict change (for the 1-hour rule). */
  decidedAt?: number;
}

export type RatingId = 'tajweed' | 'corrects' | 'explains' | 'patience' | 'lesson_plan';
export type NegativeSign = 'too_strict' | 'impatient' | 'personal_talk' | 'distracted' | 'phone' | 'disrespectful' | 'other';
export type Recommendation = 'none' | 'level_change' | 'more_revision' | 'teacher_change' | 'talk_to_parent';

export interface NegativeSignEntry {
  /** Class minute, from the player position. */
  at: number | null;
  otherText?: string;
}

export interface ReviewDraft {
  redFlags: Record<string, RedFlagDecision>;
  attendance: RejectableDecision;
  lessons: { main?: RejectableDecision; addon?: RejectableDecision };
  /** Teacher-disputed signals: approve = accept the dispute (remove deduction). */
  disputes: Partial<Record<SignalId, RejectableDecision>>;
  /** Undisputed signals the monitor marks as "System got this wrong". */
  falseDetections: SignalId[];
  ratings: Partial<Record<RatingId, number>>;
  negativeSigns: Partial<Record<NegativeSign, NegativeSignEntry>>;
  recommendation: Recommendation;
  /** Classes that were not held: confirm the attendance status. */
  attendanceCheck: { verdict?: 'correct' | 'wrong'; status?: AttendanceStatus; reason?: string };
  feedback: string;
  adminNote: string;
}

/** Playback / observation facts tracked by the page. */
export interface Observation {
  /** Merged intervals (class minutes) already played, live or recording. */
  watched: Span[];
  /** ms when the monitor joined live, if they did. */
  liveJoinedAt: number | null;
  /** Minutes watched live. */
  liveMinutes: number;
  /** ms of the last moment something was playing. */
  lastPlayedAt: number | null;
}

export interface SubmittedReview {
  draft: ReviewDraft;
  observation: Observation;
  submittedAt: number;
}
