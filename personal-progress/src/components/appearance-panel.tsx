"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, ImagePlus, X } from "lucide-react";
import { ImageLightbox } from "@/components/image-lightbox";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useTodayKey } from "@/hooks/use-today-key";
import { appearanceDates, appearanceSnapshot, saveAppearance, type AppearanceRecord } from "@/lib/appearance-records";
import { uploadPhoto } from "@/lib/photo-upload";
import { STORAGE_EVENTS } from "@/lib/storage-contract";

function subscribe(refresh: () => void) {
  window.addEventListener(STORAGE_EVENTS.appearanceChanged, refresh);
  window.addEventListener("storage", refresh);
  return () => {
    window.removeEventListener(STORAGE_EVENTS.appearanceChanged, refresh);
    window.removeEventListener("storage", refresh);
  };
}

type PendingPhoto = { file: File; preview: string };

export function AppearancePanel() {
  const today = useTodayKey();
  const [selected, setSelected] = useState("");
  const date = selected || today;
  const raw = useSyncExternalStore(subscribe, () => appearanceSnapshot(date), () => null);
  const record: AppearanceRecord | null = raw ? JSON.parse(raw) : null;
  const history = useSyncExternalStore(subscribe, () => appearanceDates().join(","), () => "");
  const [text, setText] = useState<string>();
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  // A successful upload can be reused if a later photo or the record save fails.
  const uploads = useRef(new Map<string, string | undefined>());

  useEffect(() => {
    const previews = uploads.current;
    return () => { for (const url of previews.keys()) URL.revokeObjectURL(url); };
  }, []);

  const savedImages = (record?.images ?? []).filter((url) => !removed.includes(url));
  const photos = [...savedImages, ...pending.map((photo) => photo.preview)];
  const reflection = text ?? record?.reflection ?? "";
  const dirty = text !== undefined || pending.length > 0 || removed.length > 0;

  function clearDraft() {
    for (const preview of uploads.current.keys()) URL.revokeObjectURL(preview);
    uploads.current.clear();
    setText(undefined);
    setPending([]);
    setRemoved([]);
  }

  function changeDate(next: string) {
    if (!next || next === date || busy) return;
    if (dirty && !window.confirm("这一天有未保存的修改，确定放弃修改并切换日期吗？")) return;
    clearDraft();
    setSelected(next);
    setMessage("");
  }

  function addPhotos(files: File[]) {
    if (!files.length) return;
    setSelected(date);
    const additions = files.map((file) => {
      const preview = URL.createObjectURL(file);
      uploads.current.set(preview, undefined);
      return { file, preview };
    });
    setPending((previous) => [...previous, ...additions]);
    setMessage("");
  }

  function removePhoto(url: string) {
    setSelected(date);
    if (uploads.current.has(url)) {
      uploads.current.delete(url);
      URL.revokeObjectURL(url);
      setPending((previous) => previous.filter((photo) => photo.preview !== url));
    } else {
      setRemoved((previous) => [...previous, url]);
    }
    setMessage("");
  }

  async function save() {
    if (busy || !dirty) return;
    setBusy(true);
    try {
      const urls: string[] = [];
      for (const [index, photo] of pending.entries()) {
        let url = uploads.current.get(photo.preview);
        if (!url) {
          setMessage(`正在上传第 ${index + 1} / ${pending.length} 张照片…`);
          url = await uploadPhoto(photo.file);
          uploads.current.set(photo.preview, url);
        }
        urls.push(url);
      }
      await saveAppearance(date, text, urls, removed);
      clearDraft();
      setMessage("外形记录已保存。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败，请重试。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mt-6 border-primary/20 shadow-sm">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-lg"><Camera className="size-5 text-primary" />外形记录</CardTitle>
        <input aria-label="外形记录日期" type="date" value={date} disabled={busy}
          onChange={(event) => changeDate(event.target.value)} className="rounded-lg border border-input bg-transparent px-3 py-2 text-sm" />
      </CardHeader>
      <CardContent className="space-y-4">
        <input ref={picker} type="file" multiple accept="image/*" hidden onChange={(event) => {
          addPhotos(Array.from(event.target.files ?? []));
          event.target.value = "";
        }} />
        <Button variant="outline" disabled={busy} onClick={() => picker.current?.click()}><ImagePlus />添加外形照片</Button>
        {photos.length > 0 && <div className="flex flex-wrap gap-3">
          {photos.map((url, index) => {
            const alt = `${date} 外形照片 ${index + 1}`;
            return <div key={url} className="relative">
              <ImageLightbox src={url} alt={alt} renderTrigger={(open) => (
                <button type="button" aria-label={`放大${alt}`} onClick={open} className="relative block h-32 w-24 cursor-zoom-in overflow-hidden rounded-lg border">
                  <Image src={url} alt={alt} fill sizes="96px" unoptimized className="object-cover" />
                </button>
              )} />
              <button type="button" aria-label={`移除${alt}`} disabled={busy} onClick={() => removePhoto(url)}
                className="absolute right-1 top-1 rounded-md bg-black/65 p-1 text-white"><X size={16} /></button>
            </div>;
          })}
        </div>}
        <div className="space-y-2">
          <label htmlFor="appearance-reflection" className="font-medium">外形反思</label>
          <Textarea id="appearance-reflection" value={reflection} disabled={busy} placeholder="今天的穿搭、发型或仪态，哪里满意？下次想试试什么？"
            onChange={(event) => { setSelected(date); setText(event.target.value); setMessage(""); }} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span role="status" className="text-sm text-muted-foreground">{message || (dirty ? "有未保存的修改" : record ? "这一天的外形记录已保存。" : "")}</span>
          <Button disabled={busy || !dirty || (!photos.length && !reflection.trim())} onClick={save}>
            {busy ? "正在保存…" : "保存外形记录"}
          </Button>
        </div>
        {history && <details className="border-t pt-3">
          <summary className="cursor-pointer text-sm font-medium text-primary">过往外形记录（{history.split(",").length}）</summary>
          <div className="mt-3 flex flex-wrap gap-2">
            {history.split(",").map((day) => <Button key={day} variant={day === date ? "secondary" : "outline"} size="sm"
              disabled={busy} onClick={() => changeDate(day)}>{day}</Button>)}
          </div>
        </details>}
      </CardContent>
    </Card>
  );
}
