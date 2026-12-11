import type { Metadata } from 'next';
import { MonitorReviewPage } from '@/components/monitor/MonitorReviewPage';
import { getMonitorPage } from '@/lib/data/getMonitorReview';

export const metadata: Metadata = { title: 'Class review · Monitor portal' };
export const dynamic = 'force-dynamic';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ scenario?: string | string[] }>;
}) {
  const { sessionId } = await params;
  const { scenario } = await searchParams;
  const data = await getMonitorPage(decodeURIComponent(sessionId), { scenario: Array.isArray(scenario) ? scenario[0] : scenario });
  return <MonitorReviewPage data={data} />;
}
