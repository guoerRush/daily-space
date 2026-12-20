import { notFound, redirect } from "next/navigation";
import { PeriodReviewEditor } from "@/components/period-review-editor";
import { AppFrame } from "@/components/app-frame";
import { periodRange } from "@/lib/period-reviews";

export default async function PeriodPage({ params }: { params: Promise<{ kind: string; date: string }> }) {
  const { kind, date } = await params;
  if (kind !== "weekly" && kind !== "monthly") notFound();
  const range = periodRange(kind, date);
  if (!range) notFound();
  if (range.start !== date) redirect(`/journals/period/${kind}/${range.start}`);
  return <AppFrame><PeriodReviewEditor key={`${kind}:${date}`} kind={kind} start={date} end={range.end} /></AppFrame>;
}
