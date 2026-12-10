import { scoringConfig, type ScoringConfig } from '@/lib/report/config';
import { addonTaught, attendanceEdited, noLessonStatuses, resolveAttendance, resolveBook } from '@/lib/report/edits';
import { calculateScore } from '@/lib/report/score';
import type { AttendanceStatus, ScoreResult, SignalId } from '@/lib/report/types';
import { effectiveEdits } from './classScore';
import { monitorConfig, type MonitorConfig } from './config';
import { deriveMoments, type Moment } from './flags';
import { negativeSignIds, ratingIds } from './labels';
import type { MonitorSession, Observation, RedFlag, RejectableDecision, ReviewDraft } from './types';
import { coveredMinutes, windowWatched } from './watched';

export type BookWhich = 'main' | 'addon';

export interface DecisionItems {
  redFlags: RedFlag[];
  attendance: boolean;
  lessons: BookWhich[];
  disputes: SignalId[];
}

/** What the teacher changed that a monitor has to decide on. */
export function decisionItems(ms: MonitorSession, config: ScoringConfig = scoringConfig): DecisionItems {
  const { edits, disputes } = ms.teacherReport;
  const s = ms.session;
  const lessons: BookWhich[] = [];
  if (!noLessonStatuses.has(resolveAttendance(s, edits))) {
    if (edits.main && resolveBook(s.mainBook, edits.main, config).review === 'needs_review') lessons.push('main');
    if (edits.addon && addonTaught(s.addonBook, edits) && resolveBook(s.addonBook, edits.addon, config).review === 'needs_review')
      lessons.push('addon');
  }
  return {
    redFlags: ms.redFlags,
    attendance: attendanceEdited(s, edits),
    lessons,
    disputes: Object.keys(disputes) as SignalId[],
  };
}

export function hasDecisions(items: DecisionItems): boolean {
  return items.redFlags.length > 0 || items.attendance || items.lessons.length > 0 || items.disputes.length > 0;
}

/** Statuses where no class took place (section B is replaced by an attendance check). */
export const notHeldStatuses: ReadonlySet<AttendanceStatus> = noLessonStatuses;

const rejectMissing = (d: RejectableDecision | undefined, config: MonitorConfig): number => {
  if (d?.verdict !== 'reject') return 0;
  if (!d.reason) return 1;
  if (d.reason === 'other' && (!d.otherText?.trim() || d.otherText.length > config.otherTextMax)) return 1;
  return 0;
};

export interface ObservationStatus {
  liveMinutes: number;
  /** 0 to 1, share of the recording played (any viewing counts). */
  recordingShare: number;
  watchedMinutes: number;
  minimumMet: boolean;
  flagsTotal: number;
  flagsWatched: number;
  moments: (Moment & { watched: boolean })[];
}

export function observationStatus(
  ms: MonitorSession,
  obs: Observation,
  teacherScore: ScoreResult,
  config: MonitorConfig = monitorConfig,
): ObservationStatus {
  const dur = ms.session.schedule.durationMin;
  const bounds = { from: 0, to: dur };
  const watchedMinutes = coveredMinutes(obs.watched, bounds);
  const recordingShare = Math.min(1, watchedMinutes / dur);
  const moments = deriveMoments(ms, teacherScore).map((m) => ({
    ...m,
    // From the seek point (10 s before) to 1 min after: clicking a marker and
    // watching on covers it. See docs/DECISIONS.md.
    watched: windowWatched(obs.watched, m.at, config.flagWindowMin, bounds, config.seekLeadMin),
  }));
  const required = moments.filter((m) => m.required);
  return {
    liveMinutes: obs.liveMinutes,
    recordingShare,
    watchedMinutes,
    minimumMet: obs.liveMinutes >= config.minObservation.liveMinutes || recordingShare >= config.minObservation.recordingShare,
    flagsTotal: required.length,
    flagsWatched: required.filter((m) => m.watched).length,
    moments,
  };
}

export interface ChecklistItem {
  id: 'observation' | 'flags' | 'decisions' | 'section_b' | 'text';
  label: string;
  met: boolean;
}

export interface ReviewRequirements {
  items: DecisionItems;
  showDecisions: boolean;
  /** Section B: ratings when the class was held. */
  classHeld: boolean;
  /** Section B: "Confirm attendance status" when it wasn't. */
  showAttendanceCheck: boolean;
  baseAttendance: AttendanceStatus;
  feedbackRequired: boolean;
  feedbackWhy: string[];
  adminNoteRequired: boolean;
  /** Required conditional fields left empty (Completeness). */
  missingConditional: number;
  sections: { A: boolean; B: boolean; C: boolean };
  checklist: ChecklistItem[];
  canSubmit: boolean;
}

