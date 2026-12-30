export type StoredTask = {
  id: number;
  text: string;
  priority: number;
  done: boolean;
};
export type StoredPlanRow = { id: number; time: string; activity: string };
export type StoredActualRow = StoredPlanRow & { minutes: number };
export type RemarkItem = { id: string; text: string; done: boolean };
export type FocusSession = {
  id: string;
  taskId: number;
  startedAt: string;
  endedAt: string;
  minutes: number;
};
export type WeeklyPriorities = {
  weekStart: string;
  priorities: [string, string, string];
  createdAt?: string;
  updatedAt?: string;
};
export type StoredDayPlan = {
  tasks?: StoredTask[];
  // Receipts survive editing or deleting a carried task on its destination day.
  taskCarryover?: Record<string, { id: number; text: string; priority: number; matchedExisting?: boolean }>;
  planned?: StoredPlanRow[];
  actual?: StoredActualRow[];
  remarks?: string;
  remarksDone?: boolean;
  remarkChecks?: Record<string, boolean>;
  dictation?: string;
  topPriorities?: [string, string, string];
  focusSessions?: FocusSession[];
  remarkCarryoverSyncedFrom?: string;
  locked?: boolean;
  createdAt?: string;
  updatedAt?: string;
};

const emptyWeeklyPriorities = (): [string, string, string] => ["", "", ""];

function dateKey(day: Date) {
  return [
    day.getFullYear(),
    String(day.getMonth() + 1).padStart(2, "0"),
    String(day.getDate()).padStart(2, "0"),
  ].join("-");
}

function parseDate(key: string) {
  return new Date(`${key}T12:00:00`);
}

export function getWeekRange(reference: Date | string = new Date()) {
  const day = typeof reference === "string" ? parseDate(reference) : new Date(reference);
  day.setHours(12, 0, 0, 0);
  const mondayOffset = (day.getDay() + 6) % 7;
  const start = new Date(day);
  start.setDate(day.getDate() - mondayOffset);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { weekStart: dateKey(start), weekEnd: dateKey(end) };
}

function weeklyPrioritiesKey(weekStart: string) {
  return `${STORAGE_KEYS.weeklyPrioritiesPrefix}${weekStart}`;
}

function normalizePriorities(value: unknown): [string, string, string] {
  if (!Array.isArray(value)) return emptyWeeklyPriorities();
  return [0, 1, 2].map((index) =>
    typeof value[index] === "string" ? value[index] : "",
  ) as [string, string, string];
}

function readLegacyWeeklyPriorities(weekStart: string) {
  if (typeof window === "undefined") return null;
  const { weekEnd } = getWeekRange(weekStart);
  for (const { date, plan } of listDailyPlans()) {
    if (date < weekStart || date > weekEnd) continue;
    const priorities = normalizePriorities(plan.topPriorities);
    if (priorities.some((item) => item.trim())) return priorities;
  }
  return null;
}

export function loadWeeklyPriorities(weekStart: string): WeeklyPriorities {
  if (typeof window === "undefined") {
    return { weekStart, priorities: emptyWeeklyPriorities() };
  }
  try {
    const stored = JSON.parse(
      browserRecords.getItem(weeklyPrioritiesKey(weekStart)) ?? "null",
    ) as Partial<WeeklyPriorities> | null;
    if (stored && stored.weekStart === weekStart) {
      return {
        weekStart,
        priorities: normalizePriorities(stored.priorities),
        createdAt: stored.createdAt,
        updatedAt: stored.updatedAt,
      };
    }
  } catch {
    // Fall back to legacy daily values below.
  }
  return {
    weekStart,
    priorities: readLegacyWeeklyPriorities(weekStart) ?? emptyWeeklyPriorities(),
  };
}

export function saveWeeklyPriorities(
  weekStart: string,
  priorities: [string, string, string],
) {
  const current = loadWeeklyPriorities(weekStart);
  const now = new Date().toISOString();
  const next: WeeklyPriorities = {
    weekStart,
    priorities: normalizePriorities(priorities),
    createdAt: current.createdAt ?? `${weekStart}T12:00:00`,
    updatedAt: now,
  };
  setItemWithAccountCacheRetry(
    browserRecords,
    weeklyPrioritiesKey(weekStart),
    JSON.stringify(next),
  );
  window.dispatchEvent(new Event(STORAGE_EVENTS.plansChanged));
  return next;
}

export function saveDailyPlan<T extends StoredDayPlan>(date: string, plan: T) {
  const now = new Date().toISOString();
  const next = {
    ...plan,
    createdAt: plan.createdAt ?? `${date}T12:00:00`,
    updatedAt: now,
  } satisfies StoredDayPlan;
  setItemWithAccountCacheRetry(
    browserRecords,
    `${STORAGE_KEYS.planPrefix}${date}`,
    JSON.stringify(next),
  );
  window.dispatchEvent(new Event(STORAGE_EVENTS.plansChanged));
  return next;
}

