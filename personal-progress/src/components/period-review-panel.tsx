"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { CalendarDays, ChevronDown, ClipboardList, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { richTextToPlainText } from "@/components/rich-text-editor";
import { todayKey } from "@/lib/journals";
import { listPeriodReviews, periodLabels, periodRange, type PeriodKind } from "@/lib/period-reviews";
import { STORAGE_EVENTS } from "@/lib/storage-contract";

function subscribe(callback: () => void) {
  window.addEventListener(STORAGE_EVENTS.periodReviewsChanged, callback);
  return () => window.removeEventListener(STORAGE_EVENTS.periodReviewsChanged, callback);
}

function PeriodPanel({ kind }: { kind: PeriodKind }) {
  const raw = useSyncExternalStore(subscribe, () => JSON.stringify(listPeriodReviews(kind)), () => "[]");
  const entries = JSON.parse(raw) as ReturnType<typeof listPeriodReviews>;
  const [date, setDate] = useState(todayKey);
  const range = periodRange(kind, date);
  const label = periodLabels[kind];
  return <Card className="border-primary/20 shadow-sm">
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-lg"><ClipboardList className="size-5 text-primary" />{label}</CardTitle>
      <CardDescription>按{kind === "weekly" ? "周" : "月"}书写、保存和回看自己的复盘。</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 rounded-lg border border-input px-3 py-2 text-sm">
          <CalendarDays className="size-4 text-primary" />
          <input aria-label={`${label}日期`} type="date" value={date} onChange={(event) => { if (event.target.value) setDate(event.target.value); }} className="bg-transparent outline-none" />
        </label>
        {range && <Button render={<Link href={`/journals/period/${kind}/${range.start}`} />}><Plus data-icon="inline-start" />打开{label}</Button>}
      </div>
      {range && <p className="text-xs text-muted-foreground">所选周期 {range.start} 至 {range.end}</p>}
      <details className="rounded-lg border border-border px-3 py-2">
        <summary className="flex cursor-pointer items-center justify-between text-sm font-medium text-primary">历史{label}（{entries.length}）<ChevronDown className="size-4" /></summary>
        {entries.length ? <div className="mt-2 divide-y divide-border/60">{entries.map((entry) => {
          const entryRange = periodRange(kind, entry.start);
          return <Link key={entry.start} href={`/journals/period/${kind}/${entry.start}`} className="block py-3 hover:text-primary">
            <span className="text-sm font-medium">{entry.start} 至 {entryRange?.end}</span>
            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{richTextToPlainText(entry.content) || "图片记录"}</p>
          </Link>;
        })}</div> : <p className="mt-2 text-sm text-muted-foreground">还没有保存的{label}。</p>}
      </details>
    </CardContent>
  </Card>;
}

export function PeriodReviewPanel() {
  return <section aria-label="周期总结" className="mt-6 grid gap-4 md:grid-cols-2"><PeriodPanel kind="weekly" /><PeriodPanel kind="monthly" /></section>;
}
