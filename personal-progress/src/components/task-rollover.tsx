"use client";

import { useEffect } from "react";
import { useTodayKey } from "@/hooks/use-today-key";
import { todayKey } from "@/lib/journals";
import { rollOverPendingTasks } from "@/lib/plans";
import { STORAGE_EVENTS } from "@/lib/storage-contract";

export function TaskRollover() {
  const today = useTodayKey();
  useEffect(() => {
    let timer: number;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        try { rollOverPendingTasks(todayKey()); }
        catch (error) { console.warn("Could not roll over pending tasks.", error); }
      }, 0);
    };
    schedule();
    window.addEventListener(STORAGE_EVENTS.plansChanged, schedule);
    window.addEventListener("focus", schedule);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(STORAGE_EVENTS.plansChanged, schedule);
      window.removeEventListener("focus", schedule);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [today]);
  return null;
}
