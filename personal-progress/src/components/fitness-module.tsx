"use client";

import { FITNESS_DRAFT_KEY, fitnessHistoryTitle, latestFitnessWeights, readFitnessHistory, saveFitnessHistory, type WeightHistory } from "@/lib/fitness-history";
import { ObsidianSyncButton } from "@/components/obsidian-sync-button";
import { fitnessGallery, trainingSchedule, trainingWeightKey } from "@/lib/fitness-plan";
import { readFitnessReflections, saveFitnessReflection, type FitnessReflection } from "@/lib/fitness-reflections";
import { browserRecords, flushBrowserRecords } from "@/lib/browser-records";
import { STORAGE_EVENTS } from "@/lib/storage-contract";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { CalendarDays, Dumbbell, RotateCcw, Save } from "lucide-react";
import { useTodayKey } from "@/hooks/use-today-key";
import { ImageLightbox } from "@/components/image-lightbox";
import { ReviewReminderDialog } from "@/components/review-reminder-dialog";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export function FitnessModule({ initialDate }: { initialDate: string }) {
  const today = useTodayKey(initialDate);
  const [reminderOpen, setReminderOpen] = useState(true);
  const { label, dayNumber, workout: activeDay } = trainingSchedule(today);
  const scheduleText = `${label} · 第 ${dayNumber} 天 · ${activeDay?.title ?? "休息"}`;
  const [savedWeights, setSavedWeights] = useState<Record<string, string>>({});
  const [weightDraft, setWeightDraft] = useState<{ date: string; values: Record<string, string> }>();
  const edits = weightDraft?.date === today ? weightDraft.values : undefined;
  const [weightSaving, setWeightSaving] = useState(false);
  const [weightHistory, setWeightHistory] = useState<WeightHistory[]>([]);
  const [reflections, setReflections] = useState<FitnessReflection[]>([]);
  const [reflectionText, setReflectionText] = useState("");
  const [reflectionSavedAt, setReflectionSavedAt] = useState("");
  const [reflectionSaving, setReflectionSaving] = useState(false);
  const [reflectionError, setReflectionError] = useState("");
  const reflectionDirty = useRef(false);
  const reflectionRevision = useRef(0);
  const [savedDate, setSavedDate] = useState("");
  const saved = savedDate === today;
  const weightRevision = useRef(0);
  const [error, setError] = useState("");

  useEffect(() => {
    const refresh = () => {
      try {
        const history = readFitnessHistory();
        setWeightHistory(history);
        const savedReflections = readFitnessReflections();
        setReflections(savedReflections);
        if (!reflectionDirty.current) setReflectionText(savedReflections.find((item) => item.date === today)?.text ?? "");
        const legacyDraft = history.length ? {} : JSON.parse(browserRecords.getItem(FITNESS_DRAFT_KEY) || "{}");
        setSavedWeights(latestFitnessWeights(history, legacyDraft));
      }
      catch { setError("历史读取失败，请刷新重试。"); }
    };
    const timer = window.setTimeout(refresh, 0);
    window.addEventListener(STORAGE_EVENTS.fitnessChanged, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(STORAGE_EVENTS.fitnessChanged, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [today]);

  async function saveReflection() {
    if (reflectionSaving || !reflectionText.trim()) return;
    const revision = reflectionRevision.current;
    setReflectionSaving(true);
    try {
      const savedReflection = saveFitnessReflection(today, reflectionText);
      await flushBrowserRecords();
      if (revision === reflectionRevision.current) {
        reflectionDirty.current = false;
        setReflectionSavedAt(savedReflection.updatedAt);
      }
      setReflections(readFitnessReflections());
      setReflectionError("");
    } catch {
      setReflectionError("反思尚未保存，请保留此页面并重试。");
    } finally {
      setReflectionSaving(false);
    }
  }

  function updateWeight(key: string, value: string) {
    weightRevision.current += 1;
    setWeightDraft((current) => ({
      date: today,
      values: { ...(current?.date === today ? current.values : {}), [key]: value },
    }));
    setSavedDate("");
  }

  async function saveWeights() {
    if (!activeDay || weightSaving) return;
    const revision = weightRevision.current;
    setWeightSaving(true);
    try {
      const history = readFitnessHistory();
      const current = history.find((record) => record.date === today);
      const latest = latestFitnessWeights(history, history.length ? {} : savedWeights);
      const entries = activeDay.groups.flatMap(([group, exercises]) => exercises.flatMap((exercise) => {
        const key = trainingWeightKey(dayNumber, group, exercise);
        const value = edits?.[key] ?? latest[key];
        return value === undefined ? [] : [[key, value.trim()]];
      }));
      if (!entries.some(([, value]) => value) && !(current && Object.keys(edits ?? {}).length)) {
        setError("请先填写当天的重量或备注。");
        return;
      }
      // Keep earlier entries already saved on this date, even if the routine changed.
      const values = { ...current?.values, ...Object.fromEntries(entries) };
      saveFitnessHistory({ date: today, values, trainingTitle: activeDay.title });
      await flushBrowserRecords();
      setWeightHistory(readFitnessHistory());
      if (revision === weightRevision.current) {
        setWeightDraft(undefined);
        setSavedDate(today);
      }
      setError("");
    } catch {
      setSavedDate("");
      setError("保存失败，请检查浏览器可用空间后重试。");
    } finally {
      setWeightSaving(false);
    }
  }

  return (
    <section className="mt-6 overflow-hidden rounded-xl border border-[#d8e2dc] bg-white shadow-[0_8px_24px_rgba(47,102,81,0.06)]">
      <Dialog open={reminderOpen} onOpenChange={setReminderOpen}>
        <DialogContent className="justify-items-center gap-3 p-6 text-center">
          <span className="rounded-full bg-secondary p-3 text-primary"><Dumbbell aria-hidden size={24} /></span>
          <DialogTitle className="text-xl">今天你上重量了吗？</DialogTitle>
          <DialogDescription>{scheduleText}</DialogDescription>
          <DialogClose render={<Button className="mt-2 w-full" />}>知道了</DialogClose>
        </DialogContent>
      </Dialog>
      {!reminderOpen && <ReviewReminderDialog />}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2e9e4] px-5 py-4 md:px-6">
        <div className="flex items-center gap-2 text-[#2f6651]"><Dumbbell size={18} strokeWidth={1.8} /><h2 className="font-semibold">健身</h2></div>
        <ObsidianSyncButton />
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#edf6ef] px-3 py-1.5 text-xs font-medium text-[#2f6651]"><CalendarDays size={14} />今天 · {scheduleText}</span>
      </div>

      <div className="border-b border-[#e2e9e4] bg-[#fbfdfb] p-5 md:p-6">
        <div className="mb-3 flex items-center justify-between gap-3"><div><h3 className="font-semibold text-[#31473a]">训练动作参考</h3><p className="mt-1 text-xs text-[#718077]">点击图片查看肌群，动作和组次以下方计划为准。</p></div><span className="inline-flex items-center gap-1 text-xs text-[#718077]"><Save size={13} />填写后点击保存</span></div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{fitnessGallery.map(([src, title]) => <div key={src} className="group overflow-hidden rounded-lg border border-[#e2e9e4] bg-white"><div className="relative aspect-[4/3] overflow-hidden"><ImageLightbox src={src} alt={title} renderTrigger={(openPreview) => <button type="button" onClick={openPreview} className="absolute inset-0 cursor-zoom-in" aria-label={`放大查看${title}`}><Image src={src} alt={title} fill className="object-cover transition duration-300 group-hover:scale-105" sizes="(min-width: 1024px) 25vw, 50vw" /></button>} /></div><p className="px-3 py-2 text-sm font-medium text-[#315944]">{title}</p></div>)}</div>
      </div>

      <div className="grid gap-4 p-5 md:p-6">
        {activeDay ? (
            <article className="rounded-xl border border-[#82ab8d] bg-[#f4faf5] p-4 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#e2e9e4] pb-3">
                <div>
                  <p className="text-xs font-medium text-[#718077]">第 {dayNumber} 天</p>
                  <h3 className="text-lg font-semibold text-[#315944]">{activeDay.title}</h3>
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {activeDay.groups.map(([group, exercises]) => (
                  <div key={group} className="rounded-lg border border-[#e2e9e4] bg-[#fbfdfb] p-3">
                    <h4 className="mb-2 font-medium text-[#315944]">{group}</h4>
                    <div className="grid gap-2">
                      {exercises.map((exercise) => {
                        const key = trainingWeightKey(dayNumber, group, exercise);
                        return (
                          <label key={key} className="grid gap-1 text-sm text-[#5d7665]">
                            <span>{exercise}</span>
                            <input
                              value={edits?.[key] ?? savedWeights[key] ?? ""}
                              onChange={(event) => updateWeight(key, event.target.value)}
                              placeholder="填写当前重量 / 备注"
                              className="w-full rounded-md border border-[#d8e2dc] bg-white px-3 py-2 text-sm text-[#31473a] outline-none transition placeholder:text-[#a2b1a7] focus:border-[#72a17f] focus:ring-2 focus:ring-[#dcefe0]"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </article>
        ) : <p className="rounded-lg bg-[#f4f8f4] px-4 py-3 text-sm text-[#718077]">今天休息，明天回到胸日。</p>}
        {activeDay && (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button type="button" onClick={saveWeights} disabled={weightSaving} className="rounded-md bg-[#2f6651] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#285945] disabled:opacity-50">{weightSaving ? "正在保存…" : "保存当前重量"}</button>
            {saved && <span className="text-[#4f8b5d]">已保存 {today}</span>}
          </div>
        )}
      </div>
      {error ? <p role="alert" className="p-4 text-destructive">{error}</p> : null}
      {weightHistory.length > 0 && (
        <details className="group border-t border-[#e2e9e4] bg-[#fbfdfb] px-5 py-4 md:px-6">
          <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-[#315944] [&::-webkit-details-marker]:hidden">
            <span>历史重量记录（{weightHistory.length} 天）</span>
            <span aria-hidden="true" className="text-sm transition-transform group-open:rotate-180">⌄</span>
          </summary>
          <div className="mt-3 grid gap-2">
            {weightHistory.map((record, index) => {
              const entries = Object.entries(record.values).filter(([, value]) => value.trim());
              return (
                <details key={record.date} className="rounded-lg border border-[#e2e9e4] bg-white px-3 py-2">
                  <summary className="cursor-pointer text-sm font-medium text-[#315944]">
                    {record.date} · {fitnessHistoryTitle(record, weightHistory[index + 1])} · {entries.length} 项记录
                  </summary>
                  <div className="mt-2 grid gap-1 border-t border-[#eef2ee] pt-2 text-xs text-[#718077]">
                    {entries.length ? entries.map(([key, value]) => (
                      <p key={key}><span className="text-[#4f6655]">{key.replace(/^第 [1-4] 天-/, "")}</span>：{value}</p>
                    )) : <p>这天没有填写重量或备注。</p>}
                  </div>
                </details>
              );
            })}
          </div>
        </details>
      )}
      <div className="border-t border-[#e2e9e4] px-5 py-5 md:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold text-[#315944]">每日反思</h3><p className="mt-1 text-sm text-[#718077]">记录今天的训练感受和下次要调整的地方。休息日也可以写。</p></div><span className="text-xs text-[#718077]">{today}</span></div>
        <label htmlFor="fitness-reflection" className="sr-only">今日健身反思</label>
        <textarea id="fitness-reflection" value={reflectionText} onChange={(event) => { reflectionRevision.current += 1; reflectionDirty.current = true; setReflectionText(event.target.value); setReflectionSavedAt(""); }} placeholder="今天的状态、动作要点、下次想调整什么……" rows={5} className="mt-4 w-full resize-y rounded-lg border border-[#d8e2dc] bg-[#fbfdfb] px-3 py-3 text-sm leading-6 text-[#31473a] outline-none placeholder:text-[#a2b1a7] focus:border-[#72a17f] focus:ring-2 focus:ring-[#dcefe0]" />
        <div className="mt-3 flex flex-wrap items-center gap-3"><button type="button" onClick={() => void saveReflection()} disabled={reflectionSaving || !reflectionText.trim()} className="inline-flex items-center gap-2 rounded-md bg-[#2f6651] px-4 py-2 text-sm font-medium text-white hover:bg-[#285945] disabled:opacity-50"><Save size={15} />{reflectionSaving ? "正在保存…" : "保存今日反思"}</button>{reflectionSavedAt ? <span className="text-xs text-[#4f8b5d]">已保存 {today} · {new Date(reflectionSavedAt).toLocaleTimeString("zh-CN")}</span> : null}</div>
        {reflectionError ? <p role="alert" className="mt-2 text-sm text-destructive">{reflectionError}</p> : null}
      </div>
      <details className="group border-t border-[#e2e9e4] bg-[#fbfdfb] px-5 py-5 md:px-6">
        <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-[#315944] [&::-webkit-details-marker]:hidden">
          <span>历史反思{reflections.length ? `（${reflections.length} 天）` : ""}</span>
          <span aria-hidden="true" className="text-sm transition-transform group-open:rotate-180">⌄</span>
        </summary>
        {reflections.length ? <div className="mt-3 grid gap-2">{reflections.map((record) => <details key={record.date} className="rounded-lg border border-[#e2e9e4] bg-white px-3 py-2"><summary className="cursor-pointer text-sm font-medium text-[#315944]">{record.date}</summary><p className="mt-2 whitespace-pre-wrap border-t border-[#eef2ee] pt-2 text-sm leading-6 text-[#4f6655]">{record.text}</p><p className="mt-2 text-xs text-[#718077]">保存于 {new Date(record.updatedAt).toLocaleString("zh-CN")}</p></details>)}</div> : <p className="mt-3 text-sm text-[#718077]">还没有保存的反思。</p>}
      </details>
      <div className="flex items-center gap-2 border-t border-[#e2e9e4] px-5 py-3 text-xs text-[#718077] md:px-6"><RotateCcw size={13} />按日期保留全部记录，登录后参与账号同步。</div>
    </section>
  );
}
