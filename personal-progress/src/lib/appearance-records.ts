import { browserRecordKeys, browserRecords, flushBrowserRecords } from "@/lib/browser-records";
import { STORAGE_EVENTS, STORAGE_KEYS } from "@/lib/storage-contract";

export type AppearanceRecord = { date: string; reflection: string; images: string[]; updatedAt: string };

export function appearanceDates() {
  return browserRecordKeys().filter((key) => key.startsWith(STORAGE_KEYS.appearancePrefix))
    .map((key) => key.slice(STORAGE_KEYS.appearancePrefix.length)).sort().reverse();
}

export function appearanceSnapshot(date: string) {
  return browserRecords.getItem(STORAGE_KEYS.appearancePrefix + date);
}

export async function saveAppearance(date: string, reflection: string | undefined, added: string[], removed: string[]) {
  const raw = appearanceSnapshot(date);
  const previous: AppearanceRecord | null = raw ? JSON.parse(raw) : null;
  const images = [...new Set([...(previous?.images ?? []).filter((url) => !removed.includes(url)), ...added])];
  const text = (reflection ?? previous?.reflection ?? "").trim();
  if (!images.length && !text) throw new Error("请添加照片或写下反思，再保存记录。");
  const record: AppearanceRecord = { date, reflection: text, images, updatedAt: new Date().toISOString() };
  browserRecords.setItem(STORAGE_KEYS.appearancePrefix + date, JSON.stringify(record));
  await flushBrowserRecords();
  window.dispatchEvent(new Event(STORAGE_EVENTS.appearanceChanged));
}
