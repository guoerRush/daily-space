"use client";

import { ObsidianSyncButton } from "@/components/obsidian-sync-button";
import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ImagePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImageLightbox } from "@/components/image-lightbox";
import { RecordTimestamp } from "@/components/record-timestamp";
import { plainTextToRichHtml, RichTextEditor, richTextToPlainText } from "@/components/rich-text-editor";
import { flushBrowserRecords } from "@/lib/browser-records";
import { uploadPhoto } from "@/lib/photo-upload";
import { deletePeriodReview, findPeriodReview, periodLabels, savePeriodReview, type PeriodKind, type PeriodReview } from "@/lib/period-reviews";
import { STORAGE_EVENTS } from "@/lib/storage-contract";

const summaryTemplate = [
  "嵌入式", "论文", "外形", "自媒体", "理财", "认识朋友", "健身", "时间管理", "自己热爱的事情",
].map((topic) => `<p><strong>${topic}</strong><em>：</em></p>`).join("");

export function PeriodReviewEditor({ kind, start, end }: { kind: PeriodKind; start: string; end: string }) {
  const [entry, setEntry] = useState<PeriodReview | null>(() => findPeriodReview(kind, start));
  const [content, setContent] = useState(() => entry?.content ?? "");
  const [images, setImages] = useState<string[]>(() => entry?.images ?? []);
  const [status, setStatus] = useState("");
  const [uploading, setUploading] = useState(false);
  const dirty = useRef(false);
  const draft = useRef({ content, images });
  const revision = useRef(0);
  const label = periodLabels[kind];

  const update = (next: { content: string; images: string[] }) => {
    draft.current = next;
    revision.current += 1;
    dirty.current = true;
    setContent(next.content);
    setImages(next.images);
    setStatus("有未保存的修改");
  };

  const persist = useCallback(async () => {
    if (!dirty.current) return;
    const currentRevision = revision.current;
    const current = draft.current;
    try {
      const saved = savePeriodReview(kind, start, current.content, current.images);
      await flushBrowserRecords();
      setEntry(saved);
      if (revision.current === currentRevision) {
        dirty.current = false;
        setStatus("已保存");
      }
    } catch {
      setStatus("保存失败，草稿仍在当前页面，请重试。");
    }
  }, [kind, start]);

  useEffect(() => {
    const timer = window.setInterval(() => { void persist(); }, 3000);
    const onHide = () => { if (document.visibilityState === "hidden") void persist(); };
    window.addEventListener("pagehide", persist);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", persist);
      document.removeEventListener("visibilitychange", onHide);
      void persist();
    };
  }, [persist]);

  useEffect(() => {
    const refresh = () => {
      if (dirty.current) return;
      const incoming = findPeriodReview(kind, start);
      if (!incoming) return;
      draft.current = { content: incoming.content, images: incoming.images ?? [] };
      setContent(incoming.content);
      setImages(incoming.images ?? []);
      setEntry(incoming);
    };
    window.addEventListener(STORAGE_EVENTS.periodReviewsChanged, refresh);
    return () => window.removeEventListener(STORAGE_EVENTS.periodReviewsChanged, refresh);
  }, [kind, start]);

  const addImages = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const uploaded = await Promise.all(Array.from(files).filter((file) => file.type.startsWith("image/")).map(uploadPhoto));
      if (uploaded.length) update({ ...draft.current, images: [...draft.current.images, ...uploaded] });
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "图片上传失败，请重试。");
    } finally { setUploading(false); }
  };

  const remove = () => {
    if (!window.confirm(`确定删除这篇${label}？`)) return;
    dirty.current = false;
    deletePeriodReview(kind, start);
    setEntry(null);
    draft.current = { content: "", images: [] };
    setContent("");
    setImages([]);
    setStatus("已删除");
  };

  return <div className="mx-auto max-w-3xl pb-10">
    <Link href="/journals" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary"><ArrowLeft size={16} />返回复盘手记</Link>
    <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-sm text-muted-foreground">{start} 至 {end}</p><h1 className="mt-1 text-2xl font-semibold">{label}</h1>
        {entry && <RecordTimestamp createdAt={entry.createdAt} updatedAt={entry.updatedAt} className="mt-2" />}
      </div>
      <div className="flex flex-wrap gap-2">
        <ObsidianSyncButton />
        {entry && <Button variant="outline" onClick={remove}>删除</Button>}
        <Button onClick={() => {
          if (!dirty.current && !entry) {
            if (!richTextToPlainText(draft.current.content) && !draft.current.images.length) { setStatus("请先写下总结或添加图片。"); return; }
            dirty.current = true;
          }
          void persist();
        }}>保存{label}</Button>
      </div>
    </div>
    <p role="status" className="mt-3 text-sm text-primary">{status || "修改后每 3 秒自动保存。"}</p>
    <section className="mt-6 rounded-xl border border-border bg-card p-4 sm:p-6">
      <p className="text-sm leading-6 text-muted-foreground">回顾这{kind === "weekly" ? "一周" : "一个月"}的收获、遇到的问题，以及下一阶段最重要的行动。</p>
      <Button variant="outline" size="sm" className="mt-3" onClick={() => {
        const current = draft.current;
        const existing = current.content.trim() ? plainTextToRichHtml(current.content) : "";
        update({ ...current, content: existing + summaryTemplate });
      }}>插入总结模板</Button>
      <RichTextEditor className="mt-4" minHeightClassName="min-h-80" value={content} onChange={(next) => update({ ...draft.current, content: next })} placeholder={`写下你的${label}…`} />
      <div className="mt-5 border-t border-border pt-4">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm text-muted-foreground"><ImagePlus size={16} />{uploading ? "正在上传…" : "添加图片"}<input className="sr-only" type="file" accept="image/*" multiple disabled={uploading} onChange={(event) => { void addImages(event.target.files); event.target.value = ""; }} /></label>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{images.map((src, index) => <div key={`${src}-${index}`} className="relative aspect-square overflow-hidden rounded-lg border border-border">
          <ImageLightbox src={src} alt={`${label}图片 ${index + 1}`} renderTrigger={(open) => <button type="button" onClick={open} className="absolute inset-0 cursor-zoom-in" aria-label={`放大图片 ${index + 1}`}><Image src={src} alt={`${label}图片 ${index + 1}`} fill unoptimized sizes="33vw" className="object-cover" /></button>} />
          <button type="button" aria-label="移除图片" className="absolute right-2 top-2 rounded bg-black/55 p-1 text-white" onClick={() => update({ ...draft.current, images: draft.current.images.filter((_, i) => i !== index) })}><X size={16} /></button>
        </div>)}</div>
      </div>
    </section>
  </div>;
}
