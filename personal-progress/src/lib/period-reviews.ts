import { browserRecordKeys, browserRecords } from "@/lib/browser-records";
import { STORAGE_EVENTS, STORAGE_KEYS } from "@/lib/storage-contract";

export type PeriodKind = "weekly" | "monthly";
export type PeriodReview = {
  kind: PeriodKind;
  start: string;
  content: string;
  images: string[];
  createdAt: string;
  updatedAt: string;
};

export const periodLabels: Record<PeriodKind, string> = { weekly: "周总结", monthly: "月总结" };

function dateKey(date: Date) { return date.toISOString().slice(0, 10); }

export function periodRange(kind: PeriodKind, date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const day = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(day.getTime()) || dateKey(day) !== date) return null;
  const start = new Date(day);
  const end = new Date(day);
  if (kind === "weekly") {
    start.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
    end.setTime(start.getTime());
    end.setUTCDate(start.getUTCDate() + 6);
  } else {
    start.setUTCDate(1);
    end.setUTCMonth(day.getUTCMonth() + 1, 0);
  }
  return { start: dateKey(start), end: dateKey(end) };
}

function key(kind: PeriodKind, start: string) { return `${STORAGE_KEYS.periodReviewPrefix}${kind}:${start}`; }

export function findPeriodReview(kind: PeriodKind, start: string): PeriodReview | null {
  if (typeof window === "undefined") return null;
  try {
    const value = JSON.parse(browserRecords.getItem(key(kind, start)) ?? "null") as PeriodReview | null;
    return value?.kind === kind && value.start === start ? value : null;
  } catch { return null; }
}

export function listPeriodReviews(kind: PeriodKind): PeriodReview[] {
  if (typeof window === "undefined") return [];
  const prefix = `${STORAGE_KEYS.periodReviewPrefix}${kind}:`;
  return browserRecordKeys().filter((item) => item.startsWith(prefix))
    .map((item) => findPeriodReview(kind, item.slice(prefix.length)))
    .filter((item): item is PeriodReview => item !== null)
    .sort((a, b) => b.start.localeCompare(a.start));
}

export function savePeriodReview(kind: PeriodKind, date: string, content: string, images: string[]) {
  const range = periodRange(kind, date);
  if (!range) throw new Error("日期无效");
  const existing = findPeriodReview(kind, range.start);
  const now = new Date().toISOString();
  const review: PeriodReview = { kind, start: range.start, content, images, createdAt: existing?.createdAt ?? now, updatedAt: now };
  browserRecords.setItem(key(kind, range.start), JSON.stringify(review));
  window.dispatchEvent(new Event(STORAGE_EVENTS.periodReviewsChanged));
  return review;
}

export function deletePeriodReview(kind: PeriodKind, start: string) {
  browserRecords.removeItem(key(kind, start));
  window.dispatchEvent(new Event(STORAGE_EVENTS.periodReviewsChanged));
}
