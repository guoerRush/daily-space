"use client";

import { browserRecords, flushBrowserRecords } from "@/lib/browser-records";
import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import { AppFrame } from "@/components/app-frame";
import { CompletionSummary } from "@/components/completion-summary";
import { RecordTimestamp } from "@/components/record-timestamp";
import { Button } from "@/components/ui/button";
import {
  RichTextContent,
  RichTextEditor,
  richTextToPlainText,
} from "@/components/rich-text-editor";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import Link from "next/link";
import { listJournals, todayKey } from "@/lib/journals";
import { cn } from "@/lib/utils";
import {
  buildRemarkItems,
  getWeekRange,
  loadWeeklyPriorities,
  listDailyPlans,
  remarkItemsToHtml,
  saveDailyPlan,
  saveWeeklyPriorities,
  type FocusSession,
  type StoredDayPlan,
} from "@/lib/plans";
import { extractHighlights } from "@/lib/reflection";
import {
  remarkCompletionId,
  setCompletionStatus,
} from "@/lib/completions";
import { STORAGE_KEYS, STORAGE_EVENTS } from "@/lib/storage-contract";

type Task = { id: number; text: string; priority: number; done: boolean };
type PlannedRow = { id: number; time: string; activity: string };
type ActualRow = {
  id: number;
  time: string;
  activity: string;
  minutes: number;
};
type DayPlan = {
  tasks: Task[];
  planned: PlannedRow[];
  actual: ActualRow[];
  remarks: string;
  remarkChecks: Record<string, boolean>;
  dictation: string;
  topPriorities: [string, string, string];
  focusSessions: FocusSession[];
  remarkCarryoverSyncedFrom?: string;
  locked: boolean;
  createdAt?: string;
  updatedAt?: string;
};
const emptyPlan: DayPlan = {
  tasks: [],
  planned: [],
  actual: [],
  remarks: "",
  remarkChecks: {},
  dictation: "",
  topPriorities: ["", "", ""],
  focusSessions: [],
  locked: false,
};

let planItemSequence = 0;

function createPlanItemId() {
  planItemSequence = (planItemSequence + 1) % 1_000;
  return Date.now() * 1_000 + planItemSequence;
}

function ensureUniqueIds<T extends { id: number }>(items: T[] | undefined) {
  const used = new Set<number>();
  return (items ?? []).map((item) => {
    if (Number.isSafeInteger(item.id) && !used.has(item.id)) {
      used.add(item.id);
      return item;
    }
    const id = createPlanItemId();
    used.add(id);
    return { ...item, id };
  });
}

function ClientOnly({ children }: { children: ReactNode }) {
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  return ready ? <>{children}</> : null;
}

function getPlanKey(date: string) {
  return `${STORAGE_KEYS.planPrefix}${date}`;
}
function getPlan(date: string): DayPlan {
  try {
    const storedPlan = {
      ...emptyPlan,
      ...(JSON.parse(
        browserRecords.getItem(getPlanKey(date)) ?? "{}",
      ) as Partial<DayPlan>),
    };
    return {
      ...storedPlan,
      createdAt: storedPlan.createdAt ?? `${date}T12:00:00`,
      updatedAt: storedPlan.updatedAt ?? storedPlan.createdAt ?? `${date}T12:00:00`,
      tasks: ensureUniqueIds(storedPlan.tasks),
      planned: ensureUniqueIds(storedPlan.planned),
      actual: ensureUniqueIds(storedPlan.actual),
    };
  } catch {
    return emptyPlan;
  }
}

function previousDateKey(date: string) {
  const previous = new Date(`${date}T12:00:00`);
  previous.setDate(previous.getDate() - 1);
  return [previous.getFullYear(), String(previous.getMonth() + 1).padStart(2, "0"), String(previous.getDate()).padStart(2, "0")].join("-");
}

function nextDateKey(date: string) {
  const next = new Date(`${date}T12:00:00`);
  next.setDate(next.getDate() + 1);
  return [
    next.getFullYear(),
    String(next.getMonth() + 1).padStart(2, "0"),
    String(next.getDate()).padStart(2, "0"),
  ].join("-");
}

function hasNextDayArrangement(plan: DayPlan) {
  return plan.tasks.some((task) => task.text.trim()) ||
    plan.planned.some((row) => row.activity.trim());
}

function carryOverUnfinishedRemarks(date: string, currentPlan: DayPlan) {
  if (date !== todayKey()) return currentPlan;

  const yesterday = previousDateKey(date);
  if (currentPlan.remarkCarryoverSyncedFrom === yesterday) return currentPlan;

  const yesterdayPlan = getPlan(yesterday);
  const unfinished = buildRemarkItems(yesterdayPlan.remarks, yesterdayPlan.remarkChecks).filter((item) => !item.done);
  const todayItems = buildRemarkItems(currentPlan.remarks, currentPlan.remarkChecks);
  const additions = unfinished.filter((item) => !todayItems.some((todayItem) => todayItem.text === item.text));
  if (!additions.length) {
    return { ...currentPlan, remarkCarryoverSyncedFrom: yesterday };
  }

  return {
    ...currentPlan,
    remarks: `${currentPlan.remarks.trim()}${currentPlan.remarks.trim() ? "<p></p>" : ""}${remarkItemsToHtml(additions)}`,
    remarkChecks: currentPlan.remarkChecks ?? {},
    remarkCarryoverSyncedFrom: yesterday,
  };
}

function loadPlanWithYesterdayRemarks(date: string) {
  const currentPlan = getPlan(date);
  try {
    return browserRecords.getItem(getPlanKey(date))
      ? currentPlan
      : carryOverUnfinishedRemarks(date, currentPlan);
  } catch {
    return currentPlan;
  }
}

