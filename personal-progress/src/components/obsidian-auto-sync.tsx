"use client";

import { useEffect, useRef } from "react";
import { syncReflectionsToConnectedObsidian } from "@/lib/obsidian-export";
import { STORAGE_EVENTS } from "@/lib/storage-contract";

const recordEvents = [
  STORAGE_EVENTS.journalsChanged, STORAGE_EVENTS.successJournalsChanged,
  STORAGE_EVENTS.periodReviewsChanged, STORAGE_EVENTS.fitnessChanged,
];

const AUTO_SYNC_DELAY_MS = 3_000;

export function ObsidianAutoSync() {
  const running = useRef(false);
  const pending = useRef(false);

  useEffect(() => {
    let timer: number | undefined;
    const synchronize = async () => {
      if (running.current) {
        pending.current = true;
        return;
      }
      running.current = true;
      try {
        await syncReflectionsToConnectedObsidian();
      } catch (error) {
        console.warn("Daily Space Obsidian auto-sync failed.", error);
      } finally {
        running.current = false;
        if (pending.current) {
          pending.current = false;
          void synchronize();
        }
      }
    };
    const schedule = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => void synchronize(), AUTO_SYNC_DELAY_MS);
    };
    for (const event of recordEvents) window.addEventListener(event, schedule);
    schedule();
    return () => {
      for (const event of recordEvents) window.removeEventListener(event, schedule);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  return null;
}
