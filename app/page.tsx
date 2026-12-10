import { redirect } from 'next/navigation';
import { defaultReviewId } from '@/lib/data/getMonitorReview';

/** The portal home is out of scope here; open the top of the review queue. */
export default function Home() {
  redirect(`/monitor/review/${defaultReviewId}`);
}