export default function PlanPage() {
  return (
    <AppFrame>
      <ClientOnly>
        <>
          <PastReflectionDialog />
          <PlanWorkspace />
        </>
      </ClientOnly>
    </AppFrame>
  );
}

function PastReflectionDialog() {
  const [open, setOpen] = useState(true);
  const entries = listJournals()
    .filter((entry) => entry.date < todayKey())
    .slice(0, 5);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>先回顾，再安排今天</DialogTitle>
          <DialogDescription>
            以下是最近日记里的精华点。带着过去的收获开始今天的计划。
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-80 overflow-y-auto pr-1">
          <div className="flex flex-col gap-4">
            {entries.length ? (
              entries.map((entry) => {
                const highlights = entry.highlights?.length
                  ? entry.highlights
                  : extractHighlights(richTextToPlainText(entry.content), 3);
                return (
                  <section
                    key={entry.date}
                    className="rounded-lg border border-border p-4"
                  >
                    <p className="text-sm font-medium">
                      {new Date(`${entry.date}T12:00:00`).toLocaleDateString(
                        "zh-CN",
                        { month: "long", day: "numeric", weekday: "short" },
                      )}
                    </p>
                    {highlights.length ? (
                      <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm leading-6 text-muted-foreground">
                        {highlights.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-muted-foreground">
                        这篇日记还没有可提炼的精华点。
                      </p>
                    )}
                  </section>
                );
              })
            ) : (
              <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                写下第一篇日记后，这里会形成你的反思回顾。
              </p>
            )}
          </div>
        </div>
        <DialogFooter>
          <DialogClose render={<Button />}>开始安排今天</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlanWorkspace() {
  const initialDate =
    new URLSearchParams(window.location.search).get("date") || todayKey();
  const [date, setDate] = useState(initialDate);
  const [plan, setPlan] = useState<DayPlan>(() =>
    loadPlanWithYesterdayRemarks(initialDate),
  );
  const [weeklyPriorities, setWeeklyPriorities] = useState<[string, string, string]>(() =>
    loadWeeklyPriorities(getWeekRange(initialDate).weekStart).priorities,
  );
  const [message, setMessage] = useState("");
  const [planSaveFailed, setPlanSaveFailed] = useState(false);
  const [weeklySaveFailed, setWeeklySaveFailed] = useState(false);
  const [savingLock, setSavingLock] = useState(false);
  const [actionSaveFailed, setActionSaveFailed] = useState(false);
  const [showAllPastPlans, setShowAllPastPlans] = useState(false);
  const [focusTaskId, setFocusTaskId] = useState<number | null>(null);
  const [focusStartedAt, setFocusStartedAt] = useState("");
  const [focusSeconds, setFocusSeconds] = useState(25 * 60);
  const [focusPaused, setFocusPaused] = useState(false);
  const locked = plan.locked;
  const taskDone = plan.tasks.filter((task) => task.done).length;
  const actualMinutes = plan.actual.reduce(
    (sum, item) => sum + item.minutes,
    0,
  );
  const planText = [
    ...plan.tasks.map((task) => task.text),
    ...plan.planned.map((row) => row.activity),
    ...plan.actual.map((row) => row.activity),
    richTextToPlainText(plan.remarks),
    richTextToPlainText(plan.dictation),
  ].join("\n");
  const missingRequiredTerms = ["复习", "反思"].filter(
    (item) => !planText.includes(item),
  );
  const nextDayPlanMissing = date === todayKey() &&
    !hasNextDayArrangement(getPlan(nextDateKey(date)));
  const pastPlans = listDailyPlans().filter((entry) => entry.date < date);
  const remarkItems = buildRemarkItems(plan.remarks, plan.remarkChecks);
  const repeatedPlannedTimes = new Set(
    plan.planned
      .filter((row) => row.time.trim())
      .map((row) => row.time.trim())
      .filter(
        (time, _index, times) =>
          times.filter((candidate) => candidate === time).length > 1,
      ),
  );
  const focusTask = plan.tasks.find((task) => task.id === focusTaskId);
  const focusMinutes = plan.focusSessions.reduce(
    (total, session) => total + session.minutes,
    0,
  );
  const weekRange = getWeekRange(date);
  const showEveningSummary = date === todayKey() && new Date().getHours() >= 20;

  const refreshSyncedPlan = useEffectEvent(() => {
    if (savingLock) return;
    if (!planSaveFailed) setPlan(loadPlanWithYesterdayRemarks(date));
    if (!weeklySaveFailed) setWeeklyPriorities(loadWeeklyPriorities(getWeekRange(date).weekStart).priorities);
  });
  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      // Let local save handlers finish before reading their new values.
      timer = window.setTimeout(() => refreshSyncedPlan(), 0);
    };
    window.addEventListener(STORAGE_EVENTS.plansChanged, refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(STORAGE_EVENTS.plansChanged, refresh);
    };
  }, []);

  const confirmDraftWrite = (onFailure: () => void) => {
    void flushBrowserRecords().catch(onFailure);
  };
  const persistPlan = (next: DayPlan, keepDraft = true) => {
    try {
      setPlan(saveDailyPlan(date, next));
      setPlanSaveFailed(false);
      setActionSaveFailed(false);
      confirmDraftWrite(() => setPlanSaveFailed(true));
      return true;
    } catch (error) {
      console.warn("Could not save the day plan.", error);
      if (keepDraft) {
        setPlan(next);
        setPlanSaveFailed(true);
      } else {
        setActionSaveFailed(true);
      }
      return false;
    }
  };
  const persistWeeklyPriorities = (next: [string, string, string]) => {
    setWeeklyPriorities(next);
    try {
      saveWeeklyPriorities(weekRange.weekStart, next);
      setWeeklySaveFailed(false);
      confirmDraftWrite(() => setWeeklySaveFailed(true));
      return true;
    } catch (error) {
      console.warn("Could not save weekly priorities.", error);
      setWeeklySaveFailed(true);
      return false;
    }
  };
  const retryDrafts = async () => {
    const planSaved = !planSaveFailed || persistPlan(plan);
    const weekSaved = !weeklySaveFailed || persistWeeklyPriorities(weeklyPriorities);
    if (!planSaved || !weekSaved) return false;
    try {
      await flushBrowserRecords();
      return true;
    } catch {
      setPlanSaveFailed(true);
      return false;
    }
  };
  const archiveCompletion = (...args: Parameters<typeof setCompletionStatus>) => {
    try {
      setCompletionStatus(...args);
      confirmDraftWrite(() => setActionSaveFailed(true));
      return true;
    } catch (error) {
      console.warn("Could not save completion history.", error);
      setActionSaveFailed(true);
      return false;
    }
  };

  const finishFocus = useEffectEvent(() => {
    if (!focusTask) return;
    const session: FocusSession = {
      id: `${focusTask.id}-${Date.now()}`,
      taskId: focusTask.id,
      startedAt: focusStartedAt,
      endedAt: new Date().toISOString(),
      minutes: 25,
    };
    if (persistPlan({ ...plan, focusSessions: [...plan.focusSessions, session] })) {
      setMessage(`“${focusTask.text || "这项计划"}”已完成一次 25 分钟专注。`);
    }
    setFocusTaskId(null);
    try {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      oscillator.connect(context.destination);
      oscillator.onended = () => { void context.close().catch(() => {}); };
      oscillator.start();
      oscillator.stop(context.currentTime + 0.18);
    } catch {
      // Audio may be unavailable in the browser.
    }
  });

  useEffect(() => {
    if (!focusTask || focusPaused || focusSeconds <= 0) return;
    const timer = window.setInterval(
      () => setFocusSeconds((current) => current - 1),
      1_000,
    );
    return () => window.clearInterval(timer);
  }, [focusTask, focusPaused, focusSeconds]);

  useEffect(() => {
    if (!focusTask || focusSeconds > 0) return;
    const completeTimer = window.setTimeout(() => finishFocus(), 0);
    return () => window.clearTimeout(completeTimer);
  }, [focusSeconds, focusTask]);

  const update = (patch: Partial<DayPlan>) => {
    if (locked || savingLock) return;
    persistPlan({ ...plan, ...patch });
  };
  const startFocus = (taskId: number) => {
    setFocusTaskId(taskId);
    setFocusStartedAt(new Date().toISOString());
    setFocusSeconds(25 * 60);
    setFocusPaused(false);
  };
  const changeDate = async (nextDate: string) => {
    if (!nextDate || savingLock || !(await retryDrafts())) return;
    setDate(nextDate);
    setPlan(loadPlanWithYesterdayRemarks(nextDate));
    setWeeklyPriorities(loadWeeklyPriorities(getWeekRange(nextDate).weekStart).priorities);
    setMessage("");
    setActionSaveFailed(false);
    setFocusTaskId(null);
  };
  const updateWeeklyPriority = (index: number, value: string) => {
    if (locked) return;
    const next: [string, string, string] = [...weeklyPriorities];
    next[index] = value;
    persistWeeklyPriorities(next);
  };
  const addTask = () =>
    update({
      tasks: [
        ...plan.tasks,
        {
          id: createPlanItemId(),
          text: "",
          priority: plan.tasks.length + 1,
          done: false,
        },
      ],
    });
  const addPlanned = () =>
    update({
      planned: [
        ...plan.planned,
        { id: createPlanItemId(), time: "", activity: "" },
      ],
    });
  const addActual = () =>
    update({
      actual: [
        ...plan.actual,
        { id: createPlanItemId(), time: "", activity: "", minutes: 0 },
      ],
    });
  const save = async () => {
    if (savingLock) return;
    if (missingRequiredTerms.length) {
      setMessage(
        `保存前请在当前安排中加入“复习”和“反思”事项。当前缺少：${missingRequiredTerms.join("、")}。`,
      );
      return;
    }
    if (nextDayPlanMissing) {
      setMessage("保存前请先安排次日计划。点击“明天计划”，至少填写一项任务或安排后再保存今天。");
      return;
    }
    setSavingLock(true);
    try {
      if (!(await retryDrafts()) || !persistPlan({ ...plan, locked: true }, false)) return;
      await flushBrowserRecords();
      setMessage("当前安排已保存并锁定。需要调整时点击“修改”。");
    } catch {
      setPlanSaveFailed(true);
    } finally {
      setSavingLock(false);
    }
  };
  const unlock = () => {
    if (persistPlan({ ...plan, locked: false }, false)) {
      setMessage("已进入修改状态，所有更改会自动保存草稿。");
    }
  };
  const toggleRemarkDone = (id: string) => {
    const item = remarkItems.find((candidate) => candidate.id === id);
    if (!item) return;
    const done = !item.done;
    if (
      archiveCompletion(
        {
          id: remarkCompletionId(date, item.text),
          kind: "remark",
          title: item.text,
          completedDate: date,
          sourceDate: date,
        },
        done,
      )
    ) {
      persistPlan({ ...plan, remarkChecks: { ...plan.remarkChecks, [id]: done } });
    }
  };
  const removeCompletedRemark = (id: string) => {
    const removed = remarkItems.find((item) => item.id === id);
    if (!removed?.done) return;
    if (
      !archiveCompletion(
        {
          id: remarkCompletionId(date, removed.text),
          kind: "remark",
          title: removed.text,
          completedDate: date,
          sourceDate: date,
        },
        true,
      )
    ) return;
    const remaining = remarkItems.filter((item) => item.id !== id);
    const remarkChecks = Object.fromEntries(
      remaining
        .map((item, index) => [`${index}:${item.text}`, item.done] as const)
        .filter((entry) => entry[1]),
    );
    if (persistPlan({ ...plan, remarks: remarkItemsToHtml(remaining), remarkChecks })) {
      setMessage("已从今日备注移除，并保留在完成汇总中。");
    }
  };
  const changeTask = (task: Task, patch: Partial<Task>) => {
    const nextTask = { ...task, ...patch };
    update({
      tasks: plan.tasks.map((item) =>
        item.id === task.id ? nextTask : item,
      ),
    });
    if (nextTask.text.trim()) {
      archiveCompletion(
        {
          id: `plan-task:${date}:${task.id}`,
          kind: "plan-task",
          title: nextTask.text.trim(),
          completedDate: date,
          sourceDate: date,
        },
        nextTask.done,
      );
    }
  };
  const toggleTaskDone = (task: Task) => {
    const done = !task.done;
    if (task.text.trim()) {
      if (!archiveCompletion(
        {
          id: `plan-task:${date}:${task.id}`,
          kind: "plan-task",
          title: task.text.trim(),
          completedDate: date,
          sourceDate: date,
        },
        done,
      )) return;
    }
    persistPlan({
      ...plan,
      tasks: plan.tasks.map((item) => item.id === task.id ? { ...item, done } : item),
    });
  };
  const removeTask = (task: Task) => {
    if (task.done && task.text.trim()) {
      if (!archiveCompletion(
        {
          id: `plan-task:${date}:${task.id}`,
          kind: "plan-task",
          title: task.text.trim(),
          completedDate: date,
          sourceDate: date,
        },
        true,
      )) return;
    }
    const saved = persistPlan({ ...plan, tasks: plan.tasks.filter((item) => item.id !== task.id) });
    if (saved && task.done) setMessage("已移除完成待办，记录仍保留在完成汇总中。");
  };
  const removeActual = (row: ActualRow) => {
    if (row.activity.trim()) {
      if (!archiveCompletion(
        {
          id: `plan-actual:${date}:${row.id}`,
          kind: "actual",
          title: row.activity.trim(),
          completedDate: date,
          sourceDate: date,
          detail: row.minutes ? `${row.minutes} 分钟` : undefined,
        },
        true,
      )) return;
    }
    update({ actual: plan.actual.filter((item) => item.id !== row.id) });
  };
  const weekday = new Date(`${date}T12:00:00`).toLocaleDateString("zh-CN", {
    weekday: "long",
  });
  const planHeading = date === todayKey()
    ? "今日安排"
    : date === nextDateKey(todayKey())
      ? "明天计划"
      : `${date}计划`;
  const divider = {
    "--plan-divider": planSaveFailed || weeklySaveFailed ? "#bd6879" : "#b9d7c0",
  } as CSSProperties;

  return (
    <div className="mx-auto w-full max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[#65736a]">每日填写 · 草稿自动保存</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">{planHeading}</h1>
          <RecordTimestamp
            date={date}
            createdAt={plan.createdAt}
            updatedAt={plan.updatedAt}
            className="mt-2"
          />
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => changeDate(nextDateKey(date))}
          >
            <CalendarDays data-icon="inline-start" />
            明天计划
          </Button>
          {locked ? (
            <>
              <span className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#dfe5df] bg-white px-3 text-sm text-[#65736a] shadow-sm">
                <Lock size={15} />
                {savingLock ? "正在保存…" : planSaveFailed || weeklySaveFailed ? "尚未保存" : "已保存"}
              </span>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={savingLock}
                onClick={unlock}
              >
                <Pencil data-icon="inline-start" />
                修改
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                size="lg"
                disabled={savingLock}
                onClick={save}
              >
                <Save data-icon="inline-start" />
                保存并锁定
              </Button>
              {missingRequiredTerms.length ? (
                <p className="w-full text-right text-xs text-muted-foreground">
                  保存前还需加入：{missingRequiredTerms.join("、")}
                </p>
              ) : null}
              {nextDayPlanMissing ? (
                <p className="w-full text-right text-xs text-muted-foreground">
                  保存前还需安排次日计划（至少填写一项任务或安排）
                </p>
              ) : null}
            </>
          )}
        </div>
      </div>
      {planSaveFailed || weeklySaveFailed || actionSaveFailed ? (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-[#e4c6cc] bg-[#fff3f5] px-4 py-3 text-sm text-[#86394a]">
          <p>
            {planSaveFailed || weeklySaveFailed
              ? "更改尚未保存，草稿仍在当前页面。请保留此页面，稍后重试。"
              : "浏览器暂时无法保存，请稍后再试刚才的操作。"}
          </p>
          {planSaveFailed || weeklySaveFailed ? (
            <Button type="button" size="sm" variant="outline" onClick={retryDrafts}>
              重试保存
            </Button>
          ) : null}
        </div>
      ) : null}
      <section
        style={divider}
        className="mt-7 overflow-hidden rounded-lg border border-[#d8d8d0] bg-[#fffefb] shadow-sm"
      >
        <div className="flex flex-wrap items-center gap-4 border-b-2 border-[var(--plan-divider)] px-5 py-4">
          <label className="flex items-center gap-2 text-sm font-medium">
            日期{" "}
            <input
              type="date"
              value={date}
              onChange={(event) => changeDate(event.target.value)}
              className="border-b border-[#bdc6bd] bg-transparent px-1 py-1 outline-none"
            />
          </label>
          <span className="text-sm text-[#65736a]">{weekday}</span>
          <span
            className="ml-auto text-sm text-[#4f7c5a]"
          >
            {locked ? "已锁定，可点击修改" : "草稿会自动保存"}
          </span>
        </div>
        <section className="border-b-2 border-[var(--plan-divider)] bg-[#f4f8f3] px-5 py-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-semibold text-[#315944]">本周目标</h2>
              <p className="mt-1 text-sm text-[#718077]">
                只保留本周最重要的三件事，今天填上后每天都能继续推进。
              </p>
            </div>
            <span className="text-xs text-[#718077]">
              本周：{weekRange.weekStart} 至 {weekRange.weekEnd}
            </span>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {weeklyPriorities.map((item, index) => (
              <label
                key={index}
                className="flex items-center gap-2 border border-[#cbdacb] bg-white px-3 py-2.5 text-sm"
              >
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#dfeee3] text-xs font-semibold text-[#2f6651]">
                  {index + 1}
                </span>
                <input
                  value={item}
                  disabled={locked}
                  onChange={(event) => {
                    updateWeeklyPriority(index, event.target.value);
                  }}
                  placeholder={`本周第 ${index + 1} 件最重要的事`}
                  className="min-w-0 flex-1 bg-transparent outline-none disabled:text-[#718077]"
                />
              </label>
            ))}
          </div>
        </section>
        <section className="border-b-2 border-[var(--plan-divider)] px-5 py-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold">（1）待办事项</h2>
              <p className="mt-1 text-sm text-[#718077]">
                列出当天要做的事，并用序号标出权重。
              </p>
            </div>
            <span className="text-sm text-[#65736a]">
              完成 {taskDone}/{plan.tasks.length}
            </span>
          </div>
          <div className="mt-4 grid gap-x-8 gap-y-2 md:grid-cols-2">
            {[...plan.tasks]
              .sort((a, b) => a.priority - b.priority)
              .map((task) => (
                <TaskLine
                  key={task.id}
                  task={task}
                  locked={locked}
                  onToggleDone={() => toggleTaskDone(task)}
                  onChange={(patch) => changeTask(task, patch)}
                  onDelete={() => removeTask(task)}
                  onFocus={() => startFocus(task.id)}
                />
              ))}
          </div>
          {!locked ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addTask}
              className="mt-4"
            >
              <Plus data-icon="inline-start" />
              添加一行待办
            </Button>
          ) : null}
        </section>
        <div className="grid lg:grid-cols-2">
          <section className="border-b-2 border-[var(--plan-divider)] p-5 lg:border-b-0 lg:border-r-2">
            <ColumnTitle
              title="（2）计划完成"
              subtitle="预测每一时间段要做什么"
            />
            <div className="mt-4 flex flex-col gap-1">
              {plan.planned.length ? (
                plan.planned.map((row) => (
                  <PlannedLine
                    key={row.id}
                    row={row}
                    locked={locked}
                    duplicateTime={repeatedPlannedTimes.has(row.time.trim())}
                    onChange={(patch) =>
                      update({
                        planned: plan.planned.map((item) =>
                          item.id === row.id ? { ...item, ...patch } : item,
                        ),
                      })
                    }
                    onDelete={() =>
                      update({
                        planned: plan.planned.filter(
                          (item) => item.id !== row.id,
                        ),
                      })
                    }
                  />
                ))
              ) : (
                <PlanEmptyState
                  label="还没有计划时间段"
                  actionLabel="添加第一段计划"
                  locked={locked}
                  onAdd={addPlanned}
                />
              )}
            </div>
            {!locked && plan.planned.length ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={addPlanned}
              >
                <Plus data-icon="inline-start" />
                添加计划时间段
              </Button>
            ) : null}
            <div className="mt-5 border-t border-[var(--plan-divider)] pt-4 text-sm text-[#65736a]">
              计划时间段：
              <strong className="text-[#17221d]">
                {plan.planned.filter((row) => row.time || row.activity).length}{" "}
                条
              </strong>
            </div>
          </section>
          <section className="p-5">
            <ColumnTitle
              title="（3）实际完成"
              subtitle="记录执行情况与实际投入"
            />
            <div className="mt-4 flex flex-col gap-1">
              {plan.actual.length ? (
                plan.actual.map((row) => (
                  <ActualLine
                    key={row.id}
                    row={row}
                    locked={locked}
                    onChange={(patch) =>
                      update({
                        actual: plan.actual.map((item) =>
                          item.id === row.id ? { ...item, ...patch } : item,
                      ),
                    })
                    }
                    onDelete={() => removeActual(row)}
                  />
                ))
              ) : (
                <PlanEmptyState
                  label="还没有实际完成记录"
                  actionLabel="记录第一项实际完成"
                  locked={locked}
                  onAdd={addActual}
                />
              )}
            </div>
            {!locked && plan.actual.length ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={addActual}
              >
                <Plus data-icon="inline-start" />
                添加实际完成
              </Button>
            ) : null}
            <div className="mt-5 border-t border-[var(--plan-divider)] pt-4 text-sm text-[#65736a]">
              <p>
                实际投入总时长：
                <strong className="text-[#17221d]">{actualMinutes} 分钟</strong>
              </p>
              <p className="mt-2">
                实际完成记录：
                <strong className="text-[#17221d]">
                  {plan.actual.filter((row) => row.time || row.activity).length}{" "}
                  条
                </strong>
              </p>
            </div>
          </section>
        </div>
        <section className="border-t-2 border-[var(--plan-divider)] px-5 py-5">
          <ColumnTitle
            title="（4）备注"
            subtitle="记录临时事项、偏差原因和当天复盘。"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-[#65736a]">
              每一条备注都可以单独完成
            </span>
            {locked ? (
              <Button size="sm" variant="outline" onClick={unlock}>
                <Pencil data-icon="inline-start" />
                修改备注
              </Button>
            ) : (
              <span className="text-sm text-[#65736a]">
                正在编辑，内容会自动保存
              </span>
            )}
          </div>
          {locked ? (
            remarkItems.length ? (
              <RemarkChecklist
                items={remarkItems}
                onToggle={toggleRemarkDone}
                onRemove={removeCompletedRemark}
              />
            ) : (
              <p className="mt-4 border border-dashed border-[#d5e2d4] bg-[#f8fcf7] px-3 py-4 text-sm text-[#718077]">
                还没有备注内容。点击“修改备注”后可以补充。
              </p>
            )
          ) : (
            <RichTextEditor
              value={plan.remarks}
              onChange={(remarks) => update({ remarks })}
              editable
              placeholder="例如：下午会议延长，阅读顺延。复盘：今天最满意的是……"
              className="mt-4"
              minHeightClassName="min-h-28"
            />
          )}
          <div className="mt-6">
            <ColumnTitle
              title="英语听写"
              subtitle="写下今天需要听写、订正和复习的英语内容。"
            />
            <RichTextEditor
              value={plan.dictation}
              onChange={(dictation) => update({ dictation })}
              editable={!locked}
              placeholder="例如：Dictation: I will review today's vocabulary and correct my mistakes."
              className="mt-4"
              minHeightClassName="min-h-28"
            />
          </div>
          <PastPlans
            entries={showAllPastPlans ? pastPlans : pastPlans.slice(0, 3)}
            total={pastPlans.length}
            expanded={showAllPastPlans}
            onToggle={() => setShowAllPastPlans((current) => !current)}
            onEdit={changeDate}
          />
          <CompletionSummary />
        </section>
      </section>
      {showEveningSummary ? (
        <section className="mt-5 flex flex-wrap items-center justify-between gap-4 border border-[#b9d7c0] bg-[#edf5ef] px-5 py-4">
          <div>
            <p className="font-medium text-[#315944]">每日计划速览</p>
            <p className="mt-1 text-sm text-[#526158]">
              完成率：{taskDone}/{plan.tasks.length || 0} · 总专注时长：
              {focusMinutes} 分钟
            </p>
          </div>
          <Button
            render={
              <Link
                href={`/journals/${date}?planSummary=${encodeURIComponent(`今日计划完成：${taskDone}/${plan.tasks.length || 0}；总专注时长：${focusMinutes} 分钟。`)}`}
              />
            }
          >
            <Sparkles data-icon="inline-start" />
            一键转入复盘
          </Button>
        </section>
      ) : null}
      {message ? (
        <p className="mt-4 bg-[#edf5ef] px-4 py-3 text-sm text-[#2f6651]">
          {message}
        </p>
      ) : null}
      {focusTask ? (
        <FocusDialog
          task={focusTask}
          seconds={focusSeconds}
          paused={focusPaused}
          onTogglePause={() => setFocusPaused((current) => !current)}
          onClose={() => setFocusTaskId(null)}
        />
      ) : null}
    </div>
  );
}

function ColumnTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h2 className="font-semibold text-[#5a3040]">{title}</h2>
      <p className="mt-1 text-sm text-[#718077]">{subtitle}</p>
    </div>
  );
}

function PlanEmptyState({
  label,
  actionLabel,
  locked,
  onAdd,
}: {
  label: string;
  actionLabel: string;
  locked: boolean;
  onAdd: () => void;
}) {
  return (
    <div className="flex min-h-28 flex-col items-start justify-center gap-3 border border-dashed border-[#d5e2d4] bg-[#f8fcf7] px-4 py-5">
      <p className="text-sm text-[#718077]">
        {locked ? `${label}，点击“修改”后补充。` : label}
      </p>
      {!locked ? (
        <Button type="button" variant="outline" size="sm" onClick={onAdd}>
          <Plus data-icon="inline-start" />
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

function RemarkChecklist({
  items,
  onToggle,
  onRemove,
}: {
  items: Array<{ id: string; text: string; done: boolean }>;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="mt-4 flex flex-col gap-2 border-l-2 border-[#b9d7c0] pl-3">
      {items.map((item) => (
        <div key={item.id} className="flex items-start gap-2">
          <button
            type="button"
            onClick={() => onToggle(item.id)}
            aria-pressed={item.done}
            className="flex min-w-0 flex-1 items-start gap-2 text-left text-sm leading-6 text-[#315944]"
          >
            <span
              className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border ${item.done ? "border-[#2f6651] bg-[#2f6651] text-white" : "border-[#6f8978] bg-white"}`}
            >
              {item.done ? <Check size={13} /> : null}
            </span>
            <span className={item.done ? "line-through text-[#7d8d83]" : ""}>
              {item.text}
            </span>
          </button>
          {item.done ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => onRemove(item.id)}
              aria-label={`移除已完成备注：${item.text}`}
              title="移除并保留到完成汇总"
            >
              <X />
            </Button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function PastPlans({
  entries,
  total,
  expanded,
  onToggle,
  onEdit,
}: {
  entries: Array<{ date: string; plan: StoredDayPlan }>;
  total: number;
  expanded: boolean;
  onToggle: () => void;
  onEdit: (date: string) => void;
}) {
  if (!total)
    return (
      <section className="mt-6 border-t border-dashed border-[#d8ded8] pt-5">
        <p className="text-sm text-[#718077]">
          保存第一份安排后，这里会显示你的往日计划。
        </p>
      </section>
    );
  return (
    <section className="mt-6 border-t border-dashed border-[#d8ded8] pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-medium text-[#31473a]">往日安排</h3>
          <p className="mt-1 text-sm text-[#718077]">
            在当前页面回顾已保存的计划与执行情况。
          </p>
        </div>
        {total > 3 ? (
          <Button
            variant="outline"
            size="sm"
            onClick={onToggle}
            aria-expanded={expanded}
          >
            {expanded ? (
              <ChevronUp data-icon="inline-start" />
            ) : (
              <ChevronDown data-icon="inline-start" />
            )}
            {expanded ? "收起往日安排" : `展开全部 ${total} 份`}
          </Button>
        ) : null}
      </div>
      <div className="mt-4 flex flex-col gap-3">
        {entries.map(({ date: pastDate, plan: pastPlan }) => (
          <PastPlanRow key={pastDate} date={pastDate} plan={pastPlan} onEdit={() => onEdit(pastDate)} />
        ))}
      </div>
    </section>
  );
}
function PastPlanRow({ date, plan, onEdit }: { date: string; plan: StoredDayPlan; onEdit: () => void }) {
  const tasks = (plan.tasks ?? [])
    .filter((task) => task.text.trim())
    .sort((a, b) => a.priority - b.priority);
  const planned = (plan.planned ?? []).filter(
    (row) => row.time || row.activity,
  );
  const actual = (plan.actual ?? []).filter((row) => row.time || row.activity);
  return (
    <article className="border border-[#dce6de] bg-white/65 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-[#31473a]">
          {new Date(`${date}T12:00:00`).toLocaleDateString("zh-CN", {
            month: "long",
            day: "numeric",
            weekday: "short",
          })}
        </p>
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#718077]">
            待办完成 {tasks.filter((task) => task.done).length}/{tasks.length}
          </span>
          <Button variant="ghost" size="sm" onClick={onEdit}>
            <Pencil data-icon="inline-start" />
            修改
          </Button>
        </div>
      </div>
      <RecordTimestamp
        date={date}
        createdAt={plan.createdAt}
        updatedAt={plan.updatedAt}
        className="mt-1"
      />
      {tasks.length ? (
        <p className="mt-2 text-sm leading-6 text-[#526158]">
          待办：
          {tasks
            .map((task) => `${task.done ? "已完成" : "待完成"} ${task.text}`)
            .join(" · ")}
        </p>
      ) : null}
      {planned.length ? (
        <p className="mt-2 text-sm leading-6 text-[#526158]">
          计划：
          {planned
            .map((row) => `${row.time ? `${row.time} ` : ""}${row.activity}`)
            .join(" · ")}
        </p>
      ) : null}
      {actual.length ? (
        <p className="mt-2 text-sm leading-6 text-[#526158]">
          实际：
          {actual
            .map(
              (row) =>
                `${row.time ? `${row.time} ` : ""}${row.activity}${row.minutes ? ` ${row.minutes}分钟` : ""}`,
            )
            .join(" · ")}
        </p>
      ) : null}
      {plan.remarks?.trim() ? (
        <details className="group mt-3 border-l-2 border-[#b9d7c0] bg-[#f7fbf7]">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-sm font-medium text-[#355642] marker:hidden">
            <span>备注</span>
            <span className="text-xs font-normal text-[#718077] group-open:hidden">点击展开</span>
            <span className="hidden text-xs font-normal text-[#718077] group-open:inline">收起</span>
          </summary>
          <div className="border-t border-[#dce6de] px-3 py-3">
            <RichTextContent
              value={plan.remarks}
              className="text-sm leading-6 text-[#526158]"
            />
          </div>
        </details>
      ) : null}
      {plan.dictation?.trim() ? (
        <details className="group mt-3 border-l-2 border-[#d7c6a5] bg-[#fffdf7]">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-sm font-medium text-[#625339] marker:hidden">
            <span>英语听写</span>
            <span className="text-xs font-normal text-[#8a806f] group-open:hidden">点击展开</span>
            <span className="hidden text-xs font-normal text-[#8a806f] group-open:inline">收起</span>
          </summary>
          <div className="border-t border-[#e7ddc8] px-3 py-3">
            <RichTextContent
              value={plan.dictation}
              className="text-sm leading-6 text-[#526158]"
            />
          </div>
        </details>
      ) : null}
    </article>
  );
}
function duration(range: string) {
  const match = range.match(
    /(\d{1,2}):(\d{2})\s*[-~—–至到]+\s*(\d{1,2}):(\d{2})/,
  );
  if (!match) return "";
  const start = Number(match[1]) * 60 + Number(match[2]);
  let end = Number(match[3]) * 60 + Number(match[4]);
  if (end <= start) end += 24 * 60;
  const total = end - start;
  const hours = Math.floor(total / 60);
  return hours
    ? `${hours}小时${total % 60 ? `${total % 60}分钟` : ""}`
    : `${total}分钟`;
}

function TaskLine({
  task,
  locked,
  onToggleDone,
  onChange,
  onDelete,
  onFocus,
}: {
  task: Task;
  locked: boolean;
  onToggleDone: () => void;
  onChange: (patch: Partial<Task>) => void;
  onDelete: () => void;
  onFocus: () => void;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-dashed border-[#d8ded8] py-2">
      <button
        onClick={onToggleDone}
        aria-label={`${task.done ? "取消完成" : "完成"}待办：${task.text || "未命名待办"}`}
        className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${task.done ? "border-[#2f6651] bg-[#2f6651] text-white" : "border-[#718077]"}`}
      >
        {task.done ? <Check size={13} /> : null}
      </button>
      <input
        disabled={locked}
        type="number"
        min="1"
        value={task.priority}
        onChange={(event) =>
          onChange({ priority: Number(event.target.value) || 1 })
        }
        aria-label="优先级"
        className="w-9 bg-transparent text-center text-sm font-semibold outline-none"
      />
      <input
        readOnly={locked}
        value={task.text}
        onChange={(event) => onChange({ text: event.target.value })}
        placeholder="填写待办事项"
        className={`min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#a0aaa2] ${task.done ? "line-through text-[#8a968e]" : ""}`}
      />
      <Button
        variant="outline"
        size="sm"
        disabled={!task.text.trim()}
        onClick={onFocus}
      >
        <Timer data-icon="inline-start" />
        专注
      </Button>
      {!locked || task.done ? (
        <button
          onClick={onDelete}
          aria-label={task.done ? "移除已完成待办" : "删除待办"}
          title={task.done ? "移除并保留到完成汇总" : "删除待办"}
          className="text-[#a0aaa2] hover:text-[#bd6879]"
        >
          <X size={15} />
        </button>
      ) : null}
    </div>
  );
}

function FocusDialog({
  task,
  seconds,
  paused,
  onTogglePause,
  onClose,
}: {
  task: Task;
  seconds: number;
  paused: boolean;
  onTogglePause: () => void;
  onClose: () => void;
}) {
  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const remainingSeconds = String(seconds % 60).padStart(2, "0");
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>专注这一件事</DialogTitle>
          <DialogDescription>{task.text}</DialogDescription>
        </DialogHeader>
        <div className="py-6 text-center">
          <p className="text-5xl font-semibold tabular-nums text-primary">
            {minutes}:{remainingSeconds}
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            完成后将自动记录一次 25 分钟专注时段。
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            结束专注
          </Button>
          <Button onClick={onTogglePause}>{paused ? "继续" : "暂停"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
function PlannedLine({
  row,
  locked,
  duplicateTime,
  onChange,
  onDelete,
}: {
  row: PlannedRow;
  locked: boolean;
  duplicateTime: boolean;
  onChange: (patch: Partial<PlannedRow>) => void;
  onDelete: () => void;
}) {
  const timeLength = duration(row.time);
  return (
    <div
      className={cn(
        "grid grid-cols-[120px_minmax(0,1fr)_24px] items-center gap-2 border-b border-dashed border-[#d8ded8] py-2",
        duplicateTime && "bg-[#fffaf0]",
      )}
    >
      <div>
        <input
          readOnly={locked}
          value={row.time}
          onChange={(event) => onChange({ time: event.target.value })}
          placeholder="填写时段"
          aria-invalid={duplicateTime || undefined}
          title={duplicateTime ? "该时段与其他计划重复" : undefined}
          className="w-full bg-transparent text-sm font-medium outline-none placeholder:text-[#a0aaa2]"
        />
        <div className="flex items-center gap-1 text-[11px]">
          {timeLength ? (
            <span className="text-[#5d8467]">{timeLength}</span>
          ) : null}
          {duplicateTime ? <span className="text-[#aa7a31]">时段重复</span> : null}
        </div>
      </div>
      <input
        readOnly={locked}
        value={row.activity}
        onChange={(event) => onChange({ activity: event.target.value })}
        placeholder="计划事项"
        className="min-w-0 bg-transparent text-sm outline-none placeholder:text-[#a0aaa2]"
      />
      {!locked ? (
        <button
          onClick={onDelete}
          aria-label="删除计划"
          className="text-[#a0aaa2] hover:text-[#bd6879]"
        >
          <X size={15} />
        </button>
      ) : null}
    </div>
  );
}
function ActualLine({
  row,
  locked,
  onChange,
  onDelete,
}: {
  row: ActualRow;
  locked: boolean;
  onChange: (patch: Partial<ActualRow>) => void;
  onDelete: () => void;
}) {
  const timeLength = duration(row.time);
  return (
    <div className="grid grid-cols-[105px_minmax(0,1fr)_60px_24px] items-center gap-2 border-b border-dashed border-[#d8ded8] py-2">
      <div>
        <input
          readOnly={locked}
          value={row.time}
          onChange={(event) => onChange({ time: event.target.value })}
          placeholder="填写时段"
          className="w-full bg-transparent text-sm font-medium outline-none placeholder:text-[#a0aaa2]"
        />
        {timeLength ? (
          <span className="text-[11px] text-[#5d8467]">{timeLength}</span>
        ) : null}
      </div>
      <input
        readOnly={locked}
        value={row.activity}
        onChange={(event) => onChange({ activity: event.target.value })}
        placeholder="实际事项"
        className="min-w-0 bg-transparent text-sm outline-none placeholder:text-[#a0aaa2]"
      />
      <input
        readOnly={locked}
        type="number"
        min="0"
        value={row.minutes || ""}
        onChange={(event) => onChange({ minutes: Number(event.target.value) })}
        placeholder="分钟"
        className="min-w-0 bg-transparent text-right text-xs outline-none placeholder:text-[#a0aaa2]"
      />
      {!locked ? (
        <button
          onClick={onDelete}
          aria-label="删除实际记录"
          className="text-[#a0aaa2] hover:text-[#bd6879]"
        >
          <X size={15} />
        </button>
      ) : null}
    </div>
  );
}