export function reviewRequirements(
  ms: MonitorSession,
  draft: ReviewDraft,
  observation: ObservationStatus,
  config: MonitorConfig = monitorConfig,
  classConfig: ScoringConfig = scoringConfig,
): ReviewRequirements {
  const items = decisionItems(ms, classConfig);
  const showDecisions = hasDecisions(items);
  const s = ms.session;

  // Attendance after section A, before the section B check.
  const draftNoCheck: ReviewDraft = { ...draft, attendanceCheck: {} };
  const baseAttendance = calculateScore(s, effectiveEdits(s, ms.teacherReport, draftNoCheck), {}, classConfig).attendance;
  const baseHeld = !notHeldStatuses.has(baseAttendance);
  const showAttendanceCheck = !baseHeld && !items.attendance;
  const check = draft.attendanceCheck;
  const classHeld =
    showAttendanceCheck && check.verdict === 'wrong' && check.status ? !notHeldStatuses.has(check.status) : baseHeld;

  // ---- Section A
  let aMissing = 0;
  let aUndecided = 0;
  for (const f of items.redFlags) {
    const d = draft.redFlags[f.id];
    if (!d?.verdict) aUndecided++;
    else if (d.verdict === 'confirm') aMissing += Number(!d.severity) + Number(!d.action);
  }
  if (items.attendance) {
    if (!draft.attendance.verdict) aUndecided++;
    aMissing += rejectMissing(draft.attendance, config);
  }
  for (const w of items.lessons) {
    if (!draft.lessons[w]?.verdict) aUndecided++;
    aMissing += rejectMissing(draft.lessons[w], config);
  }
  for (const id of items.disputes) {
    if (!draft.disputes[id]?.verdict) aUndecided++;
    aMissing += rejectMissing(draft.disputes[id], config);
  }

  // ---- Section B
  let bMissing = 0;
  let bUndone = 0;
  if (showAttendanceCheck) {
    if (!check.verdict) bUndone++;
    else if (check.verdict === 'wrong') bMissing += Number(!check.status) + Number(!check.reason?.trim());
  }
  if (classHeld) {
    bUndone += ratingIds.filter((id) => !draft.ratings[id]).length;
    for (const tag of negativeSignIds) {
      const e = draft.negativeSigns[tag];
      if (!e) continue;
      if (e.at === null) bMissing++;
      if (tag === 'other' && !e.otherText?.trim()) bMissing++;
    }
  }

  // ---- Section C
  const why: string[] = [];
  const rejected =
    draft.attendance.verdict === 'reject' ||
    items.lessons.some((w) => draft.lessons[w]?.verdict === 'reject') ||
    items.disputes.some((id) => draft.disputes[id]?.verdict === 'reject');
  if (rejected) why.push('you rejected something');
  if (showAttendanceCheck && check.verdict === 'wrong') why.push('you marked the attendance wrong');
  if (classHeld && Object.keys(draft.negativeSigns).length) why.push('you added a negative sign');
  if (classHeld && ratingIds.some((id) => (draft.ratings[id] ?? 5) <= 2)) why.push('a rating is 1 or 2');
  const feedbackRequired = why.length > 0;
  const adminNoteRequired = items.redFlags.some((f) => draft.redFlags[f.id]?.verdict === 'confirm');
  const cMissing =
    Number(feedbackRequired && !draft.feedback.trim()) + Number(adminNoteRequired && !draft.adminNote.trim());

  const sections = { A: aUndecided + aMissing === 0, B: bUndone + bMissing === 0, C: cMissing === 0 };

  const checklist: ChecklistItem[] = [
    {
      id: 'observation',
      label: `Watch ${config.minObservation.liveMinutes} min live or ${Math.round(config.minObservation.recordingShare * 100)}% of the recording`,
      met: observation.minimumMet,
    },
  ];
  if (observation.flagsTotal)
    checklist.push({
      id: 'flags',
      label: `Play every flagged moment (${observation.flagsWatched} of ${observation.flagsTotal})`,
      met: observation.flagsWatched === observation.flagsTotal,
    });
  if (showDecisions) checklist.push({ id: 'decisions', label: 'Make every decision', met: sections.A });
  checklist.push({
    id: 'section_b',
    label: showAttendanceCheck && !classHeld ? 'Confirm the attendance status' : 'Complete the class observation',
    met: sections.B,
  });
  if (feedbackRequired || adminNoteRequired)
    checklist.push({
      id: 'text',
      label: feedbackRequired && adminNoteRequired ? 'Write the feedback and admin note' : feedbackRequired ? 'Write feedback to the teacher' : 'Write the private admin note',
      met: sections.C,
    });

  return {
    items,
    showDecisions,
    classHeld,
    showAttendanceCheck,
    baseAttendance,
    feedbackRequired,
    feedbackWhy: why,
    adminNoteRequired,
    missingConditional: aMissing + bMissing + cMissing,
    sections,
    checklist,
    canSubmit: checklist.every((c) => c.met),
  };
}

export function emptyDraft(): ReviewDraft {
  return {
    redFlags: {},
    attendance: {},
    lessons: {},
    disputes: {},
    falseDetections: [],
    ratings: {},
    negativeSigns: {},
    recommendation: 'none',
    attendanceCheck: {},
    feedback: '',
    adminNote: '',
  };
}

/** True when the monitor has typed or picked anything. */
export function draftHasInput(d: ReviewDraft): boolean {
  const filled = (o: object): boolean => Object.values(o).some((v) => v !== undefined && v !== '' && !(typeof v === 'object' && v && !filled(v)));
  return (
    filled(d.redFlags) ||
    filled(d.attendance) ||
    filled(d.lessons) ||
    filled(d.disputes) ||
    d.falseDetections.length > 0 ||
    filled(d.ratings) ||
    Object.keys(d.negativeSigns).length > 0 ||
    d.recommendation !== 'none' ||
    filled(d.attendanceCheck) ||
    d.feedback.trim() !== '' ||
    d.adminNote.trim() !== ''
  );
}
