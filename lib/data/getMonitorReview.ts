import type { MonitorProfile, MonitorSession } from '@/lib/monitor/types';
import type { QueueItem } from '@/lib/monitor/queue';
import {
  buildMonitorSession,
  buildProfile,
  buildQueue,
  isMonitorScenarioId,
  queueSeeds,
  type MonitorScenarioId,
} from './monitorMocks';

/**
 * Data access for the monitor review page. Every function here is the seam
 * for the real API: keep the return shapes and swap the bodies for fetches
 * (e.g. GET /api/monitor/reviews/:id, GET /api/monitor/queue).
 * They are plain async functions so the page can call them on the server
 * for the first load and in the browser when switching classes in place.
 */

export interface MonitorReviewPayload {
  review: MonitorSession;
  /** Set when a ?scenario= override is active (dev only). */
  scenario: MonitorScenarioId | null;
}

export async function getMonitorReview(
  sessionId: string,
  opts: { scenario?: string; now: number },
): Promise<MonitorReviewPayload> {
  const seed = queueSeeds.find((s) => s.id === sessionId) ?? queueSeeds[0]!;
  const scenario = isMonitorScenarioId(opts.scenario) ? opts.scenario : null;
  const review = buildMonitorSession(
    // A dev override shows that scenario's own class, under the current ID.
    scenario ? { ...queueSeeds.find((s) => s.scenario === scenario)!, id: sessionId } : seed,
    opts.now,
  );
  return { review, scenario };
}

export async function getMonitorQueue(opts: { now: number }): Promise<QueueItem[]> {
  return buildQueue(opts.now);
}

export async function getMonitorProfile(): Promise<MonitorProfile> {
  return buildProfile();
}

export interface MonitorPagePayload extends MonitorReviewPayload {
  queue: QueueItem[];
  profile: MonitorProfile;
  /** The server's "now"; the client counts down from here. */
  serverNow: number;
}

export async function getMonitorPage(sessionId: string, opts: { scenario?: string } = {}): Promise<MonitorPagePayload> {
  const now = Date.now();
  const [review, queue, profile] = await Promise.all([
    getMonitorReview(sessionId, { scenario: opts.scenario, now }),
    getMonitorQueue({ now }),
    getMonitorProfile(),
  ]);
  return { ...review, queue, profile, serverNow: now };
}

export const defaultReviewId = queueSeeds[0]!.id;