/** Materialize pending work on the current day, keeping earlier plans as history. */
export function rollOverPendingTasks(today: string) {
  const prefix = STORAGE_KEYS.planPrefix;
  const yesterday = parseDate(today);
  yesterday.setDate(yesterday.getDate() - 1);
  let sourceDate = dateKey(yesterday);
  let sourceRaw = browserRecords.getItem(prefix + sourceDate);
  if (!sourceRaw) {
    // If the site was closed for several days, resume from the last saved plan.
    const nearest = browserRecordKeys().filter((key) => key.startsWith(prefix))
      .map((key) => key.slice(prefix.length))
      .filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key) && key < today).sort().at(-1);
    if (!nearest) return;
    sourceDate = nearest;
    sourceRaw = browserRecords.getItem(prefix + sourceDate);
  }
  const source: StoredDayPlan = JSON.parse(sourceRaw ?? "{}");
  const target: StoredDayPlan = JSON.parse(browserRecords.getItem(prefix + today) ?? "{}");
  const tasks = [...(target.tasks ?? [])];
  const receipts = { ...target.taskCarryover };
  let changed = false;
  // Another device may deliver yesterday after we resumed from an older day.
  for (const [key, receipt] of Object.entries(receipts)) {
    if (key.startsWith(sourceDate + ":")) continue;
    const index = tasks.findIndex((item) => item.id === receipt.id && !item.done &&
      item.text === receipt.text && item.priority === receipt.priority);
    if (index >= 0 && !receipt.matchedExisting) tasks.splice(index, 1);
    delete receipts[key];
    changed = true;
  }
  const carriedIds = new Set(Object.values(receipts).map((receipt) => receipt.id));
  const usedIds = new Set([...tasks.map((task) => task.id), ...carriedIds]);
  const nativeTasks = tasks.filter((task) => !carriedIds.has(task.id));
  const sourceIds = new Set<number>();
  const active = new Set<string>();
  for (const [index, task] of (source.tasks ?? []).entries()) {
    const key = `${sourceDate}:${sourceIds.has(task.id) ? `${task.id}:${index}` : task.id}`;
    sourceIds.add(task.id);
    if (task.done || !task.text.trim()) continue;
    active.add(key);
    const receipt = receipts[key];
    if (receipt) {
      if (receipt.matchedExisting) continue;
      // A late cloud update may revise yesterday. Respect independent edits today.
      const targetIndex = tasks.findIndex((item) => item.id === receipt.id);
      const item = tasks[targetIndex];
      if (item && !item.done && item.text === receipt.text && item.priority === receipt.priority &&
        (task.text !== receipt.text || task.priority !== receipt.priority)) {
        tasks[targetIndex] = { ...item, text: task.text, priority: task.priority };
        receipts[key] = { ...receipt, text: task.text, priority: task.priority };
        changed = true;
      }
      continue;
    }
    const match = nativeTasks.findIndex((item) => item.text.trim() === task.text.trim());
    let id: number;
    if (match >= 0) {
      id = nativeTasks.splice(match, 1)[0].id;
    } else {
      id = Number.isSafeInteger(task.id) ? task.id : 1;
      while (usedIds.has(id)) id = id < Number.MAX_SAFE_INTEGER ? id + 1 : 1;
      usedIds.add(id);
      tasks.push({ ...task, id });
    }
    receipts[key] = { id, text: task.text, priority: task.priority, matchedExisting: match >= 0 };
    changed = true;
  }
  for (const [key, receipt] of Object.entries(receipts)) {
    if (!key.startsWith(sourceDate + ":") || active.has(key)) continue;
    const index = tasks.findIndex((item) => item.id === receipt.id && !item.done &&
      item.text === receipt.text && item.priority === receipt.priority);
    if (index >= 0 && !receipt.matchedExisting) tasks.splice(index, 1);
    delete receipts[key];
    changed = true;
  }
  if (changed) saveDailyPlan(today, { ...target, tasks, taskCarryover: receipts });
}

function remarkLines(value: string) {
  return value
    .replace(/<(br\s*\/?>|\/p|\/li|\/h[1-6]|\/blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .split(/\n+/)
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export function buildRemarkItems(
  value: string,
  checks: Record<string, boolean> = {},
): RemarkItem[] {
  return remarkLines(value).map((text, index) => {
    const id = `${index}:${text}`;
    return { id, text, done: Boolean(checks[id]) };
  });
}

export function remarkItemsToHtml(items: RemarkItem[]) {
  return items
    .map(
      (item) =>
        `<p>${item.text.replace(/[&<>]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[character] ?? character)}</p>`,
    )
    .join("");
}

export function listDailyPlans(): Array<{ date: string; plan: StoredDayPlan }> {
  if (typeof window === "undefined") return [];
  const entries: Array<{ date: string; plan: StoredDayPlan }> = [];
  for (const key of browserRecordKeys()) {
    if (!key.startsWith(STORAGE_KEYS.planPrefix)) continue;
    try {
      const plan = JSON.parse(
        browserRecords.getItem(key) ?? "{}",
      ) as StoredDayPlan;
      plan.createdAt ??= `${key.slice(STORAGE_KEYS.planPrefix.length)}T12:00:00`;
      plan.updatedAt ??= plan.createdAt;
      const hasContent = Boolean(
        plan.tasks?.some((task) => task.text.trim()) ||
        plan.planned?.some((row) => row.time || row.activity) ||
        plan.actual?.some((row) => row.time || row.activity) ||
        plan.remarks?.trim() ||
        plan.dictation?.trim() ||
        plan.topPriorities?.some((item) => item.trim()),
      );
      if (hasContent) {
        entries.push({ date: key.slice(STORAGE_KEYS.planPrefix.length), plan });
      }
    } catch {
      // Ignore invalid legacy plan data.
    }
  }
  return entries.sort((a, b) => b.date.localeCompare(a.date));
}
import { browserRecordKeys, browserRecords } from "@/lib/browser-records";
import { STORAGE_EVENTS, STORAGE_KEYS } from "@/lib/storage-contract";
import { setItemWithAccountCacheRetry } from "@/lib/account-storage";
