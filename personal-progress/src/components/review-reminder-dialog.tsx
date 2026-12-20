"use client";

import Link from "next/link";
import { ClipboardCheck, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { browserRecords } from "@/lib/browser-records";
import { todayKey } from "@/lib/journals";
import { periodLabels, periodRange } from "@/lib/period-reviews";
import {
  reviewReminderKinds,
  reviewReminderStorageKey,
  type ReviewReminderKind,
} from "@/lib/review-reminders";

const labels: Record<ReviewReminderKind, string> = {
  weekly: "周总结",
  monthly: "月总结",
};

function readDismissed(date: string) {
  try {
    const value = JSON.parse(browserRecords.getItem(reviewReminderStorageKey(date)) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is ReviewReminderKind => item === "weekly" || item === "monthly") : [];
  } catch {
    return [];
  }
}

function getPendingReminder() {
  const currentDate = todayKey();
  const currentKinds = reviewReminderKinds(currentDate);
  const dismissed = readDismissed(currentDate);
  return {
    date: currentDate,
    kinds: currentKinds.filter((kind) => !dismissed.includes(kind)),
  };
}

function useReminderDate() {
  const [currentDate, setCurrentDate] = useState("");

  useEffect(() => {
    const refresh = () => setCurrentDate(todayKey());
    refresh();

    // Keep an open tab correct when midnight passes without a full reload.
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return currentDate;
}

export function ReviewReminderDialog() {
  const currentDate = useReminderDate();
  const [, setDismissalVersion] = useState(0);
  const reminder = currentDate
    ? getPendingReminder()
    : { date: "", kinds: [] as ReviewReminderKind[] };
  const { date, kinds } = reminder;
  const open = kinds.length > 0;

  const dismiss = (selectedKind?: ReviewReminderKind) => {
    if (!date || !kinds.length) {
      return;
    }
    const saved = new Set(readDismissed(date));
    for (const kind of selectedKind ? [selectedKind] : kinds) saved.add(kind);
    browserRecords.setItem(reviewReminderStorageKey(date), JSON.stringify([...saved]));
    setDismissalVersion((version) => version + 1);
  };

  if (!kinds.length) return null;
  const title = kinds.length === 2 ? "今天需要完成周总结和月总结" : `今天需要完成${labels[kinds[0]]}`;
  const description = kinds.length === 2
    ? "今天既是周日，也是本月最后一天。花一点时间回顾本周和本月的记录。"
    : `今天是${kinds[0] === "weekly" ? "周日" : "本月最后一天"}，适合停下来整理${labels[kinds[0]]}。`;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) dismiss(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-[#e5f3e9] text-primary">
            <ClipboardCheck size={22} />
          </div>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description} 总结时可以写下本阶段的收获、问题和下一阶段最重要的方向。</DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border border-[#dbe9dd] bg-[#f5faf5] px-4 py-3 text-sm leading-6 text-[#476354]">
          {kinds.map((kind) => <p key={kind}><Sparkles className="mr-1 inline-block text-[#bd8a3b]" size={14} />{labels[kind]}：回顾记录，提炼经验，确定下一步。</p>)}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => dismiss()}>稍后提醒</Button>
          {kinds.map((kind) => <Button key={kind} render={<Link href={`/journals/period/${kind}/${periodRange(kind, date)?.start ?? date}`} onClick={() => dismiss(kind)} />}>开始{periodLabels[kind]}</Button>)}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
